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
  assert.equal(labels.length,6);assert.equal(new Set(labels).size,6);
  for(lang=0;lang<6;lang++)await assert.rejects(project(),e=>e.message===labels[lang]);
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

test('only a pure saved layout update broadcasts a compact controller hint',()=>{
  const {connect,out}=fixture(),panel=connect('layout');
  const last=()=>out.filter(x=>x.room===CONTROL_ROOM && x.event==='practice-card:changed').at(-1)?.data;
  rpc(panel,'update',{obsX:-28,obsY:42,obsScale:91});
  assert.deepEqual(last(),{action:'update',layoutV1:{x:-28,y:42,scale:91}});
  rpc(panel,'update',{obsY:2.34});assert.deepEqual(last().layoutV1,{x:-28,y:2.3,scale:91});
  for(const patch of [{},{obs:true,obsY:0},{singer:'sample'},{obsScale:90,extra:1}]){
    rpc(panel,'update',patch);assert.deepEqual(last(),{action:'update'});
  }
  rpc(panel,'open',{id:'real'});assert.deepEqual(last(),{action:'open'});
});

test('layout-only changes retain a settled album cache; uncertain or overlapping reads still reconcile every record',async()=>{
  const vm=require('node:vm'),fs=require('node:fs');
  const src=fs.readFileSync(require.resolve('../public/js/app-practice-cards'),'utf8');
  const cut=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i);assert.ok(i>=0&&j>i);return src.slice(i,j)};
  const controls=cut('  const sideFields =','\n  for (const [name, key] of Object.entries(sideFields)) {');
  const start=src.includes('  function acceptLayoutChange(')?'  function acceptLayoutChange(':'  function sync(event)';
  const syncCode=cut(start,"  SocketClient.on('practice-card:changed'");
  const tick=()=>new Promise(resolve=>setImmediate(resolve));
  function controller(){
    const reads=[],pending=[],renders=[],errors=[];
    let state={settings:{enabled:true,obs:true,obsX:0,obsY:0,obsScale:100},records:[{id:'a'}],profiles:[],pending:0},deferred=false,connected=true;
    const ctx={SocketClient:{connected:()=>connected},viewActive:true,activePage:'layout',fullState:null,settings:null,
      stateId:0,summaryId:0,confirmedStateId:0,canRecoverOfflinePage:()=>false,listChanged:false,theatreOpen:false,nextPack:null,
      ui:()=>null,document:{getElementById:()=>null},notify:e=>errors.push(e),renderActivePage:async options=>{renders.push(options)},
      rpc(action){reads.push(action);const reply=JSON.parse(JSON.stringify(state));if(action==='summary')delete reply.records;
        if(deferred)return new Promise(resolve=>pending.push(()=>resolve(reply)));
        return Promise.resolve(reply)}
    };
    const notify=vm.runInNewContext(controls+syncCode+'\n;sync',ctx);
    return {ctx,reads,pending,renders,errors,notify,add(id){state.records.push({id})},
      coords(x){Object.assign(state.settings,{obsX:x,obsY:0,obsScale:100})},defer(v){deferred=v},connected(v){connected=v}};
  }
  const make=x=>({action:'update',layoutV1:{x,y:0,scale:100}});
  const f=controller(),peer=controller();
  for(const c of [f,peer]){c.notify(make(0));await tick();assert.deepEqual(c.reads,['summary','state']);c.reads.length=0}
  const original=f.ctx.fullState,records=original.records,settings=original.settings;
  for(let x=1;x<=20;x++)for(const c of [f,peer]){c.coords(x);c.notify(make(x))}
  assert.deepEqual(f.reads,[]);assert.deepEqual(peer.reads,[]);assert.deepEqual(f.renders,[]);
  assert.equal(f.ctx.fullState.records,records);assert.equal(settings.obsX,0);
  assert.equal(f.ctx.fullState.settings.obsX,20);assert.equal(peer.ctx.settings.obsX,20);
  for(const message of [{action:'update'},{action:'issue'},make(51),{action:'update',layoutV1:{x:0,y:0}},
      {action:'update',layoutV1:{x:0,y:0,scale:80,extra:1}},{...make(5),layoutV2:{}}]){
    f.reads.length=0;f.notify(message);await tick();assert.deepEqual(f.reads,['summary','state']);
  }
  f.reads.length=0;f.defer(true);f.add('b');f.notify({action:'issue'});
  f.coords(22);f.notify(make(22));assert.deepEqual(f.reads,['summary','state','summary','state']);
  for(const resolve of f.pending.splice(2))resolve();await tick();
  for(const resolve of f.pending.splice(0))resolve();await tick();
  assert.deepEqual(Array.from(f.ctx.fullState.records,r=>r.id),['a','b']);assert.equal(f.ctx.settings.obsX,22);
  f.reads.length=0;f.defer(false);f.connected(false);f.notify(make(30));await tick();
  assert.equal(f.ctx.settings.obsX,22);f.connected(true);f.coords(30);f.notify();await tick();
  assert.deepEqual(f.reads,['summary','state']);assert.equal(f.ctx.fullState.settings.obsX,30);
  f.ctx.activePage='collection';f.reads.length=0;f.notify(make(31));await tick();assert.deepEqual(f.reads,['summary','state']);
  f.notify({action:'restore'});assert.equal(f.renders.at(-1)?.forceState,true);assert.deepEqual(f.errors,[]);
});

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
  const ctx={audioPlayer:media,window,stLoadToken:2,loadedTrackEntryId:'b',stActive:()=>false,nativeMixerIntent:null,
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

function cardSourcePage(I18n) {
  const fs = require('node:fs'), vm = require('node:vm');
  const read = p => fs.readFileSync(require.resolve(p), 'utf8');
  const overlay = read('../public/js/practice-overlay.js'), studio = read('../public/vendor/practice-cards/obs.js');
  const events = new EventEmitter(), frames = [], active = new Set(), timers = new Map();
  let nextTimer = 0, reports = 0, reportVisible = false, sourceClock = 0;
  const root = {classList:{add(){},remove(){},toggle(){}},querySelector:()=>null};
  const window = {I18n,PracticeCardReport:{clear(){reportVisible=false;},present(){reports++;reportVisible=true;}}};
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
    vm.runInNewContext(studio,{window:child,parent:window,document:{documentElement:{},getElementById:el,createElement:el},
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

test('card frames follow all six OBS locales on the next show without replaying the current cue', async t => {
  const I18n = require('../public/js/i18n');
  const change = locale => I18n.setLocale(locale, { persist: false, updateQuery: false });
  const original = I18n.current();
  t.after(() => change(original));
  const source = cardSourcePage(I18n);
  change(I18n.LOCALES[0]);
  for (const [i, locale] of I18n.LOCALES.entries()) {
    const session = 'locale-' + i;
    source.send(source.start(session, true, 'standard', '深海回聲'));
    const frame = source.frames.at(-1);
    await frame.ready();
    frame.loaded();
    source.send({ kind: 'present', session });
    assert.equal(frame.title, I18n.t('practice.cards.reveal.title'));
    change(I18n.LOCALES[(i + 1) % I18n.LOCALES.length]);
    const snapshot = frame.contentWindow.I18n;
    assert.equal(snapshot.current(), locale);
    assert.equal(snapshot.catalogs[locale]['practice.cards.print.score'], I18n.catalogs[locale]['practice.cards.print.score']);
    assert.equal(source.frames.length, i + 1);
    assert.equal(frame.calls.filter(call => call === 'enter').length, 1);
    source.send({ kind: 'stop', session });
    source.flushFades();
  }
});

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
  const code = ['unmountTheatre', 'openInTheatre', 'cardText', 'theatreStamp', 'finishTheatre'].map(fn).join('\n');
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

test('audience prepare ACK is invisible and silent until its matching session is presented', async()=>{
  const fs=require('node:fs');
  const css=fs.readFileSync(require.resolve('../public/css/practice-overlay.css'),'utf8');
  assert.match(css,/#card-source\s*\{[^}]*visibility:\s*hidden/);
  const p=cardSourcePage(),other=cardSourcePage();let loaded=0;
  p.send(p.start('unapproved'),ok=>{if(ok)loaded++});
  const first=p.frames[0];await first.ready();first.loaded();
  assert.equal(loaded,1);
  assert.notEqual(first.style.visibility,'visible');
  assert.deepEqual(first.calls,[]);
  other.send(other.start('different-session'));const separate=other.frames[0];
  await separate.ready();separate.loaded();other.send({kind:'present',session:'different-session'});
  assert.equal(separate.style.visibility,'visible');
  p.send({kind:'stop',session:'unapproved'});
  other.send({kind:'stop',session:'unapproved'});
  assert.equal(p.active.size,0);assert.equal(other.active.size,1);
  p.send({kind:'present',session:'unapproved'});first.step(500);
  assert.equal(first.calls.filter(s=>s==='enter'||s==='flip'||s==='sound').length,0);
  p.send(p.start('approved'));const fresh=p.frames[1];await fresh.ready();fresh.loaded();
  p.send({kind:'present',session:'approved'});
  assert.equal(fresh.style.visibility,'visible');assert.equal(fresh.calls.filter(s=>s==='enter').length,1);
});

// The production SocketClient and card panel talk to the real local receipt
// and issue handlers. Hold or drop only a transport acknowledgement; the
// actual collector and the independent take-history HTTP route write temp data.
async function earnedReceiptFixture(t,json=false){
  const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm'),express=require('express');
  const {once}=require('node:events'),{setTimeout:wait}=require('node:timers/promises');
  const {Server}=require('socket.io');
  const {io:client}=require(path.join(path.dirname(require.resolve('socket.io')),'../client-dist/socket.io.js'));
  const {createPracticeCards}=require('../server/services/practice-cards');
  const {createPracticeHistoryService}=require('../server/services/practice-history');
  const {createPracticeFeedbackRouter}=require('../server/routes/practice-feedback');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'earned-receipt-'));
  const make=()=>createPracticeCards({dir:path.join(dir,'album'),random:()=>0,...(json?{sqlite:null}:{})});
  let store=make();
  store.update({enabled:true,mode:'auto'});
  const history=createPracticeHistoryService({file:path.join(dir,'takes.json')});
  const app=express();app.use(express.json());app.use('/api/practice',createPracticeFeedbackRouter({historyService:history}));
  const server=require('node:http').createServer(app),io=new Server(server,{serveClient:false}),peers=[];
  const issueCalls=[],receiptCalls=[],issuePlans=[],receiptPlans=[],lateIssues=[],lateReceipts=[],toasts=[];
  let revealAttempts=0,serverSocket,carrier,virtual=0,nextTimer=0;
  const timers=new Map();
  io.on('connection',s=>{
    s.clientType=s.handshake.auth.clientType;
    s.readOnly=s.handshake.auth.readOnly===true;
    s.on('fixture:barrier',ack=>ack());
    if(!s.readOnly&&s.clientType==='controller'){serverSocket=s;s.join(CONTROL_ROOM);}
    registerPracticeCards(io,s,()=>store);
    for(const [action,plans,calls,held] of [
      ['issue',issuePlans,issueCalls,lateIssues],['issue-receipt',receiptPlans,receiptCalls,lateReceipts]
    ]){
      const event='practice-card:'+action,original=s.listeners(event)[0];
      if(!original)continue;
      s.removeAllListeners(event);
      s.on(event,(request,ack)=>{
        calls.push(request.eventId);
        const plan=plans.shift();
        if(plan==='not-committed'){s.disconnect(true);return;}
        original(request,response=>{
          if(plan==='timeout'||plan==='disconnect'){
            held.push(()=>ack(response));
            if(plan==='disconnect')s.disconnect(true);
          }else ack(response);
        });
      });
    }
  });
  t.after(async()=>{peers.forEach(c=>c.disconnect());await new Promise(r=>io.close(r));store.close();fs.rmSync(dir,{recursive:true,force:true});});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const local='http://127.0.0.1:'+server.address().port;
  const nodes=new Map(),element=id=>({id,type:id==='pc-enabled'?'checkbox':'button',hidden:false,textContent:'',disabled:false,
    addEventListener(){},replaceChildren(){},classList:{add(){},toggle(){},remove(){}}});
  for(const id of ['pc-enabled','pc-packs','practice-cards-nav-badge','pc-topbar-summary'])nodes.set(id,element(id));
  const document={getElementById:id=>nodes.get(id)||null,addEventListener(){},querySelector(){return null;}};
  const window={addEventListener(){},I18n:{t:k=>k},AppShared:{showToast:(msg,type)=>toasts.push([msg,type])},
    PracticeCardEngine:{init:async()=>{revealAttempts++;throw Error('No automatic reveal belongs to an uncertain receipt.');}}};
  const context=vm.createContext({window,document,Option:class{},console,
    setTimeout(fn,ms){timers.set(++nextTimer,{fn,at:virtual+ms});return nextTimer;},clearTimeout:id=>timers.delete(id),
    io:opts=>{
      carrier=client(local,{...opts,transports:['websocket'],reconnection:false,autoConnect:false,forceNew:true});
      peers.push(carrier);return carrier;
    }});
  const read=f=>fs.readFileSync(require.resolve(f),'utf8');
  vm.runInContext(read('../public/js/socket-client')+'\nglobalThis.sc=SocketClient;',context);
  vm.runInNewContext(read('../public/js/app-practice-cards'),context);
  const sc=context.sc,until=async(fn,label)=>{for(let i=0;i<350;i++){if(fn())return;await wait(1);}assert.fail(label);};
  const connectRaw=async()=>{const ready=once(carrier,'connect');carrier.connect();await ready;};
  const connect=async()=>{await connectRaw();await until(()=>sc.connected()&&!nodes.get('pc-enabled').disabled,'fresh summary');};
  const barrier=()=>carrier.emitWithAck('fixture:barrier');
  sc.init('controller');await connect();await until(()=>nodes.get('pc-enabled').checked===true,'initial enabled setting');
  const track={trackId:'fixture-track',song:'Fixture'};
  const take=n=>({at:1700000000000+n,source:'mic',scope:{type:'full',start:0,end:12},score:92,
    observedSeconds:10,requiredSeconds:12,voicedSeconds:9,duration:12,seconds:10,key:0,tempo:1,
    guideId:'fixture',scoreVersion:'fixture',allowOctave:false,mixedContext:false,lineFeedback:[],pitchTrace:[],
    completed:true,valid:true});
  const eventId=n=>track.trackId+':'+take(n).at;
  const issue=n=>window.PracticeCards.issue(take(n),track);
  async function saveTake(n){
    const response=await fetch(local+'/api/practice/takes',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({...take(n),trackId:track.trackId,clientTakeId:'fixture-'+n,title:track.song})});
    assert.equal(response.status,200);assert((await response.json()).take);
  }
  const advance=ms=>{
    virtual+=ms;
    for(const [id,timer] of timers)if(timer.at<=virtual){timers.delete(id);timer.fn();}
  };
  const recovered=()=>toasts.filter(([m,type])=>m==='practice.cards.issueRecovered'&&type==='success');
  const warnings=()=>toasts.filter(([m,type])=>['practice.cards.issueOfflineUnconfirmed','practice.cards.issueUnconfirmed'].includes(m)&&type==='warning');
  return {sc,carrier,window,connect,connectRaw,barrier,until,timers,advance,issue,saveTake,eventId,history,issueCalls,receiptCalls,
    issuePlans,receiptPlans,lateIssues,lateReceipts,toasts,recovered,warnings,revealAttempts:()=>revealAttempts,
    album:()=>store,reopen(){store.close();store=make();return store;},
    unauthorized:async({readOnly,clientType})=>{
      const peer=client(local,{auth:{readOnly,clientType},transports:['websocket'],reconnection:false,forceNew:true,autoConnect:false});
      peers.push(peer);const ready=once(peer,'connect');peer.connect();await ready;
      let received=false;peer.emit('practice-card:issue-receipt',{eventId:eventId(2)},()=>{received=true;});
      await peer.emitWithAck('fixture:barrier');
      const s=io.sockets.sockets.get(peer.id);
      assert.equal(s.listenerCount('practice-card:issue-receipt'),0);assert.equal(received,false);peer.disconnect();
    }};
}

for(const json of [true,false])test((json?'JSON':'SQLite')+' earned receipt confirms a committed pack after reconnect, not an unsent take',async t=>{
  const f=await earnedReceiptFixture(t,json);
  f.carrier.disconnect();assert.equal(f.sc.connected(),false);
  await f.saveTake(1);await f.issue(1);
  assert.equal(f.warnings().length,1);assert.equal(f.recovered().length,0);
  assert.deepEqual(f.warnings()[0],['practice.cards.issueOfflineUnconfirmed','warning']);
  assert.deepEqual(f.issueCalls,[]);assert.equal(f.album().summary().pending,0);
  await f.connect();await f.barrier();
  assert.deepEqual(f.receiptCalls,[]);assert.deepEqual(f.issueCalls,[]);
  assert.equal(f.album().summary().pending,0,'an unsent request is not automatically drawn later');

  await f.saveTake(2);
  f.issuePlans.push('disconnect');await f.issue(2);
  assert.equal(f.sc.connected(),false);assert.equal(f.album().summary().pending,1);
  assert.equal(f.warnings().length,2);assert.equal(f.recovered().length,0);
  const original=f.album().get(f.album().state().records[0].id);
  assert.equal(original.eventId,f.eventId(2));
  f.reopen();assert.deepEqual(f.album().get(original.id),original);
  // Later new playback, an explicitly closed theatre, and a disabled future
  // draw setting must not suppress or replay this already-durable receipt.
  f.window.PracticeCards.playbackStarted();f.window.PracticeCards.close();
  f.album().update({enabled:false,mode:'auto'});
  await f.connect();
  await f.until(()=>f.recovered().length===1,'one read-only confirmation after reconnect');
  assert.deepEqual(f.receiptCalls,[f.eventId(2)]);
  assert.deepEqual(f.issueCalls,[f.eventId(2)]);
  f.lateIssues[0]();await f.barrier();
  assert.equal(f.recovered().length,1);assert.equal(f.revealAttempts(),0);
  assert.equal(f.album().summary().pending,1);assert.equal(f.album().summary().owned,0);
  assert.deepEqual(f.album().get(original.id),original);
  assert.equal(f.history.list('fixture-track').takes.length,2);
  const query=eventId=>f.carrier.emitWithAck('practice-card:issue-receipt',{eventId});
  assert.deepEqual(await query(f.eventId(2)),{ok:true,data:{committed:true}});
  assert.deepEqual(await query(f.eventId(1)),{ok:true,data:{committed:false}});
  assert.deepEqual(await query(f.eventId(2)+'x'),{ok:true,data:{committed:false}});
  for(const invalid of [null,'',' ','x'.repeat(513),42])assert.equal((await query(invalid)).ok,false);
  await f.unauthorized({readOnly:true,clientType:'controller'});
  await f.unauthorized({readOnly:false,clientType:'remote'});
  assert.equal(f.album().summary().pending,1);
});

test('a lost issue ACK on the current connection confirms only the exact event without another draw',async t=>{
  const f=await earnedReceiptFixture(t);
  f.issuePlans.push('timeout');
  const result=f.issue(3);
  await f.until(()=>f.album().summary().pending===1&&f.timers.size===1,'issue committed and its ACK alone still held');
  f.window.PracticeCards.playbackStarted();f.window.PracticeCards.close();
  f.advance(8000);await result;
  assert.deepEqual(f.issueCalls,[f.eventId(3)]);
  assert.deepEqual(f.receiptCalls,[f.eventId(3)]);
  assert.equal(f.recovered().length,1);assert.equal(f.warnings().length,0);
  f.lateIssues[0]();await f.barrier();
  assert.equal(f.recovered().length,1);assert.equal(f.revealAttempts(),0);
  assert.equal(f.album().summary().pending,1);assert.equal(f.album().state().records[0].eventId,f.eventId(3));
});

test('missing or disconnected receipt leaves an honest warning and never re-sends an issue or another lookup',async t=>{
  const f=await earnedReceiptFixture(t);
  f.issuePlans.push('not-committed');await f.issue(4);
  assert.equal(f.sc.connected(),false);assert.equal(f.album().summary().pending,0);
  assert.equal(f.warnings().length,1);
  await f.connect();await f.until(()=>f.receiptCalls.length===1,'one lookup of the absent exact receipt');
  await f.barrier();
  assert.deepEqual(f.receiptCalls,[f.eventId(4)]);assert.equal(f.recovered().length,0);
  // Another request commits, but its confirmation also loses the connection.
  // No new connection may make the stale lookup succeed or silently retry.
  f.issuePlans.push('disconnect');await f.issue(5);
  assert.equal(f.album().summary().pending,1);assert.equal(f.warnings().length,2);
  f.receiptPlans.push('disconnect');await f.connectRaw();
  await f.until(()=>f.receiptCalls.length===2&&!f.sc.connected(),'second interruption during receipt read');
  await f.connect();await f.barrier();
  f.lateReceipts[0]();await f.barrier();
  assert.deepEqual(f.receiptCalls,[f.eventId(4),f.eventId(5)]);
  assert.deepEqual(f.issueCalls,[f.eventId(4),f.eventId(5)]);
  assert.equal(f.recovered().length,0);assert.equal(f.warnings().length,2);
  assert.equal(f.revealAttempts(),0);assert.equal(f.album().summary().pending,1);
});

test('an explicit issue refusal is still authoritative and a timed-out receipt does not poll or reissue',async t=>{
  const f=await earnedReceiptFixture(t);
  // The server disabled new draws after this panel received its last settings.
  f.album().update({enabled:false});
  await f.issue(6);
  assert.deepEqual(f.issueCalls,[f.eventId(6)]);assert.deepEqual(f.receiptCalls,[]);
  assert.equal(f.warnings().length,0);assert.equal(f.recovered().length,0);
  assert.deepEqual(f.toasts.at(-1),['演唱收藏尚未開啟。','error']);
  assert.equal(f.album().summary().pending,0);

  f.album().update({enabled:true});
  f.issuePlans.push('timeout');f.receiptPlans.push('timeout');
  const result=f.issue(7);
  await f.until(()=>f.album().summary().pending===1&&f.timers.size===1,'committed award awaiting ACK');
  f.advance(8000);
  await f.until(()=>f.receiptCalls.length===1&&f.timers.size===1,'the sole read-only receipt is pending');
  f.advance(8000);await result;
  assert.equal(f.warnings().length,1);assert.equal(f.recovered().length,0);
  f.lateReceipts[0]();await f.barrier();
  f.carrier.disconnect();await f.connect();await f.barrier();
  assert.deepEqual(f.receiptCalls,[f.eventId(7)]);
  assert.deepEqual(f.issueCalls,[f.eventId(6),f.eventId(7)]);
  assert.equal(f.album().summary().pending,1);assert.equal(f.revealAttempts(),0);
});

// Real local transports and production practice-frame sender/receiver. Holding
// a frame generated by panel A while panel B stops the main player models
// delayed delivery across independent controller connections. No audio device,
// OBS instance, paid redemption API, or actual user is involved.
async function audienceFrameFixture(t) {
  const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
  const {once}=require('node:events'),{setTimeout:wait}=require('node:timers/promises');
  const {Server}=require('socket.io');
  const {io:client}=require(path.join(path.dirname(require.resolve('socket.io')),'../client-dist/socket.io.js'));
  const {loadEngine,fakeRoot}=require('./helpers/practice-engine-harness');
  const Scoring=require('../public/js/practice/practice-scoring');
  const {createPracticeOverlay}=require('../server/services/practice-overlay');
  const {createCardShows}=require('../server/services/practice-card-shows');
  const registerPlayback=require('../server/routes/handlers/playback');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'card-practice-frame-'));
  const server=require('node:http').createServer(),io=new Server(server,{serveClient:false}),peers=[];
  let clock=1000,redeems=0,schedules=0;
  const decisions=[],feedback=[],messages=[];
  const ctx={playState:{currentTrack:{id:'old-song',entryId:'old-entry'},currentTrackStarted:true,isPlaying:true},
    emitSetlist(){},persistState(){},recordSessionSong(){},broadcastState(){shows.tick();}};
  const store=()=>({showCard:x=>x,summary:()=>({settings:{obs:true,holdSeconds:9}}),
    get:id=>({id,spec:{source:'practice',sample:false,grade:'UR',song:'Fixture manual card'}})});
  const drops={owner:()=> 'twitch:42',redeem:async()=>({spec:{mintId:String(++redeems).repeat(32),source:'audience',
    sample:false,grade:'UR',song:'Fixture audience card'}}),feedback:(code,state)=>feedback.push([code,state])};
  const shows=attachShows(io,ctx,drops,store,deps=>createCardShows({...deps,
    initial:{enabled:true,confirm:false,trigger:'both',personalSeconds:0,globalSeconds:0},
    now:()=>clock,schedule(){schedules++;return null;},cancel(){}}));
  const overlay=createPracticeOverlay({file:path.join(dir,'overlay.json'),onResult:()=>shows.result(),
    onPlayingFrame:()=>shows.practiceFramePlaying?.()});
  const senderFrames=[];
  const engine=loadEngine().createPracticeEngine({role:'panel',root:fakeRoot(),clock:()=>({t:5,playing:true,tempo:1}),
    onSync:m=>senderFrames.push(structuredClone(m))});
  t.after(async()=>{
    engine.destroy();await shows.dispose();peers.forEach(c=>c.disconnect());
    await new Promise(resolve=>io.close(resolve));overlay.flush();fs.rmSync(dir,{recursive:true,force:true});
  });
  io.on('connection',s=>{
    s.clientType=s.handshake.auth.role;
    if(s.clientType==='practice-overlay') {
      overlay.greet(s);shows.connect(s);
      s.on('disconnect',()=>shows.disconnect(s));
    } else {
      registerPlayback(io,s,ctx);registerPracticeCards(io,s,store,shows);
      s.on(EVENT,(m,ack)=>{const forwarded=overlay.handle(io,s,m);ack?.(forwarded?.type||null);});
      s.on('disconnect',()=>overlay.disconnect(io,s.id));
    }
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  async function connect(role,attach) {
    const c=client('http://127.0.0.1:'+server.address().port,{auth:{role},autoConnect:false,
      forceNew:true,reconnection:false,transports:['websocket']});
    peers.push(c);attach?.(c);const ready=once(c,'connect');c.connect();await ready;return c;
  }
  async function until(check,message) {
    for(let i=0;i<300;i++){if(check())return;await wait(1);}
    assert.fail(message);
  }
  const a=await connect('controller'),b=await connect('controller');
  let obs;
  async function connectSource(){
    const page=cardSourcePage(),received=[],startAcks=[];
    const client=await connect('practice-overlay',c=>{
      c.on(EVENT,(m,ack)=>{
        received.push(m);messages.push(m);
        if(m.type==='card-show'&&m.message?.kind==='start'&&typeof ack==='function')
          startAcks.push({session:m.message.session,ack});
        page.events.emit(EVENT,m,ack);
      });
      c.on('disconnect',()=>page.events.emit('connection-change',false));
    });
    obs={...page,client,received,startAcks};return obs;
  }
  await connectSource();
  engine.setGuide(Scoring.prepareGuide({guideId:'guide',trackId:'old-song',title:'Fixture previous track',
    duration:60,tuning:0,lines:[],notes:[{start:1,end:10,midi:60,line:0,word:0}]}));
  engine.setPlaying(true,5);engine.syncFrame();
  const song=senderFrames.find(m=>m.type==='song'),delayed=senderFrames.filter(m=>m.type==='frame'&&m.clock.playing).at(-1);
  assert(song&&delayed);assert.equal(delayed.clock.playing,true);
  await a.timeout(2000).emitWithAck(EVENT,song);
  assert.equal(overlay.getSnapshot().song.trackId,'old-song');
  const rpc=async(action,payload={})=>{
    const ret=await b.timeout(2000).emitWithAck('practice-card:'+action,payload);
    assert.equal(ret.ok,true);return ret.data;
  };
  async function stopTrack() {
    const track=ctx.playState.currentTrack;
    const stopped=once(b,'play:stop');
    b.emit('play:stop',{reason:'ended',endedTrackId:track.id,endedEntryId:track.entryId});
    await stopped;
    assert.equal(ctx.playState.currentTrack,null);assert.equal(ctx.playState.isPlaying,false);
  }
  async function startTrack(){
    ctx.playState.currentTrack={id:'new-song',entryId:'new-entry'};ctx.playState.currentTrackStarted=false;
    const toggled=once(b,'play:toggle');b.emit('play:toggle',true);await toggled;
    assert.equal(ctx.playState.isPlaying,true);
  }
  async function playingFrame(){
    // Only the delivery of old, genuinely generated renderer data is delayed.
    // Wait for the actual accepted/broadcast frame, including coalesced sends.
    const count=obs.received.filter(m=>m.type==='frame'&&m.clock?.playing).length;
    await a.timeout(2000).emitWithAck(EVENT,delayed);
    await until(()=>obs.received.filter(m=>m.type==='frame'&&m.clock?.playing).length>count,'playing frame not delivered');
  }
  const advance=(ms,tick=true)=>{clock+=ms;if(tick)shows.tick();};
  const submit=async(id='1',code='ABCD2345')=>{
    assert.deepEqual(await shows.submit({source:'points',code,userId:id,channelId:'42',displayName:'Fixture',
      settle:ok=>decisions.push([code,ok])}),{ok:true});
    return shows.snapshot().queue.at(-1)?.id;
  };
  async function startFrame({load=true}={}){
    await until(()=>obs.frames.length>0,'source did not receive card start');
    const frame=obs.frames.at(-1);
    await frame.ready();
    if(load){frame.loaded();await until(()=>frame.style.visibility==='visible','source did not receive present');}
    return frame;
  }
  return {a,b,shows,ctx,decisions,feedback,messages,overlay,rpc,stopTrack,startTrack,playingFrame,advance,submit,startFrame,
    until,connectSource,source:()=>obs,redeems:()=>redeems,schedules:()=>schedules};
}

test('a delayed validated playing frame that removes a visible card requeues the same paid request until quiet',async t=>{
  const f=await audienceFrameFixture(t),id=await f.submit();
  await f.stopTrack();
  f.advance(1999);assert.equal(f.source().frames.length,0);
  f.advance(1);const old=await f.startFrame();
  assert.equal(f.shows.snapshot().active.id,id);
  f.advance(500,false);await f.playingFrame();
  assert.equal(f.source().active.size,0,'the existing immediate source interruption stays');
  assert.equal(f.ctx.playState.isPlaying,false,'main player has already ended');
  assert.equal(f.shows.snapshot().active,null,'a removed presentation cannot still count as on air');
  assert.deepEqual(f.shows.snapshot().queue.map(x=>x.id),[id]);
  assert.deepEqual(f.decisions,[]);
  const scheduled=f.schedules();
  for(let i=0;i<12;i++){
    f.advance(500,false);
    await f.playingFrame();
    assert.equal(f.schedules(),scheduled+i,'a repeated frame must not itself reschedule the tick');
    f.shows.tick(); // model the already scheduled bounded timer, no wall-clock soak
    assert.equal(f.source().frames.length,1,'continuing frames preclude repeated loads');
    assert.equal(f.shows.snapshot().active,null);
  }
  old.loaded();
  assert.equal(f.source().active.size,0);
  f.advance(1999);assert.equal(f.shows.snapshot().active,null);
  assert.deepEqual(f.decisions,[]);
  f.advance(1);
  await f.until(()=>f.source().frames.length===2,'fresh presentation after quiet interval');
  const fresh=await f.startFrame();
  assert.notEqual(fresh,old);assert.equal(f.shows.snapshot().active.id,id);
  old.loaded();assert.equal(f.source().active.size,1);
  f.advance(7000);await Promise.resolve();
  assert.deepEqual(f.decisions,[['ABCD2345',true]]);
  assert.equal(f.redeems(),1);
  assert.equal(f.feedback.filter(([,state])=>state==='shown').length,1);
});

test('loading interruptions ignore a late load acknowledgment, retain the queue across reconnect and permit explicit clear',async t=>{
  const f=await audienceFrameFixture(t),id=await f.submit();
  await f.stopTrack();f.advance(2000);
  const old=await f.startFrame({load:false});
  assert.equal(f.shows.snapshot().active.id,id);
  f.advance(250,false);await f.playingFrame();
  assert.equal(f.shows.snapshot().active,null);
  const originalSource=f.source();
  assert.equal(originalSource.active.size,0);
  old.loaded();
  assert.deepEqual(f.decisions,[]);
  f.advance(2000);
  await f.until(()=>originalSource.frames.length===2,'new loading session after quiet');
  const newer=await f.startFrame({load:false});
  // Model the old acknowledgement already queued on this transport before the
  // removal. It must not acknowledge the freshly loading session.
  originalSource.startAcks[0].ack(true);
  await new Promise(r=>setTimeout(r,10));
  assert.equal((await f.rpc('show-state')).active.awaitingObs,true);
  assert.notEqual(newer.style.visibility,'visible');
  assert.equal(f.shows.snapshot().active.id,id);
  newer.loaded();await f.until(()=>newer.style.visibility==='visible','fresh real acknowledgement');
  originalSource.client.disconnect();
  await f.until(()=>f.shows.snapshot().reason==='offline'&&f.shows.snapshot().queue[0]?.id===id,'source disconnected');
  await f.rpc('show-action',{action:'pause'});
  const newSource=await f.connectSource();
  old.loaded();
  assert.equal(newSource.frames.length,0);
  assert.deepEqual(f.shows.snapshot().queue.map(x=>x.id),[id]);
  await f.playingFrame();
  const cleared=await f.rpc('show-action',{action:'clear'});
  assert.deepEqual(cleared.queue,[]);assert.equal(cleared.active,null);
  await Promise.resolve();assert.deepEqual(f.decisions,[['ABCD2345',false]]);
  await f.rpc('show-action',{action:'resume'});
  f.advance(2000);
  assert.equal(newSource.frames.length,0);
  // A new explicit request is still allowed once the existing settling ends.
  await f.submit('2','ABCD2346');
  await f.until(()=>newSource.frames.length===1,'new request must be showable');
  await f.startFrame();assert.notEqual(f.shows.snapshot().active.id,id);
  const activeId=f.shows.snapshot().active.id;
  await f.rpc('show-action',{action:'stop',id:activeId});
  await Promise.resolve();
  assert.deepEqual(f.decisions,[['ABCD2345',false],['ABCD2346',false]]);
  assert.equal(f.redeems(),2);
  assert.equal(f.feedback.filter(([,state])=>state==='shown').length,0);
});

test('real playback preempts immediately and a playing practice frame does not stop a manual host relay',async t=>{
  const f=await audienceFrameFixture(t),id=await f.submit();
  await f.stopTrack();f.advance(2000);
  await f.startFrame();
  await f.startTrack();
  assert.equal(f.shows.snapshot().active,null);
  assert.equal(f.shows.snapshot().queue[0].id,id);
  assert.equal(f.shows.snapshot().reason,'singing');
  assert.deepEqual(f.decisions,[]);
  const scheduled=f.schedules();
  await f.playingFrame();
  assert.equal(f.schedules(),scheduled,'true main playback already blocks the show; no additional timer churn');
  f.source().flushFades();
  assert.equal(f.source().active.size,0);
  await f.stopTrack();
  f.advance(2000);
  await f.until(()=>f.source().frames.length===2,'audience show after real playback');
  await f.startFrame();
  await f.rpc('show-action',{action:'stop',id});
  await Promise.resolve();
  assert.deepEqual(f.decisions,[['ABCD2345',false]]);
  f.source().flushFades();
  f.b.emit('practice-card:relay',{kind:'start',session:'explicit-host',id:'fixture-host'});
  await f.until(()=>f.source().frames.length===3,'manual host relay');
  const manual=await f.startFrame();
  await f.playingFrame();
  assert.equal(f.source().active.has(manual),true,'playing frames only clear audience shows at the source');
  assert.equal(f.shows.snapshot().reason,'host');
  f.b.emit('practice-card:relay',{kind:'stop',session:'explicit-host'});
  await f.until(()=>f.source().active.size===0,'manual stop remains available');
  assert.deepEqual(f.decisions,[['ABCD2345',false]]);
});

// Connect the real practice-overlay and card transport over loopback, using the
// production initializer and controller callback, two shipped OBS pages on a
// synthetic DOM, and fake local receipts. No real source or provider is contacted.
async function previewResetFixture(t, sourceCount = 2) {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), vm = require('node:vm');
  const { createServer } = require('node:http');
  const { Server } = require('socket.io');
  const { io: client } = require(path.join(path.dirname(require.resolve('socket.io')), '../client-dist/socket.io.js'));
  const { createCardShows } = require('../server/services/practice-card-shows');
  const { createPracticeOverlay } = require('../server/services/practice-overlay');
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'card-preview-reset-'));
  const http = createServer(), io = new Server(http);
  const clients = [], sources = [], ended = [], decisions = [], lookups = [];
  let now = 10000;
  const settings = {obs:false, holdSeconds:9};
  const card = {spec:{source:'audience', sample:false, mintId:'1'.repeat(32), grade:'UR', song:'Synthetic'}};
  const store = () => ({summary:()=>({settings}),showCard:r=>r,get:()=>card});
  const ctx = {playState:{}};
  const shows = attachShows(io, ctx,
    {owner:()=> 'twitch:42',redeem:code=>{lookups.push(code);return card;}}, store,
    deps=>createCardShows({...deps, initial:{enabled:true,confirm:false,trigger:'both',personalSeconds:0,globalSeconds:0},
      now:()=>now,schedule:()=>null,cancel(){}}));
  // Use the exact production initializer and registration statement, not a
  // mocked overlay reset callback that would hide missing server wiring.
  const wiring = fs.readFileSync(require.resolve('../server/routes/socket-handler'),'utf8');
  const initializer = wiring.match(/const practiceOverlay = (createPracticeOverlay\([\s\S]*?\));/)[1];
  const practiceOverlay = vm.runInNewContext(initializer,{cardShows:shows,
    createPracticeOverlay:opts=>createPracticeOverlay({...opts,file:path.join(directory,'practice-overlay.json')})});
  const register = wiring.match(/socket\.on\('practice:overlay', \(message\) => practiceOverlay\.handle\(io, socket, message\)\);/)[0];
  io.on('connection', socket=>{
    socket.clientType=socket.handshake.auth.type;
    if(socket.clientType==='controller') {
      registerPracticeCards(io,socket,store,shows);
      vm.runInNewContext(register,{socket,practiceOverlay,io});
    } else {
      socket.readOnly=true;
      practiceOverlay.greet(socket);
      shows.connect(socket);
    }
    socket.on('fixture:barrier',ack=>ack(true));
    socket.on('disconnect',()=>{
      practiceOverlay.disconnect(io,socket.id);
      if(socket.clientType==='practice-overlay')shows.disconnect(socket);
    });
  });
  t.after(async()=>{
    for(const socket of clients)socket.disconnect();
    await shows.dispose();
    await io.close();
    fs.rmSync(directory,{recursive:true,force:true});
  });
  await new Promise(resolve=>http.listen(0,'127.0.0.1',resolve));
  async function connect(type,page) {
    const socket=client('http://127.0.0.1:'+http.address().port,{auth:{type},transports:['websocket'],reconnection:false,autoConnect:false});
    clients.push(socket);
    if(page) socket.on(EVENT,(msg,ack)=>page.events.emit(EVENT,msg,ack));
    await new Promise((resolve,reject)=>{socket.once('connect',resolve);socket.once('connect_error',reject);socket.connect();});
    return socket;
  }
  const panel=await connect('controller'),other=await connect('controller');
  panel.on('practice-card:layout-ended',session=>ended.push(session));
  async function addSource(){
    const page=cardSourcePage();const obs=await connect('practice-overlay',page);
    sources.push({page,obs});return {page,obs};
  }
  for(let i=0;i<sourceCount;i++)await addSource();
  const barrier=async()=>{
    for(const socket of clients)await socket.timeout(1000).emitWithAck('fixture:barrier');
  };
  const call=async(socket,action,body={})=>{
    const result=await socket.timeout(1000).emitWithAck('practice-card:'+action,body);
    assert.equal(result.ok,true,JSON.stringify(result));return result.data;
  };
  const reset=async(socket,msg)=>{socket.emit(EVENT,msg);await barrier();};
  const song={key:'synthetic',duration:30,lines:[],notes:[]};
  const start=async (session,owner=panel)=>{
    const result=await call(owner,'layout-test',{session,spec:{sample:true,score:98,stats:[98,99,100]}});
    await barrier();return result;
  };
  const load=async()=>{
    for(const {page} of sources){const f=page.frames.at(-1);await f.ready();f.loaded();}
    await barrier();
  };
  const submit=()=>shows.submit({userId:'1',channelId:'42',source:'points',displayName:'Synthetic',code:'ABCD2345',settle:ok=>decisions.push(ok)});
  const advance=async ms=>{now+=ms;shows.tick();await barrier();};
  await reset(other,{type:'song',song});
  return {panel,other,sources,shows,ended,decisions,lookups,call,reset,song,start,load,submit,advance,barrier,settings,addSource};
}

