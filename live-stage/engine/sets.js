'use strict';
// Shared catalog used by the switcher, automatic stage selection and saved shows.
const places={
 tour:'隨曲選舞台',
 aurora:'極光巡演',
 philharmonic:'琥珀交響廳',
 shore:'日落音樂祭',
 nocturne:'午夜藍調',
 kagura:'月華神樂',
 lumen:'白晝浮光',
 foundry:'赤鏽禁區',
 abyss:'鯨落之境',
 pocket:'口袋宇宙',
 studio:'白境錄音棚',
 vermilion:'朱弦劇場',
 glacier:'冰川光譜',
 tidal:'月蝕潮汐',
 noel:'星夜聖誕',
 celestia:'星穹歌劇院'
};
// Backward-compatibility alias map for old bookmarks / saved localStorage packs.
const LEGACY_STAGE_ALIAS={
 auto:'tour',arena:'aurora',velvet:'philharmonic',salon:'philharmonic',rose:'philharmonic',
 jazz:'nocturne',platform:'nocturne',drive:'foundry',metro:'foundry',
 sakura:'kagura',bamboo:'kagura',festival:'kagura',
 sail:'lumen',ruin:'shore',pier:'shore',
 winter:'abyss',orrery:'pocket',christmas:'noel',xmas:'noel',santa:'noel',holly:'noel'
};
// Canonical IDs only; an undocumented value is not a venue alias.
function canonicalStagePlace(value){
 if(typeof value!=='string')return null;
 if(Object.hasOwn(places,value))return value;
 const mapped=Object.hasOwn(LEGACY_STAGE_ALIAS,value)?LEGACY_STAGE_ALIAS[value]:null;
 return mapped&&Object.hasOwn(places,mapped)?mapped:null
}
function interpret(w,input,choice='tour'){
 const F=w.features,words=input.lyrics.map(l=>l.text).join(' '),r=dice(w.seed^0xa725e2);
 const titleAll=words+' '+(input.meta?.title||'');
 const mapped=canonicalStagePlace(choice)||'tour';
 const scores={
   studio:.45*(1-w.pulse)+.35*F.room+(/不插電|翻唱|清唱|弾き語り|acoustic|unplugged|first take|a cappella/i.test(titleAll)?2.4:0),
   vermilion:.65*F.fire+.34*F.love+.45*w.pulse+(/朱|赤い|薔薇|紅蓮|紅色|flame|crimson|rouge/i.test(titleAll)?1.6:0),
   glacier:.61*F.frost+.54*F.sky+.32*F.dream+(/氷|凍|冰|極地|結晶|雪花|frozen|crystal|glacier/i.test(titleAll)?1.7:0),
   aurora:.62*w.pulse+.55*F.pulse+.38*F.night+.24*F.city+.18,
   philharmonic:F.love*.66+F.room*.34+.78*(1-w.pulse)+(/鋼琴|琴鍵|交響|華爾滋|ワルツ|piano|waltz|symphony/i.test(titleAll)?1.35:0),
   shore:.88*F.sea+.52*F.day+.44*F.wind+.28*F.fire+(/夏|夕陽|花火|海邊|海岸|summer|sunset/i.test(titleAll)?.95:0),
   nocturne:.78*F.night+.58*F.lost+.54*F.wet+.46*F.room+.36*F.city+.35*(1-w.pulse)+(/雨|午夜|藍調|爵士|霓虹|midnight|jazz|rain/i.test(titleAll)?.9:0),
   kagura:.86*F.moon+.78*F.leaf+.54*F.dream+.42*F.time+(/月|櫻|桜|神|夜空|花火|和風|kyoto|moon/i.test(titleAll)?.95:0),
   lumen:.98*F.day+.76*F.wind+.46*F.dream+.32*F.love+.25*(1-w.night)+(/白晝|陽光|青空|飛|翼|朝|光|sky|morning|light/i.test(titleAll)?.85:0),
   foundry:.85*F.fire+.74*w.pulse+.64*F.pulse+.56*F.road+.42*F.city+(/搖滾|燃|烈火|狂|爆|鋼|rock|fire|inferno|steel|bars/i.test(titleAll)?.95:0),
   abyss:.92*F.sea+.78*F.frost+.64*F.wet+.52*F.lost+.46*F.dream+(/深海|鯨|海底|沉|星海|雪|冰|abyss|whale|ocean|deep/i.test(titleAll)?1.05:0),
   pocket:.96*F.sky+.58*F.time+.56*F.room+.42*F.dream+.34*F.love+(/宇宙|銀河|唱片|房間|書桌|星|cosmos|star|pocket|galaxy/i.test(titleAll)?.95:0),
   tidal:.54*F.moon+.49*F.sea+.37*F.night+.44*w.pulse+.35*F.pulse+(/月蝕|月食|潮汐|引力|満ち潮|波形|eclipse|tidal|gravity/i.test(titleAll)?1.8:0),
   noel:.62*F.frost+.52*F.night+.46*F.love+.38*F.dream+(/聖誕|圣诞|平安夜|聖夜|圣夜|聖誕節|圣诞节|雪夜|鈴鐺|铃铛|christmas|xmas|noel|jingle|silent night|holy night/i.test(titleAll)?2.1:0),
   celestia:.50*F.sky+.46*F.dream+.36*F.love+.34*F.time+.30*w.pulse+(/歌劇|オペラ|星穹|天球|綻放|王冠|女王|opera|celestial|diva|queen|crown|bloom/i.test(titleAll)?1.7:0)
 };
 // Later additions roll their own dice, so every existing song keeps its colours.
 const late=dice(w.seed^90527);
 const order=Object.keys(scores).map(k=>[k,scores[k]+.38*(k==='celestia'?late():r())]).sort((a,b)=>b[1]-a[1]);
 const scene=(mapped!=='tour'&&places[mapped])?mapped:(globalThis.StageLibrary?.tour(w.seed)||order[0][0]);
 // Each stage supplies its material palette and starting atmosphere while keeping
 // lyric-driven motion, colour accents, and energy dynamics alive.
 const config={
   studio:[32,42,.02,.59,0,'club','',[],'none'],
   vermilion:[354,37,.91,.88,.02,'fan','',[],'none'],
   tidal:[216,29,.96,.22,.02,'fan','',[],'none'],
   celestia:[236,36,.94,.52,.02,'fan','',[],'none'],
   glacier:[211,254,.89,.18,.02,'fan','',[],'none'],
   aurora:[231,185,.97,.29,.03,'fan','',[],'motes'],
   philharmonic:[30,42,.92,.78,.02,'fan','',[],'motes'],
   shore:[267,26,.64,.68,.08,'fan','',[],'motes'],
   nocturne:[234,30,.96,.74,.018,'club','',[],'motes'],
   kagura:[229,21,.91,.4,.021,'terrace','',[],'motes'],
   lumen:[209,286,.19,.31,.016,'fan','',[],'motes'],
   foundry:[13,38,.85,.88,.033,'fan','',[],'ember'],
   abyss:[205,174,.84,.09,.014,'terrace','',[],'motes'],
   pocket:[34,158,.28,.83,.016,'club','',[],'motes'],
   noel:[222,38,.95,.68,.024,'fan','',[],'snow']
 }[scene]||[231,185,.97,.29,.03,'fan','',[],'motes'];
 const [h,a,n,heat,wet,path,axis,parts,weather]=config;
 const traits=w.parts.filter(p=>!parts.includes(p)&&!['spires','arches','boughs','panes','beacons','orbits','rigging','clock','lights'].includes(p));
 const twilight=Math.min(1,.85*n+.15*w.night);
 return {...w,path,scene,axis,parts:[...parts,...traits],hue:(h+(r()-.5)*28+360)%360,warm:(a+(r()-.5)*29+360)%360,heat:heat*.72+w.heat*.28,
   weather,wet:bounded(wet*.64+w.wet*.36),night:twilight,
   depth:scene==='abyss'||scene==='pocket'?.42:w.depth*.18,city:0,
   speed:0,accent:order[1]?.[0]||'aurora',label:places[scene],
   spacing:w.span,tones:[r(),r(),r()],sails:4+Math.floor(7*r()),pendants:3+Math.floor(6*r()),branches:5+Math.floor(4*r()),ribs:7+Math.floor(6*r())}
}
