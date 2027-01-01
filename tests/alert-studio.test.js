'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const D=require('../public/js/alert-design');
const M=require('../public/js/alert-motion');
const base={version:1,tier:'sub',event:'sub',variant:0,duration:5,base:{visible:false},layers:[]};
const frames=(a,b)=>[{at:0,value:a},{at:2,value:b}];
const window={AlertDesign:D,AlertMotion:M};
vm.runInNewContext(fs.readFileSync(require.resolve('../public/alert-show/design-composition'),'utf8'),{window});
const C=window.AlertComposition;
test('animated paint and independent pivots are reproducible without modifying stored values',()=>{
  const raw={type:'text',text:'ABC',x:960,y:540,w:400,h:120,angle:90,anchorX:0,anchorY:50,
    path:{start:0,span:2,points:[[0,0],[0,-40],[80,-40],[80,0]]},
    tracks:{size:frames(28,240),color:frames('#ffffff','#000000'),opacity:frames(100,0),
      'letters.wave':frames(0,30)}, letters:{wave:12}};
  const l=D.layer(raw,5),before=JSON.stringify(l);
  const p=D.poseAt(l,1,5);
  assert.equal(p.style.size,134);
  assert.equal(p.style.color,'#808080');
  assert.equal(p.style.letters.wave,15);
  assert.equal(p.alpha,.5);
  assert.equal(p.x,800);
  assert.equal(p.y,710);
  D.poseAt(l,3,5);
  assert.deepEqual(D.poseAt(l,1,5),p);
  assert.equal(JSON.stringify(l),before);
  assert.throws(()=>D.layer({...raw,tracks:{'constructor.name':frames(1,2)}}));
  assert.throws(()=>D.layer({...raw,tracks:{size:Array(501).fill({at:0,value:1})}}));
  assert.throws(()=>M.params({constructor:42}));
  assert.throws(()=>M.params({name:[]}));
});
test('reusable compositions remap nested masks and sample their own clocks and camera',()=>{
  const comp={id:2,name:'Orbit',duration:2,camera:{frames:[{at:0,dx:80}]},layers:[
    {type:'effect',effect:'group',group:1},{inside:1,type:'text',tracks:{size:frames(22,222)}}]};
  const host={type:'effect',effect:'component',component:2};
  const design=D.normalize({...base,components:[comp],layers:[
    {type:'effect',effect:'group',group:1},host,{...host,inside:1,delay:1,speed:2,offset:.25,loop:true}]});
  assert.deepEqual(D.normalize(JSON.parse(JSON.stringify(design))),design);
  const scene=C.expand(design,{},[]);
  const [a,b]=scene.list.filter(l=>l.type==='text');
  assert.notEqual(a.inside,b.inside);
  assert.notEqual(a.inside,1);
  const camera=scene.groups.get(scene.groups.get(a.inside).inside);
  assert.equal(scene.sample(camera,1).x,1040);
  assert.equal(scene.sample(a,1).style.size,122);
  assert.equal(scene.sample(b,1).style.size,47);
  assert.equal(scene.sample(b,.5),null);
  assert.equal(scene.sample(a,2),null);
  assert.equal(scene.sample(b,2).style.size,47);
  assert.throws(()=>D.normalize({...base,layers:[host]}));
  assert.throws(()=>D.normalize({...base,components:[{...comp,layers:[host]}]}));
  assert.throws(()=>D.normalize({...base,components:[comp,comp]}));
});
test('volume keys share the scene clock, trim at end and survive the project JSON',()=>{
  const sound={delay:.5,end:2,fadeOut:.5,envelope:frames(100,0),loop:true};
  const d=D.normalize({...base,audio:[sound],code:{draw:'circle(3,4,5);',params:{mode:'sky',speed:20,b:true}}});
  assert.deepEqual(D.normalize(JSON.parse(JSON.stringify(d))),d);
  assert.equal(M.gainAt(d.audio[0],.1,4,D.ease),0);
  assert.equal(M.gainAt(d.audio[0],1,3,D.ease),.5);
  assert.equal(M.gainAt(d.audio[0],1.75,2,D.ease),.0625);
  assert.equal(M.gainAt(d.audio[0],2,1,D.ease),0);
  assert.throws(()=>D.normalize({...base,audio:Array(24).fill(sound)}));
});

