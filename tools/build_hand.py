"""Извлечение и сглаживание руки из source/HPv4TRTawAE3uv-.gif.

Из каждого из 5 кадров GIF (112×112) вырезается только рука: котёнок из
примера и фон удаляются. Контуры руки заданы в tools/hand_polygons.json.

Чтобы на экране не было видно пикселей исходного маленького GIF:
  * спрайт строится сразу в 5-кратном размере (560×560);
  * маска рисуется с 2-кратным суперсэмплингом и мягко сглаживается;
  * цвета дополнительно размываются по Гауссу (σ = 2.2 px на 560 px) и
    слегка смешиваются с исходным апскейлом (15%), чтобы сохранить фактуру;
  * слева добавляется плавное растворение (15 исходных пикселей = 75 px).

Результат: extension/assets/hand/hand-1.png … hand-5.png (560×560, RGBA).

Запуск:
    python tools/build_hand.py
"""

from __future__ import annotations

import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
GIF = ROOT / "source" / "HPv4TRTawAE3uv-.gif"
POLYGONS = ROOT / "tools" / "hand_polygons.json"
OUT_DIR = ROOT / "extension" / "assets" / "hand"

SRC_SIZE = 112
OUT_SCALE = 5
OUT_SIZE = SRC_SIZE * OUT_SCALE  # 560
MASK_SUPERSAMPLE = 2
LEFT_FADE_PX = 15.0 * OUT_SCALE  # 75 px
COLOR_BLUR_SIGMA = 2.2
ORIGINAL_MIX = 0.15


def build_alpha(polygons: list[tuple[float, float]]) -> np.ndarray:
    """Сглаженная альфа-маска руки в размере OUT_SIZE×OUT_SIZE."""
    big = OUT_SIZE * MASK_SUPERSAMPLE
    scale = big / SRC_SIZE
    canvas = Image.new("L", (big, big), 0)
    draw = ImageDraw.Draw(canvas)
    for polygon in polygons:
        draw.polygon([(x * scale, y * scale) for x, y in polygon], fill=255)

    mask = np.asarray(canvas)
    # Слегка поджимаем контур (≈0.5 исходного пикселя), чтобы не захватить
    # пиксели котёнка на границе.
    kernel = max(3, int(round(1.0 * scale)) | 1)
    mask = cv2.erode(mask, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (kernel, kernel)))
    mask = cv2.resize(mask, (OUT_SIZE, OUT_SIZE), interpolation=cv2.INTER_AREA)
    alpha = mask.astype(np.float32) / 255.0
    alpha = cv2.GaussianBlur(alpha, (0, 0), 1.1)

    # Плавное растворение слева, чтобы не было видно границы кадра GIF.
    xs = np.arange(OUT_SIZE, dtype=np.float32)
    t = np.clip(xs / LEFT_FADE_PX, 0.0, 1.0)
    smooth = t * t * (3.0 - 2.0 * t)
    alpha *= smooth[None, :]
    return alpha


def smooth_colors(rgb: np.ndarray) -> np.ndarray:
    """Убирает пиксельные блоки исходного GIF, сохраняя мягкую фактуру кожи."""
    blurred = cv2.GaussianBlur(rgb, (0, 0), COLOR_BLUR_SIGMA)
    return np.clip(blurred * (1.0 - ORIGINAL_MIX) + rgb * ORIGINAL_MIX, 0.0, 1.0)


def main() -> None:
    polygons = json.loads(POLYGONS.read_text(encoding="utf-8"))
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    gif = Image.open(GIF)

    for index in range(5):
        gif.seek(index)
        frame = gif.convert("RGBA")

        # Цвета: обычный (не premultiplied) апскейл RGB до 560 px + сглаживание.
        rgb = np.asarray(
            frame.convert("RGB").resize((OUT_SIZE, OUT_SIZE), Image.Resampling.LANCZOS),
            dtype=np.float32,
        ) / 255.0
        rgb = smooth_colors(rgb)
        alpha = build_alpha(polygons[str(index)])

        rgba = np.dstack([rgb, alpha])
        image = Image.fromarray(np.clip(rgba * 255.0 + 0.5, 0, 255).astype(np.uint8), "RGBA")

        path = OUT_DIR / f"hand-{index + 1}.png"
        image.save(path, optimize=True)
        print(f"{path.name}: {image.width}x{image.height}, {path.stat().st_size} байт")


if __name__ == "__main__":
    main()
