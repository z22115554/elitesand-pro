'use strict';
// Run with node --test tests/practice-card-fan-browser.test.js. Network is fully stubbed.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const rules = require('../server/services/practice-cards-data.gen.js');
const viewer = path.resolve(__dirname,'../cloudflare/cards-worker/viewer');
const scripts = require('../cloudflare/cards-worker/build.cjs').viewerScripts();
const helpers = scripts['viewer.js'].slice(scripts['viewer.js'].indexOf('function tr(source'), scripts['viewer.js'].indexOf("$('export').onclick"));
const assets = path.resolve(__dirname,'../public/vendor/practice-cards');
const playwright = (() => { try { return require('playwright'); } catch { return null; } })();
const executablePath = process.env.ELITESAND_TEST_CHROMIUM || playwright?.chromium.executablePath();
const host = 'https://cards.example';
const hex = (n, digits = 40) => n.toString(16).padStart(digits,'0');

test('viewer selects six locales without bundling desktop controls or changing any display tokens', () => {
  const { runInNewContext } = require('node:vm');
  const { catalogs } = require('../public/js/i18n');
  const language = (languages, query = '') => {
    const page = { window:{}, document:{documentElement:{},querySelectorAll:()=>[]}, URL,
      navigator:{languages}, location:{href:host+'/?lang='+query} };
    runInNewContext(scripts['locale.js'],page);
    return page.window.I18n;
  };
  assert.equal(language(['fr-FR','es-MX']).current(),'es');
  assert.equal(language(['zh-Hant-HK']).current(),'zh-TW');
  assert.equal(language(['ko-KR'],'zh_Hans_SG').current(),'zh-CN');
  assert.equal(language(['zh-TW'],'es-419').current(),'es');
  assert.equal(language(['ko-KR'],'unsupported').current(),'ko');
  assert.equal(language(['fr-FR']).current(),'en');
  const html = fs.readFileSync(path.join(viewer,'index.html'),'utf8');
  const sources = new Set([
    ...Array.from(html.matchAll(/>([^<>]*\p{Script=Han}[^<>]*)<|(?:aria-label|placeholder|alt)="([^"]+)"/gu),
      m=>(m[1]||m[2]).trim()),
    ...Array.from(scripts['viewer.js'].matchAll(/tr\('([^']+)'/g), m=>m[1]),
  ]);
  const placeholders = s => (s.match(/\{\w+\}/g)||[]).sort();
  for (const lang of ['zh-TW','zh-CN','en','es','ja','ko']) {
    const reader = language([lang]);
    assert.equal(reader.current(),lang);
    for (const source of sources) {
      const translated = reader.viewerText(source);
      if (lang==='en' || lang==='es' || lang==='ko') assert.doesNotMatch(translated,/\p{Script=Han}/u);
      assert.deepEqual(placeholders(translated),placeholders(source));
    }
    const display = reader.catalogs[lang];
    for (const {id} of rules.SERIES) assert.equal(display['practice.cards.design.'+id],catalogs[lang]['practice.cards.design.'+id]);
    for (const key of ['series.0','variant.hidden','reveal.tearGuide','print.fan','print.summary']) {
      assert.ok(display['practice.cards.'+key]);
      assert.equal(display['practice.cards.'+key], catalogs[lang]['practice.cards.'+key]);
    }
    assert.ok(Object.keys(display).every(key=>key.startsWith('practice.cards.')));
    assert.equal(display['practice.cards.shows.chatCommand'],undefined);
    assert.equal(display['practice.cards.dropConsent'],undefined);
  }
});

test('a claimed drop link reopens only its current local card on explicit click',async()=>{
  const src=fs.readFileSync(path.join(viewer,'viewer.js'),'utf8');
  const page=fs.readFileSync(path.join(viewer,'index.html'),'utf8');
  const a=hex(1),b=hex(2);
  async function setup(drop=a,existing=true,forward=null){
    const entries=new Map([a,b].map(id=>[id,{drop:id,opened:false,payload:{spec:{song:'同一首歌',singer:'同一位歌手'}}}]));
    if(!existing)entries.delete(a);
    const nodes={},shown=[],requests=[],gets=[],restored=[];
    const $=id=>nodes[id]??={hidden:['event','openClaimed'].includes(id),disabled:false,textContent:''};
    let nextRead,fail=false;
    const cards=async(op,id)=>{
      assert.equal(op,'get');gets.push(id);
      if(nextRead){const p=nextRead;nextRead=null;await p;}
      if(fail)throw Error('讀取失敗');
      return entries.get(id);
    };
    const show=async(row,play)=>shown.push([row.drop,play]);
    const request=async url=>{requests.push(url);return {json:async()=>({state:'active',expires:0})}};
    const start=src.lastIndexOf('\n(async () => {')+1;
    assert.ok(start>0);
    const boot=src.slice(start).replace('(async () => {','const boot=(async () => {');
    const runStart=src.includes('let runOwner = null;')?'let runOwner = null;':'async function run(action';
    const run=src.slice(src.indexOf(runStart),src.indexOf('// Only decode'));
    const api=Function('$','cards','show','request','drop','history','restoreCard','refresh',
      'let active=null, navigation=0, db, busy=false, retryTimer, guarded=false, token, widget;'+
      'const notice=s=>{$("notice").textContent=s}, openDB=async()=>({}),claim=()=>{};'+
      helpers+run+boot+';return {boot,leave(){navigation++},setActive(v){active=v}};')($,cards,show,request,drop,
        {state:forward?{viewerCard:forward}:null},async id=>restored.push(id),async()=>{});
    await api.boot;
    return {api,$,shown,requests,gets,restored,entries,fail:v=>{fail=v},waitRead:p=>{nextRead=p}};
  }
  const f=await setup();assert.equal(f.$('openClaimed').hidden,false);
  assert.match(page,/<button\b[^>]*\bid="openClaimed"[^>]*\bhidden[^>]*>[^<]+<\/button>/);
  assert.deepEqual(f.shown,[]);assert.deepEqual(f.requests,[]);assert.deepEqual(f.gets,[a]);
  const click=()=>f.$('openClaimed').onclick();
  await click();f.entries.get(a).opened=true;await click();
  assert.deepEqual(f.shown,[[a,true],[a,false]]);assert.deepEqual(f.gets,[a,a,a]);
  let release;f.waitRead(new Promise(resolve=>release=resolve));const pending=click();f.api.leave();release();await pending;
  f.api.setActive({drop:b});await click();f.api.setActive(null);
  assert.equal(f.shown.length,2);
  f.fail(true);f.waitRead(new Promise(resolve=>release=resolve));const staleError=click();f.api.leave();release();await staleError;
  assert.notEqual(f.$('notice').textContent,'無法讀取本機卡冊，請再試一次。');
  await click();assert.equal(f.$('notice').textContent,'無法讀取本機卡冊，請再試一次。');assert.equal(f.$('openClaimed').disabled,false);
  f.fail(false);await click();assert.equal(f.shown.length,3);
  f.entries.delete(a);await click();assert.equal(f.$('openClaimed').hidden,true);assert.match(f.$('notice').textContent,/不在本機卡冊/);
  assert.deepEqual(f.shown,[[a,true],[a,false],[a,false]]);assert.deepEqual(f.requests,[]);assert.deepEqual([...f.entries.keys()],[b]);
  const album=await setup(null);assert.equal(album.$('openClaimed').hidden,true);assert.deepEqual(album.requests,[]);
  const fresh=await setup(a,false);assert.equal(fresh.$('openClaimed').hidden,true);assert.deepEqual(fresh.requests,['/v1/drops/'+a]);
  const history=await setup(a,true,b);assert.deepEqual(history.restored,[b]);assert.deepEqual(history.shown,[]);assert.deepEqual(history.requests,[]);
});

function entry(i) {
  const spec = rules.makeSpec({source:'practice',sample:false,song:'測試曲目 ' + i,score:99.8,singer:i%2?'冬音':'夏音',
    stats:[100,98,99],createdAt:'2026-12-01T01:23:45Z',seriesId:rules.SERIES[i%4].id,editionId:'ST',number:0});
  Object.assign(spec, {source:'audience',mintId:hex(i,32),
    variant:{pool:hex(9,32),slot:hex(i,32),number:i===1?1:0,limit:i===1?5:0,hidden:i===1}});
  return {payload:{drop:hex(i),spec},signature:hex(i,64),received:Date.now()-i*1000,opened:true};
}

