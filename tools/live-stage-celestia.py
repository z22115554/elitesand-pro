"""Build the Celestia Opera models and bake ambient occlusion with Blender.

    python3 -m pip install bpy
    python3 tools/live-stage-celestia.py [output model.js]

Everything is authored in stage coordinates (metres, Y up, the house faces -Z)
and only turned to Blender's Z-up axes for the bake. The curves are parametric,
so the same script always produces the same venue. Objects whose name ends in
"*" are fine ornament: the high-performance mode does not draw them.
"""
import base64
import math
import os
import struct
import sys

import bpy
import numpy as np

pi, tau = math.pi, math.tau
GOLD, ROSE, PEARL = 0xE2AD58, 0xE9BFA0, 0xEFE8EE
LAPIS, VELVET, GEM, LIGHT = 0x243A86, 0x6E1634, 0xA9C8FF, 0xFFCE8E
OUT = sys.argv[-1] if sys.argv[-1].endswith('.js') else os.path.join(
    os.path.dirname(os.path.abspath(__file__)), '../live-stage/engine/stages/celestia/model.js')

# Shared with celestia.js. Keep both in step.
HALL_R, HALL_HALF = 11.6, math.radians(8)
TIER = 2.42
ROSETTE = (0, 3.95, -10.4)
ROSETTE_R = 3.75
CROWN = (0, 7.9, -5.6)
CROWN_R = 4.9
RINGS = [(2.86, .13, .075), (2.50, .085, .06), (2.16, .10, .06), (1.80, .06, .05), (1.44, .075, .045)]


def v(*a):
    return np.array(a, dtype=float)


def unit(a):
    return a / max(1e-9, np.linalg.norm(a))


class Shape:
    """Loose geometry of a single material."""

    def __init__(self):
        self.p, self.f, self.uv = [], [], []

    def grid(self, fn, m, n, flip=False):
        base = len(self.p)
        for j in range(n + 1):
            for i in range(m + 1):
                self.p.append(np.asarray(fn(i / m, j / n), dtype=float))
                self.uv.append((i / m, j / n))
        for j in range(n):
            for i in range(m):
                a = base + i + j * (m + 1)
                q = (a, a + 1, a + m + 2, a + m + 1)
                self.f.append(q[::-1] if flip else q)
        return self

    def add(self, other, move=lambda p: p, mirror=False):
        base = len(self.p)
        self.p += [np.asarray(move(p), dtype=float) for p in other.p]
        self.uv += other.uv
        self.f += [tuple(base + i for i in (f[::-1] if mirror else f)) for f in other.f]
        return self

    def lathe(self, profile, seg=24, at=(0, 0, 0), axis='y', arc=(0, tau), radius=None):
        at = v(*at)

        def point(u, w):
            r, h = profile[round(w * (len(profile) - 1))]
            a = arc[0] + (arc[1] - arc[0]) * u
            if radius:
                r = radius(r, h, a)
            if axis == 'y':
                return at + v(r * math.cos(a), h, -r * math.sin(a))
            return at + v(r * math.cos(a), r * math.sin(a), h)
        return self.grid(point, seg, len(profile) - 1)

    def sweep(self, profile, path, out, seg, up=(0, 1, 0)):
        """Profile points are (outwards, up). The path runs left to right."""
        up = v(*up)
        return self.grid(lambda u, w: path(u) + out(u) * profile[round(w * (len(profile) - 1))][0]
                         + up * profile[round(w * (len(profile) - 1))][1], seg, len(profile) - 1)

    def tube(self, path, radius, seg=12, sides=6, closed=False):
        r = radius if callable(radius) else lambda u: radius
        pts = [path(i / seg) for i in range(seg + 1)]
        frames, ref = [], None
        for i, p in enumerate(pts):
            before = pts[i - 1] if i else (pts[-2] if closed else p)
            after = pts[i + 1] if i < seg else (pts[1] if closed else p)
            t = unit(after - before)
            if ref is None:
                ref = v(0, 1, 0) if abs(t[1]) < .9 else v(1, 0, 0)
            x = unit(ref - t * ref.dot(t))
            ref = x
            frames.append((x, np.cross(t, x)))

        def point(u, w):
            i = round(u * seg)
            x, y = frames[0 if closed and i == seg else i]
            a = tau * w
            return pts[i] + (x * math.cos(a) + y * math.sin(a)) * r(u)
        return self.grid(point, seg, sides)

    def ball(self, at, r, seg=8, rows=5, squash=(1, 1, 1)):
        at, s = v(*at), v(*squash)
        return self.grid(lambda u, w: at + s * r * v(
            math.sin(pi * w) * math.cos(tau * u), math.cos(pi * w), -math.sin(pi * w) * math.sin(tau * u)), seg, rows, True)

    def box(self, at, size, bevel=.01):
        x, y, z = (s / 2 for s in size)
        b = min(bevel, x * .9, y * .9, z * .9)
        # Four rounded walls and the two caps as a single, closed skin.
        def outline(k):
            return [(-k * x + b, -k * z), (k * x - b, -k * z), (k * x, -k * z + b), (k * x, k * z - b),
                    (k * x - b, k * z), (-k * x + b, k * z), (-k * x, k * z - b), (-k * x, -k * z + b)]
        c, base, ring = v(*at), len(self.p), outline(1)
        inner = [(px - math.copysign(b, px), pz - math.copysign(b, pz)) for px, pz in ring]
        for pts, h in ((inner, -y), (ring, -y + b), (ring, y - b), (inner, y)):
            for px, pz in pts:
                self.p.append(c + v(px, h, pz))
                self.uv.append((0, 0))
        for j in range(3):
            for i in range(8):
                k = (i + 1) % 8
                self.f.append((base + i + 8 * j, base + i + 8 * (j + 1), base + k + 8 * (j + 1), base + k + 8 * j))
        self.f.append(tuple(base + i for i in range(8)))
        self.f.append(tuple(base + 24 + i for i in reversed(range(8))))
        return self


