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
  // Keep original account settings in the DOM. Only the audience view is
  // visible, and every provider action, including window.open, is intercepted.
  const body=read('index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').match(/<body\b[^>]*>([\s\S]*)<\/body>/i)[1];
  const scripts=['pin-auth','i18n','shared-utils','twitch-request-settings','twitch-reward-settings','twitch-reply-settings',
    'app-twitch','app-donation-show','alert-events','alert-routing','alert-activities','alert-desk',
    'audience-fields','audience-channels','audience-hub','app-audience'];
  return [
    '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">',
    ...['base','panel','audience-panel','audience-hub'].map(name=>'<link rel="stylesheet" href="/css/'+name+'.css">'),
    '<body><div class="view content-col is-active" data-view="overlay-show"></div><div hidden>',body,'</div>',
    '<script>localStorage.setItem("es-pin","test-only");',
    'document.querySelector(".view").append(document.getElementById("overlay-show-card"));',
    'window.SocketClient={connected:()=>true,on(name,fn){this[name]=fn},sendWithCallback(){}};',
    'window.AppShared={showToast(){}};window.DangerConfirm={request:async()=>true};',
    'window.groups=[];window.AlertShowPanel={openGroup(id){groups.push(id)}};',
    'window.links=[];window.open=url=>{if(url)links.push(url);return null};',
    'document.addEventListener("click",e=>{if(e.target.id==="twitch-device-link"){e.preventDefault();links.push(e.target.href)}});',
    'window.AlertEditorHost={bindings(){}};window.AudienceCanvas={};window.AlertDesign={choices:()=>[]};</script>',
    ...scripts.map(name=>'<script src="/js/'+name+'.js"></script>'),
  ].join('\n');
}
function fixture(){
  const settings=R.settings({shortcuts:[{title:'Cue',key:'sample',slot:2}],
    channels:{superchat:{min:50,cooldownSec:12,routes:[{key:'superStickerEvent',designId:'studio:test'}]}}});
  for(const type of E.native)settings.channels[type]={enabled:false,designId:''};
  settings.channels.bits.enabled=true;
  return {
    local:true,settings,goals:[],activities:[],follow:{ready:false,authorized:false},twitch:{bits:{state:'authorization_required'}},
    revisions:{channels:Object.fromEntries(E.inputs.map((name,i)=>[name,String(i)])),goals:{},layout:'1'},
    library:{items:[],examples:[],active:{},linked:[],staged:[]},
    youtube:{source:'onecomme',state:'idle',code:'',videoId:'',port:11180,plugin:'missing',
      persistent:true,remembered:false,lastAt:0,lastTest:false},
  };
}