test('claiming a pack already saved by another tab uses its committed opening state',async()=>{
  const source=fs.readFileSync(path.join(viewer,'viewer.js'),'utf8');
  const section=(from,to)=>source.slice(source.indexOf(from),source.indexOf(to,source.indexOf(from)));
  const handlers=section('async function claim()', 'let retryTimer;') + section(source.includes('let runOwner = null;')?'let runOwner = null;':'async function run(action', '// Only decode') +
    section("$('claim').onclick = () => run(claim);",'(async () => {');
  async function click({first=null,winner=null,error,failRead=false}={}){
    const drop='synthetic-pack', shown=[], reads=[], notices=[], nodes={claim:{},event:{hidden:true}};
    const stored={drop,opened:!!winner?.opened,payload:{spec:{mintId:'winner'}}};
    let claims=0,adds=0;
    const cards=async (op,arg)=>{
      if(op==='get'){assert.equal(arg,drop);reads.push(arg);if(reads.length===1)return first;if(failRead)throw Error('read failed');return winner?stored:null;}
      assert.equal(op,'add');adds++;if(error)throw error;if(winner||failRead)throw Object.assign(Error('duplicate'),{name:'ConstraintError'});
    };
    const request=async()=>{claims++;return {json:async()=>({payload:{spec:{mintId:'incoming'}},signature:'local-fixture'})};};
    const show=(row,play)=>shown.push([row.payload.spec.mintId,row.opened,play]);
    const runClick=Function('drop','cards','request','show','$','notice','localStorage','guestId','refresh',`
      let busy=false,retryTimer,guarded=false,token='',widget=null;
      `+helpers+handlers+'return $("claim").onclick;')(drop,cards,request,show,id=>nodes[id],s=>notices.push(s),{setItem(){},removeItem(){}},()=> 'local',async()=>{});
    assert.equal(claims,0);assert.equal(shown.length,0);
    await runClick();
    return {shown,claims,adds,reads:reads.length,notice:notices.at(-1)};
  }
  for(const opened of [false,true]){
    assert.deepEqual(await click({winner:{opened}}),{shown:[['winner',opened,!opened]],claims:1,adds:1,reads:2,notice:''});
    assert.deepEqual(await click({first:{opened,payload:{spec:{mintId:'cached'}}}}),
      {shown:[['cached',opened,!opened]],claims:0,adds:0,reads:1,notice:''});
  }
  assert.deepEqual(await click(),{shown:[['incoming',false,true]],claims:1,adds:1,reads:1,notice:''});
  for(const [config,notice,reads] of [[{error:Error('write failed')},'write failed',1],[{failRead:true},'read failed',2],
    [{error:Object.assign(Error('duplicate'),{name:'ConstraintError'})},'duplicate',2]]){
    assert.deepEqual(await click(config),{shown:[],claims:1,adds:1,reads,notice});
  }
});

test('six mobile viewer languages preserve the signed card, chat command and live status', {
  skip:!playwright || !fs.existsSync(executablePath), timeout:240000,
}, async t => {
  const browser = await playwright.chromium.launch({executablePath,headless:true,args:['--disable-background-networking','--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page = await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:360,height:640},locale:'es-MX',reducedMotion:'reduce'});
  page.setDefaultTimeout(30000);
  // This reduced-motion test covers six complete viewer sessions. Draw the
  // focused card once per locale, without continuously repainting a static
  // foil surface while the browser handles clipboard and status actions.
  const start=Date.now();
  await page.clock.install({time:start});
  await page.clock.pauseAt(start+5000);
  const errors=[], sent=[];
  const item=entry(1);
  item.payload.spec.song='歌曲 · Original';
  item.payload.spec.singer='StreamName';
  const {catalogs} = require('../public/js/i18n');
  page.on('pageerror',err=>errors.push(err.message));
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'clipboard',{value:{async writeText(text){window.copied=text;}}});
  });
  await page.route('**/*', async route=>{
    const request=route.request(), url=new URL(request.url()), p=url.pathname;
    if (url.origin!==host) return route.abort();
    if (p==='/viewer.js' || p==='/locale.js') return route.fulfill({contentType:'text/javascript',body:scripts[p.slice(1)]});
    if (p==='/' || p==='/viewer.css') return route.fulfill({path:path.join(viewer,p==='/'?'index.html':'viewer.css')});
    if (p.startsWith('/vendor/practice-cards/')) return route.fulfill({path:path.join(assets,p.slice('/vendor/practice-cards/'.length))});
    if (p==='/v1/verify/batch') return route.fulfill({json:{valid:[true]}});
    if (p==='/v1/show/code' || p==='/v1/show/status') {
      sent.push(request.postDataJSON());
      return route.fulfill({json:p.endsWith('code')?{code:'ABCD2345',command:'!Álbum_2',expires:Date.now()+180000}:
        {state:'singing',position:4,seconds:30}});
    }
    return route.abort();
  });
  for (const [locale,button] of [['es','Mostrar en vivo'],['zh-TW','直播秀卡'],['zh-CN','直播秀卡'],
    ['ja','配信で公開'],['ko','방송에 표시'],['en','Show on stream']]) {
    await page.goto(host+'/' + (locale==='es'?'':'?lang='+locale));
    assert.equal(await page.getAttribute('html','lang'),locale);
    if (locale==='es') await page.setInputFiles('#file',{name:'album.json',mimeType:'application/json',
      buffer:Buffer.from(JSON.stringify({version:1,cards:[item]}))});
    await page.waitForSelector('#list button');
    const title=catalogs[locale]['practice.cards.design.'+item.payload.spec.seriesId];
    assert.equal(await page.textContent('#list strong'),title);
    assert.ok((await page.textContent('#list')).includes(item.payload.spec.song));
    await page.click('#viewMode');
    assert.ok((await page.locator('#guide h3').first().textContent()).includes(catalogs[locale]['practice.cards.series.0']));
    await page.click('#viewMode');
    await page.click('#list button');
    await page.waitForSelector('#showCard');
    await page.clock.fastForward(40);
    assert.equal(await page.textContent('#showCard'),button);
    const stamp=await page.textContent('#stamp');
    assert.ok(stamp.includes(title),locale+' '+stamp);
    assert.ok(stamp.includes(catalogs[locale]['practice.cards.variant.hidden']));
    if (process.env.CARD_TEST_SCREENSHOTS) await page.screenshot({path:path.join(process.env.CARD_TEST_SCREENSHOTS,'card-'+locale+'.png')});
    await page.click('#showCard');
    await page.waitForSelector('#showCommand');
    assert.equal(await page.textContent('#showSong'),item.payload.spec.song);
    assert.equal(await page.inputValue('#showCommand'),'!Álbum_2 ABCD2345');
    await page.click('#copyCommand');
    assert.equal(await page.evaluate(()=>window.copied),'!Álbum_2 ABCD2345');
    await page.click('#copyCode');
    assert.equal(await page.evaluate(()=>window.copied),'ABCD2345');
    await page.click('#checkShow');
    await page.locator('#showResult').filter({hasText:'30'}).waitFor();
    const details=await page.evaluate(()=>({
      labels:['showTitle','copyCommand','copyCode','showTime','showResult','showStatus','checkShow','closeShow']
        .map(id=>document.getElementById(id).textContent).join(' '),
      fits:['copyCommand','copyCode','showDialog','actions','showCard'].every(id=>{
        const node=document.getElementById(id);
        return node.scrollWidth<=node.clientWidth+1;
      })
    }));
    if (['es','en','ko'].includes(locale)) assert.doesNotMatch(details.labels,/\p{Script=Han}/u);
    assert.ok(details.fits,locale+' controls must fit on a phone');
    if (process.env.CARD_TEST_SCREENSHOTS) await page.screenshot({path:path.join(process.env.CARD_TEST_SCREENSHOTS,'show-'+locale+'.png')});
    assert.deepEqual(sent.splice(0),Array(2).fill({payload:item.payload,signature:item.signature}));
    assert.deepEqual(errors,[]);
  }
});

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
      return route.fulfill({json:{code:'ABCDZ234',expires:Date.now()+180000,...(codeRequests===2?{command:'!carta'}:{})}});
    }
    if (p === '/v1/show/status') {
      if (++statusRequests===2) return route.abort('internetdisconnected');
      return route.fulfill({json:{state:'singing',position:3}});
    }
    if (p.startsWith('/v1/drops/')) return route.fulfill({json:{state:'full',singer:'夏音',song:'試唱',grade:'LR'}});
    if (p === '/viewer.js' || p === '/locale.js') return route.fulfill({contentType:'text/javascript',body:scripts[p.slice(1)]});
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
  await page.waitForSelector('#showCommand');
  assert.equal(await page.inputValue('#showCommand'),'!carta ABCDZ234');
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable:true, value:{ async writeText(text) { window.copied = text; } },
    });
  });
  await page.tap('#copyCommand');
  assert.equal(await page.evaluate(()=>window.copied),'!carta ABCDZ234');
  await page.tap('#copyCode');
  assert.equal(await page.evaluate(()=>window.copied),'ABCDZ234');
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
  await page.click('#showCard');
  await page.waitForSelector('#showCommand');
  assert.equal(await page.inputValue('#showCommand'),'!秀卡 ABCDZ234');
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

