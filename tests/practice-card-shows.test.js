'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createCardShows } = require('../server/services/practice-card-shows');
const { attachShows, registerPracticeCards } = require('../server/routes/practice-cards');
const { EventEmitter } = require('node:events');
const card = mint => ({ spec: { source: 'audience', sample: false, mintId: mint.repeat(32), grade: 'UR', song: '夜行頻率' } });
const request = (userId = '1', extra = {}) => ({ userId, channelId: '42', source: 'chat', displayName: '小海豚', code: 'ABCD2345', ...extra });
function fixture(extra = {}) {
  const state = { playing: false, online: true, owner: 'twitch:42', t: 1000, live: null, ...extra.state };
  const starts = [], stops = [], visible = [], calls = [];
  const manager = createCardShows({
    initial: { ...extra.settings, enabled: true, confirm: extra.confirm ?? false }, save: extra.save,
    now: () => state.t, schedule: () => null, cancel() {},
    stream: () => state.live, journal: extra.journal, reload: extra.reload,
    playing: () => state.playing, online: () => state.online, owner: () => state.owner,
    redeem: code => { calls.push(code); return extra.redeem ? extra.redeem(code) : card('1'); },
    present: (show, ready) => starts.push({ ...show, ready }), stop: session => stops.push(session),
    readyToShow: s => visible.push(s),
  });
  const advance = ms => { state.t += ms; manager.tick(); };
  return { manager, state, starts, stops, visible, calls, advance };
}

function queueFile(t) {
  const fs = require('node:fs');
  const path = require('node:path');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'cards-queue-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  return require('../server/services/json-store').createJsonStore({
    file: path.join(dir, 'queue.json'), mode: 0o600, retainPreviousBackup: false,
  });
}

test('an in-flight viewer code survives only presentation settings and uses the latest show at dequeue', async () => {
  for (const [source,patch] of [['chat',{sound:true}],['points',{mode:'grand'}],['chat',{mode:'light',sound:true}],['points',{sound:false}]]) {
    let release;
    const decisions=[];
    const f=fixture({settings:{trigger:'both'},state:{playing:true},redeem:()=>new Promise(r=>{release=r})});
    const {manager:m,starts,calls,state,advance}=f;
    const pending=m.submit(request('1',{source,settle:ok=>decisions.push(ok)}));
    m.update(patch);release(card('1'));
    assert.deepEqual(await pending,{ok:true});assert.equal(calls.length,1);
    assert.equal(m.snapshot().queue.length,1);assert.equal(starts.length,0);
    m.update({mode:'grand',sound:true});state.playing=false;m.tick();advance(2000);
    assert.equal(starts.length,1);assert.equal(starts[0].duration,12000);
    assert.equal(starts[0].settings.mode,'grand');assert.equal(starts[0].settings.sound,true);
    starts[0].ready();m.update({mode:'light',sound:false});advance(5000);
    assert.ok(m.snapshot().active,'a running show keeps its original duration');advance(7000);
    await Promise.resolve();assert.equal(m.snapshot().active,null);assert.deepEqual(decisions,[true]);assert.equal(calls.length,1);
    await m.dispose();
  }
  for (const change of [m=>m.update({mode:'grand',confirm:true}),m=>m.update({sound:true,minGrade:'LR'}),
    m=>m.update({mode:'light',enabled:false}),m=>m.update({sound:true,maxQueue:1}),m=>m.action({action:'clear'}),
    m=>m.action({action:'pause'}),(m,state)=>{state.owner='twitch:77';m.tick();}]) {
    let release;const f=fixture({redeem:()=>new Promise(r=>{release=r})});
    const pending=f.manager.submit(request());f.manager.update({sound:true});change(f.manager,f.state);release(card('1'));
    assert.equal((await pending).ok,false);assert.equal(f.calls.length,1);assert.equal(f.starts.length,0);
    assert.equal(f.manager.snapshot().queue.length,0);await f.manager.dispose();
  }
  for (const fail of ['return','throw']) {
    let release;const f=fixture({save:()=>{if(fail==='throw')throw Error('disk');return false;},
      redeem:()=>new Promise(r=>{release=r})});
    const pending=f.manager.submit(request());
    assert.throws(()=>f.manager.update({sound:true}));release(card('1'));assert.deepEqual(await pending,{ok:true});
    assert.equal(f.starts.length,1);assert.equal(f.starts[0].settings.sound,false);await f.manager.dispose();
  }
  for (const answer of [false,'error']) {
    let finish;const f=fixture({redeem:()=>new Promise((ok,no)=>{finish=()=>answer==='error'?no(Error('offline')):ok(false)})});
    const pending=f.manager.submit(request());f.manager.update({mode:'grand'});finish();
    assert.equal((await pending).ok,false);assert.equal(f.starts.length,0);assert.equal(f.calls.length,1);await f.manager.dispose();
  }
});
test('restart restores active chat first and keeps approvals and playback gates without redeeming again', async t => {
  const journal = queueFile(t);
  const state = {live: 300};
  let mint = 0;
  const a = fixture({journal, state, confirm: true, redeem: () => ({
    ...card(String(++mint)), portrait: {assetId:'local-only'}, token:'secret',
  })});
  await a.manager.submit(request('1234567898765'));
  await a.manager.submit(request('2'));
  a.manager.action({action:'approve', id:a.manager.snapshot().queue[1].id});
  a.starts[0].ready();
  await a.manager.dispose();
  const disk = JSON.stringify(journal.load());
  assert.doesNotMatch(disk, /1234567898765|ABCD2345|local-only|secret/);
  const reloads = [];
  const b = fixture({journal, state: {...state, owner:null}, confirm:true, reload: data => { reloads.push(data); return data; }});
  assert.equal(b.manager.snapshot().queue.length, 0);
  b.advance(30000);
  b.state.owner = 'twitch:42';
  b.manager.tick();
  assert.equal(b.manager.snapshot().recovered,true);
  assert.equal(b.manager.snapshot().paused,true);
  assert.deepEqual(b.manager.snapshot().queue.map(x=>x.approved), [true,false]);
  assert.deepEqual(reloads.map(item => item.art),[true,true]);
  assert.equal(b.starts.length,0);
  b.state.playing = true;
  b.manager.action({action:'resume'});
  b.advance(4000);
  b.state.playing = false;
  b.manager.host('a',true);
  b.advance(4000);
  b.manager.host('a',false);
  b.advance(1999);
  assert.equal(b.starts.length,0);
  b.advance(1);
  assert.equal(b.starts[0].card.spec.mintId,'2'.repeat(32));
  b.starts[0].ready();
  b.advance(7000);
  b.advance(16000);
  assert.equal(b.starts.length,1);
  assert.equal(b.calls.length,0);
});

