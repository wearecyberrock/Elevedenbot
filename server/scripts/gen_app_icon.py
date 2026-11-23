"""Makes the Assimilis app icon from the owner's brand reference (AGENTS.md section 6), so it is exactly that icon:
seven smooth curling green arms on one hub, on the navy rounded square, no eye. The square is cut out of
static/brand/assimilis-brand-reference.jpg and its corners made transparent.

    python3 webui/scripts/gen_app_icon.py
writes static/brand/assimilis-app-icon-512.png, -256.png and -64.png (installers, window and tray icons).

    python3 webui/scripts/gen_app_icon.py --maskable
writes only static/assimilis-app-maskable-512.png and -192.png, the install icons Android crops to its own shape
(a circle, a squircle, a teardrop). The navy fills the whole square and every arm sits inside the middle 80%, the
"safe zone" that no launcher crops (DAOP 8.4, docs/BRANDING-AUDIT.md)."""
import sys
from pathlib import Path

from PIL import Image, ImageDraw

BRAND = Path(__file__).resolve().parent.parent / "static" / "brand"
STATIC = BRAND.parent
NAVY = (23, 27, 38)
GREEN = (61, 140, 110)          # #3d8c6e, AGENTS.md section 6
SAFE = 0.40                      # a maskable icon's safe zone: a circle of radius 40% of the width


def bounds(im):
    """The navy square in the left half of the reference."""
    px = im.load()
    w, h = im.size
    xs, ys = [], []
    for y in range(0, h, 2):
        for x in range(0, w // 2, 2):
            r, g, b = px[x, y]
            if r < 60 and g < 60 and b < 70:
                xs.append(x)
                ys.append(y)
    return min(xs), min(ys), max(xs) + 1, max(ys) + 1


def main():
    ref = Image.open(BRAND / "assimilis-brand-reference.jpg").convert("RGB")
    x0, y0, x1, y1 = bounds(ref)
    side = 512
    art = ref.crop((x0, y0, x1, y1)).resize((side, side), Image.LANCZOS).convert("RGBA")
    # Rounded-square mask, drawn 4x larger and scaled down for smooth corners (the reference's corner is ~22%).
    big = side * 4
    mask = Image.new("L", (big, big), 0)
    ImageDraw.Draw(mask).rounded_rectangle((6, 6, big - 7, big - 7), radius=int(big * 0.215), fill=255)
    mask = mask.resize((side, side), Image.LANCZOS)
    # The JPEG's off-white edge never shows: everything near the border is filled with the navy.
    clean = Image.new("RGBA", (side, side), NAVY + (255,))
    inner = Image.new("L", (side, side), 0)
    ImageDraw.Draw(inner).rounded_rectangle((10, 10, side - 11, side - 11), radius=int(side * 0.2), fill=255)
    clean.paste(art, (0, 0), inner)
    clean.putalpha(mask)
    for size in (512, 256, 64):
        out = clean if size == side else clean.resize((size, size), Image.LANCZOS)
        out.save(BRAND / f"assimilis-app-icon-{size}.png", optimize=True)
    print("app icon:", (x0, y0, x1, y1))


def maskable():
    """The reference's arms on a full navy square, scaled so the farthest tip is inside the safe zone.

    Each pixel's share of green is measured along the line from the reference's navy to its green, then redrawn in
    the exact brand colours, so the JPEG's tint and its rounded corner never show."""
    ref = Image.open(BRAND / "assimilis-brand-reference.jpg").convert("RGB")
    x0, y0, x1, y1 = bounds(ref)
    side = 1024
    art = ref.crop((x0, y0, x1, y1)).resize((side, side), Image.LANCZOS)
    px = art.load()
    ref_navy, ref_green = (18, 24, 36), (60, 138, 108)          # measured in the reference
    axis = [g - n for g, n in zip(ref_green, ref_navy)]
    norm = sum(a * a for a in axis)
    alpha = Image.new("L", (side, side), 0)
    ap = alpha.load()
    # Only inside the navy square: its rounded edge in the JPEG blends through teal into the off-white page.
    square = Image.new("L", (side, side), 0)
    inset = int(side * 0.04)
    ImageDraw.Draw(square).rounded_rectangle((inset, inset, side - 1 - inset, side - 1 - inset), radius=int(side * 0.2), fill=255)
    sq = square.load()
    far = 0.0
    for y in range(side):
        for x in range(side):
            if not sq[x, y]:
                continue
            v = [c - n for c, n in zip(px[x, y], ref_navy)]
            raw = sum(a * b for a, b in zip(v, axis)) / norm
            off = sum((a - raw * b) ** 2 for a, b in zip(v, axis)) ** 0.5     # how far from the navy-green line
            t = max(0.0, min(1.0, raw))
            if off < 28 and t > 0.08:                                         # the off-white corners are far off it
                ap[x, y] = int(t * 255)
                if t > 0.5:
                    far = max(far, ((x + 0.5 - side / 2) ** 2 + (y + 0.5 - side / 2) ** 2) ** 0.5 / side)
    scale = (SAFE - 0.02) / far                                      # 2% to spare inside the safe zone
    arms = Image.new("RGBA", (side, side), GREEN + (255,))
    arms.putalpha(alpha)
    small = int(round(side * scale))
    arms = arms.resize((small, small), Image.LANCZOS)
    out = Image.new("RGBA", (side, side), NAVY + (255,))
    out.alpha_composite(arms, ((side - small) // 2, (side - small) // 2))
    out = out.convert("RGB")
    for size in (512, 192):
        out.resize((size, size), Image.LANCZOS).save(STATIC / f"assimilis-app-maskable-{size}.png", optimize=True)
    print("maskable icon: farthest tip %.3f of the width, scaled by %.3f" % (far, scale))


if __name__ == "__main__":
    maskable() if "--maskable" in sys.argv[1:] else main()
