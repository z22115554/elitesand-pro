"""Regenerate the donation d1-d3 mixes for theme 10 (snow globe) with NumPy and /usr/bin/ffmpeg.

Writes public/alert-show/sfx/d1_10.ogg (5 s), d2_10.ogg (6.5 s) and d3_10.ogg (8 s): short music-box versions of
"We Wish You a Merry Christmas" (traditional), timed to tools/alert-show/src/65_dx_xmas_globe.js (XG10T):
  d1  one phrase plus the closing cadence, sleigh bells while the little globe is shaken, a chime on "year";
  d2  two phrases, glockenspiel and string pad joining, a small sparkle hit at 3.2 s, a chime on "year";
  d3  landing thump, shaken snow, a rising charge and at 4.0 s a full hit (no glass crack) into the cadence.
The synthesis (Mix, level, write_ogg) is copied from synthesize-xmas.py on purpose, so the two scripts can change
independently. Loudness follows the neighbouring d1_0/d2_0/d3_0 files (mean volume -21.2 / -19.7 / -18.3 dB).
"""
import math
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import wave

import numpy as np

RATE = 48000
OUTPUT = Path(__file__).resolve().parents[2] / 'public/alert-show/sfx'
CHORDS = {'C': (48, 55, 60, 64, 67), 'F': (41, 53, 60, 65, 69), 'G': (43, 55, 59, 62, 67),
          'Dm': (50, 57, 62, 65, 69), 'D': (50, 57, 62, 66, 69), 'G7': (43, 55, 59, 65, 67)}
# Pitch in MIDI semitones, duration in beats; each starts with the one-beat pickup.
PHRASE = [(67, 1), (72, 1), (72, .5), (74, .5), (72, .5), (71, .5)]          # We wish you a mer-ry
CADENCE = [(69, 1), (74, 1), (71, 1)]                                        # hap-py new
MELODY = {
    1: PHRASE + [(69, 1), (69, 1), (67, .5), (67, .5)] + CADENCE + [(72, 3)],
    2: PHRASE + [(69, 1), (69, 1), (69, 1), (74, 1), (74, .5), (76, .5), (74, .5), (72, .5),
                 (71, 1), (67, 1), (67, .5), (67, .5)] + CADENCE + [(72, 3)],
    3: PHRASE + [(69, 1), (69, 1), (69, 1), (74, 1), (74, .5), (76, .5), (74, .5), (72, .5),
                 (76, 1), (76, .5), (77, .5), (76, .5), (74, .5)] + CADENCE + [(72, 4)],
}
PROGRESSION = {
    1: [(1, 'G'), (3, 'C'), (3, 'F'), (1, 'F'), (2, 'G7'), (3, 'C')],
    2: [(1, 'G'), (3, 'C'), (3, 'F'), (3, 'D'), (3, 'G'), (1, 'F'), (2, 'G7'), (3, 'C')],
    3: [(1, 'G'), (3, 'C'), (3, 'F'), (2, 'Dm'), (1, 'G7'), (3, 'C'), (1, 'F'), (2, 'G7'), (4, 'C')],
}
# Seconds, beat length, pickup time (the first downbeat is the globe landing), target mean level in dB.
TIERS = {1: dict(dur=5.0, beat=.3, pickup=.2, rms=-21.2),
         2: dict(dur=6.5, beat=.3, pickup=.2, rms=-19.7),
         3: dict(dur=8.0, beat=(4.0 - .62) / 9, pickup=.62 - (4.0 - .62) / 9, rms=-18.3)}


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

    def sparkle(self, at, root, amp, step=.045, notes=(0, 4, 7, 12, 16, 19, 24)):
        for i, n in enumerate(notes):
            self.note(at + i * step, root + n, .14, amp * (1 - .08 * i), 'glock', (i % 5 - 2) * .3)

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
        elif kind == 'swell':   # rush that grows to the end (charge)
            voice = np.convolve(raw, np.ones(18) / 18, mode='same') * 1.6
            voice += .12 * np.sin(2 * np.pi * (120 * t + 260 * t * t / duration))
            envelope = (t / duration) ** 2.2
        else:   # thump
            voice = np.sin(2 * np.pi * (49 * t + 3.4 * (1 - np.exp(-t * 10))))
            voice += .24 * np.convolve(raw, np.ones(21) / 21, mode='same')
            envelope = np.minimum(1, t * 190) * np.exp(-t * 10)
        self.add(at, voice * envelope, amp, pan)

    def room(self):
        dry = self.bus.copy()
        for i, delay in enumerate((.031, .047, .071, .089, .113, .137, .173, .211, .269, .329, .397)):
            n = round(delay * RATE)
            source = dry[:-n, ::-1] if i % 2 else dry[:-n]
            self.bus[n:] += source * (.19 * math.exp(-delay / .16))

    def finish(self, rms_db):
        self.room()
        t = np.arange(len(self.bus)) / RATE
        self.bus *= (np.minimum(1, t / .024) * np.clip((self.seconds - t) / .5, 0, 1) ** 1.25)[:, None]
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


