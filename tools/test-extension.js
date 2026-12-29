/* Полный интеграционный тест расширения Pat the Cat в Chrome for Testing. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

function loadPuppeteer() {
  const candidates = [
    process.env.PAT_PUPPETEER,
    'puppeteer-core',
    path.join(os.tmpdir(), 'opencode', 'pat-test', 'node_modules', 'puppeteer-core')
  ].filter(Boolean);
  for (const candidate of candidates) {
    try { return require(candidate); } catch (_) { /* пробуем следующий */ }
  }
  throw new Error('Не найден puppeteer-core. Установите его (npm i puppeteer-core) или задайте PAT_PUPPETEER.');
}
const puppeteer = loadPuppeteer();

function findChrome() {
  const candidates = [
    process.env.PAT_CHROME_PATH,
    path.join(os.tmpdir(), 'opencode', 'pat-test', 'browsers', 'chrome', 'win64-159.0.8154.112', 'chrome-win64', 'chrome.exe')
  ].filter(Boolean);
  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) throw new Error('Не найден Chrome for Testing. Задайте PAT_CHROME_PATH (--load-extension работает в Chrome for Testing).');
  return found;
}

const CHROME = findChrome();
const EXT = path.join(__dirname, '..', 'extension');
const PROFILE = path.join(os.tmpdir(), 'pat-chrome-test-profile');
const SITE = path.join(__dirname, 'test-site');
const PREVIEW = path.join(__dirname, '..', 'preview');
const UPLOAD_IMAGE = path.join(__dirname, '..', 'source', 'cat.png');
const UPLOAD_BAD = path.join(__dirname, '..', 'README.md');
const UPLOAD_SOUND = path.join(__dirname, '..', 'extension', 'assets', 'pat', 'pat-03.wav');
const UPLOAD_HAND_GIF = path.join(__dirname, '..', 'source', 'HPv4TRTawAE3uv-.gif');
const UPLOAD_BAD_AUDIO = path.join(os.tmpdir(), 'pat-not-audio.mp3');
fs.writeFileSync(UPLOAD_BAD_AUDIO, 'это не аудиофайл, а обычный текст', 'utf8');
const DEFAULT_ASPECT = 889 / 1364;
// Текущие настройки пользователя, перенесённые в значения по умолчанию.
const DEFAULT_OPTS = Object.freeze({
  enabled: true,
  volume: 0.1,
  size: 300,
  posX: 0.9776478679504814,
  posY: 0.81745099308954,
  handX: -10,
  handY: 20,
  handScale: 62,
  handAnimMs: 180,
  handFollow: 50,
  wobbleSquash: 30,
  wobbleStretch: 5,
  wobbleCompressMs: 90,
  wobbleReleaseMs: 270,
  wobbleTilt: 5,
  wobbleRandom: 50,
  hitboxPercent: 55
});
const TINY_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lK3Q6wAAAABJRU5ErkJggg==';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LOG_FILE = path.join(os.tmpdir(), 'pat-test-run.log');
fs.writeFileSync(LOG_FILE, '', 'utf8');
const rawLog = console.log.bind(console);
const rawError = console.error.bind(console);
console.log = (...args) => {
  const line = args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' ');
  fs.appendFileSync(LOG_FILE, line + '\n', 'utf8');
  rawLog(...args);
};
console.error = (...args) => {
  const line = args.map((a) => (typeof a === 'string' ? a : (a && a.stack) || JSON.stringify(a))).join(' ');
  fs.appendFileSync(LOG_FILE, line + '\n', 'utf8');
  rawError(...args);
};
let passCount = 0;
const failures = [];
function check(cond, name, details) {
  if (cond) { passCount++; console.log(`PASS  ${name}`); }
  else { failures.push(name); console.log(`FAIL  ${name}${details !== undefined ? ' :: ' + JSON.stringify(details) : ''}`); }
}
function approx(a, b, tol) { return Math.abs(a - b) <= tol; }
function roundPx(value) { return Math.round(value); }