def leaf(w, h, curl=.35, m=6, n=9, lobes=4.5, point_=0):
    """An acanthus leaf rising along +Y with a rib, cupped lobes and a rolled tip."""
    s = Shape()

    def point(a, t):
        x = a * 2 - 1
        edge = math.sin(pi * min(1, .12 + .88 * t)) ** .62 * (.74 + .26 * abs(math.sin(lobes * pi * t)))
        edge *= 1 - point_ * t ** 1.6
        turn = curl * 3.1 * max(0, t - .45) ** 1.5 * 2
        y = h * (t - .32 * turn * t)
        z = h * (.10 * math.sin(pi * t) + .34 * turn * t)
        relief = .13 * w * (1 - abs(x)) ** 1.4 - .10 * w * abs(math.sin(lobes * pi * t)) * abs(x) ** 1.5
        return v(x * w * .5 * edge, y, z + relief)
    return s.grid(point, m, n)


def scroll(r=.12, turns=1.5, thick=.022, width=.05, seg=15):
    """A flat volute in the XY plane, opening from the origin towards +X."""
    s = Shape()
    s.tube(lambda u: v(math.cos(turns * tau * u - pi) * r * (1 - .86 * u) + r,
                       math.sin(turns * tau * u) * r * (1 - .86 * u), width * .12 * u),
           lambda u: thick * (1.05 - .45 * u), seg, 5)
    s.ball((r, 0, width * .15), thick * 1.7, 6, 3)
    return s


def shell(r=.2, ribs=9, depth=.06, n=5):
    """A scallop: the crest and cartouche motif."""
    m = ribs * 2

    def point(a, t):
        ang = pi * (-.12 + 1.24 * a)
        lip = 1 + .07 * abs(math.sin(ribs * pi * a))
        q = r * (.08 + .92 * t) * lip
        return v(math.cos(ang) * q, math.sin(ang) * q,
                 depth * (math.sin(pi * (.12 + .8 * t)) + .55 * t * abs(math.sin(ribs * pi * a))))
    return Shape().grid(point, m, n, True)


def turn_y(a, at=(0, 0, 0), scale=1):
    c, s, o = math.cos(a), math.sin(a), v(*at)
    return lambda p: o + scale * v(c * p[0] + s * p[2], p[1], -s * p[0] + c * p[2])


def turn_z(a, at=(0, 0, 0), scale=1, flip=1):
    c, s, o = math.cos(a), math.sin(a), v(*at)
    return lambda p: o + scale * v(c * p[0] * flip - s * p[1], s * p[0] * flip + c * p[1], p[2])


# ------------------------------------------------------------- opera boxes
HALF = HALL_R * math.tan(HALL_HALF)


def bow(a):
    s = a * 2 - 1
    return v(HALF * s, 0, .40 * max(0, math.cos(s * pi / 2)) ** .8)


def bow_out(a):
    d = bow(min(1, a + .02)) - bow(max(0, a - .02))
    return unit(v(-d[2] * .7, 0, d[0]))


