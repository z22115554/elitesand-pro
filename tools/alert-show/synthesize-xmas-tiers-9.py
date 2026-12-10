"""Generate the donation tier 1-3 mixes for Christmas theme 9 (tree lighting) with NumPy and /usr/bin/ffmpeg.

    python3 tools/alert-show/synthesize-xmas-tiers-9.py

Writes public/alert-show/sfx/d1_9.ogg (5 s), d2_9.ogg (6.5 s) and d3_9.ogg (8 s). The tune is the first phrase of
O Tannenbaum, the same tune as d4_9.ogg; the cue times match XT9T_T in tools/alert-show/src/64_dx_xmas_tree.js.
  d1  one bell as the gift tag lights up (0.55 s), then the phrase on music box over soft keys; the amount on 2.34 s.
  d2  the light string is pulled in (whoosh), bulbs light along the melody; small climax on 2.80 s, then the
      phrase ends with more harmony (keys, strings, music box).
  d3  four ring chimes (1.0 / 1.6 / 2.2 / 2.8 s), whoosh into the star, burst on 3.40 s where the melody comes in
      forte (keys + brass + strings); amount bell on 3.80 s.
The synth voices are copied from synthesize-xmas.py (not imported, so that script can change on its own).
"""
import math
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import wave

import numpy as np

RATE = 48000
OUTPUT = Path(__file__).resolve().parents[2] / 'public/alert-show/sfx'
# O Tannenbaum, first phrase (pickup + four bars of 3/4): MIDI pitch, length in beats.
TREE = [
    (67, 1), (72, .75), (72, .25), (72, 1), (74, 1), (76, .75), (76, .25), (76, 1), (76, 1),
    (74, .5), (76, .5), (77, 1), (71, 1), (74, 1), (72, 2),
]
# harmony a third/sixth under the melody (used in d2's second half)
UNDER = {67: 64, 72: 67, 74: 71, 76: 72, 77: 74, 71: 67}
CHORDS = {'C': (48, 55, 60, 64, 67), 'F': (41, 53, 60, 65, 69), 'G': (43, 55, 59, 62, 67), 'G7': (43, 55, 59, 65, 67)}
PROGRESSION = [(1, 'G'), (3, 'C'), (3, 'C'), (2, 'F'), (2, 'G7'), (2, 'C')]
# decoded mean level (ffmpeg volumedetect) of the neighbouring d1_0 / d2_0 / d3_0 mixes
LEVEL = {1: -21.2, 2: -19.7, 3: -18.3}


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
        else:   # thump
            voice = np.sin(2 * np.pi * (49 * t + 3.4 * (1 - np.exp(-t * 10))))
            voice += .24 * np.convolve(raw, np.ones(21) / 21, mode='same')
            envelope = np.minimum(1, t * 190) * np.exp(-t * 10)
        self.add(at, voice * envelope, amp, pan)

    def shake(self, at, n, gap, amp, pan=.4):   # a short run of sleigh-bell hits
        for i in range(n):
            self.noise(at + i * gap, .18, amp * (1 if i == 0 else .55), 'jingle', pan * (-1) ** i)

    def room(self):
        dry = self.bus.copy()
        # crossfed early reflections and a decorrelated room tail
        for i, delay in enumerate((.031, .047, .071, .089, .113, .137, .173, .211, .269, .329, .397)):
            n = round(delay * RATE)
            source = dry[:-n, ::-1] if i % 2 else dry[:-n]
            self.bus[n:] += source * (.19 * math.exp(-delay / .16))

    def finish(self, mean_db, fade=.45):
        self.room()
        t = np.arange(len(self.bus)) / RATE
        self.bus *= (np.minimum(1, t / .02) * np.clip((self.seconds - t) / fade, 0, 1) ** 1.25)[:, None]
        return level(self.bus, mean_db)


def level(bus, mean_db):
    # Match the decoded mean level of the neighbouring tier mixes, with room for Vorbis peaks.
    target, peak = 10 ** (mean_db / 20), 10 ** (-1.1 / 20)
    lo, hi = 0, 16
    for _ in range(30):
        gain = (lo + hi) / 2
        shaped = peak * np.tanh(bus * gain / peak)
        if np.sqrt(np.mean(shaped ** 2)) < target:
            lo = gain
        else:
            hi = gain
    return peak * np.tanh(bus * hi / peak)


def melody(start, beat):
    pos = 0
    for i, (note, length) in enumerate(TREE):
        yield i, start + pos * beat, note, length * beat
        pos += length


def accompany(mix, start, beat, keys_amp, pad_amp, color='keys', upto=99):
    pos = 0
    for beats, symbol in PROGRESSION:
        at = start + pos * beat
        pos += beats
        if at >= upto:
            break
        notes = CHORDS[symbol]
        for j in range(beats * 2):
            n = notes[0] if j == 0 else notes[1 + j % 4]
            mix.note(at + j * beat / 2, n, beat * .45, keys_amp, color, (j % 4 - 1.5) * .2)
        if pad_amp:
            for j, n in enumerate(notes[:4]):
                mix.note(at, n + (12 if j == 0 else 0), beats * beat * .94, pad_amp, 'strings', (j - 1.5) * .44)


