'use strict';

const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..','live-stage');
const vts='VTubeStudioSpout',warudo='Warudo',face='VSeeFace';
const shots=process.env.ELITESAND_STAGE_SPOUT_SHOTS;

// Use the real desktop DOM, styles, language layer, settings and performer.
// Keep the 3D engine, OBS, VTS and profile out of the browser fixture.
async function openDesk(browser){
  const page=await browser.newPage({viewport:{width:1440,height:960}});
  page.setDefaultTimeout(5000);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const html=fs.readFileSync(path.join(root,'index.html'),'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,
    tag=>/src="(?:stage-locale|lang-[\w-]+|performer|live-settings)\.js"/.test(tag)?tag:'');
  await page.route('**/*',route=>{
    const file=new URL(route.request().url()).pathname;
    if(file==='/index.html')return route.fulfill({contentType:'text/html; charset=utf-8',body:html});
    if(/^\/[\w-]+\.(css|js)$/.test(file))return route.fulfill({path:path.join(root,file)});
    if(file==='/public/css/font-picker.css')return route.fulfill({path:path.join(root,'..',file)});
    return route.abort();
  });
  await page.addInitScript(({vts,warudo,face})=>{
    const listeners=new Set();
    const state={native:true,busy:false,consent:{vts:false},vts:{},stability:{},obs:{scenes:[]}};
    window.ready=true;
    window.StageHost={active:true};
    window.sources=[vts,warudo,face,vts,'直播設定'];
    window.routes=[];
    window.StageGpu={
      listSenders:async()=>window.sources,
      receive(enabled,...args){if(enabled)return window.routes.push(args)}
    };
    window.StageControls={
      getState:()=>state,
      subscribe(fn){listeners.add(fn);fn(state);return ()=>listeners.delete(fn)},
      startOutput(){},openCaptureWindow(){},connectObs(){},allowVtsChanges(){},restoreWindow(){},setPreferredQuality(){}
    };
    window.patch=changes=>{Object.assign(state,changes);for(const fn of listeners)fn(state)};
  },{vts,warudo,face});
  await page.goto('http://127.0.0.1:17420/index.html?host=1&gpu=1');
  await page.locator('#livePanel[open] #spoutSender:enabled').waitFor();
  return {page,errors};
}

