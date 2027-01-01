'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');
const E=require('../public/js/alert-events');
const R=require('../public/js/alert-routing');
const {LOCALES,catalogs}=require('../public/js/i18n');

const root=path.join(__dirname,'..','public');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');
const snapshots=process.env.ELITESAND_YT_SCREENSHOTS;
const origin='http://127.0.0.1';
function panel(){
  const html=read('index.html');
  const card=html.slice(html.indexOf('<section id="overlay-show-card"'),html.indexOf('<div id="audience-classic"'));
  const scripts=['pin-auth','i18n','alert-events','alert-routing','audience-fields','audience-channels','app-audience'];
  return [
    '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">',
    ...['base','panel','audience-panel'].map(name=>'<link rel="stylesheet" href="/css/'+name+'.css">'),
    '<body><div class="view content-col is-active" data-view="overlay-show">',
    card,'<div id="audience-classic"></div></section></div>',
    '<script>localStorage.setItem("es-pin","test-only");',
    'window.SocketClient={connected:()=>true,on(name,fn){this[name]=fn}};',
    'window.AlertEditorHost={bindings(){}};window.AudienceCanvas={};window.AlertDesign={choices:()=>[]};</script>',
    ...scripts.map(name=>'<script src="/js/'+name+'.js"></script>'),
  ].join('\n');
}
function fixture(){
  const settings=R.settings({channels:{superchat:{min:50,cooldownSec:12,routes:[{key:'superStickerEvent',designId:'studio:test'}]}}});
  for(const type of E.native)settings.channels[type]={enabled:false,designId:''};
  return {
    local:true,settings,goals:[],activities:[],
    revisions:{channels:Object.fromEntries(E.inputs.map((name,i)=>[name,String(i)])),goals:{},layout:'1'},
    library:{items:[],examples:[],active:{},linked:[],staged:[]},
    youtube:{source:'onecomme',state:'idle',code:'',videoId:'',port:11180,plugin:'missing',
      persistent:true,remembered:false,lastAt:0,lastTest:false},
  };
}

