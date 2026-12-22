'use strict';
function venueTools(kit){
 const {w,instance,mesh,q,line,dot,card,lamp,metal,plain,iron,stone,brass,gold,white,cache,r}=kit;
 const cube=new T.BoxGeometry(),shaft=new T.CylinderGeometry(1,1,1,36),sides=[-1,1];
 const silk=(c,gloss=0x131016)=>new T.MeshPhongMaterial({color:new T.Color(...c),side:T.DoubleSide,shininess:28,specular:gloss});
 const paint=(color)=>silk(new T.Color(color).toArray());
 const glow=hex=>plain(new T.Color(hex).toArray());
 const coal=paint('#191925'),ivory=paint('#f1dbac'),walnut=paint('#663b2a'),silver=metal([.21,.23,.29],0xadbed8);
 const amber=glow('#ffbf74'),teal=glow('#72efff'),magenta=glow('#ff579e');
 const box=(x,y,z,width,height,depth,mat,angle=0,perfect=0)=>instance(cube,mat,V(x,y,z),V(width,height,depth),typeof angle==='number'?q(0,angle):angle,perfect);
 function cylinder(x,y,z,top,base,height,mat,segments=32,rot){
   const id='tube'+segments+':'+(top/base).toFixed(3);
   if(!cache.has(id))cache.set(id,new T.CylinderGeometry(top/base,1,1,segments));
   instance(cache.get(id),mat,V(x,y,z),V(base,height,base),rot)
 }
 function polyline(points,radius,material){
   for(let i=1;i<points.length;i++)line(points[i-1],points[i],radius,material)
 }
 function strip(fn,n,rad,mat){polyline(Array.from({length:n+1},(_,i)=>fn(i/n)),rad,mat)}
 function surface(cols,rows,fn,mat){
   const g=new T.PlaneGeometry(1,1,cols,rows),a=g.attributes.position;
   for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
     const v=fn(i/cols,j/rows);a.setXYZ(j*(cols+1)+i,v.x,v.y,v.z)
   }
   g.computeVertexNormals();g.computeBoundingSphere();return mesh(g,mat,V())
 }
 // A real arched opening, including segmented voussoirs, intrados and two stone lips.
 function masonry(x,y,z,radius,rise,thick,depth,palette,n=27){
   const point=(angle,d)=>V(x+(radius+d)*cos(angle),y+(rise+d)*sin(angle),z);
   for(let i=0;i<n;i++){
     const a=PI*(i+.5)/n,p=point(a,thick*.5),u=point(PI*i/n,thick*.5),v=point(PI*(i+1)/n,thick*.5);
     const key=i===(n-1)/2;
     box(p.x,p.y,p.z,u.distanceTo(v)*.992,thick*(key?1.46:1),depth*(key?1.27:1),palette[i%palette.length],q(0,0,Math.atan2(v.y-u.y,v.x-u.x)))
   }
   for(let dist of [0,thick])strip(t=>point(PI*t,dist).add(V(0,0,depth*.5)),n,.035,palette[0])
 }
 function stair(x,z,span,steps,rise,run,body,border,y0=0,angle=0){
   const p=(y,d)=>V(x+sin(angle)*d,y+y0,z+cos(angle)*d);
   for(let i=0;i<steps;i++){
     const h=rise*(i+1),d=-i*run,a=p(h/2,d),b=p(h-.018,d+run*.51);
     box(a.x,a.y,a.z,span,h,run+.005,body,angle);
     box(b.x,b.y,b.z,span+.016,.038,.054,border,angle);
     const shade=p(h-rise*.57,d+run*.505);
     box(shade.x,shade.y,shade.z,span,.052,.024,coal,angle)
   }
 }
 function girder(a,b,radius=.29,mat=iron){
   const axis=b.clone().sub(a).normalize(),e=axis.clone().cross(Math.abs(axis.y)>.85?Zaxis:Yaxis).normalize().multiplyScalar(radius*.5);
   const f=axis.clone().cross(e),count=Math.ceil(a.distanceTo(b)/(.6+radius));
   const rails=[e,f,e.clone().negate(),f.clone().negate()];
   for(let j=0;j<4;j++){
     const p=rails[j],v=rails[(j+1)%4];
     line(a.clone().add(p),b.clone().add(p),.027,mat);
     for(let i=0;i<count;i++)line(a.clone().lerp(b,i/count).add(i%2?p:v),a.clone().lerp(b,(i+1)/count).add(i%2?v:p),.013,mat)
   }
 }
 const coneGeo=new T.CylinderGeometry(.1,1,1,22,1,true);coneGeo.translate(0,-.5,0);
 const down=V(0,-1,0);
 function beam(origin,destination,colour,radius=1.5,strength=.25,swing=0,phase=0,fixture=true){
   const m=new T.ShaderMaterial({transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.FrontSide,
   uniforms:{tint:{value:new T.Color(colour)},power:{value:strength}},
   vertexShader:'varying vec3 normalV,viewV;varying float along;void main(){vec4 p=modelViewMatrix*vec4(position,1.);along=uv.y;normalV=normalMatrix*normal;viewV=-p.xyz;gl_Position=projectionMatrix*p;}',
   fragmentShader:'varying vec3 normalV,viewV;varying float along;uniform vec3 tint;uniform float power;void main(){float k=abs(dot(normalize(normalV),normalize(viewV)));k=pow(k,1.75)*smoothstep(.0,.6,along)*(.18+.82*along);gl_FragColor=vec4(tint,power*k);}'});
   const fan=mesh(coneGeo,m,origin);fan.renderOrder=3;
   if(fixture){
     const dir=destination.clone().sub(origin).normalize();
     line(origin.clone().addScaledVector(dir,-.38),origin,.148,coal);
     line(origin.clone().addScaledVector(dir,-.051),origin.clone().addScaledVector(dir,.021),.123,white);
     dot(origin,.102,white);card(6,origin,1.62,1.62,q(),.65,true,new T.Color(colour).toArray(),5)
   }
   const dir=V();animated.push((t,a)=>{
     dir.copy(destination).sub(origin);
     dir.x+=swing*sin(phase+t*.38);dir.z+=swing*.41*sin(phase*5+t*.31);
     fan.scale.set(radius,dir.length(),radius);fan.quaternion.setFromUnitVectors(down,dir.normalize());
     m.uniforms.power.value=strength*(.74+.39*a.fire+(fixture?.09*a.pulse:0))
   })
 }
 function lights(x,y,z,across,count,col=white){
   for(let j=0;j<count;j++){
     const u=j/Math.max(1,count-1),p=V(x+across*u,y,z);
     dot(p,.052,col);if(j%3===0)lamp(p,.63,.47)
   }
 }
 function mapCanvas(width,height,draw){
    const c=paper(width,height);draw(c,width,height);const map=texture(c.canvas);reusable.push(map);return map
 }
 function tiled(id,col,blockW=54,blockH=27){
   const map=mapCanvas(1024,1024,(ctx,W,H)=>{
     ctx.fillStyle='#191722';ctx.fillRect(0,0,W,H);
     for(let row=0;row*blockH<H;row++)for(let j=-1;j*blockW<W;j++){
       let x=(j+(row%2)*.5)*blockW,y=row*blockH;
       const c=col[Math.floor(r()*col.length)];
       ctx.fillStyle=c;ctx.fillRect(x+1,y+1,blockW-2,blockH-2);
       ctx.fillStyle='#fff6e528';ctx.fillRect(x+2,y+1,blockW-3,2);
       ctx.fillStyle='#09062345';ctx.fillRect(x+1,y+blockH-4,blockW-2,3)
     }
     for(let j=0;j<68000;j++){ctx.fillStyle=j%2?'#ffeeb218':'#00000032';ctx.fillRect(r()*W,r()*H,1+r()*3,1+r()*1.45)}
     const g=ctx.createLinearGradient(0,0,0,H);g.addColorStop(0,'#08071842');g.addColorStop(.5,'#180b0600');g.addColorStop(.9,'#12091230');g.addColorStop(1,'#0a081ac0');ctx.fillStyle=g;ctx.fillRect(0,0,W,H)
   });
   return new T.MeshPhongMaterial({map,side:T.DoubleSide,specular:0x111114,shininess:7})
 }
 function rockBank(x,y,z,scale,materials){
   const geo=cache.get('crag')||new T.DodecahedronGeometry(1,0);
   cache.set('crag',geo);
   for(let i=0;i<34;i++){
     let a=2.4*i,d=Math.sqrt(i/34),R=(.14+.28*r())*scale;
     instance(geo,materials[i%materials.length],V(x+cos(a)*d*scale,y+.15*scale*(1-d),z+sin(a)*d*scale*.61),V(R,R*(.47+r()*.69),R*.83),q(r(),a,r()))
   }
 }
 return {...kit,box,cylinder,polyline,strip,surface,masonry,stair,girder,beam,lights,mapCanvas,tiled,rockBank,coal,ivory,walnut,silver,amber,teal,magenta,silk,paint,glow,sides}
}
