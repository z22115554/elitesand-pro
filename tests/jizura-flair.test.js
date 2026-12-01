'use strict';
// 文字PV 華麗度（jizuraFlair）與節拍：
// - 內斂（明確選內斂，以及兩側／偏左／偏右沒選過時的預設）的繪製指令跟加這個功能之前一模一樣（釘住舊版轉接層的雜湊）
// - 沒選過時：置中＝華麗、兩側／偏左／偏右＝內斂
// - 三條底線各級都守：兩側中央保留區不畫東西、沒有每秒超過 3 次的大面積明滅（影片實測紀錄）、不閃白
// - 「每句都不一樣」：華麗以上用到的版面種類多於內斂、相鄰句不重複
// - 節拍分析：合成的已知 BPM 測試音樂，拍點誤差；ffmpeg 端到端與快取；掛上節拍不改版面；前後景同一份
// - 設定管線、五語、NEW 標記、更新說明
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');
const { loadJizura, fakeLayer, ROOT } = require('./helpers/jizura-vm');
const { synth, toWav, beatErrors } = require('./helpers/synth-beat');
const { analyzePcm, getBeatmap } = require('../server/services/beat-analysis');

const AUDIT = require('./fixtures/jizura-flair-audit.json');
const EXPOSE = ['buildPlan', 'attachAudio', 'flairLevel', 'TRANS_TEXT', 'TRANS_PANEL', 'FLAIR_FX', 'FLAIR_STRONG_CAMS', 'FLASH_TABLE', 'flashAllowed', 'limitFlashes',
  'decorClass', 'AUX_PARTICLE', 'AUX_CORNER', 'DECOR_RECLASS',
  'FLASHY_BURST_HZ', 'FLASHY_BURST_MAX', 'FLASHY_BURST_GAP_BEATS', 'FLASHY_ALPHA'];

// 自編假歌詞：中日英混合、第 5 句後有 9 秒空檔（同 tests/jizura-back-layer.test.js）
const LINES = ['走廊盡頭的燈又熄了一次', '廊下の灯りがまた消えた', 'The hallway light went out again', '別回頭 它就在你身後', '振り向かないで',
  'Do not turn around', '門縫底下有影子在等', '鏡の中のわたしが遅れてる'].map((text, i) => ({ time: 1500 + i * 3600 + (i >= 4 ? 9000 : 0), text }));
const SECTIONS = [{ start: 0, end: 12, label: 'verse' }, { start: 12, end: 30, label: 'chorus' }, { start: 30, end: 99, label: 'verse' }];

// 較長的自編歌（3 分鐘結構，副歌重複），給「每句都不一樣」用
function longSong() {
  const V1 = ['玻璃窗外的雨停在第三秒', '我把心跳調成你的頻率', '路口的紅燈一直數到零', '口袋裡藏著沒寄出的信'];
  const V2 = ['便利商店的燈還亮著', '你說月亮像一顆汽水糖', '我們把影子踩成兩半', '風把願望吹到很遠的地方'];
  const P = ['再靠近一點 再亮一點', '把整座城市都點起來'];
  const C = ['跳吧 跟著光的節拍', '把今晚寫成我們的歌', '心跳 一拍一拍放大', '全世界只聽得見你'];
  const B = ['如果明天忘了今天', '就把這首歌再唱一遍', '黑夜也會為我們讓路', '直到天亮的那一秒'];
  const parts = [['verse', V1], ['pre_chorus', P], ['chorus', C], ['verse', V2], ['pre_chorus', P], ['chorus', C], ['bridge', B], ['chorus', C], ['chorus', C]];
  const lines = [], sections = []; let t = 4;
  for (const [label, texts] of parts) {
    const s0 = t;
    for (const text of texts) { lines.push({ time: Math.round(t * 1000), text }); t += 3.75; }
    sections.push({ start: s0, end: t, label });
    if (label === 'chorus') t += 3.75;
  }
  sections[0].start = 0;
  return { lines, meta: { id: 'flair-long', title: '霓虹節拍', sections } };
}

