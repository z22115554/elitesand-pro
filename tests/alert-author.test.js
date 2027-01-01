'use strict';
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const isolated = require('./helpers/isolated-data').createIsolatedDirs();
Object.assign(process.env, isolated.env);
after(isolated.cleanup);
const {createStore} = require('../server/services/alert-designs');
const A = require('../public/js/alert-author');
const D = require('../public/js/alert-design');

const field = (type,...targets) => ({type,label:type,targets:targets.map(([uid,key])=>({uid,key}))});
function project(event='follow') {
  const {tier,index:variant}=D.choices(event)[0];
  return D.normalize({
    version:1,event,tier,variant,duration:4,base:{visible:false},
    layers:[
      {type:'text',uid:11,text:'Hello',enter:'bounce',delay:.4,end:3.6,frames:[{at:2,dx:45}],
        size:30,color:'#102030',tracks:{
          size:[{at:0,value:30,curve:'smooth'},{at:2,value:70}],
          color:[{at:0,value:'#102030'},{at:2,value:'#334455'}],
        }},
      {type:'effect',effect:'paint',uid:12,brush:{kind:'label',params:{text:'Greeting'}}},
    ],
    sound:{delay:.5,envelope:[{at:1,value:80}]},
    author:{fields:[
      field('text',[11,'text'],[12,'brush.params.text']),
      field('number',[11,'size'],[12,'brush.params.size']),
      field('color',[11,'color'],[12,'brush.params.color']),
      field('duration',[0,'duration']),field('sound',[0,'sound']),
    ]},
  });
}

test('editable controls bind by layer id across every event, preserving motion and text variables',()=>{
  for (const event of D.events) {
    const d=project(event);
    const before=structuredClone(d);
    const [text,size,color,duration,sound]=d.author.fields;
    const draft=A.apply(d,[[text,'Welcome {name}'],[size,50],[color,'#203040'],[duration,8],[sound,'mute']]);
    assert.deepEqual(before,d);
    const edited=D.normalize(draft);
    const [l,paint]=edited.layers;
    assert.equal(l.text,'Welcome {name}');
    assert.equal(paint.brush.params.text,l.text);
    assert.equal(paint.brush.params.size,l.size);
    assert.equal(paint.brush.params.color,l.color);
    assert.equal(l.enter,'bounce');
    assert.equal(l.delay,.8);
    assert.equal(l.end,7.2);
    assert.equal(l.frames[0].at,4);
    assert.equal(l.frames[0].dx,45);
    assert.equal(l.tracks.size[0].curve,before.layers[0].tracks.size[0].curve);
    assert.deepEqual(l.tracks.size.map(f=>[f.at,f.value]),[[0,50],[4,90]]);
    assert.deepEqual(l.tracks.color.map(f=>[f.at,f.value]),[[0,'#203040'],[4,'#435465']]);
    assert.equal(edited.sound.enabled,false);
    assert.equal(edited.sound.delay,1);
    assert.equal(edited.sound.envelope[0].at,2);
    assert.deepEqual(edited.author,d.author);
    edited.layers.reverse();
    const reordered=A.apply(edited,[[text,'Again']]);
    assert.equal(reordered.layers[0].brush.params.text,'Again');
    assert.equal(reordered.layers[1].text,'Again');
    reordered.layers.pop();
    assert.deepEqual(D.normalize(reordered).author.fields[0].targets,[{uid:12,key:'brush.params.text'}]);
  }
});

