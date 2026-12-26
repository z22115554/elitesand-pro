'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const scenes = require('../public/js/vocal-scenes');
const lib = require('../public/js/vocal-library');
const presets = require('../public/js/vocal-presets');
const fields = require('../public/js/vocal-fields');
const schema = require('../native/audio-engine/client/profiles/profile-schema');
function fixture() {
  const db = new Map();
  const storage = { getItem:key=>db.get(key),setItem:(key,v)=>db.set(key,v) };
  return {m:scenes.create(storage),db,storage};
}
const get=(p,k)=>lib.chain(p).chain.find(f=>f.type===k);
const a={id:'t1',entryId:'old',title:'A'}, b={id:'t2',title:'B'};

test('temporary audition edits stay out of live and A/B state and have independent undo',()=>{
  const {m,db,storage}=fixture();
  m.setSlot('b',lib.create('rock'));
  m.assign('sing','b');
  m.setGain(-9);
  const live=m.snapshot(), choices=m.choices(), saved=[...db];
  m.resetTrial(live.profile);
  m.setTrial(lib.create('radio'));
  m.setTrial(lib.create('dream'));
  assert.equal(m.trialTone().gain,-9);
  assert.equal(m.trialTone().id,'dream');
  m.travel('undo','trial');
  assert.equal(m.trialTone().id,'radio');
  m.travel('redo','trial');
  assert.equal(m.trialTone().id,'dream');
  assert.deepEqual(m.choices(),choices);
  assert.deepEqual(m.snapshot(),live);
  assert.deepEqual([...db],saved);
  assert.equal(scenes.create(storage).trialTone(),null);
  m.travel('undo','b');
  assert.equal(m.trialTone().id,'dream');
  m.resetTrial();
  assert.equal(m.trialTone(),null);
  assert.equal(m.history('trial').undo,undefined);
});

test('professional edits started on the talk voice cannot commit into singing when identical tones switch roles',async()=>{
  const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
  const read=file=>fs.readFileSync(path.join(__dirname,'../public/js/'+file+'.js'),'utf8');
  const desk=read('vocal-desk');
  function part(a,b){const i=desk.indexOf(a),j=desk.indexOf(b,i+a.length);assert.ok(i>=0&&j>i);return desk.slice(i,j);}
  const {m,storage}=fixture();m.assign('talk','a');m.assign('sing','a');m.switchRole('auto');m.mode('pro');
  const ids=new Map(),messages=[],sent=[],document={activeElement:null};
  const node=tag=>({tag,children:[],dataset:{},style:{},attrs:{},classList:{remove(){},toggle(){}},
    append(...v){this.children.push(...v);},replaceChildren(...v){this.children=v;},add(v){this.append(v);},
    setAttribute(k,v){this.attrs[k]=v;},toggleAttribute(){},get valueAsNumber(){return Number(this.value);},
    focus(){document.activeElement=this;},setPointerCapture(id){this.pointer=id;},hasPointerCapture(id){return this.pointer===id;},
    getScreenCTM(){return {inverse:()=>({})};},
    contains(n){return this===n||this.children.some(c=>c?.contains?.(n));},
    querySelectorAll(sel){const key=sel.match(/^\[data-(.+)\]$/)?.[1];return this.children.flatMap(c=>
      c?.dataset?[...(key in c.dataset?[c]:[]),...c.querySelectorAll(sel)]:[]);}
  });
  document.createElement=node;document.createElementNS=(_,tag)=>node(tag);
  const el=k=>{if(!ids.has(k))ids.set(k,node('div'));return ids.get(k);};
  const window={electronVocal:{},VocalLibrary:lib,VocalFields:fields};
  const ctx={document,window,el,lib,scenes:m,messages,sent,Option:class{},DOMPoint:class{
    constructor(x,y){Object.assign(this,{x,y});}matrixTransform(){return this;}},
    OfflineAudioContext:class{createBiquadFilter(){return {frequency:{},Q:{},gain:{},getFrequencyResponse(f,v){v.fill(1);}};}}};
  vm.runInNewContext(read('vocal-studio'),ctx);
  const ui=vm.runInNewContext(`(()=>{
    let current=scenes.snapshot().profile,live=current,draft=null,slot='a',audition='',selected=-1;
    let held=false,running=true,temporary=false,busy=false,pendingScene=false,sceneFailed=false,appliedScope=scenes.snapshot().scope;
    const recovery={},notice=s=>{messages.push(s);el('notice').textContent=s;},editInterrupted=()=>'role changed',vx=(k,s)=>s;
    const paintScene=()=>{},resetCalibration=()=>{},queueAudition=()=>{},storeEdit=p=>scenes.setSlot(slot,p);
    let work=Promise.resolve();const run=fn=>{busy=true;return work=Promise.resolve().then(fn).finally(()=>{busy=false;});};
    const sendProfile=async p=>sent.push(p.name);
    ${part('  const editor = window.VocalStudio.editor(','  let pendingScene =')}
    const render=()=>editor.draw(current,held,!!draft);
    ${part('  async function choose(','  for (const p of window.VocalPresets.list)')}
    ${part('  async function applyScene()','  scenes.subscribe')}
    render();
    return {done:()=>work,async play(on){scenes.syncWithPlayback(on,on?'play':'pause',{id:'s',title:'S'});pendingScene=true;await applyScene();},
      draftA(){draft=scenes.choices().slots;current=draft.a;render();}};
  })()`,ctx);
  const fx=k=>el('fx').children.find(b=>b.dataset.fx===k).onclick();
  const control=(k,name)=>el('fx-fields').querySelectorAll('[data-'+k+']').find(b=>b.dataset[k]===name);
  const threshold=p=>lib.chain(p).chain.find(f=>f.type==='compressor').thresholdDb;
  const graph=el('chart').children[0],dot=graph.children.find(n=>n.tag==='circle');
  dot.onpointerdown({button:0,pointerId:1,clientX:10,clientY:62});dot.onpointermove({pointerId:1,clientX:100,clientY:45});
  await ui.play(true);dot.onpointerup({pointerId:1,clientX:100,clientY:45});await ui.done();
  assert.equal(sent.length,0);assert.deepEqual(m.choices().links,{talk:'a',sing:'a'});
  await ui.play(false);fx('compressor');
  const old=control('slider','thresholdDb'),numeric=control('param','thresholdDb');old.focus();old.value=-49;old.oninput();
  await ui.play(true);old.onchange();numeric.value=-45;numeric.onchange();await ui.done();
  assert.equal(sent.length,0);assert.deepEqual(scenes.create(storage).choices().links,{talk:'a',sing:'a'});
  assert.equal(threshold(m.choices().talk),-30);assert.equal(threshold(m.choices().sing),-30);
  const fresh=control('slider','thresholdDb');assert.notEqual(fresh,old);assert.equal(document.activeElement,fresh);
  assert.equal(messages.at(-1),'role changed');
  const key=control('param','thresholdDb');key.value=-41;key.onchange();await ui.done();
  assert.equal(sent.length,1);assert.equal(threshold(scenes.create(storage).choices().sing),-41);assert.equal(threshold(m.choices().talk),-30);
  await ui.play(false);assert.equal(sent.length,2); // ordinary different-tone switch still sends the intended voice
  fx('reverb');const room=control('param','room');room.value='hall';room.onchange();await ui.done();
  assert.equal(sent.length,3);assert.equal(lib.chain(m.choices().talk).chain.find(x=>x.type==='reverb').sizeMs,130);
  // A/B is independent of the on-air role, including a completed draft gesture.
  m.assign('talk','a');m.assign('sing','a');await ui.play(false);ui.draftA();fx('compressor');
  const draft=control('slider','thresholdDb');draft.value=-35;draft.oninput();const n=sent.length;
  await ui.play(true);assert.equal(control('slider','thresholdDb'),draft);
  draft.onchange();await ui.done();assert.equal(sent.length,n);assert.equal(threshold(m.choices().slots.a),-35);
  assert.equal(threshold(m.choices().sing),-30);
});

