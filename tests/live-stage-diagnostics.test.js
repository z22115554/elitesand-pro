'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
const AdmZip = require('adm-zip');
const root = fs.mkdtempSync(path.join(os.tmpdir(),'stage-diagnostics-'));
process.env.ELITESAND_LOGS_DIR = path.join(root,'logs');
process.env.ELITESAND_DATA_DIR = path.join(root,'data');
process.env.ELITESAND_DOWNLOADS_DIR = path.join(root,'downloads');
test.after(() => fs.rmSync(root,{recursive:true,force:true}));
const journal = require('../server/utils/live-stage-log');
const { createDiagnosticBundle, tailFile } = require('../server/services/diagnostic-bundle');
const { buildReport } = require('../server/services/feedback-report');
const { createLiveStage } = require('../electron/live-stage');
const file = 'live-stage.jsonl';
const track = {type:'track',version:'1',source:{
  meta:{title:'secret-title'},lyrics:[{text:'secret-text'}],beatmap:{duration:280,energy:[1],beats:[2,3]},
}};
const clock = {type:'clock',time:199,playing:false,sentAt:42,version:'1',rate:1};
test('Paused 03:19, a scene change and recovery use the same song clock without recording the source', () => {
  let time=10000;
  const rows=[];
  const log=journal.session({write:s=>rows.push(JSON.parse(s)),lost:()=>0},()=>time);
  log.playback(track);
  log.playback(clock);
  for(let i=0;i<300;i++) { time+=33; log.playback(clock); }
  log.record('scene-start',{scene:'glacier',auth:'secret-token'});
  log.record('transfer-error',{reason:'timeout'});
  log.record('scene-black',{reason:'empty-frame'});
  log.record('surface-replaced');
  log.record('scene-recovered');
  assert.deepEqual(rows.map(r=>r.event),['track','pause','scene-start','transfer-error','scene-black','surface-replaced','scene-recovered']);
  assert.ok(rows.slice(2).every(r=>r.songMs===199000 && r.playing===false && r.scene==='glacier' && r.song===1));
  assert.doesNotMatch(JSON.stringify(rows),/secret/);
  log.playback({...clock,time:50,playing:true});
  time+=5000;log.check();log.check();
  log.playback({...clock,time:55,playing:true});
  log.playback({type:'ended'});
  assert.deepEqual(rows.slice(-5).map(r=>r.event),['seek','play','clock-lost','clock-recovered','ended']);
});
test('Stage journal is bounded, handles partial writes and only allows structured evidence into opt-in reports',async()=>{
  const dir=path.join(root,'export'),sink=journal.writer(dir,850),log=journal.session(sink);
  for(let i=0;i<42;i++)log.record('io-stats',{reads:i,pulses:i,framesSent:i,password:'secret'});
  log.playback(track);log.playback(clock);
  log.record('scene-error',{scene:'glacier',reason:'build-failed',token:'secret'});
  await sink.flush();
  assert.deepEqual(fs.readdirSync(dir).sort(),[file,file+'.1',file+'.2']);
  const filename=path.join(dir,file);
  const original=fs.readFileSync(filename,'utf8');
  assert.doesNotMatch(original,/secret/);
  fs.appendFileSync(filename,'{bad\n'+JSON.stringify({at:new Date().toISOString(),session:1,seq:1,
    event:'role',scene:'secret',reason:'secret',url:'secret',password:'secret',enabled:false})+'\n{"partial":');
  const zip=new AdmZip(createDiagnosticBundle({logDir:dir}).buffer);
  const body=zip.readAsText('logs/live-stage.jsonl.txt');
  assert.match(body,/scene-error/);assert.match(body,/199000/);assert.doesNotMatch(body,/secret|partial/);
  const request={schemaVersion:1,type:'import-playback',title:'切換舞台後畫面黑掉',description:'歌曲暫停後切換舞台，只有字幕看得到。',
    steps:['播放歌曲','暫停後切換舞台'],actual:'沒有舞台和角色',expected:'應該看見舞台和角色',locale:'zh-TW',contact:''};
  const report=enabled=>buildReport({...request,includeDiagnostics:enabled},{logDir:dir}).report.issueBody;
  assert.match(report(true),/scene-error/);assert.doesNotMatch(report(true),/secret/);
  assert.doesNotMatch(report(false),/scene-error|199000/);
  assert.deepEqual(journal.supportLines(dir,tailFile,{lstatSync:()=>({isFile:()=>true,isSymbolicLink:()=>true})}),[]);
  assert.equal(journal.clean('arbitrary',{x:1}),null);
  const lines=journal.excerpt(['{"event":"transfer-error"}',...Array(500).fill('{"event":"io-stats"}')],250);
  assert.match(lines[0],/transfer-error/);assert.ok(lines.join('\n').length<=250);
});
test('Parent keeps the final GPU error and unexpected exit even when no renderer is left', async()=>{
  const dir=path.join(root,'parent');
  const child=Object.assign(new EventEmitter(),{connected:true,pid:77,send(msg,cb){cb()}});
  const desk=createLiveStage({app:{isPackaged:true},platform:'win32',logsDir:dir,start:()=>child,notify(){}});
  desk.open();
  child.emit('message',{type:'ready'});
  desk.forward(track);desk.forward(clock);
  child.emit('message',{type:'stage-log',event:'transfer-error',data:{reason:'timeout',raw:'secret'}});
  child.emit('exit',1);
  let text='';
  for(let i=0;i<150&&!text.includes('"exit"');i++){
    await new Promise(r=>setTimeout(r,10));
    text=journal.supportLines(dir,tailFile).join('\n');
  }
  assert.match(text,/"exit"/);assert.match(text,/transfer-error/);assert.match(text,/199000/);
  assert.doesNotMatch(text,/secret/);
});
test('Preload captures replaced canvases, page errors and scene milestones without raw error text',()=>{
  const records=[],ipcRenderer=new EventEmitter();
  ipcRenderer.send=(...args)=>records.push(args);
  const window=new EventEmitter(),document=new EventEmitter();
  window.addEventListener=window.on;document.addEventListener=document.on;
  const electron={contextBridge:{exposeInMainWorld(k,v){window[k]=v}},ipcRenderer,sharedTexture:{setSharedTextureReceiver(){}}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../live-stage/integrations/host/gpu-preload.cjs'),'utf8'),
    {require:()=>electron,window,document,location:{origin:'http://127.0.0.1:17420',pathname:'/index.html'}});
  window.StageDiagnostics.report('scene-start',{scene:'glacier',password:'secret'});
  window.StageDiagnostics.report('arbitrary',{});
  document.emit('webglcontextlost',{target:{id:'stage'}});
  window.emit('stage-surface-replaced');
  document.emit('webglcontextrestored',{target:{id:'stage'}});
  window.emit('error',{target:window,message:'secret',lineno:199});
  window.emit('unhandledrejection',{reason:'secret'});
  assert.deepEqual(records.map(r=>r[1]),['scene-start','surface-lost','surface-replaced','surface-restored','renderer-error','renderer-error']);
  assert.doesNotMatch(JSON.stringify(records),/secret/);
});

