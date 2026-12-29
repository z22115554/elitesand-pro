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

function sharedClearFixture({ playing=true, temporary=false, exclusive=false }={}) {
  const fs=require('node:fs'), vm=require('node:vm');
  const src=fs.readFileSync(require.resolve('../public/js/vocal-desk.js'),'utf8');
  const part=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)));
  const nodes=new Map(), requests=[], notices=[];
  const el=id=>{
    if(!nodes.has(id))nodes.set(id,{firstChild:{},setAttribute(){},toggleAttribute(){}});
    return nodes.get(id);
  };
  const desk={open:true,contains:()=>false}, status={state:'running',previewState:'playing',previewTake:true,monitor:{}};
  const api=vm.runInNewContext(`
    let held=true, audition=playing?'a':'', preview=playing, previewSeconds=3, take=1, slot='a';
    let draft={a:{}},live={},current={},selected=-1, running=true,dry=false,busy=false,sampling=null,pendingScene=false;
    let editableReplay=true,renderPending=false,queuedUpdate,updateTimer,session=1,released=true,listening=false,timer;
    const tune={observe(){},setLive(){}},paintBacking=()=>{};let onAir=null;const window={VocalPreflight:{retainedSend:()=>false}};let armed=false,linked=false;const recovery={kind:null,observe:async()=>false,step:async()=>null};
    const recoveryStatus=()=>({}), balance=()=>{},showLatency=()=>{},collectStability=()=>{},state=()=>{};
    const scenes={trialTone:()=>({}),sameTone:()=>false,resetTrial(){}},lib={toneName:()=>''};
    const playingTake=()=>held&&preview&&audition&&audition!=='record';
    const editingTone=()=>({}),auditionLabels=()=>({a:'A',b:'B'}),sync=()=>syncTake(),render=sync;
    const stop=async()=>{++take;await call('shutdown');};
    const recordTake=()=>{}, vx=k=>k;
    `+part('  function forgetDraft()','  const routeNames')+
    part('  async function run(fn)','  function render()')+
    part('  async function poll(epoch','  async function startShared(')+
    part('  function syncTake()','  function soundArgs(')+
    part('  async function clearTake()','  async function recordTake()')+
    part("  el('take').onclick=()=>run(recordTake);","  for (const k of ['raw','live'")+`
    sync();
    ({click:()=>el('clear').onclick(),read:()=>[held,preview,audition,el('clear').hidden,el('take').firstChild.nodeValue],
      poll:()=>poll(session,6),close:()=>{desk.open=false;++take;},replace:()=>{++take;held=preview=true;audition='b';sync();}})
  `,{desk,el,playing,temporary,exclusive,document:{activeElement:null},setTimeout:()=>1,clearTimeout(){},
    call:cmd=>{
      if(cmd==='status')return Promise.resolve(status);
      if(cmd==='bridge_status')return Promise.resolve({obsBridge:{readers:[]}});
      return new Promise((resolve,reject)=>requests.push({cmd,resolve,reject}));
    },notice:(msg,err=false)=>notices.push([msg,err])});
  return {...api,requests,notices,status,desk};
}

test('shared manual clear waits for confirmation and keeps a refused held take controllable',async()=>{
  for(const playing of [false,true]){
    const f=sharedClearFixture({playing}), controls=Array.from(f.read());
    for(const reason of ['busy','timeout']){
      const task=f.click(),n=f.requests.length;await f.click();
      assert.equal(f.requests.length,n);
      assert.deepEqual(Array.from(f.read()),controls);
      f.requests.at(-1).reject(Error(reason));await task;
      assert.deepEqual(Array.from(f.read()),controls);assert.deepEqual(f.notices.at(-1),[reason,true]);
    }
    const retry=f.click();f.requests.at(-1).resolve();await retry;
    assert.deepEqual(Array.from(f.read()),[false,false,'',true,'ui.take']);
    assert.deepEqual(f.requests.map(r=>r.cmd),['clear_preview','clear_preview','clear_preview']);
    assert.deepEqual(f.notices.at(-1),['mix.clearedTake',false]);
  }
});

test('expired clear, confirmed poll and temporary/other output keep their own cleanup',async()=>{
  for(const op of ['replace','close'])for(const fail of [true,false]){
    const f=sharedClearFixture(), pending=f.click();f[op]();
    const before=Array.from(f.read()),count=f.notices.length;
    if(fail)f.requests[0].reject(Error('late'));else f.requests[0].resolve();await pending;
    assert.deepEqual(Array.from(f.read()),before);assert.equal(f.notices.length,count);assert.equal(f.requests.length,1);
  }
  for(const playing of [false,true]){
    const f=sharedClearFixture({playing});const pending=f.click();f.requests[0].reject(Error('timeout'));await pending;
    Object.assign(f.status,{previewTake:false,previewState:'idle'});await f.poll();
    assert.deepEqual(Array.from(f.read()),[false,false,'',true,'ui.take']);assert.equal(f.requests.length,1);
  }
  for(const opts of [{temporary:true},{exclusive:true}]){
    const f=sharedClearFixture(opts), pending=f.click();
    assert.equal(f.requests[0].cmd,opts.temporary?'shutdown':'clear_preview');
    assert.equal(f.read()[0],false,'unchanged release path clears local state immediately');
    f.requests[0].resolve();await pending;
  }
});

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
test('failed local tone saves stay visible beside live switch and IPC notices until the settings are durable again', async () => {
  const fs = require('node:fs'), vm = require('node:vm');
  const desktop = fs.readFileSync(require.resolve('../public/js/vocal-desk'), 'utf8');
  const html = fs.readFileSync(require.resolve('../public/index.html'), 'utf8');
  const between = (start,end) => desktop.slice(desktop.indexOf(start),desktop.indexOf(end,desktop.indexOf(start)+start.length));
  const {m,db,storage} = fixture();
  m.switchRole('talk');
  const stored = db.get('elitesand.vocal.scenes.1');
  const put = storage.setItem;
  storage.setItem = () => { throw Object.assign(Error('synthetic'),{name:'QuotaExceededError'}); };

  const nodes = new Map(), calls = [], timers = new Map();
  let deviceFailure = false;
  const el = key => {
    if (!nodes.has(key)) nodes.set(key,{textContent:'',toggleAttribute() {}});
    return nodes.get(key);
  };
  const context = {
    scenes:m, lib, el, routeNames:{talk:'講話',sing:'唱歌'}, document:{activeElement:null},
    desk:{open:true,contains:()=>false}, recovery:{}, syncTake(){}, historyKind:()=>'live', playingTake:()=>false,
    picked:id=>lib.create(id), paintScene(){}, resetCalibration(){}, editInterrupted:()=>'interrupted',
    vx:(key,fallback,vars)=>fallback.replace(/\{(\w+)\}/g,(_,k)=>vars[k]),
    setTimeout:(fn,ms)=>{timers.set(fn,ms); return fn;}, clearTimeout:id=>timers.delete(id),
    sendProfile:async p=>{calls.push(p.id); if (deviceFailure && p.id === 'radio') throw Error('IPC test');},
  };
  vm.runInNewContext([
    "let live=scenes.snapshot().profile,current=live,appliedScope='talk',selected=-1, sceneFailed=false,pendingScene=false;",
    "let busy=false, sampling=null, preview=false, draft=null, held=false, audition='', running=true,temporary=false;",
    "function sync(){syncStudio()} function render(){sync()}",
    between('  function assignRole(', "  for (const role of ['talk','sing']) el(role).onchange"),
    between('  let sceneTimer;', '  scenes.subscribe('),
    between('  function syncStudio()', "  document.getElementById('vocal-live')"),
    between('  function notice(', '  const messages ='), between('  async function run(', '  function render()'),
    "globalThis.assign=id=>run(()=>assignRole('talk',id));globalThis.redraw=sync;",
  ].join('\n'),context);
  const applyDebounced = async () => {
    const [task,ms] = [...timers][0];
    assert.equal(ms,55);
    timers.delete(task);
    await task();
  };
  await context.assign('rock');
  const warning = el('scene-unsaved').textContent;
  assert.match(warning,/空間/);
  assert.match(el('notice').textContent,/已設定/);
  await applyDebounced();
  assert.match(el('notice').textContent,/已切換/);
  assert.equal(el('scene-unsaved').textContent,warning);
  assert.equal(db.get('elitesand.vocal.scenes.1'),stored);
  assert.equal(scenes.create(storage).choices().talk.id,'speech');

  deviceFailure = true;
  await context.assign('radio');
  await applyDebounced();
  assert.match(el('notice').textContent,/IPC test/);
  assert.equal(el('scene-unsaved').textContent,warning);
  assert.deepEqual(calls,['rock','radio','rock']); // Existing rollback, not another save or hardware call.
  context.redraw();
  assert.match(el('notice').textContent,/IPC test/);
  assert.equal(el('scene-unsaved').textContent,warning);
  assert.match(html,/<div id="vx-scene-unsaved" role="status"><\/div>/);

  storage.setItem = put;
  m.mode('pro'); // Next successful save persists the entire current scene.
  context.redraw();
  assert.equal(el('scene-unsaved').textContent,'');
  assert.equal(scenes.create(storage).choices().talk.id,'radio');
});

