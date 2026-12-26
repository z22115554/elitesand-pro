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
    const renderSetup=()=>{}, pluginStatus=k=>{pluginKey=k;}, vx=(key,fallback)=>fallback;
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
    preview:false,exclusive:null,listening:false,dry:false,armed:false,linked:false,onAir:false,paintBacking(){},timer:null,setTimeout(){},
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
