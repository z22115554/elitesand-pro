'use strict';
// Private OBS v5 control client. Only loopback and fixed Stage actions are
// exposed, never a generic RPC proxy. Credentials stay in this handshake.
const {WebSocket}=require('ws');
const {createHash}=require('node:crypto');
const stageName='聲嶼 Live Stage', bridgeName='聲嶼 轉場', inputName='Elitesand Live Stage PGM',kind='spout_capture';
const sha=v=>createHash('sha256').update(v).digest('base64');
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const same=(a,b)=>!!a&&!!b&&(a.sceneUuid&&b.sceneUuid?a.sceneUuid===b.sceneUuid:a.sceneName===b.sceneName);
function channel(port,password,closed,onEvent){
  const ws=new WebSocket('ws://127.0.0.1:'+port,{handshakeTimeout:3300,maxPayload:4194304,perMessageDeflate:false});
  let id=0,active=false,end=false;
  const calls=new Map();
  // Local OBS v5 SerialFrame batches run on a video tick. The reply is a
  // phase sample, never an acknowledgement that OBS captured the texture.
  // Only one probe may be pending. A timeout must not close scene control.
  let clock=null,probeTimer,probeId='',sample=0,started=0;
  function schedule(ms){
    clearTimeout(probeTimer);
    if(active&&clock)probeTimer=setTimeout(probe,ms);
  }
  function resetProbe(){
    probeId='';
    clock?.(0);
    schedule(4000);
  }
  function probe(){
    if(!active||ws.readyState!==1||!clock)return;
    if(ws.bufferedAmount)return schedule(220);
    probeId=String(++id);
    started=performance.now();
    try{
      ws.send(JSON.stringify({op:8,d:{requestId:probeId,executionType:1,
        haltOnFailure:true,requests:[{requestType:'GetVideoSettings'}]}}));
      probeTimer=setTimeout(resetProbe,750);
    }catch{resetProbe()}
  }
  function startClock(fn){
    if(!active||clock||typeof fn!=='function')return;
    clock=fn;
    schedule(0);
  }
  function acceptProbe(d){
    if(!clock||!probeId||d?.requestId!==probeId)return;
    probeId='';
    const r=d.results?.[0];
    if(!r?.requestStatus?.result||(r.requestType&&r.requestType!=='GetVideoSettings'))return resetProbe();
    const {fpsNumerator:n,fpsDenominator:den}=r.responseData||{};
    if(!Number.isSafeInteger(n)||!Number.isSafeInteger(den)||den<=0)return resetProbe();
    const fps=n/den;
    const rate=fps===60?60000:Math.abs(fps-60000/1001)<0.0001?59940:0;
    if(!rate)return resetProbe();
    // Discard replies delayed by a stalled UI thread. Vary the spacing so
    // our samples are not locked to a fixed interval on the host event loop.
    if(performance.now()-started<40)clock(rate);
    schedule([169,211,235,184,227][sample++%5]);
  }
  let resolveOpen,rejectOpen;
  const open=new Promise((yes,no)=>{resolveOpen=yes;rejectOpen=no});
  const timer=setTimeout(()=>finish('等不到 OBS 回應，請確認 WebSocket 已啟用。'),4500);
  function finish(reason='OBS 已斷線。'){
    if(end)return;
    end=true;active=false;password='';clearTimeout(timer);
    clearTimeout(probeTimer);clock?.(0);clock=null;probeId='';
    rejectOpen(Error(reason));
    for(const c of calls.values()){clearTimeout(c.t);c.no(Error(reason))}
    calls.clear();ws.terminate();closed(reason);
  }
  ws.on('close',code=>finish(code===4009?'OBS 密碼不正確。':'OBS 已中斷連線。'));
  ws.on('error',()=>finish('無法連接本機 OBS，請確認 WebSocket 已啟用及連接埠正確。'));
  ws.on('message',data=>{
    try{
      const {op,d}=JSON.parse(data);
      if(op===0&&!active){
        if(!d.rpcVersion)return finish('需要 OBS WebSocket 5。');
        const identify={rpcVersion:1,eventSubscriptions:2|4|8|16|128};
        if(d.authentication){
          if(!password)return finish('請輸入 OBS WebSocket 密碼。');
          identify.authentication=sha(sha(password+d.authentication.salt)+d.authentication.challenge);
        }
        password='';
        ws.send(JSON.stringify({op:1,d:identify}));
      }else if(op===2){clearTimeout(timer);active=true;resolveOpen()}
      else if(op===5&&active)onEvent(d.eventType);
      else if(op===9&&active)acceptProbe(d);
      else if(op===7){
        const c=calls.get(d.requestId);
        if(!c)return;
        clearTimeout(c.t);calls.delete(d.requestId);
        if(d.requestStatus?.result)c.yes(d.responseData||{});
        else c.no(Error('OBS 未完成 '+c.name+'（'+Number(d.requestStatus?.code)+'）。請檢查目前的場景集合。'));
      }
    }catch{finish('OBS 協定不相容。')}
  });
  function request(name,args={},poll=false){
    return new Promise((yes,no)=>{
      if(!active||ws.readyState!==1)return no(Error('請先連接 OBS。'));
      const requestId=String(++id);
      const t=setTimeout(()=>{
        // Only the background scene poll may retry, once. Drop the old
        // request ID so a delayed reply cannot win over the fresh one.
        if(!poll||!name.startsWith('Get'))return finish('OBS 回應逾時，請重新連線。');
        calls.delete(requestId);
        request(name,args).then(yes,no);
      },3500);
      calls.set(requestId,{yes,no,t,name});
      ws.send(JSON.stringify({op:6,d:{requestId,requestType:name,requestData:args}}));
    });
  }
  return {open,request,startClock,close:()=>finish(),isOpen:()=>active};
}
const sceneID=s=>s?(s.sceneUuid||'name:'+s.sceneName):'';
const targetOf=s=>s.sceneUuid?{sceneUuid:s.sceneUuid}:{sceneName:s.sceneName};
const dedicated=s=>s.sceneName===stageName||/^聲嶼 Live Stage \(\d+\)$/.test(s.sceneName);
// Made and used only for the wipe: the streamer's scene below, the see-through Stage above.
const isBridge=s=>/^聲嶼 轉場( \(\d+\))?$/.test(s?.sceneName||'');
function unique(base,taken){
  let i=1,name=base;
  while(taken.has(name)){if(++i>999)throw Error('舞台同名項目過多，請檢查 OBS。');name=base+' ('+i+')'}
  return name;
}
// Short, bounded request batches on catalog changes only. A regular status
// poll reads just the current list, independent of how many scenes exist.
async function mapLimit(items,fn){
  const result=[];
  for(let i=0;i<items.length;i+=4)result.push(...await Promise.all(items.slice(i,i+4).map(fn)));
  return result;
}
class ObsDesk{
  constructor(){
    this.port=4455;this.status='未連線';this.client=null;this.previous=null;
    this.current=null;this.stage=null;this.last=0;this.connectionPort=null;
    this.revision=0;this.programRevision=0;this.entries=[];this.index=null;this.collection=0;
    this.attached=new Set();
    // The scene last seen showing Stage, whether directly or through a nested scene.
    this.venue=null;this.onAir=false;this.moving=0;
  }
  // Whichever comes last (first PGM frame or manual OBS connection)
  // activates the clock. A reconnect gets a fresh set of samples.
  enableClock(fn){
    this.clock=fn;
    this.client?.startClock(fn);
  }
  invalidate(){
    this.index=null;this.revision++;this.last=0;
  }
  changed(type){
    if(type==='CurrentSceneCollectionChanging'||type==='CurrentSceneCollectionChanged'){
      this.previous=this.current=this.stage=this.venue=null;this.onAir=false;this.moving=0;
      this.collection++;this.entries=[];this.invalidate();
    }else if(type==='CurrentProgramSceneChanged'){this.programRevision++;this.last=0;this.onProgram?.()}
    else if(type==='SceneTransitionStarted')this.moving=Date.now();
    else if(type==='SceneTransitionEnded')this.moving=0;
    else if(/^(SceneItem(Created|Removed|EnableStateChanged)|Scene(Created|Removed|NameChanged|ListChanged)|Input(Created|Removed|NameChanged|SettingsChanged))$/.test(type))this.invalidate();
  }
  clear(){
    this.current=this.stage=null;this.entries=[];this.onAir=false;this.moving=0;this.invalidate();
  }
  disconnect(){
    const old=this.client;
    this.client=null;old?.close();this.status='未連線';this.clear();
  }
  async connect(options){
    const port=Number(options?.port||4455),pw=options?.password||'';
    if(!Number.isInteger(port)||port<1024||port>65535||typeof pw!=='string'||pw.length>1024)
      throw Error('OBS 連接埠或密碼格式不正確。');
    this.disconnect();
    if(this.connectionPort!==port){this.previous=null;this.attached.clear()}
    this.connectionPort=this.port=port;this.status='連線中';
    const c=this.client=channel(port,pw,reason=>{
      if(this.client===c){
        this.report?.('obs-error',{reason:/密碼/.test(reason)?'auth':/逾時/.test(reason)?'timeout':'offline'});
        this.client=null;this.status=reason;this.clear()
      }
    },type=>{if(this.client===c)this.changed(type)});
    await c.open;
    c.startClock(this.clock);
    await this.refresh();
  }
  state(){
    const {onAir}=this,target=this.venue||this.stage;
    return {connected:!!this.client?.isOpen(),port:this.port,scene:this.current?.sceneName||'',
      currentId:sceneID(this.current),scenes:this.entries.map(row=>({...row})),
      stage:this.stage?.sceneName||stageName,exists:!!this.stage,status:this.status,
      previous:onAir&&this.previous?.sceneName||'',canReturn:!!this.previous&&onAir,
      target:target?.sceneName||'',canEnter:!!this.client?.isOpen()&&!!target&&!onAir};
  }
  async scan(c,scenes,signature,req=c.request){
    const revision=this.revision;
    const {inputs}=await req('GetInputList');
    const spout=inputs.filter(i=>i.inputKind===kind||i.unversionedInputKind===kind);
    const owners=(await mapLimit(spout,async i=>{
      const {inputSettings}=await req('GetInputSettings',{inputName:i.inputName});
      return inputSettings?.spoutsenders===inputName?i:null;
    })).filter(Boolean);
    const matches=new Map(),nested=new Map();
    const sources=new Set(owners.map(i=>i.inputName));
    if(sources.size)await mapLimit(scenes.filter(s=>!isBridge(s)),async s=>{
      const {sceneItems}=await req('GetSceneItemList',targetOf(s));
      const items=sceneItems.filter(i=>i.inputKind===kind&&sources.has(i.sourceName));
      if(items.length)matches.set(sceneID(s),{enabled:items.some(i=>i.sceneItemEnabled),source:(items.find(i=>i.sceneItemEnabled)||items[0]).sourceName});
      nested.set(sceneID(s),sceneItems.filter(i=>i.sceneItemEnabled&&i.sourceType==='OBS_SOURCE_TYPE_SCENE'&&!i.isGroup).map(i=>i.sourceName));
    });
    // A layout often nests the Stage scene. It is just as much on air there.
    const live=new Set([...matches].filter(([,m])=>m.enabled).map(([id])=>id));
    for(let grew=live.size>0;grew;){
      grew=false;
      const names=new Set(scenes.filter(s=>live.has(sceneID(s))).map(s=>s.sceneName));
      for(const [id,kids] of nested)if(!live.has(id)&&kids.some(n=>names.has(n))){live.add(id);grew=true}
    }
    const index={signature,inputs,owners,matches,live,revision};
    if(c===this.client&&revision===this.revision)this.index=index;
    return index;
  }
  async refresh(force=false,poll=false){
    const c=this.client;
    if(!c?.isOpen())throw Error('請先連接 OBS。');
    const collection=this.collection;
    const req=poll?(name,args)=>c.request(name,args,true):c.request;
    const {scenes,currentProgramSceneName,currentProgramSceneUuid}=await req('GetSceneList');
    const current=scenes.find(s=>currentProgramSceneUuid?s.sceneUuid===currentProgramSceneUuid:s.sceneName===currentProgramSceneName);
    if(!current)throw Error('OBS 目前沒有可用的播出場景。');
    const signature=JSON.stringify(scenes.map(s=>[s.sceneUuid,s.sceneName]));
    const index=!force&&this.index?.signature===signature?this.index:await this.scan(c,scenes,signature,req);
    if(c!==this.client||collection!==this.collection)throw Error('OBS 連線或場景集合已變更，請重新選擇。');
    const candidates=scenes.filter(s=>dedicated(s)&&!this.attached.has(sceneID(s))&&index.matches.get(sceneID(s))?.enabled);
    const found=candidates.find(s=>same(this.stage,s))||candidates[0]||null;
    this.stage=found;this.current=current;
    this.entries=scenes.filter(s=>!same(s,found)&&!isBridge(s)).map(s=>({id:sceneID(s),name:s.sceneName,hasStage:index.matches.has(sceneID(s))}));
    if(this.previous)this.previous=scenes.find(s=>same(s,this.previous))||null;
    if(this.venue)this.venue=scenes.find(s=>same(s,this.venue)&&index.live.has(sceneID(s)))||null;
    this.onAir=index.live.has(sceneID(current));
    // Whatever was on air before Stage is the way home, however Stage was entered.
    if(this.onAir)this.venue=current;else if(!isBridge(current))this.previous=current;
    this.status=!found?'已連線，可加入原場景或建立獨立舞台':this.onAir?'OBS 已切到舞台':'獨立舞台已就緒';
    this.last=index.revision===this.revision?Date.now():0;
    return {scenes,index,c,collection};
  }
  // Still on the wipe's own scene, after OBS refused the last change.
  get bridged(){return isBridge(this.current)}
  async addToScene(id){
    if(typeof id!=='string'||!id||!this.entries.some(s=>s.id===id))throw Error('請重新選擇 OBS 場景。');
    return this.install(id);
  }
  async create(){return this.install(null)}
  async install(id){
    const {scenes,index,c,collection}=await this.refresh(true);
    const req=c.request;
    const separate=id===null;
    let scene=separate?null:scenes.find(s=>sceneID(s)===id);
    if(separate&&this.stage)return;
    if(!separate){
      if(!scene||same(scene,this.stage))throw Error('原場景已變更，請重新選擇。');
      if(index.matches.has(id))return; // Never enable, move or otherwise alter a pre-existing item.
    }
    const ensure=()=>{
      if(c!==this.client||this.collection!==collection)throw Error('場景集合已更換，已停止加入。');
    };
    const {inputKinds}=await req('GetInputKindList',{unversioned:true});
    if(!inputKinds.includes(kind))throw Error('找不到 Spout2 擷取，請先安裝 OBS 的 win-spout 外掛。');
    const {baseWidth:w,baseHeight:h}=await req('GetVideoSettings');
    if(!(w>0&&h>0))throw Error('無法讀取 OBS 的畫布尺寸。');
    const used=new Set([...scenes.map(s=>s.sceneName),...index.inputs.map(i=>i.inputName)]);
    // Refer to a single Spout capture from every layout. No changes to filters,
    // placement or visibility on the original source's other scene items.
    const shared=index.owners.find(i=>i.inputName===inputName)||index.owners[0];
    const source=shared?.inputName||unique(inputName,used);
    ensure();
    if(index.revision!==this.revision)throw Error('OBS 來源剛變更，請再試一次。');
    if(separate){
      const sceneName=unique(stageName,used);
      scene={sceneName,...await req('CreateScene',{sceneName})};
    }
    const target=targetOf(scene);
    let item;
    try{
      ensure();
      const newItem=shared?await req('CreateSceneItem',{...target,sourceName:source,sceneItemEnabled:false}):
        await req('CreateInput',{...target,inputName:source,inputKind:kind,
          inputSettings:{spoutsenders:inputName,compositemode:4},sceneItemEnabled:false});
      item={...target,sceneItemId:newItem.sceneItemId};
      // Create hidden, move below existing overlays, fit, and only then show it.
      ensure();
      if(!separate)await req('SetSceneItemIndex',{...item,sceneItemIndex:0});
      if(w!==1920||h!==1080){
        ensure();
        await req('SetSceneItemTransform',{...item,
          sceneItemTransform:{boundsType:'OBS_BOUNDS_SCALE_INNER',boundsWidth:w,boundsHeight:h,
            positionX:0,positionY:0,alignment:5,boundsAlignment:0}});
      }
      ensure();
      await req('SetSceneItemEnabled',{...item,sceneItemEnabled:true});
      if(!separate)this.attached.add(id);
    }catch(e){
      // Never delete a whole input, an unrelated scene, or a modified item.
      if(c===this.client&&collection===this.collection&&scene.sceneUuid)try{
        const {sceneItems}=await req('GetSceneItemList',target);
        const own=sceneItems.find(i=>i.sceneItemId===item?.sceneItemId&&i.sourceName===source);
        if(own&&!own.sceneItemEnabled&&collection===this.collection)await req('RemoveSceneItem',item);
        if(separate&&collection===this.collection){
          const now=await req('GetSceneList');
          const left=await req('GetSceneItemList',target);
          if(!left.sceneItems.length&&now.currentProgramSceneUuid&&now.currentProgramSceneUuid!==scene.sceneUuid&&
            now.currentPreviewSceneUuid!==scene.sceneUuid&&collection===this.collection)await req('RemoveScene',target);
        }
      }catch{}
      throw e;
    }finally{this.invalidate()}
    const verified=await this.refresh(true);
    if(separate?!same(scene,this.stage):!verified.index.matches.get(id)?.enabled)
      throw Error('尚未確認 Spout2 來源，請先在 OBS 預覽檢查。');
  }
  async switchScene(back){
    const program=this.programRevision;
    const {c,collection,index}=await this.refresh(true);
    if(program!==this.programRevision){
      // A PGM notification may just echo the same scene. Recheck only the
      // interrupted scan, before sending either an enter or a return.
      const stamp=this.programRevision,scanned=this.current;
      let current;
      try{if(c===this.client)current=await c.request('GetCurrentProgramScene')}catch{/* unconfirmed */}
      const id=current?.currentProgramSceneUuid,name=current?.currentProgramSceneName;
      const matches=scanned?.sceneUuid||id?!!id&&id===scanned?.sceneUuid:!!name&&name===scanned?.sceneName;
      if(!matches||stamp!==this.programRevision||c!==this.client||collection!==this.collection){
        this.last=0;
        throw Error('連線或設定已變更，未執行操作。請重新確認。');
      }
    }
    if(!this.stage&&!this.venue)throw Error('請先建立舞台場景。');
    if(back&&!this.state().canReturn)throw Error('沒有可返回的原場景，請確認 OBS 目前正在播出舞台。');
    if(!back&&this.onAir)return;
    // A catalog event may arrive after the Stage item was read, while the
    // remaining scenes are still being scanned. Do not send a stale enter.
    if(!back&&(c!==this.client||collection!==this.collection||index.revision!==this.revision))
      throw Error('OBS 來源剛變更，請再試一次。');
    const target=back?this.previous:this.venue||this.stage,prev=this.current;
    const req=this.client.request;
    const data=target.sceneUuid?{sceneUuid:target.sceneUuid}:{sceneName:target.sceneName};
    // The native output renderer can exit while the forced scene scan is awaiting OBS.
    if(!back)this.checkEnterOutput?.();
    await req('SetCurrentProgramScene',data);
    if(!back&&!isBridge(prev))this.previous=prev;
    for(let i=0;i<18;i++){
      const p=await req('GetCurrentProgramScene');
      if(same(target,{sceneUuid:p.currentProgramSceneUuid,sceneName:p.currentProgramSceneName}))break;
      await delay(100);
    }
    await this.refresh();
    if(!same(target,this.current))throw Error('OBS 尚未切換完成，請檢查播出場景。');
    if(back)this.previous=null;
  }
  // Get the wipe's own scene ready off air, showing exactly what `home` shows. Nothing in
  // the streamer's scenes changes. Throws when it cannot be done without viewers noticing,
  // and the caller then closes the picture around a plain scene change instead.
  async bridge(back){
    const {scenes,index,c,collection}=await this.refresh(true);
    const home=back?this.previous:this.current,req=c.request;
    if(isBridge(this.current)||!home||isBridge(home)||index.live.has(sceneID(home))||back!==this.onAir)throw Error('目前的場景不需要轉場。');
    const ensure=()=>{if(c!==this.client||collection!==this.collection)throw Error('場景集合已更換，已停止加入。')};
    const used=index.matches.get(sceneID(this.venue||this.stage))?.source;
    const source=used||index.owners.length===1&&index.owners[0].inputName;
    if(!source)throw Error('無法確認舞台來源。');
    const {inputSettings}=await req('GetInputSettings',{inputName:source});
    if(inputSettings?.compositemode!==4){
      // The plug-in ignores transparency by default, and reconnects on any change.
      if(this.onAir)throw Error('舞台播出中，下次再啟用轉場。');
      ensure();
      await req('SetInputSettings',{inputName:source,inputSettings:{compositemode:4},overlay:true});
      await delay(900);
    }
    const {baseWidth:w,baseHeight:h}=await req('GetVideoSettings');
    if(!(w>0&&h>0))throw Error('無法讀取 OBS 的畫布尺寸。');
    let scene=scenes.find(isBridge),items=[];
    if(scene)({sceneItems:items}=await req('GetSceneItemList',targetOf(scene)));
    else{
      const sceneName=unique(bridgeName,new Set([...scenes.map(s=>s.sceneName),...index.inputs.map(i=>i.inputName)]));
      ensure();
      scene={sceneName,...await req('CreateScene',{sceneName})};
    }
    const target=targetOf(scene);
    const nested=i=>i.sourceType==='OBS_SOURCE_TYPE_SCENE'&&!i.isGroup,stage=i=>i.sourceName===source&&!nested(i);
    // Only items this desk puts here are ever replaced.
    for(const i of items)if(nested(i)&&i.sourceName!==home.sceneName||i.inputKind===kind&&!stage(i)){
      ensure();await req('RemoveSceneItem',{...target,sceneItemId:i.sceneItemId});
    }
    const place=async(found,sourceName,sceneItemIndex)=>{
      ensure();
      const sceneItemId=found?found.sceneItemId:(await req('CreateSceneItem',{...target,sourceName,sceneItemEnabled:true})).sceneItemId;
      if(found&&!found.sceneItemEnabled)await req('SetSceneItemEnabled',{...target,sceneItemId,sceneItemEnabled:true});
      await req('SetSceneItemIndex',{...target,sceneItemId,sceneItemIndex});
      return sceneItemId;
    };
    await place(items.find(i=>nested(i)&&i.sourceName===home.sceneName),home.sceneName,0);
    const over=await place(items.find(stage),source,1);
    await req('SetSceneItemTransform',{...target,sceneItemId:over,sceneItemTransform:{boundsType:'OBS_BOUNDS_SCALE_INNER',
      boundsWidth:w,boundsHeight:h,positionX:0,positionY:0,alignment:5,boundsAlignment:0}});
    this.invalidate();
    const {sceneItems}=await req('GetSceneItemList',target);
    const at=test=>sceneItems.findIndex(i=>test(i)&&i.sceneItemEnabled);
    if(at(i=>nested(i)&&i.sourceName===home.sceneName)<0||at(stage)<=at(i=>nested(i)&&i.sourceName===home.sceneName))throw Error('轉場場景尚未就緒。');
    ensure();
    return {scene,home,c,collection};
  }
  // Run a scene change between two pictures that look the same right now. A cut or a fade
  // cannot be seen then. Any other transition the streamer uses would be, so it steps aside.
  // OBS also lets one scene bring its own transition. That one always wins, and OBS puts
  // back whatever was chosen before it, so it has to step aside as well.
  async unseen(to,change){
    const c=this.client,req=c.request;
    let own=null,special=null;
    try{
      const now=await req('GetSceneSceneTransitionOverride',targetOf(to));
      if(now.transitionName){
        await req('SetSceneSceneTransitionOverride',{...targetOf(to),transitionName:null,transitionDuration:null});
        special={transitionName:now.transitionName,transitionDuration:now.transitionDuration??null};
      }
    }catch{/* As below. */}
    try{
      const now=await req('GetCurrentSceneTransition');
      if(!/^(cut|fade)_transition$/.test(now.transitionKind||'')){
        const {transitions}=await req('GetSceneTransitionList');
        const cut=transitions.find(t=>t.transitionKind==='cut_transition');
        if(cut&&now.transitionName){await req('SetCurrentSceneTransition',{transitionName:cut.transitionName});own=now.transitionName}
      }
    }catch{/* The change itself still works with the streamer's transition. */}
    try{
      await change();
      await this.settle();
    }finally{
      if(own&&c===this.client)await req('SetCurrentSceneTransition',{transitionName:own}).catch(()=>{});
      if(special&&c===this.client)await req('SetSceneSceneTransitionOverride',{...targetOf(to),...special}).catch(()=>{});
    }
  }
  async hop(to,{c,collection},from){
    const req=c.request,ensure=()=>{if(c!==this.client||collection!==this.collection)throw Error('連線或設定已變更，未執行操作。請重新確認。')};
    const where=async()=>{const p=await req('GetCurrentProgramScene');return {sceneUuid:p.currentProgramSceneUuid,sceneName:p.currentProgramSceneName}};
    ensure();
    if(!same(from,await where()))throw Error('OBS 的播出場景已改變，未執行操作。');
    try{
      await this.unseen(to,async()=>{
        ensure();
        await req('SetCurrentProgramScene',targetOf(to));
        let there=false;
        for(let i=0;i<18&&!there;i++){there=same(to,await where());if(!there)await delay(100)}
        if(!there)throw Error('OBS 尚未切換完成，請檢查播出場景。');
      });
    }finally{this.last=0}
  }
  // The program scene changes when a transition starts. The old scene stays
  // visible until it ends, so nothing hidden behind it may move before then.
  async settle(limit=20000){
    const c=this.client,started=Date.now();
    if(!c?.isOpen())return;
    let least=260,quiet=0,plain=false;
    try{
      const {transitionDuration,transitionKind}=await c.request('GetCurrentSceneTransition');
      // These report their own progress. The start and end events of a cut can arrive
      // in either order or not at all, and would hold the show for nothing.
      plain=/^(cut|fade|swipe|slide|fade_to_color|wipe)_transition$/.test(transitionKind||'');
      if(transitionDuration>0)least=Math.min(limit,transitionDuration+150);
      // A scene with its own transition reports no progress here.
      const p=await c.request('GetCurrentProgramScene'),scene=targetOf({sceneUuid:p.currentProgramSceneUuid,sceneName:p.currentProgramSceneName});
      const special=await c.request('GetSceneSceneTransitionOverride',scene).catch(()=>({}));
      if(special.transitionName){plain=false;least=Math.min(limit,Math.max(least,(special.transitionDuration||300)+150))}
    }catch{least=1500}
    while(Date.now()-started<limit&&quiet<3){
      await delay(60);
      if(c!==this.client||!c.isOpen())return;
      // OBS sends no end event for an interrupted transition.
      let idle=plain||!this.moving||Date.now()-this.moving>8000;
      if(idle)try{idle=(await c.request('GetCurrentSceneTransitionCursor')).transitionCursor>=1}catch{}
      quiet=idle&&Date.now()-started>=least?quiet+1:0;
    }
  }
}
module.exports={ObsDesk};
