'use strict';
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const isolated = require('./helpers/isolated-data').createIsolatedDirs();
Object.assign(process.env, isolated.env);
after(isolated.cleanup);
const { createStore } = require('../server/services/alert-designs');
const { createOverlayShow } = require('../server/services/overlay-show');
const { createAudience } = require('../server/services/audience');
const { createRouter } = require('../server/routes/api/audience');
const D = require('../public/js/alert-design');

function clock() {
  let at = 1760000000000;
  const tasks = new Set();
  function schedule(fn, delay, interval = false) {
    const task = { fn, due:at + delay, interval:interval ? delay : 0 };
    tasks.add(task);
    return task;
  }
  const cancel = task => tasks.delete(task);
  const timers = {
    setTimeout:schedule, clearTimeout:cancel, clearInterval:cancel,
    setInterval:(fn, delay) => schedule(fn, delay, true),
  };
  function advance(ms) {
    const until = at + ms;
    for (;;) {
      const first = [...tasks].filter(x => x.due <= until).sort((a,b) => a.due - b.due)[0];
      if (!first) break;
      at = first.due;
      if (first.interval) first.due += first.interval;
      else tasks.delete(first);
      first.fn();
    }
    at = until;
  }
  return { now:() => at, timers, advance };
}

function design(event, text = event) {
  const { tier, index } = D.choices(event)[0];
  return { version:1, event, tier, variant:index, duration:4, base:{visible:false}, layers:[{type:'text', text}] };
}
const folder = () => fs.mkdtempSync(path.join(isolated.env.ELITESAND_DATA_DIR, 'host-'));
function host(t, directory = folder(), youtubeOptions) {
  const time = clock(), plays = [], boards = [], changes = [];
  const designs = createStore(path.join(directory, 'art'));
  let audience;
  const show = createOverlayShow({
    ...time, designs, store:{load:() => ({output:'lyrics'}), save:() => true},
    onSettingsChange:() => audience?.refresh(),
    emit:(event, payload, output) => {
      if (event === 'overlay-show:play') plays.push({output, ...payload});
    },
  });
  audience = createAudience({
    ...time, directory, designs, show, youtubeOptions, getLocale:() => 'en', changed:event => changes.push(event),
    examples:['goal','milestone','custom','bits','poll','hype','credits'].map(id => ({id, name:id, design:design(id)})),
    emit:(output, view) => boards.push({output, ...view}),
  });
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    audience.close();
    show.clearAll();
  };
  t.after(close);
  const save = (event, name = event) => designs.save({name, design:design(event, name)}).item;
  const latest = () => show.audienceSnapshot(show.getSettings().output).rows;
  const project = row => audience.scene(row.token);
  return { ...time, directory, audience, designs, show, plays, boards, changes, latest, save, project, close };
}

test('Twitch indicators invalidate the panel once per change without publishing provider status to OBS', t => {
  const f=host(t), status={ audience:{hype:{state:'connecting'}}, followAuthorized:true,
    followSubscriptionReady:false, account:'sensitive', pendingCount:0 };
  f.audience.twitchChanged(status);
  status.audience.hype.state='ready';
  f.audience.twitchChanged(status);
  f.advance(250);
  assert.deepEqual(f.changes,[undefined]);
  assert.equal(f.audience.control(status).twitch.hype.state,'ready');
  assert.equal(JSON.stringify(f.audience.control(status)).includes('sensitive'),false);
  f.audience.twitchChanged({...status, pendingCount:2});
  f.advance(250);
  assert.equal(f.changes.length,1);
  status.followSubscriptionReady=true;
  f.audience.twitchChanged(status);
  f.advance(250);
  assert.equal(f.changes.length,2);
  status.audience.hype.state='revoked';
  f.audience.twitchChanged(status);
  f.advance(250);
  assert.deepEqual(f.changes,[undefined,undefined,undefined]);
  assert.equal(f.boards.length + f.plays.length,0);
  f.close();
  f.audience.twitchChanged({...status,followAuthorized:false});
  f.advance(250);
  assert.equal(f.changes.length,3);
});

function goal(extra = {}) {
  return {title:'Goal', target:100, inputs:[{type:'bits',metric:'bits'}], designId:'studio:goal', ...extra};
}
function bits(eventId, amount = 40, fields = {}) {
  return {type:'bits', source:'twitch', name:'Aki', eventId, bits:amount, ...fields};
}
const activate = (f, type, opts = {}) => f.audience.saveChannel(type, {enabled:true, designId:'studio:'+type, ...opts});

// Exercise the production router and its middleware on loopback with the test
// process's own empty identity store. No Twitch or YouTube connection is made.
async function client(t, f, campaigns) {
  const twitch = { status:() => ({audience:{ready:true}, followSubscriptionReady:true, followAuthorized:true}) };
  const server = express().use(express.json()).use('/api/audience',
    createRouter({audience:f.audience, show:f.show, twitch, campaigns})).listen(0, '127.0.0.1');
  t.after(() => {
    server.closeAllConnections();
    return new Promise(resolve => server.close(resolve));
  });
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port + '/api/audience';
  return async (url, body, status = 200, method = body === undefined ? 'GET' : 'POST') => {
    const res = await fetch(base + url, {
      method, headers:{'Content-Type':'application/json'}, body:JSON.stringify(body),
    });
    const value = await res.json();
    assert.equal(res.status, status, method + ' ' + url + ' ' + value.code);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    return value;
  };
}

