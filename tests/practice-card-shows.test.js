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

test('only unsaved card commands and reward suggestions follow the desktop language in all six locales', async t => {
  const { getDefaults } = require('../public/js/twitch-request-settings');
  const registerLocales = require('../server/routes/handlers/obs-locale');
  const { readShowCode } = require('../server/services/practice-card-command');
  const ctx = { playState: { panelLocale:'zh-TW', obsLocale:'en', twitchRequestSettings:getDefaults() }, persistState(){} };
  const io = { to: () => ({emit(){}}), emit(){} };
  let saved = {}, writes = 0;
  const panel = Object.assign(new EventEmitter(), { clientType:'controller' });
  const load = () => attachShows(io,ctx,{owner:()=>null},()=>({}),deps=>createCardShows({
    ...deps, initial:saved, save(next){ saved = next; writes++; }, schedule:()=>null, cancel(){} }));
  const shows = load();
  t.after(()=>shows.dispose());
  registerLocales(io, panel, ctx, shows.refreshDefaults);
  const locales = { 'zh-TW':'!秀卡', en:'!showcard', ja:'!カード', ko:'!카드', 'zh-CN':'!晒卡', es:'!carta' };
  const names = new Set();
  for (const [locale,command] of Object.entries(locales)) {
    panel.emit('obs-locale:panel',{locale});
    const state = shows.snapshot();
    assert.equal(state.customChatCommand, false);
    assert.equal(state.settings.chatCommand, command);
    assert.equal(state.defaultChatCommand, command);
    assert.equal(readShowCode(command+' abcd2345', shows.settings().chatCommand),'ABCD2345');
    assert.equal(readShowCode('!秀卡 ABCD2345',command),'ABCD2345');
    names.add(state.settings.rewardTitle);
  }
  assert.equal(names.size, 6);
  assert.equal(writes,0);
  shows.update({ sound:true });
  assert.equal(saved.chatCommand,'');
  assert.equal(saved.rewardTitle,'');
  shows.update({ chatCommand:'!Álbum', rewardTitle:'My card' });
  for (const [locale,command] of Object.entries(locales)) {
    panel.emit('obs-locale:panel',{locale});
    assert.equal(shows.snapshot().defaultChatCommand, command);
    assert.equal(shows.settings().chatCommand, '!Álbum');
    assert.equal(shows.settings().rewardTitle, 'My card');
    assert.equal(shows.snapshot().customChatCommand,true);
  }
  const restored = load();
  t.after(()=>restored.dispose());
  assert.equal(restored.settings().chatCommand,'!Álbum');
  assert.equal(restored.update({chatCommand:''}).settings.chatCommand,'!carta');
  assert.equal(restored.snapshot().customChatCommand,false);
  assert.equal(restored.settings().rewardTitle,'My card');
  ctx.playState.twitchRequestSettings.commands.request.aliases.push('!carta');
  restored.refreshDefaults();
  assert.equal(restored.settings().chatCommand,'!秀卡');
});

