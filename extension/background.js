'use strict';

const DEFAULT_CAT_ASPECT = 889 / 1364; // высота / ширина исходного кота

const DEFAULTS = Object.freeze({
  enabled: true,
  volume: 0.1,
  pitchRange: 2, // разброс тона: ± полутонов на каждый клик (0 — без разброса)
  size: 300,
  clicks: 0,
  posX: 0.9776478679504814,
  posY: 0.81745099308954,
  handX: -10, // смещение руки по горизонтали, % от ширины картинки
  handY: 20, // смещение руки по вертикали, % от ширины картинки
  handScale: 62, // размер руки, % от ширины картинки
  handAnimMs: 180, // длительность анимации руки «Pat», мс
  handFollow: 50, // насколько рука следует за точкой при wobble, %
  customHandFrames: null, // кадры своей гифки руки (data URL)
  customHandDurations: [], // относительные длительности кадров своей гифки, мс
  customHandName: '', // имя файла своей гифки для попапа
  customCat: null, // data URL своей картинки или null
  customCatAspect: DEFAULT_CAT_ASPECT,
  customSound: null, // data URL своего звука или null (тогда играют 6 звуков Pat)
  customSoundName: '', // имя файла своего звука для попапа
  wobbleSquash: 30, // сила сжатия картинки, % (может быть отрицательной)
  wobbleStretch: 5, // сила отскока (перелёта), %
  wobbleCompressMs: 90, // длительность сжатия, мс
  wobbleReleaseMs: 270, // длительность разжатия/пружины, мс
  wobbleTilt: 5, // наклон-покачивание в стороны, градусы
  wobbleRandom: 50, // случайность wobble на каждый pat, %
  hitboxPercent: 55 // квадратный хитбокс по центру, % от большей стороны картинки
});

/** При первом запуске (и после обновления) дописываем недостающие настройки. */
chrome.runtime.onInstalled.addListener(async () => {
  try {
    const stored = await chrome.storage.local.get(null);
    const patch = {};
    for (const [key, value] of Object.entries(DEFAULTS)) {
      if (stored[key] === undefined) patch[key] = value;
    }
    if (Object.keys(patch).length > 0) await chrome.storage.local.set(patch);
  } catch (error) {
    console.warn('[Pat the Cat] Не удалось инициализировать настройки:', error);
  }
});

/**
 * Счётчик общий для всех вкладок, поэтому увеличиваем его в одном месте —
 * в service worker. Очередь защищает от одновременных кликов в разных вкладках.
 */
let counterQueue = Promise.resolve();

function incrementCounter() {
  const run = async () => {
    const stored = await chrome.storage.local.get('clicks');
    const current = Number.isFinite(stored.clicks) ? Math.max(0, Math.floor(stored.clicks)) : 0;
    const next = current + 1;
    await chrome.storage.local.set({ clicks: next });
    return next;
  };
  counterQueue = counterQueue.then(run, run);
  return counterQueue;
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || message.type !== 'pat:increment') return undefined;

  incrementCounter()
    .then((clicks) => sendResponse({ ok: true, clicks }))
    .catch((error) => {
      console.warn('[Pat the Cat] Не удалось увеличить счётчик:', error);
      sendResponse({ ok: false, error: String(error) });
    });

  return true; // ответ будет асинхронным
});
