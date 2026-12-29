"""Speculative MP3 output for the single-target Kim worker.

The separator remains authoritative. Its two complete WAVs are produced even
when pipelining succeeds. The normal encoder handles every unverified case.
"""
import hashlib
import logging
import os
from pathlib import Path
import queue
import subprocess
import threading
import time
import wave
from contextlib import contextmanager
from importlib.metadata import version

_RATE = 44100
_CHUNK = 441 * 1100
# Bound buffering and retries even when an hours-long recording fits in RAM.
_MAX_FRAMES = 10 * 60 * _RATE


def _schedule(levels):
    """Keep the overlapping pair last. Delay quieter independent windows."""
    n = len(levels)
    if n < 9:
        return list(range(n))
    maxima = [max(max(col), 1e-8) for col in zip(*levels)]
    weights = (.28, .05, .40, .27)
    risks = [sum(w * item / scale for w, item, scale in zip(weights, row, maxima))
             for row in levels]
    # Ensure leading audio reaches the encoder first. Keep the last full
    # window before the overlapping pair early, even with a quiet outro.
    front = (n + 7) // 8
    k = max(3, round(n * .4))
    later = set()
    for j in range(k - 2, 0, -1):
        earliest = max(front, int((j + .35) * .90 * n / k))
        at = min((i for i in range(earliest, n - 3) if i not in later),
                 key=lambda i: (risks[i], -i), default=None)
        if at is not None:
            later.add(at)
    early = [i for i in range(n - 2) if i not in later]
    # Keep the contiguous prefix. Among the other early windows, look for
    # gain changes before the encoder starts, limiting discarded work.
    early[front:] = sorted(early[front:], key=lambda i: -risks[i])
    return early + sorted(later) + [n - 2, n - 1]


def _envelope(mix):
    # This estimate affects scheduling only. The actual gain is always
    # computed from the separated audio and checked against the full WAV.
    import numpy as np
    left, right = mix
    side = left - right
    return (float(max(mix.max(), -mix.min())), float(max(side.max(), -side.min())) / 2,
            float(np.sqrt(np.mean(left[::8] ** 2 + right[::8] ** 2) * .5)),
            float(np.sqrt(np.mean(side[::8] ** 2) * .25)))


def _pcm_hash(path, expected):
    digest = hashlib.sha256()
    with wave.open(str(path), 'rb') as src:
        if (src.getnchannels(), src.getsampwidth(), src.getframerate(), src.getnframes()) != (2, 2, _RATE, expected):
            return None
        count = 0
        while True:
            buf = src.readframes(65536)
            if not buf:
                break
            count += len(buf)
            digest.update(buf)
        if count != expected * 4:
            return None
    return digest.digest()


def _matches_mp3_length(frames, reported):
    if reported == frames:
        return True
    # MPEG-1 Layer III at 44.1 kHz. With FFmpeg/libmp3lame, the first
    # 1..46 samples of a final 1152-sample block can all be reported as
    # 47 (1152 - 576 encoder delay - 529 decoder delay). Accept that exact
    # endpoint only. The two complete PCM hashes and counts are still exact.
    tail = frames % 1152
    return 0 < tail < 47 and reported == frames - tail + 47


def _gain_steps(peak, threshold, repeat):
    """Predict the original PCM gain(s) without changing the separator's WAVs."""
    if not peak > threshold:
        return ()
    gain = threshold / peak
    if repeat:
        # 0.30.2 normalizes the stems again in its pydub writer. A peak
        # from the float32 array can round just above the threshold on
        # the first pass. Preserve the dtype, including NumPy's scalar
        # promotion rules. Combining the two factors changes PCM samples.
        cast = type(peak)
        rounded = cast(peak * cast(gain))
        if rounded > threshold:
            return gain, threshold / rounded
    return (gain,)