def tune(mix, tier, loud_from=1e9, glock_from=1e9, pad_from=1e9):
    """Melody on music box, broken chords on music box, optional glockenspiel double, string pad, and brass/strings from loud_from."""
    cfg = TIERS[tier]
    beat, t0 = cfg['beat'], cfg['pickup']
    pos = 0
    for i, (note, length) in enumerate(MELODY[tier]):
        at = t0 + pos * beat
        loud = at >= loud_from - .03
        mix.note(at, note, length * beat * .88, .3 if loud else .26, 'box', -.18 if i % 2 else .16)
        if at >= glock_from - .03:
            mix.note(at + .011, note + 12, length * beat * .5, .05, 'glock', .3)
        if loud:
            mix.note(at, note - 12, length * beat, .13, 'brass', -.29)
            mix.note(at + .016, note, length * beat, .11, 'strings', .35)
        pos += length
    total = pos
    pos = 0
    for beats, symbol in PROGRESSION[tier]:
        at = t0 + pos * beat
        pos += beats
        notes = CHORDS[symbol]
        for j in range(beats * 2):
            n = notes[0] + 12 if j == 0 else notes[1 + j % 4]
            mix.note(at + j * beat / 2, n, beat * .45, .06 if j % 2 else .072, 'box', (j % 4 - 1.5) * .22)
        if at >= pad_from - .03:
            loud = at >= loud_from - .03
            for j, n in enumerate(notes[:4]):
                mix.note(at, n + (12 if j == 0 else 0), beats * beat * .96, .1 if loud else .045, 'strings', (j - 1.5) * .44)
    assert pos == total, (tier, pos, total)
    return beat, t0


def d1():
    mix = Mix(201, TIERS[1]['dur'])
    tune(mix, 1)
    for at, amp in ((.25, .1), (.5, .28), (.74, .1)):   # little hops, landing
        mix.noise(at, .4, amp, 'thump')
    for i in range(6):   # shaken: sleigh bells
        mix.noise(.82 + i * .15, .2, .11 if i % 2 == 0 else .07, 'jingle', (-1) ** i * .4)
    mix.chime(2.3, 79, .1)                               # amount tag
    mix.chime(3.2, 72, .16)                              # "year": snowflakes pop out
    mix.sparkle(3.22, 84, .05)
    return mix.finish(TIERS[1]['rms'])


