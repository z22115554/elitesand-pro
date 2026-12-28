'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const read = file => readFileSync(join(__dirname, '..', file), 'utf8').replace(/\r\n/g, '\n');
const lib = read('public/js/media-library.js');
const aux = read('public/js/ai-separation-client.js');
const srv = read('server/services/ai-separation-jobs.js');
const routes = read('server/routes/api/separation.js');

// Use the actual start/cancel handlers, worker coordinator, progress ingester, and Library
// controls; only transport, the device probe, and worker/files/DOM are inert.

const cut = (src, a, b) => {
  const i = src.indexOf(a), j = src.indexOf(b, i + a.length);
  if (i < 0 || j < i) throw Error('anchor ' + a);
  return src.slice(i, j);
};

function progressApi(socket, states = new Map()) {
  const source = [
    cut(aux, '  const subscribers = new Set();', '  let ensurePromise'),
    cut(aux, '  function normalizePercent(value, stage)', '  async function getBundleStatus('),
  ].join('\n');
  return new Function('SocketClient', 'states', source + `
    return { ingest: typeof ingestNormalizedProgress === 'function' ? ingestNormalizedProgress : ingest,
      subscribe, subscribeCancelledIdentity: typeof subscribeCancelledIdentity === 'function' ? subscribeCancelledIdentity : undefined };

  `)(socket, states);
}