test('undo and redo follow the selected A/B slot even after interleaved edits',()=>{
  const {m}=fixture();
  const before=m.choices().slots;
  m.setSlot('a',lib.create('radio'));
  m.setSlot('b',lib.create('rock'));
  m.travel('undo','a');
  assert.deepEqual(m.choices().slots.a,before.a);
  assert.equal(m.choices().slots.b.id,'rock');
  m.setSlot('b',lib.create('ktv'));
  m.travel('redo','a');
  assert.equal(m.choices().slots.a.id,'radio');
  assert.equal(m.choices().slots.b.id,'ktv');
  m.travel('undo','b');
  assert.equal(m.choices().slots.b.id,'rock');
  assert.equal(m.choices().slots.a.id,'radio');
  assert.equal(m.history().undo,undefined);
});

test('only main playback selects singing, repeat events do not retrigger, pause preserves track',()=>{
  const {m}=fixture();
  const edges=[];
  m.subscribe((next,change)=>{if(change)edges.push(next.scope);});
  m.enable(true);
  assert.equal(m.snapshot().profile.id,'speech');
  m.syncWithPlayback(false,'pause',a);
  m.syncWithPlayback(true,'pause',a);
  m.syncWithPlayback(true,'pause',a);
  m.override('talk');
  m.syncWithPlayback(false,'pause',a);
  m.syncWithPlayback(true,'pause',b);
  assert.equal(m.snapshot().profile.id,'speech');
  m.override('auto');
  m.syncWithPlayback(false,'pause',b);
  assert.equal(m.snapshot().track.id,b.id);
  assert.equal(get(m.snapshot().profile,'reverb').enabled,false);
  m.syncWithPlayback(true,'pause',b);
  m.syncWithPlayback(false,'end');
  assert.equal(m.snapshot().track,null);
  assert.deepEqual(edges,['talk','sing','talk','sing','talk','sing','talk']);
});
test('song override follows stable song id and does not persist forced singing, device choice or gain',()=>{
  const {m,db,storage}=fixture();
  m.update(lib.create('rock',-4));
  m.syncWithPlayback(true,'pause',a);
  m.enable(true);
  m.bind({...lib.create('ballad',12),deviceId:'private'});
  assert.equal(m.snapshot().profile.gain,-4);
  m.syncWithPlayback(true,'pause',b);
  assert.equal(m.snapshot().profile.id,'rock');
  m.override('sing');
  const reloaded=scenes.create(storage);
  assert.equal(reloaded.snapshot().role,'talk');
  assert(![...db.values()].join().includes('private'));
  reloaded.syncWithPlayback(true,'pause',{...a,entryId:'new'});
  assert.equal(reloaded.snapshot().profile.id,'ballad');
  reloaded.unbind();
  assert.equal(reloaded.snapshot().profile.id,'rock');
  reloaded.enable(false);
  assert.equal(reloaded.snapshot().scope,'global');
});
test('deleting a personal preset preserves the pending per-song choice rather than binding its new neighbour',async()=>{
  const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'../public/js/vocal-desk.js'),'utf8');
  const section=(start,end)=>{const i=source.indexOf(start),j=source.indexOf(end,i+1);assert.ok(i>=0&&j>i);return source.slice(i,j);};
  class Option { constructor(textContent,value){Object.assign(this,{textContent,value});} }
  const group=()=>({children:[],append(...x){this.children.push(...x);},prepend(x){this.children.unshift(x);}});
  async function example({remove,accept=true,bound=false,fail=false,choice='user:1'}) {
    const {m,storage,db}=fixture(),track={id:'song-key',title:'A song'};
    m.syncWithPlayback(false,'load',track);
    if(bound)m.bind(lib.create('ktv'),false);
    const rows=['speech','rock','radio'].map((id,i)=>({...lib.create(id),name:i?'Same label':'First'}));
    const form={},button={focus(){}},els=new Map();
    function el(id){
      if(!els.has(id))els.set(id,{dataset:{},children:[],querySelector:s=>s==='form'?form:button,
        get selectedOptions(){return this.children.filter(o=>o.value===this.value);},
        set value(s){this._value=id!=='song-pick'||this.children.some(o=>o.value===s)?s:'';},
        get value(){return this._value||'';},replaceChildren(f){this.children=(f?.children||[]).flatMap(o=>o.children||[o]);},
        removeAttribute(){},select(){},close(){this.open=false;},showModal(){this.open=true;}});
      return els.get(id);
    }
    let job;
    const ctx={el,Option,document:{createDocumentFragment:group,createElement:group},profiles:rows.slice(),scenes:m,lib,
      current:rows[remove],selected:remove,live:lib.create('singing'),draft:null,slot:'a',appliedScope:'global',tones:presets.list.map(p=>lib.create(p.id)),
      vx:(k,s,v)=>s.replace(/\{(\w+)\}/g,(_,n)=>v?.[n]??''),notice(){},run:fn=>job=Promise.resolve().then(fn),
      queueScene(){},storeKey:'profiles',localStorage:{setItem(k,v){if(fail)throw Error('write failed');storage.setItem(k,v);}}};
    require('node:vm').runInNewContext([
      section('  function fillPick(','  function renderPicks()'),section('  function picked(','  function assignRole('),
      section("  let songKey, songSource='';","  el('unbind').onclick="),
      section('  function persist(next,index)',"  el('export').onclick"),
      'function render(){paintSong(scenes.snapshot());} render();'
    ].join('\n'),ctx);
    const pick=el('song-pick');
    pick.value=choice;pick.onchange();
    assert.equal(pick.value,choice);
    const old=m.songTone()?.id;
    el('remove').onclick();form.onsubmit({submitter:{value:accept?'ok':'cancel'},preventDefault(){}});
    if(fail)await assert.rejects(job,/write failed/);else if(job)await job;
    assert.equal(m.songTone()?.id,old,'deleting is never an implicit bind or unbind');
    assert.equal(ctx.profiles.length,accept&&!fail?2:3);
    if(accept&&!fail)assert.deepEqual(JSON.parse(db.get('profiles')).map(p=>p.id),rows.filter((_,i)=>i!==remove).map(p=>p.id));
    const shown=pick.value;
    if(!el('bind').disabled)await el('bind').onclick();
    const again=scenes.create(storage);again.syncWithPlayback(false,'load',track);
    return [shown,again.songTone()?.id];
  }
  assert.deepEqual(await example({remove:0}),['user:0','rock']); // surviving row has the same label as its neighbour
  assert.deepEqual(await example({remove:2}),['user:1','rock']);
  assert.deepEqual(await example({remove:1}),['sing','singing']);
  assert.deepEqual(await example({remove:1,bound:true}),['custom','ktv']); // show the existing song assignment
  assert.deepEqual(await example({remove:0,bound:true}),['user:0','rock']);
  assert.deepEqual(await example({remove:0,accept:false}),['user:1','rock']);
  assert.deepEqual(await example({remove:0,fail:true}),['user:1','rock']);
  assert.deepEqual(await example({remove:0,choice:'stock:dream'}),['stock:dream','dream']);
});

