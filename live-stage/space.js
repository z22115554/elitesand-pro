'use strict';
const spatialChoices=[
 ['floor','地面投影'],['halo','環形光軌'],['columnText','直行字幕']
];
const spatialLetters=new Set(spatialChoices.map(item=>item[0]));

// Shared stage spatial geometry: floor safe zones, 3D prop/instrument AABBs,
// and LED wall architecture policy (never per-song hardcoded).
// wallPos.s scales the centre cabinet and screen.shape cuts it (centre-screens.js). sides.narrow / sides.wide are the mirrored
// side screens: [x, y, z, yaw, scale, optional top of the steel lines]. `wide` is
// used while the centre cabinet is mounted. Every slot was measured against the
// real stage triangles: re-check both sides before moving one.
const STAGE_PROFILES={
 studio:{
   wallDefault:false,wallPos:{y:3,z:-5},
   sides:{finish:'tech',mount:'stand',narrow:[3.8,2.7,-3.4,.28,1]},floorSafe:[],
   obstacles:[{name:'mic',min:[.195,1.05,.624],max:[2.225,1.89,1.014]},
              {name:'stand',min:[1.475,0,.634],max:[1.985,1.45,1.124]}],
   emptyViews:[
     {name:'懸臂與拾音頭',v:[.68,1.56,7,7,2.8,0,0],target:[.350,1.70,.784],focus:2.8},
     {name:'防噴網細節',v:[.42,1.64,-30,3,2.2,0,0],target:[.340,1.78,.784],focus:2.2,bokeh:true}
   ]
 },
 vermilion:{
   wallDefault:false,wallPos:{y:3.5,z:-5.2},
   screen:{shape:'fan'},
   sides:{finish:'gold',narrow:[4.85,2.7,-3,.2,1.06],wide:[6.3,2.6,-3.5,.24,1.06]},
   floorSafe:[{minX:-4,maxX:4,minZ:-2.3,maxZ:3}],
   obstacles:[{name:'steps',min:[-14,0,-12],max:[14,1.5,-2.7]},
     {name:'foldL',min:[-11,0,-8],max:[-1.1,9,-3]},{name:'foldR',min:[1.1,0,-8],max:[11,9,-3]}],
   emptyViews:[
     {name:'紅扇折光',v:[3.7,1,-20,6,7,0,0],target:[3.55,3.9,-6.1],focus:7},
     {name:'朱弦側燈環珠',v:[.82,1.88,-14,-13,3.2,0,0],target:[-2.87,3.68,-3.37],lampTilt:-34,bokeh:true},
     {name:'吊架全景',v:[6.4,1,10,-6,11,0,0],target:[0,6.6,-2.05],focus:11}
   ]
 },
 celestia:{
   wallDefault:false,wallPos:{y:3.3,z:-3.95},
   screen:{shape:'orbits',top:7.9},
   // The dome is open above the deck, so both pairs stand on it.
   sides:{finish:'gold',mount:'stand',narrow:[4.15,2.7,-2.9,.2,1.04],wide:[6.4,2.7,-2.9,.2,1.04]},
   floorSafe:[{minX:-3.4,maxX:3.4,minZ:-2.7,maxZ:3}],
   obstacles:[{name:'stairs',min:[-7.4,0,-14],max:[7.4,.96,-4.95]},
     {name:'sphere',min:[-3.2,.9,-10.2],max:[3.2,7,-4.1]},
     {name:'balustradeL',min:[-6.95,0,-7.8],max:[-4.4,1.3,-5.6]},{name:'balustradeR',min:[4.4,0,-7.8],max:[6.95,1.3,-5.6]},
     {name:'boxesL',min:[-14,0,-11],max:[-7.1,9,2]},{name:'boxesR',min:[7.1,0,-11],max:[14,9,2]}],
   emptyViews:[
     {name:'天球與綻放之窗',v:[9.6,3.4,0,2,15.5,0,0],target:[0,3.55,-4.6],focus:15.5},
     {name:'水晶吊燈仰望',v:[5.2,5.6,16,-24,9.2,0,0],target:[0,6.1,-5.2],focus:9.2},
     {name:'包廂燭光',v:[4.1,3.3,-24,5,8.2,0,0],target:[7.6,3.7,-6.6],focus:8.2},
     {name:'星穹聚光燈珠',v:[2.9,2.1,32,-14,5.1,0,0],target:[-2.85,7.35,-1.61],lampTilt:-42,bokeh:true}
   ]
 },
 tidal:{
   wallDefault:false,wallPos:{y:3.5,z:-1.6,s:.76},
   screen:{shape:'lens'},
   sides:{finish:'tech',narrow:[4.7,2.6,-2.25,.2,1.06],wide:[6.5,2.6,-1.75,.2,1.06]},floorSafe:[{minX:-1.95,maxX:1.95,minZ:-1.26,maxZ:1.3}],
   maxArcRadius:{cx:0,cz:0,r:2.32},
   obstacles:[{name:'risers',min:[-7,-.3,-4.7],max:[7,1.35,-2.04]},
    {name:'eclipse',min:[-3,.72,-5],max:[3,6.45,-4.31]},
    {name:'port',min:[-8.6,.3,-4.1],max:[-2.75,6.5,-1.25]},
    {name:'starboard',min:[2.75,.3,-4.1],max:[8.6,6.5,-1.25]}],
   emptyViews:[
    {name:'月蝕與伸展台',v:[10.7,2.25,0,9,19.5,0,0],target:[0,2.25,-1.36],focus:19.5},
    {name:'潮汐台沿燈列',v:[1.24,1.1,-32,38,4.2,0,0],target:[3.61,.21,-1.69],lampTilt:40,bokeh:true},
    {name:'側屏波紋',v:[4.3,2.35,-23,7,8.9,0,0],target:[4.2,2.62,-2.67],focus:8.9},
    {name:'觀眾席仰望',v:[7.52,1.89,-21,-4,10.3,0,0],target:[0,1.89,-1.05],focus:10.3}
   ]
 },
 glacier:{
   wallDefault:false,wallPos:{y:3.8,z:-3.5},
   screen:{shape:'shards',top:7.55},
   sides:{finish:'ice',narrow:[3.95,3,-3,.4,1.06],wide:[6.5,3,-1,.4,1.06]},
   floorSafe:[{minX:-3,maxX:3,minZ:-1.68,maxZ:3.1}],
   obstacles:[{name:'steps',min:[-14,0,-12],max:[14,1.55,-3.5]},
     {name:'prismL',min:[-14,0,-6],max:[-4.4,5.8,-.8]},{name:'prismR',min:[4.4,0,-6],max:[14,5.8,-.8]},
     {name:'glass',min:[-14,3.6,-12],max:[14,10,-4.1]}],
   emptyViews:[
     {name:'懸空冰晶',v:[6,1,9,-9,10,0,0],target:[0,5.75,-6.5],focus:10},
     {name:'冰晶雙吊燈',v:[2.94,2.1,36,-14,5.05,0,0],target:[-3.23,7.09,-3.64],lampTilt:-42,bokeh:true},
     {name:'稜鏡折光',v:[3,1,-28,4,7,0,0],target:[5.55,2.1,-2.7],focus:7},
     {name:'光霧階梯',v:[2.6,1,17,7,8,0,0],target:[-3.1,.68,-5.8],focus:8}
   ]
 },
 philharmonic:{
   wallDefault:false,
   wallPos:{y:3.7,z:-3.8},
   screen:{shape:'arch',cover:0.58},
   sides:{finish:'gold',top:9.2,narrow:[3.95,3.5,-3.75,.2,1.04],wide:[6.55,3.15,-3,.2,1.04,8.9]},
   floorSafe:[
     {minX:-2.15,maxX:2.15,minZ:.72,maxZ:2.35},
     {minX:.78,maxX:1.92,minZ:-1.75,maxZ:1.15}
   ],
   maxArcRadius:{cx:0,cz:1.45,r:4.62},
   obstacles:[
     {name:'piano',min:[-4.65,0,-3.35],max:[-.72,2.12,.68]},
     {name:'harp',min:[1.95,0,-2.08],max:[4.38,2.32,-.08]},
     {name:'risers',min:[-11,0,-12],max:[11,2.45,-3.42]}
   ],
   emptyViews:[
     {name:'鋼琴細節',v:[2.15,1.02,-26,11,4.8,.12,0],target:[-2.45,.92,-.85],focus:4.4},
     {name:'管風琴與穹頂',v:[5.2,4.35,0,16,9.2,0,0],target:[0,4.6,-10.5],focus:10.5},
     {name:'豎琴側影',v:[2.05,1.08,32,8,4.6,-.12,0],target:[3.15,1.05,-1.05],focus:4.3},
     {name:'廳堂頂燈散景',v:[2.6,6.2,14,-14,7.5,0,0],target:[0,7.2,-6.5],focus:2.2,bokeh:true}
   ]
 },
 aurora:{
   wallDefault:true,
   wallPos:{y:3.12,z:-4.18},
   screen:{shape:'wings',cover:0.5},
   sides:{finish:'tech',top:8.2,narrow:[4.1,2.75,-3.4,.24,1.06],wide:[6.55,2.65,-3.4,.24,1.06]},
   floorSafe:[{minX:-3.2,maxX:3.2,minZ:-3.1,maxZ:2.6}],
   obstacles:[
     {name:'steps',min:[-12,0,-11],max:[12,1.65,-4.15]},
     {name:'lampsL',min:[-8.4,0,-4.35],max:[-3.8,1.35,-1.65]},
     {name:'lampsR',min:[3.8,0,-4.35],max:[8.4,1.35,-1.65]}
   ],
   emptyViews:[
     {name:'極光地燈燈珠',v:[1.46,1.4,-14,38,3.65,0,0],target:[6.69,.92,-2.6],lampTilt:54,bokeh:true},
     {name:'極光主台空景',v:[5.6,2.85,-18,9,9.6,0,0],target:[0,2.6,-6.2],focus:9.2},
     {name:'光束桁架',v:[4.2,5.9,18,-18,8.4,0,0],target:[0,6.8,-5.5],focus:8.0}
   ]
 },
 shore:{
   wallDefault:false,
   wallPos:{y:3.6,z:-5.3},
   screen:{shape:'horizon',cover:0.62},
   sides:{finish:'wood',mount:'stand',narrow:[4.7,2.75,-1.7,.28,1],wide:[6.5,2.7,-3.4,.28,1.06]},
   floorSafe:[{minX:-1.85,maxX:1.85,minZ:-1.95,maxZ:2.25}],
   obstacles:[
     {name:'drums',min:[-.45,0,-5.65],max:[3.75,2.28,-2.72]},
     {name:'ampsL',min:[-5.45,0,-3.65],max:[-2.35,1.52,-1.68]},
     {name:'keysR',min:[3.15,0,-4.55],max:[5.55,1.42,-2.05]}
   ],
   emptyViews:[
     {name:'夕陽串燈散景',v:[3.2,4.8,-14,-12,7.2,0,0],target:[0,5.6,-5.4],focus:2.1,bokeh:true},
     {name:'海風舞台全景',v:[5.4,2.1,22,8,9.4,0,0],target:[0,1.9,-3.5],focus:9.0}
   ]
 },
 nocturne:{
   wallDefault:false,
   wallPos:{y:3.1,z:-5},
   screen:{shape:'marquee',cover:0.56},
   sides:{finish:'gold',top:8.4,narrow:[4.1,2.9,-3,.4,1.06],wide:[6.5,2.65,-3.5,.2,1.06]},
   floorSafe:[{minX:-2.2,maxX:2.2,minZ:-1.6,maxZ:2.2}],
   obstacles:[
     {name:'bandL',min:[-5.2,0,-5.4],max:[-1.3,2.2,-1.6]},
     {name:'bandR',min:[1.4,0,-5.4],max:[5.2,2.2,-1.8]}
   ],
   emptyViews:[
     {name:'雨窗磚牆壁燈',v:[2.8,2.1,-22,6,5.8,0,0],target:[-2.6,2.2,-5.4],focus:5.4},
     {name:'爵士暖燈散景',v:[2.4,2.8,24,-6,5.4,0,0],target:[2.6,2.6,-4.8],focus:2.0,bokeh:true}
   ]
 },
 noel:{
   wallDefault:false,
   wallPos:{y:3.02,z:-5.2},
   screen:{shape:'casement',cover:.52},
   // Both pairs hang from the ironwork arch at z=-2.9: the steel lines end inside its lattice.
   sides:{finish:'gold',narrow:[4,2.75,-2.82,.16,1.06,8.42],wide:[6.5,2.65,-2.82,.16,1.06,7.92]},
   floorSafe:[{minX:-2.6,maxX:2.6,minZ:-2.2,maxZ:2.4}],
   // Both flights curl away from the deck. Two boxes per side follow the curve.
   obstacles:[
     {name:'stairFootL',min:[-8.4,0,-7],max:[-5.2,3,-4.5]},{name:'stairFootR',min:[5.2,0,-7],max:[8.4,3,-4.5]},
     {name:'stairHeadL',min:[-6.7,0,-9.8],max:[-3.2,4.2,-6.5]},{name:'stairHeadR',min:[3.2,0,-9.8],max:[6.7,4.2,-6.5]},
     {name:'terrace',min:[-3.6,0,-14.2],max:[3.6,3.4,-7.4]},
     {name:'tree',min:[-2.3,2.4,-13.3],max:[2.3,9.4,-8.9]}
   ],
   emptyViews:[
     {name:'聖誕樹與雪夜露台',v:[5.4,4.6,14,5,8.6,0,0],target:[0,5.1,-10.6],focus:8.6},
     {name:'冬宮暖窗與拱架',v:[6.6,4.0,-44,5,9.4,0,0],target:[8.4,4.3,-6.4],focus:9.4},
     {name:'階梯燈籠散景',v:[1.9,2.0,-18,5,3.6,0,0],target:[6.2,1.8,-4.9],focus:3.6,bokeh:true}
   ]
 },
 kagura:{
   wallDefault:false,
   wallPos:{y:2.9,z:-4.4,s:.76},
   screen:{shape:'byobu',cover:0.55},
   sides:{finish:'lacquer',narrow:[3.95,2.55,-1.75,.4,1,6],wide:[4.85,2.7,-1.25,.2,1,5.55]},
   floorSafe:[{minX:-2.4,maxX:2.4,minZ:-1.8,maxZ:2.4}],
   obstacles:[
     {name:'pillarsL',min:[-5.2,0,-4.5],max:[-3.4,4.2,2.5]},
     {name:'pillarsR',min:[3.4,0,-4.5],max:[5.2,4.2,2.5]}
   ],
   emptyViews:[
     {name:'水中月鳥居',v:[4.8,2.3,12,5,8.2,0,0],target:[0,2.2,-8.5],focus:8.0},
     {name:'神樂燈籠散景',v:[2.4,1.9,-26,4,4.8,0,0],target:[-2.8,2.0,-3.8],focus:1.8,bokeh:true}
   ]
 },
 lumen:{
   wallDefault:false,
   wallPos:{y:3.3,z:-5.15},
   screen:{shape:'lancets'},
   sides:{finish:'ice',narrow:[3.95,2.75,-4.1,.2,1.06],wide:[6.5,2.65,-2.75,.4,1.06]},
   floorSafe:[{minX:-3.2,maxX:3.2,minZ:-2.6,maxZ:2.6}],
   obstacles:[{name:'steps',min:[-10,0,-10],max:[10,1.4,-4.4]}],
   emptyViews:[
     {name:'白晝流光絲帶',v:[5.2,2.8,-20,8,8.6,0,0],target:[0,2.8,-6.2],focus:8.2},
     {name:'浮光看台散景',v:[3.2,3.4,24,-6,6.8,0,0],target:[3.2,3.6,-5.8],focus:2.2,bokeh:true}
   ]
 },
 foundry:{
   wallDefault:false,
   wallPos:{y:3.1,z:-3.8},
   screen:{shape:'slats',top:7.1},
   sides:{finish:'rust',narrow:[3.95,2.6,-3,.2,1.04,6.9],wide:[6.2,2.75,-2.5,.2,.74,7.2]},
   floorSafe:[{minX:-2.6,maxX:2.6,minZ:-2.2,maxZ:2.4}],
   obstacles:[
     {name:'tanksL',min:[-6.4,0,-6.5],max:[-2.6,3.4,-1.8]},
     {name:'tanksR',min:[2.6,0,-6.5],max:[6.4,3.4,-1.8]}
   ],
   emptyViews:[
     {name:'赤鏽風扇與鋼架',v:[4.8,3.6,-18,10,8.4,0,0],target:[0,3.8,-6.8],focus:8.0},
     {name:'工業紅燈散景',v:[2.6,2.8,28,-6,5.8,0,0],target:[3.4,2.9,-4.4],focus:2.0,bokeh:true}
   ]
 },
 abyss:{
   wallDefault:false,
   wallPos:{y:3.2,z:-5.45},
   screen:{shape:'shell',cover:0.5},
   sides:{finish:'ice',mount:'stand',narrow:[4.1,2.75,-2.95,.28,1.06],wide:[6.5,2.7,-3.8,.28,1.06]},
   floorSafe:[{minX:-2.8,maxX:2.8,minZ:-2.2,maxZ:2.5}],
   obstacles:[
     {name:'colonnadeL',min:[-6.8,0,-7.5],max:[-3.4,4.8,-1.8]},
     {name:'colonnadeR',min:[3.4,0,-7.5],max:[6.8,4.8,-1.8]}
   ],
   emptyViews:[
     {name:'深海巨鯨觀景窗',v:[5.4,3.0,-14,6,8.8,0,0],target:[0,3.2,-8.2],focus:8.5},
     {name:'螢光水母散景',v:[3.0,3.4,22,-4,6.4,0,0],target:[2.8,3.5,-6.2],focus:2.2,bokeh:true}
   ]
 },
 pocket:{
   wallDefault:false,
   wallPos:{y:3.1,z:-5},
   screen:{shape:'television',cover:0.82},
   sides:{finish:'pop',mount:'stand',narrow:[4.4,2.7,-4.2,.28,1],wide:[6.8,2.75,-4.4,.28,1]},
   floorSafe:[{minX:-2.2,maxX:2.2,minZ:-1.6,maxZ:2.2}],
   obstacles:[
     {name:'tonearm',min:[1.6,0,-4.4],max:[5.4,2.6,-1.2]},
     {name:'booksL',min:[-5.8,0,-5.2],max:[-2.2,3.0,-1.4]}
   ],
   emptyViews:[
     {name:'黑膠唱盤與唱臂',v:[3.8,2.1,26,14,7.2,0,0],target:[1.2,1.2,-2.4],focus:6.8},
     {name:'書桌窗光散景',v:[3.4,2.8,-22,6,6.8,0,0],target:[-2.2,2.6,-4.8],focus:2.1,bokeh:true}
   ]
 }
};
const DEFAULT_PROFILE={
 wallDefault:false,
 wallPos:{y:2.77,z:-4.93},
 sides:{finish:'tech',narrow:[3.95,2.75,-3.4,.24,1],wide:[6.5,2.65,-3.4,.24,1]},
 floorSafe:[{minX:-2.8,maxX:2.8,minZ:-2.5,maxZ:2.3}],
 obstacles:[],
 emptyViews:[
   {name:'舞台空間空景',v:[5.2,2.4,-18,8,8.8,0,0],target:[0,2.2,-4.0],focus:8.5},
   {name:'舞台光影散景',v:[3.0,3.8,20,-8,6.8,0,0],target:[0,4.2,-5.0],focus:2.0,bokeh:true}
 ]
};
function stageProfile(scene=world?.scene){
 return STAGE_PROFILES[scene]||DEFAULT_PROFILE
}
// Decide once per song whether the physical centre LED cabinet is mounted on stage.
// Cameras can frame it out of view, but it must never disappear and teleport back on cuts.
let showHasWall=false;
function resolveShowWall(){
 if(globalThis.StageLibrary?.get(track.world.scene)&&!stageProfile(track.world.scene).wallDefault)return showHasWall=false;
 if(track.world.scene==='studio')return showHasWall=false;
 if(opts.wall==='off'){showHasWall=false;return false}
 if(opts.wall!=='auto'){showHasWall=true;return true}
 const sp=typeof activeStylePersonality==='function'?activeStylePersonality():null;
 if(opts.style==='minimal'||sp?.key==='minimal'){showHasWall=false;return false}
 const prof=stageProfile(world?.scene||track?.world?.scene);
 // Keep natural concert-hall aesthetics when style is 'auto'; only force LED wall when user explicitly chooses concert/rock.
 const explicitForce=opts.style!=='auto'&&Boolean(sp?.forceWall);
 showHasWall=!!(prof.wallDefault||explicitForce&&!['glacier','vermilion','tidal','celestia'].includes(track.world.scene));
 return showHasWall
}
function boxHitsObstacles(cx,cy,cz,hw,hh,hd,prof,pad=.16){
 if(cy-hh<.06)return true;
 for(const ob of prof.obstacles){
   if(cx+hw+pad>ob.min[0]&&cx-hw-pad<ob.max[0]&&
      cy+hh+pad>ob.min[1]&&cy-hh-pad<ob.max[1]&&
      cz+hd+pad>ob.min[2]&&cz-hd-pad<ob.max[2])return true
 }
 return false
}
function segmentHitsAABB(ax,ay,az,bx,by,bz,min,max,pad=.08){
 let tmin=0,tmax=1;
 const o=[ax,ay,az],d=[bx-ax,by-ay,bz-az];
 for(let i=0;i<3;i++){
   const lo=min[i]-pad,hi=max[i]+pad;
   if(Math.abs(d[i])<1e-6){if(o[i]<lo||o[i]>hi)return false}
   else{
     let t1=(lo-o[i])/d[i],t2=(hi-o[i])/d[i];
     if(t1>t2){const tmp=t1;t1=t2;t2=tmp}
     tmin=Math.max(tmin,t1);tmax=Math.min(tmax,t2);
     if(tmin>tmax)return false
   }
 }
 return tmin>=0&&tmin<=1
}
function cameraEyeOf(a){
 return [sin(a.yaw)*cos(a.elev)*a.d,a.y+sin(a.elev)*a.d,cos(a.yaw)*cos(a.elev)*a.d]
}
function quadOccludedByObstacles(eye,cx,cy,cz,hw,hh,yaw,prof){
 const rightX=cos(yaw),rightZ=-sin(yaw);
 const pts=[
   [cx,cy,cz],
   [cx-rightX*hw*.65,cy-hh*.55,cz-rightZ*hw*.65],
   [cx+rightX*hw*.65,cy-hh*.55,cz+rightZ*hw*.65],
   [cx-rightX*hw*.65,cy+hh*.55,cz-rightZ*hw*.65],
   [cx+rightX*hw*.65,cy+hh*.55,cz+rightZ*hw*.65]
 ];
 for(const ob of prof.obstacles){
   for(const [px,py,pz] of pts){
     if(segmentHitsAABB(eye[0],eye[1],eye[2],px,py,pz,ob.min,ob.max,.06))return true
   }
 }
 return false
}
// Project a world point through pose `a` into NDC [-1..1] without touching THREE's active lens.
function projectPosePoint(a,wx,wy,wz){
 const eye=cameraEyeOf(a);
 const rx=wx-eye[0],ry=wy-eye[1],rz=wz-eye[2];
 // Camera forward points from eye to (0, a.y, 0)
 const fx=-sin(a.yaw)*cos(a.elev),fy=-sin(a.elev),fz=-cos(a.yaw)*cos(a.elev);
 const ux=-sin(a.yaw)*sin(a.elev),uy=cos(a.elev),uz=-cos(a.yaw)*sin(a.elev);
 const sx=cos(a.yaw),sy=0,sz=-sin(a.yaw);
 const depth=rx*fx+ry*fy+rz*fz;
 if(depth<=.2)return null;
 const cx=rx*sx+ry*sy+rz*sz;
 const cy=rx*ux+ry*uy+rz*uz;
 const halfH=a.h*.5*(depth/a.d),halfW=halfH*ratio;
 return {nx:cx/halfW+a.x,ny:cy/halfH,depth}
}
function pointInFloorSafe(x,z,prof,margin=.12){
 if(prof.maxArcRadius){
   const {cx,cz,r}=prof.maxArcRadius;
   if(Math.hypot(x-cx,z-cz)>r-margin)return false
 }
 for(const ob of prof.obstacles){
   if(ob.min[1]<=.35&&x>ob.min[0]-margin&&x<ob.max[0]+margin&&z>ob.min[2]-margin&&z<ob.max[2]+margin)return false
 }
 return prof.floorSafe.some(r=>x>=r.minX+margin&&x<=r.maxX-margin&&z>=r.minZ+margin&&z<=r.maxZ-margin)
}
function findSafeFloorSpot(a,prof=stageProfile()){
 if(a.h<2.45||a.y/a.d+sin(a.elev)<.15)return null;
 const eye=cameraEyeOf(a);
 let best=null,bestScore=-Infinity;
 for(const rect of prof.floorSafe){
   const rw=rect.maxX-rect.minX,rd=rect.maxZ-rect.minZ;
   const cx=(rect.minX+rect.maxX)*.5,cz=(rect.minZ+rect.maxZ)*.5;
   const w=Math.min(rw*.86,clamp(a.h*.72,1.65,3.4));
   const d=Math.min(rd*.86,w*.48);
   if(w<1.1||d<.55)continue;
   // Verify all 4 corners lie cleanly on flat unobstructed stage deck
   const corners=[
     [cx-w*.5,cz-d*.5],[cx+w*.5,cz-d*.5],
     [cx-w*.5,cz+d*.5],[cx+w*.5,cz+d*.5]
   ];
   if(!corners.every(([x,z])=>pointInFloorSafe(x,z,prof,.08)))continue;
   // Verify every corner projects cleanly inside visible frame AND above the bottom subtitle bar (ny >= -0.66)
   const projs=corners.map(([x,z])=>projectPosePoint(a,x,.038,z));
   if(projs.some(p=>!p||Math.abs(p.nx)>.86||p.ny<-.66||p.ny>.42))continue;
   const occluded=corners.some(([x,z])=>prof.obstacles.some(ob=>segmentHitsAABB(eye[0],eye[1],eye[2],x,.05,z,ob.min,ob.max,.05)));
   if(occluded)continue;
   const centerP=projectPosePoint(a,cx,.038,cz);
   const score=w*d-Math.abs(centerP.nx+a.x*.4)*.8;
   if(score>bestScore){bestScore=score;best={x:cx,z:cz,w,d,heading:0}}
 }
 return best
}
function resolveSafeBillboard(type,a,look,prof=stageProfile()){
 // Apply user scale and height before testing the entire projected rectangle.
 const {pvSize,pvHeight}=LiveLyrics.state,scale=pvSize/100,lift=pvHeight/100;
 const eye=cameraEyeOf(a);
 const q=new T.Quaternion().setFromEuler(new T.Euler(-a.elev,a.yaw,a.roll,'YXZ'));
 const trySpot=(depth,localX,localY,scaleW,scaleH,liftStep)=>{
   for(let attempt=0;attempt<4;attempt++){
     const yOff=localY+attempt*liftStep;
     const pos=V(localX,yOff,-depth).applyQuaternion(q);
     pos.y+=a.y;
     const hw=scaleW*.46,hh=scaleH*.44,hd=.22;
     if(boxHitsObstacles(pos.x,pos.y,pos.z,hw,hh,hd,prof,.18))continue;
     if(quadOccludedByObstacles(eye,pos.x,pos.y,pos.z,hw,hh,a.yaw,prof))continue;
     // Ensure text stays inside the visible camera frame
     const topP=projectPosePoint(a,pos.x,pos.y+hh*.85,pos.z);
     const botP=projectPosePoint(a,pos.x,pos.y-hh*.85,pos.z);
     if(!topP||!botP||topP.ny>.96||botP.ny<-.88)continue;
     return {pos,scaleW,scaleH,yShift:attempt*liftStep}
   }
   return null
 };
 if(type==='mark'){
   const depth=Math.min(1.65,a.d*.34),size=a.h*(1+depth/a.d);
   const x=-a.x*size*.66,scaleW=size*3.2*scale,scaleH=size*.82*scale;
   const baseY=clamp(.16+lift,-.08,.58-.41*scale)*size;
   const spot=trySpot(depth,x,baseY,scaleW*.58,scaleH,Math.max(.45,size*.16));
   if(!spot)return null;
   return {depth,x,baseY:baseY+spot.yShift,size:size*scale}
 }
 if(type==='columnText'){
   const side=a.side||(look.i%2?-1:1),depth=Math.min(.94,a.d*.12),size=a.h*(1+depth/a.d);
   const screen=['text','live','feed'].includes(look.wall);
   const x=-side*size*(a.side?.76:.46);
   const h=size*(screen?.32:.42)*scale,w=h*576/1280;
   const baseY=size*clamp((screen?.02:.10)+lift,-.37+h/size*.44,.42-h/size*.44);
   const spot=trySpot(depth,x,baseY,w,h,Math.max(.22,size*.08));
   if(!spot)return null;
   return {depth,x,baseY:baseY+spot.yShift,h,w,size,side}
 }
 return {ok:true}
}
function spatialCanRender(type,a,look){
 const prof=stageProfile();
 if(type==='floor')return !!findSafeFloorSpot(a,prof);
 if(type==='mark'||type==='columnText')return !!resolveSafeBillboard(type,a,look,prof);
 if(type==='halo'){
   // Halo rings sit around the singer (radius ~1.3..2.1m); ensure they clear nearby instruments
   const r=clamp(a.h*.42,1.25,2.05);
   const lift=clamp(1.12+sin(a.elev)*r*.65,.82,1.55);
   return !boxHitsObstacles(0,lift,0,r*.92,.32,r*.92,prof,.08)
 }
 return true
}
// Validate spatial effect stability across the whole shot so it never flickers on/off mid-shot.
const spatialShotCache=new WeakMap();
function spatialCanRenderForShot(type,a,look,planning=false){
 const s=look?.shot;
 const replay=typeof session!=='undefined'&&session.play?.auto;
 if(!s||!planning&&bus.mode!=='auto'&&!replay)return spatialCanRender(type,a,look);
 let map=spatialShotCache.get(s);
 if(!map){map=new Map();spatialShotCache.set(s,map)}
 const key=track.world.scene+'|'+type+'|'+(look.wall||'')+'|'+LiveLyrics.state.pvSize+'|'+LiveLyrics.state.pvHeight;
 if(map.has(key))return map.get(key);
 const span=Math.max(.1,s.end-s.length-s.start);
 let ok=true;
 for(const frac of [.1,.3,.5,.7,.9]){
   const ts=s.start+span*frac;
   const pose=poseFor(s.rig,ts,camera(ts));
   if(!spatialCanRender(type,pose,look)){ok=false;break}
 }
 map.set(key,ok);
 return ok
}

