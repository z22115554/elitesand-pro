'use strict';
// Ground tokens in the lyrics, including repeated lines and their section context.
// Each column votes independently. A song never receives a preset environment.
const lexicon={
 road:/公路|道路|路上|大路|馬路|高速|導航|駕駛|油門|車速|方向盤|里程|排氣管|前進|路口|斑馬線|彎道|騎車|走り|走る|車道|道路|highway|driv(?:e|ing)|road|street/gi,
 train:/火車|列車|軌道|電車|駅|線路|汽車站|地鐵|鐵軌|車站|地下鉄|ホーム|改札|月臺|train|subway|station/gi,
 sky:/宇宙|銀河|星座|星空|星海|太空|行星|星球|星光|光年|星屑|流星|火星|惑星|星辰|supernova|starlight|galax\w*|planet|star[s]?|cosmos|space/gi,
 moon:/明月|月亮|月光|月圓|月夜|月色|月球|月が|月を|月の|夜空|星|moon\w*/gi,
 sea:/海洋|太平洋|海浪|海風|海岸|海邊|大海|潮水|海面|海嘯|船|港口|渚|水面|水平線|波打|浜辺|深海|海|ocean|shore|waves?|sea\b|tide/gi,
 wet:/雨聲|下雨|落雨|雨天|淋濕|涙|淚|滴落|心酸|哭|悲傷|泣|雨|storm|rain\w*|tears?|crying/gi,
 city:/霓虹|城市|街道|ビル|都会|東京|信號|人混み|人群|街角|街|路燈|街燈|便利店|天橋|巷口|都市|city|neon|downtown|building/gi,
 leaf:/森林|山谷|草地|花瓣|山林|山頂|樹|森林|四季|櫻|桜|草原|木漏れ日|花(?!火)|春|秋|咲|葉|rose|bloom|flowers?|leaves|forest|autumn|garden/gi,
 day:/夕陽|夏天|陽光|太陽|日出|落日|朝陽|微風|陽射|溫暖|暖か|光芒|曙光|彩虹|夕焼|青空|晴|真夏|夏|朝日|sun\w*|dawn|morning|daylight/gi,
 night:/黑夜|夜裡|深夜|天黑|夜晚|黑暗|天色|午夜|暗闇|夜|闇|night\w*|dark\w*/gi,
 time:/時間|時光|鐘聲|歲月|時鐘|時計|時刻|季節|秒針|昨日|明天|永遠|過去|從前|記憶|回憶|想い出|思い出|昨天|曾經|時代|青春|time|clock|memory|forever|yesterday/gi,
 room:/房間|窗戶|屋頂|玻璃|家門|回家|故鄉|厝|窗|書桌|房子|扉|家族|家に|部屋|窓|ドア|鏡子|鏡の|window|room|door|house|home/gi,
 wind:/翅膀|羽毛|飛翔|雲端|天空|風中|飛|飄|雲|翼|風|空を|空に|空の|自由|wings?|wind|cloud\w*|fly\w*|sky/gi,
 frost:/大雪|雪花|冰冷|冬天|凍結|寒冷|冷たい|冬|雪|冰|snow\w*|frozen|ice\b|cold/gi,
 fire:/火焰|火花|花火|煙火|燃燒|炙熱|發燙|赤い|烈火|炎|燃え|爆発|火光|fire\w*|burn\w*|flame\w*/gi,
 pulse:/心跳|呼吸|瘋狂|脈搏|音樂|舞臺|唱歌|派對|舞動|踊|リズム|喝采|歌う|ステージ|叫|狂|ダンス|パーティ|danc\w*|party|show|beat|rock|music|shout|loud/gi,
 love:/心臟|擁抱|戀愛|溫柔|約定|笑容|喜歡|相信|可愛|親愛|愛|牽手|恋|想念|好き|ぬくもり|微笑|温もり|love\w*|heart\w*|smile|kiss/gi,
 dream:/迷路|夢境|夢|魔法|奇蹟|奇跡|世界|天堂|神明|永恆|幻|神様|嘘|夢中|miracle|dream\w*|heaven|magic/gi,
 lost:/寂寞|孤單|失去|分開|放棄|遺忘|遠去|消失|後悔|離開|分手|再見|別離|忘れ|孤独|さよなら|ひとり|別れ|寂し|never|alone|lost|goodbye|lonely/gi
};
const keys=Object.keys(lexicon);
const bounded=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
function digest(s){let f=2166136261;for(let a of s)f=Math.imul(f^a.charCodeAt(0),16777619);return f>>>0}
function dice(seed){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}}
function clean(input){
 const title=input.meta.title.replace(/\s/g,'').toLowerCase();
 const credits=/^(?:詞|曲|作詞|作曲|編曲|製作|鍵盤|混音|母帶|發行|數位發行|吉他|貝斯|鼓手|和聲|錄音|版權|封面|音樂|統籌|編寫|出品|監製|翻唱|原唱|原曲|演唱|音源|配唱|企劃|企画|發行|OP|SP|MV|lyrics|lyricist|mix|master|vocal|produced|arrang|compos)[^：:]{0,45}[：:]/i;
 const rows=input.lyrics.filter((l,i)=>{
   if(credits.test(l.text.trim()))return false;
   const s=l.text.replace(/\s/g,'').toLowerCase();
   if(title&&i<3&&l.ms<8500&&s.startsWith(title)&&/^[-／/—•|]/.test(s.slice(title.length)))return false;
   if(!i&&l.ms===0&&s===title&&input.lyrics[1]?.ms>4500)return false;
   return !/^[：:\s─\-]{2,}$/.test(l.text)
 });
 return {...input,lyrics:rows.length>=2?rows:input.lyrics}
}
function design(input,drive){
 const lines=input.lyrics.map(l=>l.text),title=input.meta.title,txt=lines.join(' ');
 const {energy,bpm}=input.audio;
 const energyShape=Array.from({length:16},(_,i)=>{
   const a=Math.floor(i*energy.length/16),b=Math.floor((i+1)*energy.length/16);
   let sum=0;for(let j=a;j<b;j++)sum+=energy[j];
   return sum/(255*Math.max(1,b-a))
 });
 const seed=digest(txt+'|'+Math.round(bpm)+'|'+energyShape.map(x=>Math.round(x*16)).join(',')),r=dice(seed);
 const features={},proof={},counts={};
 const measure=s=>Object.fromEntries(keys.map(k=>[k,(s.match(lexicon[k])||[]).length]));
 for(const key of keys){
   const rx=lexicon[key],words=txt.match(rx)||[],hint=title.match(rx)||[];
   proof[key]=Array.from(new Set([...hint,...words])).slice(0,6);
   counts[key]=words.length;
   features[key]=1-Math.exp(-(.44*new Set(words).size+.21*Math.sqrt(words.length)+.95*Math.min(2,hint.length)));
 }
 const section=lines.map(s=>measure(s));
 const F=features,semantic=keys.filter(k=>F[k]).sort((a,b)=>F[b]-F[a]);
 const priority=semantic.slice(0,4);
 const letters=txt.replace(/\s/g,''),unique=new Set(letters).size/letters.length;
 const pulse=bounded(drive*.72+F.pulse*.29+F.fire*.18),axis=F.train>.4?'rail':F.road>.42?'road':F.sea>.55&&F.sky<.7?'pier':'';
 const night=bounded(.33+F.night*.54+F.sky*.47+F.moon*.31+F.city*.17+F.wet*.18-F.day*.69-F.leaf*.23-F.love*.16+(r()-.5)*.25,.05,.96);
 const depth=bounded(.19+.71*F.sky+.45*F.moon+.18*F.dream-.22*F.wet-.24*F.day);
 const heat=bounded(.34+F.love*.34+F.fire*.45+F.day*.52+F.leaf*.2-F.frost*.55-F.wet*.57-F.lost*.18-F.sky*.09+(r()-.5)*.32);
 const city=bounded(.04+F.city*.8+F.road*.52+F.train*.53+F.pulse*.31-F.sea*.45-F.leaf*.32);
 const variant=(Math.round(letters.length/9)+Math.round(unique*133)+Math.round(input.audio.bpm))%17;
 // Structure is generated from the lyric rhythm and normalized audio, not the song id.
 const groups=lines.map((s,i)=>({length:[...s].length,start:input.lyrics[i].ms/1000,e:(input.audio.energy[Math.floor(input.lyrics[i].ms*input.audio.energyRate/1000)]||0)/255}));
 const contour=groups.map((p,i)=>bounded(.16+.42*p.e+.24*Math.min(p.length,18)/18+.18*bounded(((groups[i+1]?.start||p.start+4)-p.start)/6)));
 const hue=(202+84*heat+45*F.pulse-43*F.wet-38*F.wind+39*F.dream+60*F.fire+86*(r()-.5)+360)%360;
 const warm=(8+34*r()+16*F.day+14*F.time-45*F.love+360)%360;
 const path=axis?'spine':F.sky>.59?'helix':F.sea>.39?'isles':F.leaf>.41?'grove':F.room>.42?'arcade':F.city>.4||F.pulse>.66?'rampart':['circle','spiral','terrace','arcade','isles','rampart'][variant%6];
 const weights={boughs:1.12*F.leaf+.25*F.day+.21*F.wind,clock:F.time+.16*F.lost,orbits:F.sky*1.24+.53*F.moon,panes:1.15*F.room+.15*F.lost,
  spires:F.frost*.92+F.dream*.46+F.pulse*.48,lights:F.city*.72+F.pulse*.52+F.night*.22,arches:.48*F.love+.32*F.time+.22*F.room,rigging:F.sea*1.02,beacons:F.fire*.83+.17*F.night};
 const candidates=Object.keys(weights).sort((a,b)=>weights[b]-weights[a]);
 const parts=candidates.filter(x=>weights[x]>.32).slice(0,axis?1:2);
 if(!parts.length)parts.push(candidates[variant%candidates.length]);
 if(parts.length===1&&!axis)parts.push(candidates.filter(k=>k!==parts[0])[(variant+Math.floor(8*drive))%8]);
 const partTitle={road:'高架公路',rail:'鐵道',pier:'棧橋',clock:'天文鐘',panes:'窗廊',orbits:'星系',spires:'晶簇',boughs:'花樹',lights:'光塔',arches:'拱門',rigging:'帆影',beacons:'天燈'};
 const weather=F.frost>.4?'snow':F.wet>.64||F.wet>.4&&night>.48?'rain':F.leaf>.35?'petal':F.fire>.4?'ember':F.sky>.35?'comet':F.wind>.36?'feather':'motes';
 const label=[axis,...parts].filter(Boolean).map(k=>partTitle[k]).join(' × ');
 return {seed,features,counts,proof,priority,axis,night,depth,heat,city,path,section,contour,parts,weather,label,hue,warm,pulse,variant,
  width:3.65+1.55*r(),span:2.18+1.65*r(),rise:2.36+1.75*r()+1.19*Math.max(...energyShape),tilt:r()-.5,rhythm:5+Math.round(r()*5),slant:r()*2-1,scale:.82+r()*.31,cloud:bounded(.24+.63*F.wet+.3*F.wind-.28*F.sky+.26*r()),wet:bounded(.26+.46*F.wet+.71*F.sea+.32*F.sky+.24*F.love),speed:axis?(axis==='pier'?0:1.4+3*drive):0}
}
if(typeof module!=='undefined')module.exports={clean,design,dice,digest,bounded}