for (const [kind, loaded, count] of [['song',true,2],['seek',false,1],['clear',true,2]]) {
  test('validated practice '+kind+' ends exactly the superseded layout preview on '+count+' OBS source(s)',async t=>{
    const f=await previewResetFixture(t,count);
    const all=n=>Array(count).fill(n);
    assert.equal(await f.start('layout-old'),'sent');
    assert.deepEqual(f.sources.map(x=>x.page.active.size),all(1));
    if(loaded)await f.load();
    const oldFrames=f.sources.map(x=>x.page.frames.at(-1));
    assert.equal(f.shows.snapshot().reason,'host');
    // A legitimate paid entry waits behind the sample; no actual points used.
    assert.deepEqual(await f.submit(),{ok:true});
    const queued=f.shows.snapshot().queue[0].id;
    const message=kind==='song'?{type:kind,song:{...f.song,key:'next'}}:kind==='seek'?{type:kind,offset:5}:{type:kind};
    await f.reset(f.other,message);
    assert.deepEqual(f.sources.map(x=>x.page.active.size),all(0), 'every actual source page script removed the preview');
    assert.equal(f.shows.snapshot().reason,'settling','no phantom preview owner after the source reset');
    assert.deepEqual(f.ended,['layout-old']);
    assert.equal(f.shows.snapshot().queue[0].id,queued);
    assert.deepEqual(f.decisions,[]);
    if(!loaded)for(const frame of oldFrames){await frame.ready();frame.loaded();}
    // Late preview traffic does not revive the sample. Then the originally
    // queued item presents once, with the original ID and settlement contract.
    f.panel.emit('practice-card:relay',{kind:'layout',session:'layout-old',x:12,y:0,scale:100});
    await f.barrier();
    assert.deepEqual(f.sources.map(x=>x.page.active.size),all(0));
    await f.advance(2000);
    assert.deepEqual(f.sources.map(x=>x.page.active.size),all(1));
    assert.equal(f.shows.snapshot().active.id,queued);
    await f.load();
    assert.deepEqual(f.sources.map(x=>x.page.frames.at(-1).style.visibility),all('visible'));
    await f.advance(7000);
    for(const {page} of f.sources)page.flushFades();
    assert.deepEqual(f.decisions,[true]);
    assert.deepEqual(f.lookups,['ABCD2345']);
    assert.equal(f.settings.obs,false);
    assert.equal(await f.start('layout-new',f.other),'sent');
    assert.deepEqual(f.sources.map(x=>x.page.active.size),all(1));
  });
}

