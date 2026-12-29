'use strict';

const DEFAULT_CAT_ASPECT = 889 / 1364; // высота / ширина исходного кота

const DEFAULTS = Object.freeze({
  enabled: true,
  volume: 0.1,
  pitchRange: 2,
  size: 300,
  clicks: 0,
  posX: 0.9776478679504814,
  posY: 0.81745099308954,
  handX: -10,
  handY: 20,
  handScale: 62,
  handAnimMs: 180,
  handFollow: 50,
  customHandFrames: null,
  customHandDurations: [],
  customHandName: '',
  customCat: null,
  customCatAspect: DEFAULT_CAT_ASPECT,
  customSound: null,
  customSoundName: '',
  wobbleSquash: 30,
  wobbleStretch: 5,
  wobbleCompressMs: 90,
  wobbleReleaseMs: 270,
  wobbleTilt: 5,
  wobbleRandom: 50,
  hitboxPercent: 55
});

const SIZE_MIN = 120;
const SIZE_MAX = 520;
const HAND_X_MIN = -40;
const HAND_X_MAX = 40;
const HAND_Y_MIN = -40;
const HAND_Y_MAX = 80;
const HAND_SCALE_MIN = 30;
const HAND_SCALE_MAX = 120;
const HAND_ANIM_MIN = 50;
const HAND_ANIM_MAX = 5000;
const HAND_FOLLOW_MIN = 0;
const HAND_FOLLOW_MAX = 100;
const HAND_GIF_MAX_BYTES = 15 * 1024 * 1024;
const HAND_GIF_MAX_FRAMES = 60;
const HAND_FRAME_MAX_SIDE = 480;
const MAX_CUSTOM_HAND_TOTAL_LENGTH = 40_000_000;
const ALLOWED_HAND_TYPES = new Set(['image/gif', 'image/png', 'image/webp', 'image/apng']);
const HAND_MIME_BY_EXT = Object.freeze({ gif: 'image/gif', png: 'image/png', webp: 'image/webp', apng: 'image/apng' });
const CUSTOM_HAND_FRAME_RE = /^data:image\/(png|webp|apng|gif|jpeg|jpg);base64,/i;
const PITCH_MIN = 0;
const PITCH_MAX = 12;
const WOBBLE_SQUASH_MIN = -50;
const WOBBLE_SQUASH_MAX = 80;
const WOBBLE_STRETCH_MIN = -40;
const WOBBLE_STRETCH_MAX = 50;
const WOBBLE_TILT_MIN = -20;
const WOBBLE_TILT_MAX = 20;
const WOBBLE_RANDOM_MIN = 0;
const WOBBLE_RANDOM_MAX = 100;
const WOBBLE_COMPRESS_MIN = 30;
const WOBBLE_COMPRESS_MAX = 300;
const WOBBLE_RELEASE_MIN = 100;
const WOBBLE_RELEASE_MAX = 1000;
const HITBOX_MIN = 20;
const HITBOX_MAX = 200;
const MAX_IMAGE_FILE_BYTES = 15 * 1024 * 1024;
const MAX_IMAGE_SIDE = 1200;
const MAX_DATA_URL_LENGTH = 6_500_000;
const MAX_SOUND_FILE_BYTES = 15 * 1024 * 1024;
const MAX_SOUND_DATA_URL_LENGTH = 22_000_000;
const ALLOWED_IMAGE_TYPES = new Set([
  'image/png',
  'image/webp',
  'image/jpeg',
  'image/jpg',
  'image/gif',
  'image/avif',
  'image/bmp'
]);
const CUSTOM_IMAGE_RE = /^data:image\/(png|webp|jpeg|jpg|gif|avif|bmp);base64,/i;
const CUSTOM_SOUND_RE = /^data:audio\/[^,]*;base64,/i;
const ALLOWED_SOUND_TYPES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/vnd.wave',
  'audio/ogg',
  'audio/mp4',
  'audio/x-m4a',
  'audio/m4a',
  'audio/aac',
  'audio/x-aac',
  'audio/flac',
  'audio/x-flac',
  'audio/opus',
  'audio/webm'
]);
const SOUND_EXTENSIONS = /\.(mp3|wav|ogg|oga|m4a|aac|flac|opus|webm)$/i;
const SOUND_MIME_BY_EXT = Object.freeze({
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  flac: 'audio/flac',
  opus: 'audio/ogg',
  webm: 'audio/webm'
});
const NOTICE_SOUND_FORMAT =
  'Формат не поддерживается. Выберите MP3, WAV, OGG, M4A, AAC, FLAC, OPUS или WebM.';

const NOTICE_RESTRICTED =
  'На этой странице кот не может появиться. Он доступен на обычных сайтах; для file:// включите «Доступ к файлам URL» в настройках расширения.';

const $ = (id) => document.getElementById(id);

const toggleButton = $('toggle');
const statusText = $('statusText');
const noticeEl = $('notice');
const clicksValue = $('clicksValue');
const volumeInput = $('volume');
const volumeValue = $('volumeValue');
const pitchInput = $('pitch');
const pitchValue = $('pitchValue');
const sizeInput = $('size');
const sizeValue = $('sizeValue');
const hitboxPercentInput = $('hitboxPercent');
const hitboxPercentValue = $('hitboxPercentValue');
const handXInput = $('handX');
const handYInput = $('handY');
const handSizeInput = $('handSize');
const handXValue = $('handXValue');
const handYValue = $('handYValue');
const handSizeValue = $('handSizeValue');
const resetHandButton = $('resetHand');
const catFileInput = $('catFile');
const catFileLabel = $('catFileLabel');
const catThumbImg = $('catThumb');
const catImageName = $('catImageName');
const resetCatImageButton = $('resetCatImage');
const soundFileInput = $('soundFile');
const soundFileLabel = $('soundFileLabel');
const soundNameEl = $('soundName');
const resetSoundButton = $('resetSound');
const resetButton = $('resetPosition');
const tabCatButton = $('tabCat');
const tabHandButton = $('tabHand');
const tabWobbleButton = $('tabWobble');
const panelCat = $('panelCat');
const panelHand = $('panelHand');
const panelWobble = $('panelWobble');
const handAnimMsInput = $('handAnimMs');
const handAnimMsValue = $('handAnimMsValue');
const handFollowInput = $('handFollow');
const handFollowValue = $('handFollowValue');
const handFileInput = $('handFile');
const handFileLabel = $('handFileLabel');
const customHandNameEl = $('customHandName');
const resetHandGifButton = $('resetHandGif');
const wobbleSquashInput = $('wobbleSquash');
const wobbleStretchInput = $('wobbleStretch');
const wobbleCompressInput = $('wobbleCompressMs');
const wobbleReleaseInput = $('wobbleReleaseMs');
const wobbleTiltInput = $('wobbleTilt');
const wobbleRandomInput = $('wobbleRandom');
const wobbleSquashValue = $('wobbleSquashValue');
const wobbleStretchValue = $('wobbleStretchValue');
const wobbleCompressValue = $('wobbleCompressMsValue');
const wobbleReleaseValue = $('wobbleReleaseMsValue');
const wobbleTiltValue = $('wobbleTiltValue');
const wobbleRandomValue = $('wobbleRandomValue');
const wobbleTotalValue = $('wobbleTotalValue');
const resetWobbleButton = $('resetWobble');

