'use strict';

const {test,expect} = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');

// Keep the production dialog and script order. No device, OBS or user data is needed.
test.beforeEach(async ({page})=>{
  const html=fs.readFileSync(path.join(__dirname,'../../public/index.html'),'utf8')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,tag=>tag.includes('src="/js/vocal-')?tag:'');
  await page.route('**/panel',route=>route.fulfill({contentType:'text/html',body:html}));
  await page.addInitScript(()=>{
    localStorage.setItem('elitesand.vocal.setup.1','1'); // The first-time steps have their own spec.
    window.commands=[];
    window.electronVocal={async invoke(cmd){
      window.commands.push(cmd);
      if (cmd==='open') return {ok:true,result:{channel:'fixture'}};
      if (cmd==='list_devices') return {ok:true,result:{inputs:[],outputs:[]}};
      return {ok:cmd==='shutdown'};
    }};
  });
  await page.goto('/panel');
  await openMixer(page);
});

async function openMixer(page) {
  await page.evaluate(()=>document.getElementById('vocal-open').click());
  await expect(page.locator('#vocal-desk')).toBeVisible();
  await expect(page.locator('#vx-refresh')).toBeEnabled();
}

test('both roles are reachable in every mode, A/B in the full ones, and a linked draft stays private through reload',async ({page})=>{
  const control=id=>page.locator('#vx-'+id);
  await control('mode-quick').click();
  for (const field of ['talk','sing','pick-a','pick-b']) await expect(control(field)).toBeHidden();
  await control('auto').check();
  for (const field of ['talk','sing']) await expect(control(field).locator('option[value^="stock:"]')).toHaveCount(12);
  for (const field of ['talk','sing']) await expect(control(field)).toBeVisible();
  await control('auto').uncheck();
  for (const mode of ['pro','simple']) {
    await control('mode-'+mode).click();
    for (const field of ['talk','sing','pick-a','pick-b']) {
      await expect(control(field)).toBeVisible();
      await expect(control(field).locator('option[value^="stock:"]')).toHaveCount(12);
    }
  }
  await control('pick-a').selectOption('stock:radio');
  await control('pick-b').selectOption('stock:rock');
  await control('exit-edit').click();
  await control('talk').selectOption('a');
  await control('sing').selectOption('b');
  await expect(control('auto')).not.toBeChecked();
  await control('auto').check();
  await expect(control('follow')).toContainText('講話 · 電台主持');
  await control('pick-a').selectOption('stock:speech');
  await expect(control('use')).toHaveText('更新講話');
  await expect(control('follow')).toContainText('電台主持');
  await page.reload();
  await openMixer(page);
  await expect(control('follow')).toContainText('電台主持');
  await expect(control('pick-a')).toHaveValue('stock:speech');
  await expect(control('sing')).toHaveValue('b');
  await control('slot-a').click();
  await control('use').click();
  await expect(control('follow')).toContainText('講話 · 直播聊天');
  await expect(control('talk')).toHaveValue('a');
  expect(await page.evaluate(()=>window.commands)).toEqual(['open','list_devices']);
});

test('a preset click right after binding a song edits only this song, before the engine switches',async ({page})=>{
  await page.locator('#vx-sing').selectOption('b');
  await page.locator('#vx-auto').check();
  await page.evaluate(()=>VocalScenes.syncWithPlayback(true,'pause',{id:'one',title:'歌曲一'}));
  await expect(page.locator('#vx-follow')).toHaveText('演唱 · 流行歌');
  // Issue both clicks in one turn to deterministically beat the 55 ms playback timer.
  await page.evaluate(async ()=>{
    document.getElementById('vx-bind').click();
    await Promise.resolve();
    document.querySelector('#vx-stock [data-id="ballad"]').click();
  });
  await expect(page.locator('#vx-follow')).toHaveText('演唱 · 單曲 · 抒情慢歌');
  await expect(page.locator('#vx-sing')).toHaveValue('b');
  await page.evaluate(()=>VocalScenes.syncWithPlayback(true,'pause',{id:'two',title:'歌曲二'}));
  await expect(page.locator('#vx-follow')).toHaveText('演唱 · 流行歌');
  await page.evaluate(()=>VocalScenes.syncWithPlayback(true,'pause',{id:'one',title:'歌曲一'}));
  await expect(page.locator('#vx-follow')).toHaveText('演唱 · 單曲 · 抒情慢歌');
});

