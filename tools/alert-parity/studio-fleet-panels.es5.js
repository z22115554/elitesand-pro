// 同一張字卡在不同語言的內容。未填欄位沿用預設。
function localize(en,ja,ko,cn,es){
  project.layers[project.layers.length-1].brush.translations={
    en:{text:en},ja:{text:ja},ko:{text:ko},"zh-CN":{text:cn},es:{text:es}
  };
}
// 聲嶼 · 空白畫布用的程式產生器。每一筆都是可編輯圖層。
project.duration = 9.6;
project.base.visible = false;
project.layers = [];
project.sound = {enabled:true, source:"r4:0", volume:100};
function paint(parent, kind, label, x, y, start, end, origin, beat, params, group, w, h) {
  project.layers.push({type:"effect", effect:"paint", label:label, inside:parent, group:group,
    x:x, y:y, w:w, h:h, delay:start, end:end,
    brush:{kind:kind, beat:beat, origin:origin, params:params}});
}
function clock(track,label,origin,falloff,marks) {
  var hits=[];
  for(var i=0; i<marks.length; i++)hits.push({at:marks[i][0],power:marks[i][1]});
  paint(0,"beat",label,960,540,0,9.6,origin,0,{track:track,falloff:falloff,hits:hits});
}
var steps=[.95,1.35,1.7,2,2.25], levels=[], hits=[[.12,.6]], finish=[[0,1],[.62,.9],[1.12,.6]];
for(var i=0;i<steps.length;i++) {levels.push([steps[i],1]);hits.push([steps[i],.4+.14*i]);}
hits.push([2.5,.9],[2.85,.9],[3.2,.9]);
for(var b=1.52;b<5;b+=.4)finish.push([b,.26]);
clock(1,"人數升級",0,9,levels);
clock(2,"開場震動",0,11,hits);
clock(3,"結尾律動",4.5,13,finish);
paint(0,"transition","退場殘影",960,540,0,9.6,0,0,{kind:"smear",span:.55,tail:.02});

// 開場，圓形遮罩裡的圖案跟著半徑展開
paint(0,"camera","前段鏡頭",960,540,0,4.5,0,2,{zoom:1.014,boost:.05,levels:1,grow:.012,kick:24,stepKick:1.5,swell:16,swellAt:3.7,swellEnd:4.44},1);
paint(1,"rectangle","夜幕",960,540,0,4.5,0,0,{fill:"#040410",alpha:.95,fade:.2},0,2080,1240);
paint(1,"iris","望遠鏡",960,560,.4,2.6,.4,0,{radius:400,span:.4,curve:"back",overshoot:1.4,swayX:14,swayY:10,rateX:2.3,rateY:1.9,border:34,offset:10,edge:"#2b1a3a",band:20,ticks:70},2);
paint(2,"rectangle","晴空",960,540,.4,2.6,0,0,{mode:"aperture",fill:"#3a8ae8",endColor:"#c8f0ff",stop:.55});
paint(2, "godRays", "視窗內白光", 0, -60, 0.4, 2.6, 0, 0, {"relative":true,"count":14,"alpha":0.18,"spin":0.3,"length":900,"spread":0.4,"blur":8});
paint(2, "cloud", "望遠鏡左雲", -190, -210, 0.4, 2.6, 0, 0, {"relative":true,"driftX":12,"scale":0.6,"alpha":0.95});
paint(2, "cloud", "望遠鏡右雲", 220, -120, 0.4, 2.6, 0, 0, {"relative":true,"driftX":-9,"scale":0.42,"alpha":0.9});
paint(2, "sea", "望遠鏡後浪", 0, 40, 0.4, 2.6, 0, 0, {"relative":true,"color":"#8fd6ff","shade":"#145ac8","shadeAlpha":0.2,"useRadius":true,"bottom":1180,"amplitude":5,"wavelength":130,"speed":1.2,"lineWidth":4,"band":22});
paint(2, "array", "望遠鏡三排圖案", 0, 50, 0.4, 2.6, 0, 0, {"relative":true,"icon":"ship","useRadius":true,"ratio":1.7,"rows":[{"count":5,"size":150,"rowX":0,"rowY":70},{"count":8,"size":92,"rowX":20,"rowY":22},{"count":13,"size":56,"rowX":0,"rowY":-6}],"reverse":true,"flip":true,"start":0.8,"initial":1,"grow":1.45,"power":1.4,"stagger":0.065,"popTime":0.2,"overshoot":2.2,"phaseStep":1.7});
paint(2, "sea", "望遠鏡前浪", 0, 150, 0.4, 2.6, 0, 0, {"relative":true,"color":"#46a4f4","shade":"#003296","shadeAlpha":0.24,"useRadius":true,"bottom":1180,"amplitude":9,"wavelength":150,"speed":1.8,"lineWidth":5,"band":30});
paint(1, "word", "驚嘆號", 960, 540, 0.1, 0.5, 0.1, 0, {"text":"!","scale":2.4,"color":"#ff3a4a","stroke":"#ffffff","span":0.12});

