"""Precise lyric sync worker (Zipformer zh / optional SenseVoice ja, ko, en): phoneme-level evidence from a small speech model.

Long-lived JSON-lines process: one request per stdin line, one response per stdout line.
Logs go to stderr. Started on demand by server/services/align-model-jobs.js and closed
again after it has been idle for a while, so the model only holds GPU memory while in use.

Requests (all carry an integer "id" that the response echoes):
  {"op": "ping"}
  {"op": "warmup"}                      load the model and run it once (compiles GPU kernels)
  {"op": "global", "pcm": path, "cacheKey": str, "versions": [{"key": str, "lines": [...]}]}
        whole-song offset per lyric version: offsetMs (lyric time - audio time, same sign as
        the app's track offset), peakZ, peakRatio, units
  {"op": "lines", "pcm": path, "cacheKey": str, "lines": [...], "offsetMs": int, "bandSec": 8, "lineBaseOffsets": [...], "language": "zh"}
"pcm" is raw 16 kHz mono float32 little-endian audio the server already decoded (one shared ffmpeg
queue, so this worker never runs ffmpeg itself); "cacheKey" names the recording so a second request
for the same song reuses the model output.
        per-line forced alignment around a whole-song offset: onsets (audio ms) + confidence
Lines: [{"time": ms, "duration": ms, "text": str, "words": [{"text", "start", "duration"}]}],
Chinese text is simplified by the caller. Other languages retain their native script.

The default model is the sherpa-onnx small Chinese Zipformer CTC (Apache-2.0, k2-fsa). Two builds:
fp16 runs on DirectML (any DX12 GPU), int8 runs on CPU; each crashes on the other device,
so the caller passes which file to load.
"""
import json
import os
import re
import sys
import time
import traceback

import numpy as np

MODEL_PATH = os.environ.get('ELITESAND_ALIGN_MODEL', '')
BPE_PATH = os.environ.get('ELITESAND_ALIGN_BPE', '')
DEVICE = os.environ.get('ELITESAND_ALIGN_DEVICE', 'dml')     # 'dml' or 'cpu'

SR = 16000
HOP = 160                     # 10 ms analysis frames
SUB = 4                       # the model emits one frame per 40 ms
CHUNK = 3000                  # frames (30 s) scored per model call
CTX = 200                     # frames (2 s) of context on each side, discarded
WIN = CHUNK + 2 * CTX         # every call has the same length: DirectML recompiles per input shape
MAX_LAG = 6000                # +-60 s searched for the whole-song offset
NEG = -1e12

_session = None
_sp = None
_post_key = None
_post = None
_sense_cache = None


def log(msg):
    sys.stderr.write(f'[align] {msg}\n')
    sys.stderr.flush()


# ---- byte-level BPE input mapping -------------------------------------------------------------
# The tokenizer was trained on text whose UTF-8 bytes are first mapped to printable characters.
# Same mapping as fairseq's byte_utils (MIT, Facebook) as used by icefall: byte b -> chr(table[b]).
_RANGES = [(256, 287), (32, 126), (288, 305), (308, 318), (321, 328), (330, 382), (384, 422)]
_BYTE_CHARS = [chr(c) for lo, hi in _RANGES for c in range(lo, hi + 1)]
assert len(_BYTE_CHARS) == 256


def byte_encode(text):
    return ''.join(_BYTE_CHARS[b] for b in ' '.join(text.split()).encode('utf-8'))


def tokenizer():
    global _sp
    if _sp is None:
        import sentencepiece as spm
        _sp = spm.SentencePieceProcessor()
        _sp.load(BPE_PATH)
    return _sp


def char_ids(ch):
    return [i for i in tokenizer().encode(byte_encode(ch), out_type=int) if i > 2]


# ---- model -------------------------------------------------------------------------------------
def session():
    global _session
    if _session is None:
        import onnxruntime as ort
        if hasattr(ort, "disable_telemetry_events"):
            ort.disable_telemetry_events()
        opt = ort.SessionOptions()
        opt.log_severity_level = 3
        if DEVICE == 'cpu':
            # Keep CPU inference off the rest of the OBS encoder's cores.
            opt.inter_op_num_threads = 1
            opt.intra_op_num_threads = 2
        providers = ['DmlExecutionProvider', 'CPUExecutionProvider'] if DEVICE == 'dml' else ['CPUExecutionProvider']
        t = time.time()
        _session = ort.InferenceSession(MODEL_PATH, opt, providers=providers)
        used = _session.get_providers()
        if DEVICE == 'dml' and 'DmlExecutionProvider' not in used:
            raise RuntimeError('DirectML is not available on this computer')
        log(f'model loaded in {time.time() - t:.1f}s on {used[0]}')
    return _session


