'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');
const {LOCALES, catalogs} = require('../public/js/i18n');
const E = require('../public/js/alert-events');
const R = require('../public/js/alert-routing');

const root = path.join(__dirname,'..','public');
const origin = 'http://127.0.0.1';
const snapshots = process.env.ELITESAND_NAV_SCREENSHOTS;

// Use the shipped navigation, request controls, alert panel and tour. No
// accounts, real audience events or additional servers are involved.
function fixture() {
  const html = fs.readFileSync(path.join(root,'index.html'),'utf8');
  function section(start, end) {
    const a = html.indexOf(start), b = html.indexOf(end,a+start.length);
    assert.ok(a >= 0 && b > a,start);
    return html.slice(a,b);
  }
  return [
    '<!doctype html><meta charset="utf-8">',
    ...['base','panel','player-mode','audience-panel','audience-hub','onboarding-tour']
      .map(id=>'<link rel="stylesheet" href="/css/'+id+'.css">'),
    '<body>',section('<div id="tour-welcome"', '</nav>'),'</nav>',
    section('<div class="main">','</header>'),'</header><div class="content">',
    ...['karaoke','settings','setlist','twitch','general'].map(id =>
      '<div class="view '+(id==='karaoke'?'is-active':'')+'" data-view="'+id+'"></div>'),
    section('<div class="view content-col" data-view="public-request">','<!-- /view public-request -->'),
    section('<div class="view content-col" data-view="overlay-show">','<!-- /view overlay-show -->'),
    '</div></div></div>',
    '<script>',
    'localStorage.setItem("elite-public-request-tour-v1", JSON.stringify({version:1,status:"completed"}));',
    'window.trips=[]; window.playback=0;',
    'window.SocketClient={connected:()=>true,on(){}};',
    'window.AlertEditorHost={bindings(){}};window.AudienceCanvas={};window.AlertDesign={choices:()=>[]};',
    'document.addEventListener("keydown",e=>{if(e.code==="Space"){playback++;e.preventDefault();}});',
    'document.addEventListener("view:change",e=>trips.push(e.detail.view));',
    'document.addEventListener("audience:navigate",e=>trips.push(e.detail));',
    'document.addEventListener("onboarding:step",e=>document.body.dataset.step=e.detail.id);',
    '</script>',
    ...['pin-auth','i18n','alert-events','alert-routing','audience-fields','audience-channels',
      'audience-hub','app-audience','live-slim','new-badges','onboarding-tour','nav'].map(id=>'<script src="/js/'+id+'.js"></script>'),
  ].join('\n');
}

