"""Нарезка исходного mp3 на шесть отдельных звуков «pat».

Запуск:
    python tools/split_audio.py

Требуется ffmpeg в PATH. На выходе — extension/assets/pat/pat-01.wav ... pat-06.wav.
"""

from __future__ import annotations

import subprocess
import sys
import wave
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "source" / "patpat-made-with-Voicemod.mp3"
OUT_DIR = ROOT / "extension" / "assets" / "pat"

SR = 48_000
# Диапазоны, в которых заведомо лежит очередной «pat» (секунды).
RANGES = [
    (0.20, 0.39),
    (0.40, 0.60),
    (0.60, 0.79),
    (0.79, 0.99),
    (0.99, 1.19),
    (1.19, 1.45),
]
ACTIVE_THRESHOLD = 0.012  # амплитуда, ниже которой считаем тишиной
PAD_BEFORE = 0.004
PAD_AFTER = 0.006
FADE_IN = 0.004
FADE_OUT = 0.014
TARGET_PEAK = 0.90


def decode(path: Path) -> np.ndarray:
    raw = subprocess.run(
        [
            "ffmpeg", "-v", "error", "-i", str(path),
            "-f", "f32le", "-ac", "2", "-ar", str(SR), "-",
        ],
        check=True,
        capture_output=True,
    ).stdout
    return np.frombuffer(raw, dtype="<f4").reshape(-1, 2).astype(np.float32)


def smooth_envelope(mono: np.ndarray, window: int = 192) -> np.ndarray:
    """Максимум модуля в скользящем окне 4 мс."""
    pad = np.pad(np.abs(mono), (window // 2, window // 2), mode="constant")
    return np.max(np.lib.stride_tricks.sliding_window_view(pad, window), axis=1)


def trim_region(audio: np.ndarray, start: float, end: float) -> np.ndarray:
    i0, i1 = int(start * SR), int(end * SR)
    seg = audio[i0:i1]
    env = smooth_envelope(seg.mean(axis=1))
    active = np.flatnonzero(env > ACTIVE_THRESHOLD)
    if active.size == 0:
        raise RuntimeError(f"В диапазоне {start:.2f}–{end:.2f} с не найден звук")
    a = max(0, active[0] - int(PAD_BEFORE * SR))
    b = min(len(seg), active[-1] + int(PAD_AFTER * SR))
    seg = seg[a:b].copy()

    # Плавные края, чтобы не было щелчков.
    n_in, n_out = int(FADE_IN * SR), int(FADE_OUT * SR)
    seg[:n_in] *= np.linspace(0.0, 1.0, n_in, dtype=np.float32)[:, None] ** 2
    seg[-n_out:] *= np.linspace(1.0, 0.0, n_out, dtype=np.float32)[:, None] ** 2

    peak = float(np.max(np.abs(seg)))
    if peak > 0:
        seg *= TARGET_PEAK / peak
    return np.clip(seg, -1.0, 1.0)


def write_wav(path: Path, audio: np.ndarray) -> None:
    pcm = (audio * 32767.0).round().astype("<i2")
    with wave.open(str(path), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


def main() -> int:
    if not SOURCE.exists():
        print(f"Не найден исходник: {SOURCE}", file=sys.stderr)
        return 1
    audio = decode(SOURCE)
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    for idx, (start, end) in enumerate(RANGES, 1):
        clip = trim_region(audio, start, end)
        path = OUT_DIR / f"pat-{idx:02d}.wav"
        write_wav(path, clip)
        peak = 20 * np.log10(float(np.max(np.abs(clip))))
        rms = 20 * np.log10(float(np.sqrt(np.mean(clip ** 2))))
        print(f"{path.name}: {len(clip) / SR:.3f} с, peak {peak:.1f} dBFS, rms {rms:.1f} dBFS")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