// Run the deployed album rendering and input handlers with a synthetic DOM.
// This fixture has no account, server calls, WebGL or decoded artwork.
function inputFixture() {
  const vm = require('node:vm');
  const source = fs.readFileSync(path.join(viewer, 'viewer.js'), 'utf8');
  const start = source.indexOf('const thumbs = new IntersectionObserver');
  const end = source.indexOf('const options =', start);
  assert.ok(start >= 0 && end > start);
  let madeCanvases = 0, repaints = 0;
  class Element {
    constructor(tag, id) { Object.assign(this, {tag,id,children:[],value:'',checked:false}); }
    append(...children) { this.children.push(...children); }
    prepend(...children) { this.children.unshift(...children); }
    replaceChildren(...children) {
      if (this.id === 'list') repaints++;
      this.children = children;
    }
    set textContent(value) { this.text = String(value); this.children = []; }
    get textContent() { return this.text || ''; }
    add(option) { this.append(option); }
    get selectedIndex() { return this.children.findIndex(option => option.value === this.value); }
    set selectedIndex(index) { this.value = this.children[index]?.value || ''; }
    setAttribute() {}
  }
  const ids = new Map();
  const $ = id => {
    if (!ids.has(id)) ids.set(id, new Element('control', id));
    return ids.get(id);
  };
  const entries = Array.from({length:1200}, (_,i) => ({
    drop: 'fixture-'+i, opened:true, received:i,
    payload:{spec:{song:'Synthetic song '+i,singer:['冬音','夏音','秋音'][i%3],seriesId:'S01-001',
      grade:'SR',createdAt:'2026-01-01T00:00:00Z'}},
    materials:{print:{id:i}},
  }));
  const ctx = {
    $, cardTitles:{'S01-001':'synthetic design'}, drop:null,
    IntersectionObserver:class { observe() {} disconnect() {} },
    document:{createElement(tag){if (tag === 'canvas') madeCanvases++; return new Element(tag);},
      createTextNode:String},
    localStorage:{getItem:()=>null}, Option:class {constructor(label,value){Object.assign(this,{label,value});}},
    cards:async action=>{assert.equal(action,'getAll');return entries;},
  };
  const refresh = vm.runInNewContext(helpers+source.slice(start,end)+'\nrefresh',ctx);
  return { $, refresh, counters:()=>({repaints,madeCanvases}), entries,
    input(value,isComposing=false) { $('search').value=value; $('search').oninput({isComposing}); } };
}

test('audience album never rebuilds thumbnails for uncommitted IME input, and commits once', async () => {
  const f=inputFixture();
  await f.refresh();
  const search=f.$('search'), list=f.$('list');
  assert.equal(list.children.length,1200);
  const begin=f.counters();
  search.oncompositionstart?.();
  for(const preedit of ['s','su','s','冬','to','冬音','冬','冬音']) {
    f.input(preedit,true);
    assert.equal(list.children.length,1200,'retain the committed album during composition');
    assert.deepEqual(f.counters(),begin);
  }
  search.value='冬音';
  search.oncompositionend?.();
  assert.equal(list.children.length,400);
  assert.equal(f.$('count').textContent,'400 / 1200');
  assert.deepEqual(f.counters(),{repaints:begin.repaints+1,madeCanvases:begin.madeCanvases+400});
  // Some browsers send an ordinary input immediately after compositionend.
  f.input('冬音');
  assert.deepEqual(f.counters(),{repaints:begin.repaints+1,madeCanvases:begin.madeCanvases+400});
  f.input('Synthetic song');
  assert.equal(list.children.length,1200,'ordinary keyboard search remains immediate');
});

test('an album refresh, sort, or composition cancel keeps the committed query until a new word is accepted', async () => {
  const f=inputFixture();
  await f.refresh();
  const search=f.$('search'), list=f.$('list');
  f.input('冬音'); assert.equal(list.children.length,400);
  search.oncompositionstart?.();
  f.input('partial',true);
  f.$('sort').value='rarity'; f.$('sort').onchange();
  assert.equal(list.children.length,400);
  await f.refresh(); assert.equal(list.children.length,400);
  search.value='冬音'; search.oncompositionend?.(); // canceled composition
  assert.equal(list.children.length,400);
  search.oncompositionstart?.();
  f.input('summer',true);
  search.value='夏音'; search.oncompositionend?.();
  assert.equal(list.children.length,400);
  assert.match(list.children[0].children[1].children[1].textContent,/夏音/);
  f.$('clear').onclick();
  assert.equal(search.value,'');
  assert.equal(list.children.length,1200);
  f.input('秋音',true); // composition input emitted without compositionstart
  assert.equal(list.children.length,1200);
  f.input('秋音'); assert.equal(list.children.length,400);
});

