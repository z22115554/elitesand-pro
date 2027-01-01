/* Local recovery snapshots never update the active OBS binding. Store JSON,
 * not a second copy of every asset. Restore as a new, unbound document. */
(function(){
  'use strict';
  const key=k=>'alertDesign.work.'+k;
  const tr=k=>I18n.t(key(k));
  const maxRows=36,maxBytes=24*1024*1024;
  const database='es-alert-recovery-v1:'+(window.AlertEditorHost?.standalone || /^\/(?:panel|alert-editor)(?:\.html)?$/.test(location.pathname) ? '/' : location.pathname.replace(/index\.html$/,''));
  let open,pending,timeout,last='';
  function db(){
    return open ||= new Promise((resolve,reject)=>{
      const req=indexedDB.open(database,1);
      req.onupgradeneeded=()=>req.result.createObjectStore('history',{keyPath:'id',autoIncrement:true});
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
    });
  }
  async function run(mode,fn){
    const connection=await db();
    return new Promise((resolve,reject)=>{
      const tx=connection.transaction('history',mode);
      tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
      fn(tx.objectStore('history'));
    });
  }
  async function list(){
    const items=[];
    await run('readonly',store=>{
      const req=store.openCursor(null,'prev');
      req.onsuccess=()=>{const cursor=req.result;if(cursor){items.push(cursor.value);cursor.continue();}};
    });
    return items;
  }
  async function flush(){
    clearTimeout(timeout);
    const entry=pending;
    if(!entry)return;
    pending=null;
    if(entry.data===last&&!entry.saved)return;
    try{
      await run('readwrite',store=>{
        store.add({time:Date.now(),saved:entry.saved,data:entry.data});
        let total=0,count=0;
        const req=store.openCursor(null,'prev');
        req.onsuccess=()=>{
          const cursor=req.result;if(!cursor)return;
          total+=cursor.value.data.length*2;
          if(++count>maxRows||(count>1&&total>maxBytes))cursor.delete();
          cursor.continue();
        };
      });
      last=entry.data;
    }catch{entry.warn();}
  }
  function record(data,warn,saved=false){
    pending={data,warn,saved};clearTimeout(timeout);
    if(saved)flush();else timeout=setTimeout(flush,1050);
  }
  window.addEventListener('pagehide',flush);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)flush();});
  async function show({dialog,text,button,t,status,restore,media}){
    await flush();
    let rows;
    try {rows=await list();}catch{return status(tr('storageError'),true);}
    if(!dialog.open)return;
    const modal=text(dialog,'dialog','','ad-confirm ad-collection ad-history');
    const header=text(modal,'div','','ad-row');
    text(header,'h3',tr('history'));
    button(header,'common.close',()=>modal.close());
    text(modal,'p',tr('restoreHint'),'ad-note');
    const body=text(modal,'div','','ad-version-list');
    if(!rows.length)text(body,'p',tr('noDrafts'),'ad-note');
    const fmt=new Intl.DateTimeFormat(I18n.current(),{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit'});
    const assets=new Set(media.map(x=>x.asset));
    for(const item of rows){
      let entry;
      try{
        entry=JSON.parse(item.data);
        if(typeof entry.name!=='string'||!entry.design?.layers)continue;
        const row=text(body,'div','','ad-row');
        const label=text(row,'div','','ad-version-name');
        text(label,'strong',entry.name||tr('draft'));
        text(label,'small',fmt.format(item.time)+' · '+(item.saved?t('saved'):tr('draft'))+' · '+entry.design.layers.length+' '+t('layers'));
        const missing=window.AlertDesign.assets(entry.design).some(x=>!assets.has(x));
        const b=button(row,key(missing?'missing':'recover'),async()=>{
          if(await restore(entry))modal.close();
        });
        b.disabled=missing;
      }catch{continue;}
    }
    modal.oncancel=e=>e.stopPropagation();
    modal.onclose=()=>modal.remove();
    modal.showModal();
  }
  window.AlertRecovery={show,record,flush};
})();
