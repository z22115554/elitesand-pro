'use strict';
// 段落推估（public/js/lyric-sections.js）與文字PV 的接法：從歌詞推估主歌／副歌的強弱。
// 評估集是自編歌詞（tests/fixtures/lyric-sections-corpus.js），不是真實歌曲。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { performance } = require('node:perf_hooks');
const S = require('../public/js/lyric-sections.js');
const { corpus, song } = require('./fixtures/lyric-sections-corpus.js');
const { loadJizura, fakeLayer, ROOT } = require('./helpers/jizura-vm');

const PROFILE = { intro: 'quiet', verse: 'quiet', outro: 'quiet', inst: 'quiet', pre_chorus: 'build', bridge: 'build', chorus: 'loud', post_chorus: 'loud' };
const strip = (lines) => lines.map((l) => ({ time: l.time, text: l.text }));

function score(set) {
  let n = 0, exact = 0, nonChorus = 0, falseLoud = 0;
  for (const s of set) {
    const r = S.infer(strip(s.lines));
    s.lines.forEach((l, i) => {
      n++;
      if (r.labels[i] === l.label) exact++;
      if (l.label !== 'chorus' && l.label !== 'post_chorus') { nonChorus++; if (PROFILE[r.labels[i]] === 'loud') falseLoud++; }
    });
  }
  return { exact: exact / n, falseLoud: falseLoud / nonChorus };
}

test('合成評估集：常見流行歌結構的段落 label 與「誤當副歌」比例', () => {
  const all = corpus();
  const easy = all.filter((s) => !s.expectNull && !s.hard);
  const hard = all.filter((s) => s.hard);
  const e = score(easy), h = score(hard);
  assert(e.exact >= 0.9, '常見結構逐句 label 正確率 ' + e.exact);
  assert(e.falseLoud <= 0.05, '常見結構誤當副歌 ' + e.falseLoud);
  assert(h.exact >= 0.65, '較難的結構 ' + h.exact);
  assert(h.falseLoud <= 0.1, '較難的結構誤當副歌 ' + h.falseLoud);
  for (const s of easy) assert(S.infer(strip(s.lines)).sections, '有結構的歌要推得出來: ' + s.name);
});

test('退化情形一律回 null（照舊整首一段）：沒重複、一句、純間奏、la la la、整首同一段 hook、太短、偶然重複兩句、沒有時間', () => {
  for (const s of corpus().filter((x) => x.expectNull)) {
    const r = S.infer(strip(s.lines));
    assert.equal(r.sections, null, s.name + ' → ' + r.reason);
    assert.equal(S.forPlan(strip(s.lines)), null);
    assert(r.confidence < S.MIN_CONFIDENCE);
  }
  for (const bad of [null, undefined, [], [null], [{ time: 'x', text: 5 }], [{}]]) assert.equal(S.forPlan(bad), null);
});

test('輸出形狀跟段落分析一樣：秒、首尾相接、label 都是轉接層認得的；純函式', () => {
  for (const s of corpus().filter((x) => !x.expectNull)) {
    const lines = strip(s.lines);
    const r = S.infer(lines);
    assert.deepEqual(S.infer(lines), r, '同樣輸入同樣輸出');
    assert.deepEqual(lines, strip(s.lines), '不改輸入');
    const secs = r.sections;
    if (!secs && s.hard) continue; // 較難的歌可以推不出來（照舊）
    assert(secs.length >= 2);
    assert.equal(secs[0].start, 0);
    for (let i = 0; i < secs.length; i++) {
      assert(S.LABELS.includes(secs[i].label), secs[i].label);
      assert(secs[i].end > secs[i].start);
      if (i) assert.equal(secs[i].start, secs[i - 1].end, '首尾相接');
    }
    // 每句落在自己 label 的段落裡（用轉接層的探針：句首後 min(1.5 秒, 到下一句的一半)）
    lines.forEach((l, i) => {
      const next = lines[i + 1] ? lines[i + 1].time : l.time + 3000;
      const probe = (l.time + Math.min(1500, Math.max(0, next - l.time) / 2)) / 1000;
      const sec = secs.find((x) => probe >= x.start && probe < x.end) || secs[secs.length - 1];
      assert.equal(sec.label, r.labels[i], s.name + ' 第 ' + i + ' 句');
    });
  }
});

