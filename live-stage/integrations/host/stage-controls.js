'use strict';
// The page only holds the public view model. Privileged operations are
// available to the sandboxed desk preload, never to the OBS overlay.
(() => {
  const host=window.StageGpu?.control, native=typeof host==='function';
  const listeners=new Set();
  let current={native,busy:false,away:'off',error:'',consent:{vts:false},
    framing:{phase:'idle',status:'等待 VTS 角色',canRetry:false},
    stability:{authorized:false,reused:false,enabled:false,naturalChat:true,active:false,canRetry:false,epoch:0,phase:'off',status:native?'連接導播台中':'請使用 GPU 導播台'},
    vts:{preset:'original',preferredPreset:'auto',auto:true,canRestore:false,canDiscard:false,width:0,height:0,ready:false,fps:0},
    obs:{scenes:[],currentId:'',connected:false,output:false,receiving:false,captureWindow:false,scene:'',previous:'',stage:'聲嶼 Live Stage',
         exists:false,canReturn:false,canEnter:false,target:'',port:4455,status:'未連線'}};
  const getState=()=>({...current,consent:{...current.consent},framing:{...current.framing},stability:{...current.stability},vts:{...current.vts},obs:{...current.obs,scenes:current.obs.scenes.map(s=>({...s}))}});
  function update(patch) {
    const before=JSON.stringify(current);
    current={...current,...patch};
    if(patch.away&&native)follow(patch.away);
    const p=window.PerformerSource?.getState?.();
    if(patch.stability&&native)window.PerformerSource?.setStageStability?.(current.stability.active,current.stability.epoch);
    const live=p?.mode==='spout'&&p.ready&&p.received>0&&p.frameAgeMs<2000;
    current.vts={...current.vts,ready:!!live,width:live?p.sourceWidth||p.srcW:0,height:live?p.srcH:0,
      fps:live?Math.round(p.spoutFps||0):0};
    if(before!==JSON.stringify(current))for(const fn of listeners){
      try{fn(getState())}catch(e){console.warn('Live Stage settings',e.message)}
    }
    return getState();
  }
  let generation=0,polling=false,first;
  async function poll(){
    if((current.busy&&!current.resizing)||polling)return;
    if(!native){update({});return}
    const n=generation;
    polling=true;
    try{
      const state=await host('state');
      if(n===generation)update({...state,busy:!!state.resizing});
    }catch{if(n===generation)update({busy:false,resizing:false,error:'導播台連線中斷，請重新開啟。'})}
    finally{polling=false}
  }
  async function call(key,arg){
    if(current.busy)return getState();
    if(!native)return update({error:'請先開啟 GPU 導播台。'});
    generation++;
    update({busy:true,error:''});
    try{return update({...await host(key,arg),busy:false})}
    catch{return update({busy:false,error:'操作未完成，請檢查 GPU 導播台。'})}
  }
  async function launchGpu(){
    if(native||current.busy)return getState();
    if(location.origin!=='http://127.0.0.1:17420')
      return update({error:'請從 Elitesand Pro 的 Live Stage 開啟 GPU 導播台。'});
    if(!navigator.userActivation?.isActive)
      return update({error:'請按「開啟 GPU 導播台」。'});
    if(!window.StageHost?.active&&typeof audio!=='undefined'&&!audio.paused)
      return update({error:'請先暫停網頁播放，避免重複出聲。'});
    update({busy:true,error:''});
    try{
      const q=new URLSearchParams(location.search), p=new URLSearchParams();
      p.set('mode',typeof view==='string'?view:q.get('mode')||'basic');
      if(window.StageHost?.active)p.set('host','1');
      else if(q.get('id'))p.set('id',q.get('id'));
      else throw Error('請先保存目前的本機歌曲，並在 GPU 導播台重新開啟。');
      const r=await fetch('/gpu-launch?'+p,{method:'POST',headers:{'X-Stage-Launch':'desk-v1'},signal:AbortSignal.timeout(23000)});
      if(!r.ok)throw Error(r.status===409?'GPU 導播台已開啟或正在啟動。':'GPU 導播台啟動失敗，請檢查本機試台。');
      return update({busy:false});
    }catch(e){return update({busy:false,error:e.name==='TimeoutError'?'仍在等候 GPU 導播台，請確認視窗狀態。':e.message})}
  }
  window.StageControls=Object.freeze({
    scaleChanged:()=>current.stability.scaleChanged===true,
    getState,subscribe(fn){listeners.add(fn);fn(getState());return ()=>listeners.delete(fn)},
    // Clear the previous signal even if the next sender has identical size and FPS.
    resetInputSignal:()=>update({vts:{...current.vts,inputIssue:''}}),
    startOutput:()=>call('startOutput'),openCaptureWindow:()=>call('openCapture'),closeCaptureWindow:()=>call('closeCapture'),allowVtsChanges:()=>call('allowVtsChanges'),
    setStability:value=>call('stability',value),setNaturalChat:value=>call('naturalChat',value),
    retryStability:()=>call('retryStability'),fitFullBody:()=>call('fitFullBody'),
    launchGpu,setQuality:v=>call('quality',v),setPreferredQuality:v=>call('preferredQuality',v),setAuto:v=>call('auto',v),
    restoreWindow:()=>call('restore'),discardRecovery:()=>call('discardRecovery'),connectObs:o=>call('connect',o),
    disconnectObs:()=>call('disconnect'),createScene:()=>call('create'),addToScene:id=>call('add',id),
    enterStage:()=>call('enter'),returnScene:()=>call('return'),
    // The first picture must already know whether the performer is away.
    async settled(){
      if(!native)return;
      await Promise.race([first,new Promise(r=>setTimeout(r,2000))]);
      follow(current.away)
    }
  });
  // TalkCamera is the only authority for show/chat transitions. Its event
  // also fires on composition changes. A repeated mode must not reset a lock.
  const sendView=()=>{
    const source=window.PerformerSource, p=source?.getState?.();
    const live=window.ready&&window.TalkCamera&&p?.ready&&p.mode==='spout'&&p.sender==='VTubeStudioSpout'&&
      p.gpuSeq>0&&p.frameAgeMs<1300&&p.alphaStatus==='transparent';
    const b=p?.bounds;
    const visible=!!(live&&b?.found&&!b.placeholder&&b.topV>=.01&&b.footV<=.99&&b.heightFrac>=.35&&!p.calibration?.uncertain);
    window.StageGpu?.roleView?.(live?(window.TalkCamera.chatting?'chat':'show'):'off',live?p.srcW:0,live?p.srcH:0,
       visible,!!p?.calibration?.locked,!!p?.calibration?.planted);
    if(live&&current.stability.active)source.setStageStability?.(true,current.stability.epoch);
    // No request has this number. It only tells the host whether an animated wipe is set.
    window.StageGpu.awayReady?.(-1,window.TalkCamera?.wipe===true);
  };
  let heartbeat;
  if(native&&window.StageGpu.roleView){
    window.StageGpu.onRole?.(stability=>update({stability}));
    window.addEventListener('talk-camera-change',sendView);
    window.addEventListener('stage-ready',sendView);
    heartbeat=setInterval(sendView,330);
  }
  // The performer leaves and returns under the host's direction. A song change
  // reloads this page, so the polled state restores an empty stage as well.
  function follow(mode){window.TalkCamera?.vacate?.(mode)}
  if(native&&window.StageGpu.onAway){
    let awayRequest=0;
    window.StageGpu.onAway((mode,token,change)=>{
      if(mode==='empty'&&change==='park')window.StageSafety?.parkFraming?.();
      if(mode==='off')window.StageSafety?.finishFraming?.(change==='resume');
      const request=++awayRequest;
      current={...current,away:mode};
      follow(mode);
      const started=performance.now();
      const ready=camera=>window.ready&&camera&&camera.away===mode&&
        (bus.frozen||(!camera.dissolve&&camera.awayPainted));
      const check=()=>{
        if(request!==awayRequest||performance.now()-started>4500)return;
        const camera=window.TalkCamera;
        // A frozen program already hides the change. Otherwise require the final
        // renderer picture, not just an animation timer that can expire while held.
        if(ready(camera))return setTimeout(()=>{
          if(request!==awayRequest)return;
          const latest=window.TalkCamera;
          if(ready(latest))window.StageGpu.awayReady(token,latest.wipe===true);
          else check()
        },120);
        if(window.ready&&camera?.away!==mode)follow(mode);
        setTimeout(check,50)
      };
      check()
    });
    window.addEventListener('stage-ready',()=>{if(current.away)follow(current.away)});
  }
  const timer=setInterval(poll,800);
  window.addEventListener('pagehide',()=>{clearInterval(timer);clearInterval(heartbeat);window.StageGpu?.roleView?.('off',0,0,false,false,false);listeners.clear()},{once:true});
  first=poll();
})();
