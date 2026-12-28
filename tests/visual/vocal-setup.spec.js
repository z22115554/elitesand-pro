'use strict';

const {test,expect}=require('@playwright/test');
const fs=require('node:fs');
const path=require('node:path');

test.use({viewport:{width:1366,height:768}});

// Production markup, catalogs and mixer scripts. Engine, installer and OBS are simulated.
test.beforeEach(async({page})=>{
  const html=fs.readFileSync(path.join(__dirname,'../../public/index.html'),'utf8')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,tag=>/src="\/js\/(i18n[.-]|vocal-|new-badges)/.test(tag)?tag:'');
  await page.route('**/panel',route=>route.fulfill({contentType:'text/html',body:html}));
  await page.addInitScript(()=>{
    const ok=(result={})=>({ok:true,result});
    const f=window.fixture={plugin:'absent',obs:false,wired:false,armed:false,onAir:false,peak:-90,tune:'off',installs:0,sent:[],
      multi:true,scene:'a',live:false,adds:[],scenes:[{id:'b',name:'開場雜談',state:'off',voice:true},{id:'a',name:'週末歌回',state:'off',voice:true},
        {id:'c',name:'遊戲',state:'off',voice:false},{id:'d',name:'合唱來賓',state:'off',voice:true}]};
    const mark=id=>{ f.scenes.find(s=>s.id===id).state='on'; };
    const tune=()=>({mode:f.tune,melody:0,following:false,cents:0,latencyMs:f.tune==='off'?0:35});
    window.electronVocal={async invoke(cmd,args){
      f.sent.push(cmd);
      const here=f.scenes.find(s=>s.id===f.scene), voice=f.scenes.some(s=>s.state!=='off');
      switch(cmd){
        case 'open': return ok({channel:'fixture'});
        case 'list_devices': return ok({inputs:[{id:'wasapi:mic',name:'直播麥克風'},{id:'wasapi:spare',name:'備用麥克風'}],
          outputs:[{id:'wasapi:out',name:'耳機',isDefault:true}]});
        case 'obs_guide': return ok({channel:'fixture',installer:true,pluginState:f.plugin});
        case 'install_obs_plugin': f.installs++; if (f.obs) return ok({pluginState:'obs_open'}); f.plugin='installed'; return ok({pluginState:'installed'});
        case 'check_obs_scene': return ok(f.obs && f.plugin!=='absent'
          ? {code:'ready',scene:here.name,target:'s-'+f.scene,live:f.live,outputs:f.live?['stream']:[],rate:48000,
            bridge:!f.wired?'missing':here.state==='on'||(!f.multi&&f.scene==='a')?'ok':'inactive',...(f.multi?{multi:true,here:here.state}:{}),places:f.scenes.filter(s=>s.state==='on').length,trackOk:f.wired,
            streamTrack:1,backup:f.wired?'signal':'none',backupLevelDb:-20,backupDevice:f.wired?'wasapi:mic':'',canRestore:f.wired}
          : {code:'offline'});
        case 'setup_obs_scene': f.wired=true; f.request=args; mark(f.scene); return ok({code:'linked'});
        case 'list_obs_scenes': return ok({code:'ready',target:'s-'+f.scene,scenes:f.scenes.map(s=>({...s,current:s.id===f.scene}))});
        case 'add_obs_scenes': {
          if (f.live && !args.allowLive) return ok({code:'live',outputs:['stream']});
          f.adds.push(args);
          const free=args.scenes.filter(id=>id!=='d');
          free.forEach(mark);
          return ok({code:'added',added:free.length,skipped:args.scenes.includes('d')?['合唱來賓']:[]});
        }
        case 'restore_obs_scene': f.wired=false; for (const s of f.scenes) s.state='off'; return ok({code:'restored'});
        case 'set_tune': f.tune=args.mode; return ok(tune());
        case 'bridge_arm': f.armed=true; return ok();
        case 'bridge_disarm': case 'shutdown': f.armed=f.onAir=false; return ok();
        case 'status': return ok({state:'running',gate:{},monitor:{state:'stopped'},previewState:'idle',previewTake:false,generation:1,
          tune:tune(),devices:{input:'wasapi:mic'},fx:{chainBypass:false},exclusive:{active:false}});
        case 'meters': return ok({inputPeakDb:f.peak,outputPeakDb:f.peak});
        case 'health': return ok({xruns:{total:0},drift:{estimatePpm:0}});
        case 'bridge_status': return ok({obsBridge:{armed:f.armed,writerOpen:true,deliverable:true,sampleRate:48000,rateMismatch:false,
          readers:f.wired?[{pid:7,state:f.onAir?'processed':f.armed?'waiting_quiet':'idle',path:f.onAir?'processed':'raw',ageMs:9,underruns:0,failovers:0}]:[]}});
      }
      return ok({state:'running'});
    }};
  });
  await page.goto('/panel');
});
const q=(page,id)=>page.locator('#vx-'+id);
const enter=page=>page.evaluate(()=>document.getElementById('vocal-open').click());
const shot=(page,name)=>process.env.VOCAL_SETUP_SHOTS
  ? page.screenshot({path:path.join(process.env.VOCAL_SETUP_SHOTS,name+'.png')}) : null;