test('the switcher cannot start the next song while it still shows the previous one', async () => {
  const win = new EventTarget(), reads = [], packets = [], starts = [], jobs = new Map();
  let current, playing = false, libraryOpens = 0, receive, timer = 0, request = 0;
  const shared = win.AppShared = { state: { currentOffsetMs: 0 }, isPlaying: () => playing,
    getPlaybackPositionMs: () => 0, getPlaybackRate: () => 1, getLoadedDurationMs: () => 120000,
    seekToSeconds: () => true, requestPlayback: value => { starts.push([current.id, value]); playing = value; } };
  const song = (id, entryId) => ({ id, entryId, title: entryId, duration: 120, parsedLyrics: [{ time: 0, text: 'Test' }] });
  const choose = (id, entryId) => { current = song(id, entryId); win.dispatchEvent(new Event('track:loaded')); };
  const advance = () => { for (const [id, fn] of jobs) { jobs.delete(id); fn(); } };
  const settle = () => new Promise(resolve => setImmediate(resolve));
  const ready = async ok => {
    reads.shift()({ ok, json: async () => ({ ok, bpm: 120, beats: [], energy: [1], energyRate: 1 }) });
    await settle();
  };
  win.VKState = { getCurrentTrack: () => current };
  win.ElitesandShell = { liveStageSupported: true, liveStage: async () => ({ phase: 'waiting' }),
    onLiveStageStatus: f => { receive = f; return () => {}; }, sendStageClock: p => packets.push(p) };
  const doc = { readyState: 'loading', querySelector: () => ({ click: () => libraryOpens++ }) };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/js/app-live-stage.js'), 'utf8'), {
    window: win, document: doc, AppShared: shared, AbortController,
    PinAuth: { fetchWithPin: () => new Promise(resolve => reads.push(resolve)) },
    setTimeout: fn => { const id = ++timer; jobs.set(id, fn); return id; }, clearTimeout: id => jobs.delete(id),
    setInterval: () => 1, clearInterval() {}, console,
  });
  const act = (action, extra) => {
    receive({ type: 'transport', request: ++request, action, ...extra });
    const reply = packets.at(-1); assert.equal(reply.type, 'transport-result');
    return reply;
  };
  const lastVersion = () => packets.filter(p => p.type === 'track').at(-1).version;
  const blocked = () => { const r = act('play'); assert.equal(r.ok, false); assert.match(r.error, /同步.*歌曲/); };
  current = song('id', 'entry-A'); receive({ phase: 'waiting' }); await ready(true);
  const a = lastVersion(); assert.equal(act('play').ok, true);
  current = song('id', 'entry-B'); // A and B may even be two queue entries of the same song.
  blocked(); assert.equal(act('pause').ok, true);
  choose('id', 'entry-B'); blocked(); advance(); blocked();
  assert.equal(act('seek', { seconds: 7, version: a }).ok, false);
  assert.deepEqual(starts, [['id', true], ['id', false]]);
  await ready(false); // Failed/idle removes the displayed title; no older visible track remains.
  assert.equal(act('select').ok, true);
  receive({ phase: 'waiting' }); assert.equal(act('play').ok, true); assert.equal(act('pause').ok, true);
  await ready(true); const b = lastVersion(); assert.notEqual(a, b);
  assert.equal(act('seek', { seconds: 7, version: b }).ok, true);
  choose('id', 'entry-B'); assert.equal(act('play').ok, true); advance(); assert.equal(act('pause').ok, true);
  assert.equal(act('play').ok, true); await ready(true);
  assert.equal(act('play').ok, true); assert.equal(act('pause').ok, true);
  // Reconnect needs a fresh beatmap, but never disables emergency pause or manual selection.
  receive({ phase: 'idle' }); receive({ phase: 'waiting' });
  assert.equal(act('play').ok, true); assert.equal(act('pause').ok, true); await ready(true);
  assert.equal(act('play').ok, true); assert.equal(act('pause').ok, true);
  current = null; win.dispatchEvent(new Event('track:unloaded')); advance();
  assert.equal(act('play').action, 'select'); assert.equal(act('select').ok, true); assert.equal(libraryOpens, 3);
});