test('returning to the last saved settings clears the warning without rewriting storage', () => {
  const {m,db,storage}=fixture();
  m.update(lib.create('radio'));
  const stored=[...db];
  let attempts=0;
  storage.setItem=()=>{attempts++; throw Error('write failed');};
  m.update(lib.create('rock'));
  assert.match(m.saveWarning(),/未儲存/);
  assert.match(m.message(),/寫入權限/);
  assert.match(m.saveWarning(),/未儲存/);
  assert.equal(m.message(),'');
  const failed=attempts;
  m.travel('undo');
  assert.deepEqual([...db],stored);
  assert.equal(attempts,failed);
  assert.equal(m.saveWarning(),'');
  assert.equal(m.snapshot().profile.id,'radio');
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

const mixerBrowser = { skip: process.env.ELITESAND_SKIP_BROWSER_TESTS === '1', timeout: 30000 };
async function withMixer(check) {
  const path = require('node:path');
  const root = path.join(__dirname, '../public');
  const html = require('node:fs').readFileSync(path.join(root, 'index.html'), 'utf8');
  const browser = await require('playwright').chromium.launch({ executablePath: process.env.ELITESAND_TEST_BROWSER || undefined });
  try {
    const page = await browser.newPage();
    const entry = html.match(/<div id="vocal-live"[^]*?<\/div>/)[0];
    const desk = html.match(/<dialog id="vocal-desk"[^]*?<dialog id="vx-edit"[^]*?<\/dialog>/)[0];
    await page.route('**/*', route => route.request().isNavigationRequest()
      ? route.fulfill({ contentType: 'text/html', body: entry + desk }) : route.abort());
    await page.goto('https://mixer.test/');
    await page.addStyleTag({ path: path.join(root, 'css/vocal-desk.css') });
    await page.evaluate(() => {
      localStorage.setItem('elitesand.vocal.setup.1', '1'); // The first-time steps have their own spec.
      window.electronVocal = { invoke: async cmd => ({ ok: true,
        result: cmd === 'list_devices' ? { inputs: [], outputs: [] } : { channel: 1 } }) };
    });
    for (const [, file] of html.matchAll(/src="\/js\/(vocal-[\w-]+\.js)"/g)) {
      await page.addScriptTag({ path: path.join(root, 'js', file) });
    }
    const names = () => page.evaluate(() => JSON.parse(localStorage.getItem('elitesand.vocal.profiles.1') || '[]').map(p => p.name));
    const label = page.locator('#vx-label');
    await page.click('#vocal-open');
    await check(page, label, names);
  } finally {
    await browser.close();
  }
}

test('Enter saves and updates a named mixer preset, while delete still defaults to cancel', mixerBrowser, () =>
  withMixer(async (page, label, names) => {
    await page.click('#vx-save');
    await label.fill('First');
    await label.press('Enter');
    assert.deepEqual(await names(), ['First']);
    await page.click('#vx-update');
    await label.fill('Second');
    await label.press('Enter');
    assert.deepEqual(await names(), ['Second']);
    await page.click('#vx-save');
    await label.fill('');
    await label.press('Enter');
    assert.equal(await label.isVisible(), true);
    await page.click('#vx-edit button[value="cancel"]');
    assert.equal(await label.isVisible(), false);
    await page.click('#vx-remove');
    assert.equal(await page.evaluate(() => document.activeElement.value), 'cancel');
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('#vx-edit').isVisible(), false);
    assert.deepEqual(await names(), ['Second']);
  }));

for (const action of ['save', 'update']) {
  test(`mixer preset ${action} waits for a fresh Enter after IME composition`, mixerBrowser, () =>
    withMixer(async (page, label, names) => {
      if (action === 'update') {
        await page.click('#vx-save');
        await label.fill('Original');
        await page.click('#vx-ok');
        assert.deepEqual(await names(), ['Original']);
      }
      const profiles = () => page.evaluate(() => localStorage.getItem('elitesand.vocal.profiles.1'));
      const before = await profiles();
      await page.click('#vx-' + action);
      await label.fill('');
      const cdp = await page.context().newCDPSession(page);
      await label.evaluate(input => {
        input.addEventListener('keydown', e => {
          input.dataset.composingEnter = String(e.key === 'Enter' && e.isTrusted && e.isComposing);
        }, { once: true });
        input.addEventListener('compositionend', () => { input.dataset.ended = 'yes'; }, { once: true });
      });
      await cdp.send('Input.imeSetComposition', { text: '候選', selectionStart: 2, selectionEnd: 2 });
      await page.keyboard.press('Enter');
      assert.equal(await label.getAttribute('data-composing-enter'), 'true');
      assert.equal(await profiles(), before);
      assert.equal(await label.isVisible(), true);
      await cdp.send('Input.insertText', { text: '定稿' });
      assert.equal(await label.getAttribute('data-ended'), 'yes');
      assert.equal(await profiles(), before);
      await page.keyboard.press('Enter');
      assert.deepEqual(await names(), ['定稿']);
      assert.equal(await label.isVisible(), false);
    }));
}

test('song-follow mixer waits for the high-quality transport to start, not a resume request',async()=>{
  const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
  const src=fs.readFileSync(path.join(__dirname,'../public/js/app-playback.js'),'utf8');
  const part=k=>{const m=src.match(new RegExp('^  function '+k+'\\([^]*?^  }','m'));assert.ok(m,k);return m[0];};
  for(const end of ['ready','missing','pause','auto-off','duplicate','decode','decode-fail']){
    const {m}=fixture();m.enable(end!=='auto-off');const events=[],bgm=[],sends=[];
    let nativePlays=0,work;
    const nop=()=>{}, wait=()=>new Promise(resolve=>{work=resolve;});
    const decoding=end.startsWith('decode');
    const c={globalThis:{VocalScenes:m},AppShared:{},window:{AppBgm:{syncWithPlayback:on=>bgm.push(on)}},
      state:{currentTrackIndex:0,playlist:[a]},dom:{btnPlay:{setAttribute:nop}},t:x=>x,
      currentLoadedTrack:()=>a,loadedTrackEntryId:a.entryId,isPlaying:false,nativeMixerIntent:null,
      rendererRecoveryPending:false,desktopRouting:true,dualAudioModeEnabled:true,outputFault:null,
      audioPlayer:{pause:nop},christmasVolume:null,pausedWaveSeek:null,stLoadToken:1,loadedMasterFilename:'instrumental.wav',
      stReady:!decoding,stLoadCurrent:wait,useSoundTouch:true,stActive:()=>c.stReady,
      separationActive:false,vocalsSTEngine:null,stStandbySeekToken:null,currentPitchShift:0,currentPlaybackRate:1,
      setAudioErrorSkipIntent:nop,cancelOutroPauseFinish:nop,scheduleOutroPauseFinish:nop,currentEntryUsesSingleOutput:()=>false,
      SoundTouchEngine:{pause:nop,setPitch:nop,setTempo:nop,play:()=>{nativePlays++;events.push('transport-start');}},
      ensureDualAudioReady:decoding?async()=>true:wait,currentSinksMatch:()=>true,markLocalTrackPlayed:nop,
      SocketClient:{send:(k,v)=>sends.push([k,v])},routeFailure:null,dualSinkGeneration:0,dualSinkAppliedKey:'',
      dualStreamAudioEl:null,renderOutputIssue:nop,stopDualAudioClickTest:nop};
    m.syncWithPlayback(false,'pause',a);m.subscribe((s,changed)=>{if(changed)events.push(s.scope);});
    vm.runInNewContext(['updatePlayButton','reportOutputFault','requestPlayback'].map(part).join('\n'),c);
    c.requestPlayback(true);if(end==='duplicate')c.requestPlayback(true);
    assert.deepEqual(bgm,[true],'the existing BGM intent remains immediate');
    assert.equal(nativePlays,0);assert.equal(m.snapshot().role,end==='auto-off'?'global':'talk',end);
    if(end==='pause')c.requestPlayback(false);
    if(decoding)c.stReady=end==='decode';
    work(decoding?'ok':end!=='missing');await new Promise(r=>setImmediate(r));
    const ok=!['pause','missing','decode-fail'].includes(end);
    assert.equal(nativePlays,ok?1:0,end);
    assert.deepEqual(events,ok?(end==='auto-off'?['transport-start']:['transport-start','sing']):[],end);
    if(ok && end!=='auto-off'){
      assert.equal(m.snapshot().role,'sing');c.requestPlayback(false);assert.equal(m.snapshot().role,'talk');
      assert.deepEqual(events,['transport-start','sing','talk']);
    }
  }
});

function nativeMixerFixture({route='native', role='auto', songTone=false}={}) {
  const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
  const src=fs.readFileSync(path.join(__dirname,'../public/js/app-playback.js'),'utf8');
  const part=k=>{const m=src.match(new RegExp('^  function '+k+'\\([^]*?^  }','m'));assert.ok(m,k);return m[0];};
  const {m}=fixture(), events=[], sent=[], notices=[], handlers=new Map();
  const nop=()=>{}, flush=()=>new Promise(resolve=>setImmediate(resolve));
  let resolveGain, resolveDecode;
  let mediaAttempt;
  const source='http://localhost/audio/test.wav';
  const media={src:source,currentSrc:source,paused:true,muted:route==='decode',ended:false,error:null,readyState:1,
    addEventListener(name,fn){if(!handlers.has(name))handlers.set(name,[]);handlers.get(name).push(fn);},
    play(){
      media.paused=false;
      events.push('play-request');
      return new Promise((resolve,reject)=>{mediaAttempt={resolve,reject};});
    },
    pause(){media.paused=true;}
  };
  m.enable(role!=='off');m.syncWithPlayback(false,'pause',a);
  if(songTone)m.bind(lib.create('rock'),false);
  if(role==='talk'||role==='sing')m.override(role);
  m.subscribe((s,changed)=>{if(changed)events.push(s.scope);});
  const c={globalThis:{VocalScenes:m},AppShared:{showToast:(msg,kind)=>notices.push([msg,kind])},window:{
    AppBgm:{syncWithPlayback:on=>events.push('bgm-intent:'+on),observeLivePlayback:on=>events.push('bgm-confirm:'+on)},
    PracticeCards:{nativePlaybackStarted:()=>events.push('card')}},
    state:{currentTrackIndex:0,playlist:[a,{...b,entryId:'new'}]},dom:{btnPlay:{setAttribute:nop}},
    t:x=>x,loadedTrackEntryId:a.entryId,isPlaying:false,nativeMixerIntent:null,
    desktopRouting:route==='single',dualAudioModeEnabled:route==='single',outputFault:null,
    audioPlayer:media,christmasVolume:null,pausedWaveSeek:null,stLoadToken:1,loadedMasterFilename:'test.wav',
    stReady:false,stLoadCurrent:()=>new Promise(resolve=>{resolveDecode=resolve;}),useSoundTouch:route!=='native',
    instrumentalReady:route==='single'?new Promise(resolve=>{resolveGain=resolve;}):null,
    separationActive:false,vocalsSTEngine:null,audioProcessorReady:true,
    initAudioProcessorOnce:nop,applyPitchAndSpeed:nop,endChristmasVolume:nop,
    setAudioErrorSkipIntent:nop,cancelOutroPauseFinish:nop,scheduleOutroPauseFinish:nop,
    currentEntryUsesSingleOutput:()=>route==='single',
    SoundTouchEngine:{pause:nop,play(){events.push('st-play');}},markLocalTrackPlayed:nop,
    SocketClient:{send:(k,v)=>sent.push([k,v])},audioErrorCount:0,audioErrorSkipAllowed:false,
    audioErrorSkipTimer:null,SharedUtils:{getAudioErrorMessage:()=> 'synthetic play failure'},
    practiceTakesOverEnd:()=>true};
  const eventsFrom=src.indexOf("  audioPlayer.addEventListener('ended', handlePlaybackEnded);");
  const eventsUntil=src.indexOf('  // Phase 5: 音訊錯誤處理',eventsFrom);
  assert.ok(eventsFrom>=0&&eventsUntil>eventsFrom);
  vm.runInNewContext('let nativeStart=null;\n'+src.match(/^  function stActive\(\) \{[^\n]*\}$/m)[0]+'\n'+['currentLoadedTrack','playNativeAfterGain','updatePlayButton','requestPlayback','handleAudioError','handlePlaybackEnded'].map(part).join('\n')+'\n'+src.slice(eventsFrom,eventsUntil),c);
  const emit=name=>{for(const handler of handlers.get(name)||[])handler();};
  return {m,c,media,events,sent,notices,flush,emit,
    gain:()=>resolveGain(),decode:()=>resolveDecode('fail'),pending:()=>mediaAttempt,
    confirm(){media.readyState=3;emit('playing');mediaAttempt.resolve();},
    reject(){media.paused=true;mediaAttempt.reject(Error('synthetic play failure'));}};
}

for(const route of ['native','decode','single']){
  test('song-follow native mixer waits for confirmed '+route+' playback',async()=>{
    const f=nativeMixerFixture({route,songTone:true});
    f.c.requestPlayback(true);
    assert.equal(f.m.snapshot().role,'talk','play intent alone is not singing');
    if(route==='decode')f.decode();
    if(route==='single')f.gain();
    await f.flush();
    assert.equal(f.events.filter(e=>e==='play-request').length,1);
    f.emit('play');
    assert.equal(f.m.snapshot().role,'talk','a pending play() must not set singing effects');
    assert.equal(f.m.snapshot().playing,false);
    assert.equal(f.events.filter(e=>e==='card').length,0);
    assert.equal(f.events.filter(e=>e==='bgm-confirm:true').length,0);
    f.confirm();await f.flush();
    assert.equal(f.m.snapshot().scope,'song:t1');
    assert.equal(f.m.snapshot().profile.id,'rock');
    assert.equal(f.events.filter(e=>e==='card').length,1);
    f.emit('playing'); // recovering from buffering: no new native start
    assert.equal(f.events.filter(e=>e==='card').length,1);
    assert.equal(f.events.filter(e=>e==='song:t1').length,1);
    f.c.requestPlayback(false);
    assert.equal(f.m.snapshot().role,'talk');
    assert.equal(f.m.snapshot().track.id,'t1');
  });
}

test('song-follow native mixer rejects stale, paused, unready, muted and failed starts',async()=>{
  for(const defect of ['pause','new-track','new-load','other-source','other-current-src','unready','muted','ended','error','soundtouch','rejected']){
    const f=nativeMixerFixture();
    f.c.requestPlayback(true);f.emit('play');
    if(defect==='rejected'){
      f.reject();await f.flush();
      assert.equal(f.notices.length,1);
      assert.equal(f.m.snapshot().role,'talk');
    }else{
      f.media.readyState=3;
      if(defect==='pause')f.c.requestPlayback(false);
      if(defect==='new-track') { f.c.state.currentTrackIndex=1;f.c.loadedTrackEntryId='new'; }
      if(defect==='new-load')++f.c.stLoadToken;
      if(defect==='other-source')f.media.src=f.media.currentSrc='http://localhost/audio/new.wav';
      if(defect==='other-current-src')f.media.currentSrc='http://localhost/audio/old.wav';
      if(defect==='unready')f.media.readyState=1;
      if(defect==='muted')f.media.muted=true;
      if(defect==='ended')f.media.ended=true;
      if(defect==='error')f.media.error={code:3};
      if(defect==='soundtouch'){f.c.useSoundTouch=true;f.c.stReady=true;}
      f.emit('playing');
      assert.equal(f.m.snapshot().role,'talk',defect);
      assert.equal(f.events.filter(e=>e==='card').length,0,defect);
    }
    assert.ok(!f.events.includes('sing'),'must never briefly switch the microphone to sing: '+defect);
  }
});

test('song-follow native mixer preserves manual role and auto-off, and uses the new song after a switch',async()=>{
  for(const [role,scope] of [['off','global'],['talk','talk'],['sing','song:t1']]){
    const f=nativeMixerFixture({role,songTone:role==='sing'});
    f.c.requestPlayback(true);f.emit('play');
    assert.equal(f.m.snapshot().scope,scope);
    assert.equal(f.m.snapshot().playing,false);
    f.confirm();await f.flush();
    assert.equal(f.m.snapshot().scope,scope);
    assert.equal(f.m.snapshot().playing,true);
    f.c.requestPlayback(false);assert.equal(f.m.snapshot().scope,scope);
  }
  // Direct native autoplay can emit 'playing' before play() fulfills and sets isPlaying.
  const auto=nativeMixerFixture({songTone:true});
  const nativeStart=auto.c.playNativeAfterGain();
  auto.emit('play');assert.equal(auto.m.snapshot().role,'talk');
  assert.equal(auto.c.isPlaying,false);
  auto.confirm();await nativeStart;
  assert.equal(auto.m.snapshot().scope,'song:t1');
  auto.c.isPlaying=true;auto.c.updatePlayButton();
  assert.equal(auto.events.filter(e=>e==='song:t1').length,1);

  const f=nativeMixerFixture({songTone:true});
  f.c.requestPlayback(true);f.emit('play');f.c.requestPlayback(false);
  f.emit('playing'); // delayed old event after pause
  ++f.c.stLoadToken;f.c.state.currentTrackIndex=1;f.c.loadedTrackEntryId='new';
  f.media.src=f.media.currentSrc='http://localhost/audio/new.wav';
  f.c.updatePlayButton();f.c.requestPlayback(true);
  f.emit('play');f.confirm();await f.flush();
  assert.equal(f.m.snapshot().track.id,'t2');
  assert.equal(f.m.snapshot().scope,'sing','old song-specific tone must not leak to the new song');
  assert.equal(f.events.filter(e=>e==='card').length,1);
});

test('song-follow native mixer can recover a not-yet-ready playing event without replaying a card',async()=>{
  for(const route of ['native','decode','single'])for(const transient of ['readyState','currentSrc']){
    const f=nativeMixerFixture({route});
    f.c.requestPlayback(true);
    if(route==='decode')f.decode();
    if(route==='single')f.gain();
    await f.flush();f.emit('play');
    if(transient==='currentSrc'){f.media.readyState=3;f.media.currentSrc='http://localhost/audio/old.wav';}
    f.emit('playing');
    assert.equal(f.m.snapshot().scope,'talk',route+':'+transient);
    assert.equal(f.events.filter(e=>e==='card').length,0);
    f.media.currentSrc=f.media.src;f.confirm();await f.flush();
    assert.equal(f.m.snapshot().scope,'sing',route+':'+transient);
    f.c.updatePlayButton();f.emit('playing');
    assert.equal(f.events.filter(e=>e==='sing').length,1);
    assert.equal(f.events.filter(e=>e==='card').length,0,'card keeps its original one-shot rule');
  }
});

test('song-follow native mixer cannot revive an invalidated pending start, but an older failed play cannot discard the new owner',async()=>{
  for(const cancel of ['pause-event','ended-event','media-error','rejected','source-change','muted','soundtouch']){
    const f=nativeMixerFixture();
    f.c.requestPlayback(true);f.emit('play');f.emit('playing'); // unready
    if(cancel==='pause-event'){f.media.paused=true;f.emit('pause');f.media.paused=false;}
    if(cancel==='ended-event'){f.media.ended=true;f.emit('ended');f.media.ended=false;}
    if(cancel==='media-error'){f.media.error={code:3};f.c.handleAudioError(Error('media'),'media');f.media.error=null;}
    if(cancel==='rejected'){f.reject();await f.flush();f.media.paused=false;}
    if(cancel==='source-change'){
      const old=f.media.src;f.media.src='http://localhost/audio/new.wav';f.emit('playing');f.media.src=old;
    }
    if(cancel==='muted'){f.media.muted=true;f.emit('playing');f.media.muted=false;}
    if(cancel==='soundtouch'){f.c.useSoundTouch=true;f.c.stReady=true;f.emit('playing');f.c.stReady=false;}
    f.media.readyState=3;f.emit('playing');
    assert.equal(f.m.snapshot().scope,'talk',cancel);
    assert.equal(f.events.filter(e=>e==='sing').length,0,cancel);
  }
  const f=nativeMixerFixture();
  f.c.requestPlayback(true);f.emit('play');
  const old=f.pending();
  f.c.requestPlayback(false);
  ++f.c.stLoadToken;f.c.state.currentTrackIndex=1;f.c.loadedTrackEntryId='new';
  f.media.src=f.media.currentSrc='http://localhost/audio/new.wav';
  f.c.updatePlayButton();f.c.requestPlayback(true);f.emit('play');
  old.reject(Error('synthetic stale play failure'));await f.flush();
  assert.equal(f.m.snapshot().scope,'talk');
  f.confirm();await f.flush();
  assert.equal(f.m.snapshot().scope,'sing');
  assert.equal(f.m.snapshot().track.id,'t2');
});

function installNativeMixerPlayTrack(f){
  const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
  const src=fs.readFileSync(path.join(__dirname,'../public/js/app-playback.js'),'utf8');
  const part=src.match(/^  function playTrack\([^]*?^  }/m)[0];
  const nop=()=>{};
  Object.assign(f.c,{
    isSeeking:null,loadedQueueEntryId:'old',lastPlayTimeMs:0,stDesiredStartTime:0,practiceSourceEntryId:'old',
    singleOutputEntry:'new',currentOffsetMs:0,dualAudioActive:false,currentPlaybackRate:1,vocalsLoadPromise:null,
    cancelPendingAudioMetadataSeek:nop,clearOutputIssue:nop,notifyPracticePlayback:nop,updateMiniPlayerInfo:nop,
    safeHttpUrl:()=>'',updateOffsetDisplay:nop,applyTrackPitchSpeed:nop,applyTrackVolume:nop,wireDualRouting:nop,
    updateSeparationUiForTrack:nop,seekLoadedTrack:nop,CustomEvent:class{},
    applyTrackLoudness:()=>({hasStems:true,masterFilename:'new.wav'}),
    desktopRouting:true,dualAudioModeEnabled:true,useSoundTouch:true,currentEntryUsesSingleOutput:()=>true
  });
  Object.assign(f.c.AppShared,{setMarqueeText:nop,renderPlaylist:nop,renderLyricsPreview:nop});
  Object.assign(f.c.dom,{albumArt:{style:{},classList:{add:nop,remove:nop}}});
  f.c.window.dispatchEvent=nop;f.c.SoundTouchEngine.stop=nop;
  vm.runInNewContext(part,f.c);
}

test('song-follow native mixer uses the real single-output playTrack to bind the next song before its gain is ready',async()=>{
  for(const role of ['auto','off','talk','sing','repeat']){
    const f=nativeMixerFixture({role:role==='repeat'?'auto':role,songTone:true});
    f.c.requestPlayback(true);f.emit('play');f.confirm();await f.flush();
    const scopes={auto:'song:t1',off:'global',talk:'talk',sing:'song:t1',repeat:'song:t1'};
    assert.equal(f.m.snapshot().scope,scopes[role]);
    if(role==='repeat')f.c.state.playlist[1]={...a,entryId:'new',title:'A again'};
    let gain;
    f.c.instrumentalReady=new Promise(resolve=>{gain=resolve;});
    installNativeMixerPlayTrack(f);f.c.playTrack(1,true,{singleOutput:true});
    const track=f.c.state.playlist[1];
    assert.equal(f.m.snapshot().track.id,track.id);
    assert.equal(f.m.snapshot().track.title,track.title);
    assert.equal(f.m.snapshot().playing,false,'B is selected but still waiting for gain');
    assert.equal(f.m.snapshot().scope,({auto:'talk',off:'global',talk:'talk',sing:'sing',repeat:'talk'})[role]);
    assert.equal(f.events.filter(e=>e==='play-request').length,1);
    gain();await f.flush();
    assert.equal(f.events.filter(e=>e==='play-request').length,2);
    f.media.currentSrc=f.media.src;f.emit('play');f.confirm();await f.flush();
    assert.equal(f.m.snapshot().playing,true);
    assert.equal(f.m.snapshot().scope,({auto:'sing',off:'global',talk:'talk',sing:'sing',repeat:'song:t1'})[role]);
    assert.equal(f.events.filter(e=>e==='card').length,2);
  }
});

function replayStopFixture() {
  const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
  const source = fs.readFileSync(path.join(__dirname, '../public/js/vocal-desk.js'), 'utf8');
  const part = (from, until) => {
    const a = source.indexOf(from), b = source.indexOf(until, a);
    assert.ok(a >= 0 && b > a, from); return source.slice(a, b);
  };
  // Actual take/clear button handlers, busy lock, poll, label painter and stop
  // transport. A deferred IPC has no engine, output, file or recorded sound.
  const nodes = new Map(), requests = [], notices = [];
  const el = key => {
    if (!nodes.has(key)) nodes.set(key, { firstChild: {}, setAttribute() {}, toggleAttribute() {} });
    return nodes.get(key);
  };
  const desk = { open: true, contains: () => false }, status = { state: 'running', previewTake: true, previewLoop: true };
  const ctx = { el, desk, document: { activeElement: null }, status,
    notice: (msg, error = false) => notices.push([msg, error]),
    vx: k => k, lib: { toneName: () => 'fixture' },
    scenes: { sameTone: () => false, trialTone: () => ({}), resetTrial() {} },
    setTimeout() { return 1; }, clearTimeout() {},
    call(cmd) {
      if (cmd === 'status') return Promise.resolve(status);
      return new Promise((resolve,reject) => requests.push({ cmd, resolve, reject }));
    },
  };
  const sourceParts = [
    part('  async function run(fn)', '  function render()'),
    part('  async function poll(epoch', '  async function startShared('),
    part('  function syncTake()', '  function soundArgs('),
    part('  async function clearTake()', "  for (const k of ['raw','live'"),
  ];
  const f = vm.runInNewContext(`
    let take=1, held=true, audition='a', preview=true, previewSeconds=3, editableReplay=true, slot='a';
    let busy=false, dry=false, running=true, temporary=true, listening=false, released=true, session=1, timer, sampling=null;
    let recovery={kind:null}, exclusive=null, draft={a:{}}, live={}, updateTimer, queuedUpdate, renderPending=false, pendingScene=false;
    const editingTone=()=>({}), auditionLabels=()=>({a:'A',b:'B'}), playingTake=()=>held&&preview&&audition&&audition!=='record';
    const recoveryStatus=()=>({}), sync=()=>syncTake(), render=sync, forgetDraft=()=>{held=false;audition='';draft=null;};
    const stop=async()=>{}, state=()=>{};
    `+sourceParts.join('\n')+`
    syncTake();
    ({ click:()=>el('take').onclick(), poll:()=>poll(1), clear:clearTake, sync:syncTake,
      replace:(name)=>{take++;held=true;preview=true;audition=name;draft={};syncTake();},
      read:()=>({preview,audition,take,held,label:el('take').firstChild.nodeValue}) })`, ctx);
  return { ...f, requests, notices, desk, status };
}

test('failed manual Stop leaves the same audition stoppable without replaying or rerecording', async () => {
  const f = replayStopFixture();
  for (const reason of ['busy','timeout']) {
    const task = f.click(); const n = f.requests.length; await f.click();
    assert.equal(f.requests.length, n, 'busy lock coalesces duplicate clicks');
    assert.equal(f.read().label, 'mix.stopPlay');
    f.requests.at(-1).reject(Error(reason)); await task;
    assert.equal(f.read().label, 'mix.stopPlay');
    assert.equal(f.read().audition, 'a'); assert.equal(f.read().held, true);
    assert.deepEqual(f.notices.at(-1), [reason, true]);
  }
  const retry = f.click(); f.requests.at(-1).resolve(); await retry;
  assert.deepEqual(f.requests.map(p => p.cmd), ['stop_preview', 'stop_preview', 'stop_preview']);
  assert.equal(f.read().label, 'mix.again'); assert.equal(f.read().held, true);
});

test('poll resolves a lost stop acknowledgement without another stop, and stale callbacks do not repaint', async () => {
  const f = replayStopFixture(); const initial = f.click(); f.requests[0].reject(Error('timeout')); await initial;
  f.status.previewState = 'idle'; await f.poll();
  assert.equal(f.read().label, 'mix.again');
  assert.deepEqual(f.requests.map(p => p.cmd), ['stop_preview']); assert.equal(f.read().held, true);
  for (const next of ['clear','close','b','record']) for (const reject of [false,true]) {
    const g = replayStopFixture(), pending = g.click();
    if (next === 'clear') await g.clear();
    else if (next === 'close') { g.desk.open = false; await g.clear(); }
    else g.replace(next);
    const before = g.read(), count = g.notices.length;
    if (reject) g.requests[0].reject(Error('old stop')); else g.requests[0].resolve(); await pending;
    assert.equal(g.read().audition, before.audition); assert.equal(g.read().held, before.held);
    assert.equal(g.notices.length, count);
  }
  const rec = replayStopFixture(); rec.replace('record'); await rec.click();
  assert.deepEqual(rec.requests, []); assert.equal(rec.read().held, false);
  assert.deepEqual(rec.notices.at(-1), ['mix.cancelled',false]);
});

test('a closed mixer cannot start an old pending recording in a reopened panel', {timeout:5000}, async()=>{
  const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
  const src=fs.readFileSync(path.join(__dirname,'../public/js/vocal-desk.js'),'utf8');
  const part=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i);assert.ok(i>=0&&j>i);return src.slice(i,j)};
  function fixture({retained=false,engine=true}={}){
    const nodes=new Map(),calls=[],gates=new Map(),notices=[],stages=[],entry={};
    const el=k=>{if(!nodes.has(k))nodes.set(k,{value:k==='mic'?'sim':''});return nodes.get(k)};
    const desk={open:true,contains:()=>false,showModal(){this.open=true},close(){this.open=false;this.onclose()}};
    const call=async(cmd,args)=>{
      calls.push(cmd);
      const gate=gates.get(cmd);if(gate){gates.delete(cmd);gate.entered();await gate.result}
      if(cmd==='start_preview')assert.equal(args.retain,true);
      return cmd==='status'?{previewTake:true,previewLoop:true}:{};
    };
    const ctx={tune:{refresh(){},observe(){},setLive(){}},desk,entry,el,call,engine,retained,stages,document:{activeElement:null},vx:k=>k,
      notice:(s,error)=>notices.push([s,!!error]),showHotkeys(){},analysis:{reset(){}},resetCalibration(){},
      sync(){},render(){},refresh(){},scenes:{trialTone:()=>({}),resetTrial:()=>stages.push('restore-old-trial')}};
    const api=vm.runInNewContext(part('  let exclusive = null','  const confirm =')+`
      let running=engine,armed=engine,busy=false,pendingScene=false,held=retained,draft=retained?{}:null,
        audition='',slot='a',editableReplay=false;
      const forgetDraft=()=>{held=false;audition='';draft=null},playingTake=()=>false;
      const showPreview=s=>{preview=s==='recording';stages.push(s)};
      const switchSlot=()=>{},startShared=async()=>{await call('simulated-setup');running=temporary=true};
      const stop=async()=>{await call('release-temp');running=temporary=false};
      `+part('  async function run(fn)','  function render()')+
      part('  async function clearTake()','  async function replay(')+
      part("  el('take').onclick=", "  el('clear').onclick=")+
      part('  entry.onclick = () => {','  desk.onclose = () => {')+
      part('  desk.onclose = () => {','\n  };')+
      '\n  };({click:()=>el("take").onclick(),read:()=>({running,armed,held,audition,preview})})',ctx);
    function hold(cmd){
      let entered,ok,no;const seen=new Promise(r=>{entered=r}),result=new Promise((a,b)=>{ok=a;no=b});
      gates.set(cmd,{entered,result});return {seen,ok,no};
    }
    return {api,calls,stages,notices,hold,close:()=>el('close').onclick(),open:()=>entry.onclick()};
  }
  for(const reopen of [false,true]){
    const f=fixture(),gate=f.hold('status'),pending=f.api.click();await gate.seen;
    f.close();if(reopen)f.open();gate.ok();await pending;
    assert.deepEqual(f.calls,['status']);assert.equal(f.api.read().running,true);assert.equal(f.api.read().armed,true);
    assert.equal(f.stages.includes('recording'),false);
    if(!reopen)f.open();await f.api.click();
    assert.deepEqual(f.calls,['status','status','start_preview']);assert.equal(f.api.read().audition,'record');
  }
  const old=fixture({retained:true}),clearing=old.hold('clear_preview'),rerecord=old.api.click();await clearing.seen;
  old.close();old.open();clearing.ok();await rerecord;
  assert.deepEqual(old.calls,['clear_preview']);assert.equal(old.stages.includes('restore-old-trial'),false);
  for(const rejected of [false,true]){
    const f=fixture(),sent=f.hold('start_preview'),pending=f.api.click();await sent.seen;f.close();f.open();
    if(rejected)sent.no(Error('unconfirmed'));else sent.ok();await pending;
    assert.deepEqual(f.calls,['status','start_preview','clear_preview']);assert.equal(f.api.read().running,true);
    assert.equal(f.api.read().armed,true);assert.equal(f.stages.includes('recording'),false);
  }
  const f=fixture({engine:false}),setup=f.hold('simulated-setup'),pending=f.api.click();await setup.seen;
  f.close();f.open();setup.ok();await pending;
  assert.deepEqual(f.calls,['simulated-setup','shutdown','release-temp']);assert.equal(f.api.read().running,false);
  const active=fixture(),err=active.hold('start_preview'),failure=active.api.click();await err.seen;
  err.no(Error('engine failed'));await failure;
  assert.deepEqual(active.calls,['status','start_preview']);assert.deepEqual(active.notices.at(-1),['engine failed',true]);
});