const state = {
  enabled: DEFAULTS.enabled,
  volume: DEFAULTS.volume,
  pitchRange: DEFAULTS.pitchRange,
  size: DEFAULTS.size,
  clicks: DEFAULTS.clicks,
  handX: DEFAULTS.handX,
  handY: DEFAULTS.handY,
  handScale: DEFAULTS.handScale,
  handAnimMs: DEFAULTS.handAnimMs,
  handFollow: DEFAULTS.handFollow,
  customHandFrames: DEFAULTS.customHandFrames,
  customHandDurations: DEFAULTS.customHandDurations,
  customHandName: DEFAULTS.customHandName,
  hitboxPercent: DEFAULTS.hitboxPercent,
  customCat: DEFAULTS.customCat,
  customCatAspect: DEFAULTS.customCatAspect,
  customSound: DEFAULTS.customSound,
  customSoundName: DEFAULTS.customSoundName,
  wobbleSquash: DEFAULTS.wobbleSquash,
  wobbleStretch: DEFAULTS.wobbleStretch,
  wobbleCompressMs: DEFAULTS.wobbleCompressMs,
  wobbleReleaseMs: DEFAULTS.wobbleReleaseMs,
  wobbleTilt: DEFAULTS.wobbleTilt,
  wobbleRandom: DEFAULTS.wobbleRandom
};

let activeTab = null;
let toggleBusy = false;
let imageBusy = false;
let soundBusy = false;
let handGifBusy = false;
let noticeKind = null;
let bumpTimer = 0;
let resetFeedbackTimer = 0;

// ---------------------------------------------------------------------------
// Нормализация и форматирование
// ---------------------------------------------------------------------------

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

const toNumber = (value, fallback) =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

const normVolume = (value) => clamp(toNumber(value, DEFAULTS.volume), 0, 1);
const normSize = (value) => Math.round(clamp(toNumber(value, DEFAULTS.size), SIZE_MIN, SIZE_MAX));
const normClicks = (value) => Math.max(0, Math.floor(toNumber(value, DEFAULTS.clicks)));
const normHandX = (value) => Math.round(clamp(toNumber(value, DEFAULTS.handX), HAND_X_MIN, HAND_X_MAX));
const normHandY = (value) => Math.round(clamp(toNumber(value, DEFAULTS.handY), HAND_Y_MIN, HAND_Y_MAX));
const normHandScale = (value) => Math.round(clamp(toNumber(value, DEFAULTS.handScale), HAND_SCALE_MIN, HAND_SCALE_MAX));
const normHandAnim = (value) => Math.round(clamp(toNumber(value, DEFAULTS.handAnimMs), HAND_ANIM_MIN, HAND_ANIM_MAX) / 10) * 10;
const normHandFollow = (value) => Math.round(clamp(toNumber(value, DEFAULTS.handFollow), HAND_FOLLOW_MIN, HAND_FOLLOW_MAX));

