'use strict';
const {app}=require('electron');
if(!process.connected || process.env.GITHUB_ACTIONS!=='true' || process.platform!=='darwin')throw Error('CI only');
app.setPath('appData',process.env.STAGE_TEMP);
app.once('gpu-info-update',()=>{
  const {webgl,webgl2,gpu_compositing,rasterization,native_gpu_memory_buffers}=app.getGPUFeatureStatus();
  console.log('Stage capabilities',JSON.stringify({webgl,webgl2,gpu_compositing,rasterization,native_gpu_memory_buffers}));
});
const path=require('node:path');
const root=process.argv.includes('--variant=original')
  ?path.join(process.env.RUNNER_TEMP,'stage-reference'):path.resolve(__dirname,'../../..');
require(path.join(root,'live-stage/integrations/host/stage-gpu.cjs'));
