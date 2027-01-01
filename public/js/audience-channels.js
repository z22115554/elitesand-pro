(function(){
  'use strict';
  const E=window.AlertEvents, F=window.AudienceFields, R=window.AlertRouting;
  const {t,tr,el,hint,group,grid,button,input,toggle,menu,picker,fold,artwork,provider,typeName,phase,edit}=F;
  const goBack=(api,strip)=>button(strip,t('back'),()=>api.select('alerts',''));
  function channel(api,type){
    const activity=E.activities.includes(type),classic=E.native.includes(type);
    const {state,pane,changed,mark}=api;
    const config=api.working(state().settings.channels[type]);
    const strip=group(pane,'aud-selector');
    if(activity){
      const tabs=el(strip,'div','segmented wrap');
      for(const k of E.activities){
        const b=button(tabs,typeName(k),()=>api.select('activities',k));
        b.className=k===type?'active':'';
        b.dataset.activity=k;
        b.setAttribute('aria-pressed',String(k===type));
      }
    }else{
      goBack(api,strip);
      menu(strip,t('moreAlerts'),F.eventList(E.inputs),type,v=>api.select('alerts',v)).id='audience-alert-type';
    }
    const save=()=>api.persist('/channel',{type,config});
    const {left,controls,top,right}=api.layout(typeName(type),save);
    toggle(left,t(activity?'subscribe':['sub','resub'].includes(type)?'enableSubscription':'enableAlert'),config,'enabled',mark);
    const status=provider(left,type,api);
    if(type==='firstChat')hint(left,t('firstChatHint'));
    if(type==='reward')hint(left,t('rewardHint'));
    if(type==='chat')hint(left,t('chatHint'));
    if(type==='custom')button(left,t('shortcuts'),()=>api.select('alerts','shortcuts'));
    if(['membership','superchat'].includes(type))button(left,t('youtube'),()=>api.select('alerts','youtube'));
    const art=artwork(left,api,config,'designId',type,t('template'),t(classic?'tierDefault':'automatic'));
    if(classic){
      const note=hint(left,'');
      const describe=()=>{
        const library=api.state().library;
        const assigned=library.active[type]===config.designId;
        const copy=config.designId && !assigned &&
          (library.staged.includes(config.designId)||!library.items.some(r=>r.id===config.designId && r.event===type));
        note.textContent=t(!config.designId?'tierPreview':copy?'copyOnApply':
          library.staged.includes(config.designId)?'stagedPreview':'rulePriority');
      };
      art.addEventListener('change',describe);
      const sample=sampleForm(api,controls,type,config);
      api.setScope({config,sync:()=>{status();describe();},input:()=>({type,config,sample})});
      return;
    }
    const throttled=(parent)=>input(parent,t('cooldown'),config,'cooldownSec',mark,{min:0,max:86400,step:1});
    if(activity){
      const stages=R.phases.filter(id=>window.AlertActivities.sample(type,id));
      if(type==='hype')toggle(left,t('showLeaders'),config,'showNames',changed);
      if(type==='twitchGoal')input(left,t('optionalKey'),config,'key',changed,{placeholder:'follow'});
      F.placement(left,api,config);
      const cues=fold(left,t('cueArt'),Object.values(config.cues).some(Boolean));
      hint(cues,t('cueHint'));
      for(const id of stages)artwork(cues,api,config.cues,id,type,phase(id),t('none'),false);
      throttled(cues);
      let step='progress';
      const keys=group(controls);
      function choose(id){
        step=id;
        for(const btn of keys.children){
          btn.classList.toggle('btn-primary',btn.dataset.phase===step);
          btn.setAttribute('aria-pressed',String(btn.dataset.phase===step));
        }
        cue.hidden=!config.cues[step];
      }
      for(const id of stages)button(keys,phase(id),()=>{choose(id);api.rehearse();},'').dataset.phase=id;
      const cue=button(controls,t('tryCue'),()=>api.rehearse(true,true));
      cue.id='audience-preview-cue';
      choose(step);
      const current=el(right,'div','aud-actual');
      const sync=()=>{
        status();
        current.replaceChildren();
        el(current,'strong','',t('live'));
        const live=api.state().activities.filter(r=>r.type===type);
        if(!live.length)hint(current,t('inactive'));
        for(const row of live){
          const line=group(current);
          el(line,'span','aud-ellipsis',row.title||typeName(type));
          el(line,'span','aud-number',row.target ? row.current+' / '+row.target:row.total);
          el(line,'span','',phase(row.visualPhase||row.phase));
        }
      };
      api.setScope({config,sync,position:()=>config.placement,input:()=>{
        choose(step);
        return {type,phase:step,config};
      }});
    }else{
      if(['chat','custom','reward'].includes(type))F.eventKey(left,type,config,changed);
      const thresholds=grid(left);
      if(E.metrics[type])input(thresholds,t('minimum')+' · '+(type==='superchat'?'TWD':F.variable(E.metrics[type])),config,'min',changed,{min:0,step:.001});
      throttled(thresholds);
      toggle(left,t('showName'),config,'showNames',changed);
      toggle(left,t('showMessage'),config,'showMessage',changed);
      if(type!=='firstChat'){
        const routes=fold(left,t(E.variants[type]?'variants':'routes'),config.routes.length>0||!!config.key&&!!E.variants[type]);
        function paint(){
          routes.replaceChildren();
          if(!['chat','custom','reward'].includes(type))F.eventKey(routes,type,config,changed);
          hint(routes,t(E.variants[type]?'variantHint':'routeHint'));
          const keys=E.variants[type];
          for(const row of config.routes){
            const block=el(routes,'div','aud-route');
            let last=row.key;
            F.eventKey(block,type,row,()=>{
              const duplicate=keys && config.routes.find(r=>r!==row && r.key===row.key);
              if(duplicate){duplicate.key=last;paint();}else refresh();
              last=row.key;
              changed();
            },'route');
            artwork(block,api,row,'designId',type,t('template'),t('automatic'),false);
            button(block,t('remove'),()=>{config.routes.splice(config.routes.indexOf(row),1);changed();paint();});
          }
          const next=()=>keys?.find(key=>!config.routes.some(r=>r.key===key));
          const add=button(routes,t('addRoute'),()=>{
            config.routes.push({key:next()||'',designId:''});
            mark();paint();
          });
          add.id='audience-add-route';
          function refresh(){add.disabled=config.routes.length>=32 || !!keys && !next();}
          refresh();
        }
        paint();
      }
      const sample=sampleForm(api,controls,type,config);
      api.setScope({config,sync:status,input:()=>({type,config,sample})});
    }
  }

  function sampleForm(api,controls,type,config){
    const sample={...E.sample(),title:typeName(type),message:type==='chat'?config.key||'Hello!':'Hello!',
      key:config.key||E.variants[type]?.[0]||'',currency:'TWD',amount:500};
    const form=grid(controls);
    for(const field of ['name',...E.fields[type]]){
      if(field==='key'){F.eventKey(form,type,sample,api.schedule,'sample');continue;}
      const numeric=E.numeric.includes(field)||field==='amount';
      input(form,F.variable(field),sample,field,api.schedule,numeric?{min:0,step:field==='amount'?0.01:1}:{size:field==='name'?60:120});
    }
    if(['donation','superchat'].includes(type))input(form,t('currency'),sample,'currency',api.schedule,{size:3});
    return sample;
  }
  function shortcuts(api){
    const config=api.working({items:api.state().settings.shortcuts});
    const bar=group(api.pane,'aud-selector');
    goBack(api,bar);
    button(bar,t('customSetup'),()=>api.select('alerts','custom'));
    const save=()=>api.persist('/shortcuts',config);
    const panel=el(api.pane,'div','aud-manager');
    const header=group(panel,'aud-form-head');
    el(header,'h3','',t('shortcuts'));
    api.saveActions(header,save);
    if(!api.state().settings.channels.custom.enabled)hint(panel,t('shortcutHint'));
    hint(panel,t('shortcutKeys'));
    const rows=el(panel,'div','aud-command-list');
    function render(){
      rows.replaceChildren();
      config.items.forEach((item,i)=>{
        const row=el(rows,'div','aud-command');
        const inputs=grid(row,'aud-command-fields');
        input(inputs,t('title'),item,'title',api.mark,{size:80});
        input(inputs,t('key'),item,'key',api.mark);
        menu(inputs,t('hotkey'),Array.from({length:10},(_,i)=>[i,i?'Alt + '+i:t('none')]),item.slot,
          v=>{item.slot=+v;api.mark();});
        button(inputs,t('remove'),()=>{config.items.splice(i,1);api.mark();render();});
        const params=grid(fold(row,t('parameters')),'aud-arguments');
        input(params,tr('alertDesign.name'),item,'name',api.mark,{size:60});
        input(params,F.variable('count'),item,'count',api.mark,{min:0,max:9999999});
        input(params,F.variable('message'),item,'message',api.mark,{size:140});
      });
      if(config.items.length<24)button(rows,t('addShortcut'),()=>{
        const n=config.items.length+1;
        config.items.push({title:'',key:'cue-'+n,slot:0,name:'',message:'',count:1});
        api.mark();render();
        rows.querySelector('.aud-command:last-of-type input')?.focus();
      },'').id='audience-add-shortcut';
    }
    render();
    api.setScope({config});
  }

  function youtube(api){
    goBack(api,group(api.pane,'aud-selector'));
    const panel=el(api.pane,'div','aud-manager');
    el(panel,'h3','',t('youtube'));
    const status=hint(panel,'');
    const sync=()=>{
      const info=api.state().youtube;
      status.textContent=[t('state.'+info.state),info.videoId,info.code?t('yt.'+info.code):''].filter(Boolean).join(' · ');
    };
    api.setScope({sync});
    hint(panel,t('youtubeHint'));
    if(!api.state().local)return hint(panel,t('error.LOCAL_ONLY'));
    const form=grid(panel);
    const values={videoId:api.state().youtube.videoId||''};
    input(form,t('videoId'),values,'videoId',null,{placeholder:'YouTube URL / ID',size:250});
    const secret=el(F.host(form,t('apiKey')),'input','input');
    secret.type='password';secret.maxLength=128;secret.autocomplete='off';secret.spellcheck=false;
    const actions=group(panel);
    const commit=stop=>api.run(async()=>{
      let videoId=values.videoId.trim();
      try{
        const parsed=new URL(videoId);
        if(['youtu.be','www.youtube.com','m.youtube.com','youtube.com'].includes(parsed.hostname))
          videoId=parsed.searchParams.get('v')||parsed.pathname.split('/').filter(Boolean).at(-1);
      }catch{}
      const body=stop?{stop:true}:{videoId,apiKey:secret.value.trim()};
      secret.value='';
      try {api.state().youtube=await api.request('/youtube',body);sync();}
      finally{delete body.apiKey;}
    });
    button(actions,t('connect'),()=>commit(false),'btn-primary');
    button(actions,t('stop'),()=>commit(true));
    for(const type of ['membership','superchat'])button(actions,typeName(type),()=>api.select('alerts',type));
  }

  function library(api){
    const {library,catalog}=api.state();
    const all=[...library.items,...library.examples,...E.native.flatMap(type=>F.presets(catalog,type))];
    let selected=all.find(r=>r.id===api.view.id)||all[0];
    if(!selected)return;
    api.remember(selected.id);
    const tools=group(api.pane,'aud-selector');
    const filters={event:'',query:''};
    const {left,top:source,controls:slot}=api.gallery();
    const list=el(left,'div','aud-gallery-list');
    const blank=()=>edit('',filters.event||selected.event,{blank:true});
    menu(tools,tr('alertDesign.event'),[['',t('all')],...F.eventList(E.events)],'',id=>{filters.event=id;render(true);});
    input(tools,t('search'),filters,'query',()=>render(true),{size:80});
    button(tools,tr('alertDesign.newBlank'),blank,'btn-primary');
    button(tools,t('media'),()=>edit('',selected.event,{media:true}));
    const name=el(source,'strong');
    const replay=button(source,t('replay'),()=>api.rehearse(true));
    const controls=group(slot,'aud-gallery-actions');
    const target=menu(controls,t('useFor'),F.eventList(E.events),selected.event,()=>{syncBinding();api.rehearse(true);});
    target.id='audience-library-target';
    const open=button(controls,t('edit'),()=>edit(selected.id,target.value),'btn-primary');
    open.id='audience-library-edit';
    const binding=button(controls,t('apply'),()=>api.run(async()=>{
      if(target.disabled || target.value!==selected.event || !library.items.includes(selected))return;
      const event=selected.event;
      const active=library.active[event]===selected.id;
      await window.AlertEditorHost.request('/activate','POST',{event,id:active?'':selected.id});
      await api.load(true);
      api.report(t('saved'));
    }));
    function syncBinding(){
      // Applying a saved project only affects its native event. Conversions
      // must first go through the editor and be saved for the new event.
      binding.hidden=target.disabled || target.value!==selected.event || !library.items.includes(selected);
      binding.textContent=library.active[selected.event]===selected.id?t('unapply'):t('apply');
    }
    function choose(item){
      selected=item;
      api.remember(item.id);
      name.textContent=item.name;
      target.disabled=open.disabled=replay.disabled=false;
      target.value=item.event;
      syncBinding();
      for(const b of list.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.id===item.id));
      api.setScope({input:()=>({type:target.value,library:selected.id})});
      api.schedule();
    }
    function render(selectFirst){
      list.replaceChildren();
      const match=all.filter(r=>(!filters.event||r.event===filters.event)&&
        (r.name+' '+typeName(r.event)).toLowerCase().includes(filters.query.trim().toLowerCase()));
      if(!match.length){
        hint(list,t('notFound'));
        name.textContent='';
        target.disabled=open.disabled=replay.disabled=true;
        target.selectedIndex=-1;
        syncBinding();
        api.setScope(null);
        api.clearPreview();
        return;
      }
      let previous;
      for(const row of match){
        const section=row.id.startsWith('preset:')?'classic':row.id.startsWith('studio:')?'examples':'mine';
        if(previous!==section)el(list,'h4','',t(section));
        previous=section;
        const option=button(list,'',()=>choose(row));
        option.dataset.id=row.id;
        el(option,'span','aud-ellipsis',row.name);
        el(option,'small','',[typeName(row.event),library.active[row.event]===row.id?t('on'):'',
          library.staged.includes(row.id)?t('draft'):''].filter(Boolean).join(' · '));
      }
      if(selectFirst && match.length && !match.includes(selected))selected=match[0];
      choose(selected);
    }
    render(false);
  }
  function render(api){
    const {tab,id}=api.view;
    if(tab==='library')return library(api);
    if(id==='shortcuts')return shortcuts(api);
    if(id==='youtube')return youtube(api);
    channel(api,id);
  }
  window.AudienceChannels={render};
})();
