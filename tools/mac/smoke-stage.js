'use strict';
// Exercises the real packaged sidecar over its private parent IPC. The debug
// connection exists only in the CI process, never in the application launcher.
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const os = require('node:os');
const {once} = require('node:events');
const {spawn} = require('node:child_process');
const assert = require('node:assert/strict');
const {chromium} = require('playwright');

async function main(app, proof, software=false) {
  assert(process.platform === 'darwin' && process.env.GITHUB_ACTIONS === 'true');
  fs.mkdirSync(proof, {recursive:true});
  const probe = require(path.join(process.env.RUNNER_TEMP,'syphon-client','probe.node'));
  const metal = probe.supported();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'es-stage-'));
  const listener = net.createServer();
  listener.listen(0,'127.0.0.1');
  await once(listener,'listening');
  const port = listener.address().port;
  await new Promise(ok=>listener.close(ok));
  // Only retry the isolated, local CI scene if the VM explicitly rejects
  // WebGL 2. Never use software timing as evidence for live performance.
  const intelVM=process.arch==='x64';
  const combined=metal && !software;
  const child = spawn(path.resolve(app,'Contents/MacOS/Elitesand Pro'),[
    '--elitesand-live-stage','--remote-debugging-address=127.0.0.1','--remote-debugging-port='+port,
    '--user-data-dir='+dir, ...(software?['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']:[]),
  ],{stdio:['ignore','ignore','inherit','ipc'], env:{...process.env,HOME:dir,ELITESAND_SHELL_USER_DATA_DIR:dir}});
  const exit = once(child,'exit');
  const renderStats=[];
  const startup = new Promise((resolve,reject) => {
    child.on('message',msg => {
      if(msg?.type==='stage-log' && msg.event==='render-stats'){
        const {fps,maxGapMs,maxRenderMs,outstanding,acked}=msg.data;
        renderStats.push({fps,maxGapMs,maxRenderMs,outstanding,acked});
      }
      if(msg?.type==='ready') resolve();
      if(msg?.type==='failed') reject(Error('Stage startup failed: '+msg.code));
      if(msg?.type==='stage-log' && /error|ready|pgm-start|gone|stall/.test(msg.event))
        console.log('Live Stage',msg.event,JSON.stringify(msg.data).slice(0,240));
    });
    child.once('exit',code=>reject(Error('Stage exited: '+code)));
  });
  let browser, page, timer;
  try {
    await Promise.race([startup,new Promise((_,fail)=>{ timer=setTimeout(()=>fail(Error('Stage startup timeout')),90000); })]);
    child.send({type:'preview',visible:true,locale:'zh-TW'});
    child.send({type:'wait',idle:true});
    browser = await chromium.connectOverCDP('http://127.0.0.1:'+port,{timeout:30000});
    page = browser.contexts().flatMap(c=>c.pages()).find(p=>p.url().startsWith('http://127.0.0.1:17420/index.html'));
    assert(page,'Packaged stage desk not found');
    page.setDefaultTimeout(90000);
    await page.waitForFunction(()=>(window.ready && window.StageControls?.getState().native) || document.documentElement.dataset.webglBlocked);
    if(!(await page.evaluate(()=>!!window.ready))){
      await page.waitForFunction(()=>document.querySelector('#trialSend')?.disabled &&
        document.querySelector('#obsOutputHelp')?.textContent.includes('WebGL 2'),null,{timeout:5000});
      assert(!software && (intelVM || !metal),'No WebGL 2 context for the stage');
      console.log('::warning::WebGL 2 unavailable on this runner. Verified the warning. GPU stage timing and integrated Syphon are untested.');
      return 'blocked';
    }
    assert.equal(await page.evaluate(()=>window.StageGpu.platform),'darwin');
    if(combined){
      const e = await page.evaluate(async()=> (await window.StageControls.startOutput()).error);
      assert(!e,e);
      await page.waitForFunction(()=>window.StageControls.getState().obs.output);
      console.log('Packaged desk has started the Syphon program');
    } else {
      console.log('::warning::Testing the clean stage window only. See separate native Syphon probe.');
    }
    const before=new Set(page.context().pages());
    const opened = await page.evaluate(async()=> await window.StageControls.openCaptureWindow());
    assert(opened.obs.captureWindow,opened.error||'Pure stage window did not open');
    const receiver=page.context().pages().find(p=>!before.has(p)&&p.url().includes('/obs.html?native=1'));
    assert(receiver,'No independent stage receiver');
    await receiver.waitForFunction(()=>window.countDraw>=2,null,{timeout:60000});
    // This counter advances only after a full 1920x1080 bitmap has been
    // presented. A busy desk can have many more rAFs than delivered frames.
    const delivery=await receiver.evaluate(async()=>{
      const first=window.countDraw,start=performance.now();
      let last=first,prev=start;
      const intervals=[];
      while(performance.now()-start<6500 || (last===first && performance.now()-start<45000)){
        await new Promise(ok=>requestAnimationFrame(ok));
        if(window.countDraw===last)continue;
        last=window.countDraw;
        const now=performance.now();
        intervals.push(now-prev);prev=now;
      }
      const elapsed=performance.now()-start;
      intervals.sort((a,b)=>a-b);
      return {presented:last-first,windowFps:+(1000*(last-first)/elapsed).toFixed(2),
        windowP95Ms:Math.round(intervals[Math.floor(intervals.length*.95)]||0),
        windowMaxGapMs:Math.round(Math.max(intervals.at(-1)||0,performance.now()-prev))};
    });
    const result = await page.evaluate(async()=>{
      const pg=document.getElementById('pg');
      const canvas=document.createElement('canvas');
      canvas.width=96;canvas.height=54;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      const frames=[];
      let maxContrast=0, checks=0;
      const start=performance.now();
      while(performance.now()-start<6500 || frames.length<3){
        await new Promise(resolve=>requestAnimationFrame(resolve));
        const t=performance.now();
        if(t-start>30000)break;
        frames.push(t);
        if(t-start>checks*1000){
          checks++;
          ctx.drawImage(pg,0,0,96,54);
          const pixels=ctx.getImageData(0,0,96,54).data;
          let lo=255,hi=0;
          for(let i=0;i<pixels.length;i+=4){
            const y=(pixels[i]+pixels[i+1]+pixels[i+2])/3;
            hi=Math.max(hi,y);lo=Math.min(lo,y);
          }
          maxContrast=Math.max(maxContrast,hi-lo);
        }
      }
      const gaps=frames.slice(1).map((t,i)=>t-frames[i]).sort((a,b)=>a-b);
      return {width:pg.width,height:pg.height,frames:frames.length,contrast:Math.round(maxContrast),
        rendererRafFps:+(1000*(frames.length-1)/(frames.at(-1)-frames[0])).toFixed(1),
        p95Ms:Math.round(gaps[Math.floor(gaps.length*0.95)]),metalOutput:window.StageControls.getState().obs.output};
    });
    Object.assign(result,delivery,{intelVM,software,combined,renderStats:renderStats.slice(-4)});
    console.log('Stage renderer (not OBS)',JSON.stringify({metal,...result}));
    fs.writeFileSync(path.join(proof,'stage.json'),JSON.stringify({metal,...result},null,2));
    const image=await page.evaluate(()=>{
      const pg=document.getElementById('pg'),copy=document.createElement('canvas');
      copy.width=pg.width;copy.height=pg.height;
      copy.getContext('2d').drawImage(pg,0,0);
      return copy.toDataURL('image/png').split(',')[1];
    });
    fs.writeFileSync(path.join(proof,'stage.png'),Buffer.from(image,'base64'));
    assert(result.presented>0,'Stage bitmap delivery stalled');
    assert(result.frames>=3 && result.contrast>8,'No visible program image');
    assert.equal(result.width,1920);
    assert.equal(result.height,1080);
    if(combined) assert(result.metalOutput);
    await page.evaluate(()=>window.StageControls.closeCaptureWindow());
    if(combined){
      const monitor=require('./syphon/monitor');
      result.program=await monitor.program(probe);
      console.log('Syphon program client',JSON.stringify(result.program));
      if(result.program.syphonFps<30 || result.program.maxGapMs>100)
        console.log('::warning::Stage timing needs hardware review on this runner.');
      result.avatar=await monitor.avatar(probe,page);
      fs.writeFileSync(path.join(proof,'stage.json'),JSON.stringify({metal,...result},null,2));
    }
    console.log('Packaged Live Stage and capture window passed');
  } finally {
    clearTimeout(timer);
    if(page && !page.isClosed()){
      const session=await page.context().newCDPSession(page).catch(()=>null);
      if(session) {
        const shot=await session.send('Page.captureScreenshot',{format:'png'}).catch(()=>null);
        if(shot){
          const blocked=await page.evaluate(()=>!window.ready&&!!document.documentElement.dataset.webglBlocked).catch(()=>false);
          fs.writeFileSync(path.join(proof,blocked?'unsupported.png':'desk.png'),Buffer.from(shot.data,'base64'));
        }
      }
    }
    await browser?.close().catch(()=>{});
    if(child.connected)child.send({type:'close'},()=>{});
    const kill=setTimeout(()=>child.kill('SIGKILL'),15000);
    await exit;
    clearTimeout(kill);
    fs.rmSync(dir,{recursive:true,force:true});
  }
}
main(process.argv[2],process.argv[3]).then(status=>{
  if(status==='blocked')return main(process.argv[2],process.argv[3],true);
}).catch(e=>{console.error(e);process.exitCode=1});
