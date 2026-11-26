'use strict';
/**
 * 把一支演出逐格算成預覽影片（疊在模擬直播背景上、60fps、含音效），給人看效果用；程式本身不需要這支。
 *
 *   node tools/alert-show/render.js http://localhost:3574 輸出.mp4 d5:0 [音效.wav]
 *   環境變數：SHEET_LANG（語言）、SHEET_DON（斗內資料 JSON）、SHEET_N（份數）、SHEET_NAME
 *
 * 離線算圖才開抖色（dither），漸層不會一圈一圈；x264 參數照踩坑清單第二節。
 */
const { spawn } = require('child_process');
const { chromium } = require('playwright');

(async () => {
  const [base, out, key, wav] = process.argv.slice(2);
  const [tier, v] = key.split(':');
  const lang = process.env.SHEET_LANG || 'zh-TW', don = process.env.SHEET_DON ? JSON.parse(process.env.SHEET_DON) : null;
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--force-color-profile=srgb'] });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  await page.goto(`${base}/alert-show/stage.html`);
  await page.evaluate(() => window.ready);
  const args = { tier, v: Number(v), lang, don, count: Number(process.env.SHEET_N || 25), name: process.env.SHEET_NAME || '星見ほたる' };
  const dur = await page.evaluate((a) => { P.n = a.count; P.bg = '1'; P.dither = '1'; setTier(a.tier, a.v); setLang(a.lang); if (a.don) setDonation(a.don); else setName(a.name); draw(1); return DUR; }, args);
  await page.waitForTimeout(800);   // 字型分片
  const FPS = 60, n = Math.round(dur * FPS);
  const X264 = ['-c:v', 'libx264', '-preset', 'slow', '-crf', '14', '-tune', 'grain', '-x264-params', 'aq-mode=3:deblock=-2,-2', '-pix_fmt', 'yuv420p'];
  const ffArgs = ['-hide_banner', '-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'png', '-i', '-'];
  if (wav) ffArgs.push('-i', wav, '-map', '0:v', '-map', '1:a', '-c:a', 'aac', '-b:a', '256k');
  ffArgs.push(...X264, '-t', String(dur), out);
  const ff = spawn('ffmpeg', ffArgs, { stdio: ['pipe', 'ignore', 'inherit'] });
  for (let f = 0; f < n; f++) {
    const d = await page.evaluate((t) => { draw(t); return document.getElementById('c').toDataURL('image/png'); }, f / FPS);
    if (!ff.stdin.write(Buffer.from(d.split(',')[1], 'base64'))) await new Promise((r) => ff.stdin.once('drain', r));
  }
  ff.stdin.end(); await new Promise((r) => ff.on('close', r)); await browser.close();
  console.log('done', out, n, 'frames');
})().catch((e) => { console.error(e); process.exit(1); });
