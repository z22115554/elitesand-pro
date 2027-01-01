'use strict';
/**
 * 斗內演出的版面自動檢查：每支演出每 0.2 秒抓一次「字壓臉、字出框、字跟字重疊」，用極端值跑（踩坑清單第八節）。
 *
 *   node tools/alert-show/donation-layoutchk.js http://localhost:3574 [語言…]
 *
 * 極端值：1 個字／25 個英文字母／超長中文名／匿名；沒有留言／140 個中文字／140 個連在一起的英文字母／
 * 有空格的長英文句／夾雜符號與表情；金額 NT$1～NT$1,000,000、¥500,000、US$40。
 */
const { chromium } = require('playwright');

const LONG_CJK = '謝謝你每天的歌回陪我度過加班的夜晚'.repeat(9).slice(0, 140);
const LONG_LATIN = 'W'.repeat(140);
const LONG_WORDS = 'Thank you so much for every single stream, your songs carry me through long nights at work and I keep coming back for more!!'.slice(0, 140);
const MIXED = '<script>alert(1)</script> 今天也辛苦了！！ (๑•̀ㅂ•́)و✧ 加油加油～ & "quotes" ¥€$ 100% ' + String.fromCodePoint(0x1F600, 0x1F389);   // 結尾兩個是表情符號（用字元碼組，原始碼不放 emoji）
const CASES = [
  { name: '星見ほたる', anonymous: false, amountText: 'NT$5,000', message: '第一次斗內！每次聽你唱歌，一整天的疲勞都不見了。今天的歌回也超讚，繼續加油喔～' },
  { name: '超級無敵長的名字測試用ABCDEFG', anonymous: false, amountText: 'NT$1,000,000', message: LONG_CJK },
  { name: 'A', anonymous: false, amountText: 'NT$1', message: '' },
  { name: 'Wwwwwwwwwwwwwwwwwwwwwwwww', anonymous: false, amountText: '¥500,000', message: LONG_LATIN },
  { name: '', anonymous: true, amountText: 'US$40', message: LONG_WORDS },
  { name: '小台也很開心的觀眾', anonymous: false, amountText: 'NT$100', message: MIXED },
];

(async () => {
  const [base = 'http://localhost:3574', ...langs] = process.argv.slice(2);
  const LANGS = langs.length ? langs : ['zh-TW', 'en', 'ja', 'ko', 'zh-CN', 'es'];
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${base}/alert-show/stage.html`);
  await page.evaluate(() => window.ready);
  const only = (process.env.DON_ONLY || '').split(',').filter(Boolean);   // 例：DON_ONLY=d4:3,d4:4 只檢查這幾支
  const list = (await page.evaluate(() => Object.keys(DON_TIERS).flatMap((id) => VARS[id].map((v, i) => [id, i, v && v.name]).filter((x) => x[2]))))
    .filter(([id, v]) => !only.length || only.includes(`${id}:${v}`));
  let bad = 0;
  for (const lang of LANGS) for (const [id, v, vname] of list) for (const c of CASES) {
    const issues = await page.evaluate(([id, v, lang, c]) => {
      P.n = 1; setTier(id, v); setLang(lang); setDonation(c);
      const out = new Set(), ov = (a, b) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0)), ar = (a) => Math.max(1, (a.x1 - a.x0) * (a.y1 - a.y0));
      for (let t = 0.2; t < DUR - 0.7; t += 0.2) {
        const bx = __dbgFrame(t), face = bx.filter((q) => q.kind === 'face'), txt = bx.filter((q) => q.kind === 'text');
        for (const q of txt) {
          if (q.x0 < 8 || q.y0 < 8 || q.x1 > 1912 || q.y1 > 1072) out.add(`出框 ${q.name} [${q.x0 | 0},${q.y0 | 0},${q.x1 | 0},${q.y1 | 0}] @${t.toFixed(1)}`);
          for (const f of face) if (ov(q, f) > 0.06 * ar(f)) out.add(`壓臉 ${q.name} (${Math.round(100 * ov(q, f) / ar(f))}%)`);
        }
        for (let i = 0; i < txt.length; i++) for (let j = i + 1; j < txt.length; j++) { const o = ov(txt[i], txt[j]) / Math.min(ar(txt[i]), ar(txt[j])); if (o > 0.22) out.add(`重疊 ${txt[i].name}×${txt[j].name} (${Math.round(o * 100)}%) @${t.toFixed(1)}`); }
      }
      return [...out];
    }, [id, v, lang, c]);
    const tag = `${lang} ${id}:${v} ${vname} [名 ${c.anonymous ? '匿名' : Array.from(c.name).length + '字'}／${c.amountText}／留言 ${Array.from(c.message).length} 字]`;
    // 同一個問題在連續幾格都會出現，只列前幾筆
    if (issues.length) { bad += 1; console.log(`${tag}: ${issues.slice(0, 6).join(' | ')}${issues.length > 6 ? ` …共 ${issues.length} 筆` : ''}`); }
    else console.log(`${tag}: OK`);
  }
  console.log(`錯誤：${errors.length ? [...new Set(errors)].slice(0, 6).join(' | ') : '無'}；有問題的組合 ${bad} 組`);
  await browser.close();
  process.exit(bad || errors.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
