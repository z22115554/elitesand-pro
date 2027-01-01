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
    if (url.startsWith('/api/song-keys/')) return {ok:true,json:async()=>window.keyResult};
    const g=window.guides[decodeURIComponent(url.split('/').pop())] || {code:'GUIDE_NOT_FOUND'};
    return {ok:!g.code,status:g.code?404:200,json:async()=>g};
  }};`}));
  await page.addInitScript(()=>{
    localStorage.setItem('elitesand.vocal.setup.1','1'); // The first-time steps have their own spec.
    const ok=result=>({ok:true,result});
    const engine={mode:'off',melody:0,harmony:'off',focus:false};
    window.commands=[];
    window.guides={};
    const report=()=>({...engine,following:false,cents:0,latencyMs:engine.mode==='off'?0:35});
    window.electronVocal={async invoke(cmd,args){
      window.commands.push([cmd,args]);
      if (cmd==='open') return ok({channel:'fixture'});
      if (cmd==='list_devices') return ok({inputs:[{id:'wasapi:mic',name:'Mic'}],outputs:[{id:'wasapi:out',name:'Phones',isDefault:true}]});
      if (cmd==='set_tune') { Object.assign(engine,args); return ok(report()); }
      if (cmd==='tune_clock') return ok({...report(),following:args.playing});
      if (cmd==='tune_melody') { if (args.last) engine.melody=args.melody; return ok(report()); }
      if (cmd==='shutdown') Object.assign(engine,{mode:'off',melody:0});
      if (cmd==='status') return ok({state:'running',gate:{},monitor:{state:'stopped'},previewState:'idle',previewTake:false,generation:1,tune:report()});
      if (cmd==='meters') return ok({inputPeakDb:-20,outputPeakDb:-18});
      if (cmd==='bridge_status') return ok({obsBridge:{armed:false,readers:[]}});
      return ok({state:'running'});
    }};
    // OBS is not connected until a test says so.
    const listeners=[], inputs=window.obsInputs=[{id:'a',name:'喇叭',offset:20},{id:'b',name:'直播用',offset:0}];
    window.obsStatus=connected=>{ window.obsUp=connected; for (const fn of listeners) fn({connected}); };
    window.ObsWs={on:(_,fn)=>listeners.push(fn),isConnected:()=>!!window.obsUp,async request(type,data){
      const i=inputs.find(x=>x.id===data?.inputUuid);
      if (type==='GetSourceFilterKindList') return {sourceFilterKinds:[]};
      if (type==='GetInputKindList') return {inputKinds:['elitesand_vocal_bridge_source','wasapi_output_capture']};
      if (type==='GetInputList') return {inputs:inputs.map(x=>({inputUuid:x.id,inputName:x.name,inputKind:'wasapi_output_capture'}))};
      if (type==='GetPersistentData') return {slotValue:window.obsSlot||null};
      if (type==='SetPersistentData') { window.obsSlot=structuredClone(data.slotValue); return {}; }
      if (type==='GetInputMute') return {inputMuted:!!i.muted};
      if (type==='GetInputAudioSyncOffset') return {inputAudioSyncOffset:i.offset};
      if (type==='SetInputAudioSyncOffset') { i.offset=data.inputAudioSyncOffset; return {}; }
      throw Error(type);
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

test('harmony follows a confirmed key and backing focus stays on the audience route',async({page})=>{
  const q=id=>page.locator('#vx-'+id);
  await expect(q('tune-options')).toBeHidden();
  await q('start').click();
  await expect(q('start')).toHaveText('停止引擎');
  await page.locator('[data-tune="heavy"]').click();
  await page.evaluate(()=>{
    window.guides.a=window.guides.b=window.ready;
    window.keyResult={status:'ready',result:{mode:'minor',tonicPc:9,confidence:'high',modulation:false}};
    window.play('a');
  });
  await q('tune-options').click();
  await expect(q('harmony')).toHaveValue('off');
  await expect(q('focus')).not.toBeChecked();
  await q('harmony').selectOption('upper');
  const last=cmd=>page.evaluate(cmd=>window.commands.filter(([c])=>c===cmd).at(-1)?.[1],cmd);
  await expect.poll(()=>last('set_tune')).toMatchObject({mode:'heavy',harmony:'upper'});
  await expect.poll(()=>last('tune_clock')).toMatchObject({majorPc:0,playing:true});
  await q('focus').check();
  await expect(q('tune-extras-note')).toContainText('雙路輸出');
  await expect.poll(()=>last('set_tune')).toMatchObject({focus:true});
  await page.evaluate(()=>{ window.AppShared.getDualAudioState=()=>({enabled:true,active:true}); });
  await q('harmony').selectOption('lower');
  await expect(q('tune-extras-note')).toContainText('只影響觀眾');
  await expect.poll(()=>last('set_tune')).toMatchObject({harmony:'lower'});
  await shot(page,'harmony');
  await page.evaluate(()=>{ window.keyResult.result.modulation=true; window.play('b'); });
  await expect(q('tune-extras-note')).toContainText('調性未確定');
  await expect.poll(()=>last('tune_clock')).toMatchObject({majorPc:-1,melody:2});
  await page.setViewportSize({width:992,height:740});
  await shot(page,'harmony-small');
  await expect(q('harmony')).toBeInViewport();
  await page.locator('[data-tune="off"]').click();
  await expect(q('tune-extras')).toBeHidden();
  await expect.poll(()=>last('set_tune')).toMatchObject({mode:'off',harmony:'off',focus:false});
});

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
  const main=row.locator('.new-badge[data-feature="vocal-tune"]');
  const extras=row.locator('.new-badge[data-feature="vocal-harmony"]');
  await expect(main).toBeVisible();
  await expect(extras).toBeHidden();
  await page.locator('[data-tune="light"]').click();
  await expect(main).toHaveCount(0);
  await expect(extras).toBeVisible();
  await page.locator('#vx-tune-options').click();
  await expect(extras).toHaveCount(0);
  await expect(page.locator('#vx-tune-extras')).toBeVisible();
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

// A simulated OBS: the mixer finds the backing source, shifts it while viewers hear the
// corrected voice, and puts it back. Real OBS behaviour is checked separately.
test('the backing in OBS follows the corrected voice, and only while it is on air',async({page})=>{
  await page.evaluate(()=>{
    window.reader='idle';
    const invoke=window.electronVocal.invoke;
    window.electronVocal.invoke=(cmd,args)=>cmd!=='bridge_status' ? invoke(cmd,args)
      : Promise.resolve({ok:true,result:{obsBridge:{armed:true,deliverable:true,writerOpen:true,rateMismatch:false,
        readers:[{state:window.reader,path:window.reader==='processed'?'processed':'raw',ageMs:10}]}}});
  });
  const q=id=>page.locator('#vx-'+id), offsets=()=>page.evaluate(()=>window.obsInputs.map(i=>i.offset));
  await q('start').click();
  await expect(q('start')).toHaveText('停止引擎');
  await page.locator('[data-tune="light"]').click();
  await expect(q('tune-delay')).toContainText('連上 OBS，聲嶼就會自動對齊');
  await expect(q('tune-source-row')).toBeHidden();
  await shot(page,'5-offline');
  await page.evaluate(()=>window.obsStatus(true));
  await expect(q('tune-delay')).toContainText('請選擇 OBS 用哪個來源收伴奏');
  // This OBS has the old plugin: say so once, keep correction usable, leave one line behind.
  const warning=page.locator('#vx-ask');
  await expect(warning).toBeVisible();
  await expect(warning).toContainText('OBS 外掛需要更新');
  await expect(warning).toContainText('正在直播的話，請下播後再更新');
  await shot(page,'5b-old-plugin');
  await page.locator('#vx-ask-no').click();
  await expect(q('tune-plugin')).toBeVisible();
  await expect(page.locator('[data-tune="light"]')).toHaveAttribute('aria-pressed','true');
  await expect(q('tune-source').locator('option')).toHaveText(['請選擇','喇叭','直播用','都不是']);
  await shot(page,'6-choose');
  await q('tune-source').selectOption('b');
  await expect(q('tune-delay')).toContainText('送到 OBS 後會晚 35 毫秒');
  expect(await offsets()).toEqual([20,0]);
  await page.evaluate(()=>{ window.reader='processed'; });
  await expect.poll(offsets).toEqual([20,35]);
  await expect(q('tune-delay')).toContainText('已把 OBS 的「直播用」一起延後');
  await expect(q('tune-delay')).toContainText('其他聲音也會一起晚');
  await shot(page,'7-aligned');
  for (const width of [700,420]) {
    await page.setViewportSize({width,height:860});
    const box=await page.locator('#vx-tune').evaluate(el=>[el.scrollWidth,el.clientWidth]);
    expect(box[0]).toBeLessThanOrEqual(box[1]+1);
  }
  await shot(page,'8-aligned-420');
  await page.setViewportSize({width:1366,height:860});
  await page.locator('[data-tune="off"]').click();
  await expect.poll(offsets).toEqual([20,0]);
  await expect(q('tune-delay')).toBeHidden();
  await expect(q('tune-plugin')).toBeHidden();
  await page.locator('[data-tune="heavy"]').click();
  await expect(q('tune-plugin')).toBeVisible();
  await expect(warning).toBeHidden();
  expect(await page.pageErrors()).toEqual([]);
});