test('one delivery updates both goals and queues exactly one alert and one highest milestone', t => {
  const f = host(t), a = f.audience;
  const hidden = a.goal('save', null, goal({
    milestones:[25,50,80], celebrationId:'studio:milestone',
    inputs:[{type:'bits',metric:'bits'},{type:'bits',metric:'bits',key:'private-filter'}],
  }));
  const named = a.goal('save', null, goal({
    title:'Other', showNames:true, target:500, inputs:[{type:'bits',metric:'bits',weight:2}],
  }));
  activate(f,'bits',{showNames:false, showMessage:false, cooldownSec:3});
  const event = bits('private-delivery', 120, {
    at:f.now(), userId:'private-user', name:'Aki', message:'private-text',
  });
  const before = f.boards.length;
  assert.equal(a.ingest(event).credited, true);
  assert.equal(a.ingest(event).reason, 'duplicate');
  assert.equal(f.boards.length, before);
  f.advance(120);
  assert.equal(f.boards.length, before + 1);
  const [one,two] = f.boards.at(-1).rows;
  assert.equal(one.payload.live.current, 120);
  assert.equal(two.payload.live.current, 240);
  assert.equal(one.payload.live.total, 1);
  assert.equal(two.payload.live.entries[0].name, 'Aki');
  assert.equal(one.payload.live.entries[0].anonymous, true);
  assert.equal(one.payload.live.leaders[0].anonymous, true);
  assert.equal(one.token, two.token);
  assert.notEqual(one.id, two.id);
  assert.notEqual(one.id, hidden.id);
  assert.notEqual(two.id, named.id);
  assert.equal(f.show.snapshot().queued, 1);
  f.show.skip();
  const plays = f.plays.map(x => x.payload);
  assert.deepEqual(plays.map(p => p.eventType).sort(), ['bits','milestone']);
  const cue = plays.find(p => p.eventType === 'milestone');
  assert.equal(cue.live.milestone, 100);
  assert.equal(cue.live.total, 1);
  const notice = plays.find(p => p.eventType === 'bits');
  assert.equal(notice.live.bits, 120);
  assert.equal(notice.name, '');
  assert.equal(notice.message, '');
  assert.doesNotMatch(JSON.stringify([one, ...plays]), /Aki|private-|entryId|userId|designId|celebrationId|inputs/);
  assert.doesNotMatch(JSON.stringify(f.boards), /private-|entryId|userId|designId|celebrationId|inputs/);
  assert.equal(a.ingest(bits('next', 5)).credited, true);
  assert.deepEqual(a.control().goals.map(g => g.current), [125,250]);
  f.advance(15000);
  assert.equal(f.plays.length, 2);
  assert.equal(f.latest()[0].token, one.token);
});

test('recovered events are silent, need timestamps and stay credited only once after restart', t => {
  const f = host(t), a = f.audience;
  const receipt = {source:'nekolive',eventId:'order-1',currency:'TWD',amount:180,name:'Zed',at:f.now()};
  a.goal('save',null,goal({target:90, celebrationId:'studio:milestone',
    inputs:[{type:'donation',metric:'amountTwd'},{type:'bits',metric:'bits'}], milestones:[50,150,250]}));
  activate(f,'bits');
  assert.equal(a.recoverDonation({...receipt,at:receipt.at - 1}), false);
  assert.equal(a.recoverDonation(receipt), true);
  assert.equal(a.recoverDonation(receipt), false);
  a.ingest(bits('undated',300,{recovery:true}));
  const restored = bits('recovered',100,{recovery:true,at:f.now()});
  a.ingest(restored);
  a.ingest({...restored,recovery:false});
  f.advance(1000);
  assert.equal(f.latest()[0].payload.live.current, 280);
  assert.equal(f.plays.length, 0);
  assert.equal(f.show.snapshot().queued, 0);
  f.close();

  const next = host(t,f.directory);
  assert.equal(next.audience.recoverDonation(receipt), false);
  next.audience.ingest(restored);
  assert.equal(next.latest()[0].payload.live.total, 2);
  assert.equal(next.latest()[0].payload.live.current, 280);
  assert.equal(next.plays.length, 0);
});

test('native alerts and goal inputs are independent and rehearsals cannot credit a real goal', t => {
  const f = host(t), a = f.audience;
  f.show.updateSettings({alerts:{followEnabled:false}, donations:{enabled:false}});
  a.goal('save',null,goal({inputs:[
    {type:'follow'}, {type:'donation',metric:'amountTwd'}, {type:'gift',metric:'count'},
  ]}));
  assert.equal(a.needs('follow'), true);
  const follow = {type:'follow',source:'twitch',eventId:'follow-1',name:'Luna'};
  const donation = {source:'manual',eventId:'order-2',amount:99,currency:'TWD'};
  f.show.handleSupport({...follow,eventId:'sim-follow'});
  f.show.handleDonation({...donation,eventId:'sim-order'});
  a.ingest({source:'youtube',type:'gift',eventId:'sim-gift',count:5});
  assert.equal(f.latest()[0].payload.live.current, 0);
  assert.equal(f.show.handleSupport(follow).reason, 'disabled');
  assert.equal(f.show.handleDonation(donation).credited, true);
  assert.equal(f.latest()[0].payload.live.current, 100);
  assert.equal(f.plays.length, 0);
  const gift = {source:'youtube',type:'gift',eventId:'yt-gift',count:5,name:'Kai'};
  a.ingest(gift);
  a.ingest(gift);
  assert.equal(f.latest()[0].payload.live.current, 105);
});

