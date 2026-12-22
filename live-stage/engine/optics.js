'use strict';
// Shots with different spatial paths, lens changes and stabilisation. Intermediate keys
// are Hermite knots. Units are azimuth, lift, framing, camera distance and bank.
Object.assign(motionNames,{
   tripod:'呼吸定鏡',lateral:'平行滑軌',focusPull:'長焦推近',dawn:'低角揭幕',chase:'擦肩追拍',waltz:'交叉舞步',
   sweepBack:'反繞拉遠',drop:'垂直落鏡',crescent:'月牙弧線',jib:'懸臂迴旋',loft:'升降遠觀',rush:'衝刺回拉',
   dollyBack:'反向變焦',driftIn:'浮移靠近',panorama:'長焦巡景',echo:'雙段推拉',bank:'側傾回正',coast:'掠地滑翔',
   tender:'微幅俯搖',altar:'中軸展開',skyline:'穩定橫越',ribbon:'繞升回望'
});
Object.assign(tracks,{
 tripod:[[4,3,1.86,4.63,0],[1,4,1.76,4.48,0],[-3,2,1.69,4.41,0]],
 lateral:[[-27,4,1.88,6.72,0],[0,4,1.9,5.95,0],[27,4,1.92,6.72,0]],
 focusPull:[[4,7,2.6,8.72,-1],[7,4,1.74,7.23,1],[13,1,1.05,5.46,0]],
 dawn:[[-4,-4,4.25,12.2,0],[-9,-7,2.95,7.52,1],[-6,1,2.37,5.08,1],[8,19,2.25,4.87,0]],
 chase:[[-35,8,1.41,3.4,-3],[-21,3,1.25,2.8,0],[11,0,1.78,3.21,4],[48,6,2.69,6.54,2]],
 waltz:[[-22,6,2.91,5.87,-3],[0,13,1.88,4.16,2],[29,4,1.43,3.09,3],[8,-4,2.18,4.92,-2]],
 sweepBack:[[44,-5,1.46,2.68,2],[25,5,2.03,3.74,0],[-10,13,3.4,6.33,-3],[-55,9,4.59,9.2,-1]],
 drop:[[1,46,5.85,8.42,1],[4,23,4.61,8.31,0],[2,-5,2.42,6.94,-1]],
 crescent:[[-32,1,1.15,3,0],[-2,3,1.53,3.91,-1],[36,1,1.21,3.05,0]],
 jib:[[40,-6,2.98,6.1,3],[22,11,3.15,6.4,5],[-21,35,3.15,6.26,2],[-44,14,3.29,6.83,-4]],
 loft:[[0,1,3.89,6.42,0],[-13,21,4.68,9.2,0],[-11,42,5.42,10.3,1],[1,9,4.25,7.44,1]],
 rush:[[-8,2,4.75,13,-5],[5,3,1.58,3.85,2],[18,5,1.36,3.32,3],[25,11,3.04,7.18,0]],
 dollyBack:[[-4,3,2.88,2.62,1],[6,6,2.92,6.03,0],[5,4,3.02,11.91,-2]],
 driftIn:[[-14,1,2.16,5.64,0],[-6,2,1.93,4.79,2],[7,5,1.49,4.13,0]],
 panorama:[[-42,7,3.97,11.6,-1],[-11,3,3.86,10,0],[22,8,3.99,10.4,1]],
 echo:[[14,4,3.62,8,1],[4,1,1.68,3.2,-2],[-3,4,2.19,4.58,1],[-12,8,1.04,2.99,-1]],
 bank:[[-13,18,3.48,6.22,-7],[-4,8,2.84,5.21,-4],[19,2,1.83,4.3,0]],
 coast:[[-26,-4,4.2,12,-2],[-16,-9,3.7,6,0],[13,-11,3.41,4.72,1],[29,-4,2.87,6.04,0]],
 tender:[[7,13,1.29,3.68,1],[4,7,1.27,3.55,0],[-5,-2,1.38,3.39,0]],
 altar:[[1,5,2.88,4,0],[0,4,3.26,6.8,0],[-1,4,4.8,12.9,0]],
 skyline:[[18,11,3.26,8.67,1],[0,13,3.21,8.11,0],[-21,11,3.28,8.96,-1]],
 ribbon:[[44,8,2.12,4.7,3],[23,29,3.14,5.85,0],[-13,35,3.69,6.1,-4],[-50,9,3.44,6.29,-2]]
});
const byFamily={
 calm:'tripod focusPull driftIn tender quiet portrait float lateral skyline panorama altar dollyBack',
 travel:'thread rail skim cross chase glide reveal sweep side coast lateral stage dolly dollyBack focusPull',
 orbit:'orbit waltz spiral ring pendulum sweepBack crescent swing look cross panorama ribbon',
 lift:'lift dive rise drop jib loft glide boom dawn ribbon spiral reveal',
 pulse:'snap rush echo dive bank skim pendulum dolly stage swing chase ring'
};
for(const k in byFamily)byFamily[k]=new Set(byFamily[k].split(' '));
const centered=new Set(['ring','dolly','boom','away','altar','loft','panorama']);
const stillGroup=byFamily.calm;
function suits(name,frame){
 const H=tracks[name].reduce((s,a)=>s+a[2],0)/tracks[name].length;
 return frame==='body'?H>=2.8&&H<4.4:frame==='bust'?H<2.52:frame==='face'?H<1.82:frame==='wide'?H>=3.65:false
}
// Speed changes travel along the spline, independently from shot duration and audio time.
// A quicker move has a longer settle. The direction of the original travel is preserved.
function phaseAt(f,name,speed,duration){
 const e=name==='snap'?(1-(1-f)**2.35):name==='away'?f**1.17:.64*f+.36*f*f*(3-2*f);
 const reach=speed*Math.max(.62,Math.min(2.05,duration/4.15));
 if(reach<=1)return (1-reach)*.46+e*reach;
 const lead=1-Math.exp(-.77*(reach-1));
 return e+lead*e*(1-e)*(1.58-.63*e)
}
function composeFrame(h,d,elev,v,frame){
 if(frame==='bust'){
   h=bounded(1.47+(h-2.2)*.105,1.29,1.76);
   elev=bounded(elev*.66,-9,21);
   d=bounded(d*.82,2.25,6.6)
 }else if(frame==='body'){
   h=bounded(3.16+(h-2.8)*.16,2.91,3.65);
   elev=bounded(elev,-10,37);d=bounded(d,4.2,10.5)
 }else if(frame==='wide'){
   h=bounded(4.63+(h-2.72)*.42,4.16,6.54);
   d=bounded(d+.77,5.4,15.7)
 }else if(frame==='face'){
   h=bounded(1+(h-1.6)*.069,.89,1.14);d=bounded(d*.75,2.5,5.8);
   elev=bounded(elev*.56,-7,16)
 }
 return [h,d,elev]
}