test('abrupt restart keeps personal, global and per-card limits, but never replays point requests', async t => {
  const journal = queueFile(t);
  const settings = {trigger:'both'};
  let mint=0;
  const a = fixture({journal, settings, redeem:()=>card(String(++mint))});
  await a.manager.submit(request('1'));
  a.starts[0].ready();
  await a.manager.submit(request('2',{source:'points', displayName:'point-only'}));
  a.advance(7000);
  assert.doesNotMatch(JSON.stringify(journal.load()), /point-only/);
  const b = fixture({journal, settings, state: {t:a.state.t+1000}});
  assert.deepEqual(b.manager.snapshot().queue,[]);
  assert.equal(b.manager.snapshot().reason,'cooldown');
  b.advance(15000);
  assert.equal((await b.manager.submit(request('1'))).reason,'cooldown');
  assert.equal((await b.manager.submit(request('3'))).reason,'shown');
  assert.equal(b.starts.length,0);
});

test('stale, unbound, wrong channel, changed stream and disabled queues cannot leak or play', async t => {
  for (const op of ['expired','other','different-stream','disabled','removed','live-ended','missing-art']) {
    const journal = queueFile(t);
    const a = fixture({journal,state:{live:100}});
    await a.manager.submit(request());
    const b = fixture({journal,state:{owner:null,live:100},reload: data => {
      if (op==='missing-art') throw Error('gone');
      return data;
    }});
    if (op==='disabled') b.manager.update({enabled:false});
    if (op==='removed') b.manager.action({action:'clear'});
    if (op==='expired') b.advance(900000);
    if (op==='different-stream') b.state.live = 110;
    b.state.owner = op==='other' ? 'twitch:43' : 'twitch:42';
    b.manager.tick();
    if (op==='live-ended') b.state.live=null;
    b.advance(3000);
    assert.deepEqual(b.manager.snapshot().queue,[],op);
    assert.equal(b.starts.length,0,op);
    assert.equal(journal.load()?.items.length || 0,0,op);
  }
});