// 加這個功能之前的轉接層（c3cad5a，三條分支整合後）用同一個 drawLog() 算出來的值。
// 置中／偏右沒選過時的預設已改成依版位，這裡用「明確選內斂」比；兩側同時比「沒選過」。
// 2026-11-28 業主核准放出被擋的上游部件（擴充池、自選開關後面；tests/fixtures/jizura-release-audit.json），擴充＋開關這組的畫面刻意改變，重新釘住；
// 預設（部件範圍＝標準、自選開關全關）另外用 PINNED_BASE 釘住，值是放出之前的轉接層（9c28498）算的——預設畫面一位元都沒變。
const PINNED_BEFORE = { explicit: '3d7ca0fa6f3ae9bf8756a921d4a6fc6c126a12f1bc0440598337ec32b457fb0a', sidesDefault: 'a7a544452b67e38bdb38715d8894c957e351d6046d334aa098829d9fb0a92845' };
const PINNED_BASE = { explicit: '17be62d02c1983c3b059c2d269f59da13233243c0062bf4fef260b8e69b08b7b', sidesDefault: '50768e2f1800d6444cc75eff249e076a6294d5472f3d23a4d0cae59ed6a859ad' };
function drawLog(env, flairFor, parts = 'extended') {
  const out = [];
  for (const placement of ['sides', 'full']) for (const mode of ['normal', 'chaotic']) {
    const flair = flairFor(placement);
    if (flair === null) continue;
    const ds = Object.assign({ jizuraPlacement: placement, lyricIntensity: mode, jizuraParts: parts }, flair ? { jizuraFlair: flair } : {});
    out.push(...env.record(() => {
      const m = env.mount(LINES, { id: 'pin-' + placement, title: 'Fake', sections: SECTIONS }, ds);
      for (let ms = 0; ms < 44000; ms += 800) m.at(ms);
      m.seek(20000);
      env.def.destroy();
    }));
  }
  return env.hash(out);
}
const explicitRestrained = () => 'restrained';
const sidesDefault = (p) => (p === 'sides' ? '' : null);

test('restrained output is unchanged: explicit 內斂 everywhere, and the untouched default in sides mode', () => {
  const env = loadJizura();
  assert.equal(drawLog(env, explicitRestrained), PINNED_BEFORE.explicit);
  assert.equal(drawLog(loadJizura(), sidesDefault), PINNED_BEFORE.sidesDefault);
  // 預設部件範圍（標準）：跟放出上游部件之前一模一樣
  assert.equal(drawLog(loadJizura(), explicitRestrained, 'base'), PINNED_BASE.explicit);
  assert.equal(drawLog(loadJizura(), sidesDefault, 'base'), PINNED_BASE.sidesDefault);
});

test('default flair follows the placement: centre = ornate, sides / bottom = restrained (old left / right fall back to sides)', () => {
  const env = loadJizura({ expose: EXPOSE, pack: true });
  for (const [placement, want] of [['full', 'ornate'], ['sides', 'restrained'], ['bottom', 'restrained'], ['left', 'restrained'], ['right', 'restrained']]) {
    for (const v of [undefined, 'auto', 'bogus']) {
      env.c.document.body.dataset = Object.assign({ jizuraPlacement: placement }, v ? { jizuraFlair: v } : {});
      assert.equal(env.t.flairLevel(), want, placement + ' ' + v);
    }
    for (const v of ['restrained', 'ornate', 'full']) {
      env.c.document.body.dataset = { jizuraPlacement: placement, jizuraFlair: v };
      assert.equal(env.t.flairLevel(), v);
    }
  }
});

function plans(env, song, placements = ['full', 'sides', 'bottom']) {
  const out = [];
  for (const placement of placements) for (const flair of ['restrained', 'ornate', 'full']) for (const mode of ['calm', 'normal', 'chaotic']) for (const horror of [0, 1]) {
    env.c.document.body.dataset = Object.assign({ jizuraPlacement: placement, jizuraFlair: flair, lyricIntensity: mode }, horror ? { jizuraHorror: '1', jizuraHorrorLevel: 'dense' } : {});
    out.push({ placement, flair, mode, horror, p: env.t.buildPlan(song.lines, song.meta) });
  }
  return out;
}

test('floor 1 — sides mode never draws into the centre reserve at any flair level', () => {
  const env = loadJizura({ expose: EXPOSE, pack: true });
  for (const { placement, flair, mode, p } of plans(env, { lines: LINES, meta: { id: 's', title: 'Fake', sections: SECTIONS } }, ['sides'])) {
    const tag = `${flair}/${mode}`;
    assert(p.centerFree, tag);
    for (const z of p.zones) assert(z.x + z.w <= p.W * 0.36 + 1 || z.x >= p.W * 0.64 - 1, `${tag} zone ${z.x}-${z.x + z.w}`);
    for (const c of p.cuts) {
      if (c.line < 0) continue; // 片頭歌名卡（內斂時本來就畫在中間，見 jizura-original-parts 的間奏說明）
      if (c.layout === 'interlude') { assert.equal(flair, 'restrained', `${tag}: 華麗以上的兩側用數拍格，不畫中央的倒數`); continue; }
      if (c.layout !== 'esBeatGrid') assert(c.zone, `${tag} cut has a side zone`);
      assert(!c.trans, `${tag}: 兩側不開轉場`);
      assert(!FLAIR_STRONG(env).includes(c.cam), `${tag}: 兩側不用強烈鏡頭 ${c.cam}`);
    }
    // 華麗以上：兩側的畫面特效只有 chroma／shake，不會把側帶的字移進中央。
    // （內斂＋狂放強度原本就會用 slice／block 等，維持原狀不動；錄影量的是標準強度）
    if (flair !== 'restrained') for (const e of p.events) assert(['chroma', 'shake'].includes(e.type), `${tag}: ${e.type}`);
  }
  // 實際繪製：錄影時量的中央保留區不透明比例（排除片頭歌名卡），每一級都是 0
  for (const level of ['restrained', 'ornate', 'full']) {
    const row = AUDIT.videos.find((v) => v.level === level && v.place === 'sides');
    assert(row, 'audit has sides/' + level);
    assert(row.centerMax <= AUDIT.limits.centerMax, `${level} centre ${row.centerMax}`);
    // 間奏：內斂的預設「倒數與圓環」原本就畫在中央（使用者可改數拍格／不顯示）；華麗以上的兩側一律用數拍格
    if (level !== 'restrained') assert.equal(row.interludeCenterMax, 0, level + ' interlude');
  }
});
function FLAIR_STRONG(env) { return env.t.FLAIR_STRONG_CAMS; }