class _Encoder:
    """One bounded writer and one FFmpeg child, always reaped before retry."""

    def __init__(self, scratch, gains, cancel):
        from pydub import AudioSegment
        self.gains = gains
        self.cancel = cancel
        self.paths = [Path(scratch) / f"staged-{i}.mp3" for i in range(2)]
        self.queue = queue.Queue(48)
        self.done = False
        self.failed = False
        self.frames = 0
        self.hashes = [hashlib.sha256(), hashlib.sha256()]
        cmd = [AudioSegment.converter, '-nostdin', '-y', '-v', 'error', '-filter_threads', '1',
               '-threads', '1', '-probesize', '32', '-f', 's16le', '-ar', str(_RATE),
               '-ac', '4', '-channel_layout', 'quad', '-i', 'pipe:0']
        for i, path in enumerate(self.paths):
            pan = f'pan=stereo|c0=c{2*i}|c1=c{2*i+1}'
            cmd.extend(['-map', '0:a:0', '-filter:a', pan, '-b:a', '320k', '-f', 'mp3', str(path)])
        flags = getattr(subprocess, 'CREATE_NO_WINDOW', 0) | getattr(subprocess, 'BELOW_NORMAL_PRIORITY_CLASS', 0)
        self.process = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL,
                                        stderr=subprocess.DEVNULL, creationflags=flags)
        self.writer = threading.Thread(target=self._drain, daemon=True)
        try:
            self.writer.start()
        except BaseException:
            self.process.kill()
            self.process.wait()
            self.process.stdin.close()
            raise

    def _drain(self):
        import numpy as np
        try:
            with self.process.stdin as pipe:
                while not self.failed:
                    data = self.queue.get(timeout=45)
                    if data is None:
                        self.done = True
                        break
                    primary, mix = data
                    pair = np.empty((primary.shape[1], 4), dtype='<i2')
                    for index, audio in enumerate((mix - primary, primary)):
                        for gain in self.gains[index]:
                            audio = audio * gain
                        pcm = np.ascontiguousarray((audio.T * 32767).astype('<i2'))
                        self.hashes[index].update(pcm)
                        pair[:, index * 2:index * 2 + 2] = pcm
                    if self.failed or self.cancel.is_set():
                        return
                    # A busy machine may need seconds for an entire window.
                    # Expose real pipe progress, including the last partial one.
                    payload = memoryview(pair).cast('B')
                    for pos in range(0, len(payload), 65536):
                        if self.failed or self.cancel.is_set():
                            return
                        block = payload[pos:pos + 65536]
                        if pipe.write(block) != len(block):
                            self.failed = True
                            return
                        self.frames += len(block) // 8
        except (OSError, ValueError, TypeError, MemoryError, queue.Empty):
            self.failed = True

    def send(self, pair):
        try:
            self.queue.put_nowait(pair)
        except queue.Full:
            self.failed = True

    def close(self, abort=False):
        if not abort:
            # While the encoder is making progress do not discard the work
            # and run it again. Bound both a stalled pipe and the whole drain.
            last, moved = time.monotonic(), self.frames
            deadline = last + 90
            while (self.writer.is_alive() or self.process.poll() is None) and not self.failed:
                if self.cancel.wait(.02):
                    abort = True
                    break
                now = time.monotonic()
                if self.frames != moved:
                    last, moved = now, self.frames
                if now >= deadline or now - last >= 10:
                    abort = True
                    break
        if abort or self.failed:
            self.failed = True
            if self.process.poll() is None:
                self.process.kill()
            self.send(None)
        self.process.wait(timeout=3)
        self.writer.join(2)
        if self.writer.is_alive():
            raise TimeoutError('MP3 writer did not stop')
        return self.done and not self.failed and self.process.returncode == 0


