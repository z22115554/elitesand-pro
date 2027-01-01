'use strict';
// Only IDs cross the existing scene selector. Local GLBs live in the private
// desk origin, never in the programme window, show exports or song library.
window.StageLibrary=(()=>{
 const local=id=>typeof id==='string'&&/^local-[a-f0-9]{24}$/.test(id);
 const clips=new Map(),cache=new Map(),loads=new Map();
 let db,current=null,warning='';
 const id=()=>'local-'+Array.from(crypto.getRandomValues(new Uint8Array(12)),n=>n.toString(16).padStart(2,'0')).join('');
 function transaction(write,action){
   return new Promise((resolve,reject)=>{
     if(!db)throw Error('本機舞台庫無法使用');
     const tx=db.transaction(['info','files'],write?'readwrite':'readonly');
     let r;
     try{r=action(tx.objectStore('info'),tx.objectStore('files'))}
     catch(e){try{tx.abort()}catch{}reject(e);return}
     tx.oncomplete=()=>resolve(r?.result);
     tx.onabort=()=>reject(tx.error||Error('無法保存舞台'))
   })
 }
 const read=key=>transaction(false,(_,files)=>files.get(key));
 function register(meta){
   const key=meta.key;
   if(!local(key)||!meta.name||!meta.config)return;
   clips.set(key,meta);
   places[key]=meta.name;
   const list=fields.find(([k])=>k==='place')[2],item=list.find(v=>v[0]===key);
   if(item)item[1]=meta.name;else list.push([key,meta.name]);
   if(!prefsAllowed.place.includes(key))prefsAllowed.place.push(key);
   STAGE_PROFILES[key]={...DEFAULT_PROFILE,sides:null,...meta.profile};
   const hall=meta.config.hall?{edge:5,head:.1,bow:.006}:null;
   if(window.LiveHall)LiveHall.register(key,hall);
   else if(hall)HouseCrowd.halls[key]=hall;
   else delete HouseCrowd.halls[key];
   window.ProCamera?.registerVenue(key,STAGE_PROFILES[key]);
   LiveStages.add(key,k=>mount(key,k));
   for(const control of ['pref-place','ldStage']){
     const select=document.getElementById(control);
     if(!select)continue;
     const opt=Array.from(select.options).find(o=>o.value===key);
     if(opt)opt.textContent=meta.name;else select.add(new Option(meta.name,key))
   }
 }
 function dispose(key){
   const entry=cache.get(key);
   if(!entry||current===key)return;
   cache.delete(key);entry.asset.dispose()
 }
 async function init(){
   if(!window.indexedDB)return;
   try{
     const records=await new Promise((resolve,reject)=>{
       const r=indexedDB.open('live-stage.venues',1);
       r.onupgradeneeded=()=>{r.result.createObjectStore('info');r.result.createObjectStore('files')};
       r.onsuccess=()=>{
         db=r.result;db.onversionchange=()=>{db.close();db=null};
         transaction(false,info=>info.getAll()).then(resolve,reject)
       };
       r.onerror=()=>reject(r.error);
       r.onblocked=()=>reject(Error('本機舞台庫無法使用'))
     });
     for(const meta of records)register(meta)
   }catch{warning='無法開啟本機舞台庫，請檢查可用空間。'}
 }
 function get(key){return clips.get(key)}
 function active(key){
   return current===key||window.ready&&(opts.place===key||track.world.scene===key||window.VenueChange?.active)||loads.has(key)
 }
 async function save(meta,bytes){
   if(!local(meta.key)||active(meta.key))throw Error('請先切換到其他舞台，再修改正在使用的版本。');
   await transaction(true,(info,files)=>{info.put(meta,meta.key);files.put(bytes,meta.key)});
   dispose(meta.key);register(meta);
 }
 async function remove(key){
   if(!clips.has(key)||active(key))throw Error('請先切換到其他舞台，再移除此副本。');
   await transaction(true,(info,files)=>{info.delete(key);files.delete(key)});
   dispose(key);clips.delete(key);delete places[key];delete STAGE_PROFILES[key];
   window.LiveHall?.register(key,null);delete HouseCrowd.halls[key];LiveStages.remove(key);
   for(const list of [fields.find(([k])=>k==='place')[2],prefsAllowed.place]){
     const index=list.findIndex(v=>Array.isArray(v)?v[0]===key:v===key);if(index>=0)list.splice(index,1)
   }
   for(const menu of ['pref-place','ldStage'])document.getElementById(menu)?.querySelector('option[value="'+key+'"]')?.remove()
 }
 function ready(key){return cache.has(key)}
 function abort(){for(const c of loads.values())c.controller.abort();loads.clear()}
 function load(key){
   if(ready(key))return Promise.resolve();
   if(loads.has(key))return loads.get(key).promise;
   const controller=new AbortController(),signal=controller.signal;
   const job={controller};
   job.promise=(async()=>{
     const meta=get(key),data=await read(key);
     if(!meta||!data)throw Error('本機舞台檔案遺失，請重新指定 GLB。');
     signal.throwIfAborted();
     const asset=await StageGLB.load(data,{signal});
     try{
       signal.throwIfAborted();
       const model=StageFixtures.inspect(asset.scene);
       StageFixtures.align(model,meta.config);
       if(window.ready&&typeof renderer!=='undefined'&&renderer?.initTexture){
         await StageFixtures.upload(model,renderer,signal);signal.throwIfAborted()
       }
       if(get(key)!==meta)throw Error('舞台已變更，請重新選擇。');
       for(const stale of cache.keys())dispose(stale);
       cache.set(key,{model,asset})
     }catch(error){asset.dispose();throw error}
   })().finally(()=>{if(loads.get(key)===job)loads.delete(key)});
   loads.set(key,job);return job.promise
 }
 function mount(key,k){
   const entry=cache.get(key);if(!entry)throw Error('舞台未完成載入');
   StageFixtureLight.build(entry.model,k);
   current=key
 }
 function release(root){
   const kit=root?.userData?.stageKit;
   if(!kit)return;
   kit.bind?.(false);
   for(const mat of kit.panels||[])mat.dispose();
   kit.rig.release();const key=current;current=null;
   if(key&&track.world.scene!==key)dispose(key)
 }
 // Use the existing live wall clock, subtitles and still-image cache.
 // Only a UV surface explicitly designated by the creator/operator changes.
 function wall(kit,map){
   const surfaces=kit.m.activeScreens;
   const previous=surfaces.map(o=>o.material);
   const gain={value:1},material=new THREE.MeshBasicMaterial({map,side:THREE.DoubleSide,toneMapped:false});
   map.flipY=false;
   kit.panels=[material];
   material.onBeforeRender=()=>{
     const hide=scenery.userData.cameraEmpty&&['live','feed','imag'].includes(frameLook?.wall);
     material.color.setScalar(hide?0:frameLook?.wall==='media'?StageWallMedia.brightness:1)
   };
   kit.bind=active=>surfaces.forEach((o,i)=>{o.material=active?material:previous[i]});
   const group={set visible(v){kit.bind(v)}};
   return {group,screen:{clock:{value:0},mesh:{value:0},gain}}
 }
 function tour(seed){
   const pool=[...clips.values()].filter(m=>m.config.tour).sort((a,b)=>a.key.localeCompare(b.key));
   if(!pool.length)return null;
   const n=((Math.imul(seed,1664525)+1013904223)>>>0)%(pool.length+15);
   return pool[n]?.key
 }
 function constraint(pose,key){
   const cfg=clips.get(key)?.config;if(!cfg)return pose;
   if(pose.house&&!cfg.hall)return {...pose,house:false,emptyStage:true,d:7,h:5,y:1.6,elev:.08,yaw:0,target:[0,1.6,0]};
   if(pose.house||pose.freeAim||pose.emptyStage&&pose.target)return pose;
   const cap=cfg.angle*Math.PI/180;
   const yaw=Math.max(-cap,Math.min(cap,pose.yaw));
   const d=Math.min(pose.d,cfg.reach||15);
   return {...pose,d,yaw,h:pose.fixedFocal?pose.h*d/pose.d:pose.h}
 }
 function missing(key){
   if(!local(key)||clips.has(key))return false;
   warning='找不到自訂舞台，請從「我的舞台」重新匯入。';return true
 }
 return {get,id,local,init,active,read,save,remove,ready,load,abort,release,wall,tour,constraint,missing,
   list:()=>[...clips.values()],get warning(){return warning}}
})();
