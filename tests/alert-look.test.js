'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const D = require('../public/js/alert-design');
const Look = require('../public/js/alert-look');

function load(file, context) {
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/alert-show', file), 'utf8'), context);
}

test('motion presets produce editable, bounded frames for arbitrary layers and cut lengths', () => {
  for (const id of D.motionPresets) {
    for (const [a,b] of [[0,300],[1.23,5.81],[2,2.01],[4,4]]) {
      const list = D.presetFrames(id,a,b,300);
      assert.ok(list.length >= 1 && list.length <= D.maxFrames);
      assert.ok(list.every((k,i)=>k.at>=a && k.at<=b && (!i || list[i-1].at<k.at)));
      const layer = D.layer({type:'text',text:'A',delay:a,end:b,frames:list});
      assert.deepEqual(layer.frames,list);
      const copy = JSON.parse(JSON.stringify(layer));
      copy.frames[0].turn = 23;
      assert.equal(D.frameAt(D.layer(copy),a).turn,23);
    }
  }
  for (const [id,key] of [['sway','turn'],['floatUpDown','dy'],['breathe','zoom'],['twinkle','alpha']]) {
    const frames=D.presetFrames(id,.4,5,5);
    assert.equal(frames[0][key],frames.at(-1)[key]);
    assert.notEqual(frames[0][key],frames[1][key]);
  }
  assert.throws(()=>D.presetFrames('unlisted',0,3,3));
});

test('appearance options are opt-in, bounded and do not admit paint URLs', () => {
  const text = D.layer({type:'text',text:'A'});
  for (const k of ['letters','gradient','grade','field']) assert.equal(Object.hasOwn(text,k),false);
  const styled = D.layer({...text, letters:{ fromX:4000, stagger:-2, unsupported:true }, gradient:{}, grade:{mask:'box'}});
  assert.equal(styled.letters.fromX,1200);
  assert.equal(styled.letters.stagger,0);
  assert.equal(styled.letters.progress,-1);
  assert.equal(styled.letters.unsupported,undefined);
  assert.deepEqual(D.layer(styled),styled);
  for (const bad of [
    {letters:'abc'}, {letters:{order:'unknown'}}, {letters:{wave:Infinity}}, {grade:{mask:'url(#x)'}},
    {grade:{wash:'currentColor'}}, {grade:{reverse:1}}, {gradient:{stops:[]}},
    {gradient:{stops:Array(9).fill({color:'#f0f0f0'})}},
    {gradient:{stops:[{color:'#abcdef'},{color:'url(https://invalid.example)'}]}}, {field:{}},
  ]) assert.throws(()=>D.layer({...text,...bad}),/INVALID_DESIGN/);
  assert.throws(()=>D.layer({type:'effect',effect:'particles',field:{bounds:'bogus'}}),/INVALID_DESIGN/);
});

test('stagger, arc, wave and manual progress follow the local clock in either direction', () => {
  const {letters:a} = D.layer({type:'text',letters:{duration:1,stagger:0.5,curve:'linear',
    fromX:80,fromY:0,spin:90,zoom:50,alpha:0,bend:50,wave:20,frequency:1,phase:90}});
  const pose = (t,i=0,b=a)=>Look.letter(b,t,i,3,i-1,200,D.ease);
  const sample = pose(0.25);
  assert.equal(sample.x,60);
  assert.equal(sample.y,20);
  assert.equal(sample.scale,0.625);
  assert.equal(sample.opacity,0.25);
  assert.ok(Math.abs(sample.angle-Math.PI/8)<1e-9);
  assert.equal(pose(0.25,1).opacity,0);
  assert.equal(pose(3,2).opacity,1);
  assert.deepEqual(pose(0.25),sample);
  assert.equal(pose(0.25,2,{...a,order:'reverse'}).opacity,0.25);
  assert.equal(pose(0.25,1,{...a,order:'center'}).opacity,0.25);
  assert.equal(pose(0.25,2,{...a,order:'edges'}).opacity,0.25);
  assert.equal(pose(0,1,{...a,progress:50}).opacity,0.5);
  assert.equal(pose(50,0,{...a,progress:0}).opacity,0);
});