test('a newcomer goes from no plugin to viewers hearing the mix with one main button',async({page})=>{
  const go=q(page,'step-go'), text=q(page,'step-text'), count=q(page,'step-count');
  await enter(page);
  await expect(count).toHaveText('第 1 步，共 4 步');
  await expect(q(page,'mic')).toBeHidden(); // The full mixer waits behind the steps.
  await expect(go).toBeEnabled();
  await expect(go).toHaveText('安裝外掛');
  await shot(page,'1-plugin');
  await go.click();

  await expect(count).toHaveText('第 2 步，共 4 步');
  await expect(go).toBeDisabled();
  await q(page,'step-mic').selectOption('wasapi:mic');
  await q(page,'step-tone').selectOption('ballad');
  await go.click();
  await expect(go).toHaveText('下一步');
  await expect(go).toBeDisabled();
  await expect(text).toContainText('還沒收到聲音',{timeout:9000});
  await page.evaluate(()=>{ window.fixture.peak=-18; });
  await expect(text).toHaveText('收到聲音了。');
  await shot(page,'2-voice');
  await go.click();

  await expect(count).toHaveText('第 3 步，共 4 步');
  await expect(text).toContainText('請打開 OBS');
  await expect(go).toBeDisabled();
  await page.evaluate(()=>{ window.fixture.obs=true; });
  await expect(text).toContainText('找到場景「週末歌回」');
  const pick=q(page,'scenes-list').locator('label');
  await expect(pick).toHaveCount(4);
  await expect(pick.nth(0)).toContainText('週末歌回');
  await expect(pick.nth(0).locator('input')).toBeDisabled();
  // Only scenes that have a mic today are suggested.
  expect(await pick.locator('input').evaluateAll(list=>list.map(el=>el.checked))).toEqual([true,true,false,true]);
  await shot(page,'3-obs');
  expect(await page.evaluate(()=>window.fixture.sent.includes('setup_obs_scene'))).toBe(false);
  await go.click();

  await expect(count).toHaveText('第 4 步，共 4 步');
  expect(await page.evaluate(()=>window.fixture.request)).toMatchObject({input:'wasapi:mic',backup:'wasapi:mic',exclusive:false,target:'s-a'});
  // The scenes ticked in the same step were added with it. One already had another mic.
  expect(await page.evaluate(()=>window.fixture.adds)).toEqual([{target:'s-a',scenes:['b','d']}]);
  await expect(q(page,'step-said-obs')).toContainText('已加到 2 個 OBS 場景');
  await expect(q(page,'step-said-obs')).toContainText('沒有加到「合唱來賓」');
  await expect(q(page,'scenes')).toBeHidden();
  await expect(go).toBeEnabled();
  await shot(page,'4-send');
  await go.click();
  await expect(go).toBeDisabled();
  await expect(text).toContainText('請先停一下不要出聲');
  await page.evaluate(()=>{ window.fixture.onAir=true; });
  await expect(go).toHaveText('完成');
  await shot(page,'5-done');
  await go.click();

  await expect(q(page,'guide')).toBeHidden();
  await expect(q(page,'mic')).toBeVisible();
  await expect(q(page,'mode-quick')).toHaveAttribute('aria-pressed','true');
  await expect(q(page,'next')).toBeHidden();
  await expect(q(page,'notice')).toHaveText('觀眾現在聽到的是混音。');
  console.log('quick controls',await page.locator('#vocal-desk :is(button,select,input):visible').count());
  await shot(page,'6-mixer');
  await q(page,'close').click();
  await enter(page);
  await expect(q(page,'guide')).toBeHidden();
  expect(await page.pageErrors()).toEqual([]);
});

test('skipping explains what is missing, and the check can bring the steps back',async({page})=>{
  await enter(page);
  await q(page,'step-skip').click();
  await expect(q(page,'mic')).toBeVisible();
  await q(page,'mic').selectOption('wasapi:mic');
  await q(page,'start').click();
  await expect(q(page,'next')).toContainText('OBS 還沒裝聲嶼外掛');
  await expect(q(page,'arm')).toBeDisabled();
  await shot(page,'7-next');
  await q(page,'next-go').click();
  await expect(q(page,'step-go')).toHaveText('安裝外掛');
  await q(page,'step-alt').click();
  await expect(q(page,'manual')).toHaveAttribute('open','');
  await expect(q(page,'steps')).toBeHidden();
  await q(page,'again').click();
  await expect(q(page,'steps')).toBeVisible();
  await page.keyboard.press('Escape');
  await q(page,'how').click();
  await expect(q(page,'steps')).toBeHidden();
  await q(page,'flow').locator('summary').click();
  await q(page,'trouble').locator('summary').click();
  await q(page,'trouble').scrollIntoViewIfNeeded();
  await shot(page,'8-help');
  expect(await page.pageErrors()).toEqual([]);
});

