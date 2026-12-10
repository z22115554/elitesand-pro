"""Regenerate the three Christmas d5 mixes with NumPy and /usr/bin/ffmpeg.

Each theme n gets d5_<n>.ogg (the 13 s mix) and d5_<n>_loop.ogg: a softer music-box version of the same tune
(melody, harmony, sleigh bells, string pad) that loops seamlessly for "hold the last scene". With a hold the stage
plays d5_<n>.ogg up to HOLD[n]['cut'], loops d5_<n>_loop.ogg (entering it at HOLD[n]['loopAt']) for holdSec, then
plays d5_<n>.ogg on from the cut. The same numbers are registered in the engine (VARS.d5[n].holdAudio).
"""
import math
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import wave

import numpy as np

RATE = 48000
DURATION = 13
OUTPUT = Path(__file__).resolve().parents[2] / 'public/alert-show/sfx'
# Cut point (a bar line near the start of the last scene), beat length, and where the loop picks up at the cut.
# unit: the hold phrase in beats (the hold is a whole number of these). 8: four 4/4 bars; 9: one "O Tannenbaum"-style
# phrase with its pickup (13 beats, the same phrase spacing as the main mix); 10: four 3/4 bars.
HOLD = {8: {'cut': 7.68, 'beat': .378, 'loopAt': 7.56, 'unit': 16},
        9: {'cut': 7.663, 'beat': .397, 'loopAt': 7.543, 'unit': 13},
        10: {'cut': 8.385, 'beat': .435, 'loopAt': 7.83, 'unit': 12}}
LOOP_GAIN_DB = -6
# Pitch in MIDI semitones, duration in beats. These are the melody alone.
JINGLE = [
    (76,.5),(76,.5),(76,1),(76,.5),(76,.5),(76,1),
    (76,.5),(79,.5),(72,.75),(74,.25),(76,2),
    (77,.5),(77,.5),(77,.75),(77,.25),(77,.5),(76,.5),(76,.5),(76,.25),(76,.25),
    (76,.5),(74,.5),(74,.5),(76,.5),(74,1),(79,1),
    (76,.5),(76,.5),(76,1),(76,.5),(76,.5),(76,1),
    (76,.5),(79,.5),(72,.75),(74,.25),(76,2),
    (77,.5),(77,.5),(77,.75),(77,.25),(77,.5),(76,.5),(76,.5),(76,.25),(76,.25),
    (79,.5),(79,.5),(77,.5),(74,.5),(72,2),
]
TREE = [
    (67,1),(72,.75),(72,.25),(72,1),(74,1),(76,.75),(76,.25),(76,1),(76,1),
    (74,.5),(76,.5),(77,1),(71,1),(74,1),(72,2),
    (67,1),(72,.75),(72,.25),(72,1),(74,1),(76,.75),(76,.25),(76,1),(76,1),
    (74,.5),(76,.5),(77,1),(71,1),(74,1),(72,2),
]
WISH = [
    (67,1),(72,1),(72,.5),(74,.5),(72,.5),(71,.5),
    (69,1),(69,1),(69,1),(74,1),(74,.5),(76,.5),(74,.5),(72,.5),
    (71,1),(67,1),(67,1),(76,1),(76,.5),(77,.5),(76,.5),(74,.5),
    (72,1),(69,1),(67,.5),(67,.5),(69,1),(74,1),(71,1),(72,2),
]
CHORDS = {'C': (48,55,60,64,67), 'F': (41,53,60,65,69), 'Em': (40,52,59,64,67),
          'G': (43,55,59,62,67), 'Am': (45,52,60,64,69),
          'Dm': (50,57,62,65,69), 'D': (50,57,62,66,69),
          'G7': (43,55,59,65,67)}