test('a local YouTube rehearsal never credits, consumes cooldown or escapes emergency hide', async t=>{
  let receive;
  const onecomme=({onEvent,onStatus})=>({
    installed:()=>'installed',stop(){},
    start(){receive=onEvent;onStatus({state:'live'});},
  });
  const f=host(t,folder(),{providers:{onecomme},storage:null});
  const a=f.audience;
  await a.youtube.ready;
  a.goal('save',null,goal({showNames:true,inputs:[
    {type:'superchat',metric:'amountTwd'},{type:'gift',metric:'count'},
  ]}));
  const active=f.save('superchat','on-screen');
  a.saveChannel('superchat',{enabled:true,designId:active.id,cooldownSec:60,showNames:true});
  a.youtube.command({action:'connect',source:'onecomme'});
  const chat={source:'youtube',type:'superchat',key:'superChatEvent',eventId:'chat-1',
    name:'Test viewer',amount:20,currency:'TWD',at:f.now()};
  const gift={source:'youtube',type:'gift',name:'Gift viewer',eventId:'gift-1',count:5,at:f.now()};
  assert.equal(a.ingest({...chat,eventId:'sim-invalid'},true).reason,'invalid');
  f.show.setHidden(true);
  receive({...chat,eventId:'hidden'},{test:true});
  f.show.setHidden(false);
  f.advance(1000);
  assert.equal(f.plays.length,0);
  receive(chat,{test:true});receive(chat,{test:true});receive(gift,{test:true});
  f.advance(17000);
  assert.equal(a.control().goals[0].current,0);
  assert.equal(f.plays.filter(p=>p.payload.eventType==='superchat').length,1);
  receive(chat);receive(chat);receive(gift);
  f.advance(17000);
  assert.equal(f.plays.filter(p=>p.payload.eventType==='superchat').length,2);
  assert.equal(f.plays[0].payload.name,'Test viewer');
  assert.equal(a.control().goals[0].current,25);
  const log=fs.readFileSync(path.join(f.directory,'audience-ledger.jsonl'),'utf8');
  assert.doesNotMatch(log,/Test viewer|Gift viewer|sim-/);
});

test('recovered YouTube gifts stay silent even when the live page repeats the last item', t => {
  const f = host(t), a = f.audience;
  f.show.updateSettings({alerts:{giftEnabled:true}});
  a.goal('save',null,goal({inputs:[{type:'gift',metric:'count'}], target:5, celebrationId:'studio:milestone'}));
  const gift = {type:'gift',source:'youtube',eventId:'gift-1',count:5,at:f.now()};
  a.ingest({...gift,recovery:true});
  a.ingest({...gift,recovery:true});
  a.ingest(gift);
  f.advance(200);
  assert.equal(f.latest()[0].payload.live.current,5);
  assert.equal(f.latest()[0].payload.live.total,1);
  assert.equal(f.plays.length,0);
  a.ingest({...gift,eventId:'gift-2',at:f.now()});
  assert.equal(f.latest()[0].payload.live.current,10);
  assert.deepEqual(f.plays.map(p => p.payload.eventType),['gift']);
});

test('separate output, emergency hiding and disabled goals clear old boards and revoke scene tokens', t => {
  const f = host(t), a = f.audience;
  const g = a.goal('save',null,goal({placement:{x:200,y:90,z:2}}));
  const first = f.latest()[0];
  assert.equal(f.project(first).event, 'goal');
  assert.equal('design' in first, false);
  assert.equal(first.placement.x,200);
  assert.equal(a.scene(g.id),undefined);
  assert.equal(a.scene(g.designId),undefined);
  assert.equal(a.scene('not-a-token'),undefined);
  a.saveLayout({separate:true});
  const [clear,start] = f.boards.slice(-2);
  assert.equal(clear.output,'lyrics');
  assert.deepEqual(clear.rows,[]);
  assert.equal(start.output,'standalone');
  assert.deepEqual(f.show.audienceSnapshot('lyrics').rows,[]);
  const row = f.show.audienceSnapshot('standalone').rows[0];
  assert.ok(f.project(row));
  f.show.setHidden(true);
  assert.deepEqual(f.boards.at(-1).rows,[]);
  assert.equal(f.project(row),undefined);
  a.ingest(bits('during-hide',24));
  f.advance(200);
  assert.deepEqual(a.snapshot().rows,[]);
  f.show.setHidden(false);
  const restored = a.snapshot().rows[0];
  assert.equal(restored.payload.live.current,24);
  assert.notEqual(restored.token,row.token);
  assert.equal(f.project(row),undefined);
  assert.ok(f.project(restored));
  a.saveLayout({separate:false});
  assert.equal(f.boards.at(-1).output,'lyrics');
  f.show.updateSettings({output:'standalone'});
  assert.equal(f.boards.at(-2).output,'lyrics');
  assert.deepEqual(f.boards.at(-2).rows,[]);
  assert.equal(f.boards.at(-1).output,'standalone');
  const live = f.latest()[0];
  a.goal('save',null,{id:g.id,enabled:false});
  assert.equal(a.needs('bits'),false);
  assert.equal(f.project(live),undefined);
  assert.deepEqual(f.boards.at(-1).rows,[]);
});

