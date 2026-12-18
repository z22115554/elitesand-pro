'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const raw=fs.readFileSync(process.env.OBS_HIDE_SOURCE || path.join(__dirname,'../public/js/display.js'),'utf8');
const excerpt=(from,to)=>{const start=raw.indexOf(from),end=raw.indexOf(to,start+from.length);assert.ok(start>=0&&end>start,from);return raw.slice(start,end);};
const stateClause=/    if \(state\.emergencyHide && !isPreview\) \{\s*applyEmergencyHide\(\);\s*\} else \{\s*clearEmergencyHide\(\);\s*\}/g;
const snapshots=[...raw.matchAll(stateClause)];
assert.ok(snapshots.length>=1);
const source=[
 ...(raw.match(/^  let (?:metronomeEnabled|emergencyOverlayHidden)\b.*$/gm)||[]),
 // 前奏倒數現在預設關閉；這裡測的是「使用者打開倒數時，緊急隱藏蓋得住」
 'metronomeEnabled = true;',
 excerpt('  let animFrameId', '  // ─── Socket 事件處理'),
 excerpt('  function applyBackgroundSettings', '  // 排版模式拖動中'),
 excerpt('  function applyEmergencyHide', '  // ─── 羅馬化完成推播'),
 'function snapshot(state){'+snapshots[0][0]+'}',
].join('\n');
function node(){
 const set=new Set();
 return {set,style:{},textContent:'',classList:{add(...v){v.forEach(x=>set.add(x));},remove(...v){v.forEach(x=>set.delete(x));}}};
}
function fixture({isPreview=false,withBackground=true,currentOffsetMs=0,firstLine=10000}={}){
 const events=new Map(),body=node(),metronomeEl=node(),lyricsContainer=node(),obsProgressFill=node(),metronomeCountdown=node();
 const backgroundEl=withBackground?node():null;
 const counts={karaoke:0,section:0,raf:0};
 let time=9000;
 const box={isPreview,window:{},document:{body},SocketClient:{on:(event,handler)=>events.set(event,handler)},
  metronomeEl,metronomeCountdown,lyricsContainer,obsProgressFill,backgroundEl,
  lastDisplayBgOpacity:0.4,currentTrackData:{id:'a'},currentOffsetMs,isControllerPlaying:true,seekDriving:false,
  audioDuration:20,lastRafWall:0,performance:{now:()=>300},getSmoothTimeMs:()=>time,
  KaraokeEngine:{getFirstLineTime:()=>firstLine,getLyricsEndTime:()=>20000,update(){counts.karaoke++;}},
  applySectionAwareTemplate(){counts.section++;},requestAnimationFrame(){counts.raf++;},
  console:{warn(...args){throw Error(args.join(' '));}}
 };
 vm.runInNewContext(source,box);
 return {emit:(event)=>events.get(event)(),frame:(ms=9000)=>{time=ms;box.animationLoop();},
  snapshot:box.snapshot,background:box.applyBackgroundSettings,body,metronomeEl,metronomeCountdown,lyricsContainer,obsProgressFill,
  backgroundEl,counts,shown:()=>metronomeEl.set.has('metronome-visible')};
}
test('while emergency-hidden, a real animation frame cannot restore the metronome; unrelated frame work continues',()=>{
 const f=fixture();
 f.frame();assert.equal(f.shown(),true);
 f.emit('emergency:hide');assert.equal(f.shown(),false);
 f.frame(8500);f.frame(9600);
 assert.equal(f.shown(),false);
 assert.deepEqual(f.counts,{karaoke:3,section:3,raf:3});
 assert.equal(f.lyricsContainer.style.opacity,'0');assert.equal(f.obsProgressFill.style.opacity,'0');
 assert.equal(f.body.style.background,undefined); 
 f.emit('emergency:show');f.frame();assert.equal(f.shown(),true);
 assert.equal(f.lyricsContainer.style.opacity,'1');assert.equal(f.obsProgressFill.style.opacity,'');
});
test('hidden background updates remain hidden but the latest image, fit and opacity are restored on show',()=>{
 const f=fixture();
 f.background({displayBgImage:'start.jpg',displayBgOpacity:0.25,displayBgFit:'cover'});
 f.emit('emergency:hide');
 f.background({displayBgImage:'new image.jpg',displayBgOpacity:0.65,displayBgFit:'contain'});
 assert.equal(f.backgroundEl.style.opacity,'0');
 assert.equal(f.backgroundEl.style.backgroundImage,"url('/background/new%20image.jpg')");
 assert.equal(f.backgroundEl.style.backgroundSize,'contain');
 f.emit('emergency:show');assert.equal(f.backgroundEl.style.opacity,'0.65');
});
test('full state snapshots retain emergency hide until the server clears it',()=>{
 const f=fixture();
 f.snapshot({emergencyHide:true});
 f.background({displayBgOpacity:0.2});f.frame();
 assert.equal(f.shown(),false);assert.equal(f.backgroundEl.style.opacity,'0');
 f.snapshot({emergencyHide:false});f.frame();
 assert.equal(f.shown(),true);assert.equal(f.backgroundEl.style.opacity,'0.2');
});
test('preview still shows a marker, not a black or invisible overlay',()=>{
 const f=fixture({isPreview:true});
 f.frame();f.emit('emergency:hide');f.background({displayBgOpacity:0.7});f.frame();
 assert.equal(f.body.set.has('emergency-active'),true);
 assert.equal(f.shown(),true);assert.equal(f.backgroundEl.style.opacity,'0.7');
 assert.notEqual(f.lyricsContainer.style.opacity,'0');
 f.emit('emergency:show');assert.equal(f.body.set.has('emergency-active'),false);
});
test('hide and show keep working if the optional background is absent',()=>{
 const f=fixture({withBackground:false});
 f.emit('emergency:hide');f.background({displayBgOpacity:0.8});
 assert.equal(f.lyricsContainer.style.opacity,'0');
 f.emit('emergency:show');assert.equal(f.lyricsContainer.style.opacity,'1');
});

test('intro countdown follows the visible first line, not the unadjusted timestamp',()=>{
 for(const currentOffsetMs of [2500,-2500,0]){
  const f=fixture({currentOffsetMs});
  const onset=10000-currentOffsetMs;
  f.frame(onset-5001);assert.equal(f.shown(),false);
  f.frame(onset-5000);assert.equal(f.shown(),true);
  assert.equal(f.metronomeCountdown.textContent,'5');
  f.frame(onset-1);assert.equal(f.metronomeCountdown.textContent,'1');
  f.frame(onset);assert.equal(f.shown(),false);
 }
 const empty=fixture({currentOffsetMs:-2500,firstLine:-1});
 empty.frame(500);assert.equal(empty.shown(),false);
});