function normCustomHandFrames(value) {
  if (!Array.isArray(value) || value.length === 0 || value.length > HAND_GIF_MAX_FRAMES) return null;
  let total = 0;
  const frames = [];
  for (const item of value) {
    if (typeof item !== 'string' || item.length > 2_500_000 || !CUSTOM_HAND_FRAME_RE.test(item)) return null;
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

function normCustomHandName(value) {
  return typeof value === 'string' ? value.slice(0, 60) : '';
}

const normPitch = (value) => Math.round(clamp(toNumber(value, DEFAULTS.pitchRange), PITCH_MIN, PITCH_MAX));
const normWobbleSquash = (value) => Math.round(clamp(toNumber(value, DEFAULTS.wobbleSquash), WOBBLE_SQUASH_MIN, WOBBLE_SQUASH_MAX));
const normWobbleStretch = (value) => Math.round(clamp(toNumber(value, DEFAULTS.wobbleStretch), WOBBLE_STRETCH_MIN, WOBBLE_STRETCH_MAX));
const normWobbleTilt = (value) => Math.round(clamp(toNumber(value, DEFAULTS.wobbleTilt), WOBBLE_TILT_MIN, WOBBLE_TILT_MAX));
const normWobbleRandom = (value) => Math.round(clamp(toNumber(value, DEFAULTS.wobbleRandom), WOBBLE_RANDOM_MIN, WOBBLE_RANDOM_MAX) / 5) * 5;
const normWobbleCompress = (value) => Math.round(clamp(toNumber(value, DEFAULTS.wobbleCompressMs), WOBBLE_COMPRESS_MIN, WOBBLE_COMPRESS_MAX) / 5) * 5;
const normWobbleRelease = (value) => Math.round(clamp(toNumber(value, DEFAULTS.wobbleReleaseMs), WOBBLE_RELEASE_MIN, WOBBLE_RELEASE_MAX) / 10) * 10;
const normHitbox = (value) => Math.round(clamp(toNumber(value, DEFAULTS.hitboxPercent), HITBOX_MIN, HITBOX_MAX) / 5) * 5;
const normAspect = (value) => clamp(toNumber(value, DEFAULT_CAT_ASPECT), 0.1, 10);

function normCustomImage(value) {
  if (
    typeof value === 'string' &&
    value.length <= MAX_DATA_URL_LENGTH &&
    CUSTOM_IMAGE_RE.test(value)
  ) {
    return value;
  }
  return null;
}

function normCustomSound(value) {
  if (
    typeof value === 'string' &&
    value.length <= MAX_SOUND_DATA_URL_LENGTH &&
    CUSTOM_SOUND_RE.test(value)
  ) {
    return value;
  }
  return null;
}

function normSoundName(value) {
  return typeof value === 'string' ? value.slice(0, 80) : '';
}

function hasCustomCat() {
  return typeof state.customCat === 'string' && state.customCat.length > 0;
}

function hasCustomHand() {
  return (
    Array.isArray(state.customHandFrames) &&
    state.customHandFrames.length > 0 &&
    Array.isArray(state.customHandDurations) &&
    state.customHandDurations.length === state.customHandFrames.length
  );
}

function pluralFrames(count) {
  const mod100 = Math.abs(count) % 100;
  const mod10 = mod100 % 10;
  if (mod100 > 10 && mod100 < 20) return 'кадров';
  if (mod10 === 1) return 'кадр';
  if (mod10 >= 2 && mod10 <= 4) return 'кадра';
  return 'кадров';
}

function hasCustomSound() {
  return typeof state.customSound === 'string' && state.customSound.length > 0;
}

function formatNumber(value) {
  try {
    return value.toLocaleString('ru-RU');
  } catch (_error) {
    return String(value);
  }
}

function formatSignedPercent(value) {
  return `${value > 0 ? '+' : ''}${value}%`;
}

function pluralSemitones(value) {
  const mod100 = Math.abs(value) % 100;
  const mod10 = mod100 % 10;
  if (mod100 > 10 && mod100 < 20) return 'полутонов';
  if (mod10 === 1) return 'полутон';
  if (mod10 >= 2 && mod10 <= 4) return 'полутона';
  return 'полутонов';
}

function formatPitchShort(value) {
  return value > 0 ? `±${value} пт` : '0 пт';
}

function formatPitchTitle(value) {
  return value > 0
    ? `Случайное отклонение высоты тона при каждом клике: ±${value} ${pluralSemitones(value)}`
    : 'Разброс тона выключен — звук всегда одной высоты';
}

// ---------------------------------------------------------------------------
// Уведомления
// ---------------------------------------------------------------------------

function showNotice(text, kind) {
  noticeKind = kind || 'page';
  noticeEl.textContent = text;
  noticeEl.hidden = false;
}

function clearNotice(kind) {
  if (kind && noticeKind && noticeKind !== kind) return;
  noticeEl.hidden = true;
  noticeEl.textContent = '';
  noticeKind = null;
}

// ---------------------------------------------------------------------------
// Отрисовка
// ---------------------------------------------------------------------------

function setRangeFill(input, percent) {
  input.style.setProperty('--fill', `${clamp(percent, 0, 100)}%`);
}

function renderToggle() {
  toggleButton.classList.toggle('is-on', state.enabled);
  toggleButton.setAttribute('aria-checked', String(state.enabled));
  statusText.textContent = state.enabled ? 'Включён' : 'Выключен';
}

function renderClicks(bump) {
  clicksValue.textContent = formatNumber(state.clicks);
  if (!bump) return;

  clicksValue.classList.remove('is-bumping');
  void clicksValue.offsetWidth;
  clicksValue.classList.add('is-bumping');
  clearTimeout(bumpTimer);
  bumpTimer = setTimeout(() => clicksValue.classList.remove('is-bumping'), 150);
}

function renderVolume() {
  const percent = Math.round(state.volume * 100);
  volumeInput.value = String(percent);
  volumeValue.textContent = `${percent}%`;
  setRangeFill(volumeInput, percent);
}

function updatePitchUi() {
  const value = state.pitchRange;
  pitchValue.textContent = formatPitchShort(value);
  setRangeFill(pitchInput, ((value - PITCH_MIN) / (PITCH_MAX - PITCH_MIN)) * 100);
  pitchInput.title = formatPitchTitle(value);
}

function renderPitch() {
  if (document.activeElement !== pitchInput) pitchInput.value = String(state.pitchRange);
  updatePitchUi();
}

function renderSize() {
  sizeInput.value = String(state.size);
  sizeValue.textContent = `${state.size} px`;
  const percent = ((state.size - SIZE_MIN) / (SIZE_MAX - SIZE_MIN)) * 100;
  setRangeFill(sizeInput, percent);
}

function renderHitbox() {
  hitboxPercentInput.value = String(state.hitboxPercent);
  hitboxPercentValue.textContent = `${state.hitboxPercent}%`;
  setRangeFill(hitboxPercentInput, ((state.hitboxPercent - HITBOX_MIN) / (HITBOX_MAX - HITBOX_MIN)) * 100);
}

const HAND_AXES = {
  x: {
    input: handXInput,
    output: handXValue,
    min: HAND_X_MIN,
    max: HAND_X_MAX,
    get: () => state.handX,
    set: (value) => { state.handX = value; },
    normalize: (value) => Math.round(clamp(value, HAND_X_MIN, HAND_X_MAX)),
    format: (value) => formatSignedPercent(value),
    key: 'handX'
  },
  y: {
    input: handYInput,
    output: handYValue,
    min: HAND_Y_MIN,
    max: HAND_Y_MAX,
    get: () => state.handY,
    set: (value) => { state.handY = value; },
    normalize: (value) => Math.round(clamp(value, HAND_Y_MIN, HAND_Y_MAX)),
    format: (value) => formatSignedPercent(value),
    key: 'handY'
  },
  scale: {
    input: handSizeInput,
    output: handSizeValue,
    min: HAND_SCALE_MIN,
    max: HAND_SCALE_MAX,
    get: () => state.handScale,
    set: (value) => { state.handScale = value; },
    normalize: (value) => Math.round(clamp(value, HAND_SCALE_MIN, HAND_SCALE_MAX)),
    format: (value) => `${value}%`,
    key: 'handScale'
  },
  anim: {
    input: handAnimMsInput,
    output: handAnimMsValue,
    min: HAND_ANIM_MIN,
    max: HAND_ANIM_MAX,
    get: () => state.handAnimMs,
    set: (value) => { state.handAnimMs = value; },
    normalize: normHandAnim,
    format: (value) => `${value} мс`,
    key: 'handAnimMs'
  },
  follow: {
    input: handFollowInput,
    output: handFollowValue,
    min: HAND_FOLLOW_MIN,
    max: HAND_FOLLOW_MAX,
    get: () => state.handFollow,
    set: (value) => { state.handFollow = value; },
    normalize: normHandFollow,
    format: (value) => `${value}%`,
    key: 'handFollow'
  }
};

function renderHandAxis(axis) {
  const config = HAND_AXES[axis];
  const value = config.get();
  if (document.activeElement !== config.input) config.input.value = String(value);
  config.output.textContent = config.format(value);
  setRangeFill(config.input, ((value - config.min) / (config.max - config.min)) * 100);
}

function updateHandResetState() {
  resetHandButton.disabled =
    state.handX === DEFAULTS.handX &&
    state.handY === DEFAULTS.handY &&
    state.handScale === DEFAULTS.handScale &&
    state.handAnimMs === DEFAULTS.handAnimMs &&
    state.handFollow === DEFAULTS.handFollow;
}

function renderHand() {
  renderHandAxis('x');
  renderHandAxis('y');
  renderHandAxis('scale');
  renderHandAxis('anim');
  renderHandAxis('follow');
  updateHandResetState();
}

function renderCustomHand() {
  const custom = hasCustomHand();
  if (custom) {
    const framesLabel = `${state.customHandFrames.length} ${pluralFrames(state.customHandFrames.length)}`;
    const full = `${state.customHandName || 'Своя гифка'} · ${framesLabel}`;
    customHandNameEl.textContent = full;
    customHandNameEl.title = full;
  } else {
    customHandNameEl.textContent = 'Стандартная рука';
    customHandNameEl.title = 'Стандартная рука (5 кадров)';
  }
  resetHandGifButton.hidden = !custom;
}

const WOBBLE_FIELDS = {
  wobbleSquash: {
    input: wobbleSquashInput,
    output: wobbleSquashValue,
    min: WOBBLE_SQUASH_MIN,
    max: WOBBLE_SQUASH_MAX,
    unit: '%',
    get: () => state.wobbleSquash,
    set: (value) => { state.wobbleSquash = value; },
    normalize: normWobbleSquash
  },
  wobbleStretch: {
    input: wobbleStretchInput,
    output: wobbleStretchValue,
    min: WOBBLE_STRETCH_MIN,
    max: WOBBLE_STRETCH_MAX,
    unit: '%',
    get: () => state.wobbleStretch,
    set: (value) => { state.wobbleStretch = value; },
    normalize: normWobbleStretch
  },
  wobbleCompressMs: {
    input: wobbleCompressInput,
    output: wobbleCompressValue,
    min: WOBBLE_COMPRESS_MIN,
    max: WOBBLE_COMPRESS_MAX,
    unit: ' мс',
    get: () => state.wobbleCompressMs,
    set: (value) => { state.wobbleCompressMs = value; },
    normalize: normWobbleCompress
  },
  wobbleReleaseMs: {
    input: wobbleReleaseInput,
    output: wobbleReleaseValue,
    min: WOBBLE_RELEASE_MIN,
    max: WOBBLE_RELEASE_MAX,
    unit: ' мс',
    get: () => state.wobbleReleaseMs,
    set: (value) => { state.wobbleReleaseMs = value; },
    normalize: normWobbleRelease
  },
  wobbleTilt: {
    input: wobbleTiltInput,
    output: wobbleTiltValue,
    min: WOBBLE_TILT_MIN,
    max: WOBBLE_TILT_MAX,
    unit: '°',
    get: () => state.wobbleTilt,
    set: (value) => { state.wobbleTilt = value; },
    normalize: normWobbleTilt
  },
  wobbleRandom: {
    input: wobbleRandomInput,
    output: wobbleRandomValue,
    min: WOBBLE_RANDOM_MIN,
    max: WOBBLE_RANDOM_MAX,
    unit: '%',
    get: () => state.wobbleRandom,
    set: (value) => { state.wobbleRandom = value; },
    normalize: normWobbleRandom
  }
};

function updateWobbleTotal() {
  wobbleTotalValue.textContent = `${state.wobbleCompressMs + state.wobbleReleaseMs} мс`;
}

function updateWobbleResetState() {
  resetWobbleButton.disabled =
    state.wobbleSquash === DEFAULTS.wobbleSquash &&
    state.wobbleStretch === DEFAULTS.wobbleStretch &&
    state.wobbleCompressMs === DEFAULTS.wobbleCompressMs &&
    state.wobbleReleaseMs === DEFAULTS.wobbleReleaseMs &&
    state.wobbleTilt === DEFAULTS.wobbleTilt &&
    state.wobbleRandom === DEFAULTS.wobbleRandom;
}

function renderWobbleField(key) {
  const config = WOBBLE_FIELDS[key];
  const value = config.get();
  if (document.activeElement !== config.input) config.input.value = String(value);
  config.output.textContent = `${value}${config.unit}`;
  setRangeFill(config.input, ((value - config.min) / (config.max - config.min)) * 100);
}

function renderWobble() {
  renderWobbleField('wobbleSquash');
  renderWobbleField('wobbleStretch');
  renderWobbleField('wobbleCompressMs');
  renderWobbleField('wobbleReleaseMs');
  renderWobbleField('wobbleTilt');
  renderWobbleField('wobbleRandom');
  updateWobbleTotal();
  updateWobbleResetState();
}

const TAB_BUTTONS = { cat: tabCatButton, hand: tabHandButton, wobble: tabWobbleButton };
const TAB_PANELS = { cat: panelCat, hand: panelHand, wobble: panelWobble };
const TAB_ORDER = ['cat', 'hand', 'wobble'];

function selectTab(name) {
  const active = TAB_BUTTONS[name] ? name : 'cat';
  for (const key of TAB_ORDER) {
    const isActive = key === active;
    TAB_BUTTONS[key].classList.toggle('is-active', isActive);
    TAB_BUTTONS[key].setAttribute('aria-selected', String(isActive));
    TAB_BUTTONS[key].tabIndex = isActive ? 0 : -1;
    TAB_PANELS[key].hidden = !isActive;
  }
}

function renderCatImage() {
  const custom = hasCustomCat();
  catThumbImg.src = custom ? state.customCat : 'assets/cat.png';
  catImageName.textContent = custom ? 'Своя картинка' : 'Исходный кот';
  resetCatImageButton.hidden = !custom;
}

function renderSound() {
  const custom = hasCustomSound();
  soundNameEl.textContent = custom ? (state.customSoundName || 'Ваш звук') : 'Звуки Pat (6)';
  resetSoundButton.hidden = !custom;
}

function renderAll() {
  renderToggle();
  renderClicks(false);
  renderVolume();
  renderPitch();
  renderSize();
  renderHitbox();
  renderHand();
  renderCustomHand();
  renderCatImage();
  renderSound();
  renderWobble();
}

async function persist(patch, errorMessage, kind) {
  try {
    await chrome.storage.local.set(patch);
    return true;
  } catch (error) {
    console.warn('[Pat the Cat] Не удалось сохранить настройки:', error);
    showNotice(errorMessage || 'Не удалось сохранить настройки. Попробуйте ещё раз.', kind || 'settings');
    return false;
  }
}

// ---------------------------------------------------------------------------
// Вкладка и контент-скрипт
// ---------------------------------------------------------------------------

function isWebUrl(url) {
  return typeof url === 'string' && /^(https?|file):/i.test(url);
}

async function pingTab(tabId) {
  try {
    const response = await chrome.tabs.sendMessage(tabId, { type: 'pat:ping' });
    return Boolean(response && response.ok);
  } catch (_error) {
    return false;
  }
}

/**
 * Убеждаемся, что на активной вкладке есть наш контент-скрипт.
 * На обычных сайтах он уже объявлен в manifest; инъекция нужна, например,
 * сразу после установки/перезагрузки расширения, когда старые вкладки
 * ещё не успели его получить.
 */
async function ensureCatOnActiveTab() {
  const tab = activeTab;
  if (!tab || typeof tab.id !== 'number' || tab.id < 0) return false;

  if (await pingTab(tab.id)) return true;
  if (typeof tab.url === 'string' && !isWebUrl(tab.url)) return false;

  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['content/content.js']
    });
    return true;
  } catch (error) {
    // Например, chrome://, магазин расширений или file:// без разрешения.
    console.warn('[Pat the Cat] Страница недоступна для расширения:', error);
    return false;
  }
}

