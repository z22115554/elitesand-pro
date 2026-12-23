'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { registerPracticeCards, mountPracticeCardRoutes, attachShows } = require('../server/routes/practice-cards');
const { ROOM, EVENT } = require('../server/services/practice-overlay');
const { CONTROL_ROOM } = require('../server/utils/socket-broadcast');

test('panel sends a stable result ID and compact score only for scorable full mic takes', async () => {
  const fs = require('node:fs');
  const vm = require('node:vm');
  const sent = [];
  const SocketClient = {
    on() {}, connected: () => true,
    sendWithCallback(event, data, ack) {
      if (event === 'practice-card:summary') {
        return ack({ ok: true, data: { settings: { enabled: true, mode: 'queue' }, profiles: [], pending: 0 } });
      }
      sent.push({ event, data });
      ack({ ok: true, data: { card: { id: 'test' }, reused: sent.length > 1 } });
    },
  };
  const window = { addEventListener() {}, I18n: { t: key => key } };
  const document = { getElementById: () => ({ addEventListener() {}, replaceChildren() {} }) };
  const file = require.resolve('../public/js/app-practice-cards');
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), { SocketClient, window, document, Option: class {} });
  await new Promise(resolve => setImmediate(resolve));
  const context = { trackId: 'song-a', song: 'A' };
  const take = {
    at: 12345, source: 'mic', scope: { type: 'full' }, score: 68.5,
    observedSeconds: 55, voicedSeconds: 25, pitchTrace: [{}], lineFeedback: [{}],
  };
  for (const patch of [{ at: NaN }, { at: 0 }, { score: null }, { source: 'demo' }, { scope: { type: 'partial' } },
    { scope: { type: 'range' } }, { voicedSeconds: 0.1 }, { observedSeconds: 1 }]) {
    await window.PracticeCards.issue({ ...take, ...patch }, context);
  }
  assert.equal(sent.length, 0);
  await window.PracticeCards.issue(take, context);
  await window.PracticeCards.issue(take, context);
  assert.deepEqual(sent.map(x => x.data.eventId), ['song-a:12345', 'song-a:12345']);
  assert.equal(sent[0].event, 'practice-card:issue');
  assert.equal(sent[0].data.result.score, take.score);
  assert.equal('pitchTrace' in sent[0].data.result, false);
  assert.equal('lineFeedback' in sent[0].data.result, false);
});

test('recap projection distinguishes emergency hide only when it is the remaining blocker',async()=>{
  const ctx={playState:{emergencyHide:true},playerMode:{isActive:()=>false}}, delivered=[];
  let account='fixture',lang=0,actions;
  const io={to:()=>({emit(){}})};
  const source={timeout:()=>({emit(){}}),emit:(event,data)=>delivered.push([event,data.type])};
  const shows=attachShows(io,ctx,{owner:()=>account},()=>({summary:()=>({settings:{}})}),ops=>{actions=ops;return {tick(){},host(){}};});
  const id=shows.cacheReport({from:1,to:2,claimed:0,grades:{},songs:[]});
  const panel=Object.assign(new EventEmitter(),{id:'test',clientType:'controller'});
  registerPracticeCards(io,panel,()=>({}),shows);
  const fs=require('node:fs'),vm=require('node:vm');
  const read=p=>fs.readFileSync(require.resolve(p),'utf8');
  const key='practice.cards.report.emergencyHidden';
  const row=read('../public/js/i18n').split('\n').find(l=>l.includes("'"+key+"':"));
  const labels=row?JSON.parse(row.slice(row.indexOf('['),row.lastIndexOf(']')+1)):[];
  const window={addEventListener(){},I18n:{t:k=>k===key?labels[lang]:k}};
  const SocketClient={on(){},connected:()=>false,sendWithCallback:(event,data,ack)=>panel.emit(event,data,ack)};
  const document={getElementById:id=>id==='pc-enabled'?{addEventListener(){}}:null};
  vm.runInNewContext(read('../public/js/app-practice-cards'),{SocketClient,document,window});
  const project=(ref=id)=>window.PracticeCards.rpc('project-report',{id:ref});
  await assert.rejects(project('not-a-report'),/請重新產生戰報/);
  await assert.rejects(project(),/請先連接 OBS/);
  shows.connect(source);account='other';await assert.rejects(project(),/請重新產生戰報/);account='fixture';
  for(const patch of [{rendererRecoveryPending:true},{isPlaying:true},{currentTrack:{},currentTrackStarted:true}]) {
    Object.assign(ctx.playState,patch);await assert.rejects(project(),/請在演唱與秀卡結束/);
    for(const k of Object.keys(patch))delete ctx.playState[k];
  }
  ctx.playerMode.isActive=()=>true;await assert.rejects(project(),/請在演唱與秀卡結束/);ctx.playerMode.isActive=()=>false;
  actions.present({session:'sample',card:{},settings:{},duration:50},()=>{});
  await assert.rejects(project(),/請在演唱與秀卡結束/);actions.stop('sample');
  await assert.rejects(project(),e=>e.message.includes('緊急隱藏'));
  assert.equal(labels.length,5);assert.equal(new Set(labels).size,5);
  for(lang=0;lang<5;lang++)await assert.rejects(project(),e=>e.message===labels[lang]);
  assert.deepEqual(delivered,[]);assert.equal(ctx.playState.emergencyHide,true);
  ctx.playState.emergencyHide=false;assert.deepEqual(delivered,[]);
  assert.equal(await project(),true);
  assert.deepEqual(delivered,[[EVENT,'card-report']]);
});