class _Attempt:
    def __init__(self, model, scratch, cancel, *, repeat_normalize=False):
        self.repeat_normalize = repeat_normalize
        self.scratch = scratch
        self.cancel = cancel
        self.threshold = model.normalization_threshold
        self.encoder = None
        self.active = False
        self.blocks = {}
        self.retries = 0

    def plan(self, starts, mix, size, step):
        n = len(starts)
        frames = mix.shape[1]
        if (size != _CHUNK or n < 3 or step not in (8 * _RATE, size)
                or starts[-1] != frames - size or not 0 <= starts[-1] - starts[-2] <= step):
            return starts
        if step == size:
            if any(start != i * size for i, start in enumerate(starts[:-1])):
                return starts
            # Only the final pair intersects. Never alter the order of two
            # overlapping contributions, including a repeated end window.
            order = _schedule([_envelope(mix[:, s:s + size]) for s in starts])
        else:
            # Legacy packages advance by eight seconds, so every pair can
            # intersect and the last window can be repeated. Preserve order.
            if starts != [min(i, frames - size) for i in range(0, frames, step)]:
                return starts
            order = range(n)
        self.starts = starts
        self.order = list(order)
        self.ends = dict(zip(starts, starts[1:] + [frames]))
        self.mix = mix
        self.position = 0
        self.peaks = [0., 0.]
        self.started = [time.monotonic()]
        self.remaining = n
        self.frames = frames
        self.active = True
        return [starts[i] for i in self.order]

    def observe(self, result, window, start):
        import numpy as np
        if not self.active or self.cancel.is_set():
            return
        if (self.encoder and self.encoder.failed) or not _room_for_audio(self.frames):
            self.active = False
            self.abort()
            self.blocks.clear()
            return
        j = self.order[-self.remaining]
        self.remaining -= 1
        if self.starts[j] != start or window.numel() != _CHUNK or start in self.blocks:
            self.active = False
            return
        if j + 1 < len(self.starts) and self.starts[j + 1] == start:
            return
        end = self.ends[start]
        # Recreate the separator's count only for the completed prefix. The
        # separator still performs the full accumulation and normalization.
        weight = window.detach().cpu().numpy()
        den = np.zeros(end - start, dtype=np.float32)
        for other in self.starts[:j + 1]:
            offset = start - other
            if 0 <= offset < _CHUNK:
                shared = min(_CHUNK - offset, len(den))
                den[:shared] += weight[offset:offset + shared]
        np.maximum(den, np.float32(1e-10), out=den)
        primary = result[0, :, start:end].detach().cpu().numpy() / den
        raw = self.mix[:, start:end]
        if primary.dtype != np.float32 or primary.shape != raw.shape:
            self.active = False
            return
        self.blocks[start] = primary, raw
        for i, y in enumerate((raw - primary, primary)):
            self.peaks[i] = max(self.peaks[i], np.abs(y).max())
        gains = tuple(_gain_steps(v, self.threshold, self.repeat_normalize) for v in self.peaks)
        self.started.append(time.monotonic())
        if self.encoder and self.encoder.gains != gains:
            self.abort()
            self.retries += 1
            self.position = 0
            if self.retries > 2:
                self.active = False
                return
            if self.repeat_normalize and self.retries == 2 and self.remaining > 1:
                # Consecutive overlapping windows can see a rising peak.
                # Wait for one more before spending the last allowed restart.
                return
        if not self.encoder:
            samples = min(4, len(self.started) - 1)
            estimate = (self.started[-1] - self.started[-1 - samples]) / samples
            budget = .26 + .019 * self.frames / _RATE
            if (not self.retries and self.remaining > 1
                    and (self.remaining > len(self.ends) / 2 or self.remaining * estimate > budget)):
                return
            self.encoder = _Encoder(self.scratch, gains, self.cancel)
        while self.position in self.blocks:
            self.encoder.send(self.blocks[self.position])
            self.position = self.ends[self.position]
        if self.remaining == 0:
            self.encoder.send(None)

    def abort(self):
        if self.encoder:
            self.encoder.close(abort=True)
            self.encoder = None

    def verify(self, outputs, tmp):
        import soundfile
        encoder = self.encoder
        if not self.active or not encoder or self.remaining or self.position != self.frames:
            return None
        if len(outputs) != 2 or len({os.path.normcase(Path(name).name) for name in outputs}) != 2:
            return None
        # The separator has already closed both WAVs. Read them while
        # FFmpeg drains, but inspect the writer's hashes only after join.
        expected = []
        for name in outputs:
            path = Path(tmp) / Path(name).name
            if path.suffix != '.wav' or self.cancel.is_set():
                return None
            digest = _pcm_hash(path, self.frames)
            if digest is None:
                return None
            expected.append(digest)
        finished = encoder.close()
        self.encoder = None
        if not finished or encoder.frames != self.frames:
            return None
        reported = None
        for i, digest in enumerate(expected):
            if digest != encoder.hashes[i].digest():
                return None
            info = soundfile.info(str(encoder.paths[i]))
            if ((info.format, info.channels, info.samplerate) != ('MP3', 2, _RATE)
                    or not _matches_mp3_length(self.frames, info.frames)
                    or (reported is not None and reported != info.frames)):
                return None
            reported = info.frames
        return encoder.paths


@contextmanager
def _replace(obj, name, func):
    previous = vars(obj).get(name)
    inherited = name not in vars(obj)
    setattr(obj, name, func)
    try:
        yield
    finally:
        if inherited:
            delattr(obj, name)
        else:
            setattr(obj, name, previous)


def _room_for_audio(frames):
    # Keep a full PCM copy only while the system has ample physical RAM.
    if os.name != 'nt' or not 3 * _CHUNK <= frames <= _MAX_FRAMES:
        return False
    try:
        import ctypes
        status = (ctypes.c_uint64 * 8)()
        status[0] = ctypes.sizeof(status)
        if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(status)):
            # Two channels, temporary copies, WAV conversion and room for
            # foreground apps. Recheck during the job if their usage grows.
            reserve = 2 * 1024 ** 3 + frames * 64
            return min(status[2], status[4]) >= reserve
    except (OSError, AttributeError, ValueError, TypeError, ctypes.ArgumentError):
        pass
    return False