test('unrelated or rejected overlay messages and ordinary audience/host ownership keep their existing lifecycle',async t=>{
  const f=await previewResetFixture(t);
  assert.equal(await f.start('layout-control'),'sent');await f.load();
  await f.reset(f.panel,{type:'clear'}); // not the active practice controller; not forwarded
  await f.reset(f.other,{type:'song',song:{duration:0}});
  await f.reset(f.other,{type:'frame',clock:{playing:false,t:2}});
  assert.deepEqual(f.sources.map(x=>x.page.active.size),[1,1]);
  assert.deepEqual(f.ended,[]);
  assert.equal(f.shows.snapshot().reason,'host');
  f.panel.emit('practice-card:relay',{kind:'stop',session:'layout-control'});
  await f.barrier();await f.advance(2000);
  assert.deepEqual(f.ended,['layout-control']);
  // Normal host relay remains under existing host ownership; only sample
  // preview is released by the new reset path.
  f.settings.obs=true;
  f.panel.emit('practice-card:relay',{kind:'start',session:'ordinary',id:'card'});
  await f.barrier();assert.deepEqual(f.sources.map(x=>x.page.active.size),[1,1]);
  await f.reset(f.other,{type:'song',song:f.song});
  assert.equal(f.shows.snapshot().reason,'host');
  assert.deepEqual(f.ended,['layout-control']);
  f.panel.emit('practice-card:relay',{kind:'stop',session:'ordinary'});
  await f.barrier();await f.advance(2000);
  assert.deepEqual(await f.submit(),{ok:true});await f.barrier();await f.load();
  assert.ok(f.shows.snapshot().active);
  await f.reset(f.other,{type:'seek',offset:4});
  assert.ok(f.shows.snapshot().active);
  assert.deepEqual(f.sources.map(x=>x.page.frames.at(-1).style.visibility),['visible','visible']);
  assert.deepEqual(f.decisions,[]);
  await f.advance(7000);
  assert.deepEqual(f.decisions,[true]);
});