// --- простой HTTP-сервер для тестовых страниц ---------------------------------
function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      if (req.url === '/favicon.ico') {
        res.writeHead(204);
        res.end();
        return;
      }
      const urlPath = decodeURIComponent(req.url.split('?')[0]);
      if (urlPath === '/' || urlPath === '/index.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(fs.readFileSync(path.join(SITE, 'index.html')));
        return;
      }
      if (urlPath === '/page2.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end('<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>Pat page 2</title><style>body{margin:0;background:#1d2430;color:#fff;font-family:Arial;padding:40px}</style></head><body><h1>Вторая вкладка</h1><p>Проверка общего кота и общего счётчика.</p></body></html>');
        return;
      }
      res.writeHead(404); res.end('not found');
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

function launch() {
  return puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    userDataDir: PROFILE,
    args: [
      `--disable-extensions-except=${EXT}`,
      `--load-extension=${EXT}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--window-size=1400,900',
      '--autoplay-policy=no-user-gesture-required'
    ],
    defaultViewport: { width: 1366, height: 820 }
  });
}

async function getWorker(browser) {
  const t = await browser.waitForTarget((x) => x.type() === 'service_worker' && x.url().includes('background.js'), { timeout: 15000 });
  return { worker: await t.worker(), url: t.url(), extensionId: new URL(t.url()).host };
}

async function waitForDefaults(sw) {
  let stored = {};
  for (let i = 0; i < 30; i++) {
    stored = await sw.evaluate(() => chrome.storage.local.get(null));
    if (stored.enabled !== undefined) break;
    await sleep(150);
  }
  return stored;
}

async function closePopupTargets(browser) {
  try {
    const client = await browser.target().createCDPSession();
    const { targetInfos } = await client.send('Target.getTargets');
    for (const info of targetInfos.filter((i) => i.url.endsWith('/popup.html'))) {
      await client.send('Target.closeTarget', { targetId: info.targetId }).catch(() => {});
    }
    await client.detach().catch(() => {});
  } catch (_) {}
  await sleep(250);
}

async function openPopup(browser, sw, extId) {
  await closePopupTargets(browser);
  const before = new Set(browser.targets());
  const res = await sw.evaluate(async () => {
    try { await chrome.action.openPopup(); return 'ok'; } catch (e) { return 'ERR ' + e.message; }
  });
  if (res !== 'ok') throw new Error('openPopup failed: ' + res);
  const target = await browser.waitForTarget(
    (t) => t.type() === 'page' && t.url() === `chrome-extension://${extId}/popup.html` && !before.has(t),
    { timeout: 8000 }
  );
  await sleep(450);
  const client = await target.createCDPSession();
  await client.send('Runtime.enable');
  await client.send('DOM.enable');
  const exceptions = [];
  client.on('Runtime.exceptionThrown', (e) => exceptions.push(e.exceptionDetails.exception?.description || e.exceptionDetails.text));
  const evaluate = async (expression) => {
    const r = await client.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error('popup eval: ' + JSON.stringify(r.exceptionDetails));
    return r.result.value;
  };
  const screenshot = async (file) => {
    const shot = await client.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
    fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
  };
  const uploadFile = async (selector, filePath) => {
    const { root } = await client.send('DOM.getDocument', { depth: -1 });
    const { nodeId } = await client.send('DOM.querySelector', { nodeId: root.nodeId, selector });
    if (!nodeId) throw new Error('Не найден input: ' + selector);
    await client.send('DOM.setFileInputFiles', { files: [filePath], nodeId });
  };
  return { target, client, evaluate, screenshot, uploadFile, exceptions };
}

async function popupUi(popup) {
  return JSON.parse(await popup.evaluate(`JSON.stringify((() => {
    const $ = (id) => document.getElementById(id);
    const thumb = $('catThumb');
    return {
      status: $('statusText').textContent,
      checked: $('toggle').getAttribute('aria-checked'),
      on: $('toggle').classList.contains('is-on'),
      clicks: $('clicksValue').textContent,
      volume: $('volume').value, volumeLabel: $('volumeValue').textContent,
      pitch: $('pitch').value, pitchLabel: $('pitchValue').textContent,
      size: $('size').value, sizeLabel: $('sizeValue').textContent,
      hitboxPercent: $('hitboxPercent').value, hitboxPercentLabel: $('hitboxPercentValue').textContent,
      handX: $('handX').value, handXLabel: $('handXValue').textContent,
      handY: $('handY').value, handYLabel: $('handYValue').textContent,
      handSize: $('handSize').value, handSizeLabel: $('handSizeValue').textContent,
      handAnimMs: $('handAnimMs').value, handAnimMsLabel: $('handAnimMsValue').textContent,
      handFollow: $('handFollow').value, handFollowLabel: $('handFollowValue').textContent,
      customHandName: $('customHandName').textContent, resetHandGifHidden: $('resetHandGif').hidden,
      resetHandDisabled: $('resetHand').disabled,
      imageName: $('catImageName').textContent,
      resetImageHidden: $('resetCatImage').hidden,
      thumbIsData: /^data:image\\//.test(thumb.src),
      soundName: $('soundName').textContent,
      resetSoundHidden: $('resetSound').hidden,
      activeTab: $('panelHand').hidden === false ? 'hand' : ($('panelWobble').hidden === false ? 'wobble' : 'cat'),
      catPanelHidden: $('panelCat').hidden,
      handPanelHidden: $('panelHand').hidden,
      wobblePanelHidden: $('panelWobble').hidden,
      wobbleSquash: $('wobbleSquash').value, wobbleSquashLabel: $('wobbleSquashValue').textContent,
      wobbleStretch: $('wobbleStretch').value, wobbleStretchLabel: $('wobbleStretchValue').textContent,
      wobbleCompress: $('wobbleCompressMs').value, wobbleCompressLabel: $('wobbleCompressMsValue').textContent,
      wobbleRelease: $('wobbleReleaseMs').value, wobbleReleaseLabel: $('wobbleReleaseMsValue').textContent,
      wobbleTilt: $('wobbleTilt').value, wobbleTiltLabel: $('wobbleTiltValue').textContent,
      wobbleRandom: $('wobbleRandom').value, wobbleRandomLabel: $('wobbleRandomValue').textContent,
      wobbleTotal: $('wobbleTotalValue').textContent, resetWobbleDisabled: $('resetWobble').disabled,
      noticeHidden: $('notice').hidden,
      notice: $('notice').textContent,
      scrollHeight: document.body.scrollHeight,
      scrollWidth: document.body.scrollWidth
    };
  })())`));
}

async function pageState(page) {
  return page.evaluate(() => {
    const host = document.querySelector('#pat-the-cat-root');
    if (!host) return { mounted: false };
    const sr = host.shadowRoot;
    if (!sr) return { mounted: true, shadow: false };
    const wrap = sr.querySelector('.pat-cat');
    const hitbox = sr.querySelector('.pat-hitbox');
    const img = sr.querySelector('.pat-cat-img');
    const hand = sr.querySelector('.pat-hand');
    const wr = wrap.getBoundingClientRect();
    const hr = hitbox.getBoundingClientRect();
    const hcs = getComputedStyle(hitbox);
    const hnd = hand.getBoundingClientRect();
    const hs = getComputedStyle(hand);
    const is = getComputedStyle(img);
    const origin = is.transformOrigin.split(' ').map((v) => parseFloat(v) || 0);
    const rawSrc = img.getAttribute('src') || '';
    const isData = /^data:image\//.test(rawSrc);
    return {
      mounted: true,
      shadow: true,
      wrap: { x: wr.x, y: wr.y, w: wr.width, h: wr.height, right: wr.right, bottom: wr.bottom },
      img: {
        complete: img.complete, nw: img.naturalWidth, nh: img.naturalHeight,
        srcIsData: isData, srcName: isData ? 'custom' : rawSrc.split('/').pop(),
        className: img.className, animationName: is.animationName, transform: is.transform,
        originX: origin[0], originY: origin[1]
      },
      hand: {
        hidden: hand.hidden, display: hs.display, visibility: hs.visibility, opacity: hs.opacity,
        src: (hand.getAttribute('src') || '').startsWith('data:') ? 'custom' : (hand.getAttribute('src') || '').split('/').pop(),
        srcIsData: (hand.getAttribute('src') || '').startsWith('data:'),
        nw: hand.naturalWidth, nh: hand.naturalHeight,
        styleW: hand.style.width, styleH: hand.style.height, styleLeft: hand.style.left, styleTop: hand.style.top,
        leftPx: parseFloat(hand.style.left) || 0, topPx: parseFloat(hand.style.top) || 0,
        rect: { x: hnd.x, y: hnd.y, w: hnd.width, h: hnd.height }
      },
      hitbox: {
        x: hr.x, y: hr.y, w: hr.width, h: hr.height, cx: hr.x + hr.width / 2, cy: hr.y + hr.height / 2,
        cursor: hcs.cursor, pointerEvents: hcs.pointerEvents, visible: hitbox.classList.contains('is-visible')
      },
      wrapPointerEvents: getComputedStyle(wrap).pointerEvents,
      hasCounter: Boolean(sr.querySelector('.pat-counter')),
      aria: wrap.getAttribute('aria-label'),
      cursor: hcs.cursor,
      vw: document.documentElement.clientWidth,
      vh: document.documentElement.clientHeight
    };
  });
}

async function installHandObserver(page) {
  await page.evaluate(() => {
    const sr = document.querySelector('#pat-the-cat-root').shadowRoot;
    const hand = sr.querySelector('.pat-hand');
    window.__patLog = [];
    if (window.__patObs) window.__patObs.disconnect();
    window.__patObs = new MutationObserver(() => {
      const raw = hand.getAttribute('src') || '';
      const isData = raw.startsWith('data:');
      window.__patLog.push({
        t: performance.now(),
        hidden: hand.hidden,
        src: isData ? 'custom' : raw.split('/').pop(),
        dataSrc: isData ? raw : '',
        display: getComputedStyle(hand).display
      });
    });
    window.__patObs.observe(hand, { attributes: true, attributeFilter: ['hidden', 'src'] });
  });
}

async function resetHandLog(page) {
  await page.evaluate(() => { window.__patLog = []; });
}

async function getHandLog(page) {
  return page.evaluate(() => window.__patLog || []);
}

function analyzeHandLog(log) {
  const visible = log.filter((e) => !e.hidden && e.display !== 'none');
  const frames = visible.map((e) => e.src);
  const firstShow = visible.length ? visible[0].t : null;
  const hide = log.length ? log[log.length - 1] : null;
  const hideTime = hide && hide.hidden ? hide.t : null;
  return { frames, firstShow, hideTime, count: log.length, raw: log, visible, dataSrcs: visible.map((e) => e.dataSrc) };
}

async function catCenter(page, fx = 0.55, fy = 0.55) {
  const st = await pageState(page);
  return { x: st.wrap.x + st.wrap.w * fx, y: st.wrap.y + st.wrap.h * fy };
}

async function clickCat(page) {
  const c = await catCenter(page);
  await page.mouse.click(c.x, c.y);
  return c;
}

function setRangeExpression(id, value) {
  return `(() => { const el = document.getElementById('${id}'); el.value = '${value}'; el.dispatchEvent(new Event('input', { bubbles: true })); return el.value; })()`;
}

async function waitForStorage(sw, predicate, timeoutMs = 6000) {
  const started = Date.now();
  let last = null;
  while (Date.now() - started < timeoutMs) {
    last = await sw.evaluate(() => chrome.storage.local.get(null));
    if (predicate(last)) return last;
    await sleep(100);
  }
  return last;
}

(async () => {
  const server = await startServer();
  const base = `http://127.0.0.1:${server.address().port}`;
  fs.mkdirSync(PREVIEW, { recursive: true });
  fs.rmSync(PROFILE, { recursive: true, force: true });

  let uploadedHandFrames = null;
  let uploadedHandDurations = null;
  let browser = await launch();
  let { worker: sw, extensionId } = await getWorker(browser);
  console.log('Extension ID:', extensionId, '| server:', base);

  // ======================= Фаза 1: запуск, попап, слайдеры =================
  const defaults = await waitForDefaults(sw);
  check(
    defaults.enabled === DEFAULT_OPTS.enabled && defaults.clicks === 0 && defaults.size === DEFAULT_OPTS.size && approx(defaults.volume, DEFAULT_OPTS.volume, 1e-9) &&
    approx(defaults.posX, DEFAULT_OPTS.posX, 1e-9) && approx(defaults.posY, DEFAULT_OPTS.posY, 1e-9) && defaults.handX === DEFAULT_OPTS.handX && defaults.handY === DEFAULT_OPTS.handY && defaults.handScale === DEFAULT_OPTS.handScale && defaults.handAnimMs === DEFAULT_OPTS.handAnimMs && defaults.handFollow === DEFAULT_OPTS.handFollow &&
    defaults.customHandFrames === null && Array.isArray(defaults.customHandDurations) && defaults.customHandDurations.length === 0 && defaults.customHandName === '' &&
    defaults.pitchRange === 2 && defaults.customCat === null && approx(defaults.customCatAspect, DEFAULT_ASPECT, 1e-9) &&
    defaults.customSound === null && defaults.customSoundName === '' &&
    defaults.wobbleSquash === DEFAULT_OPTS.wobbleSquash && defaults.wobbleStretch === DEFAULT_OPTS.wobbleStretch && defaults.wobbleCompressMs === DEFAULT_OPTS.wobbleCompressMs && defaults.wobbleReleaseMs === DEFAULT_OPTS.wobbleReleaseMs &&
    defaults.wobbleTilt === DEFAULT_OPTS.wobbleTilt && defaults.wobbleRandom === DEFAULT_OPTS.wobbleRandom && defaults.hitboxPercent === DEFAULT_OPTS.hitboxPercent,
    'Начальные настройки по умолчанию (рука, картинка, звук, тон, wobble, хитбокс)',
    defaults
  );

  const page1 = await browser.newPage();
  const pageErrors = [];
  const patWarnings = [];
  page1.on('pageerror', (e) => pageErrors.push(String(e)));
  page1.on('console', (m) => {
    if (m.type() === 'error') pageErrors.push('console: ' + m.text());
    if (m.text().includes('Pat the Cat') && (m.type() === 'warning' || m.type() === 'warn' || m.type() === 'error')) {
      patWarnings.push(m.text());
    }
  });
  await page1.goto(base + '/', { waitUntil: 'load' });
  await sleep(700);
  let st = await pageState(page1);
  check(st.mounted === true && st.shadow === true && approx(st.wrap.w, DEFAULT_OPTS.size, 0.6) && st.hand.hidden === true && st.img.srcName === 'cat.png', 'Кот включён по умолчанию и появляется на странице с размером 300 px', { mounted: st.mounted, wrap: st.wrap, handHidden: st.hand && st.hand.hidden, img: st.img && st.img.srcName });

  await page1.bringToFront();
  let popup = await openPopup(browser, sw, extensionId);
  let pui = await popupUi(popup);
  check(
    pui.status === 'Включён' && pui.checked === 'true' && pui.on === true && pui.clicks === '0' &&
    pui.volume === '10' && pui.volumeLabel === '10%' && pui.pitch === '2' && pui.pitchLabel === '±2 пт' &&
    pui.size === '300' && pui.sizeLabel === '300 px' && pui.hitboxPercent === '55' && pui.hitboxPercentLabel === '55%' &&
    pui.handX === '-10' && pui.handXLabel === '-10%' && pui.handY === '20' && pui.handYLabel === '+20%' &&
    pui.handSize === '62' && pui.handSizeLabel === '62%' && pui.handAnimMs === '180' && pui.handAnimMsLabel === '180 мс' &&
    pui.handFollow === '50' && pui.handFollowLabel === '50%' && pui.customHandName === 'Стандартная рука' && pui.resetHandGifHidden === true &&
    pui.resetHandDisabled === true && pui.imageName === 'Исходный кот' && pui.resetImageHidden === true &&
    pui.thumbIsData === false && pui.soundName === 'Звуки Pat (6)' && pui.resetSoundHidden === true &&
    pui.activeTab === 'cat' && pui.catPanelHidden === false && pui.handPanelHidden === true && pui.wobblePanelHidden === true &&
    pui.wobbleSquash === '30' && pui.wobbleSquashLabel === '30%' && pui.wobbleStretch === '5' && pui.wobbleStretchLabel === '5%' &&
    pui.wobbleCompress === '90' && pui.wobbleCompressLabel === '90 мс' && pui.wobbleRelease === '270' && pui.wobbleReleaseLabel === '270 мс' &&
    pui.wobbleTilt === '5' && pui.wobbleTiltLabel === '5°' && pui.wobbleRandom === '50' && pui.wobbleRandomLabel === '50%' &&
    pui.wobbleTotal === '360 мс' && pui.resetWobbleDisabled === true && pui.noticeHidden === true,
    'Попап: исходное состояние, вкладки, настройки руки, тона, картинки, звука, wobble и хитбокса',
    pui
  );
  check(pui.scrollHeight <= 600 && pui.scrollWidth <= 340, 'Попап помещается в допустимые размеры (высота ≤ 600 px)', { h: pui.scrollHeight, w: pui.scrollWidth });
  await popup.screenshot(path.join(PREVIEW, 'popup-on.png'));

  await popup.evaluate(`document.getElementById('toggle').click()`);
  await sleep(700);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  pui = await popupUi(popup);
  st = await pageState(page1);
  check(storage.enabled === false && pui.status === 'Выключен' && pui.checked === 'false' && pui.on === false && pui.noticeHidden === true && st.mounted === false, 'Попап: выключение кота убирает его со страницы', { enabled: storage.enabled, pui: { status: pui.status, checked: pui.checked, noticeHidden: pui.noticeHidden }, mounted: st.mounted });
  await popup.screenshot(path.join(PREVIEW, 'popup-off.png'));

  await popup.evaluate(`document.getElementById('toggle').click()`);
  await sleep(700);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  pui = await popupUi(popup);
  check(storage.enabled === true && pui.status === 'Включён' && pui.checked === 'true' && pui.noticeHidden === true, 'Попап: включение кота на обычном сайте', { enabled: storage.enabled, pui: { status: pui.status, checked: pui.checked, noticeHidden: pui.noticeHidden } });
  st = await pageState(page1);
  check(st.mounted === true && st.shadow === true && approx(st.wrap.w, DEFAULT_OPTS.size, 0.6) && st.hand.hidden === true && st.hand.display === 'none' && st.img.srcName === 'cat.png' && approx(st.img.nw, 1364, 1) && approx(st.img.nh, 889, 1), 'Кот появился: размер 300, рука скрыта, cat.png загружен', st);
  check(st.hasCounter === false, 'Счётчика поглаживаний на коте нет (только в попапе)', { hasCounter: st.hasCounter });
  check(st.hitbox.x >= -0.5 && st.hitbox.y >= -0.5 && st.hitbox.x + st.hitbox.w <= st.vw + 1 && st.hitbox.y + st.hitbox.h <= st.vh + 1, 'Хитбокс кота целиком в пределах окна (картинка может выступать за край)', { hitbox: st.hitbox, wrap: st.wrap, vw: st.vw, vh: st.vh });
  check(approx(st.img.originX, st.wrap.w / 2, 1) && approx(st.img.originY, st.wrap.h, 1), 'Точка сжатия картинки — нижний край по центру (transform-origin: 50% 100%)', { originX: st.img.originX, originY: st.img.originY, expectedX: st.wrap.w / 2, expectedBottom: st.wrap.h });
  check(approx(st.hitbox.w, 165, 1) && approx(st.hitbox.h, 165, 1) && approx(st.hitbox.cx, st.wrap.x + st.wrap.w / 2, 1) && approx(st.hitbox.cy, st.wrap.y + st.wrap.h / 2, 1) && st.wrapPointerEvents === 'none' && st.hitbox.pointerEvents === 'auto' && st.hitbox.cursor === 'grab', 'Хитбокс по умолчанию: квадрат 165×165 (55% от 300) по центру картинки, клики принимает только он', { hitbox: st.hitbox, wrapCenter: { x: st.wrap.x + st.wrap.w / 2, y: st.wrap.y + st.wrap.h / 2 }, wrapPointerEvents: st.wrapPointerEvents });
  check(st.hitbox.x >= -0.5 && st.hitbox.y >= -0.5 && st.hitbox.x + st.hitbox.w <= st.vw + 1 && st.hitbox.y + st.hitbox.h <= st.vh + 1, 'Границы перемещения кота совпадают с хитбоксом: хитбокс целиком в пределах окна', { hitbox: st.hitbox, vw: st.vw, vh: st.vh });

  // Вкладка Wobble: сила сжатия/отскока и время фаз
  await popup.evaluate(`document.getElementById('tabWobble').click()`);
  await sleep(350);
  pui = await popupUi(popup);
  check(pui.activeTab === 'wobble' && pui.catPanelHidden === true && pui.handPanelHidden === true && pui.wobblePanelHidden === false && pui.wobbleTotal === '360 мс' && pui.resetWobbleDisabled === true && pui.wobbleTilt === '5' && pui.wobbleTiltLabel === '5°' && pui.wobbleSquash === '30' && pui.wobbleSquashLabel === '30%' && pui.wobbleRandom === '50' && pui.wobbleRandomLabel === '50%', 'Вкладка Wobble открывается и показывает значения по умолчанию (включая наклон 5° и случайность)', { activeTab: pui.activeTab, catHidden: pui.catPanelHidden, handHidden: pui.handPanelHidden, wobbleHidden: pui.wobblePanelHidden, total: pui.wobbleTotal, tilt: pui.wobbleTiltLabel, random: pui.wobbleRandomLabel });
  check(pui.scrollHeight <= 600, 'Вкладка Wobble помещается в допустимую высоту попапа (≤ 600 px)', { h: pui.scrollHeight });

  await popup.evaluate(`(() => {
    const set = (id, value) => { const el = document.getElementById(id); el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); };
    set('wobbleSquash', '20'); set('wobbleStretch', '10'); set('wobbleCompressMs', '150'); set('wobbleReleaseMs', '500'); set('wobbleTilt', '6'); set('wobbleRandom', '35');
    return true;
  })()`);
  await sleep(550);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  pui = await popupUi(popup);
  check(storage.wobbleSquash === 20 && storage.wobbleStretch === 10 && storage.wobbleCompressMs === 150 && storage.wobbleReleaseMs === 500 && storage.wobbleTilt === 6 && storage.wobbleRandom === 35, 'Настройки wobble (20%, 10%, 150 мс, 500 мс, наклон 6°, случайность 35%) сохранены в storage', { squash: storage.wobbleSquash, stretch: storage.wobbleStretch, compress: storage.wobbleCompressMs, release: storage.wobbleReleaseMs, tilt: storage.wobbleTilt, random: storage.wobbleRandom });
  check(pui.wobbleSquashLabel === '20%' && pui.wobbleStretchLabel === '10%' && pui.wobbleCompressLabel === '150 мс' && pui.wobbleReleaseLabel === '500 мс' && pui.wobbleTiltLabel === '6°' && pui.wobbleRandomLabel === '35%' && pui.wobbleTotal === '650 мс' && pui.resetWobbleDisabled === false, 'Подписи и полная длительность wobble пересчитались (650 мс)', { labels: [pui.wobbleSquashLabel, pui.wobbleStretchLabel, pui.wobbleCompressLabel, pui.wobbleReleaseLabel, pui.wobbleTiltLabel, pui.wobbleRandomLabel], total: pui.wobbleTotal, resetDisabled: pui.resetWobbleDisabled });
  check(pui.scrollHeight <= 600, 'Вкладка Wobble с изменёнными значениями не превышает 600 px', { h: pui.scrollHeight });
  await popup.screenshot(path.join(PREVIEW, 'popup-wobble.png'));

  await popup.evaluate(`document.getElementById('resetWobble').click()`);
  await sleep(500);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  pui = await popupUi(popup);
  check(storage.wobbleSquash === 30 && storage.wobbleStretch === 5 && storage.wobbleCompressMs === 90 && storage.wobbleReleaseMs === 270 && storage.wobbleTilt === 5 && storage.wobbleRandom === 50 && pui.wobbleTotal === '360 мс' && pui.wobbleSquashLabel === '30%' && pui.wobbleTiltLabel === '5°' && pui.wobbleRandomLabel === '50%' && pui.wobbleSquash === '30' && pui.resetWobbleDisabled === true, 'Кнопка «Сбросить» возвращает wobble по умолчанию (30%, 5%, 90 мс, 270 мс, 5°, 50%)', { squash: storage.wobbleSquash, stretch: storage.wobbleStretch, compress: storage.wobbleCompressMs, release: storage.wobbleReleaseMs, tilt: storage.wobbleTilt, random: storage.wobbleRandom, total: pui.wobbleTotal, resetDisabled: pui.resetWobbleDisabled });

  // Вкладка «Рука»: положение, размер, время «Pat», следование и своя гифка
  await popup.evaluate(`document.getElementById('tabHand').click()`);
  await sleep(350);
  pui = await popupUi(popup);
  check(pui.activeTab === 'hand' && pui.catPanelHidden === true && pui.handPanelHidden === false && pui.wobblePanelHidden === true && pui.scrollHeight <= 600, 'Вкладка «Рука» открывается, показывает настройки руки и помещается в 600 px', { activeTab: pui.activeTab, catHidden: pui.catPanelHidden, handHidden: pui.handPanelHidden, wobbleHidden: pui.wobblePanelHidden, h: pui.scrollHeight });
  check(pui.handXLabel === '-10%' && pui.handYLabel === '+20%' && pui.handSizeLabel === '62%' && pui.handAnimMs === '180' && pui.handAnimMsLabel === '180 мс' && pui.handFollow === '50' && pui.handFollowLabel === '50%' && pui.customHandName === 'Стандартная рука' && pui.resetHandGifHidden === true && pui.resetHandDisabled === true, 'Вкладка «Рука»: значения по умолчанию (−10%, +20%, 62%, 180 мс, следование 50%, стандартная рука)', { x: pui.handXLabel, y: pui.handYLabel, s: pui.handSizeLabel, a: pui.handAnimMsLabel, f: pui.handFollowLabel, hand: pui.customHandName, resetDisabled: pui.resetHandDisabled });

  await popup.evaluate(setRangeExpression('handAnimMs', '5000'));
  await sleep(420);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  pui = await popupUi(popup);
  check(storage.handAnimMs === 5000 && pui.handAnimMs === '5000' && pui.handAnimMsLabel === '5000 мс', 'Время «Pat» расширено вверх: 5000 мс сохраняется и отображается', { handAnimMs: storage.handAnimMs, label: pui.handAnimMsLabel });
  await popup.evaluate(setRangeExpression('handAnimMs', '50'));
  await sleep(420);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  pui = await popupUi(popup);
  check(storage.handAnimMs === 50 && pui.handAnimMs === '50' && pui.handAnimMsLabel === '50 мс', 'Время «Pat» расширено вниз: 50 мс сохраняется и отображается', { handAnimMs: storage.handAnimMs, label: pui.handAnimMsLabel });

  await popup.evaluate(setRangeExpression('handAnimMs', '700'));
  await sleep(420);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  pui = await popupUi(popup);
  st = await pageState(page1);
  check(storage.handAnimMs === 700 && pui.handAnimMs === '700' && pui.handAnimMsLabel === '700 мс' && pui.resetHandDisabled === false, 'Время анимации «Pat» 700 мс сохраняется и отображается в попапе', { handAnimMs: storage.handAnimMs, label: pui.handAnimMsLabel, resetDisabled: pui.resetHandDisabled });
  check(st.hand.styleW === `${roundPx(DEFAULT_OPTS.size * 0.62)}px` && st.hand.styleLeft === `${roundPx(DEFAULT_OPTS.size * (0.28 + DEFAULT_OPTS.handX / 100))}px`, 'Изменение времени «Pat» не сдвигает и не масштабирует руку', { w: st.hand.styleW, left: st.hand.styleLeft });

  await popup.evaluate(setRangeExpression('handFollow', '40'));
  await sleep(420);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  pui = await popupUi(popup);
  check(storage.handFollow === 40 && pui.handFollow === '40' && pui.handFollowLabel === '40%' && pui.resetHandDisabled === false, 'Следование руки за точкой картинки: 40% сохраняется и отображается', { handFollow: storage.handFollow, label: pui.handFollowLabel });

  // Своя гифка руки: неподдерживаемый файл
  await popup.uploadFile('#handFile', UPLOAD_BAD);
  await sleep(650);
  pui = await popupUi(popup);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  check(pui.noticeHidden === false && pui.notice.includes('Формат не поддерживается') && storage.customHandFrames === null && pui.customHandName === 'Стандартная рука' && pui.resetHandGifHidden === true, 'Неподдерживаемый файл гифки руки отклоняется с сообщением', { notice: pui.notice, frames: storage.customHandFrames, name: pui.customHandName });

  // Своя гифка руки: исходный GIF 112×112, 5 кадров по 60 мс
  await popup.uploadFile('#handFile', UPLOAD_HAND_GIF);
  storage = await waitForStorage(sw, (s) => Array.isArray(s.customHandFrames) && s.customHandFrames.length === 5 && Array.isArray(s.customHandDurations) && s.customHandDurations.length === 5, 12000);
  await sleep(700);
  pui = await popupUi(popup);
  uploadedHandFrames = storage.customHandFrames;
  uploadedHandDurations = storage.customHandDurations;
  const durationSum = Array.isArray(storage.customHandDurations) ? storage.customHandDurations.reduce((a, b) => a + b, 0) : 0;
  check(Array.isArray(storage.customHandFrames) && storage.customHandFrames.length === 5 && storage.customHandDurations.length === 5 && storage.customHandDurations.every((d) => d >= 40 && d <= 80) && durationSum === 300 && storage.customHandFrames.every((u) => u.startsWith('data:image/')) && storage.customHandName === 'HPv4TRTawAE3uv-.gif', 'Своя гифка руки декодирована в 5 кадров с задержками по ~60 мс (суммарно 300 мс) и сохранена', { frames: storage.customHandFrames && storage.customHandFrames.length, durations: storage.customHandDurations, sum: durationSum, name: storage.customHandName, prefix: String(storage.customHandFrames && storage.customHandFrames[0]).slice(0, 24) });
  check(pui.customHandName.includes('HPv4TRTawAE3uv-.gif') && pui.customHandName.includes('5 кадров') && pui.resetHandGifHidden === false && pui.noticeHidden === true && pui.scrollHeight <= 600, 'Попап показывает имя своей гифки, число кадров, кнопку «Стандарт» и помещается в 600 px', { name: pui.customHandName, resetHidden: pui.resetHandGifHidden, noticeHidden: pui.noticeHidden, h: pui.scrollHeight });
  await popup.screenshot(path.join(PREVIEW, 'popup-hand.png'));

  await popup.evaluate(`document.getElementById('resetHandGif').click()`);
  await sleep(500);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  pui = await popupUi(popup);
  check(storage.customHandFrames === null && Array.isArray(storage.customHandDurations) && storage.customHandDurations.length === 0 && storage.customHandName === '' && pui.customHandName === 'Стандартная рука' && pui.resetHandGifHidden === true && pui.noticeHidden === true, 'Кнопка «Стандарт» возвращает стандартную руку', { frames: storage.customHandFrames, durations: storage.customHandDurations, name: storage.customHandName, hint: pui.customHandName, resetHidden: pui.resetHandGifHidden });

  await popup.evaluate(`document.getElementById('resetHand').click()`);
  await sleep(500);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  pui = await popupUi(popup);
  check(storage.handX === -10 && storage.handY === 20 && storage.handScale === 62 && storage.handAnimMs === 180 && storage.handFollow === 50 && pui.handX === '-10' && pui.handXLabel === '-10%' && pui.handY === '20' && pui.handYLabel === '+20%' && pui.handAnimMs === '180' && pui.handAnimMsLabel === '180 мс' && pui.handFollow === '50' && pui.handFollowLabel === '50%' && pui.resetHandDisabled === true, 'Сброс на вкладке «Рука» возвращает время «Pat» (180 мс), следование (50%) и смещения (−10% / +20%)', { handX: storage.handX, handY: storage.handY, handScale: storage.handScale, handAnimMs: storage.handAnimMs, handFollow: storage.handFollow, label: pui.handAnimMsLabel, follow: pui.handFollowLabel, resetDisabled: pui.resetHandDisabled });

  await popup.evaluate(`document.getElementById('tabCat').click()`);
  await sleep(350);
  pui = await popupUi(popup);
  check(pui.activeTab === 'cat' && pui.catPanelHidden === false && pui.handPanelHidden === true && pui.wobblePanelHidden === true, 'Вкладка «Кот» возвращает основные настройки', { activeTab: pui.activeTab, catHidden: pui.catPanelHidden, handHidden: pui.handPanelHidden, wobbleHidden: pui.wobblePanelHidden });

  // Слайдеры громкости и размера
  await popup.evaluate(`(() => {
    const v = document.getElementById('volume'); v.value = '35'; v.dispatchEvent(new Event('input', { bubbles: true }));
    const s = document.getElementById('size'); s.value = '400'; s.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`);
  await sleep(500);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  pui = await popupUi(popup);
  st = await pageState(page1);
  check(approx(storage.volume, 0.35, 1e-9) && storage.size === 400 && pui.volumeLabel === '35%' && pui.sizeLabel === '400 px', 'Слайдеры: громкость 35%, размер 400 px сохранены', { volume: storage.volume, size: storage.size, pui: { v: pui.volumeLabel, s: pui.sizeLabel } });
  check(approx(st.wrap.w, 400, 0.6) && approx(st.wrap.h, 400 * 889 / 1364, 0.8), 'Размер картинки на странице обновился на 400 px', st.wrap);
  check(st.hand.styleW === `${roundPx(400 * 0.62)}px` && st.hand.styleH === `${roundPx(400 * 0.62)}px` && st.hand.styleLeft === `${roundPx(400 * (0.28 + DEFAULT_OPTS.handX / 100))}px` && st.hand.styleTop === `${roundPx(400 * (-0.31 + DEFAULT_OPTS.handY / 100))}px`, 'Рука масштабируется вместе с картинкой (размер 400, смещения по умолчанию)', { w: st.hand.styleW, left: st.hand.styleLeft, top: st.hand.styleTop });
  check(st.hitbox.x >= -0.5 && st.hitbox.y >= -0.5 && st.hitbox.x + st.hitbox.w <= st.vw + 1 && st.hitbox.y + st.hitbox.h <= st.vh + 1, 'После увеличения хитбокс остался в окне', { hitbox: st.hitbox, wrap: st.wrap, vw: st.vw, vh: st.vh });

  // Границы нажатия (квадратный хитбокс по центру)
  await popup.evaluate(setRangeExpression('hitboxPercent', '80'));
  await sleep(450);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  pui = await popupUi(popup);
  st = await pageState(page1);
  check(storage.hitboxPercent === 80 && pui.hitboxPercent === '80' && pui.hitboxPercentLabel === '80%', 'Ползунок «Границы нажатия» сохраняет 80%', { hitboxPercent: storage.hitboxPercent, label: pui.hitboxPercentLabel });
  check(approx(st.hitbox.w, 320, 1) && approx(st.hitbox.h, 320, 1) && approx(st.hitbox.cx, st.wrap.x + st.wrap.w / 2, 1) && approx(st.hitbox.cy, st.wrap.y + st.wrap.h / 2, 1), 'Хитбокс 80% при картинке 400 px: квадрат 320×320 ровно по центру', { hitbox: st.hitbox, center: { x: st.wrap.x + st.wrap.w / 2, y: st.wrap.y + st.wrap.h / 2 } });
  check(st.hitbox.visible === true, 'При изменении границ нажатия на странице на время показывается контур хитбокса', { visible: st.hitbox.visible });
  await popup.evaluate(setRangeExpression('hitboxPercent', '100'));
  await sleep(450);
  st = await pageState(page1);
  check(approx(st.hitbox.w, 400, 1) && approx(st.hitbox.h, 400, 1), 'Возврат границ на 100%: хитбокс снова 400×400', { hitbox: st.hitbox });

  // Разброс тона
  await popup.evaluate(setRangeExpression('pitch', '5'));
  await sleep(400);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  pui = await popupUi(popup);
  check(storage.pitchRange === 5 && pui.pitch === '5' && pui.pitchLabel === '±5 пт', 'Ползунок разброса тона сохраняет значение ±5 полутонов', { pitchRange: storage.pitchRange, pitch: pui.pitch, label: pui.pitchLabel });
  await popup.evaluate(setRangeExpression('pitch', '2'));
  await sleep(350);

  // Положение руки
  await popup.evaluate(setRangeExpression('handX', '15'));
  await popup.evaluate(setRangeExpression('handY', '-10'));
  await sleep(500);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  pui = await popupUi(popup);
  st = await pageState(page1);
  check(storage.handX === 15 && storage.handY === -10 && pui.handXLabel === '+15%' && pui.handYLabel === '-10%' && pui.resetHandDisabled === false, 'Слайдеры положения руки сохраняют смещения (+15% / −10%)', { handX: storage.handX, handY: storage.handY, xLabel: pui.handXLabel, yLabel: pui.handYLabel });
  const expHand400 = {
    size: roundPx(400 * 0.62),
    left: roundPx(400 * (0.28 + 0.15)),
    top: roundPx(400 * (-0.31 - 0.10))
  };
  check(st.hand.styleW === `${expHand400.size}px` && st.hand.styleLeft === `${expHand400.left}px` && st.hand.styleTop === `${expHand400.top}px`, 'Рука на странице сместилась относительно кота по настройкам', { actual: { w: st.hand.styleW, left: st.hand.styleLeft, top: st.hand.styleTop }, expHand400 });

  // Меняем размер при ненулевых смещениях руки — рука должна следовать за картинкой
  await sw.evaluate(() => chrome.storage.local.set({ size: 260 }));
  await sleep(500);
  pui = await popupUi(popup);
  st = await pageState(page1);
  const expHand260 = {
    size: roundPx(260 * 0.62),
    left: roundPx(260 * (0.28 + 0.15)),
    top: roundPx(260 * (-0.31 - 0.10))
  };
  check(approx(st.wrap.w, 260, 0.6) && pui.size === '260' && pui.sizeLabel === '260 px', 'Размер 260 px применяется на лету и обновляется в попапе', { w: st.wrap.w, size: pui.size, sizeLabel: pui.sizeLabel });
  check(st.hand.styleW === `${expHand260.size}px` && st.hand.styleLeft === `${expHand260.left}px` && st.hand.styleTop === `${expHand260.top}px`, 'При изменении размера рука следует за котом с учётом смещений', { actual: { w: st.hand.styleW, left: st.hand.styleLeft, top: st.hand.styleTop }, expHand260 });

  // Сброс положения руки
  await popup.evaluate(`document.getElementById('resetHand').click()`);
  await sleep(450);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  pui = await popupUi(popup);
  st = await pageState(page1);
  check(storage.handX === -10 && storage.handY === 20 && pui.handX === '-10' && pui.handXLabel === '-10%' && pui.handY === '20' && pui.handYLabel === '+20%' && pui.resetHandDisabled === true, 'Кнопка «Сбросить» возвращает руку в исходное положение (−10% / +20%)', { handX: storage.handX, handY: storage.handY, xLabel: pui.handXLabel, yLabel: pui.handYLabel, disabled: pui.resetHandDisabled });
  check(st.hand.styleLeft === `${roundPx(260 * (0.28 + DEFAULT_OPTS.handX / 100))}px` && st.hand.styleTop === `${roundPx(260 * (-0.31 + DEFAULT_OPTS.handY / 100))}px`, 'После сброса рука стоит по умолчанию относительно головы (размер 260)', { left: st.hand.styleLeft, top: st.hand.styleTop });

  // Нижняя граница вертикального смещения (+80%) для портретных картинок
  await popup.evaluate(setRangeExpression('handY', '80'));
  await sleep(450);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  pui = await popupUi(popup);
  st = await pageState(page1);
  check(storage.handY === 80 && pui.handYLabel === '+80%' && st.hand.styleTop === `${roundPx(260 * (-0.31 + 0.80))}px`, 'Вертикальное смещение руки можно увеличить до +80% (для портретных картинок)', { handY: storage.handY, label: pui.handYLabel, top: st.hand.styleTop });
  await popup.evaluate(`document.getElementById('resetHand').click()`);
  await sleep(450);

  // Размер руки: 100% и 80% от ширины картинки
  await popup.evaluate(setRangeExpression('handSize', '100'));
  await sleep(450);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  pui = await popupUi(popup);
  st = await pageState(page1);
  check(storage.handScale === 100 && pui.handSize === '100' && pui.handSizeLabel === '100%' && pui.resetHandDisabled === false, 'Слайдер «Размер» руки сохраняет 100% и активирует сброс', { handScale: storage.handScale, label: pui.handSizeLabel, resetDisabled: pui.resetHandDisabled });
  check(st.hand.styleW === `${roundPx(260 * 1.0)}px` && st.hand.styleH === `${roundPx(260 * 1.0)}px` && st.hand.styleLeft === `${roundPx(260 * (0.28 + DEFAULT_OPTS.handX / 100))}px` && st.hand.styleTop === `${roundPx(260 * (-0.31 + DEFAULT_OPTS.handY / 100))}px`, 'Размер руки 100% применяется на странице, якорь руки не смещается', { actual: { w: st.hand.styleW, h: st.hand.styleH, left: st.hand.styleLeft, top: st.hand.styleTop } });

  await popup.evaluate(setRangeExpression('handX', '10'));
  await popup.evaluate(setRangeExpression('handSize', '80'));
  await sleep(450);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  st = await pageState(page1);
  check(storage.handX === 10 && storage.handScale === 80 && st.hand.styleW === `${roundPx(260 * 0.8)}px` && st.hand.styleLeft === `${roundPx(260 * 0.38)}px`, 'Размер руки 80% работает вместе со смещением', { handX: storage.handX, handScale: storage.handScale, w: st.hand.styleW, left: st.hand.styleLeft });

  await sw.evaluate(() => chrome.storage.local.set({ size: 400 }));
  await sleep(450);
  st = await pageState(page1);
  check(approx(st.wrap.w, 400, 0.6) && st.hand.styleW === `${roundPx(400 * 0.8)}px` && st.hand.styleLeft === `${roundPx(400 * 0.38)}px` && st.hand.styleTop === `${roundPx(400 * (-0.31 + DEFAULT_OPTS.handY / 100))}px`, 'При изменении размера картинки рука сохраняет свой процент размера и смещение', { wrapW: st.wrap.w, hand: { w: st.hand.styleW, left: st.hand.styleLeft, top: st.hand.styleTop } });

  await popup.evaluate(`document.getElementById('resetHand').click()`);
  await sleep(450);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  pui = await popupUi(popup);
  st = await pageState(page1);
  check(storage.handX === -10 && storage.handY === 20 && storage.handScale === 62 && pui.handSize === '62' && pui.handSizeLabel === '62%' && pui.resetHandDisabled === true && st.hand.styleW === `${roundPx(400 * 0.62)}px`, 'Сброс возвращает и положение (−10% / +20%), и размер руки (62%)', { handX: storage.handX, handY: storage.handY, handScale: storage.handScale, sizeLabel: pui.handSizeLabel, w: st.hand.styleW });

  await sleep(250);
  await sleep(350);
  await popup.evaluate('window.close()');
  await closePopupTargets(browser);
  await sleep(250);

  // ======================= Фаза 2: хитбокс, wobble, рука, клики =============
  await page1.bringToFront();
  st = await pageState(page1);

  // --- Хитбокс: клики вне квадрата проходят на сайт -------------------------
  await sw.evaluate(() => chrome.storage.local.set({ hitboxPercent: 40, clicks: 0, handAnimMs: 300, wobbleRandom: 0 }));
  await sleep(450);
  st = await pageState(page1);
  const expSide = roundPx(400 * 0.4); // 160
  check(approx(st.hitbox.w, expSide, 1) && approx(st.hitbox.h, expSide, 1) && approx(st.hitbox.cx, st.wrap.x + st.wrap.w / 2, 1) && approx(st.hitbox.cy, st.wrap.y + st.wrap.h / 2, 1), 'Хитбокс 40%: квадрат 160×160 по центру картинки 400×260', { hitbox: st.hitbox, wrap: st.wrap });
  // Рамки перемещения = рамки хитбокса: тянем к левому верхнему углу, затем проверяем правый нижний
  await installHandObserver(page1);
  await resetHandLog(page1);
  const hitboxStart = { x: st.wrap.x + st.wrap.w / 2, y: st.wrap.y + st.wrap.h / 2 };
  await page1.mouse.move(hitboxStart.x, hitboxStart.y);
  await page1.mouse.down();
  await page1.mouse.move(2, 2, { steps: 8 });
  await page1.mouse.up();
  await sleep(450);
  st = await pageState(page1);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  const cornerDx = (st.wrap.w - st.hitbox.w) / 2;
  const cornerDy = (st.wrap.h - st.hitbox.h) / 2;
  check(storage.posX < 0.01 && storage.posY < 0.01 && st.hitbox.x >= -1 && st.hitbox.y >= -1 && st.hitbox.x <= 1.5 && st.hitbox.y <= 1.5 && st.wrap.x < -50 && st.wrap.y < -30 && approx(st.wrap.x, -cornerDx, 1.5) && approx(st.wrap.y, -cornerDy, 1.5), 'Перетаскивание в левый верхний угол: упирается хитбокс (0,0), а картинка выступает за край окна', { hitbox: { x: st.hitbox.x, y: st.hitbox.y }, wrap: { x: st.wrap.x, y: st.wrap.y }, expectedOverhang: { x: -cornerDx, y: -cornerDy }, pos: { x: storage.posX, y: storage.posY } });
  await sw.evaluate(() => chrome.storage.local.set({ posX: 1, posY: 1 }));
  await sleep(450);
  st = await pageState(page1);
  check(approx(st.hitbox.x + st.hitbox.w, st.vw, 1.5) && approx(st.hitbox.y + st.hitbox.h, st.vh, 1.5) && st.wrap.x + st.wrap.w > st.vw + 50 && st.wrap.y + st.wrap.h > st.vh + 20, 'Правый нижний угол: хитбокс упирается в правый нижний край окна, картинка может выступать за него', { hitboxRight: st.hitbox.x + st.hitbox.w, hitboxBottom: st.hitbox.y + st.hitbox.h, vw: st.vw, vh: st.vh, wrapRight: st.wrap.right, wrapBottom: st.wrap.bottom });
  await sw.evaluate(() => chrome.storage.local.set({ posX: 0.72, posY: 0.55, clicks: 0 }));
  await sleep(450);
  st = await pageState(page1);
  check(st.hitbox.x >= -0.5 && st.hitbox.y >= -0.5 && st.hitbox.x + st.hitbox.w <= st.vw + 1 && st.hitbox.y + st.hitbox.h <= st.vh + 1, 'После возврата позиции хитбокс снова целиком в пределах окна', { hitbox: st.hitbox, vw: st.vw, vh: st.vh });

  const passPoint = { x: st.wrap.x + 20, y: st.wrap.y + st.wrap.h / 2 };
  await page1.evaluate(({ x, y }) => {
    const btn = document.createElement('button');
    btn.id = 'underTestBtn';
    btn.textContent = 'under';
    btn.style.cssText = `position:fixed;left:${x - 18}px;top:${y - 10}px;width:36px;height:36px;z-index:10;padding:0;margin:0;border:0;opacity:0.01;`;
    window.__underClicks = 0;
    btn.addEventListener('click', () => { window.__underClicks += 1; });
    document.body.appendChild(btn);
  }, passPoint);
  await installHandObserver(page1);
  await resetHandLog(page1);
  await page1.mouse.click(passPoint.x, passPoint.y);
  await sleep(350);
  let underClicks = await page1.evaluate(() => window.__underClicks);
  let logHitbox = await getHandLog(page1);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  st = await pageState(page1);
  check(underClicks === 1 && storage.clicks === 0 && logHitbox.length === 0 && st.hand.hidden === true && !st.img.className.includes('pat-squish'), 'Клик по картинке вне хитбокса не считается pat и проходит на элемент сайта под ним', { underClicks, clicks: storage.clicks, log: logHitbox.length, handHidden: st.hand.hidden, cls: st.img.className });
  await page1.mouse.click(st.wrap.x + st.wrap.w / 2, st.wrap.y + st.wrap.h / 2);
  await sleep(100);
  const hitIn = await pageState(page1);
  await sleep(600);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  underClicks = await page1.evaluate(() => window.__underClicks);
  check(hitIn.hand.hidden === false && storage.clicks === 1 && underClicks === 1, 'Клик внутри хитбокса считается pat и не доходит до кнопки под ним', { handHidden: hitIn.hand.hidden, clicks: storage.clicks, underClicks });
  await page1.evaluate(() => { const b = document.getElementById('underTestBtn'); if (b) b.remove(); });
  await sw.evaluate(() => chrome.storage.local.set({ hitboxPercent: 100, clicks: 0, handAnimMs: 300, wobbleRandom: 0, wobbleTilt: 0 }));
  await sleep(450);

  // Wobble с нестандартными параметрами: сила сжатия 20%, отскок 10%, 120 мс + 240 мс = 360 мс, без случайности
  await sw.evaluate(() => chrome.storage.local.set({ wobbleSquash: 20, wobbleStretch: 10, wobbleCompressMs: 120, wobbleReleaseMs: 240, wobbleTilt: 0, wobbleRandom: 0, handAnimMs: 300, clicks: 0 }));
  await sleep(450);
  const wobbleClick = await catCenter(page1);
  await page1.mouse.click(wobbleClick.x, wobbleClick.y);
  await sleep(60);
  const wobbleInfo = await page1.evaluate(() => {
    const sr = document.querySelector('#pat-the-cat-root').shadowRoot;
    const img = sr.querySelector('.pat-cat-img');
    const cs = getComputedStyle(img);
    const anims = img.getAnimations();
    const anim = anims[0];
    return {
      cls: img.className, name: cs.animationName, duration: cs.animationDuration, transform: cs.transform, origin: cs.transformOrigin, anims: anims.length,
      originX: parseFloat(cs.transformOrigin.split(' ')[0]) || 0, originY: parseFloat(cs.transformOrigin.split(' ')[1]) || 0,
      keyframes: anim ? anim.effect.getKeyframes().map((k) => ({ offset: k.offset, transform: k.transform, easing: k.easing })) : [],
      timing: anim ? anim.effect.getTiming() : null,
      wrap: (() => { const r = sr.querySelector('.pat-cat').getBoundingClientRect(); return { w: r.width, h: r.height }; })()
    };
  });
  const kf = wobbleInfo.keyframes;
  check(wobbleInfo.cls.includes('pat-squish') && wobbleInfo.name === 'pat-squish' && wobbleInfo.anims === 1 && wobbleInfo.timing && wobbleInfo.timing.duration === 360 && wobbleInfo.duration === '0.36s', 'Wobble: длительность анимации равна времени сжатия + разжатия (120 + 240 = 360 мс)', { duration: wobbleInfo.duration, timing: wobbleInfo.timing, anims: wobbleInfo.anims });
  check(kf.length === 5 && kf[0].transform === 'scale(1)' && kf[1].transform === 'scale(1.15, 0.8)' && kf[2].transform === 'scale(0.945, 1.1)' && kf[3].transform === 'scale(1.035, 0.97)' && kf[4].transform === 'scale(1)', 'Wobble: сила сжатия 20% и отскока 10% формируют нужные кадры (1.15×0.8 → 0.945×1.1 → 1.035×0.97)', kf.map((k) => k.transform));
  check(approx(kf[1].offset, 120 / 360, 0.004) && approx(kf[2].offset, (120 + 0.36 * 240) / 360, 0.004) && approx(kf[3].offset, (120 + 0.7 * 240) / 360, 0.004), 'Wobble: время сжатия и разжатия определяют моменты фаз (33%, 57%, 80%)', kf.map((k) => Number(k.offset.toFixed(4))));
  check(wobbleInfo.transform !== 'none' && !wobbleInfo.transform.startsWith('matrix(1, 0, 0, 1'), 'Wobble: в момент клика картинка реально деформирована', { transform: wobbleInfo.transform });
  check(approx(wobbleInfo.originX, wobbleInfo.wrap.w / 2, 1) && approx(wobbleInfo.originY, wobbleInfo.wrap.h, 1), 'Wobble: сжатие идёт к нижнему краю по центру', { origin: wobbleInfo.origin, wrap: wobbleInfo.wrap });
  await sleep(600);
  st = await pageState(page1);
  check(!st.img.className.includes('pat-squish') && st.img.animationName === 'none' && st.hand.hidden === true, 'Wobble: по окончании (360 мс + запас) класс снимается, картинка в исходном размере', { cls: st.img.className, anim: st.img.animationName });

  // Wobble в обратную сторону: отрицательные силы и наклон в стороны (случайность 0)
  await sw.evaluate(() => chrome.storage.local.set({ clicks: 0, wobbleSquash: -20, wobbleStretch: -10, wobbleCompressMs: 100, wobbleReleaseMs: 200, wobbleTilt: 8, wobbleRandom: 0, handAnimMs: 300 }));
  await sleep(450);
  const negClick = await catCenter(page1);
  await page1.mouse.click(negClick.x, negClick.y);
  await sleep(55);
  const negInfo = await page1.evaluate(() => {
    const sr = document.querySelector('#pat-the-cat-root').shadowRoot;
    const img = sr.querySelector('.pat-cat-img');
    const anims = img.getAnimations();
    const anim = anims[0];
    return {
      cls: img.className, anims: anims.length,
      timing: anim ? anim.effect.getTiming() : null,
      keyframes: anim ? anim.effect.getKeyframes().map((k) => ({ offset: k.offset, transform: k.transform })) : []
    };
  });
  const kfNeg = negInfo.keyframes;
  check(negInfo.cls.includes('pat-squish') && negInfo.anims === 1 && negInfo.timing.duration === 300, 'Wobble: отрицательные силы и наклон работают, длительность 100 + 200 = 300 мс', { duration: negInfo.timing && negInfo.timing.duration, cls: negInfo.cls });
  check(kfNeg.length === 5 && kfNeg[1].transform === 'scale(0.85, 1.2)' && kfNeg[2].transform === 'scale(1.055, 0.9) rotate(8deg)' && kfNeg[3].transform === 'scale(0.965, 1.03) rotate(-4.4deg)', 'Wobble в обе стороны: отрицательные силы меняют направление, наклон 8° качает картинку вправо-влево', kfNeg.map((k) => k.transform));
  await sleep(600);
  st = await pageState(page1);
  check(!st.img.className.includes('pat-squish') && st.hand.hidden === true, 'Wobble с отрицательными силами и наклоном завершается корректно', { cls: st.img.className });

  // Рука следует за точкой на сжимающейся/наклоняющейся картинке (только позицией, без поворотов)
  await sw.evaluate(() => chrome.storage.local.set({ clicks: 0, wobbleSquash: 20, wobbleStretch: 10, wobbleCompressMs: 300, wobbleReleaseMs: 1000, wobbleTilt: 10, wobbleRandom: 0, handAnimMs: 300, handFollow: 100, hitboxPercent: 100, customHandFrames: null, customHandDurations: [] }));
  await sleep(450);
  st = await pageState(page1);
  const followBase = {
    left: parseFloat(st.hand.styleLeft),
    top: parseFloat(st.hand.styleTop),
    size: parseFloat(st.hand.styleW),
    wrapW: st.wrap.w,
    wrapH: st.wrap.h
  };
  followBase.anchorX = followBase.left + followBase.size / 2;
  followBase.anchorY = followBase.top + followBase.size / 2;
  const readHandFollow = () => page1.evaluate(() => {
    const sr = document.querySelector('#pat-the-cat-root').shadowRoot;
    const img = sr.querySelector('.pat-cat-img');
    const hand = sr.querySelector('.pat-hand');
    const cs = getComputedStyle(img);
    const m = new DOMMatrixReadOnly(cs.transform);
    const hs = getComputedStyle(hand);
    return {
      matrix: { a: m.a, b: m.b, c: m.c, d: m.d, e: m.e, f: m.f },
      transform: cs.transform,
      handLeft: parseFloat(hand.style.left),
      handTop: parseFloat(hand.style.top),
      handTransform: hs.transform,
      inlineTransform: hand.style.transform,
      handW: parseFloat(hand.style.width),
      handH: parseFloat(hand.style.height),
      anims: img.getAnimations().length
    };
  });
  const followClick = await catCenter(page1);
  await page1.mouse.click(followClick.x, followClick.y);
  await sleep(50);
  await page1.evaluate(() => { const img = document.querySelector('#pat-the-cat-root').shadowRoot.querySelector('.pat-cat-img'); const a = img.getAnimations()[0]; a.pause(); a.currentTime = 300; });
  await sleep(90);
  const followSquash = await readHandFollow();
  const fx = followBase.anchorX - followBase.wrapW / 2;
  const fy = followBase.anchorY - followBase.wrapH;
  const expSquashLeft = followBase.wrapW / 2 + followSquash.matrix.a * fx + followSquash.matrix.c * fy + followSquash.matrix.e - followBase.size / 2;
  const expSquashTop = followBase.wrapH + followSquash.matrix.b * fx + followSquash.matrix.d * fy + followSquash.matrix.f - followBase.size / 2;
  check(approx(followSquash.matrix.a, 1.15, 0.01) && approx(followSquash.matrix.d, 0.8, 0.01) && approx(followSquash.handLeft, expSquashLeft, 1.3) && approx(followSquash.handTop, expSquashTop, 1.3), 'Рука следует за точкой картинки при сжатии: смещается вниз вместе с центром картинки', { hand: { left: followSquash.handLeft, top: followSquash.handTop }, expected: { left: expSquashLeft, top: expSquashTop }, base: followBase, matrix: followSquash.matrix });
  check(followSquash.handTop - followBase.top > 30 && followSquash.handTransform === 'none' && followSquash.inlineTransform === '' && approx(followSquash.handW, followBase.size, 0.01) && approx(followSquash.handH, followBase.size, 0.01), 'При сжатии рука заметно опускается, но сама не сжимается и не поворачивается', { movedDown: followSquash.handTop - followBase.top, handTransform: followSquash.handTransform, size: [followSquash.handW, followSquash.handH] });

  await page1.evaluate(() => { const img = document.querySelector('#pat-the-cat-root').shadowRoot.querySelector('.pat-cat-img'); const a = img.getAnimations()[0]; a.currentTime = 300 + 0.36 * 1000; });
  await sleep(90);
  const followTilt = await readHandFollow();
  const expTiltLeft = followBase.wrapW / 2 + followTilt.matrix.a * fx + followTilt.matrix.c * fy + followTilt.matrix.e - followBase.size / 2;
  const expTiltTop = followBase.wrapH + followTilt.matrix.b * fx + followTilt.matrix.d * fy + followTilt.matrix.f - followBase.size / 2;
  check(Math.abs(followTilt.matrix.b) > 0.05 && Math.abs(followTilt.matrix.c) > 0.05 && approx(followTilt.handLeft, expTiltLeft, 1.3) && approx(followTilt.handTop, expTiltTop, 1.3), 'При наклоне картинки рука следует за точкой по дуге (позиция меняется и по X, и по Y)', { hand: { left: followTilt.handLeft, top: followTilt.handTop }, expected: { left: expTiltLeft, top: expTiltTop }, matrix: followTilt.matrix });
  check(Math.abs(followTilt.handLeft - followSquash.handLeft) > 10 && followTilt.handTransform === 'none' && followTilt.inlineTransform === '' && approx(followTilt.handW, followBase.size, 0.01), 'Рука следует за наклоном только позицией: без rotate и scale, размер не меняется', { shiftX: followTilt.handLeft - followSquash.handLeft, handTransform: followTilt.handTransform, handW: followTilt.handW });

  // Настройка «Следование»: 0% — рука стоит на месте, 50% — половина пути до точки
  await sw.evaluate(() => chrome.storage.local.set({ handFollow: 0 }));
  await sleep(100);
  const followZero = await readHandFollow();
  check(approx(followZero.handLeft, followBase.left, 0.3) && approx(followZero.handTop, followBase.top, 0.3) && followZero.handTransform === 'none', 'Следование 0%: при сжатой и наклонённой картинке рука остаётся на месте', { hand: { left: followZero.handLeft, top: followZero.handTop }, base: { left: followBase.left, top: followBase.top } });
  await sw.evaluate(() => chrome.storage.local.set({ handFollow: 50 }));
  await sleep(100);
  const followHalf = await readHandFollow();
  const expHalfLeft = followBase.left + 0.5 * (expTiltLeft - followBase.left);
  const expHalfTop = followBase.top + 0.5 * (expTiltTop - followBase.top);
  check(approx(followHalf.handLeft, expHalfLeft, 1.3) && approx(followHalf.handTop, expHalfTop, 1.3) && followHalf.handTransform === 'none' && approx(followHalf.handW, followBase.size, 0.01), 'Следование 50%: рука проходит ровно половину пути до преобразованной точки', { hand: { left: followHalf.handLeft, top: followHalf.handTop }, expected: { left: expHalfLeft, top: expHalfTop } });

  await sleep(1100);
  st = await pageState(page1);
  check(parseFloat(st.hand.styleLeft) === followBase.left && parseFloat(st.hand.styleTop) === followBase.top && !st.img.className.includes('pat-squish') && st.hand.hidden === true, 'После окончания wobble рука возвращается в исходную точку и скрыта', { left: parseFloat(st.hand.styleLeft), top: parseFloat(st.hand.styleTop), base: followBase, cls: st.img.className, hidden: st.hand.hidden });
  await sw.evaluate(() => chrome.storage.local.set({ clicks: 0, wobbleSquash: 10, wobbleStretch: 5, wobbleCompressMs: 90, wobbleReleaseMs: 270, wobbleTilt: 0, wobbleRandom: 0, handFollow: 100 }));
  await sleep(450);

  // Своя гифка руки: воспроизведение 5 кадров с задержками из гифки
  await sw.evaluate(({ frames, durations }) => chrome.storage.local.set({ clicks: 0, handAnimMs: 300, handFollow: 100, customHandFrames: frames, customHandDurations: durations, customHandName: 'HPv4TRTawAE3uv-.gif', wobbleSquash: 10, wobbleStretch: 5, wobbleCompressMs: 90, wobbleReleaseMs: 270, wobbleTilt: 0, wobbleRandom: 0 }), { frames: uploadedHandFrames, durations: uploadedHandDurations });
  await sleep(550);
  await installHandObserver(page1);
  await resetHandLog(page1);
  const customHandClick = await catCenter(page1);
  await page1.mouse.click(customHandClick.x, customHandClick.y);
  await sleep(100);
  st = await pageState(page1);
  const customHandMid = { src: st.hand.src, srcIsData: st.hand.srcIsData, nw: st.hand.nw, nh: st.hand.nh };
  await sleep(500);
  const customHandLog = analyzeHandLog(await getHandLog(page1));
  const customHandGaps = [];
  for (let i = 1; i < customHandLog.visible.length; i++) customHandGaps.push(Math.round(customHandLog.visible[i].t - customHandLog.visible[i - 1].t));
  st = await pageState(page1);
  check(customHandLog.visible.length === 5 && customHandLog.visible.every((e) => e.src === 'custom') && new Set(customHandLog.dataSrcs).size === 5 && customHandMid.src === 'custom' && customHandMid.srcIsData === true, 'Своя гифка руки: показаны 5 разных кадров из гифки (data URL)', { frames: customHandLog.frames, unique: new Set(customHandLog.dataSrcs).size, mid: customHandMid });
  check(customHandMid.nw === 480 && customHandMid.nh === 480, 'Кадры своей гифки приведены к квадрату 480×480', customHandMid);
  check(customHandLog.hideTime !== null && customHandLog.hideTime - customHandLog.firstShow >= 260 && customHandLog.hideTime - customHandLog.firstShow <= 430 && customHandGaps.length === 4 && customHandGaps.every((g) => g >= 35 && g <= 110), 'Своя гифка руки: 5 кадров по ~60 мс, общая длительность ~300 мс', { duration: customHandLog.hideTime - customHandLog.firstShow, gaps: customHandGaps });
  check(st.hand.hidden === true && !st.img.className.includes('pat-squish'), 'После своей гифки руки рука скрыта, wobble завершён', { handHidden: st.hand.hidden, cls: st.img.className });
  await sw.evaluate(() => chrome.storage.local.set({ customHandFrames: null, customHandDurations: [], customHandName: '', clicks: 0 }));
  await sleep(450);

  // Случайность wobble: при 100% каждый pat получает другие силы, наклон и длительности
  await sw.evaluate(() => chrome.storage.local.set({ clicks: 0, wobbleSquash: 20, wobbleStretch: 10, wobbleCompressMs: 100, wobbleReleaseMs: 200, wobbleTilt: 8, wobbleRandom: 100, handAnimMs: 300 }));
  await sleep(450);
  const randomCenter = await catCenter(page1);
  const randomSamples = [];
  for (let i = 0; i < 16; i++) {
    await page1.mouse.click(randomCenter.x, randomCenter.y);
    await sleep(45);
    const sample = await page1.evaluate(() => {
      const sr = document.querySelector('#pat-the-cat-root').shadowRoot;
      const img = sr.querySelector('.pat-cat-img');
      const anim = img.getAnimations()[0];
      if (!anim) return null;
      return { duration: anim.effect.getTiming().duration, kf: anim.effect.getKeyframes().map((k) => k.transform) };
    });
    randomSamples.push(sample);
    await sleep(85);
  }
  await sleep(650);
  const sampleDur = randomSamples.map((s) => (s ? s.duration : null));
  const sampleSquashY = randomSamples.map((s) => {
    if (!s || !s.kf[1]) return null;
    const m = /^scale\(([-\d.]+), ([-\d.]+)\)$/.exec(s.kf[1]);
    return m ? parseFloat(m[2]) : null;
  });
  const sampleTilts = randomSamples.map((s) => {
    if (!s || !s.kf[2]) return null;
    const m = /rotate\((-?[\d.]+)deg\)/.exec(s.kf[2]);
    return m ? parseFloat(m[1]) : null;
  });
  const tiltSigns = new Set(sampleTilts.filter((t) => t !== null).map((t) => (t > 0 ? '+' : '-')));
  check(randomSamples.every((s) => s && s.kf.length === 5), 'Случайность wobble: все 16 pat получают полноценную 5-кадровую анимацию', randomSamples.map((s) => (s ? s.kf.length : null)));
  check(sampleDur.every((d) => d >= 150 && d <= 450) && new Set(sampleDur).size >= 4, 'Случайность 100%: длительность каждого pat случайна в пределах ±50% (150–450 мс для базы 300 мс)', sampleDur);
  check(sampleSquashY.every((v) => v !== null && v >= 0.7 && v <= 0.9) && new Set(sampleSquashY.map((v) => v.toFixed(3))).size >= 4, 'Случайность 100%: сила сжатия каждого pat варьируется (scaleY от 0.70 до 0.90 при базе 20%)', sampleSquashY.map((v) => (v === null ? null : Number(v.toFixed(3)))));
  check(sampleTilts.every((t) => t !== null && Math.abs(t) >= 4 && Math.abs(t) <= 12) && tiltSigns.size === 2, 'Случайность 100%: наклон каждый раз разный по силе и стороне (от 4° до 12° в обе стороны)', sampleTilts.map((t) => (t === null ? null : Number(t.toFixed(2)))));
  st = await pageState(page1);
  check(st.hand.hidden === true && !st.img.className.includes('pat-squish'), 'После серии случайных wobble рука и анимация завершены', { handHidden: st.hand.hidden, cls: st.img.className });

  // Возвращаем стандартный wobble; проверяем настраиваемое время анимации руки «Pat» (700 мс)
  await sw.evaluate(() => chrome.storage.local.set({ clicks: 0, wobbleSquash: 10, wobbleStretch: 5, wobbleCompressMs: 90, wobbleReleaseMs: 270, wobbleTilt: 0, wobbleRandom: 0, handAnimMs: 700 }));
  await sleep(450);
  await installHandObserver(page1);
  await resetHandLog(page1);
  const handSlowClick = await catCenter(page1);
  await page1.mouse.click(handSlowClick.x, handSlowClick.y);
  await sleep(1050);
  const slowLog = analyzeHandLog(await getHandLog(page1));
  const slowGaps = [];
  for (let i = 1; i < slowLog.visible.length; i++) slowGaps.push(Math.round(slowLog.visible[i].t - slowLog.visible[i - 1].t));
  st = await pageState(page1);
  check(JSON.stringify(slowLog.frames) === JSON.stringify(['hand-1.png', 'hand-2.png', 'hand-3.png', 'hand-4.png', 'hand-5.png']), 'Время «Pat» 700 мс: все 5 кадров руки показаны по порядку', slowLog.frames);
  check(slowLog.hideTime !== null && slowLog.hideTime - slowLog.firstShow >= 630 && slowLog.hideTime - slowLog.firstShow <= 830, 'Время «Pat» 700 мс: рука видна примерно 700 мс (5 кадров по ~140 мс)', { duration: slowLog.hideTime - slowLog.firstShow, gaps: slowGaps });
  check(slowGaps.length === 4 && slowGaps.every((g) => g >= 100 && g <= 210), 'Время «Pat» 700 мс: интервалы между кадрами ≈ 140 мс', slowGaps);
  check(st.hand.hidden === true && !st.img.className.includes('pat-squish'), 'После 700-мс поглаживания рука и сжатие завершены', { handHidden: st.hand.hidden, cls: st.img.className });

  // Возвращаем стандартные значения и обнуляем счётчик после пробных кликов
  await sw.evaluate(() => chrome.storage.local.set({ clicks: 0, handAnimMs: 300, wobbleSquash: 10, wobbleStretch: 5, wobbleCompressMs: 90, wobbleReleaseMs: 270, wobbleTilt: 0, wobbleRandom: 0 }));
  await sleep(450);
  await installHandObserver(page1);
  await resetHandLog(page1);
  st = await pageState(page1);
  check((await getHandLog(page1)).length === 0 && st.hand.hidden === true && st.img.animationName === 'none' && !st.img.className.includes('pat-squish'), 'До клика рука скрыта, анимации сжатия нет', { log: await getHandLog(page1), cls: st.img.className, anim: st.img.animationName });

  const posBefore = st.wrap;
  await clickCat(page1);
  await sleep(100);
  let mid = await pageState(page1);
  check(mid.hand.hidden === false && mid.hand.display !== 'none', 'Во время поглаживания рука видима', mid.hand);
  check(mid.hand.nw === 560 && mid.hand.nh === 560, 'Загружен сглаженный PNG руки 560×560 (без пиксельных блоков)', { nw: mid.hand.nw, nh: mid.hand.nh });
  check(mid.img.className.includes('pat-squish') && mid.img.animationName === 'pat-squish' && mid.img.transform !== 'none', 'При нажатии картинка сжимается/разжимается (анимация pat-squish активна)', { cls: mid.img.className, anim: mid.img.animationName, transform: mid.img.transform });
  await sleep(600);
  const log1 = await getHandLog(page1);
  const a1 = analyzeHandLog(log1);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  st = await pageState(page1);
  check(JSON.stringify(a1.frames) === JSON.stringify(['hand-1.png', 'hand-2.png', 'hand-3.png', 'hand-4.png', 'hand-5.png']), 'Клик: показаны все 5 кадров руки по порядку', a1.frames);
  check(a1.hideTime !== null && a1.hideTime - a1.firstShow >= 260 && a1.hideTime - a1.firstShow <= 430, 'Рука видна примерно 300 мс и затем скрывается', { duration: a1.hideTime - a1.firstShow });
  const visibleGaps = [];
  for (let i = 1; i < a1.visible.length; i++) visibleGaps.push(Math.round(a1.visible[i].t - a1.visible[i - 1].t));
  check(visibleGaps.every((g) => g >= 40 && g <= 110), 'Кадры руки сменяются с интервалом ~60 мс', visibleGaps);
  check(st.hand.hidden === true && st.hand.display === 'none' && !st.img.className.includes('pat-squish') && st.img.animationName === 'none' && st.img.transform === 'none', 'После анимации рука скрыта, картинка вернулась к исходному размеру', { handHidden: st.hand.hidden, cls: st.img.className, anim: st.img.animationName, transform: st.img.transform });
  check(storage.clicks === 1 && st.hasCounter === false, 'Счётчик увеличился до 1 (хранится в storage, на коте его нет)', { clicks: storage.clicks, hasCounter: st.hasCounter });
  check(approx(st.wrap.x, posBefore.x, 0.6) && approx(st.wrap.y, posBefore.y, 0.6), 'Клик не сдвигает кота', { before: posBefore, after: st.wrap });

  // Клик по странице (не по коту)
  await resetHandLog(page1);
  await page1.click('#testButton');
  await sleep(350);
  const outText = await page1.$eval('#out', (el) => el.textContent);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  st = await pageState(page1);
  check(outText === 'Кнопка нажата' && storage.clicks === 1 && !st.img.className.includes('pat-squish'), 'Кнопка на странице нажимается, оверлей не мешает', { outText, clicks: storage.clicks });
  check((await getHandLog(page1)).length === 0 && st.hasCounter === false, 'Клик по странице (не по коту) не показывает руку, не запускает сжатие и не меняет счётчик', { log: await getHandLog(page1) });

  // Быстрые клики: перезапуск анимаций и счётчик
  await resetHandLog(page1);
  const center = await catCenter(page1);
  for (let i = 0; i < 5; i++) { await page1.mouse.click(center.x, center.y); await sleep(75); }
  await sleep(80);
  mid = await pageState(page1);
  check(mid.hand.hidden === false && mid.img.className.includes('pat-squish'), 'При быстрых кликах анимации перезапускаются', { handHidden: mid.hand.hidden, cls: mid.img.className });
  await sleep(650);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  st = await pageState(page1);
  const aRapid = analyzeHandLog(await getHandLog(page1));
  check(storage.clicks === 6, 'Пять быстрых кликов увеличили счётчик до 6', { clicks: storage.clicks });
  check(st.hand.hidden === true && !st.img.className.includes('pat-squish') && aRapid.hideTime !== null, 'После серии быстрых кликов рука скрыта и сжатие завершено', { hidden: st.hand.hidden, cls: st.img.className });
  check(aRapid.frames.filter((f) => f === 'hand-1.png').length >= 2, 'При повторных кликах анимация руки начинается заново с первого кадра', { starts: aRapid.frames.filter((f) => f === 'hand-1.png').length });

  // Клавиатура
  await resetHandLog(page1);
  await page1.evaluate(() => document.querySelector('#pat-the-cat-root').shadowRoot.querySelector('.pat-cat').focus());
  await page1.keyboard.press('Space');
  await sleep(100);
  mid = await pageState(page1);
  check(mid.hand.hidden === false && mid.img.className.includes('pat-squish'), 'Пробел на сфокусированном коте запускает руку и сжатие', { handHidden: mid.hand.hidden, cls: mid.img.className });
  await sleep(550);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  const aKey = analyzeHandLog(await getHandLog(page1));
  check(storage.clicks === 7 && JSON.stringify(aKey.frames) === JSON.stringify(['hand-1.png', 'hand-2.png', 'hand-3.png', 'hand-4.png', 'hand-5.png']), 'Пробел на сфокусированном коте тоже гладит его', { clicks: storage.clicks, frames: aKey.frames });

  // Перетаскивание: рука следует за котом, клик не засчитывается
  await resetHandLog(page1);
  st = await pageState(page1);
  const handAbsBefore = { x: st.wrap.x + st.hand.leftPx, y: st.wrap.y + st.hand.topPx };
  const start = { x: st.wrap.x + st.wrap.w * 0.55, y: st.wrap.y + st.wrap.h * 0.55 };
  const storageBeforeDrag = await sw.evaluate(() => chrome.storage.local.get(null));
  await page1.mouse.move(start.x, start.y);
  await page1.mouse.down();
  await page1.mouse.move(start.x + 40, start.y + 15, { steps: 4 });
  await page1.mouse.move(start.x + 110, start.y + 40, { steps: 6 });
  await page1.mouse.up();
  await sleep(450);
  st = await pageState(page1);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  const logAfterDrag = await getHandLog(page1);
  const handAbsAfter = { x: st.wrap.x + st.hand.leftPx, y: st.wrap.y + st.hand.topPx };
  check(storage.clicks === 7, 'Перетаскивание не засчитывается как клик', { clicks: storage.clicks });
  check(logAfterDrag.filter((e) => !e.hidden && e.display !== 'none').length === 0 && st.hand.hidden === true && !st.img.className.includes('pat-squish'), 'Во время перетаскивания рука и сжатие не запускаются', logAfterDrag);
  const dragDx = (st.wrap.w - st.hitbox.w) / 2;
  const dragDy = (st.wrap.h - st.hitbox.h) / 2;
  const normX = (st.wrap.x + dragDx) / Math.max(1, st.vw - st.hitbox.w);
  const normY = (st.wrap.y + dragDy) / Math.max(1, st.vh - st.hitbox.h);
  check(Math.abs(normX - storage.posX) < 0.01 && Math.abs(normY - storage.posY) < 0.01 && Math.abs(st.wrap.x - posBefore.x) > 40 && Math.abs(st.wrap.y - posBefore.y) > 20, 'Кот переместился на новую позицию, и она сохранилась в storage', { normX, normY, saved: { posX: storage.posX, posY: storage.posY }, now: st.wrap });
  check(storage.posX !== storageBeforeDrag.posX || storage.posY !== storageBeforeDrag.posY, 'Новая позиция отличается от исходной', { before: { x: storageBeforeDrag.posX, y: storageBeforeDrag.posY }, after: { x: storage.posX, y: storage.posY } });
  const handShiftX = handAbsAfter.x - handAbsBefore.x;
  const handShiftY = handAbsAfter.y - handAbsBefore.y;
  check(approx(handShiftX, 110, 2) && approx(handShiftY, 40, 2) && st.hand.styleLeft === `${roundPx(400 * (0.28 + DEFAULT_OPTS.handX / 100))}px`, 'Рука следует за котом при перетаскивании (смещается вместе с ним)', { handBefore: handAbsBefore, handAfter: handAbsAfter, shift: { x: handShiftX, y: handShiftY }, styleLeft: st.hand.styleLeft });

  // После перетаскивания клик по новому месту работает
  await clickCat(page1);
  await sleep(600);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  st = await pageState(page1);
  check(storage.clicks === 8 && st.hand.hidden === true && !st.img.className.includes('pat-squish'), 'После перетаскивания клик по коту на новом месте работает', { clicks: storage.clicks });

  // Изменение окна
  await page1.setViewport({ width: 900, height: 640 });
  await sleep(400);
  st = await pageState(page1);
  check(st.wrap.x >= -0.5 && st.wrap.y >= -0.5 && st.wrap.right <= st.vw + 1 && st.wrap.bottom <= st.vh + 1 && !st.hasCounter, 'При уменьшении окна кот остаётся в пределах экрана', { wrap: st.wrap, vw: st.vw, vh: st.vh });
  await page1.setViewport({ width: 1366, height: 820 });
  await sleep(400);

  // Живое обновление размера и громкости из storage
  await sw.evaluate(() => chrome.storage.local.set({ size: 260, volume: 0.8 }));
  await sleep(450);
  st = await pageState(page1);
  check(approx(st.wrap.w, 260, 0.6) && st.wrap.right <= st.vw + 1 && st.wrap.bottom <= st.vh + 1, 'Изменение размера из storage применяется на лету', { w: st.wrap.w, wrap: st.wrap });
  check(st.hand.styleW === `${roundPx(260 * 0.62)}px` && st.hand.styleLeft === `${roundPx(260 * (0.28 + DEFAULT_OPTS.handX / 100))}px` && st.hand.styleTop === `${roundPx(260 * (-0.31 + DEFAULT_OPTS.handY / 100))}px`, 'После изменения размера из storage рука пересчиталась', { w: st.hand.styleW, left: st.hand.styleLeft, top: st.hand.styleTop });

  // ======================= Фаза 3: попап, сброс, своя картинка ==============
  await page1.bringToFront();
  popup = await openPopup(browser, sw, extensionId);
  pui = await popupUi(popup);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  check(pui.status === 'Включён' && pui.clicks === String(storage.clicks) && pui.volume === '80' && pui.volumeLabel === '80%' && pui.size === '260' && pui.sizeLabel === '260 px' && pui.handX === '-10' && pui.handY === '20' && pui.noticeHidden === true, 'Попап показывает актуальные настройки и общий счётчик', { pui: { status: pui.status, clicks: pui.clicks, v: pui.volumeLabel, s: pui.sizeLabel, x: pui.handXLabel, y: pui.handYLabel }, clicks: storage.clicks });

  await popup.evaluate(`document.getElementById('resetPosition').click()`);
  await sleep(450);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  st = await pageState(page1);
  const resetDx = (st.wrap.w - st.hitbox.w) / 2;
  const resetDy = (st.wrap.h - st.hitbox.h) / 2;
  const expResetX = -resetDx + DEFAULT_OPTS.posX * Math.max(0, st.vw - st.hitbox.w);
  const expResetY = -resetDy + DEFAULT_OPTS.posY * Math.max(0, st.vh - st.hitbox.h);
  const resetBtn = JSON.parse(await popup.evaluate(`JSON.stringify({ text: document.getElementById('resetPosition').textContent, disabled: document.getElementById('resetPosition').disabled })`));
  check(approx(storage.posX, DEFAULT_OPTS.posX, 1e-9) && approx(storage.posY, DEFAULT_OPTS.posY, 1e-9) && Math.abs(st.wrap.x - expResetX) <= 1.5 && Math.abs(st.wrap.y - expResetY) <= 1.5, 'Кнопка «Вернуть кота на место» сбрасывает позицию к значениям по умолчанию', { saved: { x: storage.posX, y: storage.posY }, wrap: st.wrap, expResetX, expResetY });
  check(resetBtn.disabled === true && resetBtn.text === 'Кот возвращён на место', 'Кнопка сброса показывает подтверждение', resetBtn);

  await popup.evaluate(setRangeExpression('volume', '0'));
  await sleep(350);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  check(storage.volume === 0, 'Громкость 0% сохраняется', storage.volume);

  // Счётчик в попапе обновляется от фоновых изменений; на коте его нет
  await sw.evaluate(() => chrome.storage.local.set({ clicks: 41 }));
  await sleep(350);
  const popupClicks41 = await popup.evaluate(`document.getElementById('clicksValue').textContent`);
  st = await pageState(page1);
  check((popupClicks41 === '41' || popupClicks41.replace(/\s/g, '') === '41') && st.hasCounter === false, 'Общий счётчик обновляется в попапе; на коте счётчика нет', { popupClicks41, hasCounter: st.hasCounter });
  await sw.evaluate(() => chrome.storage.local.set({ clicks: 8, volume: 0.65, size: 300 }));
  await sleep(450);

  // --- Своя картинка: неподдерживаемый файл --------------------------------
  await popup.uploadFile('#catFile', UPLOAD_BAD);
  await sleep(650);
  pui = await popupUi(popup);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  st = await pageState(page1);
  check(pui.noticeHidden === false && pui.notice.includes('Формат не поддерживается') && storage.customCat === null && st.img.srcName === 'cat.png', 'Неподдерживаемый файл отклоняется с понятным сообщением', { notice: pui.notice, customCat: storage.customCat, img: st.img.srcName });

  // --- Своя картинка: валидный PNG -----------------------------------------
  await popup.uploadFile('#catFile', UPLOAD_IMAGE);
  storage = await waitForStorage(sw, (s) => typeof s.customCat === 'string' && s.customCat.startsWith('data:image/'), 8000);
  await sleep(600);
  pui = await popupUi(popup);
  st = await pageState(page1);
  check(typeof storage.customCat === 'string' && storage.customCat.startsWith('data:image/') && storage.customCat.length <= 6500000 && approx(storage.customCatAspect, 1, 0.01), 'Своя картинка обработана, сжата и сохранена в storage', { prefix: String(storage.customCat).slice(0, 30), chars: String(storage.customCat).length, aspect: storage.customCatAspect });
  check(st.img.srcIsData === true && approx(st.img.nw, 1200, 1) && approx(st.img.nh, 1200, 1) && approx(st.wrap.w, 300, 0.6) && approx(st.wrap.h, 300, 0.6), 'Картинка на странице заменена своей (1200×1200, квадрат 300×300)', { srcIsData: st.img.srcIsData, nw: st.img.nw, nh: st.img.nh, wrap: st.wrap });
  check(approx(st.img.originX, st.wrap.w / 2, 1) && approx(st.img.originY, st.wrap.h, 1), 'Своя картинка тоже сжимается к своему низу', { originX: st.img.originX, originY: st.img.originY, expectedBottom: st.wrap.h });
  check(approx(st.hitbox.w, 300, 1) && approx(st.hitbox.h, 300, 1) && approx(st.hitbox.cx, st.wrap.x + st.wrap.w / 2, 1) && approx(st.hitbox.cy, st.wrap.y + st.wrap.h / 2, 1), 'Хитбокс своей квадратной картинки: квадрат 300×300 по центру', { hitbox: st.hitbox, wrap: st.wrap });
  check(pui.imageName === 'Своя картинка' && pui.resetImageHidden === false && pui.thumbIsData === true && pui.noticeHidden === true, 'Попап показывает миниатюру своей картинки и кнопку возврата', { name: pui.imageName, resetHidden: pui.resetImageHidden, thumbIsData: pui.thumbIsData, noticeHidden: pui.noticeHidden });
  check(st.hand.styleW === `${roundPx(300 * 0.62)}px` && st.hand.styleLeft === `${roundPx(300 * (0.28 + DEFAULT_OPTS.handX / 100))}px` && st.hand.styleTop === `${roundPx(300 * (-0.31 + DEFAULT_OPTS.handY / 100))}px`, 'Рука пересчитана относительно новой квадратной картинки', { w: st.hand.styleW, left: st.hand.styleLeft, top: st.hand.styleTop });

  // Меняем размер своей картинки: квадрат остаётся квадратом, рука следует
  await popup.evaluate(setRangeExpression('size', '200'));
  await sleep(500);
  st = await pageState(page1);
  check(approx(st.wrap.w, 200, 0.6) && approx(st.wrap.h, 200, 0.6) && st.hand.styleW === `${roundPx(200 * 0.62)}px` && st.hand.styleLeft === `${roundPx(200 * (0.28 + DEFAULT_OPTS.handX / 100))}px` && st.hand.styleTop === `${roundPx(200 * (-0.31 + DEFAULT_OPTS.handY / 100))}px`, 'Размер 200 px для своей картинки: 200×200, рука масштабировалась', { wrap: st.wrap, w: st.hand.styleW, left: st.hand.styleLeft, top: st.hand.styleTop });
  await popup.evaluate(setRangeExpression('size', '300'));
  await sleep(450);

  // Смещения руки на своей картинке
  await popup.evaluate(setRangeExpression('handX', '-20'));
  await popup.evaluate(setRangeExpression('handY', '25'));
  await sleep(500);
  st = await pageState(page1);
  check(st.hand.styleLeft === `${roundPx(300 * (0.28 - 0.20))}px` && st.hand.styleTop === `${roundPx(300 * (-0.31 + 0.25))}px` && st.hand.styleW === `${roundPx(300 * 0.62)}px`, 'Смещения руки работают и для своей картинки', { w: st.hand.styleW, left: st.hand.styleLeft, top: st.hand.styleTop });
  await popup.evaluate(`document.getElementById('resetHand').click()`);
  await sleep(450);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  check(storage.handX === -10 && storage.handY === 20, 'Сброс руки работает и после своей картинки (возвращает −10% / +20%)', { handX: storage.handX, handY: storage.handY });

  // Клик по своей картинке: рука + сжатие + счётчик
  await popup.evaluate('window.close()');
  await closePopupTargets(browser);
  await sleep(250);
  await page1.bringToFront();
  await installHandObserver(page1);
  await clickCat(page1);
  await sleep(100);
  mid = await pageState(page1);
  check(mid.hand.hidden === false && mid.img.className.includes('pat-squish') && mid.img.srcIsData === true, 'Своя картинка тоже сжимается, и рука появляется по клику', { handHidden: mid.hand.hidden, cls: mid.img.className, srcIsData: mid.img.srcIsData });
  await sleep(650);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  st = await pageState(page1);
  const aCustom = analyzeHandLog(await getHandLog(page1));
  check(storage.clicks === 9 && st.hand.hidden === true && !st.img.className.includes('pat-squish') && JSON.stringify(aCustom.frames) === JSON.stringify(['hand-1.png', 'hand-2.png', 'hand-3.png', 'hand-4.png', 'hand-5.png']), 'Клик по своей картинке засчитан, рука и сжатие завершены', { clicks: storage.clicks, frames: aCustom.frames, handHidden: st.hand.hidden });

  // Своя картинка переживает перезагрузку страницы
  await page1.reload({ waitUntil: 'load' });
  await sleep(800);
  st = await pageState(page1);
  check(st.mounted === true && st.img.srcIsData === true && approx(st.wrap.w, 300, 0.6) && approx(st.wrap.h, 300, 0.6) && st.hand.hidden === true && !st.hasCounter, 'Своя картинка и её пропорции сохраняются после перезагрузки страницы', { srcIsData: st.img.srcIsData, wrap: st.wrap, handHidden: st.hand.hidden });

  // Возврат исходного кота
  await sw.evaluate(() => chrome.storage.local.set({ clicks: 8 }));
  await page1.bringToFront();
  popup = await openPopup(browser, sw, extensionId);
  pui = await popupUi(popup);
  await popup.evaluate(`document.getElementById('resetCatImage').click()`);
  await sleep(600);
  pui = await popupUi(popup);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  st = await pageState(page1);
  check(storage.customCat === null && approx(storage.customCatAspect, DEFAULT_ASPECT, 1e-9) && pui.imageName === 'Исходный кот' && pui.resetImageHidden === true && pui.thumbIsData === false, 'Кнопка «Исходный» возвращает стандартного кота', { customCat: storage.customCat, aspect: storage.customCatAspect, name: pui.imageName, resetHidden: pui.resetImageHidden, thumbIsData: pui.thumbIsData });
  check(st.img.srcName === 'cat.png' && approx(st.img.nw, 1364, 1) && approx(st.wrap.w, 300, 0.6) && approx(st.wrap.h, 300 * 889 / 1364, 0.8), 'На странице снова исходный кот с прежними пропорциями', { img: st.img.srcName, nw: st.img.nw, wrap: st.wrap });

  // Портретная картинка: длинная сторона = размер, короткая по пропорциям
  await sw.evaluate((png) => chrome.storage.local.set({ customCat: png, customCatAspect: 2 }), TINY_PNG);
  await sleep(500);
  st = await pageState(page1);
  check(st.img.srcIsData === true && approx(st.wrap.w, 150, 0.6) && approx(st.wrap.h, 300, 0.6), 'Для портретной картинки (aspect 2) длинная сторона = размер: 150×300 при размере 300', { wrap: st.wrap });
  check(st.hand.styleW === `${roundPx(150 * 0.62)}px` && st.hand.styleLeft === `${roundPx(150 * (0.28 + DEFAULT_OPTS.handX / 100))}px` && st.hand.styleTop === `${roundPx(150 * (-0.31 + DEFAULT_OPTS.handY / 100))}px`, 'Рука привязана к ширине портретной картинки и пересчитана', { w: st.hand.styleW, left: st.hand.styleLeft, top: st.hand.styleTop });
  check(st.wrap.x >= 0 && st.wrap.right <= st.vw + 1 && st.wrap.bottom <= st.vh + 1, 'Портретная картинка в пределах окна', { wrap: st.wrap, vw: st.vw, vh: st.vh });
  check(approx(st.hitbox.w, 300, 1) && approx(st.hitbox.h, 300, 1) && approx(st.hitbox.cx, st.wrap.x + st.wrap.w / 2, 1) && approx(st.hitbox.cy, st.wrap.y + st.wrap.h / 2, 1), 'Хитбокс портретной картинки — квадрат 300×300 по большей стороне, по центру', { hitbox: st.hitbox, wrap: st.wrap });
  await popup.evaluate(`document.getElementById('resetCatImage').click()`);
  await sleep(550);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  st = await pageState(page1);
  check(storage.customCat === null && st.img.srcName === 'cat.png' && approx(st.wrap.h, 300 * 889 / 1364, 0.8), 'После портретного теста снова возвращается исходный кот', { customCat: storage.customCat, img: st.img.srcName, h: st.wrap.h });

  // --- Свой звук: неподдерживаемый формат --------------------------------
  await popup.uploadFile('#soundFile', UPLOAD_BAD);
  await sleep(650);
  pui = await popupUi(popup);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  check(pui.noticeHidden === false && pui.notice.includes('Формат не поддерживается') && storage.customSound === null && pui.soundName === 'Звуки Pat (6)' && pui.resetSoundHidden === true, 'Неподдерживаемый формат звука отклоняется с сообщением', { notice: pui.notice, customSound: storage.customSound, soundName: pui.soundName });

  // --- Свой звук: файл с расширением .mp3, но не аудио ---------------------
  await popup.uploadFile('#soundFile', UPLOAD_BAD_AUDIO);
  await sleep(1100);
  pui = await popupUi(popup);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  check(pui.noticeHidden === false && pui.notice.includes('Не удалось распознать аудиофайл') && storage.customSound === null && pui.soundName === 'Звуки Pat (6)' && pui.resetSoundHidden === true, 'Файл, который не декодируется как аудио, отклоняется с понятным сообщением', { notice: pui.notice, customSound: storage.customSound, soundName: pui.soundName });

  // --- Свой звук: валидный WAV ---------------------------------------------
  await popup.uploadFile('#soundFile', UPLOAD_SOUND);
  storage = await waitForStorage(sw, (s) => typeof s.customSound === 'string' && s.customSound.startsWith('data:audio/'), 6000);
  await sleep(600);
  pui = await popupUi(popup);
  check(typeof storage.customSound === 'string' && storage.customSound.startsWith('data:audio/') && storage.customSound.length > 1000 && storage.customSoundName === 'pat-03.wav', 'Свой звук проверен, закодирован и сохранён в storage', { prefix: String(storage.customSound).slice(0, 32), chars: String(storage.customSound).length, name: storage.customSoundName });
  check(pui.soundName === 'pat-03.wav' && pui.resetSoundHidden === false && pui.noticeHidden === true, 'Попап показывает имя своего звука и кнопку «Убрать»', { name: pui.soundName, resetHidden: pui.resetSoundHidden, noticeHidden: pui.noticeHidden });
  check(popup.exceptions.length === 0, 'В попапе нет JS-исключений после загрузки звука', popup.exceptions);

  // Клик со своим звуком: звук не должен ломать воспроизведение (ловим предупреждения контент-скрипта)
  await popup.evaluate('window.close()');
  await closePopupTargets(browser);
  await sleep(250);
  await page1.bringToFront();
  await installHandObserver(page1);
  await resetHandLog(page1);
  await clickCat(page1);
  await sleep(100);
  mid = await pageState(page1);
  check(mid.hand.hidden === false && mid.img.className.includes('pat-squish') && !mid.hasCounter, 'Со своим звуком клик по-прежнему запускает руку и сжатие', { handHidden: mid.hand.hidden, cls: mid.img.className });
  await sleep(650);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  st = await pageState(page1);
  const aSoundClick = analyzeHandLog(await getHandLog(page1));
  check(storage.clicks === 9 && st.hand.hidden === true && !st.img.className.includes('pat-squish') && JSON.stringify(aSoundClick.frames) === JSON.stringify(['hand-1.png', 'hand-2.png', 'hand-3.png', 'hand-4.png', 'hand-5.png']), 'Клик со своим звуком засчитан, анимации завершены', { clicks: storage.clicks, frames: aSoundClick.frames });

  // Возвращаем звуки Pat
  await sw.evaluate(() => chrome.storage.local.set({ clicks: 8 }));
  await page1.bringToFront();
  await sleep(200);
  popup = await openPopup(browser, sw, extensionId);
  pui = await popupUi(popup);
  check(pui.soundName === 'pat-03.wav' && pui.resetSoundHidden === false, 'После перезагрузки страницы свой звук остаётся выбранным', { name: pui.soundName, resetHidden: pui.resetSoundHidden });
  await popup.evaluate(`document.getElementById('resetSound').click()`);
  await sleep(500);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  pui = await popupUi(popup);
  check(storage.customSound === null && storage.customSoundName === '' && pui.soundName === 'Звуки Pat (6)' && pui.resetSoundHidden === true && pui.noticeHidden === true, 'Кнопка «Убрать» возвращает звуки Pat (6 штук)', { customSound: storage.customSound, name: storage.customSoundName, soundName: pui.soundName, resetHidden: pui.resetSoundHidden });

  // Выключение / включение
  await popup.evaluate(`document.getElementById('toggle').click()`);
  await sleep(550);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  pui = await popupUi(popup);
  st = await pageState(page1);
  check(storage.enabled === false && pui.status === 'Выключен' && pui.checked === 'false' && pui.noticeHidden === true && st.mounted === false, 'Выключение убирает кота со страницы', { storageEnabled: storage.enabled, pui: { status: pui.status, checked: pui.checked, noticeHidden: pui.noticeHidden }, mounted: st.mounted });
  await popup.evaluate(`document.getElementById('toggle').click()`);
  await sleep(650);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  pui = await popupUi(popup);
  st = await pageState(page1);
  check(storage.enabled === true && st.mounted === true && st.img.srcName === 'cat.png' && approx(st.wrap.w, 300, 0.6) && st.hand.hidden === true && st.hasCounter === false, 'Повторное включение возвращает кота с сохранёнными настройками', { enabled: storage.enabled, w: st.wrap && st.wrap.w, img: st.img && st.img.srcName, handHidden: st.hand && st.hand.hidden });
  check(popup.exceptions.length === 0, 'В попапе нет JS-исключений', popup.exceptions);
  await popup.evaluate('window.close()');
  await closePopupTargets(browser);

  // ======================= Фаза 4: вторая вкладка, счётчик, скриншоты =======
  const page2 = await browser.newPage();
  await page2.setViewport({ width: 1200, height: 760 });
  await page2.goto(base + '/page2.html', { waitUntil: 'load' });
  await sleep(700);
  let st2 = await pageState(page2);
  check(st2.mounted === true && st2.img.srcName === 'cat.png' && approx(st2.wrap.w, 300, 0.6) && st2.hand.hidden === true && st2.hasCounter === false, 'На новой вкладке кот появляется сам с теми же настройками, без счётчика на картинке', { mounted: st2.mounted, img: st2.img && st2.img.srcName, w: st2.wrap && st2.wrap.w, handHidden: st2.hand && st2.hand.hidden, hasCounter: st2.hasCounter });

  await clickCat(page2);
  await sleep(600);
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  st2 = await pageState(page2);
  check(storage.clicks === 9 && st2.hand.hidden === true && !st2.img.className.includes('pat-squish'), 'Клик во второй вкладке увеличивает общий счётчик', { clicks: storage.clicks });
  await page2.bringToFront();
  popup = await openPopup(browser, sw, extensionId);
  pui = await popupUi(popup);
  check(pui.clicks === '9' && pui.status === 'Включён', 'Общий счётчик из второй вкладки виден в попапе', { clicks: pui.clicks, status: pui.status });
  await popup.evaluate('window.close()');
  await closePopupTargets(browser);

  await page2.reload({ waitUntil: 'load' });
  await sleep(700);
  st2 = await pageState(page2);
  check(st2.mounted === true && approx(st2.wrap.w, 300, 0.6) && st2.hand.hidden === true && st2.hasCounter === false, 'После перезагрузки страницы кот и настройки сохраняются', { mounted: st2.mounted, w: st2.wrap && st2.wrap.w });

  // Скриншоты страницы (обычный кот): idle + во время поглаживания
  await page1.bringToFront();
  await page1.evaluate(() => window.scrollTo(0, 0));
  await sleep(250);
  await installHandObserver(page1);
  await resetHandLog(page1);
  await clickCat(page1);
  await sleep(125);
  st = await pageState(page1);
  check(st.hand.hidden === false && st.hand.display !== 'none' && st.img.className.includes('pat-squish'), 'Во время поглаживания рука видима, картинка сжимается', { handHidden: st.hand.hidden, cls: st.img.className });
  await page1.screenshot({ path: path.join(PREVIEW, 'page-pat.png') });
  await sleep(550);
  st = await pageState(page1);
  check(st.hand.hidden === true && !st.img.className.includes('pat-squish') && st.hasCounter === false, 'После поглаживания рука скрыта, сжатие завершено, счётчика на коте нет', { handHidden: st.hand.hidden, cls: st.img.className, hasCounter: st.hasCounter });
  await page1.screenshot({ path: path.join(PREVIEW, 'page-idle.png') });
  storage = await sw.evaluate(() => chrome.storage.local.get(null));
  check(storage.clicks === 10, 'Клик перед скриншотом учтён в счётчике', storage.clicks);

  // ======================= Фаза 5: ограниченная страница ====================
  try {
    const chromePage = await browser.newPage();
    await chromePage.goto('chrome://version', { waitUntil: 'domcontentloaded', timeout: 8000 }).catch(() => {});
    await chromePage.bringToFront();
    await sleep(400);
    popup = await openPopup(browser, sw, extensionId);
    await popup.evaluate(`document.getElementById('toggle').click()`); // выключаем
    await sleep(450);
    await popup.evaluate(`document.getElementById('toggle').click()`); // включаем на служебной странице
    await sleep(650);
    pui = await popupUi(popup);
    storage = await sw.evaluate(() => chrome.storage.local.get(null));
    check(storage.enabled === true && pui.noticeHidden === false && pui.notice.includes('не может появиться') && pui.status === 'Включён', 'На служебной странице попап показывает предупреждение, но кот остаётся включённым', { notice: pui.notice, status: pui.status, enabled: storage.enabled });
    await popup.evaluate('window.close()');
    await closePopupTargets(browser);
    await chromePage.close();
  } catch (e) {
    console.log('SKIP  Тест служебной страницы:', e.message);
  }
  check(pageErrors.length === 0, 'Нет ошибок JS/консоли на тестовой странице', pageErrors);

  // ======================= Фаза 6: перезапуск браузера ======================
  // Перед перезапуском выставляем нестандартные настройки: смещения и размер руки,
  // разброс тона, свою картинку и свой звук.
  await page1.bringToFront();
  popup = await openPopup(browser, sw, extensionId);
  await popup.evaluate(setRangeExpression('handX', '12'));
  await popup.evaluate(setRangeExpression('handY', '-8'));
  await popup.evaluate(setRangeExpression('handSize', '85'));
  await popup.evaluate(setRangeExpression('size', '300'));
  await popup.evaluate(setRangeExpression('volume', '65'));
  await popup.evaluate(setRangeExpression('pitch', '6'));
  await popup.evaluate(setRangeExpression('hitboxPercent', '80'));
  await popup.evaluate(`document.getElementById('tabHand').click()`);
  await sleep(200);
  await popup.evaluate(setRangeExpression('handAnimMs', '500'));
  await popup.evaluate(setRangeExpression('handFollow', '65'));
  await sleep(200);
  await popup.uploadFile('#handFile', UPLOAD_HAND_GIF);
  storage = await waitForStorage(sw, (s) => Array.isArray(s.customHandFrames) && s.customHandFrames.length === 5 && Array.isArray(s.customHandDurations) && s.customHandDurations.length === 5 && s.handFollow === 65, 12000);
  await sleep(300);
  await popup.evaluate(`document.getElementById('tabCat').click()`);
  await sleep(200);
  await popup.uploadFile('#catFile', UPLOAD_IMAGE);
  await sleep(500);
  storage = await waitForStorage(sw, (s) => typeof s.customCat === 'string' && s.customCat.startsWith('data:image/') && s.handX === 12 && s.handY === -8 && s.handScale === 85 && s.handAnimMs === 500 && s.handFollow === 65 && s.pitchRange === 6 && s.hitboxPercent === 80, 8000);
  await popup.uploadFile('#soundFile', UPLOAD_SOUND);
  storage = await waitForStorage(sw, (s) => typeof s.customSound === 'string' && s.customSound.startsWith('data:audio/') && s.customSoundName === 'pat-03.wav' && typeof s.customCat === 'string', 8000);
  await sleep(650);
  await popup.screenshot(path.join(PREVIEW, 'popup-custom.png'));

  // Нестандартный wobble: 18% сжатие, 8% отскок, 120 мс сжатие, 300 мс разжатие (итого 420 мс)
  await popup.evaluate(`document.getElementById('tabWobble').click()`);
  await sleep(250);
  await popup.evaluate(`(() => {
    const set = (id, value) => { const el = document.getElementById(id); el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); };
    set('wobbleSquash', '18'); set('wobbleStretch', '8'); set('wobbleCompressMs', '120'); set('wobbleReleaseMs', '300'); set('wobbleTilt', '9'); set('wobbleRandom', '35');
    return true;
  })()`);
  storage = await waitForStorage(sw, (s) => s.wobbleSquash === 18 && s.wobbleStretch === 8 && s.wobbleCompressMs === 120 && s.wobbleReleaseMs === 300 && s.wobbleTilt === 9 && s.wobbleRandom === 35, 4000);
  await sleep(350);
  await popup.screenshot(path.join(PREVIEW, 'popup-wobble-custom.png'));
  await popup.evaluate('window.close()');
  await closePopupTargets(browser);
  await page1.bringToFront();
  await sleep(350);

  st = await pageState(page1);
  const beforeRestart = await sw.evaluate(() => chrome.storage.local.get(null));
  const beforeRestartState = await pageState(page1);
  check(
    beforeRestart.enabled === true && beforeRestart.handX === 12 && beforeRestart.handY === -8 && beforeRestart.handScale === 85 &&
    beforeRestart.handAnimMs === 500 && beforeRestart.handFollow === 65 && Array.isArray(beforeRestart.customHandFrames) && beforeRestart.customHandFrames.length === 5 && Array.isArray(beforeRestart.customHandDurations) && beforeRestart.customHandDurations.length === 5 && beforeRestart.customHandName === 'HPv4TRTawAE3uv-.gif' &&
    beforeRestart.pitchRange === 6 && beforeRestart.hitboxPercent === 80 && typeof beforeRestart.customCat === 'string' && typeof beforeRestart.customSound === 'string' &&
    beforeRestart.customSoundName === 'pat-03.wav' && beforeRestart.clicks === 10 &&
    beforeRestart.wobbleSquash === 18 && beforeRestart.wobbleStretch === 8 && beforeRestart.wobbleCompressMs === 120 && beforeRestart.wobbleReleaseMs === 300 && beforeRestart.wobbleTilt === 9 && beforeRestart.wobbleRandom === 35,
    'Перед перезапуском: своя картинка, свой звук, тон, рука, хитбокс, wobble (силы, времена, наклон, случайность) и счётчик сохранены',
    { handX: beforeRestart.handX, handY: beforeRestart.handY, handScale: beforeRestart.handScale, handAnimMs: beforeRestart.handAnimMs, handFollow: beforeRestart.handFollow, customHandFrames: beforeRestart.customHandFrames && beforeRestart.customHandFrames.length, pitchRange: beforeRestart.pitchRange, hitboxPercent: beforeRestart.hitboxPercent, wobble: [beforeRestart.wobbleSquash, beforeRestart.wobbleStretch, beforeRestart.wobbleCompressMs, beforeRestart.wobbleReleaseMs, beforeRestart.wobbleTilt, beforeRestart.wobbleRandom], customCatChars: String(beforeRestart.customCat).length, customSoundChars: String(beforeRestart.customSound).length, soundName: beforeRestart.customSoundName, clicks: beforeRestart.clicks }
  );
  check(st.img.srcIsData === true && approx(st.wrap.w, 300, 0.6) && approx(st.wrap.h, 300, 0.6) && st.hand.styleW === `${roundPx(300 * 0.85)}px` && st.hand.styleLeft === `${roundPx(300 * (0.28 + 0.12))}px` && st.hand.styleTop === `${roundPx(300 * (-0.31 - 0.08))}px`, 'Перед перезапуском: рука стоит по сохранённым смещениям и размеру (85%) относительно своей картинки', { wrap: st.wrap, hand: { w: st.hand.styleW, left: st.hand.styleLeft, top: st.hand.styleTop } });

  await browser.close();
  await sleep(500);

  browser = await launch();
  ({ worker: sw, extensionId } = await getWorker(browser));
  const afterRestartStorage = await waitForDefaults(sw);
  const keys = Array.from(new Set([...Object.keys(beforeRestart), ...Object.keys(afterRestartStorage)])).sort();
  const sameStorage = keys.every((k) => JSON.stringify(beforeRestart[k]) === JSON.stringify(afterRestartStorage[k]));
  const brief = (obj) => ({ ...obj, customCat: `<${String(obj.customCat).length} chars>`, customSound: `<${String(obj.customSound).length} chars>`, customHandFrames: `<${Array.isArray(obj.customHandFrames) ? obj.customHandFrames.length : 0} frames>` });
  check(sameStorage, 'После перезапуска браузера все настройки (включая свою гифку руки, следование, хитбокс и wobble) и счётчик сохранились', { before: brief(beforeRestart), after: brief(afterRestartStorage) });

  const page1b = await browser.newPage();
  page1b.on('console', (m) => {
    if (m.text().includes('Pat the Cat') && (m.type() === 'warning' || m.type() === 'warn' || m.type() === 'error')) patWarnings.push(m.text());
  });
  await page1b.goto(base + '/', { waitUntil: 'load' });
  await sleep(900);
  let stb = await pageState(page1b);
  check(stb.mounted === true && stb.img.srcIsData === true && approx(stb.img.nw, 1200, 1) && approx(stb.wrap.w, 300, 0.6) && approx(stb.wrap.h, 300, 0.6) && stb.hand.hidden === true && stb.hasCounter === false, 'После перезапуска сразу показывается своя картинка, рука скрыта, счётчика на коте нет', { srcIsData: stb.img && stb.img.srcIsData, nw: stb.img && stb.img.nw, wrap: stb.wrap, handHidden: stb.hand && stb.hand.hidden, hasCounter: stb.hasCounter });
  check(approx(stb.img.originX, stb.wrap.w / 2, 1) && approx(stb.img.originY, stb.wrap.h, 1), 'После перезапуска точка сжатия своей картинки по-прежнему внизу по центру', { originX: stb.img.originX, originY: stb.img.originY, height: stb.wrap.h });
  check(approx(stb.hitbox.w, 240, 1) && approx(stb.hitbox.h, 240, 1) && approx(stb.hitbox.cx, stb.wrap.x + stb.wrap.w / 2, 1) && approx(stb.hitbox.cy, stb.wrap.y + stb.wrap.h / 2, 1), 'После перезапуска хитбокс 80% от квадрата 300 px: 240×240 по центру', { hitbox: stb.hitbox, wrap: stb.wrap });
  check(approx(stb.wrap.x, beforeRestartState.wrap.x, 2) && approx(stb.wrap.y, beforeRestartState.wrap.y, 2) && stb.hand.styleW === beforeRestartState.hand.styleW && stb.hand.styleLeft === beforeRestartState.hand.styleLeft && stb.hand.styleTop === beforeRestartState.hand.styleTop, 'После перезапуска позиция кота, размер и положение руки относительно него сохранились', { wrap: stb.wrap, expected: beforeRestartState.wrap, hand: { w: stb.hand.styleW, left: stb.hand.styleLeft, top: stb.hand.styleTop }, expectedHand: { w: beforeRestartState.hand.styleW, left: beforeRestartState.hand.styleLeft, top: beforeRestartState.hand.styleTop } });

  await page1b.bringToFront();
  popup = await openPopup(browser, sw, extensionId);
  pui = await popupUi(popup);
  check(
    pui.status === 'Включён' && pui.clicks.replace(/\s/g, '') === String(beforeRestart.clicks) && pui.volume === '65' && pui.volumeLabel === '65%' &&
    pui.pitch === '6' && pui.pitchLabel === '±6 пт' && pui.size === '300' && pui.sizeLabel === '300 px' && pui.hitboxPercent === '80' && pui.hitboxPercentLabel === '80%' &&
    pui.handX === '12' && pui.handXLabel === '+12%' && pui.handY === '-8' && pui.handYLabel === '-8%' && pui.handSize === '85' && pui.handSizeLabel === '85%' &&
    pui.handAnimMs === '500' && pui.handAnimMsLabel === '500 мс' && pui.handFollow === '65' && pui.handFollowLabel === '65%' && pui.customHandName.includes('HPv4TRTawAE3uv-.gif') && pui.customHandName.includes('5 кадров') && pui.resetHandGifHidden === false &&
    pui.resetHandDisabled === false && pui.imageName === 'Своя картинка' && pui.resetImageHidden === false && pui.thumbIsData === true &&
    pui.soundName === 'pat-03.wav' && pui.resetSoundHidden === false && pui.noticeHidden === true,
    'После перезапуска попап показывает все сохранённые настройки, свою картинку, свой звук и счётчик',
    { clicks: pui.clicks, v: pui.volumeLabel, p: pui.pitchLabel, s: pui.sizeLabel, hb: pui.hitboxPercentLabel, x: pui.handXLabel, y: pui.handYLabel, hs: pui.handSizeLabel, ha: pui.handAnimMsLabel, hf: pui.handFollowLabel, hand: pui.customHandName, img: pui.imageName, sound: pui.soundName, resetSoundHidden: pui.resetSoundHidden }
  );
  await popup.evaluate(`document.getElementById('tabHand').click()`);
  await sleep(300);
  pui = await popupUi(popup);
  check(
    pui.activeTab === 'hand' && pui.handPanelHidden === false && pui.handX === '12' && pui.handXLabel === '+12%' && pui.handY === '-8' && pui.handYLabel === '-8%' &&
    pui.handSize === '85' && pui.handSizeLabel === '85%' && pui.handAnimMs === '500' && pui.handAnimMsLabel === '500 мс' && pui.handFollow === '65' && pui.handFollowLabel === '65%' && pui.customHandName.includes('HPv4TRTawAE3uv-.gif') && pui.customHandName.includes('5 кадров') && pui.resetHandGifHidden === false &&
    pui.resetHandDisabled === false && pui.scrollHeight <= 600,
    'После перезапуска вкладка «Рука» показывает сохранённые сдвиги, размер, следование, время «Pat» (500 мс) и свою гифку',
    { activeTab: pui.activeTab, x: pui.handXLabel, y: pui.handYLabel, size: pui.handSizeLabel, anim: pui.handAnimMsLabel, follow: pui.handFollowLabel, hand: pui.customHandName, h: pui.scrollHeight }
  );
  await popup.evaluate(`document.getElementById('tabWobble').click()`);
  await sleep(350);
  pui = await popupUi(popup);
  check(
    pui.activeTab === 'wobble' && pui.wobbleSquash === '18' && pui.wobbleSquashLabel === '18%' && pui.wobbleStretch === '8' && pui.wobbleStretchLabel === '8%' &&
    pui.wobbleCompress === '120' && pui.wobbleCompressLabel === '120 мс' && pui.wobbleRelease === '300' && pui.wobbleReleaseLabel === '300 мс' &&
    pui.wobbleTilt === '9' && pui.wobbleTiltLabel === '9°' && pui.wobbleRandom === '35' && pui.wobbleRandomLabel === '35%' &&
    pui.wobbleTotal === '420 мс' && pui.resetWobbleDisabled === false,
    'После перезапуска вкладка Wobble показывает сохранённые параметры (18%, 8%, 120 мс, 300 мс, наклон 9°, случайность 35% → 420 мс)',
    { squash: pui.wobbleSquashLabel, stretch: pui.wobbleStretchLabel, compress: pui.wobbleCompressLabel, release: pui.wobbleReleaseLabel, tilt: pui.wobbleTiltLabel, random: pui.wobbleRandomLabel, total: pui.wobbleTotal, resetDisabled: pui.resetWobbleDisabled }
  );
  await popup.evaluate('window.close()');
  await closePopupTargets(browser);

  // Клик после перезапуска (своя картинка + свой звук) и ещё один перезапуск
  await page1b.bringToFront();
  await installHandObserver(page1b);
  await resetHandLog(page1b);
  await clickCat(page1b);
  await sleep(120);
  mid = await pageState(page1b);
  check(mid.hand.hidden === false && mid.img.className.includes('pat-squish') && mid.img.srcIsData === true, 'После перезапуска клик по своей картинке запускает руку и сжатие', { handHidden: mid.hand.hidden, cls: mid.img.className });
  const restartWobbleInfo = await page1b.evaluate(() => {
    const sr = document.querySelector('#pat-the-cat-root').shadowRoot;
    const img = sr.querySelector('.pat-cat-img');
    const anim = img.getAnimations()[0];
    return anim ? { duration: anim.effect.getTiming().duration, transforms: anim.effect.getKeyframes().map((k) => k.transform) } : null;
  });
  check(restartWobbleInfo && restartWobbleInfo.duration >= 330 && restartWobbleInfo.duration <= 510 && restartWobbleInfo.transforms.length === 5 && restartWobbleInfo.transforms.some((t) => t.includes('rotate(')) && /^scale\(1\.\d+, 0\.\d+\)$/.test(restartWobbleInfo.transforms[1]), 'После перезапуска клик использует сохранённый wobble: 5 кадров, наклон и случайная длительность в пределах ±17.5% от 420 мс', restartWobbleInfo);
  await sleep(700);
  const afterClickRestart = await sw.evaluate(() => chrome.storage.local.get(null));
  stb = await pageState(page1b);
  const aRestart = analyzeHandLog(await getHandLog(page1b));
  const aRestartUnique = new Set(aRestart.dataSrcs).size;
  check(afterClickRestart.clicks === beforeRestart.clicks + 1 && stb.hand.hidden === true && !stb.img.className.includes('pat-squish') && aRestart.visible.length === 5 && aRestart.visible.every((e) => e.src === 'custom') && aRestartUnique === 5, 'После перезапуска клики продолжают общий счётчик, своя гифка руки (5 кадров) и сжатие работают', { clicks: afterClickRestart.clicks, frames: aRestart.frames, unique: aRestartUnique, handHidden: stb.hand.hidden, cls: stb.img.className });
  const expectedClicks = afterClickRestart.clicks;
  await browser.close();
  await sleep(500);

  browser = await launch();
  ({ worker: sw, extensionId } = await getWorker(browser));
  const finalStorage = await waitForDefaults(sw);
  check(
    finalStorage.clicks === expectedClicks && finalStorage.handX === 12 && finalStorage.handY === -8 && finalStorage.handScale === 85 && finalStorage.handAnimMs === 500 && finalStorage.handFollow === 65 &&
    Array.isArray(finalStorage.customHandFrames) && finalStorage.customHandFrames.length === 5 && Array.isArray(finalStorage.customHandDurations) && finalStorage.customHandDurations.length === 5 && finalStorage.customHandName === 'HPv4TRTawAE3uv-.gif' &&
    finalStorage.pitchRange === 6 && finalStorage.hitboxPercent === 80 && typeof finalStorage.customCat === 'string' && typeof finalStorage.customSound === 'string' && finalStorage.customSoundName === 'pat-03.wav' &&
    finalStorage.wobbleSquash === 18 && finalStorage.wobbleStretch === 8 && finalStorage.wobbleCompressMs === 120 && finalStorage.wobbleReleaseMs === 300 && finalStorage.wobbleTilt === 9 && finalStorage.wobbleRandom === 35,
    'Счётчик, рука (включая свою гифку и следование), тон, хитбокс, wobble, своя картинка и свой звук переживают ещё один перезапуск браузера',
    { expected: expectedClicks, actual: finalStorage.clicks, handX: finalStorage.handX, handY: finalStorage.handY, handScale: finalStorage.handScale, handAnimMs: finalStorage.handAnimMs, handFollow: finalStorage.handFollow, customHandFrames: finalStorage.customHandFrames && finalStorage.customHandFrames.length, pitchRange: finalStorage.pitchRange, hitboxPercent: finalStorage.hitboxPercent, wobble: [finalStorage.wobbleSquash, finalStorage.wobbleStretch, finalStorage.wobbleCompressMs, finalStorage.wobbleReleaseMs, finalStorage.wobbleTilt, finalStorage.wobbleRandom], customCat: typeof finalStorage.customCat, customSound: typeof finalStorage.customSound, soundName: finalStorage.customSoundName }
  );
  check(patWarnings.length === 0, 'Контент-скрипт не выдавал предупреждений при работе со своим звуком и картинкой', patWarnings);
  await browser.close();
  server.close();

  console.log('\n==============================');
  console.log(`PASSED: ${passCount}   FAILED: ${failures.length}`);
  if (failures.length) console.log('FAILED TESTS:\n - ' + failures.join('\n - '));
  process.exit(failures.length ? 1 : 0);
})().catch(async (e) => {
  console.error('TEST CRASH:', e);
  process.exit(2);
});
