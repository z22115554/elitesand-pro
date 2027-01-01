'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=file=>fs.readFileSync(path.join(__dirname,'..','live-stage',file+'.js'),'utf8');
const noop=()=>{};

function desk(){
  const cuesByTime=new Map(),shot={start:10,end:16},plan=[shot],audio={currentTime:11,paused:false};
  const ctx=vm.createContext({
    window:new EventTarget(),track:{world:{scene:'lumen'},beat:.5},quickTweaks:{lessFx:false},audio,plan,
    ArenaLD:{looks:[],accents:[],gobos:[],fans:[],banks:{},supports:()=>true},LiveStageDefaults:{lighting:{palettes:{}}},
    lightChoices:[['auto']],wallChoices:[['auto'],['silk','絲綢'],['text','文字']],typeChoices:[['auto'],['side','側邊'],['stage','舞台']],
    VALID_LYRIC_TYPES:new Set(['side','stage']),LiveLighting:{supports:()=>true},session:{play:null},
    clamp:(value,min,max)=>Math.max(min,Math.min(max,value)),
    atShot:()=>0,cuesByTime,schedule:()=>{shot.cueEdit=cuesByTime.get(10);return plan},
    nowSec:()=>audio.currentTime,saveScore:noop,invalidate:noop,notice:noop,paintCues:noop
  });
  const space=read('space');
  vm.runInContext(space.slice(space.indexOf('const downstagePorts='),space.indexOf('function effectScore(')),ctx);
  vm.runInContext(read('pro-show'),ctx);
  return {ctx,shot,audio,P:ctx.window.ProShow};
}

test('Fire requires two pairs of ports, respects reduced effects and validates the selected pattern',()=>{
  const {ctx,P}=desk();
  for(const v of ['fan','chase','double','off'])assert.equal(P.supported('fire',v),true);
  for(const v of ['centre','wings','echo','front'])assert.equal(P.supported('screenLyrics',v),true);
  assert.equal(P.supported('fire','on'),false);
  assert.equal(P.supported('screenLyrics','auto'),false);
  ctx.quickTweaks.lessFx=true;
  P.set('fire','chase');assert.equal(P.active,false);
  assert.equal(P.supported('screenLyrics','echo'),true);
  ctx.quickTweaks.lessFx=false;
  for(const scene of ['pocket','missing','studio']){
    ctx.track.world.scene=scene;
    assert.equal(P.supported('fire','fan'),false);
    assert.equal(P.supported('screenLyrics','wings'),scene!=='studio');
  }
  ctx.track.world.scene='lumen';ctx.track.musicOnly=true;
  assert.equal(P.supported('screenLyrics','centre'),false);
});

test('Fire can retrigger on the song clock, replays at an offset and never fires from a saved look',()=>{
  const {ctx,P,shot,audio}=desk();
  P.set('screenLyrics','wings');P.set('fire','double');
  const recorded=P.snapshot();
  assert.equal(recorded.fireStart,11);
  audio.paused=true;
  assert.ok(P.read(shot,11).fireStart<11,'paused preview shows a lit jet');
  assert.equal(P.snapshot().fireStart,11);
  audio.paused=false;audio.currentTime=12;P.set('fire','double');
  assert.equal(P.read(shot,12).fireStart,12);
  P.tick(13.5);assert.equal(P.snapshot().fire,'double');
  assert.deepEqual({...P.memory()},{screenLyrics:'wings'});
  P.tick(14.4);assert.deepEqual({...P.snapshot()},{screenLyrics:'wings'});
  P.recall(recorded);assert.equal(P.snapshot().fire,undefined);
  P.set('fire','off');P.tick(30);
  assert.equal(P.memory().fire,'off');
  ctx.session.play={show:recorded,delta:4};
  assert.equal(P.read(shot,14).fire,undefined);
  assert.equal(P.read(shot,15).fire,'double');
  assert.equal(P.read(shot,15).fireStart,15);
  P.set('fire','chase');P.store();
  assert.equal(P.snapshot().fire,'off');assert.equal(ctx.cuesByTime.size,0);
  assert.equal(P.read(shot,17.4).fire,undefined);
  assert.equal(P.read(shot,17.4).screenLyrics,'wings');
  ctx.session.play=null;
  P.set('fire','fan');P.tick(10);
  assert.equal(P.snapshot().fire,undefined,'backward seek releases the one-shot');
});

