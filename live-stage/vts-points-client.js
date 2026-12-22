'use strict';
// DenchiSoft/VTubeStudio: README.md, Events/README.md and Files/ErrorID.cs.
// This adapter reads the main model only. It never writes parameters or invokes hotkeys.
(function(root){
 const identity={pluginName:'聲嶼 Live Stage',pluginDeveloper:'Elitesand Pro'};
 const tracking='ArtMeshTrackingEvent',clicked='ModelClickedEvent',loaded='ModelLoadedEvent';
 const reasons={
   1:'請在 VTS 開啟外掛 API',8:'VTS 授權失效，請重新授權',9:'VTS 未允許此操作',
   50:'VTS 已拒絕授權',51:'VTS 正在等待其他授權，請稍後重試',
   100150:'追蹤點無效，請重新選取',100151:'VTS 不接受此追蹤頻率',
   timeout:'VTS 回應逾時',closed:'VTS 連線已中斷',invalid:'VTS 回應格式錯誤',
   denied:'請在 VTS 重新授權',offline:'無法連線，請確認 VTS 外掛 API 和連接埠',
   native:'未啟用眼位追蹤。請檢查 VTS 外掛 API 與授權後重試。'
 };
 const text=v=>typeof v==='string'?v:'';
 const id=v=>typeof v==='string'&&v.trim()&&v.length<=128;
 const same=(a,b)=>!!a&&!!b&&text(a).toLowerCase()===text(b).toLowerCase();
 const xy=p=>Number.isFinite(p?.x)&&Number.isFinite(p?.y);
 const clamp=n=>Math.max(0,Math.min(1,n));
 function coords(hit){
   if(!id(hit?.modelID)||!id(hit.artMeshID))return null;
   const {modelID,artMeshID,angle=0,size=1}=hit;
   if(!Number.isFinite(angle)||!Number.isFinite(size)||size<=0||size>10000)return null;
   const out={modelID,artMeshID,angle,size};
   let sum=0;
   for(let n=1;n<=3;n++){
     const v=hit['vertexID'+n],w=hit['vertexWeight'+n];
     if(!Number.isSafeInteger(v)||v<0||!Number.isFinite(w))return null;
     out['vertexID'+n]=v;out['vertexWeight'+n]=w;sum+=w
   }
   return Math.abs(sum-1)<=.01?out:null
 }
 function createVtsPointClient({onState,onClick,onFrame,storage,WebSocket=root.WebSocket}={}){
   if(storage===undefined)try{storage=root.localStorage}catch{}
   const blank={connected:false,authorized:false,supported:null,modelId:'',modelName:'',port:8001,status:'未連線'};
   let state={...blank},session=null,seq=0,listening=false,selected=[];
   const snapshot=()=>({...state});
   function update(patch){
     if(!Object.keys(patch).some(k=>patch[k]!==state[k]))return;
     state={...state,...patch};onState?.(snapshot())
   }
   function close(status){
     const s=session;session=null;
     if(s){
       s.rejectOpen?.('closed');
       for(const pending of s.pending.values())pending.fail('closed');
       if(s.native){
         s.unsubscribe?.();
         if(!s.resuming) Promise.resolve(s.native.eyeClose()).catch(()=>{});
       }else try{s.ws?.close()}catch{}
     }
     update({...blank,port:state.port,status})
   }
   function disconnect(){close('已中斷連線');return snapshot()}
   function forget(s){try{storage?.removeItem(s.key)}catch{}}
   function fail(s,code){
     if(session!==s)return;
     if(!s.native&&(code===8||code==='denied'))forget(s);
     close(reasons[code]||'VTS 連線失敗，請稍後重試')
   }
   function request(s,messageType,data){
     if(s.native){
       if(session!==s)return Promise.reject('closed');
       return s.native.eyeRequest(messageType,data).then(reply=>{
         if(session!==s)throw 'closed';
         if(!reply?.ok)throw reply?.code??'native';
         return reply.data||{}
       })
     }
     return new Promise((resolve,reject)=>{
       if(session!==s)return reject('closed');
       const requestID='StagePoint'+(++seq),payload={apiName:'VTubeStudioPublicAPI',apiVersion:'1.0',requestID,messageType,data};
       const finish=(fn,value)=>{clearTimeout(timer);s.pending.delete(requestID);fn(value)};
       const timer=setTimeout(()=>finish(reject,'timeout'),messageType==='AuthenticationTokenRequest'?90000:6000);
       s.pending.set(requestID,{response:messageType.replace(/Request$/,'Response'),
         ok:value=>finish(resolve,value),fail:code=>finish(reject,code)});
       try{s.ws.send(JSON.stringify(payload))}catch{finish(reject,'closed')}
     })
   }
   const subscribe=(s,eventName,subscribe,config={})=>request(s,'EventSubscriptionRequest',{eventName,subscribe,config});
   function status(modelId=state.modelId){
     if(state.supported===false)return '僅支援點選校準';
     return modelId?'已連線':'請在 VTS 載入模型'
   }
   // Multiple subscribe requests replace the previous configuration. Stop
   // delivering the old point set as soon as a replacement has been requested.
   async function bind(s,kind){
     if(!s?.ready||session!==s)return false;
     const mesh=kind===tracking;
     if(mesh&&state.supported!==true)return false;
     const items=mesh?selected.filter(p=>same(p.artMeshCoords.modelID,state.modelId)):[];
     const enabled=mesh?items.length>0:listening;
     const config=enabled?(mesh?{frequency:60,trackingPoints:items}:{onlyClicksOnModel:true}):{};
     const key=JSON.stringify([enabled,config]);
     if(s[kind]?.key===key)return s[kind].live;
     if(!enabled&&!s[kind])return true;
     const binding=s[kind]={key,live:false,ids:new Set(items.map(x=>x.trackingPointID))};
     try{
       const answer=await subscribe(s,kind,enabled,config);
       if(session!==s||s[kind]!==binding)return false;
       if(Array.isArray(answer.subscribedEvents)&&answer.subscribedEvents.includes(kind)!==enabled)throw 'invalid';
       binding.live=enabled;
       update({status:status()});
       return true
     }catch(code){
       if(session!==s||s[kind]!==binding)return false;
       if(code===8||code===1||code==='closed')fail(s,code);
       else{
         binding.key=null; // Keep the ability to retry even with the same config.
         if(mesh&&code===950)update({supported:false,status:'僅支援點選校準'});
         else update({status:reasons[code]||(mesh?'VTS 無法訂閱追蹤點':'VTS 無法接收點擊')})
       }
       return false
     }
   }
   function track(points={}){
     if(points==null)points={};
     const items=[];
     for(const [name,raw] of Object.entries(points)){
       if(raw==null)continue;
       const hit=coords(raw);
       if(!hit||!id(name)||items.length>=500){
         update({status:'追蹤點資料無效，請重新選取'});return Promise.resolve(false)
       }
       items.push({trackingPointID:name,artMeshCoords:hit,visualize:false})
     }
     selected=items;
     return bind(session,tracking)
   }
   function listen(on){listening=!!on;return bind(session,clicked)}
   function model(s,data){
     const modelId=data.modelLoaded?text(data.modelID):'';
     if(!data.modelLoaded&&data.modelID&&state.modelId&&!same(state.modelId,data.modelID))return;
     s.models++;
     const changed=!same(state.modelId,modelId);
     if(changed&&s[tracking])s[tracking].live=false;
     update({modelId,modelName:modelId?text(data.modelName):'',status:status(modelId)});
     if(changed&&s.ready)bind(s,tracking)
   }
   function receive(s,raw){
     if(s!==session)return;
     let msg;try{msg=s.native?raw:JSON.parse(raw)}catch{return}
     if(!msg||typeof msg!=='object')return;
     const {messageType:type,requestID,data}=msg;
     if(!data||typeof data!=='object')return;
     const pending=s.pending.get(requestID);
     if(type==='APIError'){
       if(pending)pending.fail(data.errorID);
       else if(data.errorID===8||data.errorID===1)fail(s,data.errorID);
       return
     }
     if(pending&&pending.response===type){pending.ok(data);return}
     if(!state.authorized)return;
     if(type===loaded){model(s,data);return}
     if(type===clicked&&listening&&s[clicked]?.live&&data.modelWasClicked!==false&&data.modelLoaded!==false&&
        same(state.modelId,data.loadedModelID)&&xy(data.clickPosition)){
       // Older VTS builds can report a usable click without a triangle.
       const meshes=Array.isArray(data.artMeshHits)?data.artMeshHits:[];
       const hits=meshes.filter(h=>same(state.modelId,h?.hitInfo?.modelID))
         .sort((a,b)=>a.artMeshOrder-b.artMeshOrder).map(h=>coords(h.hitInfo)).filter(Boolean);
       const size=xy(data.windowSize)?data.windowSize:{x:0,y:0};
       onClick?.({u:clamp((1+data.clickPosition.x)/2),v:clamp((1-data.clickPosition.y)/2),hits,width:size.x,height:size.y});
       return
     }
     const active=s[tracking];
     if(type!==tracking||!active?.live||!same(state.modelId,data.modelID)||data.modelLoaded===false||
        !Array.isArray(data.trackingPoints)||!xy(data.windowSize)||data.windowSize.x<=0||data.windowSize.y<=0)return;
     const points=Object.create(null);
     for(const point of data.trackingPoints){
       if(!active.ids.has(point?.trackingPointID)||!xy(point.position))continue;
       const u=(1+point.position.x)/2,v=(1-point.position.y)/2;
       points[point.trackingPointID]={u,v,visible:point.artMeshVisible!==false&&u>=0&&u<=1&&v>=0&&v<=1}
     }
     onFrame?.({modelId:state.modelId,points,width:data.windowSize.x,height:data.windowSize.y})
   }
   async function authorize(s,prompt){
     let token;
     try{token=storage?.getItem(s.key)}catch{}
     const verify=t=>request(s,'AuthenticationRequest',{...identity,authenticationToken:t});
     if(typeof token==='string'&&token&&token.length<=64){
       const answer=await verify(token);
       if(session!==s)throw 'closed';
       if(answer.authenticated===true)return;
       forget(s)
     }
     if(!prompt)throw 'denied';
     update({status:'請在 VTS 允許聲嶼 Live Stage'});
     token=(await request(s,'AuthenticationTokenRequest',identity)).authenticationToken;
     if(!token||typeof token!=='string'||token.length>64)throw 'invalid';
     if((await verify(token)).authenticated!==true)throw 'denied';
     if(session===s)try{storage?.setItem(s.key,token)}catch{}
   }
   function open(s,port){
     return new Promise((resolve,reject)=>{
       const timer=setTimeout(()=>s.rejectOpen('timeout'),5000);
       s.rejectOpen=code=>{clearTimeout(timer);reject(code)};
       try{s.ws=new WebSocket('ws://127.0.0.1:'+port)}catch{return s.rejectOpen('offline')}
       s.ws.onopen=()=>{clearTimeout(timer);s.rejectOpen=null;resolve()};
       s.ws.onmessage=e=>receive(s,e.data);
       s.ws.onclose=s.ws.onerror=()=>fail(s,state.connected?'closed':'offline')
     })
   }
   async function connect(port=8001,prompt=true){
     if(!prompt&&session)return snapshot();
     if(session)close('重新連線中');
     if(!/^\d{1,5}$/.test(String(port))||Number(port)<1||Number(port)>65535){
       update({status:'請輸入 1 至 65535 的連接埠'});return snapshot()
     }
     port=Number(port);
     if(port===8001&&root.StageGpu&&!root.StageGpu.eyeOpen){
       update({status:'請關閉並重開導播台，載入共用 VTS 授權後再啟用追蹤。'});
       return snapshot()
     }
     const native=port===8001&&root.StageGpu?.eyeOpen?root.StageGpu:null;
     const s=session={native,resuming:!prompt,key:'livepv.switcher.vts.auth.1.'+port,pending:new Map(),models:0,ready:false};
     update({...blank,port,status:'連線至 VTS…'});
     try{
       if(session!==s)return snapshot();
       if(native){
         // The desktop host owns the VTS identity and credential. Never
         // fall back to a second plug-in if the native request is refused.
         const opened=prompt?native.eyeOpen():native.eyeResume();
         const ok=await opened;
         if(session!==s)return snapshot();
         if(!ok){
           if(!prompt){close(blank.status);return snapshot()}
           throw 'native'
         }
         s.resuming=false;
         s.unsubscribe=native.onEye(msg=>{
           if(msg?.messageType==='closed')fail(s,'closed');
           else receive(s,msg)
         });
         update({connected:true});
       }else{
         await open(s,port);
         if(session!==s)return snapshot();
         update({connected:true,status:'驗證 VTS 授權…'});
         await authorize(s,prompt);
       }
       if(session!==s)return snapshot();
       update({authorized:true,status:'檢查追蹤點支援…'});
       // A named unsubscribe succeeds even when not subscribed. An unknown
       // event returns 950. Invalid configs and transport errors aren't evidence
       // for or against support, and a probe never enables visualizers.
       let supported=true;
       try{await subscribe(s,tracking,false)}
       catch(code){if(code!==950)throw code;supported=false}
       if(session!==s)return snapshot();
       update({supported});
       await subscribe(s,loaded,true);
       const revision=s.models;
       const current=await request(s,'CurrentModelRequest',{});
       if(session!==s)return snapshot();
       if(revision===s.models)model(s,current);
       s.ready=true;
       await Promise.all([bind(s,clicked),bind(s,tracking)])
     }catch(code){fail(s,code)}
     return snapshot()
   }
   return {connect,disconnect,track,listen}
 }
 if(typeof module==='object'&&module.exports)module.exports={createVtsPointClient};
 if(typeof window!=='undefined')window.createVtsPointClient=createVtsPointClient
})(typeof window!=='undefined'?window:globalThis);