test('activity recovery has no cues, switching discards late updates, end expires only that scene', t => {
  const f = host(t), a = f.audience;
  activate(f,'poll',{cues:{begin:'studio:custom',progress:'studio:custom',end:'studio:custom'}});
  activate(f,'hype',{showNames:false});
  const poll = (id, phase) => ({
    type:'poll', phase, title:'Pick', source:'twitch', startedAt:f.now(), expiresAt:f.now()+80000,
    activityId:id, eventId:id+'-'+phase, at:f.now(), choices:[{title:'Rose',value:1},{title:'Orange',value:3}],
  });
  const old = poll('private-first','progress');
  assert.ok(a.ingest({...old,recovery:true}).ok);
  assert.ok(a.ingest({type:'hype',phase:'progress',activityId:'private-hype',recovery:true,
    level:3,current:250,target:500,leaders:[{name:'Secret',value:100}]}).ok);
  f.advance(200);
  const [prior,hype] = f.latest();
  assert.equal(f.plays.length,0);
  assert.equal(hype.payload.live.leaders[0].name,'');
  assert.doesNotMatch(JSON.stringify(f.boards),/private-|Secret/);
  const second = poll('private-next','begin');
  assert.equal(a.ingest(second).ok,true);
  assert.equal(a.ingest({...old,phase:'end',eventId:'old-end',at:f.now()}).ok,false);
  assert.equal(a.ingest(second).ok,false);
  const current = f.latest().find(r => r.payload.eventType === 'poll');
  assert.notEqual(current.id,prior.id);
  assert.equal(current.payload.live.total,4);
  assert.equal(f.plays[0].payload.live.phase,'begin');
  f.show.skip();
  assert.equal(a.ingest({...second,phase:'end',at:f.now(),eventId:'next-end'}).ok,true);
  assert.equal(f.plays[1].payload.live.winner,'Orange');
  assert.deepEqual(f.plays.map(p => p.payload.live.phase),['begin','end']);
  f.advance(9000);
  assert.deepEqual(f.latest().map(r => r.payload.eventType),['hype']);
  assert.equal(f.project(current),undefined);
  assert.ok(f.project(hype));
  a.saveChannel('hype',{enabled:false});
  assert.equal(f.project(hype),undefined);
  assert.equal(a.control().activities.length,0);
});

test('hidden viewer names and chat text are separate controls, but real anonymity always wins', t => {
  const f = host(t), a = f.audience;
  a.goal('save',null,goal({showNames:true}));
  activate(f,'bits',{showNames:false,showMessage:true});
  a.ingest(bits('public',3,{name:'PrivateProfile',message:'Visible text'}));
  const visible = f.plays.at(-1).payload;
  assert.equal(visible.message,'Visible text');
  assert.doesNotMatch(JSON.stringify(visible),/PrivateProfile/);
  f.show.skip();
  activate(f,'bits',{showNames:true,showMessage:true});
  a.ingest(bits('anonymous',9,{anonymous:true,name:'SecretName',message:'SecretChat'}));
  const hidden = f.plays.at(-1).payload;
  assert.equal(hidden.anonymous,true);
  assert.equal(hidden.name,'');
  assert.equal(hidden.message,'');
  const row = f.latest()[0];
  assert.equal(row.payload.live.entries.at(-1).anonymous,true);
  assert.equal(row.payload.live.leaders.length,1);
  assert.doesNotMatch(JSON.stringify([row,hidden,a.control().goals]),/SecretName|SecretChat/);
  assert.doesNotMatch(fs.readFileSync(path.join(f.directory,'audience-ledger.jsonl'),'utf8'),/SecretName|SecretChat|Visible text/);
});

test('sandbox preview honors the amount, routes and goal settings without touching the live session', async t => {
  const f = host(t), a = f.audience, request = await client(t,f);
  const config = goal({showNames:true, celebrationId:'studio:milestone'});
  await request('/goals',config);
  a.ingest(bits('real',12));
  f.advance(500);
  const row = f.latest()[0];
  const before = a.control(), log = path.join(f.directory,'audience-ledger.jsonl');
  const bytes = fs.readFileSync(log);
  const emitted = f.boards.length;
  const preview = await request('/preview',{type:'goal',config,events:[bits('example',130),bits('example',130)]});
  assert.equal(preview.row.id,'preview');
  assert.equal(preview.row.payload.live.current,130);
  assert.equal(preview.row.payload.live.total,1);
  assert.equal(preview.row.design.event,'goal');
  assert.equal('token' in preview.row,false);
  const celebration = await request('/preview',{type:'goal',config,events:[bits('example',130)],celebrate:true});
  assert.equal(celebration.row.design.event,'milestone');
  assert.equal(celebration.row.payload.live.milestone,100);
  const poll = await request('/preview',{type:'poll',config:{designId:'studio:poll'},phase:'end'});
  assert.ok(poll.row.payload.live.choices.length);
  assert.equal(poll.row.payload.live.phase,'end');
  const previewAmount = amount => request('/preview',{
    type:'superchat', config:{min:300,designId:'studio:custom'}, sample:{amount,currency:'TWD'},
  });
  const low = await previewAmount(20);
  assert.equal(low.matched,false);
  assert.match(low.row.payload.amountText,/20/);
  assert.equal((await previewAmount(300)).matched,true);
  const routed = amount => request('/preview',{
    type:'superchat',config:{min:300,designId:'studio:custom',routes:[{key:'vip',designId:'studio:bits'}]},
    sample:{amount,currency:'TWD',key:'vip'},
  });
  const base = await routed(299), unlocked = await routed(300);
  assert.ok(unlocked.row.artKey);
  assert.equal(base.row.artKey,low.row.artKey);
  assert.notEqual(unlocked.row.artKey,base.row.artKey);
  assert.equal((await routed(350)).row.artKey,unlocked.row.artKey);
  assert.equal(f.audience.scene(unlocked.row.artKey),undefined);
  const missing = goal({designId:'studio:no-such-design'});
  assert.equal((await request('/preview',{type:'goal',config:missing},404)).code,'NOT_FOUND');
  assert.equal((await request('/goals',missing,404)).code,'NOT_FOUND');
  assert.deepEqual(a.control(),before);
  assert.deepEqual(fs.readFileSync(log),bytes);
  assert.equal(f.latest()[0].token,row.token);
  assert.equal(f.project(row).event,'goal');
  assert.equal(a.scene('preview'),undefined);
  f.advance(1000);
  assert.equal(f.boards.length,emitted);
  assert.equal(f.plays.length,0);
  assert.equal(f.show.snapshot().active,null);
});

