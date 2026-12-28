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

// Exercise the actual vault controls and cancellation handlers without a browser or a real archive.
test('the initial album usage read can be dismissed; confirmed work still holds the dialog', async () => {
  const vm = require('node:vm');
  const pending = [];
  const tick = () => new Promise(resolve => setImmediate(resolve));
  const usage = {records:3, profiles:1, total:16, current:8, history:0, unused:8, recent:0};
  class El {
    constructor(tag) { this.tag = tag; this.children = []; this.dataset = {}; }
    append(...children) { for (const c of children) { c.parent = this; this.children.push(c); } }
    replaceChildren(...children) { this.children = []; this.append(...children); }
    setAttribute() {}
    find(fn) { if (fn(this)) return this; for (const child of this.children) { const hit = child.find(fn); if (hit) return hit; } }
    remove() { this.parent.children = this.parent.children.filter(x => x !== this); }
    showModal() { this.open = true; }
    close() { this.open = false; this.onclose?.(); }
    click() { for (let n = this; n; n = n.parent) if (n.disabled) return false; this.onclick(); return true; }
    escape() {
      const e = new Event('cancel', {cancelable:true});
      this.oncancel(e); if (!e.defaultPrevented) this.close();
    }
  }
  const body = new El('body');
  const byId = id => body.find(e => e.id === id);
  const document = {body, readyState:'complete', getElementById:byId, createElement:tag => new El(tag)};
  const window = {I18n:{current:() => 'en'}, addEventListener() {}};
  const source = fs.readFileSync(require.resolve('../public/js/practice/card-vault'), 'utf8');
  vm.runInNewContext(source, {window, document, TextEncoder, Uint8Array,
    PinAuth:{fetchWithPin: url => new Promise((resolve, reject) => pending.push({
      action:url.split('/').at(-1), ok:data => resolve({ok:true, json:async () => data}), reject,
    }))}});
  const open = async () => { window.PracticeCardVault.button().click(); await tick(); return byId('pc-vault'); };
  const button = (d, label) => d.find(e => e.tag === 'button' && e.textContent === label);
  const note = d => d.find(e => e.className === 'pc-vault-note');
  const first = await open();
  assert.equal(button(first,'Close').click(), true, 'Close stays usable during the initial read');
  assert.equal(first.open, false);
  const second = await open();
  second.escape();
  assert.equal(second.open, false, 'Escape dismisses that same read');
  const live = await open();
  const initial = pending.splice(0);
  assert.deepEqual(initial.map(x => x.action), ['status','status','status']);
  initial[2].ok(usage); await tick();
  const savedForm = live.find(e => e.className === 'pc-vault-form').children[0];
  initial[0].ok({...usage, records:99}); initial[1].reject(Error('local')); await tick();
  assert.equal(byId('pc-vault'), live);
  assert.equal(live.find(e => e.className === 'pc-vault-form').children[0], savedForm);
  assert.equal(note(live).textContent, '');
  assert.equal(live.find(e => e.tag === 'strong' && String(e.textContent).includes('Cards and packs 99')), undefined);
  assert.equal(first.children.length, 0); assert.equal(second.children.length, 0);
  button(live,'Clean unused assets').click();
  button(live,'Delete permanently').click(); await tick();
  assert.deepEqual(pending.map(x => x.action), ['clean']);
  assert.equal(button(live,'Close').click(), false);
  live.escape(); assert.equal(live.open, true, 'confirmed work keeps its original dismissal guard');
  pending.shift().ok({...usage, unused:0, cleaned:8}); await tick();
  assert.match(note(live).textContent, /8 B/);
  assert.equal(button(live,'Close').click(), true);
  const denied = await open();
  assert.deepEqual(pending.map(x => x.action), ['status']);
  pending.shift().reject(Error('local')); await tick();
  assert.equal(note(denied).textContent, 'Use the local desktop panel.');
  denied.escape(); assert.equal(denied.open, false);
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

test('an intact host backup or re-upload repairs damaged historical art without changing cards', t => {
  const { store: s } = setup(t);
  const { assetId } = s.putAsset(png, 'image/png');
  const p = s.saveProfile({ name: 'Old', assetId });
  s.update({ enabled: true, profileId: p.id });
  const card = s.open(s.issue({ eventId: 'original', song: 'Synthetic',
    result: { source: 'mic', scope: { type: 'full' }, score: 92 } }).card.id);
  s.removeProfile(p.id);
  const archive = s.vault.pack(true), noArt = s.vault.pack(false), file = s.assetPath(assetId);
  for (const damaged of [png.subarray(0, 12), Buffer.alloc(png.length)]) {
    fs.writeFileSync(file, damaged);
    assert.throws(() => s.vault.pack(true), { vaultError: 'missing' });
    s.vault.unpack(noArt, true);
    assert.deepEqual(fs.readFileSync(file), damaged, 'metadata alone must not change any image');
    assert.equal(s.vault.unpack(archive).assets, 1);
    assert.deepEqual(fs.readFileSync(file), damaged, 'preview never writes');
    assert.equal(s.vault.unpack(archive, true).assets, 1);
    assert.deepEqual(fs.readFileSync(file), png);
    assert.deepEqual(s.vault.pack(true), archive);
    assert.deepEqual(s.get(card.id), card);
    assert.equal(s.summary().profiles.length, 0);
    assert.equal(s.vault.unpack(archive, true).assets, 0);
    fs.writeFileSync(file, damaged);
    assert.equal(s.putAsset(png, 'image/png').assetId, assetId);
    assert.deepEqual(fs.readFileSync(file), png);
  }

  // Unknown read failures must not be interpreted as a damaged file to replace.
  const open = fs.openSync;
  const readError = t.mock.method(fs, 'openSync', function (target, flags, ...rest) {
    if (target === file && flags === 'r') throw Object.assign(new Error('synthetic read failure'), { code: 'EIO' });
    return open.call(this, target, flags, ...rest);
  });
  assert.throws(() => s.putAsset(png, 'image/png'), { code: 'EIO' });
  assert.throws(() => s.vault.unpack(archive, true), { code: 'EIO' });
  readError.mock.restore();
  assert.deepEqual(fs.readFileSync(file), png);

  // Healthy duplicates do not rewrite; failed repair leaves the original bytes
  // in place and can be retried with the same backup.
  const rename = fs.renameSync;
  const writeError = t.mock.method(fs, 'renameSync', function (src, dest) {
    if (dest === file) throw Object.assign(new Error('synthetic full disk'), { code: 'ENOSPC' });
    return rename.call(this, src, dest);
  });
  assert.equal(s.putAsset(png, 'image/png').assetId, assetId);
  const shortened = png.subarray(0, 12);
  fs.writeFileSync(file, shortened);
  assert.throws(() => s.vault.unpack(archive, true), { code: 'ENOSPC' });
  assert.deepEqual(fs.readFileSync(file), shortened);
  assert.deepEqual(s.get(card.id), card);
  writeError.mock.restore();
  assert.equal(s.vault.unpack(archive, true).assets, 1);
  assert.deepEqual(fs.readFileSync(file), png);
});

test('album merge reports the committed result even if refreshing storage fails; only rejected merges can retry', async () => {
  const vm = require('node:vm');
  const source = fs.readFileSync(require.resolve('../public/js/practice/card-vault'), 'utf8');
  const id = 'in-memory-demo', input = Uint8Array.of(11, 22, 33);
  const file = await crypt(input, id, true); // Valid synthetic fixture. No filesystem archive or network.
  class Element {
    constructor(tag) { this.tag=tag; this.children=[]; this.dataset={}; }
    append(...nodes) { this.children.push(...nodes); for (const n of nodes) n.parent=this; }
    replaceChildren(...nodes) { this.children=[]; this.append(...nodes); }
    setAttribute() {}
    showModal() { this.open=true; }
    close() { this.open=false; this.onclose?.(); }
    remove() { if (this.parent) this.parent.children=this.parent.children.filter(n=>n!==this); }
    find(fn) { if (fn(this)) return this; for (const n of this.children) { const hit=n.find(fn); if (hit) return hit; } }
    contains(node) { return !!this.find(e=>e===node); }
  }
  const words = [
    ['zh-TW','還原完成','空間用量未更新'], ['en','Restore complete','Storage usage'],
    ['ja','復元完了','使用容量'], ['ko','복원 완료','저장 공간'], ['zh-CN','恢复完成','空间用量未更新'],
  ];
  async function fixture(lang, failRefresh) {
    const page=new Element('body'), requests=[], restored=[];
    const find=fn=>page.find(fn), byId=id=>find(n=>n.id===id);
    const document={body:page, readyState:'complete', createElement:k=>new Element(k),getElementById:byId};
    const window={I18n:{current:()=>lang},addEventListener(){}};
    const usage={records:9,profiles:1,total:33,current:33,history:0,unused:8,recent:0};
    let failRestore=false;
    async function fetchWithPin(url, {body}) {
      const op=url.split('/').at(-1); requests.push(op);
      if (op==='restore') restored.push(Array.from(new Uint8Array(body)));
      const reject=op==='restore'&&failRestore || op==='status'&&failRefresh&&requests.includes('restore');
      return {ok:!reject, json:async()=>reject?{code:op==='restore'?'playing':'failed'}:
        op==='status'?usage:{added:2,profiles:1,skipped:1}};
    }
    vm.runInNewContext(source,{window,document,crypto:globalThis.crypto,TextEncoder,Uint8Array,Blob,PinAuth:{fetchWithPin}});
    const start=()=>{window.PracticeCardVault.open();return byId('pc-vault');};
    const dialog=start(), [controls,note]=dialog.children, [,summary,actions,body]=controls.children;
    async function settled() {
      const limit=Date.now()+10000;
      while (controls.disabled) {
        assert.ok(Date.now()<limit,'album action did not settle');
        await new Promise(resolve=>setTimeout(resolve,5));
      }
    }
    // The first usage read leaves the controls usable, so wait for its buttons instead.
    for (const limit=Date.now()+10000; !actions.children.length;) {
      assert.ok(Date.now()<limit,'album usage did not load');
      await new Promise(resolve=>setTimeout(resolve,5));
    }
    actions.children[1].onclick();
    body.find(n=>n.type==='file').files=[file];
    body.find(n=>n.type==='password').value=id;
    body.find(n=>n.tag==='button').onclick();
    await settled();
    const apply=body.find(n=>n.tag==='button');
    assert.ok(apply,'previewed archive has a confirmation button');
    return {apply,body,summary,actions,settled,requests,restored,dialog,start,note,reject:on=>{failRestore=on;}};
  }
  for (const [lang,done,usage] of words) {
    const f=await fixture(lang,true);
    f.apply.onclick(); await f.settled();
    assert.ok(f.note.textContent.includes(done)&&f.note.textContent.includes('2')&&f.note.textContent.includes(usage),f.note.textContent);
    assert.equal(f.body.contains(f.apply),false);
    assert.equal(f.actions.children.length,0);
    assert.equal(f.summary.children.length,0);
    f.apply.onclick(); await f.settled();
    assert.deepEqual(f.requests,['status','preview','restore','status']);
    f.dialog.close();
    const next=f.start(); f.apply.onclick(); await Promise.resolve();
    assert.ok(next.open);
    assert.deepEqual(f.restored,[[11,22,33]]);
  }
  const f=await fixture('en',false);
  f.reject(true); f.apply.onclick(); await f.settled();
  assert.equal(f.note.textContent,'Stop playback first.');
  assert.equal(f.body.contains(f.apply),true);
  assert.deepEqual(f.requests,['status','preview','restore']);
  f.reject(false); f.apply.onclick(); await f.settled();
  assert.ok(f.note.textContent.startsWith('Restore complete'));
  assert.ok(!f.note.textContent.includes('Storage usage could not be refreshed'));
  assert.ok(f.summary.children.length&&f.actions.children.length);
  assert.equal(f.body.contains(f.apply),false);
  assert.deepEqual(f.restored,[[11,22,33],[11,22,33]]);
});

test('album import does not commit a valid upload if music started while the file was loading', async t=>{
  const express=require('express'), http=require('node:http');
  const {mountVault}=require('../server/routes/practice-card-vault');
  const source=setup(t).store, {dataDir:targetData,store:target}=setup(t);
  prepare(source);
  target.update({enabled:true});
  const existing=target.issue({eventId:'local-only',song:'Local',result:{source:'mic',scope:{type:'full'},score:95}}).card;
  const before=target.vault.pack(true);
  const filesBefore=fs.readdirSync(path.join(targetData,'practice-cards')).sort();
  const bytes=source.vault.pack(true);
  const app=express(), admitted=Promise.withResolvers(), aborted=Promise.withResolvers(), partial=Promise.withResolvers();
  let playing=false, changes=0;
  app.locals.isPlaybackActive=()=>{admitted.resolve();return playing;};
  app.locals.cardVaultChanged=()=>{changes++;};
  app.use((req,_res,next)=>{
    if(req.headers['x-test-cancel']) {req.once('data',partial.resolve);req.once('aborted',aborted.resolve);}
    next();
  });
  mountVault(app,()=>target);
  app.use((err,_req,res,next)=>{if(err.type==='request.aborted')res.end();else next(err);});
  const server=app.listen(0,'127.0.0.1'); await new Promise(r=>server.once('listening',r));
  t.after(()=>server.close());
  const url='http://127.0.0.1:'+server.address().port+'/api/practice-cards/vault/restore';
  // Change only playback state between ordinary chunks of the same valid album.
  const result=Promise.withResolvers();
  const upload=http.request(url,{method:'POST',headers:{'content-type':'application/octet-stream','content-length':bytes.length}},res=>{
    const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>result.resolve([res.statusCode,JSON.parse(Buffer.concat(chunks))]));
  });
  upload.on('error',result.reject);upload.write(bytes.subarray(0,1));
  await admitted.promise; playing=true; upload.end(bytes.subarray(1));
  const [status,body]=await result.promise;
  assert.deepEqual({status,code:body.code,records:target.state().records.length,changes},
    {status:409,code:'playing',records:1,changes:0});
  assert.deepEqual(target.vault.pack(true),before); // includes the original card, settings and portrait references
  assert.deepEqual(fs.readdirSync(path.join(targetData,'practice-cards')).sort(),filesBefore);
  playing=false;
  const cancel=http.request(url,{method:'POST',headers:{'content-type':'application/octet-stream','content-length':bytes.length,'x-test-cancel':1}});
  cancel.on('error',()=>{});cancel.write(bytes.subarray(0,1));await partial.promise;
  cancel.destroy();await aborted.promise;
  assert.equal(changes,0);assert.deepEqual(target.vault.pack(true),before);
  playing=false;
  const retry=await fetch(url,{method:'POST',headers:{'content-type':'application/octet-stream'},body:bytes});
  assert.equal(retry.status,200);assert.equal((await retry.json()).added,2);
  assert.equal(target.state().records.length,3);assert.equal(target.get(existing.id).song,'Local');assert.equal(changes,1);
});

// The Worker is the real local module backed by a temporary SQLite database.
// Only OAuth and the private baked-object transport are inert fixtures.
function bakedFrame(width,height) {
  const b=Buffer.alloc(30);
  b.write('RIFF');b.writeUInt32LE(22,4);b.write('WEBPVP8 ',8);b.writeUInt32LE(10,16);
  b.set([157,1,42],23);b.writeUInt16LE(width,26);b.writeUInt16LE(height,28);
  return b.toString('base64');
}

for (const json of [false,true]) {
  test((json?'JSON':'SQLite')+' same-campaign profile restore recovers its frozen cap before another publish', {
    skip:!process.getBuiltinModule?.('node:sqlite')
  }, async t=>{
    const fixture=setup(t,json), {DatabaseSync}=require('node:sqlite');
    const {createPublisher,editions}=require('../server/services/practice-card-drops');
    const {registerPracticeCards,mountPracticeCardRoutes}=require('../server/routes/practice-cards');
    const {createWorker}=await import('../cloudflare/cards-worker/src/index.mjs');
    const {EventEmitter}=require('node:events'),express=require('express');
    let s=fixture.store, time=Date.now();
    const sql=new DatabaseSync(':memory:'),objects=new Map(),providerCalls=[];
    t.after(()=>sql.close());
    sql.exec(fs.readFileSync(path.join(__dirname,'../cloudflare/cards-worker/schema.sql'),'utf8'));
    const endpoint='https://cards.example',worker=createWorker(()=> 'twitch:42',()=>{},()=>{});
    const env={CARD_SIGNING_KEY:'unit-test-only-'.repeat(4),
      DB:{prepare(q){const st=sql.prepare(q);return {bind(...v){return {first:()=>st.get(...v),run:()=>st.run(...v)};}}}},
      ART:{head:k=>objects.has(k),put:(k,v)=>objects.set(k,v)}};
    const publisher=createPublisher({endpoint,now:()=>time,clientId:'fixture',request:async(url,opts)=>{
      if(url.startsWith(endpoint+'/')){
        const res=await worker.fetch(new Request(url,opts),env);
        providerCalls.push(res.status);return res;
      }
      const result={device:{device_code:'fixture',user_code:'FIXTURE',expires_in:300},token:{access_token:'fixture-token'},
        validate:{user_id:'42',client_id:'fixture',login:'fixture',expires_in:600}}[url.split('/').pop()];
      assert.ok(result);return Response.json(result);
    }});
    const panel=Object.assign(new EventEmitter(),{clientType:'controller',id:'fixture'});
    registerPracticeCards({to:()=>({emit(){}})},panel,()=>s);
    const action=(act,payload={})=>{let result;panel.emit('practice-card:'+act,payload,v=>result=v);return result;};
    const rpc=(act,payload)=>{const result=action(act,payload);assert.ok(result.ok,result.error);return result.data;};
    const app=express();app.use(express.json());mountPracticeCardRoutes(app,()=>s,publisher);
    const server=await new Promise(resolve=>{const h=app.listen(0,'127.0.0.1',()=>resolve(h));});
    t.after(()=>new Promise(r=>server.close(r)));
    const local='http://127.0.0.1:'+server.address().port;
    const vault=(act,body=Buffer.from('1'))=>fetch(local+'/api/practice-cards/vault/'+act,
      {method:'POST',headers:{'Content-Type':'application/octet-stream'},body});
    const publish=c=>fetch(local+'/api/practice-cards/drop/publish',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({id:c.id,minutes:15,materials:Object.fromEntries(c.artPool.entries.flatMap(e=>editions(c).map(v=>
        [e.slot+':'+v.seriesId,{print:bakedFrame(950,1330),depth:bakedFrame(144,208)}])))})});
    await publisher.handle('bind');time+=6000;assert.equal((await publisher.handle('bind')).bound,true);
    const {assetId}=s.putAsset(png,'image/png');
    const a=rpc('save-profile',{name:'Base',assetId}),b=rpc('save-profile',{name:'Limited',assetId});
    const row=(profileId,limit)=>({profileId,weight:1,minGrade:'N',series:'all',limit,hidden:false});
    const A=row(a.id,0),B=row(b.id,2);
    const pool=rpc('update',{enabled:true,artPool:{id:'',name:'Campaign',entries:[A,B]}}).artPool;
    const issue=eventId=>{
      const id=rpc('issue',{eventId,song:'Fixture',result:{source:'mic',scope:{type:'full'},score:98}}).card.id;
      rpc('open',{id});return s.get(id);
    };
    const first=issue('old');
    assert.equal((await publish(first)).status,200);
    const slot=first.artPool.entries.find(e=>e.profileId===b.id).slot;
    assert.equal(sql.prepare('SELECT cap FROM art_stock WHERE pool=? AND slot=?').get(pool.id,slot).cap,2);
    const archive=Buffer.from(await (await vault('pack')).arrayBuffer());
    const removed=rpc('update',{artPool:{...pool,entries:[A]}}).artPool;
    assert.deepEqual(removed.removed,[B]);
    rpc('remove-profile',{id:b.id});
    assert.equal(rpc('summary').profiles.some(p=>p.id===b.id),false);
    assert.deepEqual(rpc('summary').settings.artPool.removed,[]);
    s=fixture.reopen();
    const before=rpc('summary').settings.artPool;
    const restored=await vault('restore',archive);assert.equal(restored.status,200);
    assert.equal((await restored.json()).profiles,1);
    const current=rpc('summary').settings.artPool;
    assert.equal(current.id,pool.id);
    assert.equal(current.revision,before.revision+1);
    assert.deepEqual(current.entries,[A]);
    assert.deepEqual(current.removed,[B],'populate the existing UI saved-row cap, without a portrait payload');
    assert.equal(rpc('summary').profiles.some(p=>p.id===b.id),true);
    for(let i=0;i<2;i++){
      s=fixture.reopen();
      assert.deepEqual(rpc('summary').settings.artPool,current);
      assert.deepEqual(s.get(first.id),first);
    }
    // A stale editor or a default unlimited add must never create another
    // unpublishable immutable card or contact the Worker.
    const calls=providerCalls.length;
    assert.equal(action('update',{artPool:{...before,entries:[A,row(b.id,0)]}}).ok,false);
    assert.equal(action('update',{artPool:{...current,entries:[A,row(b.id,0)]}}).ok,false);
    assert.deepEqual(rpc('summary').settings.artPool,current);
    assert.equal(providerCalls.length,calls);
    rpc('update',{artPool:{...current,entries:[A,current.removed[0]]}});
    const second=issue('next');
    assert.equal(second.artPool.entries.find(e=>e.profileId===b.id).limit,2);
    assert.equal((await publish(second)).status,200);
    const history=await publisher.handle('history',{login:'fixture'});
    assert.equal(history.published,2);assert.equal(history.history.length,2);
    // Explicitly clearing the pool and creating a fresh campaign remains legal.
    rpc('update',{artPool:null});
    const fresh=rpc('update',{artPool:{id:'',name:'Spring',entries:[A,row(b.id,3)]}}).artPool;
    assert.notEqual(fresh.id,pool.id);assert.equal(fresh.entries[1].limit,3);
    assert.deepEqual(fresh.removed,[]);
    assert.deepEqual(s.get(first.id),first);assert.deepEqual(s.get(second.id),second);
    assert.equal(sql.prepare('SELECT cap FROM art_stock WHERE pool=? AND slot=?').get(pool.id,slot).cap,2);
  });
}