def d2():
    mix = Mix(202, TIERS[2]['dur'])
    tune(mix, 2, glock_from=2.3, pad_from=1.4)
    mix.noise(.08, .45, .14, 'rush', -.3)                # falling
    for at, amp in ((.5, .45), (.76, .14)):
        mix.noise(at, .45, amp, 'thump')
    for i in range(10):
        mix.noise(.86 + i * .14, .2, .11 if i % 2 == 0 else .07, 'jingle', (-1) ** i * .42)
        if i % 3 == 0:
            mix.noise(.86 + i * .14, .3, .07, 'rush', .6 * (-1) ** i)
    mix.noise(1.0, .4, .06, 'rush', .5)                  # card slides out
    mix.noise(2.7, .5, .2, 'swell', -.2)                 # small build-up
    mix.noise(3.2, .5, .38, 'thump')                     # small climax: glow, snowflakes
    mix.chime(3.2, 72, .2)
    mix.sparkle(3.22, 84, .065)
    mix.chime(5.0, 72, .14)                              # "year"
    mix.sparkle(5.02, 84, .045, step=.06)
    return mix.finish(TIERS[2]['rms'])


def d3():
    mix = Mix(203, TIERS[3]['dur'])
    boom = 4.0
    tune(mix, 3, loud_from=boom, glock_from=2.6, pad_from=1.3)
    mix.noise(.12, .5, .16, 'rush', -.3)                 # falling
    for at, amp in ((.62, .62), (.88, .22)):
        mix.noise(at, .48, amp, 'thump')
    for i in range(4):                                   # name engraved on the plate
        mix.note(.98 + i * .15, 84 + (0, 4, 7, 12)[i], .1, .04, 'glock', .3)
    for i in range(9):                                   # shaken
        mix.noise(1.06 + i * .16, .32, .1, 'rush', .62 * (-1) ** i)
        mix.noise(1.06 + i * .16, .2, .08, 'jingle', -.4 * (-1) ** i)
    mix.noise(1.5, .45, .08, 'rush', .55)                # card flies in
    mix.noise(3.0, 1.0, .5, 'swell', -.2)                # charge
    for i in range(14):                                  # rising music-box run into the hit
        at = 3.0 + 1.0 * (1 - (1 - i / 14) ** 1.6)
        mix.note(at, 72 + (0, 4, 7, 12, 16, 19, 24)[i % 7] + (12 if i >= 7 else 0) - 12, .1, .035 + .002 * i, 'box', (i % 5 - 2) * .3)
    mix.noise(boom, .72, .85, 'thump')                   # the hit: glow and snowflakes (no glass crack)
    mix.chime(boom, 72, .3)
    for i, note in enumerate((48, 55, 60, 64, 67)):
        mix.note(boom, note, .58, .15, 'brass', (i - 2) * .3)
    for i in range(10):
        mix.note(boom + .02 + i * .05, 84 + (0, 4, 7, 12, 16)[i % 5], .2, .07, 'box', (i % 5 - 2) * .37)
        mix.noise(boom + i * .04, .18, .06, 'jingle', (i % 5 - 2) * .35)
    mix.chime(4.75, 79, .12)                             # amount
    mix.chime(6.25, 72, .13)                             # "year"
    for delay, pitch in ((.35, 84), (.8, 88), (1.25, 91)):
        mix.note(6.25 + delay, pitch, .16, .045, 'glock', -.3 if pitch == 88 else .24)
    return mix.finish(TIERS[3]['rms'])


def write_ogg(stereo, target, temp):
    wav = Path(temp) / 'mix.wav'
    with wave.open(str(wav), 'wb') as out:
        out.setparams((2, 2, RATE, 0, 'NONE', 'not compressed'))
        out.writeframes(np.round(stereo * 32767).astype('<i2').tobytes())
    subprocess.run(['/usr/bin/ffmpeg', '-v', 'error', '-y', '-i', str(wav),
                    '-c:a', 'libvorbis', '-q:a', '5', str(target)], check=True)


def main():
    with TemporaryDirectory() as temp:
        for tier, build in ((1, d1), (2, d2), (3, d3)):
            write_ogg(build(), OUTPUT / f'd{tier}_10.ogg', temp)


if __name__ == '__main__':
    main()
