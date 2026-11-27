# SPDX-License-Identifier: MPL-2.0
"""Generate and analyze synthetic test signals for offline M0 recordings."""

import argparse
from array import array
from collections import Counter
from contextlib import ExitStack
import json
import math
from operator import mul
from pathlib import Path
from statistics import median
from struct import error as StructError
import sys
import wave


BANDS = {"mic": (300, 500, 700, 900, 1100, 1300),
         "program": (1700, 1900, 2100, 2300, 2500, 2700)}
RATE = 8000
CHIP = RATE // 100
CHIPS = 14
FRAME = CHIP * CHIPS
SCHEMA = "elitesand-m0-probe-v1"
MIN_RATE = 16000


def frame_symbols(index):
    digits = [(index >> shift) & 3 for shift in range(18, -1, -2)]
    check = sum((2 * place + 1) * digit for place, digit in enumerate(digits)) % 16
    return [4, 5, *digits, check >> 2, check & 3]


def generate(out_dir, seconds, rate):
    if rate < MIN_RATE or rate > 192000 or rate % 100:
        raise ValueError("Fixture sample rate must be 16000–192000 Hz and divisible by 100.")
    if not math.isfinite(seconds) or not 0 < seconds <= (1 << 20) * FRAME / RATE:
        raise ValueError("Fixture duration must be positive and within the numbered sequence.")
    frames = math.floor(seconds * RATE / FRAME)
    sample_count = frames * CHIPS * (rate // 100)
    if frames < 3 or frames > (1 << 20) or sample_count * 2 > (1 << 32) - 44:
        raise ValueError("Fixture duration is too short or exceeds the sequence or WAV size.")
    out_dir.mkdir(parents=True, exist_ok=True)
    with ExitStack() as stack:
        handles = {}
        for role, frequencies in BANDS.items():
            path = out_dir / (role + ".wav")
            handles[role] = (path, frequencies)
        manifest_path = out_dir / "probe.json"
        if any(path.exists() for path, _ in handles.values()) or manifest_path.exists():
            raise ValueError("Fixture files already exist. Choose a fresh output directory.")
        for path, frequencies in handles.values():
            file = stack.enter_context(path.open("xb"))
            wav = stack.enter_context(wave.open(file, "wb"))
            wav.setparams((1, 2, rate, sample_count, "NONE", "not compressed"))
            tones = []
            for hz in frequencies:
                tone = array("h", (round(1300 * math.sin(2 * math.pi * hz * n / rate))
                                   for n in range(rate // 100)))
                if sys.byteorder != "little":
                    tone.byteswap()
                tones.append(tone.tobytes())
            for first in range(0, frames, 100):
                wav.writeframesraw(b"".join(tones[symbol]
                                           for index in range(first, min(first + 100, frames))
                                           for symbol in frame_symbols(index)))
    manifest = {
        "schema": SCHEMA,
        "sample_rate_hz": rate,
        "frames": frames,
        "duration_seconds": sample_count / rate,
        "peak_dbfs": round(20 * math.log10(1300 / 32768), 2),
        "signal": "distinct continuous FSK bands, 10 ms chips, 140 ms numbered frames",
        "tracks": {role: role + ".wav" for role in BANDS},
    }
    with manifest_path.open("x", encoding="utf-8") as handle:
        json.dump(manifest, handle, indent=2, allow_nan=False)
        handle.write("\n")
    return manifest


class Track:
    def __init__(self, reader):
        if reader.getsampwidth() != 2 or reader.getnchannels() != 1:
            raise ValueError("Export each OBS track as mono signed 16-bit PCM WAV.")
        self.wav = reader
        self.rate = reader.getframerate()
        if self.rate < MIN_RATE:
            raise ValueError("Recording sample rate must be at least 16000 Hz.")
        self.native_length = reader.getnframes()
        self.length = self.native_length * RATE // self.rate
        self.cache_start = 0
        self.cache = []

    def read_native(self, count):
        values = array("h")
        raw = self.wav.readframes(count)
        if len(raw) != count * 2:
            raise ValueError("WAV data is shorter than its header declares.")
        values.frombytes(raw)
        if sys.byteorder != "little":
            values.byteswap()
        return values

    def samples(self, start, count):
        if start < 0 or start + count > self.length:
            return []
        if start < self.cache_start or start + count > self.cache_start + len(self.cache):
            end = min(self.length, start + RATE + FRAME)
            native_start = start * self.rate // RATE
            native_end = (end - 1) * self.rate // RATE + 1
            self.wav.setpos(native_start)
            native = self.read_native(native_end - native_start)
            self.cache_start = start
            self.cache = [native[position * self.rate // RATE - native_start]
                          for position in range(start, end)]
        offset = start - self.cache_start
        return self.cache[offset:offset + count]

    def peak(self):
        self.wav.rewind()
        peak = clipped = 0
        for start in range(0, self.native_length, self.rate):
            values = self.read_native(min(self.rate, self.native_length - start))
            peak = max(peak, max(values), -min(values))
            clipped += values.count(32767) + values.count(-32768)
        return {"peak_dbfs": round(20 * math.log10(peak / 32768), 2) if peak else None,
                "full_scale_samples": clipped}


class Decoder:
    def __init__(self, role):
        frequencies = BANDS[role]
        self.interior = CHIP * 4 // 5
        self.inset = (CHIP - self.interior) // 2
        self.coefficients = self.reference(frequencies, self.interior)
        self.header_coefficients = self.reference(frequencies[4:], CHIP)

    @staticmethod
    def reference(frequencies, count):
        return [(tuple(math.cos(2 * math.pi * hz * n / RATE) for n in range(count)),
                 tuple(math.sin(2 * math.pi * hz * n / RATE) for n in range(count)))
                for hz in frequencies]

    @staticmethod
    def power(samples, reference):
        cosine, sine = reference
        i = sum(map(mul, samples, cosine))
        q = sum(map(mul, samples, sine))
        return i * i + q * q

    def symbol(self, track, start):
        samples = track.samples(start + self.inset, self.interior)
        if len(samples) != self.interior:
            return None
        powers = [self.power(samples, reference) for reference in self.coefficients]
        best = max(range(len(powers)), key=powers.__getitem__)
        strongest = powers[best]
        powers[best] = 0
        if strongest < (self.interior * 6) ** 2 or strongest < 1.18 * max(powers):
            return None
        return best

    def frame(self, track, start, frame_count):
        if start < 0 or start + FRAME > track.length:
            return None
        if self.symbol(track, start) != 4 or self.symbol(track, start + CHIP) != 5:
            return None
        digits = []
        index = 0
        for chip in range(2, CHIPS):
            symbol = self.symbol(track, start + chip * CHIP)
            if symbol is None or symbol > 3:
                return None
            digits.append(symbol)
            if chip < 12:
                index = (index << 2) | symbol
        if index < frame_count and [4, 5, *digits] == frame_symbols(index):
            return index
        return None

    def refine(self, track, position, index, frame_count):
        step = RATE // 1000
        positions = [position + delta * step for delta in (0, -1, 1, -2, 2, -3, 3)]
        positions = [point for point in positions if 0 <= point and point + FRAME <= track.length]
        winner = max(positions, key=lambda point: sum(
            self.power(track.samples(point + chip * CHIP, CHIP), reference)
            for chip, reference in enumerate(self.header_coefficients)))
        return winner if self.frame(track, winner, frame_count) == index else position

    def scan(self, track, frame_count):
        """Use a 2 ms acquisition grid and track each validated frame thereafter."""
        step = RATE // 500
        position = 0
        next_position = None
        while position + FRAME <= track.length:
            candidates = [position]
            if next_position == position:
                candidates += [position + offset * step for offset in (-1, 1, -2, 2)]
            for candidate in candidates:
                index = self.frame(track, candidate, frame_count)
                if index is not None:
                    candidate = self.refine(track, candidate, index, frame_count)
                    yield candidate, index
                    next_position = candidate + FRAME
                    position = next_position
                    break
            else:
                # A phase reset can occur at any time while the next marker is missing.
                position += step if next_position is None else step * 3
                next_position = None


def continuity(markers):
    anomalies = []
    for (previous, old_index), (current, index) in zip(markers, markers[1:]):
        elapsed = current - previous
        index_step = index - old_index
        time_step = max(1, round(elapsed / FRAME))
        if index_step <= 0:
            kind = "repeated_or_restarted_sequence"
        elif index_step > time_step:
            kind = "sequence_skipped"
        elif time_step > 1 or index_step < time_step:
            kind = "marker_gap"
        elif abs(elapsed - FRAME) > RATE * 0.004:
            kind = "unexpected_frame_interval"
        else:
            continue
        anomalies.append({"kind": kind,
                          "previous_frame": old_index,
                          "next_frame": index,
                          "from_seconds": round(previous / RATE, 5),
                          "to_seconds": round(current / RATE, 5),
                          "missing_marker_slots": max(0, time_step - 1)})
    return anomalies


def low_energy_spans(track, markers):
    """Flag brief attenuation inside the decoded interval, relative to local probe level."""
    if not markers:
        return []
    window = RATE // 200
    spans = []
    low_start = None
    last = markers[-1][0] + FRAME
    ends = [position for position, _ in markers[1:]] + [last]
    for (start, _), end in zip(markers, ends):
        reference = track.samples(start, FRAME)
        local_power = median(sum(value * value for value in reference[point:point + window])
                             for point in range(0, FRAME, window))
        for point in range(start, end - window + 1, window):
            samples = track.samples(point, window)
            if sum(value * value for value in samples) < local_power / 16:
                if low_start is None:
                    low_start = point
            elif low_start is not None:
                spans.append({"from_seconds": low_start / RATE, "to_seconds": point / RATE})
                low_start = None
    if low_start is not None:
        spans.append({"from_seconds": low_start / RATE, "to_seconds": last / RATE})
    return spans


def track_report(path, role, frame_count):
    with wave.open(str(path), "rb") as wav:
        track = Track(wav)
        peaks = track.peak()
        markers = list(Decoder(role).scan(track, frame_count))
        low_spans = low_energy_spans(track, markers)
        opposite = next(other for other in BANDS if other != role)
        cross_feed = sum(1 for _ in Decoder(opposite).scan(track, frame_count))
    anomalies = continuity(markers)
    report = {"evidence_status": "MEASURED" if len(markers) >= 3 else "BLOCKED",
              "sample_rate_hz": track.rate,
              "duration_seconds": track.native_length / track.rate,
              "decoded_frames": len(markers),
              "observed_from_seconds": markers[0][0] / RATE if markers else None,
              "observed_through_seconds": (markers[-1][0] + FRAME) / RATE if markers else None,
              "first_index": markers[0][1] if markers else None,
              "last_index": markers[-1][1] if markers else None,
              **peaks,
              "anomaly_counts": dict(Counter(event["kind"] for event in anomalies)),
              "anomalies": anomalies,
              "low_energy_spans": low_spans,
              "opposite_probe_frames": cross_feed,
              "opposite_probe_status": "DETECTED" if cross_feed >= 3 else "NOT_CONFIRMED"}
    return markers, report


def measure_sync(reference, program, same_origin, reference_skew_ms, reference_role="mic"):
    if not same_origin:
        return {"status": "BLOCKED", "reason": "Common recording sample-zero is unverified."}
    reference_counts = Counter(index for _, index in reference)
    program_counts = Counter(index for _, index in program)
    program_times = {index: sample for sample, index in program}
    matched = [(sample, (program_times[index] - sample) * 1000 / RATE)
               for sample, index in reference
               if reference_counts[index] == 1 and program_counts[index] == 1]
    if len(matched) < 3:
        return {"status": "BLOCKED", "reason": "Fewer than three unique common markers."}
    offsets = [offset for _, offset in matched]
    center = median(offsets)
    residuals = sorted(abs(offset - center) for offset in offsets)
    p95_residual = residuals[math.ceil(len(residuals) * .95) - 1]
    group = min(10, len(matched) // 3)
    start_ms = median(offsets[:group])
    end_ms = median(offsets[-group:])
    baseline = median(sample for sample, _ in matched[:group])
    duration = (median(sample for sample, _ in matched[-group:]) - baseline) / RATE
    result = {
        "status": "MEASURED",
        "matched_frames": len(matched),
        f"signed_program_minus_{reference_role}_ms_median": round(center, 3),
        f"signed_program_minus_{reference_role}_ms_first": round(start_ms, 3),
        f"signed_program_minus_{reference_role}_ms_last": round(end_ms, 3),
        "absolute_offset_residual_ms_p95": round(p95_residual, 3),
        "signed_drift_ms": round(end_ms - start_ms, 3),
        "interval_seconds": round(duration, 5),
        "corrected_sync_status": "BLOCKED",
        "reference_skew_ms": reference_skew_ms,
    }
    if reference_skew_ms is not None:
        result["corrected_sync_status"] = "MEASURED"
        result[f"signed_corrected_program_minus_{reference_role}_ms_median"] = round(
            center - reference_skew_ms, 3)
    return result


def recovery(markers, second, before):
    for triplet in zip(markers, markers[1:], markers[2:]):
        if triplet[0][0] / RATE < second:
            continue
        if before is not None and (triplet[-1][0] + FRAME) / RATE > before:
            break
        if all(b[1] == a[1] + 1 and abs(b[0] - a[0] - FRAME) <= RATE * .004
               for a, b in zip(triplet, triplet[1:])):
            return {"status": "MEASURED",
                    "first_sustained_marker_ms": round((triplet[0][0] / RATE - second) * 1000, 3),
                    "sequence_index": triplet[0][1]}
    return {"status": "BLOCKED", "reason": "No confirmed three-frame sequence after the event."}


def measure_events(events, tracks, same_origin):
    if not isinstance(events, list) or any(not isinstance(event, dict) for event in events):
        raise ValueError("Events must be an array of objects.")
    aligned = [event for event in events if event.get("kind") == "aligned-fault"]
    if not same_origin or not aligned:
        return {"status": "BLOCKED", "reason": "No verified sample-aligned fault timeline.",
                "unscored_event_count": len(events)}
    timeline = []
    for event in aligned:
        second = event.get("recording_time_seconds")
        if not isinstance(second, (int, float)) or isinstance(second, bool) or \
                not math.isfinite(second) or second < 0:
            raise ValueError("An aligned fault requires finite, nonnegative recording_time_seconds.")
        timeline.append((second, event))
    timeline.sort(key=lambda entry: entry[0])
    results = []
    for index, (second, event) in enumerate(timeline):
        before = timeline[index + 1][0] if index + 1 < len(timeline) else None
        results.append({"case": event.get("case"), "recording_time_seconds": second,
                        **{role: recovery(markers, second, before)
                           for role, markers in tracks.items()}})
    return {"status": "MEASURED" if all(
        row[role]["status"] == "MEASURED" for row in results for role in tracks) else "BLOCKED",
        "events": results, "unscored_event_count": len(events) - len(aligned)}


def analyze(manifest, mic, program, events=None, same_origin=False, reference_skew_ms=None,
            monitor=None):
    if manifest.get("schema") != SCHEMA:
        raise ValueError("Unsupported probe manifest.")
    frame_count = manifest.get("frames")
    if type(frame_count) is not int or not 3 <= frame_count <= (1 << 20):
        raise ValueError("Invalid fixture frame count.")
    if reference_skew_ms is not None and not math.isfinite(reference_skew_ms):
        raise ValueError("Reference skew must be finite.")
    paths = {"mic": mic, "program": program}
    if monitor is not None:
        paths["monitor"] = monitor
    if len({path.resolve() for path in paths.values()}) != len(paths):
        raise ValueError("Select separate exported files for each track.")
    tracks, reports = {}, {}
    for role, path in paths.items():
        band = "program" if role == "monitor" else role
        tracks[role], reports[role] = track_report(path, band, frame_count)
    monitor_sync = {"status": "BLOCKED", "reason": "No verified Monitor capture supplied."}
    if monitor is not None:
        monitor_sync = measure_sync(tracks["monitor"], tracks["program"], same_origin,
                                    reference_skew_ms=0, reference_role="monitor")
    return {"schema": "elitesand-m0-analysis-v1",
            "gate_status": "BLOCKED",
            "gate_reason": "Independent route verification and baseline acceptance require review.",
            "measurement_scope": {
                "frame_ms": FRAME * 1000 / RATE,
                "timing_grid_ms": 1,
                "timing_accuracy": "Requires calibration on this recording chain.",
                "sequence_scope": "Only between first and last valid frames. Short or "
                                  "same-symbol glitches can be missed. A missing marker can "
                                  "reflect dropout, noise, severe gain, or format changes.",
                "low_energy_scope": "5 ms windows below one quarter of local typical "
                                    "probe amplitude. This can flag attenuation, not prove loss.",
                "peak_scope": "Sample peaks, not reconstructed true peaks. Full-scale counts "
                              "do not identify prior analog clipping.",
                "recovery_scope": "First of three valid consecutive frames after a verified "
                                  "event, independent of transport state or expected song position.",
                "routing_scope": "The opposite probe may escape detection below the decoder "
                                 "threshold. Physical isolation, latency calibration and mute "
                                 "need separate verification. Uncorrected sync includes fixture start skew.",
            },
            "tracks": reports,
            "sync": measure_sync(tracks["mic"], tracks["program"], same_origin, reference_skew_ms),
            "monitor_vs_program": monitor_sync,
            "fault_recovery": measure_events(
                [] if events is None else events,
                {role: tracks[role] for role in ("mic", "program")}, same_origin)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    fixture = commands.add_parser("generate")
    fixture.add_argument("--output-dir", type=Path, required=True)
    fixture.add_argument("--seconds", type=float, default=30)
    fixture.add_argument("--sample-rate", type=int, default=48000)
    analysis = commands.add_parser("analyze")
    analysis.add_argument("--manifest", type=Path, required=True)
    analysis.add_argument("--mic", type=Path, required=True)
    analysis.add_argument("--program", type=Path, required=True)
    analysis.add_argument("--monitor", type=Path)
    analysis.add_argument("--events", type=Path)
    analysis.add_argument("--same-recording-origin", action="store_true")
    analysis.add_argument("--reference-skew-ms", type=float)
    analysis.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    try:
        if args.command == "generate":
            manifest = generate(args.output_dir, args.seconds, args.sample_rate)
            print(f"{args.output_dir / 'probe.json'} · {manifest['duration_seconds']} s")
        else:
            manifest = json.loads(args.manifest.read_text(encoding="utf-8-sig"))
            raw_events = json.loads(args.events.read_text(encoding="utf-8-sig")) if args.events else {}
            if not isinstance(manifest, dict) or not isinstance(raw_events, dict):
                raise ValueError("Manifest and events files must contain JSON objects.")
            report = analyze(manifest, args.mic, args.program, raw_events.get("events", []),
                             args.same_recording_origin, args.reference_skew_ms, args.monitor)
            with args.output.open("x", encoding="utf-8") as handle:
                json.dump(report, handle, indent=2, allow_nan=False)
                handle.write("\n")
            print(args.output)
    except (OSError, EOFError, ValueError, wave.Error, StructError) as exc:
        parser.exit(1, f"{exc}\n")


if __name__ == "__main__":
    main()