// Section-level atmosphere so stage lighting and haze stay continuous across camera cuts.
function sectionBoundsFor(shot){
 const parts=sourceShots?.parts;
 if(!parts?.length)return {start:shot.start,end:shot.end};
 // A pickup is an early camera cut. Lighting and FX still use the musical downbeat.
 const pickup=sourceShots.pickups?.get(shot.start);
 if(pickup&&shot.section===pickup.label)return pickup;
 const p=parts.findLast(s=>s.start<=shot.start+.16)||parts[0];
 return p||{start:shot.start,end:shot.end}
}
function resolvedAtmosphere(shot){
 if(track.world.scene==='studio'||quickTweaks.lessFx)return 'off';
 const requested=shot.cueEdit?.atmosphere||opts.atmosphere||'auto';
 if((requested==='laser'||requested==='laserBreak')&&!LiveLighting.rig[track.world.scene])return 'off';
 if(requested!=='auto')return requested;
 if(!opts.fx)return 'off';
 const arc=shot.arc||{},section=arc.part||shot.section;
 // Keep stage atmosphere continuous across cuts within the same musical section!
 if(section==='chorus')return 'rays';
 if(section==='interlude')return opts.fx>=2||arc.strength>.43?'rays':'mist';
 if(section==='pre_chorus'&&arc.strength>.55&&opts.fx===2)return 'rays';
 if(['intro','bridge','outro'].includes(section))return 'mist';
 return 'dust'
}
function setupProjection(prepare){
 const root=new T.Group();
 root.visible=!prepare;scenery.add(root);
 lettering.show=root;lettering.project=stageProjection(root,prepare)
}
function prepareStageEffects(){
 if(world.scene==='studio'||quickTweaks.lessFx)return false;
 LiveVJ.prepareSilk();
 if(!opts.fx||opts.style==='minimal'||opts.atmosphere!=='auto'||!scenery.userData.lampGains?.length)return false;
 if(!lettering.show)setupProjection(true);
 return true
}
function stageShow(t,poses,pgm,keyed){
 const look=frameLook,shot=session.play?.shot||look.shot;
 // A direct song open skips chat. Finish only ready programs, at most two
 // per live frame, instead of querying dozens of uniforms on a lighting cue.
 const pending=lettering.pending;
 // Do not query unused variants of the outgoing rig while the live lens
 // is moving. The next set warms its own programs under full cover.
 if(pending&&!globalThis.VenueChange?.active){
   let budget=look.talk?Infinity:2;
   for(const p of pending){
     if(p.program&&!p.isReady())continue;
     if(p.program)p.getUniforms();
     pending.delete(p);
     if(--budget<=0)break
   }
   if(!pending.size)lettering.pending=null
 }
 if(look.talk){
   if(lettering.show)lettering.show.visible=false;
   airFX.airGain.value=0;
   return
 }
 look.atmosphere=resolvedAtmosphere(shot);
 const original=shot.cueEdit?.locked?shot.cueEdit.lockedOriginal:shot.cueEdit;
 look.manualAir=(original?.atmosphere||opts.atmosphere||'auto')!=='auto';
 if(!lettering.show)setupProjection(false);
 lettering.show.visible=true
}