async function refreshActiveTab(showNoticeOnFailure) {
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    activeTab = tabs && tabs[0] ? tabs[0] : null;
  } catch (_error) {
    activeTab = null;
  }

  if (!state.enabled) {
    clearNotice('page');
    return false;
  }

  const ok = await ensureCatOnActiveTab();
  if (ok) clearNotice('page');
  else if (showNoticeOnFailure) showNotice(NOTICE_RESTRICTED, 'page');
  return ok;
}

// ---------------------------------------------------------------------------
// Своя картинка
// ---------------------------------------------------------------------------

function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Не удалось открыть изображение. Попробуйте другой файл.'));
    };
    image.src = objectUrl;
  });
}

async function prepareCustomImage(file) {
  const image = await loadImageFromFile(file);
  const naturalWidth = image.naturalWidth || image.width;
  const naturalHeight = image.naturalHeight || image.height;
  if (!naturalWidth || !naturalHeight) {
    throw new Error('Пустое изображение. Выберите другой файл.');
  }

  const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(naturalWidth, naturalHeight));
  const width = Math.max(1, Math.round(naturalWidth * scale));
  const height = Math.max(1, Math.round(naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Не удалось обработать изображение.');

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, width, height);

  // WebP сохраняет прозрачность и даёт небольшой размер; если браузер не умеет
  // его кодировать, остаётся PNG.
  let dataUrl = canvas.toDataURL('image/webp', 0.92);
  if (!dataUrl.startsWith('data:image/webp')) {
    dataUrl = canvas.toDataURL('image/png');
  }
  if (dataUrl.length > MAX_DATA_URL_LENGTH) {
    dataUrl = canvas.toDataURL('image/webp', 0.8);
  }
  if (!CUSTOM_IMAGE_RE.test(dataUrl) || dataUrl.length > MAX_DATA_URL_LENGTH) {
    throw new Error('Картинка слишком большая даже после сжатия. Выберите файл поменьше.');
  }

  return { dataUrl, aspect: height / width };
}