def fbank(wav, sense=False):
    import kaldi_native_fbank as knf
    opts = knf.FbankOptions()
    opts.frame_opts.dither = 0
    opts.frame_opts.snip_edges = False
    opts.frame_opts.samp_freq = SR
    opts.mel_opts.num_bins = 80
    opts.mel_opts.high_freq = 0 if sense else -400
    if sense:
        opts.frame_opts.window_type = 'hamming'
        opts.frame_opts.snip_edges = True
    fb = knf.OnlineFbank(opts)
    fb.accept_waveform(SR, wav.tolist())
    fb.input_finished()
    return np.stack([fb.get_frame(i) for i in range(fb.num_frames_ready)]).astype(np.float32)


def run_window(feats):
    lp = session().run(['log_probs'], {'x': feats[None], 'x_lens': np.array([feats.shape[0]], dtype=np.int64)})[0][0]
    return lp.astype(np.float32)          # [T/4, vocab]


def posteriors(req):
    """Log-probabilities [vocab, T] at 10 ms (40 ms model frames repeated). Last song is kept in memory."""
    global _post_key, _post
    key = str(req.get('cacheKey') or req['pcm'])
    if key == _post_key:
        return _post
    t = time.time()
    wav = np.fromfile(req['pcm'], dtype='<f4')
    total = len(wav) // HOP
    padded = np.concatenate([np.zeros(CTX * HOP, dtype=np.float32), wav, np.zeros((WIN + CHUNK) * HOP, dtype=np.float32)])
    out = None
    for f0 in range(0, total, CHUNK):
        lp = run_window(fbank(padded[f0 * HOP:(f0 + WIN) * HOP])[:WIN])
        if out is None:
            out = np.full((lp.shape[1], total), -20.0, dtype=np.float32)
        lp10 = np.repeat(lp.T, SUB, axis=1)
        n = min(CHUNK, total - f0)
        seg = lp10[:, CTX:CTX + n]
        out[:, f0:f0 + seg.shape[1]] = seg
    if out is None:
        raise ValueError('audio is empty')
    _post_key, _post = key, out
    log(f'posteriors for {total / 100:.0f}s of audio in {time.time() - t:.1f}s')
    return out


# ---- lyrics -> scoring units -------------------------------------------------------------------
def is_han(ch):
    o = ord(ch)
    return 0x4e00 <= o <= 0x9fff or 0x3400 <= o <= 0x4dbf


def sense_posteriors(req, units, language, extra_ids=()):
    """sherpa-onnx SenseVoice-Small. Keep only blank and requested token columns at native rate."""
    global _sense_cache
    key = (req.get('cacheKey'), language)
    requested = {0, *extra_ids} | {tid for u in units for tid in u['ids']}
    if key[0] and _sense_cache and key == _sense_cache[0] and requested.issubset(_sense_cache[1]):
        # The line pass may omit a row with an unknown token. Its remaining
        # columns still have exactly the same posterior as the global pass.
        _, indices, compact, total = _sense_cache
        if total * sum(len(u['ids']) for u in units) > 100000000:
            raise ValueError('alignment exceeds worker memory budget')
        for u in units:
            u['ids'] = [indices[tid] for tid in u['ids']]
        return compact, 6
    _sense_cache = None
    model = session()
    meta = model.get_modelmeta().custom_metadata_map
    if meta['model_type'] != 'sense_voice_ctc' or meta['normalize_samples'] != '0':
        raise ValueError('unsupported SenseVoice export')
    m, stride = int(meta['lfr_window_size']), int(meta['lfr_window_shift'])
    if (m, stride) != (7, 6) or int(meta['vocab_size']) != tokenizer().get_piece_size():
        raise ValueError('incompatible frontend or tokenizer')
    mean = np.fromstring(meta['neg_mean'], sep=',', dtype=np.float32)
    scale = np.fromstring(meta['inv_stddev'], sep=',', dtype=np.float32)
    wav = np.fromfile(req['pcm'], dtype='<f4')
    vocab = sorted(requested)
    remap = {tid: i for i, tid in enumerate(vocab)}
    for u in units:
        u['ids'] = [remap[tid] for tid in u['ids']]
    total = len(wav) // HOP
    # Bound compact posterior expansion and the DP emission/backtrace matrices.
    if total * len(vocab) > 24000000 or total * sum(len(u['ids']) for u in units) > 100000000:
        raise ValueError('alignment exceeds worker memory budget')
    context = 198  # multiple of stride, so chunk origins stay on the same grid
    padded = np.pad(wav, (context * HOP, (CHUNK + context + m) * HOP))
    chunks = []
    for start in range(0, total, CHUNK):
        n = min(total - start, CHUNK)
        count = (n + stride - 1) // stride
        size = n + 2 * context
        fb = fbank(padded[start * HOP:(start + size + m) * HOP] * 32768, sense=True)
        idx = np.arange(0, size, stride)[:, None] + np.arange(m) - m // 2
        stacked = fb[idx.clip(0, len(fb) - 1)].reshape(len(idx), m * 80)
        x = (stacked + mean) * scale
        feeds = {'x': x[None], 'x_length': np.array([len(x)], np.int32),
                 'language': np.array([int(meta['lang_' + language])], np.int32),
                 'text_norm': np.array([int(meta['without_itn'])], np.int32)}
        first = 4 + context // stride  # discard language, emotion, event, ITN queries
        logits = model.run(['logits'], feeds)[0][0, first:first + count].astype(np.float32)
        if logits.shape != (count, int(meta['vocab_size'])) or not np.isfinite(logits).all():
            raise ValueError('invalid SenseVoice logits')
        logits -= logits.max(axis=1, keepdims=True)
        chunks.append((logits[:, vocab] - np.log(np.exp(logits).sum(axis=1, keepdims=True))).T)
    compact = np.concatenate(chunks, axis=1)
    if key[0]:
        _sense_cache = (key, remap, compact, total)
    return compact, stride


