'use strict';

// Numeric-only word-stage regression. The text is invented, the canvas,
// fonts and contours do not produce pixels or audio; drawChar positions,
// size, and alpha are captured from the real Dewdrop layout/draw path.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = name => fs.readFileSync(path.join(__dirname, '../public/js', name), 'utf8');
const word = read('lyric-word-stage.js');
const phrases = read('lyric-phrases.js');
const kernelSource = read('lyric-motion-kernel.js');
const dew = read('lyric-template-dewdrop.js');

function makeFixture(word,phrases,kernelSource,dew,raw,{place="center",width=320,height=180,size=1,maxWidth=1,power=1}={}){
 const phr={exports:{}};new Function("module",phrases)(phr);
 const kernel=new Function(kernelSource+"\nreturn LyricMotion;")();
 const window={},registry={register(){}},anchor="  root.LyricWordStage = {";
 if(word.split(anchor).length!==2)throw Error("measure anchor");
 new Function('window','LyricTemplates','LyricPhrases',word.replace(anchor,()=>`  root.fixtureMeasure = measure;\n${anchor}`))(window,registry,phr.exports);
 const K=window.LyricWordStage;let spec=null,drawn=[];
 K.define=x=>{spec=x};K.rgb=()=>[240,240,240];K.mix=()=>'#fff';
 K.drawChar=(_g,c,x,y,size,o)=>{if(o.alpha>0.05&&size>=1)drawn.push({c,x,y,size,a:o.alpha})};
 class Path2D{moveTo(){}quadraticCurveTo(){}closePath(){}}
 new Function("window","LyricTemplates","Path2D",dew)(window,registry,Path2D);
 const g=new Proxy({measureText:()=>({width:55})},{get(o,key){return key in o?o[key]:()=>{}},set(o,key,v){o[key]=v;return true}});
 const lines=K.buildLines(JSON.parse(JSON.stringify(raw)),kernel);
 const S={lines,W:width,H:height,dpr:1,opt:{place,size,maxWidth,power,weight:400,family:"Fixture"},style:{active:"#e12345",color:"#fff"},g};
 window.fixtureMeasure(S);spec.build(S);
 const chars=new Map(),wordGroups=new Map();
 lines.forEach((L,i)=>L.words.forEach((w,k)=>w.chars.forEach(c=>{chars.set(c.c,c.t);wordGroups.set(c.c,`${i}:${k}`)})));
 return {times:Object.fromEntries(chars),groups:Object.fromEntries(wordGroups),scope:S.acts.map(L=>!!L.latePool),geom:S.acts.map(L=>({i:L.i,t:L.t,end:L.end,l0:L.l0,l1:L.l1,shrink:L.shrink,done:L.done,words:L.words.map(w=>({s:w.chars.map(c=>c.c).join(""),t:w.t,e:w.e,join:w.join,hit:w.hit,lastStart:Math.max(...w.chars.map(c=>c.t))})),rows:L.rows.length})),draw:t=>{drawn=[];spec.draw(S,t);return drawn.slice()}};
}
const make = (raw, opts, source = dew) => makeFixture(word, phrases, kernelSource, source, raw, opts);
// Keep the old geometry in an independent test control by disabling only
// the exceptional late-pool flag. On the old product this is already a no-op.
const fallback = dew.replace('L.latePool = !!L.parts || (timing[i].overlap && !timing[i].crossLine);', 'L.latePool = !!L.parts;');

function sample(f, from, to, step = 40) {
  let early = 0, close = 0;
  const trace = [];
  for (let ms = from; ms <= to; ms += step) {
    const t = ms / 1000, glyphs = f.draw(t);
    trace.push(glyphs);
    if (glyphs.some(g => t + 1e-8 < f.times[g.c])) early++;
    // A severe near-coincident center proxy for distinct words, using fake
    // equal-width metrics. This is not a font-box or pixel readability test.
    let near = false;
    for (let i = 0; i < glyphs.length; i++) for (let j = i + 1; j < glyphs.length; j++) {
      const a = glyphs[i], b = glyphs[j];
      if (a.a < 0.2 || b.a < 0.2 || f.groups[a.c] === f.groups[b.c]) continue;
      if (Math.hypot(a.x - b.x, a.y - b.y) / Math.min(a.size, b.size) < 0.25) near = true;
    }
    if (near) close++;
  }
  return { early, close, trace };
}
assert.notEqual(fallback, dew, 'the control really disables the late pool');
const visible = (f, t) => new Set(f.draw(t).map(g => g.c));