class Mix:
    def __init__(self, seed, seconds=DURATION):
        self.bus = np.zeros((round(RATE * seconds), 2))
        self.random = np.random.default_rng(seed)

    def add(self, at, signal, amp, pan=0):
        start = round(at * RATE)
        count = min(len(signal), len(self.bus) - start)
        if count <= 0:
            return
        gains = np.sqrt([(1 - pan) / 2, (1 + pan) / 2])
        self.bus[start:start + count] += amp * signal[:count, None] * gains

    def note(self, at, midi, hold, amp, color, pan=0):
        tail = 0.42 if color in ('strings', 'brass') else 0.48
        t = np.arange(round((hold + tail) * RATE)) / RATE
        phase = 2 * np.pi * (440 * 2 ** ((midi - 69) / 12)) * t
        attack = 0.003
        if color in ('box', 'glock', 'bell'):
            modes = {
                'box': [(1, 1, 5), (2, .41, 11), (3.01, .16, 16), (5.42, .08, 24)],
                'glock': [(1, 1, 3.7), (2.76, .4, 7), (5.4, .12, 12), (8.9, .04, 20)],
                'bell': [(1, 1, 2.8), (1.49, .27, 5), (2.01, .36, 7), (2.57, .28, 9), (4.12, .15, 11)],
            }
            voice = sum(level * np.sin(phase * ratio) * np.exp(-t * decay)
                        for ratio, level, decay in modes[color])
        elif color == 'keys':
            voice = sum(np.sin(phase * n * (1 + n * .0004)) * np.exp(-t * (2.4 + n)) / n
                        for n in range(1, 7))
            voice += .13 * np.sin(phase * 1.004) * np.exp(-t * 2.2)
        else:
            attack = .095 if color == 'strings' else .048
            vibrato = .15 * np.sin(2 * np.pi * 5.1 * t) * np.minimum(1, t / .3)
            voice = np.zeros_like(t)
            for n in range(1, 7):
                voice += (np.sin(phase * n + vibrato) + .43 * np.sin(phase * n * 1.003 - vibrato)) / n ** 1.7
        release = np.minimum(1, np.maximum(0, (hold + tail - t) / tail)) ** 2
        self.add(at, voice * np.minimum(1, t / attack) * release, amp, pan)

    def chime(self, at, root, strength):
        for i, semitone in enumerate((0, 7, 12, 16, 19)):
            self.note(at + i * .029, root + semitone, .33, strength / (1 + .17 * i), 'bell', (i - 2) * .24)

    def noise(self, at, duration, amp, kind, pan=0):
        t = np.arange(round(duration * RATE)) / RATE
        raw = self.random.normal(0, 1, len(t))
        if kind == 'jingle':
            voice = sum(np.sin(t * 2 * np.pi * f) for f in (2311, 2897, 3723, 4889)) * .18
            voice += .11 * np.diff(raw, prepend=0)
            envelope = np.minimum(1, t * 630) * np.exp(-t * 27)
        elif kind == 'rush':
            voice = np.convolve(raw, np.ones(28) / 28, mode='same') * 1.8
            voice += .11 * np.sin(2 * np.pi * (90 * t + 85 * t * t))
            envelope = np.sin(np.pi * t / duration) ** 1.5
        elif kind == 'crack':
            voice = np.diff(raw, prepend=0) * .14
            envelope = np.minimum(1, t * 640) * np.exp(-t * 24)
        else:
            voice = np.sin(2 * np.pi * (49 * t + 3.4 * (1 - np.exp(-t * 10))))
            voice += .24 * np.convolve(raw, np.ones(21) / 21, mode='same')
            envelope = np.minimum(1, t * 190) * np.exp(-t * 10)
        self.add(at, voice * envelope, amp, pan)

    def room(self):
        dry = self.bus.copy()
        # Crossfed early reflections and a decorrelated room tail.
        for i, delay in enumerate((.031, .047, .071, .089, .113, .137, .173, .211, .269, .329, .397)):
            n = round(delay * RATE)
            source = dry[:-n, ::-1] if i % 2 else dry[:-n]
            self.bus[n:] += source * (.19 * math.exp(-delay / .16))

    def finish(self):
        self.room()
        t = np.arange(len(self.bus)) / RATE
        self.bus *= (np.minimum(1, t / .024) * np.clip((13 - t) / .5, 0, 1) ** 1.25)[:, None]
        return level(self.bus, -16.65)

    def finish_loop(self, samples):
        # Render past the end, then fold the overhang (note releases, room tail) back onto the start:
        # the result is one period of an endlessly repeating performance, so the loop point has no seam.
        self.room()
        out = self.bus[:samples].copy()
        rest = self.bus[samples:]
        while len(rest):
            out[:min(samples, len(rest))] += rest[:samples]
            rest = rest[samples:]
        return level(out, -16.65 + LOOP_GAIN_DB)