def bay():
    stone, gold, fine, cloth, light = Shape(), Shape(), Shape(), Shape(), Shape()
    stone.sweep([(-1.25, -.05), (-.02, -.05), (.03, 0), (.05, .035), (.15, .07), (.18, .12), (.10, .165), (.065, .22),
                 (.10, .30), (.135, .44), (.115, .58), (.065, .68), (.07, .73), (.15, .78), (.165, .85), (-.09, .85),
                 (-.09, .08), (-1.25, .08)], bow, bow_out, 18)
    for a, y, r in ((.182, .10, .021), (.075, .20, .014), (.075, .70, .014), (.172, .815, .024)):
        gold.tube(lambda u, a=a, y=y: bow(u) + bow_out(u) * a + v(0, y, 0), r, 14, 5)
    cloth.sweep([(.15, .85), (.155, .885), (.09, .915), (-.03, .915), (-.10, .885), (-.10, .85)], bow, bow_out, 14)
    light.tube(lambda u: bow(.03 + .94 * u) + bow_out(.03 + .94 * u) * .03 + v(0, -.012, 0), .011, 14, 5)
    # Garlands between rosettes, and a shell at the crown of the balcony.
    for x0, x1 in ((.07, .31), (.69, .93)):
        fine.tube(lambda u, x0=x0, x1=x1: bow(x0 + (x1 - x0) * u) + bow_out(x0 + (x1 - x0) * u) * .145
                  + v(0, .59 - .215 * math.sin(pi * u), 0),
                  lambda u: .014 + .021 * math.sin(pi * u) * (.8 + .2 * math.cos(u * 40)), 13, 5)
        for x in (x0, x1):
            q = bow(x) + bow_out(x) * .125 + v(0, .605, 0)
            fine.ball(q, .036, 7, 3)
            for k in range(6):
                fine.ball(q + v(.045 * math.cos(k * pi / 3), .045 * math.sin(k * pi / 3), 0), .021, 4, 2)
    crest = v(0, .34, bow(.5)[2] + .125)
    gold.add(shell(.17), lambda p: crest + p)
    for s in (-1, 1):
        fine.add(scroll(.10), turn_z(-.25 * s, crest + v(s * .14, -.02, .01), 1, s), s < 0)
        fine.add(leaf(.12, .24, .5, 4, 6), turn_z(-s * 1.95, crest + v(s * .10, -.02, .01)))
    for i in range(29):
        a = (i + .5) / 29
        fine.ball(bow(a) + bow_out(a) * .152 + v(0, .755, 0), .0175, 4, 2)
    # Elliptical arch, spandrels and keystone.
    wide, spring, rise, z = HALF - .23, 1.50, .62, -.06

    def opening(u, grow=0):
        if u < .2:
            return v(-(wide + grow), .85 + (spring - .85) * u / .2, z)
        if u > .8:
            return v(wide + grow, .85 + (spring - .85) * (1 - u) / .2, z)
        a = pi * (1 - (u - .2) / .6)
        return v((wide + grow) * math.cos(a), spring + (rise + grow) * math.sin(a), z)
    moulding = [(-.005, -.24), (0, .02), (.018, .045), (.04, .05), (.052, .03), (.07, .032), (.088, .055), (.105, .03), (.112, 0)]
    gold.grid(lambda u, w: opening(u, moulding[round(w * 8)][0]) + v(0, 0, moulding[round(w * 8)][1]), 32, 8, True)
    for s in (0, 1):
        def spandrel(u, w, s=s):
            a = pi * (.5 + .5 * u) if s else pi * .5 * u
            low = v((wide + .10) * math.cos(a), spring + (rise + .10) * math.sin(a), z)
            top = v(HALF * (-u if s else 1 - u), TIER - .05, z)
            if not s:
                top[0] = HALF * math.cos(a) ** .35 if a < pi / 2 - 1e-6 else 0
            else:
                top[0] = -HALF * abs(math.cos(a)) ** .35 if u > 1e-6 else 0
            return low + (top - low) * w
        stone.grid(spandrel, 14, 3, True)
        side = 1 - 2 * s
        stone.grid(lambda u, w: v(side * ((wide + .10) + (HALF - wide - .10) * u), .85 + (spring - .85) * w, z), 1, 3, side < 0)
        fine.add(leaf(.17, .33, .3, 4, 7), turn_z(-side * .82, (side * wide * .85, 2.0, z + .015)))
        fine.add(scroll(.075), turn_z(side * .5, (side * wide * .62, 2.23, z + .02), 1, side), side < 0)
    gold.box((0, spring + rise + .06, z + .03), (.15, .22, .13), .018)
    fine.add(leaf(.15, .25, .55, 6, 7), lambda p: v(p[0], spring + rise + .17 - p[1], z + .10 + p[2]))
    # Pleated back wall, tied side curtains and a festoon valance.
    cloth.grid(lambda u, w: v((u * 2 - 1) * (HALF + .2), .06 + 2.3 * w, -1.18 + .055 * math.sin(u * tau * 11)), 55, 1, True)
    for s in (-1, 1):
        def drape(u, w, s=s):
            tie = math.exp(-((w - .36) * 4.2) ** 2)
            inner = .30 + .62 * w ** .5 * (1 - .15 * w) if w < .36 else .30 + .40 * (1 - (w - .36) / .64) ** 1.6
            inner = 1.0 - (.72 - inner) * 1.0 if w < .36 else .42 + .56 * (1 - (w - .36) / .64) ** 1.8
            outer = 1.25
            fold = .05 * (1 - .6 * tie) * math.sin(u * tau * 4 + w)
            return v(s * wide / 1.2 * (outer + (min(inner, 1.02) - outer) * u), .09 + 2.0 * w, -.26 + fold + .06 * tie)
        cloth.grid(drape, 18, 8, s > 0)
        gold.tube(lambda u, s=s: v(s * wide / 1.2 * (.98 + .28 * u), .84 - .06 * math.sin(pi * u), -.17), .022, 5, 5)
        fine.ball((s * wide / 1.2 * .99, .76, -.17), .035, 7, 4, (1, 1.5, 1))

    def festoon(u, w):
        k = (u * 3) % 1 if u < 1 else 1
        x = (u * 2 - 1) * (wide - .04)
        top = spring + rise * math.sqrt(max(0, 1 - (x / (wide + .02)) ** 2)) - .01
        return v(x, top - w * (.13 + .17 * math.sin(pi * k)), -.13 + .05 * math.sin(pi * w) + .012 * math.sin(w * 16))
    cloth.grid(festoon, 24, 5, False)
    fine.tube(lambda u: festoon(min(.9999, u), 1) + v(0, -.008, .01), .013, 24, 5)
    return {'Marble': stone, 'Gold': gold, 'Gold*': fine, 'Velvet': cloth, 'Lamp': light}


