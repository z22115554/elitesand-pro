#!/usr/bin/env python3
"""Song-section analysis job worker (SongFormer).

One process per job, spawned by section_supervisor.py with the job request
as a single JSON line on stdin — same shape as ai/worker.py (AI vocal
separation), see that file's docstring for why a fresh process per job.

V1 scope: CUDA only. No forceCpu, no WebGPU/CPU fallback chain — if this
process can't see CUDA, it fails the job with ENGINE_UNAVAILABLE and
section-analysis-jobs.js does not retry on another backend (there isn't one
yet; SongFormer's CPU/WebGPU paths were never validated, see
E:/music-section-poc-20260908/candidate-results/REPORT.md).

The three neural networks are loaded one at a time. Waveform power-mel
features and output postprocessing stay high precision; eligible network
ops use CUDA FP16 autocast. Cancellation is observed at stage / window /
local-convolution boundaries, not in the middle of a CUDA kernel.
"""
import ast
import json
import os
import queue
import sys
import threading

_RESIDENT_MODE = "--resident" in sys.argv[1:]
_INITIAL_REQUEST_LINE = None if _RESIDENT_MODE else sys.stdin.readline()
_INITIAL_REQUEST = json.loads(_INITIAL_REQUEST_LINE) if (_INITIAL_REQUEST_LINE and _INITIAL_REQUEST_LINE.strip()) else None

_cancel_requested = threading.Event()
_sdpa_patched = False
_cached_ns = {}
_cached_models = {}


class _CancelledBeforeInference(Exception):
    pass


