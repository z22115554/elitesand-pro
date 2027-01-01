'use strict';
// Model bytes, calibration and preview stay on this desk. Applying a venue
// is always a separate operator action, even after a successful import.
(()=>{
 const lib=StageLibrary,F=StageFixtures,tr=s=>window.StageLocale?.t(s)||s;
 const by=id=>document.getElementById(id);
 const dialog=document.createElement('dialog');dialog.id='venuePicker';dialog.setAttribute('aria-labelledby','venueTitle');
 dialog.innerHTML=`
 <div class="vpTitle"><h2 id="venueTitle">我的舞台</h2><span>本機 GLB</span><button id="vpDone" data-close aria-label="關閉舞台庫">關閉舞台庫</button></div>
 <div class="vpLayout">
 <aside><button id="vpAdd">匯入舞台</button><div id="vpList"></div></aside>
 <div id="vpBody">
 <button id="vpDrop"><svg width="64" height="48" viewBox="0 0 64 48" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="m5 33 27 11 27-11-27-11zM5 33V9h54v24M5 9l6-5h42l6 5M32 30V13m-7 7 7-7 7 7"/></svg><b>拖入 GLB 或選擇檔案</b><span>請使用內嵌貼圖的 glTF 2.0 單檔</span></button>
 <div id="vpShow" hidden>
 <div class="vpMonitor"><canvas id="vpCanvas" aria-label="舞台預覽"></canvas><span>預覽</span></div>
 <div class="vpBar"><div id="vpTools" class="seg"><button data-tool="view">環視</button><button data-tool="floor">腳下位置</button><button data-tool="front">正面方向</button><button data-tool="screen">指定螢幕</button><button data-tool="detail">空景焦點</button></div><button id="vpTrial">試演</button></div>
 <div id="vpInfo" class="mono"></div>
 <div class="vpSettings">
 <label>名稱<input id="vpName" maxlength="40" autocomplete="off" translate="no"></label>
 <label>比例<input id="vpScale" type="number" min="0.00001" max="100000" step="any"></label>
 <label>燈光<select id="vpLights"><option value="auto">跟隨導播</option><option value="original">保留原燈</option></select></label>
 <label>螢幕<select id="vpScreen"><option value="auto">模型標記</option><option value="off">保留原材質</option><option value="picked">手動指定</option></select></label>
 </div>
 <div class="vpBar vpOptions"><label><input type="checkbox" id="vpHall">加上場館與觀眾</label><label><input type="checkbox" id="vpTour">加入隨曲選舞台</label><button id="vpReset">重設取景</button></div>
 <label id="vpShell" hidden><input type="checkbox" id="vpFill">為空燈殼補上固定燈</label><details id="vpPatch"><summary>燈具與試燈</summary><div id="vpBanks"></div></details>
 </div>
 <div id="vpHint" role="status"></div>
 </div></div>
 <div class="vpFoot"><button id="vpRemove">移除副本</button><button id="vpReplace">更新檔案</button><span></span><button id="vpSave">儲存舞台</button><button id="vpTake">切換舞台</button></div>
 <input id="vpFile" type="file" hidden accept=".glb,model/gltf-binary">`;
 document.body.append(dialog);
 const button=by('venueLibrary'),pick=by('vpFile'),tools=Array.from(dialog.querySelectorAll('[data-tool]'));
 let asset,model,monitor,data,selection,job,updated=false,replacing=false,changed=false,writing=false,solo=-1;
 const tips={view:'拖曳環視，滾輪縮放。金色標尺為歌手位置。',floor:'點選歌手站立的地面',front:'點選歌手前方的台口',screen:'點選有 UV 的螢幕平面',detail:'點選聊天斷訊時要拍攝的布景'};
 const hint=s=>by('vpHint').textContent=tr(s);
 function tool(key){
   for(const b of tools)b.setAttribute('aria-pressed',String(b.dataset.tool===key));
   monitor?.aim(key);by('vpTrial').textContent=tr('試演');hint(tips[key])
 }
 function sync(){
   const locked=!!selection&&lib.active(selection),show=!!monitor;
   for(const key of ['Remove','Replace','Take'])by('vp'+key).hidden=!selection||!show;
   by('vpSave').hidden=!show;
   by('vpSave').disabled=writing||locked||!changed;
   by('vpTake').disabled=writing||locked||changed||!!session.play;
   by('vpRemove').disabled=by('vpReplace').disabled=writing||locked;
   by('vpShow').hidden=!show;by('vpDrop').hidden=show;
   by('vpAdd').disabled=by('vpDone').disabled=writing;
   for(const el of by('vpList').children)el.setAttribute('aria-pressed',String(el.dataset.id===selection));
 }
 function edit(){delete by('vpRemove').dataset.confirm;changed=true;by('vpRemove').textContent=tr('移除副本');sync()}
 function list(){
   const menu=by('vpList');menu.replaceChildren();
   for(const meta of lib.list()){
     const b=document.createElement('button');b.dataset.id=meta.key;
     const img=new Image();img.alt='';if(meta.thumb?.startsWith('data:image/jpeg;base64,'))img.src=meta.thumb;
     const label=document.createElement('span');label.translate=false;label.textContent=meta.name;
     b.append(img,label);b.onclick=()=>{if(!writing&&allow())load(null,meta)};menu.append(b)
   }
 }
 function clear(){
   job?.abort();job=null;monitor?.close();asset?.dispose();
   asset=model=monitor=data=selection=null;
   delete by('vpRemove').dataset.confirm;changed=updated=false;solo=-1;replacing=false;
   by('vpPatch').open=false;by('vpRemove').textContent=tr('移除副本');sync()
 }
 function allow(){
   if(!changed||!monitor)return true;
   if(by('vpBody').dataset.discard==='yes')return true;
   by('vpBody').dataset.discard='yes';hint('有未儲存的調整，再按一次放棄。');return false
 }
 function resetDiscard(){delete by('vpBody').dataset.discard}
 function fields(){
   const c=model.config;
   by('vpScale').value=+c.scale.toPrecision(6);by('vpLights').value=c.lights;
   by('vpShell').hidden=!model.missing.length||model.baseCount+model.missing.length>256;
   by('vpFill').checked=!!c.fill;
   by('vpHall').checked=!!c.hall;by('vpTour').checked=!!c.tour;
   by('vpScreen').value=typeof c.screen==='number'?'picked':c.screen;
   by('vpScreen').options[2].disabled=typeof c.screen!=='number'
 }
 function banks(){
   const b=by('vpBanks');b.replaceChildren();solo=-1;monitor.solo(-1);
   for(const [key,name] of Object.entries(F.roles)){
     const set=model.lamps.filter(l=>l.role===key);if(!set.length)continue;
     const section=document.createElement('div'),row=document.createElement('label'),toggle=document.createElement('input');
     toggle.type='checkbox';toggle.checked=model.config.groups?.[key]!=='hold';
     toggle.onchange=()=>{model.config.groups[key]=toggle.checked?'auto':'hold';edit()};
     row.append(toggle,tr(name));section.append(row);
     for(const l of set){
       const btn=document.createElement('button');btn.type='button';btn.textContent=String(l.lane+1).padStart(2,'0');btn.title=l.name;
       btn.onclick=()=>{
         solo=solo===l.index?-1:l.index;
         for(const n of b.querySelectorAll('button'))n.setAttribute('aria-pressed',String(btn===n&&solo>=0));
         monitor.solo(solo<0?-1:l.channel)
       };
       section.append(btn)
     }
     b.append(section)
   }
   by('vpPatch').hidden=!model.lamps.length
 }
 function info(){
   const moving=model.lamps.filter(l=>l.pan).length;
   by('vpInfo').textContent=[tr('可轉向')+' '+moving,tr('固定燈')+' '+(model.lamps.length-moving),
     tr('待指定')+' '+(model.config.fill?0:model.missing.length),tr('螢幕')+' '+model.activeScreens.length,asset.stats.triangles.toLocaleString()+' △'].join('　／　')
 }
 async function load(file,meta=null){
   clear();resetDiscard();
   const entry=job=new AbortController(),signal=entry.signal;
   by('vpDrop').disabled=true;hint('正在檢查模型與貼圖…');
   try{
     if(file&&(!/\.glb$/i.test(file.name)||file.size>StageGLB.maxBytes))throw Error('請選擇 128 MB 以內的 GLB');
     const bytes=await(file?file.arrayBuffer():lib.read(meta.key));signal.throwIfAborted();
     const parsed=await StageGLB.load(bytes,{signal});
     if(signal.aborted){parsed.dispose();return}
     asset=parsed;data=bytes;selection=meta?.key||null;changed=!!file;
     model=F.inspect(asset.scene);
     const config=structuredClone(!file&&meta?meta.config:model.defaults);
     updated=!!(file&&meta);
     if(updated)config.tour=meta.config.tour;
     F.align(model,config);
     by('vpName').value=meta?.name||file.name.replace(/\.glb$/i,'').slice(0,40);
     monitor=StageFitting.open(by('vpCanvas'),model,state=>{
       if(state==='end'){by('vpTrial').textContent=tr('試演');return}
       if(state==='miss'||state==='uv')return hint('請選擇模型上的有效表面');
       fields();banks();info();tool('view');edit()
     });
     fields();banks();info();tool('view');sync();
     if(selection&&lib.active(selection))hint('使用中的舞台可試演，切換到其他舞台後才能修改。');
     else if(asset.stats.animations||asset.stats.cameras)hint('保留模型，使用聲嶼導播。內建動畫與攝影機不播放。');
     else if(asset.stats.drawCalls>450||asset.stats.triangles>400000)hint('模型較複雜，請先試演並檢查顯示效能。')
   }catch(e){
     if(entry===job){clear();hint(e.message||'舞台載入失敗')}
   }finally{if(!job||entry===job)by('vpDrop').disabled=false}
 }
 function choose(update=false){
   if(writing||!update&&!allow())return;
   replacing=update;pick.value='';pick.click()
 }
 pick.onchange=()=>{if(pick.files[0])load(pick.files[0],replacing?lib.get(selection):null)};
 by('vpAdd').onclick=by('vpDrop').onclick=()=>choose();
 by('vpReplace').onclick=()=>choose(true);
 dialog.ondragover=e=>e.preventDefault();
 dialog.ondrop=e=>{
   e.preventDefault();e.stopPropagation();
   if(!writing&&e.dataTransfer.files[0]&&allow())load(e.dataTransfer.files[0])
 };
 dialog.addEventListener('input',resetDiscard);
 for(const b of tools)b.onclick=()=>tool(b.dataset.tool);
 by('vpName').oninput=edit;
 by('vpScale').onchange=e=>{
   const n=e.target.valueAsNumber;
   if(n>=.00001&&n<=100000){model.config.scale=n;monitor.rebuild();edit()}
   fields()
 };
 by('vpLights').onchange=e=>{model.config.lights=e.target.value;edit()};
 by('vpScreen').onchange=e=>{if(e.target.value!=='picked')model.config.screen=e.target.value;monitor.rebuild();info();fields();edit()};
 by('vpHall').onchange=e=>{model.config.hall=e.target.checked;monitor.rebuild();edit()};
 by('vpFill').onchange=e=>{model.config.fill=e.target.checked;monitor.rebuild();fields();banks();info();edit()};
 by('vpTour').onchange=e=>{model.config.tour=e.target.checked;edit()};
 by('vpReset').onclick=()=>{
   Object.assign(model.config,structuredClone(model.defaults),{tour:model.config.tour,hall:model.config.hall});
   monitor.rebuild();monitor.reset();fields();banks();info();tool('view');edit()
 };
 by('vpTrial').onclick=()=>{
   const running=monitor.trial();by('vpTrial').textContent=tr(running?'停止試演':'試演');
   hint(running?'半身、全身、側向推近、空景。播出畫面維持不變。':tips.view)
 };
 by('vpPatch').ontoggle=()=>{if(!by('vpPatch').open){solo=-1;monitor?.solo(-1);for(const b of by('vpBanks').querySelectorAll('button'))b.setAttribute('aria-pressed','false')}};
 by('vpSave').onclick=async()=>{
   const name=by('vpName').value.trim();
   if(!name)return hint('請輸入舞台名稱');
   const key=selection||lib.id();
   try{
     writing=true;sync();
     const config={...structuredClone(model.config),...StageFitting.check(model)};
     const wiring=F.slots(monitor.channels(),lib.get(key)?.wiring,updated);
     const meta={key,name,config,wiring,profile:F.profile(model),thumb:monitor.photo(),lights:model.lamps.length,projectors:model.lamps.some(l=>l.role==='gobo')};
     await lib.save(meta,data);
     selection=key;changed=updated=false;list();resetDiscard();hint('已存在本機，按「切換舞台」才會上場。')
   }catch(e){hint(e.name==='QuotaExceededError'?'空間不足，原有舞台已保留。':e.message)}
   finally{writing=false;sync()}
 };
 by('vpRemove').onclick=async()=>{
   if(!by('vpRemove').dataset.confirm){
     by('vpRemove').dataset.confirm=selection;by('vpRemove').textContent=tr('確認移除');hint('只移除聲嶼內的副本，原檔會保留。');return
   }
   if(by('vpRemove').dataset.confirm!==selection)return;
   try{writing=true;sync();await lib.remove(selection);clear();list();hint('已移除舞台副本')}
   catch(e){hint(e.message)}finally{writing=false;sync()}
 };
 by('vpTake').onclick=()=>{
   if(!selection||changed||lib.active(selection)||session.play)return;
   const key=selection;
   dialog.close();pref('place',key)
 };
 by('vpDone').onclick=()=>{if(allow())dialog.close()};
 dialog.oncancel=e=>{if(writing||!allow())e.preventDefault()};
 dialog.onclose=()=>{clear();resetDiscard()};
 dialog.addEventListener('click',e=>{if(e.target!==by('vpRemove')){delete by('vpRemove').dataset.confirm;by('vpRemove').textContent=tr('移除副本')}},true);
 dialog.addEventListener('keydown',e=>e.stopPropagation());
 button.onclick=()=>{list();sync();hint(lib.warning);dialog.showModal()};
 window.addEventListener('stage-ready',()=>{if(lib.warning)notice(lib.warning)},{once:true})
})();
