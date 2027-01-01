'use strict';
// Offline model registry. Only decode the active set. Theatre disposes its GPU buffers on a stage change.
const StageMesh=(()=>{
 const sets=new Map(),loading=new Map();
 // Large venues are listed as <link rel="stage-model"> so the packager still
 // sees them, but the file is only read when the venue is first staged.
 const source=id=>typeof id==='string'&&/^[a-z][a-z0-9_-]*$/.test(id)&&document.querySelector('link[rel="stage-model"][data-stage="'+id+'"]');
 // One reload hint per desk. Fetch early, but let the validated configuration
 // and the song select and execute their model as usual. Never guess a tour.
 const hint='live-stage.next-model';
 function hintNext(id){
   try{if(source(id))sessionStorage.setItem(hint,id)}catch{}
 }
 try{
   const id=sessionStorage.getItem(hint);
   if(id){
     sessionStorage.removeItem(hint);
     const model=source(id);
     if(model){
       const link=document.createElement('link');
       link.rel='preload';link.as='script';link.href=model.getAttribute('href');
       document.head.append(link)
     }
   }
 }catch{}
 const pending=id=>!sets.has(id)&&!!source(id);
 function load(id){
   if(!pending(id))return Promise.resolve();
   if(!loading.has(id))loading.set(id,new Promise((done,fail)=>{
     const script=document.createElement('script');
     script.onload=()=>sets.has(id)?done():fail(Error('Empty stage model '+id));
     script.onerror=()=>fail(Error('Missing stage model '+id));
     script.src=source(id).getAttribute('href');
     document.head.append(script)
   }).finally(()=>loading.delete(id)));
   return loading.get(id)
 }
 function bytes(data){
   // Decode straight into the mesh buffer where available. The fallback
   // keeps the same byte layout on older browser sources.
   if(typeof Uint8Array.fromBase64==='function')return Uint8Array.fromBase64(data);
   const a=atob(data),b=new Uint8Array(a.length);
   for(let i=0;i<a.length;i++)b[i]=a.charCodeAt(i);
   return b;
 }
 function parts(id){
   return sets.get(id).map(([name,object,hex,v,f,occlusion])=>{
     const input=new DataView(bytes(v).buffer),count=input.byteLength/22;
     const positions=new Float32Array(count*3), normals=new Int16Array(count*3), uv=new Float32Array(count*2);
     for(let i=0,b=0;i<count;i++,b+=22){
       for(let j=0;j<3;j++){
         positions[3*i+j]=input.getFloat32(b+4*j,true);
         normals[3*i+j]=input.getInt16(b+12+2*j,true);
       }
       for(let j=0;j<2;j++)uv[i*2+j]=THREE.DataUtils.fromHalfFloat(input.getUint16(b+18+2*j,true));
     }
     const geometry=new THREE.BufferGeometry();
     geometry.userData.authored=true;geometry.name=name;
     geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));
     geometry.setAttribute('normal',new THREE.BufferAttribute(normals,3,true));
     geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));
     // Models with a baked occlusion channel also use the short index when it fits.
     if(occlusion)geometry.setAttribute('occ',new THREE.BufferAttribute(bytes(occlusion),1,true));
     const Index=occlusion&&count<65536?Uint16Array:Uint32Array;
     geometry.setIndex(new THREE.BufferAttribute(new Index(bytes(f).buffer),1));
     return {name,object,hex,geometry};
   });
 }
 function mount(k,id,finish=()=>0){
   for(const {name,object,hex,geometry} of parts(id)){
     const mat=finish(name,object,hex);
     if(mat===false){geometry.dispose();continue}
     k.place(geometry,k.V(),k.V(1,1,1),k.Q(),hex,mat??0);
   }
 }
 return {pending,load,hintNext,has:id=>sets.has(id),define:(id,data)=>sets.set(id,data),parts,mount};
})();
