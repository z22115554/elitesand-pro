'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const EventEmitter = require('node:events');
const { createLiveStage, validPacket } = require('../electron/live-stage');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const noop = () => {};
function section(source, from, to) {
  const start = source.indexOf(from), end = source.indexOf(to, start + from.length);
  assert.ok(start >= 0 && end > start, from);
  return source.slice(start, end);
}

test('the panel hides stage lyrics on every path that changes the server flag, and never guesses after a reload', async () => {
  const wire = [], handlers = {}, ui = new EventTarget();
  let panel;
  const child = Object.assign(new EventEmitter(), { connected: true, pid: 7, send(data, cb) { wire.push(data); cb(); }, kill: noop });
  const desk = createLiveStage({ app: { isPackaged: true }, platform: 'win32', start: () => child, notify: msg => panel(msg) });
  ui.ElitesandShell = { liveStageSupported: true, liveStage: () => Promise.resolve(desk.state()),
    onLiveStageStatus(fn) { panel = fn; return noop; }, sendStageClock: p => desk.forward(p) };
  ui.SocketClient = { on(name, fn) { handlers[name] = fn; } };
  vm.runInNewContext(read('public/js/app-live-stage.js'), { window: ui, document: { readyState: 'loading', hidden: false },
    setInterval: noop, clearInterval: noop, setTimeout: noop, clearTimeout: noop, console });
  const hidden = () => wire.filter(p => p.type === 'lyrics').map(p => p.hidden);

  desk.open();
  child.emit('message', { type: 'ready' });
  assert.deepEqual(hidden(), [], 'an unknown state must not un-hide a stage that is already running');
  handlers['state:sync']({ emergencyHide: true });
  handlers['emergency:hide']();
  handlers['state:sync']({ session: {} });
  assert.deepEqual(hidden(), [true]);
  handlers['emergency:show']();
  handlers['emergency:hide']();
  handlers['state:sync']({ emergencyHide: false }); // A new track clears it this way only.
  assert.deepEqual(hidden(), [true, false, true, false]);

  handlers['emergency:hide']();
  let closing = desk.close(); child.emit('exit', 0); await closing;
  wire.length = 0;
  desk.open();
  child.emit('message', { type: 'ready' });
  assert.deepEqual(hidden(), [true], 'opening the desk while hidden starts hidden');
  closing = desk.close(); child.emit('exit', 0); await closing;

  for (const bad of [{ type: 'lyrics' }, { type: 'lyrics', hidden: 1 }]) assert.equal(validPacket(bad), false);
});

test('the GPU host restores the hidden state before a reloaded page receives its song', () => {
  const gpu = read('live-stage/integrations/host/stage-gpu.cjs');
  const listening = section(gpu, "ipcMain.on('stage-listening'", "ipcMain.on('stage-preview'");
  assert.ok(listening.indexOf('send(lyrics)') > 0 && listening.indexOf('send(lyrics)') < listening.indexOf('send(source)'));

  const ui = new EventTarget(), seen = [];
  let receive;
  ui.StageGpu = { onPlayback(fn) { receive = fn; } };
  ui.addEventListener('stage-lyrics', () => seen.push(ui.StageHost.lyricsHidden));
  vm.runInNewContext(read('live-stage/integrations/host/client.js'),
    { window: ui, location: { reload: noop }, performance, CustomEvent, Event, EventTarget, setInterval: noop });
  assert.equal(ui.StageHost.lyricsHidden, false);
  for (const hidden of [false, true, true, false]) receive({ type: 'lyrics', hidden });
  assert.deepEqual(seen, [true, false]);
});

test('hidden lyrics leave the caption, stage letters and LED title blank while the stage look stays', () => {
  const caption = read('live-stage/engine/caption.js'), wall = read('live-stage/wall.js');
  const look = () => ({ wc: 'auto', wall: 'silk', light: 'show', atmosphere: 'mist' });
  const host = { lyricsHidden: true }, drawn = [];
  const ctx = vm.createContext({
    window: { StageHost: host }, track: { musicOnly: false, phrases: [{ start: 0, end: 5, text: '歌詞' }], meta: { title: '歌名', duration: 9 } },
    sceneIntent: look, W: 1920, H: 1080, sin: Math.sin, cos: Math.cos, clamp: (n, a = 0, b = 1) => Math.max(a, Math.min(b, n)),
    css: () => '', frac: n => n - Math.floor(n), abs: Math.abs, drawn,
  });
  vm.runInContext(section(caption, 'const stageLyricsHidden', 'const i=track.lines') + 'return look}' +
    section(caption, 'function typeset(', ' const style=') + 'drawn.push("caption")}' +
    section(wall, 'function monolith(', ' function rays('), ctx);
  const painter = new Proxy({}, { get: (_, name) => name === 'measureText' ? () => ({ width: 200 }) :
    name === 'fillText' ? text => drawn.push(text) : noop, set: () => true });
  ctx.painter = painter;
  const paint = () => { drawn.length = 0;
    vm.runInContext('typeset(1,{},painter);monolith(painter,{primary:[],secondary:[],clock:0,accent:0})', ctx); return new Set(drawn); };

  assert.deepEqual([...paint()], []);
  const plan = vm.runInContext('planFrame(1,{yaw:0,elev:0,h:3},0,null,null)', ctx);
  assert.equal(plan.active, false);
  assert.equal(plan.line, undefined);
  assert.deepEqual([plan.wall, plan.light, plan.atmosphere], ['silk', 'show', 'mist']);
  host.lyricsHidden = false;
  assert.deepEqual([...paint()], ['caption', '歌名']);
  assert.match(section(wall, '     [t,window.StageHost', '].join'), /lyricsHidden/, 'the cached wall picture must not survive the change');
  assert.match(read('live-stage/engine/perform.js'), /track\.musicOnly\|\|window\.StageHost\?\.lyricsHidden/);
});

