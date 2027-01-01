/* Panel rehearsals supply drafts directly. OBS fetches only the currently
 * published design for a scene token, once, even when several rows use it. */
(function(){
  'use strict';
  function create({container,part,warning=()=>{},loaded=()=>{}}){
    const projects=new Map();
    let stage, pending, ready=false, version=0, retry, active, failures=0, playing=false;
    let delivered=new Map();
    function reset(){
      version++;
      pending=active=null;
      delivered.clear();
      clearTimeout(retry);
      projects.clear();
      if(stage){
        window.removeEventListener('message',receive);
        stage.remove();
      }
      stage=null;
      ready=false;
    }
    function send(){
      if(!ready || !pending || !stage?.contentWindow)return;
      const next=new Map();
      const {rows,lang,serverNow,at}=pending;
      const items=rows.map(row=>{
        next.set(row.id,lang+'/'+row.token);
        if(delivered.get(row.id)!==next.get(row.id))return row;
        const {design,...state}=row;
        return state;
      });
      stage.contentWindow.postMessage({target:'alert-show-stage',type:'boards',lang,
        rows:items,playing,serverNow:serverNow+performance.now()-at},location.origin);
      delivered=next;
      loaded();
    }
    function receive(e){
      if(e.origin!==location.origin || !stage || e.source!==stage.contentWindow || e.data?.source!=='alert-show-stage')return;
      if(e.data.type==='ready'){
        ready=true;
        delivered.clear();
        send();
      } else if(e.data.type==='error'||e.data.type==='design-warning') warning(e.data.error||'DESIGN');
    }
    function ensure(){
      if(stage)return;
      stage=document.createElement('iframe');
      stage.className='audience-canvas';
      stage.tabIndex=-1;
      stage.setAttribute('aria-hidden','true');
      Object.assign(stage.style,{position:'absolute',inset:0,pointerEvents:'none',width:'100%',height:'100%',border:0,colorScheme:'normal'});
      stage.src='/alert-show/stage.html?boards=1&mute=1';
      window.addEventListener('message',receive);
      const host=typeof container==='function'?container():container;
      host.prepend(stage);
    }
    async function project(row){
      if(row.design)return row.design;
      if(!/^[a-f0-9-]{36}$/.test(row.token))throw Error('TOKEN');
      if(!projects.has(row.token)){
        const request=fetch('/alert-show/scenes/'+row.token,{cache:'no-store'}).then(res=>{
          if(!res.ok)throw Error('DESIGN');
          return res.json();
        });
        projects.set(row.token,request);
        request.catch(()=>{if(projects.get(row.token)===request)projects.delete(row.token);});
      }
      return projects.get(row.token);
    }
    async function update(data,again=false){
      const mine=++version;
      clearTimeout(retry);
      if(!again)failures=0;
      const list=data?.rows?.filter(row=>!part || part===row.kind);
      if(!list?.length)return reset();
      const at=performance.now();
      const lang=window.I18n?.current?.() || 'zh-TW';
      const keep=new Set(list.map(row=>row.token));
      for(const key of projects.keys())if(!keep.has(key))projects.delete(key);
      active=data;
      ensure();
      const rows=await Promise.all(list.map(async row=>{
        try{
          const design=await project(row);
          if(!design)throw Error('DESIGN');
          return {...row,design};
        }catch{return null;}
      }));
      if(version!==mine)return;
      if(rows.includes(null)){
        warning('DESIGN');
        if(failures++<3)retry=setTimeout(()=>update(active,true),failures*1000);
      }
      pending={rows:rows.filter(Boolean),lang,serverNow:data.serverNow||Date.now(),at};
      send();
    }
    function place(id,placement){
      // Dragging a board is independent from changing a scene or its data.
      const row=pending?.rows.find(r=>r.id===id);
      if(!row || !ready || !stage?.contentWindow)return false;
      row.placement={...placement};
      stage.contentWindow.postMessage({target:'alert-show-stage',type:'place',id,placement},location.origin);
      return true;
    }
    function overlap(value){
      if(playing===value)return;
      playing=value;
      if(ready && stage?.contentWindow)stage.contentWindow.postMessage({
        target:'alert-show-stage',type:'overlap',playing
      },location.origin);
    }
    return {update,reset,place,overlap};
  }
  window.AudienceCanvas={create};
})();
