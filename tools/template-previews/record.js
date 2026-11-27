#!/usr/bin/env node
'use strict';

/**
 * 歌詞模板選擇器的動態預覽產生器
 *
 *   node tools/template-previews/record.js            # 重錄全部模板
 *   node tools/template-previews/record.js --only ktv,aura
 *
 * 做的事：
 *   1. 起一個隔離資料夾的本機伺服器（或用 --base 指定已在跑的伺服器）
 *   2. 用 Playwright 開真正的 /display（OBS 來源同一頁），把 socket 換成本機假連線，
 *      從 display 頁的 LyricTemplates 註冊表讀出「目前有哪些模板」——之後新增模板，重跑就會多一段
 *   3. 每個模板：套上該模板的預設外觀（lyric-template-defaults.js）、載入自編示範歌（demo-song.js）、
 *      墊上同一張假直播背景（stage-background.js），用虛擬時鐘一格一格推進、逐格截圖
 *   4. 用 ffmpeg 把「第二輪」接成可以無縫循環的短片（接縫用 0.5 秒交叉淡化），輸出 WebM（VP9）
 *      與靜態首格 WebP，寫進 public/assets/template-previews/，並更新 manifest.json
 *
 * 需要：Playwright（已在 devDependencies）與 PATH 上的 ffmpeg（含 libvpx-vp9、libwebp）。
 * Chromium 找不到時可用 --chromium <路徑> 或環境變數 PREVIEW_CHROMIUM 指定。
 * 錄製時會連 Google Fonts 取得與 OBS 實際相同的字型；其他對外連線一律擋掉。
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn, execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const demo = require('./demo-song');
const { stageBackgroundDataUrl } = require('./stage-background');
const { templateDefaults } = require(path.join(ROOT, 'public', 'js', 'lyric-template-defaults.js'));

const DEFAULT_OUT = path.join(ROOT, 'public', 'assets', 'template-previews');
const FPS = 30;
const XFADE_MS = 500;
const OUT_W = 640;
const OUT_H = 360;
const MANIFEST_VERSION = 1;

// 每個模板錄製時額外套的設定（只在「預設值看不出模板特色」時才加；這裡的值就是使用者點下去會看到的預設）。
// 文字PV 每首歌的編排不同：用固定的曲目 id 讓規劃結果固定，挑一組有代表性的（見 --jizura-seed）。
const TEMPLATE_RECORDING_OVERRIDES = {};

function parseArgs(argv) {
  const args = { only: null, out: DEFAULT_OUT, base: null, chromium: process.env.PREVIEW_CHROMIUM || null, keepFrames: null, jizuraSeed: 'preview-1', fps: FPS };
  for (let i = 2; i < argv.length; i += 1) {
    const v = argv[i];
    if (v === '--only') args.only = argv[++i].split(',').map((s) => s.trim()).filter(Boolean);
    else if (v === '--out') args.out = path.resolve(argv[++i]);
    else if (v === '--base') args.base = argv[++i].replace(/\/$/, '');
    else if (v === '--chromium') args.chromium = argv[++i];
    else if (v === '--keep-frames') args.keepFrames = path.resolve(argv[++i]);
    else if (v === '--jizura-seed') args.jizuraSeed = argv[++i];
    else if (v === '--help' || v === '-h') { console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0]); process.exit(0); }
    else throw new Error(`未知參數：${v}`);
  }
  return args;
}

function findChromium(explicit) {
  if (explicit) return explicit;
  const roots = [process.env.PLAYWRIGHT_BROWSERS_PATH, '/opt/pw-browsers', path.join(os.homedir(), '.cache', 'ms-playwright')].filter(Boolean);
  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    const dirs = fs.readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse();
    for (const d of dirs) {
      for (const rel of ['chrome-linux64/chrome', 'chrome-linux/chrome', 'chrome-win/chrome.exe', 'chrome-win64/chrome.exe', 'chrome-mac/Chromium.app/Contents/MacOS/Chromium']) {
        const p = path.join(root, d, rel);
        if (fs.existsSync(p)) return p;
      }
    }
  }
  return null;
}

async function launchBrowser(explicit) {
  const { chromium } = require('playwright');
  try {
    return await chromium.launch({ executablePath: explicit || undefined });
  } catch (error) {
    const fallback = findChromium(null);
    if (!fallback || fallback === explicit) throw error;
    return chromium.launch({ executablePath: fallback });
  }
}

function httpOk(url) {
  return new Promise((resolve) => {
    const req = http.get(url, (res) => { res.resume(); resolve(res.statusCode === 200); });
    req.on('error', () => resolve(false));
    req.setTimeout(2000, () => { req.destroy(); resolve(false); });
  });
}

async function startServer() {
  // 先跟系統要一個空的連接埠（固定號碼可能跟其他正在跑的伺服器撞到）
  const port = await new Promise((resolve, reject) => {
    const probe = require('net').createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => { const { port: p } = probe.address(); probe.close(() => resolve(p)); });
  });
  const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'tpl-preview-'));
  const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      ELITESAND_DATA_DIR: path.join(runtime, 'data'),
      ELITESAND_DOWNLOADS_DIR: path.join(runtime, 'downloads'),
      ELITESAND_LOGS_DIR: path.join(runtime, 'logs'),
    },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d; });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 120; i += 1) {
    if (await httpOk(`${base}/display`)) {
      const stop = async () => {
        const exited = new Promise((r) => child.once('exit', r));
        child.kill();
        await Promise.race([exited, new Promise((r) => setTimeout(r, 3000))]);
        try { fs.rmSync(runtime, { recursive: true, force: true }); } catch (_) { /* 伺服器還在寫日誌時刪不掉；留在系統暫存資料夾即可 */ }
      };
      return { base, stop };
    }
    if (child.exitCode !== null) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  child.kill();
  throw new Error(`本機伺服器沒有起來：${stderr.slice(-800)}`);
}

