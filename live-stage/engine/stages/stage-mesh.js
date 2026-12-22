'use strict';
// Offline model registry. Only decode the active set. Theatre disposes its GPU buffers on a stage change.
const StageMesh=(()=>{
 const sets=new Map();
 function bytes(data){
   const a=atob(data),b=new Uint8Array(a.length);
   for(let i=0;i<a.length;i++)b[i]=a.charCodeAt(i);
   return b;
 }
 function parts(id){
   return sets.get(id).map(([name,object,hex,v,f])=>{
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
     geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(bytes(f).buffer),1));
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
 return {has:id=>sets.has(id),define:(id,data)=>sets.set(id,data),parts,mount};
})();
