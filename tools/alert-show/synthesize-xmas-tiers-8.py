"""Generate the small-tip mixes for Christmas theme 8 (sleigh): d1_8.ogg, d2_8.ogg, d3_8.ogg.

The same public-domain tune as d5_8 (Jingle Bells, own arrangement) at three sizes, synced to the engine
(tools/alert-show/src/63_dx_xmas_sleigh.js, XS8T_1 / XS8T_2 / XS8T_3):
  d1 (5 s)   one phrase on glockenspiel + sleigh bells: parachute 0.12, landing 1.1, lid pop 1.3 starts the phrase,
             the amount lands on "way" (3.1).
  d2 (6.5 s) the sleigh crosses the moon at 0.6 (bell, phrase 1), stardust weaves the banner (twinkles), the amount at
             3.24 starts phrase 2 with harmony, a small "hey" at 5.55 and a closing chord.
  d3 (8 s)   wide whoosh for the sweep, bell at the moon (1.5), gifts thump down, card on "way" (1.78), rising whoosh as the
             sleigh comes back, climax on "hey" (4.3): thump, chime, brass, crackle; title bell (4.5); soft reprise while it holds.
Levels match the neighbouring d1_0 / d2_0 / d3_0 mixes (volumedetect mean -21.2 / -19.7 / -18.3 dB).
The synthesis helpers are copied from synthesize-xmas.py (not imported: that script is being changed separately).

    python3 tools/alert-show/synthesize-xmas-tiers-8.py      (needs numpy and /usr/bin/ffmpeg)
"""
import math
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import wave

import numpy as np

RATE = 48000
OUTPUT = Path(__file__).resolve().parents[2] / 'public/alert-show/sfx'
# Pitch in MIDI semitones, duration in beats. Phrase 1 is 8 beats, phrase 2 ("Oh what fun ... sleigh, hey") 8 more.
PHRASE1 = [(76, .5), (76, .5), (76, 1), (76, .5), (76, .5), (76, 1), (76, .5), (79, .5), (72, .75), (74, .25), (76, 2)]
PHRASE2 = [(77, .5), (77, .5), (77, .75), (77, .25), (77, .5), (76, .5), (76, .5), (76, .25), (76, .25),
           (76, .5), (74, .5), (74, .5), (76, .5), (74, 1), (79, 1)]
CHORDS = {'C': (48, 55, 60, 64, 67), 'F': (41, 53, 60, 65, 69), 'G7': (43, 55, 59, 65, 67)}


