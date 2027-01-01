const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../public/js/app-youtube-import.js'), 'utf8');
function harness() {
  const job = { status: 'active', requestId: 'yt-request-1' };
  let resolve, reject;
  const response = new Promise((a, b) => { resolve = a; reject = b; });
  const context = {
    activeImportJob: job,
    PinAuth: { fetchWithPin: () => response },
    updateJob: (target, fields) => Object.assign(target, fields),
  };
  const start = source.indexOf('  async function cancelImportJob(job)');
  const end = source.indexOf('\n  workCenterList?.addEventListener', start);
  vm.runInNewContext(source.slice(start, end), context);
  return { job, context, resolve, reject, cancel: () => context.cancelImportJob(job) };
}

test('late server rejection cannot turn a completed import back into an active job', async () => {
  const h = harness();
  const cancellation = h.cancel();
  assert.equal(h.job.status, 'cancelling');
  h.job.status = 'completed';
  h.context.activeImportJob = null;
  h.resolve({ ok: false, json: async () => ({ message: 'No active request' }) });
  await cancellation;
  assert.equal(h.job.status, 'completed');
});

test('a late network error cannot turn a cancelled import back into an active job', async () => {
  const h = harness();
  const cancellation = h.cancel();
  h.job.status = 'cancelled';
  h.reject(new Error('offline'));
  await cancellation;
  assert.equal(h.job.status, 'cancelled');
});

test('a rejection is still shown if the same job is waiting for cancellation', async () => {
  const h = harness();
  const cancellation = h.cancel();
  h.resolve({ ok: false, json: async () => ({ message: 'Cannot stop yet' }) });
  await cancellation;
  assert.equal(h.job.status, 'active');
  assert.equal(h.job.message, 'Cannot stop yet');
});

function playlistHarness(outcomes, locale = 'en') {
  const progress = {};
  const toasts = [], queued = [];
  const i18n = require('../public/js/i18n');
  i18n.setLocale(locale, { persist: false, updateQuery: false });
  const cut = (start, end) => {
    const a = source.indexOf(start), b = source.indexOf(end, a + start.length);
    assert.ok(a >= 0 && b > a);
    return source.slice(a, b);
  };
  const context = {
    dom: { ytUrl: { value: 'fixture', addEventListener() {} }, ytFetchBtn: {}, ytProgress: progress },
    PinAuth: { fetchWithPin: async () => ({
      ok: true, json: async () => ({ success: true, needsConfirm: false, total: outcomes.length, entries: outcomes.map((_, i) => ({ url: 'fixture-' + i })) }),
    }) },
    document: { createElement: () => ({}) },
    window: {}, formatNumber: String, t: (...a) => i18n.t(...a), console: { warn() {} },
    AppShared: { showToast: (...args) => toasts.push(args) },
    queueYouTubeImport(url, options) {
      assert.equal(options.isBatch, true);
      const outcome = outcomes[queued.length];
      queued.push(url);
      return outcome === true ? Promise.resolve({}) : Promise.reject(Object.assign(new Error('internal fixture'), { code: outcome }));
    },
    setTimeout: () => 1, clearTimeout() {},
  };
  progress.appendChild = () => {};
  const f = vm.runInNewContext([
    'let _ytProgressClearTimer = null;',
    cut(source.includes('  let playlistScanPending =') ? '  let playlistScanPending =' : '  function postPlaylist(', '  // ═'),
    cut('  let ytProgressState', '  // 供 window.VKState'),
    '({ fetchYouTubePlaylist, renderYtProgress })',
  ].join('\n'), context);
  return { start: () => f.fetchYouTubePlaylist('fixture'), render: f.renderYtProgress, progress, toasts, queued,
    locale: value => i18n.setLocale(value, { persist: false, updateQuery: false }) };
}

test('playlist import reports imported, skipped, cancelled and failed independently', async () => {
  const h = playlistHarness([true, 'IMPORT_SKIPPED', 'IMPORT_CANCELLED', 'BROKEN', undefined]);
  await h.start();
  assert.equal(h.queued.length, 5);
  assert.equal(h.toasts.length, 1);
  const [message, tone] = h.toasts[0];
  assert.match(message, /1 tracks, 1 skipped, 1 cancelled, 2 failed/);
  assert.doesNotMatch(message, /internal fixture|BROKEN/);
  assert.equal(tone, 'warning');
  assert.match(h.progress.textContent, /1 tracks, 1 skipped, 1 cancelled, 2 failed/);
});

