'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '../live-stage', file + '.js'), 'utf8');
const part = (file, first, last) => {
  const text = read(file), start = text.indexOf(first), end = text.indexOf(last, start);
  assert.ok(start >= 0 && end > start, first);
  return text.slice(start, end);
};
const noop = () => {};
const copy = x => JSON.parse(JSON.stringify(x));
const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));

function desk(count, pg) {
  const rigs = Array.from({length: count}, (_, id) => ({id}));
  const bus = {mode: 'manual', pg, pv: 1, transition: 'dip', level: 0};
  const layers = {next: [true], fx: [], me: {mode: 'pip', src: [0, 1, 2, 3]}, auxPV: ''};
  const ctx = {bus, layers, rigs, channels: rigs.map(r => r.id), busRig: new Map(), window: {}, audio: {currentTime: 4},
    dispatch: {}, session: {}, track: {}, rescueBust: {}, talk: false, hasStill: false, dirty: false, plan: [],
    editedIndex: 0, opts: {transition: 'dip'}, baseline: {}, cuesByTime: new Map(), saveScore: noop,
    syncWallControls: noop, takeover: mode => bus.mode = mode, nowSec: () => 1, camLabel: String, confirm: () => true,
    cancelDispatch: noop, rebuildSources: noop, schedule: () => [], syncControls: noop, invalidate: noop,
    baseLayers: () => ({next: [true]}), assignCamera: (_, i) => bus.pv = i, readLayer: noop, resolveShowWall: noop,
    $: id => id === 'memPads' ? null : {value: 'pv', close: noop}, notice: noop, copy, W: 10, H: 10, paper: noop};
  const api = vm.runInNewContext([
    read('bank'), part('score', 'function remapShowCams(', 'const macros='),
    read('fly-desk').replace('return {init,state,', 'return {memory,recall,init,state,'),
    part('desk', 'const wallFocus=', ' function syncWallControls('),
    'function refresh(){', part('desk', 'if(wallFocus.restore&&!bus.run)', 'const special=bus.ftb'), '}',
    '({wallFocus,toggleWallFocus,removeCamera,refresh,fly:FlyDesk})'
  ].join('\n'), ctx);
  return {...ctx, ...api, remove(i) { ctx.editedIndex = i; api.removeCamera(); },
    cut() { [bus.pg, bus.pv] = [bus.pv, bus.pg]; bus.run = null; api.refresh(); }};
}

test('Wall focus survives a deleted return camera, moved rig and removal during either dissolve', () => {
  const d = desk(7, 6);
  d.toggleWallFocus(true); d.cut(); d.remove(6); d.toggleWallFocus(false);
  assert.equal(d.bus.pg, 0); assert.equal(d.bus.pv, 1); d.cut();
  assert.equal(d.busRig.has(0), false);
  const moved = desk(10, 8), original = {name: 'manual'};
  moved.busRig.set(9, original); moved.toggleWallFocus(true); moved.cut(); moved.remove(6);
  assert.equal(moved.wallFocus.ch, 8); assert.equal(moved.wallFocus.prev.pg, 7);
  moved.toggleWallFocus(false); moved.remove(6);
  assert.equal(moved.wallFocus.restore.ch, 7); moved.cut();
  assert.equal(moved.busRig.get(7), original); assert.equal(moved.rigs[moved.bus.pg].id, 8);
  const returning = desk(8, 6);
  returning.toggleWallFocus(true); returning.cut(); returning.toggleWallFocus(false); returning.remove(7);
  assert.equal(returning.bus.pg, 6); assert.equal(returning.wallFocus.restore, null);
  assert.equal(returning.bus.run, null); assert.equal(returning.busRig.size, 0);
  for (const beforeCut of [true, false]) {
    const gone = desk(8, 6);
    gone.toggleWallFocus(true); if (!beforeCut) gone.cut(); gone.remove(7);
    assert.equal(gone.bus.pg, 6); assert.equal(gone.bus.run, null);
    assert.equal(gone.wallFocus.active, false); assert.equal(gone.wallFocus.prev, null);
    assert.ok(gone.rigs[gone.bus.pv]); assert.equal(gone.busRig.size, 0);
  }
});