test('auto admission waits through a long song, results, host opening and two full seconds of quiet', async () => {
  const { manager: m, state, starts, advance } = fixture();
  state.playing = true;
  assert.ok((await m.submit(request())).ok);
  advance(600000);
  m.result();
  state.playing = false;
  advance(300);
  advance(2100);
  assert.equal(starts.length, 0);
  m.host('controller', true);
  advance(30000);
  assert.equal(starts.length, 0);
  m.host('controller', false);
  advance(1999);
  assert.equal(starts.length, 0);
  advance(1);
  assert.equal(starts.length, 1);
  assert.equal(starts[0].duration, 7000);
});

test('song starting during OBS load or display preempts, ignores stale ACK, preserves the same item and fulfills once', async () => {
  const { manager: m, starts, state, stops, visible, advance, calls } = fixture();
  const decisions = [];
  await m.submit(request('1',{ source:'chat', settle: ok => decisions.push(ok) }));
  const id = m.snapshot().active.id;
  state.playing = true;
  m.tick();
  starts[0].ready();
  assert.deepEqual(visible, []);
  assert.equal(m.snapshot().queue[0].id, id);
  state.playing = false;
  m.tick(); advance(2000);
  starts[1].ready();
  advance(3000);
  state.playing = true;
  m.tick();
  assert.equal(stops.length, 2);
  assert.deepEqual(decisions, []);
  state.playing = false;
  m.tick(); advance(2000);
  starts[2].ready();
  advance(7000);
  await Promise.resolve();
  assert.deepEqual(decisions, [true]);
  assert.equal(calls.length, 1);
  assert.equal(m.snapshot().reason, 'cooldown');
  assert.equal((await m.submit(request('2'))).reason, 'cooldown');
  advance(15000);
  assert.equal((await m.submit(request('2'))).reason, 'shown');
});

test('manual approval cannot override a pause or a missing source, clear refunds, identity changes cancel admission', async () => {
  const { manager:m, starts, state, advance } = fixture({confirm:true});
  const decisions = [];
  await m.submit(request('1',{settle: ok => decisions.push(ok)}));
  const id = m.snapshot().queue[0].id;
  m.action({action:'pause'});
  m.action({action:'approve',id});
  advance(10000);
  state.online = false;
  m.action({action:'resume'});
  assert.equal(starts.length,0);
  state.online = true;
  m.tick();
  starts[0].ready();
  state.online = false;
  m.tick();
  assert.equal(m.snapshot().queue[0].id,id);
  m.action({action:'clear'});
  await Promise.resolve();
  assert.deepEqual(decisions,[false]);
  await m.submit(request('2'));
  state.owner = 'twitch:77';
  m.tick();
  assert.equal(m.snapshot().queue.length,0);
});

test('local controls limit spam before redemption, pending reservations and clear are race safe', async () => {
  let release;
  const { manager:m, calls } = fixture({settings:{maxQueue:1,subOnly:true}, redeem: () => new Promise(fn => { release=fn; })});
  for (const patch of [{channelId:'9'}, {source:'points'}, {code:'TOOSHORT'}, {subscriber:false}]) {
    assert.equal((await m.submit(request('1',{subscriber:true,...patch}))).ok,false);
  }
  assert.equal(calls.length,0);
  const first=m.submit(request('1',{subscriber:true}));
  assert.equal((await m.submit(request('2',{subscriber:true,code:'BCDE2345'}))).reason,'full');
  m.action({action:'clear'});
  release(card('1'));
  assert.equal((await first).ok,false);
  assert.equal(calls.length,1);
  assert.equal(m.snapshot().active,null);
  m.update({enabled:false});
  assert.equal((await m.submit(request())).ok,false);
});