// Native coverage for the shared engine is complemented by the actual dialog
// entry points below: a failed close must leave a looping take addressable.
function mixerCloseFixture({held=true,preview=true,audition='raw',temporary=false,exclusive=false,running=true}={}) {
  const vm=require('node:vm'),fs=require('node:fs');
  const src=fs.readFileSync(require.resolve('../public/js/vocal-desk.js'),'utf8');
  const part=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i+a.length);assert.ok(i>=0&&j>i);return src.slice(i,j);};
  const nodes=new Map(),requests=[],notices=[],stages=[];
  const el=id=>{if(!nodes.has(id))nodes.set(id,{firstChild:{},setAttribute(){},toggleAttribute(){}});return nodes.get(id);};
  const status={state:'running',gate:{},previewState:preview?'playing':'idle',previewTake:held,previewLoop:true,monitor:{},exclusive:{active:!!exclusive}};
  const desk={open:true,contains:()=>false,showModal(){this.open=true;},close(){this.open=false;this.onclose();}};
  const entry={},call=cmd=>{
    if(cmd==='meters')return Promise.resolve({});
    if(cmd==='status')return Promise.resolve(status);
    if(cmd==='bridge_status')return Promise.resolve({obsBridge:{readers:[]}});
    return new Promise((resolve,reject)=>requests.push({cmd,resolve,reject}));
  };
  const api=vm.runInNewContext(`
    let busy=false,pendingScene=false,sampling=null,dry=false,armed=true,listening=false,linked=true,take=1,session=1,timer;
    let released=false,slot='trial',selected=-1,live={},current=live,draft=held?{}:null;
    let editableReplay=true,renderPending=false,queuedUpdate,updateTimer;
    const tune={refresh(){},observe(){},setLive(){}},paintBacking=()=>{},window={VocalPreflight:{retainedSend:()=>false}};let onAir=null;
    const recovery={kind:null,observe:async()=>false,step:async()=>null,reset(){}}, recoveryStatus=()=>({});
    const scenes={trialTone:()=>({}),resetTrial(){},sameTone:()=>false},lib={toneName:()=>''};
    const playingTake=()=>held&&preview&&audition&&audition!=='record', editingTone=()=>({});
    const state=()=>{},measure=()=>{},balance=()=>{},collectLevels=()=>{},collectStability=()=>{},showLatency=()=>{};
    const showHotkeys=()=>{},refresh=()=>{},resetCalibration=()=>{},analysis={reset(){}},queueScene=()=>stages.push('scene');
    const vx=(key)=>key, sync=()=>syncTake(),render=sync;
    const stop=async()=>{++session;running=false;await call('shutdown');};
    `+part('  function forgetDraft()','  const routeNames')+
    part('  async function run(fn)','  function render()')+
    part('  async function poll(epoch','  async function startShared(')+
    part('  const auditionLabels=','  function soundArgs(')+
    part('  async function clearTake()','  async function recordTake()')+
    part('  entry.onclick = () => {','  // The steps are another view of the stream check')+`
    sync();
    ({click:()=>el('close').onclick(),read:()=>[desk.open,running,held,preview,audition,el('clear').hidden,el('take').firstChild.nodeValue],
      reopen:()=>entry.onclick(),poll:()=>poll(session,6),setBusy:on=>{busy=on;sync()},scene:()=>{pendingScene=true},
      supersede:()=>{++take;audition='b';sync()}})
  `,{held,preview,audition,temporary,exclusive,running,desk,entry,el,call,stages,
    notice:(msg,err=false)=>notices.push([msg,err]),document:{activeElement:null},setTimeout:()=>1,clearTimeout(){}});
  function escape(){
    let prevented=false;
    desk.oncancel?.({preventDefault(){prevented=true;}});
    if(!prevented)desk.close();
    return prevented;
  }
  return {...api,escape,requests,notices,stages,status,desk};
}

