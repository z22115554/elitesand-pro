'use strict';
// 音波背景（歌詞後景來源畫的頻譜圖形）：伺服器的頻譜分析、設定清理、後景頁的資料讀取，以及面板／顯示端的接線。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const spectrum = require('../server/services/spectrum-analysis');
const { SAMPLE_RATE } = require('../server/services/beat-analysis');
const Settings = require('../public/js/audio-viz-settings');

function tone(freq, seconds, amp = 0.5) {
  const out = new Float32Array(Math.round(SAMPLE_RATE * seconds));
  for (let i = 0; i < out.length; i++) out[i] = Math.sin(2 * Math.PI * freq * i / SAMPLE_RATE) * amp;
  return out;
}
const bandOf = (freq) => Math.floor(Math.log(freq / 40) / Math.log(10000 / 40) * spectrum.BANDS);

test('頻譜分析：單一頻率落在對應的頻帶，其他頻帶接近零', () => {
  for (const freq of [110, 1000, 5000]) {
    const result = spectrum.analyzeSpectrum(tone(freq, 4), SAMPLE_RATE);
    assert.equal(result.bands, spectrum.BANDS);
    assert.equal(result.rate, spectrum.RATE);
    assert.equal(result.frames, 4 * spectrum.RATE);
    assert.equal(result.data.length, result.frames * result.bands);
    const frame = result.data.subarray(80 * result.bands, 81 * result.bands);
    const peak = frame.indexOf(Math.max(...frame));
    assert.ok(Math.abs(peak - bandOf(freq)) <= 1, `${freq} Hz 的峰值在第 ${peak} 帶，預期 ${bandOf(freq)}`);
    assert.ok(frame[peak] > 200, '有聲音的頻帶接近滿格');
    const far = frame.filter((_, i) => Math.abs(i - peak) > 16); // 低頻的頻帶很窄，鄰近幾帶會有視窗的旁瓣
    assert.ok(Math.max(...far) < 40, '離得遠的頻帶不該被放大');
  }
});

test('頻譜分析：前半有聲、後半靜音時，靜音那段是零；整首靜音或太短回 null', () => {
  const mono = new Float32Array(SAMPLE_RATE * 6);
  mono.set(tone(440, 3));
  const result = spectrum.analyzeSpectrum(mono, SAMPLE_RATE);
  const quiet = result.data.subarray(5 * result.rate * result.bands, (5 * result.rate + 1) * result.bands);
  assert.equal(Math.max(...quiet), 0);
  assert.equal(spectrum.analyzeSpectrum(new Float32Array(SAMPLE_RATE * 4), SAMPLE_RATE), null);
  assert.equal(spectrum.analyzeSpectrum(tone(440, 0.5), SAMPLE_RATE), null);
});

test('頻譜檔：檔頭與長度要對得上，來源檔變了就不算有效', () => {
  const result = spectrum.analyzeSpectrum(tone(440, 3), SAMPLE_RATE);
  const stamp = { size: 12345, mtimeMs: 1700000000000 };
  const buf = spectrum.encode(result, stamp);
  assert.equal(buf.length, spectrum.HEADER_BYTES + result.frames * result.bands);
  assert.equal(buf.toString('ascii', 0, 4), 'ESP1');
  assert.ok(spectrum.isValid(buf, stamp));
  assert.ok(!spectrum.isValid(buf, { ...stamp, size: 1 }));
  assert.ok(!spectrum.isValid(buf.subarray(0, buf.length - 1), stamp));
  assert.ok(!spectrum.isValid(Buffer.from('nope'), stamp));
});

