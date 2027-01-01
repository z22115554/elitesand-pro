'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { createLiveStage, validPacket, registerLiveStage } = require('../electron/live-stage');

function fakeHost(recover) {
  let count = 0;
  const wire = [], notices = [];
  const child = Object.assign(new EventEmitter(), {
    pid: 17, connected: true,
    send(msg, cb) { wire.push(msg); cb(); },
    kill() { this.emit('exit', 1); },
  });
  const desk = createLiveStage({ app: { isPackaged: true }, platform: 'win32', recover,
    start(exe, args, options) {
      assert.equal(exe, process.execPath);
      assert.deepEqual(args, ['--elitesand-live-stage']);
      assert.equal(options.stdio.at(-1), 'ipc');
      count++;
      return child;
    }, notify: state => notices.push(state) });
  return { desk, child, wire, notices, starts: () => count };
}
const tick = { type: 'clock', time: 3, playing: true, rate: 1, version: '1', sentAt: 42 };

test('Live Stage is opt-in, refocuses, and shuts down only its own sidecar', async () => {
  const { desk, child, wire, starts } = fakeHost();
  assert.equal(starts(), 0);
  assert.equal(desk.open().phase, 'starting');
  desk.forward(tick);
  assert.equal(wire.length, 0);
  child.emit('message', { type: 'ready' });
  assert.equal(desk.open().phase, 'waiting');
  assert.equal(starts(), 1);
  desk.forward(tick);
  const closing = desk.close();
  desk.forward(tick);
  assert.equal(desk.open().phase, 'stopping');
  assert.deepEqual(wire, [{ type: 'focus' }, tick, { type: 'close' }]);
  child.emit('exit', 0);
  assert.equal((await closing).phase, 'idle');
  assert.equal(desk.state().active, false);
});
test('Unexpected exit or busy standalone instance does not loop or close another desk', async () => {
  const { desk, child, starts } = fakeHost();
  desk.open();
  child.emit('message', { type: 'failed', code: 'busy' });
  child.emit('exit', 1);
  assert.match(desk.state().message, /獨立/);
  assert.equal(starts(), 1);
  desk.open();
  child.emit('exit', 1);
  assert.equal(desk.state().active, false);
  assert.equal(desk.state().phase, 'error');
});
test('OBS enter never switches on an invalidated source scan; return remains available',async()=>{
  const {ObsDesk}=require('../live-stage/integrations/obs/desk.cjs');
  const home={sceneUuid:'home',sceneName:'Chat'},stage={sceneUuid:'s',sceneName:'聲嶼 Live Stage'};
  function fixture(event,back=false){
    const desk=new ObsDesk(),writes=[],scenes=[home,stage,...['a','b','c','d'].map(sceneUuid=>({sceneUuid,sceneName:sceneUuid}))];
    let live=back?'s':'home',enabled=true,change=event;
    if(back)desk.previous=home;
    desk.client={isOpen:()=>true,request:async(cmd,q={})=>{
      switch(cmd){
        case 'GetSceneList':return {scenes,currentProgramSceneUuid:live};
        case 'GetInputList':return {inputs:[{inputKind:'spout_capture',inputName:'capture'}]};
        case 'GetInputSettings':return {inputSettings:{spoutsenders:'Elitesand Live Stage PGM'}};
        case 'GetSceneItemList':{
          // scan() batches four scenes: Stage in batch one, this event in batch two.
          if(q.sceneUuid==='c'&&change){
            if(change==='SceneItemEnableStateChanged')enabled=false;
            if(change==='disconnect'){desk.clear();desk.client=null}
            else desk.changed(change);
            change='';
          }
          return {sceneItems:q.sceneUuid==='s'?[{inputKind:'spout_capture',sourceName:'capture',sceneItemEnabled:enabled}]:[]};
        }
        case 'SetCurrentProgramScene':writes.push(q.sceneUuid);live=q.sceneUuid;return {};
        case 'GetCurrentProgramScene':return {currentProgramSceneUuid:live};
        default:throw Error(cmd);
      }
    }};
    return {desk,writes,enable(){enabled=true;desk.changed('SceneItemEnableStateChanged')}};
  }
  const changed=fixture('SceneItemEnableStateChanged');
  await assert.rejects(changed.desk.switchScene(false),/OBS 來源剛變更/);
  assert.deepEqual(changed.writes,[]);
  await assert.rejects(changed.desk.switchScene(false),/請先建立舞台場景/);
  assert.deepEqual(changed.writes,[]);
  changed.enable();
  await changed.desk.switchScene(false);
  assert.deepEqual(changed.writes,['s']);
  for(const event of ['CurrentSceneCollectionChanging','disconnect']){
    const x=fixture(event);
    await assert.rejects(x.desk.switchScene(false),/連線或場景集合已變更/);
    assert.deepEqual(x.writes,[]);
  }
  for(const event of ['', 'InputVolumeMeters','CurrentProgramSceneChanged']){
    const x=fixture(event);await x.desk.switchScene(false);assert.deepEqual(x.writes,['s']);
  }
  const rescue=fixture('SceneItemEnableStateChanged',true);await rescue.desk.switchScene(true);
  assert.deepEqual(rescue.writes,['home']);
});