// Construct a legacy *local* metadata gap left by a prior version, with one
// inconsistent frozen print in the conflicting case. Do not make or rewrite
// an actual viewer receipt. A valid cap for a different campaign or slot
// never fills this campaign's missing metadata.
for(const json of [false,true]) for(const conflict of [false,true]) {
  test((json?'JSON':'SQLite')+' legacy missing slot metadata '+(conflict?'refuses conflicting caps':'recovers the exact historical cap'),{
    skip:!json&&!process.getBuiltinModule?.('node:sqlite')
  },t=>{
    const fixture=setup(t,json), s=fixture.store;
    const {a,b,pool,first}=prepare(s);
    const sealedId=s.state().records.find(c=>c.eventId==='sealed').id;
    const old=s.update({artPool:{...pool,entries:[pool.entries[0]]}}).artPool;
    const other=fixture.store.saveProfile({...s.putAsset(png,'image/png'),name:'Unconfigured'});
    const dir=path.join(fixture.dataDir,'practice-cards');
    const cap=pool.entries[1].limit;
    const foreignPool=s.update({artPool:{id:'',name:'Different campaign',entries:[pool.entries[0],{...pool.entries[1],limit:cap+5}]}}).artPool;
    const issueOther=eventId=>s.issue({eventId,song:'Different',result:{source:'mic',scope:{type:'full'},score:98}}).card;
    const foreign=issueOther('other event'), wrongSlot=issueOther('wrong slot');
    assert.notEqual(foreignPool.id,pool.id);
    const editMeta=meta=>{
      // Emulate a legacy restore of the old activity with its profile present
      // but the old limit absent from both metadata representations.
      meta.settings.artPool={...old,removed:[]};
      delete meta.artLimits[b.id];
      return meta;
    };
    const editCard=card=>{
      if(card.id===sealedId&&conflict){
        card.artPool.entries.find(e=>e.profileId===b.id).limit=cap+1;
      }
      if(card.id===wrongSlot.id){
        // A malformed historic entry referring to a different slot is not
        // evidence for the restored profile's exact immutable slot.
        card.artPool.id=pool.id;
        card.artPool.entries.find(e=>e.profileId===b.id).slot='f'.repeat(32);
      }
      return card;
    };
    if(json){
      const file=path.join(dir,'collection.json'),data=JSON.parse(fs.readFileSync(file,'utf8'));
      data.meta=editMeta(data.meta);data.records=data.records.map(editCard);
      fs.writeFileSync(file,JSON.stringify(data));
    }else{
      const db=new (process.getBuiltinModule('node:sqlite').DatabaseSync)(path.join(dir,'collection.db'));
      try {
        const meta=editMeta(JSON.parse(db.prepare('SELECT data FROM settings WHERE id=1').get().data));
        db.prepare('UPDATE settings SET data=? WHERE id=1').run(JSON.stringify(meta));
        for(const card of db.prepare('SELECT id,data FROM packs').all()){
          db.prepare('UPDATE packs SET data=? WHERE id=?').run(JSON.stringify(editCard(JSON.parse(card.data))),card.id);
        }
      }finally{db.close();}
    }
    let now=fixture.reopen(), recovered=now.summary().settings.artPool;
    const unconfigured={profileId:other.id,weight:1,minGrade:'N',series:'all',limit:4,hidden:false};
    if(conflict){
      assert.deepEqual(recovered.removed,[]);
      for(const limit of [0,cap,cap+1]){
        assert.throws(()=>now.update({artPool:{...recovered,entries:[old.entries[0],{...pool.entries[1],limit}]}}),/另建活動/);
      }
      assert.deepEqual(now.summary().settings.artPool,recovered);
      // Unrelated edit and the old cards still work.
      recovered=now.update({artPool:{...recovered,entries:[old.entries[0],unconfigured]}}).artPool;
      assert.equal(recovered.entries[1].limit,4);
    }else{
      assert.deepEqual(recovered.removed,[pool.entries[1]]);
      assert.equal(recovered.revision,old.revision+1);
      assert.throws(()=>now.update({artPool:{...recovered,entries:[old.entries[0],{...pool.entries[1],limit:0}]}}),/另建活動/);
      now=fixture.reopen();assert.deepEqual(now.summary().settings.artPool,recovered);
      now.update({artPool:{...recovered,entries:[old.entries[0],...recovered.removed,unconfigured]}});
    }
    assert.deepEqual(now.get(first.id),first);
    assert.deepEqual(now.get(foreign.id),foreign);
    now.update({artPool:null});
    const fresh=now.update({artPool:{id:'',name:'New campaign',entries:[old.entries[0],{...pool.entries[1],limit:6}]}}).artPool;
    assert.notEqual(fresh.id,pool.id);assert.equal(fresh.entries[1].limit,6);
  });
}

