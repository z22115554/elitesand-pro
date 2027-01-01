'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const D = require('../public/js/alert-design');
const Mask = require('../public/js/alert-mask');
const catalogs = require('../public/js/i18n').catalogs;

const box = [[8,12],[84,92]];
const other = [[28,22],[94,72]];
const rectangle = {shape:'rect', points:box, feather:7, invert:true};
const keys = [
  {at:0, points:box, feather:5, curve:'bezier', handles:[.3,.8,.5,.9]},
  {at:2, points:other, feather:25, curve:'hold'},
  {at:3, points:box, feather:12},
];

test('masks survive template and shared component serialization without changing unmasked layers', () => {
  const mask = {...rectangle,frames:keys};
  const shape = {type:'effect',effect:'shape',mask};
  const brush = {type:'effect',effect:'paint',brush:{kind:'word'},mask};
  const project = D.normalize({version:1,event:'gift',tier:'g1',variant:0,duration:6,
    base:{visible:false},layers:[shape,brush,{type:'text',text:'unchanged'}],
    components:[{id:1,name:'Test',duration:2,layers:[shape]}]});
  assert.deepEqual(project.layers[0].mask,Mask.normalize(mask,6));
  assert.deepEqual(project.layers[1].mask,project.layers[0].mask);
  assert.ok(!Object.hasOwn(project.layers[2],'mask'));
  assert.deepEqual(project.components[0].layers[0].mask.frames.map(k=>k.at),[0,2]);
  assert.deepEqual(D.normalize(JSON.parse(JSON.stringify(project))),project);
});

test('shape and feather share timing, hold and Bézier easing, including backwards seeks', () => {
  const mask=Mask.normalize({...rectangle,shape:'ellipse',frames:keys},5);
  const at=t=>Mask.sample(mask,t,D.ease);
  const before=structuredClone(mask);
  assert.deepEqual(at(2.5).points,other);
  assert.equal(at(3).feather,12);
  assert.deepEqual(at(-1).points,box);
  const k=D.ease('bezier',.5,keys[0].handles);
  const mid=at(1);
  assert.equal(mid.points[0][0],8+20*k);
  assert.equal(mid.feather,5+20*k);
  assert.deepEqual(at(2),mask.frames[1]);
  assert.deepEqual(at(1),mid);
  assert.deepEqual(mask,before);
});

test('polygon paths retain point correspondence, clamp coordinates and reject malformed geometry', () => {
  const triangle={shape:'poly',points:[[0,-1],[150,10],[54,92]],feather:400};
  const mask=Mask.normalize({...triangle,frames:[{...triangle,at:1.199},{...triangle,at:1.2,feather:8}]});
  assert.deepEqual(mask.points,[[0,0],[100,10],[54,92]]);
  assert.equal(mask.feather,50);
  assert.equal(mask.frames.length,1);
  assert.equal(mask.frames[0].feather,8);
  for(const raw of [
    null,{}, {...triangle,shape:'url(foo)'}, {...triangle,points:box},
    {...triangle,points:Array(21).fill([0,0])}, {...rectangle,points:[[0,0],[null,2]]},
    {...rectangle,frames:[{at:1,points:triangle.points}]}, {...rectangle,frames:Array(501).fill(keys[0])},
    {...rectangle,frames:[{...keys[0],handles:['bad']}]}, {...rectangle,frames:[{...keys[0],at:Infinity}]},
  ])assert.throws(()=>Mask.normalize(raw),/INVALID_DESIGN/);
});

test('the mask and motion inspectors have all supported languages', () => {
  const ids=Object.keys(catalogs['zh-TW']).filter(k=>/^alertDesign\.(mask|curves)\./.test(k));
  for(const id of ['mask.title','mask.invert','mask.feather','curves.search','curves.velocity','curves.presets'])
    assert.ok(ids.includes('alertDesign.'+id));
  for(const lang of ['zh-TW','en','ja','ko','zh-CN','es'])
    for(const id of ids)assert.ok(catalogs[lang][id]?.trim(),lang+' '+id);
});