test('Only panel messages are accepted and the transport has no OS or audio controls', async () => {
  assert.equal(validPacket(tick), true);
  for (const msg of [null, { type:'close' }, {type:'open'}, {...tick,time:-1}, {...tick,rate:Infinity},
    {type:'track',version:'1',source:{meta:{},beatmap:{duration:3,beats:[],energy:[]},lyrics:[]}}]) {
    assert.equal(validPacket(msg), false);
  }
  const ipcMain = new EventEmitter();
  const win = Object.assign(new EventEmitter(), { webContents: {} });
  let handler;
  ipcMain.handle = (_, fn) => { handler = fn; };
  const desk = registerLiveStage({ app: {}, ipcMain, window:win, platform:'darwin', trusted: e => e.isMain });
  assert.equal(handler({},'open'), null);
  assert.equal(handler({isMain:true},'open').supported, false);
  assert.equal(desk.state().active, false);
  win.emit('closed');
  assert.equal(ipcMain.listenerCount('elitesand:live-stage-clock'), 0);
});

test('Preview strips private fields, images are opt-in and stop at close', async () => {
  const { desk, child, wire, notices } = fakeHost();
  const image = 'data:image/jpeg;base64,/9j/AA==';
  const preview = { image, scene: 'studio', name: '攝影棚', width: 1280, height: 2560, obs: true, vts: true, password: 'secret', scenes: [] };
  const report = () => child.emit('message', { type: 'preview', preview });
  desk.open();
  child.emit('message', { type: 'ready' });
  report();
  assert.equal(notices.at(-1).preview.image, '');
  desk.forward({ type: 'preview', visible: 'yes' });
  desk.forward({ type: 'preview', visible: true, locale: 'unsupported' });
  assert.equal(wire.length, 0);
  desk.forward({ type: 'preview', visible: true, locale: 'ko', extra: 1 });
  assert.deepEqual(wire.at(-1), { type: 'preview', visible: true, locale: 'ko' });
  desk.forward({ type: 'preview', visible: true, locale: 'es', extra: 1 });
  assert.deepEqual(wire.at(-1), { type: 'preview', visible: true, locale: 'es' });
  desk.forward({ type: 'preview', visible: true, extra: 1 });
  assert.deepEqual(wire.at(-1), { type: 'preview', visible: true });
  report();
  assert.deepEqual(notices.at(-1).preview, { image, scene: 'studio', name: '攝影棚', width: 1280,
    height: 2560, obs: true, vts: true, output: false, receiving: false, character: false });
  for (const url of ['https://example.org/p.jpg', image + 'a'.repeat(132000)]) {
    preview.image = url;
    report();
    assert.equal(notices.at(-1).preview.image, '');
  }
  desk.forward({ type: 'preview', visible: false });
  preview.image = image;
  report();
  assert.equal(notices.at(-1).preview.image, '');
  const closed = desk.close();
  report();
  assert.equal(notices.at(-1).phase, 'stopping');
  child.emit('exit', 0);
  await closed;
});

