'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..','live-stage');

// Exercise the actual operator UI, language layer, venue setting and safety
// latch. Only the GPU, host call interface and VTS feed are simulated.
async function fixture(browser,obs=false){
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 page.setDefaultTimeout(3500);
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8')
   .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,
      tag=>/src="(?:stage-locale|lang-[\w-]+|broadcast-safety|venue-change|live-settings|safety-ui)\.js"/.test(tag)?tag:'')
   .replace('<body data-mode=',obs?'<body data-obs="1" data-mode=':'<body data-mode=');
 await page.route('**/*',route=>{
   const p=new URL(route.request().url()).pathname;
   if(p==='/index.html')return route.fulfill({contentType:'text/html; charset=utf-8',body:html});
   if(/^\/[\w-]+\.(css|js)$/.test(p))return route.fulfill({path:path.join(root,p)});
   return route.abort()
 });
 await page.addInitScript(()=>{
   sessionStorage.setItem('live-stage.setup-in-window','done');
   window.ready=true;window.StageHost={active:true};
   window.audio={paused:true,currentTime:0};window.track={beat:.5,zero:0};
   const listeners=new Set(),state={native:true,busy:false,consent:{vts:false},vts:{},obs:{scenes:[]},stability:{},framing:{}};
   window.calls=[];
   let mode='spout';
   window.PerformerSource={
     getState:()=>({mode}),connectSpout(){mode='spout';calls.push('connect');StageSafety.begin(false)},
     stopInput(){mode='off';calls.push('off')},useDefault(){mode='default';calls.push('demo')}
   };
   window.StageControls={
     getState:()=>state,subscribe(fn){listeners.add(fn);fn(state);return ()=>listeners.delete(fn)},
     fitFullBody(){calls.push('fit')},allowVtsChanges(){calls.push('allow')}
   };
   window.patch=next=>{Object.assign(state,next);for(const fn of listeners)fn(state)};
   window.frame=(foot=.94)=>StageSafety.frame({h:foot-.14,top:.14,foot,x:.5,face:.5,size:'a',found:true,at:performance.now()})
 });
 await page.goto('http://127.0.0.1:17420/index.html?host=1');
 await page.evaluate(()=>{
   for(const [menu,parent] of [['pref-place','basics'],['ldStage','showRack']]){
     const target=document.getElementById(parent);
     target.innerHTML='<div><select id="'+menu+'"></select></div>'
   }
   window.dispatchEvent(new Event('stage-ready'));
   StageSafety.init();StageSafety.begin(false);StageSafety.lost()
 });
 return {page,errors}
}
test('Automatic and Pro share a desk-only recovery latch, reconnect, consent and fallback preferences',{
 skip:process.env.ELITESAND_SKIP_BROWSER_TESTS==='1',timeout:35000
},async()=>{
 const browser=await require('playwright').chromium.launch({
   executablePath:process.env.ELITESAND_TEST_BROWSER||undefined,args:['--disable-gpu','--disable-dev-shm-usage']
 });
 try{
   const {page,errors}=await fixture(browser);
   const at=id=>page.locator('#'+id),click=id=>at(id).click();
   const calls=()=>page.evaluate(()=>calls);
   const shot=async name=>{
     if(!process.env.ELITESAND_STAGE_SAFETY_SHOTS)return;
     fs.mkdirSync(process.env.ELITESAND_STAGE_SAFETY_SHOTS,{recursive:true});
     await page.screenshot({path:path.join(process.env.ELITESAND_STAGE_SAFETY_SHOTS,name+'.png')})
   };
   assert.ok(await at('stageSafetyNotice').isVisible());
   assert.match(await at('stageSafetyNotice').textContent(),/重啟/);
   assert.equal(await page.locator('#pgPicture .stageSafetyStrip').count(),0);
   await shot('missing');
   await page.evaluate(()=>{document.body.dataset.mode='pro';patch({vts:{ready:true}});frame(1)});
   assert.ok(await at('safetyReconnect').isVisible());
   assert.ok(await at('safetyTake').isHidden());
   assert.match(await at('stageSafetyNotice').textContent(),/腳底/);
   assert.deepEqual(await calls(),[]);
   await click('safetyReframe');
   assert.ok(await at('liveConsent').isVisible());
   await click('liveConsentCancel');
   assert.deepEqual(await calls(),[]);
   await page.evaluate(()=>patch({consent:{vts:true},framing:{phase:'retry',canRetry:true}}));
   await click('safetyReframePanel');
   await click('liveConsentApply');
   assert.deepEqual(await calls(),['fit']);
   assert.ok(await at('safetyReconnectPanel').isVisible());
   await at('safetyOptions').locator('summary').click();
   await at('safetyShot').selectOption('beamOnly');
   await at('safetyReturn').selectOption('manual');
   assert.equal(await page.evaluate(()=>StageSafety.getState().shot),'beamOnly');
   await shot('reframe');
   const labels=new Set();
   for(const language of ['zh-TW','en','ja','ko','zh-CN']){
     await page.evaluate(l=>StageLocale.set(l),language);
     labels.add(await at('stageSafetyPanel').textContent());
     assert.ok(await at('livePanel').evaluate(el=>el.scrollWidth<=el.clientWidth+1),language)
   }
   assert.equal(labels.size,5);
   await page.evaluate(()=>{StageLocale.set('zh-TW');patch({framing:{phase:'ready',canRetry:true}})});
   // A prior successful fit cannot certify a newly clipped or missing actor.
   assert.doesNotMatch(await at('vtsFramingStatus').textContent(),/取景完成|角色已入鏡/);
   assert.match(await at('vtsFramingStatus').textContent(),/尚未播出/);
   await click('safetyReconnectPanel');
   assert.deepEqual(await calls(),['fit','connect']);
   await page.evaluate(()=>{window.feed=setInterval(()=>frame(),75)});
   await at('safetyTakePanel').waitFor({state:'visible',timeout:6500});
   await click('liveDone');
   await click('safetyTake');
   await page.evaluate(()=>{clearInterval(feed);frame()});
   assert.ok(await at('stageSafetyNotice').isHidden());
   await page.evaluate(()=>window.dispatchEvent(new CustomEvent('stage-venue-error',{detail:{error:true}})));
   assert.match(await at('stageSafetyNotice').innerText(),/重新開啟導播台/);
   assert.ok(await at('safetyTake').isHidden());
   await page.evaluate(()=>window.dispatchEvent(new CustomEvent('stage-venue-error',{detail:{error:false}})));
   assert.ok(await at('stageSafetyNotice').isHidden());
   await page.evaluate(()=>{
     const menu=document.getElementById('safetyVenue');menu.value='beam';menu.dispatchEvent(new Event('change'))
   });
   assert.equal(await at('ldVenueChange').inputValue(),'beam');
   await page.evaluate(()=>{
     const menu=document.getElementById('ldVenueChange');menu.value='zoom';menu.dispatchEvent(new Event('change'))
   });
   assert.equal(await at('safetyVenue').inputValue(),'zoom');
   await click('liveSettings');
   await click('trialLink');
   await click('liveConsentApply');
   assert.deepEqual(await calls(),['fit','connect','off']);
   await click('trialLink');
   assert.deepEqual(await calls(),['fit','connect','off','connect']);
   await click('safetyDemo');
   await click('liveConsentCancel');
   assert.ok(!(await calls()).includes('demo'));
   await click('safetyDemo');
   await click('liveConsentApply');
   assert.equal((await calls()).at(-1),'demo');
   await click('safetyDemo');
   await click('liveConsentApply');
   assert.equal((await calls()).at(-1),'off');
   assert.ok(await at('safetyReconnectPanel').isVisible());
   assert.deepEqual(errors,[]);
   const output=await fixture(browser,true);
   assert.equal(await output.page.locator('.stageSafetyStrip,#safetyOptions,#ldVenueChange').count(),0);
   assert.deepEqual(output.errors,[])
 }finally{await browser.close()}
});