function sourceHandoff(t) {
  const stops = [], settled = [], state = { now: 1000, redemptions: 0 };
  const io = { to: () => ({ emit(_event, data) {
    if (data.type === 'card-show' && data.message.kind === 'stop') stops.push(data.message.session);
  } }) };
  const ctx = {playState:{}};
  const local = {get:()=>({id:'fixture',spec:{score:98}}),showCard:x=>x,summary:()=>({settings:{obs:true}})};
  const shows = attachShows(io, ctx, {
    owner: () => 'twitch:42', redeem: async () => { state.redemptions++; return card('1'); },
  }, () => local, deps =>
    createCardShows({ ...deps, initial:{enabled:true,confirm:false,trigger:'both'},
      now:()=>state.now, schedule:()=>null, cancel() {} }));
  t.after(()=>shows.dispose());
  const source = () => ({ starts:[], visible:[], timeout() { return this; }, emit(_event, {message}, ack) {
    if (message.kind === 'start') this.starts.push({session:message.session,ack});
    if (message.kind === 'present') this.visible.push(message.session);
  } });
  const submit = () => shows.submit(request('1', {source:'points',settle:ok=>settled.push(ok)}));
  return { shows, state, stops, settled, source, submit, ctx, io, local };
}

for (const newFirst of [false,true]) test('one unshown request survives OBS replacement; newcomer first: '+newFirst, async t => {
  const { shows, state, stops, settled, source, submit } = sourceHandoff(t);
  const a = source(), b = source();
  shows.connect(a);
  assert.equal((await submit()).ok,true);
  const id = shows.snapshot().active.id, old = a.starts[0];
  state.now += 15000;
  if (newFirst) shows.connect(b);
  assert.equal(b.starts.length,0);
  shows.disconnect(a);
  if (!newFirst) shows.connect(b);
  assert.equal(shows.snapshot().active.id,id);
  assert.equal(b.starts.length,1);
  const fresh = b.starts[0];
  assert.notEqual(fresh.session,old.session);
  assert.deepEqual(stops,[old.session]);
  old.ack(null,true);
  shows.disconnect(a); // repeated departure and the old deadline must not stop B
  state.now += 5001;
  shows.tick();
  assert.equal(shows.snapshot().paused,false);
  assert.deepEqual(b.visible,[]);
  fresh.ack(null,true);
  old.ack(null,true);
  assert.deepEqual(a.visible,[]);
  assert.deepEqual(b.visible,[fresh.session]);
  state.now += 7000;
  shows.tick();
  await Promise.resolve();
  assert.equal(shows.snapshot().active,null);
  assert.deepEqual(stops,[old.session,fresh.session]);
  assert.equal(shows.countShows(0,state.now+1),1);
  assert.equal(state.redemptions,1);
  assert.deepEqual(settled,[true]);
});

test('a remaining original loader or visible source keeps its session despite socket churn', async t => {
  for (const visible of [false,true]) {
    const { shows, stops, source, submit } = sourceHandoff(t);
    const a = source(), b = source(), c = source();
    shows.connect(a); shows.connect(c);
    await submit();
    const old = a.starts[0];
    if (visible) { c.starts[0].ack(null,true); old.ack(null,true); }
    shows.connect(b); shows.disconnect(a);
    shows.disconnect(b); shows.connect(b); shows.tick();
    old.ack(null,true);
    if (!visible) c.starts[0].ack(null,true);
    assert.deepEqual(c.visible,[old.session]);
    assert.equal(c.starts.length,1);
    assert.equal(b.starts.length,0);
    assert.deepEqual(stops,[]);
  }
});

test('losing the pending source does not bypass manual pause or the original load deadline', async t => {
  for (const mode of ['pause','still-connected','at-deadline']) {
    const { shows, state, source, submit, settled } = sourceHandoff(t);
    const a = source(), b = source();
    shows.connect(a); await submit(); shows.connect(b);
    if (mode === 'pause') shows.action({action:'pause'});
    else state.now += 20000;
    if (mode !== 'still-connected') shows.disconnect(a);
    shows.tick();
    a.starts[0].ack(null,true);
    assert.equal(shows.snapshot().paused,true);
    assert.equal(shows.snapshot().queue.length,1);
    assert.equal(b.starts.length,0);
    assert.deepEqual(settled,[]);
  }
});

