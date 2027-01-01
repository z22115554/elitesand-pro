'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { EventEmitter } = require('node:events');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');
const { createVocalHost, registerVocalIpc } = require('../electron/vocal-ipc');

function fixture(overrides, devices = { inputs: ['mic'], outputs: ['phones'] }) {
  const instances = [];
  const host = createVocalHost({
    shellRoot: '/app', platform: 'win32', exists: () => true,
    makeInstaller: () => ({state: async () => 'absent'}),
    createClient(options) {
      const instance = Object.assign(new EventEmitter(), {
        options, calls: [], closed: 0,
        async start() { this.ready = true; },
        async close() { this.ready = false; this.closed++; },
        async request(cmd, args) {
          this.calls.push([cmd, args]);
          if (cmd === 'list_devices') return { inputs: devices.inputs, outputs: options.args.includes('device') ? devices.outputs : ['bridge'] };
          if (cmd === 'start') return { state: 'running' };
          return { cmd };
        },
      });
      instances.push(instance);
      return instance;
    },
    ...overrides,
  });
  return { host, instances };
}

const bridgeLocales = ['zh-TW','en-US','ja-JP','ko-KR','zh-CN','es-ES'];
const kitFiles = ['bin/64bit/elitesand-vocal-bridge.dll',...bridgeLocales.map(tag=>'data/locale/'+tag+'.ini')];
const engineResource = 'tools/vocal/elitesand-vocal-engine.exe';
const kitResources = ['tools/vocal/obs/install-plugin.cmd','tools/vocal/obs/install-plugin.ps1',
  ...kitFiles.map(f=>'tools/vocal/obs/obs-plugin/elitesand-vocal-bridge/'+f)];
const bundledManifest = files => ({schemaVersion:1,files:Object.fromEntries(files.map(f=>[f,'a'.repeat(64)]))});

test('OBS bridge ships six complete translations with matching printf arguments', () => {
  const dir = path.join(__dirname, '../native/audio-engine/obs-bridge/plugin/data/locale');
  const build = fs.readFileSync(path.join(__dirname, '../tools/build-installer.ps1'),'utf8');
  const read = tag => {
    const text = fs.readFileSync(path.join(dir,tag+'.ini'),'utf8');
    const messages = {};
    for (const line of text.trimEnd().split(/\r?\n/)) {
      const match = /^([\w.]+)="([^"]+)"$/.exec(line);
      assert.ok(match, tag+' '+line);
      assert.ok(!Object.hasOwn(messages, match[1]), tag+' duplicate '+match[1]);
      messages[match[1]] = match[2].match(/%[\d.]*[a-z]+|\\n/g) || [];
    }
    return messages;
  };
  const reference = read('en-US');
  for (const tag of bridgeLocales) {
    assert.deepEqual(read(tag),reference,tag);
    assert.ok(build.includes('obs-plugin\\elitesand-vocal-bridge\\data\\locale\\'+tag+'.ini'),tag);
  }
});

// The native plugin's removal callback is delivered asynchronously. This
// source contract runs even when libobs/the native plugin are not installed.
test('queued native backup removal retains the exact weak source and checks ownership before unbind', () => {
  const plugin = fs.readFileSync(path.join(__dirname, '../native/audio-engine/obs-bridge/plugin/src/vocal-bridge-source.cpp'), 'utf8');
  const start = plugin.indexOf('void onBackupRemoved(');
  const end = plugin.indexOf('void onSelfMute(', start);
  assert.ok(start >= 0 && end > start);
  const removed = plugin.slice(start, end);
  assert.match(removed, /calldata_ptr\(cd, "source"\)/);
  assert.match(removed, /std::unique_ptr<obs_weak_source_t, decltype\(&obs_weak_source_release\)>/);
  assert.match(removed, /obs_source_get_weak_source\(source\)/);
  assert.match(removed, /std::weak_ptr<VocalBridge> w/);
  assert.match(removed, /std::move\(removed\)/);
  const ownership = removed.indexOf('bb->backupWeak != pp->source.get()');
  const unbind = removed.indexOf('unbindLocked(*bb, false)');
  assert.ok(ownership >= 0 && unbind > ownership);
  assert.match(removed.slice(0, ownership), /std::lock_guard<std::mutex> lk\(bb->bindM\)/);
  assert.match(removed.slice(ownership, unbind), /return;/);
});

test('OBS guide returns the running channel and reveals only the supplied installer', async () => {
  const calls = [];
  const { host,instances }=fixture({ channel:'rehearsal', reveal:f=>calls.push(f) });
  assert.deepEqual((await host.invoke('obs_guide')).result,{channel:'rehearsal',installer:true,pluginState:'absent'});
  assert.ok((await host.invoke('reveal_obs_plugin')).ok);
  assert.deepEqual(calls,[path.join('/app','native','audio-engine','obs-bridge','windows','out','install-plugin.cmd')]);
  assert.equal(instances.length,0);
  const packaged=fixture({resourcesPath:'/resources',packagedResourceIntegrity:bundledManifest(kitResources),reveal:f=>calls.push(f)}).host;
  assert.ok((await packaged.invoke('reveal_obs_plugin')).ok);
  assert.equal(calls[1],path.join('/resources','tools','vocal','obs','install-plugin.cmd'));
  for (const options of [{platform:'darwin'},{exists:()=>false}]) {
    const missing=fixture({...options,reveal:f=>calls.push(f)}).host;
    assert.equal((await missing.invoke('obs_guide')).result.installer,false);
    assert.equal((await missing.invoke('reveal_obs_plugin')).error.code,'plugin_missing');
    assert.equal((await missing.invoke('install_obs_plugin')).error.code,'plugin_missing');
  }
  assert.equal(calls.length,2);
});

