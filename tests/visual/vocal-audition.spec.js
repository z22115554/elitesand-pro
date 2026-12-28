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
      if (cmd!=='check_obs_scene') f.actions.push({cmd,args}); // Reads which OBS scene is on air. Changes nothing.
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
});

test.afterEach(async ({page})=>{
  expect(await page.pageErrors()).toEqual([]);
  const log=await page.consoleMessages();
  const issues=log.filter(m=>['warning','error'].includes(m.type())).map(m=>m.text());
  if (issues.length) await test.info().attach('console',{body:issues.join('\n'),contentType:'text/plain'});
});

const controls=page=>id=>page.locator('#vx-'+id);
const actions=page=>page.evaluate(()=>fixture.actions.map(a=>a.cmd));
const lastArgs=(page,cmd)=>page.evaluate(cmd=>fixture.actions.findLast(a=>a.cmd===cmd)?.args,cmd);
async function record(page) {
  const q=controls(page);
  await q('take').click();
  expect(await lastArgs(page,'start_preview')).toEqual({retain:true});
  await expect.poll(()=>page.evaluate(()=>fixture.status.previewState)).toBe('recording');
  await page.evaluate(()=>Object.assign(fixture.status,{previewState:'idle',previewTake:true}));
  await expect(q('play-live')).toBeVisible();
  await expect(q('play-live')).toBeEnabled();
}
async function screenshot(page,name) {
  const section=page.locator('#vx-audition');
  await section.scrollIntoViewIfNeeded();
  await page.screenshot({path:test.info().outputPath(name+'.png')});
  expect(await section.evaluate(e=>e.scrollWidth<=e.clientWidth)).toBe(true);
}

test('changing language during preview leaves monitoring, OBS and the dry take alone',async({page})=>{
  const q=controls(page);
  await q('start').click();
  await q('monitor').locator('summary').click();
  await q('out').selectOption('wasapi:phones');
  await q('listen').click();
  await q('arm').click();
  await record(page);
  await q('loop').check();
  await q('play-raw').click();
  await expect(q('state')).toHaveText('處理中');
  const before=await actions(page);
  for (const locale of ['en','ja','ko','zh-CN','zh-TW']) {
    const labels=await page.evaluate(locale=>{
      I18n.setLocale(locale,{persist:false});
      return ['mix.active','mix.stopPlay','scene.fallback'].map(k=>I18n.t('vocal.'+k));
    },locale);
    await expect(q('state')).toHaveText(labels[0]);
    await expect(q('take')).toHaveText(labels[1]);
    await expect(q('arm')).toHaveText(labels[2]);
    await expect(q('play-raw')).toHaveAttribute('aria-pressed','true');
    await expect(q('loop')).toBeChecked();
    expect(await page.evaluate(()=>fixture.monitor && fixture.armed && fixture.status.previewTake)).toBe(true);
  }
  expect(await actions(page)).toEqual(before);
});

test('a slow render finishes before the latest slider or preset update gets sent',async({page})=>{
  const q=controls(page);
  await record(page);
  await q('loop').check();
  await page.evaluate(()=>{ fixture.status.previewUpdating=true; });
  await q('play-live').click();
  await q('stock').locator('[data-id="rock"]').click();
  await q('range-tone').press('ArrowRight');
  await q('stock').locator('[data-id="dream"]').click();
  await expect(q('name')).toHaveText('空靈夢幻');
  expect(await actions(page)).not.toContain('update_preview');
  await page.evaluate(()=>{ fixture.status.previewUpdating=false; });
  await expect.poll(async()=>(await lastArgs(page,'update_preview'))?.preset?.name).toBe('空靈夢幻');
  expect((await actions(page)).filter(k=>k==='update_preview')).toHaveLength(1);
  expect((await actions(page)).filter(k=>k==='replay_preview')).toHaveLength(1);
  await q('clear').click();
  await expect(q('play-live')).toBeHidden();
});

test('one recording entry, cancel, release the temporary mic, and wait for a playback choice',async({page})=>{
  const q=controls(page);
  await expect(q('preview')).toHaveCount(0);
  await expect(q('take')).toHaveText('錄音試聽 5 秒');
  await expect(q('audition').locator('button:visible')).toHaveCount(1);
  for (const id of ['play-raw','play-live','play-a','play-b','loop','clear']) await expect(q(id)).toBeHidden();
  await screenshot(page,'before');
  await q('take').click();
  await expect(q('take')).toHaveText(/取消|停止/);
  await q('take').click();
  await expect(q('take')).toHaveText('錄音試聽 5 秒');
  await expect(q('play-live')).toBeHidden();
  await record(page);
  await expect(q('state')).toContainText('麥克風已釋放');
  for (const id of ['play-raw','play-live','play-a','play-b','loop','clear']) await expect(q(id)).toBeVisible();
  const calls=await actions(page);
  expect(calls).toContain('stop_preview_input');
  expect(calls).not.toContain('replay_preview');
  expect(calls).not.toContain('start_monitor');
  await screenshot(page,'ready');
  await q('play-raw').click();
  const raw=await lastArgs(page,'replay_preview');
  expect(raw.output).toBe('wasapi:phones');
  expect(raw.preset).toBeUndefined();
  await q('take').click();
  await expect(q('take')).toHaveText(/重錄|重新錄/);
  await record(page);
  expect((await actions(page)).filter(c=>c==='start_preview')).toHaveLength(3);
  await q('clear').click();
  await expect(q('play-raw')).toBeHidden();
  await expect(q('mic')).toBeEnabled();
});