test('someone already wired to OBS goes straight to the mixer; an old plugin is raised when correction is used',async({page})=>{
  await page.evaluate(()=>Object.assign(window.fixture,{plugin:'different',obs:true,wired:true,multi:false,peak:-18}));
  await enter(page);
  await expect(q(page,'guide')).toBeHidden();
  await expect(q(page,'mic')).toBeVisible();
  await expect(q(page,'mode-simple')).toHaveAttribute('aria-pressed','true');
  await page.locator('[data-tune="light"]').click();
  await expect(q(page,'ask')).toContainText('OBS 外掛需要更新');
  await shot(page,'9-warning');
  await q(page,'ask-yes').click();
  // OBS is still open, so nothing is installed over it.
  await expect(q(page,'step-text')).toContainText('舊版外掛');
  await q(page,'step-go').click();
  await expect(q(page,'step-text')).toContainText('OBS 還開著');
  expect(await page.evaluate(()=>window.fixture.installs)).toBe(0);
  await shot(page,'10-close-obs');
  await page.evaluate(()=>{ window.fixture.obs=false; });
  await expect(q(page,'step-text')).toContainText('再按更新');
  await q(page,'step-go').click();
  await expect(q(page,'step-count')).toHaveText('第 2 步，共 4 步');
  await q(page,'step-skip').click();
  await expect(q(page,'tune-plugin')).toBeHidden();
  await page.locator('[data-tune="off"]').click();
  await page.locator('[data-tune="heavy"]').click();
  await expect(q(page,'ask')).toBeHidden();
  expect(await page.pageErrors()).toEqual([]);
});

test('a scene without the voice is named in the mixer and fixed with one click, and undo clears every scene',async({page})=>{
  await page.evaluate(()=>{ Object.assign(window.fixture,{plugin:'installed',obs:true,wired:true,onAir:true,armed:true,peak:-18}); window.fixture.scenes[1].state='on'; });
  await enter(page);
  await expect(q(page,'guide')).toBeHidden();
  await q(page,'mic').selectOption('wasapi:mic');
  await q(page,'start').click();
  await expect(q(page,'state')).toHaveText('處理中');
  await expect(q(page,'next')).toBeHidden();
  await page.evaluate(()=>{ document.getElementById('vx-notice').textContent='觀眾現在聽到的是混音。'; });
  // Viewers of this scene hear the original mic, whatever the engine is doing.
  await page.evaluate(()=>{ window.fixture.scene='c'; window.fixture.live=true; });
  await expect(q(page,'next')).toContainText('場景「遊戲」還沒加聲嶼人聲');
  await expect(q(page,'state')).toHaveText('這個場景沒有混音');
  await expect(q(page,'notice')).toHaveText('');
  await shot(page,'12-scene');
  await q(page,'next-go').click();
  await expect(q(page,'ask')).toContainText('OBS 正在直播');
  await q(page,'ask-no').click();
  expect(await page.evaluate(()=>window.fixture.adds)).toEqual([]);
  await q(page,'next-go').click();
  await q(page,'ask-yes').click();
  await expect(q(page,'next')).toBeHidden();
  expect(await page.evaluate(()=>window.fixture.adds)).toEqual([{target:'s-c',scenes:['c'],allowLive:true}]);
  await expect(q(page,'state')).toHaveText('處理中');
  await expect(q(page,'notice')).toHaveText('已加到 1 個場景。');
  // Switched off in OBS by the user: explain, never switch it back on.
  await page.evaluate(()=>{ window.fixture.scenes[2].state='hidden'; });
  await expect(q(page,'next')).toContainText('被關掉了');
  await expect(q(page,'next-go')).toBeHidden();
  await page.evaluate(()=>{ window.fixture.scene='a'; window.fixture.live=false; });
  await expect(q(page,'next')).toBeHidden();

  // The check offers the scenes that are still missing.
  // With the mixer closed, the button in the panel keeps following the scene.
  const button=page.locator('#vocal-open');
  await q(page,'close').click();
  await page.evaluate(()=>{ window.fixture.scene='b'; });
  await expect(button).toContainText('這個場景沒有混音');
  await page.evaluate(()=>{ window.fixture.scene='a'; });
  await expect(button).toContainText('處理中');
  await enter(page);

  await q(page,'how').click();
  const rows=q(page,'scenes-list').locator('label');
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(2)).toContainText('在 OBS 裡被關掉');
  await rows.nth(3).click();
  await expect(q(page,'wire')).toHaveText('加到勾選的場景');
  await q(page,'scenes').scrollIntoViewIfNeeded();
  await shot(page,'13-check');
  await q(page,'wire').click();
  await expect(q(page,'wire-note')).toContainText('已加到 1 個場景。');
  await expect(rows.nth(1)).toContainText('已加入');
  await expect(q(page,'wire')).toBeDisabled(); // Unticked, so nothing is left to add.

  // One undo, from whichever scene, clears them all.
  await q(page,'guide-close').click();
  await q(page,'arm').click();
  await page.evaluate(()=>{ window.fixture.scene='c'; window.fixture.scenes[2].state='off'; });
  await q(page,'how').click();
  await expect(q(page,'wire-note')).toContainText('場景「遊戲」還沒加聲嶼人聲');
  await expect(q(page,'restore-note')).toContainText('從所有場景移除');
  await q(page,'restore').click();
  await expect(q(page,'restore')).toBeHidden();
  expect(await page.evaluate(()=>window.fixture.scenes.map(s=>s.state))).toEqual(['off','off','off','off']);
  expect(await page.pageErrors()).toEqual([]);
});