test('OBS installer is explicit, fixed to the kit, idempotent and independent of the audio queue', async t => {
  const { createObsInstaller } = require('../electron/obs-plugin-installer');
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'vocal install-'));
  t.after(() => fs.rmSync(root,{recursive:true,force:true}));
  const resourcesPath = path.join(root,'resources');
  const kit = path.join(resourcesPath,'tools','vocal','obs');
  const src = path.join(kit,'obs-plugin','elitesand-vocal-bridge');
  const dst = path.join(root,'obs-studio','plugins','elitesand-vocal-bridge');
  for (const f of ['install-plugin.cmd','install-plugin.ps1',
    ...kitFiles
      .map(f => path.relative(kit,path.join(src,f)))]) {
    fs.mkdirSync(path.dirname(path.join(kit,f)),{recursive:true});
    fs.writeFileSync(path.join(kit,f),f);
  }
  const env = {ProgramData:root};
  let calls = 0, release, signal;
  const started = new Promise(resolve=>{signal=resolve;});
  const makeInstaller = dir => createObsInstaller(dir, {env,run:async (exe,args,opts)=>{
    calls++;
    assert.equal(exe,'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe');
    assert.equal(args.at(-1),path.join(kit,'install-plugin.ps1'));
    assert.equal(opts.shell,false);
    assert.equal(opts.windowsHide,true);
    assert.equal(opts.env,env);
    await new Promise(resolve=>{release=resolve;signal();});
    fs.cpSync(src,dst,{recursive:true});
    const manifest = path.join(dst,'data/install-manifest.txt');
    const lines = kitFiles.map(file=>{
      const to = path.join(dst,file);
      return require('node:crypto').createHash('sha256').update(fs.readFileSync(to)).digest('hex')+'  '+to;
    });
    fs.writeFileSync(manifest,['\ufeff# test',...lines,'manifest  '+manifest,''].join('\r\n'));
  }});
  const {host,instances} = fixture({resourcesPath,packagedResourceIntegrity:bundledManifest(kitResources),exists:fs.existsSync,makeInstaller});
  assert.equal((await host.invoke('obs_guide')).result.pluginState,'absent');
  for (const args of [{path:'another.cmd'},{args:[]},{PortableObs:'elsewhere'}])
    assert.equal((await host.invoke('install_obs_plugin',args)).error.code,'bad_request');
  assert.equal(calls,0);
  const pending = host.invoke('install_obs_plugin');
  await started;
  assert.equal((await host.invoke('install_obs_plugin')).result.pluginState,'busy');
  assert.ok((await host.invoke('shutdown')).ok);
  release();
  assert.equal((await pending).result.pluginState,'installed');
  assert.equal((await host.invoke('install_obs_plugin')).result.pluginState,'installed');
  assert.equal(calls,1);
  assert.equal(instances.length,0);
  const manifest = path.join(dst,'data/install-manifest.txt');
  const original = fs.readFileSync(manifest);
  fs.unlinkSync(manifest);
  assert.equal((await host.invoke('obs_guide')).result.pluginState,'different');
  fs.writeFileSync(manifest,'manifest  '+manifest);
  assert.equal((await host.invoke('obs_guide')).result.pluginState,'different');
  // A previous two-language installation must be offered an explicit upgrade.
  const added = bridgeLocales.slice(2);
  const old = original.toString().split('\r\n').filter(line=>!added.some(tag=>line.endsWith(tag+'.ini')));
  fs.writeFileSync(manifest,old.join('\r\n'));
  assert.equal((await host.invoke('obs_guide')).result.pluginState,'different');
  fs.writeFileSync(manifest,original);
  for (const tag of added) {
    const file = path.join('data','locale',tag+'.ini');
    const bundled = path.join(src,file), installed = path.join(dst,file);
    fs.unlinkSync(installed);
    assert.equal((await host.invoke('obs_guide')).result.pluginState,'different',tag);
    fs.copyFileSync(bundled,installed);
    fs.unlinkSync(bundled);
    assert.equal((await host.invoke('install_obs_plugin')).error.code,'plugin_missing',tag);
    fs.copyFileSync(installed,bundled);
  }
  assert.equal((await host.invoke('obs_guide')).result.pluginState,'installed');
  assert.equal(calls,1);
  fs.writeFileSync(path.join(dst,'data/locale/zh-TW.ini'),'outdated');
  assert.equal((await host.invoke('obs_guide')).result.pluginState,'different');
  for (const [code,expected] of [[2,'obs_open'],[3,'unavailable'],[1,'install_failed'],[0,'verify_failed']]) {
    const obs = createObsInstaller(kit,{env,run:async()=>{ if (code) throw Object.assign(new Error('private path'),{code}); }});
    assert.equal(await obs.install(),expected);
  }
  fs.unlinkSync(path.join(src,'data/locale/en-US.ini'));
  assert.equal((await host.invoke('install_obs_plugin')).error.code,'plugin_missing');
  assert.equal(calls,1);
});

test('packaged optional mixer tools follow the current manifest rather than leftovers from an older update', async () => {
  for (const [files,engineIncluded,kitIncluded] of [
    [[engineResource,...kitResources],true,true],
    [[engineResource],true,false],
    [kitResources,false,true],
    [[],false,false],
    [[engineResource,...kitResources.slice(0,-1)],true,false],
    [[engineResource,...kitResources.filter(f=>!f.endsWith('install-plugin.ps1'))],true,false],
  ]) {
    // All old physical files still exist. Only files in this release's
    // startup-verified manifest can be offered as this bundle.
    const reveal=[],install=[],state=[];
    const {host,instances}=fixture({resourcesPath:'/resources',exists:()=>true,
      packagedResourceIntegrity:bundledManifest(files),reveal:f=>reveal.push(f),
      makeInstaller:()=>({state:async()=>{state.push(true);return 'different'},
        install:async()=>{install.push(true);return 'installed'}})});
    const guide=(await host.invoke('obs_guide')).result;
    assert.equal(guide.installer,kitIncluded);
    assert.equal(guide.pluginState,kitIncluded?'different':'missing');
    assert.equal(state.length,kitIncluded?1:0);
    assert.equal(install.length,0);
    const manual=await host.invoke('install_obs_plugin');
    const revealed=await host.invoke('reveal_obs_plugin');
    const open=await host.invoke('open');
    assert.equal(manual.ok,kitIncluded);
    assert.equal(revealed.ok,kitIncluded);
    assert.equal(open.ok,engineIncluded);
    if (!kitIncluded) {
      assert.equal(manual.error.code,'plugin_missing');
      assert.equal(revealed.error.code,'plugin_missing');
    }
    if (!engineIncluded) assert.equal(open.error.code,'engine_missing');
    assert.equal(reveal.length,kitIncluded?1:0);
    assert.equal(install.length,kitIncluded?1:0);
    assert.equal(instances.length,engineIncluded?1:0);
    await host.close();
  }
  // Manifest membership doesn't mask a missing current bundled file.
  const {host}=fixture({resourcesPath:'/resources',
    packagedResourceIntegrity:bundledManifest([engineResource,...kitResources]),
    exists:file=>!file.endsWith('elitesand-vocal-engine.exe')&&!file.endsWith('/ko-KR.ini')&&!file.endsWith('\\ko-KR.ini')});
  assert.equal((await host.invoke('obs_guide')).result.installer,false);
  assert.equal((await host.invoke('open')).error.code,'engine_missing');
  // A real packaged shell already refuses invalid startup manifests.
  // Development still accepts locally built files without such a manifest.
  const dev=fixture({}).host;
  assert.equal((await dev.invoke('obs_guide')).result.installer,true);
  assert.ok((await dev.invoke('open')).ok);
  await dev.close();
  const unverified=fixture({resourcesPath:'/resources'}).host;
  assert.equal((await unverified.invoke('obs_guide')).result.installer,false);
  assert.equal((await unverified.invoke('open')).error.code,'engine_missing');
  // Exercise the real shell's host construction in isolation. The verified
  // manifest must be forwarded, not reconstructed from directory contents.
  const shell=fs.readFileSync(path.join(__dirname,'../electron/shell.js'),'utf8');
  const start=shell.indexOf('  const vocalHost = createVocalHost({');
  const end=shell.indexOf('  });',start);
  assert.ok(start>=0 && end>start);
  const manifest=bundledManifest([engineResource]);
  const options=vm.runInNewContext(shell.slice(start,end+5)+'\nvocalHost;',{
    createVocalHost:args=>args,shellRoot:'/app',app:{isPackaged:true},
    processObject:{resourcesPath:'/resources',platform:'win32'},packagedResourceIntegrity:manifest
  });
  assert.equal(options.packagedResourceIntegrity,manifest);
});

