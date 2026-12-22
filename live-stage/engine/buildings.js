function tint(h,l=.63,s=.77){
 const t=n=>{let k=(n+h/30)%12;return l-s*Math.min(l,1-l)*Math.max(-1,Math.min(k-3,9-k,1))};
 return [t(0),t(8),t(4)]
}
function construct(){
 const w=world,r=dice(w.seed),F=w.features;
 const metal=(rgb,spec=0xffedc9)=>new T.MeshPhongMaterial({color:new T.Color(...rgb),shininess:68,specular:spec});
 const brass=metal([.35,.17,.049],0xffe6ae),copper=metal([.19,.065,.029],0xb58e55),stone=metal(mul(inkA,.116),0x605375),iron=metal(mul(inkA,.044),0x67738a);
 const plain=(rgb)=>new T.MeshBasicMaterial({color:new T.Color(...rgb),side:T.DoubleSide});
 const gold=plain([1.33,.89,.399]),white=plain([1.34,1.23,.91]),neon=plain(mul(inkA,1.48)),ruby=plain(mul(inkB,1.34));
 const swatch=(n)=>{
   if(!mapped.has(n)){
    const u=atlas.clone();u.repeat.set(.248,.248);u.offset.set(n%4*.25+.001,.751-(n>>2)*.25);
    u.needsUpdate=true;mapped.set(n,u)
   }
   return mapped.get(n)
 };
 const buckets=new Map(),cache=new Map(),plane=new T.PlaneGeometry(),bead=new T.SphereGeometry(1,12,9),rod=new T.CylinderGeometry(1,1,1,10);
 function instance(geo,mat,p,sc,rot,order=0){
    const key=geo.uuid+mat.uuid+order;
    if(!buckets.has(key))buckets.set(key,{geo,mat,order,items:[]});
    const matrix=new T.Matrix4().compose(p,rot||new T.Quaternion(),sc);
    buckets.get(key).items.push(matrix);return matrix
 }
 function mesh(geo,mat,p,rot,parent=scenery){
    const o=new T.Mesh(geo,mat);o.position.copy(p);if(rot)o.rotation.set(...rot);parent.add(o);return o
 }
 const q=(x=0,y=0,z=0)=>new T.Quaternion().setFromEuler(new T.Euler(x,y,z,'YXZ'));
 const dot=(p,radius,mat=brass,f=1)=>instance(bead,mat,p,V(radius,radius*f,radius));
 function line(a,b,thick,mat=brass){
  const d=b.clone().sub(a);instance(rod,mat,a.clone().lerp(b,.5),V(thick,d.length(),thick),new T.Quaternion().setFromUnitVectors(Yaxis,d.normalize()))
 }
 function ring(p,R,tube,mat=brass,rx=0,ry=0,rz=0){
    let id=R.toFixed(3)+'|'+tube;
    if(!cache.has(id))cache.set(id,new T.TorusGeometry(R,tube,8,Math.max(48,Math.round(R*20))));
    instance(cache.get(id),mat,p,V(1,1,1),q(rx,ry,rz))
 }
 const stampCache=new Map();
 // Keep the plane of focus clear when tracking past blossoms, glass panels and lights.
 const lensRange={value:1};animated.push((t,a)=>lensRange.value=a.d);
 function softenForeground(material){
   material.onBeforeCompile=shader=>{
     shader.uniforms.lensRange=lensRange;
     shader.fragmentShader='uniform float lensRange;\n'+shader.fragmentShader.replace('#include <alphatest_fragment>',
      'diffuseColor.a *= smoothstep(.38,.89,1. / (gl_FragCoord.w*lensRange));\n#include <alphatest_fragment>');
   }
 }
 function material(id,glow,opacity,tone){
   let key=[id,glow,opacity,...tone].join('_');
   if(!stampCache.has(key))stampCache.set(key,new T.MeshBasicMaterial({map:swatch(id),color:new T.Color(...tone),transparent:true,opacity,alphaTest:glow?.004:.025,depthWrite:!glow&&opacity>.7,side:T.DoubleSide,blending:glow?T.AdditiveBlending:T.NormalBlending}));
   const m=stampCache.get(key);if(!m.userData.fade){softenForeground(m);m.userData.fade=true}
   return m
 }
 function card(id,p,a,b,rot=q(),alpha=1,glow=false,col=[1,1,1],idx=1){
    let mat=material(id,glow,alpha,col);mat.forceSinglePass=true;
    instance(plane,mat,p,V(a,b,1),rot,idx)
 }
 function lamp(p,size=.67,alpha=.54){
   dot(p,.036,white);
   card(6,p,size,size,q(),alpha,true,[1,.93,.81],4);
   card(6,p,size,size,q(0,PI/2),alpha*.65,true,[1,.89,.6],4)
 }
 const silkForm=new T.SphereGeometry(1,24,20);
 const silk=new T.ShaderMaterial({transparent:true,uniforms:{lensRange},vertexShader:`
   varying vec2 coord;
   void main(){coord=uv;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
   fragmentShader:`
   uniform float lensRange;
   varying vec2 coord;
   void main(){
     float h=sin((coord.y-.5)*3.141593);
     float seam=.17*smoothstep(.83,1.,cos(h*27.))+.12*smoothstep(.9,1.,cos(coord.x*75.398));
     float lit=pow(max(0.,1.-h*h),.7)*(.87+.13*cos(6.283*coord.x));
     float wick=.025*sin(h*58.)+.022*cos(coord.x*144.);
     vec3 rgb=mix(vec3(.58,.13,.02),vec3(1.21,.77,.38),lit)+wick-seam;
     float a=smoothstep(.36,.8,1./(gl_FragCoord.w*lensRange));
     if(a<.04)discard;
     gl_FragColor=vec4(rgb,a);
   }`});
 function pendant(p,len,h){
   line(p,V(p.x,p.y-len,p.z),.005,brass);const tip=V(p.x,p.y-len,p.z);
   instance(silkForm,silk,tip,V(h*.222,h*.31,h*.222),q(0,p.x*4.26),2);
   for(let sign of [-1,1]){
     const at=tip.clone().add(V(0,sign*h*.298,0));
     instance(rod,copper,at,V(.104*h,.054*h,.104*h));
     instance(rod,brass,at.add(V(0,-sign*h*.021,0)),V(.122*h,.014*h,.122*h))
   }
   const knot=tip.clone().add(V(0,-h*.39,0));
   dot(knot,.023,brass);line(tip,knot,.006,brass);
   for(let k=-1;k<=1;k++)line(knot,knot.clone().add(V(k*.021,-.137*h,0)),.006,copper);
   card(6,tip,h*1.94,h*1.94,q(),.41,true,[1,.46,.17],3)
 }
 const groove=i=>w.contour[Math.abs(i)%w.contour.length];
 function pillar(x,z,h,style){
   const p=V(x,0,z);
   line(p,V(x,h,z),.135,style);
   for(let k=0;k<9;k++){
     let a=k*tau/9,X=x+.134*cos(a),Z=z+.134*sin(a);
     line(V(X,.38,Z),V(X,h-.3,Z),.012,k%3?copper:brass)
   }
   for(let y of [.067,.164,.343,h-.27,h-.17,h-.04])ring(V(x,y,z),y===.067?.24:.178,y===.164?.076:.035,brass,PI/2);
   dot(V(x,h-.37,z),.191,brass,.37);dot(V(x,.28,z),.196,stone,.59)
 }
 function arch(o,rad,h,mat,slope=0){
   let key=[rad,h,slope,mat.uuid].join('/');
   if(!cache.has(key)){
     let pts=Array.from({length:29},(_,j)=>V(rad*cos(PI*j/28),h*sin(PI*j/28)+slope*pow(sin(PI*j/28),9),0));
     cache.set(key,new T.TubeGeometry(new T.CatmullRomCurve3(pts),48,mat===stone?.136:.025,7,false))
   }
   instance(cache.get(key),mat,o,V(1,1,1))
 }
 function dial(p,R,id=0){
   card(id,p,2*R,2*R,q(),1,false,[1.22,1.08,.92]);
   for(let f of [.955,.994,1.017])ring(p,R*f,.026,brass);
   let n=w.ribs*4;
   for(let j=0;j<n;j++){
     const a=tau*j/n;
     dot(V(p.x+R*cos(a),p.y+R*sin(a),p.z+.029),j%4?.02:.066,j%4?gold:white)
   }
   if(id===0){
     const hands=[];
     for(let j=0;j<2;j++){
       let g=new T.CylinderGeometry(.008,.029,R*(j?.82:.59),9);g.translate(0,R*(j?.29:.22),0);
       hands.push(mesh(g,gold,V(p.x,p.y,p.z+.04+j*.021)))
     }
     animated.push(t=>hands.forEach((o,j)=>o.rotation.z=-t*(j?.125:.012)-j*2.14))
   }
 }
 function garland(a,b,drop,num){
   let p=a;
   for(let j=1;j<=num;j++){
      const u=j/num,n=a.clone().lerp(b,u);n.y-=drop*4*u*(1-u);line(p,n,.006,brass);
      dot(n,j%4?.019:.043,j%4?gold:white);
      if(j%6===0)lamp(n,.52,.4);
      p=n
   }
 }
 function chandelier(x,y,z,R){
    line(V(x,11,z),V(x,y,z),.014,brass);
    for(let j=0;j<3;j++){
      const rad=R*(1-j*.31),h=y-j*.36;
      ring(V(x,h,z),rad,.038,brass,PI/2);
      ring(V(x,h+.076,z),rad,.009,gold,PI/2);
      for(let n=0;n<16;n++){
        let th=n*tau/16,a=V(x+sin(th)*rad,h,z+cos(th)*rad);
        if(j===0&&n%2===0)line(a,V(x,y+R*.81,z),.009,brass);
        const end=a.clone().add(V(0,-.19-.13*(n%2),0));line(a,end,.009,copper);
        dot(end,.035,white,2.55);
        if(n%3===0)lamp(end,.5,.39)
      }
    }
    card(7,V(x,y-2.17,z),R*4,4.4,q(),.48,true,[1,.69,.29])
 }
 const kit=venueTools({w,F,r,metal,brass,copper,stone,iron,plain,gold,white,neon,ruby,instance,mesh,q,dot,line,ring,card,lamp,pendant,pillar,arch,dial,garland,chandelier,groove,plane,rod,swatch,bead,cache});
 if(['sakura','bamboo','festival'].includes(w.scene))gardenScene(kit);
 else if(['metro','pier','drive','platform'].includes(w.scene))cityScene(kit);
 else theatreScene(kit);
 for(const {geo,mat,order,items} of buckets.values()){
    let o=new T.InstancedMesh(geo,mat,items.length);items.forEach((x,i)=>o.setMatrixAt(i,x));
    o.instanceMatrix.needsUpdate=true;o.renderOrder=order;
    o.frustumCulled=false;scenery.add(o)
 }
 createDynamics();
}
