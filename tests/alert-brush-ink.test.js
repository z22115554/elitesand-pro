'use strict';
const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const isolated=require('./helpers/isolated-data').createIsolatedDirs();
Object.assign(process.env,isolated.env);
after(isolated.cleanup);
const {createStore}=require('../server/services/alert-designs');
const D=require('../public/js/alert-design');
const B=require('../public/js/alert-brush');
const Ink=require('../public/js/alert-brush-ink');
const I18n=require('../public/js/i18n');

const params=raw=>B.read({kind:'illustration',params:raw},6).params;
function draw(p,m=1){
  const commands=[],stack=[];
  const c={globalAlpha:.5};
  c.save=()=>stack.push(c.globalAlpha);
  c.restore=()=>{c.globalAlpha=stack.pop();};
  for(const key of ['translate','beginPath','moveTo','lineTo','closePath','fill','clip','setLineDash']){
    c[key]=(...args)=>commands.push([key,...args]);
  }
  c.stroke=()=>commands.push(['stroke',c.strokeStyle,c.lineWidth,c.lineCap,c.lineDashOffset]);
  c.createLinearGradient=(...args)=>{
    commands.push(['gradient',...args]);
    return {addColorStop:(...args)=>commands.push(['stop',...args])};
  };
  Ink.draw(c,'illustration',p,{x:10,y:20,m,box:{x:5,y:3}});
  assert.equal(c.globalAlpha,.5);assert.equal(stack.length,0);
  for(const call of commands)for(const v of call)if(typeof v==='number')assert.ok(Number.isFinite(v));
  return commands;
}
const op=(log,k)=>log.filter(([id])=>id===k);

test('a shape keeps its exact appearance when converted to editable nodes',()=>{
  for(const shape of Ink.specs.illustration.params.shape){
    const p=params({shape,relative:true,fill:'gradient',color:'#ffaacc',endColor:'#ddccaa',sides:7,inner:33});
    const preset=draw(p),converted=Ink.geometry(p);
    assert.deepEqual(preset,draw({...p,...converted,shape:'path'}),shape);
    assert.equal(op(preset,'closePath').length,converted.closed?2:0);
    assert.deepEqual(op(preset,'translate'),[['translate',15,23]]);
    assert.deepEqual(op(preset,'stop'),[['stop',0,p.color],['stop',1,p.endColor]]);
    if(shape==='star')assert.equal(converted.nodes.length,14);
  }
});

test('pencil simplifies in drawing space, preserves turns and endpoints, caps node count',()=>{
  const p=params({areaWidth:100,areaHeight:100,simplify:1});
  const path=Array.from({length:101},(_,i)=>({u:i,v:i<50?i:100-i}));
  assert.deepEqual(Ink.simplify(path,p).map(({u,v})=>[u,v]),[[0,0],[50,50],[100,0]]);
  const wave=path.map(o=>({...o,v:o.u%2?100:0}));
  const reduced=Ink.simplify(wave,p,7);
  assert.equal(reduced.length,7);
  assert.deepEqual(reduced[0],{...wave[0],lift:false});
  assert.deepEqual(reduced.at(-1),{...wave.at(-1),lift:false});
  assert.deepEqual(Ink.simplify(path,p,1),[]);
});

test('pen-up travel consumes no stroke progress and dashes preserve the partial endpoint',()=>{
  const p=params({areaWidth:100,areaHeight:100,cap:'butt',lineWidth:8,dash:8,gap:4,dashOffset:-5,
    nodes:[{u:0,v:0},{u:25,v:0},{u:0,v:100,lift:true},{u:75,v:100}]});
  const commands=draw({...p,progress:50});
  assert.deepEqual(op(commands,'moveTo'),[['moveTo',-50,-50],['moveTo',-50,50]]);
  assert.deepEqual(op(commands,'lineTo'),[['lineTo',-25,-50],['lineTo',-25,50]]);
  assert.deepEqual(op(commands,'stroke'),[['stroke',p.stroke,8,'butt',-5]]);
  assert.deepEqual(op(commands,'setLineDash'),[['setLineDash',[8,4]]]);
  assert.equal(op(draw({...p,progress:0}),'stroke').length,0);
  assert.equal(op(draw({...p,progress:25}),'moveTo').length,1);
  assert.equal(op(draw({...p,progress:100}),'lineTo').at(-1)[1],25);
});

test('hand-drawn texture, curves and animated jitter are reproducible on seek',()=>{
  const p=params({closed:true,smooth:true,jitter:8,grain:80,fill:'solid',flicker:3});
  const first=draw(p,1.1);
  assert.deepEqual(first,draw(p,1.2));
  assert.notDeepEqual(first,draw(p,2.5));
  assert.deepEqual(first,draw(p,1.1));
  assert.equal(op(first,'clip').length,1);
  const plain=params({smooth:false});
  assert.ok(op(draw({...plain,smooth:true}),'lineTo').length>op(draw(plain),'lineTo').length);
  const before=draw(plain);
  plain.nodes[1].u=92;
  assert.notDeepEqual(draw(plain),before);
  const huge=params({nodes:Array.from({length:512},(_,i)=>({u:i%2?100:0,v:i%100})),
    jitter:5,dash:.1,gap:.1,areaWidth:3840,areaHeight:2160});
  const log=draw(huge);
  assert.ok(op(log,'lineTo').length<=4096);
  assert.ok(op(log,'setLineDash')[0][1][0]>.1);
});

test('invalid input is rejected or clamped and package round-trip preserves drawing and tracks',async()=>{
  for(const nodes of [[{}],Array(513).fill({}),[{},null]])assert.throws(()=>params({nodes}),/INVALID_DESIGN/);
  const raw=params({shape:'unknown',stroke:'url(bad)',nodes:[{u:-4,v:115,lift:'on',script:'x'},{}]});
  assert.equal(raw.shape,'path');assert.equal(raw.stroke,'#ffcc65');
  assert.deepEqual(raw.nodes[0],{u:0,v:100,lift:false});
  const keys=(a,b)=>[{at:0,value:a},{at:2,value:b}];
  const layer={type:'effect',effect:'paint',brush:{kind:'illustration',params:{nodes:[
    {u:1,v:5},{u:45,v:61},{u:52,v:75,lift:true},{u:90,v:16}]}},
    tracks:{'brush.params.progress':keys(0,100),'brush.params.stroke':keys('#000000','#ffffff')}};
  const design=D.normalize({version:1,event:'raid',tier:'r1',variant:0,duration:6,base:{visible:false},layers:[layer]});
  const db=id=>createStore(path.join(isolated.env.ELITESAND_DATA_DIR,id));
  const source=db('src'),{item}=source.save({name:'Drawing',design});
  const restored=db('dest').importPackage(await source.exportPackage(item.id)).item.design;
  assert.deepEqual(restored,design);
  const at=t=>D.poseAt(restored.layers[0],t,6).style.brush.params;
  const halfway=draw(at(1));
  assert.equal(at(1).progress,50);
  assert.equal(op(draw(at(0)),'stroke').length,0);
  assert.notDeepEqual(halfway,draw(at(2)));
  assert.deepEqual(halfway,draw(at(1)));
});

test('drawing controls are translated in all supported locales',()=>{
  for(const lang of B.languages){
    for(const k of ['canvas','style','texture','editor','pencil','redraw','insert','delete','undo',
      'apply','cancel','nodeHint','penHint','full']){
      assert.ok(I18n.catalogs[lang]['alertDesign.brush.ink.'+k]?.trim(),lang+' '+k);
    }
  }
});