// display 頁的 socket.io 換成本機假連線：不連伺服器，改由錄製程式直接「假裝伺服器廣播」。
const FAKE_SOCKET_IO = `(() => {
  const handlers = {}; let anyHandler = null;
  window.__previewServerEmit = (event, ...args) => { if (anyHandler) anyHandler(event, ...args); };
  window.io = () => {
    const s = {
      id: 'template-preview', auth: {}, connected: true,
      on(ev, fn) { (handlers[ev] = handlers[ev] || []).push(fn); if (ev === 'connect') setTimeout(() => fn(), 0); return s; },
      onAny(fn) { anyHandler = fn; return s; },
      off() { return s; }, emit() { return true; }, disconnect() { return s; }, connect() { return s; },
      io: { on() {} },
    };
    return s;
  };
})();`;

async function preparePage(browser, base, bgUrl) {
  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 0.5, // 版面照 1920×1080 排，實際輸出 960×540 像素，之後再縮成卡片尺寸
    locale: 'zh-TW',
    timezoneId: 'Asia/Taipei',
    colorScheme: 'dark',
    reducedMotion: 'no-preference',
  });
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === '127.0.0.1' || url.hostname === 'localhost') {
      if (url.pathname === '/socket.io/socket.io.js') return route.fulfill({ contentType: 'application/javascript', body: FAKE_SOCKET_IO });
      return route.continue();
    }
    if (/^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) return route.continue();
    return route.fulfill({ status: 204, body: '' });
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    // 固定亂數：同一份程式重錄的結果一樣（模板裡的隨機版面、粒子、文字PV 的編排都吃 Math.random）
    let seed = 0x5eed1234;
    Math.random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 0x100000000; };
  });
  await page.clock.install({ time: new Date('2026-01-01T20:00:00+08:00') });
  await page.goto(`${base}/display`, { waitUntil: 'domcontentloaded' });
  // 讓初始化的計時器跑完，並等字型表載入（字型走真實網路時間）
  for (let i = 0; i < 40; i += 1) {
    await page.clock.runFor(100);
    const ready = await page.evaluate(() => typeof KaraokeEngine !== 'undefined' && typeof LyricTemplates !== 'undefined' && document.readyState !== 'loading');
    if (ready && i > 5) break;
    await page.waitForTimeout(50);
  }
  await page.evaluate((bg) => {
    const style = document.createElement('style');
    style.textContent = `
      html { background: #0a0b12 url("${bg}") center / cover no-repeat !important; }
      body { background: transparent !important; }
      #connection-banner, #intro-metronome, #obs-progress-bar { display: none !important; }
    `;
    document.head.appendChild(style);
  }, bgUrl);
  return { context, page, errors };
}

