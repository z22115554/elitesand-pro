'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const { create, duration } = require('../public/js/vocal-preflight');

function fixture() {
  let now=0;
  const p=create(()=>now);
  const obs={code:'ready',target:'qa',bridge:'ok',streamTrack:2,trackOk:true,rate:48000,backup:'signal',backupLevelDb:-31.2,backupDevice:'wasapi:MIC'};
  const status={generation:1,gate:{},monitor:{xruns:{underruns:0,overflows:0}}};
  const reader={pid:72,underruns:17,failovers:10,state:'idle',path:'raw'};
  const bridge={readers:[reader],writerOpen:true,sampleRate:48000,armed:false};
  const h={xruns:{total:0},drift:{saturated:false,estimatePpm:-29.5}};
  const key=1;
  function tick(delta=1000) {
    now+=delta;
    p.sample(key,status,bridge);
    p.updateHealth(key,h);
  }
  const read=opts=>p.snapshot({key,active:true,mic:'wasapi:mic',obs,recovery:{state:'ok'},...opts});
  tick(0);
  return {p,tick,read,obs,status,bridge,h,reader,advance:ms=>{now+=ms;}};
}

test('checks never pass a missing, stale, clipped or muted microphone or another session',()=>{
  const {p,read,tick,advance}=fixture();
  assert.equal(read().rows.input.state,'wait');
  assert.equal(read().rows.stability.state,'wait');
  for(let i=0;i<11;i++) tick();
  p.levels(1,{inputPeakDb:-24.9});
  assert.equal(read().issues+read().waiting,0);
  assert.match(read().rows.input.text,/-25 dBFS/);
  assert.equal(read({key:2}).rows.input.state,'wait');
  assert.equal(read({active:false}).counts,null);
  assert.equal(read({mic:''}).rows.input.state,'wait');
  p.levels(1,{inputPeakDb:0,inputClipSamples:2});
  assert.match(read().rows.input.text,/削波/);
  p.levels(1,{inputPeakDb:-10,muted:true});
  assert.match(read().rows.input.text,/靜音/);
  p.levels(1,{inputPeakDb:-120});
  for(let i=0;i<7;i++) tick();
  assert.equal(read().rows.input.state,'wait');
  advance(6000);
  assert.equal(read().rows.stability.state,'wait');
});

test('route, channel, duplicate, sample rate and backup errors cannot appear healthy',()=>{
  const {read,obs,reader,bridge}=fixture();
  const route=o=>read({obs:{...obs,...o}}).rows;
  assert.match(route({trackOk:false}).connection.text,/音軌 2/);
  for(const bridge of ['missing','conflict','muted','wrong_channel','inactive'])
    assert.equal(route({bridge}).connection.state,'warn');
  for(const code of ['offline','outdated','changed','multiple','unsupported'])
    assert.equal(route({code}).connection.state,'warn');
  assert.match(route({code:'unsupported'}).connection.text,/Windows/);
  assert.match(route({duplicate:true}).connection.text,/重複/);
  assert.match(route({rate:44100}).rate.text,/48 kHz/);
  for(const backup of ['muted','none','stale','missing','inactive'])
    assert.equal(route({backup}).backup.state,'warn');
  assert.equal(route({backup:'silent'}).backup.state,'wait');
  assert.match(route({}).backup.text,/-31 dBFS/);
  assert.match(read({exclusive:true}).rows.backup.text,/另一支/);
  assert.equal(read({exclusive:true,mic:'wasapi:second'}).rows.backup.state,'ok');
  assert.match(route({backupDevice:'wasapi:other'}).backup.text,/不同/);
  reader.lockedOut=true;
  assert.match(read().rows.connection.text,/鎖定/);
  bridge.readers=[];
  assert.match(read().rows.connection.text,/未連/);
  bridge.rateMismatch=true;
  assert.equal(read().rows.rate.state,'warn');
});

test('an actual failover remains visible until the processed path returns, even after the 10 s counter warning',()=>{
  const {read,tick,bridge,reader,p}=fixture();
  bridge.armed=true;
  Object.assign(reader,{path:'raw',state:'waiting_stable',failuresLast10Min:1,failovers:11});
  for(let i=0;i<12;i++)tick();
  p.levels(1,{inputPeakDb:-23});
  assert.equal(read().rows.stability.state,'ok');
  assert.match(read({exclusive:true,mic:'wasapi:other'}).rows.connection.text,/伴奏暫停/);
  assert.match(read().rows.connection.text,/確認備援/);
  Object.assign(reader,{path:'processed',state:'processed'});
  tick();
  assert.equal(read().rows.connection.state,'ok');
  assert.match(read().summary,/混音傳送中/);
  assert.equal(read().counts.swaps,1);
  bridge.armed=false;
  assert.match(read().summary,/尚未送到/);
});

test('a deliberate return to backup counts as a switch without a spurious dropout warning',()=>{
  const {read,tick,reader}=fixture();
  for(let i=0;i<11;i++) tick();
  for (const lastReason of ['disarmed','stopping']) {
    reader.lastReason=lastReason;
    reader.failovers++;
    tick();
    assert.equal(read().rows.stability.state,'ok');
  }
  assert.equal(read().counts.swaps,2);
  reader.failovers+=2;
  tick();
  assert.equal(read().counts.swaps,4);
  assert.equal(read().rows.stability.state,'warn');
});

test('song stop drains the music queue once without hiding a playback failure',()=>{
  const {p,read,status,bridge,advance}=fixture();
  status.exclusive={active:true,musicRebuffers:0};
  const sample=playing=>{ advance(700);p.sample(1,status,bridge,playing); };
  sample(true);
  sample(false);
  status.exclusive.musicRebuffers=1;
  sample(false);
  assert.equal(read().counts.rebuffers,0);
  sample(true);
  status.exclusive.musicRebuffers=2;
  sample(true);
  assert.equal(read().counts.rebuffers,1);
  status.exclusive.musicRebuffers=4;
  sample(false);
  assert.equal(read().counts.rebuffers,2);
  sample(true);
  sample(false);
  sample(true);
  status.exclusive.musicRebuffers=5;
  sample(true);
  assert.equal(read().counts.rebuffers,3);
});