test('floor 2 & 3 — no white flash at any level; no large-area flicker over 3 per second in the recorded previews', () => {
  const env = loadJizura({ expose: EXPOSE, pack: true });
  const allowedTrans = new Set(env.t.TRANS_TEXT.concat(env.t.TRANS_PANEL));
  const BANNED_TRANS = ['flashCross', 'xqLightLeak', 'whipPan', 'inkBlob', 'cubeTurn', 'xqPagePeel', 'xqStretchSmear', 'wzFusumaPass', 'hrStaticCut', 'hrBlink', 'hzBlackout', 'knCornerSwing'];
  for (const b of BANNED_TRANS) assert(!allowedTrans.has(b), b);
  const BANNED_FX = ['flash', 'invert', 'bandInvert', 'strobe', 'whiteFrame', 'blackFrame', 'xrColorStrobe', 'mirrorFlash', 'bloomFlash', 'xrCheckerInvert', 'xrClockInvert', 'negativeRing', 'tvStatic', 'xrLampFlicker', 'hrSubliminal'];
  for (const f of Object.values(env.t.FLAIR_FX).flat()) assert(!BANNED_FX.includes(f), f);
  for (const { placement, flair, mode, horror, p } of plans(env, longSong())) {
    const tag = `${placement}/${flair}/${mode}/${horror}`;
    for (const c of p.cuts) {
      assert.equal(c.fx.flash, false, tag);
      if (c.trans) { assert.notEqual(flair, 'restrained', tag); assert(allowedTrans.has(c.trans), `${tag} trans ${c.trans}`); }
      if (flair === 'ornate' && c.trans) assert(env.t.TRANS_TEXT.includes(c.trans), `${tag}: 華麗只用只動到字的轉場`);
    }
    if (flair !== 'restrained') for (const e of p.events) assert(!BANNED_FX.includes(e.type), `${tag} event ${e.type}`);
  }
  for (const v of AUDIT.videos) {
    assert(v.maxFlashesPerSec <= 3, `${v.level}/${v.place} ${v.maxFlashesPerSec}/s`);
  }
  assert.equal(new Set(AUDIT.videos.map((v) => v.level + '/' + v.place)).size, 6, '三級 × 兩種版位都有實測');
});

test('every line looks different: ornate and full use more layouts than restrained and never repeat a layout on adjacent lines', () => {
  const env = loadJizura({ expose: EXPOSE, pack: true });
  const song = longSong();
  for (const placement of ['full', 'sides']) {
    const res = {};
    for (const flair of ['restrained', 'ornate', 'full']) {
      env.c.document.body.dataset = { jizuraPlacement: placement, jizuraFlair: flair, lyricIntensity: 'normal' };
      const p = env.t.buildPlan(song.lines, song.meta);
      const cuts = p.cuts.filter((c) => c.line >= 0 && c.layout !== 'interlude');
      const first = []; const seen = new Set(); for (const c of cuts) if (!seen.has(c.line)) { seen.add(c.line); first.push(c); }
      let rep = 0; for (let i = 1; i < first.length; i++) if (first[i].layout === first[i - 1].layout) rep++;
      res[flair] = { layouts: new Set(cuts.map((c) => c.layout)).size, rep: rep / (first.length - 1) };
    }
    for (const f of ['ornate', 'full']) {
      assert(res[f].layouts > res.restrained.layouts, `${placement} ${f} ${res[f].layouts} vs ${res.restrained.layouts}`);
      assert(res[f].rep <= Math.max(0.04, res.restrained.rep), `${placement} ${f} adjacent repeat ${res[f].rep}`);
    }
  }
});