test('viewer share composes the complete public front at its native dimensions', async () => {
  // Run the shipped engine and viewer button handler without browser/GPU.
  // Canvas records drawing operations; the fixture does not claim pixel fidelity.
  const vm = require('node:vm');
  const objects=new Map(), exported=[], sizes=new WeakMap(), unreadable=new Set();
  let nextUrl=0, poster;
  const objectURL={createObjectURL(value){const id='blob:fixture-'+ ++nextUrl;objects.set(id,value);return id},
    revokeObjectURL(id){objects.delete(id)}};
  class Node {
    width=300; height=150; children=[]; dataset={};
    style={setProperty(){},removeProperty(){}};
    classList={toggle(){},add(){},remove(){}};
    addEventListener(){} removeEventListener(){}
    append(...nodes){this.children.push(...nodes)}
    appendChild(child){this.append(child);return child}
    getBoundingClientRect(){return {x:0,y:0,width:320,height:448}}
    getContext(type){
      if(type!=='2d')return null;
      const gradient=()=>({addColorStop(){}});
      return this.context ||= new Proxy({canvas:this,draws:[],text:[],
        drawImage(input,...coords){this.draws.push({input,coords})},
        fillText(s){this.text.push(String(s))},strokeText(s){this.text.push(String(s))},
        getImageData:(x,y,w,h)=>({data:new Uint8ClampedArray(w*h*4).fill(255)}),
        createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4).fill(255)}),
        measureText:s=>({width:String(s).length*9}),
        createLinearGradient:gradient,createRadialGradient:gradient,createConicGradient:gradient,
        createPattern:()=>({setTransform(){}}),
      },{get:(target,key)=>key in target?target[key]:()=>{}});
    }
    toBlob(callback){poster=this;callback(new Blob(['fixture'],{type:'image/png'}))}
    toDataURL(type='image/webp'){exported.push(this);return 'data:'+type+';base64,RklGRg=='}
  }
  const create=()=>new Node();
  const document={createElement:create,createElementNS:create,documentElement:create(),body:create(),
    fonts:{load:async()=>[],ready:Promise.resolve()},addEventListener(){},removeEventListener(){}};
  const context={document,Blob,URL:objectURL,performance:{now:()=>0},crypto,devicePixelRatio:1,
    innerWidth:1920,innerHeight:1080,navigator:{userAgent:'fixture'},setTimeout,clearTimeout,
    requestAnimationFrame(){return 1},cancelAnimationFrame(){},addEventListener(){},removeEventListener(){},
    matchMedia:()=>({matches:false}),console:{log(){},error(){},warn(){}},Path2D:class{},DOMMatrix:class{},
    Image:class {
      width=16;height=16;naturalWidth=16;naturalHeight=16;
      set src(value){this.blob=objects.get(value);this.path=value;
        if(sizes.has(this.blob))[this.width,this.height,this.naturalWidth,this.naturalHeight]=sizes.get(this.blob);
        if(this.onload)queueMicrotask(()=>this.onload())}
      async decode(){if(unreadable.has(this.blob))throw Error('fixture unreadable image')}
    }};
  context.window=context.self=context;
  vm.runInNewContext(fs.readFileSync(path.join(assets,'card-engine.js'),'utf8'),context);
  const engine=context.PracticeCardEngine;
  const source=fs.readFileSync(path.join(viewer,'viewer.js'),'utf8');
  const handlers=source.slice(source.indexOf('async function poster(entry)'),source.indexOf("$('send').onclick"));
  function trace(canvas,seen=new Set()){
    if(!canvas||seen.has(canvas))return {draws:[],text:[]};
    seen.add(canvas);
    const draws=[], text=[...(canvas.context?.text||[])];
    for(const {input} of canvas.context?.draws||[]){
      draws.push(input);const nested=trace(input,seen);
      draws.push(...nested.draws);text.push(...nested.text);
    }
    return {draws,text};
  }
  const specFor=seriesId=>rules.makeSpec({song:'Synthetic song',singer:'Fixture singer',score:97.4,key:'+0',
    stats:[80,95,90],seriesId,editionId:'ST',number:0,seed:42,mintId:'PRIVATE-MINT-FIXTURE',
    createdAt:'2026-12-01T01:23:45Z',sample:false,source:'audience'});
  const modern=specFor(rules.SERIES[0].id);
  // A real engine publication intentionally bakes base + subject, not the
  // foreground frame. The saved front is reconstructed from the public spec.
  await engine.audienceMaterials({portrait:{assetId:'fixture-portrait'}},
    [{...modern,source:'practice'}],async()=>new Blob(['synthetic portrait'],{type:'image/png'}));
  const baked=exported[0];
  assert(baked);
  assert(!trace(baked).text.includes('97.40'),'the baked base has no score text');
  async function share(spec,withArt,dim,damaged=false){
    const print=new Blob(['synthetic print'],{type:'image/webp'}),depth=new Blob(['unused depth']),stamp=new Blob(['unused signature']);
    sizes.set(print,[...dim,...dim]);
    if(damaged)unreadable.add(print);
    const entry={payload:{spec},received:Date.now(),materials:withArt?{print,depth,stamp}:undefined};
    const nodes={},$=key=>nodes[key]||=create();
    vm.runInNewContext(helpers+handlers,{document,Blob,File,URL:objectURL,
      createImageBitmap:async blob=>({blob,width:dim[0],height:dim[1],close(){}}),
      engine,$,cardTitles:{[spec.seriesId]:'Title'},serial:v=>v.number+'/'+v.limit,active:entry,
      shareGeneration:0,shareURL:null,shareFile:null,options:{open:true},navigator:{}});
    await $('share').onclick();
    if(damaged){
      assert.notEqual($('sharePreview').hidden,false);
      assert.match($('shareHint').textContent,/圖片製作失敗/);
      assert.equal($('share').disabled,false);
      return;
    }
    assert.equal($('sharePreview').hidden,false,$('shareHint').textContent);
    assert.deepEqual([poster.width,poster.height],[1080,1600]);
    const [placement]=poster.context.draws;
    const card=placement.input, all=trace(card);
    if(spec.seriesId===modern.seriesId)assert(all.text.includes('97.40'),'the exported face must contain the performance score');
    assert.deepEqual([card.width,card.height],dim);
    assert(Math.abs(placement.coords[2]/placement.coords[3]-dim[0]/dim[1])<1e-8);
    assert.equal(all.draws.filter(x=>x.blob===print).length,withArt?1:0);
    if(withArt)assert(!all.draws.some(x=>/\/art\/(neon|koi|cloud|forest|ember|arcade)\.webp$/.test(x.path||'')),
      'a custom card must never substitute a built-in portrait');
    assert(!all.draws.some(x=>x.blob===depth||x.blob===stamp));
    assert(!all.text.some(s=>s.includes('PRIVATE-MINT-FIXTURE')));
    assert.equal(card.context.draws.length,withArt?2:3);
    const frame=card.context.draws.at(-1).input;
    assert(frame.context.text.includes('Synthetic song'),'same decorated frame as the normal front');
    return frame.context.text;
  }
  for(const [spec,dim] of [[modern,[720,1040]],[specFor(rules.SERIES[9].id),[950,1330]]]){
    const custom=await share(spec,true,dim);
    const standard=await share(spec,false,dim);
    assert.deepEqual(custom,standard,'the claimed image must be drawn under its own card frame');
    if(spec===modern)assert(custom.includes('97.40'));
  }
  await share(modern,true,[950,1330]); // preserve another accepted legacy print resolution
  await share(modern,true,[720,1040],true); // unreadable material must not substitute different artwork
});

function fanMetaTab(src, db, active) {
  const section = (start,end) => {
    const a = src.indexOf(start), b = src.indexOf(end,a);
    if (a < 0 || b < a) throw Error('missing viewer section: '+start);
    return src.slice(a,b);
  };
  // Use the shipped mark handlers and the actual theatre reveal callback.
  return Function('db','active', `
    const nodes = {}, $ = id => nodes[id] ||= {setAttribute(){}};
    const hints = [], notice = text => hints.push(text), markButtons = () => {};
    let failRefresh=false, refresh = async () => { if (failRefresh) throw Error("read failed"); };
    let engine, engineScript=null, reveal, navigation=1, skipped=false, zoom=1;
    const main={}, clearTouches=()=>{}, highlights=()=>{};
    const window={PracticeCardEngine:{unpackCard:async()=>({}),openInTheatre:async()=>{},
      mountTheatre:(refs,cbs)=>{reveal=cbs.onReveal;}}};
    ` + section('function tr(source', "$('export').onclick") + section('function cards(method','function endMessage(') +
    section("for (const key of ['pinned','favorite'])", "$('eventName').onsubmit") +
    section('async function displayCard(', 'function hide(') +
    'return {active,$,hints,failRefresh:()=>{failRefresh=true;},mark:k=>$(k).onclick(),reveal:async leave=>{await displayCard(active,true,1);const done=reveal();if(leave)navigation++;await done;}};'
  )(db,active);
}

// Store reads and writes are structured clones. Like overlapping IndexedDB
// readwrite transactions on one object store, each turn starts after the prior
// turn commits. A failed commit discards the entire turn, including its put.
function fanMetaStore(entry) {
  let row=structuredClone(entry), tail=Promise.resolve(), abortNext=false, writes=0;
  const db={transaction(name,mode) {
    assert.equal(name,'cards');
    assert.equal(mode,'readwrite');
    const tx={}, requests=[];
    let working, wrote=false;
    tx.objectStore=()=>({
      get(id){const req={};requests.push(()=>{req.result=working?.drop===id?structuredClone(working):undefined;req.onsuccess?.();});return req;},
      put(value){working=structuredClone(value);wrote=true;return {};},
    });
    // Baseline puts before the transaction's turn (unlike the candidate, which
    // puts in get.onsuccess). Save that staged write rather than losing it.
    tail=tail.then(()=>{
      if (!wrote) working=structuredClone(row);
      for (const op of requests) op();
      if (abortNext) {abortNext=false;tx.error=Error('write aborted');tx.onabort();return;}
      if (wrote) {row=working;writes++;}
      tx.oncomplete();
    });
    return tx;
  }};
  return {db,read:()=>structuredClone(row),fail:()=>{abortNext=true;},del:()=>{row=undefined;},writes:()=>writes};
}

