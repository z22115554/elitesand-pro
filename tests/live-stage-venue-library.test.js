'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {resources}=require('../live-stage/integrations/host/assets.cjs');

// A floor and back wall, one material, UVs, no fixture or stage metadata.
function hall(external=false){
  const vertices=new Float32Array([-4,0,-2, 4,0,-2, -4,0,2, 4,0,2, -4,3,-2, 4,3,-2]);
  const uv=new Float32Array([0,0, 1,0, 0,1, 1,1, 0,1, 1,1]);
  const indices=new Uint16Array([0,2,1, 1,2,3, 0,1,4, 1,5,4]);
  const bin=Buffer.concat([vertices,uv,indices].map(a=>Buffer.from(a.buffer)));
  const gltf={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],
    meshes:[{primitives:[{attributes:{POSITION:0,TEXCOORD_0:1},indices:2,material:0}]}],
    materials:[{doubleSided:true,pbrMetallicRoughness:{baseColorFactor:[.4,.64,.82,1]}}],
    buffers:[{byteLength:bin.length}],bufferViews:[
      {buffer:0,byteLength:vertices.byteLength},{buffer:0,byteOffset:vertices.byteLength,byteLength:uv.byteLength},
      {buffer:0,byteOffset:vertices.byteLength+uv.byteLength,byteLength:indices.byteLength}],
    accessors:[{bufferView:0,type:'VEC3',componentType:5126,count:6,min:[-4,0,-2],max:[4,3,2]},
      {bufferView:1,type:'VEC2',componentType:5126,count:6},{bufferView:2,type:'SCALAR',componentType:5123,count:12}]};
  if(external)gltf.images=[{uri:'https://outside.invalid/missing.png'}];
  const json=Buffer.from(JSON.stringify(gltf)),n=(json.length+3)&~3;
  const buffer=Buffer.alloc(28+n+bin.length,32);
  buffer.write('glTF');buffer.writeUInt32LE(2,4);buffer.writeUInt32LE(buffer.length,8);
  buffer.writeUInt32LE(n,12);buffer.write('JSON',16);json.copy(buffer,20);
  buffer.writeUInt32LE(bin.length,20+n);buffer.writeUInt32LE(0x004e4942,24+n);bin.copy(buffer,28+n);
  return {name:'小型舞台.glb',mimeType:'model/gltf-binary',buffer}
}