async function scenario(kind, layout){
 const def=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
 const gate=def(); let released=false;
 const state={A:{id:'A',filename:'fixtureA.wav',separationStatus:'none'},B:{id:'B',filename:'fixtureB.wav',separationStatus:'none'}};
 const trace=[], events=new Map(), post=new Map(), renders=[], live=new Map();
 const socket={on(name,cb){const channel=events.get(name)||[];channel.push(cb);events.set(name,channel);}};
 const ps={playlist:[],currentTrack:null};
 let client;
 const io={emit(name,data){trace.push([name,data.stage||null,data.jobId||null]);for(const cb of events.get(name)||[])cb(data);}};
 const logger={warn(){},info(){},error(){}};
 const stash={
  queue:[],activeJob:null,wired:true,pythonAttempts:new Map(), deps:{io,playState:ps,persistState(){},broadcastState(){},updateLibraryMeta(id,patch){Object.assign(state[id],patch);}},
  libraryStore:{peekEntry:id=>state[id],getLibrarySummary:()=>Object.values(state).map(x=>({...x}))},
  findTrack:()=>null,emitToControlClients(_io,name,data){if(name!=="library:list")throw Error(name);if(client){client.cache=data;client.applyView();}},
  log:logger,
  require(name){if(name==="./mac-beta-diagnostics")return {milestone(){}};throw Error(name);},
  supervisor:{probe:async()=>{if(!released&&kind!=="queued")await gate.promise;return {cudaAvailable:true};}},startPython(){trace.push(["worker-replaced-with-inert-spy"]);},
 };
 if(kind==="queued")stash.activeJob={trackId:"B"};
 const actualServerCode=[
  cut(srv,"function applyResult(","function startPython("),
  cut(srv,"async function dispatch(","// 與補回舊伴奏"),
  cut(srv,"function finishAndAdvance(","function finalizeError("),
  cut(srv,"function finalizeCancelled(","function wireDependencies("),
  cut(srv,"async function startJobForTrack(","function getActiveJobs("),
 ].join("\n");
 const jobs=new Function("scope",`with(scope){${actualServerCode}\n return {startJobForTrack,cancelJobForTrack};}`)(stash);
 const router={post:(p,_,cb)=>post.set(p,cb)};
 new Function("router","requirePin","aiSeparationJobs","libraryStore","aiSeparationBundle","downloadsDir","aiDataDir","path","macBetaDiagnostics","log",
  cut(routes,"router.post('/library/:id/separate',","// ─── 精準對時元件"))(router,()=>{},jobs,{getEntry:id=>state[id]},{isAvailable:()=>true},"/inert","/inert",{join:(...x)=>x.join("/")},{milestone(){}},logger);
 const invoke=(path,id)=>new Promise(res=>{
  const response={code:200,status(n){this.code=n;return this;},json(d){trace.push(["http",path,this.code,d.jobId||null]);res({ok:this.code===200,json:()=>Promise.resolve(d)});}};
  post.get(path)({params:{id}},response);
 });
 let row;
 const mkRow=(markup,work)=>{
   const make={disabled:/disabled/.test(markup),textContent:markup,classList:{remove(){}}};
   const cancel={disabled:false,textContent:"cancel",remove(){}};
   const cover={style:{setProperty(){}},querySelector:()=>null,remove(){}};
   return {make,cancel,querySelector(s){if(s===".lib-separate")return this.make;if(s===".lib-separate-cancel")return work?this.cancel:null;if(s===".lib-cover-progress")return work?cover:null;return null;}};
 };
 const shared = progressApi(socket, live);
 client={SocketClient:socket,cache:stash.libraryStore.getLibrarySummary(),viewMode:layout,
   window:{AiSeparation:{...shared,get:id=>live.get(String(id)),label:o=>o.stage,ensureReady:async()=>true,cancel:async id=>(await invoke('/library/:id/separate/cancel',id)).ok}},
   PinAuth:{fetchWithPin:(url)=>invoke('/library/:id/separate',url.split('/')[3])},toast:(m,t)=>trace.push(["toast",m,t]),tr:x=>x,tx:x=>x,escapeHtml:x=>x,
   listEl:{querySelector:()=>row},
   CSS:{escape:String},document:{activeElement:null},console:{warn(){}},
 };
 const front=[
  cut(lib,"  function separationButtonHtml(","  // 純試聽用"),
  cut(lib,"  const pendingSeparationStarts =","  // 媒體庫列採事件代理："),
 ].join("\n");
 const ui=new Function("scope",`with(scope){${front}\nreturn {startSeparation,cancelSeparation,separationButtonHtml};}`)(client);
 client.applyView=()=>{const item=client.cache[0], html=ui.separationButtonHtml(item,layout==="grid"), work=item.separationStatus==="processing"||live.get("A")?.stage==="queued";row=mkRow(html,work);renders.push([item.separationStatus,live.get("A")?.stage||null,work]);};
 client.applyView();
 const ongoing=ui.startSeparation(client.cache[0],row);
 for(let i=0;i<12;i++)await Promise.resolve();
 const before={active:!!stash.activeJob,working:!!row.querySelector(".lib-separate-cancel"),server:state.A.separationStatus};
 let second;
 if (kind==="cancel-active" || kind==="cancel-other-controller-starts") {
   if (!before.working) throw Error("cancel not reachable");
   await ui.cancelSeparation(client.cache[0],row);
   if (kind==="cancel-other-controller-starts") second=invoke('/library/:id/separate','A');
 } else if (kind === "hold" || kind === "different-job") {
   io.emit("separation:progress",{trackId:kind === "hold" ? "B" : "A",jobId:"older-fixture",stage:"cancelled"});
 }
 released=true;gate.resolve();
 await ongoing;
 if(second) await second;
 const result = {kind,layout,before,server:state.A.separationStatus,cache:client.cache[0].separationStatus,lastRender:renders.at(-1),button:ui.separationButtonHtml(client.cache[0],layout==="grid"),trace:[...trace]};
 if (kind === "cancel-active" && result.cache === "none") {
   const traceStart = trace.length;
   await ui.startSeparation(client.cache[0], row);
   result.retry = { cache: client.cache[0].separationStatus, traces: trace.slice(traceStart) };
 }
 return result;
}