def column():
    stone, gold, fine = Shape(), Shape(), Shape()
    stone.box((0, .40, 0), (.34, .92, .34), .025)
    flutes = 14

    def fluted(r, h, a):
        return r * (1 - .075 * max(0, math.cos(a * flutes)) ** 1.5 * (1 if 1.02 < h < 1.96 else 0))
    stone.lathe([(.150, .97), (.128, 1.0), (.122, 1.04), (.124, 1.3), (.118, 1.65), (.108, 1.94), (.108, 1.99)], 42, radius=fluted)
    gold.lathe([(.155, .86), (.172, .885), (.155, .915), (.142, .93), (.160, .95), (.150, .98), (.128, .995)], 22)
    gold.lathe([(.110, 1.975), (.124, 1.99), (.110, 2.005), (.105, 2.05), (.118, 2.17), (.155, 2.27)], 18)
    gold.box((0, 2.305, 0), (.36, .06, .36), .014)
    stone.box((0, 2.375, .0), (.40, .09, .40), .018)
    for row in range(2):
        for i in range(8):
            a = tau * (i + row * .5) / 8
            fine.add(leaf(.112, .16 + .035 * row, .62, 2, 5),
                     lambda p, a=a, row=row: turn_y(a)(p + v(0, 2.0 + .045 * row, .104 + .006 * row)))
    for i in range(4):
        fine.add(scroll(.045, 1.4, .013, .03, 9),
                 lambda p, i=i: turn_y(pi / 4 + i * pi / 2)(v(p[0] - .045, p[1] + 2.245, .19 + p[2])))
    for y in (.17, .63):
        fine.box((0, y, .172), (.22, .018, .012), .004)
    fine.add(leaf(.15, .36, .15, 6, 8), lambda p: p + v(0, .22, .172))
    return {'Marble': stone, 'Gold': gold, 'Gold*': fine}


def sconce():
    gold, light = Shape(), Shape()
    gold.add(leaf(.11, .24, .2, 4, 6), lambda p: v(p[0], p[1] - .14, p[2]))
    for x in (-1, 0, 1):
        end = v(x * .15, .10 + .05 * (x == 0), .20 + .05 * (x == 0))
        gold.tube(lambda u, end=end: v(end[0] * u ** .8, end[1] * u - .11 * math.sin(pi * u), end[2] * math.sin(u * pi / 2)), .011, 7, 4)
        gold.lathe([(.004, -.022), (.034, -.006), (.038, .006), (.012, .010)], 7, end)
        gold.lathe([(.013, .0), (.013, .075)], 6, end)
        light.lathe([(.013, .075), (.024, .10), (.021, .135), (.010, .165), (.001, .19)], 8, end)
    return {'Gold': gold, 'Lamp': light}


def cornice():
    stone, gold, fine = Shape(), Shape(), Shape()
    path, out = lambda u: v(HALF * 1.03 * (u * 2 - 1), 0, 0), lambda u: v(0, 0, 1)
    stone.sweep([(-.9, 0), (.06, 0), (.08, .06), (.08, .24), (.12, .28), (.13, .33), (.30, .37), (.33, .43), (.36, .50), (.36, .53), (-.9, .53)], path, out, 2)
    for z, y, r in ((.095, .045, .02), (.14, .30, .017), (.37, .515, .022)):
        gold.tube(lambda u, z=z, y=y: path(u) + v(0, y, z), r, 2, 8)
    for i in range(15):
        fine.box((HALF * ((i + .5) / 7.5 - 1), .345, .19), (.10, .05, .13), .008)
    for i in range(5):
        fine.add(leaf(.17, .20, .45, 4, 6), turn_z(0, (HALF * ((i + .5) / 2.5 - 1), .055, .085)))
        if i < 4:
            fine.tube(lambda u, i=i: v(HALF * ((i + .5 + u) / 2.5 - 1), .20 - .08 * math.sin(pi * u), .095), .012, 8, 5)
    gold.lathe([(.10, .53), (.13, .55), (.10, .58), (.045, .62), (.040, .66), (.09, .70), (.15, .80), (.165, .90), (.14, .96),
                (.10, .985), (.13, 1.01), (.11, 1.03), (.05, 1.05), (.02, 1.08)], 18, (HALF, 0, -.08))
    return {'Marble': stone, 'Gold': gold, 'Gold*': fine}


def pier():
    """The two giant order columns that frame the stage picture."""
    stone, gold, fine = Shape(), Shape(), Shape()
    stone.box((0, .52, 0), (.98, 1.04, .98), .05)
    stone.box((0, 1.10, 0), (.86, .14, .86), .03)
    top = 6.85

    def fluted(r, h, a):
        return r * (1 - .06 * max(0, math.cos(a * 20)) ** 1.6 * (1 if 1.5 < h < top - .1 else 0))
    stone.lathe([(.36, 1.30), (.335, 1.42), (.335, 1.54), (.338, 3.0), (.322, 4.6), (.298, 6.0), (.285, top - .08), (.285, top)], 60, radius=fluted)
    gold.lathe([(.40, 1.16), (.435, 1.20), (.40, 1.25), (.365, 1.265), (.40, 1.30), (.37, 1.345), (.342, 1.36)], 32)
    gold.lathe([(.29, top - .03), (.325, top), (.29, top + .03), (.28, top + .12), (.31, top + .45), (.42, top + .66)], 28)
    gold.box((0, top + .72, 0), (.94, .10, .94), .025)
    # A gilded vine climbs the lower drum.
    for s in (0, pi):
        gold.tube(lambda u, s=s: v(.352 * math.cos(s + u * 7), 1.42 + 1.75 * u, -.352 * math.sin(s + u * 7)), .020, 44, 6)
        for i in range(11):
            u = (i + .5) / 11
            a = s + u * 7
            fine.add(leaf(.12, .21, .35, 4, 6), lambda p, a=a, u=u, i=i: turn_y(a + pi / 2)(
                turn_z(.9 * (-1) ** i, (0, 1.42 + 1.75 * u, .345))(p)))
    gold.lathe([(.345, 3.22), (.372, 3.25), (.350, 3.28), (.350, 3.33), (.366, 3.355), (.342, 3.38)], 32)
    for row in range(2):
        for i in range(8):
            a = tau * (i + row * .5) / 8
            fine.add(leaf(.24, .42 + .10 * row, .6, 6, 9),
                     lambda p, a=a, row=row: turn_y(a)(p + v(0, top + .03 + .10 * row, .28)))
    for i in range(4):
        fine.add(scroll(.12, 1.6, .032, .07, 24),
                 lambda p, i=i: turn_y(pi / 4 + i * pi / 2)(v(p[0] - .12, p[1] + top + .60, .50 + p[2])))
    for i in range(4):
        q = turn_y(i * pi / 2)
        gold.tube(lambda u, q=q: q(v(.36 * math.cos(tau * u) , .55 + .34 * math.sin(tau * u), .492)), .017, 28, 5, True)
        fine.add(shell(.20, 11, .07), lambda p, q=q: q(p + v(0, .45, .49)))
        for s in (-1, 1):
            fine.add(leaf(.14, .28, .4, 4, 7), lambda p, q=q, s=s: q(turn_z(-s * 2.2, (s * .06, .50, .495))(p)))
    return {'Marble': stone, 'Gold': gold, 'Gold*': fine}


