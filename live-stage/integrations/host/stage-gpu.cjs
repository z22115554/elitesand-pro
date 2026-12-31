'use strict';
// The GPU sidecar uses the same Electron runtime. It owns no audio or control server.
const {app,BrowserWindow,MessageChannelMain,sharedTexture,ipcMain,session,safeStorage}=require('electron');
const path=require('node:path');
const local=require('./assets.cjs'),site=local.site;
require('./role-stability.cjs').configureProfile(app);
app.commandLine.appendSwitch('force-device-scale-factor','1');
app.commandLine.appendSwitch('autoplay-policy','no-user-gesture-required');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-features','CalculateNativeWinOcclusion');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');

// A shared texture opens only on the graphics adapter that made it. Chromium has
// to pick one before it starts, so look at VTS now if it is already running.
const mac=process.platform==='darwin';
let rx=null,gpuPlan={auto:true,followed:false,switch:null};
if(!mac)try{
 const {stagePlan}=require('../../../electron/gpu-preference');
 let applied={},vts=null;
 try{applied=JSON.parse(process.env.ELITESAND_APPLIED_GPU||'{}')||{}}catch{}
 try{rx=require(require('../spout/paths.cjs').nativeFile('stage_gpu.node'));vts=rx.findSender?.()}catch{rx=null}
 gpuPlan=stagePlan({applied,sender:vts});
 if(gpuPlan.switch)app.commandLine.appendSwitch(...gpuPlan.switch);
}catch{/* The system default still works on a single adapter. */}

// Forward bounded events over the existing private parent channel. No raw
// Chromium console, stack, URL, video frame or control parameters are logged.
const repeats=new Map();
function emit(event,data){
 if(!process.connected)return;
 try{process.send({type:'stage-log',event,data},()=>{})}catch{}
}
function report(event,data={}){
 if(/^(input|import|transfer|receiver|renderer|bridge|pgm|gpu)-error$/.test(event)){
   const key=[event,data.target,data.reason].join(':');
   const item=repeats.get(key);
   if(item){
     if(++item.total>8){item.count++;return}
   }else repeats.set(key,{event,data,count:0,total:1});
 }
 emit(event,data);
}
function flushErrors(){
 for(const {event,data,count} of repeats.values())if(count)emit(event,{...data,count});
 repeats.clear();
}
const allowed=new Set(['scene-start','scene-ready','scene-error','scene-black','scene-recovered','surface-lost',
 'surface-restored','surface-replaced','performer','render-stats','bridge-ready','bridge-error','receiver-error','pgm-error','renderer-error','monitor-error']);