async function onCatFileChange() {
  if (imageBusy) return;
  const file = catFileInput.files && catFileInput.files[0];
  catFileInput.value = '';
  if (!file) return;

  clearNotice('image');

  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    showNotice('Формат не поддерживается. Выберите PNG, WebP, JPG, GIF, AVIF или BMP.', 'image');
    return;
  }
  if (file.size > MAX_IMAGE_FILE_BYTES) {
    showNotice('Файл слишком большой (максимум 15 МБ). Выберите картинку поменьше.', 'image');
    return;
  }

  imageBusy = true;
  catFileInput.disabled = true;
  resetCatImageButton.disabled = true;
  catFileLabel.textContent = 'Минуту…';
  catImageName.textContent = 'Обрабатываю…';

  try {
    const result = await prepareCustomImage(file);
    const saved = await persist(
      { customCat: result.dataUrl, customCatAspect: result.aspect },
      'Не удалось сохранить картинку: возможно, превышен лимит хранилища. Попробуйте картинку поменьше.',
      'image'
    );
    if (saved) {
      state.customCat = result.dataUrl;
      state.customCatAspect = result.aspect;
      clearNotice('image');
    }
  } catch (error) {
    console.warn('[Pat the Cat] Не удалось обработать картинку:', error);
    showNotice(
      error && error.message ? error.message : 'Не удалось обработать картинку. Попробуйте другую.',
      'image'
    );
  } finally {
    imageBusy = false;
    catFileInput.disabled = false;
    resetCatImageButton.disabled = false;
    catFileLabel.textContent = 'Выбрать';
    renderCatImage();
  }
}

async function onResetCatImage() {
  if (imageBusy) return;
  clearNotice('image');
  const saved = await persist(
    { customCat: null, customCatAspect: DEFAULT_CAT_ASPECT },
    'Не удалось вернуть исходного кота. Попробуйте ещё раз.',
    'settings'
  );
  if (saved) {
    state.customCat = null;
    state.customCatAspect = DEFAULT_CAT_ASPECT;
    renderCatImage();
  }
}

// ---------------------------------------------------------------------------
// Свой звук
// ---------------------------------------------------------------------------

function fileExtension(name) {
  const match = /\.([a-z0-9]+)$/i.exec(String(name || ''));
  return match ? match[1].toLowerCase() : '';
}

function resolveSoundMime(file) {
  const type = String(file.type || '').toLowerCase();
  if (type.startsWith('audio/')) return type;
  return SOUND_MIME_BY_EXT[fileExtension(file.name)] || null;
}

function readFileAsArrayBuffer(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Не удалось прочитать файл. Попробуйте ещё раз.'));
    reader.readAsArrayBuffer(file);
  });
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunk = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/**
 * Проверяем, что браузер действительно умеет декодировать этот звук.
 * Возвращает длительность в секундах или null.
 */
function probeAudioDuration(buffer) {
  return new Promise((resolve) => {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
      resolve(null);
      return;
    }

    let ctx;
    try {
      ctx = new AudioCtx();
    } catch (_error) {
      resolve(null);
      return;
    }

    let settled = false;
    const finish = (duration) => {
      if (settled) return;
      settled = true;
      try {
        const closing = ctx.close();
        if (closing && typeof closing.catch === 'function') closing.catch(() => {});
      } catch (_error) {
        /* контекст уже закрыт */
      }
      resolve(duration);
    };

    try {
      const task = ctx.decodeAudioData(
        buffer.slice(0),
        (decoded) => finish(decoded && decoded.duration > 0 ? decoded.duration : null),
        () => finish(null)
      );
      if (task && typeof task.then === 'function') {
        task.then(
          (decoded) => finish(decoded && decoded.duration > 0 ? decoded.duration : null),
          () => finish(null)
        );
      }
    } catch (_error) {
      finish(null);
    }
  });
}

async function onSoundFileChange() {
  if (soundBusy) return;
  const file = soundFileInput.files && soundFileInput.files[0];
  soundFileInput.value = '';
  if (!file) return;

  clearNotice('sound');

  const mime = resolveSoundMime(file);
  if (!mime) {
    showNotice(NOTICE_SOUND_FORMAT, 'sound');
    return;
  }
  if (file.size > MAX_SOUND_FILE_BYTES) {
    showNotice('Звуковой файл слишком большой (максимум 15 МБ). Выберите файл поменьше.', 'sound');
    return;
  }

  soundBusy = true;
  soundFileInput.disabled = true;
  resetSoundButton.disabled = true;
  soundFileLabel.textContent = 'Минуту…';
  soundNameEl.textContent = 'Проверяю…';

  try {
    const buffer = await readFileAsArrayBuffer(file);
    const duration = await probeAudioDuration(buffer);
    if (!duration) {
      throw new Error('Не удалось распознать аудиофайл. Выберите MP3, WAV, OGG, M4A, AAC, FLAC, OPUS или WebM.');
    }

    const dataUrl = `data:${mime};base64,${arrayBufferToBase64(buffer)}`;
    if (dataUrl.length > MAX_SOUND_DATA_URL_LENGTH) {
      throw new Error('Звуковой файл слишком большой. Выберите файл поменьше.');
    }

    const name = String(file.name || 'Ваш звук').slice(0, 80);
    const saved = await persist(
      { customSound: dataUrl, customSoundName: name },
      'Не удалось сохранить звук. Попробуйте ещё раз.',
      'sound'
    );
    if (saved) {
      state.customSound = dataUrl;
      state.customSoundName = name;
      clearNotice('sound');
    }
  } catch (error) {
    console.warn('[Pat the Cat] Не удалось обработать звук:', error);
    showNotice(
      error && error.message ? error.message : 'Не удалось обработать аудиофайл. Попробуйте другой файл.',
      'sound'
    );
  } finally {
    soundBusy = false;
    soundFileInput.disabled = false;
    resetSoundButton.disabled = false;
    soundFileLabel.textContent = 'Выбрать';
    renderSound();
  }
}

async function onResetSound() {
  if (soundBusy) return;
  clearNotice('sound');
  const saved = await persist(
    { customSound: null, customSoundName: '' },
    'Не удалось вернуть звуки Pat. Попробуйте ещё раз.',
    'settings'
  );
  if (saved) {
    state.customSound = null;
    state.customSoundName = '';
    renderSound();
  }
}

// ---------------------------------------------------------------------------
// Своя гифка руки
// ---------------------------------------------------------------------------

function resolveHandMime(file) {
  const type = String(file.type || '').toLowerCase();
  if (ALLOWED_HAND_TYPES.has(type)) return type;
  return HAND_MIME_BY_EXT[fileExtension(file.name)] || null;
}

function drawHandFrameToCanvas(source, sourceWidth, sourceHeight) {
  const side = HAND_FRAME_MAX_SIDE;
  const canvas = document.createElement('canvas');
  canvas.width = side;
  canvas.height = side;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Не удалось обработать изображение.');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.clearRect(0, 0, side, side);

  const scale = Math.min(side / sourceWidth, side / sourceHeight);
  const width = Math.max(1, Math.round(sourceWidth * scale));
  const height = Math.max(1, Math.round(sourceHeight * scale));
  ctx.drawImage(source, Math.floor((side - width) / 2), Math.floor((side - height) / 2), width, height);
  return canvas;
}