test('desktop backpressure is visible even before the native music queue runs dry',()=>{
  const {p,read,status,bridge,tick}=fixture();
  for(let i=0;i<11;i++)tick();
  p.sample(1,status,bridge,true,3);
  p.sample(1,status,bridge,true,3);
  assert.equal(read().counts.skipped,3);
  assert.equal(read().counts.rebuffers,0);
  assert.equal(read().rows.stability.state,'warn');
  for(let i=0;i<11;i++)tick();
  assert.equal(read().rows.stability.state,'ok');
  assert.equal(read().counts.skipped,3);
});

test('long-session counters preserve historical events after 10 seconds of recovered output',()=>{
  const {read,tick,status,bridge,h,p}=fixture();
  for(let i=0;i<7200;i++) tick();
  assert.equal(read().elapsed,'02:00:00');
  assert.equal(duration(360001000),'100:00:01');
  assert.equal(read().rows.stability.state,'ok');
  assert.equal(read().counts.obs,0);
  h.xruns.total=1;
  status.monitor.xruns.resyncDrops=1;
  status.exclusive={musicRebuffers:2,musicTrims:3,musicCorrectionPpm:-127};
  bridge.readers=[{pid:72,underruns:18,failovers:12}];
  tick();
  assert.equal(read().rows.stability.state,'warn');
  assert.equal(read().musicCorrection,-127);
  assert.equal(read({key:2}).musicCorrection,null);
  assert.deepEqual(read().counts,{audio:1,backup:0,monitor:1,obs:1,recovery:0,restarts:0,swaps:2,rebuffers:2,trims:3,skipped:0,gaps:0});
  for(let i=0;i<10;i++)tick();
  assert.match(read().rows.stability.text,/近 10 秒穩定/);
  assert.equal(read().counts.audio,1);
  bridge.readers=[];
  tick();
  bridge.readers=[{pid:81,underruns:30,failovers:19}];
  tick();
  assert.equal(read().counts.recovery,1);
  assert.equal(read().counts.obs,1);
  p.sample(1,{generation:2},bridge);
  p.updateHealth(1,{xruns:{total:7}},1);
  assert.equal(read().counts.restarts,1);
  assert.equal(read().counts.audio,1);
  assert.equal(read().rows.stability.state,'wait');
  p.updateHealth(1,{xruns:{total:0}},2);
  assert.equal(read().counts.audio,1);
  assert.equal(read({recovery:{state:'confirm',message:'請確認'}}).rows.recover.state,'warn');
  p.sample(2,{generation:3},bridge);
  assert.equal(read({key:2}).counts.audio,0);
});

test('backup gaps count only between comparable reads of the same route',()=>{
  const {p,obs,read}=fixture();
  p.updateRoute(1,{...obs,backupGaps:120});
  assert.equal(read().counts.backup,0);
  p.updateRoute(1,{...obs,backupGaps:122});
  assert.equal(read().counts.backup,2);
  p.updateRoute(1,{...obs,target:'other',backupGaps:305});
  assert.equal(read().counts.backup,2);
  p.updateRoute(1,{code:'offline'});
  p.updateRoute(1,{...obs,target:'other',backupGaps:309});
  assert.equal(read().counts.backup,2);
});

test('stale engine health, clock saturation and polling gaps are separate signals',()=>{
  const {read,advance,p,status,h,tick,bridge}=fixture();
  h.drift.saturated=true;
  tick();
  assert.match(read().rows.stability.text,/時鐘/);
  advance(9000);
  p.sample(1,status,bridge);
  assert.equal(read().counts.gaps,1);
  assert.equal(read().rows.stability.state,'wait');
  p.updateHealth(1,{});
  assert.equal(read().rows.stability.state,'wait');
  h.drift.saturated=false;
  tick();
  assert.equal(read().rows.stability.state,'warn');
  assert.equal(read().drift,-29);
});

test('native mode, bypass and OBS path stay distinct from an armed writer and a backup signal',()=>{
  const {read,tick,advance,status,bridge,reader,p,obs}=fixture();
  status.exclusive={active:false};
  status.fx={chainBypass:true};
  bridge.armed=true;
  reader.state='waiting_quiet';
  for(let i=0;i<11;i++) tick();
  p.levels(1,{inputPeakDb:-22});
  const check=()=>read({exclusive:true,dry:false});
  assert.match(check().signal.engine,/一般.*原音旁通.*伴奏分開.*啟用傳送/);
  assert.match(check().signal.plugin,/備援路徑/);
  assert.equal(check().rows.backup.state,'ok');
  assert.doesNotMatch(check().summary,/檢查通過/);
  reader.state='processed';
  reader.path='to_processed';
  assert.match(check().signal.plugin,/正在切至/);
  assert.equal(check().rows.connection.state,'wait');
  reader.path='processed';
  assert.match(check().signal.plugin,/引擎路徑.*原音旁通/);
  assert.match(check().summary,/原音旁通/);
  status.exclusive.active=true;
  status.fx.chainBypass=false;
  obs.backupDevice='wasapi:spare';
  assert.match(check().signal.engine,/獨佔.*處理後人聲.*含伴奏/);
  reader.path='to_raw';
  assert.match(check().signal.plugin,/正在退出/);
  assert.equal(check().rows.connection.state,'wait');
  assert.equal(read({armed:false}).stopping,true);
  bridge.armed=false;
  assert.equal(read({armed:false}).stopping,true);
  reader.path='raw';
  assert.equal(read({armed:false}).stopping,false);
  bridge.armed=true;
  reader.state='no_backup';
  obs.backup='none';
  assert.match(check().signal.plugin,/未採用引擎.*不含伴奏.*未設備援/);
  reader.path='unknown';
  assert.match(check().signal.plugin,/未確認/);
  assert.equal(check().rows.connection.state,'wait');
  reader.muteIntent=true;
  assert.match(check().signal.plugin,/靜音/);
  bridge.readers.push({...reader,pid:73});
  assert.match(check().signal.plugin,/多個來源/);
  assert.match(check().rows.connection.text,/可能重複收音，請檢查 OBS 來源/);
  advance(5001);
  assert.match(check().signal.plugin,/等候外掛/);
  assert.doesNotMatch(check().signal.engine,/傳送/);
});