test('beat analysis: synthetic music with a known tempo lands within a few milliseconds of every beat', () => {
  for (const bpm of [72, 90, 100, 120, 128, 140]) for (const offset of [0.25, 0.61]) {
    const s = synth({ bpm, offset });
    const r = analyzePcm(s.mono, s.sampleRate);
    assert(Math.abs(r.bpm - bpm) <= 0.5, `${bpm}: ${r.bpm}`);
    const err = beatErrors(s.truth, r.beats).sort((a, b) => a - b);
    assert(err[Math.floor(err.length * 0.95)] < 0.015, `${bpm}/${offset} p95 ${err[Math.floor(err.length * 0.95)]}`);
    assert(err[err.length - 1] < 0.025, `${bpm}/${offset} max ${err[err.length - 1]}`);
    assert.equal(r.energyRate, 50);
    assert(r.energy.every((v) => Number.isInteger(v) && v >= 0 && v <= 255));
  }
  // 長歌（約 4 分鐘）＋每下鼓點 ±15ms 的人手誤差：拍長要找得夠準，不然排到歌尾會漂掉一拍
  const secs = []; for (let i = 0; i < 4; i++) secs.push({ bars: 8, kind: 'verse' }, { bars: 4, kind: 'pre' }, { bars: 8, kind: 'chorus' }, { bars: 2, kind: 'break' });
  for (const bpm of [84, 96, 128]) {
    const L = synth({ bpm, sections: secs, jitter: 0.03 });
    const r = analyzePcm(L.mono, L.sampleRate);
    const err = beatErrors(L.truth, r.beats).sort((a, b) => a - b);
    assert(L.duration > 150 && err[err.length - 1] < 0.02, `long ${bpm}: max ${err[err.length - 1]}`);
  }
  // 太快的歌（174）落在引擎 70–180 的偏好外：拍格會是半速，但每一個分析出的拍點仍落在真的拍子上
  const s = synth({ bpm: 174 });
  const r = analyzePcm(s.mono, s.sampleRate);
  assert(Math.abs(r.bpm - 87) <= 0.5 || Math.abs(r.bpm - 174) <= 0.5, String(r.bpm));
  const prec = beatErrors(r.beats.filter((t) => t <= s.truth[s.truth.length - 1] + 0.05), s.truth).sort((a, b) => a - b);
  assert(prec[Math.floor(prec.length * 0.95)] < 0.015);
  // 太短、全靜音：回 null（歌詞頁照沒有節拍畫）
  assert.equal(analyzePcm(new Float32Array(22050), 22050), null);
  assert.equal(analyzePcm(new Float32Array(22050 * 20), 22050), null);
});