function encodeHandFrame(canvas) {
  let dataUrl = canvas.toDataURL('image/webp', 0.9);
  if (!dataUrl.startsWith('data:image/webp')) dataUrl = canvas.toDataURL('image/png');
  if (!CUSTOM_HAND_FRAME_RE.test(dataUrl)) {
    throw new Error('Не удалось преобразовать кадр гифки.');
  }
  return dataUrl;
}

async function decodeHandAnimation(file, mime) {
  if (typeof ImageDecoder === 'undefined') {
    if (mime === 'image/gif' || mime === 'image/apng') {
      throw new Error('Браузер не поддерживает декодирование анимации. Обновите браузер.');
    }
    const image = await loadImageFromFile(file);
    const width = image.naturalWidth || image.width;
    const height = image.naturalHeight || image.height;
    if (!width || !height) throw new Error('Пустое изображение. Выберите другой файл.');
    return [{ dataUrl: encodeHandFrame(drawHandFrameToCanvas(image, width, height)), durationMs: 100 }];
  }

  const buffer = await readFileAsArrayBuffer(file);
  let decoder;
  try {
    decoder = new ImageDecoder({ data: buffer, type: mime });
  } catch (_error) {
    throw new Error('Не удалось открыть файл как GIF, PNG, WebP или APNG.');
  }

  try {
    await decoder.tracks.ready;
    const track = decoder.tracks.selectedTrack;
    let frameCount = track && Number.isFinite(track.frameCount) ? track.frameCount : 1;
    if (!Number.isFinite(frameCount) || frameCount < 1) frameCount = 1;
    if (frameCount > HAND_GIF_MAX_FRAMES) {
      throw new Error(`Слишком много кадров (${frameCount}). Максимум — ${HAND_GIF_MAX_FRAMES}.`);
    }

    const frames = [];
    for (let i = 0; i < frameCount; i += 1) {
      const result = await decoder.decode({ frameIndex: i });
      const image = result && result.image;
      if (!image) continue;
      try {
        const width = image.displayWidth || image.codedWidth;
        const height = image.displayHeight || image.codedHeight;
        const canvas = drawHandFrameToCanvas(image, width, height);
        let durationMs = 100;
        if (typeof image.duration === 'number' && image.duration > 0) {
          durationMs = Math.max(10, Math.round(image.duration / 1000));
        }
        frames.push({ dataUrl: encodeHandFrame(canvas), durationMs });
      } finally {
        try { image.close(); } catch (_error) { /* кадр уже закрыт */ }
      }
    }

    if (frames.length === 0) throw new Error('В файле не найдено ни одного кадра.');
    let totalLength = 0;
    for (const frame of frames) {
      totalLength += frame.dataUrl.length;
      if (totalLength > MAX_CUSTOM_HAND_TOTAL_LENGTH) {
        throw new Error('Гифка слишком большая даже после сжатия. Выберите файл поменьше или меньше кадров.');
      }
    }
    return frames;
  } catch (error) {
    if (error && /^(Слишком|Гифка|В файле)/.test(String(error.message))) throw error;
    throw new Error('Не удалось декодировать гифку. Выберите корректный GIF, PNG, WebP или APNG.');
  } finally {
    try { decoder.close(); } catch (_error) { /* декодер уже закрыт */ }
  }
}

async function onHandFileChange() {
  if (handGifBusy) return;
  const file = handFileInput.files && handFileInput.files[0];
  handFileInput.value = '';
  if (!file) return;

  clearNotice('hand');

  const mime = resolveHandMime(file);
  if (!mime) {
    showNotice('Формат не поддерживается. Выберите GIF, PNG, WebP или APNG.', 'hand');
    return;
  }
  if (file.size > HAND_GIF_MAX_BYTES) {
    showNotice('Файл слишком большой (максимум 15 МБ). Выберите гифку поменьше.', 'hand');
    return;
  }

  handGifBusy = true;
  handFileInput.disabled = true;
  resetHandGifButton.disabled = true;
  handFileLabel.textContent = 'Минуту…';
  customHandNameEl.textContent = 'Обрабатываю…';

  try {
    const frames = await decodeHandAnimation(file, mime);
    const dataUrls = frames.map((frame) => frame.dataUrl);
    const durations = frames.map((frame) => frame.durationMs);
    const name = normCustomHandName(String(file.name || 'Своя гифка'));
    const saved = await persist(
      { customHandFrames: dataUrls, customHandDurations: durations, customHandName: name },
      'Не удалось сохранить гифку руки. Попробуйте файл поменьше.',
      'hand'
    );
    if (saved) {
      state.customHandFrames = dataUrls;
      state.customHandDurations = durations;
      state.customHandName = name;
      clearNotice('hand');
    }
  } catch (error) {
    console.warn('[Pat the Cat] Не удалось обработать гифку руки:', error);
    showNotice(
      error && error.message ? error.message : 'Не удалось обработать гифку. Попробуйте другой файл.',
      'hand'
    );
  } finally {
    handGifBusy = false;
    handFileInput.disabled = false;
    resetHandGifButton.disabled = false;
    handFileLabel.textContent = 'Выбрать';
    renderCustomHand();
  }
}

async function onResetHandGif() {
  if (handGifBusy) return;
  clearNotice('hand');
  const saved = await persist(
    { customHandFrames: null, customHandDurations: [], customHandName: '' },
    'Не удалось вернуть стандартную руку. Попробуйте ещё раз.',
    'settings'
  );
  if (saved) {
    state.customHandFrames = null;
    state.customHandDurations = [];
    state.customHandName = '';
    renderCustomHand();
  }
}

// ---------------------------------------------------------------------------
// Обработчики
// ---------------------------------------------------------------------------

async function onToggle() {
  if (toggleBusy) return;
  toggleBusy = true;
  toggleButton.disabled = true;

  const next = !state.enabled;
  state.enabled = next;
  renderToggle();

  const saved = await persist(
    { enabled: next },
    'Не удалось сохранить настройку. Попробуйте ещё раз.',
    'settings'
  );
  if (!saved) {
    state.enabled = !next;
    renderToggle();
  } else if (next) {
    const ok = await ensureCatOnActiveTab();
    if (ok) clearNotice('page');
    else showNotice(NOTICE_RESTRICTED, 'page');
  } else {
    clearNotice('page');
  }

  toggleButton.disabled = false;
  toggleBusy = false;
}

function onVolumeInput() {
  const percent = Math.round(clamp(Number(volumeInput.value) || 0, 0, 100));
  state.volume = percent / 100;
  volumeValue.textContent = `${percent}%`;
  setRangeFill(volumeInput, percent);
  persist({ volume: state.volume });
}

function onPitchInput() {
  const value = Math.round(clamp(Number(pitchInput.value) || 0, PITCH_MIN, PITCH_MAX));
  state.pitchRange = value;
  pitchInput.value = String(value);
  updatePitchUi();
  persist({ pitchRange: value });
}

function onSizeInput() {
  const size = Math.round(clamp(Number(sizeInput.value) || DEFAULTS.size, SIZE_MIN, SIZE_MAX));
  state.size = size;
  sizeValue.textContent = `${size} px`;
  setRangeFill(sizeInput, ((size - SIZE_MIN) / (SIZE_MAX - SIZE_MIN)) * 100);
  persist({ size });
}