// No account, provider process, plugin installation or HTTP listener is needed.
test('Event sources share account settings, keep drafts private and fit all panel locales',{
  skip:process.env.ELITESAND_SKIP_BROWSER_TESTS==='1',timeout:60000,
},async t=>{
  const model=fixture(),calls=[],errors=[],yt=model.youtube;
  let twitch={configured:true,authorized:false},neko={connected:false};
  let revocations=0;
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
    if(/^\/(js|css|fonts)\/[\w.-]+$/.test(p)&&fs.existsSync(path.join(root,p)))return route.fulfill({path:path.join(root,p)});
    if(p==='/alert-show/catalog.json')return route.fulfill({json:{}});
    if(!/^\/api\/(audience|twitch|nekolive)\b/.test(p))return route.abort();
    if(req.headers()['x-pin']!=='test-only'){errors.push('missing PIN');return route.abort();}
    if(p==='/api/twitch/status')return route.fulfill({json:twitch});
    if(p==='/api/twitch/authorize'){
      twitch.deviceAuthorization={userCode:'STUB-42',verificationUri:'https://example.invalid/twitch'};
      return route.fulfill({json:twitch.deviceAuthorization});
    }
    if(p==='/api/twitch/deauthorize'&&req.method()==='POST'){
      revocations++;
      twitch={configured:true,authorized:false};
      return route.fulfill({json:{}});
    }
    if(p==='/api/nekolive/status')return route.fulfill({json:neko});
    if(p==='/api/nekolive/authorize'&&req.method()==='POST')return route.fulfill({json:{url:'https://example.invalid/neko'}});
    if(p==='/api/nekolive/disconnect'&&req.method()==='POST')return route.fulfill({json:neko={connected:false}});
    if(p==='/api/audience/overview')return route.fulfill({json:{active:null,queued:[],waiting:[],recent:[],hidden:false,songPlaying:false}});
    if(p==='/api/audience/shortcuts')return route.fulfill({json:{items:model.settings.shortcuts}});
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
  const sources=page.locator('[data-audience=sources]');
  const manage=id=>page.locator('[data-source-open="'+id+'"]');
  const back=page.locator('[data-source-back]');
  await page.locator('[data-hub-source=twitch]').waitFor();
  await sources.click();
  await manage('youtube').waitFor();
  await capture('sources-home');
  const control=id=>page.locator('[data-source-action="'+id+'"]');
  const state=id=>page.locator('.aud-sources-detail-view .aud-sources-state[data-state="'+id+'"]');
  await t.test('Twitch authorization and cancellation use the account page handlers',async()=>{
    await manage('twitch').click();
    await state('idle').waitFor();
    await control('connect').click();
    await state('waiting').waitFor();
    assert.match(await page.locator('[data-source-detail=twitch]').innerText(),/STUB-42/);
    assert.match(await page.locator('#twitch-status').textContent(),/STUB-42/);
    await control('verify').click();
    assert.deepEqual(await page.evaluate(()=>links),Array(2).fill('https://example.invalid/twitch'));
    await capture('twitch-authorizing');
    await back.click();
    assert.doesNotMatch(await page.locator('.aud-sources-list').innerText(),/STUB-42/);
    await manage('twitch').click();
    await control('disconnect').click();
    await state('idle').waitFor();
    assert.equal(revocations,1);
    // Use the original login control this time and confirm the new view follows it.
    await page.locator('#twitch-connect').evaluate(n=>n.click());
    await state('waiting').waitFor();
    await page.evaluate(()=>{DangerConfirm.request=()=>new Promise(resolve=>{window.answer=resolve;});});
    await control('disconnect').click();
    twitch={configured:true,authorized:true,connected:true,broadcasterLogin:'fixture',lastConnectedAt:Date.now()};
    const chooser=page.locator('#audience-source-event');
    await chooser.selectOption('bits');
    await control('refresh').click();
    await state('ready').waitFor();
    await page.evaluate(()=>{answer(true);DangerConfirm.request=async()=>true;});
    assert.equal(await chooser.inputValue(),'bits');
    assert.equal(await page.locator('.aud-sources-account').textContent(),'fixture');
    assert.equal(await page.locator('#twitch-status-connection').getAttribute('data-state'),'on');
    await capture('twitch-ready');
    await control('alert').click();
    assert.equal(await page.locator('#audience-alert-type').inputValue(),'bits');
    await sources.click();
    await page.locator('[data-source=twitch] small').waitFor();
    await manage('twitch').click();
    await chooser.selectOption('poll');
    await control('alert').click();
    await page.locator('[data-audience=activities][aria-pressed=true]').waitFor();
    assert.equal(await page.locator('[data-activity=poll]').getAttribute('aria-pressed'),'true');
    await sources.click();
    await manage('twitch').click();
    assert.equal(revocations,1,'a delayed cancellation cannot revoke the new login');
    twitch.subscriptionState='error';
    await control('refresh').click();
    await state('error').filter({hasText:catalogs['zh-TW']['audience.source.eventsUnavailable']}).waitFor();
    await control('disconnect').click();
    await state('idle').waitFor();
    assert.equal(revocations,2);
    await back.click();
  });
  await t.test('NekoLive socket updates reach both views and manual setup never fires an event',async()=>{
    await manage('nekolive').click();
    await state('idle').waitFor();
    await control('connect').click();
    await state('waiting').waitFor();
    assert.equal(await page.evaluate(()=>links.at(-1)),'https://example.invalid/neko');
    neko={connected:true,polling:true,account:{name:'studio'},lastPollAt:Date.now()};
    await page.evaluate(s=>SocketClient['nekolive:status'](s),neko);
    await state('ready').waitFor();
    assert.match(await page.locator('#donation-neko-state').textContent(),/studio/);
    await capture('nekolive-ready');
    // The service advances this timestamp on successful polls without
    // sending another socket event. The source list reads its local status.
    neko.lastPollAt+=60000;
    await back.click();
    const at=await page.evaluate(at=>AudienceFields.eventTime(at,'source.polledAt'),neko.lastPollAt);
    await page.locator('[data-source=nekolive] small').filter({hasText:at}).waitFor();
    await manage('nekolive').click();
    await control('alert').click();
    assert.equal(await page.locator('#audience-alert-type').inputValue(),'donation');
    await sources.click();
    await manage('nekolive').click();
    await control('donation').click();
    await page.evaluate(s=>SocketClient['nekolive:status']({...s,polling:false}),neko);
    await state('paused').waitFor();
    await page.evaluate(s=>SocketClient['nekolive:status']({...s,needsReauth:true}),neko);
    await state('authorization_required').waitFor();
    assert(await control('connect').isVisible());
    await control('disconnect').click();
    await state('idle').waitFor();
    assert.equal(await page.locator('#donation-neko-state').getAttribute('data-state'),'off');
    await back.click();
    await manage('manual').click();
    await capture('manual-setup');
    await page.locator('#audience-shortcuts button').filter({hasText:'Cue'}).waitFor();
    await control('donation').click();
    assert.deepEqual(await page.evaluate(()=>groups),['donation','donation']);
    await control('shortcuts').click();
    await page.locator('#audience-add-shortcut').waitFor();
    await sources.click();
    await manage('manual').click();
    await control('custom').click();
    assert.equal(await page.locator('#audience-alert-type').inputValue(),'custom');
    assert.equal(calls.length,0);
    await sources.click();
  });
  await manage('youtube').click();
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
  await page.locator('[data-hub-source=twitch]').waitFor();
  await sources.click();
  for (const locale of LOCALES){
    await page.evaluate(code=>window.I18n.setLocale(code,{persist:false}),locale);
    await manage('youtube').waitFor();
    assert.equal(await page.locator('.aud-sources-row').count(),4);
    assert(!/audience\.(?:source|state)\./.test(await page.locator('.aud-sources').innerText()),locale);
    assert(await page.locator('#overlay-show-card').evaluate(n=>n.scrollWidth<=n.clientWidth+1),locale+' sources overflow');
    await capture(locale+'-sources');
    for(const id of ['twitch','nekolive','manual']){
      await manage(id).click();
      assert(await page.locator('#overlay-show-card').evaluate(n=>n.scrollWidth<=n.clientWidth+1),locale+' '+id+' overflow');
      assert(!/audience\.(?:source|state)\./.test(await page.locator('.aud-sources-detail-view').innerText()),locale+' '+id);
      await capture(locale+'-source-'+id);
      await back.click();
    }
    await manage('youtube').click();
    await source.waitFor();
    assert(await page.locator('#audience-tabs button').evaluateAll(list=>list.every(b=>b.scrollHeight<=b.clientHeight+1)),locale+' tabs');
    for(const name of ['onecomme','streamerbot','streamelements','manual']){
      await source.selectOption(name);
      assert(!/audience\.(?:yt|state|error)\./.test(await page.locator('.aud-yt').innerText()),locale+' '+name);
      const overflow=await page.locator('#overlay-show-card').evaluate(n=>n.scrollWidth-n.clientWidth);
      assert(overflow<=1,locale+' '+name+' overflow: '+overflow);
      await capture(locale+'-'+name);
    }
    if(locale!==LOCALES.at(-1))await back.click();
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
    ...['pending','eventsUnavailable','pausedState','manageShortcuts','readError','permissions','statusError'].map(k=>'source.'+k),
    'error.YOUTUBE_BUSY','error.INVALID_YOUTUBE',
  ];
  for(const locale of LOCALES)for(const key of keys)assert(catalogs[locale]['audience.'+key]?.trim(),locale+' '+key);
});
