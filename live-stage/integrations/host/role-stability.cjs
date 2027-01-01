'use strict';
// VTS public API, scoped to the local GPU desk. A plugin-owned input expires
// when we stop sending it. Never write model settings or move the VTS model.
const {WebSocket}=require('ws');
const fs=require('node:fs'),path=require('node:path');
const identity={pluginName:'聲嶼 Live Stage 穩定',pluginDeveloper:'Elitesand Pro'};
const validToken=t=>typeof t==='string'&&t.length>0&&t.length<=128;
function configureProfile(app){
 // Keep authorization independent of test artifacts and use a separate
 // in-memory Chromium partition for all benchmark windows.
 const dir=path.join(app.getPath('appData'),'Elitesand Live Stage','desktop');
 fs.mkdirSync(dir,{recursive:true});
 app.setPath('userData',dir);
 app.setPath('sessionData',dir);
}
function settings(app,safeStorage,qa=false,shareAuth=!qa){
 const dir=path.join(app.getPath('appData'),'Elitesand Live Stage');
 const file=path.join(dir,'stability-v1.json');
 let data={};
 if(!qa||shareAuth)try{const obj=JSON.parse(fs.readFileSync(file,'utf8'));if(obj&&typeof obj==='object')data=obj}catch{}
 function write(next){
   fs.mkdirSync(dir,{recursive:true});
   fs.writeFileSync(file+'.tmp',JSON.stringify(next),{mode:0o600});
   fs.renameSync(file+'.tmp',file);
   data=next;
 }
 return {
  enabled:qa||data.enabled!==false,naturalChat:qa||data.naturalChat!==false,
  set(key,value){if(!qa)write({...data,[key]:value})},
  readToken(){
   try{
    if(shareAuth&&typeof data.access==='string'&&safeStorage.isEncryptionAvailable()){
     const t=safeStorage.decryptString(Buffer.from(data.access,'base64'));
     if(validToken(t))return t;
    }
   }catch{}
   return null;
  },
  saveToken(t){
   if(!shareAuth)return;
   try{
    if(t===null)write({...data,access:undefined});
    else if(validToken(t)&&safeStorage.isEncryptionAvailable()&&t!==this.readToken())
     write({...data,access:safeStorage.encryptString(t).toString('base64')});
   }catch{} // Leave the token in memory if Windows storage is unavailable.
  }
 };
}

function connect({onEvent,onClose}={}){
 const ws=new WebSocket('ws://127.0.0.1:8001',{handshakeTimeout:2200,maxPayload:onEvent?512*1024:65536,perMessageDeflate:false,followRedirects:false});
 let serial=0;
 const pending=new Map();
 function drop(){
  for(const p of pending.values())p.finish(Error('offline'));
 }
 const ready=new Promise((ok,fail)=>{
  ws.once('open',ok);ws.once('error',fail);ws.once('close',()=>fail(Error('offline')));
 });
 ws.on('error',drop);
 ws.once('close',()=>{drop();onClose?.()});
 ws.on('message',raw=>{
  let msg;
  try{msg=JSON.parse(raw)}catch{return}
  if(msg?.apiName!=='VTubeStudioPublicAPI'||msg.apiVersion!=='1.0')return;
  if(eyeEvents.has(msg.messageType)){onEvent?.(msg.messageType,msg.data);return}
  const req=pending.get(msg.requestID);
  if(!req)return;
  if(msg.messageType!==req.expected)return req.finish(Object.assign(Error('api'),{code:msg.data?.errorID}));
  req.finish(null,msg.data||{});
 });
 function ask(messageType,data={}){
  if(ws.readyState!==WebSocket.OPEN)return Promise.reject(Error('offline'));
  return new Promise((resolve,reject)=>{
   const requestID='stageRole'+(++serial);
   const timer=setTimeout(()=>finish(Error('timeout')),messageType==='AuthenticationTokenRequest'?100000:1800);
   function finish(err,value){
    clearTimeout(timer);pending.delete(requestID);
    if(err)reject(err);else resolve(value);
   }
   pending.set(requestID,{finish,expected:messageType.replace(/Request$/,'Response')});
   try{ws.send(JSON.stringify({apiName:'VTubeStudioPublicAPI',apiVersion:'1.0',messageType,requestID,data}),err=>{if(err)finish(err)})}
   catch(e){finish(e)}
  });
 }
 return {ready,ask,close(){drop();ws.terminate()}};
}

