'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');
const E=require('../public/js/alert-events');
const R=require('../public/js/alert-routing');

const root=path.join(__dirname,'../public');
const origin='http://127.0.0.1';
function panel(){
  const index=fs.readFileSync(path.join(root,'index.html'),'utf8');
  const from=index.indexOf('<section id="overlay-show-card"');
  const until=index.indexOf('<!-- /view overlay-show -->',from);
  assert(from>0&&until>from);
  const scripts=['i18n','alert-events','alert-routing','alert-activities','alert-desk',
    'audience-fields','audience-hub','audience-channels','app-audience'];
  return [
    '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">',
    ...['base','panel','audience-panel','audience-hub'].map(s=>'<link rel="stylesheet" href="/css/'+s+'.css">'),
    '<body><div class="view is-active" data-view="overlay-show">',index.slice(from,until),
    '<script>window.SocketClient={connected:()=>true,on(event,fn){this[event]=fn}};',
    'window.AlertEditorHost={bindings(){}};window.AlertDesign={choices:()=>[]};',
    'window.PanelConfirm={request:async()=>window.accepted};window.PinAuth={fetchWithPin:fetch.bind(window)};',
    'window.AudienceCanvas={create:()=>({reset(){},update(data){window.played=data}})};</script>',
    ...scripts.map(s=>'<script src="/js/'+s+'.js"></script>'),
  ].join('\n');
}

test('live overview confirms destructive actions and list previews are isolated from the live queue',{
  skip:process.env.ELITESAND_SKIP_BROWSER_TESTS==='1',timeout:45000,
},async t=>{
  const browser=await chromium.launch({executablePath:process.env.ELITESAND_TEST_BROWSER||undefined,
    args:['--no-sandbox','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
  t.after(()=>browser.close());
  const page=await browser.newPage({locale:'zh-TW',viewport:{width:1100,height:840}});
  page.setDefaultTimeout(5000);
  const calls=[],errors=[],settings=R.settings({});
  for(const type of E.native)settings.channels[type]={enabled:false,designId:''};
  const model={settings,goals:[],activities:[],local:true,youtube:{source:'onecomme',state:'idle',plugin:'missing'},
    revisions:{channels:{},goals:{}},library:{items:[],active:{},examples:[],linked:[],staged:[]}};
  const event={type:'sub',source:'twitch',at:Date.now(),test:true};
  let live={active:event,recent:[event],queued:[],waiting:[event]};
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{
    const req=route.request(),url=new URL(req.url()),p=url.pathname;
    if(url.origin!==origin)return route.abort();
    if(p==='/')return route.fulfill({contentType:'text/html; charset=utf-8',body:panel()});
    if(/^\/(js|css|fonts)\/[\w.-]+$/.test(p)&&fs.existsSync(path.join(root,p)))return route.fulfill({path:path.join(root,p)});
    if(p==='/alert-show/catalog.json')return route.fulfill({json:{}});
    if(req.method()==='POST')calls.push(p);
    if(p==='/api/audience')return route.fulfill({json:model});
    if(p==='/api/audience/shortcuts')return route.fulfill({json:{items:[]}});
    if(p==='/api/audience/overview')return route.fulfill({json:live});
    if(p==='/api/audience/stop-all'){
      live={...live,active:null,waiting:[]};
      return route.fulfill({json:{ok:true}});
    }
    if(p==='/api/audience/preview')return route.fulfill({json:{row:{id:'preview',design:{},payload:{}},serverNow:1}});
    return route.abort();
  });
  const loc=s=>page.locator(s),click=s=>loc(s).click();
  await page.goto(origin);
  await loc('.aud-now .aud-tag').waitFor();
  assert.equal(await loc('.aud-live .aud-event').count(),2);
  await click('.aud-halt');
  assert.deepEqual(calls,[]);
  await page.evaluate(()=>{window.accepted=true;});
  await click('.aud-halt');
  await loc('.aud-now[data-playing="false"]').waitFor();
  assert.equal(await loc('.aud-halt').isDisabled(),true);
  assert.equal(await loc('.aud-history .aud-event').count(),1);
  await click('[data-audience="alerts"]');
  await click('[data-filter="youtube"]');
  assert.deepEqual(await loc('[data-notice]:visible').evaluateAll(rows=>rows.map(r=>r.dataset.notice)),['gift','membership','superchat']);
  await click('[data-preview="superchat"]');
  await page.waitForFunction(()=>window.played?.rows[0].id==='preview');
  await page.keyboard.press('Escape');
  await loc('.aud-local-preview').waitFor({state:'detached'});
  assert.deepEqual(calls,['/api/audience/stop-all','/api/audience/preview']);
  await click('[data-filter="all"]');
  await click('#audience-new-notice');
  const key=loc('.aud-config .aud-route [data-field="key"]').last();
  assert.ok(await key.evaluate(field=>document.activeElement===field));
  await key.fill('my-cue');
  await click('[data-audience="alerts"]');
  await click('#audience-new-notice');
  assert.equal(await loc('.aud-route').count(),2);
  assert.equal(await loc('.aud-route [data-field="key"]').first().inputValue(),'my-cue');
  await click('.aud-revert');
  await click('[data-audience="alerts"]');
  await click('[data-notice="chat"] .switch');
  assert.equal(await loc('#audience-alert-type').inputValue(),'chat');
  assert.ok(await loc('.aud-config [data-field="enabled"]').isChecked());
  assert.ok(await loc('.aud-config [data-field="key"]').first().evaluate(field=>document.activeElement===field));
  assert.ok(!calls.includes('/api/audience/channel'));
  await click('.aud-revert');
  await click('[data-audience="alerts"]');
  await click('[data-edit="postcard"]');
  await loc('#overlay-show-postcard-group').waitFor();
  await click('[data-audience="alerts"]');
  assert.equal(await loc('#alert-show-follow-enabled').count(),1);
  await page.setViewportSize({width:360,height:780});
  for(const item of ['alerts','overview']){
    await click('[data-audience="'+item+'"]');
    assert.ok(await loc('#audience-quick').evaluate(el=>el.scrollWidth<=el.clientWidth+1),item);
  }
  assert.deepEqual(errors,[]);
});
