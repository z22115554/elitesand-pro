'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const D=require('../public/js/alert-design');
const E=require('../public/js/alert-edits');
const S=require('../public/js/alert-signals');
const project=(layers,extra={})=>D.normalize({version:1,event:'gift',tier:'g1',variant:0,duration:4,layers,...extra});
const text={type:'text',text:'{name}',enter:'none',exit:'none'};
const link=(source,target,min,max,index=0)=>({source,target,index,min,max,full:100});
test('multi-edit skips selected descendants for geometry and moves all animation keys together',()=>{
 const d=project([{type:'effect',effect:'group',group:1,x:100},{...text,inside:1,delay:1,
    frames:[{at:1}],tracks:{x:[{at:1.1,value:120},{at:3.5,value:240}]},
    mask:{shape:'rect',points:[[0,0],[100,100]],frames:[{at:2,points:[[20,20],[70,70]]}]}}]);
 const keys=E.collect(d,[0,1]);assert.deepEqual(keys,{roots:[0],all:[0,1]});
 const l=d.layers[1];E.translate(l,l,5,7);
 assert.deepEqual(l.tracks.x.map(k=>k.value),[125,245]);
 assert.equal(E.shift(d.layers,2,d.duration),.5);
 assert.equal(l.delay,1.5);assert.equal(l.frames[0].at,1.5);assert.equal(l.tracks.x[1].at,4);assert.equal(l.mask.frames[0].at,2.5);
 E.scale(l,l,1.5);assert.equal(D.normalize(d).layers[1].groupScale,150);
});
test('pasting across events remaps group, component, counter and trigger identifiers',()=>{
 const group={type:'effect',effect:'group',group:1};
 const component={type:'effect',effect:'component',component:1,inside:1};
 const from=project([group,component,{...text,inside:1,uid:4,countUp:2,text:'{count}'}],
  {components:[{id:1,name:'part',duration:3,layers:[text]}],cues:[{trigger:'value',source:4,track:1,value:3}]});
 const other=project([{...text,uid:4},group],{event:'follow',tier:'sub',components:[{id:1,name:'different',duration:2,layers:[text]}]});
 const data=E.copy(from,[0]),saved=E.paste(other,data);
 assert.equal(saved.event,'follow');assert.equal(saved.layers.length,5);
 assert.equal(saved.layers[3].inside,saved.layers[2].group);assert.notEqual(saved.layers[2].group,1);
 assert.notEqual(saved.layers[3].component,1);
 assert.notEqual(saved.layers[4].uid,4);assert.equal(saved.layers[4].uid,saved.cues[0].source);
 assert.equal(other.layers.length,2);assert.equal(data.layers[2].uid,4);
 assert.throws(()=>E.paste(project(Array(512).fill(text)),data));
});
test('one dial and event values drive different properties without changing the source or adding a script',()=>{
 const d=project([{...text,drivers:[link('dial','groupScale',50,150),link('count','size',20,100)]},
  {type:'effect',effect:'fireworks',drivers:[link('dial','count',10,110)]}],{dials:[{name:'level',value:80}]});
 const saved=JSON.stringify(d),cues=D.resolveCues(d,{count:25});
 const sample=i=>D.poseAt(d.layers[i],1,4,cues);
 assert.equal(sample(0).scale,1.3);assert.equal(sample(0).style.size,40);assert.equal(sample(1).style.count,90);
 assert.equal(JSON.stringify(d),saved);assert.deepEqual(D.normalize(d),d);
 assert.throws(()=>project([{...text,drivers:[link('dial','__proto__.x',0,100)]}]));
});
test('sound envelopes follow real samples, offset, loop, gain, silence and arbitrary seeks',()=>{
 const data=Float32Array.from({length:4800},(_,i)=>i>=1600&&i<3200?.4:0);
 const wave={id:'g1:0',...S.envelope({numberOfChannels:1,duration:1,sampleRate:4800,getChannelData:()=>data})};
 const d=project([{...text,drivers:[link('audio','opacity',0,100)]}],{sound:{enabled:true,volume:50,source:'g1:0',wave,delay:.2,offset:.1,loop:true}});
 const ctx=D.resolveCues(d,{});const at=t=>D.poseAt(d.layers[0],t,4,ctx).alpha;
 assert.equal(at(.1),0);assert.equal(at(.55),.5);assert.equal(at(1.55),.5);assert.equal(at(.55),.5);
 d.sound.enabled=false;assert.equal(at(.55),0);
 d.sound.source='g1:1';assert.equal(D.normalize(d).sound.wave,undefined);
});
test('depth follows a moving camera around a neutral plane and blurs only out of focus layers',()=>{
 const d=project([-100,0,100].map(distance=>({...text,distance,x:960,y:540})),{
   lens:{focus:100,blur:6},camera:{frames:[{at:0,dx:0},{at:2,dx:200}]}});
 const ctx=D.resolveCues(d,{});const layers=d.layers.map(l=>D.poseAt(l,1,d.duration,ctx));
 assert.deepEqual(layers.map(p=>p.x),[910,960,1060]);assert.deepEqual(layers.map(p=>p.defocus),[12,6,0]);
 assert.equal(D.poseAt(d.layers[2],0,d.duration,ctx).x,960);
});
test('copy preserves knobs, analysed audio and shared bindings without changing destination mappings',()=>{
 const wave={id:'g1:0',seconds:.1,data:[0,255,12]};
 const original=project([{...text,drivers:[link('dial','groupScale',50,150),link('audio','opacity',0,100)]},
   {...text,drivers:[link('dial','size',40,80),link('audio','groupScale',60,120)]}],
   {sound:{wave},dials:[{name:'swell',value:91}]});
 const target=project([{...text,drivers:[link('dial','size',30,100)]}],{event:'follow',tier:'sub',dials:[{name:'speed',value:8}]});
 const data=E.copy(original,[0,1]),result=E.paste(target,data);
 assert.deepEqual(result.dials,[{name:'speed',value:8},{name:'swell',value:91}]);
 assert.deepEqual(result.layers.map(l=>l.drivers.map(d=>d.index)),[[0],[1,1],[1,1]]);
 assert.equal(result.audio.length,1);assert.equal(result.audio[0].source,'g1:0');
 assert.deepEqual(result.audio[0].wave,wave);
 const again=E.paste(result,data);assert.equal(again.audio.length,1);assert.equal(again.dials.length,2);
 assert.equal(target.audio,undefined);assert.equal(target.dials.length,1);
 E.removeClip(result,0);assert.equal(result.layers[1].drivers[1].index,0);
 result.audio.push({});E.removeClip(result,0);assert.equal(result.layers[1].drivers.length,1);
 assert.equal(result.layers[1].drivers[0].source,'dial');
});