test('Cue edits use shot starts, preserve manual VJ and type choices and obey locks',()=>{
  const {ctx,P,shot}=desk();
  shot.cueEdit={wall:'silk',typeStyle:'side',locked:true};
  P.set('screenLyrics','centre');P.set('fire','chase');P.store();
  assert.equal(ctx.cuesByTime.size,0);
  delete shot.cueEdit.locked;P.store();
  assert.deepEqual(JSON.parse(JSON.stringify(shot.cueEdit)),
    {wall:'silk',typeStyle:'side',show:{fire:'chase',screenLyrics:'centre'}});
  assert.equal(P.active,false);
  assert.equal(P.read(shot,11).fireStart,10);
  assert.equal(P.read(shot,12.4).fire,undefined);
  P.set('screenLyrics','front');P.set('fire','off');
  assert.equal(P.read(shot,11).screenLyrics,'front');
  assert.equal(P.read({...shot,scoreOnly:true},11).fire,'chase');
  P.drop('screenLyrics','fire');
  assert.equal(P.read(shot,11).screenLyrics,'centre');
  P.set('typeStyle','stage');P.store();
  assert.equal(shot.cueEdit.wall,'text');
  assert.equal(shot.cueEdit.show.screenLyrics,'centre');
  P.store(true);
  assert.deepEqual({...shot.cueEdit},{wall:'silk',typeStyle:'side'});
});

test('Timeline copy skips one-shots and never locks a routed caption into a fixed VJ or PV',()=>{
  const src=read('timeline');
  const part=(from,to)=>src.slice(src.indexOf(from),src.indexOf(to,src.indexOf(from)));
  const cueEdit={show:{fire:'fan',screenLyrics:'centre'}};
  const copyShot=vm.runInNewContext(
    'let clipboard;'+part('function captureShot()','function lockShot()')+
    part('function copyShot()','function pasteShot()')+'(()=>{copyShot();return clipboard})',
    {shot:()=>({cueEdit}),views:[{wall:'live',typeStyle:'stage'}],opts:{},index:0,
      info:noop,copy:structuredClone,locked:()=>false,$:()=>({})});
  const auto=copyShot();
  assert.equal(auto.wall,'auto');assert.equal(auto.typeStyle,'auto');
  assert.deepEqual(auto.show,{screenLyrics:'centre'});
  assert.equal(cueEdit.show.fire,'fan');
  cueEdit.show.fire='off';cueEdit.wall='silk';cueEdit.typeStyle='side';
  const pinned=copyShot();
  assert.equal(pinned.wall,'silk');assert.equal(pinned.typeStyle,'side');assert.equal(pinned.show.fire,'off');
});

test('Fire carries through a cut once, honours the next off cue and uses the recorded score on replay',()=>{
  const {ctx,shot,P}=desk();
  shot.end=11;
  shot.cueEdit={show:{fire:'chase'}};
  const next={start:11,end:16};
  ctx.plan.push(next);
  const sample=(s,t)=>ctx.carryBursts(s,t,P.read(s,t));
  assert.equal(sample(next,11.1).fire,'chase');
  assert.equal(sample(next,11.1).fireStart,10);
  assert.equal(sample(next,12.4).fire,undefined);
  next.cueEdit={show:{fire:'off'}};
  assert.equal(sample(next,11.1).fire,'off');
  const take={events:[{cue:0}],data:[{...shot,cueEdit:{show:{fire:'double'}}}]};
  ctx.session.play={take,delta:3};
  const replay=sample({start:14,end:19},14.5);
  assert.equal(replay.fire,'double');assert.equal(replay.fireStart,13);
});

