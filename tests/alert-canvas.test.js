'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const C=require('../public/js/alert-canvas');
const G=require('../public/js/alert-geometry');
const D=require('../public/js/alert-design');
const E=require('../public/js/alert-edits');
const {catalogs}=require('../public/js/i18n');
const near=(a,b,tolerance=.0001)=>assert.ok(Math.abs(a-b)<=tolerance,a+' vs '+b);
const box=(x,y,w,h,angle=0)=>({x,y,w,h,angle});

test('projection and multi-selection use rotated bounds, including negative space',()=>{
  const tall=C.envelope(box(-40,100,80,20,90));
  near(tall.w,20);near(tall.h,80);
  near(tall.left,-50);near(tall.bottom,140);
  const a=C.union([tall,box(150,200,60,40)]);
  near(a.left,-50);near(a.right,180);near(a.top,60);near(a.bottom,220);
  near(a.x,65);near(a.y,140);
  assert.equal(C.union([]),null);
});

test('alignment and equal spacing respect visible widths and distances rather than center spacing',()=>{
  const items=[box(210,17,20,12),box(45,50,80,20),box(420,80,40,34),box(160,60,10,18,90)];
  const aligned=(cmd)=>C.arrange(items,cmd).map((d,i)=>C.envelope({...items[i],x:items[i].x+d.x,y:items[i].y+d.y}));
  const bounds=C.union(items);
  for(const [cmd,prop] of [['left','left'],['right','right'],['top','top'],['bottom','bottom'],['cx','x'],['cy','y']]){
    for(const v of aligned(cmd))near(v[prop],bounds[prop]);
  }
  for(const [axis,start,end] of [['x','left','right'],['y','top','bottom']]){
    const places=aligned(axis==='x'?'spaceX':'spaceY').sort((a,b)=>a[axis]-b[axis]);
    const step=places[1][start]-places[0][end];
    for(let i=2;i<places.length;i++)near(places[i][start]-places[i-1][end],step);
    near(places[0][start],bounds[start]);near(places.at(-1)[end],bounds[end]);
  }
  assert.deepEqual(C.arrange(items.slice(0,2),'spaceX'),[{x:0,y:0},{x:0,y:0}]);
});

test('snapping chooses the nearest guide independently for each axis, with a screen-space cutoff',()=>{
  const start=C.envelope(box(400,250,200,40));
  const targets={x:[0,960,1920,784,790],y:[0,540,1080,320]};
  const result=C.snap(start,targets,{x:287,y:288},6);
  assert.deepEqual(result,{move:{x:284,y:290},lines:{x:784,y:540}});
  const zoomed=C.snap(start,targets,{x:287,y:288},1);
  assert.deepEqual(zoomed,{move:{x:287,y:288},lines:{}});
});

test('rotated and reflected group coordinates round-trip and preserve the sign of a turn',()=>{
  const parent={w:540,h:240,angle:-35,scale:1.5,flipX:true};
  const other={w:300,h:180,angle:18,scale:.8,flipY:true};
  const map=C.mapping((x,y)=>G.vector(x,y,parent));
  assert.equal(map.sign,-1);
  const nested=C.mapping((x,y)=>{
    const p=G.vector(x,y,parent);return G.vector(p.x,p.y,other);
  });
  assert.equal(nested.sign,1);
  for(const m of [map,nested]){
    const local=m.local({x:200,y:-80}),out=m.world(local);
    near(out.x,200);near(out.y,-80);
  }
  assert.equal(C.mapping(()=>({x:0,y:0})),null);
});

test('moving an anchor changes the pivot without shifting a scaled or mirrored layer at the playhead',()=>{
  for(const angle of [-177,-30,0,90,153])for(const flipX of [true,false]){
    const original=D.layer({type:'text',text:'{name}',x:620,y:440,w:440,h:176,groupScale:160,
      angle,anchorX:61,anchorY:33,flipX,flipY:!flipX,frames:[{at:0,turn:35,zoom:130}]});
    const before=D.poseAt(original,1,5);
    const delta={x:114,y:-65}, change=C.shiftPivot(original,before,delta);
    const shifted=D.layer({...original,x:original.x+change.move.x,y:original.y+change.move.y,
      anchorX:change.anchorX,anchorY:change.anchorY});
    const after=D.poseAt(shifted,1,5);
    near(before.x,after.x);near(before.y,after.y);
    const a=C.pivot(original,before),b=C.pivot(shifted,after);
    near(b.offset.x-a.offset.x,delta.x,.01);near(b.offset.y-a.offset.y,delta.y,.01);
    assert.deepEqual(D.layer(shifted),shifted);
  }
});

test('all four scale handles can enlarge and shrink from an opposite point, without crossing zero',()=>{
  const pivot={x:800,y:250};
  for(const x of [1,-1])for(const y of [1,-1]){
    const p={x:pivot.x+60*x,y:pivot.y+30*y};
    near(C.distanceScale(pivot,p,{x:30*x,y:15*y}),1.5);
    near(C.distanceScale(pivot,p,{x:-30*x,y:-15*y}),.5);
    assert.ok(C.distanceScale(pivot,p,{x:-80*x,y:-60*y})>0);
  }
  assert.equal(C.turn(190),-170);assert.equal(C.turn(-190),170);
});

test('transforming selected roots avoids a second transform on a selected child and keeps animation keys',()=>{
  const design={layers:[D.layer({type:'effect',effect:'group',group:1,x:350,angle:5,groupScale:100}),
    D.layer({type:'text',text:'A',inside:1,angle:32,x:50}),
    D.layer({type:'text',text:'B',x:900,groupScale:120,tracks:{groupScale:[{at:1,value:140}]}})]};
  const original=structuredClone(design.layers);
  const {roots}=E.collect(design,[0,1,2]);
  assert.deepEqual(roots,[0,2]);
  const ratio=C.distanceScale({x:0,y:0},{x:40,y:20},{x:20,y:10});
  for(const i of roots)E.scale(design.layers[i],original[i],ratio);
  assert.equal(design.layers[0].groupScale,150);
  assert.deepEqual(design.layers[1],original[1]);
  assert.equal(design.layers[2].tracks.groupScale[0].value,210);
});

test('a group rotation shifts angle tracks without flattening complete turns',()=>{
  const old=D.layer({type:'text',text:'Key',angle:175,
    tracks:{angle:[{at:0,value:175},{at:1,value:535},{at:3,value:895}]}});
  const layer=structuredClone(old);
  C.rotateTracks(layer,old,20);
  assert.equal(layer.angle,-165);
  assert.deepEqual(layer.tracks.angle.map(k=>k.value),[195,555,915]);
  assert.deepEqual(old.tracks.angle.map(k=>k.value),[175,535,895]);
  assert.deepEqual(D.layer(layer),layer);
});

test('canvas commands have labels in all six languages',()=>{
  for(const locale of ['zh-TW','en','ja','ko','zh-CN','es']){
    for(const id of ['rulers','guideTip','clearGuides','snap','snapTip','resize','rotate','pivot','editText',
      'finish','cancel','menu','align','left','cx','right','top','cy','bottom','spaceX','spaceY','selection',
      'group','hide','pin','front','back','addText','origin']){
      assert.ok(catalogs[locale]['alertDesign.canvas.'+id]?.trim(),locale+' '+id);
    }
  }
});
