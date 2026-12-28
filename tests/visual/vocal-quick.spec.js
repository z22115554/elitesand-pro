'use strict';

const {test,expect} = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
test.use({viewport:{width:1366,height:768}});

// Keep the production markup, styles, event handlers and polling. The fixture owns
// only the device boundary. Tests finish a capture explicitly instead of sleeping.
test.beforeEach(async ({page})=>{
  const html=fs.readFileSync(path.join(__dirname,'../../public/index.html'),'utf8')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,tag=>/src="\/js\/(i18n[.-]|vocal-|new-badges)/.test(tag)?tag:'');
  await page.route('**/panel',route=>route.fulfill({contentType:'text/html',body:html}));
  await page.addInitScript(()=>{
    localStorage.setItem('elitesand.vocal.setup.1','1'); // The first-time steps have their own spec.
    const f=window.fixture={actions:[],armed:false,monitor:false,failPlayback:false};
    const status=f.status={state:'stopped',generation:1,gate:{},devices:{input:'wasapi:mic'},
      previewState:'idle',previewSeconds:5,previewTake:false,previewLoop:false,previewUpdating:false};
    const ok=(result={})=>({ok:true,result});
    window.electronVocal={async invoke(cmd,args={}){
      switch (cmd) {
        case 'open': return ok({channel:'fixture'});
        case 'list_devices': return ok({inputs:[{id:'wasapi:mic',name:'合成輸入'}],outputs:[
          {id:'wasapi:phones',name:'耳機',isDefault:true},{id:'wasapi:other',name:'備用耳機'}]});
        case 'status': return ok({...status,monitor:{state:f.monitor?'running':'stopped'}});
        case 'meters': return ok({inputPeakDb:-14,outputPeakDb:-12,inputClipSamples:0});
        case 'health': return ok({xruns:{total:0},drift:{estimatePpm:0}});
        case 'bridge_status': return ok({obsBridge:{armed:f.armed,writerOpen:true,sampleRate:48000,
          readers:[{pid:91,state:f.armed?'processed':'idle',path:f.armed?'processed':'raw',underruns:0,failovers:0}]}});
      }
      f.actions.push({cmd,args});
      switch (cmd) {
        case 'start': status.state='running'; break;
        case 'start_monitor': f.monitor=true; break;
        case 'stop_monitor': f.monitor=false; break;
        case 'bridge_arm': f.armed=true; break;
        case 'bridge_disarm': f.armed=false; break;
        case 'start_preview': status.previewState='recording'; status.previewTake=false; break;
        case 'stop_preview_input': status.state='stopped'; break;
        case 'replay_preview':
          if (f.failPlayback) return {ok:false,error:{code:'playback_error',message:'無法開啟試聽輸出'}};
          status.previewState='playing';
          status.previewLoop=!!args.loop;
          break;
        case 'update_preview':
          if (typeof args.loop==='boolean') status.previewLoop=args.loop;
          break;
        case 'shutdown': case 'clear_preview': case 'stop_preview':
          if (cmd==='shutdown') {f.monitor=f.armed=false; status.state='stopped';}
          if (cmd!=='stop_preview') status.previewTake=false;
          status.previewState='idle';
          status.previewLoop=false;
          break;
      }
      return ok();
    }};
  });
  await page.goto('/panel');
  await expect(page).toHaveURL(/\/panel$/);
  await expect(page).toHaveTitle(/聲嶼/);
  await page.locator('[data-prep-panel="audio"] summary').first().click();
  await page.locator('#vocal-open').click();
  await expect(page.locator('#vx-refresh')).toBeEnabled();
  await page.locator('#vx-mic').selectOption('wasapi:mic');
  await page.locator('#vx-mode-quick').click();
});

test.afterEach(async ({page})=>{
  expect(await page.pageErrors()).toEqual([]);
  const log=await page.consoleMessages();
  const issues=log.filter(m=>['warning','error'].includes(m.type())).map(m=>m.text());
  if (issues.length) await test.info().attach('console',{body:issues.join('\n'),contentType:'text/plain'});
});

const controls=page=>id=>page.locator('#vx-'+id);
const shot=(page,name)=>process.env.VOCAL_SETUP_SHOTS
  ? page.screenshot({path:path.join(process.env.VOCAL_SETUP_SHOTS,name+'.png')}) : null;
const count=page=>page.locator('#vocal-desk :is(button,select,input,summary):visible').count();
const recorded=async(page,q)=>{
  await q('take').click();
  await expect(q('take')).toHaveText('取消錄音');
  await page.evaluate(()=>Object.assign(fixture.status,{previewState:'idle',previewTake:true}));
  await expect(q('play-live')).toBeVisible();
};

