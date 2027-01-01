'use strict';
// Warp the time axis, then interpolate in that time domain. Keyframes remain
// exact even for uneven recording intervals. No overshoot on a change of direction.
const cameraCurves={
 smooth:{title:'平滑曲線'},
 linear:{title:'等速'},
 ease:{title:'緩入緩出'},
 rush:{title:'快進快出',warp:u=>.28*u+.36*(1+(2*u-1)**3)},
 coast:{title:'快進慢出',warp:u=>1-(1-u)**2.6},
 gather:{title:'慢進快出',warp:u=>u**2.6},
 glide:{title:'慢進慢出',warp:u=>u**3*(10+u*(-15+6*u))},
 brake:{title:'急推緩停',warp:u=>.09*u+.91*(1-(1-u)**5)},
 reveal:{title:'延遲加速',warp:u=>.09*u+.91*u**5},
 double:{title:'兩段推進',warp:u=>u-.86*Math.sin(4*Math.PI*u)/(4*Math.PI)}
};
function retimeKeys(keys,i,k,warp,long){
 const a=keys[i],b=keys[i+1],p=keys[i-1],q=keys[i+2];
 const start=warp(a.at/1000),end=warp(b.at/1000),span=end-start;
 if(!(span>0))return (k>=b.at?b:a).v.slice();
 const before=p?start-warp(p.at/1000):span,after=q?warp(q.at/1000)-end:span;
 const t=clamp((warp(k/1000)-start)/span),s=t*t*(3-2*t);
 const slope=(x,y)=>x*y>0?2*x*y/(x+y):0;
 return a.v.map((v,j)=>{
   const w=b.v[j],rate=(w-v)/span;
   const left=p&&before>0?slope((v-p.v[j])/before,rate):rate;
   const right=q&&after>0?slope(rate,(q.v[j]-w)/after):rate;
   return limitAxis(mix(v,w,s)+span*t*(1-t)*((1-t)*left-t*right),j,long)
 })
}
function motionLabel(rig){
 if(rig.keys.length===1)return '定鏡';
 if(view==='basic'&&rig.keys.some(k=>k.handles&&!fitsBasic(k.handles)))return '自訂兩點 · 已限速';
 return rig.keys.some(k=>k.handles)?'自訂兩點':cameraCurves[rig.curve].title
}