test('one original preview source is released, not an independent host hold or a new preview after reconnect',async t=>{
  const f=await previewResetFixture(t,1);
  assert.equal(await f.start('single'),'sent');await f.load();
  const first=f.sources[0];
  assert.equal(first.page.active.size,1);
  await f.reset(first.obs,{type:'song',song:f.song}); // a read-only source may not drive practice
  assert.equal(first.page.active.size,1);
  assert.deepEqual(f.ended,[]);
  // A newcomer only receives a greeting; don't mistake that private snapshot
  // for a broadcast that reset the original source's sample.
  const newcomer=await f.addSource();await f.barrier();
  assert.deepEqual([first.page.active.size,newcomer.page.active.size],[1,0]);
  assert.deepEqual(f.ended,[]);
  f.other.emit('practice-card:host-busy',true);await f.barrier();
  await f.reset(f.other,{type:'seek',offset:7});
  assert.deepEqual([first.page.active.size,newcomer.page.active.size],[0,0]);
  assert.deepEqual(f.ended,['single']);
  assert.equal(f.shows.snapshot().reason,'host','independent host lock is untouched');
  f.other.emit('practice-card:host-busy',false);await f.barrier();
  assert.equal(f.shows.snapshot().reason,'settling');
  await f.advance(2000);
  assert.equal(f.shows.snapshot().reason,'ready');
  assert.equal(await f.start('replacement',f.other),'sent');await f.load();
  f.panel.emit('practice-card:relay',{kind:'stop',session:'single'});await f.barrier();
  assert.deepEqual(f.sources.map(x=>x.page.active.size),[1,1]);
  f.other.emit('practice-card:relay',{kind:'stop',session:'replacement'});await f.barrier();
  assert.deepEqual(f.sources.map(x=>x.page.active.size),[0,0]);
  assert.deepEqual(f.ended,['single'],'only its matching owner gets layout-ended');
});

