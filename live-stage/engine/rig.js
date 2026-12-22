'use strict';
// Resolve target heights in the performer's local coordinates (soles 0, crown 2).
// Each pose is [target Y, visible world height, camera radius, tilt, azimuth, screen shift, roll].
const routes={},families={settle:'八向移入半身',unfold:'局部拉至全身',approach:'全身推向局部',scan:'上下掃視'};
const routeGroups=Object.fromEntries(Object.keys(families).map(k=>[k,[]]));
function route(id,family,label,start,end,curve,kind){
  motionNames[id]=label;
  routeGroups[family].push(id);routes[id]={start,end,curve,family,kind};
}
// The screen shift and physical truck occur together, in opposite directions.
for(const [id,label,sx,sy] of [
 ['Up','向上',0,1],['Down','向下',0,-1],['Left','向左',-1,0],['Right','向右',1,0],
 ['UL','左上',-1,1],['UR','右上',1,1],['DL','左下',-1,-1],['DR','右下',1,-1]
]){
  const y=sy>0?.84:sy<0?1.762:1.54;
  const a=[y,sy>0?1.33:sy<0?.78:1.22,sy>0?3.2:2.67,sy>0?-4:sy<0?10:2,-sx*23,sx*.132,sx*2.7];
  const b=[1.481,1.382,4.04,sy>0?5:sy<0?1:7,sx*12,-sx*.106,0];
  route('land'+id,'settle',label+'移入半身',a,b,[.04,sy>0?.12:-.07,-.26,sy*3,sx*3,0,-sx*.82],'bust')
}
const closePoses={
 Head:['頭部',[1.717,.795,2.58,4,0,0,0],[.064,-.15,-.28,5,10,.042,1]],
 Foot:['腳邊',[.304,.94,2.49,-2,3,0,0],[-.13,.04,-.11,-4,-12,-.04,-1]],
 ShoulderL:['左肩',[1.585,1.015,2.78,8,-28,.122,2],[.15,.14,.31,6,-7,-.04,2]],
 ShoulderR:['右肩',[1.585,1.015,2.78,8,28,-.122,-2],[.15,.14,.31,6,7,.04,-2]],
 Waist:['腰際',[1.06,1.32,2.91,1,5,0,0],[.25,-.18,.23,1,14,-.052,1.2]],
 Low:['低機位',[.507,1.58,3.45,-5,-17,-.1,1],[-.21,.38,.58,-3,18,.026,2.36]],
 High:['高機位',[1.547,1.42,3.33,23,-12,0,-2],[.2,.42,1.01,12,-12,.08,-3]],
 Profile:['側面半身',[1.375,1.68,3.23,6,42,.109,3],[.13,.04,-.9,3,16,-.05,1.57]]
};
for(const [key,[label,start,curve]] of Object.entries(closePoses)){
  const wide=[1.066,key==='High'?4.21:key==='Low'?3.86:3.51,key==='Profile'?6.58:7.8,key==='High'?14:key==='Low'?1:6,-start[4]*.57,0,0];
  route('out'+key,'unfold',label+'拉至全身',start,wide,curve,'body');
  route('in'+key,'approach','全身推至'+label,wide,start,curve,key==='Head'?'face':key==='Profile'?'bust':'detail')
}
const head=closePoses.Head[1],shoe=closePoses.Foot[1],knees=[.61,1.52,3.64,3,7,0,0];
const bust=[1.481,1.382,4.11,4,-4,0,0],waist=closePoses.Waist[1];
for(const [key,label,from,to,bow] of [
  ['Fall','頭部下移至下半身',head,knees,0],
  ['Rise','下半身上移至頭部',knees,head,0],
  ['Crown','腳邊上掃至頭部',shoe,head,11],
  ['Toe','頭部下掃至腳邊',head,shoe,-11],
  ['Breath','腳邊上移至半身',shoe,bust,-18],
  ['Hem','半身下移至腳邊',bust,shoe,18],
  ['Turn','腰際繞升至頭部',waist,head,32],
  ['Bow','頭部繞降至腰際',head,waist,-32]
])route('scan'+key,'scan',label,from,to,[0,.35,.22,2,bow,bow*.002,bow*.064],to===head?'face':to===bust?'bust':'detail');