def sense_language(lines, language):
    """Select the multilingual query for substantial code switching, not a single borrowed word."""
    text = ' '.join(str(l.get('text') or '') for l in lines if isinstance(l, dict))
    if language != 'zh' and len(re.findall('[a-zA-Z]', text)) >= 24 and len(re.findall('[ぁ-ヿ가-힣一-鿿]', text)) >= 8:
        return 'auto'
    return language


def lyric_units(lines, language='zh', *, scoring=False):
    """Characters or SentencePiece tokens with the time span the lyric file gives them: dict(line, s, e, ids) in seconds."""
    used = [(k, l) for k, l in enumerate(lines) if isinstance(l, dict) and str(l.get('text') or '').strip()]
    mixed_ko = scoring and language == 'auto' and any(re.search('[가-힣]', str(l['text'])) for _, l in used)
    out = []
    for n, (k, l) in enumerate(used):
        t0 = float(l.get('time') or 0) / 1000
        nxt = float(used[n + 1][1].get('time') or 0) / 1000 if n + 1 < len(used) else t0 + 6
        words = [w for w in (l.get('words') or []) if isinstance(w, dict) and w.get('duration')]
        spans = []
        if len(words) >= 2:
            for w in words:
                s = t0 + float(w.get('start') or 0) / 1000
                spans.append((str(w.get('text') or ''), s, s + float(w['duration']) / 1000))
        else:
            dur = float(l.get('duration') or 0)
            end = t0 + dur / 1000 if dur else min(nxt, t0 + 8)
            if nxt > t0:
                end = min(end, nxt)
            spans.append((str(l.get('text') or ''), t0, max(end, t0 + 0.5)))
        line_start = len(out)
        for text, s, e in spans:
            if language != 'zh':
                sp = tokenizer()
                if mixed_ko:
                    # Latin case and written punctuation should not dominate repeated
                    # Korean/English hooks. Keep every script and digit in the score.
                    text = re.sub(r'[^\w ]', ' ', text.lower())
                pieces = sp.encode(text.strip(), out_type=int)
                if not pieces:
                    continue
                valid = [tid > 0 and not sp.is_unknown(tid) and not sp.is_control(tid) for tid in pieces]
                if not scoring and not all(valid):
                    # Unknown tokens may share the blank ID. Drop the entire row, never shift
                    # its onset to a later word or renumber following owner indices.
                    del out[line_start:]
                    break
                step = (e - s) / len(pieces)
                for m, tid in enumerate(pieces):
                    # Preserve time slots occupied by unknown symbols during global voting.
                    if not valid[m]:
                        continue
                    out.append({'line': k, 's': s + m * step, 'e': s + (m + 1) * step, 'ids': [tid]})
                continue
            chars = [c for c in text if is_han(c)]
            if not chars:
                continue
            step = (e - s) / len(chars)
            for m, c in enumerate(chars):
                ids = char_ids(c)
                if ids:
                    out.append({'line': k, 's': s + m * step, 'e': s + (m + 1) * step, 'ids': ids})
    return out