test('viewer commits only the intended card mark across stale tabs, including late reveals',async()=>{
  const src=fs.readFileSync(path.join(viewer,'viewer.js'),'utf8');
  const card={drop:'local-dummy',payload:{spec:{mintId:'sample'}},materials:{front:'existing'},
    annotation:'preserve other fields',opened:true,pinned:false,favorite:false};
  for (const order of [['favorite','pin'],['pin','favorite']]) {
    const store=fanMetaStore(card), a=fanMetaTab(src,store.db,structuredClone(card)), b=fanMetaTab(src,store.db,structuredClone(card));
    await Promise.all([a.mark(order[0]),b.mark(order[1])]);
    assert.deepEqual(store.read(),{...card,pinned:true,favorite:true});
  }
  const store=fanMetaStore({...card,opened:false});
  const slow=fanMetaTab(src,store.db,store.read()), live=fanMetaTab(src,store.db,store.read());
  await live.reveal();
  const other=fanMetaTab(src,store.db,store.read());
  await live.mark('favorite');
  await other.mark('favorite'); // both buttons said "add"; the second is not a toggle of the DB value
  await live.mark('pin');
  await slow.reveal();
  assert.deepEqual(store.read(),{...card,pinned:true,favorite:true});
  assert.equal(store.writes(),3); // opened, favorite, pinned; repeated reveal/mark were no-ops
  await live.mark('favorite'); await live.mark('pin'); // explicit removals still work
  assert.deepEqual(store.read(),card);
  const stale=fanMetaTab(src,store.db,{...card,opened:false});
  store.del(); await stale.reveal(); assert.equal(store.read(),undefined); assert.equal(stale.active.opened,false);
});

test('viewer does not confirm an aborted card write or resurrect a missing card',async()=>{
  const src=fs.readFileSync(path.join(viewer,'viewer.js'),'utf8');
  const card={drop:'local-dummy',opened:false,payload:{spec:{}}}, store=fanMetaStore(card);
  const tab=fanMetaTab(src,store.db,store.read());
  const old=fanMetaTab(src,store.db,store.read());
  store.fail();
  await old.reveal(true);
  assert.deepEqual(old.hints,[]);
  store.fail(); await tab.reveal();
  assert.equal(tab.active.opened,false);
  assert.deepEqual(store.read(),card);
  assert.match(tab.hints.at(-1),/未儲存/);
  await tab.reveal(); assert.equal(tab.active.opened,true);
  store.fail(); await tab.mark('favorite');
  assert.equal(tab.active.favorite,undefined);
  assert.equal(store.read().favorite,undefined);
  assert.match(tab.$('shareHint').textContent,/未能儲存/);
  tab.failRefresh(); await tab.mark('favorite'); assert.equal(store.read().favorite,true);
  assert.match(tab.$('shareHint').textContent,/^已儲存/);
  store.del(); await tab.mark('pin');
  assert.equal(store.read(),undefined);
  assert.equal(tab.active.pinned,undefined);
  assert.equal(tab.$('pin').disabled,false);
});

test('viewer marks from two same-origin pages commit to the real IndexedDB', {
  skip:!playwright || !fs.existsSync(executablePath) || !fs.existsSync(path.join(viewer,'viewer.js')),
  timeout:30000,
}, async t => {
  const browser=await playwright.chromium.launch({executablePath,headless:true,args:['--disable-background-networking']});
  t.after(()=>browser.close());
  const ctx=await browser.newContext(), url=host+'/album';
  await ctx.route('**/*',route=>route.request().url()===url
    ? route.fulfill({contentType:'text/html',body:'<!doctype html><title>offline album</title>'}) : route.abort());
  const a=await ctx.newPage(), b=await ctx.newPage(), src=fs.readFileSync(path.join(viewer,'viewer.js'),'utf8');
  const card={drop:'dummy',opened:true,payload:{spec:{}},pinned:false,favorite:false};
  for (const [i,page] of [a,b].entries()) {
    await page.goto(url);
    await page.evaluate(async ({factory,src,card,seed})=>{
      const db=await new Promise((resolve,reject)=>{
        const r=indexedDB.open('local-test',1);
        r.onupgradeneeded=()=>r.result.createObjectStore('cards',{keyPath:'drop'});
        r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
      });
      if(seed) await new Promise((resolve,reject)=>{
        const tx=db.transaction('cards','readwrite');tx.objectStore('cards').add(card);
        tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
      });
      window.fixture=Function('return ('+factory+')')()(src,db,card);
      window.read=()=>new Promise((resolve,reject)=>{
        const get=db.transaction('cards').objectStore('cards').get(card.drop);
        get.onsuccess=()=>resolve(get.result);get.onerror=()=>reject(get.error);
      });
    },{factory:fanMetaTab.toString(),src,card,seed:i===0});
  }
  await Promise.all([a.evaluate(()=>fixture.mark('favorite')),b.evaluate(()=>fixture.mark('pin'))]);
  assert.deepEqual(await a.evaluate(()=>read()),{...card,pinned:true,favorite:true});
});

// An optional display preference must not hide a readable local album.
// Exercise the shipped viewer script and its request/transaction callbacks;
// DOM, IndexedDB storage and picture output are inert synthetic equivalents.
async function optionalEventLabelViewer({denyRead=false, absent=false}={}){
  const vm=require('node:vm');
  const poolA=hex(101,32),poolB=hex(102,32);
  const make=(i,pool)=>{
    const {payload,signature,received,opened}=entry(i);
    if(pool) payload.spec.variant.pool=pool;
    else delete payload.spec.variant;
    return {drop:payload.drop,payload,signature,received,opened};
  };
  const initial=[make(1,poolA),make(2,poolB),make(3,null)];
  const stores=new Map(initial.map(x=>[x.drop,structuredClone(x)]));
  const labels=new Map([['es-event-'+poolB,'Other custom event']]);
  if(!absent)labels.set('es-event-'+poolA,'Original custom title');
  const reads=[],writes=[],dbOps=[];
  let failRead=denyRead,failWrite=false,external=0,previews=0,openings=0;
  const nodes=new Map(),history={state:null,pushState(v){this.state=v},replaceState(v){this.state=v},back(){}};
  class N{
    constructor(tag='',id=''){Object.assign(this,{tag,id,hidden:false,checked:false,disabled:false,value:'',children:[],
      selectedIndex:0,style:{},open:false,classList:{add(){},remove(){},toggle(){}}});this._text='';}
    get isConnected(){return true}
    set textContent(v){this._text=String(v);this.children=[]}
    get textContent(){return this._text+this.children.map(n=>typeof n==='string'?n:n.textContent).join('')}
    append(...args){this.children.push(...args)}
    prepend(...args){this.children.unshift(...args)}
    replaceChildren(...args){this._text='';this.children=[...args]}
    add(node){this.append(node)}
    setAttribute(){}
    removeAttribute(name){delete this[name]}
    remove(){}
    addEventListener(){}
    closest(){return null}
    querySelector(){return new N('button')}
    showModal(){this.open=true}
    close(){if(this.open){this.open=false;this.onclose?.()}}
    getContext(){return {createLinearGradient:()=>({addColorStop(){}}),fillRect(){},strokeRect(){},fillText(){},save(){},restore(){},
      beginPath(){},roundRect(){},clip(){},drawImage(){}}}
    toBlob(done){previews++;done(new Blob(['mock PNG output'],{type:'image/png'}));}
  }
  const by=id=>{if(!nodes.has(id))nodes.set(id,new N('node',id));return nodes.get(id)};
  const main=new N('main'),body=new N('body');
  const document={getElementById:by,createElement:tag=>new N(tag),createTextNode:text=>String(text),querySelector:()=>main,body,head:new N('head')};
  by('albumTools').hidden=by('export').hidden=true;by('sort').value='recent';by('event').hidden=true;by('eventLabelWarning').hidden=true;
  const db={transaction(){
    let pending=0;
    const tx={objectStore(){return {
      getAll(){dbOps.push('getAll');return req(()=>[...stores.values()])},
      get(k){dbOps.push('get');return req(()=>stores.get(k))},
      put(value){dbOps.push('put');return req(()=>{stores.set(value.drop,structuredClone(value));return value})}
    }}};
    function req(op){
      const r={};
      pending++;
      queueMicrotask(()=>{
        r.result=structuredClone(op());
        r.onsuccess?.();
        pending--;
        if(pending===0)queueMicrotask(()=>tx.oncomplete?.());
      });
      return r;
    }
    return tx;
  }};
  const indexedDB={open(){const r={result:db};queueMicrotask(()=>r.onsuccess());return r}};
  const localStorage={
    getItem(k){
      reads.push(k);assert.ok(k.startsWith('es-event-'),'Stored cards never need a guest identity or claim to browse');
      if(failRead&&k==='es-event-'+poolA)throw Object.assign(Error('fixture optional name access denied'),{name:'SecurityError'});
      return labels.get(k)||null
    },
    setItem(k,v){
      assert.ok(k.startsWith('es-event-'));writes.push([k,v]);
      if(failWrite)throw Error('fixture storage denied');
      labels.set(k,v)
    }
  };
  const engine={unpackCard:async()=>({}),mountTheatre(){},openInTheatre:async()=>{openings++},cancelSpin(){},unmountTheatre(){},
    renderThumb:async canvas=>{canvas.width=950;canvas.height=1330;},renderShareFront:async canvas=>{canvas.width=950;canvas.height=1330;}};
  const window={PracticeCardEngine:engine,matchMedia:()=>({matches:true}),addEventListener(){},scrollTo(){}};
  const ctx={window,document,indexedDB,localStorage,history,location:{href:'https://fixture.invalid/'},
    navigator:{canShare:()=>false,share:()=>{external++;throw Error('No share outside fixture');}},
    URL,Blob,File,Option:class{constructor(text,value){Object.assign(this,{text,value});}},
    IntersectionObserver:class{observe(){}disconnect(){}unobserve(){}},scrollY:0,innerHeight:600,performance,
    setTimeout,clearTimeout,setInterval,clearInterval,console,fetch:()=>{external++;throw Error('No external requests');}};
  const titles=Object.fromEntries(rules.SERIES.map(s=>[s.id,s.name]));
  const script=fs.readFileSync(path.join(viewer,'viewer.js'),'utf8').replace('/*CATALOGUE*/{}',JSON.stringify(titles));
  vm.runInNewContext(script,ctx);
  const settle=async()=>{for(let i=0;i<5;i++)await new Promise(r=>setImmediate(r))};
  await settle();
  const openA=async()=>{const button=by('list').children.find(n=>n.tag==='button'&&n.textContent.includes('測試曲目 1'));assert.ok(button);await button.onclick();};
  return {by,poolA,poolB,labels,reads,writes,dbOps,stores,initial,openA,settle,
    readAllowed:v=>{failRead=!v},writeAllowed:v=>{failWrite=!v},counts:()=>({external,previews,openings})};
}