test('editing B stays private, song assignment is explicit, undo and redo keep the current mic gain',async ({page})=>{
  const q=id=>page.locator('#vx-'+id);
  await q('pick-b').selectOption('stock:rock');
  await expect(q('range-gain')).toBeDisabled();
  await page.evaluate(()=>VocalScenes.syncWithPlayback(true,'pause',{id:'track',title:'測試歌'}));
  await expect(q('bind')).toBeDisabled();
  await expect(q('auto')).not.toBeChecked();
  await expect(q('follow')).toHaveText('全域 · 流行歌');
  await q('exit-edit').click();
  await q('sing').selectOption('b');
  await q('auto').check();
  await expect(q('follow')).toHaveText('演唱 · 搖滾');
  await q('range-tone').press('ArrowRight');
  await expect(q('sing')).not.toHaveValue('b');
  await q('role').selectOption('talk');
  await expect(q('follow')).toHaveText('講話 · 直播聊天');
  await q('range-gain').press('PageDown');
  const db=await q('range-gain').inputValue();
  expect(Number(db)).toBeLessThan(0);
  await q('role').selectOption('sing');
  await expect(q('follow')).toHaveText('演唱 · 搖滾');
  await q('undo').click();
  await expect(q('sing')).toHaveValue('b');
  await expect(q('range-gain')).toHaveValue(db);
  await q('redo').click();
  await expect(q('sing')).not.toHaveValue('b');
  await expect(q('range-gain')).toHaveValue(db);
  await q('undo').click();
  await expect(q('sing')).toHaveValue('b');
  await q('role').selectOption('auto');
  await q('song-pick').selectOption('stock:ballad');
  await q('bind').click();
  await expect(q('follow')).toHaveText('演唱 · 單曲 · 抒情慢歌');
  await page.evaluate(()=>VocalScenes.syncWithPlayback(false,'pause',{id:'track',title:'測試歌'}));
  await expect(q('follow')).toHaveText('講話 · 直播聊天');
  await expect(q('bind')).toBeDisabled();
  await expect(q('song-hint')).toContainText('抒情慢歌');
  await q('song-pick').selectOption('b');
  await q('bind').click();
  await expect(q('song-hint')).toContainText('搖滾');
  await q('undo').click();
  await expect(q('song-hint')).toContainText('抒情慢歌');
  await page.evaluate(()=>VocalScenes.syncWithPlayback(true,'pause',{id:'track',title:'測試歌'}));
  await expect(q('follow')).toHaveText('演唱 · 單曲 · 抒情慢歌');
  await q('unbind').click();
  await expect(q('follow')).toHaveText('演唱 · 搖滾');
  await q('undo').click();
  await expect(q('follow')).toHaveText('演唱 · 單曲 · 抒情慢歌');
});
test('separate assignment from slot storage, keep the live name visible, and switch without the dialog',async({page})=>{
  const q=id=>page.locator('#vx-'+id);
  await page.setViewportSize({width:960,height:650});
  await q('auto').check();
  await expect(q('follow')).toHaveText('講話 · 直播聊天');
  await q('pick-b').selectOption('stock:rock');
  await expect(q('destination')).toHaveValue('');
  await expect(q('use')).toBeDisabled();
  await q('destination').selectOption('sing');
  await expect(q('use')).toHaveText('套用到唱歌');
  await q('use').click();
  await expect(q('sing')).toHaveValue('b');
  await expect(q('follow')).toHaveText('講話 · 直播聊天');
  await q('monitor').locator('summary').click();
  await q('out').scrollIntoViewIfNeeded();
  await expect(q('follow')).toBeInViewport();
  await q('close').click();
  const audio=page.locator('[data-prep-panel="audio"]');
  if (!await audio.evaluate(d=>d.open)) await audio.locator('summary').click();
  await q('quick-role').selectOption('sing');
  await expect(q('follow')).toHaveText('演唱 · 搖滾');
  await page.evaluate(()=>VocalDesk.switchRole('talk'));
  await expect(q('follow')).toHaveText('講話 · 直播聊天');
  await expect(q('quick-role')).toHaveValue('talk');
  await q('quick-role').selectOption('global');
  await expect(q('quick-role')).toBeVisible();
  await q('quick-role').selectOption('auto');
  await expect(q('follow')).toHaveText('講話 · 直播聊天');
  await expect(page.locator('#vocal-desk')).toBeHidden();
  await q('quick-role').selectOption('global');
  await page.reload();
  if (!await audio.evaluate(d=>d.open)) await audio.locator('summary').click();
  await expect(q('quick-role')).toBeVisible();
  await expect(q('quick-role')).toHaveValue('global');
  await q('quick-role').selectOption('auto');
  await expect(q('follow')).toHaveText('講話 · 直播聊天');
});
test('a gain or brightness edit while playback changes cannot replace the next tone',async({page})=>{
  const q=id=>page.locator('#vx-'+id);
  await q('pick-a').selectOption('stock:radio');
  await expect(q('destination')).toHaveValue('');
  await expect(q('use')).toBeDisabled();
  await q('pick-b').selectOption('stock:rock');
  await q('exit-edit').click();
  await q('talk').selectOption('a');
  await q('sing').selectOption('b');
  await q('auto').check();
  await expect(q('follow')).toHaveText('講話 · 電台主持');
  await page.evaluate(()=>VocalScenes.syncWithPlayback(true,'pause',{id:'track',title:'測試歌'}));
  await expect(q('follow')).toHaveText('演唱 · 搖滾');
  const editAtSwitch=(on,key,val)=>page.evaluate(({on,key,val})=>{
    VocalScenes.syncWithPlayback(on,'pause',{id:'track',title:'測試歌'});
    const input=document.getElementById('vx-range-'+key);
    input.value=String(val);
    input.dispatchEvent(new Event('change',{bubbles:true}));
  },{on,key,val});
  await editAtSwitch(false,'gain',-9);
  await expect(q('follow')).toHaveText('講話 · 電台主持');
  await expect(q('talk')).toHaveValue('a');
  await expect(q('range-gain')).toHaveValue('-9');
  await editAtSwitch(true,'tone',-1);
  await expect(q('follow')).toHaveText('演唱 · 搖滾');
  await expect(q('notice')).toContainText('重新調整');
  await expect(q('sing')).toHaveValue('b');
  await expect(q('range-gain')).toHaveValue('-9');
  await page.reload();
  await openMixer(page);
  await expect(q('talk')).toHaveValue('a');
  await expect(q('sing')).toHaveValue('b');
  await expect(q('range-gain')).toHaveValue('-9');
});
test('keyboard arrows remain on the redrawn EQ slider after multiple edits',async({page})=>{
  await page.locator('#vx-mode-pro').click();
  const slider=page.locator('#vx-fx-fields input[type=range]').first();
  const start=Number(await slider.inputValue());
  await slider.focus();
  for (let i=1;i<=3;i++) {
    await page.keyboard.press('ArrowRight');
    await expect(slider).toBeFocused();
    await expect(slider).toHaveValue(String(start+i));
  }
});

