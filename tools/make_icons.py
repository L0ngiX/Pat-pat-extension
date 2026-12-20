"""Генерация иконок расширения из вырезанного кота.

Запуск:
    python tools/make_icons.py
"""

from __future__ import annotations

from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
CAT = ROOT / "extension" / "assets" / "cat.png"
OUT = ROOT / "extension" / "icons"
PREVIEW = ROOT / "preview"
SIZES = (16, 32, 48, 128)
MASTER = 512


def gradient_square(size: int) -> Image.Image:
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) / (size - 1)
    t = np.clip(0.25 * xx + 0.75 * yy, 0, 1)
    c1 = np.array([255, 198, 104], dtype=np.float32)
    c2 = np.array([255, 126, 88], dtype=np.float32)
    rgb = c1[None, None, :] * (1 - t[..., None]) + c2[None, None, :] * t[..., None]

    # Мягкий блик в левом верхнем углу.
    glow = np.exp(-(((xx - 0.25) ** 2 + (yy - 0.2) ** 2) / 0.11))
    rgb = rgb + glow[..., None] * 26.0

    img = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), "RGB").convert("RGBA")
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        (0, 0, size - 1, size - 1), radius=int(size * 0.23), fill=255
    )
    img.putalpha(mask)
    return img


def build_master() -> Image.Image:
    size = MASTER
    icon = gradient_square(size)

    # Светлый круг-подложка.
    circle_r = int(size * 0.405)
    cx = cy = size // 2
    shadow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).ellipse(
        (cx - circle_r, cy - circle_r + 10, cx + circle_r, cy + circle_r + 10),
        fill=(120, 45, 20, 90),
    )
    shadow = shadow.filter(ImageFilter.GaussianBlur(13))
    icon.alpha_composite(shadow)

    circle = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    ImageDraw.Draw(circle).ellipse(
        (cx - circle_r, cy - circle_r, cx + circle_r, cy + circle_r),
        fill=(255, 243, 224, 255),
    )
    icon.alpha_composite(circle)

    # Голова кота: вырезаем область головы и шеи из cutout.
    cat = Image.open(CAT).convert("RGBA")
    crop = cat.crop((548, 0, 1122, 545)).copy()
    arr = np.array(crop).astype(np.float32)

    # Плавно растворяем нижний край, чтобы шея не обрывалась в круге.
    h, w = arr.shape[:2]
    feather = 78
    yy = np.arange(h, dtype=np.float32)
    fade = np.clip((h - 1 - yy) / feather, 0, 1)
    fade = fade * fade * (3 - 2 * fade)
    arr[..., 3] *= fade[:, None]
    crop = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA")

    target_w = int(size * 0.745)
    target_h = int(target_w * crop.height / crop.width)
    crop = crop.resize((target_w, target_h), Image.Resampling.LANCZOS)

    # Маска по кругу, чтобы ничего не вылезло за подложку.
    layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    px = cx - target_w // 2 + int(size * 0.006)
    py = cy - target_h // 2 + int(size * 0.002)
    layer.alpha_composite(crop, (px, py))
    circle_mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(circle_mask).ellipse(
        (cx - circle_r + 3, cy - circle_r + 3, cx + circle_r - 3, cy + circle_r - 3),
        fill=255,
    )
    circle_mask = circle_mask.filter(ImageFilter.GaussianBlur(1.2))
    layer.putalpha(Image.fromarray(np.minimum(np.array(layer)[..., 3], np.array(circle_mask))))

    # Тень под котом.
    cat_shadow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    cat_shadow.alpha_composite(layer)
    alpha = np.array(cat_shadow)[..., 3]
    shadow_layer = Image.new("RGBA", (size, size), (80, 40, 20, 0))
    shadow_layer.putalpha(Image.fromarray((alpha * 0.28).astype(np.uint8)))
    shadow_layer = shadow_layer.filter(ImageFilter.GaussianBlur(7))
    icon.alpha_composite(shadow_layer, (0, 6))
    icon.alpha_composite(layer)

    # Тонкая светлая окантовка поверх.
    border = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    ImageDraw.Draw(border).rounded_rectangle(
        (3, 3, size - 4, size - 4),
        radius=int(size * 0.23) - 3,
        outline=(255, 255, 255, 46),
        width=4,
    )
    icon.alpha_composite(border)
    return icon


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    PREVIEW.mkdir(parents=True, exist_ok=True)
    master = build_master()
    master.save(PREVIEW / "icon-512.png", optimize=True)
    for size in SIZES:
        resized = master.resize((size, size), Image.Resampling.LANCZOS)
        resized.save(OUT / f"icon{size}.png", optimize=True)
        print(f"icon{size}.png")


if __name__ == "__main__":
    main()