test('real app-state pause boundary, standby transition and OBS readiness are enforced server side', async t => {
  const io = { to: () => ({emit() {}}) };
  const ctx = {playState:{currentTrack:{id:'1'},isPlaying:true,currentTrackStarted:true}};
  let clock=1000;
  const s = attachShows(io, ctx, {owner:()=> 'twitch:42', redeem:async()=>card('1')},()=>({showCard:x=>x,summary:()=>({settings:{}})}), deps =>
    createCardShows({...deps, now:()=>clock, schedule:()=>null, cancel() {}}));
  t.after(()=>s.dispose());
  const callbacks = [];
  const obs = {timeout() { return this; },emit(_key,_data,cb) { if (cb) callbacks.push(cb); }};
  s.connect(obs);
  assert.equal(s.snapshot().bound,true);
  const socket = Object.assign(new EventEmitter(),{clientType:'practice-overlay',readOnly:true});
  registerPracticeCards(io,socket,()=>({}),s);
  assert.equal(socket.listenerCount('practice-card:show-action'),0);
  assert.equal(socket.listenerCount('practice-card:show-reward'),0);
  assert.equal(s.snapshot().reason,'disabled');
  s.update({enabled:true,confirm:false});
  await s.submit(request());
  ctx.playState.isPlaying=false;
  s.tick();
  clock+=900000;
  s.tick();
  assert.equal(s.snapshot().reason,'singing');
  assert.equal(callbacks.length,0);
  ctx.playState.currentTrackStarted=false;
  s.tick();
  clock+=2000;
  s.tick();
  assert.equal(callbacks.length,1);
  callbacks[0](null,true);
  assert.equal(s.snapshot().reason,'playing');
  s.disconnect(obs);
  assert.equal(s.snapshot().queue.length,1);
  assert.equal(s.snapshot().reason,'offline');
});

test('the control room waits for this OBS load before reporting the audience card on air', async t => {
  const events = [], sent = [], loads = [];
  let clock = 1000, mint = 0, writes = 0;
  const io = { to: room => ({emit: (name, data) => events.push({room, name, data})}) };
  const states = () => events.filter(e => e.name === 'practice-card:shows').map(e => e.data);
  const store = () => ({showCard: x => x, summary: () => ({settings:{}})});
  const shows = attachShows(io, {playState:{}}, {owner: () => 'twitch:42', redeem: () => card(String(++mint))}, store, deps =>
    createCardShows({...deps, initial:{enabled:true, confirm:false, globalSeconds:0, personalSeconds:0, once:false},
      now:() => clock, schedule:() => null, cancel() {},
      journal:{load:() => null, save() { writes++; return true; }, remove:() => true}}));
  t.after(() => shows.dispose());
  const source = { timeout() { return this; }, emit(_, data, cb) { sent.push(data.message); if (cb) loads.push(cb); } };
  let detachedAck;
  const other = {timeout() { return this; }, emit(_, _data, cb) { if (cb) detachedAck = cb; }};
  shows.connect(source);
  shows.connect(other);
  const panel = () => {
    const socket = Object.assign(new EventEmitter(), {clientType:'controller'});
    registerPracticeCards(io, socket, store, shows);
    return (op, input = {}) => {
      let reply;
      socket.emit('practice-card:' + op, input, result => { reply = result; });
      assert.equal(reply?.ok, true);
      return reply.data;
    };
  };
  const read = panel(), count = () => sent.filter(m => m.kind === 'present').length;
  assert.ok((await shows.submit(request('1'))).ok);
  const a = read('show-state').active;
  assert.equal(a.awaitingObs, true);
  assert.equal(shows.snapshot().active.awaitingObs, undefined);
  assert.equal(read('show-update', {sound:true}).active.awaitingObs, true);
  assert.equal(panel()('show-state').active.awaitingObs, true); // Reopened controller.
  assert.ok((await shows.submit(request('2'))).ok);
  shows.disconnect(other);
  detachedAck(null, true);
  loads[0](null, false);
  clock += 19999;
  shows.tick();
  assert.equal(states().at(-1).active.awaitingObs, true);
  assert.equal(count(), 0);
  const before = states().length, saved = writes;
  loads[0](null, true);
  assert.equal(states().length, before + 1);
  assert.equal(states().at(-1).active.id, a.id);
  assert.equal(states().at(-1).active.awaitingObs, undefined);
  assert.equal(count(), 1);
  assert.equal(writes, saved);
  loads[0](null, true); // A repeated callback must not notify the panel twice.
  assert.equal(states().length, before + 1);

  clock += 7000;
  shows.tick();
  const b = read('show-state').active;
  assert.notEqual(b.id, a.id);
  assert.equal(b.awaitingObs, true);
  const bPending = states().length, presented = count();
  loads[0](null, true);
  assert.equal(states().length, bPending);
  assert.equal(count(), presented);
  loads[1](null, true);
  assert.equal(states().at(-1).active.awaitingObs, undefined);
  assert.equal(count(), presented + 1);
  read('show-action', {action:'stop', id:b.id});

  assert.ok((await shows.submit(request('3'))).ok);
  clock += 20000;
  shows.tick();
  assert.equal(states().at(-1).paused, true);
  assert.equal(states().at(-1).active, null);
  const stale = states().length, stalePresent = count();
  loads[2](null, true);
  assert.equal(states().length, stale);
  assert.equal(count(), stalePresent);
  assert.equal(read('show-action', {action:'resume'}).active.awaitingObs, true);
  read('show-action', {action:'stop', id:read('show-state').active.id});
  loads[3](null, true);
  assert.equal(read('show-state').active, null);
  assert.equal(count(), stalePresent);
  assert.ok(events.filter(e => e.name === 'practice-card:shows').every(e => e.room === require('../server/utils/socket-broadcast').CONTROL_ROOM));
  assert.ok(sent.every(m => !Object.hasOwn(m, 'awaitingObs')));
});