test('a song starting behind the preset dialog cannot change which preset is deleted or saved',async({page})=>{
  const q=id=>page.locator('#vx-'+id);
  const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('elitesand.vocal.profiles.1')||'[]').map(p=>[p.name,p.id]));
  const song=on=>page.evaluate(on=>VocalScenes.syncWithPlayback(on,on?'play':'pause',{id:'one',title:'歌曲一'}),on);
  for (const [stock,name] of [['radio','我的講話'],['ballad','我的主歌'],['rock','我的最愛']]) {
    await page.locator('#vx-stock [data-id="'+stock+'"]').click();
    await q('save').click();
    await q('label').fill(name);
    await q('ok').click();
    await expect(q('edit')).toBeHidden();
  }
  await q('pick-b').selectOption('stock:concert');
  await q('exit-edit').click();
  await q('sing').selectOption('b');
  await q('auto').check();
  await q('user').selectOption('0');
  await q('update').click();
  await q('label').fill('改名測試');
  await song(true);
  await expect(q('follow')).toContainText('演唱');
  await page.waitForTimeout(150);
  const live=await q('follow').textContent();
  await q('ok').click();
  await expect(q('notice')).toContainText('已儲存');
  expect(await saved()).toEqual([['改名測試','radio'],['我的主歌','ballad'],['我的最愛','rock']]);
  await expect(q('follow')).toHaveText(live);
  await song(false);
  await expect(q('follow')).toContainText('講話');
  await page.waitForTimeout(150);
  await q('user').selectOption('0');
  await q('remove').click();
  await song(true);
  await page.waitForTimeout(150);
  await expect(q('edit-title')).toContainText('改名測試');
  await q('ok').click();
  await expect(q('notice')).toContainText('已刪除');
  expect((await saved()).map(p=>p[0])).toEqual(['我的主歌','我的最愛']);
});