test('close of a shared or exclusive looping take keeps manual stop and clear until confirmed',async()=>{
  for(const exclusive of [false,true]){
    const f=mixerCloseFixture({exclusive}),before=Array.from(f.read()), pending=f.click();
    assert.equal(f.desk.open,true);assert.equal(f.requests[0].cmd,'clear_preview');
    assert.equal(f.escape(),true);await f.click();assert.equal(f.requests.length,1);
    f.requests[0].reject(Object.assign(Error('timeout'),{code:'timeout'}));await pending;
    assert.deepEqual(Array.from(f.read()),before);
    assert.deepEqual(f.notices.at(-1),['mix.closeUnconfirmed',true]);
    await f.poll();assert.deepEqual(Array.from(f.read()),before);
    f.scene();const retry=f.click();assert.equal(f.requests.length,2);
    f.requests[1].resolve();await retry;
    assert.deepEqual(Array.from(f.read()),[false,true,false,false,'',true,'ui.take']);
    assert.deepEqual(f.requests.map(r=>r.cmd),['clear_preview','clear_preview']);
    assert.equal(f.notices.at(-1)[0],'mix.clearedTake');
    assert.ok(f.stages.includes('scene'),'ordinary playback/scene intent survives close');
  }
  const locale={window:{}};
  require('node:vm').runInNewContext(require('node:fs').readFileSync(require.resolve('../public/js/i18n.js'),'utf8'),locale);
  const i18n=locale.window.I18n, labels=i18n.LOCALES.map(k=>i18n.catalogs[k]['vocal.mix.closeUnconfirmed']);
  assert.ok(labels.every(v=>typeof v==='string'&&v.trim()));assert.equal(new Set(labels).size,5);
});

