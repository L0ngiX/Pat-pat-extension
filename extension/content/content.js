'use strict';

/**
 * Pat the Cat — контент-скрипт.
 *
 * Живёт в изолированном мире и рисует картинку с рукой в Shadow DOM, чтобы
 * стили страницы и расширения никак не влияли друг на друга.
 */
(() => {
  if (globalThis.__patTheCatContentLoaded) return;
  globalThis.__patTheCatContentLoaded = true;

  // ---------------------------------------------------------------------------
  // Константы
  // ---------------------------------------------------------------------------

  const CAT_NATURAL = Object.freeze({ width: 1364, height: 889 });
  const CAT_ASPECT = CAT_NATURAL.height / CAT_NATURAL.width; // высота / ширина

  const DEFAULTS = Object.freeze({
    enabled: true,
    volume: 0.1,
    pitchRange: 2,
    size: 300,
    handX: -10,
    handY: 20,
    handScale: 62,
    handAnimMs: 180,
    handFollow: 50,
    posX: 0.9776478679504814,
    posY: 0.81745099308954,
    customCat: null,
    customCatAspect: CAT_ASPECT,
    customSound: null,
    wobbleSquash: 30, // сила сжатия, % (отрицательные — движение в обратную сторону)
    wobbleStretch: 5, // сила отскока (перелёта), %
    wobbleCompressMs: 90, // длительность фазы сжатия, мс
    wobbleReleaseMs: 270, // длительность фазы разжатия/пружины, мс
    wobbleTilt: 5, // наклон-покачивание в стороны, градусы (знак — сторона первого наклона)
    wobbleRandom: 50, // случайность wobble на каждый pat, %
    hitboxPercent: 55, // сторона квадратного хитбокса в % от большей стороны картинки
    customHandFrames: null, // кадры своей гифки руки (data URL) или null
    customHandDurations: [] // относительные длительности кадров своей гифки, мс
  });

  const SIZE_MIN = 120;
  const SIZE_MAX = 520;
  const HAND_X_LIMIT = 40; // % от ширины картинки, влево/вправо
  const HAND_Y_MIN = -40; // % от ширины картинки, вверх
  const HAND_Y_MAX = 80; // % от ширины картинки, вниз
  const HAND_SCALE_MIN = 30; // размер руки, % от ширины картинки
  const HAND_SCALE_MAX = 120;
  const HAND_ANIM_MIN = 50; // длительность анимации руки «Pat», мс
  const HAND_ANIM_MAX = 5000;
  const HAND_FOLLOW_MIN = 0; // насколько рука следует за точкой при wobble, %
  const HAND_FOLLOW_MAX = 100;
  const PITCH_MIN = 0; // разброс тона, полутонов в каждую сторону
  const PITCH_MAX = 12;
  const WOBBLE_SQUASH_MIN = -50; // сила сжатия, % (в обе стороны)
  const WOBBLE_SQUASH_MAX = 80;
  const WOBBLE_STRETCH_MIN = -40; // сила отскока, %
  const WOBBLE_STRETCH_MAX = 50;
  const WOBBLE_TILT_MIN = -20; // наклон в стороны, градусы
  const WOBBLE_TILT_MAX = 20;
  const WOBBLE_RANDOM_MIN = 0; // случайность wobble, %
  const WOBBLE_RANDOM_MAX = 100;
  const WOBBLE_COMPRESS_MIN = 15; // эффективные мс с учётом случайности
  const WOBBLE_COMPRESS_MAX = 450;
  const WOBBLE_RELEASE_MIN = 40;
  const WOBBLE_RELEASE_MAX = 1500;
  const HITBOX_MIN = 20; // сторона квадратного хитбокса, % от большей стороны картинки
  const HITBOX_MAX = 200;
  const DRAG_THRESHOLD = 5; // px: меньше — клик, больше — перетаскивание

  const HAND_FRAMES = 5;
  const HAND = Object.freeze({
    baseLeft: 0.28, // left относительно ширины картинки
    baseTop: -0.31 // top относительно ширины картинки (рука заходит выше картинки)
  });

  const MAX_CUSTOM_IMAGE_LENGTH = 7_000_000;
  const CUSTOM_IMAGE_RE = /^data:image\/(png|webp|jpeg|jpg|gif|avif|bmp);base64,/i;
  const MAX_CUSTOM_SOUND_LENGTH = 30_000_000;
  const CUSTOM_SOUND_RE = /^data:audio\/[^,]*;base64,/i;
  const MAX_CUSTOM_HAND_FRAMES = 60;
  const MAX_CUSTOM_HAND_FRAME_LENGTH = 2_500_000;
  const MAX_CUSTOM_HAND_TOTAL_LENGTH = 40_000_000;
  const CUSTOM_HAND_RE = /^data:image\/(png|webp|apng|gif|jpeg|jpg);base64,/i;

  const CLIP_URLS = Array.from({ length: 6 }, (_, index) =>
    chrome.runtime.getURL(`assets/pat/pat-0${index + 1}.wav`)
  );
  const HAND_URLS = Array.from({ length: HAND_FRAMES }, (_, index) =>
    chrome.runtime.getURL(`assets/hand/hand-${index + 1}.png`)
  );
  const DEFAULT_CAT_URL = chrome.runtime.getURL('assets/cat.png');

  // ---------------------------------------------------------------------------
  // Состояние
  // ---------------------------------------------------------------------------

  const state = {
    enabled: DEFAULTS.enabled,
    volume: DEFAULTS.volume,
    pitchRange: DEFAULTS.pitchRange,
    size: DEFAULTS.size,
    handX: DEFAULTS.handX,
    handY: DEFAULTS.handY,
    handScale: DEFAULTS.handScale,
    handAnimMs: DEFAULTS.handAnimMs,
    handFollow: DEFAULTS.handFollow,
    posX: DEFAULTS.posX,
    posY: DEFAULTS.posY,
    customCat: DEFAULTS.customCat,
    customCatAspect: DEFAULTS.customCatAspect,
    customSound: DEFAULTS.customSound,
    wobbleSquash: DEFAULTS.wobbleSquash,
    wobbleStretch: DEFAULTS.wobbleStretch,
    wobbleCompressMs: DEFAULTS.wobbleCompressMs,
    wobbleReleaseMs: DEFAULTS.wobbleReleaseMs,
    wobbleTilt: DEFAULTS.wobbleTilt,
    wobbleRandom: DEFAULTS.wobbleRandom,
    hitboxPercent: DEFAULTS.hitboxPercent,
    customHandFrames: DEFAULTS.customHandFrames,
    customHandDurations: DEFAULTS.customHandDurations
  };

  let host = null;
  let wrap = null;
  let hitbox = null;
  let catImg = null;
  let handImg = null;
  let hitboxHintTimer = 0;

  let drag = null;
  let handTimer = 0;
  let handToken = 0;
  let squishTimer = 0;
  let squishToken = 0;
  let handFollowRaf = 0;

  let audioCtx = null;
  let gainNode = null;
  let rawAudioPromise = null;
  let audioBuffers = null;
  let audioBuffersPromise = null;
  let customSoundData = null;
  let customSoundBuffer = null;
  let customSoundPromise = null;
  let lastClip = -1;
  const activeSources = new Set();

  // ---------------------------------------------------------------------------
  // Вспомогательные функции
  // ---------------------------------------------------------------------------

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  const toNumber = (value, fallback) =>
    typeof value === 'number' && Number.isFinite(value) ? value : fallback;

  const normVolume = (value) => clamp(toNumber(value, DEFAULTS.volume), 0, 1);

  const normSize = (value) =>
    Math.round(clamp(toNumber(value, DEFAULTS.size), SIZE_MIN, SIZE_MAX));

  const normHandX = (value) =>
    Math.round(clamp(toNumber(value, DEFAULTS.handX), -HAND_X_LIMIT, HAND_X_LIMIT));

  const normHandY = (value) =>
    Math.round(clamp(toNumber(value, DEFAULTS.handY), HAND_Y_MIN, HAND_Y_MAX));

  const normFrac = (value, fallback) => clamp(toNumber(value, fallback), 0, 1);

  const normAspect = (value) => clamp(toNumber(value, DEFAULTS.customCatAspect), 0.1, 10);

  const normHandScale = (value) =>
    Math.round(clamp(toNumber(value, DEFAULTS.handScale), HAND_SCALE_MIN, HAND_SCALE_MAX));

  const normHandAnim = (value) =>
    Math.round(clamp(toNumber(value, DEFAULTS.handAnimMs), HAND_ANIM_MIN, HAND_ANIM_MAX) / 10) * 10;

  const normHandFollow = (value) =>
    Math.round(clamp(toNumber(value, DEFAULTS.handFollow), HAND_FOLLOW_MIN, HAND_FOLLOW_MAX));

  function normCustomHandFrames(value) {
    if (!Array.isArray(value) || value.length === 0 || value.length > MAX_CUSTOM_HAND_FRAMES) return null;
    let total = 0;
    const frames = [];
    for (const item of value) {
      if (typeof item !== 'string' || item.length > MAX_CUSTOM_HAND_FRAME_LENGTH || !CUSTOM_HAND_RE.test(item)) {
        return null;
      }
      total += item.length;
      if (total > MAX_CUSTOM_HAND_TOTAL_LENGTH) return null;
      frames.push(item);
    }
    return frames;
  }

  function normCustomHandDurations(value, count) {
    if (!count) return [];
    if (!Array.isArray(value) || value.length !== count) return null;
    const durations = [];
    for (const item of value) {
      if (typeof item !== 'number' || !Number.isFinite(item) || item <= 0) return null;
      durations.push(Math.round(clamp(item, 10, 60000)));
    }
    return durations;
  }

  const normPitch = (value) =>
    Math.round(clamp(toNumber(value, DEFAULTS.pitchRange), PITCH_MIN, PITCH_MAX));

  const normWobbleSquash = (value) =>
    Math.round(clamp(toNumber(value, DEFAULTS.wobbleSquash), WOBBLE_SQUASH_MIN, WOBBLE_SQUASH_MAX));

  const normWobbleStretch = (value) =>
    Math.round(clamp(toNumber(value, DEFAULTS.wobbleStretch), WOBBLE_STRETCH_MIN, WOBBLE_STRETCH_MAX));

  const normWobbleCompress = (value) => {
    const clamped = clamp(toNumber(value, DEFAULTS.wobbleCompressMs), 30, 300);
    return Math.round(clamped / 5) * 5;
  };

  const normWobbleRelease = (value) => {
    const clamped = clamp(toNumber(value, DEFAULTS.wobbleReleaseMs), 100, 1000);
    return Math.round(clamped / 10) * 10;
  };

  const normWobbleTilt = (value) =>
    Math.round(clamp(toNumber(value, DEFAULTS.wobbleTilt), WOBBLE_TILT_MIN, WOBBLE_TILT_MAX));

  const normWobbleRandom = (value) =>
    Math.round(clamp(toNumber(value, DEFAULTS.wobbleRandom), WOBBLE_RANDOM_MIN, WOBBLE_RANDOM_MAX) / 5) * 5;

  const normHitbox = (value) =>
    Math.round(clamp(toNumber(value, DEFAULTS.hitboxPercent), HITBOX_MIN, HITBOX_MAX) / 5) * 5;

  function normCustomImage(value) {
    if (
      typeof value === 'string' &&
      value.length <= MAX_CUSTOM_IMAGE_LENGTH &&
      CUSTOM_IMAGE_RE.test(value)
    ) {
      return value;
    }
    return null;
  }

  function normCustomSound(value) {
    if (
      typeof value === 'string' &&
      value.length <= MAX_CUSTOM_SOUND_LENGTH &&
      CUSTOM_SOUND_RE.test(value)
    ) {
      return value;
    }
    return null;
  }

  function viewportSize() {
    const root = document.documentElement;
    return {
      width: (root && root.clientWidth) || window.innerWidth || 0,
      height: (root && root.clientHeight) || window.innerHeight || 0
    };
  }

  function currentAspect() {
    // Пользовательская картинка: высота / ширина. Исходный кот — CAT_ASPECT.
    return state.customCat ? normAspect(state.customCatAspect) : CAT_ASPECT;
  }

  /**
   * Размер картинки при данном значении ползунка "Размер":
   * длинная сторона равна size, короткая — по пропорциям картинки.
   * Для исходного кота (он шире, чем выше) ширина всегда равна size.
   */
  function layoutDimensions() {
    const size = state.size;
    const aspect = currentAspect(); // height / width
    if (aspect > 1) return { width: size / aspect, height: size };
    return { width: size, height: size * aspect };
  }

  function hitboxSideFor(width, height) {
    // Сторона квадратного хитбокса (та же формула, что и в applySize).
    return Math.round(Math.max(width, height) * (normHitbox(state.hitboxPercent) / 100));
  }

  /**
   * Рамки перемещения картинки задаются хитбоксом: квадрат хитбокса не должен
   * выходить за края окна. Хитбокс центрирован на картинке, поэтому картинка
   * может выступать за край ровно настолько, насколько её хитбокс ещё влезает.
   */
  function geometry() {
    const view = viewportSize();
    const { width, height } = layoutDimensions();
    const side = hitboxSideFor(width, height);
    const dx = (width - side) / 2;
    const dy = (height - side) / 2;
    const minLeft = -dx;
    const maxLeft = view.width - dx - side;
    const minTop = -dy;
    const maxTop = view.height - dy - side;
    return { width, height, side, dx, dy, minLeft, maxLeft, minTop, maxTop };
  }

  /** Если хитбокс больше окна по оси (min > max), фиксируем его по центру оси. */
  function clampAxis(value, min, max) {
    if (min > max) return (min + max) / 2;
    return clamp(value, min, max);
  }

  // ---------------------------------------------------------------------------
  // Аудио (Web Audio API): громкость и быстрое воспроизведение без задержек
  // ---------------------------------------------------------------------------

  function preloadAudioBytes() {
    if (!rawAudioPromise) {
      rawAudioPromise = Promise.all(
        CLIP_URLS.map(async (url) => {
          try {
            const response = await fetch(url);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            return await response.arrayBuffer();
          } catch (error) {
            console.warn('[Pat the Cat] Не удалось загрузить звук:', url, error);
            return null;
          }
        })
      ).then((list) => list.filter(Boolean));
    }
    return rawAudioPromise;
  }

  function ensureAudioContext() {
    if (!audioCtx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        audioCtx = new AudioCtx({ latencyHint: 'interactive' });
      } catch (_error) {
        try {
          audioCtx = new AudioCtx();
        } catch (_error2) {
          return null;
        }
      }
      gainNode = audioCtx.createGain();
      gainNode.gain.value = state.volume;
      gainNode.connect(audioCtx.destination);
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function decodeBytes(ctx, bytes) {
    return new Promise((resolve) => {
      try {
        const task = ctx.decodeAudioData(bytes, resolve, () => resolve(null));
        if (task && typeof task.catch === 'function') task.catch(() => resolve(null));
      } catch (_error) {
        resolve(null);
      }
    });
  }

  function base64ToArrayBuffer(dataUrl) {
    const comma = dataUrl.indexOf(',');
    if (comma < 0) throw new Error('Некорректный data URL');
    const binary = atob(dataUrl.slice(comma + 1));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes.buffer;
  }

  function loadPatBuffers(ctx) {
    if (audioBuffers) return Promise.resolve(audioBuffers);
    if (audioBuffersPromise) return audioBuffersPromise;

    audioBuffersPromise = (async () => {
      const raw = await preloadAudioBytes();
      const decoded = await Promise.all(raw.map((bytes) => decodeBytes(ctx, bytes.slice(0))));
      audioBuffers = decoded.filter(Boolean);
      if (audioBuffers.length === 0) {
        console.warn('[Pat the Cat] Звуки Pat недоступны.');
      }
      return audioBuffers;
    })().catch((error) => {
      console.warn('[Pat the Cat] Ошибка декодирования звука:', error);
      audioBuffers = [];
      return audioBuffers;
    });

    return audioBuffersPromise;
  }

  async function loadAudioBuffers() {
    const ctx = audioCtx;
    if (!ctx) return [];

    const custom = state.customSound;
    if (custom) {
      if (customSoundBuffer && customSoundData === custom) return [customSoundBuffer];

      if (customSoundData !== custom || !customSoundPromise) {
        customSoundData = custom;
        customSoundBuffer = null;
        customSoundPromise = (async () => {
          try {
            const bytes = base64ToArrayBuffer(custom);
            return await decodeBytes(ctx, bytes);
          } catch (error) {
            console.warn('[Pat the Cat] Не удалось декодировать свой звук:', error);
            return null;
          }
        })();
      }

      const decoded = await customSoundPromise;
      // Пока звук декодировался, пользователь мог выбрать другой файл.
      if (state.customSound !== custom) return loadAudioBuffers();
      if (decoded) {
        customSoundBuffer = decoded;
        return [decoded];
      }
      // Свой звук не декодировался — не оставляем клик совсем без звука.
      return loadPatBuffers(ctx);
    }

    return loadPatBuffers(ctx);
  }

  function pickClipIndex(count, exclude) {
    if (count <= 1) return 0;
    if (exclude < 0 || exclude >= count) return Math.floor(Math.random() * count);
    // Равномерно выбираем из count - 1 клипов, пропуская предыдущий.
    const rolled = Math.floor(Math.random() * (count - 1));
    return rolled >= exclude ? rolled + 1 : rolled;
  }

  async function playPatSound() {
    const ctx = ensureAudioContext();
    if (!ctx || !gainNode) return;

    let buffers;
    try {
      buffers = await loadAudioBuffers();
    } catch (_error) {
      return;
    }
    if (!buffers || buffers.length === 0 || audioCtx !== ctx) return;

    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch (_error) {
        return;
      }
    }
    if (ctx.state !== 'running') return;

    const index = pickClipIndex(buffers.length, lastClip);
    lastClip = index;

    try {
      const source = ctx.createBufferSource();
      source.buffer = buffers[index];
      source.connect(gainNode);
      activeSources.add(source);
      source.onended = () => {
        activeSources.delete(source);
        try {
          source.disconnect();
        } catch (_error) {
          /* уже отключён */
        }
      };
      gainNode.gain.setValueAtTime(state.volume, ctx.currentTime);

      // Разброс тона: случайное отклонение в полутонах, не меняя длительность.
      const spread = normPitch(state.pitchRange);
      const semitones = spread > 0 ? (Math.random() * 2 - 1) * spread : 0;
      if (source.detune) {
        source.detune.value = semitones * 100;
      } else {
        source.playbackRate.value = Math.pow(2, semitones / 12);
      }

      source.start(0);
    } catch (error) {
      console.warn('[Pat the Cat] Не удалось воспроизвести звук:', error);
    }
  }

  function stopAllSounds() {
    for (const source of activeSources) {
      try {
        source.stop();
      } catch (_error) {
        /* источник уже остановлен */
      }
    }
    activeSources.clear();
  }

  function applyVolumeToAudio() {
    if (gainNode && audioCtx) {
      try {
        gainNode.gain.setTargetAtTime(state.volume, audioCtx.currentTime, 0.015);
      } catch (_error) {
        gainNode.gain.value = state.volume;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Оверлей: Shadow DOM, разметка и стили
  // ---------------------------------------------------------------------------

  const CSS = `
    :host {
      all: initial;
      position: fixed !important;
      inset: 0 !important;
      z-index: 2147483647 !important;
      display: block !important;
      pointer-events: none !important;
      contain: layout style !important;
    }

    .pat-cat {
      position: fixed;
      left: 0;
      top: 0;
      pointer-events: none;
      outline: none;
      user-select: none;
      -webkit-user-select: none;
      -webkit-tap-highlight-color: transparent;
      font-family: system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif;
    }

    .pat-hitbox {
      position: absolute;
      left: 50%;
      top: 50%;
      z-index: 2;
      width: 0;
      height: 0;
      transform: translate(-50%, -50%);
      pointer-events: auto;
      cursor: grab;
      touch-action: none;
      border-radius: 0;
      background: transparent;
      box-shadow: none;
      transition: background 180ms ease, box-shadow 180ms ease;
    }

    .pat-cat.pat-dragging .pat-hitbox {
      cursor: grabbing;
    }

    .pat-hitbox.is-visible {
      background: rgba(255, 190, 90, 0.08);
      box-shadow: inset 0 0 0 1.5px rgba(255, 190, 90, 0.95);
    }

    .pat-cat-img {
      display: block;
      width: 100%;
      height: 100%;
      max-width: none;
      max-height: none;
      margin: 0;
      padding: 0;
      border: 0;
      background: none;
      pointer-events: none;
      user-select: none;
      -webkit-user-drag: none;
      transform-origin: 50% 100%;
      filter: drop-shadow(0 10px 16px rgba(0, 0, 0, 0.32));
    }

    .pat-cat-img.pat-squish {
      will-change: transform;
    }

    .pat-cat:focus-visible .pat-cat-img {
      filter: drop-shadow(0 10px 16px rgba(0, 0, 0, 0.32)) drop-shadow(0 0 7px rgba(255, 208, 130, 0.95));
    }

    .pat-hand {
      position: absolute;
      z-index: 3;
      display: block;
      max-width: none;
      max-height: none;
      margin: 0;
      padding: 0;
      border: 0;
      background: none;
      pointer-events: none;
      user-select: none;
      -webkit-user-drag: none;
      filter: drop-shadow(0 8px 8px rgba(0, 0, 0, 0.22));
    }

    .pat-hand[hidden] {
      display: none !important;
    }

    @media (prefers-reduced-motion: reduce) {
      .pat-cat-img.pat-squish { animation: none !important; }
    }
  `;

  let sheet = null;
  let wobbleSheet = null;
  let imagesPreloaded = false;

  function baseWobbleParams() {
    const squash = clamp(state.wobbleSquash, WOBBLE_SQUASH_MIN, WOBBLE_SQUASH_MAX) / 100;
    const stretch = clamp(state.wobbleStretch, WOBBLE_STRETCH_MIN, WOBBLE_STRETCH_MAX) / 100;
    const tilt = clamp(state.wobbleTilt, WOBBLE_TILT_MIN, WOBBLE_TILT_MAX);
    const compress = Math.max(1, state.wobbleCompressMs);
    const release = Math.max(1, state.wobbleReleaseMs);
    return { squash, stretch, tilt, compress, release, total: compress + release };
  }

  /**
   * Случайность wobble: при ненулевой настройке каждый pat получает свои
   * коэффициенты (до ±50% при 100%). Наклон при этом может качнуться в любую сторону.
   */
  function randomizedWobbleParams() {
    const base = baseWobbleParams();
    const amount = clamp(normWobbleRandom(state.wobbleRandom), 0, 100) / 100;
    if (amount <= 0) return base;

    const factor = () => 1 + (Math.random() * 2 - 1) * 0.5 * amount;
    const squash = clamp(base.squash * factor(), -0.5, 0.82);
    const stretch = clamp(base.stretch * factor(), -0.42, 0.52);
    let tilt = clamp(base.tilt * factor(), -25, 25);
    if (base.tilt !== 0 && Math.random() < 0.5) tilt = -tilt;
    const compress = Math.round(clamp(base.compress * factor(), WOBBLE_COMPRESS_MIN, WOBBLE_COMPRESS_MAX));
    const release = Math.round(clamp(base.release * factor(), WOBBLE_RELEASE_MIN, WOBBLE_RELEASE_MAX));
    return { squash, stretch, tilt, compress, release, total: compress + release };
  }

  /**
   * Собирает @keyframes pat-squish под параметры wobble.
   * Картинка сжимается к нижнему краю (transform-origin: 50% 100%):
   *   0 … compress                 — сжатие (squash; отрицательное — растяжение)
   *   compress … compress+0.36*rel — отскок с перелётом (stretch) и наклоном tilt
   *   ...+0.70*rel                 — возврат в другую сторону (−0.55·tilt)
   *   100%                         — исходный размер
   */
  function buildWobbleCss(params) {
    const { squash, stretch, tilt, compress, release, total } = params || baseWobbleParams();
    const at = (ms) => clamp((ms / total) * 100, 0, 100).toFixed(2);
    const num = (value) => String(Number(value.toFixed(5)));
    const rotate = (deg) => (tilt !== 0 ? ` rotate(${Number(deg.toFixed(4))}deg)` : '');

    const frames = [
      '0% { transform: scale(1, 1); animation-timing-function: cubic-bezier(0.25, 0.1, 0.35, 1); }',
      `${at(compress)}% { transform: scale(${num(1 + 0.75 * squash)}, ${num(1 - squash)}); animation-timing-function: cubic-bezier(0.2, 0.6, 0.35, 1); }`,
      `${at(compress + release * 0.36)}% { transform: scale(${num(1 - 0.55 * stretch)}, ${num(1 + stretch)})${rotate(tilt)}; animation-timing-function: cubic-bezier(0.4, 0, 0.4, 1); }`,
      `${at(compress + release * 0.7)}% { transform: scale(${num(1 + 0.35 * stretch)}, ${num(1 - 0.3 * stretch)})${rotate(-0.55 * tilt)}; animation-timing-function: cubic-bezier(0.4, 0, 0.4, 1); }`,
      '100% { transform: scale(1, 1); }'
    ];

    return [
      `@keyframes pat-squish { ${frames.join(' ')} }`,
      `.pat-cat-img.pat-squish { animation: pat-squish ${Math.round(total)}ms linear both; will-change: transform; }`,
      '@media (prefers-reduced-motion: reduce) { .pat-cat-img.pat-squish { animation: none !important; } }'
    ].join('\n');
  }

  function updateWobbleStylesheet(params) {
    if (!wobbleSheet) return;
    wobbleSheet.replaceSync(buildWobbleCss(params));
  }

  function preloadHandImages() {
    if (imagesPreloaded) return;
    imagesPreloaded = true;
    HAND_URLS.forEach((url, index) => {
      const image = new Image();
      if (index === 0) image.fetchPriority = 'high';
      image.src = url;
    });
  }

  function preloadCustomHandImages() {
    if (!Array.isArray(state.customHandFrames) || state.customHandFrames.length === 0) return;
    if (!Array.isArray(state.customHandDurations) || state.customHandDurations.length !== state.customHandFrames.length) return;
    state.customHandFrames.forEach((url, index) => {
      const image = new Image();
      if (index === 0) image.fetchPriority = 'high';
      image.src = url;
    });
  }

  /**
   * Кадры и относительные длительности для очередного «Pat».
   * Для стандартной руки — 5 равных долей; для своей гифки — её кадры и
   * задержки, пропорционально масштабированные на общее «Время «Pat»».
   */
  function handAnimationConfig() {
    const totalMs = normHandAnim(state.handAnimMs);
    const custom = Array.isArray(state.customHandFrames) &&
      state.customHandFrames.length > 0 &&
      Array.isArray(state.customHandDurations) &&
      state.customHandDurations.length === state.customHandFrames.length;
    const frames = custom ? state.customHandFrames : HAND_URLS;
    const weights = custom ? state.customHandDurations : new Array(HAND_FRAMES).fill(1);
    const sum = weights.reduce((acc, value) => acc + value, 0) || frames.length;
    return {
      frames,
      steps: weights.map((weight) => (totalMs * weight) / sum)
    };
  }

  function ensureMounted() {
    if (host && wrap) {
      if (!host.isConnected) document.documentElement.appendChild(host);
      return;
    }

    preloadHandImages();
    preloadCustomHandImages();
    preloadAudioBytes();

    host = document.createElement('div');
    host.id = 'pat-the-cat-root';
    host.setAttribute('data-pat-extension', 'true');

    const shadow = host.attachShadow({ mode: 'open' });
    if (!sheet) {
      sheet = new CSSStyleSheet();
      sheet.replaceSync(CSS);
    }
    wobbleSheet = new CSSStyleSheet();
    shadow.adoptedStyleSheets = [sheet, wobbleSheet];
    updateWobbleStylesheet();

    wrap = document.createElement('div');
    wrap.className = 'pat-cat';
    wrap.tabIndex = 0;
    wrap.setAttribute('role', 'button');
    wrap.setAttribute('aria-label', 'Погладить кота Pat');

    // Квадратный хитбокс по центру картинки: только он принимает клики и
    // перетаскивание, остальная область пропускает события на сайт.
    hitbox = document.createElement('div');
    hitbox.className = 'pat-hitbox';
    hitbox.setAttribute('aria-hidden', 'true');

    catImg = document.createElement('img');
    catImg.className = 'pat-cat-img';
    catImg.alt = '';
    catImg.draggable = false;
    catImg.src = state.customCat || DEFAULT_CAT_URL;

    handImg = document.createElement('img');
    handImg.className = 'pat-hand';
    handImg.alt = '';
    handImg.draggable = false;
    handImg.hidden = true;

    wrap.append(hitbox, catImg, handImg);
    shadow.appendChild(wrap);
    document.documentElement.appendChild(host);

    bindEvents();
    applySize();
    applyPosition();
  }

  function unmount() {
    cancelHand();
    cancelSquish();
    stopAllSounds();
    drag = null;
    clearTimeout(hitboxHintTimer);
    hitboxHintTimer = 0;
    if (host) host.remove();
    host = null;
    wrap = null;
    hitbox = null;
    catImg = null;
    handImg = null;
    wobbleSheet = null;
  }

  function hideHitboxOutline() {
    clearTimeout(hitboxHintTimer);
    hitboxHintTimer = 0;
    if (hitbox) hitbox.classList.remove('is-visible');
  }

  function showHitboxOutline() {
    if (!hitbox) return;
    hitbox.classList.add('is-visible');
    clearTimeout(hitboxHintTimer);
    hitboxHintTimer = setTimeout(() => {
      hitboxHintTimer = 0;
      if (hitbox) hitbox.classList.remove('is-visible');
    }, 1200);
  }

  function applyCatImage() {
    if (!catImg) return;
    const src = state.customCat || DEFAULT_CAT_URL;
    if (catImg.getAttribute('src') !== src) catImg.src = src;
  }

  function handBaseMetrics() {
    const { width, height } = layoutDimensions();
    const handSize = Math.round(width * (state.handScale / 100));
    const left = Math.round(width * (HAND.baseLeft + state.handX / 100));
    const top = Math.round(width * (HAND.baseTop + state.handY / 100));
    return {
      width,
      height,
      handSize,
      left,
      top,
      // Точка привязки — центр руки в системе координат несжатой картинки.
      anchorX: left + handSize / 2,
      anchorY: top + handSize / 2
    };
  }

  function positionHandAtBase() {
    if (!handImg) return;
    const base = handBaseMetrics();
    handImg.style.left = `${base.left}px`;
    handImg.style.top = `${base.top}px`;
  }

  function applySize() {
    if (!wrap) return;
    const { width, height } = geometry();
    wrap.style.width = `${width}px`;
    wrap.style.height = `${height}px`;

    // Рука — дочерний элемент картинки: её размер и смещения считаются от
    // ширины картинки, поэтому она автоматически следует за ней при любых изменениях.
    const base = handBaseMetrics();
    handImg.style.width = `${base.handSize}px`;
    handImg.style.height = `${base.handSize}px`;
    if (!squishTimer) positionHandAtBase();

    // Квадратный хитбокс привязан к центру картинки (CSS: left/top 50% + translate).
    const hitboxSide = hitboxSideFor(width, height);
    hitbox.style.width = `${hitboxSide}px`;
    hitbox.style.height = `${hitboxSide}px`;
  }

  function applyPosition() {
    if (!wrap) return;
    const geo = geometry();
    const posX = clamp(state.posX, 0, 1);
    const posY = clamp(state.posY, 0, 1);
    // posX/posY — доли (0…1) от доступного хода хитбокса по каждой оси.
    const left = Math.round(clampAxis(geo.minLeft + posX * (geo.maxLeft - geo.minLeft), geo.minLeft, geo.maxLeft));
    const top = Math.round(clampAxis(geo.minTop + posY * (geo.maxTop - geo.minTop), geo.minTop, geo.maxTop));
    wrap.style.left = `${left}px`;
    wrap.style.top = `${top}px`;
  }

  // ---------------------------------------------------------------------------
  // Анимации: сжатие/разжатие картинки и рука (только во время поглаживания)
  // ---------------------------------------------------------------------------

  function followHandFrame() {
    handFollowRaf = 0;
    if (!handImg || !catImg) return;
    if (!catImg.classList.contains('pat-squish')) {
      positionHandAtBase();
      return;
    }

    const base = handBaseMetrics();
    const transform = getComputedStyle(catImg).transform;
    if (!transform || transform === 'none') {
      positionHandAtBase();
    } else {
      // Картинка трансформируется вокруг точки (50%, 100%) — нижний край по центру.
      // Центр руки привязан к точке картинки (anchorX, anchorY) и следует за ней
      // через ту же матрицу. Сама рука не масштабируется и не поворачивается.
      const matrix = new DOMMatrixReadOnly(transform);
      const originX = base.width / 2;
      const originY = base.height;
      const dx = base.anchorX - originX;
      const dy = base.anchorY - originY;
      const worldX = originX + matrix.a * dx + matrix.c * dy + matrix.e;
      const worldY = originY + matrix.b * dx + matrix.d * dy + matrix.f;

      // «Следование» в процентах: 0 — рука стоит на месте, 100 — полностью
      // следует за преобразованной точкой; промежуточные значения — линейно.
      const amount = normHandFollow(state.handFollow) / 100;
      if (amount <= 0) {
        positionHandAtBase();
      } else {
        const targetX = base.anchorX + (worldX - base.anchorX) * amount;
        const targetY = base.anchorY + (worldY - base.anchorY) * amount;
        const half = base.handSize / 2;
        handImg.style.left = `${(targetX - half).toFixed(2)}px`;
        handImg.style.top = `${(targetY - half).toFixed(2)}px`;
      }
    }

    handFollowRaf = requestAnimationFrame(followHandFrame);
  }

  function startHandFollow() {
    if (handFollowRaf) cancelAnimationFrame(handFollowRaf);
    handFollowRaf = requestAnimationFrame(followHandFrame);
  }

  function stopHandFollow() {
    if (handFollowRaf) {
      cancelAnimationFrame(handFollowRaf);
      handFollowRaf = 0;
    }
    positionHandAtBase();
  }

  function cancelSquish() {
    squishToken += 1;
    if (squishTimer) {
      clearTimeout(squishTimer);
      squishTimer = 0;
    }
    if (catImg) catImg.classList.remove('pat-squish');
    stopHandFollow();
  }

  function animateSquish() {
    if (!catImg) return;
    // Каждый pat может получить свои параметры, если включена случайность wobble.
    const params = randomizedWobbleParams();
    updateWobbleStylesheet(params);
    catImg.classList.remove('pat-squish');
    // Принудительный reflow, чтобы анимация перезапускалась при быстром клике.
    void catImg.offsetWidth;
    catImg.classList.add('pat-squish');
    startHandFollow();

    const token = ++squishToken;
    if (squishTimer) clearTimeout(squishTimer);
    squishTimer = setTimeout(() => {
      if (token === squishToken && catImg) {
        catImg.classList.remove('pat-squish');
        squishTimer = 0;
        stopHandFollow();
      }
    }, Math.round(params.total) + 80);
  }

  function cancelHand() {
    handToken += 1;
    if (handTimer) {
      clearTimeout(handTimer);
      handTimer = 0;
    }
    if (handImg) handImg.hidden = true;
  }

  function animateHand() {
    if (!handImg) return;
    if (handTimer) {
      clearTimeout(handTimer);
      handTimer = 0;
    }
    const token = ++handToken;

    // Кадры своей гифки идут со своими относительными задержками; у стандартной
    // руки 5 кадров делят общее «Время «Pat»» на равные шаги.
    const { frames, steps } = handAnimationConfig();

    const showFrame = (index) => {
      if (token !== handToken || !handImg) return;
      handImg.src = frames[index];
      handImg.hidden = false;
    };

    showFrame(0);
    let frame = 1;

    const tick = () => {
      if (token !== handToken) return;
      if (frame < frames.length) {
        const shown = frame;
        showFrame(shown);
        frame += 1;
        handTimer = setTimeout(tick, steps[shown]);
      } else {
        handTimer = 0;
        if (handImg) handImg.hidden = true;
      }
    };

    handTimer = setTimeout(tick, steps[0]);
  }

  // ---------------------------------------------------------------------------
  // Счётчик и само поглаживание
  // ---------------------------------------------------------------------------

  function incrementCounter() {
    try {
      const request = chrome.runtime.sendMessage({ type: 'pat:increment' });
      if (request && typeof request.catch === 'function') request.catch(() => {});
    } catch (_error) {
      /* контекст расширения мог устареть после перезагрузки расширения */
    }
  }

  function pat() {
    if (!state.enabled || !wrap) return;
    // Сначала звук: при первом клике создаётся AudioContext (это может занять
    // несколько миллисекунд), и лучше сделать это до запуска таймеров анимации.
    playPatSound();
    animateSquish();
    animateHand();
    incrementCounter();
  }

  // ---------------------------------------------------------------------------
  // Перетаскивание и клик
  // ---------------------------------------------------------------------------

  function onPointerDown(event) {
    if (!wrap || !hitbox || drag) return;
    if (event.button !== 0 || event.isPrimary === false) return;

    hideHitboxOutline();
    const rect = wrap.getBoundingClientRect();
    drag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startLeft: rect.left,
      startTop: rect.top,
      left: rect.left,
      top: rect.top,
      moved: false,
      geo: geometry()
    };

    try {
      hitbox.setPointerCapture(event.pointerId);
    } catch (_error) {
      /* синтетические события могут не поддерживать захват */
    }
    event.preventDefault();
  }

  function onPointerMove(event) {
    if (!drag || event.pointerId !== drag.pointerId) return;

    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;

    if (!drag.moved) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      drag.moved = true;
      wrap.classList.add('pat-dragging');
      cancelHand();
    }

    const left = clampAxis(drag.startLeft + dx, drag.geo.minLeft, drag.geo.maxLeft);
    const top = clampAxis(drag.startTop + dy, drag.geo.minTop, drag.geo.maxTop);
    drag.left = left;
    drag.top = top;
    wrap.style.left = `${Math.round(left)}px`;
    wrap.style.top = `${Math.round(top)}px`;
    event.preventDefault();
  }

  function finishDrag(event, cancelled) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const finished = drag;
    drag = null;

    try {
      if (hitbox) hitbox.releasePointerCapture(event.pointerId);
    } catch (_error) {
      /* захват уже снят */
    }
    wrap.classList.remove('pat-dragging');

    if (finished.moved) {
      const left = clampAxis(finished.left, finished.geo.minLeft, finished.geo.maxLeft);
      const top = clampAxis(finished.top, finished.geo.minTop, finished.geo.maxTop);
      const spanX = finished.geo.maxLeft - finished.geo.minLeft;
      const spanY = finished.geo.maxTop - finished.geo.minTop;
      state.posX = spanX > 0.5 ? clamp((left - finished.geo.minLeft) / spanX, 0, 1) : state.posX;
      state.posY = spanY > 0.5 ? clamp((top - finished.geo.minTop) / spanY, 0, 1) : state.posY;
      try {
        chrome.storage.local.set({ posX: state.posX, posY: state.posY }).catch(() => {});
      } catch (_error) {
        /* контекст расширения устарел */
      }
    } else if (!cancelled) {
      pat();
    }
  }

  function onPointerUp(event) {
    finishDrag(event, false);
  }

  function onPointerCancel(event) {
    finishDrag(event, true);
  }

  function onKeyDown(event) {
    if (event.repeat) return;
    if (event.key === 'Enter' || event.key === ' ' || event.key === 'Spacebar') {
      event.preventDefault();
      pat();
    }
  }

  function onWindowResize() {
    if (!wrap) return;
    if (drag) {
      drag = null;
      wrap.classList.remove('pat-dragging');
    }
    applyPosition();
  }

  function onWindowBlur() {
    if (!drag || !wrap) return;
    drag = null;
    wrap.classList.remove('pat-dragging');
  }

  function bindEvents() {
    // Клики и перетаскивание принимает только квадратный хитбокс; остальная
    // площадь оверлея прозрачна для событий (pointer-events: none).
    hitbox.addEventListener('pointerdown', onPointerDown);
    hitbox.addEventListener('pointermove', onPointerMove);
    hitbox.addEventListener('pointerup', onPointerUp);
    hitbox.addEventListener('pointercancel', onPointerCancel);
    hitbox.addEventListener('dragstart', (event) => event.preventDefault());
    wrap.addEventListener('keydown', onKeyDown);
    wrap.addEventListener('dragstart', (event) => event.preventDefault());
  }

  // ---------------------------------------------------------------------------
  // Реакция на настройки
  // ---------------------------------------------------------------------------

  function applyStateFromStorage() {
    if (!state.enabled) {
      unmount();
      return;
    }
    ensureMounted();
    applyCatImage();
    applySize();
    applyPosition();
    applyVolumeToAudio();
  }

  function onStorageChanged(changes, areaName) {
    if (areaName !== 'local') return;

    let enabledChanged = false;
    let layoutChanged = false; // размер, рука, хитбокс или картинка
    let hitboxChanged = false;
    let customHandChanged = false;
    let posChanged = false;
    let volumeChanged = false;

    if (Object.prototype.hasOwnProperty.call(changes, 'enabled')) {
      state.enabled = changes.enabled.newValue === undefined
        ? DEFAULTS.enabled
        : changes.enabled.newValue === true;
      enabledChanged = true;
    }
    if (Object.prototype.hasOwnProperty.call(changes, 'size')) {
      state.size = normSize(changes.size.newValue);
      layoutChanged = true;
    }
    if (Object.prototype.hasOwnProperty.call(changes, 'handX')) {
      state.handX = normHandX(changes.handX.newValue);
      layoutChanged = true;
    }
    if (Object.prototype.hasOwnProperty.call(changes, 'handY')) {
      state.handY = normHandY(changes.handY.newValue);
      layoutChanged = true;
    }
    if (Object.prototype.hasOwnProperty.call(changes, 'handScale')) {
      state.handScale = normHandScale(changes.handScale.newValue);
      layoutChanged = true;
    }
    if (Object.prototype.hasOwnProperty.call(changes, 'handAnimMs')) {
      state.handAnimMs = normHandAnim(changes.handAnimMs.newValue);
    }
    if (Object.prototype.hasOwnProperty.call(changes, 'handFollow')) {
      state.handFollow = normHandFollow(changes.handFollow.newValue);
    }
    if (Object.prototype.hasOwnProperty.call(changes, 'customHandFrames')) {
      state.customHandFrames = normCustomHandFrames(changes.customHandFrames.newValue);
      customHandChanged = true;
    }
    if (Object.prototype.hasOwnProperty.call(changes, 'customHandDurations')) {
      state.customHandDurations = Array.isArray(changes.customHandDurations.newValue)
        ? changes.customHandDurations.newValue.slice()
        : [];
      customHandChanged = true;
    }
    if (Object.prototype.hasOwnProperty.call(changes, 'hitboxPercent')) {
      state.hitboxPercent = normHitbox(changes.hitboxPercent.newValue);
      layoutChanged = true;
      hitboxChanged = true;
    }
    if (Object.prototype.hasOwnProperty.call(changes, 'pitchRange')) {
      state.pitchRange = normPitch(changes.pitchRange.newValue);
    }
    if (Object.prototype.hasOwnProperty.call(changes, 'volume')) {
      state.volume = normVolume(changes.volume.newValue);
      volumeChanged = true;
    }
    if (Object.prototype.hasOwnProperty.call(changes, 'posX')) {
      state.posX = normFrac(changes.posX.newValue, DEFAULTS.posX);
      posChanged = true;
    }
    if (Object.prototype.hasOwnProperty.call(changes, 'posY')) {
      state.posY = normFrac(changes.posY.newValue, DEFAULTS.posY);
      posChanged = true;
    }
    if (Object.prototype.hasOwnProperty.call(changes, 'customCat')) {
      state.customCat = normCustomImage(changes.customCat.newValue);
      layoutChanged = true;
    }
    if (Object.prototype.hasOwnProperty.call(changes, 'customCatAspect')) {
      state.customCatAspect = normAspect(changes.customCatAspect.newValue);
      layoutChanged = true;
    }
    if (Object.prototype.hasOwnProperty.call(changes, 'customSound')) {
      state.customSound = normCustomSound(changes.customSound.newValue);
    }
    if (Object.prototype.hasOwnProperty.call(changes, 'wobbleSquash')) {
      state.wobbleSquash = normWobbleSquash(changes.wobbleSquash.newValue);
      if (!squishTimer) updateWobbleStylesheet();
    }
    if (Object.prototype.hasOwnProperty.call(changes, 'wobbleStretch')) {
      state.wobbleStretch = normWobbleStretch(changes.wobbleStretch.newValue);
      if (!squishTimer) updateWobbleStylesheet();
    }
    if (Object.prototype.hasOwnProperty.call(changes, 'wobbleCompressMs')) {
      state.wobbleCompressMs = normWobbleCompress(changes.wobbleCompressMs.newValue);
      if (!squishTimer) updateWobbleStylesheet();
    }
    if (Object.prototype.hasOwnProperty.call(changes, 'wobbleReleaseMs')) {
      state.wobbleReleaseMs = normWobbleRelease(changes.wobbleReleaseMs.newValue);
      if (!squishTimer) updateWobbleStylesheet();
    }
    if (Object.prototype.hasOwnProperty.call(changes, 'wobbleTilt')) {
      state.wobbleTilt = normWobbleTilt(changes.wobbleTilt.newValue);
      if (!squishTimer) updateWobbleStylesheet();
    }
    if (Object.prototype.hasOwnProperty.call(changes, 'wobbleRandom')) {
      state.wobbleRandom = normWobbleRandom(changes.wobbleRandom.newValue);
    }

    if (customHandChanged) {
      if (state.customHandFrames) {
        const durations = normCustomHandDurations(state.customHandDurations, state.customHandFrames.length);
        state.customHandDurations = durations || state.customHandFrames.map(() => 100);
      } else {
        state.customHandDurations = [];
      }
    }

    if (!state.enabled) {
      unmount();
      return;
    }

    if (enabledChanged) ensureMounted();
    if (!wrap) return;

    if (customHandChanged) preloadCustomHandImages();
    if (changes.customCat !== undefined) applyCatImage();
    if (enabledChanged || layoutChanged) applySize();
    if (enabledChanged || layoutChanged || posChanged) applyPosition();
    if (hitboxChanged) showHitboxOutline();
    if (volumeChanged) applyVolumeToAudio();
  }

  async function init() {
    chrome.storage.onChanged.addListener(onStorageChanged);
    window.addEventListener('resize', onWindowResize, { passive: true });
    window.addEventListener('blur', onWindowBlur);

    try {
      const stored = await chrome.storage.local.get(Object.keys(DEFAULTS));
      state.enabled = stored.enabled === undefined ? DEFAULTS.enabled : stored.enabled === true;
      state.size = normSize(stored.size);
      state.volume = normVolume(stored.volume);
      state.pitchRange = normPitch(stored.pitchRange);
      state.handX = normHandX(stored.handX);
      state.handY = normHandY(stored.handY);
      state.handScale = normHandScale(stored.handScale);
      state.handAnimMs = normHandAnim(stored.handAnimMs);
      state.handFollow = normHandFollow(stored.handFollow);
      state.customHandFrames = normCustomHandFrames(stored.customHandFrames);
      state.customHandDurations = state.customHandFrames
        ? (normCustomHandDurations(stored.customHandDurations, state.customHandFrames.length) || state.customHandFrames.map(() => 100))
        : [];
      state.posX = normFrac(stored.posX, DEFAULTS.posX);
      state.posY = normFrac(stored.posY, DEFAULTS.posY);
      state.customCat = normCustomImage(stored.customCat);
      state.customCatAspect = normAspect(stored.customCatAspect);
      state.customSound = normCustomSound(stored.customSound);
      state.wobbleSquash = normWobbleSquash(stored.wobbleSquash);
      state.wobbleStretch = normWobbleStretch(stored.wobbleStretch);
      state.wobbleCompressMs = normWobbleCompress(stored.wobbleCompressMs);
      state.wobbleReleaseMs = normWobbleRelease(stored.wobbleReleaseMs);
      state.wobbleTilt = normWobbleTilt(stored.wobbleTilt);
      state.wobbleRandom = normWobbleRandom(stored.wobbleRandom);
      state.hitboxPercent = normHitbox(stored.hitboxPercent);
    } catch (error) {
      console.warn('[Pat the Cat] Не удалось прочитать настройки:', error);
    }

    applyStateFromStorage();
  }

  // Попап проверяет через этот пинг, жив ли контент-скрипт на вкладке.
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message && message.type === 'pat:ping') {
      sendResponse({ ok: true });
      return false;
    }
    return undefined;
  });

  init();
})();