function slot(cam, mode, src, level = .5) {
  return {cam, rig: {name: 'saved'}, trim: {zoom: 1.25}, aux: 'me', me: {mode, src, level},
    settings: {ledSrc: 8, keySrc: 7, wallSrc: 8, transition: 'mix'},
    fx: Array.from({length: 6}, () => ({value: 0, src: 7}))};
}

test('Memory rejects missing contributing M/E inputs and follows surviving physical cameras without editing saved slots', () => {
  for (const [mode, src, level, allowed] of [
    ['quad', [0, 1, 2, 8], .5, false], ['pip', [0, 8, 2, 3], .5, false],
    ['split', [0, 1, 8, 8], .5, true], ['mix', [0, 8], 0, true],
    ['mix', [8, 1], 1, true], ['mix', [0, 8], .5, false]
  ]) {
    const d = desk(7, 0); d.fly.memory[0] = slot(2, mode, src, level); d.fly.recall(0);
    assert.equal(!!d.fly.state.pending, allowed); assert.equal(d.bus.pv, allowed ? 2 : 1);
  }
  for (const deleted of [6, 7]) {
    const d = desk(9, 0);
    const original = slot(8, 'pip', [0, 7, 6, 2]);
    d.fly.memory[0] = copy(original); d.fly.recall(0); d.remove(deleted);
    if (deleted === 6) {
      const p = d.fly.state.pending;
      assert.equal(p.cam, 7); assert.equal(p.settings.keySrc, 6); assert.equal(p.settings.wallSrc, 7);
      assert.equal(p.fx[1].src, 6); assert.deepEqual(Array.from(p.me.src), [0, 6, 0, 2]);
      d.remove(7);
    }
    assert.equal(d.fly.state.pending, null); assert.equal(d.fly.state.preview, null);
    assert.equal(d.layers.auxPV, ''); assert.equal(d.bus.transition, 'dip');
    assert.deepEqual(d.fly.memory[0], original);
  }
});

test('Pending memory cancels when an active layer or screen feed loses its camera and never writes -1 on remap', () => {
  const cases = [
    s => { s.fx[0] = {value: 1, src: 0}; s.settings.keySrc = 6; },
    s => { s.fx[1] = {value: 1, src: 6}; },
    s => { s.settings.led = true; s.settings.ledSrc = 6; },
    s => { s.settings.wall = 'feed'; s.settings.wallSrc = 6; }
  ];
  for (const setup of cases) {
    const d = desk(8, 0);
    const s = slot(2, 'pip', [0, 1, 2, 3]);
    s.aux = ''; s.settings.keySrc = 2; s.settings.ledSrc = 2; s.settings.wallSrc = 2;
    s.fx = Array.from({length: 6}, () => ({value: 0, src: 2}));
    setup(s);
    d.fly.memory[0] = copy(s); d.fly.recall(0);
    assert.ok(d.fly.state.pending);
    d.remove(6);
    assert.equal(d.fly.state.pending, null);
    assert.equal(d.bus.transition, 'dip');
  }
  const d = desk(8, 0);
  const s = slot(2, 'pip', [0, 1, 2, 3]);
  s.aux = ''; s.settings.keySrc = 6; s.settings.ledSrc = 6; s.settings.wallSrc = 6;
  s.fx = Array.from({length: 6}, () => ({value: 0, src: 6}));
  d.fly.memory[0] = copy(s); d.fly.recall(0);
  d.remove(6);
  const p = d.fly.state.pending;
  assert.ok(p);
  assert.equal(p.settings.keySrc, 0); assert.equal(p.settings.ledSrc, 0); assert.equal(p.settings.wallSrc, 0);
  assert.ok(p.fx.every(l => l.src === 0));
  d.fly.finish(true);
  assert.equal(d.opts.keySrc, 0); assert.equal(d.opts.ledSrc, 0); assert.equal(d.opts.wallSrc, 0);
  assert.ok(d.layers.fx.every(l => l.src === 0));
});