// A pair belongs to the outgoing interval of a key. Horizontal influence is
// normalized to that interval, endpoint speeds to its mean speed.
const pathCache=new WeakMap();
const minInfluence=.001;
function validHandles(h){
 // Leave headroom for derivative and axis arithmetic on imported JSON.
 return Array.isArray(h)&&h.length===4&&h.every(v=>Number.isFinite(v)&&Number.isFinite(v*1e12))&&
   h[0]>=minInfluence&&h[0]<=1&&h[2]>=minInfluence&&h[2]<=1
}
function fitsBasic([a,v,b,w]){
 return a>=.025&&b>=.025&&a+b<=.940001&&v>=0&&w>=0&&v<=4.5&&w<=4.5&&a*v+b*w<=1.000001
}
// Playback-only projection. Never write the reduced pair to the rig or its pack.
function basicHandles(h){
 if(fitsBasic(h))return h;
 let [a,v,b,w]=h;
 a=clamp(a,.025,.915);b=clamp(b,.025,.915);
 if(a+b>.94){
    a=clamp(.94*a/(a+b),.025,.915);b=.94-a
 }
 v=clamp(v,0,4.5);w=clamp(w,0,4.5);
 const divisor=Math.max(1,a*v+b*w);
 return [a,v/divisor,b,w/divisor]
}
function cubicValue(a,b,t){
 const u=1-t;
 return t*(3*u*(u*a+t*b)+t*t)
}
function timeParameter(h,x){
 if(x<=0||x>=1)return clamp(x);
 // Both time controls stay in [0,1]. Their order may cross. At 100% on
 // both sides the derivative vanishes at the midpoint, so invert directly.
 const [a,,b]=h;
 if(a===1&&b===1)return .5+Math.cbrt((x-.5)/4);
 if(x===.5&&a===b)return .5;
 let l=0,r=1;
 for(let i=0;i<36;i++){
   const t=(l+r)*.5;
   if(cubicValue(a,1-b,t)<x)l=t;else r=t
 }
 return (l+r)*.5
}
function progressAt(h,x){
 return cubicValue(h[0]*h[1],1-h[2]*h[3],timeParameter(h,x))
}
const resolution=160;
function spanPath(rig,i){
 let paths=pathCache.get(rig);
 if(!paths)pathCache.set(rig,paths=new Map());
 if(paths.has(i))return paths.get(i);
 const a=rig.keys[i],b=rig.keys[i+1],dist=[0],ranges=rig.headline||rig.longLens?longBounds:bounds;
 let prev=a.v;
 for(let j=1;j<=resolution;j++){
   const next=baseMotion(rig,i,mix(a.at,b.at,j/resolution));
   dist.push(dist[j-1]+Math.hypot(...next.map((v,k)=>(v-prev[k])/(ranges[k][1]-ranges[k][0]))));
   prev=next
 }
 const length=dist.at(-1);
 const data={length,values:length>1e-10?dist.map(v=>v/length):dist.map(()=>0)};
 paths.set(i,data);
 return data
}
// Reparameterize the original camera trajectory by distance. Editing the timing
// retains the original camera path and both poses even on curved tracks.
function customMotion(rig,i,k){
 const a=rig.keys[i],b=rig.keys[i+1];
 if(k<=a.at)return a.v.slice();
 if(k>=b.at)return b.v.slice();
 const {length,values}=spanPath(rig,i);
 if(length<=1e-10)return a.v.slice();
 const h=view==='basic'?basicHandles(a.handles):a.handles;
 const x=progressAt(h,(k-a.at)/(b.at-a.at));
 if(x<0||x>1){
   // Follow the endpoint tangent beyond the key, rather than running the
   // preset easing backwards or feeding out-of-range time to its powers.
   const first=x<0,edge=first?a:b,j=first?1:resolution-1,offset=first?x:x-1;
   const near=baseMotion(rig,i,mix(a.at,b.at,j/resolution));
   const step=values[j]-(first?0:1);
   return edge.v.map((v,n)=>limitAxis(v+offset*(Math.abs(step)>1e-10?(near[n]-v)/step:b.v[n]-a.v[n]),n,rig.headline||rig.longLens))
 }
 let l=0,r=resolution;
 while(l+1<r){
    const m=(l+r)>>1;
    if(values[m]<x)l=m;else r=m
 }
 const t=(l+(x-values[l])/Math.max(1e-14,values[r]-values[l]))/resolution;
 return baseMotion(rig,i,mix(a.at,b.at,t))
}
let graphView='speed',curveDrag=null;
function segmentAt(rig,k){
 return clamp(rig.keys.findLastIndex(f=>f.at<=k),0,rig.keys.length-2)
}
function seedHandles(rig,i){
 const key=rig.keys[i];
 if(key.handles)return key.handles;
 const y=spanPath(rig,i).values;
 // Fit a starting pair to the current segment. A multi-peak preset remains
 // untouched until the operator actually moves a handle.
 const a=y[1]*resolution,b=(1-y.at(-2))*resolution;
 const start=a<.025?0:a,end=b<.025?0:b;
 const w=Math.min(1/3,.98/(start+end));
 return [w,start,w,end]
}
function handleColor(side){return side?'#e9b949':'#92cda4'}
const gx=t=>.091+.872*t,gy=y=>.875-.756*y;
// Polynomials for dx/ds and dy/ds with the common factor of three removed.
function slopeTerms(start,end){return [start,2*(1-2*start-end),3*(start+end)-2]}
function roots(a,b,c){
 if(!a)return b?[-c/b]:[];
 const scale=Math.max(Math.abs(a),Math.abs(b),Math.abs(c));
 a/=scale;b/=scale;c/=scale;
 const d=b*b-4*a*c;
 if(d<0)return [];
 const q=-.5*(b+(b<0?-1:1)*Math.sqrt(d));
 return q===0?[0]:[q/a,c/q]
}
function curveSeries(h,speed){
 const [a,v,b,w]=h;
 const [d,e,f]=slopeTerms(a,b),[p,q,r]=slopeTerms(a*v,b*w);
 const singular=speed&&a===1&&b===1&&(v!==1||w!==1);
 function value(s){
   if(!speed)return cubicValue(a*v,1-b*w,s);
   if(s===0)return v;
   if(s===1)return w;
   if(s===.5&&a===1&&b===1)return !singular?1:Math.sign(2-v-w||w-v)*Infinity;
   // Around a 100/100 crossing, avoid cancellation in the time derivative.
   const z=s-.5;
   const dx=Math.abs(z)<.125?(2-a-b)*.25+(b-a)*z+f*z*z:d+s*(e+s*f);
   return (p+s*(q+s*r))/dx
 }
 // Parameter-space sampling plus exact stationary points catches sub-frame
 // peaks even when they fall between two evenly spaced screen pixels.
 const critical=speed?roots(r*e-q*f,2*(r*d-p*f),q*d-p*e):roots(r,q,p);
 const grid=Array.from({length:321},(_,j)=>j/320);
 grid.push(...critical.filter(s=>s>0&&s<1));
 grid.sort((a,b)=>a-b);
 const points=grid.map(s=>[cubicValue(a,1-b,s),value(s)]);
 // The vertical tangent at 100/100 has no finite peak. Use a screen-scale
 // neighborhood to frame it and mark the singularity, never cap playback.
 const visible=singular?points.filter(([x])=>Math.abs(x-.5)>.0005):points;
 const values=visible.map(([,y])=>y);
 if(!speed)values.push(a*v,1-b*w);
 return {points,values,singular,at:x=>value(timeParameter(h,x))}
}
function presetSeries(data,speed){
 const values=speed?data.map((_,j)=>{
    const lo=Math.max(0,j-1),hi=Math.min(resolution,j+1);
    return (data[hi]-data[lo])*resolution/(hi-lo)
 }):data;
 return {points:values.map((v,i)=>[i/resolution,v]),values,at:x=>values[Math.round(x*resolution)]}
}
function graphScale(values,speed){
 const low=Math.min(0,...values),high=Math.max(speed?2:1,...values);
 const rough=(high-low)/4,unit=10**Math.floor(Math.log10(rough));
 const step=[1,2,2.5,5,10].find(n=>n*unit>=rough)*unit;
 return {low:Math.floor(low/step)*step,high:Math.ceil(high/step)*step,step}
}
function shortNumber(v){
 if(!Number.isFinite(v))return '∞';
 return Math.abs(v)>=10000?v.toExponential(1):String(+v.toFixed(2))
}
function plotMotion(rig,u){
 const i=segmentAt(rig,at),a=rig.keys[i],b=rig.keys[i+1];
 const speed=graphView==='speed',path=b&&spanPath(rig,i);
 const fixed=!b||b.at<=a.at||path.length<=1e-10;
 const h=fixed?[.33,0,.33,0]:seedHandles(rig,i);
 const series=a.handles&&!fixed?curveSeries(h,speed):presetSeries(fixed?Array(resolution+1).fill(0):path.values,speed);
 const {low,high,step}=graphScale(series.values,speed);
 const c=$('curvePlot').getContext('2d'),W=c.canvas.width,H=c.canvas.height;
 const x=t=>gx(t)*W,y=v=>gy(clamp((v-low)/(high-low)))*H;
 const t=b&&b.at>a.at?clamp((u*1000-a.at)/(b.at-a.at)):0;
 const line=(x0,y0,x1,y1,color,width=2)=>{
    c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(x0,y0);c.lineTo(x1,y1);c.stroke()
 };
 const dot=(x,y,r,color)=>{c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,tau);c.fill()};
 print('curveName',fixed?'定鏡':a.handles?'自訂兩點':cameraCurves[rig.curve].title);
 print('curveSpan',b?(a.at*rig.seconds/1000).toFixed(1)+' – '+(b.at*rig.seconds/1000).toFixed(1)+' s':'');
 $('resetSpan').disabled=!a.handles;$('peakSpan').disabled=fixed;
 $('prevSpan').disabled=!i;$('nextSpan').disabled=i>=rig.keys.length-2;
 press('graphSpeed',speed);press('graphProgress',!speed);
 const panel=$('graphArea');panel.dataset.scale=high-low;panel.dataset.fixed=String(fixed);
 c.clearRect(0,0,W,H);
 c.font='22px Mono, sans-serif';c.textAlign='right';c.textBaseline='middle';
 for(let n=0;n<=4;n++)line(x(n/4),y(low),x(n/4),y(high),'#282824');
 for(let n=0;n<=Math.round((high-low)/step);n++){
   const v=low+n*step;
   line(x(0),y(v),x(1),y(v),Math.abs(v)<step*.001?'#85795e':'#34342e');
   c.fillStyle='#aba89e';c.fillText(speed?shortNumber(v)+'×':shortNumber(v*100)+'%',x(0)-10,y(v),x(0)-16)
 }
 c.beginPath();series.points.forEach(([s,v])=>c.lineTo(x(s),y(v)));
 c.lineWidth=4;c.lineJoin='round';c.strokeStyle='#e9b949';c.stroke();
 c.lineTo(x(1),y(0));c.lineTo(x(0),y(0));c.fillStyle='#e9b94915';c.fill();
 const pos=x(t),level=y(series.at(t));
 line(pos,y(low)+6,pos,y(high)-6,'#eee8d877');
 dot(pos,level,6,'#f8f1d7');
 const peak=Math.max(...series.values.map(Math.abs));
 print('peakValue',fixed?'':speed?'峰值 '+(series.singular?'∞':shortNumber(peak)+'×'):'進度 '+shortNumber(100*series.at(t))+'%');
 const nodes=[];
 for(const side of [0,1]){
   const handle=$(side?'curveOut':'curveIn'),label=side?'終點':'起點';
   const w=h[side*2],v=h[side*2+1];
   const px=x(side?1-w:w),py=y(speed?v:side?1-w*v:w*v),anchor=y(speed?v:side);
   const color=handleColor(side);
   handle.hidden=fixed;
   const fields=side?['endWeight','endVelocity']:['startWeight','startVelocity'];
   for(const [j,id] of fields.entries()){
      const field=$(id);
      field.disabled=fixed;
      if(document.activeElement!==field)field.value=fixed?'':shortNumber(j?v:w*100)
   }
   if(fixed)continue;
   handle.title=label+' '+shortNumber(v)+'× · '+shortNumber(w*100)+'%';
   handle.setAttribute('aria-label',handle.title);
   handle.style.left=px/W*100+'%';handle.style.top=py/H*100+'%';
   nodes.push([px,py]);
   line(x(side),anchor,px,py,color,2.5);
   c.fillStyle=color;c.fillRect(x(side)-5,anchor-5,10,10)
 }
 // Keep both grab targets reachable even at exactly the same time and speed.
 const close=!fixed&&Math.abs(nodes[0][0]-nodes[1][0])<48&&Math.abs(nodes[0][1]-nodes[1][1])<38;
 panel.classList.toggle('coincident',close);
 print('edHint',fixed?'增加不同構圖的關鍵影格即可調速':speed?'上下調速度，左右調影響範圍。可輸入負值反向。':'拖動把手可超越起點或終點，點圖可定位。')
}
function changeHandle(i,side,h,w,v){
 const k=side*2,next=h.slice();
 next[k]=clamp(w,minInfluence,1);next[k+1]=v;
 if(!validHandles(next))return;
 draft.keys[i].handles=next;
 // At a fixed endpoint no easing change would be visible in the viewer.
 const a=draft.keys[i].at,b=draft.keys[i+1].at;
 if(b-a>1&&(at<=a||at>=b))setTime(mix(a,b,side?.73:.27)/1000);
 touchDraft()
}
function setupGraph(){
 const panel=$('graphArea');
 const selectSpan=step=>{
   endTest();const i=segmentAt(draft,at)+step;
   if(draft.keys[i+1])setTime(draft.keys[i].at/1000)
 };
 on('prevSpan',()=>selectSpan(-1));on('nextSpan',()=>selectSpan(1));
 on('resetSpan',()=>{endTest();delete draft.keys[segmentAt(draft,at)].handles;touchDraft()});
 on('peakSpan',()=>{
    endTest();const a=draft.keys[segmentAt(draft,at)];
    a.handles=[.96,0,.96,0];setTime(a.at/1000);touchDraft()
 });
 for(const [id,mode] of [['graphSpeed','speed'],['graphProgress','progress']])
   on(id,()=>{graphView=mode;edDirty=true});
 for(const side of [0,1]){
   const node=$(side?'curveOut':'curveIn'),k=side*2;
   const fields=side?['endWeight','endVelocity']:['startWeight','startVelocity'];
   for(const [j,id] of fields.entries()){
     const field=$(id);
     field.onfocus=()=>{endTest();field.select()};
     field.onchange=()=>{
       const i=segmentAt(draft,at),h=seedHandles(draft,i),v=field.valueAsNumber;
       if(Number.isFinite(v))changeHandle(i,side,h,j?h[k]:v/100,j?v:h[k+1]);
       edDirty=true
     };
     field.onblur=()=>{edDirty=true};
     field.onkeydown=e=>{
       if(e.key==='Enter'){e.preventDefault();field.blur()}
       if(e.key==='Escape'){
         e.preventDefault();
         const h=seedHandles(draft,segmentAt(draft,at));
         field.value=j?h[k+1]:h[k]*100;field.blur()
       }
     }
   }
   node.onpointerdown=e=>{
     if(e.button!==0||curveDrag)return;
     e.preventDefault();document.activeElement?.blur();endTest();
     const i=segmentAt(draft,at);
     curveDrag={id:e.pointerId,i,h:seedHandles(draft,i),x:e.clientX,y:e.clientY,scale:+panel.dataset.scale};
     node.setPointerCapture(e.pointerId)
   };
   node.onpointermove=e=>{
      if(e.pointerId!==curveDrag?.id)return;
      const {h,x,y,scale,i}=curveDrag;
      let dx=e.clientX-x,dy=y-e.clientY;
      if(e.shiftKey){if(Math.abs(dx)>Math.abs(dy))dy=0;else dx=0}
      const sign=side?-1:1,delta=dy/(.756*panel.clientHeight);
      const w=clamp(h[k]+sign*dx/(.872*panel.clientWidth),minInfluence,1),v=h[k+1];
      // Use the initial chart scale for the whole gesture while the visible
      // range follows the data. Longer drags accelerate outside one chart height.
      const travel=delta*(1+Math.max(0,Math.abs(delta)-1));
      let next=graphView==='speed'?v+travel*scale:(v*h[k]+sign*travel*scale)/w;
      if(dy!==0&&Math.abs(next)<Math.min(.08,scale*.02))next=0;
      changeHandle(i,side,h,w,next)
   };
   node.onlostpointercapture=()=>{curveDrag=null;edDirty=true};
   node.onkeydown=e=>{
      if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
      e.preventDefault();endTest();
      const i=segmentAt(draft,at),h=seedHandles(draft,i);
      const step=e.shiftKey?5:e.altKey?.1:1,dx=e.key==='ArrowLeft'?-1:e.key==='ArrowRight'?1:0,dy=e.key==='ArrowUp'?1:e.key==='ArrowDown'?-1:0;
      changeHandle(i,side,h,h[k]+dx*.01*step*(side?-1:1),h[k+1]+dy*.05*step)
   }
 }
 $('curvePlot').onpointerdown=e=>{
    const i=segmentAt(draft,at),a=draft.keys[i],b=draft.keys[i+1];if(!b)return;
    const box=e.target.getBoundingClientRect();endTest();
    setTime(mix(a.at,b.at,clamp(((e.clientX-box.left)/box.width-gx(0))/(gx(1)-gx(0))))/1000)
 }
}
