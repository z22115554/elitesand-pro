'use strict';
const assert=require('node:assert/strict'),{test}=require('node:test'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=file=>fs.readFileSync(path.join(__dirname,'../public/js',file),'utf8');
const H=require('../public/js/hotkeys.js'),S=require('../public/js/player-mode-switch.js');
const hot=read('app-hotkeys.js'),live=read('app-playback.js'),player=read('player-mode.js');
function part(s,from,to){const i=s.indexOf(from),j=s.indexOf(to,i+from.length);assert.ok(i>=0&&j>i,from);return s.slice(i,j);}
const docBody={tagName:'BODY'};
function control(tagName, type, name) {
  const handlers={};
  const node={tagName,type,name,disabled:false,addEventListener(k,f){handlers[k]=f;},
    click(){if(!this.disabled)return handlers.click?.({target:this,currentTarget:this,isTrusted:false});}};
  node.closest=selector=>selector.startsWith('button, input') ? node : null;
  return node;
}
const button=name=>control('BUTTON','button',name);
function fixture(start='player',{confirmed=true, config=H.defaults(), desktop=false}={}) {
  const hit=[], events={}, logs=[];
  let fromGlobal;
  const doc={body:docBody, getElementById:id=>id==='pm-play'?playBtn:id==='btn-play'?liveBtn:null,querySelectorAll:()=>[],querySelector:()=>null,addEventListener(k,f){events[k]=f;}};
  const playBtn=button('Player Play'), liveBtn=button('Live Play'), prev=button('Live Prev'),next=button('Live Next');
  const window={Hotkeys:H, addEventListener(){},AppShared:{dom:{btnPlay:liveBtn,btnNext:next,btnPrev:prev}}};
  if (desktop) window.ElitesandShell={hotkeys:{
    get:async()=>({config,results:{}}),
    onTrigger(fn){fromGlobal=fn;},
  }};
  const storage={getItem:()=>JSON.stringify(config),setItem(){}};
  const p={window,document:doc,mode:start,els:{play:playBtn,seek:control('INPUT','range')}, startCount:0,audioReady:true,
    now:{key:'player-B'},
    state:{queue:{items:[{key:'player-B'},{key:'player-C'}]},playback:{started:true,isPlaying:false,wantPlay:false,outputSocketId:'out'}},
    shouldOpenOutput:()=>false,requestStart(){this.startCount++;},
    SocketClient:{sendWithCallback(type,args,ack){
      hit.push([type,{...args}]);
      if(type==='player:toggle')p.state.playback.isPlaying=args.playing;
      ack({ok:true});
    }},
  };
  const l={window, AppShared:window.AppShared,dom:window.AppShared.dom,isPlaying:false,currentEntryUsesSingleOutput:()=>true,
    state:{currentTrackIndex:0,playlist:[{id:'live-A'},{id:'live-D'}]},desktopRouting:false,
    useSoundTouch:false,separationActive:false,christmasVolume:null,initAudioProcessorOnce(){},audioProcessorReady:false,
    instrumentalReady:null, audioPlayer:{currentTime:5,play(){this.played=(this.played||0)+1;return Promise.resolve();},pause(){this.paused=(this.paused||0)+1;}},
    setAudioErrorSkipIntent(){},cancelOutroPauseFinish(){}, markLocalTrackPlayed(){},updatePlayButton(){},scheduleOutroPauseFinish(){},
    SocketClient:{send(k,v){hit.push([k,v]);return true;},on(){}},
  };
  vm.createContext(l);
  vm.runInContext(part(live,'  function requestPlayback(', '  // 遙控器/Stream Deck') +
    part(live,"  dom.btnPrev.addEventListener('click'", "  SocketClient.on('play:prev'"),l);
  let answer;
  const sw=S.createModeSwitch({
    initial:start,send:()=>new Promise(r=>{answer=r;}),
    apply(next){p.mode=next;},
  });
  p.switcher=sw;
  vm.createContext(p);
  vm.runInContext(part(player,'  function send(event, data)', '  function fmtTime(sec)')+
    part(player,'  function renderProgress()', "  els.prev.addEventListener('click'")+
    part(player,'  window.PlayerMode = Object.freeze({','}());'),p);
  if(confirmed)sw.fromServer(start);
  vm.runInNewContext(hot,{window,document:doc,localStorage:storage,console:{warn(...args){logs.push(args);}}});
  const press=(opts={})=>{
    let consumed=0;
    events.keydown({code:'Space',key:' ',target:docBody,
      preventDefault(){consumed++;},stopPropagation(){},...opts});
    return consumed;
  };
  return {hit,window,p,l,sw,logs,press,playBtn,liveBtn,get answer(){return answer;},
    fireGlobal(id){fromGlobal(id);}};
}

test('one foreground Space press starts or pauses exactly once and never moves the loaded Live song',()=>{
  const f=fixture();
  assert.equal(f.window.PlayerMode.isActive(),true);
  assert.equal(f.p.state.playback.isPlaying,false);
  assert.equal(f.press(),1);
  assert.deepEqual(f.hit,[['player:toggle',{playing:true}]]);
  assert.equal(f.p.state.playback.isPlaying,true);
  assert.equal(f.press(),1);
  assert.deepEqual(f.hit,[['player:toggle',{playing:true}],['player:toggle',{playing:false}]]);
  assert.equal(f.p.state.playback.isPlaying,false);
  assert.equal(f.l.isPlaying,false);assert.equal(f.l.audioPlayer.currentTime,5);assert.deepEqual(f.logs,[]);
});
test('focused Playback play button and other native controls keep Space, body repeat and default modifiers are not reassigned',async()=>{
  const f=fixture(), input=control('INPUT','checkbox'), text=control('TEXTAREA'), edit={isContentEditable:true,tagName:'DIV'};
  assert.equal(f.press({target:f.playBtn}),0);
  assert.equal(f.press({target:button('Other')}),0);
  assert.equal(f.press({target:input}),0);
  assert.equal(f.press({target:text}),0);
  assert.equal(f.press({target:edit}),0);
  assert.equal(f.press({isComposing:true}),0);
  assert.equal(f.press({repeat:true}),1);
  assert.equal(f.press({ctrlKey:true}),0);
  assert.deepEqual(f.hit,[]);
  await f.playBtn.click(); // independent standard click; no native Space dispatch is simulated.
  assert.deepEqual(f.hit,[['player:toggle',{playing:true}]]);
  assert.equal(f.press({target:f.liveBtn}),1);
  assert.deepEqual(f.hit,[['player:toggle',{playing:true}]]);
});
test('entering and leaving before the authority reply never sends a hidden or provisional play command',async()=>{
  const f=fixture('live');
  const entering=f.sw.request('player');await Promise.resolve();
  assert.equal(f.press(),1);
  assert.equal(f.press({target:f.playBtn}),1);
  assert.deepEqual(f.hit,[]);
  f.answer({ok:true,mode:'player'});await entering;
  assert.equal(f.press(),1);assert.deepEqual(f.hit,[['player:toggle',{playing:true}]]);
  const leaving=f.sw.request('live');await Promise.resolve();
  assert.equal(f.press(),1);
  assert.equal(f.press({target:f.liveBtn}),1);
  assert.deepEqual(f.hit,[['player:toggle',{playing:true}]]);
  f.answer({ok:true,mode:'live'});await leaving;
  assert.equal(f.press(),1);
  assert.deepEqual(f.hit,[['player:toggle',{playing:true}],['play:toggle',true]]);
  assert.equal(f.l.audioPlayer.currentTime,5);
});
test('an optimistic return to Live cannot resume background audio before the mode commit',async()=>{
  const f=fixture();
  const leaving=f.sw.request('live');await Promise.resolve();
  assert.equal(f.press(),1);
  assert.deepEqual(f.hit,[]);
  assert.equal(f.l.isPlaying,false);
  f.answer({ok:false});await leaving;
  assert.equal(f.window.PlayerMode.isActive(),true);
  assert.equal(f.press(),1);
  assert.deepEqual(f.hit,[['player:toggle',{playing:true}]]);
});
test('a remembered but not confirmed Playback mode or disabled control cannot act; the in-window Live shortcut remains intact',()=>{
  let f=fixture('player',{confirmed:false});
  assert.equal(f.press(),1);assert.deepEqual(f.hit,[]);
  f=fixture();f.playBtn.disabled=true;
  assert.equal(f.press(),1);assert.deepEqual(f.hit,[]);
  f=fixture('live');assert.equal(f.press(),1);assert.equal(f.press(),1);
  assert.deepEqual(f.hit,[['play:toggle',true],['play:toggle',false]]);
});
test('the currently configured in-window binding still selects the play/pause action; desktop global callback is not rerouted',async()=>{
  const config=H.defaults();config.inApp['play-toggle']='Ctrl+KeyG';
  const f=fixture('player',{config,desktop:true});
  await new Promise(setImmediate); // desktop config resolves asynchronously across VM realms
  assert.equal(f.window.AppHotkeys.getConfig().inApp['play-toggle'],'Ctrl+KeyG');
  assert.equal(f.press(),0);
  assert.equal(f.press({code:'KeyG',key:'g',ctrlKey:true}),1);
  assert.deepEqual(f.hit,[['player:toggle',{playing:true}]]);
  f.fireGlobal('play-toggle');
  assert.deepEqual(f.hit,[['player:toggle',{playing:true}]]);
  assert.equal(f.l.audioPlayer.currentTime,5);
});
