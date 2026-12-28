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
 ...(raw.match(/^  let (?:metronomeEnabled|emergencyOverlayHidden|missedEmergencyShow)\b.*$/gm)||[]),
 // 前奏倒數現在預設關閉；這裡測的是「使用者打開倒數時，緊急隱藏蓋得住」
 'metronomeEnabled = true;',
 excerpt('  let animFrameId', '  // ─── Socket 事件處理'),
 excerpt('  function applyBackgroundSettings', '  // 排版模式拖動中'),
 excerpt('  function applyEmergencyHide', '  // ─── 羅馬化完成推播'),
 excerpt("  SocketClient.on('play:toggle'", '  // 播放清單播完'),
 excerpt("  SocketClient.on('metronome:update'", '  // ─── 啟動動畫迴圈'),
 'function snapshot(state){'+snapshots[0][0]+'}',
].join('\n');
function node(){
 const set=new Set();
 return {set,style:{},textContent:'',classList:{add(...v){v.forEach(x=>set.add(x));},remove(...v){v.forEach(x=>set.delete(x));}}};
}
function fixture({isPreview=false,withBackground=true,withCountdown=true,currentOffsetMs=0,firstLine=10000}={}){
 const events=new Map(),body=node(),metronomeEl=withCountdown?node():null,lyricsContainer=node(),obsProgressFill=node(),metronomeCountdown=node();
 const backgroundEl=withBackground?node():null;
 const counts={karaoke:0,raf:0};
 let time=9000;
 const box={isPreview,window:{},document:{body},SocketClient:{on:(event,handler)=>events.set(event,handler)},
  metronomeEl,metronomeCountdown,lyricsContainer,obsProgressFill,backgroundEl,
  lastDisplayBgOpacity:0.4,currentTrackData:{id:'a'},currentOffsetMs,isControllerPlaying:true,seekDriving:false,
  audioDuration:20,currentPlaybackRate:1,lastRafWall:0,syncTimeMs:0,lastSyncTimestamp:0,previewSampleActive:false,isBackLayer:false,isSpoutBack:false,performance:{now:()=>300},getSmoothTimeMs:()=>time,
  KaraokeEngine:{getFirstLineTime:()=>firstLine,getLyricsEndTime:()=>20000,getLyrics:()=>[{time:firstLine,text:'Synthetic lyric'}],
    setOffset(){},loadLyrics(){},update(){counts.karaoke++;}},
  syncTrackLabelDataset(){},syncTrackMetaDataset(){},
  requestAnimationFrame(){counts.raf++;},
  console:{log(){},warn(...args){throw Error(args.join(' '));}}
 };
 box.setPlayerTime=ms=>{box.syncTimeMs=ms;box.lastSyncTimestamp=300;time=ms;};
 vm.runInNewContext(source,box);
 return {emit:(event,data)=>events.get(event)(data),frame:(ms=9000)=>{time=ms;box.animationLoop();},
  snapshot:box.snapshot,background:box.applyBackgroundSettings,body,metronomeEl,metronomeCountdown,lyricsContainer,obsProgressFill,
  backgroundEl,counts,
  playing:()=>box.isControllerPlaying,timeMs:()=>box.syncTimeMs,currentEntry:()=>box.currentTrackData?.entryId,
  shown:()=>!!metronomeEl?.set.has('metronome-visible')};
}
function emergencyControl(file) {
 const code=fs.readFileSync(path.join(__dirname,'../public/js',file),'utf8');
 const start=code.indexOf('  function renderEmergencyButton()');
 const click=code.indexOf("dom.btnEmergency.addEventListener('click'",start);
 const end=code.indexOf('\n  });',click);
 assert.ok(start>=0 && click>start && end>click);
 const events=new Map(),button=node(),sent=[];
 let online=true;
 button.classList.toggle=(key,on)=>on?button.set.add(key):button.set.delete(key);
 button.setAttribute=(key,value)=>{button[key]=value;};
 button.addEventListener=(key,handler)=>{button[key]=handler;};
 const SocketClient={
  on:(key,handler)=>events.set(key,handler),
  send(event){ if(!online)return false; sent.push(event); return true; },
 };
 vm.runInNewContext('let isEmergencyHidden=false;\n'+code.slice(start,end+'\n  });'.length),
  {dom:{btnEmergency:button},window:{I18n:{t:key=>key}},SocketClient});
 return {button,sent,emit:event=>events.get(event)(),connect:value=>{online=value;}};
}
test('desktop follows emergency broadcasts without echoing them, then asks for the opposite action',()=>{
 const {button,sent,emit}=emergencyControl('app.js');
 emit('emergency:hide');
 assert.equal(button['aria-pressed'],'true');
 assert.equal(button.textContent,'home.emergencyActive');
 assert.deepEqual(sent,[]);
 button.click();
 assert.deepEqual(sent,['emergency:show']);
 emit('emergency:show');
 assert.equal(button['aria-pressed'],'false');
 assert.equal(button.textContent,'home.emergency');
 button.click();
 assert.deepEqual(sent,['emergency:show','emergency:hide']);
});
for(const name of ['app.js','controller.js'])test(name+': known unsent hide or restore does not flip the next action',()=>{
 const {button,sent,connect}=emergencyControl(name);
 connect(false);button.click();
 assert.equal(button.set.has('active'),false);
 connect(true);button.click();
 assert.equal(button.set.has('active'),true);
 connect(false);button.click();
 assert.equal(button['aria-pressed'],'true');
 connect(true);button.click();
 assert.equal(button['aria-pressed'],'false');
 assert.deepEqual(sent,['emergency:hide','emergency:show']);
});
test('while emergency-hidden, a real animation frame cannot restore the metronome; unrelated frame work continues',()=>{
 const f=fixture();
 f.frame();assert.equal(f.shown(),true);
 f.emit('emergency:hide');assert.equal(f.shown(),false);
 f.frame(8500);f.frame(9600);
 assert.equal(f.shown(),false);
 assert.deepEqual(f.counts,{karaoke:3,raf:3});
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

const countdownSnapshot = {
 currentTrack:{id:'a',entryId:'entry-a',title:'Synthetic A',duration:20,lyrics:'[00:10.00]Synthetic lyric',lyricsType:'lrc'},
 currentTime:8.5,currentOffset:0,currentTrackStarted:true,isPlaying:false,emergencyHide:false,
};

for(const event of ['state:sync','state:recovery']){
 test(event+': a confirmed OFF hides the already visible intro countdown of a still-paused song',()=>{
  const f=fixture();
  f.frame(8500);
  assert.equal(f.shown(),true);
  assert.equal(f.metronomeCountdown.textContent,'2');
  f.emit('play:toggle',{playing:false});
  assert.equal(f.shown(),true,'pause alone retains the existing countdown');
  const before={...f.counts};
  f.emit(event,{...countdownSnapshot,metronomeEnabled:false});
  assert.equal(f.shown(),false,'the explicit disabled setting takes effect without a play frame');
  assert.equal(f.metronomeEl.set.has('metronome-hidden'),true);
  assert.equal(f.playing(),false);
  assert.equal(f.timeMs(),8500);
  assert.deepEqual(f.counts,before);
  f.frame(8500);
  assert.equal(f.shown(),false);
  const next=event==='state:recovery' ? {id:'b',entryId:'entry-b'} : {entryId:'entry-a-reprise'};
  f.emit(event,{...countdownSnapshot,currentTrack:{...countdownSnapshot.currentTrack,...next},
   currentTime:6.5,isPlaying:true,metronomeEnabled:true});
  assert.equal(f.currentEntry(),next.entryId);
  assert.equal(f.shown(),false,'a confirmed enable does not paint before its usual frame');
  f.frame(6500);
  assert.equal(f.shown(),true);
  assert.equal(f.metronomeCountdown.textContent,'4');
 });
}

test('missing, unconfirmed or enabled settings do not clear a paused intro countdown',()=>{
 const f=fixture();
 f.frame(8500);
 f.emit('play:toggle',{playing:false});
 for(const event of ['state:sync','state:recovery']){
  for(const state of [countdownSnapshot,{...countdownSnapshot,metronomeEnabled:'false'},
   {...countdownSnapshot,metronomeEnabled:null},{...countdownSnapshot,metronomeEnabled:true}]){
   f.emit(event,state);
   assert.equal(f.shown(),true);
   assert.equal(f.metronomeCountdown.textContent,'2');
  }
 }
 f.emit('metronome:update',false);
 assert.equal(f.shown(),false,'a direct confirmed OFF still hides immediately');
});

test('both confirmed disabled snapshots are safe without a countdown element',()=>{
 const f=fixture({withCountdown:false});
 f.emit('state:sync',{...countdownSnapshot,metronomeEnabled:false});
 f.emit('state:recovery',{...countdownSnapshot,metronomeEnabled:false});
 assert.equal(f.shown(),false);
});
