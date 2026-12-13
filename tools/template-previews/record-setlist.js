'use strict';

/**
 * 產生所有歌單模板的靜態預覽縮圖（public/assets/setlist-previews/<id>.webp）。
 *
 * 執行方式：
 *   node tools/template-previews/record-setlist.js
 *
 * 設計重點：
 *   - 歌單以靜態版面與裝飾氣質為主，只需輕量 16:9 靜態 .webp（不播影片、總計 ~200KB）。
 *   - 以共用假直播深色背景（stage-background.js）襯底，在 720×405（16:9）透明 OBS 視口裡實機渲染
 *     每款模板，再由 ffmpeg 壓成 480×270 WebP，讓卡片縮圖清楚呈現框線、配色、位置與字體層級。
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn, execFileSync } = require('child_process');
const { stageBackgroundDataUrl } = require('./stage-background');

const ROOT = path.resolve(__dirname, '../..');
const OUT_DIR = path.join(ROOT, 'public', 'assets', 'setlist-previews');

const SETLIST_LAYOUTS = [
  'classic', 'cards', 'index', 'billboard', 'terminal',
  'label', 'glow', 'round', 'pager', 'haunt',
  'note', 'minimal-board', 'signal', 'simple', 'flap',
  'now-playing', 'film',
];

const DEMO_PAYLOAD = {
  active: true,
  currentTrackStarted: true,
  songs: [
    { id: 'pv-1', title: '紅蓮華', artist: 'LiSA', offset: 15000 },
    { id: 'pv-2', title: '夜に駆ける', artist: 'YOASOBI', offset: 255000 },
  ],
  current: {
    id: 'pv-3',
    entryId: 'pv-row-3',
    title: 'ノーダウト',
    artist: 'Official髭男dism',
    playing: true,
  },
  upcoming: [
    { title: '怪獣の花唄', artist: 'Vaundy' },
    { title: 'ベテルギウス', artist: '優里' },
    { title: 'Subtitle', artist: 'Official髭男dism' },
  ],
};

function resolveFfmpeg() {
  const candidates = [
    process.env.FFMPEG_PATH,
    path.join(ROOT, 'bin', 'ffmpeg.exe'),
    path.join(ROOT, 'bin', 'ffmpeg'),
    'ffmpeg',
  ].filter(Boolean);
  for (const bin of candidates) {
    if (bin === 'ffmpeg') return bin;
    if (fs.existsSync(bin)) return bin;
  }
  return 'ffmpeg';
}

function pngToWebp(ffmpeg, pngPath, webpPath) {
  execFileSync(ffmpeg, [
    '-y', '-loglevel', 'error',
    '-i', pngPath,
    '-vf', 'scale=480:270:flags=lanczos',
    '-c:v', 'libwebp',
    '-quality', '84',
    '-compression_level', '5',
    webpPath,
  ], { stdio: 'pipe' });
}

async function main() {
  const { chromium } = require('playwright');
  const ffmpeg = resolveFfmpeg();
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-sl-previews-'));
  const port = 3499;
  const origin = `http://127.0.0.1:${port}`;
  const srv = spawn(process.execPath, ['server/index.js'], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      OPEN_BROWSER: '0',
      ELITESAND_DISABLE_ANNOUNCEMENTS: '1',
      ELITESAND_DATA_DIR: path.join(tmp, 'data'),
      ELITESAND_DOWNLOADS_DIR: path.join(tmp, 'downloads'),
      ELITESAND_LOGS_DIR: path.join(tmp, 'logs'),
    },
    stdio: 'pipe',
  });

  try {
    for (let i = 0; i < 40; i++) {
      try { const r = await fetch(`${origin}/api/health`); if (r.ok) break; } catch {}
      await new Promise((r) => setTimeout(r, 250));
    }

    const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
    const bgUrl = stageBackgroundDataUrl();

    // 一個面板控制頁送出 setlist:layout / setlist:demo；一個 /setlist 透明 OBS 視口截圖
    const ctrlCtx = await browser.newContext({ viewport: { width: 1024, height: 720 } });
    const ctrl = await ctrlCtx.newPage();
    await ctrl.addInitScript(() => {
      localStorage.setItem('elitesand-theme', 'dark');
      localStorage.setItem('elite-tour-v1', JSON.stringify({ completed: true, dismissed: true }));
    });
    await ctrl.goto(`${origin}/panel`, { waitUntil: 'networkidle' });
    await ctrl.waitForTimeout(500);
    if (await ctrl.locator('.eula-gate').isVisible().catch(() => false)) {
      await ctrl.evaluate(() => {
        document.querySelectorAll('.eula-gate *').forEach((el) => {
          if (el.scrollHeight > el.clientHeight) { el.scrollTop = el.scrollHeight; el.dispatchEvent(new Event('scroll')); }
        });
      });
      await ctrl.waitForTimeout(150);
      const cb = ctrl.locator('.eula-gate input[type="checkbox"]');
      if (await cb.count()) await cb.check();
      await ctrl.locator('.eula-gate button:not([disabled])').last().click();
      await ctrl.waitForTimeout(500);
    }

    const obsCtx = await browser.newContext({ viewport: { width: 720, height: 405 }, deviceScaleFactor: 2 });
    const obs = await obsCtx.newPage();
    await obs.goto(`${origin}/setlist`, { waitUntil: 'networkidle' });
    await obs.evaluate((bg) => {
      document.documentElement.style.cssText = `width:100%;height:100%;background:url("${bg}") center / cover no-repeat fixed;`;
      document.body.style.cssText = 'width:100%;height:100%;background:transparent;margin:0;';
    }, bgUrl);
    await obs.waitForTimeout(350);

    const manifest = { width: 480, height: 270, items: {} };
    let totalBytes = 0;

    for (const id of SETLIST_LAYOUTS) {
      await ctrl.evaluate(({ layout, demo }) => {
        SocketClient.send('setlist:layout', { layout });
        SocketClient.send('setlist:demo', demo);
      }, { layout: id, demo: DEMO_PAYLOAD });
      await obs.waitForTimeout(550);

      const pngPath = path.join(tmp, `${id}.png`);
      const webpPath = path.join(OUT_DIR, `${id}.webp`);
      await obs.screenshot({ path: pngPath, type: 'png', omitBackground: false });
      pngToWebp(ffmpeg, pngPath, webpPath);
      const bytes = fs.statSync(webpPath).size;
      totalBytes += bytes;
      manifest.items[id] = { poster: `${id}.webp`, bytes };
      console.log(`  [${id}] ${(bytes / 1024).toFixed(1)} KB`);
    }

    fs.writeFileSync(path.join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
    console.log(`Done: ${SETLIST_LAYOUTS.length} previews, total ${(totalBytes / 1024).toFixed(1)} KB`);

    await browser.close();
  } finally {
    srv.kill();
    await new Promise((r) => setTimeout(r, 300));
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
  }
}

if (require.main === module) {
  main().catch((err) => { console.error(err); process.exit(1); });
}

module.exports = { SETLIST_LAYOUTS };
