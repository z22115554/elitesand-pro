'use strict';

// Build the envelope around a clipping frame before adding the seal and two cues.
module.exports = async function post({ add, stack, polygon, cues, click, keys, set }) {
  const ink='#182451',teal='#2ce2dc',coral='#ff584a',sun='#ffcd56',paper='#fffae7';
  const pen={weight:700,outline:0,shadow:0,color:ink,accent:ink};
  const box=(x,y,w,h,color,color2=color,border=0)=>({x,y,w,h,lock:false,shape:'rect',border,color,color2,edge:ink});
  const tri=async(lab,opts,points,keys=[],move={})=>{await add('shape',lab,{inside:1,...opts,shape:'poly'},move,keys);await polygon(points)};
  await add('particles','星光漫遊',{kind:'star',mode:'continuous',count:64,life:2.8,color:'#ffe992',color2:'#ff9f5c',originX:50,originY:85,spreadX:65,spreadY:36,velocity:345,gravity:25,spin:138,size:41,sizeEnd:5,cone:66,opacity:94,delay:.05,end:6.1},{exit:'fade'});
  await add('group','星際郵差',{x:960,y:540,w:1920,h:1080},{},[[0,{dx:-1060,dy:816,turn:-45,zoom:35,curve:'back'}],[.86,{dx:0,dy:0,turn:3,zoom:102,curve:'smooth'}],[1.37,{zoom:96,turn:-4,dy:26}],[2.1,{dy:0,zoom:100,turn:-2}],[3.4,{turn:2,dy:-26}],[4.7,{turn:-1,dy:16}],[5.5,{dy:-9,turn:-4,curve:'in'}],[6.35,{dx:1220,dy:-949,zoom:42,turn:44}]]);
  await stack(['trail',{color:teal,opacity:59,delay:.01,end:.78,copies:6,spacing:.045}],['shadow',{color:'#151b3a',amount:9,dx:3,dy:19,opacity:43}],['glow',{amount:14,opacity:52,color:'#5fdffc',delay:5.34,end:6.3}]);
  await add('shape','信封底色',{inside:1,...box(960,668,960,508,'#3361ca',ink,16)});
  await tri('打開信封',box(960,312,958,426,'#364fa7','#4c59b8',16),[[0,79],[50,0],[100,79],[50,100]],[[0,{dy:0,zoom:1,alpha:0,curve:'hold'}],[.87,{dy:110,zoom:24,alpha:100,curve:'out'}],[1.25,{dy:0,zoom:100}],[5.12,{curve:'in'}],[5.35,{zoom:15,dy:110,alpha:0}]]);
  await add('frame','信箋',{inside:1,...box(960,477,868,630,paper,'#ffedbb',16)},{},[[0,{dy:193,zoom:72,curve:'hold'}],[1.02,{dy:193,zoom:72},[.13,.87,.26,1.28]],[1.67,{dy:0,zoom:100,curve:'smooth'}],[5.1,{dy:0,zoom:100}],[5.43,{dy:193,zoom:72}]]);
  await add('shape','信箋 · 左條碼',{inside:2,...box(122,87,142,11,coral)});
  await add('shape','信箋 · 右條碼',{inside:2,...box(746,87,142,11,coral)});
  await add('text','郵戳',{inside:2,...pen,text:'S T A R   /   M A I L',color:'#3650ae',size:33,x:434,y:89,spacing:5,weight:900});
  await add('text','新朋友',{inside:2,...pen,text:'{name}',weight:900,size:135,lock:false,w:808,h:178,autoFit:true,x:434,y:205,delay:1.37,angle:-2},{enter:'bounce',speed:1.48});
  await add('text','來信內容',{inside:2,...pen,text:'歡迎登上星際列車',size:52,x:434,y:329,spacing:4,delay:1.52,color:'#dc3c41'},{track:1,lettering:true,paint:true,enter:'rise',speed:1.8});
  await add('shape','信紙 · 藍線',{inside:2,...box(434,395,677,8,ink),opacity:33});
  await tri('左摺',box(838,668,703,508,'#87fff1','#13bbc9',16),[[0,0],[100,91],[0,100]]);
  await tri('右摺',box(1082,668,703,508,'#54e7fa','#5c7bff',16),[[100,0],[0,91],[100,100]]);
  await tri('正面',box(960,767,960,318,'#87efff','#34d1d7',16),[[0,100],[50,0],[100,100]]);
  await tri('封緘',box(960,599,960,385,sun,'#ff753d',16),[[0,0],[100,0],[50,100]],[[0,{alpha:100,curve:'hold'}],[.9,{alpha:100,curve:'in'}],[1.08,{alpha:0,zoom:50,dy:-118,curve:'hold'}],[5.32,{alpha:0,zoom:50,dy:-118,curve:'out'}],[5.53,{alpha:100,zoom:100,dy:0}]]);


  await add('shape','蠟印',{inside:1,...box(960,727,214,214,'#ff934b','#ff3e4e',16),shape:'ellipse'},{track:1,paint:false,bounce:true});
  await add('text','願望星',{inside:1,...pen,text:'★',x:960,y:730,size:137,color:'#fff596',outline:10,stroke:ink},{track:1,paint:false,bounce:true},[[0,{turn:0,curve:'smooth'}],[2.55,{turn:360}],[5.03,{turn:720}]]);
  await add('text','編號',{inside:1,...pen,text:'P O S T   0 1',size:24,x:673,y:869,angle:0,color:'#0d5084'});
  await add('text','航線',{inside:1,...pen,text:'T O   S K Y',size:24,x:1247,y:869,angle:0,color:'#0d5084'});
  await add('particles','飛出的愛心',{behind:true,kind:'heart',mode:'burst',count:37,life:1.35,color:'#ff5472',color2:'#fff487',originX:50,originY:29,spreadX:59,spreadY:2,cone:178,velocity:736,gravity:862,spin:48,size:75,sizeEnd:13,delay:.6},{track:1,restart:true,paint:false,bounce:false});
  await cues([
    [1.54,{track:1,caption:'收到你的追隨了！',colorFx:'tint',tone:'#de3356',pop:32,push:3,life:.33}],
    [3.31,{caption:'一起去看星星吧',colorFx:'tint',tone:'#2956b8',pop:38,push:3,life:.37}],
  ]);
  await click('camera');
  await keys([[0,{zoom:91,curve:'smooth'}],[1.66,{zoom:98}],[5.15,{zoom:100}],[6.4,{zoom:103}]]);
  await click('whole');
  await set({exit:'fade',speed:1.6});
};
