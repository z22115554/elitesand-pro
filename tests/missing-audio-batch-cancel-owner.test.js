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
