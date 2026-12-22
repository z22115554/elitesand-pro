'use strict';
// Height of frame, look-at height, azimuth, elevation, camera distance, horizontal subject placement and roll.
const portraitFamilies={faces:'臉部特寫',halves:'半身鏡頭',figures:'全身鏡頭',vistas:'舞台遠景'};
const portraitKey={face:'faces',bust:'halves',body:'figures',wide:'vistas'};
const compositions=Object.create(null);
function addViews(group,views){
 routeGroups[group]=[];
 for(const [key,label,...knots] of views){
   const id=group+key;
   motionNames[id]=label;compositions[id]={group,knots};routeGroups[group].push(id)
 }
}
addViews('faces',[
 ['Still','正面長焦定鏡',[.688,1.699,1,2,4.56,.377,0],[.688,1.699,1,2,4.56,.377,0]],
 ['Tight','眼神緩推',[.55,1.794,-5,1,7.70,.18,0],[.25,1.819,-2,0,3.50,.045,0],[.15,1.82,0,0,2.10,0,0]],
 ['Drift','肩線緩退',[.513,1.757,5,1,2.39,.405,-1],[.731,1.705,11,3,2.92,.46,0],[1.09,1.587,15,5,3.55,.48,.7]],
 ['Slide','平視橫移',[.624,1.71,-22,1,3.1,.571,0],[.608,1.712,0,1,2.91,.412,0],[.614,1.717,21,1,3.1,.302,0]],
 ['Arc','繞肩停眼神',[.99,1.631,38,5,2.79,.54,2],[.82,1.718,16,7,2.61,.47,.4],[.536,1.756,-5,3,2.44,.39,0]],
 ['Up','低位抬升',[.93,1.655,-9,-11,2.56,.46,-1],[.788,1.717,-4,-2,2.74,.432,0],[.675,1.717,2,14,3.16,.548,0]],
 ['Down','高位俯收',[1,1.61,19,17,3.98,.52,1.5],[.815,1.672,13,11,3.44,.475,.8],[.604,1.731,6,-3,2.81,.47,0]],
 ['Shift','定焦視差',[.792,1.709,-4,4,2.03,.46,0],[.791,1.709,4,4,3.05,.46,0],[.79,1.709,11,4,5.17,.46,0]],
 ['Roll','斜角回正',[.754,1.729,14,6,2.87,.513,-5],[.865,1.701,9,3,3.02,.464,-2],[.865,1.701,4,1,3.02,.443,0]],
 ['Frame','由半身收臉',[1.39,1.474,-17,4,4.21,.456,0],[1,1.637,-4,6,3.12,.47,1],[.764,1.71,7,3,2.62,.427,0]],
 ['Sway','側移再回眸',[.897,1.67,18,3,3.06,.4,0],[.772,1.726,-9,5,2.62,.534,1],[.642,1.719,2,3,2.52,.333,0]],
 ['Focus','特寫微退定格',[.463,1.777,-7,2,2.36,.497,0],[.508,1.756,-5,3,2.76,.47,0],[.516,1.751,-4,4,2.9,.471,0]]
]);
addViews('halves',[
 ['Breathe','正面留白',[1.45,1.46,0,3,4.7,.49,0],[1.36,1.49,0,3,4.54,.49,0]],
 ['Shoulder','肩側橫越',[1.31,1.517,-31,4,3.2,.51,2],[1.53,1.409,0,2,3.46,.401,0],[1.39,1.482,24,4,3.21,.36,-1]],
 ['Pedestal','腰線緩升',[1.71,1.26,-4,-6,3.39,.467,0],[1.49,1.445,0,2,3.42,.44,0],[1.36,1.52,4,9,3.62,.424,0]],
 ['Fan','繞推停半身',[2.11,1.29,30,-5,4.2,.391,-2],[1.44,1.456,3,6,3.32,.466,0],[1.216,1.551,-22,4,2.85,.53,0]],
 ['Zoom','半身逆變焦',[1.43,1.48,7,2,2.4,.47,0],[1.423,1.48,5,2,4.45,.47,0],[1.43,1.48,2,2,7.67,.47,0]],
 ['High','側俯落定',[1.84,1.305,-21,19,4.24,.50,3],[1.48,1.461,-8,10,3.56,.44,1],[1.33,1.51,-4,2,3.34,.425,0]],
 ['Pan','側身出畫再入',[1.45,1.45,12,5,4.22,.569,-2],[1.355,1.5,3,5,4.18,.48,-1],[1.29,1.536,-6,5,4.05,.37,0]],
 ['Ease','近景放至腰際',[.941,1.659,4,2,2.94,.45,0],[1.31,1.52,9,2,3.56,.478,0],[1.62,1.40,16,5,4.4,.46,0]]
]);
addViews('figures',[
 ['Front','舞台正面長鏡',[3.36,1.061,0,6,6.8,.43,0],[3.17,1.063,0,6,6.58,.43,0]],
 ['Reveal','舞台緩推全身',[5.42,1.61,0,12,11,.37,0],[3.68,1.137,8,6,7.71,.42,0],[3.01,1.046,15,1,5.1,.473,0]],
 ['Low','足邊仰升',[3.04,1.046,10,-6,4.8,.47,0],[3.21,1.06,4,4,5.3,.457,0],[3.66,1.141,-4,17,6.7,.43,0]],
 ['Rail','全身側滑',[3.46,1.109,-26,6,6.8,.57,-1],[3.36,1.109,0,7,6.1,.44,0],[3.46,1.109,26,6,6.8,.34,1]],
 ['Jib','高位弧降',[4.04,1.343,-33,31,7.67,.42,2],[3.6,1.149,2,16,6.82,.46,.5],[3.28,1.118,25,5,6.51,.49,0]],
 ['Space','全身長焦壓景',[3.34,1.071,3,2,4.51,.45,0],[3.35,1.071,0,2,7.4,.45,0],[3.36,1.071,-2,2,10.22,.45,0]],
 ['Side','側逆光擺拍',[3.37,1.097,36,2,5.65,.46,-3],[3.11,1.056,22,4,5,.425,-1],[3.22,1.069,8,1,5.01,.395,0]],
 ['Open','展開後拉',[3.075,1.046,6,5,5,.39,0],[3.52,1.116,-11,11,6.4,.46,0],[4.3,1.45,-25,18,8.63,.47,1]]
]);
addViews('vistas',[
 ['Hall','正面全景',[6.32,1.765,0,5,11,.31,0],[6.01,1.7,0,4,10.6,.31,0]],
 ['Crane','觀眾席升降',[5.23,1.543,-8,2,9.31,.38,0],[6.34,1.719,0,16,10.1,.34,0],[7.52,1.826,8,29,11.66,.32,0]],
 ['Sweep','大弧巡場',[5.65,1.52,-40,11,9.7,.39,2],[5.09,1.4,-3,5,8.95,.33,0],[5.67,1.524,38,9,9.55,.41,-2]],
 ['Drop','高空緩降',[7.41,1.82,17,42,11.1,.32,0],[5.82,1.74,5,17,10.19,.381,0],[4.64,1.413,-9,6,8.23,.43,0]],
 ['Back','主台向後揭幕',[4.43,1.273,-4,1,6.24,.44,0],[5.28,1.503,-7,3,8.575,.412,0],[6.97,1.88,-8,6,12.76,.37,0]],
 ['Slide','觀眾席橫越',[5.49,1.72,-22,3,11.6,.49,0],[5.53,1.72,0,3,10.31,.375,0],[5.49,1.72,21,3,11.6,.31,0]],
 ['Zoom','遠景空間伸展',[5.28,1.54,5,6,12.84,.375,0],[5.27,1.54,5,6,7.91,.375,0],[5.26,1.54,5,6,5.16,.375,0]],
 ['Rise','低位開場',[6.75,2.06,-16,-5,10.6,.31,-1],[5.85,1.82,-4,1,8.6,.36,0],[5.04,1.56,6,7,7.2,.44,1]]
]);
function arrangePortraits(song){
 const {options:o,moves,cues,world}=song;
 const rand=dice(world.seed^0x2625a4);
 const count={},recent=[],all=Object.keys(portraitFamilies);
 let lastFace=-2,last=-2,lastGroup='';
 const groupMode=!!portraitFamilies[o.family];
 for(const [i,m] of moves.entries()){
    const cue=cues[i],role=cue[6],span=(cues[i+1]?.[0]??song.meta.duration)-cue[0];
    let group=groupMode?o.family:portraitKey[m.lock];
    // Let a long instrumental pickup establish the venue. Retain lyric space whenever singing starts within this shot.
    const pickup=(song.phrases[0]?.start||0)-cue[0];
    if(i===0&&o.family==='auto'&&o.frame==='auto'&&pickup>=2.4&&span>=2.55){
       const row=['vistasHall','vistasZoom','vistasSlide','vistasRise'];
       const tight=['bamboo','pier','platform','festival','sakura','drive'].includes(world.scene);
       const opening=row[(world.seed>>>1)%(tight?2:row.length)];
       m.name=cue[1]=opening;
       if(pickup>=span-.15)cue[3]=0;
       last=0;lastGroup='vistas';recent.push(opening);count[opening]=1;continue
    }
    // Reserve an occasional complete vocal phrase for an intimate close-up.
    const vocal=!['intro','interlude','outro'].includes(role);
    if(!group&&o.frame==='auto'&&o.family==='auto'&&vocal&&span>=3.15&&i-lastFace>=6)group='faces';
    if(!group){
      if(i-last<2||span<2.35||routes[m.name]||rand()>.64)continue;
      const set=role==='intro'||role==='interlude'||role==='outro'?['figures','vistas','vistas']:role==='chorus'?['faces','figures','halves','figures']:['faces','faces','halves','figures'];
      group=set[Math.floor(rand()*set.length)];
      if(group===lastGroup)group=all[(all.indexOf(group)+1)%4]
    }
    if(group==='faces')lastFace=i;
    const list=routeGroups[group];
    const name=list.includes(o.route)?o.route:list.map(key=>[key,rand()*1.4-(count[key]||0)*.74-(recent.slice(-5).includes(key)?6:0)]).sort((a,b)=>b[1]-a[1])[0][0];
    last=i;lastGroup=group;recent.push(name);count[name]=(count[name]||0)+1;
    m.name=cue[1]=name;
    if(!cue[3])cue[3]=i%2===1?1:-1;
 }
 song.stats={};for(const c of cues)song.stats[c[1]]=(song.stats[c[1]]||0)+1;
 return song
}
function composePortrait(base,song,amp){
 const {f,name,side}=base,{knots,group}=compositions[name];
 const dir=song.cues[base.i][5];
 const speed=song.options.pace;
 const end=bounded(.94/Math.pow(speed,.49),.62,1);
 const t=bounded(f/end),reach=speed<1?.27+.73*speed:1;
 const u=((1-reach)*.34+reach*t*t*(3-2*t));
 const mid=knots.length===3?knots[1]:null;
 let vals=knots[0].map((v,i)=>{
   const b=knots.at(-1)[i];
   const value=v*(1-u)+b*u+(mid?4*u*(1-u)*(mid[i]-(v+b)*.5):0);
   return (v+b)*.5+(value-(v+b)*.5)*(i===1||i===0?Math.min(1,.65+.35*amp):amp)
 });
 const [h,y,yaw,elev,d,x,roll]=vals,rad=Math.PI/180;
 return safeLens({...base,h,y,yaw:dir*yaw*rad,elev:elev*rad,d:Math.max(2.01,d),x:side*bounded(x,.30,.585),roll:dir*roll*rad,rest:t===1,travel:u},song.world)
}