test('audience cards follow the shared OBS layout while queued, loading and on screen', async t => {
  const sent = [];
  const io = { to: () => ({ emit(_event, data) { if (data.type === 'card-show') sent.push(data.message); } }) };
  const ctx = { playState: { isPlaying: true } };
  const settings = { obs: false, obsX: 12, obsY: 6, obsScale: 90 };
  const store = () => ({ showCard:x=>x, summary:()=>({settings}), update:patch=>Object.assign(settings, patch) });
  let clock = 1000, ready;
  const shows = attachShows(io, ctx, {owner:()=> 'twitch:42', redeem:async()=>card('1')}, store, deps =>
    createCardShows({ ...deps, initial:{ enabled:true, confirm:false, x:25, y:0, scale:76 },
      now:()=>clock, schedule:()=>null, cancel() {} }));
  t.after(()=>shows.dispose());
  shows.connect({ timeout() { return this; }, emit(_event, data, cb) {
    sent.push(data.message);
    if (cb) ready = cb;
  } });
  const panel = Object.assign(new EventEmitter(), {clientType:'controller'});
  registerPracticeCards(io,panel,store,shows);
  const update = patch => panel.emit('practice-card:update', patch, result=>assert.ok(result.ok));
  await shows.submit(request());
  shows.update({ x:30, y:9, scale:50 });
  assert.equal(shows.settings().x, undefined);
  update({obsX:-22.5,obsY:7.5,obsScale:84});
  assert.equal(sent.length,0);
  ctx.playState.isPlaying = false;
  shows.tick();
  clock += 2000;
  shows.tick();
  const { session, layout } = sent[0];
  assert.deepEqual(layout,{ x:-22.5, y:7.5, scale:84 });
  update({obsX:9.5});
  assert.deepEqual(sent.at(-1),{kind:'layout',session,layout:{x:9.5,y:7.5,scale:84}});
  ready(null,true);
  assert.equal(sent.at(-1).kind,'present');
  update({obs:true,obsScale:112,obsY:-11});
  assert.deepEqual(sent.at(-1),{kind:'layout',session,layout:{x:9.5,y:-11,scale:112}});
  assert.equal(sent.filter(x=>x.kind==='start').length,1);
  shows.action({action:'stop',id:shows.snapshot().active.id});
  update({obsX:0});
  assert.equal(sent.at(-1).kind,'stop');
});

