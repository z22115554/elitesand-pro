'use strict';
// Warnings belong to the operator, never to the programme or its captures.
(()=>{
 if(document.body.dataset.obs==='1')return;
 const by=id=>document.getElementById(id);
 const write=(node,label)=>{
   if(window.StageLocale)window.StageLocale.write(node,label);
   else if(node.textContent!==label)node.textContent=label
 };
 function element(tag,id,label){
   const node=document.createElement(tag);
   if(id)node.id=id;
   if(label)write(node,label);
   return node
 }
 function button(id,label,action){
   const node=element('button',id,label);
   node.type='button';node.onclick=action;
   return node
 }
 function select(id,label,items,change){
   const node=element('select',id);
   node.setAttribute('aria-label',label);
   for(const [key,name] of Object.entries(items)){
     const option=element('option','',name);option.value=key;node.append(option)
   }
   node.onchange=()=>change(node.value);
   return node
 }
 function row(label,node,cls){
   const wrap=element('div');
   wrap.className=cls;
   const title=element('label','',label);title.htmlFor=node.id;
   wrap.append(title,node);
   return wrap
 }

 // Both venue menus own the same transition preference. Their controls are
 // created by the desk after loading the selected venue.
 function setupVenue(){
   const venue=window.VenueChange;
   if(!venue)return;
   const title='換場效果',styles={auto:'自動',zoom:'虛化變焦',black:'熄燈',beam:'燈光掃場',led:'LED 接管',
     crowd:'觀眾過場',wipe:'斜向擦拭',cut:'直接切換'};
   function change(value){
     venue.setStyle(value);
     for(const id of ['safetyVenue','ldVenueChange'])if(by(id))by(id).value=venue.style
   }
   for(const [menu,id,pro] of [['pref-place','safetyVenue',false],['ldStage','ldVenueChange',true]]){
     const place=by(menu);
     if(!place||by(id))continue;
     const input=select(id,title,styles,change);input.value=venue.style;
     (pro?place:place.parentElement).after(row(title,input,pro?'safetyVenueRow':'field'))
   }
 }
 window.addEventListener('stage-ready',setupVenue);
 setupVenue();

 const safety=window.StageSafety;
 if(!safety||!by('livePanel'))return;
 const prefs=element('details','safetyOptions');
 const shot=select('safetyShot','救場鏡頭',{auto:'自動',emptyHouse:'觀眾席空景',beamOnly:'光束空景',emptyTour:'舞台巡遊',led:'LED 接管'},
   shot=>safety.configure({shot}));
 const back=select('safetyReturn','訊號穩定後',{auto:'自動回場',manual:'手動確認回場'},
   mode=>safety.configure({manual:mode==='manual'}));
 const demo=button('safetyDemo','使用示範角色',()=>window.StageSafetySettings.demo());
 prefs.append(element('summary','','播出保護'),row('救場鏡頭',shot,'liveRow'),
   row('訊號穩定後',back,'liveRow'),demo);
 by('liveWeb').after(prefs);

 function message({phase,reason,external,locked},host){
   if(phase==='off')return '已中斷角色來源，舞台保持空景。';
   if(phase==='brief')return '角色訊號不穩，正在確認畫面。';
   if(phase==='ready'&&!locked)return '全身取景穩定，請確認回場。';
   if(phase==='returning')return '取景已確認，正在回場。';
   if(locked){
     if(reason==='opaque')return '角色背景不透明。請開啟透明輸出後重新連線。';
     if(!external&&host?.vts?.ready&&host.consent?.vts&&host.stability?.enabled&&!host.stability.authorized)
       return '請在 VTS 開啟外掛 API 並允許連線，確認全身取景後重新連線。';
     if(!external&&host?.vts?.ready&&['adjusting','checking'].includes(host.framing?.phase))
       return '正在重新取景，完成後請按「重新連線」。';
     if(reason==='unavailable'&&host?.framing?.phase==='retry')return '全身取景未完成，請確認模型後重試。';
     if(reason==='clipped')return '角色未完整入鏡。請確認頭頂和腳底都在畫面內，再重新連線。';
     if(!external&&reason==='zoom')return 'VTS 模型或縮放已變更。請重新取景，確認後再連線。可在 VTS 鎖定模型位置，避免滾輪誤調。';
     if(reason==='size')return '角色大小異常，請恢復全身取景後重新連線。';
     if(reason==='position'||reason==='unstable')return '無法定位角色，請將全身移回畫面並保持穩定，再重新連線。';
     if(reason==='changed')return '來源已變更，請確認角色及全身取景後重新連線。';
     if(reason==='empty')return '來源畫面全透明，請確認已載入模型後重新連線。';
     if(external)return '角色訊號中斷，請確認來源程式與 Spout2，再重新連線。';
     if(host?.vts?.ready)return '已收到 VTS 畫面，請確認全身取景後重新連線。';
     return 'VTS 訊號中斷。請還原 VTS 視窗並確認 Spout2 已開啟，必要時重啟 VTS、載入模型，再重新連線。'
   }
   if(phase==='missing')return '等候角色訊號，暫時使用空景。';
   if(phase==='framing')return '正在確認全身取景，暫時使用空景。';
   return '正在檢查角色訊號與取景。'
 }
 // A failed rollback needs a durable warning even after a source recovers.
 let venueError=false,attention=false;
 // Keep the same actions accessible when the modal makes the desk inert.
 function strip(suffix){
   const bar=element('div',suffix?'stageSafetyPanel':'stageSafetyNotice');
   bar.hidden=true;bar.className='stageSafetyStrip';
   const text=element('div'),title=element('strong'),hint=element('span'),venue=element('strong');
   text.setAttribute('role','alert');text.setAttribute('aria-atomic','true');
   const fit=button('safetyReframe'+suffix,'重新取景',()=>window.StageSafetySettings.framing());
   const reconnect=button('safetyReconnect'+suffix,'重新連線',()=>{
     const s=safety.getState();
     if(s.locked||s.phase==='off')safety.reconnect()
   });
   const take=button('safetyTake'+suffix,'確認回場',()=>{
     const s=safety.getState();
     if(!s.locked&&s.phase==='ready')safety.take()
   });
   reconnect.className=take.className='primary';
   text.append(venue,title,hint);bar.append(text,fit,reconnect,take);
   if(suffix)by('livePanel').querySelector('.heading').after(bar);
   else document.querySelector('header').after(bar);
   return (s,host)=>{
     const {phase,locked,external}=s;
     const normal=['idle','live','demo'].includes(phase);
     bar.hidden=normal&&!venueError;
     venue.hidden=!venueError;
     if(venueError)write(venue,'換場失敗，請重新開啟導播台。');
     title.hidden=hint.hidden=normal;
     if(normal){fit.hidden=reconnect.hidden=take.hidden=true;return}
     const ready=!locked&&phase==='ready',off=phase==='off';
     write(title,ready?'等待回場':off?'空景演出':locked?'救場中':'訊號確認中');
     write(hint,message(s,host));
     const opts=host?.vts;
     fit.hidden=!locked||external||!host?.native||!opts?.ready||off;
     if(!fit.hidden)write(fit,!host.consent?.vts&&opts.canRestore?(opts.canDiscard?'清除過期紀錄':'還原上次設定'):
       host.consent?.vts&&host.framing?.canRetry?'重新取景':'設定畫質與取景');
     reconnect.hidden=!locked&&!off;
     take.hidden=!ready||venueError;
     fit.disabled=reconnect.disabled=take.disabled=!!host?.busy||!window.ready
   }
 }
 const bars=[strip(''),strip('Panel')];
 function refresh(){
   const s=safety.getState(),host=window.StageControls?.getState?.();
   for(const update of bars)update(s,host);
   const alert=venueError||s.phase==='ready'||s.locked&&s.phase!=='off';
   if(alert!==attention){
     attention=alert;
     window.StageGpu?.safetyAttention?.(alert)
   }
   if(shot.value!==s.shot)shot.value=s.shot;
   if(back.value!==(s.manual?'manual':'auto'))back.value=s.manual?'manual':'auto';
   demo.disabled=!window.ready||!!host?.busy;
   write(demo,s.phase==='demo'?'停用示範角色':'使用示範角色')
 }
 window.addEventListener('stage-safety',refresh);
 window.addEventListener('stage-venue-error',event=>{
   venueError=event.detail?.error===true;
   refresh()
 });
 window.addEventListener('stage-ready',refresh);
 window.StageControls?.subscribe?.(refresh);
 refresh()
})();
