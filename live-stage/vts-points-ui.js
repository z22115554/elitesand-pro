'use strict';
(()=>{
 const stage=window.StagePoints;
 const by=id=>document.getElementById(id);
 if(!stage||!by('liveEyes'))return;
 const panel=document.createElement('dialog');
 panel.id='eyePanel';panel.setAttribute('aria-labelledby','eyeTitle');
 panel.innerHTML=`
   <div class="heading"><h2 id="eyeTitle">導播雙眼定位</h2><span id="eyeModel"></span><button id="eyeCancel" class="link">取消</button><button id="eyeSave" class="primary">儲存</button></div>
   <div class="eyeLayout">
    <div>
     <div class="eyeLine"><strong>角色快照</strong><button id="eyeZoom">看全身</button><button id="eyeRefresh">重新擷取</button></div>
     <div class="eyeStill"><canvas id="eyePreview" width="800" height="680" tabindex="0" aria-describedby="eyeHint" aria-label="角色快照，拖曳標記或用方向鍵微調"></canvas><span id="eyeEmpty">${window.StageLocale?.isMac?'等待 Syphon 角色畫面':'等待 Spout2 角色畫面'}</span></div>
     <p id="eyeHint"></p>
    </div>
    <div>
     <label class="eyeLine" for="eyeMode">定位方式<select id="eyeMode"><option value="auto">自動（追蹤優先）</option><option value="manual">手動校準</option></select></label>
     <div id="eyePoints"></div>
     <div class="eyeLine"><span id="eyeStep" role="status"></span><button id="eyeEstimate" data-new-feature="stage-eye-estimate">重估雙眼</button><button id="eyeClear" class="link">清除標記</button></div>
     <div class="eyeApi">
      <div class="eyeLine"><strong>即時眼位</strong><input id="eyePort" aria-label="VTS 連接埠" type="number" min="1" max="65535" value="8001"><button id="eyeConnect">啟用追蹤</button></div>
      <p id="eyeAccess"></p>
      <p id="eyeState" role="status"></p>
      <label class="eyeLine" id="eyeFlip" hidden><input type="checkbox" id="eyeMirror">左右鏡像 VTS 座標</label>
      <button id="eyeListen" hidden>到 VTS 點選</button>
      <label id="eyeMeshRow" hidden>追蹤圖層<select aria-label="追蹤圖層" id="eyeMesh"></select></label>
     </div>
     <p id="eyeFeedback" role="alert"></p>
    </div>
   </div>`;
 document.body.append(panel);
 const el=name=>by('eye'+name);
 const preview=el('Preview'),ctx=preview.getContext('2d');
 const names={leftEye:'左眼',rightEye:'右眼',mouth:'嘴巴',head:'頭頂',shoulders:'肩線',waist:'腰線'};
 const buttons={};
 let draft,key,shot,crop,selected,full=false,listen=false,hitList={},busy=false,request=0,unsub,refreshTimer;
 let suggestion='',drag=null,waitingForRight=false;
 const both=()=>!!(draft.points.leftEye&&draft.points.rightEye);
 const error=message=>{el('Feedback').textContent=message};
 function draw(){
   ctx.clearRect(0,0,preview.width,preview.height);
   el('Estimate').disabled=!shot;
   el('Zoom').disabled=!shot;
   el('Empty').hidden=!!shot;
   if(!shot){crop=null;return}
   const s=shot.space,img=shot.canvas;
   // The full view always includes the entire source. In face view keep
   // square pixels, even for a wide VTS window or a cropped web texture.
   const scale=full?Math.min(800/s.w,680/s.h):Math.max(680/.85,Math.min(800/s.w,680/s.h));
   const w=s.w*scale,h=s.h*scale;
   const x=full?(800-w)/2:400-s.faceU*w,y=full?(680-h)/2:44-s.topV*h;
   crop={x,y,w,h};
   ctx.drawImage(img,x,y,w,h);
   const amber=getComputedStyle(panel).getPropertyValue('--a').trim()||'#edb844';
   for(const [name,p] of Object.entries(draft.points)){
     const uv=stage.toUV(p,s),px=x+w*uv.u,py=y+h*uv.v;
     ctx.beginPath();ctx.arc(px,py,13,0,Math.PI*2);
     ctx.moveTo(px-20,py);ctx.lineTo(px-8,py);ctx.moveTo(px+8,py);ctx.lineTo(px+20,py);
     ctx.moveTo(px,py-20);ctx.lineTo(px,py-8);ctx.moveTo(px,py+8);ctx.lineTo(px,py+20);
     ctx.strokeStyle='#000a';ctx.lineWidth=7;ctx.stroke();
     ctx.strokeStyle=name===selected?amber:'#fff';ctx.lineWidth=3;ctx.stroke()
   }
 }
 function switchListen(on){
   listen=on;waitingForRight=on&&selected==='leftEye'&&!draft.pins.rightEye;
   stage.listen(on?receive:null)
 }
 function select(name){
   selected=name;
   if(['waist','shoulders'].includes(name))full=true;
   error('');update();draw()
 }
 for(const [name,title] of Object.entries(names)){
   const button=buttons[name]=document.createElement('button');
   button.dataset.point=name;button.textContent=title;
   button.onclick=()=>select(name);
   el('Points').append(button)
 }
 window.addEventListener('stage-language-change',()=>{
   if(el('Panel').open&&!stage.get().modelName)el('Model').textContent=window.StageLocale.t('本機');
 });
 function update(){
   const {api,modelName,space:s}=stage.get();
   const connected=api.authorized&&!!api.modelId;
   const linked=connected&&s?.mapped;
   if(listen&&!linked)switchListen(false);
   el('Model').textContent=modelName||window.StageLocale?.t('本機')||'本機';
   el('Mode').value=draft.mode;el('Mirror').checked=draft.mirror;
   el('Zoom').textContent=full?'看臉部':'看全身';
   el('Port').disabled=!!(busy||api.connected);
   const shared=window.StageGpu&&Number(el('Port').value)===8001;
   const access=window.StageControls?.getState?.()?.stability;
   el('Connect').textContent=busy?'取消連線':api.connected?'停止追蹤':'啟用追蹤';
   el('Connect').classList.toggle('primary',!api.connected&&!busy);
   el('Access').textContent=window.StageLocale?.isMac?'只用快照校準時可略過追蹤。':shared?
     (access?.authorized||access?.hasGrant||api.authorized?'與角色穩定共用 VTS 授權。':'首次使用請在 VTS 允許「聲嶼 Live Stage 穩定」。')+
     '如果授權後角色沒有全身入鏡，請退出 VTS 全螢幕，再到「直播連線」按「重新取景」。':
     '此連接埠使用獨立授權。只用快照校準時可略過。';
   el('Refresh').disabled=!s;
   el('Flip').hidden=!connected;
   el('Listen').hidden=!connected;
   el('Listen').disabled=!linked;
   el('Listen').textContent=listen?'停止接收點選':'到 VTS 點選';
   el('Listen').setAttribute('aria-pressed',String(listen));
   const aux=draft.mode==='auto'&&api.supported&&draft.pins.leftEye&&draft.pins.rightEye;
   const state=el('State');
   state.textContent=api.status+(connected&&s&&!s.mapped?'。來源裁切資訊不完整，請使用快照。':
     connected&&api.supported?' · '+(aux?'已綁定雙眼':'可在 VTS 點選綁定追蹤點'):'');
   el('Step').textContent=suggestion==='low'?'請確認眼位':suggestion==='high'?'自動定位':
     both()?(aux?'追蹤點就緒':'已定位雙眼'):'請標出雙眼';
   el('Clear').disabled=!Object.keys(draft.points).length&&!draft.reset;
   el('Save').disabled=!both()&&!draft.reset;
   for(const [name,b] of Object.entries(buttons)){
     b.setAttribute('aria-pressed',String(selected===name));
     b.dataset.set=String(!!draft.points[name]);
     b.setAttribute('aria-label',names[name]+(draft.points[name]?'，已標記':'，未標記'))
   }
   const hits=hitList[selected]||[];
   el('MeshRow').hidden=!(api.supported&&hits.length&&draft.mode==='auto');
   el('Mesh').replaceChildren(...hits.map((hit,i)=>{
     const opt=document.createElement('option');opt.value=i;opt.textContent=hit.artMeshID;return opt
   }));
   el('Mesh').value=hits.indexOf(draft.pins[selected]);
   el('Hint').textContent=listen?'請在 VTS 模型上點「'+names[selected]+'」，左右依畫面方向。':
    !shot?(window.StageLocale?.isMac?'收到 Syphon 畫面後可直接點選，不需開啟 API。':'收到 Spout2 畫面後可直接點選，不需開啟 API。'):
    !both()?'請在快照點選畫面上的「'+names[selected]+'」，左右依畫面方向。':
    (suggestion==='low'?'眼位不明顯，請確認。':'')+'拖曳標記或用方向鍵微調，儲存後記住位置。'
 }
 function suggest(result){
   if(!result){error('找不到清楚的雙眼，請直接在快照上點選。');return}
   switchListen(false);draft.reset=false;drag=null;
   Object.assign(draft.points,result.points);
   for(const name of ['leftEye','rightEye']){
     delete draft.pins[name];delete hitList[name]
   }
   suggestion=result.confidence;full=false;select('leftEye')
 }
 function mark(p,hits=[]){
   const name=selected;
   if(name.endsWith('Eye'))suggestion='';
   draft.points[name]=p;draft.reset=false;
   hitList[name]=hits;
   if(hits.length)draft.pins[name]=hits[0];else delete draft.pins[name];
   if(name==='leftEye'&&(!draft.points.rightEye||waitingForRight)){selected='rightEye';waitingForRight=false}
   else if(name==='rightEye'&&!draft.points.leftEye)selected='leftEye';
   else if(listen)switchListen(false);
   error('');update();draw()
 }
 function receive(click){
   if(!listen||!panel.open)return;
   const s=stage.space();
   if(!s||!stage.matches(click,s))return error('VTS 視窗與來源比例不同，請使用角色快照。');
   const uv=stage.mapApi(click,s,draft.mirror);
   if(!uv)return error('點選位置在來源外，請重新點選。');
   mark(stage.fromUV(uv,s),click.hits)
 }
 function pointer(e){
   const box=preview.getBoundingClientRect();
   return {u:((e.clientX-box.left)*800/box.width-crop.x)/crop.w,
     v:((e.clientY-box.top)*680/box.height-crop.y)/crop.h}
 }
 function place(u,v){
   if(!shot||shot.space.key!==stage.space()?.key)return error('來源已變更，請重新擷取。');
   if(u<0||u>1||v<0||v>1)return error('請點選角色影像範圍。');
   if(listen)switchListen(false);
   mark(stage.fromUV({u,v},shot.space))
 }
 preview.onpointerdown=e=>{
   if(!crop||!shot||!e.isPrimary||e.button!==0)return;
   preview.focus({preventScroll:true});
   const p=pointer(e);
   let nearest=null,distance=e.pointerType==='touch'?40:24;
   for(const [name,point] of Object.entries(draft.points)){
     const uv=stage.toUV(point,shot.space);
     const d=Math.hypot((uv.u-p.u)*crop.w,(uv.v-p.v)*crop.h);
     if(d<distance){nearest=name;distance=d}
   }
   preview.setPointerCapture(e.pointerId);
   drag={id:e.pointerId,nearest,start:p,moved:false};
 };
 preview.onpointermove=e=>{
   if(!crop||drag?.id!==e.pointerId||!drag.nearest)return;
   const p=pointer(e);
   if(!drag.moved&&Math.hypot((p.u-drag.start.u)*crop.w,(p.v-drag.start.v)*crop.h)<2)return;
   drag.moved=true;selected=drag.nearest;place(p.u,p.v)
 };
 preview.onpointerup=e=>{
   if(!crop||drag?.id!==e.pointerId)return;
   const {nearest,moved}=drag;drag=null;
   const p=pointer(e);
   if(nearest&&(moved||nearest.endsWith('Eye')&&selected.endsWith('Eye')&&both()))selected=nearest;
   place(p.u,p.v)
 };
 preview.onlostpointercapture=preview.onpointercancel=()=>{drag=null};
 preview.onkeydown=e=>{
   const step={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
   if(!step||!shot||!draft.points[selected])return;
   e.preventDefault();e.stopPropagation();
   const p=stage.toUV(draft.points[selected],shot.space);
   place(p.u+step[0]/shot.space.srcW,p.v+step[1]/shot.space.srcH)
 };
 async function capture(){
   const tag=++request;
   shot=null;drag=null;draw();error('');
   if(!stage.space())return;
   try{
     const frame=await stage.capture();
     if(tag!==request||!panel.open)return;
     shot=frame;
     if(!listen&&!draft.reset&&(suggestion||!draft.points.leftEye&&!draft.points.rightEye)){
       const result=suggestion?stage.estimate(shot):stage.get().automatic||stage.estimate(shot);
       if(result?.confidence==='high')return suggest(result);
       if(suggestion){
         delete draft.points.leftEye;delete draft.points.rightEye;suggestion='';selected='leftEye'
       }
       error('眼位不明顯，請手動點選或按「重估雙眼」查看建議。')
     }
     update();draw()
   }catch(e){if(tag===request)error(e.message)}
 }
 function refresh(){
   if(!panel.open)return;
   const state=stage.get();
   if(key!==state.key){
     key=state.key;draft=state.profile;hitList={};selected='leftEye';suggestion='';
     switchListen(false);capture()
   }
   if(shot&&shot.space.key!==state.space?.key){shot=null;draw()}
   update()
 }
 function open(){
   const state=stage.get();
   draft=state.profile;key=state.key;hitList={};selected='leftEye';full=false;suggestion='';
   el('Port').value=state.api.port;
   panel.showModal();update();capture();
   unsub=stage.subscribe(refresh);
   let last=state.space?.key;
   refreshTimer=setInterval(()=>{
     const current=stage.space()?.key;
     if(current!==last){last=current;refresh();if(current&&!shot)capture()}
     const {api,profile}=stage.get();
     if(current&&api.supported&&profile.mode==='auto'&&profile.pins.leftEye&&profile.pins.rightEye){
       const live=stage.focus()?.live;
       const label=live?'演出中使用即時追蹤':'演出中使用校準位置';
       if(el('State').textContent!==label&&api.status==='已連線')el('State').textContent=label
     }
   },600)
 }
 el('Zoom').onclick=()=>{full=!full;update();draw()};
 el('Refresh').onclick=capture;
 el('Estimate').onclick=()=>{if(shot)suggest(stage.estimate(shot))};
 el('Mode').onchange=e=>{draft.mode=e.target.value;update()};
 el('Mirror').onchange=e=>{draft.mirror=e.target.checked;update()};
 el('Listen').onclick=()=>{switchListen(!listen);update()};
 el('Mesh').onchange=e=>{draft.pins[selected]=hitList[selected][Number(e.target.value)]};
 el('Port').oninput=update;
 el('Connect').onclick=async()=>{
   if(stage.get().api.connected||busy){stage.disconnect();return}
   busy=true;error('');update();
   try{await stage.connect(el('Port').value)}finally{busy=false;if(panel.open)refresh()}
 };
 el('Clear').onclick=()=>{
   switchListen(false);draft.points={};draft.pins={};hitList={};draft.reset=true;suggestion='';select('leftEye')
 };
 el('Save').onclick=()=>{
   try{
     if(draft.reset)stage.clear(key);else stage.save(draft,key);
     panel.close()
   }catch(e){error(e.message)}
 };
 el('Cancel').onclick=()=>panel.close();
 panel.onclose=()=>{
   ++request;unsub?.();clearInterval(refreshTimer);switchListen(false);
   shot=null;hitList={};draw()
 };
 by('liveEyes').onclick=open;
 if(by('calibrateEyes'))by('calibrateEyes').onclick=open
})();