test('a failed microphone start is actionable even while the scene is being refreshed',()=>{
  const {read,status}=fixture();
  const opts={active:false,startError:'啟動失敗 · 裝置忙碌'};
  assert.equal(read(opts).issues,1);
  assert.match(read(opts).summary,/需處理/);
  assert.equal(read({...opts,obs:null}).rows.input.state,'warn');
  assert.match(read({...opts,obs:null}).rows.input.text,/啟動失敗/);
  assert.doesNotMatch(read({...opts,active:true}).rows.input.text,/啟動失敗/);
  status.gate={fault:true,outputSilent:true};
  assert.match(read().rows.input.text,/接回原裝置/);
});


function openCheckFixture() {
  const src=require('node:fs').readFileSync(require('node:path').join(__dirname,'../public/js/vocal-desk.js'),'utf8');
  const part=(a,b)=>{const i=src.indexOf(a), j=src.indexOf(b,i);assert.ok(i>=0&&j>i);return src.slice(i,j);};
  const nodes=new Map(), scans=[], infos=[], timers=new Set(), commands=[];
  const el=id=>{if(!nodes.has(id))nodes.set(id,{options:[],value:''});return nodes.get(id);};
  const call=cmd=>{
    commands.push(cmd);
    const list=cmd==='obs_guide'?infos:cmd==='check_obs_scene'?scans:null;
    if (!list) throw Error('unexpected command '+cmd);
    return new Promise((ok,fail)=>list.push({ok,fail}));
  };
  const timer=()=>{const id={};timers.add(id);return id;};
  // Exercise the real dialog, recheck, pinned-scene and channel-result handlers.
  // Only asynchronous IPC, clock and nonessential layout are substituted.
  const handlers=Function('el','call','setInterval','clearInterval',`
    const guide={open:false,showModal(){this.open=true;},querySelector(){return {}}};
    const Option=class {}, spare={replaceChildren(){},add(){}}, localizeSpare=()=>{},guideMode=()=>{};
    const renderSetup=()=>{}, pluginStatus=k=>{pluginKey=k;}, vx=(key,fallback)=>fallback, noteScene=()=>{};
    let sceneNote='',sceneIssue='',sceneRows=[];
    let guideTimer,guideChannel='',running=false,temporary=false,exclusive=false,preferredGuide;
    let probing=false,target=null,note='',pinned='',wiring=false;
  `+part('  let installing = false, guideRead','  function pluginStatus(')+
    part('  let channelError = false','  function localizeSpare(')+
    part('  async function probeScene()',"  el('check-start').onclick")+
    part("  el('how').onclick","  el('copy').onclick")+
    'return {guide,state:()=>({pluginKey,target,pinned})};'
  )(el,call,timer,id=>timers.delete(id));
  return {...handlers,el,scans,infos,commands,timers,open:()=>el('how').onclick(),recheck:()=>el('recheck').onclick()};
}

test('rechecking the OBS scene cannot suppress the open guide channel, installer or original failure',async()=>{
  const f=openCheckFixture(), first=f.open();
  f.recheck();f.recheck();
  f.scans[1].ok({code:'ready',target:'B'});await Promise.resolve();
  f.scans[0].ok({code:'ready',target:'A'});await Promise.resolve();
  f.infos[0].ok({channel:'local-fixture',installer:true,pluginState:'absent'});await first;
  assert.equal(f.el('channel').textContent,'local-fixture');
  assert.equal(f.el('copy').disabled,false);
  assert.equal(f.el('install').hidden,false);
  assert.equal(f.state().pluginKey,'absent');
  assert.equal(f.state().pinned,'B');
  assert.equal(f.state().target.target,'B');
  assert.deepEqual(f.commands,['obs_guide','check_obs_scene','check_obs_scene']); // no extra scan or write
  f.guide.open=false;f.guide.onclose();
  const second=f.open();f.recheck();f.infos[1].fail(Error('fixture'));await second;
  assert.equal(f.el('copy').disabled,true);
  assert.match(f.el('channel').textContent,/讀取失敗/);
  assert.equal(f.state().pluginKey,'missing');
});

test('only this open guide may paint its host result, whether closing normally or reopening before a queued close',async()=>{
  const f=openCheckFixture(), old=f.open();
  f.guide.open=false;f.guide.onclose();
  const fresh=f.open();
  f.infos[1].ok({channel:'B',installer:false,pluginState:'missing'});await fresh;
  f.infos[0].ok({channel:'A',installer:true,pluginState:'installed'});await old;
  assert.equal(f.el('channel').textContent,'B'); assert.equal(f.el('install').hidden,true);
  assert.equal(f.state().pluginKey,'missing');assert.equal(f.scans.length,1);
  f.guide.open=false; // dialog.close(); close event delivered after another open
  const latest=f.open();f.guide.onclose();
  f.infos[2].ok({channel:'C',installer:true,pluginState:'installed'});await latest;
  assert.equal(f.el('channel').textContent,'C');
  assert.equal(f.state().pluginKey,'installed');
  assert.equal(f.timers.size,1);assert.equal(f.scans.length,2);
  f.guide.open=false;f.guide.onclose();assert.equal(f.timers.size,0);
  const staleError=f.open();f.guide.open=false;f.guide.onclose();const last=f.open();
  f.infos[3].fail(Error('old failure'));await staleError;
  assert.equal(f.state().pluginKey,'checking');
  f.recheck();f.infos[4].ok({channel:'D',installer:true,pluginState:'installed'});await last;
  assert.equal(f.el('channel').textContent,'D');
  f.scans.at(-1).ok({code:'ready',target:'latest'});await Promise.resolve();
  assert.equal(f.state().pinned,'latest');
});

test('intentional source removal is scoped to one reader and cannot hide another loss or device fault',()=>{
  for (const beforeReply of [true,false]) {
    const {p,read,tick,bridge,obs,reader}=fixture();
    for(let i=0;i<11;i++) tick();
    const finish=p.beginRestore(1,obs.target);
    if (!beforeReply) finish(true);
    bridge.readers=[];
    tick();
    if (beforeReply) finish(true);
    obs.bridge='missing';
    p.updateRoute(1,obs);
    assert.equal(read().counts.recovery,0);
    assert.equal(read().rows.stability.state,'ok');
    assert.match(read().rows.connection.text,/已還原/);
    const waiting={state:'waiting',message:'等待 OBS'};
    assert.match(p.recoveryView(1,waiting).message,/已主動還原/);
    assert.equal(p.recoveryView(2,waiting),waiting);
    const device={...waiting,action:'取消重連'};
    assert.equal(p.recoveryView(1,device),device);
    bridge.readers=[reader];
    tick();
    bridge.readers=[];
    tick();
    assert.equal(read().counts.recovery,1);
    assert.equal(p.recoveryView(1,waiting),waiting);
  }
});