test('正規化：全形／大小寫／標點／括號和聲不影響；la la la 是填詞', () => {
  assert.equal(S.normKey('Ｈｅｌｌｏ， World!'), S.normKey('hello world'));
  assert.equal(S.normKey('還在等你（喔）'), S.normKey('還在等你'));
  assert.equal(S.normKey('「夢」の中'), '夢の中');
  assert(S.isFiller(S.normKey('la la la la')) && S.isFiller(S.normKey('啦啦啦')) && S.isFiller(''));
  assert(!S.isFiller(S.normKey('yeah yeah tonight')) && !S.isFiller(S.normKey('夜空')));
});

test('速度：100 句的歌（暖機後）遠低於 5ms', () => {
  const s = song('perf', 'zh', [['V1', 'verse', 10], ['P', 'pre_chorus', 3], ['C', 'chorus', 8], ['V2', 'verse', 10], ['P', 'pre_chorus', 3], ['C', 'chorus', 8],
    ['V3', 'verse', 12], ['P', 'pre_chorus', 3], ['C', 'chorus', 8], ['B', 'bridge', 6], ['C', 'chorus', 8], ['C', 'chorus', 8], ['O', 'outro', 13]]);
  const lines = strip(s.lines);
  assert.equal(lines.length, 100);
  S.infer(lines);
  const times = [];
  for (let i = 0; i < 7; i++) { const t = performance.now(); S.infer(lines); times.push(performance.now() - t); }
  times.sort((a, b) => a - b);
  assert(times[3] < 5, '中位數 ' + times[3].toFixed(2) + 'ms');
});

// ─── 文字PV 轉接層 ───
function env(opts = {}) {
  const e = loadJizura({ expose: ['buildPlan'], globals: opts.noSections ? {} : { window: { LyricSections: S } }, ...opts.load });
  e.c.document.body.dataset = Object.assign({}, opts.dataset);
  return e;
}
const REPEATING = strip(corpus().find((s) => s.name === 'zh V-C-V-C-B-C').lines);
const FLAT = strip(corpus().find((s) => s.name === 'no repeats at all').lines);
const sig = (p) => JSON.stringify(p.cuts.map((c) => [c.text, c.layout, c.enter, c.exit, c.hold, +c.start.toFixed(3), (c.decor || []).map((d) => d.id)]));

test('文字PV：主歌安靜、副歌高潮；直接給段落（測速工具用）時照給的、推估不介入', () => {
  const p = env().t.buildPlan(REPEATING, { id: 'rep', title: 'T' });
  const prof = p.__jzLines.lineProfile;
  assert(prof.includes('quiet') && prof.includes('loud'), prof.join(','));
  const labels = S.infer(REPEATING).labels;
  prof.forEach((x, i) => assert.equal(x, PROFILE[labels[i]], '第 ' + i + ' 句'));
  // 以前（沒有推估）：整首 build
  const before = env({ noSections: true }).t.buildPlan(REPEATING, { id: 'rep', title: 'T' });
  assert(before.__jzLines.lineProfile.every((x) => x === 'build'));
  assert.notEqual(sig(p), sig(before), '主歌與副歌的版面／動作改變了');
  // 直接給段落：跟沒載入推估時逐 cut 相同
  const real = [{ start: 0, end: 30, label: 'verse' }, { start: 30, end: 60, label: 'chorus' }, { start: 60, end: 999, label: 'bridge' }];
  const a = env().t.buildPlan(REPEATING, { id: 'rep', title: 'T', sections: real });
  const b = env({ noSections: true }).t.buildPlan(REPEATING, { id: 'rep', title: 'T', sections: real });
  assert.equal(sig(a), sig(b));
  assert.deepEqual(a.__jzLines.lineProfile, b.__jzLines.lineProfile);
});

test('文字PV：推估信心不夠的歌（沒重複）跟以前逐 cut 相同', () => {
  const a = env().t.buildPlan(FLAT, { id: 'flat', title: 'T' });
  const b = env({ noSections: true }).t.buildPlan(FLAT, { id: 'flat', title: 'T' });
  assert.equal(sig(a), sig(b));
  assert(a.__jzLines.lineProfile.every((x) => x === 'build'));
});