// 三格漫畫
paint(1, "rainbowBase", "分鏡彩虹底", 960, 540, 2.6, 4.5, 0, 0, {});
paint(1, "rainbowRays", "分鏡彩虹光束", 960, 540, 2.6, 4.5, 0, 0, {"rate":2.2});
paint(1, "speed", "分鏡背景速度線", 960, 540, 2.6, 4.5, 0, 0, {"rate":2.2,"frameRate":30,"count":90,"inner":520,"alpha":0.55,"width":0.7});
paint(1,"rectangle","暗角",960,540,2.6,4.5,0,0,{fill:"#0a0028",alpha:.35},0,2080,1240);
function panel(id,label,at,x,y,points){
  var vertices=[];
  for(var i=0;i<points.length;i++)vertices.push({u:points[i][0],v:points[i][1]});
  paint(1,"panel",label,960,540,Math.max(2.6,at),4.5,at,0,
    {curve:"quint",span:.22,fromX:x,fromY:y,vertices:vertices,border:22,inner:10},id);
}
panel(3,"船頭",2.5,-900,0,[[40,40],[760,40],[600,1040],[40,1040]]);
paint(3,"rectangle","藍天",400,540,2.6,4.5,0,0,{mode:"gradient",fill:"#3a8ae8",endColor:"#c8f0ff"},0,800,1080);
paint(3, "speed", "第一格白色速度線", 380, 620, 2.6, 4.5, 0, 0, {"frameRate":20,"count":40,"inner":300,"alpha":0.5,"width":1});
paint(3, "sea", "左格後浪", 960, 866, 2.6, 4.5, 2.5, 0, {"width":2120,"bottom":1180,"color":"#8fd6ff","shade":"#145ac8","shadeAlpha":0.2,"amplitude":10,"wavelength":230,"speed":1.1,"phase":1.7,"lineWidth":7,"band":46});
paint(3, "sea", "左格中浪", 960, 888, 2.6, 4.5, 2.5, 0, {"width":2120,"bottom":1180,"color":"#46a4f4","shade":"#003296","shadeAlpha":0.24,"amplitude":13,"wavelength":200,"speed":1.5,"phase":0.6,"lineWidth":7,"band":46});
paint(3, "sprite", "左格船與乘員", 330, 930, 2.6, 4.5, 2.5, 0, {"icon":"ship","size":900,"driftX":40,"crew":2,"tilt":-0.05});
paint(3, "sea", "左格前浪", 960, 944, 2.6, 4.5, 2.5, 0, {"width":2120,"bottom":1180,"color":"#1f74e0","shade":"#001464","shadeAlpha":0.3,"amplitude":16,"wavelength":170,"speed":2,"phase":2.9,"lineWidth":7,"band":46});
panel(4,"反應",2.85,0,-700,[[800,40],[1880,40],[1880,560],[716,560]]);
paint(4, "focus", "第二格金光", 1300, 300, 2.85, 4.5, 0, 0, {"palette":"gold","shiftX":-40,"shiftY":-30,"scaleX":1.045,"scaleY":1.06});
paint(4, "sprite", "右上格臉部特寫", 1330, 320, 2.85, 4.5, 2.85, 0, {"icon":"actor","pivot":"face","size":2300});
paint(4, "word", "驚訝反應", 1610, 150, 2.95, 4.5, 2.95, 0, {"text":"えっ!?","span":0.12,"scale":0.7,"angle":4.583662361046586,"color":"#ffffff","stroke":"#1a0838"});
panel(5,"署名",3.2,1300,0,[[708,610],[1880,610],[1880,1040],[640,1040]]);
paint(5,"rectangle","署名底",1250,830,3.2,4.5,0,0,{fill:"#12084a"},0,1300,460);
paint(5, "speed", "第三格彩色速度線", 1280, 830, 3.2, 4.5, 0, 0, {"frameRate":20,"count":50,"inner":260,"alpha":0.4,"hueRate":300,"lightness":70,"width":1});
paint(5, "label", "艦隊名稱", 1290, 760, 3.2, 4.5, 3.2, 0, {"text":"{name}","font":"display","size":150,"maxWidth":1000,"color":"#ffffff","stroke":"#1a0838","lineWidth":30});
paint(5, "label", "全員到齊", 1290, 930, 3.2, 4.5, 3.2, 0, {"text":"艦隊，全員到齊！","font":"heavy","size":96,"maxWidth":1000,"color":"#ffe14a","stroke":"#1a0838","lineWidth":22});
localize("THE FLEET HAS ARRIVED!", "艦隊、全員集合！", "함대, 전원 집합!", "舰队，全员到齐！", "¡LLEGÓ LA FLOTA!");
paint(1, "ring", "第一格衝擊波", 960, 540, 2.6, 2.85, 2.5, 0, {"grow":1400,"life":0.35,"width":20});
paint(1, "ring", "第二格衝擊波", 960, 540, 2.85, 3.2, 2.85, 0, {"grow":1400,"life":0.35,"width":20});
paint(1, "ring", "第三格衝擊波", 960, 540, 3.2, 3.55, 3.2, 0, {"grow":1400,"life":0.35,"width":20});