test('direct role choices are independent of playback, global mode and microphone gain',()=>{
  const {m,storage}=fixture();
  m.update(lib.create('natural',-9));
  const talking={...lib.studio(lib.create('radio',8)),name:'個人聊天'};
  const singing=lib.create('ballad',12);
  m.assign('talk',talking);
  m.assign('sing',singing);
  talking.name='mutated';
  assert.equal(m.snapshot().auto,false);
  assert.equal(m.snapshot().profile.id,'natural');
  m.enable(true);
  assert.deepEqual(m.snapshot().profile,{...talking,name:'個人聊天',gain:-9});
  m.syncWithPlayback(true,'pause',a);
  assert.deepEqual(m.snapshot().profile,{...singing,gain:-9});
  m.assign('talk',lib.create('speech'));
  assert.equal(m.snapshot().profile.id,'ballad');
  m.override('talk');
  m.assign('sing',lib.create('rock'));
  assert.equal(m.snapshot().profile.id,'speech');
  m.override('auto');
  assert.equal(m.snapshot().profile.id,'rock');
  const reload=scenes.create(storage);
  assert.equal(reload.snapshot().profile.id,'speech');
  reload.syncWithPlayback(true,'pause',a);
  assert.equal(reload.snapshot().profile.id,'rock');
  reload.assign('sing',null);
  assert.equal(reload.snapshot().profile.id,'natural');
  assert.equal(reload.snapshot().profile.gain,-9);
});
test('A and B remember private edits across restart, even when assigned to both roles',()=>{
  const {m,storage}=fixture();
  m.update(lib.create('singing',-8));
  m.setSlot('a',lib.create('radio'));
  m.setSlot('b',lib.create('rock'));
  m.assign('talk','a');
  m.assign('sing','b');
  m.enable(true);
  const p=lib.studio(lib.create('ktv',11));
  p.studio.chain.find(n=>n.type==='eq').bands[6].gainDb=4;
  m.setSlot('a',p);
  assert.deepEqual(m.pending('a'),['talk']);
  assert.equal(m.snapshot().profile.id,'radio');
  const reload=scenes.create(storage);
  assert.equal(reload.snapshot().profile.id,'radio');
  assert.equal(reload.choices().slots.a.studio.chain.find(n=>n.type==='eq').bands[6].gainDb,4);
  assert.deepEqual(reload.pending('a'),['talk']);
  reload.publish('a');
  assert.deepEqual(reload.snapshot().profile,{...p,gain:-8});
  reload.syncWithPlayback(true,'pause',a);
  assert.equal(reload.snapshot().profile.id,'rock');
  reload.assign('sing','a');
  reload.setSlot('a',lib.create('speech',12));
  assert.deepEqual(reload.pending('a'),['talk','sing']);
  reload.publish('a');
  assert.equal(reload.snapshot().profile.id,'speech');
  assert.equal(reload.snapshot().profile.gain,-8);
  reload.syncWithPlayback(false,'end');
  assert.equal(reload.snapshot().profile.id,'speech');
  reload.update({...reload.snapshot().profile,gain:-3});
  assert.equal(reload.choices().links.talk,'a');
  reload.update(lib.create('natural',-3));
  reload.setSlot('a',lib.create('radio'));
  assert.deepEqual(reload.pending('a'),['sing']);
  reload.publish('a');
  assert.equal(reload.snapshot().profile.id,'natural');
});
test('a per-song override survives changing the general singing selection, including A/B',()=>{
  const {m}=fixture();
  m.syncWithPlayback(true,'pause',a);
  m.bind(lib.create('dream'));
  m.setSlot('b',lib.create('rnb'));
  m.assign('sing','b');
  assert.equal(m.snapshot().profile.id,'dream');
  m.setSlot('b',lib.create('concert'));
  m.publish('b');
  assert.equal(m.snapshot().profile.id,'dream');
  m.syncWithPlayback(true,'pause',b);
  assert.equal(m.snapshot().profile.id,'concert');
  m.syncWithPlayback(true,'pause',a);
  m.unbind();
  assert.equal(m.snapshot().profile.id,'concert');
});
test('legacy scene migration keeps the two voices and rejects invalid slot assignments',()=>{
  const {m,storage,db}=fixture();
  m.update(lib.create('rock'));
  m.enable(true);
  m.update(lib.create('radio'));
  const key='elitesand.vocal.scenes.1';
  const saved=JSON.parse(db.get(key));
  delete saved.slots;delete saved.links;
  db.set(key,JSON.stringify(saved));
  const old=scenes.create(storage), c=old.choices();
  assert.equal(c.slots.a.id,'radio');
  assert.equal(c.slots.b.id,'rock');
  assert.equal(c.sing,null);
  assert.throws(()=>old.setSlot('c',lib.create('rock')));
  assert.throws(()=>old.assign('global','b'));
  assert.throws(()=>old.assign('sing','no-slot'));
  assert.throws(()=>old.publish('x'));
  old.setSlot('a',lib.create('ktv'));
  db.set(key,JSON.stringify({...JSON.parse(db.get(key)),links:{talk:'x'}}));
  const restored=scenes.create(storage);
  assert.match(restored.message(),/還原/);
  assert.equal(restored.choices().slots.a.id,'radio');
});
test('corrupt session restores last good settings, quota failure leaves an in-memory edit',()=>{
  const {m,db,storage}=fixture();
  m.update(lib.create('rnb'));
  m.mode('quick');
  db.set('elitesand.vocal.scenes.1','{');
  const restored=scenes.create(storage);
  assert.equal(restored.snapshot().profile.id,'rnb');
  assert.match(restored.message(),/還原/);
  storage.setItem=()=>{throw Error('quota');};
  restored.update(lib.create('radio'));
  assert.equal(restored.snapshot().profile.id,'radio');
  assert.match(restored.message(),/空間/);
});
test('an unread primary mixer store keeps both generations intact while edits work for this session',()=>{
  const key='elitesand.vocal.scenes.1',good=key+'.good',other='elitesand.vocal.profiles.1';
  const {m,db}=fixture();
  m.update(lib.create('rnb'));m.syncWithPlayback(true,'play',a);m.bind(lib.create('rock'));
  m.syncWithPlayback(true,'play',b);m.bind(lib.create('dream'));
  const newest=db.get(key),backup=db.get(good);
  assert.equal(JSON.parse(newest).songs.length,2);assert.equal(JSON.parse(backup).songs.length,1);
  for(const backupState of ['valid','unreadable','missing','invalid']){
    const saved=new Map([[key,newest],[other,'unrelated']]);
    if(backupState!=='missing')saved.set(good,backupState==='invalid'?'{':backup);
    const original=[...saved],writes=[];let denied=true;
    const store={getItem(k){if(denied&&(k===key||k===good&&backupState==='unreadable'))throw Error('read unavailable');return saved.get(k)},
      setItem(k,v){writes.push(k);saved.set(k,v)}};
    const s=scenes.create(store),note=s.message();
    assert.match(note,/本次混音設定不會存回/);assert.equal(s.message(),'');
    assert.equal(s.storageWarning(),note);assert.equal(s.hasSettings(),backupState==='valid');
    s.mode('pro');s.enable(true);s.switchRole('sing');s.override('talk');
    s.syncWithPlayback(true,'play',a);s.override('sing');
    assert.equal(s.snapshot().bound,backupState==='valid');
    s.setSlot('a',lib.create('radio'));s.assign('talk','a');
    s.setSlot('a',lib.create('ballad'));s.publish('a');
    assert.equal(s.choices().talk.id,'ballad');
    s.setGain(-3);s.bind(lib.create('rock'));s.update(lib.create('dream',-3));
    assert.equal(s.snapshot().profile.id,'dream');s.unbind();
    s.travel('undo');assert.equal(s.snapshot().profile.id,'dream');
    s.travel('redo');assert.equal(s.snapshot().bound,false);
    s.resetTrial(lib.create('radio'));s.setTrial(lib.create('dream'));
    assert.equal(s.trialTone().id,'dream');assert.equal(s.snapshot().mode,'pro');
    denied=false;s.mode('quick'); // A transient read is not a license to overwrite an unseen generation.
    assert.equal(s.storageWarning(),note);assert.deepEqual(writes,[]);assert.deepEqual([...saved],original);
    const reopened=scenes.create(store);assert.equal(reopened.storageWarning(),'');
    reopened.syncWithPlayback(true,'play',b);assert.equal(reopened.songTone().id,'dream');
    reopened.mode('quick');assert.deepEqual(writes,[good,key]);
    assert.equal(JSON.parse(saved.get(key)).songs.length,2);assert.equal(saved.get(good),newest);
    assert.equal(saved.get(other),'unrelated');
  }
  const fresh=fixture();assert.equal(fresh.m.storageWarning(),'');fresh.m.mode('quick');assert.ok(fresh.db.has(key));
  db.set(key,'{');const recovered=scenes.create({getItem:k=>db.get(k),setItem:(k,v)=>db.set(k,v)});
  assert.equal(recovered.storageWarning(),'');assert.match(recovered.message(),/還原/);
  recovered.mode('quick');assert.equal(JSON.parse(db.get(key)).songs.length,1);assert.equal(db.get(good),backup);
});