test('newly earned cards respect the acknowledged post-song opening mode after prepare and portrait loading',async()=>{
  const fs=require('node:fs'),vm=require('node:vm');
  const script=fs.readFileSync(require.resolve('../public/js/app-practice-cards'),'utf8');
  const gate=()=>{let release;const done=new Promise(r=>{release=r});return {done,release}};
  const turn=()=>new Promise(resolve=>setImmediate(resolve));
  async function panel(mode,delay){
    const settings={enabled:true,obs:true,mode},seen=gate(),resume=gate(),sent=[],busy=[],opened=[],toasts=[];
    const hooks={},select={tagName:'SELECT',value:mode,addEventListener:(k,f)=>{hooks[k]=f}};
    const root={hidden:true},nodes={'pc-enabled':{type:'checkbox',addEventListener(){}},'pc-mode':select,'pc-theatre':root};
    const waitAt=async(stage,id)=>{if(id==='earned'&&delay===stage){seen.release();await resume.done}};
    let updateOk=true,unmounts=0;
    const SocketClient={on(){},connected:()=>true,send:(e,v)=>{if(e==='practice-card:host-busy')busy.push(v)},
      sendWithCallback(e,data,ack){
        const action=e.slice('practice-card:'.length);
        const ok=v=>ack({ok:true,data:v});sent.push([action,data.id]);
        if(action==='summary')return ok({settings:{...settings},profiles:[],pending:0});
        if(action==='issue')return ok({card:{id:'earned'},reused:false});
        if(action==='prepare'){waitAt('prepare',data.id).then(()=>ok({id:data.id}));return}
        if(action==='update'){if(updateOk&&typeof updateOk==='object'){updateOk.done.then(()=>{Object.assign(settings,data);ok({...settings})});return}if(updateOk){Object.assign(settings,data);return ok({...settings})}return ack({ok:false,error:'not saved'})}
        throw Error('unexpected '+action);
      }};
    const engine={init:async()=>{},unmountPreview(){},mountTheatre(){},unmountTheatre(){unmounts++},
      unpackCard:async c=>{await waitAt('portrait',c.id);return {official:c.id}},
      openInTheatre:async(c,o)=>{opened.push([c.official,o.play,o.auto,o.relayObs])}};
    const window={PracticeCardEngine:engine,I18n:{t:k=>k},AppShared:{showToast:m=>toasts.push(m)},addEventListener(){}};
    const document={getElementById:id=>nodes[id]||null};
    vm.runInNewContext(script,{SocketClient,window,document,clearTimeout,setTimeout,Option:class{}});
    await turn();
    const api=window.PracticeCards;
    return {seen,resume,busy,opened,toasts,sent,root,api,unmounts:()=>unmounts,
      issue:()=>api.issue({source:'mic',scope:{type:'full'},score:91,at:1,observedSeconds:20,voicedSeconds:19},{trackId:'fixture',song:'Fixture'}),
      change:async(value,ok=true)=>{updateOk=ok;select.value=value;await hooks.change()}};
  }
  for(const delay of ['prepare','portrait']){
    for(const [initial,next,ack,automatic] of [
      ['auto','queue',true,null],['manual','queue',true,null],['auto','manual',true,false],['manual','auto',true,true],
      ['auto','queue',false,true],['manual','manual',true,false]
    ]){
      const h=await panel(initial,delay),p=h.issue();await h.seen.done;
      await h.change(next,ack);h.resume.release();await p;
      assert.deepEqual(h.opened,automatic===null?[]:[['earned',true,automatic,true]]);
      assert.equal(h.root.hidden,automatic===null);assert.deepEqual(h.busy,automatic===null?[true,false]:[true]);
      assert.equal(h.toasts.includes('practice.cards.earned'),automatic===null);
      assert.equal(h.sent.filter(x=>x[0]==='issue').length,1);
      assert.equal(h.sent.filter(x=>x[0]==='prepare').length,1);
      if(automatic!==null){await h.change('queue');assert.equal(h.unmounts(),0);assert.equal(h.root.hidden,false)}
    }
    { // A pending choice is not confirmed. It must not cancel an opening already in progress.
      const h=await panel('auto',delay),p=h.issue();await h.seen.done;
      const ack=gate(),choice=h.change('queue',ack);h.resume.release();await p;
      assert.deepEqual(h.opened,[['earned',true,true,true]]);ack.release();await choice;
      assert.equal(h.unmounts(),0);assert.equal(h.root.hidden,false);
    }
    for(const action of ['close','song','new-card']){
      const h=await panel('auto',delay),p=h.issue();await h.seen.done;
      await h.change('queue');
      if(action==='new-card')await h.api.show({page:'play',id:'clicked',auto:false});
      else if(action==='close')h.api.close();else h.api.playbackStarted();
      h.resume.release();await p;
      assert.deepEqual(h.opened,action==='new-card'?[['clicked',true,false,true]]:[]);
      assert.deepEqual(h.busy,action==='new-card'?[true]:[true,false]);
      assert.equal(h.toasts.includes('practice.cards.earned'),false);
    }
  }
});