function stageProjection(root,prepare=false){
 const ink=new T.Group(),layers=new Map();
 root.add(ink);
 const atmosphere=stageWeather(root,prepare);
 const serif='"Noto Serif CJK TC","Yu Mincho",serif';
 const sans='"Noto Sans CJK TC","Microsoft JhengHei",sans-serif';
 function surface(w,h,stream=false){
   const brush=paper(w,h),map=texture(brush.canvas);
   if(stream){map.generateMipmaps=false;map.minFilter=T.LinearFilter;map.anisotropy=1}
   reusable.push(map);
   let last,lyricVersion=-1;
   return {map,paint(id,fn){
     if(last===id&&lyricVersion===LiveLyrics.revision)return;
     lyricVersion=LiveLyrics.revision;
     last=id;brush.clearRect(0,0,w,h);brush.save();
     brush.textAlign='center';brush.textBaseline='middle';
     fn(brush,w,h);brush.restore();map.needsUpdate=true
   }}
 }
 function panel(layer,map,order=7,g=new T.PlaneGeometry()){
   const m=new T.MeshBasicMaterial({map,transparent:true,depthTest:true,depthWrite:false,fog:false});
   const o=new T.Mesh(g,m);o.renderOrder=order;layer.add(o);return o
 }
 function textInk(c,word,x,y,w,h,face=serif){
   const style=LiveLyrics.state;
   const pigment=c.createLinearGradient(0,y-h*.44,0,y+h*.44);
   pigment.addColorStop(0,style.text||'#fff6d8');pigment.addColorStop(.62,style.text||'#e6f2ff');pigment.addColorStop(1,style.accent||'#90dbff');
   c.font=LiveLyrics.font(800,h,face);c.fillStyle=pigment;
   c.letterSpacing=((parseFloat(c.letterSpacing)||0)+style.spacing*h/100)+'px';
   c.shadowBlur=h*.043;c.shadowColor=style.accent?style.accent+'85':'#448fff85';
   c.fillText(word,x,y,w)
 }
 // A gobo drawn strictly on the stage's flat, unobstructed floor zone.
 function floor(layer){
   const sheet=surface(1344,436),o=panel(layer,sheet.map,8);
   o.material.polygonOffset=true;o.material.polygonOffsetFactor=-2;o.material.polygonOffsetUnits=-2;
   return (a,t,l,alpha)=>{
     const spot=findSafeFloorSpot(a);
     if(!spot){o.visible=false;return}
     o.visible=true;
     const word=l.focus||l.line.text;
     sheet.paint(word,(c,w,h)=>{
       c.translate(w/2,h/2);
       c.lineWidth=2.5;c.strokeStyle='#90e8ffbb';
       for(const side of [-1,1]){
         c.beginPath();c.moveTo(-w*.435,h*side*.407);c.lineTo(w*.435,h*side*.407);c.stroke();
         c.save();c.translate(-w*.445*side,0);c.rotate(PI*.25);c.fillStyle='#c9eeff';c.fillRect(-11,-11,22,22);c.restore()
       }
       c.letterSpacing='24px';textInk(c,word,13,5,w*.805,318)
     });
     o.position.set(spot.x,.038,spot.z+.04*sin(t*.35));
     o.rotation.set(-PI/2,spot.heading,0,'YXZ');
     o.scale.set(spot.w,spot.d,1);
     o.material.opacity=alpha*.96*smooth(2.2,2.75,a.h)*smooth(.1,.26,a.y/a.d+sin(a.elev));
   }
 }
 // Two faces of a circular ribbon. The rear arc reads in the correct direction,
 // disappears behind the performer, then becomes visible again at the front.
 function halo(layer){
   const sheet=surface(2048,160);
   const hoops=[1,-1].map(side=>{
     const g=new T.PlaneGeometry(1,1,100,1),p=g.attributes.position;
     for(let j=0;j<p.count;j++){
       const q=p.getX(j)*tau*side;
       p.setXYZ(j,sin(q),p.getY(j),cos(q))
     }
     g.computeBoundingSphere();
     return panel(layer,sheet.map,side===1?12:8,g)
   });
   return (a,t,l,alpha)=>{
     const word=l.line.text;
     sheet.paint(word,(c,w,h)=>{
       c.font=LiveLyrics.font(600,84,serif);c.letterSpacing=(4+LiveLyrics.state.spacing*.84)+'px';
       const n=clamp(Math.floor(23/Math.max(3,word.length)),1,4),pitch=w/n;
       c.strokeStyle='#a2e8ff9c';c.lineWidth=1.5;
       for(const y of [18,h-18]){c.beginPath();c.moveTo(0,y);c.lineTo(w,y);c.stroke()}
       for(let k=0;k<n;k++){
         c.save();c.translate(pitch*(k+.5),h*.515);
         c.fillStyle=LiveLyrics.state.text||'#fff6e8';c.fillText(word,0,0,pitch-78);
         c.translate(-pitch/2+3,0);c.rotate(.785);c.fillStyle=LiveLyrics.state.accent||'#acfbff';c.fillRect(-7,-7,14,14);c.restore()
       }
     });
     const r=clamp(a.h*.438,1.28,2.25);
      const lift=clamp(1.045+.062*sin(.7*t)+sin(a.elev)*r*.87+LiveLyrics.state.pvHeight*.012,.62,1.42);
     const turn=(track.world.seed%13)*.41-t*.19;
     for(let j=0;j<hoops.length;j++){
       const o=hoops[j];
       o.position.y=lift;
       // Spin the text inside its inclined plane so the leading edge of the
       // ribbon stays below the shoulders throughout a slow dolly.
       o.rotation.set(.154,a.yaw,.109*cos(t*.38),'YXZ');o.rotateY(turn);
        o.scale.set(r,r*.37*Math.min(1.15,LiveLyrics.state.pvSize/100),r);
       o.material.opacity=alpha*(j?.35:.9)*smooth(2,2.65,a.h)
     }
   }
 }
 function windowText(layer){
   const sheet=surface(968,530,true),o=panel(layer,sheet.map,8);
   // A tiny summed-area mask finds a pair of thick strokes for the eyes. Run
   // once per word, never read back the scene or one of the live video feeds.
   const stencil=paper(968,530),sample=paper(176,96);
   let wordNow='',aim;
   function alignWord(word){
     const w=968,h=530;
     wordNow=word;
     stencil.clearRect(0,0,w,h);
     stencil.font='1000 516px '+sans;stencil.textAlign='center';stencil.textBaseline='middle';
     stencil.fillText(word,w/2,h*.526,w*.965);
     sample.clearRect(0,0,176,96);sample.drawImage(stencil.canvas,0,0,176,96);
     const mask=sample.getImageData(0,0,176,96).data;
     const sum=new Float32Array(177*97);
     for(let y=0;y<96;y++)for(let x=0;x<176;x++){
       const k=(y+1)*177+x+1;
       sum[k]=mask[(y*176+x)*4+3]/255+sum[k-1]+sum[k-177]-sum[k-178]
     }
     const cover=(x,y,dx,dy)=>(sum[(y+dy)*177+x+dx]-sum[(y-dy)*177+x+dx]-
       sum[(y+dy)*177+x-dx]+sum[(y-dy)*177+x-dx])/(4*dx*dy);
     let best=-Infinity;
     for(let d=7;d<=12;d++)for(let y=24;y<64;y+=2)for(let x=30;x<147;x++){
       const r=Math.round(d*.34),yaw=Math.round(d*.36);
       const left=cover(x-d,y+yaw,r,2),right=cover(x+d,y-yaw,r,2);
       const merit=Math.min(left,right)*1.85+left+right+cover(x,y+2,2*d,2*d)*.64
         -.006*abs(88-x)-.005*abs(40-y)-.023*abs(d-9);
       if(merit>best){best=merit;aim={x:x*w/176,y:y*h/96,span:2*d*w/176}}
     }
   }
   return (a,t,l,alpha)=>{
     const p=l.aperture;
     if(!p||!l.gaze){layer.visible=false;return}
     const word=l.focus||l.line.text;
     if(word!==wordNow)alignWord(word);
     sheet.paint(l,(c,w,h)=>{
       const pane=lettering.portrait.canvas;
       const g=c.createLinearGradient(0,0,w,h);
       g.addColorStop(0,'#39469e');g.addColorStop(.53,'#697fca');g.addColorStop(1,'#82cfdc');
       c.fillStyle=g;c.fillRect(0,0,w,h);
       const [[ax,ay],[bx,by]]=l.gaze;
       const scale=clamp(aim.span/Math.max(1,bx-ax),.65,2.94);
       c.save();c.translate(aim.x,aim.y);
       c.rotate(clamp(-.345-Math.atan2(by-ay,bx-ax),-.13,.13));
       c.scale(scale,scale);c.drawImage(pane,-(ax+bx)/2,-(ay+by)/2);c.restore();
       c.globalCompositeOperation='destination-in';c.drawImage(stencil.canvas,0,0);
       c.globalCompositeOperation='source-over';
       c.font='1000 516px '+sans;
       c.strokeStyle='#fff1ddb3';c.lineWidth=2.2;
       c.strokeText(word,w/2,h*.526,w*.965)
     });
     const safe=resolveSafeBillboard('windowText',a,l);
     if(!safe){o.visible=false;return}
     o.visible=true;
     const screen=l.wall==='text';
     o.position.set(safe.x,safe.baseY,-safe.depth).applyQuaternion(lens.quaternion);
     o.position.y+=a.y;o.quaternion.copy(lens.quaternion);
     const w=safe.w*(screen?1:1+.05*l.u);
     o.scale.set(w,w*530/968,1);o.material.opacity=alpha*.98
   }
 }
 function columnText(layer){
   const sheet=surface(576,1280),o=panel(layer,sheet.map,8);
   let segmenter=null;
   try{
     if(typeof Intl!=='undefined'&&typeof Intl.Segmenter==='function')segmenter=new Intl.Segmenter(undefined,{granularity:'grapheme'})
   }catch{}
   let lastText,lastFocus,paintId,compact='',glyphs=[],offsets=[];
   return (a,t,l,alpha)=>{
     const str=/^[\x00-\x7F\s]+$/.test(l.line.text)&&l.focus?l.focus:l.line.text;
     if(str!==lastText){
       lastText=str;compact=str.replace(/\s+/g,'');
       // Keep combining marks and joined emoji in one visible text cell.
       // Older engines retain the code-point layout with the same offsets.
       glyphs=segmenter?Array.from(segmenter.segment(compact),g=>g.segment):Array.from(compact);
       let at=0;
       offsets=glyphs.map(g=>{const start=at;at+=g.length;return start});
       paintId={}
     }
     if(l.focus!==lastFocus){lastFocus=l.focus;paintId={}}
     sheet.paint(paintId,(c,w,h)=>{
       const latin=/^[\x00-\x7F\s]+$/.test(str);
       const focus=compact.indexOf(l.focus);
       const cols=latin?1:Math.ceil(glyphs.length/7),rows=Math.ceil(glyphs.length/cols);
       const step=Math.min((h-136)/rows,w/(cols+.36));
       c.lineWidth=2.7;c.strokeStyle='#b1deffae';
       for(let j=0;j<cols;j++){
         const x=w/2+(cols-1-2*j)*step*.58;
         const n=Math.min(rows,glyphs.length-j*rows),y0=(h-n*step)/2;
         for(let i=0;i<n;i++){
           const k=j*rows+i,glyph=glyphs[k],start=offsets[k];
           // indexOf and lengths are UTF-16. Compare the whole cell range
           // instead of mixing string offsets with visible-cell indices.
           const accent=focus>=0&&start<focus+l.focus.length&&start+glyph.length>focus;
           c.font=LiveLyrics.font(800,step*(.90-LiveLyrics.state.spacing*.006),serif);
           c.fillStyle=accent?(LiveLyrics.state.accent||'#ffda92'):(LiveLyrics.state.text||'#fff9f3');
           c.shadowBlur=step*.113;c.shadowColor='#090822ef';
           c.fillText(glyph,x,y0+(i+.51)*step,latin?w-26:step)
         }
         c.shadowBlur=0;
         const cx=x+step*.56;
         if(!latin){
           c.beginPath();c.moveTo(cx,y0-21);c.lineTo(cx,y0+n*step+21);c.stroke();
           c.save();c.translate(cx,y0-38);c.rotate(PI*.25);
           c.fillStyle='#ffe3bf';c.fillRect(-7,-7,14,14);c.restore()
         }
       }
     });
     const safe=resolveSafeBillboard('columnText',a,l);
     if(!safe){o.visible=false;return}
     o.visible=true;
     o.position.set(safe.x,safe.baseY+.04*l.u*safe.size,-safe.depth).applyQuaternion(lens.quaternion);
     o.position.y+=a.y;o.quaternion.copy(lens.quaternion);o.rotateY(safe.side*.19);
     o.scale.set(safe.w,safe.h,1);o.material.opacity=alpha*.93
   }
 }
 const layouts={floor,halo,columnText};
 return (a,t,look)=>{
   atmosphere(a,t,look);
   ink.visible=!!(look?.spatial&&spatialLetters.has(look.type)&&look.active&&look.line&&look.alpha>.001);
   if(!ink.visible)return;
   if(!layers.has(look.type)){
     const group=new T.Group();ink.add(group);
     layers.set(look.type,{group,pose:layouts[look.type](group)})
   }
   for(const [id,entry] of layers)entry.group.visible=id===look.type;
   layers.get(look.type).pose(a,t,look,look.alpha*smooth(.28,.01,look.mixing))
 }
}

