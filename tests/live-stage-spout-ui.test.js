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
    window.routes=[];window.scans=0;
    for(const view of ['left','right','back'])localStorage.setItem('live-stage.'+view+'-sender','Studio '+view);
    localStorage.setItem('live-stage.fixed-view.Studio A','1');
    localStorage.setItem('live-stage.spout-sender','Studio A');
    localStorage.setItem('live-stage.receive-vts-on-open','1');
    sessionStorage.setItem('trial.vtsInput','1');
    window.StageGpu={
      listSenders:async()=>{window.scans++;return window.sources},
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
  await page.locator('#livePanel[open] #trialLink:enabled').waitFor();
  return {page,errors};
}

test('Desktop exposes VTS and OBS only in all languages, even with an old source and bridge',{
  skip:process.env.ELITESAND_SKIP_BROWSER_TESTS==='1',timeout:45000
},async()=>{
  const browser=await require('playwright').chromium.launch({
    executablePath:process.env.ELITESAND_TEST_BROWSER||undefined,args:['--disable-gpu','--disable-dev-shm-usage']
  });
  try{
    const {page,errors}=await openDesk(browser);
    const at=id=>page.locator('#'+id),click=id=>at(id).click();
    const routes=()=>page.evaluate(()=>window.routes);
    assert.equal(await page.locator('#spoutSender,#spoutSourceRow,#spoutAlphaRow,#spoutViews').count(),0);
    assert.deepEqual(await page.evaluate(()=>[window.PerformerSource.getSpoutInput().name,
      window.PerformerSource.setSpoutInput('Studio A'),window.PerformerSource.canResumeInput(),window.scans]),
      [vts,false,false,0]);
    assert.deepEqual(await routes(),[]);
    await click('trialLink');
    assert.deepEqual(await routes(),[[]]);
    assert.equal(await at('vtsRemember').isChecked(),false);
    await page.evaluate(()=>window.patch({vts:{ready:true,width:1920,height:1080}}));
    for(const lang of ['zh-TW','en','ja','ko','zh-CN','es']){
      await page.evaluate(code=>window.StageLocale.set(code),lang);
      assert.equal(await page.evaluate(()=>document.documentElement.lang),lang);
      for(const width of [1440,960]){
        await page.setViewportSize({width,height:960});
        for(const id of ['trialLink','liveVtsTitle','spoutRememberLabel','trialSend']){
          assert.ok(await at(id).isVisible(),lang+' '+id);
          assert.ok((await at(id).innerText()).trim());
          assert.ok(await at(id).evaluate(el=>el.scrollWidth<=el.clientWidth+1),lang+' overflow '+id);
        }
        assert.match(await at('liveVtsTitle').innerText(),/VTS|VTube Studio/i);
        assert.doesNotMatch(await page.locator('body').innerText(),/Warudo|VSeeFace|Studio A/i);
        if(shots&&width===960){
          fs.mkdirSync(shots,{recursive:true});
          await page.screenshot({path:path.join(shots,'vts-'+lang+'.jpg'),quality:75,animations:'disabled'});
        }
      }
    }
    await at('vtsRemember').check();
    assert.deepEqual(await page.evaluate(()=>[localStorage.getItem('live-stage.spout-sender'),
      localStorage.getItem('live-stage.receive-vts-on-open'),window.scans]),[vts,'1',0]);
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
});

test('Release notes, badges, documentation and desk exclude the deferred input',()=>{
  const news=require('../public/js/whats-new-data.js');
  const contents=['index.html','lang-live.js','basic-ui.js','live-settings.css','../README.md','../public/js/new-badges.js'].map(file=>
    fs.readFileSync(path.join(root,file),'utf8')).join('\n')+JSON.stringify([news.UNRELEASED,news.RELEASES]);
  assert.doesNotMatch(contents,/stage-spout-source|spoutSender\b|spoutViews|spoutAlpha|Warudo|VSeeFace|view-cameras\.js/i);
});
