'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const folder = path.join(__dirname, '../public/vendor/practice-cards/fonts');

// The TC subsets declare Japanese ranges without containing the glyphs. The later
// faces fill exactly those holes, so regenerating fonts.css must not drop them.
test('every CJK card typeface keeps its Japanese supplement after the TC chunks', () => {
  const css = fs.readFileSync(path.join(folder, 'fonts.css'), 'utf8');
  const faces = [...css.matchAll(/@font-face\s*\{([^}]+)\}/g)].map(m => m[1]);
  for (const [family, weight, file] of [['Noto Sans TC', 700, 'noto-sans-ja-700.woff2'],
    ['Noto Sans TC', 900, 'noto-sans-ja-900.woff2'], ['Noto Serif TC', 900, 'noto-serif-ja-900.woff2']]) {
    const same = faces.filter(f => f.includes("'" + family + "'") && new RegExp('font-weight:\\s*' + weight + '\\b').test(f));
    const face = same.at(-1);
    assert.ok(face.includes('url(' + file + ')'), family + ' ' + weight);
    assert.ok(fs.statSync(path.join(folder, file)).size > 100000, file);
    const spans = face.match(/unicode-range:\s*([^;]+)/)[1].split(',').map(r => r.trim().slice(2).split('-').map(n => parseInt(n, 16)));
    const has = c => spans.some(([a, b = a]) => c.codePointAt(0) >= a && c.codePointAt(0) <= b);
    for (const c of '獣駆残桜変歳戦読涙嘘峠髙') assert.ok(has(c), c);
    for (const c of '夢歌愛聲櫻あア') assert.ok(!has(c), 'Chinese titles and kana keep the TC glyph: ' + c);
  }
});
