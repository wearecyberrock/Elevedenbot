"""Makes the Assimilis app icon from the owner's brand reference (AGENTS.md section 6), so it is exactly that icon:
seven smooth curling green arms on one hub, on the navy rounded square, no eye. The square is cut out of
static/brand/assimilis-brand-reference.jpg and its corners made transparent.

    python3 webui/scripts/gen_app_icon.py
writes static/brand/assimilis-app-icon-512.png, -256.png and -64.png (installers, window and tray icons)."""
from pathlib import Path

from PIL import Image, ImageDraw

BRAND = Path(__file__).resolve().parent.parent / "static" / "brand"
NAVY = (23, 27, 38)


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


if __name__ == "__main__":
    main()