# --------------------------------------------------------- rosette and stairs
def rosette():
    gold, band, fine, gems = Shape(), Shape(), Shape(), Shape()
    o, R = v(*ROSETTE), ROSETTE_R
    rim = [(R - .05, -.10), (R - .05, .10), (R - .01, .16), (R + .04, .17), (R + .075, .12), (R + .09, .13), (R + .13, .19), (R + .18, .19), (R + .21, .13)]
    crown = [(R + .67, .13), (R + .70, .22), (R + .76, .29), (R + .86, .32), (R + .95, .28), (R + 1.0, .19), (R + 1.03, .22), (R + 1.09, .22), (R + 1.12, .15), (R + 1.12, -.12)]
    gold.lathe(rim, 160, o, 'z').lathe(crown, 160, o, 'z')
    band.lathe([(R + .21, .135), (R + .25, .115), (R + .44, .10), (R + .63, .115), (R + .67, .135)], 160, o, 'z')
    place = lambda a, r, z, turn=0: turn_z(a - pi / 2 + turn, o + v(r * math.cos(a), r * math.sin(a), z))
    for i in range(48):
        a = tau * i / 48
        big = i % 2 == 0
        if a > pi and math.sin(a) * (R + 1.1) + o[1] < .5:
            continue
        gold.add(leaf(.50 if big else .34, 1.02 if big else .60, .03, 6, 12, 5.5, 1), place(a, R + 1.03, .02 if big else .10))
    for i in range(24):
        a = tau * (i + .5) / 24
        if o[1] + math.sin(a) * R < .4:
            continue
        for s in (-1, 1):
            fine.add(scroll(.10, 1.5, .021, .05, 15), lambda p, a=a, s=s: place(a, R + .44, .125)(v(s * (p[0] + .045), p[1] * 1.15, p[2])), s < 0)
        fine.add(leaf(.13, .28, .2, 4, 6), place(a, R + .29, .125))
        fine.ball(place(a, R + .44, .15)(v(0, 0, 0)), .035, 7, 4)
    for i in range(12):
        a = tau * i / 12
        if o[1] + math.sin(a) * R < .4:
            continue
        q = place(a, R + .44, .13)
        gems.add(Shape().ball((0, 0, 0), .115, 14, 8, (1, 1.45, .62)), q)
        fine.tube(lambda u, q=q: q(v(.128 * math.cos(tau * u), .178 * math.sin(tau * u), .01)), .022, 22, 6, True)
        for k in range(12):
            fine.ball(q(v(.168 * math.cos(k * tau / 12), .222 * math.sin(k * tau / 12), .008)), .018, 5, 3)
    # Egg and dart around the inner lip.
    for i in range(120):
        a = tau * i / 120
        if o[1] + math.sin(a) * R > .4:
            fine.ball(place(a, R + .84, .315)(v(0, 0, 0)), .038, 6, 4, (1, 1, .8))
    top = o + v(0, R + 1.05, .20)
    gold.add(shell(.62, 13, .20, 7), lambda p: top + p)
    for s in (-1, 1):
        gold.add(scroll(.34, 1.7, .07, .16, 34), turn_z(-s * .35, top + v(s * .46, -.08, .02), 1, s), s < 0)
        gold.add(leaf(.40, 1.0, .5, 6, 10), turn_z(-s * 1.75, top + v(s * .4, 0, -.02)))
    return {'Gold': gold, 'Lapis': band, 'Gold*': fine, 'Gem': gems}


STEPS, STEP_H, STAIR_Z = 7, .135, -9.4