test('failed restore, preserved manual sources, and unrelated PID changes still count as outages',()=>{
  for(const scenario of ['failed','preserved','pid','armed','expired']) {
    const {p,read,tick,bridge,obs,reader}=fixture();
    const finish=p.beginRestore(1,obs.target);
    if (scenario!=='failed') finish(true);
    if (scenario==='preserved') p.updateRoute(1,obs);
    if (scenario==='expired') for(let i=0;i<6;i++) tick();
    if (scenario==='armed') bridge.armed=true;
    bridge.readers=scenario==='pid'?[{...reader,pid:73}]:[];
    tick();
    if (scenario==='failed') finish(false);
    assert.equal(read().counts.recovery,1,scenario);
  }
});

test('ambiguous OBS sources do not mix per-source histories from the same PID',()=>{
  for (const keep of ['other','original']) {
    const {p,read,reader,bridge,tick,status}=fixture();
    for (let i=0;i<11;i++) tick();
    const other={...reader,underruns:105,failovers:60};
    // Both counters are source-local. The two sources run inside the same OBS process.
    bridge.readers=[reader,other]; tick();
    assert.match(read().rows.connection.text,/重複/);
    assert.equal(p.beginRestore(1,'qa'),undefined);
    if (keep==='original') { reader.underruns+=2; reader.failovers++; }
    tick(); tick(); // the selected source is ambiguous throughout this interval
    status.monitor.xruns.underruns++;
    const winner=keep==='original'?reader:other;
    bridge.readers=[winner]; tick();
    let c=read().counts;
    assert.deepEqual([c.obs,c.swaps,c.recovery,c.monitor],[0,0,0,1],keep);
    winner.underruns++; winner.failovers++; tick();
    c=read().counts;
    assert.deepEqual([c.obs,c.swaps,c.recovery,c.monitor],[1,1,0,1],keep);
    tick();
    assert.equal(read().counts.swaps,1);
  }
});

test('a sole reader preserves reset, detach and different-PID counter semantics',()=>{
  const {read,reader,bridge,tick}=fixture();
  const counts=()=>{const c=read().counts;return [c.obs,c.swaps,c.recovery];};
  reader.underruns=2; reader.failovers=1; tick();
  assert.deepEqual(counts(),[2,1,0]); // same sole source's counters reset
  bridge.readers=[]; tick(); tick();
  bridge.readers=[{...reader,underruns:42,failovers:40}]; tick();
  assert.deepEqual(counts(),[2,1,1]); // no history from a first observation
  bridge.readers=[{...reader,pid:73,underruns:93,failovers:81}]; tick();
  assert.deepEqual(counts(),[2,1,2]);
  bridge.readers[0].underruns+=3; bridge.readers[0].failovers++; tick();
  assert.deepEqual(counts(),[5,2,2]);
});

test('a restarted writer reports a retained processed route without treating waiting or ambiguous readers as sent',()=>{
  const {p,tick,read,reader,bridge}=fixture();
  Object.assign(bridge,{armState:'unknown',deliverable:true,rateMismatch:false});
  Object.assign(reader,{state:'processed',path:'processed',ageMs:12,lockedOut:false});
  for(let i=0;i<11;i++) tick();
  p.levels(1,{inputPeakDb:-24});
  const actual=read({armed:true});
  assert.match(actual.signal.engine,/外掛沿用/);
  assert.match(actual.signal.plugin,/引擎路徑/);
  assert.match(actual.summary,/混音傳送中/);
  assert.equal(actual.stopping,false);
  assert.equal(typeof p.beginRestore(1,'old setup'),'undefined');
  // The writer remains unknown. A manually requested disarm awaiting its next poll must not look complete.
  assert.equal(read({armed:false}).stopping,true);
  const {retainedSend}=require('../public/js/vocal-preflight');
  const one=(props={},who={})=>({...bridge,...props,readers:[{...reader,...who}]});
  for(const b of [one({armState:undefined}),one({armState:'disarmed'}),one({writerOpen:false}),
    one({rateMismatch:true}),one({deliverable:false}),one({},{state:'waiting_stable',path:'raw'}),
    one({},{state:'waiting_quiet',path:'raw'}),one({},{path:'to_processed'}),one({},{path:'to_raw'}),
    one({},{state:'no_backup'}),one({},{lockedOut:true}),one({},{ageMs:2001}),one({},{ageMs:undefined}),
    {...bridge,readers:[]},{...bridge,readers:[reader,{...reader,pid:82}]}])
    assert.equal(retainedSend(b),false);
  bridge.armState='disarmed';
  assert.match(read({armed:false}).signal.engine,/未傳送/);
});

test('after reporter restart the mixer fallback button sends only one disarm, not a fresh authorization',async()=>{
  const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
  const src=fs.readFileSync(path.join(__dirname,'../public/js/vocal-desk.js'),'utf8');
  const part=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i);assert.ok(i>=0&&j>i);return src.slice(i,j);};
  const nodes=new Map(),el=id=>{if(!nodes.has(id))nodes.set(id,{value:'mic'});return nodes.get(id);};
  const bridge={armed:false,armState:'unknown',writerOpen:true,deliverable:true,rateMismatch:false,
    readers:[{pid:7,state:'processed',path:'processed',ageMs:12,lockedOut:false}]};
  const calls=[],call=async cmd=>{calls.push(cmd);if(cmd==='status')return {state:'running'};
    if(cmd==='bridge_status')return {obsBridge:bridge};return {};};
  const recovery=require('../public/js/vocal-recovery').create(call);
  const env={window:{VocalPreflight:require('../public/js/vocal-preflight')},session:1,running:true,busy:false,released:false,
    desk:{open:false},recovery,recoveryStatus:()=>recovery.status(),call,el,take:1,held:false,temporary:false,
    preview:false,exclusive:null,listening:false,dry:false,armed:false,linked:false,onAir:false,away:null,paintBacking(){},timer:null,setTimeout(){},
    collectStability(){},state(){},notice(){},resetCalibration(){},tune:{observe(){}},run:fn=>fn(),vx:(_,s)=>s};
  vm.createContext(env);
  env.sync=()=>vm.runInContext(part("    el('arm').textContent = armed","    el('dry').title"),env);
  vm.runInContext(part('  async function poll','  async function startShared'),env);
  vm.runInContext(part("  el('arm').onclick","  el('dry').onclick"),env);
  await env.poll(1);
  assert.deepEqual(calls,['status','bridge_status'],'a poll must never send, disarm or alter the source');
  assert.equal(el('arm').textContent,'切回備援');
  await el('arm').onclick();
  assert.deepEqual(calls,['status','bridge_status','bridge_disarm']);
});

