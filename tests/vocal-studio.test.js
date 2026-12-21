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