function fixture(withShows = false) {
  const out = [];
  const io = { to: room => ({ emit: (event, data) => out.push({ room, event, data }) }) };
  const settings = { obs: true, depth: 100, holdSeconds: 9 };
  const card = { id: 'real', spec: { score: 97 }, opened: false };
  let issued = false;
  const store = {
    get: id => id === card.id ? card : null,
    open: id => id === card.id ? card : null,
    summary: () => ({ settings }),
    update: patch => Object.assign(settings, patch),
    issue: () => {
      const reused = issued;
      issued = true;
      return { card, reused };
    },
  };
  const shows = withShows && attachShows(io, { playState: {} }, {}, () => store, () => ({ tick() {}, host() {} }));
  function connect(id, clientType = 'controller', readOnly = false) {
    const socket = Object.assign(new EventEmitter(), { id, clientType, readOnly });
    registerPracticeCards(io, socket, () => store, shows || undefined);
    return socket;
  }
  return { connect, card, out, shows };
}
function rpc(socket, action, payload = {}) {
  let reply;
  socket.emit('practice-card:' + action, payload, response => { reply = response; });
  return reply;
}
const relay = (socket, fields) => socket.emit('practice-card:relay', { session: 'first', ...fields });

test('only writable panel sockets control local cards and OBS', () => {
  const { connect } = fixture();
  for (const type of ['practice-overlay', 'display', 'remote', 'setlist', 'controller']) {
    const socket = connect(type, type, type === 'controller');
    assert.deepEqual(socket.eventNames(), []);
  }
});

test('newly issued pack stays sealed and duplicate receipt is silent', () => {
  const { connect, out, card } = fixture();
  const socket = connect('panel');
  assert.deepEqual(rpc(socket, 'issue'), { ok: true, data: { card: { id: card.id }, reused: false } });
  assert.equal(rpc(socket, 'issue').data.reused, true);
  assert.deepEqual(out, [{ room: CONTROL_ROOM, event: 'practice-card:changed', data: { action: 'issue' } }]);
  assert.deepEqual(rpc(socket, 'prepare', { id: card.id }).data, card);
});

test('presentation and opening never broadcast the other local pool portraits', () => {
  const { connect, card, out } = fixture();
  card.artPool = { entries: [{ portrait: { assetId: 'private' } }] };
  card.portrait = { assetId: 'visible' };
  const socket = connect('panel');
  for (const action of ['prepare', 'open']) {
    const { data } = rpc(socket, action, { id: card.id });
    assert.equal(data.portrait.assetId, 'visible');
    assert.equal('artPool' in data, false);
  }
  relay(socket, { kind: 'start', id: card.id });
  assert.doesNotMatch(JSON.stringify(out), /private|artPool/);
  assert.equal(out.at(-1).data.message.card.portrait.assetId, 'visible');
  assert.equal(card.artPool.entries[0].portrait.assetId, 'private');
});

test('OBS resolves official card and follows only the current presentation owner', () => {
  const { connect, out, card } = fixture();
  const one = connect('one'), two = connect('two');
  relay(one, { kind: 'start', id: 'unknown' });
  relay(one, { kind: 'start', id: card.id, card: { spec: { score: 100 } }, depth: 500, auto: true });
  assert.deepEqual(out, [{ room: ROOM, event: EVENT, data: {
    type: 'card-show', message: { kind: 'start', session: 'first', card, depth: 150, auto: true, holdSeconds: 9, t: 0 },
  } }]);
  relay(one, { kind: 'move', session: 'stale' });
  relay(two, { kind: 'stop' });
  relay(one, { kind: 'unsupported' });
  relay(one, { kind: 'move', p: 0.32, grip: 0.4, t: 82, velocity: 0.25, bend: 0.1, x: NaN, junk: true });
  assert.equal(out.length, 2);
  assert.deepEqual(out[1].data.message, { kind: 'move', session: 'first', p: 0.32, grip: 0.4, t: 82, velocity: 0.25, bend: 0.1 });
  relay(two, { kind: 'start', id: card.id, session: 'second' });
  one.emit('disconnect');
  two.emit('disconnect');
  assert.deepEqual(out.slice(2).map(e => [e.data.message.kind, e.data.message.session]),
    [['stop', 'first'], ['start', 'second'], ['stop', 'second']]);
});