test('with an older plugin the mixer still says when a scene lacks the voice, and offers the update',async({page})=>{
  await page.evaluate(()=>Object.assign(window.fixture,{plugin:'different',obs:true,wired:true,multi:false,onAir:true,armed:true,peak:-18}));
  await enter(page);
  await q(page,'mic').selectOption('wasapi:mic');
  await q(page,'start').click();
  await expect(q(page,'state')).toHaveText('處理中');
  await page.evaluate(()=>{ window.fixture.scene='c'; });
  await expect(q(page,'next')).toContainText('更新外掛後');
  await expect(q(page,'state')).toHaveText('這個場景沒有混音');
  await q(page,'next-go').click();
  await expect(q(page,'step-text')).toContainText('舊版外掛');
  expect(await page.evaluate(()=>window.fixture.adds.length)).toBe(0);
  expect(await page.pageErrors()).toEqual([]);
});

test('thirty long scene names stay readable at 420 px in every language',async({page})=>{
  await page.evaluate(()=>{ Object.assign(window.fixture,{plugin:'installed',obs:true,wired:true,peak:-18}); window.fixture.scenes=Array.from({length:30},(_,i)=>
    ({id:i?'s'+i:'a',name:(i?'Scene '+i+' ':'Main ')+'with_a_very_long_unbroken_name_'.repeat(2),state:i?'off':'on',voice:i%2===0})); });
  await enter(page);
  await q(page,'how').click();
  await expect(q(page,'scenes-list').locator('label')).toHaveCount(30);
  await page.setViewportSize({width:420,height:768});
  for (const locale of ['ja','ko','zh-CN','zh-TW','en']) {
    await page.evaluate(value=>{ const pick=document.querySelector('[data-i18n-locale]'); pick.value=value; pick.dispatchEvent(new Event('change',{bubbles:true})); },locale);
    await page.waitForTimeout(200);
    const box=await q(page,'scenes-list').evaluate(el=>[el.scrollWidth-el.clientWidth,el.clientHeight,el.scrollHeight]);
    expect(box[0],locale).toBeLessThanOrEqual(1);
    expect(box[2]).toBeGreaterThan(box[1]); // It scrolls instead of pushing the button away.
    if (locale==='en' || locale==='ko') expect(await q(page,'scenes').innerText()).not.toMatch(/\p{Script=Han}/u);
  }
  await q(page,'wire').scrollIntoViewIfNeeded();
  await shot(page,'14-narrow');
  expect(await page.pageErrors()).toEqual([]);
});

test('steps and reminders fit narrow windows in every language',async({page})=>{
  await enter(page);
  await expect(q(page,'step-go')).toBeEnabled();
  for (const locale of ['en','ja','ko','zh-CN','zh-TW']) {
    await page.evaluate(value=>{
      const pick=document.querySelector('[data-i18n-locale]');
      pick.value=value;
      pick.dispatchEvent(new Event('change',{bubbles:true}));
    },locale);
    for (const width of [1366,420]) {
      await page.setViewportSize({width,height:768});
      await page.waitForTimeout(250);
      const box=await q(page,'guide').evaluate(el=>[el.scrollWidth,el.clientWidth]);
      expect(box[0],locale+' '+width).toBeLessThanOrEqual(box[1]+1);
    }
    const said=await q(page,'guide').innerText();
    if (locale==='en' || locale==='ko') expect(said).not.toMatch(/\p{Script=Han}/u);
    if (locale==='en') await shot(page,'11-en-420');
  }
  expect(await page.pageErrors()).toEqual([]);
});