class Mix:
    def __init__(self, seed, seconds):
        self.seconds = seconds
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
            voice = sum(level * np.sin(phase * ratio) * np.exp(-t * decay) for ratio, level, decay in modes[color])
        elif color == 'keys':
            voice = sum(np.sin(phase * n * (1 + n * .0004)) * np.exp(-t * (2.4 + n)) / n for n in range(1, 7))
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
        elif kind == 'swell':   # rising whoosh that peaks at the end (into a hit)
            voice = np.convolve(raw, np.ones(18) / 18, mode='same') * 1.8
            voice += .09 * np.sin(2 * np.pi * (120 * t + 260 * t * t))
            envelope = (t / duration) ** 2.2 * np.minimum(1, (duration - t) * 60)
        elif kind == 'crack':
            voice = np.diff(raw, prepend=0) * .14
            envelope = np.minimum(1, t * 640) * np.exp(-t * 24)
        else:   # thump
            voice = np.sin(2 * np.pi * (49 * t + 3.4 * (1 - np.exp(-t * 10))))
            voice += .24 * np.convolve(raw, np.ones(21) / 21, mode='same')
            envelope = np.minimum(1, t * 190) * np.exp(-t * 10)
        self.add(at, voice * envelope, amp, pan)

    def bells(self, start, end, step, amp, accent=4):
        i = 0
        at = start
        while at < end:
            self.noise(at, .18, amp * (1.9 if i % accent == 0 else 1), 'jingle', (-1) ** i * .43)
            i += 1
            at = start + i * step

    def melody(self, at, notes, beat, amp, lead, harmony=False):
        pos = 0
        for i, (note, length) in enumerate(notes):
            when = at + pos * beat
            self.note(when, note, length * beat * .88, amp, lead, (-.18 if i % 2 else .16))
            if harmony:
                self.note(when, note - 12, length * beat, amp * .42, 'brass', -.29)
                self.note(when + .016, note, length * beat, amp * .36, 'strings', .35)
            pos += length
        return at + pos * beat

    def chords(self, at, progression, beat, amp, pad=0.0, color='box'):
        pos = 0
        for beats, symbol in progression:
            when = at + pos * beat
            pos += beats
            notes = CHORDS[symbol]
            for j in range(beats * 2):
                n = notes[0] + 12 if j == 0 else notes[1 + j % 4]
                self.note(when + j * beat / 2, n, beat * .45, amp, color, (j % 4 - 1.5) * .2)
            if pad:
                for j, n in enumerate(notes[1:5]):
                    self.note(when, n, beats * beat * .96, pad, 'strings', (j - 1.5) * .44)

    def room(self):
        dry = self.bus.copy()
        for i, delay in enumerate((.031, .047, .071, .089, .113, .137, .173, .211, .269, .329, .397)):
            n = round(delay * RATE)
            source = dry[:-n, ::-1] if i % 2 else dry[:-n]
            self.bus[n:] += source * (.19 * math.exp(-delay / .16))

    def finish(self, rms_db):
        self.room()
        t = np.arange(len(self.bus)) / RATE
        self.bus *= (np.minimum(1, t / .02) * np.clip((self.seconds - t) / .5, 0, 1) ** 1.25)[:, None]
        return level(self.bus, rms_db)


def level(bus, rms_db):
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


def d1():
    beat, mix = .3, Mix(81, 5)
    mix.bells(.04, 1.12, beat / 2, .09)
    mix.noise(.05, .95, .2, 'rush', .4)
    mix.noise(.14, .16, .09, 'crack', .2)             # the parachute snaps open
    mix.noise(1.1, .4, .3, 'thump')                    # landing
    mix.chime(1.3, 79, .13)                            # lid pops
    mix.noise(1.3, .14, .1, 'jingle', -.2)
    end = mix.melody(1.3, PHRASE1, beat, .27, 'glock')
    mix.melody(1.3, PHRASE1, beat, .07, 'keys')
    mix.chords(1.3, [(4, 'C'), (4, 'C')], beat, .055, pad=.03)
    mix.bells(1.3 + beat / 2, end + .6, beat, .045, accent=2)
    mix.chime(3.1, 76, .15)                            # the amount, on "way"
    for i, p in enumerate((84, 88, 91, 96)):
        mix.note(3.12 + i * .06, p, .14, .045, 'glock', (i - 1.5) * .3)
    mix.note(4.05, 91, .3, .035, 'glock', .3)
    return mix.finish(-21.2)


def d2():
    beat, mix = .33, Mix(82, 6.5)
    mix.bells(.06, .6, beat / 2, .085)
    mix.noise(.1, .95, .2, 'rush', .45)                # the sleigh flies in from the right
    mix.noise(.75, 1.0, .16, 'rush', -.4)               # and glides away to the left
    mix.chime(.6, 72, .13)                              # in front of the moon
    end = mix.melody(.6, PHRASE1, beat, .25, 'glock')
    mix.melody(.6, PHRASE1, beat, .08, 'keys')
    mix.chords(.6, [(4, 'C'), (4, 'C')], beat, .06, pad=.035)
    for i in range(9):                                   # stardust weaving the banner
        mix.note(1.0 + i * .095, (84, 86, 88, 91, 93, 96, 98, 100, 103)[i], .12, .04, 'glock', .5 - i * .12)
    mix.chime(1.85, 79, .1)
    mix.bells(.6 + beat / 2, 5.9, beat, .05, accent=2)
    # the amount: phrase 2 with harmony
    mix.chime(end, 76, .19)
    mix.noise(end, .5, .32, 'thump')
    for i, n in enumerate((48, 55, 60, 64, 67)):
        mix.note(end, n, .5, .075, 'brass', (i - 2) * .3)
    last = mix.melody(end, PHRASE2, beat, .26, 'keys', harmony=True)
    mix.melody(end, PHRASE2, beat, .1, 'glock')
    mix.chords(end, [(3, 'F'), (1, 'C'), (4, 'G7')], beat, .06, pad=.06)
    mix.chime(5.55, 84, .08)                            # "hey": the tiny sleigh glints at the moon
    mix.chime(last, 72, .16)
    for i, n in enumerate((48, 60, 64, 67, 72)):
        mix.note(last, n, .45, .06, 'strings', (i - 2) * .3)
    return mix.finish(-19.7)


