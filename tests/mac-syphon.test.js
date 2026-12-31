'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {EventEmitter} = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {createMacStage} = require('../live-stage/integrations/host/syphon.cjs');
const {publisher, PROGRAM} = require('../electron/syphon');
const {createOutputs, normalize} = require('../electron/syphon-outputs');
const {createLiveStage} = require('../electron/live-stage');

test('Mac stage can load shared settings without resolving a Windows tool', async()=>{
  const source=fs.readFileSync(require.resolve('../live-stage/integrations/spout/quality.cjs'),'utf8');
  for(const platform of ['darwin','win32']) {
    const tools=[], mod={exports:{}};
    require('node:vm').runInNewContext(source,{module:mod, process:{platform},require(id){
      if(id==='./paths.cjs')return {stateDir:os.tmpdir(),nativeFile:name=>tools.push(name)};
      if(id==='../../performer.js')return {createAlignmentMask:()=>null};
      return require(id);
    }});
    assert.deepEqual(tools,platform==='darwin'?[]:['window-preview.exe']);
    if(platform==='darwin')await assert.rejects(mod.exports.apply(),/Windows/);
  }
});

test('Mac sidecar is opt-in and sends no Windows recovery command', async()=>{
  const child = Object.assign(new EventEmitter(), {connected:true,send:()=>{}});
  let started = 0;
  const stage = createLiveStage({app:{isPackaged:true},platform:'darwin',notify:()=>{},
    start(exe,argv) { assert.deepEqual(argv,['--elitesand-live-stage']); started++; return child; }});
  assert.equal(stage.state().supported,true);
  assert.equal(started,0);
  stage.open(); child.emit('message',{type:'ready'});
  assert.equal(started,1);
  const closed=stage.close();
  child.emit('exit',0);
  await closed;
  assert.equal(stage.state().active,false);
});

test('Syphon uses local IOSurface handles and defers only submitted frames',()=>{
  const surface=Buffer.alloc(8);
  const api={slots:[],supported:()=>true,start(s,name){this.slots[s]=name;},
    publish(s,handle,w,h){assert.equal(handle,surface);assert.equal(w,1920);assert.equal(h,1080);return this.busy?0:7;},
    stop(s){this.slots[s]=null;},findSender:()=>null};
  const stage = createMacStage(api);
  assert.equal(stage.findSender().found,false);
  stage.startPGM();assert.equal(api.slots[3],PROGRAM);
  assert.equal(stage.sendPGM(surface),7);
  const lyrics=publisher(api,0);
  lyrics.create({senderName:'Lyrics'});
  const info={handle:{ioSurface:surface},codedSize:{width:1920,height:1080}};
  assert.equal(lyrics.send(info).deferredRelease,true);
  api.busy=true;
  assert.equal(lyrics.send(info).deferredRelease,false);
  lyrics.stop();assert.equal(api.slots[3],PROGRAM);
  stage.closePGM();assert.equal(api.slots[3],null);
  assert.throws(()=>createMacStage({supported:()=>false}).startPGM(), /Metal/);
});

test('Lyric layers and setlist start once, persist and stop together without changing resolution',async t=>{
  const userData=fs.mkdtempSync(path.join(os.tmpdir(),'stage-syphon-'));
  t.after(()=>fs.rmSync(userData,{recursive:true,force:true}));
  const urls=[],stopped=[];
  const args={userData,fs,getPort:()=>3100,load:()=>({supported:()=>true}), display(opts){
    assert.equal(opts.fps,60);assert.equal(opts.width,1920);assert.equal(opts.height,1080);
    return {start(){urls.push(opts.displayPath);},stop(){stopped.push(opts.displayPath);},
      getStatus(){return {state:'running'};}};
  }};
  const controller=createOutputs(args);
  const all={fps:60,back:{enabled:true},setlist:{enabled:true,senderName:'Songs'}};
  await Promise.all([controller.start(all),controller.start(all)]);
  assert.deepEqual(urls,['/display?output=spout','/display?output=spout&layer=back','/setlist']);
  assert.equal(controller.status().setlist.output.state,'running');
  await controller.stop();assert.equal(stopped.length,3);
  const restored=createOutputs(args).status();
  assert.equal(restored.setlist.options.senderName,'Songs');
  assert.equal(restored.output.state,'idle');
  assert.throws(()=>normalize({senderName:PROGRAM}),/名稱/);
  assert.throws(()=>normalize({senderName:'songs',setlist:{enabled:true,senderName:'Songs'}}),/名稱/);
});
