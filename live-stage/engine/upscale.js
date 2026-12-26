'use strict';
// Performance mode draws a smaller picture and enlarges it here, before the captions.
// GLSL ES port of AMD FidelityFX Super Resolution 1.0 (EASU and RCAS).
// Copyright (c) 2021 Advanced Micro Devices, Inc. MIT License, see LICENSES.txt.
const brightGLSL=`float bright(vec3 c){return c.g+.5*(c.r+c.b);}`;
const enlargeF=`in vec2 uv;out vec4 frag;
${brightGLSL}
void edge(inout vec2 dir,inout float len,float w,float a,float b,float c,float d,float e){
 float x=d-b,y=e-a;
 dir+=vec2(x,y)*w;
 float lx=sat(abs(x)/max(max(abs(d-c),abs(c-b)),1e-5)),ly=sat(abs(y)/max(max(abs(e-c),abs(c-a)),1e-5));
 len+=(lx*lx+ly*ly)*w;
}
void tap(inout vec3 sum,inout float weight,vec2 off,vec2 dir,vec2 len,float lobe,float clip,vec3 c){
 vec2 v=vec2(dot(off,dir),dot(off,vec2(-dir.y,dir.x)))*len;
 float d=min(dot(v,v),clip),b=.4*d-1.,a=lobe*d-1.;
 float w=(1.5625*b*b-.5625)*a*a;
 sum+=c*w;weight+=w;
}
void main(){
 ivec2 last=textureSize(screenTex,0)-1;
 vec2 at=uv*vec2(last+1)-.5,cell=floor(at),pp=at-cell;ivec2 o=ivec2(cell);
 #define P(x,y) texelFetch(screenTex,clamp(o+ivec2(x,y),ivec2(0),last),0).rgb
 vec3 b=P(0,-1),c=P(1,-1),e=P(-1,0),f=P(0,0),g=P(1,0),h=P(2,0),i=P(-1,1),j=P(0,1),k=P(1,1),l=P(2,1),n=P(0,2),q=P(1,2);
 float B=bright(b),C=bright(c),E=bright(e),F=bright(f),G=bright(g),H=bright(h),I=bright(i),J=bright(j),K=bright(k),L=bright(l),M=bright(n),O=bright(q);
 vec2 dir=vec2(0.);float len=0.;
 edge(dir,len,(1.-pp.x)*(1.-pp.y),B,E,F,G,J);
 edge(dir,len,pp.x*(1.-pp.y),C,F,G,H,K);
 edge(dir,len,(1.-pp.x)*pp.y,F,I,J,K,M);
 edge(dir,len,pp.x*pp.y,G,J,K,L,O);
 float power=dot(dir,dir);
 dir=power<1./32768.?vec2(1.,0.):dir*inversesqrt(power);
 len*=.5;len*=len;
 float stretch=1./max(abs(dir.x),abs(dir.y));
 vec2 size=vec2(1.+(stretch-1.)*len,1.-.5*len);
 float lobe=.5-.29*len,clip=1./lobe;
 vec3 low=min(min(f,g),min(j,k)),high=max(max(f,g),max(j,k)),sum=vec3(0.);float weight=0.;
 #define TAP(x,y,s) tap(sum,weight,vec2(x,y)-pp,dir,size,lobe,clip,s);
 TAP(0,-1,b)TAP(1,-1,c)TAP(-1,0,e)TAP(0,0,f)TAP(1,0,g)TAP(2,0,h)
 TAP(-1,1,i)TAP(0,1,j)TAP(1,1,k)TAP(2,1,l)TAP(0,2,n)TAP(1,2,q)
 frag=vec4(clamp(sum/weight,low,high),1.);
}`;
const sharpenF=`in vec2 uv;out vec4 frag;uniform float sharpness,grain;
${brightGLSL}
void main(){
 ivec2 p=ivec2(gl_FragCoord.xy),last=textureSize(screenTex,0)-1;
 #define P(x,y) texelFetch(screenTex,clamp(p+ivec2(x,y),ivec2(0),last),0).rgb
 vec3 b=P(0,-1),d=P(-1,0),e=P(0,0),f=P(1,0),h=P(0,1);
 vec3 low=min(min(b,d),min(f,h)),high=max(max(b,d),max(f,h));
 vec3 room=max(-min(low,e)/max(4.*high,1e-4),(1.-max(high,e))/min(4.*low-4.,-1e-4));
 // Sharpen lone specks less than edges, so they do not sparkle as the camera moves.
 float B=bright(b),D=bright(d),E=bright(e),F=bright(f),H=bright(h);
 float span=max(max(max(B,D),max(F,H)),E)-min(min(min(B,D),min(F,H)),E);
 float speck=sat(abs(.25*(B+D+F+H)-E)/max(span,1e-4));
 float lobe=max(-.1875,min(max(room.r,max(room.g,room.b)),0.))*sharpness*(1.-.5*speck);
 vec3 col=(lobe*(b+d+f+h)+e)/(4.*lobe+1.);
 // Film grain belongs after sharpening.
 frag=vec4(col+(hash(uv/pixel+float(int(t*12.)))-.5)*grain,1.);
}`;