test('import limits bindings to safe, compatible properties and rejects ambiguous definitions',()=>{
  const d=project();
  const read=fields=>D.normalize({...d,author:{fields}});
  for (const fields of [
    [field('text',[11,'constructor'])],[field('text',[11,'__proto__.x'])],
    [field('number',[11,'brush.params.toString.x'])],[field('image',[-1,'portrait'])],
    [field('number',[11,'size'],[11,'size'])],[field('executable',[0,'code'])],
    [...d.author.fields,field('duration',[0,'duration'])],Array(49).fill(field('text',[99,'text'])),
    [{...field('text',[11,'text']),label:'  '}],
  ]) assert.throws(()=>read(fields),/INVALID_DESIGN/);
  assert.equal(read([field('text',[11,'asset'],[0,'code'],[999,'text'])]).author,undefined);
  assert.throws(()=>D.normalize({...d,layers:[...d.layers,{type:'effect',effect:'art',warp:{mode:'wave'},uid:13}],
    author:{fields:[field('number',[11,'nameSize'],[13,'warp.speed'])]}}),/INVALID_DESIGN/);
  const [text,size,color,duration,sound]=d.author.fields;
  for(const edit of [[text,'x'.repeat(501)],[size,Infinity],[color,'url(file)'],[duration,-4],[sound,'../media']]){
    assert.throws(()=>A.apply(d,[edit]),/INVALID_DESIGN/);
  }
  assert.equal(D.normalize({...d,author:undefined}).author,undefined);
});

test('quick numeric fields can bind particle, warp and mask animation without changing the source',()=>{
  const d=D.normalize({...project(),layers:[
    {type:'effect',effect:'art',uid:71,warp:{mode:'wave',strength:20},
      tracks:{'warp.strength':[{at:1,value:30}]},
      mask:{shape:'rect',points:[[0,0],[50,50]],frames:[{at:2,points:[[10,10],[80,80]]}]}},
    {type:'effect',effect:'particles',uid:72,particles:{wind:40},tracks:{'particles.wind':[{at:2,value:60}]}},
  ],author:{fields:[
    field('number',[71,'warp.strength'],[72,'particles.wind']),field('duration',[0,'duration']),
  ]}});
  const [strength,duration]=d.author.fields;
  const result=D.normalize(A.apply(d,[[strength,65.5],[duration,6]]));
  assert.equal(result.layers[0].warp.strength,65.5);
  assert.equal(result.layers[1].particles.wind,65.5);
  assert.equal(result.layers[0].tracks['warp.strength'][0].value,75.5);
  assert.equal(result.layers[1].tracks['particles.wind'][0].value,85.5);
  assert.equal(result.layers[0].mask.frames[0].at,3);
  assert.equal(d.layers[0].mask.frames[0].at,2);
});

test('character, font and sound bindings survive a real package round trip on the same motif', async()=>{
  const library = name => createStore(path.join(isolated.env.ELITESAND_DATA_DIR,name));
  const source=library('source');
  const media=name=>source.upload(fs.readFileSync(path.join(__dirname,'../public',name))).asset;
  const image=media('img/live-stage/guide/obs-tools.png');
  const face=media('fonts/ibm-plex-sans-latin-400-normal.woff2');
  const audio=media('alert-show/sfx/sub_0.ogg');
  const draft=D.normalize({...project(),layers:[
    {type:'effect',effect:'paint',uid:3,brush:{kind:'motif',params:{pattern:'vBubble-sub',slot:'heading'}}},
    {type:'effect',effect:'particles',uid:4},
  ],author:{fields:[
    field('character',[3,'asset'],[4,'asset']),field('font',[3,'font']),field('sound',[0,'sound']),
  ]}});
  const [art,font,sound]=draft.author.fields;
  const design=A.apply(draft,[[art,image],[font,face],[sound,audio]]);
  const {item}=source.save({name:'Shared artwork',design});
  const target=library('target');
  const restored=target.importPackage(await source.exportPackage(item.id)).item;
  assert.deepEqual(restored.design,item.design);
  assert.deepEqual(restored.design.author,draft.author);
  assert.deepEqual(D.assets(restored.design).sort(),[image,face,audio].sort());
  assert.equal(restored.design.layers[0].brush.params.icon,'custom');
  assert.equal(restored.design.layers[1].particles.kind,'image');
  assert.ok(await target.exportPackage(restored.id));
});
