'use strict';
// Exercise the real same-origin stage and its playback clock. No user library,
// connected accounts, OBS configuration or operator data required.
// node tools/bench-alert-stage.js mixed:40 mixed:512 unique:512 full:512
// BENCH_CPU=1 disables GPU acceleration. BENCH_COMPARE points at a public/
// checkout. FPS is the stage clock, not a measurement of encoded OBS output.
const path = require('node:path');
const { once } = require('node:events');
const express = require('express');
const { chromium } = require('playwright');
const D = require('../public/js/alert-design');
const colors = ['#ff8d66','#edda99','#81dfbd','#9e90dc','#49b0e5'];

function scene(kind, count, duration) {
  if(!Number.isInteger(count)||count<1||count>D.maxLayers)throw Error('Invalid layer count');
  const rows = Math.ceil(Math.sqrt(count / 1.77));
  const cols = Math.ceil(count / rows);
  const layers = Array.from({length: count}, (_,i) => {
    const x = 1920*((i%cols)+.5)/cols, y = 1080*(Math.floor(i/cols)+.5)/rows;
    const color = colors[i%colors.length];
    const moving = kind !== 'still';
    const base = {x, y, color, label:'L'+i, enter:'none', exit:'none',
      frames: moving ? [0,1,2,3,4,5,6,7,8].map(at => ({
        at, dy: (at%2 ? 1 : -1)*(16+i%30), turn:at*(5+i%16), ease:'smooth',
      })) : []};
    const ink = {type:'effect',effect:'paint',brush:{kind:'illustration',params:{
      shape:i%2?'ellipse':'rectangle',areaWidth:40,areaHeight:28,fill:'solid',color,lineWidth:0,
    }}};
    const shape = {type:'effect',effect:'shape',shape:'ellipse',w:60,h:36};
    const text = {type:'text',text:'{name} '+i,w:150,h:48,size:24,outline:0,shadow:0};
    const heavy = {type:'effect',effect:'particles',w:360,h:240,count:36,particles:{
      velocity:145,gravity:158,size:9,life:1.4,spreadX:26,spin:0,
    }};
    if(kind==='unique'||kind==='full')heavy.particles.seed=i+1;
    const part = {unique:heavy,full:heavy,still:ink,ink,shape,text,particles:heavy,
      mixed:[ink,text,ink,shape][i%4],glow:{...ink,stack:[{kind:'glow',amount:9,color}]}}[kind];
    if (!part) throw Error('Unknown scene: '+kind);
    return {...base,...part};
  });
  return D.normalize({version:1,event:'custom',tier:'sub',variant:0,duration,
    layers,fullParticles:kind==='full',base:{visible:false},sound:{enabled:false}});
}

async function play(design) {
  const win = window.frames[0];
  const frames = [], warnings = [], samples = [], density = [];
  const start = performance.now();
  const player = win.AlertDesignPlayer;
  const saved = player.create;
  let sheets, started;
  player.create = function(...args) {
    const obj = saved(...args), draw = obj.frame;
    obj.frame = function(...args) {
      const time = performance.now();
      const result = draw(...args);
      frames.push({time,cost:performance.now()-time});
      if (frames.length===2) {
        sheets = [...win.document.querySelectorAll('canvas')].map(c=>c.width*c.height);
      }
      return result;
    };
    return obj;
  };
  const result = await new Promise((resolve,reject) => {
    const timeout = setTimeout(()=>reject(Error('Stage timed out')),30000);
    function receive(e) {
      const m=e.data;
      if (e.source!==win || m?.source!=='alert-show-stage') return;
      if (m.type==='started') started=performance.now();
      if (m.type==='design-warning') warnings.push(m.error);
      if (m.type==='design-meter') { samples.push(m.quality); density.push(m.density??100); }
      if (m.type==='error') {clearTimeout(timeout);removeEventListener('message',receive);reject(Error(m.error));}
      if (m.type!=='ended' || m.id!=='bench') return;
      clearTimeout(timeout);
      removeEventListener('message',receive);
      if (warnings.length || !m.perf || !frames.length) reject(Error('Stage error '+warnings));
      resolve(m.perf);
    }
    addEventListener('message',receive);
    win.postMessage({target:'alert-show-stage',type:'play',id:'bench',design,
      tier:design.tier,variant:design.variant,lang:'zh-TW',name:'Mika',n:120,
      muted:true,volume:0,meter:true,eventType:design.event},location.origin);
  });
  player.create = saved;
  const gaps = frames.slice(1).map((f,i)=>f.time-frames[i].time);
  const p95 = arr => +((arr.sort((a,b)=>a-b)[Math.ceil(arr.length*.95)-1]||0).toFixed(1));
  const round = Math.round;
  return {fps:result.fps,over34ms:result.slowFrames,worstMs:result.worstGapMs,
    p95gap:p95(gaps),p95js:p95(frames.map(f=>f.cost)),
    firstMs:round(frames[0].time-start),startedNoticeMs:round(started-start),
    quality:samples,density,domCanvases:sheets?.length,domMegapixels:+((sheets||[]).reduce((a,b)=>a+b,0)/1e6).toFixed(2)};
}

async function main() {
  const app=express();
  app.get('/bench',(_,res)=>res.type('html').send('<body style="margin:0;overflow:hidden"><iframe style="border:0;width:100vw;height:100vh" src="/alert-show/stage.html?mute=1"></iframe>'));
  if(process.env.BENCH_COMPARE) app.use(express.static(path.resolve(process.env.BENCH_COMPARE),{index:false}));
  app.use(express.static(path.resolve(__dirname,'../public'),{index:false}));
  const host=app.listen(0,'127.0.0.1');
  await once(host,'listening');
  let browser;
  try {
    const url='http://127.0.0.1:'+host.address().port;
    browser=await chromium.launch({channel:process.env.BENCH_BROWSER||'chromium',headless:true,
      args:[process.env.BENCH_CPU?'--disable-gpu':'--enable-gpu','--disable-background-networking']});
    const page=await browser.newPage({viewport:{width:1920,height:1080},locale:'zh-TW'});
    await page.route('**/*',r=>r.request().url().startsWith(url+'/')?r.continue():r.abort());
    page.on('pageerror',e=>console.error(e));
    await page.goto(url+'/bench');
    await page.waitForFunction(()=>!!window.frames[0].AlertDesignPlayer && !!window.frames[0].VARS);
    const gpu=(await (await browser.newBrowserCDPSession()).send('SystemInfo.getInfo')).gpu;
    const renderer=gpu.auxAttributes?.glRenderer || gpu.devices[0].deviceString;
    console.log(JSON.stringify({version:browser.version(),renderer,canvas:gpu.featureStatus.canvas,compositing:gpu.featureStatus.gpu_compositing}));
    const duration=Number(process.env.BENCH_SECONDS||5);
    await page.evaluate(play,scene('mixed',8,1));
    const cases=process.argv.slice(2);
    for(const test of (cases.length?cases:['still:512','mixed:30','mixed:40','mixed:128','mixed:256','mixed:512','ink:512','shape:512','text:512','particles:40','glow:40','particles:512','unique:512','full:512'])){
      const [kind,count]=test.split(':');
      const design=scene(kind,Number(count),duration);
      console.log(JSON.stringify({test,duration,...await page.evaluate(play,design)}));
    }
  } finally {
    await browser?.close();
    host.close();
  }
}
if(require.main===module) main().catch(err=>{console.error(err);process.exitCode=1;});
module.exports={scene,play};