test('an unreadable optional activity label never hides other stored cards, favorites or local share preview',async()=>{
  const html=fs.readFileSync(path.join(viewer,'index.html'),'utf8');
  assert.match(html,/<button id="saveEventLabel">/);
  assert.match(html,/<p id="eventLabelWarning" role="status" hidden>/);
  const f=await optionalEventLabelViewer({denyRead:true});
  assert.deepEqual(f.dbOps,['getAll']);
  assert.equal(f.by('count').textContent,'3');
  assert.equal(f.by('list').children.filter(n=>n.tag==='button').length,3);
  assert.match(f.by('list').textContent,/冬音 · 活動 00065/);
  assert.match(f.by('list').textContent,/Other custom event/);
  assert.equal(f.by('export').hidden,false);
  assert.equal(f.by('notice').textContent,'');
  assert.equal(f.writes.length,0);
  // Both activity filters are selectable when only one optional label fails.
  f.by('campaign').value=f.poolA;f.by('campaign').onchange();
  assert.equal(f.by('count').textContent,'1 / 3');
  f.by('clear').onclick();f.by('viewMode').onclick();
  assert.equal(f.by('guide').hidden,false);
  f.by('viewMode').onclick();
  assert.equal(f.by('count').textContent,'3');
  await f.openA();
  f.by('options').onclick();
  assert.equal(f.by('optionsDialog').open,true);
  assert.equal(f.by('eventLabel').disabled,true);
  assert.equal(f.by('saveEventLabel').disabled,true);
  assert.equal(f.by('eventLabelWarning').hidden,false);
  f.by('eventLabel').value='';await f.by('eventName').onsubmit({preventDefault(){}});
  assert.equal(f.writes.length,0);assert.equal(f.labels.get('es-event-'+f.poolA),'Original custom title');
  await f.by('favorite').onclick();
  assert.equal(f.stores.get(f.initial[0].drop).favorite,true);
  await f.by('share').onclick();
  assert.equal(f.by('sharePreview').hidden,false);assert.match(f.by('download').href,/^blob:/);
  assert.equal(f.by('send').hidden,true);
  assert.equal(f.by('eventLabelWarning').hidden,false);
  f.by('closeOptions').onclick();
  assert.equal(f.by('sharePreview').hidden,true);
  assert.deepEqual(f.counts(),{external:0,previews:1,openings:1});
  assert.equal(f.stores.size,3);assert.equal(f.writes.length,0);
});

test('a display label recovers only after a readable reopen; explicit known-empty rename and write errors retain the old name',async()=>{
  const f=await optionalEventLabelViewer();
  assert.match(f.by('list').textContent,/Original custom title/);
  await f.openA();f.readAllowed(false);
  f.by('options').onclick();assert.equal(f.by('optionsDialog').open,true);
  assert.equal(f.by('eventLabel').disabled,true);
  f.readAllowed(true);
  // Recovery alone must not rewrite or silently enable a blank field.
  await f.by('eventName').onsubmit({preventDefault(){}});
  assert.equal(f.writes.length,0);
  f.by('closeOptions').onclick();f.by('options').onclick();
  assert.equal(f.by('eventLabelWarning').hidden,true);
  assert.equal(f.by('eventLabel').disabled,false);
  assert.equal(f.by('saveEventLabel').disabled,false);
  assert.equal(f.by('eventLabel').value,'Original custom title');
  // A later read failure just before submitting must not overwrite the old name.
  f.by('eventLabel').value='Unconfirmed rename';f.readAllowed(false);
  await f.by('eventName').onsubmit({preventDefault(){}});
  assert.equal(f.writes.length,0);
  assert.equal(f.by('saveEventLabel').disabled,true);
  assert.equal(f.labels.get('es-event-'+f.poolA),'Original custom title');
  f.readAllowed(true);f.by('closeOptions').onclick();f.by('options').onclick();
  assert.equal(f.by('eventLabel').value,'Original custom title');
  f.by('eventLabel').value='Explicit rename';f.writeAllowed(false);
  await f.by('eventName').onsubmit({preventDefault(){}});
  assert.match(f.by('shareHint').textContent,/未能儲存/);
  assert.equal(f.labels.get('es-event-'+f.poolA),'Original custom title');
  f.writeAllowed(true);await f.by('eventName').onsubmit({preventDefault(){}});
  assert.equal(f.labels.get('es-event-'+f.poolA),'Explicit rename');
  assert.match(f.by('list').textContent,/Explicit rename/);
  assert.equal(f.dbOps.includes('put'),false);
  assert.equal(f.counts().external,0);

  const empty=await optionalEventLabelViewer({absent:true});
  await empty.openA();empty.by('options').onclick();
  assert.equal(empty.by('eventLabel').value,'');
  assert.equal(empty.by('eventLabel').disabled,false);
  assert.equal(empty.writes.length,0);
  empty.by('eventLabel').value='New custom title';await empty.by('eventName').onsubmit({preventDefault(){}});
  assert.equal(empty.labels.get('es-event-'+empty.poolA),'New custom title');
  assert.equal(empty.writes.length,1);
  assert.equal(empty.dbOps.includes('put'),false);assert.equal(empty.counts().external,0);
});