test('Spout settings preserve draft, live source and VTS controls independently across scans and confirmations',{
  skip:process.env.ELITESAND_SKIP_BROWSER_TESTS==='1',timeout:45000
},async()=>{
  const browser=await require('playwright').chromium.launch({
    executablePath:process.env.ELITESAND_TEST_BROWSER||undefined,args:['--disable-gpu','--disable-dev-shm-usage']
  });
  try{
    const {page,errors}=await openDesk(browser);
    const at=id=>page.locator('#'+id),click=id=>at(id).click();
    const routes=()=>page.evaluate(()=>window.routes);
    const names=()=>at('spoutSender').locator('option').evaluateAll(options=>options.map(o=>o.value));
    const choose=name=>at('spoutSender').selectOption(name);
    const patch=state=>page.evaluate(changes=>window.patch(changes),state);
    const shot=async name=>{
      if(!shots)return;
      fs.mkdirSync(shots,{recursive:true});
      await page.mouse.move(8,8);
      await page.screenshot({path:path.join(shots,name+'.png'),animations:'disabled'});
    };
    assert.deepEqual(await names(),[vts,warudo,face,'直播設定']);
    assert.equal(await at('spoutSender').inputValue(),vts);
    assert.ok(await at('spoutAlphaRow').isHidden());
    assert.ok(await at('liveEyes').isVisible());
    assert.deepEqual(await routes(),[]);
    await click('trialLink');
    assert.deepEqual(await routes(),[[]]);
    const live={ready:true,width:1920,height:1080};
    await patch({vts:live,obs:{outputRequested:true,output:true,scenes:[]}});
    assert.ok(await at('vtsManage').isVisible());
    await shot('spout-vts');
    await choose(warudo);
    await at('spoutAlpha').selectOption('premultiplied');
    assert.deepEqual(await routes(),[[]],'editing must not change a live stream');
    await click('spoutRefresh');
    assert.equal(await at('spoutSender').inputValue(),warudo);
    assert.equal(await at('spoutAlpha').inputValue(),'premultiplied');
    await click('trialLink');
    assert.ok(await at('liveConsent').isVisible());
    await click('liveConsentCancel');
    assert.deepEqual(await routes(),[[]]);
    await click('trialLink');
    await patch({busy:true});
    await click('liveConsentApply');
    assert.deepEqual(await routes(),[[]],'ignore a confirmation after the desk became busy');
    await patch({busy:false});
    await click('trialLink');
    await click('liveConsentApply');
    assert.deepEqual(await routes(),[[],[warudo,'premultiplied']]);
    await patch({vts:live});
    for(const id of ['liveEyes','vtsManage','vtsQuality','vtsStabilityRow','vtsFraming']){
      assert.ok(await at(id).isHidden(),id+' is VTS-only');
    }
    await at('vtsRemember').check();
    // Sender names remain exact even if they match a translated UI label.
    const translated=new Set();
    for(const language of ['zh-TW','en','ja','ko','zh-CN']){
      await page.evaluate(lang=>window.StageLocale.set(lang),language);
      const labels=await page.locator('#spoutSourceRow label,#spoutAlphaRow label,#spoutRefresh,#spoutRememberLabel').allTextContents();
      assert.equal(labels.length,4);
      assert.ok(labels.every(s=>s.trim()));
      translated.add(labels.join('/'));
      assert.equal(await at('spoutSender').locator('option').last().textContent(),'直播設定');
      assert.equal(await at('spoutSender').inputValue(),warudo);
      assert.ok(await at('livePanel').evaluate(el=>el.scrollWidth<=el.clientWidth+1),language);
      await shot('spout-'+language);
    }
    assert.equal(translated.size,5);
    await page.evaluate(()=>window.StageLocale.set('zh-TW'));
    // A refreshed list may omit a sender that has temporarily stopped.
    await page.evaluate(()=>{window.sources=['VSeeFace']});
    await click('spoutRefresh');
    assert.deepEqual(await names(),[vts,face,warudo]);
    assert.equal(await at('spoutSender').inputValue(),warudo);
    assert.equal(await at('spoutAlpha').inputValue(),'premultiplied');
    await choose(face);
    assert.equal(await at('spoutAlpha').inputValue(),'auto');
    await click('trialLink');
    await shot('spout-switch');
    await click('liveConsentApply');
    assert.deepEqual((await routes()).at(-1),[face,'auto']);
    await patch({vts:live});
    await choose(vts);
    await click('trialLink');
    await click('liveConsentApply');
    assert.deepEqual((await routes()).at(-1),[]);
    await patch({vts:live});
    assert.ok(await at('liveEyes').isVisible());
    assert.ok(await at('vtsManage').isVisible());
    assert.ok(await at('spoutAlphaRow').isHidden());
    // Close before discovery resolves. An old result must not overwrite a
    // new panel or silently redirect the active sender.
    const previous=await routes();
    await page.evaluate(()=>{window.StageGpu.listSenders=()=>new Promise(resolve=>{window.finishScan=resolve})});
    await click('spoutRefresh');
    assert.ok(await at('spoutSender').isDisabled());
    assert.ok(await at('trialLink').isDisabled());
    await click('liveDone');
    await page.waitForFunction(()=>sessionStorage.getItem('live-stage.setup-in-window')==='done');
    await page.evaluate(()=>{window.StageGpu.listSenders=async()=>['Fresh sender']});
    await click('liveSettings');
    await page.evaluate(()=>window.finishScan(['Old sender']));
    assert.deepEqual(await names(),[vts,'Fresh sender']);
    assert.equal(await at('spoutSender').inputValue(),vts);
    await page.evaluate(()=>{window.StageGpu.listSenders=async()=>{throw Error('scan failed')}});
    await click('spoutRefresh');
    assert.ok(await at('liveError').isVisible());
    assert.ok(await at('spoutRefresh').isEnabled());
    assert.deepEqual(await names(),[vts,'Fresh sender']);
    assert.deepEqual(await routes(),previous);
    await click('trialLink');
    await click('liveConsentApply');
    assert.equal(await page.evaluate(()=>window.PerformerSource.getState().mode),'default');
    assert.equal(await page.evaluate(()=>localStorage.getItem('live-stage.receive-vts-on-open')),null);
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
});