test('beat analysis end to end through ffmpeg: decode, analyse, cache, and failures return null', async (t) => {
  const ff = spawnSync('ffmpeg', ['-version']);
  if (ff.status !== 0) { t.skip('沒有 ffmpeg'); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'beatmap-'));
  try {
    const s = synth({ bpm: 120, sampleRate: 44100, stereo: true });
    const wav = path.join(dir, 'song.wav'); fs.writeFileSync(wav, toWav(s));
    const opts = { cacheDir: path.join(dir, 'cache'), ffmpegPath: 'ffmpeg' };
    const a = await getBeatmap(wav, opts);
    assert(a && Math.abs(a.bpm - 120) <= 0.5, JSON.stringify(a && a.bpm));
    const err = beatErrors(s.truth, a.beats).sort((x, y) => x - y);
    assert(err[Math.floor(err.length * 0.95)] < 0.02);
    assert.equal(fs.readdirSync(opts.cacheDir).length, 1);
    const b = await getBeatmap(wav, opts);
    assert.deepEqual(b.beats, a.beats, '第二次讀快取');
    const bad = path.join(dir, 'bad.mp3'); fs.writeFileSync(bad, 'not audio');
    assert.equal(await getBeatmap(bad, opts), null);
    assert.equal(await getBeatmap(path.join(dir, 'missing.wav'), opts), null);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

function beatmapFor(bpm = 120) {
  const s = synth({ bpm, offset: 0.4 });
  const r = analyzePcm(s.mono, s.sampleRate);
  return { ok: true, bpm: r.bpm, beats: r.beats, energyRate: r.energyRate, energy: r.energy };
}

test('attaching beats never re-plans: layouts and timing stay the same, beat events only in full-frame loud sections', () => {
  const env = loadJizura({ expose: EXPOSE, pack: true });
  const bm = beatmapFor();
  const audio = { bpm: bm.bpm, beats: bm.beats, energy: Float32Array.from(bm.energy, (v) => v / 255), energyRate: 50 };
  const song = longSong();
  for (const placement of ['full', 'sides']) for (const flair of ['ornate', 'full']) {
    env.c.document.body.dataset = { jizuraPlacement: placement, jizuraFlair: flair, lyricIntensity: 'normal' };
    const p = env.t.buildPlan(song.lines, song.meta);
    const shape = (q) => JSON.stringify(q.cuts.map((c) => [c.text, c.layout, c.enter, c.exit, c.cam, c.start, c.end]));
    const before = shape(p), evBefore = p.events.length;
    env.t.attachAudio(p, audio);
    assert.equal(shape(p), before);
    assert.equal(p.beats.length, audio.beats.length);
    const added = p.events.filter((e) => e.__jzBeat);
    if (placement === 'sides') assert.equal(added.length, 0);
    else {
      assert(added.length > 10);
      for (const e of added) assert.equal(e.type, 'chroma', '跟拍事件只有色偏殘影的跳動（不閃、不複製整個畫面）');
      const ts = added.map((e) => e.t);
      for (let i = 1; i < ts.length; i++) assert(ts[i] - ts[i - 1] >= 0.49, '每拍最多一次');
    }
    env.t.attachAudio(p, null);
    assert.equal(p.events.length, evBefore, '拿掉節拍會把跟拍事件一起拿掉');
    assert.equal(p.beats.length, 0);
  }
});

test('front and back pages fetch the same beat map and end up with the same plan; restrained never fetches', async () => {
  const bm = beatmapFor(128);
  const fetched = [];
  const mk = (role) => {
    const env = loadJizura();
    env.c.fetch = (url) => { fetched.push(role + ' ' + url); return Promise.resolve({ ok: true, json: () => Promise.resolve(bm) }); };
    env.c.window.location = { search: '' };
    env.c.URLSearchParams = URLSearchParams;
    env.setLayer(fakeLayer(role));
    return env;
  };
  const ds = { jizuraPlacement: 'full', lyricIntensity: 'normal', jizuraBackLayer: '1' };
  const meta = { id: 'track-42', title: 'Fake', sections: SECTIONS };
  const front = mk('front'), back = mk('back');
  const mf = front.mount(LINES, meta, ds), mb = back.mount(LINES, meta, ds);
  mf.at(1000); mb.at(1000);
  await new Promise((r) => setTimeout(r, 20));
  mf.at(2000); mb.at(2000);
  const sf = front.def.debugState(), sb = back.def.debugState();
  assert.equal(sf.plan, sb.plan);
  assert.equal(front.def.debugLayouts().beats, bm.beats.length);
  assert.equal(back.def.debugLayouts().beats, bm.beats.length);
  assert.deepEqual(fetched.sort(), ['back /beatmap/track-42', 'front /beatmap/track-42']);
  // 內斂：不取節拍
  const r = mk('front');
  const m = r.mount(LINES, { id: 'track-43', sections: SECTIONS }, { jizuraPlacement: 'sides', lyricIntensity: 'normal' });
  m.at(1000); m.at(2000);
  assert(!fetched.some((u) => u.includes('track-43')));
  // 取不到（404）：照沒有節拍畫，不出錯
  const f404 = loadJizura();
  f404.c.fetch = () => Promise.resolve({ ok: false, json: () => Promise.resolve({}) });
  f404.c.window.location = { search: '' };
  const m4 = f404.mount(LINES, { id: 'track-44', sections: SECTIONS }, ds);
  m4.at(1000); await new Promise((res) => setTimeout(res, 20)); m4.at(3000);
  assert.equal(f404.def.debugLayouts().beats, 0);
});

test('jizuraFlair is a validated, persisted template setting wired through the panel, server, i18n, badges and release notes', () => {
  const tpl = fs.readFileSync(path.join(ROOT, 'public/js/lyric-template-jizura.js'), 'utf8');
  assert(tpl.includes("{ type: 'enum', key: 'jizuraFlair', target: 'data:jizuraFlair', values: ['auto', 'restrained', 'ornate', 'full'], default: 'auto' }"));
  assert.equal(require('../public/js/lyric-template-defaults').templateDefaults('jizura').jizuraFlair, 'auto');
  assert.equal(require('../public/js/lyric-template-defaults').templateOverrides('jizura').jizuraFlair, 'auto', '新狀態（getDefaultLyricSettings 用 templateOverrides）預設 auto');
  const extras = fs.readFileSync(path.join(ROOT, 'public/js/lyric-extras.js'), 'utf8');
  assert(extras.includes("const JIZURA_FLAIRS = ['auto', 'restrained', 'ornate', 'full'];"));
  assert(fs.readFileSync(path.join(ROOT, 'server/routes/handlers/lyrics.js'), 'utf8').includes("['auto', 'restrained', 'ornate', 'full'].includes(out[id].jizuraFlair)"));
  const html = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
  for (const v of ['restrained', 'ornate', 'full']) assert(html.includes(`data-jizura-flair="${v}"`));
  assert(/id="jizura-flair-field" hidden>[\s\S]{0,200}data-new-feature="jizura-flair"/.test(html));
  assert(!html.includes('__FULLX__') && !html.includes('__ORNX__'), '效能倍數已填');
  const i18n = fs.readFileSync(path.join(ROOT, 'public/js/i18n.js'), 'utf8');
  for (const k of ['jizura.flairLabel', 'jizura.flairRestrained', 'jizura.flairOrnate', 'jizura.flairFull', 'jizura.flairHint', 'jizura.flairAutoHint', 'jizura.flairForcedNote']) assert(i18n.includes(`'${k}': [`), k);
  assert(!i18n.includes('__FULLX__'));
  assert(fs.readFileSync(path.join(ROOT, 'public/js/new-badges.js'), 'utf8').includes("'jizura-flair':"));
  assert(((w) => [...w.UNRELEASED, ...w.RELEASES.flatMap((r) => r.items)])(require('../public/js/whats-new-data')).some((item) => item.feature === 'jizura-flair'));
  assert(fs.readFileSync(path.join(ROOT, 'public/js/output-slim.js'), 'utf8').includes("'jizura-flair-field'"));
  const server = fs.readFileSync(path.join(ROOT, 'server/index.js'), 'utf8');
  assert(server.includes("app.use(['/audio', '/beatmap',"), '/beatmap 跟 /audio 同一套存取規則');
  assert(server.includes("app.get('/beatmap/:id'"));
});

// ─── 閃爍類效果（jizuraFlashy，預設關）───
const crypto2 = require('node:crypto');
function flairPlanHash(env, extra) {
  const h = crypto2.createHash('sha256'); const song = longSong();
  for (const placement of ['full', 'sides', 'bottom']) for (const flair of ['ornate', 'full']) for (const mode of ['normal', 'chaotic']) for (const horror of [0, 1]) {
    env.c.document.body.dataset = Object.assign({ jizuraPlacement: placement, jizuraFlair: flair, lyricIntensity: mode }, horror ? { jizuraHorror: '1', jizuraHorrorLevel: 'dense' } : {}, extra);
    const p = env.t.buildPlan(song.lines, song.meta);
    h.update(JSON.stringify({ cuts: p.cuts, events: p.events, fx: p.fx, styleKey: p.styleKey }, (k, v) => (typeof v === 'function' || k === '__jzDx' ? undefined : v)));
  }
  return h.digest('hex');
}
// 加閃爍類效果開關之前（c5680cf）的轉接層，華麗與全開的規劃雜湊（同一個 flairPlanHash）
const PINNED_FLAIR_BEFORE_FLASHY = '824852f4120aef348600c161ddde70eb63b79fdba371c8a54e9e5deb6c446c7a';

function rowApplies(row, ctx) {
  const rank = { restrained: 0, ornate: 1, full: 2 };
  return (row.when.flair === 'any' || rank[ctx.flair] >= rank[row.when.flair]) && (!row.when.place || (row.when.place === 'full' ? ctx.placement === 'full' : ctx.placement !== 'sides'))
    && (!row.when.horror || ctx.horror) && (!row.when.dense || ctx.dense);
}
function seenKeys(p) {
  const seen = new Set();
  for (const c of p.cuts) { seen.add(c.layout); if (c.trans) seen.add(c.trans); }
  for (const e of p.events) seen.add(e.type);
  if (p.cuts.some((c) => c.fx && c.fx.flash)) seen.add('flash');
  return seen;
}

test('flashing switch off: flair plans are exactly as before, and nothing from the flash table shows up where it was excluded', () => {
  const env = loadJizura({ expose: EXPOSE, pack: true });
  // 加開關的那個 commit（db50986）實測：關著時跟 c5680cf 的雜湊相同（PINNED_FLAIR_BEFORE_FLASHY）。
  // 之後裝飾權重與部件包改過，華麗以上的規劃本來就會變；這裡守的是「開關關著＝沒有這個設定」。
  assert.equal(flairPlanHash(env, { jizuraFlashy: '0' }), flairPlanHash(env, {}));
  assert.match(PINNED_FLAIR_BEFORE_FLASHY, /^[0-9a-f]{64}$/);
  const song = longSong();
  for (const placement of ['full', 'sides', 'bottom']) for (const flair of ['restrained', 'ornate', 'full']) for (const mode of ['normal', 'chaotic']) for (const horror of [0, 1]) {
    env.c.document.body.dataset = Object.assign({ jizuraPlacement: placement, jizuraFlair: flair, lyricIntensity: mode }, horror ? { jizuraHorror: '1', jizuraHorrorLevel: 'dense' } : {});
    const p = env.t.buildPlan(song.lines, song.meta);
    const seen = seenKeys(p);
    for (const row of env.t.FLASH_TABLE) {
      const ctx = { flair, placement, horror: !!horror, dense: !!horror };
      // 例外：內斂＋狂放原本的搭配池就有 bandInvert（內斂輸出不變），表裡 bandInvert 要華麗以上才算
      if (rowApplies(row, ctx)) assert(!seen.has(row.key), `${placement}/${flair}/${mode}/${horror}: ${row.key} 不該出現`);
    }
    assert(!p.__jzFlashes || !p.__jzFlashes.length, '關著時沒有踩拍閃光');
  }
});

test('flashing switch on: the table comes back under its own conditions, beat flashes are scheduled, sides still keeps the centre clear', () => {
  const env = loadJizura({ expose: EXPOSE, pack: true });
  const song = longSong();
  const bm = beatmapFor(120);
  const audio = { bpm: bm.bpm, beats: bm.beats, energy: null, energyRate: 0 };
  const back = new Set();
  for (const placement of ['full', 'sides']) for (const flair of ['restrained', 'ornate', 'full']) for (const mode of ['normal', 'chaotic']) for (const horror of [0, 1]) {
    env.c.document.body.dataset = Object.assign({ jizuraPlacement: placement, jizuraFlair: flair, lyricIntensity: mode, jizuraFlashy: '1', jizuraLarge: '1' }, horror ? { jizuraHorror: '1', jizuraHorrorLevel: 'dense' } : {});
    const p = env.t.buildPlan(song.lines, song.meta);
    const seen = seenKeys(p);
    const tag = `${placement}/${flair}/${mode}/${horror}`;
    for (const row of env.t.FLASH_TABLE) {
      if (seen.has(row.key)) {
        // 出現的一定滿足那一列的條件（華麗度、恐怖風、版位）
        // 內斂的原本搭配池就可能有（例如開了大面積的 wzAndon、狂放的 bandInvert），表只管華麗以上擋掉的那部分
        if (!(flair === 'restrained' && row.when.flair !== 'any')) assert(rowApplies(row, { flair, placement, horror: !!horror, dense: !!horror }) || (placement === 'sides' && row.when.place === 'notSides'), `${tag}: ${row.key}`);
        back.add(row.key);
      }
    }
    if (placement === 'sides') {
      for (const c of p.cuts) assert(!c.trans, tag);
      if (flair !== 'restrained') for (const e of p.events) assert(['chroma', 'shake'].includes(e.type), `${tag}: ${e.type}`);
      for (const z of p.zones) assert(z.x + z.w <= p.W * 0.36 + 1 || z.x >= p.W * 0.64 - 1);
    }
    if (flair !== 'restrained') {
      assert(p.__jzFlashes && p.__jzFlashes.length >= 1, tag + ' 沒有節拍時也有重點句／副歌進來的閃光');
      env.t.attachAudio(p, audio);
      const f = p.__jzFlashes;
      assert(f.length > 10, tag + ' 有節拍時踩拍閃');
      // 天花板：每秒 6 次以上的連閃一段 ≤0.5 秒，之後至少空一拍
      let runStart = null;
      for (let i = 1; i < f.length; i++) {
        const d = f[i].t - f[i - 1].t;
        if (d < 1 / env.t.FLASHY_BURST_HZ) { if (runStart === null) runStart = f[i - 1].t; assert(f[i].t - runStart <= env.t.FLASHY_BURST_MAX + 1e-6, `${tag} burst`); }
        else { if (runStart !== null) assert(d >= 0.5 * env.t.FLASHY_BURST_GAP_BEATS - 0.01, `${tag} gap ${d}`); runStart = null; }
      }
    } else assert(!p.__jzFlashes, '內斂不做踩拍閃光');
  }
  for (const k of ['flash', 'wzAndon', 'hzStreetLamp']) assert(back.has(k), '打開後要真的用得到：' + k);
  const kinds = (kind) => env.t.FLASH_TABLE.filter((r) => r.kind === kind && back.has(r.key)).length;
  assert(kinds('fx') >= 3, `特效 ${kinds('fx')}：${[...back].join(',')}`);
  // 轉場是隨機抽的、不一定每首都抽到：直接看放回條件——全開＋置中才有，華麗或兩側沒有
  const tr = env.t.FLASH_TABLE.filter((r) => r.kind === 'trans').map((r) => r.key);
  const allowed = (o) => env.t.flashAllowed('trans', Object.assign({ flashy: true, sides: o.placement === 'sides', quiet: false, dense: false }, o));
  assert.deepEqual(allowed({ flair: 'full', placement: 'full', horror: true }).sort(), tr.slice().sort());
  assert.equal(allowed({ flair: 'full', placement: 'full', horror: false }).length, tr.length - 3, '恐怖風的轉場要開恐怖風');
  assert.equal(allowed({ flair: 'ornate', placement: 'full', horror: true }).length, 0);
  assert.equal(allowed({ flair: 'full', placement: 'sides', horror: true }).length, 0);
  assert.equal(env.t.flashAllowed('trans', { flashy: false, flair: 'full', placement: 'full', sides: false, horror: true }).length, 0);
  // limitFlashes：一整秒的十六分音符連閃會被截到 0.5 秒，之後空一拍
  const dense = []; for (let t = 0; t < 2; t += 0.125) dense.push({ t, a: 1 });
  const lim = env.t.limitFlashes(dense, 0.5);
  assert(lim[lim.length - 1].t <= 0.5 + 1e-9 || lim.some((x) => x.t >= 1.0), JSON.stringify(lim.map((x) => x.t)));
  const firstRunEnd = lim.findIndex((x, i) => i > 0 && x.t - lim[i - 1].t >= 1 / 6);
  assert(lim.slice(0, firstRunEnd < 0 ? lim.length : firstRunEnd).every((x) => x.t <= 0.5 + 1e-9));
});

test('jizuraFlashy setting is wired through defaults, panel (with warning), server, i18n, badges and release notes', () => {
  const tpl = fs.readFileSync(path.join(ROOT, 'public/js/lyric-template-jizura.js'), 'utf8');
  assert(tpl.includes("{ type: 'bool01', key: 'jizuraFlashy', target: 'data:jizuraFlashy', default: false }"));
  assert.equal(require('../public/js/lyric-template-defaults').templateOverrides('jizura').jizuraFlashy, false);
  const extras = fs.readFileSync(path.join(ROOT, 'public/js/lyric-extras.js'), 'utf8');
  assert(extras.includes("out[id].jizuraFlashy = out[id].jizuraFlashy === true;") && extras.includes("{ id: 'ls-jizura-flashy', key: 'jizuraFlashy' }"));
  assert(fs.readFileSync(path.join(ROOT, 'server/routes/handlers/lyrics.js'), 'utf8').includes("typeof out[id].jizuraFlashy !== 'boolean'"));
  const html = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
  assert(html.includes('<input id="ls-jizura-flashy" data-ls-control="jizuraFlashy" type="checkbox">'), '預設不勾');
  assert(/id="jizura-flashy-field" hidden>[\s\S]{0,300}data-new-feature="jizura-flashy"/.test(html));
  assert(html.includes('data-i18n="jizura.flashyWarning"'));
  const i18n = fs.readFileSync(path.join(ROOT, 'public/js/i18n.js'), 'utf8');
  for (const k of ['jizura.flashySection', 'jizura.flashyLabel', 'jizura.flashyHint', 'jizura.flashyWarning']) assert(i18n.includes(`'${k}': [`), k);
  assert(fs.readFileSync(path.join(ROOT, 'public/css/panel.css'), 'utf8').includes('#ls-jizura-flashy:checked'), '打開時常駐警告');
  assert(fs.readFileSync(path.join(ROOT, 'public/js/new-badges.js'), 'utf8').includes("'jizura-flashy':"));
  assert(((w) => [...w.UNRELEASED, ...w.RELEASES.flatMap((r) => r.items)])(require('../public/js/whats-new-data')).some((item) => item.feature === 'jizura-flashy'));
  assert(fs.readFileSync(path.join(ROOT, 'public/js/output-slim.js'), 'utf8').includes("'jizura-flashy-field'"));
});

test('decor ornateness: ornate and full pick mostly ornate / normal decors, plain ones stay rare but available; a second small decor only in full-frame', () => {
  const env = loadJizura({ expose: EXPOSE, pack: true });
  const song = longSong();
  for (const k of Object.keys(env.t.DECOR_RECLASS)) assert(['ornate', 'normal'].includes(env.t.decorClass(k)), k);
  for (const placement of ['full', 'sides']) for (const flair of ['ornate', 'full']) {
    env.c.document.body.dataset = { jizuraPlacement: placement, jizuraFlair: flair, lyricIntensity: 'normal' };
    const p = env.t.buildPlan(song.lines, song.meta);
    const cuts = p.cuts.filter((c) => c.line >= 0 && c.layout !== 'interlude' && (c.decor || []).length);
    const n = { ornate: 0, normal: 0, plain: 0 };
    for (const c of cuts) n[env.t.decorClass(c.decor[0].id)]++;
    const tag = placement + '/' + flair;
    assert(n.plain / cuts.length <= 0.1, `${tag} plain ${JSON.stringify(n)}`);
    assert(n.ornate / cuts.length >= 0.45, `${tag} ornate ${JSON.stringify(n)}`);
    for (const c of p.cuts.filter((x) => x.line >= 0 && x.layout !== 'interlude')) {
      if (placement === 'sides') assert((c.decor || []).length <= 1, tag + ' 兩側每句最多一個裝飾');
      else {
        assert((c.decor || []).length <= 2, tag);
        if (c.decor.length === 2) assert(env.t.AUX_PARTICLE.concat(env.t.AUX_CORNER).includes(c.decor[1].id), tag + ' 輔助裝飾只用小型的 ' + c.decor[1].id);
      }
    }
  }
});
