'use strict';

const {test,expect} = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
test.use({viewport:{width:1366,height:768}});

// Production markup and module order, isolated Electron responses. No device or OBS access.
test.beforeEach(async ({page})=>{
  const html=fs.readFileSync(path.join(__dirname,'../../public/index.html'),'utf8')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,tag=>/src="\/js\/(vocal-|new-badges)/.test(tag)?tag:'');
  await page.route('**/panel',route=>route.fulfill({contentType:'text/html',body:html}));
  await page.addInitScript(()=>{
    localStorage.setItem('elitesand.vocal.setup.1','1'); // The first-time steps have their own spec.
    const f=window.fixture={source:true,backup:'wasapi:mic',armed:false,bypass:false,actions:[]};
    const ok=(result={})=>({ok:true,result});
    window.electronVocal={async invoke(cmd,args){
      if (!['status','meters','health','bridge_status','obs_guide','check_obs_scene'].includes(cmd)) f.actions.push(cmd);
      switch(cmd) {
        case 'open': return ok({channel:'fixture'});
        case 'list_devices': return ok({inputs:[{id:'wasapi:mic',name:'主麥克風'},{id:'wasapi:spare',name:'備用麥克風'}],
          outputs:[{id:'wasapi:phones',name:'耳機',isDefault:true}]});
        case 'obs_guide': return ok({channel:'fixture',pluginState:'installed'});
        case 'check_obs_scene': return ok({code:'ready',scene:'測試',target:'scene-1',live:!!f.outputs?.length,outputs:f.outputs||[],rate:48000,
          bridge:f.source?'ok':'missing',trackOk:f.source,streamTrack:1,backup:f.backup?'signal':'none',
          backupLevelDb:-20,backupDevice:f.backup,canRestore:f.source});
        case 'setup_obs_scene':
          (f.requests ||= []).push(args);
          if (f.noMic && !args.createMic) return ok({code:'need_mic'});
          if (f.outputs?.length && !args.allowLive) return ok({code:'live',outputs:f.outputs});
          f.source=true; f.backup=args.backup; return ok({code:args.createMic?'created':'linked'});
        case 'restore_obs_scene':
          (f.requests ||= []).push(args);
          if (f.outputs?.length && !args.allowLive) return ok({code:'live',outputs:f.outputs,silent:!!f.noMic});
          f.source=false; f.backup=''; return ok({code:'restored'});
        case 'start': return f.fail?{ok:false,error:{code:'device_error'}}:ok();
        case 'bridge_arm': f.armed=true; break;
        case 'bridge_disarm': case 'shutdown': f.armed=false; break;
        case 'set_bypass': f.bypass=args.bypass; break;
        case 'status': return ok({state:'running',generation:1,gate:{},monitor:{state:'stopped'},
          devices:{input:'wasapi:mic'},fx:{chainBypass:f.bypass},exclusive:{active:false}});
        case 'meters': return ok({inputPeakDb:-14,outputPeakDb:-12,inputClipSamples:0});
        case 'health': return ok({xruns:{total:0},drift:{estimatePpm:0}});
        case 'bridge_status': return ok({obsBridge:{armed:f.armed,writerOpen:true,sampleRate:48000,
          readers:f.source?Array.from({length:f.readerCount ?? 1},(_,i)=>({pid:91+i,state:f.armed?'processed':'idle',path:f.armed?'processed':'raw',underruns:0,failovers:0})):[]}});
      }
      return ok();
    }};
  });
  await page.goto('/panel');
  await page.evaluate(()=>document.getElementById('vocal-open').click());
  await expect(page.locator('#vx-refresh')).toBeEnabled();
  await page.locator('#vx-mic').selectOption('wasapi:mic');
});

test('opening another wiring guide never switches the live mix; undo stays guarded and intentional',async ({page})=>{
  const q=id=>page.locator('#vx-'+id);
  await q('start').click();
  await q('arm').click();
  await q('dry').click();
  await q('how').click();
  await expect(q('signal-plugin')).toContainText('引擎路徑 · 原音旁通');
  const actions=await page.evaluate(()=>window.fixture.actions);
  await q('guide-exclusive').click();
  await expect(q('signal-engine')).toContainText('一般 · 原音旁通 · 伴奏分開');
  await expect(q('signal-plugin')).not.toContainText('處理後');
  await expect(q('restore')).toBeDisabled();
  await expect(q('restore')).toHaveCSS('cursor','not-allowed');
  await expect(q('restore-note')).toContainText('切回備援');
  await q('guide').screenshot({path:test.info().outputPath('live.png')});
  expect(await page.evaluate(()=>window.fixture.actions)).toEqual(actions);
  await q('guide-close').click();
  await q('arm').click();
  await q('how').click();
  await expect(q('signal-plugin')).toContainText('備援路徑');
  await q('restore').click();
  await expect(q('check-recover')).toContainText('已主動還原');
  await expect(q('stats-music')).toContainText('OBS 中斷 0');
  await expect(q('check-stability')).not.toContainText('近期異常');
  await q('guide').screenshot({path:test.info().outputPath('restore.png')});
  await q('guide-close').click();
  await expect(q('notice')).toContainText('已還原 OBS 接線');
});