def level(bus, rms_db):
    # Fit the decoded level of the neighboring d5 mixes with room for Vorbis peaks.
    target_rms, peak = 10 ** (rms_db / 20), 10 ** (-1.1 / 20)
    lo, hi = 0, 12
    for _ in range(28):
        gain = (lo + hi) / 2
        shaped = peak * np.tanh(bus * gain / peak)
        if np.sqrt(np.mean(shaped ** 2)) < target_rms:
            lo = gain
        else:
            hi = gain
    return peak * np.tanh(bus * hi / peak)


def arrange(index, melody, beat, boom, palette, progression):
    mix = Mix(index)
    key, lead = palette
    pos = 0
    for i, (note, length) in enumerate(melody):
        at = .12 + pos * beat
        forte = at >= boom - .03
        mix.note(at, note, length * beat * .88, .31 if forte else .26, lead, (-.18 if i % 2 else .16))
        if forte:
            mix.note(at, note - 12, length * beat, .14, 'brass', -.29)
            mix.note(at + .016, note, length * beat, .115, 'strings', .35)
        pos += length
    pos = 0
    for beats, symbol in progression:
        at = .12 + pos * beat
        pos += beats
        notes = CHORDS[symbol]
        for j in range(beats * 2):
            n = notes[0] if j == 0 else notes[1 + j % 4]
            mix.note(at + j * beat / 2, n, beat * .45, .124 if index == 8 else .084, key, (j % 4 - 1.5) * .2)
        if index != 10 or at > 3.9:
            for j, n in enumerate(notes[:4]):
                mix.note(at, n + (12 if j == 0 else 0), beats * beat * .94,
                         .059 if at < boom else .105, 'strings', (j - 1.5) * .44)
    if index == 8:
        for i in range(49):
            at = .16 + i * beat / 2
            mix.noise(at, .18, .16 if i % 4 == 0 else .082, 'jingle', (-1) ** i * .43)
        mix.noise(.17, .95, .24, 'rush', -.48)
        mix.chime(1.33, 72, .17)
        mix.noise(4.05, .42, .26, 'thump')
        mix.noise(5.15, 1.12, .63, 'rush')
        mix.chime(7.32, 76, .22)
    elif index == 9:
        for i, at in enumerate((1.22, 2.26, 3.3, 4.34, 5.38)):
            mix.chime(at, (60, 64, 67, 69, 71)[i], .14 + .018 * i)
        mix.noise(5.75, .53, .27, 'rush')
        mix.chime(7.4, 76, .19)
    else:
        for at, amp in ((.98, .65), (1.31, .29), (1.64, .14)):
            mix.noise(at, .48, amp, 'thump')
        for i in range(11):
            mix.noise(1.62 + i * .18, .35, .12, 'rush', .67 * (-1) ** i)
        mix.noise(5.22, 1.18, .52, 'rush', -.25)
        for i in range(12):
            mix.noise(boom + i * .032, .24, .21, 'crack', (i % 5 - 2) * .39)
            mix.note(boom + i * .047, 84 + (0, 4, 7, 12)[i % 4], .2, .08, 'box', (i % 5 - 2) * .37)
        mix.chime(7.46, 76, .19)
    mix.noise(boom, .72, 1.1 if index == 9 else .89, 'thump')
    mix.chime(boom, 72, .31)
    for i, note in enumerate((48, 55, 60, 64, 67)):
        mix.note(boom, note, .58, .154, 'brass', (i - 2) * .3)
    for delay, pitch in ((2.12, 79), (3.39, 84), (4.66, 88)):
        mix.note(boom + delay, pitch, .16, .049, 'glock', -.3 if pitch == 84 else .24)
    mix.chime(12.33, 72, .102)
    return mix.finish()