test('the read-only mixer setting warning remains visible beside the live tone after other notices and locale changes',()=>{
  const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
  const locale={window:{}};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../public/js/i18n.js'),'utf8'),locale);
  const i18n=locale.window.I18n;
  const desk=fs.readFileSync(path.join(__dirname,'../public/js/vocal-desk.js'),'utf8');
  const start=desk.indexOf('  function paintScene()'),end=desk.indexOf('    paintSong(s);',start);
  assert.ok(start>=0&&end>start);
  const catalog='vocal.scene.readOnly',labels=i18n.LOCALES.map(k=>i18n.catalogs[k][catalog]);
  assert.ok(labels.every(v=>typeof v==='string'&&v.trim()));assert.equal(new Set(labels).size,5);
  const fields=new Map(),el=id=>{if(!fields.has(id))fields.set(id,{parentElement:{toggleAttribute(){}}});return fields.get(id)};
  let note='';
  const paint=vm.runInNewContext(desk.slice(start,end)+'\n} paintScene',{
    el,scenes:{snapshot:()=>({scope:'global',manual:'auto',role:'global',auto:false}),hasSettings:()=>false,storageWarning:()=>note},
    vx:(key,fallback)=>fallback,live:{},lib:{toneName:()=>'voice'},sceneFailed:false,appliedScope:'global',paintTune(){}
  });
  for(const label of labels){
    note=label;paint();assert.ok(el('follow').textContent.includes(label));
    el('notice').textContent='device status';paint();
    assert.equal(el('notice').textContent,'device status');assert.equal(el('follow').title,el('follow').textContent);
    assert.equal(el('quick-role').title,el('follow').textContent);
  }
  note='';paint();assert.equal(el('follow').textContent,'全域 · voice');
});

