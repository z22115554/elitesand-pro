#!/usr/bin/env python3
"""AI Separation job worker.

One process per job. Spawned by supervisor.py with the job request as a
single JSON line on stdin. Emits NDJSON progress/result/error lines to
stdout — one job per process, so every line implicitly belongs to this job's
id (supervisor re-stamps the id when relaying, this file trusts its own).

A3: real Kim Mel-Band RoFormer inference via audio_separator, wired through
a monkey-patched tqdm so both progress reporting and graceful cancellation
piggyback on the same per-chunk callback (audio_separator has no native
progress hook, but every chunk goes through tqdm.update()).

A4: forceCpu param hides the GPU from torch before it's ever imported —
CUDA_VISIBLE_DEVICES only takes effect if set before torch initialises a
CUDA context, so this MUST happen before the first third-party import (a fresh
worker per job makes that trivial; ai-separation.js is what decides to
retry a GPU_OOM job with forceCpu=true, spawning a brand new worker).
"""
import json
import os
import sys
import threading
import time
from contextlib import contextmanager, nullcontext

_IS_MAC = sys.platform == "darwin"


def _disable_mps_for_cpu_run():
    """macOS 的 CPU 備援：audio_separator 只看 torch.backends.mps.is_available() 決定用不用 MPS，
    沒有環境變數可以關，所以在建立 Separator 之前把它換成永遠 False（只影響這個子行程）。"""
    import torch
    torch.backends.mps.is_available = lambda: False  # type: ignore[assignment]


# 這個 process 讀到工作內容的時刻，用來算「從開工到結束」各階段花多久（只寫進本機日誌）。
_T_PROCESS_START = time.perf_counter()

_cancel_requested = threading.Event()
_imports_ready = False


def _time_calls(obj, method_name, timings, key):
    """把 obj.method_name 包一層計時，累加進 timings[key]（秒）。

    audio_separator 沒有分階段的計時，讀音檔／推論／寫出檔案都包在 separate() 裡面；
    這裡在它的模型物件上各包一層，才分得出時間花在哪。物件沒有這個方法（套件改版）就什麼都不做，
    計時壞掉絕不能影響分離本身。
    """
    original = getattr(obj, method_name, None)
    if not callable(original):
        return False

    def timed(*args, **kwargs):
        started = time.perf_counter()
        try:
            return original(*args, **kwargs)
        finally:
            timings[key] = round(timings.get(key, 0.0) + (time.perf_counter() - started), 2)

    try:
        setattr(obj, method_name, timed)
    except Exception:  # noqa: BLE001
        return False
    return True


class _CancelledDuringInference(Exception):
    pass


