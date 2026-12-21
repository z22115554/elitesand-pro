'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const runtime = fs.mkdtempSync(path.join(os.tmpdir(),'vault-test-'));
for (const k of ['DATA','DOWNLOADS','LOGS']) process.env['ELITESAND_'+k+'_DIR'] = path.join(runtime,k.toLowerCase());
test.after(()=>fs.rmSync(runtime,{recursive:true,force:true}));
const { createPracticeCards } = require('../server/services/practice-cards');
const { createBackupBuffer } = require('../server/services/backup-archive');
const { crypt } = require('../public/js/practice/card-vault');
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO6jyFcAAAAASUVORK5CYII=', 'base64');
function setup(t, json = false) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(),'card-vault-'));
  const dir = path.join(dataDir,'practice-cards');
  const make = () => createPracticeCards({ dir, ...(json ? { sqlite:null } : {}), random:()=>0 });
  let store = make();
  t.after(()=> { store.close(); fs.rmSync(dataDir,{recursive:true,force:true}); });
  return { dataDir, store, reopen() { store.close(); store = make(); return store; } };
}
function prepare(s) {
  const stamp = Buffer.from(png);
  stamp.writeUInt32BE(600,16); stamp.writeUInt32BE(180,20);
  const a = s.saveProfile({ ...s.putAsset(png,'image/png'),name:'常服' });
  const b = s.saveProfile({ ...s.putAsset(Buffer.concat([png,png]),'image/png'),name:'冬裝',
    autographId:s.putAsset(stamp,'image/png').assetId, signature:'冬' });
  const entries = [a,b].map((p,i)=>({profileId:p.id,weight:1,minGrade:'N',series:'all',limit:i,hidden:!!i}));
  const settings = s.update({ enabled:true, profileId:a.id,artPool:{id:'',name:'冬夜',entries} });
  const issue = eventId => s.issue({eventId,song:'示範',result:{source:'mic',scope:{type:'full'},score:98}}).card;
  const first = s.open(issue('opened').id);
  issue('sealed');
  return { a,b,first,pool:settings.artPool };
}
test('host encrypted archive authenticates before restoring, never enters the plain migration ZIP', async t=>{
  const {dataDir,store} = setup(t);
  prepare(store);
  const bytes = store.vault.pack(true);
  const password = 'test-only-local-vault';
  const blob = await crypt(bytes,password,true);
  const file = await blob.arrayBuffer();
  assert(!Buffer.from(file).includes(png));
  assert(!Buffer.from(file).includes('冬夜'));
  await assert.rejects(crypt(file,'incorrect',false),/wrong/);
  assert.deepEqual(Buffer.from(await crypt(file,password,false)),bytes);
  new Uint8Array(file)[file.byteLength - 1] ^= 1;
  await assert.rejects(crypt(file,password,false),/wrong/);
  const plan = createBackupBuffer({dataDir});
  assert(!plan.manifest.files.some(f=>f.path.includes('practice-cards')));
});
for (const json of [true,false]) {
  const backend = json?'JSON':'SQLite';
  test(backend+' host archive retains unopened draws and every historical slot across storage types', t=>{
    const {store:s} = setup(t,json), {first,a,b} = prepare(s);
    s.update({artPool:null});
    s.removeProfile(b.id);
    const dst = setup(t,!json);
    const copy=s.vault.pack(true);
    const preview=dst.store.vault.unpack(copy);
    assert.equal(preview.added,2);
    assert.equal(preview.assets,3);
    assert.equal(dst.store.summary().owned,0);
    dst.store.vault.unpack(copy,true);
    const restored=dst.reopen();
    assert.deepEqual(restored.get(first.id),first);
    assert.equal(restored.summary().pending,1);
    assert.equal(restored.summary().settings.profileId,a.id);
    assert(restored.assetPath(b.autographId));
    assert(restored.assetPath(b.assetId));
    const duplicate=restored.vault.unpack(copy,true);
    assert.equal(duplicate.skipped,2);
    assert.equal(duplicate.added,0);
    assert.equal(duplicate.assets,0);
    assert.equal(restored.vault.inspect().history,2*png.length+png.length);
    const bad=Buffer.from(copy);
    bad[bad.length-1]^=1;
    assert.throws(()=>restored.vault.unpack(bad,true),/invalid/);
    assert.equal(restored.summary().owned,1);
  });
  test(backend+' metadata-only backup, additive restore, stale edits, cleanup retention', t=>{
    const {store:s}=setup(t,json);
    const {a,b,pool}=prepare(s);
    const dst=setup(t,!json).store;
    assert.equal(dst.vault.unpack(s.vault.pack(false),true).missing,3);
    const snapshot=dst.summary().settings.artPool;
    assert.equal(snapshot.id,pool.id);
    dst.update({artPool:{...snapshot,name:'本機活動'}});
    const result=dst.vault.unpack(s.vault.pack(true),true);
    assert.equal(result.assets,3);
    assert.equal(dst.summary().settings.artPool.name,'本機活動');
    const revised=s.update({artPool:{...pool,name:'另一視窗'}}).artPool;
    assert.throws(()=>s.update({artPool:pool}),{code:'POOL_CONFLICT'});
    assert.throws(()=>s.update({artPoolPaused:true,artPoolRevision:pool.revision}),{code:'POOL_CONFLICT'});
    assert.throws(()=>s.update({artPoolId:'',artPool:{...pool,id:'',revision:revised.revision},artPoolRevision:revised.revision}),{code:'POOL_CONFLICT'});
    s.update({artPoolPaused:true,artPoolId:revised.id,artPoolRevision:revised.revision});
    const {assetId}=s.putAsset(Buffer.concat([png,Buffer.from('extra')]),'image/png');
    assert.equal(s.vault.inspect(true).cleaned,0);
    s.update({artPool:null});
    s.removeProfile(b.id);
    for(const id of [assetId,a.assetId,b.assetId,b.autographId]) fs.utimesSync(s.assetPath(id),0,0);
    assert.equal(s.vault.inspect(true).cleaned,png.length+5);
    assert.equal(s.assetPath(assetId),null);
    assert(s.assetPath(a.assetId) && s.assetPath(b.assetId) && s.assetPath(b.autographId));
  });
}
test('host vault only accepts local encrypted-file workflows using the app PIN', async t=>{
  const express=require('express');
  const {mountVault}=require('../server/routes/practice-card-vault');
  const {store}=setup(t);
  prepare(store);
  const app=express();
  app.locals.isPlaybackActive=()=>false;
  mountVault(app,()=>store);
  const server=app.listen(0,'127.0.0.1');
  await new Promise(resolve=>server.once('listening',resolve));
  t.after(()=>server.close());
  const request=(action,body=Buffer.from('1'))=>fetch('http://127.0.0.1:'+server.address().port+'/api/practice-cards/vault/'+action,
    {method:'POST',headers:{'Content-Type':'application/octet-stream'},body});
  const packed=await request('pack');
  assert.equal(packed.status,200);
  const restored=await request('preview',Buffer.from(await packed.arrayBuffer()));
  assert.equal((await restored.json()).skipped,2);
  app.locals.isPlaybackActive=()=>true;
  assert.equal((await request('clean')).status,409);
  assert.equal((await request('status')).status,200);
});