test('Only the two OBS plugin guide release pages pass the shell check', () => {
  const { isSpoutGuideUrl } = require('../electron/shell');
  const base = 'https://github.com/Off-World-Live/obs-spout2-plugin/releases/';
  for (const value of [base + 'latest', base + 'tag/1.13.0']) {
    assert.equal(isSpoutGuideUrl(value), true);
    for (const rejected of [value + '/', value + '?extra=1', value + '#x',
      value.replace('https:', 'http:'), value.replace('github.com', 'github.com.invalid'),
      value.replace('github.com', 'user@github.com'), base + 'tag/1.13.1', base, null]) {
      assert.equal(isSpoutGuideUrl(rejected), false);
    }
  }
});

test('Crash recovery finishes before idle and does not run for a different desk', async () => {
  let release, calls = 0;
  const {desk, child} = fakeHost(() => { calls++; return new Promise(done => { release = done; }); });
  desk.open();
  child.emit('message', {type:'ready'});
  child.emit('message', {type:'stage-placement-owned'});
  child.emit('exit', 1);
  assert.equal(desk.state().active, true);
  assert.equal(calls, 1);
  release();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(desk.state().active, false);
  assert.equal(desk.state().phase, 'error');
});
test('A read-only desk exit never takes over an older placement backup', async () => {
  for(const code of [0,1]){
    let calls=0;
    const {desk,child}=fakeHost(()=>{calls++});
    desk.open();child.emit('message',{type:'ready'});child.emit('exit',code);
    assert.equal(calls,0);assert.equal(desk.state().active,false);
  }
});
test('Managed wheel zoom is separate from face tracking and read-only during natural chat',async()=>{
  const {RoleStability}=require('../live-stage/integrations/host/role-stability.cjs');
  let t=1000,size=-91.293,modelID='A';
  const commands=[];
  const role=new RoleStability({auto:false,now:()=>t,prefs:{enabled:true,naturalChat:true,readToken(){return 'ok'}}});
  role.authorized=true;role.socket={async ask(type){
    commands.push(type);
    return type==='CurrentModelRequest'?{modelID,modelPosition:{size}}:{found:false}
  },close(){}};
  role.view={mode:'show',at:t};
  role.watchBase(true);await role.tick();
  size-=1.248;await role.tick();assert.equal(role.state().scaleChanged,false);
  size+=1.248;await role.tick();assert.equal(role.state().scaleChanged,false);
  role.view.mode='chat';size-=1.248;commands.length=0;
  await role.tick();await role.tick();assert.equal(role.state().scaleChanged,false);
  for(let i=0;i<5;i++){
    t+=450;role.view.at=t;await role.tick();assert.equal(role.state().scaleChanged,false);
  }
  assert.deepEqual(commands,Array(6).fill('CurrentModelRequest'));
  role.watchBase(false);await role.tick();assert.equal(role.state().scaleChanged,false);
  role.watchBase(true);role.view.mode='show';await role.tick();
  modelID='B';await role.tick();await role.tick();assert.equal(role.state().scaleChanged,true);
  role.receive({mode:'show',manual:true});assert.equal(role.state().scaleChanged,false);
  assert.ok(!commands.some(s=>/Inject|Move/.test(s)));
  assert.ok(!JSON.stringify(role.state()).includes('modelID'));
  role.stop()
});
test('Managed VTS zoom needs fresh consecutive readings on the same side of the fitted scale',()=>{
  const {RoleStability}=require('../live-stage/integrations/host/role-stability.cjs');
  let now=0;
  const role=new RoleStability({auto:false,now:()=>now,prefs:{enabled:true,readToken:()=>null}});
  function sample(size,ms=400,id='A'){
    now+=ms;
    role.checkBase({modelID:id,modelPosition:{size}});
    return role.state().scaleChanged
  }
  role.watchBase(true);
  assert.equal(sample(-80,0),false);
  for(const size of [-84,-76])for(let n=0;n<5;n++)assert.equal(sample(size),false);
  // Sign reversals, stale data and missing readings each restart the timer.
  for(const size of [-85,-85,-85,-75,-75,-75])assert.equal(sample(size),false);
  assert.equal(sample(-75,901),false);
  assert.equal(sample(-75),false);
  assert.equal(sample(NaN),false);
  for(let n=0;n<3;n++)assert.equal(sample(-75),false);
  role.disconnect();
  assert.equal(sample(-75),false);
  assert.equal(sample(-75,800),false);
  assert.equal(sample(-75,399),false);
  assert.equal(sample(-75,1),true);
  assert.equal(sample(-80),false);
  assert.equal(sample(-80,220,'B'),false);
  assert.equal(sample(-80,220,'C'),false);
  assert.equal(sample(-80,220,'C'),true);
  role.watchBase(true);
  assert.equal(sample(-75,220,'C'),false);
  role.stop()
});
test('Original pose is immutable across presets, durable on failure, scoped to one model and process', async t => {
  const {create} = require('../live-stage/integrations/host/recovery.cjs');
  const fs = require('node:fs'), path = require('node:path');
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'stage-journal-'));
  const filename = path.join(dir, 'test.enc');
  t.after(() => { if (fs.existsSync(filename)) fs.unlinkSync(filename); fs.rmdirSync(dir); });
  const original = {positionX:0.57, positionY:-1.35, rotation:360, size:-70};
  let position = original, id = 'A', instance = '1', moves = 0, offline = false, windows = 0;
  const setup = (pause=async()=>{}) => create({
    filename, instance: () => instance, canBegin: () => true, pause,
    seal: s => Buffer.from(s), unseal: b => b.toString(),
    resetWindow: () => { windows++; },
    withApi: callback => callback(async (type,data) => {
      if (offline) throw Error('offline');
      if (type === 'CurrentModelRequest') return {modelLoaded:true, modelID:id, modelPosition:position};
      assert.equal(type,'MoveModelRequest');
      assert.equal(data.valuesAreRelativeToModel,false);
      assert.equal(data.timeInSeconds,0);
      const {size,positionX,positionY,rotation} = data;
      moves++;
      position = {size, positionX, positionY, rotation:rotation ?? position.rotation};
    }),
  });
  await assert.rejects(setup(async()=>{position={...position,size:position.size-1}}).capture(),/VTS 模型或縮放/);
  assert.equal(fs.existsSync(filename),false,'never save an intermediate wheel position');
  position=original;
  const first = setup();
  await first.capture();
  position = {...original,positionX:-.57,positionY:.1,rotation:14,size:-89};
  await first.capture();
  const fresh = setup();
  offline = true;
  await assert.rejects(fresh.restore(), /offline/);
  assert.equal(windows,1);
  offline = false;
  id = 'B';
  await assert.rejects(fresh.restore(), /角色/);
  instance = '2';
  assert.equal(fresh.isStale(),true);
  await assert.rejects(fresh.restore(), /VTS/);
  assert.equal(fresh.pending(),true);
  assert.equal(moves,0);
  id = 'A'; instance = '1';
  assert.equal(fresh.isStale(),false);
  await fresh.restore();
  assert.equal(fresh.pending(),false);
  assert.deepEqual(position,original);
  assert.equal(moves,1);
  await first.capture();
  instance = '2';
  assert.equal(fresh.isStale(),true);
  fresh.discard();
  assert.equal(fresh.pending(),false);
  assert.equal(fresh.isStale(),false);
  assert.equal(moves,1);
});