def _emit(obj):
    sys.stdout.write(json.dumps(obj, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def _watch_stdin_for_cancel():
    # Supervisor writes a single {"method":"cancel"} line to ask for a
    # graceful stop. A closed stdin (supervisor died/exited) also means
    # "stop" — an orphaned worker must not keep running forever.
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            msg = json.loads(line.lstrip("\ufeff"))
        except json.JSONDecodeError as exc:
            # 這條通道只有 supervisor 會寫，收到讀不懂的東西代表協定壞了。忽略沒關係
            # （worker 照樣跑完這個 job），但不能一聲不響——取消訊號漏掉會很難查。
            print(f"[worker] ignored unparseable stdin line: {exc}", file=sys.stderr, flush=True)
            continue
        if msg.get("method") == "cancel":
            _cancel_requested.set()
            return
    _cancel_requested.set()


CANCEL_POLL_INTERVAL_S = 0.1  # A1 假 job 用的檢查頻率


def _run_fake_job(job_id, params):
    duration_s = float(params.get("fakeDurationSeconds", 6))
    steps = 12
    step_s = duration_s / steps
    for i in range(steps):
        elapsed_in_step = 0.0
        while elapsed_in_step < step_s:
            if _cancel_requested.is_set():
                _emit({"id": job_id, "error": {"code": "CANCELLED", "retryable": False}})
                return
            sleep_for = min(CANCEL_POLL_INTERVAL_S, step_s - elapsed_in_step)
            time.sleep(sleep_for)
            elapsed_in_step += sleep_for
        progress = (i + 1) / steps
        _emit({
            "id": job_id,
            "event": "progress",
            "stage": "inference",
            "progress": round(progress, 3),
            "etaSeconds": round(duration_s - (i + 1) * step_s, 1),
        })
    _emit({"id": job_id, "result": {"vocal": "(fake) vocal.mp3", "instrumental": "(fake) instrumental.mp3"}})


def _install_progress_and_cancel_hook(job_id, stage_ref):
    """audio_separator has no progress callback API — every chunk goes
    through tqdm.update() internally, so that's the one hook point we have
    for both progress reporting AND graceful cancellation (raising inside
    update() unwinds out of audio_separator's separate() call cleanly,
    same as a real interrupt would).

    2026-08-22 加了 stage_ref（外部可變的一格陣列，stage_ref[0] 是目前階段名稱）：
    第一次真的分離某首歌時，audio_separator 會在 Separator()/load_model() 裡
    自己下載模型權重（Kim checkpoint 動輒 900MB+），那段下載也是用 tqdm，但這個
    hook 原本裝在 load_model() 之後，所以模型下載的進度完全沒有被轉成 NDJSON
    事件，只會原始 tqdm 文字漏到 stderr（使用者只在終端機看得到、UI 上卡在
    「分離中…」看不出真正進度，網路慢的話會誤以為卡死）。現在改成呼叫端在
    下載階段跟推論階段呼叫前，各自把 stage_ref[0] 設成對應的名字，同一個
    patched_update 動態讀這個值，不用重新裝解一次 hook。"""
    import tqdm as tqdm_module

    original_update = tqdm_module.tqdm.update
    display = getattr(tqdm_module.tqdm, 'display', None)
    quiet = callable(display) and not getattr(sys.stderr, 'isatty', lambda: False)()

    def patched_update(self, n=1):
        result = original_update(self, n)
        if _cancel_requested.is_set():
            raise _CancelledDuringInference()
        total = getattr(self, "total", None)
        current = getattr(self, "n", None)
        if total and current is not None:
            _emit({
                "id": job_id,
                "event": "progress",
                "stage": stage_ref[0],
                "progress": round(min(1.0, current / total), 3),
            })
        return result

    def quiet_progress(self, msg=None, pos=None):
        # NDJSON already carries progress. Do not log every terminal redraw as
        # a warning, but keep any explicit messages and stderr diagnostics.
        if msg is not None or stage_ref[0] != 'inference':
            return display(self, msg, pos)

    def restore():
        tqdm_module.tqdm.update = original_update
        if quiet:
            tqdm_module.tqdm.display = display

    tqdm_module.tqdm.update = patched_update
    if quiet:
        tqdm_module.tqdm.display = quiet_progress
    return restore


def _known_windows_runtime():
    # 這些最佳化依賴套件的載入順序和編碼設定。不同版本維持套件預設行為。
    if sys.platform != "win32":
        return False
    from importlib.metadata import PackageNotFoundError, version

    try:
        return (version("audio-separator") in ("0.30.2", "0.44.5", "0.47.2")
                and version("librosa") == "0.11.0" and version("einops") == "0.8.2"
                and version("numba") in ("0.67.0", "0.68.1") and version("pydub") == "0.25.1"
                and version("torch").split("+")[0] == "2.6.0")
    except (PackageNotFoundError, OSError):
        return False


def _defer_librosa_kernels(factory):
    """Keep the original signatures and compile only if the kernel is called."""
    from functools import wraps

    targets = {
        "librosa.core.audio": {"_zc_wrapper"},
        "librosa.util.utils": {"_localmax", "_localmin", "__peak_pick", "_cabs2", "_phasor_angles"},
    }

    @wraps(factory)
    def deferred(*args, **kwargs):
        decorate = factory(*args, **kwargs)
        if args and callable(args[0]):
            return decorate

        def register(fn):
            if fn.__name__ not in targets.get(fn.__module__, ()):
                return decorate(fn)
            compiled = None

            @wraps(fn)
            def invoke(*values, **options):
                nonlocal compiled
                if compiled is None:
                    compiled = decorate(fn)
                return compiled(*values, **options)

            return invoke
        return register
    return deferred


def _prepare_separation_imports():
    # 每首歌各用一個行程，僅在分離前的單執行緒載入期間延後未用到的分析核心。
    global _imports_ready
    if _imports_ready:
        return
    import numba
    vectorize, guvectorize = numba.vectorize, numba.guvectorize
    try:
        numba.vectorize = _defer_librosa_kernels(vectorize)
        numba.guvectorize = _defer_librosa_kernels(guvectorize)
        import librosa.core.audio
        import librosa.util.utils
    finally:
        numba.vectorize, numba.guvectorize = vectorize, guvectorize
    librosa.core.audio.guvectorize = guvectorize

    # 這個 worker 只用 eager 推論，不用 torch.compile。einops 在載入時會選擇性
    # 向 Dynamo 登記，避免為了這個登記把整個編譯器載入。
    if "torch._dynamo" not in sys.modules:
        sys.modules["torch._dynamo"] = None
        try:
            import einops._torch_specific
        except ImportError:
            pass
        finally:
            sys.modules.pop("torch._dynamo", None)
    _imports_ready = True


def _source_info(input_path):
    try:
        import soundfile
        return soundfile.info(input_path)
    except (ImportError, OSError, RuntimeError, ValueError):
        return None


def _can_pair_mp3(model, info):
    # 僅限原本就會由 pydub 以 16-bit PCM 送給 FFmpeg 的預設雙軌輸出。
    if (info is None or not getattr(model, "output_dir", None) or str(getattr(model, "output_format", "")).lower() != "mp3"
            or getattr(model, "output_bitrate", None) is not None or getattr(model, "use_soundfile", True)):
        return False
    import shutil

    try:
        # 預留兩軌 44.1 kHz 雙聲道 PCM、兩軌 320k MP3、轉檔暫存及檔頭空間。
        required = (44100 * 2 * 2 * 4 + 40000 * 2) * info.duration + 64 * 1024**2
        return (info.subtype in ("MPEG_LAYER_III", "PCM_16") and info.channels in (1, 2)
                and 0 < info.duration < 3600 and shutil.disk_usage(model.output_dir).free > required)
    except (OSError, RuntimeError, ValueError):
        return False


def _run_stem_encoder(command):
    import subprocess

    # 取消時要在 supervisor 強制終止 worker 前關閉 FFmpeg，讓暫存可以正常清理。
    with subprocess.Popen(command, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                          creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0)) as process:
        deadline = time.monotonic() + 180
        while process.poll() is None:
            if _cancel_requested.wait(0.05):
                process.kill()
                raise _CancelledDuringInference()
            if time.monotonic() >= deadline:
                process.kill()
                raise subprocess.TimeoutExpired(command, 180)
        if process.returncode:
            raise subprocess.CalledProcessError(process.returncode, command)


def _encode_stems(outputs, temp_dir, output_dir):
    """Encode the separator's two PCM stems in a single FFmpeg process."""
    import subprocess
    from pydub import AudioSegment

    wavs = [os.path.join(temp_dir, os.path.basename(name)) for name in outputs]
    names = [os.path.splitext(os.path.basename(src))[0] + ".mp3" for src in wavs]
    encoded = [os.path.join(temp_dir, name) for name in names]
    if (len(names) != 2 or len(set(names)) != 2
            or any(not src.endswith(".wav") or not os.path.isfile(src) for src in wavs)):
        raise OSError("missing separation output")
    command = [AudioSegment.converter, "-nostdin", "-y", "-v", "error"]
    for src in wavs:
        command.extend(["-f", "wav", "-i", src])
    for index, target in enumerate(encoded):
        command.extend(["-map", f"{index}:a:0", "-b:a", "320k", "-f", "mp3", target])
    try:
        _run_stem_encoder(command)
        if any(os.path.getsize(path) == 0 for path in encoded):
            raise OSError("empty encoded stem")
    except (OSError, subprocess.SubprocessError):
        # 保留原本逐軌輸出的退路，不必再跑一整次推論。
        for src, target in zip(wavs, encoded):
            if _cancel_requested.is_set():
                raise _CancelledDuringInference()
            AudioSegment.from_wav(src).export(target, format="mp3", bitrate="320k").close()
    if _cancel_requested.is_set():
        raise _CancelledDuringInference()
    for src, name in zip(encoded, names):
        os.replace(src, os.path.join(output_dir, name))
    return names


def _kim_audio(info):
    import importlib.util
    if info is None or info.channels != 2 or not 33 <= info.duration < 3600:
        return None
    try:
        path = os.path.join(os.path.dirname(__file__), "kim_stream.py")
        spec = importlib.util.spec_from_file_location("kim_stream", path)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        return module
    except (ImportError, AttributeError, OSError, ValueError):
        return None


def _stream_encoder(module, model, tmp):
    from contextlib import ExitStack
    stack = ExitStack()
    try:
        attempt = stack.enter_context(module.prepare(model, tmp, _cancel_requested))
        return stack, attempt
    except (AttributeError, ImportError, OSError, RuntimeError, TypeError, ValueError):
        stack.close()
        return nullcontext(), None


@contextmanager
def _pcm_wav_writer(scratch):
    """Use pydub's PCM writer only for the separator's private 16-bit WAVs."""
    try:
        from audio_separator.separator import common_separator
        from pydub import AudioSegment
    except ImportError:
        yield
        return
    if getattr(common_separator, "AudioSegment", None) is not AudioSegment:
        yield
        return

    directory = os.path.normcase(os.path.abspath(scratch))

    class PcmWavSegment(AudioSegment):
        def export(self, out_f=None, *args, **kwargs):
            # The samples are already little-endian s16. Requesting the same
            # format as an FFmpeg parameter disables pydub's direct WAV path.
            if (not args and kwargs == {"format": "wav", "parameters": ["-sample_fmt", "s16"]}
                    and self.sample_width == 2 and self.channels == 2 and self.frame_rate == 44100
                    and isinstance(out_f, str) and out_f.lower().endswith(".wav")
                    and os.path.normcase(os.path.dirname(os.path.abspath(out_f))) == directory):
                return super().export(out_f, format="wav")
            return super().export(out_f, *args, **kwargs)

    # One job per worker. Leave pydub itself and the MP3 exporter unchanged.
    common_separator.AudioSegment = PcmWavSegment
    try:
        yield
    finally:
        common_separator.AudioSegment = AudioSegment


def _separate_mp3(sep, input_path, output_dir, timings, *, stream=None):
    import tempfile
    import wave

    model = sep.model_instance
    original_format, original_dir = model.output_format, model.output_dir
    try:
        scratch = tempfile.TemporaryDirectory(prefix=".stems-", dir=output_dir)
    except OSError:
        return sep.separate(input_path)
    with scratch as tmp:
        context, attempt = _stream_encoder(stream, model, tmp) if stream else (nullcontext(), None)
        staged = None
        with context:
            model.output_format, model.output_dir = "wav", tmp
            try:
                with _pcm_wav_writer(tmp):
                    outputs = sep.separate(input_path)
            finally:
                model.output_format, model.output_dir = original_format, original_dir
            if not outputs or _cancel_requested.is_set():
                return outputs
            start = time.perf_counter()
            if attempt is not None:
                try:
                    staged = attempt.verify(outputs, tmp)
                except (OSError, ValueError, RuntimeError, ImportError, EOFError, wave.Error):
                    pass
        # The speculative writer has stopped. Any mismatch, unsupported
        # stream or failed encoder falls back to the two original WAVs.
        if _cancel_requested.is_set():
            raise _CancelledDuringInference()
        if attempt is not None:
            timings["verifiedOverlap"] = bool(staged)
        if staged:
            names = [os.path.splitext(os.path.basename(src))[0] + ".mp3" for src in outputs]
            for src, name in zip(staged, names):
                os.replace(src, os.path.join(output_dir, name))
        else:
            names = _encode_stems(outputs, tmp, output_dir)
        timings["writeS"] = round(timings.get("writeS", 0.0) + time.perf_counter() - start, 2)
        return names


def _prefer_blocking_cuda_wait():
    """讓單曲 worker 等 GPU 時休眠，保留既有 CUDA context 和使用者的排程選擇。"""
    if sys.platform != "win32" or os.environ.get("CUDA_VISIBLE_DEVICES") in ("", "-1"):
        return False

    try:
        import ctypes
        import torch

        if torch.version.cuda != "12.4" or torch.cuda.is_initialized():
            return False
        # 在 PyTorch 建立 primary context 之前只指定等待方式，不建立或重設 context。
        cu = ctypes.WinDLL("nvcuda.dll", winmode=0x800)  # LOAD_LIBRARY_SEARCH_SYSTEM32
        device = ctypes.c_int()
        flags = ctypes.c_uint()
        active = ctypes.c_int()
        if cu.cuInit(0) or cu.cuDeviceGet(ctypes.byref(device), 0):
            return False
        if cu.cuDevicePrimaryCtxGetState(device, ctypes.byref(flags), ctypes.byref(active)):
            return False
        if active.value or flags.value:
            return False
        # CU_CTX_SCHED_BLOCKING_SYNC，僅此行程有效。設定被拒絕就沿用驅動預設。
        return cu.cuDevicePrimaryCtxSetFlags_v2(device, 0x04) == 0
    except (ImportError, OSError, AttributeError):
        return False


def _prepare_kim_cuda(sep):
    import importlib.util

    if getattr(getattr(sep, "torch_device", None), "type", None) != "cuda":
        return None
    # 嵌入版 Python 的搜尋路徑不包含腳本目錄。舊安裝若缺此選用元件，沿用套件原版。
    try:
        path = os.path.join(os.path.dirname(__file__), "kim_cuda.py")
        spec = importlib.util.spec_from_file_location("kim_cuda", path)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        # 權重搬上顯卡後才查，會把自己造成的負載誤認為背景繪圖。
        return module, module.background_load()
    except (ImportError, OSError, AttributeError, RuntimeError, ValueError, TypeError):
        return None


def _kim_cuda_context(sep, info, prepared=None):
    # 短片段仍有完整的推論視窗，需要相同的顯存保護和取消檢查。
    if (not prepared or info is None or info.duration <= 0
            or getattr(getattr(sep, "torch_device", None), "type", None) != "cuda"):
        return nullcontext()
    module, background = prepared
    os.environ.setdefault("USE_PYTORCH_KERNEL_CACHE", "0")

    def check_cancelled():
        if _cancel_requested.is_set():
            raise _CancelledDuringInference()

    return module.optimized(sep.model_instance, background, check_cancelled)


def _kim_cpu_context(sep):
    import importlib.util
    if getattr(getattr(sep, "torch_device", None), "type", None) != "cpu":
        return nullcontext()
    try:
        path = os.path.join(os.path.dirname(__file__), "kim_cpu.py")
        spec = importlib.util.spec_from_file_location("kim_cpu", path)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
    except (ImportError, OSError, AttributeError, RuntimeError, ValueError, TypeError):
        return nullcontext()

    def check_cancelled():
        if _cancel_requested.is_set():
            raise _CancelledDuringInference()

    return module.optimized(sep.model_instance, check_cancelled)


def _load_separation_model(sep, model_filename, model_dir):
    """Read the Kim checkpoint on CPU before the loader moves the model to CUDA."""
    if (model_filename != "vocals_mel_band_roformer.ckpt" or not model_dir
            or getattr(getattr(sep, "torch_device", None), "type", None) != "cuda"):
        return sep.load_model(model_filename=model_filename)

    import torch
    import zipfile

    # audio_separator 先在 CPU 建模型，再把 checkpoint 複製進去、整顆搬上顯卡。
    # 直接載入 CUDA 會讓權重多走一次來回，載入時還會同時佔用兩份顯存。
    # 每個 worker 只跑一首，此時取消監聽也尚未啟動。只攔截這一個檔案。
    checkpoint = os.path.abspath(os.path.join(model_dir, model_filename))
    original_load = torch.load

    def load(path, *args, **kwargs):
        if (not args and isinstance(path, (str, os.PathLike))
                and os.path.abspath(path) == checkpoint
                and str(kwargs.get("map_location")).split(":")[0] == "cuda"):
            kwargs["map_location"] = "cpu"
            if "mmap" not in kwargs and zipfile.is_zipfile(path):
                try:
                    return original_load(path, **kwargs, mmap=True)
                except (OSError, RuntimeError, TypeError) as exc:
                    # 舊版 PyTorch 或不支援映射的檔案系統，照原本的方式讀入。
                    if not isinstance(exc, OSError) and "mmap" not in str(exc).lower():
                        raise
        return original_load(path, *args, **kwargs)

    torch.load = load
    try:
        return sep.load_model(model_filename=model_filename)
    finally:
        torch.load = original_load


def _is_gpu_oom(message):
    return any(marker in message for marker in (
        "CUDA out of memory", "CUDA error: out of memory", "MPS backend out of memory"))


def _load_model_for_job(sep, model_filename, model_dir):
    try:
        return _load_separation_model(sep, model_filename, model_dir)
    except SystemExit as exc:
        # MDXC can call sys.exit(1) while handling a CUDA allocation error.
        # Only the underlying error merits skipping the normal GPU retries.
        cause = exc.__cause__ or exc.__context__
        for _ in range(6):
            if cause is None:
                break
            if _is_gpu_oom(str(cause)):
                raise RuntimeError(str(cause)) from exc
            cause = cause.__cause__ or cause.__context__
        raise


def _select_stems(output_paths):
    # The separator appends its role to the input stem. A parent directory
    # or the original title can already contain any of the same markers.
    vocal = instrumental = None
    for path in output_paths:
        name = os.path.basename(path).lower()
        voice = name.rfind("(vocals)")
        backing = max(name.rfind("(other)"), name.rfind("(instrumental)"))
        if voice > backing and vocal is None:
            vocal = path
        elif backing > voice and instrumental is None:
            instrumental = path
    return vocal, instrumental


def _run_real_job(job_id, params):
    input_path = params.get("inputPath")
    output_dir = params.get("outputDir")
    model_filename = params.get("model", "vocals_mel_band_roformer.ckpt")
    model_file_dir = params.get("modelFileDir")
    use_autocast = params.get("useAutocast", True)
    if _IS_MAC:
        # MPS 先用最保守、官方標示支援的 fp32，不開 autocast
        use_autocast = False

    if not input_path or not os.path.isfile(input_path):
        _emit({"id": job_id, "error": {"code": "INPUT_UNREADABLE", "retryable": False, "message": f"input file not found: {input_path}"}})
        return
    if not output_dir:
        _emit({"id": job_id, "error": {"code": "INTERNAL", "retryable": False, "message": "outputDir missing"}})
        return
    os.makedirs(output_dir, exist_ok=True)

    _emit({"id": job_id, "event": "progress", "stage": "load", "progress": 0.0})

    restore_tqdm = lambda: None  # noqa: E731 - 若 import/load_model 階段就失敗，finally 仍要有東西可呼叫

    # audio_separator 自己把 sep.separate() 內部的例外 catch 住、印完 log 就回傳
    # 空結果，不會往外拋（2026-08-18 實測發現：CUDA OOM 也是這樣被吞掉的，我們的
    # except Exception 完全看不到它）。掛一個 logging.Handler 偷看 ERROR log
    # 內容，才知道「回傳空結果」的真正原因是不是 OOM，藉此決定要不要觸發 A4 的
    # CPU 降級（跟一般錯誤不同，OOM 才值得自動重試）。
    import logging

    class _OomSniffer(logging.Handler):
        saw_oom = False

        def emit(self, record):
            message = record.getMessage()
            if _is_gpu_oom(message):
                self.saw_oom = True

    oom_sniffer = _OomSniffer()
    logging.getLogger().addHandler(oom_sniffer)

    # 各階段花的秒數，跟結果一起回報，Node 只寫進本機日誌（不送匿名統計）。
    timings = {}
    mark = time.perf_counter()

    def lap(key):
        nonlocal mark
        now = time.perf_counter()
        timings[key] = round(now - mark, 2)
        mark = now

    try:
        # watcher thread 故意延後到這裡（import + load_model 都跑完）才啟動，
        # 見 main() 裡那段註解——heavy import 當下有背景 thread 在 blocking 讀
        # stdin 會直接卡死。這代表 import/load 這幾秒鐘理論上「取消」還沒有效，
        # 這段若已按取消，supervisor 的逾時保護會終止這一個 worker。
        from audio_separator.separator import Separator
        optimize = (model_filename == "vocals_mel_band_roformer.ckpt" and model_file_dir
                    and _known_windows_runtime())
        if optimize:
            _prepare_separation_imports()
        use_kim_cuda = optimize and use_autocast and not params.get("forceCpu")
        if use_kim_cuda:
            _prefer_blocking_cuda_wait()
        lap("importS")

        # 2026-08-22：第一次真的分離某首歌時，Separator()/load_model() 會自己下載
        # 模型權重（Kim checkpoint 900MB+），這段下載本來完全沒有進度事件——hook
        # 提早裝在這裡（import 完成之後、load_model 之前），下載的 tqdm 進度才會
        # 一起被轉成 NDJSON。stage_ref 是可變的一格陣列，讓同一個 hook 在「下載
        # 模型」跟「推論」兩個階段回報不同的 stage 名稱，不用重裝兩次。
        stage_ref = ["download-model"]
        restore_tqdm = _install_progress_and_cancel_hook(job_id, stage_ref)

        # 測試專用：人為限制這個 process 能配置的顯存上限，逼真的觸發 GPU_OOM
        # 來驗證 A4 的降級鏈,不用等真的低顯存硬體（跟 vram_limit_test.py 同技巧）。
        # 只有測試腳本會傳這個參數，正式流程不會用到。
        simulate_vram_limit_gb = params.get("_simulateVramLimitGb")
        if simulate_vram_limit_gb and not os.environ.get("CUDA_VISIBLE_DEVICES") == "-1":
            import torch
            total = torch.cuda.get_device_properties(0).total_memory
            torch.cuda.set_per_process_memory_fraction((simulate_vram_limit_gb * 1024**3) / total, device=0)

        if _IS_MAC and params.get("forceCpu"):
            _disable_mps_for_cpu_run()
        sep = Separator(
            model_file_dir=model_file_dir,
            output_dir=output_dir,
            output_format=params.get("outputFormat", "mp3"),
            use_autocast=bool(use_autocast),
        )
        prepared = _prepare_kim_cuda(sep) if use_kim_cuda else None
        info = _source_info(input_path) if optimize else None
        audio = _kim_audio(info) if prepared else None
        pending = audio.decode_early(input_path, info) if audio else None
        lap("initS")
        with prepared[0].direct_load() if prepared else nullcontext():
            _load_model_for_job(sep, model_filename, model_file_dir)
        lap("loadModelS")
        model_instance = getattr(sep, "model_instance", None)
        if model_instance is not None:
            _time_calls(model_instance, "prepare_mix", timings, "readAudioS")
            _time_calls(model_instance, "demix", timings, "inferenceS")
            _time_calls(model_instance, "final_process", timings, "writeS")

        # watcher thread 故意延後到這裡（import + load_model 都跑完）才啟動，
        # 見上面／main() 的說明：heavy import 當下有背景 thread 在 blocking 讀
        # stdin 會直接卡死。tqdm hook 已經提早裝好了，這裡只補上取消監聽。
        threading.Thread(target=_watch_stdin_for_cancel, daemon=True).start()
        if _cancel_requested.is_set():
            raise _CancelledDuringInference()

        stage_ref[0] = "inference"
        _emit({"id": job_id, "event": "progress", "stage": "inference", "progress": 0.0})
        mark = time.perf_counter()
        take_decode = audio.take_decode(pending) if audio else nullcontext()
        cpu = _kim_cpu_context(sep) if optimize and use_autocast and prepared is None else nullcontext()
        with _kim_cuda_context(sep, info, prepared), take_decode, cpu as cpu_status:
            if _can_pair_mp3(model_instance, info):
                outputs = _separate_mp3(sep, input_path, output_dir, timings, stream=audio)
            else:
                outputs = sep.separate(input_path)
            staging = getattr(getattr(model_instance, "model_run", None), "_kim_staging", None)
            if cpu_status and cpu_status.get("threads") and not cpu_status.get("failed"):
                timings["cpuLinearThreads"] = cpu_status["threads"]
            if staging:
                timings["stagedWeightsMiB"] = round(staging[0] / 1024**2, 1)
                timings["stagingBufferMiB"] = round(staging[1] / 1024**2, 1)
        # 分離套件可能攔下進度回呼的取消例外，回傳空陣列。取消不能誤報為可重試的失敗。
        if _cancel_requested.is_set():
            raise _CancelledDuringInference()
        lap("separateS")
        timings["totalS"] = round(time.perf_counter() - _T_PROCESS_START, 2)
        # Single-use worker. Include even short-lived PyTorch peaks missed by
        # periodic sampling. This excludes the driver and other GPU users.
        if prepared:
            try:
                import torch
                timings["cudaAllocatedMiB"] = round(torch.cuda.max_memory_allocated() / 1024**2, 1)
                timings["cudaReservedMiB"] = round(torch.cuda.max_memory_reserved() / 1024**2, 1)
            except (AttributeError, RuntimeError, TypeError):
                pass
        if not outputs:
            if oom_sniffer.saw_oom:
                _emit({"id": job_id, "error": {"code": "GPU_OOM", "retryable": True, "message": "CUDA out of memory (caught via audio_separator's own log output, not a raised exception)"}})
            else:
                _emit({"id": job_id, "error": {"code": "INTERNAL", "retryable": True, "message": "separation produced no output files"}})
            return

        output_paths = [os.path.join(output_dir, name) for name in outputs]
        vocal, instrumental = _select_stems(output_paths)
        device = getattr(getattr(sep, "torch_device", None), "type", None)
        _emit({"id": job_id, "result": {"vocal": vocal, "instrumental": instrumental, "files": output_paths,
                                        "device": device if device in ("cuda", "mps", "cpu") else None,
                                        "timing": timings}})
    except _CancelledDuringInference:
        _emit({"id": job_id, "error": {"code": "CANCELLED", "retryable": False}})
    except Exception as exc:  # noqa: BLE001 — 使用者永遠不該看到 PyTorch stack trace，這裡就是那道最後防線
        message = str(exc)
        code = "GPU_OOM" if _is_gpu_oom(message) else "INTERNAL"
        _emit({"id": job_id, "error": {"code": code, "retryable": True, "message": message}})
    finally:
        restore_tqdm()
        logging.getLogger().removeHandler(oom_sniffer)


def _probe_cuda():
    try:
        import torch
        _prefer_blocking_cuda_wait()
        available = bool(torch.cuda.is_available())
        return {"implemented": True, "cudaAvailable": available, "mpsAvailable": False,
                "deviceName": torch.cuda.get_device_name(0) if available else None}
    except Exception as exc:
        return {"implemented": True, "cudaAvailable": False, "error": str(exc)}


def _preload_imports():
    try:
        import audio_separator.separator
        if _known_windows_runtime():
            _prepare_separation_imports()
            from audio_separator.separator.uvr_lib_v5.roformer import mel_band_roformer
            from audio_separator.separator.architectures import mdxc_separator
    except Exception:
        # Let the ordinary job report any missing dependency.
        pass


def _read_first_request():
    # Import-only and probe workers are launched only by the supervisor.
    # It rejects CPU retries, fake jobs and a changed PATH before handoff.
    prepared_worker = sys.platform == "win32" and sys.argv[1:] == ["--prepare-import"]
    if prepared_worker:
        _preload_imports()

    line = sys.stdin.readline()
    request = json.loads(line) if line.strip() else None
    if sys.platform == "win32" and (prepared_worker or sys.argv[1:] == ["--probe"]):
        while request and request.get("method") == "probe":
            # A confirmed import can continue loading CPU packages after
            # answering. No tensor or model is allocated until dispatch.
            preload = request.get("forImport") is True and not prepared_worker
            result = _probe_cuda()
            _emit({"probe": result, "importReady": preload})
            if preload and result["cudaAvailable"]:
                _preload_imports()
                prepared_worker = True
            line = sys.stdin.readline()
            request = json.loads(line) if line.strip() else None
    if request and request.get("params", {}).get("forceCpu"):
        # For regular workers this must run before any third-party import.
        if prepared_worker or sys.argv[1:] == ["--probe"]:
            raise RuntimeError("CPU fallback requires a fresh worker")
        os.environ["CUDA_VISIBLE_DEVICES"] = "-1"
    return request


def main():
    global _T_PROCESS_START
    request = _read_first_request()
    _T_PROCESS_START = time.perf_counter()
    if request is None:
        sys.exit(1)
    job_id = request.get("id")
    params = request.get("params", {})

    if params.get("fake"):
        # 假 job 沒有重量級 import，直接啟動 watcher 沒有下面那個問題。
        threading.Thread(target=_watch_stdin_for_cancel, daemon=True).start()
        _run_fake_job(job_id, params)
    else:
        # 注意：watcher thread 故意不在這裡先啟動——2026-08-18 實測發現，一個背景
        # thread 在 blocking 讀 stdin（`for line in sys.stdin`）的情況下，
        # `from audio_separator.separator import Separator` 這個重量級 import
        # 會整個卡死不返回（用三層 Node->Python->Python 的最小重現版本才抓到；
        # 兩層 Python 巢狀、或沒有背景 thread 都不會重現，原因目前不明，猜測
        # 跟 torch/onnxruntime import 當下對執行緒環境的偵測有關，沒有再深究）。
        # `_run_real_job()` 自己會在 import／load_model 都跑完、真正進入
        # inference 之前才啟動這個 thread。
        _run_real_job(job_id, params)


if __name__ == "__main__":
    main()
