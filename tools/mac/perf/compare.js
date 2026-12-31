'use strict';
// All input is synthetic. No account, microphone, external player or desktop capture.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),net=require('node:net');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const {setTimeout:delay}=require('node:timers/promises');
const {chromium}=require('playwright');
const proof=path.join(process.env.RUNNER_TEMP,'stage-rate');
const monitor=require('../syphon/monitor');
const source={meta:{id:'measure01',title:'Stage test',artist:'',duration:120},
  beatmap:{duration:120,bpm:120,beats:Array.from({length:240},(_,i)=>i*.5),
    energyRate:10,energy:Array.from({length:1200},(_,i)=>i%130<60?95:215)},
  lyrics:Array.from({length:37},(_,i)=>({time:2500+i*3000,duration:2650,text:'舞台測試 '+(i+1)}))};
const results=[];
// Read back pixels only after the timing windows. The clock and cameras are
// identical in the two fresh processes, including the two sides of a wipe.
async function snapshots(page,mode) {
  const {PNG}=require('pngjs');
  await page.evaluate(async()=>{
    window.loop=()=>{};
    await new Promise(done=>setTimeout(done,180));
    if(window.TalkCamera?.dissolve)window.TalkCamera.dissolve.start=-10;
    if(window.TalkCamera?.active)throw Error('Still on chat camera');
  });
  for(const [shot,t] of [['intro',5.5],['verse',10.5],['wide',19.7],['wipe',10.5],['split',10.5]]){
    const frame=await page.evaluate(({shot,t})=>{
      const draw=()=>{
        follow(t);
        bus.autoKey=0;
        bus.level=shot==='wipe'?.61:0;
        if(bus.level)bus.transition='wipe';
        redraw(t,t);
        if(shot==='split'){
          drawSplit1x3(t,{splitRigs:[rigs[0],rigs[1],rigs[2]]},A,camera(t));
          return A.canvas;
        }
        return pg.canvas;
      };
      draw();const out=draw();
      if(renderer.getScissorTest()||image.scissorTest||gl.getError())throw Error('Invalid WebGL state');
      return out.toDataURL('image/png').split(',')[1];
    },{shot,t});
    const png=Buffer.from(frame,'base64');
    fs.writeFileSync(path.join(proof,mode+'-'+shot+'.png'),png);
    const a=PNG.sync.read(png);
    assert(a.width===1920&&a.height===1080);
    if(mode==='original')continue;
    const b=PNG.sync.read(fs.readFileSync(path.join(proof,'original-'+shot+'.png')));
    let max=0,changed=0,sum=0;
    for(let i=0;i<a.data.length;i+=4){
      let diff=0;
      for(let j=i;j<i+4;j++)diff=Math.max(diff,Math.abs(a.data[j]-b.data[j]));
      if(diff)changed++;
      sum+=diff;max=Math.max(max,diff);
    }
    console.log('Stage pixels',JSON.stringify({shot,changed,max,mean:sum/(a.width*a.height)}));
  }
}
async function bench(mode,play,api){
  const server=net.createServer();
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const port=server.address().port;
  await new Promise(ok=>server.close(ok));
  const dir=fs.mkdtempSync(path.join(process.env.RUNNER_TEMP,'stage-profile-'));
  const child=spawn(require('electron'),[path.join(__dirname,'main.cjs'),
    '--variant='+mode,'--user-data-dir='+dir,'--remote-debugging-address=127.0.0.1','--remote-debugging-port='+port],
    {stdio:['ignore','inherit','inherit','ipc'],env:{...process.env,STAGE_TEMP:dir}});
  const exited=once(child,'exit');
  let timer,browser,clock;
  const send=msg=>{if(child.connected)child.send(msg,()=>{});};
  const start=new Promise((ok,fail)=>{
    child.on('message',m=>{
      if(m.type==='ready')ok();
      if(m.type==='failed')fail(Error(m.code));
      if(m.type==='stage-log'&&/error|scene-ready|pgm-start|gone/.test(m.event))
        console.log('Stage event',m.event,JSON.stringify(m.data).slice(0,150));
    });
    child.once('exit',code=>fail(Error('Stage exited '+code)));
    timer=setTimeout(()=>fail(Error('Startup timeout')),45000);
  });
  try {
    await start;
    clearTimeout(timer);
    send({type:'preview',visible:true,locale:'zh-TW'});
    send(play?{type:'track',version:'test',source}:{type:'wait',idle:true});
    browser=await chromium.connectOverCDP('http://127.0.0.1:'+port);
    const pages=browser.contexts().flatMap(c=>c.pages());
    const page=pages.find(p=>p.url().includes('/index.html?'));
    const output=pages.find(p=>p.url().includes('/obs.html?'));
    assert(page);
    page.on('pageerror',e=>console.log('Desk error',e.message.slice(0,120)));
    await page.waitForFunction(()=>window.ready&&window.StageControls?.getState().native,null,{timeout:60000});
    const caps=await page.evaluate(()=>{
      const gl=document.querySelector('#stage').getContext('webgl2');
      const ext=gl.getExtension('WEBGL_debug_renderer_info');
      const obs=window.ObsSync,q=window.StageQuality;
      const push=obs.recordPerfFrame,busy=q.busy;
      window.counters=()=>({times:[],ms:[],busy:0,asks:0,rafs:0,shots:new Set(),mix:0,copies:0,retries:0,recovered:0,from:performance.now(),pg:obs.getPgmStats()});
      window.data=window.counters();
      let retried=false;
      const retry=obs.retryProgramFrame;
      if(retry)obs.retryProgramFrame=function(){
        if(!retry.apply(this,arguments))return false;
        retried=true;
        window.data.retries++;
        return true;
      };
      const copy=window.blit;
      window.blit=function(out,src){
        if(out===cleanFeed&&src===A.canvas)window.data.copies++;
        return copy.apply(this,arguments);
      };
      const raf=()=>{window.data.rafs++;requestAnimationFrame(raf)};requestAnimationFrame(raf);
      obs.recordPerfFrame=function(ms){
        window.data.shots.add(atShot(window.StageHost.audio.currentTime));
        if(bus.level>0)window.data.mix++;
        window.data.times.push(performance.now());window.data.ms.push(ms);
        return push.apply(this,arguments);
      };
      q.busy=function(){
        window.data.asks++;
        const blocked=busy.apply(this,arguments);
        if(blocked)window.data.busy++;
        else if(retried)window.data.recovered++;
        retried=false;
        return blocked;
      };
      return {quality:q.state,sample:q.sample(),renderer:ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),
        retained:gl.getContextAttributes().preserveDrawingBuffer,msaa:image.samples,
        size:[gl.drawingBufferWidth,gl.drawingBufferHeight],dpr:devicePixelRatio};
    });
    console.log('Stage device',JSON.stringify(caps));
    assert.equal(caps.retained,mode==='original');
    assert(caps.size[0]===1920&&caps.size[1]===1080&&caps.sample.mirror&&caps.sample.crystals);
    assert(caps.quality.mode==='full'&&caps.quality.fps===60&&!caps.quality.adapt&&caps.sample.scale===1);
    let time;
    function reset(offset){
      if(!play)return;
      clearInterval(clock);
      time=performance.now();
      const tick=()=>send({type:'clock',version:'test',time:offset+(performance.now()-time)/1000,
        playing:true,rate:1,sentAt:Date.now()});
      tick();clock=setInterval(tick,80);
    }
    async function trial(label,publish,offset=4){
      reset(offset);
      // Prime shaders and glyphs off the clock before the first measured pass.
      if(label==='desk'){
        await delay(8500);
        reset(offset);
      }
      await delay(2800);
      const count=async()=>output?.evaluate(()=>window.countDraw||0);
      const n=await count();
      await page.evaluate(()=>{window.data=window.counters();});
      const input=async()=>page.evaluate(()=>{
        const {srcW,srcH,ready,received,rejected}=window.PerformerSource.getState();
        return {srcW,srcH,ready,received,rejected};
      });
      const before=label==='duplex'?await input():null;
      const rx=publish?await monitor.program(api):await delay(6100);
      const stats=await page.evaluate(()=>{
        const {times,ms,from,busy,asks,rafs,pg}=window.data;
        const seconds=(performance.now()-from)/1000;
        const r=n=>+(n/seconds).toFixed(2);
        const p=(values,f)=>+(values.sort((a,b)=>a-b)[Math.floor(f*values.length)]||0).toFixed(2);
        const gaps=times.slice(1).map((t,i)=>t-times[i]);
        const end=window.ObsSync.getPgmStats();
        const pgm={};for(const k of ['acked','submitted','busy','full'])pgm[k]=end[k]-pg[k];
        return {retries:window.data.retries,recovered:window.data.recovered,shots:window.data.shots.size,mix:window.data.mix,copies:window.data.copies,renderFps:r(times.length),raf:r(rafs),calls:r(asks-window.data.retries),gpuWait:r(busy-window.data.retries),
          cpu50:p(ms,.5),cpu95:p(ms,.95),gap95:p(gaps,.95),pgm,seconds:+seconds.toFixed(3),
          scene:typeof track!=='undefined'?track.world.scene:'',playing:!window.StageHost.audio.paused};
      });
      const shown=await count();
      let avatar;
      if(before){
        avatar=await input();
        avatar.received-=before.received;avatar.rejected-=before.rejected;
        assert(avatar.ready&&avatar.received>0&&avatar.srcW===1920&&avatar.srcH===1080);
      }
      const result={mode,play,label,caps,avatar,...stats,outputFps:+((shown-n)/stats.seconds).toFixed(2),rx};
      console.log('Stage result',JSON.stringify(result));
      results.push(result);fs.writeFileSync(path.join(proof,'results.json'),JSON.stringify(results,null,2));
      assert(stats.renderFps>0 && stats.playing===play);
    }
    await trial('desk',false);
    assert(!(await page.evaluate(async()=> (await StageControls.startOutput()).error)));
    await page.waitForFunction(()=>StageControls.getState().obs.output);
    await trial('live',true);
    if(play){
      await trial('later cuts',true,18);
      await trial('reprise',true);
      if(mode==='candidate'){
        await page.evaluate(()=>{
          window.retrySaved=window.ObsSync.retryProgramFrame;
          window.ObsSync.retryProgramFrame=()=>false;
        });
        await trial('no retry',true);
        await page.evaluate(()=>{window.ObsSync.retryProgramFrame=window.retrySaved;});
        await trial('retry restored',true);
      }
      // A separate 1080p Syphon test-card source, with transparency.
      // Exercise the production input while another client samples the output.
      api.start(0,'VTube Studio CI');
      const pulse=setInterval(()=>api.testFrame(0),17);
      try{
        await page.evaluate(()=>{window.PerformerSource.connectSpout();});
        await page.waitForFunction(()=>window.PerformerSource.getState().ready&&
          window.PerformerSource.getState().gpuSeq>0,null,{timeout:16000});
        await trial('duplex',true);
      }finally{
        clearInterval(pulse);api.stop(0);
        await page.evaluate(()=>window.PerformerSource.disconnect());
      }
    }
    send({type:'preview',visible:false,locale:'zh-TW'});
    if(play)await trial('panel hidden',true);
    await page.evaluate(()=>{if(document.querySelector('#livePanel')?.open)document.querySelector('#liveDone').click();});
    await trial('stage only',true);
    if(play){
      await snapshots(page,mode);
    }
    else if(mode==='candidate'){
      // Transport control only. Send an already rendered frame with a moving
      // patch through the same bitmap port, compositor and Metal sender.
      await page.evaluate(()=>{
        const held=paper(W,H);
        held.drawImage(pg.canvas,0,0);
        let x=0;
        window.redraw=()=>{
          pg.drawImage(held.canvas,0,0);
          pg.fillStyle='#fff';pg.fillRect(x++%W,0,12,12);
        };
      });
      await trial('transport control',true);
    }
  }finally{
    clearTimeout(timer);clearInterval(clock);
    await browser?.close().catch(()=>{});
    send({type:'close'});const kill=setTimeout(()=>child.kill('SIGKILL'),9000);
    await exited;clearTimeout(kill);
  }
}
async function main(){
  assert(process.env.GITHUB_ACTIONS==='true'&&process.platform==='darwin'&&process.arch==='arm64');
  fs.mkdirSync(proof,{recursive:true});
  const api=require(path.join(process.env.RUNNER_TEMP,'syphon-client','probe.node'));
  assert(api.supported());
  for(const mode of ['original','candidate']){
    for(const play of [false,true])await bench(mode,play,api);
  }
}
main().catch(e=>{console.error(e);process.exitCode=1;});