test('an unassigned trial can be compared with the live tone without overwriting saved A or B',async({page})=>{
  const q=controls(page);
  await q('pick-a').selectOption('stock:radio');
  await q('pick-b').selectOption('stock:rock');
  await q('exit-edit').click();
  await record(page);
  const before=await page.evaluate(()=>VocalScenes.choices());
  await q('play-live').click();
  expect((await lastArgs(page,'replay_preview')).preset.name).toBe('流行歌');
  await q('stock').locator('[data-id="dream"]').click();
  await expect.poll(async()=>(await lastArgs(page,'update_preview'))?.preset?.name).toBe('空靈夢幻');
  await expect(q('follow')).toHaveText('全域 · 流行歌');
  await expect(q('pick-a')).toHaveValue('stock:radio');
  await expect(q('pick-b')).toHaveValue('stock:rock');
  await screenshot(page,'trial');
  await q('play-live').click();
  await expect.poll(async()=>(await lastArgs(page,'update_preview'))?.preset?.name).toBe('流行歌');
  await q('play-trial').click();
  await expect.poll(async()=>(await lastArgs(page,'update_preview'))?.preset?.name).toBe('空靈夢幻');
  await q('clear').click();
  await expect(q('take')).toHaveText('錄音試聽 5 秒');
  expect(await page.evaluate(()=>VocalScenes.choices())).toEqual(before);
});

test('switching from a named slot to raw or current disarms it before the next edit',async({page})=>{
  const q=controls(page);
  await q('pick-b').selectOption('stock:rock');
  await q('exit-edit').click();
  await q('sing').selectOption('b');
  await record(page);
  const before=await page.evaluate(()=>VocalScenes.choices());
  await q('loop').check();
  for (const [slot,reference,preset] of [['b','live','dream'],['a','raw','ballad']]) {
    await q('play-'+slot).click();
    await expect(q('slot-'+slot)).toHaveAttribute('aria-pressed','true');
    await q('play-'+reference).click();
    await expect(q('slot-'+slot)).toHaveAttribute('aria-pressed','false');
    await q('stock').locator('[data-id="'+preset+'"]').click();
    await expect(q('play-trial')).toHaveAttribute('aria-pressed','true');
    await expect(q('sing')).toHaveValue('b');
    expect(await page.evaluate(()=>VocalScenes.choices())).toEqual(before);
  }
  await q('clear').click();
  await expect(q('take')).toHaveText('錄音試聽 5 秒');
});

test('one loop compares four sources and all twelve presets while live monitoring and OBS stay put',async({page})=>{
  const q=controls(page);
  await q('pick-b').selectOption('stock:rock');
  await q('exit-edit').click();
  await q('start').click();
  await q('monitor').locator('summary').click();
  await q('out').selectOption('wasapi:phones');
  await q('listen').click();
  await q('arm').click();
  await expect(q('arm')).toHaveText('切回備援');
  const mark=(await actions(page)).length;
  await record(page);
  await q('loop').check();
  await q('play-raw').click();
  const raw=await lastArgs(page,'replay_preview');
  expect(raw.loop).toBe(true);
  expect(raw.output).toBeUndefined();
  const lastPreset=async()=>(await lastArgs(page,'update_preview'))?.preset;
  for (const [id,name] of [['live','流行歌'],['a','直播聊天'],['b','搖滾']]) {
    await q('play-'+id).click();
    await expect.poll(async()=>(await lastPreset())?.name).toBe(name);
  }
  await expect(q('slot-b')).toHaveAttribute('aria-pressed','true');
  const presets=q('stock').locator('button[data-id]');
  await expect(presets).toHaveCount(12);
  for (const preset of await presets.all()) {
    const name=await preset.textContent();
    await preset.click();
    await expect.poll(async()=>(await lastPreset())?.name).toBe(name);
  }
  const slider=q('range-tone');
  const previous=await slider.inputValue();
  await slider.press('ArrowRight');
  await expect(slider).not.toHaveValue(previous);
  const value=Number(await slider.inputValue());
  await expect.poll(async()=>(await lastPreset())?.chain.find(e=>e.type==='eq').bands[3].gainDb).toBe(value);
  await expect(q('follow')).toHaveText('全域 · 流行歌');
  await screenshot(page,'loop');
  await q('loop').uncheck();
  await expect.poll(()=>page.evaluate(()=>fixture.status.previewLoop)).toBe(false);
  await q('take').click();
  await expect(q('take')).toHaveText(/重錄|重新錄/);
  await q('loop').check();
  await q('play-a').click();
  await q('close').click();
  await expect(page.locator('#vocal-desk')).toBeHidden();
  await expect.poll(()=>page.evaluate(()=>fixture.status.previewTake)).toBe(false);
  expect(await page.evaluate(()=>[fixture.armed,fixture.monitor,fixture.status.state])).toEqual([true,true,'running']);
  expect((await actions(page)).slice(mark).filter(c=>c!=='update_preview')).toEqual([
    'start_preview','replay_preview','stop_preview','replay_preview','clear_preview']);
});

