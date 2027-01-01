'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { create } = require('../public/js/vocal-recovery');

test('headphone hard-clipping guidance only follows fresh comparable monitor counts; never changes output',()=>{
  const vm=require('node:vm');
  const src=fs.readFileSync(path.join(__dirname,'../public/js/vocal-desk.js'),'utf8');
  const between=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)+a.length));
  const known='  function resetMonitorClipping()';
  const section=between(src.includes(known)?known:'  function showLatency','  function setMix');
  const c={listening:true,exclusive:null,performance:{now:()=>clock},el:()=>output,
    vx:(k,msg,vars)=>msg.replace(/\{(\w+)\}/g,(_,k)=>vars[k])};
  const output={};let clock=0;
  vm.createContext(c);
  vm.runInContext('let monitorClipSample=null,monitorClipAt=-Infinity;\n'+section,c);
  const row={state:'running',silent:false,output:'phones',latency:{bufferMs:5,totalEstimateMs:25},
    mix:{dry:1,processed:1,wet:.25},xruns:{underruns:1,guardClipSamples:0}};
  const show=(delta=750,changes={})=>{clock+=delta;Object.assign(row,changes);c.showLatency(row);return output.textContent;};
  const clips=n=>{row.xruns.guardClipSamples=n;};
  const warned=()=>assert.match(output.textContent,/監聽近期過載.*降低監聽混音/);
  const calm=()=>assert.doesNotMatch(output.textContent || '',/監聽近期過載/);
  // Reopening a monitor with old clipping history is not a new event.
  clips(10402);show();calm();show();calm();
  // True native short-test recorded this increase with a comparable running mix.
  clips(21554);show();warned();
  assert.match(output.textContent,/監聽估計 25 ms.*已增加緩衝/);
  show(1500);warned();show(1501);calm();
  clips(21964);show();warned();
  // Lowering the monitor gain may still have a tiny fading tail in the counter.
  clips(22050);show(750,{mix:{dry:.25,processed:0,wet:0}});calm();
  show();calm();
  // Program gain/limiter counters, even large, are not headphone clipping evidence.
  row.limiterGainReductionDb=70;row.inputClipSamples=100000;show();calm();
  // Old/new routes, a reset counter, silence and stale status each establish a new baseline.
  clips(22100);show();warned();
  clips(52100);show(750,{output:'another'});calm();
  clips(2);show();calm();clips(102);show();warned();
  clips(40000);show(750,{silent:true});calm();
  show(750,{silent:false});calm();clips(45000);show();warned();
  clips(90000);show(3001);calm();
  clips(91000);show(750,{state:'stopping'});calm();show(750,{state:'running'});calm();
  // Stop/close hide the existing label. Reopening starts a fresh baseline, even
  // if a new native status arrives before an idle status could be observed.
  c.listening=false;c.showLatency(row);assert.equal(output.hidden,true);
  c.listening=true;show();calm();clips(96000);show();warned();
  c.exclusive={};c.showLatency(row);assert.equal(output.hidden,true);
  c.exclusive=null;show();calm();
  clips(98000);show();warned();output.hidden=true;clips(120000);show();calm();
  // Optional native command missing in older installations: keep latency, do not warn.
  row.xruns.guardClipSamples=undefined;show();calm();
  clips(1000000);show(750,{silent:undefined});calm();
  clips(1000010);show();calm();
  assert.equal(output.hidden,false);
  assert.doesNotMatch(section,/\bcall\(|\.invoke\(|\.request\(|setTimeout|setInterval/);
  assert.match(between('  function sync()','  async function run'),/if \(!listening \|\| exclusive\) el\('latency'\)\.hidden = true/);
  assert.match(between('  desk.onclose =','  try {\n    const saved'),/el\('latency'\)\.hidden = true/);
});

test('headphone overload notice has its own five locale translations',()=>{
  const {catalogs}=require('../public/js/i18n');
  const locales=['zh-TW','en','ja','ko','zh-CN','es'];
  const hints=locales.map(lang=>catalogs[lang]['vocal.mix.monitorOverload']);
  assert.ok(hints.every(t=>typeof t==='string' && t.trim().length>10));
  assert.equal(new Set(hints).size,6);
  assert.match(hints[0],/降低監聽混音音量/);
  assert.match(hints[1],/Lower the headphone mix levels/);
});

function fixture(phones = false) {
  const s = {
    generation:7, state:phones ? 'running' : 'fault', gate:{fault:!phones},
    devices:{input:'mic',inputChannel:1}, lastFault:{reason:'input_device_lost'},
    monitor:{state:phones ? 'fault' : 'stopped',lastFault:{reason:'output_stalled'},output:'phones',wanted:true},
    obsBridge:{armed:true,readers:[{pid:88}]}
  };
  const calls = [];
  const commands = {
    bridge_disarm() { s.obsBridge.armed = false; },
    stop_monitor() { s.monitor.wanted = false; },
    list_devices:() => ({inputs:[{id:'mic'}],outputs:[{id:'phones'}]}),
    select_devices(args) {
      assert.deepEqual(args,{input:'mic',inputChannel:1});
      return s;
    },
    start() {
      assert.equal(s.obsBridge.armed,false);
      assert.equal(s.monitor.wanted,false);
      ++s.generation;
      s.state = 'running';
      s.gate.fault = false;
      return s;
    },
    status:() => s,
    start_monitor:() => ({state:'running'})
  };
  let now = 0;
  const r = create(async (cmd,args) => {
    calls.push(cmd);
    assert.ok(commands[cmd],'unexpected command ' + cmd);
    return commands[cmd](args);
  }, () => now);
  return {r,s,calls,commands,advance: (ms=1000) => { now += ms; return r.step(s); }};
}

test('shared mic loss drops OBS send and restores the same mic and monitor separately',async () => {
  const {r,s,calls,advance} = fixture();
  assert.ok(r.disconnected(s,'mic','phones'));
  assert.equal(r.status().state,'waiting');
  await r.observe(s.obsBridge);
  await advance(999);
  assert.deepEqual(calls,['bridge_disarm']);
  assert.equal(await advance(1),'mic');
  assert.equal(r.kind,'phones');
  assert.equal(await advance(),'phones');
  assert.equal(r.status().state,'confirm');
  assert.deepEqual(calls,['bridge_disarm','stop_monitor','list_devices','select_devices','start',
    'list_devices','status','start_monitor']);
  await r.observe(s.obsBridge);
  assert.equal(r.status().state,'confirm');
  await r.observe({armed:true,readers:[{pid:88}]});
  assert.equal(r.status().state,'ok');
});

test('headphone loss does not restart or disarm live program and never follows defaults',async () => {
  const {r,s,calls,commands,advance} = fixture(true);
  assert.ok(r.disconnected(s,'mic','phones'));
  await r.observe(s.obsBridge);
  const connected = commands.list_devices;
  commands.list_devices = () => ({inputs:[{id:'mic'}],outputs:[{id:'other',name:'phones',isDefault:true}]});
  await advance();
  await advance(1999);
  assert.deepEqual(calls,['list_devices']);
  commands.list_devices = connected;
  assert.equal(await advance(1),'phones');
  assert.equal(s.obsBridge.armed,true);
  assert.equal(r.status().state,'ok');
  assert.deepEqual(calls,['list_devices','list_devices','status','start_monitor']);
});

test('absent mic retries are bounded and need an explicit retry after exhaustion',async () => {
  const {r,s,calls,commands,advance} = fixture();
  const connected = commands.list_devices;
  commands.list_devices = () => ({inputs:[{id:'other',name:'mic',isDefault:true}],outputs:[]});
  for (let i=0; i<8; i++) {
    assert.ok(r.disconnected(s,'mic',''));
    await r.observe(s.obsBridge);
    await advance(12000);
  }
  assert.equal(r.status().state,'failed');
  assert.equal(calls.filter(cmd=>cmd==='list_devices').length,5);
  assert.ok(!calls.includes('start'));
  commands.list_devices = connected;
  r.retry();
  assert.equal(await advance(0),'mic');
  assert.equal(r.kind,undefined);
});

test('an opened device that fails to start keeps the same fault generation and bounded retry schedule',async()=>{
  const {r,s,calls,commands,advance}=fixture();
  const good=commands.start, generation=s.generation;
  commands.start=()=>{throw Object.assign(Error('device failed to start'),{code:'device_error'});};
  assert.ok(r.disconnected(s,'mic',''));
  await r.observe(s.obsBridge);
  let attempts=0;
  for(const delayMs of [1000,2000,4000,8000,12000]){
    assert.ok(r.disconnected(s,'mic',''));
    await advance(delayMs-1);
    assert.equal(calls.filter(c=>c==='start').length,attempts);
    await advance(1);attempts++;
    assert.equal(calls.filter(c=>c==='start').length,attempts);
    assert.equal(s.generation,generation);
    assert.equal(s.state,'fault');
    assert.equal(r.kind,'mic');
  }
  assert.equal(r.status().state,'failed');
  await advance(30000);assert.equal(calls.filter(c=>c==='start').length,5);
  commands.start=good;r.retry();
  assert.equal(await advance(0),'mic');
  assert.equal(s.generation,generation+1);assert.equal(s.state,'running');
  assert.equal(r.kind,undefined);
  assert.equal(calls.filter(c=>c==='start').length,6);
  assert.ok(!calls.includes('bridge_arm'));
});

test('stop or cancel while scanning prevents the pending automatic restart',async () => {
  for (const phones of [false,true]) {
    const {r,s,calls,commands,advance} = fixture(phones);
    const result = commands.list_devices();
    let scanned;
    commands.list_devices = () => new Promise(resolve => { scanned = resolve; });
    assert.ok(r.disconnected(s,'mic','phones'));
    await r.observe(s.obsBridge);
    const pending = advance();
    await delay(0);
    if (phones) r.cancel();
    else r.reset();
    scanned(result);
    await pending;
    await advance(60000);
    assert.equal(r.status().state,'ok');
    assert.equal(calls.at(-1),'list_devices');
  }
});

test('a stopped or changed monitor during enumeration leaves the live mix alone',async () => {
  for (const change of [{wanted:false},{output:'other'}]) {
    const {r,s,calls,commands,advance} = fixture(true);
    assert.ok(r.disconnected(s,'mic','phones'));
    commands.status = () => ({...s,monitor:{...s.monitor,...change}});
    assert.equal(await advance(),'cancelled');
    assert.equal(r.kind,undefined);
    assert.deepEqual(calls,['list_devices','status']);
  }
});

test('a slow probe and a busy endpoint back off without restarting the program',async () => {
  const {r,s,calls,commands,advance} = fixture(true);
  const connected = commands.list_devices, start = commands.start_monitor;
  commands.list_devices = () => { throw Object.assign(Error(),{code:'timeout'}); };
  commands.start_monitor = () => { throw Object.assign(Error(),{code:'invalid_state'}); };
  assert.ok(r.disconnected(s,'mic','phones'));
  await advance();
  commands.list_devices = connected;
  await advance(2000);
  commands.start_monitor = start;
  assert.equal(await advance(4000),'phones');
  assert.equal(s.obsBridge.armed,true);
  assert.equal(calls.filter(cmd=>cmd==='start_monitor').length,2);
});


function monitorTimeoutFixture() {
  const f=fixture(true);
  Object.assign(f.s.gate,{controlLost:false,awaitingConfirm:false,userMuted:false});
  f.s.monitor.available=true;
  const timeout=Object.assign(Error('no monitor start reply'),{code:'timeout'});
  return {...f,timeout};
}

test('headphone recovery timeout isolates a confirmed healthy program and waits for manual retry',async()=>{
  const f=monitorTimeoutFixture(),{r,s,calls,commands,advance,timeout}=f;
  assert.ok(r.disconnected(s,'mic','phones'));await r.observe(s.obsBridge);
  commands.start_monitor=()=>{throw timeout;};
  await advance();
  assert.deepEqual(calls,['list_devices','status','start_monitor','status']);
  assert.equal(r.status().state,'failed');assert.match(r.status().message,/混音引擎仍在運作/);
  assert.equal(r.status().action,'重新連線');assert.equal(s.obsBridge.armed,true);
  for(let n=0;n<4;n++)await advance(12000);
  assert.deepEqual(calls,['list_devices','status','start_monitor','status']);
  commands.start_monitor=()=>({state:'running'});
  r.retry();assert.equal(await advance(0),'phones');assert.equal(r.kind,undefined);
  assert.deepEqual(calls.slice(-3),['list_devices','status','start_monitor']);
  assert.equal(s.obsBridge.armed,true);
});

test('monitor start already took effect after lost acknowledgement, including a prior mic recovery',async()=>{
  for(const fromMic of [false,true]) {
    const f=fromMic?fixture(false):fixture(true),{r,s,calls,commands,advance}=f;
    s.monitor.available=true;Object.assign(s.gate,{controlLost:false,awaitingConfirm:false,userMuted:false});
    assert.ok(r.disconnected(s,'mic','phones'));await r.observe(s.obsBridge);
    if(fromMic)assert.equal(await advance(),'mic');
    const at=calls.length;
    commands.start_monitor=()=>{
      s.monitor.state='running';s.monitor.wanted=true;
      throw Object.assign(Error('applied without reply'),{code:'timeout'});
    };
    assert.equal(await advance(),'phones');
    assert.equal(r.kind,undefined);assert.equal(s.monitor.wanted,true);
    assert.deepEqual(calls.slice(at),['list_devices','status','start_monitor','status']);
    await advance(60000);assert.equal(calls.filter(c=>c==='start_monitor').length,1);
    assert.equal(s.obsBridge.armed,!fromMic);
  }
});

test('monitor-only timeout never masks a dead, mismatched or unverified program',async()=>{
  for(const change of [
    ()=>null,
    s=>({...s,state:'fault'}),
    s=>({...s,generation:s.generation+1}),
    s=>({...s,devices:{input:'other'}}),
    s=>({...s,exclusive:{active:true}}),
    s=>({...s,gate:{...s.gate,fault:true}}),
    s=>({...s,gate:{...s.gate,controlLost:true}}),
    s=>({...s,gate:{...s.gate,awaitingConfirm:true}}),
    s=>({...s,gate:{...s.gate,userMuted:undefined}}),
    s=>({...s,monitor:{...s.monitor,output:'other'}}),
    s=>({...s,monitor:{...s.monitor,available:false}}),
    s=>({...s,monitor:{...s.monitor,state:'running',wanted:false}}),
    s=>({...s,monitor:{...s.monitor,state:'unrecognized'}}),
    s=>({...s,monitor:{...s.monitor,wanted:undefined}}),
    ()=>{throw Object.assign(Error('status connection lost'),{code:'timeout'});},
  ]){
    const f=monitorTimeoutFixture(),{r,s,calls,commands,advance,timeout}=f;
    assert.ok(r.disconnected(s,'mic','phones'));await r.observe(s.obsBridge);
    let requested=0;commands.status=()=>++requested===1?s:change(s);
    commands.start_monitor=()=>{throw timeout;};
    await assert.rejects(advance(),e=>e===timeout);
    assert.deepEqual(calls,['list_devices','status','start_monitor','status']);
    assert.equal(s.obsBridge.armed,true);assert.notEqual(r.status().state,'failed');
  }
});

test('cancelling during monitor start/status confirmation cannot re-enable an older route',async()=>{
  for(const when of ['start','status']) {
    const f=monitorTimeoutFixture(),{r,s,calls,commands,advance,timeout}=f;
    assert.ok(r.disconnected(s,'mic','phones'));await r.observe(s.obsBridge);
    let release,entered;
    const seen=new Promise(resolve=>entered=resolve),hold=new Promise(resolve=>release=resolve);
    let read=0;
    commands.start_monitor=async()=>{if(when==='start'){entered();await hold;}throw timeout;};
    commands.status=async()=>{if(++read===2){entered();await hold;}return s;};
    const pending=advance();
    await Promise.race([seen,pending.then(()=>{throw Error('recovery did not enter the expected pending request');})]);
    // Both desk cancellation paths clear this job before queuing stop_monitor.
    // A delayed earlier response has no authority over the later route choice.
    r.cancel();s.monitor.output='other';s.monitor.wanted=false;release();await pending;
    const count=calls.length;await advance(60000);
    assert.equal(calls.length,count);assert.equal(r.kind,undefined);assert.equal(r.status().state,'ok');
    assert.equal(calls.filter(x=>x==='start_monitor').length,1);
    assert.equal(calls.filter(x=>x==='status').length,when==='status'?2:1);
  }
});

test('confirmed manual stop or mute during monitor timeout leaves the program alone',async()=>{
  for(const change of [
    s=>{s.monitor.wanted=false;s.monitor.state='stopped';},
    s=>{s.gate.userMuted=true;},
    s=>{s.obsBridge.readers[0].muteIntent=true;},
  ]){
    const f=monitorTimeoutFixture(),{r,s,calls,commands,advance,timeout}=f;
    assert.ok(r.disconnected(s,'mic','phones'));await r.observe(s.obsBridge);
    let read=0;commands.status=()=>{if(++read===2)change(s);return s;};
    commands.start_monitor=()=>{throw timeout;};
    assert.ok(['muted','cancelled'].includes(await advance()));
    assert.equal(r.kind,undefined);assert.equal(s.obsBridge.armed,true);
    assert.deepEqual(calls,['list_devices','status','start_monitor','status']);
  }
});


test('mute concurrent with a late successful start only stops the recovered headphones',async()=>{
  for (const who of ['user','obs']) {
    const {r,s,calls,commands,advance,timeout} = monitorTimeoutFixture();
    assert.ok(r.disconnected(s,'mic','phones'));
    await r.observe(s.obsBridge);
    commands.start_monitor = () => {
      s.monitor.state = 'running';
      if (who === 'user') s.gate.userMuted = true;
      else s.obsBridge.readers[0].muteIntent = true;
      throw timeout;
    };
    assert.equal(await advance(),'muted');
    assert.equal(r.kind,undefined);
    assert.equal(s.monitor.wanted,false);
    assert.equal(s.state,'running');
    assert.equal(s.obsBridge.armed,true);
    assert.equal(s.gate.userMuted,who === 'user');
    assert.equal(!!s.obsBridge.readers[0].muteIntent,who === 'obs');
    await advance(60000);
    assert.deepEqual(calls,['list_devices','status','start_monitor','status','stop_monitor']);
  }
});

test('a later microphone loss does not bypass the timed-out headphones manual retry requirement',async()=>{
  const f=monitorTimeoutFixture(),{r,s,calls,commands,advance,timeout}=f;
  assert.ok(r.disconnected(s,'mic','phones'));await r.observe(s.obsBridge);
  commands.start_monitor=()=>{throw timeout;};
  await advance();assert.equal(r.status().state,'failed');
  s.state='fault';s.gate.fault=true;s.lastFault={reason:'input_device_lost'};
  assert.ok(r.disconnected(s,'mic',''));await r.observe(s.obsBridge);
  assert.equal(await advance(),'mic');
  assert.equal(r.kind,undefined);assert.equal(s.state,'running');
  assert.equal(s.monitor.wanted,false);assert.equal(s.obsBridge.armed,false);
  const count=calls.length;await advance(12000);assert.equal(calls.length,count);
  assert.equal(calls.filter(x=>x==='start_monitor').length,1);
});
test('a separate output-device probe can fail without stopping the live program or changing its mute/arm state',async()=>{
  const {createVocalHost}=require('../electron/vocal-ipc');
  for(const [stage,code,isolated] of [
    ['launch','hello_timeout',true],['launch','protocol_mismatch',true],['launch','engine_exited',true],
    ['probe','not_running',true],['probe','engine_exited',true],['probe','timeout',true],
    ['main','engine_exited',false],['probe','unexpected_error',false],
  ]){
    const f=fixture(true),program=[],observed=[];let fail=true,probeCloses=0,programCloses=0,now=0;
    const err=()=>Object.assign(Error('synthetic'),{code});
    const host=createVocalHost({shellRoot:'/fixture',platform:'win32',exists:()=>true,
      makeInstaller:()=>({}),makeSetup:()=>({}),createClient:({args})=>{
        const probe=args.includes('device');
        return {
          async start(){
            if(probe&&fail&&stage==='launch')throw err();
            this.ready=true;
          },
          async close(){if(probe)probeCloses++;else programCloses++},
          async request(cmd,args){
            if(!probe)program.push(cmd);
            if(fail&&cmd==='list_devices'&&stage===(probe?'probe':'main'))throw err();
            return f.commands[cmd](args);
          }
        };
      }});
    const call=async(cmd,args)=>{
      const result=await host.invoke(cmd,args);
      if(!result.ok){observed.push(result.error);throw Object.assign(Error(result.error.message),{code:result.error.code})}
      return result.result;
    };
    await call('open');const recovery=create(call,()=>now);
    assert.ok(recovery.disconnected(f.s,'mic','phones'));await recovery.observe(f.s.obsBridge);
    now=1000;
    if(isolated){
      await recovery.step(f.s);
      assert.deepEqual(program,['list_devices']);assert.equal(recovery.status().state,'waiting');
      assert.equal(observed[0].code,'device_probe_unavailable');assert.match(observed[0].message,/重新掃描/);
      assert.equal(probeCloses,stage==='probe'?1:0);
      fail=false;now=2999;await recovery.step(f.s);assert.equal(program.length,1);
      now=3000;assert.equal(await recovery.step(f.s),'phones');
      assert.deepEqual(program,['list_devices','list_devices','status','start_monitor']);
    }else{
      await assert.rejects(recovery.step(f.s),e=>e.code===code);
      assert.deepEqual(program,['list_devices']);assert.notEqual(observed[0].code,'device_probe_unavailable');
    }
    assert.equal(programCloses,0);assert.equal(f.s.obsBridge.armed,true);assert.equal(f.s.gate.fault,false);
    await host.close();assert.equal(programCloses,1);
  }
});

test('a rapidly flapping endpoint stops reopening even after apparent successes',async () => {
  const {r,s,calls,advance} = fixture(true);
  for (let i=0; i<6; i++) {
    assert.ok(r.disconnected(s,'mic','phones'));
    await advance();
  }
  assert.equal(r.status().state,'failed');
  assert.equal(calls.filter(cmd=>cmd==='start_monitor').length,5);
});

test('mute during recovery or device enumeration never restores monitor sound',async () => {
  for (const mutedBy of ['gate','obs','control','safety']) {
    const {r,s,calls,commands,advance} = fixture(true);
    assert.ok(r.disconnected(s,'mic','phones'));
    commands.status = () => {
      if (mutedBy === 'gate') s.gate.userMuted = true;
      if (mutedBy === 'obs') s.obsBridge.readers[0].muteIntent = true;
      if (mutedBy === 'control') s.gate.controlLost = true;
      if (mutedBy === 'safety') s.gate.awaitingConfirm = true;
      return s;
    };
    assert.equal(await advance(),'muted');
    assert.equal(r.kind,undefined);
    assert.ok(!calls.includes('start_monitor'));
  }
  const {r,s,calls,advance} = fixture();
  assert.ok(r.disconnected(s,'mic','phones'));
  await r.observe(s.obsBridge);
  s.gate.userMuted = true;
  assert.equal(await advance(),'mic');
  assert.equal(r.kind,undefined);
  assert.equal(s.gate.userMuted,true);
  assert.ok(!calls.includes('start_monitor'));
});

test('exclusive, unrelated faults, unstable IDs and stale generations never reopen devices',async () => {
  const {r,s,calls,advance} = fixture();
  assert.equal(r.disconnected({...s,exclusive:{active:true}},'mic','phones'),false);
  assert.equal(r.disconnected({...s,lastFault:{reason:'xrun_burst'}},'mic',''),false);
  assert.equal(r.disconnected(s,'other',''),false);
  assert.equal(r.disconnected({...s,devices:{input:'default'}},'default','phones'),false);
  assert.ok(r.disconnected(s,'mic','phones'));
  ++s.generation;
  await assert.rejects(advance(),/工作階段/);
  r.reset('請重新確認獨佔裝置。');
  assert.equal(r.status().state,'confirm');
  await advance();
  assert.deepEqual(calls,[]);
});

test('OBS disappearing, restarting between polls or having conflicting readers requires a fresh send',async () => {
  for (const readers of [[],[{pid:99}],[{pid:88},{pid:99}]]) {
    const {r,s,calls} = fixture();
    await r.observe(s.obsBridge);
    assert.equal(await r.observe({armed:true,readers}),true);
    assert.equal(r.status().state,readers.length===1 ? 'confirm' : 'waiting');
    await r.observe({armed:false,readers:[{pid:99}]});
    assert.equal(r.status().state,'confirm');
    assert.deepEqual(calls,['bridge_disarm']);
  }
});

test('same OBS PID, new source: revoke only an explicitly distinguishable replacement',async () => {
  const a='9007199254740992', b='9007199254740993'; // distinct uint64; coercing to Number loses this change
  const sample=(sourceInstance,armed=true)=>({armed,readers:[{pid:20,sourceInstance}]});
  const disarmed=[];
  const r=create(async cmd=>{disarmed.push(cmd);});
  await r.observe(sample(a,false));
  assert.equal(await r.observe(sample(a)),false);
  assert.equal(await r.observe(sample(a)),false); // same source reconnects between samples
  assert.equal(await r.observe(sample(b)),true);
  assert.deepEqual(disarmed,['bridge_disarm']);
  assert.equal(r.status().state,'confirm');
  assert.equal(await r.observe(sample(b,false)),false); // no automatic re-arm
  assert.equal(await r.observe(sample(b)),false); // user's later explicit send to B
  assert.equal(r.status().state,'ok');
  assert.equal(await r.observe(sample(a,false)),false); // new source while already disarmed
  assert.equal(await r.observe(sample(a)),false);
  assert.deepEqual(disarmed,['bridge_disarm']);
  for (const unknown of [undefined,null,'',0,'0','not-an-instance','18446744073709551616']) {
    r.reset();
    for (const id of [a,unknown,b]) assert.equal(await r.observe(sample(id)),false);
  }
  r.reset(); // first observation in a fresh engine session has no previous identity
  assert.equal(await r.observe(sample(b)),false);
  assert.deepEqual(disarmed,['bridge_disarm']);
});

test('only the same unambiguous reader may keep a retained OBS send after a writer restart',async()=>{
  const {retainedSend} = require('../public/js/vocal-preflight');
  const reader = sourceInstance => ({pid:19,sourceInstance,state:'processed',path:'processed',ageMs:4});
  const a = reader('9007199254740992'), b = reader('9007199254740993');
  const snapshot = readers => ({readers,armed:false,armState:'unknown',writerOpen:true,deliverable:true,rateMismatch:false});
  for (const replacement of [[b],[{...b,state:'waiting_stable',path:'raw'}],[a,b],[]]) {
    const calls = [], r = create(async cmd => calls.push(cmd));
    assert.equal(await r.observe(snapshot([])),false);
    assert.equal(retainedSend(snapshot([a])),true);
    assert.equal(await r.observe(snapshot([a])),false);
    assert.equal(await r.observe(snapshot([a])),false);
    assert.equal(await r.observe(snapshot(replacement)),true);
    assert.equal(await r.observe({...snapshot([b]),armState:'disarmed'}),false);
    assert.equal(r.status().state,'confirm');
    assert.deepEqual(calls,['bridge_disarm']);
    assert.equal(await r.observe({...snapshot([b]),armed:true,armState:'armed'}),false);
    assert.equal(r.status().state,'ok');
  }
});

test('native simulated voice: losing playback restores monitor only, losing capture restores both disarmed',{
  skip: process.platform !== 'win32' || !fs.existsSync(path.join(__dirname,'../native/audio-engine/bin/elitesand-vocal-engine.exe')),
},async t => {
  const {createVocalHost} = require('../electron/vocal-ipc');
  const {VocalEngineClient} = require('../native/audio-engine/client/vocal-engine-client');
  let client, now = 0;
  const host = createVocalHost({
    shellRoot:path.join(__dirname,'..'),channel:'rc'+process.pid,
    createClient(options) {
      const c = new VocalEngineClient({...options,args:['--backend','sim','--sim-source','voice',...options.args]});
      if (options.args.includes('obs-bridge')) client = c;
      return c;
    }
  });
  t.after(() => host.close());
  async function call(cmd,args) {
    const reply = await host.invoke(cmd,args);
    assert.ok(reply.ok,cmd+': '+JSON.stringify(reply.error));
    return reply.result;
  }
  const r = create(call,() => now);
  await call('open');
  const {inputs,outputs} = await call('list_devices');
  const input = inputs[0].id, output = outputs[0].id;
  assert.equal(input,'sim:capture');
  assert.equal(output,'sim:playback');
  await call('select_devices',{input});
  await call('set_input_gain',{db:-4});
  const initial = await call('start');
  await call('select_monitor',{output,lowLatency:true});
  await call('set_monitor_mix',{dry:0.25,processed:0.3,wet:0});
  await call('start_monitor');

  for (const [kind,muted] of [['monitor_output_lost',false],['input_lost',false],['input_lost',true]]) {
    if (muted) await call('mute',{muted:true});
    if (kind === 'input_lost') await call('bridge_arm');
    await client.request('sim_fault',{kind});
    let s;
    for (let i=0; i<80; i++) {
      await delay(50);
      s = await call('status');
      if (r.disconnected(s,input,output)) break;
    }
    assert.equal(r.kind,kind==='input_lost' ? 'mic' : 'phones');
    await r.observe(s.obsBridge);
    for (let i=0; i<5 && r.kind; i++) {
      await delay(250);
      now += 12000;
      await r.step(await call('status'));
    }
    assert.equal(r.kind,undefined);
    s = await call('status');
    assert.equal(s.state,'running');
    assert.equal(s.generation,initial.generation+(muted ? 2 : kind==='input_lost' ? 1 : 0));
    assert.equal(s.obsBridge.armed,false);
    assert.equal(s.gate.userMuted,muted);
    assert.equal(s.devices.input,input);
    assert.equal(s.fx.inputGainDb,-4);
    assert.equal(s.monitor.output,output);
    assert.equal(s.monitor.state,muted ? 'stopped' : 'running');
    assert.equal(s.monitor.mix.processed,0.3);
    assert.equal(s.monitor.lowLatencyRequested,true);
  }
});

test('one late reading keeps the live mix; repeated silence or a real engine error still stops it',async () => {
  const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
  const src=fs.readFileSync(path.join(__dirname,'../public/js/vocal-desk.js'),'utf8').replace(/\r\n/g,'\n');
  const from=src.indexOf('  async function poll'), to=src.indexOf('  async function startShared',from);
  assert.ok(from>=0 && to>from);
  const bridge={armed:true,rateMismatch:false,readers:[{pid:7,state:'processed',path:'processed'}]};
  async function live(failures) {
    const notices=[], stops=[], rounds=[], faults=[];
    const call=async cmd=>{
      const code=failures[cmd]?.shift();
      if (code) throw Object.assign(Error(cmd),{code});
      if (cmd==='status') return {state:'running'};
      return cmd==='bridge_status' ? {obsBridge:bridge} : {};
    };
    const recovery=create(call);
    const env={window:{VocalPreflight:require('../public/js/vocal-preflight')},session:1,running:true,busy:false,released:false,
      desk:{open:true},recovery,recoveryStatus:()=>recovery.status(),call,el:()=>({value:'mic'}),take:1,held:false,temporary:false,
      preview:false,exclusive:null,listening:false,dry:false,armed:true,linked:true,onAir:false,away:null,paintBacking(){},timer:null,
      setTimeout(fn){rounds.push(fn);},collectStability(){},collectLevels(){},balance(){},measure(){},showLatency(){},
      state(){},sync(){},resetCalibration(){},tune:{observe(){}},notice:m=>notices.push(m),recordFault:r=>faults.push(r),vx:(_,s)=>s,
      async stop(reason){stops.push(reason);env.running=false;}};
    vm.createContext(env);
    vm.runInContext(src.slice(from,to),env);
    await env.poll(1);
    for (let i=0;i<14 && rounds.length;i++) await rounds.shift()();
    return {notices,stops,faults,armed:env.armed};
  }
  for (const cmd of ['meters','status','bridge_status']) {
    const {notices,stops,faults,armed}=await live({[cmd]:['timeout','timeout']});
    assert.deepEqual(faults,[],'短暫延遲不算事故');
    assert.deepEqual(stops,[],cmd);
    assert.equal(armed,true,cmd);
    assert.equal(notices.filter(m=>/正在重試/.test(m)).length,1,cmd);
    assert.match(notices.at(-1),/恢復回應/,cmd);
  }
  assert.equal((await live({meters:['timeout','timeout','timeout']})).stops.length,1);
  for (const code of ['engine_exited','not_running']) {
    const r=await live({status:[code]});
    assert.equal(r.stops.length,1,code);
    assert.equal(r.faults.length,1,'引擎停掉記一次事故');
  }
});

test('a missing audition output stays unselected across rescans until the operator selects a replacement', async () => {
  const source = fs.readFileSync(path.join(__dirname,'../public/js/vocal-desk.js'),'utf8');
  const part = (first,last) => {
    const start=source.indexOf(first), end=source.indexOf(last,start);
    assert.ok(start>=0 && end>start);
    return source.slice(start,end);
  };
  class Option { constructor(text,value){this.text=text;this.value=value;} }
  class Select {
    constructor(){this.options=[];this.value='';}
    replaceChildren(...rows){this.options=rows;this.value=rows[0]?.value||'';}
    add(row){this.options.push(row);}
  }
  const selects=Object.fromEntries(['mic','out','preview-out'].map(id=>[id,new Select()]));
  const ctx={
    Option,el:id=>selects[id],vx:(_key,fallback)=>fallback,notice(){},scanned:false,
    held:true,draft:{},chosen:{},desk:{open:true},take:0,listening:false,exclusive:null,editableReplay:false,
    renderPending:false,audition:'',playingTake:()=>false,cancelUpdate(){},soundArgs:()=>({}),
    showPreview(){},auditionLabels:()=>({solo:'solo'}),
  };
  let outputs=[]; const commands=[];
  ctx.call=async(cmd,args)=>{
    if(cmd==='open') return {channel:'test'};
    if(cmd==='list_devices') return {inputs:[],outputs:outputs.map(id=>({id,name:id,isDefault:id==='speakers'}))};
    assert.equal(cmd,'replay_preview');commands.push(args);
  };
  const {refresh,replay}=require('node:vm').runInNewContext(
    part('  let deviceList;', '  function showLatency')+
    part('  async function replay(which)', '  function endPreview')+';({refresh,replay})',ctx);
  const pick=selects['preview-out'];
  await refresh();
  assert.equal(pick.value,'');
  outputs=['speakers','headphones']; await refresh();
  assert.equal(pick.value,'speakers');
  pick.value='headphones';
  outputs.reverse(); await refresh();
  assert.equal(pick.value,'headphones');
  outputs=['speakers']; await refresh();
  assert.equal(pick.value,'');
  await assert.rejects(replay('solo'),/請選擇試聽輸出裝置/);
  assert.equal(commands.length,0);
  // Reopening this same panel calls refresh again. Reappearance is not consent.
  ctx.desk.open=false;ctx.desk.open=true;
  outputs.push('headphones'); await refresh(); await refresh();
  assert.equal(pick.value,'');
  for (const prop of ['listening','exclusive']) {
    ctx[prop]=true; await replay('solo'); ctx[prop]=false;
  }
  assert.ok(commands.every(args=>!Object.hasOwn(args,'output')));
  pick.value='headphones'; await refresh(); await replay('solo');
  assert.equal(commands.length,3);
  assert.equal(commands[2].output,'headphones');
});
