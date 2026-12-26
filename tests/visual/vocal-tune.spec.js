'use strict';

const {test,expect}=require('@playwright/test');
const fs=require('node:fs');
const path=require('node:path');

test.use({viewport:{width:1366,height:860}});

// Production markup, catalogs and mixer scripts. The engine, player and guide API are simulated.
test.beforeEach(async({page})=>{
  const html=fs.readFileSync(path.join(__dirname,'../../public/index.html'),'utf8')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,tag=>/src="\/js\/(i18n[.-]|vocal-|new-badges)/.test(tag)?tag:'');
  await page.route('**/panel',route=>route.fulfill({contentType:'text/html',body:html}));
  // As in production, PinAuth is a top-level const: a global name, but not a window property.
  await page.route('**/pin-auth-fixture.js',route=>route.fulfill({contentType:'text/javascript',body:`const PinAuth={async fetchWithPin(url){
    const g=window.guides[decodeURIComponent(url.split('/').pop())] || {code:'GUIDE_NOT_FOUND'};
    return {ok:!g.code,status:g.code?404:200,json:async()=>g};
  }};`}));
  await page.addInitScript(()=>{
    const ok=result=>({ok:true,result});
    const engine={mode:'off',melody:0};
    window.commands=[];
    window.guides={};
    const report=()=>({...engine,following:false,cents:0,latencyMs:engine.mode==='off'?0:35});
    window.electronVocal={async invoke(cmd,args){
      window.commands.push([cmd,args]);
      if (cmd==='open') return ok({channel:'fixture'});
      if (cmd==='list_devices') return ok({inputs:[{id:'wasapi:mic',name:'Mic'}],outputs:[{id:'wasapi:out',name:'Phones',isDefault:true}]});
      if (cmd==='set_tune') { engine.mode=args.mode; return ok(report()); }
      if (cmd==='tune_melody') { if (args.last) engine.melody=args.melody; return ok(report()); }
      if (cmd==='shutdown') Object.assign(engine,{mode:'off',melody:0});
      if (cmd==='status') return ok({state:'running',gate:{},monitor:{state:'stopped'},previewState:'idle',previewTake:false,generation:1,tune:report()});
      if (cmd==='meters') return ok({inputPeakDb:-20,outputPeakDb:-18});
      if (cmd==='bridge_status') return ok({obsBridge:{armed:false,readers:[]}});
      return ok({state:'running'});
    }};
    const born=performance.now();
    const context={get currentTime(){return (performance.now()-born)/1000;}};
    window.player={valid:false,playing:false,track:null};
    window.play=(id,playing=true)=>{
      window.player={valid:true,playing,track:{id,title:id},sourceTime:20,playbackRate:1,pitchShift:0};
      window.VocalScenes.syncWithPlayback(playing,'pause',{id,title:id});
    };
    window.AppShared={showToast(){},isPlaying:()=>window.player.playing,
      getPracticePlaybackSnapshot:()=>({...window.player,audioContext:context,effectiveContextTime:context.currentTime}),
      subscribePracticePlayback:()=>()=>{}};
    window.PracticePrep={async prepare(id){ await window.building; window.guides[id]=window.ready; }};
    window.ready={status:'ready',guide:{contourSeconds:.02,tuning:0,contour:Array.from({length:3000},(_,i)=>[i*.02,60])}};
  });
  await page.goto('/panel');
  await page.addScriptTag({url:'/pin-auth-fixture.js'});
  await page.evaluate(()=>document.getElementById('vocal-open').click());
  await expect(page.locator('#vx-refresh')).toBeEnabled();
  await page.locator('#vx-mic').selectOption('wasapi:mic');
});
const shot=(page,name)=>process.env.VOCAL_TUNE_SHOTS
  ? page.screenshot({path:path.join(process.env.VOCAL_TUNE_SHOTS,name+'.png')}) : null;