test('前景頁與後景頁推出同一組段落：每句強度、段落編號、cut 都一樣（推估只看文字與時間，不看音量）', () => {
  const ds = { jizuraPlacement: 'sides', jizuraFlair: 'ornate', jizuraBackLayer: '1' };
  const front = env({ dataset: ds });
  front.setLayer(fakeLayer('front'));
  const back = env({ dataset: ds });
  back.setLayer(fakeLayer('back'));
  const meta = { id: 'agree', title: 'T' };
  const pf = front.t.buildPlan(REPEATING, meta);
  const pb = back.t.buildPlan(REPEATING, meta);
  assert.deepEqual(pf.__jzLines.lineProfile, pb.__jzLines.lineProfile);
  assert.deepEqual(pf.__jzLines.lineSection, pb.__jzLines.lineSection);
  assert.equal(sig(pf), sig(pb));
  assert(pf.__jzLines.lineProfile.includes('loud'));
  const src = fs.readFileSync(path.join(ROOT, 'public/js/lyric-sections.js'), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  assert.doesNotMatch(src, /energy|beat|Math\.random|Date\.|performance|window|document/, '推估不讀音量、時間、亂數或頁面狀態');
});

test('display.html 在轉接層之前載入 lyric-sections.js', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public/display.html'), 'utf8');
  const at = (src) => html.indexOf(`<script src="${src}"></script>`);
  assert(at('/js/lyric-sections.js') > 0);
  assert(at('/js/lyric-sections.js') < at('/js/lyric-template-jizura.js'));
});

// ─── 「換一組演出」：每首的變化號 ───
test('換一組演出：變化號 0／沒有＝跟以前逐 cut 相同；1、2 各是不同的一組；同一個號碼前後景一樣', () => {
  const meta = (salt) => (salt === undefined ? { id: 'salt-song', title: 'T' } : { id: 'salt-song', title: 'T', jizuraSalt: salt });
  for (const lines of [REPEATING, FLAT]) {
    const base = sig(env({ noSections: true }).t.buildPlan(lines, meta()));
    assert.equal(sig(env({ noSections: true }).t.buildPlan(lines, meta(0))), base, '0＝原本那一組');
    for (const bad of [-1, 1.5, '2', null, NaN]) assert.equal(sig(env({ noSections: true }).t.buildPlan(lines, meta(bad))), base, '不合法的號碼當 0: ' + bad);
    const one = sig(env().t.buildPlan(lines, meta(1)));
    const two = sig(env().t.buildPlan(lines, meta(2)));
    assert.notEqual(one, sig(env().t.buildPlan(lines, meta(0))));
    assert.notEqual(one, two);
    assert.equal(sig(env().t.buildPlan(lines, meta(1))), one, '同一個號碼同一組');
    const ds = { jizuraPlacement: 'sides', jizuraBackLayer: '1' };
    const f = env({ dataset: ds }); f.setLayer(fakeLayer('front'));
    const b = env({ dataset: ds }); b.setLayer(fakeLayer('back'));
    assert.equal(sig(f.t.buildPlan(lines, meta(3))), sig(b.t.buildPlan(lines, meta(3))));
  }
  // 段落不受變化號影響（只換 seed）
  assert.deepEqual(env().t.buildPlan(REPEATING, meta(5)).__jzLines.lineProfile, env().t.buildPlan(REPEATING, meta(0)).__jzLines.lineProfile);
});

