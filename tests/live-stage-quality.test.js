'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..', 'live-stage');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

function boot(saved, demo = false) {
  const store = new Map(saved ? [['livepv.stage.quality.1', saved]] : []);
  const context = {
    track: { world: { scene: 'celestia' } },
    params: new Set(demo ? ['demo'] : []),
    localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }
  };
  vm.createContext(context);
  vm.runInContext(read('stage-quality.js'), context);
  return { Q: context.StageQuality, context, store };
}
// Returns the first reading that asked for a switch.
function play(Q, fps, seconds, target = 60, from = 100) {
  for (let i = 0; i < seconds * fps; i++) {
    const rate = Q.frame(from + i / fps, true, target);
    if (rate != null) return rate;
  }
  return null;
}

test('fine quality is the default and performance mode turns every heavy layer off', () => {
  const { Q, store } = boot();
  assert.deepEqual({ ...Q.sample() }, { full: true, scale: 1, mirror: true, crystals: true });
  Q.set({ mirror: false });
  assert.deepEqual({ ...Q.sample() }, { full: true, scale: 1, mirror: false, crystals: true });
  Q.set({ mode: 'performance', mirror: true });
  assert.deepEqual({ ...Q.sample() }, { full: false, scale: 2 / 3, mirror: false, crystals: false });
  assert.equal(boot(store.get('livepv.stage.quality.1')).Q.state.mode, 'performance');
});

test('damaged settings fall back and demo mode leaves the saved choice alone', () => {
  assert.equal(boot('{bad').Q.state.mode, 'full');
  assert.equal(boot('{"mode":"ultra","mirror":"no"}').Q.sample().mirror, true);
  const { Q, store } = boot(null, true);
  Q.set({ mode: 'performance' });
  assert.equal(store.size, 0);
});

test('slow frames are reported only when they persist, on every stage', () => {
  assert.equal(play(boot().Q, 60, 30), null);
  assert.equal(play(boot().Q, 50, 30), null, 'small dips are tolerated');
  assert.equal(play(boot().Q, 30, 4), null, 'the first seconds after a stage change do not count');
  assert.equal(play(boot().Q, 30, 30), 30);
  assert.equal(play(boot().Q, 30, 30, 30), null, 'a 30 fps show is on target at 30');

  const light = boot();
  light.context.track.world.scene = 'shore';
  assert.equal(play(light.Q, 20, 30), 20);
  light.context.track.world.scene = null;
  assert.equal(play(light.Q, 20, 30, 60, 200), null, 'no stage, nothing to judge');
});

test('relief steps down from fine quality to performance to 30 fps, then stops asking', () => {
  const { Q, store } = boot();
  assert.equal(Q.state.fps, 60);
  assert.equal(Q.relief(), 'performance');
  Q.set({ mode: 'performance' });
  assert.equal(Q.relief(), 'rate');
  assert.equal(play(Q, 30, 30), 30, 'a stage that is still slow is reported again');
  Q.set({ fps: 30 });
  assert.equal(Q.relief(), null, 'the softer picture is never used unless automatic steps were ticked');
  Q.set({ adapt: true });
  assert.equal(Q.relief(), 'lean');
  Q.save();
  assert.equal(Q.sample().scale, 1 / 2);
  assert.equal(Q.relief(), null);
  assert.equal(play(Q, 10, 30, 30, 200), null, 'nothing left to offer');
  Q.set({ adapt: false });
  assert.equal(Q.sample().scale, 2 / 3, 'unticking brings the picture back');
  Q.set({ mode: 'full' });
  assert.equal(play(Q, 30, 30, 30, 300), null, '30 fps is the target now');
  assert.equal(play(Q, 15, 30, 30, 400), 15);
  assert.equal(boot(store.get('livepv.stage.quality.1')).Q.state.fps, 30);
  assert.equal(boot('{"fps":24}').Q.state.fps, 60);
});

