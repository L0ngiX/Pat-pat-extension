"""Вырезание кота из source/cat.png.

Что делает скрипт:
  1. Получает маску кота моделью BiRefNet-General через rembg (или берёт готовую
     маску, если передан --mask).
  2. Убирает мелкие несвязанные фрагменты фона и полупрозрачный шум.
  3. Аккуратно скругляет левый край: в исходном фото туловище обрезано границей
     кадра, поэтому недостающая часть «дорисовывается» зеркальным эллиптическим
     продолжением шерсти (чтобы кот не выглядел обрубленным на странице).
  4. Обрезает прозрачные поля и сохраняет extension/assets/cat.png (RGBA).

Запуск (нужны rembg, onnxruntime, opencv-python-headless, numpy, Pillow):
    python tools/build_cat.py
    python tools/build_cat.py --mask path/to/mask.png
"""

from __future__ import annotations

import argparse
import os
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "source" / "cat.png"
OUT = ROOT / "extension" / "assets" / "cat.png"

CAP_DEPTH = 84  # на сколько пикселей продолжаем туловище влево
CROP_PADDING = 10


def make_mask(image: Image.Image) -> Image.Image:
    from rembg import new_session, remove

    session = new_session("birefnet-general", providers=["CPUExecutionProvider"])
    return remove(image, session=session, only_mask=True, post_process_mask=False)


def build_cutout(image: Image.Image, mask: Image.Image) -> Image.Image:
    rgb = np.asarray(image.convert("RGB"), dtype=np.float32) / 255.0
    alpha = np.asarray(mask.convert("L"), dtype=np.float32) / 255.0
    height, width = alpha.shape

    # Оставляем только основную связную область (самого кота) и мягкие края возле неё.
    count, labels, stats, _ = cv2.connectedComponentsWithStats((alpha > 0.1).astype(np.uint8), 8)
    main = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
    keep = labels == main
    near_main = cv2.dilate(keep.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    alpha = np.where(near_main, alpha, 0.0)
    alpha[alpha < 0.012] = 0.0

    # Левое «плечо»: эллиптический зеркальный колпачок из шерсти.
    cap = CAP_DEPTH
    out_w = width + cap
    out_alpha = np.zeros((height, out_w), dtype=np.float32)
    out_rgb = np.zeros((height, out_w, 3), dtype=np.float32)
    out_alpha[:, cap:] = alpha
    out_rgb[:, cap:] = rgb

    seam = np.where(alpha[:, 0] > 0.5)[0]
    center_y = float(seam.min() + seam.max()) / 2.0
    ys = np.arange(height, dtype=np.float32)

    for distance in range(1, cap + 1):
        t = distance / cap
        scale = float(np.sqrt(max(0.0, 1.0 - t * t)))
        if scale < 0.035:
            continue

        src_x = min(width - 1.0, distance * 0.85)
        x0 = int(np.floor(src_x))
        x1 = min(width - 1, x0 + 1)
        fx = src_x - x0
        col_a = alpha[:, x0] * (1 - fx) + alpha[:, x1] * fx
        col_rgb = rgb[:, x0] * (1 - fx) + rgb[:, x1] * fx

        src_y = center_y + (ys - center_y) / scale
        valid = (src_y >= 0) & (src_y <= height - 1)
        src_y = np.clip(src_y, 0, height - 1)
        y0 = np.floor(src_y).astype(int)
        y1 = np.minimum(y0 + 1, height - 1)
        fy = (src_y - y0)[:, None]

        sampled_a = col_a[y0] * (1 - fy[:, 0]) + col_a[y1] * fy[:, 0]
        sampled_rgb = col_rgb[y0] * (1 - fy) + col_rgb[y1] * fy

        # Легкое затемнение к закруглённому краю, чтобы шерсть не выглядела плоской.
        shrink = 1.0 - 0.10 * (t * t)
        sampled_a = sampled_a * shrink * valid

        out_alpha[:, cap - distance] = sampled_a
        out_rgb[:, cap - distance] = sampled_rgb

    out_rgb[out_alpha <= 0.001] = 0.0
    rgba = np.dstack([np.clip(out_rgb, 0, 1), np.clip(out_alpha, 0, 1)])
    rgba8 = np.clip(rgba * 255.0 + 0.5, 0, 255).astype(np.uint8)
    cutout = Image.fromarray(rgba8, "RGBA")

    # Обрезаем прозрачные поля.
    bbox = cutout.getchannel("A").point(lambda v: 255 if v > 4 else 0).getbbox()
    left, top, right, bottom = bbox
    box = (
        max(0, left - CROP_PADDING),
        max(0, top - CROP_PADDING),
        cutout.width,
        min(cutout.height, bottom + CROP_PADDING),
    )
    return cutout.crop(box)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--mask", type=Path, help="Готовая маска (L PNG). Если не указана, используется rembg.")
    args = parser.parse_args()

    image = Image.open(SOURCE).convert("RGB")
    if args.mask:
        mask = Image.open(args.mask).convert("L")
    else:
        os.environ.setdefault("U2NET_HOME", str(Path.home() / ".u2net"))
        mask = make_mask(image)

    cutout = build_cutout(image, mask)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    cutout.save(OUT, optimize=True)
    print(f"{OUT}: {cutout.width}x{cutout.height}, {OUT.stat().st_size} байт")


if __name__ == "__main__":
    main()
