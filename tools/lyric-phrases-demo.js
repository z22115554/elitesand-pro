#!/usr/bin/env node
'use strict';

/**
 * 歌詞斷詞模組（public/js/lyric-phrases.js）的展示工具：不進正式選單，只給開發者看切得對不對。
 *
 *   node tools/lyric-phrases-demo.js --out <資料夾> [--chromium <路徑>]
 *
 * 輸出：
 *   lyric-phrases.txt  — 中、日、韓、英自編歌詞的切詞結果（Chromium 內建 Intl.Segmenter，與 OBS／Electron 同一套 ICU），
 *                        另附 Node 端與「沒有 Segmenter 時的退路」結果對照
 *   lyric-phrases.png  — 每句切成的詞框（金框＝主角詞第一名、｜＝可斷行位置、灰底＝附著的標點／空白）
 *
 * 示範歌詞全部自編。可用 --lines <檔案>（一行一句）換成自己的句子。
 */

const fs = require('fs');
const path = require('path');
const P = require('../public/js/lyric-phrases.js');

const SAMPLE = {
  zh: ['你說月亮會想念我們的歌，「別走」好嗎？', '把今晚的星光收進口袋', '沿著海風慢慢走回家', '如果明天下雨 我還是會等你'],
  ja: ['夜空にひとつ、声が響く', '君の名前を呼んでいた（ずっと）', '涙をこらえてカメラを見た', '明日もきっと晴れるよね'],
  ko: ['노래가 우리를 다시 잇는다', '오늘 밤 별빛을 주머니에 넣어', '천천히 바닷바람 따라 걸어가'],
  en: ['I keep the starlight in my pocket, oh!', "Don't let the rain wash our song away", '(Hey) walking home along the sea breeze'],
};

function parseArgs(argv) {
  const args = { out: path.join(process.cwd(), 'lyric-phrases-demo'), chromium: process.env.PREVIEW_CHROMIUM || null, lines: null };
  for (let i = 2; i < argv.length; i += 1) {
    if (argv[i] === '--out') args.out = path.resolve(argv[++i]);
    else if (argv[i] === '--chromium') args.chromium = argv[++i];
    else if (argv[i] === '--lines') args.lines = path.resolve(argv[++i]);
    else throw new Error(`未知參數：${argv[i]}`);
  }
  return args;
}

function describe(a) {
  const words = a.phrases.map((p) => (p.text === p.core ? p.core : `${p.text.slice(0, p.coreStart - p.start)}[${p.core}]${p.text.slice(p.coreEnd - p.start)}`));
  const heroes = a.heroes.slice(0, 3).map((h) => `${h.phrase}(${h.score}:${h.reasons.join('+')})`).join('、') || '—';
  return `  詞組：${words.join(' ｜ ')}\n  斷行：${JSON.stringify(a.breaks)}\n  主角：${heroes}`;
}

const PAGE = `<!doctype html><meta charset="utf-8"><style>
body{margin:0;padding:24px;background:#12141f;color:#e8e9f3;font:15px/1.4 system-ui,'Noto Sans TC','Noto Sans JP','Noto Sans KR',sans-serif;width:1100px}
h2{font-size:14px;color:#9aa0c8;margin:18px 0 6px;letter-spacing:.08em}
.line{display:flex;flex-wrap:wrap;align-items:center;gap:0;margin:6px 0 2px}
.ph{display:inline-flex;align-items:center;border:1px solid #4a4f78;border-radius:6px;padding:4px 6px;margin:2px 0;font-size:24px;background:#1c1f31}
.ph .att{color:#8b90b8;background:#2a2d44;border-radius:3px;padding:0 2px}
.ph.hero{border:2px solid #f0c978;box-shadow:0 0 0 3px rgba(240,201,120,.18)}
.ph.fn{opacity:.6}
.br{display:inline-block;width:2px;height:30px;background:#4fd1c5;margin:0 4px;border-radius:1px}
.meta{font-size:12px;color:#8b90b8;margin:0 0 6px}
.time{font-size:11px;color:#6f75a0;display:block}
</style><body><div id="root"></div></body>`;

