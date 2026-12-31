'use strict';
const assert = require('node:assert/strict');
const {setTimeout: delay} = require('node:timers/promises');
const fs = require('node:fs');

async function run() {
  const release = require(process.argv[2]);
  assert.equal(release.testFrame, undefined);
  assert.equal(release.readTestPixel, undefined);
  for (const op of ['frame','release','closeInput','findSender','supported','publish','start','stop','status'])
    assert.equal(typeof release[op], 'function', op);
  assert.throws(() => release.publish(0, Buffer.alloc(0), 1920,1080));
  const api = require(process.argv[3]);
  const inputCheck = require('./input-check');
  inputCheck.selection(api);
  const result = {arch:process.arch, nativeLoaded:true, metal:release.supported(), received:0};
  if (!result.metal) {
    assert.throws(() => api.start(0,'VTube Studio CI'),/Metal/);
    console.log('::warning::No Metal device on this runner. GPU transfer, alpha and cadence require a Metal Mac.');
    return result;
  }
  api.start(0,'VTube Studio CI');
  api.setInput('VTube Studio CI');
  try {
    const start = performance.now();
    const frames = [];
    let last = 0, due=start;
    while (performance.now() - start < 12000) {
      api.testFrame(0);
      // A timer after each submission also counts the copy and validation
      // time. Use a 60 Hz clock and never burst to catch up after a stall.
      due=Math.max(due+1000/60,performance.now()+1);
      await delay(Math.max(1,Math.round(due-performance.now())));
      const frame = api.frame();
      if (!frame) continue;
      try {
        assert.equal(frame.width,1920);
        assert.equal(frame.height,1080);
        assert.equal(frame.pixelFormat,'bgra');
        assert.equal(frame.ioSurface.length,8);
        assert(frame.seq > last);
        last = frame.seq;
        if (frames.length === 0) {
          for (const [x,y,rgba] of [[320,220,[255,0,0,255]],[1590,180,[0,0,0,0]],[320,880,[0,0,128,128]]]) {
            assert.deepEqual(api.readTestPixel(last,x,y),rgba);
          }
          inputCheck.frame(api,frame);
          result.rgbaAndOrientation = true;
        }
        frames.push(performance.now());
      } finally { api.release(frame.seq); }
      inputCheck.released(api,frame);
      if (frames.length >= 300) break;
    }
    assert(frames.length >= 3, 'Expected an actual Syphon client to receive the 1080p test pattern');
    result.received = frames.length;
    result.fps = +(1000*(frames.length-1)/(frames.at(-1)-frames[0])).toFixed(2);
    const gaps=frames.slice(1).map((t,i)=>t-frames[i]).sort((a,b)=>a-b);
    result.p95Ms=+gaps[Math.floor(gaps.length*.95)].toFixed(2);
    result.sender = api.status(0);
    assert.equal(result.sender.errors,0);
    assert(result.sender.framesSent >= frames.length);
  } finally { api.closeInput(); inputCheck.reset(api); api.stop(0); }
  assert.equal(api.status(0).stopped,true);
  return result;
}
run().then(report => {
  console.log('Syphon probe', JSON.stringify(report));
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,
    '\nSyphon native probe (' + process.arch + ')\n\n    ' + JSON.stringify(report) + '\n');
}).catch(e => { console.error(e); process.exitCode=1; });