// 橫移，外層文字與閃光
paint(1,"travel","向左掃",960,540,3.7,4.5,3.7,0,{span:.74,curve:"smooth",fromX:2420,toX:-700,move:false},6);
paint(6, "wave", "橫掃浪頭", 0, 0, 3.7, 4.5, 0, 0, {"relative":true,"angle":90,"pivotDepth":2600,"lift":260});
paint(6,"rectangle","浪底",1990,540,3.7,4.5,0,0,{fill:"#1f74e0",relative:true},0,3320,1280);
paint(6, "array", "橫掃交錯隊列", 300, 150, 3.7, 4.5, 0, 0, {"relative":true,"icon":"ship","crew":1,"flip":true,"tilt":-0.2,"phaseStep":1,"rows":[{"count":1,"size":330,"rowX":0,"rowY":0},{"count":1,"size":270,"rowX":190,"rowY":195},{"count":1,"size":330,"rowX":0,"rowY":390},{"count":1,"size":270,"rowX":190,"rowY":585},{"count":1,"size":330,"rowX":0,"rowY":780}]});
paint(6, "streaks", "橫掃圓線", 380, 30, 3.7, 4.5, 0, 0, {"relative":true,"count":22,"seed":93,"width":2400,"height":1020,"velocity":2600,"length":260,"lengthJitter":420,"thickness":5,"thicknessJitter":7,"radius":6,"color":"#ffffff","alpha":0.25,"alphaJitter":0.4,"clip":true,"clipX":-50,"clipY":-130,"clipWidth":3320,"clipHeight":1280});
paint(6, "bubbles", "浪前氣泡", -40, 0, 3.7, 4.5, 0, 0, {"relative":true,"count":26,"seed":91,"height":1080,"deltaX":-260,"deltaY":0,"rate":2.2,"startRadius":24,"endRadius":4,"color":"#ffffff","alpha":0.9});
paint(0, "word", "海浪音效字", 960, 540, 3.7, 4.5, 3.7, 0, {"text":"ザッパーン!!","entry":"sweep","span":0.74,"fromPct":28,"toPct":42,"scale":1.5,"big":3,"depth":12,"angle":-3.437746770784939,"swing":0.03,"frequency":30,"color":"#ffffff","stroke":"#0a3a9a"});
paint(0, "counter", "上升人數", 960, 965, 0.8, 2.6, 0.8, 1, {"target":"{viewers}","suffix":" 人","minimum":1,"span":1.45,"curve":"powerIn","power":1.6,"scale":0.78,"perBeat":0.06,"bounce":0.3,"decay":9,"angle":-1.7188733853924696,"color":"#ffffff","stroke":"#0a0420","steps":[{"color":"#8fe0ff","finish":"solid","stroke":"#0a0420"},{"color":"#7dff9a","finish":"solid","stroke":"#0a0420"},{"color":"#ff5a6a","finish":"solid","stroke":"#0a0420"},{"color":"#ffd21a","finish":"solid","stroke":"#0a0420"},{"color":"#ffd21a","finish":"rainbow","stroke":"#0a0420"}]});
project.layers[project.layers.length-1].brush.translations={en:{prefix:"×",suffix:""},ko:{suffix:"명"},es:{prefix:"×",suffix:""}};
paint(0, "word", "升級文字", 960, 110, 0.95, 2.6, 0.95, 1, {"text":"","entry":"onBeat","span":0.12,"scale":0.7,"perBeat":0.09,"angle":-2.291831180523293,"swing":0.02,"frequency":22,"build":true,"steps":[{"color":"#8fe0ff","finish":"solid","stroke":"#0a1450","text":"船影…?"},{"color":"#7dff9a","finish":"solid","stroke":"#0a1450","text":"艦隊!?"},{"color":"#ff5a6a","finish":"solid","stroke":"#3a0010","text":"激アツ!!"},{"color":"#ffd21a","finish":"solid","stroke":"#3a0010","text":"超激アツ!!"},{"color":"#ffd21a","finish":"rainbow","stroke":"#3a0010","text":"大艦隊!!!"}]});
paint(0, "flash", "升級閃白", 960, 540, 0.95, 2.35, 0, 1, {"onBeat":true,"life":0.1,"alpha":0.22});
paint(0, "flash", "分鏡閃白", 960, 540, 2.5, 2.64, 2.5, 0, {"life":0.14,"alpha":0.6});

