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
  code:'YOUTUBE_AUTH_REQUIRED',browserCookieFallback:true,accountFallback:true,
  error:'fixture authentication needed',
};
const success={success:true,track:{id:'fixture',title:'Synthetic song'}};
const passed={success:true,assessment:{warning:false}};
const tick=()=>new Promise(resolve=>setImmediate(resolve));

function fixture({signedIn=true, signingIn=false, startGate}={}){
  const account={loaded:true,signedIn,signingIn,browserAvailable:true,sessionGeneration:7};
  const accountRequests=[], timers=new Set();
  const args=[], nodes=new Map();
  function element(){
    const listeners=new Map();
    return {
      hidden:true,value:'fixture-browser',dataset:{},disabled:false,
      addEventListener(event,fn){listeners.set(event,fn);},
      removeEventListener(event,fn){if(listeners.get(event)===fn)listeners.delete(event);},
      count:()=>listeners.size,
      click(){if(!this.disabled)listeners.get('click')?.({target:this});}, focus(){},
    };
  }
  const document={
    ...element(),
    getElementById(id){if(!nodes.has(id))nodes.set(id,element());return nodes.get(id);},
  };
  const ctx={
    document, window:{}, AbortController,
    setTimeout(fn){timers.add(fn);return fn;},
    clearTimeout(fn){timers.delete(fn);},
    PinAuth:{fetchWithPin(route,{body,method='GET'}={}){
      if(route.startsWith('/api/player/account')){
        accountRequests.push(method+' '+route);
        if(route.endsWith('/sign-in')) account.signingIn=true;
        if(route.endsWith('/cancel')) account.signingIn=false;
        const snapshot={...account};
        const response={ok:true,json:async()=>({success:true,account:snapshot})};
        return startGate&&route.endsWith('/sign-in') ? startGate.then(()=>response) : Promise.resolve(response);
      }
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
    args,ctx,document,account,accountRequests,timers,
    async poll(){
      assert.equal(timers.size,1);
      const [fn]=timers;
      timers.delete(fn);
      await fn();
      await tick();
    },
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
const retrySent=f=>f.args.some(x=>Object.hasOwn(x.data,'cookieBrowser')||Object.hasOwn(x.data,'useAccount'));

test('local import completes through the original queue without setup or a download',async()=>{
  const f=fixture();
  let setup=0, imported;
  f.ctx.window.AudioComponentSetup={ensureReady:async()=>{setup++;return false;}};
  const {result,initial}=await start(f,'inspect',{onLibraryImported:track=>{imported=track;}});
  assert.equal(initial.data.allowLibraryHit,true);
  initial.reply(true,{...passed,cachedTrack:success.track});
  assert.equal((await result).id,'fixture');
  assert.equal(imported.id,'fixture');
  assert.equal(setup,0);
  assert.equal(f.args.length,1);
  assert.equal(f.ctx.activeRequestIds.size,0);
});

test('only a confirmed download with auto-separation warms the engine, without delaying the download',async()=>{
  for(const [opts,expected] of [[{autoSeparate:true,skipPlaylistInsert:false},1],
    [{autoSeparate:true},0],[{skipPlaylistInsert:false},0]]) {
    const f=fixture();
    let warms=0;
    f.ctx.window.AiSeparation={warmUpForImport(){warms++;return new Promise(()=>{});}};
    const {result,initial}=await start(f,'inspect',opts);
    assert.equal(warms,0);
    initial.reply(true,passed);
    await tick();
    assert.equal(warms,expected);
    assert.equal(f.args[1].route,'/api/youtube');
    assert.equal(f.args[1].data.autoSeparate,expected ? true : undefined);
    f.args[1].reply(false,{code:'IMPORT_CANCELLED'});
    await result;
  }
});

test('reusing verified stems still runs sync and practice, a status field alone cannot skip processing',async()=>{
  for (const ready of [true,false,'true',undefined]) {
    const f=fixture(), steps=[];
    f.ctx.window.AiSeparation={warmUpForImport:()=>steps.push('warm')};
    f.ctx.state={currentTrackIndex:0,playlist:[]};
    f.ctx.SocketClient={sendWithCallback(name,rows,reply){
      steps.push(name);
      reply({ok:true,tracks:[{...rows[0],entryId:'added'}]});
    }};
    f.ctx.separateImportedTrack=async()=>steps.push('separate');
    f.ctx.window.AutoSync={syncTrack:async()=>steps.push('sync')};
    f.ctx.window.PracticePrep={prepare:async()=>steps.push('practice')};
    const {result,initial}=await start(f,'inspect',{skipPlaylistInsert:false,autoSeparate:true,autoSync:true,practice:true});
    assert.equal(initial.data.allowLibraryHit,true);
    assert.equal(initial.data.autoSeparate,true);
    initial.reply(true,{...passed,cachedTrack:{...success.track,separationStatus:'done'},separationReady:ready});
    assert.equal((await result).id,'fixture');
    assert.deepEqual(steps,['playlist:add',...(ready===true?[]:['separate']),'sync','practice']);
    assert.equal(f.args.length,1);
  }
});

test('local hits cannot revive cancelled requests or bypass restore, batch or viewer requests',async()=>{
  const f=fixture(), {result,initial}=await start(f,'inspect');
  await f.cancel();
  initial.reply(true,{...passed,cachedTrack:success.track});
  assert.equal((await result).code,'IMPORT_CANCELLED');
  for(const opts of [{isBatch:true},{restoreTrackId:'r'},{replaceTrackId:'a'},{isBatch:true,autoSeparate:true},{requestedBy:'viewer'}]){
    const flow=fixture(), job=await start(flow,'inspect',opts);
    assert.equal(job.initial.data.allowLibraryHit,undefined);
    job.initial.reply(true,{...passed,cachedTrack:success.track});
    await tick();
    assert.equal(flow.args[1].route,'/api/youtube');
    flow.args[1].reply(false,{code:'IMPORT_CANCELLED'});
    await job.result;
  }
});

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

test('account approval is limited to a single job and does not select a browser or affect the following import',async()=>{
  for(const stage of ['inspect','download']){
    const f=fixture(), {result,initial}=await start(f,stage);
    assert.equal(retrySent(f),false);
    assert.deepEqual(f.accountRequests,[]);
    initial.reply(false,auth);
    await tick();
    assert.equal(f.node('modal').hidden,false);
    assert.equal(retrySent(f),false);
    assert.deepEqual(f.accountRequests,['GET /api/player/account?statusOnly=1']);
    f.node('account').click();
    f.node('account').click();
    await tick();
    const retry=f.args.at(-1);
    assert.equal(retry.route,initial.route);
    assert.equal(retry.data.requestId,initial.data.requestId);
    assert.equal(retry.data.useAccount,true);
    assert.equal(retry.data.accountGeneration,7);
    assert.equal(retry.data.cookieBrowser,undefined);
    if(stage==='inspect'){
      retry.reply(true,passed);
      await tick();
    }
    const download=f.args.at(-1);
    assert.equal(download.route,'/api/youtube');
    assert.equal(download.data.useAccount,true);
    assert.equal(download.data.accountGeneration,7);
    assert.equal(download.data.cookieBrowser,undefined);
    download.reply(true,success);
    assert.equal((await result).id,'fixture');
    assert.equal(f.ctx.ytImportJobs[0].useAccount,false);
    assert.equal(f.node('account').count(),0);
    assert.equal(f.accountRequests.some(call=>call.startsWith('POST')),false);
    assert.equal(f.args.length,3);
    const next=f.queue();
    await tick();
    assert.equal(f.args.at(-1).data.useAccount,undefined);
    f.args.at(-1).reply(true,passed);
    await tick();
    assert.equal(f.args.at(-1).data.useAccount,undefined);
    f.args.at(-1).reply(true,success);
    assert.equal((await next).id,'fixture');
  }
});

test('no account is queried for a batch or viewer request, even on a login challenge',async()=>{
  for(const stage of ['inspect','download']){
    for(const options of [{isBatch:true},{twitchRequestId:'req-id',requestedBy:'viewer'}]){
      const f=fixture(), {result,initial}=await start(f,stage,options);
      initial.reply(false,auth);
      await tick();
      assert.equal(f.node('modal').hidden,true);
      assert.equal(retrySent(f),false);
      assert.deepEqual(f.accountRequests,[]);
      assert.equal((await result).code,'YOUTUBE_AUTH_REQUIRED');
    }
  }
});

test('a rejected account retry stops immediately instead of prompting again or switching to browser credentials',async()=>{
  for(const stage of ['inspect','download']){
    for(const code of ['YOUTUBE_AUTH_REQUIRED','YOUTUBE_ACCOUNT_REQUIRED']){
      const f=fixture(), {result,initial}=await start(f,stage);
      initial.reply(false,auth);
      await tick();
      f.node('account').click();
      await tick();
      const retry=f.args.at(-1);
      assert.equal(retry.data.useAccount,true);
    assert.equal(retry.data.accountGeneration,7);
      retry.reply(false,{...auth,code});
      await tick();
      assert.equal(f.node('modal').hidden,true);
      assert.equal(f.args.at(-1),retry);
      assert.equal((await result).code,code);
      assert.equal(f.ctx.ytImportJobs[0].useAccount,false);
    }
  }
});

test('cancelling sign-in cannot authorize a later download, even if the account becomes available',async()=>{
  for(const stage of ['inspect','download']){
    const f=fixture({signedIn:false}), {result,initial}=await start(f,stage);
    initial.reply(false,auth);
    await tick();
    assert.deepEqual(f.accountRequests,['GET /api/player/account?statusOnly=1']);
    f.node('account').click();
    f.node('account').click();
    await tick();
    assert.equal(f.accountRequests.filter(call=>call==='POST /api/player/account/sign-in').length,1);
    assert.equal(retrySent(f),false);
    await f.cancel();
    f.account.signedIn=true;
    await tick();
    assert.equal((await result).code,'IMPORT_CANCELLED');
    assert.equal(f.node('modal').hidden,true);
    assert.equal(f.node('account').count(),0);
    assert.equal(f.accountRequests.filter(call=>call==='POST /api/player/account/cancel').length,1);
    assert.equal(f.timers.size,0);
    assert.equal(retrySent(f),false);
  }
});

test('only a completed sign-in authorizes the requested download, with no later polling or cancellation',async()=>{
  for(const signingIn of [true,false]){
    const f=fixture({signedIn:false,signingIn}), {result,initial}=await start(f,'download');
    initial.reply(false,auth);
    await tick();
    assert.equal(f.timers.size,0);
    f.node('account').click();
    await tick();
    assert.equal(f.accountRequests.filter(call=>call.endsWith('/sign-in')).length,signingIn?0:1);
    await f.poll();
    assert.equal(retrySent(f),false);
    f.account.signingIn=false;
    f.account.signedIn=true;
    await f.poll();
    assert.equal(f.timers.size,0);
    assert.equal(f.args.at(-1).data.useAccount,true);
    f.args.at(-1).reply(true,success);
    assert.equal((await result).id,'fixture');
    assert.equal(f.accountRequests.some(call=>call.endsWith('/cancel')),false);
  }
});

test('cancelling while observing a sign-in from another panel leaves that sign-in alone',async()=>{
  const f=fixture({signedIn:false,signingIn:true}), {result,initial}=await start(f,'inspect');
  initial.reply(false,auth);
  await tick();
  f.node('account').click();
  await tick();
  assert.equal(f.timers.size,1);
  await f.cancel();
  assert.equal((await result).code,'IMPORT_CANCELLED');
  assert.ok(f.accountRequests.every(call=>call==='GET /api/player/account?statusOnly=1'));
  assert.equal(f.account.signingIn,true);
  assert.equal(f.timers.size,0);
  assert.equal(retrySent(f),false);
});

test('a delayed sign-in acknowledgement after cancellation only cancels the newly started sign-in',async()=>{
  let release;
  const startGate=new Promise(resolve=>{release=resolve;});
  const f=fixture({signedIn:false,startGate}), {result,initial}=await start(f,'inspect');
  initial.reply(false,auth);
  await tick();
  f.node('account').click();
  await f.cancel();
  assert.equal((await result).code,'IMPORT_CANCELLED');
  assert.equal(f.accountRequests.at(-1),'POST /api/player/account/sign-in');
  release();
  await tick();
  assert.equal(f.accountRequests.at(-1),'POST /api/player/account/cancel');
  assert.equal(f.timers.size,0);
  assert.equal(retrySent(f),false);
});

test('simultaneous playlist and song prompts cannot share a single click in either order',async()=>{
  for(const playlistFirst of [true,false]){
    const f=fixture();
    const first=f.ctx.requestBrowserCookieRetry(undefined,playlistFirst,auth);
    const second=f.ctx.requestBrowserCookieRetry(undefined,!playlistFirst,auth);
    await tick();
    assert.equal(f.node('advanced').hidden,playlistFirst);
    assert.deepEqual(f.accountRequests,['GET /api/player/account?statusOnly=1']);
    f.node('account').click();
    assert.deepEqual(JSON.parse(JSON.stringify(await Promise.all([first,second]))),[{useAccount:true,accountGeneration:7},'']);
    assert.equal(f.node('modal').hidden,true);
    assert.equal(f.node('account').count(),0);
  }
});

test('rate limiting stops the job without a login prompt or another download',async()=>{
  for(const stage of ['inspect','download']){
    const f=fixture(), {result,initial}=await start(f,stage);
    initial.reply(false,{code:'YOUTUBE_RATE_LIMITED'});
    await tick();
    assert.equal(f.args.at(-1),initial);
    assert.deepEqual(f.accountRequests,[]);
    assert.equal(f.node('modal').hidden,true);
    assert.equal((await result).code,'YOUTUBE_RATE_LIMITED');
  }
});

test('the panel only offers login methods explicitly enabled by the server',async()=>{
  for(const accountFallback of [false,true]){
    const f=fixture(), {result,initial}=await start(f,'inspect');
    initial.reply(false,{...auth,accountFallback,browserCookieFallback:!accountFallback});
    await tick();
    assert.equal(f.node('advanced').hidden,accountFallback);
    assert.equal(f.node('account').hidden,!accountFallback);
    assert.equal(f.accountRequests.length,Number(accountFallback));
    f.node(accountFallback?'retry':'account').click();
    await tick();
    assert.equal(retrySent(f),false);
    f.node('cancel').click();
    assert.equal((await result).code,'YOUTUBE_AUTH_REQUIRED');
  }
});
