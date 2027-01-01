'use strict';
// Bind stable action names, never pad positions. Calling the desk's own
// controls keeps interlocks, transitions, host transport and LD limits intact.
window.StageKeys=(()=>{
 const storeKey='livepv.switcher.bindings.2';
 const oldIds=['playBasic','fullscreen','resume','double','cut','auto','lock','freeze','oneShot','record'];
 const pro='pro',both='both',local={transport:true},safe={duringReplay:true};
 let importGeneration=0;
 let actions=new Map(),assigned=new Map(),bindings=new Map(),saved={},panel,group='',capture,pending;
 const trigger=id=>()=>$(id)?.click();
 const unavailableInHost=a=>!!(window.StageHost?.active&&a.transport&&a.id!=='play'&&a.id!=='playBasic');
 const one=selector=>()=>document.querySelector(selector)?.click();
 function catalog(){
   const P=window.ProShow;
   let section='常用與播放';
   actions=new Map();
   function add(id,name,fn,key='',mode=pro,flags={}){
     actions.set(id,{id,name,section,run:typeof fn==='string'?trigger(fn):fn,key,mode,...flags})
   }
   add('playBasic','播放／暫停','play','Space','basic',{...local,...safe});
   add('play','播放／暫停','play','KeyP',pro,{...local,...safe});
   add('fullscreen','全螢幕','full','KeyF',both,safe);
   add('resume','交還自動','autoBack','KeyR',both);
   add('double','雙重曝光','macro','KeyD',both);
   add('restart','回到開頭','restart','',both,local);
   add('hook','下一段高潮','hook','',both,local);
   add('mute','切換靜音','mute','',both,{...local,...safe});
   add('help','操作手冊','help','Shift+Slash',both,safe);
   add('keys','快捷鍵設定',open,'Shift+KeyK',both,safe);
   add('mode','切換自動／專業',()=>$(view===pro?'basic':'pro').click(),'',both);
   add('pack','風格庫','pack','',both);
   add('liveSettings','直播設定','liveSettings','',both,safe);
   add('talkCamera','聊天模式／回到演出','talkCamera','',both);
   add('homeScene','回到我的場景／切到舞台','homeScene','',both);
   add('lights','燈控與演出','showDesk');
   add('rescue','固定半身','deskRescue');
   section='切換與轉場';
   add('cut','CUT 直接切換','cut','Enter');
   add('auto','AUTO 自動轉場','take','KeyA');
   add('autoSpace','AUTO 第二組','take','Space');
   add('lock','鎖定鏡頭','lock','KeyL');
   add('freeze','定格','freeze','KeyH');
   add('oneShot','指定一鏡','oneShot','KeyN');
   add('ftb','FTB 淡入／淡出黑場','ftb','',pro,safe);
   add('third','停在 ⅓','third');
   add('zero','退回 0%','zero');
   add('rehearse','預演轉場','rehearse');
   for(const [id,name] of Object.entries({...transitions,glyph:'字形'}))
     add('transition.'+id,'選擇轉場 · '+name,one('#fx [data-type="'+id+'"]'));
   for(const duration of [.15,.5,1.5])
     add('speed.'+duration,'轉場速度 · '+duration+' 秒',one('#speedRack [data-speed="'+duration+'"]'));
   section='機位與調度';
   const camKeys=['Digit1','Digit2','Digit3','Digit4','Digit5','Digit6','Digit7','Digit8','Digit9','Digit0','Minus','Equal'];
   for(let i=0;i<camKeys.length;i++)for(const preview of [true,false]){
     const n=i+1;
     add((preview?'pvw':'pgm')+n,'CAM '+n+(preview?'　預備 PVW':'　切出 PGM'),()=>{
       if(!channels.includes(i))return notice('請先新增 CAM '+n);
       assignCamera(preview,i)
     },(preview?'':'Shift+')+camKeys[i])
   }
   for(const [id,name] of Object.entries({preview:'送 PVW',home:'HOME 歸位',start:'從頭跑',go:'RUN 執行',hold:'HOLD 暫停',back:'REVERSE 倒轉'}))
     add('drive.'+id,'調度機位 · '+name,one('[data-drive="'+id+'"]'));
   add('zeroRoll','預覽傾角回正','zeroRoll');
   add('resetPv','還原預覽構圖','resetPv');
   add('edit','機位編輯','edit');
   section='合成與 KEY';
   for(let i=0;i<4;i++){
     add('keyPvw'+(i+1),'KEY '+(i+1)+'　調整與預覽','kPvw'+i);
     add('keyAir'+(i+1),'KEY '+(i+1)+'　切換播出','kAir'+i)
   }
   add('keyFade','目前 KEY 淡入／出','keyQuickFade');
   add('dsk','DSK 前景文字與字幕','dsk');
   add('led','兩側小螢幕','led');
   add('cover','全螢幕插播／回到舞台','cover');
   add('stillStore','擷取定格','stillStore');
   add('stillPV','定格送 PVW','stillPV');
   add('subPV','M/E 2 送 PVW','subPV');
   section='情境記憶';
   for(let i=1;i<=8;i++)add('m'+i,'叫用 M'+i,()=>{
     const slot=$('memPads').children[i-1];
     if(FlyDesk.state.record)return notice('請先完成儲存或取消選記憶格');
     if(slot.disabled)return notice('M'+i+' 尚未儲存');
     slot.click()
   });
   section='錄製與編排';
   add('record','開始／結束錄製','recPass','KeyO',pro,local);
   add('replay','開始／結束回放','playPass','',pro,{...local,...safe});
   add('timeline','開啟時間軸','timeline');
   add('score','演出編排','score');
   add('prev','暫停並定位上一鏡',()=>$('ldPrev').onclick(),'',pro,local);
   add('next','暫停並定位下一鏡',()=>$('ldNext').onclick(),'',pro,local);
   add('copy','複製組合','ldCopy');
   add('paste','套用組合','ldPaste');
   add('write','寫入這一鏡',()=>{
     if(P.active&&!P.snapshot().solo)P.store();
     else notice('請先接管演出項目並結束單獨試燈')
   });
   section='燈光陣型';
   add('release','燈控與演出 · 交還全部',P.release);
   function choices(key,list=P.catalog[key]){
     if(!list)return;
     const title=P.titles[key];
     add(key+'.auto',title+' · 交還自動',()=>P.drop(key));
     for(const [value,name] of list){
       const id=key==='palette'?window.StagePalettes?.key(value)??value:value;
       add(key+'.'+id,title+' · '+name.replace(/^VJ · /,''),()=>{
         if(!P.supported(key,value))return notice('此舞台或演出設定不支援「'+name+'」');
         P.set(key,value)
       })
     }
   }
   for(const key of ['ld','section','sweep'])choices(key);
   section='場館與光面';
   add('arena.release','交還場館',()=>P.drop(...P.arenaKeys));
   for(const key of P.arenaKeys)if(P.catalog[key])choices(key);
   section='燈區與推桿';
   for(const [key,min] of Object.entries(P.rate)){
     const title=P.titles[key],arena=P.arenaKeys.includes(key),max=arena?1:2;
     add(key+'.auto',title+' · 交還自動',()=>P.drop(key));
     for(const step of [-1,1]){
       add(key+(step>0?'.up':'.down'),title+(step>0?' · 增加 5%':' · 減少 5%'),()=>{
         if(!P.supported(key,1))return notice('此舞台或演出設定不支援「'+title+'」');
         // Start at the on-air fader, including zero and a saved Cue. Use
         // the same 5% detents as the desk without needing its tab open.
         const t=audio.currentTime;
         const held=P.read(plan[atShot(t)],t)[key];
         const value=held??(arena?singerLighting.cue?.arena?.[key]:null)??1;
         const next=(Math.round(clamp(value,min,max)*20)+step)/20;
         P.set(key,clamp(next,min,max),t)
       })
     }
   }
   section='色票與燈色';
   choices('palette');choices('light');
   section='雷射與特效';
   choices('laser');choices('fire');
   for(const key of ['spark','cryo','confetti','blinder','fog','dust'])
     choices(key,[['on',['fog','dust'].includes(key)?'開啟':'觸發'],['off','停用']]);
   section='VJ 背景';choices('wall');
   section='運鏡';
   choices('motion',ProCamera.all().map(([key,label])=>[key,ProCamera.group(key)+' · '+label]));
   section='文字 PV';choices('typeStyle');choices('screenLyrics')
 }
 // The physical key code distinguishes e.g. top-row 1 from numeric keypad 1.
 const display={Space:'空白鍵',ArrowUp:'↑',ArrowDown:'↓',ArrowRight:'→',ArrowLeft:'←',Slash:'/',Backslash:'\\',
   Backquote:'\x60',Semicolon:';',Quote:"'",Minus:'-',Equal:'=',Comma:',',Period:'.',BracketLeft:'[',BracketRight:']'};
 function pretty(chord){
   return chord?chord.split('+').map(s=>display[s]||s.replace(/^(Key|Digit)/,'').replace(/^Numpad/,'Num ')).join(' + '):''
 }
 function allowed(key){
   if(typeof key!=='string'||!/^(Ctrl\+)?(Alt\+)?(Shift\+)?(Meta\+)?[A-Za-z0-9]+$/.test(key))return false;
   const code=key.split('+').at(-1);
   if(!Object.hasOwn(display,code)&&!/^(Key[A-Z]|Digit\d|F([1-9]|1[0-9]|2[0-4])|Enter|Home|End|PageUp|PageDown|Insert|Delete|Numpad(\d|Add|Subtract|Multiply|Divide|Decimal|Enter))$/.test(code))return false;
   // Never let a global command close/reload the page or steal system keys.
   if(['F1','F5','F6','F10','F11','F12'].includes(code))return false;
   if(key.includes('Alt+')&&['F4','Space','ArrowLeft','ArrowRight','Home'].includes(code))return false;
   if(/Ctrl\+|Meta\+/.test(key)&&/^(Key[NTWQ]|F4|PageUp|PageDown|Delete)$/.test(code))return false;
   if(/^(Ctrl|Meta)\+(Key[ABDFGHJLOPRSUY]|Digit\d|Minus|Equal|BracketLeft|BracketRight)$/.test(key))return false;
   if(/^(Ctrl\+Shift\+|Shift\+Meta\+)Key[ABCIJOPR]$/.test(key))return false;
   return true
 }
 function chord(e){
   return (e.ctrlKey?'Ctrl+':'')+(e.altKey?'Alt+':'')+(e.shiftKey?'Shift+':'')+(e.metaKey?'Meta+':'')+e.code
 }
 function read(){
   try{
     const data=JSON.parse(localStorage.getItem(storeKey));
     if(data&&typeof data==='object'&&!Array.isArray(data))return data;
     const old=JSON.parse(localStorage.getItem('livepv.switcher.bindings.1'));
     if(Array.isArray(old)&&old.length===oldIds.length&&new Set(old).size===old.length&&old.every(allowed)){
       const migrated=Object.fromEntries(oldIds.map((id,i)=>[id,old[i]]));
       if(old[0]!=='Space')migrated.play=old[0];
       return migrated
     }
   }catch{}
   return {}
 }
 const overlap=(a,b)=>a.mode===both||b.mode===both||a.mode===b.mode;
 function conflicts(action,code){
   return code?(bindings.get(code)||[]).filter(a=>a!==action&&overlap(a,action)):[]
 }
 function rebuild(){
   bindings=new Map();assigned=new Map();
   // Explicit mappings take precedence over defaults during v1 migration.
   for(const custom of [true,false])for(const a of actions.values()){
     const v=saved[a.id];
     if(custom!==(v===''||allowed(v)))continue;
     const key=custom?v:a.key;
     if(!key||conflicts(a,key).length)continue;
     if(!bindings.has(key))bindings.set(key,[]);
     bindings.get(key).push(a);assigned.set(a.id,key)
   }
   titles()
 }
 function label(id,mode=pro){
   const key=id==='play'&&mode==='basic'?'playBasic':id,a=actions.get(key);
   if(!a||a.mode!==both&&a.mode!==mode)return '';
   return pretty(assigned.get(key))
 }
 function titles(){
   for(const [node,name,ids] of [['play','播放／暫停',['play']],['take','自動轉場',['autoSpace','auto']],['cut','直接切換',['cut']]]){
     const keys=ids.map(id=>label(id,view)).filter(Boolean).join(' 或 ');
     $(node).title=name+(keys?'（'+keys+'）':'')
   }
 }
 function changed(){
   document.dispatchEvent(new Event('stagekeyschange'))
 }
 function invoke(e){
   if(e.defaultPrevented||e.isComposing||e.repeat||e.keyCode===229||e.getModifierState('AltGraph'))return;
   const a=bindings.get(chord(e))?.find(a=>a.mode===both||a.mode===view);
   if(!a||document.querySelector('dialog[open]'))return;
   const target=e.composedPath()[0];
   if(target?.isContentEditable||target?.closest?.('input,textarea,select,[role=textbox],[role=combobox]'))return;
   if(target?.closest?.('button,a,summary,[role=button]')&&['Space','Enter','NumpadEnter'].includes(e.code))return;
   e.preventDefault();
   if(session.play&&!a.duringReplay)return;
   if(unavailableInHost(a))return notice('主控同步模式下，此快捷鍵不可用。請使用導播台或主控台上的對應操作。');
   a.run()
 }
 const hint='點按鍵欄再按新組合，可搭配 Ctrl、Alt、Shift 或 Meta。Esc 取消。';
 const profile='livepv.switcher.bindings';
 const snapshot=()=>Object.fromEntries(Array.from(actions.keys(),id=>[id,assigned.get(id)||'']));
 function exportKeys(){
   const file=new Blob([JSON.stringify({format:profile,version:2,bindings:snapshot()},null,2)],{type:'application/json'});
   const url=URL.createObjectURL(file),link=el('a');
   link.href=url;link.download='Live-Stage-Shortcuts.json';link.click();
   setTimeout(()=>URL.revokeObjectURL(url),1000)
 }
 async function importKeys(file){
   if(!file)return;
   cancel();
   const owner=importGeneration;
   try{
     if(file.size>512*1024)throw new Error('檔案太大');
     const data=JSON.parse(await file.text()),values=data?.bindings;
     if(!panel.open||owner!==importGeneration)return;
     if(data.format!==profile||data.version!==2||!values||typeof values!=='object'||Array.isArray(values))throw new Error('格式錯誤');
     const next=snapshot(),used=new Map();
     let skipped=0,updates=0;
     for(const [id,key] of Object.entries(values)){
       if(!actions.has(id)){skipped++;continue}
       if(key!==''&&!allowed(key))throw new Error('無效按鍵');
       if(next[id]!==key){updates++;next[id]=key}
     }
     // Keep actions absent from the file, rejecting any collisions with them.
     for(const [id,key] of Object.entries(next)){
       if(!key)continue;
       const a=actions.get(id),owners=used.get(key)||[];
       if(owners.some(other=>overlap(a,other)))return status('匯入檔的 '+pretty(key)+' 有衝突，設定未變更。');
       owners.push(a);used.set(key,owners)
     }
     const extra=skipped?'略過 '+skipped+' 個未收錄的操作。':'';
     if(!updates)return status('沒有需要變更的按鍵。'+extra);
     pending=()=>{saved=next;save('已匯入並更新 '+updates+' 項快捷鍵。'+extra)};
     $('hkConfirm').textContent='確認匯入';
     status('將變更 '+updates+' 項快捷鍵。'+extra+'檔案未列出的操作會保留。',true);
     $('hkCancel').focus()
   }catch{if(panel.open&&owner===importGeneration)status('匯入失敗，請選擇由快捷鍵設定匯出的 JSON 檔。')}
 }
 function status(message=hint,confirm=false){
   $('hkNote').textContent=message;
   $('hkConfirm').hidden=$('hkCancel').hidden=!confirm;
   $('hkImport').hidden=$('hkExport').hidden=$('factoryKeys').hidden=confirm
 }
 function cancel(message){
   importGeneration++;
   if(capture){
     capture.button.textContent=pretty(assigned.get(capture.action.id))||'未設定';
     capture.button.classList.remove('hkWaiting');capture=null
   }
   pending=null;status(message)
 }
 function save(message,focus){
   cancel();rebuild();
   saved=snapshot();
   try{localStorage.setItem(storeKey,JSON.stringify(saved))}
   catch{message+=' · 本次有效，無法寫入瀏覽器'}
   render();changed();status(message);
   if(focus)for(const row of $('bindings').children){
     if(row.dataset.action===focus){row.querySelector('.hkBind').focus({preventScroll:true});break}
   }
 }
 function propose(action,key){
   cancel();
   const prior=conflicts(action,key);
   function apply(){
     for(const other of prior)saved[other.id]='';
     saved[action.id]=key;save(action.name+'　'+(key?'已設為 '+pretty(key):'已解除'),action.id)
   }
   if(!prior.length){apply();return}
   pending=apply;
   $('hkConfirm').textContent='確認改綁';
   const describe=a=>a.name+(a.id==='play'?'（專業）':a.id==='playBasic'?'（基礎）':'');
   status(pretty(key)+' 已用於「'+prior.map(describe).join('、')+'」。改綁到「'+describe(action)+'」將解除原設定。',true);
   $('hkCancel').focus()
 }
 function listen(e){
   if(e.isComposing||e.keyCode===229)return;
   if(e.code==='Escape'&&(capture||pending)){
     e.preventDefault();e.stopPropagation();cancel();return
   }
   if(!capture)return;
   if(e.code==='Tab'){cancel();return}
   e.preventDefault();e.stopPropagation();
   if(e.repeat||/^(Control|Alt|Meta|Shift)(Right|Left)$/.test(e.code))return;
   const key=chord(e);
   if(e.getModifierState('AltGraph')||!allowed(key)){status('此按鍵可能已被系統保留，請另按一組，或按 Esc 取消。');return}
   propose(capture.action,key)
 }
 function makeRow(action){
   const {id,name,mode,key}=action;
   const row=el('div',undefined,'hkAction'),code=assigned.get(id)||'';
   row.dataset.action=id;
   const title=el('span',name);
   if(mode!==pro)title.append(el('small',mode==='basic'?'基礎':'共用'));
   else if(id==='play')title.append(el('small','專業'));
   if(action.transport&&window.StageHost?.active)title.append(el('small',unavailableInHost(action)?'主控同步時不可用':'主控同步'));
   if(code!==key)row.classList.add('hkChanged');
   const bind=el('button',pretty(code)||'未設定','hkBind'),clear=el('button','解除','hkClear'),reset=el('button','預設','hkDefault');
   bind.setAttribute('aria-label',title.textContent+'　'+(pretty(code)||'未設定')+'，設定按鍵');
   bind.classList.toggle('hkEmpty',!code);
   bind.title=code?'更換按鍵':'按下新組合';
   bind.onclick=()=>{
     cancel();capture={action,button:bind};
     bind.focus();bind.textContent='請按下新組合';bind.classList.add('hkWaiting');
     status('正在設定「'+name+'」。按下新組合，或按 Esc 取消。')
   };
   bind.onblur=()=>{if(capture?.button===bind)cancel()};
   clear.setAttribute('aria-label','解除「'+title.textContent+'」');clear.disabled=!code;
   clear.onclick=()=>propose(action,'');
   reset.setAttribute('aria-label','還原「'+title.textContent+'」');
   reset.disabled=code===key||!key;reset.title=key?'預設為 '+pretty(key):'預設未綁定';
   if(!key)reset.hidden=true;
   reset.onclick=()=>propose(action,key);
   row.append(title,bind,clear,reset);return row
 }
 function render(){
   const clean=s=>s.toLowerCase().replace(/\s/g,'');
   const shown=s=>window.StageLocale?.t(s)??s;
   const query=clean($('hkFind').value);
   const sections=new Set(),list=[];
   for(const a of actions.values()){
     sections.add(a.section);
     const code=assigned.get(a.id)||'';
     if(group&&!(group==='bound'?code:group===a.section))continue;
     if(query){
       const keyLabel=pretty(code);
       if(!clean([a.section,a.name,a.id,code,keyLabel].join(' ')).includes(query)&&
          !clean([shown(a.section),shown(a.name),shown(keyLabel)].join(' ')).includes(query))continue
     }
     list.push(a)
   }
   const nav=$('hkSections');
   if(!nav.childElementCount){
     for(const section of ['','bound',...sections]){
       const b=el('button',section==='bound'?'已綁定':section||'全部操作');
       b.dataset.group=section;
       b.onclick=()=>{cancel();group=section;$('hkFind').value='';render();$('bindings').scrollTop=0};
       nav.append(b)
     }
   }
   for(const b of nav.children)press(b,b.dataset.group===group);
   $('hkCount').textContent=list.length+' 項';
   const fragment=document.createDocumentFragment();
   let current;
   for(const a of list){
     if(a.section!==current){
       current=a.section;
       const h=el('div',current,'hkHeading');
       h.append(el('small',current==='常用與播放'?'未標示的操作限專業模式':'專業模式'));
       fragment.append(h)
     }
     fragment.append(makeRow(a))
   }
   if(!list.length)fragment.append(el('p','找不到符合的操作，請換個關鍵字。'));
   $('bindings').replaceChildren(fragment)
 }
 function mount(){
   panel=el('dialog');panel.id='hotkeys';panel.setAttribute('aria-labelledby','hkTitle');
   panel.innerHTML=
     '<div class="hkTop"><h2 id="hkTitle">快捷鍵設定</h2><span id="hkCount"></span>'+
     '<input id="hkFind" type="search" placeholder="搜尋操作或按鍵" aria-label="搜尋操作或按鍵" autofocus>'+
     '<button class="primary" id="hkDone">完成</button></div>'+
     '<div class="hkColumns"><div id="hkSections" role="group" aria-label="操作分類"></div><div id="bindings"></div></div>'+
     '<div class="hkBottom"><span id="hkNote" role="status"></span><button id="hkCancel" hidden>取消</button>'+
     '<input id="hkFile" type="file" accept=".json" hidden><button id="hkImport">匯入</button><button id="hkExport">匯出</button>'+
     '<button class="primary" id="hkConfirm" hidden></button><button id="factoryKeys">還原全部</button></div>';
   document.body.append(panel);
   $('hkFind').oninput=()=>{cancel();group='';render();$('bindings').scrollTop=0};
   $('hkDone').onclick=()=>panel.close();
   $('hkExport').onclick=exportKeys;
   $('hkImport').onclick=trigger('hkFile');
   $('hkFile').onchange=e=>{importKeys(e.target.files[0]);e.target.value=''};
   $('hkCancel').onclick=()=>cancel();
   $('hkConfirm').onclick=()=>pending?.();
   $('factoryKeys').onclick=()=>{
     cancel();pending=()=>{saved={};save('已還原全部快捷鍵')};
     $('hkConfirm').textContent='確認還原';
     status('還原全部將清除所有自訂按鍵，包含基礎與專業兩種模式。',true);
     $('hkCancel').focus()
   };
   panel.addEventListener('keydown',listen,true);
   panel.addEventListener('close',()=>{cancel();$('bindings').replaceChildren();changed()});
   window.addEventListener('blur',()=>{if(capture)cancel()})
 }
 function open(){
   if(!panel)mount();
   const guide=$('guide');
   if(guide?.open)guide.close();
   if(panel.open)return;
   cancel();group=document.body.dataset.mode==='basic'?'bound':'';$('hkFind').value='';
   render();panel.showModal();
   $('bindings').scrollTop=$('hkSections').scrollTop=0
 }
 function init(){
   saved=read();catalog();rebuild();
   // A modal restores its opener on close. Don't leave mouse clicks focused
   // on the launcher, where the next Space / Enter would reopen it on air.
   window.addEventListener('click',e=>{
     if(e.detail>0&&!document.querySelector('dialog[open]'))
       e.target.closest('#help,#ldPaletteEdit,#pref-showPalette-edit')?.blur()
   },true);
   window.addEventListener('keydown',invoke);
   new MutationObserver(titles).observe(document.body,{attributes:true,attributeFilter:['data-mode']});
   document.addEventListener('stage-palettes-changed',()=>{
     catalog();rebuild();
     if(panel?.open){cancel();render()}
   })
 }
 return {init,open,label}
})();