test('scene setup checks the OBS instance, program scene and device pair before requesting any write', async () => {
  const { createObsSetup } = require('../electron/obs-scene-setup');
  const pipe = 'Elitesand-Vocal-Setup-v1-77';
  const names = ['ignored',pipe];
  const writes = [];
  let needMic = false;
  let scene = {code:'ready',api:2,id:'scene-1',scene:'直播',live:false,rate:48000,bridge:'missing'};
  const makeSetup = channel => createObsSetup(channel,{
    list:async()=>names,
    send:async(name,body)=>{
      assert.equal(name,pipe);
      if (body.action === 'inspect' || body.action === 'check') return scene;
      // The plugin refuses without touching OBS until each question was answered.
      if (needMic && !body.createMic) return {code:'need_mic'};
      if (scene.live && !body.allowLive) return {code:'live',outputs:['stream','unknown']};
      writes.push(body);
      return {code:'linked'};
    }
  });
  const inputs = [{id:'wasapi:mic'},{id:'wasapi:spare'}];
  const {host} = fixture({channel:'rehearsal',makeSetup},{inputs,outputs:[]});
  const get = async()=> (await host.invoke('obs_target')).result;
  const perform = args=>host.invoke('setup_obs_scene',args);
  const initial = await get();
  assert.equal(initial.scene,'直播');
  const request = {target:initial.target,input:inputs[0].id,backup:inputs[0].id,exclusive:false};
  assert.equal((await perform(request)).error.code,'bad_request');
  await host.invoke('open');
  await host.invoke('list_devices');
  for (const extra of [{channel:'custom'},{input:'wasapi:unknown'},{backup:inputs[1].id},{exclusive:true},
    {exclusive:'false'},{target:null},{target:''},{backup:'wasapi:x',exclusive:true}])
    assert.equal((await perform({...request,...extra})).error.code,'bad_request');
  names.push('Elitesand-Vocal-Setup-v1-22');
  assert.equal((await perform(request)).result.code,'multiple');
  names.pop();
  scene = {...scene,id:'scene-2'};
  assert.equal((await perform(request)).result.code,'changed');
  request.target=(await get()).target;
  // Streaming started after the panel last looked: nothing is written until the user agrees.
  scene = {...scene,live:true};
  assert.deepEqual((await perform(request)).result,{code:'live',outputs:['stream'],silent:false});
  needMic = true;
  assert.equal((await perform({...request,allowLive:true})).result.code,'need_mic');
  assert.equal((await perform({...request,createMic:true})).result.code,'live');
  for (const flag of ['allowLive','createMic']) for (const value of ['true',1,null])
    assert.equal((await perform({...request,[flag]:value})).error.code,'bad_request');
  // An older plugin would add a mic silently or refuse forever. Update it first.
  for (const old of [{api:undefined},{api:1},{live:'false'},{rate:undefined},{bridge:null}]) {
    const kept = scene;
    scene = {...scene,...old};
    assert.equal((await perform({...request,allowLive:true,createMic:true})).result.code,'outdated');
    scene = kept;
  }
  assert.equal(writes.length,0);
  assert.equal((await perform({...request,allowLive:true,createMic:true})).result.code,'linked');
  assert.deepEqual(writes.pop(),{action:'setup',id:'scene-2',scene:'直播',channel:'rehearsal',
    input:'mic',backup:'mic',exclusive:false,allowLive:true,createMic:true});
  scene = {...scene,live:false};
  needMic = false;
  assert.equal((await perform(request)).result.code,'linked');
  assert.deepEqual(writes[0],{action:'setup',id:'scene-2',scene:'直播',channel:'rehearsal',
    input:'mic',backup:'mic',exclusive:false,allowLive:false,createMic:false});
  assert.equal((await perform({...request,exclusive:true,backup:inputs[1].id})).result.code,'linked');
  assert.equal(writes[1].backup,'spare');
  assert.equal((await perform({...request,backup:''})).error.code,'bad_request');
  assert.equal((await perform({...request,exclusive:true,backup:''})).result.code,'linked');
  assert.equal(writes[2].backup,'');
  await host.invoke('select_devices',{input:inputs[0].id});
  await host.invoke('start');
  assert.equal((await perform({...request,exclusive:true,backup:inputs[1].id})).error.code,'bad_request');
  names.pop();
  assert.equal((await get()).code,'offline');
  assert.equal((await fixture({platform:'darwin'}).host.invoke('obs_target')).error.code,'unsupported');
  assert.equal(writes.length,3);
  await host.close();
});

test('preflight is read-only and undo checks the instance, scene and live state again', async () => {
  const {createObsSetup} = require('../electron/obs-scene-setup');
  const names=['Elitesand-Vocal-Setup-v1-17'];
  const scene={code:'ready',api:2,id:'abc',scene:'試播',bridge:'ok',rate:48000,streamTrack:1,live:true,outputs:['record'],
    backup:'silent',backupDevice:'endpoint',canRestore:true,trackOk:true};
  const writes=[];
  const {host,instances}=fixture({channel:'qa',makeSetup:channel=>createObsSetup(channel,{
    list:async()=>names,
    send:async(name,body)=>{
      if(body.action==='check') { assert.equal(body.channel,'qa'); return scene; }
      if(body.action==='inspect') return scene;
      if(scene.live && !body.allowLive) return {code:'live',outputs:scene.outputs,silent:true};
      writes.push(body);
      return {code:'restored'};
    }
  })});
  const check=async()=>(await host.invoke('check_obs_scene')).result;
  const preview=await check();
  assert.equal(preview.canRestore,true);
  assert.deepEqual(preview.outputs,['record']);
  assert.equal(preview.backupDevice,'wasapi:endpoint');
  const undo=async extra=>(await host.invoke('restore_obs_scene',{target:preview.target,...extra})).result.code;
  assert.equal(await undo(),'live');
  assert.equal(await undo({allowLive:false}),'live');
  assert.equal((await host.invoke('restore_obs_scene',{target:preview.target})).result.silent,true);
  assert.equal(writes.length,0);
  assert.equal(await undo({allowLive:true}),'restored');
  assert.deepEqual(writes.pop(),{action:'restore',id:'abc',scene:'試播',channel:'qa',allowLive:true});
  scene.live=false;
  names[0]='Elitesand-Vocal-Setup-v1-51';
  assert.equal(await undo(),'changed');
  names[0]='Elitesand-Vocal-Setup-v1-17';
  scene.id='changed';
  assert.equal(await undo(),'changed');
  scene.id='abc';
  assert.equal(writes.length,0);
  assert.equal(await undo(),'restored');
  assert.deepEqual(writes,[{action:'restore',id:'abc',scene:'試播',channel:'qa',allowLive:false}]);
  scene.code='changed';
  assert.equal((await check()).code,'outdated');
  assert.equal(instances.length,0);
  assert.equal((await host.invoke('restore_obs_scene',{target:preview.target,allowLive:'yes'})).error.code,'bad_request');
  assert.equal((await host.invoke('restore_obs_scene',{target:preview.target,createMic:true})).error.code,'bad_request');
  for (const target of ['',null,{},'x'.repeat(4097)])
    assert.equal((await host.invoke('restore_obs_scene',{target})).error.code,'bad_request');
  assert.equal((await host.invoke('check_obs_scene',{kind:'restore'})).error.code,'bad_request');
  assert.equal((await fixture({platform:'darwin'}).host.invoke('check_obs_scene')).error.code,'unsupported');
  await host.close();
});

