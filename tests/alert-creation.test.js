'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const D=require('../public/js/alert-design');
const A=require('../public/js/alert-creation');
const E=require('../public/js/alert-edits');
const text=(layer={})=>({type:'text',text:'{name}',x:200,y:240,w:80,h:80,...layer});
function project(layers,other={}){
  return D.normalize({version:1,event:'gift',tier:'g1',variant:0,base:{visible:false},duration:4,layers,...other});
}
const restore=d=>D.normalize(JSON.parse(JSON.stringify(d)));
const pose=(d,index,time,values={})=>D.poseAt(d.layers[index],time,d.duration,D.resolveCues(d,values));
const path={start:.3,span:1,points:[[0,0],[40,40],[70,10],[60,70]]};

test('batch binding updates the shared dial, not the individual design values',()=>{
  const d=project([text(),text({opacity:72})]);
  A.bind(d,[0,1],{index:3,name:'Emphasis',target:'opacity',min:10,max:90,value:25});
  const resumed=restore(d);
  assert.deepEqual(resumed.layers.map((_,i)=>pose(resumed,i,1).alpha),[.3,.3]);
  resumed.dials[3].value=75;
  assert.deepEqual(resumed.layers.map((_,i)=>pose(resumed,i,1).alpha),[.7,.7]);
  A.bind(resumed,[1],{index:3,target:'opacity',unlink:true});
  assert.equal(pose(resumed,1,1).alpha,.72);
  assert.equal(pose(resumed,0,1).alpha,.7);
});

test('motion preset survives file exchange, respects target start and offsets absolute position tracks',()=>{
  const d=project([text({frames:[{at:.7,turn:75}],path,tracks:{x:[{at:.4,value:230}]}}),text({x:700,delay:.55,text:'Keep'})]);
  const data=A.motion(d.layers[0],d.duration);
  const file=A.parse(JSON.parse(JSON.stringify(A.packet('motion','Motion',data))),'motion');
  A.applyMotion(d,[1],file.data);
  const l=restore(d).layers[1];
  assert.equal(l.text,'Keep');
  assert.equal(l.delay,.55);
  assert.equal(l.frames[0].at,1.25);
  assert.equal(l.path.start,.85);
  assert.equal(l.tracks.x[0].at,.95);
  assert.equal(l.tracks.x[0].value,730);
  assert.equal(d.layers[0].tracks.x[0].value,230);
  assert.throws(()=>A.parse(file,'clip'));
});

test('stagger shifts each selected hierarchy once including paths, frames and independent tracks',()=>{
  const d=project([text(),{type:'effect',effect:'group',group:4},
    text({inside:4,path,frames:[{at:4,turn:9}],tracks:{x:[{at:1,value:8}]}})]);
  A.stagger(d,[0,1,2],.5,'forward');
  const copy=restore(d);
  assert.equal(copy.duration,4.5);
  assert.deepEqual(copy.layers.map(l=>l.delay),[0,.5,.5]);
  assert.equal(copy.layers[2].frames[0].at,4.5);
  assert.equal(copy.layers[2].tracks.x[0].at,1.5);
  assert.equal(copy.layers[2].path.start,.8);
  assert.throws(()=>A.stagger(project([text(),text({end:300})],{duration:300}),[0,1],1,'forward'),/duration/);
});

test('delayed follow and look-at are seekable, reject cycles, and detach on source loss',()=>{
  const d=project([text({frames:[{at:0,curve:'linear'},{at:2,dx:240,zoom:200,turn:90}]}),text({x:500}),text({x:320,y:140})]);
  A.follow(d,[1],0,{mode:'offset',lag:.25,rotate:true,scale:true,hide:true});
  A.follow(d,[2],0,{mode:'aim'});
  const copy=restore(d);
  const p=pose(copy,1,1.25);
  assert.equal(p.x,620);assert.equal(p.scale,1.5);assert.equal(p.angle,45);
  assert.equal(pose(copy,1,0),null);
  assert.equal(pose(copy,2,1).angle,90);
  assert.deepEqual(pose(copy,1,1.25),p);
  assert.throws(()=>A.follow(structuredClone(copy),[0],1,{mode:'pin'}),/cycle/);
  copy.layers.shift();
  assert.ok(!restore(copy).layers[0].follow);
});