function onHitboxInput() {
  const percent = normHitbox(Number(hitboxPercentInput.value) || DEFAULTS.hitboxPercent);
  state.hitboxPercent = percent;
  hitboxPercentInput.value = String(percent);
  hitboxPercentValue.textContent = `${percent}%`;
  setRangeFill(hitboxPercentInput, ((percent - HITBOX_MIN) / (HITBOX_MAX - HITBOX_MIN)) * 100);
  persist({ hitboxPercent: percent });
}

function readHandInput(axis) {
  const config = HAND_AXES[axis];
  const value = config.normalize(Number(config.input.value) || 0);
  config.set(value);
  config.input.value = String(value);
  renderHandAxis(axis);
  updateHandResetState();
  persist({ [config.key]: value });
}

function onHandXInput() {
  readHandInput('x');
}

function onHandYInput() {
  readHandInput('y');
}

function onHandSizeInput() {
  readHandInput('scale');
}

function onHandAnimInput() {
  readHandInput('anim');
}

function onHandFollowInput() {
  readHandInput('follow');
}

async function onResetHand() {
  const previous = {
    x: state.handX,
    y: state.handY,
    scale: state.handScale,
    anim: state.handAnimMs,
    follow: state.handFollow
  };
  state.handX = DEFAULTS.handX;
  state.handY = DEFAULTS.handY;
  state.handScale = DEFAULTS.handScale;
  state.handAnimMs = DEFAULTS.handAnimMs;
  state.handFollow = DEFAULTS.handFollow;
  renderHand();
  const saved = await persist({
    handX: DEFAULTS.handX,
    handY: DEFAULTS.handY,
    handScale: DEFAULTS.handScale,
    handAnimMs: DEFAULTS.handAnimMs,
    handFollow: DEFAULTS.handFollow
  });
  if (!saved) {
    state.handX = previous.x;
    state.handY = previous.y;
    state.handScale = previous.scale;
    state.handAnimMs = previous.anim;
    state.handFollow = previous.follow;
    renderHand();
  }
}

function onWobbleInput(key) {
  const config = WOBBLE_FIELDS[key];
  const value = config.normalize(Number(config.input.value) || 0);
  config.set(value);
  config.input.value = String(value);
  renderWobbleField(key);
  updateWobbleTotal();
  updateWobbleResetState();
  persist({ [key]: value });
}

function onWobbleSquashInput() {
  onWobbleInput('wobbleSquash');
}

function onWobbleStretchInput() {
  onWobbleInput('wobbleStretch');
}

function onWobbleCompressInput() {
  onWobbleInput('wobbleCompressMs');
}

function onWobbleReleaseInput() {
  onWobbleInput('wobbleReleaseMs');
}

function onWobbleTiltInput() {
  onWobbleInput('wobbleTilt');
}

function onWobbleRandomInput() {
  onWobbleInput('wobbleRandom');
}

async function onResetWobble() {
  const previous = {
    squash: state.wobbleSquash,
    stretch: state.wobbleStretch,
    compress: state.wobbleCompressMs,
    release: state.wobbleReleaseMs,
    tilt: state.wobbleTilt,
    random: state.wobbleRandom
  };
  state.wobbleSquash = DEFAULTS.wobbleSquash;
  state.wobbleStretch = DEFAULTS.wobbleStretch;
  state.wobbleCompressMs = DEFAULTS.wobbleCompressMs;
  state.wobbleReleaseMs = DEFAULTS.wobbleReleaseMs;
  state.wobbleTilt = DEFAULTS.wobbleTilt;
  state.wobbleRandom = DEFAULTS.wobbleRandom;
  renderWobble();
  const saved = await persist({
    wobbleSquash: DEFAULTS.wobbleSquash,
    wobbleStretch: DEFAULTS.wobbleStretch,
    wobbleCompressMs: DEFAULTS.wobbleCompressMs,
    wobbleReleaseMs: DEFAULTS.wobbleReleaseMs,
    wobbleTilt: DEFAULTS.wobbleTilt,
    wobbleRandom: DEFAULTS.wobbleRandom
  });
  if (!saved) {
    state.wobbleSquash = previous.squash;
    state.wobbleStretch = previous.stretch;
    state.wobbleCompressMs = previous.compress;
    state.wobbleReleaseMs = previous.release;
    state.wobbleTilt = previous.tilt;
    state.wobbleRandom = previous.random;
    renderWobble();
  }
}

function onTabKeyDown(event) {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  event.preventDefault();
  const current = TAB_ORDER.find((key) => TAB_BUTTONS[key].classList.contains('is-active')) || 'cat';
  const index = TAB_ORDER.indexOf(current);
  const nextIndex = (index + (event.key === 'ArrowRight' ? 1 : -1) + TAB_ORDER.length) % TAB_ORDER.length;
  const next = TAB_ORDER[nextIndex];
  selectTab(next);
  TAB_BUTTONS[next].focus();
}

async function onResetPosition() {
  const saved = await persist({ posX: DEFAULTS.posX, posY: DEFAULTS.posY });
  if (!saved) return;
  clearTimeout(resetFeedbackTimer);
  resetButton.disabled = true;
  resetButton.textContent = 'Кот возвращён на место';
  resetFeedbackTimer = setTimeout(() => {
    resetButton.disabled = false;
    resetButton.textContent = 'Вернуть кота на место';
  }, 1200);
}