test('further OBS scenes are listed read-only and added only by an up-to-date plugin after consent', async () => {
  const {createObsSetup} = require('../electron/obs-scene-setup');
  const ready={code:'ready',api:2,multi:true,id:'a',scene:'唱歌',live:true,outputs:['stream'],rate:48000,bridge:'inactive',here:'off',places:2};
  const sent=[];
  const list=[{id:'a',name:'唱歌',state:'on',voice:true},{id:'b',name:'講話',state:'odd',voice:'yes'},{id:7,name:'壞的'}];
  const {host}=fixture({channel:'qa',makeSetup:channel=>createObsSetup(channel,{
    list:async()=>['Elitesand-Vocal-Setup-v1-17'],
    send:async(_name,body)=>{
      sent.push(body.action);
      if (body.action==='scenes') return {code:'ready',id:'a',scene:'唱歌',scenes:list};
      if (body.action!=='add') return ready;
      if (!body.allowLive) return {code:'live',outputs:['stream']};
      assert.deepEqual(body,{action:'add',id:'a',scene:'唱歌',channel:'qa',allowLive:true,scenes:['b','c']});
      return {code:'added',added:1,skipped:['別支',4]};
    }
  })});
  const ask=async(cmd,args)=>(await host.invoke(cmd,args)).result;
  const now=await ask('check_obs_scene');
  assert.deepEqual([now.multi,now.here,now.places],[true,'off',2]);
  const found=await ask('list_obs_scenes');
  assert.equal(found.target,now.target);
  assert.deepEqual(found.scenes,[{id:'a',name:'唱歌',state:'on',voice:true,current:true},{id:'b',name:'講話',state:'off',voice:false,current:false}]);
  const add={target:now.target,scenes:['b','c']};
  assert.equal((await ask('add_obs_scenes',add)).code,'live');
  assert.deepEqual(await ask('add_obs_scenes',{...add,allowLive:true}),{code:'added',added:1,skipped:['別支']});
  assert.equal((await ask('add_obs_scenes',{...add,target:'other'})).code,'changed');
  // The plugin of 1.4.0 knows one scene: say so, and send it nothing it would misread.
  delete ready.multi;
  sent.length=0;
  assert.equal((await ask('list_obs_scenes')).code,'outdated');
  assert.equal((await ask('add_obs_scenes',add)).code,'outdated');
  assert.ok(!sent.includes('add') && !sent.includes('scenes'));
  for (const bad of [{},{target:''},{scenes:[]},{scenes:'b'},{scenes:['b','b']},{scenes:['../x']},{scenes:[7]},
    {scenes:Array.from({length:201},(_,i)=>'s'+i)},{allowLive:'yes'},{extra:1}])
    assert.equal((await host.invoke('add_obs_scenes',Object.keys(bad).length ? {...add,...bad} : {})).error.code,'bad_request',JSON.stringify(bad));
  assert.equal((await fixture({platform:'darwin'}).host.invoke('list_obs_scenes')).error.code,'unsupported');
  await host.close();
});

test('a lost reply is uncertain only when a write was actually sent', async () => {
  const {createObsSetup} = require('../electron/obs-scene-setup');
  const ready={code:'ready',api:2,id:'a',scene:'s',live:false,rate:48000,bridge:'missing'};
  let failOn='';
  const perform=createObsSetup('qa',{list:async()=>['Elitesand-Vocal-Setup-v1-9'],send:async(_,body)=>{
    if(body.action===failOn) throw new Error();
    return ready;
  }});
  const {target}=await perform({kind:'check'});
  const setup={target,input:'wasapi:m',backup:'wasapi:m',exclusive:false};
  failOn='check';
  assert.equal((await perform(setup)).code,'offline');
  assert.equal((await perform({kind:'restore',target})).code,'offline');
  failOn='setup';
  assert.equal((await perform(setup)).code,'uncertain');
  failOn='restore';
  assert.equal((await perform({kind:'restore',target})).code,'uncertain');
});

test('preload exposes only the fixed vocal channel in the main frame', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../electron/preload.js'), 'utf8');
  for (const isMainFrame of [false, true]) {
    const apis = {};
    vm.runInNewContext(source, { process: { isMainFrame }, require: () => ({
      contextBridge: { exposeInMainWorld: (key, value) => { apis[key] = value; } },
      ipcRenderer: { invoke: async (...args) => args },
    }) });
    if (!isMainFrame) assert.equal(apis.electronVocal, undefined);
    else {
      assert.deepEqual(Object.keys(apis.electronVocal), ['invoke']);
      assert.deepEqual(await apis.electronVocal.invoke('meters', {}), ['elitesand:vocal', 'meters', {}]);
      assert.equal((await apis.electronVocal.invoke('install_obs_plugin')).error.code,'forbidden');
      assert.equal((await apis.electronVocal.invoke('setup_obs_scene')).error.code,'forbidden');
      assert.equal((await apis.electronVocal.invoke('restore_obs_scene')).error.code,'forbidden');
      const pcm = new ArrayBuffer(1920);
      assert.deepEqual(await apis.electronVocal.invoke('exclusive_music', { pcm }), ['elitesand:vocal', 'exclusive_music', { pcm }]);
    }
  }
});

test('only the current desktop panel may open the audio engine, and losing it releases the mic', async () => {
  const { host, instances } = fixture();
  const window = new EventEmitter();
  const mainFrame = { url: 'http://127.0.0.1:31946/panel?electronShell=1' };
  const sender = window.webContents = Object.assign(new EventEmitter(), { mainFrame });
  let permitted = true;
  let handle;
  registerVocalIpc({
    window, host, port: 31946, canAccess: () => permitted,
    ipcMain: { handle(channel, cb) { assert.equal(channel, 'elitesand:vocal'); handle = cb; } },
  });
  const event = { sender, senderFrame: mainFrame };
  for (const bad of [null, { ...event, sender: {} }, { ...event, senderFrame: { ...mainFrame } }]) {
    assert.equal((await handle(bad, 'open')).error.code, 'forbidden');
    assert.equal((await handle(bad, 'install_obs_plugin')).error.code,'forbidden');
    assert.equal((await handle(bad, 'setup_obs_scene')).error.code,'forbidden');
    assert.equal((await handle(bad, 'restore_obs_scene')).error.code,'forbidden');
    assert.equal((await handle(bad, 'check_obs_scene')).error.code,'forbidden');
    assert.equal((await handle(bad, 'exclusive_music', { pcm: new ArrayBuffer(1920) })).error.code, 'forbidden');
  }
  for (const url of ['http://127.0.0.1:31946/display', 'http://10.0.0.1:31946/panel', 'http://127.0.0.1:3000/panel']) {
    mainFrame.url = url;
    assert.equal((await handle(event, 'open')).error.code, 'forbidden');
  }
  mainFrame.url = 'http://127.0.0.1:31946/panel';
  permitted = false;
  assert.equal((await handle(event, 'open')).error.code, 'forbidden');
  assert.equal(instances.length, 0);
  permitted = true;
  for (const release of [
    () => sender.emit('render-process-gone', {}, { reason: 'crashed' }),
    () => sender.emit('did-start-navigation', { isMainFrame: true, isSameDocument: false }),
    () => window.emit('closed'),
  ]) {
    assert.ok((await handle(event, 'open')).ok);
    sender.emit('did-start-navigation', { isMainFrame: false });
    sender.emit('did-start-navigation', { isMainFrame: true, isSameDocument: true });
    assert.ok((await handle(event, 'status')).ok);
    const start = handle(event, 'start');
    release();
    assert.equal((await start).error.code, 'cancelled');
    assert.equal((await host.invoke('status')).error.code, 'not_running');
    assert.equal(instances.at(-1).closed, 1);
  }
});

