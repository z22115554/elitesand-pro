'use strict';

// Build each shot in order, editing translated captions while the layer is selected.
module.exports = async function fleetPanels({ draw, click, set, translate }) {
  await click('audio');
  await set({ source: 'r4:0' });
  await click('style');
  const track=async (track,label,falloff,origin,list)=>draw('beat',label,0,960,540,0,0,origin,0,{track,falloff,hits:list.map(([at,power])=>({at,power}))});
  await track(1,'階段開關',9,0,[[.95,1],[1.35,1],[1.7,1],[2,1],[2.25,1]]);
  await track(2,'前奏節拍',11,0,[[.12,.6],[.95,.4],[1.35,.54],[1.7,.68],[2,.82],[2.25,.96],[2.5,.9],[2.85,.9],[3.2,.9]]);
  await track(3,'終曲節拍',13,4.5,[[0,1],[.62,.9],[1.12,.6],[1.52,.26],[1.92,.26],[2.32,.26],[2.72,.26],[3.12,.26],[3.52,.26],[3.92,.26],[4.32,.26],[4.72,.26]]);

  await draw('transition','水平退場',0,960,540,0,0,0,0,{span:.55,tail:.02});
  await draw('camera','開場',0,960,540,0,4.5,0,2,{zoom:1.014,boost:.05,levels:1,grow:.012,kick:24,stepKick:1.5,swell:16,swellAt:3.7,swellEnd:4.44});
  await draw('rectangle','海上夜色',1,960,540,0,4.5,0,0,{fill:'#040410',alpha:.95,fade:.2},2080,1240);
  await draw('iris','鏡頭開孔',1,960,560,.4,2.6,.4,0,{radius:400,curve:'back',overshoot:1.4,swayX:14,swayY:10,rateX:2.3,rateY:1.9,border:34,offset:10,edge:'#2b1a3a',band:20,ticks:70});
  await draw('rectangle','窗內天空',2,960,540,.4,2.6,0,0,{mode:'aperture',fill:'#3a8ae8',endColor:'#c8f0ff',stop:.55});
  await draw('godRays','薄雲光束',2,0,-60,.4,2.6,0,0,{relative:true,count:14,alpha:.18,spin:.3,length:900,spread:.4,blur:8});
  await draw('cloud','左雲',2,-190,-210,.4,2.6,0,0,{relative:true,driftX:12,scale:.6,alpha:.95});
  await draw('cloud','右雲',2,220,-120,.4,2.6,0,0,{relative:true,driftX:-9,scale:.42,alpha:.9});
  await draw('sea','遠浪',2,0,40,.4,2.6,0,0,{relative:true,useRadius:true,color:'#8fd6ff',shade:'#145ac8',shadeAlpha:.2,bottom:1180,amplitude:5,wavelength:130,speed:1.2,lineWidth:4,band:22});
  await draw('array','三排船隻',2,0,50,.4,2.6,0,0,{relative:true,useRadius:true,ratio:1.7,reverse:true,flip:true,start:.8,initial:1,grow:1.45,power:1.4,stagger:.065,popTime:.2,overshoot:2.2,phaseStep:1.7,rows:[{count:5,size:150,rowX:0,rowY:70},{count:8,size:92,rowX:20,rowY:22},{count:13,size:56,rowX:0,rowY:-6}]});

  await draw('sea','近浪',2,0,150,.4,2.6,0,0,{relative:true,useRadius:true,color:'#46a4f4',shade:'#003296',shadeAlpha:.24,bottom:1180,amplitude:9,wavelength:150,speed:1.8,lineWidth:5,band:30});
  await draw('word','驚嘆',1,960,540,.1,.5,.1,0,{text:'!',scale:2.4,color:'#ff3a4a',stroke:'#ffffff',span:.12});

  const rainbow=async (group,x,y,delay,end,origin)=>{
   await draw('rainbowBase','漸變底色',group,x,y,delay,end,origin,0,{});
   await draw('rainbowRays','扇形光芒',group,x,y,delay,end,origin,0,{rate:2.2});
   await draw('speed','放射速度線',group,x,y,delay,end,origin,0,{rate:2.2,frameRate:30,count:90,inner:520,alpha:.55,width:.7});
  };
  await rainbow(1,960,540,2.6,4.5,0);
  await draw('rectangle','漫畫底版',1,960,540,2.6,4.5,0,0,{fill:'#0a0028',alpha:.35},2080,1240);
  const panel=async (title,at,dx,dy,coords)=>{
   await draw('panel',title,1,960,540,Math.max(2.6,at),4.5,at,0,{span:.22,curve:'quint',fromX:dx,fromY:dy,border:22,inner:10,vertices:coords.map(([u,v])=>({u,v}))});
  };
  const sea=async (i,y,inside)=>{
   const [color,shade,shadeAlpha,amplitude,wavelength,speed,phase]=[['#8fd6ff','#145ac8',.2,10,230,1.1,1.7],['#46a4f4','#003296',.24,13,200,1.5,.6],['#1f74e0','#001464',.3,16,170,2,2.9]][i];
   await draw('sea',['遠處海面','近處海面','船頭浪花'][i],inside,960,y,inside===3?2.6:4.5,inside===3?4.5:0,0,0,{width:2120,bottom:1180,color,shade,shadeAlpha,amplitude,wavelength,speed,phase,lineWidth:7,band:46});
  };
  await panel('左格',2.5,-900,0,[[40,40],[760,40],[600,1040],[40,1040]]);
  await draw('rectangle','漸層天空',3,400,540,2.6,4.5,0,0,{mode:'gradient',fill:'#3a8ae8',endColor:'#c8f0ff'},800,1080);
  await draw('speed','聚焦大船',3,380,620,2.6,4.5,0,0,{frameRate:20,count:40,inner:300,alpha:.5,width:1});
  await sea(0,866,3);await sea(1,888,3);
  await draw('sprite','船首特寫',3,330,930,2.6,4.5,2.5,0,{icon:'ship',size:900,driftX:40,crew:2,tilt:-.05});
  await sea(2,944,3);
  await panel('右上格',2.85,0,-700,[[800,40],[1880,40],[1880,560],[716,560]]);
  await draw('focus','金光',4,1300,300,2.85,4.5,0,0,{palette:'gold',shiftX:-40,shiftY:-30,scaleX:1.045,scaleY:1.06});
  await draw('sprite','角色臉部',4,1330,320,2.85,4.5,2.85,0,{icon:'actor',pivot:'face',size:2300});
  await draw('word','反應字',4,1610,150,2.95,4.5,2.95,0,{text:'えっ!?',span:.12,scale:.7,angle:4.58366236,color:'#ffffff',stroke:'#1a0838'});
  await panel('右下格',3.2,1300,0,[[708,610],[1880,610],[1880,1040],[640,1040]]);
  await draw('rectangle','深色底',5,1250,830,3.2,4.5,0,0,{fill:'#12084a'},1300,460);
  await draw('speed','彩色速度線',5,1280,830,3.2,4.5,0,0,{frameRate:20,count:50,inner:260,alpha:.4,hueRate:300,lightness:70,width:1});
  await draw('label','顯示名稱',5,1290,760,3.2,4.5,3.2,0,{text:'{name}',font:'display',size:150,maxWidth:1000,color:'#ffffff',stroke:'#1a0838',lineWidth:30});
  await draw('label','歡迎標語',5,1290,930,3.2,4.5,3.2,0,{text:'艦隊，全員到齊！',font:'heavy',size:96,maxWidth:1000,color:'#ffe14a',stroke:'#1a0838',lineWidth:22});
  await translate(['THE FLEET HAS ARRIVED!','艦隊、全員集合！','함대, 전원 집합!','舰队，全员到齐！','¡LLEGÓ LA FLOTA!']);
  for(const [delay,origin,end] of [[2.6,2.5,2.85],[2.85,2.85,3.2],[3.2,3.2,3.55]])await draw('ring','分鏡衝擊波 '+origin,1,960,540,delay,end,origin,0,{grow:1400,life:.35,width:20});


  await draw('travel','掃場座標',1,960,540,3.7,4.5,3.7,0,{span:.74,curve:'smooth',fromX:2420,toX:-700,move:false});
  await draw('wave','大浪前端',6,0,0,3.7,4.5,0,0,{relative:true,angle:90,pivotDepth:2600,lift:260});
  await draw('rectangle','海水',6,1990,540,3.7,4.5,0,0,{fill:'#1f74e0',relative:true},3320,1280);
  await draw('array','船隊縱列',6,300,150,3.7,4.5,0,0,{relative:true,crew:1,flip:true,tilt:-.2,phaseStep:1,rows:[{count:1,size:330,rowX:0,rowY:0},{count:1,size:270,rowX:190,rowY:195},{count:1,size:330,rowX:0,rowY:390},{count:1,size:270,rowX:190,rowY:585},{count:1,size:330,rowX:0,rowY:780}]});
  await draw('streaks','白色拖線',6,380,30,3.7,4.5,0,0,{relative:true,count:22,seed:93,width:2400,height:1020,velocity:2600,length:260,lengthJitter:420,thickness:5,thicknessJitter:7,radius:6,color:'#ffffff',alpha:.25,alphaJitter:.4,clip:true,clipX:-50,clipY:-130,clipWidth:3320,clipHeight:1280});
  await draw('bubbles','水泡',6,-40,0,3.7,4.5,0,0,{relative:true,count:26,seed:91,height:1080,deltaX:-260,deltaY:0,rate:2.2,startRadius:24,endRadius:4,color:'#ffffff',alpha:.9});
  await draw('word','浪頭擬聲',0,960,540,3.7,4.5,3.7,0,{text:'ザッパーン!!',entry:'sweep',span:.74,fromPct:28,toPct:42,scale:1.5,big:3,depth:12,angle:-3.43774677,swing:.03,frequency:30,color:'#ffffff',stroke:'#0a3a9a'});
  const colors=['#8fe0ff','#7dff9a','#ff5a6a','#ffd21a','#ffd21a'];
  await draw('counter','累計人數',0,960,965,.8,2.6,.8,1,{target:'{viewers}',suffix:' 人',minimum:1,span:1.45,curve:'powerIn',power:1.6,scale:.78,perBeat:.06,bounce:.3,decay:9,angle:-1.718873385,color:'#ffffff',stroke:'#0a0420',steps:colors.map((color,i)=>({finish:i===4?'rainbow':'solid',color,stroke:'#0a0420'}))});
  await translate([{prefix:'×',suffix:''},{},{suffix:'명'},{},{prefix:'×',suffix:''}]);
  await draw('word','依人數升級',0,960,110,.95,2.6,.95,1,{text:'',entry:'onBeat',span:.12,scale:.7,perBeat:.09,angle:-2.29183118,swing:.02,frequency:22,build:true,steps:['船影…?','艦隊!?','激アツ!!','超激アツ!!','大艦隊!!!'].map((text,i)=>({text,finish:i===4?'rainbow':'solid',color:colors[i],stroke:i<2?'#0a1450':'#3a0010'}))});
  await draw('flash','拍點白光',0,960,540,.95,2.35,0,1,{onBeat:true,life:.1,alpha:.22});
  await draw('flash','分鏡閃光',0,960,540,2.5,2.64,2.5,0,{life:.14,alpha:.6});


  await draw('camera','尾奏運鏡',0,960,540,4.5,0,4.5,3,{zoom:1.014,boost:.045,drift:.005,jitter:2,kick:24,strength:1.15});
  await rainbow(7,500,400,4.5,0,4.5);
  await draw('godRays','逆光',7,500,380,4.5,0,4.5,0,{count:18,alpha:.2,spin:.4,length:2100,spread:.4,blur:16});
  await draw('fireworks','彩色煙火',7,960,540,4.5,0,4.5,0,{sparks:[[.4,1000,230,30],[.7,1700,250,200],[1.1,1300,170,300],[1.5,880,420,120],[1.9,1760,520,60],[2.3,1100,300,260],[2.8,1500,200,180],[3.3,920,260,330],[3.8,1650,380,90]].map(([at,x,y,hue])=>({at,x,y,hue}))});
  await draw('sprite','金錨',7,500,480,4.5,0,4.5,3,{icon:'anchor',size:1100,enter:'pop',start:.05,duration:.45,overshoot:1.5,pulse:.02,bob:8,bobRate:1.5,alpha:.95,shadow:'#ffe68c',shadowAlpha:.9,blur:60});
  await draw('travel','海水上升',7,960,540,4.5,0,4.6,0,{span:.6,curve:'quint',fromY:500});
  await sea(0,826,8);await sea(1,848,8);
  await draw('sprite','左船',8,1010,850,4.5,0,4.5,0,{icon:'ship',size:190,crew:1,phase:.5,flip:true});
  await draw('sprite','右船',8,1700,850,4.5,0,4.5,0,{icon:'ship',size:210,crew:1,phase:2.1,flip:true});
  await sea(2,878,8);
  await draw('fountain','金幣',7,960,540,4.5,0,4.5,0,{start:.2,stop:3.6,count:170});
  await draw('sprite','人物登場',7,500,975,4.5,0,4.5,3,{icon:'actor',size:1650,tilt:-.02,bob:6,bobRate:2.1,outline:'neon',enter:'slide',start:.12,duration:.36,fromX:-1000,fromY:0,pulse:.018,ghosts:4,ghostX:-90,ghostY:0,hueStep:70,ghostAlpha:.35});
  await draw('slam','標題星芒',7,1320,238.34,5.12,0,4.5,0,{start:.62,count:90});
  await draw('headline','彩虹標題',7,1320,238.34,5.12,0,5.12,3,{text:'大揪團來襲!!',palette:'rainbow',maxWidth:940,scale:.6,depth:12,big:2.6,angle:-1.718873385,pulse:.06,span:.18});
  await translate(['MEGA RAID!!','大レイド襲来!!','초대형 레이드!!','超大突袭!!','¡RAID MASIVA!']);
  await draw('plate','名字底板',7,1320,381.49,5.4,0,5.4,3,{width:880,height:104,color:'#1a0838',accent:'#ffe14a',thickness:6,span:.2,offsetX:60,angle:-1.718873385});
  await draw('label','帶隊者',7,1320,381.49,5.4,0,5.4,3,{text:'{name} 帶著',font:'heavy',size:56,maxWidth:800,color:'#ffffff',span:.2,offsetX:60,angle:-1.718873385});
  await translate(['{name} is raiding','{name} さんが','{name}님이','{name} 带着','{name} llega con']);
  await draw('ring','數字爆開',7,1320,614.62,5.62,6.02,4.5,0,{start:1.12,grow:1200,life:.4});
  await draw('counter','人數總計',7,1320,614.62,5.24,0,5.24,3,{target:'{viewers}',minimum:1,span:.38,curve:'powerOut',power:3,scale:2.24109589,maxWidth:900,padding:60,settle:.28,decay:9,pulse:.03,countingScale:.9,font:'dela',finish:'gold',angle:-2.29183118,depth:14,stroke:'#3a1400'});
  await draw('label','夥伴',7,1320,851.84,5.62,0,5.62,3,{text:'位夥伴來了!',kind:'ink',size:76,color:'#ffe14a',stroke:'#1a0838',offsetY:30,span:.2});
  await translate(['RAIDERS!','人でレイド!','명과 함께 왔어요!','位伙伴来了!','PERSONAS']);
  // Enter the full degrees. Even rounding after eight decimal places
  // changes rasterization of a thin edge on some frames.
  const degrees=radians=>radians*180/Math.PI;
  const badge={span:.18,big:3,pulse:.08,angle:degrees(.12),tilt:degrees(.04),frequency:4};
  await draw('seal','徽章外框',7,300,836,5.95,0,5.95,3,{...badge,part:'rim'});
  await draw('seal','徽章內容',7,300,836,5.95,0,5.95,3,{...badge,part:'letters',text:'RAID',finish:'rainbow',size:70});
  await draw('confetti','飄落紙花',0,960,540,4.5,0,4.5,0,{start:.05,seed:5,count:220,colors:'#ffe27a,#fff6c0,#ffffff,#ff5aa5,#ff5a8c'});
  for(const y of [92,988]) {
    await draw('ticker',y===92?'頂端跑馬燈':'底部跑馬燈',0,960,y,5.32,0,4.5,0,{text:'RAID ★ 大艦隊來襲 ★',reverse:y===92,start:.82,entryTime:.25,fromY:y===92?-180:180});
    await translate(['RAID ★ MEGA RAID ★','RAID ★ 大艦隊襲来 ★','RAID ★ 대함대 습격 ★','RAID ★ 大舰队来袭 ★','RAID ★ RAID MASIVA ★']);
  }
  await draw('led','燈泡框',0,960,540,4.5,0,4.5,0,{fade:.25});
  await draw('flash','標題閃光',0,960,540,5.12,5.22,4.5,0,{start:.62,life:.1,alpha:.32,color:'#fff6d0'});
  await draw('flash','結尾切場',0,960,540,4.5,4.66,4.5,0,{life:.16,alpha:.8});
};