test('hide invalidates both first and late OBS acknowledgments; paid card can finish once in a fresh session', async t => {
  for (const alreadyVisible of [false,true]) {
    const {shows,ctx,state,stops,settled,source,submit} = sourceHandoff(t);
    const a = source(), late = source();
    shows.connect(a); shows.connect(late);
    assert.equal((await submit()).ok, true);
    const first = a.starts[0], other = late.starts[0];
    if (alreadyVisible) first.ack(null,true);
    const panel = new EventEmitter();
    require('../server/routes/handlers/playback')({emit(){}}, panel, ctx);
    panel.emit('emergency:hide');
    first.ack(null,true); other.ack(null,true);
    assert.deepEqual(late.visible,[]);
    assert.deepEqual(a.visible, alreadyVisible?[first.session]:[]);
    assert.deepEqual(stops,[first.session]);
    assert.equal(shows.snapshot().queue.length,1);
    assert.deepEqual(settled,[]);
    panel.emit('emergency:show');
    shows.tick(); state.now+=1999; shows.tick(); assert.equal(a.starts.length,1);
    state.now++; shows.tick(); const fresh=a.starts[1]; assert.notEqual(fresh.session,first.session);
    other.ack(null,true); assert.deepEqual(late.visible,[]);
    fresh.ack(null,true); assert.equal(a.visible.at(-1),fresh.session);
    state.now+=7000; shows.tick(); await Promise.resolve();
    assert.deepEqual(settled,[true]); assert.equal(state.redemptions,1);
  }
});

test('a host presentation releases the audience stage when its last original OBS source leaves', async t=>{
  for (const order of ['new-first','old-first','offline-start','two-originals','local-theatre','layout-test']) {
    const f=sourceHandoff(t), {shows,state,source,submit,io,local}=f;
    const a=source(), b=source(), c=source();
    const room=new Set(), delivered=new Map([[a,[]],[b,[]],[c,[]]]);
    const originalTo=io.to;
    io.to=key=>({emit(e,data){
      originalTo(key).emit(e,data);
      if(key===require('../server/services/practice-overlay').ROOM && data.type==='card-show')
        for(const s of room) delivered.get(s).push(data.message);
    }});
    const connect=s=>{room.add(s);shows.connect(s);}, disconnect=s=>{room.delete(s);shows.disconnect(s);};
    const panel=Object.assign(new EventEmitter(),{id:'host',clientType:'controller'});
    registerPracticeCards(io,panel,()=>local,shows);
    if(order!=='offline-start')connect(a);
    if(order==='two-originals')connect(c);
    const session='host-manual';
    const ended=[];
    panel.on('practice-card:layout-ended',s=>ended.push(s));
    if(order==='local-theatre') panel.emit('practice-card:host-busy',true);
    if(order==='layout-test') panel.emit('practice-card:layout-test',{session,spec:{sample:true,score:98,stats:[98,98,98]}},r=>assert.equal(r.data,'sent'));
    else panel.emit('practice-card:relay',{kind:'start',session,id:'fixture',play:false});
    assert.equal(delivered.get(a).some(m=>m.kind==='start'&&m.session===session),order!=='offline-start');
    assert.equal((await submit()).ok,true);
    if(['new-first','two-originals','local-theatre','layout-test'].includes(order))connect(b);
    if(order!=='offline-start')disconnect(a);
    if(order==='two-originals'){
      state.now+=60000;shows.tick();
      assert.equal(shows.snapshot().reason,'host','keep the show while a real recipient remains');
      assert.deepEqual(c.starts,[]);assert.deepEqual(b.starts,[]);
      disconnect(c);
    }
    if(order==='old-first'||order==='offline-start')connect(b);
    shows.disconnect(a); // repeated departure cannot consume a viewer or create a new show
    if(order==='local-theatre'){
      state.now+=60000;shows.tick();assert.equal(shows.snapshot().reason,'host');
      assert.equal(b.starts.length,0,'an independent local performance still owns its own hold');
      panel.emit('practice-card:host-busy',false);
    }
    if(!b.starts.length){state.now+=2001;shows.tick();}
    assert.equal(delivered.get(b).some(m=>m.kind==='start'&&m.session===session),false,'no old host replay');
    assert.deepEqual(ended,order==='layout-test'?[session]:[]);
    assert.equal(b.starts.length,1,order);
    const viewer=b.starts[0];assert.notEqual(viewer.session,session);
    assert.equal(state.redemptions,1); assert.deepEqual(f.settled,[]);
    viewer.ack(null,true); state.now+=7000;shows.tick();await Promise.resolve();
    assert.deepEqual(f.settled,[true]);assert.equal(shows.countShows(0,state.now+1),1);
    assert.equal(f.stops.filter(x=>x===session).length,order==='offline-start'?0:1);
  }
});