# ---- whole-song offset -------------------------------------------------------------------------
def global_offset(prob, units, *, segment=False):
    """Slide the lyric's own character timeline over the per-frame character probabilities."""
    T = prob.shape[1]
    lags = np.arange(-MAX_LAG, MAX_LAG + 1)
    total = np.zeros(len(lags))
    cache = {}
    for u in units:
        key = tuple(sorted(set(u['ids'])))
        c = cache.get(key)
        if c is None:
            c = cache[key] = np.concatenate([[0.0], np.cumsum(prob[list(key)].sum(axis=0))])
        s = int(round(u['s'] * 100))
        e = max(s + 3, int(round(u['e'] * 100)))
        a = np.clip(s + lags, 0, T)
        b = np.clip(e + lags, 0, T)
        total += (c[b] - c[a]) / (e - s)
    best = int(np.argmax(total))
    z = (total[best] - total.mean()) / (total.std() + 1e-9)
    mask = np.abs(lags - lags[best]) > 150
    second = total[mask].max() if mask.any() else 0.0
    base = np.median(total)
    ratio = (total[best] - base) / max(second - base, 1e-6)
    result = {'offsetMs': int(-lags[best] * 10), 'peakZ': float(z), 'peakRatio': float(ratio), 'units': len(units)}
    if segment and 1 <= ratio <= 1 / 0.9 and z >= 6:
        # Repeated phrases: retain a near-tie only if both peaks stand out from
        # the third. Select globally without looking at the desired offset.
        runner = int(np.argmax(np.where(mask, total, -np.inf)))
        rest = mask & (np.abs(lags - lags[runner]) > 150)
        separation = (second - base) / max(total[rest].max() - base, 1e-6)
        runner_z = (second - total.mean()) / (total.std() + 1e-9)
        if separation >= 1.25 and runner_z >= 6:
            result['pairedOffsetMs'] = int(-lags[runner] * 10)
    return result


# ---- per-line forced alignment -----------------------------------------------------------------
def ctc_align(logp10, units, offset_ms, band_s, line_base_offsets=None, native_stride=None):
    """CTC forced alignment of the whole lyric; each token may only fire within +-band of where the
    lyric (shifted by the whole-song offset) expects it. Returns ({line: onset_ms}, {line: confidence})."""
    stride = native_stride or SUB
    lp = logp10 if native_stride else logp10[:, ::stride]
    T = lp.shape[1]
    toks, exp, owner = [], [], []
    for u in units:
        base = offset_ms if line_base_offsets is None else line_base_offsets[u['line']]
        if not np.isfinite(base):
            raise ValueError('invalid line offset')
        t0 = (u['s'] * 1000 - base) / (10 * stride)
        t1 = (u['e'] * 1000 - base) / (10 * stride)
        for m, tid in enumerate(u['ids']):
            toks.append(tid); exp.append(t0 + (t1 - t0) * m / len(u['ids'])); owner.append(u['line'])
    n = len(toks)
    if n == 0 or T < 2:
        return {}, {}
    S = 2 * n + 1
    ids = np.zeros(S, dtype=np.int64); ids[1::2] = toks
    e = np.zeros(S); e[1::2] = exp; e[2::2] = exp; e[0] = exp[0]
    band = band_s * 100 / stride
    lo = e - band; hi = e + band
    lo[0] = 0; hi[-1] = T - 1
    hi[0:-1:2] = np.maximum(hi[0:-1:2], np.append(hi[1::2], T - 1)[:len(hi[0:-1:2])])
    skip_ok = np.zeros(S, dtype=bool)
    skip_ok[3::2] = ids[3::2] != ids[1:-2:2]
    dp = np.full(S, NEG); dp[0] = lp[0, 0]; dp[1] = lp[ids[1], 0] if lo[1] <= 0 else NEG
    back = np.zeros((T, S), dtype=np.int8)
    idx = np.arange(S)
    # Reuse [stay, advance, skip] rows; unassigned transitions stay at NEG.
    # Gather only this frame, not a second full state-by-time emission matrix.
    choices = np.full((S, 3), NEG)
    skip_dst = np.flatnonzero(skip_ok)
    skip_src = skip_dst - 2
    for t in range(1, T):
        choices[:, 0] = dp
        choices[1:, 1] = dp[:-1]
        choices[skip_dst, 2] = dp[skip_src]
        ch = np.argmax(choices, axis=1)
        dp = np.maximum(choices[idx, ch] + lp[ids, t], NEG)
        dp[(t < lo) | (t > hi)] = NEG
        back[t] = ch
    if max(dp[-2:]) <= NEG / 2:
        return {}, {}
    s = S - 1 if dp[S - 1] >= dp[S - 2] else S - 2
    enter = np.full(S, -1)
    for t in range(T - 1, 0, -1):
        ch = int(back[t, s])
        if ch:
            enter[s] = t
            s -= ch
    if s == 1:
        enter[1] = 0
    onset, seen = {}, {}
    for k in range(n):
        si = 2 * k + 1
        if enter[si] < 0:
            continue
        line = owner[k]
        if line not in onset:
            onset[line] = int(enter[si] * 10 * stride)
        seen.setdefault(line, []).append(float(lp[ids[si], enter[si]:enter[si] + 2].max()))
    conf = {line: float(np.mean(v)) for line, v in seen.items()}
    return onset, conf


