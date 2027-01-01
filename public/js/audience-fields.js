/* Shared, DOM-only controls for the broadcaster panel. These never write
 * project data, evaluate text, or access an event provider. */
(function(){
  'use strict';
  const E=window.AlertEvents, D=window.AlertDesign;
  const tr=(key,params)=>window.I18n.t(key,params);
  const t=(key,params)=>tr('audience.'+key,params);
  const typeName=type=>tr(E.labels[type]);
  const variable=key=>{const id=E.variableKey(key);return tr(id.includes('.')?id:'alertDesign.'+id);};
  const phase=id=>tr('alertDesign.phase.'+id);
  function el(parent,tag,css,content){
    const node=document.createElement(tag);
    if(css)node.className=css;
    if(content!=null)node.textContent=content;
    if(parent)parent.appendChild(node);
    return node;
  }
  const group=(parent,css='')=>el(parent,'div','aud-actions '+css);
  const grid=(parent,css='')=>el(parent,'div','aud-grid '+css);
  const hint=(parent,content)=>el(parent,'p','field-hint',content);
  function button(parent,title,fn,css='btn-ghost'){
    const b=el(parent,'button','btn btn-sm '+css,title);
    b.type='button';
    b.onclick=fn;
    return b;
  }
  function fold(parent,title,open=false){
    const box=el(parent,'details','aud-fold');
    el(box,'summary','',title);
    box.open=open;
    return el(box,'div','aud-fold-content');
  }
  function host(parent,title){
    const wrap=el(parent,'label','aud-field');
    if(title)el(wrap,'span','',title);
    return wrap;
  }
  function input(parent,label,obj,key,change,opts={}){
    const field=el(host(parent,label),'input','input');
    const numeric=opts.min!=null||opts.max!=null;
    field.type=opts.type || (numeric?'number':'text');
    field.value=obj[key]??'';
    field.dataset.field=key;
    if(opts.placeholder)field.placeholder=opts.placeholder;
    if(numeric){
      field.min=opts.min??0;
      field.max=opts.max??1e12;
      field.step=opts.step??1;
    }else field.maxLength=opts.size||120;
    field.oninput=()=>{
      if(numeric&&!Number.isFinite(field.valueAsNumber))return;
      obj[key]=numeric?Math.min(+field.max,Math.max(+field.min,field.valueAsNumber)):field.value;
      change?.(key,obj[key]);
    };
    field.onchange=()=>{if(numeric)field.value=obj[key]??'';};
    if(opts.drag){
      window.AlertDesk.scrub(field, null, 'aud-scrub');
    }
    return field;
  }
  function toggle(parent,title,obj,key,change){
    const row=el(parent,'label','aud-toggle');
    el(row,'span','',title);
    const wrap=el(row,'span','switch');
    const box=el(wrap,'input');
    box.type='checkbox';
    box.checked=!!obj[key];
    box.dataset.field=key;
    el(wrap,'span','track');
    box.onchange=()=>{obj[key]=box.checked;change?.(key,box.checked);};
    return box;
  }
  function options(select,list,value){
    select.replaceChildren();
    for(const item of list){
      if(item.group){
        const group=el(select,'optgroup');
        group.label=item.group;
        for(const [k,v] of item.options)group.append(new Option(v,k));
      }else select.add(new Option(item[1],item[0]));
    }
    select.value=String(value??'');
  }
  function menu(parent,title,list,value,change){
    const field=el(host(parent,title),'select','input');
    options(field,list,value);
    field.onchange=()=>change(field.value);
    return field;
  }
  function picker(parent,title,items,obj,key,change){
    const select=menu(parent,title,items,obj[key],value=>{obj[key]=value;change?.(key,value);});
    select.dataset.field=key;
    return select;
  }
  function eventKey(parent,type,obj,change,mode='filter'){
    const variants=E.variants[type];
    if(!variants){
      const label=mode==='sample'?variable('key'):t(type==='chat'?'keyword':mode==='route'?'key':type==='reward'?'rewardKey':'optionalKey');
      return input(parent,label,obj,'key',change);
    }
    const list=variants.map(key=>[key,t('variant.'+key)]);
    if(mode==='filter')list.unshift(['',t('all')]);
    if(obj.key && !variants.includes(obj.key))list.push([obj.key,obj.key]);
    return picker(parent,t('variant'),list,obj,'key',change);
  }
  const eventList=types=>types.map(type=>[type,typeName(type)]);
  function presets(catalog,type){
    return D.choices(type,catalog).map(v=>{
      const id='preset:'+type+':'+v.tier+':'+v.index;
      const key=(v.tier[0]==='d'?'donation.v.':'alertShow.v.')+v.tier+'.'+v.index;
      const name=tr(key);
      return {id,event:type,name:v.tier.toUpperCase()+' · '+(name===key?v.name:name)};
    });
  }
  function artList({library,catalog},type,empty=t('automatic')){
    const list=empty==null?[]:[['',empty]];
    const add=(group,rows)=>{
      if(rows.length)list.push({group,options:rows.map(item=>[item.id,
        (item.event===type?'':typeName(item.event)+' · ')+item.name+(library.staged.includes(item.id)?' · '+t('draft'):'')])});
    };
    const first=items=>[...items.filter(p=>p.event===type),...items.filter(p=>p.event!==type)];
    add(t('mine'),first(library.items));
    add(t('examples'),first(library.examples));
    for(const key of E.native)add(t('classic')+' · '+typeName(key),presets(catalog,key));
    return list;
  }
  function edit(id,event,extra={},onSelect){
    const input=!id?{}:id.startsWith('studio:')?{template:id.slice(7)}:
      id.startsWith('preset:')?{preset:id}:{item:id};
    window.AlertEditorHost.launch({...input,event,...extra},onSelect);
  }
  function artwork(parent,api,obj,key,type,label,empty=t('automatic'),canEdit=true){
    const wrap=group(parent,'aud-artwork');
    const select=picker(wrap,label,artList(api.state(),type,empty),obj,key,api.changed);
    select.dataset.art=type;
    select.dataset.empty=empty;
    if(canEdit)button(wrap,t('edit'),()=>{
      const library=api.state().library;
      const src=obj[key]||library.active[type]||api.fallback(type);
      const existing=library.items.find(item=>item.id===src && item.event===type);
      const picked=obj[key];
      const onSelect=async id=>{
        if(!select.isConnected || picked!==obj[key] && id!==obj[key])return api.report(t('inLibrary'));
        try{
          await api.load();
          const item=api.state().library.items.find(r=>r.id===id && r.event===type);
          if(!item || !select.isConnected || picked!==obj[key] && id!==obj[key])return api.report(t('inLibrary'));
          obj[key]=id;select.value=id;
          select.dispatchEvent(new Event('change'));
          api.report(t('broughtBack'));
        }catch{api.report(t('error.failed'),true);}
      };
      edit(src,type,{},existing && library.linked.includes(existing.id) && (obj[key] || empty===t('automatic')) ? null : onSelect);
    });
    return select;
  }
  function placement(parent,api,config){
    const p=config.placement;
    const box=fold(parent,t('position'));
    const fields=grid(box,'aud-position');
    for(const [key,[,min,max]] of Object.entries(window.AlertRouting.axes)){
      input(fields,['x','y'].includes(key)?key.toUpperCase():t(key),p,key,()=>api.move(p),{min,max,drag:true});
    }
    const align=group(box);
    for(const [id,x,y] of [['left',480,540],['center',960,540],['right',1440,540],['top',960,220],['bottom',960,860]]){
      button(align,t(id),()=>{p.x=x;p.y=y;api.move(p,true);});
    }
    const contrast={during:p.during??100};
    input(box,t('during'),contrast,'during',()=>{
      p.during=contrast.during;
      api.move(p);
    },{min:0,max:100,drag:true});
    hint(box,t('drag'));
    return box;
  }
  const youtubeSources=()=>[['onecomme','OneComme'],['streamerbot','Streamer.bot'],
    ['streamelements','StreamElements'],['manual',t('yt.manual')]];
  const youtubeLabel=code=>t(code==='live'?'yt.connected':'state.'+code);
  function eventTime(at,key){
    if(!Number.isFinite(at)||at<=0)return '';
    const time=new Date(at).toLocaleString(window.I18n.current(),{
      month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit'});
    return t(key,{time});
  }
  function youtubeNote(info){
    let code=info.code;
    if(info.source==='onecomme'){
      if(code==='auth')code='pairing';
      if(code==='limited'&&info.state==='live')code='partial';
    }
    if(code==='network'&&['onecomme','streamerbot'].includes(info.source))code='localNetwork';
    return code?t('yt.'+code):'';
  }
  function sourceRows(model){
    // Read through the same owners as the account settings. Summary rows are
    // display-only projections: no login codes, credentials or raw responses.
    const tw=window.TwitchAudienceSource?.status(),neko=window.DonationShowPanel?.source?.status();
    const yt=model?.youtube||{},shortcuts=model?.settings?.shortcuts||[];
    const initial=s=>!s||s.readFailed?'error':!s.loaded?'connecting':'';
    const ts=initial(tw)||(!tw.configured?'off':tw.userCode?'waiting':!tw.authorized?'idle':
      tw.connectionState==='reconnecting'?'retrying':tw.subscriptionState==='error'?'error':
      tw.subscriptionState==='subscribing'?'connecting':
      tw.connected?'ready':'connecting');
    const ns=initial(neko)||(neko.waiting?'waiting':neko.needsReauth?'authorization_required':
      !neko.connected?'idle':neko.hasError?'error':neko.polling?'ready':'paused');
    const ys=yt.state||'idle';
    const tAt=tw?.connected?tw.lastConnectedAt:tw?.lastDisconnectedAt;
    const row=(id,name,state,detail,at,key,text=t('state.'+state))=>({
      id,name,state,text,detail,at:at||0,timeLabel:at?eventTime(at,key):'',
    });
    const label=(s,state)=>!s||s.readFailed?t('source.unavailable'):
      state==='waiting'?t('source.pending'):state==='paused'?t('source.pausedState'):
      state==='error'?t(s===tw?'source.eventsUnavailable':'source.readError'):t('state.'+state);
    return [
      row('twitch','Twitch',ts,tw?.name||t('source.twitchEvents'),tAt,
        tw?.connected?'source.connectedAt':'source.disconnectedAt',label(tw,ts)),
      row('youtube',t('youtube'),ys,youtubeNote(yt)||youtubeSources().find(([key])=>key===yt.source)?.[1]||t('yt.source'),
        yt.lastAt,yt.lastTest?'yt.testAt':'yt.lastAt',youtubeLabel(ys)),
      row('nekolive','NekoLive',ns,neko?.name||typeName('donation'),neko?.lastPollAt,'source.polledAt',label(neko,ns)),
      row('manual',t('source.manual'),'ready',shortcuts.length?t('source.count',{count:shortcuts.length}):
        t('source.manualEvents'),0,'',t('source.available')),
    ];
  }
  function youtubeStatus(label,info){
    const code=info?.state||'idle';
    if(label.dataset.state===code)return;
    label.dataset.state=code;
    label.textContent=youtubeLabel(code);
  }
  function youtubeLink(parent,api){
    const link=button(parent,'',()=>api.select('sources','youtube'),'aud-yt-link');
    link.id='audience-youtube';
    el(link,'span','',t('youtube'));
    const label=el(link,'span','aud-yt-state');
    return ()=>youtubeStatus(label,api.state().youtube);
  }
  function provider(parent,type,api){
    const status=el(parent,'div','aud-provider');
    status.dataset.provider=type;
    const render=()=>{
      const info=type==='follow'?api.state().follow:api.state().twitch?.[type];
      status.replaceChildren();
      const code=type==='follow'?(info?.ready?'ready':info?.authorized?'disconnected':'authorization_required'):info?.state;
      if(!code||code==='off'){status.hidden=true;return;}
      status.hidden=false;
      el(status,'span','field-hint',typeName(type)+' · '+t('state.'+code));
      status.dataset.state=code;
      if(['revoked','authorization_required','disconnected','error'].includes(code))
        button(status,t('hub.manage'),()=>api.select('sources','twitch'));
    };
    render();
    return render;
  }
  window.AudienceFields={el,group,grid,button,hint,fold,host,input,toggle,options,menu,picker,eventList,eventKey,
    variable,phase,typeName,t,tr,presets,artList,edit,artwork,placement,provider,
    sourceRows,eventTime,youtubeSources,youtubeNote,youtubeLink,youtubeStatus};
})();