// Coordinates were measured on the finished downstage decks. Each double-port
// fitting has one shared transform for the mouth, illumination and particles.
const downstagePorts={
 lumen:    [[1.48,-.002,.19],[3.34,-.002,1.32]],
 aurora:   [[1.52,-.0065,.20],[3.26,-.0065,1.08]],
 glacier:  [[1.54,0,.24],[3.28,0,1.08]],
 foundry:  [[1.52,0,.16],[3.16,0,1.04]],
 vermilion:[[1.48,0,.20],[3.22,0,1.08]],
 celestia: [[1.52,0,.20],[3.26,0,1.06]],
 tidal:    [[1.34,.002,.22],[2.69,-.238,-.44]],
 // Keep the festival wedges clear and leave space at the apron for the
 // house footlights. Smaller sets use one pair, outside the singer's lane.
 shore:    [[1.48,-.006,.20],[2.88,-.006,.77]],
 kagura:   [[1.48,-.0015,.20],[2.94,-.0015,.79]],
 abyss:    [[1.56,-.0005,.20],[3.22,-.0005,1]],
 nocturne: [[1.58,0,.22]],
 philharmonic:[[1.56,-.0045,.33]],
 pocket:   [[1.78,-.058,.22]], // vinyl surface, below the raised centre label
 noel:     [[1.52,0,.22],[3.10,0,.96]]
};
function stageBurstSeconds(kind,show){
 if(kind==='spark')return clamp(8*Math.max(.26,track.beat||.5),2.6,3.8);
 if(kind==='cryo')return 1.24;
 if(kind==='fire')return 2.4;
 if(kind!=='confetti')return 0;
 const requested=Number(show?.dropSeconds);
 return Number.isFinite(requested)&&requested>=4&&requested<=12?requested:8
}
const stageBursts=['spark','cryo','confetti','fire'];
const launched=(kind,v)=>kind==='fire'?['fan','chase','double'].includes(v):v==='on';
// A recorded pass may contain hundreds of fader samples for a single shot.
// Resolve those once, using the recorded Cue sheet rather than today's plan.
const recordedBurstShots=new WeakMap();
function burstShots(take){
 if(!take)return plan;
 if(!recordedBurstShots.has(take)){
   const rows=[];
   for(const e of take.events){
     const shot=take.data[e.cue];
     if(!shot?.cueEdit?.show)continue;
     if(rows.at(-1)?.start===shot.start)rows.pop();
     rows.push(shot)
   }
   recordedBurstShots.set(take,rows)
 }
 return recordedBurstShots.get(take)
}
// One-shots keep their original age across cuts. A subsequent off or a new
// trigger supersedes the previous launch. No simulation state survives seeking.
function carryBursts(shot,t,manual){
 if(!manual||!shot||t-shot.start>=12)return manual;
 const replay=session.play;
 const rows=burstShots(replay?.take),delta=replay?.delta||0;
 let carry;
 for(const kind of stageBursts){
   if(manual[kind]!=null||shot.cueEdit?.show?.[kind]!=null)continue;
   if(t-shot.start>=(kind==='confetti'?12:stageBurstSeconds(kind)))continue;
   const prev=rows.findLast(s=>s.start+delta<shot.start&&s.cueEdit?.show?.[kind]!=null);
   const value=prev?.cueEdit.show[kind],span=stageBurstSeconds(kind,prev?.cueEdit.show);
   if(!launched(kind,value)||t>=prev.start+delta+span)continue;
   carry??={...manual};
   carry[kind]=value;carry[kind+'Start']=prev.start+delta;
   if(kind==='confetti')carry.dropSeconds=span
 }
 return carry||manual
}
// A cue list belongs to the music, not the camera. Rendering arbitrary preview
// times or reversing a seek produces the same launches and the same particles.
function effectScore(plan,bank){
 const beat=Math.max(.26,track.beat||.5),bar=beat*(track.audio.timeSignature==='3/4'?3:4),events=[];
 if(quickTweaks.lessFx||!opts.fx||track.world.scene==='studio'||['minimal','studio'].includes(plan.style))return events;
 const parts=sourceShots?.parts||track.meta.sections||[];
 const choruses=parts.filter(p=>p.label==='chorus');
 const slow=['ballad','cinema'].includes(plan.style);
 const strong=['rock','fast'].includes(plan.style)||track.audio.visualPace==='fast';
 const zero=track.zero||0,down=t=>zero+Math.round((t-zero)/beat)*beat;
 const colourLocks=plan.events.filter(e=>['iceLattice','emeraldBlades'].includes(e.effect));
 function add(kind,start,stop,ignite=false){
   const rain=kind==='confetti';
   if(!rain&&!bank)return;
   // A pair of ports shares the same mounting. Alternate products on
   // musical boundaries instead of overlapping two plumes in one bore.
   const tail=ignite==='double'?clamp(beat*2,.68,1.16):ignite==='chase'?.72:0;
   const burst=1.2+tail;
   const igniteHere=ignite&&start+burst<=stop&&!colourLocks.some(lock=>lock.start<start+burst&&lock.end>start);
   let end=Math.min(stop,start+(rain?12:Math.max(stageBurstSeconds(kind),igniteHere?burst:0)));
   // Metal sparks stay warm. Paper and vapour take the real wash below.
   if(kind==='spark')for(const e of colourLocks){
     if(e.start>=end||e.end<=start)continue;
     if(e.start<=start)return;
     end=e.start
   }
   if(end-start<(rain?4:kind==='spark'?2:1))return;
   if(events.some(e=>e.kind===kind&&Math.abs(e.start-start)<5||
     !rain&&e.kind!=='confetti'&&e.start<end+.15&&e.end+.15>start))return;
   const e={kind,start,end};
   if(igniteHere){e.ignite=true;e.pattern=ignite}
   events.push(e);
   return true
 }
 for(const p of parts){
   const chorus=p.label==='chorus',last=p===choruses.at(-1);
   if(!chorus&&!['interlude','solo','rap'].includes(p.label))continue;
   const energy=p.energy??0,span=p.end-p.start;
   if(span<2.5||energy<(chorus?(strong?.34:.4):.54))continue;
   if(slow&&(!last||energy<.55))continue;
   const start=Math.max(0,down(p.start)),hot=!slow&&energy>=(strong?.49:.60);
   let jet=!slow&&(!chorus||hot&&(last||p.index%2===1));
   // A rounded downbeat can land on the last fraction of the previous
   // laser phrase. Use a short coloured jet if warm sparks would clash.
   const ignite=chorus&&hot&&['concert','rock','fast'].includes(plan.style)&&bank?.length>1&&
     LiveStageDefaults.lighting.automaticLaserVenues.includes(track.world.scene);
   const fire=ignite&&(last?'double':(track.world.seed^choruses.indexOf(p))&1?'chase':'fan');
   if(!add(jet?'cryo':'spark',start,p.end,fire)&&!jet&&hot)jet=!!add('cryo',start,p.end,fire);
   // Echo the first attack on the next phrase, or sooner on a short hook.
   // A musical freeze takes priority over the secondary jet.
   if(hot&&bank){
     for(const e of plan.events)if(e.effect==='strobeFreeze'&&e.start>=p.start&&e.start<p.end)
       add('cryo',e.start,p.end);
     if(chorus||span>=8*bar){
       const reply=jet?'spark':'cryo';
       const bars=span>=4*bar+stageBurstSeconds(reply)?4:2;
       for(let at=start+bars*bar;at<p.end;at+=2*bar)if(add(reply,at,p.end))break
     }
   }
   if(last&&span>5){
     // Short refrains need four seconds for the fall and fade before the coda.
     const bars=Math.min(Math.round(.5*span/bar),Math.floor((p.end-start-4)/bar));
     add('confetti',start+Math.max(0,bars)*bar,p.end)
   }
 }
 return events.sort((a,b)=>a.start-b.start)
}