test('getSpectrum：算一次就寫快取，第二次不再解碼；音檔不存在回 null', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spectrum-'));
  try {
    const source = path.join(dir, 'song.bin');
    fs.writeFileSync(source, 'not really audio');
    assert.equal(await spectrum.getSpectrum(path.join(dir, 'missing.mp3'), { cacheDir: dir }), null);
    // 用假的 ffmpeg：一支把 PCM 寫到 stdout 的 node 腳本
    const pcm = Buffer.from(tone(440, 3).buffer);
    const fake = path.join(dir, 'pcm.raw');
    fs.writeFileSync(fake, pcm);
    const script = path.join(dir, 'fake-ffmpeg.js');
    fs.writeFileSync(script, `require('fs').appendFileSync(${JSON.stringify(path.join(dir, 'calls'))}, 'x'); process.stdout.write(require('fs').readFileSync(${JSON.stringify(fake)}));`);
    const launcher = path.join(dir, process.platform === 'win32' ? 'ffmpeg.cmd' : 'ffmpeg.sh');
    fs.writeFileSync(launcher, process.platform === 'win32' ? `@"${process.execPath}" "${script}"\r\n` : `#!/bin/sh\nexec "${process.execPath}" "${script}"\n`, { mode: 0o755 });
    if (process.platform === 'win32') return; // spawn 不能直接跑 .cmd；Windows 上這一段由上面的純函式測試涵蓋
    let queued = 0;
    const options = { cacheDir: path.join(dir, 'cache'), ffmpegPath: launcher, runQueued: (job) => { queued += 1; return job(); } };
    const first = await spectrum.getSpectrum(source, options);
    assert.ok(Buffer.isBuffer(first) && spectrum.isValid(first));
    const second = await spectrum.getSpectrum(source, options);
    assert.ok(first.equals(second));
    assert.equal(queued, 1, '解碼要排進 ffmpeg 佇列，而且只排一次');
    assert.equal(fs.readFileSync(path.join(dir, 'calls'), 'utf8'), 'x');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('設定清理：任何輸入都得到完整合法的設定', () => {
  assert.deepEqual(Settings.sanitize(null), { ...Settings.DEFAULTS });
  assert.equal(Settings.DEFAULTS.on, false, '預設關：沒開的人畫面跟以前一樣');
  const dirty = Settings.sanitize({ on: 'yes', style: 'laser', colorMode: 'x', color1: 'red', color2: '#ABCDEF', size: 9999, opacity: -3, ringX: '30', ringY: NaN, extra: 1 });
  assert.deepEqual(dirty, { on: false, style: 'ring', colorMode: 'lyric', color1: '#ffb86b', color2: '#abcdef', size: 200, opacity: 20, ringX: 30, ringY: 45 });
  for (const style of Settings.STYLES) assert.equal(Settings.sanitize({ on: true, style }).style, style);
});

test('伺服器：/spectrum 跟 /audio 同一套存取規則；歌詞設定的 audioViz 經過清理且只發專屬事件', () => {
  const server = read('server/index.js');
  assert.ok(server.includes("app.use(['/audio', '/beatmap', '/spectrum',"));
  assert.ok(server.includes("app.get('/spectrum/:id'"));
  assert.ok(/spectrum-analysis'\)\.getSpectrum\([\s\S]{0,200}runFfmpegQueued/.test(server), '解碼要走 ffmpeg 佇列（鐵則 12）');
  const handler = read('server/routes/handlers/lyrics.js');
  assert.ok(handler.includes('settings.audioViz = sanitizeAudioViz(settings.audioViz)'));
  const update = handler.slice(handler.indexOf("socket.on('lyric-settings:update'"), handler.indexOf('// ─── 手動歌詞覆蓋 ───'));
  assert.ok(!update.split('\n').some((line) => !line.trim().startsWith('//') && line.includes('broadcastState(')), 'lyric-settings:update 不可以整包廣播（鐵則 5）');
});

function loadDisplayViz(overrides = {}) {
  const win = {
    AudioVizSettings: Settings,
    location: { search: '' },
    innerWidth: 1920, innerHeight: 1080,
    addEventListener() {},
    ...overrides,
  };
  const context = vm.createContext({
    window: win, document: overrides.document || { getElementById: () => null, createElement: () => ({ getContext: () => null, style: {}, setAttribute() {} }) },
    performance: overrides.performance || { now: () => 0 },
    requestAnimationFrame: overrides.requestAnimationFrame || (() => 0), setTimeout, clearTimeout,
    URLSearchParams, AbortController, DataView, Uint8Array, Float32Array, Map, Math, String, Number, Object, console,
    fetch: overrides.fetch,
  });
  vm.runInContext(read('public/js/display-audio-viz.js'), context);
  return win.DisplayAudioViz;
}

test('後景頁：讀得懂伺服器的頻譜格式，取樣時相鄰兩格內插，超出範圍是零', () => {
  const viz = loadDisplayViz();
  const result = { bands: 48, rate: 40, frames: 3, data: new Uint8Array(48 * 3) };
  result.data.fill(0, 0, 48); result.data.fill(255, 48, 96); result.data.fill(51, 96, 144);
  const buf = spectrum.encode(result, { size: 1, mtimeMs: 2 });
  const parsed = viz._parseSpectrum(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length));
  assert.equal(parsed.bands, 48);
  assert.equal(parsed.rate, 40);
  assert.equal(parsed.frames, 3);
  const out = new Float32Array(48);
  const entry = { status: 'ok', ...parsed };
  assert.ok(viz._sampleSpectrum(entry, 1 / 80, out));
  assert.ok(Math.abs(out[0] - 0.5) < 1e-6, '第 0 格與第 1 格的中間');
  viz._sampleSpectrum(entry, 1 / 40, out);
  assert.ok(Math.abs(out[47] - 1) < 1e-6);
  viz._sampleSpectrum(entry, 99, out);
  assert.equal(out[0], 0);
  assert.equal(viz._sampleSpectrum({ status: 'loading' }, 0, out), false);
  assert.equal(viz._parseSpectrum(new ArrayBuffer(8)), null);
  assert.equal(viz._parseSpectrum(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length - 1)), null);
});

test('後景頁：沒帶 audioViz 的設定更新不會把音波關掉；沒掛上（不是後景頁）就不取頻譜', () => {
  const fetched = [];
  const viz = loadDisplayViz({ fetch: (url) => { fetched.push(url); return Promise.resolve({ ok: false }); } });
  viz.applySettings({ audioViz: { on: true, style: 'wave' } });
  viz.applySettings({ activeColor: '#ff0000' });
  assert.equal(viz._state().settings.on, true);
  assert.equal(viz._state().settings.style, 'wave');
  viz.setTrack({ id: 'song-1' });
  assert.deepEqual(fetched, [], '前景頁載入了這支腳本也不發請求');
});

function spectrumFetchFixture() {
  const requests = [];
  const doc = {
    getElementById: (id) => id === 'karaoke-display' ? { firstChild: null, insertBefore() {} } : null,
    createElement: () => ({ getContext: () => ({ clearRect() {} }), style: {}, setAttribute() {} }),
  };
  const viz = loadDisplayViz({
    document: doc,
    fetch: (url) => new Promise((resolve, reject) => { requests.push({ url, resolve, reject }); }),
  });
  viz.attach({ getTimeMs: () => 1000 });
  const apply = (on) => viz.applySettings({ audioViz: { on } });
  const status = (id) => viz._state().cache.find(([key]) => key === id)?.[1];
  const tick = () => new Promise(setImmediate);
  const valid = () => {
    const bytes = spectrum.encode({ bands: 48, rate: 40, frames: 1, data: new Uint8Array(48) }, { size: 1, mtimeMs: 2 });
    return { ok: true, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) };
  };
  return { viz, requests, apply, status, tick, valid };
}

