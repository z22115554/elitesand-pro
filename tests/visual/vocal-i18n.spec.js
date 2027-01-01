'use strict';

const {test,expect}=require('@playwright/test');
const fs=require('node:fs');
const path=require('node:path');

test.use({viewport:{width:1366,height:768}});

// Keep the production catalogs, script order, dialogs and locale selector. Only
// the Electron boundary is simulated. Playwright provides a fresh storage area.
test('switching mixer languages preserves A/B, professional controls and OBS wiring',async({page})=>{
  const html=fs.readFileSync(path.join(__dirname,'../../public/index.html'),'utf8')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,tag=>/src="\/js\/(i18n[.-]|vocal-|new-badges)/.test(tag)?tag:'');
  await page.route('**/panel',route=>route.fulfill({contentType:'text/html',body:html}));
  const names={mic:'錄音室話筒',spare:'備用話筒',phones:'錄音室耳機',preset:'我的週末音色',scene:'週末彩排'};
  await page.addInitScript(names=>{
    localStorage.setItem('elitesand.vocal.setup.1','1'); // The first-time steps have their own spec.
    const ok=result=>({ok:true,result});
    window.commands=[];
    window.electronVocal={async invoke(cmd){
      window.commands.push(cmd);
      switch(cmd){
        case 'open': return ok({channel:'test-channel'});
        case 'list_devices': return ok({inputs:[{id:'mic',name:names.mic},{id:'spare',name:names.spare}],
          outputs:[{id:'phones',name:names.phones,isDefault:true}]});
        case 'obs_guide': return ok({channel:'test-channel',pluginState:'installed'});
        case 'check_obs_scene': return ok({code:'ready',scene:names.scene,target:'scene-id',live:false,
          rate:48000,bridge:'missing',backup:'none'});
        default: return {ok:false,error:{code:'unexpected_command'}};
      }
    }};
  },names);
  await page.goto('/panel');
  const q=id=>page.locator('#vx-'+id);
  await page.evaluate(()=>document.getElementById('vocal-open').click());
  await expect(q('refresh')).toBeEnabled();
  await q('mic').selectOption('mic');
  await q('save').click();
  await q('label').fill(names.preset);
  await q('ok').click();
  await q('pick-a').selectOption('user:0');
  await q('pick-b').selectOption('stock:radio');
  await q('exit-edit').click();
  await q('talk').selectOption('a');
  await q('sing').selectOption('b');
  await q('mode-pro').click();
  await q('fx').locator('[data-fx="echo"]').click();
  await q('how').click();
  await expect(q('scene')).toContainText(names.scene);
  await q('guide-exclusive').click();
  await q('spare').selectOption('spare');
  const saved=()=>page.evaluate(()=>[localStorage.getItem('elitesand.vocal.profiles.1'),
    localStorage.getItem('elitesand.vocal.scenes.1')]);
  const before=await saved();
  expect(before.every(Boolean)).toBe(true);

  for(const [locale,title] of Object.entries({en:'Vocal mixer',es:'Mezclador vocal',ja:'ボーカルミキサー',ko:'보컬 믹서','zh-CN':'人声混音','zh-TW':'人聲混音'})){
    // The modal covers the toolbar. Dispatch its real change event without closing
    // either dialog to exercise live refresh of the dynamic fields.
    const label=await page.evaluate(locale=>{
      const selector=document.querySelector('[data-i18n-locale]');
      selector.value=locale;
      selector.dispatchEvent(new Event('change',{bubbles:true}));
      return Object.fromEntries(['ui.check','ui.pickA','studio.tone.radio','studio.fx.echo','studio.hint.echo',
        'obs.openExclusive','obs.selected']
        .map(key=>[key,I18n.t('vocal.'+key)]));
    },locale);
    await expect(page.locator('#vocal-title')).toHaveText(title);
    await expect(q('guide-title')).toHaveText(label['ui.check']);
    await expect(q('guide-exclusive')).toHaveAttribute('aria-pressed','true');
    await expect(q('channel')).toHaveText('test-channel');
    await expect(q('check-input')).toHaveText(label['obs.openExclusive']);
    await expect(q('wire-note')).toHaveText(label['obs.selected']);
    await expect(q('scene')).toContainText(names.scene);
    await expect(q('spare')).toHaveValue('spare');
    await expect(q('spare').locator('option:checked')).toHaveText(names.spare);
    await expect(q('mic').locator('option:checked')).toHaveText(names.mic);
    await expect(q('talk')).toHaveValue('a');
    await expect(q('sing')).toHaveValue('b');
    await expect(q('pick-a')).toHaveAttribute('aria-label',label['ui.pickA']);
    await expect(q('pick-a')).toHaveValue('user:0');
    await expect(q('pick-b')).toHaveValue('stock:radio');
    await expect(q('pick-a').locator('option:checked')).toHaveText(names.preset);
    await expect(q('pick-b').locator('option:checked')).toHaveText(label['studio.tone.radio']);
    await expect(q('fx').locator('[aria-pressed="true"]')).toHaveText(label['studio.fx.echo']);
    await expect(q('fx-hint')).toHaveText(label['studio.hint.echo']);
    expect(await saved()).toEqual(before);

    if(locale==='en'||locale==='ko'){
      // Check text and accessibility labels, including inactive tabs and options.
      const leaked=await page.locator('#vocal-live, #vocal-desk, #vx-guide, #vx-edit, #vx-confirm')
        .evaluateAll((roots,names)=>{
          const hits=[];
          for(const root of roots) for(const el of [root,...root.querySelectorAll('*')]){
            const texts=[...Array.from(el.childNodes).filter(n=>n.nodeType===3).map(n=>n.data),
              ...['title','aria-label','placeholder','label'].map(k=>el.getAttribute(k))];
            for(let s of texts.filter(Boolean)){
              for(const userText of Object.values(names)) s=s.replaceAll(userText,'');
              if(/\p{Script=Han}|\bvocal\.\w+\./u.test(s)) hits.push([el.id||el.parentElement.id,s.trim()]);
            }
          }
          return hits;
        },names);
      expect(leaked,locale).toEqual([]);
    }
  }
  expect(await page.evaluate(()=>[...new Set(window.commands)])).toEqual(['open','list_devices','obs_guide','check_obs_scene']);
  expect(await page.pageErrors()).toEqual([]);
});
