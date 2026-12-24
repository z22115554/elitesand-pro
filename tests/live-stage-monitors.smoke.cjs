'use strict';
// Run with electron tests/live-stage-monitors.smoke.cjs. Real window.open,
// isolated profile, local-only page, synthetic canvas feeds, no desktop capture.
const {app,BrowserWindow,session,ipcMain}=require('electron');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {install}=require('../live-stage/integrations/host/monitor-windows.cjs');
const site='http://127.0.0.1:17420',root=path.join(__dirname,'..');
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'elitesand-monitors-'));
app.setPath('userData',profile);
app.setPath('sessionData',profile);
app.disableHardwareAcceleration();
app.on('window-all-closed',()=>{});
const timeout=setTimeout(()=>app.exit(2),25000);
const delay=ms=>new Promise(r=>setTimeout(r,ms));
app.whenReady().then(async()=>{
  // No socket or remote content. The real preview and multiview functions
  // paint the canvases via their opener, using only the fixtures below.
  const part=session.fromPartition('stage-monitor-qa');
  const page='<!doctype html><html><body><canvas id="stage"></canvas><script src="/layers.js"></script></body></html>';
  const fixture=[
    'const W=320,H=180,channels=[0,1],rigs=[{name:"全身主機"},{name:"全身主機",customName:true}],bus={pv:0,pg:1};',
    'function paper(w,h){const c=document.createElement("canvas");c.width=w;c.height=h;return c.getContext("2d")}',
    'function blit(ctx,c){ctx.drawImage(c,0,0)}',
    'const pg=paper(W,H),pvw=paper(W,H),smallFeeds=[pg,pvw];',
    'pg.fillStyle="#ef1234";pg.fillRect(0,0,W,H);pvw.fillStyle="#126734";pvw.fillRect(0,0,W,H);',
    'window.StageHost={active:true};const press=()=>{},notice=console.error,invalidate=()=>{},camLabel=i=>"cam"+i;',
    'const $=()=>({textContent:"腰上",selectedOptions:[{textContent:"預備機"}]});',
  ].join('\n');
  const source=['stage-locale.js','lang-desk.js','lang-live.js','lang-stage.js','layers.js']
    .map(file=>fs.readFileSync(path.join(root,'live-stage',file),'utf8')).join('\n;\n');
  part.protocol.handle('http',r=>{
    if(r.url===site+'/layers.js')return new Response(fixture+'\n'+source,{headers:{'Content-Type':'text/javascript; charset=utf-8'}});
    return new Response(page,{headers:{'Content-Type':'text/html; charset=utf-8'}});
  });
  const desk=new BrowserWindow({show:false,webPreferences:{session:part,sandbox:true,contextIsolation:true,nodeIntegration:false,
    preload:path.join(root,'live-stage/integrations/host/gpu-preload.cjs')}});
  const wc=desk.webContents,actual=wc.setWindowOpenHandler.bind(wc);
  // Keep the actual policy and all security preferences. Only suppress display
  // for this offline test so it cannot take focus from the user's desktop.
  wc.setWindowOpenHandler=fn=>actual(details=>{
    const res=fn(details);
    if(res.action==='allow')res.overrideBrowserWindowOptions.show=false;
    return res;
  });
  const events=[];
  const diagnostic=[];
  ipcMain.on('stage-diagnostic',(_,event,data)=>diagnostic.push({event,...data}));
  install(desk,site,path.join(root,'assets/elitesand-pro.ico'),(event,info)=>events.push([event,info.target]));
  const children=[];
  wc.on('did-create-window',w=>children.push(w));
  wc.on('console-message',d=>{if(d.level==='error')console.log(d.message)});
  const run=s=>wc.executeJavaScript(s,true);
  await desk.loadURL(site+'/index.html?host=1');
  await run(`StageDiagnostics.report('scene-start',{scene:'glacier',password:'not-for-logs'});
    document.querySelector('canvas').dispatchEvent(new Event('webglcontextlost'));
    window.dispatchEvent(new Event('stage-surface-replaced'));true`);
  await delay(60);
  assert.deepEqual(diagnostic.map(d=>d.event),['scene-start','surface-lost','surface-replaced']);
  assert.doesNotMatch(JSON.stringify(diagnostic),/not-for-logs/);
  assert.equal(await run('window.open("","wrong-name")===null'),true);
  assert.equal(await run('window.open("/other","elitesand-pvw")===null'),true);
  await run('openPopoutPVW();openPopoutMultiview();true');
  await delay(160);
  assert.equal(children.length,2);
  await run('window.monitorCanvas=extMonitors.mv.pg.canvas;true');
  for(const locale of ['en','ja','ko','zh-CN','zh-TW','en']){
    const info=await run(`(()=>{
      StageLocale.set('${locale}');
      const mv=extMonitors.mv,pv=extMonitors.pvw,doc=mv.win.document;
      return [doc.documentElement.lang,pv.win.document.documentElement.lang,
        doc.getElementById('mvModeStd').textContent,mv.cams[0].name.textContent,
        mv.cams[1].name.textContent,mv.pg.canvas===window.monitorCanvas,pv.nameEl.textContent,
        doc.getElementById('mvModeCams').textContent]
    })()`);
    assert.deepEqual(info.slice(0,2),[locale,locale]);
    assert.equal(info[4],'全身主機');
    assert.equal(info[5],true);
    if(locale==='en'){
      assert.equal(info[2],'Overview');
      assert.equal(info[3],'Full body');
      assert.match(info[6],/Standby/);
      assert.match(info[7],/Cameras only \(2\)/);
    }
  }
  assert.deepEqual(await run('[extMonitors.pvw.ctx,extMonitors.mv.pv,extMonitors.mv.pg].map(c=>Array.from(c.getImageData(0,0,1,1).data))'),
    [[18,103,52,255],[18,103,52,255],[239,18,52,255]]);
  for(const c of children){
    const prefs=c.webContents.getLastWebPreferences();
    assert.equal(prefs.sandbox,true);assert.equal(prefs.contextIsolation,true);assert.ok(!prefs.nodeIntegration);
    assert.equal(await c.webContents.executeJavaScript('typeof require+" "+typeof StageGpu'), 'undefined undefined');
    assert.equal(await c.webContents.executeJavaScript('window.open("","bad")===null',true),true);
  }
  const focus=await run('(()=>{let called=0;for(const m of Object.values(extMonitors)){const focus=m.win.focus.bind(m.win);m.win.focus=()=>{called++;focus()}}openPopoutPVW();openPopoutMultiview();return called})()');
  assert.equal(focus,2);assert.equal(children.length,2);
  await run('extMonitors.pvw.win.location.href="'+site+'/other";true');
  await delay(120);
  assert.equal(children[0].webContents.getURL(),'about:blank');
  await run('extMonitors.pvw.win.close();true');
  await delay(120);
  assert.ok(children[0].isDestroyed());
  await run('openPopoutPVW();true');
  await delay(120);
  assert.equal(children.length,3);
  // A song change reloads the desk. Only the open windows return, in the same
  // place and layout, and the note is used once.
  const live=()=>children.filter(c=>!c.isDestroyed());
  const shown=[];
  for(const name of ['focus','show'])BrowserWindow.prototype[name]=function(){shown.push(name)};
  BrowserWindow.prototype.showInactive=function(){shown.push('showInactive')};
  await run(`openPopoutMultiview();rebuildMonitorLayout(extMonitors.mv.win,'cams');true`);
  const [mvWin,pvWin]=live();
  mvWin.setBounds({x:140,y:90,width:900,height:520});
  await run('extMonitors.pvw.win.close();true');
  await delay(120);
  assert.ok(pvWin.isDestroyed());
  const before=mvWin.getBounds();
  async function song(ready){
    const loaded=new Promise(r=>wc.once('did-finish-load',r));
    await run("dispatchEvent(new Event('stage-reload'));location.reload();true").catch(()=>{});
    await loaded;
    // No user gesture, exactly like the end of a song change on air.
    if(ready)await wc.executeJavaScript("dispatchEvent(new Event('stage-ready'));true");
    await delay(160);
  }
  await run("dispatchEvent(new Event('stage-ready'));true");
  await song(false);
  assert.equal(live().length,0,'nothing to paint before the stage is ready');
  await song(true);
  assert.equal(live().length,1,'a second song before the first was ready keeps the note');
  assert.deepEqual(live()[0].getBounds(),before);
  assert.equal(await run('extMonitors.pvw===null&&extMonitors.mv.mode==="cams"'),true);
  assert.deepEqual(shown,['showInactive'],'the new window must not take the focus');
  await run('extMonitors.mv.win.close();true');
  await delay(120);
  await song(true);
  assert.equal(live().length,0,'a window closed by the operator stays closed');
  await run('openPopoutPVW();true');
  await delay(120);
  desk.close();
  await delay(200);
  assert.ok(children.every(c=>c.isDestroyed()));
  console.log('PASS monitors, paint, focus calls, navigation, reopening, song changes and teardown',JSON.stringify(events));
  clearTimeout(timeout);app.exit(0);
}).catch(e=>{console.error(e.stack);app.exit(1)});