ipcMain.on('stage-diagnostic',(e,event,data)=>{
 if(!allowed.has(event)||!data||quitting)return;
 const win=e.sender===desk?.webContents?desk:e.sender===screenWin?.webContents?screenWin:null;
 if(!win||win.isDestroyed()||!e.senderFrame||e.senderFrame!==win.webContents.mainFrame||
    !e.senderFrame.url.startsWith(site+(win===desk?'/index.html?':'/obs.html?')))return;
 if(event==='monitor-error'){
   if(win!==desk||!['pvw','multiview'].includes(data.target)||!['unavailable','render-failed'].includes(data.reason))return;
   return report(event,{target:data.target,reason:data.reason})
 }
 report(event,{...data,target:win===desk?'desk':'output'});
});
function observe(win,target){
 const wc=win.webContents;
 wc.on('render-process-gone',(_,info)=>report('renderer-gone',{target,reason:info.reason,code:info.exitCode}));
 wc.on('unresponsive',()=>report('renderer-hang',{target}));
 wc.on('responsive',()=>report('renderer-ready',{target}));
 wc.on('did-fail-load',(_,code)=>report('load-error',{target,code}));
 wc.on('preload-error',()=>report('load-error',{target,reason:'script'}));
 wc.on('console-message',details=>{
   const text=details?.message;
   if(typeof text!=='string'||!/webgl|shader|GL_INVALID|THREE\.WebGL/i.test(text))return;
   report('renderer-error',{target,reason:/shader/i.test(text)?'shader':'webgl',line:details.lineNumber});
 });
}
app.on('child-process-gone',(_,info)=>{
 // Chromium may come back on another adapter.
 if(info.type==='GPU'){matched=mac;matchTries=0;matchAt=0}
 if(info.type==='GPU')report('gpu-error',{target:'gpu',reason:info.reason,code:info.exitCode});
});
let gate,quality,initialOwner,listening=false;
let source,clock,ending,waiting,preview={type:'preview',visible:false},lyrics={type:'lyrics',hidden:false};
function reserve(){
 return new Promise((resolve,reject)=>{
   // Mutual exclusion with older standalone desks. No commands or data served.
   gate=require('node:net').createServer(s=>s.destroy());
   gate.once('error',reject);gate.listen(17439,'127.0.0.1',resolve);
 });
}
function send(packet){
 if(!listening||!packet||!desk||desk.isDestroyed())return;
 if(!deskVersion&&(packet.type==='track'||packet.type==='wait'&&packet.idle)){
   deskVersion=packet.type==='track'?packet.version:'standby';
   if(pendingManualBlack){
     pendingManualBlack=false;
     desk.webContents.send('stage-playback',{type:'manual-black-handoff'});
   }
 }
 desk.webContents.send('stage-playback',packet);
}
// Private to this running sidecar. Nothing is saved to the profile, URL, show or OBS.
let deskVersion=null,pendingManualBlack=false;
ipcMain.on('stage-listening',event=>{
 if(!desk||desk.isDestroyed()||event.sender!==desk.webContents||event.senderFrame!==desk.webContents.mainFrame||
   !event.senderFrame.url.startsWith(site+'/index.html?'))return;
 listening=true;
 // The page reloads for every song. Restore a hidden state before the source.
 send(lyrics);send(preview);send(source);send(clock);send(ending);send(waiting);
});
ipcMain.on('stage-preview',(event,data)=>{
 if(!listening||quitting||!process.connected||!desk||desk.isDestroyed()||event.sender!==desk.webContents||
    event.senderFrame!==desk.webContents.mainFrame||!event.senderFrame?.url.startsWith(site+'/index.html?'))return;
 try{process.send({type:'preview',preview:data},()=>{})}catch{}
});
let requestId=0,inFlight;
ipcMain.handle('stage-transport',(event,action,seconds,version)=>{
 const fail=error=>({ok:false,action,error});
 if(!['play','pause','select','seek'].includes(action)||!listening||quitting||!process.connected||!desk||desk.isDestroyed()||
   event.sender!==desk.webContents||event.senderFrame!==desk.webContents.mainFrame||
   !event.senderFrame?.url.startsWith(site+'/index.html?')){report('input-error',{target:'host',reason:'unavailable'});return fail('主控台尚未就緒。')}
 if(action==='seek'&&(!source||waiting||ending||version!==source.version||!Number.isFinite(seconds)||seconds<0||seconds>source.source.beatmap.duration)){
   report('input-error',{target:'host',reason:'invalid'});return fail('主控台尚未就緒。')
 }
 if(inFlight){report('input-error',{target:'host',reason:'busy'});return fail('請稍候，主控台正在處理上一個動作。')}
 const request=++requestId;
 const started=performance.now();
 report('transport',{request,action,seekMs:action==='seek'?seconds*1000:undefined});
 return new Promise(resolve=>{
   const timer=setTimeout(()=>finish(fail('主控台沒有回應，請確認是否仍在執行。')),4000);
   function finish(result){
     if(inFlight?.request!==request)return;
     clearTimeout(timer);inFlight=null;
     report('transport-result',{request,action,ok:result.ok,latencyMs:performance.now()-started});
     resolve(result);
   }
   inFlight={request,finish};
   const target=action==='seek'?{seconds,version}:{};
   try{process.send({type:'transport',action,request,...target},err=>{if(err)finish(fail('主控台連線中斷。'))})}
   catch{finish(fail('主控台連線中斷。'))}
 });
});
// Only replace this trusted desk's document for a new, already received host version.
ipcMain.handle('stage-track-reload-black',event=>{
 if(!listening||quitting||!process.connected||!desk||desk.isDestroyed()||event.sender!==desk.webContents||
    event.senderFrame!==desk.webContents.mainFrame||!event.senderFrame?.url.startsWith(site+'/index.html?')||
    !deskVersion||!source||source.version===deskVersion||pendingManualBlack)return false;
 pendingManualBlack=true;
 try{desk.webContents.reload();return true}
 catch{pendingManualBlack=false;return false}
});
function closeStage(){
 if(desk&&!desk.isDestroyed())desk.close();
 else app.quit();
}
process.once('disconnect',closeStage);
process.on('message',msg=>{
 if(!msg||quitting)return;
 switch(msg.type){
  case 'transport-result':
   if(inFlight?.request===msg.request)inFlight.finish({ok:msg.ok,action:msg.action,error:msg.error});
   return;
  case 'focus':
   if(desk&&!desk.isDestroyed()){if(desk.isMinimized())desk.restore();desk.show();desk.focus()}
   return;
  case 'close':return closeStage();
  case 'preview':preview=msg;break;
  case 'lyrics':lyrics=msg;break;
  case 'wait':waiting=msg;clock=null;break;
  case 'track':source=msg;waiting=clock=ending=null;break;
  case 'clock':if(msg.version!==source?.version)return;clock=msg;ending=null;break;
  case 'ended':if(msg.version!==source?.version)return;clock=null;ending=msg;break;
  default:return;
 }
 send(msg);
});
let outputRequested=false,outputGone=false,retinaAdjusted=false;
let desk,screenWin,captureWin=null,sender,enabled=false,active=false,quitting=false,timer,sendTimer;
let generation=0;
let metrics={cancelled:0,attempts:0,busy:0,reads:0,skips:0,sent:0,released:0,errors:0,osr:0,pgm:0,rxMs:0},pending=0;
const held=[];
function failure(err,event='gpu-error',reason='unknown'){
 metrics.errors++;
 report(event,{reason:/timed out|timeout/i.test(err?.message)?'timeout':reason,pending,held:held.length,errors:metrics.errors});
}
let inputW=0,inputH=0,lastRx=0,lastPgm=0,watchTimer,rxStall=false,pgmStall=false;
let sampleAt=performance.now(),maxReadMs=0,maxTransferMs=0,sinceOutput=0;
function sample(final=false){
 const now=performance.now();
 flushErrors();
 let native={};
 try{if(active)native=sender.getStatus()}catch(e){failure(e,'pgm-error')}
 report(final?'final':'io-stats',{...metrics,pending,held:held.length,maxReadMs,maxTransferMs,
   width:inputW,height:inputH,enabled,active,elapsedMs:now-sampleAt,framesSent:native.framesSent,
   framesDropped:native.framesDropped,missedSlots:native.missedSlots,pulses:native.pulses,
   latePublished:native.latePublished,adjustments:native.adjustments,nativeErrors:native.errors,
   openFails:native.openFails,formatFails:native.formatFails,lockFails:native.lockFails});
 sampleAt=now;maxReadMs=maxTransferMs=0;
}
function watch(){
 const now=performance.now();
 if(enabled&&now-lastRx>1800&&!rxStall){rxStall=true;report('input-stall',{ageMs:now-lastRx,pending})}
 if(sinceOutput&&now-(lastPgm||sinceOutput)>1800&&!pgmStall){pgmStall=true;report('pgm-stall',{ageMs:now-(lastPgm||sinceOutput)})}
 if(now-sampleAt>=4800)sample();
 diagnose(now);
}
// Which adapter Chromium really uses is known only from its own texture. The
// receiver and the sender then open on that one, whatever was asked for above.
let matched=mac,matchBy=0,matchAt=0,matchTries=0;
function match(handle){
 const now=performance.now();
 // Trying every adapter is slow, and paints arrive 60 times a second.
 if(!rx?.matchAdapter||matchTries>=3||now<matchAt)return;
 matchTries++;matchAt=now+2000;asked=null;
 try{matched=!!rx.matchAdapter(handle)}catch{}
 report('gpu-adapter',{matched,followed:gpuPlan.followed});
}
// Why no performer arrives. Asked only while nothing does: opening the VTS
// texture on each adapter in turn takes a moment, so one sender is tried once.
let inputIssue='',askAt=0,asked=null;
function diagnose(now){
 let next='';
 if(enabled&&matched&&now-lastRx>1800&&rx.findSender){
   if(now<askAt)return;
   askAt=now+2500;
   try{
     const at=rx.findSender(asked?.found?asked.share:0);
     if(!at.unchanged)asked=at;
     next=!asked.found?'none':!asked.adapter?'blocked':asked.adapter.current?'quiet':gpuPlan.auto?'gpu':'gpu-fixed';
     // Keep trying one that would not open. VTS may still be starting.
     if(next==='blocked')asked=null;
   }catch{next=''}
 }
 // Following VTS to a slower card works, but the streamer should know why.
 if(!next&&enabled&&gpuPlan.followed&&now-lastRx<1800)next='followed';
 if(next===inputIssue)return;
 inputIssue=next;report('input-source',{source:next||'ready'});
}
// Native code resolves frame changes before a texture crosses into Chromium.
let largeInput=false,midInput=false,hostControls;
function pump(){
 metrics.attempts++;
 if(!enabled || quitting || !desk||desk.isDestroyed()||!matched&&performance.now()<matchBy)return;
 // A 4096 x 8192 texture holds 128 MiB. Never queue several behind
 // a blocked renderer during first paint or an interactive preset change.
 if(pending>=(largeInput?1:5)){metrics.busy++;return}
 let item,tex;
 try{
  const t=performance.now();
  item=rx.frame();
  const readMs=performance.now()-t;
  metrics.rxMs+=readMs;maxReadMs=Math.max(maxReadMs,readMs);

  if(!item){metrics.skips++;return}
  metrics.reads++;

  const {ntHandle,width,height,seq,grid,matte}=item;
  if(rxStall){rxStall=false;report('input-resumed',{ageMs:t-lastRx})}
  lastRx=t;
  if(inputW!==width||inputH!==height){inputW=width;inputH=height;report('input-size',{width,height})}
  largeInput=height>=7168;midInput=width*height>5000000;
  if(grid)hostControls?.sampleFrame(item);
  if(height>=7680)hostControls?.watchEdges(item);
  tex=sharedTexture.importSharedTexture({
    textureInfo:{pixelFormat:mac?item.pixelFormat:'rgba',codedSize:{width,height},visibleRect:{x:0,y:0,width,height},
     timestamp:Math.round(t*1000),handle:mac?{ioSurface:item.ioSurface}:{ntHandle}},
    allReferencesReleased:()=>{rx.release(seq);metrics.released++}
  });
  const epoch=generation;
  pending++;
  sharedTexture.sendSharedTexture({frame:desk.webContents.mainFrame,importedSharedTexture:tex},
    {seq,grid,matte}).then(()=>metrics.sent++,err=>{
      if(epoch===generation&&!quitting)failure(err,'transfer-error','transfer');
      else metrics.cancelled++;
    }).finally(()=>{maxTransferMs=Math.max(maxTransferMs,performance.now()-t);if(epoch===generation)pending--;tex.release()});
 }catch(e){
   if(tex){
     pending--;failure(e,'transfer-error','transfer');
     tex.release(); // the release callback owns the native slot
   }else{
     failure(e,item?'import-error':'input-error');
     if(item)rx.release(item.seq);
   }
 }
}
// Sample at three phases for ordinary 60 Hz input. Keep the slower
// paths for expensive textures so the receiver does not compete with OBS.
const pollHz=180;
let due=0;
function tick(){
 if(quitting)return;
 const now=performance.now();
 if(enabled&&now>=due-.45){
   due=Math.max(due+1000/(largeInput?60:midInput?120:pollHz),now+1);
   pump();
 }
 timer=setTimeout(tick,enabled?Math.max(1,Math.floor(due-performance.now())):50);
}
function releaseFrames(force=false){
 if(!sender||!held.length)return;
 const done=force?Infinity:sender.getStatus().sourceCopyCompletedSequence;
 while(held.length && held[0].id<=done)held.shift().texture.release();
}
function paint(event){
 const texture=event.texture;
 if(!mac&&!matched&&!quitting&&texture)match(texture.textureInfo.handle.ntHandle);
 if(quitting||!outputRequested){texture?.release();return}
 if(!texture){report('pgm-error',{reason:'no-texture'});metrics.empty=(metrics.empty||0)+1;return;}
 metrics.osr++;
 let hold=false;
 try{
   const info=texture.textureInfo,{width,height}=info.codedSize;
   if(mac&&width===3840&&height===2160){
     if(!retinaAdjusted){
       retinaAdjusted=true;
       screenWin.webContents.setZoomFactor(0.5);
       screenWin.setContentSize(960,540);
     }
     return;
   }
   if(width!==1920||height!==1080){report('pgm-error',{reason:'size',width,height});return}
   if(!active){
     sender=rx;
     active=true;report('pgm-start',{width,height,webgl:app.getGPUFeatureStatus().webgl==='enabled'});
     sendTimer=setInterval(()=>releaseFrames(),4);
   }
   releaseFrames();
   const id=sender.sendPGM(mac?info.handle.ioSurface:info.handle.ntHandle);
   if(id){
     metrics.pgm++;
     if(metrics.pgm===1&&sender.observeOBSClock)hostControls?.enableClock(sender.observeOBSClock);
     const now=performance.now();
     if(pgmStall){pgmStall=false;report('pgm-resumed',{ageMs:now-(lastPgm||sinceOutput)})}
     lastPgm=now;
     hold=true;held.push({texture,id});
   }else if(sender.getStatus().stopped)throw Error('Spout PGM GPU copy failed');
 }catch(e){failure(e,'pgm-error','copy')}
 finally{if(!hold)texture.release()}
}
function dispose(){
 if(quitting)return;
 quitting=true;enabled=false;
 hostControls?.disconnect();
 hostControls?.role?.stop();

 clearTimeout(timer);clearInterval(sendTimer);clearInterval(watchTimer);
 if(!mac&&quality&&quality.owned()&&initialOwner!==quality.ownerTime()){
   report('restore-start',{target:'vts'});
   try{quality.restore();report('restore-ready',{target:'vts'})}catch{
     report('restore-error',{target:'vts'});
     if(process.connected)process.send({type:'restoreFailed'});
   }
 }
 if(gate?.listening)gate.close();
 sample(true);
 if(mac)rx?.closeInput();
 if(mac&&!active)rx?.closePGM();
 if(active){
   try{sender.closePGM();releaseFrames(true)}catch(e){failure(e,'pgm-error','closed')}
 }
}
app.on('before-quit',dispose);
app.on('window-all-closed',()=>app.quit());

