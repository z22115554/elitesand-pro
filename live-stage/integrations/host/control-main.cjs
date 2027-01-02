'use strict';
const fs=require('node:fs'),path=require('node:path');
const {utilityProcess}=require('electron');
const {stateDir}=require('../spout/paths.cjs');
function adjust(app,choice,widen){
 return new Promise((resolve,reject)=>{
   const child=utilityProcess.fork(require.resolve('../spout/adjust.cjs'),[],{
     serviceName:'Live Stage VTS',stdio:'ignore',env:{...process.env,
       ELITESAND_STAGE_STATE:stateDir,ELITESAND_STAGE_PACKAGED:app.isPackaged?'1':'0'}
   });
   let result;
   const timer=setTimeout(()=>child.kill(),40000);
   const finish=()=>{
     clearTimeout(timer);
     if(result?.ok)resolve();else reject(Error(result?.message||'VTS 視窗調整未完成，請確認 Spout2 與視窗狀態。'));
   };
   child.once('message',msg=>{result=msg});
   child.once('error',finish);
   child.once('exit',finish);
   child.postMessage({choice,widen});
 });
}
const quality=require('../spout/quality.cjs');
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const {RoleStability,settings}=require('./role-stability.cjs');
const {ObsDesk}=require('../obs/desk.cjs');