test('all-cancelled playlist is not a successful or failed download', async () => {
  const h = playlistHarness(['IMPORT_CANCELLED', 'IMPORT_CANCELLED']);
  await h.start();
  assert.equal(h.toasts[0][1], 'info');
  assert.match(h.progress.textContent, /0 tracks, 2 cancelled/);
  assert.doesNotMatch(h.progress.textContent, /failed|✓/);
});

test('changing language redraws the separate cancellation count without rerunning imports', async () => {
  const h = playlistHarness([true, 'IMPORT_CANCELLED']);
  await h.start();
  const messages = new Set();
  for (const [locale, suffix] of [['en', '1 cancelled'], ['zh-TW', '取消 1 首'], ['ja', '1 曲をキャンセル'], ['ko', '1곡 취소'], ['zh-CN', '取消 1 首'], ['es', 'canceladas: 1']]) {
    h.locale(locale);
    h.render();
    messages.add(h.progress.textContent);
    assert.ok(h.progress.textContent.includes(suffix), h.progress.textContent);
    assert.doesNotMatch(h.progress.textContent, /\{\w+\}/);
  }
  assert.equal(messages.size, 6);
  assert.equal(h.queued.length, 2);
});

// Check the real import queue, Twitch panel callback, and server placement handlers as one transaction.
{
const pathLib = require('node:path');
const schema = require('../server/utils/track-schema');
const { createHash } = require('node:crypto');
function cut(path, start, end) {
 const text = fs.readFileSync(pathLib.resolve(__dirname, '..', path), 'utf8'), i = text.indexOf(start), j = text.indexOf(end, i+start.length);
 assert.ok(i >= 0 && j > i, start);
 return text.slice(i,j);
}
function twitchTailFixture({initial=[], max=schema.MAX_PLAYLIST_SIZE, drop=0, hasCursor=true, role='controller', trackIds=[]}={}) {
 const playState={playlist:initial.slice(),currentTrack:hasCursor ? initial[0]:undefined};
 const state={playlist:initial.slice(),currentTrackIndex:hasCursor?0:-1};
 const pending=new Map(), handlers=new Map(), sent=[], notices=[], play=[], acks=[];
 const ctx={playState,trackOffsets:new Map(), getPublicPlaylist:()=>playState.playlist, emitSetlist(){},broadcastState(){},persistState(){}};
 const server={...schema,MAX_PLAYLIST_SIZE:max,createHash,emitToAccessRooms(){
   state.playlist=playState.playlist.slice();
 },applyCommunityOffsetSuggestion:()=>Promise.resolve(),log:{warn(){}}};
 const file1='./server/routes/handlers/playlist.js';
 vm.runInNewContext(cut(file1,'function nextInsertionCursor(', 'function syncNamesToLibrary(')
  + cut(file1,'function registerPlaylistHandlers(', "  socket.on('playlist:remove',") + '\n}',
  server);
 server.registerPlaylistHandlers({}, {clientType:role,on:(event,handle)=>handlers.set(event,handle)}, ctx, {});
 let d=0;
 const client={
  AppShared:{state,renderPlaylist(){},showToast(...a){notices.push(a);},playTrack(...a){play.push(a);}},
  state,pending,busy:new Map(),renderRequests(){},window:{}, activeRequestIds:new Set(),ytImportQueue:[],ytImportJobs:[],
  ytImportActive:false,ytImportDoneCount:0,activeImportJob:null,
  PinAuth:{fetchWithPin:async()=>({ok:true,json:async()=>({success:true,track:{id:trackIds[d++] || 'clip',title:'Fixture track'}})})},
  SocketClient:{
   send(event,payload){sent.push([event,payload]);handlers.get(event)(payload);},
   sendWithCallback(event,payload,cb){
    sent.push([event,payload]);
    if (event==='twitch:song-request:result') return cb({ok:true});
    handlers.get(event)(payload,result=>{acks.push(result);cb(--drop>=0?null:result);});
   },
  },
  renderWorkCenter(){},setYtProgressQueue(){},setYtProgressQueueResult(){},setYtProgress(){},
  updateJob:(j,v)=>Object.assign(j,v),inspectWithAuthFallback:async()=>null,throwIfImportCancelled(){},
  confirmRiskAssessment:async()=>true,youtubeRequestBody:()=>({}),t:k=>k,tr:s=>s,notifyFfmpegInvalidated(){},
 };
 vm.runInNewContext(cut('./public/js/app-youtube-import.js','  function queueYouTubeImport(', '  // 播放模式的下載'),client);
 client.AppShared.queueYouTubeImport=client.queueYouTubeImport;
 vm.runInNewContext(cut('./public/js/app-twitch.js','  async function confirmRequest(', '\n  function rejectRequest'),client);
 return {playState,state,ctx,client,sent,notices,acks,play,
  request(id='req-1'){pending.set(id,{url:'test-song',requestId:id,requester:'Fixture'});},
  settle(id='req-1',mode='end'){return client.confirmRequest(id,mode);},
  reports(){return sent.filter(([e])=>e==='twitch:song-request:result').map(([,p])=>p);},
  tail(){return playState.playlist.map(x=>x.id);},
 };
}
const track=(id, entryId=id)=>({id,title:id,entryId});
test('tail approval with a full authoritative playlist does not settle or fake a client row',async()=>{
 const h=twitchTailFixture({initial:Array.from({length:schema.MAX_PLAYLIST_SIZE},(_,i)=>track('track-'+i))});
 h.request();await h.settle();
 assert.equal(h.playState.playlist.length,schema.MAX_PLAYLIST_SIZE);
 assert.equal(h.state.playlist.length,schema.MAX_PLAYLIST_SIZE);
 const [f]=h.reports();
 assert.equal(f?.success,false);assert.equal(f.retryable,true);
 assert.ok(h.client.pending.has('req-1'));
 assert.ok(h.notices.some(a=>a[0]==='import.error.playlistUpdateFailed'));
});
test('lost tail ACK and retry via next returns original row, even after playlist filled',async()=>{
 const h=twitchTailFixture({initial:[track('clip','prior')],max:2,drop:1});
 h.request();await h.settle();
 assert.equal(h.reports()[0].success,false);assert.equal(h.tail().length,2);
 h.state.playlist.reverse();
 await h.settle('req-1','next');
 assert.equal(h.tail().length,2);
 assert.equal(h.reports()[1].success,true);
 assert.equal(h.reports()[1].position,'歌單尾端');
 assert.equal(h.reports()[1].queue,1);
});
test('same song with independent requests still queues separate rows; queue index is the canonical new row',async()=>{
 const h=twitchTailFixture({initial:[track('clip','prior')]});
 h.request('r:1');await h.settle('r:1','next');
 h.request('r:2');await h.settle('r:2','end');
 assert.equal(h.tail().length,3);
 assert.equal(new Set(h.playState.playlist.map(x=>x.entryId)).size,3);
 assert.deepEqual(h.reports().map(r=>r.queue),[2,3]);
});
test('a request key cannot acknowledge a different song on retry',async()=>{
 const h=twitchTailFixture({drop:1,trackIds:['one','two']});
 h.request();await h.settle();await h.settle('req-1','next');
 assert.deepEqual(h.tail(),['one']);
 assert.deepEqual(h.reports().map(r=>r.success),[false,false]);
 assert.ok(h.client.pending.has('req-1'));
});
test('ordinary add and insert-next keep the original wire shape, repeated songs allowed',async()=>{
 const h=twitchTailFixture({initial:[track('clip','prior')]});
 await h.client.AppShared.queueYouTubeImport('ordinary');
 await h.client.AppShared.queueYouTubeImport('ordinary',{placement:'next'});
 assert.ok(Array.isArray(h.sent[0][1]));
 assert.equal(h.sent[1][1].id,'clip');
 assert.equal(h.tail().length,3);
});
test('idle next correctly falls back to tail, and ACK replay does not load again',async()=>{
 const h=twitchTailFixture({hasCursor:false,drop:1});
 h.request();await h.settle('req-1','next');
 await h.settle('req-1','end');
 assert.equal(h.reports()[1].position,'歌單尾端');
 assert.equal(h.tail().length,1);assert.equal(h.play.length,0);
});
test('non-controller cannot opt in to stable Twitch placement',async()=>{
 const h=twitchTailFixture({role:'mobile'});
 h.request();await h.settle();
 assert.deepEqual(h.tail(),[]);assert.equal(h.reports()[0].success,false);
});

}