test('audience navigation: primary page, shortcuts, keyboard, locales, known anchors and guided details', {
  skip:process.env.ELITESAND_SKIP_BROWSER_TESTS==='1',timeout:45000,
}, async t => {
  const browser = await chromium.launch({executablePath:process.env.ELITESAND_TEST_BROWSER||undefined,
    args:['--no-sandbox','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
  t.after(()=>browser.close());
  const page = await browser.newPage({locale:'zh-TW',viewport:{width:1440,height:900}});
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  const markup = fixture();
  const settings = R.settings({});
  for (const type of E.native) settings.channels[type]={enabled:false,designId:''};
  const model = {settings,local:true,goals:[],activities:[],
    revisions:{channels:Object.fromEntries(E.inputs.map(name=>[name,'1'])),goals:{},layout:'1'},
    library:{items:[],examples:[],active:{},linked:[],staged:[]},youtube:{source:'onecomme',state:'idle'}};
  await page.route('**/*',route=>{
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/') return route.fulfill({contentType:'text/html; charset=utf-8',body:markup});
    if (url.pathname === '/alert-show/catalog.json') return route.fulfill({json:{}});
    if (url.pathname === '/api/audience') return route.fulfill({json:model});
    if (url.pathname === '/api/audience/shortcuts') return route.fulfill({json:{items:[]}});
    if (url.pathname === '/api/audience/overview') return route.fulfill({json:{queued:[],waiting:[],recent:[]}});
    if (url.pathname === '/api/audience/preview') return route.fulfill({json:{}});
    if (/^\/(js|css|fonts|img)\/[\w.-]+$/.test(url.pathname)) {
      const file = path.join(root,url.pathname);
      if (fs.existsSync(file)) return route.fulfill({path:file});
    }
    return route.abort();
  });
  const button = id => page.locator('[data-nav="'+id+'"]');
  const main = button('overlay-show');
  const active = () => page.locator('.view.is-active').getAttribute('data-view');
  async function verify() {
    assert.equal(await active(),'overlay-show');
    assert.equal(await page.locator('.nav-group--primary .nav-item.active').getAttribute('data-nav'),'overlay-show');
    assert.equal(await main.getAttribute('aria-current'),'page');
    assert.ok(await page.locator('#subnav').isHidden());
    assert.equal(await main.evaluate(el=>el.parentElement.classList.contains('nav-group--primary')),true);
    assert.equal(await page.locator('.page-title').textContent(),await main.locator('.nav-label').textContent());
    assert.deepEqual(errors,[]);
  }

  await page.goto(origin);
  assert.equal(await main.count(),1);
  assert.equal(await main.getAttribute('data-parent'),null);
  await button('settings').click();
  await page.keyboard.press('ArrowRight');
  assert.ok(await main.evaluate(el=>el===document.activeElement));
  await page.keyboard.press('Space');
  await verify();
  await page.locator('.aud-overview').waitFor();
  await button('settings').click();
  await button('setlist').click();
  await page.locator('#output-open-overlay-show').click();
  await verify();
  await button('settings').click();
  assert.equal(await active(),'setlist');
  await button('twitch').click();
  await button('public-request').click();
  await page.locator('#public-request-open-overlay-show').press('Space');
  await verify();
  assert.equal(await page.evaluate(()=>window.playback),0);
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  assert.equal(await active(),'general');

  if (snapshots) fs.mkdirSync(snapshots,{recursive:true});
  await page.evaluate(()=>{
    document.querySelector('#connection-status').className='status-dot connected';
    const badge=document.querySelector('#twitch-nav-badge');
    badge.hidden=false;
    badge.textContent='125';
    document.querySelector('#system-nav-badge').hidden=false;
  });
  for (const locale of LOCALES) {
    await page.evaluate(lang=>window.I18n.setLocale(lang),locale);
    for (const width of [1440,1280,910,480]) {
      await page.setViewportSize({width,height:860});
      await main.click();
      await verify();
      assert.equal(await main.locator('.nav-label').textContent(),catalogs[locale]['nav.sub.overlayShow']);
      const visible = await main.evaluate(el=>{
        const r=el.getBoundingClientRect(), s=el.parentElement.getBoundingClientRect();
        return r.left >= s.left-1 && r.right <= s.right+1 && r.left>=0 && r.right<=innerWidth+1;
      });
      assert.ok(visible,locale+' '+width);
      if (snapshots) await page.locator('.topnav').screenshot({path:path.join(snapshots,locale+'-'+width+'.png')});
    }
  }
  const strip = page.locator('.nav-group--primary');
  await main.press('Home');
  assert.ok(await button('karaoke').evaluate(el=>el===document.activeElement));
  await strip.hover();
  await page.mouse.wheel(0,180);
  await page.waitForFunction(()=>document.querySelector('.nav-group--primary').scrollLeft>0);
  await button('settings').click();
  await page.locator('#output-open-overlay-show').press('Enter');
  await verify();
  await page.setViewportSize({width:1440,height:900});
  await page.goto(origin+'/?view=overlay-show');
  await verify();
  await page.goto(origin+'/#overlay-show-raid-group');
  await verify();
  assert.deepEqual(await page.evaluate(()=>trips.slice(-2)),['overlay-show',{tab:'alerts',id:'raid'}]);
  await page.locator('#overlay-show-raid-group').waitFor();
  await button('settings').click();
  await page.goto(origin+'/#unrelated-button');
  assert.equal(await active(),'settings');
  await button('twitch').click();
  await button('public-request').click();
  await page.locator('#public-request-start-tour').click();
  const steps=['intro','toggle','link','slug','overlay','postcard','raid','alerts','manage'];
  for (const step of steps) {
    await page.locator('body[data-step="public-request-'+step+'"]').waitFor();
    assert.deepEqual(errors,[]);
    const target = {overlay:'.aud-overview',postcard:'#overlay-show-postcard-group',
      raid:'#overlay-show-raid-group',alerts:'#alert-show-group',manage:'#alert-show-open'}[step];
    if (target) assert.ok(await page.locator(target).isVisible(),step);
    if (step!=='manage') await page.locator('#tour-next').click();
  }
  assert.deepEqual(await page.evaluate(()=>trips.filter(x=>typeof x==='object').slice(-5)),[
    {tab:'overview',id:''},{tab:'alerts',id:'postcard'},{tab:'alerts',id:'raid'},
    {tab:'alerts',id:'gift'},{tab:'alerts',id:'gift'},
  ]);
  assert.ok(await page.locator('#alert-show-open').isVisible());
  await verify();
});