test('vocal client keeps settings ephemeral, routes the program to OBS and enumerates headphones separately', async () => {
  const { host, instances } = fixture({ resourcesPath: '/resources', packagedResourceIntegrity:bundledManifest([engineResource]), channel: 'round2qa' });
  const [a, b] = await Promise.all([host.invoke('open'), host.invoke('open')]);
  assert.deepEqual(a, b);
  assert.equal(a.result.channel, 'round2qa');
  assert.equal(instances.length, 1);
  const [client] = instances;
  assert.equal(client.options.enginePath, path.join('/resources', 'tools/vocal/elitesand-vocal-engine.exe'));
  assert.equal(client.options.maxRestarts, 0);
  assert.deepEqual(client.options.args, ['--settings', 'none', '--output', 'obs-bridge', '--bridge-channel', 'round2qa', '--bridge-stereo']);
  assert.deepEqual((await host.invoke('list_devices')).result, { inputs: ['mic'], outputs: ['phones'] });
  assert.deepEqual(instances[1].calls.map(x => x[0]), ['list_devices']);
  assert.equal(instances[1].closed, 1);
  await host.invoke('select_devices', { input: 'mic', output: 'arbitrary' });
  assert.deepEqual(client.calls.at(-1), ['select_devices', { input: 'mic', output: 'obs-bridge:round2qa' }]);
  await host.invoke('select_monitor', { output: 'phones' });
  assert.deepEqual(client.calls.at(-1), ['select_monitor', { output: 'phones' }]);
  await Promise.all([host.close(), host.close()]);
  assert.equal(client.closed, 1);
  assert.equal(host.active(), false);
});

test('reject commands, injected envelope fields and unsafe argument types before launch', async () => {
  const { host, instances } = fixture();
  for (const [cmd, args] of [
    ['start_preview',{retain:1}], ['start_preview',{retain:true,output:'wasapi:phones'}],
    ['replay_preview',{preset:{chain:[]}}], ['replay_preview',{gain:13}],
    ['start_preview',{retain:true,loop:true}], ['replay_preview',{loop:'true'}],
    ['update_preview',{}], ['update_preview',{loop:1}], ['update_preview',{loop:undefined}],
    ['update_preview',{loop:true,output:'wasapi:phones'}], ['update_preview',{gain:0,input:'wasapi:mic'}],
    ['update_preview',{loop:false,preset:{chain:[{}]}}], ['update_preview',{gain:-25}],
    ['update_preview',{gain:NaN}], ['update_preview',{gain:'0'}], ['update_preview',{gain:0,preset:{chain:[]}}],
    ['update_preview',{gain:0,preset:{chain:Array(13).fill({})}}],
    ['replay_preview',{output:'obs-bridge:main'}], ['stop_preview_input',{id:1}],
    ['clear_preview',{output:'wasapi:x'}], ['replay_preview',{file:'untrusted'}],
    ['start_preview',{seconds:999}], ['stop_preview',{path:'x'}],
    ['start_preview',{output:'obs-bridge:main'}], ['start_preview',{output:1}], ['start_preview',{output:''}],
    ['obs_guide',{channel:'other'}], ['reveal_obs_plugin',{path:'other'}],
    ['sim_fault'], ['constructor'], ['__proto__'], ['save_settings'], ['open', { enginePath: '/tmp' }],
    ['list_devices', { cmd: 'start' }], ['stop', { id: 1 }], ['stop', { v: 2 }],
    ['set_bypass', { target: 'limiter', bypass: true }], ['set_input_gain', { db: NaN }],
    ['apply_preset', { preset: 'x'.repeat(65536) }], ['select_monitor', { output: 'obs-bridge:main' }],
    ['confirm_unmute', { generation: -1 }], ['select_devices', { input: '' }],
    ['select_exclusive', { output: 'obs-bridge:main', dry: 0.15 }],
    ['select_exclusive', { output: 'wasapi:', dry: 0.15 }],
    ['select_exclusive', { output: 'wasapi:out\u0000other', dry: 0.15 }],
    ['select_exclusive', { output: 'wasapi:out', input: 'wasapi:in', dry: 0.15 }],
    ...[undefined, NaN, Infinity, -0.01, 1.01, '0.15'].flatMap(dry => [
      ['select_exclusive', { output: 'wasapi:out', dry }], ['exclusive_gain', { dry }],
    ]),
    ['exclusive_music', { pcm: new ArrayBuffer(1920), cmd: 'start' }],
    ...[new ArrayBuffer(1919), new Uint8Array(1921), new Int16Array(960), new SharedArrayBuffer(1920),
      new Uint8Array(new SharedArrayBuffer(1920)), 'a'.repeat(2560), { byteLength: 1920 }, null]
      .map(pcm => ['exclusive_music', { pcm }]),
  ]) assert.equal((await host.invoke(cmd, args)).error.code, 'bad_request', cmd);
  assert.equal(instances.length, 0);
  assert.equal((await fixture({ platform: 'darwin' }).host.invoke('open')).error.code, 'unsupported');
  assert.equal((await fixture({ exists: () => false }).host.invoke('open')).error.code, 'engine_missing');
});

async function exclusiveFixture() {
  let clock = 0;
  const [input, output] = ['wasapi:mic', 'wasapi:phones'];
  const devices = {
    inputs: [{ id: input, name: 'Microphone' }, { id: 'wasapi:capture', name: 'CABLE Output (VB-Audio Virtual Cable)' }],
    outputs: [{ id: output, name: 'Headphones' }, { id: 'wasapi:render', name: 'CABLE In 16ch (VB-Audio Virtual Cable)' }],
  };
  const { host, instances } = fixture({ now: () => clock }, devices);
  const select = () => host.invoke('select_exclusive', { output, dry: 0.15 });
  const send = (pcm = new ArrayBuffer(1920)) => host.invoke('exclusive_music', { pcm });
  await host.invoke('open');
  const [client] = instances;
  const prepare = async () => {
    assert.ok((await host.invoke('list_devices')).ok);
    assert.ok((await host.invoke('select_devices', { input })).ok);
    assert.ok((await select()).ok);
  };
  return { host, client, devices, input, output, select, send, prepare, advance(ms) { clock += ms; } };
}

test('shared monitor refuses only matching named virtual-cable endpoints, before changing native routing', async () => {
  const mic = { id:'wasapi:capture', name:'CABLE-A Output (VB-Audio Cable A)' };
  const output = { id:'wasapi:render', name:'' };
  const { host, instances } = fixture({}, {inputs:[mic],outputs:[output]});
  const request = async (cmd,args) => {
    const reply = await host.invoke(cmd,args);
    assert.ok(reply.ok, cmd + ': ' + JSON.stringify(reply.error));
  };
  await request('open');
  for (const [inputName, outputName, isLoop] of [
    ['CABLE Output (VB-Audio Virtual Cable)','CABLE Input (VB-Audio Virtual Cable)',true],
    ['CABLE-A Output (VB-Audio Cable A)','CABLE-A Input (VB-Audio Cable A)',true],
    ['CABLE-B Output (2- VB-Audio Cable B)','CABLE-B In 16ch (2- VB-Audio Cable B)',true],
    ['CABLE-A Output (VB-Audio Cable A)','CABLE-B Input (VB-Audio Cable B)',false],
    ['CABLE-A Output (2- VB-Audio Cable A)','CABLE-A Input (3- VB-Audio Cable A)',false],
    ['CABLE-A Output (VB-Audio Cable A)','Studio headphones',false],
    ['USB headset','USB headset',false],
    ['CABLE-A Output (USB Audio)','CABLE-A Input (USB Audio)',false],
    ['Mic CABLE-A Output (VB-Audio Cable A)','CABLE-A Input (VB-Audio Cable A)',false],
  ]) {
    mic.name = inputName;
    output.name = outputName;
    await request('list_devices');
    await request('select_devices',{input:mic.id});
    await request('start');
    const calls = instances[0].calls;
    const before = calls.length;
    const selected = await host.invoke('select_monitor',{output:output.id,lowLatency:true});
    if (isLoop) {
      assert.deepEqual(selected,{ok:false,error:{code:'bad_request',message:'輸入與監聽使用同一條虛擬線路會產生回授，請改選耳機。'}});
      assert.equal(calls.length,before,'do not modify the running program or monitor');
    } else {
      assert.ok(selected.ok, inputName + ' → ' + outputName);
      await request('start_monitor');
      await request('stop_monitor');
    }
    await request('stop');
  }
  await host.close();
});