// Create each atmospheric rig once, on first use. Stage disposal takes the meshes,
// materials and textures with the venue. None of the simulations uses frame deltas.
function stageWeather(root,prepare){
 const tint=new T.Color(),gain={value:0},time={value:0},tone={value:tint};
 const stageGel={value:new T.Color()};
 const looks=Object.create(null);
 function mesh(parent,geometry,vertexShader,fragmentShader,uniforms,order){
   const mat=new T.ShaderMaterial({
     uniforms:{gain,time,tone,stageGel,...uniforms},vertexShader,fragmentShader,
     transparent:true,side:T.DoubleSide,depthWrite:false
   });
   mat.forceSinglePass=true;
   const o=new T.Mesh(geometry,mat);o.renderOrder=order;parent.add(o);return o
 }
 const card='varying vec2 st; void main(){ st=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }';
 const afterglow={value:0};
 let noise;
 function noiseMap(){
   if(noise)return noise;
   // Repeating noise is sampled in the local coordinates of each slice of haze.
   const n=128,seed=dice(world.seed^0xa992c1);
   const field=new T.DataTexture(Uint8Array.from({length:n*n},()=>seed()*256),n,n,T.RedFormat);
   field.wrapS=field.wrapT=T.RepeatWrapping;
   field.magFilter=field.minFilter=T.LinearFilter;
   field.needsUpdate=true;reusable.push(field);
   return noise=field
 }
 function mist(group){
   const field=noiseMap();
   const fragment=[
    'uniform float time,gain,plane,afterglow;uniform vec3 tone;uniform sampler2D field; varying vec2 st;',
    'float noise(vec2 p){return texture2D(field,p/128.).r;}',
    'void main(){',
    'vec2 p=st*vec2(12.,2.2)+vec2(22.4*plane-.38*time,plane*3.+.082*time);',
    'p.y+=.48*noise(p*.68+time*.04);',
    'float s=.54*noise(p)+.27*noise(p*2.6+.78)+.134*noise(p*5.5-time*.12)+.056*noise(p*17.);',
    'float edge=min(st.x,1.-st.x);',
    'float density=smoothstep(0.,.22,edge)*smoothstep(0.,.16,st.y)*(1.-smoothstep(.17,1.,st.y));',
    'density*=smoothstep(.18,.88,s-.32*st.y+.18);',
    'vec3 fog=mix(tone,vec3(.78,.84,.94),(.06+.69*s)*(1.-.96*afterglow));',
    'gl_FragColor=vec4(fog,.58*density*gain);}'
   ].join('\n');
   for(const [i,z] of [-2.8,-1.12,.44].entries()){
     const o=mesh(group,new T.PlaneGeometry(19-i*2,1),card,fragment,{plane:{value:i+1},field:{value:field},afterglow},i===2?10:6);
     const h=[1.61,1.07,.38][i];o.position.set(0,h*.45,z);o.scale.y=h;
   }
 }
 // One instanced draw per material, independent of fixture and particle count.
 // Positions come from stage coordinates. Only the quad's outline faces the lens.
 function cards(parent,count,seed,vertex,fragment,uniforms,order,ports){
   const random=dice(world.seed^seed),sheet=new T.PlaneGeometry(),g=new T.InstancedBufferGeometry();
   g.setIndex(sheet.index);g.setAttribute('position',sheet.attributes.position);
   g.instanceCount=count;
   g.setAttribute('birth',new T.InstancedBufferAttribute(Float32Array.from({length:count*4},()=>random()),4));
   if(ports)g.setAttribute('port',new T.InstancedBufferAttribute(Float32Array.from(ports.flat()),3,false,count/ports.length));
   const obj=mesh(parent,g,
     `attribute vec4 birth;uniform float time;varying vec2 st;varying float fade;
      ${ports?'attribute vec3 port;':''}
      ${vertex}`,
     `varying vec2 st;varying float fade;\n${fragment}`,uniforms,order);
   obj.frustumCulled=false;
   return obj
 }
 const lite=params.has('lite');
 // Noise is periodic and advected rather than regenerated with every frame.
 const vapour=`uniform sampler2D field;
   float f(vec2 p){return texture2D(field,p/128.).r;}
   float density(vec2 p){
     float warp=f(p*.62+time*.23);
     p+=vec2(warp,-warp)*1.7;
     return .5*f(p)+.3*f(p*2.4-time*.07)+.14*f(p*5.5)+.06*f(p*12.);
   }`;
 function buildEffects(group,bank){
   const amount={value:0},airTint={value:new T.Color()},dustLevel={value:0};
   const field={value:noiseMap()},head={value:V()};
   const daylight={value:+(world.scene==='lumen')};
   // A few metres of shallow, overlapping curls; the upper limit is 60 cm.
   const ground=cards(group,lite?34:68,3321,`
     uniform float amount;varying vec2 offset;
     void main(){
       float phase=birth.w*28.+time*.49;
       float x=10.*(birth.x-.5)+.57*sin(phase*.6);
       float z=3.2*birth.y-1.93+.32*cos(phase*.37);
       float h=.19+.31*birth.z+.05*sin(phase);
       vec3 right=vec3(viewMatrix[0].x,0.,viewMatrix[2].x);
       vec3 p=vec3(x,.05+h*(position.y+.5),z)+right*position.x*(1.5+birth.w*1.4);
       st=position.xy*2.;offset=birth.xy*87.;
       fade=amount*(1.-smoothstep(3.6,5.6,abs(x)))*(.76+.24*cos(phase*.7));
       gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
     }`,`
     uniform float time,daylight;uniform vec3 airTint;varying vec2 offset;
     ${vapour}
     void main(){
       float d=dot(st,st);
       if(d>1.)discard;
       float n=density(st*vec2(5.3,1.7)+offset-vec2(time*.47,time*.12));
       float a=smoothstep(.12,.91,n-.19*st.y)*(1.-smoothstep(.04,1.,d));
       // Backlit vapour on pale resin needs a shaded underside as well
       // as a luminous curling edge to separate it from the floor.
       vec3 shade=mix(vec3(.035,.07,.12),airTint,.16);
       vec3 lit=mix(shade,mix(airTint,vec3(1.42),.74),smoothstep(.34,.82,n+.09*st.y));
       gl_FragColor=vec4(mix(airTint*(.74+n*.55),lit,daylight),a*fade);
     }`,{field,amount,airTint,daylight},8);
   // Sparse out-of-focus motes in the pit. Reject the projected singer and
   // centre title area, including when the lens uses an off-centre projection.
   const dust=cards(group,lite?86:196,8077,`
     uniform float dustLevel;uniform vec3 head;
     void main(){
       float phase=time*(.22+.27*birth.w)+birth.y*65.;
       vec3 p=vec3((birth.x-.5)*15.+.56*sin(phase),3.8*birth.y+.35*cos(phase*.75),1.65+8.4*birth.z);
       vec4 q=modelViewMatrix*vec4(p,1.);
       float depth=-q.z;
       vec4 clip=projectionMatrix*q;
       vec2 uv=clip.xy/max(.01,clip.w);
       float border=smoothstep(.39,.86,max(abs(uv.x),abs(uv.y)));
       vec2 delta=(uv-head.xy)*vec2(1.78,1.);
       border*=smoothstep(head.z+.09,head.z+.29,length(delta));
       float size=mix(.023,.067,birth.w)*(1.-.33*smoothstep(.7,6.,depth));
       fade=dustLevel*border*smoothstep(.6,1.8,depth)*(1.-smoothstep(5.,12.,depth))*(.84+.16*sin(phase));
       st=position.xy*2.;
       clip.xy+=st*vec2(.5625,1.)*size*clip.w;
       gl_Position=clip;
     }`,`
     uniform vec3 airTint;
     void main(){
       float r=dot(st,st);
       float core=1.-smoothstep(.12,.65,r);
       float rim=1.-smoothstep(.01,.13,abs(r-.38));
       gl_FragColor=vec4(mix(airTint,vec3(1.),.41),fade*(.64*core+.26*rim+.31*exp(-r*3.)));
     }`,{dustLevel,airTint,head},10);
   dust.material.blending=T.AdditiveBlending;
   const jet=bank&&launchers(group,bank,field);
   return (a,t,c,s,automatic,manual)=>{
     const ld=c.ld,ice=ld.effect==='iceLattice',green=ld.effect==='emeraldBlades';
     const section=c.choreo.mode;
     const level=automatic?(c.fx===2?1:.62)*(section==='outro'?c.choreo.tailFade:1):0;
     const fog=(ice?.39:green?.32:section==='chorus'?.26:.16)*level;
     s.fog=amount.value=(manual?.fog==='off'?0:manual?.fog==='on'?.36:fog)*(daylight.value?1.98:1);
     s.dust=dustLevel.value=manual?.dust==='off'?0:manual?.dust==='on'?.72:(ice||green?.33:.55)*level;
     ground.visible=amount.value>.001;dust.visible=dustLevel.value>.001;
     airTint.value.setRGB(...blend(blend(ld.left,ld.right,.48),[.8,.84,.98],.33));
     if(ice)airTint.value.setRGB(.36,.69,.94);
     if(green)airTint.value.setRGB(.17,.52,.54);
     head.value.set(0,1.61,0).project(lens);
     head.value.z=a.emptyStage?0:.63/a.h;
     jet?.(s,t,automatic&&manual?.fire!=='off'&&!manual?.spark&&!manual?.cryo&&!quickTweaks.steady&&!quickTweaks.moreSinger&&!ice&&!green)
   }
 }
 function launchers(group,bank,field){
   const ports=bank.flatMap(([x,y,z])=>[[-x,y,z],[x,y,z]]);
   const age={value:0},length={value:0},blast={value:0},spill={value:0},cold={value:0};
   // Flush steel housings with recessed dark bores. Neither the base nor
   // the plume origin follows the camera, and the LED flare stays on deck.
   const section=[[.109,0],[.109,.024],[.099,.034],[.087,.035],[.082,.084],[.071,.093],[.049,.093],[.047,.054],[0,.054]];
   const housing=new T.InstancedMesh(new T.LatheGeometry(section.map(p=>new T.Vector2(...p)),24),
     new T.ShaderMaterial({uniforms:{spill,cold,metal:{value:new T.Color(LiveLighting.dressed(world.scene).trim)}},vertexShader:`
       varying vec3 n;varying float r,h;
       void main(){
         n=normal;h=position.y;r=length(position.xz);
         gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
       }`,fragmentShader:`
       uniform float spill,cold;uniform vec3 metal;varying vec3 n;varying float r,h;
       void main(){
         float edge=.19+.63*max(0.,dot(n,normalize(vec3(.31,.8,.41))));
         vec3 steel=(metal*.8+.05)*edge;
         if(r<.049)steel=.01+spill*vec3(2.5,1.3,.36)+cold*vec3(.5,.93,1.);
         else if(h<.026||h>.037&&h<.082)steel*=.35;
         gl_FragColor=vec4(steel,1.);
       }`}),ports.length);
   for(const [i,p] of ports.entries())housing.setMatrixAt(i,new T.Matrix4().makeTranslation(...p));
   group.add(housing);
   const pool=cards(group,ports.length,1637,`
     void main(){
       vec3 p=port+vec3(position.x*1.64,.006,position.y*1.64);
       st=position.xy*2.;fade=1.;
       gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
     }`,`
     uniform float spill,cold;
     void main(){
       float d=dot(st,st);
       vec3 hue=spill*vec3(1.,.42,.085)+cold*vec3(.45,.72,1.);
       gl_FragColor=vec4(hue,.92*exp(-d*13.)+.24*exp(-d*4.6));
     }`,{spill,cold},5,ports);
   pool.material.blending=T.AdditiveBlending;
   // Combustion at the existing ports. The inner pair strikes first, then
   // the two wings open out. Advection and the closing valve use song time.
   const ignition={value:0},pattern={value:0},second={value:0};
   const flame=cards(group,ports.length,4321,`
     uniform float ignition,pattern,second;
     varying vec3 wind;
     void main(){
       float wing=step(2.,abs(port.x));
       float delay=.13*wing;
       if(pattern==1.)delay=port.x<0.?.24*(1.-wing):.24*(2.+wing);
       if(pattern==2.&&ignition>=second)delay=second+.12*(1.-wing);
       float age=max(0.,ignition-delay);
       float top=(2.9+wing*1.08+.17*birth.w)*(1.-exp(-13.*age));
       float bottom=min(top,max(0.,age-.42-wing*.08)*6.5);
       float h=mix(bottom,top,position.y+.5);
       vec3 right=vec3(viewMatrix[0].x,0.,viewMatrix[2].x);
       vec3 p=port+vec3(sign(port.x)*h*(.065+.12*wing),h+.093,0.)+right*position.x*1.82;
       st=vec2(position.x*2.,h/max(.001,top));
       wind=vec3(37.*birth.z,age*12.-h*2.2,h-bottom);
       fade=smoothstep(0.,.065,age)*(1.-smoothstep(.45,1.01,age));
       gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
     }`,`
     uniform float time;
     varying vec3 wind;
     ${vapour}
     void main(){
       float y=st.y;
       vec2 uv=vec2(st.x*2.6,0.)+wind.xy;
       float n=density(uv);
       float x=st.x+.44*y*(f(uv*.58)-.5);
       float width=.055+.36*smoothstep(0.,.34,y);
       float heat=1.-abs(x)/width-y*y*1.28+(n-.5)*(1.+2.*y);
       float a=smoothstep(-.42,.12,heat)*(1.-smoothstep(.76,1.,y));
       vec3 c=mix(vec3(1.24,.095,.008),vec3(1.65,.58,.043),smoothstep(-.3,.45,heat));
       c=mix(c,vec3(1.85,1.47,.74),smoothstep(.31,.86,heat));
       float glow=exp(-x*x*5.5)*(.48+.5*n)*(1.-y);
       float base=smoothstep(.0,.024+.67*smoothstep(.0,.27,y),wind.z*(.61+n));
       gl_FragColor=vec4(c*a+vec3(.94,.23,.026)*glow,fade*base*(1.-smoothstep(.78,1.,abs(st.x))));
     }`,{ignition,pattern,second,field},8,ports);
   flame.material.blending=T.AdditiveBlending;
   const sparks=cards(group,ports.length*(lite?400:864),77053,`
     uniform float age,windowS,spill;varying float heat;
     void main(){
       float birthTime=birth.x*windowS;
       float dt=age-birthTime;
       float speed=mix(3.6,8.72,pow(birth.y,.46));
       float angle=birth.z*6.283185;
       vec2 drift=vec2(cos(angle),sin(angle))*(.04+.53*birth.w);
       float y=dt*(speed-4.905*dt);
       vec3 p=port+vec3(drift.x*dt,.093+y,drift.y*dt);
       vec3 v=vec3(drift.x,speed-9.81*dt,drift.y);
       vec4 q=modelViewMatrix*vec4(p,1.);
       vec3 speedEye=mat3(modelViewMatrix)*v;
       vec2 axis=normalize(speedEye.xy+vec2(.0001));
       float width=max(.017,-q.z*.0033/projectionMatrix[1][1]);
       q.xy+=axis*position.y*(.029+.02*length(speedEye.xy))+vec2(-axis.y,axis.x)*position.x*width*2.;
       heat=1.-smoothstep(.33,1.83,dt);
       fade=step(0.,dt)*smoothstep(.0,.036,y)*smoothstep(0.,.24,spill)*(.41+.59*heat)*(.74+.26*sin(birth.w*16.+time*23.));
       st=position.xy*2.;
       gl_Position=projectionMatrix*q;
     }`,`
     varying float heat;
     void main(){
       float d=st.x*st.x;
       float core=exp(-d*15.);
       float a=fade*(1.-smoothstep(.19,1.,abs(st.y)));
       vec3 gold=mix(vec3(1.,.29,.045),vec3(1.,.84,.38),core*heat);
       gl_FragColor=vec4(gold*(1.+.67*core),a*(.36*exp(-d*3.)+.87*core));
     }`,{age,windowS:length,spill},8,ports);
   sparks.material.blending=T.AdditiveBlending;
   // The continuous core joins the moving vapour to the bore, even at low
   // particle counts. Cut the flow from the bottom when the valve closes.
   const stream=cards(group,ports.length,2632,`
     uniform float blast;
     void main(){
       float top=3.93*(1.-exp(-5.8*blast)),base=min(top,17.*max(0.,blast-.54));
       float h=mix(base,top,position.y+.5);
       vec3 right=vec3(viewMatrix[0].x,0.,viewMatrix[2].x);
       vec3 p=port+vec3(0.,h+.093,0.)+right*position.x*1.45;
       st=vec2(position.x*2.,h);
       fade=1.-smoothstep(.24,.50,h/max(.01,top)*.4);
       gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
     }`,`
     uniform float time,blast;uniform vec3 stageGel;
     ${vapour}
     void main(){
       float width=.113+.17*st.y;
       float d=abs(st.x)/width;
       if(d>1.24)discard;
       float n=density(vec2(st.x*11.,st.y*3.3-21.*blast));
       float a=1.-smoothstep(.04,1.,d-.51*(n-.47));
       gl_FragColor=vec4(stageGel*vec3(.85,.96,1.14)*(.69+.67*n),fade*a*(1.-smoothstep(.80,3.7,st.y)));
     }`,{blast,field},8,ports);
   const cryo=cards(group,ports.length*(lite?26:46),4383,`
     uniform float blast;varying vec2 offset;varying float rim;
     void main(){
       float dt=blast-birth.x*.54;
       float h=1.-exp(-max(0.,dt)*5.8);
       float spread=.065+.58*h*h+.42*max(dt,0.);
       float phase=birth.z*6.283+dt;
       vec2 drift=vec2(sin(phase),cos(phase))*(.03+.44*birth.y*h*h);
       float y=(3.61+.91*birth.w)*h;
       vec3 p=port+vec3(drift.x,.093+y,drift.y);
       vec4 q=modelViewMatrix*vec4(p,1.);
       st=position.xy*2.;
       q.xy+=st*vec2(spread,.15+.81*spread);
       offset=birth.yw*73.;
       rim=birth.w;
       // Forty puffs share the head of the plume. Each stays thin there, or
       // they add up to one flat blot over the screen behind.
       fade=step(0.,dt)*(1.-smoothstep(.20,.62,dt))*mix(.95,.17,h*h);
       gl_Position=projectionMatrix*q;
     }`,`
     uniform float time;uniform vec3 stageGel;varying vec2 offset;varying float rim;
     ${vapour}
     void main(){
       float d=dot(st,st);
       if(d>1.||fade<=0.)discard;
       float n=density(st*3.+offset-vec2(.44,2.6)*time);
       float edge=(1.-smoothstep(.04,1.,d))*smoothstep(.2,.81,n);
       // White vapour, lit from below by the gel and grey where it folds.
       float lit=clamp(.30*rim+.62*n-.26*st.y,0.,1.);
       vec3 steam=mix(mix(stageGel,vec3(dot(stageGel,vec3(.3,.5,.2))),.25)*.38,mix(stageGel,vec3(1.),.52)*1.12,lit);
       gl_FragColor=vec4(steam,fade*edge);
     }`,{blast,field},8,ports);
   return (s,t,allowIgnition)=>{
     const fire=s.spark,jet=s.cryo,hit=fire||jet;
     // A manual gesture owns the ports for its duration, across camera
     // cuts and seeks. Double hits count beats, the chase travels left to right.
     const pulse=s.fire,ignite=pulse||allowIgnition&&hit?.ignite;
     const mode=(pulse||hit)?.pattern;
     pattern.value=mode==='chase'?1:mode==='double'?2:0;
     second.value=clamp((track.beat||.5)*2,.68,1.16);
     ignition.value=ignite?t-(pulse||hit).start:0;
     const tail=pattern.value===2?second.value:pattern.value===1?.72:0;
     flame.visible=!!ignite&&ignition.value<1.2+tail;
     sparks.visible=!!fire;stream.visible=cryo.visible=!!jet&&!ignite;pool.visible=!!(fire||jet||pulse);
     age.value=fire?t-fire.start:0;length.value=fire?fire.end-fire.start-.96:0;
     blast.value=jet?t-jet.start:0;
     spill.value=fire?smooth(0,.06,age.value)*smooth(0,1.61,fire.end-t):0;
     if(ignite)spill.value+=1.6*smooth(0,.055,ignition.value)*smooth(1.12+tail,.39+tail,ignition.value);
     cold.value=jet&&!ignite?smooth(0,.04,blast.value)*smooth(0,.76,jet.end-t):0
   }
 }
 function confetti(group){
   const rand=dice(world.seed^42379),n=lite?320:860;
   const geo=new T.InstancedBufferGeometry(),sheet=new T.PlaneGeometry();
   geo.setIndex(sheet.index);geo.setAttribute('position',sheet.attributes.position);
   const bits=new Float32Array(n*4);
   for(let k=0;k<bits.length;k++)bits[k]=rand();
   geo.setAttribute('birth',new T.InstancedBufferAttribute(bits,4));geo.instanceCount=n;
   const age={value:0};
   const vert=[
    'uniform float time,age; attribute vec4 birth; varying vec2 st; varying float fade,kind;',
    'void main(){',
    'float phase=time*(1.2+birth.z)+birth.x*54.;',
    'float x=birth.x*15.-7.5+.63*sin(phase)+.34*sin(phase*.32);',
    'float y=mod(7.4*birth.y-age*(.65+.74*birth.w),7.4)+max(0.,4.94-age*2.32);',
    'float z=4.4*birth.z-2.56+.31*sin(phase*.8);',
    'vec4 p=modelViewMatrix*vec4(x,y,z,1.);',
    'vec2 axis=vec2(sin(phase),cos(phase));',
    'float tilt=sin(phase*(1.7+birth.w));',
    'float scale=.067+.076*birth.y;',
    'p.xy+=mat2(axis,-axis.y,axis.x)*vec2(position.x*.49*tilt,position.y)*scale;',
    'p.z+=position.x*scale*.47*cos(phase*(1.7+birth.w));',
    'fade=smoothstep(.7,2.7,-p.z)*smoothstep(.01,.28,y)*(.74+.26*tilt*tilt);',
    'kind=birth.w;st=position.xy;',
    'gl_Position=projectionMatrix*p;}'
   ].join('\n');
   const frag=[
    'uniform vec3 tone,stageGel;uniform float gain;varying vec2 st;varying float fade,kind;',
    'void main(){vec3 color=kind>.72?vec3(1.03,1.08,1.18):kind>.41?vec3(1.19,.77,.22):mix(tone,vec3(1.),.22);',
    'gl_FragColor=vec4(stageGel*color,gain*fade*(1.-smoothstep(.36,.5,max(abs(st.x),abs(st.y)))));}'
   ].join('\n');
   const opacity={value:0},paperTint=new T.Color();
   const obj=mesh(group,geo,vert,frag,{age,gain:opacity,tone:{value:paperTint}},7);
   obj.frustumCulled=false; // The shader carries the final stage coordinates.
   return (t,rain,ld)=>{
     age.value=rain?t-rain.start:t+2.6;
     if(rain)paperTint.setRGB(...blend(ld.left,ld.right,.2));
     else paperTint.copy(tint);
     opacity.value=rain?smooth(0,.47,age.value)*smooth(0,1.24,rain.end-t):gain.value
   }
 }
 let effects;
 const rigs={mist,confetti};
 function rig(build){
   const group=new T.Group();group.visible=false;root.add(group);
   return {group,pose:build(group)}
 }
 // Build the same rigs used on air, without firing a cue or advancing a
 // particle. Operator-only effects still allocate on their first use.
 if(prepare){
   effects=rig(group=>buildEffects(group,downstagePorts[world.scene]));
   looks.mist=rig(mist)
 }
 return (a,t,l)=>{
   if(!l)return;
   const cue=singerLighting.cue,ld=cue?.ld,dots=ld?.effect==='magentaOutro';
   if(ld?.effect==='emeraldBlades')stageGel.value.setRGB(.24,.98,.57);
   else if(ld?.effect==='iceLattice')stageGel.value.setRGB(.57,.89,1);
   else stageGel.value.setRGB(1,1,1);
   const bank=downstagePorts[world.scene];
   const armed=ld&&world.scene!=='studio'&&!quickTweaks.lessFx;
   const s=session.play?.shot||l.shot,arc=s.arc||{};
   const manual=armed?carryBursts(s,t,window.ProShow?.read(s,t)):null;
   const automatic=!!(armed&&!dots&&l.atmosphere&&l.atmosphere!=='off'&&!l.manualAir&&cue.fx&&
      ld.plan.style!=='minimal'&&scenery.userData.lampGains?.some(g=>g>0));
   // An operator launch has an absolute song time. Seeking, multiview and a
   // second camera pass must not retrigger it, even when it crosses a cut.
   const active=automatic||manual?.fog==='on'||manual?.dust==='on'||manual?.confetti==='on'||
     !!bank&&(manual?.spark==='on'||manual?.cryo==='on'||launched('fire',manual?.fire));
   if(active&&!effects)effects=rig(group=>buildEffects(group,bank));
   if(effects)effects.group.visible=!!active;
   let rain;
   if(active){
     if(effects.plan!==ld.plan){
       effects.plan=ld.plan;
       effects.events=effectScore(ld.plan,bank)
     }
     const sfx=cue.sfx={events:effects.events};
     if(automatic)for(const event of effects.events){
       if(t>=event.start&&t<event.end&&manual?.[event.kind]!=='off')sfx[event.kind]=event
     }
     if(manual)for(const kind of stageBursts){
       if(!launched(kind,manual[kind])||(!bank&&kind!=='confetti'))continue;
       if(kind==='fire'&&bank.length<2)continue;
       const start=manual[kind+'Start']??s.start,end=start+stageBurstSeconds(kind,manual);
       if(t>=start&&t<end){
         sfx[kind]={kind,start,end,manual:true};
         if(kind==='fire')sfx.fire.pattern=manual.fire
       }
     }
     rain=sfx.confetti;
     effects.pose(a,t,cue,sfx,automatic,manual)
   }
   // A live confetti drop can coexist with the current mist / beams. Keep
   // automatic rain's original timing and the separate continuous paper look.
   const air=dots?'mist':rain&&!rain.manual?'confetti':
     l.atmosphere==='confetti'&&manual?.confetti==='off'?'off':l.atmosphere||'off';
   afterglow.value=+dots;
   const secBounds=sectionBoundsFor(s);
   // Ramp stage atmosphere across the musical section, never popping on/off on individual camera cuts!
   time.value=t;
   const rise=l.manualAir?1:rain&&!rain.manual
     ?smooth(0,.47,t-rain.start)*smooth(0,1.24,rain.end-t)
     :smooth(-.1,1.15,t-secBounds.start)*smooth(-.1,1.15,secBounds.end-t);
   const strength=(.64+.32*(arc.strength??.74))*rise;
   lettering.cloud.visible=air!=='off';
   if(air==='dust'&&l.manualAir)airFX.mode.value=0;
   airFX.airGain.value=air==='off'?0:(air==='dust'?(l.manualAir?1.38:.94):.36)*rise;
   for(const id of Object.keys(rigs)){
     const visible=id===air||id==='confetti'&&!!rain;
     if(visible&&!looks[id])looks[id]=rig(rigs[id]);
     if(looks[id])looks[id].group.visible=visible
   }
   if(!Object.hasOwn(rigs,air)&&!rain)return;
   const colour=l.light==='warm'?[1,.66,.31]:l.light==='violet'?[.76,.52,1]:
     l.light==='blue'?[.33,.66,1]:l.light==='show'?[.41,.9,1]:blend(inkA,[.64,.79,1],.58);
   if(dots)tint.setRGB(.255,.008,.195);
   else if(automatic)tint.setRGB(...blend(ld.left,ld.right,.52));
   else tint.setRGB(...colour);
   gain.value=dots?ld.envelope*1.24:strength*(l.hasKey?.52:1)*(l.spatial?.82:1);
   if(looks.confetti?.group.visible)looks.confetti.pose(t,rain,ld)
 }
}
