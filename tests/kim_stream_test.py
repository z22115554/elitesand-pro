"""No GPU or third-party modules required. The on-device suite is kim_cuda_test.py."""
from contextlib import ExitStack
import ctypes
import hashlib
import importlib.util
from pathlib import Path
import sys
import tempfile
import threading
import unittest
from unittest.mock import MagicMock, Mock, patch
from types import SimpleNamespace
import wave


def load(name):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).resolve().parents[1] / "ai" / (name + ".py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


stream = load("kim_stream")
gpu = load("kim_cuda")
supervisor = load("supervisor")


class AudioTests(unittest.TestCase):
    def test_stem_roles_ignore_markers_in_directories_and_titles(self):
        select = load("worker")._select_stems
        for folder in ("downloads", "mix (vocals)", "mix (other)"):
            for title in ("demo", "歌 (vocals)", "demo (instrumental)", "my_(other)_mix (vocals)"):
                prefix = str(Path(folder) / title)
                vocal = prefix + "_(vocals)_vocals_mel_band_roformer.mp3"
                for stem in ("other", "instrumental"):
                    backing = prefix + "_(" + stem + ")_vocals_mel_band_roformer.mp3"
                    self.assertEqual(select([backing, vocal]), (vocal, backing))
                    self.assertEqual(select([vocal, backing]), (vocal, backing))

    def test_stem_roles_allow_missing_output_without_reusing_the_other(self):
        select = load("worker")._select_stems
        vocal = str(Path("(other)") / "song (instrumental)_(Vocals).wav")
        backing = str(Path("(vocals)") / "song (vocals)_(Other).wav")
        self.assertEqual(select([vocal]), (vocal, None))
        self.assertEqual(select([backing]), (None, backing))
        self.assertEqual(select([str(Path("(other)") / "unknown.wav")]), (None, None))
        self.assertEqual(select([]), (None, None))

    def test_preserve_each_float32_normalization_before_pcm_conversion(self):
        class F32(float):
            def __new__(cls, value):
                return super().__new__(cls, ctypes.c_float(value).value)

        def pcm(gains):
            value = F32(2529 / 7000)
            for gain in gains:
                value = F32(value * F32(gain))
            return int(F32(value * 32767))

        # The first pass on this peak rounds above 0.9. Combining the
        # factors or omitting the second one both change a PCM sample.
        peak = F32(.902)
        single = stream._gain_steps(peak, .9, False)
        double = stream._gain_steps(peak, .9, True)
        self.assertEqual(len(double), 2)
        self.assertEqual(single, double[:1])
        self.assertEqual(pcm(single), 11812)
        self.assertEqual(pcm(double), 11811)
        self.assertEqual(pcm((double[0] * double[1],)), 11812)
        for value in (0., .8, .9):
            self.assertEqual(stream._gain_steps(F32(value), .9, True), ())
        self.assertEqual(stream._gain_steps(F32(1.), .9, True), (.9,))

    def test_double_normalization_only_on_the_validated_writer(self):
        class MDXCSeparator:
            sample_rate = 44100
            pitch_shift = 0
            is_primary_stem_main_target = is_roformer = True
            output_single_stem = False
            amplification_threshold, normalization_threshold = 0, .9
            demix = overlap_add = _roformer_chunk_starts = Mock()

        for release, overlap in (("0.30.2", 8), ("0.44.5", 8), ("0.47.2", 1)):
            model = MDXCSeparator()
            model.overlap = overlap
            with patch.object(stream, "version", return_value=release):
                with stream.prepare(model, "", threading.Event()) as attempt:
                    self.assertEqual(attempt.repeat_normalize, release == "0.30.2")

    def test_direct_export_is_only_for_the_private_stereo_pcm_wave(self):
        worker = load("worker")

        class Segment:
            sample_width, channels, frame_rate = 2, 2, 44100

            def export(self, dst, *args, **kwargs):
                return dst, args, kwargs

        module = SimpleNamespace(AudioSegment=Segment)
        expected = {"format": "wav", "parameters": ["-sample_fmt", "s16"]}
        with tempfile.TemporaryDirectory() as tmp, patch.dict(sys.modules, {
                 "audio_separator.separator": SimpleNamespace(common_separator=module),
                 "pydub": SimpleNamespace(AudioSegment=Segment)}):
            dst = str(Path(tmp) / ".export-42.wav")
            with self.assertRaisesRegex(RuntimeError, "restore"):
                with worker._pcm_wav_writer(tmp):
                    seg = module.AudioSegment()
                    self.assertEqual(seg.export(dst, **expected), (dst, (), {"format": "wav"}))
                    for filename, opts in [
                            (str(Path(tmp).parent / "other.wav"), expected),
                            (dst + ".mp3", expected),
                            (dst, {**expected, "codec": "pcm_s16le"}),
                            (dst, {**expected, "parameters": ["-sample_fmt", "s32"]}),
                            (dst, {"format": "mp3", "bitrate": "320k"})]:
                        self.assertEqual(seg.export(filename, **opts), (filename, (), opts))
                    for field, value in (("sample_width", 4), ("channels", 1), ("frame_rate", 48000)):
                        with patch.object(seg, field, value):
                            self.assertEqual(seg.export(dst, **expected), (dst, (), expected))
                    raise RuntimeError("restore")
            self.assertIs(module.AudioSegment, Segment)

    def test_schedule_visits_every_window_and_keeps_intersections_ordered(self):
        for n in range(3, 77):
            order = stream._schedule([(i % 3, 0, i % 5, 0) for i in range(n)])
            self.assertEqual(list(range(n)), sorted(order))
            self.assertEqual(0, order[0])
            self.assertEqual([n - 2, n - 1], order[-2:])

    def test_independent_windows_keep_a_prefix_then_prioritize_likely_peaks(self):
        for n in (9, 12, 20, 31, 54):
            lead = (n + 7) // 8
            levels = [(int(i == n - 3), 0, 0, 0) for i in range(n)]
            order = stream._schedule(levels)
            self.assertEqual(list(range(lead)), order[:lead])
            self.assertEqual(n - 3, order[lead])
            self.assertEqual([n - 2, n - 1], order[-2:])
        self.assertEqual(list(range(8)), stream._schedule([(0, 0, 0, 0)] * 8))

    def test_speculation_needs_both_physical_and_commit_headroom(self):
        fake = Mock()
        gb = 1024 ** 3
        def status(ptr):
            ptr._obj[2] = physical
            ptr._obj[4] = commit
            return 1
        fake.kernel32.GlobalMemoryStatusEx.side_effect = status
        with patch.object(stream.os, "name", "nt"), patch.object(ctypes, "windll", fake, create=True):
            for physical, commit in ((2 * gb, 6 * gb), (6 * gb, 2 * gb)):
                self.assertFalse(stream._room_for_audio(150 * stream._RATE))
            physical = commit = 3 * gb
            self.assertTrue(stream._room_for_audio(150 * stream._RATE))
            self.assertFalse(stream._room_for_audio(540 * stream._RATE))
            physical = commit = 6 * gb
            self.assertTrue(stream._room_for_audio(540 * stream._RATE))
            self.assertFalse(stream._room_for_audio(601 * stream._RATE))
            fake.kernel32.GlobalMemoryStatusEx.side_effect = OSError()
            self.assertFalse(stream._room_for_audio(150 * stream._RATE))

    def test_background_allocation_releases_buffers_and_writer(self):
        a = stream._Attempt(SimpleNamespace(normalization_threshold=.9), "", threading.Event())
        encoder = Mock(failed=False)
        a.encoder, a.frames, a.active, a.blocks = encoder, 180 * stream._RATE, True, {0: object()}
        with patch.dict(sys.modules, {"numpy": Mock()}), patch.object(stream, "_room_for_audio", return_value=False):
            a.observe(None, None, 0)
        self.assertEqual(a.blocks, {})
        self.assertFalse(a.active)
        self.assertIsNone(a.encoder)
        encoder.close.assert_called_once_with(abort=True)

    def test_legacy_repeat_and_invalid_geometry(self):
        size, hop = stream._CHUNK, stream._RATE * 8
        length = hop * 5 + 71
        mix = SimpleNamespace(shape=(2, length))
        a = stream._Attempt(SimpleNamespace(normalization_threshold=.9), "", threading.Event())
        starts = [min(i, length - size) for i in range(0, length, hop)]
        self.assertEqual(starts[-2], starts[-1])
        self.assertEqual(starts, a.plan(starts, mix, size, hop + 1))
        self.assertFalse(a.active)
        self.assertEqual(starts, a.plan(starts, mix, size, hop))
        self.assertTrue(a.active)
        self.assertEqual(a.ends[starts[-1]], length)

    def test_encoder_waits_for_progress_but_not_a_stalled_pipe(self):
        for mode, expected in (("busy", 21), ("stuck", 10), ("endless", 90), ("cancel", 2)):
            enc = object.__new__(stream._Encoder)
            enc.frames, enc.done, enc.failed = 0, False, False
            enc.process, enc.writer, enc.cancel, enc.send = Mock(), Mock(), Mock(), Mock()
            elapsed = 0
            def tick(_):
                nonlocal elapsed
                elapsed += 1
                if mode in ("busy", "endless") and elapsed % 7 == 0:
                    enc.frames += 8192
                if mode == "busy" and elapsed >= 21:
                    enc.done = True
                    enc.writer.is_alive.return_value = False
                    enc.process.poll.return_value = enc.process.returncode = 0
                return mode == "cancel" and elapsed == 2
            enc.cancel.wait.side_effect = tick
            enc.writer.is_alive.side_effect = lambda: not enc.done and not enc.failed
            enc.process.poll.return_value = None
            with patch.object(stream.time, "monotonic", side_effect=lambda: elapsed):
                self.assertEqual(enc.close(), mode == "busy")
            self.assertEqual(elapsed, expected)
            self.assertEqual(enc.process.kill.called, mode != "busy")
            enc.process.wait.assert_called_once()
            enc.writer.join.assert_called_once()

    def test_mp3_boundary_is_an_exact_endpoint_not_a_tolerance(self):
        whole = 1152 * 12000
        for tail in range(1152):
            frames = whole + tail
            self.assertTrue(stream._matches_mp3_length(frames, frames))
            self.assertFalse(stream._matches_mp3_length(frames, frames - 1))
            self.assertFalse(stream._matches_mp3_length(frames, frames + 47))
            self.assertEqual(stream._matches_mp3_length(frames, whole + 47), 1 <= tail <= 47)
        self.assertFalse(stream._matches_mp3_length(whole + 1, whole + 46))
        self.assertFalse(stream._matches_mp3_length(whole + 1, whole + 48))
        self.assertTrue(stream._matches_mp3_length(14017537, 14017583))

    def test_only_verified_complete_pcm_is_accepted(self):
        with tempfile.TemporaryDirectory() as temp:
            p = Path(temp) / "x.wav"
            samples = b"\x01\x02\x03\x04" * 77
            with wave.open(str(p), "wb") as wav:
                wav.setparams((2, 2, 44100, 0, "NONE", ""))
                wav.writeframes(samples)
            q = p.with_name("y.wav")
            q.write_bytes(p.read_bytes())
            digest = hashlib.sha256(samples)
            self.assertEqual(stream._pcm_hash(p, 77), digest.digest())
            self.assertIsNone(stream._pcm_hash(p, 76))
            encoder = SimpleNamespace(frames=77, hashes=[digest, digest], paths=["a", "b"], close=lambda: True)
            info = SimpleNamespace(format="MP3", channels=2, samplerate=44100, frames=77)
            a = stream._Attempt(SimpleNamespace(normalization_threshold=.9), temp, threading.Event())
            a.active, a.frames, a.position, a.remaining = True, 77, 77, 0
            with patch.dict(sys.modules, {"soundfile": SimpleNamespace(info=lambda _p: info)}):
                a.encoder = encoder
                self.assertEqual(a.verify([p, q], temp), encoder.paths)
                self.assertIsNone(a.encoder)
                a.encoder = encoder
                self.assertIsNone(a.verify([p, p], temp))
                info.frames = 76
                a.encoder = encoder
                self.assertIsNone(a.verify([p, q], temp))
                info.frames = 77
                encoder.hashes[1] = hashlib.sha256(b"different")
                a.encoder = encoder
                self.assertIsNone(a.verify([p, q], temp))
            p.write_bytes(p.read_bytes()[:-4])
            self.assertIsNone(stream._pcm_hash(p, 77))

    def test_wav_read_overlaps_drain_but_comparison_waits_for_the_writer(self):
        a = stream._Attempt(SimpleNamespace(normalization_threshold=.9), "", threading.Event())
        a.active, a.frames, a.position, a.remaining = True, 100, 100, 0
        a.encoder = enc = Mock(paths=["a", "b"], frames=0)
        order = []
        hashes = [hashlib.sha256(b"first"), hashlib.sha256(b"second")]

        def read(path, frames):
            order.append(path.name)
            self.assertEqual(frames, 100)
            return hashes[len(order) - 1].digest()

        def join():
            order.append("close")
            enc.frames, enc.hashes = 100, hashes
            return True

        enc.close.side_effect = join
        info = SimpleNamespace(format="MP3", channels=2, samplerate=44100, frames=100)
        with patch.dict(sys.modules, {"soundfile": SimpleNamespace(info=lambda _: info)}), \
             patch.object(stream, "_pcm_hash", side_effect=read):
            self.assertEqual(a.verify(["one.wav", "two.wav"], ""), enc.paths)
        self.assertEqual(order, ["one.wav", "two.wav", "close"])
        self.assertIsNone(a.encoder)

    def test_bad_or_cancelled_wav_never_waits_for_a_full_encode(self):
        for cancel in (True, False):
            a = stream._Attempt(SimpleNamespace(normalization_threshold=.9), "", threading.Event())
            a.active, a.frames, a.position, a.remaining = True, 100, 100, 0
            a.encoder = enc = Mock()
            if cancel:
                a.cancel.set()
            with patch.dict(sys.modules, {"soundfile": Mock()}), \
                 patch.object(stream, "_pcm_hash", return_value=None) as read:
                self.assertIsNone(a.verify(["one.wav", "two.wav"], ""))
                self.assertEqual(read.call_count, 0 if cancel else 1)
            enc.close.assert_not_called()
            a.abort()
            enc.close.assert_called_once_with(abort=True)

    def test_reset_methods_when_cancelled_and_reject_unknown_version(self):
        class MDXCSeparator:
            sample_rate = 44100
            overlap, pitch_shift = 1, 0
            is_primary_stem_main_target = is_roformer = True
            output_single_stem = False
            amplification_threshold, normalization_threshold = 0, .9
            input_bit_depth = 16

            def demix(self, mix):
                raise InterruptedError()

            def overlap_add(self):
                raise AssertionError()

            def _roformer_chunk_starts(self):
                raise AssertionError()

        model = MDXCSeparator()
        with patch.object(stream, "version", return_value="other"):
            with stream.prepare(model, "", threading.Event()) as item:
                self.assertIsNone(item)
        with patch.object(stream, "version", return_value="0.47.2"), patch.object(stream, "_room_for_audio", return_value=True):
            with self.assertRaises(InterruptedError), stream.prepare(model, "", threading.Event()):
                model.demix(SimpleNamespace(shape=(2, 5000000), ndim=2, dtype="float32"))
        self.assertEqual(vars(model), {})

    def test_prefetch_does_not_reuse_a_replaced_source_or_other_request(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "song.mp3"
            path.write_bytes(b"first")
            key = stream._source_key(path)
            original = Mock(return_value="fresh")
            module = SimpleNamespace(load=original)
            with patch.dict(sys.modules, {"librosa": module}):
                with stream.take_decode((original, key, ["cached"], Mock())):
                    self.assertEqual(module.load(path, mono=True, sr=44100), "fresh")
                    self.assertEqual(module.load(path, mono=False, sr=44100), "cached")
                    self.assertEqual(module.load(path, mono=False, sr=44100), "fresh")
                with stream.take_decode((original, key, ["cached"], Mock())):
                    path.write_bytes(b"replacement")
                    self.assertEqual(module.load(path, mono=False, sr=44100), "fresh")
                self.assertIs(module.load, original)


class AllocationTests(unittest.TestCase):
    def test_reserve_only_for_the_exact_window_and_default_allocator(self):
        import os
        torch = Mock()
        torch.cuda.get_allocator_backend.return_value = 'native'
        tensor = SimpleNamespace(shape=(1, 2, 485100), device="cuda")
        with patch.dict(os.environ, {"PYTORCH_CUDA_ALLOC_CONF": "", "PYTORCH_ALLOC_CONF": ""}):
            torch.cuda.mem_get_info.return_value = (900 * 1024 ** 2, 2 ** 32)
            gpu._prepare_workspace(torch, (tensor,))
            torch.cuda.mem_get_info.return_value = (2 ** 32, 2 ** 32)
            gpu._prepare_workspace(torch, (SimpleNamespace(shape=(2, 2, 485100)),))
            gpu._prepare_workspace(torch, ())
            torch.cuda.get_allocator_backend.return_value = "cudaMallocAsync"
            gpu._prepare_workspace(torch, (tensor,))
            torch.cuda.get_allocator_backend.return_value = "native"
            with patch.dict(os.environ, {"PYTORCH_CUDA_ALLOC_CONF": "max_split_size_mb:128"}):
                gpu._prepare_workspace(torch, (tensor,))
            torch.empty.assert_not_called()
            torch.empty.side_effect = RuntimeError("insufficient memory")
            gpu._prepare_workspace(torch, (tensor,))
            torch.empty.assert_called_once()

    def test_cast_only_the_exact_model_in_inference_and_in_bounded_groups(self):
        torch = MagicMock()
        torch.is_grad_enabled.return_value = False
        torch.is_autocast_enabled.return_value = True
        torch.get_autocast_dtype.return_value = torch.float16
        torch.cuda.mem_get_info.return_value = (2 ** 32, 2 ** 32)
        sizes = [50_000_000] * 4 + [28_181_048]
        params = []
        for n in sizes:
            p = Mock(device="cuda", dtype=torch.float32, is_cuda=True)
            p.numel.return_value = n
            p.is_contiguous.return_value = True
            params.append(p)
        class Linear:
            def parameters(self, recurse):
                return params
        torch.nn.Linear = Linear
        net = SimpleNamespace(training=False, modules=lambda: [Linear()])
        torch.get_autocast_dtype.return_value = torch.float32
        self.assertFalse(gpu._compact_linear(torch, net))
        torch.get_autocast_dtype.return_value = torch.float16
        params[-1].numel.return_value = 1
        self.assertFalse(gpu._compact_linear(torch, net))
        params[-1].numel.return_value = sizes[-1]
        torch.cuda.mem_get_info.return_value = (100, 2 ** 32)
        self.assertFalse(gpu._compact_linear(torch, net))
        torch.empty.assert_not_called()
        torch.cuda.mem_get_info.return_value = (2 ** 32, 2 ** 32)
        self.assertTrue(gpu._compact_linear(torch, net))
        self.assertGreater(torch.empty.call_count, 1)
        self.assertEqual(torch.cuda.empty_cache.call_count, torch.empty.call_count)
        for allocation in torch.empty.call_args_list:
            self.assertLessEqual(allocation.args[0] * 2, 128 * 1024 ** 2)
            self.assertEqual(allocation.args[0] % 128, 0)


class LiveTests(unittest.TestCase):
    def test_encoder_can_start_and_stop_mid_song(self):
        model, layer, torch = Mock(), Mock(), Mock()
        model.named_modules.return_value = [("layers.0.to_qkv", layer)]
        current = [False]
        monitor = (99, lambda: current[0])
        with patch.object(gpu, "_monitor", return_value=monitor), patch.object(gpu, "_compact_linear") as compact:
            with ExitStack() as stack:
                # The later 99% is the worker's own CUDA load. Only the earlier 12% counts.
                gpu._live(torch, model, stack, 12, None)
                control = model.register_forward_pre_hook.call_args.args[0]
                fence = layer.register_forward_hook.call_args.args[0]
                for current[0] in (False, True, True, False):
                    control(model, ())
                    fence(layer, (), None)
                compact.assert_called_once()
                torch.cuda.Event.assert_called_once_with(blocking=True)
                self.assertEqual(torch.cuda.Event.return_value.synchronize.call_count, 2)
            layer.register_forward_hook.return_value.remove.assert_called_once()
            model.register_forward_pre_hook.return_value.remove.assert_called_once()

    def test_temporary_loss_of_encoder_stats_does_not_drop_the_fences(self):
        net, layer, torch = Mock(), Mock(), Mock()
        net._kim_staging = None
        net.named_modules.return_value = [("layers.0.to_qkv", layer)]
        samples = Mock(side_effect=[None, True, None, OSError(), True, False, None])
        with ExitStack() as stack, patch.object(gpu, "_monitor", return_value=(3, samples)), \
             patch.object(gpu, "_compact_linear", return_value=False):
            gpu._live(torch, net, stack, 3, None)
            for expected in (0, 1, 2, 3, 4, 4, 4):
                net.register_forward_pre_hook.call_args.args[0](net, ())
                layer.register_forward_hook.call_args.args[0](layer, (), None)
                self.assertEqual(torch.cuda.Event.return_value.synchronize.call_count, expected)

    def test_cancel_before_first_tensor(self):
        net, torch = Mock(), Mock()
        net.named_modules.return_value = []
        with ExitStack() as stack, patch.object(gpu, "_monitor", return_value=None):
            gpu._live(torch, net, stack, 60, Mock(side_effect=InterruptedError))
            with self.assertRaises(InterruptedError):
                net.register_forward_pre_hook.call_args.args[0](net, ())
            torch.cuda.Event.assert_not_called()


class StagingTests(unittest.TestCase):
    def test_gpu_pressure_honours_the_smaller_budget_and_both_host_limits(self):
        torch, win = Mock(), Mock()
        gb = 1024 ** 3

        def status(ptr):
            ptr._obj[2], ptr._obj[4] = physical, commit
            return 1

        physical = commit = 5 * gb
        win.kernel32.GlobalMemoryStatusEx.side_effect = status
        torch.cuda.mem_get_info.return_value = (7 * gb, 12 * gb)
        torch.cuda.memory.get_per_process_memory_fraction.return_value = 1
        torch.cuda.memory_reserved.return_value = gb // 2
        board = Mock(return_value=5 * gb)
        with patch.object(ctypes, "windll", win, create=True), \
             patch.object(gpu, "_monitor", return_value=(0, None, board)):
            self.assertFalse(gpu._memory_pressure(torch, 0))
            board.return_value = gb
            self.assertTrue(gpu._memory_pressure(torch, 0))
            board.return_value = None
            self.assertFalse(gpu._memory_pressure(torch, 0))
            torch.cuda.memory.get_per_process_memory_fraction.return_value = .125
            self.assertTrue(gpu._memory_pressure(torch, 0))
            torch.cuda.memory.get_per_process_memory_fraction.side_effect = AttributeError
            torch.cuda.mem_get_info.return_value = (gb, 12 * gb)
            self.assertTrue(gpu._memory_pressure(torch, 0))
            for physical, commit in ((5 * gb, 3 * gb), (3 * gb, 5 * gb)):
                self.assertFalse(gpu._memory_pressure(torch, 0))
            torch.cuda.mem_get_info.side_effect = RuntimeError
            self.assertFalse(gpu._memory_pressure(torch, 0))

    def test_deferred_transfer_is_scoped_and_unavailable_staging_restores_cuda(self):
        class MaskEstimator:
            def _apply(self, fn):
                return 'regular'

        torch = Mock()
        host, dev = SimpleNamespace(type='cpu'), SimpleNamespace(type='cuda')
        torch.device.return_value = dev
        items = [Mock(device=host, dtype=torch.float32) for _ in range(360)]
        for p in items:
            p.numel.return_value = 1
            p.is_contiguous.return_value = True
        items[0].numel.return_value = 201465304 - 359
        mask = MaskEstimator()
        mask.parameters = lambda: iter(items)
        mask.buffers = lambda: iter(())
        mask.to = Mock()
        mask.register_forward_pre_hook = Mock()
        net = SimpleNamespace(mask_estimators=[mask])
        mask.to_freqs = [object()] * 60
        with patch.object(gpu, "_memory_pressure", return_value=True), ExitStack() as stack:
            gpu._hold_projections(torch, net, stack)
            mask.register_forward_pre_hook.assert_not_called()
            mask.to_freqs = [object() for _ in range(60)]
            gpu._hold_projections(torch, net, stack)
            self.assertIs(mask._apply(lambda _: SimpleNamespace(device=dev, dtype=torch.float32)), mask)
            self.assertEqual(mask._apply(lambda _: SimpleNamespace(device=host, dtype=torch.float32)), 'regular')
            mask.to.assert_not_called()
        self.assertNotIn('_apply', vars(mask))
        mask.register_forward_pre_hook.call_args.args[0](mask, (SimpleNamespace(device=dev),))
        mask.to.assert_called_once_with(dev)
        mask.register_forward_pre_hook.return_value.remove.assert_called_once()

    def test_staging_never_replaces_an_unrecognized_model(self):
        torch = Mock()
        p = Mock(device="cuda")
        params = [p]
        with patch.object(gpu, "_memory_pressure", return_value=True), ExitStack() as stack:
            self.assertIs(gpu._stage_mask(torch, SimpleNamespace(), params, stack), params)
            mask = type("MaskEstimator", (), {})()
            mask.to_freqs = [Mock() for _ in range(60)]
            for band in mask.to_freqs:
                band.parameters.return_value = [p]
                p.numel.return_value = 12
            net = SimpleNamespace(mask_estimators=[mask])
            self.assertIs(gpu._stage_mask(torch, net, params, stack), params)
            torch.empty.assert_not_called()

    def test_live_gaps_require_consecutive_independent_samples_to_relax(self):
        load = Mock(side_effect=[80, 95, 88, 76, 89, 96, 98, 80, 74, 87, None])
        pacing = gpu._LivePacing(load)
        self.assertTrue(pacing.pause_needed(0))
        self.assertTrue(pacing.pause_needed(.99))
        load.assert_not_called()
        self.assertTrue(pacing.pause_needed(1))
        self.assertTrue(pacing.pause_needed(1.25))
        self.assertEqual(load.call_count, 1)
        for n in (2, 3, 4):
            self.assertTrue(pacing.pause_needed(n))
        self.assertFalse(pacing.pause_needed(5))
        self.assertFalse(pacing.pause_needed(6))
        self.assertTrue(pacing.pause_needed(7))
        self.assertTrue(pacing.pause_needed(8))
        self.assertTrue(pacing.pause_needed(9))
        self.assertFalse(pacing.pause_needed(10))
        self.assertTrue(pacing.pause_needed(11))
        self.assertTrue(gpu._LivePacing(None).pause_needed(20))

    def test_live_fences_remain_while_relaxed_and_after_encoder_restart(self):
        active = Mock(side_effect=[True, True, True, True, False, True])
        net, layer, torch = Mock(), Mock(), Mock()
        net._kim_staging = None
        load = Mock(return_value=81)
        net.named_modules.return_value = [("layers.0.net.1", layer)]
        ticks = iter((0, .01, .012, 1, 1.01, 1.012, 2, 2.01, 2.012, 3, 3.01, 3.012, 5, 5.01, 5.012))
        with ExitStack() as stack, patch.object(gpu, "_monitor", return_value=(20, active, None, load)), \
             patch.object(gpu, "_compact_linear", return_value=False), \
             patch("time.perf_counter", side_effect=ticks), patch("time.sleep") as wait:
            gpu._live(torch, net, stack, 20, None)
            for _ in range(6):
                net.register_forward_pre_hook.call_args.args[0](net, ())
                layer.register_forward_hook.call_args.args[0](layer, (), None)
            self.assertEqual(load.call_count, 3)
            self.assertEqual(wait.call_count, 4)
            self.assertEqual(torch.cuda.Event.return_value.synchronize.call_count, 5)

    def test_already_busy_and_staged_boards_keep_the_full_gap(self):
        for initial, staged in ((75, None), (55, (384, 17)), (None, None)):
            net, layer, torch = Mock(), Mock(), Mock()
            load = Mock(return_value=60)
            net._kim_staging = staged
            net.named_modules.return_value = [("layers.0.net.1", layer)]
            with ExitStack() as stack, patch.object(gpu, "_monitor", return_value=(initial, lambda: True, None, load)), \
                 patch.object(gpu, "_compact_linear", return_value=False), \
                 patch("time.perf_counter", side_effect=range(18)), patch("time.sleep") as wait:
                gpu._live(torch, net, stack, initial, None)
                for _ in range(6):
                    net.register_forward_pre_hook.call_args.args[0](net, ())
                    layer.register_forward_hook.call_args.args[0](layer, (), None)
                self.assertEqual(load.call_count, 5)
                self.assertEqual(wait.call_count, 6)

    def test_one_spike_cannot_trigger_long_waits_or_skip_fences(self):
        load = Mock(side_effect=[80, 82, 85, 100, 100, 99, 95, 99, 99, 100, 97, 94])
        p = gpu._LivePacing(load)
        self.assertTrue(p.pause_needed(0))
        for n in range(1, 4):
            p.pause_needed(n)
        self.assertTrue(p.relaxed)
        for n in range(4, 10):
            self.assertTrue(p.pause_needed(n))
            self.assertEqual(p.gap(.030), .002)
        for n in (10, 11):
            self.assertTrue(p.pause_needed(n))
            self.assertEqual(p.gap(.090), 0.015)
        self.assertTrue(p.pause_needed(12))
        self.assertEqual(p.gap(.090), .002)

    def test_saturated_boards_back_off_even_when_relaxation_is_disabled(self):
        load = Mock(side_effect=[100, 99, 98, None, 65, 60, 70, 0, 101])
        p = gpu._LivePacing(load, can_relax=False)
        for n in range(4):
            self.assertTrue(p.pause_needed(n))
        self.assertTrue(p.saturated)
        self.assertLess(p.gap(.004), .002)
        self.assertEqual(p.gap(10), 0.015)
        for n in range(4, 11):
            self.assertTrue(p.pause_needed(n))
            self.assertFalse(p.saturated)
            self.assertEqual(p.gap(10), .002)

    def test_encoder_change_resets_even_if_the_board_was_busy_at_startup(self):
        net, layer, torch = Mock(), Mock(), Mock()
        net._kim_staging = None
        net.named_modules.return_value = [("layers.0.net.1", layer)]
        load = Mock(return_value=76)
        encoding = Mock(side_effect=[False, False, False, False, True, False, OSError()])
        with ExitStack() as stack, patch.object(gpu, "_monitor", return_value=(55, encoding, None, load)), \
             patch.object(gpu, "_compact_linear", return_value=False), \
             patch("time.perf_counter", side_effect=range(21)), patch("time.sleep") as wait:
            gpu._live(torch, net, stack, 55, None)
            for _ in range(7):
                net.register_forward_pre_hook.call_args.args[0](net, ())
                layer.register_forward_hook.call_args.args[0](layer, (), None)
            self.assertEqual(load.call_count, 3)
            self.assertEqual(wait.call_count, 6)

    def test_live_delays_are_bounded_and_do_not_count_the_previous_sleep(self):
        net, layer, torch = Mock(), Mock(), Mock()
        net.named_modules.return_value = [("layers.0.net.1", layer)]
        with ExitStack() as stack, patch.object(gpu, "_monitor", return_value=None), \
             patch.object(gpu, "_compact_linear", return_value=False), \
             patch("time.perf_counter", side_effect=[1, 1.009, 1.012, 1.014, 1.014]), patch("time.sleep") as wait:
            gpu._live(torch, net, stack, 75, None)
            net.register_forward_pre_hook.call_args.args[0](net, ())
            fence = layer.register_forward_hook.call_args.args[0]
            fence(layer, (), None)
            fence(layer, (), None)
            wait.assert_called_once_with(.002)


class PrepareTests(unittest.TestCase):
    def tearDown(self):
        supervisor._prepared = supervisor._active_job = None

    def test_only_verified_allocation_errors_can_turn_a_loader_exit_into_gpu_oom(self):
        worker = load("worker")
        for msg, expected in [
                ("New implementation failed: CUDA out of memory. Tried to allocate 30 MiB", True),
                ("MPS backend out of memory", True), ("CUDA error: out of memory", True),
                ("bad checkpoint", False), ("CPU out of memory", False), ("", False)]:
            def fail(*args):
                try:
                    if msg:
                        raise ValueError(msg)
                except ValueError as err:
                    try:
                        raise RuntimeError("load failed") from err
                    except RuntimeError:
                        raise SystemExit(1)
                raise SystemExit(1)
            with patch.object(worker, "_load_separation_model", side_effect=fail):
                with self.assertRaises(RuntimeError if expected else SystemExit) as caught:
                    worker._load_model_for_job(None, "model", "test")
                if expected:
                    self.assertTrue(worker._is_gpu_oom(str(caught.exception)))

    def test_even_short_audio_has_the_cuda_memory_and_cancel_guard(self):
        worker = load("worker")
        sep = SimpleNamespace(model_instance=Mock(), torch_device=SimpleNamespace(type="cuda"))
        module = Mock()
        with patch.dict(worker.os.environ):
            for duration in (0.5, 29, 30, 31):
                ctx = worker._kim_cuda_context(sep, SimpleNamespace(duration=duration), (module, 65))
                self.assertIs(ctx, module.optimized.return_value)
                model, load_percent, check = module.optimized.call_args.args
                self.assertIs(model, sep.model_instance)
                self.assertEqual(load_percent, 65)
                check()
            worker._cancel_requested.set()
            with self.assertRaises(worker._CancelledDuringInference):
                check()
            for info in (None, SimpleNamespace(duration=0)):
                worker._kim_cuda_context(sep, info, (module, 65))
            sep.torch_device.type = "cpu"
            worker._kim_cuda_context(sep, SimpleNamespace(duration=15), (module, 65))
            self.assertEqual(module.optimized.call_count, 4)

    def test_overlap_needs_both_a_valid_job_and_capacity(self):
        job = {"id": "a", "cancel_initiated": False, "cpu": (100, 200)}
        with patch.object(supervisor, "_can_prepare", return_value=True) as available, \
                patch.object(supervisor, "_cpu_times", return_value=(135, 300)) as ticks:
            self.assertTrue(supervisor._can_overlap(job, "a"))
            available.assert_called_once_with(5)
            for bad in (None, {**job, "cancel_initiated": True}, {**job, "cpu": None}):
                self.assertFalse(supervisor._can_overlap(bad, "a"))
            self.assertFalse(supervisor._can_overlap(job, "other"))
            for value in (None, (134, 300), (100, 200)):
                ticks.return_value = value
                self.assertFalse(supervisor._can_overlap(job, "a"))
            ticks.return_value = (150, 300)
            available.return_value = False
            self.assertFalse(supervisor._can_overlap(job, "a"))

    def test_overlap_can_release_only_the_owned_preparation(self):
        child = Mock()
        child.poll.return_value = None
        active = {"id": "a", "proc": Mock(), "cancel_initiated": False, "cpu": (0, 0)}
        supervisor._active_job = active
        with patch.object(supervisor, "_can_prepare", return_value=True), patch.object(supervisor, "_emit"), \
                patch.object(supervisor, "_cpu_times", return_value=(70, 100)), patch.object(threading, "Thread"), \
                patch.object(supervisor, "_spawn_worker", return_value=child) as spawn:
            supervisor.handle_prepare({})
            supervisor.handle_prepare({"params": {"afterJob": "b"}})
            spawn.assert_not_called()
            for _ in range(2):
                supervisor.handle_prepare({"params": {"afterJob": "a"}})
            spawn.assert_called_once()
            self.assertEqual(spawn.call_args.kwargs, {"prepare": True})
            parked = supervisor._prepared
            supervisor.handle_prepare({"params": {"afterJob": "b", "release": True}})
            child.terminate.assert_not_called()
            supervisor.handle_prepare({"params": {"afterJob": "a", "release": True}})
            child.terminate.assert_called_once()
            self.assertTrue(parked["claimed"].is_set())
            self.assertIsNone(supervisor._prepared)
            self.assertIs(supervisor._active_job, active)
            active["proc"].terminate.assert_not_called()

    def test_approved_import_reuses_only_a_ready_worker_with_headroom(self):
        for ready, first, second, cuda in [(True, True, True, True), (False, True, True, True),
                                           (True, False, False, True), (True, True, False, True),
                                           (True, True, True, False)]:
            proc = Mock()
            proc.poll.return_value = None
            proc.stdout.readline.return_value = ('{"probe":{"cudaAvailable":%s},"importReady":%s}\n'
                                                 % (str(cuda).lower(), str(ready).lower()))
            allow = ready and first and second and cuda
            with patch.object(supervisor, "_spawn_worker", return_value=proc) as spawn, \
                    patch.object(threading, "Thread"), patch.object(threading, "Timer"), \
                    patch.object(supervisor, "_can_prepare", side_effect=[first, second, second]):
                req = {"params": {"forImport": True}, "workerPath": "approved"}
                reply = supervisor._probe_in_worker(req)
                self.assertEqual(reply["cudaAvailable"], cuda)
                self.assertEqual("forImport" in proc.stdin.write.call_args.args[0], first)
                self.assertEqual(supervisor._prepared is not None, allow)
                if allow:
                    self.assertFalse(supervisor._prepared["probed"])
                    with patch.object(supervisor, "_emit"):
                        supervisor.handle_prepare({"params": {}})
                    self.assertEqual(spawn.call_count, 1)
                    self.assertIs(supervisor._claim_worker({}, {"PATH": "approved"}), proc)
                    proc.terminate.assert_not_called()
                else:
                    proc.terminate.assert_called_once()

    def test_worker_prepares_packages_only_on_a_confirmed_positive_probe(self):
        from io import StringIO
        worker = load("worker")
        for cuda in (True, False):
            messages = ('{"method":"probe","forImport":true}\n{"method":"probe"}\n'
                        '{"id":"test","params":{}}\n')
            with patch.object(worker.sys, "platform", "win32"), patch.object(worker.sys, "stdin", StringIO(messages)), \
                    patch.object(worker.sys, "argv", ["worker.py", "--probe"]), \
                    patch.object(worker, "_probe_cuda", return_value={"cudaAvailable": cuda}) as probe, \
                    patch.object(worker, "_preload_imports") as preload, patch.object(worker, "_emit") as emit:
                self.assertEqual(worker._read_first_request()["id"], "test")
                self.assertEqual(probe.call_count, 2)
                self.assertEqual(emit.call_count, 2)
                self.assertEqual(preload.call_count, int(cuda))

    def test_cancel_waits_for_the_right_slot_without_holding_the_reader_lock(self):
        old = {"id": "old", "proc": Mock(), "cancel_initiated": False}
        supervisor._active_job = old
        proc = Mock()
        proc.stdout.readline.return_value = '{"probe":{"cudaAvailable":true}}\n'
        proc.poll.return_value = None
        query = {"params": {"forJob": True}, "workerPath": "test"}
        with patch.object(supervisor, "_emit"), patch.object(threading, "Thread"), \
             patch.object(threading, "Timer") as timer:
            supervisor.handle_cancel({"params": {"jobId": "old"}})
            released = old["released"]
            self.assertFalse(released.is_set())
            self.assertIsNone(supervisor._clear_active_job("other"))
            self.assertFalse(released.is_set())

            def finish(_timeout):
                self.assertFalse(supervisor._active_lock.locked())
                self.assertIs(supervisor._clear_active_job("old"), old)
                return released.is_set()

            with patch.object(released, "wait", side_effect=finish) as wait, \
                 patch.object(supervisor, "_spawn_worker", return_value=proc) as spawn:
                self.assertTrue(supervisor._probe_in_worker(query)["cudaAvailable"])
                wait.assert_called_once_with(supervisor.CANCEL_GRACE_SECONDS + .25)
                self.assertTrue(released.is_set())
                self.assertLessEqual(timer.call_args.args[0], 12)
                self.assertIs(supervisor._claim_worker({"params": {}}, {"PATH": "test"}), proc)
                spawn.assert_called_once()

    def test_cancel_wait_is_bounded_and_status_probe_cannot_claim_the_next_job(self):
        released = Mock()
        released.wait.return_value = False
        old = {"id": "old", "released": released, "cancel_initiated": True}
        supervisor._active_job = old
        with patch.object(supervisor, "_spawn_worker") as spawn, \
             patch.object(supervisor, "_discard_worker") as discard, patch.object(threading, "Timer"):
            spawn.return_value.stdout.readline.return_value = '{"probe":{"cudaAvailable":true}}\n'
            supervisor._probe_in_worker({"params": {}})
            released.wait.assert_not_called()
            supervisor._probe_in_worker({"params": {"forJob": True}})
            released.wait.assert_called_once_with(supervisor.CANCEL_GRACE_SECONDS + .25)
            self.assertIs(supervisor._active_job, old)
            self.assertIsNone(supervisor._prepared)
            self.assertEqual(discard.call_count, 2)

    def test_panel_probe_is_disposable_and_dispatch_reuses_the_worker(self):
        proc = Mock()
        proc.stdout.readline.return_value = '{"probe":{"cudaAvailable":true}}\n'
        proc.poll.return_value = None
        with patch.object(supervisor, "_spawn_worker", return_value=proc), patch.object(threading, "Thread"), \
             patch.object(threading, "Timer"):
            self.assertTrue(supervisor._probe_in_worker({"params": {}})["cudaAvailable"])
            self.assertIsNone(supervisor._prepared)
            proc.terminate.assert_called_once()
            proc.terminate.reset_mock()
            query = {"params": {"forJob": True}, "workerPath": "test"}
            self.assertTrue(supervisor._probe_in_worker(query)["cudaAvailable"])
            self.assertNotIn("workerPath", query)
            self.assertIsNotNone(supervisor._prepared)
            self.assertIs(supervisor._claim_worker({"params": {}}, {"PATH": "test"}), proc)
            proc.terminate.assert_not_called()

    def test_probe_claims_prepared_worker_and_closed_pipe_is_never_reused(self):
        proc = Mock()
        proc.poll.return_value = None
        proc.stdout.readline.return_value = ''
        with patch.object(supervisor, "_can_prepare", return_value=True), \
             patch.object(supervisor, "_spawn_worker", return_value=proc) as spawn, \
             patch.object(threading, "Thread"), patch.object(threading, "Timer"):
            with patch.object(supervisor, "_emit"):
                supervisor.handle_prepare({"workerPath": "current"})
            with self.assertRaisesRegex(RuntimeError, "No response"):
                supervisor._probe_in_worker({"params": {"forJob": True}, "workerPath": "current"})
            self.assertIsNone(supervisor._prepared)
            proc.terminate.assert_called_once()
            spawn.assert_called_once()

    def test_non_tty_keeps_progress_messages_and_restores_display(self):
        worker = load("worker")
        display, update = Mock(), Mock()
        fake = SimpleNamespace(tqdm=SimpleNamespace(display=display, update=update))
        bar = SimpleNamespace(total=4, n=3)
        stage = ["download-model"]
        with patch.dict(sys.modules, {"tqdm": fake}), patch.object(worker, "_emit") as emit, \
             patch.object(sys, "stderr", SimpleNamespace(isatty=lambda: False)):
            restore = worker._install_progress_and_cancel_hook("song", stage)
            try:
                fake.tqdm.display(bar)
                stage[0] = "inference"
                fake.tqdm.display(bar)
                fake.tqdm.display(bar, "diagnostic")
                fake.tqdm.update(bar)
                self.assertEqual(display.call_count, 2)
                self.assertEqual(emit.call_args.args[0]["progress"], .75)
                worker._cancel_requested.set()
                with self.assertRaises(worker._CancelledDuringInference):
                    fake.tqdm.update(bar)
            finally:
                restore()
            self.assertIs(fake.tqdm.display, display)
            self.assertIs(fake.tqdm.update, update)

    def test_claim_requires_same_tools_and_matching_job(self):
        for params, path, allowed in [
                ({}, "a", True), ({"forceCpu": True}, "a", False), ({"fake": True}, "a", False),
                ({"model": "other"}, "a", False), ({"useAutocast": False}, "a", False), ({}, "b", False)]:
            p = Mock()
            p.poll.return_value = None
            signal = threading.Event()
            supervisor._prepared = {"claimed": signal, "until": float("inf"), "path": "a", "proc": p}
            with patch.object(supervisor, "_can_prepare", return_value=True):
                got = supervisor._claim_worker({"params": params}, {"PATH": path})
            self.assertEqual(signal.is_set(), True)
            self.assertIsNone(supervisor._prepared)
            self.assertIs(got, p if allowed else None)
            self.assertEqual(p.terminate.called, not allowed)

    def test_repeated_prepare_is_single_use_and_shutdown_releases_it(self):
        child = Mock()
        child.poll.return_value = None
        with patch.object(supervisor, "_can_prepare", return_value=True), patch.object(supervisor, "_emit"), \
             patch.object(supervisor, "_spawn_worker", return_value=child) as spawn, patch.object(threading, "Thread"):
            supervisor.handle_prepare({})
            supervisor.handle_prepare({})
            self.assertEqual(spawn.call_count, 1)
            supervisor._shutdown()
            child.terminate.assert_called_once()
            self.assertIsNone(supervisor._prepared)
            supervisor._active_job = {"proc": Mock()}
            supervisor.handle_prepare({})
            self.assertEqual(spawn.call_count, 1)

    def test_expiry_does_not_discard_claimed_worker(self):
        child = Mock()
        item = {"claimed": threading.Event(), "until": 0, "proc": child}
        item["claimed"].set()
        supervisor._expire(item)
        child.terminate.assert_not_called()

    def test_closed_pipe_starts_a_regular_worker_and_strips_metadata(self):
        cold, broken = Mock(), Mock()
        broken.stdin.write.side_effect = BrokenPipeError()
        request = {"workerPath": "updated", "params": {}}
        with patch.object(supervisor, "_claim_worker", return_value=broken), patch.object(supervisor, "_spawn_worker", return_value=cold) as spawn:
            self.assertIs(supervisor._start_worker(request), cold)
            self.assertNotIn("workerPath", request)
            self.assertEqual(spawn.call_args.args[0]["PATH"], "updated")
            cold.stdin.flush.assert_called_once()


if __name__ == "__main__":
    unittest.main()