app.whenReady().then(async()=>{
 if(!process.connected)return app.quit();
 await reserve();
 quality=require('../spout/quality.cjs');
 initialOwner=quality.ownerTime();
 // Leave previous unresolved placements for the explicit restore control.
 report('gpu-ready',{ready:!!sharedTexture});
 rx||=mac?require('./syphon.cjs').createMacStage():require(require('../spout/paths.cjs').nativeFile('stage_gpu.node'));
 const deskSession=session.defaultSession;
 local.install(deskSession,app.isPackaged);
 deskSession.setPermissionRequestHandler((wc,permission,cb)=>cb(false));
 desk=new BrowserWindow({icon:path.join(__dirname,'../../../assets/elitesand-pro.ico'),width:1580,height:980,show:true,backgroundColor:'#151513',autoHideMenuBar:true,
   webPreferences:{session:deskSession,preload:path.join(__dirname,'gpu-preload.cjs'),contextIsolation:true,sandbox:true,nodeIntegration:false,backgroundThrottling:false}});
 if(!process.connected)return desk.close();
 observe(desk,'desk');
 const controls=hostControls=require('./control-main.cjs')({ipcMain,desk,site,app,safeStorage,report,
   startOutput(){if(!outputRequested){if(mac)rx.startPGM();outputRequested=true;linkOutput()}},
   outputRequested:()=>outputRequested,outputGone:()=>outputGone,
   output:()=>active&&!quitting?sender.getStatus():null,
   inputIssue:()=>inputIssue,
   openCaptureWindow,closeCaptureWindow,
   captureOpen:()=>!!(captureWin&&!captureWin.isDestroyed())});
 ipcMain.on('stage-gpu-enable',(e,yes)=>{
   if(e.sender!==desk.webContents || e.senderFrame!==desk.webContents.mainFrame)return;
   enabled=yes===true;if(mac&&!enabled)rx.closeInput();report('receive',{enabled});due=lastRx=performance.now();rxStall=false;
   matchBy=due+3000;
 });
 desk.webContents.on('did-start-navigation',e=>{
   if(!e.isMainFrame||e.isSameDocument)return;
   // The old renderer cannot accept new textures while the document reloads.
   // In-flight promises still own their slots until Electron releases them.
   deskVersion=null;enabled=false;listening=false;generation++;pending=0;
   if(mac)rx.closeInput();
 });
 desk.webContents.on('render-process-gone',()=>app.quit());
 desk.webContents.on('will-navigate',(e,url)=>{
   const dest=new URL(url);
   if(dest.origin!==site||dest.pathname!=='/index.html'){e.preventDefault();return}
   for(const [key,value] of Object.entries({width:'1920',fps:'60',gpu:'1',host:'1'}))dest.searchParams.set(key,value);
   dest.searchParams.set('spout','0');
   if(dest.href!==url){e.preventDefault();desk.loadURL(dest.href).catch(failure)}
 });
 require('./monitor-windows.cjs').install(desk,site,path.join(__dirname,'../../../assets/elitesand-pro.ico'),report);
 {
   const outputSession=mac?session.fromPartition('syphon-program'):deskSession;
   if(mac){
     local.install(outputSession,app.isPackaged);
     outputSession.setPermissionRequestHandler((wc,permission,cb)=>cb(false));
   }
   const child=screenWin=new BrowserWindow({show:false,frame:false,transparent:true,useContentSize:true,enableLargerThanScreen:true,width:1920,height:1080,
    webPreferences:{session:outputSession,preload:path.join(__dirname,'gpu-preload.cjs'),offscreen:{useSharedTexture:true},contextIsolation:true,sandbox:true,nodeIntegration:false,backgroundThrottling:false}});
   if(!mac)child.setPosition(0,-40);
   child.setContentSize(1920,1080);child.webContents.setFrameRate(120);
   child.webContents.on('paint',paint);
   child.webContents.startPainting();
   child.webContents.setWindowOpenHandler(()=>({action:'deny'}));
   child.webContents.on('will-navigate',(e,u)=>{if(u!==site+'/obs.html?native=1')e.preventDefault()});
   // This sidecar creates a single hidden output window; reopening the desk starts a new sidecar.
   child.webContents.once('render-process-gone',()=>{outputGone=true});
   observe(child,'output');
   await child.loadURL(site+'/obs.html?native=1');
 }
 desk.on('closed',()=>{if(screenWin&&!screenWin.isDestroyed())screenWin.destroy();if(captureWin&&!captureWin.isDestroyed())captureWin.destroy();app.quit()});
 tick();
 watchTimer=setInterval(watch,500);
 const mode='basic';
 function linkOutput(){
   if(!outputRequested||outputGone||screenWin.isDestroyed()||!desk.webContents.getURL().startsWith(site+'/index.html'))return;
   const {port1,port2}=new MessageChannelMain();
   sinceOutput=performance.now();lastPgm=0;pgmStall=false;
   screenWin.webContents.postMessage('stage-port',null,[port1]);
   desk.webContents.postMessage('stage-port',null,[port2]);
 }
 function linkCapture(){
   if(!captureWin||captureWin.isDestroyed()||!desk||desk.isDestroyed()||!desk.webContents.getURL().startsWith(site+'/index.html'))return;
   const {port1,port2}=new MessageChannelMain();
   captureWin.webContents.postMessage('stage-port',null,[port1]);
   desk.webContents.postMessage('stage-capture-port',null,[port2]);
 }
 async function openCaptureWindow(){
   if(quitting||!desk||desk.isDestroyed())return;
   if(captureWin&&!captureWin.isDestroyed()){
     if(captureWin.isMinimized())captureWin.restore();
     captureWin.focus();
     return;
   }
   const win=captureWin=new BrowserWindow({
     icon:path.join(__dirname,'../../../assets/elitesand-pro.ico'),
     title:'聲嶼 Live Stage · 純舞台輸出',
     width:1280,height:720,useContentSize:true,show:true,resizable:true,
     backgroundColor:'#000000',autoHideMenuBar:true,
     webPreferences:{session:deskSession,preload:path.join(__dirname,'gpu-preload.cjs'),contextIsolation:true,sandbox:true,nodeIntegration:false,backgroundThrottling:false},
   });
   win.setAspectRatio(16/9);
   win.on('page-title-updated',e=>e.preventDefault());
   win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
   win.webContents.on('will-navigate',(e,u)=>{if(u!==site+'/obs.html?native=1')e.preventDefault()});
   win.once('closed',()=>{if(captureWin===win)captureWin=null});
   win.webContents.on('did-finish-load',()=>{if(captureWin===win)linkCapture()});
   await win.loadURL(site+'/obs.html?native=1');
 }
 function closeCaptureWindow(){
   if(captureWin&&!captureWin.isDestroyed())captureWin.close();
 }
 desk.webContents.on('did-finish-load',()=>{linkOutput();linkCapture()});

 const stats=process.env.ELITESAND_STAGE_STATS==='1'?'&stats=1':'';
 await desk.loadURL(site+'/index.html?host=1&width=1920&mode='+mode+'&spout=0&fps=60&gpu=1'+stats);
 if(process.connected)process.send({type:'ready'});
}).catch(e=>{
 failure(e);
 if(mac&&process.env.GITHUB_ACTIONS==='true'){
   // Diagnostic locations only. Do not expose the profile, URLs or errors.
   const source=String(e.stack||'').match(/[\w-]+\.(?:c?js):\d+:\d+/g);
   console.error('Mac desk startup',e.name,source?.slice(0,5));
 }
 if(process.connected)process.send({type:'failed',code:e.code==='EADDRINUSE'?'busy':'startup'});
 dispose();app.exit(1);
});