// Exercise the actual album row handlers, run guard, show/displayCard/hide,
// and popstate handler; only the model/DOM/network boundaries are synthetic.
function pendingViewerNavigation(source,{delay="unpack",guide=false,cold=false}={}) {
  const section=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
  const rows=[1,2,3].map(n=>({...entry(n),drop:hex(n)}));
  const nodes=new Map(), events=new Map(), awaiting=new Map(), reads=new Map(), io=new Map(), builds=[], mounts=[], notices=[], requests=[], added=[], downloads=[], scripts=[];
  function node(){return {children:[],hidden:false,disabled:false,textContent:'',value:'',checked:false,remove(){this.removed=true},
    classList:{add(){},remove(){},toggle(){}},setAttribute(){},close(){},click(){downloads.push(this.download)},
    getBoundingClientRect:()=>({top:0,bottom:0}),scrollIntoView(){},append(...items){this.children.push(...items)},
    prepend(...items){this.children.unshift(...items)},replaceChildren(...items){this.children=items;}};}
  const $=id=>{if(!nodes.has(id))nodes.set(id,node());return nodes.get(id)};
  const main={inert:false}, doc={body:{scrollTop:0},head:{append:script=>scripts.push(script)},querySelector:()=>main,createElement:node,createTextNode:s=>s};
  let theatreGeneration=0;
  const pending=(id,record)=>new Promise((resolve,reject)=>{
    const list=awaiting.get(id)||[];list.push(err=>err?reject(Error(err)):resolve(record));awaiting.set(id,list);
  });
  const engine={unpackCard({id,spec}){builds.push(id);return delay==='unpack'?pending(id,{id,spec}):Promise.resolve({id,spec})},
    mountTheatre(){theatreGeneration++},unmountTheatre(){theatreGeneration++},
    async openInTheatre(record){const g=theatreGeneration;if(delay==='open')await pending(record.id,record);if(g===theatreGeneration)mounts.push(record.id)}};
  const window={PracticeCardEngine:cold?undefined:engine,addEventListener:(name,fn)=>events.set(name,fn),scrollTo(){}};
  let stack=[null],cursor=0;
  const pop=()=>{const state=stack[cursor];setImmediate(()=>events.get('popstate')({state}))};
  const history={get state(){return stack[cursor]},get depth(){return stack.length},get cursor(){return cursor},
    pushState(s){stack=stack.slice(0,cursor+1);stack.push(structuredClone(s));cursor++},
    replaceState(s){stack[cursor]=structuredClone(s)},back(){if(cursor){cursor--;pop()}},
    forward(){if(cursor<stack.length-1){cursor++;pop()}}};
  const notice=text=>{notices.push(text);$('notice').textContent=text};
  const incoming={...entry(99),drop:hex(99)};
  function cards(action,arg){
    if(action==='get')return new Promise((resolve,reject)=>reads.set(arg,err=>err?reject(Error(err)):resolve(rows.find(r=>r.drop===arg))));
    if(action==='getAllKeys')return Promise.resolve(rows.map(r=>r.drop));
    if(action==='getAll'||action==='add')return new Promise(resolve=>io.set(action,value=>{if(action==='add')added.push(arg);resolve(value)}));
    throw Error(action);
  }
  const request=async (url)=>{requests.push(url);return {json:async()=>url.endsWith('/claim')?incoming:{valid:[true]}}};
  const api=Function('$','rows','document','window','history','notice','cards','guide','request','drop',`
    let engine, active=null, busy=false, retryTimer, guarded=false, token='', widget=null;
    const URL={createObjectURL:()=> 'blob:fixture',revokeObjectURL(){}},setTimeout=()=>0,innerHeight=840,
      localStorage={setItem(){},removeItem(){}},guestId=()=> 'fixture';
    const collection=rows, albumSearch='', guideMode=guide, cardTitles=Object.fromEntries(rows.map(r=>[r.payload.spec.seriesId,'Card'])), ranks=['LR','UR','SSR','SR','R','N'];
    const groups=['Fixture'], matchesGroup=()=>Object.keys(cardTitles);
    const narrowed=()=>rows.slice(),added=()=>false,poolName=()=>'',serial=()=>'',thumbs={disconnect(){}},scrollY=0;
    const clearTouches=()=>{},resetAward=()=>{},options={close(){}},reduced={matches:true},highlights=()=>{},
      setCardMeta=async()=>{},refresh=async()=>{};
    `+ section('function tr(source', "$('export').onclick")+section("$('export').onclick",'let retryTimer;')+
      section(source.includes('let runOwner = null;')?'let runOwner = null;':'async function run(action','// Only decode')+section('function catalogue(list)','async function refresh()')+
      section('let albumScroll','// A single touch')+section("$('back').onclick","$('skip').onclick")+section("$('replay').onclick","(async () => {") + `
    renderAlbum();
    return {run,active:()=>active,busy:()=>busy};
  `)($,rows,doc,window,history,notice,cards,guide,request,incoming.drop);
  const buttons=guide?$('guide').children[1].children:$('list').children;
  const drain=async()=>{for(let i=0;i<18;i++)await Promise.resolve()};
  return {rows,buttons,builds,mounts,notices,$,main,api,drain,requests,added,downloads,incoming,scripts,
    loadEngine(result){const script=scripts.at(-1);if(result==='loaded')window.PracticeCardEngine=engine;
      if(result==='error')script.onerror();else script.onload()},
    finishIO:(action,value)=>io.get(action)(value),hasIO:action=>io.has(action),
    settleClaimRead:()=>{assert.ok(reads.has(incoming.drop),'claim must start after leaving the old card');reads.get(incoming.drop)()},finishClaim:()=>awaiting.get(incoming.payload.spec.mintId).at(-1)(),
    click:n=>buttons[n].onclick(),back(){history.replaceState(null);events.get('popstate')({state:null})},
    forward(n){history.replaceState({viewerCard:rows[n].drop});events.get('popstate')({state:history.state})},
    async browserBack(){history.back();await new Promise(r=>setImmediate(r));await drain()},
    async browserForward(){history.forward();await new Promise(r=>setImmediate(r));await drain()},
    async returnAlbum(){ $('back').onclick({type:'click'});await new Promise(r=>setImmediate(r));await drain()},
    history,settleRead:(n,error)=>reads.get(rows[n].drop)(error),clearHistory(){history.replaceState(null)},
    finish:(n,error,instance=-1)=>awaiting.get(rows[n].payload.spec.mintId)?.at(instance)?.(error),id:n=>rows[n].payload.spec.mintId,
  };
}

test('returning to the audience album during a card load immediately allows another card without an old completion owning its controls',async()=>{
  const source=fs.readFileSync(path.join(viewer,'viewer.js'),'utf8');
  for(const delay of ['unpack','open'])for(const guide of [false,true])for(const error of [undefined,'old image failed']){
    const f=pendingViewerNavigation(source,{delay,guide});
    const first=f.click(0);await f.drain();assert.deepEqual(f.builds,[f.id(0)]);
    f.back();assert.equal(f.api.active(),null);assert.equal(f.main.inert,false);
    const second=f.click(1);await f.drain();
    assert.deepEqual(f.builds,[f.id(0),f.id(1)],'the old load must not pin the album after Back');
    assert.equal(f.buttons[0].disabled,false);
    f.$('notice').textContent='new details';
    f.finish(0,error);await first;
    assert.equal(f.$('notice').textContent,'new details');assert.equal(f.buttons[1].disabled,true);
    await f.click(2);assert.deepEqual(f.builds,[f.id(0),f.id(1)],'the second load retains its own guard');
    f.finish(1);await second;assert.deepEqual(f.mounts,[f.id(1)]);
    assert.equal(f.buttons[1].disabled,false);assert.equal(f.api.active().drop,f.rows[1].drop);
  }
});

test('browser Back cannot release an in-flight non-navigation viewer action',async()=>{
  const f=pendingViewerNavigation(fs.readFileSync(path.join(viewer,'viewer.js'),'utf8'));
  let done;const mutation=f.api.run(()=>new Promise(r=>{done=r}),f.$('restore'));
  f.back();await f.click(0);assert.deepEqual(f.builds,[]);assert.equal(f.$('restore').disabled,true);
  done();await mutation;
  const next=f.click(0);await f.drain();assert.deepEqual(f.builds,[f.id(0)]);f.finish(0);await next;
});


