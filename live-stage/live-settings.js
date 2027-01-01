'use strict';
// The host owns OBS and the VTS window. This dialog only sends explicit
// user actions. While it is closed no signal updates touch the DOM.
(()=>{
 const by=id=>document.getElementById(id);
 const open=by('liveSettings'),panel=by('livePanel'),chat=by('talkCamera');
 if(document.body.dataset.obs==='1'){open.hidden=chat.hidden=true;return}
 const bridge=()=>window.StageControls;
 const password=by('obsPassword'),port=by('obsPort');
 const target=by('obsTarget'),addScene=by('obsAdd');
 let selectedId=null;
 const put=(id,value)=>{
   const el=by(id),text=String(value??'');
   if(window.StageLocale)return window.StageLocale.write(el,text);
   if(el.textContent!==text)el.textContent=text
 };
 const inputIssues={
   none:'找不到 VTS 的 Spout2。請在 VTS 的設定裡開啟 Spout2 和透明背景，不用另外開啟 Spout2 程式。',
   gpu:'VTS 和導播台用了不同的顯示卡，所以收不到畫面。請讓 VTS 開著，把導播台關掉再打開，就會改用同一張。',
   'gpu-fixed':'VTS 和導播台用了不同的顯示卡，所以收不到畫面。請到主控台的 Spout 輸出設定，把「輸出用的顯示卡」改成 VTS 用的那張，再重新開啟聲嶼。',
   blocked:'找到 VTS 的 Spout2，但打不開畫面。請重開 VTS 和導播台，並且不要用系統管理員身分執行 VTS。',
   followed:'VTS 用的是另一張顯示卡，導播台已跟著使用。如果畫面不順，請到 Windows「設定 › 系統 › 顯示器 › 圖形」把 VTube Studio 設成高效能，再重開 VTS 和導播台。',
   quiet:'已找到 VTS 的 Spout2，正在等新畫面。請確認 VTS 沒有最小化，而且已載入模型。'
 };
 let state={},unsub=null,inFlight=false,localError='',editingPort=false;
 // sessionStorage belongs to this window and survives the reload on a song
 // change. A newly opened switcher always offers the connection check again.
 const welcomeKey='live-stage.setup-in-window';
 const reconnectKey='live-stage.receive-vts-on-open';
 const vtsName='VTubeStudioSpout',sender=by('spoutSender'),alpha=by('spoutAlpha');
 const selected=()=>window.PerformerSource?.getSpoutInput?.()||{name:vtsName,alpha:'auto'};
 const selectable=()=>!!(sender&&alpha&&window.StageGpu?.listSenders&&window.PerformerSource?.setSpoutInput);
 const external=()=>selected().name!==vtsName;
 let scan=0,scanning=false;
 // More cameras on a 3D performer, for the shots from those sides.
 const fixed=by('spoutFixed');
 const angles=by('spoutViews'),angleSelects={left:by('spoutLeft'),right:by('spoutRight'),back:by('spoutBack')};
 const angleNotes={off:'每個角度在 3D 程式多放一台相機，各自送出透明背景的 Spout2。左前和右前以觀眾看過去為準，約轉 25 度，用在側拍和三分割。背後那台用在從台上看觀眾席。',
   waiting:'標示的相機還沒收到畫面，那個角度先用原本的畫面。',opaque:'標示的相機沒有透明背景，那個角度先用原本的畫面。',ready:'已收到所選相機的畫面。'};
 let angleNames=[],angleFront='';
 function listAngles(names){
   if(!angles||!window.ViewCameras)return;
   const front=angleFront=selected().name;
   angleNames=names;
   for(const [view,select] of Object.entries(angleSelects)){
     const mine=window.ViewCameras.sender(view);
     const options=[...new Set([...names,mine])].filter(v=>v&&v!==front&&v!==vtsName).map(value=>{
       const item=document.createElement('option');
       item.value=value;item.textContent=value;item.translate=false;
       return item
     });
     select.replaceChildren(select.options[0],...options);select.value=mine;select.title=mine
   }
 }
 function drawAngles(native){
   if(!angles)return;
   const show=!!native&&!!window.ViewCameras&&!!window.StageGpu?.receiveView&&external();
   angles.hidden=!show;
   if(!show)return;
   // The main picture is no angle of its own. It may have changed since the last scan.
   if(angleFront!==selected().name)listAngles(angleNames);
   const states=Object.entries(angleSelects).map(([view,select])=>[select,window.ViewCameras.getState(view).status]);
   const worst=['opaque','waiting','ready'].find(k=>states.some(([,status])=>status===k))||'off';
   for(const [select,status] of states)select.setAttribute('aria-invalid',String(worst!=='ready'&&status===worst));
   const lock=window.ViewCameras.fixedFor?.(angleFront);
   if(fixed)fixed.checked=!!lock;
   put('spoutViewsHint',!lock?angleNotes[worst]:
     worst==='waiting'||worst==='opaque'?'標示的機位缺少可用的透明全身畫面。斷訊時先切空景，下一鏡再選可用機位。':
     '單路只拍正面，角色可自由走位。多機請等高、同焦段、對準同一舞台中心並關閉鏡像。從觀眾看，左前 −25°、右前 +25°、背後 180°。')
 }
 if(angles){
   if(fixed)fixed.onchange=()=>{
     if(!window.ViewCameras.setFixed(selected().name,fixed.checked))localError='無法儲存來源。';
     draw()
   };
   for(const [view,select] of Object.entries(angleSelects))select.onchange=()=>{
     if(!window.ViewCameras.setSender(view,select.value)){localError='無法儲存來源。';select.value=window.ViewCameras.sender(view)}
     select.title=select.value;draw()
   };
   window.addEventListener('view-camera-change',()=>{if(panel.open)draw()})
 }
 function draft(){
   const name=sender.value||vtsName;
   return {name,alpha:name===vtsName?'auto':alpha.value};
 }
 function listOptions(names,name){
   const options=[...new Set([vtsName,...names,name,selected().name])].map(value=>{
     const item=document.createElement('option');
     item.value=value;item.textContent=value===vtsName?'VTube Studio':value;
     return item
   });
   sender.replaceChildren(...options);sender.value=name;sender.title=name
 }
 async function refreshSenders(reset=false){
   if(!selectable())return;
   const ticket=++scan,choice=reset?selected():draft();
   if(reset){listOptions([],choice.name);listAngles([]);alpha.value=choice.alpha}
   scanning=true;localError='';draw();
   try{
     const names=await window.StageGpu.listSenders();
     if(ticket===scan&&panel.open){listOptions(names,choice.name);listAngles(names)}
   }catch{if(ticket===scan)localError='無法讀取 Spout2 來源。'}
   finally{if(ticket===scan){scanning=false;draw()}}
 }
 if(sender&&alpha&&by('spoutRefresh')){
   by('spoutRefresh').onclick=()=>refreshSenders();
   sender.onchange=()=>{
     const active=selected();
     sender.title=sender.value;
     alpha.value=sender.value===active.name?active.alpha:'auto';
     draw()
   };
   alpha.onchange=()=>draw()
 }
 function updateQuick(){
   const el=by('stageQuickVts');
   if(!el)return;
   const joined=window.PerformerSource?.getState?.().mode==='spout';
   put('stageQuickVts',external()?(joined?'來源設定':'連接來源'):(joined?'VTS 設定':'連接 VTS'));
   el.title=external()?selected().name:'切回 VTube Studio 的 Spout2 輸入，查看連線狀態'
 }
 function remembersInput(){
   try{return localStorage.getItem(reconnectKey)==='1'}catch{return false}
 }
 let framedSize='';
 function rememberSize(size){
   framedSize=size;
   try{sessionStorage.setItem('live-stage.fit-size',size)}catch{}
 }
 try{framedSize=sessionStorage.getItem('live-stage.fit-size')||''}catch{}
 let welcoming=false;
 // Sample the actual input once when framing settles. No second stage render,
 // frame loop or persisted image. Never leave a previous source on screen.
 let shotKey='',shotToken=0;
 function clearShot(){
   shotKey='';shotToken++;
   by('vtsSource').hidden=true;
   by('vtsSnapshot').width=0
 }
 async function showSource(vts,framing){
   const points=window.StagePoints;
   const settled=framing?.phase==='ready'||framing?.phase==='retry';
   if(!settled||!vts.ready||!points?.space?.()||by('liveConnections').hidden){
     if(shotKey)clearShot();
     return
   }
   const key=[vts.width,vts.height,framing.phase].join('/');
   if(key===shotKey||inFlight||state.busy||!window.StageHost?.audio?.paused)return;
   clearShot();shotKey=key;
   const token=shotToken;
   try{
     const {canvas}=await points.capture(384);
     if(token!==shotToken||!panel.open)return;
     const result=by('vtsSnapshot');
     result.width=canvas.width;result.height=canvas.height;
     result.getContext('2d').drawImage(canvas,0,0);
     by('vtsSource').hidden=false
   }catch{/* Input changed during capture. The status row remains available. */}
 }
 function signal(id,on,yes,no=yes){
   const el=by(id);
   if(el.dataset.on!==String(!!on))el.dataset.on=String(!!on);
   put(id,on?yes:no)
 }
 function drawTargets(obs,pending){
   const scenes=obs.connected&&Array.isArray(obs.scenes)?obs.scenes:[];
   if(!obs.connected)selectedId=null;
   const selected=scenes.find(s=>s.id===selectedId)||
     scenes.find(s=>s.id===obs.currentId)||scenes[0];
   // Keep the select and its options stable while the native bridge polls.
   if(scenes.length!==target.options.length||scenes.some((s,i)=>
     target.options[i].value!==s.id||target.options[i].textContent!==s.name)){
     target.replaceChildren(...scenes.map(s=>{
       const option=document.createElement('option');
       option.value=s.id;option.textContent=s.name;return option
     }))
   }
   if(selected){
     selectedId=selected.id;
     if(target.value!==selectedId)target.value=selectedId;
   }
   target.disabled=!!pending||!selected;
   addScene.disabled=target.disabled||!!selected?.hasStage||typeof bridge()?.addToScene!=='function';
   put('obsAdd',selected?.hasStage?'已加入':'加入現有場景')
 }
 function draw(next){
   if(next)state=next;
   if(!panel.open)return;
   const {native,busy,error,vts={},obs={}}=state;
   const pending=inFlight||busy;
   const framing=state.framing;
   const issue=obs.outputRequested&&obs.outputIssue;
   const sending=!!obs.output,starting=!!obs.outputRequested&&!sending;
   if(welcoming){
     put('liveWelcome',issue||(sending?'舞台已送出。請在 OBS 預覽確認畫面。':
        starting?'正在準備第一幀舞台畫面…':
        vts.ready||obs.connected?'要讓 OBS 收到畫面，請按下方「開始輸出舞台」。':
        '可在「播出保護」啟用示範角色。要送到 OBS，請按「開始輸出舞台」。'));
     put('liveDone',vts.ready?'進入導播台':'先看舞台')
   }
   const lock=(id,fn,disabled=false)=>{by(id).disabled=!!pending||disabled||typeof bridge()?.[fn]!=='function'};
   put('liveBusy',pending?'處理中…':'');
   by('liveNative').hidden=!native;by('liveWeb').hidden=!!native;
   put('liveError',localError||error||'');by('liveError').hidden=!localError&&!error;
   // The host owns both preferences. Do not request VTS access on open.
   const active=selected(),choice=selectable()?draft():active;
   const changed=active.name!==choice.name||active.alpha!==choice.alpha;
   const other=choice.name!==vtsName,custom=external()||other;
   const managed=native&&!custom&&state.consent?.vts===true;
   const joined=window.PerformerSource?.getState?.().mode==='spout';
   if(selectable()){
     by('spoutSourceRow').hidden=!native;
     by('spoutAlphaRow').hidden=!native||!other;
     sender.disabled=alpha.disabled=by('spoutRefresh').disabled=!!pending||scanning;
     by('liveEyes').hidden=custom;
     put('liveVtsTitle',custom?'角色畫面':'VTS 角色畫面');
     drawAngles(native);
     put('spoutRememberLabel',external()?'下次開啟導播台自動接收所選來源':'下次開啟導播台自動接收 VTS 畫面')
   }
   by('trialLink').disabled=!!pending||!window.ready||!window.PerformerSource||scanning;
   const granted=state.stability?.hasGrant||state.stability?.authorized;
   put('trialLink',changed&&joined?'切換來源':other?(joined?'中斷來源':'連接來源'):joined?'中斷 VTS':granted?'接回 VTS 畫面':'連接 VTS');
   const safety=window.StageSafety?.getState();
   const offAir=safety?.locked&&joined&&vts.ready;
   put('trialInputHelp',changed&&joined?'按下切換後才會更換畫面。':offAir?'已收到角色畫面，尚未播出。':joined?(vts.ready?'已透過 Spout2 接收角色畫面。':'正在等待 Spout2。'):
     other?'請在來源程式開啟 Spout2 和透明背景。':
     granted?'已保留 VTS 外掛授權。接回畫面不會調整視窗。':'只接收 Spout2 畫面，不會調整 VTS 視窗。');
   by('vtsRememberRow').hidden=!window.StageHost?.active||!joined&&!remembersInput();
   by('vtsRemember').checked=remembersInput();
   by('trialSend').hidden=sending;
   lock('trialSend','startOutput',starting||sending);
   put('trialSend',issue?'輸出已中斷':starting?'正在啟動…':'開始輸出舞台');
   put('obsOutputHelp',issue||(sending?'在 OBS 新增「Spout2 擷取」，選擇 Elitesand Live Stage PGM，並確認預覽。':
     starting?'正在等候舞台畫面。若持續無畫面，請確認導播台預覽能正常顯示。':
     '透過 Spout2 將舞台送到 OBS。'+(obs.connected?'目前只連上場景控制。':'只傳畫面可略過下方場景控制。')));
   const captureOn=!!obs.captureWindow;
   by('trialSend').classList.toggle('primary',!captureOn);
   by('liveDone').classList.toggle('primary',by('liveTalk').hidden&&welcoming&&native&&(sending||captureOn));
   if(by('captureWindowBtn')){
     lock('captureWindowBtn',captureOn?'closeCaptureWindow':'openCaptureWindow');
     put('captureWindowBtn',captureOn?'關閉純舞台視窗':'開啟純舞台視窗');
     put('captureOutputHelp',captureOn?'純舞台視窗已開啟。在 OBS 新增「視窗擷取」選擇「聲嶼 Live Stage · 純舞台輸出」（請勿最小化）。':
       '或在 OBS 用「視窗擷取」，不需要 Spout2 外掛。');
   }
   const recover=!managed&&!!vts.canRestore;
   const canDiscard=recover&&!!vts.canDiscard;
   const stability=managed&&state.stability;
   by('vtsAccess').hidden=(custom||!joined)&&!managed&&!recover;
   by('vtsAccessHint').hidden=!managed&&!recover&&(custom||!vts.ready);
   by('vtsManage').hidden=custom||!!managed||recover||!vts.ready;
   by('vtsRecover').hidden=!recover||canDiscard;
   if(by('vtsDiscard')){
     by('vtsDiscard').hidden=!canDiscard;
     lock('vtsDiscard','discardRecovery',!canDiscard);
   }
   const canPickQuality=managed||(!custom&&joined&&!recover&&vts.ready);
   by('vtsQualityRow').hidden=!canPickQuality;
   by('vtsAutoRow').hidden=!managed;
   by('vtsRestore').hidden=!managed;
   lock('vtsManage','allowVtsChanges',state.consent?.vts!==false||recover);
   lock('vtsRecover','restoreWindow',!recover||canDiscard);
   put('vtsAccessStatus',managed?'本次已允許調整':'只接收畫面');
   put('vtsAccessHint',managed?'換歌會沿用設定。重開導播台需再次確認才能調整視窗。':
      canDiscard?'偵測到 VTS 已重新啟動，上次的還原紀錄已失效。請按「清除過期紀錄」解除鎖定。':
      recover?'上次的 VTS 設定尚未還原。請先還原，再設定畫質與取景。':
      '要調整 VTS 視窗或角色大小，請按「設定畫質與取景」。');
   const opaque=vts.ready&&window.PerformerSource?.getState()?.alphaStatus==='opaque';
   by('vtsInputHint').hidden=!native||!joined||changed||!!vts.ready&&!opaque&&(custom||vts.inputIssue!=='followed');
   put('vtsInputHint',custom?(vts.inputIssue==='gpu'||vts.inputIssue==='gpu-fixed'?'請讓來源程式與導播台使用同一張顯示卡。':'請在來源程式開啟 Spout2 和透明背景。'):
     opaque?'收到的畫面沒有透明背景，請在 VTS 開啟透明輸出。':inputIssues[vts.inputIssue]||'在 VTS 載入模型，開啟 Spout2 和透明背景。收到畫面後會自動更新。');
   by('vtsAuthorization').hidden=!stability?.enabled;
   by('vtsFraming').hidden=!managed||!framing;
   by('vtsFitHint').hidden=true;
   updateQuick();
   // A successful fit describes the last operation, not the current signal.
   const checking=offAir||safety?.phase==='framing'||safety?.phase==='checking';
   by('vtsCameraHint').hidden=!managed||!vts.ready||framing?.phase!=='ready'||checking||!window.TalkCamera?.active;
   showSource(vts,managed&&framing);
   if(managed&&framing){
     const retry=vts.ready&&framing.canRetry&&typeof bridge()?.fitFullBody==='function';
     const ready=vts.ready&&!opaque&&!checking&&framing.phase==='ready';
     const size=vts.width+'x'+vts.height;
     if(ready&&vts.width&&vts.height&&!framedSize&&!pending)rememberSize(size);
     const changed=ready&&!!framedSize&&size!==framedSize&&!pending;
     signal('vtsFramingStatus',ready&&!changed,'取景完成',changed?'VTS 尺寸已改變':opaque?'等待透明輸出':!vts.ready&&framing.phase==='ready'?'等待角色訊號':checking&&framing.phase==='ready'?'已收到角色畫面，尚未播出。':framing.status||'等待角色畫面');
     by('vtsFitHint').hidden=!retry;
     by('vtsFitHint').dataset.changed=String(changed);
     put('vtsFitHint',changed?'按「重新取景」可恢復演出尺寸，讓角色全身入鏡。若 VTS 正在全螢幕顯示，請先退出全螢幕。':
       '「重新取景」會調整 VTS 視窗，讓角色全身入鏡。「還原視窗」會恢復開台前的設定。');
     by('vtsFit').hidden=!retry;
     lock('vtsFit','fitFullBody',!retry)
   }
   by('vtsStabilityRow').hidden=by('vtsNaturalChatRow').hidden=!stability;
   if(stability){
     const {enabled,naturalChat,active,status,canRetry}=stability;
     if(enabled)put('vtsAuthorization',stability.authorized?
       '角色穩定與雙眼定位共用 VTS 授權（8001）。':
       '在 VTS「設定 → 外掛程式」開啟 API。首次連線請允許「聲嶼 Live Stage 穩定」。');
     by('vtsStability').checked=!!enabled;
     by('vtsNaturalChat').checked=!!naturalChat;
     by('vtsNaturalHint').hidden=!!enabled;
     const retry=enabled&&canRetry&&typeof bridge()?.retryStability==='function';
     by('vtsStabilityRetry').hidden=!retry;
     signal('vtsStabilityStatus',active,status||(active?'穩定中':enabled?'等待 VTS 連線':'已關閉'));
     lock('vtsStability','setStability');
     lock('vtsNaturalChat','setNaturalChat',!enabled);
     lock('vtsStabilityRetry','retryStability',!retry)
   }
   if(!native){
     const local=location.origin==='http://127.0.0.1:17420';
     by('launchGpu').hidden=!local;
     put('liveWebHint',!local?'請從 Elitesand Pro 的 Live Stage 開啟 GPU 導播台，再調整角色畫質與 OBS 場景。':bridge()?.launchGpu?'開啟 GPU 導播台後，可調整 VTube Studio 畫質、連接 OBS 並切換場景。':'找不到本機直播服務，請確認導播台版本並重新載入。');
     lock('launchGpu','launchGpu');
     password.value='';
     return
   }
   const size=vts.width&&vts.height?vts.width+' × '+vts.height:'已連接';
   signal('vtsSignal',vts.ready,size+(vts.fps>0?' · '+Number(vts.fps).toFixed(1)+' FPS':''),joined?'等待角色訊號':'未連接');
   const shownQuality=managed?(vts.preset||'auto'):(vts.preferredPreset||'auto');
   if(by('vtsQuality').value!==shownQuality)by('vtsQuality').value=shownQuality;
   by('vtsAuto').checked=!!vts.auto;
   lock('vtsQuality',managed?'setQuality':'setPreferredQuality',!canPickQuality);lock('vtsAuto','setAuto',!managed);lock('vtsRestore','restoreWindow',!managed||!vts.canRestore);
   const online=!!obs.connected;
   signal('obsConnected',online,'已連接','未連接');
   signal('obsOutput',sending,'Spout2 傳送中',issue?'輸出已中斷':starting?'啟動中':'尚未輸出');
   const timing=obs.clockRate===59940?'自動同步 · 59.94 FPS':obs.clockRate===60000?'自動同步 · 60 FPS':'腳本同步';
   signal('obsReceiving',obs.output&&obs.receiving,timing,obs.output?'獨立計時':'待輸出');
   by('obsConnect').classList.toggle('primary',!online&&!welcoming&&(sending||captureOn));
   by('obsSetup').hidden=by('obsLogin').hidden=online;by('obsDisconnect').hidden=by('obsScenes').hidden=!online;
   if(!editingPort)port.value=String(obs.port||4455);
   port.disabled=password.disabled=!!pending||online;
   if(online)password.value='';
   drawTargets(obs,pending);
   lock('obsConnect','connectObs',online);lock('obsDisconnect','disconnectObs',!online);
   put('obsScene',obs.scene||'—');put('obsStage',obs.stage||'—');put('obsPrevious',obs.previous||'—');
   by('obsPreviousLabel').hidden=by('obsPrevious').hidden=!obs.previous;
   by('obsCreate').hidden=by('obsCreateHint').hidden=!!obs.exists;
   lock('obsCreate','createScene',!online||!!obs.exists);
   lock('obsEnter','enterStage',!online||!sending||!obs.canEnter);
   by('obsEnter').classList.toggle('primary',!welcoming&&online&&sending&&!!obs.canEnter);
   by('obsHomeHint').hidden=!managed;
   by('obsEnterHint').hidden=!online||sending;
   put('obsEnterHint',issue||(starting?'舞台畫面送出後即可切換。':'請先按上方「開始輸出舞台」並確認，再切換場景。'));
   lock('obsReturn','returnScene',!online||!obs.canReturn);
   put('obsStatus',obs.status);by('obsStatus').hidden=!obs.status||['未連線','未連接'].includes(obs.status)
 }
 const consent=by('liveConsent');
 let request=null;
 // Never queue a command on connect, a status update, or a song reload.
 // Only a fresh confirmation click for the same target may send the action.
 function promptFor(method,value){
   const {vts={},obs={},stability={}}=state;
   const changes='正在使用同一個 VTS 畫面的直播或錄影也會受到影響。';
   const onAir='若正在直播或錄影，播出畫面會立即改變。';
   const stage=obs.stage||'聲嶼 Live Stage';
   if(method==='launchGpu'||method==='connectObs'||method==='disconnectObs'||method==='openCaptureWindow'||method==='closeCaptureWindow'||method==='setPreferredQuality')return null;
   if(method==='stopDemo')return window.StageSafety?.getState().phase==='demo'&&window.ready&&
     ['停用示範角色？','舞台將切至空景。','停用示範角色'];
   if(method==='demo')return !!window.StageSafety&&window.StageSafety.getState().phase!=='demo'&&window.ready&&
     ['使用示範角色？','將中斷目前的角色來源，並讓示範角色出現在播出畫面。','使用示範角色'];
   if(!state.native)return false;
   if(method==='startOutput')return !obs.outputRequested&&['開始輸出舞台？','這次開啟導播台期間，Spout2 會持續傳送舞台畫面。正在使用此來源的 OBS 場景可能立即顯示畫面。','開始輸出'];
   if(method==='switchInput'){
     if(!selectable()||JSON.stringify(draft())!==JSON.stringify(value))return false;
     const restore=!external()&&vts.canRestore;
     return obs.output||obs.outputRequested||obs.captureWindow||restore?
       ['切換來源？',(restore?'切換後仍需手動還原 VTS 視窗。':'')+onAir,'切換來源']:null
   }
   if(method==='dropVts')return window.PerformerSource?.getState?.().mode==='spout'&&[external()?'中斷來源？':'中斷 VTS？','舞台將切至空景，並取消下次自動接收。',external()?'中斷來源':'中斷 VTS'];
   if(method==='allowVtsChanges'){
     if(state.consent?.vts!==false||vts.canRestore)return false;
     const chosen=vts.preferredPreset&&vts.preferredPreset!=='auto'&&vts.preferredPreset!=='original'
       ? Array.from(by('vtsQuality').options).find(o=>o.value===vts.preferredPreset)?.textContent||vts.preferredPreset
       : null;
     const prefs=[vts.auto&&(chosen?'畫質 '+chosen:'自動調整視窗'),stability.enabled&&'穩定角色'].filter(Boolean);
     return ['允許本次調整 VTS？',
       (prefs.length?'會套用「'+prefs.join('」和「')+'」。':'')+
       '導播台可調整視窗大小、移動或縮放角色。'+changes+'\n\n首次使用可能需要在 VTS 授權。換歌沿用本次選擇，重開導播台會再詢問。','允許本次調整']
   }
   if(method==='restoreWindow')return !!vts.canRestore&&['還原 VTS 設定？','將還原先前的視窗大小。若有保存角色構圖，也會一併還原。'+changes,'還原設定'];
   if(method==='discardRecovery')return !!vts.canDiscard&&['清除過期的 VTS 還原紀錄？','VTS 已重新啟動，舊紀錄無法套用到目前的視窗。清除後將解除鎖定，並以目前 VTS 視窗作為基準。','清除紀錄'];
   if(['createScene','addToScene','enterStage','returnScene'].includes(method)){
     if(!obs.connected)return false;
     if(method==='createScene')return !obs.exists&&['建立「'+stage+'」？','將在 OBS 建立獨立場景並加入 Spout2 擷取。目前播出的場景會保持不變。','建立場景'];
     if(method==='addToScene'){
       const scene=obs.scenes?.find(s=>s.id===value);
       return !!scene&&!scene.hasStage&&selectedId===value&&['加入「'+scene.name+'」？','將把舞台加在這個 OBS 場景的最下層，可能被原背景遮住。若正在播出此場景，畫面可能立即改變。','加入場景']
     }
     const enter=method==='enterStage',dest=enter?obs.target||stage:obs.previous;
     return !!dest&&!!(enter?obs.canEnter&&obs.output:obs.canReturn)&&dest!==obs.scene&&
       [(enter?'切換到':'返回')+'「'+dest+'」？','將切換 OBS 目前的「'+(obs.scene||'未知場景')+'」。'+(state.consent?.vts===true?'角色會先淡出，等 VTS 就緒再出現。':'')+onAir,enter?'切換場景':'返回場景']
   }
   if(state.consent?.vts!==true)return false;
   switch(method){
     case 'setQuality':{
       const option=Array.from(by('vtsQuality').options).find(o=>o.value===value);
       return !!option&&['將角色畫質改為「'+option.textContent+'」？', (value==='original'?'會停用自動調整並還原 VTS 視窗。':'VTS 視窗大小可能改變，畫面可能短暫中斷。')+changes,'套用畫質']
     }
     case 'setAuto':return value?['開啟自動調整？','角色訊號就緒後，可能調整 VTS 視窗與全身構圖。'+changes,'開啟自動調整']:null;
     case 'setStability':return value?['開啟角色穩定？','會連接 VTS 外掛，可能移動或縮放角色。'+changes,'開啟穩定']:
       ['關閉角色穩定？','VTS 角色會恢復自然縮放。'+changes,'關閉穩定'];
     case 'retryStability':return !!stability.canRetry&&['重新連接 VTS？','將重新啟用角色穩定，可能調整角色構圖。'+changes,'重新連線'];
     case 'setNaturalChat':return !!stability.enabled&&['聊天時'+(value?'恢復自然縮放':'保持角色穩定')+'？','切換時，VTS 角色的大小可能改變。'+changes,'套用設定'];
     case 'fitFullBody':return !!vts.ready&&!!state.framing?.canRetry&&['重新調整全身取景？','將依角色畫質設定調整 VTS 視窗及全身構圖。若已全螢幕，請先切回視窗模式。'+changes,'重新取景'];
     default:return false
   }
 }
 function act(method,value){
   if(inFlight||!panel.open||state.busy||consent.open){draw();return}
   const prompt=promptFor(method,value);
   if(prompt===null)return perform(method,value);
   // The select or checkbox has already changed. Reflect the last committed
   // value until the bridge acknowledges the operation, including on Escape.
   draw();
   if(!prompt)return;
   request={method,value,signature:JSON.stringify(prompt)};
   put('liveConsentTitle',prompt[0]);put('liveConsentText',prompt[1]);put('liveConsentApply',prompt[2]);
   put('liveConsentCancel',method==='allowVtsChanges'?'只接收畫面':'取消');
   consent.showModal()
 }
 function dismiss(){
   request=null;
   if(consent.open)consent.close()
 }
 consent.oncancel=()=>{request=null};
 by('liveConsentCancel').onclick=dismiss;
 by('liveConsentApply').onclick=()=>{
   if(!consent.open||!request)return;
   const {method,value,signature}=request;
   dismiss();
   if(!panel.open)return;
   draw(bridge()?.getState());
   if(state.busy||signature!==JSON.stringify(promptFor(method,value))){
     localError='連線或設定已變更，未執行操作。請重新確認。';draw();return
   }
   if(method==='fitFullBody')clearShot();
   if(method==='dropVts'||method==='demo'||method==='stopDemo'){
     clearShot();
     if(method==='demo')window.StageSafety.demo();
     else if(window.StageSafety)window.StageSafety.disconnect();
     else {window.clearStageInput();window.PerformerSource.disconnect()}
     window.invalidate?.();updateQuick();draw();return
   }
   perform(method,value)
 };
 async function perform(method,value){
   if(method==='switchInput'){
     if(!window.PerformerSource.setSpoutInput(value.name,value.alpha)){
       localError='無法儲存來源。';draw();return
     }
     localError='';clearShot();rememberSize('');
     if(external())window.StagePoints?.disconnect?.();
     window.connectTrialInput();
     listAngles([...sender.options].map(o=>o.value));draw();return
   }
   if(inFlight||!panel.open||state.busy||typeof bridge()?.[method]!=='function')return;
   inFlight=true;localError='';
   const host=bridge();
   try{
     const action=value===undefined?host[method]():host[method](value);
     draw();
     const result=await action;
     state=result||host.getState();
     if(!state.error&&['restoreWindow','setQuality','fitFullBody'].includes(method))rememberSize('')
   }catch{
     localError='無法完成操作，請確認本機直播服務後重試。'
   }finally{
     inFlight=false;
     draw()
   }
 }
 function showTalk(on){
   by('liveConnectionTab').setAttribute('aria-pressed',String(!on));
   by('liveTalkTab').setAttribute('aria-pressed',String(on));
   by('liveConnections').hidden=on;by('liveTalk').hidden=!on;
   if(on){by('liveDone').classList.toggle('primary',false);password.value='';clearShot();syncChat()}
   else if(panel.open)draw();
   panel.scrollTop=0
 }
 by('liveConnectionTab').onclick=()=>showTalk(false);
 by('liveTalkTab').onclick=()=>showTalk(true);
 target.onchange=()=>{selectedId=target.value;draw()};
 addScene.onclick=()=>{if(!addScene.disabled)act('addToScene',target.value)};
 function showConnections(first=false){
   if(panel.open)return;
   welcoming=first;
   by('liveWelcome').hidden=!first;
   put('liveTitle','直播設定');
   put('liveDone',first?'進入導播台':'完成');
   editingPort=false;localError='';state={};selectedId=null;showTalk(false);
   panel.showModal();
   refreshSenders(true);
   try{
     draw(bridge()?.getState());
     unsub=bridge()?.subscribe(draw)
   }catch{
     localError='讀取直播狀態失敗，請重新開啟直播設定。';
     draw()
   }
 }
 window.clearStageInput=()=>{
   try{sessionStorage.setItem('trial.vtsInput','0');localStorage.removeItem(reconnectKey)}catch{}
   window.StagePoints?.disconnect?.();rememberSize('')
 };
 by('vtsRemember').onchange=e=>{
   try{
     if(e.target.checked)localStorage.setItem(reconnectKey,'1');
     else localStorage.removeItem(reconnectKey)
   }catch{localError='無法儲存自動接收偏好。';draw()}
 };
 window.connectTrialInput=()=>{
   if(!window.ready||!window.PerformerSource)return;
   window.PerformerSource.connectSpout();
   bridge()?.resetInputSignal?.();
   try{sessionStorage.setItem('trial.vtsInput','1')}catch{}
   window.invalidate?.();updateQuick();draw();
 };
 by('trialLink').onclick=()=>{
   if(selectable()&&JSON.stringify(draft())!==JSON.stringify(selected()))return act('switchInput',draft());
   if(window.PerformerSource?.getState().mode==='spout')act('dropVts');
   else if(window.StageSafety?.getState().phase==='off')window.StageSafety.reconnect();
   else window.connectTrialInput()
 };
 by('trialSend').onclick=()=>act('startOutput');
 if(by('captureWindowBtn'))by('captureWindowBtn').onclick=()=>act(state.obs?.captureWindow?'closeCaptureWindow':'openCaptureWindow');
 window.addEventListener('stage-ready',()=>{
   updateQuick();
   draw()
 });
 // Reuse the connection dialog. Only its consent flow can change VTS.
 window.StageSafetySettings=Object.freeze({
   demo:()=>act(window.StageSafety?.getState().phase==='demo'?'stopDemo':'demo'),
   framing(){
     if(!panel.open)showConnections();
     else showTalk(false);
     if(consent.open||state.busy||!state.native||external()||!state.vts?.ready||!window.StageSafety?.getState().locked)return;
     for(const [id,action] of [['vtsDiscard','discardRecovery'],['vtsRecover','restoreWindow'],
         ['vtsFit','fitFullBody'],['vtsManage','allowVtsChanges'],['vtsStabilityRetry','retryStability']]){
       const btn=by(id);
       if(btn&&!btn.disabled&&!btn.closest('[hidden]')){
         btn.scrollIntoView({block:'center'});
         act(action);return
       }
     }
     const el=by('vtsStabilityRow');
     if(!el.closest('[hidden]'))el.scrollIntoView({block:'center'})
   }
 });
 window.addEventListener('stage-safety',()=>{updateQuick();draw()});
 open.onclick=()=>showConnections();
 panel.onclose=()=>{
   ++scan;scanning=false;
   dismiss();
   clearShot();
   if(welcoming){
     try{sessionStorage.setItem(welcomeKey,'done')}catch{}
     welcoming=false
   }
   password.value='';unsub?.();unsub=null;editingPort=false;
 };
 by('liveDone').onclick=()=>panel.close();
 by('vtsFit').onclick=()=>act('fitFullBody');
 by('vtsManage').onclick=()=>act('allowVtsChanges');
 by('vtsRecover').onclick=()=>act('restoreWindow');
 if(by('vtsDiscard'))by('vtsDiscard').onclick=()=>act('discardRecovery');
 for(const [id,action] of Object.entries({launchGpu:'launchGpu',vtsRestore:'restoreWindow',
    obsDisconnect:'disconnectObs',obsCreate:'createScene',obsEnter:'enterStage',obsReturn:'returnScene'})){
   by(id).onclick=()=>act(action)
 }
 by('vtsQuality').onchange=e=>act(state.consent?.vts===true?'setQuality':'setPreferredQuality',e.target.value);
 by('vtsAuto').onchange=e=>act('setAuto',e.target.checked);
 by('vtsStability').onchange=e=>{
   if(state.native&&state.stability)act('setStability',e.target.checked)
 };
 by('vtsNaturalChat').onchange=e=>{
   if(state.native&&state.stability?.enabled)act('setNaturalChat',e.target.checked)
 };
 by('vtsStabilityRetry').onclick=()=>{
   if(state.native&&state.stability?.enabled&&state.stability.canRetry)act('retryStability')
 };
 port.oninput=()=>{editingPort=true};
 by('obsConnect').onclick=()=>{
   if(!port.reportValidity())return;
   const input={port:port.valueAsNumber,password:password.value};
   password.value='';
   act('connectObs',input)
 };
 by('obsLogin').onkeydown=e=>{
   if(e.key==='Enter'&&!e.isComposing){e.preventDefault();by('obsConnect').click()}
 };
 // One button beside the program picture. It names the scene it goes to, so a
 // second confirmation is not needed on air.
 const home=by('homeScene');
 let homeError='',homePending=false,homeLocked=false;
 function syncHome(next){
   const {native,busy,away,error,obs={}}=next,back=!!obs.canReturn;
   const alone=!!obs.parked&&!obs.connected;
   const usable=alone||!!obs.connected&&(back||obs.canEnter&&(obs.output||obs.parked));
   home.hidden=!native||!usable&&!(busy&&away!=='off');
   homeLocked=!!busy||!usable;
   home.disabled=homePending||homeLocked;
   home.dataset.action=back?'returnScene':'enterStage';
   put('homeScene',busy&&away!=='off'?'切場中…':alone?'角色回到舞台':back?'回到「'+obs.previous+'」':'切到舞台');
   home.title=alone?'OBS 控制已中斷。先在 OBS 切到舞台，再讓角色出場。':
     back?'角色先淡出，再切到你的 OBS 場景':'OBS 切到舞台，角色再出場';
   // The panel already shows errors. With it closed they would go unseen.
   if(error&&error!==homeError&&!panel.open)window.notice?.(error);
   homeError=error||''
 }
 home.onclick=async()=>{
   if(home.disabled)return;
   homePending=home.disabled=true;homeError='';
   try{
     await bridge()?.[home.dataset.action]?.()
   }catch{
     window.notice?.('無法完成操作，請確認本機直播服務後重試。')
   }finally{
     homePending=false;
     home.disabled=homeLocked
   }
 };
 bridge()?.subscribe?.(syncHome);
 const syncChat=()=>{
   const camera=window.TalkCamera,active=!!camera?.active,settings=camera?.settings;
   for(const button of [chat,by('talkToggle')]){
     button.disabled=!window.ready||!camera;
     button.setAttribute('aria-pressed',String(active));
     button.title=active?'恢復原有鏡頭與演出設定':'切換為聊天鏡頭與柔光，保留播放狀態';
     put(button.id,active?'回到演出':'聊天模式')
   }
   put('talkState',chat.disabled?'等待舞台就緒':active?'聊天中':'演出模式');
   if(settings){
     by('talkFrame').value=settings.frame;
     by('talkPosition').value=settings.position;
     by('talkTransition').value=settings.transition;
     by('talkSize').value=settings.size;by('talkSizeValue').value=settings.size+'%';
     by('talkLift').value=settings.lift;by('talkLiftValue').value=(settings.lift>0?'+':'')+settings.lift;
     // Desk-wide quick tweaks win. Show what is really on air, and say why.
     const {steady,lessFx}=quickTweaks,motion=by('talkMotion'),light=by('talkLight');
     motion.value=settings.motion&&!steady?'move':'still';motion.options[0].disabled=steady;
     light.value=lessFx&&settings.light==='drift'?'soft':settings.light;light.options[0].disabled=lessFx;
     by('talkHeld').hidden=!steady&&!lessFx;
     put('talkHeld',steady&&lessFx?'已啟用「鏡頭穩一點」和「少一點特效」，鏡頭與燈光維持固定。':
       steady?'已啟用「鏡頭穩一點」，鏡頭維持固定。':lessFx?'已啟用「少一點特效」，燈光維持固定。':'');
     by('talkHideLyrics').checked=settings.hideLyrics;
     by('talkAuto').checked=settings.auto
   }
 };
 chat.onclick=by('talkToggle').onclick=()=>{window.TalkCamera?.toggle();syncChat()};
 for(const [id,key] of Object.entries({talkFrame:'frame',talkPosition:'position',talkLight:'light',talkTransition:'transition',talkHideLyrics:'hideLyrics',talkAuto:'auto'})){
   by(id).onchange=({target:input})=>{
     window.TalkCamera?.configure({[key]:input.type==='checkbox'?input.checked:input.value});
     syncChat()
   }
 }
 by('talkMotion').onchange=({target})=>{window.TalkCamera?.configure({motion:target.value==='move'});syncChat()};
 for(const [id,key,original] of [['talkSize','size',100],['talkLift','lift',0]]){
   by(id).oninput=({target})=>{window.TalkCamera?.configure({[key]:+target.value});syncChat()};
   by(id).ondblclick=()=>{window.TalkCamera?.configure({[key]:original});syncChat()}
 }
 window.addEventListener('stage-ready',syncChat,{once:true});
 window.addEventListener('talk-camera-change',syncChat);
 syncChat();
 if(window.StageHost?.active&&bridge()?.getState()?.native){
   let reviewed=false;
   try{reviewed=sessionStorage.getItem(welcomeKey)==='done'}catch{}
   if(!reviewed)showConnections(true)
 }
})();