// No account, provider process, plugin installation or HTTP listener is needed.
test('YouTube source setup keeps drafts private, applies individual alerts and fits all panel locales',{
  skip:process.env.ELITESAND_SKIP_BROWSER_TESTS==='1',timeout:60000,
},async t=>{
  const model=fixture(),calls=[],errors=[],yt=model.youtube;
  const browser=await chromium.launch({executablePath:process.env.ELITESAND_TEST_BROWSER||undefined,
    args:['--no-sandbox','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
  t.after(()=>browser.close());
  const page=await browser.newPage({locale:'zh-TW',viewport:{width:910,height:1050}});
  page.setDefaultTimeout(6000);
  page.on('pageerror',err=>errors.push(err.message));
  let conflict=false;
  await page.route('**/*',route=>{
    const req=route.request(),url=new URL(req.url()),p=url.pathname;
    if(url.origin!==origin)return route.abort();
    if(p==='/')return route.fulfill({contentType:'text/html; charset=utf-8',body:panel()});
    if(/^\/(js|css|fonts)\/[\w.-]+$/.test(p))return route.fulfill({path:path.join(root,p)});
    if(p==='/alert-show/catalog.json')return route.fulfill({json:{}});
    if(!p.startsWith('/api/audience'))return route.abort();
    if(req.headers()['x-pin']!=='test-only'){errors.push('missing PIN');return route.abort();}
    if(p==='/api/audience/shortcuts')return route.fulfill({json:{items:[]}});
    if(p==='/api/audience')return route.fulfill({json:model});
    if(p==='/api/audience/preview')return route.fulfill({json:{}});
    const body=req.postDataJSON();
    calls.push(body);
    if(p==='/api/audience/channel'){
      if(body.expectedRevision!==model.revisions.channels[body.type])errors.push('missing channel revision');
      model.revisions.channels[body.type]+='x';
      model.settings.channels[body.type]=body.config;
      return route.fulfill({json:body.config});
    }
    if(p!=='/api/audience/youtube'){errors.push(p);return route.abort();}
    if(conflict){conflict=false;return route.fulfill({status:409,json:{code:'YOUTUBE_BUSY'}});}
    if(body.action==='install')yt.plugin='installed';
    if(body.action==='stop')Object.assign(yt,{state:'idle',remembered:false,videoId:'',lastAt:0,code:''});
    if(body.action==='connect')Object.assign(yt,{source:body.source,state:'live',port:body.port||0,
      videoId:body.videoId||'',remembered:!!body.remember,code:''});
    return route.fulfill({json:yt});
  });

  const source=page.locator('#audience-youtube-source');
  const action=id=>page.locator('[data-yt-action="'+id+'"]');
  const field=id=>page.locator('.aud-yt [data-field="'+id+'"]');
  const status=page.locator('#audience-youtube-status');
  async function refresh(patch){
    Object.assign(yt,patch);
    const next=page.waitForResponse(r=>r.url()===origin+'/api/audience');
    await page.evaluate(()=>SocketClient['audience:changed']({}));
    await next;
  }
  async function submit(id){
    const next=page.waitForResponse(r=>r.url()===origin+'/api/audience');
    await action(id).click();
    await next;
    await page.locator('.aud-yt-actions button:visible:enabled').first().waitFor();
    return calls.at(-1);
  }
  async function capture(name){
    if(!snapshots)return;
    fs.mkdirSync(snapshots,{recursive:true});
    await page.locator('#overlay-show-card').screenshot({path:path.join(snapshots,name+'.png'),animations:'disabled'});
  }
  await page.goto(origin);
  await page.locator('#audience-youtube').waitFor();
  await capture('alerts-home');
  await page.locator('#audience-youtube').click();
  await action('install').waitFor();
  await capture('onecomme-setup');
  assert(!(await action('connect').isVisible()));
  yt.plugin='outdated';
  await action('refresh').click();
  await action('install').filter({hasText:catalogs['zh-TW']['audience.yt.update']}).waitFor();
  assert.deepEqual(await submit('install'),{action:'install',source:'onecomme'});
  await action('connect').waitFor();
  assert((await page.locator('.aud-yt-fields').innerText()).includes('留言測試器'));
  await page.locator('#audience-status').filter({hasText:catalogs['zh-TW']['audience.yt.outdated']}).waitFor();
  await capture('onecomme-installed');
  assert.deepEqual(await submit('connect'),{action:'connect',source:'onecomme',port:11180,remember:false});
  assert(await source.isDisabled());
  await refresh({lastAt:Date.now(),lastTest:true});
  await page.locator('#audience-youtube-last').filter({hasText:'測試'}).waitFor();
  await capture('onecomme-received');
  for(const [state,code,label] of [['live','limited','partial'],['waiting','auth','pairing'],['retrying','network','localNetwork']]){
    await refresh({state,code});
    await page.locator('.aud-yt-feedback .aud-error').filter({hasText:catalogs['zh-TW']['audience.yt.'+label]}).waitFor();
  }
  await refresh({state:'waiting',code:'pluginOff',lastTest:false});
  await page.locator('#audience-youtube-status[data-state=waiting]').waitFor();
  assert.equal(await page.locator('.aud-yt-feedback .aud-error').innerText(),catalogs['zh-TW']['audience.yt.pluginOff']);
  assert(!(await action('install').isVisible()));
  assert.deepEqual(await submit('stop'),{action:'stop'});
  await source.selectOption('streamerbot');
  await field('port').fill('8081');
  await field('password').fill('mock-secret');
  await refresh({persistent:false});
  await page.waitForFunction(()=>document.querySelector('[data-field=remember]').disabled);
  assert.equal(await field('password').inputValue(),'mock-secret');
  assert.equal(await field('port').inputValue(),'8081');
  assert.deepEqual(await submit('connect'),{action:'connect',source:'streamerbot',port:8081,password:'mock-secret',remember:false});
  assert.equal(await field('password').inputValue(),'');
  await submit('stop');
  await source.selectOption('streamelements');
  assert(await field('remember').isDisabled());
  assert.equal(await field('tokenType').inputValue(),'apikey');
  const forgotten=await field('token').elementHandle();
  await field('token').fill('temporary');
  await source.selectOption('manual');
  assert.equal(await forgotten.inputValue(),'');
  await source.selectOption('streamelements');
  await refresh({persistent:true});
  await page.waitForFunction(()=>!document.querySelector('[data-field=remember]').disabled);
  await field('token').fill('test-overlay');
  await page.locator('.aud-yt summary').click();
  await field('tokenType').selectOption('jwt');
  assert.equal(await field('token').inputValue(),'');
  await capture('streamelements-jwt');
  await field('tokenType').selectOption('oauth2');
  await field('token').fill('test-token');
  await field('remember').locator('xpath=ancestor::label').click();
  assert.deepEqual(await submit('connect'),{action:'connect',source:'streamelements',tokenType:'oauth2',token:'test-token',remember:true});
  assert.equal(await field('token').inputValue(),'');
  await refresh({state:'error',code:'access'});
  await page.locator('#audience-youtube-status[data-state=error]').waitFor();
  assert(await source.isDisabled());
  await submit('stop');
  await source.selectOption('manual');
  await field('videoId').fill('https://example.invalid/live/aaaaaaaaaaa');
  await field('apiKey').fill('dummy-key');
  const count=calls.length;
  await action('connect').click();
  await page.locator('#audience-status').filter({hasText:catalogs['zh-TW']['audience.yt.manualInvalid']}).waitFor();
  assert.equal(calls.length,count);
  await field('videoId').fill('https://youtube.com/live/aaaaaaaaaaa?feature=share');
  await field('apiKey').fill('dummy-key');
  assert.deepEqual(await submit('connect'),{action:'connect',source:'manual',videoId:'aaaaaaaaaaa',apiKey:'dummy-key'});
  await submit('stop');
  await source.selectOption('streamerbot');
  conflict=true;
  await submit('connect');
  await page.locator('#audience-status').filter({hasText:catalogs['zh-TW']['audience.error.YOUTUBE_BUSY']}).waitFor();
  for(const type of ['membership','superchat','gift']){
    const old=structuredClone(model.settings.channels[type]);
    const box=page.locator('[data-yt-toggle="'+type+'"]');
    await box.locator('xpath=ancestor::label').click();
    await page.locator('[data-yt-toggle="'+type+'"]:checked:enabled').waitFor({state:'attached'});
    assert.deepEqual(model.settings.channels[type],{...old,enabled:true});
  }
  await page.locator('[data-yt-settings=superchat]').click();
  await page.locator('.aud-config [data-field=enabled]').locator('xpath=ancestor::label').click();
  await page.locator('#audience-youtube').click();
  assert(await page.locator('[data-yt-toggle=superchat]').isDisabled());
  assert.equal(model.settings.channels.superchat.enabled,true);
  await page.goto(origin);
  await page.setViewportSize({width:360,height:1150});
  await page.locator('#audience-youtube').waitFor();
  await capture('alerts-home-narrow');
  await page.locator('#audience-youtube').click();
  await source.waitFor();
  for (const locale of LOCALES){
    await page.evaluate(code=>window.I18n.setLocale(code,{persist:false}),locale);
    assert(await page.locator('#audience-tabs button').evaluateAll(list=>list.every(b=>b.scrollHeight<=b.clientHeight+1)),locale+' tabs');
    for(const name of ['onecomme','streamerbot','streamelements','manual']){
      await source.selectOption(name);
      assert(!/audience\.(?:yt|state|error)\./.test(await page.locator('.aud-yt').innerText()),locale+' '+name);
      const overflow=await page.locator('#overlay-show-card').evaluate(n=>n.scrollWidth-n.clientWidth);
      assert(overflow<=1,locale+' '+name+' overflow: '+overflow);
      await capture(locale+'-'+name);
    }
  }
  const privateInput=await field('apiKey').elementHandle();
  await field('apiKey').fill('local-only');
  model.local=false;
  await refresh({state:'waiting'});
  await page.waitForFunction(()=>!document.querySelector('#audience-youtube-source'));
  assert.equal(await privateInput.inputValue(),'');
  assert.equal(await status.getAttribute('data-state'),'waiting');
  assert.equal(await page.locator('.aud-yt button,.aud-yt input').count(),0);
  assert.deepEqual(errors,[]);
});

test('YouTube source status codes and OneComme plugin states have six panel translations',()=>{
  const keys=[
    ...['idle','waiting','connecting','retrying','ended','error'].map(k=>'state.'+k),
    ...['connected','auth','quota','limited','offline','disabled','notFound','network','invalid',
      'disconnected','missingApp','pluginOff','outdated','conflict','unsupported','installFailed','storage','access'].map(k=>'yt.'+k),
    ...['missingApp','missing','outdated','installed','conflict','unsupported'].map(k=>'yt.plugin.'+k),
    'error.YOUTUBE_BUSY','error.INVALID_YOUTUBE',
  ];
  for(const locale of LOCALES)for(const key of keys)assert(catalogs[locale]['audience.'+key]?.trim(),locale+' '+key);
});
