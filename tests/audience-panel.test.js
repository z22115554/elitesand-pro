'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const { chromium } = require('playwright');
const { createIsolatedDirs } = require('./helpers/isolated-data');
const E = require('../public/js/alert-events');

const root = path.join(__dirname,'..','public');
const read = name => fs.readFileSync(path.join(root,name),'utf8');

// Exercise the shipping panel and editor scripts in separate browser windows.
// The rendering stage itself is covered by audience-canvas.test.js. This test
// intentionally has no socket, broadcaster account or third-party network.
function panel() {
  const index = read('index.html');
  const from = index.indexOf('<section id="overlay-show-card"');
  const until = index.indexOf('<div id="audience-classic"',from);
  const first = index.indexOf('<script src="/js/audience-canvas.js"');
  const last = index.indexOf('</script>',index.indexOf('<script src="/js/app-audience.js"',first));
  assert(from>0 && until>from && first>until && last>first);
  const editor = read('alert-editor.html');
  return [
    '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/css/base.css">',
    '<link rel="stylesheet" href="/css/audience-panel.css"><body><div class="view is-active">',
    index.slice(from,until), '<div id="audience-classic"></div></section></div>',
    '<script>window.SocketClient={connected:()=>true,on(event,fn){this[event]=fn},sendWithCallback(){}};</script>',
    editor.slice(editor.indexOf('<script'),editor.indexOf('</body>')),
    index.slice(first,last+9), '</body>',
  ].join('\n');
}