test('chat command persists through the controller only, with localized validation and two-way command conflicts', async t => {
  const requests = require('../public/js/twitch-request-settings');
  const registerTwitch = require('../server/routes/handlers/twitch');
  const rules = requests.getDefaults();
  rules.commands.request.aliases = ['!pedir'];
  rules.customCommands = [requests.normalizeCustomCommand({ id:'custom', command:'!lista', enabled:false,
    aliases:['!álbum'], template:'Hola' })];
  const ctx = { playState: { panelLocale:'es', twitchRequestSettings: rules }, persistState: callback => callback({ok:true}) };
  const io = { to: () => ({emit(){}}), emit(){} };
  let saved = { enabled:true, confirm:true }, writes = 0;
  const install = initial => attachShows(io,ctx,{owner:()=>null},()=>({}),deps=>createCardShows({
    ...deps, initial, save(next){ saved = next; writes++; }, schedule:()=>null, cancel(){} }));
  const shows = install(saved);
  t.after(()=>shows.dispose());
  function connect(clientType,readOnly=false) {
    const socket = Object.assign(new EventEmitter(),{clientType,readOnly});
    registerPracticeCards(io,socket,()=>({}),shows);
    return socket;
  }
  for (const peer of [connect('controller',true), connect('remote'), connect('practice-overlay')])
    assert.equal(peer.emit('practice-card:show-update',{chatCommand:'!bad'},assert.fail),false);
  const panel = connect('controller');
  registerTwitch(io,panel,ctx,{cardShows:shows,getTwitchService:()=>null});
  const send = (event, payload) => {
    let reply;
    panel.emit(event,payload,ack=>{reply=ack});
    return reply;
  };
  const update = chatCommand => send('practice-card:show-update',{chatCommand,confirm:false});
  assert.equal(shows.settings().chatCommand, '!carta');
  for (const value of [null,{},42,'   ','!','carta','!tres palabras','!a!','!a\u200bb','!<b>','!'+'a'.repeat(20)])
    assert.match(update(value).error,/Escribe !/);
  for (const value of ['!點歌','!PEDIR','！LISTA','!a\u0301lbum','!挑戰','!Challenge'])
    assert.match(update(value).error,/comando o alias/);
  assert.equal(writes,0);
  assert.equal(shows.settings().confirm,true);
  assert.equal(update('  ！carta  ').data.settings.chatCommand, '!carta');
  assert.equal(writes,1);
  const restored = install(saved);
  t.after(()=>restored.dispose());
  assert.equal(restored.settings().chatCommand, '!carta');
  for (const alias of ['!CARta','!秀卡']) {
    const next = structuredClone(rules);
    next.commands.request.aliases.push(alias);
    assert.match(send('twitch:request-settings:update',next).error,/comando o alias/);
    assert.equal(ctx.playState.twitchRequestSettings,rules);
  }
  const next = structuredClone(rules);
  next.commands.request.aliases.push('!cartas');
  assert.equal(send('twitch:request-settings:update',next).ok,true);
  assert.match(update('!CARTAS').error,/comando o alias/);
  assert.equal(update('!秀卡').data.settings.chatCommand,'!秀卡');
  for (const chatCommand of ['!no spaces', '!pedir']) {
    const stale = install({enabled:true, chatCommand});
    assert.equal(stale.settings().chatCommand,'!carta');
    await stale.dispose();
  }
});