test('Custom hotkeys reach the same fire and screen controls, including release and replay guards',()=>{
  const {P,ctx}=desk();
  Object.assign(ctx,{document:{body:{},addEventListener:noop,querySelector:()=>null},MutationObserver:class{observe(){}},
    transitions:{},ProCamera:{all:()=>[]},view:'pro',$:()=>({}),
    localStorage:{getItem:()=>JSON.stringify({'fire.fan':'F7','fire.auto':'F8','screenLyrics.echo':'F9','screenLyrics.auto':'F2'})}});
  vm.runInContext(read('hotkeys'),ctx);ctx.window.StageKeys.init();
  function key(code){
    const event=new Event('keydown',{cancelable:true});
    Object.assign(event,{code,getModifierState:()=>false});
    ctx.window.dispatchEvent(event);
  }
  key('F7');key('F9');
  assert.equal(P.snapshot().fire,'fan');assert.equal(P.snapshot().screenLyrics,'echo');
  key('F8');key('F2');assert.equal(P.active,false);
  ctx.session.play={};key('F7');key('F9');assert.equal(P.active,false);
});

test('Console pads retrigger, release all five hits and copy the route without pinning a transient wall',()=>{
  const {ctx,P,shot,audio}=desk(),ids=new Map(),actions={};
  class Node {
    constructor(text=''){
      this.text=text;this.children=[];this.dataset={};
      this.classList={add:noop,toggle:noop};this.style={setProperty:noop};
    }
    set id(v){ids.set(v,this)}
    append(...nodes){this.children.push(...nodes)}
    prepend(...nodes){this.children.unshift(...nodes)}
    replaceChildren(...nodes){this.children=nodes}
    get options(){return this.children}
    get firstChild(){return this.children[0]}
    querySelectorAll(){return []}
    setAttribute(){}
    find(predicate){return predicate(this)?this:this.children.map(n=>n.find(predicate)).find(Boolean)}
  }
  const $=id=>{if(!ids.has(id))ids.set(id,new Node());return ids.get(id)};
  Object.assign(ctx,{$,el:(_,text)=>new Node(text),on:(key,run)=>{actions[key]=run},
    document:{body:new Node(),createElementNS:()=>new Node(),addEventListener:noop},
    print:noop,press:noop,fill:noop,params:{get:()=>''},places:{},view:'pro',opts:{},fmt:String,
    frameLook:{shot,wc:'auto',fc:'auto',wall:'text',type:'sub'},singerLighting:{cue:{}},LiveVJ:{current:()=>'text'}});
  vm.runInContext(read('show-console'),ctx);
  ctx.window.ShowConsole.init();actions.showDesk();
  const tab=id=>$('ldTabs').find(n=>n.dataset.tab===id).onclick();
  const pad=(key,value)=>$('ldMain').find(n=>n.dataset.showKey===key&&n.dataset.value===value);
  const hits=$('ldBody').children.at(-1);
  tab('laser');
  const chase=pad('fire','chase');assert.ok(!chase.disabled);
  chase.onclick();audio.currentTime=12;chase.onclick();
  assert.equal(P.snapshot().fireStart,12);
  hits.find(n=>n.text==='停用五項').onclick();
  for(const key of ['fire','cryo','confetti','spark','blinder'])assert.equal(P.snapshot()[key],'off');
  hits.find(n=>n.text==='接回自動').onclick();assert.equal(P.active,false);
  chase.onclick();tab('typeStyle');pad('screenLyrics','centre').onclick();actions.ldCopy();
  $('ldMain').find(n=>n.text==='接回自動').onclick();
  assert.equal(P.snapshot().screenLyrics,undefined);assert.equal(P.snapshot().fire,'chase');
  actions.ldPaste();
  assert.equal(P.snapshot().screenLyrics,'centre');
  for(const key of ['wall','typeStyle','fire'])assert.equal(P.snapshot()[key],undefined);
  ctx.quickTweaks.lessFx=true;ctx.window.ShowConsole.refresh(12);tab('laser');
  assert.equal(pad('fire','fan').disabled,true);
});
