(function(){
  'use strict';
  const E=window.AlertEvents, F=window.AudienceFields, R=window.AlertRouting;
  const {t,tr,el,hint,group,grid,button,input,toggle,menu,picker,fold,artwork,provider,typeName,phase,edit}=F;
  function goBack(api,strip){
    if(api.view.tab!=='sources')return button(strip,t('back'),()=>api.select('alerts',''));
    const b=button(strip,t('source.back'),()=>api.select('sources',''));
    b.dataset.sourceBack='';
    return b;
  }
  function channel(api,type){
    const activity=E.activities.includes(type),classic=E.native.includes(type);
    const {state,pane,changed,mark}=api;
    const config=api.working(state().settings.channels[type]);
    const adding=type==='custom'&&api.view.intent==='add'&&config.routes.length<32;
    const configuring=type==='chat'&&api.view.intent==='configure';
    if(adding){
      const used=new Set([config.key,...config.routes.map(r=>r.key)].map(key=>key.trim().toLowerCase()));
      let n=1;
      while(used.has('cue-'+n))n++;
      config.routes.push({key:'cue-'+n,designId:''});
    }
    if(configuring)config.enabled=true;
    const strip=group(pane,'aud-selector');
    if(activity){
      const tabs=el(strip,'div','segmented wrap');
      for(const k of E.activities){
        const b=button(tabs,typeName(k),()=>api.select('activities',k));
        b.className=k===type?'active':'';
        b.dataset.activity=k;
        b.setAttribute('aria-pressed',String(k===type));
      }
      for(const id of ['christmas','moon','halloween']){
        const nav=document.querySelector('.nav-item[data-nav="'+id+'"]');
        if(nav&&!nav.hidden)button(strip,nav.querySelector('.nav-label').textContent,()=>nav.click()).dataset.seasonal=id;
      }
    }else{
      goBack(api,strip);
      menu(strip,t('moreAlerts'),F.eventList(E.inputs),type,v=>api.select('alerts',v)).id='audience-alert-type';
    }
    const save=()=>api.persist('/channel',{type,config});
    const {left,controls,top,right}=api.layout(typeName(type),save);
    toggle(left,t(activity?'subscribe':['sub','resub'].includes(type)?'enableSubscription':'enableAlert'),config,'enabled',mark);
    const twitch=provider(left,type,api);
    const youtube=['membership','superchat','gift'].includes(type)?F.youtubeLink(left,api):null;
    const status=()=>{twitch();youtube?.();};
    if(type==='firstChat')hint(left,t('firstChatHint'));
    if(type==='reward')hint(left,t('rewardHint'));
    if(type==='chat')hint(left,t('chatHint'));
    if(type==='custom'){
      hint(left,t('hub.addHint'));
      button(left,t('shortcuts'),()=>api.select('alerts','shortcuts'));
    }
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
      api.advanced?.(left,type);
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
      if(adding||configuring){
        mark();
        const key=adding?[...left.querySelectorAll('.aud-route [data-field="key"]')].at(-1):left.querySelector('[data-field="key"]');
        key.focus();
        key.select();
        if(adding){
          const sampleKey=controls.querySelector('[data-field="key"]');
          sample.key=sampleKey.value=key.value;
          key.addEventListener('input',()=>{sample.key=sampleKey.value=key.value;});
        }
      }
    }
  }

  function sampleForm(api,controls,type,config){
    const sample={...E.sample(),title:typeName(type),message:type==='chat'?config.key||'Hello!':'Hello!',
      key:config.key||config.routes?.[0]?.key||E.variants[type]?.[0]||'',currency:'TWD',amount:500};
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

  function youtubeAlerts(panel,api,run){
    const list=el(panel,'section','aud-yt-alerts');
    el(list,'h4','',t('alerts'));
    hint(list,t('yt.alertHint'));
    const updates=['membership','superchat','gift'].map(type=>{
      const name=type==='gift'?t('yt.gift'):typeName(type);
      const line=el(list,'div','aud-yt-alert');
      const draft=()=>api.drafts.has('alerts/'+type);
      const box=toggle(line,name,{},'enabled',(_,enabled)=>{
        // Only change the live switch. Never overwrite a pending artwork draft.
        const {settings,revisions}=api.state();
        const saved=settings.channels[type];
        box.checked=saved.enabled;
        if(draft())return;
        const change={type,config:{...saved,enabled},expectedRevision:revisions.channels[type]};
        run(async()=>{
          const result=await api.request('/channel',change);
          await api.load();
          if(result.notPersisted)api.report(t('error.savingSettings'),true);
        });
      });
      box.dataset.ytToggle=type;
      const state=el(line,'span','aud-yt-indicator');
      const setup=button(line,t('configure'),()=>api.select('alerts',type));
      setup.dataset.ytSettings=type;
      setup.setAttribute('aria-label',name+' · '+t('configure'));
      return busy=>{
        box.checked=!!api.state().settings.channels[type].enabled;
        box.disabled=busy||draft();
        state.textContent=draft()?t('pending'):tr(box.checked?'common.on':'common.off');
        state.classList.toggle('aud-yt-on',box.checked);
        setup.disabled=busy;
      };
    });
    return busy=>updates.forEach(update=>update(busy));
  }

  function youtube(api){
    goBack(api,group(api.pane,'aud-selector'));
    const panel=el(api.pane,'div','aud-manager aud-yt');
    const header=group(panel,'aud-yt-header');
    el(header,'h3','',t('youtube'));
    const status=el(header,'span','aud-yt-state');
    status.id='audience-youtube-status';
    status.setAttribute('role','status');
    const current=()=>api.state().youtube||{};
    if(!api.state().local){
      hint(panel,t('error.LOCAL_ONLY'));
      api.setScope({sync:()=>F.youtubeStatus(status,current())});
      return;
    }
    const sources=F.youtubeSources();
    const picker=menu(panel,t('yt.source'),sources,current().source||'onecomme',()=>{
      if(!api.state().fault)api.report();
      editSource();sync();
    });
    picker.id='audience-youtube-source';
    const feedback=el(panel,'div','aud-yt-feedback');
    const error=hint(feedback,'');
    error.classList.add('aud-error');
    error.setAttribute('role','status');
    const receipt=hint(feedback,'');
    receipt.id='audience-youtube-last';
    const fields=el(panel,'div','aud-yt-fields');
    const actions=group(panel,'aud-yt-actions');
    const action=(parent,id,text,fn,css)=>{
      const b=button(parent,text,fn,css);
      b.dataset.ytAction=id;
      return b;
    };
    const connect=action(actions,'connect',t('connect'),()=>editor.connect(),'btn-primary');
    const stop=action(actions,'stop',t('stop'),()=>send({action:'stop'}));
    const switching=hint(actions,'');
    const refresh=action(actions,'refresh',t('yt.refresh'),()=>run(async()=>{
      if(await api.load() && panel.isConnected && !api.state().fault)api.report(t('yt.checked'));
    }));
    const alerts=youtubeAlerts(panel,api,run);
    let busy=false,editor;
    function run(fn){
      if(!panel.isConnected||!api.state().local)return;
      return api.run(async()=>{
        busy=true;api.report();sync();
        try{await fn();}
        catch(err){
          if(['STALE_CONFIG','YOUTUBE_BUSY'].includes(err.message))await api.load();
          if(panel.isConnected)throw err;
        }finally{busy=false;sync();}
      });
    }
    function clearSecrets(){
      for(const field of fields.querySelectorAll('input[type="password"]'))field.value='';
    }
    function send(body){
      return run(async()=>{
        const upgrading=body.action==='install'&&current().plugin==='outdated';
        if(body.action==='connect')clearSecrets();
        let result;
        try{result=await api.request('/youtube',body);}
        finally{delete body.apiKey;delete body.password;delete body.token;}
        if(panel.isConnected){
          api.state().youtube=result;
          sync();
          if(body.action==='install'&&!result.code&&result.plugin==='installed')
            api.report(t(upgrading?'yt.outdated':'yt.installed'));
        }
        // Supersede reads started before this action, including after a language change.
        await api.load();
      });
    }
    function editSource(){
      clearSecrets();
      fields.replaceChildren();
      editor=youtubeSource(fields,picker.value,current(),api,action,send);
    }
    function sync(){
      if(!panel.isConnected)return;
      const info=current();
      const active=['connecting','waiting','live','retrying'].includes(info.state);
      const locked=active||!!info.remembered;
      if(locked && info.source && info.source!==picker.value){
        picker.value=info.source;
        editSource();
      }
      const selected=picker.value===info.source||!info.source;
      F.youtubeStatus(status,selected?info:null);
      picker.disabled=busy||locked;
      const note=selected?F.youtubeNote(info):'';
      if(error.textContent!==note)error.textContent=note;
      error.hidden=!note;
      const last=selected && (F.eventTime(info.lastAt,info.lastTest?'yt.testAt':'yt.lastAt')||(active?t('yt.noEvents'):''));
      receipt.textContent=[selected&&info.videoId,last].filter(Boolean).join(' · ');
      receipt.hidden=!receipt.textContent;
      if(locked)clearSecrets();
      const canConnect=editor.sync(info,busy,locked);
      connect.hidden=locked||!canConnect;
      connect.disabled=busy||connect.hidden;
      stop.hidden=!locked;
      stop.disabled=busy||!locked;
      switching.hidden=!locked;
      switching.textContent=locked?t(info.remembered?'yt.forget':'yt.stopFirst'):'';
      refresh.hidden=picker.value!=='onecomme'||active;
      refresh.disabled=busy||refresh.hidden;
      alerts(busy);
    }
    editSource();
    api.setScope({sync,clearSecrets});
  }

  function youtubeSource(parent,source,info,api,action,send){
    const plugin=source==='onecomme',local=plugin||source==='streamerbot';
    const manual=source==='manual';
    const form=el(null,'div','aud-yt-form');
    const data={};
    let port,password,tokenType,video,remember,storage,pluginState,install,security;
    if(plugin){
      const line=group(parent,'aud-yt-plugin');
      pluginState=el(line,'span','aud-yt-indicator');
      install=action(line,'install',t('yt.install'),()=>send({action:'install',source}),'btn-primary');
    }
    const guide=hint(parent,t(manual?'youtubeHint':'yt.'+source+'Hint'));
    if(plugin)hint(parent,t('yt.terms')+' '+t('yt.anonymousGoals'));
    parent.append(form);
    const secure=(where,label,key)=>{
      const field=el(F.host(where,label),'input','input');
      field.dataset.field=key;
      field.type='password';field.autocomplete='off';field.spellcheck=false;
      field.maxLength=manual?128:4096;
      return field;
    };
    if(local){
      const area=plugin?fold(form,t('yt.advanced')):grid(form);
      data.port=info.source===source&&info.port|| (plugin?11180:8080);
      port=input(area,t('yt.port'),data,'port',null,{min:1,max:65535});
      if(!plugin)password=secure(area,t('yt.password'),'password');
    }else if(manual){
      const row=grid(form);
      video=input(row,t('videoId'),{videoId:info.videoId},'videoId',null,{placeholder:'YouTube URL / ID',size:250});
      password=secure(row,t('apiKey'),'apiKey');
    }else{
      hint(form,t('yt.keepSecret'));
      password=secure(form,'Overlay Token','token');
      const advanced=fold(form,t('yt.advanced'));
      const types=[['apikey','Overlay Token'],['oauth2','OAuth 2.0'],['jwt','JWT']];
      tokenType=menu(advanced,t('yt.tokenType'),types,'apikey',value=>{
        password.value='';
        password.parentElement.firstElementChild.textContent=types.find(pair=>pair[0]===value)[1];
        security.hidden=value!=='jwt';
      });
      tokenType.dataset.field='tokenType';
      security=hint(form,t('yt.jwt'));
      security.hidden=true;
    }
    if(!manual){
      remember=toggle(form,t('yt.remember'),data,'remember');
      storage=hint(form,'');
    }
    function allowStorage(canStore){
      if(!remember)return;
      const allowed=canStore||plugin||(local&&!password.value);
      storage.hidden=allowed && (plugin||!remember.checked||(local&&!password.value));
      storage.textContent=t(allowed?'yt.encrypted':'yt.temporary');
      remember.disabled=!allowed;
      if(!allowed)remember.checked=false;
    }
    if(password)password.oninput=()=>allowStorage(api.state().youtube.persistent);
    remember?.addEventListener('change',()=>allowStorage(api.state().youtube.persistent));
    function sync(info,busy,locked){
      const state=info.plugin||'missingApp';
      form.hidden=locked||(plugin&&state!=='installed');
      if(locked&&remember)remember.checked=false;
      for(const control of form.querySelectorAll('input,select'))control.disabled=busy||locked;
      if(!busy&&!locked)allowStorage(info.persistent);
      if(!plugin)return true;
      pluginState.textContent=t('yt.plugin.'+state);
      const setup=state==='missingApp'?'yt.openApp':state==='installed'?'yt.setup':'yt.onecommeHint';
      guide.textContent=t(setup);
      guide.hidden=info.state==='live';
      install.hidden=locked||!['missing','outdated'].includes(state);
      install.disabled=busy||install.hidden;
      install.textContent=t(state==='outdated'?'yt.update':'yt.install');
      return state==='installed';
    }
    function connect(){
      const body={action:'connect',source};
      if(local){
        if(!port.checkValidity()||!port.value)return api.report(t('yt.invalidPort'),true);
        body.port=port.valueAsNumber;
        if(password)body.password=password.value;
      }else if(manual){
        let videoId=video.value.trim();
        try{
          const url=new URL(videoId);
          if(['youtu.be','www.youtube.com','m.youtube.com','youtube.com'].includes(url.hostname))
            videoId=url.searchParams.get('v')||url.pathname.split('/').filter(Boolean).at(-1);
        }catch{}
        if(!/^[a-zA-Z0-9_-]{11}$/.test(videoId)||!password.value.trim())
          return api.report(t('yt.manualInvalid'),true);
        body.videoId=videoId;
        body.apiKey=password.value.trim();
      }else{
        if(!password.value.trim())return api.report(t('yt.emptyToken'),true);
        body.tokenType=tokenType.value;
        body.token=password.value.trim();
      }
      if(remember)body.remember=remember.checked&&!remember.disabled;
      send(body);
    }
    return {sync,connect};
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
  // Successful donation checks update lastPollAt without a status push.
  // Read the local snapshot only while this timestamp is actually on screen.
  function watchNeko(panel){
    const source=window.DonationShowPanel?.source;
    if(!source)return;
    let reading=false;
    async function refresh(){
      if(reading||document.hidden||!panel.isConnected||!window.SocketClient?.connected())return;
      const s=source.status();
      if(!s.connected||s.busy||s.needsReauth||s.readFailed)return;
      reading=true;
      try{await source.refresh();}
      finally{reading=false;}
    }
    refresh();
    const timer=setInterval(refresh,15000);
    document.addEventListener('visibilitychange',refresh);
    return ()=>{
      clearInterval(timer);
      document.removeEventListener('visibilitychange',refresh);
    };
  }

  function sources(api){
    const panel=el(api.pane,'section','aud-sources');
    const list=el(panel,'div','aud-sources-list');
    list.setAttribute('role','list');
    const rows=F.sourceRows(api.state()).map(({id,name})=>{
      const row=el(list,'div','aud-sources-row');
      row.dataset.source=id;
      row.setAttribute('role','listitem');
      el(row,'strong','aud-sources-name',name);
      const status=el(row,'span','aud-sources-state');
      const detail=el(row,'div','aud-sources-detail');
      const label=el(detail,'span');
      const time=el(detail,'small');
      const open=button(row,t('source.manage'),()=>api.select('sources',id),'');
      open.dataset.sourceOpen=id;
      open.setAttribute('aria-label',name+' · '+t('source.manage'));
      return item=>{
        status.dataset.state=item.state;
        status.textContent=item.text;
        label.textContent=item.detail;
        time.textContent=item.timeLabel;
        time.hidden=!item.timeLabel;
      };
    });
    api.setScope({sync:()=>F.sourceRows(api.state()).forEach((item,i)=>rows[i](item)),dispose:watchNeko(panel)});
  }

  function sourceDetail(api,id){
    const panel=el(api.pane,'section','aud-manager aud-sources-detail-view');
    panel.dataset.sourceDetail=id;
    const header=group(panel,'aud-sources-head');
    goBack(api,header);
    const data=()=>F.sourceRows(api.state()).find(item=>item.id===id);
    el(header,'h3','',data().name);
    const status=el(header,'span','aud-sources-state');
    status.setAttribute('role','status');
    const account=el(panel,'div','aud-sources-account');
    const detail=hint(panel,'');
    const notice=hint(panel,'');
    notice.setAttribute('role','status');
    const actions=group(panel,'aud-sources-actions');
    const action=(key,label,fn,css)=>{
      const b=button(actions,label,fn,css);
      b.dataset.sourceAction=key;
      return b;
    };
    const setup=el(panel,'div','aud-sources-setup');
    function donation(){
      window.AlertShowPanel?.openGroup('donation');
    }
    if(id==='manual'){
      action('shortcuts',t('source.manageShortcuts'),()=>api.select('alerts','shortcuts'),'btn-primary');
      action('custom',t('customSetup'),()=>api.select('alerts','custom'),'');
      action('donation',tr('donation.manualTitle'),donation);
      hint(setup,tr('donation.manualHint'));
      api.setScope({sync(){
        const row=data();
        status.dataset.state=row.state;
        status.textContent=row.text;
        account.textContent=row.detail;
        detail.textContent=api.state().settings.channels.custom.enabled?'':t('shortcutHint');
        detail.hidden=!detail.textContent;
      }});
      return;
    }
    const twitch=id==='twitch';
    const owner=twitch?window.TwitchAudienceSource:window.DonationShowPanel?.source;
    const connect=action('connect','',()=>owner.connect(),'btn-primary');
    const disconnect=action('disconnect','',()=>owner.disconnect());
    const verify=twitch?action('verify',t('source.verify'),()=>owner.verify(),'btn-primary'):null;
    let checking=false;
    const refresh=action('refresh',t('source.refresh'),async()=>{
      if(checking)return;
      checking=true;sync();
      try{await Promise.all([owner.refresh(),api.load()]);}
      finally{checking=false;if(panel.isConnected)sync();}
    });
    const update=twitch?twitchChannels(setup,api):null;
    if(!twitch){
      const links=group(setup);
      button(links,typeName('donation')+' · '+t('configure'),()=>api.select('alerts','donation'),'').dataset.sourceAction='alert';
      button(links,tr('donation.manualTitle'),donation).dataset.sourceAction='donation';
    }
    function sync(){
      const row=data(),s=owner?.status();
      const busy=checking||!!s?.busy;
      status.dataset.state=row.state;
      status.textContent=row.text;
      account.textContent=s?.name||'';
      account.hidden=!s?.name;
      detail.textContent=row.timeLabel;
      detail.hidden=!row.timeLabel;
      const code=twitch&&s?.userCode;
      const linked=twitch?s?.authorized:s?.connected;
      const canAct=s?.loaded&&!s.readFailed;
      connect.hidden=!canAct||(twitch?!s.configured||!!code:linked&&!s.needsReauth);
      connect.textContent=twitch?t(linked?'source.reconnect':'authorize'):tr('donation.nekoConnect');
      if(verify)verify.hidden=!canAct||!code;
      disconnect.hidden=!canAct||(!linked&&!code);
      disconnect.textContent=twitch?tr(linked?'twitch.runtime.deauthorize':'twitch.runtime.cancelConnect'):tr('donation.nekoDisconnect');
      for(const control of actions.children)control.disabled=busy||control.hidden;
      refresh.disabled=busy||!owner;
      if(!s||s.readFailed)notice.textContent=t('source.statusError');
      else if(!s.loaded)notice.textContent='';
      else if(!twitch)notice.textContent=s.note||(s.needsReauth?tr('donation.nekoNeedsReauth'):
        linked?t(s.polling?'source.polling':'source.paused'):t('source.nekoHint'));
      else if(!s.configured)notice.textContent=tr('twitch.runtime.clientIdMissing');
      else if(code)notice.textContent=tr('twitch.runtime.enterCode',{code});
      else if(linked&&s.connected&&s.subscriptionState==='error')
        notice.textContent=tr('twitch.runtime.subscriptionFailed',{reason:tr('twitch.error.connectionCheckSoon')});
      else if(!linked&&s.savedLogin==='unreadable')notice.textContent=tr('twitch.runtime.savedLoginUnreadable');
      else notice.textContent=linked?'':t('source.twitchHint');
      notice.hidden=!notice.textContent;
      update?.();
    }
    api.setScope({sync,dispose:twitch?undefined:watchNeko(panel)});
  }

  function twitchChannels(panel,api){
    const alerts=E.inputs.filter(type=>!['donation','membership','superchat','custom'].includes(type));
    const groups=[{group:t('alerts'),options:F.eventList(alerts)},
      {group:t('activities'),options:F.eventList(E.activities)}];
    const strip=group(panel,'aud-sources-select');
    const select=menu(strip,t('source.event'),groups,'follow',sync);
    select.id='audience-source-event';
    const setup=button(strip,t('configure'),()=>api.select(E.activities.includes(select.value)?'activities':'alerts',select.value),'');
    setup.dataset.sourceAction='alert';
    const value=hint(panel,'');
    const note=hint(panel,'');
    function sync(){
      const model=api.state();
      const type=select.value;
      const enabled=model.settings.channels[type]?.enabled;
      const source=type==='follow'?model.follow:model.twitch?.[type];
      const state=type==='follow'&&source&&enabled?(source.ready?'ready':source.authorized?'disconnected':'authorization_required'):source?.state;
      value.textContent=[t(enabled?'on':'state.off'),state&&state!=='off'&&t('state.'+state)].filter(Boolean).join(' · ');
      const missing=[...alerts,...E.activities].filter(key=>key!==type&&(key==='follow'?
        model.settings.channels.follow.enabled&&model.follow?.authorized===false:
        ['revoked','authorization_required'].includes(model.twitch?.[key]?.state)));
      note.textContent=missing.length?t('source.permissions',{events:missing.map(typeName).join(' · ')}):'';
      note.hidden=!missing.length;
    }
    return sync;
  }

  function render(api){
    const {tab,id}=api.view;
    if(tab==='sources'&&id!=='youtube')
      return ['twitch','nekolive','manual'].includes(id)?sourceDetail(api,id):sources(api);
    if(tab==='library')return library(api);
    if(id==='shortcuts')return shortcuts(api);
    if(id==='youtube')return youtube(api);
    channel(api,id);
  }
  window.AudienceChannels={render};
})();