test('quick shows tones, correction, level, a test take and sending, without scrolling',async({page})=>{
  const q=controls(page);
  await q('start').click();
  await expect(q('arm')).toBeVisible();
  const n=await count(page);
  console.log('quick controls',n);
  expect(n).toBeLessThanOrEqual(28);
  for (const id of ['save','update','remove','import','export','song','undo','redo','reset','dry','slots','refresh','talk','sing','user','knobs'])
    await expect(q(id),id).toBeHidden();
  await shot(page,'q1-quick');
  const box=await page.locator('#vocal-desk .vx-scroll').evaluate(e=>[e.scrollHeight,e.clientHeight]);
  expect(box[0]).toBeLessThanOrEqual(box[1]+1);
  await shot(page,'q1-quick');
  await page.locator('#vx-stock [data-id="ballad"]').click();
  await expect(q('follow')).toContainText('抒情慢歌');
  await expect(q('undo')).toBeVisible(); // Only once there is something to take back.
  await q('undo').click();
  await expect(q('follow')).toContainText('流行歌');
  await q('auto').check();
  await expect(q('talk')).toBeVisible();
  await expect(q('stock')).toBeHidden(); // Two pickers for one tone is what made this confusing.
  await page.waitForTimeout(250);
  await shot(page,'q2-auto');
});

test('a test take in quick can try other tones and one button puts the chosen one on air',async({page})=>{
  const q=controls(page);
  await recorded(page,q);
  for (const id of ['play-a','play-b','pick-a','destination','exit-edit']) await expect(q(id),id).toBeHidden();
  await expect(q('use')).toBeDisabled();
  await q('play-live').click();
  await page.locator('#vx-stock [data-id="rock"]').click();
  await expect(q('follow')).toHaveText('全域 · 流行歌');
  await expect(q('draft')).toContainText('還沒變');
  await expect(q('use')).toHaveText('就用這個音色');
  await page.waitForTimeout(250);
  await shot(page,'q3-take');
  await q('use').click();
  await expect(q('follow')).toHaveText('全域 · 搖滾');
  await q('clear').click();
  await expect(q('slots')).toBeHidden();
  // While roles follow the song the same button names where the tone goes.
  await q('auto').check();
  await expect(q('follow')).toContainText('講話');
  await recorded(page,q);
  await page.locator('#vx-stock [data-id="radio"]').click();
  await expect(q('use')).toHaveText('套用到講話');
  await q('use').click();
  await expect(q('follow')).toHaveText('講話 · 電台主持');
  await q('clear').click();
  await expect(q('talk')).toHaveValue('stock:radio');
  // A song with its own tone keeps the explicit choice of destination.
  await page.evaluate(()=>{
    VocalScenes.syncWithPlayback(true,'play',{id:'one',title:'歌曲一'});
  });
  await expect(q('follow')).toContainText('演唱');
  await q('mode-simple').click();
  await q('bind').click();
  await q('mode-quick').click();
  await recorded(page,q);
  await expect(q('destination')).toBeVisible();
});

test('switching into quick never strands an edit, bypass, monitoring or saved presets',async({page})=>{
  const q=controls(page);
  await q('mode-simple').click();
  await q('start').click();
  await q('save').click();
  await q('label').fill('我的主歌');
  await q('ok').click();
  await q('dry').click();
  await q('mode-quick').click();
  await expect(q('user')).toBeVisible();
  await expect(q('dry')).toHaveText('恢復效果');
  await q('dry').click();
  await expect(q('dry')).toBeHidden();
  await q('mode-simple').click();
  await q('slot-a').click();
  await q('mode-quick').click();
  await expect(q('pick-a')).toBeVisible();
  await q('exit-edit').click();
  await expect(q('slots')).toBeHidden();
  await q('monitor').locator('summary').click();
  await q('out').selectOption('wasapi:phones');
  await expect(q('listen')).toBeEnabled();
  await q('cal').click();
  await expect(q('cal')).toHaveText('取消校準');
  await q('cal').click();
});

test('quick fits its columns in every language and narrow windows',async({page})=>{
  const q=controls(page);
  await q('start').click();
  for (const locale of ['en','ja','ko','zh-CN','zh-TW']) {
    await page.evaluate(value=>{
      const pick=document.querySelector('[data-i18n-locale]');
      pick.value=value;
      pick.dispatchEvent(new Event('change',{bubbles:true}));
    },locale);
    for (const auto of [false,true]) {
      await q('auto').setChecked(auto);
      for (const width of [1366,720,420]) {
        await page.setViewportSize({width,height:768});
        const over=await page.locator('#vocal-desk').evaluate(desk=>{
          const s=desk.querySelector('.vx-scroll'), bad=[];
          if (s.scrollWidth>s.clientWidth+1) bad.push('scroll');
          for (const e of desk.querySelectorAll('button,select,h3,strong')) {
            if (!e.checkVisibility()) continue;
            const r=e.getBoundingClientRect(), d=desk.getBoundingClientRect();
            if (r.right>d.right+1 || (e.tagName!=='SELECT' && e.scrollWidth>e.clientWidth+1)) bad.push(e.id||e.dataset.id||e.textContent);
          }
          return bad;
        });
        expect(over,[locale,auto,width].join(' ')).toEqual([]);
        if (!auto && ((locale==='en' && width===1366) || (locale==='zh-TW' && width===420))) await shot(page,'q4-'+locale+'-'+width);
      }
    }
    await page.setViewportSize({width:1366,height:768});
  }
});