const long = () => ({ time: 1000, duration: 2600, text: 'ABCDE F', words: [
  { text: 'ABCDE ', start: 0, duration: 2300 }, { text: 'F', start: 300, duration: 300 },
] });
const moderate = () => ({ time: 1000, text: 'ABCDEFGHIJ KLMNOPQR', duration: 1800, words: [
  { text: 'ABCDEFGHIJ', start: 0, duration: 1000 }, { text: ' KLMNOPQR', start: 700, duration: 900 },
] });
const sameWord = () => ({ time: 1000, duration: 2400, text: 'ABCDE', words: [
  { text: 'ABCD', start: 0, duration: 2400 }, { text: 'E', start: 200, duration: 300 },
] });

test('isolated within-line late glyphs surface at their own time without retaining overlapping bubbles', () => {
  for (const place of ['center', 'left', 'split']) for (const following of [[], [{ time: 3600, text: 'GHI', duration: 800 }]]) {
    const f = make([long(), ...following], { place });
    assert.ok(f.times.E > f.times.F + 1, 'real overlapping glyph timing');
    const result = sample(f, 1000, 3350, 25);
    assert.equal(result.early, 0);
    assert.equal(result.close, 0);
    assert.equal(f.geom[0].words[0].join, f.geom[0].words[1].t - 0.16, 'keep original word transition cadence');
    assert.ok(visible(f, 1.6).has('F'), 'next word appears at its own time');
    assert.ok(visible(f, 2.55).has('E'), 'late glyph surfaces at its own time');
    for (const c of 'ABCDEF') assert.ok(visible(f, 3.3).has(c), 'completed phrase retains ' + c);
    if (!following.length) for (const c of 'ABCDEF') assert.ok(visible(f, 4.1).has(c), 'late end retains ' + c);
  }
});

test('300 ms word-record overlap with wide Latin words keeps separate draw centers and original cadence', () => {
  const f = make([moderate()], { place: 'center', width: 640, height: 360 });
  assert.ok(f.geom[0].words[0].lastStart > f.geom[0].words[1].t, 'real overlapping glyph timing');
  assert.equal(f.geom[0].words[0].join, f.geom[0].words[1].t - 0.16);
  const result = sample(f, 1750, 2200, 25);
  assert.equal(result.early, 0);
  assert.equal(result.close, 0);
});

test('nonmonotone glyphs in one word and three overlapping words preserve the full phrase', () => {
  const one = make([sameWord()]);
  assert.ok(one.times.D > one.times.E + 1);
  assert.equal(sample(one, 1000, 4200, 40).early, 0);
  for (const c of 'ABCDE') assert.ok(visible(one, 4.2).has(c), 'completed word retains ' + c);
  const raw = [{ time: 1000, text: 'ABCDE FGHIJ KLMNOPQ', duration: 2500, words: [
    { text: 'ABCDE', start: 0, duration: 1700 }, { text: ' FGHIJ', start: 500, duration: 1700 },
    { text: ' KLMNOPQ', start: 900, duration: 1400 },
  ] }];
  const three = make(raw);
  const result = sample(three, 1000, 3800, 40);
  assert.equal(result.early, 0);
  assert.equal(result.close, 0);
  for (const c of 'ABCDEFGHIJKLMNOPQ') assert.ok(visible(three, 3.8).has(c), 'completed phrase retains ' + c);
});

test('lines sung at the same time share one pool when they share a place, and stay apart when split', () => {
  for (const raw of [
    [long(), { time: 1500, text: 'GHI', duration: 1000 }],
    [long(), { time: 1300, text: 'GHI', duration: 400 }, { time: 2000, text: 'JKL M', duration: 800,
      words: [{ text: 'JKL', start: 0, duration: 800 }, { text: ' M', start: 200, duration: 100 }] }],
  ]) for (const place of ['center', 'left', 'split']) {
    const f = make(raw, { place }), result = sample(f, 1000, 4900, 40);
    assert.equal(f.geom.length, place === 'split' ? raw.length : 1);
    assert.equal(result.close, 0, place + ': no two words on the same spot');
    if (place !== 'split') assert.equal(result.early, 0);
    if (place !== 'split') for (const c of 'ABCDEFGHI') assert.ok(visible(f, 3.7).has(c), 'both lines are kept: ' + c);
  }
});