test('rare kanji outside the basic plane stay in titles and lyrics, emoji are still dropped', () => {
  const ctx = vm.createContext({ console });
  Object.assign(ctx, { window: ctx, routeGroups: {}, centered: new Set(), byFamily: {}, stillGroup: new Set(), suits: () => false, scheduleRigs: s => s });
  for (const file of ['world', 'sets', 'timing', 'meter', 'moves', 'portraits', 'intake'])
    vm.runInContext(read(`live-stage/engine/${file}.js`), ctx, { filename: file });
  const plan = ctx.LivePV.plan({ meta: { id: 'a', title: '𠮟られて\u{1f3b5}', artist: '𠮷田' },
    beatmap: { duration: 60, bpm: 120, beats: [], energyRate: 10, energy: Array(600).fill(120) },
    lyrics: [{ time: 6000, duration: 4000, text: '𠮟られて泣いた\u{1f622}' }, { time: 16000, duration: 4000, text: '次の行' }] });
  const text = JSON.stringify(plan);
  assert.match(text, /𠮟られて泣いた/);
  assert.ok(text.includes('"title":"𠮟られて"') && text.includes('"artist":"𠮷田"'));
  assert.doesNotMatch(text, /\u{1f3b5}|\u{1f622}/u);

  // Long lines are divided and short key words are picked by position.
  const long = ctx.LivePV.plan({ meta: { title: 'あ𠮟られて' }, beatmap: { duration: 60, bpm: 120, beats: [], energyRate: 10, energy: Array(600).fill(120) },
    lyrics: ['あ𠮟', 'ん' + '𠮟'.repeat(18), '𠮟'.repeat(17) + 'ん'].map((text, i) => ({ time: 5000 + i * 15000, duration: 12000, text })) });
  assert.ok(long.lines.length > 3, 'the fixture really divides a line');
  const lone = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;
  for (const value of [...long.lines.map(l => l.text), ...long.focal, ...long.words]) assert.doesNotMatch(value || '', lone);
});

test('every scene bokeh and prop name in the desk has its five translations', () => {
  const words = read('live-stage/lang-effects.js') + read('live-stage/lang-desk.js');
  for (const name of ['聖誕樹與雪夜露台', '冬宮暖窗與拱架', '階梯燈籠散景', '歌詞已緊急隱藏']) {
    const row = words.match(new RegExp(`"${name}": (\\[.*?\\])`));
    assert.ok(row, name);
    const list = JSON.parse(row[1]);
    assert.equal(list.length, 5);
    assert.ok(list.every(Boolean));
  }
});

test('vocal mixing profiles travel in a backup through both whitelists, device choices do not', () => {
  const lists = ['server/services/backup-archive.js', 'public/js/app-settings-backup.js'].map(file =>
    [...section(read(file), 'CLIENT_PREFS_WHITELIST = ', ']').matchAll(/^\s+'([^']+)'/gm)].map(m => m[1]).sort());
  assert.deepEqual(lists[0], lists[1]);
  assert.ok(lists[0].includes('elitesand.vocal.profiles.1') && lists[0].includes('elitesand.vocal.scenes.1'));
  assert.ok(!lists[0].includes('elitesand.vocal.devices.1'));
});

test('card engine source and the shipped bundle agree on opening a card face down', () => {
  for (const file of ['practice-cards/studio/engine.js', 'public/vendor/practice-cards/card-engine.js']) {
    const body = section(read(file), 'async function openInTheatre(', 'mode = play ?');
    assert.match(body, /initialBack = false \} = \{\}\)/, file);
    assert.match(body, /backSide = !play && !isObsMode && initialBack === true;/, file);
  }
});