async function listTemplates(browser, base) {
  const { context, page } = await preparePage(browser, base, '');
  const ids = await page.evaluate(() => LyricTemplates.list().map((t) => t.id));
  await context.close();
  return ids;
}

// 頁面內：把 CSS／Web Animations 對齊虛擬時鐘（GSAP、canvas 吃 rAF 與 performance.now，已由 page.clock 接管）
const SYNC_FRAME = `(songMs) => {
  const now = performance.now();
  window.__previewUpdateAt(songMs);
  for (const a of document.getAnimations()) {
    if (a.__previewStart === undefined) { a.__previewStart = now; try { a.pause(); } catch (_) {} }
    try { a.currentTime = now - a.__previewStart; } catch (_) {}
  }
}`;

async function recordTemplate(browser, base, id, options) {
  const { context, page, errors } = await preparePage(browser, base, options.bgUrl);
  const settings = { ...templateDefaults(id), ...(TEMPLATE_RECORDING_OVERRIDES[id] || {}) };
  const lyrics = demo.buildLyrics();
  await page.evaluate(async ({ settings, lyrics, meta }) => {
    window.__previewUpdateAt = KaraokeEngine.update.bind(KaraokeEngine);
    KaraokeEngine.update = () => {};
    window.__previewServerEmit('style:change', 'cute');
    window.__previewServerEmit('lyric-settings:update', settings);
    window.__previewFontJobs = [];
    if (typeof J !== 'undefined' && J.ensureFonts) {
      const ensure = J.ensureFonts;
      J.ensureFonts = (...args) => { const job = ensure(...args); window.__previewFontJobs.push(job); return job; };
    }
    if (KaraokeEngine.setTrackMeta) KaraokeEngine.setTrackMeta(meta);
    document.body.dataset.lbTitle = meta.title;
    document.body.dataset.lbArtist = meta.artist;
    KaraokeEngine.loadLyrics('', 'lrc', lyrics);
  }, { settings, lyrics, meta: { id: options.jizuraSeed, title: demo.TITLE, artist: demo.ARTIST, sections: null } });

  // 字型：照 display 目前的字型設定把示範歌詞用到的字先載好，避免錄到後備字型再跳字
  const allText = Array.from(new Set(lyrics.map((l) => l.text).join('') + demo.TITLE + demo.ARTIST + '0123456789')).join('');
  await page.clock.runFor(100);
  await page.evaluate(async (text) => {
    const css = getComputedStyle(document.documentElement);
    const family = css.getPropertyValue('--display-font-family').trim() || 'sans-serif';
    const weight = css.getPropertyValue('--display-font-weight').trim() || '400';
    try { await document.fonts.load(`${weight} 48px ${family}`, text); } catch (_) {}
    await document.fonts.ready;
  }, allText);

  const frameMs = 1000 / options.fps;
  const step = async (songMs) => {
    await page.clock.runFor(frameMs);
    await page.evaluate(`(${SYNC_FRAME})(${songMs})`);
  };

  // 第一輪：暖機（不截圖），讓有歷史行、分頁、殘影的模板進入穩定狀態
  const captureStart = demo.LEAD_IN_MS + demo.CYCLE_MS - Math.round(demo.LINE_MS * 0.25);
  let songMs = 0;
  let fontWaited = false;
  while (songMs < captureStart) {
    await step(songMs);
    songMs += frameMs;
    if (!fontWaited && songMs > demo.LEAD_IN_MS + 300) {
      // 文字PV 的書體在規劃好第一句後才開始載入：等它載完再往下
      await page.evaluate(async () => { await Promise.all(window.__previewFontJobs || []); await document.fonts.ready; });
      fontWaited = true;
    }
  }

  const loopFrames = Math.round((demo.CYCLE_MS / 1000) * options.fps);
  const fadeFrames = Math.round((XFADE_MS / 1000) * options.fps);
  const frameDir = fs.mkdtempSync(path.join(os.tmpdir(), `tpl-frames-${id}-`));
  const total = loopFrames + fadeFrames;
  for (let i = 0; i < total; i += 1) {
    const t = captureStart + i * frameMs;
    await step(t);
    const buf = await page.screenshot({ type: 'jpeg', quality: 92, animations: 'allow', caret: 'hide' });
    fs.writeFileSync(path.join(frameDir, `cap-${String(i).padStart(4, '0')}.jpg`), buf);
  }
  await context.close();
  if (errors.length) console.warn(`  [${id}] 頁面錯誤：${errors.slice(0, 3).join(' | ')}`);

  // 靜態首格：第一句唱到約 2/3；把循環旋轉到從這一格開始，播放前後畫面一致
  const posterIndex = Math.max(0, Math.min(loopFrames - 1, Math.round(((demo.posterSongMs(1) - captureStart) / 1000) * options.fps)));
  return { frameDir, loopFrames, fadeFrames, posterIndex };
}