function onStorageChanged(changes, areaName) {
  if (areaName !== 'local') return;
  let customHandChanged = false;

  if (Object.prototype.hasOwnProperty.call(changes, 'enabled')) {
    state.enabled = changes.enabled.newValue === undefined
      ? DEFAULTS.enabled
      : changes.enabled.newValue === true;
    renderToggle();
  }
  if (Object.prototype.hasOwnProperty.call(changes, 'clicks')) {
    state.clicks = normClicks(changes.clicks.newValue);
    renderClicks(true);
  }
  if (Object.prototype.hasOwnProperty.call(changes, 'volume')) {
    state.volume = normVolume(changes.volume.newValue);
    if (document.activeElement !== volumeInput) renderVolume();
    else {
      const percent = Math.round(state.volume * 100);
      volumeValue.textContent = `${percent}%`;
      setRangeFill(volumeInput, percent);
    }
  }
  if (Object.prototype.hasOwnProperty.call(changes, 'size')) {
    state.size = normSize(changes.size.newValue);
    if (document.activeElement !== sizeInput) renderSize();
    else {
      sizeValue.textContent = `${state.size} px`;
      setRangeFill(sizeInput, ((state.size - SIZE_MIN) / (SIZE_MAX - SIZE_MIN)) * 100);
    }
  }
  if (Object.prototype.hasOwnProperty.call(changes, 'hitboxPercent')) {
    state.hitboxPercent = normHitbox(changes.hitboxPercent.newValue);
    renderHitbox();
  }
  if (Object.prototype.hasOwnProperty.call(changes, 'pitchRange')) {
    state.pitchRange = normPitch(changes.pitchRange.newValue);
    renderPitch();
  }
  if (Object.prototype.hasOwnProperty.call(changes, 'handX')) {
    state.handX = normHandX(changes.handX.newValue);
    renderHandAxis('x');
    updateHandResetState();
  }
  if (Object.prototype.hasOwnProperty.call(changes, 'handY')) {
    state.handY = normHandY(changes.handY.newValue);
    renderHandAxis('y');
    updateHandResetState();
  }
  if (Object.prototype.hasOwnProperty.call(changes, 'handScale')) {
    state.handScale = normHandScale(changes.handScale.newValue);
    renderHandAxis('scale');
    updateHandResetState();
  }
  if (Object.prototype.hasOwnProperty.call(changes, 'handAnimMs')) {
    state.handAnimMs = normHandAnim(changes.handAnimMs.newValue);
    renderHandAxis('anim');
    updateHandResetState();
  }
  if (Object.prototype.hasOwnProperty.call(changes, 'handFollow')) {
    state.handFollow = normHandFollow(changes.handFollow.newValue);
    renderHandAxis('follow');
    updateHandResetState();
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
  if (Object.prototype.hasOwnProperty.call(changes, 'customHandName')) {
    state.customHandName = normCustomHandName(changes.customHandName.newValue);
    customHandChanged = true;
  }
  if (customHandChanged) renderCustomHand();
  if (Object.prototype.hasOwnProperty.call(changes, 'customCat')) {
    state.customCat = normCustomImage(changes.customCat.newValue);
    renderCatImage();
  }
  if (Object.prototype.hasOwnProperty.call(changes, 'customCatAspect')) {
    state.customCatAspect = normAspect(changes.customCatAspect.newValue);
  }
  if (Object.prototype.hasOwnProperty.call(changes, 'customSound')) {
    state.customSound = normCustomSound(changes.customSound.newValue);
    renderSound();
  }
  if (Object.prototype.hasOwnProperty.call(changes, 'customSoundName')) {
    state.customSoundName = normSoundName(changes.customSoundName.newValue);
    renderSound();
  }
  if (Object.prototype.hasOwnProperty.call(changes, 'wobbleSquash')) {
    state.wobbleSquash = normWobbleSquash(changes.wobbleSquash.newValue);
    renderWobbleField('wobbleSquash');
    updateWobbleResetState();
  }
  if (Object.prototype.hasOwnProperty.call(changes, 'wobbleStretch')) {
    state.wobbleStretch = normWobbleStretch(changes.wobbleStretch.newValue);
    renderWobbleField('wobbleStretch');
    updateWobbleResetState();
  }
  if (Object.prototype.hasOwnProperty.call(changes, 'wobbleCompressMs')) {
    state.wobbleCompressMs = normWobbleCompress(changes.wobbleCompressMs.newValue);
    renderWobbleField('wobbleCompressMs');
    updateWobbleTotal();
    updateWobbleResetState();
  }
  if (Object.prototype.hasOwnProperty.call(changes, 'wobbleReleaseMs')) {
    state.wobbleReleaseMs = normWobbleRelease(changes.wobbleReleaseMs.newValue);
    renderWobbleField('wobbleReleaseMs');
    updateWobbleTotal();
    updateWobbleResetState();
  }
  if (Object.prototype.hasOwnProperty.call(changes, 'wobbleTilt')) {
    state.wobbleTilt = normWobbleTilt(changes.wobbleTilt.newValue);
    renderWobbleField('wobbleTilt');
    updateWobbleResetState();
  }
  if (Object.prototype.hasOwnProperty.call(changes, 'wobbleRandom')) {
    state.wobbleRandom = normWobbleRandom(changes.wobbleRandom.newValue);
    renderWobbleField('wobbleRandom');
    updateWobbleResetState();
  }
}

function bindEvents() {
  toggleButton.addEventListener('click', onToggle);
  volumeInput.addEventListener('input', onVolumeInput);
  pitchInput.addEventListener('input', onPitchInput);
  sizeInput.addEventListener('input', onSizeInput);
  hitboxPercentInput.addEventListener('input', onHitboxInput);
  handXInput.addEventListener('input', onHandXInput);
  handYInput.addEventListener('input', onHandYInput);
  handSizeInput.addEventListener('input', onHandSizeInput);
  handAnimMsInput.addEventListener('input', onHandAnimInput);
  handFollowInput.addEventListener('input', onHandFollowInput);
  resetHandButton.addEventListener('click', onResetHand);
  handFileInput.addEventListener('change', onHandFileChange);
  resetHandGifButton.addEventListener('click', onResetHandGif);
  catFileInput.addEventListener('change', onCatFileChange);
  resetCatImageButton.addEventListener('click', onResetCatImage);
  soundFileInput.addEventListener('change', onSoundFileChange);
  resetSoundButton.addEventListener('click', onResetSound);
  resetButton.addEventListener('click', onResetPosition);

  tabCatButton.addEventListener('click', () => selectTab('cat'));
  tabHandButton.addEventListener('click', () => selectTab('hand'));
  tabWobbleButton.addEventListener('click', () => selectTab('wobble'));
  for (const key of TAB_ORDER) TAB_BUTTONS[key].addEventListener('keydown', onTabKeyDown);

  wobbleSquashInput.addEventListener('input', onWobbleSquashInput);
  wobbleStretchInput.addEventListener('input', onWobbleStretchInput);
  wobbleCompressInput.addEventListener('input', onWobbleCompressInput);
  wobbleReleaseInput.addEventListener('input', onWobbleReleaseInput);
  wobbleTiltInput.addEventListener('input', onWobbleTiltInput);
  wobbleRandomInput.addEventListener('input', onWobbleRandomInput);
  resetWobbleButton.addEventListener('click', onResetWobble);
}

async function init() {
  bindEvents();
  chrome.storage.onChanged.addListener(onStorageChanged);

  try {
    const stored = await chrome.storage.local.get(Object.keys(DEFAULTS));
    state.enabled = stored.enabled === undefined ? DEFAULTS.enabled : stored.enabled === true;
    state.volume = normVolume(stored.volume);
    state.pitchRange = normPitch(stored.pitchRange);
    state.size = normSize(stored.size);
    state.clicks = normClicks(stored.clicks);
    state.handX = normHandX(stored.handX);
    state.handY = normHandY(stored.handY);
    state.handScale = normHandScale(stored.handScale);
    state.handAnimMs = normHandAnim(stored.handAnimMs);
    state.handFollow = normHandFollow(stored.handFollow);
    state.customHandFrames = normCustomHandFrames(stored.customHandFrames);
    state.customHandDurations = state.customHandFrames
      ? (normCustomHandDurations(stored.customHandDurations, state.customHandFrames.length) || state.customHandFrames.map(() => 100))
      : [];
    state.customHandName = normCustomHandName(stored.customHandName);
    state.hitboxPercent = normHitbox(stored.hitboxPercent);
    state.customCat = normCustomImage(stored.customCat);
    state.customCatAspect = normAspect(stored.customCatAspect);
    state.customSound = normCustomSound(stored.customSound);
    state.customSoundName = normSoundName(stored.customSoundName);
    state.wobbleSquash = normWobbleSquash(stored.wobbleSquash);
    state.wobbleStretch = normWobbleStretch(stored.wobbleStretch);
    state.wobbleCompressMs = normWobbleCompress(stored.wobbleCompressMs);
    state.wobbleReleaseMs = normWobbleRelease(stored.wobbleReleaseMs);
    state.wobbleTilt = normWobbleTilt(stored.wobbleTilt);
    state.wobbleRandom = normWobbleRandom(stored.wobbleRandom);
  } catch (error) {
    console.warn('[Pat the Cat] Не удалось прочитать настройки:', error);
  }

  selectTab('cat');
  renderAll();

  // Если кот уже включён, заодно проверяем/поднимаем его на активной вкладке:
  // это помогает сразу после установки или перезагрузки расширения.
  await refreshActiveTab(true);
}

init();