def stairs():
    stone, gold, fine, light = Shape(), Shape(), Shape(), Shape()

    def path(rx, y, u):
        a = pi * (-.02 + 1.04 * u)
        return v(-rx * math.cos(a), y, STAIR_Z + .62 * rx * math.sin(a))

    def out(u):
        a = pi * (-.02 + 1.04 * u)
        return unit(v(-math.cos(a) * .62, 0, math.sin(a)))
    for i in range(STEPS):
        rx, y = 7.0 - .42 * i, STEP_H * i
        last = i == STEPS - 1
        depth = -.46 if not last else -2.0
        stone.sweep([(-.03, 0), (-.03, .078), (0, .092), (.018, .110), (.014, .128), (0, STEP_H), (depth, STEP_H)],
                    lambda u, rx=rx, y=y: path(rx, y, u), out, 110)
        gold.tube(lambda u, rx=rx, y=y: path(rx, y + .085, u) + out(u) * -.006, .0125, 100, 6)
        light.tube(lambda u, rx=rx, y=y: path(rx, y + .014, u) + out(u) * -.022, .0085, 100, 4)
        count = 72 - 5 * i
        for k in range(count):
            u = .05 + .90 * (k + .5) / count
            q = path(rx, y + .047, u) + out(u) * -.03
            fine.ball(q, .022, 4, 2, (1.5, 1, .7))
    stone.grid(lambda a, t: v(-3.6 * math.cos(pi * a) * t, STEPS * STEP_H - .001, STAIR_Z + .62 * 3.6 * math.sin(pi * a) * t), 40, 2)
    # Curved balustrades. The end newels carry glass orbs.
    base = [(.014, 0), (.062, .012), (.062, .04), (.035, .06), (.030, .10), (.058, .17), (.066, .23), (.050, .30), (.026, .38), (.024, .43), (.045, .45), (.045, .48)]
    for s in (-1, 1):
        def rail(u, s=s):
            a = math.radians(24 + 27 * u)
            return v(s * 7.30 * math.cos(a), 0, STAIR_Z + .62 * 7.30 * math.sin(a))

        def rail_out(u, s=s):
            a = math.radians(24 + 27 * u)
            return unit(v(s * math.cos(a) * .62, 0, math.sin(a)))
        plinth = [(-.13, 0), (-.13, .13), (-.10, .16), (.10, .16), (.13, .13), (.13, 0)]
        stone.sweep(plinth[::-s] if s > 0 else plinth, rail, rail_out, 14)
        hand = [(-.10, .64), (-.115, .68), (-.08, .735), (0, .75), (.08, .735), (.115, .68), (.10, .64), (-.10, .64)]
        stone.sweep(hand[::-1] if s > 0 else hand, rail, rail_out, 14)
        for side in (-.118, .118):
            gold.tube(lambda u, side=side: rail(u) + rail_out(u) * side + v(0, .675, 0), .012, 14, 5)
        for i in range(9):
            q = rail((i + .75) / 9.5)
            gold.lathe([(r * 1.12, h + .16) for r, h in base], 10, q)
        for u in (0, 1):
            q = rail(u)
            stone.box(q + v(0, .42, 0), (.34, .84, .34), .025)
            stone.box(q + v(0, .87, 0), (.40, .07, .40), .018)
            gold.lathe([(.10, .905), (.125, .92), (.07, .95), (.05, .99), (.085, 1.03), (.10, 1.05)], 16, q)
            light.ball(q + v(0, 1.15, 0), .125, 14, 9)
            fine.lathe([(.128, 1.145), (.140, 1.155), (.128, 1.165)], 20, q)
            for k in range(4):
                fine.add(leaf(.16, .40, .2, 6, 8), lambda p, q=q, k=k: q + turn_y(k * pi / 2)(p + v(0, .24, .172)))
    return {'Marble': stone, 'Gold': gold, 'Gold*': fine, 'Lamp': light}


def cradle():
    """The stand under the armillary sphere: basin, dolphins of scrollwork, collar."""
    gold, fine, stone = Shape(), Shape(), Shape()
    o = v(0, STEPS * STEP_H, -7.2)
    stone.lathe([(.98, 0), (.98, .05), (.92, .07), (.55, .08)], 48, o)
    gold.lathe([(.99, .035), (1.01, .045), (.99, .06)], 48, o)
    gold.lathe([(.55, .075), (.58, .10), (.50, .115), (.30, .125), (.22, .115)], 40, o)
    for i in range(12):
        fine.add(leaf(.20, .34, .5, 4, 7), lambda p, i=i: o + turn_y(i * tau / 12)(v(p[0], .085 + p[2] * .5, .50 + p[1])))
    for s in (-1, 1):
        gold.tube(lambda u, s=s: o + v(s * (.45 + 2.62 * math.sin(u * pi / 2) ** 1.15), .10 + 3.0 * u ** 2.2 , .0),
                  lambda u: .085 * (1.1 - .45 * u), 30, 10)
        for k in range(6):
            u = .18 + k * .13
            q = o + v(s * (.45 + 2.62 * math.sin(u * pi / 2) ** 1.15), .10 + 3.0 * u ** 2.2, 0)
            fine.add(leaf(.17, .36, .6, 4, 7), turn_z(-s * (1.35 - 1.1 * u), q))
        gold.ball(o + v(s * 3.07, 3.10, 0), .13, 14, 9)
        gold.lathe([(.05, 0), (.10, .03), (.05, .06)], 14, o + v(s * 3.07, 3.2, 0))
        fine.lathe([(.12, .0), (.05, .16), (.018, .42), (.001, .50)], 12, o + v(s * 3.07, 3.24, 0))
    return {'Gold': gold, 'Gold*': fine, 'Marble': stone}