test('a linked draft survives restart, conflicts reject stale edits, publication revokes only the replaced scene', async t => {
  const f = host(t), a = f.audience;
  const live = f.save('goal','On stage');
  const goalConfig = goal({designId:live.id});
  a.goal('save',null,goalConfig);
  a.goal('save',null,goal({title:'Untouched'}));
  const old = f.latest()[0];
  const read = f => f.latest().map(r => f.project(r).layers[0].text);
  const edit = (prior, text, options = {}) => ({
    id:prior.id,name:prior.name,expectedRevision:prior.revision,isolate:true,
    design:design('goal',text),...options,
  });
  const draft = f.designs.save(edit(live,'Draft')).item;
  assert.notEqual(draft.revision,live.revision);
  assert.deepEqual(a.control().library.staged,[live.id]);
  assert.throws(() => f.designs.remove(live.id),{code:'DESIGN_IN_USE'});
  assert.throws(() => f.designs.save(edit(live,'Other window')),{code:'CONFLICT'});
  assert.deepEqual(read(f),['On stage','goal']);
  assert.equal(f.latest()[0].token,old.token);
  assert.equal(f.project(old).layers[0].text,'On stage');
  assert.equal(f.designs.getDesign(draft.id).layers[0].text,'Draft');
  assert.equal(a.preview({type:'goal',config:goalConfig}).row.design.layers[0].text,'Draft');
  assert.doesNotMatch(JSON.stringify(f.boards),/Draft|On stage/);
  f.close();
  assert.equal(f.project(old),undefined);

  const next = host(t,f.directory), request = await client(t,next);
  const [previous,other] = next.latest();
  assert.equal(next.project(old),undefined);
  assert.deepEqual(read(next),['On stage','goal']);
  assert.equal((await request('/trial',{designId:draft.id,live:{current:550}})).ok,true);
  assert.equal(next.plays[0].payload.design.layers[0].text,'Draft');
  assert.equal(next.plays[0].payload.live.current,550);
  assert.equal(next.latest()[0].payload.live.current,0);
  assert.equal(next.latest()[0].token,previous.token);
  next.show.setHidden(true);
  assert.equal((await request('/trial',{designId:draft.id})).code,'OVERLAY_TEST_HIDDEN');
  next.show.setHidden(false);
  const [restored,retained] = next.latest();
  assert.notEqual(retained.token,other.token);
  next.designs.save(edit(draft,'Published',{apply:true,publishOnly:true}));
  assert.equal(next.project(restored),undefined);
  assert.equal(next.project(retained).event,'goal');
  assert.equal(next.latest()[1].token,retained.token);
  assert.deepEqual(read(next),['Published','goal']);
  assert.deepEqual(next.audience.control().library.staged,[]);
  assert.throws(() => next.designs.save(edit(draft,'Stale publish',{apply:true})),{code:'CONFLICT'});
  assert.deepEqual(read(next),['Published','goal']);
});

test('router handles manual input, shortcuts, anonymous adjustments, undo and removal with live services', async t => {
  const f = host(t), request = await client(t,f);
  const initial = await request('/');
  assert.equal(initial.local,true);
  assert.equal(initial.output,'lyrics');
  assert.equal((await request('/editor')).settings.output,initial.output);
  const bad = await request('/layout',{separate:'true'},400);
  assert.equal(bad.code,'INVALID_ROUTING');
  assert.equal((await request('/layout',{separate:true})).separate,true);
  const item = f.save('custom');
  const shortcut = {slot:3,key:'ticket',title:'Ticket',count:5,name:'Mika'};
  assert.equal((await request('/shortcuts',{items:[shortcut]}))[0].count,5);
  const saved = await request('/goals',goal({inputs:[{type:'custom',key:'ticket',metric:'count'}]}));
  const route = '/goals/' + saved.id;
  await request('/channel',{type:'custom',config:{enabled:true,designId:item.id,key:'ticket'}});
  assert.equal((await request('/trigger',shortcut)).credited,true);
  assert.equal(f.plays[0].output,'lyrics');
  assert.equal(f.plays[0].payload.n,5);
  assert.equal(f.audience.snapshot('standalone').rows[0].payload.live.current,5);
  const adjusted = await request(route+'/adjust',{delta:2,name:'Hidden',anonymous:true});
  assert.equal(adjusted.current,7);
  assert.equal(adjusted.entries.at(-1).name,'');
  assert.equal((await request(route+'/undo',{})).current,5);
  const removed = await request(route+'/removeEntry',{entryId:adjusted.entries[0].entryId});
  assert.equal(removed.current,0);
  assert.equal((await request(route+'/adjust',{delta:7})).current,7);
  assert.equal((await request(route+'/reset',{})).current,0);
  assert.equal(await request(route,undefined,200,'DELETE'),true);
  assert.equal((await request('/')).goals.length,0);
  assert.equal((await request(route+'/undo',{},404)).code,'NOT_FOUND');
  assert.throws(() => f.designs.remove(item.id),{code:'DESIGN_IN_USE'});
  await request('/channel',{type:'custom',config:{enabled:false}});
  f.designs.remove(item.id);
});

test('a malformed settings or ledger file is never replaced with empty state by a write', async t => {
  for (const name of ['audience-settings.json','audience-ledger.jsonl']) {
    const dir = folder(), file = path.join(dir,name), bytes = '{"broken":"private-path';
    fs.writeFileSync(file,bytes);
    const f = host(t,dir), request = await client(t,f);
    const state = await request('/');
    assert.equal(state.fault,'STORE_UNAVAILABLE');
    assert.deepEqual(state.goals,[]);
    assert.equal(f.audience.needs('bits'),false);
    assert.deepEqual(f.latest(),[]);
    const result = name === 'audience-settings.json'
      ? await request('/layout',{separate:true},503)
      : await request('/goals',goal(),503);
    assert.deepEqual(result,{code:'STORE_UNAVAILABLE'});
    assert.doesNotMatch(JSON.stringify(state),/private-path/);
    assert.equal(fs.readFileSync(file,'utf8'),bytes);
    assert.equal(f.plays.length,0);
  }
});