function ffmpeg(args) {
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: ['ignore', 'inherit', 'inherit'] });
}

/**
 * 接成無縫循環：
 *   A = 截圖第 N..N+F 格（下一輪的開頭）、B = 第 0..N 格
 *   xfade(A→B) 的長度剛好 N 格；第 i 格 = A[i]·(1−p) + B[i]·p，最後一格接回第一格時兩邊是同一個歌曲相位。
 * 再把結果旋轉到 posterIndex 開頭。
 */
function encodeLoop(id, rec, outDir, fps) {
  const { frameDir, loopFrames, fadeFrames, posterIndex } = rec;
  const loopDir = path.join(frameDir, 'loop');
  fs.mkdirSync(loopDir);
  const scale = `scale=${OUT_W}:${OUT_H}:flags=lanczos`;
  ffmpeg([
    '-framerate', String(fps), '-start_number', String(loopFrames), '-i', path.join(frameDir, 'cap-%04d.jpg'),
    '-framerate', String(fps), '-start_number', '0', '-i', path.join(frameDir, 'cap-%04d.jpg'),
    '-filter_complex',
    `[0:v]trim=end_frame=${fadeFrames},setpts=PTS-STARTPTS,${scale},format=yuv444p[a];` +
    `[1:v]trim=end_frame=${loopFrames},setpts=PTS-STARTPTS,${scale},format=yuv444p[b];` +
    `[a][b]xfade=transition=fade:duration=${(fadeFrames / fps).toFixed(4)}:offset=0,format=rgb24[v]`,
    '-map', '[v]', '-frames:v', String(loopFrames), path.join(loopDir, 'raw-%04d.png'),
  ]);
  const raw = fs.readdirSync(loopDir).filter((n) => n.startsWith('raw-')).sort();
  if (raw.length !== loopFrames) throw new Error(`[${id}] 循環格數不符：${raw.length} ≠ ${loopFrames}`);
  raw.forEach((name, i) => {
    const j = (i - posterIndex + loopFrames) % loopFrames;
    fs.renameSync(path.join(loopDir, name), path.join(loopDir, `rot-${String(j).padStart(4, '0')}.png`));
  });
  const video = path.join(outDir, `${id}.webm`);
  const poster = path.join(outDir, `${id}.webp`);
  ffmpeg([
    '-framerate', String(fps), '-i', path.join(loopDir, 'rot-%04d.png'),
    '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '34', '-row-mt', '1', '-deadline', 'good', '-cpu-used', '1',
    '-g', String(loopFrames), '-pix_fmt', 'yuv420p', '-an', '-metadata', 'title=', video,
  ]);
  ffmpeg(['-i', path.join(loopDir, 'rot-0000.png'), '-c:v', 'libwebp', '-quality', '82', '-compression_level', '6', poster]);
  return { video, poster };
}

