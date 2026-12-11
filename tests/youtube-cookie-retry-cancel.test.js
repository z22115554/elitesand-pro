'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const src=fs.readFileSync(path.join(__dirname,'../public/js/app-youtube-import.js'),'utf8');
const chunk=(a,b)=>{
  const x=src.indexOf(a), y=src.indexOf(b,x);
  assert.ok(x>=0&&y>x);
  return src.slice(x,y);
};
const auth={
  code:'YOUTUBE_AUTH_REQUIRED',browserCookieFallback:true,
  error:'fixture authentication needed',
};
const success={success:true,track:{id:'fixture',title:'Synthetic song'}};
const passed={success:true,assessment:{warning:false}};
const tick=()=>new Promise(resolve=>setImmediate(resolve));

function fixture(){
  const args=[], nodes=new Map();
  function element(){
    const listeners=new Map();
    return {
      hidden:true,value:'fixture-browser',
      addEventListener(event,fn){listeners.set(event,fn);},
      removeEventListener(event,fn){if(listeners.get(event)===fn)listeners.delete(event);},
      count:()=>listeners.size,
      click(){listeners.get('click')?.({target:this});}, focus(){},
    };
  }
  const document={
    ...element(),
    getElementById(id){if(!nodes.has(id))nodes.set(id,element());return nodes.get(id);},
  };
  const ctx={
    document, window:{}, AbortController, setTimeout,
    PinAuth:{fetchWithPin(route,{body}){
      const data=JSON.parse(body);
      if(route.endsWith('/cancel')){
        args.push({route,data});
        return Promise.resolve({ok:true,json:async()=>({ok:true})});
      }
      return new Promise(resolve=>args.push({route,data,reply:(ok,body)=>resolve({ok,json:async()=>body})}));
    }},
    ytImportJobs:[], ytImportQueue:[], ytImportActive:false, ytImportDoneCount:0, activeRequestIds:new Set(),
    activeImportJob:null, updateJob(job,delta){Object.assign(job,delta);if(job.onUpdate)job.onUpdate(job);},
    renderWorkCenter(){}, notifyFfmpegInvalidated(){}, riskWarningsDisabled:()=>false, confirmRiskAssessment:async()=>true,
    setYtProgressQueue(){},setYtProgressQueueResult(){},setYtProgress(){},
    t:key=>key,tr:x=>x,AppShared:{showToast(){}},
  };
  vm.createContext(ctx);
  vm.runInContext([
    chunk('  function cancelQueuedJob(', "  workCenterList?.addEventListener('click'"),
    chunk('  function requestBrowserCookieRetry(', '  function jobLabelParts('),
    chunk('  function queueYouTubeImport(', '  function fetchYouTube('),
  ].join('\n'),ctx);
  return {
    args,ctx,document,
    node: name=>document.getElementById('youtube-cookie-'+name),
    queue: opts=>ctx.queueYouTubeImport('https://www.youtube.com/watch?v=synthetic01',{
      skipPlaylistInsert:true,silentFailure:true,...opts,
    }).catch(error=>error),
    cancel: ()=>ctx.cancelImportJob(ctx.activeImportJob),
  };
}
async function start(f,stage,options={}){
  const result=f.queue(options);
  await tick();
  if(stage==='download'){
    f.args[0].reply(true,passed);
    await tick();
    assert.equal(f.args[1].route,'/api/youtube');
  } else assert.equal(f.args[0].route,'/api/youtube/inspect');
  return { result, initial:f.args.at(-1) };
}
const retrySent=f=>f.args.some(x=>Object.hasOwn(x.data,'cookieBrowser'));

test('late auth-required responses at both stages do not open a chooser after cancellation',async()=>{
  for(const stage of ['inspect','download']){
    const f=fixture(), {result,initial}=await start(f,stage);
    await f.cancel();
    initial.reply(false,auth);
    await tick();
    assert.equal(f.node('modal').hidden,true);
    assert.equal((await result).code,'IMPORT_CANCELLED');
    assert.equal(retrySent(f),false);
  }
});

test('cancelling either open browser chooser releases its listeners without contacting preview or download again',async()=>{
  for(const stage of ['inspect','download']){
    const f=fixture(), {result,initial}=await start(f,stage);
    initial.reply(false,auth);
    await tick();
    assert.equal(f.node('modal').hidden,false);
    const before=f.args.length;
    await f.cancel();
    assert.equal(f.node('modal').hidden,true);
    assert.equal(f.node('retry').count(),0);
    assert.equal(f.document.count(),0);
    f.node('retry').click();
    assert.equal((await result).code,'IMPORT_CANCELLED');
    assert.equal(f.args.length,before);
    assert.equal(retrySent(f),false);
  }
});

test('browser selection settling just ahead of the cancellation cannot authorize a retry',async()=>{
  for(const stage of ['inspect','download']){
    const f=fixture(), {result,initial}=await start(f,stage);
    initial.reply(false,auth);
    await tick();
    f.node('retry').click();
    await f.cancel();
    await tick();
    assert.equal(retrySent(f),false);
    assert.equal((await result).code,'IMPORT_CANCELLED');
    assert.equal(f.ctx.ytImportJobs[0].cookieBrowser,'');
  }
});

test('explicit approval retries exactly as before; decline and batch do not request browser state',async()=>{
  for(const stage of ['inspect','download']){
    const f=fixture(), {result,initial}=await start(f,stage);
    initial.reply(false,auth);
    await tick();
    assert.equal(initial.data.cookieBrowser,undefined);
    f.node('retry').click();
    await tick();
    assert.equal(f.args.at(-1).route,initial.route);
    assert.equal(f.args.at(-1).data.cookieBrowser,'fixture-browser');
    if(stage==='inspect'){
      f.args.at(-1).reply(true,passed);
      await tick();
      assert.equal(f.args.at(-1).route,'/api/youtube');
    }
    f.args.at(-1).reply(true,success);
    assert.equal((await result).id,'fixture');
    assert.equal(f.ctx.ytImportJobs[0].cookieBrowser,'');
  }

  const declined=fixture(), d=await start(declined,'download');
  d.initial.reply(false,auth);
  await tick();
  declined.node('cancel').click();
  assert.equal((await d.result).code,'YOUTUBE_AUTH_REQUIRED');
  assert.equal(retrySent(declined),false);
  const batch=fixture(), b=await start(batch,'inspect',{isBatch:true});
  b.initial.reply(false,auth);
  assert.equal((await b.result).code,'YOUTUBE_AUTH_REQUIRED');
  assert.equal(batch.node('modal').hidden,true);
  assert.equal(retrySent(batch),false);
});

test('caller cancellation from the retry progress callback still prevents permissioned work from starting',async()=>{
  for(const stage of ['inspect','download']){
    const f=fixture();
    const {result,initial}=await start(f,stage,{onUpdate(job){
      if(job.messageKey==='import.stage.browserCookieRetry') f.cancel();
    }});
    initial.reply(false,auth);
    await tick();
    f.node('retry').click();
    await tick();
    assert.equal(retrySent(f),false);
    assert.equal((await result).code,'IMPORT_CANCELLED');
  }
});