// Eye calibration is read-only. Rebuild messages on both sides of the
// VTS socket; never forward generic API data, model paths or credentials.
const clicked='ModelClickedEvent',loaded='ModelLoadedEvent',tracked='ArtMeshTrackingEvent';
const eyeEvents=new Set([clicked,loaded,tracked]);
const name=v=>typeof v==='string'&&v.length<=128&&v.trim()?v:undefined;
const xy=p=>Number.isFinite(p?.x)&&Number.isFinite(p?.y)?{x:p.x,y:p.y}:undefined;
function triangle(p){
 if(!name(p?.modelID)||!name(p.artMeshID))return;
 const {modelID,artMeshID,angle=0,size=1}=p;
 if(!Number.isFinite(angle)||!Number.isFinite(size)||size<=0||size>10000)return;
 const hit={modelID,artMeshID,angle,size};
 let sum=0;
 for(let i=1;i<=3;i++){
  const v=p['vertexID'+i],w=p['vertexWeight'+i];
  if(!Number.isSafeInteger(v)||v<0||!Number.isFinite(w))return;
  hit['vertexID'+i]=v;hit['vertexWeight'+i]=w;sum+=w;
 }
 if(Math.abs(sum-1)<=.01)return hit;
}
function eyeQuery(type,data){
 if(type==='CurrentModelRequest')return {};
 if(type!=='EventSubscriptionRequest'||!eyeEvents.has(data?.eventName)||typeof data.subscribe!=='boolean')return;
 const {eventName,subscribe}=data,config={};
 if(subscribe&&eventName===clicked)config.onlyClicksOnModel=true;
 if(subscribe&&eventName===tracked){
  const points=data.config?.trackingPoints;
  if(!Array.isArray(points)||!points.length||points.length>500||data.config.frequency!==60)return;
  config.frequency=60;
  config.trackingPoints=[];
  for(const item of points){
   const trackingPointID=name(item?.trackingPointID),artMeshCoords=triangle(item?.artMeshCoords);
   if(!trackingPointID||!artMeshCoords)return;
   config.trackingPoints.push({trackingPointID,artMeshCoords,visualize:false});
  }
 }
 return {eventName,subscribe,config};
}
function eyeData(type,d){
 if(!d||typeof d!=='object')return {};
 if(type==='EventSubscriptionRequest')return Array.isArray(d.subscribedEvents)?
  {subscribedEvents:d.subscribedEvents.filter(e=>eyeEvents.has(e))}:{};
 if(type===loaded||type==='CurrentModelRequest')
  return {modelLoaded:d.modelLoaded===true,modelID:name(d.modelID),modelName:name(d.modelName)};
 const base={windowSize:xy(d.windowSize),modelLoaded:d.modelLoaded!==false};
 if(type===clicked){
  const artMeshHits=[];
  if(Array.isArray(d.artMeshHits))for(const mesh of d.artMeshHits){
   const hitInfo=triangle(mesh?.hitInfo);
   if(hitInfo)artMeshHits.push({hitInfo,artMeshOrder:Number.isFinite(mesh.artMeshOrder)?mesh.artMeshOrder:0});
  }
  return {...base,loadedModelID:name(d.loadedModelID),modelWasClicked:d.modelWasClicked!==false,
    clickPosition:xy(d.clickPosition),artMeshHits};
 }
 const trackingPoints=[];
 if(Array.isArray(d.trackingPoints))for(const p of d.trackingPoints){
  const trackingPointID=name(p?.trackingPointID),position=xy(p?.position);
  if(trackingPointID&&position)trackingPoints.push({trackingPointID,position,artMeshVisible:p.artMeshVisible!==false});
 }
 return {...base,modelID:name(d.modelID),trackingPoints};
}
class EyeSession{
 constructor(role){this.role=role;this.session=null}
 close(){
  const s=this.session;
  this.session=null;
  s?.api?.close();
 }
 // A song reload can reattach to a live subscription, never start one.
 detach(){
  if(this.session?.ready)this.session.send=null;
  else this.close();
 }
 resume(send){
  if(!this.session?.ready)return false;
  this.session.send=send;
  return true;
 }
 async open(send){
  const role=this.role;
  if(role.closed)return false;
  if(this.resume(send))return true;
  if(this.session)return this.session.opening;
  const s=this.session={send,ready:false,pending:0};
  const current=()=>this.session===s&&!role.closed;
  const lost=()=>{
   if(!current())return;
   this.session=null;
   if(s.ready)s.send?.({messageType:'closed'});
  };
  s.opening=(async()=>{
   try{
    s.api=role.open({onClose:lost,onEvent:(messageType,data)=>{
     if(current()&&s.ready&&s.send&&eyeEvents.has(messageType))
      s.send({messageType,data:eyeData(messageType,data)});
    }});
    await s.api.ready;
    if(!current()||!await role.authenticate(s.api,true,current)||!current())return false;
    s.ready=true;
    if(role.blocked&&role.reason==='denied'&&role.enabled)role.retry();
    else role.publish(role.phase);
    return true;
   }catch{return false}
   finally{if(current()&&!s.ready)this.close()}
  })();
  return s.opening;
 }
 async request(type,data){
  const s=this.session;
  if(!s?.ready||!s.send)return {ok:false,code:'closed'};
  const query=eyeQuery(type,data);
  if(!query||s.pending>=12)return {ok:false,code:'invalid'};
  s.pending++;
  try{
   const reply=await s.api.ask(type,query);
   if(s!==this.session||!s.send)return {ok:false,code:'closed'};
   return {ok:true,data:eyeData(type,reply)};
  }catch(e){
   const code=Number.isInteger(e.code)?e.code:e.message==='timeout'?'timeout':'closed';
   if(s===this.session&&(code===8||code===1||code==='closed')){
    this.close();s.send?.({messageType:'closed'});
   }
   return {ok:false,code};
  }finally{s.pending--}
 }
}

