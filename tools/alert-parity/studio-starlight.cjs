'use strict';

// The ticket and its clipped star field move as one. The rim is drawn last.
module.exports = async function starlight({ draw }) {
  const marks=[.24,.61,1.02,1.78,2.55,3.3].map((at,i)=>({at,power:i<3?1:.5}));
  await draw('beat','星光脈搏',0,960,540,0,0,0,0,{falloff:6,hits:marks});
  await draw('transition','收合',0,960,540,0,0,0,0,{kind:'crt',span:.4,tail:.02});
  await draw('travel','星際名牌',0,960,540,0,0,0,0,{curve:'quint',span:.8,fromY:470});
  await draw('stars','散落星光',1,960,800,0,0,0,0,{count:60,spanX:1220,spanY:430,colors:'#ffd188,#fff4e8,#99edff',rate:.7});
  await draw('panel','切角票券',1,960,540,0,0,0,0,{vertices:[[465,701],[520,646],[1393,646],[1455,706],[1455,900],[1396,959],[520,959],[465,902]].map(([u,v])=>({u,v})),border:15,edge:'#231a3a',inner:7,color:'#f8dcad'});
  await draw('rectangle','午夜漸層',2,960,800,0,0,0,0,{mode:'gradient',fill:'#1d154b',endColor:'#201734'},1100,380);
  await draw('godRays','偏光',2,970,930,0,0,0,0,{count:13,spin:.2,blur:2,color:'#9a7efa',alpha:.16,spread:.3});
  await draw('stars','星屑',2,960,800,0,0,0,0,{alpha:.38,count:36,spanX:1090,spanY:350,colors:'#ffc389,#bcadff,#8ad8fe',rate:.95});
  await draw('array','左側星星',1,601,722,.25,0,.25,0,{icon:'xmas10_star',width:158,stagger:.1,popTime:.25,rows:[{count:3,size:48,rowX:0,rowY:0}],tilt:-.15});
  await draw('array','右側星星',1,1319,722,.25,0,.25,0,{icon:'xmas10_star',width:158,stagger:.1,popTime:.25,rows:[{count:3,size:48,rowX:0,rowY:0}],tilt:.15});
  await draw('sprite','星星徽記',1,960,637,.24,0,.24,1,{icon:'xmas10_star',size:148,enter:'pop',duration:.4,overshoot:1.8,pulse:.23,bob:4,bobRate:3,rock:.13,rockRate:4,outline:'singleEdge',edge:'#291435',outer:7});
  await draw('word','追隨者',1,960,819,.4,0,.4,1,{text:'{name}',font:'dela',size:111,maxWidth:725,color:'#ffdc88',stroke:'#452466',depth:8,span:.4,perBeat:.005});
  await draw('label','致謝文字',1,960,906,.66,0,.66,0,{text:'謝 謝 你 的 追 隨',color:'#afecff',font:'heavy',size:39,offsetY:24,span:.35});
  await draw('word','追隨狀態',1,960,734,.2,0,.2,0,{text:'NEW FOLLOWER',entry:'pop',size:42,scale:.87,color:'#ffcc6e',stroke:'#231139',depth:5,span:.35});
  await draw('ring','擴散光圈',1,960,800,0,0,0,1,{onBeat:true,radius:230,grow:660,flat:.42,tilt:0,width:8,alpha:.45,life:.55,color:'#ffdc84'});
};