def ring(index):
    r, wide, thick = RINGS[index]
    gold, fine = Shape(), Shape()
    section = [(r - thick, -wide), (r + thick * .25, -wide), (r + thick * .9, -wide * .82), (r + thick, -wide * .70), (r + thick * .55, -wide * .60),
               (r + thick * .55, wide * .60), (r + thick, wide * .70), (r + thick * .9, wide * .82), (r + thick * .25, wide), (r - thick, wide), (r - thick, -wide)]
    gold.lathe(section, 144)
    count = (72, 48, 60, 36, 36)[index]
    for i in range(count):
        a = tau * i / count
        major = i % 6 == 0
        q = lambda p, a=a: turn_y(a + pi / 2)(p + v(0, 0, r + thick * .55))
        if major:
            fine.add(Shape().ball((0, 0, .004), wide * .42, 8, 5, (1, 1, .5)), q)
            for s in (-1, 1):
                fine.add(leaf(wide * .7, wide * 1.6, .1, 4, 5), lambda p, q=q, s=s: q(turn_z(-s * pi / 2, (s * wide * .4, 0, .004))(p)))
        else:
            fine.add(Shape().box((0, 0, .008), (.012, wide * (.85 if i % 3 == 0 else .5), .016), .003), q)
    for s in (-1, 1):
        gold.lathe([(.001, .19), (.03, .12), (.055, .095), (.03, .07), (.05, .04), (.085, 0), (.05, -.04), (.03, -.07), (.055, -.095), (.03, -.12), (.001, -.19)],
                   14, (s * r, 0, 0))
    return {'Gold': gold, 'Gold*': fine}


def crown():
    gold, fine, iron = Shape(), Shape(), Shape()
    o = v(*CROWN)
    circle = lambda r, y: lambda u: o + v(r * math.cos(tau * u), y, r * math.sin(tau * u))
    # The front chord carries lamps and lasers. Its radius is quoted in lighting.js.
    for r, y, t in ((CROWN_R, 0, .05), (CROWN_R, .36, .042), (CROWN_R + .32, .18, .042)):
        gold.tube(circle(r, y), t, 96, 8, True)
    n = 48
    for i in range(n):
        a, b = i / n, (i + 1) / n
        for p, q in ((circle(CROWN_R, 0)(a), circle(CROWN_R, .36)(b)), (circle(CROWN_R, .36)(a), circle(CROWN_R + .32, .18)(b)),
                     (circle(CROWN_R + .32, .18)(a), circle(CROWN_R, 0)(b))):
            iron.tube(lambda u, p=p, q=q: p + (q - p) * u, .014, 1, 5)
    for i in range(32):
        a = tau * i / 32
        fine.add(leaf(.22, .34, .5, 4, 7), lambda p, a=a: o + turn_y(a + pi / 2)(v(p[0], .05 + p[1], CROWN_R + .04 + p[2])))
    for r, y in ((4.25, -.16), (3.35, -.10), (2.45, -.02), (1.55, .08)):
        gold.lathe([(r - .05, y), (r - .055, y + .05), (r, y + .075), (r + .055, y + .05), (r + .05, y), (r, y - .035), (r - .05, y)], 80, o)
    for i in range(12):
        a = tau * i / 12
        gold.tube(lambda u, a=a: o + v((1.5 + 3.4 * u) * math.cos(a), .10 - .26 * math.sin(pi * u * .9) + .05 * u, (1.5 + 3.4 * u) * math.sin(a)), .024, 14, 6)
    for i in range(4):
        a = tau * (i + .5) / 4
        q = circle(CROWN_R, .36)((i + .5) / 4)
        iron.tube(lambda u, q=q: q + v(0, 7 * u, 0), .012, 1, 5)
    return {'Gold': gold, 'Gold*': fine, 'Iron': iron}


def petal():
    """Unit petal: hinge at the origin, tip along -Y. The shader opens its outline."""
    s = Shape()

    def point(a, t):
        x = a * 2 - 1
        cup = .26 * (1 - x * x) * math.sin(pi * min(1, t * 1.02))
        rib = .055 * math.exp(-(x / .09) ** 2) * (1 - t) ** .5
        vein = .020 * math.cos(((t + abs(x) * .32) * 13) * tau) * (1 - abs(x)) * math.sin(pi * t)
        return v(x, -t, cup + rib + vein)
    s.grid(point, 14, 26)
    return {'Petal': s}


def drop():
    s = Shape()
    rows = [(.001, 1.0), (.50, .56), (.62, .22), (.001, -1.0)]
    s.lathe(rows, 6)
    return {'Crystal': s}


# ------------------------------------------------------------ bake and export
def blender(name, shape):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([(p[0], -p[2], p[1]) for p in shape.p], [], shape.f)
    mesh.attributes.new('st', 'FLOAT2', 'POINT').data.foreach_set('vector', np.asarray(shape.uv, dtype='f').ravel())
    mesh.validate()
    # Weld the seams of lathes and tubes so that the light bakes across them.
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(mesh)
    if name.split('/')[0] != 'Petal':
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.dissolve_degenerate(bm, dist=1e-6, edges=bm.edges)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    mesh.polygons.foreach_set('use_smooth', [True] * len(mesh.polygons))
    mesh.set_sharp_from_angle(angle=math.radians(8 if name.startswith('Drop') else 48))
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def ghost(objs, matrix):
    copies = []
    for o in objs:
        c = bpy.data.objects.new('ghost', o.data)
        c.matrix_world = matrix
        bpy.context.scene.collection.objects.link(c)
        copies.append(c)
    return copies


def bake(objs, samples=48):
    for o in objs:
        colour = o.data.color_attributes.new('ao', 'FLOAT_COLOR', 'POINT')
        o.data.color_attributes.active_color = colour
        if not o.data.materials:
            o.data.materials.append(bpy.data.materials.get('clay') or bpy.data.materials.new('clay'))
    scene = bpy.context.scene
    scene.cycles.samples = samples
    for o in objs:
        bpy.ops.object.select_all(action='DESELECT')
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        # Leaves and mouldings are open sheets that can be seen from either side.
        # Bake both and keep the more exposed one.
        count = len(o.data.vertices) * 4
        sides = []
        for _ in range(2):
            bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
            side = np.empty(count, dtype='f')
            o.data.color_attributes['ao'].data.foreach_get('color', side)
            sides.append(side)
            o.data.flip_normals()
        o.data.color_attributes['ao'].data.foreach_set('color', np.maximum(*sides))