def _emit(obj):
    sys.stdout.write(json.dumps(obj, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def _watch_stdin_for_cancel():
    # 跟 ai/worker.py 同一個理由：closed stdin（supervisor 死了）也代表「停」，
    # 不能讓孤兒 worker 一直跑。故意延後到 heavy import 跑完才啟動這條 thread
    # （見 ai/worker.py 的說明：背景 thread 在 blocking 讀 stdin 時，torch 相關
    # 的重量級 import 會整個卡死不返回）。
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            msg = json.loads(line.lstrip("\ufeff"))
        except json.JSONDecodeError as exc:
            print(f"[section_worker] ignored unparseable stdin line: {exc}", file=sys.stderr, flush=True)
            continue
        if msg.get("method") == "cancel":
            _cancel_requested.set()
            return
    _cancel_requested.set()


def _enable_sdpa_patch():
    """Inference-only SDPA adapter，直接搬 POC 驗證過的
    E:/music-section-poc-20260908/songformer_sdpa.py：拿掉 SongFormer 官方
    程式碼裡把 attention 鎖死只能用 flash-only 後端的設定（該設定在 FP32、
    非資料中心 GPU 上很慢——RTX 3060 上第一首歌從 351.76 秒的元凶），改用
    PyTorch 自己挑一個適合這張卡+這個精度的 SDPA 後端。只在 rotary 位置編碼
    情境套用，其餘（relative／訓練模式／需要 attention 權重輸出）原樣呼叫
    官方實作。已用小型合成輸入在 CUDA 上驗證數值一致（atol=2e-5）。
    """
    global _sdpa_patched
    if _sdpa_patched:
        return
    import torch
    import torch.nn.functional as F
    from transformers.models.wav2vec2_conformer.modeling_wav2vec2_conformer import (
        Wav2Vec2ConformerSelfAttention,
    )

    original_forward = Wav2Vec2ConformerSelfAttention.forward

    def patched_forward(self, hidden_states, attention_mask=None, relative_position_embeddings=None, output_attentions=False):
        if self.position_embeddings_type == "relative" or output_attentions or self.training:
            return original_forward(self, hidden_states, attention_mask, relative_position_embeddings, output_attentions)
        b, t, _ = hidden_states.shape
        qk = hidden_states
        if self.position_embeddings_type == "rotary":
            if relative_position_embeddings is None:
                raise ValueError("Missing rotary positions")
            qk = self._apply_rotary_embedding(qk, relative_position_embeddings)
        q = self.linear_q(qk).view(b, t, self.num_heads, self.head_size).transpose(1, 2)
        k = self.linear_k(qk).view(b, t, self.num_heads, self.head_size).transpose(1, 2)
        v = self.linear_v(hidden_states).view(b, t, self.num_heads, self.head_size).transpose(1, 2)
        z = F.scaled_dot_product_attention(q, k, v, attn_mask=attention_mask, dropout_p=0.0)
        z = z.transpose(1, 2).reshape(b, t, self.num_heads * self.head_size)
        return self.linear_out(z), None

    if os.environ.get("ELITESAND_SECTION_VERIFY_SDPA") == "1":
        from transformers import Wav2Vec2ConformerConfig
        from transformers.models.wav2vec2_conformer.modeling_wav2vec2_conformer import (
            Wav2Vec2ConformerRotaryPositionalEmbedding,
        )

        torch.manual_seed(42)
        cfg = Wav2Vec2ConformerConfig(hidden_size=1024, num_attention_heads=16, position_embeddings_type="rotary", attention_dropout=0.0)
        m = Wav2Vec2ConformerSelfAttention(cfg).cuda().eval()
        x = torch.randn(1, 257, 1024, device="cuda")
        pos = Wav2Vec2ConformerRotaryPositionalEmbedding(cfg).cuda()(x)
        with torch.no_grad():
            a = original_forward(m, x, relative_position_embeddings=pos)[0]
            b = patched_forward(m, x, relative_position_embeddings=pos)[0]
            torch.testing.assert_close(a, b, atol=2e-5, rtol=2e-4)
        del m, x, a, b, pos
        torch.cuda.empty_cache()

    Wav2Vec2ConformerSelfAttention.forward = patched_forward
    _sdpa_patched = True


def _stub_msaf_eval():
    """官方 models/SongFormer.py 開頭就 `from msaf.eval import compute_results`，但它只在
    cal_metrics（訓練時跟標準答案比對打分數）用到，推論完全不會呼叫。msaf 本身相依一串舊套件、
    在 Python 3.11 上不好裝，執行期環境也從沒裝過它——少了這個替身，模型 import 就會
    `No module named 'msaf'`，每一首歌都失敗（2026-09-24 實機日誌）。真的裝了 msaf 就用真的。
    """
    try:
        import msaf.eval  # noqa: F401
        return
    except ImportError:
        pass
    import types

    def compute_results(*_args, **_kwargs):
        raise RuntimeError("msaf evaluation is not available in the section-analysis runtime (inference only)")

    msaf = types.ModuleType("msaf")
    msaf_eval = types.ModuleType("msaf.eval")
    msaf_eval.compute_results = compute_results
    msaf.eval = msaf_eval
    sys.modules.setdefault("msaf", msaf)
    sys.modules.setdefault("msaf.eval", msaf_eval)


def _load_songformer_functions(songformer_dir):
    """從官方 app.py 用 ast 抽出 initialize_models/process_audio/format_as_segments
    這幾個推論用得到的函式（連同它們用到的 import/module-level assignment），
    跳過 gradio/matplotlib——那兩個只有官方 Gradio demo UI 需要，我們不需要裝。
    直接搬 POC 驗證過 18 首歌都能跑的做法（見
    E:/music-section-poc-20260908/run_candidates.py 的 setup_songformer()），
    好處是永遠跟隨 vendor 進來的 app.py 版本，不用手動維護一份分岔出來的複本。
    """
    src_songformer = os.path.join(songformer_dir, "src", "SongFormer")
    sys.path.insert(0, os.path.join(songformer_dir, "src", "third_party"))
    sys.path.insert(0, src_songformer)
    _stub_msaf_eval()

    app_py_path = os.path.join(songformer_dir, "app.py")
    source = open(app_py_path, "r", encoding="utf-8").read()
    tree = ast.parse(source)
    nodes = []
    for node in tree.body:
        if isinstance(node, ast.FunctionDef):
            if node.name in ("load_checkpoint", "initialize_models", "process_audio", "format_as_segments"):
                nodes.append(node)
        elif isinstance(node, (ast.Import, ast.ImportFrom)):
            segment = ast.get_source_segment(source, node)
            if not any(x in segment for x in ("gradio", "matplotlib")):
                nodes.append(node)
        elif isinstance(node, ast.Assign):
            nodes.append(node)

    # app.py 自己開頭就 os.chdir 到這裡；相對路徑（ckpts/、configs/）都是照這個
    # 假設寫的，抽出來的函式一樣要在同一個 cwd 底下跑才找得到檔案。
    os.chdir(src_songformer)
    namespace = {"__name__": "section_worker_songformer"}
    exec(compile(ast.Module(body=nodes, type_ignores=[]), "songformer_app_functions", "exec"), namespace)
    return namespace


_VRAM_MIN_FREE_BYTES = round(2.5 * (1 << 30))


class _InsufficientGpuMemory(Exception):
    pass


def _check_gpu_headroom(torch, stage):
    if _cancel_requested.is_set():
        raise _CancelledBeforeInference()
    free, _total = torch.cuda.mem_get_info()
    if free < _VRAM_MIN_FREE_BYTES:
        raise _InsufficientGpuMemory(
            f"{stage}: {free / (1 << 30):.2f} GiB GPU memory free; "
            f"at least {_VRAM_MIN_FREE_BYTES / (1 << 30):.1f} GiB needed. "
            "Free GPU memory or close other GPU applications, then retry."
        )


def _bounded_subsample(conv, mel, tile=1024):
    """Tile only the local two 3x3 residual front-end blocks, never the contextual encoder."""
    import math
    import torch

    strides = []
    for block in conv.conv:
        # If upstream changes the receptive field, do not silently corrupt the seams.
        for op in (block.conv1, block.conv2, block.conv3):
            if (op.kernel_size, op.padding, op.dilation) != ((3, 3), (1, 1), (1, 1)):
                raise ValueError("Unsupported SongFormer convolution geometry")
        if block.conv2.stride != (1, 1) or block.conv3.stride != block.conv1.stride:
            raise ValueError("Unsupported SongFormer convolution stride")
        strides.append(block.conv1.stride[-1])
    if len(strides) != 2:
        raise ValueError("Unsupported SongFormer convolution layout")
    stride = math.prod(strides)
    if tile <= 0 or tile % stride:
        raise ValueError("Convolution tile must align with the output grid")
    # First conv +/-1 input, its second conv +/-s1; the next block adds
    # +/-s1 and +/-s1*s2. Rounding overlap to the grid preserves phase.
    halo = stride * math.ceil((1 + 2 * strides[0] + stride) / stride)
    total = mel.shape[-1]
    if total <= tile:
        return conv(mel)
    out = []
    for a in range(0, total, tile):
        if _cancel_requested.is_set():
            raise _CancelledBeforeInference()
        b = min(total, a + tile)
        lo, hi = max(0, a - halo), min(total, b + halo)
        piece = conv(mel[..., lo:hi])
        first = (a - lo) // stride
        last = (b - lo + stride - 1) // stride
        out.append(piece[:, first:last, :])
    return torch.cat(out, dim=1)


def _encoder_hidden(core, waveform):
    """The pinned MuQ and MusicFM get_predictions share exactly these stages.
    Only their supervised training head (discarded by SongFormer) is omitted.
    Keep power-mel + log/normalization in FP32: FP16 can overflow loud bins
    and underflow the log floor in digital silence, poisoning all later layers.
    """
    import torch
    with torch.amp.autocast("cuda", enabled=False):
        mel = core.preprocessing(waveform.float(), features=["melspec_2048"])
        mel = core.normalize(mel)["melspec_2048"]
    with torch.amp.autocast("cuda", dtype=torch.float16):
        encoded = _bounded_subsample(core.conv, mel)
        # Full, uninterrupted contextual attention; the 420s and 30s views
        # are unchanged, including the complete final partial window.
        return core.conformer(encoded, output_hidden_states=True)["hidden_states"][10]


def _combine_window_logits(rows, rate, win, sr, sample_count):
    """Use the upstream frame grid even where a 420s boundary falls between frames."""
    import math
    import numpy as np
    import torch

    total = (sample_count // sr // win + 1) * win
    frames = math.ceil(total * rate)
    functions = np.zeros((frames, 128), np.float64)
    boundaries = np.zeros(frames, np.float64)
    counts = np.zeros(frames, np.int64)
    length = 0
    for start, func, boundary in rows:
        first = int((start // sr) * rate)
        width = min(math.ceil(win * rate), len(boundary))
        span = slice(first, first + width)
        functions[span] += func[:width].detach().cpu().numpy()
        # Pinned app.py assigns the most recent boundary logit (not a sum).
        boundaries[span] = boundary[:width].detach().cpu().numpy()
        counts[span] += 1
        length += width
    divisor = np.maximum(counts[:length], 1)
    return {
        "function_logits": torch.from_numpy(functions[:length] / divisor[:, None]).unsqueeze(0),
        "boundary_logits": torch.from_numpy(boundaries[:length] / divisor).unsqueeze(0),
    }


class _SongFormerViews:
    """CPU waveform and the pinned upstream factories, feature views and decoder."""

    def __init__(self, ns, input_path):
        import torch
        self.ns = ns
        self.sr = ns["INPUT_SAMPLING_RATE"]
        self.win = ns["TIME_DUR"]
        self.rate = ns["AFTER_DOWNSAMPLING_FRAME_RATES"]
        self.hp = ns["OmegaConf"].load(os.path.join("configs", "SongFormer.yaml"))
        self.wav = torch.from_numpy(ns["librosa"].load(input_path, sr=self.sr)[0])
        self.span = self.sr * self.win
        self.starts = [a for a in range(0, len(self.wav), self.span)
                       if min(self.span, len(self.wav) - a) > 1024]
        if not self.starts:
            raise ValueError("audio is too short for SongFormer")

    def load_muq(self):
        return self.ns["MuQ"].from_pretrained("OpenMuQ/MuQ-large-msd-iter")

    def load_musicfm(self):
        path = self.ns["MUSICFM_HOME_PATH"]
        return self.ns["MusicFM25Hz"](
            is_flash=False,
            stat_path=os.path.join(path, "msd_stats.json"),
            model_path=os.path.join(path, "pretrained_msd.pt"),
        )

    def load_msa(self):
        ns = self.ns
        model = ns["importlib"].import_module("models.SongFormer").Model(self.hp)
        ckpt = ns["load_checkpoint"](os.path.join("ckpts", "SongFormer.safetensors"))
        if ckpt.get("model_ema") is not None:
            ema = ns["EMA"](model, include_online_model=False)
            ema.load_state_dict(ckpt["model_ema"])
            model.load_state_dict(ema.ema_model.state_dict())
        else:
            model.load_state_dict(ckpt["model"])
        return model

    def features(self, core):
        import torch

        def embed(a, b):
            if _cancel_requested.is_set():
                raise _CancelledBeforeInference()
            out = _encoder_hidden(core, self.wav[a:b].unsqueeze(0).to("cuda")).detach().cpu()
            if not torch.isfinite(out).all():
                raise ValueError(f"Nonfinite {type(core).__name__} features at sample {a}")
            return out

        rows = []
        for a in self.starts:
            end = min(len(self.wav), a + self.span)
            long_view = embed(a, end)
            short_views = [embed(b, min(b + 30 * self.sr, end))
                           for b in range(a, end, 30 * self.sr) if end - b > 1024]
            rows.append((long_view, torch.cat(short_views, dim=1)))
        return rows

    def classify(self, model, muq, musicfm):
        import torch
        ns = self.ns
        enabled = ns["DATASET_ID_ALLOWED_LABEL_IDS"][ns["DATASET_LABEL_TO_DATASET_ID"][ns["DATASET_LABEL"]]]
        mask = torch.ones(128, dtype=torch.bool)
        mask[enabled] = False
        mask = mask.to("cuda")[None, None, :]
        ids = torch.tensor(ns["DATASET_IDS"], device="cuda", dtype=torch.long)
        rows = []
        for start, (mql, mqs), (mfl, mfs) in zip(self.starts, muq, musicfm):
            if _cancel_requested.is_set():
                raise _CancelledBeforeInference()
            views = [mfs, mqs, mfl, mql]
            length = min(v.shape[1] for v in views)
            feats = torch.cat([v[:, :length, :] for v in views], dim=-1).to("cuda")
            with torch.amp.autocast("cuda", dtype=torch.float16):
                _, logits = model.infer(input_embeddings=feats, dataset_ids=ids,
                                        label_id_masks=mask, with_logits=True)
            if not torch.isfinite(logits["boundary_logits"]).all():
                raise ValueError("Nonfinite SongFormer boundary logits")
            rows.append((start, logits["function_logits"][0].detach().cpu(),
                         logits["boundary_logits"][0].detach().cpu()))
            del logits, feats
        full = _combine_window_logits(rows, self.rate, self.win, self.sr, len(self.wav))
        return ns["postprocess_functional_structure"](full, self.hp)


def _staged_songformer(ns, input_path, on_inference, cache_key=None):
    import gc
    import torch

    def stage(name, create, use, on_ready=None):
        _check_gpu_headroom(torch, name)
        key = (cache_key, name) if cache_key else None
        model = _cached_models.get(key) if key else None
        try:
            if model is None:
                model = create().eval()
                if key:
                    _cached_models[key] = model
            model.to("cuda")
            if _cancel_requested.is_set():
                raise _CancelledBeforeInference()
            if on_ready is not None:
                on_ready()
            return use(model)
        finally:
            if model is not None:
                if key:
                    try:
                        model.to("cpu")
                    except Exception:  # noqa: BLE001
                        _cached_models.pop(key, None)
                del model
            gc.collect()
            torch.cuda.empty_cache()

    inputs = _SongFormerViews(ns, input_path)
    with torch.inference_mode():
        muq = stage("MuQ", inputs.load_muq, lambda m: inputs.features(m.model), on_inference)
        musicfm = stage("MusicFM25Hz", inputs.load_musicfm, inputs.features)
        return stage("SongFormer", inputs.load_msa, lambda m: inputs.classify(m, muq, musicfm))


def _run_real_job(job_id, params, resident=False, after_heavy_import=None):
    input_path = params.get("inputPath")
    songformer_dir = params.get("songformerDir")

    if not input_path or not os.path.isfile(input_path):
        _emit({"id": job_id, "error": {"code": "INPUT_UNREADABLE", "retryable": False, "message": f"input file not found: {input_path}"}})
        return
    if not songformer_dir or not os.path.isdir(songformer_dir):
        _emit({"id": job_id, "error": {"code": "RUNTIME_MISSING", "retryable": False, "message": f"SongFormer runtime directory not found: {songformer_dir}"}})
        return

    _emit({"id": job_id, "event": "progress", "stage": "load", "progress": 0.0})

    try:
        import torch

        if not torch.cuda.is_available():
            _emit({"id": job_id, "error": {"code": "PROVIDER_UNAVAILABLE", "retryable": False, "message": "CUDA not available (V1 has no CPU/WebGPU fallback for section analysis)"}})
            return

        _check_gpu_headroom(torch, "preflight")
        _enable_sdpa_patch()
        namespace = _cached_ns.get(songformer_dir) if resident else None
        if namespace is None:
            namespace = _load_songformer_functions(songformer_dir)
            if resident:
                _cached_ns[songformer_dir] = namespace

        if not resident:
            threading.Thread(target=_watch_stdin_for_cancel, daemon=True).start()
        elif after_heavy_import is not None:
            after_heavy_import()
        if _cancel_requested.is_set():
            raise _CancelledBeforeInference()

        def on_inference():
            _emit({"id": job_id, "event": "progress", "stage": "inference", "progress": 0.0})

        msa_output = _staged_songformer(namespace, input_path, on_inference, cache_key=songformer_dir if resident else None)
        raw_segments = namespace["format_as_segments"](msa_output)
        sections = [
            {"start": float(s["start"]), "end": float(s["end"]), "label": s["label"]}
            for s in raw_segments
        ]
        torch.cuda.synchronize()
        _emit({"id": job_id, "result": {"sections": sections}})
    except _InsufficientGpuMemory as exc:
        _emit({"id": job_id, "error": {"code": "GPU_OOM", "retryable": True, "message": str(exc)}})
    except _CancelledBeforeInference:
        _emit({"id": job_id, "error": {"code": "CANCELLED", "retryable": False}})
    except Exception as exc:  # noqa: BLE001 — 使用者不該看到 PyTorch stack trace
        message = str(exc)
        code = "GPU_OOM" if "CUDA out of memory" in message else "INTERNAL"
        _emit({"id": job_id, "error": {"code": code, "retryable": True, "message": message}})
    finally:
        try:
            import torch
            torch.cuda.empty_cache()
        except Exception:  # noqa: BLE001
            pass


def _run_resident_loop():
    idle_sec = float(os.environ.get("ELITESAND_SECTION_IDLE_SEC", "180"))
    # Read the first request on the main thread and import torch BEFORE starting
    # the background stdin reader thread (Windows deadlocks torch import when a
    # background thread is blocked on stdin).
    first_req = None
    for raw_line in sys.stdin:
        line = raw_line.lstrip("\ufeff").strip()
        if not line:
            continue
        try:
            msg = json.loads(line)
        except json.JSONDecodeError as exc:
            print(f"[section_worker] ignored unparseable stdin line: {exc}", file=sys.stderr, flush=True)
            continue
        if msg.get("method") == "shutdown":
            return
        if msg.get("method") == "cancel":
            continue
        first_req = msg
        break
    if first_req is None:
        return

    req_queue = queue.Queue()
    pump_started = False

    def _start_stdin_pump():
        nonlocal pump_started
        if pump_started:
            return
        pump_started = True

        def _stdin_pump():
            for raw_line in sys.stdin:
                line = raw_line.lstrip("\ufeff").strip()
                if not line:
                    continue
                try:
                    msg = json.loads(line)
                except json.JSONDecodeError as exc:
                    print(f"[section_worker] ignored unparseable stdin line: {exc}", file=sys.stderr, flush=True)
                    continue
                if msg.get("method") == "cancel":
                    _cancel_requested.set()
                elif msg.get("method") == "shutdown":
                    req_queue.put(None)
                    return
                else:
                    req_queue.put(msg)
            _cancel_requested.set()
            req_queue.put(None)

        threading.Thread(target=_stdin_pump, daemon=True).start()

    try:
        request = first_req
        while request is not None:
            _cancel_requested.clear()
            _run_real_job(request.get("id"), request.get("params", {}), resident=True, after_heavy_import=_start_stdin_pump)
            _start_stdin_pump()
            try:
                request = req_queue.get(timeout=idle_sec)
            except queue.Empty:
                break
    finally:
        _cached_models.clear()
        _cached_ns.clear()


def main():
    if _RESIDENT_MODE:
        _run_resident_loop()
        return
    request = _INITIAL_REQUEST
    if request is None:
        sys.exit(1)
    job_id = request.get("id")
    params = request.get("params", {})
    _run_real_job(job_id, params, resident=False)


if __name__ == "__main__":
    main()