test('Twitch requests cannot be retried outside their request panel; ordinary imports still can', () => {
  const start = source.indexOf("  workCenterList?.addEventListener('click'");
  const end = source.indexOf("  workCenterClear?.addEventListener", start);
  let click;
  const fireRetry = () => click({ target: { closest: () => button } });
  const attempts = [];
  const job = { id: 'test-job', url: 'https://www.youtube.com/watch?v=12345678901', status: 'failed' };
  const el = () => ({ dataset: {}, style: { setProperty() {} }, children: [], append(...nodes) { this.children.push(...nodes); }, appendChild(node) { this.append(node); } });
  const workCenterList = el();
  workCenterList.addEventListener = (_, callback) => { click = callback; };
  const i18n = require('../public/js/i18n');
  const button = { dataset: { workAction: 'retry' }, closest: () => ({ dataset: { jobId: job.id } }) };
  const context = {
    workCenterList, workCenter: {}, ytImportJobs: [job], ytImportQueue: [], activeImportJob: null,
    document: { createElement: el }, queueYouTubeImport: (...args) => { attempts.push(args); return Promise.resolve(); },
    t: (...args) => i18n.t(...args), formatImportVars: v => v, displayJobLabel: () => 'Fixture title', localizedStage: s => s,
  };
  const renderStart = source.indexOf('  function displayJobState(');
  const renderEnd = source.indexOf('  function updateJob(', renderStart);
  assert.ok(start >= 0 && end > start && renderStart >= 0 && renderEnd > renderStart);
  vm.runInNewContext(source.slice(start, end) + source.slice(renderStart, renderEnd), context);
  context.renderWorkCenter();
  assert.equal(workCenterList.children[0].children[2].children[0].dataset.workAction, 'retry');
  fireRetry();
  assert.equal(attempts.length, 1);
  job.twitchRequestId = 'request-fixture';
  job.errorMessage = 'fixture failure';
  for (const status of ['failed', 'cancelled']) {
    job.status = status;
    for (const locale of ['zh-TW', 'en', 'ja', 'ko', 'zh-CN', 'es']) {
      i18n.setLocale(locale, { persist: false, updateQuery: false });
      workCenterList.children.length = 0;
      context.renderWorkCenter();
      const [, state, actions] = workCenterList.children[0].children;
      assert.equal(actions.children.length, 0);
      assert.match(state.textContent, /Twitch/);
      assert.match(state.textContent, /fixture failure/);
      assert.doesNotMatch(state.textContent, /twitch\.request\.retryFromPanel/);
      assert.equal(state.title, state.textContent);
      fireRetry(); // Even a stale action cannot requeue this request on its own.
    }
  }
  assert.equal(attempts.length, 1);
});