// Actual desktop panel handlers and preflight snapshot; only DOM, clock,
// renderer IPC and native device responses are fake. No engine, OBS,
// microphone, installation or external connection is involved.
function panelScanFixture() {
  const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
  const source=fs.readFileSync(path.join(__dirname,'../public/js/vocal-desk.js'),'utf8');
  const part=(a,b)=>{const i=source.indexOf(a),j=source.indexOf(b,i+a.length);assert(i>=0&&j>i,[a,b].join(' -> '));return source.slice(i,j);};
  const loc={window:{}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../public/js/i18n.js'),'utf8'),loc);
  const i18n=loc.window.I18n;
  const events=new Map(),calls=[],nodes=new Map(),focus=[];
  function el(id){
    if(!nodes.has(id))nodes.set(id,{value:'',options:[],dataset:{},attributes:new Set(),textContent:'',
      replaceChildren(...opts){this.options=opts;this.value=opts[0]?.value||'';},
      add(opt){this.options.push(opt);},addEventListener(){},
      toggleAttribute(key,on){on?this.attributes.add(key):this.attributes.delete(key);},
      focus(){focus.push(id);},scrollIntoView(){}});
    return nodes.get(id);
  }
  let fail=null,held=null;
  const host={async invoke(cmd,args){
    calls.push([cmd,args]);
    assert.ok(['open','list_devices'].includes(cmd),'no native controls in scan fixture: '+cmd);
    if(held?.cmd===cmd){const h=held;held=null;h.entered.resolve();return h.result.promise;}
    if(fail?.cmd===cmd)return {ok:false,error:{code:fail.code,message:fail.message||'fixture diagnostic /private/user/engine.exe'}};
    return {ok:true,result:cmd==='open'?{channel:'fixture'}:{inputs:[{id:'mic',name:'Fixture mic'}],outputs:[{id:'phones',name:'Fixture phones',isDefault:true}]}};
  }};
  const window={I18n:i18n,addEventListener:(name,cb)=>events.set(name,cb)};
  const document={activeElement:{},body:{}},desk={open:false,contains:()=>false,showModal(){this.open=true;}},entry={};
  const guide={open:true,close(){this.open=false;}};
  const Option=class{constructor(text,value){Object.assign(this,{text,value});}};
  const api=Function('el','host','window','document','desk','entry','guide','Option','Preflight',`
    let running=false,busy=false,takePanel=0,scanned=false,temporary=false,dry=false,armed=false,exclusive=false;
    let session=1,startError=null,preferredGuide,configuredGuide,target=null,wiring=false,installing=false,pendingScene=false;
    let sampling=false,stateKey='idle';
    const steps={},paintNext=()=>{};
    const preflight=Preflight(),recovery={kind:undefined};
    const recoveryStatus=()=>({state:'ok',message:'none'}),exclusiveGuide=()=>false;
    const chosen={},tune={refresh(){}},paintTune=()=>{};
    const sync=()=>{},showHotkeys=()=>{},queueScene=()=>{},balance=()=>{},paintCalibration=()=>{};
    const state=()=>{},paintEdit=()=>{},refreshSceneLocale=()=>{},refreshObsLocale=()=>{},localLabels=[];
  `+part('  const vx =','  const host =')+
    part('  function notice(text','  const messages =')+
    part('  const messages =','  const recovery =')+
    part('  async function run(fn)','  function render()')+
    part('  let deviceList','  function showLatency(')+
    part('  function guideStart(mode,error)','  el(\'mic\').addEventListener')+
    part('  function checkExclusive()','  function canSetUp(info)')+
    part("  el('check-go').onclick","  el('check-retry').onclick")+
    part('  entry.onclick =','  el(\'close\').onclick')+
    part('  let locale=window.I18n?.current();','  balance(null);\n  render();')+
    'return {check:paintChecks,scan:()=>run(refresh),refresh,guideStart};'
  )(el,host,window,document,desk,entry,guide,Option,create);
  return {...api,el,calls,focus,guide,i18n,error:(cmd,code,message)=>{fail={cmd,code,message}},clear:()=>{fail=null},
    open:async()=>{entry.onclick();await new Promise(resolve=>setImmediate(resolve));},
    hold:cmd=>{const h=held={cmd,entered:Promise.withResolvers(),result:Promise.withResolvers()};return {entered:h.entered.promise,release:h.result.resolve};},
    locale:locale=>{i18n.setLocale(locale,{persist:false,updateQuery:false});events.get('i18n:change')();},
    go:()=>el('check-go').onclick()};
}

test('initial missing engine is a preflight problem, not advice to select an impossible microphone',async()=>{
  const f=panelScanFixture();
  f.error('open','engine_missing');
  await f.open();
  const report=f.check();
  assert.equal(report.rows.input.state,'warn');
  assert.match(report.rows.input.text,/人聲引擎/);
  assert.match(report.rows.input.text,/含混音元件/);
  assert.match(report.rows.input.text,/engine_missing/);
  assert.equal(f.el('check-go').hidden,false);
  assert.match(f.el('check-go').textContent,/重新掃描/);
  const n=f.calls.length;
  f.go();
  assert.deepEqual(f.focus,['refresh']);
  assert.equal(f.calls.length,n,'go is only an explicit focus hint, not a retry');
  f.clear();
  await f.scan();
  const recovered=f.check();
  assert.equal(recovered.rows.input.state,'wait');
  assert.match(recovered.rows.input.text,/選擇麥克風/);
  assert.doesNotMatch(recovered.rows.input.text,/engine_missing/);
});

test('preflight keeps the latest failed scan and translates it; known and unknown diagnostics never leak native strings',async()=>{
  const f=panelScanFixture();
  f.error('open','protocol_mismatch','engine protocol 0 /private/folder/elitesand-vocal-engine.exe');
  await f.open();
  let report=f.check();
  assert.match(report.rows.input.text,/protocol_mismatch/);
  assert.match(report.rows.input.text,/同版本/);
  assert.doesNotMatch(f.el('notice').textContent,/private|engine protocol 0/);
  f.locale('en');
  report=f.check();
  assert.match(report.rows.input.text,/protocol_mismatch/);
  assert.match(report.rows.input.text,/same version|matching version/i);
  assert.equal(f.el('notice').textContent,report.rows.input.text);
  f.error('list_devices','device_probe_unavailable');
  await f.scan();
  report=f.check();
  assert.equal(report.rows.input.state,'warn');
  assert.match(report.rows.input.text,/output devices/);
  assert.match(report.rows.input.text,/Rescan/);
  assert.doesNotMatch(report.rows.input.text,/protocol_mismatch/);
  f.error('open','weird /private/diagnostic');
  await f.scan();
  report=f.check();
  assert.equal(report.rows.input.state,'warn');
  assert.doesNotMatch(report.rows.input.text,/private|weird/);
  assert.doesNotMatch(f.el('notice').textContent,/private|weird/);
});

test('unsupported component stays honest, and scan success does not erase an unrelated mic-start failure',async()=>{
  const f=panelScanFixture();
  f.error('open','unsupported');
  await f.open();
  const unavailable=f.check();
  assert.equal(unavailable.rows.input.state,'warn');
  assert.match(unavailable.rows.input.text,/Windows/);
  assert.equal(f.el('check-go').hidden,true,'unsupported is not resolved by selecting a mic or rescanning');
  const before=f.calls.length;
  f.go();
  assert.equal(f.calls.length,before);
  assert.equal(f.focus.length,0);
  f.clear();await f.scan();
  f.el('mic').value='mic';
  f.guideStart(false,Error('fixture ordinary mic failure'));
  let failed=f.check();assert.equal(failed.rows.input.state,'warn');
  assert.match(failed.rows.input.text,/fixture ordinary mic failure/);
  f.error('list_devices','hello_timeout');
  const scanError=await f.refresh().catch(error=>error);
  assert.ok(scanError.scanFailure);
  f.guideStart(false,scanError);
  failed=f.check();assert.match(failed.rows.input.text,/hello_timeout/);
  assert.doesNotMatch(failed.rows.input.text,/fixture ordinary mic failure/);
  f.clear();await f.scan();
  assert.match(f.check().rows.input.text,/fixture ordinary mic failure/);
  f.guideStart(false);
  assert.equal(f.check().rows.input.state,'wait');
});

test('all six languages keep a current scan warning and stable error code without raw diagnostic paths',async()=>{
  const f=panelScanFixture(),texts=[];
  for (const code of ['hello_timeout','protocol_mismatch','engine_exited','not_running','timeout','device_error','forbidden','cancelled']) {
    f.error('open',code,'raw /private/path.dll');
    await f.scan();
    let report=f.check();
    assert.equal(report.rows.input.state,'warn',code);
    assert.ok(report.rows.input.text.includes(code),code);
    assert.doesNotMatch(report.rows.input.text,/raw|private/);
    assert.equal(f.el('notice').textContent,report.rows.input.text);
  }
  f.error('open','protocol_mismatch');
  await f.scan();
  for(const locale of ['zh-TW','en','ja','ko','zh-CN','es']){
    f.locale(locale);
    const report=f.check(),text=report.rows.input.text;
    assert.equal(report.rows.input.state,'warn',locale);
    assert.match(text,/protocol_mismatch/);
    assert.doesNotMatch(text,/private|fixture diagnostic/);
    assert.equal(f.el('notice').textContent,text,locale);
    texts.push(text);
  }
  assert.equal(new Set(texts).size,6);
});

test('scan diagnostics belong to the latest actual scan, not a late reply',async()=>{
  const f=panelScanFixture();
  // run() normally serializes UI actions. These deliberately overlapped
  // helper calls also prove the diagnostic cannot regress if a stale
  // result is delivered after a newer scan.
  const old=f.hold('open'),pending=f.scan();
  await old.entered;
  await f.refresh();
  const success=f.el('notice').textContent;
  old.release({ok:false,error:{code:'engine_missing',message:'old /private/path'}});
  await pending;
  assert.equal(f.check().rows.input.state,'wait');
  assert.equal(f.el('notice').textContent,success,'late failure caught by run must not overwrite newer notice');
  const olderSuccess=f.hold('list_devices'),first=f.refresh();
  await olderSuccess.entered;
  f.error('open','protocol_mismatch');
  await f.scan();
  const latest=f.check().rows.input.text;
  assert.match(latest,/protocol_mismatch/);
  olderSuccess.release({ok:true,result:{inputs:[{id:'mic',name:'Fixture mic'}],outputs:[{id:'phones',name:'Fixture phones'}]}});
  await first;
  assert.equal(f.check().rows.input.text,latest,'late success must not clear latest failure');
  assert.equal(f.el('notice').textContent,latest);
  f.clear();
  await f.scan();
  assert.equal(f.check().rows.input.state,'wait');
});

test('a stale device list cannot replace newer selections or redirect audition to the speakers',async()=>{
  const f=panelScanFixture();
  const stale=f.hold('list_devices'), first=f.refresh();
  await stale.entered;
  await f.refresh();
  f.el('mic').value='mic';
  assert.equal(f.el('preview-out').value,'phones');
  const speakers={ok:true,result:{inputs:[{id:'other',name:'Other'}],outputs:[{id:'speakers',name:'Speakers',isDefault:true}]}};
  stale.release(speakers);
  await first;
  assert.deepEqual(f.el('mic').options.map(o=>o.value),['','mic']);
  assert.equal(f.el('mic').value,'mic');
  assert.equal(f.el('preview-out').value,'phones');
  for (let i=0;i<2;i++) {
    const current=f.hold('list_devices'), pending=f.refresh();
    await current.entered;
    current.release(speakers);
    await pending;
    assert.equal(f.el('preview-out').value,'','require explicit output selection after unplugging headphones');
  }
});

// Real guide handlers, disk checker and host IPC dispatch. The only OBS
// instance, plugin bytes, process runner, and layout are synthetic; no
// actual OBS, installer or device may run.
function upgradeGuideFixture(t, { installedVersion = 'old', unavailable = false, kitMissing = false, installFailure = null } = {}) {
  const fs = require('node:fs'), path = require('node:path');
  const {createHash} = require('node:crypto');
  const {createVocalHost} = require('../electron/vocal-ipc');
  const {createObsInstaller} = require('../electron/obs-plugin-installer');
  const {createObsSetup} = require('../electron/obs-scene-setup');
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'synthetic-vocal-upgrade-'));
  t.after(() => fs.rmSync(root, {recursive:true, force:true}));
  const kit = path.join(root,'native','audio-engine','obs-bridge','windows','out');
  const plugin = 'elitesand-vocal-bridge';
  const src = path.join(kit,'obs-plugin',plugin), dst = path.join(root,'obs-studio','plugins',plugin);
  const dll = 'bin/64bit/'+plugin+'.dll';
  const files = [dll,...['zh-TW','en-US','ja-JP','ko-KR','zh-CN','es-ES'].map(tag=>'data/locale/'+tag+'.ini')];
  function write(dir,file,content) {
    const p=path.join(dir,file);
    fs.mkdirSync(path.dirname(p),{recursive:true});
    fs.writeFileSync(p,content);
  }
  function copy(version) {
    for (const file of files) write(dst,file,file===dll?'synthetic '+version:file);
    const manifest=path.join(dst,'data','install-manifest.txt');
    const lines=files.map(file=>{
      const p=path.join(dst,file);
      return createHash('sha256').update(fs.readFileSync(p)).digest('hex')+'  '+p;
    });
    write(dst,'data/install-manifest.txt', ['# synthetic',...lines,'manifest  '+manifest,''].join('\n'));
  }
  for (const file of ['install-plugin.cmd','install-plugin.ps1']) write(kit,file,'never executed');
  for (const file of files) write(src,file,file===dll?'synthetic current':file);
  if (installedVersion) copy(installedVersion);
  if (kitMissing) fs.unlinkSync(path.join(src,dll));
  let processOpen=true, scene='ready', live=false, id='scene-A', installRuns=0;
  const commands=[];
  const host = createVocalHost({
    shellRoot:root, platform:'win32', channel:'synthetic',
    makeInstaller: dir=>createObsInstaller(dir,{
      env: unavailable ? {} : {ProgramData:root},
      run:async()=>{
        installRuns++;
        if (processOpen) throw Object.assign(Error('synthetic running OBS'),{code:2});
        if (installFailure==='install_failed') throw Object.assign(Error('synthetic failed install'),{code:1});
        if (installFailure==='verify_failed') return;
        copy('current');
      }
    }),
    makeSetup: channel=>createObsSetup(channel,{
      list:async()=>!processOpen?[]:scene==='multiple'?['Elitesand-Vocal-Setup-v1-1','Elitesand-Vocal-Setup-v1-2']:['Elitesand-Vocal-Setup-v1-1'],
      send:async (_name,request)=>{
        assert.deepEqual(request,{action:'check',channel:'synthetic'},'read only');
        return scene!=='ready'?{code:scene}:{code:'ready',scene:'synthetic scene',api:2,id,live,rate:48000,bridge:'ok',backup:'signal',trackOk:true};
      }
    }),
    createClient(){ throw Error('No native audio client allowed'); }
  });
  const call=async(cmd,args)=>{
    commands.push(cmd);
    assert.ok(['obs_guide','check_obs_scene','install_obs_plugin'].includes(cmd),cmd);
    const reply=await host.invoke(cmd,args);
    if (!reply.ok) throw Object.assign(Error(reply.error.message),{code:reply.error.code});
    return reply.result;
  };
  const nodes=new Map();
  const el=id=>{
    if (!nodes.has(id)) nodes.set(id,{options:[],selectedOptions:[],value:'',attributes:new Set(),
      toggleAttribute(name,on){on?this.attributes.add(name):this.attributes.delete(name);}});
    return nodes.get(id);
  };
  const source=fs.readFileSync(path.join(__dirname,'../public/js/vocal-desk.js'),'utf8');
  const part=(a,b)=>{const i=source.indexOf(a),j=source.indexOf(b,i);assert.ok(i>=0&&j>i);return source.slice(i,j);};
  const handlers=Function('el','call','setInterval','clearInterval',`
    const guide={open:false,showModal(){this.open=true;},querySelector(){return {}}};
    const Option=class {}, spare={value:'',replaceChildren(){},add(){}}, localizeSpare=()=>{},guideMode=()=>{};
    const exclusiveGuide=()=>false, paintChecks=()=>({stopping:false}), vx=(key,fallback)=>fallback;
    const wireNotes={offline:'offline'};
    let guideTimer,guideChannel='',running=false,temporary=false,exclusive=false,preferredGuide;
    let probing=false,target=null,note='',pinned='',wiring=false,installed=false,busy=false,armed=false;
    const steps={},paintNext=()=>{};
    let away=null;
  `+part('  function canSetUp(info)','  // The dialog follows levels')+
    part('  async function probeScene()',"  el('check-start').onclick")+
    part('  const pluginNotes = {',"  el('guide-close').onclick")+
    part('  let channelError = false','  function localizeSpare(')+
    part("  el('how').onclick","  el('copy').onclick")+
    'return {guide,probeScene,state:()=>({pluginKey,target,pinned,probing})};'
  )(el,call,()=>0,()=>{});
  return {...handlers,el,commands,open:async()=>{
    await el('how').onclick();
    // how() schedules the real initial read without awaiting. Its injected
    // IPC and scene response have no real IO or timer.
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(handlers.state().probing,false);
  }, setScene:(opts)=>{if ('processOpen' in opts) processOpen=opts.processOpen;
      if ('scene' in opts) scene=opts.scene; if ('live' in opts) live=opts.live; if ('id' in opts) id=opts.id;},
    install:()=>el('install-obs').onclick({isTrusted:true}),
    runs:()=>installRuns, disk:()=>fs.readFileSync(path.join(dst,dll),'utf8')};
}