test('undo applies only to the trial and storing it in a named slot requires a destination',async({page})=>{
  const q=controls(page);
  await record(page);
  await q('stock').locator('[data-id="ballad"]').click();
  await expect(q('use')).toBeDisabled();
  await expect(q('destination')).toHaveValue('');
  await q('undo').click();
  await expect(q('name')).toHaveText('流行歌');
  await q('redo').click();
  await expect(q('name')).toHaveText('抒情慢歌');
  await q('destination').selectOption('a');
  await q('use').click();
  await q('clear').click();
  await expect(q('follow')).toHaveText('全域 · 流行歌');
  await expect(q('pick-a')).toHaveValue('stock:ballad');
  await expect(q('pick-b')).toHaveValue('stock:singing');
  await expect(q('undo')).toBeDisabled();
});

test('playback failure keeps the dry take and allows retry on another output in a narrow window',async({page})=>{
  const q=controls(page);
  await page.setViewportSize({width:460,height:760});
  await record(page);
  await page.evaluate(()=>{fixture.failPlayback=true;});
  await q('play-a').click();
  await expect(q('notice')).toContainText('試聽輸出');
  await q('preview-out').selectOption('wasapi:other');
  await page.evaluate(()=>{fixture.failPlayback=false;});
  await q('play-b').click();
  expect((await lastArgs(page,'replay_preview')).output).toBe('wasapi:other');
  await expect(q('take')).toHaveText(/停止/);
  await screenshot(page,'narrow');
  await page.evaluate(()=>{fixture.status.previewState='idle';});
  await expect(q('take')).toHaveText(/重錄|重新錄/);
  await q('play-live').click();
  await q('close').click();
  await expect.poll(()=>page.evaluate(()=>fixture.status.previewTake)).toBe(false);
  expect((await actions(page)).filter(c=>c==='start_preview')).toHaveLength(1);
});

test('the microphone, its gain and the headphone balance survive a restart without opening a device',async ({page})=>{
  const q=controls(page);
  const set=(id,value)=>q(id).evaluate((slider,value)=>{
    slider.value=value;
    slider.dispatchEvent(new Event('change',{bubbles:true}));
  },value);
  const reopen=async()=>{
    await page.reload();
    await page.locator('[data-prep-panel="audio"] summary').first().click();
    await page.locator('#vocal-open').click();
    await expect(q('refresh')).toBeEnabled();
  };
  await set('range-gain','-6');
  await expect(q('range-gain')).toHaveValue('-6');
  // The balance and output sit in the collapsed monitoring section.
  await page.evaluate(()=>{for(const d of document.querySelectorAll('#vocal-desk details')) d.open=true;});
  await q('out').selectOption('wasapi:other');
  await set('range-dry','40');
  await reopen();
  await expect(q('mic')).toHaveValue('wasapi:mic');
  await expect(q('out')).toHaveValue('wasapi:other');
  await expect(q('range-dry')).toHaveValue('40');
  await expect(q('range-gain')).toHaveValue('-6');
  expect(await actions(page)).toEqual([]);
  await q('mic').selectOption('');
  await q('mic').selectOption('wasapi:mic');
  await expect(q('range-gain')).toHaveValue('-6');
  await page.evaluate(()=>{
    const saved=JSON.parse(localStorage.getItem('elitesand.vocal.devices.1'));
    localStorage.setItem('elitesand.vocal.devices.1',JSON.stringify({...saved,mic:'wasapi:unplugged'}));
  });
  await reopen();
  await expect(q('mic')).toHaveValue('');
  await q('mic').selectOption('wasapi:mic');
  await expect(q('range-gain')).toHaveValue('0');
});
