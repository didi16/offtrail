"""Generate public/topo.svg: contour lines of a made-up terrain, used as a background texture.

Run with: pixi run python -I scripts/make_topo.py
"""

import math
import random
from pathlib import Path

W, H = 1600, 1000
STEP = 8  # grid resolution in px
LEVELS = 26
random.seed(7)

# Terrain = sum of a few smooth hills and ridges.
hills = [
    (random.uniform(0, W), random.uniform(0, H), random.uniform(180, 420), random.uniform(0.6, 1.0))
    for _ in range(9)
]
waves = [(random.uniform(0.002, 0.006), random.uniform(0.002, 0.006), random.uniform(0, 6.28)) for _ in range(3)]


def height(x: float, y: float) -> float:
    h = sum(a * math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (2 * s * s)) for cx, cy, s, a in hills)
    h += sum(0.08 * math.sin(x * fx + y * fy + p) for fx, fy, p in waves)
    return h


nx, ny = W // STEP + 1, H // STEP + 1
grid = [[height(i * STEP, j * STEP) for i in range(nx)] for j in range(ny)]
lo = min(map(min, grid))
hi = max(map(max, grid))


def interp(p1, p2, v1, v2, level):
    t = (level - v1) / (v2 - v1) if v2 != v1 else 0.5
    return (p1[0] + t * (p2[0] - p1[0]), p1[1] + t * (p2[1] - p1[1]))


def contour_segments(level):
    """Marching squares: line segments where the terrain crosses `level`."""
    segs = []
    for j in range(ny - 1):
        for i in range(nx - 1):
            corners = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
            vals = [grid[b][a] for a, b in corners]
            pts = [(a * STEP, b * STEP) for a, b in corners]
            cross = []
            for k in range(4):
                v1, v2 = vals[k], vals[(k + 1) % 4]
                if (v1 < level) != (v2 < level):
                    cross.append(interp(pts[k], pts[(k + 1) % 4], v1, v2, level))
            if len(cross) == 2:
                segs.append(cross)
            elif len(cross) == 4:
                segs += [cross[:2], cross[2:]]
    return segs


def join(segs):
    """Chain segments into polylines so the SVG stays small."""
    key = lambda p: (round(p[0], 1), round(p[1], 1))
    ends = {}
    for idx, (a, b) in enumerate(segs):
        ends.setdefault(key(a), []).append(idx)
        ends.setdefault(key(b), []).append(idx)
    used, lines = set(), []
    for idx in range(len(segs)):
        if idx in used:
            continue
        used.add(idx)
        line = list(segs[idx])
        for forward in (True, False):
            while True:
                tip = key(line[-1] if forward else line[0])
                nxt = next((n for n in ends.get(tip, []) if n not in used), None)
                if nxt is None:
                    break
                used.add(nxt)
                a, b = segs[nxt]
                p = b if key(a) == tip else a
                line.append(p) if forward else line.insert(0, p)
        lines.append(line)
    return lines


paths = []
for n in range(1, LEVELS):
    level = lo + (hi - lo) * n / LEVELS
    width = 1.6 if n % 5 == 0 else 0.8  # every 5th line is an index contour, as on real maps
    for line in join(contour_segments(level)):
        if len(line) < 4:
            continue
        d = "M" + "L".join(f"{x:.0f},{y:.0f}" for x, y in line)
        paths.append(f'<path d="{d}" stroke-width="{width}"/>')

svg = (
    f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" preserveAspectRatio="xMidYMid slice">'
    f'<g fill="none" stroke="#fff" stroke-linejoin="round">{"".join(paths)}</g></svg>'
)
out = Path(__file__).resolve().parent.parent / "public" / "topo.svg"
out.write_text(svg)
print(f"{out}: {len(paths)} paths, {len(svg) // 1024} KiB")