async function renderInChromium(args, groups) {
  const { launchBrowser } = require('./template-previews/record.js');
  const browser = await launchBrowser(args.chromium);
  try {
    const page = await browser.newPage({ viewport: { width: 1150, height: 800 } });
    await page.setContent(PAGE);
    await page.addScriptTag({ content: fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'lyric-phrases.js'), 'utf8') });
    const result = await page.evaluate((groups) => {
      const out = {};
      const root = document.getElementById('root');
      const ua = navigator.userAgent.match(/Chrome\/[\d.]+/);
      for (const [lang, lines] of Object.entries(groups)) {
        const h = document.createElement('h2'); h.textContent = lang.toUpperCase(); root.appendChild(h);
        out[lang] = [];
        for (const text of lines) {
          // 逐字時間：每個字 220ms，句尾那個詞唱長一點（看「唱得長」加分）
          // 中日文逐字；韓文、英文逐詞（空白黏在詞尾）
          const units = (lang === 'ko' || lang === 'en') ? (text.match(/\S+\s*/g) || []) : Array.from(text);
          const step = units.length > 0 && (lang === 'ko' || lang === 'en') ? 380 : 220;
          const line = { time: 0, text, words: units.map((u, i) => ({ text: u, start: i * step, duration: i === units.length - 1 ? 900 : step - 20 })) };
          const a = LyricPhrases.withTimings(LyricPhrases.analyze(text, { context: lines }), line);
          out[lang].push(a);
          const meta = document.createElement('div'); meta.className = 'meta'; meta.textContent = `${a.lang} · ${a.method}`;
          const row = document.createElement('div'); row.className = 'line';
          const top = a.heroes[0] ? a.heroes[0].index : -1;
          a.phrases.forEach((p, i) => {
            if (i > 0) { const br = document.createElement('span'); br.className = 'br'; br.title = '可斷行'; row.appendChild(br); }
            const box = document.createElement('span');
            box.className = `ph${i === top ? ' hero' : ''}${a.heroes.some((hh) => hh.index === i) ? '' : ' fn'}`;
            const lead = p.text.slice(0, p.coreStart - p.start); const tail = p.text.slice(p.coreEnd - p.start);
            if (lead) { const s = document.createElement('span'); s.className = 'att'; s.textContent = lead; box.appendChild(s); }
            box.appendChild(document.createTextNode(p.core || ''));
            if (tail) { const s = document.createElement('span'); s.className = 'att'; s.textContent = tail.replace(/ /g, '␣'); box.appendChild(s); }
            const t = document.createElement('span'); t.className = 'time'; t.textContent = `${Math.round(p.startMs)}–${Math.round(p.endMs)}`;
            const wrap = document.createElement('span'); wrap.style.display = 'inline-flex'; wrap.style.flexDirection = 'column'; wrap.style.alignItems = 'center';
            wrap.append(box, t);
            row.appendChild(wrap);
          });
          root.append(meta, row);
        }
      }
      return { out, ua: ua ? ua[0] : navigator.userAgent, hasSegmenter: LyricPhrases.hasSegmenter() };
    }, groups);
    const height = await page.evaluate(() => document.body.scrollHeight);
    await page.setViewportSize({ width: 1150, height });
    const png = await page.screenshot({ fullPage: true });
    return { ...result, png };
  } finally {
    await browser.close();
  }
}

async function main() {
  const args = parseArgs(process.argv);
  const groups = args.lines ? { custom: fs.readFileSync(args.lines, 'utf8').split(/\r?\n/).filter(Boolean) } : SAMPLE;
  fs.mkdirSync(args.out, { recursive: true });
  const chrome = await renderInChromium(args, groups);
  let txt = `LyricPhrases 切詞結果（瀏覽器：${chrome.ua}，Intl.Segmenter：${chrome.hasSegmenter ? '有' : '無'}）\n`;
  txt += '格式：詞組以 ｜ 分隔；[ ] 內是詞本體，外面是依禁則附著的標點／空白；斷行＝可以在這些 UTF-16 位置之前換行；主角＝前三名（分數:理由）\n';
  for (const [lang, analyses] of Object.entries(chrome.out)) {
    txt += `\n━━ ${lang.toUpperCase()} ━━\n`;
    analyses.forEach((a, i) => {
      const text = groups[lang][i];
      txt += `\n「${text}」  (${a.lang} · ${a.method})\n${describe(a)}\n`;
      txt += `  時間：${a.phrases.map((p) => `${p.core || p.text}@${Math.round(p.startMs)}-${Math.round(p.endMs)}`).join(' ')}\n`;
      const node = P.analyze(text, { context: groups[lang] });
      const nodeWords = node.phrases.map((p) => p.text).join('｜');
      if (nodeWords !== a.phrases.map((p) => p.text).join('｜')) txt += `  （Node ${process.versions.icu ? `ICU ${process.versions.icu}` : ''} 結果不同：${nodeWords}）\n`;
      const fb = P.analyze(text, { useSegmenter: false, context: groups[lang] });
      if (fb.method === 'fallback') txt += `  退路（無 Segmenter）：${fb.phrases.map((p) => p.text).join('｜')}\n`;
    });
  }
  fs.writeFileSync(path.join(args.out, 'lyric-phrases.txt'), txt);
  fs.writeFileSync(path.join(args.out, 'lyric-phrases.png'), chrome.png);
  console.log(`已輸出 ${path.join(args.out, 'lyric-phrases.txt')} 與 lyric-phrases.png`);
}

if (require.main === module) main().catch((error) => { console.error(error.stack || error.message); process.exit(1); });