test('後景頁：暫時取不到頻譜時，只在重新開啟或重新進入歌曲時重試', async () => {
  const f = spectrumFetchFixture();
  f.viz.setTrack({ id: 'song-a' });
  f.apply(true);
  f.requests[0].resolve({ ok: false, status: 503 });
  await f.tick();
  for (let i = 0; i < 8; i++) f.apply(true); // 伺服器可能反覆推送完整設定
  assert.equal(f.requests.length, 1);
  f.apply(false);
  f.apply(true);
  assert.equal(f.requests.length, 2);
  f.apply(false);
  f.apply(true);
  assert.equal(f.requests.length, 2, '重新開啟不會重送還在等待的請求');
  f.requests[1].reject(new Error('offline'));
  await f.tick();
  f.viz.setTrack(null);
  f.viz.setTrack({ id: 'song-a' });
  assert.equal(f.requests.length, 3);
  f.requests[2].resolve(f.valid());
  await f.tick();
  assert.equal(f.status('song-a'), 'ok');
  f.apply(false);
  f.apply(true);
  f.viz.setTrack(null);
  f.viz.setTrack({ id: 'song-a' });
  assert.equal(f.requests.length, 3, '有有效頻譜後重用原快取');
});

test('後景頁：明確不存在、整首無頻譜與壞格式不會反覆發出請求', async () => {
  for (const result of [
    { ok: false, status: 404 },
    { ok: false, status: 422 },
    { ok: true, arrayBuffer: async () => new ArrayBuffer(16) },
  ]) {
    const f = spectrumFetchFixture();
    f.viz.setTrack({ id: 'song-missing' });
    f.apply(true);
    f.requests[0].resolve(result);
    await f.tick();
    f.apply(false);
    f.apply(true);
    f.viz.setTrack(null);
    f.viz.setTrack({ id: 'song-missing' });
    assert.equal(f.status('song-missing'), 'none');
    assert.equal(f.requests.length, 1);
  }
});

