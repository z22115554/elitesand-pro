'use strict';

// Scope, comic panels, breaking wave and finale. Child coordinates use the frame origin.
module.exports = async function ocean({ add, stack, polygon, cues, click, keys, set }) {
  const title='Dela Gothic One';
  await add('shape','夜幕',{w:1920,h:1080,shape:'rect',border:0,color:'#070711',color2:'#070711',end:2.6});
  await add('text','警報',{text:'!',size:320,outline:30,stroke:'#ffffff',color:'#ff5461',delay:.07,end:.48,font:title},{enter:'slam',speed:2.6,shake:4},[[.08,{zoom:143}]]);
  await stack(['outline',{color:'#ffffff',amount:15,opacity:100}]);
  await add('frame','望遠鏡',{x:960,y:560,w:856,h:856,delay:.4,end:2.6},{enter:'bounce',speed:1.3},
    [[.4,{dx:10,dy:5,curve:'smooth'}],[.84,{dx:12,dy:0}],[1.4,{dx:-3,dy:-7}],[2.04,{dx:-14,dy:-8}],[2.55,{dx:-6,dy:0}]]);
  await add('rays','天光',{inside:1,x:434,y:434,w:868,h:868,delay:.45,multi:false,color:'#ffffff',opacity:75,count:14,softness:78,focusY:43,rate:.41});
  await add('clouds','西邊的雲',{inside:1,delay:.45,count:1,x:257,y:215,w:355,h:132,intensity:100},{},[[.45,{dx:-7}],[2.6,{dx:20}]]);
  await add('ocean','遠洋',{inside:1,delay:.45,count:1,x:434,y:673,w:869,h:453,color:'#daffff',color2:'#4dafff',intensity:77});
  const boat={inside:1,rows:1,order:'near',curveGrow:'linear',flipX:true};
  await add('fleet','遠方船隊',{...boat,count:13,grow:.9,x:434,y:450,w:694,h:65,delay:1.64});

  await add('text','逼近 · 信號',{text:'船影…?',size:121,outline:19,rim:3,depth:13,stroke:'#22052c',finish:'ice',delay:.95,end:2.6,y:125,angle:-2,spacing:3,font:title},
    {track:1,lettering:true,restart:true,enter:'slam',speed:4,period:1.5},
    [[.95,102],[1.35,116],[1.7,110],[2,118],[2.25,138]].map(([at,zoom])=>[at,{zoom,curve:'hold'}]));
  await add('text','逼近 · 人數',{text:'{viewers} 人',size:129,outline:20,rim:3,depth:14,stroke:'#100837',finish:'ice',delay:.8,end:2.6,y:954,countUp:1.45,font:title,angle:-2},
    {speed:2.9,track:1,enter:'none',period:1.5},[[.8,{zoom:95,counter:0},[.33,.04,.67,.48]],[2.25,{zoom:122,counter:100}]]);
  const signals=[[.95,'船影…?','#8fe0ff',3],[1.35,'艦隊!?','#7dff9a',5],[1.7,'激アツ!!','#ff5a6a',7],[2,'超激アツ!!','#ffd21a',9],[2.25,'大艦隊!!!','',14]];
  await cues(signals.map(([at,caption,tone,kick])=>[at,{track:1,caption,...(tone?{colorFx:'tint',tone}:{colorFx:'rainbow',face:'prism'}),pop:28,kick,push:3,flash:22,life:.1}]));

  await add('rays','轉場 · 放射',{delay:2.5,end:4.5,rate:.7,softness:90,count:15,opacity:69});
  await add('lines','轉場 · 速度線',{delay:2.5,end:4.5,count:60,opacity:65});
  const panel={shape:'panel',border:24,edge:'#161022',end:4.5};
  await add('frame','左格 · 旗艦',{...panel,x:360,y:540,w:805,h:1120,delay:2.5,slantRight:-22},{enter:'leftIn',speed:2.1});
  await add('lines','破風',{inside:2,count:42,opacity:64});
  await add('fleet','甲板吉祥物',{inside:2,count:1,rows:1,crew:2,grow:0,x:312,y:554,w:1003,h:1055});
  await add('ocean','船頭浪',{inside:2,x:378,y:1042,w:860,h:237});
  await add('frame','右上 · 驚喜',{...panel,shape:'poly',x:1309,y:272,w:1292,h:606,color:'#ffdb13',color2:'#fe7808',delay:2.85},{enter:'topIn',speed:2.4});
  await polygon([[7,0],[100,0],[100,100],[0,100]]);
  await add('lines','聚焦',{inside:3,count:43,opacity:72});
  await add('art','角色特寫',{inside:3,x:659,y:1097,w:1440});
  await add('text','驚呼',{inside:3,text:'えっ!?',x:1024,y:145,size:121,stroke:'#130c38',outline:20,depth:14,angle:6,delay:3.07,font:title},{enter:'slam',speed:2.9});
  await add('frame','右下 · 點名',{...panel,x:1253,y:829,w:1382,h:537,slant:-6.2,slantRight:0,color:'#210858',color2:'#0d0534',delay:3.2},{enter:'rightIn',speed:2.6});
  await add('lines','彩色線條',{inside:4,count:56,multi:true,opacity:53});
  await add('text','團長',{inside:4,text:'{name}',accent:'#ffffff',size:163,autoFit:true,lock:false,w:1144,h:250,x:730,y:213,font:title},{speed:2.6});
  await add('text','到齊',{inside:4,text:'艦隊，全員到齊！',size:98,color:'#ffe644',x:730,y:397,angle:-1,delay:3.3},{enter:'rise',speed:3});
  await add('burst','衝擊環',{x:1300,y:795,w:1420,h:915,delay:3.2,end:3.63,grow:.41});
  await add('wave','巨浪橫掃',{delay:3.7,end:4.5,grow:.77,count:5,crew:1,color:'#5bcbff',color2:'#268aeb'});
  await add('text','浪聲',{text:'ザッパーン!!',size:227,depth:27,stroke:'#0c318b',outline:30,angle:-5,delay:3.89,end:4.5,font:title},{enter:'slam',speed:2.8,shake:6});

  await add('rays','終幕 · 彩虹放射',{delay:4.5,rate:1.34,count:18,focusX:26,focusY:37,softness:52,intensity:100});
  await stack(['brightness',{amount:119}],['saturate',{amount:109}]);
  await add('lines','終幕 · 白色光束',{delay:4.5,intensity:100,opacity:76,count:75,w:2940,x:510,h:1110});
  await add('fireworks','遠方煙火',{delay:4.86,count:9,intensity:100});
  await add('art','金錨',{icon:'anchor',lock:false,delay:4.5,h:1057,w:1180,x:498,y:482},{enter:'bounce',speed:1.8});
  await add('ocean','終幕 · 浪花',{y:960,h:276,delay:4.5});
  await add('fleet','終幕 · 護衛艦',{delay:4.5,x:1334,y:824,h:221,w:1059,rows:1,count:2,crew:0,grow:0,flipX:true});
  await add('coins','灑金幣',{delay:4.59,count:41});
  await add('art','領航員',{w:1084,x:448,y:960,glow:13,glowCycle:true,period:1.7,delay:4.62},{enter:'leftIn',speed:1.7},[[4.62,{zoom:98,curve:'smooth'}],[5.49,{zoom:105,turn:-3}],[6.53,{zoom:99,turn:0}],[7.57,{zoom:104,turn:2}],[8.61,{zoom:98,turn:-2}],[9.6,{zoom:105,turn:1}]]);
  await stack(['trail',{delay:4.62,end:5.09,copies:3,spacing:.05,opacity:34,color:'#ff2f94'}]);
  await add('confetti','慶祝彩帶',{delay:4.55,count:150});
  await add('text','終幕 · 主標題',{text:'大揪團來襲!!',size:128,spacing:4,finish:'prism',colorFx:'rainbow',period:2.1,outline:20,depth:17,rim:3,stroke:'#130835',x:1338,y:234,delay:5.12,angle:-3,font:'Noto Sans TC'},{enter:'slam',speed:2.3});
  await stack(['outline',{amount:5,color:'#ffcf26'}],['glow',{amount:14,cycle:true,opacity:63}]);
  await add('shape','姓名底板',{x:1312,y:371,w:898,h:112,angle:-2,border:4,color:'#200937',color2:'#0a0319',delay:5.4},{enter:'rightIn',speed:2.6});
  await add('text','帶隊主播',{text:'{name} 帶著',size:64,accent:'#ffffff',weight:400,nameSize:107,lock:false,autoFit:true,w:805,h:111,x:1312,y:371,angle:-2,delay:5.4},{enter:'rightIn',speed:2.6});
  await add('text','終幕 · 金色人數',{text:'{viewers}',size:295,finish:'gold',depth:40,rim:9,stroke:'#431000',outline:30,x:1324,y:612,delay:5.24,countUp:.37,countCurve:'out',angle:-2,lock:false,w:805,h:455,autoFit:true,font:title},
    {enter:'none',speed:2.1},[[5.24,{zoom:113,curve:'hold'}],[5.53,{zoom:113,curve:'hold'}],[5.62,{zoom:159,curve:'out'}],[5.87,{zoom:126,curve:'smooth'}],[6.65,{zoom:128}],[7.49,{zoom:121}],[8.39,{zoom:128}],[9.2,{zoom:121}]]);
  await add('text','終幕 · 夥伴',{text:'位夥伴來了！',size:82,color:'#ffeb54',stroke:'#080e3a',outline:17,depth:7,x:1320,y:860,delay:5.62,angle:-2},{enter:'bounce',speed:1.8});
  await add('badge','RAID 印章',{text:'RAID',angle:7,delay:5.95,x:298,y:837},{enter:'slam',speed:1.85});
  const ticker={text:'★ RAID ★ 大艦隊來襲 ',size:44,delay:5.32,h:72,rate:1.12};
  await add('ticker','上跑馬燈',{...ticker,y:93},{enter:'topIn',speed:3.5});
  await add('ticker','下跑馬燈',{...ticker,y:988,reverse:true},{enter:'rise',speed:3.5});
  await add('led','四周燈泡',{delay:4.5,intensity:100,count:95});
  await stack(['glow',{amount:15,cycle:true,opacity:95}]);
  await add('particles','終幕 · 星塵',{delay:4.5,kind:'spark',mode:'continuous',count:44,life:1.28,blend:'add',color:'#fff79a',color2:'#fffacc',originX:50,originY:50,spreadX:12,spreadY:18,cone:360,velocity:815,gravity:0,size:26,sizeEnd:8,spin:0,opacity:78});

  await add('fleet','中排 · 船影',{...boat,count:8,grow:.6,x:447,y:464,w:703,h:104,delay:1.22});
  await add('fleet','前排 · 船影',{...boat,count:5,grow:.44,x:433,y:488,w:700,h:159,delay:.8});
  await add('ocean','近海',{inside:1,count:1,y:743,w:868,h:319,intensity:100,color:'#61bdff',color2:'#3a93da'});
  await add('burst','金色人數 · 波紋',{x:1324,y:621,w:1560,h:1224,delay:5.62,end:6.02,grow:.4,opacity:72});
  await add('clouds','東邊的雲',{inside:1,x:637,y:298,w:284,h:90,count:1,intensity:100},{},[[.45,{dx:9}],[2.6,{dx:-12}]]);

  await click('camera');
  await keys([[0,{zoom:101,curve:'smooth'}],[.95,{zoom:101,shake:1}],[2.45,{zoom:104,shake:2}],[2.6,{zoom:101,shake:1}],[4.49,{zoom:103,shake:2}],[4.5,{zoom:101,shake:0}],[9.6,{zoom:101}]]);
  const jolts=[[.12,9,2,18,.19],[2.5,13,3,65,.16],[2.85,11,1,35,.14],[3.2,15,2,42,.17],[3.9,17,1,11,.22],[4.5,19,4,100,.28],[5.12,12,3,27,.19],[5.62,10,2,23,.18],[5.95,9,1,13,.16]];
  await cues(jolts.map(([at,kick,push,flash,life])=>[at,{track:2,pop:0,kick,push,flash,life}]));
  await click('whole');
  await set({exit:'smear',speed:.96});
  await click('audio');
  await set({source:'r4:0',volume:34});
};