test('renaming chat or changing presentation preserves an in-flight code and uses the latest show at dequeue', async () => {
  for (const [source,patch] of [['chat',{chatCommand:'!carta'}],['chat',{sound:true}],['points',{mode:'grand'}],['chat',{mode:'light',sound:true}],['points',{sound:false}]]) {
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

test('connected OBS load timeout explains a paused queue, without resending, losing the card or settling twice',async()=>{
  const outcomes=[], journalData=[];
  const journal={load:()=>null,remove:()=>true,save:data=>{journalData.push(structuredClone(data));return true;}};
  const {manager:m,starts,stops,calls,visible,advance}=fixture({journal});
  assert.equal((await m.submit(request('1',{settle:ok=>outcomes.push(ok)}))).ok,true);
  const id=m.snapshot().active.id;
  advance(19999);assert.equal(m.snapshot().loadTimedOut,undefined);
  advance(1);const paused=m.snapshot();
  assert.equal(paused.reason,'paused');assert.equal(paused.loadTimedOut,true);assert.equal(paused.recovered,false);
  assert.deepEqual(paused.queue.map(item=>item.id),[id]);assert.equal(paused.active,null);
  starts[0].ready();advance(40000);
  assert.equal(starts.length,1);assert.equal(stops.length,1);assert.deepEqual(visible,[]);assert.deepEqual(outcomes,[]);
  m.action({action:'resume'});assert.equal(m.snapshot().loadTimedOut,undefined);
  assert.equal(starts.length,2);assert.equal(m.snapshot().active.id,id);assert.equal(calls.length,1);
  starts[0].ready();assert.deepEqual(visible,[]);
  starts[1].ready();advance(7000);await Promise.resolve();
  assert.equal(visible.length,1);assert.deepEqual(outcomes,[true]);
  assert.ok(journalData.every(data=>!Object.hasOwn(data,'loadTimedOut')));
});

test('manual pause, offline, singing, removed cards and restarted channels are not classified as load timeouts',async()=>{
  for(const op of ['pause','offline','singing','clear','remove','channel','disable']){
    const {manager:m,state,advance}=fixture();
    await m.submit(request()); const id=m.snapshot().active.id;
    if(['clear','remove','channel','disable'].includes(op)){
      advance(20000);assert.equal(m.snapshot().loadTimedOut,true);
      if(op==='channel'){state.owner='twitch:77';m.tick();}
      else if(op==='disable')m.update({enabled:false});
      else m.action({action:op,id});
    } else {
      if(op==='pause')m.action({action:'pause'});
      if(op==='offline')state.online=false;
      if(op==='singing')state.playing=true;
      advance(25000);assert.equal(m.snapshot().reason,op==='pause'?'paused':op);
    }
    assert.equal(m.snapshot().loadTimedOut,undefined,op);
  }
});

test('the timeout guidance names the existing resume control in all six languages and logs only its fixed stage',()=>{
  const fs=require('node:fs'),path=require('node:path');
  const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
  const lang=read('public/js/i18n.js');
  const row=key=>{
    const line=lang.split('\n').find(s=>s.includes("'practice.cards.shows."+key+"':"));
    assert.ok(line,key);return JSON.parse(line.slice(line.indexOf('['),line.lastIndexOf(']')+1));
  };
  const hint=row('loadTimedOut'),buttons=row('resume');
  assert.equal(hint.length,6); for(let i=0;i<6;i++){
    assert.ok(hint[i].includes('20')); assert.ok(hint[i].includes('OBS')); assert.ok(hint[i].includes(buttons[i]));
  }
  const renderer=read('public/js/app-practice-cards.js');
  assert.match(renderer,/next\.paused && next\.loadTimedOut \? 'shows\.loadTimedOut' : 'shows\.hint'/);
  const service=read('server/services/practice-card-shows.js');
  const branch=service.slice(service.indexOf('loadTimeoutId = active.item.id;'),service.indexOf("if (reason() === 'ready')"));
  assert.deepEqual(branch.split('\n').filter(line=>line.includes('log.warn')).map(line=>line.trim()),
    ["log.warn('OBS 練唱來源在 20 秒內未確認秀卡載入，已暫停佇列。');"]);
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

test('a normal audience card with a missing required autograph does not pause other shows', {
  skip:!process.getBuiltinModule?.('node:sqlite'),
}, async t=>{
  const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm'),express=require('express');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'card-ink-fixture-'));
  const {createPracticeCards}=require('../server/services/practice-cards');
  const {createPublisher,editions}=require('../server/services/practice-card-drops');
  const {mountPracticeCardRoutes}=require('../server/routes/practice-cards');
  const {install}=require('../server/services/practice-card-twitch');
  const {createWorker}=await import('../cloudflare/cards-worker/src/index.mjs');
  const db=new (process.getBuiltinModule('node:sqlite').DatabaseSync)(':memory:');
  const store=createPracticeCards({dir:path.join(dir,'album'),random:()=>.08});
  t.after(()=>{store.close();db.close();fs.rmSync(dir,{recursive:true,force:true})});
  db.exec(fs.readFileSync(path.join(__dirname,'../cloudflare/cards-worker/schema.sql'),'utf8'));
  const prints=new Map();
  const env={CARD_SIGNING_KEY:'fixture-only-'.repeat(4),
    DB:{prepare(query){const stmt=db.prepare(query);return {bind(...args){return {
      first:()=>stmt.get(...args),run:()=>stmt.run(...args)}}}}},
    ART:{head:async(key)=>prints.has(key),put:async(key,bytes)=>prints.set(key,bytes),
      get:async(key)=>prints.has(key)?{json:async()=>JSON.parse(new TextDecoder().decode(prints.get(key)))}:null},
  };
  const worker=createWorker(()=> 'twitch:42',()=>{},()=>{});
  const endpoint='https://cards.example';
  let clock=Date.now();
  const publisher=createPublisher({endpoint,clientId:'test',now:()=>clock,request:async(url,init)=>{
    if(url.startsWith(endpoint+'/'))return worker.fetch(new Request(url,init),env);
    return Response.json({device:{device_code:'fixture',user_code:'FIXTURE',expires_in:300},
      token:{access_token:'fixture-token'},validate:{user_id:'42',client_id:'test',login:'fixture',expires_in:600}}
      [url.split('/').pop()]);
  }});
  await publisher.handle('bind');clock+=6000;await publisher.handle('bind');
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO6jyFcAAAAASUVORK5CYII=','base64');
  const ink=Buffer.from(png);ink.writeUInt32BE(600,16);ink.writeUInt32BE(180,20);
  const {assetId}=store.putAsset(png,'image/png'),autographId=store.putAsset(ink,'image/png').assetId;
  const signed=store.saveProfile({name:'Signed',assetId,autographId});
  const unsigned=store.saveProfile({name:'Unsigned',assetId});
  const award=(p,song)=>{store.update({enabled:true,profileId:p.id});
    return store.open(store.issue({eventId:song,song,result:{source:'mic',scope:{type:'full'},score:96}}).card.id)};
  const first=award(signed,'Signed performance'),second=award(unsigned,'Unsigned performance');
  const webp=(w,h)=>{const b=Buffer.alloc(30);b.write('RIFF');b.writeUInt32LE(22,4);b.write('WEBPVP8 ',8);
    b.writeUInt32LE(10,16);b.set([157,1,42],23);b.writeUInt16LE(w,26);b.writeUInt16LE(h,28);return b.toString('base64')};
  const post=async(route,body)=>{const response=await worker.fetch(new Request(endpoint+'/v1/'+route,{
    method:'POST',headers:{'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.1'},body:JSON.stringify(body)}),env);
    assert.equal(response.status,200);return response.json()};
  async function publish(card,guest){
    const art={print:webp(720,1040),depth:webp(144,208),...(card.portrait.autographId?{stamp:webp(400,120)}:{})};
    const {url}=await publisher.handle('publish',{id:card.id,minutes:5,
      materials:Object.fromEntries(editions(card).map(spec=>[spec.seriesId,art]))},store);
    const receipt=await post('drops/'+new URL(url).searchParams.get('drop')+'/claim',{guest});
    const ticket=await post('show/code',{payload:receipt.payload,signature:receipt.signature});
    return {receipt,ticket};
  }
  const missing=await publish(first,'1'.repeat(32)),good=await publish(second,'2'.repeat(32));
  assert.equal(store.showCard({spec:missing.receipt.payload.spec,art:true}).portrait.autographId,autographId);
  fs.unlinkSync(store.assetPath(autographId)); // only the disposable synthetic historical ink file
  const app=express();app.use(express.json());mountPracticeCardRoutes(app,()=>store,publisher);
  const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))});
  t.after(()=>new Promise(resolve=>server.close(resolve)));

  // The shipped renderer is real; only browser drawing, image decoding and
  // animation frames are simulated. The missing file is an actual HTTP 404.
  class N {
    width=300;height=150;children=[];dataset={};style={setProperty(){},removeProperty(){}};
    classList={toggle(){},add(){},remove(){}};
    addEventListener(){}removeEventListener(){}append(...c){this.children.push(...c)}
    replaceChildren(...c){this.children=c}appendChild(c){this.append(c);return c}
    getBoundingClientRect(){return {x:0,y:0,width:320,height:448}}
    getContext(type){if(type!=='2d')return null;const gradient=()=>({addColorStop(){}});
      return this.context ||= new Proxy({canvas:this,drawImage(){},clearRect(){},setTransform(){},
        getImageData:(x,y,w,h)=>({data:new Uint8ClampedArray(w*h*4).fill(255)}),
        createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4).fill(255)}),
        measureText:s=>({width:String(s).length*9}),createLinearGradient:gradient,
        createRadialGradient:gradient,createConicGradient:gradient,createPattern:()=>({setTransform(){}}),
      },{get:(target,key)=>key in target?target[key]:()=>{}})}
  }
  const create=()=>new N(),document={createElement:create,createElementNS:create,documentElement:create(),body:create(),
    fonts:{load:async()=>[],ready:Promise.resolve()},addEventListener(){},removeEventListener(){}};
  const context={document,Blob,URL,performance:{now:()=>clock},crypto,devicePixelRatio:1,
    innerWidth:1920,innerHeight:1080,navigator:{userAgent:'fixture'},setTimeout,clearTimeout,
    requestAnimationFrame(){return 1},cancelAnimationFrame(){},addEventListener(){},removeEventListener(){},
    matchMedia:()=>({matches:false}),console:{log(){},error(){},warn(){}},Path2D:class{rect(){}},DOMMatrix:class{},
    Image:class{width=16;height=16;naturalWidth=16;naturalHeight=16;
      set src(_){if(this.onload)queueMicrotask(()=>this.onload())}async decode(){}}};
  context.window=context.self=context;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../public/vendor/practice-cards/card-engine.js'),'utf8'),context);
  const engine=context.PracticeCardEngine;
  const reads=[],assetReads=[],starts=[],presents=[],loads=[],errors=[],decisions=[];
  const asset=id=>{
    const task=(async()=>{const res=await fetch('http://127.0.0.1:'+server.address().port+'/practice-cards/portrait/'+encodeURIComponent(id));
      reads.push([id,res.status]);if(!res.ok)throw Error('無法讀取收藏立繪');return res.blob()})();
    assetReads.push(task);return task;
  };
  const io={to:()=>({emit(_event,data){if(data?.message?.kind==='stop')engine.unmountTheatre()}})};
  const ctx={playState:{}};
  const shows=attachShows(io,ctx,publisher,()=>store,deps=>createCardShows({
    ...deps,now:()=>clock,schedule:()=>null,cancel(){},initial:{enabled:true,confirm:false,trigger:'both',globalSeconds:0,personalSeconds:0},
  }));
  t.after(()=>shows.dispose());
  shows.connect({timeout(){return this},emit(_event,{message},ack){
    if(message.kind==='start'){
      starts.push(message.card.spec.song);
      engine.mountTheatre(Object.fromEntries(['root','stage','sparkCanvas','mount','stamp','case'].map(key=>[key,create()])),{isObs:true});
      loads.push(engine.receiveObs(message,asset,()=>ack(null,true)).catch(e=>errors.push(e.message)));
    } else if(message.kind==='present')presents.push(message.session);
  }});
  const twitch={auth:{userId:'42'},seenRedemptions:new Map(),rewardSubscriptionReady:true,
    rewardSettings:{title:'點歌',rewardId:'fixture-song'},
    requireRedemptionAuthorization:async()=>{},helix:async(_url,{method})=>Response.json({data:method==='GET'?[]:[{id:'dedicated'}]}),
    async updateRewardRedemptionStatus({id},status){decisions.push([id,status]);return {confirmed:true,status}},
    setChatInterceptor(fn){this.chatInterceptor=fn},addRedemptionInterceptor(fn){this.redeem=fn}};
  const bridge=install(twitch,{shows,directory:path.join(dir,'reward')});
  t.after(()=>bridge.shutdown());
  assert((await bridge.create({title:shows.settings().rewardTitle,cost:100})).ok);
  const event=(id,userId,code)=>({id,status:'UNFULFILLED',broadcaster_user_id:'42',user_id:userId,
    reward:{id:'dedicated',title:shows.settings().rewardTitle},user_input:code,user_name:'Fixture'});
  const broken=event('missing-ink','1',missing.ticket.code);
  assert.equal(await twitch.redeem(broken),true);
  await Promise.all([...loads]);
  await Promise.allSettled([...assetReads]);
  clock+=20001;shows.tick();await bridge.sync();
  if(shows.snapshot().paused){
    assert.deepEqual(Object.fromEntries(reads),{[assetId]:200,[autographId]:404});
    assert.deepEqual(starts,['Signed performance']);assert.deepEqual(presents,[]);
    assert.deepEqual(errors,['無法讀取收藏立繪']);assert.deepEqual(decisions,[]);
  }
  assert.equal(shows.snapshot().paused,false,'a known missing autograph must not pause the OBS queue');
  assert.deepEqual(starts,[]);
  assert.deepEqual(decisions,[['missing-ink','CANCELED']]);
  await twitch.redeem(broken);assert.equal(decisions.length,1);
  assert.equal(await twitch.redeem(event('unsigned-good','2',good.ticket.code)),true);
  await Promise.all([...loads]);
  assert.deepEqual(starts,['Unsigned performance']);assert.equal(presents.length,1,JSON.stringify({errors,reads}));
  assert.deepEqual(errors,[]);assert.deepEqual(reads,[[assetId,200]]);
  clock+=7000;shows.tick();await bridge.sync();
  assert.deepEqual(decisions,[['missing-ink','CANCELED'],['unsigned-good','FULFILLED']]);
  assert.deepEqual(store.get(first.id),first);assert.deepEqual(store.get(second.id),second);
  assert.equal(store.putAsset(ink,'image/png').assetId,autographId);
  assert.equal(store.showCard({spec:missing.receipt.payload.spec,art:true}).portrait.autographId,autographId);
  // An independent legitimately signed card still receives a fresh show;
  // fixing a missing file does not automatically replay the old refund.
  const third=await publish(award(signed,'Intact signed performance'),'3'.repeat(32));
  assert.equal(await twitch.redeem(event('signed-good','3',third.ticket.code)),true);
  await Promise.all([...loads]);
  assert.deepEqual(starts,['Unsigned performance','Intact signed performance']);
  assert.equal(presents.length,2);assert(reads.some(([id,status])=>id===autographId&&status===200));
  clock+=7000;shows.tick();await bridge.sync();
  assert.deepEqual(decisions,[['missing-ink','CANCELED'],['unsigned-good','FULFILLED'],['signed-good','FULFILLED']]);
});