test('後景預覽：停穩的真頻譜保留最後一幀，跳轉、調整與續播仍立即反映', async () => {
  let now = 1, next, restored, draws = 0, position = 0, playing = false;
  const ctx = {
    clearRect() { draws++; }, beginPath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {},
    closePath() {}, fill() {}, stroke() {}, createLinearGradient: () => ({ addColorStop() {} }),
  };
  const bytes = spectrum.encode({ bands: 48, rate: 10, frames: 10, data: new Uint8Array(480).fill(120) }, { size: 1, mtimeMs: 2 });
  const viz = loadDisplayViz({
    document: {
      getElementById: id => id === 'karaoke-display' ? { insertBefore() {} } : null,
      createElement: () => ({ getContext: () => ctx, style: {}, setAttribute() {},
        addEventListener(type, fn) { if (type === 'contextrestored') restored = fn; } }),
    },
    performance: { now: () => now },
    requestAnimationFrame(fn) { next = fn; return 1; },
    fetch: async () => ({ ok: true, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) }),
  });
  function step(count = 1) {
    const before = draws;
    while (count-- > 0) { now += 100; const callback = next; next = null; callback(); }
    return draws - before;
  }
  viz.attach({ isPreview: true, isPlaying: () => playing, getTimeMs: () => position });
  viz.applySettings({ audioViz: { on: true, style: 'wave' } });
  assert.equal(step(5), 5, '沒有歌曲時繼續示意動畫');
  viz.setTrack({ id: 'local-song' });
  await new Promise(setImmediate);
  assert.ok(step(180) > 0);
  assert.equal(step(30), 0);
  restored();
  assert.equal(step(), 1, '畫布恢復');
  position = 300;
  assert.equal(step(), 1, '暫停時改變位置');
  assert.equal(step(), 0);
  viz.applySettings({ activeColor: '#ff00ff' });
  assert.equal(step(), 1);
  playing = true;
  assert.equal(step(), 1);
  assert.ok(viz._state().bass > 0, '下一幀已取樣');
  playing = false;
  assert.ok(step(180) > 0, '先讓殘影淡出');
  assert.equal(step(30), 0);
  viz.setTrack(null);
  assert.equal(step(5), 5, '移除歌曲回到示意動畫');
});

