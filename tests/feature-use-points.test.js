'use strict';

const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { once } = require('node:events');
const vm = require('node:vm');
const express = require('express');
const dirs = require('./helpers/isolated-data').createIsolatedDirs();
Object.assign(process.env, dirs.env);
after(dirs.cleanup);
const telemetry = require('../server/services/usage-telemetry');
const { createYouTubeSources } = require('../server/services/youtube-sources');
const designs = require('../server/routes/api/alert-designs');
const read = name => fs.readFileSync(path.join(__dirname, '../public/js', name), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));

function capture(t) {
  const events = [];
  t.mock.method(telemetry, 'recordFeature', (...args) => events.push(args));
  return events;
}

test('alert_design is recorded only after a successful explicit design save', async t => {
  const events = capture(t);
  const server = express().use('/api/alert-designs', express.json(), designs).listen(0, '127.0.0.1');
  t.after(() => {
    server.closeAllConnections();
    return new Promise(resolve => server.close(resolve));
  });
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port + '/api/alert-designs';
  const post = async (body, suffix = '') => fetch(url + suffix, {
    method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(body),
  });
  assert.ok((await fetch(url)).ok);
  assert.equal((await post({ name:'private', design:{} })).status, 400);
  assert.deepEqual(events, []);
  const body = { name:'private', design:{ version:1, event:'sub', tier:'sub', variant:0, duration:4,
    layers:[{type:'text',text:'private content'}] } };
  const saved = await post(body);
  assert.equal(saved.status, 200);
  const { item } = await saved.json();
  assert.deepEqual(events, [['alert_design']]);
  assert.ok((await post({ id:item.id, event:'sub' }, '/activate')).ok);
  assert.equal((await post({ ...body, id:item.id, expectedRevision:'stale' })).status, 409);
  assert.deepEqual(events, [['alert_design']]);
});

test('youtube_alert counts real, de-duplicated arrivals, never a connection or a rehearsal', async t => {
  const events = capture(t);
  let notify;
  const source = createYouTubeSources({
    directory:dirs.env.ELITESAND_DATA_DIR, storage:null, onEvent() {},
    providers:{ onecomme:({onEvent,onStatus}) => ({
      installed:() => 'installed', start() { notify=onEvent; onStatus({state:'live'}); }, stop() {},
    }) },
  });
  t.after(source.close);
  await source.ready;
  source.command({action:'connect',source:'onecomme'});
  const row = {type:'gift',eventId:'private-id',source:'youtube',name:'private',count:3,message:'private'};
  notify({...row,type:'chat'});
  notify({...row,source:'twitch'});
  notify({...row,eventId:'sim-private'});
  notify({...row,eventId:'private-old',recovery:true});
  notify(row,{test:true});
  assert.deepEqual(events, []);
  notify(row); notify(row);
  assert.deepEqual(events, [['youtube_alert']]);
  for (const type of ['membership','superchat']) notify({...row,type,eventId:'private-' + type});
  source.command({action:'stop'});
  notify({...row,eventId:'late'});
  assert.deepEqual(events, [['youtube_alert'],['youtube_alert'],['youtube_alert']]);
});

function panel() {
  const sent = [];
  const context = {
    window: { addEventListener() {} }, document: { hidden:false, getElementById:() => null, addEventListener() {} },
    SocketClient: { connected:() => true, send(topic, payload) {
      sent.push([topic, JSON.parse(JSON.stringify(payload))]);
      return true;
    }, on() {} },
  };
  vm.runInNewContext(read('usage-telemetry-settings.js'), context);
  return { sent, context };
}

test('custom_stage sends only a fixed, once-a-day flag while a song plays', async () => {
  const {sent,context} = panel();
  let playing = false, receive;
  const track = {id:'private-track',entryId:'private-entry',title:'private song',duration:60,
    lyrics:'',parsedLyrics:[{time:1000, text:'private lyrics', words:[]}]};
  const app = {state:{currentOffsetMs:0}, isPlaying:()=>playing, getPlaybackPositionMs:()=>0, getPlaybackRate:()=>1};
  const state = {getCurrentTrack:()=>track};
  Object.assign(context.window, {AppShared:app,VKState:state,ElitesandShell:{
    liveStageSupported:true, liveStage:async()=>null, sendStageClock() {},
    onLiveStageStatus(fn) { receive=fn; return () => {}; },
  }});
  const pin = { fetchWithPin:async()=>({ok:true,json:async()=>({ok:true,bpm:120,beats:[1],energy:[1,1],energyRate:1})}) };
  vm.runInNewContext(read('app-live-stage.js'), { ...context, PinAuth:pin, AppShared:app,VKState:state,
    AbortController, queueMicrotask, clearInterval, clearTimeout,setInterval:()=>1,setTimeout:()=>1,
    SharedUtils:{parseLrcLyrics:()=>[]} });
  const preview = scene => receive({type:'preview',preview:{scene,name:'private.glb',image:'private image'}});
  const custom = 'local-0123456789abcdef01234567';
  receive({phase:'waiting',active:true});
  await settle();
  preview(custom);
  assert.deepEqual(sent, []);
  playing = true;
  preview('tidal');
  preview(custom);
  preview('local-0123456789abcdef01234568');
  preview('custom');
  assert.deepEqual(sent, [['usage:report',{scene:'tidal'}],['usage:feature',{name:'custom_stage'}]]);
});

test('vocal_harmony waits for a keyed, live, confirmed engine harmony and excludes stale clocks', async () => {
  const {sent,context} = panel();
  const desk = read('vocal-desk.js');
  const start = desk.indexOf('const tune = window.VocalTune.create(');
  const end = desk.indexOf('\n  });', start);
  assert.ok(start >= 0 && end > start);
  let callback;
  context.window.VocalTune = { create(options) { callback = options.onHarmony; } };
  vm.runInNewContext(desk.slice(start, end + 6), context);
  const player = {valid:true,playing:true,track:{id:'private-track'},sourceTime:0,effectiveContextTime:0,
    playbackRate:1,pitchShift:0,outputLatencySeconds:0,dspLatencySeconds:0,audioContext:{currentTime:0}};
  let tick, report = {mode:'light',harmony:'off',focus:false,following:false,melody:1}, keyReady = false;
  const tune = require('../public/js/vocal-tune').create({
    invoke:async () => ({ok:true,result:report}), snapshot:()=>player, onHarmony:callback,
    every(fn) { tick=fn; return 1; }, cancel() {},
    load:async()=>({status:'ready',guide:{contourSeconds:.02,tuning:0,contour:Array.from({length:100},(_,i)=>[i*.02,60])}}),
    loadKey:async()=>keyReady ? {status:'ready',result:{tonicPc:0,mode:'major',confidence:'high',modulation:false}} : null,
    storage:{getItem:()=>null,setItem() {}},
  });
  tune.setMode('light');
  tune.setHarmony('upper');
  assert.deepEqual(sent, []);
  tune.setLive(true);
  await settle();
  tune.observe(report);
  report={...report,harmony:'upper',following:true};
  tick(); await settle();
  assert.deepEqual(sent, [], 'no usable key');
  keyReady = true;
  report={...report,harmony:'off'};
  tune.refresh(); await settle();
  tick(); await settle();
  report={...report,harmony:'upper',following:false};
  tick(); await settle();
  report={...report,following:true,melody:2};
  tick(); await settle();
  assert.deepEqual(sent, [], 'no acknowledged harmony on the current melody');
  report={...report,melody:1};
  tick(); await settle();
  tick(); await settle();
  assert.deepEqual(sent, [['usage:feature',{name:'vocal_harmony'}]]);
  tune.setLive(false);
});