test('studio and desktop use the same 11 effect schema, eight EQ bands and a final true peak guard',()=>{
  assert.equal(fields.FIELDS,schema.FIELDS);
  for(const stock of presets.list){
    const p=lib.studio(lib.create(stock.id));
    const original=lib.chain(lib.create(stock.id)).chain;
    const edited=lib.chain(p).chain;
    assert.equal(edited.length,11);
    assert.equal(get(p,'eq').bands.length,8);
    assert.equal(edited.at(-1).type,'limiter');
    assert.equal(edited.at(-1).truePeak,true);
    for(const fx of original){
      const node=edited.find(n=>n.type===fx.type);
      for(const key of Object.keys(fx)) if (key!=='bands') assert.deepEqual(node[key],fx[key]);
    }
    assert.deepEqual(lib.decode(lib.encode(p)),p);
  }
});
// Run the shipped editor. Only SVG coordinates, pointer capture and the preview filter are inert.
function eqGestureFixture(enabled=true) {
  const root={}, saves=[];
  const node=tag=>({
    tag,children:[],dataset:{},attrs:{},classes:new Set(),
    append(...v){this.children.push(...v);}, replaceChildren(...v){this.children=v;},
    add(v){this.append(v);},toggleAttribute(){},
    setAttribute(k,v){this.attrs[k]=String(v);if(k==='class')this.classes=new Set(String(v).split(/\s+/));},
    get classList(){return {remove:k=>this.classes.delete(k),toggle:(k,on)=>on?this.classes.add(k):this.classes.delete(k)};},
    setPointerCapture(id){this.capture=id;},hasPointerCapture(id){return this.capture===id;},
    getScreenCTM(){return {inverse:()=>({})};}
  });
  const el=k=>root[k]??=node('div');
  const window={electronVocal:{},VocalLibrary:lib,VocalFields:fields};
  const document={createElement:node,createElementNS:(_,tag)=>node(tag)};
  const DOMPoint=class{constructor(x,y){Object.assign(this,{x,y});}matrixTransform(){return this;}};
  const OfflineAudioContext=class{createBiquadFilter(){return {frequency:{},Q:{},gain:{},getFrequencyResponse:(_,v)=>v.fill(1)};}};
  const source=require('node:fs').readFileSync(require.resolve('../public/js/vocal-studio'),'utf8');
  require('node:vm').runInNewContext(source,{window,document,DOMPoint,OfflineAudioContext,Option:class{}});
  const profile=lib.flatten(lib.create('natural')), eq=profile.studio.chain.find(e=>e.type==='eq');
  Object.assign(eq.bands[1],{frequencyHz:200.25,gainDb:.23,q:1.14,enabled,type:'bell'});
  eq.enabled=false;
  const editor=window.VocalStudio.editor({el,change:p=>saves.push(p)});
  editor.draw(profile);
  const dot=()=>el('chart').children[0].children.filter(n=>n.tag==='circle')[1];
  const field=k=>el('fx-fields').children.flatMap(n=>n.children).find(n=>n.dataset?.param===k);
  const send=(type,x,y)=>dot()['onpointer'+type]({button:0,pointerId:4,clientX:x,clientY:y});
  const saved=()=>saves.at(-1)?.studio.chain.find(e=>e.type==='eq');
  return {dot,field,send,saved,saves,original:{...eq.bands[1]}};
}

