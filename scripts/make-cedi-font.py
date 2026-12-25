"""
Draws src/fonts/cedi.ttf: a font with one sign in it, the cedi (U+20B5).

Android phones have no font with a cedi sign, and neither has JetBrains Mono, so
receipts showed an empty box in its place. The fonts from Google are not there
either when the phone is offline. This one is part of the app itself.

    python3 scripts/make-cedi-font.py
"""

import math
import struct
from pathlib import Path

UNITS = 1000
WIDTH = 600  # as wide as a digit of JetBrains Mono, so amounts stay in line
ASCENT, DESCENT = 950, -250

# The letter C: as tall as a digit, open on the right
CX, CY = 306, 365
RX, RY = 236, 376
STROKE = 84
OPEN = 44  # degrees above and below the middle
# The stroke through it
BAR, BAR_TOP, BAR_BOTTOM = 72, 846, -116


def arc(rx, ry, start, end, steps=10):
    """An arc of an ellipse as quadratic curves: (x, y, on the curve?)."""
    turn = math.radians((end - start) / steps)
    points = []
    for i in range(steps + 1):
        a = math.radians(start) + turn * i
        points.append((CX + rx * math.cos(a), CY + ry * math.sin(a), True))
        if i < steps:
            mid, out = a + turn / 2, 1 / math.cos(turn / 2)
            points.append((CX + rx * out * math.cos(mid), CY + ry * out * math.sin(mid), False))
    return points


letter = arc(RX, RY, OPEN, 360 - OPEN) + arc(RX - STROKE, RY - STROKE, 360 - OPEN, OPEN)
left, right = CX - BAR / 2, CX + BAR / 2
# Drawn the same way round as the letter, so where they cross stays filled
bar = [(right, BAR_BOTTOM, True), (right, BAR_TOP, True), (left, BAR_TOP, True), (left, BAR_BOTTOM, True)]
# An empty box, for any sign that is not here
box = [(100, 0, True), (100, 700, True), (500, 700, True), (500, 0, True)]
hole = [(150, 50, True), (450, 50, True), (450, 650, True), (150, 650, True)]


def glyph(contours):
    contours = [[(round(x), round(y), on) for x, y, on in c] for c in contours]
    points = [p for c in contours for p in c]
    xs, ys = [p[0] for p in points], [p[1] for p in points]
    ends, n = [], -1
    for c in contours:
        n += len(c)
        ends.append(n)
    data = struct.pack(">hhhhh", len(contours), min(xs), min(ys), max(xs), max(ys))
    data += b"".join(struct.pack(">H", e) for e in ends) + struct.pack(">H", 0)
    # 0x01: on the curve. 0x40 on the first point: the contours cross each other
    data += bytes((1 if on else 0) | (0x40 if i == 0 else 0) for i, (_, _, on) in enumerate(points))
    for axis in (0, 1):
        at = 0
        for p in points:
            data += struct.pack(">h", p[axis] - at)
            at = p[axis]
    return data + b"\0" * (-len(data) % 4), (min(xs), min(ys), max(xs), max(ys)), len(points), len(contours)


glyphs = [glyph([box, hole]), glyph([letter, bar])]
bounds = [g[1] for g in glyphs]
x_min, y_min = min(b[0] for b in bounds), min(b[1] for b in bounds)
x_max, y_max = max(b[2] for b in bounds), max(b[3] for b in bounds)

offsets = [0]
for g in glyphs:
    offsets.append(offsets[-1] + len(g[0]))

names = {1: "Cedi", 2: "Regular", 3: "HAID Cedi 1", 4: "Cedi", 5: "Version 1.0", 6: "Cedi-Regular"}
texts = [(i, t.encode("utf-16-be")) for i, t in sorted(names.items())]
name_table = struct.pack(">HHH", 0, len(texts), 6 + 12 * len(texts))
at = 0
for i, t in texts:
    name_table += struct.pack(">HHHHHH", 3, 1, 0x409, i, len(t), at)
    at += len(t)
name_table += b"".join(t for _, t in texts)

# One sign, and the end mark every list needs
segments = [(0x20B5, 0x20B5, (1 - 0x20B5) & 0xFFFF), (0xFFFF, 0xFFFF, 1)]
n = len(segments)
sub = struct.pack(">HHHH", n * 2, 4, 1, 0)
sub += b"".join(struct.pack(">H", s[1]) for s in segments) + struct.pack(">H", 0)
sub += b"".join(struct.pack(">H", s[0]) for s in segments)
sub += b"".join(struct.pack(">H", s[2]) for s in segments)
sub += struct.pack(">H", 0) * n
sub = struct.pack(">HHH", 4, len(sub) + 6, 0) + sub
cmap = struct.pack(">HHHHL", 0, 1, 3, 1, 12) + sub

tables = {
    b"OS/2": struct.pack(
        ">HhHHHhhhhhhhhhhh10sLLLL4sHHHhhhHHLLhhHHH",
        4, WIDTH, 400, 5, 0, 650, 600, 0, 75, 650, 600, 0, 350, 50, 300, 0,
        bytes(10), 0, 0, 0, 0, b"HAID", 0x40, 0x20B5, 0x20B5,
        ASCENT, DESCENT, 0, ASCENT, -DESCENT, 1, 0, 500, 730, 0, 0x20B5, 1,
    ),
    b"cmap": cmap,
    b"glyf": b"".join(g[0] for g in glyphs),
    b"head": struct.pack(">LLLLHHqqhhhhHHhhh", 0x10000, 0x10000, 0, 0x5F0F3CF5, 3, UNITS, 0, 0, x_min, y_min, x_max, y_max, 0, 8, 2, 1, 0),
    b"hhea": struct.pack(">LhhhHhhhhhhhhhhhH", 0x10000, ASCENT, DESCENT, 0, WIDTH, x_min, WIDTH - x_max, x_max, 1, 0, 0, 0, 0, 0, 0, 0, len(glyphs)),
    b"hmtx": b"".join(struct.pack(">Hh", WIDTH, b[0]) for b in bounds),
    b"loca": b"".join(struct.pack(">L", o) for o in offsets),
    b"maxp": struct.pack(">LHHHHHHHHHHHHHH", 0x10000, len(glyphs), max(g[2] for g in glyphs), max(g[3] for g in glyphs), 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0),
    b"name": name_table,
    b"post": struct.pack(">LLhhLLLLL", 0x30000, 0, -75, 50, 1, 0, 0, 0, 0),
}


def checksum(data):
    data += b"\0" * (-len(data) % 4)
    return sum(struct.unpack(f">{len(data) // 4}L", data)) & 0xFFFFFFFF


count = len(tables)
power = 2 ** int(math.log2(count))
head = struct.pack(">LHHHH", 0x10000, count, power * 16, int(math.log2(power)), count * 16 - power * 16)
at = 12 + 16 * count
directory, body = b"", b""
for tag, data in sorted(tables.items()):
    directory += struct.pack(">4sLLL", tag, checksum(data), at + len(body), len(data))
    body += data + b"\0" * (-len(data) % 4)
font = head + directory + body
# The sum over the whole file goes into its head
where = font.index(struct.pack(">L", 0x5F0F3CF5)) - 4
font = font[:where] + struct.pack(">L", (0xB1B0AFBA - checksum(font)) & 0xFFFFFFFF) + font[where + 4 :]

to = Path(__file__).resolve().parent.parent / "src" / "fonts" / "cedi.ttf"
to.parent.mkdir(exist_ok=True)
to.write_bytes(font)
print(f"{to.name}: {len(font)} bytes")
