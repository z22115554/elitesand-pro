'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=name=>fs.readFileSync(path.join(__dirname,'../live-stage',name),'utf8');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
function desk(mode='basic'){
  let ms=0,next=0;
  const jobs=new Map(),requests=[],builds=[],saved=[],messages=[],captions=[],marks=[];
  const menu=()=>({value:'studio',getAttribute(){return this.busy},setAttribute(k,b){this.busy=b},removeAttribute(){this.busy=false}});
  const menus={'pref-place':menu(),ldStage:menu()};
  const surface={canvas:{width:1920,height:1080},save(){},restore(){},scale(){},fillRect(){marks.push(this.globalAlpha)},resetTransform(){},
    drawImage(){marks.push(this.globalAlpha)},createRadialGradient(){return {addColorStop(){}}}};
  const env={window:{ready:true},places:{studio:1,shore:1,tidal:1},opts:{place:'studio',lyrics:true},
    bus:{mode},track:{audio:{bpm:118}},frameLook:{},quickTweaks:{},queueMicrotask,
    requestAnimationFrame:fn=>env.setTimeout(fn,'raf'),performance:{now:()=>ms},stageOutput:{verifying:false},audio:{currentTime:3},
    invalidate(){},syncControls(){saved.push(env.opts.place)},notice:m=>messages.push(m),
    stageLyricsHidden:()=>env.hidden,dskBuffer:surface,layers:{fx:[]},artLevel:()=>1,pasteLayer(){},
    typeset:t=>captions.push(t),localStorage:{setItem(){},getItem(){}},
    document:{getElementById:id=>menus[id],createElement:()=>({getContext:()=>surface})},
    setTimeout(fn,delay){jobs.set(++next,{fn,delay});return next},clearTimeout:id=>jobs.delete(id),
    StageMesh:{cancel(){},prepare(){},load(place){return new Promise((ok,fail)=>requests.push({place,ok,fail}))}}};
  vm.runInNewContext(read('venue-change.js'),env);
  const change=env.window.VenueChange;change.setStyle('black');
  function request(place){change.select(place,id=>{builds.push(id);env.opts.place=id;env.stageOutput.verifying=true})}
  function fire(delay){for(const [id,item] of [...jobs])if(item.delay===delay){jobs.delete(id);item.fn()}}
  function draw(delta=500){ms+=delta;change.paint(surface);change.presented()}
  async function first(place='shore'){request(place);await settle();draw(600);fire('raf');if(requests.length){requests.at(-1).ok();await settle()}}
  function warm(){
    env.stageOutput.verifying=false;
    for(let i=0;i<4;i++)draw(20)
  }
  function reveal(){for(let i=0;i<15&&change.active;i++)draw(40)}
  return {env,change,request,first,draw,fire,warm,reveal,requests,builds,saved,messages,menus,marks,captions,surface}
}
for(const mode of ['basic','pro'])test('a '+mode+' venue handoff keeps the previous stage until loaded and verifies before opening',async()=>{
  const s=desk(mode);
  s.request('tidal');s.request('shore');await settle();
  assert.deepEqual(s.messages,[]);assert.equal(s.env.opts.place,'studio');
  assert.equal(s.menus['pref-place'].value,'shore');assert.equal(s.menus.ldStage.value,'shore');
  assert.deepEqual(s.requests,[]);
  s.draw(120);assert.ok(s.marks.at(-1)>0&&s.marks.at(-1)<1);
  s.draw();assert.equal(s.marks.at(-1),1);assert.deepEqual(s.builds,[]);
  s.fire('raf');assert.equal(s.requests[0].place,'shore');assert.equal(s.env.opts.place,'studio');
  s.requests[0].ok();await settle();assert.deepEqual(s.builds,['shore']);s.draw();
  assert.equal(s.change.coveredBuild,true);
  s.env.bus.frozen=true;assert.equal(s.change.coveredBuild,false);s.env.bus.frozen=false;
  assert.deepEqual(s.saved,[]);assert.equal(s.marks.at(-1),1);
  s.warm();assert.deepEqual(s.saved,['shore']);
  assert.equal(s.change.coveredBuild,false);
  s.reveal();assert.equal(s.change.active,false);assert.equal(s.menus.ldStage.busy,false)
});
test('only a confirmed full cover releases the set, and a late render resets the reveal',async()=>{
  const s=desk('pro');
  s.env.window.ObsSync={needsCoverAck:true};
  s.request('shore');await settle();
  s.draw(133);assert.equal(s.change.coverTicket,null);
  s.draw(365);
  const token=s.change.coverTicket;
  assert.ok(token);s.fire('raf');assert.deepEqual(s.builds,[]);
  s.change.acceptCover({});s.fire('raf');assert.deepEqual(s.builds,[]);
  assert.deepEqual(s.requests,[],'no model code before the full-cover receipt');
  s.change.acceptCover(token);s.change.acceptCover(token);s.fire('raf');
  assert.equal(s.requests.length,1);s.requests[0].ok();await settle();
  assert.deepEqual(s.builds,['shore']);
  assert.equal(s.change.coverTicket,null);
  s.warm();const first=s.change.coverTicket;
  assert.ok(first);assert.notEqual(first,token);assert.deepEqual(s.saved,[]);
  s.change.acceptCover(first);s.draw(440);
  assert.equal(s.change.coverTicket,null);assert.deepEqual(s.saved,[]);
  s.warm();const fresh=s.change.coverTicket;
  assert.notEqual(fresh,first);
  s.change.acceptCover(first);s.draw(20);assert.deepEqual(s.saved,[]);
  s.change.acceptCover(fresh);s.draw(20);assert.deepEqual(s.saved,['shore']);
  s.draw(1100);assert.ok(s.marks.at(-1)>.93,'a late frame must not skip the opening');
  s.reveal();assert.equal(s.change.active,false)
});
test('slow regular output settles but a partial FTB cannot expose the incoming set',async()=>{
  const s=desk();await s.first();
  s.env.bus.fade=.25;s.env.stageOutput.verifying=false;
  for(let i=0;i<7;i++)s.draw(95);
  assert.equal(s.marks[3],1);
  assert.deepEqual(s.saved,['shore']);
  s.env.bus.fade=0;s.reveal();assert.equal(s.change.active,false)
});
test('a missing receiver ACK abandons the pending switch with the original stage intact',async()=>{
  const s=desk();s.env.window.ObsSync={needsCoverAck:true};
  await s.first();const old=s.change.coverTicket;
  assert.deepEqual(s.builds,[]);s.fire(9000);
  assert.equal(s.change.active,false);
  s.change.acceptCover(old);s.fire('raf');
  assert.deepEqual(s.builds,[]);assert.equal(s.env.opts.place,'studio');
  assert.match(s.messages.at(-1),/返回原舞台/)
});
test('a failed venue rolls back without saving the broken stage and reports failed recovery',async()=>{
  const s=desk();
  s.request('tidal');await settle();s.draw();s.fire('raf');s.requests[0].fail();await settle();
  assert.ok(s.change.active,'the intact old stage exits through the same wipe');
  s.warm();s.reveal();assert.equal(s.change.active,false);assert.deepEqual(s.builds,[]);
  assert.deepEqual(s.saved,['studio']);s.saved.length=0;
  await s.first();assert.equal(s.change.failed(),true);s.fire(0);
  assert.deepEqual(s.builds,['shore','studio']);assert.equal(s.change.staging,true);
  s.warm();s.reveal();
  assert.deepEqual(s.saved,['studio']);assert.match(s.messages.at(-1),/返回原舞台/);
  await s.first();s.change.failed();s.fire(0);
  assert.equal(s.change.failed(),false);assert.match(s.messages.at(-1),/重新開啟/);
  assert.equal(s.change.active,false)
});
test('a newer pick under cover never unmasks the intermediate venue or a stale caption',async()=>{
  const s=desk();
  await s.first();s.request('studio');s.request('tidal');
  s.env.stageOutput.verifying=false;s.draw();
  assert.equal(s.change.between,true);assert.equal(s.requests.at(-1).place,'tidal');
  s.env.audio.currentTime=12;assert.equal(s.change.hold(s.surface),true);
  s.env.hidden=true;s.change.hold(s.surface);s.env.hidden=false;
  s.env.bus.ftb=true;s.env.bus.fade=1;s.change.hold(s.surface);s.env.bus.ftb=false;s.env.bus.fade=0;
  assert.deepEqual(s.captions,[3,3,12],'the same live subtitle continues through closing and loading');assert.equal(s.change.motion,null);
  s.requests.at(-1).ok();await settle();s.env.stageOutput.verifying=false;
  s.warm();s.reveal();assert.deepEqual(s.builds,['shore','tidal']);assert.equal(s.change.active,false)
  assert.deepEqual(s.saved,['tidal']);
});
test('an explicit direct cut still holds the old venue until loaded',async()=>{
  const s=desk();s.change.setStyle('cut');
  s.request('shore');assert.equal(s.env.opts.place,'studio');
  s.requests[0].ok();await settle();
  assert.equal(s.change.coveredBuild,false);
  s.env.stageOutput.verifying=false;s.draw();
  assert.equal(s.change.active,false);assert.deepEqual(s.marks,[]);assert.deepEqual(s.saved,['shore'])
});
for(const style of ['beam','cut'])test('partial FTB blocks '+style+' teardown until black has been acknowledged',async()=>{
  const s=desk('pro');s.change.setStyle(style);
  Object.assign(s.env.bus,{ftb:true,blackRun:{},fade:.02});
  s.env.window.ObsSync={needsCoverAck:true};
  s.request('shore');await settle();
  for(const fade of [.02,.55,.98]){
    s.env.bus.fade=fade;s.draw();s.fire('raf');
    assert.equal(s.change.coverTicket,null);assert.deepEqual(s.requests,[])
  }
  s.env.bus.fade=1;s.env.bus.blackRun=null;s.draw();s.fire('raf');
  const ticket=s.change.coverTicket;
  assert.ok(ticket);assert.deepEqual(s.requests,[]);
  s.change.acceptCover(ticket);s.fire('raf');s.requests[0].ok();await settle();
  assert.equal(s.change.coveredBuild,true);assert.deepEqual(s.builds,['shore']);
  s.env.bus.ftb=false;s.env.bus.fade=.64;s.change.hold(s.surface);
  assert.equal(s.marks.at(-1),1);
  s.warm();s.change.acceptCover(s.change.coverTicket);s.draw(20);s.reveal();
  assert.deepEqual(s.saved,['shore']);assert.equal(s.change.active,false)
});
test('same-venue presets run under cover and publish only after a successful warmup',async()=>{
  for(const fail of [false,true]){
    const s=desk('pro'),effects=[];
    s.change.select('studio',(place,restore)=>{
      assert.equal(s.change.coveredBuild,true);
      effects.push(restore?'restore':'apply');
      if(!restore)s.change.afterBuild(()=>effects.push('persist'))
    },{force:true});
    await settle();s.draw();s.fire('raf');
    assert.deepEqual(effects,[]);
    s.requests[0].ok();await settle();
    assert.deepEqual(effects,['apply']);
    if(fail){assert.equal(s.change.failed(),true);s.fire(0)}
    s.warm();s.reveal();
    assert.deepEqual(effects,['apply',fail?'restore':'persist'])
  }
});
test('reversing FTB before black completes still requires an opaque handoff',async()=>{
  const s=desk('pro');s.change.setStyle('beam');s.env.window.ObsSync={needsCoverAck:true};
  Object.assign(s.env.bus,{ftb:true,fade:.08,blackRun:{}});
  s.request('shore');await settle();s.draw(200);assert.equal(s.change.coverTicket,null);
  s.env.bus.ftb=false;s.draw(50);assert.equal(s.change.coverTicket,null);
  s.draw(420);const t=s.change.coverTicket;assert.ok(t);
  s.env.bus.fade=0;s.fire('raf');assert.deepEqual(s.requests,[]);
  s.change.acceptCover(t);s.fire('raf');assert.equal(s.requests.length,1)
});
test('a missing external stage cannot fall through to an unguarded build',async()=>{
  const s=desk('pro');let cancelled=false;
  assert.equal(s.change.select('local-missing',assert.fail,{cancel:()=>{cancelled=true}}),true);
  await settle();assert.equal(cancelled,true);assert.equal(s.change.active,false);
  assert.match(s.messages.at(-1),/返回原舞台/);assert.equal(s.env.opts.place,'studio')
});
// Run the real engine gate and take scheduler against a loadable fake stage.
// No graphics resources are constructed in these timing tests.
function guardedReplay(scored){
  const s=desk('pro'),e=s.env,nop=()=>{},theatre=read('engine/theatre.js'),takes=read('takes.js');
  const stage=theatre.slice(theatre.indexOf('let committing=false'),theatre.indexOf('function resume(why)'))+
    theatre.slice(theatre.indexOf('function arrange(){'),theatre.indexOf('function buildVenue(){'));
  const playback=takes.slice(takes.indexOf('function replayRig('),takes.indexOf('function replayDirection('))+
    takes.slice(takes.indexOf('function setReplay('),takes.indexOf('function takeTally('));
  const rig=[{}],layers={fx:[]},scene='studio',track={world:{scene},audio:{bpm:118}};
  const undo={opts:{place:scene},rigs:rig,layers,letters:[],direction:scored?{track}:null};
  const take={data:[{place:scored?'tour':'shore'},{fx:[],next:[true]},rig,{start:0,end:6},{scene:'shore'}],
    events:[0,2].map(t=>({t,opt:0,settings:1,rig:2,cue:3,pg:0,score:4,slot:0,fade:0}))};
  const q={index:-1,from:0,to:6,delta:0,undo,take};
  Object.assign(e,{track,world:track.world,session:{play:q},rigs:rig,plan:[{}],layers,
    liveLook:null,showSeed:0,busRig:new Map(),reindexCameras:nop,rebuildSources:nop,release:nop,
    cancelDispatch:nop,cancelPendingReplay:nop,loadLetters:nop,takeTally:nop,
    makeShow(changed){if(changed){e.track={...track,world:{scene:e.opts.place}};e.arrange()}},
    replayDirection(){e.track={...track,world:{scene:'shore'}};e.arrange()},
    restoreDirection(){const changed=e.track.world.scene!==track.world.scene;e.track=track;if(changed)e.arrange()},
    buildVenue(){
      assert.equal(s.change.coveredBuild,true);
      s.builds.push(e.track.world.scene);e.world=e.track.world;e.stageOutput.verifying=true
    }});
  vm.runInNewContext(stage+'\nstageOutput.requestVenue=requestVenue;\n'+playback,e);
  async function close(){
    await settle();s.draw();s.fire('raf');s.requests.at(-1).ok();await settle()
  }
  return {...s,q,close}
}
test('the engine guards a direct rebuild, including the current venue',async()=>{
  const s=guardedReplay(false);
  s.env.arrange();
  assert.deepEqual(s.builds,[]);assert.deepEqual(s.requests,[]);
  await s.close();assert.deepEqual(s.builds,['studio']);s.warm();s.reveal();
  assert.equal(s.change.active,false)
});
for(const scored of [true,false])test('cross-venue '+(scored?'tour':'legacy')+' replay follows the latest cue and restores under cover',async()=>{
  const s=guardedReplay(scored),e=s.env;
  e.setReplay(0);e.setReplay(2.5);
  assert.equal(s.q.index,-1);assert.equal(e.opts.place,'studio');
  await s.close();assert.equal(s.q.index,1);assert.deepEqual(s.builds,['shore']);
  s.warm();s.reveal();
  e.stopPass();e.setReplay(5.5);e.stopPass();assert.equal(e.world.scene,'shore');
  await s.close();s.warm();s.reveal();
  assert.deepEqual(s.builds,['shore','studio']);assert.equal(e.session.play,null);
  assert.equal(e.opts.place,'studio');assert.equal(s.change.active,false)
});
test('a live venue pick takes over a recorded tour, keeping only the last pick during stop',async()=>{
  const s=guardedReplay(true),e=s.env,deskSource=read('desk.js');
  vm.runInNewContext(deskSource.slice(deskSource.indexOf('function pref('),
    deskSource.indexOf("if(key==='place'&&opts.place!==v)"))+'opts.place=v;makeShow(true)}',e);
  e.setReplay(0);await s.close();s.warm();s.reveal();
  e.pref('place','shore');e.pref('place','tidal');
  assert.ok(s.q.stopping);assert.equal(e.world.scene,'shore');
  await s.close();s.warm();await settle();
  assert.equal(e.session.play,null);assert.equal(s.requests.at(-1).place,'tidal');
  s.requests.at(-1).ok();await settle();s.warm();s.reveal();e.setReplay(2.5);
  assert.equal(e.world.scene,'tidal');assert.equal(s.change.active,false)
});
test('a stop while a recorded scene is loading cannot re-enter the take',async()=>{
  const s=guardedReplay(true),e=s.env;
  e.setReplay(0);await settle();s.draw();s.fire('raf');e.stopPass();
  s.requests[0].ok();await settle();s.warm();s.reveal();
  assert.equal(e.session.play,null);assert.equal(e.opts.place,'studio');
  assert.deepEqual(s.builds,[]);assert.equal(s.change.active,false)
});
test('desktop ended-event support does not suppress the live subtitle during a change',async()=>{
  for(const mode of ['basic','pro']){
    const s=desk(mode),host=s.env.window.StageHost={active:true,explicitEnded:true,hasTrack:true,hasCurrentSource:true};
    await s.first();
    s.env.audio.currentTime=7;s.change.hold(s.surface);
    s.env.audio.currentTime=8;s.env.audio.ended=true;s.change.hold(s.surface);
    s.env.audio.ended=false;host.hasCurrentSource=false;s.change.hold(s.surface);
    host.hasCurrentSource=true;host.hasTrack=false;s.change.hold(s.surface);
    assert.deepEqual(s.captions,[3,7])
  }
});
test('paused chat and both desks use live zoom, then an independent clock throughout the verified handoff',async()=>{
  for(const mode of ['basic','pro']){
    const s=desk(mode),draws=[],taps=[];
    s.env.window.TalkCamera={active:true,chatting:true};
    s.env.audio.paused=true;s.env.performance.timeOrigin=123000;
    s.env.paper=()=>({canvas:{width:384,height:216},drawImage(c){taps.push(c)}});
    s.env.window.StageStinger={prepare(){},has:()=>true,
      draw:(_c,kind,a,b,t)=>{draws.push({kind,a,b,t});return true}};
    s.change.setStyle('auto');s.request('shore');await settle();
    s.draw(250);assert.equal(s.change.opaque,false);
    assert.equal(taps[0],s.surface.canvas);
    s.draw(320);assert.equal(s.change.opaque,true);
    assert.equal(s.change.motion.kind,'venueZoom');
    assert.equal(s.change.motion.at,123000);
    s.fire('raf');s.requests[0].ok();await settle();s.draw(310);s.draw(550);
    assert.equal(s.env.opts.place,'shore');assert.ok(s.change.hold(s.surface));
    assert.equal(taps.length,1,'nothing is sampled under cover');
    assert.deepEqual(draws.slice(1,4).map(d=>[d.a,d.b,+d.t.toFixed(6)]),[[1,0,.57],[1,0,.88],[1,0,1.43]]);
    s.warm();s.draw(230);
    assert.equal(s.change.opaque,false);assert.ok(Math.abs(draws.at(-1).t-1.74)<1e-6,'the iris advances on wall time even on a delayed reveal');
    assert.equal(taps.length,2,'sample the incoming live picture on reveal');
    s.reveal();assert.deepEqual(s.captions,[]);assert.equal(s.change.active,false);
    assert.equal(s.change.motion,null);
  }
});
test('automatic venue changes vary the move within a song and explicit choices survive either desk',async()=>{
  const s=desk(),kinds=[];
  s.env.window.StageStinger={prepare:k=>kinds.push(k),has:()=>true,draw:()=>true};
  s.env.quickTweaks.steady=true;
  s.change.setStyle('auto');
  for(const place of ['shore','tidal','shore','tidal']){
    await s.first(place);
    s.warm();s.reveal();
  }
  assert.equal(new Set(kinds.slice(0,3)).size,3);
  for(const style of ['beam','crowd','wipe','led','zoom']){
    s.change.setStyle(style);
    const target=s.env.opts.place==='shore'?'tidal':'shore';
    s.request(target);await settle();s.draw(600);
    assert.equal(s.change.style,style);assert.equal(s.change.motion.kind,kinds.at(-1));
    s.fire('raf');s.requests.at(-1).ok();await settle();s.warm();s.reveal()
  }
  s.env.quickTweaks.lessFx=true;await s.first('tidal');
  assert.equal(s.change.motion,null);
});
test('a cold wipe leaves the old stage live until its shader is ready and cancellation invalidates the start',async()=>{
  const s=desk(),frames=[],calls=[];
  let linking=true;
  s.env.requestAnimationFrame=f=>frames.push(f);
  s.env.window.StageStinger={prepare(){},has:()=>true,pending:()=>linking,
    draw:(ctx,id,a,b,t)=>{calls.push([id,a,t]);return true}};
  s.change.setStyle('wipe');
  s.request('tidal');await settle();
  s.draw(300);assert.deepEqual(calls,[]);assert.equal(s.env.opts.place,'studio');
  s.request('shore');await settle();
  linking=false;
  frames.shift()();s.draw(100);assert.deepEqual(calls,[]);
  frames.shift()();s.draw(106);assert.equal(calls[0][0],'slash');
  assert.ok(Math.abs(calls[0][1]-.2)<1e-6);
  s.draw(560);frames.shift()();s.requests.at(-1).ok();await settle();assert.deepEqual(s.builds,['shore']);
});
test('the actual GPU wipes animate at full opacity between any two sets',async t=>{
  const {chromium}=require('playwright');
  const browser=await chromium.launch({executablePath:process.env.ELITESAND_TEST_BROWSER,
    args:['--mute-audio','--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const p=await browser.newPage();
  for(const f of ['venue-motion.js','stinger.js','venue-change.js'])await p.addScriptTag({content:read(f)});
  const result=await p.evaluate(()=>{
    const c=document.createElement('canvas');c.width=320;c.height=180;
    const g=c.getContext('2d',{willReadFrequently:true});
    function sample(id,t){
      g.clearRect(0,0,c.width,c.height);
      if(!StageStinger.draw(g,id,1,0,t))throw Error(id+' shader failed');
      return g.getImageData(0,0,c.width,c.height).data
    }
    return [...Object.keys(VenueMotion),'slash'].map(id=>{
      const a=sample(id,.4),b=sample(id,.85);
      let min=255,active=0;
      for(let i=0;i<a.length;i+=4){
        min=Math.min(min,a[i+3],b[i+3]);
        if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>24)active++
      }
      return [id,min,active*4/a.length]
    })
  });
  assert.equal(result.length,5);
  for(const [id,alpha,moving] of result){
    assert.equal(alpha,255,id+' must cover all pixels');
    assert.ok(moving>.15,id+' must keep moving during a long hold');
  }
  // Run the desk's real A/B mixer in both T-bar directions. At the cut,
  // even two solid contrasting sources must produce identical pixels.
  const mixer=read('mixer.js');
  await p.addScriptTag({content:mixer.slice(mixer.indexOf('function blit('),mixer.indexOf('function feedCamera('))+
    mixer.slice(mixer.indexOf('function mixCameras('),mixer.indexOf('function wipeEdge('))});
  const failures=await p.evaluate(ids=>{
    window.paper=(width,height)=>Object.assign(document.createElement('canvas'),{width,height}).getContext('2d',{willReadFrequently:true});
    window.quickTweaks={};
    const g=paper(320,180);
    window.A=paper(320,180);window.B=paper(320,180);
    const fill=(c,color)=>{c.fillStyle=color;c.fillRect(0,0,320,180)};
    const sample=(id,u)=>{mixCameras(g,id,u);return g.getImageData(0,0,320,180).data};
    const same=(a,b)=>a.every((x,i)=>x===b[i]);
    const issues=[];
    for(const id of ids){
      fill(A,'#f00');fill(B,'#0f0');
      const a=sample(id,0),first=sample(id,.24),end=sample(id,.8),b=sample(id,1);
      if(a[0]!==255||a[1]!==0||b[0]!==0||b[1]!==255||same(first,a)||same(end,b)||!same(sample(id,.24),first))issues.push(id+' seek');
      for(const u of [.44,.499,.5,.56]){
        fill(A,'#f00');fill(B,'#0f0');const one=sample(id,u);
        fill(A,'#00f');fill(B,'#fff');if(!same(one,sample(id,u)))issues.push(id+' leaked '+u)
      }
    }
    quickTweaks.lessFx=true;fill(A,'#f00');fill(B,'#0f0');
    const mix=sample(ids[0],.5);
    if(Math.abs(mix[0]-127)>1||Math.abs(mix[1]-127)>1)issues.push('reduced effects');
    return issues
  },result.map(([id])=>id));
  assert.deepEqual(failures,[]);
});
test('cancelled venue predecode disposes only unclaimed buffers, a completed warmup is consumed once',async()=>{
  let now=0,count=0,freed=0;const frames=[];
  const env={document:{querySelector(){return null}},performance:{now:()=>now++*2},
    requestAnimationFrame:fn=>frames.push(fn),atob,THREE:{BufferGeometry:class{
      constructor(){this.userData={};count++}setAttribute(){}setIndex(){}dispose(){freed++}
    },BufferAttribute:class{}}};
  const mesh=vm.runInNewContext(read('engine/stages/stage-mesh.js')+'\nStageMesh',env);
  const part=['X','floor',0,'',''];
  mesh.define('shore',[part,part]);mesh.define('tidal',[part]);
  const stale=mesh.prepare('shore');assert.equal(count,1);mesh.cancel();
  frames.shift()();await stale;assert.equal(freed,1);
  await mesh.prepare('tidal');assert.equal(count,2);
  mesh.parts('tidal');mesh.cancel();assert.equal(count,2);assert.equal(freed,1);
  mesh.parts('tidal');assert.equal(count,3)
});
test('a partly bound model is cancelled safely and the next build owns complete bindings',async()=>{
  const frames=[],released=[];
  let clock=0;
  const env={performance:{now:()=>clock},atob,requestAnimationFrame:f=>frames.push(f),
    THREE:{BufferAttribute:class{},BufferGeometry:class{
      constructor(){this.userData={}} setAttribute(){} setIndex(){} dispose(){released.push(this)}
    }}};
  const mesh=vm.runInNewContext(read('engine/stages/stage-mesh.js')+'\nStageMesh',env);
  mesh.define('rig',[['head','lamp',0,'','']]);
  mesh.bind('rig',function* ({geometry:g}){
    g.stage=1;clock+=4;yield;g.stage=2
  });
  const stale=mesh.prepare('rig');
  const fresh=mesh.prepare('rig');
  assert.equal(frames.length,2);
  frames.shift()();await stale;
  assert.equal(released.length,1);assert.equal(released[0].stage,1);
  frames.shift()();await fresh;
  const [prepared]=mesh.parts('rig'),[immediate]=mesh.parts('rig');
  assert.notEqual(prepared.geometry,immediate.geometry);
  assert.equal(prepared.geometry.stage,2);assert.equal(immediate.geometry.stage,2);
  mesh.cancel();assert.equal(released.length,1)
});
test('a VTS switch never disposes the current venue with texture imports still pending',()=>{
  const source=read('engine/theatre.js'),frames=[],builds=[],failures=[];
  let waiting=true,time=0,loading=false;
  const env={window:{PerformerSource:{prepareScene:()=>waiting}},gl:{isContextLost:()=>false},
    world:null,track:{world:{scene:'noel'}},performance:{now:()=>time},requestAnimationFrame:fn=>frames.push(fn),
    StageMesh:{pending:()=>false},stageOutput:{begin:()=>true,loading:on=>loading=on,failed:r=>failures.push(r)},
    releaseScenery(){builds.push('retire')},buildScenery(){builds.push(env.world.scene)},invalidate(){}};
  const arrange=vm.runInNewContext(source.slice(source.indexOf('function arrange(){'),source.indexOf('function buildScenery(){'))+'\narrange',env);
  arrange();frames.shift()();assert.deepEqual(builds,[]);assert.equal(loading,true);
  env.track.world={scene:'tidal'};arrange();waiting=false;frames.shift()();
  assert.deepEqual(builds,[],'superseded');frames.shift()();
  assert.deepEqual(builds,['retire','tidal']);assert.equal(loading,false);
  waiting=true;arrange();time+=1900;frames.shift()();
  assert.deepEqual(failures,['build-failed']);assert.deepEqual(builds,['retire','tidal'])
});
test('covered geometry yields to programme, discards stale builds and preserves immediate cuts',()=>{
  const source=read('engine/theatre.js'),frames=[],done=[],failed=[],disposed=[];
  let now=0,loading=false;
  const env={window:{VenueChange:{coveredBuild:true}},gl:{isContextLost:()=>false},
    world:null,track:{world:{scene:'old'}},performance:{now:()=>now},requestAnimationFrame:f=>frames.push(f),
    StageMesh:{pending:()=>false},stageOutput:{begin:()=>true,verifying:true,loading:v=>loading=v,failed:r=>failed.push(r)},
    releaseScenery(){},*buildScenery(){
      const scene=env.world.scene;
      try{now+=12;yield;if(scene==='bad')throw Error('failed component');done.push(scene)}
      finally{disposed.push(scene)}
    },invalidate(){}};
  const arrange=vm.runInNewContext(source.slice(source.indexOf('function arrange(){'),source.indexOf('function buildScenery(){'))+'\narrange',env);
  arrange();frames.shift()();
  assert.deepEqual(done,[]);assert.equal(loading,true);
  env.track.world={scene:'next'};arrange();
  frames.shift()();assert.deepEqual(disposed,['old']);assert.equal(loading,true);
  frames.shift()();frames.shift()();assert.deepEqual(done,['next']);assert.equal(loading,false);
  env.track.world={scene:'bad'};arrange();frames.shift()();frames.shift()();
  assert.deepEqual(failed,['build-failed']);assert.equal(loading,false);
  env.window.VenueChange.coveredBuild=false;env.track.world={scene:'cut'};arrange();
  assert.deepEqual(done,['next','cut']);assert.equal(frames.length,0)
});
test('the native output animates only a validated cover while the desk is busy',()=>{
  const window=new EventTarget(),site='http://127.0.0.1:17420',frames=[],port={postMessage(){},close(){}};
  class ImageBitmap{width=1920;height=1080;close(){}}
  let animations=0,now=0;const draws=[];
  window.StageStinger={has:()=>true,prepare(){},frame:(kind,a,b,t)=>{
    draws.push([kind,a,b,t]);return {style:{},remove(){animations--}}
  }};
  const document={documentElement:{style:{}},body:{append(){animations++}},
    querySelector:()=>({getContext:()=>({transferFromImageBitmap(){}})})};
  vm.runInNewContext(read('integrations/obs/pgm.js'),{window,document,URLSearchParams,location:new URL(site+'/obs.html?native=1'),
    performance:{now:()=>now,timeOrigin:5400},ImageBitmap,requestAnimationFrame:fn=>frames.push(fn)});
  window.dispatchEvent(Object.assign(new Event('message'),{source:window,origin:site,data:'stage-port',ports:[port]}));
  function tick(ms){now+=ms;frames.splice(0).forEach(f=>f())}
  function send(data){port.onmessage({data});tick(0)}
  const clock={kind:'venueLed',at:5000,rate:1,fps:60};
  send({glass:false,venueMotion:clock,opaque:false});send(new ImageBitmap());tick(50);
  send({glass:false,venueMotion:clock,opaque:true});tick(50);
  assert.equal(animations,0);send(new ImageBitmap());tick(16);
  assert.equal(animations,0);tick(34);tick(50);assert.equal(animations,1);
  assert.equal(draws.length,2);assert.ok(Math.abs(draws[1][3]-.6)<1e-6);
  send({glass:false,venueMotion:null,opaque:false});const bad=new ImageBitmap();bad.width=0;send(bad);
  assert.equal(animations,1);send(new ImageBitmap());assert.equal(animations,0);
  tick(80);assert.equal(animations,0)
});
test('an unrecoverable venue shows a persistent fault until a verified recovery',()=>{
  const s=desk(),events=[];
  s.env.window.dispatchEvent=event=>events.push(event.detail.error);
  s.env.CustomEvent=CustomEvent;
  s.change.unavailable();s.change.unavailable();s.change.recovered();
  assert.deepEqual(events,[true,false])
});
