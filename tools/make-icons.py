#!/usr/bin/env python3
"""Render the RizzCut PNG app icons from the same geometry as the SVG mark."""

from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "assets" / "brand" / "icons"
SS = 4  # supersample factor


def lerp(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


def rounded(size, radius, fill, scale=1.0):
    img = Image.new("RGBA", (size * SS, size * SS), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle(
        [0, 0, size * SS - 1, size * SS - 1],
        radius=radius * SS * scale,
        fill=fill,
    )
    return img, d


def mark(size, with_ring=True, bg="#0B0B0E"):
    s = size * SS
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, s - 1, s - 1], radius=s * 0.234, fill=bg)
    if with_ring:
        d.rounded_rectangle(
            [s * 0.018, s * 0.018, s - s * 0.018, s - s * 0.018],
            radius=s * 0.22,
            outline=(255, 214, 10, 66),
            width=max(1, round(s * 0.02)),
        )

    # Gradient play triangle, drawn line by line so it matches the SVG's warm sweep.
    x0, y0, x1, y1 = 0.41, 0.284, 0.766, 0.5
    tri = [(s * 0.409, s * 0.284), (s * 0.766, s * 0.5), (s * 0.409, s * 0.716)]
    mask = Image.new("L", (s, s), 0)
    ImageDraw.Draw(mask).polygon(tri, fill=255)
    grad = Image.new("RGB", (s, s))
    gd = ImageDraw.Draw(grad)
    top, bottom = (255, 231, 102), (255, 183, 3)
    for y in range(s):
        gd.line([(0, y), (s, y)], fill=lerp(top, bottom, y / (s - 1)))
    img.paste(grad, (0, 0), mask)

    # The cut: a black slice through the triangle, with a violet spark at the exit.
    cut_w = max(2, round(s * 0.072))
    d.line(
        [(s * 0.278, s * 0.803), (s * 0.713, s * 0.202)],
        fill=bg,
        width=cut_w,
        joint="curve",
    )
    for x, y in [(s * 0.278, s * 0.803), (s * 0.713, s * 0.202)]:
        d.ellipse(
            [x - cut_w / 2, y - cut_w / 2, x + cut_w / 2, y + cut_w / 2], fill=bg
        )
    r = s * 0.041
    cx, cy = s * 0.759, s * 0.284
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(167, 139, 250, 255))

    return img.resize((size, size), Image.LANCZOS)


def maskable(size):
    """Full-bleed background, mark inside the 80% safe circle."""
    s = size * SS
    img = Image.new("RGBA", (s, s), (11, 11, 14, 255))
    inner = mark(int(size * 0.72))
    pad = int(size * 0.14)
    img.paste(inner.resize((int(size * 0.72), int(size * 0.72)), Image.LANCZOS), (pad, pad), inner)
    return img.resize((size, size), Image.LANCZOS)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    mark(192).save(OUT / "icon-192.png")
    mark(512).save(OUT / "icon-512.png")
    mark(180).save(OUT / "apple-touch-icon.png")
    mark(32).save(OUT / "favicon-32.png")
    maskable(512).save(OUT / "maskable-512.png")
    print("wrote", len(list(OUT.iterdir())), "icons to", OUT)


if __name__ == "__main__":
    main()