test('while OBS is live, wiring and undo each ask once more and cancelling writes nothing',async ({page})=>{
  const q=id=>page.locator('#vx-'+id);
  await page.evaluate(()=>Object.assign(window.fixture,{source:false,backup:'',outputs:['stream','record']}));
  await q('how').click();
  await expect(q('wire-note')).toContainText('變更前會再確認一次');
  await q('wire').click();
  await expect(q('ask-title')).toHaveText('OBS 正在直播、錄影，確定要變更嗎？');
  await expect(q('ask-no')).toBeFocused();
  await page.screenshot({path:test.info().outputPath('live-ask.png')});
  await page.keyboard.press('Escape');
  await expect(q('ask')).toBeHidden();
  await expect(q('guide')).toBeVisible();
  await expect(q('wire-note')).toContainText('OBS 沒有變更');
  expect(await page.evaluate(()=>window.fixture.source)).toBe(false);
  await q('wire').click();
  await q('ask-yes').click();
  await expect(q('wire-note')).toContainText('已接好');
  await q('restore').click();
  await expect(q('ask-note')).toContainText('還原麥克風音軌');
  await page.screenshot({path:test.info().outputPath('live-undo.png')});
  await q('ask-no').click();
  expect(await page.evaluate(()=>window.fixture.source)).toBe(true);
  await q('restore').click();
  await q('ask-yes').click();
  await expect(q('wire-note')).toContainText('接線已還原');
  expect(await page.evaluate(()=>window.fixture.requests.filter(r=>r.allowLive).length)).toBe(2);
});

test('without a usable backup mic the user chooses who adds it',async ({page})=>{
  const q=id=>page.locator('#vx-'+id);
  await page.evaluate(()=>Object.assign(window.fixture,{source:false,backup:'',noMic:true,outputs:['stream']}));
  await q('how').click();
  await q('wire').click();
  await expect(q('ask-title')).toHaveText('OBS 裡沒有可用的備援麥克風');
  await expect(q('ask-note')).toContainText('主麥克風');
  await page.screenshot({path:test.info().outputPath('mic-ask.png')});
  await q('ask-no').click();
  await expect(q('wire-note')).toContainText('音訊輸入擷取');
  await page.screenshot({path:test.info().outputPath('mic-self.png')});
  expect(await page.evaluate(()=>window.fixture.requests)).toHaveLength(1);
  await q('wire').click();
  await q('ask-yes').click();
  await expect(q('ask-title')).toContainText('正在直播');
  expect(await page.evaluate(()=>window.fixture.source)).toBe(false);
  await q('ask-yes').click();
  await expect(q('wire-note')).toContainText('已新增專用備援麥克風');
  expect(await page.evaluate(()=>window.fixture.requests.at(-1))).toMatchObject({createMic:true,allowLive:true});
  // Undo would take away the only mic. Say so instead of promising a short gap.
  await q('restore').click();
  await expect(q('ask-note')).toContainText('直播會沒有人聲');
  await page.screenshot({path:test.info().outputPath('undo-silent.png')});
  await q('ask-no').click();
  expect(await page.evaluate(()=>window.fixture.source)).toBe(true);
});

test('an exclusive setup survives reopening without starting a device or reverting its backup check',async ({page})=>{
  const q=id=>page.locator('#vx-'+id);
  await page.evaluate(()=>Object.assign(window.fixture,{source:false,backup:''}));
  await q('how').click();
  await q('guide-exclusive').click();
  await q('spare').selectOption('wasapi:spare');
  await q('wire').click();
  await expect(q('wire-note')).toContainText('已接好');
  await q('guide-close').click();
  await q('how').click();
  await expect(q('guide-exclusive')).toHaveAttribute('aria-pressed','true');
  await expect(q('check-backup')).toHaveAttribute('data-state','ok');
  await q('guide').screenshot({path:test.info().outputPath('exclusive.png')});
  await q('guide-shared').click();
  await expect(q('check-start')).toBeHidden();
  await expect(q('check-go')).toHaveText('前往耳機監聽');
  await q('check-go').click();
  await expect(q('monitor')).toHaveJSProperty('open',true);
  await expect(q('out')).toBeFocused();
  expect(await page.evaluate(()=>window.fixture.actions)).not.toContain('start');
});

test('a microphone failure survives OBS refresh and closing the guide until an explicit retry succeeds',async ({page})=>{
  const q=id=>page.locator('#vx-'+id);
  await page.evaluate(()=>{ window.fixture.fail=true; });
  await q('how').click();
  await q('check-start').click();
  await expect(q('check-input')).toHaveAttribute('data-state','warn');
  await q('recheck').click();
  await expect(q('check-summary')).toContainText('需處理');
  await q('guide-close').click();
  await q('how').click();
  await expect(q('check-input')).toContainText('啟動失敗');
  await expect(q('check-start')).toHaveText('重試麥克風');
  await q('guide').screenshot({path:test.info().outputPath('retry.png')});
  await page.evaluate(()=>{ window.fixture.fail=false; });
  await q('check-start').click();
  await expect(q('check-input')).toHaveAttribute('data-state','ok');
  expect(await page.evaluate(()=>window.fixture.actions.filter(cmd=>cmd==='start'))).toHaveLength(2);
});

test('the desk distinguishes disconnected and duplicate OBS readers without arming or modifying OBS',async ({page})=>{
  const q=id=>page.locator('#vx-'+id);
  await page.evaluate(()=>{window.fixture.readerCount=0});
  await q('start').click();
  await expect(q('state')).toHaveText('尚未連接 OBS');
  await expect(q('arm')).toBeDisabled();
  await page.evaluate(()=>{window.fixture.readerCount=2});
  await expect(q('state')).toHaveText('可能重複收音，請檢查 OBS 來源');
  await expect(q('arm')).toBeDisabled();
  await q('how').click();
  await expect(q('check-connection')).toContainText('可能重複收音，請檢查 OBS 來源');
  await q('guide-close').click();
  await page.evaluate(()=>{window.fixture.readerCount=1});
  await expect(q('state')).toHaveText('備援中');
  await expect(q('arm')).toBeEnabled();
  const calls=await page.evaluate(()=>window.fixture.actions);
  expect(calls.filter(c=>['bridge_arm','setup_obs_scene','restore_obs_scene'].includes(c))).toEqual([]);
});