test('manual recheck and polling block installation until the current OBS result arrives',async t=>{
  const f=upgradeGuideFixture(t);
  await f.open();
  f.el('recheck').onclick();
  assert.equal(f.state().probing,true);
  assert.equal(f.el('install-obs').disabled,true);
  await f.install();
  assert.ok(!f.commands.includes('install_obs_plugin'));
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(f.el('install-obs').hidden,true);
  f.setScene({processOpen:false});
  await f.probeScene();
  assert.equal(f.el('install-obs').disabled,false);
  f.setScene({processOpen:true});
  const poll=f.probeScene();
  assert.equal(f.el('install-obs').disabled,true);
  await f.install();
  await poll;
  assert.ok(!f.commands.includes('install_obs_plugin'));
  assert.equal(f.el('install-obs').hidden,true);
});

test('a compatible running OBS does not conceal a mismatched installed plugin or offer an online install',async t=>{
  const f=upgradeGuideFixture(t);
  await f.open();
  assert.equal(f.state().pluginKey,'different');
  assert.equal(f.state().target.code,'ready');
  assert.equal(f.el('plugin-row').hidden,false,'ready must not hide confirmed disk mismatch');
  assert.match(f.el('kit-note').textContent,/標準安裝|標準版/);
  assert.equal(f.el('kit-note').attributes.has('data-alert'),true);
  assert.equal(f.el('install-obs').hidden,true,'close OBS before installing');
  assert.equal(f.runs(),0);
  await f.install();
  assert.equal(f.runs(),0,'a hidden action must not install');
  f.setScene({live:true});
  await f.probeScene();
  assert.equal(f.el('plugin-row').hidden,false);
  assert.equal(f.el('install-obs').hidden,true);
  f.setScene({live:false,processOpen:false});
  await f.probeScene();
  assert.equal(f.state().target.code,'offline');
  assert.equal(f.el('plugin-row').hidden,false);
  assert.equal(f.el('install-obs').hidden,false);
  assert.match(f.el('install-label').textContent,/重新安裝/);
  // OBS can open after the last read. The real installer service's documented
  // running refusal must remain authoritative; no fake success or auto retry.
  f.setScene({processOpen:true});
  await f.install();
  assert.equal(f.state().pluginKey,'obs_open');
  assert.equal(f.disk(),'synthetic old');
  assert.equal(f.runs(),1);
  await f.probeScene();
  assert.equal(f.el('plugin-row').hidden,false);
  assert.equal(f.el('install-obs').hidden,true);
  assert.match(f.el('kit-note').textContent,/完全關閉 OBS/);
  f.setScene({processOpen:false});
  await f.probeScene();
  assert.equal(f.el('install-obs').hidden,false);
  assert.equal(f.runs(),1);
  await f.install();
  assert.equal(f.state().pluginKey,'installed');
  assert.equal(f.runs(),2);
  assert.equal(f.disk(),'synthetic current');
  f.setScene({processOpen:true});
  await f.probeScene();
  assert.equal(f.el('plugin-row').hidden,true);
  assert.equal(f.el('install-obs').hidden,true);
  assert.deepEqual(f.commands.filter(cmd=>cmd==='install_obs_plugin'),['install_obs_plugin','install_obs_plugin']);
});

