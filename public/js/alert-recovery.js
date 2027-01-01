/* Local recovery snapshots never update the active OBS binding. Store JSON,
 * not a second copy of every asset. Restore as a new, unbound document. */
(function(){
  'use strict';
  const key=k=>'alertDesign.work.'+k;
  const tr=k=>I18n.t(key(k));
  const maxRows=36,maxBytes=24*1024*1024;
  const database='es-alert-recovery-v1:'+(window.AlertEditorHost?.standalone || /^\/(?:panel|alert-editor)(?:\.html)?$/.test(location.pathname) ? '/' : location.pathname.replace(/index\.html$/,''));
  // One row per editing burst. Refresh that row even if the user never pauses.
  // A saved version or a switch to another document always starts a new row.
  let pending, timer, idle, burst, latest, last = '', lastWrite = Promise.resolve();
  let connection, opening;
  async function db(){
    if (connection) return connection;
    if (!opening) opening = new Promise((resolve,reject)=>{
      const req=indexedDB.open(database,1);
      req.onupgradeneeded=()=>req.result.createObjectStore('history',{keyPath:'id',autoIncrement:true});
      req.onsuccess=()=>{
        const active = connection = req.result;
        const reset = () => {
          active.close();
          if (connection === active) connection = null;
        };
        active.onversionchange = active.onclose = reset;
        resolve(active);
      };
      req.onerror=()=>reject(req.error);
    }).finally(()=>{opening=null;});
    return opening;
  }
  async function run(mode,fn){
    // During pagehide, start the transaction before yielding the page.
    const active=connection || await db();
    return new Promise((resolve,reject)=>{
      const tx=active.transaction('history',mode);
      tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
      fn(tx.objectStore('history'));
    });
  }
  // Closing a window can race the regular write. Keep the newest copy
  // of each burst; records from older releases have no group identifier.
  function scan(store,items){
    const seen=new Set();
    let count=0,bytes=0;
    const req=store.openCursor(null,'prev');
    req.onsuccess=()=>{
      const cursor=req.result;
      if(!cursor)return;
      const row=cursor.value;
      const size=typeof row.data==='string' ? row.data.length*2 : 0;
      if(!size || (row.group&&seen.has(row.group)) || count>=maxRows || (count&&bytes+size>maxBytes)){
        cursor.delete();
      }else{
        if(row.group)seen.add(row.group);
        count++;
        bytes+=size;
        items?.push(row);
      }
      cursor.continue();
    };
    return ()=>bytes;
  }
  async function list(){
    const items=[];
    await run('readwrite',store=>scan(store,items));
    return items;
  }
  function write(){
    clearTimeout(timer);
    timer=null;
    const entry=pending;
    if(!entry)return lastWrite;
    pending=null;
    if(entry.data===last&&!entry.saved&&!entry.burst.id&&!entry.resume){latest=null;return lastWrite;}
    const row={time:Date.now(),saved:entry.saved,data:entry.data,group:entry.burst.group};
    let nextId, bytes=0, scanned;
    lastWrite=run('readwrite',store=>{
      const add=store.add(row);
      add.onsuccess=()=>{
        nextId=add.result;
        const previous=entry.burst.id;
        if(previous)store.delete(previous);
        // Only skip scanning history if no other document wrote in between.
        if(previous && nextId===previous+1){
          bytes=entry.burst.bytes+(row.data.length-entry.burst.length)*2;
          if(bytes<=maxBytes)return;
        }
        scanned=scan(store);
      };
    }).then(()=>{
      Object.assign(entry.burst,{id:nextId,bytes:scanned?scanned():bytes,length:row.data.length});
      last=entry.data;
      if(latest===entry){
        latest=null;
        if(entry.burst.backup)try{localStorage.removeItem(entry.burst.backup);}catch{}
      }
      entry.report?.(false);
    },()=>{
      // An aborted transaction leaves the previous snapshot intact. Retry
      // when opening Versions, unless a more recent edit already replaced it.
      if(latest===entry)pending=entry;
      entry.report?.(true);
    });
    return lastWrite;
  }
  function flush(){
    clearTimeout(idle);
    burst=null;
    return write();
  }
  function record(data,report,saved=false){
    clearTimeout(idle);
    if(!connection&&!opening)db().catch(()=>{});
    if (saved) burst=null;
    burst ||= {group:Date.now()+'-'+Math.random()};
    latest=pending={data,report,saved,burst};
    if(saved)return flush();
    // Keep the original idle boundary for grouping undoable history, but
    // never move the checkpoint timer forward on another keystroke.
    idle=setTimeout(flush,1050);
    if(data.length<=32768)return write();
    if(!timer)timer=setTimeout(write,data.length>256*1024?700:120);
  }
  // Closing a window can abort IndexedDB even when pagehide fires. Keep
  // only outstanding edits across window closes, scoped to this editor.
  // The next editor restores them as unbound history, never as live state.
  const handoff=database+':pending:';
  async function start(report){
    if(!connection&&!opening)db().catch(()=>{});
    let keys;
    try{keys=Object.keys(localStorage).filter(key=>key.startsWith(handoff)).sort();}catch{return;}
    for(const key of keys){
      let row;
      try{row=JSON.parse(localStorage.getItem(key));}catch{continue;}
      if(typeof row?.data!=='string'||!row.group||key!==handoff+row.group)continue;
      latest=pending={data:row.data,saved:!!row.saved,burst:{group:row.group,backup:key},resume:true,report};
      await flush();
    }
  }
  function leave(){
    if(latest)try{
      const {data,saved,burst}=latest;
      const key=handoff+burst.group;
      localStorage.setItem(key,JSON.stringify({group:burst.group,data,saved}));
      burst.backup=key;
    }catch{ /* Disabled or full. Still try the database. */ }
    flush();
  }
  window.addEventListener('beforeunload',leave);
  window.addEventListener('pagehide',leave);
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
  window.AlertRecovery={show,record,flush,start};
})();