def packed(obj, material, hexa):
    """Match StageMesh: 3 floats, 3 snorm16 normals, 2 half floats, then u8 occlusion."""
    m = obj.data
    n = len(m.loops)
    index = np.empty(n, dtype='i')
    m.loops.foreach_get('vertex_index', index)
    pos = np.empty(len(m.vertices) * 3, dtype='f')
    m.vertices.foreach_get('co', pos)
    pos = pos.reshape(-1, 3)
    normal = np.empty(n * 3, dtype='f')
    m.corner_normals.foreach_get('vector', normal)
    normal = normal.reshape(-1, 3)
    st = np.empty(len(m.vertices) * 2, dtype='f')
    m.attributes['st'].data.foreach_get('vector', st)
    st = st.reshape(-1, 2)
    ao = np.ones(len(m.vertices) * 4, dtype='f')
    if 'ao' in m.color_attributes:
        m.color_attributes['ao'].data.foreach_get('color', ao)
    ao = ao.reshape(-1, 4)[:, 0]
    seen, verts, occ, faces = {}, [], [], []
    for corner in range(n):
        i = index[corner]
        q = np.clip(np.round(normal[corner] * 32767), -32767, 32767).astype(int)
        key = (int(i), q[0] >> 6, q[1] >> 6, q[2] >> 6)
        if key not in seen:
            seen[key] = len(verts)
            x, y, z = pos[i]
            verts.append(struct.pack('<3f3h2e', x, z, -y, q[0], q[2], -q[1], *st[i]))
            occ.append(int(round(255 * min(1, max(0, ao[i])))))
        faces.append(seen[key])
    b64 = lambda b: base64.b64encode(b).decode()
    wide = len(verts) > 65535
    data = b64(struct.pack('<%dI' % len(faces), *faces)) if wide else b64(struct.pack('<%dH' % len(faces), *faces))
    return [material, obj.name.split('/')[0], hexa, b64(b''.join(verts)), data, b64(bytes(occ))], len(verts), len(faces) // 3


COLOURS = {'Marble': PEARL, 'Gold': GOLD, 'Gold*': 0xEDBE6E, 'Velvet': VELVET, 'Lamp': LIGHT, 'Lapis': LAPIS,
           'Gem': GEM, 'Iron': 0x4B4660, 'Petal': 0xFFFFFF, 'Crystal': 0xFFFFFF}


def main():
    from mathutils import Matrix
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.world = bpy.data.worlds.new('house')
    scene.world.light_settings.distance = 1.1
    rows, report = [], []

    def finish(objs):
        for o in objs:
            material = o.name.split('/')[1]
            row, verts, tris = packed(o, material, COLOURS[material])
            rows.append(row)
            report.append((o.name, verts, tris))

    def clear():
        for o in list(bpy.data.objects):
            bpy.data.objects.remove(o)

    def make(name, parts):
        return [blender(name + '/' + material, s) for material, s in parts.items() if s.f]

    shift = lambda x, y, z: Matrix.Translation((x, -z, y))
    # A box is always seen between neighbours, above and below another tier.
    box = make('Bay', bay())
    posts = make('Column', column())
    for x in (-HALF, HALF):
        ghost(posts, shift(x, 0, 0))
    for o in posts:
        o.hide_render = True
    ghost(box, shift(0, TIER, 0))
    ghost(box, shift(0, -TIER, 0))
    bake(box)
    finish(box)
    for o in posts:
        o.hide_render = False
    ghost(box, shift(HALF, 0, 0))
    ghost(box, shift(-HALF, 0, 0))
    for o in box:
        o.hide_render = True
    for o in list(bpy.data.objects):
        if o.name.startswith('ghost') and o.data in [p.data for p in posts]:
            bpy.data.objects.remove(o)
    bake(posts)
    finish(posts)
    clear()
    for name, build in (('Sconce', sconce), ('Cornice', cornice), ('Pier', pier)):
        objs = make(name, build())
        bake(objs)
        finish(objs)
        clear()
    # Permanent scenery shares one bake, including the floor below it.
    house = make('Rosette', rosette()) + make('Stairs', stairs()) + make('Cradle', cradle()) + make('Crown', crown())
    bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, -.002))
    bake(house)
    finish(house)
    clear()
    for i in range(len(RINGS)):
        objs = make('Ring%d' % i, ring(i))
        scene.world.light_settings.distance = .18
        bake(objs, 32)
        finish(objs)
        clear()
    finish(make('Petal', petal()) + make('Drop', drop()))
    with open(OUT, 'w', newline='\n') as f:
        f.write('// Generated from Blender by tools/live-stage-celestia.py\nStageMesh.define("celestia",[')
        f.write(','.join('[%s]' % ','.join(str(x) if isinstance(x, int) else '"%s"' % x for x in row) for row in rows))
        f.write(']);\n')
    for name, verts, tris in report:
        print('%-18s %7d vertices %7d triangles' % (name, verts, tris))
    print('total', sum(r[2] for r in report), 'triangles', round(os.path.getsize(OUT) / 1e6, 2), 'MB')


main()
