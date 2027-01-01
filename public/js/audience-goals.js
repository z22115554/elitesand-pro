(function(){
  'use strict';
  const F=window.AudienceFields, E=window.AlertEvents,R=window.AlertRouting;
  const {t,tr,el,hint,button,group,grid,input,toggle,menu,picker,fold,typeName,artwork,placement,provider}=F;
  const metrics={donation:['amountTwd','amount'],superchat:['amountTwd','amount'],bits:['bits'],reward:['points'],
    raid:['viewers'],resub:['months'],gift:['count'],membership:['months'],custom:['count']};
  const choices=type=>[...(metrics[type]||[]),'events'];
  const keyRequired=type=>['chat','reward','custom','firstChat','bits'].includes(type);
  const source=type=>({type,metric:choices(type)[0],weight:1,min:0,key:''});
  const previousLayout=new WeakMap();
  const layoutChoice=new WeakMap();
  const positions=goals=>goals.flatMap(g=>[g,...(g.displays||[])]).filter(v=>v.visible!==false).map(v=>v.placement);
  const defaults=list=>({
    title:t('goalTitle'),unit:'',target:1000,base:0,enabled:true,showNames:false,visible:true,
    designId:'',celebrationId:'',creditsId:'',creditsSize:12,inputs:[source('donation')],placement:R.nextPlacement(positions(list.filter(g=>g.enabled))),displays:[],milestones:[],
  });
  function reuse(api,left,model) {
    const {previous=[],goals}=api.state();
    const sources=[
      ...previous.map(g=>({...g,title:g.title||tr('nav.'+g.key),unit:'TWD',inputs:[source('donation')]})),
      ...goals.map(g=>({...g,base:g.current})),
    ];
    if(!sources.length)return;
    const wrap=fold(left,t('reuseGoal'));
    const actions=group(wrap);
    const choices=sources.map((g,i)=>[i,(g.title||t('untitled'))+' · '+g.base+' / '+g.target+' '+g.unit]);
    const pick=menu(actions,t('goal'),choices,0,()=>{});
    hint(wrap,t('reuseHint'));
    button(actions,t('carry'),()=>{
      const g=sources[Number(pick.value)];
      model.title=g.title;
      model.unit=g.unit;
      model.base=g.base;
      model.target=g.target;
      model.inputs=structuredClone(g.inputs);
      api.view.trial=null;
      api.mark();
      api.render();
    }).id='audience-carry';
  }
  function layoutTools(api,box,model,shows){
    if(shows.length<2)return;
    const tools=group(box);
    const choices=['row','column','grid','ring'].map(style=>[style,t('arrange.'+style)]);
    const layout=menu(tools,t('arrange.label'),choices,layoutChoice.get(model)||'grid',id=>layoutChoice.set(model,id));
    const apply=to=>{
      shows.forEach((view,i)=>{view.placement=to[i];});
      api.mark();
      api.render();
      const position=document.querySelector('#audience-pane .aud-position');
      if(position)position.closest('details').open=true;
    };
    button(tools,t('arrange.apply'),()=>{
      const before=shows.map(s=>({...s.placement}));
      previousLayout.set(model,before);
      apply(R.arrange(before,layout.value));
    }).id='audience-arrange';
    if(previousLayout.has(model))button(tools,t('arrange.undo'),()=>{
      const positions=previousLayout.get(model);
      previousLayout.delete(model);
      apply(positions);
    }).id='audience-arrange-undo';
  }
  function links(api,parent,model){
    const {changed}=api;
    const box=el(parent,'div','aud-links');
    let providers=[];
    function render(){
      box.replaceChildren();
      providers=[];
      model.inputs.forEach((link,i)=>{
        const line=el(box,'div','aud-link');
        const row=grid(line,'aud-link-row');
        const changeType=(_,id)=>{model.inputs[i]=source(id);changed();render();};
        picker(row,t('source'),F.eventList(E.inputs),link,'type',changeType);
        const keys=choices(link.type);
        if(!keys.includes(link.metric))keys.push(link.metric);
        const metric=picker(row,t('metric'),keys.map(id=>[id,t('metric.'+id)]),link,'metric',()=>{
          if(rate)rate.hidden=link.metric!=='amountTwd';
          changed();
        });
        metric.disabled=keys.length===1;
        const del=button(row,t('remove'),()=>{model.inputs.splice(i,1);changed();render();});
        del.title=t('remove');
        const key=keyRequired(link.type);
        if(key)F.eventKey(line,link.type,link,changed);
        const extra=fold(line,t('weightHint'),link.weight!==1||!!link.min||!key&&!!link.key);
        const factor=grid(extra);
        input(factor,t('weight'),link,'weight',changed,{min:.001,max:1e6,step:.001});
        input(factor,t('minimum'),link,'min',changed,{min:0,step:.001});
        if(!key)F.eventKey(extra,link.type,link,changed);
        const rate=keys.includes('amountTwd')?hint(extra,t('rateHint')):null;
        if(rate)rate.hidden=link.metric!=='amountTwd';
        if(!E.native.includes(link.type)||link.type==='follow')providers.push(provider(line,link.type,api));
      });
      if(model.inputs.length<32)button(box,t('addSource'),()=>{
        const next=['bits','gift','follow','custom'].find(id=>!model.inputs.some(r=>r.type===id))||'custom';
        model.inputs.push(source(next));changed();render();
      });
    }
    render();
    return ()=>providers.forEach(fn=>fn());
  }
  function simulate(api,parent,model){
    const trial=api.view.trial??={
      test:{percent:65,type:model.inputs[0]?.type||'donation',value:100,name:'Mika',key:model.inputs[0]?.key||''},
      events:[],realistic:false,assemble:true,
    };
    const {test,events}=trial;
    const out=el(parent,'div','aud-progress');
    const readout=el(out,'output','');
    const slider=el(out,'input');
    slider.type='range';slider.min=0;slider.max=120;slider.step=1;slider.value=test.percent;
    slider.setAttribute('aria-label',t('previewProgress'));
    slider.oninput=()=>{test.percent=+slider.value;trial.realistic=false;api.schedule();};
    const area=group(parent);
    const show=button(area,t('previewMilestone'),()=>api.rehearse(true,true));
    show.hidden=!model.celebrationId;
    const pages=group(parent,'aud-pages');
    let page=1;
    const previewPage=to=>api.rehearse(true,false,{credits:true,page:to});
    const credits=button(area,t('tryCredits'),()=>previewPage(1));
    credits.id='audience-preview-credits';
    credits.hidden=!model.creditsId;
    const previous=button(pages,t('prev'),()=>previewPage(page-1));
    const index=el(pages,'output','aud-number');
    const next=button(pages,t('next'),()=>previewPage(page+1));
    pages.hidden=true;
    if(model.displays.length)toggle(parent,t('together'),trial,'assemble',api.schedule);
    const testBox=fold(parent,t('calculator'));
    const row=grid(testBox);
    picker(row,t('source'),F.eventList(E.inputs),test,'type',()=>{test.key=model.inputs.find(r=>r.type===test.type)?.key||'';search.value=test.key;});
    input(row,t('value'),test,'value',null,{min:0,step:.001});
    input(row,tr('alertDesign.name'),test,'name',null,{size:60});
    const search=input(row,t('sampleKey'),test,'key');
    const actions=group(testBox);
    const count=hint(testBox,'');
    const add=button(actions,t('tryAdd'),()=>{
      const {type,value,name,key}=test;
      const data={type,name,key,message:key,source:'sample',count:value,bits:value,points:value,months:value,viewers:value,amount:value,currency:'TWD'};
      if(events.length<1000)events.push(data);
      trial.realistic=true;
      api.rehearse();
    });
    add.id='audience-simulate-add';
    button(actions,t('resetTest'),()=>{events.length=0;trial.realistic=true;api.rehearse();});
    const inputData=()=>{
      show.hidden=!model.celebrationId;
      credits.hidden=!model.creditsId;
      const base={type:'goal',display:api.view.scene,assemble:trial.assemble};
      if(trial.realistic)return {...base,config:model,events};
      // A progress sweep is synthetic. The separate calculator above goes
      // through the exact configured metrics, minimums, multipliers and keys.
      const total=Math.round(model.target*test.percent*10);
      const n=Math.min(total,Math.ceil(test.percent/6));
      const sampleNames=['Mika','Aki','Yuki','Luna','小島','Rin','Sora','Mimi','清音','Nova','Mia','Kiki','阿嵐','Noah','葉月','Tori','Eve','玲','Kira','Nene'];
      const arr=Array.from({length:n},(_,i)=>({type:'custom',name:sampleNames[i%sampleNames.length],count:
        (Math.floor(total*(i+1)/n)-Math.floor(total*i/n))/1000}));
      return {...base,config:{...model,base:0,inputs:[source('custom')]},events:arr};
    };
    return {input:inputData,onPreview:payload=>{
      const data=payload.live;
      page=data.page;
      pages.hidden=payload.eventType!=='credits'||data.pages<=1;
      previous.disabled=page<=1;
      next.disabled=page>=data.pages;
      index.textContent=page+' / '+data.pages;
      readout.textContent=t('previewProgress')+'   '+data.current+' / '+data.target;
      count.textContent=trial.realistic?t('calculated',{n:events.length,value:data.current}):'';
      if(trial.realistic)slider.value=data.progress;
    }};
  }
  function history(api,parent,id){
    const find=()=>api.state().goals.find(g=>g.id===id);
    const expectedRevision=api.state().revisions.goals[id];
    const box=el(parent,'div','aud-actual');
    const heading=group(box);
    el(heading,'strong','',t('actual'));
    const progress=el(heading,'span','aud-number');
    const meter=el(box,'progress');
    meter.max=100;
    const roll=group(box);
    const credits=button(roll,t('playCredits'),async()=>{
      const saved=find();
      if(!saved||!await api.ask(t('playCredits'),t(saved.showNames?'confirmCredits':'confirmPrivate')))return;
      api.run(async()=>{
        const result=await api.request('/goals/'+id+'/credits',{expectedRevision});
        api.report(t(result.ok?'sent':'notSent'),!result.ok);
      });
    });
    credits.id='audience-play-credits';
    button(roll,t('stopCredits'),()=>api.run(async()=>{
      await api.request('/goals/'+id+'/credits',{stop:true});
      api.report(t('stoppedCredits'));
    })).id='audience-stop-credits';
    const changes=fold(box,t('adjust'));
    const field=grid(changes);
    const entry={delta:1,name:'',anonymous:false,celebrate:false};
    input(field,t('delta'),entry,'delta',null,{min:-1e12,step:.001});
    const name=input(field,t('supporter'),entry,'name',null,{size:60});
    toggle(changes,t('anonEntry'),entry,'anonymous',()=>{name.disabled=entry.anonymous;});
    const celebration=toggle(changes,t('playIfReached'),entry,'celebrate');
    const commit=async(action,body={})=>api.run(async()=>{
      await api.request('/goals/'+id+'/'+action,{...body,expectedRevision});
      await api.load();
      api.report(t('saved'));
    });
    const tools=group(changes);
    button(tools,t('adjustSave'),()=>commit('adjust',entry),'').id='audience-adjust';
    const undo=button(tools,t('undo'),()=>commit('undo'));
    const entries=fold(box,t('records'));
    const list=el(entries,'div','aud-list');
    const limited=hint(entries,t('limited'));
    const danger=group(entries);
    button(danger,t('reset'),async()=>{
      if(await api.ask(t('reset'),t('resetHint')))await commit('reset');
    });
    button(danger,tr('common.delete'),async()=>{
      if(!await api.ask(tr('common.delete'),t('removeGoal')))return;
      await api.run(async()=>{
        await api.request('/goals/'+id,{expectedRevision},'DELETE');
        api.drafts.delete(api.draftId());
        api.remember('');
        await api.load(true);
      });
    });
    let previous='';
    return ()=>{
      const row=find();
      if(!row){box.hidden=true;return;}
      progress.textContent=row.current+' / '+row.target+' '+row.unit;
      meter.value=row.progress;
      undo.disabled=!row.canUndo;
      roll.hidden=!row.creditsId || !row.enabled;
      celebration.disabled=!row.celebrationId;
      limited.hidden=!row.rankingLimited;
      const signature=row.entries.map(r=>r.entryId).join('/')+'-'+row.total;
      if(previous===signature)return;
      previous=signature;
      list.replaceChildren();
      if(!row.entries.length)hint(list,t('noRecords'));
      for(const record of [...row.entries].reverse()){
        const line=group(list);
        el(line,'span','aud-ellipsis',record.anonymous?t('anonymous'):record.name);
        el(line,'small','',record.type==='manual'?t('manual'):typeName(record.type));
        el(line,'span','aud-number',(record.value>=0?'+':'')+record.value);
        const remove=button(line,t('undoEntry'),async()=>{
          if(await api.ask(t('undoEntry'),t('undoHint',{value:record.value})))await commit('removeEntry',{entryId:record.entryId});
        });
        remove.title=new Date(record.at).toLocaleString();
      }
    };
  }
  function render(api){
    const {view,pane,state,changed,mark}=api;
    const list=state().goals;
    const old=list.find(g=>g.id===view.id) || (view.id==='new'?null:api.drafts.get(api.draftId())||list[0]);
    api.remember(old?.id||'new');
    const model=api.working(old?R.goalSettings(old):defaults(list));
    const strip=group(pane,'aud-selector');
    const pick=menu(strip,t('goal'),[...list.map(g=>[g.id,g.title||t('untitled')]),...(!old||api.drafts.has('goals/new')?[['new',t('newGoal')]]:[])],
      view.id,id=>api.select('goals',id));
    strip.hidden=!list.length;
    pick.id='audience-goal';
    if(old&&list.length<16)button(strip,t('newGoal'),()=>api.select('goals','new'),'');
    const save=()=>api.persist('/goals',model,goal=>api.remember(goal.id));
    const {left,right,controls}=api.layout(old?t('editGoal'):t('newGoal'),save);
    if(!old)reuse(api,left,model);
    const header=grid(left);
    input(header,t('title'),model,'title',changed,{size:80});
    input(header,t('unit'),model,'unit',changed,{size:24,placeholder:t('optional')});
    input(header,t('target'),model,'target',changed,{min:.001,step:.001});
    input(header,t('base'),model,'base',changed,{min:0,step:.001});
    toggle(left,t('enableGoal'),model,'enabled',mark);
    const syncSources=links(api,left,model);
    const area=group(left,'aud-views');
    const shows=[model,...model.displays];
    if(!shows[view.scene+1])view.scene=-1;
    const selected=shows[view.scene+1];
    const options=shows.map((s,i)=>[i-1,i?t('displayN',{index:i+1}):t('mainArt')]);
    menu(area,t('linked'),options,view.scene,v=>{view.scene=Number(v);api.render();}).id='audience-display';
    if(shows.length<9)button(area,t('addDisplay'),()=>{
      const other=state().library.examples.find(it=>it.event==='goal'&&it.id!==(model.designId||api.fallback('goal')));
      const occupied=positions([model,...list.filter(g=>g.enabled && g.id!==model.id)]);
      previousLayout.delete(model);
      view.scene=model.displays.push({designId:other?.id||'',visible:true,placement:R.nextPlacement(occupied,true)})-1;
      mark();api.render();
    }).id='audience-add-display';
    if(view.scene>=0)button(area,t('remove'),()=>{previousLayout.delete(model);model.displays.splice(view.scene,1);view.scene=-1;mark();api.render();});
    artwork(left,api,selected,'designId','goal',t('template'));
    toggle(left,t('showDisplay'),selected,'visible',changed);
    layoutTools(api,placement(left,api,selected),model,shows);
    const goals=fold(left,t('celebrate'),!!model.celebrationId);
    artwork(goals,api,model,'celebrationId','milestone',t('milestoneArt'),t('none'));
    const values={milestones:model.milestones.join(', ')};
    const milestones=input(goals,t('milestones'),values,'milestones',()=>{
      model.milestones=values.milestones.trim().split(/[,，\s]+/).filter(Boolean).map(Number);
      changed();
    },{size:450,placeholder:'250, 500, 750'});
    milestones.id='audience-milestones';
    hint(goals,t('milestoneHint'));
    const credits=fold(left,t('credits'),!!model.creditsId);
    artwork(credits,api,model,'creditsId','credits',t('creditsArt'),t('none'));
    input(credits,t('perPage'),model,'creditsSize',changed,{min:1,max:100});
    hint(credits,t('creditsHint'));
    toggle(left,t('showNames'),model,'showNames',changed);
    const sim=simulate(api,controls,model);
    const refreshHistory=old?history(api,right,old.id):null;
    const sync=()=>{
      syncSources();
      refreshHistory?.();
      for(const opt of pick.options){
        const goal=state().goals.find(g=>g.id===opt.value);
        if(goal)opt.textContent=(goal.title||t('untitled'))+' · '+goal.current+' / '+goal.target;
      }
    };
    api.setScope({config:model,...sim,sync,position:()=>selected.placement,
      views:shows.map((entry,i)=>({title:options[i][1],placement:entry.placement})),
    });
  }
  window.AudienceGoals={render};
})();