def d3():
    beat, t0, boom, mix = .28, .1, 4.3, Mix(83, 8)
    mix.bells(t0, 4.3, beat / 2, .085)
    mix.noise(.22, 1.75, .5, 'rush', -.3)                # the wide sweep
    mix.chime(1.5, 72, .15)                             # in front of the moon
    for at in (1.62, 1.95, 2.2, 2.45, 2.7, 2.9):        # gifts land
        mix.noise(at, .3, .07, 'thump', (at * 7 % 2 - 1) * .5)
    mix.noise(1.68, .4, .22, 'thump')                    # the big one
    mix.chime(1.78, 79, .12)                            # card opens, on "way"
    end = mix.melody(t0, PHRASE1 + PHRASE2, beat, .25, 'keys')
    mix.melody(t0, PHRASE1 + PHRASE2, beat, .1, 'glock')
    mix.chords(t0, [(4, 'C'), (4, 'C'), (3, 'F'), (1, 'C'), (4, 'G7')], beat, .075, pad=.05)
    mix.noise(3.42, .9, .34, 'rush', .35)                # the sleigh comes back
    mix.noise(3.75, .55, .3, 'swell', -.1)               # stardust gathers into the hit
    # climax on "hey"
    mix.noise(boom, .72, .85, 'thump')
    mix.chime(boom, 72, .3)
    for i, n in enumerate((48, 55, 60, 64, 67)):
        mix.note(boom, n, .6, .15, 'brass', (i - 2) * .3)
    for i in range(10):
        mix.noise(boom + i * .035, .22, .17, 'crack', (i % 5 - 2) * .39)
        mix.note(boom + i * .05, 84 + (0, 4, 7, 12)[i % 4], .2, .07, 'glock', (i % 5 - 2) * .37)
    mix.chime(4.5, 79, .2)                              # title
    # soft reprise while it holds
    mix.melody(end, PHRASE1, beat * 1.05, .14, 'glock')
    mix.chords(end, [(4, 'C'), (4, 'C')], beat * 1.05, .045, pad=.05)
    mix.bells(end, 7.4, beat * 1.05, .045, accent=2)
    for delay, pitch in ((1.7, 79), (2.7, 84)):
        mix.note(boom + delay, pitch, .16, .045, 'glock', -.3 if pitch == 84 else .24)
    mix.chime(7.05, 72, .09)
    return mix.finish(-18.3)


def write_ogg(stereo, target, temp):
    wav = Path(temp) / 'mix.wav'
    with wave.open(str(wav), 'wb') as out:
        out.setparams((2, 2, RATE, 0, 'NONE', 'not compressed'))
        out.writeframes(np.round(stereo * 32767).astype('<i2').tobytes())
    subprocess.run(['/usr/bin/ffmpeg', '-v', 'error', '-y', '-i', str(wav), '-c:a', 'libvorbis', '-q:a', '4', str(target)], check=True)


def main():
    with TemporaryDirectory() as temp:
        for name, make in (('d1_8', d1), ('d2_8', d2), ('d3_8', d3)):
            write_ogg(make(), OUTPUT / f'{name}.ogg', temp)


if __name__ == '__main__':
    main()
