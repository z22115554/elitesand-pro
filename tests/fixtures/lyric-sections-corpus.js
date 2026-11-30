'use strict';
// 段落推估（public/js/lyric-sections.js）的合成評估集：歌詞全部是自編的組合句（不是任何真實歌曲），
// 每首有標準答案（每句的段落 label）。形狀涵蓋常見流行歌結構與退化情形。
// 時間：句距 2.8–4.2 秒（決定性抖動），段落之間 1–2 秒，標成 gap 的地方另加長空檔（間奏）。

const POOLS = {
  zh: {
    a: ['窗外', '午夜', '雨後', '街角', '心裡', '海邊', '風中', '夢裡', '天橋', '月台', '屋頂', '舊城'],
    b: ['的燈', '的你', '的歌', '的光', '的路', '的雲', '的信', '的鐘'],
    c: ['還在等', '慢慢亮', '不說話', '輕輕晃', '走得遠', '忘了我', '會發燙', '沒回頭', '數著秒', '藏起來'],
  },
  ja: {
    a: ['夜明けの', '窓辺の', '遠くの', '小さな', '透明な', '最後の', '真夜中の', '青い', '静かな', '揺れる'],
    b: ['声が', '星が', '街が', '夢が', '花が', '影が', '波が', '風が'],
    c: ['まだ響く', '消えていく', '眠らない', '揺れている', '光ってる', '待っている', '溶けていく', '呼んでいる'],
  },
  en: {
    a: ['Every', 'Silver', 'Broken', 'Golden', 'Quiet', 'Paper', 'Neon', 'Hollow', 'Midnight', 'Winter'],
    b: ['street', 'heart', 'window', 'signal', 'shadow', 'river', 'engine', 'letter'],
    c: ['keeps on turning', 'calls my name', 'falls apart', 'starts to glow', 'waits for you', 'runs away', 'holds the light', 'never sleeps'],
  },
  ko: {
    a: ['오늘 밤', '창가에', '멀리서', '조용히', '새벽에', '거리 위', '하늘 끝', '우리의'],
    b: [' 별이', ' 노래가', ' 바람이', ' 불빛이', ' 마음이', ' 그림자', ' 파도가', ' 약속이'],
    c: [' 빛나고 있어', ' 흔들리고 있어', ' 멀어져 가', ' 기다리고 있어', ' 사라져 가', ' 노래하고 있어', ' 깨어 있어'],
  },
};

// 決定性的組合句：每首從頭依序取；跟這首已經用過的句子太像（雙字組 Dice ≥ 0.45）就跳過，
// 所以「重複」只會出現在 spec 刻意重複的段落。
function grams(s) {
  const k = [...s.normalize('NFKC').toLowerCase().replace(/[\p{P}\p{S}\p{Z}\s]+/gu, '')];
  const out = [];
  for (let i = 0; i + 1 < k.length; i++) out.push(k[i] + k[i + 1]);
  return out;
}
function dice(a, b) {
  const m = new Map();
  a.forEach((g) => m.set(g, (m.get(g) || 0) + 1));
  let hit = 0;
  b.forEach((g) => { const c = m.get(g) || 0; if (c) { hit++; m.set(g, c - 1); } });
  return (2 * hit) / Math.max(1, a.length + b.length);
}
function makeLiner(lang, seed) {
  const P = POOLS[lang];
  let k = seed * 7919;
  const used = [];
  return () => {
    for (let tries = 0; ; tries++) {
      k = (k * 1103515245 + 12345) % 2147483648;
      const x = k % P.a.length, y = Math.floor(k / 97) % P.b.length, z = Math.floor(k / 9973) % P.c.length;
      const x2 = Math.floor(k / 131) % P.a.length;
      const s = P.a[x] + P.b[y] + (lang === 'en' ? ' ' : '') + P.c[z] + (lang === 'en' ? ', ' + P.a[x2].toLowerCase() : lang === 'ko' ? ' ' + P.a[x2] : P.a[x2]);
      const g = grams(s);
      if (tries < 5000 && used.some((u) => dice(u, g) >= 0.45)) continue;
      used.push(g);
      return s;
    }
  };
}

// spec：[[label, lines 或 行數, { gap 秒, alt: (lines) => lines }], ...]；
// 同一個 key（例如 'C'）的段落共用同一組句子（重複段落）。
function song(name, lang, spec, opts = {}) {
  const next = makeLiner(lang, opts.seed || name.length);
  const blocks = {};
  const lines = [];
  let t = (opts.start != null ? opts.start : 6) * 1000;
  let jitter = name.length;
  for (const [key, label, count, extra = {}] of spec) {
    if (!blocks[key]) blocks[key] = Array.from({ length: count }, () => next());
    let texts = blocks[key].slice(0, count);
    if (extra.alt) texts = extra.alt(texts.slice(), next);
    if (extra.gap) t += extra.gap * 1000;
    texts.forEach((text) => {
      const rows = Array.isArray(text) ? text : [text];
      rows.forEach((row) => lines.push({ time: t, text: row, label }));
      jitter = (jitter * 31 + 7) % 97;
      t += 2800 + (jitter % 15) * 100;
    });
    t += 1000 + (jitter % 10) * 100;
  }
  if (opts.mutate) opts.mutate(lines);
  return { name, lang, lines, expectNull: !!opts.expectNull, hard: !!opts.hard };
}