test('Long seek needs a trusted drag of the slider and can be used only once',async()=>{
  const calls=[],ipcRenderer=new EventEmitter();
  ipcRenderer.invoke=async(...args)=>{calls.push(args);return {ok:true}};
  const window=new EventEmitter(),document=new EventEmitter();
  window.addEventListener=window.on; document.addEventListener=document.on;
  const electron={contextBridge:{exposeInMainWorld(k,v){window[k]=v}},ipcRenderer,sharedTexture:{setSharedTextureReceiver(){}}};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../live-stage/integrations/host/gpu-preload.cjs'),'utf8'),
    {require:()=>electron,window,document,performance,navigator:{userActivation:{isActive:false}},
      location:{origin:'http://127.0.0.1:17420',pathname:'/index.html'}});
  const gesture=(id,isTrusted)=>{
    window.emit('pointerdown',{isTrusted,pointerId:4,isPrimary:true,button:0,target:{id}});
    window.emit('pointerup',{isTrusted,pointerId:4});
  };
  const seek=()=>window.StageGpu.transport('seek',199,'version');
  gesture('seek',false);assert.equal((await seek()).ok,false);
  gesture('other',true);assert.equal((await seek()).ok,false);
  gesture('seek',true);
  assert.equal((await window.StageGpu.transport('play')).ok,false);
  assert.equal((await seek()).ok,true);
  assert.equal((await seek()).ok,false);
  window.emit('pointerdown',{isTrusted:true,pointerId:7,button:0,isPrimary:true,
    target:{closest:selector=>selector.includes('#tlSheet [data-track="wave"]')}});
  window.emit('pointerup',{isTrusted:true,pointerId:7});
  assert.equal((await seek()).ok,true);
  assert.deepEqual(calls,Array(2).fill(['stage-transport','seek',199,'version']));
});
test('A paused or playing seek uses the host clock; stale, invalid and post-song requests are rejected',async()=>{
  let panel,time=0,playing=false;
  const calls=[],packets=[],trackInfo={id:'song',duration:280,parsedLyrics:[{text:'line',time:3000}]};
  const child=Object.assign(new EventEmitter(),{connected:true,pid:1,send(data,cb){packets.push(data);cb()}});
  const desk=createLiveStage({app:{isPackaged:true},platform:'win32',start:()=>child,notify:p=>panel(p)});
  const panelWindow=new EventTarget(),noop=()=>{};
  const AppShared=panelWindow.AppShared={state:{currentOffsetMs:0},getPlaybackPositionMs:()=>time*1000,getPlaybackRate:()=>1,
    isPlaying:()=>playing,getLoadedDurationMs:()=>280000,seekToSeconds:n=>{calls.push(n);time=n;return true}};
  panelWindow.ElitesandShell={liveStageSupported:true,liveStage:noop,onLiveStageStatus:f=>{panel=f;return noop},sendStageClock:p=>desk.forward(p)};
  panelWindow.VKState={getCurrentTrack:()=>trackInfo};
  const PinAuth={fetchWithPin:async()=>({ok:true,json:async()=>({ok:true,bpm:120,beats:[1,2],energy:[1],energyRate:1})})};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../public/js/app-live-stage.js'),'utf8'),
    {window:panelWindow,document:{readyState:'loading'},AppShared,PinAuth,AbortController,
      setInterval:noop,clearInterval:noop,setTimeout:noop,clearTimeout:noop,console});
  desk.open();child.emit('message',{type:'ready'});
  await new Promise(r=>setImmediate(r));
  const {version}=packets.find(p=>p.type==='track');
  let request=0;
  function jump(seconds,v=version){
    child.emit('message',{type:'transport',request:++request,action:'seek',seconds,version:v});
    return packets.at(-1).ok;
  }
  for(const bad of [NaN,Infinity,-1,281,'198'])assert.equal(jump(bad),false);
  assert.equal(jump(12,'old-version'),false);
  assert.equal(jump(199),true);
  assert.equal(packets.at(-2).playing,false);assert.equal(packets.at(-2).time,199);
  playing=true;
  assert.equal(jump(280),true);
  assert.equal(packets.at(-2).playing,true);assert.equal(packets.at(-2).time,279.75);
  // The audience's copy of the music can be held back. The stage follows that copy.
  let held=180;AppShared.getStreamDelayMs=()=>held;AppShared.getPlaybackRate=()=>1.5;
  assert.equal(jump(100),true);assert.equal(packets.at(-2).time,99.73);
  assert.equal(jump(0),true);assert.equal(packets.at(-2).time,0);
  held=0;assert.equal(jump(100),true);assert.equal(packets.at(-2).time,100);
  desk.forward({type:'ended',version});assert.equal(jump(40),false);
  assert.deepEqual(calls,[199,279.75,100,0,100]);
  const closed=desk.close();child.emit('exit',0);await closed;
});
