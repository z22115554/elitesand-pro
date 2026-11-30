#!/usr/bin/env node
'use strict';

/**
 * 文字PV 後景頁（/display?layer=back）的每幀成本：有／沒有後景字（depth 部件）時比一比。
 *
 *   node tools/benchmark-jizura-depth.js [--rounds 3] [--placement full|sides] [--flair ornate] [--frames 600] [--out 結果.json]
 *
 * 每一輪在全新的 Chromium 分頁裡，用真的轉接層掛上後景頁（角色 back、後景層開、原創部件開、假的節拍音量），
 * 1920×1080 沿整首歌的時間軸畫 N 幀（每幀後讀 1px，強迫 GPU 做完），一樣的時間點跑兩次：
 *   off＝depth 部件停用（後景頁只畫背景圖形與後景裝飾，跟加這個功能之前一樣）
 *   on ＝depth 部件照規劃指定（排到的 cut 會多跑一次「只排版不畫字」的探針＋畫背後大字）
 * 報告：全部幀、以及「這一幀正落在有後景字的 cut 上」的那些幀，各自 off／on 的 p50／p95／最大值與 >33.3ms 的幀數。
 * 結果是同機相對比較：沙盒沒有實體 GPU 時是軟體繪製（含 WebGL 去底色），比 Windows 實機慢很多，
 * 不能當成 OBS 端到端 FPS 的保證——請在業主的實機上重跑比較。
 * JIZURA_BROWSER=/path/to/chrome 指定瀏覽器；否則用 Playwright 內建的 Chromium。
 */
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('@playwright/test');

const ROOT = path.join(__dirname, '..');
const args = process.argv.slice(2);
const arg = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback; };
const rounds = Number(arg('--rounds', 3));
const placement = arg('--placement', 'full');
const flair = arg('--flair', placement === 'full' ? 'ornate' : 'restrained');
const frames = Number(arg('--frames', 600));
const outFile = arg('--out', null);

const W = (text, start, end) => ({ text, start, duration: end - start });
const SONG = [
  { text: '別讓燈熄滅', words: [W('別', 0, 300), W('讓', 300, 600), W('燈', 600, 1100), W('熄滅', 1100, 2700)] },
  { text: '我們在霓虹熄滅以前把名字寫進風裡', words: [W('我們', 0, 500), W('在', 500, 700), W('霓虹', 700, 1300), W('熄滅', 1300, 1900), W('以前', 1900, 2500), W('把', 2500, 2700), W('名字', 2700, 3400), W('寫進', 3400, 4000), W('風裡', 4000, 5600)] },
  { text: '夜還很長', words: [W('夜', 0, 400), W('還', 400, 700), W('很', 700, 1000), W('長', 1000, 2200)] },
  { text: '霧散了以後', words: [W('霧', 0, 400), W('散了', 400, 1000), W('以後', 1000, 2400)] },
];
// 自編假歌詞：40 句、約 2 分半，前後主歌、中間副歌
const LINES = Array.from({ length: 40 }, (_, i) => Object.assign({ time: 2000 + i * 3800 }, SONG[i % SONG.length]));
const SECTIONS = [{ start: 0, end: 40, label: 'verse' }, { start: 40, end: 100, label: 'chorus' }, { start: 100, end: 200, label: 'verse' }];
const FILES = ['public/js/lyric-phrases.js', 'public/vendor/jizura/jizura-engine.js', 'public/js/jizura-pack-elitesand.js', 'public/js/lyric-template-jizura-original.js', 'public/js/jizura-part-tables.js'];