test('A full sync refreshes converted lyrics and a failed beatmap blocks desk playback but permits pause and retry', async () => {
  const win = new EventTarget(), socket = {}, packets = [], requests = [], jobs = new Map();
  let receive, timer = 0, convert = false, fail = false, playing = false;
  const song = {id: 'fixture', title: 'title', duration: 12, parsedLyrics: [{time: 1, text: 'line'}]};
  const shared = win.AppShared = {state: {currentOffsetMs: 0}, isPlaying: () => playing,
    requestPlayback: on => { requests.push(on); playing = on; },
    lyricS2T: {enabled: () => convert, ensure: noop, convert: text => text + ' converted'}};
  win.VKState = {getCurrentTrack: () => song};
  win.ElitesandShell = {liveStageSupported: true, liveStage: noop, sendStageClock: p => packets.push(p),
    onLiveStageStatus: fn => { receive = fn; return noop; }};
  vm.runInNewContext(read('../public/js/app-live-stage'), {window: win, document: {readyState: 'loading'}, AppShared: shared,
    SocketClient: {on: (name, fn) => socket[name] = fn}, AbortController,
    PinAuth: {fetchWithPin: async () => ({ok: !fail, json: async () => ({ok: true, energy: [1], energyRate: 1, beats: []})})},
    setTimeout: fn => { jobs.set(++timer, fn); return timer; }, clearTimeout: id => jobs.delete(id),
    setInterval: noop, clearInterval: noop});
  async function flush() {
    for (const [id, job] of jobs) { jobs.delete(id); job(); }
    await new Promise(resolve => setImmediate(resolve));
  }
  const latest = () => packets.filter(p => p.type === 'track').at(-1).source;
  const act = action => { receive({type: 'transport', action, request: 1}); return packets.at(-1).ok; };
  receive({phase: 'waiting'}); await flush(); assert.equal(latest().lyrics[0].text, 'line');
  convert = true;
  socket['state:sync']({lyricSettings: {convertTraditional: convert}, emergencyHide: true}); await flush();
  assert.equal(latest().lyrics[0].text, 'line converted'); assert.equal(latest().meta.title, 'title converted');
  assert.ok(packets.some(p => p.type === 'lyrics' && p.hidden));
  socket['state:sync']({lyricSettings: {convertTraditional: convert}}); assert.equal(jobs.size, 0);
  fail = true; win.dispatchEvent(new Event('track:loaded')); await flush();
  assert.equal(act('play'), false); assert.deepEqual(requests, []);
  playing = true; assert.equal(act('pause'), true);
  fail = false; convert = false; socket['lyric-settings:update']({convertTraditional: false}); await flush();
  assert.equal(latest().lyrics[0].text, 'line'); assert.equal(act('play'), true);
  assert.deepEqual(requests, [false, true]);
});

function engine() {
  const ctx = vm.createContext({});
  for (const name of ['world','sets','meter','timing','moves','optics','rig','portraits','intake'])
    vm.runInContext(read('engine/' + name), ctx);
  return ctx;
}