test('value stages apply to event counts and formatted amounts; loops use layer-relative time',()=>{
  const l=text({delay:.4,frames:[{at:0,curve:'linear'},{at:4,dx:400}],
    stages:{field:'count',steps:[{min:10,from:1,to:2,mode:'loop'},{min:50,from:2,to:3,mode:'hold'}]}});
  const d=project([l]);
  assert.equal(pose(d,0,.4,{count:2}).x,240);
  assert.equal(pose(d,0,.4,{count:10}).x,340);
  assert.equal(pose(d,0,1.65,{count:25}).x,365);
  assert.equal(pose(d,0,.4,{count:60}).x,440);
  d.layers[0].stages.field='amount';
  assert.equal(pose(restore(d),0,.4,{amount:'NT$1,500'}).x,440);
  assert.throws(()=>project([text({stages:{field:'name',steps:[]}})]));
});

test('saved clips preserve links, avoid dial collisions and support reusable components',()=>{
  const d=project([text(),text({fitRule:{lines:2,minSize:16}})]);
  A.follow(d,[1],0,{mode:'pin'});
  A.bind(d,[0,1],{index:0,name:'Size',value:12,target:'groupScale',min:100,max:200});
  const data=A.capture(restore(d),[0,1]);
  const clip=A.parse(JSON.parse(JSON.stringify(A.packet('clip','Duet',data))),'clip');
  const dest=project([text({uid:1})],{dials:[{name:'Strength',value:80}]});
  const flat=A.insert(dest,clip.data,undefined,false,'Duet');
  assert.notEqual(flat.layers[1].uid,1);
  assert.equal(flat.layers[2].follow.source,flat.layers[1].uid);
  assert.equal(flat.layers[1].drivers[0].index,1);
  assert.equal(pose(flat,2,1).scale,1.12);
  assert.equal(flat.layers[2].fitRule.minSize,16);
  const linked=A.insert(dest,clip.data,undefined,true,'Duet');
  assert.equal(linked.components[0].layers[1].follow.source,linked.components[0].layers[0].uid);
  assert.equal(linked.layers[1].component,linked.components[0].id);
  const single=E.paste(project([text({uid:1})]),E.copy(d,[1]));
  assert.ok(!single.layers.at(-1).follow);
});

test('automatic layout uses real layer dimensions; media focus survives save and reload',()=>{
  const d=project([text({x:500}),{type:'effect',effect:'art',icon:'ship',w:160,h:80,x:900,fitRule:{mode:'cover',x:22,y:30}}]);
  A.arrange(d,[0,1],{axis:'x',gap:20,align:0});
  const [a,b]=restore(d).layers;
  assert.equal(b.x-a.x,140);assert.equal(a.y,b.y);
  assert.deepEqual(b.fitRule,{mode:'cover',x:22,y:30});
});

test('whole-page clips restore camera and independent sound tracks without replacing an existing project',()=>{
  const src=project([text()],{whole:{enter:'zoom'},camera:{frames:[{at:1,dx:30}]},
    sound:{asset:'a'.repeat(64)+'.ogg'},audio:[{asset:'b'.repeat(64)+'.wav',delay:.5}]});
  const data=A.capture(src,[0],null,true);
  const inserted=restore(A.insert(project([],{sound:{enabled:false}}),data));
  assert.deepEqual(inserted.camera,src.camera);
  assert.deepEqual(inserted.whole,src.whole);
  assert.deepEqual(inserted.sound,src.sound);
  assert.deepEqual(inserted.audio,src.audio);
  const scene=project([text()],{camera:{frames:[{at:1,dx:73}]}});
  const result=A.insert(structuredClone(scene),data);
  assert.deepEqual(result.camera,scene.camera);
  assert.deepEqual(result.sound,scene.sound);
  assert.deepEqual(result.audio,[src.sound,...src.audio]);
  assert.throws(()=>A.insert(scene,data,undefined,true,'Sound'),/flat/);
});
