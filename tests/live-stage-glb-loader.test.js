'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const root=path.join(__dirname,'..','live-stage');
const modules=['engine/three.js','import/three-gltf.js','import/glb-loader.js'];
const worker='import/glb-worker.js';

test('Both isolated desktop and installer include the GLB validation worker and offline dependencies',()=>{
  const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
  const files=require('../tools/package-live-stage').rendererFiles(html);
  const local=require('../live-stage/integrations/host/assets.cjs').resources(false);
  for(const file of [...modules,worker]){
    assert.ok(files.includes('live-stage/'+file),file);
    assert.ok(local.has('/'+file),file);
    assert.ok(fs.statSync(path.join(root,file)).isFile())
  }
  assert.ok(html.indexOf(modules[0])<html.indexOf(modules[1]));
  assert.ok(html.indexOf(modules[1])<html.indexOf(modules[2]));
  assert.doesNotMatch(html,/<script[^>]*src="import\/glb-worker\.js"/)
});

// Two nodes reference one lamp, have identical names but distinct motion limits.
// One real PNG is embedded in BIN. No network, fixtures or application data.
function scene(edit=()=>{}){
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
  const data=Buffer.concat([Buffer.from(new Float32Array([0,0,0, 1,0,0, 1,1,0, 0,0, 1,0, 1,1]).buffer),png]);
  const spec={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0,1,2]}],
    buffers:[{byteLength:data.length}],bufferViews:[{buffer:0,byteLength:36},{buffer:0,byteOffset:36,byteLength:24},{buffer:0,byteOffset:60,byteLength:png.length}],
    accessors:[{bufferView:0,count:3,type:'VEC3',componentType:5126,min:[0,0,0],max:[1,1,0]},{bufferView:1,count:3,type:'VEC2',componentType:5126}],
    images:[{bufferView:2,mimeType:'image/png'}],textures:[{source:0}],
    materials:[{pbrMetallicRoughness:{baseColorTexture:{index:0}},doubleSided:true,emissiveFactor:[.4,.5,.6]}],
    meshes:[{primitives:[{attributes:{POSITION:0,TEXCOORD_0:1},material:0}]}],
    extensionsUsed:['KHR_lights_punctual'],extensionsRequired:['KHR_lights_punctual'],
    extensions:{KHR_lights_punctual:{lights:[{type:'spot',intensity:50,spot:{outerConeAngle:.4}}]}},
    nodes:[{name:'舞台',mesh:0},...[1,2].map(i=>({name:'吊燈',extras:{esPart:'head',esTilt:i*30},translation:[i,0,0],
      extensions:{KHR_lights_punctual:{light:0}}}))]};
  edit(spec,data);
  const json=Buffer.from(JSON.stringify(spec)),len=(json.length+3)&~3;
  const glb=Buffer.alloc(28+len+data.length,32);
  glb.write('glTF');glb.writeUInt32LE(2,4);glb.writeUInt32LE(glb.length,8);
  glb.writeUInt32LE(len,12);glb.write('JSON',16);json.copy(glb,20);
  glb.writeUInt32LE(data.length,20+len);glb.writeUInt32LE(0x004e4942,24+len);data.copy(glb,28+len);
  return new Uint8Array(glb)
}

