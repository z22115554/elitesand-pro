'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const D=require('../public/js/alert-design');
const M=require('../public/js/alert-motion');
const base={version:1,tier:'sub',event:'sub',variant:0,duration:5,layers:[{type:'text',text:'Name'}]};
test('markers and organization survive the project format without adding editor state to an old design',()=>{
  const clean=D.normalize(base);
  assert.ok(!('markers' in clean)&&!('folder' in clean.layers[0]));
  const input={...clean,markers:[{at:6,label:'Outro'},{at:-1,label:'Intro'},null,{at:2,label:'x'.repeat(80)}],
    layers:[{...clean.layers[0],folder:'  credits  ',tracks:{groupScale:[{at:1,value:100},{at:3,value:200}]}}]};
  const d=D.normalize(input);
  assert.deepEqual(d.markers.map(m=>m.at),[0,2,5]);
  assert.equal(d.markers[1].label.length,48);
  assert.equal(d.layers[0].folder,'credits');
  assert.deepEqual(D.normalize(JSON.parse(JSON.stringify(d))),d);
  assert.equal(D.normalize({...clean,markers:Array(300).fill({at:1})}).markers.length,128);
});
test('starting halfway respects clip delay, offset, default speed, loop wrap and ended clips',()=>{
  const played=[];
  class Audio{
    constructor(){this.duration=4;this.playbackRate=1;}
    play(){played.push(this.currentTime);return Promise.resolve();}
    pause(){}
  }
  const window={AlertDesign:D,AlertMotion:M};
  vm.runInNewContext(fs.readFileSync(require.resolve('../public/alert-show/design-composition'),'utf8'),{window,Audio});
  const asset='a'.repeat(64)+'.wav';
  const design=D.normalize({...base,audio:[{asset,delay:1,offset:1},{asset,delay:0,offset:2,loop:true},{asset,offset:2},{asset,delay:4}]});
  const tick=window.AlertComposition.soundtrack({design,message:{volume:1,previewStart:3},media:id=>id,fail:assert.fail,onStop(){}});
  tick(3,2.5);
  assert.deepEqual(played,[1.5,3,1]);
  tick(3.8,2.5);
  assert.equal(played.length,3);
});

test('new timeline defaults respect existing custom keys without discarding unrelated shortcuts',()=>{
  const window={addEventListener(){},removeEventListener(){}};
  const saved={clone:['B'],clean:['M'],copy:['Mod+Alt+C']};
  const localStorage={getItem:()=>JSON.stringify(saved)};
  vm.runInNewContext(fs.readFileSync(require.resolve('../public/js/alert-shortcuts'),'utf8'),{window,localStorage,navigator:{platform:'Win32'}});
  const hotkeys=window.AlertShortcuts.create({},()=>{});
  assert.equal(hotkeys.lookup({key:'b'}),'clone');
  assert.equal(hotkeys.lookup({key:'m'}),'clean');
  assert.equal(hotkeys.lookup({key:'c',ctrlKey:true,altKey:true}),'copy');
  assert.equal(hotkeys.lookup({key:'n'}),'workOut');
  assert.equal(hotkeys.lookup({key:'k',metaKey:true}),'palette');
  assert.equal(hotkeys.hint('workIn'),'');
  hotkeys.destroy();
});
test('native pieces, card layers and nested scenes keep editable scale, pivot and markers',()=>{
  const layout={groupScale:175,anchorX:35,anchorY:70};
  const d=D.normalize({...base,pieces:{plate:layout},lineBox:layout,
    components:[{id:1,name:'Title',duration:2,layers:base.layers,markers:[{at:1,label:'Change'}]}]});
  const again=D.normalize(JSON.parse(JSON.stringify(d)));
  assert.deepEqual(again.components[0].markers,[{at:1,label:'Change'}]);
  for(const l of [again.pieces.plate,again.lineBox]){
    assert.equal(l.groupScale,175);assert.equal(l.anchorX,35);assert.equal(l.anchorY,70);
  }
});
