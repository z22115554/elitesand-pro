/* Numeric bindings are data, not expressions. Sound envelopes are sampled
 * once during authoring so muted previews, exports and seeks agree. */
(function(factory){
  if(typeof module!=='undefined'&&module.exports)module.exports=factory(require('./alert-motion'),require('./alert-events'));
  else window.AlertSignals=factory(window.AlertMotion,window.AlertEvents);
})(function(M,Events){
  'use strict';
  const fps=30;
  const limit=(x,lo,hi,fallback=lo)=>Number.isFinite(x)?Math.max(lo,Math.min(hi,x)):fallback;
  function check(v){if(!v)throw new TypeError('INVALID_DESIGN');}
  function inputId(design,s){return s.asset||s.source||design.tier+':'+design.variant;}
  const sources=['dial','audio','amount',...Events.numeric];
  function fields(l){
    return [...M.fields.keys()].filter(k=>Array.isArray(M.fields.get(k))&&(k==='groupScale'||k==='distance'||typeof M.get(l,k)==='number'));
  }
  function normalizeLayer(out,raw){
    if(raw.distance!=null||raw.tracks?.distance)out.distance=limit(raw.distance,-100,100,0);
    if(!raw.drivers)return;
    check(Array.isArray(raw.drivers)&&raw.drivers.length<=16);
    const seen=new Set();
    const list=[];
    for(const d of raw.drivers){
      check(d&&sources.includes(d.source)&&Array.isArray(M.fields.get(d.target))&&!seen.has(d.target));
      const range=M.fields.get(d.target);
      if(d.target==='groupScale')out.groupScale=limit(out.groupScale,...range,100);
      if(d.target==='distance')out.distance??=0;
      if(typeof M.get(out,d.target)!=='number')continue;
      seen.add(d.target);
      list.push({target:d.target,source:d.source,index:Math.floor(limit(d.index,0,d.source==='audio'?M.limits.audio-1:7,0)),
        min:limit(d.min,...range,0),max:limit(d.max,...range,100),full:limit(d.full,.01,1e9,100)});
    }
    if(list.length)out.drivers=list;
  }
  function normalize(out,raw){
    if(raw.dials!=null){
      check(Array.isArray(raw.dials)&&raw.dials.length<=8);
      out.dials=raw.dials.map(d=>({name:typeof d?.name==='string'?d.name.slice(0,36):'',value:limit(d?.value,0,100,50)}));
    }
    if(raw.lens)out.lens={focus:limit(raw.lens.focus,-100,100,0),blur:limit(raw.lens.blur,0,30,0)};
    const clips=[out.sound,...(out.audio||[])],original=[raw.sound,...(raw.audio||[])];
    clips.forEach((clip,i)=>{
      const wave=original[i]?.wave;
      if(!wave||wave.id!==inputId(out,clip))return;
      check(Array.isArray(wave.data)&&wave.data.length<=fps*M.limits.duration&&wave.data.length>0);
      check(Number.isFinite(wave.seconds)&&wave.seconds>0&&wave.seconds<=M.limits.duration);
      check(wave.data.length===Math.ceil(fps*wave.seconds));
      clip.wave={id:wave.id,seconds:wave.seconds,data:wave.data.map(v=>Math.round(limit(v,0,255)))};
    });
  }
  // Measure RMS over each 1/30 second interval with a short release.
  // Keep channels separate so a stereo clip cannot cancel itself out.
  function envelope(buffer){
    const seconds=Math.min(M.limits.duration,buffer.duration);
    const data=new Array(Math.ceil(seconds*fps)).fill(0);
    let peak=.00001;
    for(let j=0;j<buffer.numberOfChannels;j++){
      const samples=buffer.getChannelData(j),stride=buffer.sampleRate/fps;
      for(let i=0;i<data.length;i++){
        let mean=0;
        const end=Math.min(samples.length,Math.ceil((i+1)*stride));
        for(let n=Math.ceil(i*stride);n<end;n++)mean+=samples[n]*samples[n];
        data[i]=Math.max(data[i],Math.sqrt(mean/stride));peak=Math.max(peak,data[i]);
      }
    }
    let previous=0;
    for(let i=0;i<data.length;i++){
      previous=Math.max(previous*.68,data[i]/peak);
      data[i]=Math.round(255*previous);
    }
    return {seconds,data};
  }
  function signal(d,ctx,t,ease){
    const {design,values}=ctx;
    if(d.source==='dial')return (design.dials?.[d.index]?.value??50)/100;
    if(d.source!=='audio'){
      const value=d.source==='amount'?parseFloat(String(values.amount).replace(/,/g,'').replace(/^[^0-9.]*/,'')):values[d.source];
      return limit(+value/d.full,0,1);
    }
    const s=d.index?design.audio?.[d.index-1]:design.sound;
    if(!s?.wave||s.wave.id!==inputId(design,s))return null;
    const {seconds,data}=s.wave;
    const rate=!s.asset&&!s.source?limit((ctx.original||design.duration)/design.duration,.25,4):1;
    const local=(t-s.delay)*rate+(s.offset||0);
    if(local<0||(!s.loop&&local>=seconds))return 0;
    const position=(local%seconds)*fps,i=Math.floor(position);
    const a=data[i]||0,b=data[i+1]??a;
    const remain=s.loop?design.duration-t:Math.min(design.duration-t,(seconds-local)/rate);
    return (a+(b-a)*(position-i))/255*M.gainAt(s,t,remain,ease);
  }
  function driven(l,t,ctx,ease){
    let out=l;
    for(const d of l.drivers){
      const input=signal(d,ctx,t,ease);
      if(input==null||!Array.isArray(M.fields.get(d.target)))continue;
      if(out===l)out={...l};
      const parts=d.target.split('.'),key=parts.pop();
      let dest=out,source=l;
      for(const k of parts){
        if(!source?.[k]){dest=null;break;}
        if(dest[k]===source[k])dest[k]=Array.isArray(source[k])?source[k].slice():{...source[k]};
        source=source[k];dest=dest[k];
      }
      if(!dest)continue;
      const value=d.min+(d.max-d.min)*input;
      dest[key]=key==='count'?Math.round(value):value;
    }
    return out;
  }
  function depth(p,l,t,ctx,frameAt){
    const z=l.distance||0,lens=ctx.design.lens;
    if(lens?.blur)p.defocus=Math.min(36,Math.abs(z-lens.focus)*lens.blur/100);
    if(!z)return p;
    if(ctx.at!==t){
      ctx.at=t;
      ctx.frame=frameAt(ctx.design.camera||{},t);
    }
    const f=ctx.frame;
    if(!f)return p;
    const zoom=f.zoom/100, parallax=Math.pow(2,z/100)-1;
    const relative=limit(1+parallax*(1-1/zoom),.05,8,1);
    const x=parallax*f.dx/zoom,y=parallax*f.dy/zoom,a=-f.turn*Math.PI/180;
    const cx=l.inside&&!l.brush?l.w/2:960,cy=l.inside&&!l.brush?l.h/2:540;
    p.x=cx+(p.x-cx)*relative+x*Math.cos(a)-y*Math.sin(a);
    p.y=cy+(p.y-cy)*relative+x*Math.sin(a)+y*Math.cos(a);
    p.scale*=relative;
    return p;
  }
  return {sources,fields,normalizeLayer,normalize,driven,depth,inputId,envelope,signal,fps};
});