test('EQ dragging away and back restores the exact band without committing, including dormant bands',()=>{
  for (const enabled of [true,false]) {
    const g=eqGestureFixture(enabled), xy=[g.dot().attrs.cx,g.dot().attrs.cy];
    g.send('down',171,62);g.send('move',330,42);
    assert.deepEqual([g.dot().attrs.cx,g.dot().attrs.cy],['330','42']);
    assert.equal(g.dot().classes.has('vx-dormant'),false);
    g.send('move',172,62);
    assert.deepEqual([g.dot().attrs.cx,g.dot().attrs.cy],xy);
    assert.equal(g.dot().classes.has('vx-dormant'),!enabled);
    g.send('up',171,62);
    assert.equal(g.saves.length,0);
    assert.equal(g.field('band').value,'1');
    assert.equal(g.field('frequencyHz').value,200.25);
    assert.equal(g.field('gainDb').value,.23);
    assert.equal(g.field('enabled').checked,enabled);
  }
});

test('EQ uses the release position, keeps click jitter and cancel unsaved, and leaves numeric edits independent',()=>{
  const g=eqGestureFixture(false);
  g.send('down',171,62);g.send('move',172.99,62);g.send('up',172.99,62);
  assert.equal(g.saves.length,0);
  g.send('down',171,62);g.send('move',330,42);g.send('up',171,62); // last move was far away
  assert.equal(g.saves.length,0);
  g.send('down',171,62);g.send('move',330,42);g.send('cancel',330,42);
  assert.equal(g.saves.length,0);assert.equal(g.dot().classes.has('vx-dormant'),true);
  g.send('down',171,62);g.send('move',330,42);g.send('move',171,62);g.send('up',250,52);
  assert.equal(g.saves.length,1);assert.equal(g.saved().enabled,true);
  assert.deepEqual({...g.saved().bands[1]},{...g.original,frequencyHz:632,gainDb:3.6,enabled:true});
  const exact=eqGestureFixture(false);
  exact.send('down',171,62);exact.send('up',173,62); // 2 px is not click jitter
  assert.equal(exact.saves.length,1);
  const key=eqGestureFixture();key.send('down',171,62);key.send('up',171,62);
  const freq=key.field('frequencyHz');freq.valueAsNumber=735;freq.onchange();
  assert.equal(key.saved().bands[1].frequencyHz,735);
  assert.equal(key.saved().bands[1].gainDb,key.original.gainDb);
});