const labels={
 off:'穩定已關閉',source:'等待 VTS 角色',connecting:'連接 VTS API 中',authorize:'請在 VTS 允許「聲嶼 Live Stage 穩定」',
 denied:'請在 VTS 允許外掛後重試',offline:'請確認 VTS API 已開啟，正自動重連',
 chat:'聊天中，使用自然縮放',face:'等待臉部追蹤',model:'等待 VTS 模型',
 sampling:'正在校準距離與腳底',framing:'請讓頭頂及腳底留有空間',manual:'距離已固定，沿用手動定位',
 fixed:'已固定距離及校準腳底',settling:'已固定距離，正在校準腳底',
 conflict:'距離控制未生效，請確認其他 VTS 外掛後重試',unsupported:'目前無法讀取 VTS 前後距離',
 release:'交還臉捕控制中',home:'已還原，回到舞台後再穩定'
};
class RoleStability{
 constructor({prefs,open=connect,now=Date.now,notify=()=>{},telemetry,disabled=false,auto=true}){
  this.prefs=prefs;this.open=open;this.now=now;this.notify=notify;this.telemetry=telemetry;
  this.enabled=!disabled&&prefs.enabled;this.naturalChat=prefs.naturalChat;
  this.phase=this.enabled?'source':'off';this.epoch=0;this.revision=0;
  this.eyes=new EyeSession(this);
  this.socket=null;this.token=prefs.readToken();this.prompted=false;this.authorized=false;
  this.active=false;this.lastWrite=-Infinity;this.nextTry=0;this.releaseAt=0;
  this.view={mode:'off'};this.paused=false;this.pending=false;this.closed=false;this.blocked=false;
  this.history=[];this.retryDelay=1000;this.model='';this.misses=0;
  if(auto){this.timer=setInterval(()=>this.tick(),220);this.timer.unref?.()}
 }
 state(){
  return {enabled:this.enabled,naturalChat:this.naturalChat,phase:this.phase,status:labels[this.phase],
   hasGrant:!!this.token,authorized:this.authorized,reused:this.authorized&&!this.prompted,
   active:this.active,epoch:this.epoch,scaleChanged:!!this.scaleChanged,canRetry:this.enabled&&(this.blocked||this.phase==='offline')};
 }
 publish(phase){
  this.phase=phase;
  const sig=[phase,!!this.token,this.enabled,this.naturalChat,this.active,this.epoch,this.authorized,this.prompted,!!this.scaleChanged].join('/');
  if(sig!==this.last){this.last=sig;this.notify(this.state())}
 }
 // VTS wheel zoom changes modelPosition.size, independently of FacePositionZ.
 // Watch only an explicitly managed framing. Never counteract a user edit with
 // MoveModelRequest or mix the original model pose into a renderer message.
 watchBase(on){
   this.guardBase=on?{model:null,size:0,pending:null}:null;
   this.scaleChanged=false;
   this.nextScaleRead=0;
   this.revision++;
   this.publish(this.phase)
 }
 checkBase(model){
   const ref=this.guardBase,size=model?.modelPosition?.size;
   if(!ref||this.view.manual)return;
   if(!model?.modelID||!Number.isFinite(size)){ref.pending=null;return}
   if(!ref.model){ref.model=model.modelID;ref.size=size;return}
   // Keep the fitted reference across small steps. Like full-body.fit, use
   // size + 100 as a scale proxy, not a measurement of on-screen height.
   // Unsafe silhouettes are still covered immediately by StageSafety.
   const replaced=model.modelID!==ref.model,delta=size-ref.size;
   if(!replaced&&Math.abs(delta)<=Math.max(.04,(ref.size+100)*.20)){
     ref.pending=null;this.scaleChanged=false;return
   }
   // Require a continuous excursion in one direction. A stalled API, a
   // reversal or a different model is not confirmation of the last sample.
   const at=this.now(),direction=replaced?0:Math.sign(delta),p=ref.pending;
   if(!p||p.model!==model.modelID||p.direction!==direction||at<p.last||at-p.last>900){
     ref.pending={model:model.modelID,direction,since:at,last:at,count:1};return
   }
   p.last=at;p.count++;
   if(replaced?p.count>=2:p.count>=3&&at-p.since>=1200)this.scaleChanged=true
 }
 release(){
  if(this.active||this.target!==undefined)this.releaseAt=Math.max(this.releaseAt,this.lastWrite+1300);
  this.unsafeSince=null;this.active=false;this.target=undefined;this.history.length=0;this.misses=0;
 }
 disconnect(){
  if(this.guardBase)this.guardBase.pending=null;
  this.release();this.authorized=false;this.model='';this.socket?.close();this.socket=null;
 }
 fault(phase,blocked=false){
  this.disconnect();this.blocked=blocked;this.reason=phase;
  this.nextTry=this.now()+this.retryDelay;this.retryDelay=Math.min(12000,this.retryDelay*2);
  this.publish(phase);
 }
 set(key,value){
  if(!['enabled','naturalChat'].includes(key)||typeof value!=='boolean')throw Error('無效的角色穩定設定。');
  try{this.prefs.set(key,value)}catch{throw Error('無法儲存角色穩定設定。')}
  this[key]=value;
  if(key==='enabled'&&!value&&this.guardBase)this.watchBase(false);
  if(key==='enabled'&&value)this.retry();
  else{this.revision++;this.refresh()}
 }
 retry(){
  if(!this.enabled)return;
  this.revision++;this.disconnect();this.blocked=this.prompted=false;this.nextTry=0;this.retryDelay=1000;
  this.refresh();
 }
 receive(view){
  if(this.closed)return;
  if(!view||!['off','chat','show'].includes(view.mode))return;
  if(this.view.mode!==view.mode||this.view.size!==view.size){
   this.revision++;
   if(view.size!==this.view.size)this.release();
  }
  if(this.guardBase&&view.manual&&!this.view.manual)this.watchBase(false);
  this.view={mode:view.mode,size:view.size,safe:view.safe===true,manual:view.manual===true,
    planted:view.planted===true,at:this.now()};
  this.refresh();
 }
 // Off Stage the avatar belongs to its owner. Heartbeats keep the view current.
 pause(on){
  if(this.paused===on)return;
  this.paused=on;this.revision++;this.nextTry=0;this.refresh();
 }
 // VTS keeps an injected value for about a second after the last write.
 async quiet(wait=ms=>new Promise(r=>setTimeout(r,ms))){
  while(this.pending||this.now()<this.releaseAt)await wait(60);
 }
 live(){return !this.closed&&!this.paused&&this.enabled&&this.view.mode!=='off'&&this.now()-this.view.at<1700}
 wanted(){return this.live()&&(!this.naturalChat||this.view.mode==='show')}
 refresh(){
  if(!this.live()){
   this.release();
   if(!this.enabled||this.paused||this.view.mode==='off')this.disconnect();
   this.publish(!this.enabled?'off':this.paused?'home':'source');return;
  }
  if(!this.wanted()){
   this.release();
   if(!this.blocked&&this.authorized)this.publish('chat');
  }
  if(this.blocked){this.publish(this.reason||this.phase);return}
  if(this.phase==='source'||this.phase==='off')this.publish(this.authorized?'sampling':'connecting');
  this.publish(this.phase);
  if(!this.authorized||!this.active||!this.wanted())this.tick();
 }
 // Two independent sockets share one identity, one encrypted credential and
 // one in-flight prompt. Eye access never enables stabilization or resizing.
 async authenticate(s,eye,current){
  const verify=async token=>{
   let ok;
   try{ok=(await s.ask('AuthenticationRequest',{...identity,authenticationToken:token})).authenticated===true}
   catch(e){if(e.code!==8)throw e;ok=false}
   if(!current())return false;
   if(ok){
    this.token=token;this.prefs.saveToken(token);
    return true;
   }
   if(this.token===token&&!(eye&&this.authorized)){
    this.token=null;this.prefs.saveToken(null);
   }
   return false;
  };
  if(this.token){
   if(await verify(this.token))return true;
   // A stability reconnect must not show a new prompt over a live layout.
   if(!current()||!eye||this.authorized)return false;
  }
  if(!this.grant){
   if(!eye){
    if(this.prompted)return false;
    this.prompted=true;this.publish('authorize');
   }
   this.grant=s.ask('AuthenticationTokenRequest',identity);
  }
  const grant=this.grant;
  try{
   const {authenticationToken}=await grant;
   if(!current()||!validToken(authenticationToken))return false;
   return await verify(authenticationToken);
  }finally{if(this.grant===grant)this.grant=null}
 }
 async login(){
  const s=this.socket=this.open();
  this.publish('connecting');
  await s.ready;
  if(s!==this.socket)return;
  if(!this.live()){this.disconnect();return}
  const ok=await this.authenticate(s,false,()=>this.socket===s&&!this.closed);
  if(s!==this.socket||this.closed)return;
  if(!ok){this.fault('denied',true);return}
  this.authorized=true;this.retryDelay=1000;
  this.publish(this.wanted()?'sampling':'chat');
 }
 async tick(){
  if(this.closed)return;
  if(!this.live()){
   if(this.view.mode!=='off'&&!this.paused){this.view={mode:'off'};this.revision++}
   if(this.socket)this.disconnect();
   this.release();this.publish(!this.enabled?'off':this.paused?'home':'source');return;
  }
  if(this.pending||this.blocked||this.now()<this.nextTry)return;
  if(this.active&&this.now()-this.lastWrite>960)this.release();
  if(this.authorized&&!this.wanted()){
    this.release();this.publish('chat');
    if(!this.guardBase||this.view.manual||this.now()<this.nextScaleRead)return;
    this.nextScaleRead=this.now()+400
  }
  if(this.authorized&&this.now()<this.releaseAt){this.publish('release');return}
  this.pending=true;
  let s=this.socket;
  try{
   if(!this.authorized){
    const connecting=this.login();
    s=this.socket;
    await connecting;return;
   }
   const rev=this.revision;
   if(!this.wanted()){
    // Natural chat follows live tracking. Check the base pose only, never
    // inject distance and never open a second connection.
    const model=await s.ask('CurrentModelRequest');
    if(this.live()&&this.socket===s&&rev===this.revision){this.checkBase(model);this.publish('chat')}
    return
   }
   const valid=()=>this.wanted()&&this.socket===s&&rev===this.revision;
   const [model,face]=await Promise.all([s.ask('CurrentModelRequest'),s.ask('FaceFoundRequest')]);
   if(!valid())return;
   this.checkBase(model);
   if(!model.modelID||!model.modelPosition){this.release();this.model='';this.publish('model');return}
   if(model.modelID!==this.model){
    this.release();this.model=model.modelID;
    this.original={...model.modelPosition}; // Read-only. VTS owns the base pose at all times.
    if(this.now()<this.releaseAt){this.publish('release');return}
   }
   if(!face.found){this.release();this.publish('face');return}
   if(!this.view.safe&&!this.view.manual&&this.target!==undefined){
    this.unsafeSince??=this.now();
    if(this.now()-this.unsafeSince>=950){this.release();this.publish('framing');return}
   }else this.unsafeSince=null;
   const zoom=await s.ask('ParameterValueRequest',{name:'FacePositionZ'});
   if(!valid())return;
   if(!Number.isFinite(zoom.value)){this.fault('unsupported',true);return}
   this.telemetry?.({at:this.now(),size:model.modelPosition.size,z:zoom.value,target:this.target,phase:this.phase});
   if(this.target===undefined){
    if(!this.view.safe&&!this.view.manual){
     this.history.length=0;this.publish('framing');return;
    }
    this.history.push(zoom.value);
    if(this.history.length<3){this.publish('sampling');return}
    this.target=this.history.sort((a,b)=>a-b)[1];
   }else if(this.active){
    this.misses=Math.abs(zoom.value-this.target)>.02?this.misses+1:0;
    if(this.misses>=4){this.fault('conflict',true);return}
   }
   if(!valid())return;
   this.lastWrite=this.now();
   await s.ask('InjectParameterDataRequest',{mode:'set',parameterValues:[{id:'FacePositionZ',value:this.target,weight:1}]});
   if(!valid()){this.release();this.releaseAt=this.lastWrite+1300;return}
   if(!this.active){this.epoch++;this.active=true}
   this.publish(this.view.manual?'manual':!this.view.safe?'framing':this.view.planted?'fixed':'settling');
  }catch(e){
   if(this.closed||s&&s!==this.socket||!this.enabled||!this.live())return;
   if(e.code===8){this.token=null;this.prefs.saveToken(null);this.fault('denied',true)}
   else if(this.phase==='authorize'||!this.authorized&&this.prompted&&!this.token)this.fault('denied',true);
   else if(e.message==='api'&&this.authorized)this.fault('conflict',true);
   else this.fault('offline');
  }finally{this.pending=false}
 }
 stop(){
  if(this.closed)return;
  this.closed=true;this.revision++;clearInterval(this.timer);
  this.eyes.close();this.disconnect();this.token=null;this.original=null;
 }
}
module.exports={RoleStability,settings,configureProfile,connect,identity};
