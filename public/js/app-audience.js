/* Audience panel. Temporary rehearsals and live commands have distinct
 * endpoints. Provider updates never replace a focused draft. */
(function(){
  'use strict';
  const F=window.AudienceFields, R=window.AlertRouting, E=window.AlertEvents;
  const {el,t,tr,button,hint,group,grid,menu,typeName,options,edit,artList}=F;
  const get=id=>document.getElementById(id);
  const card=get('overlay-show-card');
  if(!card || !window.AudienceCanvas || !window.AlertEditorHost)return;
  const pane=get('audience-pane'), quick=get('audience-quick'), bar=get('audience-shortcuts');
  const active=()=>!!card.closest('.view.is-active');
  const state=()=>model;
  const baseRevisions=new WeakMap();
  const drafts=new Map(),view={tab:'overview',id:'',scene:-1};
  const reference={context:false};
  const last={overview:'',sources:'',alerts:'',goals:'',activities:'hype',library:''};
  let model,catalog,preview,previewHost,previewMessage,previewData,previewKey,previewTimer,previewSeq=0;
  let job=0,refreshTimer,liveUpdate,rendered=false,busy=false,saveButton;
  let shortcuts=[],revision='',scope='';
  const draftId=()=>view.tab+'/'+view.id;
  function report(message='',error=false){
    const node=get('audience-status');
    node.textContent=message;
    node.classList.toggle('aud-error',error);
  }
  function errorText(err){
    const code=String(err?.message||'');
    const key='audience.error.'+code;
    const message=tr(key);
    return message!==key?message:t('error.failed');
  }
  async function request(path='',data,method=data===undefined?'GET':'POST'){
    const opts={method,cache:'no-store'};
    if(data!==undefined){
      opts.headers={'Content-Type':'application/json'};
      opts.body=JSON.stringify(data);
    }
    const res=await PinAuth.fetchWithPin('/api/audience'+path,opts);
    const result=await res.json();
    if(!res.ok)throw Error(result.code||'failed');
    return result;
  }
  function revisionFor(data,tab=view.tab,id=view.id){
    const keys=data?.revisions;
    if(!keys)return;
    if(tab==='goals')return keys.goals[id];
    if(tab==='alerts'&&id==='shortcuts')return keys.shortcuts;
    return keys.channels[id];
  }
  function working(initial){
    const draft=drafts.get(draftId());
    if(draft)return draft;
    const copy=structuredClone(initial);
    baseRevisions.set(copy,revisionFor(model));
    return copy;
  }
  function stale(){
    const config=scope?.config;
    return config && baseRevisions.get(config)!==revisionFor(model);
  }
  function pending(){
    if(stale())report(t('error.STALE_CONFIG'),true);
    else report(t('pending'));
  }
  function mark(){
    if(!scope || !scope.config)return;
    drafts.set(draftId(),scope.config);
    if(saveButton)saveButton.dataset.dirty='true';
    pending();
  }
  function changed(){mark();schedule();}
  function move(position,updateFields=false,target=previewData?.row){
    mark();
    if(updateFields)for(const key of ['x','y']){
      const field=pane.querySelector('.aud-position [data-field="'+key+'"]');
      if(field)field.value=position[key];
    }
    if(!previewData || ['milestone','credits'].includes(previewData.row.payload.eventType))return schedule();
    target.placement={...position};
    placeMarker(previewHost.querySelector('[data-view-id="'+target.id+'"]'),position);
    if(!preview?.place(target.id,position))paint();
  }
  function fallback(type){
    if(!model)return '';
    if(E.native.includes(type))return F.presets(model.catalog,type)[0]?.id||'';
    return R.example(model.library.examples,type)?.id||'';
  }
  function setScope(next){
    scope=next;
    liveUpdate=next?.sync;
    if(scope?.position){
      const check=F.toggle(workspace.top,t('context'),reference,'context',schedule);
      check.id='audience-context';
      liveUpdate=()=>{
        next.sync?.();
        const other=model.goals.some(g=>g.id!==view.id && g.enabled &&
          (g.visible!==false || g.displays?.some(s=>s.visible))) ||
          model.activities.some(a=>a.type!==view.id);
        check.closest('label').hidden=!other&&!reference.context;
      };
    }
  }
  function schedule(){
    clearTimeout(previewTimer);previewSeq++;
    if(scope?.input && active())previewTimer=setTimeout(()=>rehearse(),210);
  }
  function clearPreview(){
    previewSeq++;
    clearTimeout(previewTimer);
    preview?.reset();preview=null;
    previewData=previewKey=null;
    previewHost.removeAttribute('aria-busy');
    previewHost.removeAttribute('aria-label');
    previewMessage.textContent=t('previewOnly');
  }
  function placeMarker(marker,{x,y}){
    if(!marker)return;
    marker.style.left='clamp(14px,'+x/19.2+'%,calc(100% - 14px))';
    marker.style.top='clamp(14px,'+y/10.8+'%,calc(100% - 14px))';
  }
  function markers(){
    for(const key of previewHost.querySelectorAll('.aud-marker'))key.remove();
    if(!scope?.views || !previewData?.companions?.length)return;
    for(const target of [previewData.row,...previewData.companions]){
      const index=target.viewIndex;
      const item=scope.views[index];
      if(!item)continue;
      const select=()=>{if(index!==view.scene+1){view.scene=index-1;render();}};
      const b=button(previewHost,String(index+1),select);
      b.className='aud-marker';
      b.title=item.title;
      b.setAttribute('aria-label',item.title);
      b.setAttribute('aria-pressed',String(index===view.scene+1));
      b.dataset.viewId=target.id;
      b.dataset.marker=String(index);
      placeMarker(b,item.placement);
    }
  }
  function paint(){
    if(!previewData||!previewHost||!active())return;
    if(!preview)preview=window.AudienceCanvas.create({
      container:previewHost,
      loaded:()=>previewHost.removeAttribute('aria-busy'),
      warning:()=>{previewHost.removeAttribute('aria-busy');previewMessage.textContent=t('error.failed');}
    });
    const rows=[previewData.row,...(previewData.companions||[])]
      .map(row=>({...row,token:previewKey+'-'+row.id+'-'+row.artKey}));
    rows.push(...(previewData.references||[]));
    rows.sort((a,b)=>a.order-b.order);
    preview.update({rows,serverNow:previewData.serverNow});
    markers();
  }
  async function rehearse(restart=false,celebrate=false,extras={}){
    if(!scope?.input || !active())return;
    clearTimeout(previewTimer);
    const id=++previewSeq;
    if(!previewData){
      previewHost.setAttribute('aria-label',t('loading'));
      previewHost.setAttribute('aria-busy','true');
    }
    try{
      const input={...scope.input(),celebrate,...extras};
      if(scope.position && reference.context)input.context=true;
      const data=await request('/preview',input);
      if(id!==previewSeq || !active())return;
      if(!data.row?.design)throw Error('NOT_FOUND');
      if(restart || !previewKey)previewKey=String(id);
      previewData=data;
      previewMessage.textContent=data.matched===false?t('unmatched'):t('previewOnly');
      paint();
      previewHost.classList.toggle('draggable',!!scope?.position && !celebrate && !input.credits);
      scope.onPreview?.(data.row.payload);
    }catch(err){
      if(id===previewSeq){
        previewHost.removeAttribute('aria-busy');
        previewMessage.textContent=errorText(err);
        preview?.reset();previewData=null;markers();
      }
    }
  }
  async function run(fn){
    if(busy)return;
    busy=true;
    if(saveButton)saveButton.disabled=true;
    try{return await fn();}
    catch(err){report(errorText(err),true);return null;}
    finally{busy=false;if(saveButton)saveButton.disabled=false;}
  }
  async function persist(path,body,after){
    const current=draftId();
    return run(async()=>{
      const expectedRevision=baseRevisions.get(scope?.config);
      let result;
      try{result=await request(path,{...body,expectedRevision});}
      catch(err){if(err.message==='STALE_CONFIG')await load();throw err;}
      drafts.delete(current);
      if(current===draftId())after?.(result);
      await load(true);
      report(t(result?.notPersisted?'error.savingSettings':'saved'),!!result?.notPersisted);
      return result;
    });
  }
  const ask=(title,summary,focusCancel=false)=>window.PanelConfirm?.request({title,summary,confirmLabel:title,tone:'danger',focusCancel})??Promise.resolve(false);
  async function trigger(row){
    return run(async()=>{
      const result=await request('/trigger',row);
      const label=result.ok?(result.id?t('sent'):t('credited')):t('notSent');
      report(label,!result.ok);
      window.AppShared?.showToast?.(label,result.ok?'success':'warning');
    });
  }

  // Keep the player mounted between rehearsals. The toolbar and inspectors
  // can change without reloading the player, fonts and renderer.
  function createWorkspace(){
    const toolbar=el(pane,'div');
    const shell=el(pane,'div','aud-work');
    const left=el(shell,'div','aud-config');
    const side=el(shell,'div','aud-sandbox');
    const top=group(side,'aud-preview-head');
    previewHost=el(side,'div','aud-preview');
    previewHost.id='audience-preview';
    previewHost.onpointerdown=e=>{
      const marker=e.target.closest('.aud-marker');
      const current=scope;
      const index=marker?Number(marker.dataset.marker):view.scene+1;
      const other=index!==view.scene+1;
      const target=other?previewData?.companions.find(r=>r.id===marker.dataset.viewId):previewData?.row;
      const p=other?scope?.views?.[index]?.placement:scope?.position?.();
      if(!target||!p||e.button!==0||!e.isPrimary||!previewHost.classList.contains('draggable'))return;
      const host=e.currentTarget,rect=host.getBoundingClientRect();
      const x=p.x,y=p.y;
      host.setPointerCapture(e.pointerId);
      host.onpointermove=m=>{
        if(current!==scope || m.pointerId!==e.pointerId || !(m.buttons&1))return;
        p.x=Math.max(0,Math.min(1920,Math.round(x+(m.clientX-e.clientX)*1920/rect.width)));
        p.y=Math.max(0,Math.min(1080,Math.round(y+(m.clientY-e.clientY)*1080/rect.height)));
        move(p,!other,target);
      };
      host.onlostpointercapture=()=>{
        host.onpointermove=null;
        if(current===scope && other){view.scene=index-1;render();}
      };
    };
    previewMessage=hint(side,t('previewOnly'));
    const controls=el(side,'div','aud-preview-controls');
    const right=el(side,'div');
    return {toolbar,shell,left,right,top,controls};
  }
  const workspace=createWorkspace();
  function gallery(){
    workspace.shell.hidden=false;
    workspace.shell.classList.add('aud-gallery');
    return workspace;
  }
  function saveActions(head,onSave){
    saveButton=button(head,t('save'),onSave,'btn-primary');
    saveButton.id='audience-save';
    if(drafts.has(draftId()))saveButton.dataset.dirty='true';
    const restore=button(head,t('revert'),()=>{drafts.delete(draftId());render();});
    restore.classList.add('aud-revert');
  }
  function layout(title,onSave){
    const {shell,left,right,top,controls}=workspace;
    shell.hidden=false;
    el(top,'strong','',t('preview'));
    button(top,t('replay'),()=>rehearse(true)).id='audience-replay';
    const head=group(left,'aud-form-head');
    el(head,'h3','',title);
    if(onSave)saveActions(head,onSave);
    return {left,right,top,controls,head};
  }
  function remember(id){view.id=last[view.tab]=id;}
  function select(tab,id=last[tab]||'',intent=''){
    if(busy)return;
    view.tab=tab;view.id=last[tab]=id;view.scene=-1;view.trial=null;view.intent=intent;
    if(model&&active())render();
  }
  const hub=window.AudienceHub.create(card);
  function releaseScope(){
    scope?.clearSecrets?.();
    scope?.dispose?.();
    scope=liveUpdate=null;
    hub.release();
  }
  function render(){
    if(!model||!active())return;
    releaseScope();
    clearTimeout(previewTimer);
    previewSeq++;
    previewData=null;
    markers();
    const {toolbar,shell,left,top,controls,right}=workspace;
    for(const slot of [toolbar,left,top,controls,right,quick])slot.replaceChildren();
    shell.classList.remove('aud-gallery');
    shell.hidden=true;
    scope=saveButton=liveUpdate=null;
    const home=view.tab==='overview';
    const list=view.tab==='alerts'&&!view.id;
    const postcard=view.tab==='alerts'&&view.id==='postcard';
    card.dataset.audienceView=view.tab;
    get('audience-obs').hidden=!home;
    bar.hidden=!(home||view.tab==='sources'&&view.id==='manual')||!shortcuts.length;
    quick.hidden=!(home||list||postcard);
    pane.hidden=!quick.hidden;
    for(const b of document.querySelectorAll('[data-audience]')){
      b.classList.toggle('active',b.dataset.audience===view.tab);
      b.setAttribute('aria-pressed',String(b.dataset.audience===view.tab));
    }
    const api={pane:toolbar,gallery,view,state,working,request,changed,mark,move,run,persist,rehearse,report,
      layout,saveActions,select,render,load,ask,trigger,fallback,setScope,drafts,draftId,remember,schedule,clearPreview};
    api.advanced=hub.advanced;
    if(home)hub.overview(api,quick);
    else if(list)hub.notifications(api,quick);
    else if(postcard)hub.postcard(api,quick);
    else if(view.tab==='goals')window.AudienceGoals.render(api);
    else window.AudienceChannels.render(api);
    view.intent='';
    if(previewHost)previewHost.classList.toggle('draggable',!!scope?.position);
    liveUpdate?.();
    if(drafts.has(draftId())&&!model.fault)pending();
    else report(model.fault?t('error.'+model.fault):'',!!model.fault);
    rendered=true;
    if(scope?.input)rehearse(true);
    else clearPreview();
  }
  function refreshLibrary(){
    for(const field of pane.querySelectorAll('[data-art]')){
      const value=field.value;
      options(field,artList(model,field.dataset.art,field.dataset.empty),value);
    }
    if(view.tab==='library'||(view.tab==='alerts'&&!view.id))render();
    else if(scope?.input)rehearse(true);
  }
  function showShortcuts(){
    bar.replaceChildren();
    bar.hidden=!(view.tab==='overview'||view.tab==='sources'&&view.id==='manual')||!shortcuts.length;
    if(shortcuts.length)el(bar,'strong','',t('hub.triggerLive'));
    for(const row of shortcuts){
      const label=(row.slot?'Alt + '+row.slot+' · ':'')+row.title;
      button(bar,label,()=>trigger(row),'').title=row.key;
    }
  }
  function sources(){
    const wrap=get('audience-output-controls');
    wrap.replaceChildren();
    const layout={separate:model.settings.separate,expectedRevision:model.revisions.layout};
    const box=F.toggle(wrap,t('separate'),layout,'separate',async()=>{
      const result=await run(()=>request('/layout',layout));
      if(result){
        model.settings.separate=result.separate;
        layout.expectedRevision=model.revisions.layout=result.revision;
      }else await load();
      box.checked=model.settings.separate;
    });
    hint(wrap,t('sourceHint'));
    const list=group(wrap);
    for(const part of ['alerts','goals','activities']){
      button(list,t('copyPart',{part:t(part)}),async()=>{
        const url=AccessAuth.sourceUrl('/audience-overlay?part='+part);
        try{await navigator.clipboard.writeText(url);report(tr('common.copied'));}
        catch{report(tr('overlayShow.copyFailed'),true);}
      });
    }
  }
  function localizeExamples(){
    for(const example of model.library.examples){
      const key='alertDesign.example.name.'+example.id.slice('studio:'.length);
      const label=tr(key);
      if(label && label!==key)example.name=label;
    }
  }
  // A saved artwork selection and a passive refresh can overlap. Wait
  // for the winning library snapshot before resolving the selected ID.
  let latestLoad;
  function load(force=false){
    if(!active())return;
    const id=++job;
    const result=loadPanel(id,force);
    latestLoad={id,result};
    return result;
  }
  async function loadPanel(my,force){
    try{
      const [result,art]=await Promise.all([request(),catalog||fetch('/alert-show/catalog.json').then(res=>res.json())]);
      if(my!==job)return latestLoad?.id===job?latestLoad.result:undefined;
      catalog=art;
      const next=JSON.stringify(result.library);
      const different=revision!==next;
      revision=next;
      const changedKeys=JSON.stringify(shortcuts)!==JSON.stringify(result.settings.shortcuts);
      const sceneChanged=model?.revisions?.scene!==result.revisions.scene;
      const changedSource=model?.settings.separate!==result.settings.separate;
      const accessChanged=view.tab==='sources' && model?.local!==result.local;
      const updated=revisionFor(model)!==revisionFor(result) ||
        view.tab==='goals' && Object.keys(model?.revisions.goals||{}).join()!==Object.keys(result.revisions.goals).join() ||
        view.tab==='alerts' && !view.id && JSON.stringify(model?.revisions.channels)!==JSON.stringify(result.revisions.channels);
      model={...result,catalog};
      localizeExamples();
      if(different)window.AlertEditorHost.bindings(model.library);
      get('audience-obs-mode').textContent=tr(model.output==='standalone'?'overlayShow.outputStandalone':'overlayShow.outputLyrics');
      shortcuts=result.settings.shortcuts;
      if(!active())return;
      if(changedKeys||force||!rendered)showShortcuts();
      if(changedSource||force||!rendered)sources();
      if(force||accessChanged||!rendered||updated && !drafts.has(draftId()) && !pane.contains(document.activeElement))render();
      else{
        if(different)refreshLibrary();
        else if(sceneChanged && reference.context && scope?.position)schedule();
        liveUpdate?.();
        if(result.fault)report(t('error.'+result.fault),true);
        else if(stale())report(t('error.STALE_CONFIG'),true);
      }
      return true;
    }catch(err){
      if(my!==job)return latestLoad?.id===job?latestLoad.result:undefined;
      report(errorText(err),true);
    }
  }
  function refresh(){
    if(!active()||refreshTimer)return;
    refreshTimer=setTimeout(()=>{
      refreshTimer=null;
      // A settings broadcast can arrive before its save response. A passive
      // refresh must not supersede the save's reload and leave the old revision
      // attached to a focused form. Recheck external changes once it settles.
      if(busy)refresh();
      else load();
    },240);
  }
  function enter(){
    if(active())load(true);
    else{releaseScope();clearPreview();rendered=false;job++;}
  }
  for(const b of document.querySelectorAll('[data-audience]')){
    b.onclick=()=>select(b.dataset.audience,['alerts','sources','overview'].includes(b.dataset.audience)?'':undefined);
  }
  document.addEventListener('view:change',enter);
  document.addEventListener('audience:navigate',({detail})=>{
    const {tab,id=''}=detail||{};
    if(!Object.hasOwn(last,tab))return;
    if(id&&!(tab==='alerts'&&[...E.inputs,'postcard','shortcuts'].includes(id)||
      tab==='sources'&&['youtube','nekolive','twitch','manual'].includes(id)))return;
    select(tab,id);
  });
  window.addEventListener('audience-source-change',()=>{if(active())liveUpdate?.();});
  for(const event of ['overlay-show:status','overlay-show:play','overlay-show:clear']){
    SocketClient.on(event,()=>scope?.refreshOverview?.());
  }
  SocketClient.on('overlay-show:settings',refresh);
  document.addEventListener('keydown',e=>{
    if(!e.altKey||e.repeat||e.ctrlKey||e.metaKey||e.shiftKey||e.defaultPrevented||document.querySelector('dialog[open],.modal:not([hidden]):not(.hidden)')||
      e.target.closest?.('input,textarea,select,[contenteditable="true"]'))return;
    const key=/^Digit([1-9])$/.exec(e.code);
    const row=key&&shortcuts.find(r=>r.slot===Number(key[1]));
    if(!row)return;
    e.preventDefault();
    trigger(row);
  });
  window.addEventListener('i18n:change',()=>{if(active()&&model){localizeExamples();showShortcuts();sources();render();}});
  window.addEventListener('alert-library-change',refresh);
  SocketClient.on('audience:changed',event=>{
    if(Array.isArray(event?.shortcuts)){shortcuts=event.shortcuts;if(active())showShortcuts();}
    refresh();
  });
  SocketClient.on('connection-change',connected=>{
    if(!connected){scope?.clearSecrets?.();shortcuts=[];showShortcuts();scope?.offline?.();clearPreview();return;}
    request('/shortcuts').then(result=>{shortcuts=result.items;}).catch(()=>{});
    if(active())load(true);
  });
  if(SocketClient.connected()){
    request('/shortcuts').then(result=>{shortcuts=result.items;}).catch(()=>{});
    enter();
  }
})();