test('native artwork can be assigned to a goal and example fallbacks are converted without mutating the source', t => {
  const f = host(t), a = f.audience;
  const {tier,index} = D.choices('raid')[0];
  const key = 'preset:raid:' + tier + ':' + index;
  a.goal('save',null,goal({designId:key}));
  const row = f.latest()[0], converted = f.project(row);
  assert.equal(converted.event,'goal');
  assert.equal(converted.tier,tier);
  assert.equal(converted.variant,index);
  assert.equal(converted.eventCopy.detail,'{current}');
  assert.equal(a.scene(key),undefined);
  assert.throws(() => a.goal('save',null,goal({designId:key+':extra'})), {code:'NOT_FOUND'});
  const sample = type => a.preview({type,config:{},phase:'progress'}).row.design;
  assert.equal(sample('prediction').event,'prediction');
  assert.equal(sample('prediction').layers[0].text,'poll');
  assert.equal(sample('poll').event,'poll');
  assert.equal(sample('twitchGoal').event,'twitchGoal');
  assert.equal(sample('twitchGoal').layers[0].text,'goal');
  assert.equal(f.project(row),converted);
});

test('a singing hold preserves the original notification even when the linked design changes', t => {
  const f = host(t), a = f.audience;
  const record = f.save('bits','Old');
  activate(f,'bits',{designId:record.id});
  f.show.updateSettings({alerts:{timing:{singing:'wait'}}});
  f.show.setSongState(true);
  assert.equal(a.ingest(bits('old')).waiting,true);
  assert.equal(f.plays.length,0);
  f.designs.save({id:record.id, name:'New', design:design('bits','New'), apply:true, publishOnly:true,
    isolate:true, expectedRevision:record.revision});
  assert.equal(a.ingest(bits('new')).waiting,true);
  f.show.setSongState(false);
  f.show.releaseWaiting();
  f.show.skip();
  assert.deepEqual(f.plays.map(p => p.payload.design.layers[0].text), ['Old','New']);
});

test('goal rehearsal uses a shared ledger for linked artwork and never publishes it', t => {
  const f = host(t);
  const draft = goal({displays:[{designId:'studio:custom',placement:{x:123}},{visible:false}]});
  const options = {type:'goal',config:draft,display:0,assemble:true,events:[bits('preview',62)]};
  const data = f.audience.preview(options);
  assert.equal(data.companions.length,1);
  assert.equal(data.row.placement.x,123);
  assert.equal(data.row.order,1);
  assert.equal(data.companions[0].order,0);
  assert.equal(data.row.payload.live.current,62);
  assert.equal(data.companions[0].payload.live.current,62);
  assert.equal(data.companions[0].payload.live.entries[0].name,'');
  assert.deepEqual(f.audience.preview({...options,assemble:false}).companions,[]);
  assert.deepEqual(f.latest(),[]);
  assert.deepEqual(f.plays,[]);
});

test('credits collect the whole period, merge anonymous amounts and page through a frozen set', async t => {
  const f = host(t), a = f.audience, call = await client(t,f);
  const saved = await call('/goals',goal({creditsId:'studio:credits',creditsSize:2,showNames:true}));
  a.ingest(bits('early',11,{name:'Early'}));
  for (let i=0;i<110;i++) a.ingest(bits('later-'+i,2,{name:'Aki'}));
  a.ingest(bits('last',5,{name:'Late'}));
  a.ingest(bits('hidden',42,{name:'Never publish',anonymous:true}));
  assert.equal(a.control().goals[0].entries.length,100);
  const before=a.control().goals[0].current;
  const url = '/goals/'+saved.id+'/credits';
  const demo=await call('/preview',{type:'goal',credits:true,config:saved,events:[bits('demo')]});
  assert.equal(demo.row.payload.eventType,'credits');
  assert.equal(demo.row.payload.live.people,1);
  assert.equal(f.plays.length,0);
  const start = await call(url,{});
  assert.equal(start.ok,true);
  assert.equal((await call(url,{})).ok,false);
  assert.equal(a.control().goals[0].current,before);
  const first=f.plays[0].payload.live;
  assert.equal(first.pages,2);
  assert.equal(first.people,4);
  assert.deepEqual(first.entries.map(r=>[r.name,r.value]),[['Early',11],['Aki',220]]);
  a.ingest(bits('after',20,{name:'Next run'}));
  f.advance(30000);
  assert.equal(f.plays.length,2);
  const second=f.plays[1].payload.live;
  assert.equal(second.page,2);
  assert.deepEqual(second.entries.map(r=>[r.name,r.value]),[['Late',5],['',42]]);
  assert.doesNotMatch(JSON.stringify(f.plays),/Next run|Never publish|entryId/);
  const privateGoal=await call('/goals',{...saved,showNames:false});
  assert.equal(privateGoal.current,before+20);
  assert.equal((await call(url,{})).ok,true);
  assert.equal(f.plays[2].payload.live.entries.length,1);
  assert.doesNotMatch(JSON.stringify(f.plays[2]),/Aki|Early|Late|Never publish|Next run/);
});