test('Rows with no remaining lyrics and degenerate pulses still yield finite music-only timelines', () => {
  const ctx = engine(), data = {duration: 12, energyRate: 10, energy: Array(120).fill(80)};
  for (const [bpm, beats] of [[Infinity, []], [1e100, []], [120,[1,1]], [120,[1,NaN,2]], [120,[0,.01,.02]]]) {
    const plan = ctx.LivePV.plan({beatmap: {...data, bpm, beats}, lyrics: [
      {time: 0, text: '\u{1f3a4}'}, {time: 2000, text: '\u{1f3a4}\ufe0f\u200d\u{1f3a4}'}, {time: 14000, text: 'late'}]});
    assert.equal(plan.musicOnly, true); assert.equal(plan.source.lyrics.length, 0);
    assert.ok(plan.cues.length && plan.cues.every(c => Number.isFinite(c[0]) && c[2] === ''));
    assert.ok(plan.source.beatmap.beats.every((t, i, a) => Number.isFinite(t) && (!i || t > a[i-1])));
    assert.ok(Number.isFinite(plan.beat) && plan.beat > .05);
  }
  const raw = ctx.timing({meta: {title: 'fixture'}, lyrics: [{ms: 1000, d: 1000, w: [], text: 'line'}],
    audio: {...data, bpm: Infinity, beats: [Infinity, Infinity]}, options: {rate: 1}});
  assert.equal(raw.zero, 0); assert.equal(raw.beat, 60/110);
  ctx.sparse = {...data, bpm: 1, duration: 60, beats: [0,60]};
  const sparse = vm.runInContext('LivePV.plan({beatmap:sparse})', ctx, {timeout: 2000});
  assert.ok(sparse.cues.length && sparse.cues.every(c => Number.isFinite(c[0])));
});

test('Standalone and OBS renderer boot into the normal standby plan without an injected demo input', async () => {
  const boot = part('desk', '(async()=>{', ' initPulseSource();') + 'return songSource;})()';
  const ctx = engine();
  Object.assign(ctx, {window: {}, on: noop, print: noop, $: () => ({}), restoreConfig: noop, loadSignature: noop,
    canonicalStagePlace: noop, track: null, songSource: null, program60: false, loadLocal: async () => ({source: 'local'})});
  vm.runInContext(read('integrations/host/client'), ctx);
  for (const flags of ['', 'obs=1&demo=1&render=1']) {
    ctx.params = new URLSearchParams(flags);
    const plan = ctx.LivePV.plan(await vm.runInContext(boot, ctx));
    assert.equal(plan.musicOnly, true); assert.equal(plan.meta.id, 'standby');
  }
  let warmups = 0;
  ctx.window.StageStinger = {prepareVenues: () => warmups++};
  ctx.params = new URLSearchParams('open=1');
  assert.equal(await vm.runInContext(boot, ctx), 'local');
  assert.equal(warmups, 1);
  ctx.quickTweaks = {lessFx: true};
  await vm.runInContext(boot, ctx);
  assert.equal(warmups, 1, 'reduced effects skip the venue shader warmup');
  ctx.params = new URLSearchParams('host=1');
  await assert.rejects(vm.runInContext(boot, ctx), /請從聲嶼控台啟動/);
});

test('Coincident keys keep a finite pose, adjacent slopes and graph marker', () => {
  const points = [];
  const pen = {canvas: {width: 480, height: 200}, beginPath: noop, stroke: noop, clearRect: noop,
    lineTo: noop, moveTo: noop, fillText: noop, fill: noop, arc: (x, y) => points.push(x, y)};
  const ctx = {clamp, mix: (a,b,t) => a + (b-a)*t, limitAxis: v => v, bounds: [[0,10]],
    at: 500, tau: Math.PI*2, print: noop, press: noop, document: {}, $: () => ({dataset: {},
      classList: {toggle: noop}, getContext: () => pen})};
  vm.runInNewContext(read('curves') + '\n' + part('director', 'function baseMotion(', 'function phase('), ctx);
  const keys = [0,0,500,500].map((at,i) => ({at, v:[i]}));
  for (const curve of ['linear','smooth','coast']) {
    const rig = {curve, keys, seconds: 1};
    assert.equal(ctx.baseMotion(rig, 2, 500)[0], 3);
    assert.ok(Number.isFinite(ctx.baseMotion(rig, 1, 250)[0]));
    ctx.plotMotion(rig, .5);
  }
  assert.equal(ctx.retimeKeys(keys,2,500,x=>x)[0], 3);
  assert.ok(points.length && points.every(Number.isFinite));
});