test('OBS enter and return preserve an intervening program selection during the forced scan',async()=>{
  const {ObsDesk}=require('../live-stage/integrations/obs/desk.cjs');
  const hint='連線或設定已變更，未執行操作。請重新確認。';
  async function run(back,event,legacy=false,retry=false){
    const desk=new ObsDesk(),writes=[],reads=[];
    const names={home:'原場景',stage:'聲嶼 Live Stage',b:'臨時場景',pad:'Pad',last:'Last'};
    let live='home',during=false,sent=false;
    const program=()=>({currentProgramSceneName:names[live],...(!legacy&&{currentProgramSceneUuid:live})});
    const scenes=Object.entries(names).map(([id,sceneName])=>({...(!legacy&&{sceneUuid:id}),sceneName}));
    const getId=q=>q.sceneUuid||Object.keys(names).find(id=>q.sceneName===names[id]);
    desk.client={isOpen:()=>true,request:async(cmd,q={})=>{
      if(cmd==='GetSceneList')return {scenes,...program()};
      if(cmd==='GetInputList')return {inputs:[{inputKind:'spout_capture',inputName:'capture'}]};
      if(cmd==='GetInputSettings')return {inputSettings:{spoutsenders:'Elitesand Live Stage PGM'}};
      if(cmd==='GetSceneItemList'){
        const id=getId(q);
        if(id==='last'&&during&&event&&!sent){
          sent=true;
          if(event==='other')live='b';
          desk.changed(event==='meter'?'InputVolumeMeters':'CurrentProgramSceneChanged',live);
        }
        return {sceneItems:id==='stage'?[{inputKind:'spout_capture',sourceName:'capture',sceneItemEnabled:true}]:[]};
      }
      if(cmd==='GetCurrentProgramScene'){
        const result=program();
        if(during)reads.push(writes.length);
        if(during&&event==='again'&&!writes.length){live='b';desk.changed('CurrentProgramSceneChanged',live)}
        if(during&&event==='reconnect'&&!writes.length){desk.client={isOpen:()=>true};desk.clear()}
        if(during&&event==='collection'&&!writes.length)desk.changed('CurrentSceneCollectionChanged');
        if(during&&event==='failed'&&!writes.length)throw Error('not readable');
        if(during&&event==='unknown'&&!writes.length)return {};
        if(during&&event==='id-lost'&&!writes.length)return {currentProgramSceneName:names[live]};
        return result;
      }
      if(cmd==='SetCurrentProgramScene'){writes.push([live,getId(q)]);live=getId(q);return {}}
      throw Error(cmd);
    }};
    if(back)await desk.switchScene(false);
    writes.length=0;during=true;
    let error='';
    try{await desk.switchScene(back)}catch(e){error=e.message}
    let retryError='';
    if(retry){try{await desk.switchScene(back)}catch(e){retryError=e.message}}
    return {writes,live,error,retryError,reads:reads.filter(n=>n===0).length,previous:desk.state().previous};
  }
  const displaced=await run(false,'other');assert.deepEqual(displaced.writes,[],'manual Program selection must win');
  for(const back of [false,true])for(const legacy of [false,true]){
    const from=back?'stage':'home',to=back?'home':'stage';
    for(const event of ['', 'meter','duplicate']){
      const x=await run(back,event,legacy);
      assert.equal(x.error,'');assert.deepEqual(x.writes,[[from,to]]);
      assert.equal(x.previous,back?'':'原場景');assert.equal(x.reads,event==='duplicate'?1:0);
    }
    for(const event of ['other','again','reconnect','collection','failed','unknown',...(!legacy?['id-lost']:[])]){
      const x=await run(back,event,legacy);
      assert.deepEqual(x.writes,[],event);assert.equal(x.error,hint,event);assert.equal(x.reads,1,event);
      if(event==='other'||event==='again')assert.equal(x.live,'b');
    }
  }
  const enter=await run(false,'other',false,true);assert.equal(enter.retryError,'');
  assert.deepEqual(enter.writes,[['b','stage']]);assert.equal(enter.previous,'臨時場景');
  const back=await run(true,'other',false,true);assert.ok(back.retryError);assert.deepEqual(back.writes,[]);
});