test('an animated inspector field updates the visible key, including direct edits between keys',()=>{
  const ui={AlertDesign:D,AlertMotion:M};
  vm.runInNewContext(fs.readFileSync(require.resolve('../public/js/alert-studio'),'utf8'),{window:ui});
  const l=D.layer({type:'text',size:40,tracks:{size:frames(40,180)}});
  const input=ui.AlertStudio.binding(l,l,'size',1,assert.fail);
  assert.equal(input.size,110);
  input.size=165;
  input.size=171;
  assert.equal(l.size,40);
  assert.equal(l.tracks.size.length,3);
  assert.equal(D.poseAt(l,1,4).style.size,171);
  assert.equal(D.poseAt(l,2,4).style.size,180);
});
test('dense shape runs share a paint surface only between compatible stacking boundaries',()=>{
  const shapes=Array.from({length:48},()=>({type:'effect',effect:'shape',w:48,h:48}));
  const d=D.normalize({...base,layers:[...shapes.slice(0,24),{type:'text'},...shapes.slice(24)]});
  const batches=C.batches(d);
  assert.equal(batches.get(d.layers[0]).length,24);
  assert.equal(batches.get(d.layers[25]).length,24);
  assert.equal(batches.has(d.layers[24]),false);
  d.layers[23].grade={mono:100};
  assert.equal(C.batches(d).size,24);
  d.code={enabled:true,draw:'layer(2,0,1);'};
  assert.equal(C.batches(d).size,0);
});
test('clip mixer respects mute, overlapping envelopes, playback offset and immediate cleanup',()=>{
  const elements=[],stops=[];
  class Audio{
    constructor(){elements.push(this);}
    play(){this.started=true;return Promise.resolve();}
    pause(){this.paused=true;}
    removeAttribute(){this.removed=true;}
    load(){}
  }
  const w={AlertDesign:D,AlertMotion:M};
  vm.runInNewContext(fs.readFileSync(require.resolve('../public/alert-show/design-composition'),'utf8'),{window:w,Audio});
  const design=D.normalize({...base,audio:[{volume:80,loop:true,offset:1,delay:1,end:3,envelope:frames(0,100)}]});
  const setup={design,defaultSound:'base.ogg',media:assert.fail,fail:assert.fail,onStop:f=>stops.push(f)};
  w.AlertComposition.soundtrack({...setup,message:{volume:1,muted:true}})(1,5);
  assert.equal(elements.length,0);
  const tick=w.AlertComposition.soundtrack({...setup,message:{volume:.6}});
  tick(.1,5);
  assert.ok(elements[0].started);
  assert.equal(elements[1].started,undefined);
  tick(1,5);
  assert.ok(elements[1].started);
  assert.equal(elements[1].currentTime,1);
  assert.equal(elements[1].volume,.3);
  assert.equal(elements[0].volume,.6);
  tick(3,5);
  assert.ok(elements[1].paused);
  stops.forEach(f=>f());
  assert.ok(elements.every(a=>a.paused&&a.removed));
});

test('dense scene batching preserves order, guards isolated effects and leaves authored values untouched',()=>{
  const text={type:'text',text:'{name}',enter:'none',exit:'none'};
  const shape={type:'effect',effect:'shape',w:60,h:32,enter:'none',exit:'none'};
  const ink={type:'effect',effect:'paint',brush:{kind:'illustration',params:{areaWidth:48,areaHeight:48}},
    enter:'none',exit:'none'};
  const many=Array(32).fill(shape);
  const run=[text,...many,ink];
  const scene=D.normalize({...base,fullParticles:true,layers:[...run,{...text,hue:45},...many,{...ink,enter:'glitch'},
    ...run.map(l=>({...l,behind:true}))]});
  assert.equal(scene.fullParticles,true);
  assert.equal(D.normalize(JSON.parse(JSON.stringify(scene))).fullParticles,true);
  assert.equal(D.normalize({...base,fullParticles:'false'}).fullParticles,undefined);
  const before=JSON.stringify(scene),map=C.flatRuns(scene),shapes=C.batches(scene,map);
  assert.equal(map.size,run.length*2);
  assert.equal(map.get(scene.layers[0]).length,run.length);
  assert.equal(map.get(scene.layers[0]).at(-1),scene.layers[run.length-1]);
  assert.equal(shapes.size,many.length);
  for(const l of shapes.keys())assert(!map.has(l));
  assert.equal(JSON.stringify(scene),before);
  assert.equal(C.flatRuns({...scene,code:{enabled:true,draw:'example'}}).size,0);
  const asset='a'.repeat(64)+'.png';
  const mixed=D.normalize({...base,layers:Array.from({length:4},()=>[
    text,shape,ink,{type:'image',asset,enter:'none',exit:'none',fitRule:{mode:'cover',x:0,y:100},
      tracks:{opacity:frames(10,90)}}
  ]).flat()});
  assert.equal(C.flatRuns(mixed).size,0);
  const images=C.flatRuns(mixed,key=>key===asset);
  assert.deepEqual([...images.get(mixed.layers[0])],mixed.layers);
  for(const guard of [{blend:'screen'},{mask:{}},{surface:{}},{inside:1},{tracks:{hue:frames(10,20)}}]){
    const layers=mixed.layers.slice();
    layers[3]={...layers[3],...guard};
    assert.equal(C.flatRuns({...mixed,layers},()=>true).size,0);
  }
  const labels=D.normalize({...base,layers:Array(16).fill(text)});
  for(const extra of [{inside:1},{blend:'screen'},{mask:{}},{warp:{}},{grade:{}},{drivers:[{}]},
    {surface:{}},{link:{track:1}},{tracks:{size:frames(10,20)}},{enter:'glitch'},{behind:true}]){
    assert.equal(C.flatRuns({...labels,layers:[{...labels.layers[0],...extra},...labels.layers.slice(1)]}).size,0);
  }
});
