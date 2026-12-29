/* Проверка звуковой части content.js: декодирование WAV, запуск клипов, громкость, случайный выбор. */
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
  if (!found) throw new Error('Не найден Chrome for Testing. Задайте PAT_CHROME_PATH.');
  return found;
}

const CHROME = findChrome();
const EXT = path.join(__dirname, '..', 'extension');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let passed = 0;
const failed = [];
function check(cond, name, details) {
  if (cond) { passed++; console.log('PASS  ' + name); }
  else { failed.push(name); console.log('FAIL  ' + name + (details !== undefined ? ' :: ' + JSON.stringify(details) : '')); }
}
const approx = (a, b, tol) => Math.abs(a - b) <= tol;

const MIME = { '.wav': 'audio/wav', '.png': 'image/png', '.js': 'text/javascript', '.html': 'text/html; charset=utf-8', '.json': 'application/json', '.mp3': 'audio/mpeg' };

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent(req.url.split('?')[0]);
      if (urlPath === '/harness') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end('<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>Audio harness</title><style>body{margin:0;font-family:Arial;background:#eef2f7;min-height:100vh}</style></head><body><h1 style="padding:30px">Audio harness</h1></body></html>');
        return;
      }
      if (urlPath === '/favicon.ico') { res.writeHead(204); res.end(); return; }
      if (urlPath.startsWith('/ext/')) {
        const rel = urlPath.slice('/ext/'.length);
        const file = path.join(EXT, rel);
        if (!file.startsWith(EXT) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); res.end('not found'); return; }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
        res.end(fs.readFileSync(file));
        return;
      }
      res.writeHead(404); res.end('not found');
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