test('an Escape clear whose acknowledgement was lost can be reconciled by the ordinary poll',async()=>{
  const f=mixerCloseFixture(),before=Array.from(f.read());
  assert.equal(f.escape(),true);f.requests[0].reject(Error('timeout'));await new Promise(setImmediate);
  assert.deepEqual(Array.from(f.read()),before);assert.equal(f.requests.length,1);
  Object.assign(f.status,{previewTake:false,previewState:'idle',previewLoop:false});await f.poll();
  assert.deepEqual(Array.from(f.read()),[true,true,false,false,'',true,'ui.take']);
  // The user, not an automatic retry, decides when to close.
  await f.click();assert.equal(f.desk.open,false);assert.equal(f.requests.length,1);
});

test('close while a known take is busy does not hide it or queue more clears; a newer take wins a late reply',async()=>{
  const f=mixerCloseFixture();f.setBusy(true);const before=Array.from(f.read());
  await f.click();assert.equal(f.escape(),true);assert.deepEqual(Array.from(f.read()),before);
  assert.equal(f.requests.length,0);assert.deepEqual(f.notices.at(-1),['mix.closeUnconfirmed',true]);
  f.setBusy(false);const task=f.click();f.supersede();f.requests[0].resolve();await task;
  assert.equal(f.desk.open,true);assert.equal(f.read()[4],'b');assert.equal(f.read()[2],true);
  assert.equal(f.requests.length,1);
});

