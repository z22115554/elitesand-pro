function createDynamics(){
 const r=dice(world.seed^12789),n=params.has('lite')?322:880;
 const g=new T.BufferGeometry(),pp=new Float32Array(n*3),vv=new Float32Array(n*3);
 for(let j=0;j<n;j++){pp.set([r()*18-9,r()*7,r()*15-9.51],j*3);vv.set([r(),r(),r()],j*3)}
 g.setAttribute('position',new T.BufferAttribute(pp,3));g.setAttribute('random',new T.BufferAttribute(vv,3));
 const shader=new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,
  uniforms:{time0:{value:0},mode:{value:0},col:{value:new T.Color(...inkB)},height:{value:H},power0:{value:0},airGain:{value:1}},
  vertexShader:`attribute vec3 random;
   uniform float time0,mode,height;varying vec3 rnd;varying float fade;
   void main(){
    vec3 p=position;rnd=random;
    float s=time0,r=sin(s*(.4+rnd.z)+rnd.x*25.);
    p.x+=r*.43;
    if(mode==1.){p.y=mod(p.y-s*(4.5+random.z*3.),7.);p.x+=p.y*.075;}
    else if(mode==2.||mode==3.){p.y=mod(p.y-s*(.31+random.y*.65),7.);p.x+=.42*r;}
    else p.y=mod(p.y+s*(.064+random.x*.19),7.);
    vec4 v=modelViewMatrix*vec4(p,1.);
    fade=smoothstep(.66,2.3,-v.z)*(.44+.34*sin(3.*s*rnd.y+3.14*rnd.x));
    float u=min(height*.084,height*projectionMatrix[1][1]*(.032+.064*random.x)/max(.14,-v.z));
    gl_PointSize=max(1.,u*(mode==1.?2.4:mode==2.?.55:1.));gl_Position=projectionMatrix*v;
   }`,
  fragmentShader:`uniform float time0,mode,power0,airGain;uniform vec3 col;varying vec3 rnd;varying float fade;
   void main(){
    vec2 p=gl_PointCoord-.5;
    float k=exp(-dot(p,p)*19.)*.27+exp(-dot(p,p)*98.);
    vec3 tint=mix(col,vec3(1.,.96,.8),rnd.x);
    if(mode==1.){k=exp(-abs(p.x-.073*p.y)*130.)*max(0.,.39-1.5*p.y*p.y);tint=vec3(.46,.79,1.);}
    if(mode==2.){float a=time0*(.61+rnd.z)+rnd.x*11.;p=mat2(cos(a),sin(a),-sin(a),cos(a))*p;p.y*=1.8+.55*sin(a*.8);k=smoothstep(.0,.12,.16-dot(p,p)-abs(p.x)*.12);tint=vec3(1.,.57,.66);}
    gl_FragColor=vec4(tint,k*fade*(.73+power0*.35)*airGain);
   }`});
 const cloud=new T.Points(g,shader);cloud.frustumCulled=false;cloud.renderOrder=6;scenery.add(cloud);airFX=shader.uniforms;
 // Typography carried by curved strips in the same 3D space.
 const rowCanvas=paper(2048,192),map=texture(rowCanvas.canvas);reusable.push(map);
 const band=(radius,angle,sz,op)=>{
   const geo=new T.PlaneGeometry(1,sz,96,1),v=geo.attributes.position;
   for(let i=0;i<v.count;i++){
      let th=v.getX(i)*angle;
      v.setXYZ(i,radius*sin(th),v.getY(i),radius*cos(th));
   }
   geo.computeBoundingSphere();
   let obj=new T.Mesh(geo,new T.MeshBasicMaterial({color:0xffe7b2,map,transparent:true,side:T.FrontSide,opacity:op,depthWrite:false,alphaTest:.025}));
   obj.renderOrder=11;obj.material.forceSinglePass=true;scenery.add(obj);return obj
 };
 const round=band(1.89,5.97,.47,.89),tail=band(6.82,-2.72,.81,.235);
 lettering={round,tail,rowCanvas,map,prev:'',cloud};
 const wordCanvas=paper(2048,512),type=texture(wordCanvas.canvas);reusable.push(type);
 const mark=new T.Group();scenery.add(mark);
 const geo=new T.PlaneGeometry(1,1);
 for(let k=0;k<4;k++){
   const obj=new T.Mesh(geo,new T.MeshBasicMaterial({map:type,color:k===0?0xfff0bc:0x603b29,transparent:true,side:T.DoubleSide,depthWrite:false,opacity:k===0?.51:.67}));
   obj.position.set(k*.007,-k*.009,-k*.025);obj.renderOrder=5-k;obj.material.forceSinglePass=true;mark.add(obj)
 }
 headline={wordCanvas,type,mark,last:''}
}
function perform(a,t){
 const w=world,{mark,type,wordCanvas:c}=headline;
 airFX.time0.value=t;airFX.power0.value=a.fire;
 airFX.mode.value=w.weather==='rain'?1:w.weather==='petal'?2:w.weather==='snow'?3:0;
 const {round,tail,rowCanvas:row,map}=lettering;
 if(track.musicOnly||window.StageHost?.lyricsHidden){round.visible=tail.visible=mark.visible=false;return}
 const p=track.phrases[Math.max(0,track.phrases.findLastIndex(l=>l.start<=t+.12))];
 if(p.text!==lettering.prev){
    row.clearRect(0,0,2048,192);row.font='600 100px "Noto Serif CJK TC",serif';row.textAlign='center';row.textBaseline='middle';row.fillStyle='#fff8e4';
    const str=p.text+'　✦　';
    row.fillText(str.repeat(Math.max(1,Math.floor(19/str.length))),1024,96,2006);
    lettering.prev=p.text;map.needsUpdate=true
 }
 const ringShot=a.name==='ring';
 round.visible=ringShot&&a.h>2.84;
 const fade=smooth(0,.22,a.f)*smooth(1,.82,a.f);
 round.position.y=.71+.27*sin(a.f*PI);
 round.rotation.set(.073,a.yaw+.81-1.88*a.f,.09*sin(t*.8),'YXZ');
 round.material.opacity=.87*fade;
 tail.visible=!ringShot&&a.h>3.9&&a.m.reveal>.89&&a.label==='interlude';
 tail.position.y=2.39+.81*cos(t*.29);
 tail.rotation.set(.22+world.slant*.15,PI+.28*sin(t*.32),world.tilt*.51,'YXZ');
 if(a.word!==headline.last){
   c.clearRect(0,0,2048,512);c.fillStyle='#fff';c.textAlign='center';c.textBaseline='middle';
   c.font='700 442px "Noto Serif CJK TC",serif';c.letterSpacing='29px';c.fillText(a.word,1024,270,2000);
   type.needsUpdate=true;headline.last=a.word
 }
 mark.visible=!ringShot&&!tail.visible&&!!a.word&&a.h>2.65&&a.m.reveal>.56&&['arena','metro','velvet','winter','sail'].includes(w.scene);
 mark.position.set((a.side||1)*-1.15,2.09+.23*sin(t*.68),-3.61-.53*w.scale);
 mark.rotation.set(.02,.17*w.slant,.018*sin(.42*t));
 mark.scale.set(8.32,2.08,1);
 mark.children.forEach((m,i)=>m.material.opacity=(i===0?.205:.038)*(a.h<2?.46:1)*smooth(0,.13,a.f)*smooth(1,.85,a.f))
}
