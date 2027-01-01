'use strict';
// A second control surface under the same PVW / PGM. No extra WebGL view,
// simulated program canvas or independent transport.
window.ShowConsole=(()=>{
 const P=window.ProShow;
 const tabs={ld:'燈光陣型',arena:'場館',movement:'燈具動態',laser:'雷射與氣氛',banks:'燈區',motion:'運鏡',wall:'VJ',typeStyle:'文字 PV'};
 let hallPage='score',cueShow;
 let tab='ld',cameraGroup='',open=false,sceneId=null,lastStamp='',liveStamp='',mount,clipboard=null,less=false;
 const by=(key,v)=>(key==='palette'&&window.StagePalettes?.custom(v)?.label)||
   (key==='motion'?P.cameras():P.catalog[key]||[]).find(x=>x[0]===v)?.[1];
 const elt=(tag,cls,text)=>el(tag,text,cls);
 function button(name,click,cls){
   const node=elt('button',cls,name);node.type='button';node.onclick=click;return node
 }
 function group(name,cls=''){
   const section=elt('div','ldSection '+cls);
   if(name)section.append(elt('div','ldCaption',name));
   return section
 }
 function icon(type){
   const shape={
     fold:'M1 4 13 22 7 2 17 7 13 22M43 4 31 22 37 2 27 7 31 22',
     canopy:'M2 8 16 3 42 8 28 3 2 8M2 11h40M7 15h30',
     split:'M1 6 14 23 19 2 6 7 14 23M43 6 30 23 25 2 38 7 30 23',
     iris:'M32 13a10 10 0 1 1-20 0 10 10 0 0 1 20 0M13 9h13l-6 13M31 17H18l6-13',
     rings:'M23 3a10 10 0 1 1-9 4M22 7a6 6 0 1 0 6 6',
     spokes:'M22 2v22M10 13h24M14 5l16 16M14 21 30 5',
     shards:'M22 2 8 18 34 9 22 2 36 18 10 9 22 2M14 11l8 13 8-13',
     whiteMatrix:'M4 3v20m6-20v20m6-20v20m6-20v20m6-20v20m6-20v20m6-20v20',
     eclipsePillars:'M3 23l8-20M8 23l8-20M13 23l8-20m3 0 8 20m-3-20 8 20M34 3l8 20M19 15a4 4 0 1 1 7 0',
     iceLattice:'M2 3l24 20M13 3l24 20M25 3l18 16M42 3 18 23M32 3 8 23M20 3 2 19M2 7h40',
     emeraldBlades:'M41 3 17 23M35 3 11 23M29 3 5 23M23 3 3 19',
     checkerBeat:'M4 3v9h8V3zm14 11v9h8v-9zM32 3v9h8V3z',
     rippleChase:'M2 12q6-18 14 0t14 0T43 9M2 18q6-18 14 0t14 0T43 15',
     layerBuild:'M4 22v-3m7 3v-7m7 7V11m7 11V8m7 14V5m7 17V2',
     soloFollow:'M18 3h8l6 18H12zM19 18l3-10 3 10',
     warmOutro:'M3 23h38M7 18l-4-9m10 9-2-6m20 6 2-6m4 6 4-9M18 17q4-9 8 0',
     magentaOutro:'M3 23h38M4 16a3 3 0 1 0 0-.1m9 .1a3 3 0 1 0 0-.1m12 .1a3 3 0 1 0 0-.1m9 .1a3 3 0 1 0 0-.1',
     strobeFreeze:'M24 2 12 15h9l-2 9 13-14h-9z',
     off:'M14 21 30 5M32 13a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
     flat:'M2 5l40 6L2 9l40 2M42 5 2 11l40-2',
     pyramid:'M21 4 9 22 2 3m7 19 2-19m12 1 12 18 7-19m-7 19L33 3',
     prism:'M3 3h38M4 7h36M21 9 9 23 2 9m21 0 12 14 7-14',
     laser:'M2 4h40M2 8h40M2 12h40M2 16h40M2 20h40',
     laserBreak:'M3 3l16 20M3 3l35 20M41 3 25 23M41 3 6 23',
     eclipseVortex:'M21 12c5-7 11 5 0 5S12 4 24 4s16 18-1 18S2 7 15 3M35 4q9 9 0 17',
     shutterGrid:'M3 5h21m4 0h12M3 10h10m5 0h22M3 15h25m5 0h7M3 20h18m5 0h14',
     monolithText:'M3 6h17M11 6v15m5 0 8-15 8 15M21 15h8M33 6h8l-8 15h8',
     radialSunburst:'M22 2v6m0 10v6M2 13h14m12 0h14M8 3l10 7m8 6 10 7M8 23l10-7m8-6 10-7',
     kaleidoPrism:'M22 2 4 13l18 10 18-10zM22 2l9 11-9 10-9-10zM4 13h36M22 2v21',
     starfieldWarp:'M2 6l12 4m-6 11 10-6m9-5 9-7m-7 12 13 6m-20-3v5m-3-16-3-4',
     silk:'M2 5q9 14 20 4t20 3M2 11q9 14 20 4t20 3M2 17q9 14 20 4t20 3',
     tunnel:'M4 2h36v21H4zM11 6h22v13H11zM17 10h10v5H17z',
     bars:'M4 8v11m5-15v18m5-13v7m5-12v18m5-14v11m5-15v18m5-11v5m5-9v13'
   }[type];
   if(!shape)return null;
   const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
   svg.setAttribute('viewBox','0 0 44 26');svg.setAttribute('aria-hidden','true');path.setAttribute('d',shape);svg.append(path);return svg
 }
 function pad(k,v,name,graph=false){
   const b=button(name.replace(/^VJ · /,''),()=>{
     const state=P.snapshot();
     const launch=k==='fire'&&v!=='off';
     if(state[k]===v&&!launch&&!['motion','section','ld','sweep','accent'].includes(k))P.drop(k);
     else P.set(k,v)
   },'ldPad');
   b.dataset.showKey=k;b.dataset.value=v;
   if(graph){const svg=icon(v);if(svg)b.prepend(svg)}
   if(!P.supported(k,v)){
     b.disabled=true;b.title=quickTweaks.lessFx?'已啟用「少一點特效」':'此舞台未配置對應設備'
   }
   return b
 }
 function grid(key,items,n,graph=false){
   const row=elt('div','ldGrid');row.style.setProperty('--n',n);
   for(const [v,name] of items)row.append(pad(key,v,name,graph));
   return row
 }
 function range(key,name,min=0,max=2){
   const box=elt('div','ldRange'),label=elt('label','',name),slider=elt('input');
   slider.type='range';slider.step=key==='passIn'||key==='passOut'?1:5;slider.min=min*100;slider.max=max*100;slider.value=100;
   slider.id='show-'+key;slider.dataset.fader=key;label.htmlFor=slider.id;
   slider.disabled=!P.supported(key,1);
   const out=button('100%',()=>P.drop(key),'ldValue');out.title='交還自動';out.setAttribute('aria-label',name+'交還自動');
   slider.oninput=()=>P.set(key,slider.valueAsNumber/100);
   box.append(label,slider,out);return box
 }
 function picker(key,name){
   const label=elt('label','ldSelect',name),select=elt('select');
   select.dataset.pick=key;select.id='show-'+key;
   fill(select,[['','跟隨演出'],...P.catalog[key]]);
   select.onchange=()=>P.set(key,select.value||null);
   select.disabled=!P.catalog[key].some(([v])=>P.supported(key,v));
   for(const option of select.options){
     if(!option.value||P.supported(key,option.value))continue;
     const reason=track.world.scene!=='studio'&&quickTweaks.lessFx?'已啟用「少一點特效」':'此舞台未配置對應設備';
     option.disabled=true;option.title=reason;option.textContent+=' · '+reason
   }
   label.append(select);return label
 }
 function palette(){
   const left=group('主視覺色票','ldSide');
   const edit=button('自訂',()=>window.StagePalettes.open('live'),'link toneEdit');
   edit.id='ldPaletteEdit';edit.setAttribute('aria-label','自訂主視覺色票');
   left.firstChild.append(edit);
   const row=grid('palette',P.catalog.palette,2);
   row.classList.add('toneShelf');
   if(row.childElementCount>6){
     const more=button('',()=>{
       row.scrollTop=row.scrollTop+row.clientHeight>=row.scrollHeight-1?0:row.scrollTop+row.clientHeight+5
     },'link toneEdit');
     more.title='切換色票頁，也可以捲動色票區';
     more.setAttribute('aria-label','切換色票頁');
     const count=Math.ceil(row.childElementCount/6);
     const update=()=>{more.textContent=(row.scrollTop+row.clientHeight>=row.scrollHeight-1?count:1+Math.floor(row.scrollTop/(row.clientHeight+5)))+' / '+count+' ›'};
     more.textContent='1 / '+count+' ›';row.onscroll=update;
     left.firstChild.insertBefore(more,edit)
   }
   for(const b of row.children){
     const c=LiveStageDefaults.lighting.palettes[b.dataset.value]||window.StagePalettes.custom(b.dataset.value);
     b.title=c.label;
     if(window.StagePalettes?.custom(b.dataset.value))b.setAttribute('translate','no');
     b.replaceChildren(elt('span','toneTitle',c.label));
     const swatch=elt('span','ldSwatch');
     const rgb=a=>'rgb('+a.map(v=>Math.round(v*255)).join(',')+')';
     swatch.style.background='linear-gradient(115deg,'+rgb(c.left)+' 50%,'+rgb(c.right)+' 50%)';
     b.prepend(swatch)
   }
   left.append(row,range('master','燈光亮度'),range('haze','光束霧感'),range('speed','掃動速度',.25));
   return left
 }
 function hitPads(){
   const right=group('單次觸發','ldSide ldHits');
   const grid=elt('div','ldGrid');grid.style.setProperty('--n',2);
   for(const key of ['spark','cryo','confetti','blinder']){
     const btn=pad(key,'on',P.titles[key]);btn.onclick=()=>P.set(key,'on');
     btn.append(elt('small','',key==='blinder'?'0.65 s':stageBurstSeconds(key).toFixed(1)+' s'));
     grid.append(btn)
   }
   const controls=elt('div','ldGrid');controls.style.setProperty('--n',2);
   const hits=['spark','cryo','confetti','blinder','fire'];
   controls.append(button('接回自動',()=>P.drop(...hits),'link'),
     button(P.supported('fire','off')?'停用五項':'停用四項',()=>{for(const k of hits)P.set(k,'off')}));
   right.append(grid,controls,picker('light','舞台燈色'));
   return right
 }
 function cameraTab(){
   const groups=new Map();
   for(const [id,label] of P.cameras()){
     const name=window.ProCamera?.group(id)||'運鏡';
     if(!groups.has(name))groups.set(name,[]);
     groups.get(name).push([id,label])
   }
   if(!groups.has(cameraGroup))cameraGroup=groups.keys().next().value;
   const panel=group(),nav=elt('div','ldNav');
   for(const name of groups.keys()){
     const b=button(name,()=>{cameraGroup=name;paintCenter()});
     press(b,name===cameraGroup);nav.append(b)
   }
   const edit=button('編輯目前鏡頭',()=>window.ProCamera?.editCurrent?.(),'link');
   edit.disabled=!window.ProCamera?.editCurrent;
   nav.append(edit);panel.append(nav,grid('motion',groups.get(cameraGroup)||[],4));
   return panel
 }
 function zones(){
   const area=group('實體燈區 · 點名稱單獨試燈，再點一次恢復','ldZones');
   const levels=scenery?.userData.lampGains||[],scene=track.world.scene;
   const labels=scenery?.userData.lightLabels||(scene==='studio'?['主光','補光','輪廓','背景']:
     ['左','右'].flatMap(side=>(scene==='glacier'?['內側','外側','面光']:['頂燈','拱燈','洗牆']).map(name=>side+name)));
   const body=elt('div','ldGrid');body.style.setProperty('--n',2);
   const ids=Array.from(levels,(_,i)=>P.zoneKey(i));
   ids.forEach((key,i)=>{
     const name=labels[i]||'燈 '+(i+1),box=range(key,name,0,1);
     const solo=button(name,()=>{
       P.solo(key)
     });
     box.firstChild.replaceWith(solo);box.children[1].setAttribute('aria-label',name);
     body.append(box)
   });
   if(!ids.length)body.append(elt('p','','此舞台沒有獨立燈區'));
   area.append(body);return area
 }
 function arenaTab(){
   const box=group('','ldHall'),nav=elt('div','ldNav');
   const pages={score:'段落收放',shape:'光面與投影',levels:'場館分區',audience:'觀眾動作'};
   if(hallPage!=='audience'&&!P.supported('hall','house'))hallPage='shape';
   for(const [k,name] of Object.entries(pages)){
     const b=button(name,()=>{hallPage=k;paintCenter()});
     b.disabled=k!=='shape'&&k!=='audience'&&!P.supported('hall','house');
     b.dataset.hallPage=k;press(b,k===hallPage);nav.append(b)
   }
   const back=button('交還場館',()=>P.drop(...P.arenaKeys,'crowdAct'),'link');
   back.title='保留其他接管項目';nav.append(back);box.append(nav);
   if(track.world.scene==='tidal'&&window.LiveHall)box.append(LiveHall.control(false));
   if(hallPage==='audience'){
     box.append(grid('crowdAct',P.catalog.crowdAct,4))
   }else if(hallPage==='score'){
     box.append(grid('hall',P.catalog.hall,4),elt('div','ldCaption','樂句重音 · 觸發一次'),grid('accent',P.catalog.accent,3));
   }else if(hallPage==='shape'){
     for(const [k,label] of [['fan','雷射光面'],['gobo','地面投影']]){
       const cap=elt('div','ldCaption',label);
       if(!P.supported(k,P.catalog[k][0][0]))cap.append(' · 目前設定或舞台不支援');
       box.append(cap,grid(k,P.catalog[k],5,true))
     }
     const row=elt('div','ldGrid');row.style.setProperty('--n',2);
     row.append(range('fanPower','光面亮度',0,1),range('goboPower','投影亮度',0,1));box.append(row)
   }else{
     const row=elt('div','ldGrid');row.style.setProperty('--n',2);
     for(const [k,label] of Object.entries(ArenaLD.banks)){
       if(k.endsWith('Power'))continue;
       if(P.supported(k,1))row.append(range(k,label,0,1))
     }
     box.append(row,elt('div','ldCaption','數值隨自動演出變化 · 拖曳接管，點百分比交還'))
   }
   return box
 }
 function paintCenter(){
   const center=$('ldMain');if(!center)return;
   invalidate();
   center.replaceChildren();lastStamp='';
   for(const b of $('ldTabs').children)press(b,b.dataset.tab===tab);
   const all=P.catalog,body=group();
   if(tab==='arena'){center.append(arenaTab());return}
   if(tab==='ld'){
     body.append(grid('ld',all.ld,4,true))
   }else if(tab==='movement'){
     body.append(elt('div','ldCaption','段落燈光'),grid('section',all.section,4),
       elt('div','ldCaption','光束走向'),grid('sweep',all.sweep,4),
       elt('div','ldCaption',P.titles.heads),grid('heads',all.heads,2),
       elt('div','ldCaption',P.titles.backFan),grid('backFan',all.backFan,2))
   }else if(tab==='laser'){
     body.append(grid('laser',all.laser,3,true));
     const head=elt('div','ldCaption',P.titles.fire);
     head.append(elt('small','','　'+stageBurstSeconds('fire').toFixed(1)+' s'));
     body.append(head,grid('fire',all.fire,4));
     const row=elt('div','ldGrid');row.style.setProperty('--n',2);
     for(const k of ['fog','dust','dropSeconds'])row.append(picker(k,P.titles[k]));
     body.append(row)
   }else if(tab==='banks'){center.append(zones());return}
   else if(tab==='motion'){center.append(cameraTab());return}
   else if(tab==='wall'){
     body.append(grid('wall',all.wall.slice(4),3,true),grid('wall',all.wall.slice(0,4),4));
     const row=elt('div','ldGrid');row.style.setProperty('--n',2);
     row.append(range('vjSpeed','動態速度',.25),range('vjEnergy','畫面能量'));body.append(row)
   }else{
     const row=grid('screenLyrics',all.screenLyrics,4);
     const back=button('接回自動',()=>P.drop('screenLyrics'),'link');
     back.disabled=!P.supported('screenLyrics','front');
     row.append(back);
     const timing=elt('div','ldGrid');timing.style.setProperty('--n',2);
     timing.append(range('passIn',P.titles.passIn,0,1),range('passOut',P.titles.passOut,0,1));
     body.append(elt('div','ldCaption',P.titles.screenLyrics),row,timing,
       elt('div','ldCaption',P.titles.typeStyle),grid('typeStyle',all.typeStyle,4))
   }
   center.append(body)
 }
 function jump(i){
   if(window.StageHost?.active||session.play)return;
   const s=plan[clamp(i,0,plan.length-1)];
   audio.pause();audio.currentTime=s.start+Math.min(.16,(s.end-s.start)*.2);invalidate()
 }
 function toggle(force){
   open=force??!open;
   document.body.classList.toggle('ldOpen',open);
   $('showDesk').setAttribute('aria-expanded',String(open));press('showDesk',open);
   $('showRack').hidden=!open;
   if(open){build();refresh(audio.currentTime)}
   invalidate()
 }
 function build(){
   sceneId=track.world.scene;lastStamp=liveStamp='';less=quickTweaks.lessFx;
   const studio=sceneId==='studio';
   if(studio&&!['motion','typeStyle'].includes(tab))tab='motion';
   const center=elt('div','ldCenter'),nav=elt('div','ldNav');nav.id='ldTabs';
   for(const [id,title] of Object.entries(tabs)){
     const b=button(title,()=>{tab=id;paintCenter()});
     b.dataset.tab=id;
     b.disabled=studio&&!['motion','typeStyle'].includes(id);nav.append(b)
   }
   const inner=elt('div');inner.id='ldMain';center.append(nav,inner);
   const side=studio?zones():palette();
   if(studio){
     side.classList.add('ldSide');side.firstChild.textContent='白棚 · 燈區';
     side.querySelector('.ldGrid').style.setProperty('--n',1)
   }
   mount.replaceChildren(side,center,hitPads());
   if(studio)for(const b of mount.querySelectorAll('.ldHits button'))b.disabled=true;
   $('ldStage').value=opts.place;
   $('ldStage').title=track.stageName;
   paintCenter()
 }
 // Copy recipes, not a frozen frame. Triggering a moving head, camera or VJ
 // on a different bar re-samples it against the destination song clock.
 const pvName=look=>look?.type==='side'&&look.insetY!=null?
    (look.insetY>600?'sideWide':'sideStrong'):look?.type;
 function takeLook(){
   const cue=singerLighting.cue,look=frameLook,cam=window.ProCamera?.onAir?.();
   if(!look)return;
   const mode=cue?.ld?.effect;
   const ld=mode&&mode!=='strobeFreeze'?mode:'off';
   const laser=cue?.laser>0?(cue.deep?'laserBreak':({canopy:'flat',cathedral:'pyramid',prism:'prism'})[cue.scan.kind]):'off';
   const stored=look.shot?.cueEdit?.show;
   const cameraTake=window.ProCamera?.capture?.(look.shot,audio.currentTime);
   const motion=cameraTake?'captured':cam?.motion;
   clipboard={...stored,...P.memory(),ld,palette:cue?.showPalette,
      motion,cameraTake,wall:LiveVJ.current(audio.currentTime),typeStyle:pvName(look)};
   delete clipboard.ldTrack;
   // The audience pass and the rise belong to the formation. Pinning the
   // sampled dimmers (or implicit "off" states) disables their next beat.
   const formation=cue?.ld?.formation;
   if(!formation)clipboard.section=cue?.choreo?.finale?'finale':cue?.sec;
   if(!clipboard.screenLyrics){
     if(look.shot?.rig?.arenaSweep&&look.shot.specialMove==='chorusRelease'&&look.route)clipboard.screenLyrics='chorusPass';
     else if(look.shot?.rig?.concertLens==='lyricPass'&&look.route)clipboard.screenLyrics='lyricPass';
     else if(look.route&&P.supported('screenLyrics',look.route))clipboard.screenLyrics=look.route
   }
   // A routed phrase can temporarily replace the foreground and wall. Copy
   // the operator's source choices so recall won't pin that temporary frame.
   if(clipboard.screenLyrics){clipboard.wall=look.wc;clipboard.typeStyle=look.fc}
   const arena=cue?.arena;
   if(arena&&!formation){
     for(const key of P.arenaKeys){
       if(key!=='accent'&&key!=='wave'&&P.supported(key,arena[key]))clipboard[key]=arena[key]
     }
   }
   if(['iceLattice','emeraldBlades'].includes(ld)||clipboard.fan)delete clipboard.laser;
   else if(!formation)clipboard.laser=laser;
   $('ldPaste').disabled=false;
   $('ldPaste').title='套用 '+fmt(audio.currentTime)+' 的演出組合，單次特效需另按';
   notice('已複製目前組合，換鏡後按「套用組合」')
 }
 function refresh(t){
   const manual=P.active;
   const title='燈控與演出'+(manual?' · 接管':'');
   print('showDesk',title);
   if(!open||view!=='pro')return;
   if(sceneId!==track.world.scene||less!==quickTweaks.lessFx)build();
   const raw=P.snapshot();
   const i=atShot(t),shot=plan[i],edit=shot.cueEdit,active=P.read(shot,t);
   const cue=singerLighting.cue,cam=window.ProCamera?.onAir?.()||window.ProCamera?.current();
   const current=LiveVJ.current(t,cue,frameLook);
   const ld=by('ld',cue?.ld?.effect)||by('section',cue?.sec);
   const pv=frameLook?.fc==='stage'&&current==='text'?'stage':pvName(frameLook);
   const status=[opts.place==='tour'?track.stageName:'',by('palette',cue?.showPalette),ld,by('hall',cue?.arena?.hall),by('fan',cue?.arena?.fan),current==='off'?'':by('wall',current)?.replace('VJ · ',''),cam?.label,
     tab==='typeStyle'&&by('typeStyle',pv)].filter(Boolean);
   print('ldMeter',status.join('　/　'));
   const saved=P.authored(edit);
   print('ldShot',(i+1)+' / '+plan.length+'　'+fmt(shot.start)+' – '+fmt(shot.end)+(edit?.locked?'　已鎖定':saved?'　已編排':''));
   print('ldMode',session.play?'錄製回放':quickTweaks.lessFx?'少一點特效':manual?'即時接管':saved?'單鏡編排':'自動演出');
   $('ldMode').classList.toggle('live',manual);
   $('ldStage').value=opts.place;
   const host=!!window.StageHost?.active;
   $('ldPrev').disabled=host||!i||!!session.play;
   $('ldNext').disabled=host||i===plan.length-1||!!session.play;
   $('ldWrite').disabled=!manual||!!raw.solo||!!edit?.locked||!!session.play;
   $('ldClear').disabled=!saved||!!edit?.locked||!!session.play;
   $('ldRelease').disabled=!manual||!!session.play;
   $('ldPaste').disabled=!clipboard||!!session.play;
   $('ldStage').disabled=!!session.play;
   $('ldBody').disabled=!!session.play;
   // A captured multi-camera shot can contain hundreds of keys. They are
   // immutable between edits, so only re-sample its desk state on replacement.
   if(cueShow!==edit?.show){cueShow=edit?.show;liveStamp='';lastStamp=''}
   const stamp=[P.version,i,session.play?.index??!!session.play,quickTweaks.lessFx,sceneId,edit?.wall,edit?.light,edit?.typeStyle,cam?.motion].join('|');
   if(liveStamp!==stamp){
     liveStamp=stamp;
     const changes=$('ldChanges');changes.replaceChildren();
     for(const [k,v] of Object.entries(raw)){
       if(k.endsWith('Start')||k==='ldSpan'||k==='ldTrack'||k==='cameraTake')continue;
       const title=P.titles[k]||'燈區 '+(1+Number(k.split('_').at(-1)));
       const name=k==='solo'?String(1+Number(v.split('_').at(-1))):v==='captured'?'擷取鏡頭':by(k,v)?.replace(/^VJ · /,'')??(typeof v==='number'?Math.round(v*100)+'%':'');
       const b=button(title+' · '+name+' ×',()=>P.drop(k),'ldChip');
       b.title='交還「'+title+'」';changes.append(b)
     }
     if(!manual)changes.append(elt('small','',sceneId==='studio'?'白棚保留棚燈與專屬運鏡':'點選即時播出，寫入後從本鏡起點觸發'))
   }
   const effective={...edit?.show,wall:edit?.wall,light:edit?.light,typeStyle:edit?.typeStyle,...active};
   if(lastStamp!==stamp){
     lastStamp=stamp;
     const duration=mount.querySelector?.('[data-show-key="confetti"] small');
     if(duration)duration.textContent=stageBurstSeconds('confetti',effective).toFixed(1)+' s';
     for(const slider of mount.querySelectorAll('[data-fader]')){
       const k=slider.dataset.fader,v=effective[k]??(k==='passIn'?.26:k==='passOut'?.71:1);
       slider.value=Math.round(v*100);slider.nextSibling.textContent=slider.value+'%';
       slider.nextSibling.classList.toggle('held',raw[k]!=null)
       if(k.startsWith('zone_'))press(slider.previousSibling,raw.solo===k)
     }
     for(const pick of mount.querySelectorAll('[data-pick]'))pick.value=effective[pick.dataset.pick]||'';
     for(const b of mount.querySelectorAll('[data-show-key]')){
       const k=b.dataset.showKey;
       press(b,effective[k]===b.dataset.value);
       b.classList.toggle('manual',raw[k]===b.dataset.value)
     }
   }
   if(tab==='arena')for(const slider of mount.querySelectorAll('[data-fader]')){
     const k=slider.dataset.fader;
     if(!Object.hasOwn(ArenaLD.banks,k)||effective[k]!=null||slider.disabled)continue;
     const pct=Math.round(100*clamp(cue?.arena?.[k]??1));
     if(slider.valueAsNumber!==pct)slider.value=pct;
     if(slider.nextSibling.textContent!==pct+'%')slider.nextSibling.textContent=pct+'%'
   }
   for(const b of mount.querySelectorAll('[data-show-key]')){
     const k=b.dataset.showKey,v=b.dataset.value;
     const actual=P.arenaKeys.includes(k)?cue?.arena?.[k]:k==='ld'?cue?.ld?.effect:k==='section'?(cue?.choreo?.finale?'finale':cue?.sec):k==='crowdAct'?cue?.crowdAct:k==='palette'?cue?.showPalette:
       k==='wall'?current:k==='motion'?cam?.motion:k==='typeStyle'?pv:
       k==='screenLyrics'?frameLook?.route:k==='fire'?cue?.sfx?.fire?.pattern:
       k==='laser'?(cue?.laser>0?(active.laser|| (cue.deep?'laserBreak':'laser')):'off'):
       k==='blinder'?(cue?.blinder>0?'on':'off'):cue?.sfx?.[k]?'on':null;
     b.classList.toggle('lit',actual===v)
   }
 }
 function init(){
   const root=$('showRack');
   root.innerHTML=
   '<div class="ldTop"><select id="ldStage" aria-label="燈控舞台"></select><b id="ldMode"></b><span id="ldMeter"></span>'+
   '<button id="ldCopy" title="複製現有色票、燈光陣型、運鏡、VJ 與文字，不重發單次特效">複製組合</button><button id="ldPaste" disabled>套用組合</button>'+
   '<button id="ldRelease">交還全部</button><button id="ldExit">返回切換台</button></div>'+
   '<fieldset id="ldBody"></fieldset>'+
   '<div class="ldBottom"><button id="ldPrev" title="暫停並定位上一鏡" aria-label="上一鏡">‹</button><span id="ldShot"></span>'+
   '<button id="ldNext" title="暫停並定位下一鏡" aria-label="下一鏡">›</button><div id="ldChanges"></div>'+
   '<button id="ldClear" class="link" title="移除此面板寫入的項目，保留原有編排">移除本鏡設定</button>'+
   '<button class="primary" id="ldWrite" title="合併接管中的設定到這一鏡，並結束即時接管">寫入這一鏡</button></div>';
   mount=$('ldBody');
   document.addEventListener('stage-palettes-changed',()=>{if(open)build()});
   fill($('ldStage'),Object.entries(places));$('ldStage').onchange=e=>pref('place',e.target.value);
   on('showDesk',()=>toggle());on('ldExit',()=>toggle(false));on('ldRelease',()=>P.release());
   on('ldCopy',takeLook);on('ldPaste',()=>{if(clipboard&&!session.play)P.recall(clipboard)});
   on('ldPrev',()=>jump(atShot(audio.currentTime)-1));on('ldNext',()=>jump(atShot(audio.currentTime)+1));
   on('ldWrite',()=>P.store());on('ldClear',()=>P.store(true));
   on('showCue',()=>{
     // The hosted lighting desk follows the main transport and cannot seek to a selected score cue.
     if(window.StageHost?.active&&selectedShot!==atShot(audio.currentTime)){
       print('result','請先在聲嶼主控台定位到所選鏡頭，再開啟燈控。要調整正在播出的鏡頭，請用導播台的「燈控與演出」。');return
     }
     $('scoring').close();jump(selectedShot);toggle(true)
   });
   document.addEventListener('keydown',e=>{
     if(open&&e.key==='Escape'&&!document.querySelector('dialog[open]')&&!e.target.matches('select'))toggle(false)
   });
   if(view==='pro'&&params.get('desk')==='arena'){
     tab=track.world.scene==='studio'?'motion':'arena';toggle(true)
   }else if(view==='pro'&&params.get('desk')==='lights')toggle(true)
 }
 return {init,refresh,toggle}
})();