test('an explicit repeat upload renews the existing cleanup grace, not the archive restore', async t => {
  const express = require('express');
  const { mountPracticeCardRoutes } = require('../server/routes/practice-cards');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'card-upload-grace-'));
  let clock = Date.now();
  const reopen = () => createPracticeCards({ dir, now: () => clock });
  let s = reopen();
  t.after(() => { s.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const app = express(); app.locals.isPlaybackActive = () => false;
  mountPracticeCardRoutes(app, () => s);
  const server = await new Promise(resolve => {
    const h = app.listen(0, '127.0.0.1', () => resolve(h));
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const endpoint = 'http://127.0.0.1:' + server.address().port + '/api/practice-cards';
  async function call(route, body = Buffer.from([1]), mime = 'application/octet-stream') {
    const res = await fetch(endpoint + route, { method: 'POST', headers: { 'Content-Type': mime }, body });
    assert.equal(res.status, 200);
    return res.json();
  }
  const { assetId } = await call('/portrait', png, 'image/png');
  const stale = s.putAsset(Buffer.concat([png, Buffer.from('unused')]), 'image/png').assetId;
  const remembered = s.putAsset(Buffer.concat([png, Buffer.from('history')]), 'image/png').assetId;
  const profile = s.saveProfile({ name: 'Existing', assetId: remembered });
  const backup = s.vault.pack(true);
  const hoursAgo = new Date(clock - 2 * 3600000);
  for (const id of [assetId, stale, remembered]) fs.utimesSync(s.assetPath(id), hoursAgo, hoursAgo);
  const archivedTime = fs.statSync(s.assetPath(remembered)).mtimeMs;
  s.vault.unpack(backup, true);
  assert.equal(fs.statSync(s.assetPath(remembered)).mtimeMs, archivedTime);
  assert.equal((await call('/vault/status')).recent, 0);
  const rename = fs.renameSync;
  const rewrite = t.mock.method(fs, 'renameSync', (src, dest) => {
    if (dest === s.assetPath(assetId)) throw new Error('healthy artwork must not be rewritten');
    return rename(src, dest);
  });
  assert.equal((await call('/portrait', png, 'image/png')).assetId, assetId);
  rewrite.mock.restore();
  assert.equal((await call('/vault/status')).recent, png.length);
  s.close(); s = reopen();
  clock += 59 * 60000;
  assert.equal((await call('/vault/status')).recent, png.length);
  assert.equal((await call('/vault/clean')).cleaned, png.length + 6);
  assert.equal(s.assetPath(stale), null);
  assert.deepEqual(fs.readFileSync(s.assetPath(assetId)), png);
  assert.equal(fs.statSync(s.assetPath(remembered)).mtimeMs, archivedTime);
  const added = s.saveProfile({ name: 'Newly picked', assetId });
  assert.equal(added.assetId, assetId);
  assert(s.summary().profiles.some(p => p.id === profile.id));

  const pending = (await call('/portrait', Buffer.concat([png, Buffer.from('another')]), 'image/png')).assetId;
  clock += 3600000 + 1000;
  assert.equal((await call('/vault/status')).recent, 0);
  assert.equal((await call('/vault/clean')).cleaned, png.length + 7);
  assert.equal(s.assetPath(pending), null);
  assert(s.assetPath(assetId), 'saved profiles remain protected after the grace');
});