def _source_key(path):
    stat = os.stat(path)
    return os.path.normcase(os.path.abspath(path)), stat.st_ino, stat.st_size, stat.st_mtime_ns


def decode_early(path, info):
    """Run the normal decoder during model initialization, once per local input."""
    if (info is None or info.channels != 2 or info.subtype not in ("MPEG_LAYER_III", "PCM_16")
            or info.samplerate not in (44100, 48000) or not 33 <= info.duration <= _MAX_FRAMES / _RATE
            or not _room_for_audio(round(info.duration * _RATE))):
        return None
    try:
        from librosa import load
        key = _source_key(path)
    except (OSError, ValueError, AttributeError, ImportError):
        return None
    result = []

    def read():
        try:
            decoded = load(path, sr=44100, mono=False)
            if _source_key(path) == key:
                result.append(decoded)
        except Exception:
            # Best effort. The regular decoder will surface the original error.
            return

    thread = threading.Thread(target=read, daemon=True)
    try:
        thread.start()
    except RuntimeError:
        return None
    return load, key, result, thread


@contextmanager
def take_decode(pending):
    if pending is None:
        yield
        return
    import librosa

    original, key, result, thread = pending
    thread.join()
    if not result or librosa.load is not original:
        yield
        return

    def decode(path, *args, **kwargs):
        if result and not args and kwargs == {"sr": 44100, "mono": False}:
            try:
                if _source_key(path) == key:
                    return result.pop()
            except (OSError, ValueError, TypeError):
                pass
        return original(path, *args, **kwargs)

    librosa.load = decode
    try:
        yield
    finally:
        librosa.load = original
        result.clear()


@contextmanager
def prepare(model, scratch, cancel):
    """Scope hooks to one known, single-target, stereo, 16-bit job."""
    release = version('audio-separator')
    legacy = release in ('0.30.2', '0.44.5')
    supported = ((legacy or release == '0.47.2') and type(model).__name__ == 'MDXCSeparator'
                 and model.is_roformer and model.overlap == (8 if legacy else 1)
                 and model.is_primary_stem_main_target and not model.output_single_stem
                 and model.pitch_shift == 0 and model.sample_rate == _RATE
                 and model.amplification_threshold in (0, None))
    if not supported:
        yield None
        return
    attempt = _Attempt(model, scratch, cancel, repeat_normalize=release == '0.30.2')
    original_add = model.overlap_add
    original_starts = None if legacy else model._roformer_chunk_starts
    original_demix = model.demix

    def demix(mix, *args, **kwargs):
        can_try = (getattr(mix, 'ndim', 0) == 2 and mix.shape[0] == 2 and str(mix.dtype) == 'float32'
                   and 3 * _CHUNK <= mix.shape[1] <= _MAX_FRAMES
                   and (release == '0.30.2' or getattr(model, 'input_bit_depth', None) == 16)
                   and _room_for_audio(mix.shape[1]))
        if not can_try:
            return original_demix(mix, *args, **kwargs)

        def schedule(length, chunk, step):
            if legacy:
                starts = [min(i, length - chunk) for i in range(0, length, step)]
            else:
                starts = original_starts(length, chunk, step)
            if length != mix.shape[1] or attempt.active:
                return starts
            try:
                return attempt.plan(starts, mix, chunk, step)
            except (MemoryError, TypeError, ValueError, ArithmeticError):
                attempt.active = False
                return starts

        def observe(result, x, weights, start, length):
            result = original_add(result, x, weights, start, length)
            if attempt.active:
                try:
                    attempt.observe(result, weights, start)
                except (OSError, ArithmeticError, MemoryError, TypeError, AttributeError, KeyError,
                        IndexError, ValueError, RuntimeError, subprocess.SubprocessError) as exc:
                    attempt.active = False
                    logging.info("Using full WAV encoder (%s)", type(exc).__name__)
            return result

        try:
            with _replace(model, "overlap_add", observe):
                if legacy:
                    schedule(mix.shape[1], _CHUNK, 8 * _RATE)
                    return original_demix(mix, *args, **kwargs)
                with _replace(model, "_roformer_chunk_starts", schedule):
                    return original_demix(mix, *args, **kwargs)
        finally:
            attempt.mix = None
            attempt.blocks.clear()
            # Keep only live tensors while the CPU writes and verifies both WAVs.
            try:
                import torch
                torch.cuda.empty_cache()
            except (ImportError, AttributeError, OSError, RuntimeError):
                pass

    with _replace(model, "demix", demix):
        try:
            yield attempt
        finally:
            attempt.abort()