test('preview without monitoring accepts only a listed output and rejects cable feedback', async () => {
  const { host, client, input, output } = await exclusiveFixture();
  const preview = output => host.invoke('start_preview', { output });
  await host.invoke('list_devices');
  assert.equal((await preview(output)).error.code, 'bad_request');
  await host.invoke('select_devices', {input:'wasapi:capture'});
  await host.invoke('start');
  assert.equal((await preview('wasapi:render')).error.code, 'bad_request');
  assert.equal((await preview(input)).error.code, 'bad_request');
  assert.equal((await preview('wasapi:missing')).error.code, 'bad_request');
  assert.ok((await preview(output)).ok);
  assert.deepEqual(client.calls.at(-1),['start_preview',{ output }]);
  assert.ok((await host.invoke('start_preview',{retain:true})).ok);
  assert.ok((await host.invoke('stop_preview_input')).ok);
  assert.equal((await host.invoke('replay_preview',{output:'wasapi:render'})).error.code,'bad_request');
  assert.equal((await host.invoke('replay_preview',{output:'wasapi:missing'})).error.code,'bad_request');
  assert.ok((await host.invoke('replay_preview',{output,gain:-3})).ok);
  assert.ok((await host.invoke('replay_preview',{output,gain:-3,loop:true})).ok);
  assert.deepEqual(client.calls.at(-1),['replay_preview',{output,gain:-3,loop:true}]);
  assert.equal((await host.invoke('update_preview',{output,loop:false})).error.code,'bad_request');
  assert.ok((await host.invoke('update_preview',{loop:false})).ok);
  assert.deepEqual(client.calls.at(-1),['update_preview',{loop:false}]);
  assert.ok((await host.invoke('clear_preview')).ok);
  assert.equal(client.calls.some(([cmd])=>cmd.includes('monitor')),false);
  await host.close();
});

test('loop and tone updates use only the retained take, without routing or live effect commands', async () => {
  const { host, client, output, prepare, send } = await exclusiveFixture();
  await prepare();
  await host.invoke('start');
  assert.equal((await host.invoke('replay_preview',{output,loop:true})).error.code,'bad_request');
  const lib = require('../public/js/vocal-library');
  const preset = lib.chain(lib.create('radio'));
  const commands = [
    ['start_preview', {retain:true}],
    ['replay_preview', {loop:true}],
    ['update_preview', {preset,gain:-3}],
    ['update_preview', {loop:false}],
    ['update_preview', {gain:0,loop:true}],
    ['stop_preview', {}],
    ['clear_preview', {}],
  ];
  const before = client.calls.length;
  for (const [cmd,args] of commands) assert.ok((await host.invoke(cmd,args)).ok,cmd);
  assert.deepEqual(client.calls.slice(before),commands);
  assert.ok((await send()).ok);
  await host.close();
});

test('exclusive endpoints require a fresh native device pair and reject virtual cable feedback', async () => {
  const { host, client, devices, input, output, select } = await exclusiveFixture();
  await host.invoke('select_devices', { input });
  assert.equal((await select()).error.code, 'bad_request');
  await host.invoke('list_devices');
  assert.equal((await select()).error.code, 'bad_request');
  for (const [mic, phones] of [[output, input], [input, input], [output, output], ['wasapi:missing', output],
    [input, 'wasapi:missing'], ['wasapi:capture', 'wasapi:render']]) {
    await host.invoke('select_devices', { input: mic });
    assert.equal((await host.invoke('select_exclusive', { output: phones, dry: 0.15 })).error.code, 'bad_request');
  }
  devices.outputs = [];
  await host.invoke('list_devices');
  await host.invoke('select_devices', { input });
  assert.equal((await select()).error.code, 'bad_request');
  assert.equal(client.calls.some(([cmd]) => cmd === 'select_exclusive'), false);
  await host.close();
});

test('exclusive music accepts only an active session and preserves exact stereo bytes across realms', async () => {
  const { host, client, output, select, prepare, send, advance } = await exclusiveFixture();
  assert.equal((await send()).error.code, 'not_running');
  await prepare();
  assert.deepEqual(client.calls.at(-1), ['select_exclusive', { output, dry: 0.15 }]);
  assert.equal((await send()).error.code, 'not_running');
  assert.equal((await host.invoke('exclusive_gain', { dry: 0 })).error.code, 'invalid_state');
  await host.invoke('start');
  for (const dry of [0, 0.15, 1]) {
    assert.ok((await host.invoke('exclusive_gain', { dry })).ok);
    assert.deepEqual(client.calls.at(-1), ['exclusive_gain', { dry }]);
  }
  assert.equal((await host.invoke('start_preview',{output})).error.code,'bad_request');
  assert.ok((await host.invoke('start_preview')).ok);
  const pcm = vm.runInNewContext('new Uint8Array(1920).map((_, i) => i % 251).buffer');
  const view = new Uint8Array(1930).subarray(5, 1925);
  view.set(new Uint8Array(pcm));
  for (let i = 0; i < 100; i++) {
    advance(10);
    assert.ok((await send(i % 2 ? pcm : view)).ok);
    assert.deepEqual(client.calls.at(-1), ['exclusive_music', { pcm: Buffer.from(pcm).toString('base64') }]);
  }
  for (const [cmd, args] of [['select_monitor', { output }], ['start_monitor'], ['start']])
    assert.equal((await host.invoke(cmd, args)).error.code, 'invalid_state');
  await host.invoke('shutdown');
  assert.equal(client.closed, 1);
  assert.equal((await send()).error.code, 'not_running');
  await host.invoke('open');
  assert.equal((await select()).error.code, 'bad_request');
  await host.close();
});

test('music backpressure is bounded independently of stop and stale replies are discarded', async () => {
  const { host, client, send, prepare, advance } = await exclusiveFixture();
  await prepare();
  await host.invoke('start');
  for (let n = 0; n < 8; ++n) assert.ok((await send()).ok);
  assert.equal((await send()).error.code, 'busy');
  advance(1000);
  const resolve = [];
  client.request = () => new Promise(done => resolve.push(done));
  const inflight = Array.from({ length: 8 }, () => send());
  advance(1000);
  assert.equal((await send()).error.code, 'busy');
  assert.equal(resolve.length, 8);
  const closing = host.close();
  assert.equal((await send()).error.code, 'not_running');
  await closing;
  assert.equal(client.closed, 1);
  resolve.forEach(done => done({}));
  assert.ok((await Promise.all(inflight)).every(r => r.error.code === 'cancelled'));
});

