"""Убирает чёрный фон у логотипа Wealth Symmetry."""
from __future__ import annotations

from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "logo" / "wealth-symmetry-source.png"
DST = ROOT / "web" / "public" / "wealth-symmetry-logo.png"


def process(src: Path, dst: Path) -> None:
    img = Image.open(src).convert("RGBA")
    px = img.load()
    w, h = img.size

    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            bright = max(r, g, b)
            if bright < 28:
                px[x, y] = (0, 0, 0, 0)
            elif bright < 85:
                alpha = int(((bright - 28) / 57) * 255)
                px[x, y] = (r, g, b, min(a, alpha))
            else:
                px[x, y] = (r, g, b, 255)

    bbox = img.getbbox()
    if bbox:
        img = img.crop(bbox)

    dst.parent.mkdir(parents=True, exist_ok=True)
    img.save(dst, "PNG", optimize=True)
    print(f"Saved {dst} ({img.size[0]}x{img.size[1]})")


if __name__ == "__main__":
    import shutil
    import sys

    assets = Path(
        r"C:\Users\alexk\.cursor\projects\d-Applications-Finance\assets"
    )
    candidates = list(assets.glob("*Gemini_Generated_Image_1gikda*.png"))
    if candidates:
        SRC.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(candidates[0], SRC)
    elif len(sys.argv) > 1:
        shutil.copy2(sys.argv[1], SRC)
    elif not SRC.exists():
        raise SystemExit(f"Source not found: {SRC}")

    process(SRC, DST)
