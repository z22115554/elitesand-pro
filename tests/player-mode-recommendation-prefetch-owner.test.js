'use strict';

const { readFileSync } = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { test } = require('node:test');

const source = (file) => readFileSync(path.join(__dirname, '..', file), 'utf8');
const src = {
  svc: source('server/services/player-mode.js'),
  queue: source('server/services/player-mode-queue.js'),
  api: source('server/routes/api/player-mode.js'),
  error: source('server/utils/import-error.js'),
};

async function scenarioResult(src, scenario) {
 const ids={A:'audioAAAA01',B:'audioBBBB02',C:'audioCCCC03',D:'audioDDDD04',E:'audioEEEE05'};
 const key=k=>'yt:'+ids[k], item=k=>({key:key(k),title:k});
 function hold(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};}
 function module(src,deps,clock){
   const m={exports:{}};
   new Function('module','require','setTimeout','clearTimeout',src)(
      m,k=>{if(k in deps)return deps[k];throw Error(k);},clock||(()=>({})),()=>{});
   return m.exports;
 }
 const calls=[],reports=[],status=[],log={warn(){},info(){},error(){}};
 const recommendation=hold(), download=hold();
 const ready=new Set([ids.A,ids.C]);
 const cache={load(){}, has:(id)=>ready.has(id),get:(id)=>ready.has(id)?{meta:{duration:10}}:null,usage:()=>({bytes:0}),
   audioPath:(id)=>'/inert/'+id+'.wav',readLyrics:()=>null, readLyricLevel:()=>0, touch:()=>{} };
 const queue=module(src.queue,{});
 const hygiene={'../utils/logger':{createLogger:()=>log},'../utils/track-schema':{lrcDefaultOffset:()=>0},'../utils/youtube-url':{},'../utils/japanese-song':{isJapaneseSong:()=>false},
   '../utils/socket-broadcast':{CONTROL_ROOM:'test-control',READ_ONLY_ROOM:'test-observer'},
   './player-mode-queue':queue,'./player-mode-cache':{createPlayerCache:()=>cache,lyricLevelOf:()=>0},'./player-mode-blacklist':{findNeverPlayMatch:()=>null},
   './player-mode-sources':{anonymousFirst:(fn)=>fn([])},'./lrc-parser':{},'./json-store':{createJsonStore:()=>({load:()=>({}),save:()=>true})},
   fs:{},path:{join:(...p)=>p.join('/')},crypto:{},'node:util':require('node:util')};
 const service=module(src.svc,hygiene);
 const player=service.createPlayerMode({io:{emit:(name,payload)=>reports.push([name,payload])},ctx:{playState:{playlist:[],isPlaying:false}},
    dataDir:'/inert',downloadsDir:'/inert',libraryStore:{getLibraryCount:()=>0},
    getAudioProcessor:()=>({fetchForPlayer:(u,opts)=>{calls.push(['prefetch',u,opts.requestId]);return download.promise;},
      getPlaylistDetails:(u)=>{calls.push(['recommendation',u]);return recommendation.promise;}})});
 const begin=src.api.indexOf("router.post('/player/fetch'");
 const end=src.api.indexOf("router.post('/player/playlists'",begin);
 let fetchHandler;
 new Function('router','requirePin','service','classifyImportError','log',src.api.slice(begin,end))(
   {post:(url,_,fn)=>{fetchHandler=fn;}},()=>{},()=>player,module(src.error,{}).classifyImportError,log,
 );
 function fetch(key) {
  return new Promise(resolve=>{const res={statusCode:200,status(code){this.statusCode=code;return this;},json(body){resolve({status:this.statusCode,body});}};
    fetchHandler({body:{key,requestId:'inert-preload'}},res);});
 }
 for(const x of [player.setMode('player'),player.playItems(['A','B','C'].map(item),key('A')),player.start(key('A'),'controller-P2')])if(!x.ok)throw Error(JSON.stringify(x));
 const awaitingFetch=fetch(key('B')); // upNext of A, as reconcile does.
 for(const x of [player.playKey(key('C')),player.start(key('C'),'controller-P2')])if(!x.ok)throw Error(JSON.stringify(x));
 if(scenario==='removed') player.removeFromQueue(key('B'));
 const initial=scenario==='manual' ? player.next() : player.ended(key('C'));
 const pending=player._pendingAutoContinue();
 if(!initial.pending||!pending)throw Error('recommendation was not pending');
 if(scenario==='pause') player.toggle(false);
 if(scenario==='enqueue') player.enqueue(item('E'));
 if(scenario==='disable') player.setAutoplay(false);
 if(scenario==='switch') player.setMode('live');
 if(scenario==='currentFailure') player.failed(key('C'),'actual current track failed');
 if(scenario==='cancelled') download.reject(Object.assign(new Error('cancelled'),{code:'IMPORT_CANCELLED'}));
 else download.reject(Object.assign(new Error('Download failure'),{code:'IMPORT_FAILED'}));
 const routed=await awaitingFetch;
 recommendation.resolve({entries:[{id:ids.B,title:'stale B'},{id:ids.D,title:'recommended D'}]});
 await pending;
 return {routedStatus:routed.status,errorCode:routed.body.code,initial,
    current:player.panelState().queue.currentKey,wantPlay:player.panelState().playback.wantPlay,
    b:player.panelState().queue.items.find(x=>x.key===key('B'))?.status,
    notices:reports.filter(([e])=>e==='player:notice').map(([,m])=>m.kind),calls:calls.map(x=>x[0])};
}

for (const scenario of ['ordinary', 'manual', 'removed']) {
  test('an older prefetch failure cannot supersede the current recommendation wait: ' + scenario, async () => {
    const result = await scenarioResult(src, scenario);
    assert.deepEqual(result.initial, { ok: true, pending: true });
    assert.equal(result.routedStatus, 500);
    assert.equal(result.errorCode, 'IMPORT_FAILED');
    assert.equal(result.b, scenario === 'removed' ? undefined : 'failed');
    assert.equal(result.current, 'yt:audioDDDD04');
    assert.equal(result.wantPlay, true);
    assert.deepEqual(result.notices, []);
    assert.deepEqual(result.calls, ['prefetch', 'recommendation']);
  });
}

test('a genuinely cancelled old prefetch still is not a failed song', async () => {
  const result = await scenarioResult(src, 'cancelled');
  assert.equal(result.routedStatus, 409);
  assert.equal(result.errorCode, 'IMPORT_CANCELLED');
  assert.equal(result.b, 'waiting');
  assert.equal(result.current, 'yt:audioDDDD04');
  assert.equal(result.wantPlay, true);
});

for (const scenario of ['pause', 'enqueue', 'disable', 'switch']) {
  test('later operator action still supersedes the pending recommendation: ' + scenario, async () => {
    const result = await scenarioResult(src, scenario);
    assert.equal(result.current, 'yt:audioCCCC03');
    assert.equal(result.wantPlay, false);
    assert.equal(result.b, 'failed');
    assert.deepEqual(result.calls, ['prefetch', 'recommendation']);
  });
}

test('a genuine failure of the current song still supersedes the recommendation', async () => {
  const result = await scenarioResult(src, 'currentFailure');
  assert.equal(result.current, null);
  assert.equal(result.wantPlay, false);
  assert.deepEqual(result.notices, ['failed']);
});