test('simple overlays are reversible and flattening preserves the audible chain',()=>{
  const p=lib.studio(lib.create('singing'));
  p.studio.chain.find(e=>e.type==='eq').bands[2].gainDb=5;
  p.studio.chain.find(e=>e.type==='reverb').sizeMs=145;
  p.studio.chain.find(e=>e.type==='echo').pingPong=true;
  p.studio.tempo=160; p.studio.beats=1;
  for(const [k,v] of Object.entries({clarity:8,size:33,noise:12,deess:10})) {
    const changed=lib.withDetail(p,k,v);
    assert.equal(lib.details(changed)[k].value,v);
    assert.deepEqual(lib.chain(lib.withDetail(changed,k,lib.details(p)[k].value)),lib.chain(p));
    assert.deepEqual(lib.chain(lib.flatten(changed)),lib.chain(changed));
  }
  assert.equal(get(p,'echo').timeMs,375);
  assert.equal(get(p,'echo').pingPong,true);
  assert.equal(lib.beatTime(50,4),1800);
  assert.equal(lib.beatTime(260,.25),70);
});
test('a simple live knob released after an automatic role change cannot detach the new role from slot A', async()=>{
  const vm=require('node:vm'), fs=require('node:fs'), path=require('node:path');
  const desk=fs.readFileSync(path.join(__dirname,'../public/js/vocal-desk.js'),'utf8');
  function part(start,end) {
    const i=desk.indexOf(start), j=desk.indexOf(end,i+start.length);
    assert.ok(i>=0 && j>i);
    return desk.slice(i,j);
  }
  const node=()=>({style:{setProperty(){}},append(...items){this.items=items;},setAttribute(){},
    get valueAsNumber(){return Number(this.value);}});
  const {m,storage}=fixture(), ids=new Map(), callbacks=[], notices=[];
  const el=k=>{if(!ids.has(k)) ids.set(k,node());return ids.get(k);};
  m.assign('talk','a');m.assign('sing','a');m.switchRole('auto');
  const ui=vm.runInNewContext(`(()=>{
    let current=scenes.snapshot().profile, live=current, draft=null, slot='a', audition='', selected=-1;
    let running=false,temporary=false,preview=false,busy=false,listening=false,exclusive=null,held=false;
    let pendingScene=false,sceneFailed=false,appliedScope=scenes.snapshot().scope,work=Promise.resolve(),calls=0;
    const monitor={},controls={},localLabels=[],hints={space:()=>''},playingTake=()=>false,recovery={},remember=()=>{};
    const vx=(k,msg)=>msg,notice=s=>notices.push(s),editInterrupted=()=>vx('scene.interrupted','音色剛切換，請在新音色上重新調整。');
    const resetCalibration=()=>{},render=()=>{},paintScene=()=>{},queueScene=()=>{pendingScene=true;};
    const run=fn=>{++calls;busy=true;return work=Promise.resolve(fn()).finally(()=>{busy=false;});};
    const storeEdit=p=>scenes.setSlot(slot,p),queueAudition=()=>{};
    ${part('  const limits =','  const localLabels =')}
    ${part('  function addRange(','  const hints =')}
    ${part('  async function choose(','  for (const p of window.VocalPresets.list)')}
    ${part('  async function applyScene()','  function showHotkeys()')}
    function mount(group,key){addRange(group,key,()=>key,0,100,'%');
      const row=el(group).items[0],s=group==='knobs'?row.items[1].items[0]:row.items[1];
      const pointer={button:0,isPrimary:true,pointerId:7};
      return {down:()=>s.onpointerdown?.(pointer), up:()=>s.onpointerup?.(pointer),cancel:()=>s.onpointercancel?.(pointer),
        key:()=>s.onkeydown?.({key:'ArrowRight'}),input:n=>{s.value=n;s.oninput();},change:async()=>{s.onchange();await work;}};
    }
    return {knob:mount('knobs','space'),gain:mount('gain','gain'),mix:mount('mix','dry'),monitor,
      draft:()=>{draft=scenes.choices().slots;current=draft.a;}, calls:()=>calls,
      playback:async on=>{scenes.syncWithPlayback(on,on?'play':'pause',{id:'song',title:'song'});await applyScene();}};
  })()`,{lib,scenes:m,window:{VocalPresets:presets},document:{createElement:node},el,notices,
    setTimeout:fn=>{callbacks.push(fn);return callbacks.length;}});
  const {knob}=ui, value=p=>lib.ranges(p).space.value, initial=value(m.choices().talk);
  const x=initial<lib.ranges(m.choices().talk).space.max?initial+1:initial-1;
  const releaseTimers=()=>{while(callbacks.length) callbacks.shift()();};
  // The equal-tone applyScene path changes appliedScope without an inert lock or a redraw.
  knob.down();knob.input(x);await ui.playback(true);assert.equal(ui.calls(),0);
  knob.up();await knob.change();releaseTimers();
  assert.equal(value(m.choices().sing),initial);assert.equal(value(m.choices().talk),initial);
  assert.deepEqual(m.choices().links,{talk:'a',sing:'a'});
  assert.equal(scenes.create(storage).choices().links.sing,'a');
  assert.match(notices.at(-1),/剛切換/);
  // An old release timer must not clear the next drag. Native change can precede pointerup, too.
  knob.down();knob.up();knob.down();knob.input(x);releaseTimers();await ui.playback(false);
  await knob.change();knob.up();releaseTimers();
  assert.equal(value(m.choices().talk),initial);assert.deepEqual(m.choices().links,{talk:'a',sing:'a'});
  // No stale lock after cancellation, no action for a bare tap, a new keyboard edit still commits.
  knob.down();knob.cancel();releaseTimers();await ui.playback(true);
  knob.key();knob.input(x);await knob.change();assert.equal(value(m.choices().sing),x);
  assert.equal(m.choices().links.talk,'a');assert.equal(m.choices().links.sing,'');
  // A fresh pointer on the same scope is legal. Shared gain and monitoring never belong to a role.
  await ui.playback(false);knob.down();knob.input(x);await knob.change();knob.up();releaseTimers();
  assert.equal(value(m.choices().talk),x);
  ui.gain.down();ui.gain.input(-7);ui.mix.down();ui.mix.input(18);await ui.playback(true);
  await ui.gain.change();await ui.mix.change();
  assert.equal(m.snapshot().profile.gain,-7);assert.equal(ui.monitor.dry,18);
  // A/B audition knobs retain their own destination when playback changes.
  ui.draft();knob.down();knob.input(x);await ui.playback(false);await knob.change();
  assert.equal(value(m.choices().slots.a),x);
});

