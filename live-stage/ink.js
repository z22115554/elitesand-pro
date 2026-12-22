'use strict';
// The source is the real transparent JIZURA fill. Keep masks isolated so
// compositing operations cannot punch holes in the on-air picture or subtitle.
const inkBuffer=paper(960,540);
function drawInk(c,look,x,y,w,compact){
 const {type,art,u,alpha,time,line}=look,h=w*9/16;
 const e=smooth(0,1,look.entry),o=smooth(0,1,look.exit);
 const beat=(time-track.zero)/track.beat;
 const pulse=Math.pow(1-(beat-Math.floor(beat)),3);
 const tint=LiveLyrics.state.accent||(look.light==='warm'?'#ffc68d':look.light==='violet'?'#ffd0f4':'#a7eaff');
 c.save();c.translate(x,y);c.shadowBlur=0;
 const base=()=>c.drawImage(art,-w/2,-h/2,w,h);
 const strip=(a,b,px,py,sw,sh)=>{
    c.drawImage(art,a*art.width,0,(b-a)*art.width,art.height,px,py,sw,sh)
 };
 if(type==='gleam'||type==='print'){
   const g=inkBuffer,b=g.canvas.width,l=g.canvas.height;
   g.save();g.clearRect(0,0,b,l);g.drawImage(art,0,0,b,l);g.globalCompositeOperation='source-in';
   if(type==='gleam'){
      base();
      const pos=b*(-.29+1.6*smooth(.06,.91,u));
      const ramp=g.createLinearGradient(pos-190,0,pos+95,0);
      ramp.addColorStop(0,'transparent');ramp.addColorStop(.53,tint);
      ramp.addColorStop(.71,'#ffffff');ramp.addColorStop(1,'transparent');
      g.fillStyle=ramp;g.fillRect(0,0,b,l);
      c.shadowBlur=16;c.shadowColor=tint;c.drawImage(g.canvas,-w/2,-h/2,w,h);
      if(pos>66&&pos<b-66){
        const tip=(pos/b-.5)*w,baseY=.34*h;
        c.save();c.globalAlpha*=alpha*.86;c.strokeStyle=tint;c.lineWidth=2;
        const trail=c.createLinearGradient(-w*.38,0,tip+.1,0);
        trail.addColorStop(0,tint+'00');trail.addColorStop(1,tint);
        c.strokeStyle=trail;c.beginPath();c.moveTo(Math.min(tip,-w*.38),baseY);c.lineTo(tip,baseY);c.stroke();
        c.translate(tip,baseY);c.rotate(Math.PI/4);c.fillStyle='white';c.fillRect(-5,-5,10,10);c.restore()
      }
   }else{
      const d=w*(.006+.022*(1-e+o)+pulse*.005);
      for(const sign of [-1,1]){
         g.fillStyle=sign<0?'#398ec8':(LiveLyrics.state.accent||'#cf6385');g.fillRect(0,0,b,l);
         c.save();c.globalAlpha*=.78;c.drawImage(g.canvas,-w/2+d*sign,-h/2+d*.48*sign,w,h);c.restore()
      }
      base()
   }
   g.restore()
 }else if(type==='peel'){
   const strength=(1-e)*.89-o*.79;
   if(Math.abs(strength)<.005)base();
   else{
      const slices=48;
      for(let i=0;i<slices;i++){
        const a=i/slices,b=(i+1)/slices;
        const project=f=>{
           const q=f*2-1,k=1/(1+strength*q*.33);
           return [(q*.5*(1-Math.abs(strength)*.58)*k-strength*.076)*w,k*h*(1-.12*Math.abs(strength))]
        };
        const [ax,ah]=project(a),[bx]=project(b);
        strip(a,b,ax,-ah/2,bx-ax+.58,ah)
      }
   }
 }else if(type==='slats'){
   const n=10;
   if(e===1&&!o)base();
   else for(let i=0;i<n;i++){
      const a=i/n,b=(i+1)/n,d=i%2===0?-1:1;
      const k=1-smooth(a*.29,.71+a*.29,look.entry)+smooth(a*.29,.71+a*.29,look.exit);
      strip(a,b,(a-.5)*w,h*(-.5+d*k*.28),w/n+.4,h)
   }
 }else if(type==='tide'){
   const n=52;
   for(let i=0;i<n;i++){
     const a=i/n,b=(i+1)/n;
     const wave=sin(a*6.8-time*2.1)*(.034+.021*pulse)*h;
     strip(a,b,(a-.5)*w,wave-h/2,w/n+.28,h)
   }
 }else if(type==='relay'){
   const next=look.nextLine,remaining=next?next.time/1000-time:Infinity;
   const cue=next&&line&&remaining<2.4&&remaining>=-.12&&next.time-line.time-line.duration<1300;
   const sweep=smooth(.45,.98,u),small=compact?.82:1;
   c.save();c.translate(0,-sweep*h*.124);c.scale(small,small);base();c.restore();
   if(cue){
      c.save();c.globalAlpha*=.68*smooth(2.4,.42,remaining)*smooth(-.14,.08,remaining);
      c.font=LiveLyrics.font(550,Math.round(w*.052));
      c.textAlign='center';c.textBaseline='middle';c.fillStyle=tint;
      c.fillText(next.text,w*.075*(1-sweep),h*(.44-.12*sweep),w*.85);
      c.restore()
   }
 }else base();
 c.restore()
}