// 揭曉
paint(0,"camera","結尾鏡頭",960,540,4.5,9.6,4.5,3,{zoom:1.014,boost:.045,drift:.005,driftEnd:5,jitter:2,kick:24,strength:1.15},7);
paint(7, "rainbowBase", "結尾彩虹底", 500, 400, 4.5, 9.6, 4.5, 0, {});
paint(7, "rainbowRays", "結尾彩虹光束", 500, 400, 4.5, 9.6, 4.5, 0, {"rate":2.2});
paint(7, "speed", "結尾速度線", 500, 400, 4.5, 9.6, 4.5, 0, {"rate":2.2,"frameRate":30,"count":90,"inner":520,"alpha":0.55,"width":0.7});
paint(7, "godRays", "結尾白光", 500, 380, 4.5, 9.6, 4.5, 0, {"count":18,"alpha":0.2,"spin":0.4,"length":2100,"spread":0.4,"blur":16});
paint(7, "fireworks", "結尾煙火", 960, 540, 4.5, 9.6, 4.5, 0, {"sparks":[{"at":0.4,"x":1000,"y":230,"hue":30},{"at":0.7,"x":1700,"y":250,"hue":200},{"at":1.1,"x":1300,"y":170,"hue":300},{"at":1.5,"x":880,"y":420,"hue":120},{"at":1.9,"x":1760,"y":520,"hue":60},{"at":2.3,"x":1100,"y":300,"hue":260},{"at":2.8,"x":1500,"y":200,"hue":180},{"at":3.3,"x":920,"y":260,"hue":330},{"at":3.8,"x":1650,"y":380,"hue":90}]});
paint(7, "sprite", "結尾船錨", 500, 480, 4.5, 9.6, 4.5, 3, {"icon":"anchor","size":1100,"enter":"pop","start":0.05,"duration":0.45,"overshoot":1.5,"pulse":0.02,"bob":8,"bobRate":1.5,"alpha":0.95,"shadow":"#ffe68c","shadowAlpha":0.9,"blur":60});
paint(7,"travel","海面升起",960,540,4.5,9.6,4.6,0,{span:.6,curve:"quint",fromY:500},8);
paint(8, "sea", "結尾後浪", 960, 826, 4.5, 9.6, 4.5, 0, {"width":2120,"bottom":1180,"color":"#8fd6ff","shade":"#145ac8","shadeAlpha":0.2,"amplitude":10,"wavelength":230,"speed":1.1,"phase":1.7,"lineWidth":7,"band":46});
paint(8, "sea", "結尾中浪", 960, 848, 4.5, 9.6, 4.5, 0, {"width":2120,"bottom":1180,"color":"#46a4f4","shade":"#003296","shadeAlpha":0.24,"amplitude":13,"wavelength":200,"speed":1.5,"phase":0.6,"lineWidth":7,"band":46});
paint(8, "sprite", "結尾小船一", 1010, 850, 4.5, 9.6, 4.5, 0, {"icon":"ship","size":190,"crew":1,"phase":0.5,"flip":true});
paint(8, "sprite", "結尾小船二", 1700, 850, 4.5, 9.6, 4.5, 0, {"icon":"ship","size":210,"crew":1,"phase":2.1,"flip":true});
paint(8, "sea", "結尾前浪", 960, 878, 4.5, 9.6, 4.5, 0, {"width":2120,"bottom":1180,"color":"#1f74e0","shade":"#001464","shadeAlpha":0.3,"amplitude":16,"wavelength":170,"speed":2,"phase":2.9,"lineWidth":7,"band":46});
paint(7, "fountain", "金幣噴泉", 960, 540, 4.5, 9.6, 4.5, 0, {"start":0.2,"stop":3.6,"count":170});
paint(7, "sprite", "結尾角色與殘影", 500, 975, 4.5, 9.6, 4.5, 3, {"icon":"actor","size":1650,"tilt":-0.02,"bob":6,"bobRate":2.1,"outline":"neon","enter":"slide","start":0.12,"duration":0.36,"fromX":-1000,"fromY":0,"pulse":0.018,"ghosts":4,"ghostX":-90,"ghostY":0,"hueStep":70,"ghostAlpha":0.35});
paint(7, "slam", "標題撞擊", 1320, 238.34, 5.12, 9.6, 4.5, 0, {"start":0.62,"count":90});
paint(7, "headline", "結尾標題", 1320, 238.34, 5.12, 9.6, 5.12, 3, {"text":"大揪團來襲!!","palette":"rainbow","maxWidth":940,"scale":0.6,"depth":12,"big":2.6,"angle":-1.7188733853924696,"pulse":0.06,"span":0.18});
localize("MEGA RAID!!", "大レイド襲来!!", "초대형 레이드!!", "超大突袭!!", "¡RAID MASIVA!");
paint(7, "plate", "姓名底板", 1320, 381.49, 5.4, 9.6, 5.4, 3, {"width":880,"height":104,"color":"#1a0838","accent":"#ffe14a","thickness":6,"span":0.2,"offsetX":60,"angle":-1.7188733853924696});
paint(7, "label", "姓名", 1320, 381.49, 5.4, 9.6, 5.4, 3, {"text":"{name} 帶著","font":"heavy","size":56,"maxWidth":800,"color":"#ffffff","span":0.2,"offsetX":60,"angle":-1.7188733853924696});
localize("{name} is raiding", "{name} さんが", "{name} 님이", "{name} 带着", "{name} llega con");
paint(7, "ring", "人數衝擊波", 1320, 614.62, 5.62, 6.02, 4.5, 0, {"start":1.12,"grow":1200,"life":0.4});
paint(7, "counter", "黃金人數", 1320, 614.62, 5.24, 9.6, 5.24, 3, {"target":"{viewers}","minimum":1,"span":0.38,"curve":"powerOut","power":3,"scale":2.241095890410959,"maxWidth":900,"padding":60,"settle":0.28,"decay":9,"pulse":0.03,"countingScale":0.9,"font":"dela","finish":"gold","angle":-2.291831180523293,"depth":14,"stroke":"#3a1400"});
paint(7, "label", "結尾底標", 1320, 851.84, 5.62, 9.6, 5.62, 3, {"text":"位夥伴來了!","kind":"ink","size":76,"color":"#ffe14a","stroke":"#1a0838","offsetY":30,"span":0.2});
localize("RAIDERS!", "人でレイド!", "명과 레이드!", "位伙伴来了!", "¡PERSONAS!");
paint(7, "seal", "徽章底圈", 300, 836, 5.95, 9.6, 5.95, 3, {"span":0.18,"big":3,"pulse":0.08,"angle":6.875493541569878,"tilt":2.291831180523293,"frequency":4,"part":"rim"});
paint(7, "seal", "徽章字樣", 300, 836, 5.95, 9.6, 5.95, 3, {"span":0.18,"big":3,"pulse":0.08,"angle":6.875493541569878,"tilt":2.291831180523293,"frequency":4,"part":"letters","text":"RAID","finish":"rainbow","size":70});
paint(0, "confetti", "結尾紙花", 960, 540, 4.5, 9.6, 4.5, 0, {"start":0.05,"seed":5,"count":220,"colors":"#ffe27a,#fff6c0,#ffffff,#ff5aa5,#ff5a8c"});
paint(0, "ticker", "上方跑馬燈", 960, 92, 5.32, 9.6, 4.5, 0, {"text":"RAID ★ 大艦隊來襲 ★","reverse":true,"start":0.82,"entryTime":0.25,"fromY":-180});
localize("RAID ★ MEGA RAID ★", "RAID ★ 大艦隊襲来 ★", "RAID ★ 대함대 습격 ★", "RAID ★ 大舰队来袭 ★", "RAID ★ RAID MASIVA ★");
paint(0, "ticker", "下方跑馬燈", 960, 988, 5.32, 9.6, 4.5, 0, {"text":"RAID ★ 大艦隊來襲 ★","reverse":false,"start":0.82,"entryTime":0.25,"fromY":180});
localize("RAID ★ MEGA RAID ★", "RAID ★ 大艦隊襲来 ★", "RAID ★ 대함대 습격 ★", "RAID ★ 大舰队来袭 ★", "RAID ★ RAID MASIVA ★");
paint(0, "led", "彩色燈框", 960, 540, 4.5, 9.6, 4.5, 0, {"fade":0.25});
paint(0, "flash", "標題暖色閃光", 960, 540, 5.12, 5.22, 4.5, 0, {"start":0.62,"life":0.1,"alpha":0.32,"color":"#fff6d0"});
paint(0, "flash", "切幕閃白", 960, 540, 4.5, 4.66, 4.5, 0, {"life":0.16,"alpha":0.8});
return project;
