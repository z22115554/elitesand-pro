'use strict';
// Run with node --test tests/practice-card-fan-browser.test.js. Network is fully stubbed.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const rules = require('../server/services/practice-cards-data.gen.js');
const viewer = path.resolve(__dirname,'../cloudflare/cards-worker/viewer');
const assets = path.resolve(__dirname,'../public/vendor/practice-cards');
const playwright = (() => { try { return require('playwright'); } catch { return null; } })();
const executablePath = process.env.ELITESAND_TEST_CHROMIUM || playwright?.chromium.executablePath();
const host = 'https://cards.example';
const hex = (n, digits = 40) => n.toString(16).padStart(digits,'0');

function entry(i) {
  const spec = rules.makeSpec({source:'practice',sample:false,song:'測試曲目 ' + i,score:99.8,singer:i%2?'冬音':'夏音',
    stats:[100,98,99],createdAt:'2026-12-01T01:23:45Z',seriesId:rules.SERIES[i%4].id,editionId:'ST',number:0});
  Object.assign(spec, {source:'audience',mintId:hex(i,32),
    variant:{pool:hex(9,32),slot:hex(i,32),number:i===1?1:0,limit:i===1?5:0,hidden:i===1}});
  return {payload:{drop:hex(i),spec},signature:hex(i,64),received:Date.now()-i*1000,opened:true};
}