(async () => {
  const server = await startServer();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    args: ['--no-first-run', '--no-default-browser-check', '--autoplay-policy=no-user-gesture-required', '--mute-audio'],
    defaultViewport: { width: 1200, height: 800 }
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.goto(base + '/harness', { waitUntil: 'load' });

  // Моки chrome.* и инструментированный AudioContext (настоящий, но с журналом вызовов).
  await page.evaluate(() => {
    const mock = {
      store: { enabled: true, volume: 0.1, pitchRange: 2, size: 300, handX: -10, handY: 20, handScale: 62, handAnimMs: 180, handFollow: 50, clicks: 0, posX: 0.9776478679504814, posY: 0.81745099308954, wobbleSquash: 30, wobbleStretch: 5, wobbleCompressMs: 90, wobbleReleaseMs: 270, wobbleTilt: 5, wobbleRandom: 50, hitboxPercent: 55, customCat: null, customCatAspect: 889 / 1364, customSound: null, customSoundName: '' },
      listeners: [],
      sent: [],
      patch(p) {
        const changes = {};
        for (const [k, v] of Object.entries(p)) { changes[k] = { oldValue: this.store[k], newValue: v }; this.store[k] = v; }
        for (const fn of this.listeners) fn(changes, 'local');
      }
    };
    window.__mock = mock;
    window.chrome = {
      runtime: {
        getURL: (p) => `/ext/${p}`,
        sendMessage: async (msg) => {
          mock.sent.push(msg);
          if (msg && msg.type === 'pat:increment') { mock.store.clicks += 1; return { ok: true, clicks: mock.store.clicks }; }
          return { ok: true };
        },
        onMessage: { addListener: (fn) => { mock.onMessage = fn; } }
      },
      storage: {
        local: {
          get: async (keys) => {
            const out = {};
            const list = Array.isArray(keys) ? keys : keys && typeof keys === 'object' ? Object.keys(keys) : Object.keys(mock.store);
            for (const k of list) if (k in mock.store) out[k] = mock.store[k];
            return out;
          },
          set: async (patch) => { mock.patch(patch); }
        },
        onChanged: { addListener: (fn) => mock.listeners.push(fn) }
      }
    };

    const audio = { contexts: 0, decodes: [], starts: [], stops: [], errors: [], active: 0, maxActive: 0 };
    window.__audio = audio;
    let decodeIndex = 0;
    const NativeAC = window.AudioContext;
    class TestAudioContext extends NativeAC {
      constructor(options) {
        super(options);
        audio.contexts += 1;
        audio.lastContext = this;
        this.__decodeCounter = 0;
        window.__testCtx = this;
      }
      createGain() {
        const node = super.createGain();
        this.__gain = node;
        const param = node.gain;
        this.__plannedGain = param.value;
        const origSet = param.setValueAtTime.bind(param);
        param.setValueAtTime = (value, time) => { this.__plannedGain = value; audio.lastGainSet = value; return origSet(value, time); };
        const origTarget = param.setTargetAtTime.bind(param);
        param.setTargetAtTime = (value, time, tc) => { this.__plannedGain = value; audio.lastGainSet = value; return origTarget(value, time, tc); };
        return node;
      }
      decodeAudioData(data, success, failure) {
        const index = this.__decodeCounter++;
        return super.decodeAudioData(data, (buffer) => {
          buffer.__clipIndex = index;
          audio.decodes.push({ index, duration: buffer.duration, length: buffer.length, channels: buffer.numberOfChannels, sampleRate: buffer.sampleRate });
          if (success) success(buffer);
        }, (err) => { if (failure) failure(err); });
      }
      createBufferSource() {
        const ctx = this;
        const source = super.createBufferSource();
        const origStart = source.start.bind(source);
        const origStop = source.stop.bind(source);
        source.start = (...args) => {
          const b = source.buffer;
          const entry = { clip: b ? b.__clipIndex : -1, duration: b ? b.duration : 0, channels: b ? b.numberOfChannels : 0, sampleRate: b ? b.sampleRate : 0, plannedGain: ctx.__plannedGain, gainValue: ctx.__gain ? ctx.__gain.gain.value : null, detune: source.detune ? source.detune.value : null, playbackRate: source.playbackRate ? source.playbackRate.value : null, state: ctx.state, t: performance.now() };
          audio.starts.push(entry);
          audio.active += 1;
          audio.maxActive = Math.max(audio.maxActive, audio.active);
          source.addEventListener('ended', () => { audio.active -= 1; });
          return origStart(...args);
        };
        source.stop = (...args) => { audio.stops.push({ t: performance.now() }); return origStop(...args); };
        return source;
      }
    }
    window.AudioContext = TestAudioContext;
    window.webkitAudioContext = TestAudioContext;
  });

  await page.addScriptTag({ path: path.join(EXT, 'content', 'content.js') });
  await sleep(500);

  const catState = () => page.evaluate(() => {
    const host = document.querySelector('#pat-the-cat-root');
    if (!host) return { mounted: false };
    const sr = host.shadowRoot;
    const wrap = sr.querySelector('.pat-cat');
    const hand = sr.querySelector('.pat-hand');
    const r = wrap.getBoundingClientRect();
    return { mounted: true, x: r.x + r.width * 0.55, y: r.y + r.height * 0.55, handHidden: hand.hidden, hasCounter: Boolean(sr.querySelector('.pat-counter')), wrapW: r.width };
  });

  const clickCatAt = async (x, y) => { await page.mouse.click(x, y); };

  // 1. Кот включён по умолчанию, но до клика ничего не создаётся.
  let audio = await page.evaluate(() => ({ ...window.__audio, contexts: window.__audio.contexts, starts: window.__audio.starts.length, decodes: window.__audio.decodes.length }));
  check(audio.contexts === 0 && audio.starts === 0 && audio.decodes === 0, 'До клика AudioContext не создаётся', audio);
  check((await catState()).mounted === true, 'Кот включён по умолчанию и есть на странице', await catState());

  // 2. Кот на странице: контекст всё ещё не создан, рука скрыта.
  await sleep(600);
  let st = await catState();
  audio = await page.evaluate(() => ({ contexts: window.__audio.contexts, starts: window.__audio.starts.length, decodes: window.__audio.decodes.length }));
  check(st.mounted === true && st.handHidden === true && audio.contexts === 0 && audio.starts === 0, 'При включённом по умолчанию коте (до клика) звук не запускается и AudioContext не создаётся', { st, audio });

  // 3. Первый клик: декодированы 6 WAV, запущен ровно один источник с громкостью 10%.
  await clickCatAt(st.x, st.y);
  // Ждём, пока клип декодируется и запустится (на медленной машине это может занять больше миллисекунды),
  // затем даём звуку (~150 мс) и анимации руки (300 мс) завершиться.
  for (let i = 0; i < 40; i++) {
    const started = await page.evaluate(() => window.__audio.starts.length > 0);
    if (started) break;
    await sleep(100);
  }
  await sleep(600);
  let data = await page.evaluate(() => ({ audio: { contexts: window.__audio.contexts, starts: window.__audio.starts, decodes: window.__audio.decodes, errors: window.__audio.errors, active: window.__audio.active, lastGainSet: window.__audio.lastGainSet }, sent: window.__mock.sent.length, clicks: window.__mock.store.clicks, handHidden: document.querySelector('#pat-the-cat-root').shadowRoot.querySelector('.pat-hand').hidden }));
  check(data.audio.contexts === 1, 'Первый клик создал один AudioContext', data.audio.contexts);
  check(data.audio.decodes.length === 6 && data.audio.decodes.every((d) => d.channels === 2 && d.sampleRate === 48000 && d.duration > 0.11 && d.duration < 0.16), 'Все 6 WAV корректно декодированы (2 канала, 48 кГц, 0.12–0.15 с)', data.audio.decodes);
  check(data.audio.starts.length === 1 && data.audio.starts[0].channels === 2 && approx(data.audio.starts[0].plannedGain, 0.1, 1e-6) && data.audio.starts[0].state === 'running', 'Первый клик запустил ровно один звук с громкостью 10%', data.audio.starts);
  check(data.audio.starts[0].detune !== null && Math.abs(data.audio.starts[0].detune) <= 200 + 1e-6, 'Первый клик применяет случайный разброс тона ±2 полутона (detune в пределах ±200 центов)', { detune: data.audio.starts[0].detune });
  check(data.sent === 1 && data.clicks === 1 && data.handHidden === true && data.audio.active === 0, 'После первого клика: счётчик +1, рука скрыта, звук закончился', { sent: data.sent, clicks: data.clicks, active: data.audio.active });

  // 4. Много кликов: каждый клик — ровно один запуск; без повторов подряд; все 6 клипов встречаются.
  await page.evaluate(() => { window.__audio.starts.length = 0; window.__mock.sent.length = 0; });
  st = await catState();
  const clickCount = 96;
  for (let i = 0; i < clickCount; i++) {
    await page.mouse.click(st.x, st.y);
    await sleep(35);
  }
  await sleep(600);
  data = await page.evaluate(() => ({ starts: window.__audio.starts, sent: window.__mock.sent.length, clicks: window.__mock.store.clicks, active: window.__audio.active, maxActive: window.__audio.maxActive, handHidden: document.querySelector('#pat-the-cat-root').shadowRoot.querySelector('.pat-hand').hidden }));
  const clips = data.starts.map((s) => s.clip);
  const repeatsAdjacent = clips.some((c, i) => i > 0 && c === clips[i - 1]);
  const uniqueClips = Array.from(new Set(clips)).sort((a, b) => a - b);
  check(data.starts.length === clickCount && data.sent === clickCount && data.clicks === 1 + clickCount, 'Каждый из 96 кликов запускает ровно один звук и увеличивает счётчик на 1', { starts: data.starts.length, sent: data.sent, clicks: data.clicks });
  check(clips.every((c) => c >= 0 && c <= 5) && !repeatsAdjacent, 'Один и тот же клип не играет два раза подряд', clips);
  check(uniqueClips.length === 6, 'В случайной выборке встретились все 6 клипов Pat', uniqueClips);
  const detunes = data.starts.map((s) => s.detune);
  const detuneSpread = Math.max(...detunes) - Math.min(...detunes);
  check(detunes.every((d) => typeof d === 'number' && Math.abs(d) <= 200 + 1e-6) && detuneSpread > 50 && new Set(detunes.map((d) => d.toFixed(3))).size > 20, 'Разброс тона ±2 полутона: каждый клик получает случайный detune, высота звука не одинаковая', { min: Math.min(...detunes), max: Math.max(...detunes), spread: detuneSpread, unique: new Set(detunes.map((d) => d.toFixed(3))).size });
  check(data.maxActive >= 2, 'При быстрых кликах звуки могут накладываться (несколько источников одновременно)', { maxActive: data.maxActive });
  check(data.handHidden === true && data.active === 0, 'После серии кликов рука скрыта, активных источников нет', { handHidden: data.handHidden, active: data.active });

  // 5. Громкость: 25% и 0% применяются к gain и к следующим клипам.
  await page.evaluate(() => { window.__audio.starts.length = 0; window.__mock.patch({ volume: 0.25 }); });
  await sleep(250);
  let gainAfterPatch = await page.evaluate(() => ({ planned: window.__testCtx.__plannedGain, value: window.__testCtx.__gain.gain.value, lastGainSet: window.__audio.lastGainSet }));
  check(approx(gainAfterPatch.planned, 0.25, 1e-6) && approx(gainAfterPatch.lastGainSet, 0.25, 1e-6), 'Смена громкости на 25% сразу применяется к GainNode', gainAfterPatch);
  await clickCatAt(st.x, st.y);
  await sleep(300);
  data = await page.evaluate(() => ({ starts: window.__audio.starts }));
  check(data.starts.length === 1 && approx(data.starts[0].plannedGain, 0.25, 1e-6), 'Клик при громкости 25% запускает звук с gain 0.25', data.starts);

  await page.evaluate(() => { window.__audio.starts.length = 0; window.__mock.patch({ volume: 0 }); });
  await sleep(250);
  await clickCatAt(st.x, st.y);
  await sleep(300);
  data = await page.evaluate(() => ({ starts: window.__audio.starts, clicks: window.__mock.store.clicks, planned: window.__testCtx.__plannedGain }));
  check(data.starts.length === 1 && approx(data.starts[0].plannedGain, 0, 1e-6) && data.clicks === 1 + clickCount + 2, 'При громкости 0% звук запускается беззвучно, счётчик и анимация работают', { starts: data.starts, clicks: data.clicks });

  // 5а. Настройка разброса тона: 0 — без отклонения, 6 — в пределах ±600 центов.
  await page.evaluate(() => { window.__mock.patch({ volume: 0.1, pitchRange: 0 }); window.__audio.starts.length = 0; });
  await sleep(200);
  await clickCatAt(st.x, st.y);
  await sleep(300);
  await clickCatAt(st.x, st.y);
  await sleep(300);
  data = await page.evaluate(() => ({ starts: window.__audio.starts }));
  check(data.starts.length === 2 && data.starts.every((s) => approx(s.detune, 0, 1e-9)), 'При разбросе тона 0 пт звук всегда одной высоты (detune = 0)', data.starts.map((s) => s.detune));

  await page.evaluate(() => { window.__mock.patch({ pitchRange: 6 }); window.__audio.starts.length = 0; });
  await sleep(200);
  for (let i = 0; i < 6; i++) { await page.mouse.click(st.x, st.y); await sleep(70); }
  await sleep(450);
  data = await page.evaluate(() => ({ starts: window.__audio.starts, pitch: window.__mock.store.pitchRange }));
  const detunes6 = data.starts.map((s) => s.detune);
  check(data.pitch === 6 && data.starts.length === 6 && detunes6.every((d) => Math.abs(d) <= 600 + 1e-6) && Math.max(...detunes6) - Math.min(...detunes6) > 100, 'При разбросе тона ±6 полутонов detune остаётся в пределах ±600 центов и заметно варьируется', detunes6);

  // 5б. Свой звук: при наличии customSound играет только он (с тем же разбросом тона и громкостью).
  const pat05 = fs.readFileSync(path.join(EXT, 'assets', 'pat', 'pat-05.wav'));
  const customSoundUrl = 'data:audio/wav;base64,' + pat05.toString('base64');
  await page.evaluate((url) => { window.__mock.patch({ customSound: url, customSoundName: 'my-pat.wav', pitchRange: 0 }); window.__audio.starts.length = 0; }, customSoundUrl);
  await sleep(200);
  await clickCatAt(st.x, st.y);
  await sleep(450);
  data = await page.evaluate(() => ({ starts: window.__audio.starts, decodes: window.__audio.decodes.length }));
  const customStart = data.starts[data.starts.length - 1];
  check(data.starts.length === 1 && customStart && customStart.clip === 6 && customStart.duration > 0.14 && customStart.duration < 0.16, 'Свой звук декодируется из data URL и заменяет звуки Pat (играет только он)', { starts: data.starts, decodes: data.decodes });

  await page.evaluate(() => { window.__mock.patch({ pitchRange: 4 }); window.__audio.starts.length = 0; });
  await sleep(150);
  for (let i = 0; i < 4; i++) { await page.mouse.click(st.x, st.y); await sleep(80); }
  await sleep(450);
  data = await page.evaluate(() => ({ starts: window.__audio.starts }));
  const customDetunes = data.starts.map((s) => s.detune);
  check(data.starts.length === 4 && data.starts.every((s) => s.clip === 6) && customDetunes.every((d) => Math.abs(d) <= 400 + 1e-6) && Math.max(...customDetunes) - Math.min(...customDetunes) > 50, 'К своему звуку тоже применяется настраиваемый разброс тона', customDetunes);

  await page.evaluate(() => { window.__mock.patch({ customSound: null, customSoundName: '', pitchRange: 0 }); window.__audio.starts.length = 0; });
  await sleep(200);
  await clickCatAt(st.x, st.y);
  await sleep(350);
  data = await page.evaluate(() => ({ starts: window.__audio.starts }));
  check(data.starts.length === 1 && data.starts[0].clip >= 0 && data.starts[0].clip <= 5, 'После удаления своего звука снова играют звуки Pat', data.starts);

  // 6. Выключение кота останавливает активные источники и убирает оверлей.
  await page.evaluate(() => { window.__mock.patch({ volume: 0.8 }); });
  await sleep(150);
  await page.evaluate(() => { window.__mock.patch({ enabled: false }); });
  await sleep(350);
  const afterDisable = await page.evaluate(() => ({ mounted: !!document.querySelector('#pat-the-cat-root'), active: window.__audio.active }));
  check(afterDisable.mounted === false, 'Выключение убирает кота', afterDisable);

  // 7. Ответ на ping.
  const pong = await page.evaluate(() => new Promise((resolve) => { const ret = window.__mock.onMessage({ type: 'pat:ping' }, {}, resolve); if (ret !== false) resolve('bad-return'); }));
  check(pong && pong.ok === true, 'Контент-скрипт отвечает на pat:ping', pong);

  check(errors.filter((e) => !e.includes('favicon')).length === 0, 'Нет JS-ошибок в аудио-харнессе', errors);
  await browser.close();
  server.close();

  console.log(`\nPASSED: ${passed}   FAILED: ${failed.length}`);
  if (failed.length) console.log('FAILED:\n - ' + failed.join('\n - '));
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error('AUDIO TEST CRASH:', e); process.exit(2); });
