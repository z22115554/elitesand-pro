const motionNames={thread:'穿廊推進',lift:'升空展景',dive:'俯衝拉平',orbit:'大幅環繞',skim:'貼地仰拍',portrait:'側移特寫',spiral:'螺旋下降',dolly:'滑動變焦',reveal:'退鏡揭景',sweep:'低位橫搖',rise:'仰升轉側',stage:'橫越舞台',boom:'高空掠過',float:'弧形近景',snap:'鼓點突進',side:'斜向追移',glide:'高低滑行',swing:'反向搖臂',ring:'環字繞拍',cross:'側向穿行',away:'遠景收束',look:'回身跟拍',rail:'軌道疾行',pendulum:'擺盪推近'};
// azimuth, elevation, framed height, radius, roll. Interior knots carry velocity.
const tracks={
 thread:[[-6,4,7.3,17,-3],[4,2,4,9,1],[16,7,1.74,3.35,4]],
 rail:[[0,1,5.7,18,1],[-7,7,3.3,8.2,-4],[5,-6,2.05,4,2]],
 dive:[[-32,49,6.5,10,-5],[-12,26,4,6,-2],[12,4,1.53,3.43,3],[29,-9,1.22,2.56,5]],
 orbit:[[-56,14,3.38,6.16,-6],[-13,-6,2.83,4.45,1],[51,8,3.92,7.9,5]],
 skim:[[-32,-7,3.66,6.94,-3],[-6,-14,2.05,3.33,5],[32,-7,1.6,3.72,3]],
 lift:[[22,-7,1.45,3.36,-4],[13,3,2.92,5.21,0],[-16,29,4.3,7.74,3],[-44,45,6.74,11.7,6]],
 portrait:[[33,9,1.75,4.25,3],[5,-4,1.09,2.9,1],[-21,3,.84,1.93,-4]],
 spiral:[[-58,39,5.74,9.66,-7],[-22,33,4.6,7.05,-2],[19,19,3.05,5.96,4],[56,-3,2.14,4.44,6]],
 dolly:[[12,6,3.98,16,1],[3,2,3.87,6.7,-2],[-16,6,3.74,2.95,4]],
 reveal:[[-20,5,1.13,2.37,-2],[2,8,2.29,5,1],[10,12,5.93,13.95,4]],
 sweep:[[-49,-5,2.99,6.34,5],[2,-8,2.16,4.74,-3],[40,5,2.75,6.3,-5]],
 rise:[[28,-12,2.35,4.24,5],[18,3,1.56,3.56,-2],[-14,21,1.24,3.23,-5]],
 stage:[[-45,7,2.99,6.29,1],[1,11,2.48,4.24,-3],[49,1,3.21,6.35,2]],
 boom:[[46,24,3.5,7.39,5],[9,49,5.91,8.85,1],[-35,28,3.28,6.01,-5]],
 float:[[-24,12,.97,2.6,-3],[5,4,1.23,3.26,0],[31,-6,1.87,4.32,3]],
 snap:[[-19,19,4.85,9.7,-7],[2,6,1.69,3.65,0],[17,-7,1.04,2.33,4]],
 side:[[42,10,3.45,8.39,5],[21,1,1.89,4.03,2],[-14,5,1.07,2.27,-4]],
 glide:[[-31,28,4.13,7.9,3],[2,9,2.36,4,0],[29,-8,2.72,5.55,-3]],
 swing:[[-45,13,3.09,6.3,-2],[1,2,1.58,3.16,5],[-22,18,2.1,4.08,-4]],
 ring:[[-49,8,4.82,7.71,-4],[0,2,3.98,5.49,0],[48,21,4.37,6.49,4]],
 cross:[[36,2,3.56,8.76,-3],[12,6,2.48,4.6,1],[-42,16,2.97,6.41,4]],
 away:[[-11,0,1.78,3.44,-1],[-3,9,3.62,6.82,3],[15,18,7.21,14.81,0]],
 look:[[20,5,1.11,2.45,-4],[-14,12,1.54,3.24,4],[-46,1,2.67,5.94,1]],
 pendulum:[[-36,19,3.13,6.63,-4],[8,-5,2.14,4.54,4],[24,8,1.36,3.21,-1],[0,11,.99,2.34,-4]]
};
const middle=new Set(['ring','dolly','boom','away']);
function direct(raw){
 const options=raw.options;
 const input=clean(raw),song=timing(input),w=interpret(design({...input,audio:raw.original},bounded((raw.original.bpm-72)/92)*.55+.25),input,options.place);
 const r=dice(w.seed^84377),stats={},cues=[],moves=[];
 const feel=Object.fromEntries(keys.map(k=>[k,w.features[k]]));
 let side=r()>.5?1:-1;
 song.anchors.forEach(({t,j,label,pow,seq},i)=>{
   const duration=(song.anchors[i+1]?.t??song.meta.duration)-t;
   let local=w.section[j]||{},high=label==='chorus',intro=label==='intro',rest=label==='interlude';
   let pace=bounded(.53*pow+.29*w.pulse+(high?.25:0));
   const flight=(local.wind||local.sky||local.day||local.fire),linear=w.axis&&w.axis!=='pier';
   const express=new Set( [
     ...(local.time||local.dream?['spiral','orbit','ring','dolly']:[]),
     ...(flight?['lift','boom','rise','reveal']:[]),
     ...(local.lost||local.wet?['look','float','away','portrait']:[]),
     ...(local.love?['side','portrait','pendulum']:[]),
     ...(local.road||local.train?['rail','thread','skim']:[]),
     ...(local.pulse||local.fire?['snap','dive','swing']:[])
   ]);
   const grade=[];const preference=options.frame;
   for(const name in tracks){
    if(name==='away'&&label!=='outro'||name==='rail'&&!linear||name==='ring'&&!high&&pow<.68)continue;
    if(byFamily[options.family]&&!byFamily[options.family].has(name))continue;
    const open=['thread','reveal','glide','stage','dolly','lift','boom','rail','spiral'].includes(name);
    const fast=['spiral','dive','orbit','sweep','cross','snap','pendulum','ring','rail'].includes(name);
    const close=['portrait','float','rise','look','side'].includes(name);
    const prev=cues.slice(-6).findLastIndex(c=>c[1]===name);
    let value=r()*1.45-(stats[name]||0)*.25;
    if(prev>=0)value-=3.5;
    if(duration<2.8&&fast&&!['snap','sweep'].includes(name))value-=1.4;
    if(fast)value+=1.27*(pace-.42);
    if(high)value+=name==='ring'?.82:name==='snap'&&!seq?.77:0;
    if(intro||rest)value+=open?.94:-.6;
    if(close)value+=.4-pace*.56+(moves.at(-1)?.open?.59:0);
    if(express.has(name))value+=1.21;
    if(linear&&['thread','rail','cross'].includes(name))value+=.8;
    if(w.parts.includes('clock')&&['ring','pendulum','orbit'].includes(name))value+=.39;
    if(w.path==='helix'&&['spiral','dive','orbit'].includes(name))value+=.55;
    if(w.parts.includes('boughs')&&['lift','skim','glide'].includes(name))value+=.42;
    if(!i) value+=linear?(name==='rail'?10:0):(['thread','reveal','glide','spiral','dive','orbit'].includes(name)?2.3:0);
    if(i===song.anchors.length-1&&duration>=3.25)value+=name==='away'?10:0;
    if(middle.has(name)&&cues.at(-1)?.[3]===0)value-=1.5;
    if(suits(name,preference))value+=.64;
    if(options.family==='auto'&&song.audio.bpm<=98&&!high)value+=stillGroup.has(name)?.87:fast?-.61:0;
    if((stats[name]||0)===0)value+=.54;
    grade.push({name,value,open})
   }
   const {name,open}=grade.sort((a,b)=>b.value-a.value)[0];stats[name]=(stats[name]||0)+1;
   if(!i||!cues.at(-1)?.[3]||r()<.57)side*=-1;
   const lock=preference==='auto'||(i%6===4&&label!=='intro')?'auto':preference;
   const dir=(r()<.5?1:-1),seat=centered.has(name)&&!['face','bust'].includes(lock)?0:side;
   const power=bounded(.49*pow+.19*song.drive+(high?.38:0));
   cues.push([t,name,song.words[i],seat,power,dir,label]);
   moves.push({name,lock,open,local,pace,offset:r()*16-8,spin:.84+.29*r(),d:.85+.29*r(),lens:.92+.18*r(),swing:.7+r()*.85,lyric:j,
    color:bounded(.48*power+.23*w.heat+.24*(local.fire||local.love||local.day||0)-.25*(local.wet||local.frost||0)),
    reveal:r(),density:bounded(.33+.3*pow+.28*(w.contour[Math.max(0,j)]||.56)+.18*(high?1:0))})
 });
 return scheduleRigs({...song,options,world:w,cues,moves,stageName:w.label,keyWords:w.priority.flatMap(k=>w.proof[k].slice(0,2)),stats})
}
let amount=typeof params!=='undefined'&&[.54,1.28].includes(+params.get('motion'))?+params.get('motion'):1;
function motionAt(song,t,amp=song.options.amount){
 const a=cameraPose(song,t,amp);
 if(song.options.bounce)a.h*=1-.012*a.pulse*amp;
 return a
}
function cameraPose(song,t,amp){
 const {cues,moves}=song,i=Math.max(0,cues.findLastIndex(c=>c[0]<=t)),[s,name,word,side,fire,dir,label]=cues[i],m=moves[i];
 const until=cues[i+1]?.[0]??song.meta.duration,f=bounded((t-s)/(until-s));
 const beat=(t-song.zero)/song.beat,energy=(song.audio.energy[Math.floor(t*song.audio.energyRate)]||0)/255;
 const pulse=Math.exp(-5.5*(beat-Math.floor(beat)))*(.21+.79*energy);
 if(compositions[name])return composePortrait({i,f,s,until,fire,pulse,name,word,side,phase:0,energy,m,label},song,amp);
 if(routes[name])return targetMove({i,f,s,until,fire,pulse,name,word,side,phase:0,energy,m,label},song,amp);
 const spline=tracks[name],hi=spline.length-1;
 const u=hi*phaseAt(f,name,song.options.pace,until-s),j=Math.min(hi-1,Math.floor(u)),k=u-j;
 let v=spline[j].map((b,index)=>{
    const a=spline[Math.max(0,j-1)][index],c=spline[j+1][index],d=spline[Math.min(j+2,hi)][index];
    return b+.5*k*((c-a)+k*(2*a-5*b+4*c-d+k*(3*(b-c)+d-a)))
 });
 const rad=Math.PI/180,strength=amp*(.72+.28*bounded((until-s)/3.7)),swing=Math.sin(Math.PI*f);
 let [yaw,elev,h,d,roll]=v;
 yaw=dir*bounded(m.offset*(name==='rail'?.25:1)+yaw*strength*m.spin,-69,69);
 elev=bounded(elev*(.36+.64*strength),-14.5,56);
 h=bounded((h+(spline[Math.floor(hi/2)][2]-h)*Math.max(0,1-strength)*.58)*m.lens,.85,8.1);
 d=Math.max(1.98,d*m.d);roll=bounded(dir*roll*strength*m.swing,-9,9);
 [h,d,elev]=composeFrame(h,d,elev,v,m.lock);
 // Reserve breathing room around the singer, especially on general and wide shots.
 if(m.lock==='auto')h=.21+h*1.042;
 if(m.lock==='body')h+=.35;
 if(m.lock==='bust')h+=.13;
 if(m.lock==='wide')h*=1.07;
 let y=h>2.62?1.03918+Math.min(.48,(h-2.62)*.155):1.985-h*.361;
 if(!side)y+=.33;
 if(m.lock==='body')y=side?1.12:1.18;
 if(m.lock==='bust')y=1.40;
 if(m.lock==='face')y=1.67;
 // Limit vertical rise as a function of camera distance so the lens stays above ground.
 elev=Math.max(elev,Math.asin((.14-y)/d)/rad);
 const x=side*(.44+.084*Math.sin(u/hi*Math.PI*1.31-.6)*dir*strength+.036*bounded((1.86-h)/.55));
 const phase=['snap','rail','dive'].includes(name)?Math.exp(-7*(t-s)):0;
 return safeLens({yaw:yaw*rad,elev:elev*rad,h,d,y,x,roll:roll*rad,i,f,s,until,fire,pulse,name,word,side,phase,energy,m,label},song.world)
}
if(typeof module!=='undefined')module.exports={direct,motionAt,motionNames};
