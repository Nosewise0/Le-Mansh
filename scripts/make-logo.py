"""Writes src/content/logo.ts: the logo as points.

Run it again only if the name, the typeface or the car line changes:

    pip install fonttools brotli
    python scripts/make-logo.py path/to/Archivo-variable.woff2 "LE MANSH"
"""

import json
import math
import sys

from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

font_path, name = sys.argv[1], sys.argv[2]

# x, y, line width. A repeated point is a sharp corner.
CAR = [
    (88, 212, 1), (72, 184, 8), (71, 160, 10), (81, 130, 8), (76, 104, 6), (76, 104, 6),
    (113, 111, 8), (153, 101, 11), (200, 82, 13), (250, 67, 14.5), (312, 62, 15.5),
    (370, 70, 14), (415, 90, 12), (466, 117, 8.5), (466, 117, 8.5), (520, 115, 9),
    (572, 122, 11.5), (620, 144, 11), (641, 168, 7), (644, 198, 1),
]
LEFT, WIDTH, BASELINE, SLANT = 116, 486, 216, math.tan(math.radians(12))


def smooth(points, steps=6):
    """Catmull-Rom through the points, split at repeated ones."""
    out, run = [], []
    runs = []
    for p in points:
        if run and run[-1] == p:
            runs.append(run)
            run = []
        run.append(p)
    runs.append(run)
    for run in runs:
        for i in range(len(run) - 1):
            p0, p1, p2, p3 = run[max(i - 1, 0)], run[i], run[i + 1], run[min(i + 2, len(run) - 1)]
            for s in range(steps):
                t = s / steps
                out.append([
                    0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t**3)
                    for a, b, c, d in zip(p0, p1, p2, p3)
                ])
    out.append(list(points[-1]))
    return out


def flatten(commands, steps=6):
    """Outline commands to closed loops of points."""
    loops, loop = [], []
    for op, args in commands:
        if op == "moveTo":
            loop = [args[0]]
        elif op == "lineTo":
            loop.append(args[0])
        elif op == "qCurveTo":
            ctrl, end = list(args[:-1]), args[-1]
            for i, c in enumerate(ctrl):
                a = loop[-1]
                b = end if i == len(ctrl) - 1 else ((c[0] + ctrl[i + 1][0]) / 2, (c[1] + ctrl[i + 1][1]) / 2)
                for s in range(1, steps + 1):
                    t = s / steps
                    loop.append(tuple((1 - t) ** 2 * a[k] + 2 * t * (1 - t) * c[k] + t * t * b[k] for k in (0, 1)))
        elif op == "closePath":
            loops.append(loop)
    return loops


font = instantiateVariableFont(TTFont(font_path), {"wdth": 125, "wght": 800})
glyphs, cmap, metrics = font.getGlyphSet(), font.getBestCmap(), font["hmtx"]
pen_x, raw = 0, []
for char in name:
    glyph = cmap[ord(char)]
    pen = DecomposingRecordingPen(glyphs)
    glyphs[glyph].draw(pen)
    raw += [[(x + pen_x, y) for x, y in loop] for loop in flatten(pen.value)]
    pen_x += metrics[glyph][0] * (0.8 if char == " " else 1)
left = min(x for loop in raw for x, _ in loop)
right = max(x for loop in raw for x, _ in loop)
scale = WIDTH / (right - left)
letters = [[[LEFT + (x - left) * scale + y * scale * SLANT, BASELINE - y * scale] for x, y in loop] for loop in raw]


def rows(items):
    return json.dumps([[round(v, 1) for v in item] for item in items], separators=(",", ":"))


with open("src/content/logo.ts", "w", encoding="utf8", newline="\n") as out:
    out.write("// Written by scripts/make-logo.py. Do not edit by hand.\n\n")
    out.write("/** x, y, width, height of the space the points live in. */\n")
    out.write("export const LOGO_BOX = [52, 46, 606, 176] as const;\n\n")
    out.write("/** The car, one line from tail to nose: x, y and the line's width there. */\n")
    out.write(f"export const CAR_LINE = {rows(smooth(CAR))} as [number, number, number][];\n\n")
    out.write("/** The name, as closed outlines. Holes are outlines too, wound the other way. */\n")
    out.write("export const NAME_OUTLINES = [\n")
    out.writelines(f"  {rows(loop)},\n" for loop in letters)
    out.write("] as [number, number][][];\n")
print(len(letters), "outlines,", sum(map(len, letters)), "points; cap height", round(716 * scale))