test('a standard disk-check mismatch remains advisory for ambiguous or changed OBS scene ownership',async t=>{
  const f=upgradeGuideFixture(t);
  await f.open();
  f.setScene({scene:'multiple'});
  await f.probeScene();
  assert.equal(f.state().target.code,'multiple');
  assert.equal(f.el('plugin-row').hidden,false);
  assert.equal(f.el('install-obs').hidden,true);
  f.setScene({scene:'ready',id:'scene-B'});
  await f.probeScene();
  assert.equal(f.state().target.code,'changed');
  assert.equal(f.el('plugin-row').hidden,false);
  assert.equal(f.el('install-obs').hidden,true);
  f.setScene({scene:'unsupported'});
  await f.probeScene();
  assert.equal(f.el('plugin-row').hidden,true);
  assert.equal(f.el('install-obs').hidden,true);
  assert.equal(f.runs(),0);
});

test('a failed off-air installation remains visible if a compatible OBS reopens',async t=>{
  for (const installFailure of ['install_failed','verify_failed']) {
    const f=upgradeGuideFixture(t,{installFailure});
    await f.open();
    f.setScene({processOpen:false});
    await f.probeScene();
    await f.install();
    assert.equal(f.state().pluginKey,installFailure);
    assert.equal(f.disk(),'synthetic old');
    f.setScene({processOpen:true,live:true});
    await f.probeScene();
    assert.equal(f.el('plugin-row').hidden,false);
    assert.equal(f.el('install-obs').hidden,true);
    assert.equal(f.el('kit-note').attributes.has('data-alert'),true);
    await f.install();
    assert.equal(f.runs(),1);
  }
});