def d1():
    # 0.55 the tag lights (bell + jingle); phrase from 0.90 at 0.36 s per beat (amount on beat 4 = 2.34 s)
    mix, b, s = Mix(91, 5.0), .36, .90
    mix.shake(.06, 3, .07, .06, .3)
    mix.chime(.55, 72, .30)
    mix.noise(.55, .2, .2, 'jingle', -.2)
    mix.shake(.62, 4, .085, .09)
    for i, at, note, length in melody(s, b):
        if i > 8:   # only "O Tannenbaum, o Tannenbaum"
            break
        mix.note(at, note, length * .88, .27, 'box', -.15 if i % 2 else .15)
        mix.note(at + .012, note + 12, length * .5, .05, 'glock', .3)
    accompany(mix, s, b, .07, .045, 'keys', upto=s + 7 * b)
    for j, n in enumerate((48, 60, 64, 67, 72)):   # the phrase rests on a soft C chord
        mix.note(s + 7 * b, n, 1.25, .05 if j else .07, 'strings', (j - 2) * .3)
    mix.chime(2.34, 79, .12)
    for k, n in enumerate((84, 88, 91, 96)):   # sparkle on the amount
        mix.note(2.40 + k * .06, n, .12, .04, 'glock', (k - 1.5) * .4)
    mix.note(3.42, 84, .3, .05, 'glock', .25)
    mix.noise(4.42, .5, .07, 'rush', -.4)
    mix.noise(4.5, .18, .05, 'jingle', -.3)
    return mix.finish(LEVEL[1])


def d2():
    # 0-1.0 the string is pulled in; phrase from 1.20 at 0.40 s per beat; climax on beat 4 = 2.80 s
    mix, b, s, top = Mix(92, 6.5), .40, 1.20, 2.80
    mix.noise(.04, 1.0, .16, 'rush', -.5)
    for i in range(7):
        mix.noise(.08 + i * .13, .18, .05, 'jingle', -.6 + i * .18)
    mix.noise(.98, .2, .14, 'jingle', .1)
    mix.note(.98, 60, .2, .08, 'box', 0)
    for i, at, note, length in melody(s, b):
        forte = at >= top - .03
        mix.note(at, note, length * .88, .27 if forte else .23, 'keys', -.16 if i % 2 else .16)
        mix.note(at + .01, note + 12, length * .45, .055, 'glock', .32)
        if forte:
            mix.note(at + .016, note, length, .09, 'strings', .35)
            if note in UNDER:
                mix.note(at, UNDER[note], length * .9, .11, 'box', -.3)
    accompany(mix, s, b, .075, .05, 'box')
    # bulbs lighting left to right: a rising music-box run under the melody
    run = [60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79, 81, 83, 84]
    for k, n in enumerate(run):
        mix.note(s + k * (top - s) / len(run), n + 12, .1, .045, 'glock', -.7 + 1.4 * k / len(run))
    # climax
    mix.chime(top, 72, .26)
    mix.shake(top, 6, .06, .14, .45)
    mix.noise(top, .5, .42, 'thump')
    for j, n in enumerate((48, 55, 60, 64, 67)):
        mix.note(top, n, 1.0, .06, 'strings', (j - 2) * .3)
    for k, n in enumerate((84, 88, 91, 96, 100)):
        mix.note(top + .1 + k * .05, n, .12, .04, 'glock', (k - 2) * .35)
    for t in (4.0, 5.2):   # sleigh bells on the downbeats
        mix.noise(t, .18, .06, 'jingle', .4 if t > 5 else -.4)
    mix.noise(5.92, .5, .08, 'rush', .3)
    return mix.finish(LEVEL[2])


def d3():
    # rings 1.0 / 1.6 / 2.2 / 2.8, whoosh 2.85, burst 3.40 = first downbeat of the phrase (pickup on 3.00, 0.40 s per beat)
    mix, b, boom = Mix(93, 8.0), .40, 3.40
    for j, n in enumerate((48, 55, 60, 64)):   # cold pad before the lights
        mix.note(.1, n, 3.1, .028, 'strings', (j - 1.5) * .4)
    mix.shake(.5, 3, .08, .07, -.3)   # the tag drops in
    for i, at in enumerate((1.0, 1.6, 2.2, 2.8)):
        mix.chime(at, (60, 64, 67, 72)[i], .15 + .02 * i)
        mix.noise(at, .18, .05, 'jingle', (-1) ** i * .4)
    mix.noise(2.85, .55, .30, 'rush')
    for i, at, note, length in melody(boom - b, b):
        forte = at >= boom - .03
        mix.note(at, note, length * .88, .3 if forte else .16, 'keys' if forte else 'glock', -.18 if i % 2 else .16)
        if forte:
            mix.note(at, note - 12, length, .12, 'brass', -.29)
            mix.note(at + .016, note, length, .1, 'strings', .35)
    accompany(mix, boom - b, b, .08, .09, 'keys')
    mix.noise(boom, .7, .9, 'thump')
    mix.chime(boom, 72, .27)
    mix.shake(boom, 5, .06, .12, .5)
    for i, note in enumerate((48, 55, 60, 64, 67)):
        mix.note(boom, note, .5, .12, 'brass', (i - 2) * .3)
    mix.chime(3.80, 76, .16)
    for delay, pitch in ((1.6, 79), (2.4, 84), (3.2, 88)):
        mix.note(boom + delay, pitch, .16, .045, 'glock', -.3 if pitch == 84 else .24)
    return mix.finish(LEVEL[3], fade=.55)


def write_ogg(stereo, target, temp):
    wav = Path(temp) / 'mix.wav'
    with wave.open(str(wav), 'wb') as out:
        out.setparams((2, 2, RATE, 0, 'NONE', 'not compressed'))
        out.writeframes(np.round(stereo * 32767).astype('<i2').tobytes())
    subprocess.run(['/usr/bin/ffmpeg', '-v', 'error', '-y', '-i', str(wav),
                    '-c:a', 'libvorbis', '-q:a', '5', str(target)], check=True)


def main():
    with TemporaryDirectory() as temp:
        for tier, make in ((1, d1), (2, d2), (3, d3)):
            write_ogg(make(), OUTPUT / f'd{tier}_9.ogg', temp)


if __name__ == '__main__':
    main()
