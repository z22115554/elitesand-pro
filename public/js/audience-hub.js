/* Audience hub. Account controls, live switches and previews share the
 * same hosts as the individual channel editors. Never send a preview to OBS. */
(function(){
  'use strict';
  const F=window.AudienceFields,E=window.AlertEvents,R=window.AlertRouting;
  const {el,group,button,t,tr,typeName,hint}=F;
  const h=(key,data)=>t('hub.'+key,data);
  const get=id=>document.getElementById(id);
  const types=['follow','sub','resub','gift','raid','bits','reward','firstChat','chat','membership','superchat','donation','custom'];
  const youtube=new Set(['membership','superchat','gift']);
  const source=type=>type==='donation'?'donation':type==='custom'?'manual':type==='gift'?'shared':
    youtube.has(type)?'youtube':'twitch';
  const names=()=>({twitch:'Twitch',youtube:'YouTube',shared:'Twitch / YouTube',nekolive:'NekoLive',
    donation:'NekoLive / '+t('manual'),manual:t('manual'),goal:t('goals'),local:h('local')});
  const title=type=>type==='postcard'?tr('overlayShow.postcardTitle'):E.labels[type]?typeName(type):t('alerts');
  function heading(parent,label){
    const head=group(parent,'aud-hub-head');
    el(head,'h3','',label);
    return head;
  }
  function create(card){
    // Existing settings controls already own their socket subscriptions.
    // Move their nodes (never clones) and park them before changing views.
    const moves=[];
    const place=(target,node)=>{
      if(!node)return;
      const anchor=document.createComment('audience');
      node.before(anchor);
      moves.push(()=>anchor.replaceWith(node));
      target.append(node);
    };
    const volume=get('alert-show-volume')?.closest('.alert-show-volume');
    const manage=get('alert-show-open');
    const raid=get('overlay-show-raid-group');
    const nativeSwitches={};
    for(const [type,id] of Object.entries({follow:'alert-show-follow-enabled',sub:'alert-show-sub-enabled',
      gift:'alert-show-gift-enabled',donation:'donation-show-enabled',raid:'overlay-show-raid-enabled'})){
      const control=get(id);
      if(control)nativeSwitches[type]=control;
    }
    let filter='all',closePreview;
    function release(){
      closePreview?.();
      for(const restore of moves.splice(0))restore();
    }
    function advanced(left,type){
      if(type==='raid'){
        place(left,raid);
      }else if(manage){
        manage.dataset.group=['follow','resub'].includes(type)?'sub':type;
        place(left,get('alert-show-group'));
      }
    }
    function postcard(api,root){
      button(group(root,'aud-selector'),t('back'),()=>api.select('alerts',''));
      place(root,get('overlay-show-postcard-group'));
    }
    function overview(api,root){
      const grid=el(root,'div','aud-overview');
      const main=el(grid,'section','aud-live');
      const head=heading(main,h('playing'));
      const state=el(head,'span','aud-hub-hint');
      const now=el(main,'div','aud-now');
      now.setAttribute('role','status');
      const commands=group(main,'aud-hub-controls');
      const skip=get('overlay-show-skip');
      place(commands,skip);
      if(skip)skip.disabled=true;
      const stop=button(commands,h('stop'),async()=>{
        if(!await api.ask(h('stop'),h('stopHint'),true) || !alive)return;
        await api.run(async()=>{
          await api.request('/stop-all',{});
          refreshOverview();
        });
      },'btn-ghost aud-halt');
      stop.disabled=true;
      const waiting=get('alert-show-waiting');
      place(main,waiting);
      const queueHead=heading(main,h('queue'));
      const count=el(queueHead,'span','aud-hub-hint');
      const queue=el(main,'div','aud-hub-feed');
      const right=el(grid,'section','aud-hub-connections');
      const setup=heading(right,h('sources'));
      button(setup,h('manage'),()=>api.select('sources',''));
      const providers=el(right,'div','aud-hub-providers');
      const sound=el(right,'div','aud-hub-sound');
      place(sound,volume);
      const tools=group(sound);
      for(const [groupId,key] of [['timing','timing'],['character','character']]){
        button(tools,h(key),()=>window.AlertShowPanel?.openGroup(groupId)).dataset.group=groupId;
      }
      const history=el(root,'section','aud-history');
      const histHead=heading(history,h('recent'));
      el(histHead,'small','aud-hub-hint',h('recentHint'));
      const recent=el(history,'div','aud-hub-feed');
      const labels=names();
      let lastSources='',alive=true,timer,pending=false,again=false,seq=0;
      function sync(){
        const rows=F.sourceRows(api.state());
        const signature=JSON.stringify(rows);
        if(signature===lastSources)return;
        lastSources=signature;
        const focus=document.activeElement?.dataset.hubSource;
        providers.replaceChildren();
        for(const row of rows){
          const b=button(providers,'',()=>api.select('sources',row.id),'aud-hub-provider');
          b.dataset.hubSource=row.id;
          el(b,'span','',row.name);
          const indicator=el(b,'span','aud-sources-state',row.text);
          indicator.dataset.state=row.state;
          el(b,'span','aud-hub-arrow','›').setAttribute('aria-hidden','true');
          if(row.detail)b.title=row.detail;
          if(focus===row.id)b.focus({preventScroll:true});
        }
      }
      const time=new Intl.DateTimeFormat(window.I18n.current(),{hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
      function eventLine(parent,item,mode){
        const row=el(parent,'div','aud-event');
        if(item.at)el(row,'time','',time.format(new Date(item.at)));
        const name=el(row,'strong','',title(item.type));
        if(item.test)el(name,'small','aud-tag',h('test'));
        const meta=item.amountText||item.bits&&item.bits+' Bits'||item.count&&'× '+item.count||
          item.months&&h('months',{n:item.months})||'';
        el(row,'span','aud-event-value',meta);
        el(row,'span','aud-event-source',labels[item.source]||h('local'));
        if(mode)el(row,'span','aud-event-status',mode);
      }
      function empty(parent,key){
        el(parent,'p','aud-empty',h(key));
      }
      function paint(data){
        const {active,queued,waiting,recent:items,hidden,songPlaying}=data;
        state.textContent=hidden?h('hidden'):songPlaying?h('singing'):'';
        count.textContent=String(queued.length+waiting.length);
        stop.disabled=!active&&!queued.length&&!waiting.length;
        if(skip)skip.disabled=!active;
        now.replaceChildren();
        now.dataset.playing=String(!!active);
        if(active)eventLine(now,active);
        else empty(now,hidden?'hidden':'idle');
        queue.replaceChildren();
        for(const item of queued)eventLine(queue,item,h('next'));
        for(const item of waiting)eventLine(queue,item,h('hold'));
        if(!queue.childElementCount)empty(queue,'emptyQueue');
        recent.replaceChildren();
        for(const item of items)eventLine(recent,item);
        if(!items.length)empty(recent,'emptyHistory');
      }
      function offline(){
        seq++;
        clearTimeout(timer);timer=null;
        if(skip)skip.disabled=true;
        stop.disabled=true;
        now.textContent=t('state.disconnected');
        now.dataset.playing='false';
        queue.replaceChildren();count.textContent=state.textContent='';
      }
      async function read(){
        if(!alive||!SocketClient.connected())return;
        if(pending){again=true;return;}
        pending=true;
        const id=++seq;
        try{
          const data=await api.request('/overview');
          if(alive&&id===seq)paint(data);
        }catch{
          if(alive&&id===seq){
            offline();
            now.textContent=t('error.failed');
            button(now,h('refresh'),refreshOverview);
          }
        }finally{
          pending=false;
          if(again){again=false;refreshOverview();}
        }
      }
      function refreshOverview(){
        if(!alive||timer)return;
        timer=setTimeout(()=>{timer=null;read();},120);
      }
      api.setScope({sync,refreshOverview,offline,dispose(){
        alive=false;
        clearTimeout(timer);
        if(skip)skip.disabled=false;
      }});
      read();
    }
    function preview(api,type,config){
      closePreview?.();
      const dialog=el(document.body,'dialog','aud-local-preview');
      const head=heading(dialog,title(type)+' · '+t('preview'));
      dialog.setAttribute('aria-label',head.firstChild.textContent);
      const replay=button(head,t('replay'),play);
      button(head,h('close'),()=>dialog.close());
      const canvas=el(dialog,'div','aud-preview');
      const message=hint(dialog,t('previewOnly'));
      let seq=0,viewer;
      closePreview=()=>{
        seq++;
        viewer?.reset();
        dialog.remove();
        closePreview=null;
      };
      dialog.onclose=closePreview;
      dialog.showModal();
      async function play(){
        const id=++seq;
        replay.disabled=true;
        try{
          const key=config.key||config.routes?.[0]?.key||E.variants[type]?.[0]||'';
          const sample={key,title:title(type),...(type==='chat'&&key?{message:key}:{})};
          const result=await api.request('/preview',{type,config,sample});
          if(id!==seq||!dialog.open)return;
          if(!result.row?.design)throw Error('NOT_FOUND');
          viewer??=window.AudienceCanvas.create({container:canvas,warning:()=>{message.textContent=t('error.failed');}});
          viewer.update({rows:[{...result.row,token:'hub-'+id}],serverNow:result.serverNow});
          const note=result.matched===false?t('unmatched'):!config.designId&&E.native.includes(type)?t('tierPreview'):'';
          message.textContent=[note,t('previewOnly')].filter(Boolean).join(' ');
        }catch{if(id===seq)message.textContent=t('error.failed');}
        finally{if(id===seq)replay.disabled=false;}
      }
      play();
    }
    function notifications(api,root){
      const top=group(root,'aud-filter-row');
      const tabs=el(top,'div','segmented wrap');
      const table=el(root,'div','aud-notices');
      const header=el(table,'div','aud-notice-grid aud-notice-header');
      for(const label of [h('type'),h('sources'),t('template'),h('enabled'),h('actions')])el(header,'span','',label);
      const body=el(table,'div','aud-notice-rows');
      const filters={all:t('all'),twitch:'Twitch',youtube:'YouTube',donation:title('donation'),manual:title('custom')};
      const labels=names();
      for(const [key,label] of Object.entries(filters)){
        const btn=button(tabs,label,()=>{
          filter=key;
          sync();
        });
        btn.className='';
        btn.dataset.filter=key;
      }
      const count=el(top,'span','aud-hub-hint');
      const tools=group(top);
      button(tools,t('shortcuts'),()=>api.select('alerts','shortcuts')).id='audience-configure-shortcuts';
      const add=button(tools,'+ '+h('add'),()=>api.select('alerts','custom','add'));
      add.id='audience-new-notice';
      const controls=new Map();
      function designName(type,cfg,model){
        const id=cfg.designId||model.library.active[type];
        if(!id&&E.native.includes(type))return h('byTier');
        return model.library.items.find(r=>r.id===id)?.name||
          model.library.examples.find(r=>r.id===id)?.name||
          (id?F.presets(model.catalog,type).find(r=>r.id===id)?.name:R.example(model.library.examples,type)?.name)||t('automatic');
      }
      function pinned(type){
        return api.drafts.has('alerts/'+type)||
          (type==='sub'||type==='resub')&&api.drafts.has('alerts/'+(type==='sub'?'resub':'sub'));
      }
      let saving=false;
      async function change(type,enabled){
        if(saving||pinned(type))return sync();
        const channel=api.state().settings.channels[type];
        if(type==='chat'&&enabled&&!channel.key&&!channel.routes.length){
          return api.select('alerts',type,'configure');
        }
        saving=true;sync();
        try{
          await api.run(async()=>{
            const {settings,revisions}=api.state();
            const value=await api.request('/channel',{type,config:{...settings.channels[type],enabled},
              expectedRevision:revisions.channels[type]});
            if(value.notPersisted)api.report(t('error.savingSettings'),true);
          });
        }finally{
          await api.load();
          saving=false;
          sync();
        }
      }
      for(const type of [...types,...E.inputs.filter(k=>!types.includes(k)),'postcard']){
        const row=el(body,'div','aud-notice-grid aud-notice');
        row.dataset.notice=type;
        const name=el(row,'strong','aud-notice-name',title(type));
        const note=el(name,'small','aud-tag',t('pending'));
        el(row,'span','aud-notice-origin',type==='postcard'?h('requests'):labels[source(type)]);
        const design=el(row,'span','aud-notice-art');
        const light=el(row,'div','aud-notice-switch');
        const actions=group(row,'aud-notice-actions');
        const edit=()=>api.select('alerts',type);
        let control;
        if(type==='postcard'){
          design.textContent=tr('overlayShow.postcardTitle');
          el(light,'span','aud-hub-hint',t('manual'));
        }else{
          const old=nativeSwitches[type];
          if(old){
            control=old;
            place(light,old.closest('.switch'));
            if(type==='follow')place(name,get('audience-classic').querySelector('[data-new-feature="follow-show"]'));
          }else control=F.toggle(light,'',{},'enabled',(_,enabled)=>change(type,enabled));
          control.setAttribute('aria-label',title(type));
          if(type==='sub'||type==='resub')el(name,'small','aud-linked',h('linked'));
          if(type==='gift')el(name,'small','aud-linked',h('gift'));
          const play=button(actions,t('preview'),()=>preview(api,type,api.drafts.get('alerts/'+type)||api.state().settings.channels[type]));
          play.dataset.preview=type;
        }
        const open=button(actions,h('edit'),edit,'');
        open.dataset.edit=type;
        controls.set(type,{name,note,row,design,control});
      }
      function sync(){
        const model=api.state();
        for(const b of tabs.children){
          const on=b.dataset.filter===filter;
          b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));
        }
        const custom=api.drafts.get('alerts/custom')||model.settings.channels.custom;
        add.disabled=custom.routes.length>=32;
        add.title=h(add.disabled?'limit':'addHint');
        let enabled=0;
        for(const [type,{note,row,design,control}] of controls){
          const match=filter==='all'||(type!=='postcard'&&(source(type)===filter||
            type==='gift'&&['twitch','youtube'].includes(filter)));
          row.hidden=!match;
          note.hidden=!pinned(type);
          if(!control)continue;
          const cfg=model.settings.channels[type];
          if(!cfg)continue;
          const label=designName(type,cfg,model);
          if(design.textContent!==label)design.textContent=label;
          design.title=label;
          control.checked=cfg.enabled;
          control.disabled=saving||!!pinned(type)||!SocketClient.connected();
          if(match&&cfg.enabled)enabled++;
        }
        count.textContent=t('enabledCount',{count:enabled});
      }
      api.setScope({sync,offline:sync});
    }
    return {release,overview,notifications,advanced,postcard};
  }
  window.AudienceHub={create};
})();