test('close of a known recording waits for clear; ordinary and temporary close retain existing behavior',async()=>{
  for(const opts of [{held:false,audition:'record',preview:true},{held:true,audition:'',preview:false}]){
    const f=mixerCloseFixture(opts),initial=Array.from(f.read()),task=f.click();
    assert.equal(f.desk.open,true);f.requests[0].reject(Error('busy'));await task;
    assert.deepEqual(Array.from(f.read()),initial);
    const retry=f.click();f.requests[1].resolve();await retry;
    assert.equal(f.desk.open,false);assert.equal(f.requests.length,2);assert.equal(f.read()[1],true);
  }
  const idle=mixerCloseFixture({held:false,audition:'',preview:false});
  assert.equal(idle.escape(),false);assert.equal(idle.desk.open,false);assert.equal(idle.requests.length,0);
  const temp=mixerCloseFixture({temporary:true});
  assert.equal(temp.escape(),false);assert.equal(temp.desk.open,false);
  assert.ok(temp.requests.length>=1);assert.ok(temp.requests.every(r=>r.cmd==='shutdown'));
  while(temp.requests.length)temp.requests.shift().resolve();await new Promise(setImmediate);
});

test('per-song tone display describes the assigned tone, not the currently active speaking or global tone',()=>{
  const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
  const read=n=>fs.readFileSync(path.join(__dirname,'../public/js/'+n+'.js'),'utf8');
  const locale={window:{}};vm.runInNewContext(read('i18n'),locale);
  const i18n=locale.window.I18n,previous=globalThis.I18n;
  globalThis.I18n=i18n;
  try{
    const {m,db}=fixture(),track={id:'synthetic-song',title:'Synthetic song'};
    m.syncWithPlayback(false,'pause',track);m.bind(lib.create('dream'));
    const source=read('vocal-desk'),part=(a,b)=>{
      const i=source.indexOf(a),j=source.indexOf(b,i+a.length);assert.ok(i>=0&&j>i);return source.slice(i,j);
    };
    const group=()=>({children:[],append(...v){this.children.push(...v);},prepend(v){this.children.unshift(v);}});
    const els=new Map(),el=id=>{
      if(!els.has(id))els.set(id,{children:[],value:'',textContent:'',
        get selectedOptions(){return this.children.filter(o=>o.value===this.value);},
        replaceChildren(f){this.children=(f?.children||[]).flatMap(o=>o.children||[o]);},
        removeAttribute(k){delete this[k];}});
      return els.get(id);
    };
    const ctx={el,Option:class{constructor(textContent,value){Object.assign(this,{textContent,value});}},
      document:{createDocumentFragment:group,createElement:group},profiles:[],tones:presets.list.map(p=>lib.create(p.id)),
      scenes:m,lib,live:m.snapshot().profile,draft:null,songKey:undefined,songSource:'',vx:i18n.vocal};
    const paint=vm.runInNewContext(part('  function fillPick(','  function renderPicks()')
      +part('  function picked(','  function assignRole(')
      +part('  function paintSong(s)',"  el('song-pick').onchange")+'\npaintSong',ctx);
    const labels={
      'zh-TW':'單曲已指定「{name}」',en:'Assigned to this song: “{name}”',
      ja:'この曲に設定済み：「{name}」',ko:"이 곡에 지정됨: ‘{name}’",'zh-CN':'单曲已指定“{name}”'
    };
    // Only the synthetic scene model changes. Its actual scope and assigned
    // copy differ in both talking modes and when global is selected.
    for(const [mode,playing,role,id] of [['auto',false,'talk','speech'],['talk',true,'talk','speech'],
      ['global',true,'global','singing'],['auto',true,'sing','dream']]){
      if(mode==='global')m.enable(false);else m.switchRole(mode);
      m.syncWithPlayback(playing,'play',track);
      const snapshot=m.snapshot(),saved=[...db];
      assert.equal(snapshot.role,role);assert.equal(snapshot.profile.id,id);
      assert.equal(m.songTone().id,'dream');
      for(const [lang,template] of Object.entries(labels)){
        i18n.setLocale(lang,{persist:false,updateQuery:false});
        paint(m.snapshot());
        const label=template.replace('{name}',i18n.t('vocal.studio.tone.dream'));
        assert.equal(el('song-hint').textContent,label+(mode==='global'?' · '+i18n.t('vocal.scene.autoOff'):''),mode+' '+lang);
        assert.equal(el('song-pick').value,'custom');
        assert.equal(el('bind').disabled,true);
        assert.equal(el('unbind').hidden,false);
        assert.deepEqual(m.snapshot(),snapshot);
        assert.deepEqual([...db],saved);
      }
    }
    // A pending choice keeps the existing arrow and mode suffix. Rendering
    // its hint is not a bind, does not change the selected role or write data.
    i18n.setLocale('en',{persist:false,updateQuery:false});
    ctx.songSource='stock:rock';
    const saved=[...db];
    paint(m.snapshot());
    assert.equal(el('song-hint').textContent,'Assigned to this song: “Ethereal” → “Rock” · '+i18n.t('vocal.scene.immediate'));
    assert.equal(el('song-pick').value,'stock:rock');assert.equal(el('bind').disabled,false);
    assert.equal(m.songTone().id,'dream');assert.deepEqual([...db],saved);
    ctx.draft={};paint(m.snapshot());
    assert.equal(el('song-hint').textContent,i18n.t('vocal.scene.finishFirst'));
    assert.equal(el('bind').disabled,true);assert.equal(el('song-pick').disabled,true);
    ctx.draft=null;m.unbind();ctx.songSource='';paint(m.snapshot());
    assert.ok(el('song-hint').textContent.startsWith(i18n.t('vocal.scene.songNext',{name:'Pop'})));
    assert.equal(el('unbind').hidden,true);
    m.syncWithPlayback(false,'end',null);paint(m.snapshot());
    assert.equal(el('song-hint').hidden,true);assert.equal(el('song-hint').textContent,'');
  }finally{globalThis.I18n=previous;}
});