async function main() {
  const args = parseArgs(process.argv);
  try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); } catch (_) { throw new Error('找不到 ffmpeg：請先安裝並加入 PATH'); }
  fs.mkdirSync(args.out, { recursive: true });
  const server = args.base ? { base: args.base, stop: async () => {} } : await startServer();
  const browser = await launchBrowser(args.chromium);
  const bgUrl = stageBackgroundDataUrl();
  try {
    const registered = await listTemplates(browser, server.base);
    const ids = args.only ? registered.filter((id) => args.only.includes(id)) : registered;
    if (args.only) args.only.filter((id) => !registered.includes(id)).forEach((id) => console.warn(`略過：display 沒有註冊 ${id}`));
    const manifestPath = path.join(args.out, 'manifest.json');
    let manifest = { version: MANIFEST_VERSION, items: {} };
    try { const prev = JSON.parse(fs.readFileSync(manifestPath, 'utf8')); if (prev && prev.items) manifest.items = prev.items; } catch (_) { /* 第一次產生 */ }
    for (const id of ids) {
      const t0 = Date.now();
      process.stdout.write(`錄製 ${id} … `);
      const rec = await recordTemplate(browser, server.base, id, { bgUrl, fps: args.fps, jizuraSeed: args.jizuraSeed });
      const { video, poster } = encodeLoop(id, rec, args.out, args.fps);
      if (args.keepFrames) {
        const keep = path.join(args.keepFrames, id);
        fs.rmSync(keep, { recursive: true, force: true });
        fs.mkdirSync(keep, { recursive: true });
        fs.readdirSync(path.join(rec.frameDir, 'loop')).forEach((n) => fs.copyFileSync(path.join(rec.frameDir, 'loop', n), path.join(keep, n)));
      }
      fs.rmSync(rec.frameDir, { recursive: true, force: true });
      manifest.items[id] = {
        video: path.basename(video),
        poster: path.basename(poster),
        frames: rec.loopFrames,
        fps: args.fps,
        width: OUT_W,
        height: OUT_H,
      };
      const kb = (n) => `${(fs.statSync(n).size / 1024).toFixed(0)}KB`;
      console.log(`${kb(video)} + ${kb(poster)}（${((Date.now() - t0) / 1000).toFixed(0)}s）`);
    }
    // 只留下 display 目前真的有註冊的模板（模板被移除時，舊預覽一起清掉）
    for (const id of Object.keys(manifest.items)) {
      if (!registered.includes(id)) {
        for (const f of [manifest.items[id].video, manifest.items[id].poster]) fs.rmSync(path.join(args.out, f), { force: true });
        delete manifest.items[id];
      }
    }
    const sorted = {};
    Object.keys(manifest.items).sort().forEach((k) => { sorted[k] = manifest.items[k]; });
    manifest = { version: MANIFEST_VERSION, loopMs: demo.CYCLE_MS, song: { title: demo.TITLE, artist: demo.ARTIST }, items: sorted };
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    const totalBytes = Object.values(sorted).reduce((sum, it) => sum + fs.statSync(path.join(args.out, it.video)).size + fs.statSync(path.join(args.out, it.poster)).size, 0);
    console.log(`完成：${Object.keys(sorted).length} 個模板，共 ${(totalBytes / 1024 / 1024).toFixed(2)} MB → ${path.relative(ROOT, args.out)}`);
  } finally {
    await browser.close();
    await server.stop();
  }
}

if (require.main === module) {
  main().catch((error) => { console.error(error.stack || error.message); process.exit(1); });
}

module.exports = { FPS, OUT_W, OUT_H, XFADE_MS, MANIFEST_VERSION, DEFAULT_OUT, launchBrowser, findChromium };