test('a current card-load failure still reports its error and returns to the audience album',async()=>{
  const source=fs.readFileSync(path.join(viewer,'viewer.js'),'utf8');
  for(const hasHistory of [true,false]){
    const f=pendingViewerNavigation(source,{delay:'open'});
    const failed=f.click(0);await f.drain();if(!hasHistory)f.clearHistory();
    f.finish(0,'current model failed');await failed;await new Promise(r=>setImmediate(r));
    assert.equal(f.$('notice').textContent,'current model failed');
    assert.equal(f.api.active(),null);assert.equal(f.buttons[0].disabled,false);
    const next=f.click(1);await f.drain();f.finish(1);await next;assert.deepEqual(f.mounts,[f.id(1)]);
  }
});

test('leaving a card replay releases the view guard but not the following card',async()=>{
  const f=pendingViewerNavigation(fs.readFileSync(path.join(viewer,'viewer.js'),'utf8'),{delay:'open'});
  const first=f.click(0);await f.drain();f.finish(0);await first;
  const replay=f.$('replay').onclick();await f.drain();f.back();
  const next=f.click(1);await f.drain();assert.deepEqual(f.builds,[f.id(0),f.id(0),f.id(1)]);
  f.finish(0);await replay;assert.equal(f.buttons[1].disabled,true);
  f.finish(1);await next;assert.deepEqual(f.mounts,[f.id(0),f.id(1)]);
});

test('a failed history read from a discarded card does not overwrite the current card notice',async()=>{
  const f=pendingViewerNavigation(fs.readFileSync(path.join(viewer,'viewer.js'),'utf8'));
  f.forward(0);f.back();const next=f.click(1);await f.drain();
  f.$('notice').textContent='current details';f.settleRead(0,'old history read failed');await f.drain();
  assert.equal(f.$('notice').textContent,'current details');assert.equal(f.buttons[1].disabled,true);
  f.finish(1);await next;assert.deepEqual(f.mounts,[f.id(1)]);
});


test('cancelling a local view never releases actual claim, import or export operations',async()=>{
  const source=fs.readFileSync(path.join(viewer,'viewer.js'),'utf8');
  for(const action of ['claim','import','export']){
    const f=pendingViewerNavigation(source,{delay:'open'});
    const prior=f.click(0);await f.drain();f.back();
    let mutation;
    if(action==='claim'){
      mutation=f.$('claim').onclick();await f.drain();f.settleClaimRead();await f.drain();
      assert.equal(f.hasIO('add'),true);
    }else if(action==='import'){
      const {payload,signature}=f.incoming;
      f.$('file').files=[{text:async()=>JSON.stringify({version:1,cards:[{payload,signature}]})}];
      mutation=f.$('file').onchange();await f.drain();assert.equal(f.hasIO('add'),true);
    }else{
      mutation=f.$('export').onclick();await f.drain();assert.equal(f.hasIO('getAll'),true);
    }
    f.$('notice').textContent=action+' still running';f.finish(0);await prior;
    assert.equal(f.$('notice').textContent,action+' still running');assert.equal(f.api.busy(),true);
    f.back();await f.click(1);assert.deepEqual(f.builds,[f.id(0)]);
    if(action==='export'){
      f.finishIO('getAll',f.rows);await mutation;
      assert.equal(f.downloads.length,1);assert.equal(f.requests.length,0);
    }else{
      f.finishIO('add');await f.drain();
      if(action==='claim'){f.finishClaim();await mutation;assert.equal(f.mounts[0],f.incoming.payload.spec.mintId)}
      else await mutation;
      assert.deepEqual(f.added.map(e=>e.drop),[f.incoming.drop]);
      assert.equal(f.requests.length,1);
    }
    assert.equal(f.api.busy(),false);
    f.back();const next=f.click(1);await f.drain();f.finish(1);await next;
    assert.equal(f.mounts.at(-1),f.id(1));
  }
});

test('browser Forward restores its saved card and Back returns to an immediately usable album',async()=>{
  const f=pendingViewerNavigation(fs.readFileSync(path.join(viewer,'viewer.js'),'utf8'),{delay:'open'});
  f.forward(0);f.settleRead(0);await f.drain();f.finish(0);await f.drain();
  assert.deepEqual(f.mounts,[f.id(0)]);assert.equal(f.api.active().drop,f.rows[0].drop);
  f.back();const next=f.click(1);await f.drain();f.finish(1);await next;assert.deepEqual(f.mounts,[f.id(0),f.id(1)]);
});


test('a first card-engine download is shared across Back and a new card, with a fresh retry after failure',async()=>{
  const source=fs.readFileSync(path.join(viewer,'viewer.js'),'utf8');
  for(const result of ['loaded','error','missing-global']){
    const f=pendingViewerNavigation(source,{cold:true,delay:'open'});
    const first=f.click(0);await f.drain();assert.equal(f.scripts.length,1);
    f.back();const second=f.click(1);await f.drain();
    assert.equal(f.scripts.length,1,'a new view must join the existing script load');
    assert.deepEqual(f.builds,[]);f.loadEngine(result);await f.drain();await first;
    if(result==='loaded'){
      assert.deepEqual(f.builds,[f.id(1)]);f.finish(1);await second;
      assert.deepEqual(f.mounts,[f.id(1)]);
    }else{
      await second;await new Promise(r=>setImmediate(r));
      assert.equal(f.$('notice').textContent,'無法載入卡片引擎，請重試。');
      assert.equal(f.scripts[0].removed,true);assert.equal(f.api.active(),null);
      const retry=f.click(2);await f.drain();assert.equal(f.scripts.length,2);
      f.loadEngine('loaded');await f.drain();f.finish(2);await retry;assert.deepEqual(f.mounts,[f.id(2)]);
    }
  }
});


test('an explicit album choice replaces a pending Forward card, leaving Back to the album and Forward to the new card',async()=>{
  const source=fs.readFileSync(path.join(viewer,'viewer.js'),'utf8');
  for(const initialComplete of [false,true])for(const restorePhase of ['read','unpack']){
    const f=pendingViewerNavigation(source,{delay:'unpack'});
    const initial=f.click(0);await f.drain();
    if(initialComplete){f.finish(0,null,0);await initial;}
    assert.deepEqual([f.history.depth,f.history.cursor,f.history.state.viewerCard],[2,1,f.rows[0].drop]);
    await f.browserBack();assert.equal(f.history.state,null);
    await f.browserForward();assert.equal(f.history.state.viewerCard,f.rows[0].drop);
    if(restorePhase==='unpack'){f.settleRead(0);await f.drain();assert.equal(f.api.active().drop,f.rows[0].drop)}
    else assert.equal(f.api.active(),null);
    const next=f.click(1);await f.drain();assert.equal(f.api.active().drop,f.rows[1].drop);
    assert.deepEqual([f.history.depth,f.history.cursor,f.history.state.viewerCard],[2,1,f.rows[1].drop],
      'the current card owns the current history entry, not a new step after abandoned A');
    if(restorePhase==='read'){f.settleRead(0);await f.drain()}
    else {f.finish(0,null,1);await f.drain()}
    if(!initialComplete){f.finish(0,'old card failed',0);await initial}
    f.finish(1);await next;assert.equal(f.mounts.at(-1),f.id(1));
    await f.returnAlbum();assert.equal(f.api.active(),null);assert.equal(f.history.state,null);assert.equal(f.history.cursor,0);
    await f.browserForward();assert.equal(f.history.state.viewerCard,f.rows[1].drop);f.settleRead(1);await f.drain();
    f.finish(1);await f.drain();assert.equal(f.api.active().drop,f.rows[1].drop);assert.equal(f.mounts.at(-1),f.id(1));
  }
});

test('choosing the same card during a pending Forward read and replaying it does not duplicate history',async()=>{
  const source=fs.readFileSync(path.join(viewer,'viewer.js'),'utf8');
  const f=pendingViewerNavigation(source,{delay:'unpack'});
  const first=f.click(0);await f.drain();f.finish(0);await first;
  await f.browserBack();await f.browserForward();assert.equal(f.api.active(),null);
  const same=f.click(0);await f.drain();assert.deepEqual([f.history.depth,f.history.cursor],[2,1]);
  f.settleRead(0);await f.drain();f.finish(0);await same;
  const replay=f.$('replay').onclick();await f.drain();assert.deepEqual([f.history.depth,f.history.cursor],[2,1]);
  f.finish(0);await replay;await f.returnAlbum();assert.equal(f.history.state,null);assert.equal(f.api.active(),null);
});