test('song tone history identifies the original song in Undo and Redo across playback and language changes',()=>{
  const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
  const load=n=>fs.readFileSync(path.join(__dirname,'../public/js/'+n+'.js'),'utf8');
  const locale={window:{}};vm.runInNewContext(load('i18n'),locale);
  const i18n=locale.window.I18n, previous=globalThis.I18n;
  globalThis.I18n=i18n;
  try {
    const original={id:'history-original',title:'Synthetic Original A'}, current={id:'history-current',title:'Synthetic Current B'};
    const {m}=fixture();
    m.syncWithPlayback(true,'play',current);m.bind(lib.create('radio'));
    m.syncWithPlayback(true,'play',original);m.bind(lib.create('dream'));
    const oldTone=m.songTone();
    m.update(lib.withValue(m.snapshot().profile,'tone',2));
    const newTone=m.songTone();
    assert.notDeepEqual(newTone,oldTone);
    m.syncWithPlayback(true,'play',current);
    const otherTone=m.songTone();
    // Use the live mixer's production history-title painting and Undo/Redo
    // entry points with inert buttons; only the in-memory scene fixture changes.
    const desk=load('vocal-desk');
    const part=(a,b)=>{
      const start=desk.indexOf(a),end=desk.indexOf(b,start+a.length);
      assert.ok(start>=0&&end>start);
      return desk.slice(start,end);
    };
    const buttons={undo:{},redo:{}},el=id=>buttons[id],historyKind=()=>'live';
    const render=vm.runInNewContext('(()=>{'+part('    const h=scenes.history(historyKind());',"    el('range-gain').disabled")+'})',
      {scenes:m,historyKind,el,locked:false});
    const notices=[];let requests=0;
    const travel=vm.runInNewContext(part('  function travel(dir)','  function editingTone(key)')+'\ntravel',
      {scenes:m,historyKind,draft:null,selected:-1,live:m.snapshot().profile,
        queueScene:()=>requests++,render,notice:s=>notices.push(s),vx:i18n.vocal});
    const labels={
      'zh-TW':'單曲「Synthetic Original A」音色',
      en:'Tone for “Synthetic Original A”',
      ja:'曲「Synthetic Original A」の音色',
      ko:"곡 ‘Synthetic Original A’의 음색",
      'zh-CN':'单曲“Synthetic Original A”音色'
    };
    const paint=k=>{
      i18n.setLocale(k,{persist:false,updateQuery:false});
      for(const dir of ['undo','redo']) buttons[dir].textContent=i18n.t('vocal.ui.'+dir);
      render();
    };
    for(const [k,label] of Object.entries(labels)){
      paint(k);
      assert.equal(buttons.undo.title,buttons.undo.textContent+' · '+label,k);
      assert.equal(buttons.undo.disabled,false);
      assert.equal(buttons.redo.title,'');
    }
    paint('en');travel('undo');
    assert.equal(notices.at(-1),'Undid '+labels.en+'.');
    assert.deepEqual(m.songTone(),otherTone);
    assert.equal(requests,0);
    m.syncWithPlayback(true,'play',original);assert.deepEqual(m.songTone(),oldTone);
    m.syncWithPlayback(true,'play',current);
    for(const [k,label] of Object.entries(labels)){
      paint(k);
      assert.equal(buttons.redo.title,buttons.redo.textContent+' · '+label,k);
      assert.equal(buttons.redo.disabled,false);
    }
    paint('en');travel('redo');
    assert.equal(notices.at(-1),'Redid '+labels.en+'.');
    assert.deepEqual(m.songTone(),otherTone);
    assert.equal(requests,0);
    m.syncWithPlayback(true,'play',original);assert.deepEqual(m.songTone(),newTone);
  } finally { globalThis.I18n=previous; }
});

