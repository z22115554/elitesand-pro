'use strict';
// A rotating ring can paint the same letter hundreds of times at different
// angles. Reuse only these small decorations and the copies behind a depth
// stack. The lead text, its outline, gradients and all moving masks stay live.
function prepareLyricCopies(canvas){
 const cache=new Map();
 let current,revision,area=0;
 function clear(){cache.clear();area=0}
 document.fonts?.addEventListener?.('loadingdone',clear);
 window.addEventListener('pagehide',clear,{once:true});
 J.glyphs.repeated=(env,item,px)=>{
   if(env.ctx.canvas!==canvas||!env.cut)return;
   if(current!==env.cut||revision!==LiveLyrics.revision){
     clear();current=env.cut;revision=LiveLyrics.revision
   }
   const ring=current.layout==='circleWords'&&item.ghost===false&&item.size<=52;
   const depth=current.layout==='depthStack';
   if((!ring&&!depth)||item.shadow||item.strokeDash||item.dash!=null||item.pieceFn)return;
   const ctx=env.ctx;
   const scale=item.size*env.scale;
   // Pick the raster from the layout, independent of the camera's zoom.
   // A slow pan must not flip between slightly different hinted glyphs.
   const size=ring?Math.max(32,Math.round(scale*1.7)):scale<=84?112:scale<=152?192:280;
   const z=size/px;
   const font=J.fontCSS(item.font,size);
   return (ch,layer)=>{
     const stroke=layer==='stroke';
     if(ring){
       if(layer!=='fill'||ch==='✦')return
     }else if(layer!=='wall'&&!(stroke&&item.fill===false))return;
     if(ch.length!==1||!ctx.imageSmoothingEnabled||ctx.filter!=='none'||ctx.globalCompositeOperation!=='source-over')return;
     const colour=stroke?ctx.strokeStyle:ctx.fillStyle;
     if(typeof colour!=='string'||ctx.shadowBlur||ctx.shadowOffsetX||ctx.shadowOffsetY)return;
     try{
       const m=ctx.getTransform(),target=px*Math.max(Math.hypot(m.a,m.b),Math.hypot(m.c,m.d));
       if(!(target>=8&&target<size))return;
       const width=stroke?Math.round(ctx.lineWidth*z*1000)/1000:0;
       if(stroke&&(!width||ctx.getLineDash().length))return;
       const key=[font,ch,colour,width].join('|');
       let copy=cache.get(key);
       if(!copy){
         if(cache.size>=128)return;
         const image=document.createElement('canvas');
         const g=image.getContext('2d',{willReadFrequently:true});
         g.font=font;g.textAlign='center';g.textBaseline='middle';
         const d=g.measureText(ch),pad=width+5;
         const left=Math.floor(-d.actualBoundingBoxLeft-pad),top=Math.floor(-d.actualBoundingBoxAscent-pad);
         const w=Math.ceil(d.actualBoundingBoxRight+pad)-left,h=Math.ceil(d.actualBoundingBoxDescent+pad)-top;
         // Stop admitting new images at 12 MiB even for a custom typeface.
         if(!(w>0&&h>0&&w<=640&&h<=640&&area+w*h<=3*1024*1024))return;
         image.width=w;image.height=h;
         g.font=font;g.textAlign='center';g.textBaseline='middle';
         if(stroke){
           g.strokeStyle=colour;g.lineJoin='round';g.lineWidth=width;g.strokeText(ch,-left,-top)
         }else{
           g.fillStyle=colour;g.fillText(ch,-left,-top)
         }
         area+=w*h;
         copy={image,left,top,w,h};cache.set(key,copy)
       }
       const {image,left,top,w,h}=copy;
       return (x,y)=>{
         try{ctx.drawImage(image,x+left/z,y+top/z,w/z,h/z)}
         catch{
           clear();J.glyphs.repeated=null;
           if(stroke)ctx.strokeText(ch,x,y);else ctx.fillText(ch,x,y)
         }
       }
     }catch{
       clear();J.glyphs.repeated=null
     }
   }
 }
}