module.exports=function initControls({ipcMain,desk,output,startOutput,outputRequested=()=>false,outputGone=()=>false,inputIssue=()=>'',openCaptureWindow,closeCaptureWindow,captureOpen=()=>false,site,app,safeStorage,report=()=>{}}){
 const obs=new ObsDesk();
 obs.report=report;
 const goneHint='舞台輸出視窗已中斷。請先保留原場景，在不影響直播時重開導播台。';
 const checkOutputWindow=()=>{if(outputGone())throw Error(goneHint)};
 obs.checkEnterOutput=()=>{
   checkOutputWindow();
   // The OBS scan awaits several requests. Check the same native readiness
   // used at entry, immediately before sending SetCurrentProgramScene.
   const status=output();
   if(!status?.framesSent||status.stopped)throw Error('舞台輸出狀態已變更，未切換 OBS 場景。請先在 OBS 預覽確認。');
 };
 const fullBody=require('./full-body.cjs');
 let samples=fullBody.sampler(),vtsInput=true,inputRevision=0;
 // The last size VTS sent, and since when. A resize is over once it holds still.
 let input={size:'',at:0,since:0};
 obs.sampleFrame=item=>{
   if(!vtsInput)return;
   const size=item.width+'x'+item.height,now=Date.now();
   input={size,at:now,since:size===input.size&&now-input.at<700?input.since:now};
   samples.receive?.(item);
 };
 const guard=require('./recovery.cjs').desktop(app,safeStorage);
 // Include automatic fit, failed preset rollback and shutdown in the same
 // trace as manual controls. Never send the placement or model identity.
 const capture=guard.capture.bind(guard),restore=guard.restore.bind(guard);
 guard.capture=async expected=>{
   try{
     const saved=await capture(expected);
     // Arm parent recovery only for the host that created the backup.
     if(process.connected)process.send({type:'stage-placement-owned'},()=>{});
     report('backup',{ok:true});return saved
   }
   catch(e){report('backup',{ok:false});throw e}
 };
 guard.restore=async()=>{
   if(!guard.pending())return restore();
   report('restore-start',{target:'vts'});
   try{const result=await restore();report('restore-ready',{target:'vts'});return result}
   catch(e){report('restore-error',{target:'vts',reason:reason(e)});throw e}
 };
 function reason(e){
   const message=String(e?.message||'');
   if(/逾時|timeout/i.test(message))return 'timeout';
   if(/授權|密碼/.test(message))return 'auth';
   if(/模型已切換/.test(message))return 'model';
   if(/邊界|輪廓|取景/.test(message))return 'edge';
   if(/連線|連接/.test(message))return 'offline';
   if(/關閉|停止/.test(message))return 'cancelled';
   return 'unknown';
 }
 const trusted=e=>{
   if(desk.isDestroyed()||e.sender!==desk.webContents||!e.senderFrame||e.senderFrame!==desk.webContents.mainFrame)return false;
   try{const u=new URL(e.senderFrame.url);return u.origin===site&&u.pathname==='/index.html'}catch{return false}
 };
 const role=obs.role=new RoleStability({prefs:settings(app,safeStorage),
   notify:view=>{
    report('role',{phase:view.phase,enabled:view.enabled,authorized:view.authorized,reused:view.reused,active:view.active});
    if(desk.isDestroyed()||desk.webContents.isDestroyed())return;
    const address=desk.webContents.getURL();
    if(address.startsWith(site+'/index.html'))desk.webContents.send('stage-role-state',view);
   }});
 // Authorize at the original VTS size. The permission prompt can otherwise
 // end up below the monitor when the input window is taller than the desktop.
 let needsRecovery=guard.pending()||quality.hasBackup();
 // Host lifetime only. A saved API token or preference never grants consent.
 let consent=false,initialAuto=false;
 report('consent',{target:'vts',enabled:false,reason:needsRecovery?'pending':undefined});
 let framingPhase='idle',attempted=false;
 const framingText={
   idle:'等待 VTS 角色',checking:'正在確認角色輪廓',adjusting:'正在調整全身取景',
   ready:'角色已入鏡',retry:'全身取景未完成，請確認模型後重試。',off:'已停用自動全身取景'
 };
 function framing(){
   if(!vtsInput||!consent)return {phase:'off',status:framingText.off,canRetry:false};
   const available=role.enabled&&role.authorized&&role.live()&&!role.view.manual;
   const phase=!role.enabled||role.view.manual||!auto&&framingPhase==='idle'?'off':framingPhase;
   const status=role.view.manual?'已使用手動校準':phase==='idle'&&role.live()&&!role.authorized?'等待 VTS 授權':framingText[phase];
   return {phase,status,canRetry:!!(available&&!active&&!closing&&phase!=='adjusting'&&phase!=='checking')};
 }
 function setPhase(phase){
   framingPhase=phase;
   role.watchBase?.(phase==='ready'&&vtsInput&&consent&&role.enabled&&!role.view.manual&&guard.pending());
   report('framing',{phase})
 }
 function checkVts(revision){
   if(!vtsInput||revision!==inputRevision)throw Error('已停止全身取景。');
 }
 async function prepare(choice,refit=false){
   if(!vtsInput||!consent||needsRecovery)throw Error('請先確認本次 VTS 調整。');
   const revision=inputRevision;
   const fitEnabled=role.enabled&&!role.view.manual;
   if(!role.authorized||!role.live())throw Error('請先授權 VTS 角色穩定，並確認角色畫面。');
   if(fitEnabled)attempted=true;
   const cancelled=()=>revision!==inputRevision||closing||desk.isDestroyed()||role.closed||!role.enabled||role.view.manual;
   // A manual maximize can leave the source too small to measure. For
   // an existing preset, reapply its dimensions before sampling the pose.
   // First-time auto-fit still measures before switching to portrait.
   const reapply=refit&&choice&&preset!=='original'&&guard.pending();
   let applying=false;
   try{
     if(reapply){
       applying=true;
       await resize(choice,latched&&choice.endsWith('-fit')&&quality.owned(),true);
       applying=false;
     }
     if(fitEnabled)await fullBody.fit({guard,sample:samples.sample,cancelled,status:setPhase,refit});
     checkVts(revision);
     if(closing)throw Error('導播台關閉中。');
     if(choice&&!reapply)await resize(choice);
     if(fitEnabled){
       if(cancelled())throw Error('已停止全身取景。');
       // Validate the final sender, including any change in aspect ratio.
       if(!fullBody.clear(await samples.sample()))throw Error('取景後角色仍接近邊界，請確認模型後重試。');
       checkVts(revision);
       role.release();role.revision++;
       setPhase('ready');
     }
   }catch(error){
     if(fitEnabled)setPhase('retry');
     // A rejected native resize can leave the previous placement intact.
     // Keep that original journal available for retry and normal shutdown.
     if(applying&&guard.pending()&&quality.owned()){
       if(/視窗調整未完成|無法調整視窗/.test(error.message))
         throw Error('無法套用 VTS 尺寸。若已全螢幕，請先切回可調整大小的視窗，再重新取景。');
       throw error;
     }
     if(guard.pending())await guard.restore();
     if(!canRestore())preset='original';
     throw error;
   }
 }
 const view=(e,mode,w,h,safe,manual,planted)=>{
   if(!vtsInput||!consent||needsRecovery||closing||!trusted(e)||![w,h].every(n=>Number.isInteger(n)&&n>=0&&n<=16384))return;
   if(role.view.mode!==mode||role.view.manual!==manual)
     report('role',{mode,width:w,height:h,safe,manual,planted});
   role.receive({mode,size:w+'x'+h,safe,manual,planted});
   if(!parked&&initialAuto&&auto&&!attempted&&role.authorized&&role.live()&&!active&&!closing){
     initialAuto=false;
     const targetPreset=preferredPreset&&preferredPreset!=='original'?preferredPreset:null;
     if(targetPreset){
       active=prepare(targetPreset).catch(e=>{notice=/^(?:VTS\s+|OBS\s+)?[\p{Script=Han}]/u.test(e.message)?e.message:framingText.retry}).finally(()=>{active=null});
     }
   }
 };
 ipcMain.on('stage-role-view',view);
 // Going home and back. VTS has one window and one pose, shared with the
 // streamer's own scene. Every change happens while Stage is on air with no
 // performer in it, and OBS moves only before or after, never during.
 let wipe=false,away='off',awayToken=0,awayReady=null,parked=null,rescan=false,scanning=false;
 async function stage(mode,framingChange){
   away=mode;
   const token=++awayToken;
   awayReady?.(false);awayReady=null;
   if(desk.isDestroyed()||desk.webContents.isDestroyed())throw Error('導播台關閉中。');
   desk.webContents.send('stage-away',mode,token,framingChange);
   if(mode==='parked')return;
   return new Promise((resolve,reject)=>{
     const timer=setTimeout(()=>awayReady?.(false),5000);
     awayReady=(ok,id=token)=>{
       if(id!==token)return;
       clearTimeout(timer);awayReady=null;
       if(ok)resolve();else reject(Error('導播台畫面沒有回應，已停止切換。'));
     };
   });
 }
 const onReady=(e,token,animated)=>{if(trusted(e)){wipe=animated===true;awayReady?.(true,token)}};
 ipcMain.on('stage-away-ready',onReady);
 // Wait for the picture itself, not a fixed time. A stalled source has nothing
 // left to jump, so it must not trap the show on an empty stage. A move keeps
 // the frame size, so its last old frames only pass with time.
 async function steady(limit=4500){
   await delay(350);
   const end=Date.now()+limit;
   while(vtsInput&&Date.now()<end){
     const now=Date.now();
     if(now-input.at<600&&now-input.since>=450)return;
     await delay(60);
   }
 }
 async function performerReady(limit=7000){
   const end=Date.now()+limit;
   // Stability cannot settle in these phases. The show goes on without it.
   const stuck=new Set(['face','model','framing','offline','denied','conflict','unsupported']);
   for(let good=0;vtsInput&&good<5&&Date.now()<end&&!closing;){
     const v=role.view;
     // A half-body framing is never "safe", and needs no more than a live picture.
     good=v.mode!=='off'&&Date.now()-v.at<1000&&(!role.wanted()||role.blocked||v.manual||v.planted||stuck.has(role.phase))?good+1:0;
     await delay(90);
   }
 }
 // The picture that OBS captures trails the page by a few frames.
 const passed=()=>delay(260);
 // From a closed Stage to the streamer's scene. With an animated wipe the curtain opens on
 // their live scene; otherwise OBS changes scenes behind the closed picture.
 async function leave(){
   const link=wipe&&await obs.bridge(true).catch(e=>{report('obs-error',{reason:reason(e)});return null});
   if(!link){await obs.switchScene(true);await obs.settle();return true}
   await obs.hop(link.scene,link,obs.current);
   // Their scene is on air from here on. Nothing below may bring the performer back.
   try{await stage('reveal')}catch{/* The change below still gets them home. */}
   await passed();
   const land=()=>obs.hop(link.home,link,link.scene);
   let landed=true;
   try{await land()}catch{await delay(400);await land().catch(e=>{landed=false;notice=e.message})}
   obs.previous=null;
   await obs.refresh().catch(()=>{});
   // Refused: they stay visible through the open curtain, so it must not close again.
   return landed;
 }
 // The other way round: cover their live scene, then change to Stage behind the wipe.
 async function arrive(){
   const here=wipe&&obs.bridged;
   const link=!here&&wipe&&await obs.bridge(false).catch(e=>{report('obs-error',{reason:reason(e)});return null});
   if(!link&&!here)return false;
   await stage('clear');await passed();
   if(link)await obs.hop(link.scene,link,link.home);
   try{
     await stage('shut');await passed();
     await obs.unseen(obs.venue||obs.stage,()=>obs.switchScene(false));
   }catch(error){
     await stage('reveal').catch(()=>{});await passed();
     if(link)await obs.hop(link.home,link,link.scene).catch(()=>{});
     throw error;
   }
   return true;
 }
 async function goHome(){
   await obs.refresh(true);
   // Nothing in VTS is ours yet, so a plain scene change has nothing to hide.
   const plain=!vtsInput||!consent||!guard.pending()&&!role.enabled;
   if(!obs.state().canReturn)throw Error('沒有可返回的原場景，請確認 OBS 目前正在播出舞台。');
   if(plain){
     // A lost output has no picture left to close. Getting out comes first.
     if(outputGone()||output()?.stopped)return obs.switchScene(true);
     await stage('cover').catch(()=>{});
     let landed=true;
     try{landed=await leave()}
     finally{if(landed)stage('off').catch(()=>{})}
     return;
   }
   const owner=guard.pending()?guard.owner():null;
   try{await stage('empty',owner?'park':undefined)}catch(error){stage('off').catch(()=>{});throw error}
   let landed=true;
   parked={preset,wide:latched,pose:null,moved:!!owner,owner};
   try{
     role.pause(true);
     await role.quiet();
     if(vtsInput&&parked.moved){
       parked.pose=await guard.withModel(async pose=>({...pose})).catch(()=>null);
       // Outside this process, so the live output never waits for Windows.
       if(quality.owned())await adjust(app,'original');
       await resize('original');
       setPhase('idle');
     }
     if(vtsInput)await steady();
     await stage('cover');
     landed=await leave();
   }catch(error){
     await enterPerformer().catch(()=>{});
     throw error;
   }
   if(!obs.onAir&&landed)stage('parked').catch(()=>{});
 }
 // Put Stage's own framing back behind an empty stage, then bring the performer on.
 async function enterPerformer(){
   const plan=parked;
   let problem;
   try{
     if(vtsInput&&plan?.moved){
       const revision=inputRevision,check=()=>checkVts(revision);
       const pose=()=>plan.pose&&guard.withModel((_,move)=>{check();return move(plan.pose,check)});
       // Pose first. An avatar kept to one side of a wide window is outside a
       // portrait one, and the resize gives up when it finds nobody there.
       await guard.capture(plan.owner);
       check();
       await pose();
       if(plan.preset!=='original'){
         await delay(255);
         check();
         await resize(plan.preset);
         check();
         if(plan.wide&&plan.preset.endsWith('-fit'))await resize(plan.preset,true);
         check();
         await pose();
       }
       await steady();
       check();
       const cancelled=()=>revision!==inputRevision||closing||desk.isDestroyed();
       if(role.enabled&&!role.view.manual&&(!plan.pose||!fullBody.clear(await samples.sample())))
         await fullBody.fit({guard,sample:samples.sample,cancelled,status:setPhase,refit:true});
       check();
       setPhase('ready');
     }
   }catch(error){
     problem=error;setPhase('retry');
     if(guard.pending())await guard.restore().catch(()=>{});
     if(!canRestore())preset='original';
   }
   // Whatever happened, never leave viewers with an empty stage.
   parked=null;
   if(role.pause){role.pause(false);await performerReady()}
   await stage('off',plan?.moved&&vtsInput&&!problem?'resume':undefined).catch(()=>{});
   if(problem)throw problem;
 }
 async function goStage(){
   if(!parked){
     await obs.refresh(true);
     if(obs.onAir)return;
     // Off air the page can close and open unseen, so the first visit gets a curtain too.
     if(wipe)try{
       if(!await arrive())await obs.switchScene(false);
     }finally{stage('off').catch(()=>{})}
     else await obs.switchScene(false);
     return;
   }
   // With OBS disconnected the streamer changes scenes there and only needs the performer back.
   if(obs.client?.isOpen()){
     try{if(!await arrive()){await stage('cover');await obs.switchScene(false);await obs.settle()}}
     catch(error){stage('parked').catch(()=>{});throw error}
     // The stage opens while VTS changes. No performer is in it either way.
     stage('empty').catch(()=>{});
   }else await stage('empty');
   await enterPerformer();
 }
 // A hotkey or a control deck may bring Stage back from OBS. It arrives empty,
 // so the performer still enters behind the finished transition.
 obs.onProgram=()=>{
   if(closing)return;
   if(!parked){
     // Stage came on air while it was left see-through.
     if(!active&&['reveal','clear','shut'].includes(away))obs.refresh(true).then(()=>{if(obs.onAir&&!active)return stage('off')}).catch(()=>{});
     return;
   }
   if(active){rescan=true;return}
   rescan=false;scanning=true;
   active=(async()=>{
     await obs.refresh(true);
     if(!parked||!obs.onAir)return;
     await stage('empty').catch(()=>{});
     await obs.settle();
     await enterPerformer();
   })().catch(e=>{notice=/^(?:VTS\s+|OBS\s+)?[\p{Script=Han}]/u.test(e.message)?e.message:framingText.retry})
     .finally(()=>{active=null;scanning=false;if(rescan)obs.onProgram()});
 };
 // This channel belongs only to the desk's top-level document. The OBS
 // output and detached monitors are never allowed to consume VTS events.
 ipcMain.handle('stage-eye',(e,action,type,data)=>{
   if(!vtsInput||!trusted(e)||closing||role.closed)return action==='request'?{ok:false,code:'closed'}:false;
   const wc=desk.webContents,frame=e.senderFrame;
   const send=message=>{
    if(!desk.isDestroyed()&&!wc.isDestroyed()&&trusted({sender:wc,senderFrame:frame}))
     wc.send('stage-eye-event',message);
   };
   switch(action){
    case 'open':return role.eyes.open(send);
    case 'resume':return role.eyes.resume(send);
    case 'request':return role.eyes.request(type,data);
    case 'close':role.eyes.close();return true;
    default:return false;
   }
 });
 desk.webContents.on('did-start-navigation',e=>{
   if(e.isMainFrame&&!e.isSameDocument){role.eyes?.detach();role.receive({mode:'off'})}
 });
 desk.webContents.on('render-process-gone',()=>role.stop());
 let preset='original',preferredPreset=quality.readPreset?.()||'auto',auto=quality.readAuto(),obsKey='';
 let active=null,widening=false,poll=null,notice='';
 let stale=!quality.hasBackup()&&fs.existsSync(quality.backup);
 let recoveryStale=false,recoveryCheckedAt=0;
 function checkRecoveryStale(force=false){
   if(!needsRecovery){recoveryStale=false;return false}
   const now=Date.now();
   if(!force&&now-recoveryCheckedAt<2500)return recoveryStale||stale;
   recoveryCheckedAt=now;
   stale=!quality.hasBackup()&&fs.existsSync(quality.backup);
   recoveryStale=!!guard.isStale?.();
   return recoveryStale||stale;
 }
 const canRestore=()=>guard.pending()||!stale&&fs.existsSync(quality.backup);
 function state(){
   const status=output();
   const clockRate=status?.clockRate||0;
   const canDiscard=needsRecovery&&checkRecoveryStale();
   const result={away,consent:{vts:vtsInput&&consent},framing:framing(),stability:role.state(),resizing:widening||!!active,obs:{...obs.state(),outputRequested:outputRequested(),output:!!status?.framesSent&&!status.stopped,parked:!!parked,
     clockRate,receiving:clockRate!==0,captureWindow:!!captureOpen()},vts:{inputIssue:inputIssue(),preset,preferredPreset,auto,canRestore:canRestore()||canDiscard,canDiscard}};
   if(outputGone()){result.obs.output=false;result.obs.outputIssue=goneHint}
   else if(status?.stopped)result.obs.outputIssue='舞台畫面送不進 Spout2。請在不影響直播時重開導播台，或改用下方的「開啟純舞台視窗」。';
   const {connected,output:publishing,receiving,exists,canReturn}=result.obs;
   const key=[connected,publishing,receiving,exists,canReturn].join('/');
   if(key!==obsKey){obsKey=key;report('obs-state',{connected,output:publishing,receiving,exists,canReturn})}
   if(notice){result.error=notice;notice=''}
   return result;
 }
 function setAuto(value){
   if(typeof value!=='boolean')throw Error('無效的啟動選項。');
   try{quality.saveAuto(value);auto=value}catch{throw Error('無法儲存啟動選項。')}
 }
 function setPreferredPreset(value){
   if(!quality.presets.includes(value)&&value!=='original')throw Error('無效的角色畫質。');
   try{quality.savePreset?.(value);preferredPreset=value}catch{throw Error('無法儲存角色畫質偏好。')}
 }
 async function resize(choice,widen=false,reapply=false){
   if(choice!=='original'&&(!vtsInput||!consent||needsRecovery))throw Error('請先確認本次 VTS 調整。');
   if(!quality.presets.includes(choice)&&choice!=='original')throw Error('無效的角色畫質。');
   report('resize',{preset:choice,auto});
   if(choice!=='original'||canRestore()){
     try{
       if(choice==='original'&&guard.pending()){
         await guard.restore();
       }else{
         if(choice!=='original'){
           const revision=inputRevision;
           await guard.capture();
           checkVts(revision);
         }
         try{await adjust(app,choice,widen)}
         catch(error){
           if(guard.pending()&&!(reapply&&quality.owned()))await guard.restore();
           throw error;
         }
       }
     }catch(e){
       report('resize-error',{preset:choice,reason:reason(e)});
       checkRecoveryStale(true);
       if(!canRestore())preset='original';
       const msg=e.message;
       throw Error(msg&&/^(?:VTS\s+|OBS\s+)?[\p{Script=Han}]/u.test(msg)?msg.slice(0,120):'未完成視窗調整，請檢查 VTS 與 Spout2。');
     }
   }
   stale=false;
   if(choice==='original')needsRecovery=false;
   preset=choice;
   report('resize-ready',{preset});
 }
 async function perform(key,value){
   if(poll)await poll;
   if(closing||desk.isDestroyed())throw Error('導播台關閉中。');
   if(key==='enter'&&outputRequested())checkOutputWindow();
   // Explicit recovery is still available for a VTS placement we already own.
   if(!vtsInput&&['allowVtsChanges','preferredQuality','quality','fitFullBody','auto','stability','naturalChat','retryStability'].includes(key))
     throw Error('請先確認本次 VTS 調整。');
   if(key==='allowVtsChanges'){
     if(needsRecovery)throw Error('已有還原紀錄，請先按「還原上次設定」。');
     if(!consent){
       consent=true;initialAuto=auto&&!attempted;
       report('consent',{target:'vts',enabled:true});
     }
     return;
   }
   if(!consent&&['quality','fitFullBody','auto','stability','naturalChat','retryStability'].includes(key)
      &&!(key==='quality'&&value==='original')&&!(['auto','stability'].includes(key)&&value===false)){
     throw Error('請先確認本次 VTS 調整。');
   }
   if(parked&&['quality','fitFullBody','auto','restore'].includes(key))throw Error('VTS 已還給你的場景。請先切到舞台，再調整畫質與取景。');
   if(key==='quality'&&value!=='auto'||key==='restore'||key==='auto'&&!value)initialAuto=false;
   switch(key){
     case 'preferredQuality':
       setPreferredPreset(value);
       return;
     case 'fitFullBody':
       if(!role.enabled||role.view.manual)throw Error('請先開啟角色穩定並解除手動校準。');
       initialAuto=false;
       return prepare(preset==='original'?(auto?(preferredPreset!=='original'?preferredPreset:'auto'):null):preset,true);
     case 'stability':return role.set('enabled',value);
     case 'naturalChat':return role.set('naturalChat',value);
     case 'retryStability':return role.retry();
     case 'auto':
       setAuto(value);
       if(value&&!attempted&&!needsRecovery)initialAuto=true;
       return;
     case 'quality':
       if(value==='auto'){
         if(needsRecovery)throw Error('已有還原紀錄，請先按「還原上次設定」。');
         setAuto(true);
         setPreferredPreset('auto');
         // A quality choice can arrive before the very first Spout frame
         // or before the VTS prompt. Keep the request armed until both.
         if(!attempted&&(!role.authorized||!role.live())){
           initialAuto=true;preset='auto';setPhase('idle');
           return;
         }
         initialAuto=false;
         if(!attempted)await prepare('auto');
         else await resize(value);
       }else{
         await resize(value);
         setPreferredPreset(value);
         if(value==='original'){setPhase('idle');setAuto(false)}
       }
       latched=false;edgeHits=0;
       return;
     case 'restore':
       await resize('original');
       setPhase('idle');
       return;
     case 'discardRecovery':
       if(!needsRecovery&&!canRestore())return;
       if(!checkRecoveryStale(true))throw Error('目前的還原紀錄仍有效，請先按「還原上次設定」。');
       guard.discard?.();
       if(quality.backup&&fs.existsSync(quality.backup))try{fs.unlinkSync(quality.backup)}catch{}
       stale=false;
       needsRecovery=false;
       recoveryStale=false;
       preset='original';
       setPhase('idle');
       report('recovery-discarded',{target:'vts'});
       return;
     case 'startOutput':return startOutput();
     case 'openCapture':return openCaptureWindow?.();
     case 'closeCapture':return closeCaptureWindow?.();
     case 'connect':
       await obs.connect(value);
       if(parked)rescan=true;
       return;
     case 'disconnect':return obs.disconnect();
     case 'create':return obs.create();
     case 'add':return obs.addToScene(value);
     case 'enter':
       if(parked&&!obs.client?.isOpen())return goStage();
       if(!outputRequested())throw Error('請先在直播設定按『開始輸出舞台』並確認，再切換 OBS 場景。');
       if(!state().obs.output)throw Error('正在等待舞台第一幀，請稍候再切換 OBS 場景。');
       return goStage();
     case 'return':return goHome();
     default:throw Error('不支援的操作。');
   }
 }
 ipcMain.handle('stage-controls',async(e,key,value)=>{
   if(!trusted(e))throw Error('Invalid desk');
   if(key==='state'){
     if(!active&&!poll&&obs.client?.isOpen()&&Date.now()-obs.last>1500){
       const client=obs.client;
       poll=obs.refresh(false,true).catch(e=>{
         if(client!==obs.client)return;
         report('obs-error',{reason:reason(e)});obs.status=e.message;obs.clear()
       }).finally(()=>{poll=null});
     }
     if(poll)await poll;
     return state();
   }
   // The user may click in the interval between the GPU signal and
   // the first UI poll. Finish the one-shot widening before their request.
   while((widening||scanning)&&active)await active;
   const started=Date.now();
   report('control',{action:key,enabled:typeof value==='boolean'?value:undefined});
   const done=(ok,reason)=>report('control-result',{action:key,ok,reason,latencyMs:Date.now()-started});
   if(closing||desk.isDestroyed()){done(false,'closed');throw Error('導播台關閉中。')}
   if(active){done(false,'busy');return {...state(),error:'請等候目前操作完成。'}}
   notice='';
   try{active=perform(key,value);await active;active=null;done(true);return state()}
   catch(e){active=null;done(false,reason(e));return {...state(),error:/^(?:VTS\s+|OBS\s+)?[\p{Script=Han}]/u.test(e.message)?e.message:framingText.retry}}
   finally{active=null;if(rescan)obs.onProgram()}
 });
 let closing=false,finished=false;
 desk.on('close',event=>{
   role.stop();
   if(finished||!active&&(!consent||!guard.pending()))return;
   event.preventDefault();
   if(closing)return;
   closing=true;
   Promise.resolve(active).catch(()=>{}).then(()=>consent&&guard.pending()?guard.restore():undefined).catch(()=>{
     // Parent retries after process exit. The encrypted baseline stays intact.
   }).finally(()=>{
     finished=true;
     if(!desk.isDestroyed())desk.close();
   });
 });
 desk.once('closed',()=>{role.stop();ipcMain.removeListener('stage-role-view',view);ipcMain.removeListener('stage-away-ready',onReady);ipcMain.removeHandler('stage-controls');ipcMain.removeHandler('stage-eye');obs.disconnect()});
 // A gesture may need more room than the initial pose. Widen once,
 // never zoom the model or keep resizing the window on every movement.
 let edgeHits=0,latched=false;
 // The VTS grant belongs to this desk. Suspend it without changing the user's
 // stored preferences or reusing a silhouette across different senders.
 obs.setVtsInput=on=>{
   if(vtsInput===on)return;
   vtsInput=on;inputRevision++;edgeHits=0;
   samples=fullBody.sampler();input={size:'',at:0,since:0};
   if(!on){
     role.watchBase?.(false);
     role.eyes?.close();
     role.receive({mode:'off'});
   }
 };
 obs.watchEdges=({height,width,edge})=>{
   const fit=preset===height+'-fit';
   if(!vtsInput||!consent||active||parked||!fit||closing||width*2>=height){edgeHits=0;return}
   if(!edge){edgeHits=0;return}
   if(latched||++edgeHits<2||!canRestore()||!quality.owned())return;
   latched=true;
   if(width>=quality.maxFitWidth(height)){notice='配件或動作接近邊界，請選擇較寬的角色畫質。';return}
   widening=true;
   active=resize(preset,true).then(()=>{notice='配件或動作接近邊界，已加寬 '+height+' px 畫面。'})
     .catch(e=>{notice=e.message}).finally(()=>{widening=false;active=null});
 };
 return obs;
};
