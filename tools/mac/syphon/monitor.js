'use strict';
// An independent CI client receives the packaged stage over the real
// Syphon directory. No test hooks, frames or camera inputs in the app.
const assert = require('node:assert/strict');
const {setTimeout: delay} = require('node:timers/promises');

async function program(api) {
  const name='Elitesand Live Stage';
  api.setInput(name);
  const start=performance.now(), times=[];
  let lo=255,hi=0,opaque=0,samples=0;
  try {
    while(performance.now()-start<20000) {
      const frame=api.frame();
      if(frame){
        try {
          assert.equal(frame.width,1920);
          assert.equal(frame.height,1080);
          times.push(performance.now());
          if(times.length===1 || times.length%15===0){
            for(let i=0;i<frame.grid.length;i+=4) {
              const y=(frame.grid[i]+frame.grid[i+1]+frame.grid[i+2])/3;
              lo=Math.min(lo,y);hi=Math.max(hi,y);
              if(frame.grid[i+3]>250)opaque++;
              samples++;
            }
          }
        } finally {api.release(frame.seq);}
        if(times.at(-1)-times[0]>=6000)break;
      }
      await delay(3);
    }
    assert(times.length>=3,'No continuous Syphon program frames received');
    assert(hi-lo>8 && opaque/samples>.9,'Unexpected transparent or blank stage');
    const gaps=times.slice(1).map((t,i)=>t-times[i]).sort((a,b)=>a-b);
    return {received:times.length,syphonFps:+(1000*gaps.length/(times.at(-1)-times[0])).toFixed(2),
      p95Ms:+gaps[Math.floor(gaps.length*.95)].toFixed(1),maxGapMs:+gaps.at(-1).toFixed(1),
      contrast:Math.round(hi-lo),opaquePercent:+(100*opaque/samples).toFixed(1)};
  } finally {api.closeInput();}
}

async function avatar(api,page) {
  api.start(0,'VTube Studio CI');
  try {
    await page.evaluate(()=>{window.PerformerSource.connectSpout();});
    let state;
    const start=performance.now();
    while(performance.now()-start<16000){
      api.testFrame(0);
      await delay(25);
      state=await page.evaluate(()=>{
        const {received,gpuSeq,srcW,srcH,ready,rejected}=window.PerformerSource.getState();
        return {received,gpuSeq,srcW,srcH,ready,rejected};
      });
      if(state.ready && state.gpuSeq>0 && state.received>=10)break;
    }
    console.log('Stage avatar signal',JSON.stringify(state));
    assert(state.ready && state.gpuSeq>0 && state.received>=3,'No avatar on the packaged GPU desk');
    assert.equal(state.srcW,1920);
    assert.equal(state.srcH,1080);
    return state;
  } finally {
    api.stop(0);
    await page.evaluate(()=>window.PerformerSource.disconnect());
  }
}
module.exports={program,avatar};