const fs = require('node:fs'),path = require('node:path'),os = require('node:os');

const runtime = fs.mkdtempSync(path.join(os.tmpdir(),'show-approval-'));

for(const k of ['DATA','AI_DATA','DOWNLOADS','LOGS'])process.env['ELITESAND_'+k+'_DIR']=path.join(runtime,k.toLowerCase());

test.after(()=>fs.rmSync(runtime,{recursive:true,force:true}));

const http=require('node:http'),{once}=require('node:events');

const {Server}=require('socket.io'),{io:client}=require(path.join(path.dirname(require.resolve('socket.io')),'../client-dist/socket.io.js'));

const {ROOM,EVENT}=require('../server/services/practice-overlay');

const {CONTROL_ROOM}=require('../server/utils/socket-broadcast');

async function approvalFixture(t,{confirm=false,sources=2}={}){
  const server=http.createServer(),io=new Server(server,{serveClient:false}),clients=[],ctx={playState:{}};
  let clock=1000,redemptions=0,saveOK=true;const decisions=[],events=[];
  const store=()=>({summary:()=>({settings:{}}),showCard:r=>r});
  const shows=attachShows(io,ctx,{owner:()=> 'twitch:42',redeem:async()=>({
    spec:{source:'audience',sample:false,mintId:String(++redemptions).repeat(32),grade:'UR',song:'Synthetic show'}
  })},store,deps=>createCardShows({...deps,initial:{enabled:true,confirm,trigger:'both',globalSeconds:0,personalSeconds:0,once:false},
    save:()=>saveOK,now:()=>clock,schedule:()=>null,cancel(){}}));
  t.after(async()=>{clients.forEach(c=>c.disconnect());await shows.dispose();await new Promise(resolve=>io.close(resolve))});
  io.on('connection',socket=>{
    if(socket.handshake.auth.source){socket.join(ROOM);shows.connect(socket);socket.on('disconnect',()=>shows.disconnect(socket))}
    else{socket.clientType='controller';socket.join(CONTROL_ROOM);registerPracticeCards(io,socket,store,shows)}
    socket.on('fixture:barrier',ack=>ack(true));
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');
  for(const source of [false,...Array(sources).fill(true)]){
    const c=client('ws://127.0.0.1:'+server.address().port,{autoConnect:false,transports:['websocket'],forceNew:true,reconnection:false,auth:{source}});
    clients.push(c);const connected=once(c,'connect');c.connect();await connected;
  }
  const [panel,...sourceClients]=clients;
  for(const [i,source] of sourceClients.entries()){
    source.on(EVENT,(data,ack)=>{if(data.type==='card-show')events.push({message:data.message,ack,i,source})});
  }
  const wait=async pred=>{
    const end=Date.now()+1500;
    while(!pred()&&Date.now()<end)await new Promise(r=>setImmediate(r));
    assert.ok(pred(),'synthetic source did not receive the expected event');
  };
  const find=(kind,i)=>events.filter(e=>e.message.kind===kind&&(i===undefined||e.i===i));
  const rpc=(action,payload={})=>panel.timeout(2500).emitWithAck('practice-card:'+action,payload);
  const submit=(id,code)=>shows.submit({source:'points',channelId:'42',userId:String(id),code,displayName:'Fixture',settle:ok=>decisions.push([id,ok])});
  async function ack(event){event.ack(true);assert.equal(await event.source.timeout(2500).emitWithAck('fixture:barrier'),true)}
  function advance(ms){clock+=ms;shows.tick()}
  return {shows,rpc,submit,ack,advance,elapse:ms=>{clock+=ms},find,wait,decisions,redemptions:()=>redemptions,blockSave:()=>{saveOK=false},ctx};
}

test('switching to required approval must not expose an auto-approved card still awaiting OBS', {timeout:10000},async t=>{
  const f=await approvalFixture(t);
  assert.equal((await f.submit(1,'ABCD2345')).ok,true);
  await f.wait(()=>f.find('start').length===2);
  const first=f.find('start',0)[0],late=f.find('start',1)[0];
  const before=(await f.rpc('show-state')).data;
  assert.equal(before.active.awaitingObs,true);
  const id=before.active.id;
  await f.submit(2,'BCDE2345');
  const secondId=(await f.rpc('show-state')).data.queue[0].id;
  const changed=await f.rpc('show-update',{confirm:true});
  assert.equal(changed.ok,true);
  await f.ack(first);
  const after=(await f.rpc('show-state')).data;
  if(after.active&&!after.active.awaitingObs){
    await f.wait(()=>f.find('present',0).length===1);
    t.diagnostic('old auto-approved card was actually presented after require-approval was enabled');
  }
  assert.equal(after.active,null,'an unshown old auto-approved card must return to approval queue');
  assert.deepEqual(after.queue.map(x=>[x.id,x.approved]),[[id,false],[secondId,false]]);
  await f.wait(()=>f.find('stop').length===2);
  assert(f.find('stop').every(e=>e.message.session===first.message.session));
  assert.deepEqual(f.find('present'),[]);
  assert.deepEqual(f.decisions,[]);
  const approved=await f.rpc('show-action',{action:'approve',id});
  assert.equal(approved.ok,true);
  await f.wait(()=>f.find('start').length===4);
  const second=f.find('start',0)[1],secondOther=f.find('start',1)[1];
  assert.notEqual(second.message.session,first.message.session);
  await f.ack(late);assert.deepEqual(f.find('present'),[]);
  await f.ack(second);await f.ack(secondOther);
  await f.wait(()=>f.find('present').length===2);
  assert(f.find('present').every(e=>e.message.session===second.message.session));
  f.advance(7000);await Promise.resolve();
  assert.deepEqual(f.decisions,[[1,true]]);
  assert.equal(f.redemptions(),2);
  assert.deepEqual((await f.rpc('show-state')).data.queue.map(x=>[x.id,x.approved]),[[secondId,false]]);
  // Explicit removal, not the approval transition, refunds the unshown second item.
  assert.equal((await f.rpc('show-action',{action:'remove',id:secondId})).ok,true);
  await Promise.resolve();assert.deepEqual(f.decisions,[[1,true],[2,false]]);
});

test('switching to required approval leaves a card already seen on air undisturbed',{timeout:10000},async t=>{
  const f=await approvalFixture(t);
  assert.equal((await f.submit(1,'ABCD2345')).ok,true);
  await f.wait(()=>f.find('start').length===2);await f.ack(f.find('start',0)[0]);
  await f.wait(()=>f.find('present',0).length===1);
  const active=(await f.rpc('show-state')).data.active;
  assert.ok(active&&!active.awaitingObs);
  assert.equal((await f.submit(2,'BCDE2345')).ok,true);
  const result=await f.rpc('show-update',{confirm:true});
  assert.equal(result.ok,true);
  assert.equal(result.data.active.id,active.id);
  assert.equal(result.data.queue[0].approved,false);
  assert.equal(f.find('stop').length,0);
  // A second original source can finish loading this already presented session.
  await f.ack(f.find('start',1)[0]);await f.wait(()=>f.find('present',1).length===1);
  f.advance(7000);await Promise.resolve();
  assert.deepEqual(f.decisions,[[1,true]]);
  assert.equal(f.find('start').length,2);
  assert.equal((await f.rpc('show-state')).data.queue[0].approved,false);
});

test('approval transition preserves expired load pause, save rejection and existing confirm-off behavior',{timeout:15000},async t=>{
  const due=await approvalFixture(t,{sources:1});
  await due.submit(1,'ABCD2345');await due.wait(()=>due.find('start').length===1);
  const first=due.find('start')[0],id=(await due.rpc('show-state')).data.active.id;
  due.elapse(20000);
  const changed=await due.rpc('show-update',{confirm:true});
  assert.equal(changed.ok,true);
  assert.equal(changed.data.paused,true,'the already-due load timeout must still pause');
  assert.deepEqual(changed.data.queue.map(x=>[x.id,x.approved]),[[id,false]]);
  await due.ack(first);assert.deepEqual(due.find('present'),[]);
  const off=await due.rpc('show-update',{confirm:false});
  assert.equal(off.data.queue[0].approved,false,'disabling approval still does not auto-approve a waiting item');
  await due.rpc('show-action',{action:'approve',id});
  assert.equal(due.find('start').length,1,'manual approval still cannot override the timeout pause');
  await due.rpc('show-action',{action:'resume'});
  await due.wait(()=>due.find('start').length===2);
  await due.ack(due.find('start')[1]);await due.wait(()=>due.find('present').length===1);
  due.advance(7000);await Promise.resolve();
  assert.deepEqual(due.decisions,[[1,true]]);assert.equal(due.redemptions(),1);

  const failed=await approvalFixture(t,{sources:1});
  await failed.submit(1,'ABCD2345');await failed.wait(()=>failed.find('start').length===1);
  failed.blockSave();
  assert.equal((await failed.rpc('show-update',{confirm:true})).ok,false);
  assert.equal((await failed.rpc('show-state')).data.settings.confirm,false);
  await failed.ack(failed.find('start')[0]);await failed.wait(()=>failed.find('present').length===1);
  failed.advance(7000);await Promise.resolve();
  assert.deepEqual(failed.decisions,[[1,true]]);
  assert.equal(failed.redemptions(),1);
});
