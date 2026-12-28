'use strict';
// Saved choices are a library, while a cue, memory or exported style owns an
// immutable snapshot. Its key stays stable for shortcuts across library edits.
window.StagePalettes=(()=>{
 const factory=LiveStageDefaults.lighting.palettes,storage='livepv.switcher.palettes.1';
 const base=Object.entries(factory).map(([id,p])=>[id,p.label]),channels=['left','right','back'];
 const cache=new Map(),choices=[];
 const hex=v=>v.toString(16).padStart(2,'0');
 const color=a=>'#'+a.map(n=>hex(Math.round(255*n))).join('').toUpperCase();
 const newKey=()=>'u'+Array.from(crypto.getRandomValues(new Uint8Array(6)),hex).join('');
 const pack=(id,colors,name)=>id+'_'+colors.map(c=>c.slice(1).toLowerCase()).join('')+'_'+encodeURIComponent(name);
 const validName=s=>s.length>0&&s.length<=18&&s===s.trim()&&!/[\p{C}<>]/u.test(s);
 function custom(id){
   if(typeof id!=='string'||id[0]!=='u'||id.length>256)return;
   if(cache.has(id))return cache.get(id);
   const match=/^u[a-f0-9]{12}_([a-f0-9]{18})_(.+)$/.exec(id);
   if(!match)return;
   let label;
   try{label=decodeURIComponent(match[2])}catch{return}
   if(!validName(label)||encodeURIComponent(label)!==match[2])return;
   const rgb=match[1].match(/../g).map(n=>parseInt(n,16)/255);
   const value={label,left:rgb.slice(0,3),right:rgb.slice(3,6),back:rgb.slice(6)};
   if(cache.size>=128)cache.delete(cache.keys().next().value);
   cache.set(id,value);
   return value
 }
 const key=id=>custom(id)?id.slice(0,13):id;
 const get=id=>custom(id)||factory[id];
 function read(){
   try{
     const raw=JSON.parse(localStorage.getItem(storage)),keys=new Set();
     if(Array.isArray(raw))return raw.filter(id=>custom(id)&&!keys.has(key(id))&&keys.add(key(id)))
   }catch{}
   return []
 }
 let saved=read(),lastValue,preview=null,box,ui,fields,scope,source,raf;
 function list(){
   choices.splice(0,choices.length,...saved.map(id=>[id,custom(id).label]),...base)
 }
 list();
 function sync(force=false){
   const current=opts.showPalette,studio=track.world.scene==='studio';
   for(const id of ['pref-showPalette','live-showPalette']){
     const node=$(id);
     if(!node)continue;
     if(force||lastValue!==current){
       const items=[['auto',studio?'白棚固定':'依歌曲'],...choices];
       if(custom(current)&&!saved.includes(current))items.push([current,custom(current).label+' · 快照']);
       fill(node,items);
       for(const option of node.options)if(custom(option.value))option.setAttribute('translate','no');
       node.value=studio?'auto':current
     }
     const edit=$(id+'-edit');
     if(edit)edit.disabled=studio||!!session.play
   }
   lastValue=current
 }
 function refresh(){
   list();sync(true);
   document.dispatchEvent(new Event('stage-palettes-changed'));
   invalidate()
 }
 function wire(){
   for(const id of ['pref-showPalette','live-showPalette']){
     const select=$(id),edit=el('button','自訂','link toneEdit');
     edit.id=id+'-edit';edit.type='button';edit.setAttribute('aria-label','自訂全局燈光色票');
     edit.onclick=()=>open('global');
     if(id==='pref-showPalette'){
       const title=select.previousElementSibling;title.classList.add('toneLabel');title.append(edit)
     }else select.after(edit)
   }
   addEventListener('storage',e=>{if(e.key===storage||!e.key){saved=read();refresh();if(box?.open)renderList()}})
 }
 function open(mode='global'){
   if(!window.ready||box?.open||track.world.scene==='studio'||session.play)return;
   if(!box)init();
   scope=mode==='live'?'live':'global';
   const active=scope==='live'?ProShow.snapshot().palette:opts.showPalette;
   const id=active&&active!=='auto'?active:singerLighting.cue?.showPalette;
   ui.scope.textContent=scope==='live'?'燈控 · 即時接管':'全局 · 全曲套用';
   press(ui.view,false);
   select(get(id)?id:base[0][0]);
   box.showModal();
   ui.list.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'});
   const c=ui.mini.getContext('2d');
   let last=-Infinity;
   // Small copy of the existing PGM, never a second scene or WebGL render.
   function monitor(now){
     if(!box.open)return;
     if(now-last>=100){c.drawImage($('pg'),0,0,ui.mini.width,ui.mini.height);last=now}
     raf=requestAnimationFrame(monitor)
   }
   monitor(performance.now())
 }
 function renderList(){
   ui.list.replaceChildren();
   const row=id=>{
     const p=get(id),btn=el('button',undefined,'toneRow');
     btn.type='button';btn.dataset.tone=id;btn.title=p.label;
     if(custom(id))btn.setAttribute('translate','no');
     const bars=el('span',undefined,'toneBars');
     for(const k of channels){
       const swatch=el('i');swatch.style.backgroundColor=color(p[k]);bars.append(swatch)
     }
     btn.append(bars,el('span',p.label,'toneTitle'));
     press(btn,source===id);btn.onclick=()=>select(id);
     ui.list.append(btn)
   };
   if(custom(source)&&!saved.includes(source)){
     ui.list.append(el('small','目前快照'));row(source)
   }
   if(saved.length){ui.list.append(el('small','我的色票'));saved.forEach(row)}
   ui.list.append(el('small','內建色票'));base.forEach(([id])=>row(id))
 }
 function select(id){
   source=id;
   const p=get(source),editable=saved.includes(id);
   renderList();
   ui.name.value=custom(id)?p.label:'';
   ui.update.hidden=ui.remove.hidden=!editable;
   ui.create.classList.toggle('primary',!editable);
   for(const [i,{picker,code}] of fields.entries()){
     picker.value=code.value=color(p[channels[i]]);
     code.removeAttribute('aria-invalid')
   }
   ui.message.textContent='';
   change()
 }
 function trial(value){
   if(value===preview)return;
   preview=value;invalidate()
 }
 function change(){
   const valid=fields.every(({code})=>!code.hasAttribute('aria-invalid'));
   const colors=fields.map(({picker})=>picker.value);
   ui.update.disabled=ui.create.disabled=!valid;
   if(valid)ui.message.textContent='';
   else ui.message.textContent='請輸入六位色碼，例如 #F4B855';
   const on=ui.view.getAttribute('aria-pressed')==='true';
   ui.view.textContent=on?'停止試色':'試色';
   ui.status.textContent=on?'試色中 · 正在播出':'啟用後會同步改變播出畫面';
   ui.status.classList.toggle('on',on);
   if(!on)trial(null);
   else if(valid)trial(pack('u000000000000',colors,'試色'))
 }
 function store(next){
   try{localStorage.setItem(storage,JSON.stringify(next))}
   catch{ui.message.textContent='無法儲存，請檢查瀏覽器儲存空間';return false}
   saved=next;refresh();return true
 }
 function save(update){
   const name=ui.name.value.trim();
   if(!validName(name)){ui.message.textContent='請輸入 1 至 18 字的色票名稱';ui.name.focus();return}
   if(update&&!saved.includes(source)){ui.message.textContent='原色票已變更，請另存新色票';return}
   const rest=update?saved.filter(id=>id!==source):saved;
   if([...rest.map(id=>get(id).label),...base.map(x=>x[1])].includes(name)){
     ui.message.textContent='已有同名色票，請改用其他名稱';ui.name.select();return
   }
   const id=pack(update?key(source):newKey(),fields.map(f=>f.picker.value),name);
   if(!store([id,...rest]))return;
   trial(null);
   if(scope==='live')ProShow.set('palette',id);
   else pref('showPalette',id);
   box.close();
   notice(scope==='live'?'色票已儲存，正在接管燈光與 VJ':'色票已儲存並套用至全局')
 }
 function remove(){
   if(!saved.includes(source)||!confirm('刪除「'+get(source).label+'」？正在使用的指定色票會解除，已存的鏡頭、記憶及風格檔保留原色。'))return;
   if(!store(saved.filter(id=>id!==source)))return;
   trial(null);
   if(ProShow.snapshot().palette===source)ProShow.drop('palette');
   if(opts.showPalette===source){opts.showPalette='auto';syncControls();invalidate()}
   box.close();notice('已刪除色票')
 }
 function init(){
   box=el('dialog');box.id='toneEditor';box.setAttribute('aria-labelledby','toneTitle');
   box.innerHTML=
    '<div class="toneHead"><h2 id="toneTitle">自訂主視覺色票</h2><small id="toneScope"></small><button id="toneCancel" class="link" autofocus>取消</button></div>'+
    '<div class="toneBody"><div id="toneList"></div>'+
    '<div class="tonePanel"><label for="toneName">色票名稱</label><input id="toneName" maxlength="18" placeholder="輸入名稱" autocomplete="off">'+
    '<div id="toneFields"></div><div class="toneActions"><button class="link" id="toneSwap">互換主副色</button><button class="link" id="toneReset">還原色彩</button></div></div>'+
    '<div class="tonePanel"><div class="toneMonitor">節目輸出　PGM</div><canvas id="toneMini" width="512" height="288"></canvas>'+
    '<div class="toneActions"><button id="toneView" aria-pressed="false">試色</button><small id="toneStatus"></small></div></div></div>'+
    '<div class="toneFoot"><button id="toneRemove" class="link">刪除色票</button><small id="toneMessage" role="status"></small>'+
    '<button id="toneCreate">另存新色票</button><button id="toneUpdate" class="primary">儲存變更</button></div>';
   document.body.append(box);
   ui={};
   for(const name of ['Scope','Message','List','Name','Mini','View','Status','Remove','Create','Update'])ui[name.toLowerCase()]=$('tone'+name);
   fields=channels.map((k,i)=>{
     const title=['主色','副色','背景'][i],row=el('div',undefined,'toneField'),label=el('label',title),picker=el('input'),code=el('input');
     picker.type='color';picker.id='tone-'+k;label.htmlFor=picker.id;
     code.id=picker.id+'-hex';code.setAttribute('aria-label',title+' HEX');code.maxLength=7;code.spellcheck=false;
     function valid(){code.removeAttribute('aria-invalid');change()}
     picker.oninput=()=>{code.value=picker.value.toUpperCase();valid()};
     code.oninput=()=>{
       const value=code.value.trim().replace(/^#/,'').toUpperCase();
       if(/^[A-F0-9]{6}$/.test(value)){picker.value='#'+value;valid()}
       else{code.setAttribute('aria-invalid','true');change()}
     };
     code.onblur=()=>{if(!code.hasAttribute('aria-invalid'))code.value=picker.value.toUpperCase()};
     row.append(label,picker,code);$('toneFields').append(row);
     return {picker,code}
   });
   ui.view.onclick=()=>{press(ui.view,ui.view.getAttribute('aria-pressed')!=='true');change()};
   ui.create.onclick=()=>save(false);ui.update.onclick=()=>save(true);ui.remove.onclick=remove;
   on('toneSwap',()=>{
     const [a,b]=fields;
     [a.picker.value,b.picker.value]=[b.picker.value,a.picker.value];
     a.picker.oninput();b.picker.oninput()
   });
   on('toneReset',()=>{
     fields.forEach(({picker},i)=>{picker.value=color(get(source)[channels[i]]);picker.oninput()})
   });
   on('toneCancel',()=>box.close());
   box.onclose=()=>{cancelAnimationFrame(raf);trial(null)}
 }
 return {key,choices,custom,wire,sync,open,get preview(){return preview}}
})();