test('real panel, multi-document editor and stable drag handles share one staged project', {
  skip:process.env.ELITESAND_SKIP_BROWSER_TESTS==='1',timeout:90000,
}, async t=>{
  const isolated=createIsolatedDirs();
  Object.assign(process.env,isolated.env);
  const designs=require('../server/services/alert-designs');
  const show=require('../server/services/overlay-show').createOverlayShow({
    designs,store:{load:()=>({}),save:()=>true},
  });
  let panelChanged=()=>{};
  const indicators={audience:{hype:{state:'connecting'}}};
  const audience=require('../server/services/audience').createAudience({show,designs,changed:()=>panelChanged()});
  const router=require('../server/routes/api/audience').createRouter({
    show,audience,twitch:{status:()=>indicators},
    campaigns:[['christmas',{archivedGoal:()=>({title:'Winter',base:225,target:2000,endsAt:1})}]],
  });
  const app=express();
  let delayLibrary;
  app.get('/',(_,res)=>res.type('html').send(panel()));
  app.get('/alert-editor',(_,res)=>res.sendFile(path.join(root,'alert-editor.html')));
  let stageLoads=0;
  app.get('/alert-show/stage.html',(req,res)=>{
    if(!req.query.boards)stageLoads++;
    res.set('Cache-Control','no-store').type('html').send('<!doctype html><body data-load="'+stageLoads+'"></body>');
  });
  app.use(express.json({limit:'5mb'}));
  app.use('/api/audience',router);
  app.use('/api/alert-designs',async (req,res,next)=>{
    if(delayLibrary)await delayLibrary;
    next();
  },require('../server/routes/api/alert-designs'));
  app.use(express.static(root,{index:false}));
  const server=app.listen(0,'127.0.0.1');
  let browser, release;
  t.after(async()=>{
    release?.();
    await browser?.close();
    server.closeAllConnections();
    server.close();
    audience.close();
    show.clearAll();
    isolated.cleanup();
  });
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({
    executablePath:process.env.ELITESAND_TEST_BROWSER||undefined,
    args:['--no-sandbox','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
  });
  const context=await browser.newContext({locale:'zh-TW',viewport:{width:1380,height:920}});
  context.setDefaultTimeout(15000);
  const errors=[];
  context.on('page',page=>page.on('pageerror',err=>errors.push(err.message)));
  await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const p=await context.newPage();
  const item=selector=>p.locator('#audience-pane '+selector).first();
  const field=name=>item('[data-field="'+name+'"]');
  const tab=name=>p.locator('[data-audience="'+name+'"]').click();
  const waitForViews=n=>p.waitForFunction(count=>document.querySelectorAll('.aud-marker').length===count,n);
  await p.goto(origin);
  await p.waitForSelector('.aud-overview');
  await tab('alerts');
  assert.deepEqual(await p.locator('[data-preview]').evaluateAll(list=>list.map(o=>o.dataset.preview).sort()),[...E.inputs].sort());
  await tab('goals');
  await item('#audience-carry').locator('xpath=ancestor::details').locator('summary').click();
  await item('#audience-carry').click();
  assert.equal(await field('title').inputValue(),'Winter');
  assert.equal(await field('unit').inputValue(),'TWD');
  assert.equal(await field('target').inputValue(),'2000');
  assert.equal(await field('base').inputValue(),'225');
  await field('title').fill('Summer');
  await item('#audience-add-display').click();
  await waitForViews(2);
  const initial=await field('x').inputValue();

  // The second request can arrive before DOMContentLoaded, and the third
  // while the initial library request is still in flight.
  delayLibrary=new Promise(r=>{release=r;});
  const popup=context.waitForEvent('page');
  await p.evaluate(()=>{
    document.querySelector('.aud-artwork button').click();
    AlertEditorHost.launch({event:'custom',blank:true});
  });
  const editor=await popup;
  await editor.waitForLoadState('domcontentloaded');
  await p.evaluate(()=>AlertEditorHost.launch({event:'poll',blank:true}));
  release();
  await editor.waitForFunction(()=>document.querySelectorAll('.ad-project-tab').length===3);
  assert.equal(context.pages().length,2);
  assert.equal(await editor.locator('#ad-event').inputValue(),'poll');
  // Hold the stage handshake to reproduce pressing Play on a cold launch.
  // Fail once, then recover the preview without losing any document.
  const stage=editor.frameLocator('#ad-frame');
  const note=editor.locator('#ad-stage-note');
  await stage.locator('body[data-load="1"]').evaluate(()=>parent.postMessage({source:'alert-show-stage',type:'error'},location.origin));
  await note.locator('button').click();
  const frame=stage.locator('body[data-load="2"]');
  await frame.evaluate(()=>addEventListener('message',e=>{
    if(e.data?.type==='play') document.body.dataset.action=e.data.frameAt==null?'play':'seek';
  }));
  assert.equal(await note.isVisible(),true);
  await editor.locator('#ad-play').click();
  await frame.evaluate(()=>parent.postMessage({source:'alert-show-stage',type:'ready'},location.origin));
  await stage.locator('body[data-action="play"]').waitFor({state:'attached'});
  assert.equal(await note.isVisible(),false);
  assert.equal(await editor.locator('.ad-project-tab').count(),3);
  await editor.locator('#ad-play').click();
  await stage.locator('body[data-action="seek"]').waitFor({state:'attached'});
  await editor.locator('#ad-view').focus();
  await editor.keyboard.press('h');
  assert(await editor.locator('#ad-view-clean').isChecked());
  assert.equal(await editor.locator('#ad-surface .ad-guides').isVisible(),false);
  await editor.keyboard.press('h');
  assert.equal(await editor.locator('#ad-view-clean').isChecked(),false);
  const press=key=>editor.keyboard.press(key);
  const layers=editor.locator('#ad-layers [data-custom]');
  const size=async n=>assert.equal(await layers.count(),n);
  await editor.locator('button[data-action="addText"]').first().click();
  await size(1);
  await press('Control+d');await size(2);
  await press('Control+x');await size(1);
  await press('Control+v');await size(2);
  await press('Control+z');await size(1);
  await press('Control+Shift+z');await size(2);
  await press('Control+a');await press('Control+c');await press('Control+v');await size(4);
  await press('Delete');await size(2);
  await press('Control+z');await size(4);
  await press('Control+y');await size(2);
  await press('Home');await press('PageDown');await press('Shift+PageDown');
  const at=async()=>Number(await editor.locator('#ad-seek').inputValue());
  assert(Math.abs(await at()-11/30)<.01);
  await press('Alt+[');await press('Home');await press('i');
  assert(Math.abs(await at()-11/30)<.01);
  await press('p');
  assert(await editor.locator('#ad-prop-x').evaluate(el=>el===document.activeElement));
  await press('Control+a');await press('Control+x');await size(2);
  await editor.locator('#ad-view').focus();
  await press('Shift+/');
  assert(await editor.locator('.ad-keys').isVisible());
  await press('Control+x');await size(2);
  const keys=editor.locator('.ad-keys');
  const clone=keys.locator('[data-command=clone] .ad-keycap').first();
  await clone.click();await press('Control+c');
  assert(await keys.locator('[role=status].ad-error').isVisible());
  await press('Escape');
  assert(await keys.isVisible());
  await clone.click();await press('b'); // work area start
  assert(await keys.locator('[role=status].ad-error').isVisible());
  await press('Escape');
  await clone.click();await press('u');
  await keys.locator('[data-action=save]').click();
  await editor.locator('#ad-view').focus();
  await press('u');await size(3);
  await press('Control+z');await size(2);
  await press('Shift+/');
  assert.equal(await clone.textContent(),'U');
  await keys.locator('[data-action="alertDesign.studioWindow.resetKeys"]').click();
  await keys.locator('[data-action=save]').click();
  await editor.locator('#ad-view').focus();
  await press('u');await size(2);
  await press('Space');await stage.locator('body[data-action="play"]').waitFor({state:'attached'});
  await press('Space');await stage.locator('body[data-action="seek"]').waitFor({state:'attached'});
  await press('Control+a');await press('Control+x');await size(0);
  await press('Control+v');await size(2);
  const total=editor.locator('#ad-prop-total');
  const current=editor.locator('#ad-prop-current');
  for(const type of ['poll','prediction']){
    if(type==='prediction'){
      await p.evaluate(()=>AlertEditorHost.launch({event:'prediction',blank:true}));
      await editor.waitForFunction(()=>document.querySelector('#ad-event').value==='prediction');
    }
    await editor.locator('#ad-tabs [data-action="sample"]').click();
    const list=editor.locator('#ad-sample-choices');
    assert.equal(await total.inputValue(),'100');
    await list.locator('xpath=ancestor::details').locator('summary').click();
    await list.fill('A, 5\nB，12\nC, 4');
    assert.equal(await current.inputValue(),'21');
    assert.equal(await total.inputValue(),'21');
    await list.fill('');
    assert.equal(await total.inputValue(),'0');
    await list.fill('D, 0\nE, 13');
    await total.fill(type==='prediction'?'91':'29');
    assert.equal(await current.inputValue(),'13');
  }
  await editor.locator('.ad-project-tab').nth(2).locator('button').first().click();
  assert.equal(await editor.locator('#ad-event').inputValue(),'poll');
  assert.equal(await total.inputValue(),'29');
  assert.equal(await current.inputValue(),'13');
  await editor.locator('[data-action="alertDesign.live.reset"]').click();
  assert.equal(await total.inputValue(),'100');
  await editor.locator('.ad-project-tab').first().locator('button').first().click();
  assert.equal(await editor.locator('#ad-event').inputValue(),'goal');
  await editor.locator('#ad-name').fill('Summer art');
  // The passive library change and the explicit return selection both read
  // the new library. Complete the superseded request while the newer one waits.
  const pending=[];
  let arrived;
  const both=new Promise(resolve=>{arrived=resolve;});
  const delay=route=>{pending.push(route);if(pending.length===2)arrived();};
  await p.route(origin+'/api/audience',delay);
  await editor.locator('#ad-apply').click();
  await Promise.race([both,new Promise((_,reject)=>setTimeout(()=>reject(Error('missing library reload')),12000).unref())]);
  const firstResponse=p.waitForResponse(r=>r.request()===pending[0].request());
  await pending[0].continue();
  await (await firstResponse).finished();
  await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  for(const route of pending.slice(1))await route.continue();
  await p.unroute(origin+'/api/audience',delay);
  await p.waitForFunction(()=>document.querySelector('.aud-artwork select').selectedOptions[0]?.text.includes('Summer art'));
  const art=await field('designId').inputValue();
  assert(art);
  assert.equal(designs.summary().active.goal,undefined);
  assert.equal(audience.control().goals.length,0);
  assert.equal(show.snapshot().active,null);
  await p.bringToFront();
  const marker=item('[data-marker="0"]');
  await marker.scrollIntoViewIfNeeded();
  const rect=await marker.boundingBox();
  assert(rect);
  const x=rect.x+rect.width/2,y=rect.y+rect.height/2;
  await p.mouse.move(x,y);
  await p.mouse.down();
  await p.mouse.move(x+35,y-22,{steps:4});
  await p.mouse.up();
  await p.waitForFunction(()=>document.getElementById('audience-display').value==='-1');
  const updated=Number(await field('x').inputValue());
  assert(updated>490 && updated<960);
  await field('x').locator('xpath=ancestor::details').locator('summary').click();
  await item('#audience-arrange').click();
  await item('#audience-arrange-undo').click();
  assert.equal(Number(await field('x').inputValue()),updated);
  const saved=p.waitForResponse(res=>res.url().endsWith('/api/audience/goals'));
  await item('#audience-save').click();
  assert.equal((await saved).status(),200);
  const [goal]=audience.control().goals;
  assert.equal(goal.placement.x,updated);
  assert.equal(goal.displays[0].placement.x,Number(initial));
  assert.equal(goal.displays[0].designId,art);
  assert.equal(goal.current,225);
  assert.equal(goal.total,0);
  assert.deepEqual(goal.entries,[]);
  assert.equal(goal.title,'Summer');
  assert.deepEqual(designs.summary().linked,[art]);

  await tab('alerts');
  await p.locator('[data-edit="superchat"]').click();
  const sample=item('.aud-preview-controls select[data-field=key]');
  assert.deepEqual(await sample.locator('option').evaluateAll(rows=>rows.map(o=>o.value)),E.variants.superchat);
  const add=item('#audience-add-route');
  await add.locator('xpath=ancestor::details').locator('summary').click();
  await add.click();await add.click();
  assert(await add.isDisabled());
  const routes=p.locator('.aud-route [data-field=key]');
  await routes.first().selectOption('superStickerEvent');
  assert.equal(await routes.last().inputValue(),'superChatEvent');
  await p.locator('.aud-route [data-field=designId]').first().selectOption('studio:pixels');
  const preview=p.waitForResponse(r=>r.url().endsWith('/api/audience/preview') &&
    r.request().postDataJSON().sample?.key==='superStickerEvent');
  await sample.selectOption('superStickerEvent');
  const {row}=await (await preview).json();
  assert.equal(row.payload.live.key,'superStickerEvent');
  assert.equal(row.design.visualEvent,'bits');
  assert.equal(audience.control().settings.channels.superchat.routes.length,0);

  await tab('activities');
  const provider=item('[data-provider=hype]');
  assert.equal(await provider.getAttribute('data-state'),'connecting');
  const prior=await field('enabled').isChecked();
  await field('enabled').locator('xpath=ancestor::label').click();
  panelChanged=()=>p.evaluate(()=>SocketClient['audience:changed']({})).catch(err=>errors.push(err.message));
  for(const state of ['ready','revoked']){
    indicators.audience.hype.state=state;
    audience.twitchChanged(indicators);
    await item('[data-provider=hype][data-state='+state+']').waitFor();
    assert.equal(await field('enabled').isChecked(),!prior);
    assert.equal(audience.control().settings.channels.hype.enabled,prior);
  }
  panelChanged=()=>{};
  assert.deepEqual(errors,[]);
});