test('mobile album: batch restore and resume, controls, share and status', {
  skip:!playwright || !fs.existsSync(executablePath) || !fs.existsSync(path.join(viewer,'viewer.js')), timeout:90000,
}, async t => {
  const browser = await playwright.chromium.launch({executablePath,headless:true,args:['--disable-background-networking','--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page = await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:360,height:640},locale:'zh-TW'});
  page.setDefaultTimeout(15000);
  // 雲端機器沒有顯示卡，軟體繪圖一格要好幾秒，每次點擊都會逾時。只省掉上色這一步，
  // 著色器編譯、開卡流程、操作與分享圖照跑；有顯示卡的電腦（發版前的本機測試）仍完整繪圖。
  if (process.env.GITHUB_ACTIONS) await page.addInitScript(()=>{
    for (const gl of [WebGLRenderingContext,WebGL2RenderingContext]) for (const draw of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced']) {
      if (gl.prototype[draw]) gl.prototype[draw] = ()=>{};
    }
  });
  const errors = [], batches = [];
  let codeRequests = 0, statusRequests = 0;
  const shot = async name => {
    if (process.env.CARD_TEST_SCREENSHOTS) await page.screenshot({path:path.join(process.env.CARD_TEST_SCREENSHOTS,name+'.png')});
  };
  const titles = Object.fromEntries(rules.SERIES.map(s=>[s.id,s.name]));
  page.on('pageerror',err=>errors.push(err.message));
  await page.route('**/*', async route => {
    const req = route.request(), u = new URL(req.url());
    if (u.origin !== host) return route.abort();
    const p = u.pathname;
    if (p === '/v1/verify/batch') {
      const cards = req.postDataJSON().cards;
      batches.push(cards.length);
      if (batches.length===2) return route.fulfill({status:429,headers:{'Retry-After':'4'}});
      if (batches.length===4) return route.abort('internetdisconnected');
      return route.fulfill({json:{valid:cards.map(c=>c.signature!==hex(33,64))}});
    }
    if (p === '/v1/show/code') {
      if (++codeRequests===1) return route.abort('internetdisconnected');
      return route.fulfill({json:{code:'ABCDZ234',expires:Date.now()+180000}});
    }
    if (p === '/v1/show/status') {
      if (++statusRequests===2) return route.abort('internetdisconnected');
      return route.fulfill({json:{state:'singing',position:3}});
    }
    if (p.startsWith('/v1/drops/')) return route.fulfill({json:{state:'full',singer:'夏音',song:'試唱',grade:'LR'}});
    if (p === '/viewer.js') return route.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.join(viewer,'viewer.js'),'utf8').replace('/*CATALOGUE*/{}',JSON.stringify(titles))});
    if (p.startsWith('/vendor/practice-cards/')) return route.fulfill({path:path.join(assets,p.slice('/vendor/practice-cards/'.length))});
    if (p === '/' || p === '/viewer.css') return route.fulfill({path:path.join(viewer,p === '/'?'index.html':'viewer.css')});
    return route.abort();
  });
  await page.goto(host+'/?drop='+hex(99));
  await page.getByText('本場卡包已發完。').waitFor();
  assert.equal(await page.isVisible('#claim'),false);
  const records = Array.from({length:33},(_,i)=>entry(i+1));
  records.push(records[0]);
  await page.setInputFiles('#file',{name:'cards.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({version:1,cards:records}))});
  await page.waitForFunction(()=>document.querySelector('#transferInfo').textContent.includes('秒後'));
  await page.click('#cancelImport');
  await page.waitForFunction(()=>document.querySelector('#count').textContent==='20');
  await page.click('#continueImport');
  await page.waitForFunction(()=>document.querySelector('#count').textContent==='32');
  assert.match(await page.textContent('#transferInfo'),/重複 1 張 · 無效 1 張/);
  assert.deepEqual(batches,[20,13,13]);
  const upload = async body => {
    const picker = page.waitForEvent('filechooser');
    await page.tap('#restore');
    assert.ok(await page.locator('#transfer').evaluate(el=>el.getBoundingClientRect().bottom<0));
    await (await picker).setFiles({name:'cards.json',mimeType:'application/json',buffer:Buffer.from(body)});
  };
  const panelVisible = async () => assert.ok(await page.locator('#transfer').evaluate(el=>{
    const bounds = el.getBoundingClientRect();
    return bounds.top>=0 && bounds.bottom<=innerHeight && bounds.height>0;
  }));
  await upload(JSON.stringify({version:1,cards:[entry(33)]}));
  await page.waitForSelector('#continueImport');
  await panelVisible();
  assert.match(await page.textContent('#transferInfo'),/驗證中斷/);
  await upload('{');
  await page.getByText(/無法讀取檔案/).waitFor();
  await panelVisible();
  await page.tap('#continueImport');
  await page.getByText(/完成.*無效 1 張/).waitFor();
  await upload('null');
  await page.getByText('請選擇聲嶼卡冊備份。').waitFor();
  await panelVisible();
  assert.doesNotMatch(await page.textContent('#transferInfo'),/完成/);
  assert.equal(await page.isVisible('#continueImport'),false);
  await page.reload();
  await page.waitForFunction(()=>document.querySelector('#count').textContent==='32');
  await page.click('#viewMode');
  await shot('guide');
  assert.match(await page.locator('#guide h3').first().textContent(),/3 \/ 3/);
  await page.click('#viewMode');
  await page.fill('#search','冬音');
  assert.equal(await page.locator('#list button').count(),16);
  await page.click('#clear');
  await shot('list');
  await page.locator('#list button').first().click();
  await page.waitForSelector('#actions:not([hidden])');
  await page.waitForTimeout(600);
  await shot('theatre');
  await page.click('#options');await page.click('#favorite');await page.click('#pin');
  await page.fill('#eventLabel','冬日歌回');await page.click('#eventName button');
  await page.click('#share');
  await page.waitForSelector('#sharePreview:not([hidden])');
  await shot('poster');
  assert.equal(await page.locator('#sharePreview').evaluate(im=>im.naturalWidth),1080);
  await page.click('#closeOptions');
  assert.equal(await page.textContent('#showCard'),'直播秀卡');
  await page.click('#showCard');
  assert.equal(await page.textContent('#showTitle'),'在直播中秀卡');
  await page.getByText(/無法連線/).waitFor();
  await page.tap('#newCode');
  await page.tap('#checkShow');
  await page.getByText(/送出時排第 3 位/).waitFor();
  assert.ok(await page.isDisabled('#checkShow'));
  const rect = await page.locator('#checkShow').boundingBox();
  await page.touchscreen.tap(rect.x+10,rect.y+10);
  assert.equal(statusRequests,1);
  assert.match(await page.textContent('#checkShow'),/秒後再查詢/);
  assert.match(await page.textContent('#showResult'),/送出時排第 3 位/);
  await shot('cooldown');
  await page.tap('#checkShow');
  await page.waitForSelector('#checkError');
  assert.match(await page.textContent('#checkError'),/無法連線/);
  assert.match(await page.textContent('#showResult'),/送出時排第 3 位/);
  await shot('status-offline');
  await page.click('#closeShow');
  await page.click('#back');await page.waitForSelector('#obs-root',{state:'hidden'});
  await page.click('#filter');await page.check('#favorites');
  assert.equal(await page.locator('#list button').count(),1);
  assert.match(await page.textContent('#list'),/置頂.*最愛/);
  assert.match(await page.textContent('#campaign'),/冬日歌回/);
  await shot('filters');
  await page.locator('#list button').first().click();
  await page.click('#replay');
  await page.waitForSelector('#stage.secret',{state:'attached'});
  await page.click('#automatic');
  await page.waitForSelector('#award:not([hidden])',{timeout:35000});
  await page.waitForTimeout(900);
  await shot('special');
  assert.match(await page.textContent('#award'),/隱藏款揭曉.*首張限定/);
  await page.click('#back');
  assert.deepEqual(errors,[]);
});