for (const layout of ['grid', 'list']) {
  test(`a cancelled active job's late successful start reply cannot restore it in the ${layout}`, async () => {
    const result = await scenario('cancel-active', layout);
    const progress = result.trace.find(event => event[0] === 'separation:progress' && event[1] === 'cancelled');
    const started = result.trace.find(event => event[0] === 'http' && event[1] === '/library/:id/separate');
    assert.equal(result.before.working, true);
    assert.ok(progress[2]);
    assert.equal(started[2], 200);
    assert.equal(started[3], progress[2]);
    assert.ok(result.trace.indexOf(progress) < result.trace.indexOf(started));
    assert.equal(result.server, 'none');
    assert.equal(result.cache, 'none');
    assert.doesNotMatch(result.button, /disabled|lib-separate-cancel/);
    assert.match(result.button, layout === 'grid' ? /library.grid.makeBacking/ : /aiJob.action/);
    assert.equal(result.trace.some(event => event[0] === 'worker-replaced-with-inert-spy'), false);
    const retry = result.retry.traces.find(event => event[0] === 'http' && event[1] === '/library/:id/separate');
    assert.equal(retry[2], 200);
    assert.ok(retry[3]);
    assert.notEqual(retry[3], progress[2]);
    assert.equal(result.retry.cache, 'processing');
  });

  test(`genuine, queued, and different-ID starts remain active in the ${layout}`, async () => {
    for (const kind of ['normal', 'queued', 'hold', 'different-job']) {
      const result = await scenario(kind, layout);
      const started = result.trace.find(event => event[0] === 'http' && event[1] === '/library/:id/separate');
      assert.equal(started[2], 200, kind);
      if (kind === 'queued') {
        assert.equal(started[3], null);
        if (layout === 'grid') assert.equal(result.lastRender[1], 'queued');
      } else assert.ok(started[3]);
      assert.equal(result.server, 'processing', kind);
      assert.equal(result.cache, 'processing', kind);
      assert.match(result.button, /disabled/, kind);
    }
  });

  test(`a new same-track start from another controller remains active in the ${layout}`, async () => {
    const result = await scenario('cancel-other-controller-starts', layout);
    const responses = result.trace.filter(event => event[0] === 'http' && event[1] === '/library/:id/separate');
    const cancelled = result.trace.find(event => event[0] === 'separation:progress' && event[1] === 'cancelled');
    assert.equal(responses.length, 2);
    assert.equal(cancelled[2], responses[0][3]);
    assert.notEqual(cancelled[2], responses[1][3]);
    assert.equal(result.server, 'processing');
    assert.equal(result.cache, 'processing');
    assert.match(result.button, /disabled/);
  });
}

test('the one shared socket source reports exact cancellation identities without changing legacy notifications or replay', () => {
  const socketHandlers = [];
  const states = new Map();
  const shared = progressApi({ on: (event, callback) => socketHandlers.push([event, callback]) }, states);
  const legacy = [], identities = [], replay = [];
  assert.equal(socketHandlers.length, 1);
  assert.equal(socketHandlers[0][0], 'separation:progress');
  const deliver = socketHandlers[0][1];
  shared.subscribe(payload => legacy.push(payload));
  const unsubscribe = shared.subscribeCancelledIdentity((trackId, jobId) => {
    assert.equal(states.get(trackId), undefined);
    identities.push([trackId, jobId]);
  });
  deliver({ trackId: 7, jobId: 'original', stage: 'waiting-gpu', progress: 0.2 });
  assert.equal(legacy[0].stage, 'waiting-gpu');
  assert.equal(legacy[0].jobId, 'original');
  deliver({ trackId: 7, jobId: 'original', stage: 'cancelled' });
  for (const jobId of [null, 42, '']) deliver({ trackId: 8, jobId, stage: 'cancelled' });
  deliver({ jobId: 'missing-track', stage: 'cancelled' });
  shared.ingest({ trackId: 9, jobId: 'not-a-socket-event', stage: 'cancelled' });
  unsubscribe();
  deliver({ trackId: 10, jobId: 'after-unsubscribe', stage: 'cancelled' });
  shared.subscribe(payload => replay.push(payload));
  assert.deepEqual(legacy.slice(1), [7, 8, 8, 8, 9, 10].map(trackId => ({
    trackId: String(trackId), stage: 'cancelled', percent: 0,
  })));
  assert.deepEqual(identities, [['7', 'original']]);
  assert.deepEqual(replay, []);
});