test('換一組演出：號碼變了會重新規劃（plan key 帶號碼），不用重載頁面', () => {
  const e = loadJizura({ expose: ['currentPlanKey'], globals: { window: { LyricSections: S } } });
  e.c.document.body.dataset = {};
  const k0 = e.t.currentPlanKey(REPEATING, { id: 'a' });
  assert.equal(e.t.currentPlanKey(REPEATING, { id: 'a', jizuraSalt: 0 }), k0);
  assert.notEqual(e.t.currentPlanKey(REPEATING, { id: 'a', jizuraSalt: 2 }), k0);
  const display = fs.readFileSync(path.join(ROOT, 'public/js/display.js'), 'utf8');
  assert.match(display, /jizuraSalt: Number\.isInteger\(track\.jizuraSalt\) && track\.jizuraSalt > 0 \? track\.jizuraSalt : 0/, 'track meta 帶號碼');
  assert.match(display, /SocketClient\.on\('track-jizura-salt:update'[\s\S]{0,400}syncTrackMetaDataset\(currentTrackData\)/, '收到更新就換一份新的 track meta');
});

test('換一組演出：伺服器每首記一個號碼（1–999），回寫播放清單、寫進 state、廣播給所有頁面；OBS／唯讀端不能改', () => {
  const { createAppState, JIZURA_SALT_MAX } = require('../server/state/app-state');
  const registerPlaybackHandlers = require('../server/routes/handlers/playback');
  const appState = createAppState({ emit() {} });
  assert(appState.trackJizuraSalt instanceof Map);
  appState.playState.playlist = [{ id: 'song-a', title: 'A', duration: 100 }, { id: 'song-b', title: 'B', duration: 100 }];
  appState.playState.currentTrack = { id: 'song-a', title: 'A' };
  const events = new Map();
  const broadcast = [];
  let persisted = 0;
  const io = { emit(event, data) { broadcast.push({ event, data }); }, to() { return { emit() {} }; } };
  registerPlaybackHandlers(io, { on(event, handler) { events.set(event, handler); }, id: 'fixture', clientType: 'controller' }, {
    ...appState, persistState() { persisted++; }, emitSetlist() {}, recordSessionSong() {}, broadcastState() {}, getEffectiveLyrics() { return null; },
  });
  const set = (data) => { let r = null; events.get('track-jizura-salt:set')(data, (x) => { r = x; }); return r; };
  assert.equal(set({ trackId: 'song-a', salt: 3 }).salt, 3);
  assert.equal(appState.playState.playlist[0].jizuraSalt, 3, '鐵則 17：清單裡的同一首要回寫');
  assert.equal(appState.playState.currentTrack.jizuraSalt, 3);
  assert(broadcast.some((e) => e.event === 'track-jizura-salt:update' && e.data.trackId === 'song-a' && e.data.salt === 3), '前景、後景、預覽都要收到');
  assert(persisted >= 1);
  const summary = appState.getPublicPlaylist(() => true);
  assert.equal(summary.find((x) => x.id === 'song-a').jizuraSalt, 3);
  assert.equal(summary.find((x) => x.id === 'song-b').jizuraSalt, undefined, '沒換過的歌不帶欄位');
  for (const bad of [0.5, -1, JIZURA_SALT_MAX + 1, '3', {}, undefined]) assert.equal(set({ trackId: 'song-a', salt: bad }).ok, false, String(bad));
  assert.equal(set({ salt: 2 }).ok, false);
  assert.equal(appState.trackJizuraSalt.get('song-a'), 3, '不合法的值不改');
  assert.equal(set({ trackId: 'song-a', salt: null }).salt, 0);
  assert.equal(appState.trackJizuraSalt.has('song-a'), false, 'null＝回到原本那一組');
  assert.equal(appState.playState.playlist[0].jizuraSalt, 0);
  const source = fs.readFileSync(path.join(ROOT, 'server/state/app-state.js'), 'utf8');
  assert(source.includes('trackJizuraSalt: Object.fromEntries(trackJizuraSalt)') && source.includes('saved.trackJizuraSalt'), '重開後要讀回');
  const handlers = fs.readFileSync(path.join(ROOT, 'server/routes/handlers/playback.js'), 'utf8');
  assert.match(handlers, /track\.jizuraSalt = trackJizuraSalt\.get\(trackId\) \|\| 0;/, '播歌時帶這首的號碼');
  assert.match(handlers, /jizuraSalt: track\.jizuraSalt,/);
  assert(handlers.includes(`const JIZURA_SALT_MAX = ${JIZURA_SALT_MAX};`), '兩邊的上限要一樣');
  const socketHandler = fs.readFileSync(path.join(ROOT, 'server/routes/socket-handler.js'), 'utf8');
  const readOnly = socketHandler.slice(socketHandler.indexOf('const READ_ONLY_EVENTS'), socketHandler.indexOf(']);', socketHandler.indexOf('const READ_ONLY_EVENTS')));
  assert(!readOnly.includes('track-jizura-salt:set'), 'OBS／唯讀端不可改');
});

test('換一組演出：面板選項列（文字PV 才顯示、六種語言、按鈕跟既有選項同一套樣式、不用原生確認框）', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
  assert.match(html, /<div class="field" id="jizura-variation-field" hidden>/);
  assert.match(html, /id="jizura-variation-next" class="btn btn-sm" type="button" data-i18n="jizura.variationNext"/);
  assert.match(html, /id="jizura-variation-reset" class="btn btn-sm btn-ghost" type="button" data-i18n="jizura.variationReset" hidden/);
  const field = html.slice(html.indexOf('id="jizura-variation-field"'), html.indexOf('<!-- 文字PV 閃爍類效果'));
  assert.doesNotMatch(field, /style="/, '不用行內樣式');
  assert(html.indexOf('/js/jizura-variation.js') > html.indexOf('/js/quick-templates.js'));
  const I18n = require('../public/js/i18n.js');
  for (const key of ['jizura.variationLabel', 'jizura.variationOriginal', 'jizura.variationNth', 'jizura.variationNoTrack', 'jizura.variationNext', 'jizura.variationNextTitle', 'jizura.variationReset', 'jizura.variationHint']) {
    const values = I18n.LOCALES.map((lang) => I18n.catalogs[lang][key]);
    assert.equal(values.length, 6);
    values.forEach((v, i) => assert(typeof v === 'string' && v.trim() && !/[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/u.test(v), key + ' ' + I18n.LOCALES[i]));
    if (key !== 'jizura.variationLabel') assert.equal(new Set(values).size >= 4, true, key + ' 要真的翻譯');
  }
  const src = fs.readFileSync(path.join(ROOT, 'public/js/i18n.js'), 'utf8');
  assert.match(src, /'jizura\.variationNth': \['這首歌：第 \{n\} 組', 'This song: set \{n\}', '[^']+\{n\}[^']*', '[^']+\{n\}[^']*', '这首歌：第 \{n\} 组', 'Esta canción: variante \{n\}'\]/);
  const panel = fs.readFileSync(path.join(ROOT, 'public/js/jizura-variation.js'), 'utf8');
  assert.doesNotMatch(panel, /confirm\(|alert\(/);
  assert.match(panel, /'track-jizura-salt:set', \{ trackId: id, salt: value \}/);
  const extras = fs.readFileSync(path.join(ROOT, 'public/js/lyric-extras.js'), 'utf8');
  assert.match(extras, /jizuraVariationField\.hidden = settings\.template !== 'jizura'/);
  assert(fs.readFileSync(path.join(ROOT, 'public/js/output-slim.js'), 'utf8').includes("'jizura-variation-field'"));
});

test('換一組演出：無曲不能改上一首，舊回覆仍屬於原曲，換到新曲照常可用', () => {
  const handlers = {}, controls = {}, requests = [];
  for (const name of ['field', 'current', 'next', 'reset']) {
    controls['jizura-variation-' + name] = { addEventListener(type, fn) { this[type] = fn; } };
  }
  const a = { id: 'a', jizuraSalt: 17 }, b = { id: 'b', jizuraSalt: 8 };
  let live = a;
  const next = controls['jizura-variation-next'], reset = controls['jizura-variation-reset'];
  const window = {
    VKState: { getCurrentTrack: () => live },
    AppShared: { state: { playlist: [a, b] } },
    addEventListener(type, fn) { handlers[type] = fn; },
  };
  const SocketClient = {
    on(type, fn) { handlers[type] = fn; },
    sendWithCallback(type, data, ack) {
      assert.equal(type, 'track-jizura-salt:set');
      requests.push({ ...data, ack });
    },
  };
  require('node:vm').runInNewContext(fs.readFileSync(path.join(ROOT, 'public/js/jizura-variation.js'), 'utf8'), {
    document: { getElementById: (id) => controls[id] }, window, SocketClient,
  });
  const load = (track) => handlers['track:loaded']({ detail: { track } });
  load(a);
  next.click();
  live = null;
  handlers['track:unloaded']();
  assert.equal(controls['jizura-variation-current'].textContent, 'jizura.variationNoTrack');
  assert.equal(reset.hidden, true);
  live = b;
  load(b);
  requests[0].ack({ ok: true, trackId: 'a', salt: 18 });
  handlers['track:unloaded'](); // 延遲的通知不可解除新歌的控制
  assert.equal(a.jizuraSalt, 18);
  assert.equal(b.jizuraSalt, 8);
  assert.equal(next.disabled, false);
  next.click();
  requests[1].ack({ ok: true, trackId: 'b', salt: 9 });
  live = null;
  reset.click(); // 畫面還沒更新也不能送
  window.AppShared.state.playlist = [];
  handlers['playlist:update']?.([]);
  handlers['state:sync']?.({ playlist: [], currentTrack: null });
  assert.equal(next.disabled, true);
  assert.equal(reset.hidden, true);
  assert.deepEqual(requests.map(r => [r.trackId, r.salt]), [['a', 18], ['b', 9]]);
});