# ---- request loop ------------------------------------------------------------------------------
def score_version(prob, units):
    result = global_offset(prob, units)
    if len(units) >= 80 and len({u['line'] for u in units}) >= 12:
        result['segments'] = []
        for i in range(4):
            part = units[i * len(units) // 4:(i + 1) * len(units) // 4]
            result['segments'].append(global_offset(prob, part, segment=True) if len({u['line'] for u in part}) >= 2 else None)
    return result


def handle(req):
    op = req.get('op')
    if op == 'ping':
        return {'pong': True, 'device': DEVICE}
    if op == 'warmup':
        t = time.time()
        feats = np.zeros((WIN, 80), dtype=np.float32)
        run_window(feats)
        return {'seconds': round(time.time() - t, 2), 'device': DEVICE}
    if op == 'global' and req.get('language', 'zh') != 'zh':
        # Only the currently selected lyrics are eligible for multilingual rescue.
        version, = req['versions']
        language = sense_language(version['lines'], req['language'])
        units = lyric_units(version['lines'], language, scoring=True)
        if len(units) < 80 or len({u['line'] for u in units}) < 12:
            return {'results': {}}
        # Reserve the original spelling for the strict per-line pass so that
        # mixed lyrics do not require a second full CPU inference.
        extra_ids = set()
        if language == 'auto':
            extra_ids = {tid for u in lyric_units(version['lines'], language) for tid in u['ids']}
        compact, stride = sense_posteriors(req, units, language, extra_ids)
        prob = np.repeat(np.exp(compact), stride, axis=1)
        result = score_version(prob, units)
        return {'results': {version['key']: result}}
    if op == 'global':
        logp = posteriors(req)
        prob = np.exp(logp)
        results = {}
        for v in req.get('versions') or []:
            units = lyric_units(v.get('lines') or [])
            results[str(v.get('key'))] = score_version(prob, units) if len(units) >= 20 else {'units': len(units)}
        return {'results': results}
    if op == 'lines':
        lines = req.get('lines') or []
        language = sense_language(lines, req.get('language', 'zh'))
        bases = req.get('lineBaseOffsets')
        if bases is not None and (not isinstance(bases, list) or len(bases) != len(lines)):
            raise ValueError('lineBaseOffsets length mismatch')
        units = lyric_units(lines, language)
        if not units:
            return {'onsets': {}, 'conf': {}}
        if language == 'zh':
            logp, stride = posteriors(req), None
        else:
            logp, stride = sense_posteriors(req, units, language)
        onset, conf = ctc_align(logp, units, float(req.get('offsetMs') or 0),
                                float(req.get('bandSec') or 8), bases, stride)
        return {'onsets': {str(k): v for k, v in onset.items()}, 'conf': {str(k): round(v, 3) for k, v in conf.items()}}
    raise ValueError(f'unknown op {op!r}')


def main():
    for raw in sys.stdin:
        raw = raw.strip()
        if not raw:
            continue
        rid = None
        try:
            req = json.loads(raw)
            rid = req.get('id')
            t = time.time()
            res = handle(req)
            res.update({'id': rid, 'ok': True, 'ms': int((time.time() - t) * 1000)})
        except Exception as err:  # noqa: BLE001 - every failure goes back to the caller as data
            log(traceback.format_exc())
            res = {'id': rid, 'ok': False, 'error': f'{type(err).__name__}: {err}'[:500]}
        sys.stdout.write(json.dumps(res) + '\n')
        sys.stdout.flush()


if __name__ == '__main__':
    main()