test('exclusive native fault shuts down without retry and music pipe failures surface', async () => {
  const { host, client, send, prepare } = await exclusiveFixture();
  await prepare();
  await host.invoke('start');
  client.child = { stdin: { writableNeedDrain: true } };
  assert.equal((await send()).error.code, 'busy');
  client.child.stdin.writableNeedDrain = false;
  client.request = async () => { throw Object.assign(new Error('internal'), { code: 'EPIPE' }); };
  assert.equal((await send()).error.code, 'EPIPE');
  client.emit('fault', { reason: 'playbackLost' });
  assert.equal((await send()).error.code, 'not_running');
  assert.equal((await host.invoke('status')).error.code, 'not_running');
  assert.equal(client.closed, 1);
});

test('failed exclusive setup or activation never leaks into a later ordinary start', async () => {
  for (const step of ['select_exclusive', 'start', 'fault']) {
    const { host, client, input, select, send } = await exclusiveFixture();
    await host.invoke('list_devices');
    await host.invoke('select_devices', { input });
    if (step !== 'select_exclusive') assert.ok((await select()).ok);
    client.request = async () => {
      if (step === 'fault') return { state: 'fault' };
      throw Object.assign(new Error('timeout'), { code: 'timeout' });
    };
    const reply = step === 'select_exclusive' ? await select() : await host.invoke('start');
    assert.equal(reply.error.code, step === 'fault' ? 'device_error' : 'timeout');
    assert.equal(client.closed, 1);
    assert.equal((await send()).error.code, 'not_running');
    assert.equal((await host.invoke('start')).error.code, 'not_running');
  }
});

test('closing the panel during an exclusive start invalidates the in-flight response', async () => {
  const { host, client, prepare, send } = await exclusiveFixture();
  await prepare();
  let finishStart;
  client.request = () => new Promise(resolve => { finishStart = resolve; });
  const started = host.invoke('start');
  await new Promise(resolve => setImmediate(resolve));
  const closing = host.close();
  finishStart({ state: 'running' });
  assert.equal((await started).error.code, 'cancelled');
  await closing;
  assert.equal(client.closed, 1);
  assert.equal((await send()).error.code, 'not_running');
});

const skipNative = process.platform !== 'win32' || !fs.existsSync(path.join(__dirname, '../native/audio-engine/bin/elitesand-vocal-engine.exe'));

async function simulatedVoice(t, speed = 1, source = 'voice') {
  const { VocalEngineClient } = require('../native/audio-engine/client/vocal-engine-client');
  const host = createVocalHost({
    shellRoot: path.join(__dirname, '..'), channel: 'qa' + process.pid,
    createClient: options => new VocalEngineClient({ ...options,
      args: ['--backend', 'sim', '--sim-source', source, '--sim-speed', String(speed), ...options.args] }),
  });
  t.after(() => host.close());
  async function call(cmd, args) {
    const response = await host.invoke(cmd, args);
    assert.ok(response.ok, cmd + ': ' + JSON.stringify(response.error));
    return response.result;
  }
  await call('open');
  const { inputs, outputs } = await call('list_devices');
  assert.equal(inputs[0].id, 'sim:capture');
  assert.equal(outputs[0].id, 'sim:playback');
  await call('select_devices', { input: inputs[0].id });
  return { call, host, outputs };
}

test('native voice preview loops and changes tone after releasing the simulated microphone', {skip:skipNative}, async t => {
  const {call,host,outputs} = await simulatedVoice(t, 3);
  const lib = require('../public/js/vocal-library');
  async function waitFor(check) {
    const until = performance.now() + 10000;
    while (performance.now() < until) {
      const s = await call('status');
      assert.notEqual(s.previewState,'failed');
      if (check(s)) return s;
      await new Promise(resolve => setTimeout(resolve, 30));
    }
    assert.fail('Timed out waiting for ' + check);
  }
  await call('set_input_gain', {db:-6});
  await call('start');
  await call('start_preview', {retain:true});
  const idle = await waitFor(s => s.previewTake && s.previewState === 'idle');
  assert.equal(idle.previewLoop,false);
  assert.equal((await host.invoke('update_preview',{loop:true})).error.code,'invalid_state');
  await call('stop_preview_input');
  await waitFor(s => s.state === 'stopped');
  await call('replay_preview', {output:outputs[0].id,loop:true});
  await call('update_preview', {preset:lib.chain(lib.create('radio')),gain:-3});
  await call('update_preview', {preset:lib.chain(lib.create('rock')),gain:-2});
  await waitFor(s => !s.previewUpdating && s.previewSeconds <= 2);
  // The countdown must wrap on the same standalone output.
  const replay = await waitFor(s => s.previewSeconds >= 4);
  assert.equal(replay.previewLoop,true);
  assert.equal(replay.previewState,'playing');
  assert.equal(replay.previewStandalone,true);
  assert.equal(replay.monitor.state,'stopped');
  assert.equal(replay.state,'stopped');
  assert.equal(replay.fx.inputGainDb,-6);
  await call('update_preview', {gain:0});
  await waitFor(s => s.previewUpdating === false);
  await call('update_preview', {loop:false});
  const ended = await waitFor(s => s.previewState === 'idle');
  assert.equal(ended.previewLoop,false);
  assert.equal(ended.previewStandalone,false);
  assert.equal(ended.previewTake,true);
  await call('clear_preview');
  assert.equal((await call('status')).previewTake,false);
});

test('native pitch correction follows the song sent by the panel module, and stops with it', {skip:skipNative}, async t => {
  // 225 Hz is 39 cents above A3, the only note of this melody.
  const {call,host} = await simulatedVoice(t, 1, 'tone:225');
  const {create} = require('../public/js/vocal-tune');
  const seconds = () => performance.now() / 1000, begin = seconds();
  const player = {valid:true,playing:true,track:{id:'song'},playbackRate:1,pitchShift:0,
    get audioContext() { return {currentTime:seconds()}; },
    get effectiveContextTime() { return seconds(); },
    get sourceTime() { return player.playing ? 30 + seconds() - begin : 30; }};
  const contour = Array.from({length:6000},(_,i)=>[i*.02,57]);
  const tune = create({invoke:host.invoke,snapshot:()=>player,subscribe:()=>()=>{},
    loadKey:async()=>({status:'ready',result:{tonicPc:0,mode:'major',confidence:'high',modulation:false}}),
    load:async()=>({status:'ready',guide:{contourSeconds:.02,tuning:0,contour}}),storage:{getItem:()=>'heavy',setItem(){}}});
  t.after(() => tune.setLive(false));
  async function until(check) {
    const end = performance.now() + 6000;
    let last;
    while (performance.now() < end) {
      last = (await call('status')).tune;
      tune.observe(last);
      if (check(last)) return last;
      await new Promise(done => setTimeout(done,60));
    }
    assert.fail(JSON.stringify(last) + ' never met ' + check);
  }
  await tune.arm();
  await call('start');
  tune.setLive(true);
  const on = await until(s => s.following && Math.abs(s.cents + 39) < 4);
  assert.deepEqual([on.mode,on.melody,Math.round(on.latencyMs)],['heavy',1,35]);
  if ('harmony' in on) { // Existing 1.4.1 binaries still support the original correction.
    assert.equal(on.harmony,'off');
    assert.equal(on.focus,false);
    tune.setFocus(true);
    tune.setHarmony('upper');
    await until(s => s.following && s.harmony==='upper' && s.focus && tune.state().majorPc===0);
    tune.setHarmony('lower');
    await until(s => s.following && s.harmony==='lower' && Math.round(s.latencyMs)===35);
  }
  // Four semitones up: the same voice is now too far from the melody to touch.
  player.pitchShift = 4;
  await until(s => !s.following && Math.abs(s.cents) < 1);
  player.pitchShift = 0;
  await until(s => s.following);
  player.playing = false;
  await until(s => !s.following && Math.abs(s.cents) < 1);
  tune.setMode('off');
  const off = await until(s => s.mode === 'off' && s.latencyMs === 0);
  if ('harmony' in on) assert.deepEqual([off.harmony,off.focus],['off',false]);
});