def arrange_loop(index, spec):
    # Same tune, soft, in two halves that both loop: A is the music box with glockenspiel sparkle, B is the glockenspiel
    # with a string counter-line, lighter bells and a few changed chords. Each half is a whole number of hold phrases
    # (HOLD[n]['unit'] beats) and every phrase line holds the same melody and chord as the main mix at the cut, so a hold of
    # whole phrases leaves the loop exactly where the main mix picks up again.
    beat, total = spec['beat'], spec['beats']
    samples = round(total * beat * RATE)
    mix = Mix(100 + index, total * beat + 4)
    for part, start in enumerate((0, total // 2)):
        b_part = part == 1
        for first, melody in spec['melody']:
            pos = start + first
            for i, (note, length) in enumerate(melody):
                at = (pos % total) * beat
                if b_part:
                    mix.note(at, note, length * beat * .86, .16, 'glock', (.16 if i % 2 else -.12))
                    mix.note(at + .013, note - 12, length * beat * .7, .035, 'box', -.3)
                else:
                    mix.note(at, note, length * beat * .9, .2, 'box', (-.16 if i % 2 else .14))
                    mix.note(at + .011, note + 12, length * beat * .5, .045, 'glock', .3)
                pos += length
        pos = start
        for beats, symbol in spec['chords'][part]:
            at = pos * beat
            pos += beats
            notes = CHORDS[symbol]
            for j in range(beats * 2):
                n = notes[0] + 12 if j == 0 else notes[1 + j % 4]
                level_ = (.04 if j % 2 else .05) if b_part else (.05 if j % 2 else .062)
                mix.note(at + j * beat / 2, n, beat * .45, level_, 'box', (j % 4 - 1.5) * .22)
            for j, n in enumerate(notes[1:5]):
                mix.note(at, n, beats * beat * .98, .042 if b_part else .05, 'strings', (j - 1.5) * .5)
        assert pos == start + total // 2, (index, part, pos)
        if b_part:
            pos = start
            for i, (note, length) in enumerate(spec['counter']):
                mix.note(pos * beat, note, length * beat * .97, .062, 'strings', -.38 if i % 2 else .38)
                pos += length
            assert pos == start + total // 2, (index, 'counter', pos)
        period, accents = spec['bells']
        for i in range(total // 2):
            accent = i % period in accents
            if b_part:
                mix.noise((start + i) * beat, .16, .036 if accent else .022, 'jingle', (-1) ** i * .45)
            elif accent:
                mix.noise((start + i) * beat, .18, .05 if index == 8 else .034, 'jingle', (-1) ** (i // 2) * .4)
    return mix.finish_loop(samples)


def write_ogg(stereo, target, temp):
    wav = Path(temp) / 'mix.wav'
    with wave.open(str(wav), 'wb') as out:
        out.setparams((2, 2, RATE, 0, 'NONE', 'not compressed'))
        out.writeframes(np.round(stereo * 32767).astype('<i2').tobytes())
    subprocess.run(['/usr/bin/ffmpeg', '-v', 'error', '-y', '-i', str(wav),
                    '-c:a', 'libvorbis', '-q:a', '5', str(target)], check=True)


# Loop time 0: 8 starts on the tune's first downbeat, 9 on a phrase's pickup, 10 on the first downbeat after the pickup.
LOOPS = {
    8: {'beat': .378, 'beats': 64, 'bells': (2, {1}), 'melody': [(0, JINGLE)],
        'chords': ([(4, 'C'), (4, 'C'), (3, 'F'), (1, 'C'), (4, 'G7'), (4, 'C'), (4, 'C'), (3, 'F'), (1, 'C'), (2, 'G7'), (2, 'C')],
                   [(4, 'C'), (4, 'C'), (2, 'F'), (2, 'Am'), (2, 'Dm'), (2, 'G7'), (4, 'C'), (4, 'C'), (2, 'F'), (2, 'Am'),
                    (2, 'G7'), (2, 'C')]),
        'counter': [(64, 2), (67, 2), (67, 2), (64, 2), (69, 2), (69, 2), (65, 2), (71, 2),
                    (64, 2), (67, 2), (67, 2), (64, 2), (69, 2), (72, 2), (71, 2), (67, 2)]},
    9: {'beat': .397, 'beats': 52, 'bells': (13, {1, 4, 7, 10}), 'melody': [(0, TREE[:15]), (13, TREE[:15])],
        'chords': ([(1, 'G'), (3, 'C'), (3, 'C'), (2, 'F'), (2, 'G7'), (2, 'C')] * 2,
                   [(1, 'G'), (3, 'C'), (3, 'C'), (2, 'Dm'), (2, 'G7'), (2, 'C'),
                    (1, 'G'), (3, 'C'), (3, 'C'), (2, 'F'), (2, 'G7'), (1, 'C'), (1, 'Am')]),
        'counter': [(67, 1), (64, 3), (67, 3), (65, 2), (65, 2), (64, 2),
                    (67, 1), (64, 3), (67, 3), (69, 2), (71, 2), (72, 1), (69, 1)]},
    10: {'beat': .435, 'beats': 48, 'bells': (3, {0}), 'melody': [(-1, WISH)],
         'chords': ([(3, 'C'), (2, 'F'), (2, 'Dm'), (4, 'G7'), (3, 'Am'), (3, 'F'), (2, 'Dm'), (2, 'G7'), (2, 'C'), (1, 'G')],
                    [(2, 'C'), (1, 'Am'), (2, 'F'), (2, 'Dm'), (2, 'G7'), (2, 'Em'), (3, 'Am'), (3, 'F'), (2, 'Dm'), (2, 'G7'),
                     (2, 'C'), (1, 'G')]),
         'counter': [(64, 3), (65, 3), (65, 3), (64, 3), (60, 3), (60, 2), (62, 1), (62, 3), (64, 2), (62, 1)]},
}


def main():
    scores = [
        (8, JINGLE, .378, 6.26, ('keys', 'glock'),
         [(4, 'C'), (4, 'C'), (3, 'F'), (1, 'C'), (4, 'G7'), (4, 'C'),
          (4, 'C'), (3, 'F'), (1, 'C'), (2, 'G7'), (4, 'C')]),
        (9, TREE, .397, 6.25, ('keys', 'glock'),
         [(1, 'G'), (3, 'C'), (3, 'C'), (2, 'F'), (2, 'G7'), (2, 'C'),
          (1, 'G'), (3, 'C'), (3, 'C'), (2, 'F'), (2, 'G7'), (2, 'C'),
          (2, 'F'), (2, 'G7'), (3, 'C')]),
        (10, WISH, .435, 6.4, ('box', 'box'),
         [(1, 'G'), (3, 'C'), (2, 'F'), (1, 'D'), (2, 'G'), (3, 'G7'),
          (3, 'Am'), (3, 'F'), (2, 'Dm'), (2, 'G7'), (3, 'C'), (2, 'F'), (3, 'C')]),
    ]
    with TemporaryDirectory() as temp:
        # --loops-only leaves the main mixes alone (re-encoding gives the same audio in a new Ogg stream serial).
        for score in ([] if '--loops-only' in sys.argv else scores):
            write_ogg(arrange(*score), OUTPUT / f'd5_{score[0]}.ogg', temp)
        for index, spec in LOOPS.items():
            write_ogg(arrange_loop(index, spec), OUTPUT / f'd5_{index}_loop.ogg', temp)


if __name__ == '__main__':
    main()