test('Twitch retry replaces its old work card, not another request for the same song', () => {
  const start = source.indexOf('  function queueYouTubeImport(');
  const end = source.indexOf('  function updateYtQueueProgress(', start);
  assert.ok(start >= 0 && end > start);
  const url = 'https://www.youtube.com/watch?v=12345678901';
  const earlier = { url, twitchRequestId: 'one', status: 'cancelled' };
  const other = { url, twitchRequestId: 'two', status: 'failed' };
  const ordinary = { url, status: 'failed' };
  const ctx = {
    ytImportJobs: [other, earlier, ordinary], ytImportQueue: [], ytImportActive: true,
    updateYtQueueProgress() {}, renderWorkCenter() {},
  };
  vm.runInNewContext(source.slice(start, end), ctx);
  ctx.queueYouTubeImport(url, { twitchRequestId: 'one', placement: 'next' });
  assert.equal(ctx.ytImportJobs.length, 3);
  const [current, sameSong, manualImport] = ctx.ytImportJobs;
  assert.equal(current.twitchRequestId, 'one');
  assert.equal(current.placement, 'next');
  assert.equal(ctx.ytImportQueue[0], current);
  assert.equal(sameSong, other);
  assert.equal(manualImport, ordinary);
});

test('Work Center replaces just the manually retried row after queuing its replacement', () => {
  const cut = (first, last) => {
    const from = source.indexOf(first), to = source.indexOf(last, from + first.length);
    assert.ok(from >= 0 && to > from);
    return source.slice(from, to);
  };
  const setup = cut("  workCenterList?.addEventListener('click'", "  workCenterClear?.addEventListener")
    + cut('  function queueYouTubeImport(', '  function updateYtQueueProgress(');
  const url = 'https://www.youtube.com/watch?v=12345678901';
  for (const status of ['failed', 'cancelled']) {
    const retried = { id: 'old', url, status, placement: 'next', autoSeparate: true, autoSync: true, practice: true };
    const otherFailure = { id: 'other', url, status: 'failed', skipPlaylistInsert: true };
    let click;
    const context = {
      workCenterList: { addEventListener(_, callback) { click = callback; } },
      ytImportJobs: [retried, otherFailure], ytImportQueue: [], ytImportActive: true,
      renderWorkCenter() {}, updateYtQueueProgress() {},
    };
    vm.runInNewContext(setup, context);
    const retry = id => click({ target: { closest: () => ({
      dataset: { workAction: 'retry' }, closest: () => ({ dataset: { jobId: id } }),
    }) } });
    retry(retried.id);
    retry(retried.id); // A stale delegated event cannot queue a second replacement.
    assert.equal(context.ytImportQueue.length, 1);
    const [newJob, remainingFailure] = context.ytImportJobs;
    assert.equal(newJob, context.ytImportQueue[0]);
    assert.equal(newJob.placement, 'next');
    assert.deepEqual([newJob.autoSeparate, newJob.autoSync, newJob.practice], [true, true, true]);
    assert.equal(newJob.status, 'queued');
    assert.equal(remainingFailure, otherFailure);
    assert.equal(context.ytImportJobs.length, 2);
    assert.equal(context.ytImportQueue.shift(), newJob);
    newJob.status = 'failed';
    retry(newJob.id);
    assert.equal(context.ytImportQueue.length, 1); // A later failure is still actionable.
    assert.equal(context.ytImportJobs.length, 2);
    assert.equal(context.ytImportJobs[1], otherFailure);
    context.queueYouTubeImport(url);
    assert.equal(context.ytImportQueue.length, 2); // A deliberate new import remains possible.
  }
});