test('text keeps graphemes together and reflows only for a changed layout or caption', () => {
  let measures=0, canvases=0;
  const draws=[];
  const ctx={
    globalAlpha:1, setTransform(){}, clearRect(){ draws.length=0; }, save(){}, restore(){this.globalAlpha=1;},
    translate(){}, rotate(){}, scale(){}, strokeText(){},
    measureText(s){ measures++; return {width: s.length*32}; },
    fillText(s){ draws.push([s,this.font,this.fillStyle]); },
  };
  const window={AlertDesign:D,AlertLook:Look,AlertFonts:{family:()=> 'Arial',weight:l=>l.weight,embolden:()=>0}};
  load('design-pieces.js',{window,document:{createElement(){canvases++;return {getContext:()=>ctx,style:{}};}}});
  const l=D.layer({type:'text',text:'A\u0301B {viewers}',countUp:2,size:80,letters:{progress:100},tracks:{
    'letters.progress':[{at:0,value:0},{at:2,value:100}],
    color:[{at:0,value:'#aa0000'},{at:2,value:'#0000aa'}],
  }});
  const sprite=window.AlertPieces.sprite(l,{viewers:21}).attach({replaceChildren(){}});
  const measured=measures;
  sprite.draw(D.poseAt(l,0,4));
  assert.equal(draws.length,0);
  sprite.draw(D.poseAt(l,2,4));
  assert.deepEqual(draws.map(d=>d[0]),['A\u0301','B','2','1']);
  assert.equal(draws[0][2],'#0000aa');
  sprite.draw(D.poseAt(l,0.5,4));
  assert.equal(measures,measured);
  assert.equal(draws[0][2],'#80002b');
  sprite.draw({elapsed:2,style:{...l,size:44,spacing:8}});
  assert.ok(measures>measured);
  assert.match(draws[0][1],/44px/);
  sprite.draw({elapsed:2,caption:'C'});
  assert.deepEqual(draws.map(d=>d[0]),['C']);
  assert.equal(canvases,1);
  const money=D.layer({type:'text',text:'{amount}',countUp:2,letters:{progress:100}});
  const receipt=window.AlertPieces.sprite(money,{amount:'NT$1,201'}).attach({replaceChildren(){}});
  const before=measures;
  receipt.draw(D.poseAt(money,1,4));
  assert.equal(draws.map(d=>d[0]).join(''),'NT$601');
  receipt.draw(D.poseAt(money,2,4));
  assert.equal(draws.map(d=>d[0]).join(''),'NT$1,201');
  assert.equal(measures,before);
});

test('a rotated multi-stop fill reaches both sides and follows its color tracks', () => {
  const l=D.layer({type:'effect',effect:'shape',gradient:{angle:0,stops:[
    {at:0,color:'#ffff00'},{at:30,color:'#000000'},{at:100,color:'#0000ff'}]},
    tracks:{'gradient.stops.1.color':[{at:0,value:'#000000'},{at:1,value:'#ffffff'}]}});
  const ctx={createLinearGradient(...args){return {args,stops:[],addColorStop(...p){this.stops.push(p);}};}};
  const ink=Look.gradient(ctx,D.poseAt(l,.5,3).style.gradient,0,0,200,100);
  assert.deepEqual(ink.args,[0,50,200,50]);
  assert.deepEqual(ink.stops,[[0,'#ffff00'],[.3,'#808080'],[1,'#0000ff']]);
  const vertical=Look.gradient(ctx,{...l.gradient,angle:90},0,0,200,100);
  assert.ok(Math.abs(vertical.args[1])<1e-8 && Math.abs(vertical.args[3]-100)<1e-8);
});