test('credits can be interrupted, respect visibility, and never occupy the whole alert queue', t => {
  const f=host(t), a=f.audience;
  const g=a.goal('save',null,goal({creditsId:'studio:credits',creditsSize:1,showNames:true}));
  a.ingest(bits('a',2));
  a.ingest(bits('b',2,{name:'B'}));
  assert.equal(a.credits(g.id).ok,true);
  f.show.skip();
  f.advance(20000);
  assert.equal(f.plays.length,1);
  assert.equal(a.credits(g.id).ok,true);
  activate(f,'bits');
  a.ingest(bits('c',3,{name:'C'}));
  assert.equal(f.show.snapshot().queued,1);
  f.advance(30000);
  assert.deepEqual(f.plays.map(p=>p.payload.eventType),['credits','credits','bits','credits']);
  f.show.clearAll();
  a.credits(g.id);
  a.goal('save',null,{...g,showNames:false});
  assert.equal(f.show.snapshot().active,null);
  f.show.setHidden(true);
  assert.equal(a.credits(g.id).ok,false);
  f.show.setHidden(false);
  a.credits(g.id);
  a.credits(g.id,true);
  assert.equal(f.show.snapshot().active,null);
  f.advance(20000);
  assert.equal(f.plays.length,6);
});


test('configuration conflicts never overwrite a second panel or block a contribution', async t => {
  const f=host(t), a=f.audience, call=await client(t,f);
  const saved=await call('/goals',goal({creditsId:'studio:credits'}));
  const url='/goals/'+saved.id;
  const {revisions}=await call('');
  const expectedRevision=revisions.goals[saved.id];
  a.ingest(bits('new',22));
  assert.equal((await call('')).revisions.goals[saved.id],expectedRevision);
  const edited=await call('/goals',{...saved,expectedRevision,title:'New name',showNames:true});
  assert.equal(edited.current,22);
  assert.equal((await call('/goals',{...saved,expectedRevision},409)).code,'STALE_CONFIG');
  for (const action of ['reset','adjust','undo','removeEntry','credits']) {
    assert.equal((await call(url+'/'+action,{expectedRevision,delta:10},409)).code,'STALE_CONFIG');
  }
  assert.equal((await call(url,{expectedRevision},409,'DELETE')).code,'STALE_CONFIG');
  const state=(await call('')).goals[0];
  assert.equal(state.current,22);
  assert.equal(state.title,'New name');
  assert.equal(f.plays.length,0);
  const channel={type:'bits',config:{enabled:true},expectedRevision:revisions.channels.bits};
  await call('/channel',channel);
  await call('/channel',channel,409);
  await call('/channel',{type:'custom',config:{enabled:true},expectedRevision:revisions.channels.custom});
  const keys={items:[{title:'Test',key:'custom',slot:1}],expectedRevision:revisions.shortcuts};
  await call('/shortcuts',keys);
  await call('/shortcuts',keys,409);
  await call('/layout',{separate:true,expectedRevision:revisions.layout});
  await call('/layout',{separate:false,expectedRevision:revisions.layout},409);
});


test('activity layer conditions see the same level, ending and end states as rehearsal', t => {
  const f=host(t), a=f.audience;
  activate(f,'hype');
  const options={type:'hype',config:{designId:'studio:hype'}};
  for(const phase of ['begin','progress','level','ending','end']) {
    assert.equal(a.preview({...options,phase}).row.payload.live.phase,phase);
  }
  const live=(id,phase,level)=>a.ingest({type:'hype',source:'twitch',activityId:'test',eventId:id,at:f.now(),phase,
    startedAt:f.now()-3000, expiresAt:f.now()+20000,level,total:level*510,current:150,target:500});
  const phase=()=>f.latest()[0].payload.live.phase;
  live('a','begin',1);
  assert.equal(phase(),'begin');
  live('b','progress',2);
  assert.equal(phase(),'level');
  f.advance(3000);
  assert.equal(phase(),'progress');
  f.advance(8000);
  assert.equal(phase(),'ending');
  live('c','end',2);
  assert.equal(phase(),'end');
  assert.equal(f.plays.length,0);
});


test('the original six channels share live switches and activate a separate editable conversion', async t => {
  const f=host(t), call=await client(t,f);
  const initial=await call('');
  for (const type of D.Events.native) {
    const config=initial.settings.channels[type];
    assert.equal(config.enabled,false);
    const {row}=await call('/preview',{type,config,sample:{name:'Mika',amount:500,currency:'TWD'}});
    assert.equal(row.design.event,type);
    assert.equal(row.payload.name,'Mika');
    if (type==='follow') assert.equal(row.payload.titleOverride,'New follower!');
    if (type==='donation') assert.match(row.payload.amountText,/500/);
  }
  const config={enabled:true,designId:'preset:raid:r4:0'};
  const {row}=await call('/preview',{type:'follow',config});
  assert.equal(row.design.visualEvent,'raid');
  assert.equal(row.design.event,'follow');
  assert.equal(f.designs.summary().items.length,0);
  assert.equal(f.show.getSettings().alerts.followEnabled,false);
  assert.equal(f.plays.length,0);
  const request={type:'follow',config,expectedRevision:initial.revisions.channels.follow};
  const saved=await call('/channel',request);
  await call('/channel',request,409);
  assert.equal(f.designs.summary().items.length,1);
  assert.equal(f.designs.summary().active.follow,saved.designId);
  assert.deepEqual(f.designs.resolveDesign('follow'),row.design);
  assert.equal(f.designs.resolveDesign('raid'),null);
  assert(f.show.handleSupport({type:'follow',eventId:'sample',userId:'m',name:'Mika'}).ok);
  assert.equal(f.plays[0].payload.design.visualEvent,'raid');
  await call('/channel',{type:'follow',config:saved});
  assert.equal(f.designs.summary().items.length,1);
  await call('/channel',{type:'follow',config:{enabled:false,designId:''}});
  assert.equal(f.designs.resolveDesign('follow'),null);
  assert.equal(f.show.getSettings().alerts.followEnabled,false);
  assert.equal(f.designs.summary().items.length,1);
  const switchSub={type:'sub',config:{enabled:true,designId:''}};
  await call('/channel',switchSub);
  assert.equal((await call('')).settings.channels.resub.enabled,true);
  f.show.updateSettings({alerts:{subEnabled:false}});
  assert.equal((await call('')).settings.channels.sub.enabled,false);
  await call('/channel',{type:'donation',config:{enabled:true,designId:'missing'}},404);
  assert.equal(f.show.getSettings().donations.enabled,false);
  assert.equal(fs.existsSync(path.join(f.directory,'audience-settings.json')),false);
});

