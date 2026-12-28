'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createVocalHost } = require('../electron/vocal-ipc');
const { EngineError } = require('../native/audio-engine/client/vocal-engine-client');

const read = name => fs.readFileSync(path.join(__dirname, '../public/js', name), 'utf8');
const source = read('vocal-desk.js');
const part = (a,b) => {
  const from = source.indexOf(a), to = source.indexOf(b,from+1);
  assert.ok(from >= 0 && to > from, a);
  return source.slice(from,to);
};
const privateText = 'wasapi:private microphone /owner/name another engine is already sending to OBS';
const microphone = {id:'wasapi:mic',name:privateText};
const phones = {id:'wasapi:phones',name:'synthetic headphones'};
const loc = {window:{}};
vm.runInNewContext(read('i18n.js'),loc);
const i18n = loc.window.I18n;

// Actual IPC queue and renderer launch handlers. No hardware, OBS, music or telemetry.
function fixture(t, {failure, reason, exclusiveState, missing} = {}) {
  const log = [], calls = [];
  const host = createVocalHost({
    shellRoot:'/synthetic', platform:'win32', exists:()=>true,
    createClient({args}) {
      const probe = args.includes('device');
      return {
        ready:true, start:async()=>{}, close:async()=>{},
        async request(cmd) {
          calls.push(cmd);
          if (probe && failure === 'probe') throw new EngineError('timeout',privateText);
          if (!probe && failure === cmd) throw new EngineError('device_error',privateText,reason);
          if (cmd === 'list_devices') return {
            inputs:missing === 'input' ? [] : [microphone],
            outputs:missing === 'output' ? [] : [phones]
          };
          if (cmd === 'start') return {state:exclusiveState === 'fault' ? 'fault' : 'running',
            exclusive:{active:exclusiveState === 'active'}};
          return {};
        }
      };
    }
  });
  t.after(() => host.close());
  const window = {I18n:i18n, ExclusiveMusic:{start:async()=>{}},
    UsageFeatures:{report:n=>log.push(n),outcome:(...args)=>log.push(args)}};
  const api = Function('host','window','mic','phones', [
    "let exclusive=null,scanned=false,running=false,temporary=false,session=0;",
    "const desk={open:true},el=id=>({value:(id==='mic'?mic:phones).id}),live={},sendProfile=async()=>{};",
    "const tune={arm:async()=>{},setLive(){}},recovery={reset(){}},guideStart=()=>{},state=()=>{},notice=()=>{},poll=()=>{},render=()=>{};",
    "async function refresh(){await call('open');await call('list_devices');scanned=true;}",
    "async function stop(){await host.close();}",
    part('  const vx =','  const host ='),
    part('  const messages =','  const recovery ='),
    part('  const notFailures','  async function stop('),
    part('  async function startShared',"  el('start').onclick"),
    'return {startShared,startExclusive,refresh,deviceFailureText};'
  ].join('\n'))(host,window,microphone,phones);
  return {...api,host,log,calls};
}

test('shared and exclusive launches preserve legacy errors and only count fixed device reasons', async t => {
  for (const mode of ['startShared','startExclusive']) {
    for (const [failure,reason,expected] of [
      ['list_devices',undefined,'device_scan'],
      ['probe',undefined,'device_scan'],
      ['start','input_open','input_open'],
      ['start','output_open','output_open'],
      ['start','bridge_busy','bridge_busy'],
      ['start','exclusive_unavailable','exclusive_unavailable'],
      ['start',undefined,'device_error'],
      ['start',privateText,'device_error'],
    ]) {
      const f = fixture(t,{failure,reason});
      await assert.rejects(f[mode](), e => {
        assert.equal(e.code,failure === 'probe' ? 'device_probe_unavailable' : 'device_error');
        assert.ok(!e.message.includes(privateText));
        if (expected === 'bridge_busy') assert.match(e.message,/OBS/);
        return true;
      });
      assert.deepEqual(f.log,[['mixer',false,expected]]);
      assert.ok(!f.calls.some(cmd => ['bridge_arm','confirm_unmute','start_monitor'].includes(cmd)));
    }
  }
});

test('exclusive endpoints disappear after selection, or exclusive mode never becomes active', async t => {
  for (const [options,code] of [
    [{missing:'input'},'input_open'], [{missing:'output'},'output_open'],
    [{exclusiveState:'fault'},'exclusive_unavailable'], [{exclusiveState:'inactive'},'exclusive_unavailable']
  ]) {
    const f = fixture(t,options);
    await assert.rejects(f.startExclusive(), {code:'device_error',deviceReason:code});
    assert.deepEqual(f.log,[['mixer',false,code]]);
    assert.equal(f.calls.includes('start'),!options.missing);
  }
});

test('scanning alone, previewing and unknown native detail do not add extra launch data', async t => {
  const f = fixture(t,{failure:'start',reason:privateText});
  await f.refresh();
  const reply = await f.host.invoke('start');
  assert.equal(reply.error.code,'device_error');
  assert.ok(!Object.hasOwn(reply.error,'deviceReason'));
  assert.ok(!JSON.stringify(reply).includes(privateText));
  await assert.rejects(f.startShared(true), {code:'device_error'});
  assert.deepEqual(f.log,[]);
  const scan = fixture(t,{failure:'probe'});
  await assert.rejects(scan.refresh(), {code:'device_probe_unavailable'});
  assert.deepEqual(scan.log,[]);
  const ok = fixture(t);
  await ok.startShared();
  assert.deepEqual(ok.log,['vocal_mixer',['mixer',true,undefined]]);
});

test('device advice is available in all five languages', t => {
  const f = fixture(t);
  for (const reason of ['device_scan','input_open','output_open','bridge_busy','exclusive_unavailable']) {
    const texts = new Set();
    for (const locale of i18n.LOCALES) {
      i18n.setLocale(locale,{persist:false,updateQuery:false});
      const text = f.deviceFailureText(reason);
      assert.ok(text && !text.includes(privateText));
      texts.add(text);
    }
    assert.equal(texts.size,5,reason);
  }
});
