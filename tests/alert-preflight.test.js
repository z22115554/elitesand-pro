'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const D = require('../public/js/alert-design');
const P = require('../public/js/alert-preflight');

const design = patch => D.normalize({ version:1, event:'sub', tier:'sub', variant:0, duration:4, layers:[], ...patch });
const file = (n,ext) => String(n).repeat(64)+'.'+ext;

test('stress cases cover every event without modifying samples or exposing anonymous supporters', () => {
  for (const event of D.events) {
    const input=D.Events.message(event,D.Events.sample(event));
    const before=structuredClone(input);
    const cases=P.scenarios({event},input);
    assert.deepEqual(cases.sample,input);
    assert.equal(cases.long.name.length,60);
    assert.equal(cases.anonymous.name,'');
    assert.equal(cases.anonymous.anonymous,true);
    for (const list of ['entries','leaders']) {
      for (const row of cases.anonymous.live?.[list]||[]) assert(row.anonymous && !row.name);
    }
    assert.equal(D.values(cases.large).amount,'US$100,000,000.00');
    assert.equal(D.values(cases.large).count,9999999);
    assert.deepEqual(input,before);
  }
});

test('sampling includes a short text span and authored frame, stays bounded on long timelines', () => {
  const draft=design({ duration:12, layers:[{ type:'text', delay:6.2, end:6.4, frames:[{at:6.25}] }] });
  const times=P.times(draft,4.375);
  for (const t of [4.375,6.25,6.3]) assert(times.includes(t));
  const dense=design({ duration:300, layers:Array.from({length:80},(_,i)=>({ type:'text',frames:[{at:17+i}] })) });
  const result=P.times(dense,310);
  assert(result.length<=15);
  assert(result.every((t,i)=>t>=0 && t<300 && (!i || t>result[i-1])));
});

test('font and media references jump to the owning layer, component instance or audio track', () => {
  const draft=design({
    sound:{ enabled:false }, portrait:file(1,'png'),
    audio:[{ delay:2, asset:file(2,'ogg') }],
    layers:[{type:'text',fontAsset:file(3,'woff2')},{type:'text',systemFont:'Test Family'},
      {type:'effect',effect:'component',component:42,delay:1,speed:2}],
    components:[{ id:42, duration:3, layers:[{ type:'video',asset:file(4,'webm'),delay:2 }] }],
  });
  const rows=P.resources(draft);
  assert.deepEqual(rows.filter(v=>v.asset).map(v=>v.asset).sort(), D.assets(draft).sort());
  const video=rows.find(v=>v.kind==='video');
  assert.equal(video.key,2);
  assert.equal(video.at,2);
  assert.equal(rows.find(v=>v.kind==='system').key,1);
  const track=rows.find(v=>v.kind==='audio');
  assert.equal(track.track,1);
  assert.equal(track.tab,'audio');
  assert.equal(track.at,2);
});

test('sound estimates follow the player gain function, clip lengths, offsets, fades and mute', () => {
  const draft=design({sound:{ volume:90, offset:1 },audio:[
    {source:'sub:1',volume:90,delay:1,end:3}, {volume:100,enabled:false},
  ]});
  assert.equal(P.mix(draft,[2,4],70).overlap,null);
  assert.equal(P.mix(draft,[3,4],0).peak,null);
  assert.equal(P.mix(draft,[3,4],70).peak.sum,1.26);
  assert.deepEqual(P.mix(draft,[3,4],70).overlap.ids,[0,1]);
  assert.equal(P.mix(draft,[3,4],70,8).overlap,null,'stock track follows template speed');
  draft.sound.loop=true;
  assert(P.mix(draft,[2,4],70).overlap);
  const fade=design({sound:{ end:2,fadeOut:2 },audio:[{fadeIn:2,end:2}]});
  assert(P.mix(fade).peak.sum<=1.00001);
  const keyed=design({sound:{volume:100,envelope:[{at:0,value:0},{at:2,value:0},{at:3,value:60}]}});
  assert.equal(P.mix(keyed).peak.sum,.6);
});

test('layout uses the visible width, actual font size and rendered ellipsis', () => {
  const item={ l:{h:80}, layout:{h:54,rows:[{ width:302, runs:[{ text:'Example',x:20,height:45 }] }]},
    inset:2, dx:3, depth:4, width:300 };
  const measured=P.textBounds(item);
  assert.equal(measured.w,309);
  assert.equal(measured.size,45);
  assert.equal(measured.overflow,true);
  item.layout.truncated=true;
  item.layout.rows[0].width=100;
  assert(P.textBounds(item).truncated);
  assert(!P.textBounds(item).overflow);
  item.layout.rows[0].runs[0].text='  ';
  assert.equal(P.textBounds(item),null);
});

test('OBS projections respect parent clipping, camera rotation, hidden layers and resolution', () => {
  const box={left:0,top:0,w:40,h:20,size:18};
  const whole={x:0,y:0,scale:1,angle:0,alpha:1};
  const label={ l:{ w:40,h:20 }, p:{...whole,x:20,y:10} };
  const frame={ l:{type:'effect',effect:'frame',shape:'ellipse',w:200,h:200,flipX:true},
    p:{...whole,x:960,y:540,angle:90} };
  const root=[1920,1080];
  const result=P.project(box,[label,frame],whole,root);
  assert(result.clipped);
  assert.equal(result.w,20);
  assert.equal(result.h,40);
  assert(!result.outside);
  assert.equal(P.project(box,[label,frame],whole,[1280,720]).size,12);
  assert.equal(P.project(box,[label,frame],whole,[3840,2160]).size,36);
  assert(P.project(box,[label,frame],{...whole,x:1200},root).outside);
  frame.l.shape='none';
  assert.equal(P.project(box,[label,frame],whole,root).clipped,false);
  label.p.alpha=0;
  assert.equal(P.project(box,[label,frame],whole,root),null);
  assert.equal(P.intersection(box,{...box,left:20}),.5);
  assert.equal(P.intersection(box,{...box,top:20}),0);
});

test('repeated samples report the first actionable time without merging different layers or tracks', () => {
  const report=P.issues();
  report.add('overflow',{key:0,at:2});
  report.add('overflow',{key:0,at:3});
  report.add('overflow',{key:1,at:1});
  report.add('soundMissing',{key:'base',at:2,track:0},'',3);
  report.add('soundMissing',{key:'base',at:2,track:1},'',3);
  assert.deepEqual(report.list().map(row=>[row.key,row.track,row.at]),[
    ['base',0,2],['base',1,2],[1,undefined,1],[0,undefined,2],
  ]);
});
