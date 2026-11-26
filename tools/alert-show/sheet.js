'use strict';
/**
 * 密集分鏡圖：一支演出從頭到尾每 0.33 秒一格（或指定時間範圍），疊在模擬直播背景上，存成一張 JPG。
 * 交件前每支都要從頭看到尾，不可以只看結尾（踩坑清單第六節）。
 *
 *   node tools/alert-show/sheet.js http://localhost:3574 輸出資料夾 欄數 格寬 d5:0 [d5:0:5.5:7.2:12] ...
 *   環境變數：SHEET_LANG（語言）、SHEET_DON（斗內資料 JSON：name／anonymous／amountText／message）、SHEET_N（份數）、SHEET_NAME
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

(async () => {
  const [base, outDir, cols, cellW, ...specs] = process.argv.slice(2);
  const COLS = Number(cols) || 4, CW = Number(cellW) || 480;
  const lang = process.env.SHEET_LANG || 'zh-TW', don = process.env.SHEET_DON ? JSON.parse(process.env.SHEET_DON) : null;
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--force-color-profile=srgb'] });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  await page.goto(`${base}/alert-show/stage.html`);
  await page.evaluate(() => window.ready);
  for (const spec of specs) {
    const [tier, v, t0, t1, n] = spec.split(':');
    const args = { tier, v: Number(v), t0, t1, n, COLS, CW, lang, don, count: Number(process.env.SHEET_N || 25), name: process.env.SHEET_NAME || '星見ほたる' };
    // 第一次畫：讓字型、快取就位
    await page.evaluate((a) => { P.n = a.count; P.bg = '1'; P.dither = '0'; setTier(a.tier, a.v); setLang(a.lang); if (a.don) setDonation(a.don); else setName(a.name); draw(1); draw(DUR - 1); }, args);
    await page.waitForTimeout(600);
    const res = await page.evaluate((a) => {
      if (a.don) setDonation(a.don);
      const A = a.t0 === undefined ? 0.1 : Number(a.t0), Z = a.t1 === undefined ? DUR - 0.05 : Number(a.t1);
      const N = a.n === undefined ? Math.max(12, Math.round((Z - A) / 0.33)) : Number(a.n), CH = Math.round(a.CW * 9 / 16), rows = Math.ceil(N / a.COLS);
      const gc = document.createElement('canvas'); gc.width = a.CW * a.COLS; gc.height = CH * rows; const x = gc.getContext('2d'), src = document.getElementById('c');
      for (let i = 0; i < N; i++) { const t = N === 1 ? A : A + (Z - A) * i / (N - 1); draw(t);
        const cx = (i % a.COLS) * a.CW, cy = Math.floor(i / a.COLS) * CH; x.drawImage(src, cx, cy, a.CW, CH);
        x.fillStyle = 'rgba(0,0,0,.7)'; x.fillRect(cx, cy, 70, 22); x.fillStyle = '#ff0'; x.font = '16px monospace'; x.fillText(t.toFixed(2), cx + 4, cy + 16); }
      return { url: gc.toDataURL('image/jpeg', 0.86), dur: DUR, name: (VARS[a.tier] && VARS[a.tier][a.v] && VARS[a.tier][a.v].name) || '' };
    }, args);
    const tag = t0 === undefined ? '' : `_${t0}-${t1}`;
    const file = path.join(outDir, `${tier}_v${v}${tag}_${lang}.jpg`);
    fs.writeFileSync(file, Buffer.from(res.url.split(',')[1], 'base64'));
    console.log(file, 'dur', res.dur, res.name);
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