test('back-to-back lines in one place leave before the next word needs the spot', () => {
  const raw = Array.from({ length: 6 }, (_, i) => ({ time: 1000 + i * 1200, duration: 1200, text: 'x', words: [
    { text: 'ABCD'[i % 4] + 'EFGH'[i % 4], start: 0, duration: 250 }, { text: ' ' + 'IJKLMN'[i], start: 250, duration: 950 },
  ] }));
  for (const place of ['center', 'left', 'right', 'split']) {
    const f = make(raw, { place }), step = place === 'split' ? 2 : 1;
    f.geom.forEach((L, i) => { const n = f.geom[i + step]; if (!n) return;
      assert.ok(L.words.at(-1).join <= n.t - 0.16 + 1e-9);
      assert.ok(L.shrink + 0.02 <= n.words[0].hit - 0.04, 'the old sentence is gone before the new one surfaces'); });
  }
});

test('a long note swells without covering the letters beside it', () => {
  const raw = [{ time: 1000, text: 'ABCDE', duration: 3000, words: [
    { text: 'A', start: 0, duration: 100 }, { text: 'B', start: 100, duration: 100 }, { text: 'C', start: 200, duration: 2400 },
    { text: 'D', start: 2600, duration: 100 }, { text: 'E', start: 2700, duration: 300 } ] }];
  for (const power of [0.5, 1, 1.6]) { const f = make(raw, { place: 'center', power, width: 1920, height: 1080 });
    for (let t = 1.1; t < 3.9; t += 0.05) { const g = f.draw(t).filter(x => x.size > 60).sort((a, b) => a.x - b.x);
      for (let i = 1; i < g.length; i++) assert.ok(g[i].x - g[i - 1].x > (g[i].size + g[i - 1].size) * 0.5 * 0.58 * 0.6, `${t.toFixed(2)} ${g[i - 1].c}${g[i].c}`); } }
});

test('timing that jumps back inside one written line appears in sung order and keeps its written layout', () => {
  const f = make([{ time: 1000, text: 'AB CD EF', duration: 2400, words: [
    { text: 'AB', start: 0, duration: 500 }, { text: ' CD', start: 1200, duration: 500 }, { text: ' EF', start: 0, duration: 400 },
  ] }], { place: 'split' });
  assert.equal(sample(f, 1000, 3400, 40).close, 0);
  const x = Object.fromEntries(f.draw(3.2).map(g => [g.c, g.x]));
  assert.ok(x.A < x.C && x.C < x.E);
});

test('near-touching but disjoint following acts retain the corrected timing and no extra near-center collisions', () => {
  for (const raw of [
    [long(), { time: 2917, text: 'GHI JKL', duration: 1500, words: [
      { text: 'GHI', start: 0, duration: 600 }, { text: ' JKL', start: 600, duration: 900 },
    ] }],
    [{ time: 1000, text: 'ABCDEFGHIJKLMNOPQRSTUVWXY Z', duration: 1000, words: [
      { text: 'ABCDEFGHIJKLMNOPQRSTUVWXY', start: 0, duration: 1000 }, { text: ' Z', start: 300, duration: 200 },
    ] }, { time: 2000, text: '123 456', duration: 300, words: [
      { text: '123', start: 0, duration: 120 }, { text: ' 456', start: 120, duration: 180 },
    ] }],
  ]) {
    const f = make(raw), control = make(raw, {}, fallback);
    const result = sample(f, 1000, 4600, 40), prior = sample(control, 1000, 4600, 40);
    assert.equal(result.early, 0);
    assert.ok(result.close <= prior.close);
  }
});

test('normal short, fast and consecutive lines keep their exact layout and sampled movement', () => {
  const ordinary = [
    [{ time: 1000, text: 'AB CD', duration: 1300, words: [
      { text: 'AB', start: 0, duration: 600 }, { text: ' CD', start: 600, duration: 700 },
    ] }],
    [{ time: 1000, text: 'AB C D', duration: 390, words: [
      { text: 'AB ', start: 0, duration: 120 }, { text: 'C ', start: 120, duration: 120 }, { text: 'D', start: 240, duration: 150 },
    ] }],
    [{ time: 1000, text: 'AB CD', duration: 1400, words: [
      { text: 'AB', start: 0, duration: 700 }, { text: ' CD', start: 700, duration: 700 },
    ] }, { time: 3000, text: 'EF GH', duration: 1600, words: [
      { text: 'EF', start: 0, duration: 800 }, { text: ' GH', start: 800, duration: 800 },
    ] }],
  ];
  for (const raw of ordinary) for (const place of ['center', 'left', 'right', 'split']) {
    const f = make(raw, { place }), control = make(raw, { place }, fallback);
    assert.ok(f.scope.every(on => !on));
    assert.deepEqual(f.geom, control.geom);
    assert.deepEqual(sample(f, 200, 5600, 80).trace, sample(control, 200, 5600, 80).trace);
  }
});
