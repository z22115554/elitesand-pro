'use strict';
// Tools shared by the acoustic backline, architectural profiles and suspended scenery.
function atelierKit(k){
 const {T,V,Q,PI,tau,halves,cos,sin,geom,place,shader,box,tube,drum,ball,ring,cable,glow,foot,black,grille}=k;
 const steel=0x9a9caf,brass=0xc69558,ebony=0x161525;
 const unit=V(1,1,1);
 function profile(tag,p,pts,col,f=0,q=Q(),scale=unit,n=36){
   const g=geom('lathe-'+tag,()=>new T.LatheGeometry(pts.map(([r,y])=>new T.Vector2(r,y)),n));
   place(g,p,scale,q,col,f)
 }
 function arc(tag,p,fn,r,c,f=1,q=Q(),n=48){
   const g=geom('curve-'+tag,()=>new T.TubeGeometry(new T.CatmullRomCurve3(
     Array.from({length:n+1},(_,i)=>fn(i/n))),n,r,8,false));
   place(g,p,unit,q,c,f)
 }
 function sphere(material){
   material.userData.skipBake=true;
   place(new T.SphereGeometry(77,72,40),V(),unit,Q(),0xffffff,material)
 }
 function wind(material,expression){
   const key='gl_Position=projectionMatrix*viewMatrix';
   material.vertexShader=material.vertexShader.replace(key,expression+'\n '+key);
   material.userData.skipBake=true;return material
 }
 function stand(x,y,z,h,s=.24,c=steel){
   drum(x,y+h*.5+.03,z,.014,h-.056,c,1,12);
   for(const b of [.119,.33,h*.72])drum(x,y+b,z,.023,.049,ebony,1,12);
   for(let i=0;i<3;i++){
     let a=tau*i/3,p=V(x+sin(a)*s,y+.021,z+s*cos(a));
     tube(V(x,y+.34,z),p,.012,c,1,8);
     tube(V(x,y+.113,z),p.clone().lerp(V(x,y+.34,z),.38),.008,c,1,8);
     ball(p,.025,black)
   }
   foot(x,y,z,.7,.62,.64)
 }
 function drums(X,Y,Z,a,tint){
   const q=Q(0,a),at=(x,y,z)=>V(x,y,z).applyQuaternion(q).add(V(X,Y,Z));
   function tom(x,y,z,r,h,tilt=0,kick=false){
     const p=at(x,y,z),rot=q.clone().multiply(Q(tilt));
     const f=(i,j,l)=>V(i,j,l).applyQuaternion(rot).add(p);
     tube(f(0,-h/2,0),f(0,h/2,0),r,tint,6,40);
     for(let side of halves){
       const t=side*h*.5;
       tube(f(0,t-side*.012,0),f(0,t+side*.003,0),r+.009,steel,1,40);
       tube(f(0,t,0),f(0,t+side*.007,0),r*.957,kick&&side>0?0xe7d5af:0x504761,0,40);
       ring(f(0,t+side*.013,0),r,.011,kick?brass:steel,1,rot.clone().multiply(Q(PI*.5)));
     }
     for(let i=0;i<8;i++){
       let u=(r+.008)*cos(i*PI/4),v=(r+.008)*sin(i*PI/4);
       tube(f(u,-h*.5,v),f(u,h*.5,v),.007,steel,1,6)
     }
     if(kick){
       tube(f(.126,h*.5+.01,-.11),f(.126,h*.5+.012,-.11),.05,black,0,20);
       for(let s of halves)tube(f(.255*s,.13,-.06),at(.375*s,.008,.128),.015,steel,1);
     }
   }
   foot(X,Y,Z,3.28,2.01,.83,a);
   tom(0,.326,0,.312,.45,PI*.5,true);
   tom(-.18,.828,-.06,.159,.237,.28);tom(.176,.798,-.06,.168,.25,.28);
   tube(at(0,.579,0),at(0,.89,-.088),.025,steel,1);
   for(let s of halves)tube(at(0,.78,-.06),at(s*.17,.78,-.06),.017,steel,1);
   tom(.44,.643,-.396,.191,.149);tom(-.602,.528,-.402,.223,.412);
   for(let i=0;i<3;i++)for(let s of halves){
     const dx=s<0?-.602:.44;
     tube(at(dx+.168*cos(tau*i/3),.59,-.4+.168*sin(tau*i/3)),at(dx+.228*cos(tau*i/3),.006,-.4+.228*sin(tau*i/3)),.013,steel,1)
   }
   for(let [x,z,h,r,b] of [[-.86,.003,1.29,.279,-.15],[.69,.098,1.31,.249,.17],[.77,-.61,1.02,.177,.026],[-.56,-.72,1.102,.241,-.225]]){
     const p=at(x,0,z);
     stand(p.x,p.y,p.z,h+.048,.201);
     const metal=()=>[[.006,.061],[.016,.061],[.033,.055],[.05,.033],[.107,.026],[.21,.015],[.28,.004],[.28,0],[.046,.025],[.01,.045]];
     profile('cym',at(x,h-.054,z),metal(),0xf2bb62,1,Q(.148,a,b),V(r/.28,1,r/.28));
     if(x===.77)profile('cym',at(x,h-.088,z),metal(),brass,1,Q(.148,a,b),V(r/.28,1,r/.28));
     drum(p.x,Y+h+.027,p.z,.024,.025,black)
   }
   const seat=at(0,.55,-.798);drum(seat.x,seat.y,seat.z,.202,.105,ebony,6);
   stand(seat.x,Y,seat.z,.54);
 }
 const weave=shader(`void main(){
    vec2 p=st*vec2(61.,46.);
    float g=.5+.5*cos(6.283*p.y)*cos(6.283*p.x);
    vec2 w=fwidth(p);
    float a=1.-smoothstep(.29,.88,max(w.x,w.y));
    gl_FragColor=vec4(ink*(.56+.38*(g-.5)*a-.19*length(st-.5)),1.);
 }`);
 function amp(x,y,z,angle,col){
   const q=Q(0,angle),at=(u,v,w)=>V(u,v,w).applyQuaternion(q).add(V(x,y,z));
   const board=(u,v,w,a,b,d,c,f)=>place(geom('box',()=>new T.BoxGeometry()),at(u,v,w),V(a,b,d),q,c,f);
   board(0,.404,0,.844,.742,.364,col,6);
   board(0,.408,.184,.778,.583,.019,0x766863,weave);
   for(const s of halves){
     board(0,.407+s*.303,.192,.79,.012,.016,brass,1);
     board(.394*s,.407,.192,.012,.62,.016,brass,1);
     board(.31*s,.022,0,.068,.052,.246,black);
     board(.134*s,.798,0,.023,.058,.032,steel,1)
   }
   board(0,.822,0,.28,.032,.032,black);
   for(let j=-3;j<=3;j++)tube(at(j*.054,.734,.185),at(j*.054,.734,.21),.012,brass,1);
   foot(x,y,z,1.5,.93,.83,angle)
 }
 return {profile,arc,sphere,wind,stand,drums,amp,brass,steel,ebony};
}