test('classic bindings preserve unrelated drafts and cannot publish a staged project by toggling', t=>{
  const f=host(t), a=f.audience;
  const item=f.save('sub','before');
  a.saveChannel('sub',{enabled:true,designId:item.id});
  const previous=a.control().revisions.channels.sub;
  f.designs.save({...item,design:design('sub','draft'),isolate:true});
  assert.throws(()=>a.saveChannel('sub',{enabled:false,designId:item.id},previous),{code:'STALE_CONFIG'});
  a.saveChannel('sub',{enabled:false,designId:item.id});
  assert.equal(f.designs.resolveDesign('sub').layers[0].text,'before');
  const next=a.saveChannel('resub',{enabled:true,designId:item.id});
  assert.notEqual(next.designId,item.id);
  assert.equal(f.designs.resolveDesign('resub').layers[0].text,'draft');
  assert.equal(f.designs.resolveDesign('sub').layers[0].text,'before');
  assert.deepEqual(f.designs.summary().staged,[item.id]);
});

test('a combined rehearsal retains only other published scenes and never changes a token or ledger', t=>{
  const f=host(t),a=f.audience;
  const first=a.goal('save',null,goal({displays:[{designId:'studio:custom'}]}));
  const second=a.goal('save',null,goal({title:'Second'}));
  const original=a.snapshot().rows;
  const before=a.control().revisions.scene;
  const preview=config=>a.preview({type:'goal',context:true,assemble:true,config});
  const result=preview(first);
  assert.equal(result.companions.length,1);
  assert.equal(result.references.length,1);
  assert.equal(result.references[0].token,original[2].token);
  assert.equal(result.references[0].payload.live.title,second.title);
  assert(result.references[0].order>result.row.order);
  assert.equal(result.references[0].design,undefined);
  assert.equal(preview(second).references.length,2);
  assert.equal(a.preview({type:'goal',config:first}).references,undefined);
  assert.equal(before,a.control().revisions.scene);
  assert.deepEqual(a.snapshot().rows,original);
  assert.equal(f.plays.length,0);
  f.show.setHidden(true);
  assert.deepEqual(preview(first).references,[]);
  assert.equal(f.project(original[0]),undefined);
});

test('placing and arranging an arbitrary set of views preserves depth, opacity and existing assets',()=>{
  const R=require('../public/js/alert-routing');
  const occupied=[R.nextPlacement([])];
  for(let i=1;i<9;i++)occupied.push(R.nextPlacement(occupied,true));
  assert.equal(new Set(occupied.map(p=>p.x+'/'+p.y)).size,9);
  assert.notDeepEqual(R.nextPlacement(occupied.slice(0,1)),occupied[0]);
  const places=occupied.map((p,i)=>({...p,z:i-4,opacity:100-i,during:15+i}));
  const backup=JSON.stringify(places);
  for (const shape of ['grid','ring','column','row']) for(let n=2;n<=9;n++){
    const layout=R.arrange(places.slice(0,n),shape);
    assert.equal(layout.length,n);
    assert.equal(new Set(layout.map(p=>p.x+'/'+p.y)).size,n);
    for(const [i,p] of layout.entries()){
      assert.equal(p.z,places[i].z);
      assert.equal(p.during,places[i].during);
      assert.equal(p.opacity,places[i].opacity);
      assert.deepEqual(p,R.placement(p));
    }
  }
  assert.equal(JSON.stringify(places),backup);
});

test('only a completed campaign offers a one-way carry-over, excluding names, orders and replayed events',async t=>{
  const {createChristmasEvent,CHRISTMAS_END}=require('../server/services/christmas-event');
  const directory=folder(), end=Date.parse(CHRISTMAS_END);
  const past=createChristmasEvent({directory,now:()=>end-10000});
  past.setConfig({title:'Album',goal:3500,base:500});
  assert(past.addOrder({source:'nekolive',name:'Old supporter',eventId:'private-id',amount:150,currency:'TWD'}).ok);
  assert.equal(past.archivedGoal(),null);
  past.saveNow();
  const archive=createChristmasEvent({directory,now:()=>end+1});
  const file=path.join(directory,'christmas-event.json');
  const snapshot=fs.readFileSync(file,'utf8');
  const f=host(t);
  const api=await client(t,f,[['old',{}],['running',past],['christmas',archive]]);
  const state=await api('');
  assert.deepEqual(state.previous,[{key:'christmas',title:'Album',target:3500,base:650,endsAt:end}]);
  assert.doesNotMatch(JSON.stringify(state),/Old supporter|private-id/);
  assert.equal(f.latest().length,0);
  const goal=await api('/goals',{title:'Album',unit:'TWD',target:3500,base:650,
    inputs:[{type:'donation',metric:'amountTwd'}],celebrationId:'studio:milestone',milestones:[600]});
  assert.equal(goal.current,650);
  assert.deepEqual(goal.entries,[]);
  f.audience.recoverDonation({source:'nekolive',eventId:'private-id',amount:150,currency:'TWD',at:f.now()-100});
  assert.equal(f.audience.control().goals[0].current,650);
  assert.equal(f.plays.length,0);
  f.show.handleDonation({source:'nekolive',eventId:'new-event',amount:50,currency:'TWD'});
  assert.equal(f.audience.control().goals[0].current,700);
  assert.equal(fs.readFileSync(file,'utf8'),snapshot);
});