test('Live Stage estimates sections from lyrics and loudness only, whatever an older panel sends', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const vm = require('node:vm');
  const baseTrack = {
    type: 'track',
    version: 'sf-1',
    source: {
      meta: { id: 'song-1', title: 'Test Song', artist: 'Singer', duration: 60 },
      beatmap: { duration: 60, bpm: 120, beats: [0, 0.5, 1], energyRate: 10, energy: Array(600).fill(120) },
      lyrics: [
        { time: 6000, duration: 4000, text: '主歌第一句測試歌詞' },
        { time: 18000, duration: 4000, text: '導歌蓄力上升句子' },
        { time: 26000, duration: 4000, text: '副歌高潮爆發核心' },
        { time: 44000, duration: 4000, text: '橋段情緒轉換收斂' },
      ],
    },
  };
  assert.equal(validPacket(baseTrack), true);

  const root = path.join(__dirname, '..', 'live-stage', 'engine');
  const ctx = vm.createContext({ console, Math, Date, Number, String, Array, Object, Map, Set, Intl, Error, RegExp, JSON });
  ctx.globalThis = ctx;
  ctx.window = ctx;
  ctx.routeGroups = {};
  ctx.centered = new Set();
  ctx.byFamily = {};
  ctx.stillGroup = new Set();
  ctx.suits = () => false;
  ctx.scheduleRigs = s => s;
  for (const file of ['world.js', 'sets.js', 'timing.js', 'meter.js', 'moves.js', 'portraits.js', 'intake.js']) {
    vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), ctx, { filename: file });
  }
  const plan = ctx.LivePV.plan(baseTrack.source);
  assert.ok(plan.meta.sections.length >= 1);
  const stale = { ...baseTrack.source, sections: [{ start: 0, end: 60, label: 'chorus' }] };
  assert.equal(JSON.stringify(ctx.LivePV.plan(stale)), JSON.stringify(plan));

  // Verify pure-JS advanced heuristic catches varied-lyric final chorus, BPM pre_chorus, and climax scoring.
  const energy = Array.from({ length: 1200 }, (_, i) => {
    const t = i / 10;
    if (t >= 34 && t <= 56) return 215;
    if (t >= 86 && t <= 110) return 235 + (i % 4 === 0 ? 15 : -15);
    if (t >= 26 && t < 34) return 155;
    return 95;
  });
  const variedSong = {
    meta: { id: 'song-2', title: '星光爆發', artist: 'Singer', duration: 120 },
    beatmap: { duration: 120, bpm: 120, beats: Array.from({ length: 240 }, (_, i) => i * 0.5), energyRate: 10, energy },
    lyrics: [
      { time: 6000, duration: 4000, text: '安靜開場第一段主歌' },
      { time: 13000, duration: 4000, text: '慢慢走進夜色街道' },
      { time: 20000, duration: 4000, text: '微風吹過遠方窗口' },
      { time: 27000, duration: 5000, text: '心跳開始加速往上推' },
      { time: 35000, duration: 4000, text: '星光爆發照亮整片夜空' },
      { time: 41000, duration: 5000, text: '星光爆發一起大聲歌唱' },
      { time: 48000, duration: 5000, text: '直到世界盡頭也不停歇' },
      { time: 62000, duration: 4000, text: '第二段主歌換上全新句子' },
      { time: 72000, duration: 4000, text: '安靜喘口氣等待最後衝刺' },
      { time: 87000, duration: 4500, text: '完全變詞的終極升調高音' },
      { time: 93000, duration: 5500, text: '星光爆發衝破最高天際線' },
      { time: 100000, duration: 5000, text: '燃燒最後一刻全部釋放' },
    ],
  };
  const heuristicPlan = ctx.LivePV.plan(variedSong);
  const heuristicLabels = Array.from(heuristicPlan.meta.sections, s => s.label);
  assert.ok(heuristicLabels.includes('pre_chorus'));
  assert.ok(heuristicLabels.filter(l => l === 'chorus').length >= 2);
  assert.ok(heuristicPlan.meta.climaxes.length >= 1);
  assert.equal(heuristicPlan.meta.climaxes.at(-1).isFinal, true);
  assert.ok(heuristicPlan.phrases.every(p => Number.isFinite(p.peakScore) && p.peakScore >= 0 && p.peakScore <= 1));

  for (const action of ['download-sections', 'analyze-sections']) {
    assert.equal(validPacket({ type: 'transport-result', request: 1, action, ok: true, error: '' }), false);
  }
});