test('profile import rejects malformed, unbounded or duplicate processors and preview-only fields',()=>{
  const invalid=[
    c=>c.push(c[0]),c=>c.reverse(),c=>{c[0].type='input';},
    c=>{c.at(-1).truePeak=false;},c=>{c.at(-1).lookaheadMs=9;},
    c=>{c.find(e=>e.type==='eq').bands.push({});},
    c=>{c.find(e=>e.type==='deesser').listen=true;},
    c=>{c[0].frequencyHz=-5;},c=>{c[0].constructor='x';}
  ];
  for(const alter of invalid){
    const p=lib.studio(lib.create('ktv'));
    alter(p.studio.chain);
    assert.throws(()=>lib.clean(p));
  }
});

test('live undo restores the voice link, keeps current microphone gain and isolates draft undo', ()=>{
  const {m,storage}=fixture();
  m.setSlot('b',lib.create('rock'));
  m.assign('sing','b');
  m.switchRole('sing');
  const original=m.snapshot().profile;
  m.update(lib.withValue(original,'tone',3));
  assert.equal(m.choices().links.sing,'');
  m.switchRole('talk');
  m.update({...m.snapshot().profile,gain:-16});
  m.switchRole('sing');
  m.setSlot('b',lib.create('radio'));
  assert.equal(m.history('b').undo,'音色 B');
  m.travel('undo','b');
  assert.equal(m.choices().slots.b.id,'rock');
  assert.equal(m.choices().links.sing,'');
  m.travel('undo');
  assert.deepEqual(m.snapshot().profile,{...original,gain:-16});
  assert.equal(m.choices().links.sing,'b');
  m.travel('redo');
  assert.equal(m.snapshot().profile.gain,-16);
  assert.equal(m.choices().links.sing,'');
  m.travel('undo');
  const restored=scenes.create(storage);
  assert.equal(restored.choices().links.sing,'b');
  assert.equal(restored.choices().global.gain,-16);
  assert.equal(restored.snapshot().manual,'auto');
});
test('undo assignment and publication together, independent of the playback position',()=>{
  const {m}=fixture();
  m.assign('talk','a');
  m.assign('sing','a');
  m.setSlot('a',lib.create('radio'));
  m.publish('a');
  m.switchRole('auto');
  m.syncWithPlayback(true,'pause',a);
  assert.equal(m.snapshot().profile.id,'radio');
  m.travel('undo');
  assert.deepEqual(m.pending('a'),['talk','sing']);
  assert.equal(m.choices().talk.id,'speech');
  assert.equal(m.snapshot().profile.id,'speech');
  m.travel('redo');
  assert.equal(m.choices().talk.id,'radio');
  assert.equal(m.snapshot().profile.id,'radio');
  m.assign('talk',lib.create('natural'));
  m.travel('undo');
  assert.equal(m.choices().links.talk,'a');
  m.travel('redo');
  assert.equal(m.choices().talk.id,'natural');
});
test('undo and redo of song assignment affect the original song only, never force a mode',()=>{
  const {m}=fixture();
  m.syncWithPlayback(false,'pause',a);
  m.bind(lib.create('rock',10),false);
  assert.equal(m.snapshot().auto,false);
  m.bind(lib.create('dream'),false);
  m.travel('undo');
  assert.equal(m.songTone().id,'rock');
  m.travel('redo');
  assert.equal(m.songTone().id,'dream');
  m.unbind();
  m.syncWithPlayback(true,'pause',b);
  m.travel('undo');
  assert.equal(m.songTone(),undefined);
  assert.equal(m.snapshot().auto,false);
  m.switchRole('auto');
  m.syncWithPlayback(true,'pause',a);
  assert.equal(m.snapshot().profile.id,'dream');
  m.travel('redo');
  assert.equal(m.snapshot().bound,false);
  assert.equal(m.snapshot().auto,true);
  m.update(lib.create('speech',-10));
  m.assign('sing','b');
  m.travel('undo');
  assert.equal(m.snapshot().profile.id,'speech');
  assert.equal(m.snapshot().profile.gain,-10);
});
