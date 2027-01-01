'use strict';
const {contextBridge,ipcRenderer,sharedTexture}=require('electron');
// A song reload creates another preload. An import still in flight after the
// retirement timeout must not match the first stream of the next document.
// This is a correlation tag, with room for an increment on each reconnect.
let enabled=false,streamId=Math.floor(Math.random()*2**52);
// More cameras on the same performer, each with a stream of its own.
const viewIds=new Map(['left','right','back'].map(view=>[view,null]));
let viewId=Math.floor(Math.random()*2**52);
// No generic log/IPC proxy. Neither renderer can forward a URL, console
// string, track, image or input object through this surface.
if(location.origin==='http://127.0.0.1:17420'&&['/index.html','/obs.html'].includes(location.pathname)){
  const allowed=new Set(['scene-start','scene-ready','scene-error','scene-black','scene-recovered','surface-replaced',
    'performer','render-stats','bridge-ready','bridge-error','receiver-error','pgm-error','monitor-error']);
  function report(event,data={}){
    if(!allowed.has(event)||!data)return;
    if(event==='monitor-error'){
      if(location.pathname!=='/index.html'||!['pvw','multiview'].includes(data.target)||
         !['unavailable','render-failed'].includes(data.reason))return;
      ipcRenderer.send('stage-diagnostic',event,{target:data.target,reason:data.reason});return
    }
    const out={};
    for(const k of ['scene','reason','status','mode'])if(typeof data[k]==='string'&&/^[a-z-]{1,24}$/.test(data[k]))out[k]=data[k];
    for(const k of ['width','height','fps','spoutFps','ageMs','gpuSeq','packets','rejected','received','submitted','acked',
      'full','busy','outstanding','deferred','maxRenderMs','maxGapMs','elapsedMs','dropped']){
      if(Number.isFinite(data[k]))out[k]=data[k];
    }
    if(typeof data.ready==='boolean')out.ready=data.ready;
    ipcRenderer.send('stage-diagnostic',event,out);
  }
  contextBridge.exposeInMainWorld('StageDiagnostics',{report});
  // Capture on the document, so a replacement WebGL canvas is covered too.
  for(const type of ['webglcontextlost','webglcontextrestored']){
    document.addEventListener(type,e=>{
      if(e.target?.id==='stage')ipcRenderer.send('stage-diagnostic',type==='webglcontextlost'?'surface-lost':'surface-restored',{});
    },true);
  }
  window.addEventListener('stage-surface-replaced',()=>report('surface-replaced'));
  window.addEventListener('error',e=>ipcRenderer.send('stage-diagnostic','renderer-error',
    {reason:e.target===window?'uncaught':'resource',line:e.lineno}),true);
  window.addEventListener('unhandledrejection',()=>ipcRenderer.send('stage-diagnostic','renderer-error',{reason:'rejection'}));
}
if(location.origin==='http://127.0.0.1:17420' && location.pathname==='/index.html'){
  // A long drag can outlive Chromium's transient activation. A trusted
  // release grants just one short-lived seek, never another control.
  let pointer=null,seekUntil=0;
  window.addEventListener('pointerdown',e=>{
    if(!e.isTrusted)return;
    const slider=e.target?.id==='seek'||e.target?.closest?.('#tlSheet [data-track="ruler"],#tlSheet [data-track="wave"]');
    pointer=e.button===0&&e.isPrimary&&slider?e.pointerId:null;seekUntil=0;
  },true);
  window.addEventListener('pointerup',e=>{
    if(e.isTrusted&&e.pointerId===pointer){pointer=null;seekUntil=performance.now()+450}
  },true);
  for(const type of ['pointercancel','blur'])window.addEventListener(type,()=>{pointer=null;seekUntil=0});
  if(!sharedTexture)ipcRenderer.send('stage-diagnostic','receiver-error',{reason:'unavailable'});
  else{
    sharedTexture.setSharedTextureReceiver(async ({importedSharedTexture:tex},meta)=>{
      let frame;
      try{
        const extra=meta?.view!==undefined;
        if(extra?!Number.isSafeInteger(meta.streamId)||meta.streamId!==viewIds.get(meta.view):!enabled||meta?.streamId!==streamId)return;
        frame=tex.getVideoFrame();
        window.postMessage({...meta,type:extra?'elitesand-view-frame':'elitesand-gpu-frame',frame},location.origin,[frame]);
      }catch(e){frame?.close();ipcRenderer.send('stage-diagnostic','receiver-error',{reason:'import'})}
      finally{tex.release()}
    });
    let inheritedBlack=false;
    contextBridge.exposeInMainWorld('StageGpu',{
      // The private desktop document allows only same-origin child frames.
      externalKeyPages:false,
      eyeOpen(){
        if(!navigator.userActivation?.isActive)return Promise.resolve(false);
        return ipcRenderer.invoke('stage-eye','open');
      },
      eyeResume(){return ipcRenderer.invoke('stage-eye','resume')},
      eyeClose(){return ipcRenderer.invoke('stage-eye','close')},
      eyeRequest(type,data){
        if(type!=='CurrentModelRequest'&&type!=='EventSubscriptionRequest')
          return Promise.resolve({ok:false,code:'invalid'});
        return ipcRenderer.invoke('stage-eye','request',type,data);
      },
      onEye(fn){
        if(typeof fn!=='function')return;
        const receive=(_,message)=>fn(message);
        ipcRenderer.on('stage-eye-event',receive);
        return ()=>{ipcRenderer.removeListener('stage-eye-event',receive)};
      },
      reportPreview(value){ipcRenderer.send('stage-preview',value)},
      onPlayback(fn){
        if(typeof fn!=='function')return;
        ipcRenderer.on('stage-playback',(_,packet)=>{
          if(packet?.type==='manual-black-handoff'){inheritedBlack=true;return}
          fn(packet);
        });
        ipcRenderer.send('stage-listening');
      },
      // Another track revision can arrive before desk.js consumes the first handoff.
      manualBlackHandoff(consume=false){const hold=inheritedBlack;if(consume===true)inheritedBlack=false;return hold},
      reloadInBlack(){return ipcRenderer.invoke('stage-track-reload-black')},
      transport(action,seconds,version){
        if(action==='seek'){
          if((!navigator.userActivation?.isActive&&!(seekUntil>performance.now()))||
              !Number.isFinite(seconds)||seconds<0||seconds>86400||typeof version!=='string'||version.length>64)
            return Promise.resolve({ok:false,action,error:'主控台尚未就緒。'});
          seekUntil=0;
          return ipcRenderer.invoke('stage-transport',action,seconds,version);
        }
        if(!['play','pause','select'].includes(action)||!navigator.userActivation?.isActive)
          return Promise.resolve({ok:false,action,error:'請直接點選操作按鈕。'});
        return ipcRenderer.invoke('stage-transport',action);
      },
      control(action,arg){
        if(action!=='state'&&!navigator.userActivation.isActive)return Promise.reject(Error('User action required'));
        return ipcRenderer.invoke('stage-controls',action,arg);
      },
      // The automatic signal cannot invoke any general privileged command.
      roleView(mode,width,height,safe,manual,planted){
        if(!['off','chat','show'].includes(mode))return;
        ipcRenderer.send('stage-role-view',mode,width,height,safe===true,manual===true,planted===true);
      },
      onRole(fn){
        if(typeof fn==='function')ipcRenderer.on('stage-role-state',(_,view)=>fn(view));
      },
      // The host owns this state. A page can only report that its picture is ready.
      onAway(fn){
        if(typeof fn==='function')ipcRenderer.on('stage-away',(_,mode,token)=>fn(mode,token));
      },
      awayReady(token,wipe){if(Number.isSafeInteger(token))ipcRenderer.send('stage-away-ready',token,wipe===true)},
      holdInput(hold){return ipcRenderer.invoke('stage-gpu-hold',hold===true,streamId)},
      retireInput(){
        enabled=false;
        return ipcRenderer.invoke('stage-gpu-retire',streamId);
      },
      listSenders(){return ipcRenderer.invoke('stage-gpu-senders')},
      safetyAttention(on){ipcRenderer.send('stage-attention',on===true)},
      // Another camera on a 3D performer: left, right or back. No name turns it off.
      receiveView(view,name,alphaMode='auto'){
        if(!viewIds.has(view))return null;
        const id=typeof name==='string'&&name?++viewId:null;
        viewIds.set(view,id);
        ipcRenderer.send('stage-view-enable',view,id,name,alphaMode);
        return id;
      },
      paceView(view,live){if(viewIds.has(view))ipcRenderer.send('stage-view-pace',view,live===true)},
      receive(value,name='VTubeStudioSpout',alphaMode='auto'){
        enabled=value===true;
        // Imports and postMessage can outlive a disconnect or a lost context.
        if(enabled)streamId++;
        if(enabled&&(name!=='VTubeStudioSpout'||alphaMode!=='auto'))
          ipcRenderer.send('stage-gpu-enable',true,streamId,name,alphaMode);
        else ipcRenderer.send('stage-gpu-enable',enabled,streamId);
        return streamId;
      }
    });
  }
}
if(location.origin==='http://127.0.0.1:17420'){
 ipcRenderer.on('stage-port',e=>window.postMessage('stage-port',location.origin,e.ports));
 ipcRenderer.on('stage-capture-port',e=>window.postMessage('stage-capture-port',location.origin,e.ports));
}
