'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const Core=require('../public/js/missing-audio-core');
const code=fs.readFileSync(path.join(__dirname,'../public/js/missing-audio-recovery.js'),'utf8');
const a=code.indexOf('  let batch = null;'),b=code.indexOf('  window.MissingAudio = {',a);
assert.ok(a>=0&&b>a);
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const song=id=>({id,title:id,audioRecovery:'redownload'});

function fixture() {
  const jobs=new Map();
  const queue=Core.createRecoveryQueue({runJob:(item,{signal})=>new Promise((resolve,reject)=>{
    jobs.set(item.id,{signal,finish:()=>resolve({track:item})});
    signal.addEventListener('abort',()=>reject(new Error('cancelled')),{once:true});
  })});
  const controls=vm.runInNewContext(code.slice(a,b)+'\n({runBatch,cancelBatch});',{queue,Core,scheduleRender(){}});
  return {jobs,queue,...controls};
}

test('cancelling a queued batch preserves the unrelated active manual recovery',async()=>{
  const f=fixture();
  const manual=f.queue.enqueue(song('manual'),{reason:'play'});
  const batch=f.runBatch([song('batch'),song('next')]);
  await tick();
  f.cancelBatch();
  const sig=f.jobs.get('manual').signal;
  f.jobs.get('manual').finish();
  await tick();
  f.jobs.get('batch')?.finish(); // Let an unpatched queue settle before reporting its failure.
  const summary=await batch;
  assert.equal(sig.aborted,false);
  assert.equal((await manual).status,'done');
  assert.equal(summary.cancelled,2);
  assert.equal(f.jobs.has('batch'),false);
  assert.equal(f.jobs.has('next'),false);
});
test('cancelling the batch does not cancel a song shared with playback',async()=>{
  const f=fixture();
  const batch=f.runBatch([song('shared'),song('next')]);
  await tick();
  const manual=f.queue.enqueue(song('shared'),{reason:'play'});
  const sig=f.jobs.get('shared').signal;
  f.cancelBatch();
  f.jobs.get('shared').finish();
  const summary=await batch;
  assert.equal(sig.aborted,false);
  assert.equal((await manual).status,'done');
  assert.equal(summary.ok,1);
  assert.equal(summary.cancelled,1);
});
test('the batch still aborts an active item owned only by the batch',async()=>{
  const f=fixture();
  const batch=f.runBatch([song('owned'),song('next')]);
  await tick();
  const sig=f.jobs.get('owned').signal;
  f.cancelBatch();f.cancelBatch();
  const summary=await batch;
  assert.equal(sig.aborted,true);
  assert.equal(summary.cancelled,2);
  assert.equal(f.jobs.has('next'),false);
});

function toolFixture() {
  let checks = 0;
  let available = false;
  const downloads = [];
  const cleaned = (id) => ({ ...song(id), url: 'https://www.youtube.com/watch?v=AbCdEfGh123' });
  const window = { MissingAudioCore: Core };
  const el = () => ({ style: {}, setAttribute() {}, addEventListener() {}, appendChild() {} });
  const document = {
    head: el(), body: el(), createElement: el, addEventListener() {},
  };
  vm.runInNewContext(code, {
    window, document, AbortController, navigator: { onLine: true },
    setTimeout: () => 1, clearTimeout() {},
    AppShared: {
      state: { playlist: [] },
      async queueYouTubeImport(url, options) {
        assert.equal(url, 'https://www.youtube.com/watch?v=AbCdEfGh123');
        downloads.push([options.restoreTrackId, options.isBatch]);
        return { id: options.restoreTrackId, filename: 'fixture.mp3' };
      },
    },
    async fetch(url, options) {
      assert.equal(url, '/api/system-check');
      assert.equal(options.cache, 'no-store');
      checks++;
      return { ok: true, json: async () => ({ ffmpeg: { available } }) };
    },
  });
  return {
    api: window.MissingAudio,
    cleaned,
    downloads,
    install() { available = true; },
    get checks() { return checks; },
  };
}

test('新的批次補回會重查上次未就緒的 FFmpeg，剛安裝好便可重試', async () => {
  const f = toolFixture();
  const tracks = ['a', 'b', 'c'].map(f.cleaned);
  const failed = await f.api.runBatch(tracks);
  assert.equal(failed.ok, 0);
  assert.equal(failed.failed.length, 3);
  assert.ok(failed.failed.every((failure) => failure.category === 'tools-missing'));
  assert.equal(f.checks, 1);
  assert.deepEqual(f.downloads, []);

  f.install();
  const retry = await f.api.runBatch(tracks);
  assert.equal(retry.ok, 3);
  assert.equal(retry.failed.length, 0);
  assert.equal(f.checks, 2);
  assert.deepEqual(f.downloads, [['a', true], ['b', true], ['c', true]]);
});

test('未就緒仍是每批最多一次負面重查，背景預抓不強制重查', async () => {
  const f = toolFixture();
  const tracks = ['a', 'b', 'c'].map(f.cleaned);
  const prefetch = await f.api.recover(f.cleaned('prefetch-a'), { reason: 'prefetch' });
  assert.equal(prefetch.category, 'tools-missing');
  assert.equal(f.checks, 1);
  const prefetch2 = await f.api.recover(f.cleaned('prefetch-b'), { reason: 'prefetch' });
  assert.equal(prefetch2.category, 'tools-missing');
  assert.equal(f.checks, 1);

  const manual = await f.api.recover(f.cleaned('manual'), { reason: 'play' });
  assert.equal(manual.status, 'done');
  assert.equal(f.checks, 1);
  const retry = await f.api.runBatch(tracks);
  assert.equal(retry.failed.length, 3);
  assert.ok(retry.failed.every((failure) => failure.category === 'tools-missing'));
  assert.equal(f.checks, 2);
  assert.deepEqual(f.downloads, [['manual', false]]);
});