test('particles seek exactly through force fields, bounded rebounds and short trails', () => {
  const window={};
  load('design-effects.js',{window,R:()=>.5,Path2D:class {arc(){}},
    clamp:(n,lo=0,hi=1)=>Math.min(hi,Math.max(lo,n))});
  const l=D.layer({type:'effect',effect:'particles',count:1,w:200,h:160,
    particles:{mode:'burst',kind:'disc',originX:50,originY:50,velocity:120,direction:0,gravity:0,life:3,
      size:10,sizeEnd:10,spin:0,fade:0},field:{pull:0,vortex:0,bounds:'box',bounce:100,trail:.45,drag:0}});
  function draw(t,style) {
    const trail=[];
    let x,y;
    const ctx={globalAlpha:1,save(){},restore(){},rotate(){},scale(){},fill(){},stroke(){},
      beginPath(){},moveTo(){},lineTo(a,b){trail.push([a,b]);},translate(a,b){x=a;y=b;},
      createLinearGradient(){return {addColorStop(){}};}};
    window.AlertEffects.paint(ctx,l,{},t,{style});
    return {x,y,trail};
  }
  const at=draw(.95);
  assert.ok(Math.abs(at.x-176)<1e-7);
  assert.ok(at.trail.length>1 && at.trail.length<=16);
  assert.ok(draw(2.8).x<at.x);
  assert.deepEqual(draw(.95),at);
  const force=draw(.5,{...l,field:{...l.field,focusX:0,focusY:50,pull:300,vortex:100}});
  assert.ok(force.x<draw(.5).x && force.y>80);
  const old=draw(.5,{...l,field:undefined});
  assert.deepEqual(old,{x:160,y:80,trail:[]});
});

test('local grade and inverted masks restore the original layer on seek and stop', () => {
  const window={};
  load('design-stack.js',{window});
  const box={style:{filter:'brightness(85%)',maskImage:'none',maskComposite:'add'}};
  const l=D.layer({type:'effect',effect:'group',grade:{mask:'box',contrast:140,invert:30}});
  const stack=window.AlertStack.create(box,l);
  stack.update({},1);
  assert.match(box.style.maskImage,/linear-gradient/);
  assert.equal(box.style.maskComposite,'intersect');
  assert.equal(box.style.filter,'brightness(85%) contrast(140%) invert(30%)');
  stack.update({style:{...l,grade:{...l.grade,reverse:true,mask:'ellipse'}}},2);
  assert.match(box.style.maskImage,/radial-gradient/);
  assert.equal(box.style.maskComposite,'add');
  stack.update(null,0);
  assert.deepEqual(box.style,{filter:'brightness(85%)',maskImage:'none',maskComposite:'add'});
  stack.update({},1);
  stack.stop();
  assert.deepEqual(box.style,{filter:'brightness(85%)',maskImage:'none',maskComposite:'add'});
});

test('the renderer updates all 32 effect slots in place and clears their SVG on stop', () => {
  class Node {
    constructor() { this.children=[]; this.style={filter:''}; this.attrs={}; }
    appendChild(node) { node.parentElement=this; this.children.push(node); }
    replaceChildren() { this.children=[]; }
    getAttribute(k) { return this.attrs[k]; }
    setAttribute(k,v) { this.attrs[k]=String(v); }
    remove() { this.parentElement.children.splice(this.parentElement.children.indexOf(this),1); }
  }
  const window={}, document={body:new Node(),createElementNS:()=>new Node()};
  load('design-stack.js',{window,document});
  const slots=Array.from({length:32},()=>({kind:'brightness',amount:103}));
  const l=D.layer({type:'effect',effect:'shape',stack:slots,
    tracks:{'stack.31.amount':[{at:0,value:110},{at:2,value:170}]}});
  assert.throws(()=>D.layer({...l,stack:[...slots,slots[0]]}),/INVALID_DESIGN/);
  const box=new Node(), stack=window.AlertStack.create(box,l);
  const draw=t=>stack.update(D.poseAt(l,t,3),t);
  draw(0);
  const filter=document.body.children[0].children[0].children[0];
  assert.equal(filter.children.length,32);
  const channel=filter.children[31].children[0];
  assert.equal(channel.attrs.slope,'1.1');
  draw(1);
  assert.equal(filter.children[31].children[0],channel);
  assert.equal(channel.attrs.slope,'1.4');
  draw(0);
  assert.equal(channel.attrs.slope,'1.1');
  stack.stop();
  assert.equal(document.body.children.length,0);
  assert.equal(box.style.filter,'');
});
