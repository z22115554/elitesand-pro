'use strict';
// After running build.py, exercise the actual Live Stage loader and moving heads.
// Usage: node tools/live-stage-kit/verify.cjs <kit-folder> [--gpu]
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const kit=process.argv[2];
if(!kit)throw Error('Pass the directory containing the three GLB files');
const base=path.resolve(__dirname,'../../live-stage');
const js=['engine/three.js','import/three-gltf.js','import/glb-loader.js',
          'engine/stages/room-map.js','engine/stages/surfaces.js',
          'engine/stages/lighting.js','venue/fixture-rig.js','venue/fixture-light.js'];
const url='https://kit.test/';
const expected={
  Meridian:{lights:20,heads:20,screens:3,marks:true,roles:{front:4,back:8,side:4,audience:4}},
  'Live-Stage-Lights':{lights:10,heads:9,screens:3,marks:true,
    roles:{front:1,back:1,side:1,follow:1,gobo:1,audience:1,floor:1,wash:1,laser:1,strip:1}},
  Unmarked:{lights:6,heads:0,screens:0,marks:false}
};

async function check({buffer,gpu}){
  const model=await StageGLB.load(buffer.buffer);
  const m=StageFixtures.inspect(model.scene);
  const rig=StageFixtureLight.create(m);
  let metadata=false;
  try{
    if(gpu){
      const device=new THREE.WebGLRenderer(),room=new THREE.Scene();
      try{
        const camera=new THREE.PerspectiveCamera(60,16/9,.1,100);
        camera.position.set(0,3,14);camera.lookAt(0,2,0);
        device.setSize(480,270);
        room.add(rig.root);
        device.compile(room,camera);
        const warmed=device.info.programs.length;
        for(const time of [0,.75,2.5]){
          rig.draw(time,null,1,-1,true);
          device.render(room,camera);
          if(!device.info.render.calls||device.info.programs.length!==warmed)
            throw Error('Live rendering missed a preflight variant');
          if(device.info.programs.some(p=>p.diagnostics?.runnable===false)||device.getContext().getError())
            throw Error('Invalid optical shader')
        }
      }finally{
        StageFixtures.restore(m);
        room.remove(rig.root);
        device.dispose();device.forceContextLoss()
      }
    }
    const heads=m.lamps.filter(l=>l.pan);
    const roles={};
    for(const lamp of m.lamps)roles[lamp.role]=(roles[lamp.role]||0)+1;
    model.scene.traverse(node=>metadata||=!!node.userData.esPart);
    const initial=heads.map(l=>[l.pan.quaternion.clone(),l.tilt.quaternion.clone()]);
    const directions=new Set();
    const seen=new Set();
    for(const lamp of heads){
      if(!lamp.lens?.isMesh)throw Error(lamp.id+' has no emissive surface');
      if(seen.has(lamp.light)||seen.has(lamp.lens.material))throw Error('Coupled lamps');
      seen.add(lamp.light);seen.add(lamp.lens.material);
    }
    const direction=new THREE.Vector3(),point=new THREE.Vector3(),delta=new THREE.Vector3();
    const verify=(lamp)=>{
      lamp.lens.updateWorldMatrix(true,false);
      point.setFromMatrixPosition(lamp.lens.matrixWorld);
      delta.subVectors(lamp.origin,point);
      if(delta.length()>.008||delta.normalize().dot(lamp.dir)<.99999)
        throw Error(lamp.id+' lens and emitter do not coincide');
      if(!Number.isFinite(lamp.dir.length())||Math.abs(lamp.dir.length()-1)>.00001)
        throw Error('Invalid lamp axis');
    };
    for(let tick=0;tick<=80;tick++){
      rig.draw(tick/16,null,1,-1,true);
      for(const lamp of heads){
        verify(lamp);
        if(lamp.dir.angleTo(lamp.axis)>.01)directions.add(lamp);
      }
    }
    for(const lamp of heads){
      const target=new THREE.Vector3(-.75,1.65,2.65);
      StageFixtures.turn(lamp,target);
      direction.subVectors(target,lamp.pivot).normalize();
      if(direction.dot(lamp.dir)<.9999)throw Error(lamp.id+' missed a reachable mark');
    }
    const canSolo=rig.control.lampKeys;
    for(const lamp of m.lamps){
      rig.draw(1,null,1,lamp.channel,true);
      if(!canSolo.includes(lamp.id)||m.lamps.some(l=>(l.power>0)!==(l===lamp)))
        throw Error('Independent dimmer failed for '+lamp.id);
    }
    const shellCount=m.missing.length;
    StageFixtures.restore(m);
    if(heads.some((l,i)=>l.pan.quaternion.angleTo(initial[i][0])>.002||
                l.tilt.quaternion.angleTo(initial[i][1])>.002))
      throw Error('Could not return to default pose');
    const screens=m.screens.length;
    const marks=!!m.singer&&!!m.detail&&metadata;
    return {lights:m.lamps.length,heads:heads.length,screens,marks,roles,
      shellCount,moved:directions.size,draws:model.stats.drawCalls,triangles:model.stats.triangles};
  }finally{rig.release();model.dispose()}
}

(async()=>{
  const exe=process.env.ELITESAND_TEST_BROWSER;
  const browser=await chromium.launch(exe?{executablePath:exe}:{});
  try{
    const page=await browser.newPage();
    const denied=[];
    await page.route('**/*',route=>{
      const u=route.request().url();
      if(u===url)return route.fulfill({contentType:'text/html;charset=utf-8',
        body:js.map(f=>'<script src="'+f+'"></script>').join('')});
      const file=[...js,'import/glb-worker.js'].find(f=>url+f===u);
      if(file)return route.fulfill({contentType:'text/javascript',body:fs.readFileSync(path.join(base,file))});
      denied.push(u);
      return route.abort()
    });
    await page.goto(url);
    for(const [name,spec] of Object.entries(expected)){
      const data=new Uint8Array(fs.readFileSync(path.join(kit,name+'.glb')));
      const result=await page.evaluate(check,{buffer:data,gpu:process.argv.includes('--gpu')});
      assert.equal(result.moved,spec.heads,name);
      assert.equal(result.shellCount,0,name);
      for(const [k,value] of Object.entries(spec))assert.deepEqual(result[k],value,name+' '+k);
      console.log(name,result);
    }
    assert.deepEqual(denied,[]);
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