test('native voice/monitor smoke uses only the simulated backend', {skip:skipNative}, async t => {
  const {call,host,outputs} = await simulatedVoice(t);
  const lib = require('../public/js/vocal-library');
  const studio = lib.chain(lib.studio(lib.create('singing')));
  for (const e of studio.chain) e.enabled = true;
  studio.chain.at(-1).preLookaheadMs = 2;
  await call('apply_preset', { preset: studio });
  const { effects } = await call('get_fx');
  assert.deepEqual(effects.map(e=>e.type),studio.chain.map(e=>e.type));
  assert.equal(effects.find(e=>e.type==='eq').params.bands.length,8);
  assert.equal(effects.at(-1).role,'final_safety_limiter');
  assert.equal(effects.at(-1).params.preLookaheadMs,2);
  studio.chain.find(e=>e.type==='deesser').listen = true;
  assert.equal((await host.invoke('apply_preset',{preset:studio})).ok,false);
  assert.deepEqual((await call('get_fx')).effects,effects);
  await call('apply_preset', { preset: 'singing' });
  await call('set_input_gain', { db: -2 });
  await call('start');
  await call('bridge_arm');
  await call('select_monitor', { output: outputs[0].id });
  await call('set_monitor_mix', { dry: 0.3, processed: 0.5, wet: 0 });
  assert.equal((await host.invoke('start_preview')).ok, false);
  await call('start_preview', { output:outputs[0].id });
  const take = await call('status');
  assert.equal(take.previewStandalone,true);
  assert.equal(take.previewState,'recording');
  assert.equal((await host.invoke('update_preview',{loop:true})).error.code,'invalid_state');
  assert.equal(take.monitor.state,'stopped');
  assert.equal((await host.invoke('stop_preview_input')).ok,false);
  assert.equal((await call('status')).state,'running');
  assert.equal((await call('bridge_status')).obsBridge.armed,true);
  await call('stop_preview');
  assert.equal((await call('status')).previewStandalone,false);
  assert.equal((await call('start_monitor')).state, 'running');
  await call('start_preview');
  assert.equal((await call('status')).previewState, 'recording');
  await call('stop_preview');
  const afterPreview = await call('status');
  assert.equal(afterPreview.previewState, 'idle');
  assert.equal(afterPreview.monitor.state, 'running');
  assert.equal(afterPreview.monitor.mix.dry, 0.3);
  assert.equal(afterPreview.monitor.mix.processed, 0.5);
  await call('set_bypass', { target: 'chain', bypass: true });
  const status = await call('status');
  assert.equal(status.fx.chainBypass, true);
  assert.equal(status.fx.inputGainDb, -2);
  assert.equal(status.monitor.mix.processed, 0.5);
  assert.equal((await call('bridge_status')).obsBridge.armed, true);
  await call('stop_monitor');
  await call('bridge_disarm');
  await call('shutdown');
});

test('pitch correction validates its input, and its clock never waits behind a slow command', async () => {
  const { host, instances } = fixture();
  assert.equal((await host.invoke('tune_clock',{melody:0,position:0,rate:1,key:0,playing:false})).error.code,'not_running');
  await host.invoke('open');
  const [client] = instances;
  const clock = {melody:1,position:12.5,rate:1,key:-2,playing:true};
  const melody = {melody:1,runs:[0,40,6000],first:true,last:true};
  for (const [cmd,args] of [
    ['set_tune',{mode:'heavy',harmony:'third'}],['set_tune',{mode:'light',harmony:1}],['set_tune',{mode:'light',focus:1}],
    ['set_tune',{mode:'off',focus:null}],['set_tune',{mode:'light',majorPc:1}],
    ...[-2,12,3.5,Infinity,NaN,'7',null,undefined].map(majorPc=>['tune_clock',{...clock,majorPc}]),
    ['set_tune',{}],['set_tune',{mode:'max'}],['set_tune',{mode:'light',cmd:'start'}],
    ['tune_melody',{...melody,melody:0}],['tune_melody',{...melody,runs:[0,40]}],['tune_melody',{...melody,runs:[0,40,NaN]}],
    ['tune_melody',{...melody,runs:Array(2703).fill(1)}],['tune_melody',{...melody,runs:new Array(3)}],['tune_melody',{melody:1,runs:[]}],
    ['tune_clock',{...clock,position:Infinity}],['tune_clock',{...clock,rate:0}],['tune_clock',{...clock,key:25}],
    ['tune_clock',{...clock,melody:1.5}],['tune_clock',{...clock,playing:1}],['tune_clock',{melody:0}],
  ]) assert.equal((await host.invoke(cmd,args)).error.code,'bad_request',cmd+' '+JSON.stringify(args));
  assert.deepEqual(client.calls,[]);
  for (const harmony of ['off','upper','lower']) {
    const args = {mode:'heavy',harmony,focus:harmony !== 'off'};
    assert.ok((await host.invoke('set_tune',args)).ok);
    assert.deepEqual(client.calls.at(-1),['set_tune',args]);
  }
  for (const majorPc of [-1,0,11]) {
    assert.ok((await host.invoke('tune_clock',{...clock,majorPc})).ok);
    assert.deepEqual(client.calls.at(-1),['tune_clock',{...clock,majorPc}]);
  }
  assert.ok((await host.invoke('set_tune',{mode:'heavy'})).ok);
  assert.ok((await host.invoke('tune_melody',melody)).ok);

  let release;
  const request = client.request;
  client.request = function(cmd,args) {
    return cmd === 'set_input_gain' ? new Promise(done => { release = done; }) : request.call(this,cmd,args);
  };
  const slow = host.invoke('set_input_gain',{db:0});
  assert.ok((await host.invoke('tune_clock',clock)).ok);
  assert.deepEqual(client.calls.at(-1),['tune_clock',clock]);
  release({});
  assert.ok((await slow).ok);

  // A stalled engine cannot collect an unlimited number of positions.
  client.request = () => new Promise(() => {});
  for (let i=0;i<4;i++) void host.invoke('tune_clock',clock);
  assert.equal((await host.invoke('tune_clock',clock)).error.code,'busy');
});

test('vocal dialogs are parsed before the production panel bundle can run', () => {
  const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
  const start = html.indexOf('<dialog id="vocal-desk"');
  const edit = html.indexOf('<dialog id="vx-edit"');
  const scripts = html.indexOf('<script', html.indexOf('<body'));
  assert.ok(start > 0 && edit > start && html.indexOf('</dialog>', edit) < scripts);
  assert.ok(html.indexOf('/js/vocal-desk.js') > scripts);
});