test('correction is off by default and names every reason it is not working',async({page})=>{
  const q=id=>page.locator('#vx-'+id), mode=name=>page.locator('[data-tune="'+name+'"]');
  await expect(mode('off')).toHaveAttribute('aria-pressed','true');
  await expect(q('tune-note')).toContainText('只修送給觀眾');
  await shot(page,'1-off');
  await q('start').click();
  await expect(q('start')).toHaveText('停止引擎');
  expect(await page.evaluate(()=>window.commands.filter(([c])=>/tune/.test(c)))).toEqual([]);
  await mode('light').click();
  await expect(mode('light')).toHaveAttribute('aria-pressed','true');
  await expect(q('tune-note')).toContainText('播放歌曲後');
  await expect(q('tune-delay')).toContainText('35 毫秒');

  await page.evaluate(()=>{ window.guides.solo={code:'PRACTICE_VOCALS_REQUIRED'}; window.play('solo'); });
  await expect(q('tune-note')).toContainText('AI 伴奏');
  await expect(q('tune-go')).toHaveText('前往練唱');

  await page.evaluate(()=>{ window.building=new Promise(done=>{ window.finish=done; }); window.play('song'); });
  await expect(q('tune-note')).toContainText('還沒有旋律');
  await shot(page,'2-missing');
  await q('tune-go').click();
  await expect(q('tune-note')).toContainText('正在分析');
  await expect(q('tune-go')).toBeHidden();
  await page.evaluate(()=>window.finish());
  await expect(q('tune-note')).toHaveText('正在跟著這首歌的旋律修音。');
  await shot(page,'3-on');
  const sent=await page.evaluate(()=>window.commands);
  const melody=sent.find(([c])=>c==='tune_melody')[1];
  expect(melody).toEqual({melody:1,runs:[0,6000,6000],first:true,last:true});
  await expect.poll(()=>page.evaluate(()=>window.commands.filter(([c])=>c==='tune_clock').at(-1)[1])).toMatchObject({melody:1,playing:true});

  await q('auto').check();
  await page.locator('#vx-role').selectOption('talk');
  await expect(q('tune-note')).toHaveText('講話中，暫不修音。');
  await page.locator('#vx-role').selectOption('auto');
  await mode('heavy').click();
  await q('start').click();
  await expect(q('tune-note')).toHaveText('啟動引擎後生效。');
  await page.evaluate(()=>{ window.commands.length=0; });
  await q('start').click();
  await expect(q('tune-note')).toHaveText('正在跟著這首歌的旋律修音。');
  // The strength is set before audio starts, so going live never changes its delay.
  const order=await page.evaluate(()=>window.commands.map(([c])=>c));
  expect(order.indexOf('set_tune')).toBeGreaterThan(-1);
  expect(order.indexOf('set_tune')).toBeLessThan(order.indexOf('start'));
  expect(await page.pageErrors()).toEqual([]);
});

test('the row fits narrow windows and every language, and its NEW dot is reachable from the mixer button',async({page})=>{
  const row=page.locator('#vx-tune');
  await expect(row.locator('.new-badge')).toHaveCount(1);
  await page.locator('[data-tune="light"]').click();
  await expect(row.locator('.new-badge')).toHaveCount(0);
  await page.locator('#vx-start').click();
  await page.evaluate(()=>window.play('song'));
  await expect(page.locator('#vx-tune-go')).toBeVisible();
  for (const locale of ['en','ja','ko','zh-CN','zh-TW']) {
    await page.evaluate(value=>{
      const pick=document.querySelector('[data-i18n-locale]');
      pick.value=value;
      pick.dispatchEvent(new Event('change',{bubbles:true}));
    },locale);
    for (const width of [1366,700,420]) {
      await page.setViewportSize({width,height:860});
      const box=await row.evaluate(el=>({scroll:el.scrollWidth,client:el.clientWidth,
        spill:[...el.querySelectorAll('button:not([hidden])')].filter(b=>b.getBoundingClientRect().right>el.getBoundingClientRect().right+1).length}));
      expect(box.scroll,locale+' '+width).toBeLessThanOrEqual(box.client+1);
      expect(box.spill,locale+' '+width).toBe(0);
    }
    if (locale==='en' || locale==='ko') expect(await row.innerText()).not.toMatch(/\p{Script=Han}/u);
    if (locale==='en') await shot(page,'4-en-420');
  }
});