function scheduleRigs(song){
  const {options:o,moves,cues,world}=song;
  if(portraitFamilies[o.family])return arrangePortraits(song);
  const only=routeGroups[o.family];
  if(!only&&o.family!=='auto')return song;
  const rand=dice(world.seed^0x7df83a14);
  let lastIndex=-4,lastFamily='',lastPoint='',lastFoot=-12,usage={},history=[];
  for(let i=0;i<cues.length;i++){
    const c=cues[i],m=moves[i],len=(cues[i+1]?.[0]??song.meta.duration)-c[0];
    const own=m.lock,short=len<2.35;
    if(!only){
      if(own==='wide'||len<1.84||i-lastIndex<2||['away','ring','coast','rail','dolly'].includes(c[1]))continue;
      if(i-lastIndex<4&&rand()>(short?.18:.61))continue;
    }
    let pick=o.route!=='auto'&&only?.includes(o.route)?o.route:'';
    let score=-Infinity;
    if(!pick)for(const name of only||Object.keys(routes)){
      const r=routes[name],k=r.family;
      if(!only&&own!=='auto'&&own!==r.kind)continue;
      if(!only&&short&&k!=='settle')continue;
      const feet=/Foot|Toe|Crown|Breath|Hem/.test(name),motif=name.replace(/^(out|in|land|scan)/,'');
      if(!only&&feet&&(i-lastFoot<9||len<3.1))continue;
      let s=rand()*2.2-(usage[name]||0)*.78;
      if(history.slice(-6).includes(name))s-=6;
      if(lastPoint===motif)s-=2.4;
      if(!only){
        if(k===lastFamily)s-=1.9;
        if(k==='unfold')s+=c[6]==='intro'||c[6]==='chorus'||c[6]==='outro'?.83:.12;
        if(k==='settle')s+=c[6]==='verse'?.64:.21;
        if(k==='scan')s-=.47;
        if(k==='approach'&&r.kind==='detail')s-=.74;
        if(feet)s-=.11;
      }
      if(s>score){score=s;pick=name}
    }
    if(!pick)continue;
    lastFamily=routes[pick].family;lastIndex=i;lastPoint=pick.replace(/^(out|in|land|scan)/,'');
    if(/Foot|Toe|Crown|Breath|Hem/.test(pick))lastFoot=i;
    history.push(pick);usage[pick]=(usage[pick]||0)+1;
    m.name=c[1]=pick;
    // Keep a single text lane across a continuous move.
    if(!c[3])c[3]=cues[i-1]?.[3]===1?-1:1;
    if(only)m.lock='auto'
  }
  song.stats={};for(const c of cues)song.stats[c[1]]=(song.stats[c[1]]||0)+1;
  return only?song:arrangePortraits(song)
}

// Soft camera bounds follow the actual open space between rails, pillars and trees.
// Bound the physical centre of the lens, not just the orientation of its target.
function safeLens(a,w){
  const [space,ceiling]=({
    pier:[2.08,12],platform:[2.57,3.64],drive:[3.15,5.49],metro:[6.4,9],arena:[7,6.05],jazz:[4.45,4],velvet:[6.3,5.02],ruin:[6.8,9],sail:[6.5,10],
    salon:[5.8,4.65],rose:[5.25,5.7],sakura:[2.05,3.5],festival:[2.6,3.8],bamboo:[2.2,4.7]
  })[w.scene]||[Infinity,Infinity];
  const soft=(n,max)=>{
    if(max===Infinity||n<max*.58)return n;
    return max*(.58+.42*Math.tanh((n/max-.58)/.42))
  };
  const limit=(angle,range,radius)=>Math.sign(angle)*soft(Math.abs(angle),Math.asin(Math.min(1,range/radius)));
  // A straight physical rail must stay straight until it actually hits the floor.
  if((a.dolly||a.crane)&&a.elev<0){
    a.elev=Math.max(a.elev,Math.asin(clamp((.14-a.y)/a.d,-1,0)))
  }else{
    const yLimit=a.elev>0?ceiling-a.y:a.y-Math.min(.68,a.y*.71);
    if(Number.isFinite(yLimit))a.elev=limit(a.elev,yLimit,a.d)
  }
  const distance=a.d*Math.cos(a.elev);
  if(Number.isFinite(space))a.yaw=limit(a.yaw,space,distance);
  return a
}

function targetMove(base,song,amp){
  const {m,side,f,name,s,until}=base,r=routes[name];
  const factor=song.options.pace,delta=until-s;
  // A move has a single destination. Land early enough for the viewer to read it.
  const end=bounded(.84/Math.pow(factor,.48)+(delta<2.4?.058:0),.55,.985);
  const a=bounded(f/end);
  const z=Math.pow(a,Math.pow(1/factor,.34));
  const u=z*z*(3-2*z);
  const bend=Math.sin(u*Math.PI)*amp;
  const turn=name.startsWith('land')||/Shoulder/.test(name)?1:song.cues[base.i][5];
  const [y,h,d,elev,yaw,offset,roll]=r.start.map((v,i)=>v+(r.end[i]-v)*u+r.curve[i]*bend);
  const rad=Math.PI/180;
  const az=(yaw*(.45+.55*amp)+m.offset*.41)*turn;
  const x=bounded(side*(.447+.038*(1-u)*Math.max(0,1.65-h))+offset*turn*(.41+.59*amp),-.598,.598);
  const shot={...base,y,x,h:h*(.974+.04*m.lens),d:d*(.48+.52*m.d),
    elev:elev*rad,yaw:az*rad,roll:roll*rad*amp*turn,travel:u,rest:a>=1};
  return safeLens(shot,song.world)
}