test('a choice saved by 1.4.0 keeps its old reach until a mode is picked again', () => {
  const { Q, context, store } = boot('{"mode":"performance","mirror":true,"crystals":true,"auto":true,"seen":true}');
  assert.equal(Q.state.mode, 'performance');
  assert.equal(Q.state.adapt, false, 'the old tick never agreed to a lower frame rate');
  context.track.world.scene = 'shore';
  assert.equal(Q.state.mode, 'full');
  assert.equal(Q.sample().scale, 1);
  Q.set({ fps: 30 });
  assert.equal(boot(store.get('livepv.stage.quality.1')).Q.state.mode, 'performance', 'still remembered for celestia');
  assert.equal(Q.state.mode, 'full');
  Q.set({ mode: 'performance' });
  assert.equal(Q.sample().scale, 2 / 3);
});

test('a slow stage never changes a setting by itself', () => {
  const { Q, store } = boot();
  assert.equal(play(Q, 15, 120), 15);
  assert.equal(Q.state.mode, 'full');
  assert.equal(Q.state.fps, 60);
  assert.equal(store.size, 0);
  assert.match(read('stage-quality-ui.js'), /if\(Q\.state\.adapt\)\{/);
});

// Fences finish only when the test says so.
function fakeGL() {
  return {
    SYNC_STATUS: 1, SIGNALED: 2, SYNC_GPU_COMMANDS_COMPLETE: 3, lost: false, live: new Set(),
    isContextLost() { return this.lost; }, flush() {},
    fenceSync() { const s = { done: false }; this.live.add(s); return s; },
    getSyncParameter(s) { return s.done ? 2 : 0; },
    deleteSync(s) { this.live.delete(s); }
  };
}

test('pictures never queue more than two deep on a saturated graphics card', () => {
  const { Q } = boot();
  const gl = fakeGL();
  for (let i = 0; i < 2; i++) {
    assert.equal(Q.busy(gl, 1), false);
    Q.sent(gl, 1);
  }
  assert.equal(Q.busy(gl, 1.1), true);
  [...gl.live][0].done = true;
  assert.equal(Q.busy(gl, 1.2), false, 'one finished picture makes room');
  assert.equal(gl.live.size, 1);
  Q.sent(gl, 1.2);
  assert.equal(Q.busy(gl, 1.3), true);
  assert.equal(Q.busy(gl, 2.3), false, 'a driver that stopped answering cannot freeze the show');
  assert.equal(gl.live.size, 0, 'fences are released');
  Q.sent(gl, 3);
  gl.lost = true;
  assert.equal(Q.busy(gl, 3), false);
});

test('slow frame warnings and automatic quality do not carry across a hidden or held frame gap', () => {
  for (const auto of [false, true]) for (const recovered of [false, true]) {
    const { Q, context } = boot(JSON.stringify({mode:'full',adapt:auto,seen:true}));
    const notes = [], byId = new Map(), nodes = [];
    const el = (tag, text) => {
      const node = {
        tag, textContent:text || '', dataset:{}, children:[], classList:{toggle(){}},
        append(...children){this.children.push(...children);},
        before(){}, setAttribute(){}, addEventListener(){},
      };
      nodes.push(node);
      return node;
    };
    Object.assign(context, {
      window:{ready:true}, document:{body:el('body'),hidden:false},
      location:{search:''},URLSearchParams, places:{celestia:'synthetic stage'},
      el, $:id=>{if(!byId.has(id))byId.set(id,el('div'));return byId.get(id);},
      press(){}, invalidate(){}, notice:text=>notes.push(text), addEventListener(){},
      audio:{paused:false},program60:true,dispatch:{frame:0,fps:0,late:0,stamp:0},
    });
    vm.runInContext(read('stage-quality-ui.js'),context);
    const entry = read('dispatch.js');
    const begin = entry.indexOf('function countProgramFrame('), end = entry.indexOf('function updateDispatch(',begin);
    assert.ok(begin >= 0 && end > begin);
    vm.runInContext(entry.slice(begin,end),context);
    context.StageQualityUI.sync();
    const warning = nodes.find(node=>node.id==='qualityNote');
    const frames = (start,count,fps=30) => {
      for(let i=0;i<count;i++) context.countProgramFrame(start+i/fps);
    };

    frames(100,170); // the 3s grace period, then five slow half-second readings
    assert.equal(Q.state.mode,'full');
    assert.equal(warning.hidden,true);
    assert.deepEqual(notes,[]);
    // Hidden windows and held output omit dispatch frame callbacks; no samples
    // arrive during this gap even though the last few samples were slow.
    if(recovered) {
      frames(130,180,60); // normal frames recovered after the gap
      assert.equal(Q.state.mode,'full');
      assert.equal(warning.hidden,true);
      assert.deepEqual(notes,[]);
    }
    const resumed=recovered?133:130;
    frames(resumed,76);
    assert.equal(Q.state.mode,'full');
    assert.equal(warning.hidden,true);
    assert.deepEqual(notes,[]);
    // A genuinely new uninterrupted slow period must still warn or switch.
    frames(resumed+76/30,35);
    if(auto){
      assert.equal(Q.state.mode,'performance');
      assert.equal(notes.length,1);
    } else {
      assert.equal(Q.state.mode,'full');
      assert.equal(warning.hidden,false);
      assert.equal(warning.dataset.kind,'slow');
    }
  }
});

test('a report is followed by a quiet period', () => {
  const { Q } = boot();
  assert.equal(play(Q, 20, 20), 20);
  assert.equal(play(Q, 20, 30, 60, 112), null);
});

test('large stage models are declared for packaging but loaded on demand', () => {
  const html = read('index.html');
  assert.match(html, /<link rel="stage-model" data-stage="celestia" href="engine\/stages\/celestia\/model\.js">/);
  assert.doesNotMatch(html, /<script[^>]+celestia\/model\.js/);
  const { Q } = boot();
  for (const id of Q.heavy) assert.match(read('engine/sets.js'), new RegExp(`\\b${id}:'`));
});

test('quality wording is translated in every language', () => {
  const rows = {};
  for (const file of ['lang-desk.js', 'lang-live.js', 'lang-stage.js'])
    vm.runInNewContext(read(file), { window: { StageLocale: { add: t => Object.assign(rows, t) } } });
  const ui = read('stage-quality-ui.js');
  const phrases = [...ui.matchAll(/'([^'\n]*[\u3400-\u9fff][^'\n]*)'/g)].map(m => m[1])
    .filter(s => !/^(?:「|」|）|畫面跟不上|畫面還是跟不上| FPS)/.test(s)); // assembled sentences are listed below
  phrases.push('畫面跟不上，目前約 {0} FPS（目標 {1}）。可以切換高效能，或把幀率降到 30 FPS。',
    '畫面還是跟不上，目前約 {0} FPS（目標 {1}）。把幀率降到 30 FPS 可再減輕負擔。',
    '「星穹歌劇院」是最精緻的舞台，比其他舞台更吃顯示卡。開播前先播一段副歌，不順就用高效能模式。');
  assert.ok(phrases.length > 15);
  for (const phrase of phrases) assert.equal(rows[phrase]?.length, 4, phrase);
});


test('rapid venue selections only build or report failure for the latest model request', async () => {
  // Keep the scene picker, planner dispatch and script-loader deduplication real.
  // Manually settle the generated scripts; count resource work at the WebGL boundary.
  const sections = (file, start, end) => {
    const source = read(file);
    const a = source.indexOf(start), b = source.indexOf(end, a);
    assert.ok(a >= 0 && b > a, start);
    return source.slice(a, b);
  };
  function fixture() {
    const scripts = new Map(), inserts = [], builds = [], releases = [], failures = [];
    const env = {
      window: {}, opts: {place:'shore',style:'fixed'}, wallFocus:{active:false},
      editedStarts:false, liveLook:null, bus:{mode:'auto'}, track:{world:{scene:'shore'},meta:{}},
      songSource:{}, plan:[], world:null, activeStylePersonality:()=>({}), pulseSetting:()=>1,
      LivePV:{plan:({settings})=>({world:{scene:settings.place},meta:{}})},
      prepareShow(){}, syncControls(){}, resolveShowWall(){}, schedule:()=>[], invalidate(){},
      document:{
        querySelector(selector){const id=selector.match(/data-stage="([^"]+)"/)[1];return {getAttribute:()=>id}},
        createElement:()=>({}), head:{append(s){scripts.set(s.src,s);inserts.push(s.src)}}
      },
      stageOutput:{loading(){},begin:()=>true,failed:(why,e)=>failures.push([why,e.message])},
      releaseScenery:()=>releases.push(env.world.scene),buildScenery:()=>builds.push(env.world.scene)
    };
    const api=vm.runInNewContext(read('engine/stages/stage-mesh.js')+'\n'+
      sections('engine/theatre.js','function arrange(){','function buildScenery(){')+
      sections('director.js','function makeShow(','function atShot(')+
      sections('desk.js','function pref(','// Factory styles')+
      '\n;({select:id=>pref("place",id),define:id=>StageMesh.define(id,[])})',env);
    async function settle(id,ok=true){
      if(ok){api.define(id);scripts.get(id).onload()}else scripts.get(id).onerror();
      await new Promise(resolve=>setImmediate(resolve));
    }
    return {select:api.select,settle,builds,releases,failures,inserts};
  }
  const f=fixture();
  for(const id of ['celestia','tidal','celestia','tidal','celestia'])f.select(id);
  assert.deepEqual(f.inserts,['celestia','tidal']);
  assert.deepEqual(f.releases,[], 'the live picture stays on air while loading');
  await f.settle('tidal');
  assert.deepEqual(f.builds,[], 'stale success must not affect the current picture');
  await f.settle('celestia');
  assert.deepEqual(f.builds,['celestia']);
  assert.deepEqual(f.releases,['celestia']);
  f.select('tidal');
  assert.deepEqual(f.builds,['celestia','tidal'], 'a ready venue still switches immediately');

  const g=fixture();
  for(const id of ['celestia','tidal','celestia'])g.select(id);
  await g.settle('tidal',false);
  assert.deepEqual(g.failures,[], 'stale failure must not start recovery');
  await g.settle('celestia',false);
  assert.deepEqual(g.failures,[['model-failed','Missing stage model celestia']]);
  g.select('celestia');await g.settle('celestia');
  assert.deepEqual(g.builds,['celestia'], 'the current venue remains retryable');
});

test('single-camera flashes and dips keep the switch point, downstream levels and both preview feeds', () => {
  const nop=()=>{}, frames=[], levels=[];
  const paper=()=>({canvas:{}, save:nop, restore:nop, fillRect:nop, clearRect:nop,
    beginPath:nop,closePath:nop,moveTo:nop,lineTo:nop,rect:nop,clip:nop,stroke:nop,
    drawImage(source){this.canvas.id=source.id},
    createRadialGradient:()=>({addColorStop:nop})});
  const bus={mode:'auto',pg:0,pv:1,fade:0,level:0}, canvas={};
  const env=vm.createContext({
    window:{}, document:{addEventListener:nop}, $:()=>({getContext:paper}), paper, canvas,
    W:1920,H:1080,rad:Math.PI/180,program60:true,view:'basic',bus,channels:[0,1],
    layers:{preview:'raw',fx:[{}]},world:{scene:'tidal'},opts:{opacity:0},player:{material:{}},
    plan:[{rig:{},end:5}],atShot:()=>0,dispatch:{},frameLook:null,camera:()=>({}),track:{phrases:[]},
    programRig:id=>({id,h:2,x:0}),poseFor:r=>r,mixLevel:()=>bus.level,opacityOf:()=>0,planFrame:()=>({}),
    FlyDesk:{state:{},adjust:p=>p,preview:p=>p,memoryFeed:nop,output:(_c,_t,_ps,_p,_look,f)=>levels.push(f)},
    stageOutput:{accept:()=>true},prepareDSK:nop,updateWall:nop,updateScreens:nop,stageShow:nop,
    render:(_t,p,_key,span)=>{canvas.id=p.id;frames.push([p.id,span&&Array.from(span)])},
    wash:nop,paintLayers:nop,routeSubmix:nop,smooth:()=>0,clamp:x=>x,mix:(a,b,k)=>a+(b-a)*k
  });
  const api=vm.runInContext(read('mixer.js')+'\n;({redraw,pg,A,B,drawSplit1x3,drawStandWipe})',env);
  env.previewDue=()=>true;
  env.refreshMonitors=nop;
  for(const [effect,f,id] of [['flash',.449,0],['flash',.45,1],['dip',.5,0],['dip',.501,1]]){
    bus.transition=effect;bus.level=f;
    for(const [view,mode] of [['basic','auto'],['pro','auto'],['basic','manual']]){
      env.view=view;bus.mode=mode;frames.length=0;
      api.redraw(1,1);
      assert.equal(api.pg.canvas.id,id);
      assert.equal(levels.at(-1),f);
      assert.deepEqual(frames,view==='basic'&&mode==='auto'?[[id,null]]:[[0,null],[1,null]]);
    }
  }
  bus.mode='auto';bus.transition='mix';bus.level=.5;frames.length=0;
  api.redraw(1,1);
  assert.deepEqual(frames,[[0,null],[1,null]], 'a dissolve still uses both current views');
  bus.transition='wipe';
  for(const [view,verifying] of [['basic',false],['basic',true],['pro',false]]){
    env.view=view;env.stageOutput.verifying=verifying;frames.length=0;
    api.redraw(1,1);
    assert.deepEqual(frames,view==='basic'&&!verifying?
      [[0,[741,1920]],[1,[0,1179]]]:[[0,null],[1,null]]);
  }
  frames.length=0;
  api.drawSplit1x3(1,{splitRigs:[{id:2},{id:1},{id:0}]},api.A,{});
  assert.deepEqual(frames,[[2,[640,1280]],[1,[640,1280]],[0,[640,1280]]]);
  for(const right of [false,true]){
    frames.length=0;
    api.drawStandWipe(1,{id:0},{id:1},.25,right);
    const left=[0,480],rest=[480,1920];
    assert.deepEqual(frames,[[0,right?left:rest],[1,right?rest:left]]);
  }
});

test('real stage batches retain every instance and only fixed geometry uses native bounds', () => {
  const env=vm.createContext({window:{},HazeWall:{clock:{value:0}}});
  vm.runInContext(read('engine/three.js'),env);
  const T=env.THREE=env.window.THREE;
  const stages=vm.runInContext(read('engine/stages/stage.js')+'\n;LiveStages',env);
  const root=new T.Group(), objects=[];
  stages.add('fixture',k=>{
    const box=new T.BoxGeometry(),size=k.V(1,1,1);
    for(const x of [30,31])k.place(box,k.V(x,0,-5),size,k.Q(),0xffffff,1);
    const wind=k.shader('void main(){}',{},{defines:{WIND:1}});
    k.place(box,k.V(30,0,-5),size,k.Q(),0xffffff,wind);
    k.glow(k.V(30,0,-5),5,0xffffff);
  });
  const set=stages.build('fixture',root,{getRenderTarget:()=>null,setRenderTarget(){},clear(){},render(){}});
  root.traverse(o=>{if(o.isInstancedMesh)objects.push(o)});
  const fixed=objects.find(o=>o.userData.finish===1);
  assert.equal(fixed.frustumCulled,true);
  assert.equal(fixed.count,2);
  assert.equal(objects.length,3);
  assert.ok(objects.every(o=>o===fixed||!o.frustumCulled));
  const lens=new T.PerspectiveCamera(45,16/9,.06,130);
  const inView=x=>{
    lens.position.x=x;lens.updateMatrixWorld();
    return new T.Frustum().setFromProjectionMatrix(new T.Matrix4()
      .multiplyMatrices(lens.projectionMatrix,lens.matrixWorldInverse)).intersectsObject(fixed);
  };
  assert.equal(inView(0),false);
  assert.equal(inView(30),true);
  assert.equal(inView(0),false);
  assert.equal(fixed.count,2);
  set.dispose();
});

test('the theatre and its post-processing scripts parse as browser scripts', () => {
  for(const file of ['engine/theatre.js','engine/ocean.js','engine/stages/noel.js','engine/stages/celestia/celestia.js']){
    new vm.Script(read(file),{filename:file});
  }
});