test('My stages keeps preview off programme, saves locally, recalls a take and removes only the idle copy',{
  timeout:240000,skip:process.env.ELITESAND_SKIP_BROWSER_TESTS==='1'
},async t=>{
  const browser=await chromium.launch({executablePath:process.env.ELITESAND_TEST_BROWSER,
    args:['--mute-audio','--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage({locale:'zh-TW',viewport:{width:1390,height:940}});
  page.setDefaultTimeout(30000);
  // Step the preview and programme together. A software renderer can otherwise
  // spend the entire interaction continuously drawing both WebGL surfaces.
  const start=Date.now();
  await page.clock.install({time:start});
  await page.clock.pauseAt(start+5000);
  const frame=()=>page.clock.fastForward(34);
  const origin='http://localhost:17420',assets=resources(false),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const diagnostics=[];
  page.on('console',msg=>{
    if(['warning','error'].includes(msg.type())&&diagnostics.length<24)diagnostics.push(msg.text().slice(0,240))
  });
  await page.route('**/*',route=>{
    const url=new URL(route.request().url()),file=assets.get(decodeURIComponent(url.pathname));
    if(url.origin!==origin||!file){
      if(url.hostname==='outside.invalid')errors.push('external request');
      return route.abort()
    }
    return route.fulfill({path:file})
  });
  await page.addInitScript(()=>{
    window.addEventListener('stage-venue-error',e=>console.warn('venue',JSON.stringify(e.detail)));
    window.StageDiagnostics={report:(event,info)=>{
      if(event.startsWith('scene-'))console.warn(event,JSON.stringify(info))
    }};
    window.input={meta:{duration:36,title:'試演',id:'venue-test'},
      lyrics:Array.from({length:8},(_,i)=>({start:i*4000,duration:3500,text:'試演 '+i,words:[]})),
      audio:{bpm:120,duration:36,beats:Array.from({length:72},(_,i)=>i*.5),energyRate:10,energy:Array(360).fill(130)}}
  });
  const click=id=>page.locator('#'+id).click();
  const waitForStage=async key=>{
    const deadline=Date.now()+70000;
    while(Date.now()<deadline){
      await frame();
      if(await page.evaluate(id=>window.ready&&track.world.scene===id&&scenery&&
        !window.VenueChange?.active&&!stageOutput.verifying&&!!scenery.userData.stageKit===StageLibrary.local(id),key))return;
    }
    const state=await page.evaluate(()=>({scene:track.world.scene,transition:VenueChange.style,
        switching:VenueChange.active,verifying:stageOutput.verifying,local:!!scenery?.userData.stageKit,dialog:!!document.querySelector('dialog[open]'),
        renderer:gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL||gl.RENDERER)}));
    throw new Error(JSON.stringify({key,state,errors,diagnostics}))
  };
  const programme=()=>page.evaluate(()=>[track.world.scene,scenery.uuid,opts.place]);
  // Keep automatic transitions enabled, including on software WebGL.
  // The library test covers saving, taking and recalling the real GLB.
  // Real-time pacing and rollback are exercised in live-stage-venue-change.
  await page.goto(origin+'/index.html?place=studio&lite');
  await waitForStage('studio');
  await page.evaluate(()=>{
    history.replaceState(null,'','/index.html?lite');
    VenueChange.setStyle('auto');
    StageQuality.set({mode:'performance',fps:30});
  });
  assert.equal(await page.evaluate(()=>VenueChange.style),'auto');
  const initial=await programme();
  await click('venueLibrary');
  const file=page.locator('#vpFile');
  await file.setInputFiles(hall(true));
  await page.locator('#vpHint').filter({hasText:'外部'}).waitFor();
  assert.equal(await page.locator('#vpSave').isVisible(),false);
  assert.deepEqual(await programme(),initial);

  const original=hall();
  await file.setInputFiles(original);
  await page.locator('#vpShow').waitFor();
  assert.equal(await page.locator('#vpName').inputValue(),'小型舞台');
  await click('vpTrial');await frame();await frame();
  assert.equal(await page.locator('#vpTrial').textContent(),'停止試演');
  assert.deepEqual(await programme(),initial);await click('vpTrial');
  await click('vpSave');
  const entry=page.locator('#vpList button').filter({hasText:'小型舞台'});
  const key=await entry.getAttribute('data-id');
  assert.deepEqual(await programme(),initial);
  assert.equal(await page.evaluate(()=>StageLibrary.tour(2027)),null);

  await click('vpTake');
  assert.equal(await page.evaluate(()=>VenueChange.active),true);
  await waitForStage(key);
  await page.reload();await waitForStage(key);
  assert.equal(await page.evaluate(()=>VenueChange.style),'auto');
  assert.deepEqual(await page.evaluate(()=>{
    const model=scenery.userData.stageKit.m;
    return [model.lamps.length,model.candidates.length]
  }),[0,1]);
  await click('venueLibrary');await entry.click();await page.locator('#vpShow').waitFor();
  assert.ok(await page.locator('#vpRemove').isDisabled());
  assert.ok(await page.locator('#vpReplace').isDisabled());
  assert.match(await page.locator('#vpHint').innerText(),/切換到其他舞台/);
  await click('vpDone');
  await page.evaluate(()=>pref('place','studio'));await waitForStage('studio');
  await click('venueLibrary');await entry.click();
  const [replace]=await Promise.all([page.waitForEvent('filechooser'),click('vpReplace')]);
  await replace.setFiles(hall(true));
  await page.locator('#vpHint').filter({hasText:'外部'}).waitFor();
  assert.equal(await page.evaluate(async id=>(await StageLibrary.read(id)).byteLength,key),original.buffer.length);
  await entry.click();await click('vpRemove');
  assert.equal(await entry.count(),1);
  await click('vpRemove');await entry.waitFor({state:'detached'});
  assert.deepEqual(await page.evaluate(async id=>[StageLibrary.get(id),await StageLibrary.read(id),places[id]],key),
    [undefined,undefined,undefined]);
  assert.equal((await programme())[0],'studio');
  assert.deepEqual(errors,[])
});
