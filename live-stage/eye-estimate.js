'use strict';
// Locate a pair once on a frozen Spout frame. All measurements are relative
// to the subject, never to the display resolution or to a particular model.
(()=>{
 const clip=(v,a,b)=>Math.max(a,Math.min(b,v));
 function estimateStageEyes(canvas,space){
   if(!canvas?.width||!canvas.height||!space)return null;
   const {topV,footV,faceU}=space,H=(footV-topV)*canvas.height;
   if(!Number.isFinite(H+faceU)||H<80)return null;
   // Only sample the head and shoulder area. Both axes use the same scale.
   const unit=Math.min(640,H),scale=unit/H;
   const w=Math.ceil(.52*unit),h=Math.ceil(.47*unit);
   const x0=faceU*canvas.width-w*.5/scale,y0=topV*canvas.height;
   const tmp=document.createElement('canvas');tmp.width=w;tmp.height=h;
   const ctx=tmp.getContext('2d',{willReadFrequently:true});
   ctx.drawImage(canvas,x0,y0,w/scale,h/scale,0,0,w,h);
   const rgba=ctx.getImageData(0,0,w,h).data;
   // Integral images keep the cost of comparing small and large faces alike.
   const stride=w+1,len=stride*(h+1);
   const gray=new Float32Array(len),mask=new Uint32Array(len),warm=new Float32Array(len);
   for(let y=0,i=0;y<h;y++){
     let g=0,a=0,t=0;
     for(let x=0;x<w;x++,i+=4){
       const p=(y+1)*stride+x+1;
       if(rgba[i+3]>95){
         const r=rgba[i],b=rgba[i+2];
         g+=(r+2*rgba[i+1]+b)/4;
         t+=clip((r-b+12)/34,0,1);
         a++
       }
       gray[p]=gray[p-stride]+g;mask[p]=mask[p-stride]+a;warm[p]=warm[p-stride]+t
     }
   }
   if(mask[len-1]<.008*unit*unit)return null;
   function avg(data,x,y,rx,ry){
     const l=clip(Math.round(x-rx),0,w),r=clip(Math.round(x+rx),0,w);
     const u=clip(Math.round(y-ry),0,h),v=clip(Math.round(y+ry),0,h);
     if(l===r||u===v)return 0;
     return (data[v*stride+r]-data[u*stride+r]-data[v*stride+l]+data[u*stride+l])/((r-l)*(v-u))
   }
   // d is the proposed eye spacing. Compare the lid and iris with the
   // cheek, brow and inner corners. A solid fringe edge has no upper return.
   function eye(x,y,d){
     const cheek=avg(gray,x,y+.28*d,.18*d,.095*d);
     const lid=avg(gray,x,y-.075*d,.17*d,.064*d);
     if(cheek-lid<16)return 0;
     const iris=avg(gray,x,y+.034*d,.087*d,.078*d);
     if(cheek-iris<7||avg(mask,x,y,.21*d,.26*d)<.94)return 0;
     const brow=avg(gray,x,y-.235*d,.14*d,.067*d);
     const left=avg(gray,x-.19*d,y+.05*d,.055*d,.067*d),right=avg(gray,x+.19*d,y+.05*d,.055*d,.067*d);
     const sides=(left+right)/2;
     const contrast=.32*(cheek-lid)+.24*(cheek-iris)+.20*(brow-lid)+.24*(sides-iris);
     // Across a fringe or scarf, contrast usually has only one sign. An
     // iris also has a return to lighter pixels above or on either side.
     return contrast*clip(.52+Math.max(brow-lid,Math.min(left,right)-iris)/78,.30,1)
   }
   let best=null;
   for(let d=Math.max(10,unit*.024);d<=.185*unit;d*=1.20){
     const dx=Math.max(1,Math.round(.075*d)),rank=[];
     const top=Math.max(unit*.034,d*.5),bottom=Math.min(.345*unit,5.6*d);
     for(let y=Math.round(top);y<bottom;y+=dx){
       for(let x=Math.round(d*.3);x<w-d*.3;x+=dx){
         const strength=eye(x,y,d);
         if(strength>17)rank.push({x,y,strength})
       }
     }
     // Thin nearby samples before pairing. This bounds work even with a
     // densely patterned costume, without assuming the head is level.
     rank.sort((a,b)=>b.strength-a.strength);
     const peaks=[];
     for(const p of rank){
       if(peaks.some(q=>Math.abs(q.x-p.x)<d*.25&&Math.abs(q.y-p.y)<d*.19))continue;
       peaks.push(p);if(peaks.length===48)break
     }
     for(const a of peaks)for(const b of peaks){
       const span=b.x-a.x,tilt=(b.y-a.y)/d;
       if(span<.81*d||span>1.2*d||Math.abs(tilt)>.58)continue;
       const x=(a.x+b.x)*.5,y=(a.y+b.y)*.5;
       if(Math.abs(x-w*.5)>.16*unit||avg(mask,x,y,.67*d,.42*d)<.87)continue;
       // Each eye needs a continuous area of head above it. Check both
       // sides independently so a raised hand cannot complete a false pair.
       if(avg(mask,a.x,a.y-d*.98,d*.38,d*.45)<.84||
          avg(mask,b.x,b.y-d*.98,d*.38,d*.45)<.84)continue;
       const nose=avg(gray,x,y+.28*d,.19*d,.18*d);
       const below=avg(gray,x,y+.53*d,.31*d,.10*d);
       const cheek=avg(gray,x,y+.31*d,.50*d,.11*d);
       if(nose<40||below<28||cheek<40)continue;
       const tone=avg(warm,x,y+.32*d,.56*d,.18*d);
       const center=1-Math.min(1,Math.abs(x-w*.5)/(.14*unit));
       const height=y/span;
       const shape=clip(1-Math.max(height-3.45,1.4-height,0)*.56,.35,1);
       const closeness=1-Math.abs(1-span/d);
       const weak=Math.min(a.strength,b.strength);
       // Skin under the two lids and the bridge usually forms a continuous
       // patch. A hand next to a white collar can otherwise outscore the face.
       const left=avg(gray,a.x,a.y+.32*d,.22*d,.13*d);
       const right=avg(gray,b.x,b.y+.32*d,.22*d,.13*d);
       const similar=clip(1-(Math.abs(left-right)+Math.abs(nose-cheek))*.004,.5,1);
       const score=(.6*weak+.2*(a.strength+b.strength))*(.48+.14*center+.14*closeness+.24*tone)*shape*similar*
         (.65+.35*Math.min(1,Math.min(nose,below)/cheek));
       if(!best||score>best.score)best={a,b,d,score,weak,tone}
     }
   }
   if(!best)return null;
   const {a,b,score,weak,tone}=best;
   const uv=p=>({u:(x0+p.x/scale)/canvas.width,v:(y0+p.y/scale)/canvas.height});
   const high=score>=48&&weak>=37&&tone>.30;
   return {leftEye:uv(a),rightEye:uv(b),confidence:high?'high':'low'}
 }
 window.estimateStageEyes=estimateStageEyes
})();
