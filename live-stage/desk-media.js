'use strict';
// Browser-only input deck. Sources live for this session; opening a style pack
// must never request camera permission, fetch a URL, or persist a local file.
(() => {
 const slots=new Map([0,1,3,4,5].map(i=>[i,{index:i}]));
 const el=(tag,cls,text)=>{
   const n=document.createElement(tag);
   if(cls)n.className=cls;
   if(text!==undefined)n.textContent=text;
   return n
 };
 const btn=(text,title,fn)=>{
   const b=el('button','',text);b.type='button';b.title=title;b.onclick=fn;return b
 };
 const pg=()=>document.getElementById('pg');
 const clamp=(n,a,b,fallback=0)=>Number.isFinite(n)?Math.min(b,Math.max(a,n)):fallback;
 const get=i=>slots.get(i)?.current?.node??null;
 const wake=()=>{if(window.ready)invalidate()};
 const busy=(includeCover=true)=>[...slots.values()].some(s=>(s.index!==4||includeCover)&&s.current?.node instanceof HTMLVideoElement&&!s.current.node.paused);
 const hasPage=()=>slots.get(3).current?.kind==='page';
 function meta(i){
   const s=slots.get(i);if(!s)return null;
   const r=s.current;
   return {ready:!!r,loading:!!s.next,kind:r?.kind||'',name:r?.name||'',error:s.error||''}
 }
 function notify(s){
   sync(s);wake();
   window.dispatchEvent(new CustomEvent('deskmediachange',{detail:{index:s.index,ready:!!s.current}}))
 }
 function release(r){
   if(!r||r.closed)return;
   r.closed=true;
   if(r.node instanceof HTMLVideoElement){
     r.node.onerror=null;r.node.pause();
     if(r.stream)for(const track of r.stream.getTracks()){track.onended=null;track.stop()}
     r.node.srcObject=null;r.node.removeAttribute('src');r.node.load()
   }else if(r.node)r.node.removeAttribute('src');
   if(r.url)URL.revokeObjectURL(r.url);
   r.removePage?.()
 }
 function begin(s,kind){
   release(s.next);
   const next={kind};
   s.next=next;s.error='';sync(s);return next
 }
 function clear(i,fromInput=false){
   const s=slots.get(i);if(!s)return;
   // Cancelling the first pending KEY file releases no on-air media source.
   const cancelFile=fromInput&&i!==4&&!s.current&&(s.next?.kind==='image'||s.next?.kind==='clip');
   release(s.next);release(s.current);
   s.next=s.current=null;s.error='';
   if(s.index===3&&s.ui)s.ui.url.value='';
   if(cancelFile)sync(s);else notify(s)
 }
 function dispose(){for(const [i,s] of slots)if(s.current||s.next)clear(i)}
 function failed(s,r,msg){
   if(s.next!==r&&s.current!==r){release(r);return}
   const live=s.current===r;
   if(live)s.current=null;else s.next=null;
   release(r);s.error=msg;
   if(live)notify(s);else sync(s)
 }
 function ready(s,r){
   if(s.next!==r||r.closed){release(r);return}
   const old=s.current;s.current=r;s.next=null;s.error='';
   release(old);
   if(r.node instanceof HTMLVideoElement)r.node.onerror=()=>failed(s,r,'影片訊號已中斷');
   notify(s)
 }
 function makeVideo(){
   const v=el('video');
   v.muted=v.defaultMuted=true;v.volume=0;v.playsInline=true;
   v.disablePictureInPicture=true;v.disableRemotePlayback=true;
   v.addEventListener('seeked',wake);
   return v
 }
 // An explicit camera/still pick supersedes only this KEY's unfinished local file.
 function preferLayerSource(i,value,cameras,stillReady){
   const s=slots.get(i),r=s?.next;
   if((i!==1&&i!==3)||(r?.kind!=='clip'&&r?.kind!=='image'))return;
   if(!(value==='still'&&stillReady)&&!cameras.some(n=>String(n)===value))return;
   s.next=null;release(r);sync(s)
 }
 async function fileSource(s,file){
   if(!file)return;
   const image=/^image\/(png|jpeg|webp)$/i.test(file.type)||/\.(png|jpeg|jpg|webp)$/i.test(file.name);
   const video=/^video\/(mp4|webm)$/i.test(file.type)||/\.(webm|mp4|m4v)$/i.test(file.name);
   if(!image&&!video){s.error='支援 PNG、JPEG、WebP、MP4 或 WebM';sync(s);return}
   const r=begin(s,image?'image':'clip');
   try{
     r.name=file.name;r.url=URL.createObjectURL(file);
     if(image){
       const img=r.node=new Image();img.src=r.url;await img.decode()
     }else{
       const v=r.node=makeVideo();v.loop=true;v.src=r.url;await v.play()
     }
     ready(s,r)
   }catch{failed(s,r,image?'無法解碼這張圖片':'無法播放，請檢查影片編碼')}
 }
 async function playClip(i,rewind=false){
   const s=slots.get(i),r=s?.current;
   if(r?.kind!=='clip')return;
   const v=r.node,attempt={};
   // Pause, restart and replacement may invalidate a pending play() on this clip.
   r.playAttempt=attempt;
   const current=()=>s.current===r&&r.playAttempt===attempt;
   try{
     if(!rewind&&!v.paused){v.pause();sync(s);wake();return}
     if(rewind)v.currentTime=0;
     const playing=v.play();
     // paused changes before playback's promise settles; the same button can cancel.
     sync(s);wake();
     await playing;
     if(!current())return;
     // Don't clear a more specific error from a failed replacement source.
     if(s.error==='無法播放'||s.error==='無法重播這段影片')s.error=''
   }catch{
     if(!current())return;
     s.error=rewind?'無法重播這段影片':'無法播放'
   }
   sync(s);wake()
 }
 function restart(i){return playClip(i,true)}
 async function devices(s){
   const {list}=s.ui;
   const request=(s.deviceListRequest||0)+1;
   s.deviceListRequest=request;
   try{
     const choices=(await navigator.mediaDevices.enumerateDevices()).filter(item=>item.kind==='videoinput'&&item.deviceId);
     if(request!==s.deviceListRequest)return;
     // Enumeration can finish after the operator has selected another input.
     // Keep the picker's intent (including Default), not the on-air track's device.
     const selected=list.value;
     list.replaceChildren(new Option('預設攝影機',''));
     for(const [i,d] of choices.entries())list.add(new Option(d.label||('攝影機 '+(i+1)),d.deviceId));
     if(choices.some(d=>d.deviceId===selected))list.value=selected
   }catch{
     // An explicit request via the default device can still work when enumeration is denied.
     if(request===s.deviceListRequest&&!list.length)list.add(new Option('預設攝影機',''))
   }
 }
 async function camera(s){
   if(!navigator.mediaDevices?.getUserMedia){s.error='這個瀏覽器無法使用攝影機';sync(s);return}
   const r=begin(s,'camera');
   try{
     const id=s.ui.list.value;
     const stream=await navigator.mediaDevices.getUserMedia({
       audio:false,video:{...(id?{deviceId:{exact:id}}:{}),width:{ideal:1920},height:{ideal:1080}}
     });
     if(s.next!==r||r.closed){stream.getTracks().forEach(t=>t.stop());return}
     const v=r.node=makeVideo();r.stream=stream;v.srcObject=stream;
     const track=stream.getVideoTracks()[0];r.name=track.label||'攝影機';
     track.onended=()=>failed(s,r,'攝影機已中斷');
     await v.play();
     if(s.next!==r)return;
     ready(s,r);devices(s)
   }catch(e){
     const denied=e.name==='NotAllowedError',absent=e.name==='NotFoundError';
     const desktop=window.StageHost?.active===true&&typeof window.StageGpu?.onPlayback==='function';
     failed(s,r,denied?(desktop?'桌面導播台不開放攝影機權限。可改載入本機圖片或短片。':'未取得攝影機授權'):absent?'找不到攝影機':'攝影機無法連接，請檢查裝置')
   }
 }

 // A cross-origin page cannot be composited into a clean canvas in this demo.
 // Match the actual 16:9 painted area inside #pg, including object-fit letterboxes.
 function fitPage(r){
   const canvas=pg(),host=canvas.parentElement;
   const box=canvas.getBoundingClientRect(),area=host.getBoundingClientRect();
   const ratio=canvas.width/canvas.height;
   const width=Math.min(box.width,box.height*ratio),height=width/ratio;
   Object.assign(r.viewport.style,{
     width:width+'px',height:height+'px',
     left:(box.left-area.left-host.clientLeft+(box.width-width)/2)+'px',
     top:(box.top-area.top-host.clientTop+(box.height-height)/2)+'px'
   });
   if(r.front.width!==canvas.width||r.front.height!==canvas.height){
     r.front.width=canvas.width;r.front.height=canvas.height;wake()
   }
 }
 function pageSource(s){
   let url;
   try{
     const text=s.ui.url.value.trim();
     url=new URL(text);
     if(!/^https?:\/\//i.test(text)||url.username||url.password)throw Error()
   }catch{s.error='請輸入完整的 HTTP 或 HTTPS 網址';sync(s);return}
   // Check the private desk's capability before begin() discards a pending source or ready() releases the live one.
   if(window.StageGpu?.externalKeyPages===false&&url.origin!==location.origin){
     s.error='桌面導播台無法載入外部網頁。請在 OBS 加入「瀏覽器」來源；KEY 4 會保留原素材。';sync(s);return
   }
   const r=begin(s,'page');
   try{
     r.name=url.host;
     const viewport=r.viewport=el('div','dm-page');
     const layer=r.layer=el('div','dm-web-body');
     const frame=r.frame=el('iframe','dm-frame');
     const front=r.front=el('canvas','dm-type');
     viewport.inert=true;viewport.setAttribute('aria-hidden','true');
     frame.title='KEY 4 外部疊層';frame.tabIndex=-1;frame.inert=true;
     frame.setAttribute('allowtransparency','true');
     frame.referrerPolicy='no-referrer';
     frame.setAttribute('sandbox','allow-scripts');
     frame.setAttribute('allow',"camera 'none'; microphone 'none'; autoplay 'none'; display-capture 'none'; fullscreen 'none'; geolocation 'none'");
     frame.src=url.href;
     layer.append(frame);viewport.append(layer,front);viewport.hidden=true;
     pg().parentElement.append(viewport);
     const fit=()=>fitPage(r);
     const observer=new ResizeObserver(fit);
     r.removePage=()=>{
       observer.disconnect();document.removeEventListener('fullscreenchange',fit);
       viewport.remove()
     };
     observer.observe(pg());observer.observe(pg().parentElement);
     document.addEventListener('fullscreenchange',fit);
     fit();ready(s,r)
   }catch{failed(s,r,'無法建立網頁疊層')}
 }
 function syncPage(alpha,l={}){
   if(!hasPage())return;
   const s=slots.get(3),r=s.current,hidden=!(alpha>.001);
   if(r.viewport.hidden!==hidden){
     r.viewport.hidden=hidden;
     if(s.ui?.captureHint)s.ui.captureHint.hidden=hidden;
   }
   if(r.viewport.hidden)return;
   const x=clamp(l.x,-120,120),y=clamp(l.y,-120,120),scale=clamp(l.scale,1,500,100);
   const crop=clamp(l.crop,0,40),feather=clamp(l.feather,0,40);
   const key=[x,y,scale,l.mask,l.blend,crop,feather].join('|');
   const style=r.layer.style;
   style.opacity=String(clamp(alpha,0,1));
   if(r.appearance===key)return;
   r.appearance=key;
   const clip={circle:'ellipse(25.594% 45.5% at center)',left:'inset(0 50% 0 0)',right:'inset(0 0 0 50%)',scope:'inset(17% 0)'};
   const edge=Math.min(50,crop+feather);
   const ramp='transparent '+crop+'%,#000 '+edge+'%,#000 '+(100-edge)+'%,transparent '+(100-crop)+'%';
   Object.assign(style,{
     left:(50+x)+'%',top:(50+y)+'%',width:scale+'%',height:scale+'%',
     mixBlendMode:l.blend==='screen'?'screen':l.blend==='add'?'plus-lighter':'normal',
     clipPath:clip[l.mask]||'none',
     maskImage:crop||feather?'linear-gradient(to right,'+ramp+'),linear-gradient(to bottom,'+ramp+')':'none',
     maskComposite:'intersect'
   })
 }
 function top(){
   if(!hasPage())return null;
   const r=slots.get(3).current;
   if(r.viewport.hidden)return null;
   // The mixer fades the underlying canvas to black after laying down KEY 3.
   // When a web layer is active, mirror that fade on the foreground canvas.
   r.front.style.opacity=String(typeof bus==='undefined'?1:1-clamp(bus.fade,0,1));
   const c=r.front.getContext('2d');
   c.setTransform(1,0,0,1,0,0);c.globalAlpha=1;c.globalCompositeOperation='source-over';
   c.clearRect(0,0,c.canvas.width,c.canvas.height);
   return c
 }
 function fullscreen(){
   // Fullscreen the picture, because fullscreen on canvas alone hides its siblings.
   return pg().parentElement.requestFullscreen().catch(()=>{
     if(typeof notice==='function')notice('這個瀏覽器不支援全螢幕')
   })
 }
 function sync(s){
   const u=s.ui;if(!u)return;
   const r=s.current;
   u.video.hidden=r?.kind!=='clip';
   if(!u.video.hidden)u.play.textContent=r.node.paused?'播放':'暫停';
   u.stop.disabled=!r&&!s.next;
   u.note.hidden=!r&&!s.next&&!s.error;
   u.note.textContent=s.error||(s.next?'正在載入…':r?.name||'');
   u.note.title=u.note.textContent;
   u.note.classList.toggle('dm-error',!!s.error);
   u.root.dataset.source=r?.kind||'';
   if(u.captureHint)u.captureHint.hidden=r?.kind!=='page'||r.viewport.hidden;
   u.connect.disabled=s.next?.kind==='camera'
 }
 function mount(container,i){
   const s=slots.get(i);
   if(!s||!container)return;
   if(s.ui){if(s.ui.root.parentElement!==container)container.append(s.ui.root);return s.ui.root}
   const root=el('div','dm-input');root.dataset.input=i;
   const bar=el('div','dm-buttons');
   const file=el('input');
   file.type='file';file.accept='image/png,image/jpeg,image/webp,video/mp4,video/webm,.m4v';file.hidden=true;
   file.onchange=()=>{fileSource(s,file.files[0]);file.value=''};
   const pick=btn(i===4?'休息圖／短片':'圖片／短片',i===5?'載入 PNG、JPEG、WebP、MP4 或 WebM 至舞台大螢幕':'載入 PNG、JPEG、WebP、MP4 或 WebM',()=>file.click());
   const cameraRow=el('div','dm-row'),address=el('div','dm-row');
   const stop=btn('移除','停止並釋放這個來源',()=>clear(i,true));
   const list=el('select');list.setAttribute('aria-label','選擇攝影機');list.add(new Option('預設攝影機',''));
   const connect=btn('連接','使用所選攝影機，不接收麥克風',()=>camera(s));
   const cam=btn('攝影機','選擇硬體或虛擬攝影機',()=>{
     cameraRow.hidden=!cameraRow.hidden;address.hidden=true;
     if(!cameraRow.hidden)devices(s)
   });
   cameraRow.hidden=address.hidden=true;
   cameraRow.append(list,connect);
   bar.append(pick,file);
   if(i!==4)bar.append(cam);
   const url=el('input');url.type='url';url.autocomplete='off';url.placeholder='https://';url.spellcheck=false;
   url.setAttribute('aria-label','外部疊層網址');
   if(i===3){
     bar.append(btn('網頁','單一隔離網頁，僅適用允許嵌入的網站',()=>{
       address.hidden=!address.hidden;cameraRow.hidden=true;
       if(!address.hidden)url.focus()
     }));
     const submit=btn('載入','載入隔離網頁',()=>pageSource(s));
     url.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();e.stopPropagation();submit.click()}};
     const hint=el('small','dm-hint',window.StageGpu?.externalKeyPages===false?
       '要顯示外部網頁，請在 OBS 加入「瀏覽器」來源。':'僅限可嵌入的網頁，不含於畫布擷取。');
     address.append(url,submit,hint)
   }
   bar.append(stop);
   const note=el('span','dm-note');note.setAttribute('role','status');
   const video=el('div','dm-video');
   const play=btn('暫停','播放或暫停，影片一律靜音',()=>playClip(i));
   video.append(play,btn('重播','從頭重播',()=>restart(i)),el('small','','靜音循環'));
   root.append(bar);
   if(i!==4)root.append(cameraRow);
   if(i===3)root.append(address);
   root.append(video,note);
   const captureHint=i===3?el('small','dm-hint',"KEY 4 網頁上播時，舞台畫布輸出不含網頁和前景歌詞。若要讓 OBS 舞台來源顯示前景歌詞，請關閉 KEY 4 或改用圖片／短片。"):null;
   if(captureHint){captureHint.hidden=true;root.append(captureHint)}
   s.ui={root,note,video,play,stop,list,connect,url,captureHint};container.append(root);
   sync(s);return root
 }
 window.addEventListener('pagehide',dispose);
 window.addEventListener('beforeunload',dispose);
 window.DeskMedia={mount,get,meta,busy,clear,preferLayerSource,restart,dispose,hasPage,syncPage,top,fullscreen}
})();