function separationReconnectHarness({ initiallyConnected = true, deferStart = false, jobId = 'job-accepted', readiness = null } = {}) {
  const socketCallbacks = new Map();
  const progressListeners = new Set();
  let resolveStart;
  const initial = deferStart ? new Promise(resolve => { resolveStart = resolve; }) : Promise.resolve();
  const lookups = [], writes = [];
  let settled = null;
  const job = { status: 'active', requestId: 'finished-download' };
  const context = vm.createContext({
    activeImportJob: job,
    io: () => ({
      id: 'fixture',
      on: (name, fn) => socketCallbacks.set(name, fn),
      emit: () => {},
      onAny: () => {},
    }),
    console: { log() {}, warn() {}, error() {} },
    window: { AiSeparation: {
      ensureReady: async () => readiness === null ? true : readiness,
      subscribe: fn => { progressListeners.add(fn); return () => progressListeners.delete(fn); },
      label: () => 'progress',
    } },
    PinAuth: { get: () => '', fetchWithPin: async (target, options) => {
      writes.push([target, options.method]);
      if (target === '/api/youtube/cancel') return { ok: false, json: async () => ({ message: 'Download already finished' }) };
      await initial;
      return { ok: true, json: async () => ({ ok: true, jobId }) };
    } },
    fetch: (target, options) => {
      assert.equal(target, '/api/ai-separation/bundle-status');
      assert.equal(options.cache, 'no-store');
      return new Promise((resolve, reject) => lookups.push({ resolve, reject }));
    },
    AbortSignal, setTimeout: () => 1, clearTimeout: () => {},
    updateJob: (job, patch) => Object.assign(job, patch), t: key => key,
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../public/js/socket-client.js'), 'utf8')
    + '\nSocketClient.init("controller");', context);
  if (initiallyConnected) socketCallbacks.get('connect')();
  const start = source.indexOf('  async function separateImportedTrack(job, track)');
  const end = source.indexOf('  function queueYouTubeImport', start);
  vm.runInContext(source.slice(start, end), context);
  const cancelStart = source.indexOf('  async function cancelImportJob(job)');
  const cancelEnd = source.indexOf('\n  workCenterList?.addEventListener', cancelStart);
  vm.runInContext(source.slice(cancelStart, cancelEnd), context);
  const completion = context.separateImportedTrack(job, { id: 'song-1' }).then(
    () => { settled = 'done'; },
    error => { settled = error.code || error.message; },
  );
  return {
    lookups, writes, progressListeners, completion,
    cancelPreparation: () => context.cancelImportJob(job),
    get settled() { return settled; },
    turn: () => new Promise(setImmediate),
    disconnect: () => socketCallbacks.get('disconnect')('test'),
    connect: () => socketCallbacks.get('connect')(),
    event: (stage, id = jobId) => progressListeners.forEach(fn => fn({ stage, jobId: id, trackId: 'song-1' })),
    snapshot: (at, jobs) => lookups[at].resolve({ ok: true, json: async () => ({ jobs }) }),
    accept: () => resolveStart(),
  };
}

test('lost completion releases the import only after reconnect, without restarting or cancelling separation', async () => {
  const h = separationReconnectHarness();
  await h.turn();
  h.disconnect(); await h.turn();
  assert.equal(h.lookups.length, 0);
  assert.equal(h.settled, null);
  h.connect(); await h.turn();
  assert.equal(h.lookups.length, 1);
  h.snapshot(0, []); await h.turn();
  assert.equal(h.settled, 'SEPARATION_RECONNECT_UNCONFIRMED');
  assert.equal(h.progressListeners.size, 0);
  assert.deepEqual(h.writes, [['/api/library/song-1/separate', 'POST']]);
  h.disconnect(); h.connect(); await h.turn();
  assert.equal(h.lookups.length, 1, 'connection listener was removed');
});

test('active identity after reconnect keeps waiting for the live result, including queued acceptance', async () => {
  for (const jobId of ['job-accepted', null]) {
    const h = separationReconnectHarness({ jobId });
    await h.turn();
    h.disconnect(); h.connect(); await h.turn();
    assert.equal(h.lookups.length, 1);
    h.snapshot(0, [{ trackId: 'song-1', jobId: 'job-accepted', stage: 'queued' }]); await h.turn();
    assert.equal(h.settled, null);
    if (jobId) {
      h.event('done', 'different-job'); await h.turn();
      assert.equal(h.settled, null);
    }
    h.event('done', 'job-accepted'); await h.completion;
    assert.equal(h.settled, 'done');
  }
});

test('a second disconnect invalidates the first recovery response', async () => {
  const h = separationReconnectHarness();
  await h.turn();
  h.disconnect(); h.connect(); await h.turn();
  assert.equal(h.lookups.length, 1);
  h.disconnect(); h.snapshot(0, []); await h.turn();
  assert.equal(h.settled, null);
  h.connect(); await h.turn();
  assert.equal(h.lookups.length, 2);
  h.snapshot(1, [{ trackId: 'song-1', jobId: 'old-job', stage: 'preparing' }]); await h.completion;
  assert.equal(h.settled, 'SEPARATION_RECONNECT_UNCONFIRMED');
});

test('reconnect during start waits for accepted identity before reading status', async () => {
  const h = separationReconnectHarness({ initiallyConnected: false, deferStart: true });
  await h.turn();
  h.connect(); await h.turn();
  assert.equal(h.lookups.length, 0);
  h.accept(); await h.turn();
  assert.equal(h.lookups.length, 1);
  h.lookups[0].reject(new Error('offline lookup')); await h.completion;
  assert.equal(h.settled, 'SEPARATION_RECONNECT_UNCONFIRMED');
  assert.equal(h.writes.length, 1);
});

test('live terminal result wins over an empty recovery snapshot that arrives later', async () => {
  const h = separationReconnectHarness();
  await h.turn();
  h.disconnect(); h.connect(); await h.turn();
  assert.equal(h.lookups.length, 1);
  h.event('done'); await h.completion;
  h.snapshot(0, []); await h.turn();
  assert.equal(h.settled, 'done');
  assert.equal(h.progressListeners.size, 0);
});

test('unconfirmed separation keeps the song in the playlist and advances the next import on reconnect', async () => {
  const part = (a,b) => source.slice(source.indexOf(a), source.indexOf(b, source.indexOf(a)));
  const calls=[], trackList=[], listeners=new Map(), notes=[], placements=[], jobA={}, jobB={};
  let online=true, syncCalls=0, practiceCalls=0, probeCount=0;
  const tick=()=>new Promise(setImmediate);
  const context=vm.createContext({
    state:{playlist:trackList,currentTrackIndex:0},activeImportJob:null,ytImportJobs:[],ytImportQueue:[],
    ytImportActive:false,ytImportDoneCount:0,activeRequestIds:new Set(),
    window:{AiSeparation:{ensureReady:async()=>true,subscribe(){return ()=>{};},label:()=>''},
      AutoSync:{syncTrack(){syncCalls++;}},PracticePrep:{prepare(){practiceCalls++;}}},
    AppShared:{showToast:text=>notes.push(text),renderPlaylist(){}},
    SocketClient:{on:(e,f)=>listeners.set(e,f),off:e=>listeners.delete(e),connected:()=>online,
      sendWithCallback(name,payload,reply){
        assert.equal(name,'playlist:add');
        placements.push([name,payload]);
        const added=payload.map(track=>({...track,entryId:'entry-'+track.id}));
        trackList.push(...added);
        reply({ok:true,tracks:added,added:added.length});
      }},
    fetch:async()=>{assert.equal(online,true);probeCount++;return {ok:true,json:async()=>({jobs:[]})};},
    AbortSignal,setTimeout:()=>1,clearTimeout(){},t:k=>k,tr:x=>x,
    renderWorkCenter(){},setYtProgressQueue(){},setYtProgressQueueResult(){},setYtProgress(){},
    updateJob(job,p){Object.assign(job,p);job.onUpdate?.(job)},inspectWithAuthFallback:async()=>({warning:false}),
    throwIfImportCancelled(){},confirmRiskAssessment:async()=>true,notifyFfmpegInvalidated(){},
    PinAuth:{fetchWithPin:async (route,{body}={})=>{
      calls.push(route);
      if(route.endsWith('/separate'))return {ok:true,json:async()=>({ok:true,jobId:'job-a'})};
      const id=JSON.parse(body).url.endsWith('A')?'track-a':'track-b';
      return {ok:true,json:async()=>({success:true,track:{id,title:id,filename:id+'.wav'}})};
    }},
  });
  vm.runInContext([part('  function youtubeRequestBody(', '  async function inspectWithAuthFallback('),
    part('  function separationStartError(', '  function fetchYouTube(')].join('\n'),context);
  const first=context.queueYouTubeImport('fixture-A',{autoSeparate:true,autoSync:true,practice:true,onUpdate:j=>Object.assign(jobA,j)});
  const second=context.queueYouTubeImport('fixture-B',{onUpdate:j=>Object.assign(jobB,j)});
  await tick();
  assert.deepEqual(trackList.map(x=>x.id),['track-a']);
  assert.equal(jobA.status,'separating');assert.equal(jobB.status,undefined);
  online=false;listeners.get('connection-change')(false);await tick();
  assert.equal(probeCount,0);assert.equal(calls.filter(x=>x==='/api/youtube').length,1);
  online=true;listeners.get('connection-change')(true);await tick();
  assert.equal((await first).id,'track-a');assert.equal((await second).id,'track-b');
  assert.equal(jobA.status,'completed');assert.equal(jobA.postActionKey,'import.separation.reconnectUnconfirmed');
  assert.deepEqual(trackList.map(x=>x.id),['track-a','track-b']);assert.equal(probeCount,1);
  assert.deepEqual(calls,['/api/youtube','/api/library/track-a/separate','/api/youtube']);
  assert.deepEqual(notes,['import.separation.reconnectUnconfirmed']);
  assert.equal(syncCalls,0);assert.equal(practiceCalls,0);
  assert.equal(placements.length,2);assert.equal(listeners.size,0);
});


test('the import work center keeps the actual running job visible without expanding the latest-row limit', () => {
  const makeNode = () => ({
    dataset: {}, children: [], style: { setProperty() {} },
    set textContent(text) { this.text = text; this.children.length = 0; },
    append(...nodes) { this.children.push(...nodes); },
    appendChild(node) { this.children.push(node); },
  });
  const newestFirst = Array.from({ length: 25 }, (_, i) => ({ id: String(24 - i), status: 'queued' }));
  const active = newestFirst.at(-1);
  const view = makeNode();
  const context = {
    workCenter: {}, workCenterList: view, ytImportJobs: newestFirst,
    ytImportQueue: newestFirst.slice().reverse(), activeImportJob: active,
    displayJobLabel: job => job.id, displayJobState: job => job.status,
    document: { createElement: makeNode }, t: key => key,
  };
  const start = source.indexOf('  function renderWorkCenter()');
  const end = source.indexOf('\n  function updateJob(', start);
  assert.ok(start >= 0 && end > start);
  vm.runInNewContext(source.slice(start, end), context);
  const readIds = () => view.children.map(row => row.dataset.jobId);
  const newestIds = newestFirst.slice(0, 20).map(job => job.id);
  const action = row => row.children[2].children[0]?.dataset.workAction;
  for (const [status, expectedAction] of [['active', 'cancel'], ['cancelling', 'cancel'], ['separating', 'cancel-separation'], ['placing', undefined]]) {
    active.status = status;
    active.separationTrackId = 'track';
    context.renderWorkCenter();
    assert.deepEqual(readIds(), ['0', ...newestIds.slice(0, 19)]);
    assert.equal(action(view.children[0]), expectedAction);
    assert.equal(view.children[0].children[2].children[0]?.disabled ?? false, status === 'cancelling');
  }
  for (const status of ['queued', 'completed', 'failed', 'cancelled']) {
    active.status = status;
    context.renderWorkCenter();
    assert.deepEqual(readIds(), newestIds, 'not running: use normal recent order without promoting this row');
  }
  context.ytImportJobs = newestFirst.slice(-19);
  active.status = 'active';
  context.renderWorkCenter();
  assert.deepEqual(readIds(), newestFirst.slice(-19).map(job => job.id), 'do not reorder under the visible limit');
  assert.equal(context.ytImportQueue[0], active, 'selection does not mutate the queue');
});

test('cancel during post-import readiness skips separation even when the shared check later succeeds', async () => {
  let ready;
  const readiness = new Promise(resolve => { ready = resolve; });
  const h = separationReconnectHarness({ readiness });
  await h.turn();
  assert.deepEqual(h.writes, []);
  await Promise.all([h.cancelPreparation(), h.cancelPreparation()]);
  await h.turn();
  const beforeReadiness = h.settled;
  ready(true);
  await h.turn();
  h.event('done');
  await h.completion;
  assert.equal(beforeReadiness, 'SEPARATION_CANCELLED');
  assert.equal(h.settled, 'SEPARATION_CANCELLED');
  assert.deepEqual(h.writes, []);
  assert.equal(h.progressListeners.size, 0);
});

test('a stale download cancel after separation starts does not replace the existing worker cancellation', async () => {
  const h = separationReconnectHarness();
  await h.turn();
  await h.cancelPreparation();
  h.event('cancelled');
  await h.completion;
  assert.deepEqual(h.writes, [['/api/library/song-1/separate', 'POST']]);
  assert.equal(h.settled, 'SEPARATION_CANCELLED');
  assert.equal(h.progressListeners.size, 0);
});