test('song tone history uses the captured edit song after an asynchronous choice, never an unrelated current title',async()=>{
  const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
  const load=n=>fs.readFileSync(path.join(__dirname,'../public/js/'+n+'.js'),'utf8');
  const locale={window:{}};vm.runInNewContext(load('i18n'),locale);
  const i18n=locale.window.I18n, previous=globalThis.I18n;
  globalThis.I18n=i18n;
  i18n.setLocale('en',{persist:false,updateQuery:false});
  try {
    const original={id:'history-original',title:'Synthetic Original A'}, current={id:'history-current',title:'Synthetic Current B'};
    const {m}=fixture();
    m.syncWithPlayback(true,'play',current);m.bind(lib.create('radio'));
    const otherTone=m.songTone();
    m.syncWithPlayback(true,'play',original);m.bind(lib.create('dream'));
    const oldTone=m.songTone();
    const desk=load('vocal-desk'),start=desk.indexOf('  async function choose('),end=desk.indexOf('  for (const p of window.VocalPresets.list)',start);
    assert.ok(start>=0&&end>start);
    let resolve,requests=0;
    const pending=new Promise(ok=>{resolve=ok;});
    // The only await is a fake, manually resolved promise. No engine/audio
    // session is created, and the scene storage is the test's in-memory Map.
    const choose=vm.runInNewContext(desk.slice(start,end)+'\nchoose',{
      scenes:m,lib,live:m.snapshot().profile,current:m.snapshot().profile,
      appliedScope:m.snapshot().scope,running:true,temporary:false,draft:null,selected:-1,sceneFailed:false,
      sendProfile:()=>{requests++;return pending;},resetCalibration:()=>{},render:()=>{},notice:()=>{},
      vx:i18n.vocal
    });
    const work=choose(lib.withValue(m.snapshot().profile,'tone',2));
    assert.equal(requests,1);
    m.syncWithPlayback(true,'play',current);
    resolve();await work;
    assert.equal(m.history().undo,'Tone for “Synthetic Original A”');
    assert.deepEqual(m.songTone(),otherTone);
    m.syncWithPlayback(true,'play',original);
    const edited=m.songTone();assert.notDeepEqual(edited,oldTone);
    m.syncWithPlayback(true,'play',current);
    // An explicit old target without matching metadata must retain the
    // existing generic label rather than claiming the unrelated song.
    m.update(lib.withValue(edited,'tone',4),'song:'+original.id);
    assert.equal(m.history().undo,'Song tone');
    m.update(lib.withValue(edited,'tone',5),'song:'+original.id,current);
    assert.equal(m.history().undo,'Song tone');
    assert.deepEqual(m.songTone(),otherTone);
    // Non-song labels are unchanged even when a track is loaded.
    m.update(lib.create('dream'),'global',original);
    assert.equal(m.history().undo,'Global tone');
  } finally { globalThis.I18n=previous; }
});