test('Timeline patches update only effective anchors, honour locks and redraw once without seeking', () => {
  const effects = [], undo = [], rigs = Array.from({length: 8}, (_,id) => ({id}));
  const cuesByTime = new Map([[0, {cam: 0}], [2, {show: {hall: 'on'}}], [6, {locked: true}]]);
  const plan = [0,6,12,18].map((start,i) => ({start, end: start+6, id: i, rig: rigs[i],
    section: 'verse', arc: {}, feel: {}, cueEdit: cuesByTime.get(start||2), length: 0, transition: 'mix'}));
  const ctx = {LiveStageDefaults: require('../live-stage/schema/live-stage-defaults'), plan, rigs, cuesByTime,
    channels: rigs.map(r => r.id), copy, clamp, track: {world:{}}, opts: {seconds: .7}, snapshot: x => x,
    pairClear: () => true, signature: null, spatialLetters: new Set(), window: {}, busRig: new Map(), bus: {},
    panel: {open:true}, timelineMonitor: () => {}, undo, redo: [], anchor: '', index: 0, cues: [], showSeed: 0,
    audio: {currentTime: 1}, selectedShot: 1, $: () => ({open:true}), render: () => effects.push('timeline'),
    saveScore: () => effects.push('save'), paintCues: () => effects.push('marks'), listCues: () => effects.push('list'),
    chooseCue: (i,jump) => effects.push([i,jump]), invalidate: () => effects.push('frame'),
    buildSplit1x3Rigs: () => [1,2,3], emptyCutawayRig: () => ({emptyStage: true}),
    storyCameras: () => plan.map(s => ({...s, cueEdit: ctx.editFor(s.start,s.end), key:false, emptyStage:false, split1x3:false}))};
  vm.runInNewContext([read('rules'), part('score','function editFor(', 'const macros='),
    part('timeline',' function capture(){',' function history('),
    part('director','function schedule()', 'function programRig(')].join('\n'), ctx);
  const patch = (id, fields) => ({scope: 'cue', targetId: 'cue-00' + id, fields});
  const result = ctx.applyTimelinePatch({operations: [
    patch(1, {cam:3, transition:'dip', transitionSec:.6, lighting:'blue', key:{enabled:true, src:7, opacity:50}}),
    patch(1, {lyricType:'echo', atmosphere:'mist'}), patch(2, {cam:3}), patch(3, {split1x3:true}), patch(4, {emptyStage:true})]});
  assert.equal(result.reason, 'partial_fallback'); assert.deepEqual(Array.from(result.rejectedTargets), ['cue-002:locked']);
  assert.deepEqual(cuesByTime.get(0), {cam:0}); assert.deepEqual(cuesByTime.get(6), {locked:true});
  assert.deepEqual(copy(cuesByTime.get(2)), {show:{hall:'on'}, cam:3, transition:'dip', seconds:.6, light:'blue',
    key:'on', keySrc:7, split1x3:false, opacity:50, typeStyle:'echo', atmosphere:'mist'});
  assert.deepEqual(effects, ['save','marks','list',[1,false],'timeline','frame']); assert.equal(undo.length,1);
  const after = ctx.schedule();
  assert.equal(after[0].src,7); assert.equal(after[2].split1x3,true); assert.equal(after[3].emptyStage,true);
  effects.length = 0;
  ctx.applyTimelinePatch({operations: [patch(2, {cam:0})]});
  assert.equal(effects.length,0); assert.equal(undo.length,1);
  ctx.channels.pop(); ctx.remapShowCams(6);
  assert.equal(cuesByTime.get(2).keySrc,6);
});