test('manual streamer presentation matches the OBS emergency cut and restarts on the first explicit click', async () => {
  const fs=require('node:fs'), vm=require('node:vm');
  const read=p=>fs.readFileSync(require.resolve(p),'utf8');
  const root=Object.assign(new EventEmitter(),{hidden:true,addEventListener(){}}), nodes=new Map();
  const button=Object.assign(new EventEmitter(),{setAttribute(k,v){this[k]=v;},addEventListener(k,fn){this.on(k,fn);}});
  nodes.set('pc-enabled',{addEventListener(){}});nodes.set('pc-theatre',root);nodes.set('pc-theatre-obs',button);
  const hooks=new EventEmitter(), panel=Object.assign(new EventEmitter(),{id:'fixture',clientType:'controller'}), out=[];
  panel.on('practice-card:relay-ended',id=>hooks.emit('practice-card:relay-ended',id));
  const io={emit:(e,...v)=>hooks.emit(e,...v),to:room=>({emit:(e,d)=>{if(room===ROOM&&e===EVENT)out.push(d.message);}})};
  let online=true,enabledAtServer=true,opening;
  const settings={obs:true,enabled:true}, store=()=>({summary:()=>({settings:{...settings,obs:enabledAtServer},profiles:[]}),get:id=>({id,spec:{score:90}})});
  const ctx={playState:{}};const shows=attachShows(io,ctx,{},store,()=>({host(){},tick(){}}));
  shows.connect(Object.assign(new EventEmitter(),{id:'obs-source'})); // A manual show needs a connected OBS source.
  registerPracticeCards(io,panel,store,shows);require('../server/routes/handlers/playback')(io,panel,ctx);
  const SocketClient={connected:()=>online,on:(k,cb)=>hooks.on(k,cb),send:(k,p)=>panel.emit(k,p),
    sendWithCallback:(k,p,ack)=>panel.emit(k,p,ack)};
  let n=0;
  const actual=read('../public/vendor/practice-cards/card-engine.js');
  const fn=actual.slice(actual.indexOf('  function startInspectRelay('),actual.indexOf('  function announce(',actual.indexOf('  function startInspectRelay(')));
  const engine=vm.runInNewContext("let session='',isObsMode=false,hostMode='theatre',backSide=false,lastMove,lastTilt,drawTime=0,theatreCallbacks;"+
    "const buildRelayStartPayload=rec=>({id:rec.official,play:false});"+fn+
    "({isRelaying,startInspectRelay,stopRelay,init:async()=>{},unmountPreview(){},getSound:()=>false,"+
    "mountTheatre(refs,cb){theatreCallbacks=cb},unpackCard:async c=>({official:c.id,spec:c.spec}),"+
    "openInTheatre:async function(rec,o){const wait=load();if(wait){await wait;if(o.relayObs){session=crypto.randomUUID();emitRelay('start',{id:rec.official});}}theatreCallbacks.onState('focus',rec,false);}})",
    {load:()=>opening?.promise,performance,crypto:{randomUUID:()=>String(++n)}});
  const window={PracticeCardEngine:engine,addEventListener(){}};
  const document={getElementById:id=>nodes.get(id)||null,addEventListener(){}};
  vm.runInNewContext(read('../public/js/app-practice-cards.js'),{window,document,SocketClient,clearTimeout,setTimeout});
  await new Promise(r=>setImmediate(r));
  await window.PracticeCards.show({page:'play',id:'card'});
  const messages=()=>out.map(m=>m.kind);
  button.emit('click');assert.equal(button['aria-pressed'],'true');assert.deepEqual(messages(),['start']);
  panel.emit('emergency:hide');assert.deepEqual(messages(),['start','stop']);
  assert.equal(button['aria-pressed'],'false','do not tell the host their card is still being shown');
  assert.equal(root.hidden,false,'keep the local card open');
  assert.equal(button.disabled,true);button.emit('click');assert.deepEqual(messages(),['start','stop']);
  panel.emit('emergency:show');assert.deepEqual(messages(),['start','stop'],'never automatically re-show');
  button.emit('click');assert.deepEqual(messages(),['start','stop','start']);
  assert.notEqual(out[0].session,out[2].session);
  // Old owner feedback cannot cancel the new projection.
  hooks.emit('practice-card:relay-ended',out[0].session);assert.equal(button['aria-pressed'],'true');
  const other=Object.assign(new EventEmitter(),{id:'second-host',clientType:'controller'});
  registerPracticeCards(io,other,store,shows);relay(other,{kind:'start',id:'card',session:'other'});
  assert.equal(button['aria-pressed'],'false','server takeover ends only the old host projection');
  enabledAtServer=false;button.emit('click');
  assert.equal(button['aria-pressed'],'false','server rejection corrects the panel');
  enabledAtServer=true;button.emit('click');assert.equal(button['aria-pressed'],'true');
  panel.emit('disconnect');online=false;hooks.emit('connection-change',false);
  assert.equal(button.disabled,true);assert.equal(button['aria-pressed'],'false');
  const before=out.length;online=true;hooks.emit('connection-change',true);await new Promise(r=>setImmediate(r));
  assert.equal(button.disabled,false);assert.equal(out.length,before,'no auto-replay on reconnect');
  // Allow the application to begin a slow auto reveal, then hide and restore before the renderer emits its start.
  opening=Promise.withResolvers();
  const slow=window.PracticeCards.show({page:'play',id:'card'});await new Promise(r=>setImmediate(r));
  panel.emit('emergency:hide');panel.emit('emergency:show');opening.resolve();await slow;
  assert.equal(out.length,before,'do not send an automatic reveal that crossed a cut');
  assert.equal(button['aria-pressed'],'false');button.emit('click');
  assert.equal(out.at(-1).kind,'start','fresh explicit request still works');
});
