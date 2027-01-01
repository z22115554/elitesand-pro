'use strict';
(() => {
  const q = new URLSearchParams(location.search);
  // Retain the independent renderer, file: and explicit audio/autoplay options.
  if (location.protocol !== 'http:' || location.hostname!=='127.0.0.1' ||
      ['audio','autoplay','spout','render'].some(key=>q.has(key) && q.get(key)!=='0')) {
    q.set('obs','1');
    if(!q.has('demo'))q.set('demo','1');
    if(!q.has('id'))q.set('id','Yjo_NQUyBa8');
    location.replace('index.html?'+q.toString());return;
  }
  const canvas=document.querySelector('canvas'),ctx=canvas.getContext(q.get('native')==='1'?'bitmaprenderer':'2d');
  if(q.get('native')==='1'){
    canvas.width=1920;canvas.height=1080;
    // The stage is always solid. Only a wipe over the streamer's own OBS scene
    // lets it show through, and never one frame before or after.
    let glass=false,discard;
    const back=clear=>{glass=clear;document.documentElement.style.background=clear?'transparent':'#000'};
    back(false);
    window.addEventListener('message',e=>{
      if(e.source!==window||e.origin!==location.origin||e.data!=='stage-port'||!e.ports[0])return;
      window.stagePaint?.close();
      discard?.();
      const port=window.stagePaint=e.ports[0];
      // Keep the previous canvas AND backdrop until this desk supplies
      // its first complete picture. A new desk defaults to a solid stage.
      let nextGlass=false;
      window.StageDiagnostics?.report('bridge-ready');
      // Chromium coalesces multiple canvas changes within one paint. Keep
      // transferred bitmaps until separate compositor frames can present them.
      const frames=[];
      discard=()=>{
        for(const item of frames)item?.close?.();
        frames.length=0;
      };
      const present=()=>{
        if(port!==window.stagePaint)return;
        while(typeof frames[0]?.glass==='boolean')nextGlass=frames.shift().glass;
        if(!frames.length)return;
        const frame=frames.shift();
        let presented=false;
        try{
          if(!(frame instanceof ImageBitmap)||frame.width!==1920||frame.height!==1080){
            window.StageDiagnostics?.report('pgm-error',{reason:'size'});return;
          }
          ctx.transferFromImageBitmap(frame);
          if(nextGlass!==glass)back(nextGlass);
          presented=true;
          window.countDraw=(window.countDraw||0)+1;
        }catch{
          window.StageDiagnostics?.report('pgm-error',{reason:'bitmap'});
        }finally{
          frame?.close?.();
          if(port===window.stagePaint)port.postMessage(presented);
          if(frames.length)requestAnimationFrame(present);
        }
      };
      port.onmessage=({data:frame})=>{
        if(port!==window.stagePaint){frame?.close?.();return}
        if(frames.push(frame)===1)requestAnimationFrame(present);
      };
      port.onmessageerror=()=>{
        if(port!==window.stagePaint)return;
        port.postMessage(false);window.StageDiagnostics?.report('bridge-error',{reason:'port'})
      };
    });
    return;
  }
  let socket,timer,done=false,last=0,count=0,epoch=performance.now(),generation=0,serial=0,painted=0;
  const stats=document.getElementById('stats');
  stats.hidden=q.get('stats')!=='1';
  // Keep the dictionaries off the native and stats-free output paths.
  if(!stats.hidden && q.has('lang') && q.get('lang')!=='zh-TW'){
    import('../../stage-locale.js').then(()=>import('../../lang-live.js'))
      .then(()=>window.StageLocale.apply()).catch(error=>console.warn('PGM locale',error));
  }
  const clear=()=>{
    generation++;
    ctx.clearRect(0,0,canvas.width,canvas.height);
    if(!stats.hidden)stats.textContent=window.StageLocale?.t('等待導播台 PGM')||'等待導播台 PGM';
    last=0;
  };
  function connect() {
    socket=new WebSocket('ws://'+location.host+'/monitor');
    const peer=socket;
    peer.binaryType='blob';
    peer.onmessage=async ({data})=>{
      if(typeof data==='string'){if(data==='clear')clear();return}
      const when=generation, id=++serial;
      try {
        const bitmap=await createImageBitmap(data);
        if(when!==generation || id<=painted){bitmap.close();return}
        painted=id;
        if(canvas.width!==bitmap.width || canvas.height!==bitmap.height){
          canvas.width=bitmap.width;canvas.height=bitmap.height;
        }
        ctx.drawImage(bitmap,0,0);bitmap.close();
        last=performance.now(); count++;
        if(last-epoch>=1000){
          stats.textContent='PGM · '+canvas.width+'×'+canvas.height+' · '+Math.round(1000*count/(last-epoch))+' FPS';
          count=0;epoch=last;
        }
      } finally { if(peer.readyState===1)peer.send('ack'); }
    };
    peer.onclose=()=>{clear();if(!done)timer=setTimeout(connect,1000)};
  }
  setInterval(()=>{if(last && performance.now()-last>3000)clear()},500);
  addEventListener('pagehide',()=>{done=true;clearTimeout(timer);socket.close()});
  clear();connect();
})();