test('Offline GLB importer validates, decodes and disposes only local stage resources',{
  timeout:45000,skip:process.env.ELITESAND_SKIP_BROWSER_TESTS==='1'
},async t=>{
  const executablePath=process.env.ELITESAND_TEST_BROWSER;
  const browser=await chromium.launch(executablePath?{executablePath}:{});
  t.after(()=>browser.close());
  const page=await browser.newPage(),requests=[];
  const site='https://stage-import.test/';
  await page.route('**/*',r=>{
    const url=r.request().url();
    if(url===site)return r.fulfill({contentType:'text/html;charset=utf-8',
      headers:{'Content-Security-Policy':"default-src 'self'; script-src 'self'; img-src 'self' blob:; worker-src 'self' blob:; object-src 'none'"},
      body:'<meta charset="utf-8">'+modules.map(name=>'<script src="'+name+'"></script>').join('')});
    for(const name of [...modules,worker])if(url===site+name){
      return r.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.join(root,name))})
    }
    requests.push(url);
    return r.abort()
  });
  await page.goto(site);

  await t.test('Uses the desk Three instance, retains extra properties and keeps each cloned light aimed independently',async()=>{
    const bytes=scene();
    const result=await page.evaluate(async input=>{
      const model=await StageGLB.load(input.buffer);
      const {scene,stats}=model,[mesh,left,right]=scene.children;
      const material=mesh.material,image=material.map.image;
      const deleted={geometry:0,material:0,map:0};
      mesh.geometry.addEventListener('dispose',()=>deleted.geometry++);
      material.addEventListener('dispose',()=>deleted.material++);
      material.map.addEventListener('dispose',()=>deleted.map++);
      const result={
        stats,size:input.byteLength,
        geometry:scene instanceof THREE.Group&&mesh instanceof THREE.Mesh&&mesh.name==='舞台',
        material:material.isMeshStandardMaterial&&material.side===THREE.DoubleSide&&material.emissive.b>0,
        image:image.width,lights:[left,right].map(l=>[l.isSpotLight,l.userData.esTilt,l.target.parent===l,l.intensity])
      };
      model.dispose();model.dispose();
      return {...result,deleted,closed:image.width===0}
    },bytes);
    assert.equal(result.size,bytes.byteLength);
    assert.ok(result.material&&result.geometry&&result.closed);
    assert.equal(result.stats.triangles,1);assert.equal(result.stats.lights,2);
    assert.equal(result.image,1);assert.equal(result.stats.texturePixels,1);
    assert.deepEqual(result.lights,[[true,30,true,50],[true,60,true,50]]);
    assert.deepEqual(result.deleted,{geometry:1,material:1,map:1})
  });
  await t.test('Meshes sharing one light definition may carry different rig markers. Extras cannot acquire desk state',async()=>{
    const extras={esPart:'fixture',esRole:'side',esId:'west',esPan:170,esTilt:45,mirrorActive:true,skipBake:true,
      stageGPU:true,house:{indoors:true},gltfExtensions:{unexpected:true}};
    const bytes=scene(j=>{
      j.nodes[1].extras=extras;
      j.nodes[2].extras={esPart:'head',esRole:{value:'bad'},esId:'<invalid>',esPan:'no',esTilt:23,esOther:1};
      j.materials[0].extras=extras;j.images[0].extras=extras
    });
    const got=await page.evaluate(async input=>{
      const model=await StageGLB.load(input);
      try{
        const [mesh,a,b]=model.scene.children;
        const extract=node=>Object.fromEntries(Object.entries(node.userData).filter(([k])=>k!=='name'));
        return [extract(a),extract(b),mesh.material.userData.stageGPU,mesh.material.map.userData.skipBake]
      }finally{model.dispose()}
    },bytes);
    assert.deepEqual(got,[{esPart:'fixture',esRole:'side',esId:'west',esPan:170,esTilt:45},{esPart:'head',esTilt:23},undefined,undefined])
  });
  await t.test('Counts every individual lamp, including repeated references, before creating the rendering graph',async()=>{
    const lights=n=>scene(j=>{
      j.nodes=[j.nodes[0],...Array.from({length:n},(_,i)=>({...j.nodes[1],translation:[i,0,0]}))];
      j.scenes[0].nodes=j.nodes.map((_,i)=>i)
    });
    const evaluate=input=>page.evaluate(async data=>{
      try{
        const model=await StageGLB.load(data);
        const lamps=model.scene.children.slice(1);
        const state=[model.stats.lights,new Set(lamps.map(x=>x.target)).size,lamps.every(x=>x.target.parent===x)];
        model.dispose();return state
      }catch(e){return e.code}
    },input);
    assert.deepEqual(await evaluate(lights(256)),[256,256,true]);
    assert.equal(await evaluate(lights(257)),'too-large')
  });
  await t.test('Unlit and emissive surfaces are standard inputs, inactive scenes are not loaded',async()=>{
    const bytes=scene(j=>{
      j.extensionsUsed.push('KHR_materials_unlit');j.extensionsRequired.push('KHR_materials_unlit');
      j.materials[0].extensions={KHR_materials_unlit:{}};
      j.scenes.push({nodes:[0]});j.scene=1
    });
    const result=await page.evaluate(async input=>{
      const model=await StageGLB.load(input);
      try{return [model.scene.children.length,model.stats.lights,model.scene.children[0].material.isMeshBasicMaterial]}
      finally{model.dispose()}
    },bytes);
    assert.deepEqual(result,[1,0,true])
  });
  await t.test('Rejects unsupported, oversized, malformed or external input without requesting a URL',async()=>{
    const invalid=[
      ['external',j=>j.images[0].uri='https://outside.invalid/sample.png'],
      ['external',j=>j.buffers[0].uri='file:///unused.bin'],
      ['unsupported',j=>j.extensionsRequired.push('KHR_draco_mesh_compression')],
      ['too-large',j=>j.accessors[0].count=8000000],
      ['invalid',j=>j.nodes[1].children=[1]],
      ['invalid',j=>j.nodes[1].children=[2]],
      ['invalid',j=>j.nodes[1].children=[43]],
      ['invalid',j=>j.nodes[1].extras={constructor:{broken:true}}],
      ['too-large',j=>j.meshes[0].primitives=Array(4097).fill(j.meshes[0].primitives[0])],
      ['too-large',j=>{j.accessors[0].count=1200000;j.nodes[1].mesh=0;j.nodes[2].mesh=0}],
      ['external',j=>j.images[0].uri='data:image/png;base64,AA=='],
      ['invalid',j=>j.nodes[1].extras=JSON.parse('{"__proto__":{}}')],
      ['invalid',j=>j.bufferViews[0].byteLength=1],
      ['invalid',(j,b)=>b.writeFloatLE(NaN,0)],
      ['empty',j=>j.scenes[0].nodes=[1,2]]
    ];
    for(const [code,edit] of invalid){
      const got=await page.evaluate(async input=>{
        try{const imported=await StageGLB.load(input);imported.dispose();return 'accepted'}
        catch(e){return e.code}
      },scene(edit));
      assert.equal(got,code,String(edit))
    }
    assert.deepEqual(requests,[])
  });
  await t.test('Pre-cancelled and interrupted imports both abort; the next preview can be loaded',async()=>{
    const result=await page.evaluate(async bytes=>{
      const names=[];
      for(const early of [true,false]){
        const ctrl=new AbortController();
        if(early)ctrl.abort();
        const loading=StageGLB.load(bytes,{signal:ctrl.signal});ctrl.abort();
        try{await loading}catch(e){names.push(e.name)}
      }
      const imported=await StageGLB.load(bytes);
      imported.dispose();return names
    },scene());
    assert.deepEqual(result,['AbortError','AbortError'])
  })
});