test('only labelled samples are previewed, never minted, and disabling OBS terminates relay', () => {
  const { connect, out } = fixture();
  const socket = connect('panel');
  const spec = { score: 99, stats: [99, 98, 100] };
  relay(socket, { kind: 'start', card: { spec } });
  assert.equal(out.length, 0);
  const start = { kind: 'start', card: { spec: { ...spec, sample: true }, portrait: { assetId: '../avatar.png' } } };
  relay(socket, start);
  assert.deepEqual(out[0].data.message.card, { spec: start.card.spec, portrait: null });
  rpc(socket, 'update', { obs: false });
  relay(socket, start);
  assert.deepEqual(out.filter(e => e.room === ROOM).map(e => e.data.message.kind), ['start', 'stop']);
  assert.equal(rpc(socket, 'issue').data.reused, false);
});

test('layout tests use a connected overlay without enabling automatic relay or projecting a saved card', () => {
  const { connect, shows, out } = fixture(true);
  const panel = connect('panel'), overlay = {};
  const spec = { sample:true, score:99, stats:[98,99,100] };
  const testPreview = () => rpc(panel, 'layout-test', { session:'first', id:'real', spec }).data;
  const messages = () => out.filter(e => e.room === ROOM).map(e => e.data.message);
  rpc(panel, 'update', { obs:false });
  assert.equal(testPreview(), 'offline');
  shows.connect(overlay);
  assert.equal(rpc(panel, 'layout-test', {session:'first',spec:{...spec,sample:false}}).data, 'invalid');
  assert.equal(messages().length, 0);
  assert.equal(testPreview(), 'sent');
  assert.deepEqual(messages()[0].card, {spec, portrait:null});
  assert.equal(testPreview(), 'busy');
  rpc(panel, 'update', { obsX:22 });
  assert.equal(messages().at(-1).kind, 'layout');
  relay(panel, { kind:'stop' });
  assert.equal(messages().at(-1).kind, 'stop');
  assert.equal(rpc(panel,'summary').data.settings.obs, false);
  relay(panel, {kind:'start',id:'real'});
  assert.equal(messages().length, 3);
  rpc(panel, 'update', { obs:true });
  assert.equal(testPreview(), 'sent');
  shows.disconnect(overlay);
  assert.equal(messages().at(-1).kind, 'stop');
  assert.equal(rpc(panel,'summary').data.settings.obs, true);
  assert.equal(testPreview(), 'offline');
});

test('portrait upload and management require PIN, OBS image uses the existing source guard', () => {
  const requirePin = require('../server/middleware/require-pin');
  const { requireSourceAccess } = require('../server/middleware/require-source-access');
  const guards = {};
  mountPracticeCardRoutes({
    post(path, guard) { guards['POST ' + path] = guard; },
    get(path, guard) { guards['GET ' + path] = guard; },
  });
  assert.deepEqual(guards, {
    'POST /api/practice-cards/vault/:action': requirePin,
    'POST /api/practice-cards/portrait': requirePin,
    'POST /api/practice-cards/drop/:action': requirePin,
    'GET /api/practice-cards/portrait/:assetId': requirePin,
    'GET /practice-cards/portrait/:assetId': requireSourceAccess,
  });
});

test('OBS layout updates broadcast live and inspect mode relays with play=false', () => {
  const { connect, out, card } = fixture();
  const socket = connect('panel');
  rpc(socket, 'update', { obsX: 28, obsY: -5, obsScale: 80 });
  relay(socket, { kind: 'start', id: card.id, play: false });
  assert.equal(out[out.length - 1].data.message.play, false);
  assert.deepEqual(out[out.length - 1].data.message.layout, { x: 28, y: -5, scale: 80 });
  rpc(socket, 'update', { obsX: -24, obsY: 4, obsScale: 75 });
  const lastObs = out.filter(e => e.room === ROOM).at(-1).data.message;
  assert.deepEqual(lastObs, { kind: 'layout', session: 'first', layout: { x: -24, y: 4, scale: 75 } });
});