async function runOne(browser) {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setContent('<!doctype html><meta charset="utf-8"><body style="margin:0;background:transparent"><div id="stage" style="position:relative;width:1920px;height:1080px"></div></body>');
  await page.evaluate(({ placement, flair }) => {
    window.LyricTemplates = { register(def) { window.__tpl = def; } };
    window.ElitesandDisplayLayer = { role: 'back', backReady: false, subscribe() { return () => {}; }, reportReady() {} };
    Object.assign(document.body.dataset, { jizuraPlacement: placement, jizuraFlair: flair, jizuraOriginal: '1', jizuraBackLayer: '1', lyricIntensity: 'normal' });
    const beats = []; for (let t = 0.25; t < 200; t += 0.5) beats.push(t);
    const energy = []; for (let i = 0; i < 200 * 50; i++) energy.push(Math.round(255 * (0.5 + 0.3 * Math.sin(i / 50 * Math.PI / 2))));
    window.fetch = async () => ({ ok: true, json: async () => ({ ok: true, bpm: 120, beats, energyRate: 50, energy }) });
  }, { placement, flair });
  for (const f of FILES) await page.evaluate((src) => (0, eval)(src), fs.readFileSync(path.join(ROOT, f), 'utf8'));
  await page.evaluate((src) => (0, eval)(src), fs.readFileSync(path.join(ROOT, 'public/js/lyric-template-jizura.js'), 'utf8'));
  const result = await page.evaluate(async ({ lines, sections, frames }) => {
    let now = 0;
    const tctx = { getLyrics: () => lines, getTrackMeta: () => ({ id: 'bench-depth', sections }), getCurrentTimeMs: () => now };
    const def = window.__tpl;
    def.mount(document.getElementById('stage'), tctx);
    def.onFrame(0, tctx);
    await new Promise((r) => setTimeout(r, 100));   // 假的節拍資料到位
    const cv = document.querySelector('.jizura-canvas'), ctx = cv.getContext('2d');
    const depth = def.debugDepth();
    const spans = depth.cuts.map((c) => [c.start, c.end]);
    const onDepth = (t) => spans.some(([a, b]) => t >= a && t < b);
    const end = lines[lines.length - 1].time / 1000 + 4;
    const ts = Array.from({ length: frames }, (_, f) => 1 + (end - 1) * (f / frames));
    const D = J.DECOR.esBackBigWord;
    const run = async () => {
      const out = [];
      for (let i = -10; i < ts.length; i++) {
        const t = ts[Math.max(0, i)]; now = t * 1000;
        const a = performance.now();
        def.onSeek(now, tctx);
        ctx.getImageData(0, 0, 1, 1);
        if (i >= 0) out.push({ ms: performance.now() - a, depth: onDepth(t) });
        if (i % 60 === 0) await new Promise((r) => setTimeout(r, 0));
      }
      return out;
    };
    D.depth = false;                                   // depth 部件停用＝跟加這個功能之前一樣（先跑，快取冷熱對兩邊公平）
    def.onSettings({}, tctx);
    const off = await run();
    D.depth = true;
    def.onSettings({}, tctx);
    const on = await run();
    const stats = (list) => {
      const v = list.map((x) => x.ms).sort((x, y) => x - y);
      const q = (p) => (v.length ? v[Math.min(v.length - 1, Math.floor(v.length * p))] : 0);
      return { n: v.length, p50: q(0.5), p95: q(0.95), max: v.length ? v[v.length - 1] : 0, over33: v.filter((x) => x > 33.3).length };
    };
    return {
      depthCuts: depth.cuts.length,
      all: { off: stats(off), on: stats(on) },
      depthFrames: { off: stats(off.filter((x) => x.depth)), on: stats(on.filter((x) => x.depth)) },
      otherFrames: { off: stats(off.filter((x) => !x.depth)), on: stats(on.filter((x) => !x.depth)) },
    };
  }, { lines: LINES, sections: SECTIONS, frames });
  await page.close();
  return { ...result, errors };
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.JIZURA_BROWSER || undefined });
  const rows = [];
  for (let r = 0; r < rounds; r++) rows.push(await runOne(browser));
  await browser.close();
  const med = (get) => { const v = rows.map(get).sort((x, y) => x - y); return +v[Math.floor(v.length / 2)].toFixed(2); };
  const groups = ['all', 'depthFrames', 'otherFrames'];
  const keys = ['p50', 'p95', 'max', 'over33', 'n'];
  const summary = Object.fromEntries(groups.map((g) => [g, Object.fromEntries(['off', 'on'].map((k) => [k, Object.fromEntries(keys.map((key) => [key, med((r) => r[g][k][key])]))]))]));
  const report = { placement, flair, frames, rounds, depthCuts: rows.map((r) => r.depthCuts), summary, errors: rows.flatMap((r) => r.errors), rows };
  if (outFile) fs.writeFileSync(outFile, JSON.stringify(report, null, 2));
  console.log(`後景頁每幀成本（ms，${rounds} 輪中位數）placement=${placement} flair=${flair} frames=${frames} depth cut 數=${report.depthCuts.join('/')}`);
  console.log('組別'.padEnd(14), 'key'.padEnd(7), 'off（沒有後景字）'.padStart(14), '→', 'on（有後景字）'.padStart(12));
  for (const g of groups) for (const key of keys) console.log((key === 'p50' ? { all: '全部幀', depthFrames: '後景字的 cut', otherFrames: '其他 cut' }[g] : '').padEnd(14), key.padEnd(7), String(summary[g].off[key]).padStart(14), '→', String(summary[g].on[key]).padStart(12));
  if (report.errors.length) console.log('錯誤：', JSON.stringify(report.errors).slice(0, 500));
})().catch((e) => { console.error(e); process.exit(1); });