test('a ready OBS with current, portable-only, unverifiable or absent installer files is not falsely marked outdated',async t=>{
  for (const [options,status] of [[{installedVersion:'current'},'installed'],[{installedVersion:null},'absent'],[{unavailable:true},'unavailable'],[{kitMissing:true},'missing']]) {
    const f=upgradeGuideFixture(t,options);
    await f.open();
    assert.equal(f.state().target.code,'ready');
    assert.equal(f.state().pluginKey,status);
    assert.equal(f.el('plugin-row').hidden,true,status);
    assert.ok(f.el('plugin-row').hidden || f.el('install-obs').hidden,status);
    assert.equal(f.runs(),0);
  }
});

test('the upgrade advisory identifies the standard Windows files, not the loaded portable module, in all six languages',()=>{
  const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
  const context={window:{}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../public/js/i18n.js'),'utf8'),context);
  const catalog=context.window.I18n;
  const desk=fs.readFileSync(path.join(__dirname,'../public/js/vocal-desk.js'),'utf8');
  for (const key of ['different','obsOpen','verifyFailed','installFailed']) {
    const full='vocal.obs.'+key;
    const wording=catalog.LOCALES.map(locale=>catalog.catalogs[locale][full]);
    assert.equal(wording.length,6);
    assert.equal(new Set(wording).size,6);
    for (const text of wording) {
      assert.match(text,/OBS/);
      if (key==='different') assert.match(text,/Windows/);
    }
    assert.ok(desk.includes("vx('obs."+key+"', '"+catalog.catalogs['zh-TW'][full]+"')"));
  }
});
