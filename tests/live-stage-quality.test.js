'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..', 'live-stage');

test('only small operator pictures can use the preview target, never key, wipe, or large PVW',()=>{
 const code=fs.readFileSync(path.join(root,'mixer.js'),'utf8');
 const seen=[],copied=[],B={canvas:{width:1920,height:1080},clearRect(){},drawImage(...args){copied.push(args.length)}};
 const c={B,canvas:{},window:{devicePixelRatio:1},pvw:B,W:1920,isLite:false,
  stageOutput:{monitorSurface:()=>({width:960,height:540})},
  render:(t,p,k,s,r)=>seen.push(!!r),wash(){},blit(){copied.push(0)}};
 vm.runInNewContext(code.slice(code.indexOf('let previewWidth='),code.indexOf('const wipeSkew='))+';previewWidth=760;',c);
 c.feedCamera(0,{},B,false,null,true);
 c.feedCamera(0,{},B);
 c.feedCamera(0,{},B,true,null,true);
 c.feedCamera(0,{},B,false,[80,1700],true);
 c.window.devicePixelRatio=2;
 c.feedCamera(0,{},B,false,null,true);
 assert.deepEqual(seen,[true,false,false,false,false]);
 assert.deepEqual(copied,[9,0,0,0,0])
});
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

test('a held programme resumes without polling syncs from the lost context', () => {
  const { Q } = boot();
  const gl = Object.assign(fakeGL(), { canvas: new EventTarget() });
  Q.busy(gl, 1);
  Q.sent(gl, 1);
  Q.sent(gl, 1);
  gl.lost = true;
  gl.canvas.dispatchEvent(new Event('webglcontextlost'));
  // The held desk skips busy() until after recovery.
  gl.live.clear();
  gl.lost = false;
  gl.canvas.dispatchEvent(new Event('webglcontextrestored'));
  gl.getSyncParameter = gl.deleteSync = () => assert.fail('used a stale WebGLSync');
  assert.equal(Q.busy(gl, 1.2), false);

  const next = Object.assign(fakeGL(), { canvas: new EventTarget() });
  Q.busy(next, 2);
  Q.sent(next, 2);
  Q.sent(next, 2);
  gl.canvas.dispatchEvent(new Event('webglcontextlost'));
  assert.equal(Q.busy(next, 2.1), true, 'retired surfaces cannot drop current work');
  next.canvas.dispatchEvent(new Event('webglcontextlost'));
  assert.equal(Q.busy(next, 2.2), false);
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

test('every local stage model is declared for packaging and only the chosen venue loads', () => {
  const html = read('index.html');
  const stages = path.join(root,'engine','stages');
  const ids = fs.readdirSync(stages).filter(id => fs.existsSync(path.join(stages,id,'model.js')));
  const links = Array.from(html.matchAll(/<link rel="stage-model" data-stage="(\w+)" href="engine\/stages\/\1\/model\.js">/g),m=>m[1]);
  assert.ok(ids.includes('tidal') && ids.includes('celestia'));
  assert.deepEqual(links.sort(),ids.sort());
  assert.doesNotMatch(html, /<script[^>]+\/model\.js/);
  const { Q } = boot();
  for (const id of Q.heavy) assert.match(read('engine/sets.js'), new RegExp(`\\b${id}:'`));
});

test('a song reload can hint one declared model, never execute it or choose the next venue',async()=>{
  const html=read('index.html');
  assert.ok(html.lastIndexOf('rel="stage-model"')<html.indexOf('src="engine/stages/stage-mesh.js"'));
  const nodes=[],values=new Map();
  const sessionStorage={getItem:key=>values.get(key),removeItem:key=>values.delete(key),setItem:(key,v)=>values.set(key,v)};
  const document={
    querySelector:q=>q==='link[rel="stage-model"][data-stage="tidal"]'?{getAttribute:()=>'/tidal.js'}:null,
    createElement:tag=>({tag}),head:{append:el=>nodes.push(el)}
  };
  const start=(store=sessionStorage)=>vm.runInNewContext(read('engine/stages/stage-mesh.js')+'\nStageMesh',{document,sessionStorage:store});
  const original=start();
  original.hintNext('tour');
  assert.equal(values.size,0);
  original.hintNext('tidal');
  assert.equal(nodes.length,0);
  const [key]=values.keys();
  const next=start();
  assert.deepEqual({...nodes[0]},{tag:'link',rel:'preload',as:'script',href:'/tidal.js'});
  assert.equal(next.has('tidal'),false);
  assert.equal(next.pending('tidal'),true);
  assert.equal(values.size,0);
  start();
  for(const id of ['removed','../other','tidal"],script,[data-stage="tidal']){
    values.set(key,id);start();assert.equal(values.size,0);
  }
  assert.equal(nodes.length,1);
  const blocked=start({getItem(){throw Error('storage disabled')}});
  blocked.hintNext('tidal');
  const load=blocked.load('tidal');
  assert.equal(nodes.at(-1).tag,'script');
  blocked.define('tidal',[]);
  nodes.at(-1).onload();
  await load;
  assert.equal(blocked.has('tidal'),true);
});

test('model decoding keeps the byte layout in modern and legacy renderers',()=>{
  const mesh=read('engine/stages/stage-mesh.js');
  const source=mesh.slice(mesh.indexOf('function bytes('),mesh.indexOf('function parts('));
  const raw=Buffer.from(Array.from({length:257},(_,i)=>i&255));
  for(const native of [false,true]){
    class Bytes extends Uint8Array {}
    let calls=0;
    Bytes.fromBase64=native ? s=>{calls++;return Bytes.from(Buffer.from(s,'base64'))} : undefined;
    const decode=vm.runInNewContext(source+'\nbytes',{atob,Uint8Array:Bytes});
    const value=decode(raw.toString('base64'));
    assert.deepEqual(Buffer.from(value.buffer),raw);
    assert.equal(calls,Number(native));
  }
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
  for (const phrase of phrases) assert.equal(rows[phrase]?.length, 5, phrase);
});


test('on-air shader preparation queues only the venue and relevant passes without a draw', () => {
  const setup=read('engine/theatre.js');
  const code=setup.slice(setup.indexOf('function prepareStagePrograms(){'),setup.indexOf('function fetchModel(scene)'));
  const calls=[],linked=[];
  const pass=name=>({prepare(materials){calls.push(name);materials.add(name)}});
  const env={program60:true,world:{scene:'tidal'},scenery:{},environment:{},lens:{},prepareStageEffects:()=>false,
    stageOutput:{linkVenue:m=>linked.push(...m)},
    renderer:{extensions:{has:name=>name==='KHR_parallel_shader_compile'},
      compile:(group,camera,scene)=>{
        assert.equal(group,env.environment);assert.equal(camera,env.lens);assert.equal(scene,undefined);
        calls.push('venue');return new Set(['venue']);
      }},
    filterGlow:pass('bloom'),grade:pass('grade'),water:pass('water')};
  const prepare=vm.runInNewContext(code+'\nprepareStagePrograms',env);
  for(const scene of ['tidal','celestia','noel','glacier']){
    env.world.scene=scene;prepare();
    assert.deepEqual(linked.splice(0),calls,'the first draw must also wait for post and sky programs');
    assert.deepEqual(calls.splice(0),['venue','bloom','grade',...(scene==='glacier'?['water']:[])]);
  }
  env.program60=false;prepare();
  env.program60=true;env.renderer.extensions.has=()=>false;prepare();
  assert.deepEqual(calls,[],'standalone and unsupported renderers still compile on demand');
});

test('chat warms only ready venue materials and keeps the exact opening rig hidden until playback', () => {
  const setup=read('engine/theatre.js'), space=read('space.js');
  const code=setup.slice(setup.indexOf('function prepareStagePrograms(){'),setup.indexOf('function fetchModel(scene)'))+
    space.slice(space.indexOf('function setupProjection('),space.indexOf('function stageProjection('));
  const calls=[],roots=[],pass={prepare(){}};
  let ready=false;
  const pending={program:{},isReady:()=>ready,getUniforms:()=>calls.push('linked')};
  const stale={program:undefined,isReady(){assert.fail('retired program');}};
  const env={
    program60:true,world:{scene:'tidal'},environment:{},lens:{},lettering:{},session:{},
    scenery:{userData:{lampGains:[1]},add:g=>roots.push(g)},T:{Group:class{}},
    opts:{style:'auto',atmosphere:'auto',fx:1},quickTweaks:{lessFx:false},
    frameLook:{talk:true,shot:{}},airFX:{airGain:{value:1}},resolvedAtmosphere:()=> 'mist',
    stageProjection:(g,prepare)=>{calls.push(prepare?'prepare':'live');return ()=>assert.fail('preparation ran a cue');},
    LiveVJ:{prepareSilk:()=>calls.push('LED')},
    renderer:{extensions:{has:()=>true},compile:()=>[pending,pending,stale,undefined],
      properties:{get:p=>({currentProgram:p})}},
    filterGlow:pass,grade:pass,water:pass
  };
  const api=vm.runInNewContext(code+'\n({prepareStagePrograms,stageShow,prepareStageEffects})',env);
  env.quickTweaks.lessFx=true;api.prepareStagePrograms();
  env.quickTweaks.lessFx=false;env.world.scene='studio';api.prepareStagePrograms();
  assert.deepEqual(calls,[]);
  env.world.scene='tidal';env.opts.atmosphere='off';api.prepareStagePrograms();
  assert.equal(roots.length,0);
  env.opts.atmosphere='auto';api.prepareStagePrograms();api.stageShow();
  assert.equal(roots.length,1);
  assert.equal(roots[0].visible,false);
  assert.equal(env.airFX.airGain.value,0);
  assert.deepEqual(calls,['LED','LED','prepare']);
  ready=true;api.stageShow();api.stageShow();
  assert.equal(env.lettering.pending,null);
  env.frameLook.talk=false;api.stageShow();
  assert.deepEqual(calls,['LED','LED','prepare','linked']);
  assert.equal(roots.length,1);
  assert.equal(roots[0].visible,true);
  env.frameLook.talk=true;api.stageShow();
  assert.equal(roots[0].visible,false);
  // The user can open the stage mid-song with no chat shot.
  const waiting = new Set([pending, {...pending}, {...pending}]);
  env.lettering.pending=waiting;
  env.frameLook.talk=false;ready=false;api.stageShow();
  assert.equal(waiting.size,3);
  assert.equal(roots[0].visible,true);
  ready=true;api.stageShow();
  assert.equal(waiting.size,1);
  api.stageShow();
  assert.equal(env.lettering.pending,null);
  assert.equal(calls.filter(c=>c==='linked').length,4);
});

test('hosted 60 fps warmup uses only the requested lyric masks and light paths off air', () => {
  const setup=read('obs-sync.js');
  const env={
    window:{StageHost:{active:true}},program60:true,tau:Math.PI*2,
    track:{world:{scene:'tidal'}},opts:{wall:'auto',fx:true},quickTweaks:{},
    J:{ENTER:{split:{pieces:true}},EXIT:{shatter:{pieces:true}}},authored:[{cut:{enter:'split'}}]
  };
  const warm=vm.runInNewContext(setup.slice(setup.indexOf('function warmCutMasks('),
    setup.indexOf('function warmNativeGraphics('))+'\nwarmCutMasks',env);
  function exercise(){
    const layer={},calls=new Set();
    let depth=0;
    const g={
      save(){depth++},restore(){assert.ok(depth>0);depth--},
      beginPath(){},closePath(){},translate(){},rotate(){},scale(){},lineTo(){},arc(){},
      clip(){calls.add('clip')},stroke(){calls.add('light')},
      drawImage(source){assert.equal(source,layer);assert.ok(depth>0)}
    };
    warm(g,layer);
    assert.equal(depth,0);
    return [...calls].sort();
  }
  assert.deepEqual(exercise(),['clip','light']);
  env.program60=false;assert.deepEqual(exercise(),[]);
  env.program60=true;env.window.StageHost.active=false;assert.deepEqual(exercise(),[]);
  env.window.StageHost.active=true;env.quickTweaks.lessFx=true;assert.deepEqual(exercise(),['clip']);
  env.authored=[{cut:{exit:'shatter'}}];assert.deepEqual(exercise(),['clip']);
  env.authored=[];assert.deepEqual(exercise(),[]);
  env.quickTweaks.lessFx=false;assert.deepEqual(exercise(),['light']);
  env.track.world.scene='studio';assert.deepEqual(exercise(),[]);
  env.track.world.scene='tidal';env.opts.fx=false;assert.deepEqual(exercise(),[]);
  env.opts.wall='tunnel';assert.deepEqual(exercise(),['light']);
});

test('wipe warmup checks parallel completion before link status and stops when in use or lost', () => {
  function open(parallel=true) {
    const queue=[],calls=[];
    let ready=false,lost;
    const noop=()=>{};
    const gl={
      isContextLost:()=>false,LINK_STATUS:42,getExtension:name=>parallel&&name==='KHR_parallel_shader_compile'?{COMPLETION_STATUS_KHR:41}:null,
      createShader:()=>({}),deleteShader:noop,shaderSource:noop,compileShader:noop,createProgram:()=>({}),deleteProgram:noop,attachShader:noop,detachShader:noop,
      linkProgram(){calls.push('link');},
      getProgramParameter(_id,key){if(key===41)return ready;assert.equal(key,42);calls.push('status');return true;},
      getUniformLocation:()=>({}),useProgram:noop,viewport:noop,uniform2f:noop,uniform1f:noop,uniform1fv:noop,
      drawArrays(){calls.push('draw');}
    };
    const canvas={getContext:()=>gl,addEventListener(name,fn){if(name==='webglcontextlost')lost=fn;}};
    const env={window:{},document:{createElement:()=>canvas},setTimeout:fn=>queue.push(fn)};
    vm.runInNewContext(read('stinger.js'),env);
    const wipe=env.window.StageStinger;
    wipe.prepare('tide');wipe.prepare('tide');
    assert.deepEqual(calls,['link']);
    assert.equal(queue.length,1);
    return {calls,queue,complete(){ready=true;},lose:()=>lost({preventDefault:noop}),run:()=>queue.shift()(),
      draw:()=>wipe.draw({canvas:{width:1920,height:1080},save:noop,restore:noop,setTransform:noop,drawImage:noop},'tide',1,0,.5)};
  }
  const q=open();q.run();assert.deepEqual(q.calls,['link']);
  q.complete();q.run();assert.deepEqual(q.calls,['link','status','draw']);assert.equal(q.queue.length,0);
  const taken=open();taken.complete();taken.draw();taken.run();assert.deepEqual(taken.calls,['link','status','draw']);
  const lost=open();lost.run();lost.lose();lost.run();assert.deepEqual(lost.calls,['link']);assert.equal(lost.queue.length,0);
  const slow=open();
  for(let n=0;n<160&&slow.queue.length;n++)slow.run();
  assert.equal(slow.queue.length,0);assert.deepEqual(slow.calls,['link']);
  slow.complete();slow.draw();assert.deepEqual(slow.calls,['link','status','draw']);
  const fallback=open(false);fallback.run();assert.deepEqual(fallback.calls,['link','status','draw']);
});

test('switching venues retires pending shader variants without blocking the next build', () => {
  const src = read('engine/theatre.js');
  const code = src.slice(src.indexOf('function retireMaterials('), src.indexOf('function releaseScenery('));
  for (const finish of ['linked', 'lost', 'replaced']) {
    const events = [], tasks = [];
    let ready = false, lost = false, checks = 0;
    const active = { dispose: () => events.push('active') };
    const early = { dispose: () => events.push('early') };
    const fresh = { dispose: () => events.push('fresh') };
    const pending = { program: {}, isReady() { checks++; return ready; } };
    const linked = { program: {}, isReady: () => true };
    const renderer = { properties: new Map([
      [active, { programs: new Map([[1,linked]]) }],
      [early, { programs: new Map([[1,linked], [2,pending]]) }]
    ]) };
    const cleanup = vm.runInNewContext(code+'\ncleanup', {
      renderer, gl:{isContextLost:()=>lost}, setTimeout:fn=>tasks.push(fn)
    });
    const geometry = { dispose: () => events.push('geometry') };
    cleanup({traverse(fn) {
      fn({geometry,material:[active,early]});fn({geometry,material:early});fn({material:fresh});
    }, removeFromParent(){events.push('detached');}});
    assert.deepEqual(events, ['active','fresh','geometry','detached']);
    assert.equal(tasks.length, 1);
    tasks.shift()();
    assert.equal(tasks.length, 1);
    assert.equal(checks, 2);
    if (finish==='linked') ready = true;
    if (finish==='lost') lost = true;
    if (finish==='replaced') renderer.properties = new Map();
    tasks.shift()();
    assert.equal(checks, finish==='linked' ? 3 : 2);
    assert.deepEqual(events, ['active','fresh','geometry','detached','early']);
    assert.equal(tasks.length, 0);
  }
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

test('Celestia honours the floor finish without overriding the operator mirror budget',()=>{
  const src=read('engine/stages/celestia/celestia.js');
  const x={mirrorOn:{value:0}};
  const deck=vm.runInNewContext(src.slice(src.indexOf('const mirrorGain='),src.indexOf('const floorM=make('))+
    '\n;({setDeckReflection,mirrorGain})',{X:x});
  for(const allowed of [true,false]){
    for(const finish of ['venue','dry','soft','glass','dry','venue']){
      deck.setDeckReflection(finish,allowed);
      assert.equal(x.mirrorOn.value,+(allowed&&['venue','glass'].includes(finish)));
      const gain=deck.mirrorGain.value;
      if(finish==='dry')assert.equal(gain,0);
      if(finish==='soft')assert.ok(gain>0&&gain<1);
      if(finish==='glass')assert.ok(gain>1);
      if(finish==='venue')assert.equal(gain,1)
    }
  }
});

test('real stage batches retain every instance and only fixed geometry uses native bounds', () => {
  const env=vm.createContext({window:{},HazeWall:{clock:{value:0}}});
  vm.runInContext(read('engine/three.js'),env);
  const T=env.THREE=env.window.THREE;
  env.atob=atob;
  for(const f of ['room-map','surfaces'])vm.runInContext(read('engine/stages/'+f+'.js'),env);
  const stages=vm.runInContext(read('engine/stages/stage.js')+'\n;LiveStages',env);
  const root=new T.Group(), objects=[],finishes=[];
  stages.add('fixture',k=>{
    k.hooks.push((t,level,cue,finish)=>finishes.push(finish));
    const box=new T.BoxGeometry(),size=k.V(1,1,1);
    for(const x of [30,31])k.place(box,k.V(x,0,-5),size,k.Q(),0xffffff,1);
    const wind=k.shader('void main(){}',{},{defines:{WIND:1}});
    k.place(box,k.V(30,0,-5),size,k.Q(),0xffffff,wind);
    k.glow(k.V(30,0,-5),5,0xffffff);
  });
  const depth=[],targets=[];
  let target='prior',released=0;
  const renderer={getRenderTarget:()=>target,setRenderTarget:t=>target=t,clear(){},render(scene){
    depth.push(scene.overrideMaterial);targets.push(target)
  }};
  const set=stages.build('fixture',root,renderer);
  for(const key of ['dry','soft','glass','venue'])set.update(1,0,false,key);
  assert.deepEqual(finishes,['venue','dry','soft','glass','venue']);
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
  depth[0].addEventListener('dispose',()=>released++);
  set.dispose();
  const steps=stages.buildSteps('fixture',new T.Group(),renderer);
  let part;
  do{part=steps.next()}while(!part.done);
  part.value.dispose();
  assert.equal(depth[0],depth[1]);assert.equal(released,0);
  assert.notEqual(targets[0],targets[1]);assert.equal(target,'prior');
  stages.releaseDepth(renderer);assert.equal(released,1);
  stages.build('fixture',new T.Group(),renderer).dispose();
  assert.notEqual(depth[2],depth[0]);
  renderer.render=()=>{throw Error('lost')};
  assert.throws(()=>stages.build('fixture',new T.Group(),renderer),/lost/);
  assert.equal(target,'prior');
  stages.releaseDepth(renderer);
});

test('silk LED ribbons keep their on-screen path, weight and intensity as the clock advances', () => {
  const wall = read('wall.js');
  const vj = wall.slice(wall.indexOf('window.LiveVJ='), wall.indexOf('return {feed,sample,'));
  const { sin, cos } = Math;
  const env = {
    window: {}, sin, cos, clamp: x => x, blend: (_a, _b, u) => [u, 0, 0]
  };
  const draw = vm.runInNewContext(vj + 'return classic})()', env);
  let probes = 0;
  const adapter = name => ({
    getExtension(key) {
      probes++;
      return key === 'WEBGL_debug_renderer_info' && name ? { UNMASKED_RENDERER_WEBGL: 7 } : null;
    },
    getParameter(id) { return id === 7 ? name : ''; }
  });
  const uhd = adapter('ANGLE (Intel, Intel(R) UHD Graphics 770 (0x00004680) Direct3D11 vs_5_0 ps_5_0, D3D11)');
  let scratchRequests = 0;
  env.paper = () => { scratchRequests++; return null; };
  for (const [clock, power, gl, diagonal] of [
    [0, 0, undefined, false],
    [23.617, .83, uhd, true],
    [194.1, 1, uhd, true],
    [1.28, .12, adapter('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11)'), false],
    [1.28, .12, adapter('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Vulkan)'), false],
    [1.28, .12, adapter('ANGLE (NVIDIA, NVIDIA GeForce GTX 1660 D3D11)'), false],
    [3.9, .3, adapter('ANGLE (Intel, Intel(R) HD Graphics 630, D3D11)'), true],
    [23.617, .83, adapter('ANGLE (Intel, Intel(R) UHD Graphics 630, Metal)'), false],
    [1.28, .12, adapter('ANGLE (Intel, Intel(R) Arc(TM) A750 Graphics, D3D11)'), false],
    [194.1, 1, adapter(null), false],
    [2, .5, { getExtension() { throw Error('restricted'); } }, false]
  ]) {
    env.gl = gl;
    let row = 0, column, matrix = [1, 0, 0, 1, 0, 0];
    draw({
      transform(...m) { matrix = m; },
      beginPath() { column = 0; },
      lineTo(x, y) {
        const [a, b, c, d, e, f] = matrix;
        const px = column++ * 8 - 520, u = row / 43;
        const py = 104 * sin(.006 * px - clock * .81 + 1.5 * u)
          + (45 + power * 45) * cos(.0094 * px + clock * .42 - 2 * u)
          + (u - .5) * 154 * cos(.008 * px + clock * .76);
        assert.ok(Math.abs(a * x + c * y + e - px) < 1e-9);
        assert.ok(Math.abs(b * x + d * y + f - py) < 1e-9);
      },
      stroke() {
        const [a, b, c, d] = matrix, bright = row % 11 === 0;
        assert.equal(column, 131);
        assert.equal(a * c + b * d, 0);
        assert.equal(Math.hypot(a, b), Math.hypot(c, d));
        assert.ok(Math.abs(this.lineWidth * Math.hypot(a, b) - (bright ? 1.9 : 1.05)) < 1e-9);
        assert.equal(this.strokeStyle, `rgba(${Math.round(255 * row / 43)},0,0,${bright ? .75 : .29})`);
        row++;
      }
    }, { mode: 'silk', clock, power });
    assert.equal(row, 44);
    assert.equal(matrix[1] !== 0, diagonal);
  }
  assert.equal(probes, 8, 'a repeated frame on the same WebGL context needs no device query');
  assert.equal(scratchRequests, 1, 'only RTX on D3D11 opts into the auxiliary layer');
});

test('the RTX silk layer covers the same 44 curves, including pixel edges, crossings and flat segments', () => {
  const wall = read('wall.js');
  const vj = wall.slice(wall.indexOf('window.LiveVJ='), wall.indexOf('return {feed,sample,'));
  const { sin, cos } = Math;
  let canvases = 0, probes = 0, images = 0, uploads = 0, lost = false, black = false;
  const image = { data: new Uint8ClampedArray(1024 * 512 * 4) };
  const layer = {
    canvas: {}, isContextLost() { return lost; },
    createImageData(w,h) { assert.deepEqual([w,h],[1024,512]); return image; },
    putImageData(frame,x,y) {
      assert.equal(frame,image);
      assert.deepEqual([x,y],[0,0]);
      uploads++;
    }
  };
  const env = {
    window: {}, sin, cos, clamp: x => Math.max(0,Math.min(1,x)),
    blend: (_a,_b,u) => black ? [0,0,0] : [u,.6,1-u],
    gl: {
      getExtension() { probes++; return { UNMASKED_RENDERER_WEBGL: 7 }; },
      getParameter() { return 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)'; }
    },
    paper(w,h) { canvases++; assert.deepEqual([w,h], [1024,512]); return layer; }
  };
  const { classic, silkArea } = vm.runInNewContext(vj + 'return {classic,silkArea}})()', env);
  assert.equal(silkArea(.25,0),.25);
  assert.equal(silkArea(.5,2),.5);
  const ctx = { drawImage(canvas,...rect) {
    images++;
    assert.equal(canvas,layer.canvas);
    assert.deepEqual(rect,[-512,-256]);
  }};
  for (const [clock,power] of [[0,0], [23.61,.8], [195,1]]) {
    classic(ctx, { mode:'silk', clock, power });
    // Independently sample each eight-pixel segment. Test first/last
    // columns, both sides of a join, and points inside the segment.
    for (const col of [0,7,8,201,511,512,743,1023]) {
      const rgb = new Uint8ClampedArray(512*3);
      for (let i=0;i<44;i++) {
        const u=i/43,bright=i%11===0,alpha=bright?.75:.29;
        const wave=x=>256+104*sin(.006*x-clock*.81+1.5*u)
          +(45+power*45)*cos(.0094*x+clock*.42-2*u)+154*cos(.008*x+clock*.76)*(u-.5);
        const x=(col&~7)-512, slope=(wave(x+8)-wave(x))/8;
        const center=wave(x)+(col%8+.5)*slope,radius=(bright?.95:.525)*Math.hypot(1,slope);
        for(let y=Math.max(0,Math.floor(center-6)); y<=Math.min(511,center+6); y++) {
          let fraction=0;
          for(let n=0;n<128;n++) {
            const z=center+slope*((n+.5)/128-.5)-y;
            fraction+=Math.max(0,Math.min(1,z+radius)-Math.max(0,z-radius))/128;
          }
          [u,.6,1-u].forEach((v,k)=>{rgb[3*y+k]+=Math.round(255*v)*alpha*fraction;});
        }
      }
      for(let y=0;y<512;y++) {
        const p=4*(y*1024+col);
        assert.equal(image.data[p+3],255);
        for(let k=0;k<3;k++)assert.ok(Math.abs(image.data[p+k]-rgb[3*y+k])<=1);
      }
    }
  }
  black=true;
  classic(ctx,{mode:'silk',clock:1,power:1});
  assert.ok(image.data.every((v,k)=>v===(k%4===3?255:0)), 'no stale colour from the previous frame');
  lost=true;
  let strokes=0;
  classic({beginPath() {}, lineTo() {}, stroke() { strokes++; }}, {mode:'silk',clock:1,power:0});
  assert.equal(strokes,44,'no missing ribbons when the auxiliary canvas is lost');
  assert.deepEqual([canvases,probes,images,uploads],[1,1,4,4]);
});

test('the theatre and its post-processing scripts parse as browser scripts', () => {
  for(const file of ['engine/theatre.js','engine/ocean.js','engine/stages/noel.js','engine/stages/celestia/celestia.js']){
    new vm.Script(read(file),{filename:file});
  }
});
