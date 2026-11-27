# SPDX-License-Identifier: MPL-2.0
from array import array
import random
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
import wave

from audio_probe import Decoder, FRAME, RATE, Track, analyze, continuity, generate, measure_sync


class AudioProbeTest(unittest.TestCase):
    def setUp(self):
        test_dir = TemporaryDirectory()
        self.addCleanup(test_dir.cleanup)
        self.directory = Path(test_dir.name)
        self.manifest = generate(self.directory, 4, 48000)
        self.mic = self.directory / "mic.wav"
        self.program = self.directory / "program.wav"

    @staticmethod
    def samples(path):
        with wave.open(str(path), "rb") as wav:
            return array("h", wav.readframes(wav.getnframes()))

    def write_track(self, label, samples, rate=48000):
        path = self.directory / (label + ".wav")
        with wave.open(str(path), "wb") as wav:
            wav.setparams((1, 2, rate, len(samples), "NONE", "not compressed"))
            wav.writeframes(samples.tobytes())
        return path

    def test_clean_independent_tracks(self):
        result = analyze(self.manifest, self.mic, self.program, same_origin=True)
        for role in ("mic", "program"):
            report = result["tracks"][role]
            self.assertEqual(report["decoded_frames"], self.manifest["frames"])
            self.assertEqual(report["anomalies"], [])
            self.assertEqual(report["low_energy_spans"], [])
            self.assertEqual(report["opposite_probe_frames"], 0)
            self.assertEqual(report["peak_dbfs"], self.manifest["peak_dbfs"])
        self.assertEqual(result["sync"]["signed_program_minus_mic_ms_median"], 0)
        self.assertEqual(result["gate_status"], "BLOCKED")

    def test_program_dropout_does_not_become_mic_loss(self):
        program = self.samples(self.program)
        first, last = round(.6 * 48000), round(.9 * 48000)
        program[first:last] = array("h", [0]) * (last - first)
        altered = self.write_track("program-gap", program)
        events = [{"kind": "aligned-fault", "case": "renderer-kill",
                   "recording_time_seconds": .63}]
        result = analyze(self.manifest, self.mic, altered, events, same_origin=True)
        mic = result["tracks"]["mic"]
        report = result["tracks"]["program"]
        self.assertEqual(mic["anomalies"], [])
        self.assertGreaterEqual(report["anomaly_counts"]["marker_gap"], 1)
        self.assertTrue(any(abs(span["from_seconds"] - .6) <= .005
                            and abs(span["to_seconds"] - .9) <= .005
                            for span in report["low_energy_spans"]))
        event = result["fault_recovery"]["events"][0]
        self.assertAlmostEqual(event["program"]["first_sustained_marker_ms"], 350, delta=2)
        self.assertLess(event["mic"]["first_sustained_marker_ms"],
                        event["program"]["first_sustained_marker_ms"])

    def test_duplicate_and_skipped_markers(self):
        program = self.samples(self.program)
        block = 6720
        duplicated = self.write_track("duplicate", program[:8 * block] + program[7 * block:])
        skipped = self.write_track("skip", program[:7 * block] + program[8 * block:])
        report = analyze(self.manifest, self.mic, duplicated)["tracks"]["program"]
        self.assertEqual(report["anomaly_counts"]["repeated_or_restarted_sequence"], 1)
        self.assertEqual(report["decoded_frames"], self.manifest["frames"] + 1)
        report = analyze(self.manifest, self.mic, skipped)["tracks"]["program"]
        self.assertEqual(report["anomaly_counts"]["sequence_skipped"], 1)

    def test_relative_delay_with_gain_noise_and_sample_rate_change(self):
        rand = random.Random(5)
        original = self.samples(self.program)
        prefix = [0] * round(.073 * 44100)
        scaled = [round(original[point * 48000 // 44100] * .35) + rand.randrange(-22, 23)
                  for point in range(len(original) * 44100 // 48000)]
        delayed = self.write_track("delayed", array("h", prefix + scaled), 44100)
        result = analyze(self.manifest, self.mic, delayed, same_origin=True,
                         reference_skew_ms=73)
        self.assertGreaterEqual(result["sync"]["matched_frames"], 27)
        self.assertAlmostEqual(result["sync"]["signed_program_minus_mic_ms_median"], 73, delta=2)
        self.assertAlmostEqual(
            result["sync"]["signed_corrected_program_minus_mic_ms_median"], 0, delta=2)

    def test_cross_feed_and_clipping_remain_visible(self):
        program = self.samples(self.program)
        mic = self.samples(self.mic)
        mixed = array("h", (p + m for p, m in zip(program, mic)))
        mixed[0] = 32767
        mixed[1] = -32768
        altered = self.write_track("mixed", mixed)
        report = analyze(self.manifest, self.mic, altered)["tracks"]["program"]
        self.assertEqual(report["full_scale_samples"], 2)
        self.assertEqual(report["opposite_probe_status"], "DETECTED")

    def test_monitor_sync_uses_the_same_program_probe(self):
        original = self.samples(self.program)
        monitor = self.write_track("monitor", array("h", [0]) * 1920 + original)
        result = analyze(self.manifest, self.mic, self.program, monitor=monitor)
        self.assertEqual(result["monitor_vs_program"]["status"], "BLOCKED")
        result = analyze(self.manifest, self.mic, self.program, same_origin=True,
                         monitor=monitor)
        self.assertAlmostEqual(
            result["monitor_vs_program"]["signed_program_minus_monitor_ms_median"], -40,
            delta=2)

    def test_p95_offset_residual_uses_the_paired_median(self):
        mic = [(index * FRAME, index) for index in range(20)]
        offsets = [7] * 18 + [10, 47]
        program = [(sample + delay * RATE // 1000, index)
                   for (sample, index), delay in zip(mic, offsets)]
        sync = measure_sync(mic, program, True, reference_skew_ms=5)
        self.assertEqual(sync["signed_program_minus_mic_ms_median"], 7)
        self.assertEqual(sync["signed_corrected_program_minus_mic_ms_median"], 2)
        self.assertEqual(sync["absolute_offset_residual_ms_p95"], 3)

    def test_unaligned_events_and_silent_track_are_blocked(self):
        silent = self.write_track("silent", array("h", [0]) * len(self.samples(self.program)))
        events = [{"kind": "action-window-opened", "obs_recording_elapsed_ms": 900,
                   "recording_time_seconds": .9}]
        result = analyze(self.manifest, self.mic, silent, events, same_origin=True)
        self.assertEqual(result["sync"]["status"], "BLOCKED")
        self.assertEqual(result["fault_recovery"]["status"], "BLOCKED")
        self.assertEqual(result["tracks"]["program"]["evidence_status"], "BLOCKED")

    def test_second_fault_bounds_recovery_search(self):
        events = [{"kind": "aligned-fault", "case": "first", "recording_time_seconds": .3},
                  {"kind": "aligned-fault", "case": "second", "recording_time_seconds": .5}]
        result = analyze(self.manifest, self.mic, self.program, events, same_origin=True)
        first, second = result["fault_recovery"]["events"]
        self.assertEqual(first["mic"]["status"], "BLOCKED")
        self.assertEqual(second["mic"]["status"], "MEASURED")

    def test_numbered_sequence_faults_across_100_seeded_positions(self):
        generator = random.Random(2711)
        source = self.samples(self.program)
        block = FRAME * 48000 // RATE
        decoder = Decoder("program")
        for iteration in range(100):
            start = generator.randrange(2, 13) * block
            length = generator.randrange(1, 4) * block
            end = start + length
            delay_frames = 48 * generator.randrange(11, 60)
            clip_at = generator.randrange(start, start + block)
            clipped = array("h", source)
            clipped[clip_at:clip_at + 2] = array("h", [32767, -32768])
            variants = {
                "marker_gap": source[:start] + array("h", [0]) * length + source[end:],
                "sequence_skipped": source[:start] + source[end:],
                "repeated_or_restarted_sequence": source[:end] + source[start:],
                "unexpected_frame_interval": source[:start] + array("h", [0]) * delay_frames + source[start:],
                "full_scale_samples": clipped,
            }
            for expected, samples in variants.items():
                with self.subTest(iteration=iteration, expected=expected):
                    recorded = self.write_track("simulated", samples)
                    with wave.open(str(recorded), "rb") as wav:
                        track = Track(wav)
                        if expected == "full_scale_samples":
                            self.assertEqual(track.peak()[expected], 2)
                        else:
                            markers = list(decoder.scan(track, self.manifest["frames"]))
                            self.assertEqual([event["kind"] for event in continuity(markers)], [expected])


if __name__ == "__main__":
    unittest.main()
