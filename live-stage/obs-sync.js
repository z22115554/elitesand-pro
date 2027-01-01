'use strict';
// BroadcastChannel live sync between Director Console (index.html) and pure OBS Browser Source output (obs.html),
// plus optional lightweight FPS/frame-time HUD (?stats=1) for OBS + VTS GPU load benchmarking.

(function () {
  const CHANNEL_NAME = 'elitesand-live-stage-v1';
  const searchParams = new URLSearchParams(location.search);
  const isObsMode = document.body?.dataset?.obs === '1' || searchParams.get('obs') === '1';
  const hasStats = searchParams.has('stats');
  if (isObsMode && document.body) document.body.dataset.obs = '1';
  let channel = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') channel = new BroadcastChannel(CHANNEL_NAME);
  } catch {}

  // Only encode while a separate OBS browser is attached. Never send audio.
  let output, watching = false, lastSent = -Infinity;
  let closing = false, retry;
  let nativePort, copying=false, outstanding=0;
  // Whether the picture being copied lets OBS through, and what the output was last told.
  let copyGlass=false,sentGlass=false,copyMotion=null,sentMotion=null,copyOpaque=false,sentOpaque=false;
  // The receiver ACKs in bitmap order. Keep the matching cover ticket on
  // this side of the port, including a null for every ordinary frame.
  const receipts=[];
  let copyTicket=null;
  let capturePort, captureCopying=false, captureOutstanding=0;
  const transfers={submitted:0,busy:0,full:0,acked:0,deferred:0};
  let maxRenderMs=0,maxGapMs=0,statsAt=0;
  const nativePgm=!!window.StageGpu&&searchParams.get('gpu')==='1';
  let pgEl=null;
  function getPgCanvas(){
    if(pgEl&&pgEl.isConnected!==false)return pgEl;
    pgEl=document.getElementById('pg');
    return pgEl;
  }
  const diagInfo={mode:undefined,status:undefined,width:undefined,height:undefined,ready:undefined};
  const diagStats={submitted:0,busy:0,full:0,acked:0,deferred:0,mode:undefined,status:undefined,width:undefined,height:undefined,ready:undefined,
    scene:undefined,fps:0,outstanding:0,maxGapMs:0,maxRenderMs:0,elapsedMs:0,spoutFps:undefined,ageMs:undefined,
    gpuSeq:undefined,packets:undefined,received:undefined,rejected:undefined,dropped:undefined};
  let lastSrcMode,lastSrcStatus,lastSrcW,lastSrcH,lastSrcReady,hasLastSource=false;
  function closeNative(){
    if(nativePort){nativePort.onmessage=null;nativePort.close();nativePort=null}
    outstanding=0;sentGlass=sentOpaque=false;sentMotion=copyTicket=null;receipts.length=0;
  }
  function closeCapture(){
    if(capturePort){capturePort.onmessage=null;capturePort.close();capturePort=null}
    captureOutstanding=0;
  }
  if(nativePgm){
    window.addEventListener('message',e=>{
      if(e.source!==window||e.origin!==location.origin)return;
      const port=e.ports?.[0];
      if(e.data==='stage-port'){
        closeNative();
        if(!port||closing){port?.close();return}
        nativePort=port;
        nativePort.onmessage=({data}={})=>{
          if(port!==nativePort)return;
          if(data===false)window.StageDiagnostics?.report('bridge-error',{reason:'ack'});
          else transfers.acked++;
          outstanding=Math.max(0,outstanding-1);
          const ticket=receipts.shift();
          if(ticket&&data===true)window.VenueChange?.acceptCover?.(ticket);
        };
        window.StageDiagnostics?.report('bridge-ready');
        // The user can start sending while the stage is idle or paused.
        if (typeof invalidate === 'function') invalidate();
      }else if(e.data==='stage-capture-port'){
        closeCapture();
        if(!port||closing){port?.close();return}
        capturePort=port;
        capturePort.onmessage=()=>{if(port===capturePort)captureOutstanding=Math.max(0,captureOutstanding-1)};
        if (typeof invalidate === 'function') invalidate();
      }
    });
  }
  // The native output runs at 60 Hz even on a 165 Hz monitor. Give the
  // desk's gate the requested presentation time, just as rAF does. Audio,
  // animation and performance measurements continue using their own clocks.
  const frameTime=()=>1000/(globalThis.StageQuality?.state.fps||60);
  let nextProgram=0,lastProgram=-Infinity,programTimer;
  function requestProgramFrame(draw) {
    if (!nativePgm || closing || document.hidden) {nextProgram=0;return false}
    const now=performance.now(), interval=frameTime();
    if (!nextProgram) nextProgram=now+interval;
    // Recover a single late frame at most. Never drain missed callbacks
    // after a pause, and leave a compositor slot between actual draws.
    if (now-nextProgram>=interval*2) nextProgram+=Math.floor((now-nextProgram)/interval)*interval;
    const due=nextProgram;
    nextProgram+=interval;
    const delay=Math.round(Math.max(due,lastProgram+interval/2)-now);
    programTimer=setTimeout(()=>{
      if(closing)return;
      lastProgram=performance.now();
      draw(due);
    },Math.max(0,delay));
    return true;
  }
  // A fence still pending at the timer edge can clear just after it. Allow
  // one asynchronous recheck of this same slot, only after a timely frame.
  // Never extend a backlog, queue another picture or advance the input twice.
  let retryAfter=-Infinity;
  function retryProgramFrame(draw,due){
    if(!nativePgm||closing||document.hidden)return false;
    const now=performance.now(),interval=frameTime();
    if(now<retryAfter||now*.001<pressureUntil)return false;
    if(now-lastStamp*1000>interval*1.4||nextProgram-now<interval*.75)return false;
    retryAfter=now+interval*3;
    programTimer=setTimeout(()=>{
      if(closing)return;
      // A delayed timer must not show an old pose in the next slot.
      if(performance.now()>=nextProgram){
        if(!requestProgramFrame(draw))requestAnimationFrame(draw);
        return
      }
      lastProgram=performance.now();
      draw(due,true)
    },2);
    return true
  }
  // Only postpone a confidence monitor. mixer.js bypasses these hooks for
  // live mixes, manual controls and any B image required on the programme.
  let observedShot = -1, cutAt = -Infinity;
  let pressureUntil=-Infinity, lastMonitor=-Infinity, lastStamp=-Infinity;
  let holdUntil = -Infinity, blockedFrame = -Infinity;
  function deferPreview(now, index, changed) {
    if (!nativePgm || closing || document.hidden) return false;
    const cut = changed && index !== observedShot && observedShot !== -1;
    observedShot = index;
    if (cut) {
      cutAt = now;
      holdUntil = now + .040;
    }
    // The old stamp remains pending in the mixer. Admit PVW after one
    // frame, or after two on a heavy cut. Never starve monitor updates.
    const defer = cut || (changed && now-cutAt < .026 && lastRenderMs > 8);
    // Skip only unmodified monitor frames if the GPU is falling behind.
    // User actions bypass this hook. Re-admit preview within 100 ms.
    if (defer || (!changed && now<pressureUntil && now-lastMonitor<.095)) {
      transfers.deferred++;
      blockedFrame=now;
      return true;
    }
    lastMonitor=now;
    return false;
  }
  function deferThumbnail(now) {
    return nativePgm && !closing && (now === blockedFrame || now < holdUntil ||
      now<pressureUntil && typeof monitors!=='undefined' && now<monitors.thumb+.16);
  }
  function openPgm() {
    if(nativePgm)return;
    if (closing || isObsMode || location.hostname !== '127.0.0.1' || location.protocol !== 'http:') return;
    stopEncoder();
    output = new WebSocket('ws://'+location.host+'/pgm');
    output.onmessage = e => {
      if(e.data==='ack')return;
      watching=e.data==='watch';
      if (watching) publish(true);
    };
    output.onclose=()=>{
      watching=false;
      if(!closing)retry=setTimeout(openPgm,1200);
    };
  }
  // Offload JPEG encoding so a busy desk doesn't wait for the browser's idle encoder.
  let encoder, pending=0, seq=0, delivered=0, legacy=false;
  function stopEncoder(){
    encoder?.terminate();encoder=null;pending=0;
  }
  function fallbackEncoder(worker){
    if(worker!==encoder)return;
    legacy=true;stopEncoder();
  }
  function encodeWorker() {
    let sheet,paint;
    self.onmessage=async ({data:{bitmap,n}})=>{
      try {
        try {
          if (!sheet || sheet.width!==bitmap.width || sheet.height!==bitmap.height) {
            sheet=new OffscreenCanvas(bitmap.width,bitmap.height);
            paint=sheet.getContext('2d',{alpha:false});
          }
          paint.drawImage(bitmap,0,0);
        } finally { bitmap.close(); }
        const blob=await sheet.convertToBlob({type:'image/jpeg',quality:.91});
        postMessage({blob,n});
      }catch{postMessage({error:true,n})}
    };
  }
  function publish(force=false) {
    const now=performance.now();
    if(closing || !watching || pending>=2 || output.readyState!==1 || output.bufferedAmount>500000 ||
        !force && now-lastSent<15)return;
    const pgm=getPgCanvas(), dest=output;
    if(!pgm?.width || !window.ready)return;
    lastSent=now;
    const n=++seq;
    function sendFrame(blob,id) {
      if(closing || dest!==output)return;
      pending=Math.max(0,pending-1);
      if (id<=delivered || !blob || !watching || dest.readyState!==1 || dest.bufferedAmount>500000)return;
      delivered=id;
      dest.send(blob);
    }
    try {
      if(legacy || typeof OffscreenCanvas==='undefined' || !window.createImageBitmap){
        pending++;
        pgm.toBlob(blob=>sendFrame(blob,n),'image/jpeg',.9);
        return;
      }
      if(!encoder){
        const url=URL.createObjectURL(new Blob(['(',encodeWorker.toString(),')()'],{type:'text/javascript'}));
        try{encoder=new Worker(url)}finally{URL.revokeObjectURL(url)}
        const worker=encoder;
        worker.onerror=()=>fallbackEncoder(worker);
        worker.onmessage=({data})=>{
          if(encoder!==worker)return;
          if(data.error)return fallbackEncoder(worker);
          sendFrame(data.blob,data.n);
        };
      }
      const worker=encoder;
      pending++;
      createImageBitmap(pgm).then(bitmap=>{
        if(worker!==encoder){bitmap.close();return}
        try{worker.postMessage({bitmap,n},[bitmap])}
        catch{bitmap.close();fallbackEncoder(worker)}
      }).catch(()=>fallbackEncoder(worker));
    }catch{fallbackEncoder(encoder)}
  }
  addEventListener('pagehide',()=>{closing=true;clearTimeout(programTimer);closeNative();closeCapture();clearTimeout(retry);output?.close();stopEncoder()});
  setInterval(()=>{if(watching && performance.now()-lastSent>900)publish(true)},500);

  let lastBroadcastAt = 0;
  let fpsCount = 0;
  let fpsStart = performance.now();
  let lastRenderMs = 0;
  let hudEl = null;

  function ensureStatsHud() {
    if (!hasStats) return null;
    if (hudEl) return hudEl;
    hudEl = document.createElement('div');
    hudEl.id = 'obsStatsHud';
    hudEl.style.cssText = [
      'position:fixed', 'top:10px', 'left:10px', 'z-index:9999',
      'padding:4px 9px', 'border-radius:3px',
      'background:rgba(15,15,14,0.82)', 'border:1px solid rgba(233,185,73,0.45)',
      'color:#edebe4', 'font:12px/1.35 Mono,Consolas,monospace',
      'pointer-events:none', 'font-variant-numeric:tabular-nums'
    ].join(';');
    hudEl.textContent = 'OBS OUTPUT · -- FPS';
    if (!isObsMode) {
      const box = getPgCanvas()?.parentElement;
      if (box) {
        hudEl.style.position = 'absolute';
        hudEl.style.zIndex = '3';
        box.appendChild(hudEl);
      } else document.body.appendChild(hudEl);
    } else document.body.appendChild(hudEl);
    return hudEl;
  }

  function deliverNative(port, frame) {
    if (port !== nativePort || closing) { frame.close(); return; }
    try {
      // Ahead of its picture on the same ordered port, so both change together.
      if(copyGlass!==sentGlass||copyMotion!==sentMotion||copyOpaque!==sentOpaque){
        const state={glass:copyGlass};
        if(copyMotion!==sentMotion||copyOpaque!==sentOpaque){
          state.venueMotion=copyMotion;state.opaque=copyOpaque
        }
        port.postMessage(state);
        sentGlass=copyGlass;sentMotion=copyMotion;sentOpaque=copyOpaque;
      }
      port.postMessage(frame, [frame]); receipts.push(copyTicket);outstanding++;transfers.submitted++;
    }
    catch (e) { frame.close(); throw e; }
  }

  function deliverCapture(port, frame) {
    if (port !== capturePort || closing) { frame.close(); return; }
    try { port.postMessage(frame, [frame]); captureOutstanding++; }
    catch { frame.close(); if (port === capturePort) closeCapture(); }
  }

  function dispatchProgramBitmap(wantNative, wantCapture) {
    const pgCanvas = getPgCanvas();
    if (!pgCanvas || !pgCanvas.width) return;
    if (wantNative) {
      copyGlass = !!window.TalkCamera?.glass;
      // Snapshot the clock together with the bitmap, never the later state
      // when an asynchronous capture happens to complete.
      copyMotion=copyGlass?null:window.VenueChange?.motion??null;
      copyOpaque=!!copyMotion&&window.VenueChange.opaque;
      copyTicket=copyGlass?null:window.VenueChange?.coverTicket??null;
    }
    if (wantNative && wantCapture) {
      copying = true;
      captureCopying = true;
      const nPort = nativePort;
      const cPort = capturePort;
      createImageBitmap(pgCanvas).then(frame => {
        if (cPort !== capturePort || closing) {
          captureCopying = false;
          try { deliverNative(nPort, frame); }
          catch { window.StageDiagnostics?.report('bridge-error', { reason: 'bitmap' }); }
          finally { copying = false; }
          return;
        }
        // Clone from the captured immutable ImageBitmap to avoid a second GPU readback of #pg.
        createImageBitmap(frame).then(copy => {
          try { deliverCapture(cPort, copy); }
          catch { copy.close(); }
          finally { captureCopying = false; }
          try { deliverNative(nPort, frame); }
          catch { window.StageDiagnostics?.report('bridge-error', { reason: 'bitmap' }); }
          finally { copying = false; }
        }).catch(() => {
          captureCopying = false;
          try { deliverNative(nPort, frame); }
          catch { window.StageDiagnostics?.report('bridge-error', { reason: 'bitmap' }); }
          finally { copying = false; }
        });
      }).catch(() => {
        copying = false;
        captureCopying = false;
        window.StageDiagnostics?.report('bridge-error', { reason: 'bitmap' });
      });
    } else if (wantNative) {
      copying = true;
      const nPort = nativePort;
      createImageBitmap(pgCanvas).then(frame => deliverNative(nPort, frame))
        .catch(() => window.StageDiagnostics?.report('bridge-error', { reason: 'bitmap' }))
        .finally(() => { copying = false; });
    } else if (wantCapture) {
      captureCopying = true;
      const cPort = capturePort;
      createImageBitmap(pgCanvas).then(frame => deliverCapture(cPort, frame))
        .catch(() => {})
        .finally(() => { captureCopying = false; });
    }
  }

  function recordPerfFrame(renderMs) {
    if (!nativePgm && !watching && !hasStats) return;
    if (nativePgm) {
      const stamp = performance.now() * .001;
      const late = Number.isFinite(lastStamp) && stamp - lastStamp > frameTime() * .00138;
      if (Number.isFinite(lastStamp)) maxGapMs = Math.max(maxGapMs, (stamp - lastStamp) * 1000);
      if (Number.isFinite(renderMs)) maxRenderMs = Math.max(maxRenderMs, renderMs);
      if (late || renderMs > 10 || outstanding > 1) pressureUntil = stamp + .44;
      lastStamp = stamp;
      // Transfer full-resolution GPU bitmaps over a private port. Never build
      // a delayed backlog if the OBS surface has stopped consuming frames.
      const wantNative = !!(nativePort && !copying && outstanding < 2);
      const wantCapture = !!(capturePort && !captureCopying && captureOutstanding < 2);
      if (wantNative || wantCapture) {
        dispatchProgramBitmap(wantNative, wantCapture);
      } else if (nativePort) {
        if (copying) transfers.busy++; else transfers.full++;
      }
    } else if (watching) publish();
    if (!hasStats && !(nativePgm && window.StageDiagnostics)) {
      lastRenderMs = renderMs;
      return;
    }
    lastRenderMs = renderMs;
    fpsCount++;
    const now = performance.now();
    if (now - fpsStart >= 1000) {
      const fps = Math.round(fpsCount * 1000 / (now - fpsStart));
      fpsCount = 0;
      fpsStart = now;
      const wantDiag = nativePgm && !!window.StageDiagnostics;
      const hud = hasStats ? ensureStatsHud() : null;
      const pf = (wantDiag || hud) ? window.PerformerSource?.getState?.() : null;
      if (wantDiag) {
        diagInfo.mode = pf?.mode;
        diagInfo.status = pf?.spoutStatus;
        diagInfo.width = pf?.srcW;
        diagInfo.height = pf?.srcH;
        diagInfo.ready = pf?.ready;
        if (!hasLastSource || diagInfo.mode !== lastSrcMode || diagInfo.status !== lastSrcStatus ||
            diagInfo.width !== lastSrcW || diagInfo.height !== lastSrcH || diagInfo.ready !== lastSrcReady) {
          hasLastSource = true;
          lastSrcMode = diagInfo.mode;
          lastSrcStatus = diagInfo.status;
          lastSrcW = diagInfo.width;
          lastSrcH = diagInfo.height;
          lastSrcReady = diagInfo.ready;
          window.StageDiagnostics.report('performer', diagInfo);
        }
        if (!statsAt || now - statsAt >= 4800 || maxGapMs >= 150) {
          diagStats.submitted = transfers.submitted;
          diagStats.busy = transfers.busy;
          diagStats.full = transfers.full;
          diagStats.acked = transfers.acked;
          diagStats.deferred = transfers.deferred;
          diagStats.mode = diagInfo.mode;
          diagStats.status = diagInfo.status;
          diagStats.width = diagInfo.width;
          diagStats.height = diagInfo.height;
          diagStats.ready = diagInfo.ready;
          diagStats.scene = typeof track !== 'undefined' ? track?.world?.scene : undefined;
          diagStats.fps = fps;
          diagStats.outstanding = outstanding;
          diagStats.maxGapMs = maxGapMs;
          diagStats.maxRenderMs = maxRenderMs;
          diagStats.elapsedMs = now - statsAt;
          diagStats.spoutFps = pf?.spoutFps;
          diagStats.ageMs = pf?.frameAgeMs;
          diagStats.gpuSeq = pf?.gpuSeq;
          diagStats.packets = pf?.packets;
          diagStats.received = pf?.received;
          diagStats.rejected = pf?.rejected;
          diagStats.dropped = pf?.gpuDropped;
          window.StageDiagnostics.report('render-stats', diagStats);
          maxGapMs = maxRenderMs = 0;
          statsAt = now;
        }
      }
      if (hud) {
        const pfTag = pf?.mode === 'spout'
          ? (pf.ready ? ` · ${pf.label} ${pf.sourceWidth || pf.srcW}×${pf.srcH} ${pf.spoutFps}fps` : ` · ${pf.label}`)
          : pf?.mode !== 'default' ? ` · ${pf.mode}` : '';
        hud.textContent = `${W}x${H} · ${fps} FPS · ${lastRenderMs.toFixed(1)}ms${pfTag}`;
      }
    }
  }

  function broadcastSnapshot(force = false) {
    if (isObsMode || !channel || typeof track === 'undefined' || !track) return;
    const now = performance.now();
    if (!force && now - lastBroadcastAt < 180) return;
    lastBroadcastAt = now;
    try {
      channel.postMessage({
        type: 'state',
        songId: track.meta?.id || '',
        time: audio?.currentTime || 0,
        playing: audio ? !audio.paused : false,
        place: opts?.place || 'tour',
        style: opts?.style || 'auto',
        lyricDetails: opts.lyricDetails || null,
        rescueBust: Boolean(typeof rescueBust !== 'undefined' && rescueBust.active),
        tweaks: typeof quickTweaks !== 'undefined' ? { ...quickTweaks } : null,
        bpmMode: typeof pulseState !== 'undefined' ? pulseState.mode : 'auto',
        busMode: bus?.mode || 'auto',
        pg: bus?.pg ?? 0,
        pv: bus?.pv ?? 2,
        level: bus?.level ?? 0,
        transition: bus?.transition || 'mix',
        ftb: Boolean(bus?.ftb),
        frozen: Boolean(bus?.frozen)
      });
    } catch {}
  }

  function applyIncomingSnapshot(msg) {
    if (!isObsMode || !msg || msg.type !== 'state' || !window.ready) return;
    if ('lyricDetails' in msg) window.LiveLyrics?.receive(msg.lyricDetails);
    if (msg.place && msg.place !== opts.place && typeof pref === 'function') {
      pref('place', msg.place);
    }
    if (msg.style && msg.style !== opts.style && typeof pref === 'function') {
      pref('style', msg.style);
    }
    if (typeof msg.rescueBust === 'boolean' && typeof toggleRescueBust === 'function' && msg.rescueBust !== rescueBust.active) {
      toggleRescueBust(msg.rescueBust);
    }
    if (msg.tweaks && typeof quickTweaks !== 'undefined') {
      let changed = false;
      for (const k of ['steady', 'moreSinger', 'lessFx']) {
        if (Boolean(msg.tweaks[k]) !== Boolean(quickTweaks[k])) {
          quickTweaks[k] = Boolean(msg.tweaks[k]);
          changed = true;
        }
      }
      if (changed && typeof prepareShow === 'function') {
        prepareShow();
        plan = schedule();
      }
    }
    if (audio && Number.isFinite(msg.time)) {
      if (Math.abs(audio.currentTime - msg.time) > 0.14) {
        audio.currentTime = msg.time;
      }
      if (msg.playing && audio.paused) audio.play().catch(() => {});
      else if (!msg.playing && !audio.paused) audio.pause();
    }
    if (msg.busMode && msg.busMode !== 'auto') {
      bus.mode = msg.busMode;
      bus.pg = msg.pg;
      bus.pv = msg.pv;
      bus.level = msg.level;
      bus.transition = msg.transition;
    } else if (bus.mode !== 'auto') {
      if (typeof release === 'function') release();
    }
    if (typeof msg.ftb === 'boolean' && msg.ftb !== bus.ftb && typeof toggleBlack === 'function') {
      toggleBlack();
    }
    if (typeof msg.frozen === 'boolean') bus.frozen = msg.frozen;
    if (typeof invalidate === 'function') invalidate();
  }

  if (channel) {
    channel.onmessage = (ev) => {
      if (ev.data?.type === 'hello' && !isObsMode) {
        broadcastSnapshot(true);
      } else if (ev.data?.type === 'state' && isObsMode) {
        applyIncomingSnapshot(ev.data);
      }
    };
  }

  // Prime the clip and additive stroke paths on the existing scratch pair.
  // The first shattered word and the first tunnel must not stall the singer.
  function warmCutMasks(g,layer) {
    if(!window.StageHost?.active||!program60)return;
    const parts=authored.some(({cut})=>J.EXIT[cut.exit]?.pieces||J.ENTER[cut.enter]?.pieces);
    const light=!quickTweaks.lessFx&&track.world.scene!=='studio'&&
      (opts.wall==='auto'?opts.fx:['tunnel','eclipseVortex'].includes(opts.wall));
    if(!parts&&!light)return;
    g.save();
    if(parts)for(const n of [3,4,5,6,7]){
      g.save();g.translate(64+n%5*120,80);g.rotate(.23);g.scale(.52,.68);
      g.globalAlpha=.85;g.beginPath();
      for(let i=0;i<n;i++)g.lineTo(60*Math.cos(tau*i/n),52*Math.sin(tau*i/n));
      g.closePath();g.clip();g.drawImage(layer,-56,-48,112,96);g.restore()
    }
    if(light){
      g.translate(200,270);g.globalCompositeOperation='lighter';g.strokeStyle='#fdcc8444';
      for(const w of [.67,2.4,9]){
        g.lineWidth=w;g.rotate(.21);
        g.beginPath();g.arc(0,0,42+w,0,tau);g.stroke();
        g.beginPath();
        for(let i=0;i<=8;i++)g.lineTo(94*Math.cos(i*tau/8),77*Math.sin(i*tau/8));
        g.stroke()
      }
      g.globalAlpha=.78;g.drawImage(layer,-56,-48,112,96)
    }
    g.restore()
  }
  // Pay for the first large CJK raster and alpha composition during native
  // desk initialisation. These canvases never enter the show or seek its clock.
  function warmNativeGraphics() {
    if (!nativePgm || !window.LiveLyrics?.font || typeof track==='undefined' || !track || track.musicOnly) return;
    const a=document.createElement('canvas'), b=document.createElement('canvas');
    try {
      a.width=2048;a.height=512;
      b.width=960;b.height=540;
      const ink=a.getContext('2d'),layer=b.getContext('2d');
      const word=track.focal?.find?.(x=>typeof x==='string'&&x.trim()) || track.meta?.title || '聲嶼';
      ink.font=LiveLyrics.font(750,438);
      ink.letterSpacing=(LiveLyrics.state.spacing||0)*4.38+'px';
      ink.textAlign='center';ink.textBaseline='middle';
      ink.fillText(Array.from(word).slice(0,4).join(''),1024,273,1950);
      ink.font=LiveLyrics.font(800,780);
      ink.lineWidth=2;
      ink.strokeText(Array.from(word).slice(0,3).join(''),1024,273,1910);
      layer.drawImage(a,0,0,b.width,b.height);
      layer.globalCompositeOperation='source-in';
      layer.fillStyle='#fff';layer.fillRect(0,0,b.width,b.height);
      ink.clearRect(0,0,a.width,a.height);
      ink.shadowBlur=16;ink.shadowColor='#ffffff';
      ink.drawImage(b,0,0,910,512);
      // Exercise the Skia paths used by cut masks, inset feeds and PV.
      // Submit the small scratch surfaces before any real bitmap is sent.
      ink.shadowBlur=0;
      const g=layer.createRadialGradient(293,214,46,293,214,283);
      g.addColorStop(0,'#ffffff');g.addColorStop(.45,'#ffffffbf');g.addColorStop(1,'transparent');
      for(const mode of ['destination-in','source-atop','screen','source-in']){
        layer.globalCompositeOperation=mode;
        layer.fillStyle=g;layer.fillRect(0,0,960,540);
        layer.drawImage(a,0,0,960,540);
      }
      layer.globalCompositeOperation='source-over';
      for(const radius of [1,3,6,11,18]){
        layer.filter='blur('+radius+'px)';
        layer.drawImage(a,0,0,640,160);
      }
      layer.filter='none';
      ink.drawImage(b,0,0,48,27);
      // The art layer fits a 1920-wide layout in 1280 pixels. Fractional
      // blur kernels and scaled shadow text take different paths in Skia.
      if(window.StageHost?.active&&program60&&authored.length){
        ink.save();ink.translate(64,240);ink.scale(2/3,2/3);
        for(const r of [.6,1.4,2.2]){
          ink.filter='blur('+r+'px)';
          ink.drawImage(b,0,0,312,161);ink.translate(108,0)
        }
        ink.restore();
        ink.save();ink.shadowColor='#031023';ink.shadowBlur=10;
        ink.globalAlpha=.28;ink.font=LiveLyrics.font(800,316);
        ink.translate(378,250);ink.scale(1.06,1.06);
        ink.fillText(Array.from(word).slice(0,3).join(''),0,0,713);
        ink.restore()
      }
      warmCutMasks(ink,b);
      createImageBitmap(a).then(image=>image.close()).catch(()=>{});
      warmLyricBuffer(ink);
    } catch(e) { console.warn('Live Stage GPU warmup',String(e)) }
  }
  // Use the mixer's still-preview path once, before the first PGM. A real
  // KEY needs the transparent WebGL pass as well as the 2D backdrop.
  function warmKeyPreview() {
    if (window.ready||audio.currentTime!==0||typeof plan==='undefined'||!plan?.length||
        typeof bus==='undefined'||bus.mode!=='auto'||bus.locked||bus.frozen||bus.run||
        typeof follow!=='function'||typeof redraw!=='function'||typeof paper!=='function'||
        typeof session==='undefined'||session.play||window.ProShow?.active) return;
    const shot=plan.find(s=>s.key && !s.cueEdit && s.end-s.length-s.start>.5);
    if (!shot) return;
    const scratch=paper(W,H);
    const hold={...bus}, look=frameLook, previous=cur, opacity=player.material.opacity;
    const cue=singerLighting.cue;
    try {
      for (const u of [.12,.4]) {
        const time=shot.start+(shot.end-shot.length-shot.start)*u;
        follow(time);
        if (bus.autoKey>0) redraw(time,nowSec(),scratch);
      }
      createImageBitmap(scratch.canvas).then(image=>image.close()).catch(()=>{});
    } finally {
      Object.assign(bus,hold);
      frameLook=look;
      cur=previous;
      player.material.opacity=opacity;
      singerLighting.cue=cue;
    }
  }
  // Before the first programme frame, exercise the actual transparent
  // text layer (including clipped and blurred glyphs). Do not seek the
  // player or render a programme frame. Skip split layers
  // because their public draw callback can send a clock to another page.
  function warmLyricBuffer(ink) {
    if (typeof authored==='undefined'||!authored.length||typeof pv==='undefined'||
        !pv?.debugState||typeof pvCanvas==='undefined'||!pvCanvas||typeof ctxt==='undefined'||
        typeof audio==='undefined'||!audio.paused||window.StageHost?.active) return;
    const saved=pv.debugState();
    if (saved?.backOn!==false || saved.split || saved.role==='back' || !Number.isFinite(saved.t)) return;
    const begin=performance.now(), seen=new Set();
    let frames=0;
    try {
      warmKeyPreview();
      // A cold first WebGL draw can take longer than the entire 2D
      // allowance. Keep its one-time cost separate from the text budget.
      const start=performance.now();
      // Slow machines may hit the time budget part way through a song.
      // Prime effects that need clipping, gradients and blur first, then
      // fill the remaining budget in score order. Keep authored intact.
      const priority=[],masked=[],rest=[];
      for (const {cut} of authored) {
        const heavy=/eraser|mask|wipe|blinds|blur|glow|shadow|glint|trace|glass|overexpose/i
          .test([cut.enter,cut.hold,cut.exit,cut.treat].join(' '));
        const wipe=typeof J!=='undefined'&&J.ENTER?.[cut.enter]?.ae==='wipe';
        (heavy?priority:wipe?masked:rest).push(cut);
      }
      // Prioritise actual masked entrances identified by the template.
      // Their exits can wait for the remaining budget.
      const both=['enter','exit'];
      const groups=[[priority,both],[masked,['enter']],[rest,both],[masked,['exit']]];
      for(const [cuts,parts] of groups) for (const cut of cuts) {
        if (!(cut.end>cut.start)) continue;
        for(const part of parts){
          if (frames>=72||performance.now()-start>900) return;
          const key=part+':'+cut[part];
          if(seen.has(key))continue;
          seen.add(key);
          const len=cut.end-cut.start;
          const at=part==='enter'?cut.start+Math.min(len*.25,(cut.inDur||.4)*.5):
            cut.end-Math.min(len*.15,(cut.outDur||.3)*.52);
          pv.onSeek(Math.round(at*1000),ctxt);
          ink.drawImage(pvCanvas,0,0,910,512);
          if (frames===0&&typeof drawInk==='function') {
            // The gradient + tinted shadow and strip masks have specialised
            // draw paths distinct from the PV's own transparent bitmap.
            ink.save();
            try {
              ink.globalAlpha=.82;
              for (const type of ['gleam','slats','print','tide']) {
                drawInk(ink,{type,art:pvCanvas,u:.4,alpha:.82,time:at,entry:.8,exit:0},740,256,900,false);
              }
            } finally {ink.restore()}
          }
          frames++;
          // Clipped glyph shadows can use a different path close to the
          // last visible stroke. Only sample an endpoint for masked text.
          if(part==='exit' && /eraser|mask|wipe|blinds/i.test(cut.exit) &&
              frames<72 && performance.now()-start<900) {
            const end=cut.end-Math.min(len*.06,(cut.outDur||.3)*.19);
            pv.onSeek(Math.round(end*1000),ctxt);
            ink.drawImage(pvCanvas,0,0,910,512);
            frames++;
          }
        }
      }
    } finally {
      pv.onSeek(Math.round(saved.t*1000),ctxt);
      console.info('GPU warmup',frames,Math.round(performance.now()-begin));
    }
  }
  function initObsOutput() {
    // The hosted desk skips warmKeyPreview (it cannot seek a live song).
    // Warm only its soft backdrop, off air and without touching either camera.
    if (nativePgm && window.StageHost?.active && typeof plan!=='undefined' && plan?.some(s=>s.key)) {
      try {
        const sample=paper(320,180);
        sample.fillStyle='#444';sample.fillRect(0,0,320,180);
        easeKeyBackdrop(sample,160,90,1,80);
        createImageBitmap(sample.canvas).then(b=>b.close()).catch(()=>{});
      } catch(e) { console.warn('Live Stage backdrop warmup',String(e)) }
    }
    warmNativeGraphics();
    ensureStatsHud();
    if (hudEl) setInterval(() => {
      const pf = window.PerformerSource?.getState();
      if (pf?.mode === 'spout' && !pf.ready) hudEl.textContent = pf.label;
    },500);
    let spParam = searchParams.get('spout');
    if(window.StageHost?.active){
      spParam=null;
      try{
        const saved=sessionStorage.getItem('trial.vtsInput');
        if(saved==='1'||saved===null&&localStorage.getItem('live-stage.receive-vts-on-open')==='1'){
          spParam='1';
          sessionStorage.setItem('trial.vtsInput','1')
        }
      }catch{}
    }
    if (spParam && spParam !== '0' && window.PerformerSource) {
      const url = spParam === '1' || spParam === 'true' ? 'ws://127.0.0.1:17420' : spParam;
      try { window.PerformerSource.connectSpout(url); }
      catch (err) { if (hudEl) hudEl.textContent = err.message; }
    }
    if (!isObsMode) { openPgm();return; }
    document.body.dataset.obs = '1';
    // OBS Browser Source rule: mute audio by default so stream never echoes audio unless ?audio=1
    const allowAudio = searchParams.get('audio') === '1';
    if (typeof audio !== 'undefined' && audio && !allowAudio) {
      audio.muted = true;
      audio.volume = 0;
    }
    if (searchParams.get('autoplay') === '1' && typeof playSong === 'function') {
      playSong();
    }
    if (channel) {
      try { channel.postMessage({ type: 'hello' }); } catch {}
    }
  }

  window.ObsSync = {
    isObsMode,
    init: initObsOutput,
    broadcast: broadcastSnapshot,
    requestProgramFrame,
    retryProgramFrame,
    deferPreview,
    deferThumbnail,
    get needsCoverAck(){return !!nativePort&&!closing},
    getPgmStats:()=>({...transfers,outstanding}),
    recordPerfFrame
  };
})();