const bilingual = (lines) => lines.map((l) => [l, '（譯）' + l.split('').reverse().join('')]);

function corpus() {
  const S = [];
  S.push(song('zh V-C-V-C-B-C', 'zh', [['V1', 'verse', 6], ['C', 'chorus', 4], ['V2', 'verse', 6, { gap: 10 }], ['C', 'chorus', 4], ['B', 'bridge', 3], ['C', 'chorus', 4]]));
  S.push(song('ja V-P-C x2-B-C-C', 'ja', [['V1', 'verse', 6], ['P', 'pre_chorus', 2], ['C', 'chorus', 4], ['V2', 'verse', 6, { gap: 12 }], ['P', 'pre_chorus', 2], ['C', 'chorus', 4],
    ['B', 'bridge', 4, { gap: 9 }], ['C', 'chorus', 4], ['C', 'chorus', 4]]));
  S.push(song('en intro hook C-V-C-V-C', 'en', [['C', 'chorus', 4], ['V1', 'verse', 6], ['C', 'chorus', 4], ['V2', 'verse', 6], ['C', 'chorus', 4]]));
  S.push(song('ko key change, altered last line', 'ko', [['V1', 'verse', 5], ['P', 'pre_chorus', 2], ['C', 'chorus', 4], ['V2', 'verse', 5, { gap: 10 }], ['P', 'pre_chorus', 2], ['C', 'chorus', 4],
    ['B', 'bridge', 3], ['C', 'chorus', 4, { alt: (x, next) => { x[3] = next(); return x.concat([x[0]]); } }]]));
  S.push(song('en rap verses, sung chorus', 'en', [['V1', 'verse', 10], ['C', 'chorus', 4], ['V2', 'verse', 10], ['C', 'chorus', 4], ['C', 'chorus', 4]]));
  S.push(song('zh V-C-V-C-outro', 'zh', [['V1', 'verse', 6], ['C', 'chorus', 5], ['V2', 'verse', 6], ['C', 'chorus', 5], ['O', 'outro', 2]], { seed: 11 }));
  S.push(song('en post-chorus la la', 'en', [['V1', 'verse', 6], ['C', 'chorus', 4], ['PC', 'post_chorus', 1, { alt: () => ['La la la la la la'] }], ['V2', 'verse', 6], ['C', 'chorus', 4],
    ['PC', 'post_chorus', 1, { alt: () => ['La la la la la la'] }], ['B', 'bridge', 3], ['C', 'chorus', 4], ['PC', 'post_chorus', 1, { alt: () => ['La la la la la la'] }]]));
  S.push(song('ja intro lines then gap', 'ja', [['I', 'intro', 2], ['V1', 'verse', 6, { gap: 14 }], ['C', 'chorus', 4], ['V2', 'verse', 6], ['C', 'chorus', 4], ['C', 'chorus', 4]], { seed: 5 }));
  S.push(song('ja+zh bilingual rows', 'ja', [['V1', 'verse', 5, { alt: bilingual }], ['C', 'chorus', 4, { alt: bilingual }], ['V2', 'verse', 5, { alt: bilingual }], ['C', 'chorus', 4, { alt: bilingual }],
    ['B', 'bridge', 3, { alt: bilingual }], ['C', 'chorus', 4, { alt: bilingual }]]));
  S.push(song('zh chorus with ad-libs', 'zh', [['V1', 'verse', 6], ['C', 'chorus', 4], ['V2', 'verse', 6], ['C', 'chorus', 4, { alt: (x) => x.map((l, i) => (i % 2 ? l + '（喔）' : l + '喔')) }],
    ['B', 'bridge', 2], ['C', 'chorus', 4, { alt: (x) => x.map((l) => l + '  yeah') }]], { seed: 3 }));
  S.push(song('en V-P-C x2 (no final chorus)', 'en', [['V1', 'verse', 6], ['P', 'pre_chorus', 3], ['C', 'chorus', 4], ['V2', 'verse', 6], ['P', 'pre_chorus', 3], ['C', 'chorus', 4]], { seed: 9 }));
  S.push(song('ko long song 3 verses', 'ko', [['V1', 'verse', 4], ['C', 'chorus', 4], ['V2', 'verse', 4], ['C', 'chorus', 4], ['V3', 'verse', 4, { gap: 11 }], ['C', 'chorus', 4], ['C', 'chorus', 4]], { seed: 13 }));
  S.push(song('zh 8-line chorus', 'zh', [['V1', 'verse', 8], ['C', 'chorus', 8], ['V2', 'verse', 8], ['C', 'chorus', 8], ['B', 'bridge', 4], ['C', 'chorus', 8]], { seed: 17 }));
  S.push(song('en 2-line chorus x4', 'en', [['V1', 'verse', 4], ['C', 'chorus', 2], ['V2', 'verse', 4], ['C', 'chorus', 2], ['V3', 'verse', 4], ['C', 'chorus', 2], ['C', 'chorus', 2]], { seed: 19 }));
  // 較難（hard：真實歌常見、這套方法不一定對）：
  // 第二次副歌只有前兩句一樣（日系常見：同旋律換詞）、最後副歌回到第一次的詞
  S.push(song('hard: 2nd chorus new words, hook kept', 'ja', [['V1', 'verse', 6], ['C', 'chorus', 4], ['V2', 'verse', 6],
    ['C', 'chorus', 4, { alt: (x, next) => [x[0], x[1], next(), next()] }], ['B', 'bridge', 3], ['C', 'chorus', 4]], { seed: 31, hard: true }));
  // 每次副歌的詞都不一樣，只有第一句 hook 相同
  S.push(song('hard: only the hook line repeats', 'en', [['V1', 'verse', 6], ['C', 'chorus', 4], ['V2', 'verse', 6],
    ['C', 'chorus', 4, { alt: (x, next) => [x[0], next(), next(), next()] }], ['C', 'chorus', 4, { alt: (x, next) => [x[0], next(), next(), next()] }]], { seed: 33, hard: true }));
  // 主歌二的第一句跟主歌一相同（平行句）
  S.push(song('hard: verses share an opening line', 'zh', [['V1', 'verse', 6], ['C', 'chorus', 4], ['V2', 'verse', 6, { alt: (x) => x }], ['C', 'chorus', 4], ['B', 'bridge', 3], ['C', 'chorus', 4]],
    { seed: 35, hard: true, mutate: (lines) => { const v1 = lines.find((l) => l.label === 'verse'); const v2 = lines.filter((l) => l.label === 'verse')[6]; v2.text = v1.text; } }));
  // 第一次只唱半段副歌
  S.push(song('hard: half chorus first', 'ko', [['V1', 'verse', 6], ['C', 'chorus', 4, { alt: (x) => x.slice(0, 2) }], ['V2', 'verse', 6], ['C', 'chorus', 4], ['B', 'bridge', 3], ['C', 'chorus', 4]], { seed: 37, hard: true }));
  // 1 番與 2 番整段相同（兒歌、重複一輪的歌）
  S.push(song('hard: whole first half repeated', 'zh', [['V1', 'verse', 6], ['C', 'chorus', 4], ['V1', 'verse', 6], ['C', 'chorus', 4], ['B', 'bridge', 3], ['C', 'chorus', 4]], { seed: 39, hard: true }));
  // 副歌裡同一句連唱兩次
  S.push(song('hard: hook doubled inside chorus', 'en', [['V1', 'verse', 6], ['C', 'chorus', 4, { alt: (x) => [x[0], x[0], x[1], x[2]] }], ['V2', 'verse', 6],
    ['C', 'chorus', 4, { alt: (x) => [x[0], x[0], x[1], x[2]] }], ['B', 'bridge', 3], ['C', 'chorus', 4, { alt: (x) => [x[0], x[0], x[1], x[2]] }]], { seed: 41, hard: true }));
  // 退化情形：全部應該回 null（照舊）
  S.push(song('no repeats at all', 'zh', [['V1', 'verse', 8], ['V2', 'verse', 8], ['V3', 'verse', 8]], { expectNull: true, seed: 21 }));
  S.push(song('rap, no repetition', 'en', [['V1', 'verse', 16], ['V2', 'verse', 16]], { expectNull: true, seed: 23 }));
  S.push(song('one line', 'ja', [['V1', 'verse', 1]], { expectNull: true }));
  S.push(song('la la la only', 'en', [['F', 'verse', 10, { alt: (x) => x.map(() => 'la la la la') }]], { expectNull: true }));
  S.push(song('one hook repeated', 'zh', [['C', 'chorus', 4], ['C', 'chorus', 4], ['C', 'chorus', 4], ['C', 'chorus', 4], ['C', 'chorus', 4], ['C', 'chorus', 4]], { expectNull: true, seed: 25 }));
  S.push(song('short song', 'ko', [['V1', 'verse', 3], ['C', 'chorus', 2], ['C', 'chorus', 2]], { expectNull: true }));
  S.push(song('one coincidental repeat', 'en', [['V1', 'verse', 7], ['X', 'verse', 2], ['V2', 'verse', 7], ['X', 'verse', 2]], { expectNull: true, seed: 27 }));
  // 沒有時間（全部 0）：所有句子同一時間，等於沒有時間資訊
  const flat = song('no timestamps', 'zh', [['V1', 'verse', 6], ['C', 'chorus', 4], ['V2', 'verse', 6], ['C', 'chorus', 4]], { expectNull: true, seed: 29 });
  flat.lines.forEach((l) => { l.time = 0; });
  S.push(flat);
  S.push({ name: 'instrumental (no lines)', lang: '-', lines: [], expectNull: true });
  return S;
}

module.exports = { corpus, song };
