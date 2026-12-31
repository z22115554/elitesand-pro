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
async function bench(mode,play,api){
  const server=net.createServer();
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const port=server.address().port;
  await new Promise(ok=>server.close(ok));
  const dir=fs.mkdtempSync(path.join(process.env.RUNNER_TEMP,'stage-profile-'));
  const child=spawn(require('electron'),[path.join(__dirname,'main.cjs'),
    '--user-data-dir='+dir,'--remote-debugging-address=127.0.0.1','--remote-debugging-port='+port],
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
      window.counters=()=>({times:[],ms:[],busy:0,asks:0,rafs:0,from:performance.now(),pg:obs.getPgmStats()});
      window.data=window.counters();
      const raf=()=>{window.data.rafs++;requestAnimationFrame(raf)};requestAnimationFrame(raf);
      obs.recordPerfFrame=function(ms){
        window.data.times.push(performance.now());window.data.ms.push(ms);
        return push.apply(this,arguments);
      };
      q.busy=function(){
        window.data.asks++;
        const blocked=busy.apply(this,arguments);
        if(blocked)window.data.busy++;
        return blocked;
      };
      return {quality:q.state,sample:q.sample(),renderer:ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),
        size:[gl.drawingBufferWidth,gl.drawingBufferHeight],dpr:devicePixelRatio};
    });
    console.log('Stage device',JSON.stringify(caps));
    assert(caps.quality.mode==='full'&&caps.quality.fps===60&&!caps.quality.adapt&&caps.sample.scale===1);
    let time;
    function reset(){
      if(!play)return;
      clearInterval(clock);
      time=performance.now();
      const tick=()=>send({type:'clock',version:'test',time:4+(performance.now()-time)/1000,
        playing:true,rate:1,sentAt:Date.now()});
      tick();clock=setInterval(tick,80);
    }
    async function trial(label,publish){
      reset();
      await delay(2800);
      const count=async()=>output?.evaluate(()=>window.countDraw||0);
      const n=await count();
      await page.evaluate(()=>{window.data=window.counters();});
      const rx=publish?await monitor.program(api):await delay(6100);
      const stats=await page.evaluate(()=>{
        const {times,ms,from,busy,asks,rafs,pg}=window.data;
        const seconds=(performance.now()-from)/1000;
        const r=n=>+(n/seconds).toFixed(2);
        const p=(values,f)=>+(values.sort((a,b)=>a-b)[Math.floor(f*values.length)]||0).toFixed(2);
        const gaps=times.slice(1).map((t,i)=>t-times[i]);
        const end=window.ObsSync.getPgmStats();
        const pgm={};for(const k of ['acked','submitted','busy','full'])pgm[k]=end[k]-pg[k];
        return {renderFps:r(times.length),raf:r(rafs),calls:r(asks),gpuWait:r(busy),
          cpu50:p(ms,.5),cpu95:p(ms,.95),gap95:p(gaps,.95),pgm,seconds:+seconds.toFixed(3),
          scene:typeof track!=='undefined'?track.world.scene:'',playing:!window.StageHost.audio.paused};
      });
      const shown=await count();
      const result={mode,play,label,caps,...stats,outputFps:+((shown-n)/stats.seconds).toFixed(2),rx};
      console.log('Stage result',JSON.stringify(result));
      results.push(result);fs.writeFileSync(path.join(proof,'results.json'),JSON.stringify(results,null,2));
      assert(stats.renderFps>0 && stats.playing===play);
    }
    await trial('desk',false);
    assert(!(await page.evaluate(async()=> (await StageControls.startOutput()).error)));
    await page.waitForFunction(()=>StageControls.getState().obs.output);
    await trial('live',true);
    send({type:'preview',visible:false,locale:'zh-TW'});
    await trial('panel hidden',true);
    await page.evaluate(()=>{if(document.querySelector('#livePanel')?.open)document.querySelector('#liveDone').click();});
    await trial('stage only',true);
    await page.evaluate(()=>{window.ObsSync.requestProgramFrame=()=>false;});
    await trial('refresh clock',true);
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
  for(const play of [false,true])await bench('original',play,api);
}
main().catch(e=>{console.error(e);process.exitCode=1;});
