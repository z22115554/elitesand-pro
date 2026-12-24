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

test('publisher prepare keeps the local crop snapshot; only the displayed crop goes to OBS', () => {
  const { connect, card, out } = fixture();
  card.spec.seriesId = 'S02-001';
  const fields = { assetId: 'frozen', name: 'summer', signature: 'S', zoom: 1.5, x: 29, y: 0 };
  card.portrait = { ...fields, overrides: { 'S02-002': { zoom: 2.1, x: -60, y: 7 } } };
  const socket = connect('panel');
  assert.deepEqual(rpc(socket, 'prepare', { id: card.id }).data.portrait, card.portrait);
  relay(socket, { kind: 'start', id: card.id });
  assert.deepEqual(out.at(-1).data.message.card.portrait, fields);
  assert.equal(card.portrait.overrides['S02-002'].x, -60);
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

test('emergency hide stops host OBS relay at the server, without changing local cards or replaying on show', () => {
  const registerPlaybackHandlers = require('../server/routes/handlers/playback');
  const { createDeckCommands } = require('../server/routes/deck-commands');
  for (const useDeck of [false, true]) {
    const room = [], busy = [];
    const io = { emit() {}, to: name => ({emit: (event, value) => {
      if (name === ROOM && event === EVENT) room.push(value.message);
    }}) };
    const ctx = {playState: {}, broadcastState() {}};
    const settings = {obs: true};
    const store = () => ({summary: () => ({settings}), get: id => ({id, spec:{score:90}}),
      update: patch => Object.assign(settings, patch)});
    const shows = attachShows(io, ctx, {}, store, () => ({tick(){}, host:(id, v) => busy.push([id, v])}));
    shows.connect({}); // This host has an OBS source capable of receiving its start.
    const panel = Object.assign(new EventEmitter(), {id:'host', clientType:'controller'});
    registerPracticeCards(io, panel, store, shows);
    registerPlaybackHandlers(io, panel, ctx);
    const deck = createDeckCommands(io, ctx);
    const setHide = on => useDeck ? deck(on ? 'hide' : 'hide-toggle') : panel.emit(on ? 'emergency:hide' : 'emergency:show');
    const send = (kind, session) => relay(panel, {kind, session, id:'same-card'});
    send('start','first');
    setHide(true);
    send('flip','first'); send('start','blocked'); send('finish','blocked');
    rpc(panel, 'update', { obsX: 3 });
    assert.deepEqual(room.map(m=>[m.kind,m.session]), [['start','first'],['stop','first']]);
    assert.deepEqual(busy, [['obs:host',true],['obs:host',false]]);
    assert.equal(rpc(panel,'prepare',{id:'same-card'}).data.id, 'same-card');
    assert.equal(settings.obs,true);
    setHide(false);
    send('flip','first'); send('tilt','blocked');
    assert.equal(room.length,2,'show is not a replay');
    send('start','fresh'); send('flip','fresh'); send('stop','fresh');
    assert.deepEqual(room.slice(2).map(m=>[m.kind,m.session]), [['start','fresh'],['flip','fresh'],['stop','fresh']]);
  }
});

// Drive the shipped OBS page and its actual iframe controller. Only DOM/RAF,
// the WebGL engine and sound output are replaced; no browser or audio device required.
// Inert card engine/IPC. Drive the real main media listeners and desktop theatre owner together.
async function nativePackPage(hold = 'portrait', holdManual = false) {
  const fs = require('node:fs'), vm = require('node:vm');
  const read = path => fs.readFileSync(require.resolve(path), 'utf8');
  const gate = () => { let release; const done = new Promise(r=>{release=r;}); return {done,release}; };
  const seen = gate(), resume = gate(), manualSeen = gate(), manualResume = gate();
  const wait = async (phase,id) => {
    if (id==='earned' && hold===phase) { seen.release(); await resume.done; }
    if (id==='clicked' && holdManual && phase==='portrait') { manualSeen.release(); await manualResume.done; }
  };
  const opened=[],busy=[],issues=[],notices=[],root={hidden:true};
  const engine={init:async()=>{},unmountPreview(){},unmountTheatre(){},mountTheatre(){},
    async unpackCard(c){await wait('portrait',c.id);return {official:c.id};},
    async openInTheatre(c,o){opened.push([c.official,o.play,o.relayObs]);}};
  const nodes={'pc-enabled':{type:'checkbox',addEventListener(){}},'pc-theatre':root};
  const document={getElementById:id=>nodes[id]||null};
  const window={PracticeCardEngine:engine,AppShared:{showToast:s=>notices.push(s)},I18n:{t:k=>k},addEventListener(){}};
  const SocketClient={on(){},connected:()=>true,send(e,x){if(e==='practice-card:host-busy')busy.push(x);},
    sendWithCallback(e,d,ack){
      const ok=data=>ack({ok:true,data});
      if(e==='practice-card:summary')return ok({settings:{enabled:true,mode:'auto',obs:true},profiles:[],pending:0});
      if(e==='practice-card:issue'){issues.push(d.eventId);wait('issue','earned').then(()=>ok({card:{id:'earned'},reused:false}));return;}
      if(e==='practice-card:prepare'){wait('prepare',d.id).then(()=>ok({id:d.id}));return;}
      throw Error(e);
    }};
  vm.runInNewContext(read('../public/js/app-practice-cards'),{window,document,SocketClient,setTimeout,clearTimeout,Option:class{}});
  await new Promise(resolve=>setImmediate(resolve));
  const api=window.PracticeCards,events=new EventEmitter(),src='https://fixture.invalid/audio/b.wav';
  const media={addEventListener:(n,fn)=>events.on(n,fn),paused:false,muted:false,ended:false,error:null,readyState:4,src,currentSrc:src};
  const ctx={audioPlayer:media,window,stLoadToken:2,loadedTrackEntryId:'b',stActive:()=>false,
    currentLoadedTrack:()=>ctx.loadedTrackEntryId==='b'?{id:'b'}:null,handlePlaybackEnded(){}};
  const player=read('../public/js/app-playback'),from=player.indexOf("  audioPlayer.addEventListener('ended', handlePlaybackEnded);");
  const to=player.indexOf('  // Phase 5: ',from);
  assert.ok(from>=0 && to>from); vm.runInNewContext(player.slice(from,to),ctx);
  const issue=()=>api.issue({source:'mic',scope:{type:'full'},score:91,at:1,observedSeconds:20,voicedSeconds:19},{trackId:'a',song:'A'});
  return {api,ctx,events,media,opened,busy,issues,notices,root,seen,resume,manualSeen,manualResume,issue};
}

test('confirmed native main playback retires a previous song’s pending earned pack, not the award',async()=>{
  for(const phase of ['issue','prepare','portrait']){
    const h=await nativePackPage(phase),pending=h.issue();await h.seen.done;
    h.events.emit('play');h.events.emit('playing');h.resume.release();await pending;
    assert.deepEqual(h.issues,['a:1']);assert.deepEqual(h.opened,[]);assert.equal(h.root.hidden,true);
    assert.deepEqual(h.busy,phase==='issue'?[]:[true,false]);
  }
});

test('a stale media/load or unconfirmed native play never retires the pending pack',async()=>{
  for(const condition of ['no-play','no-playing','paused','muted','soundtouch','old-token','other-entry','other-source','ended','error','empty']){
    const h=await nativePackPage(),pending=h.issue();await h.seen.done;
    if(condition!=='no-play')h.events.emit('play');
    if(condition==='paused')h.media.paused=true;
    if(condition==='muted')h.media.muted=true;
    if(condition==='soundtouch')h.ctx.stActive=()=>true;
    if(condition==='old-token')h.ctx.stLoadToken++;
    if(condition==='other-entry')h.ctx.loadedTrackEntryId='c';
    if(condition==='other-source')h.media.currentSrc+='-old';
    if(condition==='ended')h.media.ended=true;
    if(condition==='error')h.media.error={code:3};
    if(condition==='empty')h.media.readyState=0;
    if(condition!=='no-playing')h.events.emit('playing');
    h.resume.release();await pending;assert.deepEqual(h.opened,[['earned',true,true]],condition);
  }
});

test('buffer recovery, manual opens and already mounted cards keep their existing owner',async()=>{
  const h=await nativePackPage();h.events.emit('play');h.events.emit('playing');
  const pending=h.issue();await h.seen.done;h.events.emit('playing');h.resume.release();await pending;
  assert.deepEqual(h.opened,[['earned',true,true]]);
  h.events.emit('play');h.events.emit('playing');assert.equal(h.root.hidden,false);
  const m=await nativePackPage('portrait',true),old=m.issue();await m.seen.done;
  const manual=m.api.show({page:'play',id:'clicked'});await m.manualSeen.done;
  m.events.emit('play');m.events.emit('playing');m.resume.release();await old;
  m.manualResume.release();await manual;assert.deepEqual(m.opened,[['clicked',true,true]]);
  m.events.emit('playing');assert.equal(m.root.hidden,false);
});

function cardSourcePage() {
  const fs = require('node:fs'), vm = require('node:vm');
  const read = p => fs.readFileSync(require.resolve(p), 'utf8');
  const overlay = read('../public/js/practice-overlay.js'), studio = read('../public/vendor/practice-cards/obs.js');
  const events = new EventEmitter(), frames = [], active = new Set(), timers = new Map();
  let nextTimer = 0, reports = 0, reportVisible = false, sourceClock = 0;
  const root = {classList:{add(){},remove(){}},querySelector:()=>null};
  const window = {PracticeCardReport:{clear(){reportVisible=false;},present(){reports++;reportVisible=true;}}};
  const timer = (fn, ms) => {timers.set(++nextTimer, {fn,ms,at:sourceClock+ms}); return nextTimer;};
  function newFrame() {
    const calls = [], raf = new Map(), init = Promise.withResolvers();
    let n = 0, tick = 0, load;
    const el = () => ({dataset:{},style:{},append(){},replaceChildren(){},animate(){}});
    const child = {PracticeCardEngine:{
      mountTheatre(){}, init:()=>init.promise, flip:()=>calls.push('flip'),
      async receiveObs(msg,_asset,visible){ if(msg.kind==='start') load=()=>visible(msg.session); }
    }, SFX:{enable(){},enter:()=>calls.push('enter'),flip:()=>calls.push('sound'),stop:()=>calls.push('stop')}};
    const frame = {contentWindow:child, style:{}, calls, animate(){}, removeAttribute(){}, remove(){active.delete(frame);},
      ready: async () => { init.resolve(); await init.promise; }, loaded: () => load?.(),
      step: p => { tick = p; const queue = [...raf.values()]; raf.clear(); for (const cb of queue) cb(p); }};
    frames.push(frame);
    vm.runInNewContext(studio,{window:child,parent:window,document:{getElementById:el,createElement:el},
      requestAnimationFrame:fn=>{raf.set(++n,fn);return n;},cancelAnimationFrame:id=>raf.delete(id),
      performance:{now:()=>tick}, console});
    return frame;
  }
  vm.runInNewContext(overlay,{window,document:{getElementById:()=>root,createElement:newFrame,body:{append:f=>active.add(f)}},
    SocketClient:{init(){},on:(e,fn)=>events.on(e,fn)},PracticeEngine:{createPracticeEngine:()=>({receive(){}})},
    performance:{now:()=>sourceClock},setTimeout:timer,clearTimeout:id=>timers.delete(id)});
  const send = (m,ack) => events.emit('practice:overlay',{type:'card-show',message:m},ack);
  const start = (session, sound=true, mode='standard', song='A') => ({kind:'start',session,t:0,holdSeconds:1,
    card:{spec:{grade:'UR',song,score:90}}, audience:{sound,mode,duration:1000,displayName:'fixture'}});
  return {events, frames, active, send, start, reports:()=>reports, reportVisible:()=>reportVisible,
    advance(ms) {
      sourceClock += ms;
      for (const [id,t] of timers) if (t.at <= sourceClock) {timers.delete(id);t.fn();}
    },
    flushFades:()=>{for(const [id,t] of timers)if(t.ms===130){timers.delete(id);t.fn();}}};
}

test('each real OBS card start makes a fresh iframe; repeated card art still flips and cues on a later show', async () => {
  for (const secondSource of [false,true]) {
    const source = cardSourcePage();
    for (const [i,sound,mode,song] of [[1,true,'standard','A'],[2,true,'grand','A'],
      [3,false,'standard','B'],[4,true,'light','B']]) {
      const p = secondSource && i===2 ? cardSourcePage() : source;
      const session = 's'+i;
      let ack = 0;
      p.send(p.start(session,sound,mode,song),ok=>{if(ok)ack++;});
      const frame = p.frames.at(-1);
      await frame.ready(); frame.loaded(); assert.equal(ack,1);
      p.send({kind:'present',session}); p.send({kind:'present',session});
      frame.step(500);frame.step(800);frame.step(1001);
      const flips = mode==='light'?0:2;
      assert.equal(frame.calls.filter(x=>x==='enter').length, Number(sound));
      assert.equal(frame.calls.filter(x=>x==='flip').length, flips);
      assert.equal(frame.calls.filter(x=>x==='sound').length, sound?flips:0);
      p.send({kind:'stop',session}); p.flushFades(); assert.equal(p.active.size,0);
    }
  }
});

test('the OBS practice source clears visible, loading and fading cards immediately on hide, dropping late callbacks', async () => {
  for (const phase of ['before-load','before-present','visible','fading']) {
    const p = cardSourcePage(), session = 'old'; let ack = 0;
    p.send(p.start(session),ok=>{if(ok)ack++;});
    const frame=p.frames[0]; await frame.ready();
    if(phase!=='before-load')frame.loaded();
    if(['visible','fading'].includes(phase))p.send({kind:'present',session});
    if(phase==='fading')p.send({kind:'stop',session});
    p.events.emit('emergency:hide');
    assert.equal(p.active.size,0,phase);
    const seen=ack; frame.loaded(); p.send({kind:'present',session});
    frame.step(600);
    assert.equal(ack,seen);
    assert.equal(frame.calls.filter(x=>x==='sound').length,0);
    p.send(p.start('hidden')); p.events.emit('practice:overlay',{type:'card-report',report:{}});
    assert.equal(p.frames.length,1); assert.equal(p.reports(),0);
    if (phase==='before-load') p.events.emit('state:sync',{emergencyHide:false}); // song load clears the flag
    else p.events.emit('emergency:show');
    p.send({kind:'present',session});
    assert.equal(p.active.size,0);
    p.send(p.start('fresh')); const next=p.frames.at(-1); await next.ready(); next.loaded();
    p.send({kind:'present',session:'fresh'}); next.step(500);
    assert.equal(next.calls.filter(x=>x==='sound').length,1);
  }
});

test('starting the already-loaded live song clears a projected card report without any practice clock', () => {
  const p = cardSourcePage();
  const source = {emit:(key,packet)=>p.events.emit(key,packet)};
  const track = {id:'fixture-track',title:'Fixture'};
  const playState = {isPlaying:false,currentTrack:track,currentTrackStarted:false};
  const sync = () => source.emit('state:sync',{currentTrack:playState.currentTrack,isPlaying:playState.isPlaying});
  const ctx = {playState,playerMode:{isActive:()=>false},recordSessionSong(){},emitSetlist(){},persistState(){},broadcastState:sync};
  const shows = attachShows(source,ctx,{owner:()=>'fixture'},()=>({}),()=>({tick(){}}));
  shows.connect(source);
  const id = shows.cacheReport({from:1,to:2,claimed:0,grades:{},songs:[]});
  const control = new EventEmitter();
  require('../server/routes/handlers/playback')(source,control,ctx);
  sync(); assert.equal(p.reportVisible(),false);
  assert.equal(shows.projectReport(id),true); assert.equal(p.reportVisible(),true);
  for (const packet of [{currentTrack:track,isPlaying:false,bgmSettings:{enabled:true}},
    {currentTrack:track,isPlaying:'true'}, {currentTrack:null,isPlaying:true}]) {
    p.events.emit('state:sync',packet); assert.equal(p.reportVisible(),true);
  }
  p.events.emit('practice:overlay',{type:'frame',clock:{playing:false}});
  assert.equal(p.reportVisible(),true);
  control.emit('play:toggle',true);
  assert.equal(playState.currentTrackStarted,true); assert.equal(p.reportVisible(),false);
  assert.throws(()=>shows.projectReport(id),/演唱與秀卡結束/);
  sync(); control.emit('play:toggle',false); assert.equal(p.reportVisible(),false);
  // A fresh gap still allows explicit projection. Reconnect doesn't replay a report.
  playState.currentTrackStarted=false;
  assert.equal(shows.projectReport(id),true);
  p.events.emit('connection-change',false); assert.equal(p.reportVisible(),false);
  p.events.emit('connection-change',true); sync(); assert.equal(p.reportVisible(),false);
  assert.equal(p.reports(),2);
});

test('a main playing snapshot alone does not stop an operator card display', async () => {
  const p = cardSourcePage();
  p.send({...p.start('operator'),play:false,audience:undefined});
  const frame = p.frames[0]; await frame.ready(); frame.loaded();
  assert.equal(frame.style.visibility,'visible');
  for (let i=0;i<2;i++) p.events.emit('state:sync',{isPlaying:true,currentTrack:{id:'fixture-track'}});
  assert.equal(p.active.size,1); assert.equal(frame.style.visibility,'visible');
  p.send({kind:'stop',session:'operator'}); assert.equal(p.active.size,0);
});

for (const file of ['practice-cards/studio/engine.js','public/vendor/practice-cards/card-engine.js']) {
  test('reopening a busy theatre renders the second card: '+file, async () => {
    const src = require('node:fs').readFileSync(require('node:path').resolve(__dirname,'..',file),'utf8');
    await verifyTheatre(src, file.startsWith('public/'), assert);
  });
}

function theatreFixture(source) {
  // The pack's browser build is an IIFE. Exercise the same lifecycle functions
  // from both shipped code and authoring source, with no GPU, image, audio or OBS.
  function fn(name) {
    const match = source.match(new RegExp('^( *)(?:async )?function ' + name + '\\(', 'm'));
    if (!match) throw Error(name);
    const end = source.indexOf('\n' + match[1] + '}\n', match.index);
    if (end < 0) throw Error(name);
    return source.slice(match.index, end + match[1].length + 2);
  }
  const code = [fn('unmountTheatre'),fn('openInTheatre'),fn('finishTheatre')].join('\n');
  const pending = new Map(), builds = [], placed = [], disposed = [], revealed = [];
  const model = record => {
    builds.push(record.id);
    return new Promise((ok,fail) => pending.set(record.id, rejected => rejected
      ? fail(Error(record.id)) : ok({ record, dispose: () => disposed.push(record.id) })));
  };
  const api = Function('model','placed','revealed', `
    let locked=false,theatreJob=0,hostMode='idle',current=null,mode='gallery',activeRefs={},theatreCallbacks=null;
    let isObsMode=false,remote=null,renderPouch,unbindTheatreSpin,unbindSeam,unbindWindowResize,env,spark;
    let backSide=false,dirty=false,drawTime,automatic,releaseSent,lastMove,lastTilt,lastPose;
    const noop=()=>{}, resetInspectZoom=noop,stopRelay=noop,cancelSpin=noop,resizeTheatre=noop,emitRelay=noop,
      SFX={stop:noop,enter:noop,enable:noop},sound=false,tear={reset:noop},pouch=()=>({refresh:noop}),
      openingStep=noop,fitModel=noop,announce=noop,$=()=>null,init=async()=>{},
      artData=()=>({title:'',grade:'',score:'',serial:''}),performance={now:()=>0};
    const place=card=>{current=card;placed.push(card.record.id);};
    ` + code + `
    return {
      mount(){unmountTheatre();activeRefs={stage:{},mount:{}};theatreCallbacks={onReveal:r=>revealed.push(r.id)};},
      close:unmountTheatre,
      open:(id,play=false,initialBack=false)=>openInTheatre({id,spec:{}},{play,initialBack}),
      reveal:()=>finishTheatre(true), front:()=>!backSide,
    };
  `)(model, placed, revealed);
  return { ...api, builds, placed, disposed, revealed, finish:(id,reject=false)=>pending.get(id)(reject) };
}

async function verifyTheatre(source, shipped, assert) {
  const drain = async () => { for(let i=0;i<5;i++) await Promise.resolve(); };
  for(const late of [false,true]) for(const staleError of [false,true]) {
    const t = theatreFixture(source);
    t.mount(); const a = t.open('A'); await drain();
    t.close(); t.mount(); const b = t.open('B',true); await drain();
    assert.deepEqual(t.builds,['A','B']);
    if (!late) { t.finish('A',staleError); await a; }
    // An old completion must not unlock the still-loading B.
    await t.open('duplicate'); assert.deepEqual(t.builds,['A','B']);
    t.finish('B'); await b; t.reveal();
    if (late) { t.finish('A',staleError); await a; }
    assert.deepEqual(t.placed,['B']); assert.deepEqual(t.revealed,['B']);
    assert.deepEqual(t.disposed, staleError ? [] : ['A']);
    t.close(); assert.equal(t.disposed.at(-1),'B');
  }
  const t = theatreFixture(source);
  t.mount(); const a=t.open('cancelled',true); await drain(); t.close();
  t.finish('cancelled'); await a; assert.deepEqual(t.placed,[]); assert.deepEqual(t.revealed,[]);
  t.mount(); const bad=t.open('broken'); await drain(); t.finish('broken',true);
  await assert.rejects(bad,/broken/);
  t.close(); t.mount(); const b=t.open('back',false,true); await drain(); t.finish('back'); await b;
  assert.deepEqual(t.placed,['back']); if(shipped) assert.equal(t.front(),false);
  assert.deepEqual(t.revealed,[]); t.close();
  // Closing during init, before model() is called, cannot steal the next mount.
  t.mount(); const old=t.open('old-init'); t.close(); t.mount(); const newer=t.open('new-init');
  await drain(); t.finish('new-init'); await Promise.all([old,newer]);
  assert.deepEqual(t.builds,['cancelled','broken','back','new-init']);
}

// A manually inspected card has already finished opening. Its local theatre is
// allowed to stay open, but the source's existing two-minute safety expiry
// must not leave that independently owned OBS lock pinning a paid queue.

test('an expired manual OBS inspection releases its matching audience hold', async t => {
  const {createCardShows} = require('../server/services/practice-card-shows');
  const {Server} = require('socket.io');
  const {io:connect} = require(require('node:path').join(require('node:path').dirname(require.resolve('socket.io')), '../client-dist/socket.io.js'));
  const http = require('node:http').createServer();
  const io = new Server(http,{serveClient:false,pingInterval:600000,pingTimeout:600000});
  const peers = [], source = cardSourcePage(), secondSource = cardSourcePage(), messages = [];
  const ctx = {playState:{}};
  const settings = {obs:true,depth:100,holdSeconds:9};
  const store = () => ({summary:()=>({settings}),get:id=>({id,spec:{score:90}}),showCard:x=>x,
    update:patch=>Object.assign(settings,patch)});
  let clock=1000, redeems=0, settlements=[];
  const shows=attachShows(io,ctx,{
    owner:()=> 'twitch:42',
    redeem:async()=>{redeems++;return {spec:{mintId:String(redeems).padStart(32,'a'),source:'audience',sample:false,grade:'UR',song:'Fixture'}};}
  },store,deps=>createCardShows({...deps,initial:{enabled:true,confirm:false,trigger:'both',personalSeconds:0,globalSeconds:0},
    now:()=>clock,schedule:()=>null,cancel(){}}));
  io.on('connection',s=>{
    s.clientType=s.handshake.auth.role;
    if(s.clientType==='practice-overlay'){s.join(ROOM);shows.connect(s);s.on('disconnect',()=>shows.disconnect(s));}
    else registerPracticeCards(io,s,store,shows);
  });
  const until = async (fn,label)=> {
    for(let i=0;i<2000;i++){if(fn())return;await require('node:timers/promises').setImmediate();}
    assert.fail(label);
  };
  const peer=async(role,init)=>{
    const c=connect('http://127.0.0.1:'+http.address().port,{auth:{role},forceNew:true,autoConnect:false,reconnection:false,transports:['websocket']});
    peers.push(c);init?.(c); const connected=require('node:events').once(c,'connect');c.connect();await connected;return c;
  };
  try {
    await new Promise(r=>http.listen(0,'127.0.0.1',r));
    const panel=await peer('controller'), other=await peer('controller');
    await peer('practice-overlay',c=>c.on(EVENT,(m,ack)=>{messages.push(m.message);source.events.emit(EVENT,m,ack);}));
    t.mock.timers.enable({apis:['setTimeout']});
    const send = async (session,kind,extra={},owner=panel) => {
      const count=messages.filter(x=>x.session===session&&x.kind===kind).length;
      owner.emit('practice-card:relay',{session,kind,...extra});
      await owner.emitWithAck('practice-card:show-state',{});
      await until(()=>messages.filter(x=>x.session===session&&x.kind===kind).length>count,kind+' did not reach source');
    };
    const advance = ms => { clock+=ms;source.advance(ms);secondSource.advance(ms);t.mock.timers.tick(ms);shows.tick(); };
    // Same start payload and host-busy=false emitted by the normal inspect
    // button, not a layout preview or paid audience session.
    await send('manual-a','start',{id:'real',play:false});
    panel.emit('practice-card:host-busy',false);
    await panel.emitWithAck('practice-card:show-state',{});
    const frame=source.frames[0];await frame.ready();frame.loaded();
    assert.equal(frame.style.visibility,'visible');
    assert.deepEqual(await shows.submit({source:'points',code:'ABCD2345',userId:'1',channelId:'42',
      displayName:'Fixture',settle:ok=>settlements.push(ok)}),{ok:true});
    const queued=shows.snapshot().queue[0].id;
    assert.equal(shows.snapshot().reason,'host');
    advance(119999);assert.equal(source.active.size,1);assert.equal(shows.snapshot().reason,'host');
    advance(1);assert.equal(source.active.size,0);assert.deepEqual(settlements,[]);
    console.log(JSON.stringify({sourceAt120s:source.active.size,audienceReason:shows.snapshot().reason,queued:shows.snapshot().queue.length}));
    assert.equal(shows.snapshot().reason,'settling');
    advance(1999);assert.equal(shows.snapshot().active,null);
    advance(1);await until(()=>source.frames.length===2,'queued showcase did not load');
    const next=source.frames[1];await next.ready();next.loaded();
    await until(()=>next.style.visibility==='visible','queued showcase did not present');
    assert.equal(shows.snapshot().active.id,queued);assert.deepEqual(settlements,[]);
    advance(7000);await Promise.resolve();
    assert.deepEqual(settlements,[true]);assert.equal(redeems,1);
    await until(()=>messages.some(x=>x.session!== 'manual-a'&&x.kind==='stop'),'completed showcase stopped');
    source.flushFades();
    assert.equal(source.active.size,0);

    // Two actual source sockets, two owners, and the old host's deadline.
    await peer('practice-overlay',c=>c.on(EVENT,(m,ack)=>secondSource.events.emit(EVENT,m,ack)));
    await send('manual-b','start',{id:'real',play:false});
    await until(()=>secondSource.frames.length===1,'second source did not load inspection');
    const showCurrent=async()=>{for(const p of [source,secondSource]){const f=p.frames.at(-1);await f.ready();f.loaded();assert.equal(f.style.visibility,'visible');}};
    await showCurrent();advance(100000);
    await send('manual-b','move',{p:.4});advance(19999);
    assert.equal(source.active.size,1);assert.equal(secondSource.active.size,1);
    await send('manual-c','start',{id:'real',play:false},other);
    await until(()=>secondSource.frames.length===2,'second owner inspection');await showCurrent();
    // Cross-owner old actions must neither shorten nor renew C's deadline.
    panel.emit('practice-card:relay',{session:'manual-b',kind:'finish'});
    panel.emit('practice-card:relay',{session:'manual-c',kind:'move'});
    panel.emit('practice-card:relay',{session:'manual-b',kind:'stop'});
    await panel.emitWithAck('practice-card:show-state',{});
    advance(100001);assert.equal(source.active.size,1);assert.equal(secondSource.active.size,1);
    assert.equal(shows.snapshot().reason,'host');
    await send('manual-c','move',{p:.7},other);advance(119999);
    assert.equal(source.active.size,1);assert.equal(secondSource.active.size,1);
    // The original hold setting stays frozen for this presentation.
    await other.emitWithAck('practice-card:update',{holdSeconds:2});
    await send('manual-c','finish',{},other);advance(8999);
    assert.equal(source.active.size,1);assert.equal(secondSource.active.size,1);
    advance(1);assert.equal(source.active.size,0);assert.equal(secondSource.active.size,0);
    assert.equal(shows.snapshot().reason,'settling');advance(2000);
    assert.equal(shows.snapshot().reason,'ready');
    await send('manual-d','start',{id:'real',play:false},other);
    await until(()=>secondSource.frames.length===3,'manual D');await showCurrent();
    assert.deepEqual(await shows.submit({source:'points',code:'ABCD2346',userId:'2',channelId:'42',
      displayName:'Fixture 2',settle:ok=>settlements.push(ok)}),{ok:true});
    await other.emitWithAck('practice-card:show-action',{action:'clear'});
    await Promise.resolve();assert.deepEqual(settlements,[true,false]);assert.equal(shows.snapshot().queue.length,0);
    assert.equal(shows.snapshot().reason,'host');assert.equal(source.active.size,1);
    // User's explicit clear does not close the unrelated inspection, and
    // ordinary emergency cut retires the timer without reviving the old card.
    ctx.playState.emergencyHide=true;ctx.onCardEmergencyHide();
    await until(()=>source.active.size===0&&secondSource.active.size===0,'emergency cut');
    assert.equal(shows.snapshot().reason,'singing');ctx.playState.emergencyHide=false;shows.tick();advance(500);
    await send('manual-e','start',{id:'real',play:false});
    await until(()=>secondSource.frames.length===4,'manual E');await showCurrent();
    advance(119500);assert.equal(source.active.size,1);assert.equal(shows.snapshot().reason,'host');
    advance(500);assert.equal(source.active.size,0);assert.equal(shows.snapshot().reason,'settling');
    assert.equal(settlements.length,2);assert.equal(redeems,2);
    advance(2000);
    // An independent local opening host-busy lock is not this OBS hold.
    panel.emit('practice-card:host-busy',true);
    await panel.emitWithAck('practice-card:show-state',{});
    await send('manual-f','start',{id:'real',play:false});
    await until(()=>secondSource.frames.length===5,'manual F');await showCurrent();
    advance(120000);assert.equal(source.active.size,0);assert.equal(shows.snapshot().reason,'host');
    panel.emit('practice-card:host-busy',false);
    await panel.emitWithAck('practice-card:show-state',{});
    assert.equal(shows.snapshot().reason,'settling');advance(2000);
    assert.equal(shows.snapshot().reason,'ready');assert.equal(redeems,2);
    await send('manual-g','start',{id:'real',play:false},other);
    await until(()=>secondSource.frames.length===6,'manual G');await showCurrent();
    advance(1000);await send('manual-g','stop',{},other);
    await until(()=>source.active.size===0&&secondSource.active.size===0,'explicit stop');
    assert.equal(shows.snapshot().reason,'settling');advance(2000);
    assert.equal(shows.snapshot().reason,'ready');assert.equal(settlements.length,2);
    await shows.dispose();
  } finally {
    t.mock.timers.reset();
    peers.forEach(c=>c.disconnect());await new Promise(r=>io.close(r));
  }
});