test('顯示端接線：只有後景頁掛上、緊急隱藏會一起藏、時間用音訊時間', () => {
  const display = read('public/js/display.js');
  const attachAt = display.indexOf('window.DisplayAudioViz.attach(');
  const backBranch = display.indexOf('if (isBackLayer || isSpoutBack) {');
  const frontBranch = display.indexOf('} else if (!isPreviewClient) {', backBranch);
  assert.ok(attachAt > backBranch && attachAt < frontBranch, 'attach 只在後景頁的分支裡');
  assert.ok(display.includes('getTimeMs: () => getCurrentTimeMs()'));
  assert.ok(/function applyEmergencyHide\([^)]*\) \{[\s\S]{0,700}DisplayAudioViz\.setHidden\(true\)/.test(display));
  assert.ok(/function clearEmergencyHide\(\) \{[\s\S]{0,700}DisplayAudioViz\.setHidden\(false\)/.test(display));
  assert.ok(display.includes("d.type === 'audio-viz:preview'"));
  const html = read('public/display.html');
  assert.ok(html.indexOf('/js/audio-viz-settings.js') < html.indexOf('/js/display-audio-viz.js'));
  assert.ok(html.indexOf('/js/display-audio-viz.js') < html.indexOf('/js/display.js"'));
  const viz = read('public/js/display-audio-viz.js');
  assert.ok(!viz.includes('shadowBlur ='), '不用 shadowBlur（軟體繪製會掉幀）');
  assert.ok(!/position:\s*fixed|background(-color)?\s*[:=]\s*['"]?(#000|black)/i.test(viz), '不可以有蓋住畫面的底色（鐵則 11）');
});

test('面板：通用設定（不進模板快照）、五語文字、NEW 標記與更新說明都登記了', () => {
  const html = read('public/index.html');
  for (const id of ['audio-viz-card', 'audio-viz-on', 'audio-viz-size', 'audio-viz-opacity', 'audio-viz-ring-x', 'audio-viz-ring-y', 'audio-viz-color1', 'audio-viz-color2', 'audio-viz-status']) {
    assert.ok(html.includes(`id="${id}"`), id);
  }
  for (const style of Settings.STYLES) assert.ok(html.includes(`data-audio-viz-style="${style}"`));
  assert.ok(/id="audio-viz-card"[\s\S]{0,700}data-new-feature="audio-viz"/.test(html));
  assert.ok(!/data-ls-control="audioViz/.test(html), '不走各模板的 data-ls-control');
  assert.ok(html.indexOf('/js/jizura-back-preview.js') < html.indexOf('/js/app-audio-viz.js'));
  assert.ok(read('public/js/new-badges.js').includes("'audio-viz':"));
  const whatsNew = require('../public/js/whats-new-data');
  assert.ok([...whatsNew.UNRELEASED, ...whatsNew.RELEASES.flatMap((r) => r.items)].some((item) => item.feature === 'audio-viz'));
  assert.ok(read('public/js/output-slim.js').includes("byId('audio-viz-card')"));
  const defaults = require('../public/js/lyric-template-defaults');
  assert.ok(!JSON.stringify(defaults).includes('audioViz'), '不放進各模板的預設值，切模板才不會連動');
  const panel = read('public/js/app-audio-viz.js');
  assert.ok(panel.includes("sendWithCallback('lyric-settings:update', { audioViz: current }"));
  assert.ok(!panel.includes('localStorage'), '伺服器是唯一真實來源（鐵則 4）');
  assert.ok(read('public/js/jizura-back-preview.js').includes('(enabled || vizEnabled)'));
  const i18n = read('public/js/i18n.js');
  const keys = new Set([...html.matchAll(/data-i18n(?:-title)?="(audioViz\.[A-Za-z0-9]+)"/g)].map((m) => m[1]));
  keys.add('audioViz.statusConnected');
  assert.ok(keys.size >= 20);
  for (const key of keys) {
    const row = new RegExp(`'${key.replace('.', '\\.')}': \\[(.*)\\],`).exec(i18n);
    assert.ok(row, `缺翻譯：${key}`);
    assert.equal(vm.runInNewContext(`[${row[1]}]`).length, 5, `${key} 要有五個語言`);
  }
});

test('打包：伺服器也會 require 的 audio-viz-settings.js 不可以被併進 bundle 後刪掉', () => {
  const bundler = read('tools/build-production-bundles.js');
  const list = bundler.slice(bundler.indexOf('const SERVER_REQUIRED_PUBLIC_JS = ['), bundler.indexOf('];', bundler.indexOf('const SERVER_REQUIRED_PUBLIC_JS = [')));
  assert.ok(list.includes("'audio-viz-settings.js'"));
});
