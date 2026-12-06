'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const src=fs.readFileSync(path.join(__dirname,'../public/js/app-youtube-import.js'),'utf8');
const part=(a,b)=>{
  const x=src.indexOf(a),y=src.indexOf(b,x);
  assert.ok(x>=0&&y>x);
  return src.slice(x,y);
};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const ok={success:true,track:{id:'fixture',title:'Fixture'}};

function setup({warning=true, disabled=false}={}){
  const sent=[], writes=[], nodes=new Map();
  const document={getElementById(id){
    if(!nodes.has(id)){
      const listeners=new Map();
      nodes.set(id,{hidden:true, checked:false, focus(){}, listeners,
        addEventListener(event,cb){listeners.set(event,cb);},
        removeEventListener(event,cb){if(listeners.get(event)===cb)listeners.delete(event);},
        click(){listeners.get('click')?.({target:this});}});
    }
    return nodes.get(id);
  }};
  const context={
    window:{},document,AbortController,setTimeout,
    activeRiskAssessment:null,riskWarningsDisabled:()=>disabled,
    setRiskWarningsDisabled(value){writes.push(value);},
    renderRiskAssessment:()=>true,
    t:key=>key,tr:x=>x, AppShared:{showToast(){}},
    ytImportJobs:[],ytImportQueue:[],ytImportActive:false,ytImportDoneCount:0,activeRequestIds:new Set(),
    activeImportJob:null,
    updateJob(job,patch){Object.assign(job,patch);if(job.onUpdate)job.onUpdate(job);},
    inspectWithAuthFallback:async()=>({warning}),
    notifyFfmpegInvalidated(){},renderWorkCenter(){},setYtProgressQueue(){},setYtProgressQueueResult(){},setYtProgress(){},
    PinAuth:{fetchWithPin(route,{body}){
      const data=JSON.parse(body);
      if(route.endsWith('/cancel')){
        sent.push({route,data});
        return Promise.resolve({ok:true,json:async()=>({ok:true})});
      }
      return new Promise(resolve=>sent.push({route,data,reply:()=>resolve({ok:true,json:async()=>ok})}));
    }},
  };
  vm.createContext(context);
  vm.runInContext([
    part('  function confirmRiskAssessment(', '  function requestBrowserCookieRetry('),
    part('  function cancelQueuedJob(', "  workCenterList?.addEventListener('click'"),
    part('  function youtubeRequestBody(', '  async function inspectWithAuthFallback('),
    part('  function queueYouTubeImport(', '  function fetchYouTube('),
  ].join('\n'),context);
  return {sent,writes,context,node:name=>document.getElementById('youtube-risk-'+name),
    queue:options=>context.queueYouTubeImport('https://www.youtube.com/watch?v=synthetic01',{
      skipPlaylistInsert:true,silentFailure:true,...options,
    }).catch(error=>error),
    cancel:()=>context.cancelImportJob(context.activeImportJob),
  };
}
const downloads=f=>f.sent.filter(x=>x.route==='/api/youtube');

test('cancelling a job with the preference checked closes the prompt without saving or dispatching',async()=>{
  const f=setup();
  const outcome=f.queue();
  await tick();
  assert.equal(f.node('modal').hidden,false);
  f.node('disable').checked=true;
  await f.cancel();
  assert.equal(f.node('modal').hidden,true);
  assert.equal(f.node('skip').listeners.size,0);
  assert.equal(f.node('proceed').listeners.size,0);
  assert.deepEqual(f.writes,[]);
  assert.equal((await outcome).code,'IMPORT_CANCELLED');
  f.node('proceed').click();
  assert.equal(downloads(f).length,0);
  assert.equal(f.context.activeRiskAssessment,null);
});

test('backdrop is dismissal, while an explicit skip or proceed can remember the checked preference',async()=>{
  const backdrop=setup(),skip=setup(),proceed=setup();
  const a=backdrop.queue(),b=skip.queue(),c=proceed.queue();
  await tick();
  for(const f of [backdrop,skip,proceed]) f.node('disable').checked=true;
  backdrop.node('modal').click();
  skip.node('skip').click();
  proceed.node('proceed').click();
  await tick();
  assert.equal((await a).code,'IMPORT_SKIPPED');
  assert.deepEqual(backdrop.writes,[]);
  assert.equal(downloads(backdrop).length,0);
  assert.equal((await b).code,'IMPORT_SKIPPED');
  assert.deepEqual(skip.writes,[true]);
  assert.equal(downloads(skip).length,0);
  assert.deepEqual(proceed.writes,[true]);
  assert.equal(downloads(proceed).length,1);
  downloads(proceed)[0].reply();
  assert.equal((await c).id,'fixture');
});

test('even a just-confirmed or bypassed prompt cannot start an already cancelled download',async()=>{
  const prompt=setup(),a=prompt.queue();
  await tick();
  prompt.node('proceed').click();
  await prompt.cancel();
  await tick();
  assert.equal(downloads(prompt).length,0);
  assert.equal((await a).code,'IMPORT_CANCELLED');

  const disabled=setup({disabled:true});
  const b=disabled.queue({onUpdate(job){
    if(job.messageKey==='import.stage.checkPassed') disabled.cancel();
  }});
  await tick();
  assert.equal(disabled.node('modal').hidden,true);
  assert.deepEqual(disabled.writes,[]);
  assert.equal(downloads(disabled).length,0);
  assert.equal((await b).code,'IMPORT_CANCELLED');
});

test('ordinary unwarned imports do not prompt or change preferences',async()=>{
  const f=setup({warning:false});
  const p=f.queue({isBatch:true});
  await tick();
  assert.equal(f.node('modal').hidden,true);
  assert.deepEqual(f.writes,[]);
  assert.equal(downloads(f).length,1);
  downloads(f)[0].reply();
  assert.equal((await p).id,'fixture');
});
