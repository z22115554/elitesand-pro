var Archive=(()=>{var th=Object.defineProperty;var S0=Object.getOwnPropertyDescriptor;var b0=Object.getOwnPropertyNames;var E0=Object.prototype.hasOwnProperty;var od=(i,e)=>{for(var t in e)th(i,t,{get:e[t],enumerable:!0})},w0=(i,e,t,n)=>{if(e&&typeof e=="object"||typeof e=="function")for(let s of b0(e))!E0.call(i,s)&&s!==t&&th(i,s,{get:()=>e[s],enumerable:!(n=S0(e,s))||n.enumerable});return i};var T0=i=>w0(th({},"__esModule",{value:!0}),i);var $M={};od($M,{BACKGROUNDS:()=>cd,BADGE_DEFS:()=>gr,CARD_H:()=>Oa,CARD_R:()=>m0,CARD_T:()=>Fa,CARD_W:()=>Na,Card:()=>Qc,DETAIL_LABELS:()=>mr,EDITIONS:()=>xs,GRADES:()=>_s,LAYOUTS:()=>hd,NEW_SERIES_WEIGHT:()=>pd,PALETTES:()=>As,PATTERNS:()=>ud,PITY_DUPLICATES:()=>md,PRACTICE_DETAIL_LABELS:()=>ah,PRACTICE_DETAIL_SHORT:()=>R0,PRACTICE_RATE_HINTS:()=>ka,SERIES:()=>pr,THREE:()=>Ii,VERSION:()=>ld,autographPrint:()=>Sd,badgesFromPractice:()=>L0,badgesFromStats:()=>fd,cardInfo:()=>Ya,cardText:()=>Ie,chooseReward:()=>N0,collectOutcome:()=>U0,collectionState:()=>D0,composeBack:()=>bd,composeFront:()=>Md,composeSeal:()=>ph,detailsFromTotal:()=>C0,drawLogo:()=>In,editionById:()=>dr,editionOdds:()=>P0,ensureFonts:()=>fh,flatHeight:()=>$f,floor2:()=>ih,getRenderer:()=>Zc,glAvailable:()=>KM,gradeFor:()=>fr,makeSpec:()=>O0,normaliseScore:()=>ur,normalizeSong:()=>dd,poolKey:()=>nh,prepareBrand:()=>v0,randomLook:()=>F0,renderStill:()=>g0,sealAssets:()=>_0,serialLabel:()=>sh,seriesById:()=>Di,statsFromPractice:()=>I0,totalFromDetails:()=>rh});var ld="4.0",_s=[{id:"N",min:0,label:"\u666E\u901A",material:"\u9727\u9762\u5370\u5237",materialEn:"MATTE",tier:0,color:"#b4bccb",glow:"#c9d1de"},{id:"R",min:60,label:"\u7A00\u6709",material:"\u91D1\u5C6C\u53CD\u5149",materialEn:"METALLIC",tier:1,color:"#d6e0ec",glow:"#e8f0fa"},{id:"SR",min:75,label:"\u73CD\u7A00",material:"\u9280\u7B94",materialEn:"SILVER FOIL",tier:2,color:"#9fd4ff",glow:"#7cc4ff"},{id:"SSR",min:85,label:"\u53F2\u8A69",material:"\u8679\u5F69\u788E\u7B94",materialEn:"HOLO SHARDS",tier:3,color:"#d9adff",glow:"#b77dff"},{id:"UR",min:95,label:"\u50B3\u8AAA",material:"\u91D1\u7B94\u5149\u8ECC",materialEn:"GOLD RAILS",tier:4,color:"#ffd27a",glow:"#ffbf3d"},{id:"LR",min:98,label:"\u5E7B\u5F69\u5178\u85CF",material:"\u7A1C\u93E1\u661F\u8292",materialEn:"PRISM STAR",tier:5,color:"#fff1c7",glow:"#ffffff"}];function ih(i){return Math.floor(Math.round(i*1e3)/10)/100}function ur(i){let e=Number(i);return Number.isFinite(e)?ih(Math.min(100,Math.max(0,e))):NaN}function fr(i){let e=_s[0];for(let t of _s)i>=t.min&&(e=t);return e}var xs=[{id:"ST",name:"\u7D93\u5178\u539F\u7248",en:"BASE",cap:999,min:0,weight:37,tint:null,color:"#c9d3e3"},{id:"SI",name:"\u9280\u7B94\u5E73\u884C",en:"SILVER",cap:199,min:60,weight:25,tint:"#e6eef8",color:"#e6eef8"},{id:"AZ",name:"\u51B0\u85CD\u6298\u5C04",en:"ICE REFRACTOR",cap:99,min:75,weight:18,tint:"#7fdcff",color:"#8fe3ff"},{id:"RB",name:"\u7D05\u5BF6\u77F3\u7248",en:"RUBY",cap:50,min:85,weight:10,tint:"#ff5c8a",color:"#ff8fb0"},{id:"AU",name:"\u9999\u6AB3\u91D1\u7B94",en:"GOLD",cap:20,min:95,weight:7,tint:"#ffcf6b",color:"#ffd98a"},{id:"PR",name:"\u7A1C\u93E1\u5178\u85CF",en:"PRISM",cap:5,min:98,weight:2.5,tint:"prism",color:"#d4c4ff"},{id:"OS",name:"\u552F\u4E00\u4E4B\u8072",en:"ONE OF ONE",cap:1,min:98,weight:.5,tint:"black",color:"#fff1c7"}],dr=i=>xs.find(e=>e.id===i)||xs[0];function sh(i,e){if(!i)return"SAMPLE";let t=String(e).length,n=e>=10?Math.max(2,t):1;return String(i).padStart(n,"0")+"/"+e}var As={midnight:{name:"\u5348\u591C\u975B\u85CD",deep:"#060a1d",mid:"#16224e",hi:"#3c5ab8",accent:"#93b4ff",accent2:"#e2c8ff",ink:"#f4f6ff"},ocean:{name:"\u51B0\u85CD\u6D77\u6F6E",deep:"#03131f",mid:"#0a3858",hi:"#1f7aa8",accent:"#82e4ff",accent2:"#c6fff2",ink:"#f2fbff"},violet:{name:"\u7D2B\u6676\u66AE\u5149",deep:"#0e071d",mid:"#2b1450",hi:"#6c40b4",accent:"#cdaaff",accent2:"#ff9fe0",ink:"#fbf6ff"},rose:{name:"\u73AB\u7D05\u6708\u5F71",deep:"#180614",mid:"#481236",hi:"#a8336f",accent:"#ffabd0",accent2:"#ffe0a8",ink:"#fff6fa"},jade:{name:"\u7FE1\u7FE0\u5FAE\u5149",deep:"#03130e",mid:"#0c392c",hi:"#1f7a5c",accent:"#93f2ca",accent2:"#ecffb4",ink:"#f3fff9"},sunset:{name:"\u7425\u73C0\u843D\u65E5",deep:"#170805",mid:"#4d1c11",hi:"#c45c2a",accent:"#ffc47c",accent2:"#ff7ea4",ink:"#fff8f0"},moonstone:{name:"\u6708\u77F3\u9280\u7070",deep:"#0a0c11",mid:"#252a35",hi:"#5c667b",accent:"#e4ecf6",accent2:"#b9c9ff",ink:"#ffffff"},ruby:{name:"\u7D05\u5BF6\u9152\u7D05",deep:"#130309",mid:"#470a21",hi:"#a5173f",accent:"#ff7ea8",accent2:"#ffd3a2",ink:"#fff5f7"},mint:{name:"\u8584\u8377\u6676\u7DA0",deep:"#04110f",mid:"#0e3832",hi:"#2a8a78",accent:"#aaffe1",accent2:"#bcd9ff",ink:"#f2fffb"},champagne:{name:"\u9999\u6AB3\u938F\u91D1",deep:"#110b05",mid:"#382813",hi:"#8c6831",accent:"#ffe2a3",accent2:"#fff3d4",ink:"#fffaf0"},acid:{name:"\u87A2\u5149\u9752\u6AB8",deep:"#060b03",mid:"#1c2c0b",hi:"#4f7a14",accent:"#d8ff7c",accent2:"#7cffe2",ink:"#fbfff2"}},cd={stage:"\u821E\u53F0\u805A\u5149",skyline:"\u57CE\u5E02\u591C\u666F",cosmos:"\u661F\u96F2\u5B87\u5B99",cathedral:"\u73AB\u7470\u82B1\u7A97",glitch:"\u6578\u4F4D\u5931\u771F",petals:"\u82B1\u96E8",tides:"\u6DF1\u6D77\u5149\u7D0B",sunburst:"\u65E5\u5195\u5149\u8292",aurora:"\u6975\u5149",equalizer:"\u8072\u6CE2\u983B\u8B5C",vinyl:"\u9ED1\u81A0\u6E9D\u7D0B",prism:"\u6676\u9AD4\u5207\u9762"},hd={idol:"\u821E\u53F0\u5168\u5E45",vinyl:"\u9ED1\u81A0\u5531\u7247",ticket:"\u6F14\u5531\u6703\u7968\u6839",prizm:"\u659C\u7D0B\u8CFD\u5361",arch:"\u8056\u5802\u62F1\u7A97",cover:"\u96DC\u8A8C\u5C01\u9762",hud:"\u8CFD\u535A\u4ECB\u9762",crystal:"\u6676\u947D\u5207\u89D2",polaroid:"\u62CD\u7ACB\u5F97",stamp:"\u7D00\u5FF5\u90F5\u7968",poster:"\u6F14\u5531\u6703\u6D77\u5831",ornate:"\u91D1\u908A\u5178\u85CF"},ud={pinstripe:"\u7D30\u659C\u7D0B",checker:"\u83F1\u683C",dust:"\u5FAE\u5149\u7D30\u7802",stardust:"\u661F\u5C51",mosaic:"\u788E\u51B0",hex:"\u8702\u5DE2",ripple:"\u6F23\u6F2A",bands:"\u6CE2\u5149\u5E36"},tt=(i,e,t,n,s,r,a,o)=>({id:"S01-"+String(i).padStart(3,"0"),name:t,en:n,look:{background:s,frame:r,pattern:a,palette:o}}),pr=[tt(1,1,"\u5348\u591C\u9ED1\u81A0","MIDNIGHT VINYL","vinyl","vinyl","pinstripe","midnight"),tt(2,2,"\u57CE\u5E02\u5B89\u53EF","CITY ENCORE","skyline","ticket","checker","ocean"),tt(3,3,"\u661F\u7A79\u5178\u85CF","CELESTIAL ARCHIVE","cosmos","crystal","stardust","violet"),tt(4,4,"\u56DE\u8072\u8056\u5802","CHAPEL OF ECHO","cathedral","arch","mosaic","moonstone"),tt(5,5,"\u5931\u771F\u8A0A\u865F","SIGNAL BREAK","glitch","hud","checker","acid"),tt(6,6,"\u82B1\u96E8\u5E8F\u66F2","PETAL OVERTURE","petals","idol","stardust","rose"),tt(7,7,"\u6DF1\u85CD\u6A02\u7AE0","DEEP BLUE","tides","arch","ripple","ocean"),tt(8,8,"\u65E5\u5195\u5408\u5531","SOLAR CHORUS","sunburst","prizm","bands","sunset"),tt(9,9,"\u971C\u6676\u97F3\u7B26","FROST NOTE","prism","crystal","mosaic","moonstone"),tt(10,10,"\u7D72\u7D68\u591C\u66F2","VELVET NOCTURNE","stage","cover","pinstripe","ruby"),tt(11,11,"\u7FE1\u7FE0\u82B1\u5712","JADE GARDEN","petals","cover","dust","jade"),tt(12,12,"\u9713\u8679\u5171\u632F","NEON RESONANCE","equalizer","hud","hex","violet"),tt(13,13,"\u91D1\u8272\u6642\u5206","GOLDEN HOUR","skyline","prizm","pinstripe","champagne"),tt(14,14,"\u5B87\u5B99\u82B1\u706B","COSMIC BLOOM","cosmos","idol","dust","violet"),tt(15,15,"\u9ED1\u767D\u73FE\u5834","MONOCHROME LIVE","stage","ticket","checker","moonstone"),tt(16,16,"\u738B\u51A0\u7D42\u7AE0","ROYAL FINALE","cathedral","crystal","hex","champagne"),tt(17,17,"\u50CF\u7D20\u5FC3\u8DF3","PIXEL HEART","glitch","cover","checker","rose"),tt(18,18,"\u6708\u5149\u6F6E\u6C50","MOON TIDE","tides","idol","ripple","midnight"),tt(19,19,"\u5149\u8B5C\u75BE\u8D70","SPECTRUM RUSH","aurora","prizm","bands","acid"),tt(20,20,"\u7DCB\u7D05\u821E\u53F0","CRIMSON STAGE","equalizer","ticket","pinstripe","ruby"),tt(21,21,"\u661F\u5875\u83EF\u723E\u6ECB","STARDUST WALTZ","cosmos","arch","stardust","mint"),tt(22,22,"\u9280\u5149\u7A79\u9802","SILVER CATHEDRAL","cathedral","vinyl","hex","moonstone"),tt(23,23,"\u7A1C\u5149\u8A18\u61B6","PRISM MEMORY","prism","hud","mosaic","mint"),tt(24,24,"\u6700\u5F8C\u7684\u5B89\u53EF","LAST ENCORE","sunburst","vinyl","dust","champagne"),tt(25,25,"\u62CD\u7ACB\u5F97\u56DE\u61B6","INSTANT MEMORY","petals","polaroid","dust","rose"),tt(26,26,"\u590F\u591C\u660E\u4FE1\u7247","SUMMER POSTCARD","skyline","polaroid","stardust","ocean"),tt(27,27,"\u661F\u5149\u90F5\u6233","STARLIGHT POST","cosmos","stamp","stardust","midnight"),tt(28,28,"\u82B1\u4FE1\u90F5\u7968","BLOSSOM STAMP","petals","stamp","checker","jade"),tt(29,29,"\u4E00\u591C\u9650\u5B9A","ONE NIGHT ONLY","stage","poster","bands","ruby"),tt(30,30,"\u6975\u5149\u5DE1\u6F14","AURORA TOUR","aurora","poster","ripple","mint"),tt(31,31,"\u91D1\u51A0\u5178\u85CF","CROWN RESERVE","cathedral","ornate","hex","champagne"),tt(32,32,"\u6708\u4E0B\u83EF\u7AE0","MOONLIT ANTHEM","tides","ornate","mosaic","moonstone")],Di=i=>pr.find(e=>e.id===i),mr=["\u97F3\u6E96","\u7BC0\u594F","\u7A69\u5B9A\u5EA6"];function rh(i){return ih(i.reduce((e,t)=>e+t,0)/i.length)}function C0(i,e=""){i=ur(i);let t=2166136261;for(let f of e)t=Math.imul(t^f.codePointAt(0),16777619);let n=(t>>>0)%1e3/1e3,s=(t>>>10>>>0)%1e3/1e3,r=Math.min(100-i,i,4.5),a=Math.round((.35+n*.65)*r*100),o=Math.round((.15+s*.6)*r*100),l=[a-Math.round(o/2),-a,Math.round(o/2)];l[2]-=l.reduce((f,u)=>f+u,0);let c=Math.round(i*100),h=l.map(f=>Math.min(1e4,Math.max(0,c+f))/100);return Math.round(h.reduce((f,u)=>f+u*100,0))!==c*3&&(h=[i,i,i]),h}var gr={pitch:{label:"\u97F3\u6E96\u7CBE\u6E96",icon:"note"},pitchX:{label:"\u7D55\u5C0D\u97F3\u6E96",icon:"note"},rhythm:{label:"\u7BC0\u594F\u7A69\u5B9A",icon:"beat"},rhythmX:{label:"\u7BC0\u62CD\u5B8C\u7F8E",icon:"beat"},breath:{label:"\u6C23\u606F\u7A69\u5B9A",icon:"wave"},allround:{label:"\u5168\u9762\u767C\u63EE",icon:"star"},finish:{label:"\u5B8C\u6574\u6F14\u5531",icon:"mic"},vibrato:{label:"\u986B\u97F3",icon:"wave"},longtone:{label:"\u9577\u97F3",icon:"note"},slide:{label:"\u6ED1\u97F3",icon:"beat"},fullcombo:{label:"\u5168\u9023\u64CA",icon:"star"}};function fd(i){let[e,t,n]=i,s=[];return e>=97?s.push("pitchX"):e>=88&&s.push("pitch"),t>=97?s.push("rhythmX"):t>=88&&s.push("rhythm"),n>=88&&s.push("breath"),Math.min(e,t,n)>=85&&s.length<3&&s.push("allround"),s.length||s.push("finish"),s.slice(0,3)}var ah=["\u5B8C\u7F8E\u7387","\u547D\u4E2D\u7387","\u9023\u64CA\u7387"],R0=["PFT","HIT","CMB"],ka=["\u55AE\u53E5\u9054 80 \u5206","\u55AE\u53E5\u9054 35 \u5206","\u9023\u7E8C\u9054 60 \u5206\u7684\u6700\u9577\u53E5\u6578"];function I0(i){let e=Math.max(0,Math.floor(Number(i&&i.lines)||0)),t=i&&i.tiers||{};if(!e)return[0,0,0];let n=s=>ur(Math.max(0,Math.min(e,Number(s)||0))/e*100);return[n(t.PERFECT),n(e-(Number(t.MISS)||0)),n(i.maxCombo)]}function L0(i){let e=i&&i.tech||{},t=i&&i.tiers||{},n=[],s=Number(i?.lines);return s>0&&Number(i.maxCombo)===s&&!Number(t.MISS)&&!Number(t.GOOD)&&n.push("fullcombo"),e.VIBRATO>0&&n.push("vibrato"),e["LONG TONE"]>0&&n.push("longtone"),e.SLIDE>0&&n.push("slide"),n.length||n.push("finish"),n.slice(0,3)}function P0(i){let t=xs.filter(n=>n.min<=i).reduce((n,s)=>n+s.weight,0);return xs.map(n=>({...n,eligible:n.min<=i,p:n.min<=i?n.weight/t:0}))}var dd=i=>String(i).normalize("NFKC").trim().toLowerCase().replace(/\s+/g," "),nh=(i,e,t)=>JSON.stringify([dd(i),e,t]),pd=3,md=5,hr=i=>(_s.find(e=>e.id===i)||_s[0]).tier;function D0(i){let e=new Map,t=0;for(let n of i||[]){if(!n||!Di(n.seriesId))continue;let s=e.get(n.seriesId);t=s?t+1:0,(!s||hr(n.grade)>hr(s))&&e.set(n.seriesId,_s[hr(n.grade)].id)}return{best:e,dry:t,pity:t>=md&&e.size<pr.length}}function U0(i,e,t){let n=i.get(e);return n?hr(t)>hr(n)?{status:"upgrade",prev:n}:{status:"dup",prev:n}:{status:"new",prev:null}}function N0(i,e,t,n=Math.random,s={}){let r=s.owned&&typeof s.owned.has=="function"?s.owned:null,a=xs.filter(m=>m.min<=i).map(m=>({edition:m,series:pr.filter(v=>(t.get(nh(e,v.id,m.id))||0)<m.cap)})).filter(m=>m.series.length);if(!a.length)throw Error("\u9019\u9996\u6B4C\u7684\u53EF\u7528\u7248\u672C\u5DF2\u5168\u90E8\u767C\u884C\u5B8C\u7562\u3002");if(!!(s.pity&&r)){let m=a.map(v=>({...v,series:v.series.filter(p=>!r.has(p.id))})).filter(v=>v.series.length);m.length&&(a=m)}let l=n()*a.reduce((m,v)=>m+v.edition.weight,0),c=a[a.length-1];for(let m of a)if(l-=m.edition.weight,l<0){c=m;break}let h=m=>r&&!r.has(m.id)?pd:1,f=n()*c.series.reduce((m,v)=>m+h(v),0),u=c.series[c.series.length-1];for(let m of c.series)if(f-=h(m),f<0){u=m;break}let d=nh(e,u.id,c.edition.id);return{series:u,edition:c.edition,key:d,number:(t.get(d)||0)+1,isNew:r?!r.has(u.id):null}}function O0({song:i,singer:e,key:t,score:n,stats:s,seriesId:r,look:a,editionId:o="ST",number:l=0,seed:c=1,mintId:h=null,achievements:f=[],createdAt:u=null,sample:d=!0,badges:m=null,detailLabels:v=null,detailShort:p=null,source:g=null}){let x=Di(r)||pr[0];return n=ur(n),{v:ld,song:i,singer:e,key:t||"",score:n,stats:s.map(ur),grade:fr(n).id,badges:Array.isArray(m)&&m.length?m.filter(_=>gr[_]).slice(0,3):fd(s),detailLabels:Array.isArray(v)&&v.length===3?v.map(String):mr,detailShort:Array.isArray(p)&&p.length===3?p.map(String):["PIT","RHY","STB"],...g?{source:g}:{},seriesId:x.id,look:{...a||x.look},custom:!!a,editionId:o,number:l,cap:dr(o).cap,seed:c>>>0,mintId:h,achievements:f,createdAt:u,sample:d}}function F0(i=Math.random){let e=t=>{let n=Object.keys(t);return n[Math.floor(i()*n.length)]};return{background:e(cd),frame:e(hd),pattern:e(ud),palette:e(As)}}function Ie(i,e,t){let n=globalThis.window?.I18n,s=n?.catalogs?.[n.current()]?.["practice.cards."+i];return s?t?s.replace(/\{(\w+)\}/g,(r,a)=>t[a]??r):s:e}function Va(i){let e=i>>>0||1;return()=>{e|=0,e=e+1831565813|0;let t=Math.imul(e^e>>>15,1|e);return t=t+Math.imul(t^t>>>7,61|t)^t,((t^t>>>14)>>>0)/4294967296}}function Bt(i=1e3,e=1400){let t=document.createElement("canvas");return t.width=i,t.height=e,t}function oh(i){let e=i.replace("#",""),t=parseInt(e.length===3?e.split("").map(n=>n+n).join(""):e,16);return[t>>16&255,t>>8&255,t&255]}function q(i,e=1){let[t,n,s]=oh(i);return`rgba(${t},${n},${s},${e})`}function mt(i,e,t){let n=oh(i),s=oh(e);return"#"+n.map((r,a)=>Math.round(r+(s[a]-r)*t).toString(16).padStart(2,"0")).join("")}function vn(i,e){return mt(i,"#ffffff",e)}function ct(i,e){return mt(i,"#000000",e)}function Le(i,e,t,n,s,r,a=!1){r=Math.min(r,n/2,s/2),a||i.beginPath(),i.moveTo(e+r,t),i.arcTo(e+n,t,e+n,t+s,r),i.arcTo(e+n,t+s,e,t+s,r),i.arcTo(e,t+s,e,t,r),i.arcTo(e,t,e+n,t,r),i.closePath()}function _n(i,e,t,n,s,r,a=!1){a||i.beginPath(),i.moveTo(e+r,t),i.lineTo(e+n-r,t),i.lineTo(e+n,t+r),i.lineTo(e+n,t+s-r),i.lineTo(e+n-r,t+s),i.lineTo(e+r,t+s),i.lineTo(e,t+s-r),i.lineTo(e,t+r),i.closePath()}function bt(i,e){i.beginPath(),e.forEach(([t,n],s)=>s?i.lineTo(t,n):i.moveTo(t,n)),i.closePath()}var B0={sans:'"Noto Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif',serif:'"Noto Serif TC", "Noto Sans TC", "PMingLiU", serif',num:'"Barlow Condensed", "Noto Sans TC", sans-serif',deco:'"Cinzel", "Noto Serif TC", serif',wide:'"Unbounded", "Barlow Condensed", "Noto Sans TC", sans-serif'};function en(i,e,t="sans",n=!1){return`${n?"italic ":""}${i} ${Math.round(e)}px ${B0[t]}`}function gd(i,e,t,n,s,r,a="sans",o=!1,l=0){let c=n;for(;c>s&&(i.font=en(r,c,a,o),!(i.measureText(e).width+l*c*Math.max(0,[...e].length-1)<=t));)c-=2;return i.font=en(r,c,a,o),c}function Ha(i,e,t){if(i.measureText(e).width<=t)return e;let n=[...e];for(;n.length>1&&i.measureText(n.join("")+"\u2026").width>t;)n.pop();return n.join("")+"\u2026"}function vd(i,e,t,n,s,r="left"){let a=[...e],o=a.map(f=>i.measureText(f).width),l=o.reduce((f,u)=>f+u,0)+s*(a.length-1),c=r==="center"?t-l/2:r==="right"?t-l:t,h=i.textAlign;return i.textAlign="left",a.forEach((f,u)=>{i.fillText(f,c,n),c+=o[u]+s}),i.textAlign=h,l}function an(i,e,t,n,s,r,a=1){let o=i.createLinearGradient(e,t,n,s),l=a;return o.addColorStop(0,ct(r,.35*l)),o.addColorStop(.18,vn(r,.55*l)),o.addColorStop(.32,ct(r,.15*l)),o.addColorStop(.5,vn(r,.25*l)),o.addColorStop(.68,ct(r,.4*l)),o.addColorStop(.84,vn(r,.45*l)),o.addColorStop(1,ct(r,.25*l)),o}function vr(i,e,t,n,s,r=1){let a=i.createLinearGradient(e,t,n,s);return["#ffb3d9","#ffe7a3","#b8ffd9","#a8e6ff","#d2b8ff","#ffb3d9"].forEach((o,l,c)=>a.addColorStop(l/(c.length-1),q(o,r))),a}function Cn(i,e,t,n,s=.18){i.beginPath();for(let r=0;r<8;r++){let a=r*Math.PI/4-Math.PI/2,o=r%2?n*s:n;i.lineTo(e+Math.cos(a)*o,t+Math.sin(a)*o)}i.closePath()}function zt(i,e,t,n,s,r=1){let a=i.createRadialGradient(e,t,0,e,t,n);a.addColorStop(0,q(s,r)),a.addColorStop(.4,q(s,r*.35)),a.addColorStop(1,q(s,0)),i.fillStyle=a,i.fillRect(e-n,t-n,n*2,n*2)}async function Ga(i,e){if(!document.fonts)return;let t=i.join("")+"0123456789.%/\xB7ELITESANDSCOREN RSSRURLR";await Promise.all(e.map(n=>document.fonts.load(n,t).catch(()=>null)))}function di(i,e,t=e.mid,n=e.deep){let s=i.createLinearGradient(0,0,0,1400);s.addColorStop(0,t),s.addColorStop(1,n),i.fillStyle=s,i.fillRect(0,0,1e3,1400)}function xn(i,e=.55,t=.45){let n=i.createRadialGradient(1e3/2,1400*t,1e3*.25,1e3/2,1400*t,1e3*.95);n.addColorStop(0,"rgba(0,0,0,0)"),n.addColorStop(1,`rgba(0,0,0,${e})`),i.fillStyle=n,i.fillRect(0,0,1e3,1400)}function lh(i,e,t,n,s,r,a=0,o=1400,l=.35){i.save(),i.globalCompositeOperation="screen";for(let c=0;c<t;c++){let h=e()*1e3,f=a+e()*(o-a),u=s+e()*(r-s),d=n[c%n.length],m=i.createRadialGradient(h,f,u*.55,h,f,u);m.addColorStop(0,q(d,l*(.35+e()*.65))),m.addColorStop(.85,q(d,l*.5)),m.addColorStop(1,q(d,0)),i.fillStyle=m,i.beginPath(),i.arc(h,f,u,0,Math.PI*2),i.fill()}i.restore()}function ch(i,e,t,n="#ffffff",s=2.2,r=1400){i.save();for(let a=0;a<t;a++){let o=e()*1e3,l=e()*r,c=Math.pow(e(),3)*s+.4;i.fillStyle=q(n,.3+e()*.7),i.beginPath(),i.arc(o,l,c,0,Math.PI*2),i.fill()}i.restore()}function _d(i,e,t,n,s=22,r=1400){i.save(),i.globalCompositeOperation="screen";for(let a=0;a<t;a++){let o=e()*1e3,l=e()*r,c=6+e()*s;zt(i,o,l,c*1.6,n,.35),i.fillStyle=q("#ffffff",.9),Cn(i,o,l,c,.12),i.fill()}i.restore()}function Wa(i,e,t,n,s){let r=i.createLinearGradient(0,e,0,e+t);r.addColorStop(0,q(n,0)),r.addColorStop(.5,q(n,s)),r.addColorStop(1,q(n,0)),i.fillStyle=r,i.fillRect(0,e,1e3,t)}var hh={stage(i,e,t){di(i,e,ct(e.mid,.25),e.deep),zt(i,1e3*.5,1400*.42,1e3*.75,e.hi,.55),i.save(),i.globalCompositeOperation="screen",i.filter="blur(14px)";let n=5;for(let r=0;r<n;r++){let a=1e3*(.08+r*.21)+(t()-.5)*60,o=1e3*.5+(a-1e3*.5)*.25+(t()-.5)*200,l=i.createLinearGradient(a,-40,o,1400*.9),c=r%2?e.accent:e.accent2;l.addColorStop(0,q(c,.55)),l.addColorStop(.6,q(c,.12)),l.addColorStop(1,q(c,0)),i.fillStyle=l,bt(i,[[a-14,-40],[a+14,-40],[o+150,1400*.95],[o-150,1400*.95]]),i.fill()}i.filter="none";for(let r=0;r<n;r++)zt(i,1e3*(.08+r*.21),8,70,"#ffffff",.7);i.restore(),Wa(i,1400*.62,1400*.4,e.accent,.16);let s=i.createRadialGradient(1e3/2,1400*1.02,10,1e3/2,1400*1.02,1e3*.8);s.addColorStop(0,q(e.accent,.35)),s.addColorStop(1,q(e.accent,0)),i.fillStyle=s,i.fillRect(0,1400*.6,1e3,1400*.4),i.save(),i.globalCompositeOperation="screen";for(let r=0;r<260;r++)i.fillStyle=q("#ffffff",t()*.5),i.beginPath(),i.arc(t()*1e3,t()*1400*.9,t()*1.8+.3,0,7),i.fill();i.restore(),lh(i,t,18,[e.accent,e.accent2,"#ffffff"],20,60,1400*.55,1400,.25),xn(i,.6)},skyline(i,e,t){let n=i.createLinearGradient(0,0,0,1400);n.addColorStop(0,e.deep),n.addColorStop(.45,e.mid),n.addColorStop(.72,mt(e.hi,e.accent2,.35)),n.addColorStop(1,e.deep),i.fillStyle=n,i.fillRect(0,0,1e3,1400),ch(i,t,140,"#ffffff",1.6,1400*.5),zt(i,1e3*.72,1400*.2,240,e.accent2,.45),i.fillStyle=q("#ffffff",.9),i.beginPath(),i.arc(1e3*.72,1400*.2,46,0,7),i.fill(),zt(i,1e3*.5,1400*.74,1e3*.8,e.accent,.35);let s=(r,a,o,l,c)=>{let h=-20;for(;h<1020;){let f=40+t()*90*c,u=a*(.35+t()*.65);i.fillStyle=o,i.fillRect(h,r-u,f,u+400),t()<.3&&i.fillRect(h+f*.4,r-u-40*c,4,40*c);for(let d=r-u+14;d<r-8;d+=16*c)for(let m=h+8;m<h+f-8;m+=12*c)t()<.32&&(i.fillStyle=q(t()<.7?e.accent2:"#ffffff",l*(.4+t()*.6)),i.fillRect(m,d,5*c,7*c));h+=f+4}};s(1400*.8,1400*.32,mt(e.mid,e.deep,.4),.45,.8),s(1400*.9,1400*.42,ct(e.deep,.2),.75,1.15),lh(i,t,26,[e.accent,e.accent2,"#fff2c0"],18,52,1400*.55,1400,.4),xn(i,.5)},cosmos(i,e,t){di(i,e,e.deep,ct(e.deep,.3)),i.save(),i.globalCompositeOperation="screen",i.filter="blur(40px)";for(let s=0;s<9;s++){let r=[e.hi,e.accent,e.accent2][s%3],a=1e3*(.2+t()*.6),o=1400*(.15+t()*.7),l=160+t()*260,c=i.createRadialGradient(a,o,0,a,o,l);c.addColorStop(0,q(r,.45)),c.addColorStop(1,q(r,0)),i.fillStyle=c,i.beginPath(),i.ellipse(a,o,l*1.4,l*.7,t()*3,0,7),i.fill()}i.filter="none",i.globalCompositeOperation="source-over",i.filter="blur(26px)",i.strokeStyle=q(ct(e.deep,.4),.7),i.lineWidth=90,i.beginPath(),i.moveTo(-50,1400*.7),i.bezierCurveTo(1e3*.3,1400*.45,1e3*.6,1400*.62,1050,1400*.3),i.stroke(),i.filter="none",i.restore(),ch(i,t,650,"#ffffff",2),i.save(),i.strokeStyle=q(e.accent,.45),i.lineWidth=1.6;let n=Array.from({length:7},()=>[1e3*(.1+t()*.8),1400*(.08+t()*.5)]).sort((s,r)=>s[0]-r[0]);i.beginPath(),n.forEach(([s,r],a)=>a?i.lineTo(s,r):i.moveTo(s,r)),i.stroke(),n.forEach(([s,r])=>{zt(i,s,r,16,e.accent,.8),i.fillStyle="#fff",i.beginPath(),i.arc(s,r,3,0,7),i.fill()}),i.restore(),_d(i,t,9,e.accent2,20),xn(i,.45)},cathedral(i,e,t){di(i,e,ct(e.mid,.2),e.deep);let n=1e3/2,s=1400*.3,r=1e3*.46;i.save(),zt(i,n,s,r*1.5,e.accent,.4),i.translate(n,s);let a=(l,c,h,f,u)=>{i.strokeStyle=q(h,f),i.lineWidth=u,i.beginPath(),i.arc(0,0,l,0,7),i.stroke()},o=16;for(let l=0;l<o;l++){let c=l/o*Math.PI*2,h=(l+1)/o*Math.PI*2;for(let f=0;f<3;f++){let u=r*(.25+f*.25),d=r*(.5+f*.25),m=[e.hi,e.accent,e.accent2,mt(e.hi,e.accent2,.5)][(l+f)%4];i.fillStyle=q(m,.18+t()*.22),i.beginPath(),i.arc(0,0,d-4,c+.02,h-.02),i.arc(0,0,u+4,h-.02,c+.02,!0),i.closePath(),i.fill()}}i.globalCompositeOperation="screen";for(let l=0;l<o;l++){let c=l/o*Math.PI*2;i.strokeStyle=q(e.accent,.5),i.lineWidth=3,i.beginPath(),i.moveTo(Math.cos(c)*r*.25,Math.sin(c)*r*.25),i.lineTo(Math.cos(c)*r,Math.sin(c)*r),i.stroke(),i.beginPath(),i.arc(Math.cos(c+Math.PI/o)*r*.62,Math.sin(c+Math.PI/o)*r*.62,r*.12,0,7),i.stroke()}a(r,0,e.accent,.7,5),a(r*.75,0,e.accent,.4,2),a(r*.5,0,e.accent,.5,3),a(r*.25,0,e.accent,.7,4),zt(i,0,0,r*.3,"#ffffff",.5),i.restore(),i.save(),i.globalCompositeOperation="screen",i.filter="blur(18px)";for(let l=0;l<7;l++){let c=n+(l-3)*60,h=n+(l-3)*230,f=i.createLinearGradient(0,s,0,1400);f.addColorStop(0,q(e.accent2,.22)),f.addColorStop(1,q(e.accent2,0)),i.fillStyle=f,bt(i,[[c-18,s],[c+18,s],[h+60,1400],[h-60,1400]]),i.fill()}i.filter="none",i.restore(),i.save();for(let l of[0,1]){let c=l?880:0,h=i.createLinearGradient(c,0,c+120,0);h.addColorStop(l?1:0,q(ct(e.deep,.5),.95)),h.addColorStop(l?0:1,q(e.deep,0)),i.fillStyle=h,i.fillRect(c,0,120,1400)}i.restore(),Wa(i,1400*.65,1400*.4,e.accent,.12),xn(i,.55,.35)},glitch(i,e,t){di(i,e,e.deep,ct(e.deep,.2)),i.strokeStyle=q(e.accent,.08),i.lineWidth=1;for(let n=0;n<1e3;n+=40)i.beginPath(),i.moveTo(n,0),i.lineTo(n,1400),i.stroke();for(let n=0;n<1400;n+=40)i.beginPath(),i.moveTo(0,n),i.lineTo(1e3,n),i.stroke();zt(i,1e3*.5,1400*.42,1e3*.7,e.hi,.5),i.save(),i.globalCompositeOperation="screen";for(let n=0;n<70;n++){let s=t()*1400,r=4+Math.pow(t(),2)*50,a=t()*1e3*.8-100,o=80+t()*520,l=[e.accent,e.accent2,"#ff3d7f","#3dfcff"][n%4];i.fillStyle=q(l,.05+t()*.22),i.fillRect(a,s,o,r)}for(let n=0;n<160;n++){let s=[8,12,16,24][Math.floor(t()*4)],r=Math.floor(t()*1e3/s)*s,a=Math.floor((.05+t()*.9)*1400/s)*s;i.fillStyle=q(t()<.5?e.accent:e.accent2,.1+t()*.35),i.fillRect(r,a,s-2,s-2)}for(let n=0;n<6;n++){let s=t()*1400;i.fillStyle=q("#ff2a6d",.18),i.fillRect(0,s,1e3,3),i.fillStyle=q("#05d9e8",.18),i.fillRect(0,s+5,1e3,3)}i.restore(),i.fillStyle="rgba(0,0,0,.18)";for(let n=0;n<1400;n+=4)i.fillRect(0,n,1e3,1.5);xn(i,.55)},petals(i,e,t){let n=i.createLinearGradient(0,0,1e3*.3,1400);n.addColorStop(0,mt(e.hi,e.accent,.25)),n.addColorStop(.55,e.mid),n.addColorStop(1,e.deep),i.fillStyle=n,i.fillRect(0,0,1e3,1400),zt(i,1e3*.2,1400*.05,1e3*.9,e.accent2,.5),i.save(),i.globalCompositeOperation="screen",i.filter="blur(22px)";for(let r=0;r<4;r++)i.fillStyle=q("#ffffff",.08),bt(i,[[1e3*(.05+r*.12),0],[1e3*(.12+r*.12),0],[1e3*(.6+r*.15),1400],[1e3*(.45+r*.15),1400]]),i.fill();i.restore();let s=(r,a,o,l,c,h,f)=>{i.save(),i.translate(r,a),i.rotate(l),f&&(i.filter=`blur(${f}px)`);let u=i.createLinearGradient(-o,0,o,0);u.addColorStop(0,q(c,h)),u.addColorStop(1,q(vn(c,.5),h)),i.fillStyle=u,i.beginPath(),i.moveTo(0,-o),i.bezierCurveTo(o*.9,-o*.6,o*.7,o*.7,0,o),i.bezierCurveTo(-o*.7,o*.7,-o*.9,-o*.6,-o*.15,-o*.85),i.lineTo(0,-o*.7),i.closePath(),i.fill(),i.restore()};for(let r=0;r<70;r++)s(t()*1e3,t()*1400,8+t()*12,t()*7,e.accent,.35+t()*.3,1.5);for(let r=0;r<30;r++)s(t()*1e3,t()*1400,16+t()*16,t()*7,e.accent,.6+t()*.3,0);for(let r=0;r<7;r++)s(t()*1e3,t()*1400,40+t()*40,t()*7,vn(e.accent,.2),.5,10);lh(i,t,16,[e.accent2,"#ffffff"],14,40,0,1400,.3),xn(i,.45)},tides(i,e,t){let n=i.createLinearGradient(0,0,0,1400);n.addColorStop(0,mt(e.hi,e.accent,.35)),n.addColorStop(.35,e.mid),n.addColorStop(1,ct(e.deep,.3)),i.fillStyle=n,i.fillRect(0,0,1e3,1400),i.save(),i.globalCompositeOperation="screen",i.filter="blur(16px)";for(let s=0;s<9;s++){let r=t()*1e3,a=20+t()*70,o=(t()-.5)*300,l=i.createLinearGradient(0,0,0,1400*.85);l.addColorStop(0,q(e.accent2,.3)),l.addColorStop(1,q(e.accent2,0)),i.fillStyle=l,bt(i,[[r,-20],[r+a,-20],[r+a*2.4+o,1400*.85],[r-a*.6+o,1400*.85]]),i.fill()}i.filter="none",i.lineWidth=2.2;for(let s=0;s<2;s++){i.strokeStyle=q(s?e.accent2:e.accent,.22);for(let r=0;r<26;r++){let a=r*26+t()*10;i.beginPath();for(let o=0;o<=1e3;o+=20){let l=a+Math.sin(o*.015+r*1.7+s)*18+Math.sin(o*.041+r)*8;o?i.lineTo(o,l):i.moveTo(o,l)}i.stroke()}}i.restore(),i.save();for(let s=0;s<60;s++){let r=t()*1e3,a=1400*(.3+t()*.7),o=2+Math.pow(t(),2)*16;i.strokeStyle=q("#ffffff",.25+t()*.35),i.lineWidth=1.5,i.beginPath(),i.arc(r,a,o,0,7),i.stroke(),i.fillStyle=q("#ffffff",.5),i.beginPath(),i.arc(r-o*.35,a-o*.35,o*.22,0,7),i.fill()}i.restore(),xn(i,.6,.3)},sunburst(i,e,t){di(i,e,e.mid,e.deep);let n=1e3/2,s=1400*.36;i.save(),i.translate(n,s);let r=36;for(let a=0;a<r;a++){let o=a/r*Math.PI*2;i.fillStyle=q(a%2?e.hi:e.accent,a%2?.16:.12),i.beginPath(),i.moveTo(0,0),i.arc(0,0,1400*1.2,o,o+Math.PI/r),i.closePath(),i.fill()}i.restore(),zt(i,n,s,1e3*.9,e.accent,.45),zt(i,n,s,1e3*.35,"#fff6dc",.55),i.save(),i.globalCompositeOperation="screen";for(let a=1;a<=6;a++)i.strokeStyle=q(a%2?e.accent2:e.accent,.35/a*2),i.lineWidth=2+(6-a),i.beginPath(),i.arc(n,s,110+a*70+t()*20,0,7),i.stroke();i.setLineDash([4,14]),i.strokeStyle=q("#ffffff",.45),i.lineWidth=3,i.beginPath(),i.arc(n,s,300,0,7),i.stroke(),i.setLineDash([]),i.restore(),_d(i,t,6,e.accent,16,1400*.7),Wa(i,1400*.6,1400*.5,e.deep,.6),xn(i,.5,.36)},aurora(i,e,t){let n=i.createLinearGradient(0,0,0,1400);n.addColorStop(0,ct(e.deep,.3)),n.addColorStop(.6,e.mid),n.addColorStop(1,e.deep),i.fillStyle=n,i.fillRect(0,0,1e3,1400),ch(i,t,300,"#ffffff",1.8,1400*.75),i.save(),i.globalCompositeOperation="screen";for(let r=0;r<3;r++){let a=[e.accent,e.accent2,e.hi][r],o=1400*(.18+r*.12),l=80+t()*60,c=t()*6,h=.004+t()*.004;for(let f=-20;f<1020;f+=5){let u=o+Math.sin(f*h+c)*l+Math.sin(f*h*2.7+c)*l*.3,d=220+Math.sin(f*.02+c)*90,m=i.createLinearGradient(0,u-d,0,u+30);m.addColorStop(0,q(a,0)),m.addColorStop(.75,q(a,.07)),m.addColorStop(.95,q(vn(a,.4),.16)),m.addColorStop(1,q(a,0)),i.fillStyle=m,i.fillRect(f,u-d,6,d+30)}}i.restore();let s=(r,a,o)=>{i.fillStyle=o,i.beginPath(),i.moveTo(0,1400);let l=0;for(i.lineTo(0,r);l<1e3;)l+=60+t()*120,i.lineTo(l,r-t()*a);i.lineTo(1e3,1400),i.closePath(),i.fill()};s(1400*.78,160,mt(e.mid,e.deep,.5)),s(1400*.88,120,ct(e.deep,.3)),Wa(i,1400*.7,1400*.2,e.accent,.12),xn(i,.45)},equalizer(i,e,t){di(i,e,e.deep,ct(e.deep,.3)),zt(i,1e3/2,1400*.8,1e3*.9,e.hi,.45),i.save(),i.strokeStyle=q(e.accent,.18),i.lineWidth=1.5;let n=1400*.66;for(let a=-14;a<=14;a++)i.beginPath(),i.moveTo(1e3/2+a*12,n),i.lineTo(1e3/2+a*160,1400),i.stroke();for(let a=0;a<12;a++){let o=n+Math.pow(a/12,2)*(1400-n);i.beginPath(),i.moveTo(0,o),i.lineTo(1e3,o),i.stroke()}i.restore();let s=30,r=1e3/s;i.save(),i.globalCompositeOperation="screen";for(let a=0;a<s;a++){let o=Math.sin(a/s*Math.PI)*.8+.2,l=(.25+t()*.75)*o*1400*.42,c=a*r+4,h=n-l,f=i.createLinearGradient(0,h,0,n);f.addColorStop(0,q(e.accent2,.85)),f.addColorStop(1,q(e.accent,.2));for(let u=n-10;u>h;u-=14)i.fillStyle=f,i.fillRect(c,u,r-8,10);i.fillStyle=q(e.accent,.12),i.fillRect(c,n+4,r-8,l*.3)}i.strokeStyle=q("#ffffff",.7),i.lineWidth=3,i.shadowColor=e.accent,i.shadowBlur=20,i.beginPath();for(let a=0;a<=1e3;a+=4){let o=1400*.3+Math.sin(a*.03)*Math.sin(a*.006)*90+Math.sin(a*.11)*12;a?i.lineTo(a,o):i.moveTo(a,o)}i.stroke(),i.restore(),xn(i,.5)},vinyl(i,e,t){di(i,e,e.mid,e.deep);let n=1e3*.5,s=1400*.46,r=1e3*.78;i.save(),i.fillStyle="#07070b",i.beginPath(),i.arc(n,s,r,0,7),i.fill();for(let o=r*.32;o<r;o+=3.2)i.strokeStyle=`rgba(255,255,255,${.025+t()*.035})`,i.lineWidth=1,i.beginPath(),i.arc(n,s,o,0,7),i.stroke();if(i.createConicGradient){let o=i.createConicGradient(-.6,n,s),l=e.accent;o.addColorStop(0,q(l,0)),o.addColorStop(.06,q(l,.35)),o.addColorStop(.12,q(l,0)),o.addColorStop(.5,q(l,0)),o.addColorStop(.56,q(e.accent2,.3)),o.addColorStop(.62,q(l,0)),o.addColorStop(1,q(l,0)),i.globalCompositeOperation="screen",i.fillStyle=o,i.beginPath(),i.arc(n,s,r,0,7),i.arc(n,s,r*.3,0,7,!0),i.fill()}i.globalCompositeOperation="source-over";let a=i.createRadialGradient(n,s,0,n,s,r*.3);a.addColorStop(0,vn(e.hi,.2)),a.addColorStop(1,e.hi),i.fillStyle=a,i.beginPath(),i.arc(n,s,r*.3,0,7),i.fill(),i.strokeStyle=q(e.accent2,.6),i.lineWidth=3,i.beginPath(),i.arc(n,s,r*.27,0,7),i.stroke(),i.fillStyle=e.deep,i.beginPath(),i.arc(n,s,14,0,7),i.fill(),i.restore(),zt(i,1e3*.15,1400*.1,500,e.accent,.3),xn(i,.6)},prism(i,e,t){di(i,e,e.mid,e.deep);let n=7,s=10,r=[];for(let c=0;c<=s;c++)for(let h=0;h<=n;h++){let f=h===0||c===0||h===n||c===s;r.push([h/n*1e3+(f?0:(t()-.5)*90),c/s*1400+(f?0:(t()-.5)*90)])}let a=(c,h)=>r[h*(n+1)+c],o=[-.6,-.8];for(let c=0;c<s;c++)for(let h=0;h<n;h++){let f=(h+c)%2?[[a(h,c),a(h+1,c),a(h,c+1)],[a(h+1,c),a(h+1,c+1),a(h,c+1)]]:[[a(h,c),a(h+1,c),a(h+1,c+1)],[a(h,c),a(h+1,c+1),a(h,c+1)]];for(let u of f){let d=(u[0][0]+u[1][0]+u[2][0])/3,m=(u[0][1]+u[1][1]+u[2][1])/3,v=.5+.5*((d/1e3-.5)*o[0]+(m/1400-.5)*o[1])+(t()-.5)*.35,p=mt(mt(e.deep,e.hi,Math.max(0,Math.min(1,v))),e.accent,t()*.18);i.fillStyle=p,bt(i,u),i.fill(),i.strokeStyle=q(e.accent2,.18),i.lineWidth=1.2,i.stroke()}}i.save(),i.globalCompositeOperation="screen",i.filter="blur(10px)";let l=i.createLinearGradient(0,1400*.2,1e3,1400*.6);["#ff7ab8","#ffd36b","#7affc0","#6bd3ff","#b87aff"].forEach((c,h)=>l.addColorStop(.3+h*.1,q(c,.22))),l.addColorStop(0,"rgba(0,0,0,0)"),l.addColorStop(1,"rgba(0,0,0,0)"),i.fillStyle=l,bt(i,[[0,1400*.32],[1e3,1400*.12],[1e3,1400*.3],[0,1400*.5]]),i.fill(),i.restore(),zt(i,1e3*.5,1400*.38,1e3*.6,e.accent2,.3),xn(i,.5)}};var ys={pinstripe(i){i.strokeStyle="#fff",i.lineWidth=3.2;for(let e=-1400;e<2400;e+=15)i.beginPath(),i.moveTo(e,0),i.lineTo(e+1400*.6,1400),i.stroke()},checker(i){i.save(),i.translate(1e3/2,1400/2),i.rotate(Math.PI/4);for(let t=-1400;t<1400;t+=46)for(let n=-1400;n<1400;n+=46)(n+t)/46%2===0?(i.fillStyle="#fff",i.fillRect(n+2,t+2,42,42)):(i.fillStyle="#5a5a5a",i.fillRect(n+2,t+2,42,42));i.restore()},dust(i,e){for(let t=0;t<26e3;t++){let n=Math.floor(120+e()*135);i.fillStyle=`rgb(${n},${n},${n})`,i.fillRect(e()*1e3,e()*1400,1.6+e()*1.8,1.6+e()*1.8)}},stardust(i,e){for(let t=0;t<700;t++){let n=Math.floor(110+e()*145);i.fillStyle=`rgb(${n},${n},${n})`;let s=3+Math.pow(e(),3)*18;Cn(i,e()*1e3,e()*1400,s,.22),i.fill()}for(let t=0;t<5e3;t++)i.fillStyle="#888",i.fillRect(e()*1e3,e()*1400,1.5,1.5)},mosaic(i,e){let n=1e3/4,s=1400/4,a=Array.from({length:260},()=>[e()*n,e()*s,60+Math.floor(e()*195)]),o=i.createImageData(n,s),l=o.data,c=24,h=new Map;a.forEach((u,d)=>{let m=Math.floor(u[0]/c)+","+Math.floor(u[1]/c);(h.get(m)||h.set(m,[]).get(m)).push(d)});for(let u=0;u<s;u++)for(let d=0;d<n;d++){let m=1e9,v=1e9,p=0,g=Math.floor(d/c),x=Math.floor(u/c);for(let w=-2;w<=2;w++)for(let b=-2;b<=2;b++){let L=h.get(g+b+","+(x+w));if(L)for(let k of L){let A=a[k][0]-d,S=a[k][1]-u,F=A*A+S*S;F<m?(v=m,m=F,p=k):F<v&&(v=F)}}let y=Math.sqrt(v)-Math.sqrt(m)<.9?20:a[p][2],P=(u*n+d)*4;l[P]=l[P+1]=l[P+2]=y,l[P+3]=255}let f=document.createElement("canvas");f.width=n,f.height=s,f.getContext("2d").putImageData(o,0,0),i.imageSmoothingEnabled=!1,i.drawImage(f,0,0,1e3,1400),i.imageSmoothingEnabled=!0},hex(i){let t=Math.sqrt(3)*30;for(let n=-1,s=0;s<1400+t;n++,s=n*t*.5)for(let r=n%2?1.5*30:0;r<1e3+30*3;r+=3*30){i.beginPath();for(let o=0;o<6;o++){let l=o*Math.PI/3;i.lineTo(r+Math.cos(l)*27,s+Math.sin(l)*27)}i.closePath();let a=90+(r*7+s*13)%160;i.fillStyle=`rgb(${a},${a},${a})`,i.fill()}},ripple(i){let e=1e3*.5,t=1400*.36;for(let n=2e3;n>0;n-=9){let s=Math.floor(128+127*Math.sin(n*.09));i.fillStyle=`rgb(${s},${s},${s})`,i.beginPath(),i.arc(e,t,n,0,7),i.fill()}},bands(i){let e=i.createLinearGradient(0,0,1e3,1400);for(let t=0;t<=24;t++){let n=Math.floor(128+127*Math.sin(t*1.3));e.addColorStop(t/24,`rgb(${n},${n},${n})`)}i.fillStyle=e,i.fillRect(0,0,1e3,1400)}};var xd=i=>/[぀-ヿ㐀-鿿豈-﫿]/.test(i);function An(i,e,t,{align:n="right",size:s=40,dark:r=!1,label:a=!0}={}){let o=i.info,l=r?"#16181f":o.sample?"#d7dce6":o.edition.color;return a&&i.text(o.audience?Ie("print.fan","FAN EDITION"):o.sample?Ie("print.sample","\u5C55\u793A\u6A23\u672C \xB7 \u672A\u767C\u884C"):Ie("print.limited","LIMITED")+" \xB7 "+o.edition.en,e,t-s*.95,{size:s*.36,weight:700,fill:r?"rgba(20,22,30,.7)":"rgba(255,255,255,.72)",align:n,halo:r?null:"rgba(0,0,0,.6)",blur:6,spacing:.08}),i.text(o.serial,e,t,{size:s,weight:800,fam:"num",fill:l,align:n,halo:r?null:"rgba(0,0,0,.7)",blur:10,ink:o.tier>=4&&!r?.7:0})}function Rn(i){return i.edition.name}function yn(i){return`${i.singer}${i.key?"  \xB7  "+Ie("print.key","KEY")+" "+i.key:""}`}function Zn(i,e,t=.8){i.stroke(e,q(i.accentLine(),t),2.2,{foil:1})}var uh={idol:{box:{cx:500,top:70,h:1560},window:i=>Le(i,30,30,940,1340,26),draw(i){let e=i.info,t=e.pal;i.frame(s=>{Le(s,0,0,1e3,1400,40)}),i.cut(this.window),Zn(i,s=>Le(s,42,42,916,1316,18),.55),i.scrim(30,30,940,360,t.deep,.92,0),i.scrim(30,860,940,510,t.deep,0,.97),i.text("ELITESAND",76,92,{size:26,weight:700,fam:"wide",fill:q(t.ink,.9),halo:null,spacing:.12}),i.text(e.grade.materialEn,924,92,{size:26,weight:600,fam:"num",fill:t.accent,align:"right",halo:null,spacing:.14});let n=i.fitSize(e.title,848,132,64);i.text(e.title,72,120+n*.92,{size:n,fill:t.ink,blur:26,ink:e.tier>=4?.5:0,maxW:848}),i.text(yn(e),76,120+n*.92+56,{size:36,weight:700,fill:q(t.ink,.92),blur:12}),i.gem(150,1088,150),i.text(Ie("print.score","TOTAL SCORE"),924,1060,{size:28,weight:600,fam:"num",fill:t.accent,align:"right",halo:null,spacing:.16}),i.score(928,1236,228,{align:"right"}),i.badges(70,1268,50),i.text(Rn(e),76,1352,{size:26,weight:700,fill:q(t.ink,.75),halo:null}),An(i,924,1354,{size:40,label:!1})}},vinyl:{box:{cx:520,top:40,h:1240},window:i=>Le(i,36,36,928,880,22),draw(i){let e=i.info,t=e.pal;i.frame(c=>Le(c,0,0,1e3,1400,40),{fill:"#0b0b10",foil:0});let n=c=>Le(c,36,940,928,424,22),s=i.ov.createLinearGradient(0,940,0,1364);s.addColorStop(0,mt(t.deep,"#000",.2)),s.addColorStop(1,"#050507"),i.panel(n,s,{protect:.35}),i.ov.save(),n(i.ov),i.ov.clip(),i.ov.strokeStyle=q(t.accent,.06),i.ov.lineWidth=2;for(let c=36;c<1e3;c+=14)i.ov.beginPath(),i.ov.moveTo(c,940),i.ov.lineTo(c,1364),i.ov.stroke();i.ov.restore();let r=850,a=1150,o=232;i.ov.save(),n(i.ov),i.ov.clip(),i.ov.fillStyle="#060608",i.ov.beginPath(),i.ov.arc(r,a,o,0,7),i.ov.fill();for(let c=100;c<o;c+=4)i.ov.strokeStyle=`rgba(255,255,255,${.03+(c%12===0?.05:0)})`,i.ov.lineWidth=1,i.ov.beginPath(),i.ov.arc(r,a,c,0,7),i.ov.stroke();i.ov.restore(),i.frame(c=>{c.save(),n(c),c.clip(),c.beginPath(),c.arc(r,a,o,-.5,.2),c.arc(r,a,o-30,.2,-.5,!0),c.closePath(),c.restore()},{fill:q(t.accent,.18),foil:1}),i.ov.save(),i.ov.fillStyle=mt(t.hi,t.deep,.2),i.ov.beginPath(),i.ov.arc(r,a,102,0,7),i.ov.fill(),i.ov.restore(),i.gem(r,a,150),i.frame(c=>{Le(c,0,0,1e3,1400,40),Le(c,14,14,972,1372,30,!0)},{}),Zn(i,c=>Le(c,24,24,952,1352,28),.9),i.cut(this.window),Zn(i,this.window,.9),i.scrim(36,36,928,220,"#000",.6,0,!0,.3),i.panel(c=>Le(c,36,36,420,70,0),q("#000",.55),{protect:.8}),i.text("ELITESAND  "+e.grade.materialEn,60,82,{size:26,weight:600,fam:"num",fill:t.accent,halo:null,spacing:.12});let l=i.fitSize(e.title,600,104,54);i.text(e.title,70,960+l*.95,{size:l,fill:t.ink,halo:"rgba(0,0,0,.4)",ink:e.tier>=4?.5:0,maxW:600}),i.text(yn(e),72,960+l*.95+46,{size:32,weight:700,fill:q(t.ink,.85),halo:null,maxW:560}),i.text(Ie("print.score","TOTAL SCORE"),72,1176,{size:24,weight:600,fam:"num",fill:t.accent,halo:null,spacing:.16}),i.score(66,1296,176),i.badges(70,1318,38),An(i,930,1352,{size:34,label:!1}),i.text(Rn(e),930,1300,{size:22,weight:700,fill:q(t.ink,.6),align:"right",halo:null})}},ticket:{box:{cx:500,top:140,h:1300},window:i=>Le(i,36,214,928,790,10),draw(i){let e=i.info,t=e.pal,n=mt(t.accent2,"#fffaf0",.72),s=ct(t.deep,.1),r=i.ov.createLinearGradient(0,0,1e3,1400);r.addColorStop(0,n),r.addColorStop(1,mt(n,t.accent,.25)),i.panel(c=>Le(c,0,0,1e3,1400,36),r,{protect:.4}),i.ov.save(),i.ov.strokeStyle=q(t.hi,.12),i.ov.lineWidth=1.2;for(let c=0;c<28;c++){i.ov.beginPath();for(let h=0;h<=1e3;h+=10){let f=1080+c*10+Math.sin(h*.02+c*.5)*12;h?i.ov.lineTo(h,f):i.ov.moveTo(h,f)}i.ov.stroke()}i.ov.restore(),i.frame(c=>{Le(c,0,0,1e3,1400,36),Le(c,16,16,968,1368,26,!0)}),i.cut(this.window),i.stroke(this.window,q(s,.9),4,{foil:.6}),i.text("ADMIT ONE \xB7 LIVE PERFORMANCE",52,66,{size:22,weight:700,fam:"num",fill:q(s,.7),halo:null,spacing:.18}),i.text("NO."+e.series.id.slice(-3)+" \xB7 "+e.grade.materialEn,948,66,{size:22,weight:700,fam:"num",fill:q(s,.7),align:"right",halo:null,spacing:.1});let a=i.fitSize(e.title,896,112,56);i.text(e.title,50,86+a*.88,{size:a,fill:s,halo:null,ink:e.tier>=4?.6:0,maxW:896});let o=1046;i.ov.save(),i.ov.fillStyle=ct(t.deep,.3);for(let c=70;c<950;c+=30)i.ov.beginPath(),i.ov.arc(c,o,6,0,7),i.ov.fill();i.ov.beginPath(),i.ov.arc(0,o,34,0,7),i.ov.arc(1e3,o,34,0,7),i.ov.fill(),i.ov.restore(),i.text(Ie("print.singer","SINGER"),52,1104,{size:22,weight:700,fam:"num",fill:q(s,.6),halo:null,spacing:.18}),i.text(yn(e),52,1146,{size:36,weight:900,fill:s,halo:null,maxW:560}),i.text(Ie("print.score","TOTAL SCORE"),52,1196,{size:22,weight:700,fam:"num",fill:q(s,.6),halo:null,spacing:.18}),i.score(44,1340,168,{dark:!0,italic:!1}),i.gem(850,1150,140),i.text(e.audience?Ie("print.fanShort","FAN"):e.sample?Ie("print.sampleShort","SAMPLE"):"NO.",710,1278,{size:20,weight:700,fam:"num",fill:q(s,.6),halo:null,spacing:.2}),An(i,948,1324,{size:46,dark:!0,label:!1}),i.text(Rn(e),948,1356,{size:20,weight:700,fill:q(s,.6),align:"right",halo:null}),i.ov.save(),i.ov.fillStyle=s;let l=430;for(let c=0;c<46;c++){let h=(c*7919+e.score*13)%3+1.5;i.ov.fillRect(l,1218,h,46),l+=h+3.2}i.ov.restore(),i.badges(430,1290,34,{dark:!0,max:2}),i.scrim(36,820,928,184,t.deep,0,.6,!0,.2)}},prizm:{box:{cx:470,top:60,h:1450},window:i=>_n(i,34,34,932,1332,60),draw(i){let e=i.info,t=e.pal;i.frame(l=>_n(l,0,0,1e3,1400,80)),i.cut(this.window),Zn(i,l=>_n(l,46,46,908,1308,54),.7),i.ov.save(),this.window(i.ov),i.ov.clip(),i.ov.globalCompositeOperation="screen";for(let l=0;l<5;l++)i.ov.fillStyle=q(t.accent,.07+l*.015),bt(i.ov,[[-100+l*70,1400],[80+l*70,1400],[1e3*.45+l*70,0],[1e3*.45-180+l*70,0]]),i.ov.fill();i.ov.restore(),i.scrim(34,900,932,466,"#000",0,.75,!0,.3),i.panel(l=>bt(l,[[34,94],[300,94],[270,196],[34,196]]),an(i.ov,34,94,300,196,ct(t.deep,.2),.4),{protect:.9,foil:.3}),i.text("ELITESAND",56,138,{size:30,weight:700,fam:"wide",fill:"#fff",halo:null}),i.text("ARCHIVE \xB7 "+("NO."+e.series.id.slice(-3)),56,178,{size:22,weight:600,fam:"num",fill:t.accent,halo:null,spacing:.12}),i.panel(l=>bt(l,[[710,94],[966,94],[966,186],[738,186]]),"rgba(0,0,0,.6)",{protect:.9}),An(i,940,168,{size:50,label:!1}),i.text(e.sample?Ie("print.sampleShort","SAMPLE"):e.edition.en,734,128,{size:20,weight:700,fam:"num",fill:"rgba(255,255,255,.75)",halo:null,spacing:.12});let n=l=>bt(l,[[34,1040],[780,1040],[730,1196],[34,1196]]);i.frame(n,{protect:.2}),i.panel(l=>bt(l,[[34,1052],[764,1052],[720,1184],[34,1184]]),q(ct(t.deep,.35),.94),{protect:.9});let s=i.fitSize(e.title,620,96,50,900,"sans",!0);i.text(e.title,64,1118+s*.36,{size:s,italic:!0,fill:"#fff",halo:null,ink:e.tier>=4?.6:0,maxW:620}),i.text(yn(e),64,1030,{size:34,weight:900,italic:!0,fill:"#fff",blur:14});let r=820,a=1140,o=l=>bt(l,[[r,a-160],[r+140,a-90],[r+140,a+90],[r,a+160],[r-140,a+90],[r-140,a-90]]);i.frame(o),i.panel(l=>bt(l,[[r,a-140],[r+122,a-79],[r+122,a+79],[r,a+140],[r-122,a+79],[r-122,a-79]]),"#0b0d14",{protect:.95}),i.text(e.grade.id+" \xB7 "+e.grade.label,r,a-62,{size:26,weight:700,fill:e.grade.color,align:"center",halo:null}),i.score(r,a+58,118,{align:"center"}),i.text("/ 100",r,a+104,{size:24,weight:600,fam:"num",fill:"rgba(255,255,255,.6)",align:"center",halo:null}),i.badges(64,1240,46),i.text(Rn(e),64,1338,{size:26,weight:700,fill:"rgba(255,255,255,.8)",blur:6})}},arch:{box:{cx:500,top:110,h:1300},window:i=>{i.beginPath(),i.moveTo(80,1e3),i.lineTo(80,520),i.arc(500,520,420,Math.PI,0),i.lineTo(920,1e3),i.closePath()},draw(i){let e=i.info,t=e.pal,n=i.ov.createLinearGradient(0,0,0,1400);n.addColorStop(0,ct(t.mid,.35)),n.addColorStop(1,ct(t.deep,.2)),i.panel(l=>Le(l,0,0,1e3,1400,40),n,{protect:.2}),i.ov.save(),i.ov.strokeStyle=q(t.accent,.14),i.ov.lineWidth=1.5;for(let l=470;l<1100;l+=22)i.ov.beginPath(),i.ov.arc(500,520,l,Math.PI,0),i.ov.stroke();i.ov.restore(),i.frame(l=>{Le(l,0,0,1e3,1400,40),Le(l,22,22,956,1356,28,!0)}),Zn(i,l=>Le(l,34,34,932,1332,24),.6);let s=l=>{l.beginPath(),l.moveTo(56,1024),l.lineTo(56,520),l.arc(500,520,444,Math.PI,0),l.lineTo(944,1024),l.closePath(),l.moveTo(80,1e3),l.lineTo(80,520),l.arc(500,520,420,Math.PI,0),l.lineTo(920,1e3),l.closePath()};i.frame(s,{}),i.cut(this.window),i.scrim(80,860,840,140,t.deep,0,.8,!0,.4);for(let[l,c]of[[70,80],[930,80]])i.frame(h=>{h.beginPath(),h.arc(l,c,22,0,7)},{}),i.ov.save(),i.ov.fillStyle=t.deep,Cn(i.ov,l,c,14,.3),i.ov.fill(),i.ov.restore();i.gem(500,106,136,{label:!1}),i.badges(500,940,44,{align:"center"});let r=i.fitSize(e.title,820,100,52,900,"serif");i.text(e.title,500,1048+r*.88,{size:r,fam:"serif",fill:t.ink,align:"center",halo:"rgba(0,0,0,.5)",ink:e.tier>=4?.6:0,maxW:820}),i.text(yn(e),500,1048+r*.88+46,{size:30,weight:700,fill:q(t.ink,.8),align:"center",halo:null});let a=1300,o=i.measure(e.score.toFixed(2),134,800,"num");for(let l of[-1,1]){let c=500+l*(o/2+36),h=500+l*400;i.stroke(f=>{f.beginPath(),f.moveTo(c,a-44),f.lineTo(h,a-44)},q(i.accentLine(),.9),3),i.frame(f=>{f.beginPath(),f.moveTo(c+l*6,a-44),f.lineTo(c+l*22,a-56),f.lineTo(c+l*38,a-44),f.lineTo(c+l*22,a-32),f.closePath()})}i.score(500,a,134,{align:"center",italic:!1}),i.text(Rn(e),76,1362,{size:22,weight:700,fill:"rgba(255,255,255,.62)",halo:null}),An(i,924,1364,{size:32,label:!1})}},cover:{box:{cx:470,top:150,h:1420},window:i=>Le(i,22,22,956,1356,26),bgExtra(i){let e=i.info,t=i.bg,n=196;t.save(),t.font=en(700,n,"wide"),t.textAlign="center",t.fillStyle=q(e.pal.ink,.92),t.shadowColor="rgba(0,0,0,.35)",t.shadowBlur=30,t.fillText("ELITE",1e3/2,250),t.restore(),i.pg.save(),i.pg.font=en(700,n,"wide"),i.pg.textAlign="center",i.pg.fillStyle="#fff",i.pg.fillText("ELITE",1e3/2,250),i.pg.restore()},draw(i){let e=i.info,t=e.pal;i.frame(r=>Le(r,0,0,1e3,1400,40)),i.cut(this.window),i.scrim(22,22,956,120,"#000",.5,0,!0,.2),i.scrim(22,940,956,438,t.deep,0,.95),i.scrim(560,22,418,1356,"#000",0,.35,!1,.2),i.text("VOICE ISSUE \xB7 "+e.grade.materialEn,1e3/2,64,{size:22,weight:700,fam:"num",fill:"#fff",align:"center",halo:null,spacing:.22}),i.text("SAND",940,300,{size:44,weight:700,fam:"wide",fill:t.accent,align:"right",blur:10});let n=[...e.title];if(xd(e.title)){let r=Math.min(n.length,9),a=Math.min(118,Math.floor(780/Math.max(r,4)));(n.length>9?n.slice(0,8).concat("\u2026"):n).forEach((l,c)=>i.text(l,908,400+a*.88+c*a*1.02,{size:a,fill:t.ink,align:"center",blur:22,ink:e.tier>=4?.6:0}))}else{i.ov.save(),i.pr.save(),i.ink.save();for(let a of[i.ov,i.pr,i.ink])a.translate(940,360),a.rotate(Math.PI/2);let r=i.fitSize(e.title,820,110,50);i.text(e.title,0,0,{size:r,fill:t.ink,blur:22,maxW:820,ink:e.tier>=4?.6:0}),i.ov.restore(),i.pr.restore(),i.ink.restore()}i.gem(118,430,130),i.text(Ie("print.featured","\u672C\u671F\u6280\u5DE7"),64,540,{size:26,weight:900,fill:t.accent,blur:10}),i.badges(60,560,44,{vertical:!0,gap:10}),i.text(Ie("print.points","SCORE")+" / 100",64,1090,{size:28,weight:700,fam:"num",fill:t.accent,halo:null,spacing:.2}),i.score(52,1272,222),i.text(yn(e),64,1336,{size:36,weight:900,fill:"#fff",blur:10,maxW:560}),i.panel(r=>Le(r,750,1196,200,150,6),"#fbfbf6",{protect:.95}),i.ov.save(),i.ov.fillStyle="#111";let s=764;for(let r=0;r<34;r++){let a=(r*31+7)%3+1.4;i.ov.fillRect(s,1212,a,70),s+=a+2.6}i.ov.restore(),An(i,850,1330,{size:38,dark:!0,align:"center",label:!1}),i.text(Rn(e),948,1180,{size:22,weight:700,fill:"rgba(255,255,255,.75)",align:"right",blur:8})}},hud:{box:{cx:500,top:140,h:1300},window:i=>_n(i,40,40,920,1320,46),draw(i){let e=i.info,t=e.pal,n=t.accent;i.frame(a=>_n(a,0,0,1e3,1400,60),{fill:i.frameFill()}),i.cut(this.window),i.stroke(this.window,q(n,.95),3,{foil:1}),i.ov.save(),this.window(i.ov),i.ov.clip(),i.ov.fillStyle="rgba(0,0,0,.12)";for(let a=40;a<1400;a+=6)i.ov.fillRect(0,a,1e3,2);i.ov.restore();for(let[a,o,l,c]of[[64,230,1,1],[936,230,-1,1],[64,1010,1,-1],[936,1010,-1,-1]])i.stroke(h=>{h.beginPath(),h.moveTo(a,o+c*60),h.lineTo(a,o),h.lineTo(a+l*60,o)},q(n,.9),4);i.panel(a=>_n(a,40,40,920,168,46),"rgba(5,8,14,.86)",{protect:.95}),i.stroke(a=>{a.beginPath(),a.moveTo(40,208),a.lineTo(960,208)},q(n,.8),2),i.text("SIG://"+("NO."+e.series.id.slice(-3))+"  "+e.grade.materialEn,74,84,{size:22,weight:600,fam:"num",fill:n,halo:null,spacing:.14}),i.text("\u25CF REC",926,84,{size:22,weight:700,fam:"num",fill:"#ff4d6d",align:"right",halo:null,spacing:.1});let s=i.fitSize(e.title,850,92,48);i.text(e.title,72,112+s*.84,{size:s,fill:"#fff",halo:q(n,.6),blur:18,ink:e.tier>=4?.6:0,maxW:850}),i.panel(a=>_n(a,40,1040,920,320,46),"rgba(5,8,14,.88)",{protect:.95}),i.stroke(a=>{a.beginPath(),a.moveTo(40,1040),a.lineTo(960,1040)},q(n,.8),2),i.text("VOCAL OUTPUT",74,1084,{size:22,weight:600,fam:"num",fill:n,halo:null,spacing:.2}),i.text(yn(e),926,1084,{size:26,weight:700,fill:"#fff",align:"right",halo:null,maxW:420}),i.score(70,1250,176,{italic:!1,halo:q(n,.5)});let r=e.detailShort||["PIT","RHY","STB"];e.stats.forEach((a,o)=>{let l=1130+o*44,c=560;i.text(r[o],c,l+10,{size:22,weight:700,fam:"num",fill:"rgba(255,255,255,.7)",halo:null}),i.ov.save(),i.ov.fillStyle="rgba(255,255,255,.1)",i.ov.fillRect(c+56,l-4,210,14);let h=Math.round(a/100*21);i.ov.fillStyle=n;for(let f=0;f<h;f++)i.ov.fillRect(c+56+f*10,l-4,7,14);i.ov.restore(),i.text(a.toFixed(1),926,l+10,{size:24,weight:700,fam:"num",fill:"#fff",align:"right",halo:null})}),i.badges(74,1282,40),i.text(e.grade.id+" \xB7 "+e.grade.label,926,1310,{size:28,weight:900,fill:e.grade.color,align:"right",halo:null}),i.text(Rn(e),74,1346,{size:20,weight:700,fill:"rgba(255,255,255,.55)",halo:null}),An(i,926,1348,{size:30,label:!1}),i.gem(870,316,140)}},crystal:{box:{cx:500,top:150,h:1280},window:i=>_n(i,60,60,880,1280,110),draw(i){let e=i.info,t=e.pal;i.frame(o=>_n(o,0,0,1e3,1400,120));let n=[[0,120],[120,0],[880,0],[1e3,120],[1e3,1280],[880,1400],[120,1400],[0,1280]],s=[[60,170],[170,60],[830,60],[940,170],[940,1230],[830,1340],[170,1340],[60,1230]];for(let o=0;o<8;o++){let l=n[o],c=n[(o+1)%8],h=s[(o+1)%8],f=s[o];i.ov.save(),i.ov.fillStyle=o%2?"rgba(255,255,255,.16)":"rgba(0,0,0,.22)",bt(i.ov,[l,c,h,f]),i.ov.fill(),i.ov.restore(),i.fr.save(),i.fr.fillStyle=o%2?"#ffffff":"#9a9a9a",bt(i.fr,[l,c,h,f]),i.fr.fill(),i.fr.restore()}i.cut(this.window),Zn(i,this.window,.95),i.scrim(60,60,880,300,t.deep,.9,0),i.scrim(60,900,880,440,t.deep,0,.92),i.text("ELITESAND \xB7 "+e.grade.materialEn,500,110,{size:22,weight:600,fam:"num",fill:t.accent,align:"center",halo:null,spacing:.2});let r=i.fitSize(e.title,720,112,56);i.text(e.title,500,122+r*.9,{size:r,fill:t.ink,align:"center",blur:24,ink:e.tier>=4?.6:0,maxW:720}),i.text(yn(e),500,122+r*.9+52,{size:32,weight:700,fill:q(t.ink,.88),align:"center",blur:10}),i.badges(500,1018,44,{align:"center"});let a=o=>bt(o,[[230,1100],[770,1100],[820,1190],[770,1280],[230,1280],[180,1190]]);i.frame(o=>bt(o,[[214,1086],[786,1086],[842,1190],[786,1294],[214,1294],[158,1190]])),i.panel(a,"rgba(6,8,14,.92)",{protect:.95}),i.score(540,1240,150,{align:"center"}),i.gem(190,1190,150),i.text(Rn(e),150,1322,{size:24,weight:700,fill:q(t.ink,.72),halo:null}),An(i,850,1324,{size:36,label:!1})}},polaroid:{box:{cx:500,top:110,h:1050},window:i=>Le(i,64,64,872,940,6),draw(i){let e=i.info,t=e.pal,n="#1d1f27",s=i.ov.createLinearGradient(0,0,1e3*.3,1400);s.addColorStop(0,"#fcfaf5"),s.addColorStop(1,"#ebe5d8"),i.panel(o=>Le(o,0,0,1e3,1400,40),s,{protect:.5}),i.ov.save(),i.ov.fillStyle="rgba(80,70,50,.05)";for(let o=0;o<700;o++){let l=o*7919%1e3,c=o*104729%1400;i.ov.fillRect(l,c,1+o%3,1)}i.ov.restore(),i.cut(this.window),i.stroke(this.window,"rgba(0,0,0,.4)",2,{foil:0}),i.scrim(64,64,872,70,"#000",.35,0,!0,0),i.frame(o=>{Le(o,0,0,1e3,1400,40),Le(o,12,12,976,1376,32,!0)});let r=(o,l,c)=>{let u=Math.cos(c),d=Math.sin(c),m=[[-230/2,-64/2],[230/2,-64/2],[230/2,64/2],[-230/2,64/2]].map(([v,p])=>[o+v*u-p*d,l+v*d+p*u]);i.frame(v=>bt(v,m),{fill:q(vn(t.accent,.4),.55),foil:.45})};r(132,86,-.62),r(868,86,.62);let a=i.fitSize(e.title,540,92,50,900,"serif");i.text(e.title,84,1030+a*.92,{size:a,fam:"serif",fill:n,halo:null,ink:e.tier>=4?.6:0,maxW:540}),i.text(yn(e),86,1030+a*.92+50,{size:32,weight:700,fill:q(n,.75),halo:null,maxW:520}),i.badges(84,1196,38,{dark:!0,max:2}),i.gem(850,1090,112),i.score(924,1272,132,{align:"right",dark:!0,italic:!0}),i.text("ELITESAND \xB7 "+Rn(e),86,1330,{size:22,weight:700,fill:q(n,.55),halo:null,maxW:560}),An(i,924,1332,{size:30,dark:!0,label:!1})}},stamp:{box:{cx:500,top:190,h:1100},window:i=>Le(i,110,110,780,980,4),draw(i){let e=i.info,t=e.pal,n=mt(t.accent2,"#fffdf6",.86),s=ct(t.deep,.1);i.panel(h=>Le(h,0,0,1e3,1400,40),ct(t.deep,.25),{protect:.3}),i.panel(h=>Le(h,40,40,920,1320,0),n,{protect:.4}),i.ov.save(),i.ov.fillStyle=ct(t.deep,.25);for(let h=40;h<=960;h+=33.3)for(let f of[40,1360])i.ov.beginPath(),i.ov.arc(h,f,11,0,7),i.ov.fill();for(let h=40;h<=1360;h+=33.6)for(let f of[40,960])i.ov.beginPath(),i.ov.arc(f,h,11,0,7),i.ov.fill();i.ov.restore(),i.frame(h=>{Le(h,90,90,820,1020,8),Le(h,104,104,792,992,5,!0)}),i.cut(this.window),i.scrim(110,110,780,280,t.deep,.8,0,!0,.5),i.score(140,262,150,{italic:!1}),i.text("POINTS \xB7 "+e.grade.id,146,304,{size:24,weight:700,fam:"num",fill:t.accent,halo:null,spacing:.16}),i.gem(800,214,126);let r=750,a=1040,o=q(s,.62),l=e.tier>=3?.7:0;i.stroke(h=>{h.beginPath(),h.arc(r,a,108,0,7)},o,5,{foil:l}),i.stroke(h=>{h.beginPath(),h.arc(r,a,92,0,7)},o,2.5,{foil:l}),i.text("ELITESAND",r,a-18,{size:26,weight:800,fam:"num",fill:o,align:"center",halo:null,spacing:.12,protect:0}),i.text("NO."+e.series.id.slice(-3),r,a+16,{size:22,weight:700,fam:"num",fill:o,align:"center",halo:null,protect:0}),i.text("ARCHIVE",r,a+46,{size:18,weight:700,fam:"num",fill:o,align:"center",halo:null,spacing:.14,protect:0});for(let h=0;h<4;h++)i.stroke(f=>{f.beginPath();for(let u=r-470;u<=r-130;u+=8){let d=a-42+h*28+Math.sin(u*.045)*9;u===r-470?f.moveTo(u,d):f.lineTo(u,d)}},o,3.5,{foil:l*.6});let c=i.fitSize(e.title,560,76,44,900,"serif");i.text(e.title,112,1112+c*.9+22,{size:c,fam:"serif",fill:s,halo:null,ink:e.tier>=4?.6:0,maxW:560}),i.text(yn(e),114,1112+c*.9+66,{size:28,weight:700,fill:q(s,.72),halo:null,maxW:560}),i.badges(112,1278,34,{dark:!0,max:2}),An(i,888,1312,{size:40,dark:!0,label:!1}),i.text(e.edition.name,888,1250,{size:22,weight:700,fill:q(s,.6),align:"right",halo:null})}},poster:{box:{cx:580,top:150,h:1300},window:i=>Le(i,24,24,952,1352,28),bgExtra(i){let e=i.info,t=e.pal,n=[...e.title],s=(r,a,o)=>{if(r.save(),r.fillStyle=a,o&&(r.shadowColor="rgba(0,0,0,.4)",r.shadowBlur=24),xd(e.title)){let l=n.length>7?n.slice(0,6).concat("\u2026"):n,c=Math.min(200,Math.floor(1e3/Math.max(l.length,4)));r.font=en(900,c,"serif"),r.textAlign="center",l.forEach((h,f)=>r.fillText(h,150,190+c*.86+f*c*.98))}else r.translate(118,1180),r.rotate(-Math.PI/2),r.font=en(900,150,"wide"),r.textAlign="left",r.fillText(Ha(r,e.title.toUpperCase(),1020),0,0);r.restore()};s(i.bg,q(t.accent,.92),!0),s(i.pg,"#fff",!1)},draw(i){let e=i.info,t=e.pal;i.frame(n=>{Le(n,0,0,1e3,1400,40),Le(n,14,14,972,1372,32,!0)}),i.cut(this.window),Zn(i,n=>Le(n,36,36,928,1328,22),.5),i.panel(n=>Le(n,24,24,952,86,0),q(ct(t.deep,.3),.9),{protect:.9}),i.text("LIVE \xB7 ONE NIGHT ONLY",60,80,{size:24,weight:700,fam:"num",fill:t.accent,halo:null,spacing:.22}),i.text(e.grade.materialEn,940,80,{size:22,weight:600,fam:"num",fill:q(t.ink,.75),align:"right",halo:null,spacing:.12}),i.gem(872,210,118),i.scrim(24,900,952,476,t.deep,0,.96),i.text(Ie("print.score","TOTAL SCORE"),936,1062,{size:26,weight:600,fam:"num",fill:t.accent,align:"right",halo:null,spacing:.18}),i.score(940,1240,196,{align:"right"}),i.text(yn(e),936,1300,{size:34,weight:900,fill:t.ink,align:"right",blur:10,maxW:600}),i.badges(60,1268,38,{max:2}),i.text(Rn(e),64,1352,{size:22,weight:700,fill:q(t.ink,.65),halo:null,maxW:520}),An(i,936,1354,{size:32,label:!1})}},ornate:{box:{cx:500,top:150,h:1150},window:i=>Le(i,96,96,808,900,18),draw(i){let e=i.info,t=e.pal,n=q(i.accentLine(),.95),s="#1b1610";i.frame(a=>Le(a,0,0,1e3,1400,40)),i.cut(this.window),Zn(i,a=>Le(a,26,26,948,1348,30),.9),Zn(i,a=>Le(a,46,46,908,1308,24),.55),i.frame(a=>{Le(a,78,78,844,936,26),Le(a,96,96,808,900,18,!0)},{fill:i.frameFill(78,78,922,1014)}),i.stroke(a=>Le(a,70,70,860,952,30),n,2);for(let[a,o,l,c]of[[96,96,1,1],[904,96,-1,1],[96,996,1,-1],[904,996,-1,-1]])i.stroke(h=>{h.beginPath(),h.moveTo(a+l*12,o+c*150),h.bezierCurveTo(a+l*12,o+c*60,a+l*60,o+c*12,a+l*150,o+c*12)},n,6),i.stroke(h=>{h.beginPath(),h.arc(a+l*46,o+c*46,22,0,7)},n,5),i.frame(h=>Cn(h,a+l*46,o+c*46,13,.32));i.gem(500,96,118,{label:!1}),i.scrim(96,780,808,216,t.deep,0,.88,!0,.5),i.badges(124,944,38,{max:2}),i.text(Ie("print.score","TOTAL SCORE"),876,864,{size:24,weight:600,fam:"num",fill:t.accent,align:"right",halo:null,spacing:.16}),i.score(880,976,132,{align:"right"}),i.frame(a=>_n(a,110,1040,780,236,34)),i.panel(a=>_n(a,130,1058,740,200,26),"#14110c",{protect:.95});let r=i.fitSize(e.title,680,82,44,900,"serif");i.text(e.title,500,1058+r*.92+26,{size:r,fam:"serif",fill:"#f1dfb0",align:"center",halo:null,ink:e.tier>=4?.6:0,maxW:680}),i.text(yn(e),500,1058+r*.92+74,{size:28,weight:700,fill:"rgba(241,223,176,.8)",align:"center",halo:null,maxW:680}),i.text(Rn(e),76,1336,{size:22,weight:800,fill:s,halo:null,maxW:520}),An(i,924,1338,{size:32,dark:!0,label:!1})}}};var _r=class{constructor(e,t){Object.assign(this,e),this.info=t,this.all=[e.ov,e.fr,e.pg,e.pr,e.ink,e.bg]}each(e,t){for(let n of e)n.save(),t(n),n.restore()}frame(e,{fill:t,foil:n=1,protect:s=0}={}){let{ov:r,fr:a,pr:o,em:l}=this;r.save(),e(r),r.fillStyle=t||this.frameFill(),r.fill("evenodd"),r.restore(),l&&(l.save(),e(l),l.fillStyle=n?"#fff":"#000",l.fill("evenodd"),l.restore()),n&&(a.save(),e(a),a.fillStyle=`rgb(${n*255},${n*255},${n*255})`,a.fill("evenodd"),a.restore()),s&&(o.save(),e(o),o.fillStyle=`rgb(${s*255},${s*255},${s*255})`,o.fill("evenodd"),o.restore())}panel(e,t,{protect:n=.6,foil:s=0}={}){this.frame(e,{fill:t,foil:s,protect:n})}cut(e){for(let t of[this.ov,this.fr,this.em].filter(Boolean))t.save(),t.globalCompositeOperation="destination-out",e(t),t.fillStyle="#000",t.fill(),t.restore()}stroke(e,t,n,{foil:s=1,protect:r=0}={}){let{ov:a,fr:o,pr:l,em:c}=this;c&&s&&(c.save(),e(c),c.strokeStyle="#fff",c.globalAlpha=s,c.lineWidth=n+1,c.stroke(),c.restore()),a.save(),e(a),a.strokeStyle=t,a.lineWidth=n,a.stroke(),a.restore(),s&&(o.save(),e(o),o.strokeStyle="#fff",o.globalAlpha=s,o.lineWidth=n+1,o.stroke(),o.restore()),r&&(l.save(),e(l),l.strokeStyle="#fff",l.globalAlpha=r,l.lineWidth=n+4,l.stroke(),l.restore())}scrim(e,t,n,s,r,a,o,l=!0,c=.5){let{ov:h,pr:f}=this;for(let[u,d]of[[h,r],[f,"#ffffff"]]){let m=l?u.createLinearGradient(0,t,0,t+s):u.createLinearGradient(e,0,e+n,0),v=u===f?c:1;m.addColorStop(0,q(d,a*v)),m.addColorStop(1,q(d,o*v)),u.save(),u.fillStyle=m,u.fillRect(e,t,n,s),u.restore()}}text(e,t,n,{size:s,weight:r=900,fam:a="sans",italic:o=!1,fill:l="#fff",align:c="left",halo:h="rgba(0,0,0,.6)",blur:f=16,stroke:u=null,strokeW:d=0,ink:m=0,protect:v=1,spacing:p=0,baseline:g="alphabetic",maxW:x=0}){let{ov:_,pr:y}=this,P=[[_,"ov"],[y,"pr"]];m&&P.push([this.ink,"ink"]),this.em&&s>=34&&P.push([this.em,"em"]);let w=e;for(let[b,L]of P)b.save(),b.font=en(r,s,a,o),b.textAlign=c,b.textBaseline=g,x&&(w=Ha(b,e,x)),L==="ov"?(h&&(b.shadowColor=h,b.shadowBlur=f,b.shadowOffsetY=f*.12),u&&(b.lineJoin="round",b.lineWidth=d,b.strokeStyle=u,p||b.strokeText(w,t,n),b.shadowColor="transparent"),b.fillStyle=l):(b.fillStyle="#fff",b.strokeStyle="#fff",b.lineJoin="round",b.lineWidth=L==="pr"?Math.max(6,s*.12):.01,b.globalAlpha=L==="ink"?m:L==="em"?.9:v,L==="pr"&&!p&&b.strokeText(w,t,n)),p?vd(b,w,t,n,p*s,c):b.fillText(w,t,n),b.restore();return w}measure(e,t,n=900,s="sans",r=!1){let a=this.ov;a.save(),a.font=en(n,t,s,r);let o=a.measureText(e).width;return a.restore(),o}fitSize(e,t,n,s,r=900,a="sans",o=!1){let l=this.ov;l.save();let c=gd(l,e,t,n,s,r,a,o);return l.restore(),c}frameBase(){let e=this.info.edition,t=this.info.pal;return e.tint==="black"?"#1a1712":e.tint&&e.tint!=="prism"?e.tint:mt(t.accent,"#ffffff",.15)}frameFill(e=0,t=0,n=1e3,s=1400){let r=this.info.edition,a=this.ov,o=this.info.tier;if(r.tint==="prism")return vr(a,e,t,n,s,1);if(r.tint==="black"){let l=a.createLinearGradient(e,t,n,s);return l.addColorStop(0,"#0d0c0a"),l.addColorStop(.5,"#2a2419"),l.addColorStop(1,"#0d0c0a"),l}return o===0?mt(this.frameBase(),this.info.pal.mid,.55):an(a,e,t,n,s,this.frameBase(),o===1?.7:1)}accentLine(){let e=this.info.edition;return e.tint==="black"?"#e8c873":e.tint==="prism"?"#ffffff":vn(this.frameBase(),.3)}scoreFill(e,t,n,s){let r=this.ov,a=this.info.tier;if(a>=5)return vr(r,e,t,n,s,1);let o=r.createLinearGradient(e,t,n,s),l=[["#ffffff","#e9edf3"],["#ffffff","#dfe8f3"],["#ffffff","#bfe3ff"],["#ffffff","#e2c4ff"],["#fff6d6","#ffcf6b"]][a];return o.addColorStop(0,l[0]),o.addColorStop(1,l[1]),o}score(e,t,n,{align:s="left",italic:r=!0,fill:a=null,halo:o="rgba(0,0,0,.65)",dark:l=!1}={}){let[c,h]=this.info.score.toFixed(2).split("."),f=c,u="."+h,d=n*.46,m=this.measure(f,n,800,"num",r),v=this.measure(u,d,800,"num",r),p=m+v+n*.02,g=s==="center"?e-p/2:s==="right"?e-p:e,x=a||(l?"#14161c":this.scoreFill(g,t-n*.8,g+p,t)),_=!l&&this.info.tier>=4?1:0;return this.text(f,g,t,{size:n,weight:800,fam:"num",italic:r,fill:x,halo:l?null:o,blur:n*.12,ink:_}),this.text(u,g+m+n*.02,t,{size:d,weight:800,fam:"num",italic:r,fill:x,halo:l?null:o,blur:d*.15,ink:_}),p}gem(e,t,n,{label:s=!0}={}){let r=this.info.grade,a=this.info.tier,o=this.ov,l=v=>{v.beginPath();for(let p=0;p<6;p++){let g=Math.PI/6+p*Math.PI/3;v.lineTo(e+Math.cos(g)*n*.5,t+Math.sin(g)*n*.5)}v.closePath()},c=v=>{v.beginPath();for(let p=0;p<6;p++){let g=Math.PI/6+p*Math.PI/3;v.lineTo(e+Math.cos(g)*n*.42,t+Math.sin(g)*n*.42)}v.closePath()},h;a>=5?h=vr(o,e-n/2,t-n/2,e+n/2,t+n/2):a===4?h=an(o,e-n/2,t-n/2,e+n/2,t+n/2,"#f2c35a"):a===3?h=an(o,e-n/2,t-n/2,e+n/2,t+n/2,"#c49bff"):a===2?h=an(o,e-n/2,t-n/2,e+n/2,t+n/2,"#9fd1ff"):a===1?h=an(o,e-n/2,t-n/2,e+n/2,t+n/2,"#d5dde8",.7):h="#8e97a8",o.save(),o.shadowColor="rgba(0,0,0,.5)",o.shadowBlur=n*.12,l(o),o.fillStyle=h,o.fill(),o.restore(),this.frame(l,{fill:h,foil:a>=1?1:0,protect:0});let f=o.createLinearGradient(0,t-n/2,0,t+n/2);f.addColorStop(0,"#191c26"),f.addColorStop(1,"#07080c"),this.panel(c,f,{protect:.9});let u=r.id.length,d=n*(u===1?.52:u===2?.4:.3),m=a>=5?vr(o,e-n*.3,t-n*.3,e+n*.3,t+n*.3):a>=2?h:"#eef2f8";this.text(r.id,e,t+d*.36-(s?n*.05:0),{size:d,weight:800,fam:"num",fill:m,align:"center",halo:null,ink:a>=4?1:0}),s&&this.text(r.label,e,t+n*.27,{size:n*.105,maxW:n*.74,weight:700,fill:"#d9deea",align:"center",halo:null})}badges(e,t,n,{align:s="left",dark:r=!1,max:a=3,gap:o=10,vertical:l=!1}={}){let c=this.info.badges.slice(0,a),h=this.ov,f=n*.46,u=c.map(p=>this.measure(p.label,f,700)+n*1.15),d=l?Math.max(...u):u.reduce((p,g)=>p+g,0)+o*(c.length-1),m=s==="center"?e-d/2:s==="right"?e-d:e,v=t;return c.forEach((p,g)=>{let x=u[g],_=l&&s==="right"?e-x:m,y=P=>Le(P,_,v,x,n,n/2);this.panel(y,r?"rgba(255,255,255,.82)":"rgba(8,10,18,.62)",{protect:.85}),this.stroke(y,r?"rgba(0,0,0,.25)":q(this.info.pal.accent,.55),2,{foil:.6}),z0(h,p.icon,_+n*.52,v+n/2,n*.5,r?"#1a1d26":this.info.pal.accent),this.text(p.label,_+n*.92,v+n*.66,{size:f,weight:700,fill:r?"#14161c":"#f4f6fb",halo:null}),l?v+=n+o:m+=x+o}),d}};function z0(i,e,t,n,s,r){i.save(),i.translate(t,n),i.fillStyle=r,i.strokeStyle=r,i.lineWidth=s*.12,i.lineCap="round",i.lineJoin="round";let a=s/2;if(e==="note")i.beginPath(),i.ellipse(-a*.25,a*.55,a*.38,a*.28,-.4,0,7),i.fill(),i.beginPath(),i.moveTo(a*.1,a*.5),i.lineTo(a*.1,-a*.8),i.quadraticCurveTo(a*.5,-a*.5,a*.65,-a*.15),i.stroke();else if(e==="beat")i.beginPath(),i.moveTo(-a*.6,a*.8),i.lineTo(a*.6,a*.8),i.lineTo(a*.25,-a*.8),i.lineTo(-a*.25,-a*.8),i.closePath(),i.stroke(),i.beginPath(),i.moveTo(0,a*.4),i.lineTo(a*.45,-a*.55),i.stroke();else if(e==="wave"){i.beginPath();for(let o=0;o<=20;o++){let l=o/20,c=-a*.85+l*a*1.7,h=Math.sin(l*Math.PI*3)*a*.5*(1-Math.abs(l-.5));o?i.lineTo(c,h):i.moveTo(c,h)}i.stroke()}else e==="star"?(Cn(i,0,0,a*.95,.32),i.fill()):(i.beginPath(),Le(i,-a*.32,-a*.85,a*.64,a*1,a*.32),i.fill(),i.beginPath(),i.arc(0,-a*.1,a*.6,.15,Math.PI-.15),i.stroke(),i.beginPath(),i.moveTo(0,a*.5),i.lineTo(0,a*.85),i.stroke());i.restore()}var Ad="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAgAAAAIACAYAAAD0eNT6AAAACXBIWXMAAAAAAAAAAQCEeRdzAAAQAElEQVR4nO3dCbwsVX3g8XNO19a3u3ksgiauaNCIonESxyVRNAoKKpO4EOKKGv0YdNzGEGWiicZdRwVcJjrGiAsug4M6gruJKC64axSVjyKCCzDw7u3uW6fqVNeZzyF9+fS7XHj3vtf7//f9fPi8181d6tXt2/WrqlOntAIAAOJEs14AAAAwfQQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAGChGGNUmqaHWGtXvffVrJcHABYVAYCFkSTJzVqt1pnGmAdlWfaDXq93inPu4lkvFwAsIgIAN0prbdI0Pbgoimu89/Ws9/x37dr1vLquT/Leh8cPbLfbr969e/efhccAgJ0hALClOI5v1W6332KMuW+z2byw1+s90zl3+axWV9jIV1V1J6319Y+VUkcopVaUUuuzWi4AWFQEAG4gbGRbrdaLjDEnDPe2T2i1Wpevrq4+c8Z725uPQgxCC8xoWQBgoREA2EpDa33ExsY+/Bkeh+eHG91ZYWMPAGNCAODGbN7Qz3LDDwAYMwIAAACBCAAAAAQiAAAAEIgAAABAIAIAAACBCAAAAAQiAAAAEIgAAABAIAIAAACBCAAAAAQiAAAAEIgAAABAIAIAAACBCAAAAAQiAAAAEIgAAABAIAIAAACBCAAAAAQSGwBaa+W9n/ViAAAwE+ICoNFoNJvN5slRFB1urf2wtfaiWS8TAADTJi4AOp3O6xuNxilh77/dbj/Ze39sURTfnvVyAQAwTaICIIqiQ4wxj9449O+9v1kcxw8jAID5pbU2cRwfGEXRYUqpZNbLg/nkvXfe+91a66bWuj18rtZaX22tvaqu68Gsl3HeSAuARngzGQmA8FzMeABg/sRxfOssyx4Tx/GxSqmjtNYH6fDLCmzB/8cb+3qIRK11vPGc1rqfZdm3y7L8cJ7n7xsMBuFjIC0AhjaP/GMkIDBHQpQ3m83nJ0nybKXU744GOwN3sRfNjdfKBu99eO6YNE2PSZLk5G63+3Tn3L+zJmUGAIA5FcfxLdrt9juNMcezscc4hdeT1vq+nU7n/3a73Yc5534ofQ0TAJgYTq1gJ+I4PrjT6XxEa30fNv6YhOHr6nadTud/rq2tHVNVVSF5TRMAGLs4jleyLHtGFEVHWGs/aq39JG/o2FsstlqtM9j4Yxq01vdbWVn5y7W1tX+RvMYJAIz9jbzdbr+q0Wg8u67r8Kb+ZKXUw/I8/xyrGjem3W4/ptFoPI5QxDQMB4A/Rmv97uHgQZEIAIxbSyn1iLDxD+q6TtM0fbi19nOCf89wE4wJV/nFz+f1gSm7exRFBznnrpG65gkAjFu4TGuPS7W01g1WM25Mmqb30lrfkwDANGmtD4zjeBcBgIWWJMlBURStWGuv2NjznjEutcS2RVH0gDBLN6sM0+a9Fz2vBEcAFsTG/Ceb95JardYJWZa9Xil16MrKyrv6/f6peZ5XM1pMYMev6ziOf5+9f2D6CIApClNUhtPi3vtiJ2+QWZYdn2XZSVrr33S73Tc5534V/l+SJAemaXq69/52w499ntb6y0qpcyb57wDGKMzMeTAT/AHTRwBM7xKnpyZJ8hylVOGce1m32/34dj43TdP7tVqtj4TBdMMR9nfdvXv3I7z3g3BvA631LTbNlHbbSf97gEmOGQEwHQTAFKRpeo8sy95a13WYozrsub8jjuM/dM5dsdcfUBT9qfc+3djAG2OOzrLsVnme/2J4+crmG1xwwwsAwF4RAFOgtQ7nOJORjXi4C+HhewuAEAtRFF1/86KR5xkwBQDYLwTAdOwxND8cvt/B5BM3GFHPgKnJ0FqHIy1V+PlM6FsAwNwgACDecGzFyXEcP8N7v1YUxYvX19e/Jn7FAFhqBMAcCfc6Z/d++rIsu1eapu+o6zoyxqhms3lb59y9nHO7Z7A4ADAVBMAciKLowJWVlVOjKDrKOXd+t9t966yXSZi7e++jkTEah8dxfBsCAMAyIwDm4PBzp9N5hTHmlLDxSZLk4Z1Op9ftds+a9bIJsnn6RMYAAFh6BMAmcRwfEsfxPbz3v7DW/nQKA+7C5EBHj17LH8fxA7TWBMD0cJciAOIQACPiOL5Dp9M5xxhzlFLqmkaj8axer/fB7a7M4WxmbaVUb4fhwNz5AICpIgD2HAn+11rruw9vqBOu1T9Na/1R773d24qM4/jQVqv1BmPMH9d1/eV+v/9859xV2/w5iAuAsL65nBEAZocAGKG1PmTTRmnXdtbRMB5OM8Y8Pnx+o9E4vN1uX7179+7nsZG74brKsuwBWZadOBgMLsvz/K3OubVxvaABANtDANz0YLDt3ls3zMx3l9Hz+OHx8HkGlI1I0/TerVbr43Vdt+M4DiPuf3/37t0nb3M9AwDGhAAY36F35uTfzgsuio713rdHLrl7WBRFN6uq6ur9WPcAgB0iADA1w3sbNEZPi2zc76CqKn4SADBFBAD2iTFGp2l693B7Y2vtj3Yw1kHcgEcsnHDq7xzv/eXD03iYL04pdU+t9f1nvSCLjgDAjqVpmrTb7bdqrR8ffhmjKHpVr9d7JQMesQy01lWe569ZX1//5vDSXsyR8D7TbDZPWVlZuT/vOfuHAMCONRqNh2qtnzq8XDJN0/TFVVWdk+f5j1mdWAbe+2z456wXBVuLWTH7jwDAjnnvbzH6xjicR/8wpRQBAAALggDAOK54qHdwySQAYA4QAMAEGWNMkiTHGWMOcM590jl3LSscwDwgAIAJMcaoXbt2hemhnxMGk9V1/aVut3sCEQBgHhAAwISkafp7xpinh/ESw0mP/iSKooc6585mpQOYNQIAmBCtdUtrbTZNEX3dLIgAZk5Lv8yTAMBSSZLkgPCLXZbl6qyXZTjJ0ebryBgsCey/cfwe1d570fdqIQCwFIZ3ZHxqkiR/G17XRVG8sd/vn8l13MBS+tX+foG6rq+01ooelEsAYCk0m807p2l6Rl3XK+FxlmVvGAwGX8nz/BuzXjYA46W1DrM0Xuu9P2g/vszXlVKib0VOAGApeO8P996vjDwOr+0jlFIEALBkrLWXpmn6ca31E/fl87XWPs/z90g/QkgAYFn44XlBM/Ic59uBJRSmIe/1eq844IADHuK9v/lOTxd67z9grT1PCbe0AaC1TsONarz3bAQAYMk4535SluXT0zR9T13XYfDvXg3n4/hir9f7r9L3/pcyAIaDwU6J4/hk7/3VvV7vNOfcd2a9XACA8er1eh+rqurhWZa9yRjzn25qo661HgwGg3/p9/unOueu4WexhAGQZdmD0jR9SzhEFGZi63Q6N+/1evcry3J91ssGABifsMHP8/wC59wDV1ZWHhVF0fHe+zsrpVojl+H+Vin1zTzPP2yt/SJ7/kscAEqpu41OvKK1PjKKoluUZfmzWS8YtncEp9ls3r6u6wOLoviu9Ot0AexdVVVra2tr79Jav0sptTIyFihsDCqlVMGGX0YAbD7nP+AHvzja7fbT0jR9lfe+02w2z+33+08py7KvhEqSJNxmWZVleeWslwWYd8P3eo72Cg4ALKg4jm8Wx/E/1nV9SHjcaDROjKLo42VZvlcJPBLSarWek6bpC8Pjoihe3e/3TydmAYwLAYC5EcfxLq31AaOncLz3h47r62dZdrTW+u5KqS9ba785zxvTLMuOyrLsNXVdp8PHrxkMBp/P8/z7s142AMuBABAsTdO40WiEQTNpVVXnO+e6s1we/x9b5M2ncMZyGWe73X5ClmX/KxxV11rvVko9Js/zz6r5dRvvfbLxYPj32yilCAAAY0EACGWMMa1W65+MMU8Oj+u6/mSv13v0Mp5v11o3kiR5al3XGxvUA7MsO9la+9k5PgoQwics3MbtyraKIwDYZwSAUGma3k1r/YRwuWRgjHloFEUPKMvyE2r5RGEPetOtP687tA4AUi1kAIQ38izLHqyUOlIp9Xlr7Q/meE9uXnVGb1U7PN8enltG+3Vb3nDT8Gaz+WhjzB2rqjqvKIpv83oDsOgWMgDa7fZfp2n6Zu99OJJ9pdb6z9bX178y6+VaMBuHmEdRUVtot9t/l6bpy8JGv9lsPtcYc/z6+vpF0/kxAcBkRIs4x38cx0+r6/q6iR4Gg8FhSZI8Mc/zr7BXhgm83laiKHrSxqmSwWAQLlU8UWt9Ea83AIts4QIgXB6++XyuMYbzuZiUEJqNPZ4wJht9HMfxYXEc39d7f4W1dmphEEVRliTJceHWx8OrOHpT+cYAlsIiBsDELhUDbuI1t+XrLYqiwzudzkeNMUeF25Q3Go1Te73emZNek1mWxa1W691a6xOvW6C6Pr/X6z1mGa/iADAZixgAwNxYWVk5WWt91PAUQZam6QuKoni3c25tkt+30WjcK2z8R67iOC6KoqPLshR/j3MA20MAAPsonIaKoujgTYf8W41GoznpAAj3Px9OnKRHruLY1j3RASAgAID94L2vN80vsNXVFZO8tHH0m3MVB4BtIwAAABCIAAAAQCACAJjxHRDjOL6Tc+7nzrmrxv31wyyGYYyg934w7q8NYLERAMCMxHF8x06n8wFjzF2995fmef6E9fX1r43r66+stkihpwAAEABJREFUrNwrTdPTtNZJVVVndLvd85m8CMAGAgCYgbBj3m63n6e1vke4lE9rfUSapv89z/MTxrGRjuP40Gaz+X6l1O3D10uS5F5Zlt0nz/Mfj+UfAGDhEQA7tDHimz0pjMGhG6+j4Z+HDu9SWIzj6IJS6nYjX/8gpdQfKKUIAADXIQB2II7jI9rt9nPD0dWiKN5hrb1wYyIWYB9sPi8/tksIhxv+SimV8JMBsBUCYJviOD6g0+l8MByyDW+urVbreK31/fv9PntUAICFQwBsUxzHRxpj7r6xx1/X9WF1Xf8xh1Sx6Ke0OJ0FyEQAbFO445r3fvMh1etuSQwsoiiK2u12+y/ruj4wz/MPOed+MetlAjA9BMD2bXVulqlXsZCMMabT6bzDGHNSo9EIR7ietLa2doxz7tezXjYA00EAAAKlaXpHY8wjNw7/G2PuEkVRCICzZr1sAKaDAFjy87tZlt1VKfWnSqkfWms/y/leDF8bqda63nQZYrgEEYAQcxsASZIkURQ9sK7rQVmWXwh/znqZFk2z2bxPq9U6NwxYDG/2URQ9q9vtvm3Wy4W5sNXpK65pBQSZywCI4zhrt9tnGWMeE+553mw237W6uvp0ImBne/9JkjxxMBgcFh57700cx0/TWv+z936/J5rB8gu/h3Ecn2SMuXlRFOc45y6Z9TIBWP4AODps/IeX3GljzJPTNH1nnucXznrZFokxZo9Dut77cAVDY3ZLhEUKyE6nc7ox5unh9ECapn+1trZ2bLhp0ayXDfv+M03T9LZa6zsopbLhUSCntf65tfZndV0zqFmYuQwA7/3BW5yrDlOZYmfqSc00h+WWpumttNaP3Zj3whjze1EUHe+ce8uslw0712w2759l2fONMUcrpdojlzB7rfV6mqYXWmvPyPP8PNavHNGCbLjCRovzk8B0jx5dP8/FMMjjLT6uaYzJqqq6lh/OfGq32y/IsuzldV2nWw0C9t53tNYPabVaD4mi6NXdbvdFM1lQTN28BgCAGQpjb7Y4WrTH41ar9cA0TV+vlLrFYDB4n7X2tKIoqh1+nzC4dzCHN/xainEy7Xb7qWmavm479ywJH5MkyQs7nU6/1+u9nCuGlh8BAGDnbxxR1EnT9G1a6zsNbzf8N1VVfbcoiveNflwcx4dFUXRQURQ/rbfYCjWbzXtorW85Tz+CMGA2iqKHZFl2G631DY56LIhaa91KkuSVO9mQD8d7nDYYDM5bX1//1kSXEDNHAADYsSRJDtVa33Zj4zIYDEIU3Gn03gLtdvuENE3PUEodlmXZR3u93tOdc92Nr9HpdMLe6Zvqug7npOdq2u8kSV6eJIt/I8V92Yuv67qZpukT8zz/FkcBlhsBAGDHhhuGPQ7dh7kmRv7eiuP4Nd7724bHYcrhKIq+4Jx7+/D/h0sMnz9vG/8NbPjUfYYTQy3FqRBsjQAAMHZJkrS11tfNQREMTxPc2lq7sXENN9dqDc+3Y/4cOhz0SQAsMQIAwNhprcPlZYPRPenweNOHcWXP/KLMBCAAAACbMV+IAAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAACYBK2Uamx6bvNjw6qf658flhwBAGDs6rruK6WuUUodHB5rrcNzv/Heb3zIQGttWfVz6yqllJv1QmCyCAAAY9nD995fv0dflmWvKIqXpGn6Rq31QYPB4DPr6+vvH/nY3Dn35jRN31DXdTxvP4IQLMtgJLi2bRhrX1NKFRNZKMwNAgDAjjnnrvbe/1opdXh4bIxR1tqfjW5wer3e2UVRXBhF0c2std/z3u+xR9ntdt9cVdV3m83m25RSd5mXH4PWeuCce21Zlj/WWi/qe2T4QTSbzeZLlVKH7PBzi6IoztqXeMBiWdQXN4AZqqpqtSiK52RZ9nql1C2qqjq7LMsPbP4459wvwn839nXyPL8gy7JLtdbzFgD/21r7LbXgoijSSZKcud2NeQg559zr8jy/aOILh5kjAABsJRwD33wcfI/H/X7/41VVXWCMaVtrL9/Hw82NLQYHztTw39FUSyAcZel0Ooekafr3dV3rvR36L8vyDGvt309vCTFL8xoAW73xLMdJOWAxhMP1m7fog80fVBTFbqVU+A9zqtvtvrSqqq9nWfbfjDH33SJurPf+m2VZntntdj84o8XEDMxlAGit10KNbuxRaK21MWZt1su1gDZfZkVEYVustb9M0/TcRqPxuPB72Gg0Lm80Gp9m9S2mPM/Pt9Z+Ok3TO2mt76iUyoaBF0LvkqIoflTXNaP+hZnLAKiq6t/quj7fGHNceOy9/9BgMAijUrEDYdDVptHMVbhCi5WIbbx2fLfbPaXVal3UaDR+p9/vvz/P8x+z5haX935grf2hUir8B8xnAJRl2e92uydGUXSc1roqy/L8qqqo0x0Ie23W2rNbrdZJdV0fEAb3DEf2cmkPtmUwGKytra2dPno0DsDymMsACJxzPefch2e9HIvMWvuvWuuHZFl2TL/f/7619txZLxPm2paniNj4A8tpbgMA+y+8ca+vr381z/Ov8iaOUeF87+jEPcNTReEUEQAhCAAB2Phjs6IoftpsNj9ljHlEeFzX9SVVVX2eNQXIQQCM8bpoYFF476tut3tys9l8SpqmB3W73bOcc5fNerkATA8BsE1a6zpMWsLeNJZFVVXXdLvd1/f7/XAEYNaLA2DKCIBtKsvy4izLLtZaHxkiQGu923v/1cn+eIDJY+MPyEQA7GBvqdfrndRut//We5/2+/23F0Xxg8n+eAAAmAwCYAfKsvz+tdde+/jwd04FYAw2z4FvxjWuJMyeucUpK8asALgeAbBDbPgxLlrrazcm2Rn+eW3ozHF87aqqLgm369Va32r49ftaa45YAbgeAQDMQNgod7vdMzqdzv2MMUd476+w1r42TME7jq9fluVvqqp6YhRFL1ZKpdba0/M8JwAAXI8AAGbEOff9brd7dBzHd3POXeyc++U4v/7a2toXlFIXhFML3vuxHFkAsDwIAGCGnHO/dc59ZhJfe3gwgdn9AGyJAAAAQCACAAAAgQgAYP+YLR5P43I7pqYGsF8IAGA/GGNWRwfue+/tYDCwU1ip4bI+vfG9h3fz60/h+wJYEgQAsH+X8r2n3W6fGC7lC7PqWmvPcM6tTnqlVlX1tbquzzPGHB8e13X9xaqq/m3S3xfA8ljEANjq0Ofmw7DAuF9zWz4uy/LH3W73wXEcP9B7f5m1Nlx6N3HOObu2tvbYOI7/S5jxryzLj1VVtTaN7w1gOSxiANSbL23y3rvZLQ6WXDjGvvlWeXu83sJtdJ1z757uYl13FGC1qqqzpv19ASyHhQuAcI41vOmlafoH4S5mxpi1fr9/NlP0YhLCFLpRFH2orusXhteYMabb6/X+D683AItu4QIg6PV6b6yq6ufNZvOo9fX1z1hruS3vzjGKfBtCZK6trb0kTdNLoii6c6/XO9da+6V9WN8AMFcWMgDC3lee5+GN+Fz2xPZ5Ha6Pjp0YjiIPzy2j/Ro3UhSFK4rinRs37gGAZbCQAbCBN+N9VxTF95rN5jmNRuPE8Liu6y9VVfWvajkNtpgSd8fjRni9AVgmCx0A2Hfe+6rf7z8liqKPhbvFLfMo8vBvrarqvWma/kld19oYky/AuJHNEwqFv3O1C4CxIQAEK8uyX5bl+9ScCBPb3MjMevut2+2+vaqqK9I0/aM8z79grf2imm+/0loPvPfX/Y6Gv4fnZr1QAJYHAYC5UVVVdzibXTM8Dj2gtb5mXF8/z/NPWGs/Med7/tex1n47iqJ/SNP0b8LjoiheF56b9XIBWB4EAOZGWZZXFkXx8izLXqGUyuq6/rRz7txxfo9F2PiPzDL4Cufc+8Nja+3PZ71MAJbLMgbA5kPGjeEIdyyAXq93+mAw+ILW+iDn3NfCjHdKMDb8wPYN3+vT8L4/nMQrKL334RQaBATAxRuXaw1fDJc4566c9UJh+/I8/x7rC8B2xXGcxXH8sCRJHmaMubP3vj38X7XW+jdVVX2jKIpziqL4Fmt1iQPAWnt+FEWnxnH8lLquryqK4lTnXG/WywUAGK+wk9dsNv8oy7LTjTH3DRN3bTw/4m5xHB8bx/Hz0jT9pzzPX+KcC+ONxFu6ABieO32d1vot4Vpv7hMAAMup0+k8OEmSs+u6vtnGxv8mxv404zh+bhRFR3W73UdN466d827pAmDTTHcAgCUUx/Ht4zj+57Dx3+7nDE8NP6jVar1xdXX1KYsyKHhSljYAIA63iQYEabVaL1JK3Xqnnxc2+o1G40lZln0gz/NPK8EIACwF7/1lWusw2jeMAA6VH44HXjrr5QIwfkmS3KbRaDxyX/fgvfcmy7InWms/LfkoAAGApVAUxQ/C4M80TV8YLgGy1r7RWvuVWS8XgPFrNBr31FofvJ8b73trrTvee7EDAgkALIXwRtDr9c4oiuJsrbUpy/K3s14mABPzu/u7526MuXmapgfneU4AAMvAOXeVmh9bzUDFDX2A/TeO3yOjtQ4TBonFEQBgQuq6zr3310fA8NrknBUOzAUv+fx/QAAAE1IUxU9XVlbea4x5anjsvf9WVVWfYoUDmAcEADDB3Ytut/vMKIo+o5TaVVXVx+bsFAUAwQgAYIKcc4Vz7oOsZADzhgDAvthj4EwYdc/gNgBYLAQA9sXVG3dcHKq99/+PVQkAi4MAwI5VVXX+YDD4kDHmUVrrQVEUr7fW/pBViWWhtc63uKsc5sBwx6OY9XIsAwIAO+acy1dXVx+XpumZ4RfRWnsRqxHLwnsfpWn6zDiOL5V+nficbvxLY8z9pF/CNw4EAPZJXddVnudf2snnhF/Y0evih9jFwrwJE8Q8pdFg24/lRgBgasLhVK315mzXWzwHAJgwAmB8e6ObdxfYfdjiCEBRFJ8Pt/Gs6zoJQVDX9eeKorh6P9Y7AGAfEAA3HQDbnW964L3/qTHmmLCRG27Yfhqe35cfyjKz1n5RKfXIZrP5F865X66vr7+xrmuOAADAlBEAI+q6Xgvn/UYGl/TCoPe9rcTw8f1+/1XtdvtWxpj71nV9YXjMIJWt11We55+w1n6C9QMAs0MA7LkRf3un0znOGHPHsPG31v4P773dzop0zl2+e/fuPw+3lyyK4hrvfb2Dn4O4gXFs/AFgtgiAEc65H3a73QfGcXzvuq5/VhTFd3ayMsNG31q7L+ezN59q4JaxAICJIgA2cc79yjn3ETU9YcKRr2qtj9wYP2CtvXDj75gKVjQAcQiAGQsb+l6v96JWq2WNMXcty/K8fr//zlkvlzBmiys4iAIAS40AmAPOuStXV1efqZRKvPflrJdHoB+FuQjCJEXDexxcEcZ0zHqhAGCSCIA5m+Jy1sshkbX2giiKnmqs6oIAAAchSURBVBNF0TOUUqvOub9zznFzIwBLjQCAeCG+ut3umVrrcOql4igMAAkIgBmcY9Zah7nGtzXSf6u58xkcOBne+/UJfWkAmDsEwHRcEm6b672/bnpg7/2ac+6y7XziVnPn13W9kzkGAAC4AQJgCsLtchuNxvPTNH1uuH1uURQvc879Yptz51/QarXCNj8cNQizFX61KIorRg4FbL7nAHMIAAD2igCY3qV+ZxRFcVY4ElCWZXe7n2ut/Vyj0XhckiR/Udf1lb1e79Xeexf+n3Pu2mazGQar3TI8Hp4a+NUE/ynAJHAvCGAGCIApcs7t3sd4+IDW+gMbj0e+3jVlWZ4ax/FrtdYH1XV9dlVV5455sYFJGmitr2UVA9NHACz43Pndbvf9cRx/PoqiA6y1P2GOfSyS8Hp1zl2cJAn3hwCmjABYAs6534T/1PwQd3Mj7Dvn3AVJkoSBrYxfwVTpGw6yFoUAwCTsscEPU+yxmnFjyrK8cGVl5RtKqf/MWsK0eO/DpF+rktc4AYBx62mtP6O1/quw3TfG1Hmef4oGwI2p67p0zr0pSZL38zrBFH2vqirR408IAExiVr0XZFl2eRzHR5Rl+VFr7XmsZtyUXq939q5dux7VaDQeRQRg0sIVU865c6QfnSQAMHbhsJpz7qXDG+uwhrFX4XXS7/ef1el0bqe1/kNeN5iwr1trz5a+lgkATAxv4tiJMJC12+3+eafTeZ/W+n68fjAhv1xbW3uac64vfQ0TAADmhnMuvDkft7Ky8sIkSU7x3h9MCGAchkckv9Ptdp/snPsea1VmAHCJGjDHqqrqd7vdF2dZ9p4oih4bx/GxWusjlVIZl5TiJt7Xw6Wk1XB69NFLSkvv/b+XZfnhPM/fWVXVjidkW1aiAqCqqnp0byIUYVVV4SY9M10uAHsKv5N5nv9EKfUPxphXJklyc631zYcRwC8stgqAsKG/RmvdUkq1h8+H9/wry7L8ZbjahNUmOwCuruv6E41G40nhDUZr3auq6tOzXi4ANy68cVtrfxnO3bKegPERFQBBv99/drPZvLjRaNym3+9/qCiKr856mQAAmDZxAeCcW3POvZpL1AAAkokLgA2c9wcASCY2AAAAkIwAAABAIAIAAACBCAAAAAQiAAAAEIgAAABAIAIAAACBCAAAAAQiAAAAEIgAAABAIAIAAACBCAAAAAQiAAAAEIgAAABAIAIAAACBCAAAAAQiAAAAEIgAAABAIAIAN8bs5TEAYIERANjKQCl1mdZaee/V8M/Lhs8DAJYAAYAbCBv9Xq/3yna7fQdjzD3rur4oPA7Pz1hji8d6RssCAAuNAMCWnHM/X11dfUiapr9TFMWv67p2c7CqLt10VOJSpVQ+64UCgEVEAOBGhY1+nufh0P+8HJV4Q7vdvrMx5v7e+x/2+/3T/BwclgCARUQAYGE45361urp6QpIktyzL8qq6rtn7B4B9RABgodR1PbDWzsVRCQBYZAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAIBABAACAQAQAAAACEQAAAAhEAAAAoOT5/0cggxgTXNMlAAAAAElFTkSuQmCC";var pi=null,Xa=null;function qa(){return pi?Promise.resolve(pi):Xa||(Xa=new Promise((i,e)=>{let t=new Image;t.onload=()=>{let n=document.createElement("canvas");n.width=t.naturalWidth,n.height=t.naturalHeight;let s=n.getContext("2d",{willReadFrequently:!0});s.drawImage(t,0,0);let r=s.getImageData(0,0,n.width,n.height);for(let a=0;a<r.data.length;a+=4){let o=(r.data[a]+r.data[a+1]+r.data[a+2])/3,l=r.data[a+3];r.data[a]=r.data[a+1]=r.data[a+2]=255,r.data[a+3]=Math.round(l*(255-o)/255)}s.putImageData(r,0,0),pi=k0(n),i(pi)},t.onerror=()=>e(new Error("logo \u8F09\u5165\u5931\u6557")),t.src=Ad}),Xa)}function k0(i){let e=i.getContext("2d"),{width:t,height:n}=i,s=e.getImageData(0,0,t,n).data,r=t,a=n,o=0,l=0;for(let h=0;h<n;h++)for(let f=0;f<t;f++)s[(h*t+f)*4+3]>24&&(f<r&&(r=f),f>o&&(o=f),h<a&&(a=h),h>l&&(l=h));if(o<=r||l<=a)return i;let c=document.createElement("canvas");return c.width=o-r+1,c.height=l-a+1,c.getContext("2d").drawImage(i,-r,-a),c}function In(i,e,t,n,s="#fff"){if(!pi)return 0;let r=n*pi.height/pi.width,a=document.createElement("canvas");a.width=Math.max(1,Math.ceil(n)),a.height=Math.max(1,Math.ceil(r));let o=a.getContext("2d");return o.fillStyle=s,typeof s!="string"?(o.save(),o.translate(-(e-n/2),-(t-r/2)),o.fillRect(e-n/2,t-r/2,n,r),o.restore()):o.fillRect(0,0,a.width,a.height),o.globalCompositeOperation="destination-in",o.drawImage(pi,0,0,a.width,a.height),i.drawImage(a,e-n/2,t-r/2,n,r),r}var yd=()=>Ie("print.summary","\u7E3D\u5206\u6309\u97F3\u7B26\u6642\u9577\u52A0\u6B0A \xB7 \u4E0B\u5217\u70BA\u5224\u5B9A\u53E5\u5360\u6BD4");function V0(i,e,t){if(e.source!=="practice"&&e.source!=="audience")return i;let n=Di(e.seriesId)?.name;if(i==="\u9996\u6B21\u5165\u85CF\u300C"+n+"\u300D")return Ie("print.firstDesign",i,{design:t});let s=/^「(.+)」升級 (N|R|SR|SSR|UR|LR) → (N|R|SR|SSR|UR|LR)$/.exec(i);if(s&&s[1]===n)return Ie("print.upgrade",i,{design:t,from:s[2],to:s[3]});if(i==="\u9996\u6B21\u6F14\u5531\u6B64\u66F2")return Ie("print.firstSong",i);if(i==="\u6EFF\u5206\u6F14\u5531")return Ie("print.perfect",i);let r=/^此曲個人最佳（\+(\d+\.\d{1,2})）$/.exec(i);return r?Ie("print.personalBest",i,{score:r[1]}):i}function Ya(i){let e=fr(i.score),t=Di(i.seriesId);return{title:i.song,singer:i.singer,key:i.key,score:i.score,stats:i.stats,detailShort:i.detailShort,grade:e,tier:e.tier,badges:i.badges.map(n=>({id:n,...gr[n],label:Ie("print.badge."+n,gr[n]?.label)})),series:{id:t.id,name:i.custom?Ie("print.custom","\u81EA\u7531\u642D\u914D"):Ie("design."+t.id,t.name),en:i.custom?"CUSTOM MIX":t.en},edition:dr(i.editionId),audience:i.source==="audience",serial:i.source==="audience"?Ie("print.fanShort","FAN"):i.sample?Ie("print.sampleShort","SAMPLE"):sh(i.number,i.cap),sample:i.sample,pal:As[i.look.palette]||As.midnight,look:i.look}}var H0=['900 40px "Noto Sans TC"','700 40px "Noto Sans TC"','900 40px "Noto Serif TC"','800 40px "Barlow Condensed"','italic 800 40px "Barlow Condensed"','600 40px "Barlow Condensed"','700 40px "Cinzel"','700 40px "Unbounded"'];async function fh(i){let e=["\u7E3D\u5206\u4F86\u81EA\u7DF4\u5531\u8A55\u5206\u7D30\u5206\u4F9D\u6BCF\u4E00\u53E5\u7684\u8A55\u7B49\u8A08\u7B97\u5B8C\u7F8E\u7387\u547D\u4E2D\u7387\u9023\u64CA\u7387\u986B\u97F3\u9577\u97F3\u6ED1\u97F3\u5168\u9023\u64CA\u97F3\u6E96\u7BC0\u594F\u7A69\u5B9A\u5EA6\u672C\u6B21\u6280\u5DE7\u6210\u5C31\u9650\u91CF\u5E8F\u865F\u6F14\u5531\u5C55\u793A\u6A23\u672C\u672A\u767C\u884C\u7D93\u5178\u539F\u7248\u9280\u7B94\u5E73\u884C\u51B0\u85CD\u6298\u5C04\u7D05\u5BF6\u77F3\u7248\u9999\u6AB3\u91D1\u7B94\u7A1C\u93E1\u5178\u85CF\u552F\u4E00\u4E4B\u8072\u666E\u901A\u7A00\u6709\u73CD\u7A00\u53F2\u8A69\u50B3\u8AAA\u5E7B\u5F69\u5178\u85CF\u9727\u9762\u5370\u5237\u91D1\u5C6C\u53CD\u5149\u8679\u5F69\u788E\u7B94\u91D1\u7B94\u5149\u8ECC\u7A1C\u93E1\u661F\u8292\u7D55\u5C0D\u5B8C\u6574\u5168\u9762\u767C\u63EE\u6C23\u606F\u7BC0\u62CD\u5B8C\u7F8E\u9996\u6B21\u5165\u85CF\u6B64\u7CFB\u5217\u66F2\u500B\u4EBA\u6700\u4F73\u672C\u6A5F\u793A\u7BC4\u767C\u884C\u975E\u5168\u7403\u552F\u4E00\u5361\u865F\u65E5\u671F\u8A08\u7B97\u6B63\u5F0F\u8A55\u5206\u7CFB\u7D71\u63D0\u4F9B\u81EA\u7531\u642D\u914D",...Object.values(As).map(t=>t.name)];await Ga([i.song,i.singer,i.key||"",...e,yd(),...ka,Ie("design."+i.seriesId,Di(i.seriesId)?.name||"")],H0)}function G0(i,e,t){if(!t?.img)return;let{img:n,transparent:s,zoom:r=1,x:a=0,y:o=0}=t,l=n.naturalWidth||n.width,c=n.naturalHeight||n.height;if(i.save(),s){let h=e.box,f=h.h*r,u=f*l/c,d=h.top+h.h*.3;i.drawImage(n,h.cx-u/2+a*3,d-(d-h.top)*r+o*3,u,f)}else{e.window(i),i.clip();let h=Math.max(1e3/l,1400/c)*r,f=l*h,u=c*h;i.drawImage(n,(1e3-f)/2+a*3,(1400-u)/2+o*3,f,u)}i.restore()}async function Md(i,e,t=1){await fh(i);let n=Ya(i),s=i.look,r=Va(i.seed||1),a=uh[s.frame]||uh.idol,o=()=>{let j=Bt(Math.round(1e3*t),Math.round(1400*t)),ee=j.getContext("2d",{willReadFrequently:!1});return ee.scale(t,t),[j,ee]},[l,c]=o(),[h,f]=o(),[u,d]=o(),[m,v]=o(),[p,g]=o(),[x,_]=o(),[y,P]=o(),[w,b]=o();for(let j of[v,g,_,P])j.fillStyle="#000",j.fillRect(0,0,1e3,1400);(hh[s.background]||hh.stage)(c,n.pal,r);let L=Bt(1e3,1400),k=L.getContext("2d");k.fillStyle="#000",k.fillRect(0,0,1e3,1400),(ys[s.pattern]||ys.dust)(k,Va(i.seed^2654435769)),c.save(),c.globalCompositeOperation="soft-light",c.globalAlpha=.22,c.drawImage(L,0,0),c.restore(),g.save(),a.window(g),g.clip(),g.drawImage(L,0,0),g.restore();let A=new _r({ov:d,fr:v,pg:g,pr:_,ink:P,bg:c,em:b},n);a.bgExtra?.(A),G0(f,a,e),a.draw(A);let S=m.width,F=m.height,z=S*F,W=v.getImageData(0,0,S,F).data,$=g.getImageData(0,0,S,F).data,V=_.getImageData(0,0,S,F).data,se=P.getImageData(0,0,S,F).data,X=new Uint8Array(z*4);for(let j=0,ee=0;j<z;j++,ee+=4)X[ee]=W[ee],X[ee+1]=$[ee],X[ee+2]=V[ee],X[ee+3]=se[ee];return{bg:l,subject:h,overlay:u,mask:X,w:S,h:F,info:n,height:dh(w,t)}}function dh(i,e=1){let t=Bt(i.width,i.height),n=t.getContext("2d");return n.fillStyle="#000",n.fillRect(0,0,t.width,t.height),n.filter="blur("+(2.6*e).toFixed(2)+"px)",n.drawImage(i,0,0),n.filter="none",t}function Sd(i,e){let{pal:t}=Ya(i),n=Bt(400,120),s=n.getContext("2d");s.fillStyle=mt(t.deep,"#090912",.56),s.fillRect(0,0,400,120),In(s,200,60,150,q(t.ink,.08)),s.strokeStyle=q(t.accent,.12);for(let o=0;o<8;o++)s.beginPath(),s.moveTo(0,80+o*4),s.bezierCurveTo(140,116-o*6,240,20+o*8,400,60-o*4),s.stroke();let r=Bt(400,120),a=r.getContext("2d");return a.drawImage(e,8,3,384,114),a.globalCompositeOperation="source-in",a.fillStyle=an(a,80,0,320,120,mt(t.accent,"#fff7de",.55),.48),a.fillRect(0,0,400,120),s.shadowColor=q(t.accent,.38),s.shadowBlur=5,s.drawImage(r,0,0),n}async function bd(i,e={},t=1){await Promise.all([fh(i),qa()]);let n=Ya(i),s=n.pal,r=n.tier,a=Bt(Math.round(1e3*t),Math.round(1400*t)),o=a.getContext("2d");o.scale(t,t);let l=Bt(Math.round(1e3*t),Math.round(1400*t)),c=l.getContext("2d");c.scale(t,t),c.fillStyle="#000",c.fillRect(0,0,1e3,1400);let h=Bt(Math.round(1e3*t),Math.round(1400*t)),f=h.getContext("2d");f.scale(t,t);let u=new _r({ov:o,fr:c,pg:Bt(8,8).getContext("2d"),pr:Bt(8,8).getContext("2d"),ink:Bt(8,8).getContext("2d"),bg:o,em:f},n),d=o.createLinearGradient(0,0,1e3,1400);d.addColorStop(0,mt(s.mid,s.deep,.35)),d.addColorStop(1,ct(s.deep,.35)),o.fillStyle=d,o.fillRect(0,0,1e3,1400);let m=Bt(1e3,1400),v=m.getContext("2d");v.fillStyle="#000",v.fillRect(0,0,1e3,1400),(ys[i.look.pattern]||ys.dust)(v,Va(i.seed^77)),o.save(),o.globalAlpha=.07,o.globalCompositeOperation="screen",o.drawImage(m,0,0),o.restore(),c.save(),c.globalAlpha=r>=2?.22:0,c.drawImage(m,0,0),c.restore(),o.save(),o.globalAlpha=.07,In(o,1e3/2,1400*.55,700,"#ffffff"),o.restore(),f.save(),f.globalAlpha=.35,In(f,1e3/2,1400*.55,700,"#ffffff"),f.restore(),u.frame(j=>{Le(j,0,0,1e3,1400,40),Le(j,24,24,952,1352,26,!0)}),u.stroke(j=>Le(j,38,38,924,1324,20),q(u.accentLine(),.6),2);let p=80,g=920,x=(j,ee,ce,Ne={})=>{o.save(),o.font=en(Ne.w||700,Ne.size||28,Ne.fam||"sans",Ne.italic),o.textAlign=Ne.align||"left",o.fillStyle=Ne.fill||s.ink,Ne.spacing&&(o.letterSpacing=Ne.spacing*(Ne.size||28)+"px"),Ne.maxW?o.fillText(j,ee,ce,Ne.maxW):o.fillText(j,ee,ce),o.restore()};In(o,p+34,90,68,s.accent),In(f,p+34,90,68,"#fff"),x("ELITESAND PRO",p+84,98,{size:24,w:600,fam:"num",fill:s.accent,spacing:.16}),x(n.series.en,g,98,{size:24,w:600,fam:"num",fill:q(s.ink,.7),align:"right",spacing:.08});let _=u.fitSize(n.title,g-p,96,48);u.text(n.title,p,128+_*.9,{size:_,fill:s.ink,halo:null,maxW:g-p}),x(`${n.singer}  \xB7  ${Ie("print.key","KEY")} ${n.key}`,p,128+_*.9+52,{size:32,w:700,maxW:g-p,fill:q(s.ink,.82)}),i.signature&&(o.save(),o.textAlign="right",o.font=en(700,32,"serif",!0),o.fillStyle=s.accent,o.fillText(i.signature,g,338,430),o.restore());let y=470;x(Ie("print.score","TOTAL SCORE"),p,y-120,{size:24,w:600,fam:"num",fill:s.accent,spacing:.18});let P=u.score(p-6,y+20,170,{italic:!0,halo:null});x("/ 100",p+P+10,y+18,{size:34,w:600,fam:"num",fill:q(s.ink,.6)}),u.gem(g-85,y-46,150);let w=i.source==="practice"||n.audience;w&&x(yd(),p,y+70,{size:26,maxW:480}),x(`${n.grade.material} \xB7 ${n.grade.materialEn}`,g,y+70,{size:24,w:700,maxW:w?340:g-p,fill:n.grade.color,align:"right"}),o.fillStyle=q(s.accent,.35),o.fillRect(p,y+96,g-p,2);let b=w?ah.map((j,ee)=>Ie("print.rate."+ee,j)):(i.detailLabels||mr).map((j,ee)=>i.source!=="external"&&j===mr[ee]?Ie("detail."+ee,j):j);n.stats.forEach((j,ee)=>{let ce=y+160+ee*84,Ne=w?Math.max(126,Math.min(245,u.measure(b[ee],32,900)+16)):g-p-120;x(b[ee],p,ce,{size:32,w:900,maxW:Ne-10}),w&&x(Ie("print.hint."+ee,ka[ee]),p+Ne,ce,{size:27,maxW:g-p-Ne-120,fill:q(s.ink,.82)});let Ke=w?j+"%":j.toFixed(2);if(x(Ke,g,ce,{size:40,w:800,fam:"num",align:"right",fill:j>=90?s.accent:s.ink}),Le(o,p,ce+18,g-p,14,7),o.fillStyle="rgba(255,255,255,.1)",o.fill(),w&&j===0)return;let Q=(g-p)*j/100,re=o.createLinearGradient(p,0,p+Q,0);if(re.addColorStop(0,q(s.accent,.5)),re.addColorStop(1,r>=5?"#ffffff":s.accent),Le(o,p,ce+18,Math.max(14,Q),14,7),o.fillStyle=re,o.fill(),r>=2&&(c.save(),Le(c,p,ce+18,Math.max(14,Q),14,7),c.fillStyle="#fff",c.fill(),c.restore()),!w)for(let be of[60,75,85,95,98])o.fillStyle="rgba(255,255,255,.35)",o.fillRect(p+(g-p)*be/100-1,ce+14,2,22)});let L=y+160+3*84-22,k=w?[i.scoreMode==="strict"?Ie("print.strict","\u56B4\u683C\u6A21\u5F0F"):Ie("print.normal","\u4E00\u822C\u6A21\u5F0F"),Ie("print.maxCombo","\u6700\u9AD8\u9023\u64CA "+(i.maxCombo||0)+" \u53E5",{count:i.maxCombo||0}),Ie("print.badge.vibrato","\u986B\u97F3")+" "+(i.tech?.VIBRATO||0),Ie("print.badge.longtone","\u9577\u97F3")+" "+(i.tech?.["LONG TONE"]||0),Ie("print.badge.slide","\u6ED1\u97F3")+" "+(i.tech?.SLIDE||0)].join("  \xB7  "):i.source==="external"?Ie("print.external","\u7E3D\u5206\u8207\u7D30\u5206\u7531\u6B63\u5F0F\u8A55\u5206\u7CFB\u7D71\u63D0\u4F9B"):Ie("print.formula","\u793A\u7BC4\u8A08\u7B97")+` (${n.stats.map(j=>j.toFixed(2)).join(" + ")}) \xF7 3 = ${rh(n.stats).toFixed(2)}`;x(k,p,L,{size:w?25:22,maxW:g-p,w:700,fill:q(s.ink,w?.8:.55)});let A=L+62;x(Ie("print.performance","\u672C\u6B21\u6280\u5DE7"),p,A,{size:26,w:900,fill:s.accent}),u.badges(p,A+18,46,{max:3});let S=e.stamp||e.autograph&&Sd(i,e.autograph),F=(i.achievements||[]).slice(0,2).map(j=>V0(j,i,n.series.name));if(x(Ie("print.achievements","\u6210\u5C31\u7D00\u9304"),p,A+112,{size:26,w:900,fill:s.accent}),(F.length?F:[i.sample?Ie("print.noAchievement","\u5C55\u793A\u6A23\u672C\u4E0D\u8A08\u5165\u6210\u5C31"):Ie("print.recorded","\u5B8C\u6210\u4E00\u6B21\u6536\u85CF\u6F14\u5531")]).forEach((j,ee)=>{o.save(),o.fillStyle=s.accent,Cn(o,p+12,A+150+ee*38-9,11,.3),o.fill(),o.restore(),x(j,p+34,A+150+ee*38,{maxW:S?386:g-p-34,size:26,w:700,fill:q(s.ink,.9)})}),S){let j=ee=>Le(ee,g-400,1006,400,120,14);o.save(),j(o),o.clip(),o.drawImage(S,g-400,1006,400,120),o.restore();for(let[ee,ce]of[[o,q(s.accent,.56)],[f,"#ddd"],[c,"#666"]])ee.save(),j(ee),ee.strokeStyle=ce,ee.lineWidth=2.5,ee.stroke(),ee.restore()}let z=1176,W=j=>Le(j,p-16,z,g-p+32,156,18);o.save(),W(o),o.fillStyle="rgba(0,0,0,.38)",o.fill(),o.strokeStyle=q(n.edition.color,.6),o.lineWidth=2,o.stroke(),o.restore(),x(`${n.series.name} \xB7 ${n.edition.name}`,p+8,z+46,{size:30,w:900,maxW:g-p-16});let $=n.audience&&i.variant?.limit>0,V=i.variant?.hidden?Ie("variant.hidden","\u96B1\u85CF\u6B3E"):$?Ie("print.limitedEdition","\u9650\u91CF\u6B3E"):Ie("print.standard","\u4E00\u822C\u767C\u884C"),se=$?String(i.variant.number).padStart(String(i.variant.limit).length,"0")+"/"+i.variant.limit:n.serial;x(n.audience?Ie("print.gallery","\u89C0\u773E\u6536\u85CF")+" \xB7 "+V:`${n.edition.en} \xB7 ${Ie("print.limited","\u9650\u91CF")} ${n.edition.cap}`,p+8,z+84,{size:22,maxW:475,w:600,fam:"num",fill:q(s.ink,.65),spacing:.1});let X=i.sample?Ie("print.sampleSerial","\u5C55\u793A\u6A23\u672C \xB7 \u672A\u767C\u884C \xB7 \u4E0D\u4F54\u5E8F\u865F"):`${Ie("print.cardId","\u5361\u865F")} ${String(i.mintId||"").slice(-12).toUpperCase()} \xB7 ${i.createdAt?new Date(i.createdAt).toLocaleDateString("sv-SE"):""}`;return x(X,p+8,z+124,{size:22,maxW:i.sample?g-p-16:490,w:700,fill:q(s.ink,.65)}),u.text(se,g-4,z+98,{size:72,maxW:345,weight:800,fam:"num",fill:i.sample?"#d0d5df":n.edition.color,align:"right",halo:null}),x(n.audience?$?Ie("print.event","\u6D3B\u52D5\u9650\u91CF \xB7 \u89C0\u773E\u7248"):Ie("print.fan","\u89C0\u773E\u7248"):i.sample?"":Ie("print.local","\u6F14\u5531\u539F\u5361 \xB7 \u672C\u6A5F\u7DE8\u865F"),g-4,z+136,{size:20,maxW:320,w:700,fill:q(s.ink,.55),align:"right"}),{canvas:a,mask:l,info:n,height:dh(h,t)}}function ph(){let i=Bt(),e=i.getContext("2d"),t=Bt(),n=t.getContext("2d"),s=Bt(),r=s.getContext("2d");n.fillStyle="#000",n.fillRect(0,0,1e3,1400);let a=e.createRadialGradient(1e3/2,1400/2,50,1e3/2,1400/2,1400*.75);a.addColorStop(0,"#1b2140"),a.addColorStop(1,"#05060c"),e.fillStyle=a,e.fillRect(0,0,1e3,1400);let o=1400/2+10,l=(u,d,m)=>{u.save(),u.translate(1e3/2,o),u.strokeStyle=d,u.lineWidth=m;for(let v=0;v<48;v++){u.beginPath();for(let p=0;p<=Math.PI*2+.01;p+=.02){let g=330+64*Math.sin(p*7+v*.13)+20*Math.sin(p*23),x=Math.cos(p+v*.0654)*g,_=Math.sin(p+v*.0654)*g;p?u.lineTo(x,_):u.moveTo(x,_)}u.stroke()}u.restore()};l(e,"rgba(214,190,130,.28)",1.2),l(n,"#fff",2),l(r,"rgba(255,255,255,.35)",2),e.save(),e.strokeStyle="rgba(255,255,255,.035)";for(let u=-1400;u<2400;u+=9)e.beginPath(),e.moveTo(u,0),e.lineTo(u+1400,1400),e.stroke();e.restore();for(let u of[e,n,r]){let d=u!==e;u.save(),Le(u,0,0,1e3,1400,40),Le(u,26,26,948,1348,26,!0),u.fillStyle=d?"#fff":an(u,0,0,1e3,1400,"#cdb27a",.9),u.fill("evenodd"),u.strokeStyle=d?"#fff":"rgba(240,220,170,.6)",u.lineWidth=d?3:2,Le(u,44,44,912,1312,18),u.stroke(),u.restore()}let c=236;e.save(),e.beginPath(),e.arc(1e3/2,o,c,0,7),e.fillStyle="#070912",e.fill(),e.lineWidth=8,e.strokeStyle=an(e,1e3/2-c,0,1e3/2+c,0,"#e6cf98"),e.stroke(),e.restore();for(let u of[n,r])u.save(),u.beginPath(),u.arc(1e3/2,o,c,0,7),u.fillStyle="#000",u.fill(),u.lineWidth=12,u.strokeStyle="#fff",u.stroke(),u.restore();let h=360;In(e,1e3/2,o,h,an(e,1e3/2-h/2,o-120,1e3/2+h/2,o+120,"#efdcab")),In(n,1e3/2,o,h,"#fff"),In(r,1e3/2,o,h,"#fff");let f=(u,d,m,v,p,g,x="wide",_=700)=>{u.save(),u.font=en(_,v,x),u.textAlign="center",u.fillStyle=p,u.letterSpacing=g+"px",u.fillText(d,1e3/2+g/2,m),u.restore()};for(let u of[e,r])f(u,"ELITESAND PRO",214,54,u===e?"#f3e2b5":"#fff",12);for(let u of[e,r])f(u,Ie("sampleVoice.neon","\u8072\u5DBC"),300,52,u===e?"rgba(243,226,181,.9)":"rgba(255,255,255,.8)",18,"serif",900);return f(e,"VOICE ARCHIVE",352,24,"rgba(243,226,181,.6)",10,"num",600),f(e,"THE VOICE YOU LEAVE BEHIND",1150,28,"rgba(243,226,181,.75)",8,"num",600),f(e,"VOICE ARCHIVE \xB7 PERFORMANCE",1194,22,"rgba(243,226,181,.5)",8,"num",600),{canvas:i,mask:t,height:dh(s)}}var Ii={};od(Ii,{ACESFilmicToneMapping:()=>Cm,AddEquation:()=>Si,AddOperation:()=>bm,AdditiveAnimationBlendMode:()=>kf,AdditiveBlending:()=>su,AgXToneMapping:()=>Im,AlphaFormat:()=>Uf,AlwaysCompare:()=>Xm,AlwaysDepth:()=>Xo,AlwaysStencilFunc:()=>lu,AmbientLight:()=>yc,AnimationAction:()=>Lc,AnimationClip:()=>ps,AnimationLoader:()=>Fu,AnimationMixer:()=>ef,AnimationObjectGroup:()=>ju,AnimationUtils:()=>IM,ArcCurve:()=>Vl,ArrayCamera:()=>Cl,ArrowHelper:()=>bf,AttachedBindMode:()=>ou,Audio:()=>Rc,AudioAnalyser:()=>Ku,AudioContext:()=>La,AudioListener:()=>Zu,AudioLoader:()=>Yu,AxesHelper:()=>Ef,BackSide:()=>Zt,BasicDepthPacking:()=>Om,BasicShadowMap:()=>Y0,BatchedMesh:()=>Ol,Bone:()=>ua,BooleanKeyframeTrack:()=>hi,Box2:()=>uf,Box3:()=>Ot,Box3Helper:()=>Mf,BoxGeometry:()=>ss,BoxHelper:()=>yf,BufferAttribute:()=>ot,BufferGeometry:()=>Qe,BufferGeometryLoader:()=>Tc,ByteType:()=>Lf,Cache:()=>si,Camera:()=>Ks,CameraHelper:()=>Af,CanvasTexture:()=>da,CapsuleGeometry:()=>Yl,CatmullRomCurve3:()=>Hl,CineonToneMapping:()=>Tm,CircleGeometry:()=>Ql,ClampToEdgeWrapping:()=>bn,Clock:()=>Cc,Color:()=>me,ColorKeyframeTrack:()=>Ta,ColorManagement:()=>nt,CompressedArrayTexture:()=>Lu,CompressedCubeTexture:()=>Pu,CompressedTexture:()=>tr,CompressedTextureLoader:()=>Bu,ConeGeometry:()=>Zl,ConstantAlphaFactor:()=>ym,ConstantColorFactor:()=>xm,Controls:()=>Tf,CubeCamera:()=>wl,CubeReflectionMapping:()=>li,CubeRefractionMapping:()=>bi,CubeTexture:()=>rs,CubeTextureLoader:()=>zu,CubeUVReflectionMapping:()=>ar,CubicBezierCurve:()=>pa,CubicBezierCurve3:()=>Gl,CubicInterpolant:()=>pc,CullFaceBack:()=>iu,CullFaceFront:()=>im,CullFaceFrontBack:()=>q0,CullFaceNone:()=>nm,Curve:()=>pn,CurvePath:()=>ql,CustomBlending:()=>rm,CustomToneMapping:()=>Rm,CylinderGeometry:()=>ir,Cylindrical:()=>cf,Data3DTexture:()=>na,DataArrayTexture:()=>Qs,DataTexture:()=>Jt,DataTextureLoader:()=>ku,DataUtils:()=>av,DecrementStencilOp:()=>og,DecrementWrapStencilOp:()=>cg,DefaultLoadingManager:()=>c0,DepthFormat:()=>ji,DepthStencilFormat:()=>is,DepthTexture:()=>aa,DetachedBindMode:()=>Pm,DirectionalLight:()=>Ac,DirectionalLightHelper:()=>xf,DiscreteInterpolant:()=>mc,DisplayP3ColorSpace:()=>Vc,DodecahedronGeometry:()=>Jl,DoubleSide:()=>kn,DstAlphaFactor:()=>pm,DstColorFactor:()=>gm,DynamicCopyUsage:()=>bg,DynamicDrawUsage:()=>_g,DynamicReadUsage:()=>yg,EdgesGeometry:()=>Kl,EllipseCurve:()=>nr,EqualCompare:()=>Vm,EqualDepth:()=>Yo,EqualStencilFunc:()=>dg,EquirectangularReflectionMapping:()=>Wr,EquirectangularRefractionMapping:()=>Xr,Euler:()=>fn,EventDispatcher:()=>En,ExtrudeGeometry:()=>sr,FileLoader:()=>On,Float16BufferAttribute:()=>vu,Float32BufferAttribute:()=>we,FloatType:()=>nn,Fog:()=>Il,FogExp2:()=>Rl,FramebufferTexture:()=>Iu,FrontSide:()=>oi,Frustum:()=>as,GLBufferAttribute:()=>rf,GLSL1:()=>wg,GLSL3:()=>cu,GreaterCompare:()=>Hm,GreaterDepth:()=>Zo,GreaterEqualCompare:()=>Wm,GreaterEqualDepth:()=>Qo,GreaterEqualStencilFunc:()=>vg,GreaterStencilFunc:()=>mg,GridHelper:()=>vf,Group:()=>Gn,HalfFloatType:()=>or,HemisphereLight:()=>vc,HemisphereLightHelper:()=>gf,IcosahedronGeometry:()=>$l,ImageBitmapLoader:()=>qu,ImageLoader:()=>ms,ImageUtils:()=>bl,IncrementStencilOp:()=>ag,IncrementWrapStencilOp:()=>lg,InstancedBufferAttribute:()=>Ti,InstancedBufferGeometry:()=>wc,InstancedInterleavedBuffer:()=>sf,InstancedMesh:()=>Nl,Int16BufferAttribute:()=>mu,Int32BufferAttribute:()=>gu,Int8BufferAttribute:()=>fu,IntType:()=>Uc,InterleavedBuffer:()=>er,InterleavedBufferAttribute:()=>os,Interpolant:()=>hs,InterpolateDiscrete:()=>Qr,InterpolateLinear:()=>Sl,InterpolateSmooth:()=>ko,InvertStencilOp:()=>hg,KeepStencilOp:()=>qi,KeyframeTrack:()=>mn,LOD:()=>Pl,LatheGeometry:()=>xa,Layers:()=>Zs,LessCompare:()=>km,LessDepth:()=>qo,LessEqualCompare:()=>Vf,LessEqualDepth:()=>ts,LessEqualStencilFunc:()=>pg,LessStencilFunc:()=>fg,Light:()=>Yn,LightProbe:()=>bc,Line:()=>qn,Line3:()=>ff,LineBasicMaterial:()=>Ft,LineCurve:()=>ma,LineCurve3:()=>Wl,LineDashedMaterial:()=>dc,LineLoop:()=>zl,LineSegments:()=>wn,LinearDisplayP3ColorSpace:()=>Ua,LinearFilter:()=>At,LinearInterpolant:()=>wa,LinearMipMapLinearFilter:()=>K0,LinearMipMapNearestFilter:()=>J0,LinearMipmapLinearFilter:()=>hn,LinearMipmapNearestFilter:()=>Ur,LinearSRGBColorSpace:()=>Fn,LinearToneMapping:()=>Em,LinearTransfer:()=>Jr,Loader:()=>Xt,LoaderUtils:()=>Ia,LoadingManager:()=>Ca,LoopOnce:()=>Dm,LoopPingPong:()=>Nm,LoopRepeat:()=>Um,LuminanceAlphaFormat:()=>Ff,LuminanceFormat:()=>Of,MOUSE:()=>W0,Material:()=>Ut,MaterialLoader:()=>Ec,MathUtils:()=>Gg,Matrix2:()=>hf,Matrix3:()=>Xe,Matrix4:()=>Oe,MaxEquation:()=>cm,Mesh:()=>dt,MeshBasicMaterial:()=>dn,MeshDepthMaterial:()=>oa,MeshDistanceMaterial:()=>la,MeshLambertMaterial:()=>uc,MeshMatcapMaterial:()=>fc,MeshNormalMaterial:()=>hc,MeshPhongMaterial:()=>lc,MeshPhysicalMaterial:()=>oc,MeshStandardMaterial:()=>Ea,MeshToonMaterial:()=>cc,MinEquation:()=>lm,MirroredRepeatWrapping:()=>Yr,MixOperation:()=>Sm,MultiplyBlending:()=>au,MultiplyOperation:()=>Pa,NearestFilter:()=>Lt,NearestMipMapLinearFilter:()=>Z0,NearestMipMapNearestFilter:()=>Q0,NearestMipmapLinearFilter:()=>ks,NearestMipmapNearestFilter:()=>If,NeutralToneMapping:()=>Lm,NeverCompare:()=>zm,NeverDepth:()=>Wo,NeverStencilFunc:()=>ug,NoBlending:()=>ri,NoColorSpace:()=>cn,NoToneMapping:()=>ai,NormalAnimationBlendMode:()=>kc,NormalBlending:()=>$i,NotEqualCompare:()=>Gm,NotEqualDepth:()=>Jo,NotEqualStencilFunc:()=>gg,NumberKeyframeTrack:()=>us,Object3D:()=>st,ObjectLoader:()=>Xu,ObjectSpaceNormalMap:()=>Bm,OctahedronGeometry:()=>Sa,OneFactor:()=>um,OneMinusConstantAlphaFactor:()=>Mm,OneMinusConstantColorFactor:()=>Am,OneMinusDstAlphaFactor:()=>mm,OneMinusDstColorFactor:()=>vm,OneMinusSrcAlphaFactor:()=>Go,OneMinusSrcColorFactor:()=>dm,OrthographicCamera:()=>wi,P3Primaries:()=>$r,PCFShadowMap:()=>Rf,PCFSoftShadowMap:()=>sm,PMREMGenerator:()=>ra,Path:()=>ls,PerspectiveCamera:()=>Tt,Plane:()=>zn,PlaneGeometry:()=>$s,PlaneHelper:()=>Sf,PointLight:()=>xc,PointLightHelper:()=>mf,Points:()=>kl,PointsMaterial:()=>fa,PolarGridHelper:()=>_f,PolyhedronGeometry:()=>Ci,PositionalAudio:()=>Ju,PropertyBinding:()=>ht,PropertyMixer:()=>Ic,QuadraticBezierCurve:()=>ga,QuadraticBezierCurve3:()=>va,Quaternion:()=>Gt,QuaternionKeyframeTrack:()=>fs,QuaternionLinearInterpolant:()=>gc,RED_GREEN_RGTC2_Format:()=>yl,RED_RGTC1_Format:()=>zf,REVISION:()=>Pc,RGBADepthPacking:()=>Fm,RGBAFormat:()=>Pt,RGBAIntegerFormat:()=>zc,RGBA_ASTC_10x10_Format:()=>ml,RGBA_ASTC_10x5_Format:()=>fl,RGBA_ASTC_10x6_Format:()=>dl,RGBA_ASTC_10x8_Format:()=>pl,RGBA_ASTC_12x10_Format:()=>gl,RGBA_ASTC_12x12_Format:()=>vl,RGBA_ASTC_4x4_Format:()=>sl,RGBA_ASTC_5x4_Format:()=>rl,RGBA_ASTC_5x5_Format:()=>al,RGBA_ASTC_6x5_Format:()=>ol,RGBA_ASTC_6x6_Format:()=>ll,RGBA_ASTC_8x5_Format:()=>cl,RGBA_ASTC_8x6_Format:()=>hl,RGBA_ASTC_8x8_Format:()=>ul,RGBA_BPTC_Format:()=>zr,RGBA_ETC2_EAC_Format:()=>il,RGBA_PVRTC_2BPPV1_Format:()=>el,RGBA_PVRTC_4BPPV1_Format:()=>jo,RGBA_S3TC_DXT1_Format:()=>Or,RGBA_S3TC_DXT3_Format:()=>Fr,RGBA_S3TC_DXT5_Format:()=>Br,RGBDepthPacking:()=>ng,RGBFormat:()=>Nf,RGBIntegerFormat:()=>$0,RGB_BPTC_SIGNED_Format:()=>_l,RGB_BPTC_UNSIGNED_Format:()=>xl,RGB_ETC1_Format:()=>tl,RGB_ETC2_Format:()=>nl,RGB_PVRTC_2BPPV1_Format:()=>$o,RGB_PVRTC_4BPPV1_Format:()=>Ko,RGB_S3TC_DXT1_Format:()=>Nr,RGDepthPacking:()=>ig,RGFormat:()=>Bf,RGIntegerFormat:()=>Bc,RawShaderMaterial:()=>ac,Ray:()=>Ei,Raycaster:()=>af,Rec709Primaries:()=>Kr,RectAreaLight:()=>Mc,RedFormat:()=>Fc,RedIntegerFormat:()=>Da,ReinhardToneMapping:()=>wm,RenderTarget:()=>El,RepeatWrapping:()=>qr,ReplaceStencilOp:()=>rg,ReverseSubtractEquation:()=>om,RingGeometry:()=>jl,SIGNED_RED_GREEN_RGTC2_Format:()=>Ml,SIGNED_RED_RGTC1_Format:()=>Al,SRGBColorSpace:()=>Sn,SRGBTransfer:()=>ft,Scene:()=>js,ShaderChunk:()=>Ye,ShaderLib:()=>Un,ShaderMaterial:()=>Wt,ShadowMaterial:()=>rc,Shape:()=>Nn,ShapeGeometry:()=>rr,ShapePath:()=>wf,ShapeUtils:()=>Wn,ShortType:()=>Pf,Skeleton:()=>Ul,SkeletonHelper:()=>pf,SkinnedMesh:()=>Dl,Source:()=>ii,Sphere:()=>Dt,SphereGeometry:()=>ba,Spherical:()=>lf,SphericalHarmonics3:()=>Sc,SplineCurve:()=>_a,SpotLight:()=>_c,SpotLightHelper:()=>df,Sprite:()=>Ll,SpriteMaterial:()=>ha,SrcAlphaFactor:()=>Ho,SrcAlphaSaturateFactor:()=>_m,SrcColorFactor:()=>fm,StaticCopyUsage:()=>Sg,StaticDrawUsage:()=>jr,StaticReadUsage:()=>Ag,StereoCamera:()=>Qu,StreamCopyUsage:()=>Eg,StreamDrawUsage:()=>xg,StreamReadUsage:()=>Mg,StringKeyframeTrack:()=>ui,SubtractEquation:()=>am,SubtractiveBlending:()=>ru,TOUCH:()=>X0,TangentSpaceNormalMap:()=>Ri,TetrahedronGeometry:()=>ec,Texture:()=>wt,TextureLoader:()=>Vu,TextureUtils:()=>By,TorusGeometry:()=>tc,TorusKnotGeometry:()=>nc,Triangle:()=>Vn,TriangleFanDrawMode:()=>tg,TriangleStripDrawMode:()=>eg,TrianglesDrawMode:()=>j0,TubeGeometry:()=>ic,UVMapping:()=>Dc,Uint16BufferAttribute:()=>ia,Uint32BufferAttribute:()=>sa,Uint8BufferAttribute:()=>du,Uint8ClampedBufferAttribute:()=>pu,Uniform:()=>tf,UniformsGroup:()=>nf,UniformsLib:()=>de,UniformsUtils:()=>Jm,UnsignedByteType:()=>Xn,UnsignedInt248Type:()=>ns,UnsignedInt5999Type:()=>Df,UnsignedIntType:()=>ci,UnsignedShort4444Type:()=>Nc,UnsignedShort5551Type:()=>Oc,UnsignedShortType:()=>qs,VSMShadowMap:()=>Bn,Vector2:()=>K,Vector3:()=>R,Vector4:()=>Je,VectorKeyframeTrack:()=>ds,VideoTexture:()=>Ru,WebGL3DRenderTarget:()=>uu,WebGLArrayRenderTarget:()=>hu,WebGLCoordinateSystem:()=>Hn,WebGLCubeRenderTarget:()=>Tl,WebGLMultipleRenderTargets:()=>Cf,WebGLRenderTarget:()=>Kt,WebGLRenderer:()=>ca,WebGLUtils:()=>n0,WebGPUCoordinateSystem:()=>ea,WireframeGeometry:()=>sc,WrapAroundEnding:()=>Zr,ZeroCurvatureEnding:()=>Zi,ZeroFactor:()=>hm,ZeroSlopeEnding:()=>Ji,ZeroStencilOp:()=>sg,createCanvasElement:()=>Ym});var Pc="169",W0={LEFT:0,MIDDLE:1,RIGHT:2,ROTATE:0,DOLLY:1,PAN:2},X0={ROTATE:0,PAN:1,DOLLY_PAN:2,DOLLY_ROTATE:3},nm=0,iu=1,im=2,q0=3,Y0=0,Rf=1,sm=2,Bn=3,oi=0,Zt=1,kn=2,ri=0,$i=1,su=2,ru=3,au=4,rm=5,Si=100,am=101,om=102,lm=103,cm=104,hm=200,um=201,fm=202,dm=203,Ho=204,Go=205,pm=206,mm=207,gm=208,vm=209,_m=210,xm=211,Am=212,ym=213,Mm=214,Wo=0,Xo=1,qo=2,ts=3,Yo=4,Qo=5,Zo=6,Jo=7,Pa=0,Sm=1,bm=2,ai=0,Em=1,wm=2,Tm=3,Cm=4,Rm=5,Im=6,Lm=7,ou="attached",Pm="detached",Dc=300,li=301,bi=302,Wr=303,Xr=304,ar=306,qr=1e3,bn=1001,Yr=1002,Lt=1003,If=1004,Q0=1004,ks=1005,Z0=1005,At=1006,Ur=1007,J0=1007,hn=1008,K0=1008,Xn=1009,Lf=1010,Pf=1011,qs=1012,Uc=1013,ci=1014,nn=1015,or=1016,Nc=1017,Oc=1018,ns=1020,Df=35902,Uf=1021,Nf=1022,Pt=1023,Of=1024,Ff=1025,ji=1026,is=1027,Fc=1028,Da=1029,Bf=1030,Bc=1031,$0=1032,zc=1033,Nr=33776,Or=33777,Fr=33778,Br=33779,Ko=35840,$o=35841,jo=35842,el=35843,tl=36196,nl=37492,il=37496,sl=37808,rl=37809,al=37810,ol=37811,ll=37812,cl=37813,hl=37814,ul=37815,fl=37816,dl=37817,pl=37818,ml=37819,gl=37820,vl=37821,zr=36492,_l=36494,xl=36495,zf=36283,Al=36284,yl=36285,Ml=36286,Dm=2200,Um=2201,Nm=2202,Qr=2300,Sl=2301,ko=2302,Zi=2400,Ji=2401,Zr=2402,kc=2500,kf=2501,j0=0,eg=1,tg=2,Om=3200,Fm=3201,ng=3202,ig=3203,Ri=0,Bm=1,cn="",Sn="srgb",Fn="srgb-linear",Vc="display-p3",Ua="display-p3-linear",Jr="linear",ft="srgb",Kr="rec709",$r="p3",sg=0,qi=7680,rg=7681,ag=7682,og=7683,lg=34055,cg=34056,hg=5386,ug=512,fg=513,dg=514,pg=515,mg=516,gg=517,vg=518,lu=519,zm=512,km=513,Vm=514,Vf=515,Hm=516,Gm=517,Wm=518,Xm=519,jr=35044,_g=35048,xg=35040,Ag=35045,yg=35049,Mg=35041,Sg=35046,bg=35050,Eg=35042,wg="100",cu="300 es",Hn=2e3,ea=2001,En=class{addEventListener(e,t){this._listeners===void 0&&(this._listeners={});let n=this._listeners;n[e]===void 0&&(n[e]=[]),n[e].indexOf(t)===-1&&n[e].push(t)}hasEventListener(e,t){if(this._listeners===void 0)return!1;let n=this._listeners;return n[e]!==void 0&&n[e].indexOf(t)!==-1}removeEventListener(e,t){if(this._listeners===void 0)return;let s=this._listeners[e];if(s!==void 0){let r=s.indexOf(t);r!==-1&&s.splice(r,1)}}dispatchEvent(e){if(this._listeners===void 0)return;let n=this._listeners[e.type];if(n!==void 0){e.target=this;let s=n.slice(0);for(let r=0,a=s.length;r<a;r++)s[r].call(this,e);e.target=null}}},kt=["00","01","02","03","04","05","06","07","08","09","0a","0b","0c","0d","0e","0f","10","11","12","13","14","15","16","17","18","19","1a","1b","1c","1d","1e","1f","20","21","22","23","24","25","26","27","28","29","2a","2b","2c","2d","2e","2f","30","31","32","33","34","35","36","37","38","39","3a","3b","3c","3d","3e","3f","40","41","42","43","44","45","46","47","48","49","4a","4b","4c","4d","4e","4f","50","51","52","53","54","55","56","57","58","59","5a","5b","5c","5d","5e","5f","60","61","62","63","64","65","66","67","68","69","6a","6b","6c","6d","6e","6f","70","71","72","73","74","75","76","77","78","79","7a","7b","7c","7d","7e","7f","80","81","82","83","84","85","86","87","88","89","8a","8b","8c","8d","8e","8f","90","91","92","93","94","95","96","97","98","99","9a","9b","9c","9d","9e","9f","a0","a1","a2","a3","a4","a5","a6","a7","a8","a9","aa","ab","ac","ad","ae","af","b0","b1","b2","b3","b4","b5","b6","b7","b8","b9","ba","bb","bc","bd","be","bf","c0","c1","c2","c3","c4","c5","c6","c7","c8","c9","ca","cb","cc","cd","ce","cf","d0","d1","d2","d3","d4","d5","d6","d7","d8","d9","da","db","dc","dd","de","df","e0","e1","e2","e3","e4","e5","e6","e7","e8","e9","ea","eb","ec","ed","ee","ef","f0","f1","f2","f3","f4","f5","f6","f7","f8","f9","fa","fb","fc","fd","fe","ff"],Ed=1234567,es=Math.PI/180,Ys=180/Math.PI;function un(){let i=Math.random()*4294967295|0,e=Math.random()*4294967295|0,t=Math.random()*4294967295|0,n=Math.random()*4294967295|0;return(kt[i&255]+kt[i>>8&255]+kt[i>>16&255]+kt[i>>24&255]+"-"+kt[e&255]+kt[e>>8&255]+"-"+kt[e>>16&15|64]+kt[e>>24&255]+"-"+kt[t&63|128]+kt[t>>8&255]+"-"+kt[t>>16&255]+kt[t>>24&255]+kt[n&255]+kt[n>>8&255]+kt[n>>16&255]+kt[n>>24&255]).toLowerCase()}function xt(i,e,t){return Math.max(e,Math.min(t,i))}function Hf(i,e){return(i%e+e)%e}function Tg(i,e,t,n,s){return n+(i-e)*(s-n)/(t-e)}function Cg(i,e,t){return i!==e?(t-i)/(e-i):0}function kr(i,e,t){return(1-t)*i+t*e}function Rg(i,e,t,n){return kr(i,e,1-Math.exp(-t*n))}function Ig(i,e=1){return e-Math.abs(Hf(i,e*2)-e)}function Lg(i,e,t){return i<=e?0:i>=t?1:(i=(i-e)/(t-e),i*i*(3-2*i))}function Pg(i,e,t){return i<=e?0:i>=t?1:(i=(i-e)/(t-e),i*i*i*(i*(i*6-15)+10))}function Dg(i,e){return i+Math.floor(Math.random()*(e-i+1))}function Ug(i,e){return i+Math.random()*(e-i)}function Ng(i){return i*(.5-Math.random())}function Og(i){i!==void 0&&(Ed=i);let e=Ed+=1831565813;return e=Math.imul(e^e>>>15,e|1),e^=e+Math.imul(e^e>>>7,e|61),((e^e>>>14)>>>0)/4294967296}function Fg(i){return i*es}function Bg(i){return i*Ys}function zg(i){return(i&i-1)===0&&i!==0}function kg(i){return Math.pow(2,Math.ceil(Math.log(i)/Math.LN2))}function Vg(i){return Math.pow(2,Math.floor(Math.log(i)/Math.LN2))}function Hg(i,e,t,n,s){let r=Math.cos,a=Math.sin,o=r(t/2),l=a(t/2),c=r((e+n)/2),h=a((e+n)/2),f=r((e-n)/2),u=a((e-n)/2),d=r((n-e)/2),m=a((n-e)/2);switch(s){case"XYX":i.set(o*h,l*f,l*u,o*c);break;case"YZY":i.set(l*u,o*h,l*f,o*c);break;case"ZXZ":i.set(l*f,l*u,o*h,o*c);break;case"XZX":i.set(o*h,l*m,l*d,o*c);break;case"YXY":i.set(l*d,o*h,l*m,o*c);break;case"ZYZ":i.set(l*m,l*d,o*h,o*c);break;default:console.warn("THREE.MathUtils: .setQuaternionFromProperEuler() encountered an unknown order: "+s)}}function Qt(i,e){switch(e.constructor){case Float32Array:return i;case Uint32Array:return i/4294967295;case Uint16Array:return i/65535;case Uint8Array:return i/255;case Int32Array:return Math.max(i/2147483647,-1);case Int16Array:return Math.max(i/32767,-1);case Int8Array:return Math.max(i/127,-1);default:throw new Error("Invalid component type.")}}function qe(i,e){switch(e.constructor){case Float32Array:return i;case Uint32Array:return Math.round(i*4294967295);case Uint16Array:return Math.round(i*65535);case Uint8Array:return Math.round(i*255);case Int32Array:return Math.round(i*2147483647);case Int16Array:return Math.round(i*32767);case Int8Array:return Math.round(i*127);default:throw new Error("Invalid component type.")}}var Gg={DEG2RAD:es,RAD2DEG:Ys,generateUUID:un,clamp:xt,euclideanModulo:Hf,mapLinear:Tg,inverseLerp:Cg,lerp:kr,damp:Rg,pingpong:Ig,smoothstep:Lg,smootherstep:Pg,randInt:Dg,randFloat:Ug,randFloatSpread:Ng,seededRandom:Og,degToRad:Fg,radToDeg:Bg,isPowerOfTwo:zg,ceilPowerOfTwo:kg,floorPowerOfTwo:Vg,setQuaternionFromProperEuler:Hg,normalize:qe,denormalize:Qt},K=class i{constructor(e=0,t=0){i.prototype.isVector2=!0,this.x=e,this.y=t}get width(){return this.x}set width(e){this.x=e}get height(){return this.y}set height(e){this.y=e}set(e,t){return this.x=e,this.y=t,this}setScalar(e){return this.x=e,this.y=e,this}setX(e){return this.x=e,this}setY(e){return this.y=e,this}setComponent(e,t){switch(e){case 0:this.x=t;break;case 1:this.y=t;break;default:throw new Error("index is out of range: "+e)}return this}getComponent(e){switch(e){case 0:return this.x;case 1:return this.y;default:throw new Error("index is out of range: "+e)}}clone(){return new this.constructor(this.x,this.y)}copy(e){return this.x=e.x,this.y=e.y,this}add(e){return this.x+=e.x,this.y+=e.y,this}addScalar(e){return this.x+=e,this.y+=e,this}addVectors(e,t){return this.x=e.x+t.x,this.y=e.y+t.y,this}addScaledVector(e,t){return this.x+=e.x*t,this.y+=e.y*t,this}sub(e){return this.x-=e.x,this.y-=e.y,this}subScalar(e){return this.x-=e,this.y-=e,this}subVectors(e,t){return this.x=e.x-t.x,this.y=e.y-t.y,this}multiply(e){return this.x*=e.x,this.y*=e.y,this}multiplyScalar(e){return this.x*=e,this.y*=e,this}divide(e){return this.x/=e.x,this.y/=e.y,this}divideScalar(e){return this.multiplyScalar(1/e)}applyMatrix3(e){let t=this.x,n=this.y,s=e.elements;return this.x=s[0]*t+s[3]*n+s[6],this.y=s[1]*t+s[4]*n+s[7],this}min(e){return this.x=Math.min(this.x,e.x),this.y=Math.min(this.y,e.y),this}max(e){return this.x=Math.max(this.x,e.x),this.y=Math.max(this.y,e.y),this}clamp(e,t){return this.x=Math.max(e.x,Math.min(t.x,this.x)),this.y=Math.max(e.y,Math.min(t.y,this.y)),this}clampScalar(e,t){return this.x=Math.max(e,Math.min(t,this.x)),this.y=Math.max(e,Math.min(t,this.y)),this}clampLength(e,t){let n=this.length();return this.divideScalar(n||1).multiplyScalar(Math.max(e,Math.min(t,n)))}floor(){return this.x=Math.floor(this.x),this.y=Math.floor(this.y),this}ceil(){return this.x=Math.ceil(this.x),this.y=Math.ceil(this.y),this}round(){return this.x=Math.round(this.x),this.y=Math.round(this.y),this}roundToZero(){return this.x=Math.trunc(this.x),this.y=Math.trunc(this.y),this}negate(){return this.x=-this.x,this.y=-this.y,this}dot(e){return this.x*e.x+this.y*e.y}cross(e){return this.x*e.y-this.y*e.x}lengthSq(){return this.x*this.x+this.y*this.y}length(){return Math.sqrt(this.x*this.x+this.y*this.y)}manhattanLength(){return Math.abs(this.x)+Math.abs(this.y)}normalize(){return this.divideScalar(this.length()||1)}angle(){return Math.atan2(-this.y,-this.x)+Math.PI}angleTo(e){let t=Math.sqrt(this.lengthSq()*e.lengthSq());if(t===0)return Math.PI/2;let n=this.dot(e)/t;return Math.acos(xt(n,-1,1))}distanceTo(e){return Math.sqrt(this.distanceToSquared(e))}distanceToSquared(e){let t=this.x-e.x,n=this.y-e.y;return t*t+n*n}manhattanDistanceTo(e){return Math.abs(this.x-e.x)+Math.abs(this.y-e.y)}setLength(e){return this.normalize().multiplyScalar(e)}lerp(e,t){return this.x+=(e.x-this.x)*t,this.y+=(e.y-this.y)*t,this}lerpVectors(e,t,n){return this.x=e.x+(t.x-e.x)*n,this.y=e.y+(t.y-e.y)*n,this}equals(e){return e.x===this.x&&e.y===this.y}fromArray(e,t=0){return this.x=e[t],this.y=e[t+1],this}toArray(e=[],t=0){return e[t]=this.x,e[t+1]=this.y,e}fromBufferAttribute(e,t){return this.x=e.getX(t),this.y=e.getY(t),this}rotateAround(e,t){let n=Math.cos(t),s=Math.sin(t),r=this.x-e.x,a=this.y-e.y;return this.x=r*n-a*s+e.x,this.y=r*s+a*n+e.y,this}random(){return this.x=Math.random(),this.y=Math.random(),this}*[Symbol.iterator](){yield this.x,yield this.y}},Xe=class i{constructor(e,t,n,s,r,a,o,l,c){i.prototype.isMatrix3=!0,this.elements=[1,0,0,0,1,0,0,0,1],e!==void 0&&this.set(e,t,n,s,r,a,o,l,c)}set(e,t,n,s,r,a,o,l,c){let h=this.elements;return h[0]=e,h[1]=s,h[2]=o,h[3]=t,h[4]=r,h[5]=l,h[6]=n,h[7]=a,h[8]=c,this}identity(){return this.set(1,0,0,0,1,0,0,0,1),this}copy(e){let t=this.elements,n=e.elements;return t[0]=n[0],t[1]=n[1],t[2]=n[2],t[3]=n[3],t[4]=n[4],t[5]=n[5],t[6]=n[6],t[7]=n[7],t[8]=n[8],this}extractBasis(e,t,n){return e.setFromMatrix3Column(this,0),t.setFromMatrix3Column(this,1),n.setFromMatrix3Column(this,2),this}setFromMatrix4(e){let t=e.elements;return this.set(t[0],t[4],t[8],t[1],t[5],t[9],t[2],t[6],t[10]),this}multiply(e){return this.multiplyMatrices(this,e)}premultiply(e){return this.multiplyMatrices(e,this)}multiplyMatrices(e,t){let n=e.elements,s=t.elements,r=this.elements,a=n[0],o=n[3],l=n[6],c=n[1],h=n[4],f=n[7],u=n[2],d=n[5],m=n[8],v=s[0],p=s[3],g=s[6],x=s[1],_=s[4],y=s[7],P=s[2],w=s[5],b=s[8];return r[0]=a*v+o*x+l*P,r[3]=a*p+o*_+l*w,r[6]=a*g+o*y+l*b,r[1]=c*v+h*x+f*P,r[4]=c*p+h*_+f*w,r[7]=c*g+h*y+f*b,r[2]=u*v+d*x+m*P,r[5]=u*p+d*_+m*w,r[8]=u*g+d*y+m*b,this}multiplyScalar(e){let t=this.elements;return t[0]*=e,t[3]*=e,t[6]*=e,t[1]*=e,t[4]*=e,t[7]*=e,t[2]*=e,t[5]*=e,t[8]*=e,this}determinant(){let e=this.elements,t=e[0],n=e[1],s=e[2],r=e[3],a=e[4],o=e[5],l=e[6],c=e[7],h=e[8];return t*a*h-t*o*c-n*r*h+n*o*l+s*r*c-s*a*l}invert(){let e=this.elements,t=e[0],n=e[1],s=e[2],r=e[3],a=e[4],o=e[5],l=e[6],c=e[7],h=e[8],f=h*a-o*c,u=o*l-h*r,d=c*r-a*l,m=t*f+n*u+s*d;if(m===0)return this.set(0,0,0,0,0,0,0,0,0);let v=1/m;return e[0]=f*v,e[1]=(s*c-h*n)*v,e[2]=(o*n-s*a)*v,e[3]=u*v,e[4]=(h*t-s*l)*v,e[5]=(s*r-o*t)*v,e[6]=d*v,e[7]=(n*l-c*t)*v,e[8]=(a*t-n*r)*v,this}transpose(){let e,t=this.elements;return e=t[1],t[1]=t[3],t[3]=e,e=t[2],t[2]=t[6],t[6]=e,e=t[5],t[5]=t[7],t[7]=e,this}getNormalMatrix(e){return this.setFromMatrix4(e).invert().transpose()}transposeIntoArray(e){let t=this.elements;return e[0]=t[0],e[1]=t[3],e[2]=t[6],e[3]=t[1],e[4]=t[4],e[5]=t[7],e[6]=t[2],e[7]=t[5],e[8]=t[8],this}setUvTransform(e,t,n,s,r,a,o){let l=Math.cos(r),c=Math.sin(r);return this.set(n*l,n*c,-n*(l*a+c*o)+a+e,-s*c,s*l,-s*(-c*a+l*o)+o+t,0,0,1),this}scale(e,t){return this.premultiply(mh.makeScale(e,t)),this}rotate(e){return this.premultiply(mh.makeRotation(-e)),this}translate(e,t){return this.premultiply(mh.makeTranslation(e,t)),this}makeTranslation(e,t){return e.isVector2?this.set(1,0,e.x,0,1,e.y,0,0,1):this.set(1,0,e,0,1,t,0,0,1),this}makeRotation(e){let t=Math.cos(e),n=Math.sin(e);return this.set(t,-n,0,n,t,0,0,0,1),this}makeScale(e,t){return this.set(e,0,0,0,t,0,0,0,1),this}equals(e){let t=this.elements,n=e.elements;for(let s=0;s<9;s++)if(t[s]!==n[s])return!1;return!0}fromArray(e,t=0){for(let n=0;n<9;n++)this.elements[n]=e[n+t];return this}toArray(e=[],t=0){let n=this.elements;return e[t]=n[0],e[t+1]=n[1],e[t+2]=n[2],e[t+3]=n[3],e[t+4]=n[4],e[t+5]=n[5],e[t+6]=n[6],e[t+7]=n[7],e[t+8]=n[8],e}clone(){return new this.constructor().fromArray(this.elements)}},mh=new Xe;function qm(i){for(let e=i.length-1;e>=0;--e)if(i[e]>=65535)return!0;return!1}var Wg={Int8Array,Uint8Array,Uint8ClampedArray,Int16Array,Uint16Array,Int32Array,Uint32Array,Float32Array,Float64Array};function Vs(i,e){return new Wg[i](e)}function ta(i){return document.createElementNS("http://www.w3.org/1999/xhtml",i)}function Ym(){let i=ta("canvas");return i.style.display="block",i}var wd={};function Vo(i){i in wd||(wd[i]=!0,console.warn(i))}function Xg(i,e,t){return new Promise(function(n,s){function r(){switch(i.clientWaitSync(e,i.SYNC_FLUSH_COMMANDS_BIT,0)){case i.WAIT_FAILED:s();break;case i.TIMEOUT_EXPIRED:setTimeout(r,t);break;default:n()}}setTimeout(r,t)})}function qg(i){let e=i.elements;e[2]=.5*e[2]+.5*e[3],e[6]=.5*e[6]+.5*e[7],e[10]=.5*e[10]+.5*e[11],e[14]=.5*e[14]+.5*e[15]}function Yg(i){let e=i.elements;e[11]===-1?(e[10]=-e[10]-1,e[14]=-e[14]):(e[10]=-e[10],e[14]=-e[14]+1)}var Td=new Xe().set(.8224621,.177538,0,.0331941,.9668058,0,.0170827,.0723974,.9105199),Cd=new Xe().set(1.2249401,-.2249404,0,-.0420569,1.0420571,0,-.0196376,-.0786361,1.0982735),xr={[Fn]:{transfer:Jr,primaries:Kr,luminanceCoefficients:[.2126,.7152,.0722],toReference:i=>i,fromReference:i=>i},[Sn]:{transfer:ft,primaries:Kr,luminanceCoefficients:[.2126,.7152,.0722],toReference:i=>i.convertSRGBToLinear(),fromReference:i=>i.convertLinearToSRGB()},[Ua]:{transfer:Jr,primaries:$r,luminanceCoefficients:[.2289,.6917,.0793],toReference:i=>i.applyMatrix3(Cd),fromReference:i=>i.applyMatrix3(Td)},[Vc]:{transfer:ft,primaries:$r,luminanceCoefficients:[.2289,.6917,.0793],toReference:i=>i.convertSRGBToLinear().applyMatrix3(Cd),fromReference:i=>i.applyMatrix3(Td).convertLinearToSRGB()}},Qg=new Set([Fn,Ua]),nt={enabled:!0,_workingColorSpace:Fn,get workingColorSpace(){return this._workingColorSpace},set workingColorSpace(i){if(!Qg.has(i))throw new Error(`Unsupported working color space, "${i}".`);this._workingColorSpace=i},convert:function(i,e,t){if(this.enabled===!1||e===t||!e||!t)return i;let n=xr[e].toReference,s=xr[t].fromReference;return s(n(i))},fromWorkingColorSpace:function(i,e){return this.convert(i,this._workingColorSpace,e)},toWorkingColorSpace:function(i,e){return this.convert(i,e,this._workingColorSpace)},getPrimaries:function(i){return xr[i].primaries},getTransfer:function(i){return i===cn?Jr:xr[i].transfer},getLuminanceCoefficients:function(i,e=this._workingColorSpace){return i.fromArray(xr[e].luminanceCoefficients)}};function Ws(i){return i<.04045?i*.0773993808:Math.pow(i*.9478672986+.0521327014,2.4)}function gh(i){return i<.0031308?i*12.92:1.055*Math.pow(i,.41666)-.055}var Ms,bl=class{static getDataURL(e){if(/^data:/i.test(e.src)||typeof HTMLCanvasElement>"u")return e.src;let t;if(e instanceof HTMLCanvasElement)t=e;else{Ms===void 0&&(Ms=ta("canvas")),Ms.width=e.width,Ms.height=e.height;let n=Ms.getContext("2d");e instanceof ImageData?n.putImageData(e,0,0):n.drawImage(e,0,0,e.width,e.height),t=Ms}return t.width>2048||t.height>2048?(console.warn("THREE.ImageUtils.getDataURL: Image converted to jpg for performance reasons",e),t.toDataURL("image/jpeg",.6)):t.toDataURL("image/png")}static sRGBToLinear(e){if(typeof HTMLImageElement<"u"&&e instanceof HTMLImageElement||typeof HTMLCanvasElement<"u"&&e instanceof HTMLCanvasElement||typeof ImageBitmap<"u"&&e instanceof ImageBitmap){let t=ta("canvas");t.width=e.width,t.height=e.height;let n=t.getContext("2d");n.drawImage(e,0,0,e.width,e.height);let s=n.getImageData(0,0,e.width,e.height),r=s.data;for(let a=0;a<r.length;a++)r[a]=Ws(r[a]/255)*255;return n.putImageData(s,0,0),t}else if(e.data){let t=e.data.slice(0);for(let n=0;n<t.length;n++)t instanceof Uint8Array||t instanceof Uint8ClampedArray?t[n]=Math.floor(Ws(t[n]/255)*255):t[n]=Ws(t[n]);return{data:t,width:e.width,height:e.height}}else return console.warn("THREE.ImageUtils.sRGBToLinear(): Unsupported image type. No color space conversion applied."),e}},Zg=0,ii=class{constructor(e=null){this.isSource=!0,Object.defineProperty(this,"id",{value:Zg++}),this.uuid=un(),this.data=e,this.dataReady=!0,this.version=0}set needsUpdate(e){e===!0&&this.version++}toJSON(e){let t=e===void 0||typeof e=="string";if(!t&&e.images[this.uuid]!==void 0)return e.images[this.uuid];let n={uuid:this.uuid,url:""},s=this.data;if(s!==null){let r;if(Array.isArray(s)){r=[];for(let a=0,o=s.length;a<o;a++)s[a].isDataTexture?r.push(vh(s[a].image)):r.push(vh(s[a]))}else r=vh(s);n.url=r}return t||(e.images[this.uuid]=n),n}};function vh(i){return typeof HTMLImageElement<"u"&&i instanceof HTMLImageElement||typeof HTMLCanvasElement<"u"&&i instanceof HTMLCanvasElement||typeof ImageBitmap<"u"&&i instanceof ImageBitmap?bl.getDataURL(i):i.data?{data:Array.from(i.data),width:i.width,height:i.height,type:i.data.constructor.name}:(console.warn("THREE.Texture: Unable to serialize Texture."),{})}var Jg=0,wt=class i extends En{constructor(e=i.DEFAULT_IMAGE,t=i.DEFAULT_MAPPING,n=bn,s=bn,r=At,a=hn,o=Pt,l=Xn,c=i.DEFAULT_ANISOTROPY,h=cn){super(),this.isTexture=!0,Object.defineProperty(this,"id",{value:Jg++}),this.uuid=un(),this.name="",this.source=new ii(e),this.mipmaps=[],this.mapping=t,this.channel=0,this.wrapS=n,this.wrapT=s,this.magFilter=r,this.minFilter=a,this.anisotropy=c,this.format=o,this.internalFormat=null,this.type=l,this.offset=new K(0,0),this.repeat=new K(1,1),this.center=new K(0,0),this.rotation=0,this.matrixAutoUpdate=!0,this.matrix=new Xe,this.generateMipmaps=!0,this.premultiplyAlpha=!1,this.flipY=!0,this.unpackAlignment=4,this.colorSpace=h,this.userData={},this.version=0,this.onUpdate=null,this.isRenderTargetTexture=!1,this.pmremVersion=0}get image(){return this.source.data}set image(e=null){this.source.data=e}updateMatrix(){this.matrix.setUvTransform(this.offset.x,this.offset.y,this.repeat.x,this.repeat.y,this.rotation,this.center.x,this.center.y)}clone(){return new this.constructor().copy(this)}copy(e){return this.name=e.name,this.source=e.source,this.mipmaps=e.mipmaps.slice(0),this.mapping=e.mapping,this.channel=e.channel,this.wrapS=e.wrapS,this.wrapT=e.wrapT,this.magFilter=e.magFilter,this.minFilter=e.minFilter,this.anisotropy=e.anisotropy,this.format=e.format,this.internalFormat=e.internalFormat,this.type=e.type,this.offset.copy(e.offset),this.repeat.copy(e.repeat),this.center.copy(e.center),this.rotation=e.rotation,this.matrixAutoUpdate=e.matrixAutoUpdate,this.matrix.copy(e.matrix),this.generateMipmaps=e.generateMipmaps,this.premultiplyAlpha=e.premultiplyAlpha,this.flipY=e.flipY,this.unpackAlignment=e.unpackAlignment,this.colorSpace=e.colorSpace,this.userData=JSON.parse(JSON.stringify(e.userData)),this.needsUpdate=!0,this}toJSON(e){let t=e===void 0||typeof e=="string";if(!t&&e.textures[this.uuid]!==void 0)return e.textures[this.uuid];let n={metadata:{version:4.6,type:"Texture",generator:"Texture.toJSON"},uuid:this.uuid,name:this.name,image:this.source.toJSON(e).uuid,mapping:this.mapping,channel:this.channel,repeat:[this.repeat.x,this.repeat.y],offset:[this.offset.x,this.offset.y],center:[this.center.x,this.center.y],rotation:this.rotation,wrap:[this.wrapS,this.wrapT],format:this.format,internalFormat:this.internalFormat,type:this.type,colorSpace:this.colorSpace,minFilter:this.minFilter,magFilter:this.magFilter,anisotropy:this.anisotropy,flipY:this.flipY,generateMipmaps:this.generateMipmaps,premultiplyAlpha:this.premultiplyAlpha,unpackAlignment:this.unpackAlignment};return Object.keys(this.userData).length>0&&(n.userData=this.userData),t||(e.textures[this.uuid]=n),n}dispose(){this.dispatchEvent({type:"dispose"})}transformUv(e){if(this.mapping!==Dc)return e;if(e.applyMatrix3(this.matrix),e.x<0||e.x>1)switch(this.wrapS){case qr:e.x=e.x-Math.floor(e.x);break;case bn:e.x=e.x<0?0:1;break;case Yr:Math.abs(Math.floor(e.x)%2)===1?e.x=Math.ceil(e.x)-e.x:e.x=e.x-Math.floor(e.x);break}if(e.y<0||e.y>1)switch(this.wrapT){case qr:e.y=e.y-Math.floor(e.y);break;case bn:e.y=e.y<0?0:1;break;case Yr:Math.abs(Math.floor(e.y)%2)===1?e.y=Math.ceil(e.y)-e.y:e.y=e.y-Math.floor(e.y);break}return this.flipY&&(e.y=1-e.y),e}set needsUpdate(e){e===!0&&(this.version++,this.source.needsUpdate=!0)}set needsPMREMUpdate(e){e===!0&&this.pmremVersion++}};wt.DEFAULT_IMAGE=null;wt.DEFAULT_MAPPING=Dc;wt.DEFAULT_ANISOTROPY=1;var Je=class i{constructor(e=0,t=0,n=0,s=1){i.prototype.isVector4=!0,this.x=e,this.y=t,this.z=n,this.w=s}get width(){return this.z}set width(e){this.z=e}get height(){return this.w}set height(e){this.w=e}set(e,t,n,s){return this.x=e,this.y=t,this.z=n,this.w=s,this}setScalar(e){return this.x=e,this.y=e,this.z=e,this.w=e,this}setX(e){return this.x=e,this}setY(e){return this.y=e,this}setZ(e){return this.z=e,this}setW(e){return this.w=e,this}setComponent(e,t){switch(e){case 0:this.x=t;break;case 1:this.y=t;break;case 2:this.z=t;break;case 3:this.w=t;break;default:throw new Error("index is out of range: "+e)}return this}getComponent(e){switch(e){case 0:return this.x;case 1:return this.y;case 2:return this.z;case 3:return this.w;default:throw new Error("index is out of range: "+e)}}clone(){return new this.constructor(this.x,this.y,this.z,this.w)}copy(e){return this.x=e.x,this.y=e.y,this.z=e.z,this.w=e.w!==void 0?e.w:1,this}add(e){return this.x+=e.x,this.y+=e.y,this.z+=e.z,this.w+=e.w,this}addScalar(e){return this.x+=e,this.y+=e,this.z+=e,this.w+=e,this}addVectors(e,t){return this.x=e.x+t.x,this.y=e.y+t.y,this.z=e.z+t.z,this.w=e.w+t.w,this}addScaledVector(e,t){return this.x+=e.x*t,this.y+=e.y*t,this.z+=e.z*t,this.w+=e.w*t,this}sub(e){return this.x-=e.x,this.y-=e.y,this.z-=e.z,this.w-=e.w,this}subScalar(e){return this.x-=e,this.y-=e,this.z-=e,this.w-=e,this}subVectors(e,t){return this.x=e.x-t.x,this.y=e.y-t.y,this.z=e.z-t.z,this.w=e.w-t.w,this}multiply(e){return this.x*=e.x,this.y*=e.y,this.z*=e.z,this.w*=e.w,this}multiplyScalar(e){return this.x*=e,this.y*=e,this.z*=e,this.w*=e,this}applyMatrix4(e){let t=this.x,n=this.y,s=this.z,r=this.w,a=e.elements;return this.x=a[0]*t+a[4]*n+a[8]*s+a[12]*r,this.y=a[1]*t+a[5]*n+a[9]*s+a[13]*r,this.z=a[2]*t+a[6]*n+a[10]*s+a[14]*r,this.w=a[3]*t+a[7]*n+a[11]*s+a[15]*r,this}divideScalar(e){return this.multiplyScalar(1/e)}setAxisAngleFromQuaternion(e){this.w=2*Math.acos(e.w);let t=Math.sqrt(1-e.w*e.w);return t<1e-4?(this.x=1,this.y=0,this.z=0):(this.x=e.x/t,this.y=e.y/t,this.z=e.z/t),this}setAxisAngleFromRotationMatrix(e){let t,n,s,r,l=e.elements,c=l[0],h=l[4],f=l[8],u=l[1],d=l[5],m=l[9],v=l[2],p=l[6],g=l[10];if(Math.abs(h-u)<.01&&Math.abs(f-v)<.01&&Math.abs(m-p)<.01){if(Math.abs(h+u)<.1&&Math.abs(f+v)<.1&&Math.abs(m+p)<.1&&Math.abs(c+d+g-3)<.1)return this.set(1,0,0,0),this;t=Math.PI;let _=(c+1)/2,y=(d+1)/2,P=(g+1)/2,w=(h+u)/4,b=(f+v)/4,L=(m+p)/4;return _>y&&_>P?_<.01?(n=0,s=.707106781,r=.707106781):(n=Math.sqrt(_),s=w/n,r=b/n):y>P?y<.01?(n=.707106781,s=0,r=.707106781):(s=Math.sqrt(y),n=w/s,r=L/s):P<.01?(n=.707106781,s=.707106781,r=0):(r=Math.sqrt(P),n=b/r,s=L/r),this.set(n,s,r,t),this}let x=Math.sqrt((p-m)*(p-m)+(f-v)*(f-v)+(u-h)*(u-h));return Math.abs(x)<.001&&(x=1),this.x=(p-m)/x,this.y=(f-v)/x,this.z=(u-h)/x,this.w=Math.acos((c+d+g-1)/2),this}setFromMatrixPosition(e){let t=e.elements;return this.x=t[12],this.y=t[13],this.z=t[14],this.w=t[15],this}min(e){return this.x=Math.min(this.x,e.x),this.y=Math.min(this.y,e.y),this.z=Math.min(this.z,e.z),this.w=Math.min(this.w,e.w),this}max(e){return this.x=Math.max(this.x,e.x),this.y=Math.max(this.y,e.y),this.z=Math.max(this.z,e.z),this.w=Math.max(this.w,e.w),this}clamp(e,t){return this.x=Math.max(e.x,Math.min(t.x,this.x)),this.y=Math.max(e.y,Math.min(t.y,this.y)),this.z=Math.max(e.z,Math.min(t.z,this.z)),this.w=Math.max(e.w,Math.min(t.w,this.w)),this}clampScalar(e,t){return this.x=Math.max(e,Math.min(t,this.x)),this.y=Math.max(e,Math.min(t,this.y)),this.z=Math.max(e,Math.min(t,this.z)),this.w=Math.max(e,Math.min(t,this.w)),this}clampLength(e,t){let n=this.length();return this.divideScalar(n||1).multiplyScalar(Math.max(e,Math.min(t,n)))}floor(){return this.x=Math.floor(this.x),this.y=Math.floor(this.y),this.z=Math.floor(this.z),this.w=Math.floor(this.w),this}ceil(){return this.x=Math.ceil(this.x),this.y=Math.ceil(this.y),this.z=Math.ceil(this.z),this.w=Math.ceil(this.w),this}round(){return this.x=Math.round(this.x),this.y=Math.round(this.y),this.z=Math.round(this.z),this.w=Math.round(this.w),this}roundToZero(){return this.x=Math.trunc(this.x),this.y=Math.trunc(this.y),this.z=Math.trunc(this.z),this.w=Math.trunc(this.w),this}negate(){return this.x=-this.x,this.y=-this.y,this.z=-this.z,this.w=-this.w,this}dot(e){return this.x*e.x+this.y*e.y+this.z*e.z+this.w*e.w}lengthSq(){return this.x*this.x+this.y*this.y+this.z*this.z+this.w*this.w}length(){return Math.sqrt(this.x*this.x+this.y*this.y+this.z*this.z+this.w*this.w)}manhattanLength(){return Math.abs(this.x)+Math.abs(this.y)+Math.abs(this.z)+Math.abs(this.w)}normalize(){return this.divideScalar(this.length()||1)}setLength(e){return this.normalize().multiplyScalar(e)}lerp(e,t){return this.x+=(e.x-this.x)*t,this.y+=(e.y-this.y)*t,this.z+=(e.z-this.z)*t,this.w+=(e.w-this.w)*t,this}lerpVectors(e,t,n){return this.x=e.x+(t.x-e.x)*n,this.y=e.y+(t.y-e.y)*n,this.z=e.z+(t.z-e.z)*n,this.w=e.w+(t.w-e.w)*n,this}equals(e){return e.x===this.x&&e.y===this.y&&e.z===this.z&&e.w===this.w}fromArray(e,t=0){return this.x=e[t],this.y=e[t+1],this.z=e[t+2],this.w=e[t+3],this}toArray(e=[],t=0){return e[t]=this.x,e[t+1]=this.y,e[t+2]=this.z,e[t+3]=this.w,e}fromBufferAttribute(e,t){return this.x=e.getX(t),this.y=e.getY(t),this.z=e.getZ(t),this.w=e.getW(t),this}random(){return this.x=Math.random(),this.y=Math.random(),this.z=Math.random(),this.w=Math.random(),this}*[Symbol.iterator](){yield this.x,yield this.y,yield this.z,yield this.w}},El=class extends En{constructor(e=1,t=1,n={}){super(),this.isRenderTarget=!0,this.width=e,this.height=t,this.depth=1,this.scissor=new Je(0,0,e,t),this.scissorTest=!1,this.viewport=new Je(0,0,e,t);let s={width:e,height:t,depth:1};n=Object.assign({generateMipmaps:!1,internalFormat:null,minFilter:At,depthBuffer:!0,stencilBuffer:!1,resolveDepthBuffer:!0,resolveStencilBuffer:!0,depthTexture:null,samples:0,count:1},n);let r=new wt(s,n.mapping,n.wrapS,n.wrapT,n.magFilter,n.minFilter,n.format,n.type,n.anisotropy,n.colorSpace);r.flipY=!1,r.generateMipmaps=n.generateMipmaps,r.internalFormat=n.internalFormat,this.textures=[];let a=n.count;for(let o=0;o<a;o++)this.textures[o]=r.clone(),this.textures[o].isRenderTargetTexture=!0;this.depthBuffer=n.depthBuffer,this.stencilBuffer=n.stencilBuffer,this.resolveDepthBuffer=n.resolveDepthBuffer,this.resolveStencilBuffer=n.resolveStencilBuffer,this.depthTexture=n.depthTexture,this.samples=n.samples}get texture(){return this.textures[0]}set texture(e){this.textures[0]=e}setSize(e,t,n=1){if(this.width!==e||this.height!==t||this.depth!==n){this.width=e,this.height=t,this.depth=n;for(let s=0,r=this.textures.length;s<r;s++)this.textures[s].image.width=e,this.textures[s].image.height=t,this.textures[s].image.depth=n;this.dispose()}this.viewport.set(0,0,e,t),this.scissor.set(0,0,e,t)}clone(){return new this.constructor().copy(this)}copy(e){this.width=e.width,this.height=e.height,this.depth=e.depth,this.scissor.copy(e.scissor),this.scissorTest=e.scissorTest,this.viewport.copy(e.viewport),this.textures.length=0;for(let n=0,s=e.textures.length;n<s;n++)this.textures[n]=e.textures[n].clone(),this.textures[n].isRenderTargetTexture=!0;let t=Object.assign({},e.texture.image);return this.texture.source=new ii(t),this.depthBuffer=e.depthBuffer,this.stencilBuffer=e.stencilBuffer,this.resolveDepthBuffer=e.resolveDepthBuffer,this.resolveStencilBuffer=e.resolveStencilBuffer,e.depthTexture!==null&&(this.depthTexture=e.depthTexture.clone()),this.samples=e.samples,this}dispose(){this.dispatchEvent({type:"dispose"})}},Kt=class extends El{constructor(e=1,t=1,n={}){super(e,t,n),this.isWebGLRenderTarget=!0}},Qs=class extends wt{constructor(e=null,t=1,n=1,s=1){super(null),this.isDataArrayTexture=!0,this.image={data:e,width:t,height:n,depth:s},this.magFilter=Lt,this.minFilter=Lt,this.wrapR=bn,this.generateMipmaps=!1,this.flipY=!1,this.unpackAlignment=1,this.layerUpdates=new Set}addLayerUpdate(e){this.layerUpdates.add(e)}clearLayerUpdates(){this.layerUpdates.clear()}},hu=class extends Kt{constructor(e=1,t=1,n=1,s={}){super(e,t,s),this.isWebGLArrayRenderTarget=!0,this.depth=n,this.texture=new Qs(null,e,t,n),this.texture.isRenderTargetTexture=!0}},na=class extends wt{constructor(e=null,t=1,n=1,s=1){super(null),this.isData3DTexture=!0,this.image={data:e,width:t,height:n,depth:s},this.magFilter=Lt,this.minFilter=Lt,this.wrapR=bn,this.generateMipmaps=!1,this.flipY=!1,this.unpackAlignment=1}},uu=class extends Kt{constructor(e=1,t=1,n=1,s={}){super(e,t,s),this.isWebGL3DRenderTarget=!0,this.depth=n,this.texture=new na(null,e,t,n),this.texture.isRenderTargetTexture=!0}},Gt=class{constructor(e=0,t=0,n=0,s=1){this.isQuaternion=!0,this._x=e,this._y=t,this._z=n,this._w=s}static slerpFlat(e,t,n,s,r,a,o){let l=n[s+0],c=n[s+1],h=n[s+2],f=n[s+3],u=r[a+0],d=r[a+1],m=r[a+2],v=r[a+3];if(o===0){e[t+0]=l,e[t+1]=c,e[t+2]=h,e[t+3]=f;return}if(o===1){e[t+0]=u,e[t+1]=d,e[t+2]=m,e[t+3]=v;return}if(f!==v||l!==u||c!==d||h!==m){let p=1-o,g=l*u+c*d+h*m+f*v,x=g>=0?1:-1,_=1-g*g;if(_>Number.EPSILON){let P=Math.sqrt(_),w=Math.atan2(P,g*x);p=Math.sin(p*w)/P,o=Math.sin(o*w)/P}let y=o*x;if(l=l*p+u*y,c=c*p+d*y,h=h*p+m*y,f=f*p+v*y,p===1-o){let P=1/Math.sqrt(l*l+c*c+h*h+f*f);l*=P,c*=P,h*=P,f*=P}}e[t]=l,e[t+1]=c,e[t+2]=h,e[t+3]=f}static multiplyQuaternionsFlat(e,t,n,s,r,a){let o=n[s],l=n[s+1],c=n[s+2],h=n[s+3],f=r[a],u=r[a+1],d=r[a+2],m=r[a+3];return e[t]=o*m+h*f+l*d-c*u,e[t+1]=l*m+h*u+c*f-o*d,e[t+2]=c*m+h*d+o*u-l*f,e[t+3]=h*m-o*f-l*u-c*d,e}get x(){return this._x}set x(e){this._x=e,this._onChangeCallback()}get y(){return this._y}set y(e){this._y=e,this._onChangeCallback()}get z(){return this._z}set z(e){this._z=e,this._onChangeCallback()}get w(){return this._w}set w(e){this._w=e,this._onChangeCallback()}set(e,t,n,s){return this._x=e,this._y=t,this._z=n,this._w=s,this._onChangeCallback(),this}clone(){return new this.constructor(this._x,this._y,this._z,this._w)}copy(e){return this._x=e.x,this._y=e.y,this._z=e.z,this._w=e.w,this._onChangeCallback(),this}setFromEuler(e,t=!0){let n=e._x,s=e._y,r=e._z,a=e._order,o=Math.cos,l=Math.sin,c=o(n/2),h=o(s/2),f=o(r/2),u=l(n/2),d=l(s/2),m=l(r/2);switch(a){case"XYZ":this._x=u*h*f+c*d*m,this._y=c*d*f-u*h*m,this._z=c*h*m+u*d*f,this._w=c*h*f-u*d*m;break;case"YXZ":this._x=u*h*f+c*d*m,this._y=c*d*f-u*h*m,this._z=c*h*m-u*d*f,this._w=c*h*f+u*d*m;break;case"ZXY":this._x=u*h*f-c*d*m,this._y=c*d*f+u*h*m,this._z=c*h*m+u*d*f,this._w=c*h*f-u*d*m;break;case"ZYX":this._x=u*h*f-c*d*m,this._y=c*d*f+u*h*m,this._z=c*h*m-u*d*f,this._w=c*h*f+u*d*m;break;case"YZX":this._x=u*h*f+c*d*m,this._y=c*d*f+u*h*m,this._z=c*h*m-u*d*f,this._w=c*h*f-u*d*m;break;case"XZY":this._x=u*h*f-c*d*m,this._y=c*d*f-u*h*m,this._z=c*h*m+u*d*f,this._w=c*h*f+u*d*m;break;default:console.warn("THREE.Quaternion: .setFromEuler() encountered an unknown order: "+a)}return t===!0&&this._onChangeCallback(),this}setFromAxisAngle(e,t){let n=t/2,s=Math.sin(n);return this._x=e.x*s,this._y=e.y*s,this._z=e.z*s,this._w=Math.cos(n),this._onChangeCallback(),this}setFromRotationMatrix(e){let t=e.elements,n=t[0],s=t[4],r=t[8],a=t[1],o=t[5],l=t[9],c=t[2],h=t[6],f=t[10],u=n+o+f;if(u>0){let d=.5/Math.sqrt(u+1);this._w=.25/d,this._x=(h-l)*d,this._y=(r-c)*d,this._z=(a-s)*d}else if(n>o&&n>f){let d=2*Math.sqrt(1+n-o-f);this._w=(h-l)/d,this._x=.25*d,this._y=(s+a)/d,this._z=(r+c)/d}else if(o>f){let d=2*Math.sqrt(1+o-n-f);this._w=(r-c)/d,this._x=(s+a)/d,this._y=.25*d,this._z=(l+h)/d}else{let d=2*Math.sqrt(1+f-n-o);this._w=(a-s)/d,this._x=(r+c)/d,this._y=(l+h)/d,this._z=.25*d}return this._onChangeCallback(),this}setFromUnitVectors(e,t){let n=e.dot(t)+1;return n<Number.EPSILON?(n=0,Math.abs(e.x)>Math.abs(e.z)?(this._x=-e.y,this._y=e.x,this._z=0,this._w=n):(this._x=0,this._y=-e.z,this._z=e.y,this._w=n)):(this._x=e.y*t.z-e.z*t.y,this._y=e.z*t.x-e.x*t.z,this._z=e.x*t.y-e.y*t.x,this._w=n),this.normalize()}angleTo(e){return 2*Math.acos(Math.abs(xt(this.dot(e),-1,1)))}rotateTowards(e,t){let n=this.angleTo(e);if(n===0)return this;let s=Math.min(1,t/n);return this.slerp(e,s),this}identity(){return this.set(0,0,0,1)}invert(){return this.conjugate()}conjugate(){return this._x*=-1,this._y*=-1,this._z*=-1,this._onChangeCallback(),this}dot(e){return this._x*e._x+this._y*e._y+this._z*e._z+this._w*e._w}lengthSq(){return this._x*this._x+this._y*this._y+this._z*this._z+this._w*this._w}length(){return Math.sqrt(this._x*this._x+this._y*this._y+this._z*this._z+this._w*this._w)}normalize(){let e=this.length();return e===0?(this._x=0,this._y=0,this._z=0,this._w=1):(e=1/e,this._x=this._x*e,this._y=this._y*e,this._z=this._z*e,this._w=this._w*e),this._onChangeCallback(),this}multiply(e){return this.multiplyQuaternions(this,e)}premultiply(e){return this.multiplyQuaternions(e,this)}multiplyQuaternions(e,t){let n=e._x,s=e._y,r=e._z,a=e._w,o=t._x,l=t._y,c=t._z,h=t._w;return this._x=n*h+a*o+s*c-r*l,this._y=s*h+a*l+r*o-n*c,this._z=r*h+a*c+n*l-s*o,this._w=a*h-n*o-s*l-r*c,this._onChangeCallback(),this}slerp(e,t){if(t===0)return this;if(t===1)return this.copy(e);let n=this._x,s=this._y,r=this._z,a=this._w,o=a*e._w+n*e._x+s*e._y+r*e._z;if(o<0?(this._w=-e._w,this._x=-e._x,this._y=-e._y,this._z=-e._z,o=-o):this.copy(e),o>=1)return this._w=a,this._x=n,this._y=s,this._z=r,this;let l=1-o*o;if(l<=Number.EPSILON){let d=1-t;return this._w=d*a+t*this._w,this._x=d*n+t*this._x,this._y=d*s+t*this._y,this._z=d*r+t*this._z,this.normalize(),this}let c=Math.sqrt(l),h=Math.atan2(c,o),f=Math.sin((1-t)*h)/c,u=Math.sin(t*h)/c;return this._w=a*f+this._w*u,this._x=n*f+this._x*u,this._y=s*f+this._y*u,this._z=r*f+this._z*u,this._onChangeCallback(),this}slerpQuaternions(e,t,n){return this.copy(e).slerp(t,n)}random(){let e=2*Math.PI*Math.random(),t=2*Math.PI*Math.random(),n=Math.random(),s=Math.sqrt(1-n),r=Math.sqrt(n);return this.set(s*Math.sin(e),s*Math.cos(e),r*Math.sin(t),r*Math.cos(t))}equals(e){return e._x===this._x&&e._y===this._y&&e._z===this._z&&e._w===this._w}fromArray(e,t=0){return this._x=e[t],this._y=e[t+1],this._z=e[t+2],this._w=e[t+3],this._onChangeCallback(),this}toArray(e=[],t=0){return e[t]=this._x,e[t+1]=this._y,e[t+2]=this._z,e[t+3]=this._w,e}fromBufferAttribute(e,t){return this._x=e.getX(t),this._y=e.getY(t),this._z=e.getZ(t),this._w=e.getW(t),this._onChangeCallback(),this}toJSON(){return this.toArray()}_onChange(e){return this._onChangeCallback=e,this}_onChangeCallback(){}*[Symbol.iterator](){yield this._x,yield this._y,yield this._z,yield this._w}},R=class i{constructor(e=0,t=0,n=0){i.prototype.isVector3=!0,this.x=e,this.y=t,this.z=n}set(e,t,n){return n===void 0&&(n=this.z),this.x=e,this.y=t,this.z=n,this}setScalar(e){return this.x=e,this.y=e,this.z=e,this}setX(e){return this.x=e,this}setY(e){return this.y=e,this}setZ(e){return this.z=e,this}setComponent(e,t){switch(e){case 0:this.x=t;break;case 1:this.y=t;break;case 2:this.z=t;break;default:throw new Error("index is out of range: "+e)}return this}getComponent(e){switch(e){case 0:return this.x;case 1:return this.y;case 2:return this.z;default:throw new Error("index is out of range: "+e)}}clone(){return new this.constructor(this.x,this.y,this.z)}copy(e){return this.x=e.x,this.y=e.y,this.z=e.z,this}add(e){return this.x+=e.x,this.y+=e.y,this.z+=e.z,this}addScalar(e){return this.x+=e,this.y+=e,this.z+=e,this}addVectors(e,t){return this.x=e.x+t.x,this.y=e.y+t.y,this.z=e.z+t.z,this}addScaledVector(e,t){return this.x+=e.x*t,this.y+=e.y*t,this.z+=e.z*t,this}sub(e){return this.x-=e.x,this.y-=e.y,this.z-=e.z,this}subScalar(e){return this.x-=e,this.y-=e,this.z-=e,this}subVectors(e,t){return this.x=e.x-t.x,this.y=e.y-t.y,this.z=e.z-t.z,this}multiply(e){return this.x*=e.x,this.y*=e.y,this.z*=e.z,this}multiplyScalar(e){return this.x*=e,this.y*=e,this.z*=e,this}multiplyVectors(e,t){return this.x=e.x*t.x,this.y=e.y*t.y,this.z=e.z*t.z,this}applyEuler(e){return this.applyQuaternion(Rd.setFromEuler(e))}applyAxisAngle(e,t){return this.applyQuaternion(Rd.setFromAxisAngle(e,t))}applyMatrix3(e){let t=this.x,n=this.y,s=this.z,r=e.elements;return this.x=r[0]*t+r[3]*n+r[6]*s,this.y=r[1]*t+r[4]*n+r[7]*s,this.z=r[2]*t+r[5]*n+r[8]*s,this}applyNormalMatrix(e){return this.applyMatrix3(e).normalize()}applyMatrix4(e){let t=this.x,n=this.y,s=this.z,r=e.elements,a=1/(r[3]*t+r[7]*n+r[11]*s+r[15]);return this.x=(r[0]*t+r[4]*n+r[8]*s+r[12])*a,this.y=(r[1]*t+r[5]*n+r[9]*s+r[13])*a,this.z=(r[2]*t+r[6]*n+r[10]*s+r[14])*a,this}applyQuaternion(e){let t=this.x,n=this.y,s=this.z,r=e.x,a=e.y,o=e.z,l=e.w,c=2*(a*s-o*n),h=2*(o*t-r*s),f=2*(r*n-a*t);return this.x=t+l*c+a*f-o*h,this.y=n+l*h+o*c-r*f,this.z=s+l*f+r*h-a*c,this}project(e){return this.applyMatrix4(e.matrixWorldInverse).applyMatrix4(e.projectionMatrix)}unproject(e){return this.applyMatrix4(e.projectionMatrixInverse).applyMatrix4(e.matrixWorld)}transformDirection(e){let t=this.x,n=this.y,s=this.z,r=e.elements;return this.x=r[0]*t+r[4]*n+r[8]*s,this.y=r[1]*t+r[5]*n+r[9]*s,this.z=r[2]*t+r[6]*n+r[10]*s,this.normalize()}divide(e){return this.x/=e.x,this.y/=e.y,this.z/=e.z,this}divideScalar(e){return this.multiplyScalar(1/e)}min(e){return this.x=Math.min(this.x,e.x),this.y=Math.min(this.y,e.y),this.z=Math.min(this.z,e.z),this}max(e){return this.x=Math.max(this.x,e.x),this.y=Math.max(this.y,e.y),this.z=Math.max(this.z,e.z),this}clamp(e,t){return this.x=Math.max(e.x,Math.min(t.x,this.x)),this.y=Math.max(e.y,Math.min(t.y,this.y)),this.z=Math.max(e.z,Math.min(t.z,this.z)),this}clampScalar(e,t){return this.x=Math.max(e,Math.min(t,this.x)),this.y=Math.max(e,Math.min(t,this.y)),this.z=Math.max(e,Math.min(t,this.z)),this}clampLength(e,t){let n=this.length();return this.divideScalar(n||1).multiplyScalar(Math.max(e,Math.min(t,n)))}floor(){return this.x=Math.floor(this.x),this.y=Math.floor(this.y),this.z=Math.floor(this.z),this}ceil(){return this.x=Math.ceil(this.x),this.y=Math.ceil(this.y),this.z=Math.ceil(this.z),this}round(){return this.x=Math.round(this.x),this.y=Math.round(this.y),this.z=Math.round(this.z),this}roundToZero(){return this.x=Math.trunc(this.x),this.y=Math.trunc(this.y),this.z=Math.trunc(this.z),this}negate(){return this.x=-this.x,this.y=-this.y,this.z=-this.z,this}dot(e){return this.x*e.x+this.y*e.y+this.z*e.z}lengthSq(){return this.x*this.x+this.y*this.y+this.z*this.z}length(){return Math.sqrt(this.x*this.x+this.y*this.y+this.z*this.z)}manhattanLength(){return Math.abs(this.x)+Math.abs(this.y)+Math.abs(this.z)}normalize(){return this.divideScalar(this.length()||1)}setLength(e){return this.normalize().multiplyScalar(e)}lerp(e,t){return this.x+=(e.x-this.x)*t,this.y+=(e.y-this.y)*t,this.z+=(e.z-this.z)*t,this}lerpVectors(e,t,n){return this.x=e.x+(t.x-e.x)*n,this.y=e.y+(t.y-e.y)*n,this.z=e.z+(t.z-e.z)*n,this}cross(e){return this.crossVectors(this,e)}crossVectors(e,t){let n=e.x,s=e.y,r=e.z,a=t.x,o=t.y,l=t.z;return this.x=s*l-r*o,this.y=r*a-n*l,this.z=n*o-s*a,this}projectOnVector(e){let t=e.lengthSq();if(t===0)return this.set(0,0,0);let n=e.dot(this)/t;return this.copy(e).multiplyScalar(n)}projectOnPlane(e){return _h.copy(this).projectOnVector(e),this.sub(_h)}reflect(e){return this.sub(_h.copy(e).multiplyScalar(2*this.dot(e)))}angleTo(e){let t=Math.sqrt(this.lengthSq()*e.lengthSq());if(t===0)return Math.PI/2;let n=this.dot(e)/t;return Math.acos(xt(n,-1,1))}distanceTo(e){return Math.sqrt(this.distanceToSquared(e))}distanceToSquared(e){let t=this.x-e.x,n=this.y-e.y,s=this.z-e.z;return t*t+n*n+s*s}manhattanDistanceTo(e){return Math.abs(this.x-e.x)+Math.abs(this.y-e.y)+Math.abs(this.z-e.z)}setFromSpherical(e){return this.setFromSphericalCoords(e.radius,e.phi,e.theta)}setFromSphericalCoords(e,t,n){let s=Math.sin(t)*e;return this.x=s*Math.sin(n),this.y=Math.cos(t)*e,this.z=s*Math.cos(n),this}setFromCylindrical(e){return this.setFromCylindricalCoords(e.radius,e.theta,e.y)}setFromCylindricalCoords(e,t,n){return this.x=e*Math.sin(t),this.y=n,this.z=e*Math.cos(t),this}setFromMatrixPosition(e){let t=e.elements;return this.x=t[12],this.y=t[13],this.z=t[14],this}setFromMatrixScale(e){let t=this.setFromMatrixColumn(e,0).length(),n=this.setFromMatrixColumn(e,1).length(),s=this.setFromMatrixColumn(e,2).length();return this.x=t,this.y=n,this.z=s,this}setFromMatrixColumn(e,t){return this.fromArray(e.elements,t*4)}setFromMatrix3Column(e,t){return this.fromArray(e.elements,t*3)}setFromEuler(e){return this.x=e._x,this.y=e._y,this.z=e._z,this}setFromColor(e){return this.x=e.r,this.y=e.g,this.z=e.b,this}equals(e){return e.x===this.x&&e.y===this.y&&e.z===this.z}fromArray(e,t=0){return this.x=e[t],this.y=e[t+1],this.z=e[t+2],this}toArray(e=[],t=0){return e[t]=this.x,e[t+1]=this.y,e[t+2]=this.z,e}fromBufferAttribute(e,t){return this.x=e.getX(t),this.y=e.getY(t),this.z=e.getZ(t),this}random(){return this.x=Math.random(),this.y=Math.random(),this.z=Math.random(),this}randomDirection(){let e=Math.random()*Math.PI*2,t=Math.random()*2-1,n=Math.sqrt(1-t*t);return this.x=n*Math.cos(e),this.y=t,this.z=n*Math.sin(e),this}*[Symbol.iterator](){yield this.x,yield this.y,yield this.z}},_h=new R,Rd=new Gt,Ot=class{constructor(e=new R(1/0,1/0,1/0),t=new R(-1/0,-1/0,-1/0)){this.isBox3=!0,this.min=e,this.max=t}set(e,t){return this.min.copy(e),this.max.copy(t),this}setFromArray(e){this.makeEmpty();for(let t=0,n=e.length;t<n;t+=3)this.expandByPoint(Ln.fromArray(e,t));return this}setFromBufferAttribute(e){this.makeEmpty();for(let t=0,n=e.count;t<n;t++)this.expandByPoint(Ln.fromBufferAttribute(e,t));return this}setFromPoints(e){this.makeEmpty();for(let t=0,n=e.length;t<n;t++)this.expandByPoint(e[t]);return this}setFromCenterAndSize(e,t){let n=Ln.copy(t).multiplyScalar(.5);return this.min.copy(e).sub(n),this.max.copy(e).add(n),this}setFromObject(e,t=!1){return this.makeEmpty(),this.expandByObject(e,t)}clone(){return new this.constructor().copy(this)}copy(e){return this.min.copy(e.min),this.max.copy(e.max),this}makeEmpty(){return this.min.x=this.min.y=this.min.z=1/0,this.max.x=this.max.y=this.max.z=-1/0,this}isEmpty(){return this.max.x<this.min.x||this.max.y<this.min.y||this.max.z<this.min.z}getCenter(e){return this.isEmpty()?e.set(0,0,0):e.addVectors(this.min,this.max).multiplyScalar(.5)}getSize(e){return this.isEmpty()?e.set(0,0,0):e.subVectors(this.max,this.min)}expandByPoint(e){return this.min.min(e),this.max.max(e),this}expandByVector(e){return this.min.sub(e),this.max.add(e),this}expandByScalar(e){return this.min.addScalar(-e),this.max.addScalar(e),this}expandByObject(e,t=!1){e.updateWorldMatrix(!1,!1);let n=e.geometry;if(n!==void 0){let r=n.getAttribute("position");if(t===!0&&r!==void 0&&e.isInstancedMesh!==!0)for(let a=0,o=r.count;a<o;a++)e.isMesh===!0?e.getVertexPosition(a,Ln):Ln.fromBufferAttribute(r,a),Ln.applyMatrix4(e.matrixWorld),this.expandByPoint(Ln);else e.boundingBox!==void 0?(e.boundingBox===null&&e.computeBoundingBox(),Qa.copy(e.boundingBox)):(n.boundingBox===null&&n.computeBoundingBox(),Qa.copy(n.boundingBox)),Qa.applyMatrix4(e.matrixWorld),this.union(Qa)}let s=e.children;for(let r=0,a=s.length;r<a;r++)this.expandByObject(s[r],t);return this}containsPoint(e){return e.x>=this.min.x&&e.x<=this.max.x&&e.y>=this.min.y&&e.y<=this.max.y&&e.z>=this.min.z&&e.z<=this.max.z}containsBox(e){return this.min.x<=e.min.x&&e.max.x<=this.max.x&&this.min.y<=e.min.y&&e.max.y<=this.max.y&&this.min.z<=e.min.z&&e.max.z<=this.max.z}getParameter(e,t){return t.set((e.x-this.min.x)/(this.max.x-this.min.x),(e.y-this.min.y)/(this.max.y-this.min.y),(e.z-this.min.z)/(this.max.z-this.min.z))}intersectsBox(e){return e.max.x>=this.min.x&&e.min.x<=this.max.x&&e.max.y>=this.min.y&&e.min.y<=this.max.y&&e.max.z>=this.min.z&&e.min.z<=this.max.z}intersectsSphere(e){return this.clampPoint(e.center,Ln),Ln.distanceToSquared(e.center)<=e.radius*e.radius}intersectsPlane(e){let t,n;return e.normal.x>0?(t=e.normal.x*this.min.x,n=e.normal.x*this.max.x):(t=e.normal.x*this.max.x,n=e.normal.x*this.min.x),e.normal.y>0?(t+=e.normal.y*this.min.y,n+=e.normal.y*this.max.y):(t+=e.normal.y*this.max.y,n+=e.normal.y*this.min.y),e.normal.z>0?(t+=e.normal.z*this.min.z,n+=e.normal.z*this.max.z):(t+=e.normal.z*this.max.z,n+=e.normal.z*this.min.z),t<=-e.constant&&n>=-e.constant}intersectsTriangle(e){if(this.isEmpty())return!1;this.getCenter(Ar),Za.subVectors(this.max,Ar),Ss.subVectors(e.a,Ar),bs.subVectors(e.b,Ar),Es.subVectors(e.c,Ar),mi.subVectors(bs,Ss),gi.subVectors(Es,bs),Ui.subVectors(Ss,Es);let t=[0,-mi.z,mi.y,0,-gi.z,gi.y,0,-Ui.z,Ui.y,mi.z,0,-mi.x,gi.z,0,-gi.x,Ui.z,0,-Ui.x,-mi.y,mi.x,0,-gi.y,gi.x,0,-Ui.y,Ui.x,0];return!xh(t,Ss,bs,Es,Za)||(t=[1,0,0,0,1,0,0,0,1],!xh(t,Ss,bs,Es,Za))?!1:(Ja.crossVectors(mi,gi),t=[Ja.x,Ja.y,Ja.z],xh(t,Ss,bs,Es,Za))}clampPoint(e,t){return t.copy(e).clamp(this.min,this.max)}distanceToPoint(e){return this.clampPoint(e,Ln).distanceTo(e)}getBoundingSphere(e){return this.isEmpty()?e.makeEmpty():(this.getCenter(e.center),e.radius=this.getSize(Ln).length()*.5),e}intersect(e){return this.min.max(e.min),this.max.min(e.max),this.isEmpty()&&this.makeEmpty(),this}union(e){return this.min.min(e.min),this.max.max(e.max),this}applyMatrix4(e){return this.isEmpty()?this:(Jn[0].set(this.min.x,this.min.y,this.min.z).applyMatrix4(e),Jn[1].set(this.min.x,this.min.y,this.max.z).applyMatrix4(e),Jn[2].set(this.min.x,this.max.y,this.min.z).applyMatrix4(e),Jn[3].set(this.min.x,this.max.y,this.max.z).applyMatrix4(e),Jn[4].set(this.max.x,this.min.y,this.min.z).applyMatrix4(e),Jn[5].set(this.max.x,this.min.y,this.max.z).applyMatrix4(e),Jn[6].set(this.max.x,this.max.y,this.min.z).applyMatrix4(e),Jn[7].set(this.max.x,this.max.y,this.max.z).applyMatrix4(e),this.setFromPoints(Jn),this)}translate(e){return this.min.add(e),this.max.add(e),this}equals(e){return e.min.equals(this.min)&&e.max.equals(this.max)}},Jn=[new R,new R,new R,new R,new R,new R,new R,new R],Ln=new R,Qa=new Ot,Ss=new R,bs=new R,Es=new R,mi=new R,gi=new R,Ui=new R,Ar=new R,Za=new R,Ja=new R,Ni=new R;function xh(i,e,t,n,s){for(let r=0,a=i.length-3;r<=a;r+=3){Ni.fromArray(i,r);let o=s.x*Math.abs(Ni.x)+s.y*Math.abs(Ni.y)+s.z*Math.abs(Ni.z),l=e.dot(Ni),c=t.dot(Ni),h=n.dot(Ni);if(Math.max(-Math.max(l,c,h),Math.min(l,c,h))>o)return!1}return!0}var Kg=new Ot,yr=new R,Ah=new R,Dt=class{constructor(e=new R,t=-1){this.isSphere=!0,this.center=e,this.radius=t}set(e,t){return this.center.copy(e),this.radius=t,this}setFromPoints(e,t){let n=this.center;t!==void 0?n.copy(t):Kg.setFromPoints(e).getCenter(n);let s=0;for(let r=0,a=e.length;r<a;r++)s=Math.max(s,n.distanceToSquared(e[r]));return this.radius=Math.sqrt(s),this}copy(e){return this.center.copy(e.center),this.radius=e.radius,this}isEmpty(){return this.radius<0}makeEmpty(){return this.center.set(0,0,0),this.radius=-1,this}containsPoint(e){return e.distanceToSquared(this.center)<=this.radius*this.radius}distanceToPoint(e){return e.distanceTo(this.center)-this.radius}intersectsSphere(e){let t=this.radius+e.radius;return e.center.distanceToSquared(this.center)<=t*t}intersectsBox(e){return e.intersectsSphere(this)}intersectsPlane(e){return Math.abs(e.distanceToPoint(this.center))<=this.radius}clampPoint(e,t){let n=this.center.distanceToSquared(e);return t.copy(e),n>this.radius*this.radius&&(t.sub(this.center).normalize(),t.multiplyScalar(this.radius).add(this.center)),t}getBoundingBox(e){return this.isEmpty()?(e.makeEmpty(),e):(e.set(this.center,this.center),e.expandByScalar(this.radius),e)}applyMatrix4(e){return this.center.applyMatrix4(e),this.radius=this.radius*e.getMaxScaleOnAxis(),this}translate(e){return this.center.add(e),this}expandByPoint(e){if(this.isEmpty())return this.center.copy(e),this.radius=0,this;yr.subVectors(e,this.center);let t=yr.lengthSq();if(t>this.radius*this.radius){let n=Math.sqrt(t),s=(n-this.radius)*.5;this.center.addScaledVector(yr,s/n),this.radius+=s}return this}union(e){return e.isEmpty()?this:this.isEmpty()?(this.copy(e),this):(this.center.equals(e.center)===!0?this.radius=Math.max(this.radius,e.radius):(Ah.subVectors(e.center,this.center).setLength(e.radius),this.expandByPoint(yr.copy(e.center).add(Ah)),this.expandByPoint(yr.copy(e.center).sub(Ah))),this)}equals(e){return e.center.equals(this.center)&&e.radius===this.radius}clone(){return new this.constructor().copy(this)}},Kn=new R,yh=new R,Ka=new R,vi=new R,Mh=new R,$a=new R,Sh=new R,Ei=class{constructor(e=new R,t=new R(0,0,-1)){this.origin=e,this.direction=t}set(e,t){return this.origin.copy(e),this.direction.copy(t),this}copy(e){return this.origin.copy(e.origin),this.direction.copy(e.direction),this}at(e,t){return t.copy(this.origin).addScaledVector(this.direction,e)}lookAt(e){return this.direction.copy(e).sub(this.origin).normalize(),this}recast(e){return this.origin.copy(this.at(e,Kn)),this}closestPointToPoint(e,t){t.subVectors(e,this.origin);let n=t.dot(this.direction);return n<0?t.copy(this.origin):t.copy(this.origin).addScaledVector(this.direction,n)}distanceToPoint(e){return Math.sqrt(this.distanceSqToPoint(e))}distanceSqToPoint(e){let t=Kn.subVectors(e,this.origin).dot(this.direction);return t<0?this.origin.distanceToSquared(e):(Kn.copy(this.origin).addScaledVector(this.direction,t),Kn.distanceToSquared(e))}distanceSqToSegment(e,t,n,s){yh.copy(e).add(t).multiplyScalar(.5),Ka.copy(t).sub(e).normalize(),vi.copy(this.origin).sub(yh);let r=e.distanceTo(t)*.5,a=-this.direction.dot(Ka),o=vi.dot(this.direction),l=-vi.dot(Ka),c=vi.lengthSq(),h=Math.abs(1-a*a),f,u,d,m;if(h>0)if(f=a*l-o,u=a*o-l,m=r*h,f>=0)if(u>=-m)if(u<=m){let v=1/h;f*=v,u*=v,d=f*(f+a*u+2*o)+u*(a*f+u+2*l)+c}else u=r,f=Math.max(0,-(a*u+o)),d=-f*f+u*(u+2*l)+c;else u=-r,f=Math.max(0,-(a*u+o)),d=-f*f+u*(u+2*l)+c;else u<=-m?(f=Math.max(0,-(-a*r+o)),u=f>0?-r:Math.min(Math.max(-r,-l),r),d=-f*f+u*(u+2*l)+c):u<=m?(f=0,u=Math.min(Math.max(-r,-l),r),d=u*(u+2*l)+c):(f=Math.max(0,-(a*r+o)),u=f>0?r:Math.min(Math.max(-r,-l),r),d=-f*f+u*(u+2*l)+c);else u=a>0?-r:r,f=Math.max(0,-(a*u+o)),d=-f*f+u*(u+2*l)+c;return n&&n.copy(this.origin).addScaledVector(this.direction,f),s&&s.copy(yh).addScaledVector(Ka,u),d}intersectSphere(e,t){Kn.subVectors(e.center,this.origin);let n=Kn.dot(this.direction),s=Kn.dot(Kn)-n*n,r=e.radius*e.radius;if(s>r)return null;let a=Math.sqrt(r-s),o=n-a,l=n+a;return l<0?null:o<0?this.at(l,t):this.at(o,t)}intersectsSphere(e){return this.distanceSqToPoint(e.center)<=e.radius*e.radius}distanceToPlane(e){let t=e.normal.dot(this.direction);if(t===0)return e.distanceToPoint(this.origin)===0?0:null;let n=-(this.origin.dot(e.normal)+e.constant)/t;return n>=0?n:null}intersectPlane(e,t){let n=this.distanceToPlane(e);return n===null?null:this.at(n,t)}intersectsPlane(e){let t=e.distanceToPoint(this.origin);return t===0||e.normal.dot(this.direction)*t<0}intersectBox(e,t){let n,s,r,a,o,l,c=1/this.direction.x,h=1/this.direction.y,f=1/this.direction.z,u=this.origin;return c>=0?(n=(e.min.x-u.x)*c,s=(e.max.x-u.x)*c):(n=(e.max.x-u.x)*c,s=(e.min.x-u.x)*c),h>=0?(r=(e.min.y-u.y)*h,a=(e.max.y-u.y)*h):(r=(e.max.y-u.y)*h,a=(e.min.y-u.y)*h),n>a||r>s||((r>n||isNaN(n))&&(n=r),(a<s||isNaN(s))&&(s=a),f>=0?(o=(e.min.z-u.z)*f,l=(e.max.z-u.z)*f):(o=(e.max.z-u.z)*f,l=(e.min.z-u.z)*f),n>l||o>s)||((o>n||n!==n)&&(n=o),(l<s||s!==s)&&(s=l),s<0)?null:this.at(n>=0?n:s,t)}intersectsBox(e){return this.intersectBox(e,Kn)!==null}intersectTriangle(e,t,n,s,r){Mh.subVectors(t,e),$a.subVectors(n,e),Sh.crossVectors(Mh,$a);let a=this.direction.dot(Sh),o;if(a>0){if(s)return null;o=1}else if(a<0)o=-1,a=-a;else return null;vi.subVectors(this.origin,e);let l=o*this.direction.dot($a.crossVectors(vi,$a));if(l<0)return null;let c=o*this.direction.dot(Mh.cross(vi));if(c<0||l+c>a)return null;let h=-o*vi.dot(Sh);return h<0?null:this.at(h/a,r)}applyMatrix4(e){return this.origin.applyMatrix4(e),this.direction.transformDirection(e),this}equals(e){return e.origin.equals(this.origin)&&e.direction.equals(this.direction)}clone(){return new this.constructor().copy(this)}},Oe=class i{constructor(e,t,n,s,r,a,o,l,c,h,f,u,d,m,v,p){i.prototype.isMatrix4=!0,this.elements=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],e!==void 0&&this.set(e,t,n,s,r,a,o,l,c,h,f,u,d,m,v,p)}set(e,t,n,s,r,a,o,l,c,h,f,u,d,m,v,p){let g=this.elements;return g[0]=e,g[4]=t,g[8]=n,g[12]=s,g[1]=r,g[5]=a,g[9]=o,g[13]=l,g[2]=c,g[6]=h,g[10]=f,g[14]=u,g[3]=d,g[7]=m,g[11]=v,g[15]=p,this}identity(){return this.set(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1),this}clone(){return new i().fromArray(this.elements)}copy(e){let t=this.elements,n=e.elements;return t[0]=n[0],t[1]=n[1],t[2]=n[2],t[3]=n[3],t[4]=n[4],t[5]=n[5],t[6]=n[6],t[7]=n[7],t[8]=n[8],t[9]=n[9],t[10]=n[10],t[11]=n[11],t[12]=n[12],t[13]=n[13],t[14]=n[14],t[15]=n[15],this}copyPosition(e){let t=this.elements,n=e.elements;return t[12]=n[12],t[13]=n[13],t[14]=n[14],this}setFromMatrix3(e){let t=e.elements;return this.set(t[0],t[3],t[6],0,t[1],t[4],t[7],0,t[2],t[5],t[8],0,0,0,0,1),this}extractBasis(e,t,n){return e.setFromMatrixColumn(this,0),t.setFromMatrixColumn(this,1),n.setFromMatrixColumn(this,2),this}makeBasis(e,t,n){return this.set(e.x,t.x,n.x,0,e.y,t.y,n.y,0,e.z,t.z,n.z,0,0,0,0,1),this}extractRotation(e){let t=this.elements,n=e.elements,s=1/ws.setFromMatrixColumn(e,0).length(),r=1/ws.setFromMatrixColumn(e,1).length(),a=1/ws.setFromMatrixColumn(e,2).length();return t[0]=n[0]*s,t[1]=n[1]*s,t[2]=n[2]*s,t[3]=0,t[4]=n[4]*r,t[5]=n[5]*r,t[6]=n[6]*r,t[7]=0,t[8]=n[8]*a,t[9]=n[9]*a,t[10]=n[10]*a,t[11]=0,t[12]=0,t[13]=0,t[14]=0,t[15]=1,this}makeRotationFromEuler(e){let t=this.elements,n=e.x,s=e.y,r=e.z,a=Math.cos(n),o=Math.sin(n),l=Math.cos(s),c=Math.sin(s),h=Math.cos(r),f=Math.sin(r);if(e.order==="XYZ"){let u=a*h,d=a*f,m=o*h,v=o*f;t[0]=l*h,t[4]=-l*f,t[8]=c,t[1]=d+m*c,t[5]=u-v*c,t[9]=-o*l,t[2]=v-u*c,t[6]=m+d*c,t[10]=a*l}else if(e.order==="YXZ"){let u=l*h,d=l*f,m=c*h,v=c*f;t[0]=u+v*o,t[4]=m*o-d,t[8]=a*c,t[1]=a*f,t[5]=a*h,t[9]=-o,t[2]=d*o-m,t[6]=v+u*o,t[10]=a*l}else if(e.order==="ZXY"){let u=l*h,d=l*f,m=c*h,v=c*f;t[0]=u-v*o,t[4]=-a*f,t[8]=m+d*o,t[1]=d+m*o,t[5]=a*h,t[9]=v-u*o,t[2]=-a*c,t[6]=o,t[10]=a*l}else if(e.order==="ZYX"){let u=a*h,d=a*f,m=o*h,v=o*f;t[0]=l*h,t[4]=m*c-d,t[8]=u*c+v,t[1]=l*f,t[5]=v*c+u,t[9]=d*c-m,t[2]=-c,t[6]=o*l,t[10]=a*l}else if(e.order==="YZX"){let u=a*l,d=a*c,m=o*l,v=o*c;t[0]=l*h,t[4]=v-u*f,t[8]=m*f+d,t[1]=f,t[5]=a*h,t[9]=-o*h,t[2]=-c*h,t[6]=d*f+m,t[10]=u-v*f}else if(e.order==="XZY"){let u=a*l,d=a*c,m=o*l,v=o*c;t[0]=l*h,t[4]=-f,t[8]=c*h,t[1]=u*f+v,t[5]=a*h,t[9]=d*f-m,t[2]=m*f-d,t[6]=o*h,t[10]=v*f+u}return t[3]=0,t[7]=0,t[11]=0,t[12]=0,t[13]=0,t[14]=0,t[15]=1,this}makeRotationFromQuaternion(e){return this.compose($g,e,jg)}lookAt(e,t,n){let s=this.elements;return on.subVectors(e,t),on.lengthSq()===0&&(on.z=1),on.normalize(),_i.crossVectors(n,on),_i.lengthSq()===0&&(Math.abs(n.z)===1?on.x+=1e-4:on.z+=1e-4,on.normalize(),_i.crossVectors(n,on)),_i.normalize(),ja.crossVectors(on,_i),s[0]=_i.x,s[4]=ja.x,s[8]=on.x,s[1]=_i.y,s[5]=ja.y,s[9]=on.y,s[2]=_i.z,s[6]=ja.z,s[10]=on.z,this}multiply(e){return this.multiplyMatrices(this,e)}premultiply(e){return this.multiplyMatrices(e,this)}multiplyMatrices(e,t){let n=e.elements,s=t.elements,r=this.elements,a=n[0],o=n[4],l=n[8],c=n[12],h=n[1],f=n[5],u=n[9],d=n[13],m=n[2],v=n[6],p=n[10],g=n[14],x=n[3],_=n[7],y=n[11],P=n[15],w=s[0],b=s[4],L=s[8],k=s[12],A=s[1],S=s[5],F=s[9],z=s[13],W=s[2],$=s[6],V=s[10],se=s[14],X=s[3],j=s[7],ee=s[11],ce=s[15];return r[0]=a*w+o*A+l*W+c*X,r[4]=a*b+o*S+l*$+c*j,r[8]=a*L+o*F+l*V+c*ee,r[12]=a*k+o*z+l*se+c*ce,r[1]=h*w+f*A+u*W+d*X,r[5]=h*b+f*S+u*$+d*j,r[9]=h*L+f*F+u*V+d*ee,r[13]=h*k+f*z+u*se+d*ce,r[2]=m*w+v*A+p*W+g*X,r[6]=m*b+v*S+p*$+g*j,r[10]=m*L+v*F+p*V+g*ee,r[14]=m*k+v*z+p*se+g*ce,r[3]=x*w+_*A+y*W+P*X,r[7]=x*b+_*S+y*$+P*j,r[11]=x*L+_*F+y*V+P*ee,r[15]=x*k+_*z+y*se+P*ce,this}multiplyScalar(e){let t=this.elements;return t[0]*=e,t[4]*=e,t[8]*=e,t[12]*=e,t[1]*=e,t[5]*=e,t[9]*=e,t[13]*=e,t[2]*=e,t[6]*=e,t[10]*=e,t[14]*=e,t[3]*=e,t[7]*=e,t[11]*=e,t[15]*=e,this}determinant(){let e=this.elements,t=e[0],n=e[4],s=e[8],r=e[12],a=e[1],o=e[5],l=e[9],c=e[13],h=e[2],f=e[6],u=e[10],d=e[14],m=e[3],v=e[7],p=e[11],g=e[15];return m*(+r*l*f-s*c*f-r*o*u+n*c*u+s*o*d-n*l*d)+v*(+t*l*d-t*c*u+r*a*u-s*a*d+s*c*h-r*l*h)+p*(+t*c*f-t*o*d-r*a*f+n*a*d+r*o*h-n*c*h)+g*(-s*o*h-t*l*f+t*o*u+s*a*f-n*a*u+n*l*h)}transpose(){let e=this.elements,t;return t=e[1],e[1]=e[4],e[4]=t,t=e[2],e[2]=e[8],e[8]=t,t=e[6],e[6]=e[9],e[9]=t,t=e[3],e[3]=e[12],e[12]=t,t=e[7],e[7]=e[13],e[13]=t,t=e[11],e[11]=e[14],e[14]=t,this}setPosition(e,t,n){let s=this.elements;return e.isVector3?(s[12]=e.x,s[13]=e.y,s[14]=e.z):(s[12]=e,s[13]=t,s[14]=n),this}invert(){let e=this.elements,t=e[0],n=e[1],s=e[2],r=e[3],a=e[4],o=e[5],l=e[6],c=e[7],h=e[8],f=e[9],u=e[10],d=e[11],m=e[12],v=e[13],p=e[14],g=e[15],x=f*p*c-v*u*c+v*l*d-o*p*d-f*l*g+o*u*g,_=m*u*c-h*p*c-m*l*d+a*p*d+h*l*g-a*u*g,y=h*v*c-m*f*c+m*o*d-a*v*d-h*o*g+a*f*g,P=m*f*l-h*v*l-m*o*u+a*v*u+h*o*p-a*f*p,w=t*x+n*_+s*y+r*P;if(w===0)return this.set(0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0);let b=1/w;return e[0]=x*b,e[1]=(v*u*r-f*p*r-v*s*d+n*p*d+f*s*g-n*u*g)*b,e[2]=(o*p*r-v*l*r+v*s*c-n*p*c-o*s*g+n*l*g)*b,e[3]=(f*l*r-o*u*r-f*s*c+n*u*c+o*s*d-n*l*d)*b,e[4]=_*b,e[5]=(h*p*r-m*u*r+m*s*d-t*p*d-h*s*g+t*u*g)*b,e[6]=(m*l*r-a*p*r-m*s*c+t*p*c+a*s*g-t*l*g)*b,e[7]=(a*u*r-h*l*r+h*s*c-t*u*c-a*s*d+t*l*d)*b,e[8]=y*b,e[9]=(m*f*r-h*v*r-m*n*d+t*v*d+h*n*g-t*f*g)*b,e[10]=(a*v*r-m*o*r+m*n*c-t*v*c-a*n*g+t*o*g)*b,e[11]=(h*o*r-a*f*r-h*n*c+t*f*c+a*n*d-t*o*d)*b,e[12]=P*b,e[13]=(h*v*s-m*f*s+m*n*u-t*v*u-h*n*p+t*f*p)*b,e[14]=(m*o*s-a*v*s-m*n*l+t*v*l+a*n*p-t*o*p)*b,e[15]=(a*f*s-h*o*s+h*n*l-t*f*l-a*n*u+t*o*u)*b,this}scale(e){let t=this.elements,n=e.x,s=e.y,r=e.z;return t[0]*=n,t[4]*=s,t[8]*=r,t[1]*=n,t[5]*=s,t[9]*=r,t[2]*=n,t[6]*=s,t[10]*=r,t[3]*=n,t[7]*=s,t[11]*=r,this}getMaxScaleOnAxis(){let e=this.elements,t=e[0]*e[0]+e[1]*e[1]+e[2]*e[2],n=e[4]*e[4]+e[5]*e[5]+e[6]*e[6],s=e[8]*e[8]+e[9]*e[9]+e[10]*e[10];return Math.sqrt(Math.max(t,n,s))}makeTranslation(e,t,n){return e.isVector3?this.set(1,0,0,e.x,0,1,0,e.y,0,0,1,e.z,0,0,0,1):this.set(1,0,0,e,0,1,0,t,0,0,1,n,0,0,0,1),this}makeRotationX(e){let t=Math.cos(e),n=Math.sin(e);return this.set(1,0,0,0,0,t,-n,0,0,n,t,0,0,0,0,1),this}makeRotationY(e){let t=Math.cos(e),n=Math.sin(e);return this.set(t,0,n,0,0,1,0,0,-n,0,t,0,0,0,0,1),this}makeRotationZ(e){let t=Math.cos(e),n=Math.sin(e);return this.set(t,-n,0,0,n,t,0,0,0,0,1,0,0,0,0,1),this}makeRotationAxis(e,t){let n=Math.cos(t),s=Math.sin(t),r=1-n,a=e.x,o=e.y,l=e.z,c=r*a,h=r*o;return this.set(c*a+n,c*o-s*l,c*l+s*o,0,c*o+s*l,h*o+n,h*l-s*a,0,c*l-s*o,h*l+s*a,r*l*l+n,0,0,0,0,1),this}makeScale(e,t,n){return this.set(e,0,0,0,0,t,0,0,0,0,n,0,0,0,0,1),this}makeShear(e,t,n,s,r,a){return this.set(1,n,r,0,e,1,a,0,t,s,1,0,0,0,0,1),this}compose(e,t,n){let s=this.elements,r=t._x,a=t._y,o=t._z,l=t._w,c=r+r,h=a+a,f=o+o,u=r*c,d=r*h,m=r*f,v=a*h,p=a*f,g=o*f,x=l*c,_=l*h,y=l*f,P=n.x,w=n.y,b=n.z;return s[0]=(1-(v+g))*P,s[1]=(d+y)*P,s[2]=(m-_)*P,s[3]=0,s[4]=(d-y)*w,s[5]=(1-(u+g))*w,s[6]=(p+x)*w,s[7]=0,s[8]=(m+_)*b,s[9]=(p-x)*b,s[10]=(1-(u+v))*b,s[11]=0,s[12]=e.x,s[13]=e.y,s[14]=e.z,s[15]=1,this}decompose(e,t,n){let s=this.elements,r=ws.set(s[0],s[1],s[2]).length(),a=ws.set(s[4],s[5],s[6]).length(),o=ws.set(s[8],s[9],s[10]).length();this.determinant()<0&&(r=-r),e.x=s[12],e.y=s[13],e.z=s[14],Pn.copy(this);let c=1/r,h=1/a,f=1/o;return Pn.elements[0]*=c,Pn.elements[1]*=c,Pn.elements[2]*=c,Pn.elements[4]*=h,Pn.elements[5]*=h,Pn.elements[6]*=h,Pn.elements[8]*=f,Pn.elements[9]*=f,Pn.elements[10]*=f,t.setFromRotationMatrix(Pn),n.x=r,n.y=a,n.z=o,this}makePerspective(e,t,n,s,r,a,o=Hn){let l=this.elements,c=2*r/(t-e),h=2*r/(n-s),f=(t+e)/(t-e),u=(n+s)/(n-s),d,m;if(o===Hn)d=-(a+r)/(a-r),m=-2*a*r/(a-r);else if(o===ea)d=-a/(a-r),m=-a*r/(a-r);else throw new Error("THREE.Matrix4.makePerspective(): Invalid coordinate system: "+o);return l[0]=c,l[4]=0,l[8]=f,l[12]=0,l[1]=0,l[5]=h,l[9]=u,l[13]=0,l[2]=0,l[6]=0,l[10]=d,l[14]=m,l[3]=0,l[7]=0,l[11]=-1,l[15]=0,this}makeOrthographic(e,t,n,s,r,a,o=Hn){let l=this.elements,c=1/(t-e),h=1/(n-s),f=1/(a-r),u=(t+e)*c,d=(n+s)*h,m,v;if(o===Hn)m=(a+r)*f,v=-2*f;else if(o===ea)m=r*f,v=-1*f;else throw new Error("THREE.Matrix4.makeOrthographic(): Invalid coordinate system: "+o);return l[0]=2*c,l[4]=0,l[8]=0,l[12]=-u,l[1]=0,l[5]=2*h,l[9]=0,l[13]=-d,l[2]=0,l[6]=0,l[10]=v,l[14]=-m,l[3]=0,l[7]=0,l[11]=0,l[15]=1,this}equals(e){let t=this.elements,n=e.elements;for(let s=0;s<16;s++)if(t[s]!==n[s])return!1;return!0}fromArray(e,t=0){for(let n=0;n<16;n++)this.elements[n]=e[n+t];return this}toArray(e=[],t=0){let n=this.elements;return e[t]=n[0],e[t+1]=n[1],e[t+2]=n[2],e[t+3]=n[3],e[t+4]=n[4],e[t+5]=n[5],e[t+6]=n[6],e[t+7]=n[7],e[t+8]=n[8],e[t+9]=n[9],e[t+10]=n[10],e[t+11]=n[11],e[t+12]=n[12],e[t+13]=n[13],e[t+14]=n[14],e[t+15]=n[15],e}},ws=new R,Pn=new Oe,$g=new R(0,0,0),jg=new R(1,1,1),_i=new R,ja=new R,on=new R,Id=new Oe,Ld=new Gt,fn=class i{constructor(e=0,t=0,n=0,s=i.DEFAULT_ORDER){this.isEuler=!0,this._x=e,this._y=t,this._z=n,this._order=s}get x(){return this._x}set x(e){this._x=e,this._onChangeCallback()}get y(){return this._y}set y(e){this._y=e,this._onChangeCallback()}get z(){return this._z}set z(e){this._z=e,this._onChangeCallback()}get order(){return this._order}set order(e){this._order=e,this._onChangeCallback()}set(e,t,n,s=this._order){return this._x=e,this._y=t,this._z=n,this._order=s,this._onChangeCallback(),this}clone(){return new this.constructor(this._x,this._y,this._z,this._order)}copy(e){return this._x=e._x,this._y=e._y,this._z=e._z,this._order=e._order,this._onChangeCallback(),this}setFromRotationMatrix(e,t=this._order,n=!0){let s=e.elements,r=s[0],a=s[4],o=s[8],l=s[1],c=s[5],h=s[9],f=s[2],u=s[6],d=s[10];switch(t){case"XYZ":this._y=Math.asin(xt(o,-1,1)),Math.abs(o)<.9999999?(this._x=Math.atan2(-h,d),this._z=Math.atan2(-a,r)):(this._x=Math.atan2(u,c),this._z=0);break;case"YXZ":this._x=Math.asin(-xt(h,-1,1)),Math.abs(h)<.9999999?(this._y=Math.atan2(o,d),this._z=Math.atan2(l,c)):(this._y=Math.atan2(-f,r),this._z=0);break;case"ZXY":this._x=Math.asin(xt(u,-1,1)),Math.abs(u)<.9999999?(this._y=Math.atan2(-f,d),this._z=Math.atan2(-a,c)):(this._y=0,this._z=Math.atan2(l,r));break;case"ZYX":this._y=Math.asin(-xt(f,-1,1)),Math.abs(f)<.9999999?(this._x=Math.atan2(u,d),this._z=Math.atan2(l,r)):(this._x=0,this._z=Math.atan2(-a,c));break;case"YZX":this._z=Math.asin(xt(l,-1,1)),Math.abs(l)<.9999999?(this._x=Math.atan2(-h,c),this._y=Math.atan2(-f,r)):(this._x=0,this._y=Math.atan2(o,d));break;case"XZY":this._z=Math.asin(-xt(a,-1,1)),Math.abs(a)<.9999999?(this._x=Math.atan2(u,c),this._y=Math.atan2(o,r)):(this._x=Math.atan2(-h,d),this._y=0);break;default:console.warn("THREE.Euler: .setFromRotationMatrix() encountered an unknown order: "+t)}return this._order=t,n===!0&&this._onChangeCallback(),this}setFromQuaternion(e,t,n){return Id.makeRotationFromQuaternion(e),this.setFromRotationMatrix(Id,t,n)}setFromVector3(e,t=this._order){return this.set(e.x,e.y,e.z,t)}reorder(e){return Ld.setFromEuler(this),this.setFromQuaternion(Ld,e)}equals(e){return e._x===this._x&&e._y===this._y&&e._z===this._z&&e._order===this._order}fromArray(e){return this._x=e[0],this._y=e[1],this._z=e[2],e[3]!==void 0&&(this._order=e[3]),this._onChangeCallback(),this}toArray(e=[],t=0){return e[t]=this._x,e[t+1]=this._y,e[t+2]=this._z,e[t+3]=this._order,e}_onChange(e){return this._onChangeCallback=e,this}_onChangeCallback(){}*[Symbol.iterator](){yield this._x,yield this._y,yield this._z,yield this._order}};fn.DEFAULT_ORDER="XYZ";var Zs=class{constructor(){this.mask=1}set(e){this.mask=(1<<e|0)>>>0}enable(e){this.mask|=1<<e|0}enableAll(){this.mask=-1}toggle(e){this.mask^=1<<e|0}disable(e){this.mask&=~(1<<e|0)}disableAll(){this.mask=0}test(e){return(this.mask&e.mask)!==0}isEnabled(e){return(this.mask&(1<<e|0))!==0}},ev=0,Pd=new R,Ts=new Gt,$n=new Oe,eo=new R,Mr=new R,tv=new R,nv=new Gt,Dd=new R(1,0,0),Ud=new R(0,1,0),Nd=new R(0,0,1),Od={type:"added"},iv={type:"removed"},Cs={type:"childadded",child:null},bh={type:"childremoved",child:null},st=class i extends En{constructor(){super(),this.isObject3D=!0,Object.defineProperty(this,"id",{value:ev++}),this.uuid=un(),this.name="",this.type="Object3D",this.parent=null,this.children=[],this.up=i.DEFAULT_UP.clone();let e=new R,t=new fn,n=new Gt,s=new R(1,1,1);function r(){n.setFromEuler(t,!1)}function a(){t.setFromQuaternion(n,void 0,!1)}t._onChange(r),n._onChange(a),Object.defineProperties(this,{position:{configurable:!0,enumerable:!0,value:e},rotation:{configurable:!0,enumerable:!0,value:t},quaternion:{configurable:!0,enumerable:!0,value:n},scale:{configurable:!0,enumerable:!0,value:s},modelViewMatrix:{value:new Oe},normalMatrix:{value:new Xe}}),this.matrix=new Oe,this.matrixWorld=new Oe,this.matrixAutoUpdate=i.DEFAULT_MATRIX_AUTO_UPDATE,this.matrixWorldAutoUpdate=i.DEFAULT_MATRIX_WORLD_AUTO_UPDATE,this.matrixWorldNeedsUpdate=!1,this.layers=new Zs,this.visible=!0,this.castShadow=!1,this.receiveShadow=!1,this.frustumCulled=!0,this.renderOrder=0,this.animations=[],this.userData={}}onBeforeShadow(){}onAfterShadow(){}onBeforeRender(){}onAfterRender(){}applyMatrix4(e){this.matrixAutoUpdate&&this.updateMatrix(),this.matrix.premultiply(e),this.matrix.decompose(this.position,this.quaternion,this.scale)}applyQuaternion(e){return this.quaternion.premultiply(e),this}setRotationFromAxisAngle(e,t){this.quaternion.setFromAxisAngle(e,t)}setRotationFromEuler(e){this.quaternion.setFromEuler(e,!0)}setRotationFromMatrix(e){this.quaternion.setFromRotationMatrix(e)}setRotationFromQuaternion(e){this.quaternion.copy(e)}rotateOnAxis(e,t){return Ts.setFromAxisAngle(e,t),this.quaternion.multiply(Ts),this}rotateOnWorldAxis(e,t){return Ts.setFromAxisAngle(e,t),this.quaternion.premultiply(Ts),this}rotateX(e){return this.rotateOnAxis(Dd,e)}rotateY(e){return this.rotateOnAxis(Ud,e)}rotateZ(e){return this.rotateOnAxis(Nd,e)}translateOnAxis(e,t){return Pd.copy(e).applyQuaternion(this.quaternion),this.position.add(Pd.multiplyScalar(t)),this}translateX(e){return this.translateOnAxis(Dd,e)}translateY(e){return this.translateOnAxis(Ud,e)}translateZ(e){return this.translateOnAxis(Nd,e)}localToWorld(e){return this.updateWorldMatrix(!0,!1),e.applyMatrix4(this.matrixWorld)}worldToLocal(e){return this.updateWorldMatrix(!0,!1),e.applyMatrix4($n.copy(this.matrixWorld).invert())}lookAt(e,t,n){e.isVector3?eo.copy(e):eo.set(e,t,n);let s=this.parent;this.updateWorldMatrix(!0,!1),Mr.setFromMatrixPosition(this.matrixWorld),this.isCamera||this.isLight?$n.lookAt(Mr,eo,this.up):$n.lookAt(eo,Mr,this.up),this.quaternion.setFromRotationMatrix($n),s&&($n.extractRotation(s.matrixWorld),Ts.setFromRotationMatrix($n),this.quaternion.premultiply(Ts.invert()))}add(e){if(arguments.length>1){for(let t=0;t<arguments.length;t++)this.add(arguments[t]);return this}return e===this?(console.error("THREE.Object3D.add: object can't be added as a child of itself.",e),this):(e&&e.isObject3D?(e.removeFromParent(),e.parent=this,this.children.push(e),e.dispatchEvent(Od),Cs.child=e,this.dispatchEvent(Cs),Cs.child=null):console.error("THREE.Object3D.add: object not an instance of THREE.Object3D.",e),this)}remove(e){if(arguments.length>1){for(let n=0;n<arguments.length;n++)this.remove(arguments[n]);return this}let t=this.children.indexOf(e);return t!==-1&&(e.parent=null,this.children.splice(t,1),e.dispatchEvent(iv),bh.child=e,this.dispatchEvent(bh),bh.child=null),this}removeFromParent(){let e=this.parent;return e!==null&&e.remove(this),this}clear(){return this.remove(...this.children)}attach(e){return this.updateWorldMatrix(!0,!1),$n.copy(this.matrixWorld).invert(),e.parent!==null&&(e.parent.updateWorldMatrix(!0,!1),$n.multiply(e.parent.matrixWorld)),e.applyMatrix4($n),e.removeFromParent(),e.parent=this,this.children.push(e),e.updateWorldMatrix(!1,!0),e.dispatchEvent(Od),Cs.child=e,this.dispatchEvent(Cs),Cs.child=null,this}getObjectById(e){return this.getObjectByProperty("id",e)}getObjectByName(e){return this.getObjectByProperty("name",e)}getObjectByProperty(e,t){if(this[e]===t)return this;for(let n=0,s=this.children.length;n<s;n++){let a=this.children[n].getObjectByProperty(e,t);if(a!==void 0)return a}}getObjectsByProperty(e,t,n=[]){this[e]===t&&n.push(this);let s=this.children;for(let r=0,a=s.length;r<a;r++)s[r].getObjectsByProperty(e,t,n);return n}getWorldPosition(e){return this.updateWorldMatrix(!0,!1),e.setFromMatrixPosition(this.matrixWorld)}getWorldQuaternion(e){return this.updateWorldMatrix(!0,!1),this.matrixWorld.decompose(Mr,e,tv),e}getWorldScale(e){return this.updateWorldMatrix(!0,!1),this.matrixWorld.decompose(Mr,nv,e),e}getWorldDirection(e){this.updateWorldMatrix(!0,!1);let t=this.matrixWorld.elements;return e.set(t[8],t[9],t[10]).normalize()}raycast(){}traverse(e){e(this);let t=this.children;for(let n=0,s=t.length;n<s;n++)t[n].traverse(e)}traverseVisible(e){if(this.visible===!1)return;e(this);let t=this.children;for(let n=0,s=t.length;n<s;n++)t[n].traverseVisible(e)}traverseAncestors(e){let t=this.parent;t!==null&&(e(t),t.traverseAncestors(e))}updateMatrix(){this.matrix.compose(this.position,this.quaternion,this.scale),this.matrixWorldNeedsUpdate=!0}updateMatrixWorld(e){this.matrixAutoUpdate&&this.updateMatrix(),(this.matrixWorldNeedsUpdate||e)&&(this.matrixWorldAutoUpdate===!0&&(this.parent===null?this.matrixWorld.copy(this.matrix):this.matrixWorld.multiplyMatrices(this.parent.matrixWorld,this.matrix)),this.matrixWorldNeedsUpdate=!1,e=!0);let t=this.children;for(let n=0,s=t.length;n<s;n++)t[n].updateMatrixWorld(e)}updateWorldMatrix(e,t){let n=this.parent;if(e===!0&&n!==null&&n.updateWorldMatrix(!0,!1),this.matrixAutoUpdate&&this.updateMatrix(),this.matrixWorldAutoUpdate===!0&&(this.parent===null?this.matrixWorld.copy(this.matrix):this.matrixWorld.multiplyMatrices(this.parent.matrixWorld,this.matrix)),t===!0){let s=this.children;for(let r=0,a=s.length;r<a;r++)s[r].updateWorldMatrix(!1,!0)}}toJSON(e){let t=e===void 0||typeof e=="string",n={};t&&(e={geometries:{},materials:{},textures:{},images:{},shapes:{},skeletons:{},animations:{},nodes:{}},n.metadata={version:4.6,type:"Object",generator:"Object3D.toJSON"});let s={};s.uuid=this.uuid,s.type=this.type,this.name!==""&&(s.name=this.name),this.castShadow===!0&&(s.castShadow=!0),this.receiveShadow===!0&&(s.receiveShadow=!0),this.visible===!1&&(s.visible=!1),this.frustumCulled===!1&&(s.frustumCulled=!1),this.renderOrder!==0&&(s.renderOrder=this.renderOrder),Object.keys(this.userData).length>0&&(s.userData=this.userData),s.layers=this.layers.mask,s.matrix=this.matrix.toArray(),s.up=this.up.toArray(),this.matrixAutoUpdate===!1&&(s.matrixAutoUpdate=!1),this.isInstancedMesh&&(s.type="InstancedMesh",s.count=this.count,s.instanceMatrix=this.instanceMatrix.toJSON(),this.instanceColor!==null&&(s.instanceColor=this.instanceColor.toJSON())),this.isBatchedMesh&&(s.type="BatchedMesh",s.perObjectFrustumCulled=this.perObjectFrustumCulled,s.sortObjects=this.sortObjects,s.drawRanges=this._drawRanges,s.reservedRanges=this._reservedRanges,s.visibility=this._visibility,s.active=this._active,s.bounds=this._bounds.map(o=>({boxInitialized:o.boxInitialized,boxMin:o.box.min.toArray(),boxMax:o.box.max.toArray(),sphereInitialized:o.sphereInitialized,sphereRadius:o.sphere.radius,sphereCenter:o.sphere.center.toArray()})),s.maxInstanceCount=this._maxInstanceCount,s.maxVertexCount=this._maxVertexCount,s.maxIndexCount=this._maxIndexCount,s.geometryInitialized=this._geometryInitialized,s.geometryCount=this._geometryCount,s.matricesTexture=this._matricesTexture.toJSON(e),this._colorsTexture!==null&&(s.colorsTexture=this._colorsTexture.toJSON(e)),this.boundingSphere!==null&&(s.boundingSphere={center:s.boundingSphere.center.toArray(),radius:s.boundingSphere.radius}),this.boundingBox!==null&&(s.boundingBox={min:s.boundingBox.min.toArray(),max:s.boundingBox.max.toArray()}));function r(o,l){return o[l.uuid]===void 0&&(o[l.uuid]=l.toJSON(e)),l.uuid}if(this.isScene)this.background&&(this.background.isColor?s.background=this.background.toJSON():this.background.isTexture&&(s.background=this.background.toJSON(e).uuid)),this.environment&&this.environment.isTexture&&this.environment.isRenderTargetTexture!==!0&&(s.environment=this.environment.toJSON(e).uuid);else if(this.isMesh||this.isLine||this.isPoints){s.geometry=r(e.geometries,this.geometry);let o=this.geometry.parameters;if(o!==void 0&&o.shapes!==void 0){let l=o.shapes;if(Array.isArray(l))for(let c=0,h=l.length;c<h;c++){let f=l[c];r(e.shapes,f)}else r(e.shapes,l)}}if(this.isSkinnedMesh&&(s.bindMode=this.bindMode,s.bindMatrix=this.bindMatrix.toArray(),this.skeleton!==void 0&&(r(e.skeletons,this.skeleton),s.skeleton=this.skeleton.uuid)),this.material!==void 0)if(Array.isArray(this.material)){let o=[];for(let l=0,c=this.material.length;l<c;l++)o.push(r(e.materials,this.material[l]));s.material=o}else s.material=r(e.materials,this.material);if(this.children.length>0){s.children=[];for(let o=0;o<this.children.length;o++)s.children.push(this.children[o].toJSON(e).object)}if(this.animations.length>0){s.animations=[];for(let o=0;o<this.animations.length;o++){let l=this.animations[o];s.animations.push(r(e.animations,l))}}if(t){let o=a(e.geometries),l=a(e.materials),c=a(e.textures),h=a(e.images),f=a(e.shapes),u=a(e.skeletons),d=a(e.animations),m=a(e.nodes);o.length>0&&(n.geometries=o),l.length>0&&(n.materials=l),c.length>0&&(n.textures=c),h.length>0&&(n.images=h),f.length>0&&(n.shapes=f),u.length>0&&(n.skeletons=u),d.length>0&&(n.animations=d),m.length>0&&(n.nodes=m)}return n.object=s,n;function a(o){let l=[];for(let c in o){let h=o[c];delete h.metadata,l.push(h)}return l}}clone(e){return new this.constructor().copy(this,e)}copy(e,t=!0){if(this.name=e.name,this.up.copy(e.up),this.position.copy(e.position),this.rotation.order=e.rotation.order,this.quaternion.copy(e.quaternion),this.scale.copy(e.scale),this.matrix.copy(e.matrix),this.matrixWorld.copy(e.matrixWorld),this.matrixAutoUpdate=e.matrixAutoUpdate,this.matrixWorldAutoUpdate=e.matrixWorldAutoUpdate,this.matrixWorldNeedsUpdate=e.matrixWorldNeedsUpdate,this.layers.mask=e.layers.mask,this.visible=e.visible,this.castShadow=e.castShadow,this.receiveShadow=e.receiveShadow,this.frustumCulled=e.frustumCulled,this.renderOrder=e.renderOrder,this.animations=e.animations.slice(),this.userData=JSON.parse(JSON.stringify(e.userData)),t===!0)for(let n=0;n<e.children.length;n++){let s=e.children[n];this.add(s.clone())}return this}};st.DEFAULT_UP=new R(0,1,0);st.DEFAULT_MATRIX_AUTO_UPDATE=!0;st.DEFAULT_MATRIX_WORLD_AUTO_UPDATE=!0;var Dn=new R,jn=new R,Eh=new R,ei=new R,Rs=new R,Is=new R,Fd=new R,wh=new R,Th=new R,Ch=new R,Rh=new Je,Ih=new Je,Lh=new Je,Vn=class i{constructor(e=new R,t=new R,n=new R){this.a=e,this.b=t,this.c=n}static getNormal(e,t,n,s){s.subVectors(n,t),Dn.subVectors(e,t),s.cross(Dn);let r=s.lengthSq();return r>0?s.multiplyScalar(1/Math.sqrt(r)):s.set(0,0,0)}static getBarycoord(e,t,n,s,r){Dn.subVectors(s,t),jn.subVectors(n,t),Eh.subVectors(e,t);let a=Dn.dot(Dn),o=Dn.dot(jn),l=Dn.dot(Eh),c=jn.dot(jn),h=jn.dot(Eh),f=a*c-o*o;if(f===0)return r.set(0,0,0),null;let u=1/f,d=(c*l-o*h)*u,m=(a*h-o*l)*u;return r.set(1-d-m,m,d)}static containsPoint(e,t,n,s){return this.getBarycoord(e,t,n,s,ei)===null?!1:ei.x>=0&&ei.y>=0&&ei.x+ei.y<=1}static getInterpolation(e,t,n,s,r,a,o,l){return this.getBarycoord(e,t,n,s,ei)===null?(l.x=0,l.y=0,"z"in l&&(l.z=0),"w"in l&&(l.w=0),null):(l.setScalar(0),l.addScaledVector(r,ei.x),l.addScaledVector(a,ei.y),l.addScaledVector(o,ei.z),l)}static getInterpolatedAttribute(e,t,n,s,r,a){return Rh.setScalar(0),Ih.setScalar(0),Lh.setScalar(0),Rh.fromBufferAttribute(e,t),Ih.fromBufferAttribute(e,n),Lh.fromBufferAttribute(e,s),a.setScalar(0),a.addScaledVector(Rh,r.x),a.addScaledVector(Ih,r.y),a.addScaledVector(Lh,r.z),a}static isFrontFacing(e,t,n,s){return Dn.subVectors(n,t),jn.subVectors(e,t),Dn.cross(jn).dot(s)<0}set(e,t,n){return this.a.copy(e),this.b.copy(t),this.c.copy(n),this}setFromPointsAndIndices(e,t,n,s){return this.a.copy(e[t]),this.b.copy(e[n]),this.c.copy(e[s]),this}setFromAttributeAndIndices(e,t,n,s){return this.a.fromBufferAttribute(e,t),this.b.fromBufferAttribute(e,n),this.c.fromBufferAttribute(e,s),this}clone(){return new this.constructor().copy(this)}copy(e){return this.a.copy(e.a),this.b.copy(e.b),this.c.copy(e.c),this}getArea(){return Dn.subVectors(this.c,this.b),jn.subVectors(this.a,this.b),Dn.cross(jn).length()*.5}getMidpoint(e){return e.addVectors(this.a,this.b).add(this.c).multiplyScalar(1/3)}getNormal(e){return i.getNormal(this.a,this.b,this.c,e)}getPlane(e){return e.setFromCoplanarPoints(this.a,this.b,this.c)}getBarycoord(e,t){return i.getBarycoord(e,this.a,this.b,this.c,t)}getInterpolation(e,t,n,s,r){return i.getInterpolation(e,this.a,this.b,this.c,t,n,s,r)}containsPoint(e){return i.containsPoint(e,this.a,this.b,this.c)}isFrontFacing(e){return i.isFrontFacing(this.a,this.b,this.c,e)}intersectsBox(e){return e.intersectsTriangle(this)}closestPointToPoint(e,t){let n=this.a,s=this.b,r=this.c,a,o;Rs.subVectors(s,n),Is.subVectors(r,n),wh.subVectors(e,n);let l=Rs.dot(wh),c=Is.dot(wh);if(l<=0&&c<=0)return t.copy(n);Th.subVectors(e,s);let h=Rs.dot(Th),f=Is.dot(Th);if(h>=0&&f<=h)return t.copy(s);let u=l*f-h*c;if(u<=0&&l>=0&&h<=0)return a=l/(l-h),t.copy(n).addScaledVector(Rs,a);Ch.subVectors(e,r);let d=Rs.dot(Ch),m=Is.dot(Ch);if(m>=0&&d<=m)return t.copy(r);let v=d*c-l*m;if(v<=0&&c>=0&&m<=0)return o=c/(c-m),t.copy(n).addScaledVector(Is,o);let p=h*m-d*f;if(p<=0&&f-h>=0&&d-m>=0)return Fd.subVectors(r,s),o=(f-h)/(f-h+(d-m)),t.copy(s).addScaledVector(Fd,o);let g=1/(p+v+u);return a=v*g,o=u*g,t.copy(n).addScaledVector(Rs,a).addScaledVector(Is,o)}equals(e){return e.a.equals(this.a)&&e.b.equals(this.b)&&e.c.equals(this.c)}},Qm={aliceblue:15792383,antiquewhite:16444375,aqua:65535,aquamarine:8388564,azure:15794175,beige:16119260,bisque:16770244,black:0,blanchedalmond:16772045,blue:255,blueviolet:9055202,brown:10824234,burlywood:14596231,cadetblue:6266528,chartreuse:8388352,chocolate:13789470,coral:16744272,cornflowerblue:6591981,cornsilk:16775388,crimson:14423100,cyan:65535,darkblue:139,darkcyan:35723,darkgoldenrod:12092939,darkgray:11119017,darkgreen:25600,darkgrey:11119017,darkkhaki:12433259,darkmagenta:9109643,darkolivegreen:5597999,darkorange:16747520,darkorchid:10040012,darkred:9109504,darksalmon:15308410,darkseagreen:9419919,darkslateblue:4734347,darkslategray:3100495,darkslategrey:3100495,darkturquoise:52945,darkviolet:9699539,deeppink:16716947,deepskyblue:49151,dimgray:6908265,dimgrey:6908265,dodgerblue:2003199,firebrick:11674146,floralwhite:16775920,forestgreen:2263842,fuchsia:16711935,gainsboro:14474460,ghostwhite:16316671,gold:16766720,goldenrod:14329120,gray:8421504,green:32768,greenyellow:11403055,grey:8421504,honeydew:15794160,hotpink:16738740,indianred:13458524,indigo:4915330,ivory:16777200,khaki:15787660,lavender:15132410,lavenderblush:16773365,lawngreen:8190976,lemonchiffon:16775885,lightblue:11393254,lightcoral:15761536,lightcyan:14745599,lightgoldenrodyellow:16448210,lightgray:13882323,lightgreen:9498256,lightgrey:13882323,lightpink:16758465,lightsalmon:16752762,lightseagreen:2142890,lightskyblue:8900346,lightslategray:7833753,lightslategrey:7833753,lightsteelblue:11584734,lightyellow:16777184,lime:65280,limegreen:3329330,linen:16445670,magenta:16711935,maroon:8388608,mediumaquamarine:6737322,mediumblue:205,mediumorchid:12211667,mediumpurple:9662683,mediumseagreen:3978097,mediumslateblue:8087790,mediumspringgreen:64154,mediumturquoise:4772300,mediumvioletred:13047173,midnightblue:1644912,mintcream:16121850,mistyrose:16770273,moccasin:16770229,navajowhite:16768685,navy:128,oldlace:16643558,olive:8421376,olivedrab:7048739,orange:16753920,orangered:16729344,orchid:14315734,palegoldenrod:15657130,palegreen:10025880,paleturquoise:11529966,palevioletred:14381203,papayawhip:16773077,peachpuff:16767673,peru:13468991,pink:16761035,plum:14524637,powderblue:11591910,purple:8388736,rebeccapurple:6697881,red:16711680,rosybrown:12357519,royalblue:4286945,saddlebrown:9127187,salmon:16416882,sandybrown:16032864,seagreen:3050327,seashell:16774638,sienna:10506797,silver:12632256,skyblue:8900331,slateblue:6970061,slategray:7372944,slategrey:7372944,snow:16775930,springgreen:65407,steelblue:4620980,tan:13808780,teal:32896,thistle:14204888,tomato:16737095,turquoise:4251856,violet:15631086,wheat:16113331,white:16777215,whitesmoke:16119285,yellow:16776960,yellowgreen:10145074},xi={h:0,s:0,l:0},to={h:0,s:0,l:0};function Ph(i,e,t){return t<0&&(t+=1),t>1&&(t-=1),t<1/6?i+(e-i)*6*t:t<1/2?e:t<2/3?i+(e-i)*6*(2/3-t):i}var me=class{constructor(e,t,n){return this.isColor=!0,this.r=1,this.g=1,this.b=1,this.set(e,t,n)}set(e,t,n){if(t===void 0&&n===void 0){let s=e;s&&s.isColor?this.copy(s):typeof s=="number"?this.setHex(s):typeof s=="string"&&this.setStyle(s)}else this.setRGB(e,t,n);return this}setScalar(e){return this.r=e,this.g=e,this.b=e,this}setHex(e,t=Sn){return e=Math.floor(e),this.r=(e>>16&255)/255,this.g=(e>>8&255)/255,this.b=(e&255)/255,nt.toWorkingColorSpace(this,t),this}setRGB(e,t,n,s=nt.workingColorSpace){return this.r=e,this.g=t,this.b=n,nt.toWorkingColorSpace(this,s),this}setHSL(e,t,n,s=nt.workingColorSpace){if(e=Hf(e,1),t=xt(t,0,1),n=xt(n,0,1),t===0)this.r=this.g=this.b=n;else{let r=n<=.5?n*(1+t):n+t-n*t,a=2*n-r;this.r=Ph(a,r,e+1/3),this.g=Ph(a,r,e),this.b=Ph(a,r,e-1/3)}return nt.toWorkingColorSpace(this,s),this}setStyle(e,t=Sn){function n(r){r!==void 0&&parseFloat(r)<1&&console.warn("THREE.Color: Alpha component of "+e+" will be ignored.")}let s;if(s=/^(\w+)\(([^\)]*)\)/.exec(e)){let r,a=s[1],o=s[2];switch(a){case"rgb":case"rgba":if(r=/^\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*(\d*\.?\d+)\s*)?$/.exec(o))return n(r[4]),this.setRGB(Math.min(255,parseInt(r[1],10))/255,Math.min(255,parseInt(r[2],10))/255,Math.min(255,parseInt(r[3],10))/255,t);if(r=/^\s*(\d+)\%\s*,\s*(\d+)\%\s*,\s*(\d+)\%\s*(?:,\s*(\d*\.?\d+)\s*)?$/.exec(o))return n(r[4]),this.setRGB(Math.min(100,parseInt(r[1],10))/100,Math.min(100,parseInt(r[2],10))/100,Math.min(100,parseInt(r[3],10))/100,t);break;case"hsl":case"hsla":if(r=/^\s*(\d*\.?\d+)\s*,\s*(\d*\.?\d+)\%\s*,\s*(\d*\.?\d+)\%\s*(?:,\s*(\d*\.?\d+)\s*)?$/.exec(o))return n(r[4]),this.setHSL(parseFloat(r[1])/360,parseFloat(r[2])/100,parseFloat(r[3])/100,t);break;default:console.warn("THREE.Color: Unknown color model "+e)}}else if(s=/^\#([A-Fa-f\d]+)$/.exec(e)){let r=s[1],a=r.length;if(a===3)return this.setRGB(parseInt(r.charAt(0),16)/15,parseInt(r.charAt(1),16)/15,parseInt(r.charAt(2),16)/15,t);if(a===6)return this.setHex(parseInt(r,16),t);console.warn("THREE.Color: Invalid hex color "+e)}else if(e&&e.length>0)return this.setColorName(e,t);return this}setColorName(e,t=Sn){let n=Qm[e.toLowerCase()];return n!==void 0?this.setHex(n,t):console.warn("THREE.Color: Unknown color "+e),this}clone(){return new this.constructor(this.r,this.g,this.b)}copy(e){return this.r=e.r,this.g=e.g,this.b=e.b,this}copySRGBToLinear(e){return this.r=Ws(e.r),this.g=Ws(e.g),this.b=Ws(e.b),this}copyLinearToSRGB(e){return this.r=gh(e.r),this.g=gh(e.g),this.b=gh(e.b),this}convertSRGBToLinear(){return this.copySRGBToLinear(this),this}convertLinearToSRGB(){return this.copyLinearToSRGB(this),this}getHex(e=Sn){return nt.fromWorkingColorSpace(Vt.copy(this),e),Math.round(xt(Vt.r*255,0,255))*65536+Math.round(xt(Vt.g*255,0,255))*256+Math.round(xt(Vt.b*255,0,255))}getHexString(e=Sn){return("000000"+this.getHex(e).toString(16)).slice(-6)}getHSL(e,t=nt.workingColorSpace){nt.fromWorkingColorSpace(Vt.copy(this),t);let n=Vt.r,s=Vt.g,r=Vt.b,a=Math.max(n,s,r),o=Math.min(n,s,r),l,c,h=(o+a)/2;if(o===a)l=0,c=0;else{let f=a-o;switch(c=h<=.5?f/(a+o):f/(2-a-o),a){case n:l=(s-r)/f+(s<r?6:0);break;case s:l=(r-n)/f+2;break;case r:l=(n-s)/f+4;break}l/=6}return e.h=l,e.s=c,e.l=h,e}getRGB(e,t=nt.workingColorSpace){return nt.fromWorkingColorSpace(Vt.copy(this),t),e.r=Vt.r,e.g=Vt.g,e.b=Vt.b,e}getStyle(e=Sn){nt.fromWorkingColorSpace(Vt.copy(this),e);let t=Vt.r,n=Vt.g,s=Vt.b;return e!==Sn?`color(${e} ${t.toFixed(3)} ${n.toFixed(3)} ${s.toFixed(3)})`:`rgb(${Math.round(t*255)},${Math.round(n*255)},${Math.round(s*255)})`}offsetHSL(e,t,n){return this.getHSL(xi),this.setHSL(xi.h+e,xi.s+t,xi.l+n)}add(e){return this.r+=e.r,this.g+=e.g,this.b+=e.b,this}addColors(e,t){return this.r=e.r+t.r,this.g=e.g+t.g,this.b=e.b+t.b,this}addScalar(e){return this.r+=e,this.g+=e,this.b+=e,this}sub(e){return this.r=Math.max(0,this.r-e.r),this.g=Math.max(0,this.g-e.g),this.b=Math.max(0,this.b-e.b),this}multiply(e){return this.r*=e.r,this.g*=e.g,this.b*=e.b,this}multiplyScalar(e){return this.r*=e,this.g*=e,this.b*=e,this}lerp(e,t){return this.r+=(e.r-this.r)*t,this.g+=(e.g-this.g)*t,this.b+=(e.b-this.b)*t,this}lerpColors(e,t,n){return this.r=e.r+(t.r-e.r)*n,this.g=e.g+(t.g-e.g)*n,this.b=e.b+(t.b-e.b)*n,this}lerpHSL(e,t){this.getHSL(xi),e.getHSL(to);let n=kr(xi.h,to.h,t),s=kr(xi.s,to.s,t),r=kr(xi.l,to.l,t);return this.setHSL(n,s,r),this}setFromVector3(e){return this.r=e.x,this.g=e.y,this.b=e.z,this}applyMatrix3(e){let t=this.r,n=this.g,s=this.b,r=e.elements;return this.r=r[0]*t+r[3]*n+r[6]*s,this.g=r[1]*t+r[4]*n+r[7]*s,this.b=r[2]*t+r[5]*n+r[8]*s,this}equals(e){return e.r===this.r&&e.g===this.g&&e.b===this.b}fromArray(e,t=0){return this.r=e[t],this.g=e[t+1],this.b=e[t+2],this}toArray(e=[],t=0){return e[t]=this.r,e[t+1]=this.g,e[t+2]=this.b,e}fromBufferAttribute(e,t){return this.r=e.getX(t),this.g=e.getY(t),this.b=e.getZ(t),this}toJSON(){return this.getHex()}*[Symbol.iterator](){yield this.r,yield this.g,yield this.b}},Vt=new me;me.NAMES=Qm;var sv=0,Ut=class extends En{constructor(){super(),this.isMaterial=!0,Object.defineProperty(this,"id",{value:sv++}),this.uuid=un(),this.name="",this.type="Material",this.blending=$i,this.side=oi,this.vertexColors=!1,this.opacity=1,this.transparent=!1,this.alphaHash=!1,this.blendSrc=Ho,this.blendDst=Go,this.blendEquation=Si,this.blendSrcAlpha=null,this.blendDstAlpha=null,this.blendEquationAlpha=null,this.blendColor=new me(0,0,0),this.blendAlpha=0,this.depthFunc=ts,this.depthTest=!0,this.depthWrite=!0,this.stencilWriteMask=255,this.stencilFunc=lu,this.stencilRef=0,this.stencilFuncMask=255,this.stencilFail=qi,this.stencilZFail=qi,this.stencilZPass=qi,this.stencilWrite=!1,this.clippingPlanes=null,this.clipIntersection=!1,this.clipShadows=!1,this.shadowSide=null,this.colorWrite=!0,this.precision=null,this.polygonOffset=!1,this.polygonOffsetFactor=0,this.polygonOffsetUnits=0,this.dithering=!1,this.alphaToCoverage=!1,this.premultipliedAlpha=!1,this.forceSinglePass=!1,this.visible=!0,this.toneMapped=!0,this.userData={},this.version=0,this._alphaTest=0}get alphaTest(){return this._alphaTest}set alphaTest(e){this._alphaTest>0!=e>0&&this.version++,this._alphaTest=e}onBeforeRender(){}onBeforeCompile(){}customProgramCacheKey(){return this.onBeforeCompile.toString()}setValues(e){if(e!==void 0)for(let t in e){let n=e[t];if(n===void 0){console.warn(`THREE.Material: parameter '${t}' has value of undefined.`);continue}let s=this[t];if(s===void 0){console.warn(`THREE.Material: '${t}' is not a property of THREE.${this.type}.`);continue}s&&s.isColor?s.set(n):s&&s.isVector3&&n&&n.isVector3?s.copy(n):this[t]=n}}toJSON(e){let t=e===void 0||typeof e=="string";t&&(e={textures:{},images:{}});let n={metadata:{version:4.6,type:"Material",generator:"Material.toJSON"}};n.uuid=this.uuid,n.type=this.type,this.name!==""&&(n.name=this.name),this.color&&this.color.isColor&&(n.color=this.color.getHex()),this.roughness!==void 0&&(n.roughness=this.roughness),this.metalness!==void 0&&(n.metalness=this.metalness),this.sheen!==void 0&&(n.sheen=this.sheen),this.sheenColor&&this.sheenColor.isColor&&(n.sheenColor=this.sheenColor.getHex()),this.sheenRoughness!==void 0&&(n.sheenRoughness=this.sheenRoughness),this.emissive&&this.emissive.isColor&&(n.emissive=this.emissive.getHex()),this.emissiveIntensity!==void 0&&this.emissiveIntensity!==1&&(n.emissiveIntensity=this.emissiveIntensity),this.specular&&this.specular.isColor&&(n.specular=this.specular.getHex()),this.specularIntensity!==void 0&&(n.specularIntensity=this.specularIntensity),this.specularColor&&this.specularColor.isColor&&(n.specularColor=this.specularColor.getHex()),this.shininess!==void 0&&(n.shininess=this.shininess),this.clearcoat!==void 0&&(n.clearcoat=this.clearcoat),this.clearcoatRoughness!==void 0&&(n.clearcoatRoughness=this.clearcoatRoughness),this.clearcoatMap&&this.clearcoatMap.isTexture&&(n.clearcoatMap=this.clearcoatMap.toJSON(e).uuid),this.clearcoatRoughnessMap&&this.clearcoatRoughnessMap.isTexture&&(n.clearcoatRoughnessMap=this.clearcoatRoughnessMap.toJSON(e).uuid),this.clearcoatNormalMap&&this.clearcoatNormalMap.isTexture&&(n.clearcoatNormalMap=this.clearcoatNormalMap.toJSON(e).uuid,n.clearcoatNormalScale=this.clearcoatNormalScale.toArray()),this.dispersion!==void 0&&(n.dispersion=this.dispersion),this.iridescence!==void 0&&(n.iridescence=this.iridescence),this.iridescenceIOR!==void 0&&(n.iridescenceIOR=this.iridescenceIOR),this.iridescenceThicknessRange!==void 0&&(n.iridescenceThicknessRange=this.iridescenceThicknessRange),this.iridescenceMap&&this.iridescenceMap.isTexture&&(n.iridescenceMap=this.iridescenceMap.toJSON(e).uuid),this.iridescenceThicknessMap&&this.iridescenceThicknessMap.isTexture&&(n.iridescenceThicknessMap=this.iridescenceThicknessMap.toJSON(e).uuid),this.anisotropy!==void 0&&(n.anisotropy=this.anisotropy),this.anisotropyRotation!==void 0&&(n.anisotropyRotation=this.anisotropyRotation),this.anisotropyMap&&this.anisotropyMap.isTexture&&(n.anisotropyMap=this.anisotropyMap.toJSON(e).uuid),this.map&&this.map.isTexture&&(n.map=this.map.toJSON(e).uuid),this.matcap&&this.matcap.isTexture&&(n.matcap=this.matcap.toJSON(e).uuid),this.alphaMap&&this.alphaMap.isTexture&&(n.alphaMap=this.alphaMap.toJSON(e).uuid),this.lightMap&&this.lightMap.isTexture&&(n.lightMap=this.lightMap.toJSON(e).uuid,n.lightMapIntensity=this.lightMapIntensity),this.aoMap&&this.aoMap.isTexture&&(n.aoMap=this.aoMap.toJSON(e).uuid,n.aoMapIntensity=this.aoMapIntensity),this.bumpMap&&this.bumpMap.isTexture&&(n.bumpMap=this.bumpMap.toJSON(e).uuid,n.bumpScale=this.bumpScale),this.normalMap&&this.normalMap.isTexture&&(n.normalMap=this.normalMap.toJSON(e).uuid,n.normalMapType=this.normalMapType,n.normalScale=this.normalScale.toArray()),this.displacementMap&&this.displacementMap.isTexture&&(n.displacementMap=this.displacementMap.toJSON(e).uuid,n.displacementScale=this.displacementScale,n.displacementBias=this.displacementBias),this.roughnessMap&&this.roughnessMap.isTexture&&(n.roughnessMap=this.roughnessMap.toJSON(e).uuid),this.metalnessMap&&this.metalnessMap.isTexture&&(n.metalnessMap=this.metalnessMap.toJSON(e).uuid),this.emissiveMap&&this.emissiveMap.isTexture&&(n.emissiveMap=this.emissiveMap.toJSON(e).uuid),this.specularMap&&this.specularMap.isTexture&&(n.specularMap=this.specularMap.toJSON(e).uuid),this.specularIntensityMap&&this.specularIntensityMap.isTexture&&(n.specularIntensityMap=this.specularIntensityMap.toJSON(e).uuid),this.specularColorMap&&this.specularColorMap.isTexture&&(n.specularColorMap=this.specularColorMap.toJSON(e).uuid),this.envMap&&this.envMap.isTexture&&(n.envMap=this.envMap.toJSON(e).uuid,this.combine!==void 0&&(n.combine=this.combine)),this.envMapRotation!==void 0&&(n.envMapRotation=this.envMapRotation.toArray()),this.envMapIntensity!==void 0&&(n.envMapIntensity=this.envMapIntensity),this.reflectivity!==void 0&&(n.reflectivity=this.reflectivity),this.refractionRatio!==void 0&&(n.refractionRatio=this.refractionRatio),this.gradientMap&&this.gradientMap.isTexture&&(n.gradientMap=this.gradientMap.toJSON(e).uuid),this.transmission!==void 0&&(n.transmission=this.transmission),this.transmissionMap&&this.transmissionMap.isTexture&&(n.transmissionMap=this.transmissionMap.toJSON(e).uuid),this.thickness!==void 0&&(n.thickness=this.thickness),this.thicknessMap&&this.thicknessMap.isTexture&&(n.thicknessMap=this.thicknessMap.toJSON(e).uuid),this.attenuationDistance!==void 0&&this.attenuationDistance!==1/0&&(n.attenuationDistance=this.attenuationDistance),this.attenuationColor!==void 0&&(n.attenuationColor=this.attenuationColor.getHex()),this.size!==void 0&&(n.size=this.size),this.shadowSide!==null&&(n.shadowSide=this.shadowSide),this.sizeAttenuation!==void 0&&(n.sizeAttenuation=this.sizeAttenuation),this.blending!==$i&&(n.blending=this.blending),this.side!==oi&&(n.side=this.side),this.vertexColors===!0&&(n.vertexColors=!0),this.opacity<1&&(n.opacity=this.opacity),this.transparent===!0&&(n.transparent=!0),this.blendSrc!==Ho&&(n.blendSrc=this.blendSrc),this.blendDst!==Go&&(n.blendDst=this.blendDst),this.blendEquation!==Si&&(n.blendEquation=this.blendEquation),this.blendSrcAlpha!==null&&(n.blendSrcAlpha=this.blendSrcAlpha),this.blendDstAlpha!==null&&(n.blendDstAlpha=this.blendDstAlpha),this.blendEquationAlpha!==null&&(n.blendEquationAlpha=this.blendEquationAlpha),this.blendColor&&this.blendColor.isColor&&(n.blendColor=this.blendColor.getHex()),this.blendAlpha!==0&&(n.blendAlpha=this.blendAlpha),this.depthFunc!==ts&&(n.depthFunc=this.depthFunc),this.depthTest===!1&&(n.depthTest=this.depthTest),this.depthWrite===!1&&(n.depthWrite=this.depthWrite),this.colorWrite===!1&&(n.colorWrite=this.colorWrite),this.stencilWriteMask!==255&&(n.stencilWriteMask=this.stencilWriteMask),this.stencilFunc!==lu&&(n.stencilFunc=this.stencilFunc),this.stencilRef!==0&&(n.stencilRef=this.stencilRef),this.stencilFuncMask!==255&&(n.stencilFuncMask=this.stencilFuncMask),this.stencilFail!==qi&&(n.stencilFail=this.stencilFail),this.stencilZFail!==qi&&(n.stencilZFail=this.stencilZFail),this.stencilZPass!==qi&&(n.stencilZPass=this.stencilZPass),this.stencilWrite===!0&&(n.stencilWrite=this.stencilWrite),this.rotation!==void 0&&this.rotation!==0&&(n.rotation=this.rotation),this.polygonOffset===!0&&(n.polygonOffset=!0),this.polygonOffsetFactor!==0&&(n.polygonOffsetFactor=this.polygonOffsetFactor),this.polygonOffsetUnits!==0&&(n.polygonOffsetUnits=this.polygonOffsetUnits),this.linewidth!==void 0&&this.linewidth!==1&&(n.linewidth=this.linewidth),this.dashSize!==void 0&&(n.dashSize=this.dashSize),this.gapSize!==void 0&&(n.gapSize=this.gapSize),this.scale!==void 0&&(n.scale=this.scale),this.dithering===!0&&(n.dithering=!0),this.alphaTest>0&&(n.alphaTest=this.alphaTest),this.alphaHash===!0&&(n.alphaHash=!0),this.alphaToCoverage===!0&&(n.alphaToCoverage=!0),this.premultipliedAlpha===!0&&(n.premultipliedAlpha=!0),this.forceSinglePass===!0&&(n.forceSinglePass=!0),this.wireframe===!0&&(n.wireframe=!0),this.wireframeLinewidth>1&&(n.wireframeLinewidth=this.wireframeLinewidth),this.wireframeLinecap!=="round"&&(n.wireframeLinecap=this.wireframeLinecap),this.wireframeLinejoin!=="round"&&(n.wireframeLinejoin=this.wireframeLinejoin),this.flatShading===!0&&(n.flatShading=!0),this.visible===!1&&(n.visible=!1),this.toneMapped===!1&&(n.toneMapped=!1),this.fog===!1&&(n.fog=!1),Object.keys(this.userData).length>0&&(n.userData=this.userData);function s(r){let a=[];for(let o in r){let l=r[o];delete l.metadata,a.push(l)}return a}if(t){let r=s(e.textures),a=s(e.images);r.length>0&&(n.textures=r),a.length>0&&(n.images=a)}return n}clone(){return new this.constructor().copy(this)}copy(e){this.name=e.name,this.blending=e.blending,this.side=e.side,this.vertexColors=e.vertexColors,this.opacity=e.opacity,this.transparent=e.transparent,this.blendSrc=e.blendSrc,this.blendDst=e.blendDst,this.blendEquation=e.blendEquation,this.blendSrcAlpha=e.blendSrcAlpha,this.blendDstAlpha=e.blendDstAlpha,this.blendEquationAlpha=e.blendEquationAlpha,this.blendColor.copy(e.blendColor),this.blendAlpha=e.blendAlpha,this.depthFunc=e.depthFunc,this.depthTest=e.depthTest,this.depthWrite=e.depthWrite,this.stencilWriteMask=e.stencilWriteMask,this.stencilFunc=e.stencilFunc,this.stencilRef=e.stencilRef,this.stencilFuncMask=e.stencilFuncMask,this.stencilFail=e.stencilFail,this.stencilZFail=e.stencilZFail,this.stencilZPass=e.stencilZPass,this.stencilWrite=e.stencilWrite;let t=e.clippingPlanes,n=null;if(t!==null){let s=t.length;n=new Array(s);for(let r=0;r!==s;++r)n[r]=t[r].clone()}return this.clippingPlanes=n,this.clipIntersection=e.clipIntersection,this.clipShadows=e.clipShadows,this.shadowSide=e.shadowSide,this.colorWrite=e.colorWrite,this.precision=e.precision,this.polygonOffset=e.polygonOffset,this.polygonOffsetFactor=e.polygonOffsetFactor,this.polygonOffsetUnits=e.polygonOffsetUnits,this.dithering=e.dithering,this.alphaTest=e.alphaTest,this.alphaHash=e.alphaHash,this.alphaToCoverage=e.alphaToCoverage,this.premultipliedAlpha=e.premultipliedAlpha,this.forceSinglePass=e.forceSinglePass,this.visible=e.visible,this.toneMapped=e.toneMapped,this.userData=JSON.parse(JSON.stringify(e.userData)),this}dispose(){this.dispatchEvent({type:"dispose"})}set needsUpdate(e){e===!0&&this.version++}onBuild(){console.warn("Material: onBuild() has been removed.")}},dn=class extends Ut{constructor(e){super(),this.isMeshBasicMaterial=!0,this.type="MeshBasicMaterial",this.color=new me(16777215),this.map=null,this.lightMap=null,this.lightMapIntensity=1,this.aoMap=null,this.aoMapIntensity=1,this.specularMap=null,this.alphaMap=null,this.envMap=null,this.envMapRotation=new fn,this.combine=Pa,this.reflectivity=1,this.refractionRatio=.98,this.wireframe=!1,this.wireframeLinewidth=1,this.wireframeLinecap="round",this.wireframeLinejoin="round",this.fog=!0,this.setValues(e)}copy(e){return super.copy(e),this.color.copy(e.color),this.map=e.map,this.lightMap=e.lightMap,this.lightMapIntensity=e.lightMapIntensity,this.aoMap=e.aoMap,this.aoMapIntensity=e.aoMapIntensity,this.specularMap=e.specularMap,this.alphaMap=e.alphaMap,this.envMap=e.envMap,this.envMapRotation.copy(e.envMapRotation),this.combine=e.combine,this.reflectivity=e.reflectivity,this.refractionRatio=e.refractionRatio,this.wireframe=e.wireframe,this.wireframeLinewidth=e.wireframeLinewidth,this.wireframeLinecap=e.wireframeLinecap,this.wireframeLinejoin=e.wireframeLinejoin,this.fog=e.fog,this}},ni=rv();function rv(){let i=new ArrayBuffer(4),e=new Float32Array(i),t=new Uint32Array(i),n=new Uint32Array(512),s=new Uint32Array(512);for(let l=0;l<256;++l){let c=l-127;c<-27?(n[l]=0,n[l|256]=32768,s[l]=24,s[l|256]=24):c<-14?(n[l]=1024>>-c-14,n[l|256]=1024>>-c-14|32768,s[l]=-c-1,s[l|256]=-c-1):c<=15?(n[l]=c+15<<10,n[l|256]=c+15<<10|32768,s[l]=13,s[l|256]=13):c<128?(n[l]=31744,n[l|256]=64512,s[l]=24,s[l|256]=24):(n[l]=31744,n[l|256]=64512,s[l]=13,s[l|256]=13)}let r=new Uint32Array(2048),a=new Uint32Array(64),o=new Uint32Array(64);for(let l=1;l<1024;++l){let c=l<<13,h=0;for(;!(c&8388608);)c<<=1,h-=8388608;c&=-8388609,h+=947912704,r[l]=c|h}for(let l=1024;l<2048;++l)r[l]=939524096+(l-1024<<13);for(let l=1;l<31;++l)a[l]=l<<23;a[31]=1199570944,a[32]=2147483648;for(let l=33;l<63;++l)a[l]=2147483648+(l-32<<23);a[63]=3347054592;for(let l=1;l<64;++l)l!==32&&(o[l]=1024);return{floatView:e,uint32View:t,baseTable:n,shiftTable:s,mantissaTable:r,exponentTable:a,offsetTable:o}}function tn(i){Math.abs(i)>65504&&console.warn("THREE.DataUtils.toHalfFloat(): Value out of range."),i=xt(i,-65504,65504),ni.floatView[0]=i;let e=ni.uint32View[0],t=e>>23&511;return ni.baseTable[t]+((e&8388607)>>ni.shiftTable[t])}function Pr(i){let e=i>>10;return ni.uint32View[0]=ni.mantissaTable[ni.offsetTable[e]+(i&1023)]+ni.exponentTable[e],ni.floatView[0]}var av={toHalfFloat:tn,fromHalfFloat:Pr},Et=new R,no=new K,ot=class{constructor(e,t,n=!1){if(Array.isArray(e))throw new TypeError("THREE.BufferAttribute: array should be a Typed Array.");this.isBufferAttribute=!0,this.name="",this.array=e,this.itemSize=t,this.count=e!==void 0?e.length/t:0,this.normalized=n,this.usage=jr,this.updateRanges=[],this.gpuType=nn,this.version=0}onUploadCallback(){}set needsUpdate(e){e===!0&&this.version++}setUsage(e){return this.usage=e,this}addUpdateRange(e,t){this.updateRanges.push({start:e,count:t})}clearUpdateRanges(){this.updateRanges.length=0}copy(e){return this.name=e.name,this.array=new e.array.constructor(e.array),this.itemSize=e.itemSize,this.count=e.count,this.normalized=e.normalized,this.usage=e.usage,this.gpuType=e.gpuType,this}copyAt(e,t,n){e*=this.itemSize,n*=t.itemSize;for(let s=0,r=this.itemSize;s<r;s++)this.array[e+s]=t.array[n+s];return this}copyArray(e){return this.array.set(e),this}applyMatrix3(e){if(this.itemSize===2)for(let t=0,n=this.count;t<n;t++)no.fromBufferAttribute(this,t),no.applyMatrix3(e),this.setXY(t,no.x,no.y);else if(this.itemSize===3)for(let t=0,n=this.count;t<n;t++)Et.fromBufferAttribute(this,t),Et.applyMatrix3(e),this.setXYZ(t,Et.x,Et.y,Et.z);return this}applyMatrix4(e){for(let t=0,n=this.count;t<n;t++)Et.fromBufferAttribute(this,t),Et.applyMatrix4(e),this.setXYZ(t,Et.x,Et.y,Et.z);return this}applyNormalMatrix(e){for(let t=0,n=this.count;t<n;t++)Et.fromBufferAttribute(this,t),Et.applyNormalMatrix(e),this.setXYZ(t,Et.x,Et.y,Et.z);return this}transformDirection(e){for(let t=0,n=this.count;t<n;t++)Et.fromBufferAttribute(this,t),Et.transformDirection(e),this.setXYZ(t,Et.x,Et.y,Et.z);return this}set(e,t=0){return this.array.set(e,t),this}getComponent(e,t){let n=this.array[e*this.itemSize+t];return this.normalized&&(n=Qt(n,this.array)),n}setComponent(e,t,n){return this.normalized&&(n=qe(n,this.array)),this.array[e*this.itemSize+t]=n,this}getX(e){let t=this.array[e*this.itemSize];return this.normalized&&(t=Qt(t,this.array)),t}setX(e,t){return this.normalized&&(t=qe(t,this.array)),this.array[e*this.itemSize]=t,this}getY(e){let t=this.array[e*this.itemSize+1];return this.normalized&&(t=Qt(t,this.array)),t}setY(e,t){return this.normalized&&(t=qe(t,this.array)),this.array[e*this.itemSize+1]=t,this}getZ(e){let t=this.array[e*this.itemSize+2];return this.normalized&&(t=Qt(t,this.array)),t}setZ(e,t){return this.normalized&&(t=qe(t,this.array)),this.array[e*this.itemSize+2]=t,this}getW(e){let t=this.array[e*this.itemSize+3];return this.normalized&&(t=Qt(t,this.array)),t}setW(e,t){return this.normalized&&(t=qe(t,this.array)),this.array[e*this.itemSize+3]=t,this}setXY(e,t,n){return e*=this.itemSize,this.normalized&&(t=qe(t,this.array),n=qe(n,this.array)),this.array[e+0]=t,this.array[e+1]=n,this}setXYZ(e,t,n,s){return e*=this.itemSize,this.normalized&&(t=qe(t,this.array),n=qe(n,this.array),s=qe(s,this.array)),this.array[e+0]=t,this.array[e+1]=n,this.array[e+2]=s,this}setXYZW(e,t,n,s,r){return e*=this.itemSize,this.normalized&&(t=qe(t,this.array),n=qe(n,this.array),s=qe(s,this.array),r=qe(r,this.array)),this.array[e+0]=t,this.array[e+1]=n,this.array[e+2]=s,this.array[e+3]=r,this}onUpload(e){return this.onUploadCallback=e,this}clone(){return new this.constructor(this.array,this.itemSize).copy(this)}toJSON(){let e={itemSize:this.itemSize,type:this.array.constructor.name,array:Array.from(this.array),normalized:this.normalized};return this.name!==""&&(e.name=this.name),this.usage!==jr&&(e.usage=this.usage),e}},fu=class extends ot{constructor(e,t,n){super(new Int8Array(e),t,n)}},du=class extends ot{constructor(e,t,n){super(new Uint8Array(e),t,n)}},pu=class extends ot{constructor(e,t,n){super(new Uint8ClampedArray(e),t,n)}},mu=class extends ot{constructor(e,t,n){super(new Int16Array(e),t,n)}},ia=class extends ot{constructor(e,t,n){super(new Uint16Array(e),t,n)}},gu=class extends ot{constructor(e,t,n){super(new Int32Array(e),t,n)}},sa=class extends ot{constructor(e,t,n){super(new Uint32Array(e),t,n)}},vu=class extends ot{constructor(e,t,n){super(new Uint16Array(e),t,n),this.isFloat16BufferAttribute=!0}getX(e){let t=Pr(this.array[e*this.itemSize]);return this.normalized&&(t=Qt(t,this.array)),t}setX(e,t){return this.normalized&&(t=qe(t,this.array)),this.array[e*this.itemSize]=tn(t),this}getY(e){let t=Pr(this.array[e*this.itemSize+1]);return this.normalized&&(t=Qt(t,this.array)),t}setY(e,t){return this.normalized&&(t=qe(t,this.array)),this.array[e*this.itemSize+1]=tn(t),this}getZ(e){let t=Pr(this.array[e*this.itemSize+2]);return this.normalized&&(t=Qt(t,this.array)),t}setZ(e,t){return this.normalized&&(t=qe(t,this.array)),this.array[e*this.itemSize+2]=tn(t),this}getW(e){let t=Pr(this.array[e*this.itemSize+3]);return this.normalized&&(t=Qt(t,this.array)),t}setW(e,t){return this.normalized&&(t=qe(t,this.array)),this.array[e*this.itemSize+3]=tn(t),this}setXY(e,t,n){return e*=this.itemSize,this.normalized&&(t=qe(t,this.array),n=qe(n,this.array)),this.array[e+0]=tn(t),this.array[e+1]=tn(n),this}setXYZ(e,t,n,s){return e*=this.itemSize,this.normalized&&(t=qe(t,this.array),n=qe(n,this.array),s=qe(s,this.array)),this.array[e+0]=tn(t),this.array[e+1]=tn(n),this.array[e+2]=tn(s),this}setXYZW(e,t,n,s,r){return e*=this.itemSize,this.normalized&&(t=qe(t,this.array),n=qe(n,this.array),s=qe(s,this.array),r=qe(r,this.array)),this.array[e+0]=tn(t),this.array[e+1]=tn(n),this.array[e+2]=tn(s),this.array[e+3]=tn(r),this}},we=class extends ot{constructor(e,t,n){super(new Float32Array(e),t,n)}},ov=0,Mn=new Oe,Dh=new st,Ls=new R,ln=new Ot,Sr=new Ot,It=new R,Qe=class i extends En{constructor(){super(),this.isBufferGeometry=!0,Object.defineProperty(this,"id",{value:ov++}),this.uuid=un(),this.name="",this.type="BufferGeometry",this.index=null,this.attributes={},this.morphAttributes={},this.morphTargetsRelative=!1,this.groups=[],this.boundingBox=null,this.boundingSphere=null,this.drawRange={start:0,count:1/0},this.userData={}}getIndex(){return this.index}setIndex(e){return Array.isArray(e)?this.index=new(qm(e)?sa:ia)(e,1):this.index=e,this}getAttribute(e){return this.attributes[e]}setAttribute(e,t){return this.attributes[e]=t,this}deleteAttribute(e){return delete this.attributes[e],this}hasAttribute(e){return this.attributes[e]!==void 0}addGroup(e,t,n=0){this.groups.push({start:e,count:t,materialIndex:n})}clearGroups(){this.groups=[]}setDrawRange(e,t){this.drawRange.start=e,this.drawRange.count=t}applyMatrix4(e){let t=this.attributes.position;t!==void 0&&(t.applyMatrix4(e),t.needsUpdate=!0);let n=this.attributes.normal;if(n!==void 0){let r=new Xe().getNormalMatrix(e);n.applyNormalMatrix(r),n.needsUpdate=!0}let s=this.attributes.tangent;return s!==void 0&&(s.transformDirection(e),s.needsUpdate=!0),this.boundingBox!==null&&this.computeBoundingBox(),this.boundingSphere!==null&&this.computeBoundingSphere(),this}applyQuaternion(e){return Mn.makeRotationFromQuaternion(e),this.applyMatrix4(Mn),this}rotateX(e){return Mn.makeRotationX(e),this.applyMatrix4(Mn),this}rotateY(e){return Mn.makeRotationY(e),this.applyMatrix4(Mn),this}rotateZ(e){return Mn.makeRotationZ(e),this.applyMatrix4(Mn),this}translate(e,t,n){return Mn.makeTranslation(e,t,n),this.applyMatrix4(Mn),this}scale(e,t,n){return Mn.makeScale(e,t,n),this.applyMatrix4(Mn),this}lookAt(e){return Dh.lookAt(e),Dh.updateMatrix(),this.applyMatrix4(Dh.matrix),this}center(){return this.computeBoundingBox(),this.boundingBox.getCenter(Ls).negate(),this.translate(Ls.x,Ls.y,Ls.z),this}setFromPoints(e){let t=[];for(let n=0,s=e.length;n<s;n++){let r=e[n];t.push(r.x,r.y,r.z||0)}return this.setAttribute("position",new we(t,3)),this}computeBoundingBox(){this.boundingBox===null&&(this.boundingBox=new Ot);let e=this.attributes.position,t=this.morphAttributes.position;if(e&&e.isGLBufferAttribute){console.error("THREE.BufferGeometry.computeBoundingBox(): GLBufferAttribute requires a manual bounding box.",this),this.boundingBox.set(new R(-1/0,-1/0,-1/0),new R(1/0,1/0,1/0));return}if(e!==void 0){if(this.boundingBox.setFromBufferAttribute(e),t)for(let n=0,s=t.length;n<s;n++){let r=t[n];ln.setFromBufferAttribute(r),this.morphTargetsRelative?(It.addVectors(this.boundingBox.min,ln.min),this.boundingBox.expandByPoint(It),It.addVectors(this.boundingBox.max,ln.max),this.boundingBox.expandByPoint(It)):(this.boundingBox.expandByPoint(ln.min),this.boundingBox.expandByPoint(ln.max))}}else this.boundingBox.makeEmpty();(isNaN(this.boundingBox.min.x)||isNaN(this.boundingBox.min.y)||isNaN(this.boundingBox.min.z))&&console.error('THREE.BufferGeometry.computeBoundingBox(): Computed min/max have NaN values. The "position" attribute is likely to have NaN values.',this)}computeBoundingSphere(){this.boundingSphere===null&&(this.boundingSphere=new Dt);let e=this.attributes.position,t=this.morphAttributes.position;if(e&&e.isGLBufferAttribute){console.error("THREE.BufferGeometry.computeBoundingSphere(): GLBufferAttribute requires a manual bounding sphere.",this),this.boundingSphere.set(new R,1/0);return}if(e){let n=this.boundingSphere.center;if(ln.setFromBufferAttribute(e),t)for(let r=0,a=t.length;r<a;r++){let o=t[r];Sr.setFromBufferAttribute(o),this.morphTargetsRelative?(It.addVectors(ln.min,Sr.min),ln.expandByPoint(It),It.addVectors(ln.max,Sr.max),ln.expandByPoint(It)):(ln.expandByPoint(Sr.min),ln.expandByPoint(Sr.max))}ln.getCenter(n);let s=0;for(let r=0,a=e.count;r<a;r++)It.fromBufferAttribute(e,r),s=Math.max(s,n.distanceToSquared(It));if(t)for(let r=0,a=t.length;r<a;r++){let o=t[r],l=this.morphTargetsRelative;for(let c=0,h=o.count;c<h;c++)It.fromBufferAttribute(o,c),l&&(Ls.fromBufferAttribute(e,c),It.add(Ls)),s=Math.max(s,n.distanceToSquared(It))}this.boundingSphere.radius=Math.sqrt(s),isNaN(this.boundingSphere.radius)&&console.error('THREE.BufferGeometry.computeBoundingSphere(): Computed radius is NaN. The "position" attribute is likely to have NaN values.',this)}}computeTangents(){let e=this.index,t=this.attributes;if(e===null||t.position===void 0||t.normal===void 0||t.uv===void 0){console.error("THREE.BufferGeometry: .computeTangents() failed. Missing required attributes (index, position, normal or uv)");return}let n=t.position,s=t.normal,r=t.uv;this.hasAttribute("tangent")===!1&&this.setAttribute("tangent",new ot(new Float32Array(4*n.count),4));let a=this.getAttribute("tangent"),o=[],l=[];for(let L=0;L<n.count;L++)o[L]=new R,l[L]=new R;let c=new R,h=new R,f=new R,u=new K,d=new K,m=new K,v=new R,p=new R;function g(L,k,A){c.fromBufferAttribute(n,L),h.fromBufferAttribute(n,k),f.fromBufferAttribute(n,A),u.fromBufferAttribute(r,L),d.fromBufferAttribute(r,k),m.fromBufferAttribute(r,A),h.sub(c),f.sub(c),d.sub(u),m.sub(u);let S=1/(d.x*m.y-m.x*d.y);isFinite(S)&&(v.copy(h).multiplyScalar(m.y).addScaledVector(f,-d.y).multiplyScalar(S),p.copy(f).multiplyScalar(d.x).addScaledVector(h,-m.x).multiplyScalar(S),o[L].add(v),o[k].add(v),o[A].add(v),l[L].add(p),l[k].add(p),l[A].add(p))}let x=this.groups;x.length===0&&(x=[{start:0,count:e.count}]);for(let L=0,k=x.length;L<k;++L){let A=x[L],S=A.start,F=A.count;for(let z=S,W=S+F;z<W;z+=3)g(e.getX(z+0),e.getX(z+1),e.getX(z+2))}let _=new R,y=new R,P=new R,w=new R;function b(L){P.fromBufferAttribute(s,L),w.copy(P);let k=o[L];_.copy(k),_.sub(P.multiplyScalar(P.dot(k))).normalize(),y.crossVectors(w,k);let S=y.dot(l[L])<0?-1:1;a.setXYZW(L,_.x,_.y,_.z,S)}for(let L=0,k=x.length;L<k;++L){let A=x[L],S=A.start,F=A.count;for(let z=S,W=S+F;z<W;z+=3)b(e.getX(z+0)),b(e.getX(z+1)),b(e.getX(z+2))}}computeVertexNormals(){let e=this.index,t=this.getAttribute("position");if(t!==void 0){let n=this.getAttribute("normal");if(n===void 0)n=new ot(new Float32Array(t.count*3),3),this.setAttribute("normal",n);else for(let u=0,d=n.count;u<d;u++)n.setXYZ(u,0,0,0);let s=new R,r=new R,a=new R,o=new R,l=new R,c=new R,h=new R,f=new R;if(e)for(let u=0,d=e.count;u<d;u+=3){let m=e.getX(u+0),v=e.getX(u+1),p=e.getX(u+2);s.fromBufferAttribute(t,m),r.fromBufferAttribute(t,v),a.fromBufferAttribute(t,p),h.subVectors(a,r),f.subVectors(s,r),h.cross(f),o.fromBufferAttribute(n,m),l.fromBufferAttribute(n,v),c.fromBufferAttribute(n,p),o.add(h),l.add(h),c.add(h),n.setXYZ(m,o.x,o.y,o.z),n.setXYZ(v,l.x,l.y,l.z),n.setXYZ(p,c.x,c.y,c.z)}else for(let u=0,d=t.count;u<d;u+=3)s.fromBufferAttribute(t,u+0),r.fromBufferAttribute(t,u+1),a.fromBufferAttribute(t,u+2),h.subVectors(a,r),f.subVectors(s,r),h.cross(f),n.setXYZ(u+0,h.x,h.y,h.z),n.setXYZ(u+1,h.x,h.y,h.z),n.setXYZ(u+2,h.x,h.y,h.z);this.normalizeNormals(),n.needsUpdate=!0}}normalizeNormals(){let e=this.attributes.normal;for(let t=0,n=e.count;t<n;t++)It.fromBufferAttribute(e,t),It.normalize(),e.setXYZ(t,It.x,It.y,It.z)}toNonIndexed(){function e(o,l){let c=o.array,h=o.itemSize,f=o.normalized,u=new c.constructor(l.length*h),d=0,m=0;for(let v=0,p=l.length;v<p;v++){o.isInterleavedBufferAttribute?d=l[v]*o.data.stride+o.offset:d=l[v]*h;for(let g=0;g<h;g++)u[m++]=c[d++]}return new ot(u,h,f)}if(this.index===null)return console.warn("THREE.BufferGeometry.toNonIndexed(): BufferGeometry is already non-indexed."),this;let t=new i,n=this.index.array,s=this.attributes;for(let o in s){let l=s[o],c=e(l,n);t.setAttribute(o,c)}let r=this.morphAttributes;for(let o in r){let l=[],c=r[o];for(let h=0,f=c.length;h<f;h++){let u=c[h],d=e(u,n);l.push(d)}t.morphAttributes[o]=l}t.morphTargetsRelative=this.morphTargetsRelative;let a=this.groups;for(let o=0,l=a.length;o<l;o++){let c=a[o];t.addGroup(c.start,c.count,c.materialIndex)}return t}toJSON(){let e={metadata:{version:4.6,type:"BufferGeometry",generator:"BufferGeometry.toJSON"}};if(e.uuid=this.uuid,e.type=this.type,this.name!==""&&(e.name=this.name),Object.keys(this.userData).length>0&&(e.userData=this.userData),this.parameters!==void 0){let l=this.parameters;for(let c in l)l[c]!==void 0&&(e[c]=l[c]);return e}e.data={attributes:{}};let t=this.index;t!==null&&(e.data.index={type:t.array.constructor.name,array:Array.prototype.slice.call(t.array)});let n=this.attributes;for(let l in n){let c=n[l];e.data.attributes[l]=c.toJSON(e.data)}let s={},r=!1;for(let l in this.morphAttributes){let c=this.morphAttributes[l],h=[];for(let f=0,u=c.length;f<u;f++){let d=c[f];h.push(d.toJSON(e.data))}h.length>0&&(s[l]=h,r=!0)}r&&(e.data.morphAttributes=s,e.data.morphTargetsRelative=this.morphTargetsRelative);let a=this.groups;a.length>0&&(e.data.groups=JSON.parse(JSON.stringify(a)));let o=this.boundingSphere;return o!==null&&(e.data.boundingSphere={center:o.center.toArray(),radius:o.radius}),e}clone(){return new this.constructor().copy(this)}copy(e){this.index=null,this.attributes={},this.morphAttributes={},this.groups=[],this.boundingBox=null,this.boundingSphere=null;let t={};this.name=e.name;let n=e.index;n!==null&&this.setIndex(n.clone(t));let s=e.attributes;for(let c in s){let h=s[c];this.setAttribute(c,h.clone(t))}let r=e.morphAttributes;for(let c in r){let h=[],f=r[c];for(let u=0,d=f.length;u<d;u++)h.push(f[u].clone(t));this.morphAttributes[c]=h}this.morphTargetsRelative=e.morphTargetsRelative;let a=e.groups;for(let c=0,h=a.length;c<h;c++){let f=a[c];this.addGroup(f.start,f.count,f.materialIndex)}let o=e.boundingBox;o!==null&&(this.boundingBox=o.clone());let l=e.boundingSphere;return l!==null&&(this.boundingSphere=l.clone()),this.drawRange.start=e.drawRange.start,this.drawRange.count=e.drawRange.count,this.userData=e.userData,this}dispose(){this.dispatchEvent({type:"dispose"})}},Bd=new Oe,Oi=new Ei,io=new Dt,zd=new R,so=new R,ro=new R,ao=new R,Uh=new R,oo=new R,kd=new R,lo=new R,dt=class extends st{constructor(e=new Qe,t=new dn){super(),this.isMesh=!0,this.type="Mesh",this.geometry=e,this.material=t,this.updateMorphTargets()}copy(e,t){return super.copy(e,t),e.morphTargetInfluences!==void 0&&(this.morphTargetInfluences=e.morphTargetInfluences.slice()),e.morphTargetDictionary!==void 0&&(this.morphTargetDictionary=Object.assign({},e.morphTargetDictionary)),this.material=Array.isArray(e.material)?e.material.slice():e.material,this.geometry=e.geometry,this}updateMorphTargets(){let t=this.geometry.morphAttributes,n=Object.keys(t);if(n.length>0){let s=t[n[0]];if(s!==void 0){this.morphTargetInfluences=[],this.morphTargetDictionary={};for(let r=0,a=s.length;r<a;r++){let o=s[r].name||String(r);this.morphTargetInfluences.push(0),this.morphTargetDictionary[o]=r}}}}getVertexPosition(e,t){let n=this.geometry,s=n.attributes.position,r=n.morphAttributes.position,a=n.morphTargetsRelative;t.fromBufferAttribute(s,e);let o=this.morphTargetInfluences;if(r&&o){oo.set(0,0,0);for(let l=0,c=r.length;l<c;l++){let h=o[l],f=r[l];h!==0&&(Uh.fromBufferAttribute(f,e),a?oo.addScaledVector(Uh,h):oo.addScaledVector(Uh.sub(t),h))}t.add(oo)}return t}raycast(e,t){let n=this.geometry,s=this.material,r=this.matrixWorld;s!==void 0&&(n.boundingSphere===null&&n.computeBoundingSphere(),io.copy(n.boundingSphere),io.applyMatrix4(r),Oi.copy(e.ray).recast(e.near),!(io.containsPoint(Oi.origin)===!1&&(Oi.intersectSphere(io,zd)===null||Oi.origin.distanceToSquared(zd)>(e.far-e.near)**2))&&(Bd.copy(r).invert(),Oi.copy(e.ray).applyMatrix4(Bd),!(n.boundingBox!==null&&Oi.intersectsBox(n.boundingBox)===!1)&&this._computeIntersections(e,t,Oi)))}_computeIntersections(e,t,n){let s,r=this.geometry,a=this.material,o=r.index,l=r.attributes.position,c=r.attributes.uv,h=r.attributes.uv1,f=r.attributes.normal,u=r.groups,d=r.drawRange;if(o!==null)if(Array.isArray(a))for(let m=0,v=u.length;m<v;m++){let p=u[m],g=a[p.materialIndex],x=Math.max(p.start,d.start),_=Math.min(o.count,Math.min(p.start+p.count,d.start+d.count));for(let y=x,P=_;y<P;y+=3){let w=o.getX(y),b=o.getX(y+1),L=o.getX(y+2);s=co(this,g,e,n,c,h,f,w,b,L),s&&(s.faceIndex=Math.floor(y/3),s.face.materialIndex=p.materialIndex,t.push(s))}}else{let m=Math.max(0,d.start),v=Math.min(o.count,d.start+d.count);for(let p=m,g=v;p<g;p+=3){let x=o.getX(p),_=o.getX(p+1),y=o.getX(p+2);s=co(this,a,e,n,c,h,f,x,_,y),s&&(s.faceIndex=Math.floor(p/3),t.push(s))}}else if(l!==void 0)if(Array.isArray(a))for(let m=0,v=u.length;m<v;m++){let p=u[m],g=a[p.materialIndex],x=Math.max(p.start,d.start),_=Math.min(l.count,Math.min(p.start+p.count,d.start+d.count));for(let y=x,P=_;y<P;y+=3){let w=y,b=y+1,L=y+2;s=co(this,g,e,n,c,h,f,w,b,L),s&&(s.faceIndex=Math.floor(y/3),s.face.materialIndex=p.materialIndex,t.push(s))}}else{let m=Math.max(0,d.start),v=Math.min(l.count,d.start+d.count);for(let p=m,g=v;p<g;p+=3){let x=p,_=p+1,y=p+2;s=co(this,a,e,n,c,h,f,x,_,y),s&&(s.faceIndex=Math.floor(p/3),t.push(s))}}}};function lv(i,e,t,n,s,r,a,o){let l;if(e.side===Zt?l=n.intersectTriangle(a,r,s,!0,o):l=n.intersectTriangle(s,r,a,e.side===oi,o),l===null)return null;lo.copy(o),lo.applyMatrix4(i.matrixWorld);let c=t.ray.origin.distanceTo(lo);return c<t.near||c>t.far?null:{distance:c,point:lo.clone(),object:i}}function co(i,e,t,n,s,r,a,o,l,c){i.getVertexPosition(o,so),i.getVertexPosition(l,ro),i.getVertexPosition(c,ao);let h=lv(i,e,t,n,so,ro,ao,kd);if(h){let f=new R;Vn.getBarycoord(kd,so,ro,ao,f),s&&(h.uv=Vn.getInterpolatedAttribute(s,o,l,c,f,new K)),r&&(h.uv1=Vn.getInterpolatedAttribute(r,o,l,c,f,new K)),a&&(h.normal=Vn.getInterpolatedAttribute(a,o,l,c,f,new R),h.normal.dot(n.direction)>0&&h.normal.multiplyScalar(-1));let u={a:o,b:l,c,normal:new R,materialIndex:0};Vn.getNormal(so,ro,ao,u.normal),h.face=u,h.barycoord=f}return h}var ss=class i extends Qe{constructor(e=1,t=1,n=1,s=1,r=1,a=1){super(),this.type="BoxGeometry",this.parameters={width:e,height:t,depth:n,widthSegments:s,heightSegments:r,depthSegments:a};let o=this;s=Math.floor(s),r=Math.floor(r),a=Math.floor(a);let l=[],c=[],h=[],f=[],u=0,d=0;m("z","y","x",-1,-1,n,t,e,a,r,0),m("z","y","x",1,-1,n,t,-e,a,r,1),m("x","z","y",1,1,e,n,t,s,a,2),m("x","z","y",1,-1,e,n,-t,s,a,3),m("x","y","z",1,-1,e,t,n,s,r,4),m("x","y","z",-1,-1,e,t,-n,s,r,5),this.setIndex(l),this.setAttribute("position",new we(c,3)),this.setAttribute("normal",new we(h,3)),this.setAttribute("uv",new we(f,2));function m(v,p,g,x,_,y,P,w,b,L,k){let A=y/b,S=P/L,F=y/2,z=P/2,W=w/2,$=b+1,V=L+1,se=0,X=0,j=new R;for(let ee=0;ee<V;ee++){let ce=ee*S-z;for(let Ne=0;Ne<$;Ne++){let Ke=Ne*A-F;j[v]=Ke*x,j[p]=ce*_,j[g]=W,c.push(j.x,j.y,j.z),j[v]=0,j[p]=0,j[g]=w>0?1:-1,h.push(j.x,j.y,j.z),f.push(Ne/b),f.push(1-ee/L),se+=1}}for(let ee=0;ee<L;ee++)for(let ce=0;ce<b;ce++){let Ne=u+ce+$*ee,Ke=u+ce+$*(ee+1),Q=u+(ce+1)+$*(ee+1),re=u+(ce+1)+$*ee;l.push(Ne,Ke,re),l.push(Ke,Q,re),X+=6}o.addGroup(d,X,k),d+=X,u+=se}}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}static fromJSON(e){return new i(e.width,e.height,e.depth,e.widthSegments,e.heightSegments,e.depthSegments)}};function Js(i){let e={};for(let t in i){e[t]={};for(let n in i[t]){let s=i[t][n];s&&(s.isColor||s.isMatrix3||s.isMatrix4||s.isVector2||s.isVector3||s.isVector4||s.isTexture||s.isQuaternion)?s.isRenderTargetTexture?(console.warn("UniformsUtils: Textures of render targets cannot be cloned via cloneUniforms() or mergeUniforms()."),e[t][n]=null):e[t][n]=s.clone():Array.isArray(s)?e[t][n]=s.slice():e[t][n]=s}}return e}function Yt(i){let e={};for(let t=0;t<i.length;t++){let n=Js(i[t]);for(let s in n)e[s]=n[s]}return e}function cv(i){let e=[];for(let t=0;t<i.length;t++)e.push(i[t].clone());return e}function Zm(i){let e=i.getRenderTarget();return e===null?i.outputColorSpace:e.isXRRenderTarget===!0?e.texture.colorSpace:nt.workingColorSpace}var Jm={clone:Js,merge:Yt},hv=`void main() {
	gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}`,uv=`void main() {
	gl_FragColor = vec4( 1.0, 0.0, 0.0, 1.0 );
}`,Wt=class extends Ut{constructor(e){super(),this.isShaderMaterial=!0,this.type="ShaderMaterial",this.defines={},this.uniforms={},this.uniformsGroups=[],this.vertexShader=hv,this.fragmentShader=uv,this.linewidth=1,this.wireframe=!1,this.wireframeLinewidth=1,this.fog=!1,this.lights=!1,this.clipping=!1,this.forceSinglePass=!0,this.extensions={clipCullDistance:!1,multiDraw:!1},this.defaultAttributeValues={color:[1,1,1],uv:[0,0],uv1:[0,0]},this.index0AttributeName=void 0,this.uniformsNeedUpdate=!1,this.glslVersion=null,e!==void 0&&this.setValues(e)}copy(e){return super.copy(e),this.fragmentShader=e.fragmentShader,this.vertexShader=e.vertexShader,this.uniforms=Js(e.uniforms),this.uniformsGroups=cv(e.uniformsGroups),this.defines=Object.assign({},e.defines),this.wireframe=e.wireframe,this.wireframeLinewidth=e.wireframeLinewidth,this.fog=e.fog,this.lights=e.lights,this.clipping=e.clipping,this.extensions=Object.assign({},e.extensions),this.glslVersion=e.glslVersion,this}toJSON(e){let t=super.toJSON(e);t.glslVersion=this.glslVersion,t.uniforms={};for(let s in this.uniforms){let a=this.uniforms[s].value;a&&a.isTexture?t.uniforms[s]={type:"t",value:a.toJSON(e).uuid}:a&&a.isColor?t.uniforms[s]={type:"c",value:a.getHex()}:a&&a.isVector2?t.uniforms[s]={type:"v2",value:a.toArray()}:a&&a.isVector3?t.uniforms[s]={type:"v3",value:a.toArray()}:a&&a.isVector4?t.uniforms[s]={type:"v4",value:a.toArray()}:a&&a.isMatrix3?t.uniforms[s]={type:"m3",value:a.toArray()}:a&&a.isMatrix4?t.uniforms[s]={type:"m4",value:a.toArray()}:t.uniforms[s]={value:a}}Object.keys(this.defines).length>0&&(t.defines=this.defines),t.vertexShader=this.vertexShader,t.fragmentShader=this.fragmentShader,t.lights=this.lights,t.clipping=this.clipping;let n={};for(let s in this.extensions)this.extensions[s]===!0&&(n[s]=!0);return Object.keys(n).length>0&&(t.extensions=n),t}},Ks=class extends st{constructor(){super(),this.isCamera=!0,this.type="Camera",this.matrixWorldInverse=new Oe,this.projectionMatrix=new Oe,this.projectionMatrixInverse=new Oe,this.coordinateSystem=Hn}copy(e,t){return super.copy(e,t),this.matrixWorldInverse.copy(e.matrixWorldInverse),this.projectionMatrix.copy(e.projectionMatrix),this.projectionMatrixInverse.copy(e.projectionMatrixInverse),this.coordinateSystem=e.coordinateSystem,this}getWorldDirection(e){return super.getWorldDirection(e).negate()}updateMatrixWorld(e){super.updateMatrixWorld(e),this.matrixWorldInverse.copy(this.matrixWorld).invert()}updateWorldMatrix(e,t){super.updateWorldMatrix(e,t),this.matrixWorldInverse.copy(this.matrixWorld).invert()}clone(){return new this.constructor().copy(this)}},Ai=new R,Vd=new K,Hd=new K,Tt=class extends Ks{constructor(e=50,t=1,n=.1,s=2e3){super(),this.isPerspectiveCamera=!0,this.type="PerspectiveCamera",this.fov=e,this.zoom=1,this.near=n,this.far=s,this.focus=10,this.aspect=t,this.view=null,this.filmGauge=35,this.filmOffset=0,this.updateProjectionMatrix()}copy(e,t){return super.copy(e,t),this.fov=e.fov,this.zoom=e.zoom,this.near=e.near,this.far=e.far,this.focus=e.focus,this.aspect=e.aspect,this.view=e.view===null?null:Object.assign({},e.view),this.filmGauge=e.filmGauge,this.filmOffset=e.filmOffset,this}setFocalLength(e){let t=.5*this.getFilmHeight()/e;this.fov=Ys*2*Math.atan(t),this.updateProjectionMatrix()}getFocalLength(){let e=Math.tan(es*.5*this.fov);return .5*this.getFilmHeight()/e}getEffectiveFOV(){return Ys*2*Math.atan(Math.tan(es*.5*this.fov)/this.zoom)}getFilmWidth(){return this.filmGauge*Math.min(this.aspect,1)}getFilmHeight(){return this.filmGauge/Math.max(this.aspect,1)}getViewBounds(e,t,n){Ai.set(-1,-1,.5).applyMatrix4(this.projectionMatrixInverse),t.set(Ai.x,Ai.y).multiplyScalar(-e/Ai.z),Ai.set(1,1,.5).applyMatrix4(this.projectionMatrixInverse),n.set(Ai.x,Ai.y).multiplyScalar(-e/Ai.z)}getViewSize(e,t){return this.getViewBounds(e,Vd,Hd),t.subVectors(Hd,Vd)}setViewOffset(e,t,n,s,r,a){this.aspect=e/t,this.view===null&&(this.view={enabled:!0,fullWidth:1,fullHeight:1,offsetX:0,offsetY:0,width:1,height:1}),this.view.enabled=!0,this.view.fullWidth=e,this.view.fullHeight=t,this.view.offsetX=n,this.view.offsetY=s,this.view.width=r,this.view.height=a,this.updateProjectionMatrix()}clearViewOffset(){this.view!==null&&(this.view.enabled=!1),this.updateProjectionMatrix()}updateProjectionMatrix(){let e=this.near,t=e*Math.tan(es*.5*this.fov)/this.zoom,n=2*t,s=this.aspect*n,r=-.5*s,a=this.view;if(this.view!==null&&this.view.enabled){let l=a.fullWidth,c=a.fullHeight;r+=a.offsetX*s/l,t-=a.offsetY*n/c,s*=a.width/l,n*=a.height/c}let o=this.filmOffset;o!==0&&(r+=e*o/this.getFilmWidth()),this.projectionMatrix.makePerspective(r,r+s,t,t-n,e,this.far,this.coordinateSystem),this.projectionMatrixInverse.copy(this.projectionMatrix).invert()}toJSON(e){let t=super.toJSON(e);return t.object.fov=this.fov,t.object.zoom=this.zoom,t.object.near=this.near,t.object.far=this.far,t.object.focus=this.focus,t.object.aspect=this.aspect,this.view!==null&&(t.object.view=Object.assign({},this.view)),t.object.filmGauge=this.filmGauge,t.object.filmOffset=this.filmOffset,t}},Ps=-90,Ds=1,wl=class extends st{constructor(e,t,n){super(),this.type="CubeCamera",this.renderTarget=n,this.coordinateSystem=null,this.activeMipmapLevel=0;let s=new Tt(Ps,Ds,e,t);s.layers=this.layers,this.add(s);let r=new Tt(Ps,Ds,e,t);r.layers=this.layers,this.add(r);let a=new Tt(Ps,Ds,e,t);a.layers=this.layers,this.add(a);let o=new Tt(Ps,Ds,e,t);o.layers=this.layers,this.add(o);let l=new Tt(Ps,Ds,e,t);l.layers=this.layers,this.add(l);let c=new Tt(Ps,Ds,e,t);c.layers=this.layers,this.add(c)}updateCoordinateSystem(){let e=this.coordinateSystem,t=this.children.concat(),[n,s,r,a,o,l]=t;for(let c of t)this.remove(c);if(e===Hn)n.up.set(0,1,0),n.lookAt(1,0,0),s.up.set(0,1,0),s.lookAt(-1,0,0),r.up.set(0,0,-1),r.lookAt(0,1,0),a.up.set(0,0,1),a.lookAt(0,-1,0),o.up.set(0,1,0),o.lookAt(0,0,1),l.up.set(0,1,0),l.lookAt(0,0,-1);else if(e===ea)n.up.set(0,-1,0),n.lookAt(-1,0,0),s.up.set(0,-1,0),s.lookAt(1,0,0),r.up.set(0,0,1),r.lookAt(0,1,0),a.up.set(0,0,-1),a.lookAt(0,-1,0),o.up.set(0,-1,0),o.lookAt(0,0,1),l.up.set(0,-1,0),l.lookAt(0,0,-1);else throw new Error("THREE.CubeCamera.updateCoordinateSystem(): Invalid coordinate system: "+e);for(let c of t)this.add(c),c.updateMatrixWorld()}update(e,t){this.parent===null&&this.updateMatrixWorld();let{renderTarget:n,activeMipmapLevel:s}=this;this.coordinateSystem!==e.coordinateSystem&&(this.coordinateSystem=e.coordinateSystem,this.updateCoordinateSystem());let[r,a,o,l,c,h]=this.children,f=e.getRenderTarget(),u=e.getActiveCubeFace(),d=e.getActiveMipmapLevel(),m=e.xr.enabled;e.xr.enabled=!1;let v=n.texture.generateMipmaps;n.texture.generateMipmaps=!1,e.setRenderTarget(n,0,s),e.render(t,r),e.setRenderTarget(n,1,s),e.render(t,a),e.setRenderTarget(n,2,s),e.render(t,o),e.setRenderTarget(n,3,s),e.render(t,l),e.setRenderTarget(n,4,s),e.render(t,c),n.texture.generateMipmaps=v,e.setRenderTarget(n,5,s),e.render(t,h),e.setRenderTarget(f,u,d),e.xr.enabled=m,n.texture.needsPMREMUpdate=!0}},rs=class extends wt{constructor(e,t,n,s,r,a,o,l,c,h){e=e!==void 0?e:[],t=t!==void 0?t:li,super(e,t,n,s,r,a,o,l,c,h),this.isCubeTexture=!0,this.flipY=!1}get images(){return this.image}set images(e){this.image=e}},Tl=class extends Kt{constructor(e=1,t={}){super(e,e,t),this.isWebGLCubeRenderTarget=!0;let n={width:e,height:e,depth:1},s=[n,n,n,n,n,n];this.texture=new rs(s,t.mapping,t.wrapS,t.wrapT,t.magFilter,t.minFilter,t.format,t.type,t.anisotropy,t.colorSpace),this.texture.isRenderTargetTexture=!0,this.texture.generateMipmaps=t.generateMipmaps!==void 0?t.generateMipmaps:!1,this.texture.minFilter=t.minFilter!==void 0?t.minFilter:At}fromEquirectangularTexture(e,t){this.texture.type=t.type,this.texture.colorSpace=t.colorSpace,this.texture.generateMipmaps=t.generateMipmaps,this.texture.minFilter=t.minFilter,this.texture.magFilter=t.magFilter;let n={uniforms:{tEquirect:{value:null}},vertexShader:`

				varying vec3 vWorldDirection;

				vec3 transformDirection( in vec3 dir, in mat4 matrix ) {

					return normalize( ( matrix * vec4( dir, 0.0 ) ).xyz );

				}

				void main() {

					vWorldDirection = transformDirection( position, modelMatrix );

					#include <begin_vertex>
					#include <project_vertex>

				}
			`,fragmentShader:`

				uniform sampler2D tEquirect;

				varying vec3 vWorldDirection;

				#include <common>

				void main() {

					vec3 direction = normalize( vWorldDirection );

					vec2 sampleUV = equirectUv( direction );

					gl_FragColor = texture2D( tEquirect, sampleUV );

				}
			`},s=new ss(5,5,5),r=new Wt({name:"CubemapFromEquirect",uniforms:Js(n.uniforms),vertexShader:n.vertexShader,fragmentShader:n.fragmentShader,side:Zt,blending:ri});r.uniforms.tEquirect.value=t;let a=new dt(s,r),o=t.minFilter;return t.minFilter===hn&&(t.minFilter=At),new wl(1,10,this).update(e,a),t.minFilter=o,a.geometry.dispose(),a.material.dispose(),this}clear(e,t,n,s){let r=e.getRenderTarget();for(let a=0;a<6;a++)e.setRenderTarget(this,a),e.clear(t,n,s);e.setRenderTarget(r)}},Nh=new R,fv=new R,dv=new Xe,zn=class{constructor(e=new R(1,0,0),t=0){this.isPlane=!0,this.normal=e,this.constant=t}set(e,t){return this.normal.copy(e),this.constant=t,this}setComponents(e,t,n,s){return this.normal.set(e,t,n),this.constant=s,this}setFromNormalAndCoplanarPoint(e,t){return this.normal.copy(e),this.constant=-t.dot(this.normal),this}setFromCoplanarPoints(e,t,n){let s=Nh.subVectors(n,t).cross(fv.subVectors(e,t)).normalize();return this.setFromNormalAndCoplanarPoint(s,e),this}copy(e){return this.normal.copy(e.normal),this.constant=e.constant,this}normalize(){let e=1/this.normal.length();return this.normal.multiplyScalar(e),this.constant*=e,this}negate(){return this.constant*=-1,this.normal.negate(),this}distanceToPoint(e){return this.normal.dot(e)+this.constant}distanceToSphere(e){return this.distanceToPoint(e.center)-e.radius}projectPoint(e,t){return t.copy(e).addScaledVector(this.normal,-this.distanceToPoint(e))}intersectLine(e,t){let n=e.delta(Nh),s=this.normal.dot(n);if(s===0)return this.distanceToPoint(e.start)===0?t.copy(e.start):null;let r=-(e.start.dot(this.normal)+this.constant)/s;return r<0||r>1?null:t.copy(e.start).addScaledVector(n,r)}intersectsLine(e){let t=this.distanceToPoint(e.start),n=this.distanceToPoint(e.end);return t<0&&n>0||n<0&&t>0}intersectsBox(e){return e.intersectsPlane(this)}intersectsSphere(e){return e.intersectsPlane(this)}coplanarPoint(e){return e.copy(this.normal).multiplyScalar(-this.constant)}applyMatrix4(e,t){let n=t||dv.getNormalMatrix(e),s=this.coplanarPoint(Nh).applyMatrix4(e),r=this.normal.applyMatrix3(n).normalize();return this.constant=-s.dot(r),this}translate(e){return this.constant-=e.dot(this.normal),this}equals(e){return e.normal.equals(this.normal)&&e.constant===this.constant}clone(){return new this.constructor().copy(this)}},Fi=new Dt,ho=new R,as=class{constructor(e=new zn,t=new zn,n=new zn,s=new zn,r=new zn,a=new zn){this.planes=[e,t,n,s,r,a]}set(e,t,n,s,r,a){let o=this.planes;return o[0].copy(e),o[1].copy(t),o[2].copy(n),o[3].copy(s),o[4].copy(r),o[5].copy(a),this}copy(e){let t=this.planes;for(let n=0;n<6;n++)t[n].copy(e.planes[n]);return this}setFromProjectionMatrix(e,t=Hn){let n=this.planes,s=e.elements,r=s[0],a=s[1],o=s[2],l=s[3],c=s[4],h=s[5],f=s[6],u=s[7],d=s[8],m=s[9],v=s[10],p=s[11],g=s[12],x=s[13],_=s[14],y=s[15];if(n[0].setComponents(l-r,u-c,p-d,y-g).normalize(),n[1].setComponents(l+r,u+c,p+d,y+g).normalize(),n[2].setComponents(l+a,u+h,p+m,y+x).normalize(),n[3].setComponents(l-a,u-h,p-m,y-x).normalize(),n[4].setComponents(l-o,u-f,p-v,y-_).normalize(),t===Hn)n[5].setComponents(l+o,u+f,p+v,y+_).normalize();else if(t===ea)n[5].setComponents(o,f,v,_).normalize();else throw new Error("THREE.Frustum.setFromProjectionMatrix(): Invalid coordinate system: "+t);return this}intersectsObject(e){if(e.boundingSphere!==void 0)e.boundingSphere===null&&e.computeBoundingSphere(),Fi.copy(e.boundingSphere).applyMatrix4(e.matrixWorld);else{let t=e.geometry;t.boundingSphere===null&&t.computeBoundingSphere(),Fi.copy(t.boundingSphere).applyMatrix4(e.matrixWorld)}return this.intersectsSphere(Fi)}intersectsSprite(e){return Fi.center.set(0,0,0),Fi.radius=.7071067811865476,Fi.applyMatrix4(e.matrixWorld),this.intersectsSphere(Fi)}intersectsSphere(e){let t=this.planes,n=e.center,s=-e.radius;for(let r=0;r<6;r++)if(t[r].distanceToPoint(n)<s)return!1;return!0}intersectsBox(e){let t=this.planes;for(let n=0;n<6;n++){let s=t[n];if(ho.x=s.normal.x>0?e.max.x:e.min.x,ho.y=s.normal.y>0?e.max.y:e.min.y,ho.z=s.normal.z>0?e.max.z:e.min.z,s.distanceToPoint(ho)<0)return!1}return!0}containsPoint(e){let t=this.planes;for(let n=0;n<6;n++)if(t[n].distanceToPoint(e)<0)return!1;return!0}clone(){return new this.constructor().copy(this)}};function Km(){let i=null,e=!1,t=null,n=null;function s(r,a){t(r,a),n=i.requestAnimationFrame(s)}return{start:function(){e!==!0&&t!==null&&(n=i.requestAnimationFrame(s),e=!0)},stop:function(){i.cancelAnimationFrame(n),e=!1},setAnimationLoop:function(r){t=r},setContext:function(r){i=r}}}function pv(i){let e=new WeakMap;function t(o,l){let c=o.array,h=o.usage,f=c.byteLength,u=i.createBuffer();i.bindBuffer(l,u),i.bufferData(l,c,h),o.onUploadCallback();let d;if(c instanceof Float32Array)d=i.FLOAT;else if(c instanceof Uint16Array)o.isFloat16BufferAttribute?d=i.HALF_FLOAT:d=i.UNSIGNED_SHORT;else if(c instanceof Int16Array)d=i.SHORT;else if(c instanceof Uint32Array)d=i.UNSIGNED_INT;else if(c instanceof Int32Array)d=i.INT;else if(c instanceof Int8Array)d=i.BYTE;else if(c instanceof Uint8Array)d=i.UNSIGNED_BYTE;else if(c instanceof Uint8ClampedArray)d=i.UNSIGNED_BYTE;else throw new Error("THREE.WebGLAttributes: Unsupported buffer data format: "+c);return{buffer:u,type:d,bytesPerElement:c.BYTES_PER_ELEMENT,version:o.version,size:f}}function n(o,l,c){let h=l.array,f=l.updateRanges;if(i.bindBuffer(c,o),f.length===0)i.bufferSubData(c,0,h);else{f.sort((d,m)=>d.start-m.start);let u=0;for(let d=1;d<f.length;d++){let m=f[u],v=f[d];v.start<=m.start+m.count+1?m.count=Math.max(m.count,v.start+v.count-m.start):(++u,f[u]=v)}f.length=u+1;for(let d=0,m=f.length;d<m;d++){let v=f[d];i.bufferSubData(c,v.start*h.BYTES_PER_ELEMENT,h,v.start,v.count)}l.clearUpdateRanges()}l.onUploadCallback()}function s(o){return o.isInterleavedBufferAttribute&&(o=o.data),e.get(o)}function r(o){o.isInterleavedBufferAttribute&&(o=o.data);let l=e.get(o);l&&(i.deleteBuffer(l.buffer),e.delete(o))}function a(o,l){if(o.isInterleavedBufferAttribute&&(o=o.data),o.isGLBufferAttribute){let h=e.get(o);(!h||h.version<o.version)&&e.set(o,{buffer:o.buffer,type:o.type,bytesPerElement:o.elementSize,version:o.version});return}let c=e.get(o);if(c===void 0)e.set(o,t(o,l));else if(c.version<o.version){if(c.size!==o.array.byteLength)throw new Error("THREE.WebGLAttributes: The size of the buffer attribute's array buffer does not match the original size. Resizing buffer attributes is not supported.");n(c.buffer,o,l),c.version=o.version}}return{get:s,remove:r,update:a}}var $s=class i extends Qe{constructor(e=1,t=1,n=1,s=1){super(),this.type="PlaneGeometry",this.parameters={width:e,height:t,widthSegments:n,heightSegments:s};let r=e/2,a=t/2,o=Math.floor(n),l=Math.floor(s),c=o+1,h=l+1,f=e/o,u=t/l,d=[],m=[],v=[],p=[];for(let g=0;g<h;g++){let x=g*u-a;for(let _=0;_<c;_++){let y=_*f-r;m.push(y,-x,0),v.push(0,0,1),p.push(_/o),p.push(1-g/l)}}for(let g=0;g<l;g++)for(let x=0;x<o;x++){let _=x+c*g,y=x+c*(g+1),P=x+1+c*(g+1),w=x+1+c*g;d.push(_,y,w),d.push(y,P,w)}this.setIndex(d),this.setAttribute("position",new we(m,3)),this.setAttribute("normal",new we(v,3)),this.setAttribute("uv",new we(p,2))}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}static fromJSON(e){return new i(e.width,e.height,e.widthSegments,e.heightSegments)}},mv=`#ifdef USE_ALPHAHASH
	if ( diffuseColor.a < getAlphaHashThreshold( vPosition ) ) discard;
#endif`,gv=`#ifdef USE_ALPHAHASH
	const float ALPHA_HASH_SCALE = 0.05;
	float hash2D( vec2 value ) {
		return fract( 1.0e4 * sin( 17.0 * value.x + 0.1 * value.y ) * ( 0.1 + abs( sin( 13.0 * value.y + value.x ) ) ) );
	}
	float hash3D( vec3 value ) {
		return hash2D( vec2( hash2D( value.xy ), value.z ) );
	}
	float getAlphaHashThreshold( vec3 position ) {
		float maxDeriv = max(
			length( dFdx( position.xyz ) ),
			length( dFdy( position.xyz ) )
		);
		float pixScale = 1.0 / ( ALPHA_HASH_SCALE * maxDeriv );
		vec2 pixScales = vec2(
			exp2( floor( log2( pixScale ) ) ),
			exp2( ceil( log2( pixScale ) ) )
		);
		vec2 alpha = vec2(
			hash3D( floor( pixScales.x * position.xyz ) ),
			hash3D( floor( pixScales.y * position.xyz ) )
		);
		float lerpFactor = fract( log2( pixScale ) );
		float x = ( 1.0 - lerpFactor ) * alpha.x + lerpFactor * alpha.y;
		float a = min( lerpFactor, 1.0 - lerpFactor );
		vec3 cases = vec3(
			x * x / ( 2.0 * a * ( 1.0 - a ) ),
			( x - 0.5 * a ) / ( 1.0 - a ),
			1.0 - ( ( 1.0 - x ) * ( 1.0 - x ) / ( 2.0 * a * ( 1.0 - a ) ) )
		);
		float threshold = ( x < ( 1.0 - a ) )
			? ( ( x < a ) ? cases.x : cases.y )
			: cases.z;
		return clamp( threshold , 1.0e-6, 1.0 );
	}
#endif`,vv=`#ifdef USE_ALPHAMAP
	diffuseColor.a *= texture2D( alphaMap, vAlphaMapUv ).g;
#endif`,_v=`#ifdef USE_ALPHAMAP
	uniform sampler2D alphaMap;
#endif`,xv=`#ifdef USE_ALPHATEST
	#ifdef ALPHA_TO_COVERAGE
	diffuseColor.a = smoothstep( alphaTest, alphaTest + fwidth( diffuseColor.a ), diffuseColor.a );
	if ( diffuseColor.a == 0.0 ) discard;
	#else
	if ( diffuseColor.a < alphaTest ) discard;
	#endif
#endif`,Av=`#ifdef USE_ALPHATEST
	uniform float alphaTest;
#endif`,yv=`#ifdef USE_AOMAP
	float ambientOcclusion = ( texture2D( aoMap, vAoMapUv ).r - 1.0 ) * aoMapIntensity + 1.0;
	reflectedLight.indirectDiffuse *= ambientOcclusion;
	#if defined( USE_CLEARCOAT ) 
		clearcoatSpecularIndirect *= ambientOcclusion;
	#endif
	#if defined( USE_SHEEN ) 
		sheenSpecularIndirect *= ambientOcclusion;
	#endif
	#if defined( USE_ENVMAP ) && defined( STANDARD )
		float dotNV = saturate( dot( geometryNormal, geometryViewDir ) );
		reflectedLight.indirectSpecular *= computeSpecularOcclusion( dotNV, ambientOcclusion, material.roughness );
	#endif
#endif`,Mv=`#ifdef USE_AOMAP
	uniform sampler2D aoMap;
	uniform float aoMapIntensity;
#endif`,Sv=`#ifdef USE_BATCHING
	#if ! defined( GL_ANGLE_multi_draw )
	#define gl_DrawID _gl_DrawID
	uniform int _gl_DrawID;
	#endif
	uniform highp sampler2D batchingTexture;
	uniform highp usampler2D batchingIdTexture;
	mat4 getBatchingMatrix( const in float i ) {
		int size = textureSize( batchingTexture, 0 ).x;
		int j = int( i ) * 4;
		int x = j % size;
		int y = j / size;
		vec4 v1 = texelFetch( batchingTexture, ivec2( x, y ), 0 );
		vec4 v2 = texelFetch( batchingTexture, ivec2( x + 1, y ), 0 );
		vec4 v3 = texelFetch( batchingTexture, ivec2( x + 2, y ), 0 );
		vec4 v4 = texelFetch( batchingTexture, ivec2( x + 3, y ), 0 );
		return mat4( v1, v2, v3, v4 );
	}
	float getIndirectIndex( const in int i ) {
		int size = textureSize( batchingIdTexture, 0 ).x;
		int x = i % size;
		int y = i / size;
		return float( texelFetch( batchingIdTexture, ivec2( x, y ), 0 ).r );
	}
#endif
#ifdef USE_BATCHING_COLOR
	uniform sampler2D batchingColorTexture;
	vec3 getBatchingColor( const in float i ) {
		int size = textureSize( batchingColorTexture, 0 ).x;
		int j = int( i );
		int x = j % size;
		int y = j / size;
		return texelFetch( batchingColorTexture, ivec2( x, y ), 0 ).rgb;
	}
#endif`,bv=`#ifdef USE_BATCHING
	mat4 batchingMatrix = getBatchingMatrix( getIndirectIndex( gl_DrawID ) );
#endif`,Ev=`vec3 transformed = vec3( position );
#ifdef USE_ALPHAHASH
	vPosition = vec3( position );
#endif`,wv=`vec3 objectNormal = vec3( normal );
#ifdef USE_TANGENT
	vec3 objectTangent = vec3( tangent.xyz );
#endif`,Tv=`float G_BlinnPhong_Implicit( ) {
	return 0.25;
}
float D_BlinnPhong( const in float shininess, const in float dotNH ) {
	return RECIPROCAL_PI * ( shininess * 0.5 + 1.0 ) * pow( dotNH, shininess );
}
vec3 BRDF_BlinnPhong( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, const in vec3 specularColor, const in float shininess ) {
	vec3 halfDir = normalize( lightDir + viewDir );
	float dotNH = saturate( dot( normal, halfDir ) );
	float dotVH = saturate( dot( viewDir, halfDir ) );
	vec3 F = F_Schlick( specularColor, 1.0, dotVH );
	float G = G_BlinnPhong_Implicit( );
	float D = D_BlinnPhong( shininess, dotNH );
	return F * ( G * D );
} // validated`,Cv=`#ifdef USE_IRIDESCENCE
	const mat3 XYZ_TO_REC709 = mat3(
		 3.2404542, -0.9692660,  0.0556434,
		-1.5371385,  1.8760108, -0.2040259,
		-0.4985314,  0.0415560,  1.0572252
	);
	vec3 Fresnel0ToIor( vec3 fresnel0 ) {
		vec3 sqrtF0 = sqrt( fresnel0 );
		return ( vec3( 1.0 ) + sqrtF0 ) / ( vec3( 1.0 ) - sqrtF0 );
	}
	vec3 IorToFresnel0( vec3 transmittedIor, float incidentIor ) {
		return pow2( ( transmittedIor - vec3( incidentIor ) ) / ( transmittedIor + vec3( incidentIor ) ) );
	}
	float IorToFresnel0( float transmittedIor, float incidentIor ) {
		return pow2( ( transmittedIor - incidentIor ) / ( transmittedIor + incidentIor ));
	}
	vec3 evalSensitivity( float OPD, vec3 shift ) {
		float phase = 2.0 * PI * OPD * 1.0e-9;
		vec3 val = vec3( 5.4856e-13, 4.4201e-13, 5.2481e-13 );
		vec3 pos = vec3( 1.6810e+06, 1.7953e+06, 2.2084e+06 );
		vec3 var = vec3( 4.3278e+09, 9.3046e+09, 6.6121e+09 );
		vec3 xyz = val * sqrt( 2.0 * PI * var ) * cos( pos * phase + shift ) * exp( - pow2( phase ) * var );
		xyz.x += 9.7470e-14 * sqrt( 2.0 * PI * 4.5282e+09 ) * cos( 2.2399e+06 * phase + shift[ 0 ] ) * exp( - 4.5282e+09 * pow2( phase ) );
		xyz /= 1.0685e-7;
		vec3 rgb = XYZ_TO_REC709 * xyz;
		return rgb;
	}
	vec3 evalIridescence( float outsideIOR, float eta2, float cosTheta1, float thinFilmThickness, vec3 baseF0 ) {
		vec3 I;
		float iridescenceIOR = mix( outsideIOR, eta2, smoothstep( 0.0, 0.03, thinFilmThickness ) );
		float sinTheta2Sq = pow2( outsideIOR / iridescenceIOR ) * ( 1.0 - pow2( cosTheta1 ) );
		float cosTheta2Sq = 1.0 - sinTheta2Sq;
		if ( cosTheta2Sq < 0.0 ) {
			return vec3( 1.0 );
		}
		float cosTheta2 = sqrt( cosTheta2Sq );
		float R0 = IorToFresnel0( iridescenceIOR, outsideIOR );
		float R12 = F_Schlick( R0, 1.0, cosTheta1 );
		float T121 = 1.0 - R12;
		float phi12 = 0.0;
		if ( iridescenceIOR < outsideIOR ) phi12 = PI;
		float phi21 = PI - phi12;
		vec3 baseIOR = Fresnel0ToIor( clamp( baseF0, 0.0, 0.9999 ) );		vec3 R1 = IorToFresnel0( baseIOR, iridescenceIOR );
		vec3 R23 = F_Schlick( R1, 1.0, cosTheta2 );
		vec3 phi23 = vec3( 0.0 );
		if ( baseIOR[ 0 ] < iridescenceIOR ) phi23[ 0 ] = PI;
		if ( baseIOR[ 1 ] < iridescenceIOR ) phi23[ 1 ] = PI;
		if ( baseIOR[ 2 ] < iridescenceIOR ) phi23[ 2 ] = PI;
		float OPD = 2.0 * iridescenceIOR * thinFilmThickness * cosTheta2;
		vec3 phi = vec3( phi21 ) + phi23;
		vec3 R123 = clamp( R12 * R23, 1e-5, 0.9999 );
		vec3 r123 = sqrt( R123 );
		vec3 Rs = pow2( T121 ) * R23 / ( vec3( 1.0 ) - R123 );
		vec3 C0 = R12 + Rs;
		I = C0;
		vec3 Cm = Rs - T121;
		for ( int m = 1; m <= 2; ++ m ) {
			Cm *= r123;
			vec3 Sm = 2.0 * evalSensitivity( float( m ) * OPD, float( m ) * phi );
			I += Cm * Sm;
		}
		return max( I, vec3( 0.0 ) );
	}
#endif`,Rv=`#ifdef USE_BUMPMAP
	uniform sampler2D bumpMap;
	uniform float bumpScale;
	vec2 dHdxy_fwd() {
		vec2 dSTdx = dFdx( vBumpMapUv );
		vec2 dSTdy = dFdy( vBumpMapUv );
		float Hll = bumpScale * texture2D( bumpMap, vBumpMapUv ).x;
		float dBx = bumpScale * texture2D( bumpMap, vBumpMapUv + dSTdx ).x - Hll;
		float dBy = bumpScale * texture2D( bumpMap, vBumpMapUv + dSTdy ).x - Hll;
		return vec2( dBx, dBy );
	}
	vec3 perturbNormalArb( vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDirection ) {
		vec3 vSigmaX = normalize( dFdx( surf_pos.xyz ) );
		vec3 vSigmaY = normalize( dFdy( surf_pos.xyz ) );
		vec3 vN = surf_norm;
		vec3 R1 = cross( vSigmaY, vN );
		vec3 R2 = cross( vN, vSigmaX );
		float fDet = dot( vSigmaX, R1 ) * faceDirection;
		vec3 vGrad = sign( fDet ) * ( dHdxy.x * R1 + dHdxy.y * R2 );
		return normalize( abs( fDet ) * surf_norm - vGrad );
	}
#endif`,Iv=`#if NUM_CLIPPING_PLANES > 0
	vec4 plane;
	#ifdef ALPHA_TO_COVERAGE
		float distanceToPlane, distanceGradient;
		float clipOpacity = 1.0;
		#pragma unroll_loop_start
		for ( int i = 0; i < UNION_CLIPPING_PLANES; i ++ ) {
			plane = clippingPlanes[ i ];
			distanceToPlane = - dot( vClipPosition, plane.xyz ) + plane.w;
			distanceGradient = fwidth( distanceToPlane ) / 2.0;
			clipOpacity *= smoothstep( - distanceGradient, distanceGradient, distanceToPlane );
			if ( clipOpacity == 0.0 ) discard;
		}
		#pragma unroll_loop_end
		#if UNION_CLIPPING_PLANES < NUM_CLIPPING_PLANES
			float unionClipOpacity = 1.0;
			#pragma unroll_loop_start
			for ( int i = UNION_CLIPPING_PLANES; i < NUM_CLIPPING_PLANES; i ++ ) {
				plane = clippingPlanes[ i ];
				distanceToPlane = - dot( vClipPosition, plane.xyz ) + plane.w;
				distanceGradient = fwidth( distanceToPlane ) / 2.0;
				unionClipOpacity *= 1.0 - smoothstep( - distanceGradient, distanceGradient, distanceToPlane );
			}
			#pragma unroll_loop_end
			clipOpacity *= 1.0 - unionClipOpacity;
		#endif
		diffuseColor.a *= clipOpacity;
		if ( diffuseColor.a == 0.0 ) discard;
	#else
		#pragma unroll_loop_start
		for ( int i = 0; i < UNION_CLIPPING_PLANES; i ++ ) {
			plane = clippingPlanes[ i ];
			if ( dot( vClipPosition, plane.xyz ) > plane.w ) discard;
		}
		#pragma unroll_loop_end
		#if UNION_CLIPPING_PLANES < NUM_CLIPPING_PLANES
			bool clipped = true;
			#pragma unroll_loop_start
			for ( int i = UNION_CLIPPING_PLANES; i < NUM_CLIPPING_PLANES; i ++ ) {
				plane = clippingPlanes[ i ];
				clipped = ( dot( vClipPosition, plane.xyz ) > plane.w ) && clipped;
			}
			#pragma unroll_loop_end
			if ( clipped ) discard;
		#endif
	#endif
#endif`,Lv=`#if NUM_CLIPPING_PLANES > 0
	varying vec3 vClipPosition;
	uniform vec4 clippingPlanes[ NUM_CLIPPING_PLANES ];
#endif`,Pv=`#if NUM_CLIPPING_PLANES > 0
	varying vec3 vClipPosition;
#endif`,Dv=`#if NUM_CLIPPING_PLANES > 0
	vClipPosition = - mvPosition.xyz;
#endif`,Uv=`#if defined( USE_COLOR_ALPHA )
	diffuseColor *= vColor;
#elif defined( USE_COLOR )
	diffuseColor.rgb *= vColor;
#endif`,Nv=`#if defined( USE_COLOR_ALPHA )
	varying vec4 vColor;
#elif defined( USE_COLOR )
	varying vec3 vColor;
#endif`,Ov=`#if defined( USE_COLOR_ALPHA )
	varying vec4 vColor;
#elif defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR ) || defined( USE_BATCHING_COLOR )
	varying vec3 vColor;
#endif`,Fv=`#if defined( USE_COLOR_ALPHA )
	vColor = vec4( 1.0 );
#elif defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR ) || defined( USE_BATCHING_COLOR )
	vColor = vec3( 1.0 );
#endif
#ifdef USE_COLOR
	vColor *= color;
#endif
#ifdef USE_INSTANCING_COLOR
	vColor.xyz *= instanceColor.xyz;
#endif
#ifdef USE_BATCHING_COLOR
	vec3 batchingColor = getBatchingColor( getIndirectIndex( gl_DrawID ) );
	vColor.xyz *= batchingColor.xyz;
#endif`,Bv=`#define PI 3.141592653589793
#define PI2 6.283185307179586
#define PI_HALF 1.5707963267948966
#define RECIPROCAL_PI 0.3183098861837907
#define RECIPROCAL_PI2 0.15915494309189535
#define EPSILON 1e-6
#ifndef saturate
#define saturate( a ) clamp( a, 0.0, 1.0 )
#endif
#define whiteComplement( a ) ( 1.0 - saturate( a ) )
float pow2( const in float x ) { return x*x; }
vec3 pow2( const in vec3 x ) { return x*x; }
float pow3( const in float x ) { return x*x*x; }
float pow4( const in float x ) { float x2 = x*x; return x2*x2; }
float max3( const in vec3 v ) { return max( max( v.x, v.y ), v.z ); }
float average( const in vec3 v ) { return dot( v, vec3( 0.3333333 ) ); }
highp float rand( const in vec2 uv ) {
	const highp float a = 12.9898, b = 78.233, c = 43758.5453;
	highp float dt = dot( uv.xy, vec2( a,b ) ), sn = mod( dt, PI );
	return fract( sin( sn ) * c );
}
#ifdef HIGH_PRECISION
	float precisionSafeLength( vec3 v ) { return length( v ); }
#else
	float precisionSafeLength( vec3 v ) {
		float maxComponent = max3( abs( v ) );
		return length( v / maxComponent ) * maxComponent;
	}
#endif
struct IncidentLight {
	vec3 color;
	vec3 direction;
	bool visible;
};
struct ReflectedLight {
	vec3 directDiffuse;
	vec3 directSpecular;
	vec3 indirectDiffuse;
	vec3 indirectSpecular;
};
#ifdef USE_ALPHAHASH
	varying vec3 vPosition;
#endif
vec3 transformDirection( in vec3 dir, in mat4 matrix ) {
	return normalize( ( matrix * vec4( dir, 0.0 ) ).xyz );
}
vec3 inverseTransformDirection( in vec3 dir, in mat4 matrix ) {
	return normalize( ( vec4( dir, 0.0 ) * matrix ).xyz );
}
mat3 transposeMat3( const in mat3 m ) {
	mat3 tmp;
	tmp[ 0 ] = vec3( m[ 0 ].x, m[ 1 ].x, m[ 2 ].x );
	tmp[ 1 ] = vec3( m[ 0 ].y, m[ 1 ].y, m[ 2 ].y );
	tmp[ 2 ] = vec3( m[ 0 ].z, m[ 1 ].z, m[ 2 ].z );
	return tmp;
}
bool isPerspectiveMatrix( mat4 m ) {
	return m[ 2 ][ 3 ] == - 1.0;
}
vec2 equirectUv( in vec3 dir ) {
	float u = atan( dir.z, dir.x ) * RECIPROCAL_PI2 + 0.5;
	float v = asin( clamp( dir.y, - 1.0, 1.0 ) ) * RECIPROCAL_PI + 0.5;
	return vec2( u, v );
}
vec3 BRDF_Lambert( const in vec3 diffuseColor ) {
	return RECIPROCAL_PI * diffuseColor;
}
vec3 F_Schlick( const in vec3 f0, const in float f90, const in float dotVH ) {
	float fresnel = exp2( ( - 5.55473 * dotVH - 6.98316 ) * dotVH );
	return f0 * ( 1.0 - fresnel ) + ( f90 * fresnel );
}
float F_Schlick( const in float f0, const in float f90, const in float dotVH ) {
	float fresnel = exp2( ( - 5.55473 * dotVH - 6.98316 ) * dotVH );
	return f0 * ( 1.0 - fresnel ) + ( f90 * fresnel );
} // validated`,zv=`#ifdef ENVMAP_TYPE_CUBE_UV
	#define cubeUV_minMipLevel 4.0
	#define cubeUV_minTileSize 16.0
	float getFace( vec3 direction ) {
		vec3 absDirection = abs( direction );
		float face = - 1.0;
		if ( absDirection.x > absDirection.z ) {
			if ( absDirection.x > absDirection.y )
				face = direction.x > 0.0 ? 0.0 : 3.0;
			else
				face = direction.y > 0.0 ? 1.0 : 4.0;
		} else {
			if ( absDirection.z > absDirection.y )
				face = direction.z > 0.0 ? 2.0 : 5.0;
			else
				face = direction.y > 0.0 ? 1.0 : 4.0;
		}
		return face;
	}
	vec2 getUV( vec3 direction, float face ) {
		vec2 uv;
		if ( face == 0.0 ) {
			uv = vec2( direction.z, direction.y ) / abs( direction.x );
		} else if ( face == 1.0 ) {
			uv = vec2( - direction.x, - direction.z ) / abs( direction.y );
		} else if ( face == 2.0 ) {
			uv = vec2( - direction.x, direction.y ) / abs( direction.z );
		} else if ( face == 3.0 ) {
			uv = vec2( - direction.z, direction.y ) / abs( direction.x );
		} else if ( face == 4.0 ) {
			uv = vec2( - direction.x, direction.z ) / abs( direction.y );
		} else {
			uv = vec2( direction.x, direction.y ) / abs( direction.z );
		}
		return 0.5 * ( uv + 1.0 );
	}
	vec3 bilinearCubeUV( sampler2D envMap, vec3 direction, float mipInt ) {
		float face = getFace( direction );
		float filterInt = max( cubeUV_minMipLevel - mipInt, 0.0 );
		mipInt = max( mipInt, cubeUV_minMipLevel );
		float faceSize = exp2( mipInt );
		highp vec2 uv = getUV( direction, face ) * ( faceSize - 2.0 ) + 1.0;
		if ( face > 2.0 ) {
			uv.y += faceSize;
			face -= 3.0;
		}
		uv.x += face * faceSize;
		uv.x += filterInt * 3.0 * cubeUV_minTileSize;
		uv.y += 4.0 * ( exp2( CUBEUV_MAX_MIP ) - faceSize );
		uv.x *= CUBEUV_TEXEL_WIDTH;
		uv.y *= CUBEUV_TEXEL_HEIGHT;
		#ifdef texture2DGradEXT
			return texture2DGradEXT( envMap, uv, vec2( 0.0 ), vec2( 0.0 ) ).rgb;
		#else
			return texture2D( envMap, uv ).rgb;
		#endif
	}
	#define cubeUV_r0 1.0
	#define cubeUV_m0 - 2.0
	#define cubeUV_r1 0.8
	#define cubeUV_m1 - 1.0
	#define cubeUV_r4 0.4
	#define cubeUV_m4 2.0
	#define cubeUV_r5 0.305
	#define cubeUV_m5 3.0
	#define cubeUV_r6 0.21
	#define cubeUV_m6 4.0
	float roughnessToMip( float roughness ) {
		float mip = 0.0;
		if ( roughness >= cubeUV_r1 ) {
			mip = ( cubeUV_r0 - roughness ) * ( cubeUV_m1 - cubeUV_m0 ) / ( cubeUV_r0 - cubeUV_r1 ) + cubeUV_m0;
		} else if ( roughness >= cubeUV_r4 ) {
			mip = ( cubeUV_r1 - roughness ) * ( cubeUV_m4 - cubeUV_m1 ) / ( cubeUV_r1 - cubeUV_r4 ) + cubeUV_m1;
		} else if ( roughness >= cubeUV_r5 ) {
			mip = ( cubeUV_r4 - roughness ) * ( cubeUV_m5 - cubeUV_m4 ) / ( cubeUV_r4 - cubeUV_r5 ) + cubeUV_m4;
		} else if ( roughness >= cubeUV_r6 ) {
			mip = ( cubeUV_r5 - roughness ) * ( cubeUV_m6 - cubeUV_m5 ) / ( cubeUV_r5 - cubeUV_r6 ) + cubeUV_m5;
		} else {
			mip = - 2.0 * log2( 1.16 * roughness );		}
		return mip;
	}
	vec4 textureCubeUV( sampler2D envMap, vec3 sampleDir, float roughness ) {
		float mip = clamp( roughnessToMip( roughness ), cubeUV_m0, CUBEUV_MAX_MIP );
		float mipF = fract( mip );
		float mipInt = floor( mip );
		vec3 color0 = bilinearCubeUV( envMap, sampleDir, mipInt );
		if ( mipF == 0.0 ) {
			return vec4( color0, 1.0 );
		} else {
			vec3 color1 = bilinearCubeUV( envMap, sampleDir, mipInt + 1.0 );
			return vec4( mix( color0, color1, mipF ), 1.0 );
		}
	}
#endif`,kv=`vec3 transformedNormal = objectNormal;
#ifdef USE_TANGENT
	vec3 transformedTangent = objectTangent;
#endif
#ifdef USE_BATCHING
	mat3 bm = mat3( batchingMatrix );
	transformedNormal /= vec3( dot( bm[ 0 ], bm[ 0 ] ), dot( bm[ 1 ], bm[ 1 ] ), dot( bm[ 2 ], bm[ 2 ] ) );
	transformedNormal = bm * transformedNormal;
	#ifdef USE_TANGENT
		transformedTangent = bm * transformedTangent;
	#endif
#endif
#ifdef USE_INSTANCING
	mat3 im = mat3( instanceMatrix );
	transformedNormal /= vec3( dot( im[ 0 ], im[ 0 ] ), dot( im[ 1 ], im[ 1 ] ), dot( im[ 2 ], im[ 2 ] ) );
	transformedNormal = im * transformedNormal;
	#ifdef USE_TANGENT
		transformedTangent = im * transformedTangent;
	#endif
#endif
transformedNormal = normalMatrix * transformedNormal;
#ifdef FLIP_SIDED
	transformedNormal = - transformedNormal;
#endif
#ifdef USE_TANGENT
	transformedTangent = ( modelViewMatrix * vec4( transformedTangent, 0.0 ) ).xyz;
	#ifdef FLIP_SIDED
		transformedTangent = - transformedTangent;
	#endif
#endif`,Vv=`#ifdef USE_DISPLACEMENTMAP
	uniform sampler2D displacementMap;
	uniform float displacementScale;
	uniform float displacementBias;
#endif`,Hv=`#ifdef USE_DISPLACEMENTMAP
	transformed += normalize( objectNormal ) * ( texture2D( displacementMap, vDisplacementMapUv ).x * displacementScale + displacementBias );
#endif`,Gv=`#ifdef USE_EMISSIVEMAP
	vec4 emissiveColor = texture2D( emissiveMap, vEmissiveMapUv );
	totalEmissiveRadiance *= emissiveColor.rgb;
#endif`,Wv=`#ifdef USE_EMISSIVEMAP
	uniform sampler2D emissiveMap;
#endif`,Xv="gl_FragColor = linearToOutputTexel( gl_FragColor );",qv=`
const mat3 LINEAR_SRGB_TO_LINEAR_DISPLAY_P3 = mat3(
	vec3( 0.8224621, 0.177538, 0.0 ),
	vec3( 0.0331941, 0.9668058, 0.0 ),
	vec3( 0.0170827, 0.0723974, 0.9105199 )
);
const mat3 LINEAR_DISPLAY_P3_TO_LINEAR_SRGB = mat3(
	vec3( 1.2249401, - 0.2249404, 0.0 ),
	vec3( - 0.0420569, 1.0420571, 0.0 ),
	vec3( - 0.0196376, - 0.0786361, 1.0982735 )
);
vec4 LinearSRGBToLinearDisplayP3( in vec4 value ) {
	return vec4( value.rgb * LINEAR_SRGB_TO_LINEAR_DISPLAY_P3, value.a );
}
vec4 LinearDisplayP3ToLinearSRGB( in vec4 value ) {
	return vec4( value.rgb * LINEAR_DISPLAY_P3_TO_LINEAR_SRGB, value.a );
}
vec4 LinearTransferOETF( in vec4 value ) {
	return value;
}
vec4 sRGBTransferOETF( in vec4 value ) {
	return vec4( mix( pow( value.rgb, vec3( 0.41666 ) ) * 1.055 - vec3( 0.055 ), value.rgb * 12.92, vec3( lessThanEqual( value.rgb, vec3( 0.0031308 ) ) ) ), value.a );
}`,Yv=`#ifdef USE_ENVMAP
	#ifdef ENV_WORLDPOS
		vec3 cameraToFrag;
		if ( isOrthographic ) {
			cameraToFrag = normalize( vec3( - viewMatrix[ 0 ][ 2 ], - viewMatrix[ 1 ][ 2 ], - viewMatrix[ 2 ][ 2 ] ) );
		} else {
			cameraToFrag = normalize( vWorldPosition - cameraPosition );
		}
		vec3 worldNormal = inverseTransformDirection( normal, viewMatrix );
		#ifdef ENVMAP_MODE_REFLECTION
			vec3 reflectVec = reflect( cameraToFrag, worldNormal );
		#else
			vec3 reflectVec = refract( cameraToFrag, worldNormal, refractionRatio );
		#endif
	#else
		vec3 reflectVec = vReflect;
	#endif
	#ifdef ENVMAP_TYPE_CUBE
		vec4 envColor = textureCube( envMap, envMapRotation * vec3( flipEnvMap * reflectVec.x, reflectVec.yz ) );
	#else
		vec4 envColor = vec4( 0.0 );
	#endif
	#ifdef ENVMAP_BLENDING_MULTIPLY
		outgoingLight = mix( outgoingLight, outgoingLight * envColor.xyz, specularStrength * reflectivity );
	#elif defined( ENVMAP_BLENDING_MIX )
		outgoingLight = mix( outgoingLight, envColor.xyz, specularStrength * reflectivity );
	#elif defined( ENVMAP_BLENDING_ADD )
		outgoingLight += envColor.xyz * specularStrength * reflectivity;
	#endif
#endif`,Qv=`#ifdef USE_ENVMAP
	uniform float envMapIntensity;
	uniform float flipEnvMap;
	uniform mat3 envMapRotation;
	#ifdef ENVMAP_TYPE_CUBE
		uniform samplerCube envMap;
	#else
		uniform sampler2D envMap;
	#endif
	
#endif`,Zv=`#ifdef USE_ENVMAP
	uniform float reflectivity;
	#if defined( USE_BUMPMAP ) || defined( USE_NORMALMAP ) || defined( PHONG ) || defined( LAMBERT )
		#define ENV_WORLDPOS
	#endif
	#ifdef ENV_WORLDPOS
		varying vec3 vWorldPosition;
		uniform float refractionRatio;
	#else
		varying vec3 vReflect;
	#endif
#endif`,Jv=`#ifdef USE_ENVMAP
	#if defined( USE_BUMPMAP ) || defined( USE_NORMALMAP ) || defined( PHONG ) || defined( LAMBERT )
		#define ENV_WORLDPOS
	#endif
	#ifdef ENV_WORLDPOS
		
		varying vec3 vWorldPosition;
	#else
		varying vec3 vReflect;
		uniform float refractionRatio;
	#endif
#endif`,Kv=`#ifdef USE_ENVMAP
	#ifdef ENV_WORLDPOS
		vWorldPosition = worldPosition.xyz;
	#else
		vec3 cameraToVertex;
		if ( isOrthographic ) {
			cameraToVertex = normalize( vec3( - viewMatrix[ 0 ][ 2 ], - viewMatrix[ 1 ][ 2 ], - viewMatrix[ 2 ][ 2 ] ) );
		} else {
			cameraToVertex = normalize( worldPosition.xyz - cameraPosition );
		}
		vec3 worldNormal = inverseTransformDirection( transformedNormal, viewMatrix );
		#ifdef ENVMAP_MODE_REFLECTION
			vReflect = reflect( cameraToVertex, worldNormal );
		#else
			vReflect = refract( cameraToVertex, worldNormal, refractionRatio );
		#endif
	#endif
#endif`,$v=`#ifdef USE_FOG
	vFogDepth = - mvPosition.z;
#endif`,jv=`#ifdef USE_FOG
	varying float vFogDepth;
#endif`,e_=`#ifdef USE_FOG
	#ifdef FOG_EXP2
		float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
	#else
		float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
	#endif
	gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif`,t_=`#ifdef USE_FOG
	uniform vec3 fogColor;
	varying float vFogDepth;
	#ifdef FOG_EXP2
		uniform float fogDensity;
	#else
		uniform float fogNear;
		uniform float fogFar;
	#endif
#endif`,n_=`#ifdef USE_GRADIENTMAP
	uniform sampler2D gradientMap;
#endif
vec3 getGradientIrradiance( vec3 normal, vec3 lightDirection ) {
	float dotNL = dot( normal, lightDirection );
	vec2 coord = vec2( dotNL * 0.5 + 0.5, 0.0 );
	#ifdef USE_GRADIENTMAP
		return vec3( texture2D( gradientMap, coord ).r );
	#else
		vec2 fw = fwidth( coord ) * 0.5;
		return mix( vec3( 0.7 ), vec3( 1.0 ), smoothstep( 0.7 - fw.x, 0.7 + fw.x, coord.x ) );
	#endif
}`,i_=`#ifdef USE_LIGHTMAP
	uniform sampler2D lightMap;
	uniform float lightMapIntensity;
#endif`,s_=`LambertMaterial material;
material.diffuseColor = diffuseColor.rgb;
material.specularStrength = specularStrength;`,r_=`varying vec3 vViewPosition;
struct LambertMaterial {
	vec3 diffuseColor;
	float specularStrength;
};
void RE_Direct_Lambert( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
	float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
	vec3 irradiance = dotNL * directLight.color;
	reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
void RE_IndirectDiffuse_Lambert( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
	reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
#define RE_Direct				RE_Direct_Lambert
#define RE_IndirectDiffuse		RE_IndirectDiffuse_Lambert`,a_=`uniform bool receiveShadow;
uniform vec3 ambientLightColor;
#if defined( USE_LIGHT_PROBES )
	uniform vec3 lightProbe[ 9 ];
#endif
vec3 shGetIrradianceAt( in vec3 normal, in vec3 shCoefficients[ 9 ] ) {
	float x = normal.x, y = normal.y, z = normal.z;
	vec3 result = shCoefficients[ 0 ] * 0.886227;
	result += shCoefficients[ 1 ] * 2.0 * 0.511664 * y;
	result += shCoefficients[ 2 ] * 2.0 * 0.511664 * z;
	result += shCoefficients[ 3 ] * 2.0 * 0.511664 * x;
	result += shCoefficients[ 4 ] * 2.0 * 0.429043 * x * y;
	result += shCoefficients[ 5 ] * 2.0 * 0.429043 * y * z;
	result += shCoefficients[ 6 ] * ( 0.743125 * z * z - 0.247708 );
	result += shCoefficients[ 7 ] * 2.0 * 0.429043 * x * z;
	result += shCoefficients[ 8 ] * 0.429043 * ( x * x - y * y );
	return result;
}
vec3 getLightProbeIrradiance( const in vec3 lightProbe[ 9 ], const in vec3 normal ) {
	vec3 worldNormal = inverseTransformDirection( normal, viewMatrix );
	vec3 irradiance = shGetIrradianceAt( worldNormal, lightProbe );
	return irradiance;
}
vec3 getAmbientLightIrradiance( const in vec3 ambientLightColor ) {
	vec3 irradiance = ambientLightColor;
	return irradiance;
}
float getDistanceAttenuation( const in float lightDistance, const in float cutoffDistance, const in float decayExponent ) {
	float distanceFalloff = 1.0 / max( pow( lightDistance, decayExponent ), 0.01 );
	if ( cutoffDistance > 0.0 ) {
		distanceFalloff *= pow2( saturate( 1.0 - pow4( lightDistance / cutoffDistance ) ) );
	}
	return distanceFalloff;
}
float getSpotAttenuation( const in float coneCosine, const in float penumbraCosine, const in float angleCosine ) {
	return smoothstep( coneCosine, penumbraCosine, angleCosine );
}
#if NUM_DIR_LIGHTS > 0
	struct DirectionalLight {
		vec3 direction;
		vec3 color;
	};
	uniform DirectionalLight directionalLights[ NUM_DIR_LIGHTS ];
	void getDirectionalLightInfo( const in DirectionalLight directionalLight, out IncidentLight light ) {
		light.color = directionalLight.color;
		light.direction = directionalLight.direction;
		light.visible = true;
	}
#endif
#if NUM_POINT_LIGHTS > 0
	struct PointLight {
		vec3 position;
		vec3 color;
		float distance;
		float decay;
	};
	uniform PointLight pointLights[ NUM_POINT_LIGHTS ];
	void getPointLightInfo( const in PointLight pointLight, const in vec3 geometryPosition, out IncidentLight light ) {
		vec3 lVector = pointLight.position - geometryPosition;
		light.direction = normalize( lVector );
		float lightDistance = length( lVector );
		light.color = pointLight.color;
		light.color *= getDistanceAttenuation( lightDistance, pointLight.distance, pointLight.decay );
		light.visible = ( light.color != vec3( 0.0 ) );
	}
#endif
#if NUM_SPOT_LIGHTS > 0
	struct SpotLight {
		vec3 position;
		vec3 direction;
		vec3 color;
		float distance;
		float decay;
		float coneCos;
		float penumbraCos;
	};
	uniform SpotLight spotLights[ NUM_SPOT_LIGHTS ];
	void getSpotLightInfo( const in SpotLight spotLight, const in vec3 geometryPosition, out IncidentLight light ) {
		vec3 lVector = spotLight.position - geometryPosition;
		light.direction = normalize( lVector );
		float angleCos = dot( light.direction, spotLight.direction );
		float spotAttenuation = getSpotAttenuation( spotLight.coneCos, spotLight.penumbraCos, angleCos );
		if ( spotAttenuation > 0.0 ) {
			float lightDistance = length( lVector );
			light.color = spotLight.color * spotAttenuation;
			light.color *= getDistanceAttenuation( lightDistance, spotLight.distance, spotLight.decay );
			light.visible = ( light.color != vec3( 0.0 ) );
		} else {
			light.color = vec3( 0.0 );
			light.visible = false;
		}
	}
#endif
#if NUM_RECT_AREA_LIGHTS > 0
	struct RectAreaLight {
		vec3 color;
		vec3 position;
		vec3 halfWidth;
		vec3 halfHeight;
	};
	uniform sampler2D ltc_1;	uniform sampler2D ltc_2;
	uniform RectAreaLight rectAreaLights[ NUM_RECT_AREA_LIGHTS ];
#endif
#if NUM_HEMI_LIGHTS > 0
	struct HemisphereLight {
		vec3 direction;
		vec3 skyColor;
		vec3 groundColor;
	};
	uniform HemisphereLight hemisphereLights[ NUM_HEMI_LIGHTS ];
	vec3 getHemisphereLightIrradiance( const in HemisphereLight hemiLight, const in vec3 normal ) {
		float dotNL = dot( normal, hemiLight.direction );
		float hemiDiffuseWeight = 0.5 * dotNL + 0.5;
		vec3 irradiance = mix( hemiLight.groundColor, hemiLight.skyColor, hemiDiffuseWeight );
		return irradiance;
	}
#endif`,o_=`#ifdef USE_ENVMAP
	vec3 getIBLIrradiance( const in vec3 normal ) {
		#ifdef ENVMAP_TYPE_CUBE_UV
			vec3 worldNormal = inverseTransformDirection( normal, viewMatrix );
			vec4 envMapColor = textureCubeUV( envMap, envMapRotation * worldNormal, 1.0 );
			return PI * envMapColor.rgb * envMapIntensity;
		#else
			return vec3( 0.0 );
		#endif
	}
	vec3 getIBLRadiance( const in vec3 viewDir, const in vec3 normal, const in float roughness ) {
		#ifdef ENVMAP_TYPE_CUBE_UV
			vec3 reflectVec = reflect( - viewDir, normal );
			reflectVec = normalize( mix( reflectVec, normal, roughness * roughness) );
			reflectVec = inverseTransformDirection( reflectVec, viewMatrix );
			vec4 envMapColor = textureCubeUV( envMap, envMapRotation * reflectVec, roughness );
			return envMapColor.rgb * envMapIntensity;
		#else
			return vec3( 0.0 );
		#endif
	}
	#ifdef USE_ANISOTROPY
		vec3 getIBLAnisotropyRadiance( const in vec3 viewDir, const in vec3 normal, const in float roughness, const in vec3 bitangent, const in float anisotropy ) {
			#ifdef ENVMAP_TYPE_CUBE_UV
				vec3 bentNormal = cross( bitangent, viewDir );
				bentNormal = normalize( cross( bentNormal, bitangent ) );
				bentNormal = normalize( mix( bentNormal, normal, pow2( pow2( 1.0 - anisotropy * ( 1.0 - roughness ) ) ) ) );
				return getIBLRadiance( viewDir, bentNormal, roughness );
			#else
				return vec3( 0.0 );
			#endif
		}
	#endif
#endif`,l_=`ToonMaterial material;
material.diffuseColor = diffuseColor.rgb;`,c_=`varying vec3 vViewPosition;
struct ToonMaterial {
	vec3 diffuseColor;
};
void RE_Direct_Toon( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in ToonMaterial material, inout ReflectedLight reflectedLight ) {
	vec3 irradiance = getGradientIrradiance( geometryNormal, directLight.direction ) * directLight.color;
	reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
void RE_IndirectDiffuse_Toon( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in ToonMaterial material, inout ReflectedLight reflectedLight ) {
	reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
#define RE_Direct				RE_Direct_Toon
#define RE_IndirectDiffuse		RE_IndirectDiffuse_Toon`,h_=`BlinnPhongMaterial material;
material.diffuseColor = diffuseColor.rgb;
material.specularColor = specular;
material.specularShininess = shininess;
material.specularStrength = specularStrength;`,u_=`varying vec3 vViewPosition;
struct BlinnPhongMaterial {
	vec3 diffuseColor;
	vec3 specularColor;
	float specularShininess;
	float specularStrength;
};
void RE_Direct_BlinnPhong( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in BlinnPhongMaterial material, inout ReflectedLight reflectedLight ) {
	float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
	vec3 irradiance = dotNL * directLight.color;
	reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
	reflectedLight.directSpecular += irradiance * BRDF_BlinnPhong( directLight.direction, geometryViewDir, geometryNormal, material.specularColor, material.specularShininess ) * material.specularStrength;
}
void RE_IndirectDiffuse_BlinnPhong( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in BlinnPhongMaterial material, inout ReflectedLight reflectedLight ) {
	reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
#define RE_Direct				RE_Direct_BlinnPhong
#define RE_IndirectDiffuse		RE_IndirectDiffuse_BlinnPhong`,f_=`PhysicalMaterial material;
material.diffuseColor = diffuseColor.rgb * ( 1.0 - metalnessFactor );
vec3 dxy = max( abs( dFdx( nonPerturbedNormal ) ), abs( dFdy( nonPerturbedNormal ) ) );
float geometryRoughness = max( max( dxy.x, dxy.y ), dxy.z );
material.roughness = max( roughnessFactor, 0.0525 );material.roughness += geometryRoughness;
material.roughness = min( material.roughness, 1.0 );
#ifdef IOR
	material.ior = ior;
	#ifdef USE_SPECULAR
		float specularIntensityFactor = specularIntensity;
		vec3 specularColorFactor = specularColor;
		#ifdef USE_SPECULAR_COLORMAP
			specularColorFactor *= texture2D( specularColorMap, vSpecularColorMapUv ).rgb;
		#endif
		#ifdef USE_SPECULAR_INTENSITYMAP
			specularIntensityFactor *= texture2D( specularIntensityMap, vSpecularIntensityMapUv ).a;
		#endif
		material.specularF90 = mix( specularIntensityFactor, 1.0, metalnessFactor );
	#else
		float specularIntensityFactor = 1.0;
		vec3 specularColorFactor = vec3( 1.0 );
		material.specularF90 = 1.0;
	#endif
	material.specularColor = mix( min( pow2( ( material.ior - 1.0 ) / ( material.ior + 1.0 ) ) * specularColorFactor, vec3( 1.0 ) ) * specularIntensityFactor, diffuseColor.rgb, metalnessFactor );
#else
	material.specularColor = mix( vec3( 0.04 ), diffuseColor.rgb, metalnessFactor );
	material.specularF90 = 1.0;
#endif
#ifdef USE_CLEARCOAT
	material.clearcoat = clearcoat;
	material.clearcoatRoughness = clearcoatRoughness;
	material.clearcoatF0 = vec3( 0.04 );
	material.clearcoatF90 = 1.0;
	#ifdef USE_CLEARCOATMAP
		material.clearcoat *= texture2D( clearcoatMap, vClearcoatMapUv ).x;
	#endif
	#ifdef USE_CLEARCOAT_ROUGHNESSMAP
		material.clearcoatRoughness *= texture2D( clearcoatRoughnessMap, vClearcoatRoughnessMapUv ).y;
	#endif
	material.clearcoat = saturate( material.clearcoat );	material.clearcoatRoughness = max( material.clearcoatRoughness, 0.0525 );
	material.clearcoatRoughness += geometryRoughness;
	material.clearcoatRoughness = min( material.clearcoatRoughness, 1.0 );
#endif
#ifdef USE_DISPERSION
	material.dispersion = dispersion;
#endif
#ifdef USE_IRIDESCENCE
	material.iridescence = iridescence;
	material.iridescenceIOR = iridescenceIOR;
	#ifdef USE_IRIDESCENCEMAP
		material.iridescence *= texture2D( iridescenceMap, vIridescenceMapUv ).r;
	#endif
	#ifdef USE_IRIDESCENCE_THICKNESSMAP
		material.iridescenceThickness = (iridescenceThicknessMaximum - iridescenceThicknessMinimum) * texture2D( iridescenceThicknessMap, vIridescenceThicknessMapUv ).g + iridescenceThicknessMinimum;
	#else
		material.iridescenceThickness = iridescenceThicknessMaximum;
	#endif
#endif
#ifdef USE_SHEEN
	material.sheenColor = sheenColor;
	#ifdef USE_SHEEN_COLORMAP
		material.sheenColor *= texture2D( sheenColorMap, vSheenColorMapUv ).rgb;
	#endif
	material.sheenRoughness = clamp( sheenRoughness, 0.07, 1.0 );
	#ifdef USE_SHEEN_ROUGHNESSMAP
		material.sheenRoughness *= texture2D( sheenRoughnessMap, vSheenRoughnessMapUv ).a;
	#endif
#endif
#ifdef USE_ANISOTROPY
	#ifdef USE_ANISOTROPYMAP
		mat2 anisotropyMat = mat2( anisotropyVector.x, anisotropyVector.y, - anisotropyVector.y, anisotropyVector.x );
		vec3 anisotropyPolar = texture2D( anisotropyMap, vAnisotropyMapUv ).rgb;
		vec2 anisotropyV = anisotropyMat * normalize( 2.0 * anisotropyPolar.rg - vec2( 1.0 ) ) * anisotropyPolar.b;
	#else
		vec2 anisotropyV = anisotropyVector;
	#endif
	material.anisotropy = length( anisotropyV );
	if( material.anisotropy == 0.0 ) {
		anisotropyV = vec2( 1.0, 0.0 );
	} else {
		anisotropyV /= material.anisotropy;
		material.anisotropy = saturate( material.anisotropy );
	}
	material.alphaT = mix( pow2( material.roughness ), 1.0, pow2( material.anisotropy ) );
	material.anisotropyT = tbn[ 0 ] * anisotropyV.x + tbn[ 1 ] * anisotropyV.y;
	material.anisotropyB = tbn[ 1 ] * anisotropyV.x - tbn[ 0 ] * anisotropyV.y;
#endif`,d_=`struct PhysicalMaterial {
	vec3 diffuseColor;
	float roughness;
	vec3 specularColor;
	float specularF90;
	float dispersion;
	#ifdef USE_CLEARCOAT
		float clearcoat;
		float clearcoatRoughness;
		vec3 clearcoatF0;
		float clearcoatF90;
	#endif
	#ifdef USE_IRIDESCENCE
		float iridescence;
		float iridescenceIOR;
		float iridescenceThickness;
		vec3 iridescenceFresnel;
		vec3 iridescenceF0;
	#endif
	#ifdef USE_SHEEN
		vec3 sheenColor;
		float sheenRoughness;
	#endif
	#ifdef IOR
		float ior;
	#endif
	#ifdef USE_TRANSMISSION
		float transmission;
		float transmissionAlpha;
		float thickness;
		float attenuationDistance;
		vec3 attenuationColor;
	#endif
	#ifdef USE_ANISOTROPY
		float anisotropy;
		float alphaT;
		vec3 anisotropyT;
		vec3 anisotropyB;
	#endif
};
vec3 clearcoatSpecularDirect = vec3( 0.0 );
vec3 clearcoatSpecularIndirect = vec3( 0.0 );
vec3 sheenSpecularDirect = vec3( 0.0 );
vec3 sheenSpecularIndirect = vec3(0.0 );
vec3 Schlick_to_F0( const in vec3 f, const in float f90, const in float dotVH ) {
    float x = clamp( 1.0 - dotVH, 0.0, 1.0 );
    float x2 = x * x;
    float x5 = clamp( x * x2 * x2, 0.0, 0.9999 );
    return ( f - vec3( f90 ) * x5 ) / ( 1.0 - x5 );
}
float V_GGX_SmithCorrelated( const in float alpha, const in float dotNL, const in float dotNV ) {
	float a2 = pow2( alpha );
	float gv = dotNL * sqrt( a2 + ( 1.0 - a2 ) * pow2( dotNV ) );
	float gl = dotNV * sqrt( a2 + ( 1.0 - a2 ) * pow2( dotNL ) );
	return 0.5 / max( gv + gl, EPSILON );
}
float D_GGX( const in float alpha, const in float dotNH ) {
	float a2 = pow2( alpha );
	float denom = pow2( dotNH ) * ( a2 - 1.0 ) + 1.0;
	return RECIPROCAL_PI * a2 / pow2( denom );
}
#ifdef USE_ANISOTROPY
	float V_GGX_SmithCorrelated_Anisotropic( const in float alphaT, const in float alphaB, const in float dotTV, const in float dotBV, const in float dotTL, const in float dotBL, const in float dotNV, const in float dotNL ) {
		float gv = dotNL * length( vec3( alphaT * dotTV, alphaB * dotBV, dotNV ) );
		float gl = dotNV * length( vec3( alphaT * dotTL, alphaB * dotBL, dotNL ) );
		float v = 0.5 / ( gv + gl );
		return saturate(v);
	}
	float D_GGX_Anisotropic( const in float alphaT, const in float alphaB, const in float dotNH, const in float dotTH, const in float dotBH ) {
		float a2 = alphaT * alphaB;
		highp vec3 v = vec3( alphaB * dotTH, alphaT * dotBH, a2 * dotNH );
		highp float v2 = dot( v, v );
		float w2 = a2 / v2;
		return RECIPROCAL_PI * a2 * pow2 ( w2 );
	}
#endif
#ifdef USE_CLEARCOAT
	vec3 BRDF_GGX_Clearcoat( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, const in PhysicalMaterial material) {
		vec3 f0 = material.clearcoatF0;
		float f90 = material.clearcoatF90;
		float roughness = material.clearcoatRoughness;
		float alpha = pow2( roughness );
		vec3 halfDir = normalize( lightDir + viewDir );
		float dotNL = saturate( dot( normal, lightDir ) );
		float dotNV = saturate( dot( normal, viewDir ) );
		float dotNH = saturate( dot( normal, halfDir ) );
		float dotVH = saturate( dot( viewDir, halfDir ) );
		vec3 F = F_Schlick( f0, f90, dotVH );
		float V = V_GGX_SmithCorrelated( alpha, dotNL, dotNV );
		float D = D_GGX( alpha, dotNH );
		return F * ( V * D );
	}
#endif
vec3 BRDF_GGX( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, const in PhysicalMaterial material ) {
	vec3 f0 = material.specularColor;
	float f90 = material.specularF90;
	float roughness = material.roughness;
	float alpha = pow2( roughness );
	vec3 halfDir = normalize( lightDir + viewDir );
	float dotNL = saturate( dot( normal, lightDir ) );
	float dotNV = saturate( dot( normal, viewDir ) );
	float dotNH = saturate( dot( normal, halfDir ) );
	float dotVH = saturate( dot( viewDir, halfDir ) );
	vec3 F = F_Schlick( f0, f90, dotVH );
	#ifdef USE_IRIDESCENCE
		F = mix( F, material.iridescenceFresnel, material.iridescence );
	#endif
	#ifdef USE_ANISOTROPY
		float dotTL = dot( material.anisotropyT, lightDir );
		float dotTV = dot( material.anisotropyT, viewDir );
		float dotTH = dot( material.anisotropyT, halfDir );
		float dotBL = dot( material.anisotropyB, lightDir );
		float dotBV = dot( material.anisotropyB, viewDir );
		float dotBH = dot( material.anisotropyB, halfDir );
		float V = V_GGX_SmithCorrelated_Anisotropic( material.alphaT, alpha, dotTV, dotBV, dotTL, dotBL, dotNV, dotNL );
		float D = D_GGX_Anisotropic( material.alphaT, alpha, dotNH, dotTH, dotBH );
	#else
		float V = V_GGX_SmithCorrelated( alpha, dotNL, dotNV );
		float D = D_GGX( alpha, dotNH );
	#endif
	return F * ( V * D );
}
vec2 LTC_Uv( const in vec3 N, const in vec3 V, const in float roughness ) {
	const float LUT_SIZE = 64.0;
	const float LUT_SCALE = ( LUT_SIZE - 1.0 ) / LUT_SIZE;
	const float LUT_BIAS = 0.5 / LUT_SIZE;
	float dotNV = saturate( dot( N, V ) );
	vec2 uv = vec2( roughness, sqrt( 1.0 - dotNV ) );
	uv = uv * LUT_SCALE + LUT_BIAS;
	return uv;
}
float LTC_ClippedSphereFormFactor( const in vec3 f ) {
	float l = length( f );
	return max( ( l * l + f.z ) / ( l + 1.0 ), 0.0 );
}
vec3 LTC_EdgeVectorFormFactor( const in vec3 v1, const in vec3 v2 ) {
	float x = dot( v1, v2 );
	float y = abs( x );
	float a = 0.8543985 + ( 0.4965155 + 0.0145206 * y ) * y;
	float b = 3.4175940 + ( 4.1616724 + y ) * y;
	float v = a / b;
	float theta_sintheta = ( x > 0.0 ) ? v : 0.5 * inversesqrt( max( 1.0 - x * x, 1e-7 ) ) - v;
	return cross( v1, v2 ) * theta_sintheta;
}
vec3 LTC_Evaluate( const in vec3 N, const in vec3 V, const in vec3 P, const in mat3 mInv, const in vec3 rectCoords[ 4 ] ) {
	vec3 v1 = rectCoords[ 1 ] - rectCoords[ 0 ];
	vec3 v2 = rectCoords[ 3 ] - rectCoords[ 0 ];
	vec3 lightNormal = cross( v1, v2 );
	if( dot( lightNormal, P - rectCoords[ 0 ] ) < 0.0 ) return vec3( 0.0 );
	vec3 T1, T2;
	T1 = normalize( V - N * dot( V, N ) );
	T2 = - cross( N, T1 );
	mat3 mat = mInv * transposeMat3( mat3( T1, T2, N ) );
	vec3 coords[ 4 ];
	coords[ 0 ] = mat * ( rectCoords[ 0 ] - P );
	coords[ 1 ] = mat * ( rectCoords[ 1 ] - P );
	coords[ 2 ] = mat * ( rectCoords[ 2 ] - P );
	coords[ 3 ] = mat * ( rectCoords[ 3 ] - P );
	coords[ 0 ] = normalize( coords[ 0 ] );
	coords[ 1 ] = normalize( coords[ 1 ] );
	coords[ 2 ] = normalize( coords[ 2 ] );
	coords[ 3 ] = normalize( coords[ 3 ] );
	vec3 vectorFormFactor = vec3( 0.0 );
	vectorFormFactor += LTC_EdgeVectorFormFactor( coords[ 0 ], coords[ 1 ] );
	vectorFormFactor += LTC_EdgeVectorFormFactor( coords[ 1 ], coords[ 2 ] );
	vectorFormFactor += LTC_EdgeVectorFormFactor( coords[ 2 ], coords[ 3 ] );
	vectorFormFactor += LTC_EdgeVectorFormFactor( coords[ 3 ], coords[ 0 ] );
	float result = LTC_ClippedSphereFormFactor( vectorFormFactor );
	return vec3( result );
}
#if defined( USE_SHEEN )
float D_Charlie( float roughness, float dotNH ) {
	float alpha = pow2( roughness );
	float invAlpha = 1.0 / alpha;
	float cos2h = dotNH * dotNH;
	float sin2h = max( 1.0 - cos2h, 0.0078125 );
	return ( 2.0 + invAlpha ) * pow( sin2h, invAlpha * 0.5 ) / ( 2.0 * PI );
}
float V_Neubelt( float dotNV, float dotNL ) {
	return saturate( 1.0 / ( 4.0 * ( dotNL + dotNV - dotNL * dotNV ) ) );
}
vec3 BRDF_Sheen( const in vec3 lightDir, const in vec3 viewDir, const in vec3 normal, vec3 sheenColor, const in float sheenRoughness ) {
	vec3 halfDir = normalize( lightDir + viewDir );
	float dotNL = saturate( dot( normal, lightDir ) );
	float dotNV = saturate( dot( normal, viewDir ) );
	float dotNH = saturate( dot( normal, halfDir ) );
	float D = D_Charlie( sheenRoughness, dotNH );
	float V = V_Neubelt( dotNV, dotNL );
	return sheenColor * ( D * V );
}
#endif
float IBLSheenBRDF( const in vec3 normal, const in vec3 viewDir, const in float roughness ) {
	float dotNV = saturate( dot( normal, viewDir ) );
	float r2 = roughness * roughness;
	float a = roughness < 0.25 ? -339.2 * r2 + 161.4 * roughness - 25.9 : -8.48 * r2 + 14.3 * roughness - 9.95;
	float b = roughness < 0.25 ? 44.0 * r2 - 23.7 * roughness + 3.26 : 1.97 * r2 - 3.27 * roughness + 0.72;
	float DG = exp( a * dotNV + b ) + ( roughness < 0.25 ? 0.0 : 0.1 * ( roughness - 0.25 ) );
	return saturate( DG * RECIPROCAL_PI );
}
vec2 DFGApprox( const in vec3 normal, const in vec3 viewDir, const in float roughness ) {
	float dotNV = saturate( dot( normal, viewDir ) );
	const vec4 c0 = vec4( - 1, - 0.0275, - 0.572, 0.022 );
	const vec4 c1 = vec4( 1, 0.0425, 1.04, - 0.04 );
	vec4 r = roughness * c0 + c1;
	float a004 = min( r.x * r.x, exp2( - 9.28 * dotNV ) ) * r.x + r.y;
	vec2 fab = vec2( - 1.04, 1.04 ) * a004 + r.zw;
	return fab;
}
vec3 EnvironmentBRDF( const in vec3 normal, const in vec3 viewDir, const in vec3 specularColor, const in float specularF90, const in float roughness ) {
	vec2 fab = DFGApprox( normal, viewDir, roughness );
	return specularColor * fab.x + specularF90 * fab.y;
}
#ifdef USE_IRIDESCENCE
void computeMultiscatteringIridescence( const in vec3 normal, const in vec3 viewDir, const in vec3 specularColor, const in float specularF90, const in float iridescence, const in vec3 iridescenceF0, const in float roughness, inout vec3 singleScatter, inout vec3 multiScatter ) {
#else
void computeMultiscattering( const in vec3 normal, const in vec3 viewDir, const in vec3 specularColor, const in float specularF90, const in float roughness, inout vec3 singleScatter, inout vec3 multiScatter ) {
#endif
	vec2 fab = DFGApprox( normal, viewDir, roughness );
	#ifdef USE_IRIDESCENCE
		vec3 Fr = mix( specularColor, iridescenceF0, iridescence );
	#else
		vec3 Fr = specularColor;
	#endif
	vec3 FssEss = Fr * fab.x + specularF90 * fab.y;
	float Ess = fab.x + fab.y;
	float Ems = 1.0 - Ess;
	vec3 Favg = Fr + ( 1.0 - Fr ) * 0.047619;	vec3 Fms = FssEss * Favg / ( 1.0 - Ems * Favg );
	singleScatter += FssEss;
	multiScatter += Fms * Ems;
}
#if NUM_RECT_AREA_LIGHTS > 0
	void RE_Direct_RectArea_Physical( const in RectAreaLight rectAreaLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
		vec3 normal = geometryNormal;
		vec3 viewDir = geometryViewDir;
		vec3 position = geometryPosition;
		vec3 lightPos = rectAreaLight.position;
		vec3 halfWidth = rectAreaLight.halfWidth;
		vec3 halfHeight = rectAreaLight.halfHeight;
		vec3 lightColor = rectAreaLight.color;
		float roughness = material.roughness;
		vec3 rectCoords[ 4 ];
		rectCoords[ 0 ] = lightPos + halfWidth - halfHeight;		rectCoords[ 1 ] = lightPos - halfWidth - halfHeight;
		rectCoords[ 2 ] = lightPos - halfWidth + halfHeight;
		rectCoords[ 3 ] = lightPos + halfWidth + halfHeight;
		vec2 uv = LTC_Uv( normal, viewDir, roughness );
		vec4 t1 = texture2D( ltc_1, uv );
		vec4 t2 = texture2D( ltc_2, uv );
		mat3 mInv = mat3(
			vec3( t1.x, 0, t1.y ),
			vec3(    0, 1,    0 ),
			vec3( t1.z, 0, t1.w )
		);
		vec3 fresnel = ( material.specularColor * t2.x + ( vec3( 1.0 ) - material.specularColor ) * t2.y );
		reflectedLight.directSpecular += lightColor * fresnel * LTC_Evaluate( normal, viewDir, position, mInv, rectCoords );
		reflectedLight.directDiffuse += lightColor * material.diffuseColor * LTC_Evaluate( normal, viewDir, position, mat3( 1.0 ), rectCoords );
	}
#endif
void RE_Direct_Physical( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
	float dotNL = saturate( dot( geometryNormal, directLight.direction ) );
	vec3 irradiance = dotNL * directLight.color;
	#ifdef USE_CLEARCOAT
		float dotNLcc = saturate( dot( geometryClearcoatNormal, directLight.direction ) );
		vec3 ccIrradiance = dotNLcc * directLight.color;
		clearcoatSpecularDirect += ccIrradiance * BRDF_GGX_Clearcoat( directLight.direction, geometryViewDir, geometryClearcoatNormal, material );
	#endif
	#ifdef USE_SHEEN
		sheenSpecularDirect += irradiance * BRDF_Sheen( directLight.direction, geometryViewDir, geometryNormal, material.sheenColor, material.sheenRoughness );
	#endif
	reflectedLight.directSpecular += irradiance * BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );
	reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
void RE_IndirectDiffuse_Physical( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
	reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
void RE_IndirectSpecular_Physical( const in vec3 radiance, const in vec3 irradiance, const in vec3 clearcoatRadiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
	#ifdef USE_CLEARCOAT
		clearcoatSpecularIndirect += clearcoatRadiance * EnvironmentBRDF( geometryClearcoatNormal, geometryViewDir, material.clearcoatF0, material.clearcoatF90, material.clearcoatRoughness );
	#endif
	#ifdef USE_SHEEN
		sheenSpecularIndirect += irradiance * material.sheenColor * IBLSheenBRDF( geometryNormal, geometryViewDir, material.sheenRoughness );
	#endif
	vec3 singleScattering = vec3( 0.0 );
	vec3 multiScattering = vec3( 0.0 );
	vec3 cosineWeightedIrradiance = irradiance * RECIPROCAL_PI;
	#ifdef USE_IRIDESCENCE
		computeMultiscatteringIridescence( geometryNormal, geometryViewDir, material.specularColor, material.specularF90, material.iridescence, material.iridescenceFresnel, material.roughness, singleScattering, multiScattering );
	#else
		computeMultiscattering( geometryNormal, geometryViewDir, material.specularColor, material.specularF90, material.roughness, singleScattering, multiScattering );
	#endif
	vec3 totalScattering = singleScattering + multiScattering;
	vec3 diffuse = material.diffuseColor * ( 1.0 - max( max( totalScattering.r, totalScattering.g ), totalScattering.b ) );
	reflectedLight.indirectSpecular += radiance * singleScattering;
	reflectedLight.indirectSpecular += multiScattering * cosineWeightedIrradiance;
	reflectedLight.indirectDiffuse += diffuse * cosineWeightedIrradiance;
}
#define RE_Direct				RE_Direct_Physical
#define RE_Direct_RectArea		RE_Direct_RectArea_Physical
#define RE_IndirectDiffuse		RE_IndirectDiffuse_Physical
#define RE_IndirectSpecular		RE_IndirectSpecular_Physical
float computeSpecularOcclusion( const in float dotNV, const in float ambientOcclusion, const in float roughness ) {
	return saturate( pow( dotNV + ambientOcclusion, exp2( - 16.0 * roughness - 1.0 ) ) - 1.0 + ambientOcclusion );
}`,p_=`
vec3 geometryPosition = - vViewPosition;
vec3 geometryNormal = normal;
vec3 geometryViewDir = ( isOrthographic ) ? vec3( 0, 0, 1 ) : normalize( vViewPosition );
vec3 geometryClearcoatNormal = vec3( 0.0 );
#ifdef USE_CLEARCOAT
	geometryClearcoatNormal = clearcoatNormal;
#endif
#ifdef USE_IRIDESCENCE
	float dotNVi = saturate( dot( normal, geometryViewDir ) );
	if ( material.iridescenceThickness == 0.0 ) {
		material.iridescence = 0.0;
	} else {
		material.iridescence = saturate( material.iridescence );
	}
	if ( material.iridescence > 0.0 ) {
		material.iridescenceFresnel = evalIridescence( 1.0, material.iridescenceIOR, dotNVi, material.iridescenceThickness, material.specularColor );
		material.iridescenceF0 = Schlick_to_F0( material.iridescenceFresnel, 1.0, dotNVi );
	}
#endif
IncidentLight directLight;
#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )
	PointLight pointLight;
	#if defined( USE_SHADOWMAP ) && NUM_POINT_LIGHT_SHADOWS > 0
	PointLightShadow pointLightShadow;
	#endif
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {
		pointLight = pointLights[ i ];
		getPointLightInfo( pointLight, geometryPosition, directLight );
		#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_POINT_LIGHT_SHADOWS )
		pointLightShadow = pointLightShadows[ i ];
		directLight.color *= ( directLight.visible && receiveShadow ) ? getPointShadow( pointShadowMap[ i ], pointLightShadow.shadowMapSize, pointLightShadow.shadowIntensity, pointLightShadow.shadowBias, pointLightShadow.shadowRadius, vPointShadowCoord[ i ], pointLightShadow.shadowCameraNear, pointLightShadow.shadowCameraFar ) : 1.0;
		#endif
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
	#pragma unroll_loop_end
#endif
#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )
	SpotLight spotLight;
	vec4 spotColor;
	vec3 spotLightCoord;
	bool inSpotLightMap;
	#if defined( USE_SHADOWMAP ) && NUM_SPOT_LIGHT_SHADOWS > 0
	SpotLightShadow spotLightShadow;
	#endif
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_SPOT_LIGHTS; i ++ ) {
		spotLight = spotLights[ i ];
		getSpotLightInfo( spotLight, geometryPosition, directLight );
		#if ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS )
		#define SPOT_LIGHT_MAP_INDEX UNROLLED_LOOP_INDEX
		#elif ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS )
		#define SPOT_LIGHT_MAP_INDEX NUM_SPOT_LIGHT_MAPS
		#else
		#define SPOT_LIGHT_MAP_INDEX ( UNROLLED_LOOP_INDEX - NUM_SPOT_LIGHT_SHADOWS + NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS )
		#endif
		#if ( SPOT_LIGHT_MAP_INDEX < NUM_SPOT_LIGHT_MAPS )
			spotLightCoord = vSpotLightCoord[ i ].xyz / vSpotLightCoord[ i ].w;
			inSpotLightMap = all( lessThan( abs( spotLightCoord * 2. - 1. ), vec3( 1.0 ) ) );
			spotColor = texture2D( spotLightMap[ SPOT_LIGHT_MAP_INDEX ], spotLightCoord.xy );
			directLight.color = inSpotLightMap ? directLight.color * spotColor.rgb : directLight.color;
		#endif
		#undef SPOT_LIGHT_MAP_INDEX
		#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS )
		spotLightShadow = spotLightShadows[ i ];
		directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( spotShadowMap[ i ], spotLightShadow.shadowMapSize, spotLightShadow.shadowIntensity, spotLightShadow.shadowBias, spotLightShadow.shadowRadius, vSpotLightCoord[ i ] ) : 1.0;
		#endif
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
	#pragma unroll_loop_end
#endif
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
	DirectionalLight directionalLight;
	#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
	DirectionalLightShadow directionalLightShadow;
	#endif
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
		directionalLight = directionalLights[ i ];
		getDirectionalLightInfo( directionalLight, directLight );
		#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS )
		directionalLightShadow = directionalLightShadows[ i ];
		directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;
		#endif
		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
	#pragma unroll_loop_end
#endif
#if ( NUM_RECT_AREA_LIGHTS > 0 ) && defined( RE_Direct_RectArea )
	RectAreaLight rectAreaLight;
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_RECT_AREA_LIGHTS; i ++ ) {
		rectAreaLight = rectAreaLights[ i ];
		RE_Direct_RectArea( rectAreaLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
	}
	#pragma unroll_loop_end
#endif
#if defined( RE_IndirectDiffuse )
	vec3 iblIrradiance = vec3( 0.0 );
	vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );
	#if defined( USE_LIGHT_PROBES )
		irradiance += getLightProbeIrradiance( lightProbe, geometryNormal );
	#endif
	#if ( NUM_HEMI_LIGHTS > 0 )
		#pragma unroll_loop_start
		for ( int i = 0; i < NUM_HEMI_LIGHTS; i ++ ) {
			irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal );
		}
		#pragma unroll_loop_end
	#endif
#endif
#if defined( RE_IndirectSpecular )
	vec3 radiance = vec3( 0.0 );
	vec3 clearcoatRadiance = vec3( 0.0 );
#endif`,m_=`#if defined( RE_IndirectDiffuse )
	#ifdef USE_LIGHTMAP
		vec4 lightMapTexel = texture2D( lightMap, vLightMapUv );
		vec3 lightMapIrradiance = lightMapTexel.rgb * lightMapIntensity;
		irradiance += lightMapIrradiance;
	#endif
	#if defined( USE_ENVMAP ) && defined( STANDARD ) && defined( ENVMAP_TYPE_CUBE_UV )
		iblIrradiance += getIBLIrradiance( geometryNormal );
	#endif
#endif
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
	#ifdef USE_ANISOTROPY
		radiance += getIBLAnisotropyRadiance( geometryViewDir, geometryNormal, material.roughness, material.anisotropyB, material.anisotropy );
	#else
		radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );
	#endif
	#ifdef USE_CLEARCOAT
		clearcoatRadiance += getIBLRadiance( geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness );
	#endif
#endif`,g_=`#if defined( RE_IndirectDiffuse )
	RE_IndirectDiffuse( irradiance, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
#endif
#if defined( RE_IndirectSpecular )
	RE_IndirectSpecular( radiance, iblIrradiance, clearcoatRadiance, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
#endif`,v_=`#if defined( USE_LOGDEPTHBUF )
	gl_FragDepth = vIsPerspective == 0.0 ? gl_FragCoord.z : log2( vFragDepth ) * logDepthBufFC * 0.5;
#endif`,__=`#if defined( USE_LOGDEPTHBUF )
	uniform float logDepthBufFC;
	varying float vFragDepth;
	varying float vIsPerspective;
#endif`,x_=`#ifdef USE_LOGDEPTHBUF
	varying float vFragDepth;
	varying float vIsPerspective;
#endif`,A_=`#ifdef USE_LOGDEPTHBUF
	vFragDepth = 1.0 + gl_Position.w;
	vIsPerspective = float( isPerspectiveMatrix( projectionMatrix ) );
#endif`,y_=`#ifdef USE_MAP
	vec4 sampledDiffuseColor = texture2D( map, vMapUv );
	#ifdef DECODE_VIDEO_TEXTURE
		sampledDiffuseColor = vec4( mix( pow( sampledDiffuseColor.rgb * 0.9478672986 + vec3( 0.0521327014 ), vec3( 2.4 ) ), sampledDiffuseColor.rgb * 0.0773993808, vec3( lessThanEqual( sampledDiffuseColor.rgb, vec3( 0.04045 ) ) ) ), sampledDiffuseColor.w );
	
	#endif
	diffuseColor *= sampledDiffuseColor;
#endif`,M_=`#ifdef USE_MAP
	uniform sampler2D map;
#endif`,S_=`#if defined( USE_MAP ) || defined( USE_ALPHAMAP )
	#if defined( USE_POINTS_UV )
		vec2 uv = vUv;
	#else
		vec2 uv = ( uvTransform * vec3( gl_PointCoord.x, 1.0 - gl_PointCoord.y, 1 ) ).xy;
	#endif
#endif
#ifdef USE_MAP
	diffuseColor *= texture2D( map, uv );
#endif
#ifdef USE_ALPHAMAP
	diffuseColor.a *= texture2D( alphaMap, uv ).g;
#endif`,b_=`#if defined( USE_POINTS_UV )
	varying vec2 vUv;
#else
	#if defined( USE_MAP ) || defined( USE_ALPHAMAP )
		uniform mat3 uvTransform;
	#endif
#endif
#ifdef USE_MAP
	uniform sampler2D map;
#endif
#ifdef USE_ALPHAMAP
	uniform sampler2D alphaMap;
#endif`,E_=`float metalnessFactor = metalness;
#ifdef USE_METALNESSMAP
	vec4 texelMetalness = texture2D( metalnessMap, vMetalnessMapUv );
	metalnessFactor *= texelMetalness.b;
#endif`,w_=`#ifdef USE_METALNESSMAP
	uniform sampler2D metalnessMap;
#endif`,T_=`#ifdef USE_INSTANCING_MORPH
	float morphTargetInfluences[ MORPHTARGETS_COUNT ];
	float morphTargetBaseInfluence = texelFetch( morphTexture, ivec2( 0, gl_InstanceID ), 0 ).r;
	for ( int i = 0; i < MORPHTARGETS_COUNT; i ++ ) {
		morphTargetInfluences[i] =  texelFetch( morphTexture, ivec2( i + 1, gl_InstanceID ), 0 ).r;
	}
#endif`,C_=`#if defined( USE_MORPHCOLORS )
	vColor *= morphTargetBaseInfluence;
	for ( int i = 0; i < MORPHTARGETS_COUNT; i ++ ) {
		#if defined( USE_COLOR_ALPHA )
			if ( morphTargetInfluences[ i ] != 0.0 ) vColor += getMorph( gl_VertexID, i, 2 ) * morphTargetInfluences[ i ];
		#elif defined( USE_COLOR )
			if ( morphTargetInfluences[ i ] != 0.0 ) vColor += getMorph( gl_VertexID, i, 2 ).rgb * morphTargetInfluences[ i ];
		#endif
	}
#endif`,R_=`#ifdef USE_MORPHNORMALS
	objectNormal *= morphTargetBaseInfluence;
	for ( int i = 0; i < MORPHTARGETS_COUNT; i ++ ) {
		if ( morphTargetInfluences[ i ] != 0.0 ) objectNormal += getMorph( gl_VertexID, i, 1 ).xyz * morphTargetInfluences[ i ];
	}
#endif`,I_=`#ifdef USE_MORPHTARGETS
	#ifndef USE_INSTANCING_MORPH
		uniform float morphTargetBaseInfluence;
		uniform float morphTargetInfluences[ MORPHTARGETS_COUNT ];
	#endif
	uniform sampler2DArray morphTargetsTexture;
	uniform ivec2 morphTargetsTextureSize;
	vec4 getMorph( const in int vertexIndex, const in int morphTargetIndex, const in int offset ) {
		int texelIndex = vertexIndex * MORPHTARGETS_TEXTURE_STRIDE + offset;
		int y = texelIndex / morphTargetsTextureSize.x;
		int x = texelIndex - y * morphTargetsTextureSize.x;
		ivec3 morphUV = ivec3( x, y, morphTargetIndex );
		return texelFetch( morphTargetsTexture, morphUV, 0 );
	}
#endif`,L_=`#ifdef USE_MORPHTARGETS
	transformed *= morphTargetBaseInfluence;
	for ( int i = 0; i < MORPHTARGETS_COUNT; i ++ ) {
		if ( morphTargetInfluences[ i ] != 0.0 ) transformed += getMorph( gl_VertexID, i, 0 ).xyz * morphTargetInfluences[ i ];
	}
#endif`,P_=`float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;
#ifdef FLAT_SHADED
	vec3 fdx = dFdx( vViewPosition );
	vec3 fdy = dFdy( vViewPosition );
	vec3 normal = normalize( cross( fdx, fdy ) );
#else
	vec3 normal = normalize( vNormal );
	#ifdef DOUBLE_SIDED
		normal *= faceDirection;
	#endif
#endif
#if defined( USE_NORMALMAP_TANGENTSPACE ) || defined( USE_CLEARCOAT_NORMALMAP ) || defined( USE_ANISOTROPY )
	#ifdef USE_TANGENT
		mat3 tbn = mat3( normalize( vTangent ), normalize( vBitangent ), normal );
	#else
		mat3 tbn = getTangentFrame( - vViewPosition, normal,
		#if defined( USE_NORMALMAP )
			vNormalMapUv
		#elif defined( USE_CLEARCOAT_NORMALMAP )
			vClearcoatNormalMapUv
		#else
			vUv
		#endif
		);
	#endif
	#if defined( DOUBLE_SIDED ) && ! defined( FLAT_SHADED )
		tbn[0] *= faceDirection;
		tbn[1] *= faceDirection;
	#endif
#endif
#ifdef USE_CLEARCOAT_NORMALMAP
	#ifdef USE_TANGENT
		mat3 tbn2 = mat3( normalize( vTangent ), normalize( vBitangent ), normal );
	#else
		mat3 tbn2 = getTangentFrame( - vViewPosition, normal, vClearcoatNormalMapUv );
	#endif
	#if defined( DOUBLE_SIDED ) && ! defined( FLAT_SHADED )
		tbn2[0] *= faceDirection;
		tbn2[1] *= faceDirection;
	#endif
#endif
vec3 nonPerturbedNormal = normal;`,D_=`#ifdef USE_NORMALMAP_OBJECTSPACE
	normal = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
	#ifdef FLIP_SIDED
		normal = - normal;
	#endif
	#ifdef DOUBLE_SIDED
		normal = normal * faceDirection;
	#endif
	normal = normalize( normalMatrix * normal );
#elif defined( USE_NORMALMAP_TANGENTSPACE )
	vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
	mapN.xy *= normalScale;
	normal = normalize( tbn * mapN );
#elif defined( USE_BUMPMAP )
	normal = perturbNormalArb( - vViewPosition, normal, dHdxy_fwd(), faceDirection );
#endif`,U_=`#ifndef FLAT_SHADED
	varying vec3 vNormal;
	#ifdef USE_TANGENT
		varying vec3 vTangent;
		varying vec3 vBitangent;
	#endif
#endif`,N_=`#ifndef FLAT_SHADED
	varying vec3 vNormal;
	#ifdef USE_TANGENT
		varying vec3 vTangent;
		varying vec3 vBitangent;
	#endif
#endif`,O_=`#ifndef FLAT_SHADED
	vNormal = normalize( transformedNormal );
	#ifdef USE_TANGENT
		vTangent = normalize( transformedTangent );
		vBitangent = normalize( cross( vNormal, vTangent ) * tangent.w );
	#endif
#endif`,F_=`#ifdef USE_NORMALMAP
	uniform sampler2D normalMap;
	uniform vec2 normalScale;
#endif
#ifdef USE_NORMALMAP_OBJECTSPACE
	uniform mat3 normalMatrix;
#endif
#if ! defined ( USE_TANGENT ) && ( defined ( USE_NORMALMAP_TANGENTSPACE ) || defined ( USE_CLEARCOAT_NORMALMAP ) || defined( USE_ANISOTROPY ) )
	mat3 getTangentFrame( vec3 eye_pos, vec3 surf_norm, vec2 uv ) {
		vec3 q0 = dFdx( eye_pos.xyz );
		vec3 q1 = dFdy( eye_pos.xyz );
		vec2 st0 = dFdx( uv.st );
		vec2 st1 = dFdy( uv.st );
		vec3 N = surf_norm;
		vec3 q1perp = cross( q1, N );
		vec3 q0perp = cross( N, q0 );
		vec3 T = q1perp * st0.x + q0perp * st1.x;
		vec3 B = q1perp * st0.y + q0perp * st1.y;
		float det = max( dot( T, T ), dot( B, B ) );
		float scale = ( det == 0.0 ) ? 0.0 : inversesqrt( det );
		return mat3( T * scale, B * scale, N );
	}
#endif`,B_=`#ifdef USE_CLEARCOAT
	vec3 clearcoatNormal = nonPerturbedNormal;
#endif`,z_=`#ifdef USE_CLEARCOAT_NORMALMAP
	vec3 clearcoatMapN = texture2D( clearcoatNormalMap, vClearcoatNormalMapUv ).xyz * 2.0 - 1.0;
	clearcoatMapN.xy *= clearcoatNormalScale;
	clearcoatNormal = normalize( tbn2 * clearcoatMapN );
#endif`,k_=`#ifdef USE_CLEARCOATMAP
	uniform sampler2D clearcoatMap;
#endif
#ifdef USE_CLEARCOAT_NORMALMAP
	uniform sampler2D clearcoatNormalMap;
	uniform vec2 clearcoatNormalScale;
#endif
#ifdef USE_CLEARCOAT_ROUGHNESSMAP
	uniform sampler2D clearcoatRoughnessMap;
#endif`,V_=`#ifdef USE_IRIDESCENCEMAP
	uniform sampler2D iridescenceMap;
#endif
#ifdef USE_IRIDESCENCE_THICKNESSMAP
	uniform sampler2D iridescenceThicknessMap;
#endif`,H_=`#ifdef OPAQUE
diffuseColor.a = 1.0;
#endif
#ifdef USE_TRANSMISSION
diffuseColor.a *= material.transmissionAlpha;
#endif
gl_FragColor = vec4( outgoingLight, diffuseColor.a );`,G_=`vec3 packNormalToRGB( const in vec3 normal ) {
	return normalize( normal ) * 0.5 + 0.5;
}
vec3 unpackRGBToNormal( const in vec3 rgb ) {
	return 2.0 * rgb.xyz - 1.0;
}
const float PackUpscale = 256. / 255.;const float UnpackDownscale = 255. / 256.;const float ShiftRight8 = 1. / 256.;
const float Inv255 = 1. / 255.;
const vec4 PackFactors = vec4( 1.0, 256.0, 256.0 * 256.0, 256.0 * 256.0 * 256.0 );
const vec2 UnpackFactors2 = vec2( UnpackDownscale, 1.0 / PackFactors.g );
const vec3 UnpackFactors3 = vec3( UnpackDownscale / PackFactors.rg, 1.0 / PackFactors.b );
const vec4 UnpackFactors4 = vec4( UnpackDownscale / PackFactors.rgb, 1.0 / PackFactors.a );
vec4 packDepthToRGBA( const in float v ) {
	if( v <= 0.0 )
		return vec4( 0., 0., 0., 0. );
	if( v >= 1.0 )
		return vec4( 1., 1., 1., 1. );
	float vuf;
	float af = modf( v * PackFactors.a, vuf );
	float bf = modf( vuf * ShiftRight8, vuf );
	float gf = modf( vuf * ShiftRight8, vuf );
	return vec4( vuf * Inv255, gf * PackUpscale, bf * PackUpscale, af );
}
vec3 packDepthToRGB( const in float v ) {
	if( v <= 0.0 )
		return vec3( 0., 0., 0. );
	if( v >= 1.0 )
		return vec3( 1., 1., 1. );
	float vuf;
	float bf = modf( v * PackFactors.b, vuf );
	float gf = modf( vuf * ShiftRight8, vuf );
	return vec3( vuf * Inv255, gf * PackUpscale, bf );
}
vec2 packDepthToRG( const in float v ) {
	if( v <= 0.0 )
		return vec2( 0., 0. );
	if( v >= 1.0 )
		return vec2( 1., 1. );
	float vuf;
	float gf = modf( v * 256., vuf );
	return vec2( vuf * Inv255, gf );
}
float unpackRGBAToDepth( const in vec4 v ) {
	return dot( v, UnpackFactors4 );
}
float unpackRGBToDepth( const in vec3 v ) {
	return dot( v, UnpackFactors3 );
}
float unpackRGToDepth( const in vec2 v ) {
	return v.r * UnpackFactors2.r + v.g * UnpackFactors2.g;
}
vec4 pack2HalfToRGBA( const in vec2 v ) {
	vec4 r = vec4( v.x, fract( v.x * 255.0 ), v.y, fract( v.y * 255.0 ) );
	return vec4( r.x - r.y / 255.0, r.y, r.z - r.w / 255.0, r.w );
}
vec2 unpackRGBATo2Half( const in vec4 v ) {
	return vec2( v.x + ( v.y / 255.0 ), v.z + ( v.w / 255.0 ) );
}
float viewZToOrthographicDepth( const in float viewZ, const in float near, const in float far ) {
	return ( viewZ + near ) / ( near - far );
}
float orthographicDepthToViewZ( const in float depth, const in float near, const in float far ) {
	return depth * ( near - far ) - near;
}
float viewZToPerspectiveDepth( const in float viewZ, const in float near, const in float far ) {
	return ( ( near + viewZ ) * far ) / ( ( far - near ) * viewZ );
}
float perspectiveDepthToViewZ( const in float depth, const in float near, const in float far ) {
	return ( near * far ) / ( ( far - near ) * depth - far );
}`,W_=`#ifdef PREMULTIPLIED_ALPHA
	gl_FragColor.rgb *= gl_FragColor.a;
#endif`,X_=`vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
	mvPosition = batchingMatrix * mvPosition;
#endif
#ifdef USE_INSTANCING
	mvPosition = instanceMatrix * mvPosition;
#endif
mvPosition = modelViewMatrix * mvPosition;
gl_Position = projectionMatrix * mvPosition;`,q_=`#ifdef DITHERING
	gl_FragColor.rgb = dithering( gl_FragColor.rgb );
#endif`,Y_=`#ifdef DITHERING
	vec3 dithering( vec3 color ) {
		float grid_position = rand( gl_FragCoord.xy );
		vec3 dither_shift_RGB = vec3( 0.25 / 255.0, -0.25 / 255.0, 0.25 / 255.0 );
		dither_shift_RGB = mix( 2.0 * dither_shift_RGB, -2.0 * dither_shift_RGB, grid_position );
		return color + dither_shift_RGB;
	}
#endif`,Q_=`float roughnessFactor = roughness;
#ifdef USE_ROUGHNESSMAP
	vec4 texelRoughness = texture2D( roughnessMap, vRoughnessMapUv );
	roughnessFactor *= texelRoughness.g;
#endif`,Z_=`#ifdef USE_ROUGHNESSMAP
	uniform sampler2D roughnessMap;
#endif`,J_=`#if NUM_SPOT_LIGHT_COORDS > 0
	varying vec4 vSpotLightCoord[ NUM_SPOT_LIGHT_COORDS ];
#endif
#if NUM_SPOT_LIGHT_MAPS > 0
	uniform sampler2D spotLightMap[ NUM_SPOT_LIGHT_MAPS ];
#endif
#ifdef USE_SHADOWMAP
	#if NUM_DIR_LIGHT_SHADOWS > 0
		uniform sampler2D directionalShadowMap[ NUM_DIR_LIGHT_SHADOWS ];
		varying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];
		struct DirectionalLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
		};
		uniform DirectionalLightShadow directionalLightShadows[ NUM_DIR_LIGHT_SHADOWS ];
	#endif
	#if NUM_SPOT_LIGHT_SHADOWS > 0
		uniform sampler2D spotShadowMap[ NUM_SPOT_LIGHT_SHADOWS ];
		struct SpotLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
		};
		uniform SpotLightShadow spotLightShadows[ NUM_SPOT_LIGHT_SHADOWS ];
	#endif
	#if NUM_POINT_LIGHT_SHADOWS > 0
		uniform sampler2D pointShadowMap[ NUM_POINT_LIGHT_SHADOWS ];
		varying vec4 vPointShadowCoord[ NUM_POINT_LIGHT_SHADOWS ];
		struct PointLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
			float shadowCameraNear;
			float shadowCameraFar;
		};
		uniform PointLightShadow pointLightShadows[ NUM_POINT_LIGHT_SHADOWS ];
	#endif
	float texture2DCompare( sampler2D depths, vec2 uv, float compare ) {
		return step( compare, unpackRGBAToDepth( texture2D( depths, uv ) ) );
	}
	vec2 texture2DDistribution( sampler2D shadow, vec2 uv ) {
		return unpackRGBATo2Half( texture2D( shadow, uv ) );
	}
	float VSMShadow (sampler2D shadow, vec2 uv, float compare ){
		float occlusion = 1.0;
		vec2 distribution = texture2DDistribution( shadow, uv );
		float hard_shadow = step( compare , distribution.x );
		if (hard_shadow != 1.0 ) {
			float distance = compare - distribution.x ;
			float variance = max( 0.00000, distribution.y * distribution.y );
			float softness_probability = variance / (variance + distance * distance );			softness_probability = clamp( ( softness_probability - 0.3 ) / ( 0.95 - 0.3 ), 0.0, 1.0 );			occlusion = clamp( max( hard_shadow, softness_probability ), 0.0, 1.0 );
		}
		return occlusion;
	}
	float getShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
		float shadow = 1.0;
		shadowCoord.xyz /= shadowCoord.w;
		shadowCoord.z += shadowBias;
		bool inFrustum = shadowCoord.x >= 0.0 && shadowCoord.x <= 1.0 && shadowCoord.y >= 0.0 && shadowCoord.y <= 1.0;
		bool frustumTest = inFrustum && shadowCoord.z <= 1.0;
		if ( frustumTest ) {
		#if defined( SHADOWMAP_TYPE_PCF )
			vec2 texelSize = vec2( 1.0 ) / shadowMapSize;
			float dx0 = - texelSize.x * shadowRadius;
			float dy0 = - texelSize.y * shadowRadius;
			float dx1 = + texelSize.x * shadowRadius;
			float dy1 = + texelSize.y * shadowRadius;
			float dx2 = dx0 / 2.0;
			float dy2 = dy0 / 2.0;
			float dx3 = dx1 / 2.0;
			float dy3 = dy1 / 2.0;
			shadow = (
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx0, dy0 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( 0.0, dy0 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx1, dy0 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx2, dy2 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( 0.0, dy2 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx3, dy2 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx0, 0.0 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx2, 0.0 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy, shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx3, 0.0 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx1, 0.0 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx2, dy3 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( 0.0, dy3 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx3, dy3 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx0, dy1 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( 0.0, dy1 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, shadowCoord.xy + vec2( dx1, dy1 ), shadowCoord.z )
			) * ( 1.0 / 17.0 );
		#elif defined( SHADOWMAP_TYPE_PCF_SOFT )
			vec2 texelSize = vec2( 1.0 ) / shadowMapSize;
			float dx = texelSize.x;
			float dy = texelSize.y;
			vec2 uv = shadowCoord.xy;
			vec2 f = fract( uv * shadowMapSize + 0.5 );
			uv -= f * texelSize;
			shadow = (
				texture2DCompare( shadowMap, uv, shadowCoord.z ) +
				texture2DCompare( shadowMap, uv + vec2( dx, 0.0 ), shadowCoord.z ) +
				texture2DCompare( shadowMap, uv + vec2( 0.0, dy ), shadowCoord.z ) +
				texture2DCompare( shadowMap, uv + texelSize, shadowCoord.z ) +
				mix( texture2DCompare( shadowMap, uv + vec2( -dx, 0.0 ), shadowCoord.z ),
					 texture2DCompare( shadowMap, uv + vec2( 2.0 * dx, 0.0 ), shadowCoord.z ),
					 f.x ) +
				mix( texture2DCompare( shadowMap, uv + vec2( -dx, dy ), shadowCoord.z ),
					 texture2DCompare( shadowMap, uv + vec2( 2.0 * dx, dy ), shadowCoord.z ),
					 f.x ) +
				mix( texture2DCompare( shadowMap, uv + vec2( 0.0, -dy ), shadowCoord.z ),
					 texture2DCompare( shadowMap, uv + vec2( 0.0, 2.0 * dy ), shadowCoord.z ),
					 f.y ) +
				mix( texture2DCompare( shadowMap, uv + vec2( dx, -dy ), shadowCoord.z ),
					 texture2DCompare( shadowMap, uv + vec2( dx, 2.0 * dy ), shadowCoord.z ),
					 f.y ) +
				mix( mix( texture2DCompare( shadowMap, uv + vec2( -dx, -dy ), shadowCoord.z ),
						  texture2DCompare( shadowMap, uv + vec2( 2.0 * dx, -dy ), shadowCoord.z ),
						  f.x ),
					 mix( texture2DCompare( shadowMap, uv + vec2( -dx, 2.0 * dy ), shadowCoord.z ),
						  texture2DCompare( shadowMap, uv + vec2( 2.0 * dx, 2.0 * dy ), shadowCoord.z ),
						  f.x ),
					 f.y )
			) * ( 1.0 / 9.0 );
		#elif defined( SHADOWMAP_TYPE_VSM )
			shadow = VSMShadow( shadowMap, shadowCoord.xy, shadowCoord.z );
		#else
			shadow = texture2DCompare( shadowMap, shadowCoord.xy, shadowCoord.z );
		#endif
		}
		return mix( 1.0, shadow, shadowIntensity );
	}
	vec2 cubeToUV( vec3 v, float texelSizeY ) {
		vec3 absV = abs( v );
		float scaleToCube = 1.0 / max( absV.x, max( absV.y, absV.z ) );
		absV *= scaleToCube;
		v *= scaleToCube * ( 1.0 - 2.0 * texelSizeY );
		vec2 planar = v.xy;
		float almostATexel = 1.5 * texelSizeY;
		float almostOne = 1.0 - almostATexel;
		if ( absV.z >= almostOne ) {
			if ( v.z > 0.0 )
				planar.x = 4.0 - v.x;
		} else if ( absV.x >= almostOne ) {
			float signX = sign( v.x );
			planar.x = v.z * signX + 2.0 * signX;
		} else if ( absV.y >= almostOne ) {
			float signY = sign( v.y );
			planar.x = v.x + 2.0 * signY + 2.0;
			planar.y = v.z * signY - 2.0;
		}
		return vec2( 0.125, 0.25 ) * planar + vec2( 0.375, 0.75 );
	}
	float getPointShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord, float shadowCameraNear, float shadowCameraFar ) {
		float shadow = 1.0;
		vec3 lightToPosition = shadowCoord.xyz;
		
		float lightToPositionLength = length( lightToPosition );
		if ( lightToPositionLength - shadowCameraFar <= 0.0 && lightToPositionLength - shadowCameraNear >= 0.0 ) {
			float dp = ( lightToPositionLength - shadowCameraNear ) / ( shadowCameraFar - shadowCameraNear );			dp += shadowBias;
			vec3 bd3D = normalize( lightToPosition );
			vec2 texelSize = vec2( 1.0 ) / ( shadowMapSize * vec2( 4.0, 2.0 ) );
			#if defined( SHADOWMAP_TYPE_PCF ) || defined( SHADOWMAP_TYPE_PCF_SOFT ) || defined( SHADOWMAP_TYPE_VSM )
				vec2 offset = vec2( - 1, 1 ) * shadowRadius * texelSize.y;
				shadow = (
					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.xyy, texelSize.y ), dp ) +
					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.yyy, texelSize.y ), dp ) +
					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.xyx, texelSize.y ), dp ) +
					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.yyx, texelSize.y ), dp ) +
					texture2DCompare( shadowMap, cubeToUV( bd3D, texelSize.y ), dp ) +
					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.xxy, texelSize.y ), dp ) +
					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.yxy, texelSize.y ), dp ) +
					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.xxx, texelSize.y ), dp ) +
					texture2DCompare( shadowMap, cubeToUV( bd3D + offset.yxx, texelSize.y ), dp )
				) * ( 1.0 / 9.0 );
			#else
				shadow = texture2DCompare( shadowMap, cubeToUV( bd3D, texelSize.y ), dp );
			#endif
		}
		return mix( 1.0, shadow, shadowIntensity );
	}
#endif`,K_=`#if NUM_SPOT_LIGHT_COORDS > 0
	uniform mat4 spotLightMatrix[ NUM_SPOT_LIGHT_COORDS ];
	varying vec4 vSpotLightCoord[ NUM_SPOT_LIGHT_COORDS ];
#endif
#ifdef USE_SHADOWMAP
	#if NUM_DIR_LIGHT_SHADOWS > 0
		uniform mat4 directionalShadowMatrix[ NUM_DIR_LIGHT_SHADOWS ];
		varying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];
		struct DirectionalLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
		};
		uniform DirectionalLightShadow directionalLightShadows[ NUM_DIR_LIGHT_SHADOWS ];
	#endif
	#if NUM_SPOT_LIGHT_SHADOWS > 0
		struct SpotLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
		};
		uniform SpotLightShadow spotLightShadows[ NUM_SPOT_LIGHT_SHADOWS ];
	#endif
	#if NUM_POINT_LIGHT_SHADOWS > 0
		uniform mat4 pointShadowMatrix[ NUM_POINT_LIGHT_SHADOWS ];
		varying vec4 vPointShadowCoord[ NUM_POINT_LIGHT_SHADOWS ];
		struct PointLightShadow {
			float shadowIntensity;
			float shadowBias;
			float shadowNormalBias;
			float shadowRadius;
			vec2 shadowMapSize;
			float shadowCameraNear;
			float shadowCameraFar;
		};
		uniform PointLightShadow pointLightShadows[ NUM_POINT_LIGHT_SHADOWS ];
	#endif
#endif`,$_=`#if ( defined( USE_SHADOWMAP ) && ( NUM_DIR_LIGHT_SHADOWS > 0 || NUM_POINT_LIGHT_SHADOWS > 0 ) ) || ( NUM_SPOT_LIGHT_COORDS > 0 )
	vec3 shadowWorldNormal = inverseTransformDirection( transformedNormal, viewMatrix );
	vec4 shadowWorldPosition;
#endif
#if defined( USE_SHADOWMAP )
	#if NUM_DIR_LIGHT_SHADOWS > 0
		#pragma unroll_loop_start
		for ( int i = 0; i < NUM_DIR_LIGHT_SHADOWS; i ++ ) {
			shadowWorldPosition = worldPosition + vec4( shadowWorldNormal * directionalLightShadows[ i ].shadowNormalBias, 0 );
			vDirectionalShadowCoord[ i ] = directionalShadowMatrix[ i ] * shadowWorldPosition;
		}
		#pragma unroll_loop_end
	#endif
	#if NUM_POINT_LIGHT_SHADOWS > 0
		#pragma unroll_loop_start
		for ( int i = 0; i < NUM_POINT_LIGHT_SHADOWS; i ++ ) {
			shadowWorldPosition = worldPosition + vec4( shadowWorldNormal * pointLightShadows[ i ].shadowNormalBias, 0 );
			vPointShadowCoord[ i ] = pointShadowMatrix[ i ] * shadowWorldPosition;
		}
		#pragma unroll_loop_end
	#endif
#endif
#if NUM_SPOT_LIGHT_COORDS > 0
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_SPOT_LIGHT_COORDS; i ++ ) {
		shadowWorldPosition = worldPosition;
		#if ( defined( USE_SHADOWMAP ) && UNROLLED_LOOP_INDEX < NUM_SPOT_LIGHT_SHADOWS )
			shadowWorldPosition.xyz += shadowWorldNormal * spotLightShadows[ i ].shadowNormalBias;
		#endif
		vSpotLightCoord[ i ] = spotLightMatrix[ i ] * shadowWorldPosition;
	}
	#pragma unroll_loop_end
#endif`,j_=`float getShadowMask() {
	float shadow = 1.0;
	#ifdef USE_SHADOWMAP
	#if NUM_DIR_LIGHT_SHADOWS > 0
	DirectionalLightShadow directionalLight;
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_DIR_LIGHT_SHADOWS; i ++ ) {
		directionalLight = directionalLightShadows[ i ];
		shadow *= receiveShadow ? getShadow( directionalShadowMap[ i ], directionalLight.shadowMapSize, directionalLight.shadowIntensity, directionalLight.shadowBias, directionalLight.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;
	}
	#pragma unroll_loop_end
	#endif
	#if NUM_SPOT_LIGHT_SHADOWS > 0
	SpotLightShadow spotLight;
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_SPOT_LIGHT_SHADOWS; i ++ ) {
		spotLight = spotLightShadows[ i ];
		shadow *= receiveShadow ? getShadow( spotShadowMap[ i ], spotLight.shadowMapSize, spotLight.shadowIntensity, spotLight.shadowBias, spotLight.shadowRadius, vSpotLightCoord[ i ] ) : 1.0;
	}
	#pragma unroll_loop_end
	#endif
	#if NUM_POINT_LIGHT_SHADOWS > 0
	PointLightShadow pointLight;
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_POINT_LIGHT_SHADOWS; i ++ ) {
		pointLight = pointLightShadows[ i ];
		shadow *= receiveShadow ? getPointShadow( pointShadowMap[ i ], pointLight.shadowMapSize, pointLight.shadowIntensity, pointLight.shadowBias, pointLight.shadowRadius, vPointShadowCoord[ i ], pointLight.shadowCameraNear, pointLight.shadowCameraFar ) : 1.0;
	}
	#pragma unroll_loop_end
	#endif
	#endif
	return shadow;
}`,ex=`#ifdef USE_SKINNING
	mat4 boneMatX = getBoneMatrix( skinIndex.x );
	mat4 boneMatY = getBoneMatrix( skinIndex.y );
	mat4 boneMatZ = getBoneMatrix( skinIndex.z );
	mat4 boneMatW = getBoneMatrix( skinIndex.w );
#endif`,tx=`#ifdef USE_SKINNING
	uniform mat4 bindMatrix;
	uniform mat4 bindMatrixInverse;
	uniform highp sampler2D boneTexture;
	mat4 getBoneMatrix( const in float i ) {
		int size = textureSize( boneTexture, 0 ).x;
		int j = int( i ) * 4;
		int x = j % size;
		int y = j / size;
		vec4 v1 = texelFetch( boneTexture, ivec2( x, y ), 0 );
		vec4 v2 = texelFetch( boneTexture, ivec2( x + 1, y ), 0 );
		vec4 v3 = texelFetch( boneTexture, ivec2( x + 2, y ), 0 );
		vec4 v4 = texelFetch( boneTexture, ivec2( x + 3, y ), 0 );
		return mat4( v1, v2, v3, v4 );
	}
#endif`,nx=`#ifdef USE_SKINNING
	vec4 skinVertex = bindMatrix * vec4( transformed, 1.0 );
	vec4 skinned = vec4( 0.0 );
	skinned += boneMatX * skinVertex * skinWeight.x;
	skinned += boneMatY * skinVertex * skinWeight.y;
	skinned += boneMatZ * skinVertex * skinWeight.z;
	skinned += boneMatW * skinVertex * skinWeight.w;
	transformed = ( bindMatrixInverse * skinned ).xyz;
#endif`,ix=`#ifdef USE_SKINNING
	mat4 skinMatrix = mat4( 0.0 );
	skinMatrix += skinWeight.x * boneMatX;
	skinMatrix += skinWeight.y * boneMatY;
	skinMatrix += skinWeight.z * boneMatZ;
	skinMatrix += skinWeight.w * boneMatW;
	skinMatrix = bindMatrixInverse * skinMatrix * bindMatrix;
	objectNormal = vec4( skinMatrix * vec4( objectNormal, 0.0 ) ).xyz;
	#ifdef USE_TANGENT
		objectTangent = vec4( skinMatrix * vec4( objectTangent, 0.0 ) ).xyz;
	#endif
#endif`,sx=`float specularStrength;
#ifdef USE_SPECULARMAP
	vec4 texelSpecular = texture2D( specularMap, vSpecularMapUv );
	specularStrength = texelSpecular.r;
#else
	specularStrength = 1.0;
#endif`,rx=`#ifdef USE_SPECULARMAP
	uniform sampler2D specularMap;
#endif`,ax=`#if defined( TONE_MAPPING )
	gl_FragColor.rgb = toneMapping( gl_FragColor.rgb );
#endif`,ox=`#ifndef saturate
#define saturate( a ) clamp( a, 0.0, 1.0 )
#endif
uniform float toneMappingExposure;
vec3 LinearToneMapping( vec3 color ) {
	return saturate( toneMappingExposure * color );
}
vec3 ReinhardToneMapping( vec3 color ) {
	color *= toneMappingExposure;
	return saturate( color / ( vec3( 1.0 ) + color ) );
}
vec3 CineonToneMapping( vec3 color ) {
	color *= toneMappingExposure;
	color = max( vec3( 0.0 ), color - 0.004 );
	return pow( ( color * ( 6.2 * color + 0.5 ) ) / ( color * ( 6.2 * color + 1.7 ) + 0.06 ), vec3( 2.2 ) );
}
vec3 RRTAndODTFit( vec3 v ) {
	vec3 a = v * ( v + 0.0245786 ) - 0.000090537;
	vec3 b = v * ( 0.983729 * v + 0.4329510 ) + 0.238081;
	return a / b;
}
vec3 ACESFilmicToneMapping( vec3 color ) {
	const mat3 ACESInputMat = mat3(
		vec3( 0.59719, 0.07600, 0.02840 ),		vec3( 0.35458, 0.90834, 0.13383 ),
		vec3( 0.04823, 0.01566, 0.83777 )
	);
	const mat3 ACESOutputMat = mat3(
		vec3(  1.60475, -0.10208, -0.00327 ),		vec3( -0.53108,  1.10813, -0.07276 ),
		vec3( -0.07367, -0.00605,  1.07602 )
	);
	color *= toneMappingExposure / 0.6;
	color = ACESInputMat * color;
	color = RRTAndODTFit( color );
	color = ACESOutputMat * color;
	return saturate( color );
}
const mat3 LINEAR_REC2020_TO_LINEAR_SRGB = mat3(
	vec3( 1.6605, - 0.1246, - 0.0182 ),
	vec3( - 0.5876, 1.1329, - 0.1006 ),
	vec3( - 0.0728, - 0.0083, 1.1187 )
);
const mat3 LINEAR_SRGB_TO_LINEAR_REC2020 = mat3(
	vec3( 0.6274, 0.0691, 0.0164 ),
	vec3( 0.3293, 0.9195, 0.0880 ),
	vec3( 0.0433, 0.0113, 0.8956 )
);
vec3 agxDefaultContrastApprox( vec3 x ) {
	vec3 x2 = x * x;
	vec3 x4 = x2 * x2;
	return + 15.5 * x4 * x2
		- 40.14 * x4 * x
		+ 31.96 * x4
		- 6.868 * x2 * x
		+ 0.4298 * x2
		+ 0.1191 * x
		- 0.00232;
}
vec3 AgXToneMapping( vec3 color ) {
	const mat3 AgXInsetMatrix = mat3(
		vec3( 0.856627153315983, 0.137318972929847, 0.11189821299995 ),
		vec3( 0.0951212405381588, 0.761241990602591, 0.0767994186031903 ),
		vec3( 0.0482516061458583, 0.101439036467562, 0.811302368396859 )
	);
	const mat3 AgXOutsetMatrix = mat3(
		vec3( 1.1271005818144368, - 0.1413297634984383, - 0.14132976349843826 ),
		vec3( - 0.11060664309660323, 1.157823702216272, - 0.11060664309660294 ),
		vec3( - 0.016493938717834573, - 0.016493938717834257, 1.2519364065950405 )
	);
	const float AgxMinEv = - 12.47393;	const float AgxMaxEv = 4.026069;
	color *= toneMappingExposure;
	color = LINEAR_SRGB_TO_LINEAR_REC2020 * color;
	color = AgXInsetMatrix * color;
	color = max( color, 1e-10 );	color = log2( color );
	color = ( color - AgxMinEv ) / ( AgxMaxEv - AgxMinEv );
	color = clamp( color, 0.0, 1.0 );
	color = agxDefaultContrastApprox( color );
	color = AgXOutsetMatrix * color;
	color = pow( max( vec3( 0.0 ), color ), vec3( 2.2 ) );
	color = LINEAR_REC2020_TO_LINEAR_SRGB * color;
	color = clamp( color, 0.0, 1.0 );
	return color;
}
vec3 NeutralToneMapping( vec3 color ) {
	const float StartCompression = 0.8 - 0.04;
	const float Desaturation = 0.15;
	color *= toneMappingExposure;
	float x = min( color.r, min( color.g, color.b ) );
	float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
	color -= offset;
	float peak = max( color.r, max( color.g, color.b ) );
	if ( peak < StartCompression ) return color;
	float d = 1. - StartCompression;
	float newPeak = 1. - d * d / ( peak + d - StartCompression );
	color *= newPeak / peak;
	float g = 1. - 1. / ( Desaturation * ( peak - newPeak ) + 1. );
	return mix( color, vec3( newPeak ), g );
}
vec3 CustomToneMapping( vec3 color ) { return color; }`,lx=`#ifdef USE_TRANSMISSION
	material.transmission = transmission;
	material.transmissionAlpha = 1.0;
	material.thickness = thickness;
	material.attenuationDistance = attenuationDistance;
	material.attenuationColor = attenuationColor;
	#ifdef USE_TRANSMISSIONMAP
		material.transmission *= texture2D( transmissionMap, vTransmissionMapUv ).r;
	#endif
	#ifdef USE_THICKNESSMAP
		material.thickness *= texture2D( thicknessMap, vThicknessMapUv ).g;
	#endif
	vec3 pos = vWorldPosition;
	vec3 v = normalize( cameraPosition - pos );
	vec3 n = inverseTransformDirection( normal, viewMatrix );
	vec4 transmitted = getIBLVolumeRefraction(
		n, v, material.roughness, material.diffuseColor, material.specularColor, material.specularF90,
		pos, modelMatrix, viewMatrix, projectionMatrix, material.dispersion, material.ior, material.thickness,
		material.attenuationColor, material.attenuationDistance );
	material.transmissionAlpha = mix( material.transmissionAlpha, transmitted.a, material.transmission );
	totalDiffuse = mix( totalDiffuse, transmitted.rgb, material.transmission );
#endif`,cx=`#ifdef USE_TRANSMISSION
	uniform float transmission;
	uniform float thickness;
	uniform float attenuationDistance;
	uniform vec3 attenuationColor;
	#ifdef USE_TRANSMISSIONMAP
		uniform sampler2D transmissionMap;
	#endif
	#ifdef USE_THICKNESSMAP
		uniform sampler2D thicknessMap;
	#endif
	uniform vec2 transmissionSamplerSize;
	uniform sampler2D transmissionSamplerMap;
	uniform mat4 modelMatrix;
	uniform mat4 projectionMatrix;
	varying vec3 vWorldPosition;
	float w0( float a ) {
		return ( 1.0 / 6.0 ) * ( a * ( a * ( - a + 3.0 ) - 3.0 ) + 1.0 );
	}
	float w1( float a ) {
		return ( 1.0 / 6.0 ) * ( a *  a * ( 3.0 * a - 6.0 ) + 4.0 );
	}
	float w2( float a ){
		return ( 1.0 / 6.0 ) * ( a * ( a * ( - 3.0 * a + 3.0 ) + 3.0 ) + 1.0 );
	}
	float w3( float a ) {
		return ( 1.0 / 6.0 ) * ( a * a * a );
	}
	float g0( float a ) {
		return w0( a ) + w1( a );
	}
	float g1( float a ) {
		return w2( a ) + w3( a );
	}
	float h0( float a ) {
		return - 1.0 + w1( a ) / ( w0( a ) + w1( a ) );
	}
	float h1( float a ) {
		return 1.0 + w3( a ) / ( w2( a ) + w3( a ) );
	}
	vec4 bicubic( sampler2D tex, vec2 uv, vec4 texelSize, float lod ) {
		uv = uv * texelSize.zw + 0.5;
		vec2 iuv = floor( uv );
		vec2 fuv = fract( uv );
		float g0x = g0( fuv.x );
		float g1x = g1( fuv.x );
		float h0x = h0( fuv.x );
		float h1x = h1( fuv.x );
		float h0y = h0( fuv.y );
		float h1y = h1( fuv.y );
		vec2 p0 = ( vec2( iuv.x + h0x, iuv.y + h0y ) - 0.5 ) * texelSize.xy;
		vec2 p1 = ( vec2( iuv.x + h1x, iuv.y + h0y ) - 0.5 ) * texelSize.xy;
		vec2 p2 = ( vec2( iuv.x + h0x, iuv.y + h1y ) - 0.5 ) * texelSize.xy;
		vec2 p3 = ( vec2( iuv.x + h1x, iuv.y + h1y ) - 0.5 ) * texelSize.xy;
		return g0( fuv.y ) * ( g0x * textureLod( tex, p0, lod ) + g1x * textureLod( tex, p1, lod ) ) +
			g1( fuv.y ) * ( g0x * textureLod( tex, p2, lod ) + g1x * textureLod( tex, p3, lod ) );
	}
	vec4 textureBicubic( sampler2D sampler, vec2 uv, float lod ) {
		vec2 fLodSize = vec2( textureSize( sampler, int( lod ) ) );
		vec2 cLodSize = vec2( textureSize( sampler, int( lod + 1.0 ) ) );
		vec2 fLodSizeInv = 1.0 / fLodSize;
		vec2 cLodSizeInv = 1.0 / cLodSize;
		vec4 fSample = bicubic( sampler, uv, vec4( fLodSizeInv, fLodSize ), floor( lod ) );
		vec4 cSample = bicubic( sampler, uv, vec4( cLodSizeInv, cLodSize ), ceil( lod ) );
		return mix( fSample, cSample, fract( lod ) );
	}
	vec3 getVolumeTransmissionRay( const in vec3 n, const in vec3 v, const in float thickness, const in float ior, const in mat4 modelMatrix ) {
		vec3 refractionVector = refract( - v, normalize( n ), 1.0 / ior );
		vec3 modelScale;
		modelScale.x = length( vec3( modelMatrix[ 0 ].xyz ) );
		modelScale.y = length( vec3( modelMatrix[ 1 ].xyz ) );
		modelScale.z = length( vec3( modelMatrix[ 2 ].xyz ) );
		return normalize( refractionVector ) * thickness * modelScale;
	}
	float applyIorToRoughness( const in float roughness, const in float ior ) {
		return roughness * clamp( ior * 2.0 - 2.0, 0.0, 1.0 );
	}
	vec4 getTransmissionSample( const in vec2 fragCoord, const in float roughness, const in float ior ) {
		float lod = log2( transmissionSamplerSize.x ) * applyIorToRoughness( roughness, ior );
		return textureBicubic( transmissionSamplerMap, fragCoord.xy, lod );
	}
	vec3 volumeAttenuation( const in float transmissionDistance, const in vec3 attenuationColor, const in float attenuationDistance ) {
		if ( isinf( attenuationDistance ) ) {
			return vec3( 1.0 );
		} else {
			vec3 attenuationCoefficient = -log( attenuationColor ) / attenuationDistance;
			vec3 transmittance = exp( - attenuationCoefficient * transmissionDistance );			return transmittance;
		}
	}
	vec4 getIBLVolumeRefraction( const in vec3 n, const in vec3 v, const in float roughness, const in vec3 diffuseColor,
		const in vec3 specularColor, const in float specularF90, const in vec3 position, const in mat4 modelMatrix,
		const in mat4 viewMatrix, const in mat4 projMatrix, const in float dispersion, const in float ior, const in float thickness,
		const in vec3 attenuationColor, const in float attenuationDistance ) {
		vec4 transmittedLight;
		vec3 transmittance;
		#ifdef USE_DISPERSION
			float halfSpread = ( ior - 1.0 ) * 0.025 * dispersion;
			vec3 iors = vec3( ior - halfSpread, ior, ior + halfSpread );
			for ( int i = 0; i < 3; i ++ ) {
				vec3 transmissionRay = getVolumeTransmissionRay( n, v, thickness, iors[ i ], modelMatrix );
				vec3 refractedRayExit = position + transmissionRay;
		
				vec4 ndcPos = projMatrix * viewMatrix * vec4( refractedRayExit, 1.0 );
				vec2 refractionCoords = ndcPos.xy / ndcPos.w;
				refractionCoords += 1.0;
				refractionCoords /= 2.0;
		
				vec4 transmissionSample = getTransmissionSample( refractionCoords, roughness, iors[ i ] );
				transmittedLight[ i ] = transmissionSample[ i ];
				transmittedLight.a += transmissionSample.a;
				transmittance[ i ] = diffuseColor[ i ] * volumeAttenuation( length( transmissionRay ), attenuationColor, attenuationDistance )[ i ];
			}
			transmittedLight.a /= 3.0;
		
		#else
		
			vec3 transmissionRay = getVolumeTransmissionRay( n, v, thickness, ior, modelMatrix );
			vec3 refractedRayExit = position + transmissionRay;
			vec4 ndcPos = projMatrix * viewMatrix * vec4( refractedRayExit, 1.0 );
			vec2 refractionCoords = ndcPos.xy / ndcPos.w;
			refractionCoords += 1.0;
			refractionCoords /= 2.0;
			transmittedLight = getTransmissionSample( refractionCoords, roughness, ior );
			transmittance = diffuseColor * volumeAttenuation( length( transmissionRay ), attenuationColor, attenuationDistance );
		
		#endif
		vec3 attenuatedColor = transmittance * transmittedLight.rgb;
		vec3 F = EnvironmentBRDF( n, v, specularColor, specularF90, roughness );
		float transmittanceFactor = ( transmittance.r + transmittance.g + transmittance.b ) / 3.0;
		return vec4( ( 1.0 - F ) * attenuatedColor, 1.0 - ( 1.0 - transmittedLight.a ) * transmittanceFactor );
	}
#endif`,hx=`#if defined( USE_UV ) || defined( USE_ANISOTROPY )
	varying vec2 vUv;
#endif
#ifdef USE_MAP
	varying vec2 vMapUv;
#endif
#ifdef USE_ALPHAMAP
	varying vec2 vAlphaMapUv;
#endif
#ifdef USE_LIGHTMAP
	varying vec2 vLightMapUv;
#endif
#ifdef USE_AOMAP
	varying vec2 vAoMapUv;
#endif
#ifdef USE_BUMPMAP
	varying vec2 vBumpMapUv;
#endif
#ifdef USE_NORMALMAP
	varying vec2 vNormalMapUv;
#endif
#ifdef USE_EMISSIVEMAP
	varying vec2 vEmissiveMapUv;
#endif
#ifdef USE_METALNESSMAP
	varying vec2 vMetalnessMapUv;
#endif
#ifdef USE_ROUGHNESSMAP
	varying vec2 vRoughnessMapUv;
#endif
#ifdef USE_ANISOTROPYMAP
	varying vec2 vAnisotropyMapUv;
#endif
#ifdef USE_CLEARCOATMAP
	varying vec2 vClearcoatMapUv;
#endif
#ifdef USE_CLEARCOAT_NORMALMAP
	varying vec2 vClearcoatNormalMapUv;
#endif
#ifdef USE_CLEARCOAT_ROUGHNESSMAP
	varying vec2 vClearcoatRoughnessMapUv;
#endif
#ifdef USE_IRIDESCENCEMAP
	varying vec2 vIridescenceMapUv;
#endif
#ifdef USE_IRIDESCENCE_THICKNESSMAP
	varying vec2 vIridescenceThicknessMapUv;
#endif
#ifdef USE_SHEEN_COLORMAP
	varying vec2 vSheenColorMapUv;
#endif
#ifdef USE_SHEEN_ROUGHNESSMAP
	varying vec2 vSheenRoughnessMapUv;
#endif
#ifdef USE_SPECULARMAP
	varying vec2 vSpecularMapUv;
#endif
#ifdef USE_SPECULAR_COLORMAP
	varying vec2 vSpecularColorMapUv;
#endif
#ifdef USE_SPECULAR_INTENSITYMAP
	varying vec2 vSpecularIntensityMapUv;
#endif
#ifdef USE_TRANSMISSIONMAP
	uniform mat3 transmissionMapTransform;
	varying vec2 vTransmissionMapUv;
#endif
#ifdef USE_THICKNESSMAP
	uniform mat3 thicknessMapTransform;
	varying vec2 vThicknessMapUv;
#endif`,ux=`#if defined( USE_UV ) || defined( USE_ANISOTROPY )
	varying vec2 vUv;
#endif
#ifdef USE_MAP
	uniform mat3 mapTransform;
	varying vec2 vMapUv;
#endif
#ifdef USE_ALPHAMAP
	uniform mat3 alphaMapTransform;
	varying vec2 vAlphaMapUv;
#endif
#ifdef USE_LIGHTMAP
	uniform mat3 lightMapTransform;
	varying vec2 vLightMapUv;
#endif
#ifdef USE_AOMAP
	uniform mat3 aoMapTransform;
	varying vec2 vAoMapUv;
#endif
#ifdef USE_BUMPMAP
	uniform mat3 bumpMapTransform;
	varying vec2 vBumpMapUv;
#endif
#ifdef USE_NORMALMAP
	uniform mat3 normalMapTransform;
	varying vec2 vNormalMapUv;
#endif
#ifdef USE_DISPLACEMENTMAP
	uniform mat3 displacementMapTransform;
	varying vec2 vDisplacementMapUv;
#endif
#ifdef USE_EMISSIVEMAP
	uniform mat3 emissiveMapTransform;
	varying vec2 vEmissiveMapUv;
#endif
#ifdef USE_METALNESSMAP
	uniform mat3 metalnessMapTransform;
	varying vec2 vMetalnessMapUv;
#endif
#ifdef USE_ROUGHNESSMAP
	uniform mat3 roughnessMapTransform;
	varying vec2 vRoughnessMapUv;
#endif
#ifdef USE_ANISOTROPYMAP
	uniform mat3 anisotropyMapTransform;
	varying vec2 vAnisotropyMapUv;
#endif
#ifdef USE_CLEARCOATMAP
	uniform mat3 clearcoatMapTransform;
	varying vec2 vClearcoatMapUv;
#endif
#ifdef USE_CLEARCOAT_NORMALMAP
	uniform mat3 clearcoatNormalMapTransform;
	varying vec2 vClearcoatNormalMapUv;
#endif
#ifdef USE_CLEARCOAT_ROUGHNESSMAP
	uniform mat3 clearcoatRoughnessMapTransform;
	varying vec2 vClearcoatRoughnessMapUv;
#endif
#ifdef USE_SHEEN_COLORMAP
	uniform mat3 sheenColorMapTransform;
	varying vec2 vSheenColorMapUv;
#endif
#ifdef USE_SHEEN_ROUGHNESSMAP
	uniform mat3 sheenRoughnessMapTransform;
	varying vec2 vSheenRoughnessMapUv;
#endif
#ifdef USE_IRIDESCENCEMAP
	uniform mat3 iridescenceMapTransform;
	varying vec2 vIridescenceMapUv;
#endif
#ifdef USE_IRIDESCENCE_THICKNESSMAP
	uniform mat3 iridescenceThicknessMapTransform;
	varying vec2 vIridescenceThicknessMapUv;
#endif
#ifdef USE_SPECULARMAP
	uniform mat3 specularMapTransform;
	varying vec2 vSpecularMapUv;
#endif
#ifdef USE_SPECULAR_COLORMAP
	uniform mat3 specularColorMapTransform;
	varying vec2 vSpecularColorMapUv;
#endif
#ifdef USE_SPECULAR_INTENSITYMAP
	uniform mat3 specularIntensityMapTransform;
	varying vec2 vSpecularIntensityMapUv;
#endif
#ifdef USE_TRANSMISSIONMAP
	uniform mat3 transmissionMapTransform;
	varying vec2 vTransmissionMapUv;
#endif
#ifdef USE_THICKNESSMAP
	uniform mat3 thicknessMapTransform;
	varying vec2 vThicknessMapUv;
#endif`,fx=`#if defined( USE_UV ) || defined( USE_ANISOTROPY )
	vUv = vec3( uv, 1 ).xy;
#endif
#ifdef USE_MAP
	vMapUv = ( mapTransform * vec3( MAP_UV, 1 ) ).xy;
#endif
#ifdef USE_ALPHAMAP
	vAlphaMapUv = ( alphaMapTransform * vec3( ALPHAMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_LIGHTMAP
	vLightMapUv = ( lightMapTransform * vec3( LIGHTMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_AOMAP
	vAoMapUv = ( aoMapTransform * vec3( AOMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_BUMPMAP
	vBumpMapUv = ( bumpMapTransform * vec3( BUMPMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_NORMALMAP
	vNormalMapUv = ( normalMapTransform * vec3( NORMALMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_DISPLACEMENTMAP
	vDisplacementMapUv = ( displacementMapTransform * vec3( DISPLACEMENTMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_EMISSIVEMAP
	vEmissiveMapUv = ( emissiveMapTransform * vec3( EMISSIVEMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_METALNESSMAP
	vMetalnessMapUv = ( metalnessMapTransform * vec3( METALNESSMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_ROUGHNESSMAP
	vRoughnessMapUv = ( roughnessMapTransform * vec3( ROUGHNESSMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_ANISOTROPYMAP
	vAnisotropyMapUv = ( anisotropyMapTransform * vec3( ANISOTROPYMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_CLEARCOATMAP
	vClearcoatMapUv = ( clearcoatMapTransform * vec3( CLEARCOATMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_CLEARCOAT_NORMALMAP
	vClearcoatNormalMapUv = ( clearcoatNormalMapTransform * vec3( CLEARCOAT_NORMALMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_CLEARCOAT_ROUGHNESSMAP
	vClearcoatRoughnessMapUv = ( clearcoatRoughnessMapTransform * vec3( CLEARCOAT_ROUGHNESSMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_IRIDESCENCEMAP
	vIridescenceMapUv = ( iridescenceMapTransform * vec3( IRIDESCENCEMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_IRIDESCENCE_THICKNESSMAP
	vIridescenceThicknessMapUv = ( iridescenceThicknessMapTransform * vec3( IRIDESCENCE_THICKNESSMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_SHEEN_COLORMAP
	vSheenColorMapUv = ( sheenColorMapTransform * vec3( SHEEN_COLORMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_SHEEN_ROUGHNESSMAP
	vSheenRoughnessMapUv = ( sheenRoughnessMapTransform * vec3( SHEEN_ROUGHNESSMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_SPECULARMAP
	vSpecularMapUv = ( specularMapTransform * vec3( SPECULARMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_SPECULAR_COLORMAP
	vSpecularColorMapUv = ( specularColorMapTransform * vec3( SPECULAR_COLORMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_SPECULAR_INTENSITYMAP
	vSpecularIntensityMapUv = ( specularIntensityMapTransform * vec3( SPECULAR_INTENSITYMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_TRANSMISSIONMAP
	vTransmissionMapUv = ( transmissionMapTransform * vec3( TRANSMISSIONMAP_UV, 1 ) ).xy;
#endif
#ifdef USE_THICKNESSMAP
	vThicknessMapUv = ( thicknessMapTransform * vec3( THICKNESSMAP_UV, 1 ) ).xy;
#endif`,dx=`#if defined( USE_ENVMAP ) || defined( DISTANCE ) || defined ( USE_SHADOWMAP ) || defined ( USE_TRANSMISSION ) || NUM_SPOT_LIGHT_COORDS > 0
	vec4 worldPosition = vec4( transformed, 1.0 );
	#ifdef USE_BATCHING
		worldPosition = batchingMatrix * worldPosition;
	#endif
	#ifdef USE_INSTANCING
		worldPosition = instanceMatrix * worldPosition;
	#endif
	worldPosition = modelMatrix * worldPosition;
#endif`,px=`varying vec2 vUv;
uniform mat3 uvTransform;
void main() {
	vUv = ( uvTransform * vec3( uv, 1 ) ).xy;
	gl_Position = vec4( position.xy, 1.0, 1.0 );
}`,mx=`uniform sampler2D t2D;
uniform float backgroundIntensity;
varying vec2 vUv;
void main() {
	vec4 texColor = texture2D( t2D, vUv );
	#ifdef DECODE_VIDEO_TEXTURE
		texColor = vec4( mix( pow( texColor.rgb * 0.9478672986 + vec3( 0.0521327014 ), vec3( 2.4 ) ), texColor.rgb * 0.0773993808, vec3( lessThanEqual( texColor.rgb, vec3( 0.04045 ) ) ) ), texColor.w );
	#endif
	texColor.rgb *= backgroundIntensity;
	gl_FragColor = texColor;
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,gx=`varying vec3 vWorldDirection;
#include <common>
void main() {
	vWorldDirection = transformDirection( position, modelMatrix );
	#include <begin_vertex>
	#include <project_vertex>
	gl_Position.z = gl_Position.w;
}`,vx=`#ifdef ENVMAP_TYPE_CUBE
	uniform samplerCube envMap;
#elif defined( ENVMAP_TYPE_CUBE_UV )
	uniform sampler2D envMap;
#endif
uniform float flipEnvMap;
uniform float backgroundBlurriness;
uniform float backgroundIntensity;
uniform mat3 backgroundRotation;
varying vec3 vWorldDirection;
#include <cube_uv_reflection_fragment>
void main() {
	#ifdef ENVMAP_TYPE_CUBE
		vec4 texColor = textureCube( envMap, backgroundRotation * vec3( flipEnvMap * vWorldDirection.x, vWorldDirection.yz ) );
	#elif defined( ENVMAP_TYPE_CUBE_UV )
		vec4 texColor = textureCubeUV( envMap, backgroundRotation * vWorldDirection, backgroundBlurriness );
	#else
		vec4 texColor = vec4( 0.0, 0.0, 0.0, 1.0 );
	#endif
	texColor.rgb *= backgroundIntensity;
	gl_FragColor = texColor;
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,_x=`varying vec3 vWorldDirection;
#include <common>
void main() {
	vWorldDirection = transformDirection( position, modelMatrix );
	#include <begin_vertex>
	#include <project_vertex>
	gl_Position.z = gl_Position.w;
}`,xx=`uniform samplerCube tCube;
uniform float tFlip;
uniform float opacity;
varying vec3 vWorldDirection;
void main() {
	vec4 texColor = textureCube( tCube, vec3( tFlip * vWorldDirection.x, vWorldDirection.yz ) );
	gl_FragColor = texColor;
	gl_FragColor.a *= opacity;
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,Ax=`#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
varying vec2 vHighPrecisionZW;
void main() {
	#include <uv_vertex>
	#include <batching_vertex>
	#include <skinbase_vertex>
	#include <morphinstance_vertex>
	#ifdef USE_DISPLACEMENTMAP
		#include <beginnormal_vertex>
		#include <morphnormal_vertex>
		#include <skinnormal_vertex>
	#endif
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	vHighPrecisionZW = gl_Position.zw;
}`,yx=`#if DEPTH_PACKING == 3200
	uniform float opacity;
#endif
#include <common>
#include <packing>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
varying vec2 vHighPrecisionZW;
void main() {
	vec4 diffuseColor = vec4( 1.0 );
	#include <clipping_planes_fragment>
	#if DEPTH_PACKING == 3200
		diffuseColor.a = opacity;
	#endif
	#include <map_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <logdepthbuf_fragment>
	float fragCoordZ = 0.5 * vHighPrecisionZW[0] / vHighPrecisionZW[1] + 0.5;
	#if DEPTH_PACKING == 3200
		gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );
	#elif DEPTH_PACKING == 3201
		gl_FragColor = packDepthToRGBA( fragCoordZ );
	#elif DEPTH_PACKING == 3202
		gl_FragColor = vec4( packDepthToRGB( fragCoordZ ), 1.0 );
	#elif DEPTH_PACKING == 3203
		gl_FragColor = vec4( packDepthToRG( fragCoordZ ), 0.0, 1.0 );
	#endif
}`,Mx=`#define DISTANCE
varying vec3 vWorldPosition;
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <batching_vertex>
	#include <skinbase_vertex>
	#include <morphinstance_vertex>
	#ifdef USE_DISPLACEMENTMAP
		#include <beginnormal_vertex>
		#include <morphnormal_vertex>
		#include <skinnormal_vertex>
	#endif
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <worldpos_vertex>
	#include <clipping_planes_vertex>
	vWorldPosition = worldPosition.xyz;
}`,Sx=`#define DISTANCE
uniform vec3 referencePosition;
uniform float nearDistance;
uniform float farDistance;
varying vec3 vWorldPosition;
#include <common>
#include <packing>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <clipping_planes_pars_fragment>
void main () {
	vec4 diffuseColor = vec4( 1.0 );
	#include <clipping_planes_fragment>
	#include <map_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	float dist = length( vWorldPosition - referencePosition );
	dist = ( dist - nearDistance ) / ( farDistance - nearDistance );
	dist = saturate( dist );
	gl_FragColor = packDepthToRGBA( dist );
}`,bx=`varying vec3 vWorldDirection;
#include <common>
void main() {
	vWorldDirection = transformDirection( position, modelMatrix );
	#include <begin_vertex>
	#include <project_vertex>
}`,Ex=`uniform sampler2D tEquirect;
varying vec3 vWorldDirection;
#include <common>
void main() {
	vec3 direction = normalize( vWorldDirection );
	vec2 sampleUV = equirectUv( direction );
	gl_FragColor = texture2D( tEquirect, sampleUV );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,wx=`uniform float scale;
attribute float lineDistance;
varying float vLineDistance;
#include <common>
#include <uv_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <morphtarget_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	vLineDistance = scale * lineDistance;
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	#include <fog_vertex>
}`,Tx=`uniform vec3 diffuse;
uniform float opacity;
uniform float dashSize;
uniform float totalSize;
varying float vLineDistance;
#include <common>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <fog_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	if ( mod( vLineDistance, totalSize ) > dashSize ) {
		discard;
	}
	vec3 outgoingLight = vec3( 0.0 );
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	outgoingLight = diffuseColor.rgb;
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
}`,Cx=`#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <envmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#if defined ( USE_ENVMAP ) || defined ( USE_SKINNING )
		#include <beginnormal_vertex>
		#include <morphnormal_vertex>
		#include <skinbase_vertex>
		#include <skinnormal_vertex>
		#include <defaultnormal_vertex>
	#endif
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	#include <worldpos_vertex>
	#include <envmap_vertex>
	#include <fog_vertex>
}`,Rx=`uniform vec3 diffuse;
uniform float opacity;
#ifndef FLAT_SHADED
	varying vec3 vNormal;
#endif
#include <common>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <envmap_common_pars_fragment>
#include <envmap_pars_fragment>
#include <fog_pars_fragment>
#include <specularmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <specularmap_fragment>
	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	#ifdef USE_LIGHTMAP
		vec4 lightMapTexel = texture2D( lightMap, vLightMapUv );
		reflectedLight.indirectDiffuse += lightMapTexel.rgb * lightMapIntensity * RECIPROCAL_PI;
	#else
		reflectedLight.indirectDiffuse += vec3( 1.0 );
	#endif
	#include <aomap_fragment>
	reflectedLight.indirectDiffuse *= diffuseColor.rgb;
	vec3 outgoingLight = reflectedLight.indirectDiffuse;
	#include <envmap_fragment>
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`,Ix=`#define LAMBERT
varying vec3 vViewPosition;
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <envmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <shadowmap_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	vViewPosition = - mvPosition.xyz;
	#include <worldpos_vertex>
	#include <envmap_vertex>
	#include <shadowmap_vertex>
	#include <fog_vertex>
}`,Lx=`#define LAMBERT
uniform vec3 diffuse;
uniform vec3 emissive;
uniform float opacity;
#include <common>
#include <packing>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <emissivemap_pars_fragment>
#include <envmap_common_pars_fragment>
#include <envmap_pars_fragment>
#include <fog_pars_fragment>
#include <bsdfs>
#include <lights_pars_begin>
#include <normal_pars_fragment>
#include <lights_lambert_pars_fragment>
#include <shadowmap_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <specularmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	vec3 totalEmissiveRadiance = emissive;
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <specularmap_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	#include <emissivemap_fragment>
	#include <lights_lambert_fragment>
	#include <lights_fragment_begin>
	#include <lights_fragment_maps>
	#include <lights_fragment_end>
	#include <aomap_fragment>
	vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;
	#include <envmap_fragment>
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`,Px=`#define MATCAP
varying vec3 vViewPosition;
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <color_pars_vertex>
#include <displacementmap_pars_vertex>
#include <fog_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	#include <fog_vertex>
	vViewPosition = - mvPosition.xyz;
}`,Dx=`#define MATCAP
uniform vec3 diffuse;
uniform float opacity;
uniform sampler2D matcap;
varying vec3 vViewPosition;
#include <common>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <fog_pars_fragment>
#include <normal_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	vec3 viewDir = normalize( vViewPosition );
	vec3 x = normalize( vec3( viewDir.z, 0.0, - viewDir.x ) );
	vec3 y = cross( viewDir, x );
	vec2 uv = vec2( dot( x, normal ), dot( y, normal ) ) * 0.495 + 0.5;
	#ifdef USE_MATCAP
		vec4 matcapColor = texture2D( matcap, uv );
	#else
		vec4 matcapColor = vec4( vec3( mix( 0.2, 0.8, uv.y ) ), 1.0 );
	#endif
	vec3 outgoingLight = diffuseColor.rgb * matcapColor.rgb;
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`,Ux=`#define NORMAL
#if defined( FLAT_SHADED ) || defined( USE_BUMPMAP ) || defined( USE_NORMALMAP_TANGENTSPACE )
	varying vec3 vViewPosition;
#endif
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphinstance_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
#if defined( FLAT_SHADED ) || defined( USE_BUMPMAP ) || defined( USE_NORMALMAP_TANGENTSPACE )
	vViewPosition = - mvPosition.xyz;
#endif
}`,Nx=`#define NORMAL
uniform float opacity;
#if defined( FLAT_SHADED ) || defined( USE_BUMPMAP ) || defined( USE_NORMALMAP_TANGENTSPACE )
	varying vec3 vViewPosition;
#endif
#include <packing>
#include <uv_pars_fragment>
#include <normal_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( 0.0, 0.0, 0.0, opacity );
	#include <clipping_planes_fragment>
	#include <logdepthbuf_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	gl_FragColor = vec4( packNormalToRGB( normal ), diffuseColor.a );
	#ifdef OPAQUE
		gl_FragColor.a = 1.0;
	#endif
}`,Ox=`#define PHONG
varying vec3 vViewPosition;
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <envmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <shadowmap_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphinstance_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	vViewPosition = - mvPosition.xyz;
	#include <worldpos_vertex>
	#include <envmap_vertex>
	#include <shadowmap_vertex>
	#include <fog_vertex>
}`,Fx=`#define PHONG
uniform vec3 diffuse;
uniform vec3 emissive;
uniform vec3 specular;
uniform float shininess;
uniform float opacity;
#include <common>
#include <packing>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <emissivemap_pars_fragment>
#include <envmap_common_pars_fragment>
#include <envmap_pars_fragment>
#include <fog_pars_fragment>
#include <bsdfs>
#include <lights_pars_begin>
#include <normal_pars_fragment>
#include <lights_phong_pars_fragment>
#include <shadowmap_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <specularmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	vec3 totalEmissiveRadiance = emissive;
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <specularmap_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	#include <emissivemap_fragment>
	#include <lights_phong_fragment>
	#include <lights_fragment_begin>
	#include <lights_fragment_maps>
	#include <lights_fragment_end>
	#include <aomap_fragment>
	vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + reflectedLight.directSpecular + reflectedLight.indirectSpecular + totalEmissiveRadiance;
	#include <envmap_fragment>
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`,Bx=`#define STANDARD
varying vec3 vViewPosition;
#ifdef USE_TRANSMISSION
	varying vec3 vWorldPosition;
#endif
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <shadowmap_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	vViewPosition = - mvPosition.xyz;
	#include <worldpos_vertex>
	#include <shadowmap_vertex>
	#include <fog_vertex>
#ifdef USE_TRANSMISSION
	vWorldPosition = worldPosition.xyz;
#endif
}`,zx=`#define STANDARD
#ifdef PHYSICAL
	#define IOR
	#define USE_SPECULAR
#endif
uniform vec3 diffuse;
uniform vec3 emissive;
uniform float roughness;
uniform float metalness;
uniform float opacity;
#ifdef IOR
	uniform float ior;
#endif
#ifdef USE_SPECULAR
	uniform float specularIntensity;
	uniform vec3 specularColor;
	#ifdef USE_SPECULAR_COLORMAP
		uniform sampler2D specularColorMap;
	#endif
	#ifdef USE_SPECULAR_INTENSITYMAP
		uniform sampler2D specularIntensityMap;
	#endif
#endif
#ifdef USE_CLEARCOAT
	uniform float clearcoat;
	uniform float clearcoatRoughness;
#endif
#ifdef USE_DISPERSION
	uniform float dispersion;
#endif
#ifdef USE_IRIDESCENCE
	uniform float iridescence;
	uniform float iridescenceIOR;
	uniform float iridescenceThicknessMinimum;
	uniform float iridescenceThicknessMaximum;
#endif
#ifdef USE_SHEEN
	uniform vec3 sheenColor;
	uniform float sheenRoughness;
	#ifdef USE_SHEEN_COLORMAP
		uniform sampler2D sheenColorMap;
	#endif
	#ifdef USE_SHEEN_ROUGHNESSMAP
		uniform sampler2D sheenRoughnessMap;
	#endif
#endif
#ifdef USE_ANISOTROPY
	uniform vec2 anisotropyVector;
	#ifdef USE_ANISOTROPYMAP
		uniform sampler2D anisotropyMap;
	#endif
#endif
varying vec3 vViewPosition;
#include <common>
#include <packing>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <emissivemap_pars_fragment>
#include <iridescence_fragment>
#include <cube_uv_reflection_fragment>
#include <envmap_common_pars_fragment>
#include <envmap_physical_pars_fragment>
#include <fog_pars_fragment>
#include <lights_pars_begin>
#include <normal_pars_fragment>
#include <lights_physical_pars_fragment>
#include <transmission_pars_fragment>
#include <shadowmap_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <clearcoat_pars_fragment>
#include <iridescence_pars_fragment>
#include <roughnessmap_pars_fragment>
#include <metalnessmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	vec3 totalEmissiveRadiance = emissive;
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <roughnessmap_fragment>
	#include <metalnessmap_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	#include <clearcoat_normal_fragment_begin>
	#include <clearcoat_normal_fragment_maps>
	#include <emissivemap_fragment>
	#include <lights_physical_fragment>
	#include <lights_fragment_begin>
	#include <lights_fragment_maps>
	#include <lights_fragment_end>
	#include <aomap_fragment>
	vec3 totalDiffuse = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
	vec3 totalSpecular = reflectedLight.directSpecular + reflectedLight.indirectSpecular;
	#include <transmission_fragment>
	vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;
	#ifdef USE_SHEEN
		float sheenEnergyComp = 1.0 - 0.157 * max3( material.sheenColor );
		outgoingLight = outgoingLight * sheenEnergyComp + sheenSpecularDirect + sheenSpecularIndirect;
	#endif
	#ifdef USE_CLEARCOAT
		float dotNVcc = saturate( dot( geometryClearcoatNormal, geometryViewDir ) );
		vec3 Fcc = F_Schlick( material.clearcoatF0, material.clearcoatF90, dotNVcc );
		outgoingLight = outgoingLight * ( 1.0 - material.clearcoat * Fcc ) + ( clearcoatSpecularDirect + clearcoatSpecularIndirect ) * material.clearcoat;
	#endif
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`,kx=`#define TOON
varying vec3 vViewPosition;
#include <common>
#include <batching_pars_vertex>
#include <uv_pars_vertex>
#include <displacementmap_pars_vertex>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <normal_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <shadowmap_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <normal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <displacementmap_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	vViewPosition = - mvPosition.xyz;
	#include <worldpos_vertex>
	#include <shadowmap_vertex>
	#include <fog_vertex>
}`,Vx=`#define TOON
uniform vec3 diffuse;
uniform vec3 emissive;
uniform float opacity;
#include <common>
#include <packing>
#include <dithering_pars_fragment>
#include <color_pars_fragment>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <aomap_pars_fragment>
#include <lightmap_pars_fragment>
#include <emissivemap_pars_fragment>
#include <gradientmap_pars_fragment>
#include <fog_pars_fragment>
#include <bsdfs>
#include <lights_pars_begin>
#include <normal_pars_fragment>
#include <lights_toon_pars_fragment>
#include <shadowmap_pars_fragment>
#include <bumpmap_pars_fragment>
#include <normalmap_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	ReflectedLight reflectedLight = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	vec3 totalEmissiveRadiance = emissive;
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <color_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	#include <normal_fragment_begin>
	#include <normal_fragment_maps>
	#include <emissivemap_fragment>
	#include <lights_toon_fragment>
	#include <lights_fragment_begin>
	#include <lights_fragment_maps>
	#include <lights_fragment_end>
	#include <aomap_fragment>
	vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
	#include <dithering_fragment>
}`,Hx=`uniform float size;
uniform float scale;
#include <common>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <morphtarget_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
#ifdef USE_POINTS_UV
	varying vec2 vUv;
	uniform mat3 uvTransform;
#endif
void main() {
	#ifdef USE_POINTS_UV
		vUv = ( uvTransform * vec3( uv, 1 ) ).xy;
	#endif
	#include <color_vertex>
	#include <morphinstance_vertex>
	#include <morphcolor_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <project_vertex>
	gl_PointSize = size;
	#ifdef USE_SIZEATTENUATION
		bool isPerspective = isPerspectiveMatrix( projectionMatrix );
		if ( isPerspective ) gl_PointSize *= ( scale / - mvPosition.z );
	#endif
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	#include <worldpos_vertex>
	#include <fog_vertex>
}`,Gx=`uniform vec3 diffuse;
uniform float opacity;
#include <common>
#include <color_pars_fragment>
#include <map_particle_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <fog_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	vec3 outgoingLight = vec3( 0.0 );
	#include <logdepthbuf_fragment>
	#include <map_particle_fragment>
	#include <color_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	outgoingLight = diffuseColor.rgb;
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
	#include <premultiplied_alpha_fragment>
}`,Wx=`#include <common>
#include <batching_pars_vertex>
#include <fog_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <shadowmap_pars_vertex>
void main() {
	#include <batching_vertex>
	#include <beginnormal_vertex>
	#include <morphinstance_vertex>
	#include <morphnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <defaultnormal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
	#include <project_vertex>
	#include <logdepthbuf_vertex>
	#include <worldpos_vertex>
	#include <shadowmap_vertex>
	#include <fog_vertex>
}`,Xx=`uniform vec3 color;
uniform float opacity;
#include <common>
#include <packing>
#include <fog_pars_fragment>
#include <bsdfs>
#include <lights_pars_begin>
#include <logdepthbuf_pars_fragment>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
void main() {
	#include <logdepthbuf_fragment>
	gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
}`,qx=`uniform float rotation;
uniform vec2 center;
#include <common>
#include <uv_pars_vertex>
#include <fog_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <clipping_planes_pars_vertex>
void main() {
	#include <uv_vertex>
	vec4 mvPosition = modelViewMatrix[ 3 ];
	vec2 scale = vec2( length( modelMatrix[ 0 ].xyz ), length( modelMatrix[ 1 ].xyz ) );
	#ifndef USE_SIZEATTENUATION
		bool isPerspective = isPerspectiveMatrix( projectionMatrix );
		if ( isPerspective ) scale *= - mvPosition.z;
	#endif
	vec2 alignedPosition = ( position.xy - ( center - vec2( 0.5 ) ) ) * scale;
	vec2 rotatedPosition;
	rotatedPosition.x = cos( rotation ) * alignedPosition.x - sin( rotation ) * alignedPosition.y;
	rotatedPosition.y = sin( rotation ) * alignedPosition.x + cos( rotation ) * alignedPosition.y;
	mvPosition.xy += rotatedPosition;
	gl_Position = projectionMatrix * mvPosition;
	#include <logdepthbuf_vertex>
	#include <clipping_planes_vertex>
	#include <fog_vertex>
}`,Yx=`uniform vec3 diffuse;
uniform float opacity;
#include <common>
#include <uv_pars_fragment>
#include <map_pars_fragment>
#include <alphamap_pars_fragment>
#include <alphatest_pars_fragment>
#include <alphahash_pars_fragment>
#include <fog_pars_fragment>
#include <logdepthbuf_pars_fragment>
#include <clipping_planes_pars_fragment>
void main() {
	vec4 diffuseColor = vec4( diffuse, opacity );
	#include <clipping_planes_fragment>
	vec3 outgoingLight = vec3( 0.0 );
	#include <logdepthbuf_fragment>
	#include <map_fragment>
	#include <alphamap_fragment>
	#include <alphatest_fragment>
	#include <alphahash_fragment>
	outgoingLight = diffuseColor.rgb;
	#include <opaque_fragment>
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
}`,Ye={alphahash_fragment:mv,alphahash_pars_fragment:gv,alphamap_fragment:vv,alphamap_pars_fragment:_v,alphatest_fragment:xv,alphatest_pars_fragment:Av,aomap_fragment:yv,aomap_pars_fragment:Mv,batching_pars_vertex:Sv,batching_vertex:bv,begin_vertex:Ev,beginnormal_vertex:wv,bsdfs:Tv,iridescence_fragment:Cv,bumpmap_pars_fragment:Rv,clipping_planes_fragment:Iv,clipping_planes_pars_fragment:Lv,clipping_planes_pars_vertex:Pv,clipping_planes_vertex:Dv,color_fragment:Uv,color_pars_fragment:Nv,color_pars_vertex:Ov,color_vertex:Fv,common:Bv,cube_uv_reflection_fragment:zv,defaultnormal_vertex:kv,displacementmap_pars_vertex:Vv,displacementmap_vertex:Hv,emissivemap_fragment:Gv,emissivemap_pars_fragment:Wv,colorspace_fragment:Xv,colorspace_pars_fragment:qv,envmap_fragment:Yv,envmap_common_pars_fragment:Qv,envmap_pars_fragment:Zv,envmap_pars_vertex:Jv,envmap_physical_pars_fragment:o_,envmap_vertex:Kv,fog_vertex:$v,fog_pars_vertex:jv,fog_fragment:e_,fog_pars_fragment:t_,gradientmap_pars_fragment:n_,lightmap_pars_fragment:i_,lights_lambert_fragment:s_,lights_lambert_pars_fragment:r_,lights_pars_begin:a_,lights_toon_fragment:l_,lights_toon_pars_fragment:c_,lights_phong_fragment:h_,lights_phong_pars_fragment:u_,lights_physical_fragment:f_,lights_physical_pars_fragment:d_,lights_fragment_begin:p_,lights_fragment_maps:m_,lights_fragment_end:g_,logdepthbuf_fragment:v_,logdepthbuf_pars_fragment:__,logdepthbuf_pars_vertex:x_,logdepthbuf_vertex:A_,map_fragment:y_,map_pars_fragment:M_,map_particle_fragment:S_,map_particle_pars_fragment:b_,metalnessmap_fragment:E_,metalnessmap_pars_fragment:w_,morphinstance_vertex:T_,morphcolor_vertex:C_,morphnormal_vertex:R_,morphtarget_pars_vertex:I_,morphtarget_vertex:L_,normal_fragment_begin:P_,normal_fragment_maps:D_,normal_pars_fragment:U_,normal_pars_vertex:N_,normal_vertex:O_,normalmap_pars_fragment:F_,clearcoat_normal_fragment_begin:B_,clearcoat_normal_fragment_maps:z_,clearcoat_pars_fragment:k_,iridescence_pars_fragment:V_,opaque_fragment:H_,packing:G_,premultiplied_alpha_fragment:W_,project_vertex:X_,dithering_fragment:q_,dithering_pars_fragment:Y_,roughnessmap_fragment:Q_,roughnessmap_pars_fragment:Z_,shadowmap_pars_fragment:J_,shadowmap_pars_vertex:K_,shadowmap_vertex:$_,shadowmask_pars_fragment:j_,skinbase_vertex:ex,skinning_pars_vertex:tx,skinning_vertex:nx,skinnormal_vertex:ix,specularmap_fragment:sx,specularmap_pars_fragment:rx,tonemapping_fragment:ax,tonemapping_pars_fragment:ox,transmission_fragment:lx,transmission_pars_fragment:cx,uv_pars_fragment:hx,uv_pars_vertex:ux,uv_vertex:fx,worldpos_vertex:dx,background_vert:px,background_frag:mx,backgroundCube_vert:gx,backgroundCube_frag:vx,cube_vert:_x,cube_frag:xx,depth_vert:Ax,depth_frag:yx,distanceRGBA_vert:Mx,distanceRGBA_frag:Sx,equirect_vert:bx,equirect_frag:Ex,linedashed_vert:wx,linedashed_frag:Tx,meshbasic_vert:Cx,meshbasic_frag:Rx,meshlambert_vert:Ix,meshlambert_frag:Lx,meshmatcap_vert:Px,meshmatcap_frag:Dx,meshnormal_vert:Ux,meshnormal_frag:Nx,meshphong_vert:Ox,meshphong_frag:Fx,meshphysical_vert:Bx,meshphysical_frag:zx,meshtoon_vert:kx,meshtoon_frag:Vx,points_vert:Hx,points_frag:Gx,shadow_vert:Wx,shadow_frag:Xx,sprite_vert:qx,sprite_frag:Yx},de={common:{diffuse:{value:new me(16777215)},opacity:{value:1},map:{value:null},mapTransform:{value:new Xe},alphaMap:{value:null},alphaMapTransform:{value:new Xe},alphaTest:{value:0}},specularmap:{specularMap:{value:null},specularMapTransform:{value:new Xe}},envmap:{envMap:{value:null},envMapRotation:{value:new Xe},flipEnvMap:{value:-1},reflectivity:{value:1},ior:{value:1.5},refractionRatio:{value:.98}},aomap:{aoMap:{value:null},aoMapIntensity:{value:1},aoMapTransform:{value:new Xe}},lightmap:{lightMap:{value:null},lightMapIntensity:{value:1},lightMapTransform:{value:new Xe}},bumpmap:{bumpMap:{value:null},bumpMapTransform:{value:new Xe},bumpScale:{value:1}},normalmap:{normalMap:{value:null},normalMapTransform:{value:new Xe},normalScale:{value:new K(1,1)}},displacementmap:{displacementMap:{value:null},displacementMapTransform:{value:new Xe},displacementScale:{value:1},displacementBias:{value:0}},emissivemap:{emissiveMap:{value:null},emissiveMapTransform:{value:new Xe}},metalnessmap:{metalnessMap:{value:null},metalnessMapTransform:{value:new Xe}},roughnessmap:{roughnessMap:{value:null},roughnessMapTransform:{value:new Xe}},gradientmap:{gradientMap:{value:null}},fog:{fogDensity:{value:25e-5},fogNear:{value:1},fogFar:{value:2e3},fogColor:{value:new me(16777215)}},lights:{ambientLightColor:{value:[]},lightProbe:{value:[]},directionalLights:{value:[],properties:{direction:{},color:{}}},directionalLightShadows:{value:[],properties:{shadowIntensity:1,shadowBias:{},shadowNormalBias:{},shadowRadius:{},shadowMapSize:{}}},directionalShadowMap:{value:[]},directionalShadowMatrix:{value:[]},spotLights:{value:[],properties:{color:{},position:{},direction:{},distance:{},coneCos:{},penumbraCos:{},decay:{}}},spotLightShadows:{value:[],properties:{shadowIntensity:1,shadowBias:{},shadowNormalBias:{},shadowRadius:{},shadowMapSize:{}}},spotLightMap:{value:[]},spotShadowMap:{value:[]},spotLightMatrix:{value:[]},pointLights:{value:[],properties:{color:{},position:{},decay:{},distance:{}}},pointLightShadows:{value:[],properties:{shadowIntensity:1,shadowBias:{},shadowNormalBias:{},shadowRadius:{},shadowMapSize:{},shadowCameraNear:{},shadowCameraFar:{}}},pointShadowMap:{value:[]},pointShadowMatrix:{value:[]},hemisphereLights:{value:[],properties:{direction:{},skyColor:{},groundColor:{}}},rectAreaLights:{value:[],properties:{color:{},position:{},width:{},height:{}}},ltc_1:{value:null},ltc_2:{value:null}},points:{diffuse:{value:new me(16777215)},opacity:{value:1},size:{value:1},scale:{value:1},map:{value:null},alphaMap:{value:null},alphaMapTransform:{value:new Xe},alphaTest:{value:0},uvTransform:{value:new Xe}},sprite:{diffuse:{value:new me(16777215)},opacity:{value:1},center:{value:new K(.5,.5)},rotation:{value:0},map:{value:null},mapTransform:{value:new Xe},alphaMap:{value:null},alphaMapTransform:{value:new Xe},alphaTest:{value:0}}},Un={basic:{uniforms:Yt([de.common,de.specularmap,de.envmap,de.aomap,de.lightmap,de.fog]),vertexShader:Ye.meshbasic_vert,fragmentShader:Ye.meshbasic_frag},lambert:{uniforms:Yt([de.common,de.specularmap,de.envmap,de.aomap,de.lightmap,de.emissivemap,de.bumpmap,de.normalmap,de.displacementmap,de.fog,de.lights,{emissive:{value:new me(0)}}]),vertexShader:Ye.meshlambert_vert,fragmentShader:Ye.meshlambert_frag},phong:{uniforms:Yt([de.common,de.specularmap,de.envmap,de.aomap,de.lightmap,de.emissivemap,de.bumpmap,de.normalmap,de.displacementmap,de.fog,de.lights,{emissive:{value:new me(0)},specular:{value:new me(1118481)},shininess:{value:30}}]),vertexShader:Ye.meshphong_vert,fragmentShader:Ye.meshphong_frag},standard:{uniforms:Yt([de.common,de.envmap,de.aomap,de.lightmap,de.emissivemap,de.bumpmap,de.normalmap,de.displacementmap,de.roughnessmap,de.metalnessmap,de.fog,de.lights,{emissive:{value:new me(0)},roughness:{value:1},metalness:{value:0},envMapIntensity:{value:1}}]),vertexShader:Ye.meshphysical_vert,fragmentShader:Ye.meshphysical_frag},toon:{uniforms:Yt([de.common,de.aomap,de.lightmap,de.emissivemap,de.bumpmap,de.normalmap,de.displacementmap,de.gradientmap,de.fog,de.lights,{emissive:{value:new me(0)}}]),vertexShader:Ye.meshtoon_vert,fragmentShader:Ye.meshtoon_frag},matcap:{uniforms:Yt([de.common,de.bumpmap,de.normalmap,de.displacementmap,de.fog,{matcap:{value:null}}]),vertexShader:Ye.meshmatcap_vert,fragmentShader:Ye.meshmatcap_frag},points:{uniforms:Yt([de.points,de.fog]),vertexShader:Ye.points_vert,fragmentShader:Ye.points_frag},dashed:{uniforms:Yt([de.common,de.fog,{scale:{value:1},dashSize:{value:1},totalSize:{value:2}}]),vertexShader:Ye.linedashed_vert,fragmentShader:Ye.linedashed_frag},depth:{uniforms:Yt([de.common,de.displacementmap]),vertexShader:Ye.depth_vert,fragmentShader:Ye.depth_frag},normal:{uniforms:Yt([de.common,de.bumpmap,de.normalmap,de.displacementmap,{opacity:{value:1}}]),vertexShader:Ye.meshnormal_vert,fragmentShader:Ye.meshnormal_frag},sprite:{uniforms:Yt([de.sprite,de.fog]),vertexShader:Ye.sprite_vert,fragmentShader:Ye.sprite_frag},background:{uniforms:{uvTransform:{value:new Xe},t2D:{value:null},backgroundIntensity:{value:1}},vertexShader:Ye.background_vert,fragmentShader:Ye.background_frag},backgroundCube:{uniforms:{envMap:{value:null},flipEnvMap:{value:-1},backgroundBlurriness:{value:0},backgroundIntensity:{value:1},backgroundRotation:{value:new Xe}},vertexShader:Ye.backgroundCube_vert,fragmentShader:Ye.backgroundCube_frag},cube:{uniforms:{tCube:{value:null},tFlip:{value:-1},opacity:{value:1}},vertexShader:Ye.cube_vert,fragmentShader:Ye.cube_frag},equirect:{uniforms:{tEquirect:{value:null}},vertexShader:Ye.equirect_vert,fragmentShader:Ye.equirect_frag},distanceRGBA:{uniforms:Yt([de.common,de.displacementmap,{referencePosition:{value:new R},nearDistance:{value:1},farDistance:{value:1e3}}]),vertexShader:Ye.distanceRGBA_vert,fragmentShader:Ye.distanceRGBA_frag},shadow:{uniforms:Yt([de.lights,de.fog,{color:{value:new me(0)},opacity:{value:1}}]),vertexShader:Ye.shadow_vert,fragmentShader:Ye.shadow_frag}};Un.physical={uniforms:Yt([Un.standard.uniforms,{clearcoat:{value:0},clearcoatMap:{value:null},clearcoatMapTransform:{value:new Xe},clearcoatNormalMap:{value:null},clearcoatNormalMapTransform:{value:new Xe},clearcoatNormalScale:{value:new K(1,1)},clearcoatRoughness:{value:0},clearcoatRoughnessMap:{value:null},clearcoatRoughnessMapTransform:{value:new Xe},dispersion:{value:0},iridescence:{value:0},iridescenceMap:{value:null},iridescenceMapTransform:{value:new Xe},iridescenceIOR:{value:1.3},iridescenceThicknessMinimum:{value:100},iridescenceThicknessMaximum:{value:400},iridescenceThicknessMap:{value:null},iridescenceThicknessMapTransform:{value:new Xe},sheen:{value:0},sheenColor:{value:new me(0)},sheenColorMap:{value:null},sheenColorMapTransform:{value:new Xe},sheenRoughness:{value:1},sheenRoughnessMap:{value:null},sheenRoughnessMapTransform:{value:new Xe},transmission:{value:0},transmissionMap:{value:null},transmissionMapTransform:{value:new Xe},transmissionSamplerSize:{value:new K},transmissionSamplerMap:{value:null},thickness:{value:0},thicknessMap:{value:null},thicknessMapTransform:{value:new Xe},attenuationDistance:{value:0},attenuationColor:{value:new me(0)},specularColor:{value:new me(1,1,1)},specularColorMap:{value:null},specularColorMapTransform:{value:new Xe},specularIntensity:{value:1},specularIntensityMap:{value:null},specularIntensityMapTransform:{value:new Xe},anisotropyVector:{value:new K},anisotropyMap:{value:null},anisotropyMapTransform:{value:new Xe}}]),vertexShader:Ye.meshphysical_vert,fragmentShader:Ye.meshphysical_frag};var uo={r:0,b:0,g:0},Bi=new fn,Qx=new Oe;function Zx(i,e,t,n,s,r,a){let o=new me(0),l=r===!0?0:1,c,h,f=null,u=0,d=null;function m(x){let _=x.isScene===!0?x.background:null;return _&&_.isTexture&&(_=(x.backgroundBlurriness>0?t:e).get(_)),_}function v(x){let _=!1,y=m(x);y===null?g(o,l):y&&y.isColor&&(g(y,1),_=!0);let P=i.xr.getEnvironmentBlendMode();P==="additive"?n.buffers.color.setClear(0,0,0,1,a):P==="alpha-blend"&&n.buffers.color.setClear(0,0,0,0,a),(i.autoClear||_)&&(n.buffers.depth.setTest(!0),n.buffers.depth.setMask(!0),n.buffers.color.setMask(!0),i.clear(i.autoClearColor,i.autoClearDepth,i.autoClearStencil))}function p(x,_){let y=m(_);y&&(y.isCubeTexture||y.mapping===ar)?(h===void 0&&(h=new dt(new ss(1,1,1),new Wt({name:"BackgroundCubeMaterial",uniforms:Js(Un.backgroundCube.uniforms),vertexShader:Un.backgroundCube.vertexShader,fragmentShader:Un.backgroundCube.fragmentShader,side:Zt,depthTest:!1,depthWrite:!1,fog:!1})),h.geometry.deleteAttribute("normal"),h.geometry.deleteAttribute("uv"),h.onBeforeRender=function(P,w,b){this.matrixWorld.copyPosition(b.matrixWorld)},Object.defineProperty(h.material,"envMap",{get:function(){return this.uniforms.envMap.value}}),s.update(h)),Bi.copy(_.backgroundRotation),Bi.x*=-1,Bi.y*=-1,Bi.z*=-1,y.isCubeTexture&&y.isRenderTargetTexture===!1&&(Bi.y*=-1,Bi.z*=-1),h.material.uniforms.envMap.value=y,h.material.uniforms.flipEnvMap.value=y.isCubeTexture&&y.isRenderTargetTexture===!1?-1:1,h.material.uniforms.backgroundBlurriness.value=_.backgroundBlurriness,h.material.uniforms.backgroundIntensity.value=_.backgroundIntensity,h.material.uniforms.backgroundRotation.value.setFromMatrix4(Qx.makeRotationFromEuler(Bi)),h.material.toneMapped=nt.getTransfer(y.colorSpace)!==ft,(f!==y||u!==y.version||d!==i.toneMapping)&&(h.material.needsUpdate=!0,f=y,u=y.version,d=i.toneMapping),h.layers.enableAll(),x.unshift(h,h.geometry,h.material,0,0,null)):y&&y.isTexture&&(c===void 0&&(c=new dt(new $s(2,2),new Wt({name:"BackgroundMaterial",uniforms:Js(Un.background.uniforms),vertexShader:Un.background.vertexShader,fragmentShader:Un.background.fragmentShader,side:oi,depthTest:!1,depthWrite:!1,fog:!1})),c.geometry.deleteAttribute("normal"),Object.defineProperty(c.material,"map",{get:function(){return this.uniforms.t2D.value}}),s.update(c)),c.material.uniforms.t2D.value=y,c.material.uniforms.backgroundIntensity.value=_.backgroundIntensity,c.material.toneMapped=nt.getTransfer(y.colorSpace)!==ft,y.matrixAutoUpdate===!0&&y.updateMatrix(),c.material.uniforms.uvTransform.value.copy(y.matrix),(f!==y||u!==y.version||d!==i.toneMapping)&&(c.material.needsUpdate=!0,f=y,u=y.version,d=i.toneMapping),c.layers.enableAll(),x.unshift(c,c.geometry,c.material,0,0,null))}function g(x,_){x.getRGB(uo,Zm(i)),n.buffers.color.setClear(uo.r,uo.g,uo.b,_,a)}return{getClearColor:function(){return o},setClearColor:function(x,_=1){o.set(x),l=_,g(o,l)},getClearAlpha:function(){return l},setClearAlpha:function(x){l=x,g(o,l)},render:v,addToRenderList:p}}function Jx(i,e){let t=i.getParameter(i.MAX_VERTEX_ATTRIBS),n={},s=u(null),r=s,a=!1;function o(A,S,F,z,W){let $=!1,V=f(z,F,S);r!==V&&(r=V,c(r.object)),$=d(A,z,F,W),$&&m(A,z,F,W),W!==null&&e.update(W,i.ELEMENT_ARRAY_BUFFER),($||a)&&(a=!1,y(A,S,F,z),W!==null&&i.bindBuffer(i.ELEMENT_ARRAY_BUFFER,e.get(W).buffer))}function l(){return i.createVertexArray()}function c(A){return i.bindVertexArray(A)}function h(A){return i.deleteVertexArray(A)}function f(A,S,F){let z=F.wireframe===!0,W=n[A.id];W===void 0&&(W={},n[A.id]=W);let $=W[S.id];$===void 0&&($={},W[S.id]=$);let V=$[z];return V===void 0&&(V=u(l()),$[z]=V),V}function u(A){let S=[],F=[],z=[];for(let W=0;W<t;W++)S[W]=0,F[W]=0,z[W]=0;return{geometry:null,program:null,wireframe:!1,newAttributes:S,enabledAttributes:F,attributeDivisors:z,object:A,attributes:{},index:null}}function d(A,S,F,z){let W=r.attributes,$=S.attributes,V=0,se=F.getAttributes();for(let X in se)if(se[X].location>=0){let ee=W[X],ce=$[X];if(ce===void 0&&(X==="instanceMatrix"&&A.instanceMatrix&&(ce=A.instanceMatrix),X==="instanceColor"&&A.instanceColor&&(ce=A.instanceColor)),ee===void 0||ee.attribute!==ce||ce&&ee.data!==ce.data)return!0;V++}return r.attributesNum!==V||r.index!==z}function m(A,S,F,z){let W={},$=S.attributes,V=0,se=F.getAttributes();for(let X in se)if(se[X].location>=0){let ee=$[X];ee===void 0&&(X==="instanceMatrix"&&A.instanceMatrix&&(ee=A.instanceMatrix),X==="instanceColor"&&A.instanceColor&&(ee=A.instanceColor));let ce={};ce.attribute=ee,ee&&ee.data&&(ce.data=ee.data),W[X]=ce,V++}r.attributes=W,r.attributesNum=V,r.index=z}function v(){let A=r.newAttributes;for(let S=0,F=A.length;S<F;S++)A[S]=0}function p(A){g(A,0)}function g(A,S){let F=r.newAttributes,z=r.enabledAttributes,W=r.attributeDivisors;F[A]=1,z[A]===0&&(i.enableVertexAttribArray(A),z[A]=1),W[A]!==S&&(i.vertexAttribDivisor(A,S),W[A]=S)}function x(){let A=r.newAttributes,S=r.enabledAttributes;for(let F=0,z=S.length;F<z;F++)S[F]!==A[F]&&(i.disableVertexAttribArray(F),S[F]=0)}function _(A,S,F,z,W,$,V){V===!0?i.vertexAttribIPointer(A,S,F,W,$):i.vertexAttribPointer(A,S,F,z,W,$)}function y(A,S,F,z){v();let W=z.attributes,$=F.getAttributes(),V=S.defaultAttributeValues;for(let se in $){let X=$[se];if(X.location>=0){let j=W[se];if(j===void 0&&(se==="instanceMatrix"&&A.instanceMatrix&&(j=A.instanceMatrix),se==="instanceColor"&&A.instanceColor&&(j=A.instanceColor)),j!==void 0){let ee=j.normalized,ce=j.itemSize,Ne=e.get(j);if(Ne===void 0)continue;let Ke=Ne.buffer,Q=Ne.type,re=Ne.bytesPerElement,be=Q===i.INT||Q===i.UNSIGNED_INT||j.gpuType===Uc;if(j.isInterleavedBufferAttribute){let ge=j.data,Be=ge.stride,Fe=j.offset;if(ge.isInstancedInterleavedBuffer){for(let Ge=0;Ge<X.locationSize;Ge++)g(X.location+Ge,ge.meshPerAttribute);A.isInstancedMesh!==!0&&z._maxInstanceCount===void 0&&(z._maxInstanceCount=ge.meshPerAttribute*ge.count)}else for(let Ge=0;Ge<X.locationSize;Ge++)p(X.location+Ge);i.bindBuffer(i.ARRAY_BUFFER,Ke);for(let Ge=0;Ge<X.locationSize;Ge++)_(X.location+Ge,ce/X.locationSize,Q,ee,Be*re,(Fe+ce/X.locationSize*Ge)*re,be)}else{if(j.isInstancedBufferAttribute){for(let ge=0;ge<X.locationSize;ge++)g(X.location+ge,j.meshPerAttribute);A.isInstancedMesh!==!0&&z._maxInstanceCount===void 0&&(z._maxInstanceCount=j.meshPerAttribute*j.count)}else for(let ge=0;ge<X.locationSize;ge++)p(X.location+ge);i.bindBuffer(i.ARRAY_BUFFER,Ke);for(let ge=0;ge<X.locationSize;ge++)_(X.location+ge,ce/X.locationSize,Q,ee,ce*re,ce/X.locationSize*ge*re,be)}}else if(V!==void 0){let ee=V[se];if(ee!==void 0)switch(ee.length){case 2:i.vertexAttrib2fv(X.location,ee);break;case 3:i.vertexAttrib3fv(X.location,ee);break;case 4:i.vertexAttrib4fv(X.location,ee);break;default:i.vertexAttrib1fv(X.location,ee)}}}}x()}function P(){L();for(let A in n){let S=n[A];for(let F in S){let z=S[F];for(let W in z)h(z[W].object),delete z[W];delete S[F]}delete n[A]}}function w(A){if(n[A.id]===void 0)return;let S=n[A.id];for(let F in S){let z=S[F];for(let W in z)h(z[W].object),delete z[W];delete S[F]}delete n[A.id]}function b(A){for(let S in n){let F=n[S];if(F[A.id]===void 0)continue;let z=F[A.id];for(let W in z)h(z[W].object),delete z[W];delete F[A.id]}}function L(){k(),a=!0,r!==s&&(r=s,c(r.object))}function k(){s.geometry=null,s.program=null,s.wireframe=!1}return{setup:o,reset:L,resetDefaultState:k,dispose:P,releaseStatesOfGeometry:w,releaseStatesOfProgram:b,initAttributes:v,enableAttribute:p,disableUnusedAttributes:x}}function Kx(i,e,t){let n;function s(c){n=c}function r(c,h){i.drawArrays(n,c,h),t.update(h,n,1)}function a(c,h,f){f!==0&&(i.drawArraysInstanced(n,c,h,f),t.update(h,n,f))}function o(c,h,f){if(f===0)return;e.get("WEBGL_multi_draw").multiDrawArraysWEBGL(n,c,0,h,0,f);let d=0;for(let m=0;m<f;m++)d+=h[m];t.update(d,n,1)}function l(c,h,f,u){if(f===0)return;let d=e.get("WEBGL_multi_draw");if(d===null)for(let m=0;m<c.length;m++)a(c[m],h[m],u[m]);else{d.multiDrawArraysInstancedWEBGL(n,c,0,h,0,u,0,f);let m=0;for(let v=0;v<f;v++)m+=h[v];for(let v=0;v<u.length;v++)t.update(m,n,u[v])}}this.setMode=s,this.render=r,this.renderInstances=a,this.renderMultiDraw=o,this.renderMultiDrawInstances=l}function $x(i,e,t,n){let s;function r(){if(s!==void 0)return s;if(e.has("EXT_texture_filter_anisotropic")===!0){let b=e.get("EXT_texture_filter_anisotropic");s=i.getParameter(b.MAX_TEXTURE_MAX_ANISOTROPY_EXT)}else s=0;return s}function a(b){return!(b!==Pt&&n.convert(b)!==i.getParameter(i.IMPLEMENTATION_COLOR_READ_FORMAT))}function o(b){let L=b===or&&(e.has("EXT_color_buffer_half_float")||e.has("EXT_color_buffer_float"));return!(b!==Xn&&n.convert(b)!==i.getParameter(i.IMPLEMENTATION_COLOR_READ_TYPE)&&b!==nn&&!L)}function l(b){if(b==="highp"){if(i.getShaderPrecisionFormat(i.VERTEX_SHADER,i.HIGH_FLOAT).precision>0&&i.getShaderPrecisionFormat(i.FRAGMENT_SHADER,i.HIGH_FLOAT).precision>0)return"highp";b="mediump"}return b==="mediump"&&i.getShaderPrecisionFormat(i.VERTEX_SHADER,i.MEDIUM_FLOAT).precision>0&&i.getShaderPrecisionFormat(i.FRAGMENT_SHADER,i.MEDIUM_FLOAT).precision>0?"mediump":"lowp"}let c=t.precision!==void 0?t.precision:"highp",h=l(c);h!==c&&(console.warn("THREE.WebGLRenderer:",c,"not supported, using",h,"instead."),c=h);let f=t.logarithmicDepthBuffer===!0,u=t.reverseDepthBuffer===!0&&e.has("EXT_clip_control");if(u===!0){let b=e.get("EXT_clip_control");b.clipControlEXT(b.LOWER_LEFT_EXT,b.ZERO_TO_ONE_EXT)}let d=i.getParameter(i.MAX_TEXTURE_IMAGE_UNITS),m=i.getParameter(i.MAX_VERTEX_TEXTURE_IMAGE_UNITS),v=i.getParameter(i.MAX_TEXTURE_SIZE),p=i.getParameter(i.MAX_CUBE_MAP_TEXTURE_SIZE),g=i.getParameter(i.MAX_VERTEX_ATTRIBS),x=i.getParameter(i.MAX_VERTEX_UNIFORM_VECTORS),_=i.getParameter(i.MAX_VARYING_VECTORS),y=i.getParameter(i.MAX_FRAGMENT_UNIFORM_VECTORS),P=m>0,w=i.getParameter(i.MAX_SAMPLES);return{isWebGL2:!0,getMaxAnisotropy:r,getMaxPrecision:l,textureFormatReadable:a,textureTypeReadable:o,precision:c,logarithmicDepthBuffer:f,reverseDepthBuffer:u,maxTextures:d,maxVertexTextures:m,maxTextureSize:v,maxCubemapSize:p,maxAttributes:g,maxVertexUniforms:x,maxVaryings:_,maxFragmentUniforms:y,vertexTextures:P,maxSamples:w}}function jx(i){let e=this,t=null,n=0,s=!1,r=!1,a=new zn,o=new Xe,l={value:null,needsUpdate:!1};this.uniform=l,this.numPlanes=0,this.numIntersection=0,this.init=function(f,u){let d=f.length!==0||u||n!==0||s;return s=u,n=f.length,d},this.beginShadows=function(){r=!0,h(null)},this.endShadows=function(){r=!1},this.setGlobalState=function(f,u){t=h(f,u,0)},this.setState=function(f,u,d){let m=f.clippingPlanes,v=f.clipIntersection,p=f.clipShadows,g=i.get(f);if(!s||m===null||m.length===0||r&&!p)r?h(null):c();else{let x=r?0:n,_=x*4,y=g.clippingState||null;l.value=y,y=h(m,u,_,d);for(let P=0;P!==_;++P)y[P]=t[P];g.clippingState=y,this.numIntersection=v?this.numPlanes:0,this.numPlanes+=x}};function c(){l.value!==t&&(l.value=t,l.needsUpdate=n>0),e.numPlanes=n,e.numIntersection=0}function h(f,u,d,m){let v=f!==null?f.length:0,p=null;if(v!==0){if(p=l.value,m!==!0||p===null){let g=d+v*4,x=u.matrixWorldInverse;o.getNormalMatrix(x),(p===null||p.length<g)&&(p=new Float32Array(g));for(let _=0,y=d;_!==v;++_,y+=4)a.copy(f[_]).applyMatrix4(x,o),a.normal.toArray(p,y),p[y+3]=a.constant}l.value=p,l.needsUpdate=!0}return e.numPlanes=v,e.numIntersection=0,p}}function eA(i){let e=new WeakMap;function t(a,o){return o===Wr?a.mapping=li:o===Xr&&(a.mapping=bi),a}function n(a){if(a&&a.isTexture){let o=a.mapping;if(o===Wr||o===Xr)if(e.has(a)){let l=e.get(a).texture;return t(l,a.mapping)}else{let l=a.image;if(l&&l.height>0){let c=new Tl(l.height);return c.fromEquirectangularTexture(i,a),e.set(a,c),a.addEventListener("dispose",s),t(c.texture,a.mapping)}else return null}}return a}function s(a){let o=a.target;o.removeEventListener("dispose",s);let l=e.get(o);l!==void 0&&(e.delete(o),l.dispose())}function r(){e=new WeakMap}return{get:n,dispose:r}}var wi=class extends Ks{constructor(e=-1,t=1,n=1,s=-1,r=.1,a=2e3){super(),this.isOrthographicCamera=!0,this.type="OrthographicCamera",this.zoom=1,this.view=null,this.left=e,this.right=t,this.top=n,this.bottom=s,this.near=r,this.far=a,this.updateProjectionMatrix()}copy(e,t){return super.copy(e,t),this.left=e.left,this.right=e.right,this.top=e.top,this.bottom=e.bottom,this.near=e.near,this.far=e.far,this.zoom=e.zoom,this.view=e.view===null?null:Object.assign({},e.view),this}setViewOffset(e,t,n,s,r,a){this.view===null&&(this.view={enabled:!0,fullWidth:1,fullHeight:1,offsetX:0,offsetY:0,width:1,height:1}),this.view.enabled=!0,this.view.fullWidth=e,this.view.fullHeight=t,this.view.offsetX=n,this.view.offsetY=s,this.view.width=r,this.view.height=a,this.updateProjectionMatrix()}clearViewOffset(){this.view!==null&&(this.view.enabled=!1),this.updateProjectionMatrix()}updateProjectionMatrix(){let e=(this.right-this.left)/(2*this.zoom),t=(this.top-this.bottom)/(2*this.zoom),n=(this.right+this.left)/2,s=(this.top+this.bottom)/2,r=n-e,a=n+e,o=s+t,l=s-t;if(this.view!==null&&this.view.enabled){let c=(this.right-this.left)/this.view.fullWidth/this.zoom,h=(this.top-this.bottom)/this.view.fullHeight/this.zoom;r+=c*this.view.offsetX,a=r+c*this.view.width,o-=h*this.view.offsetY,l=o-h*this.view.height}this.projectionMatrix.makeOrthographic(r,a,o,l,this.near,this.far,this.coordinateSystem),this.projectionMatrixInverse.copy(this.projectionMatrix).invert()}toJSON(e){let t=super.toJSON(e);return t.object.zoom=this.zoom,t.object.left=this.left,t.object.right=this.right,t.object.top=this.top,t.object.bottom=this.bottom,t.object.near=this.near,t.object.far=this.far,this.view!==null&&(t.object.view=Object.assign({},this.view)),t}},Hs=4,Gd=[.125,.215,.35,.446,.526,.582],Qi=20,Oh=new wi,Wd=new me,Fh=null,Bh=0,zh=0,kh=!1,Yi=(1+Math.sqrt(5))/2,Us=1/Yi,Xd=[new R(-Yi,Us,0),new R(Yi,Us,0),new R(-Us,0,Yi),new R(Us,0,Yi),new R(0,Yi,-Us),new R(0,Yi,Us),new R(-1,1,-1),new R(1,1,-1),new R(-1,1,1),new R(1,1,1)],ra=class{constructor(e){this._renderer=e,this._pingPongRenderTarget=null,this._lodMax=0,this._cubeSize=0,this._lodPlanes=[],this._sizeLods=[],this._sigmas=[],this._blurMaterial=null,this._cubemapMaterial=null,this._equirectMaterial=null,this._compileMaterial(this._blurMaterial)}fromScene(e,t=0,n=.1,s=100){Fh=this._renderer.getRenderTarget(),Bh=this._renderer.getActiveCubeFace(),zh=this._renderer.getActiveMipmapLevel(),kh=this._renderer.xr.enabled,this._renderer.xr.enabled=!1,this._setSize(256);let r=this._allocateTargets();return r.depthBuffer=!0,this._sceneToCubeUV(e,n,s,r),t>0&&this._blur(r,0,0,t),this._applyPMREM(r),this._cleanup(r),r}fromEquirectangular(e,t=null){return this._fromTexture(e,t)}fromCubemap(e,t=null){return this._fromTexture(e,t)}compileCubemapShader(){this._cubemapMaterial===null&&(this._cubemapMaterial=Qd(),this._compileMaterial(this._cubemapMaterial))}compileEquirectangularShader(){this._equirectMaterial===null&&(this._equirectMaterial=Yd(),this._compileMaterial(this._equirectMaterial))}dispose(){this._dispose(),this._cubemapMaterial!==null&&this._cubemapMaterial.dispose(),this._equirectMaterial!==null&&this._equirectMaterial.dispose()}_setSize(e){this._lodMax=Math.floor(Math.log2(e)),this._cubeSize=Math.pow(2,this._lodMax)}_dispose(){this._blurMaterial!==null&&this._blurMaterial.dispose(),this._pingPongRenderTarget!==null&&this._pingPongRenderTarget.dispose();for(let e=0;e<this._lodPlanes.length;e++)this._lodPlanes[e].dispose()}_cleanup(e){this._renderer.setRenderTarget(Fh,Bh,zh),this._renderer.xr.enabled=kh,e.scissorTest=!1,fo(e,0,0,e.width,e.height)}_fromTexture(e,t){e.mapping===li||e.mapping===bi?this._setSize(e.image.length===0?16:e.image[0].width||e.image[0].image.width):this._setSize(e.image.width/4),Fh=this._renderer.getRenderTarget(),Bh=this._renderer.getActiveCubeFace(),zh=this._renderer.getActiveMipmapLevel(),kh=this._renderer.xr.enabled,this._renderer.xr.enabled=!1;let n=t||this._allocateTargets();return this._textureToCubeUV(e,n),this._applyPMREM(n),this._cleanup(n),n}_allocateTargets(){let e=3*Math.max(this._cubeSize,112),t=4*this._cubeSize,n={magFilter:At,minFilter:At,generateMipmaps:!1,type:or,format:Pt,colorSpace:Fn,depthBuffer:!1},s=qd(e,t,n);if(this._pingPongRenderTarget===null||this._pingPongRenderTarget.width!==e||this._pingPongRenderTarget.height!==t){this._pingPongRenderTarget!==null&&this._dispose(),this._pingPongRenderTarget=qd(e,t,n);let{_lodMax:r}=this;({sizeLods:this._sizeLods,lodPlanes:this._lodPlanes,sigmas:this._sigmas}=tA(r)),this._blurMaterial=nA(r,e,t)}return s}_compileMaterial(e){let t=new dt(this._lodPlanes[0],e);this._renderer.compile(t,Oh)}_sceneToCubeUV(e,t,n,s){let o=new Tt(90,1,t,n),l=[1,-1,1,1,1,1],c=[1,1,1,-1,-1,-1],h=this._renderer,f=h.autoClear,u=h.toneMapping;h.getClearColor(Wd),h.toneMapping=ai,h.autoClear=!1;let d=new dn({name:"PMREM.Background",side:Zt,depthWrite:!1,depthTest:!1}),m=new dt(new ss,d),v=!1,p=e.background;p?p.isColor&&(d.color.copy(p),e.background=null,v=!0):(d.color.copy(Wd),v=!0);for(let g=0;g<6;g++){let x=g%3;x===0?(o.up.set(0,l[g],0),o.lookAt(c[g],0,0)):x===1?(o.up.set(0,0,l[g]),o.lookAt(0,c[g],0)):(o.up.set(0,l[g],0),o.lookAt(0,0,c[g]));let _=this._cubeSize;fo(s,x*_,g>2?_:0,_,_),h.setRenderTarget(s),v&&h.render(m,o),h.render(e,o)}m.geometry.dispose(),m.material.dispose(),h.toneMapping=u,h.autoClear=f,e.background=p}_textureToCubeUV(e,t){let n=this._renderer,s=e.mapping===li||e.mapping===bi;s?(this._cubemapMaterial===null&&(this._cubemapMaterial=Qd()),this._cubemapMaterial.uniforms.flipEnvMap.value=e.isRenderTargetTexture===!1?-1:1):this._equirectMaterial===null&&(this._equirectMaterial=Yd());let r=s?this._cubemapMaterial:this._equirectMaterial,a=new dt(this._lodPlanes[0],r),o=r.uniforms;o.envMap.value=e;let l=this._cubeSize;fo(t,0,0,3*l,2*l),n.setRenderTarget(t),n.render(a,Oh)}_applyPMREM(e){let t=this._renderer,n=t.autoClear;t.autoClear=!1;let s=this._lodPlanes.length;for(let r=1;r<s;r++){let a=Math.sqrt(this._sigmas[r]*this._sigmas[r]-this._sigmas[r-1]*this._sigmas[r-1]),o=Xd[(s-r-1)%Xd.length];this._blur(e,r-1,r,a,o)}t.autoClear=n}_blur(e,t,n,s,r){let a=this._pingPongRenderTarget;this._halfBlur(e,a,t,n,s,"latitudinal",r),this._halfBlur(a,e,n,n,s,"longitudinal",r)}_halfBlur(e,t,n,s,r,a,o){let l=this._renderer,c=this._blurMaterial;a!=="latitudinal"&&a!=="longitudinal"&&console.error("blur direction must be either latitudinal or longitudinal!");let h=3,f=new dt(this._lodPlanes[s],c),u=c.uniforms,d=this._sizeLods[n]-1,m=isFinite(r)?Math.PI/(2*d):2*Math.PI/(2*Qi-1),v=r/m,p=isFinite(r)?1+Math.floor(h*v):Qi;p>Qi&&console.warn(`sigmaRadians, ${r}, is too large and will clip, as it requested ${p} samples when the maximum is set to ${Qi}`);let g=[],x=0;for(let b=0;b<Qi;++b){let L=b/v,k=Math.exp(-L*L/2);g.push(k),b===0?x+=k:b<p&&(x+=2*k)}for(let b=0;b<g.length;b++)g[b]=g[b]/x;u.envMap.value=e.texture,u.samples.value=p,u.weights.value=g,u.latitudinal.value=a==="latitudinal",o&&(u.poleAxis.value=o);let{_lodMax:_}=this;u.dTheta.value=m,u.mipInt.value=_-n;let y=this._sizeLods[s],P=3*y*(s>_-Hs?s-_+Hs:0),w=4*(this._cubeSize-y);fo(t,P,w,3*y,2*y),l.setRenderTarget(t),l.render(f,Oh)}};function tA(i){let e=[],t=[],n=[],s=i,r=i-Hs+1+Gd.length;for(let a=0;a<r;a++){let o=Math.pow(2,s);t.push(o);let l=1/o;a>i-Hs?l=Gd[a-i+Hs-1]:a===0&&(l=0),n.push(l);let c=1/(o-2),h=-c,f=1+c,u=[h,h,f,h,f,f,h,h,f,f,h,f],d=6,m=6,v=3,p=2,g=1,x=new Float32Array(v*m*d),_=new Float32Array(p*m*d),y=new Float32Array(g*m*d);for(let w=0;w<d;w++){let b=w%3*2/3-1,L=w>2?0:-1,k=[b,L,0,b+2/3,L,0,b+2/3,L+1,0,b,L,0,b+2/3,L+1,0,b,L+1,0];x.set(k,v*m*w),_.set(u,p*m*w);let A=[w,w,w,w,w,w];y.set(A,g*m*w)}let P=new Qe;P.setAttribute("position",new ot(x,v)),P.setAttribute("uv",new ot(_,p)),P.setAttribute("faceIndex",new ot(y,g)),e.push(P),s>Hs&&s--}return{lodPlanes:e,sizeLods:t,sigmas:n}}function qd(i,e,t){let n=new Kt(i,e,t);return n.texture.mapping=ar,n.texture.name="PMREM.cubeUv",n.scissorTest=!0,n}function fo(i,e,t,n,s){i.viewport.set(e,t,n,s),i.scissor.set(e,t,n,s)}function nA(i,e,t){let n=new Float32Array(Qi),s=new R(0,1,0);return new Wt({name:"SphericalGaussianBlur",defines:{n:Qi,CUBEUV_TEXEL_WIDTH:1/e,CUBEUV_TEXEL_HEIGHT:1/t,CUBEUV_MAX_MIP:`${i}.0`},uniforms:{envMap:{value:null},samples:{value:1},weights:{value:n},latitudinal:{value:!1},dTheta:{value:0},mipInt:{value:0},poleAxis:{value:s}},vertexShader:Gf(),fragmentShader:`

			precision mediump float;
			precision mediump int;

			varying vec3 vOutputDirection;

			uniform sampler2D envMap;
			uniform int samples;
			uniform float weights[ n ];
			uniform bool latitudinal;
			uniform float dTheta;
			uniform float mipInt;
			uniform vec3 poleAxis;

			#define ENVMAP_TYPE_CUBE_UV
			#include <cube_uv_reflection_fragment>

			vec3 getSample( float theta, vec3 axis ) {

				float cosTheta = cos( theta );
				// Rodrigues' axis-angle rotation
				vec3 sampleDirection = vOutputDirection * cosTheta
					+ cross( axis, vOutputDirection ) * sin( theta )
					+ axis * dot( axis, vOutputDirection ) * ( 1.0 - cosTheta );

				return bilinearCubeUV( envMap, sampleDirection, mipInt );

			}

			void main() {

				vec3 axis = latitudinal ? poleAxis : cross( poleAxis, vOutputDirection );

				if ( all( equal( axis, vec3( 0.0 ) ) ) ) {

					axis = vec3( vOutputDirection.z, 0.0, - vOutputDirection.x );

				}

				axis = normalize( axis );

				gl_FragColor = vec4( 0.0, 0.0, 0.0, 1.0 );
				gl_FragColor.rgb += weights[ 0 ] * getSample( 0.0, axis );

				for ( int i = 1; i < n; i++ ) {

					if ( i >= samples ) {

						break;

					}

					float theta = dTheta * float( i );
					gl_FragColor.rgb += weights[ i ] * getSample( -1.0 * theta, axis );
					gl_FragColor.rgb += weights[ i ] * getSample( theta, axis );

				}

			}
		`,blending:ri,depthTest:!1,depthWrite:!1})}function Yd(){return new Wt({name:"EquirectangularToCubeUV",uniforms:{envMap:{value:null}},vertexShader:Gf(),fragmentShader:`

			precision mediump float;
			precision mediump int;

			varying vec3 vOutputDirection;

			uniform sampler2D envMap;

			#include <common>

			void main() {

				vec3 outputDirection = normalize( vOutputDirection );
				vec2 uv = equirectUv( outputDirection );

				gl_FragColor = vec4( texture2D ( envMap, uv ).rgb, 1.0 );

			}
		`,blending:ri,depthTest:!1,depthWrite:!1})}function Qd(){return new Wt({name:"CubemapToCubeUV",uniforms:{envMap:{value:null},flipEnvMap:{value:-1}},vertexShader:Gf(),fragmentShader:`

			precision mediump float;
			precision mediump int;

			uniform float flipEnvMap;

			varying vec3 vOutputDirection;

			uniform samplerCube envMap;

			void main() {

				gl_FragColor = textureCube( envMap, vec3( flipEnvMap * vOutputDirection.x, vOutputDirection.yz ) );

			}
		`,blending:ri,depthTest:!1,depthWrite:!1})}function Gf(){return`

		precision mediump float;
		precision mediump int;

		attribute float faceIndex;

		varying vec3 vOutputDirection;

		// RH coordinate system; PMREM face-indexing convention
		vec3 getDirection( vec2 uv, float face ) {

			uv = 2.0 * uv - 1.0;

			vec3 direction = vec3( uv, 1.0 );

			if ( face == 0.0 ) {

				direction = direction.zyx; // ( 1, v, u ) pos x

			} else if ( face == 1.0 ) {

				direction = direction.xzy;
				direction.xz *= -1.0; // ( -u, 1, -v ) pos y

			} else if ( face == 2.0 ) {

				direction.x *= -1.0; // ( -u, v, 1 ) pos z

			} else if ( face == 3.0 ) {

				direction = direction.zyx;
				direction.xz *= -1.0; // ( -1, v, -u ) neg x

			} else if ( face == 4.0 ) {

				direction = direction.xzy;
				direction.xy *= -1.0; // ( -u, -1, v ) neg y

			} else if ( face == 5.0 ) {

				direction.z *= -1.0; // ( u, v, -1 ) neg z

			}

			return direction;

		}

		void main() {

			vOutputDirection = getDirection( uv, faceIndex );
			gl_Position = vec4( position, 1.0 );

		}
	`}function iA(i){let e=new WeakMap,t=null;function n(o){if(o&&o.isTexture){let l=o.mapping,c=l===Wr||l===Xr,h=l===li||l===bi;if(c||h){let f=e.get(o),u=f!==void 0?f.texture.pmremVersion:0;if(o.isRenderTargetTexture&&o.pmremVersion!==u)return t===null&&(t=new ra(i)),f=c?t.fromEquirectangular(o,f):t.fromCubemap(o,f),f.texture.pmremVersion=o.pmremVersion,e.set(o,f),f.texture;if(f!==void 0)return f.texture;{let d=o.image;return c&&d&&d.height>0||h&&d&&s(d)?(t===null&&(t=new ra(i)),f=c?t.fromEquirectangular(o):t.fromCubemap(o),f.texture.pmremVersion=o.pmremVersion,e.set(o,f),o.addEventListener("dispose",r),f.texture):null}}}return o}function s(o){let l=0,c=6;for(let h=0;h<c;h++)o[h]!==void 0&&l++;return l===c}function r(o){let l=o.target;l.removeEventListener("dispose",r);let c=e.get(l);c!==void 0&&(e.delete(l),c.dispose())}function a(){e=new WeakMap,t!==null&&(t.dispose(),t=null)}return{get:n,dispose:a}}function sA(i){let e={};function t(n){if(e[n]!==void 0)return e[n];let s;switch(n){case"WEBGL_depth_texture":s=i.getExtension("WEBGL_depth_texture")||i.getExtension("MOZ_WEBGL_depth_texture")||i.getExtension("WEBKIT_WEBGL_depth_texture");break;case"EXT_texture_filter_anisotropic":s=i.getExtension("EXT_texture_filter_anisotropic")||i.getExtension("MOZ_EXT_texture_filter_anisotropic")||i.getExtension("WEBKIT_EXT_texture_filter_anisotropic");break;case"WEBGL_compressed_texture_s3tc":s=i.getExtension("WEBGL_compressed_texture_s3tc")||i.getExtension("MOZ_WEBGL_compressed_texture_s3tc")||i.getExtension("WEBKIT_WEBGL_compressed_texture_s3tc");break;case"WEBGL_compressed_texture_pvrtc":s=i.getExtension("WEBGL_compressed_texture_pvrtc")||i.getExtension("WEBKIT_WEBGL_compressed_texture_pvrtc");break;default:s=i.getExtension(n)}return e[n]=s,s}return{has:function(n){return t(n)!==null},init:function(){t("EXT_color_buffer_float"),t("WEBGL_clip_cull_distance"),t("OES_texture_float_linear"),t("EXT_color_buffer_half_float"),t("WEBGL_multisampled_render_to_texture"),t("WEBGL_render_shared_exponent")},get:function(n){let s=t(n);return s===null&&Vo("THREE.WebGLRenderer: "+n+" extension not supported."),s}}}function rA(i,e,t,n){let s={},r=new WeakMap;function a(f){let u=f.target;u.index!==null&&e.remove(u.index);for(let m in u.attributes)e.remove(u.attributes[m]);for(let m in u.morphAttributes){let v=u.morphAttributes[m];for(let p=0,g=v.length;p<g;p++)e.remove(v[p])}u.removeEventListener("dispose",a),delete s[u.id];let d=r.get(u);d&&(e.remove(d),r.delete(u)),n.releaseStatesOfGeometry(u),u.isInstancedBufferGeometry===!0&&delete u._maxInstanceCount,t.memory.geometries--}function o(f,u){return s[u.id]===!0||(u.addEventListener("dispose",a),s[u.id]=!0,t.memory.geometries++),u}function l(f){let u=f.attributes;for(let m in u)e.update(u[m],i.ARRAY_BUFFER);let d=f.morphAttributes;for(let m in d){let v=d[m];for(let p=0,g=v.length;p<g;p++)e.update(v[p],i.ARRAY_BUFFER)}}function c(f){let u=[],d=f.index,m=f.attributes.position,v=0;if(d!==null){let x=d.array;v=d.version;for(let _=0,y=x.length;_<y;_+=3){let P=x[_+0],w=x[_+1],b=x[_+2];u.push(P,w,w,b,b,P)}}else if(m!==void 0){let x=m.array;v=m.version;for(let _=0,y=x.length/3-1;_<y;_+=3){let P=_+0,w=_+1,b=_+2;u.push(P,w,w,b,b,P)}}else return;let p=new(qm(u)?sa:ia)(u,1);p.version=v;let g=r.get(f);g&&e.remove(g),r.set(f,p)}function h(f){let u=r.get(f);if(u){let d=f.index;d!==null&&u.version<d.version&&c(f)}else c(f);return r.get(f)}return{get:o,update:l,getWireframeAttribute:h}}function aA(i,e,t){let n;function s(u){n=u}let r,a;function o(u){r=u.type,a=u.bytesPerElement}function l(u,d){i.drawElements(n,d,r,u*a),t.update(d,n,1)}function c(u,d,m){m!==0&&(i.drawElementsInstanced(n,d,r,u*a,m),t.update(d,n,m))}function h(u,d,m){if(m===0)return;e.get("WEBGL_multi_draw").multiDrawElementsWEBGL(n,d,0,r,u,0,m);let p=0;for(let g=0;g<m;g++)p+=d[g];t.update(p,n,1)}function f(u,d,m,v){if(m===0)return;let p=e.get("WEBGL_multi_draw");if(p===null)for(let g=0;g<u.length;g++)c(u[g]/a,d[g],v[g]);else{p.multiDrawElementsInstancedWEBGL(n,d,0,r,u,0,v,0,m);let g=0;for(let x=0;x<m;x++)g+=d[x];for(let x=0;x<v.length;x++)t.update(g,n,v[x])}}this.setMode=s,this.setIndex=o,this.render=l,this.renderInstances=c,this.renderMultiDraw=h,this.renderMultiDrawInstances=f}function oA(i){let e={geometries:0,textures:0},t={frame:0,calls:0,triangles:0,points:0,lines:0};function n(r,a,o){switch(t.calls++,a){case i.TRIANGLES:t.triangles+=o*(r/3);break;case i.LINES:t.lines+=o*(r/2);break;case i.LINE_STRIP:t.lines+=o*(r-1);break;case i.LINE_LOOP:t.lines+=o*r;break;case i.POINTS:t.points+=o*r;break;default:console.error("THREE.WebGLInfo: Unknown draw mode:",a);break}}function s(){t.calls=0,t.triangles=0,t.points=0,t.lines=0}return{memory:e,render:t,programs:null,autoReset:!0,reset:s,update:n}}function lA(i,e,t){let n=new WeakMap,s=new Je;function r(a,o,l){let c=a.morphTargetInfluences,h=o.morphAttributes.position||o.morphAttributes.normal||o.morphAttributes.color,f=h!==void 0?h.length:0,u=n.get(o);if(u===void 0||u.count!==f){let k=function(){b.dispose(),n.delete(o),o.removeEventListener("dispose",k)};u!==void 0&&u.texture.dispose();let d=o.morphAttributes.position!==void 0,m=o.morphAttributes.normal!==void 0,v=o.morphAttributes.color!==void 0,p=o.morphAttributes.position||[],g=o.morphAttributes.normal||[],x=o.morphAttributes.color||[],_=0;d===!0&&(_=1),m===!0&&(_=2),v===!0&&(_=3);let y=o.attributes.position.count*_,P=1;y>e.maxTextureSize&&(P=Math.ceil(y/e.maxTextureSize),y=e.maxTextureSize);let w=new Float32Array(y*P*4*f),b=new Qs(w,y,P,f);b.type=nn,b.needsUpdate=!0;let L=_*4;for(let A=0;A<f;A++){let S=p[A],F=g[A],z=x[A],W=y*P*4*A;for(let $=0;$<S.count;$++){let V=$*L;d===!0&&(s.fromBufferAttribute(S,$),w[W+V+0]=s.x,w[W+V+1]=s.y,w[W+V+2]=s.z,w[W+V+3]=0),m===!0&&(s.fromBufferAttribute(F,$),w[W+V+4]=s.x,w[W+V+5]=s.y,w[W+V+6]=s.z,w[W+V+7]=0),v===!0&&(s.fromBufferAttribute(z,$),w[W+V+8]=s.x,w[W+V+9]=s.y,w[W+V+10]=s.z,w[W+V+11]=z.itemSize===4?s.w:1)}}u={count:f,texture:b,size:new K(y,P)},n.set(o,u),o.addEventListener("dispose",k)}if(a.isInstancedMesh===!0&&a.morphTexture!==null)l.getUniforms().setValue(i,"morphTexture",a.morphTexture,t);else{let d=0;for(let v=0;v<c.length;v++)d+=c[v];let m=o.morphTargetsRelative?1:1-d;l.getUniforms().setValue(i,"morphTargetBaseInfluence",m),l.getUniforms().setValue(i,"morphTargetInfluences",c)}l.getUniforms().setValue(i,"morphTargetsTexture",u.texture,t),l.getUniforms().setValue(i,"morphTargetsTextureSize",u.size)}return{update:r}}function cA(i,e,t,n){let s=new WeakMap;function r(l){let c=n.render.frame,h=l.geometry,f=e.get(l,h);if(s.get(f)!==c&&(e.update(f),s.set(f,c)),l.isInstancedMesh&&(l.hasEventListener("dispose",o)===!1&&l.addEventListener("dispose",o),s.get(l)!==c&&(t.update(l.instanceMatrix,i.ARRAY_BUFFER),l.instanceColor!==null&&t.update(l.instanceColor,i.ARRAY_BUFFER),s.set(l,c))),l.isSkinnedMesh){let u=l.skeleton;s.get(u)!==c&&(u.update(),s.set(u,c))}return f}function a(){s=new WeakMap}function o(l){let c=l.target;c.removeEventListener("dispose",o),t.remove(c.instanceMatrix),c.instanceColor!==null&&t.remove(c.instanceColor)}return{update:r,dispose:a}}var aa=class extends wt{constructor(e,t,n,s,r,a,o,l,c,h=ji){if(h!==ji&&h!==is)throw new Error("DepthTexture format must be either THREE.DepthFormat or THREE.DepthStencilFormat");n===void 0&&h===ji&&(n=ci),n===void 0&&h===is&&(n=ns),super(null,s,r,a,o,l,h,n,c),this.isDepthTexture=!0,this.image={width:e,height:t},this.magFilter=o!==void 0?o:Lt,this.minFilter=l!==void 0?l:Lt,this.flipY=!1,this.generateMipmaps=!1,this.compareFunction=null}copy(e){return super.copy(e),this.compareFunction=e.compareFunction,this}toJSON(e){let t=super.toJSON(e);return this.compareFunction!==null&&(t.compareFunction=this.compareFunction),t}},$m=new wt,Zd=new aa(1,1),jm=new Qs,e0=new na,t0=new rs,Jd=[],Kd=[],$d=new Float32Array(16),jd=new Float32Array(9),ep=new Float32Array(4);function lr(i,e,t){let n=i[0];if(n<=0||n>0)return i;let s=e*t,r=Jd[s];if(r===void 0&&(r=new Float32Array(s),Jd[s]=r),e!==0){n.toArray(r,0);for(let a=1,o=0;a!==e;++a)o+=t,i[a].toArray(r,o)}return r}function Ct(i,e){if(i.length!==e.length)return!1;for(let t=0,n=i.length;t<n;t++)if(i[t]!==e[t])return!1;return!0}function Rt(i,e){for(let t=0,n=e.length;t<n;t++)i[t]=e[t]}function Hc(i,e){let t=Kd[e];t===void 0&&(t=new Int32Array(e),Kd[e]=t);for(let n=0;n!==e;++n)t[n]=i.allocateTextureUnit();return t}function hA(i,e){let t=this.cache;t[0]!==e&&(i.uniform1f(this.addr,e),t[0]=e)}function uA(i,e){let t=this.cache;if(e.x!==void 0)(t[0]!==e.x||t[1]!==e.y)&&(i.uniform2f(this.addr,e.x,e.y),t[0]=e.x,t[1]=e.y);else{if(Ct(t,e))return;i.uniform2fv(this.addr,e),Rt(t,e)}}function fA(i,e){let t=this.cache;if(e.x!==void 0)(t[0]!==e.x||t[1]!==e.y||t[2]!==e.z)&&(i.uniform3f(this.addr,e.x,e.y,e.z),t[0]=e.x,t[1]=e.y,t[2]=e.z);else if(e.r!==void 0)(t[0]!==e.r||t[1]!==e.g||t[2]!==e.b)&&(i.uniform3f(this.addr,e.r,e.g,e.b),t[0]=e.r,t[1]=e.g,t[2]=e.b);else{if(Ct(t,e))return;i.uniform3fv(this.addr,e),Rt(t,e)}}function dA(i,e){let t=this.cache;if(e.x!==void 0)(t[0]!==e.x||t[1]!==e.y||t[2]!==e.z||t[3]!==e.w)&&(i.uniform4f(this.addr,e.x,e.y,e.z,e.w),t[0]=e.x,t[1]=e.y,t[2]=e.z,t[3]=e.w);else{if(Ct(t,e))return;i.uniform4fv(this.addr,e),Rt(t,e)}}function pA(i,e){let t=this.cache,n=e.elements;if(n===void 0){if(Ct(t,e))return;i.uniformMatrix2fv(this.addr,!1,e),Rt(t,e)}else{if(Ct(t,n))return;ep.set(n),i.uniformMatrix2fv(this.addr,!1,ep),Rt(t,n)}}function mA(i,e){let t=this.cache,n=e.elements;if(n===void 0){if(Ct(t,e))return;i.uniformMatrix3fv(this.addr,!1,e),Rt(t,e)}else{if(Ct(t,n))return;jd.set(n),i.uniformMatrix3fv(this.addr,!1,jd),Rt(t,n)}}function gA(i,e){let t=this.cache,n=e.elements;if(n===void 0){if(Ct(t,e))return;i.uniformMatrix4fv(this.addr,!1,e),Rt(t,e)}else{if(Ct(t,n))return;$d.set(n),i.uniformMatrix4fv(this.addr,!1,$d),Rt(t,n)}}function vA(i,e){let t=this.cache;t[0]!==e&&(i.uniform1i(this.addr,e),t[0]=e)}function _A(i,e){let t=this.cache;if(e.x!==void 0)(t[0]!==e.x||t[1]!==e.y)&&(i.uniform2i(this.addr,e.x,e.y),t[0]=e.x,t[1]=e.y);else{if(Ct(t,e))return;i.uniform2iv(this.addr,e),Rt(t,e)}}function xA(i,e){let t=this.cache;if(e.x!==void 0)(t[0]!==e.x||t[1]!==e.y||t[2]!==e.z)&&(i.uniform3i(this.addr,e.x,e.y,e.z),t[0]=e.x,t[1]=e.y,t[2]=e.z);else{if(Ct(t,e))return;i.uniform3iv(this.addr,e),Rt(t,e)}}function AA(i,e){let t=this.cache;if(e.x!==void 0)(t[0]!==e.x||t[1]!==e.y||t[2]!==e.z||t[3]!==e.w)&&(i.uniform4i(this.addr,e.x,e.y,e.z,e.w),t[0]=e.x,t[1]=e.y,t[2]=e.z,t[3]=e.w);else{if(Ct(t,e))return;i.uniform4iv(this.addr,e),Rt(t,e)}}function yA(i,e){let t=this.cache;t[0]!==e&&(i.uniform1ui(this.addr,e),t[0]=e)}function MA(i,e){let t=this.cache;if(e.x!==void 0)(t[0]!==e.x||t[1]!==e.y)&&(i.uniform2ui(this.addr,e.x,e.y),t[0]=e.x,t[1]=e.y);else{if(Ct(t,e))return;i.uniform2uiv(this.addr,e),Rt(t,e)}}function SA(i,e){let t=this.cache;if(e.x!==void 0)(t[0]!==e.x||t[1]!==e.y||t[2]!==e.z)&&(i.uniform3ui(this.addr,e.x,e.y,e.z),t[0]=e.x,t[1]=e.y,t[2]=e.z);else{if(Ct(t,e))return;i.uniform3uiv(this.addr,e),Rt(t,e)}}function bA(i,e){let t=this.cache;if(e.x!==void 0)(t[0]!==e.x||t[1]!==e.y||t[2]!==e.z||t[3]!==e.w)&&(i.uniform4ui(this.addr,e.x,e.y,e.z,e.w),t[0]=e.x,t[1]=e.y,t[2]=e.z,t[3]=e.w);else{if(Ct(t,e))return;i.uniform4uiv(this.addr,e),Rt(t,e)}}function EA(i,e,t){let n=this.cache,s=t.allocateTextureUnit();n[0]!==s&&(i.uniform1i(this.addr,s),n[0]=s);let r;this.type===i.SAMPLER_2D_SHADOW?(Zd.compareFunction=Vf,r=Zd):r=$m,t.setTexture2D(e||r,s)}function wA(i,e,t){let n=this.cache,s=t.allocateTextureUnit();n[0]!==s&&(i.uniform1i(this.addr,s),n[0]=s),t.setTexture3D(e||e0,s)}function TA(i,e,t){let n=this.cache,s=t.allocateTextureUnit();n[0]!==s&&(i.uniform1i(this.addr,s),n[0]=s),t.setTextureCube(e||t0,s)}function CA(i,e,t){let n=this.cache,s=t.allocateTextureUnit();n[0]!==s&&(i.uniform1i(this.addr,s),n[0]=s),t.setTexture2DArray(e||jm,s)}function RA(i){switch(i){case 5126:return hA;case 35664:return uA;case 35665:return fA;case 35666:return dA;case 35674:return pA;case 35675:return mA;case 35676:return gA;case 5124:case 35670:return vA;case 35667:case 35671:return _A;case 35668:case 35672:return xA;case 35669:case 35673:return AA;case 5125:return yA;case 36294:return MA;case 36295:return SA;case 36296:return bA;case 35678:case 36198:case 36298:case 36306:case 35682:return EA;case 35679:case 36299:case 36307:return wA;case 35680:case 36300:case 36308:case 36293:return TA;case 36289:case 36303:case 36311:case 36292:return CA}}function IA(i,e){i.uniform1fv(this.addr,e)}function LA(i,e){let t=lr(e,this.size,2);i.uniform2fv(this.addr,t)}function PA(i,e){let t=lr(e,this.size,3);i.uniform3fv(this.addr,t)}function DA(i,e){let t=lr(e,this.size,4);i.uniform4fv(this.addr,t)}function UA(i,e){let t=lr(e,this.size,4);i.uniformMatrix2fv(this.addr,!1,t)}function NA(i,e){let t=lr(e,this.size,9);i.uniformMatrix3fv(this.addr,!1,t)}function OA(i,e){let t=lr(e,this.size,16);i.uniformMatrix4fv(this.addr,!1,t)}function FA(i,e){i.uniform1iv(this.addr,e)}function BA(i,e){i.uniform2iv(this.addr,e)}function zA(i,e){i.uniform3iv(this.addr,e)}function kA(i,e){i.uniform4iv(this.addr,e)}function VA(i,e){i.uniform1uiv(this.addr,e)}function HA(i,e){i.uniform2uiv(this.addr,e)}function GA(i,e){i.uniform3uiv(this.addr,e)}function WA(i,e){i.uniform4uiv(this.addr,e)}function XA(i,e,t){let n=this.cache,s=e.length,r=Hc(t,s);Ct(n,r)||(i.uniform1iv(this.addr,r),Rt(n,r));for(let a=0;a!==s;++a)t.setTexture2D(e[a]||$m,r[a])}function qA(i,e,t){let n=this.cache,s=e.length,r=Hc(t,s);Ct(n,r)||(i.uniform1iv(this.addr,r),Rt(n,r));for(let a=0;a!==s;++a)t.setTexture3D(e[a]||e0,r[a])}function YA(i,e,t){let n=this.cache,s=e.length,r=Hc(t,s);Ct(n,r)||(i.uniform1iv(this.addr,r),Rt(n,r));for(let a=0;a!==s;++a)t.setTextureCube(e[a]||t0,r[a])}function QA(i,e,t){let n=this.cache,s=e.length,r=Hc(t,s);Ct(n,r)||(i.uniform1iv(this.addr,r),Rt(n,r));for(let a=0;a!==s;++a)t.setTexture2DArray(e[a]||jm,r[a])}function ZA(i){switch(i){case 5126:return IA;case 35664:return LA;case 35665:return PA;case 35666:return DA;case 35674:return UA;case 35675:return NA;case 35676:return OA;case 5124:case 35670:return FA;case 35667:case 35671:return BA;case 35668:case 35672:return zA;case 35669:case 35673:return kA;case 5125:return VA;case 36294:return HA;case 36295:return GA;case 36296:return WA;case 35678:case 36198:case 36298:case 36306:case 35682:return XA;case 35679:case 36299:case 36307:return qA;case 35680:case 36300:case 36308:case 36293:return YA;case 36289:case 36303:case 36311:case 36292:return QA}}var _u=class{constructor(e,t,n){this.id=e,this.addr=n,this.cache=[],this.type=t.type,this.setValue=RA(t.type)}},xu=class{constructor(e,t,n){this.id=e,this.addr=n,this.cache=[],this.type=t.type,this.size=t.size,this.setValue=ZA(t.type)}},Au=class{constructor(e){this.id=e,this.seq=[],this.map={}}setValue(e,t,n){let s=this.seq;for(let r=0,a=s.length;r!==a;++r){let o=s[r];o.setValue(e,t[o.id],n)}}},Vh=/(\w+)(\])?(\[|\.)?/g;function tp(i,e){i.seq.push(e),i.map[e.id]=e}function JA(i,e,t){let n=i.name,s=n.length;for(Vh.lastIndex=0;;){let r=Vh.exec(n),a=Vh.lastIndex,o=r[1],l=r[2]==="]",c=r[3];if(l&&(o=o|0),c===void 0||c==="["&&a+2===s){tp(t,c===void 0?new _u(o,i,e):new xu(o,i,e));break}else{let f=t.map[o];f===void 0&&(f=new Au(o),tp(t,f)),t=f}}}var Xs=class{constructor(e,t){this.seq=[],this.map={};let n=e.getProgramParameter(t,e.ACTIVE_UNIFORMS);for(let s=0;s<n;++s){let r=e.getActiveUniform(t,s),a=e.getUniformLocation(t,r.name);JA(r,a,this)}}setValue(e,t,n,s){let r=this.map[t];r!==void 0&&r.setValue(e,n,s)}setOptional(e,t,n){let s=t[n];s!==void 0&&this.setValue(e,n,s)}static upload(e,t,n,s){for(let r=0,a=t.length;r!==a;++r){let o=t[r],l=n[o.id];l.needsUpdate!==!1&&o.setValue(e,l.value,s)}}static seqWithValue(e,t){let n=[];for(let s=0,r=e.length;s!==r;++s){let a=e[s];a.id in t&&n.push(a)}return n}};function np(i,e,t){let n=i.createShader(e);return i.shaderSource(n,t),i.compileShader(n),n}var KA=37297,$A=0;function jA(i,e){let t=i.split(`
`),n=[],s=Math.max(e-6,0),r=Math.min(e+6,t.length);for(let a=s;a<r;a++){let o=a+1;n.push(`${o===e?">":" "} ${o}: ${t[a]}`)}return n.join(`
`)}function ey(i){let e=nt.getPrimaries(nt.workingColorSpace),t=nt.getPrimaries(i),n;switch(e===t?n="":e===$r&&t===Kr?n="LinearDisplayP3ToLinearSRGB":e===Kr&&t===$r&&(n="LinearSRGBToLinearDisplayP3"),i){case Fn:case Ua:return[n,"LinearTransferOETF"];case Sn:case Vc:return[n,"sRGBTransferOETF"];default:return console.warn("THREE.WebGLProgram: Unsupported color space:",i),[n,"LinearTransferOETF"]}}function ip(i,e,t){let n=i.getShaderParameter(e,i.COMPILE_STATUS),s=i.getShaderInfoLog(e).trim();if(n&&s==="")return"";let r=/ERROR: 0:(\d+)/.exec(s);if(r){let a=parseInt(r[1]);return t.toUpperCase()+`

`+s+`

`+jA(i.getShaderSource(e),a)}else return s}function ty(i,e){let t=ey(e);return`vec4 ${i}( vec4 value ) { return ${t[0]}( ${t[1]}( value ) ); }`}function ny(i,e){let t;switch(e){case Em:t="Linear";break;case wm:t="Reinhard";break;case Tm:t="Cineon";break;case Cm:t="ACESFilmic";break;case Im:t="AgX";break;case Lm:t="Neutral";break;case Rm:t="Custom";break;default:console.warn("THREE.WebGLProgram: Unsupported toneMapping:",e),t="Linear"}return"vec3 "+i+"( vec3 color ) { return "+t+"ToneMapping( color ); }"}var po=new R;function iy(){nt.getLuminanceCoefficients(po);let i=po.x.toFixed(4),e=po.y.toFixed(4),t=po.z.toFixed(4);return["float luminance( const in vec3 rgb ) {",`	const vec3 weights = vec3( ${i}, ${e}, ${t} );`,"	return dot( weights, rgb );","}"].join(`
`)}function sy(i){return[i.extensionClipCullDistance?"#extension GL_ANGLE_clip_cull_distance : require":"",i.extensionMultiDraw?"#extension GL_ANGLE_multi_draw : require":""].filter(Dr).join(`
`)}function ry(i){let e=[];for(let t in i){let n=i[t];n!==!1&&e.push("#define "+t+" "+n)}return e.join(`
`)}function ay(i,e){let t={},n=i.getProgramParameter(e,i.ACTIVE_ATTRIBUTES);for(let s=0;s<n;s++){let r=i.getActiveAttrib(e,s),a=r.name,o=1;r.type===i.FLOAT_MAT2&&(o=2),r.type===i.FLOAT_MAT3&&(o=3),r.type===i.FLOAT_MAT4&&(o=4),t[a]={type:r.type,location:i.getAttribLocation(e,a),locationSize:o}}return t}function Dr(i){return i!==""}function sp(i,e){let t=e.numSpotLightShadows+e.numSpotLightMaps-e.numSpotLightShadowsWithMaps;return i.replace(/NUM_DIR_LIGHTS/g,e.numDirLights).replace(/NUM_SPOT_LIGHTS/g,e.numSpotLights).replace(/NUM_SPOT_LIGHT_MAPS/g,e.numSpotLightMaps).replace(/NUM_SPOT_LIGHT_COORDS/g,t).replace(/NUM_RECT_AREA_LIGHTS/g,e.numRectAreaLights).replace(/NUM_POINT_LIGHTS/g,e.numPointLights).replace(/NUM_HEMI_LIGHTS/g,e.numHemiLights).replace(/NUM_DIR_LIGHT_SHADOWS/g,e.numDirLightShadows).replace(/NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS/g,e.numSpotLightShadowsWithMaps).replace(/NUM_SPOT_LIGHT_SHADOWS/g,e.numSpotLightShadows).replace(/NUM_POINT_LIGHT_SHADOWS/g,e.numPointLightShadows)}function rp(i,e){return i.replace(/NUM_CLIPPING_PLANES/g,e.numClippingPlanes).replace(/UNION_CLIPPING_PLANES/g,e.numClippingPlanes-e.numClipIntersection)}var oy=/^[ \t]*#include +<([\w\d./]+)>/gm;function yu(i){return i.replace(oy,cy)}var ly=new Map;function cy(i,e){let t=Ye[e];if(t===void 0){let n=ly.get(e);if(n!==void 0)t=Ye[n],console.warn('THREE.WebGLRenderer: Shader chunk "%s" has been deprecated. Use "%s" instead.',e,n);else throw new Error("Can not resolve #include <"+e+">")}return yu(t)}var hy=/#pragma unroll_loop_start\s+for\s*\(\s*int\s+i\s*=\s*(\d+)\s*;\s*i\s*<\s*(\d+)\s*;\s*i\s*\+\+\s*\)\s*{([\s\S]+?)}\s+#pragma unroll_loop_end/g;function ap(i){return i.replace(hy,uy)}function uy(i,e,t,n){let s="";for(let r=parseInt(e);r<parseInt(t);r++)s+=n.replace(/\[\s*i\s*\]/g,"[ "+r+" ]").replace(/UNROLLED_LOOP_INDEX/g,r);return s}function op(i){let e=`precision ${i.precision} float;
	precision ${i.precision} int;
	precision ${i.precision} sampler2D;
	precision ${i.precision} samplerCube;
	precision ${i.precision} sampler3D;
	precision ${i.precision} sampler2DArray;
	precision ${i.precision} sampler2DShadow;
	precision ${i.precision} samplerCubeShadow;
	precision ${i.precision} sampler2DArrayShadow;
	precision ${i.precision} isampler2D;
	precision ${i.precision} isampler3D;
	precision ${i.precision} isamplerCube;
	precision ${i.precision} isampler2DArray;
	precision ${i.precision} usampler2D;
	precision ${i.precision} usampler3D;
	precision ${i.precision} usamplerCube;
	precision ${i.precision} usampler2DArray;
	`;return i.precision==="highp"?e+=`
#define HIGH_PRECISION`:i.precision==="mediump"?e+=`
#define MEDIUM_PRECISION`:i.precision==="lowp"&&(e+=`
#define LOW_PRECISION`),e}function fy(i){let e="SHADOWMAP_TYPE_BASIC";return i.shadowMapType===Rf?e="SHADOWMAP_TYPE_PCF":i.shadowMapType===sm?e="SHADOWMAP_TYPE_PCF_SOFT":i.shadowMapType===Bn&&(e="SHADOWMAP_TYPE_VSM"),e}function dy(i){let e="ENVMAP_TYPE_CUBE";if(i.envMap)switch(i.envMapMode){case li:case bi:e="ENVMAP_TYPE_CUBE";break;case ar:e="ENVMAP_TYPE_CUBE_UV";break}return e}function py(i){let e="ENVMAP_MODE_REFLECTION";if(i.envMap)switch(i.envMapMode){case bi:e="ENVMAP_MODE_REFRACTION";break}return e}function my(i){let e="ENVMAP_BLENDING_NONE";if(i.envMap)switch(i.combine){case Pa:e="ENVMAP_BLENDING_MULTIPLY";break;case Sm:e="ENVMAP_BLENDING_MIX";break;case bm:e="ENVMAP_BLENDING_ADD";break}return e}function gy(i){let e=i.envMapCubeUVHeight;if(e===null)return null;let t=Math.log2(e)-2,n=1/e;return{texelWidth:1/(3*Math.max(Math.pow(2,t),7*16)),texelHeight:n,maxMip:t}}function vy(i,e,t,n){let s=i.getContext(),r=t.defines,a=t.vertexShader,o=t.fragmentShader,l=fy(t),c=dy(t),h=py(t),f=my(t),u=gy(t),d=sy(t),m=ry(r),v=s.createProgram(),p,g,x=t.glslVersion?"#version "+t.glslVersion+`
`:"";t.isRawShaderMaterial?(p=["#define SHADER_TYPE "+t.shaderType,"#define SHADER_NAME "+t.shaderName,m].filter(Dr).join(`
`),p.length>0&&(p+=`
`),g=["#define SHADER_TYPE "+t.shaderType,"#define SHADER_NAME "+t.shaderName,m].filter(Dr).join(`
`),g.length>0&&(g+=`
`)):(p=[op(t),"#define SHADER_TYPE "+t.shaderType,"#define SHADER_NAME "+t.shaderName,m,t.extensionClipCullDistance?"#define USE_CLIP_DISTANCE":"",t.batching?"#define USE_BATCHING":"",t.batchingColor?"#define USE_BATCHING_COLOR":"",t.instancing?"#define USE_INSTANCING":"",t.instancingColor?"#define USE_INSTANCING_COLOR":"",t.instancingMorph?"#define USE_INSTANCING_MORPH":"",t.useFog&&t.fog?"#define USE_FOG":"",t.useFog&&t.fogExp2?"#define FOG_EXP2":"",t.map?"#define USE_MAP":"",t.envMap?"#define USE_ENVMAP":"",t.envMap?"#define "+h:"",t.lightMap?"#define USE_LIGHTMAP":"",t.aoMap?"#define USE_AOMAP":"",t.bumpMap?"#define USE_BUMPMAP":"",t.normalMap?"#define USE_NORMALMAP":"",t.normalMapObjectSpace?"#define USE_NORMALMAP_OBJECTSPACE":"",t.normalMapTangentSpace?"#define USE_NORMALMAP_TANGENTSPACE":"",t.displacementMap?"#define USE_DISPLACEMENTMAP":"",t.emissiveMap?"#define USE_EMISSIVEMAP":"",t.anisotropy?"#define USE_ANISOTROPY":"",t.anisotropyMap?"#define USE_ANISOTROPYMAP":"",t.clearcoatMap?"#define USE_CLEARCOATMAP":"",t.clearcoatRoughnessMap?"#define USE_CLEARCOAT_ROUGHNESSMAP":"",t.clearcoatNormalMap?"#define USE_CLEARCOAT_NORMALMAP":"",t.iridescenceMap?"#define USE_IRIDESCENCEMAP":"",t.iridescenceThicknessMap?"#define USE_IRIDESCENCE_THICKNESSMAP":"",t.specularMap?"#define USE_SPECULARMAP":"",t.specularColorMap?"#define USE_SPECULAR_COLORMAP":"",t.specularIntensityMap?"#define USE_SPECULAR_INTENSITYMAP":"",t.roughnessMap?"#define USE_ROUGHNESSMAP":"",t.metalnessMap?"#define USE_METALNESSMAP":"",t.alphaMap?"#define USE_ALPHAMAP":"",t.alphaHash?"#define USE_ALPHAHASH":"",t.transmission?"#define USE_TRANSMISSION":"",t.transmissionMap?"#define USE_TRANSMISSIONMAP":"",t.thicknessMap?"#define USE_THICKNESSMAP":"",t.sheenColorMap?"#define USE_SHEEN_COLORMAP":"",t.sheenRoughnessMap?"#define USE_SHEEN_ROUGHNESSMAP":"",t.mapUv?"#define MAP_UV "+t.mapUv:"",t.alphaMapUv?"#define ALPHAMAP_UV "+t.alphaMapUv:"",t.lightMapUv?"#define LIGHTMAP_UV "+t.lightMapUv:"",t.aoMapUv?"#define AOMAP_UV "+t.aoMapUv:"",t.emissiveMapUv?"#define EMISSIVEMAP_UV "+t.emissiveMapUv:"",t.bumpMapUv?"#define BUMPMAP_UV "+t.bumpMapUv:"",t.normalMapUv?"#define NORMALMAP_UV "+t.normalMapUv:"",t.displacementMapUv?"#define DISPLACEMENTMAP_UV "+t.displacementMapUv:"",t.metalnessMapUv?"#define METALNESSMAP_UV "+t.metalnessMapUv:"",t.roughnessMapUv?"#define ROUGHNESSMAP_UV "+t.roughnessMapUv:"",t.anisotropyMapUv?"#define ANISOTROPYMAP_UV "+t.anisotropyMapUv:"",t.clearcoatMapUv?"#define CLEARCOATMAP_UV "+t.clearcoatMapUv:"",t.clearcoatNormalMapUv?"#define CLEARCOAT_NORMALMAP_UV "+t.clearcoatNormalMapUv:"",t.clearcoatRoughnessMapUv?"#define CLEARCOAT_ROUGHNESSMAP_UV "+t.clearcoatRoughnessMapUv:"",t.iridescenceMapUv?"#define IRIDESCENCEMAP_UV "+t.iridescenceMapUv:"",t.iridescenceThicknessMapUv?"#define IRIDESCENCE_THICKNESSMAP_UV "+t.iridescenceThicknessMapUv:"",t.sheenColorMapUv?"#define SHEEN_COLORMAP_UV "+t.sheenColorMapUv:"",t.sheenRoughnessMapUv?"#define SHEEN_ROUGHNESSMAP_UV "+t.sheenRoughnessMapUv:"",t.specularMapUv?"#define SPECULARMAP_UV "+t.specularMapUv:"",t.specularColorMapUv?"#define SPECULAR_COLORMAP_UV "+t.specularColorMapUv:"",t.specularIntensityMapUv?"#define SPECULAR_INTENSITYMAP_UV "+t.specularIntensityMapUv:"",t.transmissionMapUv?"#define TRANSMISSIONMAP_UV "+t.transmissionMapUv:"",t.thicknessMapUv?"#define THICKNESSMAP_UV "+t.thicknessMapUv:"",t.vertexTangents&&t.flatShading===!1?"#define USE_TANGENT":"",t.vertexColors?"#define USE_COLOR":"",t.vertexAlphas?"#define USE_COLOR_ALPHA":"",t.vertexUv1s?"#define USE_UV1":"",t.vertexUv2s?"#define USE_UV2":"",t.vertexUv3s?"#define USE_UV3":"",t.pointsUvs?"#define USE_POINTS_UV":"",t.flatShading?"#define FLAT_SHADED":"",t.skinning?"#define USE_SKINNING":"",t.morphTargets?"#define USE_MORPHTARGETS":"",t.morphNormals&&t.flatShading===!1?"#define USE_MORPHNORMALS":"",t.morphColors?"#define USE_MORPHCOLORS":"",t.morphTargetsCount>0?"#define MORPHTARGETS_TEXTURE_STRIDE "+t.morphTextureStride:"",t.morphTargetsCount>0?"#define MORPHTARGETS_COUNT "+t.morphTargetsCount:"",t.doubleSided?"#define DOUBLE_SIDED":"",t.flipSided?"#define FLIP_SIDED":"",t.shadowMapEnabled?"#define USE_SHADOWMAP":"",t.shadowMapEnabled?"#define "+l:"",t.sizeAttenuation?"#define USE_SIZEATTENUATION":"",t.numLightProbes>0?"#define USE_LIGHT_PROBES":"",t.logarithmicDepthBuffer?"#define USE_LOGDEPTHBUF":"",t.reverseDepthBuffer?"#define USE_REVERSEDEPTHBUF":"","uniform mat4 modelMatrix;","uniform mat4 modelViewMatrix;","uniform mat4 projectionMatrix;","uniform mat4 viewMatrix;","uniform mat3 normalMatrix;","uniform vec3 cameraPosition;","uniform bool isOrthographic;","#ifdef USE_INSTANCING","	attribute mat4 instanceMatrix;","#endif","#ifdef USE_INSTANCING_COLOR","	attribute vec3 instanceColor;","#endif","#ifdef USE_INSTANCING_MORPH","	uniform sampler2D morphTexture;","#endif","attribute vec3 position;","attribute vec3 normal;","attribute vec2 uv;","#ifdef USE_UV1","	attribute vec2 uv1;","#endif","#ifdef USE_UV2","	attribute vec2 uv2;","#endif","#ifdef USE_UV3","	attribute vec2 uv3;","#endif","#ifdef USE_TANGENT","	attribute vec4 tangent;","#endif","#if defined( USE_COLOR_ALPHA )","	attribute vec4 color;","#elif defined( USE_COLOR )","	attribute vec3 color;","#endif","#ifdef USE_SKINNING","	attribute vec4 skinIndex;","	attribute vec4 skinWeight;","#endif",`
`].filter(Dr).join(`
`),g=[op(t),"#define SHADER_TYPE "+t.shaderType,"#define SHADER_NAME "+t.shaderName,m,t.useFog&&t.fog?"#define USE_FOG":"",t.useFog&&t.fogExp2?"#define FOG_EXP2":"",t.alphaToCoverage?"#define ALPHA_TO_COVERAGE":"",t.map?"#define USE_MAP":"",t.matcap?"#define USE_MATCAP":"",t.envMap?"#define USE_ENVMAP":"",t.envMap?"#define "+c:"",t.envMap?"#define "+h:"",t.envMap?"#define "+f:"",u?"#define CUBEUV_TEXEL_WIDTH "+u.texelWidth:"",u?"#define CUBEUV_TEXEL_HEIGHT "+u.texelHeight:"",u?"#define CUBEUV_MAX_MIP "+u.maxMip+".0":"",t.lightMap?"#define USE_LIGHTMAP":"",t.aoMap?"#define USE_AOMAP":"",t.bumpMap?"#define USE_BUMPMAP":"",t.normalMap?"#define USE_NORMALMAP":"",t.normalMapObjectSpace?"#define USE_NORMALMAP_OBJECTSPACE":"",t.normalMapTangentSpace?"#define USE_NORMALMAP_TANGENTSPACE":"",t.emissiveMap?"#define USE_EMISSIVEMAP":"",t.anisotropy?"#define USE_ANISOTROPY":"",t.anisotropyMap?"#define USE_ANISOTROPYMAP":"",t.clearcoat?"#define USE_CLEARCOAT":"",t.clearcoatMap?"#define USE_CLEARCOATMAP":"",t.clearcoatRoughnessMap?"#define USE_CLEARCOAT_ROUGHNESSMAP":"",t.clearcoatNormalMap?"#define USE_CLEARCOAT_NORMALMAP":"",t.dispersion?"#define USE_DISPERSION":"",t.iridescence?"#define USE_IRIDESCENCE":"",t.iridescenceMap?"#define USE_IRIDESCENCEMAP":"",t.iridescenceThicknessMap?"#define USE_IRIDESCENCE_THICKNESSMAP":"",t.specularMap?"#define USE_SPECULARMAP":"",t.specularColorMap?"#define USE_SPECULAR_COLORMAP":"",t.specularIntensityMap?"#define USE_SPECULAR_INTENSITYMAP":"",t.roughnessMap?"#define USE_ROUGHNESSMAP":"",t.metalnessMap?"#define USE_METALNESSMAP":"",t.alphaMap?"#define USE_ALPHAMAP":"",t.alphaTest?"#define USE_ALPHATEST":"",t.alphaHash?"#define USE_ALPHAHASH":"",t.sheen?"#define USE_SHEEN":"",t.sheenColorMap?"#define USE_SHEEN_COLORMAP":"",t.sheenRoughnessMap?"#define USE_SHEEN_ROUGHNESSMAP":"",t.transmission?"#define USE_TRANSMISSION":"",t.transmissionMap?"#define USE_TRANSMISSIONMAP":"",t.thicknessMap?"#define USE_THICKNESSMAP":"",t.vertexTangents&&t.flatShading===!1?"#define USE_TANGENT":"",t.vertexColors||t.instancingColor||t.batchingColor?"#define USE_COLOR":"",t.vertexAlphas?"#define USE_COLOR_ALPHA":"",t.vertexUv1s?"#define USE_UV1":"",t.vertexUv2s?"#define USE_UV2":"",t.vertexUv3s?"#define USE_UV3":"",t.pointsUvs?"#define USE_POINTS_UV":"",t.gradientMap?"#define USE_GRADIENTMAP":"",t.flatShading?"#define FLAT_SHADED":"",t.doubleSided?"#define DOUBLE_SIDED":"",t.flipSided?"#define FLIP_SIDED":"",t.shadowMapEnabled?"#define USE_SHADOWMAP":"",t.shadowMapEnabled?"#define "+l:"",t.premultipliedAlpha?"#define PREMULTIPLIED_ALPHA":"",t.numLightProbes>0?"#define USE_LIGHT_PROBES":"",t.decodeVideoTexture?"#define DECODE_VIDEO_TEXTURE":"",t.logarithmicDepthBuffer?"#define USE_LOGDEPTHBUF":"",t.reverseDepthBuffer?"#define USE_REVERSEDEPTHBUF":"","uniform mat4 viewMatrix;","uniform vec3 cameraPosition;","uniform bool isOrthographic;",t.toneMapping!==ai?"#define TONE_MAPPING":"",t.toneMapping!==ai?Ye.tonemapping_pars_fragment:"",t.toneMapping!==ai?ny("toneMapping",t.toneMapping):"",t.dithering?"#define DITHERING":"",t.opaque?"#define OPAQUE":"",Ye.colorspace_pars_fragment,ty("linearToOutputTexel",t.outputColorSpace),iy(),t.useDepthPacking?"#define DEPTH_PACKING "+t.depthPacking:"",`
`].filter(Dr).join(`
`)),a=yu(a),a=sp(a,t),a=rp(a,t),o=yu(o),o=sp(o,t),o=rp(o,t),a=ap(a),o=ap(o),t.isRawShaderMaterial!==!0&&(x=`#version 300 es
`,p=[d,"#define attribute in","#define varying out","#define texture2D texture"].join(`
`)+`
`+p,g=["#define varying in",t.glslVersion===cu?"":"layout(location = 0) out highp vec4 pc_fragColor;",t.glslVersion===cu?"":"#define gl_FragColor pc_fragColor","#define gl_FragDepthEXT gl_FragDepth","#define texture2D texture","#define textureCube texture","#define texture2DProj textureProj","#define texture2DLodEXT textureLod","#define texture2DProjLodEXT textureProjLod","#define textureCubeLodEXT textureLod","#define texture2DGradEXT textureGrad","#define texture2DProjGradEXT textureProjGrad","#define textureCubeGradEXT textureGrad"].join(`
`)+`
`+g);let _=x+p+a,y=x+g+o,P=np(s,s.VERTEX_SHADER,_),w=np(s,s.FRAGMENT_SHADER,y);s.attachShader(v,P),s.attachShader(v,w),t.index0AttributeName!==void 0?s.bindAttribLocation(v,0,t.index0AttributeName):t.morphTargets===!0&&s.bindAttribLocation(v,0,"position"),s.linkProgram(v);function b(S){if(i.debug.checkShaderErrors){let F=s.getProgramInfoLog(v).trim(),z=s.getShaderInfoLog(P).trim(),W=s.getShaderInfoLog(w).trim(),$=!0,V=!0;if(s.getProgramParameter(v,s.LINK_STATUS)===!1)if($=!1,typeof i.debug.onShaderError=="function")i.debug.onShaderError(s,v,P,w);else{let se=ip(s,P,"vertex"),X=ip(s,w,"fragment");console.error("THREE.WebGLProgram: Shader Error "+s.getError()+" - VALIDATE_STATUS "+s.getProgramParameter(v,s.VALIDATE_STATUS)+`

Material Name: `+S.name+`
Material Type: `+S.type+`

Program Info Log: `+F+`
`+se+`
`+X)}else F!==""?console.warn("THREE.WebGLProgram: Program Info Log:",F):(z===""||W==="")&&(V=!1);V&&(S.diagnostics={runnable:$,programLog:F,vertexShader:{log:z,prefix:p},fragmentShader:{log:W,prefix:g}})}s.deleteShader(P),s.deleteShader(w),L=new Xs(s,v),k=ay(s,v)}let L;this.getUniforms=function(){return L===void 0&&b(this),L};let k;this.getAttributes=function(){return k===void 0&&b(this),k};let A=t.rendererExtensionParallelShaderCompile===!1;return this.isReady=function(){return A===!1&&(A=s.getProgramParameter(v,KA)),A},this.destroy=function(){n.releaseStatesOfProgram(this),s.deleteProgram(v),this.program=void 0},this.type=t.shaderType,this.name=t.shaderName,this.id=$A++,this.cacheKey=e,this.usedTimes=1,this.program=v,this.vertexShader=P,this.fragmentShader=w,this}var _y=0,Mu=class{constructor(){this.shaderCache=new Map,this.materialCache=new Map}update(e){let t=e.vertexShader,n=e.fragmentShader,s=this._getShaderStage(t),r=this._getShaderStage(n),a=this._getShaderCacheForMaterial(e);return a.has(s)===!1&&(a.add(s),s.usedTimes++),a.has(r)===!1&&(a.add(r),r.usedTimes++),this}remove(e){let t=this.materialCache.get(e);for(let n of t)n.usedTimes--,n.usedTimes===0&&this.shaderCache.delete(n.code);return this.materialCache.delete(e),this}getVertexShaderID(e){return this._getShaderStage(e.vertexShader).id}getFragmentShaderID(e){return this._getShaderStage(e.fragmentShader).id}dispose(){this.shaderCache.clear(),this.materialCache.clear()}_getShaderCacheForMaterial(e){let t=this.materialCache,n=t.get(e);return n===void 0&&(n=new Set,t.set(e,n)),n}_getShaderStage(e){let t=this.shaderCache,n=t.get(e);return n===void 0&&(n=new Su(e),t.set(e,n)),n}},Su=class{constructor(e){this.id=_y++,this.code=e,this.usedTimes=0}};function xy(i,e,t,n,s,r,a){let o=new Zs,l=new Mu,c=new Set,h=[],f=s.logarithmicDepthBuffer,u=s.reverseDepthBuffer,d=s.vertexTextures,m=s.precision,v={MeshDepthMaterial:"depth",MeshDistanceMaterial:"distanceRGBA",MeshNormalMaterial:"normal",MeshBasicMaterial:"basic",MeshLambertMaterial:"lambert",MeshPhongMaterial:"phong",MeshToonMaterial:"toon",MeshStandardMaterial:"physical",MeshPhysicalMaterial:"physical",MeshMatcapMaterial:"matcap",LineBasicMaterial:"basic",LineDashedMaterial:"dashed",PointsMaterial:"points",ShadowMaterial:"shadow",SpriteMaterial:"sprite"};function p(A){return c.add(A),A===0?"uv":`uv${A}`}function g(A,S,F,z,W){let $=z.fog,V=W.geometry,se=A.isMeshStandardMaterial?z.environment:null,X=(A.isMeshStandardMaterial?t:e).get(A.envMap||se),j=X&&X.mapping===ar?X.image.height:null,ee=v[A.type];A.precision!==null&&(m=s.getMaxPrecision(A.precision),m!==A.precision&&console.warn("THREE.WebGLProgram.getParameters:",A.precision,"not supported, using",m,"instead."));let ce=V.morphAttributes.position||V.morphAttributes.normal||V.morphAttributes.color,Ne=ce!==void 0?ce.length:0,Ke=0;V.morphAttributes.position!==void 0&&(Ke=1),V.morphAttributes.normal!==void 0&&(Ke=2),V.morphAttributes.color!==void 0&&(Ke=3);let Q,re,be,ge;if(ee){let jt=Un[ee];Q=jt.vertexShader,re=jt.fragmentShader}else Q=A.vertexShader,re=A.fragmentShader,l.update(A),be=l.getVertexShaderID(A),ge=l.getFragmentShaderID(A);let Be=i.getRenderTarget(),Fe=W.isInstancedMesh===!0,Ge=W.isBatchedMesh===!0,Ze=!!A.map,te=!!A.matcap,I=!!X,ue=!!A.aoMap,he=!!A.lightMap,ae=!!A.bumpMap,fe=!!A.normalMap,De=!!A.displacementMap,xe=!!A.emissiveMap,C=!!A.metalnessMap,M=!!A.roughnessMap,B=A.anisotropy>0,Z=A.clearcoat>0,ne=A.dispersion>0,J=A.iridescence>0,Ce=A.sheen>0,pe=A.transmission>0,Me=B&&!!A.anisotropyMap,$e=Z&&!!A.clearcoatMap,oe=Z&&!!A.clearcoatNormalMap,Se=Z&&!!A.clearcoatRoughnessMap,Ve=J&&!!A.iridescenceMap,He=J&&!!A.iridescenceThicknessMap,Ee=Ce&&!!A.sheenColorMap,je=Ce&&!!A.sheenRoughnessMap,We=!!A.specularMap,ut=!!A.specularColorMap,U=!!A.specularIntensityMap,Ae=pe&&!!A.transmissionMap,Y=pe&&!!A.thicknessMap,ie=!!A.gradientMap,ve=!!A.alphaMap,ye=A.alphaTest>0,et=!!A.alphaHash,St=!!A.extensions,$t=ai;A.toneMapped&&(Be===null||Be.isXRRenderTarget===!0)&&($t=i.toneMapping);let it={shaderID:ee,shaderType:A.type,shaderName:A.name,vertexShader:Q,fragmentShader:re,defines:A.defines,customVertexShaderID:be,customFragmentShaderID:ge,isRawShaderMaterial:A.isRawShaderMaterial===!0,glslVersion:A.glslVersion,precision:m,batching:Ge,batchingColor:Ge&&W._colorsTexture!==null,instancing:Fe,instancingColor:Fe&&W.instanceColor!==null,instancingMorph:Fe&&W.morphTexture!==null,supportsVertexTextures:d,outputColorSpace:Be===null?i.outputColorSpace:Be.isXRRenderTarget===!0?Be.texture.colorSpace:Fn,alphaToCoverage:!!A.alphaToCoverage,map:Ze,matcap:te,envMap:I,envMapMode:I&&X.mapping,envMapCubeUVHeight:j,aoMap:ue,lightMap:he,bumpMap:ae,normalMap:fe,displacementMap:d&&De,emissiveMap:xe,normalMapObjectSpace:fe&&A.normalMapType===Bm,normalMapTangentSpace:fe&&A.normalMapType===Ri,metalnessMap:C,roughnessMap:M,anisotropy:B,anisotropyMap:Me,clearcoat:Z,clearcoatMap:$e,clearcoatNormalMap:oe,clearcoatRoughnessMap:Se,dispersion:ne,iridescence:J,iridescenceMap:Ve,iridescenceThicknessMap:He,sheen:Ce,sheenColorMap:Ee,sheenRoughnessMap:je,specularMap:We,specularColorMap:ut,specularIntensityMap:U,transmission:pe,transmissionMap:Ae,thicknessMap:Y,gradientMap:ie,opaque:A.transparent===!1&&A.blending===$i&&A.alphaToCoverage===!1,alphaMap:ve,alphaTest:ye,alphaHash:et,combine:A.combine,mapUv:Ze&&p(A.map.channel),aoMapUv:ue&&p(A.aoMap.channel),lightMapUv:he&&p(A.lightMap.channel),bumpMapUv:ae&&p(A.bumpMap.channel),normalMapUv:fe&&p(A.normalMap.channel),displacementMapUv:De&&p(A.displacementMap.channel),emissiveMapUv:xe&&p(A.emissiveMap.channel),metalnessMapUv:C&&p(A.metalnessMap.channel),roughnessMapUv:M&&p(A.roughnessMap.channel),anisotropyMapUv:Me&&p(A.anisotropyMap.channel),clearcoatMapUv:$e&&p(A.clearcoatMap.channel),clearcoatNormalMapUv:oe&&p(A.clearcoatNormalMap.channel),clearcoatRoughnessMapUv:Se&&p(A.clearcoatRoughnessMap.channel),iridescenceMapUv:Ve&&p(A.iridescenceMap.channel),iridescenceThicknessMapUv:He&&p(A.iridescenceThicknessMap.channel),sheenColorMapUv:Ee&&p(A.sheenColorMap.channel),sheenRoughnessMapUv:je&&p(A.sheenRoughnessMap.channel),specularMapUv:We&&p(A.specularMap.channel),specularColorMapUv:ut&&p(A.specularColorMap.channel),specularIntensityMapUv:U&&p(A.specularIntensityMap.channel),transmissionMapUv:Ae&&p(A.transmissionMap.channel),thicknessMapUv:Y&&p(A.thicknessMap.channel),alphaMapUv:ve&&p(A.alphaMap.channel),vertexTangents:!!V.attributes.tangent&&(fe||B),vertexColors:A.vertexColors,vertexAlphas:A.vertexColors===!0&&!!V.attributes.color&&V.attributes.color.itemSize===4,pointsUvs:W.isPoints===!0&&!!V.attributes.uv&&(Ze||ve),fog:!!$,useFog:A.fog===!0,fogExp2:!!$&&$.isFogExp2,flatShading:A.flatShading===!0,sizeAttenuation:A.sizeAttenuation===!0,logarithmicDepthBuffer:f,reverseDepthBuffer:u,skinning:W.isSkinnedMesh===!0,morphTargets:V.morphAttributes.position!==void 0,morphNormals:V.morphAttributes.normal!==void 0,morphColors:V.morphAttributes.color!==void 0,morphTargetsCount:Ne,morphTextureStride:Ke,numDirLights:S.directional.length,numPointLights:S.point.length,numSpotLights:S.spot.length,numSpotLightMaps:S.spotLightMap.length,numRectAreaLights:S.rectArea.length,numHemiLights:S.hemi.length,numDirLightShadows:S.directionalShadowMap.length,numPointLightShadows:S.pointShadowMap.length,numSpotLightShadows:S.spotShadowMap.length,numSpotLightShadowsWithMaps:S.numSpotLightShadowsWithMaps,numLightProbes:S.numLightProbes,numClippingPlanes:a.numPlanes,numClipIntersection:a.numIntersection,dithering:A.dithering,shadowMapEnabled:i.shadowMap.enabled&&F.length>0,shadowMapType:i.shadowMap.type,toneMapping:$t,decodeVideoTexture:Ze&&A.map.isVideoTexture===!0&&nt.getTransfer(A.map.colorSpace)===ft,premultipliedAlpha:A.premultipliedAlpha,doubleSided:A.side===kn,flipSided:A.side===Zt,useDepthPacking:A.depthPacking>=0,depthPacking:A.depthPacking||0,index0AttributeName:A.index0AttributeName,extensionClipCullDistance:St&&A.extensions.clipCullDistance===!0&&n.has("WEBGL_clip_cull_distance"),extensionMultiDraw:(St&&A.extensions.multiDraw===!0||Ge)&&n.has("WEBGL_multi_draw"),rendererExtensionParallelShaderCompile:n.has("KHR_parallel_shader_compile"),customProgramCacheKey:A.customProgramCacheKey()};return it.vertexUv1s=c.has(1),it.vertexUv2s=c.has(2),it.vertexUv3s=c.has(3),c.clear(),it}function x(A){let S=[];if(A.shaderID?S.push(A.shaderID):(S.push(A.customVertexShaderID),S.push(A.customFragmentShaderID)),A.defines!==void 0)for(let F in A.defines)S.push(F),S.push(A.defines[F]);return A.isRawShaderMaterial===!1&&(_(S,A),y(S,A),S.push(i.outputColorSpace)),S.push(A.customProgramCacheKey),S.join()}function _(A,S){A.push(S.precision),A.push(S.outputColorSpace),A.push(S.envMapMode),A.push(S.envMapCubeUVHeight),A.push(S.mapUv),A.push(S.alphaMapUv),A.push(S.lightMapUv),A.push(S.aoMapUv),A.push(S.bumpMapUv),A.push(S.normalMapUv),A.push(S.displacementMapUv),A.push(S.emissiveMapUv),A.push(S.metalnessMapUv),A.push(S.roughnessMapUv),A.push(S.anisotropyMapUv),A.push(S.clearcoatMapUv),A.push(S.clearcoatNormalMapUv),A.push(S.clearcoatRoughnessMapUv),A.push(S.iridescenceMapUv),A.push(S.iridescenceThicknessMapUv),A.push(S.sheenColorMapUv),A.push(S.sheenRoughnessMapUv),A.push(S.specularMapUv),A.push(S.specularColorMapUv),A.push(S.specularIntensityMapUv),A.push(S.transmissionMapUv),A.push(S.thicknessMapUv),A.push(S.combine),A.push(S.fogExp2),A.push(S.sizeAttenuation),A.push(S.morphTargetsCount),A.push(S.morphAttributeCount),A.push(S.numDirLights),A.push(S.numPointLights),A.push(S.numSpotLights),A.push(S.numSpotLightMaps),A.push(S.numHemiLights),A.push(S.numRectAreaLights),A.push(S.numDirLightShadows),A.push(S.numPointLightShadows),A.push(S.numSpotLightShadows),A.push(S.numSpotLightShadowsWithMaps),A.push(S.numLightProbes),A.push(S.shadowMapType),A.push(S.toneMapping),A.push(S.numClippingPlanes),A.push(S.numClipIntersection),A.push(S.depthPacking)}function y(A,S){o.disableAll(),S.supportsVertexTextures&&o.enable(0),S.instancing&&o.enable(1),S.instancingColor&&o.enable(2),S.instancingMorph&&o.enable(3),S.matcap&&o.enable(4),S.envMap&&o.enable(5),S.normalMapObjectSpace&&o.enable(6),S.normalMapTangentSpace&&o.enable(7),S.clearcoat&&o.enable(8),S.iridescence&&o.enable(9),S.alphaTest&&o.enable(10),S.vertexColors&&o.enable(11),S.vertexAlphas&&o.enable(12),S.vertexUv1s&&o.enable(13),S.vertexUv2s&&o.enable(14),S.vertexUv3s&&o.enable(15),S.vertexTangents&&o.enable(16),S.anisotropy&&o.enable(17),S.alphaHash&&o.enable(18),S.batching&&o.enable(19),S.dispersion&&o.enable(20),S.batchingColor&&o.enable(21),A.push(o.mask),o.disableAll(),S.fog&&o.enable(0),S.useFog&&o.enable(1),S.flatShading&&o.enable(2),S.logarithmicDepthBuffer&&o.enable(3),S.reverseDepthBuffer&&o.enable(4),S.skinning&&o.enable(5),S.morphTargets&&o.enable(6),S.morphNormals&&o.enable(7),S.morphColors&&o.enable(8),S.premultipliedAlpha&&o.enable(9),S.shadowMapEnabled&&o.enable(10),S.doubleSided&&o.enable(11),S.flipSided&&o.enable(12),S.useDepthPacking&&o.enable(13),S.dithering&&o.enable(14),S.transmission&&o.enable(15),S.sheen&&o.enable(16),S.opaque&&o.enable(17),S.pointsUvs&&o.enable(18),S.decodeVideoTexture&&o.enable(19),S.alphaToCoverage&&o.enable(20),A.push(o.mask)}function P(A){let S=v[A.type],F;if(S){let z=Un[S];F=Jm.clone(z.uniforms)}else F=A.uniforms;return F}function w(A,S){let F;for(let z=0,W=h.length;z<W;z++){let $=h[z];if($.cacheKey===S){F=$,++F.usedTimes;break}}return F===void 0&&(F=new vy(i,S,A,r),h.push(F)),F}function b(A){if(--A.usedTimes===0){let S=h.indexOf(A);h[S]=h[h.length-1],h.pop(),A.destroy()}}function L(A){l.remove(A)}function k(){l.dispose()}return{getParameters:g,getProgramCacheKey:x,getUniforms:P,acquireProgram:w,releaseProgram:b,releaseShaderCache:L,programs:h,dispose:k}}function Ay(){let i=new WeakMap;function e(a){return i.has(a)}function t(a){let o=i.get(a);return o===void 0&&(o={},i.set(a,o)),o}function n(a){i.delete(a)}function s(a,o,l){i.get(a)[o]=l}function r(){i=new WeakMap}return{has:e,get:t,remove:n,update:s,dispose:r}}function yy(i,e){return i.groupOrder!==e.groupOrder?i.groupOrder-e.groupOrder:i.renderOrder!==e.renderOrder?i.renderOrder-e.renderOrder:i.material.id!==e.material.id?i.material.id-e.material.id:i.z!==e.z?i.z-e.z:i.id-e.id}function lp(i,e){return i.groupOrder!==e.groupOrder?i.groupOrder-e.groupOrder:i.renderOrder!==e.renderOrder?i.renderOrder-e.renderOrder:i.z!==e.z?e.z-i.z:i.id-e.id}function cp(){let i=[],e=0,t=[],n=[],s=[];function r(){e=0,t.length=0,n.length=0,s.length=0}function a(f,u,d,m,v,p){let g=i[e];return g===void 0?(g={id:f.id,object:f,geometry:u,material:d,groupOrder:m,renderOrder:f.renderOrder,z:v,group:p},i[e]=g):(g.id=f.id,g.object=f,g.geometry=u,g.material=d,g.groupOrder=m,g.renderOrder=f.renderOrder,g.z=v,g.group=p),e++,g}function o(f,u,d,m,v,p){let g=a(f,u,d,m,v,p);d.transmission>0?n.push(g):d.transparent===!0?s.push(g):t.push(g)}function l(f,u,d,m,v,p){let g=a(f,u,d,m,v,p);d.transmission>0?n.unshift(g):d.transparent===!0?s.unshift(g):t.unshift(g)}function c(f,u){t.length>1&&t.sort(f||yy),n.length>1&&n.sort(u||lp),s.length>1&&s.sort(u||lp)}function h(){for(let f=e,u=i.length;f<u;f++){let d=i[f];if(d.id===null)break;d.id=null,d.object=null,d.geometry=null,d.material=null,d.group=null}}return{opaque:t,transmissive:n,transparent:s,init:r,push:o,unshift:l,finish:h,sort:c}}function My(){let i=new WeakMap;function e(n,s){let r=i.get(n),a;return r===void 0?(a=new cp,i.set(n,[a])):s>=r.length?(a=new cp,r.push(a)):a=r[s],a}function t(){i=new WeakMap}return{get:e,dispose:t}}function Sy(){let i={};return{get:function(e){if(i[e.id]!==void 0)return i[e.id];let t;switch(e.type){case"DirectionalLight":t={direction:new R,color:new me};break;case"SpotLight":t={position:new R,direction:new R,color:new me,distance:0,coneCos:0,penumbraCos:0,decay:0};break;case"PointLight":t={position:new R,color:new me,distance:0,decay:0};break;case"HemisphereLight":t={direction:new R,skyColor:new me,groundColor:new me};break;case"RectAreaLight":t={color:new me,position:new R,halfWidth:new R,halfHeight:new R};break}return i[e.id]=t,t}}}function by(){let i={};return{get:function(e){if(i[e.id]!==void 0)return i[e.id];let t;switch(e.type){case"DirectionalLight":t={shadowIntensity:1,shadowBias:0,shadowNormalBias:0,shadowRadius:1,shadowMapSize:new K};break;case"SpotLight":t={shadowIntensity:1,shadowBias:0,shadowNormalBias:0,shadowRadius:1,shadowMapSize:new K};break;case"PointLight":t={shadowIntensity:1,shadowBias:0,shadowNormalBias:0,shadowRadius:1,shadowMapSize:new K,shadowCameraNear:1,shadowCameraFar:1e3};break}return i[e.id]=t,t}}}var Ey=0;function wy(i,e){return(e.castShadow?2:0)-(i.castShadow?2:0)+(e.map?1:0)-(i.map?1:0)}function Ty(i){let e=new Sy,t=by(),n={version:0,hash:{directionalLength:-1,pointLength:-1,spotLength:-1,rectAreaLength:-1,hemiLength:-1,numDirectionalShadows:-1,numPointShadows:-1,numSpotShadows:-1,numSpotMaps:-1,numLightProbes:-1},ambient:[0,0,0],probe:[],directional:[],directionalShadow:[],directionalShadowMap:[],directionalShadowMatrix:[],spot:[],spotLightMap:[],spotShadow:[],spotShadowMap:[],spotLightMatrix:[],rectArea:[],rectAreaLTC1:null,rectAreaLTC2:null,point:[],pointShadow:[],pointShadowMap:[],pointShadowMatrix:[],hemi:[],numSpotLightShadowsWithMaps:0,numLightProbes:0};for(let c=0;c<9;c++)n.probe.push(new R);let s=new R,r=new Oe,a=new Oe;function o(c){let h=0,f=0,u=0;for(let k=0;k<9;k++)n.probe[k].set(0,0,0);let d=0,m=0,v=0,p=0,g=0,x=0,_=0,y=0,P=0,w=0,b=0;c.sort(wy);for(let k=0,A=c.length;k<A;k++){let S=c[k],F=S.color,z=S.intensity,W=S.distance,$=S.shadow&&S.shadow.map?S.shadow.map.texture:null;if(S.isAmbientLight)h+=F.r*z,f+=F.g*z,u+=F.b*z;else if(S.isLightProbe){for(let V=0;V<9;V++)n.probe[V].addScaledVector(S.sh.coefficients[V],z);b++}else if(S.isDirectionalLight){let V=e.get(S);if(V.color.copy(S.color).multiplyScalar(S.intensity),S.castShadow){let se=S.shadow,X=t.get(S);X.shadowIntensity=se.intensity,X.shadowBias=se.bias,X.shadowNormalBias=se.normalBias,X.shadowRadius=se.radius,X.shadowMapSize=se.mapSize,n.directionalShadow[d]=X,n.directionalShadowMap[d]=$,n.directionalShadowMatrix[d]=S.shadow.matrix,x++}n.directional[d]=V,d++}else if(S.isSpotLight){let V=e.get(S);V.position.setFromMatrixPosition(S.matrixWorld),V.color.copy(F).multiplyScalar(z),V.distance=W,V.coneCos=Math.cos(S.angle),V.penumbraCos=Math.cos(S.angle*(1-S.penumbra)),V.decay=S.decay,n.spot[v]=V;let se=S.shadow;if(S.map&&(n.spotLightMap[P]=S.map,P++,se.updateMatrices(S),S.castShadow&&w++),n.spotLightMatrix[v]=se.matrix,S.castShadow){let X=t.get(S);X.shadowIntensity=se.intensity,X.shadowBias=se.bias,X.shadowNormalBias=se.normalBias,X.shadowRadius=se.radius,X.shadowMapSize=se.mapSize,n.spotShadow[v]=X,n.spotShadowMap[v]=$,y++}v++}else if(S.isRectAreaLight){let V=e.get(S);V.color.copy(F).multiplyScalar(z),V.halfWidth.set(S.width*.5,0,0),V.halfHeight.set(0,S.height*.5,0),n.rectArea[p]=V,p++}else if(S.isPointLight){let V=e.get(S);if(V.color.copy(S.color).multiplyScalar(S.intensity),V.distance=S.distance,V.decay=S.decay,S.castShadow){let se=S.shadow,X=t.get(S);X.shadowIntensity=se.intensity,X.shadowBias=se.bias,X.shadowNormalBias=se.normalBias,X.shadowRadius=se.radius,X.shadowMapSize=se.mapSize,X.shadowCameraNear=se.camera.near,X.shadowCameraFar=se.camera.far,n.pointShadow[m]=X,n.pointShadowMap[m]=$,n.pointShadowMatrix[m]=S.shadow.matrix,_++}n.point[m]=V,m++}else if(S.isHemisphereLight){let V=e.get(S);V.skyColor.copy(S.color).multiplyScalar(z),V.groundColor.copy(S.groundColor).multiplyScalar(z),n.hemi[g]=V,g++}}p>0&&(i.has("OES_texture_float_linear")===!0?(n.rectAreaLTC1=de.LTC_FLOAT_1,n.rectAreaLTC2=de.LTC_FLOAT_2):(n.rectAreaLTC1=de.LTC_HALF_1,n.rectAreaLTC2=de.LTC_HALF_2)),n.ambient[0]=h,n.ambient[1]=f,n.ambient[2]=u;let L=n.hash;(L.directionalLength!==d||L.pointLength!==m||L.spotLength!==v||L.rectAreaLength!==p||L.hemiLength!==g||L.numDirectionalShadows!==x||L.numPointShadows!==_||L.numSpotShadows!==y||L.numSpotMaps!==P||L.numLightProbes!==b)&&(n.directional.length=d,n.spot.length=v,n.rectArea.length=p,n.point.length=m,n.hemi.length=g,n.directionalShadow.length=x,n.directionalShadowMap.length=x,n.pointShadow.length=_,n.pointShadowMap.length=_,n.spotShadow.length=y,n.spotShadowMap.length=y,n.directionalShadowMatrix.length=x,n.pointShadowMatrix.length=_,n.spotLightMatrix.length=y+P-w,n.spotLightMap.length=P,n.numSpotLightShadowsWithMaps=w,n.numLightProbes=b,L.directionalLength=d,L.pointLength=m,L.spotLength=v,L.rectAreaLength=p,L.hemiLength=g,L.numDirectionalShadows=x,L.numPointShadows=_,L.numSpotShadows=y,L.numSpotMaps=P,L.numLightProbes=b,n.version=Ey++)}function l(c,h){let f=0,u=0,d=0,m=0,v=0,p=h.matrixWorldInverse;for(let g=0,x=c.length;g<x;g++){let _=c[g];if(_.isDirectionalLight){let y=n.directional[f];y.direction.setFromMatrixPosition(_.matrixWorld),s.setFromMatrixPosition(_.target.matrixWorld),y.direction.sub(s),y.direction.transformDirection(p),f++}else if(_.isSpotLight){let y=n.spot[d];y.position.setFromMatrixPosition(_.matrixWorld),y.position.applyMatrix4(p),y.direction.setFromMatrixPosition(_.matrixWorld),s.setFromMatrixPosition(_.target.matrixWorld),y.direction.sub(s),y.direction.transformDirection(p),d++}else if(_.isRectAreaLight){let y=n.rectArea[m];y.position.setFromMatrixPosition(_.matrixWorld),y.position.applyMatrix4(p),a.identity(),r.copy(_.matrixWorld),r.premultiply(p),a.extractRotation(r),y.halfWidth.set(_.width*.5,0,0),y.halfHeight.set(0,_.height*.5,0),y.halfWidth.applyMatrix4(a),y.halfHeight.applyMatrix4(a),m++}else if(_.isPointLight){let y=n.point[u];y.position.setFromMatrixPosition(_.matrixWorld),y.position.applyMatrix4(p),u++}else if(_.isHemisphereLight){let y=n.hemi[v];y.direction.setFromMatrixPosition(_.matrixWorld),y.direction.transformDirection(p),v++}}}return{setup:o,setupView:l,state:n}}function hp(i){let e=new Ty(i),t=[],n=[];function s(h){c.camera=h,t.length=0,n.length=0}function r(h){t.push(h)}function a(h){n.push(h)}function o(){e.setup(t)}function l(h){e.setupView(t,h)}let c={lightsArray:t,shadowsArray:n,camera:null,lights:e,transmissionRenderTarget:{}};return{init:s,state:c,setupLights:o,setupLightsView:l,pushLight:r,pushShadow:a}}function Cy(i){let e=new WeakMap;function t(s,r=0){let a=e.get(s),o;return a===void 0?(o=new hp(i),e.set(s,[o])):r>=a.length?(o=new hp(i),a.push(o)):o=a[r],o}function n(){e=new WeakMap}return{get:t,dispose:n}}var oa=class extends Ut{constructor(e){super(),this.isMeshDepthMaterial=!0,this.type="MeshDepthMaterial",this.depthPacking=Om,this.map=null,this.alphaMap=null,this.displacementMap=null,this.displacementScale=1,this.displacementBias=0,this.wireframe=!1,this.wireframeLinewidth=1,this.setValues(e)}copy(e){return super.copy(e),this.depthPacking=e.depthPacking,this.map=e.map,this.alphaMap=e.alphaMap,this.displacementMap=e.displacementMap,this.displacementScale=e.displacementScale,this.displacementBias=e.displacementBias,this.wireframe=e.wireframe,this.wireframeLinewidth=e.wireframeLinewidth,this}},la=class extends Ut{constructor(e){super(),this.isMeshDistanceMaterial=!0,this.type="MeshDistanceMaterial",this.map=null,this.alphaMap=null,this.displacementMap=null,this.displacementScale=1,this.displacementBias=0,this.setValues(e)}copy(e){return super.copy(e),this.map=e.map,this.alphaMap=e.alphaMap,this.displacementMap=e.displacementMap,this.displacementScale=e.displacementScale,this.displacementBias=e.displacementBias,this}},Ry=`void main() {
	gl_Position = vec4( position, 1.0 );
}`,Iy=`uniform sampler2D shadow_pass;
uniform vec2 resolution;
uniform float radius;
#include <packing>
void main() {
	const float samples = float( VSM_SAMPLES );
	float mean = 0.0;
	float squared_mean = 0.0;
	float uvStride = samples <= 1.0 ? 0.0 : 2.0 / ( samples - 1.0 );
	float uvStart = samples <= 1.0 ? 0.0 : - 1.0;
	for ( float i = 0.0; i < samples; i ++ ) {
		float uvOffset = uvStart + i * uvStride;
		#ifdef HORIZONTAL_PASS
			vec2 distribution = unpackRGBATo2Half( texture2D( shadow_pass, ( gl_FragCoord.xy + vec2( uvOffset, 0.0 ) * radius ) / resolution ) );
			mean += distribution.x;
			squared_mean += distribution.y * distribution.y + distribution.x * distribution.x;
		#else
			float depth = unpackRGBAToDepth( texture2D( shadow_pass, ( gl_FragCoord.xy + vec2( 0.0, uvOffset ) * radius ) / resolution ) );
			mean += depth;
			squared_mean += depth * depth;
		#endif
	}
	mean = mean / samples;
	squared_mean = squared_mean / samples;
	float std_dev = sqrt( squared_mean - mean * mean );
	gl_FragColor = pack2HalfToRGBA( vec2( mean, std_dev ) );
}`;function Ly(i,e,t){let n=new as,s=new K,r=new K,a=new Je,o=new oa({depthPacking:Fm}),l=new la,c={},h=t.maxTextureSize,f={[oi]:Zt,[Zt]:oi,[kn]:kn},u=new Wt({defines:{VSM_SAMPLES:8},uniforms:{shadow_pass:{value:null},resolution:{value:new K},radius:{value:4}},vertexShader:Ry,fragmentShader:Iy}),d=u.clone();d.defines.HORIZONTAL_PASS=1;let m=new Qe;m.setAttribute("position",new ot(new Float32Array([-1,-1,.5,3,-1,.5,-1,3,.5]),3));let v=new dt(m,u),p=this;this.enabled=!1,this.autoUpdate=!0,this.needsUpdate=!1,this.type=Rf;let g=this.type;this.render=function(w,b,L){if(p.enabled===!1||p.autoUpdate===!1&&p.needsUpdate===!1||w.length===0)return;let k=i.getRenderTarget(),A=i.getActiveCubeFace(),S=i.getActiveMipmapLevel(),F=i.state;F.setBlending(ri),F.buffers.color.setClear(1,1,1,1),F.buffers.depth.setTest(!0),F.setScissorTest(!1);let z=g!==Bn&&this.type===Bn,W=g===Bn&&this.type!==Bn;for(let $=0,V=w.length;$<V;$++){let se=w[$],X=se.shadow;if(X===void 0){console.warn("THREE.WebGLShadowMap:",se,"has no shadow.");continue}if(X.autoUpdate===!1&&X.needsUpdate===!1)continue;s.copy(X.mapSize);let j=X.getFrameExtents();if(s.multiply(j),r.copy(X.mapSize),(s.x>h||s.y>h)&&(s.x>h&&(r.x=Math.floor(h/j.x),s.x=r.x*j.x,X.mapSize.x=r.x),s.y>h&&(r.y=Math.floor(h/j.y),s.y=r.y*j.y,X.mapSize.y=r.y)),X.map===null||z===!0||W===!0){let ce=this.type!==Bn?{minFilter:Lt,magFilter:Lt}:{};X.map!==null&&X.map.dispose(),X.map=new Kt(s.x,s.y,ce),X.map.texture.name=se.name+".shadowMap",X.camera.updateProjectionMatrix()}i.setRenderTarget(X.map),i.clear();let ee=X.getViewportCount();for(let ce=0;ce<ee;ce++){let Ne=X.getViewport(ce);a.set(r.x*Ne.x,r.y*Ne.y,r.x*Ne.z,r.y*Ne.w),F.viewport(a),X.updateMatrices(se,ce),n=X.getFrustum(),y(b,L,X.camera,se,this.type)}X.isPointLightShadow!==!0&&this.type===Bn&&x(X,L),X.needsUpdate=!1}g=this.type,p.needsUpdate=!1,i.setRenderTarget(k,A,S)};function x(w,b){let L=e.update(v);u.defines.VSM_SAMPLES!==w.blurSamples&&(u.defines.VSM_SAMPLES=w.blurSamples,d.defines.VSM_SAMPLES=w.blurSamples,u.needsUpdate=!0,d.needsUpdate=!0),w.mapPass===null&&(w.mapPass=new Kt(s.x,s.y)),u.uniforms.shadow_pass.value=w.map.texture,u.uniforms.resolution.value=w.mapSize,u.uniforms.radius.value=w.radius,i.setRenderTarget(w.mapPass),i.clear(),i.renderBufferDirect(b,null,L,u,v,null),d.uniforms.shadow_pass.value=w.mapPass.texture,d.uniforms.resolution.value=w.mapSize,d.uniforms.radius.value=w.radius,i.setRenderTarget(w.map),i.clear(),i.renderBufferDirect(b,null,L,d,v,null)}function _(w,b,L,k){let A=null,S=L.isPointLight===!0?w.customDistanceMaterial:w.customDepthMaterial;if(S!==void 0)A=S;else if(A=L.isPointLight===!0?l:o,i.localClippingEnabled&&b.clipShadows===!0&&Array.isArray(b.clippingPlanes)&&b.clippingPlanes.length!==0||b.displacementMap&&b.displacementScale!==0||b.alphaMap&&b.alphaTest>0||b.map&&b.alphaTest>0){let F=A.uuid,z=b.uuid,W=c[F];W===void 0&&(W={},c[F]=W);let $=W[z];$===void 0&&($=A.clone(),W[z]=$,b.addEventListener("dispose",P)),A=$}if(A.visible=b.visible,A.wireframe=b.wireframe,k===Bn?A.side=b.shadowSide!==null?b.shadowSide:b.side:A.side=b.shadowSide!==null?b.shadowSide:f[b.side],A.alphaMap=b.alphaMap,A.alphaTest=b.alphaTest,A.map=b.map,A.clipShadows=b.clipShadows,A.clippingPlanes=b.clippingPlanes,A.clipIntersection=b.clipIntersection,A.displacementMap=b.displacementMap,A.displacementScale=b.displacementScale,A.displacementBias=b.displacementBias,A.wireframeLinewidth=b.wireframeLinewidth,A.linewidth=b.linewidth,L.isPointLight===!0&&A.isMeshDistanceMaterial===!0){let F=i.properties.get(A);F.light=L}return A}function y(w,b,L,k,A){if(w.visible===!1)return;if(w.layers.test(b.layers)&&(w.isMesh||w.isLine||w.isPoints)&&(w.castShadow||w.receiveShadow&&A===Bn)&&(!w.frustumCulled||n.intersectsObject(w))){w.modelViewMatrix.multiplyMatrices(L.matrixWorldInverse,w.matrixWorld);let z=e.update(w),W=w.material;if(Array.isArray(W)){let $=z.groups;for(let V=0,se=$.length;V<se;V++){let X=$[V],j=W[X.materialIndex];if(j&&j.visible){let ee=_(w,j,k,A);w.onBeforeShadow(i,w,b,L,z,ee,X),i.renderBufferDirect(L,null,z,ee,w,X),w.onAfterShadow(i,w,b,L,z,ee,X)}}}else if(W.visible){let $=_(w,W,k,A);w.onBeforeShadow(i,w,b,L,z,$,null),i.renderBufferDirect(L,null,z,$,w,null),w.onAfterShadow(i,w,b,L,z,$,null)}}let F=w.children;for(let z=0,W=F.length;z<W;z++)y(F[z],b,L,k,A)}function P(w){w.target.removeEventListener("dispose",P);for(let L in c){let k=c[L],A=w.target.uuid;A in k&&(k[A].dispose(),delete k[A])}}}var Py={[Wo]:Xo,[qo]:Zo,[Yo]:Jo,[ts]:Qo,[Xo]:Wo,[Zo]:qo,[Jo]:Yo,[Qo]:ts};function Dy(i){function e(){let U=!1,Ae=new Je,Y=null,ie=new Je(0,0,0,0);return{setMask:function(ve){Y!==ve&&!U&&(i.colorMask(ve,ve,ve,ve),Y=ve)},setLocked:function(ve){U=ve},setClear:function(ve,ye,et,St,$t){$t===!0&&(ve*=St,ye*=St,et*=St),Ae.set(ve,ye,et,St),ie.equals(Ae)===!1&&(i.clearColor(ve,ye,et,St),ie.copy(Ae))},reset:function(){U=!1,Y=null,ie.set(-1,0,0,0)}}}function t(){let U=!1,Ae=!1,Y=null,ie=null,ve=null;return{setReversed:function(ye){Ae=ye},setTest:function(ye){ye?be(i.DEPTH_TEST):ge(i.DEPTH_TEST)},setMask:function(ye){Y!==ye&&!U&&(i.depthMask(ye),Y=ye)},setFunc:function(ye){if(Ae&&(ye=Py[ye]),ie!==ye){switch(ye){case Wo:i.depthFunc(i.NEVER);break;case Xo:i.depthFunc(i.ALWAYS);break;case qo:i.depthFunc(i.LESS);break;case ts:i.depthFunc(i.LEQUAL);break;case Yo:i.depthFunc(i.EQUAL);break;case Qo:i.depthFunc(i.GEQUAL);break;case Zo:i.depthFunc(i.GREATER);break;case Jo:i.depthFunc(i.NOTEQUAL);break;default:i.depthFunc(i.LEQUAL)}ie=ye}},setLocked:function(ye){U=ye},setClear:function(ye){ve!==ye&&(i.clearDepth(ye),ve=ye)},reset:function(){U=!1,Y=null,ie=null,ve=null}}}function n(){let U=!1,Ae=null,Y=null,ie=null,ve=null,ye=null,et=null,St=null,$t=null;return{setTest:function(it){U||(it?be(i.STENCIL_TEST):ge(i.STENCIL_TEST))},setMask:function(it){Ae!==it&&!U&&(i.stencilMask(it),Ae=it)},setFunc:function(it,jt,Qn){(Y!==it||ie!==jt||ve!==Qn)&&(i.stencilFunc(it,jt,Qn),Y=it,ie=jt,ve=Qn)},setOp:function(it,jt,Qn){(ye!==it||et!==jt||St!==Qn)&&(i.stencilOp(it,jt,Qn),ye=it,et=jt,St=Qn)},setLocked:function(it){U=it},setClear:function(it){$t!==it&&(i.clearStencil(it),$t=it)},reset:function(){U=!1,Ae=null,Y=null,ie=null,ve=null,ye=null,et=null,St=null,$t=null}}}let s=new e,r=new t,a=new n,o=new WeakMap,l=new WeakMap,c={},h={},f=new WeakMap,u=[],d=null,m=!1,v=null,p=null,g=null,x=null,_=null,y=null,P=null,w=new me(0,0,0),b=0,L=!1,k=null,A=null,S=null,F=null,z=null,W=i.getParameter(i.MAX_COMBINED_TEXTURE_IMAGE_UNITS),$=!1,V=0,se=i.getParameter(i.VERSION);se.indexOf("WebGL")!==-1?(V=parseFloat(/^WebGL (\d)/.exec(se)[1]),$=V>=1):se.indexOf("OpenGL ES")!==-1&&(V=parseFloat(/^OpenGL ES (\d)/.exec(se)[1]),$=V>=2);let X=null,j={},ee=i.getParameter(i.SCISSOR_BOX),ce=i.getParameter(i.VIEWPORT),Ne=new Je().fromArray(ee),Ke=new Je().fromArray(ce);function Q(U,Ae,Y,ie){let ve=new Uint8Array(4),ye=i.createTexture();i.bindTexture(U,ye),i.texParameteri(U,i.TEXTURE_MIN_FILTER,i.NEAREST),i.texParameteri(U,i.TEXTURE_MAG_FILTER,i.NEAREST);for(let et=0;et<Y;et++)U===i.TEXTURE_3D||U===i.TEXTURE_2D_ARRAY?i.texImage3D(Ae,0,i.RGBA,1,1,ie,0,i.RGBA,i.UNSIGNED_BYTE,ve):i.texImage2D(Ae+et,0,i.RGBA,1,1,0,i.RGBA,i.UNSIGNED_BYTE,ve);return ye}let re={};re[i.TEXTURE_2D]=Q(i.TEXTURE_2D,i.TEXTURE_2D,1),re[i.TEXTURE_CUBE_MAP]=Q(i.TEXTURE_CUBE_MAP,i.TEXTURE_CUBE_MAP_POSITIVE_X,6),re[i.TEXTURE_2D_ARRAY]=Q(i.TEXTURE_2D_ARRAY,i.TEXTURE_2D_ARRAY,1,1),re[i.TEXTURE_3D]=Q(i.TEXTURE_3D,i.TEXTURE_3D,1,1),s.setClear(0,0,0,1),r.setClear(1),a.setClear(0),be(i.DEPTH_TEST),r.setFunc(ts),he(!1),ae(iu),be(i.CULL_FACE),I(ri);function be(U){c[U]!==!0&&(i.enable(U),c[U]=!0)}function ge(U){c[U]!==!1&&(i.disable(U),c[U]=!1)}function Be(U,Ae){return h[U]!==Ae?(i.bindFramebuffer(U,Ae),h[U]=Ae,U===i.DRAW_FRAMEBUFFER&&(h[i.FRAMEBUFFER]=Ae),U===i.FRAMEBUFFER&&(h[i.DRAW_FRAMEBUFFER]=Ae),!0):!1}function Fe(U,Ae){let Y=u,ie=!1;if(U){Y=f.get(Ae),Y===void 0&&(Y=[],f.set(Ae,Y));let ve=U.textures;if(Y.length!==ve.length||Y[0]!==i.COLOR_ATTACHMENT0){for(let ye=0,et=ve.length;ye<et;ye++)Y[ye]=i.COLOR_ATTACHMENT0+ye;Y.length=ve.length,ie=!0}}else Y[0]!==i.BACK&&(Y[0]=i.BACK,ie=!0);ie&&i.drawBuffers(Y)}function Ge(U){return d!==U?(i.useProgram(U),d=U,!0):!1}let Ze={[Si]:i.FUNC_ADD,[am]:i.FUNC_SUBTRACT,[om]:i.FUNC_REVERSE_SUBTRACT};Ze[lm]=i.MIN,Ze[cm]=i.MAX;let te={[hm]:i.ZERO,[um]:i.ONE,[fm]:i.SRC_COLOR,[Ho]:i.SRC_ALPHA,[_m]:i.SRC_ALPHA_SATURATE,[gm]:i.DST_COLOR,[pm]:i.DST_ALPHA,[dm]:i.ONE_MINUS_SRC_COLOR,[Go]:i.ONE_MINUS_SRC_ALPHA,[vm]:i.ONE_MINUS_DST_COLOR,[mm]:i.ONE_MINUS_DST_ALPHA,[xm]:i.CONSTANT_COLOR,[Am]:i.ONE_MINUS_CONSTANT_COLOR,[ym]:i.CONSTANT_ALPHA,[Mm]:i.ONE_MINUS_CONSTANT_ALPHA};function I(U,Ae,Y,ie,ve,ye,et,St,$t,it){if(U===ri){m===!0&&(ge(i.BLEND),m=!1);return}if(m===!1&&(be(i.BLEND),m=!0),U!==rm){if(U!==v||it!==L){if((p!==Si||_!==Si)&&(i.blendEquation(i.FUNC_ADD),p=Si,_=Si),it)switch(U){case $i:i.blendFuncSeparate(i.ONE,i.ONE_MINUS_SRC_ALPHA,i.ONE,i.ONE_MINUS_SRC_ALPHA);break;case su:i.blendFunc(i.ONE,i.ONE);break;case ru:i.blendFuncSeparate(i.ZERO,i.ONE_MINUS_SRC_COLOR,i.ZERO,i.ONE);break;case au:i.blendFuncSeparate(i.ZERO,i.SRC_COLOR,i.ZERO,i.SRC_ALPHA);break;default:console.error("THREE.WebGLState: Invalid blending: ",U);break}else switch(U){case $i:i.blendFuncSeparate(i.SRC_ALPHA,i.ONE_MINUS_SRC_ALPHA,i.ONE,i.ONE_MINUS_SRC_ALPHA);break;case su:i.blendFunc(i.SRC_ALPHA,i.ONE);break;case ru:i.blendFuncSeparate(i.ZERO,i.ONE_MINUS_SRC_COLOR,i.ZERO,i.ONE);break;case au:i.blendFunc(i.ZERO,i.SRC_COLOR);break;default:console.error("THREE.WebGLState: Invalid blending: ",U);break}g=null,x=null,y=null,P=null,w.set(0,0,0),b=0,v=U,L=it}return}ve=ve||Ae,ye=ye||Y,et=et||ie,(Ae!==p||ve!==_)&&(i.blendEquationSeparate(Ze[Ae],Ze[ve]),p=Ae,_=ve),(Y!==g||ie!==x||ye!==y||et!==P)&&(i.blendFuncSeparate(te[Y],te[ie],te[ye],te[et]),g=Y,x=ie,y=ye,P=et),(St.equals(w)===!1||$t!==b)&&(i.blendColor(St.r,St.g,St.b,$t),w.copy(St),b=$t),v=U,L=!1}function ue(U,Ae){U.side===kn?ge(i.CULL_FACE):be(i.CULL_FACE);let Y=U.side===Zt;Ae&&(Y=!Y),he(Y),U.blending===$i&&U.transparent===!1?I(ri):I(U.blending,U.blendEquation,U.blendSrc,U.blendDst,U.blendEquationAlpha,U.blendSrcAlpha,U.blendDstAlpha,U.blendColor,U.blendAlpha,U.premultipliedAlpha),r.setFunc(U.depthFunc),r.setTest(U.depthTest),r.setMask(U.depthWrite),s.setMask(U.colorWrite);let ie=U.stencilWrite;a.setTest(ie),ie&&(a.setMask(U.stencilWriteMask),a.setFunc(U.stencilFunc,U.stencilRef,U.stencilFuncMask),a.setOp(U.stencilFail,U.stencilZFail,U.stencilZPass)),De(U.polygonOffset,U.polygonOffsetFactor,U.polygonOffsetUnits),U.alphaToCoverage===!0?be(i.SAMPLE_ALPHA_TO_COVERAGE):ge(i.SAMPLE_ALPHA_TO_COVERAGE)}function he(U){k!==U&&(U?i.frontFace(i.CW):i.frontFace(i.CCW),k=U)}function ae(U){U!==nm?(be(i.CULL_FACE),U!==A&&(U===iu?i.cullFace(i.BACK):U===im?i.cullFace(i.FRONT):i.cullFace(i.FRONT_AND_BACK))):ge(i.CULL_FACE),A=U}function fe(U){U!==S&&($&&i.lineWidth(U),S=U)}function De(U,Ae,Y){U?(be(i.POLYGON_OFFSET_FILL),(F!==Ae||z!==Y)&&(i.polygonOffset(Ae,Y),F=Ae,z=Y)):ge(i.POLYGON_OFFSET_FILL)}function xe(U){U?be(i.SCISSOR_TEST):ge(i.SCISSOR_TEST)}function C(U){U===void 0&&(U=i.TEXTURE0+W-1),X!==U&&(i.activeTexture(U),X=U)}function M(U,Ae,Y){Y===void 0&&(X===null?Y=i.TEXTURE0+W-1:Y=X);let ie=j[Y];ie===void 0&&(ie={type:void 0,texture:void 0},j[Y]=ie),(ie.type!==U||ie.texture!==Ae)&&(X!==Y&&(i.activeTexture(Y),X=Y),i.bindTexture(U,Ae||re[U]),ie.type=U,ie.texture=Ae)}function B(){let U=j[X];U!==void 0&&U.type!==void 0&&(i.bindTexture(U.type,null),U.type=void 0,U.texture=void 0)}function Z(){try{i.compressedTexImage2D.apply(i,arguments)}catch(U){console.error("THREE.WebGLState:",U)}}function ne(){try{i.compressedTexImage3D.apply(i,arguments)}catch(U){console.error("THREE.WebGLState:",U)}}function J(){try{i.texSubImage2D.apply(i,arguments)}catch(U){console.error("THREE.WebGLState:",U)}}function Ce(){try{i.texSubImage3D.apply(i,arguments)}catch(U){console.error("THREE.WebGLState:",U)}}function pe(){try{i.compressedTexSubImage2D.apply(i,arguments)}catch(U){console.error("THREE.WebGLState:",U)}}function Me(){try{i.compressedTexSubImage3D.apply(i,arguments)}catch(U){console.error("THREE.WebGLState:",U)}}function $e(){try{i.texStorage2D.apply(i,arguments)}catch(U){console.error("THREE.WebGLState:",U)}}function oe(){try{i.texStorage3D.apply(i,arguments)}catch(U){console.error("THREE.WebGLState:",U)}}function Se(){try{i.texImage2D.apply(i,arguments)}catch(U){console.error("THREE.WebGLState:",U)}}function Ve(){try{i.texImage3D.apply(i,arguments)}catch(U){console.error("THREE.WebGLState:",U)}}function He(U){Ne.equals(U)===!1&&(i.scissor(U.x,U.y,U.z,U.w),Ne.copy(U))}function Ee(U){Ke.equals(U)===!1&&(i.viewport(U.x,U.y,U.z,U.w),Ke.copy(U))}function je(U,Ae){let Y=l.get(Ae);Y===void 0&&(Y=new WeakMap,l.set(Ae,Y));let ie=Y.get(U);ie===void 0&&(ie=i.getUniformBlockIndex(Ae,U.name),Y.set(U,ie))}function We(U,Ae){let ie=l.get(Ae).get(U);o.get(Ae)!==ie&&(i.uniformBlockBinding(Ae,ie,U.__bindingPointIndex),o.set(Ae,ie))}function ut(){i.disable(i.BLEND),i.disable(i.CULL_FACE),i.disable(i.DEPTH_TEST),i.disable(i.POLYGON_OFFSET_FILL),i.disable(i.SCISSOR_TEST),i.disable(i.STENCIL_TEST),i.disable(i.SAMPLE_ALPHA_TO_COVERAGE),i.blendEquation(i.FUNC_ADD),i.blendFunc(i.ONE,i.ZERO),i.blendFuncSeparate(i.ONE,i.ZERO,i.ONE,i.ZERO),i.blendColor(0,0,0,0),i.colorMask(!0,!0,!0,!0),i.clearColor(0,0,0,0),i.depthMask(!0),i.depthFunc(i.LESS),i.clearDepth(1),i.stencilMask(4294967295),i.stencilFunc(i.ALWAYS,0,4294967295),i.stencilOp(i.KEEP,i.KEEP,i.KEEP),i.clearStencil(0),i.cullFace(i.BACK),i.frontFace(i.CCW),i.polygonOffset(0,0),i.activeTexture(i.TEXTURE0),i.bindFramebuffer(i.FRAMEBUFFER,null),i.bindFramebuffer(i.DRAW_FRAMEBUFFER,null),i.bindFramebuffer(i.READ_FRAMEBUFFER,null),i.useProgram(null),i.lineWidth(1),i.scissor(0,0,i.canvas.width,i.canvas.height),i.viewport(0,0,i.canvas.width,i.canvas.height),c={},X=null,j={},h={},f=new WeakMap,u=[],d=null,m=!1,v=null,p=null,g=null,x=null,_=null,y=null,P=null,w=new me(0,0,0),b=0,L=!1,k=null,A=null,S=null,F=null,z=null,Ne.set(0,0,i.canvas.width,i.canvas.height),Ke.set(0,0,i.canvas.width,i.canvas.height),s.reset(),r.reset(),a.reset()}return{buffers:{color:s,depth:r,stencil:a},enable:be,disable:ge,bindFramebuffer:Be,drawBuffers:Fe,useProgram:Ge,setBlending:I,setMaterial:ue,setFlipSided:he,setCullFace:ae,setLineWidth:fe,setPolygonOffset:De,setScissorTest:xe,activeTexture:C,bindTexture:M,unbindTexture:B,compressedTexImage2D:Z,compressedTexImage3D:ne,texImage2D:Se,texImage3D:Ve,updateUBOMapping:je,uniformBlockBinding:We,texStorage2D:$e,texStorage3D:oe,texSubImage2D:J,texSubImage3D:Ce,compressedTexSubImage2D:pe,compressedTexSubImage3D:Me,scissor:He,viewport:Ee,reset:ut}}function Uy(i,e){let t=i.image&&i.image.width?i.image.width/i.image.height:1;return t>e?(i.repeat.x=1,i.repeat.y=t/e,i.offset.x=0,i.offset.y=(1-i.repeat.y)/2):(i.repeat.x=e/t,i.repeat.y=1,i.offset.x=(1-i.repeat.x)/2,i.offset.y=0),i}function Ny(i,e){let t=i.image&&i.image.width?i.image.width/i.image.height:1;return t>e?(i.repeat.x=e/t,i.repeat.y=1,i.offset.x=(1-i.repeat.x)/2,i.offset.y=0):(i.repeat.x=1,i.repeat.y=t/e,i.offset.x=0,i.offset.y=(1-i.repeat.y)/2),i}function Oy(i){return i.repeat.x=1,i.repeat.y=1,i.offset.x=0,i.offset.y=0,i}function bu(i,e,t,n){let s=Fy(n);switch(t){case Uf:return i*e;case Of:return i*e;case Ff:return i*e*2;case Fc:return i*e/s.components*s.byteLength;case Da:return i*e/s.components*s.byteLength;case Bf:return i*e*2/s.components*s.byteLength;case Bc:return i*e*2/s.components*s.byteLength;case Nf:return i*e*3/s.components*s.byteLength;case Pt:return i*e*4/s.components*s.byteLength;case zc:return i*e*4/s.components*s.byteLength;case Nr:case Or:return Math.floor((i+3)/4)*Math.floor((e+3)/4)*8;case Fr:case Br:return Math.floor((i+3)/4)*Math.floor((e+3)/4)*16;case $o:case el:return Math.max(i,16)*Math.max(e,8)/4;case Ko:case jo:return Math.max(i,8)*Math.max(e,8)/2;case tl:case nl:return Math.floor((i+3)/4)*Math.floor((e+3)/4)*8;case il:return Math.floor((i+3)/4)*Math.floor((e+3)/4)*16;case sl:return Math.floor((i+3)/4)*Math.floor((e+3)/4)*16;case rl:return Math.floor((i+4)/5)*Math.floor((e+3)/4)*16;case al:return Math.floor((i+4)/5)*Math.floor((e+4)/5)*16;case ol:return Math.floor((i+5)/6)*Math.floor((e+4)/5)*16;case ll:return Math.floor((i+5)/6)*Math.floor((e+5)/6)*16;case cl:return Math.floor((i+7)/8)*Math.floor((e+4)/5)*16;case hl:return Math.floor((i+7)/8)*Math.floor((e+5)/6)*16;case ul:return Math.floor((i+7)/8)*Math.floor((e+7)/8)*16;case fl:return Math.floor((i+9)/10)*Math.floor((e+4)/5)*16;case dl:return Math.floor((i+9)/10)*Math.floor((e+5)/6)*16;case pl:return Math.floor((i+9)/10)*Math.floor((e+7)/8)*16;case ml:return Math.floor((i+9)/10)*Math.floor((e+9)/10)*16;case gl:return Math.floor((i+11)/12)*Math.floor((e+9)/10)*16;case vl:return Math.floor((i+11)/12)*Math.floor((e+11)/12)*16;case zr:case _l:case xl:return Math.ceil(i/4)*Math.ceil(e/4)*16;case zf:case Al:return Math.ceil(i/4)*Math.ceil(e/4)*8;case yl:case Ml:return Math.ceil(i/4)*Math.ceil(e/4)*16}throw new Error(`Unable to determine texture byte length for ${t} format.`)}function Fy(i){switch(i){case Xn:case Lf:return{byteLength:1,components:1};case qs:case Pf:case or:return{byteLength:2,components:1};case Nc:case Oc:return{byteLength:2,components:4};case ci:case Uc:case nn:return{byteLength:4,components:1};case Df:return{byteLength:4,components:3}}throw new Error(`Unknown texture type ${i}.`)}var By={contain:Uy,cover:Ny,fill:Oy,getByteLength:bu};function zy(i,e,t,n,s,r,a){let o=e.has("WEBGL_multisampled_render_to_texture")?e.get("WEBGL_multisampled_render_to_texture"):null,l=typeof navigator>"u"?!1:/OculusBrowser/g.test(navigator.userAgent),c=new K,h=new WeakMap,f,u=new WeakMap,d=!1;try{d=typeof OffscreenCanvas<"u"&&new OffscreenCanvas(1,1).getContext("2d")!==null}catch{}function m(C,M){return d?new OffscreenCanvas(C,M):ta("canvas")}function v(C,M,B){let Z=1,ne=xe(C);if((ne.width>B||ne.height>B)&&(Z=B/Math.max(ne.width,ne.height)),Z<1)if(typeof HTMLImageElement<"u"&&C instanceof HTMLImageElement||typeof HTMLCanvasElement<"u"&&C instanceof HTMLCanvasElement||typeof ImageBitmap<"u"&&C instanceof ImageBitmap||typeof VideoFrame<"u"&&C instanceof VideoFrame){let J=Math.floor(Z*ne.width),Ce=Math.floor(Z*ne.height);f===void 0&&(f=m(J,Ce));let pe=M?m(J,Ce):f;return pe.width=J,pe.height=Ce,pe.getContext("2d").drawImage(C,0,0,J,Ce),console.warn("THREE.WebGLRenderer: Texture has been resized from ("+ne.width+"x"+ne.height+") to ("+J+"x"+Ce+")."),pe}else return"data"in C&&console.warn("THREE.WebGLRenderer: Image in DataTexture is too big ("+ne.width+"x"+ne.height+")."),C;return C}function p(C){return C.generateMipmaps&&C.minFilter!==Lt&&C.minFilter!==At}function g(C){i.generateMipmap(C)}function x(C,M,B,Z,ne=!1){if(C!==null){if(i[C]!==void 0)return i[C];console.warn("THREE.WebGLRenderer: Attempt to use non-existing WebGL internal format '"+C+"'")}let J=M;if(M===i.RED&&(B===i.FLOAT&&(J=i.R32F),B===i.HALF_FLOAT&&(J=i.R16F),B===i.UNSIGNED_BYTE&&(J=i.R8)),M===i.RED_INTEGER&&(B===i.UNSIGNED_BYTE&&(J=i.R8UI),B===i.UNSIGNED_SHORT&&(J=i.R16UI),B===i.UNSIGNED_INT&&(J=i.R32UI),B===i.BYTE&&(J=i.R8I),B===i.SHORT&&(J=i.R16I),B===i.INT&&(J=i.R32I)),M===i.RG&&(B===i.FLOAT&&(J=i.RG32F),B===i.HALF_FLOAT&&(J=i.RG16F),B===i.UNSIGNED_BYTE&&(J=i.RG8)),M===i.RG_INTEGER&&(B===i.UNSIGNED_BYTE&&(J=i.RG8UI),B===i.UNSIGNED_SHORT&&(J=i.RG16UI),B===i.UNSIGNED_INT&&(J=i.RG32UI),B===i.BYTE&&(J=i.RG8I),B===i.SHORT&&(J=i.RG16I),B===i.INT&&(J=i.RG32I)),M===i.RGB_INTEGER&&(B===i.UNSIGNED_BYTE&&(J=i.RGB8UI),B===i.UNSIGNED_SHORT&&(J=i.RGB16UI),B===i.UNSIGNED_INT&&(J=i.RGB32UI),B===i.BYTE&&(J=i.RGB8I),B===i.SHORT&&(J=i.RGB16I),B===i.INT&&(J=i.RGB32I)),M===i.RGBA_INTEGER&&(B===i.UNSIGNED_BYTE&&(J=i.RGBA8UI),B===i.UNSIGNED_SHORT&&(J=i.RGBA16UI),B===i.UNSIGNED_INT&&(J=i.RGBA32UI),B===i.BYTE&&(J=i.RGBA8I),B===i.SHORT&&(J=i.RGBA16I),B===i.INT&&(J=i.RGBA32I)),M===i.RGB&&B===i.UNSIGNED_INT_5_9_9_9_REV&&(J=i.RGB9_E5),M===i.RGBA){let Ce=ne?Jr:nt.getTransfer(Z);B===i.FLOAT&&(J=i.RGBA32F),B===i.HALF_FLOAT&&(J=i.RGBA16F),B===i.UNSIGNED_BYTE&&(J=Ce===ft?i.SRGB8_ALPHA8:i.RGBA8),B===i.UNSIGNED_SHORT_4_4_4_4&&(J=i.RGBA4),B===i.UNSIGNED_SHORT_5_5_5_1&&(J=i.RGB5_A1)}return(J===i.R16F||J===i.R32F||J===i.RG16F||J===i.RG32F||J===i.RGBA16F||J===i.RGBA32F)&&e.get("EXT_color_buffer_float"),J}function _(C,M){let B;return C?M===null||M===ci||M===ns?B=i.DEPTH24_STENCIL8:M===nn?B=i.DEPTH32F_STENCIL8:M===qs&&(B=i.DEPTH24_STENCIL8,console.warn("DepthTexture: 16 bit depth attachment is not supported with stencil. Using 24-bit attachment.")):M===null||M===ci||M===ns?B=i.DEPTH_COMPONENT24:M===nn?B=i.DEPTH_COMPONENT32F:M===qs&&(B=i.DEPTH_COMPONENT16),B}function y(C,M){return p(C)===!0||C.isFramebufferTexture&&C.minFilter!==Lt&&C.minFilter!==At?Math.log2(Math.max(M.width,M.height))+1:C.mipmaps!==void 0&&C.mipmaps.length>0?C.mipmaps.length:C.isCompressedTexture&&Array.isArray(C.image)?M.mipmaps.length:1}function P(C){let M=C.target;M.removeEventListener("dispose",P),b(M),M.isVideoTexture&&h.delete(M)}function w(C){let M=C.target;M.removeEventListener("dispose",w),k(M)}function b(C){let M=n.get(C);if(M.__webglInit===void 0)return;let B=C.source,Z=u.get(B);if(Z){let ne=Z[M.__cacheKey];ne.usedTimes--,ne.usedTimes===0&&L(C),Object.keys(Z).length===0&&u.delete(B)}n.remove(C)}function L(C){let M=n.get(C);i.deleteTexture(M.__webglTexture);let B=C.source,Z=u.get(B);delete Z[M.__cacheKey],a.memory.textures--}function k(C){let M=n.get(C);if(C.depthTexture&&C.depthTexture.dispose(),C.isWebGLCubeRenderTarget)for(let Z=0;Z<6;Z++){if(Array.isArray(M.__webglFramebuffer[Z]))for(let ne=0;ne<M.__webglFramebuffer[Z].length;ne++)i.deleteFramebuffer(M.__webglFramebuffer[Z][ne]);else i.deleteFramebuffer(M.__webglFramebuffer[Z]);M.__webglDepthbuffer&&i.deleteRenderbuffer(M.__webglDepthbuffer[Z])}else{if(Array.isArray(M.__webglFramebuffer))for(let Z=0;Z<M.__webglFramebuffer.length;Z++)i.deleteFramebuffer(M.__webglFramebuffer[Z]);else i.deleteFramebuffer(M.__webglFramebuffer);if(M.__webglDepthbuffer&&i.deleteRenderbuffer(M.__webglDepthbuffer),M.__webglMultisampledFramebuffer&&i.deleteFramebuffer(M.__webglMultisampledFramebuffer),M.__webglColorRenderbuffer)for(let Z=0;Z<M.__webglColorRenderbuffer.length;Z++)M.__webglColorRenderbuffer[Z]&&i.deleteRenderbuffer(M.__webglColorRenderbuffer[Z]);M.__webglDepthRenderbuffer&&i.deleteRenderbuffer(M.__webglDepthRenderbuffer)}let B=C.textures;for(let Z=0,ne=B.length;Z<ne;Z++){let J=n.get(B[Z]);J.__webglTexture&&(i.deleteTexture(J.__webglTexture),a.memory.textures--),n.remove(B[Z])}n.remove(C)}let A=0;function S(){A=0}function F(){let C=A;return C>=s.maxTextures&&console.warn("THREE.WebGLTextures: Trying to use "+C+" texture units while this GPU supports only "+s.maxTextures),A+=1,C}function z(C){let M=[];return M.push(C.wrapS),M.push(C.wrapT),M.push(C.wrapR||0),M.push(C.magFilter),M.push(C.minFilter),M.push(C.anisotropy),M.push(C.internalFormat),M.push(C.format),M.push(C.type),M.push(C.generateMipmaps),M.push(C.premultiplyAlpha),M.push(C.flipY),M.push(C.unpackAlignment),M.push(C.colorSpace),M.join()}function W(C,M){let B=n.get(C);if(C.isVideoTexture&&fe(C),C.isRenderTargetTexture===!1&&C.version>0&&B.__version!==C.version){let Z=C.image;if(Z===null)console.warn("THREE.WebGLRenderer: Texture marked for update but no image data found.");else if(Z.complete===!1)console.warn("THREE.WebGLRenderer: Texture marked for update but image is incomplete");else{Ke(B,C,M);return}}t.bindTexture(i.TEXTURE_2D,B.__webglTexture,i.TEXTURE0+M)}function $(C,M){let B=n.get(C);if(C.version>0&&B.__version!==C.version){Ke(B,C,M);return}t.bindTexture(i.TEXTURE_2D_ARRAY,B.__webglTexture,i.TEXTURE0+M)}function V(C,M){let B=n.get(C);if(C.version>0&&B.__version!==C.version){Ke(B,C,M);return}t.bindTexture(i.TEXTURE_3D,B.__webglTexture,i.TEXTURE0+M)}function se(C,M){let B=n.get(C);if(C.version>0&&B.__version!==C.version){Q(B,C,M);return}t.bindTexture(i.TEXTURE_CUBE_MAP,B.__webglTexture,i.TEXTURE0+M)}let X={[qr]:i.REPEAT,[bn]:i.CLAMP_TO_EDGE,[Yr]:i.MIRRORED_REPEAT},j={[Lt]:i.NEAREST,[If]:i.NEAREST_MIPMAP_NEAREST,[ks]:i.NEAREST_MIPMAP_LINEAR,[At]:i.LINEAR,[Ur]:i.LINEAR_MIPMAP_NEAREST,[hn]:i.LINEAR_MIPMAP_LINEAR},ee={[zm]:i.NEVER,[Xm]:i.ALWAYS,[km]:i.LESS,[Vf]:i.LEQUAL,[Vm]:i.EQUAL,[Wm]:i.GEQUAL,[Hm]:i.GREATER,[Gm]:i.NOTEQUAL};function ce(C,M){if(M.type===nn&&e.has("OES_texture_float_linear")===!1&&(M.magFilter===At||M.magFilter===Ur||M.magFilter===ks||M.magFilter===hn||M.minFilter===At||M.minFilter===Ur||M.minFilter===ks||M.minFilter===hn)&&console.warn("THREE.WebGLRenderer: Unable to use linear filtering with floating point textures. OES_texture_float_linear not supported on this device."),i.texParameteri(C,i.TEXTURE_WRAP_S,X[M.wrapS]),i.texParameteri(C,i.TEXTURE_WRAP_T,X[M.wrapT]),(C===i.TEXTURE_3D||C===i.TEXTURE_2D_ARRAY)&&i.texParameteri(C,i.TEXTURE_WRAP_R,X[M.wrapR]),i.texParameteri(C,i.TEXTURE_MAG_FILTER,j[M.magFilter]),i.texParameteri(C,i.TEXTURE_MIN_FILTER,j[M.minFilter]),M.compareFunction&&(i.texParameteri(C,i.TEXTURE_COMPARE_MODE,i.COMPARE_REF_TO_TEXTURE),i.texParameteri(C,i.TEXTURE_COMPARE_FUNC,ee[M.compareFunction])),e.has("EXT_texture_filter_anisotropic")===!0){if(M.magFilter===Lt||M.minFilter!==ks&&M.minFilter!==hn||M.type===nn&&e.has("OES_texture_float_linear")===!1)return;if(M.anisotropy>1||n.get(M).__currentAnisotropy){let B=e.get("EXT_texture_filter_anisotropic");i.texParameterf(C,B.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(M.anisotropy,s.getMaxAnisotropy())),n.get(M).__currentAnisotropy=M.anisotropy}}}function Ne(C,M){let B=!1;C.__webglInit===void 0&&(C.__webglInit=!0,M.addEventListener("dispose",P));let Z=M.source,ne=u.get(Z);ne===void 0&&(ne={},u.set(Z,ne));let J=z(M);if(J!==C.__cacheKey){ne[J]===void 0&&(ne[J]={texture:i.createTexture(),usedTimes:0},a.memory.textures++,B=!0),ne[J].usedTimes++;let Ce=ne[C.__cacheKey];Ce!==void 0&&(ne[C.__cacheKey].usedTimes--,Ce.usedTimes===0&&L(M)),C.__cacheKey=J,C.__webglTexture=ne[J].texture}return B}function Ke(C,M,B){let Z=i.TEXTURE_2D;(M.isDataArrayTexture||M.isCompressedArrayTexture)&&(Z=i.TEXTURE_2D_ARRAY),M.isData3DTexture&&(Z=i.TEXTURE_3D);let ne=Ne(C,M),J=M.source;t.bindTexture(Z,C.__webglTexture,i.TEXTURE0+B);let Ce=n.get(J);if(J.version!==Ce.__version||ne===!0){t.activeTexture(i.TEXTURE0+B);let pe=nt.getPrimaries(nt.workingColorSpace),Me=M.colorSpace===cn?null:nt.getPrimaries(M.colorSpace),$e=M.colorSpace===cn||pe===Me?i.NONE:i.BROWSER_DEFAULT_WEBGL;i.pixelStorei(i.UNPACK_FLIP_Y_WEBGL,M.flipY),i.pixelStorei(i.UNPACK_PREMULTIPLY_ALPHA_WEBGL,M.premultiplyAlpha),i.pixelStorei(i.UNPACK_ALIGNMENT,M.unpackAlignment),i.pixelStorei(i.UNPACK_COLORSPACE_CONVERSION_WEBGL,$e);let oe=v(M.image,!1,s.maxTextureSize);oe=De(M,oe);let Se=r.convert(M.format,M.colorSpace),Ve=r.convert(M.type),He=x(M.internalFormat,Se,Ve,M.colorSpace,M.isVideoTexture);ce(Z,M);let Ee,je=M.mipmaps,We=M.isVideoTexture!==!0,ut=Ce.__version===void 0||ne===!0,U=J.dataReady,Ae=y(M,oe);if(M.isDepthTexture)He=_(M.format===is,M.type),ut&&(We?t.texStorage2D(i.TEXTURE_2D,1,He,oe.width,oe.height):t.texImage2D(i.TEXTURE_2D,0,He,oe.width,oe.height,0,Se,Ve,null));else if(M.isDataTexture)if(je.length>0){We&&ut&&t.texStorage2D(i.TEXTURE_2D,Ae,He,je[0].width,je[0].height);for(let Y=0,ie=je.length;Y<ie;Y++)Ee=je[Y],We?U&&t.texSubImage2D(i.TEXTURE_2D,Y,0,0,Ee.width,Ee.height,Se,Ve,Ee.data):t.texImage2D(i.TEXTURE_2D,Y,He,Ee.width,Ee.height,0,Se,Ve,Ee.data);M.generateMipmaps=!1}else We?(ut&&t.texStorage2D(i.TEXTURE_2D,Ae,He,oe.width,oe.height),U&&t.texSubImage2D(i.TEXTURE_2D,0,0,0,oe.width,oe.height,Se,Ve,oe.data)):t.texImage2D(i.TEXTURE_2D,0,He,oe.width,oe.height,0,Se,Ve,oe.data);else if(M.isCompressedTexture)if(M.isCompressedArrayTexture){We&&ut&&t.texStorage3D(i.TEXTURE_2D_ARRAY,Ae,He,je[0].width,je[0].height,oe.depth);for(let Y=0,ie=je.length;Y<ie;Y++)if(Ee=je[Y],M.format!==Pt)if(Se!==null)if(We){if(U)if(M.layerUpdates.size>0){let ve=bu(Ee.width,Ee.height,M.format,M.type);for(let ye of M.layerUpdates){let et=Ee.data.subarray(ye*ve/Ee.data.BYTES_PER_ELEMENT,(ye+1)*ve/Ee.data.BYTES_PER_ELEMENT);t.compressedTexSubImage3D(i.TEXTURE_2D_ARRAY,Y,0,0,ye,Ee.width,Ee.height,1,Se,et,0,0)}M.clearLayerUpdates()}else t.compressedTexSubImage3D(i.TEXTURE_2D_ARRAY,Y,0,0,0,Ee.width,Ee.height,oe.depth,Se,Ee.data,0,0)}else t.compressedTexImage3D(i.TEXTURE_2D_ARRAY,Y,He,Ee.width,Ee.height,oe.depth,0,Ee.data,0,0);else console.warn("THREE.WebGLRenderer: Attempt to load unsupported compressed texture format in .uploadTexture()");else We?U&&t.texSubImage3D(i.TEXTURE_2D_ARRAY,Y,0,0,0,Ee.width,Ee.height,oe.depth,Se,Ve,Ee.data):t.texImage3D(i.TEXTURE_2D_ARRAY,Y,He,Ee.width,Ee.height,oe.depth,0,Se,Ve,Ee.data)}else{We&&ut&&t.texStorage2D(i.TEXTURE_2D,Ae,He,je[0].width,je[0].height);for(let Y=0,ie=je.length;Y<ie;Y++)Ee=je[Y],M.format!==Pt?Se!==null?We?U&&t.compressedTexSubImage2D(i.TEXTURE_2D,Y,0,0,Ee.width,Ee.height,Se,Ee.data):t.compressedTexImage2D(i.TEXTURE_2D,Y,He,Ee.width,Ee.height,0,Ee.data):console.warn("THREE.WebGLRenderer: Attempt to load unsupported compressed texture format in .uploadTexture()"):We?U&&t.texSubImage2D(i.TEXTURE_2D,Y,0,0,Ee.width,Ee.height,Se,Ve,Ee.data):t.texImage2D(i.TEXTURE_2D,Y,He,Ee.width,Ee.height,0,Se,Ve,Ee.data)}else if(M.isDataArrayTexture)if(We){if(ut&&t.texStorage3D(i.TEXTURE_2D_ARRAY,Ae,He,oe.width,oe.height,oe.depth),U)if(M.layerUpdates.size>0){let Y=bu(oe.width,oe.height,M.format,M.type);for(let ie of M.layerUpdates){let ve=oe.data.subarray(ie*Y/oe.data.BYTES_PER_ELEMENT,(ie+1)*Y/oe.data.BYTES_PER_ELEMENT);t.texSubImage3D(i.TEXTURE_2D_ARRAY,0,0,0,ie,oe.width,oe.height,1,Se,Ve,ve)}M.clearLayerUpdates()}else t.texSubImage3D(i.TEXTURE_2D_ARRAY,0,0,0,0,oe.width,oe.height,oe.depth,Se,Ve,oe.data)}else t.texImage3D(i.TEXTURE_2D_ARRAY,0,He,oe.width,oe.height,oe.depth,0,Se,Ve,oe.data);else if(M.isData3DTexture)We?(ut&&t.texStorage3D(i.TEXTURE_3D,Ae,He,oe.width,oe.height,oe.depth),U&&t.texSubImage3D(i.TEXTURE_3D,0,0,0,0,oe.width,oe.height,oe.depth,Se,Ve,oe.data)):t.texImage3D(i.TEXTURE_3D,0,He,oe.width,oe.height,oe.depth,0,Se,Ve,oe.data);else if(M.isFramebufferTexture){if(ut)if(We)t.texStorage2D(i.TEXTURE_2D,Ae,He,oe.width,oe.height);else{let Y=oe.width,ie=oe.height;for(let ve=0;ve<Ae;ve++)t.texImage2D(i.TEXTURE_2D,ve,He,Y,ie,0,Se,Ve,null),Y>>=1,ie>>=1}}else if(je.length>0){if(We&&ut){let Y=xe(je[0]);t.texStorage2D(i.TEXTURE_2D,Ae,He,Y.width,Y.height)}for(let Y=0,ie=je.length;Y<ie;Y++)Ee=je[Y],We?U&&t.texSubImage2D(i.TEXTURE_2D,Y,0,0,Se,Ve,Ee):t.texImage2D(i.TEXTURE_2D,Y,He,Se,Ve,Ee);M.generateMipmaps=!1}else if(We){if(ut){let Y=xe(oe);t.texStorage2D(i.TEXTURE_2D,Ae,He,Y.width,Y.height)}U&&t.texSubImage2D(i.TEXTURE_2D,0,0,0,Se,Ve,oe)}else t.texImage2D(i.TEXTURE_2D,0,He,Se,Ve,oe);p(M)&&g(Z),Ce.__version=J.version,M.onUpdate&&M.onUpdate(M)}C.__version=M.version}function Q(C,M,B){if(M.image.length!==6)return;let Z=Ne(C,M),ne=M.source;t.bindTexture(i.TEXTURE_CUBE_MAP,C.__webglTexture,i.TEXTURE0+B);let J=n.get(ne);if(ne.version!==J.__version||Z===!0){t.activeTexture(i.TEXTURE0+B);let Ce=nt.getPrimaries(nt.workingColorSpace),pe=M.colorSpace===cn?null:nt.getPrimaries(M.colorSpace),Me=M.colorSpace===cn||Ce===pe?i.NONE:i.BROWSER_DEFAULT_WEBGL;i.pixelStorei(i.UNPACK_FLIP_Y_WEBGL,M.flipY),i.pixelStorei(i.UNPACK_PREMULTIPLY_ALPHA_WEBGL,M.premultiplyAlpha),i.pixelStorei(i.UNPACK_ALIGNMENT,M.unpackAlignment),i.pixelStorei(i.UNPACK_COLORSPACE_CONVERSION_WEBGL,Me);let $e=M.isCompressedTexture||M.image[0].isCompressedTexture,oe=M.image[0]&&M.image[0].isDataTexture,Se=[];for(let ie=0;ie<6;ie++)!$e&&!oe?Se[ie]=v(M.image[ie],!0,s.maxCubemapSize):Se[ie]=oe?M.image[ie].image:M.image[ie],Se[ie]=De(M,Se[ie]);let Ve=Se[0],He=r.convert(M.format,M.colorSpace),Ee=r.convert(M.type),je=x(M.internalFormat,He,Ee,M.colorSpace),We=M.isVideoTexture!==!0,ut=J.__version===void 0||Z===!0,U=ne.dataReady,Ae=y(M,Ve);ce(i.TEXTURE_CUBE_MAP,M);let Y;if($e){We&&ut&&t.texStorage2D(i.TEXTURE_CUBE_MAP,Ae,je,Ve.width,Ve.height);for(let ie=0;ie<6;ie++){Y=Se[ie].mipmaps;for(let ve=0;ve<Y.length;ve++){let ye=Y[ve];M.format!==Pt?He!==null?We?U&&t.compressedTexSubImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X+ie,ve,0,0,ye.width,ye.height,He,ye.data):t.compressedTexImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X+ie,ve,je,ye.width,ye.height,0,ye.data):console.warn("THREE.WebGLRenderer: Attempt to load unsupported compressed texture format in .setTextureCube()"):We?U&&t.texSubImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X+ie,ve,0,0,ye.width,ye.height,He,Ee,ye.data):t.texImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X+ie,ve,je,ye.width,ye.height,0,He,Ee,ye.data)}}}else{if(Y=M.mipmaps,We&&ut){Y.length>0&&Ae++;let ie=xe(Se[0]);t.texStorage2D(i.TEXTURE_CUBE_MAP,Ae,je,ie.width,ie.height)}for(let ie=0;ie<6;ie++)if(oe){We?U&&t.texSubImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X+ie,0,0,0,Se[ie].width,Se[ie].height,He,Ee,Se[ie].data):t.texImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X+ie,0,je,Se[ie].width,Se[ie].height,0,He,Ee,Se[ie].data);for(let ve=0;ve<Y.length;ve++){let et=Y[ve].image[ie].image;We?U&&t.texSubImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X+ie,ve+1,0,0,et.width,et.height,He,Ee,et.data):t.texImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X+ie,ve+1,je,et.width,et.height,0,He,Ee,et.data)}}else{We?U&&t.texSubImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X+ie,0,0,0,He,Ee,Se[ie]):t.texImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X+ie,0,je,He,Ee,Se[ie]);for(let ve=0;ve<Y.length;ve++){let ye=Y[ve];We?U&&t.texSubImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X+ie,ve+1,0,0,He,Ee,ye.image[ie]):t.texImage2D(i.TEXTURE_CUBE_MAP_POSITIVE_X+ie,ve+1,je,He,Ee,ye.image[ie])}}}p(M)&&g(i.TEXTURE_CUBE_MAP),J.__version=ne.version,M.onUpdate&&M.onUpdate(M)}C.__version=M.version}function re(C,M,B,Z,ne,J){let Ce=r.convert(B.format,B.colorSpace),pe=r.convert(B.type),Me=x(B.internalFormat,Ce,pe,B.colorSpace);if(!n.get(M).__hasExternalTextures){let oe=Math.max(1,M.width>>J),Se=Math.max(1,M.height>>J);ne===i.TEXTURE_3D||ne===i.TEXTURE_2D_ARRAY?t.texImage3D(ne,J,Me,oe,Se,M.depth,0,Ce,pe,null):t.texImage2D(ne,J,Me,oe,Se,0,Ce,pe,null)}t.bindFramebuffer(i.FRAMEBUFFER,C),ae(M)?o.framebufferTexture2DMultisampleEXT(i.FRAMEBUFFER,Z,ne,n.get(B).__webglTexture,0,he(M)):(ne===i.TEXTURE_2D||ne>=i.TEXTURE_CUBE_MAP_POSITIVE_X&&ne<=i.TEXTURE_CUBE_MAP_NEGATIVE_Z)&&i.framebufferTexture2D(i.FRAMEBUFFER,Z,ne,n.get(B).__webglTexture,J),t.bindFramebuffer(i.FRAMEBUFFER,null)}function be(C,M,B){if(i.bindRenderbuffer(i.RENDERBUFFER,C),M.depthBuffer){let Z=M.depthTexture,ne=Z&&Z.isDepthTexture?Z.type:null,J=_(M.stencilBuffer,ne),Ce=M.stencilBuffer?i.DEPTH_STENCIL_ATTACHMENT:i.DEPTH_ATTACHMENT,pe=he(M);ae(M)?o.renderbufferStorageMultisampleEXT(i.RENDERBUFFER,pe,J,M.width,M.height):B?i.renderbufferStorageMultisample(i.RENDERBUFFER,pe,J,M.width,M.height):i.renderbufferStorage(i.RENDERBUFFER,J,M.width,M.height),i.framebufferRenderbuffer(i.FRAMEBUFFER,Ce,i.RENDERBUFFER,C)}else{let Z=M.textures;for(let ne=0;ne<Z.length;ne++){let J=Z[ne],Ce=r.convert(J.format,J.colorSpace),pe=r.convert(J.type),Me=x(J.internalFormat,Ce,pe,J.colorSpace),$e=he(M);B&&ae(M)===!1?i.renderbufferStorageMultisample(i.RENDERBUFFER,$e,Me,M.width,M.height):ae(M)?o.renderbufferStorageMultisampleEXT(i.RENDERBUFFER,$e,Me,M.width,M.height):i.renderbufferStorage(i.RENDERBUFFER,Me,M.width,M.height)}}i.bindRenderbuffer(i.RENDERBUFFER,null)}function ge(C,M){if(M&&M.isWebGLCubeRenderTarget)throw new Error("Depth Texture with cube render targets is not supported");if(t.bindFramebuffer(i.FRAMEBUFFER,C),!(M.depthTexture&&M.depthTexture.isDepthTexture))throw new Error("renderTarget.depthTexture must be an instance of THREE.DepthTexture");(!n.get(M.depthTexture).__webglTexture||M.depthTexture.image.width!==M.width||M.depthTexture.image.height!==M.height)&&(M.depthTexture.image.width=M.width,M.depthTexture.image.height=M.height,M.depthTexture.needsUpdate=!0),W(M.depthTexture,0);let Z=n.get(M.depthTexture).__webglTexture,ne=he(M);if(M.depthTexture.format===ji)ae(M)?o.framebufferTexture2DMultisampleEXT(i.FRAMEBUFFER,i.DEPTH_ATTACHMENT,i.TEXTURE_2D,Z,0,ne):i.framebufferTexture2D(i.FRAMEBUFFER,i.DEPTH_ATTACHMENT,i.TEXTURE_2D,Z,0);else if(M.depthTexture.format===is)ae(M)?o.framebufferTexture2DMultisampleEXT(i.FRAMEBUFFER,i.DEPTH_STENCIL_ATTACHMENT,i.TEXTURE_2D,Z,0,ne):i.framebufferTexture2D(i.FRAMEBUFFER,i.DEPTH_STENCIL_ATTACHMENT,i.TEXTURE_2D,Z,0);else throw new Error("Unknown depthTexture format")}function Be(C){let M=n.get(C),B=C.isWebGLCubeRenderTarget===!0;if(M.__boundDepthTexture!==C.depthTexture){let Z=C.depthTexture;if(M.__depthDisposeCallback&&M.__depthDisposeCallback(),Z){let ne=()=>{delete M.__boundDepthTexture,delete M.__depthDisposeCallback,Z.removeEventListener("dispose",ne)};Z.addEventListener("dispose",ne),M.__depthDisposeCallback=ne}M.__boundDepthTexture=Z}if(C.depthTexture&&!M.__autoAllocateDepthBuffer){if(B)throw new Error("target.depthTexture not supported in Cube render targets");ge(M.__webglFramebuffer,C)}else if(B){M.__webglDepthbuffer=[];for(let Z=0;Z<6;Z++)if(t.bindFramebuffer(i.FRAMEBUFFER,M.__webglFramebuffer[Z]),M.__webglDepthbuffer[Z]===void 0)M.__webglDepthbuffer[Z]=i.createRenderbuffer(),be(M.__webglDepthbuffer[Z],C,!1);else{let ne=C.stencilBuffer?i.DEPTH_STENCIL_ATTACHMENT:i.DEPTH_ATTACHMENT,J=M.__webglDepthbuffer[Z];i.bindRenderbuffer(i.RENDERBUFFER,J),i.framebufferRenderbuffer(i.FRAMEBUFFER,ne,i.RENDERBUFFER,J)}}else if(t.bindFramebuffer(i.FRAMEBUFFER,M.__webglFramebuffer),M.__webglDepthbuffer===void 0)M.__webglDepthbuffer=i.createRenderbuffer(),be(M.__webglDepthbuffer,C,!1);else{let Z=C.stencilBuffer?i.DEPTH_STENCIL_ATTACHMENT:i.DEPTH_ATTACHMENT,ne=M.__webglDepthbuffer;i.bindRenderbuffer(i.RENDERBUFFER,ne),i.framebufferRenderbuffer(i.FRAMEBUFFER,Z,i.RENDERBUFFER,ne)}t.bindFramebuffer(i.FRAMEBUFFER,null)}function Fe(C,M,B){let Z=n.get(C);M!==void 0&&re(Z.__webglFramebuffer,C,C.texture,i.COLOR_ATTACHMENT0,i.TEXTURE_2D,0),B!==void 0&&Be(C)}function Ge(C){let M=C.texture,B=n.get(C),Z=n.get(M);C.addEventListener("dispose",w);let ne=C.textures,J=C.isWebGLCubeRenderTarget===!0,Ce=ne.length>1;if(Ce||(Z.__webglTexture===void 0&&(Z.__webglTexture=i.createTexture()),Z.__version=M.version,a.memory.textures++),J){B.__webglFramebuffer=[];for(let pe=0;pe<6;pe++)if(M.mipmaps&&M.mipmaps.length>0){B.__webglFramebuffer[pe]=[];for(let Me=0;Me<M.mipmaps.length;Me++)B.__webglFramebuffer[pe][Me]=i.createFramebuffer()}else B.__webglFramebuffer[pe]=i.createFramebuffer()}else{if(M.mipmaps&&M.mipmaps.length>0){B.__webglFramebuffer=[];for(let pe=0;pe<M.mipmaps.length;pe++)B.__webglFramebuffer[pe]=i.createFramebuffer()}else B.__webglFramebuffer=i.createFramebuffer();if(Ce)for(let pe=0,Me=ne.length;pe<Me;pe++){let $e=n.get(ne[pe]);$e.__webglTexture===void 0&&($e.__webglTexture=i.createTexture(),a.memory.textures++)}if(C.samples>0&&ae(C)===!1){B.__webglMultisampledFramebuffer=i.createFramebuffer(),B.__webglColorRenderbuffer=[],t.bindFramebuffer(i.FRAMEBUFFER,B.__webglMultisampledFramebuffer);for(let pe=0;pe<ne.length;pe++){let Me=ne[pe];B.__webglColorRenderbuffer[pe]=i.createRenderbuffer(),i.bindRenderbuffer(i.RENDERBUFFER,B.__webglColorRenderbuffer[pe]);let $e=r.convert(Me.format,Me.colorSpace),oe=r.convert(Me.type),Se=x(Me.internalFormat,$e,oe,Me.colorSpace,C.isXRRenderTarget===!0),Ve=he(C);i.renderbufferStorageMultisample(i.RENDERBUFFER,Ve,Se,C.width,C.height),i.framebufferRenderbuffer(i.FRAMEBUFFER,i.COLOR_ATTACHMENT0+pe,i.RENDERBUFFER,B.__webglColorRenderbuffer[pe])}i.bindRenderbuffer(i.RENDERBUFFER,null),C.depthBuffer&&(B.__webglDepthRenderbuffer=i.createRenderbuffer(),be(B.__webglDepthRenderbuffer,C,!0)),t.bindFramebuffer(i.FRAMEBUFFER,null)}}if(J){t.bindTexture(i.TEXTURE_CUBE_MAP,Z.__webglTexture),ce(i.TEXTURE_CUBE_MAP,M);for(let pe=0;pe<6;pe++)if(M.mipmaps&&M.mipmaps.length>0)for(let Me=0;Me<M.mipmaps.length;Me++)re(B.__webglFramebuffer[pe][Me],C,M,i.COLOR_ATTACHMENT0,i.TEXTURE_CUBE_MAP_POSITIVE_X+pe,Me);else re(B.__webglFramebuffer[pe],C,M,i.COLOR_ATTACHMENT0,i.TEXTURE_CUBE_MAP_POSITIVE_X+pe,0);p(M)&&g(i.TEXTURE_CUBE_MAP),t.unbindTexture()}else if(Ce){for(let pe=0,Me=ne.length;pe<Me;pe++){let $e=ne[pe],oe=n.get($e);t.bindTexture(i.TEXTURE_2D,oe.__webglTexture),ce(i.TEXTURE_2D,$e),re(B.__webglFramebuffer,C,$e,i.COLOR_ATTACHMENT0+pe,i.TEXTURE_2D,0),p($e)&&g(i.TEXTURE_2D)}t.unbindTexture()}else{let pe=i.TEXTURE_2D;if((C.isWebGL3DRenderTarget||C.isWebGLArrayRenderTarget)&&(pe=C.isWebGL3DRenderTarget?i.TEXTURE_3D:i.TEXTURE_2D_ARRAY),t.bindTexture(pe,Z.__webglTexture),ce(pe,M),M.mipmaps&&M.mipmaps.length>0)for(let Me=0;Me<M.mipmaps.length;Me++)re(B.__webglFramebuffer[Me],C,M,i.COLOR_ATTACHMENT0,pe,Me);else re(B.__webglFramebuffer,C,M,i.COLOR_ATTACHMENT0,pe,0);p(M)&&g(pe),t.unbindTexture()}C.depthBuffer&&Be(C)}function Ze(C){let M=C.textures;for(let B=0,Z=M.length;B<Z;B++){let ne=M[B];if(p(ne)){let J=C.isWebGLCubeRenderTarget?i.TEXTURE_CUBE_MAP:i.TEXTURE_2D,Ce=n.get(ne).__webglTexture;t.bindTexture(J,Ce),g(J),t.unbindTexture()}}}let te=[],I=[];function ue(C){if(C.samples>0){if(ae(C)===!1){let M=C.textures,B=C.width,Z=C.height,ne=i.COLOR_BUFFER_BIT,J=C.stencilBuffer?i.DEPTH_STENCIL_ATTACHMENT:i.DEPTH_ATTACHMENT,Ce=n.get(C),pe=M.length>1;if(pe)for(let Me=0;Me<M.length;Me++)t.bindFramebuffer(i.FRAMEBUFFER,Ce.__webglMultisampledFramebuffer),i.framebufferRenderbuffer(i.FRAMEBUFFER,i.COLOR_ATTACHMENT0+Me,i.RENDERBUFFER,null),t.bindFramebuffer(i.FRAMEBUFFER,Ce.__webglFramebuffer),i.framebufferTexture2D(i.DRAW_FRAMEBUFFER,i.COLOR_ATTACHMENT0+Me,i.TEXTURE_2D,null,0);t.bindFramebuffer(i.READ_FRAMEBUFFER,Ce.__webglMultisampledFramebuffer),t.bindFramebuffer(i.DRAW_FRAMEBUFFER,Ce.__webglFramebuffer);for(let Me=0;Me<M.length;Me++){if(C.resolveDepthBuffer&&(C.depthBuffer&&(ne|=i.DEPTH_BUFFER_BIT),C.stencilBuffer&&C.resolveStencilBuffer&&(ne|=i.STENCIL_BUFFER_BIT)),pe){i.framebufferRenderbuffer(i.READ_FRAMEBUFFER,i.COLOR_ATTACHMENT0,i.RENDERBUFFER,Ce.__webglColorRenderbuffer[Me]);let $e=n.get(M[Me]).__webglTexture;i.framebufferTexture2D(i.DRAW_FRAMEBUFFER,i.COLOR_ATTACHMENT0,i.TEXTURE_2D,$e,0)}i.blitFramebuffer(0,0,B,Z,0,0,B,Z,ne,i.NEAREST),l===!0&&(te.length=0,I.length=0,te.push(i.COLOR_ATTACHMENT0+Me),C.depthBuffer&&C.resolveDepthBuffer===!1&&(te.push(J),I.push(J),i.invalidateFramebuffer(i.DRAW_FRAMEBUFFER,I)),i.invalidateFramebuffer(i.READ_FRAMEBUFFER,te))}if(t.bindFramebuffer(i.READ_FRAMEBUFFER,null),t.bindFramebuffer(i.DRAW_FRAMEBUFFER,null),pe)for(let Me=0;Me<M.length;Me++){t.bindFramebuffer(i.FRAMEBUFFER,Ce.__webglMultisampledFramebuffer),i.framebufferRenderbuffer(i.FRAMEBUFFER,i.COLOR_ATTACHMENT0+Me,i.RENDERBUFFER,Ce.__webglColorRenderbuffer[Me]);let $e=n.get(M[Me]).__webglTexture;t.bindFramebuffer(i.FRAMEBUFFER,Ce.__webglFramebuffer),i.framebufferTexture2D(i.DRAW_FRAMEBUFFER,i.COLOR_ATTACHMENT0+Me,i.TEXTURE_2D,$e,0)}t.bindFramebuffer(i.DRAW_FRAMEBUFFER,Ce.__webglMultisampledFramebuffer)}else if(C.depthBuffer&&C.resolveDepthBuffer===!1&&l){let M=C.stencilBuffer?i.DEPTH_STENCIL_ATTACHMENT:i.DEPTH_ATTACHMENT;i.invalidateFramebuffer(i.DRAW_FRAMEBUFFER,[M])}}}function he(C){return Math.min(s.maxSamples,C.samples)}function ae(C){let M=n.get(C);return C.samples>0&&e.has("WEBGL_multisampled_render_to_texture")===!0&&M.__useRenderToTexture!==!1}function fe(C){let M=a.render.frame;h.get(C)!==M&&(h.set(C,M),C.update())}function De(C,M){let B=C.colorSpace,Z=C.format,ne=C.type;return C.isCompressedTexture===!0||C.isVideoTexture===!0||B!==Fn&&B!==cn&&(nt.getTransfer(B)===ft?(Z!==Pt||ne!==Xn)&&console.warn("THREE.WebGLTextures: sRGB encoded textures have to use RGBAFormat and UnsignedByteType."):console.error("THREE.WebGLTextures: Unsupported texture color space:",B)),M}function xe(C){return typeof HTMLImageElement<"u"&&C instanceof HTMLImageElement?(c.width=C.naturalWidth||C.width,c.height=C.naturalHeight||C.height):typeof VideoFrame<"u"&&C instanceof VideoFrame?(c.width=C.displayWidth,c.height=C.displayHeight):(c.width=C.width,c.height=C.height),c}this.allocateTextureUnit=F,this.resetTextureUnits=S,this.setTexture2D=W,this.setTexture2DArray=$,this.setTexture3D=V,this.setTextureCube=se,this.rebindTextures=Fe,this.setupRenderTarget=Ge,this.updateRenderTargetMipmap=Ze,this.updateMultisampleRenderTarget=ue,this.setupDepthRenderbuffer=Be,this.setupFrameBufferTexture=re,this.useMultisampledRTT=ae}function n0(i,e){function t(n,s=cn){let r,a=nt.getTransfer(s);if(n===Xn)return i.UNSIGNED_BYTE;if(n===Nc)return i.UNSIGNED_SHORT_4_4_4_4;if(n===Oc)return i.UNSIGNED_SHORT_5_5_5_1;if(n===Df)return i.UNSIGNED_INT_5_9_9_9_REV;if(n===Lf)return i.BYTE;if(n===Pf)return i.SHORT;if(n===qs)return i.UNSIGNED_SHORT;if(n===Uc)return i.INT;if(n===ci)return i.UNSIGNED_INT;if(n===nn)return i.FLOAT;if(n===or)return i.HALF_FLOAT;if(n===Uf)return i.ALPHA;if(n===Nf)return i.RGB;if(n===Pt)return i.RGBA;if(n===Of)return i.LUMINANCE;if(n===Ff)return i.LUMINANCE_ALPHA;if(n===ji)return i.DEPTH_COMPONENT;if(n===is)return i.DEPTH_STENCIL;if(n===Fc)return i.RED;if(n===Da)return i.RED_INTEGER;if(n===Bf)return i.RG;if(n===Bc)return i.RG_INTEGER;if(n===zc)return i.RGBA_INTEGER;if(n===Nr||n===Or||n===Fr||n===Br)if(a===ft)if(r=e.get("WEBGL_compressed_texture_s3tc_srgb"),r!==null){if(n===Nr)return r.COMPRESSED_SRGB_S3TC_DXT1_EXT;if(n===Or)return r.COMPRESSED_SRGB_ALPHA_S3TC_DXT1_EXT;if(n===Fr)return r.COMPRESSED_SRGB_ALPHA_S3TC_DXT3_EXT;if(n===Br)return r.COMPRESSED_SRGB_ALPHA_S3TC_DXT5_EXT}else return null;else if(r=e.get("WEBGL_compressed_texture_s3tc"),r!==null){if(n===Nr)return r.COMPRESSED_RGB_S3TC_DXT1_EXT;if(n===Or)return r.COMPRESSED_RGBA_S3TC_DXT1_EXT;if(n===Fr)return r.COMPRESSED_RGBA_S3TC_DXT3_EXT;if(n===Br)return r.COMPRESSED_RGBA_S3TC_DXT5_EXT}else return null;if(n===Ko||n===$o||n===jo||n===el)if(r=e.get("WEBGL_compressed_texture_pvrtc"),r!==null){if(n===Ko)return r.COMPRESSED_RGB_PVRTC_4BPPV1_IMG;if(n===$o)return r.COMPRESSED_RGB_PVRTC_2BPPV1_IMG;if(n===jo)return r.COMPRESSED_RGBA_PVRTC_4BPPV1_IMG;if(n===el)return r.COMPRESSED_RGBA_PVRTC_2BPPV1_IMG}else return null;if(n===tl||n===nl||n===il)if(r=e.get("WEBGL_compressed_texture_etc"),r!==null){if(n===tl||n===nl)return a===ft?r.COMPRESSED_SRGB8_ETC2:r.COMPRESSED_RGB8_ETC2;if(n===il)return a===ft?r.COMPRESSED_SRGB8_ALPHA8_ETC2_EAC:r.COMPRESSED_RGBA8_ETC2_EAC}else return null;if(n===sl||n===rl||n===al||n===ol||n===ll||n===cl||n===hl||n===ul||n===fl||n===dl||n===pl||n===ml||n===gl||n===vl)if(r=e.get("WEBGL_compressed_texture_astc"),r!==null){if(n===sl)return a===ft?r.COMPRESSED_SRGB8_ALPHA8_ASTC_4x4_KHR:r.COMPRESSED_RGBA_ASTC_4x4_KHR;if(n===rl)return a===ft?r.COMPRESSED_SRGB8_ALPHA8_ASTC_5x4_KHR:r.COMPRESSED_RGBA_ASTC_5x4_KHR;if(n===al)return a===ft?r.COMPRESSED_SRGB8_ALPHA8_ASTC_5x5_KHR:r.COMPRESSED_RGBA_ASTC_5x5_KHR;if(n===ol)return a===ft?r.COMPRESSED_SRGB8_ALPHA8_ASTC_6x5_KHR:r.COMPRESSED_RGBA_ASTC_6x5_KHR;if(n===ll)return a===ft?r.COMPRESSED_SRGB8_ALPHA8_ASTC_6x6_KHR:r.COMPRESSED_RGBA_ASTC_6x6_KHR;if(n===cl)return a===ft?r.COMPRESSED_SRGB8_ALPHA8_ASTC_8x5_KHR:r.COMPRESSED_RGBA_ASTC_8x5_KHR;if(n===hl)return a===ft?r.COMPRESSED_SRGB8_ALPHA8_ASTC_8x6_KHR:r.COMPRESSED_RGBA_ASTC_8x6_KHR;if(n===ul)return a===ft?r.COMPRESSED_SRGB8_ALPHA8_ASTC_8x8_KHR:r.COMPRESSED_RGBA_ASTC_8x8_KHR;if(n===fl)return a===ft?r.COMPRESSED_SRGB8_ALPHA8_ASTC_10x5_KHR:r.COMPRESSED_RGBA_ASTC_10x5_KHR;if(n===dl)return a===ft?r.COMPRESSED_SRGB8_ALPHA8_ASTC_10x6_KHR:r.COMPRESSED_RGBA_ASTC_10x6_KHR;if(n===pl)return a===ft?r.COMPRESSED_SRGB8_ALPHA8_ASTC_10x8_KHR:r.COMPRESSED_RGBA_ASTC_10x8_KHR;if(n===ml)return a===ft?r.COMPRESSED_SRGB8_ALPHA8_ASTC_10x10_KHR:r.COMPRESSED_RGBA_ASTC_10x10_KHR;if(n===gl)return a===ft?r.COMPRESSED_SRGB8_ALPHA8_ASTC_12x10_KHR:r.COMPRESSED_RGBA_ASTC_12x10_KHR;if(n===vl)return a===ft?r.COMPRESSED_SRGB8_ALPHA8_ASTC_12x12_KHR:r.COMPRESSED_RGBA_ASTC_12x12_KHR}else return null;if(n===zr||n===_l||n===xl)if(r=e.get("EXT_texture_compression_bptc"),r!==null){if(n===zr)return a===ft?r.COMPRESSED_SRGB_ALPHA_BPTC_UNORM_EXT:r.COMPRESSED_RGBA_BPTC_UNORM_EXT;if(n===_l)return r.COMPRESSED_RGB_BPTC_SIGNED_FLOAT_EXT;if(n===xl)return r.COMPRESSED_RGB_BPTC_UNSIGNED_FLOAT_EXT}else return null;if(n===zf||n===Al||n===yl||n===Ml)if(r=e.get("EXT_texture_compression_rgtc"),r!==null){if(n===zr)return r.COMPRESSED_RED_RGTC1_EXT;if(n===Al)return r.COMPRESSED_SIGNED_RED_RGTC1_EXT;if(n===yl)return r.COMPRESSED_RED_GREEN_RGTC2_EXT;if(n===Ml)return r.COMPRESSED_SIGNED_RED_GREEN_RGTC2_EXT}else return null;return n===ns?i.UNSIGNED_INT_24_8:i[n]!==void 0?i[n]:null}return{convert:t}}var Cl=class extends Tt{constructor(e=[]){super(),this.isArrayCamera=!0,this.cameras=e}},Gn=class extends st{constructor(){super(),this.isGroup=!0,this.type="Group"}},ky={type:"move"},Vr=class{constructor(){this._targetRay=null,this._grip=null,this._hand=null}getHandSpace(){return this._hand===null&&(this._hand=new Gn,this._hand.matrixAutoUpdate=!1,this._hand.visible=!1,this._hand.joints={},this._hand.inputState={pinching:!1}),this._hand}getTargetRaySpace(){return this._targetRay===null&&(this._targetRay=new Gn,this._targetRay.matrixAutoUpdate=!1,this._targetRay.visible=!1,this._targetRay.hasLinearVelocity=!1,this._targetRay.linearVelocity=new R,this._targetRay.hasAngularVelocity=!1,this._targetRay.angularVelocity=new R),this._targetRay}getGripSpace(){return this._grip===null&&(this._grip=new Gn,this._grip.matrixAutoUpdate=!1,this._grip.visible=!1,this._grip.hasLinearVelocity=!1,this._grip.linearVelocity=new R,this._grip.hasAngularVelocity=!1,this._grip.angularVelocity=new R),this._grip}dispatchEvent(e){return this._targetRay!==null&&this._targetRay.dispatchEvent(e),this._grip!==null&&this._grip.dispatchEvent(e),this._hand!==null&&this._hand.dispatchEvent(e),this}connect(e){if(e&&e.hand){let t=this._hand;if(t)for(let n of e.hand.values())this._getHandJoint(t,n)}return this.dispatchEvent({type:"connected",data:e}),this}disconnect(e){return this.dispatchEvent({type:"disconnected",data:e}),this._targetRay!==null&&(this._targetRay.visible=!1),this._grip!==null&&(this._grip.visible=!1),this._hand!==null&&(this._hand.visible=!1),this}update(e,t,n){let s=null,r=null,a=null,o=this._targetRay,l=this._grip,c=this._hand;if(e&&t.session.visibilityState!=="visible-blurred"){if(c&&e.hand){a=!0;for(let v of e.hand.values()){let p=t.getJointPose(v,n),g=this._getHandJoint(c,v);p!==null&&(g.matrix.fromArray(p.transform.matrix),g.matrix.decompose(g.position,g.rotation,g.scale),g.matrixWorldNeedsUpdate=!0,g.jointRadius=p.radius),g.visible=p!==null}let h=c.joints["index-finger-tip"],f=c.joints["thumb-tip"],u=h.position.distanceTo(f.position),d=.02,m=.005;c.inputState.pinching&&u>d+m?(c.inputState.pinching=!1,this.dispatchEvent({type:"pinchend",handedness:e.handedness,target:this})):!c.inputState.pinching&&u<=d-m&&(c.inputState.pinching=!0,this.dispatchEvent({type:"pinchstart",handedness:e.handedness,target:this}))}else l!==null&&e.gripSpace&&(r=t.getPose(e.gripSpace,n),r!==null&&(l.matrix.fromArray(r.transform.matrix),l.matrix.decompose(l.position,l.rotation,l.scale),l.matrixWorldNeedsUpdate=!0,r.linearVelocity?(l.hasLinearVelocity=!0,l.linearVelocity.copy(r.linearVelocity)):l.hasLinearVelocity=!1,r.angularVelocity?(l.hasAngularVelocity=!0,l.angularVelocity.copy(r.angularVelocity)):l.hasAngularVelocity=!1));o!==null&&(s=t.getPose(e.targetRaySpace,n),s===null&&r!==null&&(s=r),s!==null&&(o.matrix.fromArray(s.transform.matrix),o.matrix.decompose(o.position,o.rotation,o.scale),o.matrixWorldNeedsUpdate=!0,s.linearVelocity?(o.hasLinearVelocity=!0,o.linearVelocity.copy(s.linearVelocity)):o.hasLinearVelocity=!1,s.angularVelocity?(o.hasAngularVelocity=!0,o.angularVelocity.copy(s.angularVelocity)):o.hasAngularVelocity=!1,this.dispatchEvent(ky)))}return o!==null&&(o.visible=s!==null),l!==null&&(l.visible=r!==null),c!==null&&(c.visible=a!==null),this}_getHandJoint(e,t){if(e.joints[t.jointName]===void 0){let n=new Gn;n.matrixAutoUpdate=!1,n.visible=!1,e.joints[t.jointName]=n,e.add(n)}return e.joints[t.jointName]}},Vy=`
void main() {

	gl_Position = vec4( position, 1.0 );

}`,Hy=`
uniform sampler2DArray depthColor;
uniform float depthWidth;
uniform float depthHeight;

void main() {

	vec2 coord = vec2( gl_FragCoord.x / depthWidth, gl_FragCoord.y / depthHeight );

	if ( coord.x >= 1.0 ) {

		gl_FragDepth = texture( depthColor, vec3( coord.x - 1.0, coord.y, 1 ) ).r;

	} else {

		gl_FragDepth = texture( depthColor, vec3( coord.x, coord.y, 0 ) ).r;

	}

}`,Eu=class{constructor(){this.texture=null,this.mesh=null,this.depthNear=0,this.depthFar=0}init(e,t,n){if(this.texture===null){let s=new wt,r=e.properties.get(s);r.__webglTexture=t.texture,(t.depthNear!=n.depthNear||t.depthFar!=n.depthFar)&&(this.depthNear=t.depthNear,this.depthFar=t.depthFar),this.texture=s}}getMesh(e){if(this.texture!==null&&this.mesh===null){let t=e.cameras[0].viewport,n=new Wt({vertexShader:Vy,fragmentShader:Hy,uniforms:{depthColor:{value:this.texture},depthWidth:{value:t.z},depthHeight:{value:t.w}}});this.mesh=new dt(new $s(20,20),n)}return this.mesh}reset(){this.texture=null,this.mesh=null}getDepthTexture(){return this.texture}},wu=class extends En{constructor(e,t){super();let n=this,s=null,r=1,a=null,o="local-floor",l=1,c=null,h=null,f=null,u=null,d=null,m=null,v=new Eu,p=t.getContextAttributes(),g=null,x=null,_=[],y=[],P=new K,w=null,b=new Tt;b.layers.enable(1),b.viewport=new Je;let L=new Tt;L.layers.enable(2),L.viewport=new Je;let k=[b,L],A=new Cl;A.layers.enable(1),A.layers.enable(2);let S=null,F=null;this.cameraAutoUpdate=!0,this.enabled=!1,this.isPresenting=!1,this.getController=function(Q){let re=_[Q];return re===void 0&&(re=new Vr,_[Q]=re),re.getTargetRaySpace()},this.getControllerGrip=function(Q){let re=_[Q];return re===void 0&&(re=new Vr,_[Q]=re),re.getGripSpace()},this.getHand=function(Q){let re=_[Q];return re===void 0&&(re=new Vr,_[Q]=re),re.getHandSpace()};function z(Q){let re=y.indexOf(Q.inputSource);if(re===-1)return;let be=_[re];be!==void 0&&(be.update(Q.inputSource,Q.frame,c||a),be.dispatchEvent({type:Q.type,data:Q.inputSource}))}function W(){s.removeEventListener("select",z),s.removeEventListener("selectstart",z),s.removeEventListener("selectend",z),s.removeEventListener("squeeze",z),s.removeEventListener("squeezestart",z),s.removeEventListener("squeezeend",z),s.removeEventListener("end",W),s.removeEventListener("inputsourceschange",$);for(let Q=0;Q<_.length;Q++){let re=y[Q];re!==null&&(y[Q]=null,_[Q].disconnect(re))}S=null,F=null,v.reset(),e.setRenderTarget(g),d=null,u=null,f=null,s=null,x=null,Ke.stop(),n.isPresenting=!1,e.setPixelRatio(w),e.setSize(P.width,P.height,!1),n.dispatchEvent({type:"sessionend"})}this.setFramebufferScaleFactor=function(Q){r=Q,n.isPresenting===!0&&console.warn("THREE.WebXRManager: Cannot change framebuffer scale while presenting.")},this.setReferenceSpaceType=function(Q){o=Q,n.isPresenting===!0&&console.warn("THREE.WebXRManager: Cannot change reference space type while presenting.")},this.getReferenceSpace=function(){return c||a},this.setReferenceSpace=function(Q){c=Q},this.getBaseLayer=function(){return u!==null?u:d},this.getBinding=function(){return f},this.getFrame=function(){return m},this.getSession=function(){return s},this.setSession=async function(Q){if(s=Q,s!==null){if(g=e.getRenderTarget(),s.addEventListener("select",z),s.addEventListener("selectstart",z),s.addEventListener("selectend",z),s.addEventListener("squeeze",z),s.addEventListener("squeezestart",z),s.addEventListener("squeezeend",z),s.addEventListener("end",W),s.addEventListener("inputsourceschange",$),p.xrCompatible!==!0&&await t.makeXRCompatible(),w=e.getPixelRatio(),e.getSize(P),s.renderState.layers===void 0){let re={antialias:p.antialias,alpha:!0,depth:p.depth,stencil:p.stencil,framebufferScaleFactor:r};d=new XRWebGLLayer(s,t,re),s.updateRenderState({baseLayer:d}),e.setPixelRatio(1),e.setSize(d.framebufferWidth,d.framebufferHeight,!1),x=new Kt(d.framebufferWidth,d.framebufferHeight,{format:Pt,type:Xn,colorSpace:e.outputColorSpace,stencilBuffer:p.stencil})}else{let re=null,be=null,ge=null;p.depth&&(ge=p.stencil?t.DEPTH24_STENCIL8:t.DEPTH_COMPONENT24,re=p.stencil?is:ji,be=p.stencil?ns:ci);let Be={colorFormat:t.RGBA8,depthFormat:ge,scaleFactor:r};f=new XRWebGLBinding(s,t),u=f.createProjectionLayer(Be),s.updateRenderState({layers:[u]}),e.setPixelRatio(1),e.setSize(u.textureWidth,u.textureHeight,!1),x=new Kt(u.textureWidth,u.textureHeight,{format:Pt,type:Xn,depthTexture:new aa(u.textureWidth,u.textureHeight,be,void 0,void 0,void 0,void 0,void 0,void 0,re),stencilBuffer:p.stencil,colorSpace:e.outputColorSpace,samples:p.antialias?4:0,resolveDepthBuffer:u.ignoreDepthValues===!1})}x.isXRRenderTarget=!0,this.setFoveation(l),c=null,a=await s.requestReferenceSpace(o),Ke.setContext(s),Ke.start(),n.isPresenting=!0,n.dispatchEvent({type:"sessionstart"})}},this.getEnvironmentBlendMode=function(){if(s!==null)return s.environmentBlendMode},this.getDepthTexture=function(){return v.getDepthTexture()};function $(Q){for(let re=0;re<Q.removed.length;re++){let be=Q.removed[re],ge=y.indexOf(be);ge>=0&&(y[ge]=null,_[ge].disconnect(be))}for(let re=0;re<Q.added.length;re++){let be=Q.added[re],ge=y.indexOf(be);if(ge===-1){for(let Fe=0;Fe<_.length;Fe++)if(Fe>=y.length){y.push(be),ge=Fe;break}else if(y[Fe]===null){y[Fe]=be,ge=Fe;break}if(ge===-1)break}let Be=_[ge];Be&&Be.connect(be)}}let V=new R,se=new R;function X(Q,re,be){V.setFromMatrixPosition(re.matrixWorld),se.setFromMatrixPosition(be.matrixWorld);let ge=V.distanceTo(se),Be=re.projectionMatrix.elements,Fe=be.projectionMatrix.elements,Ge=Be[14]/(Be[10]-1),Ze=Be[14]/(Be[10]+1),te=(Be[9]+1)/Be[5],I=(Be[9]-1)/Be[5],ue=(Be[8]-1)/Be[0],he=(Fe[8]+1)/Fe[0],ae=Ge*ue,fe=Ge*he,De=ge/(-ue+he),xe=De*-ue;if(re.matrixWorld.decompose(Q.position,Q.quaternion,Q.scale),Q.translateX(xe),Q.translateZ(De),Q.matrixWorld.compose(Q.position,Q.quaternion,Q.scale),Q.matrixWorldInverse.copy(Q.matrixWorld).invert(),Be[10]===-1)Q.projectionMatrix.copy(re.projectionMatrix),Q.projectionMatrixInverse.copy(re.projectionMatrixInverse);else{let C=Ge+De,M=Ze+De,B=ae-xe,Z=fe+(ge-xe),ne=te*Ze/M*C,J=I*Ze/M*C;Q.projectionMatrix.makePerspective(B,Z,ne,J,C,M),Q.projectionMatrixInverse.copy(Q.projectionMatrix).invert()}}function j(Q,re){re===null?Q.matrixWorld.copy(Q.matrix):Q.matrixWorld.multiplyMatrices(re.matrixWorld,Q.matrix),Q.matrixWorldInverse.copy(Q.matrixWorld).invert()}this.updateCamera=function(Q){if(s===null)return;let re=Q.near,be=Q.far;v.texture!==null&&(v.depthNear>0&&(re=v.depthNear),v.depthFar>0&&(be=v.depthFar)),A.near=L.near=b.near=re,A.far=L.far=b.far=be,(S!==A.near||F!==A.far)&&(s.updateRenderState({depthNear:A.near,depthFar:A.far}),S=A.near,F=A.far);let ge=Q.parent,Be=A.cameras;j(A,ge);for(let Fe=0;Fe<Be.length;Fe++)j(Be[Fe],ge);Be.length===2?X(A,b,L):A.projectionMatrix.copy(b.projectionMatrix),ee(Q,A,ge)};function ee(Q,re,be){be===null?Q.matrix.copy(re.matrixWorld):(Q.matrix.copy(be.matrixWorld),Q.matrix.invert(),Q.matrix.multiply(re.matrixWorld)),Q.matrix.decompose(Q.position,Q.quaternion,Q.scale),Q.updateMatrixWorld(!0),Q.projectionMatrix.copy(re.projectionMatrix),Q.projectionMatrixInverse.copy(re.projectionMatrixInverse),Q.isPerspectiveCamera&&(Q.fov=Ys*2*Math.atan(1/Q.projectionMatrix.elements[5]),Q.zoom=1)}this.getCamera=function(){return A},this.getFoveation=function(){if(!(u===null&&d===null))return l},this.setFoveation=function(Q){l=Q,u!==null&&(u.fixedFoveation=Q),d!==null&&d.fixedFoveation!==void 0&&(d.fixedFoveation=Q)},this.hasDepthSensing=function(){return v.texture!==null},this.getDepthSensingMesh=function(){return v.getMesh(A)};let ce=null;function Ne(Q,re){if(h=re.getViewerPose(c||a),m=re,h!==null){let be=h.views;d!==null&&(e.setRenderTargetFramebuffer(x,d.framebuffer),e.setRenderTarget(x));let ge=!1;be.length!==A.cameras.length&&(A.cameras.length=0,ge=!0);for(let Fe=0;Fe<be.length;Fe++){let Ge=be[Fe],Ze=null;if(d!==null)Ze=d.getViewport(Ge);else{let I=f.getViewSubImage(u,Ge);Ze=I.viewport,Fe===0&&(e.setRenderTargetTextures(x,I.colorTexture,u.ignoreDepthValues?void 0:I.depthStencilTexture),e.setRenderTarget(x))}let te=k[Fe];te===void 0&&(te=new Tt,te.layers.enable(Fe),te.viewport=new Je,k[Fe]=te),te.matrix.fromArray(Ge.transform.matrix),te.matrix.decompose(te.position,te.quaternion,te.scale),te.projectionMatrix.fromArray(Ge.projectionMatrix),te.projectionMatrixInverse.copy(te.projectionMatrix).invert(),te.viewport.set(Ze.x,Ze.y,Ze.width,Ze.height),Fe===0&&(A.matrix.copy(te.matrix),A.matrix.decompose(A.position,A.quaternion,A.scale)),ge===!0&&A.cameras.push(te)}let Be=s.enabledFeatures;if(Be&&Be.includes("depth-sensing")){let Fe=f.getDepthInformation(be[0]);Fe&&Fe.isValid&&Fe.texture&&v.init(e,Fe,s.renderState)}}for(let be=0;be<_.length;be++){let ge=y[be],Be=_[be];ge!==null&&Be!==void 0&&Be.update(ge,re,c||a)}ce&&ce(Q,re),re.detectedPlanes&&n.dispatchEvent({type:"planesdetected",data:re}),m=null}let Ke=new Km;Ke.setAnimationLoop(Ne),this.setAnimationLoop=function(Q){ce=Q},this.dispose=function(){}}},zi=new fn,Gy=new Oe;function Wy(i,e){function t(p,g){p.matrixAutoUpdate===!0&&p.updateMatrix(),g.value.copy(p.matrix)}function n(p,g){g.color.getRGB(p.fogColor.value,Zm(i)),g.isFog?(p.fogNear.value=g.near,p.fogFar.value=g.far):g.isFogExp2&&(p.fogDensity.value=g.density)}function s(p,g,x,_,y){g.isMeshBasicMaterial||g.isMeshLambertMaterial?r(p,g):g.isMeshToonMaterial?(r(p,g),f(p,g)):g.isMeshPhongMaterial?(r(p,g),h(p,g)):g.isMeshStandardMaterial?(r(p,g),u(p,g),g.isMeshPhysicalMaterial&&d(p,g,y)):g.isMeshMatcapMaterial?(r(p,g),m(p,g)):g.isMeshDepthMaterial?r(p,g):g.isMeshDistanceMaterial?(r(p,g),v(p,g)):g.isMeshNormalMaterial?r(p,g):g.isLineBasicMaterial?(a(p,g),g.isLineDashedMaterial&&o(p,g)):g.isPointsMaterial?l(p,g,x,_):g.isSpriteMaterial?c(p,g):g.isShadowMaterial?(p.color.value.copy(g.color),p.opacity.value=g.opacity):g.isShaderMaterial&&(g.uniformsNeedUpdate=!1)}function r(p,g){p.opacity.value=g.opacity,g.color&&p.diffuse.value.copy(g.color),g.emissive&&p.emissive.value.copy(g.emissive).multiplyScalar(g.emissiveIntensity),g.map&&(p.map.value=g.map,t(g.map,p.mapTransform)),g.alphaMap&&(p.alphaMap.value=g.alphaMap,t(g.alphaMap,p.alphaMapTransform)),g.bumpMap&&(p.bumpMap.value=g.bumpMap,t(g.bumpMap,p.bumpMapTransform),p.bumpScale.value=g.bumpScale,g.side===Zt&&(p.bumpScale.value*=-1)),g.normalMap&&(p.normalMap.value=g.normalMap,t(g.normalMap,p.normalMapTransform),p.normalScale.value.copy(g.normalScale),g.side===Zt&&p.normalScale.value.negate()),g.displacementMap&&(p.displacementMap.value=g.displacementMap,t(g.displacementMap,p.displacementMapTransform),p.displacementScale.value=g.displacementScale,p.displacementBias.value=g.displacementBias),g.emissiveMap&&(p.emissiveMap.value=g.emissiveMap,t(g.emissiveMap,p.emissiveMapTransform)),g.specularMap&&(p.specularMap.value=g.specularMap,t(g.specularMap,p.specularMapTransform)),g.alphaTest>0&&(p.alphaTest.value=g.alphaTest);let x=e.get(g),_=x.envMap,y=x.envMapRotation;_&&(p.envMap.value=_,zi.copy(y),zi.x*=-1,zi.y*=-1,zi.z*=-1,_.isCubeTexture&&_.isRenderTargetTexture===!1&&(zi.y*=-1,zi.z*=-1),p.envMapRotation.value.setFromMatrix4(Gy.makeRotationFromEuler(zi)),p.flipEnvMap.value=_.isCubeTexture&&_.isRenderTargetTexture===!1?-1:1,p.reflectivity.value=g.reflectivity,p.ior.value=g.ior,p.refractionRatio.value=g.refractionRatio),g.lightMap&&(p.lightMap.value=g.lightMap,p.lightMapIntensity.value=g.lightMapIntensity,t(g.lightMap,p.lightMapTransform)),g.aoMap&&(p.aoMap.value=g.aoMap,p.aoMapIntensity.value=g.aoMapIntensity,t(g.aoMap,p.aoMapTransform))}function a(p,g){p.diffuse.value.copy(g.color),p.opacity.value=g.opacity,g.map&&(p.map.value=g.map,t(g.map,p.mapTransform))}function o(p,g){p.dashSize.value=g.dashSize,p.totalSize.value=g.dashSize+g.gapSize,p.scale.value=g.scale}function l(p,g,x,_){p.diffuse.value.copy(g.color),p.opacity.value=g.opacity,p.size.value=g.size*x,p.scale.value=_*.5,g.map&&(p.map.value=g.map,t(g.map,p.uvTransform)),g.alphaMap&&(p.alphaMap.value=g.alphaMap,t(g.alphaMap,p.alphaMapTransform)),g.alphaTest>0&&(p.alphaTest.value=g.alphaTest)}function c(p,g){p.diffuse.value.copy(g.color),p.opacity.value=g.opacity,p.rotation.value=g.rotation,g.map&&(p.map.value=g.map,t(g.map,p.mapTransform)),g.alphaMap&&(p.alphaMap.value=g.alphaMap,t(g.alphaMap,p.alphaMapTransform)),g.alphaTest>0&&(p.alphaTest.value=g.alphaTest)}function h(p,g){p.specular.value.copy(g.specular),p.shininess.value=Math.max(g.shininess,1e-4)}function f(p,g){g.gradientMap&&(p.gradientMap.value=g.gradientMap)}function u(p,g){p.metalness.value=g.metalness,g.metalnessMap&&(p.metalnessMap.value=g.metalnessMap,t(g.metalnessMap,p.metalnessMapTransform)),p.roughness.value=g.roughness,g.roughnessMap&&(p.roughnessMap.value=g.roughnessMap,t(g.roughnessMap,p.roughnessMapTransform)),g.envMap&&(p.envMapIntensity.value=g.envMapIntensity)}function d(p,g,x){p.ior.value=g.ior,g.sheen>0&&(p.sheenColor.value.copy(g.sheenColor).multiplyScalar(g.sheen),p.sheenRoughness.value=g.sheenRoughness,g.sheenColorMap&&(p.sheenColorMap.value=g.sheenColorMap,t(g.sheenColorMap,p.sheenColorMapTransform)),g.sheenRoughnessMap&&(p.sheenRoughnessMap.value=g.sheenRoughnessMap,t(g.sheenRoughnessMap,p.sheenRoughnessMapTransform))),g.clearcoat>0&&(p.clearcoat.value=g.clearcoat,p.clearcoatRoughness.value=g.clearcoatRoughness,g.clearcoatMap&&(p.clearcoatMap.value=g.clearcoatMap,t(g.clearcoatMap,p.clearcoatMapTransform)),g.clearcoatRoughnessMap&&(p.clearcoatRoughnessMap.value=g.clearcoatRoughnessMap,t(g.clearcoatRoughnessMap,p.clearcoatRoughnessMapTransform)),g.clearcoatNormalMap&&(p.clearcoatNormalMap.value=g.clearcoatNormalMap,t(g.clearcoatNormalMap,p.clearcoatNormalMapTransform),p.clearcoatNormalScale.value.copy(g.clearcoatNormalScale),g.side===Zt&&p.clearcoatNormalScale.value.negate())),g.dispersion>0&&(p.dispersion.value=g.dispersion),g.iridescence>0&&(p.iridescence.value=g.iridescence,p.iridescenceIOR.value=g.iridescenceIOR,p.iridescenceThicknessMinimum.value=g.iridescenceThicknessRange[0],p.iridescenceThicknessMaximum.value=g.iridescenceThicknessRange[1],g.iridescenceMap&&(p.iridescenceMap.value=g.iridescenceMap,t(g.iridescenceMap,p.iridescenceMapTransform)),g.iridescenceThicknessMap&&(p.iridescenceThicknessMap.value=g.iridescenceThicknessMap,t(g.iridescenceThicknessMap,p.iridescenceThicknessMapTransform))),g.transmission>0&&(p.transmission.value=g.transmission,p.transmissionSamplerMap.value=x.texture,p.transmissionSamplerSize.value.set(x.width,x.height),g.transmissionMap&&(p.transmissionMap.value=g.transmissionMap,t(g.transmissionMap,p.transmissionMapTransform)),p.thickness.value=g.thickness,g.thicknessMap&&(p.thicknessMap.value=g.thicknessMap,t(g.thicknessMap,p.thicknessMapTransform)),p.attenuationDistance.value=g.attenuationDistance,p.attenuationColor.value.copy(g.attenuationColor)),g.anisotropy>0&&(p.anisotropyVector.value.set(g.anisotropy*Math.cos(g.anisotropyRotation),g.anisotropy*Math.sin(g.anisotropyRotation)),g.anisotropyMap&&(p.anisotropyMap.value=g.anisotropyMap,t(g.anisotropyMap,p.anisotropyMapTransform))),p.specularIntensity.value=g.specularIntensity,p.specularColor.value.copy(g.specularColor),g.specularColorMap&&(p.specularColorMap.value=g.specularColorMap,t(g.specularColorMap,p.specularColorMapTransform)),g.specularIntensityMap&&(p.specularIntensityMap.value=g.specularIntensityMap,t(g.specularIntensityMap,p.specularIntensityMapTransform))}function m(p,g){g.matcap&&(p.matcap.value=g.matcap)}function v(p,g){let x=e.get(g).light;p.referencePosition.value.setFromMatrixPosition(x.matrixWorld),p.nearDistance.value=x.shadow.camera.near,p.farDistance.value=x.shadow.camera.far}return{refreshFogUniforms:n,refreshMaterialUniforms:s}}function Xy(i,e,t,n){let s={},r={},a=[],o=i.getParameter(i.MAX_UNIFORM_BUFFER_BINDINGS);function l(x,_){let y=_.program;n.uniformBlockBinding(x,y)}function c(x,_){let y=s[x.id];y===void 0&&(m(x),y=h(x),s[x.id]=y,x.addEventListener("dispose",p));let P=_.program;n.updateUBOMapping(x,P);let w=e.render.frame;r[x.id]!==w&&(u(x),r[x.id]=w)}function h(x){let _=f();x.__bindingPointIndex=_;let y=i.createBuffer(),P=x.__size,w=x.usage;return i.bindBuffer(i.UNIFORM_BUFFER,y),i.bufferData(i.UNIFORM_BUFFER,P,w),i.bindBuffer(i.UNIFORM_BUFFER,null),i.bindBufferBase(i.UNIFORM_BUFFER,_,y),y}function f(){for(let x=0;x<o;x++)if(a.indexOf(x)===-1)return a.push(x),x;return console.error("THREE.WebGLRenderer: Maximum number of simultaneously usable uniforms groups reached."),0}function u(x){let _=s[x.id],y=x.uniforms,P=x.__cache;i.bindBuffer(i.UNIFORM_BUFFER,_);for(let w=0,b=y.length;w<b;w++){let L=Array.isArray(y[w])?y[w]:[y[w]];for(let k=0,A=L.length;k<A;k++){let S=L[k];if(d(S,w,k,P)===!0){let F=S.__offset,z=Array.isArray(S.value)?S.value:[S.value],W=0;for(let $=0;$<z.length;$++){let V=z[$],se=v(V);typeof V=="number"||typeof V=="boolean"?(S.__data[0]=V,i.bufferSubData(i.UNIFORM_BUFFER,F+W,S.__data)):V.isMatrix3?(S.__data[0]=V.elements[0],S.__data[1]=V.elements[1],S.__data[2]=V.elements[2],S.__data[3]=0,S.__data[4]=V.elements[3],S.__data[5]=V.elements[4],S.__data[6]=V.elements[5],S.__data[7]=0,S.__data[8]=V.elements[6],S.__data[9]=V.elements[7],S.__data[10]=V.elements[8],S.__data[11]=0):(V.toArray(S.__data,W),W+=se.storage/Float32Array.BYTES_PER_ELEMENT)}i.bufferSubData(i.UNIFORM_BUFFER,F,S.__data)}}}i.bindBuffer(i.UNIFORM_BUFFER,null)}function d(x,_,y,P){let w=x.value,b=_+"_"+y;if(P[b]===void 0)return typeof w=="number"||typeof w=="boolean"?P[b]=w:P[b]=w.clone(),!0;{let L=P[b];if(typeof w=="number"||typeof w=="boolean"){if(L!==w)return P[b]=w,!0}else if(L.equals(w)===!1)return L.copy(w),!0}return!1}function m(x){let _=x.uniforms,y=0,P=16;for(let b=0,L=_.length;b<L;b++){let k=Array.isArray(_[b])?_[b]:[_[b]];for(let A=0,S=k.length;A<S;A++){let F=k[A],z=Array.isArray(F.value)?F.value:[F.value];for(let W=0,$=z.length;W<$;W++){let V=z[W],se=v(V),X=y%P,j=X%se.boundary,ee=X+j;y+=j,ee!==0&&P-ee<se.storage&&(y+=P-ee),F.__data=new Float32Array(se.storage/Float32Array.BYTES_PER_ELEMENT),F.__offset=y,y+=se.storage}}}let w=y%P;return w>0&&(y+=P-w),x.__size=y,x.__cache={},this}function v(x){let _={boundary:0,storage:0};return typeof x=="number"||typeof x=="boolean"?(_.boundary=4,_.storage=4):x.isVector2?(_.boundary=8,_.storage=8):x.isVector3||x.isColor?(_.boundary=16,_.storage=12):x.isVector4?(_.boundary=16,_.storage=16):x.isMatrix3?(_.boundary=48,_.storage=48):x.isMatrix4?(_.boundary=64,_.storage=64):x.isTexture?console.warn("THREE.WebGLRenderer: Texture samplers can not be part of an uniforms group."):console.warn("THREE.WebGLRenderer: Unsupported uniform value type.",x),_}function p(x){let _=x.target;_.removeEventListener("dispose",p);let y=a.indexOf(_.__bindingPointIndex);a.splice(y,1),i.deleteBuffer(s[_.id]),delete s[_.id],delete r[_.id]}function g(){for(let x in s)i.deleteBuffer(s[x]);a=[],s={},r={}}return{bind:l,update:c,dispose:g}}var ca=class{constructor(e={}){let{canvas:t=Ym(),context:n=null,depth:s=!0,stencil:r=!1,alpha:a=!1,antialias:o=!1,premultipliedAlpha:l=!0,preserveDrawingBuffer:c=!1,powerPreference:h="default",failIfMajorPerformanceCaveat:f=!1}=e;this.isWebGLRenderer=!0;let u;if(n!==null){if(typeof WebGLRenderingContext<"u"&&n instanceof WebGLRenderingContext)throw new Error("THREE.WebGLRenderer: WebGL 1 is not supported since r163.");u=n.getContextAttributes().alpha}else u=a;let d=new Uint32Array(4),m=new Int32Array(4),v=null,p=null,g=[],x=[];this.domElement=t,this.debug={checkShaderErrors:!0,onShaderError:null},this.autoClear=!0,this.autoClearColor=!0,this.autoClearDepth=!0,this.autoClearStencil=!0,this.sortObjects=!0,this.clippingPlanes=[],this.localClippingEnabled=!1,this._outputColorSpace=Sn,this.toneMapping=ai,this.toneMappingExposure=1;let _=this,y=!1,P=0,w=0,b=null,L=-1,k=null,A=new Je,S=new Je,F=null,z=new me(0),W=0,$=t.width,V=t.height,se=1,X=null,j=null,ee=new Je(0,0,$,V),ce=new Je(0,0,$,V),Ne=!1,Ke=new as,Q=!1,re=!1,be=new Oe,ge=new Oe,Be=new R,Fe=new Je,Ge={background:null,fog:null,environment:null,overrideMaterial:null,isScene:!0},Ze=!1;function te(){return b===null?se:1}let I=n;function ue(E,N){return t.getContext(E,N)}try{let E={alpha:!0,depth:s,stencil:r,antialias:o,premultipliedAlpha:l,preserveDrawingBuffer:c,powerPreference:h,failIfMajorPerformanceCaveat:f};if("setAttribute"in t&&t.setAttribute("data-engine",`three.js r${Pc}`),t.addEventListener("webglcontextlost",ie,!1),t.addEventListener("webglcontextrestored",ve,!1),t.addEventListener("webglcontextcreationerror",ye,!1),I===null){let N="webgl2";if(I=ue(N,E),I===null)throw ue(N)?new Error("Error creating WebGL context with your selected attributes."):new Error("Error creating WebGL context.")}}catch(E){throw console.error("THREE.WebGLRenderer: "+E.message),E}let he,ae,fe,De,xe,C,M,B,Z,ne,J,Ce,pe,Me,$e,oe,Se,Ve,He,Ee,je,We,ut,U;function Ae(){he=new sA(I),he.init(),We=new n0(I,he),ae=new $x(I,he,e,We),fe=new Dy(I),ae.reverseDepthBuffer&&fe.buffers.depth.setReversed(!0),De=new oA(I),xe=new Ay,C=new zy(I,he,fe,xe,ae,We,De),M=new eA(_),B=new iA(_),Z=new pv(I),ut=new Jx(I,Z),ne=new rA(I,Z,De,ut),J=new cA(I,ne,Z,De),He=new lA(I,ae,C),oe=new jx(xe),Ce=new xy(_,M,B,he,ae,ut,oe),pe=new Wy(_,xe),Me=new My,$e=new Cy(he),Ve=new Zx(_,M,B,fe,J,u,l),Se=new Ly(_,J,ae),U=new Xy(I,De,ae,fe),Ee=new Kx(I,he,De),je=new aA(I,he,De),De.programs=Ce.programs,_.capabilities=ae,_.extensions=he,_.properties=xe,_.renderLists=Me,_.shadowMap=Se,_.state=fe,_.info=De}Ae();let Y=new wu(_,I);this.xr=Y,this.getContext=function(){return I},this.getContextAttributes=function(){return I.getContextAttributes()},this.forceContextLoss=function(){let E=he.get("WEBGL_lose_context");E&&E.loseContext()},this.forceContextRestore=function(){let E=he.get("WEBGL_lose_context");E&&E.restoreContext()},this.getPixelRatio=function(){return se},this.setPixelRatio=function(E){E!==void 0&&(se=E,this.setSize($,V,!1))},this.getSize=function(E){return E.set($,V)},this.setSize=function(E,N,H=!0){if(Y.isPresenting){console.warn("THREE.WebGLRenderer: Can't change size while VR device is presenting.");return}$=E,V=N,t.width=Math.floor(E*se),t.height=Math.floor(N*se),H===!0&&(t.style.width=E+"px",t.style.height=N+"px"),this.setViewport(0,0,E,N)},this.getDrawingBufferSize=function(E){return E.set($*se,V*se).floor()},this.setDrawingBufferSize=function(E,N,H){$=E,V=N,se=H,t.width=Math.floor(E*H),t.height=Math.floor(N*H),this.setViewport(0,0,E,N)},this.getCurrentViewport=function(E){return E.copy(A)},this.getViewport=function(E){return E.copy(ee)},this.setViewport=function(E,N,H,G){E.isVector4?ee.set(E.x,E.y,E.z,E.w):ee.set(E,N,H,G),fe.viewport(A.copy(ee).multiplyScalar(se).round())},this.getScissor=function(E){return E.copy(ce)},this.setScissor=function(E,N,H,G){E.isVector4?ce.set(E.x,E.y,E.z,E.w):ce.set(E,N,H,G),fe.scissor(S.copy(ce).multiplyScalar(se).round())},this.getScissorTest=function(){return Ne},this.setScissorTest=function(E){fe.setScissorTest(Ne=E)},this.setOpaqueSort=function(E){X=E},this.setTransparentSort=function(E){j=E},this.getClearColor=function(E){return E.copy(Ve.getClearColor())},this.setClearColor=function(){Ve.setClearColor.apply(Ve,arguments)},this.getClearAlpha=function(){return Ve.getClearAlpha()},this.setClearAlpha=function(){Ve.setClearAlpha.apply(Ve,arguments)},this.clear=function(E=!0,N=!0,H=!0){let G=0;if(E){let O=!1;if(b!==null){let le=b.texture.format;O=le===zc||le===Bc||le===Da}if(O){let le=b.texture.type,_e=le===Xn||le===ci||le===qs||le===ns||le===Nc||le===Oc,Te=Ve.getClearColor(),Re=Ve.getClearAlpha(),ze=Te.r,ke=Te.g,Pe=Te.b;_e?(d[0]=ze,d[1]=ke,d[2]=Pe,d[3]=Re,I.clearBufferuiv(I.COLOR,0,d)):(m[0]=ze,m[1]=ke,m[2]=Pe,m[3]=Re,I.clearBufferiv(I.COLOR,0,m))}else G|=I.COLOR_BUFFER_BIT}N&&(G|=I.DEPTH_BUFFER_BIT,I.clearDepth(this.capabilities.reverseDepthBuffer?0:1)),H&&(G|=I.STENCIL_BUFFER_BIT,this.state.buffers.stencil.setMask(4294967295)),I.clear(G)},this.clearColor=function(){this.clear(!0,!1,!1)},this.clearDepth=function(){this.clear(!1,!0,!1)},this.clearStencil=function(){this.clear(!1,!1,!0)},this.dispose=function(){t.removeEventListener("webglcontextlost",ie,!1),t.removeEventListener("webglcontextrestored",ve,!1),t.removeEventListener("webglcontextcreationerror",ye,!1),Me.dispose(),$e.dispose(),xe.dispose(),M.dispose(),B.dispose(),J.dispose(),ut.dispose(),U.dispose(),Ce.dispose(),Y.dispose(),Y.removeEventListener("sessionstart",jf),Y.removeEventListener("sessionend",ed),Pi.stop()};function ie(E){E.preventDefault(),console.log("THREE.WebGLRenderer: Context Lost."),y=!0}function ve(){console.log("THREE.WebGLRenderer: Context Restored."),y=!1;let E=De.autoReset,N=Se.enabled,H=Se.autoUpdate,G=Se.needsUpdate,O=Se.type;Ae(),De.autoReset=E,Se.enabled=N,Se.autoUpdate=H,Se.needsUpdate=G,Se.type=O}function ye(E){console.error("THREE.WebGLRenderer: A WebGL context could not be created. Reason: ",E.statusMessage)}function et(E){let N=E.target;N.removeEventListener("dispose",et),St(N)}function St(E){$t(E),xe.remove(E)}function $t(E){let N=xe.get(E).programs;N!==void 0&&(N.forEach(function(H){Ce.releaseProgram(H)}),E.isShaderMaterial&&Ce.releaseShaderCache(E))}this.renderBufferDirect=function(E,N,H,G,O,le){N===null&&(N=Ge);let _e=O.isMesh&&O.matrixWorld.determinant()<0,Te=x0(E,N,H,G,O);fe.setMaterial(G,_e);let Re=H.index,ze=1;if(G.wireframe===!0){if(Re=ne.getWireframeAttribute(H),Re===void 0)return;ze=2}let ke=H.drawRange,Pe=H.attributes.position,lt=ke.start*ze,pt=(ke.start+ke.count)*ze;le!==null&&(lt=Math.max(lt,le.start*ze),pt=Math.min(pt,(le.start+le.count)*ze)),Re!==null?(lt=Math.max(lt,0),pt=Math.min(pt,Re.count)):Pe!=null&&(lt=Math.max(lt,0),pt=Math.min(pt,Pe.count));let vt=pt-lt;if(vt<0||vt===1/0)return;ut.setup(O,G,Te,H,Re);let sn,rt=Ee;if(Re!==null&&(sn=Z.get(Re),rt=je,rt.setIndex(sn)),O.isMesh)G.wireframe===!0?(fe.setLineWidth(G.wireframeLinewidth*te()),rt.setMode(I.LINES)):rt.setMode(I.TRIANGLES);else if(O.isLine){let Ue=G.linewidth;Ue===void 0&&(Ue=1),fe.setLineWidth(Ue*te()),O.isLineSegments?rt.setMode(I.LINES):O.isLineLoop?rt.setMode(I.LINE_LOOP):rt.setMode(I.LINE_STRIP)}else O.isPoints?rt.setMode(I.POINTS):O.isSprite&&rt.setMode(I.TRIANGLES);if(O.isBatchedMesh)if(O._multiDrawInstances!==null)rt.renderMultiDrawInstances(O._multiDrawStarts,O._multiDrawCounts,O._multiDrawCount,O._multiDrawInstances);else if(he.get("WEBGL_multi_draw"))rt.renderMultiDraw(O._multiDrawStarts,O._multiDrawCounts,O._multiDrawCount);else{let Ue=O._multiDrawStarts,Nt=O._multiDrawCounts,at=O._multiDrawCount,Tn=Re?Z.get(Re).bytesPerElement:1,vs=xe.get(G).currentProgram.getUniforms();for(let rn=0;rn<at;rn++)vs.setValue(I,"_gl_DrawID",rn),rt.render(Ue[rn]/Tn,Nt[rn])}else if(O.isInstancedMesh)rt.renderInstances(lt,vt,O.count);else if(H.isInstancedBufferGeometry){let Ue=H._maxInstanceCount!==void 0?H._maxInstanceCount:1/0,Nt=Math.min(H.instanceCount,Ue);rt.renderInstances(lt,vt,Nt)}else rt.render(lt,vt)};function it(E,N,H){E.transparent===!0&&E.side===kn&&E.forceSinglePass===!1?(E.side=Zt,E.needsUpdate=!0,za(E,N,H),E.side=oi,E.needsUpdate=!0,za(E,N,H),E.side=kn):za(E,N,H)}this.compile=function(E,N,H=null){H===null&&(H=E),p=$e.get(H),p.init(N),x.push(p),H.traverseVisible(function(O){O.isLight&&O.layers.test(N.layers)&&(p.pushLight(O),O.castShadow&&p.pushShadow(O))}),E!==H&&E.traverseVisible(function(O){O.isLight&&O.layers.test(N.layers)&&(p.pushLight(O),O.castShadow&&p.pushShadow(O))}),p.setupLights();let G=new Set;return E.traverse(function(O){if(!(O.isMesh||O.isPoints||O.isLine||O.isSprite))return;let le=O.material;if(le)if(Array.isArray(le))for(let _e=0;_e<le.length;_e++){let Te=le[_e];it(Te,H,O),G.add(Te)}else it(le,H,O),G.add(le)}),x.pop(),p=null,G},this.compileAsync=function(E,N,H=null){let G=this.compile(E,N,H);return new Promise(O=>{function le(){if(G.forEach(function(_e){xe.get(_e).currentProgram.isReady()&&G.delete(_e)}),G.size===0){O(E);return}setTimeout(le,10)}he.get("KHR_parallel_shader_compile")!==null?le():setTimeout(le,10)})};let jt=null;function Qn(E){jt&&jt(E)}function jf(){Pi.stop()}function ed(){Pi.start()}let Pi=new Km;Pi.setAnimationLoop(Qn),typeof self<"u"&&Pi.setContext(self),this.setAnimationLoop=function(E){jt=E,Y.setAnimationLoop(E),E===null?Pi.stop():Pi.start()},Y.addEventListener("sessionstart",jf),Y.addEventListener("sessionend",ed),this.render=function(E,N){if(N!==void 0&&N.isCamera!==!0){console.error("THREE.WebGLRenderer.render: camera is not an instance of THREE.Camera.");return}if(y===!0)return;if(E.matrixWorldAutoUpdate===!0&&E.updateMatrixWorld(),N.parent===null&&N.matrixWorldAutoUpdate===!0&&N.updateMatrixWorld(),Y.enabled===!0&&Y.isPresenting===!0&&(Y.cameraAutoUpdate===!0&&Y.updateCamera(N),N=Y.getCamera()),E.isScene===!0&&E.onBeforeRender(_,E,N,b),p=$e.get(E,x.length),p.init(N),x.push(p),ge.multiplyMatrices(N.projectionMatrix,N.matrixWorldInverse),Ke.setFromProjectionMatrix(ge),re=this.localClippingEnabled,Q=oe.init(this.clippingPlanes,re),v=Me.get(E,g.length),v.init(),g.push(v),Y.enabled===!0&&Y.isPresenting===!0){let le=_.xr.getDepthSensingMesh();le!==null&&Kc(le,N,-1/0,_.sortObjects)}Kc(E,N,0,_.sortObjects),v.finish(),_.sortObjects===!0&&v.sort(X,j),Ze=Y.enabled===!1||Y.isPresenting===!1||Y.hasDepthSensing()===!1,Ze&&Ve.addToRenderList(v,E),this.info.render.frame++,Q===!0&&oe.beginShadows();let H=p.state.shadowsArray;Se.render(H,E,N),Q===!0&&oe.endShadows(),this.info.autoReset===!0&&this.info.reset();let G=v.opaque,O=v.transmissive;if(p.setupLights(),N.isArrayCamera){let le=N.cameras;if(O.length>0)for(let _e=0,Te=le.length;_e<Te;_e++){let Re=le[_e];nd(G,O,E,Re)}Ze&&Ve.render(E);for(let _e=0,Te=le.length;_e<Te;_e++){let Re=le[_e];td(v,E,Re,Re.viewport)}}else O.length>0&&nd(G,O,E,N),Ze&&Ve.render(E),td(v,E,N);b!==null&&(C.updateMultisampleRenderTarget(b),C.updateRenderTargetMipmap(b)),E.isScene===!0&&E.onAfterRender(_,E,N),ut.resetDefaultState(),L=-1,k=null,x.pop(),x.length>0?(p=x[x.length-1],Q===!0&&oe.setGlobalState(_.clippingPlanes,p.state.camera)):p=null,g.pop(),g.length>0?v=g[g.length-1]:v=null};function Kc(E,N,H,G){if(E.visible===!1)return;if(E.layers.test(N.layers)){if(E.isGroup)H=E.renderOrder;else if(E.isLOD)E.autoUpdate===!0&&E.update(N);else if(E.isLight)p.pushLight(E),E.castShadow&&p.pushShadow(E);else if(E.isSprite){if(!E.frustumCulled||Ke.intersectsSprite(E)){G&&Fe.setFromMatrixPosition(E.matrixWorld).applyMatrix4(ge);let _e=J.update(E),Te=E.material;Te.visible&&v.push(E,_e,Te,H,Fe.z,null)}}else if((E.isMesh||E.isLine||E.isPoints)&&(!E.frustumCulled||Ke.intersectsObject(E))){let _e=J.update(E),Te=E.material;if(G&&(E.boundingSphere!==void 0?(E.boundingSphere===null&&E.computeBoundingSphere(),Fe.copy(E.boundingSphere.center)):(_e.boundingSphere===null&&_e.computeBoundingSphere(),Fe.copy(_e.boundingSphere.center)),Fe.applyMatrix4(E.matrixWorld).applyMatrix4(ge)),Array.isArray(Te)){let Re=_e.groups;for(let ze=0,ke=Re.length;ze<ke;ze++){let Pe=Re[ze],lt=Te[Pe.materialIndex];lt&&lt.visible&&v.push(E,_e,lt,H,Fe.z,Pe)}}else Te.visible&&v.push(E,_e,Te,H,Fe.z,null)}}let le=E.children;for(let _e=0,Te=le.length;_e<Te;_e++)Kc(le[_e],N,H,G)}function td(E,N,H,G){let O=E.opaque,le=E.transmissive,_e=E.transparent;p.setupLightsView(H),Q===!0&&oe.setGlobalState(_.clippingPlanes,H),G&&fe.viewport(A.copy(G)),O.length>0&&Ba(O,N,H),le.length>0&&Ba(le,N,H),_e.length>0&&Ba(_e,N,H),fe.buffers.depth.setTest(!0),fe.buffers.depth.setMask(!0),fe.buffers.color.setMask(!0),fe.setPolygonOffset(!1)}function nd(E,N,H,G){if((H.isScene===!0?H.overrideMaterial:null)!==null)return;p.state.transmissionRenderTarget[G.id]===void 0&&(p.state.transmissionRenderTarget[G.id]=new Kt(1,1,{generateMipmaps:!0,type:he.has("EXT_color_buffer_half_float")||he.has("EXT_color_buffer_float")?or:Xn,minFilter:hn,samples:4,stencilBuffer:r,resolveDepthBuffer:!1,resolveStencilBuffer:!1,colorSpace:nt.workingColorSpace}));let le=p.state.transmissionRenderTarget[G.id],_e=G.viewport||A;le.setSize(_e.z,_e.w);let Te=_.getRenderTarget();_.setRenderTarget(le),_.getClearColor(z),W=_.getClearAlpha(),W<1&&_.setClearColor(16777215,.5),_.clear(),Ze&&Ve.render(H);let Re=_.toneMapping;_.toneMapping=ai;let ze=G.viewport;if(G.viewport!==void 0&&(G.viewport=void 0),p.setupLightsView(G),Q===!0&&oe.setGlobalState(_.clippingPlanes,G),Ba(E,H,G),C.updateMultisampleRenderTarget(le),C.updateRenderTargetMipmap(le),he.has("WEBGL_multisampled_render_to_texture")===!1){let ke=!1;for(let Pe=0,lt=N.length;Pe<lt;Pe++){let pt=N[Pe],vt=pt.object,sn=pt.geometry,rt=pt.material,Ue=pt.group;if(rt.side===kn&&vt.layers.test(G.layers)){let Nt=rt.side;rt.side=Zt,rt.needsUpdate=!0,id(vt,H,G,sn,rt,Ue),rt.side=Nt,rt.needsUpdate=!0,ke=!0}}ke===!0&&(C.updateMultisampleRenderTarget(le),C.updateRenderTargetMipmap(le))}_.setRenderTarget(Te),_.setClearColor(z,W),ze!==void 0&&(G.viewport=ze),_.toneMapping=Re}function Ba(E,N,H){let G=N.isScene===!0?N.overrideMaterial:null;for(let O=0,le=E.length;O<le;O++){let _e=E[O],Te=_e.object,Re=_e.geometry,ze=G===null?_e.material:G,ke=_e.group;Te.layers.test(H.layers)&&id(Te,N,H,Re,ze,ke)}}function id(E,N,H,G,O,le){E.onBeforeRender(_,N,H,G,O,le),E.modelViewMatrix.multiplyMatrices(H.matrixWorldInverse,E.matrixWorld),E.normalMatrix.getNormalMatrix(E.modelViewMatrix),O.onBeforeRender(_,N,H,G,E,le),O.transparent===!0&&O.side===kn&&O.forceSinglePass===!1?(O.side=Zt,O.needsUpdate=!0,_.renderBufferDirect(H,N,G,O,E,le),O.side=oi,O.needsUpdate=!0,_.renderBufferDirect(H,N,G,O,E,le),O.side=kn):_.renderBufferDirect(H,N,G,O,E,le),E.onAfterRender(_,N,H,G,O,le)}function za(E,N,H){N.isScene!==!0&&(N=Ge);let G=xe.get(E),O=p.state.lights,le=p.state.shadowsArray,_e=O.state.version,Te=Ce.getParameters(E,O.state,le,N,H),Re=Ce.getProgramCacheKey(Te),ze=G.programs;G.environment=E.isMeshStandardMaterial?N.environment:null,G.fog=N.fog,G.envMap=(E.isMeshStandardMaterial?B:M).get(E.envMap||G.environment),G.envMapRotation=G.environment!==null&&E.envMap===null?N.environmentRotation:E.envMapRotation,ze===void 0&&(E.addEventListener("dispose",et),ze=new Map,G.programs=ze);let ke=ze.get(Re);if(ke!==void 0){if(G.currentProgram===ke&&G.lightsStateVersion===_e)return rd(E,Te),ke}else Te.uniforms=Ce.getUniforms(E),E.onBeforeCompile(Te,_),ke=Ce.acquireProgram(Te,Re),ze.set(Re,ke),G.uniforms=Te.uniforms;let Pe=G.uniforms;return(!E.isShaderMaterial&&!E.isRawShaderMaterial||E.clipping===!0)&&(Pe.clippingPlanes=oe.uniform),rd(E,Te),G.needsLights=y0(E),G.lightsStateVersion=_e,G.needsLights&&(Pe.ambientLightColor.value=O.state.ambient,Pe.lightProbe.value=O.state.probe,Pe.directionalLights.value=O.state.directional,Pe.directionalLightShadows.value=O.state.directionalShadow,Pe.spotLights.value=O.state.spot,Pe.spotLightShadows.value=O.state.spotShadow,Pe.rectAreaLights.value=O.state.rectArea,Pe.ltc_1.value=O.state.rectAreaLTC1,Pe.ltc_2.value=O.state.rectAreaLTC2,Pe.pointLights.value=O.state.point,Pe.pointLightShadows.value=O.state.pointShadow,Pe.hemisphereLights.value=O.state.hemi,Pe.directionalShadowMap.value=O.state.directionalShadowMap,Pe.directionalShadowMatrix.value=O.state.directionalShadowMatrix,Pe.spotShadowMap.value=O.state.spotShadowMap,Pe.spotLightMatrix.value=O.state.spotLightMatrix,Pe.spotLightMap.value=O.state.spotLightMap,Pe.pointShadowMap.value=O.state.pointShadowMap,Pe.pointShadowMatrix.value=O.state.pointShadowMatrix),G.currentProgram=ke,G.uniformsList=null,ke}function sd(E){if(E.uniformsList===null){let N=E.currentProgram.getUniforms();E.uniformsList=Xs.seqWithValue(N.seq,E.uniforms)}return E.uniformsList}function rd(E,N){let H=xe.get(E);H.outputColorSpace=N.outputColorSpace,H.batching=N.batching,H.batchingColor=N.batchingColor,H.instancing=N.instancing,H.instancingColor=N.instancingColor,H.instancingMorph=N.instancingMorph,H.skinning=N.skinning,H.morphTargets=N.morphTargets,H.morphNormals=N.morphNormals,H.morphColors=N.morphColors,H.morphTargetsCount=N.morphTargetsCount,H.numClippingPlanes=N.numClippingPlanes,H.numIntersection=N.numClipIntersection,H.vertexAlphas=N.vertexAlphas,H.vertexTangents=N.vertexTangents,H.toneMapping=N.toneMapping}function x0(E,N,H,G,O){N.isScene!==!0&&(N=Ge),C.resetTextureUnits();let le=N.fog,_e=G.isMeshStandardMaterial?N.environment:null,Te=b===null?_.outputColorSpace:b.isXRRenderTarget===!0?b.texture.colorSpace:Fn,Re=(G.isMeshStandardMaterial?B:M).get(G.envMap||_e),ze=G.vertexColors===!0&&!!H.attributes.color&&H.attributes.color.itemSize===4,ke=!!H.attributes.tangent&&(!!G.normalMap||G.anisotropy>0),Pe=!!H.morphAttributes.position,lt=!!H.morphAttributes.normal,pt=!!H.morphAttributes.color,vt=ai;G.toneMapped&&(b===null||b.isXRRenderTarget===!0)&&(vt=_.toneMapping);let sn=H.morphAttributes.position||H.morphAttributes.normal||H.morphAttributes.color,rt=sn!==void 0?sn.length:0,Ue=xe.get(G),Nt=p.state.lights;if(Q===!0&&(re===!0||E!==k)){let gn=E===k&&G.id===L;oe.setState(G,E,gn)}let at=!1;G.version===Ue.__version?(Ue.needsLights&&Ue.lightsStateVersion!==Nt.state.version||Ue.outputColorSpace!==Te||O.isBatchedMesh&&Ue.batching===!1||!O.isBatchedMesh&&Ue.batching===!0||O.isBatchedMesh&&Ue.batchingColor===!0&&O.colorTexture===null||O.isBatchedMesh&&Ue.batchingColor===!1&&O.colorTexture!==null||O.isInstancedMesh&&Ue.instancing===!1||!O.isInstancedMesh&&Ue.instancing===!0||O.isSkinnedMesh&&Ue.skinning===!1||!O.isSkinnedMesh&&Ue.skinning===!0||O.isInstancedMesh&&Ue.instancingColor===!0&&O.instanceColor===null||O.isInstancedMesh&&Ue.instancingColor===!1&&O.instanceColor!==null||O.isInstancedMesh&&Ue.instancingMorph===!0&&O.morphTexture===null||O.isInstancedMesh&&Ue.instancingMorph===!1&&O.morphTexture!==null||Ue.envMap!==Re||G.fog===!0&&Ue.fog!==le||Ue.numClippingPlanes!==void 0&&(Ue.numClippingPlanes!==oe.numPlanes||Ue.numIntersection!==oe.numIntersection)||Ue.vertexAlphas!==ze||Ue.vertexTangents!==ke||Ue.morphTargets!==Pe||Ue.morphNormals!==lt||Ue.morphColors!==pt||Ue.toneMapping!==vt||Ue.morphTargetsCount!==rt)&&(at=!0):(at=!0,Ue.__version=G.version);let Tn=Ue.currentProgram;at===!0&&(Tn=za(G,N,O));let vs=!1,rn=!1,$c=!1,yt=Tn.getUniforms(),fi=Ue.uniforms;if(fe.useProgram(Tn.program)&&(vs=!0,rn=!0,$c=!0),G.id!==L&&(L=G.id,rn=!0),vs||k!==E){ae.reverseDepthBuffer?(be.copy(E.projectionMatrix),qg(be),Yg(be),yt.setValue(I,"projectionMatrix",be)):yt.setValue(I,"projectionMatrix",E.projectionMatrix),yt.setValue(I,"viewMatrix",E.matrixWorldInverse);let gn=yt.map.cameraPosition;gn!==void 0&&gn.setValue(I,Be.setFromMatrixPosition(E.matrixWorld)),ae.logarithmicDepthBuffer&&yt.setValue(I,"logDepthBufFC",2/(Math.log(E.far+1)/Math.LN2)),(G.isMeshPhongMaterial||G.isMeshToonMaterial||G.isMeshLambertMaterial||G.isMeshBasicMaterial||G.isMeshStandardMaterial||G.isShaderMaterial)&&yt.setValue(I,"isOrthographic",E.isOrthographicCamera===!0),k!==E&&(k=E,rn=!0,$c=!0)}if(O.isSkinnedMesh){yt.setOptional(I,O,"bindMatrix"),yt.setOptional(I,O,"bindMatrixInverse");let gn=O.skeleton;gn&&(gn.boneTexture===null&&gn.computeBoneTexture(),yt.setValue(I,"boneTexture",gn.boneTexture,C))}O.isBatchedMesh&&(yt.setOptional(I,O,"batchingTexture"),yt.setValue(I,"batchingTexture",O._matricesTexture,C),yt.setOptional(I,O,"batchingIdTexture"),yt.setValue(I,"batchingIdTexture",O._indirectTexture,C),yt.setOptional(I,O,"batchingColorTexture"),O._colorsTexture!==null&&yt.setValue(I,"batchingColorTexture",O._colorsTexture,C));let jc=H.morphAttributes;if((jc.position!==void 0||jc.normal!==void 0||jc.color!==void 0)&&He.update(O,H,Tn),(rn||Ue.receiveShadow!==O.receiveShadow)&&(Ue.receiveShadow=O.receiveShadow,yt.setValue(I,"receiveShadow",O.receiveShadow)),G.isMeshGouraudMaterial&&G.envMap!==null&&(fi.envMap.value=Re,fi.flipEnvMap.value=Re.isCubeTexture&&Re.isRenderTargetTexture===!1?-1:1),G.isMeshStandardMaterial&&G.envMap===null&&N.environment!==null&&(fi.envMapIntensity.value=N.environmentIntensity),rn&&(yt.setValue(I,"toneMappingExposure",_.toneMappingExposure),Ue.needsLights&&A0(fi,$c),le&&G.fog===!0&&pe.refreshFogUniforms(fi,le),pe.refreshMaterialUniforms(fi,G,se,V,p.state.transmissionRenderTarget[E.id]),Xs.upload(I,sd(Ue),fi,C)),G.isShaderMaterial&&G.uniformsNeedUpdate===!0&&(Xs.upload(I,sd(Ue),fi,C),G.uniformsNeedUpdate=!1),G.isSpriteMaterial&&yt.setValue(I,"center",O.center),yt.setValue(I,"modelViewMatrix",O.modelViewMatrix),yt.setValue(I,"normalMatrix",O.normalMatrix),yt.setValue(I,"modelMatrix",O.matrixWorld),G.isShaderMaterial||G.isRawShaderMaterial){let gn=G.uniformsGroups;for(let eh=0,M0=gn.length;eh<M0;eh++){let ad=gn[eh];U.update(ad,Tn),U.bind(ad,Tn)}}return Tn}function A0(E,N){E.ambientLightColor.needsUpdate=N,E.lightProbe.needsUpdate=N,E.directionalLights.needsUpdate=N,E.directionalLightShadows.needsUpdate=N,E.pointLights.needsUpdate=N,E.pointLightShadows.needsUpdate=N,E.spotLights.needsUpdate=N,E.spotLightShadows.needsUpdate=N,E.rectAreaLights.needsUpdate=N,E.hemisphereLights.needsUpdate=N}function y0(E){return E.isMeshLambertMaterial||E.isMeshToonMaterial||E.isMeshPhongMaterial||E.isMeshStandardMaterial||E.isShadowMaterial||E.isShaderMaterial&&E.lights===!0}this.getActiveCubeFace=function(){return P},this.getActiveMipmapLevel=function(){return w},this.getRenderTarget=function(){return b},this.setRenderTargetTextures=function(E,N,H){xe.get(E.texture).__webglTexture=N,xe.get(E.depthTexture).__webglTexture=H;let G=xe.get(E);G.__hasExternalTextures=!0,G.__autoAllocateDepthBuffer=H===void 0,G.__autoAllocateDepthBuffer||he.has("WEBGL_multisampled_render_to_texture")===!0&&(console.warn("THREE.WebGLRenderer: Render-to-texture extension was disabled because an external texture was provided"),G.__useRenderToTexture=!1)},this.setRenderTargetFramebuffer=function(E,N){let H=xe.get(E);H.__webglFramebuffer=N,H.__useDefaultFramebuffer=N===void 0},this.setRenderTarget=function(E,N=0,H=0){b=E,P=N,w=H;let G=!0,O=null,le=!1,_e=!1;if(E){let Re=xe.get(E);if(Re.__useDefaultFramebuffer!==void 0)fe.bindFramebuffer(I.FRAMEBUFFER,null),G=!1;else if(Re.__webglFramebuffer===void 0)C.setupRenderTarget(E);else if(Re.__hasExternalTextures)C.rebindTextures(E,xe.get(E.texture).__webglTexture,xe.get(E.depthTexture).__webglTexture);else if(E.depthBuffer){let Pe=E.depthTexture;if(Re.__boundDepthTexture!==Pe){if(Pe!==null&&xe.has(Pe)&&(E.width!==Pe.image.width||E.height!==Pe.image.height))throw new Error("WebGLRenderTarget: Attached DepthTexture is initialized to the incorrect size.");C.setupDepthRenderbuffer(E)}}let ze=E.texture;(ze.isData3DTexture||ze.isDataArrayTexture||ze.isCompressedArrayTexture)&&(_e=!0);let ke=xe.get(E).__webglFramebuffer;E.isWebGLCubeRenderTarget?(Array.isArray(ke[N])?O=ke[N][H]:O=ke[N],le=!0):E.samples>0&&C.useMultisampledRTT(E)===!1?O=xe.get(E).__webglMultisampledFramebuffer:Array.isArray(ke)?O=ke[H]:O=ke,A.copy(E.viewport),S.copy(E.scissor),F=E.scissorTest}else A.copy(ee).multiplyScalar(se).floor(),S.copy(ce).multiplyScalar(se).floor(),F=Ne;if(fe.bindFramebuffer(I.FRAMEBUFFER,O)&&G&&fe.drawBuffers(E,O),fe.viewport(A),fe.scissor(S),fe.setScissorTest(F),le){let Re=xe.get(E.texture);I.framebufferTexture2D(I.FRAMEBUFFER,I.COLOR_ATTACHMENT0,I.TEXTURE_CUBE_MAP_POSITIVE_X+N,Re.__webglTexture,H)}else if(_e){let Re=xe.get(E.texture),ze=N||0;I.framebufferTextureLayer(I.FRAMEBUFFER,I.COLOR_ATTACHMENT0,Re.__webglTexture,H||0,ze)}L=-1},this.readRenderTargetPixels=function(E,N,H,G,O,le,_e){if(!(E&&E.isWebGLRenderTarget)){console.error("THREE.WebGLRenderer.readRenderTargetPixels: renderTarget is not THREE.WebGLRenderTarget.");return}let Te=xe.get(E).__webglFramebuffer;if(E.isWebGLCubeRenderTarget&&_e!==void 0&&(Te=Te[_e]),Te){fe.bindFramebuffer(I.FRAMEBUFFER,Te);try{let Re=E.texture,ze=Re.format,ke=Re.type;if(!ae.textureFormatReadable(ze)){console.error("THREE.WebGLRenderer.readRenderTargetPixels: renderTarget is not in RGBA or implementation defined format.");return}if(!ae.textureTypeReadable(ke)){console.error("THREE.WebGLRenderer.readRenderTargetPixels: renderTarget is not in UnsignedByteType or implementation defined type.");return}N>=0&&N<=E.width-G&&H>=0&&H<=E.height-O&&I.readPixels(N,H,G,O,We.convert(ze),We.convert(ke),le)}finally{let Re=b!==null?xe.get(b).__webglFramebuffer:null;fe.bindFramebuffer(I.FRAMEBUFFER,Re)}}},this.readRenderTargetPixelsAsync=async function(E,N,H,G,O,le,_e){if(!(E&&E.isWebGLRenderTarget))throw new Error("THREE.WebGLRenderer.readRenderTargetPixels: renderTarget is not THREE.WebGLRenderTarget.");let Te=xe.get(E).__webglFramebuffer;if(E.isWebGLCubeRenderTarget&&_e!==void 0&&(Te=Te[_e]),Te){let Re=E.texture,ze=Re.format,ke=Re.type;if(!ae.textureFormatReadable(ze))throw new Error("THREE.WebGLRenderer.readRenderTargetPixelsAsync: renderTarget is not in RGBA or implementation defined format.");if(!ae.textureTypeReadable(ke))throw new Error("THREE.WebGLRenderer.readRenderTargetPixelsAsync: renderTarget is not in UnsignedByteType or implementation defined type.");if(N>=0&&N<=E.width-G&&H>=0&&H<=E.height-O){fe.bindFramebuffer(I.FRAMEBUFFER,Te);let Pe=I.createBuffer();I.bindBuffer(I.PIXEL_PACK_BUFFER,Pe),I.bufferData(I.PIXEL_PACK_BUFFER,le.byteLength,I.STREAM_READ),I.readPixels(N,H,G,O,We.convert(ze),We.convert(ke),0);let lt=b!==null?xe.get(b).__webglFramebuffer:null;fe.bindFramebuffer(I.FRAMEBUFFER,lt);let pt=I.fenceSync(I.SYNC_GPU_COMMANDS_COMPLETE,0);return I.flush(),await Xg(I,pt,4),I.bindBuffer(I.PIXEL_PACK_BUFFER,Pe),I.getBufferSubData(I.PIXEL_PACK_BUFFER,0,le),I.deleteBuffer(Pe),I.deleteSync(pt),le}else throw new Error("THREE.WebGLRenderer.readRenderTargetPixelsAsync: requested read bounds are out of range.")}},this.copyFramebufferToTexture=function(E,N=null,H=0){E.isTexture!==!0&&(Vo("WebGLRenderer: copyFramebufferToTexture function signature has changed."),N=arguments[0]||null,E=arguments[1]);let G=Math.pow(2,-H),O=Math.floor(E.image.width*G),le=Math.floor(E.image.height*G),_e=N!==null?N.x:0,Te=N!==null?N.y:0;C.setTexture2D(E,0),I.copyTexSubImage2D(I.TEXTURE_2D,H,0,0,_e,Te,O,le),fe.unbindTexture()},this.copyTextureToTexture=function(E,N,H=null,G=null,O=0){E.isTexture!==!0&&(Vo("WebGLRenderer: copyTextureToTexture function signature has changed."),G=arguments[0]||null,E=arguments[1],N=arguments[2],O=arguments[3]||0,H=null);let le,_e,Te,Re,ze,ke;H!==null?(le=H.max.x-H.min.x,_e=H.max.y-H.min.y,Te=H.min.x,Re=H.min.y):(le=E.image.width,_e=E.image.height,Te=0,Re=0),G!==null?(ze=G.x,ke=G.y):(ze=0,ke=0);let Pe=We.convert(N.format),lt=We.convert(N.type);C.setTexture2D(N,0),I.pixelStorei(I.UNPACK_FLIP_Y_WEBGL,N.flipY),I.pixelStorei(I.UNPACK_PREMULTIPLY_ALPHA_WEBGL,N.premultiplyAlpha),I.pixelStorei(I.UNPACK_ALIGNMENT,N.unpackAlignment);let pt=I.getParameter(I.UNPACK_ROW_LENGTH),vt=I.getParameter(I.UNPACK_IMAGE_HEIGHT),sn=I.getParameter(I.UNPACK_SKIP_PIXELS),rt=I.getParameter(I.UNPACK_SKIP_ROWS),Ue=I.getParameter(I.UNPACK_SKIP_IMAGES),Nt=E.isCompressedTexture?E.mipmaps[O]:E.image;I.pixelStorei(I.UNPACK_ROW_LENGTH,Nt.width),I.pixelStorei(I.UNPACK_IMAGE_HEIGHT,Nt.height),I.pixelStorei(I.UNPACK_SKIP_PIXELS,Te),I.pixelStorei(I.UNPACK_SKIP_ROWS,Re),E.isDataTexture?I.texSubImage2D(I.TEXTURE_2D,O,ze,ke,le,_e,Pe,lt,Nt.data):E.isCompressedTexture?I.compressedTexSubImage2D(I.TEXTURE_2D,O,ze,ke,Nt.width,Nt.height,Pe,Nt.data):I.texSubImage2D(I.TEXTURE_2D,O,ze,ke,le,_e,Pe,lt,Nt),I.pixelStorei(I.UNPACK_ROW_LENGTH,pt),I.pixelStorei(I.UNPACK_IMAGE_HEIGHT,vt),I.pixelStorei(I.UNPACK_SKIP_PIXELS,sn),I.pixelStorei(I.UNPACK_SKIP_ROWS,rt),I.pixelStorei(I.UNPACK_SKIP_IMAGES,Ue),O===0&&N.generateMipmaps&&I.generateMipmap(I.TEXTURE_2D),fe.unbindTexture()},this.copyTextureToTexture3D=function(E,N,H=null,G=null,O=0){E.isTexture!==!0&&(Vo("WebGLRenderer: copyTextureToTexture3D function signature has changed."),H=arguments[0]||null,G=arguments[1]||null,E=arguments[2],N=arguments[3],O=arguments[4]||0);let le,_e,Te,Re,ze,ke,Pe,lt,pt,vt=E.isCompressedTexture?E.mipmaps[O]:E.image;H!==null?(le=H.max.x-H.min.x,_e=H.max.y-H.min.y,Te=H.max.z-H.min.z,Re=H.min.x,ze=H.min.y,ke=H.min.z):(le=vt.width,_e=vt.height,Te=vt.depth,Re=0,ze=0,ke=0),G!==null?(Pe=G.x,lt=G.y,pt=G.z):(Pe=0,lt=0,pt=0);let sn=We.convert(N.format),rt=We.convert(N.type),Ue;if(N.isData3DTexture)C.setTexture3D(N,0),Ue=I.TEXTURE_3D;else if(N.isDataArrayTexture||N.isCompressedArrayTexture)C.setTexture2DArray(N,0),Ue=I.TEXTURE_2D_ARRAY;else{console.warn("THREE.WebGLRenderer.copyTextureToTexture3D: only supports THREE.DataTexture3D and THREE.DataTexture2DArray.");return}I.pixelStorei(I.UNPACK_FLIP_Y_WEBGL,N.flipY),I.pixelStorei(I.UNPACK_PREMULTIPLY_ALPHA_WEBGL,N.premultiplyAlpha),I.pixelStorei(I.UNPACK_ALIGNMENT,N.unpackAlignment);let Nt=I.getParameter(I.UNPACK_ROW_LENGTH),at=I.getParameter(I.UNPACK_IMAGE_HEIGHT),Tn=I.getParameter(I.UNPACK_SKIP_PIXELS),vs=I.getParameter(I.UNPACK_SKIP_ROWS),rn=I.getParameter(I.UNPACK_SKIP_IMAGES);I.pixelStorei(I.UNPACK_ROW_LENGTH,vt.width),I.pixelStorei(I.UNPACK_IMAGE_HEIGHT,vt.height),I.pixelStorei(I.UNPACK_SKIP_PIXELS,Re),I.pixelStorei(I.UNPACK_SKIP_ROWS,ze),I.pixelStorei(I.UNPACK_SKIP_IMAGES,ke),E.isDataTexture||E.isData3DTexture?I.texSubImage3D(Ue,O,Pe,lt,pt,le,_e,Te,sn,rt,vt.data):N.isCompressedArrayTexture?I.compressedTexSubImage3D(Ue,O,Pe,lt,pt,le,_e,Te,sn,vt.data):I.texSubImage3D(Ue,O,Pe,lt,pt,le,_e,Te,sn,rt,vt),I.pixelStorei(I.UNPACK_ROW_LENGTH,Nt),I.pixelStorei(I.UNPACK_IMAGE_HEIGHT,at),I.pixelStorei(I.UNPACK_SKIP_PIXELS,Tn),I.pixelStorei(I.UNPACK_SKIP_ROWS,vs),I.pixelStorei(I.UNPACK_SKIP_IMAGES,rn),O===0&&N.generateMipmaps&&I.generateMipmap(Ue),fe.unbindTexture()},this.initRenderTarget=function(E){xe.get(E).__webglFramebuffer===void 0&&C.setupRenderTarget(E)},this.initTexture=function(E){E.isCubeTexture?C.setTextureCube(E,0):E.isData3DTexture?C.setTexture3D(E,0):E.isDataArrayTexture||E.isCompressedArrayTexture?C.setTexture2DArray(E,0):C.setTexture2D(E,0),fe.unbindTexture()},this.resetState=function(){P=0,w=0,b=null,fe.reset(),ut.reset()},typeof __THREE_DEVTOOLS__<"u"&&__THREE_DEVTOOLS__.dispatchEvent(new CustomEvent("observe",{detail:this}))}get coordinateSystem(){return Hn}get outputColorSpace(){return this._outputColorSpace}set outputColorSpace(e){this._outputColorSpace=e;let t=this.getContext();t.drawingBufferColorSpace=e===Vc?"display-p3":"srgb",t.unpackColorSpace=nt.workingColorSpace===Ua?"display-p3":"srgb"}},Rl=class i{constructor(e,t=25e-5){this.isFogExp2=!0,this.name="",this.color=new me(e),this.density=t}clone(){return new i(this.color,this.density)}toJSON(){return{type:"FogExp2",name:this.name,color:this.color.getHex(),density:this.density}}},Il=class i{constructor(e,t=1,n=1e3){this.isFog=!0,this.name="",this.color=new me(e),this.near=t,this.far=n}clone(){return new i(this.color,this.near,this.far)}toJSON(){return{type:"Fog",name:this.name,color:this.color.getHex(),near:this.near,far:this.far}}},js=class extends st{constructor(){super(),this.isScene=!0,this.type="Scene",this.background=null,this.environment=null,this.fog=null,this.backgroundBlurriness=0,this.backgroundIntensity=1,this.backgroundRotation=new fn,this.environmentIntensity=1,this.environmentRotation=new fn,this.overrideMaterial=null,typeof __THREE_DEVTOOLS__<"u"&&__THREE_DEVTOOLS__.dispatchEvent(new CustomEvent("observe",{detail:this}))}copy(e,t){return super.copy(e,t),e.background!==null&&(this.background=e.background.clone()),e.environment!==null&&(this.environment=e.environment.clone()),e.fog!==null&&(this.fog=e.fog.clone()),this.backgroundBlurriness=e.backgroundBlurriness,this.backgroundIntensity=e.backgroundIntensity,this.backgroundRotation.copy(e.backgroundRotation),this.environmentIntensity=e.environmentIntensity,this.environmentRotation.copy(e.environmentRotation),e.overrideMaterial!==null&&(this.overrideMaterial=e.overrideMaterial.clone()),this.matrixAutoUpdate=e.matrixAutoUpdate,this}toJSON(e){let t=super.toJSON(e);return this.fog!==null&&(t.object.fog=this.fog.toJSON()),this.backgroundBlurriness>0&&(t.object.backgroundBlurriness=this.backgroundBlurriness),this.backgroundIntensity!==1&&(t.object.backgroundIntensity=this.backgroundIntensity),t.object.backgroundRotation=this.backgroundRotation.toArray(),this.environmentIntensity!==1&&(t.object.environmentIntensity=this.environmentIntensity),t.object.environmentRotation=this.environmentRotation.toArray(),t}},er=class{constructor(e,t){this.isInterleavedBuffer=!0,this.array=e,this.stride=t,this.count=e!==void 0?e.length/t:0,this.usage=jr,this.updateRanges=[],this.version=0,this.uuid=un()}onUploadCallback(){}set needsUpdate(e){e===!0&&this.version++}setUsage(e){return this.usage=e,this}addUpdateRange(e,t){this.updateRanges.push({start:e,count:t})}clearUpdateRanges(){this.updateRanges.length=0}copy(e){return this.array=new e.array.constructor(e.array),this.count=e.count,this.stride=e.stride,this.usage=e.usage,this}copyAt(e,t,n){e*=this.stride,n*=t.stride;for(let s=0,r=this.stride;s<r;s++)this.array[e+s]=t.array[n+s];return this}set(e,t=0){return this.array.set(e,t),this}clone(e){e.arrayBuffers===void 0&&(e.arrayBuffers={}),this.array.buffer._uuid===void 0&&(this.array.buffer._uuid=un()),e.arrayBuffers[this.array.buffer._uuid]===void 0&&(e.arrayBuffers[this.array.buffer._uuid]=this.array.slice(0).buffer);let t=new this.array.constructor(e.arrayBuffers[this.array.buffer._uuid]),n=new this.constructor(t,this.stride);return n.setUsage(this.usage),n}onUpload(e){return this.onUploadCallback=e,this}toJSON(e){return e.arrayBuffers===void 0&&(e.arrayBuffers={}),this.array.buffer._uuid===void 0&&(this.array.buffer._uuid=un()),e.arrayBuffers[this.array.buffer._uuid]===void 0&&(e.arrayBuffers[this.array.buffer._uuid]=Array.from(new Uint32Array(this.array.buffer))),{uuid:this.uuid,buffer:this.array.buffer._uuid,type:this.array.constructor.name,stride:this.stride}}},qt=new R,os=class i{constructor(e,t,n,s=!1){this.isInterleavedBufferAttribute=!0,this.name="",this.data=e,this.itemSize=t,this.offset=n,this.normalized=s}get count(){return this.data.count}get array(){return this.data.array}set needsUpdate(e){this.data.needsUpdate=e}applyMatrix4(e){for(let t=0,n=this.data.count;t<n;t++)qt.fromBufferAttribute(this,t),qt.applyMatrix4(e),this.setXYZ(t,qt.x,qt.y,qt.z);return this}applyNormalMatrix(e){for(let t=0,n=this.count;t<n;t++)qt.fromBufferAttribute(this,t),qt.applyNormalMatrix(e),this.setXYZ(t,qt.x,qt.y,qt.z);return this}transformDirection(e){for(let t=0,n=this.count;t<n;t++)qt.fromBufferAttribute(this,t),qt.transformDirection(e),this.setXYZ(t,qt.x,qt.y,qt.z);return this}getComponent(e,t){let n=this.array[e*this.data.stride+this.offset+t];return this.normalized&&(n=Qt(n,this.array)),n}setComponent(e,t,n){return this.normalized&&(n=qe(n,this.array)),this.data.array[e*this.data.stride+this.offset+t]=n,this}setX(e,t){return this.normalized&&(t=qe(t,this.array)),this.data.array[e*this.data.stride+this.offset]=t,this}setY(e,t){return this.normalized&&(t=qe(t,this.array)),this.data.array[e*this.data.stride+this.offset+1]=t,this}setZ(e,t){return this.normalized&&(t=qe(t,this.array)),this.data.array[e*this.data.stride+this.offset+2]=t,this}setW(e,t){return this.normalized&&(t=qe(t,this.array)),this.data.array[e*this.data.stride+this.offset+3]=t,this}getX(e){let t=this.data.array[e*this.data.stride+this.offset];return this.normalized&&(t=Qt(t,this.array)),t}getY(e){let t=this.data.array[e*this.data.stride+this.offset+1];return this.normalized&&(t=Qt(t,this.array)),t}getZ(e){let t=this.data.array[e*this.data.stride+this.offset+2];return this.normalized&&(t=Qt(t,this.array)),t}getW(e){let t=this.data.array[e*this.data.stride+this.offset+3];return this.normalized&&(t=Qt(t,this.array)),t}setXY(e,t,n){return e=e*this.data.stride+this.offset,this.normalized&&(t=qe(t,this.array),n=qe(n,this.array)),this.data.array[e+0]=t,this.data.array[e+1]=n,this}setXYZ(e,t,n,s){return e=e*this.data.stride+this.offset,this.normalized&&(t=qe(t,this.array),n=qe(n,this.array),s=qe(s,this.array)),this.data.array[e+0]=t,this.data.array[e+1]=n,this.data.array[e+2]=s,this}setXYZW(e,t,n,s,r){return e=e*this.data.stride+this.offset,this.normalized&&(t=qe(t,this.array),n=qe(n,this.array),s=qe(s,this.array),r=qe(r,this.array)),this.data.array[e+0]=t,this.data.array[e+1]=n,this.data.array[e+2]=s,this.data.array[e+3]=r,this}clone(e){if(e===void 0){console.log("THREE.InterleavedBufferAttribute.clone(): Cloning an interleaved buffer attribute will de-interleave buffer data.");let t=[];for(let n=0;n<this.count;n++){let s=n*this.data.stride+this.offset;for(let r=0;r<this.itemSize;r++)t.push(this.data.array[s+r])}return new ot(new this.array.constructor(t),this.itemSize,this.normalized)}else return e.interleavedBuffers===void 0&&(e.interleavedBuffers={}),e.interleavedBuffers[this.data.uuid]===void 0&&(e.interleavedBuffers[this.data.uuid]=this.data.clone(e)),new i(e.interleavedBuffers[this.data.uuid],this.itemSize,this.offset,this.normalized)}toJSON(e){if(e===void 0){console.log("THREE.InterleavedBufferAttribute.toJSON(): Serializing an interleaved buffer attribute will de-interleave buffer data.");let t=[];for(let n=0;n<this.count;n++){let s=n*this.data.stride+this.offset;for(let r=0;r<this.itemSize;r++)t.push(this.data.array[s+r])}return{itemSize:this.itemSize,type:this.array.constructor.name,array:t,normalized:this.normalized}}else return e.interleavedBuffers===void 0&&(e.interleavedBuffers={}),e.interleavedBuffers[this.data.uuid]===void 0&&(e.interleavedBuffers[this.data.uuid]=this.data.toJSON(e)),{isInterleavedBufferAttribute:!0,itemSize:this.itemSize,data:this.data.uuid,offset:this.offset,normalized:this.normalized}}},ha=class extends Ut{constructor(e){super(),this.isSpriteMaterial=!0,this.type="SpriteMaterial",this.color=new me(16777215),this.map=null,this.alphaMap=null,this.rotation=0,this.sizeAttenuation=!0,this.transparent=!0,this.fog=!0,this.setValues(e)}copy(e){return super.copy(e),this.color.copy(e.color),this.map=e.map,this.alphaMap=e.alphaMap,this.rotation=e.rotation,this.sizeAttenuation=e.sizeAttenuation,this.fog=e.fog,this}},Ns,br=new R,Os=new R,Fs=new R,Bs=new K,Er=new K,i0=new Oe,mo=new R,wr=new R,go=new R,up=new K,Hh=new K,fp=new K,Ll=class extends st{constructor(e=new ha){if(super(),this.isSprite=!0,this.type="Sprite",Ns===void 0){Ns=new Qe;let t=new Float32Array([-.5,-.5,0,0,0,.5,-.5,0,1,0,.5,.5,0,1,1,-.5,.5,0,0,1]),n=new er(t,5);Ns.setIndex([0,1,2,0,2,3]),Ns.setAttribute("position",new os(n,3,0,!1)),Ns.setAttribute("uv",new os(n,2,3,!1))}this.geometry=Ns,this.material=e,this.center=new K(.5,.5)}raycast(e,t){e.camera===null&&console.error('THREE.Sprite: "Raycaster.camera" needs to be set in order to raycast against sprites.'),Os.setFromMatrixScale(this.matrixWorld),i0.copy(e.camera.matrixWorld),this.modelViewMatrix.multiplyMatrices(e.camera.matrixWorldInverse,this.matrixWorld),Fs.setFromMatrixPosition(this.modelViewMatrix),e.camera.isPerspectiveCamera&&this.material.sizeAttenuation===!1&&Os.multiplyScalar(-Fs.z);let n=this.material.rotation,s,r;n!==0&&(r=Math.cos(n),s=Math.sin(n));let a=this.center;vo(mo.set(-.5,-.5,0),Fs,a,Os,s,r),vo(wr.set(.5,-.5,0),Fs,a,Os,s,r),vo(go.set(.5,.5,0),Fs,a,Os,s,r),up.set(0,0),Hh.set(1,0),fp.set(1,1);let o=e.ray.intersectTriangle(mo,wr,go,!1,br);if(o===null&&(vo(wr.set(-.5,.5,0),Fs,a,Os,s,r),Hh.set(0,1),o=e.ray.intersectTriangle(mo,go,wr,!1,br),o===null))return;let l=e.ray.origin.distanceTo(br);l<e.near||l>e.far||t.push({distance:l,point:br.clone(),uv:Vn.getInterpolation(br,mo,wr,go,up,Hh,fp,new K),face:null,object:this})}copy(e,t){return super.copy(e,t),e.center!==void 0&&this.center.copy(e.center),this.material=e.material,this}};function vo(i,e,t,n,s,r){Bs.subVectors(i,t).addScalar(.5).multiply(n),s!==void 0?(Er.x=r*Bs.x-s*Bs.y,Er.y=s*Bs.x+r*Bs.y):Er.copy(Bs),i.copy(e),i.x+=Er.x,i.y+=Er.y,i.applyMatrix4(i0)}var _o=new R,dp=new R,Pl=class extends st{constructor(){super(),this._currentLevel=0,this.type="LOD",Object.defineProperties(this,{levels:{enumerable:!0,value:[]},isLOD:{value:!0}}),this.autoUpdate=!0}copy(e){super.copy(e,!1);let t=e.levels;for(let n=0,s=t.length;n<s;n++){let r=t[n];this.addLevel(r.object.clone(),r.distance,r.hysteresis)}return this.autoUpdate=e.autoUpdate,this}addLevel(e,t=0,n=0){t=Math.abs(t);let s=this.levels,r;for(r=0;r<s.length&&!(t<s[r].distance);r++);return s.splice(r,0,{distance:t,hysteresis:n,object:e}),this.add(e),this}removeLevel(e){let t=this.levels;for(let n=0;n<t.length;n++)if(t[n].distance===e){let s=t.splice(n,1);return this.remove(s[0].object),!0}return!1}getCurrentLevel(){return this._currentLevel}getObjectForDistance(e){let t=this.levels;if(t.length>0){let n,s;for(n=1,s=t.length;n<s;n++){let r=t[n].distance;if(t[n].object.visible&&(r-=r*t[n].hysteresis),e<r)break}return t[n-1].object}return null}raycast(e,t){if(this.levels.length>0){_o.setFromMatrixPosition(this.matrixWorld);let s=e.ray.origin.distanceTo(_o);this.getObjectForDistance(s).raycast(e,t)}}update(e){let t=this.levels;if(t.length>1){_o.setFromMatrixPosition(e.matrixWorld),dp.setFromMatrixPosition(this.matrixWorld);let n=_o.distanceTo(dp)/e.zoom;t[0].object.visible=!0;let s,r;for(s=1,r=t.length;s<r;s++){let a=t[s].distance;if(t[s].object.visible&&(a-=a*t[s].hysteresis),n>=a)t[s-1].object.visible=!1,t[s].object.visible=!0;else break}for(this._currentLevel=s-1;s<r;s++)t[s].object.visible=!1}}toJSON(e){let t=super.toJSON(e);this.autoUpdate===!1&&(t.object.autoUpdate=!1),t.object.levels=[];let n=this.levels;for(let s=0,r=n.length;s<r;s++){let a=n[s];t.object.levels.push({object:a.object.uuid,distance:a.distance,hysteresis:a.hysteresis})}return t}},pp=new R,mp=new Je,gp=new Je,qy=new R,vp=new Oe,xo=new R,Gh=new Dt,_p=new Oe,Wh=new Ei,Dl=class extends dt{constructor(e,t){super(e,t),this.isSkinnedMesh=!0,this.type="SkinnedMesh",this.bindMode=ou,this.bindMatrix=new Oe,this.bindMatrixInverse=new Oe,this.boundingBox=null,this.boundingSphere=null}computeBoundingBox(){let e=this.geometry;this.boundingBox===null&&(this.boundingBox=new Ot),this.boundingBox.makeEmpty();let t=e.getAttribute("position");for(let n=0;n<t.count;n++)this.getVertexPosition(n,xo),this.boundingBox.expandByPoint(xo)}computeBoundingSphere(){let e=this.geometry;this.boundingSphere===null&&(this.boundingSphere=new Dt),this.boundingSphere.makeEmpty();let t=e.getAttribute("position");for(let n=0;n<t.count;n++)this.getVertexPosition(n,xo),this.boundingSphere.expandByPoint(xo)}copy(e,t){return super.copy(e,t),this.bindMode=e.bindMode,this.bindMatrix.copy(e.bindMatrix),this.bindMatrixInverse.copy(e.bindMatrixInverse),this.skeleton=e.skeleton,e.boundingBox!==null&&(this.boundingBox=e.boundingBox.clone()),e.boundingSphere!==null&&(this.boundingSphere=e.boundingSphere.clone()),this}raycast(e,t){let n=this.material,s=this.matrixWorld;n!==void 0&&(this.boundingSphere===null&&this.computeBoundingSphere(),Gh.copy(this.boundingSphere),Gh.applyMatrix4(s),e.ray.intersectsSphere(Gh)!==!1&&(_p.copy(s).invert(),Wh.copy(e.ray).applyMatrix4(_p),!(this.boundingBox!==null&&Wh.intersectsBox(this.boundingBox)===!1)&&this._computeIntersections(e,t,Wh)))}getVertexPosition(e,t){return super.getVertexPosition(e,t),this.applyBoneTransform(e,t),t}bind(e,t){this.skeleton=e,t===void 0&&(this.updateMatrixWorld(!0),this.skeleton.calculateInverses(),t=this.matrixWorld),this.bindMatrix.copy(t),this.bindMatrixInverse.copy(t).invert()}pose(){this.skeleton.pose()}normalizeSkinWeights(){let e=new Je,t=this.geometry.attributes.skinWeight;for(let n=0,s=t.count;n<s;n++){e.fromBufferAttribute(t,n);let r=1/e.manhattanLength();r!==1/0?e.multiplyScalar(r):e.set(1,0,0,0),t.setXYZW(n,e.x,e.y,e.z,e.w)}}updateMatrixWorld(e){super.updateMatrixWorld(e),this.bindMode===ou?this.bindMatrixInverse.copy(this.matrixWorld).invert():this.bindMode===Pm?this.bindMatrixInverse.copy(this.bindMatrix).invert():console.warn("THREE.SkinnedMesh: Unrecognized bindMode: "+this.bindMode)}applyBoneTransform(e,t){let n=this.skeleton,s=this.geometry;mp.fromBufferAttribute(s.attributes.skinIndex,e),gp.fromBufferAttribute(s.attributes.skinWeight,e),pp.copy(t).applyMatrix4(this.bindMatrix),t.set(0,0,0);for(let r=0;r<4;r++){let a=gp.getComponent(r);if(a!==0){let o=mp.getComponent(r);vp.multiplyMatrices(n.bones[o].matrixWorld,n.boneInverses[o]),t.addScaledVector(qy.copy(pp).applyMatrix4(vp),a)}}return t.applyMatrix4(this.bindMatrixInverse)}},ua=class extends st{constructor(){super(),this.isBone=!0,this.type="Bone"}},Jt=class extends wt{constructor(e=null,t=1,n=1,s,r,a,o,l,c=Lt,h=Lt,f,u){super(null,a,o,l,c,h,s,r,f,u),this.isDataTexture=!0,this.image={data:e,width:t,height:n},this.generateMipmaps=!1,this.flipY=!1,this.unpackAlignment=1}},xp=new Oe,Yy=new Oe,Ul=class i{constructor(e=[],t=[]){this.uuid=un(),this.bones=e.slice(0),this.boneInverses=t,this.boneMatrices=null,this.boneTexture=null,this.init()}init(){let e=this.bones,t=this.boneInverses;if(this.boneMatrices=new Float32Array(e.length*16),t.length===0)this.calculateInverses();else if(e.length!==t.length){console.warn("THREE.Skeleton: Number of inverse bone matrices does not match amount of bones."),this.boneInverses=[];for(let n=0,s=this.bones.length;n<s;n++)this.boneInverses.push(new Oe)}}calculateInverses(){this.boneInverses.length=0;for(let e=0,t=this.bones.length;e<t;e++){let n=new Oe;this.bones[e]&&n.copy(this.bones[e].matrixWorld).invert(),this.boneInverses.push(n)}}pose(){for(let e=0,t=this.bones.length;e<t;e++){let n=this.bones[e];n&&n.matrixWorld.copy(this.boneInverses[e]).invert()}for(let e=0,t=this.bones.length;e<t;e++){let n=this.bones[e];n&&(n.parent&&n.parent.isBone?(n.matrix.copy(n.parent.matrixWorld).invert(),n.matrix.multiply(n.matrixWorld)):n.matrix.copy(n.matrixWorld),n.matrix.decompose(n.position,n.quaternion,n.scale))}}update(){let e=this.bones,t=this.boneInverses,n=this.boneMatrices,s=this.boneTexture;for(let r=0,a=e.length;r<a;r++){let o=e[r]?e[r].matrixWorld:Yy;xp.multiplyMatrices(o,t[r]),xp.toArray(n,r*16)}s!==null&&(s.needsUpdate=!0)}clone(){return new i(this.bones,this.boneInverses)}computeBoneTexture(){let e=Math.sqrt(this.bones.length*4);e=Math.ceil(e/4)*4,e=Math.max(e,4);let t=new Float32Array(e*e*4);t.set(this.boneMatrices);let n=new Jt(t,e,e,Pt,nn);return n.needsUpdate=!0,this.boneMatrices=t,this.boneTexture=n,this}getBoneByName(e){for(let t=0,n=this.bones.length;t<n;t++){let s=this.bones[t];if(s.name===e)return s}}dispose(){this.boneTexture!==null&&(this.boneTexture.dispose(),this.boneTexture=null)}fromJSON(e,t){this.uuid=e.uuid;for(let n=0,s=e.bones.length;n<s;n++){let r=e.bones[n],a=t[r];a===void 0&&(console.warn("THREE.Skeleton: No bone found with UUID:",r),a=new ua),this.bones.push(a),this.boneInverses.push(new Oe().fromArray(e.boneInverses[n]))}return this.init(),this}toJSON(){let e={metadata:{version:4.6,type:"Skeleton",generator:"Skeleton.toJSON"},bones:[],boneInverses:[]};e.uuid=this.uuid;let t=this.bones,n=this.boneInverses;for(let s=0,r=t.length;s<r;s++){let a=t[s];e.bones.push(a.uuid);let o=n[s];e.boneInverses.push(o.toArray())}return e}},Ti=class extends ot{constructor(e,t,n,s=1){super(e,t,n),this.isInstancedBufferAttribute=!0,this.meshPerAttribute=s}copy(e){return super.copy(e),this.meshPerAttribute=e.meshPerAttribute,this}toJSON(){let e=super.toJSON();return e.meshPerAttribute=this.meshPerAttribute,e.isInstancedBufferAttribute=!0,e}},zs=new Oe,Ap=new Oe,Ao=[],yp=new Ot,Qy=new Oe,Tr=new dt,Cr=new Dt,Nl=class extends dt{constructor(e,t,n){super(e,t),this.isInstancedMesh=!0,this.instanceMatrix=new Ti(new Float32Array(n*16),16),this.instanceColor=null,this.morphTexture=null,this.count=n,this.boundingBox=null,this.boundingSphere=null;for(let s=0;s<n;s++)this.setMatrixAt(s,Qy)}computeBoundingBox(){let e=this.geometry,t=this.count;this.boundingBox===null&&(this.boundingBox=new Ot),e.boundingBox===null&&e.computeBoundingBox(),this.boundingBox.makeEmpty();for(let n=0;n<t;n++)this.getMatrixAt(n,zs),yp.copy(e.boundingBox).applyMatrix4(zs),this.boundingBox.union(yp)}computeBoundingSphere(){let e=this.geometry,t=this.count;this.boundingSphere===null&&(this.boundingSphere=new Dt),e.boundingSphere===null&&e.computeBoundingSphere(),this.boundingSphere.makeEmpty();for(let n=0;n<t;n++)this.getMatrixAt(n,zs),Cr.copy(e.boundingSphere).applyMatrix4(zs),this.boundingSphere.union(Cr)}copy(e,t){return super.copy(e,t),this.instanceMatrix.copy(e.instanceMatrix),e.morphTexture!==null&&(this.morphTexture=e.morphTexture.clone()),e.instanceColor!==null&&(this.instanceColor=e.instanceColor.clone()),this.count=e.count,e.boundingBox!==null&&(this.boundingBox=e.boundingBox.clone()),e.boundingSphere!==null&&(this.boundingSphere=e.boundingSphere.clone()),this}getColorAt(e,t){t.fromArray(this.instanceColor.array,e*3)}getMatrixAt(e,t){t.fromArray(this.instanceMatrix.array,e*16)}getMorphAt(e,t){let n=t.morphTargetInfluences,s=this.morphTexture.source.data.data,r=n.length+1,a=e*r+1;for(let o=0;o<n.length;o++)n[o]=s[a+o]}raycast(e,t){let n=this.matrixWorld,s=this.count;if(Tr.geometry=this.geometry,Tr.material=this.material,Tr.material!==void 0&&(this.boundingSphere===null&&this.computeBoundingSphere(),Cr.copy(this.boundingSphere),Cr.applyMatrix4(n),e.ray.intersectsSphere(Cr)!==!1))for(let r=0;r<s;r++){this.getMatrixAt(r,zs),Ap.multiplyMatrices(n,zs),Tr.matrixWorld=Ap,Tr.raycast(e,Ao);for(let a=0,o=Ao.length;a<o;a++){let l=Ao[a];l.instanceId=r,l.object=this,t.push(l)}Ao.length=0}}setColorAt(e,t){this.instanceColor===null&&(this.instanceColor=new Ti(new Float32Array(this.instanceMatrix.count*3).fill(1),3)),t.toArray(this.instanceColor.array,e*3)}setMatrixAt(e,t){t.toArray(this.instanceMatrix.array,e*16)}setMorphAt(e,t){let n=t.morphTargetInfluences,s=n.length+1;this.morphTexture===null&&(this.morphTexture=new Jt(new Float32Array(s*this.count),s,this.count,Fc,nn));let r=this.morphTexture.source.data.data,a=0;for(let c=0;c<n.length;c++)a+=n[c];let o=this.geometry.morphTargetsRelative?1:1-a,l=s*e;r[l]=o,r.set(n,l+1)}updateMorphTargets(){}dispose(){return this.dispatchEvent({type:"dispose"}),this.morphTexture!==null&&(this.morphTexture.dispose(),this.morphTexture=null),this}};function Zy(i,e){return i.z-e.z}function Jy(i,e){return e.z-i.z}var Tu=class{constructor(){this.index=0,this.pool=[],this.list=[]}push(e,t,n){let s=this.pool,r=this.list;this.index>=s.length&&s.push({start:-1,count:-1,z:-1,index:-1});let a=s[this.index];r.push(a),this.index++,a.start=e.start,a.count=e.count,a.z=t,a.index=n}reset(){this.list.length=0,this.index=0}},yi=new Oe,Xh=new Oe,Ky=new Oe,$y=new me(1,1,1),Mp=new Oe,qh=new as,yo=new Ot,ki=new Dt,Rr=new R,Sp=new R,jy=new R,Yh=new Tu,Ht=new dt,Mo=[];function eM(i,e,t=0){let n=e.itemSize;if(i.isInterleavedBufferAttribute||i.array.constructor!==e.array.constructor){let s=i.count;for(let r=0;r<s;r++)for(let a=0;a<n;a++)e.setComponent(r+t,a,i.getComponent(r,a))}else e.array.set(i.array,t*n);e.needsUpdate=!0}var Ol=class extends dt{get maxInstanceCount(){return this._maxInstanceCount}constructor(e,t,n=t*2,s){super(new Qe,s),this.isBatchedMesh=!0,this.perObjectFrustumCulled=!0,this.sortObjects=!0,this.boundingBox=null,this.boundingSphere=null,this.customSort=null,this._drawInfo=[],this._availableInstanceIds=[],this._drawRanges=[],this._reservedRanges=[],this._bounds=[],this._maxInstanceCount=e,this._maxVertexCount=t,this._maxIndexCount=n,this._geometryInitialized=!1,this._geometryCount=0,this._multiDrawCounts=new Int32Array(e),this._multiDrawStarts=new Int32Array(e),this._multiDrawCount=0,this._multiDrawInstances=null,this._visibilityChanged=!0,this._matricesTexture=null,this._indirectTexture=null,this._colorsTexture=null,this._initMatricesTexture(),this._initIndirectTexture()}_initMatricesTexture(){let e=Math.sqrt(this._maxInstanceCount*4);e=Math.ceil(e/4)*4,e=Math.max(e,4);let t=new Float32Array(e*e*4),n=new Jt(t,e,e,Pt,nn);this._matricesTexture=n}_initIndirectTexture(){let e=Math.sqrt(this._maxInstanceCount);e=Math.ceil(e);let t=new Uint32Array(e*e),n=new Jt(t,e,e,Da,ci);this._indirectTexture=n}_initColorsTexture(){let e=Math.sqrt(this._maxInstanceCount);e=Math.ceil(e);let t=new Float32Array(e*e*4).fill(1),n=new Jt(t,e,e,Pt,nn);n.colorSpace=nt.workingColorSpace,this._colorsTexture=n}_initializeGeometry(e){let t=this.geometry,n=this._maxVertexCount,s=this._maxIndexCount;if(this._geometryInitialized===!1){for(let r in e.attributes){let a=e.getAttribute(r),{array:o,itemSize:l,normalized:c}=a,h=new o.constructor(n*l),f=new ot(h,l,c);t.setAttribute(r,f)}if(e.getIndex()!==null){let r=n>65535?new Uint32Array(s):new Uint16Array(s);t.setIndex(new ot(r,1))}this._geometryInitialized=!0}}_validateGeometry(e){let t=this.geometry;if(!!e.getIndex()!=!!t.getIndex())throw new Error('BatchedMesh: All geometries must consistently have "index".');for(let n in t.attributes){if(!e.hasAttribute(n))throw new Error(`BatchedMesh: Added geometry missing "${n}". All geometries must have consistent attributes.`);let s=e.getAttribute(n),r=t.getAttribute(n);if(s.itemSize!==r.itemSize||s.normalized!==r.normalized)throw new Error("BatchedMesh: All attributes must have a consistent itemSize and normalized value.")}}setCustomSort(e){return this.customSort=e,this}computeBoundingBox(){this.boundingBox===null&&(this.boundingBox=new Ot);let e=this.boundingBox,t=this._drawInfo;e.makeEmpty();for(let n=0,s=t.length;n<s;n++){if(t[n].active===!1)continue;let r=t[n].geometryIndex;this.getMatrixAt(n,yi),this.getBoundingBoxAt(r,yo).applyMatrix4(yi),e.union(yo)}}computeBoundingSphere(){this.boundingSphere===null&&(this.boundingSphere=new Dt);let e=this.boundingSphere,t=this._drawInfo;e.makeEmpty();for(let n=0,s=t.length;n<s;n++){if(t[n].active===!1)continue;let r=t[n].geometryIndex;this.getMatrixAt(n,yi),this.getBoundingSphereAt(r,ki).applyMatrix4(yi),e.union(ki)}}addInstance(e){if(this._drawInfo.length>=this.maxInstanceCount&&this._availableInstanceIds.length===0)throw new Error("BatchedMesh: Maximum item count reached.");let n={visible:!0,active:!0,geometryIndex:e},s=null;this._availableInstanceIds.length>0?(s=this._availableInstanceIds.pop(),this._drawInfo[s]=n):(s=this._drawInfo.length,this._drawInfo.push(n));let r=this._matricesTexture,a=r.image.data;Ky.toArray(a,s*16),r.needsUpdate=!0;let o=this._colorsTexture;return o&&($y.toArray(o.image.data,s*4),o.needsUpdate=!0),s}addGeometry(e,t=-1,n=-1){if(this._initializeGeometry(e),this._validateGeometry(e),this._drawInfo.length>=this._maxInstanceCount)throw new Error("BatchedMesh: Maximum item count reached.");let s={vertexStart:-1,vertexCount:-1,indexStart:-1,indexCount:-1},r=null,a=this._reservedRanges,o=this._drawRanges,l=this._bounds;this._geometryCount!==0&&(r=a[a.length-1]),t===-1?s.vertexCount=e.getAttribute("position").count:s.vertexCount=t,r===null?s.vertexStart=0:s.vertexStart=r.vertexStart+r.vertexCount;let c=e.getIndex(),h=c!==null;if(h&&(n===-1?s.indexCount=c.count:s.indexCount=n,r===null?s.indexStart=0:s.indexStart=r.indexStart+r.indexCount),s.indexStart!==-1&&s.indexStart+s.indexCount>this._maxIndexCount||s.vertexStart+s.vertexCount>this._maxVertexCount)throw new Error("BatchedMesh: Reserved space request exceeds the maximum buffer size.");let f=this._geometryCount;return this._geometryCount++,a.push(s),o.push({start:h?s.indexStart:s.vertexStart,count:-1}),l.push({boxInitialized:!1,box:new Ot,sphereInitialized:!1,sphere:new Dt}),this.setGeometryAt(f,e),f}setGeometryAt(e,t){if(e>=this._geometryCount)throw new Error("BatchedMesh: Maximum geometry count reached.");this._validateGeometry(t);let n=this.geometry,s=n.getIndex()!==null,r=n.getIndex(),a=t.getIndex(),o=this._reservedRanges[e];if(s&&a.count>o.indexCount||t.attributes.position.count>o.vertexCount)throw new Error("BatchedMesh: Reserved space not large enough for provided geometry.");let l=o.vertexStart,c=o.vertexCount;for(let d in n.attributes){let m=t.getAttribute(d),v=n.getAttribute(d);eM(m,v,l);let p=m.itemSize;for(let g=m.count,x=c;g<x;g++){let _=l+g;for(let y=0;y<p;y++)v.setComponent(_,y,0)}v.needsUpdate=!0,v.addUpdateRange(l*p,c*p)}if(s){let d=o.indexStart;for(let m=0;m<a.count;m++)r.setX(d+m,l+a.getX(m));for(let m=a.count,v=o.indexCount;m<v;m++)r.setX(d+m,l);r.needsUpdate=!0,r.addUpdateRange(d,o.indexCount)}let h=this._bounds[e];t.boundingBox!==null?(h.box.copy(t.boundingBox),h.boxInitialized=!0):h.boxInitialized=!1,t.boundingSphere!==null?(h.sphere.copy(t.boundingSphere),h.sphereInitialized=!0):h.sphereInitialized=!1;let f=this._drawRanges[e],u=t.getAttribute("position");return f.count=s?a.count:u.count,this._visibilityChanged=!0,e}deleteInstance(e){let t=this._drawInfo;return e>=t.length||t[e].active===!1?this:(t[e].active=!1,this._availableInstanceIds.push(e),this._visibilityChanged=!0,this)}getBoundingBoxAt(e,t){if(e>=this._geometryCount)return null;let n=this._bounds[e],s=n.box,r=this.geometry;if(n.boxInitialized===!1){s.makeEmpty();let a=r.index,o=r.attributes.position,l=this._drawRanges[e];for(let c=l.start,h=l.start+l.count;c<h;c++){let f=c;a&&(f=a.getX(f)),s.expandByPoint(Rr.fromBufferAttribute(o,f))}n.boxInitialized=!0}return t.copy(s),t}getBoundingSphereAt(e,t){if(e>=this._geometryCount)return null;let n=this._bounds[e],s=n.sphere,r=this.geometry;if(n.sphereInitialized===!1){s.makeEmpty(),this.getBoundingBoxAt(e,yo),yo.getCenter(s.center);let a=r.index,o=r.attributes.position,l=this._drawRanges[e],c=0;for(let h=l.start,f=l.start+l.count;h<f;h++){let u=h;a&&(u=a.getX(u)),Rr.fromBufferAttribute(o,u),c=Math.max(c,s.center.distanceToSquared(Rr))}s.radius=Math.sqrt(c),n.sphereInitialized=!0}return t.copy(s),t}setMatrixAt(e,t){let n=this._drawInfo,s=this._matricesTexture,r=this._matricesTexture.image.data;return e>=n.length||n[e].active===!1?this:(t.toArray(r,e*16),s.needsUpdate=!0,this)}getMatrixAt(e,t){let n=this._drawInfo,s=this._matricesTexture.image.data;return e>=n.length||n[e].active===!1?null:t.fromArray(s,e*16)}setColorAt(e,t){this._colorsTexture===null&&this._initColorsTexture();let n=this._colorsTexture,s=this._colorsTexture.image.data,r=this._drawInfo;return e>=r.length||r[e].active===!1?this:(t.toArray(s,e*4),n.needsUpdate=!0,this)}getColorAt(e,t){let n=this._colorsTexture.image.data,s=this._drawInfo;return e>=s.length||s[e].active===!1?null:t.fromArray(n,e*4)}setVisibleAt(e,t){let n=this._drawInfo;return e>=n.length||n[e].active===!1||n[e].visible===t?this:(n[e].visible=t,this._visibilityChanged=!0,this)}getVisibleAt(e){let t=this._drawInfo;return e>=t.length||t[e].active===!1?!1:t[e].visible}setGeometryIdAt(e,t){let n=this._drawInfo;return e>=n.length||n[e].active===!1||t<0||t>=this._geometryCount?null:(n[e].geometryIndex=t,this)}getGeometryIdAt(e){let t=this._drawInfo;return e>=t.length||t[e].active===!1?-1:t[e].geometryIndex}getGeometryRangeAt(e,t={}){if(e<0||e>=this._geometryCount)return null;let n=this._drawRanges[e];return t.start=n.start,t.count=n.count,t}raycast(e,t){let n=this._drawInfo,s=this._drawRanges,r=this.matrixWorld,a=this.geometry;Ht.material=this.material,Ht.geometry.index=a.index,Ht.geometry.attributes=a.attributes,Ht.geometry.boundingBox===null&&(Ht.geometry.boundingBox=new Ot),Ht.geometry.boundingSphere===null&&(Ht.geometry.boundingSphere=new Dt);for(let o=0,l=n.length;o<l;o++){if(!n[o].visible||!n[o].active)continue;let c=n[o].geometryIndex,h=s[c];Ht.geometry.setDrawRange(h.start,h.count),this.getMatrixAt(o,Ht.matrixWorld).premultiply(r),this.getBoundingBoxAt(c,Ht.geometry.boundingBox),this.getBoundingSphereAt(c,Ht.geometry.boundingSphere),Ht.raycast(e,Mo);for(let f=0,u=Mo.length;f<u;f++){let d=Mo[f];d.object=this,d.batchId=o,t.push(d)}Mo.length=0}Ht.material=null,Ht.geometry.index=null,Ht.geometry.attributes={},Ht.geometry.setDrawRange(0,1/0)}copy(e){return super.copy(e),this.geometry=e.geometry.clone(),this.perObjectFrustumCulled=e.perObjectFrustumCulled,this.sortObjects=e.sortObjects,this.boundingBox=e.boundingBox!==null?e.boundingBox.clone():null,this.boundingSphere=e.boundingSphere!==null?e.boundingSphere.clone():null,this._drawRanges=e._drawRanges.map(t=>({...t})),this._reservedRanges=e._reservedRanges.map(t=>({...t})),this._drawInfo=e._drawInfo.map(t=>({...t})),this._bounds=e._bounds.map(t=>({boxInitialized:t.boxInitialized,box:t.box.clone(),sphereInitialized:t.sphereInitialized,sphere:t.sphere.clone()})),this._maxInstanceCount=e._maxInstanceCount,this._maxVertexCount=e._maxVertexCount,this._maxIndexCount=e._maxIndexCount,this._geometryInitialized=e._geometryInitialized,this._geometryCount=e._geometryCount,this._multiDrawCounts=e._multiDrawCounts.slice(),this._multiDrawStarts=e._multiDrawStarts.slice(),this._matricesTexture=e._matricesTexture.clone(),this._matricesTexture.image.data=this._matricesTexture.image.data.slice(),this._colorsTexture!==null&&(this._colorsTexture=e._colorsTexture.clone(),this._colorsTexture.image.data=this._colorsTexture.image.data.slice()),this}dispose(){return this.geometry.dispose(),this._matricesTexture.dispose(),this._matricesTexture=null,this._indirectTexture.dispose(),this._indirectTexture=null,this._colorsTexture!==null&&(this._colorsTexture.dispose(),this._colorsTexture=null),this}onBeforeRender(e,t,n,s,r){if(!this._visibilityChanged&&!this.perObjectFrustumCulled&&!this.sortObjects)return;let a=s.getIndex(),o=a===null?1:a.array.BYTES_PER_ELEMENT,l=this._drawInfo,c=this._multiDrawStarts,h=this._multiDrawCounts,f=this._drawRanges,u=this.perObjectFrustumCulled,d=this._indirectTexture,m=d.image.data;u&&(Mp.multiplyMatrices(n.projectionMatrix,n.matrixWorldInverse).multiply(this.matrixWorld),qh.setFromProjectionMatrix(Mp,e.coordinateSystem));let v=0;if(this.sortObjects){Xh.copy(this.matrixWorld).invert(),Rr.setFromMatrixPosition(n.matrixWorld).applyMatrix4(Xh),Sp.set(0,0,-1).transformDirection(n.matrixWorld).transformDirection(Xh);for(let x=0,_=l.length;x<_;x++)if(l[x].visible&&l[x].active){let y=l[x].geometryIndex;this.getMatrixAt(x,yi),this.getBoundingSphereAt(y,ki).applyMatrix4(yi);let P=!1;if(u&&(P=!qh.intersectsSphere(ki)),!P){let w=jy.subVectors(ki.center,Rr).dot(Sp);Yh.push(f[y],w,x)}}let p=Yh.list,g=this.customSort;g===null?p.sort(r.transparent?Jy:Zy):g.call(this,p,n);for(let x=0,_=p.length;x<_;x++){let y=p[x];c[v]=y.start*o,h[v]=y.count,m[v]=y.index,v++}Yh.reset()}else for(let p=0,g=l.length;p<g;p++)if(l[p].visible&&l[p].active){let x=l[p].geometryIndex,_=!1;if(u&&(this.getMatrixAt(p,yi),this.getBoundingSphereAt(x,ki).applyMatrix4(yi),_=!qh.intersectsSphere(ki)),!_){let y=f[x];c[v]=y.start*o,h[v]=y.count,m[v]=p,v++}}d.needsUpdate=!0,this._multiDrawCount=v,this._visibilityChanged=!1}onBeforeShadow(e,t,n,s,r,a){this.onBeforeRender(e,null,s,r,a)}},Ft=class extends Ut{constructor(e){super(),this.isLineBasicMaterial=!0,this.type="LineBasicMaterial",this.color=new me(16777215),this.map=null,this.linewidth=1,this.linecap="round",this.linejoin="round",this.fog=!0,this.setValues(e)}copy(e){return super.copy(e),this.color.copy(e.color),this.map=e.map,this.linewidth=e.linewidth,this.linecap=e.linecap,this.linejoin=e.linejoin,this.fog=e.fog,this}},Fl=new R,Bl=new R,bp=new Oe,Ir=new Ei,So=new Dt,Qh=new R,Ep=new R,qn=class extends st{constructor(e=new Qe,t=new Ft){super(),this.isLine=!0,this.type="Line",this.geometry=e,this.material=t,this.updateMorphTargets()}copy(e,t){return super.copy(e,t),this.material=Array.isArray(e.material)?e.material.slice():e.material,this.geometry=e.geometry,this}computeLineDistances(){let e=this.geometry;if(e.index===null){let t=e.attributes.position,n=[0];for(let s=1,r=t.count;s<r;s++)Fl.fromBufferAttribute(t,s-1),Bl.fromBufferAttribute(t,s),n[s]=n[s-1],n[s]+=Fl.distanceTo(Bl);e.setAttribute("lineDistance",new we(n,1))}else console.warn("THREE.Line.computeLineDistances(): Computation only possible with non-indexed BufferGeometry.");return this}raycast(e,t){let n=this.geometry,s=this.matrixWorld,r=e.params.Line.threshold,a=n.drawRange;if(n.boundingSphere===null&&n.computeBoundingSphere(),So.copy(n.boundingSphere),So.applyMatrix4(s),So.radius+=r,e.ray.intersectsSphere(So)===!1)return;bp.copy(s).invert(),Ir.copy(e.ray).applyMatrix4(bp);let o=r/((this.scale.x+this.scale.y+this.scale.z)/3),l=o*o,c=this.isLineSegments?2:1,h=n.index,u=n.attributes.position;if(h!==null){let d=Math.max(0,a.start),m=Math.min(h.count,a.start+a.count);for(let v=d,p=m-1;v<p;v+=c){let g=h.getX(v),x=h.getX(v+1),_=bo(this,e,Ir,l,g,x);_&&t.push(_)}if(this.isLineLoop){let v=h.getX(m-1),p=h.getX(d),g=bo(this,e,Ir,l,v,p);g&&t.push(g)}}else{let d=Math.max(0,a.start),m=Math.min(u.count,a.start+a.count);for(let v=d,p=m-1;v<p;v+=c){let g=bo(this,e,Ir,l,v,v+1);g&&t.push(g)}if(this.isLineLoop){let v=bo(this,e,Ir,l,m-1,d);v&&t.push(v)}}}updateMorphTargets(){let t=this.geometry.morphAttributes,n=Object.keys(t);if(n.length>0){let s=t[n[0]];if(s!==void 0){this.morphTargetInfluences=[],this.morphTargetDictionary={};for(let r=0,a=s.length;r<a;r++){let o=s[r].name||String(r);this.morphTargetInfluences.push(0),this.morphTargetDictionary[o]=r}}}}};function bo(i,e,t,n,s,r){let a=i.geometry.attributes.position;if(Fl.fromBufferAttribute(a,s),Bl.fromBufferAttribute(a,r),t.distanceSqToSegment(Fl,Bl,Qh,Ep)>n)return;Qh.applyMatrix4(i.matrixWorld);let l=e.ray.origin.distanceTo(Qh);if(!(l<e.near||l>e.far))return{distance:l,point:Ep.clone().applyMatrix4(i.matrixWorld),index:s,face:null,faceIndex:null,barycoord:null,object:i}}var wp=new R,Tp=new R,wn=class extends qn{constructor(e,t){super(e,t),this.isLineSegments=!0,this.type="LineSegments"}computeLineDistances(){let e=this.geometry;if(e.index===null){let t=e.attributes.position,n=[];for(let s=0,r=t.count;s<r;s+=2)wp.fromBufferAttribute(t,s),Tp.fromBufferAttribute(t,s+1),n[s]=s===0?0:n[s-1],n[s+1]=n[s]+wp.distanceTo(Tp);e.setAttribute("lineDistance",new we(n,1))}else console.warn("THREE.LineSegments.computeLineDistances(): Computation only possible with non-indexed BufferGeometry.");return this}},zl=class extends qn{constructor(e,t){super(e,t),this.isLineLoop=!0,this.type="LineLoop"}},fa=class extends Ut{constructor(e){super(),this.isPointsMaterial=!0,this.type="PointsMaterial",this.color=new me(16777215),this.map=null,this.alphaMap=null,this.size=1,this.sizeAttenuation=!0,this.fog=!0,this.setValues(e)}copy(e){return super.copy(e),this.color.copy(e.color),this.map=e.map,this.alphaMap=e.alphaMap,this.size=e.size,this.sizeAttenuation=e.sizeAttenuation,this.fog=e.fog,this}},Cp=new Oe,Cu=new Ei,Eo=new Dt,wo=new R,kl=class extends st{constructor(e=new Qe,t=new fa){super(),this.isPoints=!0,this.type="Points",this.geometry=e,this.material=t,this.updateMorphTargets()}copy(e,t){return super.copy(e,t),this.material=Array.isArray(e.material)?e.material.slice():e.material,this.geometry=e.geometry,this}raycast(e,t){let n=this.geometry,s=this.matrixWorld,r=e.params.Points.threshold,a=n.drawRange;if(n.boundingSphere===null&&n.computeBoundingSphere(),Eo.copy(n.boundingSphere),Eo.applyMatrix4(s),Eo.radius+=r,e.ray.intersectsSphere(Eo)===!1)return;Cp.copy(s).invert(),Cu.copy(e.ray).applyMatrix4(Cp);let o=r/((this.scale.x+this.scale.y+this.scale.z)/3),l=o*o,c=n.index,f=n.attributes.position;if(c!==null){let u=Math.max(0,a.start),d=Math.min(c.count,a.start+a.count);for(let m=u,v=d;m<v;m++){let p=c.getX(m);wo.fromBufferAttribute(f,p),Rp(wo,p,l,s,e,t,this)}}else{let u=Math.max(0,a.start),d=Math.min(f.count,a.start+a.count);for(let m=u,v=d;m<v;m++)wo.fromBufferAttribute(f,m),Rp(wo,m,l,s,e,t,this)}}updateMorphTargets(){let t=this.geometry.morphAttributes,n=Object.keys(t);if(n.length>0){let s=t[n[0]];if(s!==void 0){this.morphTargetInfluences=[],this.morphTargetDictionary={};for(let r=0,a=s.length;r<a;r++){let o=s[r].name||String(r);this.morphTargetInfluences.push(0),this.morphTargetDictionary[o]=r}}}}};function Rp(i,e,t,n,s,r,a){let o=Cu.distanceSqToPoint(i);if(o<t){let l=new R;Cu.closestPointToPoint(i,l),l.applyMatrix4(n);let c=s.ray.origin.distanceTo(l);if(c<s.near||c>s.far)return;r.push({distance:c,distanceToRay:Math.sqrt(o),point:l,index:e,face:null,faceIndex:null,barycoord:null,object:a})}}var Ru=class extends wt{constructor(e,t,n,s,r,a,o,l,c){super(e,t,n,s,r,a,o,l,c),this.isVideoTexture=!0,this.minFilter=a!==void 0?a:At,this.magFilter=r!==void 0?r:At,this.generateMipmaps=!1;let h=this;function f(){h.needsUpdate=!0,e.requestVideoFrameCallback(f)}"requestVideoFrameCallback"in e&&e.requestVideoFrameCallback(f)}clone(){return new this.constructor(this.image).copy(this)}update(){let e=this.image;"requestVideoFrameCallback"in e===!1&&e.readyState>=e.HAVE_CURRENT_DATA&&(this.needsUpdate=!0)}},Iu=class extends wt{constructor(e,t){super({width:e,height:t}),this.isFramebufferTexture=!0,this.magFilter=Lt,this.minFilter=Lt,this.generateMipmaps=!1,this.needsUpdate=!0}},tr=class extends wt{constructor(e,t,n,s,r,a,o,l,c,h,f,u){super(null,a,o,l,c,h,s,r,f,u),this.isCompressedTexture=!0,this.image={width:t,height:n},this.mipmaps=e,this.flipY=!1,this.generateMipmaps=!1}},Lu=class extends tr{constructor(e,t,n,s,r,a){super(e,t,n,r,a),this.isCompressedArrayTexture=!0,this.image.depth=s,this.wrapR=bn,this.layerUpdates=new Set}addLayerUpdate(e){this.layerUpdates.add(e)}clearLayerUpdates(){this.layerUpdates.clear()}},Pu=class extends tr{constructor(e,t,n){super(void 0,e[0].width,e[0].height,t,n,li),this.isCompressedCubeTexture=!0,this.isCubeTexture=!0,this.image=e}},da=class extends wt{constructor(e,t,n,s,r,a,o,l,c){super(e,t,n,s,r,a,o,l,c),this.isCanvasTexture=!0,this.needsUpdate=!0}},pn=class{constructor(){this.type="Curve",this.arcLengthDivisions=200}getPoint(){return console.warn("THREE.Curve: .getPoint() not implemented."),null}getPointAt(e,t){let n=this.getUtoTmapping(e);return this.getPoint(n,t)}getPoints(e=5){let t=[];for(let n=0;n<=e;n++)t.push(this.getPoint(n/e));return t}getSpacedPoints(e=5){let t=[];for(let n=0;n<=e;n++)t.push(this.getPointAt(n/e));return t}getLength(){let e=this.getLengths();return e[e.length-1]}getLengths(e=this.arcLengthDivisions){if(this.cacheArcLengths&&this.cacheArcLengths.length===e+1&&!this.needsUpdate)return this.cacheArcLengths;this.needsUpdate=!1;let t=[],n,s=this.getPoint(0),r=0;t.push(0);for(let a=1;a<=e;a++)n=this.getPoint(a/e),r+=n.distanceTo(s),t.push(r),s=n;return this.cacheArcLengths=t,t}updateArcLengths(){this.needsUpdate=!0,this.getLengths()}getUtoTmapping(e,t){let n=this.getLengths(),s=0,r=n.length,a;t?a=t:a=e*n[r-1];let o=0,l=r-1,c;for(;o<=l;)if(s=Math.floor(o+(l-o)/2),c=n[s]-a,c<0)o=s+1;else if(c>0)l=s-1;else{l=s;break}if(s=l,n[s]===a)return s/(r-1);let h=n[s],u=n[s+1]-h,d=(a-h)/u;return(s+d)/(r-1)}getTangent(e,t){let s=e-1e-4,r=e+1e-4;s<0&&(s=0),r>1&&(r=1);let a=this.getPoint(s),o=this.getPoint(r),l=t||(a.isVector2?new K:new R);return l.copy(o).sub(a).normalize(),l}getTangentAt(e,t){let n=this.getUtoTmapping(e);return this.getTangent(n,t)}computeFrenetFrames(e,t){let n=new R,s=[],r=[],a=[],o=new R,l=new Oe;for(let d=0;d<=e;d++){let m=d/e;s[d]=this.getTangentAt(m,new R)}r[0]=new R,a[0]=new R;let c=Number.MAX_VALUE,h=Math.abs(s[0].x),f=Math.abs(s[0].y),u=Math.abs(s[0].z);h<=c&&(c=h,n.set(1,0,0)),f<=c&&(c=f,n.set(0,1,0)),u<=c&&n.set(0,0,1),o.crossVectors(s[0],n).normalize(),r[0].crossVectors(s[0],o),a[0].crossVectors(s[0],r[0]);for(let d=1;d<=e;d++){if(r[d]=r[d-1].clone(),a[d]=a[d-1].clone(),o.crossVectors(s[d-1],s[d]),o.length()>Number.EPSILON){o.normalize();let m=Math.acos(xt(s[d-1].dot(s[d]),-1,1));r[d].applyMatrix4(l.makeRotationAxis(o,m))}a[d].crossVectors(s[d],r[d])}if(t===!0){let d=Math.acos(xt(r[0].dot(r[e]),-1,1));d/=e,s[0].dot(o.crossVectors(r[0],r[e]))>0&&(d=-d);for(let m=1;m<=e;m++)r[m].applyMatrix4(l.makeRotationAxis(s[m],d*m)),a[m].crossVectors(s[m],r[m])}return{tangents:s,normals:r,binormals:a}}clone(){return new this.constructor().copy(this)}copy(e){return this.arcLengthDivisions=e.arcLengthDivisions,this}toJSON(){let e={metadata:{version:4.6,type:"Curve",generator:"Curve.toJSON"}};return e.arcLengthDivisions=this.arcLengthDivisions,e.type=this.type,e}fromJSON(e){return this.arcLengthDivisions=e.arcLengthDivisions,this}},nr=class extends pn{constructor(e=0,t=0,n=1,s=1,r=0,a=Math.PI*2,o=!1,l=0){super(),this.isEllipseCurve=!0,this.type="EllipseCurve",this.aX=e,this.aY=t,this.xRadius=n,this.yRadius=s,this.aStartAngle=r,this.aEndAngle=a,this.aClockwise=o,this.aRotation=l}getPoint(e,t=new K){let n=t,s=Math.PI*2,r=this.aEndAngle-this.aStartAngle,a=Math.abs(r)<Number.EPSILON;for(;r<0;)r+=s;for(;r>s;)r-=s;r<Number.EPSILON&&(a?r=0:r=s),this.aClockwise===!0&&!a&&(r===s?r=-s:r=r-s);let o=this.aStartAngle+e*r,l=this.aX+this.xRadius*Math.cos(o),c=this.aY+this.yRadius*Math.sin(o);if(this.aRotation!==0){let h=Math.cos(this.aRotation),f=Math.sin(this.aRotation),u=l-this.aX,d=c-this.aY;l=u*h-d*f+this.aX,c=u*f+d*h+this.aY}return n.set(l,c)}copy(e){return super.copy(e),this.aX=e.aX,this.aY=e.aY,this.xRadius=e.xRadius,this.yRadius=e.yRadius,this.aStartAngle=e.aStartAngle,this.aEndAngle=e.aEndAngle,this.aClockwise=e.aClockwise,this.aRotation=e.aRotation,this}toJSON(){let e=super.toJSON();return e.aX=this.aX,e.aY=this.aY,e.xRadius=this.xRadius,e.yRadius=this.yRadius,e.aStartAngle=this.aStartAngle,e.aEndAngle=this.aEndAngle,e.aClockwise=this.aClockwise,e.aRotation=this.aRotation,e}fromJSON(e){return super.fromJSON(e),this.aX=e.aX,this.aY=e.aY,this.xRadius=e.xRadius,this.yRadius=e.yRadius,this.aStartAngle=e.aStartAngle,this.aEndAngle=e.aEndAngle,this.aClockwise=e.aClockwise,this.aRotation=e.aRotation,this}},Vl=class extends nr{constructor(e,t,n,s,r,a){super(e,t,n,n,s,r,a),this.isArcCurve=!0,this.type="ArcCurve"}};function Wf(){let i=0,e=0,t=0,n=0;function s(r,a,o,l){i=r,e=o,t=-3*r+3*a-2*o-l,n=2*r-2*a+o+l}return{initCatmullRom:function(r,a,o,l,c){s(a,o,c*(o-r),c*(l-a))},initNonuniformCatmullRom:function(r,a,o,l,c,h,f){let u=(a-r)/c-(o-r)/(c+h)+(o-a)/h,d=(o-a)/h-(l-a)/(h+f)+(l-o)/f;u*=h,d*=h,s(a,o,u,d)},calc:function(r){let a=r*r,o=a*r;return i+e*r+t*a+n*o}}}var To=new R,Zh=new Wf,Jh=new Wf,Kh=new Wf,Hl=class extends pn{constructor(e=[],t=!1,n="centripetal",s=.5){super(),this.isCatmullRomCurve3=!0,this.type="CatmullRomCurve3",this.points=e,this.closed=t,this.curveType=n,this.tension=s}getPoint(e,t=new R){let n=t,s=this.points,r=s.length,a=(r-(this.closed?0:1))*e,o=Math.floor(a),l=a-o;this.closed?o+=o>0?0:(Math.floor(Math.abs(o)/r)+1)*r:l===0&&o===r-1&&(o=r-2,l=1);let c,h;this.closed||o>0?c=s[(o-1)%r]:(To.subVectors(s[0],s[1]).add(s[0]),c=To);let f=s[o%r],u=s[(o+1)%r];if(this.closed||o+2<r?h=s[(o+2)%r]:(To.subVectors(s[r-1],s[r-2]).add(s[r-1]),h=To),this.curveType==="centripetal"||this.curveType==="chordal"){let d=this.curveType==="chordal"?.5:.25,m=Math.pow(c.distanceToSquared(f),d),v=Math.pow(f.distanceToSquared(u),d),p=Math.pow(u.distanceToSquared(h),d);v<1e-4&&(v=1),m<1e-4&&(m=v),p<1e-4&&(p=v),Zh.initNonuniformCatmullRom(c.x,f.x,u.x,h.x,m,v,p),Jh.initNonuniformCatmullRom(c.y,f.y,u.y,h.y,m,v,p),Kh.initNonuniformCatmullRom(c.z,f.z,u.z,h.z,m,v,p)}else this.curveType==="catmullrom"&&(Zh.initCatmullRom(c.x,f.x,u.x,h.x,this.tension),Jh.initCatmullRom(c.y,f.y,u.y,h.y,this.tension),Kh.initCatmullRom(c.z,f.z,u.z,h.z,this.tension));return n.set(Zh.calc(l),Jh.calc(l),Kh.calc(l)),n}copy(e){super.copy(e),this.points=[];for(let t=0,n=e.points.length;t<n;t++){let s=e.points[t];this.points.push(s.clone())}return this.closed=e.closed,this.curveType=e.curveType,this.tension=e.tension,this}toJSON(){let e=super.toJSON();e.points=[];for(let t=0,n=this.points.length;t<n;t++){let s=this.points[t];e.points.push(s.toArray())}return e.closed=this.closed,e.curveType=this.curveType,e.tension=this.tension,e}fromJSON(e){super.fromJSON(e),this.points=[];for(let t=0,n=e.points.length;t<n;t++){let s=e.points[t];this.points.push(new R().fromArray(s))}return this.closed=e.closed,this.curveType=e.curveType,this.tension=e.tension,this}};function Ip(i,e,t,n,s){let r=(n-e)*.5,a=(s-t)*.5,o=i*i,l=i*o;return(2*t-2*n+r+a)*l+(-3*t+3*n-2*r-a)*o+r*i+t}function tM(i,e){let t=1-i;return t*t*e}function nM(i,e){return 2*(1-i)*i*e}function iM(i,e){return i*i*e}function Hr(i,e,t,n){return tM(i,e)+nM(i,t)+iM(i,n)}function sM(i,e){let t=1-i;return t*t*t*e}function rM(i,e){let t=1-i;return 3*t*t*i*e}function aM(i,e){return 3*(1-i)*i*i*e}function oM(i,e){return i*i*i*e}function Gr(i,e,t,n,s){return sM(i,e)+rM(i,t)+aM(i,n)+oM(i,s)}var pa=class extends pn{constructor(e=new K,t=new K,n=new K,s=new K){super(),this.isCubicBezierCurve=!0,this.type="CubicBezierCurve",this.v0=e,this.v1=t,this.v2=n,this.v3=s}getPoint(e,t=new K){let n=t,s=this.v0,r=this.v1,a=this.v2,o=this.v3;return n.set(Gr(e,s.x,r.x,a.x,o.x),Gr(e,s.y,r.y,a.y,o.y)),n}copy(e){return super.copy(e),this.v0.copy(e.v0),this.v1.copy(e.v1),this.v2.copy(e.v2),this.v3.copy(e.v3),this}toJSON(){let e=super.toJSON();return e.v0=this.v0.toArray(),e.v1=this.v1.toArray(),e.v2=this.v2.toArray(),e.v3=this.v3.toArray(),e}fromJSON(e){return super.fromJSON(e),this.v0.fromArray(e.v0),this.v1.fromArray(e.v1),this.v2.fromArray(e.v2),this.v3.fromArray(e.v3),this}},Gl=class extends pn{constructor(e=new R,t=new R,n=new R,s=new R){super(),this.isCubicBezierCurve3=!0,this.type="CubicBezierCurve3",this.v0=e,this.v1=t,this.v2=n,this.v3=s}getPoint(e,t=new R){let n=t,s=this.v0,r=this.v1,a=this.v2,o=this.v3;return n.set(Gr(e,s.x,r.x,a.x,o.x),Gr(e,s.y,r.y,a.y,o.y),Gr(e,s.z,r.z,a.z,o.z)),n}copy(e){return super.copy(e),this.v0.copy(e.v0),this.v1.copy(e.v1),this.v2.copy(e.v2),this.v3.copy(e.v3),this}toJSON(){let e=super.toJSON();return e.v0=this.v0.toArray(),e.v1=this.v1.toArray(),e.v2=this.v2.toArray(),e.v3=this.v3.toArray(),e}fromJSON(e){return super.fromJSON(e),this.v0.fromArray(e.v0),this.v1.fromArray(e.v1),this.v2.fromArray(e.v2),this.v3.fromArray(e.v3),this}},ma=class extends pn{constructor(e=new K,t=new K){super(),this.isLineCurve=!0,this.type="LineCurve",this.v1=e,this.v2=t}getPoint(e,t=new K){let n=t;return e===1?n.copy(this.v2):(n.copy(this.v2).sub(this.v1),n.multiplyScalar(e).add(this.v1)),n}getPointAt(e,t){return this.getPoint(e,t)}getTangent(e,t=new K){return t.subVectors(this.v2,this.v1).normalize()}getTangentAt(e,t){return this.getTangent(e,t)}copy(e){return super.copy(e),this.v1.copy(e.v1),this.v2.copy(e.v2),this}toJSON(){let e=super.toJSON();return e.v1=this.v1.toArray(),e.v2=this.v2.toArray(),e}fromJSON(e){return super.fromJSON(e),this.v1.fromArray(e.v1),this.v2.fromArray(e.v2),this}},Wl=class extends pn{constructor(e=new R,t=new R){super(),this.isLineCurve3=!0,this.type="LineCurve3",this.v1=e,this.v2=t}getPoint(e,t=new R){let n=t;return e===1?n.copy(this.v2):(n.copy(this.v2).sub(this.v1),n.multiplyScalar(e).add(this.v1)),n}getPointAt(e,t){return this.getPoint(e,t)}getTangent(e,t=new R){return t.subVectors(this.v2,this.v1).normalize()}getTangentAt(e,t){return this.getTangent(e,t)}copy(e){return super.copy(e),this.v1.copy(e.v1),this.v2.copy(e.v2),this}toJSON(){let e=super.toJSON();return e.v1=this.v1.toArray(),e.v2=this.v2.toArray(),e}fromJSON(e){return super.fromJSON(e),this.v1.fromArray(e.v1),this.v2.fromArray(e.v2),this}},ga=class extends pn{constructor(e=new K,t=new K,n=new K){super(),this.isQuadraticBezierCurve=!0,this.type="QuadraticBezierCurve",this.v0=e,this.v1=t,this.v2=n}getPoint(e,t=new K){let n=t,s=this.v0,r=this.v1,a=this.v2;return n.set(Hr(e,s.x,r.x,a.x),Hr(e,s.y,r.y,a.y)),n}copy(e){return super.copy(e),this.v0.copy(e.v0),this.v1.copy(e.v1),this.v2.copy(e.v2),this}toJSON(){let e=super.toJSON();return e.v0=this.v0.toArray(),e.v1=this.v1.toArray(),e.v2=this.v2.toArray(),e}fromJSON(e){return super.fromJSON(e),this.v0.fromArray(e.v0),this.v1.fromArray(e.v1),this.v2.fromArray(e.v2),this}},va=class extends pn{constructor(e=new R,t=new R,n=new R){super(),this.isQuadraticBezierCurve3=!0,this.type="QuadraticBezierCurve3",this.v0=e,this.v1=t,this.v2=n}getPoint(e,t=new R){let n=t,s=this.v0,r=this.v1,a=this.v2;return n.set(Hr(e,s.x,r.x,a.x),Hr(e,s.y,r.y,a.y),Hr(e,s.z,r.z,a.z)),n}copy(e){return super.copy(e),this.v0.copy(e.v0),this.v1.copy(e.v1),this.v2.copy(e.v2),this}toJSON(){let e=super.toJSON();return e.v0=this.v0.toArray(),e.v1=this.v1.toArray(),e.v2=this.v2.toArray(),e}fromJSON(e){return super.fromJSON(e),this.v0.fromArray(e.v0),this.v1.fromArray(e.v1),this.v2.fromArray(e.v2),this}},_a=class extends pn{constructor(e=[]){super(),this.isSplineCurve=!0,this.type="SplineCurve",this.points=e}getPoint(e,t=new K){let n=t,s=this.points,r=(s.length-1)*e,a=Math.floor(r),o=r-a,l=s[a===0?a:a-1],c=s[a],h=s[a>s.length-2?s.length-1:a+1],f=s[a>s.length-3?s.length-1:a+2];return n.set(Ip(o,l.x,c.x,h.x,f.x),Ip(o,l.y,c.y,h.y,f.y)),n}copy(e){super.copy(e),this.points=[];for(let t=0,n=e.points.length;t<n;t++){let s=e.points[t];this.points.push(s.clone())}return this}toJSON(){let e=super.toJSON();e.points=[];for(let t=0,n=this.points.length;t<n;t++){let s=this.points[t];e.points.push(s.toArray())}return e}fromJSON(e){super.fromJSON(e),this.points=[];for(let t=0,n=e.points.length;t<n;t++){let s=e.points[t];this.points.push(new K().fromArray(s))}return this}},Xl=Object.freeze({__proto__:null,ArcCurve:Vl,CatmullRomCurve3:Hl,CubicBezierCurve:pa,CubicBezierCurve3:Gl,EllipseCurve:nr,LineCurve:ma,LineCurve3:Wl,QuadraticBezierCurve:ga,QuadraticBezierCurve3:va,SplineCurve:_a}),ql=class extends pn{constructor(){super(),this.type="CurvePath",this.curves=[],this.autoClose=!1}add(e){this.curves.push(e)}closePath(){let e=this.curves[0].getPoint(0),t=this.curves[this.curves.length-1].getPoint(1);if(!e.equals(t)){let n=e.isVector2===!0?"LineCurve":"LineCurve3";this.curves.push(new Xl[n](t,e))}return this}getPoint(e,t){let n=e*this.getLength(),s=this.getCurveLengths(),r=0;for(;r<s.length;){if(s[r]>=n){let a=s[r]-n,o=this.curves[r],l=o.getLength(),c=l===0?0:1-a/l;return o.getPointAt(c,t)}r++}return null}getLength(){let e=this.getCurveLengths();return e[e.length-1]}updateArcLengths(){this.needsUpdate=!0,this.cacheLengths=null,this.getCurveLengths()}getCurveLengths(){if(this.cacheLengths&&this.cacheLengths.length===this.curves.length)return this.cacheLengths;let e=[],t=0;for(let n=0,s=this.curves.length;n<s;n++)t+=this.curves[n].getLength(),e.push(t);return this.cacheLengths=e,e}getSpacedPoints(e=40){let t=[];for(let n=0;n<=e;n++)t.push(this.getPoint(n/e));return this.autoClose&&t.push(t[0]),t}getPoints(e=12){let t=[],n;for(let s=0,r=this.curves;s<r.length;s++){let a=r[s],o=a.isEllipseCurve?e*2:a.isLineCurve||a.isLineCurve3?1:a.isSplineCurve?e*a.points.length:e,l=a.getPoints(o);for(let c=0;c<l.length;c++){let h=l[c];n&&n.equals(h)||(t.push(h),n=h)}}return this.autoClose&&t.length>1&&!t[t.length-1].equals(t[0])&&t.push(t[0]),t}copy(e){super.copy(e),this.curves=[];for(let t=0,n=e.curves.length;t<n;t++){let s=e.curves[t];this.curves.push(s.clone())}return this.autoClose=e.autoClose,this}toJSON(){let e=super.toJSON();e.autoClose=this.autoClose,e.curves=[];for(let t=0,n=this.curves.length;t<n;t++){let s=this.curves[t];e.curves.push(s.toJSON())}return e}fromJSON(e){super.fromJSON(e),this.autoClose=e.autoClose,this.curves=[];for(let t=0,n=e.curves.length;t<n;t++){let s=e.curves[t];this.curves.push(new Xl[s.type]().fromJSON(s))}return this}},ls=class extends ql{constructor(e){super(),this.type="Path",this.currentPoint=new K,e&&this.setFromPoints(e)}setFromPoints(e){this.moveTo(e[0].x,e[0].y);for(let t=1,n=e.length;t<n;t++)this.lineTo(e[t].x,e[t].y);return this}moveTo(e,t){return this.currentPoint.set(e,t),this}lineTo(e,t){let n=new ma(this.currentPoint.clone(),new K(e,t));return this.curves.push(n),this.currentPoint.set(e,t),this}quadraticCurveTo(e,t,n,s){let r=new ga(this.currentPoint.clone(),new K(e,t),new K(n,s));return this.curves.push(r),this.currentPoint.set(n,s),this}bezierCurveTo(e,t,n,s,r,a){let o=new pa(this.currentPoint.clone(),new K(e,t),new K(n,s),new K(r,a));return this.curves.push(o),this.currentPoint.set(r,a),this}splineThru(e){let t=[this.currentPoint.clone()].concat(e),n=new _a(t);return this.curves.push(n),this.currentPoint.copy(e[e.length-1]),this}arc(e,t,n,s,r,a){let o=this.currentPoint.x,l=this.currentPoint.y;return this.absarc(e+o,t+l,n,s,r,a),this}absarc(e,t,n,s,r,a){return this.absellipse(e,t,n,n,s,r,a),this}ellipse(e,t,n,s,r,a,o,l){let c=this.currentPoint.x,h=this.currentPoint.y;return this.absellipse(e+c,t+h,n,s,r,a,o,l),this}absellipse(e,t,n,s,r,a,o,l){let c=new nr(e,t,n,s,r,a,o,l);if(this.curves.length>0){let f=c.getPoint(0);f.equals(this.currentPoint)||this.lineTo(f.x,f.y)}this.curves.push(c);let h=c.getPoint(1);return this.currentPoint.copy(h),this}copy(e){return super.copy(e),this.currentPoint.copy(e.currentPoint),this}toJSON(){let e=super.toJSON();return e.currentPoint=this.currentPoint.toArray(),e}fromJSON(e){return super.fromJSON(e),this.currentPoint.fromArray(e.currentPoint),this}},xa=class i extends Qe{constructor(e=[new K(0,-.5),new K(.5,0),new K(0,.5)],t=12,n=0,s=Math.PI*2){super(),this.type="LatheGeometry",this.parameters={points:e,segments:t,phiStart:n,phiLength:s},t=Math.floor(t),s=xt(s,0,Math.PI*2);let r=[],a=[],o=[],l=[],c=[],h=1/t,f=new R,u=new K,d=new R,m=new R,v=new R,p=0,g=0;for(let x=0;x<=e.length-1;x++)switch(x){case 0:p=e[x+1].x-e[x].x,g=e[x+1].y-e[x].y,d.x=g*1,d.y=-p,d.z=g*0,v.copy(d),d.normalize(),l.push(d.x,d.y,d.z);break;case e.length-1:l.push(v.x,v.y,v.z);break;default:p=e[x+1].x-e[x].x,g=e[x+1].y-e[x].y,d.x=g*1,d.y=-p,d.z=g*0,m.copy(d),d.x+=v.x,d.y+=v.y,d.z+=v.z,d.normalize(),l.push(d.x,d.y,d.z),v.copy(m)}for(let x=0;x<=t;x++){let _=n+x*h*s,y=Math.sin(_),P=Math.cos(_);for(let w=0;w<=e.length-1;w++){f.x=e[w].x*y,f.y=e[w].y,f.z=e[w].x*P,a.push(f.x,f.y,f.z),u.x=x/t,u.y=w/(e.length-1),o.push(u.x,u.y);let b=l[3*w+0]*y,L=l[3*w+1],k=l[3*w+0]*P;c.push(b,L,k)}}for(let x=0;x<t;x++)for(let _=0;_<e.length-1;_++){let y=_+x*e.length,P=y,w=y+e.length,b=y+e.length+1,L=y+1;r.push(P,w,L),r.push(b,L,w)}this.setIndex(r),this.setAttribute("position",new we(a,3)),this.setAttribute("uv",new we(o,2)),this.setAttribute("normal",new we(c,3))}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}static fromJSON(e){return new i(e.points,e.segments,e.phiStart,e.phiLength)}},Yl=class i extends xa{constructor(e=1,t=1,n=4,s=8){let r=new ls;r.absarc(0,-t/2,e,Math.PI*1.5,0),r.absarc(0,t/2,e,0,Math.PI*.5),super(r.getPoints(n),s),this.type="CapsuleGeometry",this.parameters={radius:e,length:t,capSegments:n,radialSegments:s}}static fromJSON(e){return new i(e.radius,e.length,e.capSegments,e.radialSegments)}},Ql=class i extends Qe{constructor(e=1,t=32,n=0,s=Math.PI*2){super(),this.type="CircleGeometry",this.parameters={radius:e,segments:t,thetaStart:n,thetaLength:s},t=Math.max(3,t);let r=[],a=[],o=[],l=[],c=new R,h=new K;a.push(0,0,0),o.push(0,0,1),l.push(.5,.5);for(let f=0,u=3;f<=t;f++,u+=3){let d=n+f/t*s;c.x=e*Math.cos(d),c.y=e*Math.sin(d),a.push(c.x,c.y,c.z),o.push(0,0,1),h.x=(a[u]/e+1)/2,h.y=(a[u+1]/e+1)/2,l.push(h.x,h.y)}for(let f=1;f<=t;f++)r.push(f,f+1,0);this.setIndex(r),this.setAttribute("position",new we(a,3)),this.setAttribute("normal",new we(o,3)),this.setAttribute("uv",new we(l,2))}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}static fromJSON(e){return new i(e.radius,e.segments,e.thetaStart,e.thetaLength)}},ir=class i extends Qe{constructor(e=1,t=1,n=1,s=32,r=1,a=!1,o=0,l=Math.PI*2){super(),this.type="CylinderGeometry",this.parameters={radiusTop:e,radiusBottom:t,height:n,radialSegments:s,heightSegments:r,openEnded:a,thetaStart:o,thetaLength:l};let c=this;s=Math.floor(s),r=Math.floor(r);let h=[],f=[],u=[],d=[],m=0,v=[],p=n/2,g=0;x(),a===!1&&(e>0&&_(!0),t>0&&_(!1)),this.setIndex(h),this.setAttribute("position",new we(f,3)),this.setAttribute("normal",new we(u,3)),this.setAttribute("uv",new we(d,2));function x(){let y=new R,P=new R,w=0,b=(t-e)/n;for(let L=0;L<=r;L++){let k=[],A=L/r,S=A*(t-e)+e;for(let F=0;F<=s;F++){let z=F/s,W=z*l+o,$=Math.sin(W),V=Math.cos(W);P.x=S*$,P.y=-A*n+p,P.z=S*V,f.push(P.x,P.y,P.z),y.set($,b,V).normalize(),u.push(y.x,y.y,y.z),d.push(z,1-A),k.push(m++)}v.push(k)}for(let L=0;L<s;L++)for(let k=0;k<r;k++){let A=v[k][L],S=v[k+1][L],F=v[k+1][L+1],z=v[k][L+1];e>0&&(h.push(A,S,z),w+=3),t>0&&(h.push(S,F,z),w+=3)}c.addGroup(g,w,0),g+=w}function _(y){let P=m,w=new K,b=new R,L=0,k=y===!0?e:t,A=y===!0?1:-1;for(let F=1;F<=s;F++)f.push(0,p*A,0),u.push(0,A,0),d.push(.5,.5),m++;let S=m;for(let F=0;F<=s;F++){let W=F/s*l+o,$=Math.cos(W),V=Math.sin(W);b.x=k*V,b.y=p*A,b.z=k*$,f.push(b.x,b.y,b.z),u.push(0,A,0),w.x=$*.5+.5,w.y=V*.5*A+.5,d.push(w.x,w.y),m++}for(let F=0;F<s;F++){let z=P+F,W=S+F;y===!0?h.push(W,W+1,z):h.push(W+1,W,z),L+=3}c.addGroup(g,L,y===!0?1:2),g+=L}}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}static fromJSON(e){return new i(e.radiusTop,e.radiusBottom,e.height,e.radialSegments,e.heightSegments,e.openEnded,e.thetaStart,e.thetaLength)}},Zl=class i extends ir{constructor(e=1,t=1,n=32,s=1,r=!1,a=0,o=Math.PI*2){super(0,e,t,n,s,r,a,o),this.type="ConeGeometry",this.parameters={radius:e,height:t,radialSegments:n,heightSegments:s,openEnded:r,thetaStart:a,thetaLength:o}}static fromJSON(e){return new i(e.radius,e.height,e.radialSegments,e.heightSegments,e.openEnded,e.thetaStart,e.thetaLength)}},Ci=class i extends Qe{constructor(e=[],t=[],n=1,s=0){super(),this.type="PolyhedronGeometry",this.parameters={vertices:e,indices:t,radius:n,detail:s};let r=[],a=[];o(s),c(n),h(),this.setAttribute("position",new we(r,3)),this.setAttribute("normal",new we(r.slice(),3)),this.setAttribute("uv",new we(a,2)),s===0?this.computeVertexNormals():this.normalizeNormals();function o(x){let _=new R,y=new R,P=new R;for(let w=0;w<t.length;w+=3)d(t[w+0],_),d(t[w+1],y),d(t[w+2],P),l(_,y,P,x)}function l(x,_,y,P){let w=P+1,b=[];for(let L=0;L<=w;L++){b[L]=[];let k=x.clone().lerp(y,L/w),A=_.clone().lerp(y,L/w),S=w-L;for(let F=0;F<=S;F++)F===0&&L===w?b[L][F]=k:b[L][F]=k.clone().lerp(A,F/S)}for(let L=0;L<w;L++)for(let k=0;k<2*(w-L)-1;k++){let A=Math.floor(k/2);k%2===0?(u(b[L][A+1]),u(b[L+1][A]),u(b[L][A])):(u(b[L][A+1]),u(b[L+1][A+1]),u(b[L+1][A]))}}function c(x){let _=new R;for(let y=0;y<r.length;y+=3)_.x=r[y+0],_.y=r[y+1],_.z=r[y+2],_.normalize().multiplyScalar(x),r[y+0]=_.x,r[y+1]=_.y,r[y+2]=_.z}function h(){let x=new R;for(let _=0;_<r.length;_+=3){x.x=r[_+0],x.y=r[_+1],x.z=r[_+2];let y=p(x)/2/Math.PI+.5,P=g(x)/Math.PI+.5;a.push(y,1-P)}m(),f()}function f(){for(let x=0;x<a.length;x+=6){let _=a[x+0],y=a[x+2],P=a[x+4],w=Math.max(_,y,P),b=Math.min(_,y,P);w>.9&&b<.1&&(_<.2&&(a[x+0]+=1),y<.2&&(a[x+2]+=1),P<.2&&(a[x+4]+=1))}}function u(x){r.push(x.x,x.y,x.z)}function d(x,_){let y=x*3;_.x=e[y+0],_.y=e[y+1],_.z=e[y+2]}function m(){let x=new R,_=new R,y=new R,P=new R,w=new K,b=new K,L=new K;for(let k=0,A=0;k<r.length;k+=9,A+=6){x.set(r[k+0],r[k+1],r[k+2]),_.set(r[k+3],r[k+4],r[k+5]),y.set(r[k+6],r[k+7],r[k+8]),w.set(a[A+0],a[A+1]),b.set(a[A+2],a[A+3]),L.set(a[A+4],a[A+5]),P.copy(x).add(_).add(y).divideScalar(3);let S=p(P);v(w,A+0,x,S),v(b,A+2,_,S),v(L,A+4,y,S)}}function v(x,_,y,P){P<0&&x.x===1&&(a[_]=x.x-1),y.x===0&&y.z===0&&(a[_]=P/2/Math.PI+.5)}function p(x){return Math.atan2(x.z,-x.x)}function g(x){return Math.atan2(-x.y,Math.sqrt(x.x*x.x+x.z*x.z))}}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}static fromJSON(e){return new i(e.vertices,e.indices,e.radius,e.details)}},Jl=class i extends Ci{constructor(e=1,t=0){let n=(1+Math.sqrt(5))/2,s=1/n,r=[-1,-1,-1,-1,-1,1,-1,1,-1,-1,1,1,1,-1,-1,1,-1,1,1,1,-1,1,1,1,0,-s,-n,0,-s,n,0,s,-n,0,s,n,-s,-n,0,-s,n,0,s,-n,0,s,n,0,-n,0,-s,n,0,-s,-n,0,s,n,0,s],a=[3,11,7,3,7,15,3,15,13,7,19,17,7,17,6,7,6,15,17,4,8,17,8,10,17,10,6,8,0,16,8,16,2,8,2,10,0,12,1,0,1,18,0,18,16,6,10,2,6,2,13,6,13,15,2,16,18,2,18,3,2,3,13,18,1,9,18,9,11,18,11,3,4,14,12,4,12,0,4,0,8,11,9,5,11,5,19,11,19,7,19,5,14,19,14,4,19,4,17,1,12,14,1,14,5,1,5,9];super(r,a,e,t),this.type="DodecahedronGeometry",this.parameters={radius:e,detail:t}}static fromJSON(e){return new i(e.radius,e.detail)}},Co=new R,Ro=new R,$h=new R,Io=new Vn,Kl=class extends Qe{constructor(e=null,t=1){if(super(),this.type="EdgesGeometry",this.parameters={geometry:e,thresholdAngle:t},e!==null){let s=Math.pow(10,4),r=Math.cos(es*t),a=e.getIndex(),o=e.getAttribute("position"),l=a?a.count:o.count,c=[0,0,0],h=["a","b","c"],f=new Array(3),u={},d=[];for(let m=0;m<l;m+=3){a?(c[0]=a.getX(m),c[1]=a.getX(m+1),c[2]=a.getX(m+2)):(c[0]=m,c[1]=m+1,c[2]=m+2);let{a:v,b:p,c:g}=Io;if(v.fromBufferAttribute(o,c[0]),p.fromBufferAttribute(o,c[1]),g.fromBufferAttribute(o,c[2]),Io.getNormal($h),f[0]=`${Math.round(v.x*s)},${Math.round(v.y*s)},${Math.round(v.z*s)}`,f[1]=`${Math.round(p.x*s)},${Math.round(p.y*s)},${Math.round(p.z*s)}`,f[2]=`${Math.round(g.x*s)},${Math.round(g.y*s)},${Math.round(g.z*s)}`,!(f[0]===f[1]||f[1]===f[2]||f[2]===f[0]))for(let x=0;x<3;x++){let _=(x+1)%3,y=f[x],P=f[_],w=Io[h[x]],b=Io[h[_]],L=`${y}_${P}`,k=`${P}_${y}`;k in u&&u[k]?($h.dot(u[k].normal)<=r&&(d.push(w.x,w.y,w.z),d.push(b.x,b.y,b.z)),u[k]=null):L in u||(u[L]={index0:c[x],index1:c[_],normal:$h.clone()})}}for(let m in u)if(u[m]){let{index0:v,index1:p}=u[m];Co.fromBufferAttribute(o,v),Ro.fromBufferAttribute(o,p),d.push(Co.x,Co.y,Co.z),d.push(Ro.x,Ro.y,Ro.z)}this.setAttribute("position",new we(d,3))}}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}},Nn=class extends ls{constructor(e){super(e),this.uuid=un(),this.type="Shape",this.holes=[]}getPointsHoles(e){let t=[];for(let n=0,s=this.holes.length;n<s;n++)t[n]=this.holes[n].getPoints(e);return t}extractPoints(e){return{shape:this.getPoints(e),holes:this.getPointsHoles(e)}}copy(e){super.copy(e),this.holes=[];for(let t=0,n=e.holes.length;t<n;t++){let s=e.holes[t];this.holes.push(s.clone())}return this}toJSON(){let e=super.toJSON();e.uuid=this.uuid,e.holes=[];for(let t=0,n=this.holes.length;t<n;t++){let s=this.holes[t];e.holes.push(s.toJSON())}return e}fromJSON(e){super.fromJSON(e),this.uuid=e.uuid,this.holes=[];for(let t=0,n=e.holes.length;t<n;t++){let s=e.holes[t];this.holes.push(new ls().fromJSON(s))}return this}},lM={triangulate:function(i,e,t=2){let n=e&&e.length,s=n?e[0]*t:i.length,r=s0(i,0,s,t,!0),a=[];if(!r||r.next===r.prev)return a;let o,l,c,h,f,u,d;if(n&&(r=dM(i,e,r,t)),i.length>80*t){o=c=i[0],l=h=i[1];for(let m=t;m<s;m+=t)f=i[m],u=i[m+1],f<o&&(o=f),u<l&&(l=u),f>c&&(c=f),u>h&&(h=u);d=Math.max(c-o,h-l),d=d!==0?32767/d:0}return Aa(r,a,t,o,l,d,0),a}};function s0(i,e,t,n,s){let r,a;if(s===bM(i,e,t,n)>0)for(r=e;r<t;r+=n)a=Lp(r,i[r],i[r+1],a);else for(r=t-n;r>=e;r-=n)a=Lp(r,i[r],i[r+1],a);return a&&Gc(a,a.next)&&(Ma(a),a=a.next),a}function cs(i,e){if(!i)return i;e||(e=i);let t=i,n;do if(n=!1,!t.steiner&&(Gc(t,t.next)||gt(t.prev,t,t.next)===0)){if(Ma(t),t=e=t.prev,t===t.next)break;n=!0}else t=t.next;while(n||t!==e);return e}function Aa(i,e,t,n,s,r,a){if(!i)return;!a&&r&&_M(i,n,s,r);let o=i,l,c;for(;i.prev!==i.next;){if(l=i.prev,c=i.next,r?hM(i,n,s,r):cM(i)){e.push(l.i/t|0),e.push(i.i/t|0),e.push(c.i/t|0),Ma(i),i=c.next,o=c.next;continue}if(i=c,i===o){a?a===1?(i=uM(cs(i),e,t),Aa(i,e,t,n,s,r,2)):a===2&&fM(i,e,t,n,s,r):Aa(cs(i),e,t,n,s,r,1);break}}}function cM(i){let e=i.prev,t=i,n=i.next;if(gt(e,t,n)>=0)return!1;let s=e.x,r=t.x,a=n.x,o=e.y,l=t.y,c=n.y,h=s<r?s<a?s:a:r<a?r:a,f=o<l?o<c?o:c:l<c?l:c,u=s>r?s>a?s:a:r>a?r:a,d=o>l?o>c?o:c:l>c?l:c,m=n.next;for(;m!==e;){if(m.x>=h&&m.x<=u&&m.y>=f&&m.y<=d&&Gs(s,o,r,l,a,c,m.x,m.y)&&gt(m.prev,m,m.next)>=0)return!1;m=m.next}return!0}function hM(i,e,t,n){let s=i.prev,r=i,a=i.next;if(gt(s,r,a)>=0)return!1;let o=s.x,l=r.x,c=a.x,h=s.y,f=r.y,u=a.y,d=o<l?o<c?o:c:l<c?l:c,m=h<f?h<u?h:u:f<u?f:u,v=o>l?o>c?o:c:l>c?l:c,p=h>f?h>u?h:u:f>u?f:u,g=Du(d,m,e,t,n),x=Du(v,p,e,t,n),_=i.prevZ,y=i.nextZ;for(;_&&_.z>=g&&y&&y.z<=x;){if(_.x>=d&&_.x<=v&&_.y>=m&&_.y<=p&&_!==s&&_!==a&&Gs(o,h,l,f,c,u,_.x,_.y)&&gt(_.prev,_,_.next)>=0||(_=_.prevZ,y.x>=d&&y.x<=v&&y.y>=m&&y.y<=p&&y!==s&&y!==a&&Gs(o,h,l,f,c,u,y.x,y.y)&&gt(y.prev,y,y.next)>=0))return!1;y=y.nextZ}for(;_&&_.z>=g;){if(_.x>=d&&_.x<=v&&_.y>=m&&_.y<=p&&_!==s&&_!==a&&Gs(o,h,l,f,c,u,_.x,_.y)&&gt(_.prev,_,_.next)>=0)return!1;_=_.prevZ}for(;y&&y.z<=x;){if(y.x>=d&&y.x<=v&&y.y>=m&&y.y<=p&&y!==s&&y!==a&&Gs(o,h,l,f,c,u,y.x,y.y)&&gt(y.prev,y,y.next)>=0)return!1;y=y.nextZ}return!0}function uM(i,e,t){let n=i;do{let s=n.prev,r=n.next.next;!Gc(s,r)&&r0(s,n,n.next,r)&&ya(s,r)&&ya(r,s)&&(e.push(s.i/t|0),e.push(n.i/t|0),e.push(r.i/t|0),Ma(n),Ma(n.next),n=i=r),n=n.next}while(n!==i);return cs(n)}function fM(i,e,t,n,s,r){let a=i;do{let o=a.next.next;for(;o!==a.prev;){if(a.i!==o.i&&yM(a,o)){let l=a0(a,o);a=cs(a,a.next),l=cs(l,l.next),Aa(a,e,t,n,s,r,0),Aa(l,e,t,n,s,r,0);return}o=o.next}a=a.next}while(a!==i)}function dM(i,e,t,n){let s=[],r,a,o,l,c;for(r=0,a=e.length;r<a;r++)o=e[r]*n,l=r<a-1?e[r+1]*n:i.length,c=s0(i,o,l,n,!1),c===c.next&&(c.steiner=!0),s.push(AM(c));for(s.sort(pM),r=0;r<s.length;r++)t=mM(s[r],t);return t}function pM(i,e){return i.x-e.x}function mM(i,e){let t=gM(i,e);if(!t)return e;let n=a0(t,i);return cs(n,n.next),cs(t,t.next)}function gM(i,e){let t=e,n=-1/0,s,r=i.x,a=i.y;do{if(a<=t.y&&a>=t.next.y&&t.next.y!==t.y){let u=t.x+(a-t.y)*(t.next.x-t.x)/(t.next.y-t.y);if(u<=r&&u>n&&(n=u,s=t.x<t.next.x?t:t.next,u===r))return s}t=t.next}while(t!==e);if(!s)return null;let o=s,l=s.x,c=s.y,h=1/0,f;t=s;do r>=t.x&&t.x>=l&&r!==t.x&&Gs(a<c?r:n,a,l,c,a<c?n:r,a,t.x,t.y)&&(f=Math.abs(a-t.y)/(r-t.x),ya(t,i)&&(f<h||f===h&&(t.x>s.x||t.x===s.x&&vM(s,t)))&&(s=t,h=f)),t=t.next;while(t!==o);return s}function vM(i,e){return gt(i.prev,i,e.prev)<0&&gt(e.next,i,i.next)<0}function _M(i,e,t,n){let s=i;do s.z===0&&(s.z=Du(s.x,s.y,e,t,n)),s.prevZ=s.prev,s.nextZ=s.next,s=s.next;while(s!==i);s.prevZ.nextZ=null,s.prevZ=null,xM(s)}function xM(i){let e,t,n,s,r,a,o,l,c=1;do{for(t=i,i=null,r=null,a=0;t;){for(a++,n=t,o=0,e=0;e<c&&(o++,n=n.nextZ,!!n);e++);for(l=c;o>0||l>0&&n;)o!==0&&(l===0||!n||t.z<=n.z)?(s=t,t=t.nextZ,o--):(s=n,n=n.nextZ,l--),r?r.nextZ=s:i=s,s.prevZ=r,r=s;t=n}r.nextZ=null,c*=2}while(a>1);return i}function Du(i,e,t,n,s){return i=(i-t)*s|0,e=(e-n)*s|0,i=(i|i<<8)&16711935,i=(i|i<<4)&252645135,i=(i|i<<2)&858993459,i=(i|i<<1)&1431655765,e=(e|e<<8)&16711935,e=(e|e<<4)&252645135,e=(e|e<<2)&858993459,e=(e|e<<1)&1431655765,i|e<<1}function AM(i){let e=i,t=i;do(e.x<t.x||e.x===t.x&&e.y<t.y)&&(t=e),e=e.next;while(e!==i);return t}function Gs(i,e,t,n,s,r,a,o){return(s-a)*(e-o)>=(i-a)*(r-o)&&(i-a)*(n-o)>=(t-a)*(e-o)&&(t-a)*(r-o)>=(s-a)*(n-o)}function yM(i,e){return i.next.i!==e.i&&i.prev.i!==e.i&&!MM(i,e)&&(ya(i,e)&&ya(e,i)&&SM(i,e)&&(gt(i.prev,i,e.prev)||gt(i,e.prev,e))||Gc(i,e)&&gt(i.prev,i,i.next)>0&&gt(e.prev,e,e.next)>0)}function gt(i,e,t){return(e.y-i.y)*(t.x-e.x)-(e.x-i.x)*(t.y-e.y)}function Gc(i,e){return i.x===e.x&&i.y===e.y}function r0(i,e,t,n){let s=Po(gt(i,e,t)),r=Po(gt(i,e,n)),a=Po(gt(t,n,i)),o=Po(gt(t,n,e));return!!(s!==r&&a!==o||s===0&&Lo(i,t,e)||r===0&&Lo(i,n,e)||a===0&&Lo(t,i,n)||o===0&&Lo(t,e,n))}function Lo(i,e,t){return e.x<=Math.max(i.x,t.x)&&e.x>=Math.min(i.x,t.x)&&e.y<=Math.max(i.y,t.y)&&e.y>=Math.min(i.y,t.y)}function Po(i){return i>0?1:i<0?-1:0}function MM(i,e){let t=i;do{if(t.i!==i.i&&t.next.i!==i.i&&t.i!==e.i&&t.next.i!==e.i&&r0(t,t.next,i,e))return!0;t=t.next}while(t!==i);return!1}function ya(i,e){return gt(i.prev,i,i.next)<0?gt(i,e,i.next)>=0&&gt(i,i.prev,e)>=0:gt(i,e,i.prev)<0||gt(i,i.next,e)<0}function SM(i,e){let t=i,n=!1,s=(i.x+e.x)/2,r=(i.y+e.y)/2;do t.y>r!=t.next.y>r&&t.next.y!==t.y&&s<(t.next.x-t.x)*(r-t.y)/(t.next.y-t.y)+t.x&&(n=!n),t=t.next;while(t!==i);return n}function a0(i,e){let t=new Uu(i.i,i.x,i.y),n=new Uu(e.i,e.x,e.y),s=i.next,r=e.prev;return i.next=e,e.prev=i,t.next=s,s.prev=t,n.next=t,t.prev=n,r.next=n,n.prev=r,n}function Lp(i,e,t,n){let s=new Uu(i,e,t);return n?(s.next=n.next,s.prev=n,n.next.prev=s,n.next=s):(s.prev=s,s.next=s),s}function Ma(i){i.next.prev=i.prev,i.prev.next=i.next,i.prevZ&&(i.prevZ.nextZ=i.nextZ),i.nextZ&&(i.nextZ.prevZ=i.prevZ)}function Uu(i,e,t){this.i=i,this.x=e,this.y=t,this.prev=null,this.next=null,this.z=0,this.prevZ=null,this.nextZ=null,this.steiner=!1}function bM(i,e,t,n){let s=0;for(let r=e,a=t-n;r<t;r+=n)s+=(i[a]-i[r])*(i[r+1]+i[a+1]),a=r;return s}var Wn=class i{static area(e){let t=e.length,n=0;for(let s=t-1,r=0;r<t;s=r++)n+=e[s].x*e[r].y-e[r].x*e[s].y;return n*.5}static isClockWise(e){return i.area(e)<0}static triangulateShape(e,t){let n=[],s=[],r=[];Pp(e),Dp(n,e);let a=e.length;t.forEach(Pp);for(let l=0;l<t.length;l++)s.push(a),a+=t[l].length,Dp(n,t[l]);let o=lM.triangulate(n,s);for(let l=0;l<o.length;l+=3)r.push(o.slice(l,l+3));return r}};function Pp(i){let e=i.length;e>2&&i[e-1].equals(i[0])&&i.pop()}function Dp(i,e){for(let t=0;t<e.length;t++)i.push(e[t].x),i.push(e[t].y)}var sr=class i extends Qe{constructor(e=new Nn([new K(.5,.5),new K(-.5,.5),new K(-.5,-.5),new K(.5,-.5)]),t={}){super(),this.type="ExtrudeGeometry",this.parameters={shapes:e,options:t},e=Array.isArray(e)?e:[e];let n=this,s=[],r=[];for(let o=0,l=e.length;o<l;o++){let c=e[o];a(c)}this.setAttribute("position",new we(s,3)),this.setAttribute("uv",new we(r,2)),this.computeVertexNormals();function a(o){let l=[],c=t.curveSegments!==void 0?t.curveSegments:12,h=t.steps!==void 0?t.steps:1,f=t.depth!==void 0?t.depth:1,u=t.bevelEnabled!==void 0?t.bevelEnabled:!0,d=t.bevelThickness!==void 0?t.bevelThickness:.2,m=t.bevelSize!==void 0?t.bevelSize:d-.1,v=t.bevelOffset!==void 0?t.bevelOffset:0,p=t.bevelSegments!==void 0?t.bevelSegments:3,g=t.extrudePath,x=t.UVGenerator!==void 0?t.UVGenerator:EM,_,y=!1,P,w,b,L;g&&(_=g.getSpacedPoints(h),y=!0,u=!1,P=g.computeFrenetFrames(h,!1),w=new R,b=new R,L=new R),u||(p=0,d=0,m=0,v=0);let k=o.extractPoints(c),A=k.shape,S=k.holes;if(!Wn.isClockWise(A)){A=A.reverse();for(let te=0,I=S.length;te<I;te++){let ue=S[te];Wn.isClockWise(ue)&&(S[te]=ue.reverse())}}let z=Wn.triangulateShape(A,S),W=A;for(let te=0,I=S.length;te<I;te++){let ue=S[te];A=A.concat(ue)}function $(te,I,ue){return I||console.error("THREE.ExtrudeGeometry: vec does not exist"),te.clone().addScaledVector(I,ue)}let V=A.length,se=z.length;function X(te,I,ue){let he,ae,fe,De=te.x-I.x,xe=te.y-I.y,C=ue.x-te.x,M=ue.y-te.y,B=De*De+xe*xe,Z=De*M-xe*C;if(Math.abs(Z)>Number.EPSILON){let ne=Math.sqrt(B),J=Math.sqrt(C*C+M*M),Ce=I.x-xe/ne,pe=I.y+De/ne,Me=ue.x-M/J,$e=ue.y+C/J,oe=((Me-Ce)*M-($e-pe)*C)/(De*M-xe*C);he=Ce+De*oe-te.x,ae=pe+xe*oe-te.y;let Se=he*he+ae*ae;if(Se<=2)return new K(he,ae);fe=Math.sqrt(Se/2)}else{let ne=!1;De>Number.EPSILON?C>Number.EPSILON&&(ne=!0):De<-Number.EPSILON?C<-Number.EPSILON&&(ne=!0):Math.sign(xe)===Math.sign(M)&&(ne=!0),ne?(he=-xe,ae=De,fe=Math.sqrt(B)):(he=De,ae=xe,fe=Math.sqrt(B/2))}return new K(he/fe,ae/fe)}let j=[];for(let te=0,I=W.length,ue=I-1,he=te+1;te<I;te++,ue++,he++)ue===I&&(ue=0),he===I&&(he=0),j[te]=X(W[te],W[ue],W[he]);let ee=[],ce,Ne=j.concat();for(let te=0,I=S.length;te<I;te++){let ue=S[te];ce=[];for(let he=0,ae=ue.length,fe=ae-1,De=he+1;he<ae;he++,fe++,De++)fe===ae&&(fe=0),De===ae&&(De=0),ce[he]=X(ue[he],ue[fe],ue[De]);ee.push(ce),Ne=Ne.concat(ce)}for(let te=0;te<p;te++){let I=te/p,ue=d*Math.cos(I*Math.PI/2),he=m*Math.sin(I*Math.PI/2)+v;for(let ae=0,fe=W.length;ae<fe;ae++){let De=$(W[ae],j[ae],he);ge(De.x,De.y,-ue)}for(let ae=0,fe=S.length;ae<fe;ae++){let De=S[ae];ce=ee[ae];for(let xe=0,C=De.length;xe<C;xe++){let M=$(De[xe],ce[xe],he);ge(M.x,M.y,-ue)}}}let Ke=m+v;for(let te=0;te<V;te++){let I=u?$(A[te],Ne[te],Ke):A[te];y?(b.copy(P.normals[0]).multiplyScalar(I.x),w.copy(P.binormals[0]).multiplyScalar(I.y),L.copy(_[0]).add(b).add(w),ge(L.x,L.y,L.z)):ge(I.x,I.y,0)}for(let te=1;te<=h;te++)for(let I=0;I<V;I++){let ue=u?$(A[I],Ne[I],Ke):A[I];y?(b.copy(P.normals[te]).multiplyScalar(ue.x),w.copy(P.binormals[te]).multiplyScalar(ue.y),L.copy(_[te]).add(b).add(w),ge(L.x,L.y,L.z)):ge(ue.x,ue.y,f/h*te)}for(let te=p-1;te>=0;te--){let I=te/p,ue=d*Math.cos(I*Math.PI/2),he=m*Math.sin(I*Math.PI/2)+v;for(let ae=0,fe=W.length;ae<fe;ae++){let De=$(W[ae],j[ae],he);ge(De.x,De.y,f+ue)}for(let ae=0,fe=S.length;ae<fe;ae++){let De=S[ae];ce=ee[ae];for(let xe=0,C=De.length;xe<C;xe++){let M=$(De[xe],ce[xe],he);y?ge(M.x,M.y+_[h-1].y,_[h-1].x+ue):ge(M.x,M.y,f+ue)}}}Q(),re();function Q(){let te=s.length/3;if(u){let I=0,ue=V*I;for(let he=0;he<se;he++){let ae=z[he];Be(ae[2]+ue,ae[1]+ue,ae[0]+ue)}I=h+p*2,ue=V*I;for(let he=0;he<se;he++){let ae=z[he];Be(ae[0]+ue,ae[1]+ue,ae[2]+ue)}}else{for(let I=0;I<se;I++){let ue=z[I];Be(ue[2],ue[1],ue[0])}for(let I=0;I<se;I++){let ue=z[I];Be(ue[0]+V*h,ue[1]+V*h,ue[2]+V*h)}}n.addGroup(te,s.length/3-te,0)}function re(){let te=s.length/3,I=0;be(W,I),I+=W.length;for(let ue=0,he=S.length;ue<he;ue++){let ae=S[ue];be(ae,I),I+=ae.length}n.addGroup(te,s.length/3-te,1)}function be(te,I){let ue=te.length;for(;--ue>=0;){let he=ue,ae=ue-1;ae<0&&(ae=te.length-1);for(let fe=0,De=h+p*2;fe<De;fe++){let xe=V*fe,C=V*(fe+1),M=I+he+xe,B=I+ae+xe,Z=I+ae+C,ne=I+he+C;Fe(M,B,Z,ne)}}}function ge(te,I,ue){l.push(te),l.push(I),l.push(ue)}function Be(te,I,ue){Ge(te),Ge(I),Ge(ue);let he=s.length/3,ae=x.generateTopUV(n,s,he-3,he-2,he-1);Ze(ae[0]),Ze(ae[1]),Ze(ae[2])}function Fe(te,I,ue,he){Ge(te),Ge(I),Ge(he),Ge(I),Ge(ue),Ge(he);let ae=s.length/3,fe=x.generateSideWallUV(n,s,ae-6,ae-3,ae-2,ae-1);Ze(fe[0]),Ze(fe[1]),Ze(fe[3]),Ze(fe[1]),Ze(fe[2]),Ze(fe[3])}function Ge(te){s.push(l[te*3+0]),s.push(l[te*3+1]),s.push(l[te*3+2])}function Ze(te){r.push(te.x),r.push(te.y)}}}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}toJSON(){let e=super.toJSON(),t=this.parameters.shapes,n=this.parameters.options;return wM(t,n,e)}static fromJSON(e,t){let n=[];for(let r=0,a=e.shapes.length;r<a;r++){let o=t[e.shapes[r]];n.push(o)}let s=e.options.extrudePath;return s!==void 0&&(e.options.extrudePath=new Xl[s.type]().fromJSON(s)),new i(n,e.options)}},EM={generateTopUV:function(i,e,t,n,s){let r=e[t*3],a=e[t*3+1],o=e[n*3],l=e[n*3+1],c=e[s*3],h=e[s*3+1];return[new K(r,a),new K(o,l),new K(c,h)]},generateSideWallUV:function(i,e,t,n,s,r){let a=e[t*3],o=e[t*3+1],l=e[t*3+2],c=e[n*3],h=e[n*3+1],f=e[n*3+2],u=e[s*3],d=e[s*3+1],m=e[s*3+2],v=e[r*3],p=e[r*3+1],g=e[r*3+2];return Math.abs(o-h)<Math.abs(a-c)?[new K(a,1-l),new K(c,1-f),new K(u,1-m),new K(v,1-g)]:[new K(o,1-l),new K(h,1-f),new K(d,1-m),new K(p,1-g)]}};function wM(i,e,t){if(t.shapes=[],Array.isArray(i))for(let n=0,s=i.length;n<s;n++){let r=i[n];t.shapes.push(r.uuid)}else t.shapes.push(i.uuid);return t.options=Object.assign({},e),e.extrudePath!==void 0&&(t.options.extrudePath=e.extrudePath.toJSON()),t}var $l=class i extends Ci{constructor(e=1,t=0){let n=(1+Math.sqrt(5))/2,s=[-1,n,0,1,n,0,-1,-n,0,1,-n,0,0,-1,n,0,1,n,0,-1,-n,0,1,-n,n,0,-1,n,0,1,-n,0,-1,-n,0,1],r=[0,11,5,0,5,1,0,1,7,0,7,10,0,10,11,1,5,9,5,11,4,11,10,2,10,7,6,7,1,8,3,9,4,3,4,2,3,2,6,3,6,8,3,8,9,4,9,5,2,4,11,6,2,10,8,6,7,9,8,1];super(s,r,e,t),this.type="IcosahedronGeometry",this.parameters={radius:e,detail:t}}static fromJSON(e){return new i(e.radius,e.detail)}},Sa=class i extends Ci{constructor(e=1,t=0){let n=[1,0,0,-1,0,0,0,1,0,0,-1,0,0,0,1,0,0,-1],s=[0,2,4,0,4,3,0,3,5,0,5,2,1,2,5,1,5,3,1,3,4,1,4,2];super(n,s,e,t),this.type="OctahedronGeometry",this.parameters={radius:e,detail:t}}static fromJSON(e){return new i(e.radius,e.detail)}},jl=class i extends Qe{constructor(e=.5,t=1,n=32,s=1,r=0,a=Math.PI*2){super(),this.type="RingGeometry",this.parameters={innerRadius:e,outerRadius:t,thetaSegments:n,phiSegments:s,thetaStart:r,thetaLength:a},n=Math.max(3,n),s=Math.max(1,s);let o=[],l=[],c=[],h=[],f=e,u=(t-e)/s,d=new R,m=new K;for(let v=0;v<=s;v++){for(let p=0;p<=n;p++){let g=r+p/n*a;d.x=f*Math.cos(g),d.y=f*Math.sin(g),l.push(d.x,d.y,d.z),c.push(0,0,1),m.x=(d.x/t+1)/2,m.y=(d.y/t+1)/2,h.push(m.x,m.y)}f+=u}for(let v=0;v<s;v++){let p=v*(n+1);for(let g=0;g<n;g++){let x=g+p,_=x,y=x+n+1,P=x+n+2,w=x+1;o.push(_,y,w),o.push(y,P,w)}}this.setIndex(o),this.setAttribute("position",new we(l,3)),this.setAttribute("normal",new we(c,3)),this.setAttribute("uv",new we(h,2))}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}static fromJSON(e){return new i(e.innerRadius,e.outerRadius,e.thetaSegments,e.phiSegments,e.thetaStart,e.thetaLength)}},rr=class i extends Qe{constructor(e=new Nn([new K(0,.5),new K(-.5,-.5),new K(.5,-.5)]),t=12){super(),this.type="ShapeGeometry",this.parameters={shapes:e,curveSegments:t};let n=[],s=[],r=[],a=[],o=0,l=0;if(Array.isArray(e)===!1)c(e);else for(let h=0;h<e.length;h++)c(e[h]),this.addGroup(o,l,h),o+=l,l=0;this.setIndex(n),this.setAttribute("position",new we(s,3)),this.setAttribute("normal",new we(r,3)),this.setAttribute("uv",new we(a,2));function c(h){let f=s.length/3,u=h.extractPoints(t),d=u.shape,m=u.holes;Wn.isClockWise(d)===!1&&(d=d.reverse());for(let p=0,g=m.length;p<g;p++){let x=m[p];Wn.isClockWise(x)===!0&&(m[p]=x.reverse())}let v=Wn.triangulateShape(d,m);for(let p=0,g=m.length;p<g;p++){let x=m[p];d=d.concat(x)}for(let p=0,g=d.length;p<g;p++){let x=d[p];s.push(x.x,x.y,0),r.push(0,0,1),a.push(x.x,x.y)}for(let p=0,g=v.length;p<g;p++){let x=v[p],_=x[0]+f,y=x[1]+f,P=x[2]+f;n.push(_,y,P),l+=3}}}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}toJSON(){let e=super.toJSON(),t=this.parameters.shapes;return TM(t,e)}static fromJSON(e,t){let n=[];for(let s=0,r=e.shapes.length;s<r;s++){let a=t[e.shapes[s]];n.push(a)}return new i(n,e.curveSegments)}};function TM(i,e){if(e.shapes=[],Array.isArray(i))for(let t=0,n=i.length;t<n;t++){let s=i[t];e.shapes.push(s.uuid)}else e.shapes.push(i.uuid);return e}var ba=class i extends Qe{constructor(e=1,t=32,n=16,s=0,r=Math.PI*2,a=0,o=Math.PI){super(),this.type="SphereGeometry",this.parameters={radius:e,widthSegments:t,heightSegments:n,phiStart:s,phiLength:r,thetaStart:a,thetaLength:o},t=Math.max(3,Math.floor(t)),n=Math.max(2,Math.floor(n));let l=Math.min(a+o,Math.PI),c=0,h=[],f=new R,u=new R,d=[],m=[],v=[],p=[];for(let g=0;g<=n;g++){let x=[],_=g/n,y=0;g===0&&a===0?y=.5/t:g===n&&l===Math.PI&&(y=-.5/t);for(let P=0;P<=t;P++){let w=P/t;f.x=-e*Math.cos(s+w*r)*Math.sin(a+_*o),f.y=e*Math.cos(a+_*o),f.z=e*Math.sin(s+w*r)*Math.sin(a+_*o),m.push(f.x,f.y,f.z),u.copy(f).normalize(),v.push(u.x,u.y,u.z),p.push(w+y,1-_),x.push(c++)}h.push(x)}for(let g=0;g<n;g++)for(let x=0;x<t;x++){let _=h[g][x+1],y=h[g][x],P=h[g+1][x],w=h[g+1][x+1];(g!==0||a>0)&&d.push(_,y,w),(g!==n-1||l<Math.PI)&&d.push(y,P,w)}this.setIndex(d),this.setAttribute("position",new we(m,3)),this.setAttribute("normal",new we(v,3)),this.setAttribute("uv",new we(p,2))}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}static fromJSON(e){return new i(e.radius,e.widthSegments,e.heightSegments,e.phiStart,e.phiLength,e.thetaStart,e.thetaLength)}},ec=class i extends Ci{constructor(e=1,t=0){let n=[1,1,1,-1,-1,1,-1,1,-1,1,-1,-1],s=[2,1,0,0,3,2,1,3,0,2,3,1];super(n,s,e,t),this.type="TetrahedronGeometry",this.parameters={radius:e,detail:t}}static fromJSON(e){return new i(e.radius,e.detail)}},tc=class i extends Qe{constructor(e=1,t=.4,n=12,s=48,r=Math.PI*2){super(),this.type="TorusGeometry",this.parameters={radius:e,tube:t,radialSegments:n,tubularSegments:s,arc:r},n=Math.floor(n),s=Math.floor(s);let a=[],o=[],l=[],c=[],h=new R,f=new R,u=new R;for(let d=0;d<=n;d++)for(let m=0;m<=s;m++){let v=m/s*r,p=d/n*Math.PI*2;f.x=(e+t*Math.cos(p))*Math.cos(v),f.y=(e+t*Math.cos(p))*Math.sin(v),f.z=t*Math.sin(p),o.push(f.x,f.y,f.z),h.x=e*Math.cos(v),h.y=e*Math.sin(v),u.subVectors(f,h).normalize(),l.push(u.x,u.y,u.z),c.push(m/s),c.push(d/n)}for(let d=1;d<=n;d++)for(let m=1;m<=s;m++){let v=(s+1)*d+m-1,p=(s+1)*(d-1)+m-1,g=(s+1)*(d-1)+m,x=(s+1)*d+m;a.push(v,p,x),a.push(p,g,x)}this.setIndex(a),this.setAttribute("position",new we(o,3)),this.setAttribute("normal",new we(l,3)),this.setAttribute("uv",new we(c,2))}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}static fromJSON(e){return new i(e.radius,e.tube,e.radialSegments,e.tubularSegments,e.arc)}},nc=class i extends Qe{constructor(e=1,t=.4,n=64,s=8,r=2,a=3){super(),this.type="TorusKnotGeometry",this.parameters={radius:e,tube:t,tubularSegments:n,radialSegments:s,p:r,q:a},n=Math.floor(n),s=Math.floor(s);let o=[],l=[],c=[],h=[],f=new R,u=new R,d=new R,m=new R,v=new R,p=new R,g=new R;for(let _=0;_<=n;++_){let y=_/n*r*Math.PI*2;x(y,r,a,e,d),x(y+.01,r,a,e,m),p.subVectors(m,d),g.addVectors(m,d),v.crossVectors(p,g),g.crossVectors(v,p),v.normalize(),g.normalize();for(let P=0;P<=s;++P){let w=P/s*Math.PI*2,b=-t*Math.cos(w),L=t*Math.sin(w);f.x=d.x+(b*g.x+L*v.x),f.y=d.y+(b*g.y+L*v.y),f.z=d.z+(b*g.z+L*v.z),l.push(f.x,f.y,f.z),u.subVectors(f,d).normalize(),c.push(u.x,u.y,u.z),h.push(_/n),h.push(P/s)}}for(let _=1;_<=n;_++)for(let y=1;y<=s;y++){let P=(s+1)*(_-1)+(y-1),w=(s+1)*_+(y-1),b=(s+1)*_+y,L=(s+1)*(_-1)+y;o.push(P,w,L),o.push(w,b,L)}this.setIndex(o),this.setAttribute("position",new we(l,3)),this.setAttribute("normal",new we(c,3)),this.setAttribute("uv",new we(h,2));function x(_,y,P,w,b){let L=Math.cos(_),k=Math.sin(_),A=P/y*_,S=Math.cos(A);b.x=w*(2+S)*.5*L,b.y=w*(2+S)*k*.5,b.z=w*Math.sin(A)*.5}}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}static fromJSON(e){return new i(e.radius,e.tube,e.tubularSegments,e.radialSegments,e.p,e.q)}},ic=class i extends Qe{constructor(e=new va(new R(-1,-1,0),new R(-1,1,0),new R(1,1,0)),t=64,n=1,s=8,r=!1){super(),this.type="TubeGeometry",this.parameters={path:e,tubularSegments:t,radius:n,radialSegments:s,closed:r};let a=e.computeFrenetFrames(t,r);this.tangents=a.tangents,this.normals=a.normals,this.binormals=a.binormals;let o=new R,l=new R,c=new K,h=new R,f=[],u=[],d=[],m=[];v(),this.setIndex(m),this.setAttribute("position",new we(f,3)),this.setAttribute("normal",new we(u,3)),this.setAttribute("uv",new we(d,2));function v(){for(let _=0;_<t;_++)p(_);p(r===!1?t:0),x(),g()}function p(_){h=e.getPointAt(_/t,h);let y=a.normals[_],P=a.binormals[_];for(let w=0;w<=s;w++){let b=w/s*Math.PI*2,L=Math.sin(b),k=-Math.cos(b);l.x=k*y.x+L*P.x,l.y=k*y.y+L*P.y,l.z=k*y.z+L*P.z,l.normalize(),u.push(l.x,l.y,l.z),o.x=h.x+n*l.x,o.y=h.y+n*l.y,o.z=h.z+n*l.z,f.push(o.x,o.y,o.z)}}function g(){for(let _=1;_<=t;_++)for(let y=1;y<=s;y++){let P=(s+1)*(_-1)+(y-1),w=(s+1)*_+(y-1),b=(s+1)*_+y,L=(s+1)*(_-1)+y;m.push(P,w,L),m.push(w,b,L)}}function x(){for(let _=0;_<=t;_++)for(let y=0;y<=s;y++)c.x=_/t,c.y=y/s,d.push(c.x,c.y)}}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}toJSON(){let e=super.toJSON();return e.path=this.parameters.path.toJSON(),e}static fromJSON(e){return new i(new Xl[e.path.type]().fromJSON(e.path),e.tubularSegments,e.radius,e.radialSegments,e.closed)}},sc=class extends Qe{constructor(e=null){if(super(),this.type="WireframeGeometry",this.parameters={geometry:e},e!==null){let t=[],n=new Set,s=new R,r=new R;if(e.index!==null){let a=e.attributes.position,o=e.index,l=e.groups;l.length===0&&(l=[{start:0,count:o.count,materialIndex:0}]);for(let c=0,h=l.length;c<h;++c){let f=l[c],u=f.start,d=f.count;for(let m=u,v=u+d;m<v;m+=3)for(let p=0;p<3;p++){let g=o.getX(m+p),x=o.getX(m+(p+1)%3);s.fromBufferAttribute(a,g),r.fromBufferAttribute(a,x),Up(s,r,n)===!0&&(t.push(s.x,s.y,s.z),t.push(r.x,r.y,r.z))}}}else{let a=e.attributes.position;for(let o=0,l=a.count/3;o<l;o++)for(let c=0;c<3;c++){let h=3*o+c,f=3*o+(c+1)%3;s.fromBufferAttribute(a,h),r.fromBufferAttribute(a,f),Up(s,r,n)===!0&&(t.push(s.x,s.y,s.z),t.push(r.x,r.y,r.z))}}this.setAttribute("position",new we(t,3))}}copy(e){return super.copy(e),this.parameters=Object.assign({},e.parameters),this}};function Up(i,e,t){let n=`${i.x},${i.y},${i.z}-${e.x},${e.y},${e.z}`,s=`${e.x},${e.y},${e.z}-${i.x},${i.y},${i.z}`;return t.has(n)===!0||t.has(s)===!0?!1:(t.add(n),t.add(s),!0)}var Np=Object.freeze({__proto__:null,BoxGeometry:ss,CapsuleGeometry:Yl,CircleGeometry:Ql,ConeGeometry:Zl,CylinderGeometry:ir,DodecahedronGeometry:Jl,EdgesGeometry:Kl,ExtrudeGeometry:sr,IcosahedronGeometry:$l,LatheGeometry:xa,OctahedronGeometry:Sa,PlaneGeometry:$s,PolyhedronGeometry:Ci,RingGeometry:jl,ShapeGeometry:rr,SphereGeometry:ba,TetrahedronGeometry:ec,TorusGeometry:tc,TorusKnotGeometry:nc,TubeGeometry:ic,WireframeGeometry:sc}),rc=class extends Ut{constructor(e){super(),this.isShadowMaterial=!0,this.type="ShadowMaterial",this.color=new me(0),this.transparent=!0,this.fog=!0,this.setValues(e)}copy(e){return super.copy(e),this.color.copy(e.color),this.fog=e.fog,this}},ac=class extends Wt{constructor(e){super(e),this.isRawShaderMaterial=!0,this.type="RawShaderMaterial"}},Ea=class extends Ut{constructor(e){super(),this.isMeshStandardMaterial=!0,this.defines={STANDARD:""},this.type="MeshStandardMaterial",this.color=new me(16777215),this.roughness=1,this.metalness=0,this.map=null,this.lightMap=null,this.lightMapIntensity=1,this.aoMap=null,this.aoMapIntensity=1,this.emissive=new me(0),this.emissiveIntensity=1,this.emissiveMap=null,this.bumpMap=null,this.bumpScale=1,this.normalMap=null,this.normalMapType=Ri,this.normalScale=new K(1,1),this.displacementMap=null,this.displacementScale=1,this.displacementBias=0,this.roughnessMap=null,this.metalnessMap=null,this.alphaMap=null,this.envMap=null,this.envMapRotation=new fn,this.envMapIntensity=1,this.wireframe=!1,this.wireframeLinewidth=1,this.wireframeLinecap="round",this.wireframeLinejoin="round",this.flatShading=!1,this.fog=!0,this.setValues(e)}copy(e){return super.copy(e),this.defines={STANDARD:""},this.color.copy(e.color),this.roughness=e.roughness,this.metalness=e.metalness,this.map=e.map,this.lightMap=e.lightMap,this.lightMapIntensity=e.lightMapIntensity,this.aoMap=e.aoMap,this.aoMapIntensity=e.aoMapIntensity,this.emissive.copy(e.emissive),this.emissiveMap=e.emissiveMap,this.emissiveIntensity=e.emissiveIntensity,this.bumpMap=e.bumpMap,this.bumpScale=e.bumpScale,this.normalMap=e.normalMap,this.normalMapType=e.normalMapType,this.normalScale.copy(e.normalScale),this.displacementMap=e.displacementMap,this.displacementScale=e.displacementScale,this.displacementBias=e.displacementBias,this.roughnessMap=e.roughnessMap,this.metalnessMap=e.metalnessMap,this.alphaMap=e.alphaMap,this.envMap=e.envMap,this.envMapRotation.copy(e.envMapRotation),this.envMapIntensity=e.envMapIntensity,this.wireframe=e.wireframe,this.wireframeLinewidth=e.wireframeLinewidth,this.wireframeLinecap=e.wireframeLinecap,this.wireframeLinejoin=e.wireframeLinejoin,this.flatShading=e.flatShading,this.fog=e.fog,this}},oc=class extends Ea{constructor(e){super(),this.isMeshPhysicalMaterial=!0,this.defines={STANDARD:"",PHYSICAL:""},this.type="MeshPhysicalMaterial",this.anisotropyRotation=0,this.anisotropyMap=null,this.clearcoatMap=null,this.clearcoatRoughness=0,this.clearcoatRoughnessMap=null,this.clearcoatNormalScale=new K(1,1),this.clearcoatNormalMap=null,this.ior=1.5,Object.defineProperty(this,"reflectivity",{get:function(){return xt(2.5*(this.ior-1)/(this.ior+1),0,1)},set:function(t){this.ior=(1+.4*t)/(1-.4*t)}}),this.iridescenceMap=null,this.iridescenceIOR=1.3,this.iridescenceThicknessRange=[100,400],this.iridescenceThicknessMap=null,this.sheenColor=new me(0),this.sheenColorMap=null,this.sheenRoughness=1,this.sheenRoughnessMap=null,this.transmissionMap=null,this.thickness=0,this.thicknessMap=null,this.attenuationDistance=1/0,this.attenuationColor=new me(1,1,1),this.specularIntensity=1,this.specularIntensityMap=null,this.specularColor=new me(1,1,1),this.specularColorMap=null,this._anisotropy=0,this._clearcoat=0,this._dispersion=0,this._iridescence=0,this._sheen=0,this._transmission=0,this.setValues(e)}get anisotropy(){return this._anisotropy}set anisotropy(e){this._anisotropy>0!=e>0&&this.version++,this._anisotropy=e}get clearcoat(){return this._clearcoat}set clearcoat(e){this._clearcoat>0!=e>0&&this.version++,this._clearcoat=e}get iridescence(){return this._iridescence}set iridescence(e){this._iridescence>0!=e>0&&this.version++,this._iridescence=e}get dispersion(){return this._dispersion}set dispersion(e){this._dispersion>0!=e>0&&this.version++,this._dispersion=e}get sheen(){return this._sheen}set sheen(e){this._sheen>0!=e>0&&this.version++,this._sheen=e}get transmission(){return this._transmission}set transmission(e){this._transmission>0!=e>0&&this.version++,this._transmission=e}copy(e){return super.copy(e),this.defines={STANDARD:"",PHYSICAL:""},this.anisotropy=e.anisotropy,this.anisotropyRotation=e.anisotropyRotation,this.anisotropyMap=e.anisotropyMap,this.clearcoat=e.clearcoat,this.clearcoatMap=e.clearcoatMap,this.clearcoatRoughness=e.clearcoatRoughness,this.clearcoatRoughnessMap=e.clearcoatRoughnessMap,this.clearcoatNormalMap=e.clearcoatNormalMap,this.clearcoatNormalScale.copy(e.clearcoatNormalScale),this.dispersion=e.dispersion,this.ior=e.ior,this.iridescence=e.iridescence,this.iridescenceMap=e.iridescenceMap,this.iridescenceIOR=e.iridescenceIOR,this.iridescenceThicknessRange=[...e.iridescenceThicknessRange],this.iridescenceThicknessMap=e.iridescenceThicknessMap,this.sheen=e.sheen,this.sheenColor.copy(e.sheenColor),this.sheenColorMap=e.sheenColorMap,this.sheenRoughness=e.sheenRoughness,this.sheenRoughnessMap=e.sheenRoughnessMap,this.transmission=e.transmission,this.transmissionMap=e.transmissionMap,this.thickness=e.thickness,this.thicknessMap=e.thicknessMap,this.attenuationDistance=e.attenuationDistance,this.attenuationColor.copy(e.attenuationColor),this.specularIntensity=e.specularIntensity,this.specularIntensityMap=e.specularIntensityMap,this.specularColor.copy(e.specularColor),this.specularColorMap=e.specularColorMap,this}},lc=class extends Ut{constructor(e){super(),this.isMeshPhongMaterial=!0,this.type="MeshPhongMaterial",this.color=new me(16777215),this.specular=new me(1118481),this.shininess=30,this.map=null,this.lightMap=null,this.lightMapIntensity=1,this.aoMap=null,this.aoMapIntensity=1,this.emissive=new me(0),this.emissiveIntensity=1,this.emissiveMap=null,this.bumpMap=null,this.bumpScale=1,this.normalMap=null,this.normalMapType=Ri,this.normalScale=new K(1,1),this.displacementMap=null,this.displacementScale=1,this.displacementBias=0,this.specularMap=null,this.alphaMap=null,this.envMap=null,this.envMapRotation=new fn,this.combine=Pa,this.reflectivity=1,this.refractionRatio=.98,this.wireframe=!1,this.wireframeLinewidth=1,this.wireframeLinecap="round",this.wireframeLinejoin="round",this.flatShading=!1,this.fog=!0,this.setValues(e)}copy(e){return super.copy(e),this.color.copy(e.color),this.specular.copy(e.specular),this.shininess=e.shininess,this.map=e.map,this.lightMap=e.lightMap,this.lightMapIntensity=e.lightMapIntensity,this.aoMap=e.aoMap,this.aoMapIntensity=e.aoMapIntensity,this.emissive.copy(e.emissive),this.emissiveMap=e.emissiveMap,this.emissiveIntensity=e.emissiveIntensity,this.bumpMap=e.bumpMap,this.bumpScale=e.bumpScale,this.normalMap=e.normalMap,this.normalMapType=e.normalMapType,this.normalScale.copy(e.normalScale),this.displacementMap=e.displacementMap,this.displacementScale=e.displacementScale,this.displacementBias=e.displacementBias,this.specularMap=e.specularMap,this.alphaMap=e.alphaMap,this.envMap=e.envMap,this.envMapRotation.copy(e.envMapRotation),this.combine=e.combine,this.reflectivity=e.reflectivity,this.refractionRatio=e.refractionRatio,this.wireframe=e.wireframe,this.wireframeLinewidth=e.wireframeLinewidth,this.wireframeLinecap=e.wireframeLinecap,this.wireframeLinejoin=e.wireframeLinejoin,this.flatShading=e.flatShading,this.fog=e.fog,this}},cc=class extends Ut{constructor(e){super(),this.isMeshToonMaterial=!0,this.defines={TOON:""},this.type="MeshToonMaterial",this.color=new me(16777215),this.map=null,this.gradientMap=null,this.lightMap=null,this.lightMapIntensity=1,this.aoMap=null,this.aoMapIntensity=1,this.emissive=new me(0),this.emissiveIntensity=1,this.emissiveMap=null,this.bumpMap=null,this.bumpScale=1,this.normalMap=null,this.normalMapType=Ri,this.normalScale=new K(1,1),this.displacementMap=null,this.displacementScale=1,this.displacementBias=0,this.alphaMap=null,this.wireframe=!1,this.wireframeLinewidth=1,this.wireframeLinecap="round",this.wireframeLinejoin="round",this.fog=!0,this.setValues(e)}copy(e){return super.copy(e),this.color.copy(e.color),this.map=e.map,this.gradientMap=e.gradientMap,this.lightMap=e.lightMap,this.lightMapIntensity=e.lightMapIntensity,this.aoMap=e.aoMap,this.aoMapIntensity=e.aoMapIntensity,this.emissive.copy(e.emissive),this.emissiveMap=e.emissiveMap,this.emissiveIntensity=e.emissiveIntensity,this.bumpMap=e.bumpMap,this.bumpScale=e.bumpScale,this.normalMap=e.normalMap,this.normalMapType=e.normalMapType,this.normalScale.copy(e.normalScale),this.displacementMap=e.displacementMap,this.displacementScale=e.displacementScale,this.displacementBias=e.displacementBias,this.alphaMap=e.alphaMap,this.wireframe=e.wireframe,this.wireframeLinewidth=e.wireframeLinewidth,this.wireframeLinecap=e.wireframeLinecap,this.wireframeLinejoin=e.wireframeLinejoin,this.fog=e.fog,this}},hc=class extends Ut{constructor(e){super(),this.isMeshNormalMaterial=!0,this.type="MeshNormalMaterial",this.bumpMap=null,this.bumpScale=1,this.normalMap=null,this.normalMapType=Ri,this.normalScale=new K(1,1),this.displacementMap=null,this.displacementScale=1,this.displacementBias=0,this.wireframe=!1,this.wireframeLinewidth=1,this.flatShading=!1,this.setValues(e)}copy(e){return super.copy(e),this.bumpMap=e.bumpMap,this.bumpScale=e.bumpScale,this.normalMap=e.normalMap,this.normalMapType=e.normalMapType,this.normalScale.copy(e.normalScale),this.displacementMap=e.displacementMap,this.displacementScale=e.displacementScale,this.displacementBias=e.displacementBias,this.wireframe=e.wireframe,this.wireframeLinewidth=e.wireframeLinewidth,this.flatShading=e.flatShading,this}},uc=class extends Ut{constructor(e){super(),this.isMeshLambertMaterial=!0,this.type="MeshLambertMaterial",this.color=new me(16777215),this.map=null,this.lightMap=null,this.lightMapIntensity=1,this.aoMap=null,this.aoMapIntensity=1,this.emissive=new me(0),this.emissiveIntensity=1,this.emissiveMap=null,this.bumpMap=null,this.bumpScale=1,this.normalMap=null,this.normalMapType=Ri,this.normalScale=new K(1,1),this.displacementMap=null,this.displacementScale=1,this.displacementBias=0,this.specularMap=null,this.alphaMap=null,this.envMap=null,this.envMapRotation=new fn,this.combine=Pa,this.reflectivity=1,this.refractionRatio=.98,this.wireframe=!1,this.wireframeLinewidth=1,this.wireframeLinecap="round",this.wireframeLinejoin="round",this.flatShading=!1,this.fog=!0,this.setValues(e)}copy(e){return super.copy(e),this.color.copy(e.color),this.map=e.map,this.lightMap=e.lightMap,this.lightMapIntensity=e.lightMapIntensity,this.aoMap=e.aoMap,this.aoMapIntensity=e.aoMapIntensity,this.emissive.copy(e.emissive),this.emissiveMap=e.emissiveMap,this.emissiveIntensity=e.emissiveIntensity,this.bumpMap=e.bumpMap,this.bumpScale=e.bumpScale,this.normalMap=e.normalMap,this.normalMapType=e.normalMapType,this.normalScale.copy(e.normalScale),this.displacementMap=e.displacementMap,this.displacementScale=e.displacementScale,this.displacementBias=e.displacementBias,this.specularMap=e.specularMap,this.alphaMap=e.alphaMap,this.envMap=e.envMap,this.envMapRotation.copy(e.envMapRotation),this.combine=e.combine,this.reflectivity=e.reflectivity,this.refractionRatio=e.refractionRatio,this.wireframe=e.wireframe,this.wireframeLinewidth=e.wireframeLinewidth,this.wireframeLinecap=e.wireframeLinecap,this.wireframeLinejoin=e.wireframeLinejoin,this.flatShading=e.flatShading,this.fog=e.fog,this}},fc=class extends Ut{constructor(e){super(),this.isMeshMatcapMaterial=!0,this.defines={MATCAP:""},this.type="MeshMatcapMaterial",this.color=new me(16777215),this.matcap=null,this.map=null,this.bumpMap=null,this.bumpScale=1,this.normalMap=null,this.normalMapType=Ri,this.normalScale=new K(1,1),this.displacementMap=null,this.displacementScale=1,this.displacementBias=0,this.alphaMap=null,this.flatShading=!1,this.fog=!0,this.setValues(e)}copy(e){return super.copy(e),this.defines={MATCAP:""},this.color.copy(e.color),this.matcap=e.matcap,this.map=e.map,this.bumpMap=e.bumpMap,this.bumpScale=e.bumpScale,this.normalMap=e.normalMap,this.normalMapType=e.normalMapType,this.normalScale.copy(e.normalScale),this.displacementMap=e.displacementMap,this.displacementScale=e.displacementScale,this.displacementBias=e.displacementBias,this.alphaMap=e.alphaMap,this.flatShading=e.flatShading,this.fog=e.fog,this}},dc=class extends Ft{constructor(e){super(),this.isLineDashedMaterial=!0,this.type="LineDashedMaterial",this.scale=1,this.dashSize=3,this.gapSize=1,this.setValues(e)}copy(e){return super.copy(e),this.scale=e.scale,this.dashSize=e.dashSize,this.gapSize=e.gapSize,this}};function Ki(i,e,t){return!i||!t&&i.constructor===e?i:typeof e.BYTES_PER_ELEMENT=="number"?new e(i):Array.prototype.slice.call(i)}function o0(i){return ArrayBuffer.isView(i)&&!(i instanceof DataView)}function l0(i){function e(s,r){return i[s]-i[r]}let t=i.length,n=new Array(t);for(let s=0;s!==t;++s)n[s]=s;return n.sort(e),n}function Nu(i,e,t){let n=i.length,s=new i.constructor(n);for(let r=0,a=0;a!==n;++r){let o=t[r]*e;for(let l=0;l!==e;++l)s[a++]=i[o+l]}return s}function Xf(i,e,t,n){let s=1,r=i[0];for(;r!==void 0&&r[n]===void 0;)r=i[s++];if(r===void 0)return;let a=r[n];if(a!==void 0)if(Array.isArray(a))do a=r[n],a!==void 0&&(e.push(r.time),t.push.apply(t,a)),r=i[s++];while(r!==void 0);else if(a.toArray!==void 0)do a=r[n],a!==void 0&&(e.push(r.time),a.toArray(t,t.length)),r=i[s++];while(r!==void 0);else do a=r[n],a!==void 0&&(e.push(r.time),t.push(a)),r=i[s++];while(r!==void 0)}function CM(i,e,t,n,s=30){let r=i.clone();r.name=e;let a=[];for(let l=0;l<r.tracks.length;++l){let c=r.tracks[l],h=c.getValueSize(),f=[],u=[];for(let d=0;d<c.times.length;++d){let m=c.times[d]*s;if(!(m<t||m>=n)){f.push(c.times[d]);for(let v=0;v<h;++v)u.push(c.values[d*h+v])}}f.length!==0&&(c.times=Ki(f,c.times.constructor),c.values=Ki(u,c.values.constructor),a.push(c))}r.tracks=a;let o=1/0;for(let l=0;l<r.tracks.length;++l)o>r.tracks[l].times[0]&&(o=r.tracks[l].times[0]);for(let l=0;l<r.tracks.length;++l)r.tracks[l].shift(-1*o);return r.resetDuration(),r}function RM(i,e=0,t=i,n=30){n<=0&&(n=30);let s=t.tracks.length,r=e/n;for(let a=0;a<s;++a){let o=t.tracks[a],l=o.ValueTypeName;if(l==="bool"||l==="string")continue;let c=i.tracks.find(function(g){return g.name===o.name&&g.ValueTypeName===l});if(c===void 0)continue;let h=0,f=o.getValueSize();o.createInterpolant.isInterpolantFactoryMethodGLTFCubicSpline&&(h=f/3);let u=0,d=c.getValueSize();c.createInterpolant.isInterpolantFactoryMethodGLTFCubicSpline&&(u=d/3);let m=o.times.length-1,v;if(r<=o.times[0]){let g=h,x=f-h;v=o.values.slice(g,x)}else if(r>=o.times[m]){let g=m*f+h,x=g+f-h;v=o.values.slice(g,x)}else{let g=o.createInterpolant(),x=h,_=f-h;g.evaluate(r),v=g.resultBuffer.slice(x,_)}l==="quaternion"&&new Gt().fromArray(v).normalize().conjugate().toArray(v);let p=c.times.length;for(let g=0;g<p;++g){let x=g*d+u;if(l==="quaternion")Gt.multiplyQuaternionsFlat(c.values,x,v,0,c.values,x);else{let _=d-u*2;for(let y=0;y<_;++y)c.values[x+y]-=v[y]}}}return i.blendMode=kf,i}var IM={convertArray:Ki,isTypedArray:o0,getKeyframeOrder:l0,sortedArray:Nu,flattenJSON:Xf,subclip:CM,makeClipAdditive:RM},hs=class{constructor(e,t,n,s){this.parameterPositions=e,this._cachedIndex=0,this.resultBuffer=s!==void 0?s:new t.constructor(n),this.sampleValues=t,this.valueSize=n,this.settings=null,this.DefaultSettings_={}}evaluate(e){let t=this.parameterPositions,n=this._cachedIndex,s=t[n],r=t[n-1];e:{t:{let a;n:{i:if(!(e<s)){for(let o=n+2;;){if(s===void 0){if(e<r)break i;return n=t.length,this._cachedIndex=n,this.copySampleValue_(n-1)}if(n===o)break;if(r=s,s=t[++n],e<s)break t}a=t.length;break n}if(!(e>=r)){let o=t[1];e<o&&(n=2,r=o);for(let l=n-2;;){if(r===void 0)return this._cachedIndex=0,this.copySampleValue_(0);if(n===l)break;if(s=r,r=t[--n-1],e>=r)break t}a=n,n=0;break n}break e}for(;n<a;){let o=n+a>>>1;e<t[o]?a=o:n=o+1}if(s=t[n],r=t[n-1],r===void 0)return this._cachedIndex=0,this.copySampleValue_(0);if(s===void 0)return n=t.length,this._cachedIndex=n,this.copySampleValue_(n-1)}this._cachedIndex=n,this.intervalChanged_(n,r,s)}return this.interpolate_(n,r,e,s)}getSettings_(){return this.settings||this.DefaultSettings_}copySampleValue_(e){let t=this.resultBuffer,n=this.sampleValues,s=this.valueSize,r=e*s;for(let a=0;a!==s;++a)t[a]=n[r+a];return t}interpolate_(){throw new Error("call to abstract method")}intervalChanged_(){}},pc=class extends hs{constructor(e,t,n,s){super(e,t,n,s),this._weightPrev=-0,this._offsetPrev=-0,this._weightNext=-0,this._offsetNext=-0,this.DefaultSettings_={endingStart:Zi,endingEnd:Zi}}intervalChanged_(e,t,n){let s=this.parameterPositions,r=e-2,a=e+1,o=s[r],l=s[a];if(o===void 0)switch(this.getSettings_().endingStart){case Ji:r=e,o=2*t-n;break;case Zr:r=s.length-2,o=t+s[r]-s[r+1];break;default:r=e,o=n}if(l===void 0)switch(this.getSettings_().endingEnd){case Ji:a=e,l=2*n-t;break;case Zr:a=1,l=n+s[1]-s[0];break;default:a=e-1,l=t}let c=(n-t)*.5,h=this.valueSize;this._weightPrev=c/(t-o),this._weightNext=c/(l-n),this._offsetPrev=r*h,this._offsetNext=a*h}interpolate_(e,t,n,s){let r=this.resultBuffer,a=this.sampleValues,o=this.valueSize,l=e*o,c=l-o,h=this._offsetPrev,f=this._offsetNext,u=this._weightPrev,d=this._weightNext,m=(n-t)/(s-t),v=m*m,p=v*m,g=-u*p+2*u*v-u*m,x=(1+u)*p+(-1.5-2*u)*v+(-.5+u)*m+1,_=(-1-d)*p+(1.5+d)*v+.5*m,y=d*p-d*v;for(let P=0;P!==o;++P)r[P]=g*a[h+P]+x*a[c+P]+_*a[l+P]+y*a[f+P];return r}},wa=class extends hs{constructor(e,t,n,s){super(e,t,n,s)}interpolate_(e,t,n,s){let r=this.resultBuffer,a=this.sampleValues,o=this.valueSize,l=e*o,c=l-o,h=(n-t)/(s-t),f=1-h;for(let u=0;u!==o;++u)r[u]=a[c+u]*f+a[l+u]*h;return r}},mc=class extends hs{constructor(e,t,n,s){super(e,t,n,s)}interpolate_(e){return this.copySampleValue_(e-1)}},mn=class{constructor(e,t,n,s){if(e===void 0)throw new Error("THREE.KeyframeTrack: track name is undefined");if(t===void 0||t.length===0)throw new Error("THREE.KeyframeTrack: no keyframes in track named "+e);this.name=e,this.times=Ki(t,this.TimeBufferType),this.values=Ki(n,this.ValueBufferType),this.setInterpolation(s||this.DefaultInterpolation)}static toJSON(e){let t=e.constructor,n;if(t.toJSON!==this.toJSON)n=t.toJSON(e);else{n={name:e.name,times:Ki(e.times,Array),values:Ki(e.values,Array)};let s=e.getInterpolation();s!==e.DefaultInterpolation&&(n.interpolation=s)}return n.type=e.ValueTypeName,n}InterpolantFactoryMethodDiscrete(e){return new mc(this.times,this.values,this.getValueSize(),e)}InterpolantFactoryMethodLinear(e){return new wa(this.times,this.values,this.getValueSize(),e)}InterpolantFactoryMethodSmooth(e){return new pc(this.times,this.values,this.getValueSize(),e)}setInterpolation(e){let t;switch(e){case Qr:t=this.InterpolantFactoryMethodDiscrete;break;case Sl:t=this.InterpolantFactoryMethodLinear;break;case ko:t=this.InterpolantFactoryMethodSmooth;break}if(t===void 0){let n="unsupported interpolation for "+this.ValueTypeName+" keyframe track named "+this.name;if(this.createInterpolant===void 0)if(e!==this.DefaultInterpolation)this.setInterpolation(this.DefaultInterpolation);else throw new Error(n);return console.warn("THREE.KeyframeTrack:",n),this}return this.createInterpolant=t,this}getInterpolation(){switch(this.createInterpolant){case this.InterpolantFactoryMethodDiscrete:return Qr;case this.InterpolantFactoryMethodLinear:return Sl;case this.InterpolantFactoryMethodSmooth:return ko}}getValueSize(){return this.values.length/this.times.length}shift(e){if(e!==0){let t=this.times;for(let n=0,s=t.length;n!==s;++n)t[n]+=e}return this}scale(e){if(e!==1){let t=this.times;for(let n=0,s=t.length;n!==s;++n)t[n]*=e}return this}trim(e,t){let n=this.times,s=n.length,r=0,a=s-1;for(;r!==s&&n[r]<e;)++r;for(;a!==-1&&n[a]>t;)--a;if(++a,r!==0||a!==s){r>=a&&(a=Math.max(a,1),r=a-1);let o=this.getValueSize();this.times=n.slice(r,a),this.values=this.values.slice(r*o,a*o)}return this}validate(){let e=!0,t=this.getValueSize();t-Math.floor(t)!==0&&(console.error("THREE.KeyframeTrack: Invalid value size in track.",this),e=!1);let n=this.times,s=this.values,r=n.length;r===0&&(console.error("THREE.KeyframeTrack: Track is empty.",this),e=!1);let a=null;for(let o=0;o!==r;o++){let l=n[o];if(typeof l=="number"&&isNaN(l)){console.error("THREE.KeyframeTrack: Time is not a valid number.",this,o,l),e=!1;break}if(a!==null&&a>l){console.error("THREE.KeyframeTrack: Out of order keys.",this,o,l,a),e=!1;break}a=l}if(s!==void 0&&o0(s))for(let o=0,l=s.length;o!==l;++o){let c=s[o];if(isNaN(c)){console.error("THREE.KeyframeTrack: Value is not a valid number.",this,o,c),e=!1;break}}return e}optimize(){let e=this.times.slice(),t=this.values.slice(),n=this.getValueSize(),s=this.getInterpolation()===ko,r=e.length-1,a=1;for(let o=1;o<r;++o){let l=!1,c=e[o],h=e[o+1];if(c!==h&&(o!==1||c!==e[0]))if(s)l=!0;else{let f=o*n,u=f-n,d=f+n;for(let m=0;m!==n;++m){let v=t[f+m];if(v!==t[u+m]||v!==t[d+m]){l=!0;break}}}if(l){if(o!==a){e[a]=e[o];let f=o*n,u=a*n;for(let d=0;d!==n;++d)t[u+d]=t[f+d]}++a}}if(r>0){e[a]=e[r];for(let o=r*n,l=a*n,c=0;c!==n;++c)t[l+c]=t[o+c];++a}return a!==e.length?(this.times=e.slice(0,a),this.values=t.slice(0,a*n)):(this.times=e,this.values=t),this}clone(){let e=this.times.slice(),t=this.values.slice(),n=this.constructor,s=new n(this.name,e,t);return s.createInterpolant=this.createInterpolant,s}};mn.prototype.TimeBufferType=Float32Array;mn.prototype.ValueBufferType=Float32Array;mn.prototype.DefaultInterpolation=Sl;var hi=class extends mn{constructor(e,t,n){super(e,t,n)}};hi.prototype.ValueTypeName="bool";hi.prototype.ValueBufferType=Array;hi.prototype.DefaultInterpolation=Qr;hi.prototype.InterpolantFactoryMethodLinear=void 0;hi.prototype.InterpolantFactoryMethodSmooth=void 0;var Ta=class extends mn{};Ta.prototype.ValueTypeName="color";var us=class extends mn{};us.prototype.ValueTypeName="number";var gc=class extends hs{constructor(e,t,n,s){super(e,t,n,s)}interpolate_(e,t,n,s){let r=this.resultBuffer,a=this.sampleValues,o=this.valueSize,l=(n-t)/(s-t),c=e*o;for(let h=c+o;c!==h;c+=4)Gt.slerpFlat(r,0,a,c-o,a,c,l);return r}},fs=class extends mn{InterpolantFactoryMethodLinear(e){return new gc(this.times,this.values,this.getValueSize(),e)}};fs.prototype.ValueTypeName="quaternion";fs.prototype.InterpolantFactoryMethodSmooth=void 0;var ui=class extends mn{constructor(e,t,n){super(e,t,n)}};ui.prototype.ValueTypeName="string";ui.prototype.ValueBufferType=Array;ui.prototype.DefaultInterpolation=Qr;ui.prototype.InterpolantFactoryMethodLinear=void 0;ui.prototype.InterpolantFactoryMethodSmooth=void 0;var ds=class extends mn{};ds.prototype.ValueTypeName="vector";var ps=class{constructor(e="",t=-1,n=[],s=kc){this.name=e,this.tracks=n,this.duration=t,this.blendMode=s,this.uuid=un(),this.duration<0&&this.resetDuration()}static parse(e){let t=[],n=e.tracks,s=1/(e.fps||1);for(let a=0,o=n.length;a!==o;++a)t.push(PM(n[a]).scale(s));let r=new this(e.name,e.duration,t,e.blendMode);return r.uuid=e.uuid,r}static toJSON(e){let t=[],n=e.tracks,s={name:e.name,duration:e.duration,tracks:t,uuid:e.uuid,blendMode:e.blendMode};for(let r=0,a=n.length;r!==a;++r)t.push(mn.toJSON(n[r]));return s}static CreateFromMorphTargetSequence(e,t,n,s){let r=t.length,a=[];for(let o=0;o<r;o++){let l=[],c=[];l.push((o+r-1)%r,o,(o+1)%r),c.push(0,1,0);let h=l0(l);l=Nu(l,1,h),c=Nu(c,1,h),!s&&l[0]===0&&(l.push(r),c.push(c[0])),a.push(new us(".morphTargetInfluences["+t[o].name+"]",l,c).scale(1/n))}return new this(e,-1,a)}static findByName(e,t){let n=e;if(!Array.isArray(e)){let s=e;n=s.geometry&&s.geometry.animations||s.animations}for(let s=0;s<n.length;s++)if(n[s].name===t)return n[s];return null}static CreateClipsFromMorphTargetSequences(e,t,n){let s={},r=/^([\w-]*?)([\d]+)$/;for(let o=0,l=e.length;o<l;o++){let c=e[o],h=c.name.match(r);if(h&&h.length>1){let f=h[1],u=s[f];u||(s[f]=u=[]),u.push(c)}}let a=[];for(let o in s)a.push(this.CreateFromMorphTargetSequence(o,s[o],t,n));return a}static parseAnimation(e,t){if(!e)return console.error("THREE.AnimationClip: No animation in JSONLoader data."),null;let n=function(f,u,d,m,v){if(d.length!==0){let p=[],g=[];Xf(d,p,g,m),p.length!==0&&v.push(new f(u,p,g))}},s=[],r=e.name||"default",a=e.fps||30,o=e.blendMode,l=e.length||-1,c=e.hierarchy||[];for(let f=0;f<c.length;f++){let u=c[f].keys;if(!(!u||u.length===0))if(u[0].morphTargets){let d={},m;for(m=0;m<u.length;m++)if(u[m].morphTargets)for(let v=0;v<u[m].morphTargets.length;v++)d[u[m].morphTargets[v]]=-1;for(let v in d){let p=[],g=[];for(let x=0;x!==u[m].morphTargets.length;++x){let _=u[m];p.push(_.time),g.push(_.morphTarget===v?1:0)}s.push(new us(".morphTargetInfluence["+v+"]",p,g))}l=d.length*a}else{let d=".bones["+t[f].name+"]";n(ds,d+".position",u,"pos",s),n(fs,d+".quaternion",u,"rot",s),n(ds,d+".scale",u,"scl",s)}}return s.length===0?null:new this(r,l,s,o)}resetDuration(){let e=this.tracks,t=0;for(let n=0,s=e.length;n!==s;++n){let r=this.tracks[n];t=Math.max(t,r.times[r.times.length-1])}return this.duration=t,this}trim(){for(let e=0;e<this.tracks.length;e++)this.tracks[e].trim(0,this.duration);return this}validate(){let e=!0;for(let t=0;t<this.tracks.length;t++)e=e&&this.tracks[t].validate();return e}optimize(){for(let e=0;e<this.tracks.length;e++)this.tracks[e].optimize();return this}clone(){let e=[];for(let t=0;t<this.tracks.length;t++)e.push(this.tracks[t].clone());return new this.constructor(this.name,this.duration,e,this.blendMode)}toJSON(){return this.constructor.toJSON(this)}};function LM(i){switch(i.toLowerCase()){case"scalar":case"double":case"float":case"number":case"integer":return us;case"vector":case"vector2":case"vector3":case"vector4":return ds;case"color":return Ta;case"quaternion":return fs;case"bool":case"boolean":return hi;case"string":return ui}throw new Error("THREE.KeyframeTrack: Unsupported typeName: "+i)}function PM(i){if(i.type===void 0)throw new Error("THREE.KeyframeTrack: track type undefined, can not parse");let e=LM(i.type);if(i.times===void 0){let t=[],n=[];Xf(i.keys,t,n,"value"),i.times=t,i.values=n}return e.parse!==void 0?e.parse(i):new e(i.name,i.times,i.values,i.interpolation)}var si={enabled:!1,files:{},add:function(i,e){this.enabled!==!1&&(this.files[i]=e)},get:function(i){if(this.enabled!==!1)return this.files[i]},remove:function(i){delete this.files[i]},clear:function(){this.files={}}},Ca=class{constructor(e,t,n){let s=this,r=!1,a=0,o=0,l,c=[];this.onStart=void 0,this.onLoad=e,this.onProgress=t,this.onError=n,this.itemStart=function(h){o++,r===!1&&s.onStart!==void 0&&s.onStart(h,a,o),r=!0},this.itemEnd=function(h){a++,s.onProgress!==void 0&&s.onProgress(h,a,o),a===o&&(r=!1,s.onLoad!==void 0&&s.onLoad())},this.itemError=function(h){s.onError!==void 0&&s.onError(h)},this.resolveURL=function(h){return l?l(h):h},this.setURLModifier=function(h){return l=h,this},this.addHandler=function(h,f){return c.push(h,f),this},this.removeHandler=function(h){let f=c.indexOf(h);return f!==-1&&c.splice(f,2),this},this.getHandler=function(h){for(let f=0,u=c.length;f<u;f+=2){let d=c[f],m=c[f+1];if(d.global&&(d.lastIndex=0),d.test(h))return m}return null}}},c0=new Ca,Xt=class{constructor(e){this.manager=e!==void 0?e:c0,this.crossOrigin="anonymous",this.withCredentials=!1,this.path="",this.resourcePath="",this.requestHeader={}}load(){}loadAsync(e,t){let n=this;return new Promise(function(s,r){n.load(e,s,t,r)})}parse(){}setCrossOrigin(e){return this.crossOrigin=e,this}setWithCredentials(e){return this.withCredentials=e,this}setPath(e){return this.path=e,this}setResourcePath(e){return this.resourcePath=e,this}setRequestHeader(e){return this.requestHeader=e,this}};Xt.DEFAULT_MATERIAL_NAME="__DEFAULT";var ti={},Ou=class extends Error{constructor(e,t){super(e),this.response=t}},On=class extends Xt{constructor(e){super(e)}load(e,t,n,s){e===void 0&&(e=""),this.path!==void 0&&(e=this.path+e),e=this.manager.resolveURL(e);let r=si.get(e);if(r!==void 0)return this.manager.itemStart(e),setTimeout(()=>{t&&t(r),this.manager.itemEnd(e)},0),r;if(ti[e]!==void 0){ti[e].push({onLoad:t,onProgress:n,onError:s});return}ti[e]=[],ti[e].push({onLoad:t,onProgress:n,onError:s});let a=new Request(e,{headers:new Headers(this.requestHeader),credentials:this.withCredentials?"include":"same-origin"}),o=this.mimeType,l=this.responseType;fetch(a).then(c=>{if(c.status===200||c.status===0){if(c.status===0&&console.warn("THREE.FileLoader: HTTP Status 0 received."),typeof ReadableStream>"u"||c.body===void 0||c.body.getReader===void 0)return c;let h=ti[e],f=c.body.getReader(),u=c.headers.get("X-File-Size")||c.headers.get("Content-Length"),d=u?parseInt(u):0,m=d!==0,v=0,p=new ReadableStream({start(g){x();function x(){f.read().then(({done:_,value:y})=>{if(_)g.close();else{v+=y.byteLength;let P=new ProgressEvent("progress",{lengthComputable:m,loaded:v,total:d});for(let w=0,b=h.length;w<b;w++){let L=h[w];L.onProgress&&L.onProgress(P)}g.enqueue(y),x()}},_=>{g.error(_)})}}});return new Response(p)}else throw new Ou(`fetch for "${c.url}" responded with ${c.status}: ${c.statusText}`,c)}).then(c=>{switch(l){case"arraybuffer":return c.arrayBuffer();case"blob":return c.blob();case"document":return c.text().then(h=>new DOMParser().parseFromString(h,o));case"json":return c.json();default:if(o===void 0)return c.text();{let f=/charset="?([^;"\s]*)"?/i.exec(o),u=f&&f[1]?f[1].toLowerCase():void 0,d=new TextDecoder(u);return c.arrayBuffer().then(m=>d.decode(m))}}}).then(c=>{si.add(e,c);let h=ti[e];delete ti[e];for(let f=0,u=h.length;f<u;f++){let d=h[f];d.onLoad&&d.onLoad(c)}}).catch(c=>{let h=ti[e];if(h===void 0)throw this.manager.itemError(e),c;delete ti[e];for(let f=0,u=h.length;f<u;f++){let d=h[f];d.onError&&d.onError(c)}this.manager.itemError(e)}).finally(()=>{this.manager.itemEnd(e)}),this.manager.itemStart(e)}setResponseType(e){return this.responseType=e,this}setMimeType(e){return this.mimeType=e,this}},Fu=class extends Xt{constructor(e){super(e)}load(e,t,n,s){let r=this,a=new On(this.manager);a.setPath(this.path),a.setRequestHeader(this.requestHeader),a.setWithCredentials(this.withCredentials),a.load(e,function(o){try{t(r.parse(JSON.parse(o)))}catch(l){s?s(l):console.error(l),r.manager.itemError(e)}},n,s)}parse(e){let t=[];for(let n=0;n<e.length;n++){let s=ps.parse(e[n]);t.push(s)}return t}},Bu=class extends Xt{constructor(e){super(e)}load(e,t,n,s){let r=this,a=[],o=new tr,l=new On(this.manager);l.setPath(this.path),l.setResponseType("arraybuffer"),l.setRequestHeader(this.requestHeader),l.setWithCredentials(r.withCredentials);let c=0;function h(f){l.load(e[f],function(u){let d=r.parse(u,!0);a[f]={width:d.width,height:d.height,format:d.format,mipmaps:d.mipmaps},c+=1,c===6&&(d.mipmapCount===1&&(o.minFilter=At),o.image=a,o.format=d.format,o.needsUpdate=!0,t&&t(o))},n,s)}if(Array.isArray(e))for(let f=0,u=e.length;f<u;++f)h(f);else l.load(e,function(f){let u=r.parse(f,!0);if(u.isCubemap){let d=u.mipmaps.length/u.mipmapCount;for(let m=0;m<d;m++){a[m]={mipmaps:[]};for(let v=0;v<u.mipmapCount;v++)a[m].mipmaps.push(u.mipmaps[m*u.mipmapCount+v]),a[m].format=u.format,a[m].width=u.width,a[m].height=u.height}o.image=a}else o.image.width=u.width,o.image.height=u.height,o.mipmaps=u.mipmaps;u.mipmapCount===1&&(o.minFilter=At),o.format=u.format,o.needsUpdate=!0,t&&t(o)},n,s);return o}},ms=class extends Xt{constructor(e){super(e)}load(e,t,n,s){this.path!==void 0&&(e=this.path+e),e=this.manager.resolveURL(e);let r=this,a=si.get(e);if(a!==void 0)return r.manager.itemStart(e),setTimeout(function(){t&&t(a),r.manager.itemEnd(e)},0),a;let o=ta("img");function l(){h(),si.add(e,this),t&&t(this),r.manager.itemEnd(e)}function c(f){h(),s&&s(f),r.manager.itemError(e),r.manager.itemEnd(e)}function h(){o.removeEventListener("load",l,!1),o.removeEventListener("error",c,!1)}return o.addEventListener("load",l,!1),o.addEventListener("error",c,!1),e.slice(0,5)!=="data:"&&this.crossOrigin!==void 0&&(o.crossOrigin=this.crossOrigin),r.manager.itemStart(e),o.src=e,o}},zu=class extends Xt{constructor(e){super(e)}load(e,t,n,s){let r=new rs;r.colorSpace=Sn;let a=new ms(this.manager);a.setCrossOrigin(this.crossOrigin),a.setPath(this.path);let o=0;function l(c){a.load(e[c],function(h){r.images[c]=h,o++,o===6&&(r.needsUpdate=!0,t&&t(r))},void 0,s)}for(let c=0;c<e.length;++c)l(c);return r}},ku=class extends Xt{constructor(e){super(e)}load(e,t,n,s){let r=this,a=new Jt,o=new On(this.manager);return o.setResponseType("arraybuffer"),o.setRequestHeader(this.requestHeader),o.setPath(this.path),o.setWithCredentials(r.withCredentials),o.load(e,function(l){let c;try{c=r.parse(l)}catch(h){if(s!==void 0)s(h);else{console.error(h);return}}c.image!==void 0?a.image=c.image:c.data!==void 0&&(a.image.width=c.width,a.image.height=c.height,a.image.data=c.data),a.wrapS=c.wrapS!==void 0?c.wrapS:bn,a.wrapT=c.wrapT!==void 0?c.wrapT:bn,a.magFilter=c.magFilter!==void 0?c.magFilter:At,a.minFilter=c.minFilter!==void 0?c.minFilter:At,a.anisotropy=c.anisotropy!==void 0?c.anisotropy:1,c.colorSpace!==void 0&&(a.colorSpace=c.colorSpace),c.flipY!==void 0&&(a.flipY=c.flipY),c.format!==void 0&&(a.format=c.format),c.type!==void 0&&(a.type=c.type),c.mipmaps!==void 0&&(a.mipmaps=c.mipmaps,a.minFilter=hn),c.mipmapCount===1&&(a.minFilter=At),c.generateMipmaps!==void 0&&(a.generateMipmaps=c.generateMipmaps),a.needsUpdate=!0,t&&t(a,c)},n,s),a}},Vu=class extends Xt{constructor(e){super(e)}load(e,t,n,s){let r=new wt,a=new ms(this.manager);return a.setCrossOrigin(this.crossOrigin),a.setPath(this.path),a.load(e,function(o){r.image=o,r.needsUpdate=!0,t!==void 0&&t(r)},n,s),r}},Yn=class extends st{constructor(e,t=1){super(),this.isLight=!0,this.type="Light",this.color=new me(e),this.intensity=t}dispose(){}copy(e,t){return super.copy(e,t),this.color.copy(e.color),this.intensity=e.intensity,this}toJSON(e){let t=super.toJSON(e);return t.object.color=this.color.getHex(),t.object.intensity=this.intensity,this.groundColor!==void 0&&(t.object.groundColor=this.groundColor.getHex()),this.distance!==void 0&&(t.object.distance=this.distance),this.angle!==void 0&&(t.object.angle=this.angle),this.decay!==void 0&&(t.object.decay=this.decay),this.penumbra!==void 0&&(t.object.penumbra=this.penumbra),this.shadow!==void 0&&(t.object.shadow=this.shadow.toJSON()),this.target!==void 0&&(t.object.target=this.target.uuid),t}},vc=class extends Yn{constructor(e,t,n){super(e,n),this.isHemisphereLight=!0,this.type="HemisphereLight",this.position.copy(st.DEFAULT_UP),this.updateMatrix(),this.groundColor=new me(t)}copy(e,t){return super.copy(e,t),this.groundColor.copy(e.groundColor),this}},jh=new Oe,Op=new R,Fp=new R,Ra=class{constructor(e){this.camera=e,this.intensity=1,this.bias=0,this.normalBias=0,this.radius=1,this.blurSamples=8,this.mapSize=new K(512,512),this.map=null,this.mapPass=null,this.matrix=new Oe,this.autoUpdate=!0,this.needsUpdate=!1,this._frustum=new as,this._frameExtents=new K(1,1),this._viewportCount=1,this._viewports=[new Je(0,0,1,1)]}getViewportCount(){return this._viewportCount}getFrustum(){return this._frustum}updateMatrices(e){let t=this.camera,n=this.matrix;Op.setFromMatrixPosition(e.matrixWorld),t.position.copy(Op),Fp.setFromMatrixPosition(e.target.matrixWorld),t.lookAt(Fp),t.updateMatrixWorld(),jh.multiplyMatrices(t.projectionMatrix,t.matrixWorldInverse),this._frustum.setFromProjectionMatrix(jh),n.set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1),n.multiply(jh)}getViewport(e){return this._viewports[e]}getFrameExtents(){return this._frameExtents}dispose(){this.map&&this.map.dispose(),this.mapPass&&this.mapPass.dispose()}copy(e){return this.camera=e.camera.clone(),this.intensity=e.intensity,this.bias=e.bias,this.radius=e.radius,this.mapSize.copy(e.mapSize),this}clone(){return new this.constructor().copy(this)}toJSON(){let e={};return this.intensity!==1&&(e.intensity=this.intensity),this.bias!==0&&(e.bias=this.bias),this.normalBias!==0&&(e.normalBias=this.normalBias),this.radius!==1&&(e.radius=this.radius),(this.mapSize.x!==512||this.mapSize.y!==512)&&(e.mapSize=this.mapSize.toArray()),e.camera=this.camera.toJSON(!1).object,delete e.camera.matrix,e}},Hu=class extends Ra{constructor(){super(new Tt(50,1,.5,500)),this.isSpotLightShadow=!0,this.focus=1}updateMatrices(e){let t=this.camera,n=Ys*2*e.angle*this.focus,s=this.mapSize.width/this.mapSize.height,r=e.distance||t.far;(n!==t.fov||s!==t.aspect||r!==t.far)&&(t.fov=n,t.aspect=s,t.far=r,t.updateProjectionMatrix()),super.updateMatrices(e)}copy(e){return super.copy(e),this.focus=e.focus,this}},_c=class extends Yn{constructor(e,t,n=0,s=Math.PI/3,r=0,a=2){super(e,t),this.isSpotLight=!0,this.type="SpotLight",this.position.copy(st.DEFAULT_UP),this.updateMatrix(),this.target=new st,this.distance=n,this.angle=s,this.penumbra=r,this.decay=a,this.map=null,this.shadow=new Hu}get power(){return this.intensity*Math.PI}set power(e){this.intensity=e/Math.PI}dispose(){this.shadow.dispose()}copy(e,t){return super.copy(e,t),this.distance=e.distance,this.angle=e.angle,this.penumbra=e.penumbra,this.decay=e.decay,this.target=e.target.clone(),this.shadow=e.shadow.clone(),this}},Bp=new Oe,Lr=new R,eu=new R,Gu=class extends Ra{constructor(){super(new Tt(90,1,.5,500)),this.isPointLightShadow=!0,this._frameExtents=new K(4,2),this._viewportCount=6,this._viewports=[new Je(2,1,1,1),new Je(0,1,1,1),new Je(3,1,1,1),new Je(1,1,1,1),new Je(3,0,1,1),new Je(1,0,1,1)],this._cubeDirections=[new R(1,0,0),new R(-1,0,0),new R(0,0,1),new R(0,0,-1),new R(0,1,0),new R(0,-1,0)],this._cubeUps=[new R(0,1,0),new R(0,1,0),new R(0,1,0),new R(0,1,0),new R(0,0,1),new R(0,0,-1)]}updateMatrices(e,t=0){let n=this.camera,s=this.matrix,r=e.distance||n.far;r!==n.far&&(n.far=r,n.updateProjectionMatrix()),Lr.setFromMatrixPosition(e.matrixWorld),n.position.copy(Lr),eu.copy(n.position),eu.add(this._cubeDirections[t]),n.up.copy(this._cubeUps[t]),n.lookAt(eu),n.updateMatrixWorld(),s.makeTranslation(-Lr.x,-Lr.y,-Lr.z),Bp.multiplyMatrices(n.projectionMatrix,n.matrixWorldInverse),this._frustum.setFromProjectionMatrix(Bp)}},xc=class extends Yn{constructor(e,t,n=0,s=2){super(e,t),this.isPointLight=!0,this.type="PointLight",this.distance=n,this.decay=s,this.shadow=new Gu}get power(){return this.intensity*4*Math.PI}set power(e){this.intensity=e/(4*Math.PI)}dispose(){this.shadow.dispose()}copy(e,t){return super.copy(e,t),this.distance=e.distance,this.decay=e.decay,this.shadow=e.shadow.clone(),this}},Wu=class extends Ra{constructor(){super(new wi(-5,5,5,-5,.5,500)),this.isDirectionalLightShadow=!0}},Ac=class extends Yn{constructor(e,t){super(e,t),this.isDirectionalLight=!0,this.type="DirectionalLight",this.position.copy(st.DEFAULT_UP),this.updateMatrix(),this.target=new st,this.shadow=new Wu}dispose(){this.shadow.dispose()}copy(e){return super.copy(e),this.target=e.target.clone(),this.shadow=e.shadow.clone(),this}},yc=class extends Yn{constructor(e,t){super(e,t),this.isAmbientLight=!0,this.type="AmbientLight"}},Mc=class extends Yn{constructor(e,t,n=10,s=10){super(e,t),this.isRectAreaLight=!0,this.type="RectAreaLight",this.width=n,this.height=s}get power(){return this.intensity*this.width*this.height*Math.PI}set power(e){this.intensity=e/(this.width*this.height*Math.PI)}copy(e){return super.copy(e),this.width=e.width,this.height=e.height,this}toJSON(e){let t=super.toJSON(e);return t.object.width=this.width,t.object.height=this.height,t}},Sc=class{constructor(){this.isSphericalHarmonics3=!0,this.coefficients=[];for(let e=0;e<9;e++)this.coefficients.push(new R)}set(e){for(let t=0;t<9;t++)this.coefficients[t].copy(e[t]);return this}zero(){for(let e=0;e<9;e++)this.coefficients[e].set(0,0,0);return this}getAt(e,t){let n=e.x,s=e.y,r=e.z,a=this.coefficients;return t.copy(a[0]).multiplyScalar(.282095),t.addScaledVector(a[1],.488603*s),t.addScaledVector(a[2],.488603*r),t.addScaledVector(a[3],.488603*n),t.addScaledVector(a[4],1.092548*(n*s)),t.addScaledVector(a[5],1.092548*(s*r)),t.addScaledVector(a[6],.315392*(3*r*r-1)),t.addScaledVector(a[7],1.092548*(n*r)),t.addScaledVector(a[8],.546274*(n*n-s*s)),t}getIrradianceAt(e,t){let n=e.x,s=e.y,r=e.z,a=this.coefficients;return t.copy(a[0]).multiplyScalar(.886227),t.addScaledVector(a[1],2*.511664*s),t.addScaledVector(a[2],2*.511664*r),t.addScaledVector(a[3],2*.511664*n),t.addScaledVector(a[4],2*.429043*n*s),t.addScaledVector(a[5],2*.429043*s*r),t.addScaledVector(a[6],.743125*r*r-.247708),t.addScaledVector(a[7],2*.429043*n*r),t.addScaledVector(a[8],.429043*(n*n-s*s)),t}add(e){for(let t=0;t<9;t++)this.coefficients[t].add(e.coefficients[t]);return this}addScaledSH(e,t){for(let n=0;n<9;n++)this.coefficients[n].addScaledVector(e.coefficients[n],t);return this}scale(e){for(let t=0;t<9;t++)this.coefficients[t].multiplyScalar(e);return this}lerp(e,t){for(let n=0;n<9;n++)this.coefficients[n].lerp(e.coefficients[n],t);return this}equals(e){for(let t=0;t<9;t++)if(!this.coefficients[t].equals(e.coefficients[t]))return!1;return!0}copy(e){return this.set(e.coefficients)}clone(){return new this.constructor().copy(this)}fromArray(e,t=0){let n=this.coefficients;for(let s=0;s<9;s++)n[s].fromArray(e,t+s*3);return this}toArray(e=[],t=0){let n=this.coefficients;for(let s=0;s<9;s++)n[s].toArray(e,t+s*3);return e}static getBasisAt(e,t){let n=e.x,s=e.y,r=e.z;t[0]=.282095,t[1]=.488603*s,t[2]=.488603*r,t[3]=.488603*n,t[4]=1.092548*n*s,t[5]=1.092548*s*r,t[6]=.315392*(3*r*r-1),t[7]=1.092548*n*r,t[8]=.546274*(n*n-s*s)}},bc=class extends Yn{constructor(e=new Sc,t=1){super(void 0,t),this.isLightProbe=!0,this.sh=e}copy(e){return super.copy(e),this.sh.copy(e.sh),this}fromJSON(e){return this.intensity=e.intensity,this.sh.fromArray(e.sh),this}toJSON(e){let t=super.toJSON(e);return t.object.sh=this.sh.toArray(),t}},Ec=class i extends Xt{constructor(e){super(e),this.textures={}}load(e,t,n,s){let r=this,a=new On(r.manager);a.setPath(r.path),a.setRequestHeader(r.requestHeader),a.setWithCredentials(r.withCredentials),a.load(e,function(o){try{t(r.parse(JSON.parse(o)))}catch(l){s?s(l):console.error(l),r.manager.itemError(e)}},n,s)}parse(e){let t=this.textures;function n(r){return t[r]===void 0&&console.warn("THREE.MaterialLoader: Undefined texture",r),t[r]}let s=this.createMaterialFromType(e.type);if(e.uuid!==void 0&&(s.uuid=e.uuid),e.name!==void 0&&(s.name=e.name),e.color!==void 0&&s.color!==void 0&&s.color.setHex(e.color),e.roughness!==void 0&&(s.roughness=e.roughness),e.metalness!==void 0&&(s.metalness=e.metalness),e.sheen!==void 0&&(s.sheen=e.sheen),e.sheenColor!==void 0&&(s.sheenColor=new me().setHex(e.sheenColor)),e.sheenRoughness!==void 0&&(s.sheenRoughness=e.sheenRoughness),e.emissive!==void 0&&s.emissive!==void 0&&s.emissive.setHex(e.emissive),e.specular!==void 0&&s.specular!==void 0&&s.specular.setHex(e.specular),e.specularIntensity!==void 0&&(s.specularIntensity=e.specularIntensity),e.specularColor!==void 0&&s.specularColor!==void 0&&s.specularColor.setHex(e.specularColor),e.shininess!==void 0&&(s.shininess=e.shininess),e.clearcoat!==void 0&&(s.clearcoat=e.clearcoat),e.clearcoatRoughness!==void 0&&(s.clearcoatRoughness=e.clearcoatRoughness),e.dispersion!==void 0&&(s.dispersion=e.dispersion),e.iridescence!==void 0&&(s.iridescence=e.iridescence),e.iridescenceIOR!==void 0&&(s.iridescenceIOR=e.iridescenceIOR),e.iridescenceThicknessRange!==void 0&&(s.iridescenceThicknessRange=e.iridescenceThicknessRange),e.transmission!==void 0&&(s.transmission=e.transmission),e.thickness!==void 0&&(s.thickness=e.thickness),e.attenuationDistance!==void 0&&(s.attenuationDistance=e.attenuationDistance),e.attenuationColor!==void 0&&s.attenuationColor!==void 0&&s.attenuationColor.setHex(e.attenuationColor),e.anisotropy!==void 0&&(s.anisotropy=e.anisotropy),e.anisotropyRotation!==void 0&&(s.anisotropyRotation=e.anisotropyRotation),e.fog!==void 0&&(s.fog=e.fog),e.flatShading!==void 0&&(s.flatShading=e.flatShading),e.blending!==void 0&&(s.blending=e.blending),e.combine!==void 0&&(s.combine=e.combine),e.side!==void 0&&(s.side=e.side),e.shadowSide!==void 0&&(s.shadowSide=e.shadowSide),e.opacity!==void 0&&(s.opacity=e.opacity),e.transparent!==void 0&&(s.transparent=e.transparent),e.alphaTest!==void 0&&(s.alphaTest=e.alphaTest),e.alphaHash!==void 0&&(s.alphaHash=e.alphaHash),e.depthFunc!==void 0&&(s.depthFunc=e.depthFunc),e.depthTest!==void 0&&(s.depthTest=e.depthTest),e.depthWrite!==void 0&&(s.depthWrite=e.depthWrite),e.colorWrite!==void 0&&(s.colorWrite=e.colorWrite),e.blendSrc!==void 0&&(s.blendSrc=e.blendSrc),e.blendDst!==void 0&&(s.blendDst=e.blendDst),e.blendEquation!==void 0&&(s.blendEquation=e.blendEquation),e.blendSrcAlpha!==void 0&&(s.blendSrcAlpha=e.blendSrcAlpha),e.blendDstAlpha!==void 0&&(s.blendDstAlpha=e.blendDstAlpha),e.blendEquationAlpha!==void 0&&(s.blendEquationAlpha=e.blendEquationAlpha),e.blendColor!==void 0&&s.blendColor!==void 0&&s.blendColor.setHex(e.blendColor),e.blendAlpha!==void 0&&(s.blendAlpha=e.blendAlpha),e.stencilWriteMask!==void 0&&(s.stencilWriteMask=e.stencilWriteMask),e.stencilFunc!==void 0&&(s.stencilFunc=e.stencilFunc),e.stencilRef!==void 0&&(s.stencilRef=e.stencilRef),e.stencilFuncMask!==void 0&&(s.stencilFuncMask=e.stencilFuncMask),e.stencilFail!==void 0&&(s.stencilFail=e.stencilFail),e.stencilZFail!==void 0&&(s.stencilZFail=e.stencilZFail),e.stencilZPass!==void 0&&(s.stencilZPass=e.stencilZPass),e.stencilWrite!==void 0&&(s.stencilWrite=e.stencilWrite),e.wireframe!==void 0&&(s.wireframe=e.wireframe),e.wireframeLinewidth!==void 0&&(s.wireframeLinewidth=e.wireframeLinewidth),e.wireframeLinecap!==void 0&&(s.wireframeLinecap=e.wireframeLinecap),e.wireframeLinejoin!==void 0&&(s.wireframeLinejoin=e.wireframeLinejoin),e.rotation!==void 0&&(s.rotation=e.rotation),e.linewidth!==void 0&&(s.linewidth=e.linewidth),e.dashSize!==void 0&&(s.dashSize=e.dashSize),e.gapSize!==void 0&&(s.gapSize=e.gapSize),e.scale!==void 0&&(s.scale=e.scale),e.polygonOffset!==void 0&&(s.polygonOffset=e.polygonOffset),e.polygonOffsetFactor!==void 0&&(s.polygonOffsetFactor=e.polygonOffsetFactor),e.polygonOffsetUnits!==void 0&&(s.polygonOffsetUnits=e.polygonOffsetUnits),e.dithering!==void 0&&(s.dithering=e.dithering),e.alphaToCoverage!==void 0&&(s.alphaToCoverage=e.alphaToCoverage),e.premultipliedAlpha!==void 0&&(s.premultipliedAlpha=e.premultipliedAlpha),e.forceSinglePass!==void 0&&(s.forceSinglePass=e.forceSinglePass),e.visible!==void 0&&(s.visible=e.visible),e.toneMapped!==void 0&&(s.toneMapped=e.toneMapped),e.userData!==void 0&&(s.userData=e.userData),e.vertexColors!==void 0&&(typeof e.vertexColors=="number"?s.vertexColors=e.vertexColors>0:s.vertexColors=e.vertexColors),e.uniforms!==void 0)for(let r in e.uniforms){let a=e.uniforms[r];switch(s.uniforms[r]={},a.type){case"t":s.uniforms[r].value=n(a.value);break;case"c":s.uniforms[r].value=new me().setHex(a.value);break;case"v2":s.uniforms[r].value=new K().fromArray(a.value);break;case"v3":s.uniforms[r].value=new R().fromArray(a.value);break;case"v4":s.uniforms[r].value=new Je().fromArray(a.value);break;case"m3":s.uniforms[r].value=new Xe().fromArray(a.value);break;case"m4":s.uniforms[r].value=new Oe().fromArray(a.value);break;default:s.uniforms[r].value=a.value}}if(e.defines!==void 0&&(s.defines=e.defines),e.vertexShader!==void 0&&(s.vertexShader=e.vertexShader),e.fragmentShader!==void 0&&(s.fragmentShader=e.fragmentShader),e.glslVersion!==void 0&&(s.glslVersion=e.glslVersion),e.extensions!==void 0)for(let r in e.extensions)s.extensions[r]=e.extensions[r];if(e.lights!==void 0&&(s.lights=e.lights),e.clipping!==void 0&&(s.clipping=e.clipping),e.size!==void 0&&(s.size=e.size),e.sizeAttenuation!==void 0&&(s.sizeAttenuation=e.sizeAttenuation),e.map!==void 0&&(s.map=n(e.map)),e.matcap!==void 0&&(s.matcap=n(e.matcap)),e.alphaMap!==void 0&&(s.alphaMap=n(e.alphaMap)),e.bumpMap!==void 0&&(s.bumpMap=n(e.bumpMap)),e.bumpScale!==void 0&&(s.bumpScale=e.bumpScale),e.normalMap!==void 0&&(s.normalMap=n(e.normalMap)),e.normalMapType!==void 0&&(s.normalMapType=e.normalMapType),e.normalScale!==void 0){let r=e.normalScale;Array.isArray(r)===!1&&(r=[r,r]),s.normalScale=new K().fromArray(r)}return e.displacementMap!==void 0&&(s.displacementMap=n(e.displacementMap)),e.displacementScale!==void 0&&(s.displacementScale=e.displacementScale),e.displacementBias!==void 0&&(s.displacementBias=e.displacementBias),e.roughnessMap!==void 0&&(s.roughnessMap=n(e.roughnessMap)),e.metalnessMap!==void 0&&(s.metalnessMap=n(e.metalnessMap)),e.emissiveMap!==void 0&&(s.emissiveMap=n(e.emissiveMap)),e.emissiveIntensity!==void 0&&(s.emissiveIntensity=e.emissiveIntensity),e.specularMap!==void 0&&(s.specularMap=n(e.specularMap)),e.specularIntensityMap!==void 0&&(s.specularIntensityMap=n(e.specularIntensityMap)),e.specularColorMap!==void 0&&(s.specularColorMap=n(e.specularColorMap)),e.envMap!==void 0&&(s.envMap=n(e.envMap)),e.envMapRotation!==void 0&&s.envMapRotation.fromArray(e.envMapRotation),e.envMapIntensity!==void 0&&(s.envMapIntensity=e.envMapIntensity),e.reflectivity!==void 0&&(s.reflectivity=e.reflectivity),e.refractionRatio!==void 0&&(s.refractionRatio=e.refractionRatio),e.lightMap!==void 0&&(s.lightMap=n(e.lightMap)),e.lightMapIntensity!==void 0&&(s.lightMapIntensity=e.lightMapIntensity),e.aoMap!==void 0&&(s.aoMap=n(e.aoMap)),e.aoMapIntensity!==void 0&&(s.aoMapIntensity=e.aoMapIntensity),e.gradientMap!==void 0&&(s.gradientMap=n(e.gradientMap)),e.clearcoatMap!==void 0&&(s.clearcoatMap=n(e.clearcoatMap)),e.clearcoatRoughnessMap!==void 0&&(s.clearcoatRoughnessMap=n(e.clearcoatRoughnessMap)),e.clearcoatNormalMap!==void 0&&(s.clearcoatNormalMap=n(e.clearcoatNormalMap)),e.clearcoatNormalScale!==void 0&&(s.clearcoatNormalScale=new K().fromArray(e.clearcoatNormalScale)),e.iridescenceMap!==void 0&&(s.iridescenceMap=n(e.iridescenceMap)),e.iridescenceThicknessMap!==void 0&&(s.iridescenceThicknessMap=n(e.iridescenceThicknessMap)),e.transmissionMap!==void 0&&(s.transmissionMap=n(e.transmissionMap)),e.thicknessMap!==void 0&&(s.thicknessMap=n(e.thicknessMap)),e.anisotropyMap!==void 0&&(s.anisotropyMap=n(e.anisotropyMap)),e.sheenColorMap!==void 0&&(s.sheenColorMap=n(e.sheenColorMap)),e.sheenRoughnessMap!==void 0&&(s.sheenRoughnessMap=n(e.sheenRoughnessMap)),s}setTextures(e){return this.textures=e,this}createMaterialFromType(e){return i.createMaterialFromType(e)}static createMaterialFromType(e){let t={ShadowMaterial:rc,SpriteMaterial:ha,RawShaderMaterial:ac,ShaderMaterial:Wt,PointsMaterial:fa,MeshPhysicalMaterial:oc,MeshStandardMaterial:Ea,MeshPhongMaterial:lc,MeshToonMaterial:cc,MeshNormalMaterial:hc,MeshLambertMaterial:uc,MeshDepthMaterial:oa,MeshDistanceMaterial:la,MeshBasicMaterial:dn,MeshMatcapMaterial:fc,LineDashedMaterial:dc,LineBasicMaterial:Ft,Material:Ut};return new t[e]}},Ia=class{static decodeText(e){if(console.warn("THREE.LoaderUtils: decodeText() has been deprecated with r165 and will be removed with r175. Use TextDecoder instead."),typeof TextDecoder<"u")return new TextDecoder().decode(e);let t="";for(let n=0,s=e.length;n<s;n++)t+=String.fromCharCode(e[n]);try{return decodeURIComponent(escape(t))}catch{return t}}static extractUrlBase(e){let t=e.lastIndexOf("/");return t===-1?"./":e.slice(0,t+1)}static resolveURL(e,t){return typeof e!="string"||e===""?"":(/^https?:\/\//i.test(t)&&/^\//.test(e)&&(t=t.replace(/(^https?:\/\/[^\/]+).*/i,"$1")),/^(https?:)?\/\//i.test(e)||/^data:.*,.*$/i.test(e)||/^blob:.*$/i.test(e)?e:t+e)}},wc=class extends Qe{constructor(){super(),this.isInstancedBufferGeometry=!0,this.type="InstancedBufferGeometry",this.instanceCount=1/0}copy(e){return super.copy(e),this.instanceCount=e.instanceCount,this}toJSON(){let e=super.toJSON();return e.instanceCount=this.instanceCount,e.isInstancedBufferGeometry=!0,e}},Tc=class extends Xt{constructor(e){super(e)}load(e,t,n,s){let r=this,a=new On(r.manager);a.setPath(r.path),a.setRequestHeader(r.requestHeader),a.setWithCredentials(r.withCredentials),a.load(e,function(o){try{t(r.parse(JSON.parse(o)))}catch(l){s?s(l):console.error(l),r.manager.itemError(e)}},n,s)}parse(e){let t={},n={};function s(d,m){if(t[m]!==void 0)return t[m];let p=d.interleavedBuffers[m],g=r(d,p.buffer),x=Vs(p.type,g),_=new er(x,p.stride);return _.uuid=p.uuid,t[m]=_,_}function r(d,m){if(n[m]!==void 0)return n[m];let p=d.arrayBuffers[m],g=new Uint32Array(p).buffer;return n[m]=g,g}let a=e.isInstancedBufferGeometry?new wc:new Qe,o=e.data.index;if(o!==void 0){let d=Vs(o.type,o.array);a.setIndex(new ot(d,1))}let l=e.data.attributes;for(let d in l){let m=l[d],v;if(m.isInterleavedBufferAttribute){let p=s(e.data,m.data);v=new os(p,m.itemSize,m.offset,m.normalized)}else{let p=Vs(m.type,m.array),g=m.isInstancedBufferAttribute?Ti:ot;v=new g(p,m.itemSize,m.normalized)}m.name!==void 0&&(v.name=m.name),m.usage!==void 0&&v.setUsage(m.usage),a.setAttribute(d,v)}let c=e.data.morphAttributes;if(c)for(let d in c){let m=c[d],v=[];for(let p=0,g=m.length;p<g;p++){let x=m[p],_;if(x.isInterleavedBufferAttribute){let y=s(e.data,x.data);_=new os(y,x.itemSize,x.offset,x.normalized)}else{let y=Vs(x.type,x.array);_=new ot(y,x.itemSize,x.normalized)}x.name!==void 0&&(_.name=x.name),v.push(_)}a.morphAttributes[d]=v}e.data.morphTargetsRelative&&(a.morphTargetsRelative=!0);let f=e.data.groups||e.data.drawcalls||e.data.offsets;if(f!==void 0)for(let d=0,m=f.length;d!==m;++d){let v=f[d];a.addGroup(v.start,v.count,v.materialIndex)}let u=e.data.boundingSphere;if(u!==void 0){let d=new R;u.center!==void 0&&d.fromArray(u.center),a.boundingSphere=new Dt(d,u.radius)}return e.name&&(a.name=e.name),e.userData&&(a.userData=e.userData),a}},Xu=class extends Xt{constructor(e){super(e)}load(e,t,n,s){let r=this,a=this.path===""?Ia.extractUrlBase(e):this.path;this.resourcePath=this.resourcePath||a;let o=new On(this.manager);o.setPath(this.path),o.setRequestHeader(this.requestHeader),o.setWithCredentials(this.withCredentials),o.load(e,function(l){let c=null;try{c=JSON.parse(l)}catch(f){s!==void 0&&s(f),console.error("THREE:ObjectLoader: Can't parse "+e+".",f.message);return}let h=c.metadata;if(h===void 0||h.type===void 0||h.type.toLowerCase()==="geometry"){s!==void 0&&s(new Error("THREE.ObjectLoader: Can't load "+e)),console.error("THREE.ObjectLoader: Can't load "+e);return}r.parse(c,t)},n,s)}async loadAsync(e,t){let n=this,s=this.path===""?Ia.extractUrlBase(e):this.path;this.resourcePath=this.resourcePath||s;let r=new On(this.manager);r.setPath(this.path),r.setRequestHeader(this.requestHeader),r.setWithCredentials(this.withCredentials);let a=await r.loadAsync(e,t),o=JSON.parse(a),l=o.metadata;if(l===void 0||l.type===void 0||l.type.toLowerCase()==="geometry")throw new Error("THREE.ObjectLoader: Can't load "+e);return await n.parseAsync(o)}parse(e,t){let n=this.parseAnimations(e.animations),s=this.parseShapes(e.shapes),r=this.parseGeometries(e.geometries,s),a=this.parseImages(e.images,function(){t!==void 0&&t(c)}),o=this.parseTextures(e.textures,a),l=this.parseMaterials(e.materials,o),c=this.parseObject(e.object,r,l,o,n),h=this.parseSkeletons(e.skeletons,c);if(this.bindSkeletons(c,h),this.bindLightTargets(c),t!==void 0){let f=!1;for(let u in a)if(a[u].data instanceof HTMLImageElement){f=!0;break}f===!1&&t(c)}return c}async parseAsync(e){let t=this.parseAnimations(e.animations),n=this.parseShapes(e.shapes),s=this.parseGeometries(e.geometries,n),r=await this.parseImagesAsync(e.images),a=this.parseTextures(e.textures,r),o=this.parseMaterials(e.materials,a),l=this.parseObject(e.object,s,o,a,t),c=this.parseSkeletons(e.skeletons,l);return this.bindSkeletons(l,c),this.bindLightTargets(l),l}parseShapes(e){let t={};if(e!==void 0)for(let n=0,s=e.length;n<s;n++){let r=new Nn().fromJSON(e[n]);t[r.uuid]=r}return t}parseSkeletons(e,t){let n={},s={};if(t.traverse(function(r){r.isBone&&(s[r.uuid]=r)}),e!==void 0)for(let r=0,a=e.length;r<a;r++){let o=new Ul().fromJSON(e[r],s);n[o.uuid]=o}return n}parseGeometries(e,t){let n={};if(e!==void 0){let s=new Tc;for(let r=0,a=e.length;r<a;r++){let o,l=e[r];switch(l.type){case"BufferGeometry":case"InstancedBufferGeometry":o=s.parse(l);break;default:l.type in Np?o=Np[l.type].fromJSON(l,t):console.warn(`THREE.ObjectLoader: Unsupported geometry type "${l.type}"`)}o.uuid=l.uuid,l.name!==void 0&&(o.name=l.name),l.userData!==void 0&&(o.userData=l.userData),n[l.uuid]=o}}return n}parseMaterials(e,t){let n={},s={};if(e!==void 0){let r=new Ec;r.setTextures(t);for(let a=0,o=e.length;a<o;a++){let l=e[a];n[l.uuid]===void 0&&(n[l.uuid]=r.parse(l)),s[l.uuid]=n[l.uuid]}}return s}parseAnimations(e){let t={};if(e!==void 0)for(let n=0;n<e.length;n++){let s=e[n],r=ps.parse(s);t[r.uuid]=r}return t}parseImages(e,t){let n=this,s={},r;function a(l){return n.manager.itemStart(l),r.load(l,function(){n.manager.itemEnd(l)},void 0,function(){n.manager.itemError(l),n.manager.itemEnd(l)})}function o(l){if(typeof l=="string"){let c=l,h=/^(\/\/)|([a-z]+:(\/\/)?)/i.test(c)?c:n.resourcePath+c;return a(h)}else return l.data?{data:Vs(l.type,l.data),width:l.width,height:l.height}:null}if(e!==void 0&&e.length>0){let l=new Ca(t);r=new ms(l),r.setCrossOrigin(this.crossOrigin);for(let c=0,h=e.length;c<h;c++){let f=e[c],u=f.url;if(Array.isArray(u)){let d=[];for(let m=0,v=u.length;m<v;m++){let p=u[m],g=o(p);g!==null&&(g instanceof HTMLImageElement?d.push(g):d.push(new Jt(g.data,g.width,g.height)))}s[f.uuid]=new ii(d)}else{let d=o(f.url);s[f.uuid]=new ii(d)}}}return s}async parseImagesAsync(e){let t=this,n={},s;async function r(a){if(typeof a=="string"){let o=a,l=/^(\/\/)|([a-z]+:(\/\/)?)/i.test(o)?o:t.resourcePath+o;return await s.loadAsync(l)}else return a.data?{data:Vs(a.type,a.data),width:a.width,height:a.height}:null}if(e!==void 0&&e.length>0){s=new ms(this.manager),s.setCrossOrigin(this.crossOrigin);for(let a=0,o=e.length;a<o;a++){let l=e[a],c=l.url;if(Array.isArray(c)){let h=[];for(let f=0,u=c.length;f<u;f++){let d=c[f],m=await r(d);m!==null&&(m instanceof HTMLImageElement?h.push(m):h.push(new Jt(m.data,m.width,m.height)))}n[l.uuid]=new ii(h)}else{let h=await r(l.url);n[l.uuid]=new ii(h)}}}return n}parseTextures(e,t){function n(r,a){return typeof r=="number"?r:(console.warn("THREE.ObjectLoader.parseTexture: Constant should be in numeric form.",r),a[r])}let s={};if(e!==void 0)for(let r=0,a=e.length;r<a;r++){let o=e[r];o.image===void 0&&console.warn('THREE.ObjectLoader: No "image" specified for',o.uuid),t[o.image]===void 0&&console.warn("THREE.ObjectLoader: Undefined image",o.image);let l=t[o.image],c=l.data,h;Array.isArray(c)?(h=new rs,c.length===6&&(h.needsUpdate=!0)):(c&&c.data?h=new Jt:h=new wt,c&&(h.needsUpdate=!0)),h.source=l,h.uuid=o.uuid,o.name!==void 0&&(h.name=o.name),o.mapping!==void 0&&(h.mapping=n(o.mapping,DM)),o.channel!==void 0&&(h.channel=o.channel),o.offset!==void 0&&h.offset.fromArray(o.offset),o.repeat!==void 0&&h.repeat.fromArray(o.repeat),o.center!==void 0&&h.center.fromArray(o.center),o.rotation!==void 0&&(h.rotation=o.rotation),o.wrap!==void 0&&(h.wrapS=n(o.wrap[0],zp),h.wrapT=n(o.wrap[1],zp)),o.format!==void 0&&(h.format=o.format),o.internalFormat!==void 0&&(h.internalFormat=o.internalFormat),o.type!==void 0&&(h.type=o.type),o.colorSpace!==void 0&&(h.colorSpace=o.colorSpace),o.minFilter!==void 0&&(h.minFilter=n(o.minFilter,kp)),o.magFilter!==void 0&&(h.magFilter=n(o.magFilter,kp)),o.anisotropy!==void 0&&(h.anisotropy=o.anisotropy),o.flipY!==void 0&&(h.flipY=o.flipY),o.generateMipmaps!==void 0&&(h.generateMipmaps=o.generateMipmaps),o.premultiplyAlpha!==void 0&&(h.premultiplyAlpha=o.premultiplyAlpha),o.unpackAlignment!==void 0&&(h.unpackAlignment=o.unpackAlignment),o.compareFunction!==void 0&&(h.compareFunction=o.compareFunction),o.userData!==void 0&&(h.userData=o.userData),s[o.uuid]=h}return s}parseObject(e,t,n,s,r){let a;function o(u){return t[u]===void 0&&console.warn("THREE.ObjectLoader: Undefined geometry",u),t[u]}function l(u){if(u!==void 0){if(Array.isArray(u)){let d=[];for(let m=0,v=u.length;m<v;m++){let p=u[m];n[p]===void 0&&console.warn("THREE.ObjectLoader: Undefined material",p),d.push(n[p])}return d}return n[u]===void 0&&console.warn("THREE.ObjectLoader: Undefined material",u),n[u]}}function c(u){return s[u]===void 0&&console.warn("THREE.ObjectLoader: Undefined texture",u),s[u]}let h,f;switch(e.type){case"Scene":a=new js,e.background!==void 0&&(Number.isInteger(e.background)?a.background=new me(e.background):a.background=c(e.background)),e.environment!==void 0&&(a.environment=c(e.environment)),e.fog!==void 0&&(e.fog.type==="Fog"?a.fog=new Il(e.fog.color,e.fog.near,e.fog.far):e.fog.type==="FogExp2"&&(a.fog=new Rl(e.fog.color,e.fog.density)),e.fog.name!==""&&(a.fog.name=e.fog.name)),e.backgroundBlurriness!==void 0&&(a.backgroundBlurriness=e.backgroundBlurriness),e.backgroundIntensity!==void 0&&(a.backgroundIntensity=e.backgroundIntensity),e.backgroundRotation!==void 0&&a.backgroundRotation.fromArray(e.backgroundRotation),e.environmentIntensity!==void 0&&(a.environmentIntensity=e.environmentIntensity),e.environmentRotation!==void 0&&a.environmentRotation.fromArray(e.environmentRotation);break;case"PerspectiveCamera":a=new Tt(e.fov,e.aspect,e.near,e.far),e.focus!==void 0&&(a.focus=e.focus),e.zoom!==void 0&&(a.zoom=e.zoom),e.filmGauge!==void 0&&(a.filmGauge=e.filmGauge),e.filmOffset!==void 0&&(a.filmOffset=e.filmOffset),e.view!==void 0&&(a.view=Object.assign({},e.view));break;case"OrthographicCamera":a=new wi(e.left,e.right,e.top,e.bottom,e.near,e.far),e.zoom!==void 0&&(a.zoom=e.zoom),e.view!==void 0&&(a.view=Object.assign({},e.view));break;case"AmbientLight":a=new yc(e.color,e.intensity);break;case"DirectionalLight":a=new Ac(e.color,e.intensity),a.target=e.target||"";break;case"PointLight":a=new xc(e.color,e.intensity,e.distance,e.decay);break;case"RectAreaLight":a=new Mc(e.color,e.intensity,e.width,e.height);break;case"SpotLight":a=new _c(e.color,e.intensity,e.distance,e.angle,e.penumbra,e.decay),a.target=e.target||"";break;case"HemisphereLight":a=new vc(e.color,e.groundColor,e.intensity);break;case"LightProbe":a=new bc().fromJSON(e);break;case"SkinnedMesh":h=o(e.geometry),f=l(e.material),a=new Dl(h,f),e.bindMode!==void 0&&(a.bindMode=e.bindMode),e.bindMatrix!==void 0&&a.bindMatrix.fromArray(e.bindMatrix),e.skeleton!==void 0&&(a.skeleton=e.skeleton);break;case"Mesh":h=o(e.geometry),f=l(e.material),a=new dt(h,f);break;case"InstancedMesh":h=o(e.geometry),f=l(e.material);let u=e.count,d=e.instanceMatrix,m=e.instanceColor;a=new Nl(h,f,u),a.instanceMatrix=new Ti(new Float32Array(d.array),16),m!==void 0&&(a.instanceColor=new Ti(new Float32Array(m.array),m.itemSize));break;case"BatchedMesh":h=o(e.geometry),f=l(e.material),a=new Ol(e.maxInstanceCount,e.maxVertexCount,e.maxIndexCount,f),a.geometry=h,a.perObjectFrustumCulled=e.perObjectFrustumCulled,a.sortObjects=e.sortObjects,a._drawRanges=e.drawRanges,a._reservedRanges=e.reservedRanges,a._visibility=e.visibility,a._active=e.active,a._bounds=e.bounds.map(v=>{let p=new Ot;p.min.fromArray(v.boxMin),p.max.fromArray(v.boxMax);let g=new Dt;return g.radius=v.sphereRadius,g.center.fromArray(v.sphereCenter),{boxInitialized:v.boxInitialized,box:p,sphereInitialized:v.sphereInitialized,sphere:g}}),a._maxInstanceCount=e.maxInstanceCount,a._maxVertexCount=e.maxVertexCount,a._maxIndexCount=e.maxIndexCount,a._geometryInitialized=e.geometryInitialized,a._geometryCount=e.geometryCount,a._matricesTexture=c(e.matricesTexture.uuid),e.colorsTexture!==void 0&&(a._colorsTexture=c(e.colorsTexture.uuid));break;case"LOD":a=new Pl;break;case"Line":a=new qn(o(e.geometry),l(e.material));break;case"LineLoop":a=new zl(o(e.geometry),l(e.material));break;case"LineSegments":a=new wn(o(e.geometry),l(e.material));break;case"PointCloud":case"Points":a=new kl(o(e.geometry),l(e.material));break;case"Sprite":a=new Ll(l(e.material));break;case"Group":a=new Gn;break;case"Bone":a=new ua;break;default:a=new st}if(a.uuid=e.uuid,e.name!==void 0&&(a.name=e.name),e.matrix!==void 0?(a.matrix.fromArray(e.matrix),e.matrixAutoUpdate!==void 0&&(a.matrixAutoUpdate=e.matrixAutoUpdate),a.matrixAutoUpdate&&a.matrix.decompose(a.position,a.quaternion,a.scale)):(e.position!==void 0&&a.position.fromArray(e.position),e.rotation!==void 0&&a.rotation.fromArray(e.rotation),e.quaternion!==void 0&&a.quaternion.fromArray(e.quaternion),e.scale!==void 0&&a.scale.fromArray(e.scale)),e.up!==void 0&&a.up.fromArray(e.up),e.castShadow!==void 0&&(a.castShadow=e.castShadow),e.receiveShadow!==void 0&&(a.receiveShadow=e.receiveShadow),e.shadow&&(e.shadow.intensity!==void 0&&(a.shadow.intensity=e.shadow.intensity),e.shadow.bias!==void 0&&(a.shadow.bias=e.shadow.bias),e.shadow.normalBias!==void 0&&(a.shadow.normalBias=e.shadow.normalBias),e.shadow.radius!==void 0&&(a.shadow.radius=e.shadow.radius),e.shadow.mapSize!==void 0&&a.shadow.mapSize.fromArray(e.shadow.mapSize),e.shadow.camera!==void 0&&(a.shadow.camera=this.parseObject(e.shadow.camera))),e.visible!==void 0&&(a.visible=e.visible),e.frustumCulled!==void 0&&(a.frustumCulled=e.frustumCulled),e.renderOrder!==void 0&&(a.renderOrder=e.renderOrder),e.userData!==void 0&&(a.userData=e.userData),e.layers!==void 0&&(a.layers.mask=e.layers),e.children!==void 0){let u=e.children;for(let d=0;d<u.length;d++)a.add(this.parseObject(u[d],t,n,s,r))}if(e.animations!==void 0){let u=e.animations;for(let d=0;d<u.length;d++){let m=u[d];a.animations.push(r[m])}}if(e.type==="LOD"){e.autoUpdate!==void 0&&(a.autoUpdate=e.autoUpdate);let u=e.levels;for(let d=0;d<u.length;d++){let m=u[d],v=a.getObjectByProperty("uuid",m.object);v!==void 0&&a.addLevel(v,m.distance,m.hysteresis)}}return a}bindSkeletons(e,t){Object.keys(t).length!==0&&e.traverse(function(n){if(n.isSkinnedMesh===!0&&n.skeleton!==void 0){let s=t[n.skeleton];s===void 0?console.warn("THREE.ObjectLoader: No skeleton found with UUID:",n.skeleton):n.bind(s,n.bindMatrix)}})}bindLightTargets(e){e.traverse(function(t){if(t.isDirectionalLight||t.isSpotLight){let n=t.target,s=e.getObjectByProperty("uuid",n);s!==void 0?t.target=s:t.target=new st}})}},DM={UVMapping:Dc,CubeReflectionMapping:li,CubeRefractionMapping:bi,EquirectangularReflectionMapping:Wr,EquirectangularRefractionMapping:Xr,CubeUVReflectionMapping:ar},zp={RepeatWrapping:qr,ClampToEdgeWrapping:bn,MirroredRepeatWrapping:Yr},kp={NearestFilter:Lt,NearestMipmapNearestFilter:If,NearestMipmapLinearFilter:ks,LinearFilter:At,LinearMipmapNearestFilter:Ur,LinearMipmapLinearFilter:hn},qu=class extends Xt{constructor(e){super(e),this.isImageBitmapLoader=!0,typeof createImageBitmap>"u"&&console.warn("THREE.ImageBitmapLoader: createImageBitmap() not supported."),typeof fetch>"u"&&console.warn("THREE.ImageBitmapLoader: fetch() not supported."),this.options={premultiplyAlpha:"none"}}setOptions(e){return this.options=e,this}load(e,t,n,s){e===void 0&&(e=""),this.path!==void 0&&(e=this.path+e),e=this.manager.resolveURL(e);let r=this,a=si.get(e);if(a!==void 0){if(r.manager.itemStart(e),a.then){a.then(c=>{t&&t(c),r.manager.itemEnd(e)}).catch(c=>{s&&s(c)});return}return setTimeout(function(){t&&t(a),r.manager.itemEnd(e)},0),a}let o={};o.credentials=this.crossOrigin==="anonymous"?"same-origin":"include",o.headers=this.requestHeader;let l=fetch(e,o).then(function(c){return c.blob()}).then(function(c){return createImageBitmap(c,Object.assign(r.options,{colorSpaceConversion:"none"}))}).then(function(c){return si.add(e,c),t&&t(c),r.manager.itemEnd(e),c}).catch(function(c){s&&s(c),si.remove(e),r.manager.itemError(e),r.manager.itemEnd(e)});si.add(e,l),r.manager.itemStart(e)}},Do,La=class{static getContext(){return Do===void 0&&(Do=new(window.AudioContext||window.webkitAudioContext)),Do}static setContext(e){Do=e}},Yu=class extends Xt{constructor(e){super(e)}load(e,t,n,s){let r=this,a=new On(this.manager);a.setResponseType("arraybuffer"),a.setPath(this.path),a.setRequestHeader(this.requestHeader),a.setWithCredentials(this.withCredentials),a.load(e,function(l){try{let c=l.slice(0);La.getContext().decodeAudioData(c,function(f){t(f)}).catch(o)}catch(c){o(c)}},n,s);function o(l){s?s(l):console.error(l),r.manager.itemError(e)}}},Vp=new Oe,Hp=new Oe,Vi=new Oe,Qu=class{constructor(){this.type="StereoCamera",this.aspect=1,this.eyeSep=.064,this.cameraL=new Tt,this.cameraL.layers.enable(1),this.cameraL.matrixAutoUpdate=!1,this.cameraR=new Tt,this.cameraR.layers.enable(2),this.cameraR.matrixAutoUpdate=!1,this._cache={focus:null,fov:null,aspect:null,near:null,far:null,zoom:null,eyeSep:null}}update(e){let t=this._cache;if(t.focus!==e.focus||t.fov!==e.fov||t.aspect!==e.aspect*this.aspect||t.near!==e.near||t.far!==e.far||t.zoom!==e.zoom||t.eyeSep!==this.eyeSep){t.focus=e.focus,t.fov=e.fov,t.aspect=e.aspect*this.aspect,t.near=e.near,t.far=e.far,t.zoom=e.zoom,t.eyeSep=this.eyeSep,Vi.copy(e.projectionMatrix);let s=t.eyeSep/2,r=s*t.near/t.focus,a=t.near*Math.tan(es*t.fov*.5)/t.zoom,o,l;Hp.elements[12]=-s,Vp.elements[12]=s,o=-a*t.aspect+r,l=a*t.aspect+r,Vi.elements[0]=2*t.near/(l-o),Vi.elements[8]=(l+o)/(l-o),this.cameraL.projectionMatrix.copy(Vi),o=-a*t.aspect-r,l=a*t.aspect-r,Vi.elements[0]=2*t.near/(l-o),Vi.elements[8]=(l+o)/(l-o),this.cameraR.projectionMatrix.copy(Vi)}this.cameraL.matrixWorld.copy(e.matrixWorld).multiply(Hp),this.cameraR.matrixWorld.copy(e.matrixWorld).multiply(Vp)}},Cc=class{constructor(e=!0){this.autoStart=e,this.startTime=0,this.oldTime=0,this.elapsedTime=0,this.running=!1}start(){this.startTime=Gp(),this.oldTime=this.startTime,this.elapsedTime=0,this.running=!0}stop(){this.getElapsedTime(),this.running=!1,this.autoStart=!1}getElapsedTime(){return this.getDelta(),this.elapsedTime}getDelta(){let e=0;if(this.autoStart&&!this.running)return this.start(),0;if(this.running){let t=Gp();e=(t-this.oldTime)/1e3,this.oldTime=t,this.elapsedTime+=e}return e}};function Gp(){return performance.now()}var Hi=new R,Wp=new Gt,UM=new R,Gi=new R,Zu=class extends st{constructor(){super(),this.type="AudioListener",this.context=La.getContext(),this.gain=this.context.createGain(),this.gain.connect(this.context.destination),this.filter=null,this.timeDelta=0,this._clock=new Cc}getInput(){return this.gain}removeFilter(){return this.filter!==null&&(this.gain.disconnect(this.filter),this.filter.disconnect(this.context.destination),this.gain.connect(this.context.destination),this.filter=null),this}getFilter(){return this.filter}setFilter(e){return this.filter!==null?(this.gain.disconnect(this.filter),this.filter.disconnect(this.context.destination)):this.gain.disconnect(this.context.destination),this.filter=e,this.gain.connect(this.filter),this.filter.connect(this.context.destination),this}getMasterVolume(){return this.gain.gain.value}setMasterVolume(e){return this.gain.gain.setTargetAtTime(e,this.context.currentTime,.01),this}updateMatrixWorld(e){super.updateMatrixWorld(e);let t=this.context.listener,n=this.up;if(this.timeDelta=this._clock.getDelta(),this.matrixWorld.decompose(Hi,Wp,UM),Gi.set(0,0,-1).applyQuaternion(Wp),t.positionX){let s=this.context.currentTime+this.timeDelta;t.positionX.linearRampToValueAtTime(Hi.x,s),t.positionY.linearRampToValueAtTime(Hi.y,s),t.positionZ.linearRampToValueAtTime(Hi.z,s),t.forwardX.linearRampToValueAtTime(Gi.x,s),t.forwardY.linearRampToValueAtTime(Gi.y,s),t.forwardZ.linearRampToValueAtTime(Gi.z,s),t.upX.linearRampToValueAtTime(n.x,s),t.upY.linearRampToValueAtTime(n.y,s),t.upZ.linearRampToValueAtTime(n.z,s)}else t.setPosition(Hi.x,Hi.y,Hi.z),t.setOrientation(Gi.x,Gi.y,Gi.z,n.x,n.y,n.z)}},Rc=class extends st{constructor(e){super(),this.type="Audio",this.listener=e,this.context=e.context,this.gain=this.context.createGain(),this.gain.connect(e.getInput()),this.autoplay=!1,this.buffer=null,this.detune=0,this.loop=!1,this.loopStart=0,this.loopEnd=0,this.offset=0,this.duration=void 0,this.playbackRate=1,this.isPlaying=!1,this.hasPlaybackControl=!0,this.source=null,this.sourceType="empty",this._startedAt=0,this._progress=0,this._connected=!1,this.filters=[]}getOutput(){return this.gain}setNodeSource(e){return this.hasPlaybackControl=!1,this.sourceType="audioNode",this.source=e,this.connect(),this}setMediaElementSource(e){return this.hasPlaybackControl=!1,this.sourceType="mediaNode",this.source=this.context.createMediaElementSource(e),this.connect(),this}setMediaStreamSource(e){return this.hasPlaybackControl=!1,this.sourceType="mediaStreamNode",this.source=this.context.createMediaStreamSource(e),this.connect(),this}setBuffer(e){return this.buffer=e,this.sourceType="buffer",this.autoplay&&this.play(),this}play(e=0){if(this.isPlaying===!0){console.warn("THREE.Audio: Audio is already playing.");return}if(this.hasPlaybackControl===!1){console.warn("THREE.Audio: this Audio has no playback control.");return}this._startedAt=this.context.currentTime+e;let t=this.context.createBufferSource();return t.buffer=this.buffer,t.loop=this.loop,t.loopStart=this.loopStart,t.loopEnd=this.loopEnd,t.onended=this.onEnded.bind(this),t.start(this._startedAt,this._progress+this.offset,this.duration),this.isPlaying=!0,this.source=t,this.setDetune(this.detune),this.setPlaybackRate(this.playbackRate),this.connect()}pause(){if(this.hasPlaybackControl===!1){console.warn("THREE.Audio: this Audio has no playback control.");return}return this.isPlaying===!0&&(this._progress+=Math.max(this.context.currentTime-this._startedAt,0)*this.playbackRate,this.loop===!0&&(this._progress=this._progress%(this.duration||this.buffer.duration)),this.source.stop(),this.source.onended=null,this.isPlaying=!1),this}stop(e=0){if(this.hasPlaybackControl===!1){console.warn("THREE.Audio: this Audio has no playback control.");return}return this._progress=0,this.source!==null&&(this.source.stop(this.context.currentTime+e),this.source.onended=null),this.isPlaying=!1,this}connect(){if(this.filters.length>0){this.source.connect(this.filters[0]);for(let e=1,t=this.filters.length;e<t;e++)this.filters[e-1].connect(this.filters[e]);this.filters[this.filters.length-1].connect(this.getOutput())}else this.source.connect(this.getOutput());return this._connected=!0,this}disconnect(){if(this._connected!==!1){if(this.filters.length>0){this.source.disconnect(this.filters[0]);for(let e=1,t=this.filters.length;e<t;e++)this.filters[e-1].disconnect(this.filters[e]);this.filters[this.filters.length-1].disconnect(this.getOutput())}else this.source.disconnect(this.getOutput());return this._connected=!1,this}}getFilters(){return this.filters}setFilters(e){return e||(e=[]),this._connected===!0?(this.disconnect(),this.filters=e.slice(),this.connect()):this.filters=e.slice(),this}setDetune(e){return this.detune=e,this.isPlaying===!0&&this.source.detune!==void 0&&this.source.detune.setTargetAtTime(this.detune,this.context.currentTime,.01),this}getDetune(){return this.detune}getFilter(){return this.getFilters()[0]}setFilter(e){return this.setFilters(e?[e]:[])}setPlaybackRate(e){if(this.hasPlaybackControl===!1){console.warn("THREE.Audio: this Audio has no playback control.");return}return this.playbackRate=e,this.isPlaying===!0&&this.source.playbackRate.setTargetAtTime(this.playbackRate,this.context.currentTime,.01),this}getPlaybackRate(){return this.playbackRate}onEnded(){this.isPlaying=!1}getLoop(){return this.hasPlaybackControl===!1?(console.warn("THREE.Audio: this Audio has no playback control."),!1):this.loop}setLoop(e){if(this.hasPlaybackControl===!1){console.warn("THREE.Audio: this Audio has no playback control.");return}return this.loop=e,this.isPlaying===!0&&(this.source.loop=this.loop),this}setLoopStart(e){return this.loopStart=e,this}setLoopEnd(e){return this.loopEnd=e,this}getVolume(){return this.gain.gain.value}setVolume(e){return this.gain.gain.setTargetAtTime(e,this.context.currentTime,.01),this}},Wi=new R,Xp=new Gt,NM=new R,Xi=new R,Ju=class extends Rc{constructor(e){super(e),this.panner=this.context.createPanner(),this.panner.panningModel="HRTF",this.panner.connect(this.gain)}connect(){super.connect(),this.panner.connect(this.gain)}disconnect(){super.disconnect(),this.panner.disconnect(this.gain)}getOutput(){return this.panner}getRefDistance(){return this.panner.refDistance}setRefDistance(e){return this.panner.refDistance=e,this}getRolloffFactor(){return this.panner.rolloffFactor}setRolloffFactor(e){return this.panner.rolloffFactor=e,this}getDistanceModel(){return this.panner.distanceModel}setDistanceModel(e){return this.panner.distanceModel=e,this}getMaxDistance(){return this.panner.maxDistance}setMaxDistance(e){return this.panner.maxDistance=e,this}setDirectionalCone(e,t,n){return this.panner.coneInnerAngle=e,this.panner.coneOuterAngle=t,this.panner.coneOuterGain=n,this}updateMatrixWorld(e){if(super.updateMatrixWorld(e),this.hasPlaybackControl===!0&&this.isPlaying===!1)return;this.matrixWorld.decompose(Wi,Xp,NM),Xi.set(0,0,1).applyQuaternion(Xp);let t=this.panner;if(t.positionX){let n=this.context.currentTime+this.listener.timeDelta;t.positionX.linearRampToValueAtTime(Wi.x,n),t.positionY.linearRampToValueAtTime(Wi.y,n),t.positionZ.linearRampToValueAtTime(Wi.z,n),t.orientationX.linearRampToValueAtTime(Xi.x,n),t.orientationY.linearRampToValueAtTime(Xi.y,n),t.orientationZ.linearRampToValueAtTime(Xi.z,n)}else t.setPosition(Wi.x,Wi.y,Wi.z),t.setOrientation(Xi.x,Xi.y,Xi.z)}},Ku=class{constructor(e,t=2048){this.analyser=e.context.createAnalyser(),this.analyser.fftSize=t,this.data=new Uint8Array(this.analyser.frequencyBinCount),e.getOutput().connect(this.analyser)}getFrequencyData(){return this.analyser.getByteFrequencyData(this.data),this.data}getAverageFrequency(){let e=0,t=this.getFrequencyData();for(let n=0;n<t.length;n++)e+=t[n];return e/t.length}},Ic=class{constructor(e,t,n){this.binding=e,this.valueSize=n;let s,r,a;switch(t){case"quaternion":s=this._slerp,r=this._slerpAdditive,a=this._setAdditiveIdentityQuaternion,this.buffer=new Float64Array(n*6),this._workIndex=5;break;case"string":case"bool":s=this._select,r=this._select,a=this._setAdditiveIdentityOther,this.buffer=new Array(n*5);break;default:s=this._lerp,r=this._lerpAdditive,a=this._setAdditiveIdentityNumeric,this.buffer=new Float64Array(n*5)}this._mixBufferRegion=s,this._mixBufferRegionAdditive=r,this._setIdentity=a,this._origIndex=3,this._addIndex=4,this.cumulativeWeight=0,this.cumulativeWeightAdditive=0,this.useCount=0,this.referenceCount=0}accumulate(e,t){let n=this.buffer,s=this.valueSize,r=e*s+s,a=this.cumulativeWeight;if(a===0){for(let o=0;o!==s;++o)n[r+o]=n[o];a=t}else{a+=t;let o=t/a;this._mixBufferRegion(n,r,0,o,s)}this.cumulativeWeight=a}accumulateAdditive(e){let t=this.buffer,n=this.valueSize,s=n*this._addIndex;this.cumulativeWeightAdditive===0&&this._setIdentity(),this._mixBufferRegionAdditive(t,s,0,e,n),this.cumulativeWeightAdditive+=e}apply(e){let t=this.valueSize,n=this.buffer,s=e*t+t,r=this.cumulativeWeight,a=this.cumulativeWeightAdditive,o=this.binding;if(this.cumulativeWeight=0,this.cumulativeWeightAdditive=0,r<1){let l=t*this._origIndex;this._mixBufferRegion(n,s,l,1-r,t)}a>0&&this._mixBufferRegionAdditive(n,s,this._addIndex*t,1,t);for(let l=t,c=t+t;l!==c;++l)if(n[l]!==n[l+t]){o.setValue(n,s);break}}saveOriginalState(){let e=this.binding,t=this.buffer,n=this.valueSize,s=n*this._origIndex;e.getValue(t,s);for(let r=n,a=s;r!==a;++r)t[r]=t[s+r%n];this._setIdentity(),this.cumulativeWeight=0,this.cumulativeWeightAdditive=0}restoreOriginalState(){let e=this.valueSize*3;this.binding.setValue(this.buffer,e)}_setAdditiveIdentityNumeric(){let e=this._addIndex*this.valueSize,t=e+this.valueSize;for(let n=e;n<t;n++)this.buffer[n]=0}_setAdditiveIdentityQuaternion(){this._setAdditiveIdentityNumeric(),this.buffer[this._addIndex*this.valueSize+3]=1}_setAdditiveIdentityOther(){let e=this._origIndex*this.valueSize,t=this._addIndex*this.valueSize;for(let n=0;n<this.valueSize;n++)this.buffer[t+n]=this.buffer[e+n]}_select(e,t,n,s,r){if(s>=.5)for(let a=0;a!==r;++a)e[t+a]=e[n+a]}_slerp(e,t,n,s){Gt.slerpFlat(e,t,e,t,e,n,s)}_slerpAdditive(e,t,n,s,r){let a=this._workIndex*r;Gt.multiplyQuaternionsFlat(e,a,e,t,e,n),Gt.slerpFlat(e,t,e,t,e,a,s)}_lerp(e,t,n,s,r){let a=1-s;for(let o=0;o!==r;++o){let l=t+o;e[l]=e[l]*a+e[n+o]*s}}_lerpAdditive(e,t,n,s,r){for(let a=0;a!==r;++a){let o=t+a;e[o]=e[o]+e[n+a]*s}}},qf="\\[\\]\\.:\\/",OM=new RegExp("["+qf+"]","g"),Yf="[^"+qf+"]",FM="[^"+qf.replace("\\.","")+"]",BM=/((?:WC+[\/:])*)/.source.replace("WC",Yf),zM=/(WCOD+)?/.source.replace("WCOD",FM),kM=/(?:\.(WC+)(?:\[(.+)\])?)?/.source.replace("WC",Yf),VM=/\.(WC+)(?:\[(.+)\])?/.source.replace("WC",Yf),HM=new RegExp("^"+BM+zM+kM+VM+"$"),GM=["material","materials","bones","map"],$u=class{constructor(e,t,n){let s=n||ht.parseTrackName(t);this._targetGroup=e,this._bindings=e.subscribe_(t,s)}getValue(e,t){this.bind();let n=this._targetGroup.nCachedObjects_,s=this._bindings[n];s!==void 0&&s.getValue(e,t)}setValue(e,t){let n=this._bindings;for(let s=this._targetGroup.nCachedObjects_,r=n.length;s!==r;++s)n[s].setValue(e,t)}bind(){let e=this._bindings;for(let t=this._targetGroup.nCachedObjects_,n=e.length;t!==n;++t)e[t].bind()}unbind(){let e=this._bindings;for(let t=this._targetGroup.nCachedObjects_,n=e.length;t!==n;++t)e[t].unbind()}},ht=class i{constructor(e,t,n){this.path=t,this.parsedPath=n||i.parseTrackName(t),this.node=i.findNode(e,this.parsedPath.nodeName),this.rootNode=e,this.getValue=this._getValue_unbound,this.setValue=this._setValue_unbound}static create(e,t,n){return e&&e.isAnimationObjectGroup?new i.Composite(e,t,n):new i(e,t,n)}static sanitizeNodeName(e){return e.replace(/\s/g,"_").replace(OM,"")}static parseTrackName(e){let t=HM.exec(e);if(t===null)throw new Error("PropertyBinding: Cannot parse trackName: "+e);let n={nodeName:t[2],objectName:t[3],objectIndex:t[4],propertyName:t[5],propertyIndex:t[6]},s=n.nodeName&&n.nodeName.lastIndexOf(".");if(s!==void 0&&s!==-1){let r=n.nodeName.substring(s+1);GM.indexOf(r)!==-1&&(n.nodeName=n.nodeName.substring(0,s),n.objectName=r)}if(n.propertyName===null||n.propertyName.length===0)throw new Error("PropertyBinding: can not parse propertyName from trackName: "+e);return n}static findNode(e,t){if(t===void 0||t===""||t==="."||t===-1||t===e.name||t===e.uuid)return e;if(e.skeleton){let n=e.skeleton.getBoneByName(t);if(n!==void 0)return n}if(e.children){let n=function(r){for(let a=0;a<r.length;a++){let o=r[a];if(o.name===t||o.uuid===t)return o;let l=n(o.children);if(l)return l}return null},s=n(e.children);if(s)return s}return null}_getValue_unavailable(){}_setValue_unavailable(){}_getValue_direct(e,t){e[t]=this.targetObject[this.propertyName]}_getValue_array(e,t){let n=this.resolvedProperty;for(let s=0,r=n.length;s!==r;++s)e[t++]=n[s]}_getValue_arrayElement(e,t){e[t]=this.resolvedProperty[this.propertyIndex]}_getValue_toArray(e,t){this.resolvedProperty.toArray(e,t)}_setValue_direct(e,t){this.targetObject[this.propertyName]=e[t]}_setValue_direct_setNeedsUpdate(e,t){this.targetObject[this.propertyName]=e[t],this.targetObject.needsUpdate=!0}_setValue_direct_setMatrixWorldNeedsUpdate(e,t){this.targetObject[this.propertyName]=e[t],this.targetObject.matrixWorldNeedsUpdate=!0}_setValue_array(e,t){let n=this.resolvedProperty;for(let s=0,r=n.length;s!==r;++s)n[s]=e[t++]}_setValue_array_setNeedsUpdate(e,t){let n=this.resolvedProperty;for(let s=0,r=n.length;s!==r;++s)n[s]=e[t++];this.targetObject.needsUpdate=!0}_setValue_array_setMatrixWorldNeedsUpdate(e,t){let n=this.resolvedProperty;for(let s=0,r=n.length;s!==r;++s)n[s]=e[t++];this.targetObject.matrixWorldNeedsUpdate=!0}_setValue_arrayElement(e,t){this.resolvedProperty[this.propertyIndex]=e[t]}_setValue_arrayElement_setNeedsUpdate(e,t){this.resolvedProperty[this.propertyIndex]=e[t],this.targetObject.needsUpdate=!0}_setValue_arrayElement_setMatrixWorldNeedsUpdate(e,t){this.resolvedProperty[this.propertyIndex]=e[t],this.targetObject.matrixWorldNeedsUpdate=!0}_setValue_fromArray(e,t){this.resolvedProperty.fromArray(e,t)}_setValue_fromArray_setNeedsUpdate(e,t){this.resolvedProperty.fromArray(e,t),this.targetObject.needsUpdate=!0}_setValue_fromArray_setMatrixWorldNeedsUpdate(e,t){this.resolvedProperty.fromArray(e,t),this.targetObject.matrixWorldNeedsUpdate=!0}_getValue_unbound(e,t){this.bind(),this.getValue(e,t)}_setValue_unbound(e,t){this.bind(),this.setValue(e,t)}bind(){let e=this.node,t=this.parsedPath,n=t.objectName,s=t.propertyName,r=t.propertyIndex;if(e||(e=i.findNode(this.rootNode,t.nodeName),this.node=e),this.getValue=this._getValue_unavailable,this.setValue=this._setValue_unavailable,!e){console.warn("THREE.PropertyBinding: No target node found for track: "+this.path+".");return}if(n){let c=t.objectIndex;switch(n){case"materials":if(!e.material){console.error("THREE.PropertyBinding: Can not bind to material as node does not have a material.",this);return}if(!e.material.materials){console.error("THREE.PropertyBinding: Can not bind to material.materials as node.material does not have a materials array.",this);return}e=e.material.materials;break;case"bones":if(!e.skeleton){console.error("THREE.PropertyBinding: Can not bind to bones as node does not have a skeleton.",this);return}e=e.skeleton.bones;for(let h=0;h<e.length;h++)if(e[h].name===c){c=h;break}break;case"map":if("map"in e){e=e.map;break}if(!e.material){console.error("THREE.PropertyBinding: Can not bind to material as node does not have a material.",this);return}if(!e.material.map){console.error("THREE.PropertyBinding: Can not bind to material.map as node.material does not have a map.",this);return}e=e.material.map;break;default:if(e[n]===void 0){console.error("THREE.PropertyBinding: Can not bind to objectName of node undefined.",this);return}e=e[n]}if(c!==void 0){if(e[c]===void 0){console.error("THREE.PropertyBinding: Trying to bind to objectIndex of objectName, but is undefined.",this,e);return}e=e[c]}}let a=e[s];if(a===void 0){let c=t.nodeName;console.error("THREE.PropertyBinding: Trying to update property for track: "+c+"."+s+" but it wasn't found.",e);return}let o=this.Versioning.None;this.targetObject=e,e.needsUpdate!==void 0?o=this.Versioning.NeedsUpdate:e.matrixWorldNeedsUpdate!==void 0&&(o=this.Versioning.MatrixWorldNeedsUpdate);let l=this.BindingType.Direct;if(r!==void 0){if(s==="morphTargetInfluences"){if(!e.geometry){console.error("THREE.PropertyBinding: Can not bind to morphTargetInfluences because node does not have a geometry.",this);return}if(!e.geometry.morphAttributes){console.error("THREE.PropertyBinding: Can not bind to morphTargetInfluences because node does not have a geometry.morphAttributes.",this);return}e.morphTargetDictionary[r]!==void 0&&(r=e.morphTargetDictionary[r])}l=this.BindingType.ArrayElement,this.resolvedProperty=a,this.propertyIndex=r}else a.fromArray!==void 0&&a.toArray!==void 0?(l=this.BindingType.HasFromToArray,this.resolvedProperty=a):Array.isArray(a)?(l=this.BindingType.EntireArray,this.resolvedProperty=a):this.propertyName=s;this.getValue=this.GetterByBindingType[l],this.setValue=this.SetterByBindingTypeAndVersioning[l][o]}unbind(){this.node=null,this.getValue=this._getValue_unbound,this.setValue=this._setValue_unbound}};ht.Composite=$u;ht.prototype.BindingType={Direct:0,EntireArray:1,ArrayElement:2,HasFromToArray:3};ht.prototype.Versioning={None:0,NeedsUpdate:1,MatrixWorldNeedsUpdate:2};ht.prototype.GetterByBindingType=[ht.prototype._getValue_direct,ht.prototype._getValue_array,ht.prototype._getValue_arrayElement,ht.prototype._getValue_toArray];ht.prototype.SetterByBindingTypeAndVersioning=[[ht.prototype._setValue_direct,ht.prototype._setValue_direct_setNeedsUpdate,ht.prototype._setValue_direct_setMatrixWorldNeedsUpdate],[ht.prototype._setValue_array,ht.prototype._setValue_array_setNeedsUpdate,ht.prototype._setValue_array_setMatrixWorldNeedsUpdate],[ht.prototype._setValue_arrayElement,ht.prototype._setValue_arrayElement_setNeedsUpdate,ht.prototype._setValue_arrayElement_setMatrixWorldNeedsUpdate],[ht.prototype._setValue_fromArray,ht.prototype._setValue_fromArray_setNeedsUpdate,ht.prototype._setValue_fromArray_setMatrixWorldNeedsUpdate]];var ju=class{constructor(){this.isAnimationObjectGroup=!0,this.uuid=un(),this._objects=Array.prototype.slice.call(arguments),this.nCachedObjects_=0;let e={};this._indicesByUUID=e;for(let n=0,s=arguments.length;n!==s;++n)e[arguments[n].uuid]=n;this._paths=[],this._parsedPaths=[],this._bindings=[],this._bindingsIndicesByPath={};let t=this;this.stats={objects:{get total(){return t._objects.length},get inUse(){return this.total-t.nCachedObjects_}},get bindingsPerObject(){return t._bindings.length}}}add(){let e=this._objects,t=this._indicesByUUID,n=this._paths,s=this._parsedPaths,r=this._bindings,a=r.length,o,l=e.length,c=this.nCachedObjects_;for(let h=0,f=arguments.length;h!==f;++h){let u=arguments[h],d=u.uuid,m=t[d];if(m===void 0){m=l++,t[d]=m,e.push(u);for(let v=0,p=a;v!==p;++v)r[v].push(new ht(u,n[v],s[v]))}else if(m<c){o=e[m];let v=--c,p=e[v];t[p.uuid]=m,e[m]=p,t[d]=v,e[v]=u;for(let g=0,x=a;g!==x;++g){let _=r[g],y=_[v],P=_[m];_[m]=y,P===void 0&&(P=new ht(u,n[g],s[g])),_[v]=P}}else e[m]!==o&&console.error("THREE.AnimationObjectGroup: Different objects with the same UUID detected. Clean the caches or recreate your infrastructure when reloading scenes.")}this.nCachedObjects_=c}remove(){let e=this._objects,t=this._indicesByUUID,n=this._bindings,s=n.length,r=this.nCachedObjects_;for(let a=0,o=arguments.length;a!==o;++a){let l=arguments[a],c=l.uuid,h=t[c];if(h!==void 0&&h>=r){let f=r++,u=e[f];t[u.uuid]=h,e[h]=u,t[c]=f,e[f]=l;for(let d=0,m=s;d!==m;++d){let v=n[d],p=v[f],g=v[h];v[h]=p,v[f]=g}}}this.nCachedObjects_=r}uncache(){let e=this._objects,t=this._indicesByUUID,n=this._bindings,s=n.length,r=this.nCachedObjects_,a=e.length;for(let o=0,l=arguments.length;o!==l;++o){let c=arguments[o],h=c.uuid,f=t[h];if(f!==void 0)if(delete t[h],f<r){let u=--r,d=e[u],m=--a,v=e[m];t[d.uuid]=f,e[f]=d,t[v.uuid]=u,e[u]=v,e.pop();for(let p=0,g=s;p!==g;++p){let x=n[p],_=x[u],y=x[m];x[f]=_,x[u]=y,x.pop()}}else{let u=--a,d=e[u];u>0&&(t[d.uuid]=f),e[f]=d,e.pop();for(let m=0,v=s;m!==v;++m){let p=n[m];p[f]=p[u],p.pop()}}}this.nCachedObjects_=r}subscribe_(e,t){let n=this._bindingsIndicesByPath,s=n[e],r=this._bindings;if(s!==void 0)return r[s];let a=this._paths,o=this._parsedPaths,l=this._objects,c=l.length,h=this.nCachedObjects_,f=new Array(c);s=r.length,n[e]=s,a.push(e),o.push(t),r.push(f);for(let u=h,d=l.length;u!==d;++u){let m=l[u];f[u]=new ht(m,e,t)}return f}unsubscribe_(e){let t=this._bindingsIndicesByPath,n=t[e];if(n!==void 0){let s=this._paths,r=this._parsedPaths,a=this._bindings,o=a.length-1,l=a[o],c=e[o];t[c]=n,a[n]=l,a.pop(),r[n]=r[o],r.pop(),s[n]=s[o],s.pop()}}},Lc=class{constructor(e,t,n=null,s=t.blendMode){this._mixer=e,this._clip=t,this._localRoot=n,this.blendMode=s;let r=t.tracks,a=r.length,o=new Array(a),l={endingStart:Zi,endingEnd:Zi};for(let c=0;c!==a;++c){let h=r[c].createInterpolant(null);o[c]=h,h.settings=l}this._interpolantSettings=l,this._interpolants=o,this._propertyBindings=new Array(a),this._cacheIndex=null,this._byClipCacheIndex=null,this._timeScaleInterpolant=null,this._weightInterpolant=null,this.loop=Um,this._loopCount=-1,this._startTime=null,this.time=0,this.timeScale=1,this._effectiveTimeScale=1,this.weight=1,this._effectiveWeight=1,this.repetitions=1/0,this.paused=!1,this.enabled=!0,this.clampWhenFinished=!1,this.zeroSlopeAtStart=!0,this.zeroSlopeAtEnd=!0}play(){return this._mixer._activateAction(this),this}stop(){return this._mixer._deactivateAction(this),this.reset()}reset(){return this.paused=!1,this.enabled=!0,this.time=0,this._loopCount=-1,this._startTime=null,this.stopFading().stopWarping()}isRunning(){return this.enabled&&!this.paused&&this.timeScale!==0&&this._startTime===null&&this._mixer._isActiveAction(this)}isScheduled(){return this._mixer._isActiveAction(this)}startAt(e){return this._startTime=e,this}setLoop(e,t){return this.loop=e,this.repetitions=t,this}setEffectiveWeight(e){return this.weight=e,this._effectiveWeight=this.enabled?e:0,this.stopFading()}getEffectiveWeight(){return this._effectiveWeight}fadeIn(e){return this._scheduleFading(e,0,1)}fadeOut(e){return this._scheduleFading(e,1,0)}crossFadeFrom(e,t,n){if(e.fadeOut(t),this.fadeIn(t),n){let s=this._clip.duration,r=e._clip.duration,a=r/s,o=s/r;e.warp(1,a,t),this.warp(o,1,t)}return this}crossFadeTo(e,t,n){return e.crossFadeFrom(this,t,n)}stopFading(){let e=this._weightInterpolant;return e!==null&&(this._weightInterpolant=null,this._mixer._takeBackControlInterpolant(e)),this}setEffectiveTimeScale(e){return this.timeScale=e,this._effectiveTimeScale=this.paused?0:e,this.stopWarping()}getEffectiveTimeScale(){return this._effectiveTimeScale}setDuration(e){return this.timeScale=this._clip.duration/e,this.stopWarping()}syncWith(e){return this.time=e.time,this.timeScale=e.timeScale,this.stopWarping()}halt(e){return this.warp(this._effectiveTimeScale,0,e)}warp(e,t,n){let s=this._mixer,r=s.time,a=this.timeScale,o=this._timeScaleInterpolant;o===null&&(o=s._lendControlInterpolant(),this._timeScaleInterpolant=o);let l=o.parameterPositions,c=o.sampleValues;return l[0]=r,l[1]=r+n,c[0]=e/a,c[1]=t/a,this}stopWarping(){let e=this._timeScaleInterpolant;return e!==null&&(this._timeScaleInterpolant=null,this._mixer._takeBackControlInterpolant(e)),this}getMixer(){return this._mixer}getClip(){return this._clip}getRoot(){return this._localRoot||this._mixer._root}_update(e,t,n,s){if(!this.enabled){this._updateWeight(e);return}let r=this._startTime;if(r!==null){let l=(e-r)*n;l<0||n===0?t=0:(this._startTime=null,t=n*l)}t*=this._updateTimeScale(e);let a=this._updateTime(t),o=this._updateWeight(e);if(o>0){let l=this._interpolants,c=this._propertyBindings;switch(this.blendMode){case kf:for(let h=0,f=l.length;h!==f;++h)l[h].evaluate(a),c[h].accumulateAdditive(o);break;case kc:default:for(let h=0,f=l.length;h!==f;++h)l[h].evaluate(a),c[h].accumulate(s,o)}}}_updateWeight(e){let t=0;if(this.enabled){t=this.weight;let n=this._weightInterpolant;if(n!==null){let s=n.evaluate(e)[0];t*=s,e>n.parameterPositions[1]&&(this.stopFading(),s===0&&(this.enabled=!1))}}return this._effectiveWeight=t,t}_updateTimeScale(e){let t=0;if(!this.paused){t=this.timeScale;let n=this._timeScaleInterpolant;if(n!==null){let s=n.evaluate(e)[0];t*=s,e>n.parameterPositions[1]&&(this.stopWarping(),t===0?this.paused=!0:this.timeScale=t)}}return this._effectiveTimeScale=t,t}_updateTime(e){let t=this._clip.duration,n=this.loop,s=this.time+e,r=this._loopCount,a=n===Nm;if(e===0)return r===-1?s:a&&(r&1)===1?t-s:s;if(n===Dm){r===-1&&(this._loopCount=0,this._setEndings(!0,!0,!1));e:{if(s>=t)s=t;else if(s<0)s=0;else{this.time=s;break e}this.clampWhenFinished?this.paused=!0:this.enabled=!1,this.time=s,this._mixer.dispatchEvent({type:"finished",action:this,direction:e<0?-1:1})}}else{if(r===-1&&(e>=0?(r=0,this._setEndings(!0,this.repetitions===0,a)):this._setEndings(this.repetitions===0,!0,a)),s>=t||s<0){let o=Math.floor(s/t);s-=t*o,r+=Math.abs(o);let l=this.repetitions-r;if(l<=0)this.clampWhenFinished?this.paused=!0:this.enabled=!1,s=e>0?t:0,this.time=s,this._mixer.dispatchEvent({type:"finished",action:this,direction:e>0?1:-1});else{if(l===1){let c=e<0;this._setEndings(c,!c,a)}else this._setEndings(!1,!1,a);this._loopCount=r,this.time=s,this._mixer.dispatchEvent({type:"loop",action:this,loopDelta:o})}}else this.time=s;if(a&&(r&1)===1)return t-s}return s}_setEndings(e,t,n){let s=this._interpolantSettings;n?(s.endingStart=Ji,s.endingEnd=Ji):(e?s.endingStart=this.zeroSlopeAtStart?Ji:Zi:s.endingStart=Zr,t?s.endingEnd=this.zeroSlopeAtEnd?Ji:Zi:s.endingEnd=Zr)}_scheduleFading(e,t,n){let s=this._mixer,r=s.time,a=this._weightInterpolant;a===null&&(a=s._lendControlInterpolant(),this._weightInterpolant=a);let o=a.parameterPositions,l=a.sampleValues;return o[0]=r,l[0]=t,o[1]=r+e,l[1]=n,this}},WM=new Float32Array(1),ef=class extends En{constructor(e){super(),this._root=e,this._initMemoryManager(),this._accuIndex=0,this.time=0,this.timeScale=1}_bindAction(e,t){let n=e._localRoot||this._root,s=e._clip.tracks,r=s.length,a=e._propertyBindings,o=e._interpolants,l=n.uuid,c=this._bindingsByRootAndName,h=c[l];h===void 0&&(h={},c[l]=h);for(let f=0;f!==r;++f){let u=s[f],d=u.name,m=h[d];if(m!==void 0)++m.referenceCount,a[f]=m;else{if(m=a[f],m!==void 0){m._cacheIndex===null&&(++m.referenceCount,this._addInactiveBinding(m,l,d));continue}let v=t&&t._propertyBindings[f].binding.parsedPath;m=new Ic(ht.create(n,d,v),u.ValueTypeName,u.getValueSize()),++m.referenceCount,this._addInactiveBinding(m,l,d),a[f]=m}o[f].resultBuffer=m.buffer}}_activateAction(e){if(!this._isActiveAction(e)){if(e._cacheIndex===null){let n=(e._localRoot||this._root).uuid,s=e._clip.uuid,r=this._actionsByClip[s];this._bindAction(e,r&&r.knownActions[0]),this._addInactiveAction(e,s,n)}let t=e._propertyBindings;for(let n=0,s=t.length;n!==s;++n){let r=t[n];r.useCount++===0&&(this._lendBinding(r),r.saveOriginalState())}this._lendAction(e)}}_deactivateAction(e){if(this._isActiveAction(e)){let t=e._propertyBindings;for(let n=0,s=t.length;n!==s;++n){let r=t[n];--r.useCount===0&&(r.restoreOriginalState(),this._takeBackBinding(r))}this._takeBackAction(e)}}_initMemoryManager(){this._actions=[],this._nActiveActions=0,this._actionsByClip={},this._bindings=[],this._nActiveBindings=0,this._bindingsByRootAndName={},this._controlInterpolants=[],this._nActiveControlInterpolants=0;let e=this;this.stats={actions:{get total(){return e._actions.length},get inUse(){return e._nActiveActions}},bindings:{get total(){return e._bindings.length},get inUse(){return e._nActiveBindings}},controlInterpolants:{get total(){return e._controlInterpolants.length},get inUse(){return e._nActiveControlInterpolants}}}}_isActiveAction(e){let t=e._cacheIndex;return t!==null&&t<this._nActiveActions}_addInactiveAction(e,t,n){let s=this._actions,r=this._actionsByClip,a=r[t];if(a===void 0)a={knownActions:[e],actionByRoot:{}},e._byClipCacheIndex=0,r[t]=a;else{let o=a.knownActions;e._byClipCacheIndex=o.length,o.push(e)}e._cacheIndex=s.length,s.push(e),a.actionByRoot[n]=e}_removeInactiveAction(e){let t=this._actions,n=t[t.length-1],s=e._cacheIndex;n._cacheIndex=s,t[s]=n,t.pop(),e._cacheIndex=null;let r=e._clip.uuid,a=this._actionsByClip,o=a[r],l=o.knownActions,c=l[l.length-1],h=e._byClipCacheIndex;c._byClipCacheIndex=h,l[h]=c,l.pop(),e._byClipCacheIndex=null;let f=o.actionByRoot,u=(e._localRoot||this._root).uuid;delete f[u],l.length===0&&delete a[r],this._removeInactiveBindingsForAction(e)}_removeInactiveBindingsForAction(e){let t=e._propertyBindings;for(let n=0,s=t.length;n!==s;++n){let r=t[n];--r.referenceCount===0&&this._removeInactiveBinding(r)}}_lendAction(e){let t=this._actions,n=e._cacheIndex,s=this._nActiveActions++,r=t[s];e._cacheIndex=s,t[s]=e,r._cacheIndex=n,t[n]=r}_takeBackAction(e){let t=this._actions,n=e._cacheIndex,s=--this._nActiveActions,r=t[s];e._cacheIndex=s,t[s]=e,r._cacheIndex=n,t[n]=r}_addInactiveBinding(e,t,n){let s=this._bindingsByRootAndName,r=this._bindings,a=s[t];a===void 0&&(a={},s[t]=a),a[n]=e,e._cacheIndex=r.length,r.push(e)}_removeInactiveBinding(e){let t=this._bindings,n=e.binding,s=n.rootNode.uuid,r=n.path,a=this._bindingsByRootAndName,o=a[s],l=t[t.length-1],c=e._cacheIndex;l._cacheIndex=c,t[c]=l,t.pop(),delete o[r],Object.keys(o).length===0&&delete a[s]}_lendBinding(e){let t=this._bindings,n=e._cacheIndex,s=this._nActiveBindings++,r=t[s];e._cacheIndex=s,t[s]=e,r._cacheIndex=n,t[n]=r}_takeBackBinding(e){let t=this._bindings,n=e._cacheIndex,s=--this._nActiveBindings,r=t[s];e._cacheIndex=s,t[s]=e,r._cacheIndex=n,t[n]=r}_lendControlInterpolant(){let e=this._controlInterpolants,t=this._nActiveControlInterpolants++,n=e[t];return n===void 0&&(n=new wa(new Float32Array(2),new Float32Array(2),1,WM),n.__cacheIndex=t,e[t]=n),n}_takeBackControlInterpolant(e){let t=this._controlInterpolants,n=e.__cacheIndex,s=--this._nActiveControlInterpolants,r=t[s];e.__cacheIndex=s,t[s]=e,r.__cacheIndex=n,t[n]=r}clipAction(e,t,n){let s=t||this._root,r=s.uuid,a=typeof e=="string"?ps.findByName(s,e):e,o=a!==null?a.uuid:e,l=this._actionsByClip[o],c=null;if(n===void 0&&(a!==null?n=a.blendMode:n=kc),l!==void 0){let f=l.actionByRoot[r];if(f!==void 0&&f.blendMode===n)return f;c=l.knownActions[0],a===null&&(a=c._clip)}if(a===null)return null;let h=new Lc(this,a,t,n);return this._bindAction(h,c),this._addInactiveAction(h,o,r),h}existingAction(e,t){let n=t||this._root,s=n.uuid,r=typeof e=="string"?ps.findByName(n,e):e,a=r?r.uuid:e,o=this._actionsByClip[a];return o!==void 0&&o.actionByRoot[s]||null}stopAllAction(){let e=this._actions,t=this._nActiveActions;for(let n=t-1;n>=0;--n)e[n].stop();return this}update(e){e*=this.timeScale;let t=this._actions,n=this._nActiveActions,s=this.time+=e,r=Math.sign(e),a=this._accuIndex^=1;for(let c=0;c!==n;++c)t[c]._update(s,e,r,a);let o=this._bindings,l=this._nActiveBindings;for(let c=0;c!==l;++c)o[c].apply(a);return this}setTime(e){this.time=0;for(let t=0;t<this._actions.length;t++)this._actions[t].time=0;return this.update(e)}getRoot(){return this._root}uncacheClip(e){let t=this._actions,n=e.uuid,s=this._actionsByClip,r=s[n];if(r!==void 0){let a=r.knownActions;for(let o=0,l=a.length;o!==l;++o){let c=a[o];this._deactivateAction(c);let h=c._cacheIndex,f=t[t.length-1];c._cacheIndex=null,c._byClipCacheIndex=null,f._cacheIndex=h,t[h]=f,t.pop(),this._removeInactiveBindingsForAction(c)}delete s[n]}}uncacheRoot(e){let t=e.uuid,n=this._actionsByClip;for(let a in n){let o=n[a].actionByRoot,l=o[t];l!==void 0&&(this._deactivateAction(l),this._removeInactiveAction(l))}let s=this._bindingsByRootAndName,r=s[t];if(r!==void 0)for(let a in r){let o=r[a];o.restoreOriginalState(),this._removeInactiveBinding(o)}}uncacheAction(e,t){let n=this.existingAction(e,t);n!==null&&(this._deactivateAction(n),this._removeInactiveAction(n))}},tf=class i{constructor(e){this.value=e}clone(){return new i(this.value.clone===void 0?this.value:this.value.clone())}},XM=0,nf=class extends En{constructor(){super(),this.isUniformsGroup=!0,Object.defineProperty(this,"id",{value:XM++}),this.name="",this.usage=jr,this.uniforms=[]}add(e){return this.uniforms.push(e),this}remove(e){let t=this.uniforms.indexOf(e);return t!==-1&&this.uniforms.splice(t,1),this}setName(e){return this.name=e,this}setUsage(e){return this.usage=e,this}dispose(){return this.dispatchEvent({type:"dispose"}),this}copy(e){this.name=e.name,this.usage=e.usage;let t=e.uniforms;this.uniforms.length=0;for(let n=0,s=t.length;n<s;n++){let r=Array.isArray(t[n])?t[n]:[t[n]];for(let a=0;a<r.length;a++)this.uniforms.push(r[a].clone())}return this}clone(){return new this.constructor().copy(this)}},sf=class extends er{constructor(e,t,n=1){super(e,t),this.isInstancedInterleavedBuffer=!0,this.meshPerAttribute=n}copy(e){return super.copy(e),this.meshPerAttribute=e.meshPerAttribute,this}clone(e){let t=super.clone(e);return t.meshPerAttribute=this.meshPerAttribute,t}toJSON(e){let t=super.toJSON(e);return t.isInstancedInterleavedBuffer=!0,t.meshPerAttribute=this.meshPerAttribute,t}},rf=class{constructor(e,t,n,s,r){this.isGLBufferAttribute=!0,this.name="",this.buffer=e,this.type=t,this.itemSize=n,this.elementSize=s,this.count=r,this.version=0}set needsUpdate(e){e===!0&&this.version++}setBuffer(e){return this.buffer=e,this}setType(e,t){return this.type=e,this.elementSize=t,this}setItemSize(e){return this.itemSize=e,this}setCount(e){return this.count=e,this}},qp=new Oe,af=class{constructor(e,t,n=0,s=1/0){this.ray=new Ei(e,t),this.near=n,this.far=s,this.camera=null,this.layers=new Zs,this.params={Mesh:{},Line:{threshold:1},LOD:{},Points:{threshold:1},Sprite:{}}}set(e,t){this.ray.set(e,t)}setFromCamera(e,t){t.isPerspectiveCamera?(this.ray.origin.setFromMatrixPosition(t.matrixWorld),this.ray.direction.set(e.x,e.y,.5).unproject(t).sub(this.ray.origin).normalize(),this.camera=t):t.isOrthographicCamera?(this.ray.origin.set(e.x,e.y,(t.near+t.far)/(t.near-t.far)).unproject(t),this.ray.direction.set(0,0,-1).transformDirection(t.matrixWorld),this.camera=t):console.error("THREE.Raycaster: Unsupported camera type: "+t.type)}setFromXRController(e){return qp.identity().extractRotation(e.matrixWorld),this.ray.origin.setFromMatrixPosition(e.matrixWorld),this.ray.direction.set(0,0,-1).applyMatrix4(qp),this}intersectObject(e,t=!0,n=[]){return of(e,this,n,t),n.sort(Yp),n}intersectObjects(e,t=!0,n=[]){for(let s=0,r=e.length;s<r;s++)of(e[s],this,n,t);return n.sort(Yp),n}};function Yp(i,e){return i.distance-e.distance}function of(i,e,t,n){let s=!0;if(i.layers.test(e.layers)&&i.raycast(e,t)===!1&&(s=!1),s===!0&&n===!0){let r=i.children;for(let a=0,o=r.length;a<o;a++)of(r[a],e,t,!0)}}var lf=class{constructor(e=1,t=0,n=0){return this.radius=e,this.phi=t,this.theta=n,this}set(e,t,n){return this.radius=e,this.phi=t,this.theta=n,this}copy(e){return this.radius=e.radius,this.phi=e.phi,this.theta=e.theta,this}makeSafe(){return this.phi=Math.max(1e-6,Math.min(Math.PI-1e-6,this.phi)),this}setFromVector3(e){return this.setFromCartesianCoords(e.x,e.y,e.z)}setFromCartesianCoords(e,t,n){return this.radius=Math.sqrt(e*e+t*t+n*n),this.radius===0?(this.theta=0,this.phi=0):(this.theta=Math.atan2(e,n),this.phi=Math.acos(xt(t/this.radius,-1,1))),this}clone(){return new this.constructor().copy(this)}},cf=class{constructor(e=1,t=0,n=0){return this.radius=e,this.theta=t,this.y=n,this}set(e,t,n){return this.radius=e,this.theta=t,this.y=n,this}copy(e){return this.radius=e.radius,this.theta=e.theta,this.y=e.y,this}setFromVector3(e){return this.setFromCartesianCoords(e.x,e.y,e.z)}setFromCartesianCoords(e,t,n){return this.radius=Math.sqrt(e*e+n*n),this.theta=Math.atan2(e,n),this.y=t,this}clone(){return new this.constructor().copy(this)}},hf=class i{constructor(e,t,n,s){i.prototype.isMatrix2=!0,this.elements=[1,0,0,1],e!==void 0&&this.set(e,t,n,s)}identity(){return this.set(1,0,0,1),this}fromArray(e,t=0){for(let n=0;n<4;n++)this.elements[n]=e[n+t];return this}set(e,t,n,s){let r=this.elements;return r[0]=e,r[2]=t,r[1]=n,r[3]=s,this}},Qp=new K,uf=class{constructor(e=new K(1/0,1/0),t=new K(-1/0,-1/0)){this.isBox2=!0,this.min=e,this.max=t}set(e,t){return this.min.copy(e),this.max.copy(t),this}setFromPoints(e){this.makeEmpty();for(let t=0,n=e.length;t<n;t++)this.expandByPoint(e[t]);return this}setFromCenterAndSize(e,t){let n=Qp.copy(t).multiplyScalar(.5);return this.min.copy(e).sub(n),this.max.copy(e).add(n),this}clone(){return new this.constructor().copy(this)}copy(e){return this.min.copy(e.min),this.max.copy(e.max),this}makeEmpty(){return this.min.x=this.min.y=1/0,this.max.x=this.max.y=-1/0,this}isEmpty(){return this.max.x<this.min.x||this.max.y<this.min.y}getCenter(e){return this.isEmpty()?e.set(0,0):e.addVectors(this.min,this.max).multiplyScalar(.5)}getSize(e){return this.isEmpty()?e.set(0,0):e.subVectors(this.max,this.min)}expandByPoint(e){return this.min.min(e),this.max.max(e),this}expandByVector(e){return this.min.sub(e),this.max.add(e),this}expandByScalar(e){return this.min.addScalar(-e),this.max.addScalar(e),this}containsPoint(e){return e.x>=this.min.x&&e.x<=this.max.x&&e.y>=this.min.y&&e.y<=this.max.y}containsBox(e){return this.min.x<=e.min.x&&e.max.x<=this.max.x&&this.min.y<=e.min.y&&e.max.y<=this.max.y}getParameter(e,t){return t.set((e.x-this.min.x)/(this.max.x-this.min.x),(e.y-this.min.y)/(this.max.y-this.min.y))}intersectsBox(e){return e.max.x>=this.min.x&&e.min.x<=this.max.x&&e.max.y>=this.min.y&&e.min.y<=this.max.y}clampPoint(e,t){return t.copy(e).clamp(this.min,this.max)}distanceToPoint(e){return this.clampPoint(e,Qp).distanceTo(e)}intersect(e){return this.min.max(e.min),this.max.min(e.max),this.isEmpty()&&this.makeEmpty(),this}union(e){return this.min.min(e.min),this.max.max(e.max),this}translate(e){return this.min.add(e),this.max.add(e),this}equals(e){return e.min.equals(this.min)&&e.max.equals(this.max)}},Zp=new R,Uo=new R,ff=class{constructor(e=new R,t=new R){this.start=e,this.end=t}set(e,t){return this.start.copy(e),this.end.copy(t),this}copy(e){return this.start.copy(e.start),this.end.copy(e.end),this}getCenter(e){return e.addVectors(this.start,this.end).multiplyScalar(.5)}delta(e){return e.subVectors(this.end,this.start)}distanceSq(){return this.start.distanceToSquared(this.end)}distance(){return this.start.distanceTo(this.end)}at(e,t){return this.delta(t).multiplyScalar(e).add(this.start)}closestPointToPointParameter(e,t){Zp.subVectors(e,this.start),Uo.subVectors(this.end,this.start);let n=Uo.dot(Uo),r=Uo.dot(Zp)/n;return t&&(r=xt(r,0,1)),r}closestPointToPoint(e,t,n){let s=this.closestPointToPointParameter(e,t);return this.delta(n).multiplyScalar(s).add(this.start)}applyMatrix4(e){return this.start.applyMatrix4(e),this.end.applyMatrix4(e),this}equals(e){return e.start.equals(this.start)&&e.end.equals(this.end)}clone(){return new this.constructor().copy(this)}},Jp=new R,df=class extends st{constructor(e,t){super(),this.light=e,this.matrixAutoUpdate=!1,this.color=t,this.type="SpotLightHelper";let n=new Qe,s=[0,0,0,0,0,1,0,0,0,1,0,1,0,0,0,-1,0,1,0,0,0,0,1,1,0,0,0,0,-1,1];for(let a=0,o=1,l=32;a<l;a++,o++){let c=a/l*Math.PI*2,h=o/l*Math.PI*2;s.push(Math.cos(c),Math.sin(c),1,Math.cos(h),Math.sin(h),1)}n.setAttribute("position",new we(s,3));let r=new Ft({fog:!1,toneMapped:!1});this.cone=new wn(n,r),this.add(this.cone),this.update()}dispose(){this.cone.geometry.dispose(),this.cone.material.dispose()}update(){this.light.updateWorldMatrix(!0,!1),this.light.target.updateWorldMatrix(!0,!1),this.parent?(this.parent.updateWorldMatrix(!0),this.matrix.copy(this.parent.matrixWorld).invert().multiply(this.light.matrixWorld)):this.matrix.copy(this.light.matrixWorld),this.matrixWorld.copy(this.light.matrixWorld);let e=this.light.distance?this.light.distance:1e3,t=e*Math.tan(this.light.angle);this.cone.scale.set(t,t,e),Jp.setFromMatrixPosition(this.light.target.matrixWorld),this.cone.lookAt(Jp),this.color!==void 0?this.cone.material.color.set(this.color):this.cone.material.color.copy(this.light.color)}},Mi=new R,No=new Oe,tu=new Oe,pf=class extends wn{constructor(e){let t=h0(e),n=new Qe,s=[],r=[],a=new me(0,0,1),o=new me(0,1,0);for(let c=0;c<t.length;c++){let h=t[c];h.parent&&h.parent.isBone&&(s.push(0,0,0),s.push(0,0,0),r.push(a.r,a.g,a.b),r.push(o.r,o.g,o.b))}n.setAttribute("position",new we(s,3)),n.setAttribute("color",new we(r,3));let l=new Ft({vertexColors:!0,depthTest:!1,depthWrite:!1,toneMapped:!1,transparent:!0});super(n,l),this.isSkeletonHelper=!0,this.type="SkeletonHelper",this.root=e,this.bones=t,this.matrix=e.matrixWorld,this.matrixAutoUpdate=!1}updateMatrixWorld(e){let t=this.bones,n=this.geometry,s=n.getAttribute("position");tu.copy(this.root.matrixWorld).invert();for(let r=0,a=0;r<t.length;r++){let o=t[r];o.parent&&o.parent.isBone&&(No.multiplyMatrices(tu,o.matrixWorld),Mi.setFromMatrixPosition(No),s.setXYZ(a,Mi.x,Mi.y,Mi.z),No.multiplyMatrices(tu,o.parent.matrixWorld),Mi.setFromMatrixPosition(No),s.setXYZ(a+1,Mi.x,Mi.y,Mi.z),a+=2)}n.getAttribute("position").needsUpdate=!0,super.updateMatrixWorld(e)}dispose(){this.geometry.dispose(),this.material.dispose()}};function h0(i){let e=[];i.isBone===!0&&e.push(i);for(let t=0;t<i.children.length;t++)e.push.apply(e,h0(i.children[t]));return e}var mf=class extends dt{constructor(e,t,n){let s=new ba(t,4,2),r=new dn({wireframe:!0,fog:!1,toneMapped:!1});super(s,r),this.light=e,this.color=n,this.type="PointLightHelper",this.matrix=this.light.matrixWorld,this.matrixAutoUpdate=!1,this.update()}dispose(){this.geometry.dispose(),this.material.dispose()}update(){this.light.updateWorldMatrix(!0,!1),this.color!==void 0?this.material.color.set(this.color):this.material.color.copy(this.light.color)}},qM=new R,Kp=new me,$p=new me,gf=class extends st{constructor(e,t,n){super(),this.light=e,this.matrix=e.matrixWorld,this.matrixAutoUpdate=!1,this.color=n,this.type="HemisphereLightHelper";let s=new Sa(t);s.rotateY(Math.PI*.5),this.material=new dn({wireframe:!0,fog:!1,toneMapped:!1}),this.color===void 0&&(this.material.vertexColors=!0);let r=s.getAttribute("position"),a=new Float32Array(r.count*3);s.setAttribute("color",new ot(a,3)),this.add(new dt(s,this.material)),this.update()}dispose(){this.children[0].geometry.dispose(),this.children[0].material.dispose()}update(){let e=this.children[0];if(this.color!==void 0)this.material.color.set(this.color);else{let t=e.geometry.getAttribute("color");Kp.copy(this.light.color),$p.copy(this.light.groundColor);for(let n=0,s=t.count;n<s;n++){let r=n<s/2?Kp:$p;t.setXYZ(n,r.r,r.g,r.b)}t.needsUpdate=!0}this.light.updateWorldMatrix(!0,!1),e.lookAt(qM.setFromMatrixPosition(this.light.matrixWorld).negate())}},vf=class extends wn{constructor(e=10,t=10,n=4473924,s=8947848){n=new me(n),s=new me(s);let r=t/2,a=e/t,o=e/2,l=[],c=[];for(let u=0,d=0,m=-o;u<=t;u++,m+=a){l.push(-o,0,m,o,0,m),l.push(m,0,-o,m,0,o);let v=u===r?n:s;v.toArray(c,d),d+=3,v.toArray(c,d),d+=3,v.toArray(c,d),d+=3,v.toArray(c,d),d+=3}let h=new Qe;h.setAttribute("position",new we(l,3)),h.setAttribute("color",new we(c,3));let f=new Ft({vertexColors:!0,toneMapped:!1});super(h,f),this.type="GridHelper"}dispose(){this.geometry.dispose(),this.material.dispose()}},_f=class extends wn{constructor(e=10,t=16,n=8,s=64,r=4473924,a=8947848){r=new me(r),a=new me(a);let o=[],l=[];if(t>1)for(let f=0;f<t;f++){let u=f/t*(Math.PI*2),d=Math.sin(u)*e,m=Math.cos(u)*e;o.push(0,0,0),o.push(d,0,m);let v=f&1?r:a;l.push(v.r,v.g,v.b),l.push(v.r,v.g,v.b)}for(let f=0;f<n;f++){let u=f&1?r:a,d=e-e/n*f;for(let m=0;m<s;m++){let v=m/s*(Math.PI*2),p=Math.sin(v)*d,g=Math.cos(v)*d;o.push(p,0,g),l.push(u.r,u.g,u.b),v=(m+1)/s*(Math.PI*2),p=Math.sin(v)*d,g=Math.cos(v)*d,o.push(p,0,g),l.push(u.r,u.g,u.b)}}let c=new Qe;c.setAttribute("position",new we(o,3)),c.setAttribute("color",new we(l,3));let h=new Ft({vertexColors:!0,toneMapped:!1});super(c,h),this.type="PolarGridHelper"}dispose(){this.geometry.dispose(),this.material.dispose()}},jp=new R,Oo=new R,em=new R,xf=class extends st{constructor(e,t,n){super(),this.light=e,this.matrix=e.matrixWorld,this.matrixAutoUpdate=!1,this.color=n,this.type="DirectionalLightHelper",t===void 0&&(t=1);let s=new Qe;s.setAttribute("position",new we([-t,t,0,t,t,0,t,-t,0,-t,-t,0,-t,t,0],3));let r=new Ft({fog:!1,toneMapped:!1});this.lightPlane=new qn(s,r),this.add(this.lightPlane),s=new Qe,s.setAttribute("position",new we([0,0,0,0,0,1],3)),this.targetLine=new qn(s,r),this.add(this.targetLine),this.update()}dispose(){this.lightPlane.geometry.dispose(),this.lightPlane.material.dispose(),this.targetLine.geometry.dispose(),this.targetLine.material.dispose()}update(){this.light.updateWorldMatrix(!0,!1),this.light.target.updateWorldMatrix(!0,!1),jp.setFromMatrixPosition(this.light.matrixWorld),Oo.setFromMatrixPosition(this.light.target.matrixWorld),em.subVectors(Oo,jp),this.lightPlane.lookAt(Oo),this.color!==void 0?(this.lightPlane.material.color.set(this.color),this.targetLine.material.color.set(this.color)):(this.lightPlane.material.color.copy(this.light.color),this.targetLine.material.color.copy(this.light.color)),this.targetLine.lookAt(Oo),this.targetLine.scale.z=em.length()}},Fo=new R,_t=new Ks,Af=class extends wn{constructor(e){let t=new Qe,n=new Ft({color:16777215,vertexColors:!0,toneMapped:!1}),s=[],r=[],a={};o("n1","n2"),o("n2","n4"),o("n4","n3"),o("n3","n1"),o("f1","f2"),o("f2","f4"),o("f4","f3"),o("f3","f1"),o("n1","f1"),o("n2","f2"),o("n3","f3"),o("n4","f4"),o("p","n1"),o("p","n2"),o("p","n3"),o("p","n4"),o("u1","u2"),o("u2","u3"),o("u3","u1"),o("c","t"),o("p","c"),o("cn1","cn2"),o("cn3","cn4"),o("cf1","cf2"),o("cf3","cf4");function o(m,v){l(m),l(v)}function l(m){s.push(0,0,0),r.push(0,0,0),a[m]===void 0&&(a[m]=[]),a[m].push(s.length/3-1)}t.setAttribute("position",new we(s,3)),t.setAttribute("color",new we(r,3)),super(t,n),this.type="CameraHelper",this.camera=e,this.camera.updateProjectionMatrix&&this.camera.updateProjectionMatrix(),this.matrix=e.matrixWorld,this.matrixAutoUpdate=!1,this.pointMap=a,this.update();let c=new me(16755200),h=new me(16711680),f=new me(43775),u=new me(16777215),d=new me(3355443);this.setColors(c,h,f,u,d)}setColors(e,t,n,s,r){let o=this.geometry.getAttribute("color");o.setXYZ(0,e.r,e.g,e.b),o.setXYZ(1,e.r,e.g,e.b),o.setXYZ(2,e.r,e.g,e.b),o.setXYZ(3,e.r,e.g,e.b),o.setXYZ(4,e.r,e.g,e.b),o.setXYZ(5,e.r,e.g,e.b),o.setXYZ(6,e.r,e.g,e.b),o.setXYZ(7,e.r,e.g,e.b),o.setXYZ(8,e.r,e.g,e.b),o.setXYZ(9,e.r,e.g,e.b),o.setXYZ(10,e.r,e.g,e.b),o.setXYZ(11,e.r,e.g,e.b),o.setXYZ(12,e.r,e.g,e.b),o.setXYZ(13,e.r,e.g,e.b),o.setXYZ(14,e.r,e.g,e.b),o.setXYZ(15,e.r,e.g,e.b),o.setXYZ(16,e.r,e.g,e.b),o.setXYZ(17,e.r,e.g,e.b),o.setXYZ(18,e.r,e.g,e.b),o.setXYZ(19,e.r,e.g,e.b),o.setXYZ(20,e.r,e.g,e.b),o.setXYZ(21,e.r,e.g,e.b),o.setXYZ(22,e.r,e.g,e.b),o.setXYZ(23,e.r,e.g,e.b),o.setXYZ(24,t.r,t.g,t.b),o.setXYZ(25,t.r,t.g,t.b),o.setXYZ(26,t.r,t.g,t.b),o.setXYZ(27,t.r,t.g,t.b),o.setXYZ(28,t.r,t.g,t.b),o.setXYZ(29,t.r,t.g,t.b),o.setXYZ(30,t.r,t.g,t.b),o.setXYZ(31,t.r,t.g,t.b),o.setXYZ(32,n.r,n.g,n.b),o.setXYZ(33,n.r,n.g,n.b),o.setXYZ(34,n.r,n.g,n.b),o.setXYZ(35,n.r,n.g,n.b),o.setXYZ(36,n.r,n.g,n.b),o.setXYZ(37,n.r,n.g,n.b),o.setXYZ(38,s.r,s.g,s.b),o.setXYZ(39,s.r,s.g,s.b),o.setXYZ(40,r.r,r.g,r.b),o.setXYZ(41,r.r,r.g,r.b),o.setXYZ(42,r.r,r.g,r.b),o.setXYZ(43,r.r,r.g,r.b),o.setXYZ(44,r.r,r.g,r.b),o.setXYZ(45,r.r,r.g,r.b),o.setXYZ(46,r.r,r.g,r.b),o.setXYZ(47,r.r,r.g,r.b),o.setXYZ(48,r.r,r.g,r.b),o.setXYZ(49,r.r,r.g,r.b),o.needsUpdate=!0}update(){let e=this.geometry,t=this.pointMap,n=1,s=1;_t.projectionMatrixInverse.copy(this.camera.projectionMatrixInverse),Mt("c",t,e,_t,0,0,-1),Mt("t",t,e,_t,0,0,1),Mt("n1",t,e,_t,-n,-s,-1),Mt("n2",t,e,_t,n,-s,-1),Mt("n3",t,e,_t,-n,s,-1),Mt("n4",t,e,_t,n,s,-1),Mt("f1",t,e,_t,-n,-s,1),Mt("f2",t,e,_t,n,-s,1),Mt("f3",t,e,_t,-n,s,1),Mt("f4",t,e,_t,n,s,1),Mt("u1",t,e,_t,n*.7,s*1.1,-1),Mt("u2",t,e,_t,-n*.7,s*1.1,-1),Mt("u3",t,e,_t,0,s*2,-1),Mt("cf1",t,e,_t,-n,0,1),Mt("cf2",t,e,_t,n,0,1),Mt("cf3",t,e,_t,0,-s,1),Mt("cf4",t,e,_t,0,s,1),Mt("cn1",t,e,_t,-n,0,-1),Mt("cn2",t,e,_t,n,0,-1),Mt("cn3",t,e,_t,0,-s,-1),Mt("cn4",t,e,_t,0,s,-1),e.getAttribute("position").needsUpdate=!0}dispose(){this.geometry.dispose(),this.material.dispose()}};function Mt(i,e,t,n,s,r,a){Fo.set(s,r,a).unproject(n);let o=e[i];if(o!==void 0){let l=t.getAttribute("position");for(let c=0,h=o.length;c<h;c++)l.setXYZ(o[c],Fo.x,Fo.y,Fo.z)}}var Bo=new Ot,yf=class extends wn{constructor(e,t=16776960){let n=new Uint16Array([0,1,1,2,2,3,3,0,4,5,5,6,6,7,7,4,0,4,1,5,2,6,3,7]),s=new Float32Array(8*3),r=new Qe;r.setIndex(new ot(n,1)),r.setAttribute("position",new ot(s,3)),super(r,new Ft({color:t,toneMapped:!1})),this.object=e,this.type="BoxHelper",this.matrixAutoUpdate=!1,this.update()}update(e){if(e!==void 0&&console.warn("THREE.BoxHelper: .update() has no longer arguments."),this.object!==void 0&&Bo.setFromObject(this.object),Bo.isEmpty())return;let t=Bo.min,n=Bo.max,s=this.geometry.attributes.position,r=s.array;r[0]=n.x,r[1]=n.y,r[2]=n.z,r[3]=t.x,r[4]=n.y,r[5]=n.z,r[6]=t.x,r[7]=t.y,r[8]=n.z,r[9]=n.x,r[10]=t.y,r[11]=n.z,r[12]=n.x,r[13]=n.y,r[14]=t.z,r[15]=t.x,r[16]=n.y,r[17]=t.z,r[18]=t.x,r[19]=t.y,r[20]=t.z,r[21]=n.x,r[22]=t.y,r[23]=t.z,s.needsUpdate=!0,this.geometry.computeBoundingSphere()}setFromObject(e){return this.object=e,this.update(),this}copy(e,t){return super.copy(e,t),this.object=e.object,this}dispose(){this.geometry.dispose(),this.material.dispose()}},Mf=class extends wn{constructor(e,t=16776960){let n=new Uint16Array([0,1,1,2,2,3,3,0,4,5,5,6,6,7,7,4,0,4,1,5,2,6,3,7]),s=[1,1,1,-1,1,1,-1,-1,1,1,-1,1,1,1,-1,-1,1,-1,-1,-1,-1,1,-1,-1],r=new Qe;r.setIndex(new ot(n,1)),r.setAttribute("position",new we(s,3)),super(r,new Ft({color:t,toneMapped:!1})),this.box=e,this.type="Box3Helper",this.geometry.computeBoundingSphere()}updateMatrixWorld(e){let t=this.box;t.isEmpty()||(t.getCenter(this.position),t.getSize(this.scale),this.scale.multiplyScalar(.5),super.updateMatrixWorld(e))}dispose(){this.geometry.dispose(),this.material.dispose()}},Sf=class extends qn{constructor(e,t=1,n=16776960){let s=n,r=[1,-1,0,-1,1,0,-1,-1,0,1,1,0,-1,1,0,-1,-1,0,1,-1,0,1,1,0],a=new Qe;a.setAttribute("position",new we(r,3)),a.computeBoundingSphere(),super(a,new Ft({color:s,toneMapped:!1})),this.type="PlaneHelper",this.plane=e,this.size=t;let o=[1,1,0,-1,1,0,-1,-1,0,1,1,0,-1,-1,0,1,-1,0],l=new Qe;l.setAttribute("position",new we(o,3)),l.computeBoundingSphere(),this.add(new dt(l,new dn({color:s,opacity:.2,transparent:!0,depthWrite:!1,toneMapped:!1})))}updateMatrixWorld(e){this.position.set(0,0,0),this.scale.set(.5*this.size,.5*this.size,1),this.lookAt(this.plane.normal),this.translateZ(-this.plane.constant),super.updateMatrixWorld(e)}dispose(){this.geometry.dispose(),this.material.dispose(),this.children[0].geometry.dispose(),this.children[0].material.dispose()}},tm=new R,zo,nu,bf=class extends st{constructor(e=new R(0,0,1),t=new R(0,0,0),n=1,s=16776960,r=n*.2,a=r*.2){super(),this.type="ArrowHelper",zo===void 0&&(zo=new Qe,zo.setAttribute("position",new we([0,0,0,0,1,0],3)),nu=new ir(0,.5,1,5,1),nu.translate(0,-.5,0)),this.position.copy(t),this.line=new qn(zo,new Ft({color:s,toneMapped:!1})),this.line.matrixAutoUpdate=!1,this.add(this.line),this.cone=new dt(nu,new dn({color:s,toneMapped:!1})),this.cone.matrixAutoUpdate=!1,this.add(this.cone),this.setDirection(e),this.setLength(n,r,a)}setDirection(e){if(e.y>.99999)this.quaternion.set(0,0,0,1);else if(e.y<-.99999)this.quaternion.set(1,0,0,0);else{tm.set(e.z,0,-e.x).normalize();let t=Math.acos(e.y);this.quaternion.setFromAxisAngle(tm,t)}}setLength(e,t=e*.2,n=t*.2){this.line.scale.set(1,Math.max(1e-4,e-t),1),this.line.updateMatrix(),this.cone.scale.set(n,t,n),this.cone.position.y=e,this.cone.updateMatrix()}setColor(e){this.line.material.color.set(e),this.cone.material.color.set(e)}copy(e){return super.copy(e,!1),this.line.copy(e.line),this.cone.copy(e.cone),this}dispose(){this.line.geometry.dispose(),this.line.material.dispose(),this.cone.geometry.dispose(),this.cone.material.dispose()}},Ef=class extends wn{constructor(e=1){let t=[0,0,0,e,0,0,0,0,0,0,e,0,0,0,0,0,0,e],n=[1,0,0,1,.6,0,0,1,0,.6,1,0,0,0,1,0,.6,1],s=new Qe;s.setAttribute("position",new we(t,3)),s.setAttribute("color",new we(n,3));let r=new Ft({vertexColors:!0,toneMapped:!1});super(s,r),this.type="AxesHelper"}setColors(e,t,n){let s=new me,r=this.geometry.attributes.color.array;return s.set(e),s.toArray(r,0),s.toArray(r,3),s.set(t),s.toArray(r,6),s.toArray(r,9),s.set(n),s.toArray(r,12),s.toArray(r,15),this.geometry.attributes.color.needsUpdate=!0,this}dispose(){this.geometry.dispose(),this.material.dispose()}},wf=class{constructor(){this.type="ShapePath",this.color=new me,this.subPaths=[],this.currentPath=null}moveTo(e,t){return this.currentPath=new ls,this.subPaths.push(this.currentPath),this.currentPath.moveTo(e,t),this}lineTo(e,t){return this.currentPath.lineTo(e,t),this}quadraticCurveTo(e,t,n,s){return this.currentPath.quadraticCurveTo(e,t,n,s),this}bezierCurveTo(e,t,n,s,r,a){return this.currentPath.bezierCurveTo(e,t,n,s,r,a),this}splineThru(e){return this.currentPath.splineThru(e),this}toShapes(e){function t(g){let x=[];for(let _=0,y=g.length;_<y;_++){let P=g[_],w=new Nn;w.curves=P.curves,x.push(w)}return x}function n(g,x){let _=x.length,y=!1;for(let P=_-1,w=0;w<_;P=w++){let b=x[P],L=x[w],k=L.x-b.x,A=L.y-b.y;if(Math.abs(A)>Number.EPSILON){if(A<0&&(b=x[w],k=-k,L=x[P],A=-A),g.y<b.y||g.y>L.y)continue;if(g.y===b.y){if(g.x===b.x)return!0}else{let S=A*(g.x-b.x)-k*(g.y-b.y);if(S===0)return!0;if(S<0)continue;y=!y}}else{if(g.y!==b.y)continue;if(L.x<=g.x&&g.x<=b.x||b.x<=g.x&&g.x<=L.x)return!0}}return y}let s=Wn.isClockWise,r=this.subPaths;if(r.length===0)return[];let a,o,l,c=[];if(r.length===1)return o=r[0],l=new Nn,l.curves=o.curves,c.push(l),c;let h=!s(r[0].getPoints());h=e?!h:h;let f=[],u=[],d=[],m=0,v;u[m]=void 0,d[m]=[];for(let g=0,x=r.length;g<x;g++)o=r[g],v=o.getPoints(),a=s(v),a=e?!a:a,a?(!h&&u[m]&&m++,u[m]={s:new Nn,p:v},u[m].s.curves=o.curves,h&&m++,d[m]=[]):d[m].push({h:o,p:v[0]});if(!u[0])return t(r);if(u.length>1){let g=!1,x=0;for(let _=0,y=u.length;_<y;_++)f[_]=[];for(let _=0,y=u.length;_<y;_++){let P=d[_];for(let w=0;w<P.length;w++){let b=P[w],L=!0;for(let k=0;k<u.length;k++)n(b.p,u[k].p)&&(_!==k&&x++,L?(L=!1,f[k].push(b)):g=!0);L&&f[_].push(b)}}x>0&&g===!1&&(d=f)}let p;for(let g=0,x=u.length;g<x;g++){l=u[g].s,c.push(l),p=d[g];for(let _=0,y=p.length;_<y;_++)l.holes.push(p[_].h)}return c}},Tf=class extends En{constructor(e,t=null){super(),this.object=e,this.domElement=t,this.enabled=!0,this.state=-1,this.keys={},this.mouseButtons={LEFT:null,MIDDLE:null,RIGHT:null},this.touches={ONE:null,TWO:null}}connect(){}disconnect(){}dispose(){}update(){}},Cf=class extends Kt{constructor(e=1,t=1,n=1,s={}){console.warn('THREE.WebGLMultipleRenderTargets has been deprecated and will be removed in r172. Use THREE.WebGLRenderTarget and set the "count" parameter to enable MRT.'),super(e,t,{...s,count:n}),this.isWebGLMultipleRenderTargets=!0}get texture(){return this.textures}};typeof __THREE_DEVTOOLS__<"u"&&__THREE_DEVTOOLS__.dispatchEvent(new CustomEvent("register",{detail:{revision:Pc}}));typeof window<"u"&&(window.__THREE__?console.warn("WARNING: Multiple instances of Three.js being imported."):window.__THREE__=Pc);var Qf=`
uniform vec3 uCamLocal;
varying vec2 vUv;
varying vec3 vView;
void main() {
  vUv = uv;
  vView = uCamLocal - position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,Wc=`
varying vec2 vUv;
varying vec3 vView;
uniform float uTier, uTime, uFoil, uGlare;
uniform vec4 uViewOverride;
uniform vec2 uLight;
uniform vec3 uTint;
uniform float uTintMode; // 0 palette, 1 tinted metal, 2 prism, 3 black-gold

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec2 hash2(vec2 p) { float n = hash(p); return vec2(n, hash(p + n * 17.17)); }
vec3 hue(float h) { return clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0); }
// pastel spectrum like real laser film: pink \u2192 gold \u2192 mint \u2192 cyan \u2192 violet
vec3 holo(float p) { return mix(vec3(1.0), hue(fract(p)), 0.62); }
vec3 screen(vec3 a, vec3 b) { return 1.0 - (1.0 - a) * (1.0 - clamp(b, 0.0, 1.0)); }

vec2 parallax() {
  vec3 V = uViewOverride.w > 0.5 ? normalize(uViewOverride.xyz) : normalize(vView);
  return V.xy / max(V.z, 0.35);
}
float sweepBand(vec2 uv, vec2 par, float k) {
  return pow(0.5 + 0.5 * sin((uv.x * 0.8 + uv.y * 0.5 + par.x * 1.7 + par.y * 1.0) * 6.2832 * 1.15), k);
}
vec2 lightCenter(vec2 par) { return vec2(0.5) + vec2(-par.x, -par.y) * 1.35 + uLight; }

// Angle-dependent glitter: every flake has its own facet, so it flashes at its own angle.
float glitter(vec2 uv, vec2 par, float density, float scale) {
  vec2 c = uv * vec2(scale, scale * 1.4);
  vec2 id = floor(c), f = fract(c) - 0.5;
  float r = hash(id);
  if (r < 1.0 - density) return 0.0;
  vec2 j = (hash2(id + 3.1) - 0.5) * 0.5;
  float tw = pow(0.5 + 0.5 * sin(r * 71.0 + par.x * (16.0 + r * 30.0) - par.y * (12.0 + r * 26.0) + uTime * 0.6), 18.0);
  float d = length(f - j);
  return smoothstep(0.26, 0.0, d) * tw;
}
float stars(vec2 uv, vec2 par, float scale) {
  vec2 c = uv * vec2(scale, scale * 1.4);
  vec2 id = floor(c), f = fract(c) - 0.5;
  float r = hash(id + 9.7);
  if (r < 0.72) return 0.0;
  vec2 d = f - (hash2(id) - 0.5) * 0.4;
  float tw = pow(0.5 + 0.5 * sin(r * 53.0 + par.x * 11.0 + par.y * 9.0 + uTime * 0.5), 10.0);
  float cross = exp(-abs(d.x) * 60.0) * exp(-abs(d.y) * 7.0) + exp(-abs(d.y) * 60.0) * exp(-abs(d.x) * 7.0);
  float core = exp(-dot(d, d) * 260.0);
  return (cross * 0.8 + core) * tw;
}
vec3 frameTint(vec3 c) {
  if (uTintMode > 2.5) return mix(c, vec3(1.0, 0.86, 0.5), 0.75);
  if (uTintMode > 1.5) return c;
  if (uTintMode > 0.5) return c * mix(vec3(1.0), uTint, 0.55) + uTint * 0.08;
  return c;
}
`,Zf=`
uniform sampler2D tHeight;
uniform vec2 uHTexel;
uniform float uEmboss;
// x: \u53D7\u5149\uFF08>0 \u4EAE\u3001<0 \u6697\uFF09\uFF1By: \u659C\u9762\u5F37\u5EA6\uFF080 \u5E73\u9762 \u2192 1 \u9661\uFF09
vec2 emboss(vec2 uv, vec2 par) {
  float s = 1.6;
  float hl = texture2D(tHeight, uv - vec2(uHTexel.x * s, 0.0)).r;
  float hr = texture2D(tHeight, uv + vec2(uHTexel.x * s, 0.0)).r;
  float hd = texture2D(tHeight, uv - vec2(0.0, uHTexel.y * s)).r;
  float hu = texture2D(tHeight, uv + vec2(0.0, uHTexel.y * s)).r;
  vec3 n = normalize(vec3(-(hr - hl) * 5.0, -(hu - hd) * 5.0, 1.0));
  vec3 L = normalize(vec3((lightCenter(par) - uv) * vec2(1.0, 1.4), 0.55));
  return vec2((dot(n, L) - L.z) * uEmboss, clamp(length(n.xy) * 1.4, 0.0, 1.0) * uEmboss);
}
// \u659C\u9762\u6253\u5149\uFF1A\u4EAE\u9762\u52A0\u4E00\u9EDE\u9AD8\u5149\uFF08\u6709\u7B94\u7684\u5361\u5E36\u7B94\u8272\uFF09\uFF0C\u6697\u9762\u58D3\u6697\uFF0C\u770B\u8D77\u4F86\u5C31\u662F\u51F8\u8D77\u4F86\u7684\u3002
vec3 applyEmboss(vec3 col, vec2 e, vec3 foilCol, float tier) {
  float lit = max(e.x, 0.0), dark = max(-e.x, 0.0);
  vec3 hiCol = tier < 0.5 ? vec3(1.0) : mix(vec3(1.0), foilCol, 0.55);
  col *= 1.0 - clamp(dark * 1.15, 0.0, 0.45);
  col = 1.0 - (1.0 - col) * (1.0 - clamp(hiCol * (lit * 1.7 + pow(lit, 2.0) * 2.4), 0.0, 1.0));
  return col;
}
`,u0=Wc+Zf+`
uniform sampler2D tBg, tSub, tOv, tMask;
uniform vec2 uTexel;
void main() {
  vec2 uv = vUv;
  vec2 par = parallax();
  vec2 bgUv = (uv - 0.5) * 0.965 + 0.5 + par * 0.02;
  vec2 sUv = uv - par * 0.007;
  vec3 bg = texture2D(tBg, bgUv).rgb;
  vec4 sb = texture2D(tSub, sUv);
  vec4 ov = texture2D(tOv, uv);
  vec3 col = bg * (1.0 - sb.a) + sb.rgb;
  col = col * (1.0 - ov.a) + ov.rgb;
  vec4 m = texture2D(tMask, vec2(uv.x, 1.0 - uv.y));
  float pg = texture2D(tMask, vec2(bgUv.x, 1.0 - bgUv.y)).g;

  // \u4EBA\u7269\u5728\u9019\u88E1\uFF08\u534A\u900F\u660E\u906E\u7F69\u4E0B\u4E5F\u7B97\uFF09\uFF1B\u88AB\u4E0D\u900F\u660E\u7684\u5361\u6846\uFF0F\u9298\u724C\u84CB\u4F4F\u7684\u5730\u65B9\u4E0D\u7B97\uFF0C\u5426\u5247\u6846\u4E0A\u7684\u7B94\u6703\u88AB\u6316\u51FA\u4EBA\u5F62
  float occ = sb.a * (1.0 - smoothstep(0.85, 1.0, ov.a));
  float prot = clamp(max(m.b, occ * 0.94), 0.0, 1.0);
  float frame = m.r * (1.0 - m.b * 0.6);
  float patt = pg * (1.0 - occ) * (1.0 - ov.a * 0.9);
  float ink = m.a;

  float tier = uTier;
  float phase = dot(uv, vec2(0.55, 0.9)) + par.x * 1.45 - par.y * 1.15;
  vec2 hc = lightCenter(par);
  vec2 dd = (uv - hc) * vec2(1.0, 1.4);
  float spec = exp(-dot(dd, dd) * 7.0);
  float glare = exp(-dot(dd, dd) * 2.2);
  float sweep = sweepBand(uv, par, 7.0);
  // \u7B2C\u4E8C\u9053\u5BEC\u5149\u5E36\uFF08SSR \u4EE5\u4E0A\uFF09\uFF1A\u65B9\u5411\u548C\u7B2C\u4E00\u9053\u4E0D\u540C\uFF0C\u8F49\u52D5\u6642\u5169\u9053\u4EA4\u932F\u6383\u904E
  float sweep2 = tier > 2.5 ? pow(0.5 + 0.5 * sin((uv.x * -0.6 + uv.y * 0.9 - par.x * 2.2 + par.y * 1.4) * 6.2832 * 0.7), 5.0) : 0.0;
  float L = 0.22 + 0.75 * sweep + 0.45 * sweep2 + 1.1 * spec;

  vec3 hcol = holo(phase * 1.25 + pg * 2.4);
  vec3 silver = mix(vec3(0.86, 0.91, 1.0), hcol, 0.14);
  vec3 gold = mix(vec3(1.0, 0.8, 0.42), hcol, 0.18);
  vec3 foil = vec3(0.0);
  float shade = 0.0;

  // \u2014\u2014 frame material by tier \u2014\u2014
  vec3 fcol = tier < 1.5 ? vec3(1.0) : tier < 2.5 ? silver : tier < 3.5 ? hcol : tier < 4.5 ? mix(gold, hcol, 0.35 + 0.4 * sweep) : holo(phase * 1.8 + uv.y);
  if (uTintMode > 1.5 && uTintMode < 2.5) fcol = holo(phase * 2.0 + uv.x * 0.7);
  fcol = frameTint(fcol);
  float famt = tier < 0.5 ? 0.0 : tier < 1.5 ? 0.42 : tier < 2.5 ? 0.62 : tier < 3.5 ? 0.72 : 0.85;
  foil += fcol * frame * famt * L;
  shade += frame * famt * 0.22;

  // \u2014\u2014 background pattern foil \u2014\u2014
  float pamt = tier < 1.5 ? 0.0 : tier < 2.5 ? 0.42 : tier < 3.5 ? 0.78 : tier < 4.5 ? 0.85 : 1.0;
  vec3 pcol = tier < 2.5 ? silver : hcol;
  foil += pcol * patt * pamt * (0.25 + 0.6 * sweep + 0.6 * spec);
  shade += patt * pamt * 0.12;

  // \u2014\u2014 \u5168\u9762\u96F7\u5C04\u819C\uFF08SR \u4EE5\u4E0A\uFF09\uFF1A\u4EBA\u7269\u548C\u6587\u5B57\u4EE5\u5916\u7684\u6574\u7247\u80CC\u666F\u4E5F\u6703\u96A8\u89D2\u5EA6\u6CDB\u5F69 \u2014\u2014
  float wash = (1.0 - occ) * (1.0 - prot) * (1.0 - frame);
  float wamt = tier < 1.5 ? 0.0 : tier < 2.5 ? 0.14 : tier < 3.5 ? 0.34 : tier < 4.5 ? 0.36 : 0.52;
  vec3 wcol = tier < 2.5 ? silver : tier < 4.5 && tier > 3.5 ? mix(gold, hcol, 0.6) : holo(phase * 1.6 + uv.y * 0.8);
  foil += wcol * wash * wamt * (0.12 + 0.9 * sweep + 0.6 * sweep2 + 0.7 * spec);
  // \u2014\u2014 light rails (UR+) \u2014\u2014
  if (tier > 3.5) {
    float rail = pow(0.5 + 0.5 * sin((uv.x * 1.0 - uv.y * 0.62) * 22.0 + par.x * 7.0 + par.y * 4.0), 40.0);
    foil += (tier > 4.5 ? hcol : gold) * rail * (frame * 0.8 + patt * 0.55) * (0.4 + spec);
  }
  // \u2014\u2014 glitter \u2014\u2014
  if (tier > 0.5) {
    // R \u53EA\u6709\u5361\u6846\u4E0A\u96F6\u661F\u9583\u9EDE\uFF1B\u8D8A\u9AD8\u7D1A\u8D8A\u5BC6\u3001\u8D8A\u4EAE\uFF0C\u9084\u591A\u4E00\u5C64\u7C97\u9846\u7C92
    float dens = tier < 1.5 ? 0.05 : tier < 2.5 ? 0.12 : tier < 3.5 ? 0.22 : tier < 4.5 ? 0.26 : 0.32;
    float g = glitter(uv, par, dens, 120.0) + glitter(uv + 0.37, par * 1.3, dens * 0.6, 60.0) * 0.8;
    if (tier > 2.5) g += glitter(uv + 0.71, par * 0.8, dens * 0.35, 34.0) * 1.2;
    float where = tier < 1.5 ? frame : patt + frame * 0.7 + wash * 0.45;
    foil += mix(vec3(1.0), hcol, 0.5) * g * where * (tier < 1.5 ? 0.8 : tier < 2.5 ? 1.2 : 2.0);
  }
  if (tier > 4.5) {
    float st = stars(uv, par, 9.0);
    foil += vec3(1.0, 0.97, 0.9) * st * (1.0 - prot) * 1.1;
  }
  // \u2014\u2014 foil-stamped ink \u2014\u2014
  if (tier > 3.5) foil += (tier > 4.5 ? holo(phase * 1.6 + uv.x) : vec3(1.0, 0.86, 0.5)) * ink * (0.1 + 0.4 * sweep + 0.35 * spec);
  // \u2014\u2014 subject outline glint (SSR+) \u2014\u2014
  if (tier > 2.5) {
    float a0 = min(min(texture2D(tSub, sUv + vec2(uTexel.x * 3.0, 0.0)).a, texture2D(tSub, sUv - vec2(uTexel.x * 3.0, 0.0)).a),
                   min(texture2D(tSub, sUv + vec2(0.0, uTexel.y * 3.0)).a, texture2D(tSub, sUv - vec2(0.0, uTexel.y * 3.0)).a));
    float rim = clamp(sb.a - a0, 0.0, 1.0) * (1.0 - ov.a);
    foil += hcol * rim * (0.2 + sweep) * (tier > 4.5 ? 0.55 : 0.35);
  }

  // \u2014\u2014 \u4EBA\u7269\u4E0A\u5F88\u6DE1\u7684\u4E00\u5C64\u5149\uFF08UR \u91D1\u3001LR \u5F69\uFF09\uFF0C\u53EA\u5728\u5149\u5E36\u6383\u904E\u6642\u770B\u5F97\u5230 \u2014\u2014
  if (tier > 3.5) foil += (tier > 4.5 ? hcol : gold) * occ * (1.0 - ov.a) * sweep * (tier > 4.5 ? 0.1 : 0.06);

  float keep = 1.0 - prot * 0.92;
  col *= 1.0 - shade * (1.0 - L) * uFoil;
  col = screen(col, foil * keep * uFoil);
  // \u6D6E\u96D5\u5728\u7B94\u4E4B\u5F8C\u6253\u5149\uFF0C\u659C\u9762\u7684\u9AD8\u5149\u4E0D\u6703\u88AB\u6587\u5B57\u4FDD\u8B77\u906E\u7F69\u5403\u6389
  col = applyEmboss(col, emboss(uv, par), fcol, tier);
  // clear-coat glare: every tier is a printed, laminated card
  float glareAmt = uGlare * (tier < 0.5 ? 0.6 : 1.0);
  col = screen(col, vec3(1.0, 0.98, 0.95) * glare * glareAmt * (1.0 - prot * 0.45));
  gl_FragColor = vec4(col, 1.0);
}`,Jf=Wc+Zf+`
uniform sampler2D tBack, tBackMask;
void main() {
  vec2 uv = vUv;
  vec2 par = parallax();
  vec3 col = texture2D(tBack, uv).rgb;
  vec4 m = texture2D(tBackMask, uv);
  float phase = dot(uv, vec2(0.55, 0.9)) + par.x * 1.45 - par.y * 1.15;
  vec2 dd = (uv - lightCenter(par)) * vec2(1.0, 1.4);
  float spec = exp(-dot(dd, dd) * 7.0), glare = exp(-dot(dd, dd) * 2.2);
  float sweep = sweepBand(uv, par, 7.0);
  float L = 0.18 + 0.55 * sweep + 0.85 * spec;
  vec3 fcol = uTier < 1.5 ? vec3(1.0) : uTier < 2.5 ? vec3(0.88, 0.93, 1.0) : uTier < 3.5 ? holo(phase * 1.25) : uTier < 4.5 ? vec3(1.0, 0.82, 0.45) : holo(phase * 1.8);
  if (uTintMode > 1.5 && uTintMode < 2.5) fcol = holo(phase * 2.0);
  fcol = frameTint(fcol);
  float famt = uTier < 0.5 ? 0.0 : uTier < 1.5 ? 0.4 : 0.7;
  vec3 foil = fcol * m.r * famt * L;
  foil += holo(phase + m.r) * m.r * glitter(uv, par, uTier > 2.5 ? 0.12 : 0.0, 110.0) * 0.8;
  col *= 1.0 - m.r * famt * 0.2 * (1.0 - L) * uFoil;
  col = screen(col, foil * uFoil);
  col = applyEmboss(col, emboss(uv, par), fcol, uTier);
  col = screen(col, vec3(1.0) * glare * uGlare * 0.8);
  gl_FragColor = vec4(col, 1.0);
}`,f0=Wc+Zf+`
uniform sampler2D tSeal, tSealMask;
uniform vec3 uGlowColor;
uniform float uGlow, uRainbow;
void main() {
  vec2 uv = vUv;
  vec2 par = parallax();
  vec3 col = texture2D(tSeal, uv).rgb;
  float m = texture2D(tSealMask, uv).r;
  float phase = dot(uv, vec2(0.55, 0.9)) + par.x * 1.45 - par.y * 1.15;
  vec2 dd = (uv - lightCenter(par)) * vec2(1.0, 1.4);
  float spec = exp(-dot(dd, dd) * 6.0);
  float sweep = sweepBand(uv, par, 6.0);
  vec3 gold = mix(vec3(1.0, 0.84, 0.5), holo(phase * 1.5), uRainbow);
  col = screen(col, gold * m * (0.2 + 0.6 * sweep + 0.7 * spec) * 0.8);
  col += vec3(1.0, 0.93, 0.75) * m * glitter(uv, par, 0.14, 90.0) * 1.2;
  col = applyEmboss(col, emboss(uv, par), gold, 4.0);
  // charge glow: rim + core, coloured by the tier being teased
  float e = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y) * 1.4);
  float rim = smoothstep(0.09, 0.0, e);
  float core = exp(-dot((uv - 0.5) * vec2(1.0, 1.4), (uv - 0.5) * vec2(1.0, 1.4)) * 10.0);
  vec3 gc = mix(uGlowColor, holo(phase * 2.0 + uTime * 0.25), uRainbow);
  col = screen(col, gc * (rim * 0.9 + core * 0.55 + m * 0.35) * uGlow);
  gl_FragColor = vec4(col, 1.0);
}`,d0=Wc+`
uniform vec3 uEdge;
void main() {
  vec2 par = parallax();
  float s = 0.5 + 0.5 * sin(vUv.x * 9.0 + vUv.y * 5.0 + par.x * 3.0);
  vec3 c = uTintMode > 1.5 && uTintMode < 2.5 ? holo(vUv.x * 2.0 + par.x) : uEdge;
  float spark = pow(0.5 + 0.5 * sin(vUv.x * 31.0 - vUv.y * 17.0 + par.x * 9.0 + par.y * 6.0), 24.0);
  gl_FragColor = vec4(c * (0.6 + 0.75 * s) + vec3(spark * 0.6), 1.0);
}`;var Na=1,Oa=1.4,Fa=.014,m0=.045;function YM(i,e,t){let n=new Nn,s=-i/2,r=-e/2;return n.moveTo(s+t,r),n.lineTo(s+i-t,r),n.quadraticCurveTo(s+i,r,s+i,r+t),n.lineTo(s+i,r+e-t),n.quadraticCurveTo(s+i,r+e,s+i-t,r+e),n.lineTo(s+t,r+e),n.quadraticCurveTo(s,r+e,s,r+e-t),n.lineTo(s,r+t),n.quadraticCurveTo(s,r,s+t,r),n}var cr,Xc;function QM(){if(cr)return{faceGeo:cr,edgeGeo:Xc};let i=YM(Na,Oa,m0);cr=new rr(i,10);let e=cr.attributes.position,t=cr.attributes.uv;for(let n=0;n<e.count;n++)t.setXY(n,e.getX(n)/Na+.5,e.getY(n)/Oa+.5);return Xc=new sr(i,{depth:Fa,bevelEnabled:!1,curveSegments:10}),Xc.translate(0,0,-Fa/2),{faceGeo:cr,edgeGeo:Xc}}function Li(i,e=!1){let t=new da(i);return t.colorSpace=cn,t.premultiplyAlpha=e,t.anisotropy=4,t.minFilter=hn,t.generateMipmaps=!0,t.needsUpdate=!0,t}function ZM(i,e,t){let n=new Jt(i,e,t,Pt);return n.colorSpace=cn,n.flipY=!1,n.minFilter=hn,n.magFilter=At,n.generateMipmaps=!0,n.needsUpdate=!0,n}var qc=null;function $f(){return qc||(qc=new Jt(new Uint8Array([0,0,0,255]),1,1,Pt),qc.needsUpdate=!0),qc}function Kf(i,e){return i?{tHeight:{value:e(Li(i))},uHTexel:{value:new K(1/i.width,1/i.height)}}:{tHeight:{value:$f()},uHTexel:{value:new K(1,1)}}}function JM(i){let e=i.tint==="prism"?2:i.tint==="black"?3:i.tint?1:0,t=new me(i.tint&&i.tint[0]==="#"?i.tint:"#ffffff");return{uTint:{value:new R(t.r,t.g,t.b)},uTintMode:{value:e}}}var Qc=class{constructor({front:e,back:t,seal:n,tier:s,edition:r,edgeColor:a}){let{faceGeo:o,edgeGeo:l}=QM();this.textures=[];let c=d=>(this.textures.push(d),d),h={uTier:{value:s},uTime:{value:0},uFoil:{value:1},uGlare:{value:.14},uEmboss:{value:1},uViewOverride:{value:new Je(0,0,1,0)},uLight:{value:new K(0,0)},...JM(r)};this.shared=h;let f=(d,m)=>new Wt({vertexShader:Qf,fragmentShader:d,uniforms:{...h,uCamLocal:{value:new R(0,0,5)},...m}});this.group=new Gn,this.front=new dt(o,f(u0,{tBg:{value:c(Li(e.bg))},tSub:{value:c(Li(e.subject,!0))},tOv:{value:c(Li(e.overlay,!0))},tMask:{value:c(ZM(e.mask,e.w,e.h))},uTexel:{value:new K(1/e.w,1/e.h)},...Kf(e.height,c)})),this.front.position.z=Fa/2+4e-4,this.backRecord=t?f(Jf,{tBack:{value:c(Li(t.canvas))},tBackMask:{value:c(Li(t.mask))},...Kf(t.height,c)}):null,this.sealMat=n?f(f0,{tSeal:{value:n.tex},tSealMask:{value:n.mask},tHeight:{value:n.height||$f()},uHTexel:{value:new K(1/1e3,1/1400)},uGlowColor:{value:new me("#ffffff")},uGlow:{value:0},uRainbow:{value:0}}):null,this.blank=new dn({color:724244}),this.back=new dt(o,this.backRecord||this.sealMat||this.blank),this.back.rotation.y=Math.PI,this.back.position.z=-Fa/2-4e-4;let u=new me(a||"#c9d3e3");this.edge=new dt(l,[new dn({visible:!1}),f(d0,{uEdge:{value:new R(u.r,u.g,u.b)}})]),this.group.add(this.front,this.back,this.edge);for(let d of[this.front,this.back,this.edge])d.onBeforeRender=(m,v,p)=>{let g=Array.isArray(d.material)?d.material:[d.material],x=d.worldToLocal(p.position.clone());for(let _ of g)_.uniforms?.uCamLocal&&_.uniforms.uCamLocal.value.copy(x)}}useSeal(e){e&&this.sealMat?this.back.material=this.sealMat:this.backRecord&&(this.back.material=this.backRecord)}setBackRecord(e){if(this.backRecord)return;let t=Li(e.canvas),n=Li(e.mask);this.textures.push(t,n);let s=Kf(e.height,r=>(this.textures.push(r),r));this.backRecord=new Wt({vertexShader:Qf,fragmentShader:Jf,uniforms:{...this.shared,uCamLocal:{value:new R(0,0,5)},tBack:{value:t},tBackMask:{value:n},...s}}),this.back.material!==this.sealMat&&(this.back.material=this.backRecord)}async upload(){let e=Zc();if(e)for(let t of this.textures)e.initTexture(t),await new Promise(n=>requestAnimationFrame(n))}set time(e){this.shared.uTime.value=e}dispose(){this.textures.forEach(e=>e.dispose());for(let e of[this.front.material,this.backRecord,this.sealMat,this.blank,...this.edge.material])e?.dispose?.();this.group.removeFromParent()}},gs=null,p0=!1;function Zc(){if(gs||p0)return gs;try{let i=document.createElement("canvas");gs=new ca({canvas:i,antialias:!0,alpha:!0,powerPreference:"high-performance",preserveDrawingBuffer:!1}),gs.outputColorSpace=Fn,gs.setClearColor(0,0),i.addEventListener("webglcontextlost",e=>{e.preventDefault(),window.dispatchEvent(new CustomEvent("elitesand-gl-lost"))})}catch(i){p0=!0,gs=null,console.warn("WebGL unavailable",i)}return gs}var KM=()=>!!Zc(),Yc=new wi(-Na/2,Na/2,Oa/2,-Oa/2,.1,10);Yc.position.z=3;function g0(i,e,t,{view:n=[.16,.1,1],face:s="front",time:r=0,glare:a=null}={}){let o=Zc();if(!o)return null;let l=new js,c=i.group.parent,h=i.group.rotation.clone(),f=i.group.position.clone(),u=i.group.scale.clone();l.add(i.group),i.group.rotation.set(0,s==="back"?Math.PI:0,0),i.group.position.set(0,0,0),i.group.scale.set(1,1,1),Yc.position.set(0,0,3),Yc.lookAt(0,0,0);let d=i.shared,m=d.uViewOverride.value.clone(),v=d.uTime.value,p=d.uGlare.value;d.uViewOverride.value.set(n[0],n[1],n[2],1),d.uTime.value=r,a!=null&&(d.uGlare.value=a);let g=new Kt(e,t,{samples:4,colorSpace:cn});o.setRenderTarget(g),o.setClearColor(0,0),o.clear(),o.render(l,Yc);let x=new Uint8Array(e*t*4);o.readRenderTargetPixels(g,0,0,e,t,x),o.setRenderTarget(null),g.dispose(),d.uViewOverride.value.copy(m),d.uTime.value=v,d.uGlare.value=p,i.group.rotation.copy(h),i.group.position.copy(f),i.group.scale.copy(u),c?c.add(i.group):l.remove(i.group);let _=document.createElement("canvas");_.width=e,_.height=t;let y=_.getContext("2d"),P=y.createImageData(e,t);for(let b=0;b<t;b++)P.data.set(x.subarray((t-1-b)*e*4,(t-b)*e*4),b*e*4);let w=P.data;for(let b=0;b<w.length;b+=4){let L=w[b+3];L&&L<255&&(w[b]=w[b]*255/L,w[b+1]=w[b+1]*255/L,w[b+2]=w[b+2]*255/L)}return y.putImageData(P,0,0),_}function v0(){return Promise.all([qa(),Ga(["\u8072\u5DBCELITESAND PRO VOICE ARCHIVE"],['900 40px "Noto Serif TC"','700 40px "Unbounded"','600 40px "Barlow Condensed"'])])}var Jc=null;function _0(){if(Jc)return Jc;let i=ph(),e=new Ii.CanvasTexture(i.canvas),t=new Ii.CanvasTexture(i.mask),n=new Ii.CanvasTexture(i.height);for(let s of[e,t,n])s.colorSpace=Ii.NoColorSpace,s.anisotropy=4;return Jc={tex:e,mask:t,height:n},Jc}return T0($M);})();
/*! Bundled license information:

three/build/three.module.js:
  (**
   * @license
   * Copyright 2010-2024 Three.js Authors
   * SPDX-License-Identifier: MIT
   *)
*/

(() => {
  const ASSET_BASE = typeof window !== "undefined" && window.__PC_ASSET_BASE__ || "/vendor/practice-cards/";
  let activeRefs = {};
  const $ = (id) => activeRefs[id] || null;
  let mode = "gallery";
  let active = 1;
  let drawTime = 0;
  let sound = true;
  let lastTime = 0;
  let ready = false;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  let width = 1;
  let height = 1;
  let dp = 1;
  let base = null;
  let stageW = 300;
  let stageX = 300;
  let stageY = 300;
  let dirty = true;
  let branches = null;
  let env = null;
  let spark = null;
  let cards = [
    { id: "neon", title: "\u6975\u591C\u6C34\u65CF\u9928", latin: "MIDNIGHT AQUARIUM", song: "\u6DF1\u6D77\u56DE\u8072", voice: "\u8072\u5DBC", color: "#56eeff", ink: "#031c35", score: "98.72", foil: "\u51B0\u6D77\u6D41\u9280", serial: "03 / 05" },
    { id: "koi", title: "\u548C\u98A8\u82B1\u672D", latin: "SCARLET BLOSSOM", song: "\u82B1\u6642\u96E8", voice: "\u7DCB\u6708", color: "#ff7455", ink: "#320708", score: "100.00", foil: "\u6731\u91D1\u5178\u85CF", serial: "01 / 01" },
    { id: "cloud", title: "\u661F\u8ECC\u89C0\u6E2C\u6240", latin: "CELESTIAL ORBIT", song: "\u661F\u7684\u8ECC\u8DE1", voice: "\u96F2\u97F3", color: "#b69aff", ink: "#180d38", score: "99.46", foil: "\u661F\u8292\u7A1C\u93E1", serial: "02 / 05" }
  ];
  const pi = Math.PI;
  const tau = pi * 2;
  const { sin, cos, pow } = Math;
  const W = 720;
  const H = 1040;
  function random(seed) {
    return () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
  }
  function surface(w = W, h = H) {
    const a = document.createElement("canvas");
    a.width = w;
    a.height = h;
    a.className = "sheet";
    return a.getContext("2d");
  }
  function stops(g, cols) {
    cols.forEach((col, j) => g.addColorStop(j / (cols.length - 1), col));
    return g;
  }
  function line(c, x, y, u, v, ...cols) {
    return stops(c.createLinearGradient(x, y, u, v), cols);
  }
  function gold(c, i = 1) {
    return line(c, 70, 0, 630, 980, ...i === 0 ? ["#99ebff", "#fff", "#54bfec", "#e9fcff", "#4f9baa", "#abedff", "#fff4bb", "#60dcff"] : ["#b7772f", "#fff7cb", "#d49a48", "#ffdf91", "#fff7ca", "#ae6a2a", "#ffde91", "#fff5c9", "#b67627"]);
  }
  function radial(c, x, y, r, ...cols) {
    return stops(c.createRadialGradient(x, y, 0, x, y, r), cols);
  }
  function rect(c, x, y, w, h, f) {
    c.fillStyle = f;
    c.fillRect(x, y, w, h);
  }
  function disc(c, x, y, r, f, s, l = 1) {
    c.beginPath();
    c.arc(x, y, r, 0, tau);
    paint(c, f, s, l);
  }
  function paint(c, f, s, l = 1) {
    if (f) {
      c.fillStyle = f;
      c.fill();
    }
    if (s) {
      c.lineWidth = l;
      c.strokeStyle = s;
      c.stroke();
    }
  }
  function path(c, d, f, s, l = 1) {
    const p = new Path2D(d);
    if (f) {
      c.fillStyle = f;
      c.fill(p);
    }
    if (s) {
      c.strokeStyle = s;
      c.lineWidth = l;
      c.stroke(p);
    }
  }
  function local(c, x, y, r, k, fn) {
    c.save();
    c.translate(x, y);
    c.rotate(r);
    c.scale(k, k);
    fn();
    c.restore();
  }
  function star(c, x, y, r, f, a = 0) {
    local(c, x, y, a, r, () => {
      c.beginPath();
      c.moveTo(0, -1);
      for (let j = 0; j < 4; j++) {
        c.quadraticCurveTo(0.055, -0.06, 0.67, 0);
        c.rotate(pi / 2);
        c.lineTo(0, -1);
      }
      paint(c, f);
    });
  }
  function halo(c, x, y, r, color) {
    rect(c, x - r, y - r, 2 * r, 2 * r, radial(c, x, y, r, color, color.slice(0, 7) + "00"));
  }
  function label(c, t, x, y, size, col, face = "Cinzel", space = 0, align = "center") {
    c.save();
    c.textAlign = align;
    c.letterSpacing = space + "px";
    c.fillStyle = col;
    c.font = (face === "Noto Serif TC" ? "900 " : face === "Barlow Condensed" ? "italic 800 " : "700 ") + size + 'px "' + face + '"';
    printLabel(c, t, x + (align === "center" ? space / 2 : 0), y, size, align);
    c.restore();
  }
  function dust(c, n, seed, bright) {
    let rand = random(seed);
    for (let j = 0; j < n; j++) {
      const x = rand() * W, y = rand() * H, r = rand() ** 5;
      c.globalAlpha = 0.15 + rand() * 0.8;
      disc(c, x, y, 0.45 + 2.6 * r, bright);
      if (r > 0.95) star(c, x, y, 5 + 12 * rand(), bright);
    }
    c.globalAlpha = 1;
  }
  function metal(c, r, x = 360, y = 380, count = 72) {
    local(c, x, y, 0, 1, () => {
      const g = line(c, -r, 0, r, r, "#ffa75c", "#fff8d5", "#b0743a", "#ffeba7");
      disc(c, 0, 0, r, null, g, 3);
      disc(c, 0, 0, r - 25, null, g, 1.6);
      disc(c, 0, 0, r + 7, null, g, 1);
      for (let j = 0; j < count; j++) {
        c.rotate(tau / count);
        rect(c, -1, r - 5, 2, j % 6 ? -7 : -18, "#ffe49f");
        if (j % 12 === 0) star(c, 0, r - 14, 18, "#fff3a7");
      }
    });
  }
  function sakura(c, x, y, s, rot, tint = 0) {
    local(c, x, y, rot, s, () => {
      for (let j = 0; j < 5; j++) {
        const pet = tint === 0 ? ["#c13426", "#ff9171", "#fff1c6"] : tint === 1 ? ["#fcb247", "#bc110e", "#6b0008"] : ["#ec8c85", "#ffdfc3", "#fffbe2"];
        path(c, "M0 2C-9 -3 -21 -24 -5 -33L0 -27 5 -33C21 -24 9 -3 0 2", line(c, 0, -3, 0, -33, ...pet), "#ffdfa1", 0.85);
        for (let k = -1; k <= 1; k++) {
          let b = 12 + 3 * sin(j * 5 + k);
          path(c, "M0 0 Q0 -7 " + k * 5 + " " + -b, null, "#fee28c", 0.75);
          disc(c, k * 5, -b, 1.45, "#fff2ad");
        }
        c.rotate(tau / 5);
      }
      disc(c, 0, 0, 3, "#ffdd7c");
    });
  }
  function tree(c, x, y, l, a, depth, rnd) {
    let ex = x + cos(a) * l, ey = y + sin(a) * l;
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo((x + ex) / 2 + 14, (y + ey) / 2 - 10, ex, ey);
    paint(c, null, "#331014", depth * 3.1);
    paint(c, null, "#be7236", depth * 0.7);
    if (depth > 1) for (let m of [-1, 1]) tree(c, ex, ey, l * (0.63 + rnd() * 0.24), a + m * (0.25 + rnd() * 0.58), depth - 1, rnd);
    else for (let j = 0; j < 4; j++) sakura(c, ex + 60 * rnd() - 30, ey + 60 * rnd() - 30, 0.32 + rnd() * 0.68, rnd() * 5, Math.floor(rnd() * 3));
  }
  function jelly(c, x, y, k, a, phase = 0) {
    local(c, x, y, a, k, () => {
      halo(c, 0, 0, 140, "#1de3ff88");
      for (let j = 0; j < 23; j++) {
        const u = j / 22 - 0.5;
        c.beginPath();
        for (let n = 0; n <= 50; n++) {
          const d = n / 50;
          c.lineTo(u * 126 * (1 - d * 0.65) + sin(u * 7 + d * 8 + phase) * (6 + d * 22) + sin(d * 18 + j) * 4, 10 + d * (115 + 95 * (1 + cos(j * 8)) / 2));
        }
        paint(c, null, line(c, 0, 0, 0, 215, "#e1ffffd4", "#50e9ff85", "#6fcaff00"), j % 4 ? 1.9 : 4);
      }
      path(c, "M-76 9C-74 -85 63 -102 76 9Q65 24 51 13Q36 30 22 14Q1 31 -21 14Q-43 30 -53 13Q-68 24 -76 9", radial(c, -13, -41, 97, "#fdffff", "#7df5ff9f", "#46a1ff43", "#f3ffff"), "#adffff", 3);
      for (let j = -4; j <= 4; j++) {
        c.beginPath();
        c.moveTo(-2, -63);
        c.quadraticCurveTo(j * 17, -53, j * 17.5, 12);
        paint(c, null, "#e0ffff8f", 1.8);
      }
      for (let j = 0; j < 60; j++) disc(c, Math.sin(157 * j) * 62, 4 + 9 * cos(j * 123), 1 + sin(j) * 0.8, "#fff");
    });
  }
  function ocean(c) {
    const rnd = random(819);
    rect(c, 0, 0, W, H, line(c, 0, 0, 240, 1020, "#00709d", "#044c77", "#041a45", "#020c26", "#095084"));
    halo(c, 565, 15, 520, "#44ffffd2");
    for (let j = 0; j < 60; j++) {
      let x = rnd() * 900, w = rnd() * 80;
      c.beginPath();
      c.moveTo(x, 0);
      c.lineTo(x + w, 0);
      c.lineTo(x - 300 - rnd() * 520, 870);
      paint(c, line(c, 0, 0, 0, 700, "#7cffff18", "#76ffff00"));
    }
    for (let j = 0; j < 460; j++) {
      const x = rnd() * 720, y = rnd() ** 2 * 96;
      rect(c, x, y, rnd() * 74, 1 + rnd() * 3, "#afffff64");
    }
    for (let j = 0; j < 38; j++) {
      let x = rnd() * 720, y = 140 + rnd() * 460;
      local(c, x, y, -0.2 + rnd() * 0.3, 0.3 + rnd() * 0.75, () => path(c, "M-16 0Q-5 -10 14 0L21 -6L20 6L14 0Q-5 9 -16 0", "#0225459a"));
    }
    jelly(c, 575, 208, 0.92, 0.42);
    jelly(c, 127, 318, 0.66, -0.28);
    jelly(c, 42, 445, 0.34, -0.23);
    dust(c, 750, 11, "#b6f9ff");
  }
  function hana(c) {
    const rnd = random(999);
    rect(c, 0, 0, W, H, line(c, 0, 0, 0, H, "#5c0b0d", "#c5241b", "#911716", "#310710", "#8c1204"));
    for (let j = 0; j < 15; j++) for (let k = 0; k < 10; k++) for (let r = 8; r < 43; r += 6) {
      c.beginPath();
      c.arc(k * 80 + j % 2 * 40, j * 26 + 30, r, pi, tau);
      paint(c, null, "#ffb75945", 2);
    }
    disc(c, 356, 328, 284, line(c, 0, 0, 0, 600, "#ebae4e", "#fff0a5", "#d67920", "#9f2b05"), "#ffd071", 5);
    disc(c, 356, 328, 296, null, "#fdd17e", 2);
    for (let j = 0; j < 1800; j++) rect(c, rnd() * 720, rnd() * 980, rnd() ** 4 * 10 + 1, 1 + rnd() * 4, "#ffed9e51");
    for (let j = 0; j < 36; j++) rect(c, rnd() * 720, rnd() * 600, rnd() * 150, 2 + rnd() * 4, "#ffe2a776");
    tree(c, 735, 375, 132, -1.89, 5, rnd);
    tree(c, -20, 548, 120, -1.22, 5, rnd);
    dust(c, 280, 72, "#ffdc80");
  }
  function astral(c) {
    const rnd = random(725);
    rect(c, 0, 0, W, H, line(c, 0, 0, 640, H, "#090d38", "#46227c", "#281755", "#080536"));
    halo(c, 156, 388, 440, "#857affca");
    halo(c, 607, 211, 360, "#c565f593");
    for (let j = 0; j < 280; j++) {
      let x = rnd() * 720, y = 500 - x * 0.52 + 110 * (rnd() - 0.5);
      halo(c, x, y, 8 + rnd() * 98, "#c5c3ff24");
    }
    dust(c, 1330, 28, "#fff1d8");
    metal(c, 315, 368, 385, 120);
    metal(c, 257, 368, 385, 72);
    for (let j = 0; j < 5; j++) {
      c.beginPath();
      c.ellipse(362, 389, 419, 80 + j * 28, -0.67 + j * 0.35, 0, tau);
      paint(c, null, "#f7d287bc", 2);
    }
    path(c, "M544 117 A254 254 0 1 0 620 523 A300 300 0 0 1 544 117", gold(c));
    for (let j = 0; j < 9; j++) {
      let x = rnd() * 660 + 25, y = 40 + rnd() * 290;
      rect(c, x, 0, 1.5, y, "#ffe7b898");
      star(c, x, y, 13 + rnd() * 24, "#ffefa7");
    }
  }
  function cabinet(c, i) {
    let m = gold(c, i);
    for (let [w, g] of [[15, m], [23, "#fffdc4bb"]]) {
      c.beginPath();
      c.roundRect(w, w, W - 2 * w, H - 2 * w, 22);
      paint(c, null, g, w === 15 ? 5 : 1.8);
    }
    for (let a of [0, 1]) for (let b of [0, 1]) {
      c.save();
      c.translate(W * a, H * b);
      c.scale(1 - 2 * a, 1 - 2 * b);
      path(c, "M14 166L14 26Q14 14 26 14H190L117 30H78L30 78V113Z", "#110e1ec7", m, 3);
      path(c, "M18 90L19 19L90 18L55 35L35 55Z M23 168L17 123L23 99L29 123Z M168 23L123 17L99 23L123 29Z", m);
      path(c, "M24 228Q25 67 98 45Q42 55 45 98Q67 25 228 24", null, m, 2);
      star(c, 45, 45, 26, m);
      star(c, 24, 182, 11, m);
      c.restore();
    }
  }
  function front(c, i) {
    const d = cards[i], m = gold(c, i), dark = d.ink;
    rect(c, 0, 595, W, 445, line(c, 0, 595, 0, H, dark + "00", dark + "75", dark + "f5", dark));
    if (i === 0) {
      for (let j = 0; j < 40; j++) {
        c.beginPath();
        for (let x = 0; x <= 730; x += 4) c.lineTo(x, 666 + 96 * sin(x * 6e-3 - 0.6) + sin(x * 0.017 + j * 0.074) * 18 + j * 2);
        paint(c, null, j % 9 ? "#8bf7ff46" : "#b2ffffbd", j % 9 ? 1.4 : 3);
      }
      for (let j = 0; j < 3; j++) {
        c.beginPath();
        c.ellipse(360, 844, 340, 111 + j * 6, 0, 0, tau);
        paint(c, null, "#78e7ff88", 1.8);
      }
    } else if (i === 1) {
      for (let a of [0, 1]) {
        c.save();
        c.translate(a * 720, 0);
        c.scale(1 - 2 * a, 1);
        path(c, "M0 585Q38 697 361 797L361 1040H0Z", line(c, 0, 560, 0, H, "#26000888", "#560506", "#240208"));
        path(c, "M0 585Q38 697 361 797", null, m, 5);
        for (let j = 0; j < 11; j++) path(c, "M0 " + (594 + j * 12) + "Q108 " + (813 + j * 2) + " 360 809", null, "#ffc55e88", 1.8);
        for (let j = 0; j < 12; j++) sakura(c, 26 + 16 * j, 689 + 19 * j - 1 * j * j, 0.53 + 0.41 * sin(j * 9), j, j % 3);
        sakura(c, 77, 747, 1.65, -0.14, 1);
        sakura(c, 147, 760, 1.1, 1, 2);
        c.restore();
      }
    } else {
      for (let a of [0, 1]) {
        c.save();
        c.translate(a * 720, 0);
        c.scale(1 - 2 * a, 1);
        path(c, "M0 486Q104 812 465 804Q146 850 0 600Z", line(c, 0, 610, 0, 810, "#e9d582", "#8954ce77", "#fcdd8e"), m, 2);
        for (let j = 0; j < 12; j++) path(c, "M0 " + (542 + j * 9) + "Q134 795 " + (445 - j * 13) + " 820", null, "#ffe694b5", 1.5);
        for (let j = 0; j < 6; j++) star(c, 42 + j * 52, 650 + j * 46 - j * j * 3, 15 + 12 * sin(j * 8), m, 0.3);
        c.restore();
      }
    }
    cabinet(c, i);
    const base2 = i === 1 ? 105 : 101;
    local(c, base2, 100, 0, 1, () => {
      path(c, "M-69 -58H69L60 29L0 76L-60 29Z", line(c, 0, -60, 0, 70, "#11111c", dark, "#100a12"), gold(c, i), 4);
      path(c, "M-62 -51H62L54 26L0 68L-54 26Z", null, "#ffe6afab", 1.5);
      label(c, "LR", 0, 13, 62, line(c, 0, -43, 0, 20, "#ffffed", i === 0 ? "#9effff" : "#f4bc58", "#ffefcc"), "Cinzel", -3);
      for (let j = -1; j <= 1; j++) star(c, 19 * j, 36 - Math.abs(j) * 5, j === 0 ? 14 : 8, "#ffedb1");
    });
    rect(c, 60, 802, 220, 2, line(c, 60, 0, 280, 0, "#f4e4ad00", i ? "#ffe8a7" : "#adebff"));
    rect(c, 440, 802, 220, 2, line(c, 440, 0, 660, 0, i ? "#ffe8a7" : "#adebff", "#f4e4ad00"));
    for (let j = -1; j <= 1; j++) star(c, 360 + j * 37, 802, j === 0 ? 25 : 9, m);
    c.shadowColor = "#09020b";
    c.shadowBlur = 12;
    c.shadowOffsetY = 4;
    label(c, d.title, 360, 894, i === 1 ? 84 : 76, line(c, 0, 820, 0, 906, "#fffcec", "#fff5cf", i === 0 ? "#85e8ff" : "#dda459"), "Noto Serif TC", 10);
    label(c, d.latin, 360, 939, 24, i === 0 ? "#a6edff" : "#ffe6ab", "Cinzel", 5);
    c.shadowBlur = 0;
    c.shadowOffsetY = 0;
    rect(c, 90, 962, 540, 1.5, m);
    label(c, "S E   \u2022   0" + (i + 1), 101, 999, 22, m, "Cinzel", 1, "left");
    label(c, d.score, 360, 1001, 40, "#fff4d7", "Barlow Condensed", 2);
    label(c, d.serial, 619, 999, 22, m, "Cinzel", 2, "right");
  }
  function portrait(c, img, i) {
    let h = [1145, 1110, 975][i], w = h * 2 / 3;
    c.shadowColor = cards[i].color;
    c.shadowBlur = 16;
    drawPortrait(c, img, [352, 365, 364][i] - w / 2, [37, 56, 76][i], w, h);
    c.shadowBlur = 0;
  }
  function animateArt(o, t) {
    const { fx: c, i, book: book2 } = o;
    c.setTransform(0.625, 0, 0, 0.625, 0, 0);
    c.clearRect(0, 0, W, H);
    if (tier < 5) {
      gradeMotion(c, i, t, book2);
      return;
    }
    if (book2) {
      newMotion(c, i, t, book2);
      return;
    }
    if (i === 0) {
      jelly(c, 101 + 7 * sin(t), 535 + 21 * sin(t * 0.8), 0.95, -0.46, t * 1.6);
      jelly(c, 641, 635 + 14 * sin(t), 0.59, 0.38, t);
    } else if (i === 1) {
      for (let j = 0; j < 21; j++) {
        let x = (j * 163 + 36 * sin(t + j)) % 745, y = (j * 81 + t * (17 + j % 4 * 9)) % 938;
        if (x > 209 && x < 541 && y < 512) continue;
        local(c, x, y, t * 0.6 + j, 0.42 + 0.5 * (j % 5) / 4, () => {
          c.scale(0.63 + 0.35 * cos(j + t * 2), 1);
          path(c, "M0 0Q-24 -15 -6 -30L0 -25L5 -30Q19 -15 0 0", line(c, 0, -30, 0, 0, "#fff3c4", "#f55942"), "#ffdf94", 1.1);
        });
      }
    } else {
      local(c, 360, 375, t * 0.065, 1, () => {
        c.beginPath();
        c.ellipse(0, 0, 340, 305, 0, 0, tau);
        paint(c, null, "#ffe5a099", 2);
        for (let j = 0; j < 12; j++) {
          star(c, 340 * cos(j * pi / 6), 305 * sin(j * pi / 6), j % 3 ? 10 : 26, "#fff3bf", j + t * 0.2);
        }
      });
    }
    for (let j = 0; j < 34; j++) {
      let x = 35 + j * 137 % 650, y = 60 + (j * 269 + 8e3 - t * (i === 0 ? 24 : 6)) % 800;
      if (x > 200 && x < 535 && y < 410) continue;
      let r = (1 + sin(t * (1.2 + j % 3 * 0.5) + j * 7)) * 0.5;
      if (!i && j % 2 === 0) {
        disc(c, x, y, 4 + j % 10, null, "#c6ffff99", 2);
        disc(c, x - 3, y - 3, 2, "white");
      } else if (r > 0.26) {
        halo(c, x, y, r * 26, i ? "#ffe0898a" : "#88ffff91");
        star(c, x, y, r * (7 + j % 15), "#fffde1", 0.2);
      }
    }
  }
  let book = 1;
  const series = [
    { title: "\u5E7B\u5F69\u5178\u85CF", latin: "I  \u2022  LEGENDARY RARE", pigment: [0.043, 0.055, 0.112], cards },
    { title: "\u7409\u7483\u8056\u6B4C", latin: "II  \u2022  CANTICLE OF GLASS", pigment: [0.019, 0.157, 0.146], cards: [
      { id: "forest", title: "\u7FE1\u7FE0\u8776\u5EAD", latin: "EMERALD GARDEN", song: "\u9752\u82D4\u4E0A\u7684\u4FE1", voice: "\u68EE\u8A9E", color: "#66ffba", ink: "#022e29", score: "99.87", foil: "\u5B54\u96C0\u77F3\u91D1\u7B94", serial: "02 / 03" },
      { id: "ember", title: "\u8594\u8587\u8A93\u7D04", latin: "VOW OF THE ROSE", song: "\u737B\u7D66\u9ECE\u660E", voice: "\u9918\u71FC", color: "#ff567e", ink: "#43051b", score: "100.00", foil: "\u77F3\u69B4\u7D05\u91D1\u7B94", serial: "01 / 01" },
      { id: "cloud", title: "\u971C\u7FBD\u8056\u5802", latin: "CHAPEL OF FROST", song: "\u96EA\u7684\u540D\u5B57", voice: "\u96F2\u97F3", color: "#96e3ff", ink: "#123256", score: "99.62", foil: "\u51B0\u6676\u767D\u91D1\u7B94", serial: "01 / 03" }
    ] },
    { title: "\u9713\u8679\u5DE1\u6F14", latin: "III  \u2022  AFTER HOURS LIVE", pigment: [0.14, 0.045, 0.22], cards: [
      { id: "neon", title: "\u5348\u591C\u96FB\u53F0", latin: "MIDNIGHT FM", song: "\u8ABF\u983B\u5931\u7720", voice: "\u8072\u5DBC", color: "#2bfaff", alt: "#8163ff", ink: "#071944", score: "99.18", foil: "\u96FB\u5149\u85CD\u96F7\u5C04", serial: "02 / 05" },
      { id: "arcade", title: "\u8D85\u983B\u821E\u53F0", latin: "OVERDRIVE", song: "\u518D\u5FEB\u4E00\u62CD", voice: "\u8857\u6A5F", color: "#ff821b", alt: "#ffe756", ink: "#401004", score: "100.00", foil: "\u65E5\u8000\u6A59\u96F7\u5C04", serial: "01 / 01" },
      { id: "koi", title: "\u6AFB\u8272\u5B89\u53EF", latin: "PINK ENCORE", song: "\u6563\u5834\u4E4B\u524D", voice: "\u7DCB\u6708", color: "#ff71cf", alt: "#ff2a77", ink: "#490931", score: "99.94", foil: "\u6843\u7D05\u504F\u5149\u819C", serial: "01 / 05" }
    ] }
  ];
  const panes = [
    ["#022b33", "#026754", "#11c192", "#8cfba3", "#ffef9e"],
    ["#330717", "#860726", "#d31a43", "#ff7747", "#ffd891"],
    ["#092c67", "#2457aa", "#5cbfe3", "#d5f9fd", "#f4f0ff"]
  ];
  function rosette(c, i) {
    const col = panes[i], rng = random(501 + i);
    rect(c, 0, 0, W, H, line(c, 0, 0, 0, H, col[1], col[0], "#060914"));
    const lead = "#27141d", rim = "#f6cc81";
    for (let a = -1; a <= 7; a++) {
      local(c, 40 + a * 104, 96, 0, 1, () => {
        path(c, "M-51 780V170Q-47 68 0 17Q47 68 51 170V780", line(c, 0, 60, 0, 628, col[0], col[3], col[1]), rim, 6);
        for (let j = 0; j < 6; j++) {
          const x = 0, y = 193 + j * 84;
          local(c, x, y, 0, 1, () => path(c, "M0 -77L42 0L0 77L-42 0Z", col[1 + (a + j + 6) % 3], lead, 5));
        }
        rect(c, -49, 129, 4, 613, rim);
      });
    }
    local(c, 360, 302, -0.098, 1, () => {
      for (let r of [385, 351, 316, 282, 239, 184, 126]) {
        disc(c, 0, 0, r, col[0], lead, 12);
        disc(c, 0, 0, r, null, rim, 3);
      }
      for (let a = 0; a < 16; a++) {
        c.rotate(tau / 16);
        for (let n = -1; n <= 1; n += 2) {
          c.save();
          c.scale(n, 1);
          path(c, "M0 -351L34 -380L68 -345L43 -305Z", col[1 + Math.floor(rng() * 3)], lead, 4);
          path(c, "M0 -296Q7 -345 28 -333C58 -305 23 -282 0 -280Z", col[2 + a % 3], lead, 4);
          path(c, "M0 -154Q75 -282 0 -305Q-75 -282 0 -154", line(c, 0, -300, 0, -155, col[3], col[1], col[4]), lead, 8);
          path(c, "M0 -154Q75 -282 0 -305Q-75 -282 0 -154", null, rim, 2.5);
          path(c, "M0 -284Q38 -241 0 -194Q-38 -241 0 -284", col[2 + a % 3], lead, 4);
          path(c, "M0 -158L30 -255L43 -229L29 -146Z", col[1 + a % 3], lead, 5);
          c.restore();
        }
        disc(c, 0, -318, 8, col[4], rim, 2);
        star(c, 0, -242, 21, "#fffde6", 0);
      }
      for (let r of [353, 346, 311, 166, 159]) disc(c, 0, 0, r, null, rim, 3);
      disc(c, 0, 0, 152, col[3], rim, 4);
    });
    halo(c, 356, 253, 338, col[3] + "bd");
    for (let n = 0; n < 24; n++) {
      let x = rng() * 850;
      path(c, "M" + x + " 0 l" + (6 + 70 * rng()) + " 0 -339 850 -116 0Z", "#fff7c513");
    }
    dust(c, 510, 64, "#fff6c7");
  }
  function butterfly(c, x, y, r, s, flap) {
    local(c, x, y, r, s, () => {
      for (let side of [-1, 1]) {
        c.save();
        c.scale(side * (0.66 + 0.34 * cos(flap)), 1);
        const g = line(c, 0, 0, 53, -35, "#073738", "#2dd6bb", "#eaff9a");
        path(c, "M0 9Q8 -39 54 -47C59 -22 49 1 23 5C46 3 34 37 10 30Z", g, "#ffdd99", 2.7);
        for (let a = 0; a < 4; a++) path(c, "M2 7Q23 " + (-25 + a * 14) + " " + (52 - a * 5) + " " + (-44 + a * 14), null, "#063637ab", 1.7);
        disc(c, 22, 14, 6, "#1a6564", "#fff8ab", 2);
        path(c, "M0 2Q3 -12 14 -17", null, "#ffefbd", 1.7);
        c.restore();
      }
      rect(c, -2, -7, 4, 30, "#fff3bb");
    });
  }
  function rose(c, x, y, a, s) {
    local(c, x, y, a, s, () => {
      disc(c, 0, 0, 39, "#46001a");
      for (let k = 0; k < 18; k++) {
        c.rotate(2.4);
        const r = 1 - k * 0.05;
        local(c, 0, 0, 0, r, () => path(c, "M-33 -6Q-45 -25 -22 -35 Q-2 -47 21 -38Q37 -37 34 -14Q22 -18 4 -7Q-22 9 -33 -6", line(c, 0, -40, 6, -7, "#ff8f81", "#cb0a39", "#620322"), "#ffcf8e", 1.6 / r));
      }
    });
  }
  function feather(c, x, y, a, s) {
    local(c, x, y, a, s, () => {
      path(c, "M0 48Q-33 12 -4 -21L-8 -7Q4 -35 31 -59Q29 -22 12 -5L24 -12Q30 21 0 48", line(c, 0, -50, 25, 35, "#fff", "#b4ecff", "#508fca"), "#fffad9", 2);
      path(c, "M-6 59 Q6 7 28 -49", null, "#fffdde", 2.7);
      for (let j = 0; j < 12; j++) path(c, "M" + j * 1.7 + " " + (40 - j * 6) + " l" + 14 * sin(j * pi / 12) + " -16", null, "#fff9", 1.3);
    });
  }
  function relic(c, i, x, y, a, s, t) {
    [butterfly, rose, feather][i](c, x, y, a, s, t);
  }
  function cathedral(c, i) {
    const d = cards[i], g = i === 2 ? gold(c, 0) : gold(c), ivory = "#fff3cd";
    rect(c, 0, 534, W, 506, line(c, 0, 534, 0, 840, d.ink + "00", d.ink + "3a", d.ink));
    for (let side of [0, 1]) {
      c.save();
      c.translate(720 * side, 0);
      c.scale(1 - 2 * side, 1);
      path(c, "M7 1017V31Q9 9 29 9H365V24Q66 27 31 314V549Q50 699 360 776V1030H20Z", line(c, 0, 125, 0, 1010, d.ink, "#0c101c", d.ink, "#090f19"));
      path(c, "M7 1017V31Q9 9 29 9H365M365 24Q66 27 31 314V549Q50 699 360 776", null, g, 5);
      path(c, "M20 618C100 874 285 704 360 786M21 578Q38 737 360 786M22 956Q155 1012 360 1010M20 327Q22 76 235 25", null, g, 3);
      for (let j = 0; j < 7; j++) {
        path(c, "M18 " + (602 + j * 12) + " Q" + (55 + j * 12) + " " + (786 + j * 5) + " 266 779", null, "#e2b26d", 1.6);
        local(c, 54 + j * 28, 661 + 32 * j - 2.3 * j * j, -0.4 + j * 0.14, 1, () => path(c, "M0 0Q-27 -31 2 -51Q27 -20 0 0", line(c, 0, -48, 4, 0, panes[i][3], d.ink), g, 2));
      }
      for (let j = 0; j < 19; j++) disc(c, 19, 306 + j * 18, j % 4 ? 2.5 : 5, ivory);
      for (let j = 0; j < 3; j++) relic(c, i, 65 + j * 57, 703 + j * 26, j * 1.25 - 0.4, 1.07 - j * 0.22, 0);
      path(c, "M21 822L35 855L22 888L10 855ZM21 927L72 980L140 1007L21 1007Z", g);
      star(c, 59, 967, 22, g);
      c.restore();
    }
    for (let k = 0; k < 3; k++) {
      c.beginPath();
      c.roundRect(8 + 7 * k, 8 + 7 * k, 704 - k * 14, 1024 - 14 * k, 23);
      paint(c, null, g, k === 0 ? 6 : 1.7);
    }
    local(c, 360, 774, 0, 1, () => {
      path(c, "M-89 0Q-18 -14 0 -45Q18 -14 89 0Q19 5 0 31Q-19 5 -89 0Z", d.ink, g, 3);
      star(c, 0, -4, 34, g);
    });
    local(c, 100, 104, 0, 1, () => {
      for (let j = 0; j < 8; j++) {
        c.rotate(pi / 4);
        disc(c, 0, -55, 26, d.ink, g, 3);
      }
      disc(c, 0, 0, 66, d.ink, g, 4);
      disc(c, 0, 0, 59, null, g, 1.6);
      label(c, "LR", 0, 17, 56, ivory, "Cinzel", -3);
      star(c, 0, 48, 13, g);
    });
    label(c, d.title, 360, 884, 86, line(c, 0, 802, 0, 887, "#fff", "#fff6d7", panes[i][3]), "Noto Serif TC", 12);
    label(c, d.latin, 360, 928, 23, ivory, "Cinzel", 6);
    label(c, "II \u2022 0" + (i + 1), 136, 979, 22, g);
    label(c, d.score, 360, 983, 39, ivory, "Barlow Condensed", 3);
    label(c, d.serial, 576, 979, 23, g);
  }
  function city(c, i) {
    const { color: a, alt: b, ink: d } = cards[i], rand = random(70 + i);
    rect(c, 0, 0, W, H, line(c, 0, 0, 0, 920, d, b, a, d, "#090918"));
    const x = [525, 360, 207][i], y = 276;
    disc(c, x, y, 212, line(c, 0, 71, 0, 482, "#ffffcd", a, b));
    for (let j = 0; j < 16; j++) rect(c, 0, 216 + j * 16, 720, 2 + j * 0.55, d + "99");
    for (let k = 0; k < 3; k++) {
      for (let u = -20; u < 730; ) {
        let w = 16 + rand() * 78, top = 445 + k * 131 - rand() * 255;
        rect(c, u, top, w, 670, k ? d : d + "a6");
        rect(c, u, top, w, 3, a);
        if (rand() < 0.4) {
          rect(c, u + 5, top - 68, 2, 70, d);
          disc(c, u + 6, top - 69, 4, "white");
        }
        for (let j = 5; j < w - 6; j += 9) for (let v = top + 11; v < 739; v += 12) if (rand() < 0.45) rect(c, u + j, v, 5, 6, rand() < 0.28 ? "#ffefab" : a + "aa");
        u += w + 3;
      }
    }
    for (let j = 0; j < 36; j++) {
      let x2 = rand() * 760, y2 = rand() * 640;
      local(c, x2, y2, -0.88, 1, () => rect(c, 0, 0, 60 + rand() * 390, 2 + rand() * 4, line(c, 0, 0, 209, 0, a + "00", a, "#fff9")));
    }
    dust(c, 240, 834, "#fffadd");
  }
  function gig(c, i) {
    const { color: a, alt: b, title, score, serial, latin } = cards[i], white = "#fffdf2", black = "#0b0a15";
    const ink = line(c, 10, 30, 560, 870, white, a, b, white, a);
    rect(c, 0, 570, 720, 462, line(c, 0, 570, 0, 877, "#0b0a1500", black));
    path(c, "M0 799L720 666V1040H0Z", line(c, 0, 714, 0, 1040, black, a + "20", black));
    for (let side of [0, 1]) {
      c.save();
      c.translate(side * 720, side * 1040);
      if (side) c.rotate(pi);
      path(c, "M5 277V27Q5 6 26 6H488L446 31H206L158 68H35V242Z", a);
      path(c, "M18 216L18 52H191L227 18H670L701 49V484L684 515V741", null, white, 3);
      for (let j = 0; j < 11; j++) path(c, "M" + (440 + j * 18) + " 32l14 -15h12l-14 15Z", j < 5 ? a : white);
      for (let j = 0; j < 54; j++) rect(c, 9, 292 + 7 * j, j % 3 ? 9 : 17, j % 5 ? 2 : 4, white);
      c.restore();
    }
    path(c, "M19 26H207L153 147H19Z", black, a, 4);
    path(c, "M15 151H146L133 172H15Z", a);
    label(c, "LR", 98, 120, 96, white, "Barlow Condensed", -2);
    local(c, 665, 128, pi / 2, 1, () => {
      rect(c, -63, -22, 175, 45, black);
      disc(c, -38, 0, 8, a);
      label(c, "ON AIR", 33, 10, 30, white, "Barlow Condensed", 4);
    });
    local(c, 360, 809, -0.086, 1, () => {
      for (let j = 0; j < 4; j++) rect(c, -342, -81 + j * 6, 684, j === 0 ? 6 : 1, j % 2 ? white : a);
      for (let j = 0; j < 13; j++) path(c, "M" + (181 + j * 12) + " -92l6 -15h7l-6 15Z", j % 2 ? b : a);
      label(c, latin, 0, 20, latin.length > 10 ? 93 : 110, b, "Barlow Condensed", 3);
      label(c, latin, -5, 14, latin.length > 10 ? 93 : 110, white, "Barlow Condensed", 3);
      rect(c, -316, 38, 608, 3, a);
      rect(c, -313, 49, 302, 74, a);
      label(c, title, -162, 108, 59, black, "Noto Serif TC", 6);
      label(c, "LIVE TOUR", 140, 105, 50, white, "Barlow Condensed", 5);
    });
    path(c, "M46 950H658L606 1000H46Z", black);
    label(c, "III \u2014 0" + (i + 1), 129, 989, 31, white, "Barlow Condensed", 2);
    label(c, score, 361, 990, 38, white, "Barlow Condensed", 2);
    label(c, serial, 551, 989, 31, a, "Barlow Condensed", 2);
  }
  function newArt(bg, fg, body, img, i, book2) {
    const glass = book2 === 1;
    (glass ? rosette : city)(bg, i);
    const h = (glass ? [1038, 1140, 956] : [1145, 980, 1070])[i], w = h * 2 / 3;
    body.shadowColor = cards[i].color;
    body.shadowBlur = 18;
    drawPortrait(body, img, (glass ? [322, 370, 365] : [350, 356, 362])[i] - w / 2, (glass ? [86, 98, 85] : [44, 87, 52])[i], w, h);
    (glass ? cathedral : gig)(fg, i);
  }
  function newMotion(c, i, t, book2) {
    const d = cards[i];
    if (book2 === 1) {
      for (let j = 0; j < 22; j++) {
        const x = (j * 147 + 23) % 725, y = (j * 237 + 1360 - t * 17 % 810) % 810;
        if (x > 186 && x < 528 && y < 500) continue;
        star(c, x, y, 9 + 7 * cos(j + t * 2), "#fffdd9", t * 0.28);
        halo(c, x, y, 23, d.color + "62");
      }
      if (i === 1) {
        for (let j = 0; j < 19; j++) {
          const x = 22 + j * 237 % 680 + 29 * sin(t + j), y = (j * 141 + t * 64) % 770;
          if (x > 190 && x < 544 && y < 503) continue;
          local(c, x, y, j + t, 0.53 + 0.3 * cos(j + t), () => path(c, "M0 0Q-38 -27 -5 -35Q14 -42 23 -28Q24 -7 0 0", line(c, 0, 0, 22, -29, "#710020", "#ff5071"), "#ffb896", 1.2));
        }
      } else for (let j = 0; j < 5; j++) {
        const x = (j % 2 ? 606 : 97) + 47 * sin(t * 0.8 + j * 2), y = i === 0 ? 260 + j * 88 + 41 * cos(t + j) : 110 + (j * 166 + t * 38) % 603;
        relic(c, i, x, y, 0.8 * sin(j + t), 0.48 + j * 0.116, t * 5.6 + j);
      }
    } else {
      const a = d.color;
      local(c, 360, 697, -0.086, 1, () => {
        for (let j = -38; j <= 38; j++) {
          const h = (15 + 32 * (0.5 + 0.5 * cos(j * 0.49 + t * 3)) * (1 + sin(t * 6 + j))) * (0.33 + Math.abs(j / 38));
          rect(c, j * 9, 16 - h, 6, h, line(c, 0, 16, 0, 16 - h, a, "#fffdd6"));
        }
      });
      for (let j = 0; j < 24; j++) {
        const x = (j * 316 + 103 * t) % 920 - 60, y = (139 * j + 810 - t * 139 % 810) % 810;
        if (x > 128 && x < 599 && y < 510) continue;
        local(c, x, y, -0.93, 1, () => rect(c, 0, 0, 45, 3, line(c, 0, 0, 45, 0, a + "00", a, "#fff")));
      }
    }
  }
  function surroundExtra(c, i, t, p, s, x, y, rand) {
    const a = cards[i].color;
    if (book === 1) {
      for (let j = 0; j < 26; j++) {
        const side = j % 2 ? 1 : -1, r = 0.63 + rand() * 1.21;
        const u = x + side * (r * s + sin(t * 0.81 + j) * 31), v = y + (j * 316 + t * (16 + rand() * 17)) % (s * 2.4) - s * 1.2;
        const size = (0.14 + rand() * 0.38) * s / 312;
        c.globalAlpha = p * (0.17 + rand() * 0.49);
        if (i === 1) {
          local(c, u, v, j + 0.65 * t, size, () => {
            c.scale(0.65 + 0.35 * cos(j + t * 2), 1);
            path(c, "M0 0Q-38 -27 -5 -35Q14 -42 23 -28Q24 -7 0 0", line(c, 0, 0, 22, -29, "#710020", "#ff5071"), "#ffb896", 1.2);
          });
        } else relic(c, i, u, v, j + 0.55 * sin(t * 0.6 + j), size, t * 4 + j);
      }
    } else {
      for (let j = -32; j <= 32; j++) {
        const h = s * 0.29 * (1 + 0.6 * sin(t * 3 + 0.5 * j) + 0.5 * cos(t * 7 + j * 26));
        c.globalAlpha = p * 0.29;
        rect(c, x + j * width / 63, y - h / 2, width / 90, h, line(c, 0, y - h / 2, 0, y + h / 2, a + "00", a, a + "00"));
      }
      for (let j = 0; j < 18; j++) {
        const u = (j * 183 + t * 201) % (width + 460) - 230;
        local(c, u, height * rand(), -0.92, 1, () => rect(c, 0, 0, 288, 3 + rand() * 5, line(c, 0, 0, 288, 0, a + "00", a, "#fff")));
      }
    }
  }
  function editionStamp(c) {
    if (book === 1) {
      local(c, 360, 523, 0, 1, () => {
        for (let j = 0; j < 16; j++) {
          c.rotate(pi / 8);
          path(c, "M0 -118Q-55 -189 0 -244Q55 -189 0 -118Z", "#060606", "#fafafa", 3);
          path(c, "M0 -135Q-32 -181 0 -223Q32 -181 0 -135Z", null, "#adadad", 2);
          star(c, 0, -183, 24, "#fff");
        }
        disc(c, 0, 0, 117, null, "#fff", 3);
      });
    } else if (book === 2) {
      rect(c, 0, 269, 720, 544, "#000");
      local(c, 360, 523, -0.15, 1, () => {
        for (let j = -24; j <= 24; j++) {
          const n = 70 + 56 * sin(j * 0.6) + 57 * cos(j * 0.23);
          rect(c, j * 14 - 4, -n, 8, n * 2, "#bbb");
        }
        for (let s of [-1, 1]) {
          c.save();
          c.scale(s, 1);
          for (let j = 0; j < 3; j++) path(c, "M" + (102 + j * 9) + " -175h66l73 76h106", null, "#fff", 2);
          for (let j = 0; j < 9; j++) path(c, "M" + (210 + j * 16) + " 148l12 -18h9l-12 18Z", "#fff");
          c.restore();
        }
        disc(c, 0, 0, 137, "#000", "#fff", 4);
        disc(c, 0, 0, 121, null, "#fff", 1.5);
      });
    }
  }
  const grades = [
    { id: "N", min: 0, foil: "\u9727\u9762\u5370\u5237", en: "MATTE", cap: 999, color: "#dfd4bb", speed: 2.05 },
    { id: "R", min: 60, foil: "\u91D1\u5C6C\u53CD\u5149", en: "METALLIC", cap: 199, color: "#dce3e5", speed: 1.82 },
    { id: "SR", min: 75, foil: "\u9280\u7B94", en: "SILVER FOIL", cap: 99, color: "#b6dfff", speed: 1.55 },
    { id: "SSR", min: 85, foil: "\u8679\u5F69\u788E\u7B94", en: "HOLO SHARDS", cap: 50, color: "#edbcff", speed: 1.31 },
    { id: "UR", min: 95, foil: "\u91D1\u7B94\u5149\u8ECC", en: "GOLD RAILS", cap: 20, color: "#ffd27a", speed: 1.12 },
    { id: "LR", min: 98, foil: "\u7A1C\u93E1\u661F\u8292", en: "LEGENDARY RARE", cap: 5, color: "#fff2c9", speed: 1 }
  ];
  let tier = 0;
  function stock(c, i) {
    const d = cards[i], pale = ["#d0e9e5", "#ffdbc1", "#e1deed"][i];
    const rng = random(765 + i);
    rect(c, 0, 0, W, H, pale);
    const x = 360, y = 370;
    disc(c, x, y, 292, "#fffae997");
    c.save();
    c.strokeStyle = d.ink;
    c.globalAlpha = 0.32;
    if (i === 0) {
      for (let j = 0; j < 24; j++) {
        c.beginPath();
        for (let u = 0; u <= 720; u += 4) c.lineTo(u, 301 + 28 * sin(u * 0.016 + j * 0.3) + j * 18);
        paint(c, null, d.ink, 2.3);
      }
      jelly(c, 566, 275, 0.75, 0.28);
      jelly(c, 123, 395, 0.67, -0.31);
    } else if (i === 1) {
      for (let j = 0; j < 26; j++) sakura(c, rng() * 720, rng() * 740, 0.68 + rng() * 1.6, rng() * 6, 1);
    } else {
      for (let j = 0; j < 7; j++) {
        c.beginPath();
        c.ellipse(360, 399, 350, 129, 0.6 * j, 0, tau);
        paint(c, null, d.ink, 2);
      }
      dust(c, 123, 2, d.ink);
    }
    c.restore();
    for (let u = 0; u < 720; u += 9) for (let v = 0; v < 760; v += 9) disc(c, u, v, 0.36 + 0.93 * (v / 760), d.ink + "51");
  }
  function portraitPlate(c, i, img) {
    const d = cards[i], zoom = [1120, 1060, 940][i];
    const h = zoom * (tier <= 1 ? 0.92 : 1), w = h * 2 / 3;
    const cx = 358;
    const y = tier === 0 ? 118 : tier === 1 ? 85 : 67;
    c.save();
    if (tier === 0) c.filter = "saturate(74%) contrast(96%)";
    if (tier >= 2) {
      c.shadowColor = d.color;
      c.shadowBlur = 15;
    }
    drawPortrait(c, img, cx - w / 2, y, w, h);
    c.restore();
  }
  function matte(c, i) {
    const d = cards[i], ink = d.ink, paper = "#f4eedc", code = "0" + (1 + i), rng = random(64);
    const window2 = "M45 731V381A315 295 0 0 1 675 381V731Z";
    const outer = new Path2D(window2);
    outer.rect(0, 0, W, H);
    c.fillStyle = paper;
    c.fill(outer, "evenodd");
    path(c, window2, null, ink, 4);
    c.beginPath();
    c.roundRect(20, 20, 680, 1e3, 18);
    paint(c, null, ink, 2);
    label(c, "VOICE  ARCHIVE", 360, 62, 21, ink, "Cinzel", 6);
    label(c, "NO. " + code, 612, 70, 23, ink, "Barlow Condensed", 3);
    disc(c, 96, 99, 57, paper, ink, 3);
    disc(c, 96, 99, 48, ink);
    label(c, "N", 96, 119, 58, paper, "Cinzel");
    label(c, d.title, 55, 829, 70, ink, "Noto Serif TC", 5, "left");
    label(c, d.latin, 57, 873, 22, ink, "Cinzel", 3, "left");
    rect(c, 478, 765, 2, 118, ink);
    label(c, Archive.cardText("print.points", "SCORE"), 577, 793, 19, ink, "Cinzel", 4);
    label(c, d.score, 577, 869, 66, ink, "Barlow Condensed", 1);
    c.save();
    c.setLineDash([9, 8]);
    path(c, "M22 914H698", null, ink, 2);
    c.restore();
    label(c, Archive.cardText("print.key", "KEY") + "  " + cards[i].key + "    /    " + grades[tier].en, 55, 978, 29, ink, "Noto Serif TC", 1, "left");
    label(c, d.serial, 656, 978, 32, ink, "Barlow Condensed", 2, "right");
    for (let j = 0; j < 35e3; j++) rect(c, rng() * W, rng() * H, 1 + rng() * 2, 1 + rng() * 2, rng() < 0.5 ? "#33210b15" : "#fffcee21");
  }
  function recordSleeve(c, i) {
    const d = cards[i], m = silver(c);
    path(c, "M0 766L720 654V1040H0Z", line(c, 0, 600, 300, H, d.ink, "#10161d", d.ink), m, 4);
    for (let k = 0; k < 8; k++) path(c, "M0 " + (743 + k * 3) + "l720 -112", null, k % 3 ? d.color + "b0" : m, 1);
    for (let w of [12, 23]) {
      c.beginPath();
      c.roundRect(w, w, 720 - 2 * w, 1040 - 2 * w, 24);
      paint(c, null, m, w === 12 ? 6 : 1.6);
    }
    path(c, "M23 24H190L140 152H23Z", m);
    label(c, "R", 94, 118, 84, d.ink, "Barlow Condensed");
    local(c, 360, 807, -0.118, 1, () => {
      label(c, d.title, -288, 49, d.title.length > 4 ? 73 : 81, m, "Noto Serif TC", 4, "left");
      label(c, d.latin, -285, 95, 23, "#fff", "Cinzel", 4, "left");
      disc(c, 209, 35, 82, "#12121a", m, 4);
      disc(c, 209, 35, 74, null, m, 1.5);
      label(c, d.score, 209, 55, 52, "#fff", "Barlow Condensed", 2);
    });
    path(c, "M65 945H655", null, m, 2);
    label(c, "SIDE  " + String.fromCharCode(65 + i), 68, 991, 23, m, "Cinzel", 5, "left");
    label(c, d.serial, 650, 991, 32, m, "Barlow Condensed", 2, "right");
  }
  function silver(c) {
    return line(c, 0, 80, 665, 1024, "#fff", "#90a2b8", "#fff", "#bac9d5", "#f8feff", "#8094a6", "#fff");
  }
  function vinyl(c, i) {
    const d = cards[i];
    rect(c, 0, 0, W, H, line(c, 80, 0, 0, 830, d.color, d.ink, "#121520"));
    local(c, 386, 365, 0.21, 1, () => {
      const g = stops(c.createConicGradient(0, 0, 0), ["#151720", "#606c7d", "#21252b", "#050911", "#333842", "#0c1117", "#808694", "#151720"]);
      disc(c, 0, 0, 319, g, "#c5c6cd", 2);
      for (let r = 132; r <= 316; r += 4) disc(c, 0, 0, r, null, r % 16 ? "#d5d6e240" : "#010313aa", 1.6);
      disc(c, 0, 0, 129, d.color);
    });
    for (let j = 0; j < 40; j++) rect(c, 0, 602 + j * 4, 720, 1, "#ffffff44");
  }
  function alloy(c) {
    if (tier === 4) return gold(c);
    if (tier === 2) return silver(c);
    return line(c, 5, 0, W, H, "#bcffed", "#fff", "#a9b3ff", "#fff4c9", "#b7fff4", "#edb5ff", "#fff", "#92d1ff");
  }
  function upperFrame(c, i) {
    const d = cards[i], m = alloy(c), g = grades[tier], dark = d.ink;
    rect(c, 0, 551, W, 489, line(c, 0, 551, 0, 920, dark + "00", dark + "6e", dark, "#080b14"));
    if (tier === 4) cabinet(c, 1);
    for (let side = 0; side < 2; side++) {
      c.save();
      c.translate(side * 720, 0);
      c.scale(1 - side * 2, 1);
      if (tier === 2) {
        path(c, "M11 1027V13H219L123 35L33 142V593Q62 742 351 783L278 790Q78 775 33 730V1005L199 1026Z", m);
        for (let j = 0; j < 13; j++) path(c, "M25 " + (512 + j * 15) + "Q65 772 336 788", null, j % 4 ? d.color + "aa" : m, 2);
        for (let j = 0; j < 3; j++) path(c, "M54 " + (970 - j * 20) + "L97 999H73Z", m);
      } else if (tier === 3) {
        const rand = random(101 + i);
        path(c, "M9 1018V48L43 11H360M12 648L193 759L357 785M14 968L66 1027H360", null, m, 5);
        for (let j = 0; j < 26; j++) {
          const x = 12 + j % 13 * 23, y = 589 + 176 * Math.sqrt(x / 311) + rand() * 10, w2 = 14 + rand() * 48;
          const film = ["#c0eaff", "#ffe98b", "#ffb7ed", "#b0f1ff", "#d2baff"][(j + i) % 5];
          local(c, x, y, rand() - 0.42, w2 / 55, () => {
            path(c, "M0 -54L25 0L3 37L-22 -9Z", line(c, -17, -34, 19, 31, "#ffffff", film, "#836ac5", "#fcfaff"), "#f5ffff", 1);
            path(c, "M0 -54L4 15L25 0Z", dark + "9a");
            path(c, "M4 15L25 0L3 37Z", d.color + "a7");
          });
        }
        for (let j = 0; j < 9; j++) path(c, "M" + (10 + j * 13) + " 36l17 -16h11l-17 16Z", m);
      } else {
        path(c, "M19 487Q53 757 360 780M22 539Q91 779 360 791", null, m, 4);
        for (let j = 0; j < 16; j++) {
          const a = j / 16;
          local(c, 49 + 241 * a * a, 583 + 193 * (1 - (1 - a) ** 2), a * 0.64 - 0.7, 1, () => {
            path(c, "M0 0Q-12 -41 19 -56Q29 -21 0 0", line(c, 2, -41, 16, -15, "#bd7c29", "#fff5ac", "#e5a83c", "#ffe6a1"), "#6f3b18", 1);
            path(c, "M0 0L15 -41", null, "#884718", 1.6);
          });
        }
      }
      c.restore();
    }
    rect(c, 54, 32, 620, 2, m);
    const w = tier === 3 ? 89 : 74;
    local(c, 107, 103, 0, 1, () => {
      c.beginPath();
      c.roundRect(-w, -54, w * 2, 108, 12);
      paint(c, "#101322", m, 4);
      label(c, g.id, 0, 25, tier === 3 ? 66 : 73, g.color, "Barlow Condensed", 2);
    });
    for (let j = 0; j < tier; j++) star(c, 360 + 29 * (j - (tier - 1) / 2), 784, 14, m);
    label(c, d.title, 360, 882, 81, m, "Noto Serif TC", 9);
    label(c, d.latin, 360, 926, 23, "#fff", "Cinzel", 5);
    rect(c, 99, 946, 522, 1.6, m);
    label(c, "VOL. 01", 161, 991, 22, m, "Cinzel", 1);
    label(c, d.score, 360, 991, 41, "#fff", "Barlow Condensed", 2);
    label(c, d.serial, 553, 991, 29, m, "Barlow Condensed", 2);
  }
  function gradeArt(bg, fg, body, img, i, book2) {
    if (book2 === 1) return windowCard(bg, body, fg, img, i);
    if (book2 === 2) return tourCard(bg, body, fg, img, i);
    if (tier === 0) {
      stock(bg, i);
      matte(fg, i);
    } else if (tier === 1) {
      vinyl(bg, i);
      recordSleeve(fg, i);
    } else {
      [ocean, hana, astral][i](bg);
      if (tier === 4) {
        metal(bg, 321, 360, 387, 144);
        metal(bg, 259, 360, 387, 96);
      }
      upperFrame(fg, i);
    }
    portraitPlate(body, i, img);
  }
  function gradeMotion(c, i, t, book2) {
    seriesMotion(c, i, t, book2);
    if (tier < 2) return;
    const d = cards[i];
    for (let j = 0; j < (book2 ? 3 : 6) * tier; j++) {
      const x = 46 + j * 913 % 632, y = 73 + (j * 253 + t * 18) % 659;
      if (x > 175 && x < 545 && y < 547) continue;
      const r = (5 + 5 * cos(j + t * 1.93)) * (tier === 2 ? 0.65 : 1.2);
      if (tier === 3) local(c, x, y, j + t * 0.42, r / 8, () => path(c, "M-9 0L7 -6L3 9Z", j % 2 ? "#b2fcffcf" : "#ffd6fedd"));
      else star(c, x, y, r, tier === 4 ? "#ffda82" : "#ebfcff", t * 0.2);
    }
    if (!book2 && tier === 4) for (let n = 0; n < 2; n++) {
      const a = t * 0.65 + pi * n;
      for (let k = 0; k < 28; k++) {
        const v = a - k * 0.019, x = 360 + 320 * cos(v), y = 405 + 328 * sin(v);
        if (x > 209 && x < 511 && y < 480) continue;
        disc(c, x, y, 3 - k * 0.1, "#ffdf8e");
        if (!k) halo(c, x, y, 46, "#ffde80c3");
      }
    }
  }
  function material(c, i) {
    const d = cards[i];
    if (tier === 0) return "#ebddbc";
    if (tier === 1) return line(c, 0, 0, W, H, "#dab491", "#fff0cd", "#b18367", "#ffe6c0", "#d89a70", "#ffecca");
    return alloy(c);
  }
  function windowPath(inset) {
    const a = inset, b = W - inset;
    return "M" + a + " 603V385Q" + a + " 172 360 " + (inset - 24) + "Q" + b + " 172 " + b + " 385V603Q" + b + " 701 360 744Q" + a + " 701 " + a + " 603Z";
  }
  function archFrame(c, i) {
    const d = cards[i], col = panes[i], m = material(c, i), lead = "#14111a", ivory = "#fff3d9";
    const plate = tier === 0 ? d.ink : tier === 1 ? line(c, 0, 0, 0, H, "#302827", d.ink, "#281e1f", "#100c0c") : line(c, 0, 0, 0, H, col[0], lead, d.ink, "#0a0b15");
    const cut = windowPath([66, 81, 60, 54, 52][tier]), mask = new Path2D(cut);
    mask.rect(0, 0, W, H);
    c.fillStyle = plate;
    c.fill(mask, "evenodd");
    path(c, cut, null, lead, 18);
    path(c, cut, null, m, 7);
    if (tier === 1) {
      path(c, windowPath(67), null, m, 4);
      for (let a of [-1, 1]) for (let k = 0; k < 4; k++) {
        const x = 360 + a * (111 + k * 29), y = 64 + k * 26;
        path(c, "M" + x + " " + y + "v" + (152 - k * 12), null, m, 2);
        star(c, x, y + 152 - k * 12, k % 2 ? 9 : 16, ivory);
      }
    }
    for (let k of [13, 23]) {
      c.beginPath();
      c.roundRect(k, k, W - k * 2, H - k * 2, 20);
      paint(c, null, m, k === 13 ? 4 : 1.6);
    }
    for (let side = 0; side < 2; side++) {
      c.save();
      c.translate(side * W, 0);
      c.scale(1 - 2 * side, 1);
      path(c, "M28 342Q40 145 277 35Q105 44 29 186ZM30 767L30 622Q57 714 212 757Z", col[1], m, 2);
      for (let k = 0; k < 5; k++) {
        let x = 58 + k * 25;
        path(c, "M" + x + " 46V" + (116 - k * 14) + "L" + (x + 19) + " " + (98 - k * 13) + "V46Z", k % 2 ? col[2] : col[0], m, 2);
      }
      for (let k = 0; k < 6; k++) {
        let y = 344 + k * 51;
        path(c, "M44 " + y + " l14 23 -14 23 -14 -23Z", col[1 + (i + k) % 3], m, 2);
      }
      path(c, "M30 615V315Q32 161 264 47M40 641Q70 722 314 751M40 779H243Q287 779 303 809", null, m, 3);
      if (tier >= 1) {
        path(c, "M81 608L81 357Q95 175 320 81M26 993Q74 929 120 998Q151 968 228 995", null, m, 2);
        for (let j = 0; j < 10; j++) disc(c, 47 + 17 * j, 739 + 7 * sin(j * 0.72), 3, m);
      }
      if (tier >= 2) {
        for (let j = 0; j < 6; j++) {
          const x = 83 + 35 * j, y = 685 + 49 * sin(j * 0.31);
          local(c, x, y, 0.37 * j, 0.78, () => path(c, "M0 0Q-32 -26 0 -65Q33 -24 0 0", col[j % 3 + 1], m, 3));
        }
        for (let k = 0; k < 6; k++) star(c, 71 + k * 27, 186 - k * 23, 8 + k % 2 * 6, ivory);
      }
      if (tier === 3) {
        for (let j = 0; j < 5; j++) {
          const x = 64 + 41 * j, y = 659 + 51 * sin(j * 0.35);
          local(c, x, y, 0.22 * j, 1, () => {
            const hue = ["#fc92dc", "#a2ffe8", "#aeceff", "#fff9cc", "#c0afff"][j];
            path(c, "M0 -38L17 0L0 33L-17 0Z", line(c, -12, -18, 18, 12, hue, "#fff", col[2]), "#fff", 2);
            path(c, "M0 -38L0 7L-17 0Z", col[0] + "a8");
          });
        }
      }
      if (tier === 4) {
        for (let j = 0; j < 4; j++) path(c, "M" + (74 + j * 7) + " 614Q" + (100 + j * 11) + " 687 258 721Q314 731 298 764", null, m, 3);
        for (let j = 0; j < 3; j++) relic(c, i, 102 + j * 62, 665 + j * 29, j * 0.57 - 0.46, 1.15 - j * 0.23, 0);
      } else relic(c, i, 110, 697, -0.19, 0.88, 0);
      path(c, "M30 913L60 954L30 1002ZM82 1013L150 994L244 1013Z", col[1], m, 2);
      c.restore();
    }
    local(c, 360, 746, 0, 1, () => {
      const r = d.grade.length === 3 ? 91 : 75;
      c.save();
      c.scale(r / 75, 1);
      path(c, "M-112 0L-71 -21L-46 -50L0 -72L46 -50L71 -21L112 0L71 21L46 50L0 72L-46 50L-71 21Z", lead, m, 5);
      path(c, "M-88 0L-42 -42L0 -59L42 -42L88 0L42 42L0 59L-42 42Z", d.ink, m, 2);
      c.restore();
      label(c, d.grade, 0, 18, d.grade.length === 3 ? 43 : 53, ivory, "Cinzel", 0);
    });
    label(c, d.title, 360, 891, 77, tier === 0 ? ivory : m, "Noto Serif TC", 11);
    label(c, d.latin, 360, 935, 22, ivory, "Cinzel", 6);
    label(c, "II   /   0" + (i + 1), 159, 980, 23, ivory, "Cinzel", 1);
    label(c, d.score, 360, 991, 49, ivory, "Barlow Condensed", 1);
    label(c, d.serial, 556, 980, 23, ivory, "Cinzel", 1);
    for (let s of [-1, 1]) star(c, 360 + 113 * s, 974, 13, m);
  }
  function windowCard(bg, body, fg, img, i) {
    const d = cards[i], col = panes[i];
    if (tier < 2) {
      rect(bg, 0, 0, W, H, col[0]);
      local(bg, 360, 369, 0, 1, () => {
        for (let j = 0; j < 24; j++) {
          bg.rotate(pi / 12);
          path(bg, "M0 0L-49 -404L49 -404Z", j % 2 ? col[1] : col[2], col[0], 6);
          path(bg, "M0 -158Q-63 -234 0 -298Q63 -234 0 -158", col[3], col[0], 6);
          disc(bg, 0, -231, 12, col[4]);
        }
        for (let r of [143, 154, 303, 315]) disc(bg, 0, 0, r, null, col[4], 4);
        disc(bg, 0, 0, 139, col[3]);
      });
      if (!tier) rect(bg, 0, 0, W, H, "#34201442");
    } else {
      rosette(bg, i);
      halo(bg, 365, 188, 273, col[3] + "82");
    }
    const h = [926, 1025, 894][i] * (1 + tier * 0.019);
    body.save();
    if (tier === 0) body.filter = "saturate(80%)";
    if (tier >= 2) {
      body.shadowColor = col[4];
      body.shadowBlur = 13;
    }
    drawPortrait(body, img, [318, 367, 356][i] - h / 3, 143 - tier * 6, h * 2 / 3, h);
    body.restore();
    archFrame(fg, i);
  }
  function tourInk(c, i) {
    const a = cards[i].color;
    if (tier === 4) return gold(c);
    if (tier === 2) return line(c, 0, 0, 699, 922, "#bcc6da", "#fff", "#8ea4be", "#faffff", "#d8e0f3");
    if (tier === 3) return line(c, 40, 75, 680, 910, a, "#b4f7ff", "#ffe0ff", "#beb8ff", a, "#f6ffc9");
    if (tier >= 1) return line(c, 12, 184, 643, 849, a, tier === 1 ? "#fbf5ed" : "#fff", a, tier === 1 ? a : "#dee8ff", a);
    return a;
  }
  function barcode(c, x, y, w, h, ink, i) {
    const r = random(37 + i);
    for (let u = 0; u < w; ) {
      let b = 1 + Math.floor(r() * 6);
      rect(c, x + u, y, b, h, ink);
      u += b + 1 + Math.floor(r() * 5);
    }
  }
  function tourHeading(c, i) {
    const d = cards[i], black = "#0d0c12", a = d.color;
    const text = d.latin.replace(" ", "\u2009");
    c.save();
    c.font = 'italic 800 163px "Barlow Condensed"';
    c.letterSpacing = "-2px";
    const len = c.measureText(text).width;
    c.translate(355, 181);
    c.scale(616 / len, 1);
    c.textAlign = "center";
    c.lineWidth = 2.6;
    for (let k = 3; k > 0; k--) {
      c.strokeStyle = black + "78";
      c.strokeText(text, -2 * k, k * 20);
    }
    c.fillStyle = black;
    c.fillText(text, 0, 0);
    c.restore();
    rect(c, 0, 0, W, 50, black);
    label(c, "ELITESAND   /   LIVE", 32, 35, 29, "#fff", "Barlow Condensed", 4, "left");
    label(c, "SET  0" + (i + 1), 685, 35, 29, a, "Barlow Condensed", 4, "right");
  }
  function tourCard(bg, body, fg, img, i) {
    const d = cards[i], black = "#0b0b12", a = d.color, m = tourInk(fg, i), white = "#fffdf5";
    const rand = random(43 + i);
    if (tier === 0) {
      rect(bg, 0, 0, W, H, a);
      for (let y = 160; y < 790; y += 11) for (let x2 = 0; x2 < 732; x2 += 11) disc(bg, x2 + y % 2 * 5, y, Math.max(0.15, 4 * (y - 160) / 540), black + "80");
      for (let j = 0; j < 5; j++) path(bg, "M0 " + (522 + j * 56) + "l720 -335v29L0 " + (553 + j * 56) + "Z", black);
    } else {
      city(bg, i);
      if (tier === 1) rect(bg, 0, 0, W, H, "#10101e5c");
      if (tier === 3) for (let k = 0; k < 33; k++) {
        const x2 = rand() * 750, y = rand() * 540 + 241;
        local(bg, x2, y, -0.63, 1, () => rect(bg, -17, 0, 135, rand() * 18, line(bg, 0, 0, 124, 0, "#ffed96b5", "#f6a4ffb6", "#4bfffba1")));
      }
      for (let j = 0; j < 7 + tier * 3; j++) local(bg, rand() * W, 270 + rand() * 500, -0.61, 1, () => rect(bg, 0, 0, 360, 3 + rand() * 11, j % 2 ? a : "#fff"));
      if (tier === 4) for (let j = 0; j < 13; j++) path(bg, "M360 650L" + (80 * j - 212) + " 0L" + (80 * j - 174) + " 0Z", "#fcdb7794");
    }
    path(bg, "M0 0H720V195L0 284Z", tourInk(bg, i));
    tourHeading(bg, i);
    const h = [1095, 945, 1050][i] * (1 + tier * 0.02), x = [375, 340, 369][i] - h / 3;
    body.save();
    body.shadowOffsetX = -11;
    body.shadowOffsetY = 7;
    body.shadowColor = tier ? d.color : black;
    body.shadowBlur = tier * 3;
    if (tier === 0) body.filter = "saturate(78%) contrast(105%)";
    drawPortrait(body, img, x, 181 - tier * 6, h * 2 / 3, h);
    body.restore();
    local(fg, 674, 432, pi / 2, 1, () => {
      rect(fg, -131, -24, 291, 46, black);
      for (let j = 0; j < 6; j++) rect(fg, -118 + 11 * j, -13, 5, 23, a);
      label(fg, "LIVE   /   0" + (i + 1), 52, 11, 29, white, "Barlow Condensed", 5);
    });
    if (tier >= 2) {
      for (let j = 0; j < 4; j++) path(fg, "M" + j * 15 + " 411l22 -27v126l-22 28Z", j % 2 ? black : m);
      for (let j = 0; j < 4; j++) path(fg, "M" + (503 + j * 45) + " 661l35 -52h22l-35 52Z", m);
    }
    if (tier === 3) for (let j = 0; j < 20; j++) {
      let x2 = rand() * 720, y = 725 - x2 * 0.18 - rand() * 24;
      local(fg, x2, y, -0.8, 1, () => rect(fg, 0, 0, rand() * 85, rand() * 10 + 3, ["#9efff6", "#fff6a6", "#efb9ff"][j % 3]));
    }
    if (tier === 4) {
      for (let j = 0; j < 6; j++) star(fg, 40 + rand() * 645, 620 + rand() * 56, 20 + rand() * 23, m);
      for (let x2 of [10, 699]) rect(fg, x2, 51, 10, 880, m);
    }
    path(fg, "M0 765L720 642V1040H0Z", black);
    local(fg, 360, 785, -0.16, 1, () => {
      rect(fg, -406, -79, 812, 8, m);
      rect(fg, -406, -61, 812, 125, m);
      for (let j = 0; j < 11; j++) path(fg, "M" + (70 + j * 23) + " -89l16 -26h15l-16 26Z", j % 2 ? black : m);
      path(fg, "M-342 -61H-155L-212 64H-342Z", black);
      label(fg, d.grade, -260, 33, d.grade === "SSR" ? 68 : 90, white, "Barlow Condensed", 0);
      label(fg, d.title, 46, 34, 82, black, "Noto Serif TC", 8);
      for (let j = 0; j < 4; j++) path(fg, "M" + (253 + j * 18) + " 35l35 -72h10l-35 72Z", black);
    });
    fg.save();
    fg.setLineDash([9, 7]);
    path(fg, "M0 909H720", null, white, 2);
    fg.restore();
    barcode(fg, 33, 941, 144, 60, white, i);
    label(fg, d.serial, 297, 988, 38, white, "Barlow Condensed", 2);
    label(fg, "SCORE", 467, 986, 22, a, "Barlow Condensed", 2);
    label(fg, d.score, 597, 999, 71, white, "Barlow Condensed", 1);
  }
  function seriesMotion(c, i, t, edition) {
    if (tier < 2) return;
    if (edition === 1) {
      for (let j = 0; j < 2 * (tier - 1); j++) {
        const x = (j % 2 ? 568 : 145) + 28 * sin(j + t), y = 223 + ((483 + j * 149 - t * 18) % 403 + 403) % 403;
        if (i === 1) local(c, x, y, j + t, 0.5, () => path(c, "M0 0Q-29 -24 -11 -38 Q15 -51 20 -25Q25 -9 0 0", "#ff5a64", "#ffd4a7", 1.8));
        else relic(c, i, x, y, cos(t + j) * 0.55, 0.39 + 0.11 * cos(j), t * 4 + j);
      }
      if (tier === 4) for (let s of [-1, 1]) {
        const a = t * 0.71 % 1;
        halo(c, 360 + s * (1 - a) * 288, 357 - 301 * Math.sqrt(a), 48, "#ffe692ca");
      }
    } else if (edition === 2) {
      local(c, 350, 698, -0.16, 1, () => {
        for (let k = 0; k < 36; k++) {
          const h = (7 + 24 * Math.abs(cos(k * 0.22 + t * 3))) * (1 + 0.57 * cos(t * 6 + k));
          rect(c, -322 + k * 10, -h, 6, h, tier === 4 ? "#ffe495" : cards[i].color);
        }
      });
      for (let j = 0; j < 12; j++) {
        const x = (j * 211 + t * 127) % 846 - 96, y = 177 + (j * 254 + 573 - t * 73 % 573) % 573;
        if (x < 155 || x > 525) local(c, x, y, -0.8, 1, () => rect(c, 0, 0, 63, 3, line(c, 0, 0, 63, 0, cards[i].color + "00", "#fff")));
      }
    } else {
      if (i === 0) jelly(c, 120 + 14 * cos(t), 512 + 25 * sin(t), 0.54, -0.45, t);
      if (i === 1) for (let j = 0; j < 9; j++) sakura(c, (j % 2 ? 635 : 72) + 37 * cos(t + j), 116 + (j * 217 + t * 39) % 581, 0.33 + 0.11 * sin(j), t * 0.42 + j, 2);
      if (i === 2) local(c, 360, 371, -0.72, 1, () => {
        c.beginPath();
        c.ellipse(0, 0, 390, 132, 0, 0, tau);
        paint(c, null, "#fff4c888", 2);
        star(c, 390 * cos(t * 0.7), 132 * sin(t * 0.7), 23, "#fff0bb");
      });
    }
  }
  function etching() {
    const c = surface(1080, 1560);
    c.scale(1.5, 1.5);
    rect(c, 0, 0, 720, 1040, "black");
    const g = "#ffffff", lite = "#909090";
    c.lineJoin = "round";
    for (let s of [-1, 1]) {
      c.save();
      c.translate(360, 535);
      c.scale(s, 1);
      for (let k = 0; k < 23; k++) {
        let x = 140 + k * 4, y = -179 + k * 13;
        path(c, "M25 224 Q155 165 186 " + y + " Q246 " + (y + 3) + " 312 " + (y - 78) + " Q275 " + (y + 70) + " 224 " + (y + 79), null, k % 4 ? lite : g, k % 4 ? 0.85 : 2.3);
      }
      for (let k = 0; k < 6; k++) path(c, "M0 " + (289 + k * 5) + "Q313 " + (169 + k * 8) + " 287 -178 M0 " + (-247 - k * 4) + " Q113 -243 264 -164", null, lite, 1.7);
      for (let k = 0; k < 7; k++) star(c, 255 + k * 4, 93 - 59 * k, 6 + k % 3 * 6, g, 0.3);
      c.restore();
    }
    for (let j of [73, 80, 959, 966]) rect(c, 6, j, 708, j % 2 ? 3 : 1.5, g);
    for (let r of [155, 161, 171, 209, 213, 225]) disc(c, 360, 523, r, null, r === 209 ? g : lite, r === 209 ? 5 : 1.8);
    local(c, 360, 523, 0, 1, () => {
      for (let j = 0; j < 144; j++) {
        c.rotate(pi / 72);
        rect(c, -1, 176, 2, j % 6 ? 9 : 22, g);
        if (j % 12 === 0) star(c, 0, 219, 24, g);
      }
      for (let j = 0; j < 80; j++) {
        c.rotate(pi / 40);
        c.beginPath();
        c.ellipse(0, 100, 25, 57, 0, 0, tau);
        paint(c, null, lite, 1.4);
      }
      disc(c, 0, 0, 111, "#000", g, 4);
      disc(c, 0, 0, 103, null, lite, 2);
    });
    for (let j = 0; j < 4; j++) local(c, 360, 523, j * pi / 2, 1, () => {
      path(c, "M0 266L-15 221L0 188L15 221Z", "#000", g, 3);
      star(c, 0, 222, 24, g);
    });
    editionStamp(c);
    const brand = typeof Archive === "undefined" ? stampBrand : Archive;
    local(c, 360, 523, 0, 0.5, () => brand.drawLogo(c, 0, 0, book === 2 ? 412 : 352, g));
    label(c, "ELITESAND PRO", 360, 216, 47, g, "Cinzel", 5);
    label(c, "VOICE ARCHIVE", 360, 256, 19, g, "Cinzel", book ? 5 : 9);
    label(c, series[book].title, 360, 895, 70, g, "Noto Serif TC", 13);
    label(c, grades[tier].id + "  /  " + grades[tier].en, 360, 938, 22, g, "Cinzel", 5);
    const rand = random(564);
    for (let n = 0; n < 1300; n++) {
      let x = rand() * 720, y = rand() * 1040;
      if (y < 277 || y > 829 || Math.hypot(x - 360, y - 523) < 217) continue;
      if (n % 11 === 0) star(c, x, y, 3 + rand() * 10, g);
      else disc(c, x, y, 0.5 + rand() * 1.6, lite);
    }
    for (let j = 0; j < 32; j++) star(c, 10 + j * 22, 32, j % 2 ? 5 : 9, g);
    return c.canvas;
  }
  const filmVS = `#version 300 es
precision highp float;
layout(location=0) in vec3 grid;
uniform float seconds;
uniform vec4 hand;
out vec2 v;
out vec3 wpos;
out vec4 strain;
const float PI=3.14159265;
float stepAt(float a,float b,float t){return smoothstep(a,b,t);}
float sqr(float x){return x*x;}
float hash(float i){return fract(sin(i*41.4)*4154.94);}
mat2 turn(float r){return mat2(cos(r),sin(r),-sin(r),cos(r));}
void main(){
 float t=seconds,x=grid.x, q=grid.y, strip=grid.z;
 bool lining=strip>1.5;float layer=strip;strip=lining?0.:strip;
 float start=stepAt(1.34,2.03,t);
 float grip=stepAt(1.91,2.55,t);
 float rip=hand.x;float moving=clamp(hand.w*.36,0.,1.);
 float loose=stepAt(3.37,3.87,t);
 float fall=clamp((t-3.61)/.86,0.,1.);
 float draw=fall*fall;
 float freefall=stepAt(.58,1.,draw);
 float widen=stepAt(3.36,3.67,t);
 float pull=grip*(.32+.55*hand.y+.13*moving)*(1.-stepAt(3.37,3.54,t));
 float snap=sin(max(t-3.37,0.)*39.)*exp(-max(t-3.34,0.)*10.);
 float j=floor(x*192.+.5);
 float seam=.127+.0021*sin(x*16.)+.0016*sin(x*49.)+.0028*(hash(j)-.5)+.012*x;
 float y=lining?seam+.092*q:mix(mix(seam,1.,q),q*seam,strip);
 float edge=abs(2.*x-1.);
 float along=min(y,1.-y);
 // The flat weld flares just beyond the wrapped stack. Roll the film over
 // the long edges, leaving a shallow continuous crown under the print.
 float body=smoothstep(.059,.139,along);
 float shoulder=4.*body*(1.-body);
 float e2=edge*edge, e6=e2*e2*e2;
 float crown=1.-.22*e2-.23*e6-.50*e6*e6*e6;
 float w=1.-.029*body-.003*shoulder;
 float d=rip-x, open=max(smoothstep(0.,.061,d),widen);
 float tension=exp(-sqr(d*7.)-sqr((y-seam)*7.))*pull;
 float indent=.013*exp(-sqr((y-.129)*134.))*pow(edge,12.);
 vec3 p=vec3((x-.5)*w,(y-.5)*1.536,0.);
 p.x+=.0011*sin(11.*y+4.*x)*edge-indent*sign(x-.5);
 p.x+=.009*pull*sin(7.*y)*edge-.024*tension;
 p.y+=.002*sin(6.*x+3.*y)+.0035*mod(j,2.)*(1.-smoothstep(.0,.009,along))*sign(.5-y);
 p.z=.062*body*crown+.003*cos(6.*y+3.*x);
 p.z+=.0021*cos(16.*x+3.*y)*(1.-body);
 // Short pleats at the ends, with extra flex only under the moving grip.
 p.z+=.0036*shoulder*edge*sin(48.*x+6.*edge+18.*along);
 p.z+=.0016*body*e6*sin(14.*y+7.*x);
 p.z+=.0009*sin(26.*x+9.*y)*edge+.0075*sin(53.*x+24.*y+5.*pull)*tension;
 // A welded seam opens into two arcs. Spread the strain over the upper third
 // so the front wall never folds through itself at full extension.
 float belly=sin(PI*x);
 float mouth=exp(-max(y-seam,0.)*7.5)*(1.-strip);
 float slack=.78+.22*cos(5.*t+3.*x);
 float gap=open*belly*(.026+.066*widen)*slack;
 p.y+=mouth*(gap+.003*open*sin(24.*x+t*5.));
 p.z+=mouth*open*belly*(.022+.064*widen+.008*cos(20.*x+6.*t));
 p.y+=.037*tension*exp(-sqr((y-seam)*13.));
 if(lining){
  p.y-=mouth*gap+open*belly*(.022+.034*widen)*(1.-q);
  p.z-=.008+belly*(.14+.081*open);
  p.x-=.002*sign(x-.5);
 }
 if(strip>.5){
  // The broken end curls towards the camera, turns inside out, then whips away.
  float tail=max(0.,d)+.095*loose;
  float turned=min(1.,tail/.268);
  float angle=turned*2.60;
  float radius=.268/2.60;
  float free=max(0.,tail-.268);
  float h=(y-seam)*1.536;
  float twist=(.62+.78*sin(tail*5.5+t*3.))*turned+loose*3.9;
  p.x+=tail-radius*sin(angle)-free*cos(angle)+h*sin(twist)*.26;
  p.z+=radius*(1.-cos(angle))+free*.042+h*sin(twist)+.014*turned*sin(26.*tail-17.*t);
  p.y+=h*(cos(twist)-1.)-.093*turned-.03*tail+.048*sin(9.*tail-8.*t)*turned;
  p.y+=open*(-.012+.116*hand.z*turned+.042*(1.-hand.y)*turned-.027*moving);
  p.z+=open*(.042*hand.y+.018*moving)*turned;
  if(p.y<-.70)p.y=-.70-.126*tanh((-p.y-.70)/.126);
  p.z+=.13*loose;
  p.xy=turn(loose*.68)*(p.xy-vec2(.5,-.56))+vec2(.5,-.56)+vec2(1.46*loose,-.24*loose+.56*loose*loose);
 }else{
  p.y+=.019*snap*exp(-3.*y);
  p.x+=.027*snap*(1.-y);
 }
 float steady=stepAt(1.67,2.03,t)*(1.-stepAt(3.37,3.86,t));
 p.xy*=.71+.29*start+.092*grip-.115*stepAt(3.44,3.87,t)-steady*(.015+.092*grip);
 p.yz=turn(-.11+.26*(1.-start)+.15*freefall-.061*pull)*p.yz;
 p.xz=turn(-.87*(1.-start)+.15*cos(t*4.4)*(1.-.78*steady)+.078*pull-.29*freefall)*p.xz;
 p.xy=turn(-.18*(1.-start)+(-.058+.038*sin(5.*t))*(1.-steady)+.03*(pull-.31*steady)+.042*snap-.26*freefall)*p.xy;
 p.y+= .20*(1.-start)+.011*pull+.016*sin(t*8.)*(1.-.78*steady)+.028*snap+2.34*draw;
 p.x+=.036*sin(t*5.)*(1.-.80*steady)-.009*pull-.26*freefall;
 wpos=p;v=vec2(x,y);strain=vec4(tension,seam,rip,layer);
 float camera=1.-p.z*.214;
 gl_Position=vec4(p.x/1.8,-(p.y-.72*camera)/1.92,-p.z*.55,camera);
}`;
  const filmFS = `#version 300 es
precision highp float;
uniform sampler2D printMap;
uniform vec2 cardBounds;
uniform vec3 packColor;
uniform float rankLevel;
uniform float seconds;
in vec2 v;in vec3 wpos;in vec4 strain;
out vec4 outColor;
float gauss(float x,float f){return exp(-x*x*f);}
float rnd(vec2 a){return fract(52.982*fract(dot(a,vec2(.06711,.00584))));}
void main(){
 float x=v.x,y=v.y;
 float edge=abs(x-.5)*2.,end=min(y,1.-y);
 float bar=1.-smoothstep(.055,.058,end);
 float heat=smoothstep(.054,.072,end)*(1.-smoothstep(.076,.15,end));
 vec3 n=normalize(cross(dFdx(wpos),dFdy(wpos)));
 if(n.z<0.)n=-n;
 float u=x+.004*sin(y*11.)+.002*sin(27.*y+6.*x);
 float crease=.048*sin(64.*u+5.*y)+.021*sin(122.*u-7.*y);
 float crush=sin(113.*x+28.*y+4.*sin(18.*y))+.49*sin(232.*x+70.*y);
 float seal=cos(x*6.283185*78.);
 float tooth=smoothstep(.89,.99,seal);
 float mesh=.038*cos(1130.*y)*bar;
 float nx=crease*(.075+.69*pow(edge,4.))+crush*(.035*heat+.103*strain.x);
 float ny=.007*cos(19.*y+4.*sin(x*7.))+.028*crush*heat;
 float grain=rnd(floor(v*vec2(1230.,1760.)))-.5;
 float ink=texture(printMap,v).r;
 vec2 grad=vec2(texture(printMap,v+vec2(.0016,0.)).r-ink,texture(printMap,v+vec2(0.,.0012)).r-ink);
 n=normalize(n+vec3(nx+bar*seal*.20+grain*.012,ny+mesh+grain*.010,0.)+vec3(.18*grad,0.));
 vec3 eye=normalize(vec3(0.,0.,3.1)-wpos);
 vec3 R=reflect(-eye,n);
 float ax=R.x+.17*sin(seconds*3.)+.097*wpos.y,ay=R.y;
 float strip=gauss(ax+.54,65.)*.75+gauss(ax-.72,68.)*.75+.24*gauss(ax-.28,325.);
 float soft=.5*gauss(ax+.41,8.)+.16*gauss(ay-.3,9.);
 float hot=gauss(ax+.49+.52*ay,49.)*gauss(ay-.17,15.)+.7*gauss(ax-.53,67.)*gauss(ay+.25,12.);
 float fres=pow(1.-abs(dot(n,eye)),2.);
 float brush=.94+.12*grain+.04*sin(4200.*y);
 vec3 hologram=.5+.5*cos(vec3(2.,4.,6.)+ax*6.5+y*11.-x*6.+seconds*2.2);
 vec3 dark=packColor*(.63+1.65*soft);
 vec3 metal=mix(vec3(.91,.61,.243),vec3(1.,.857,.54),smoothstep(-.3,.42,ay+.18*ax));
 if(rankLevel<3.5)metal=mix(vec3(.57,.61,.68),vec3(.94,.97,1.),smoothstep(-.35,.42,ay+.18*ax));
 if(rankLevel<.5)metal=vec3(.87,.80,.66);
 if(rankLevel>2.5&&rankLevel<3.5)metal+=.19*hologram;
 float lines=1.-smoothstep(.001,.002,abs(end-.061));
 float ridge=1.-smoothstep(.001,.002,abs(end-.065));
 float foil=max(ink,max(bar,lines));
 float inside=gl_FrontFacing?0.:1.;
 if(strain.w>1.5){
  if(strain.z-x<.001&&seconds<3.37)discard;
  // Only the back wall goes behind the DOM card. Coordinates here and in
  // opening() are in units of one card width, including the corner radius.
  vec2 screen=wpos.xy/(1.-wpos.z*.214);
  vec2 q=abs(screen-vec2(0.,cardBounds.x))-vec2(.46,.66)*cardBounds.y;
  if(seconds>=3.37&&length(max(q,vec2(0.)))<.04*cardBounds.y)discard;
  float k=(y-strain.y)/.092;
  float foldLight=.07+.57*gauss(k-.021,1400.)+.17*gauss(k-.085,290.);
  foldLight+=(.2*hot+.14*strip+.19*soft)*exp(-k*7.);
  outColor=vec4(vec3(.79,.87,1.)*foldLight*brush,1.);return;
 }
 if(rankLevel<.5){hot*=.47;strip*=.38;dark+=vec3(.095);}
 vec3 base=mix(dark,metal,foil);
 base=mix(base,vec3(.58,.6,.65),inside);
 // A long grazing reflection tracks the rolled edges as the pouch turns.
 float roll=gauss(edge-.89+.025*ax,340.)*(1.-bar);
 float sheen=gauss(ax+.54*ay+.26*wpos.y,24.)*(1.-bar);
 float weld=gauss(ax+.12+.24*ay,15.)*bar;
 float light=.61+.39*soft+.34*hot+.32*strip+.17*seal*bar;
 vec3 color=base*light+vec3(.15,.19,.28)*strip+vec3(.39,.4,.44)*(hot*(1.-.28*roll));
 color+=vec3(.11,.14,.20)*roll*(.62+soft);
 color+=vec3(.047,.054,.075)*sheen+metal*(.21*ink*sheen+.13*weld);
 color+=hologram*(.084*strip+.096*ink+.036*soft)+vec3(.6,.8,1.)*(.31*fres+.18*ridge);
 color+=vec3(.8,.66,.46)*tooth*bar*.28;
 color+=vec3(.76,.68,.60)*gauss(ax+.64,850.)*(.065+edge*.17);
 color*=brush;
 float tear=1.-smoothstep(.0007,.0037,abs(y-strain.y));
 float torn=smoothstep(.001,.025,strain.z-x);
 float rim=gauss(y-strain.y-.004,70000.)*torn;
 color*=1.-.39*rim;
 color=mix(color,vec3(.88,.93,1.),tear*torn*(.62+.24*grain+.13*cos(v.x*96.)));
 float corner=length(vec2((x-strain.z)*.94,(y-strain.y)*1.5));
 color+=vec3(.79,.72,.60)*strain.x*gauss(corner,11500.);
 color+=vec3(.45,.33,.22)*(1.-smoothstep(.0,.004,min(x,1.-x)));
 float xScreen=wpos.x/(1.-wpos.z*.214);
 float alpha=strain.w>.5?1.-smoothstep(1.35,1.79,xScreen):1.;
 outColor=vec4(color*alpha,alpha);
}`;
  function pouch() {
    const el = $("case"), foilstamp = etching();
    const plane = document.createElement("canvas");
    plane.width = 1440;
    plane.height = 1536;
    plane.className = "wide";
    const gl = plane.getContext("webgl2", { alpha: true, antialias: true, premultipliedAlpha: true });
    if (!gl) return fallbackPouch(el, foilstamp);
    const program = gl.createProgram();
    for (let [type, src] of [[gl.VERTEX_SHADER, filmVS], [gl.FRAGMENT_SHADER, filmFS]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, src);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        console.warn(gl.getShaderInfoLog(shader));
        return fallbackPouch(el, foilstamp);
      }
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.warn(gl.getProgramInfoLog(program));
      return fallbackPouch(el, foilstamp);
    }
    gl.useProgram(program);
    const vertices = [], indices = [];
    for (const strip of [0, 1, 2]) {
      const h = strip ? 28 : 114;
      const first = vertices.length / 3;
      for (let j = 0; j <= h; j++) for (let i = 0; i <= 192; i++) {
        let k = first + j * 193 + i;
        vertices.push(i / 192, j / h, strip);
        if (i < 192 && j < h) indices.push(k, k + 193, k + 1, k + 1, k + 193, k + 194);
      }
    }
    const upload = (type, data) => {
      const buffer = gl.createBuffer();
      gl.bindBuffer(type, buffer);
      gl.bufferData(type, data, gl.STATIC_DRAW);
    };
    upload(gl.ARRAY_BUFFER, new Float32Array(vertices));
    upload(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices));
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, foilstamp);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.enable(gl.DEPTH_TEST);
    const rank = gl.getUniformLocation(program, "rankLevel");
    const bounds = gl.getUniformLocation(program, "cardBounds"), pigment = gl.getUniformLocation(program, "packColor");
    const seconds = gl.getUniformLocation(program, "seconds"), hand = gl.getUniformLocation(program, "hand");
    el.replaceChildren(plane);
    el.dataset.material = "foil";
    plane.addEventListener("webglcontextlost", (e) => e.preventDefault());
    const render = (t, p = 0, g = 0, b = 0, s = 0, cy = 0, zoom = 0) => {
      gl.uniform1f(rank, tier);
      gl.uniform2f(bounds, cy, zoom);
      gl.uniform3fv(pigment, series[book].pigment);
      gl.uniform4f(hand, p, g, b, s);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform1f(seconds, t);
      gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
    };
    render.refresh = () => {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, etching());
      gl.generateMipmap(gl.TEXTURE_2D);
    };
    render(2);
    plane.addEventListener("webglcontextrestored", () => {
      renderPouch = pouch();
    });
    return render;
  }
  function fallbackPouch(el, ink) {
    const c = surface(1440, 1536);
    c.canvas.className = "wide";
    c.scale(1440 / 1100, 1440 / 1100);
    el.replaceChildren(c.canvas);
    el.dataset.material = "flat";
    const p = surface();
    rect(p, 0, 0, 720, 1040, line(p, 0, 30, 720, 0, "#c4b393", "#080c20", "#41486a", "#091127", "#262239", "#111629", "#0d0b18", "#ac9876"));
    p.globalCompositeOperation = "lighter";
    p.drawImage(ink, 0, 0, 720, 1040);
    p.globalCompositeOperation = "multiply";
    rect(p, 0, 0, 720, 1040, gold(p));
    p.globalCompositeOperation = "source-over";
    for (let k of [0, 975]) for (let j = 0; j < 720; j += 10) rect(p, j, k, 10, 65, line(p, j, 0, j + 10, 0, "#603910", "#ffe7a5", "#ad681b"));
    return (t, cut = 0) => {
      c.clearRect(0, 0, 1100, 1400);
      let depart = out(seg(t, 3.38, 3.87));
      local(c, 550, 367 + 715 * seg(t, 3.61, 4.47) ** 2, -0.22 * seg(t, 4.27, 4.47), 0.425 * out(seg(t, 1.34, 2.03)), () => {
        for (let j = 0; j < 720; j += 3) {
          const x = j - 360, dy = 1.5 * sin(x / 110 + t * 3), edge = 132 + 2 * sin(x) + 3 * sin(x / 21), d = Math.max(0, cut - j / 720);
          const lip = Math.min(1, d * 24) * Math.sin(pi * j / 720) * (18 + 30 * smooth(seg(t, 3.37, 3.69)));
          rect(c, x, -520 + dy + edge + lip - 4, 3.4, 6, "#c5d1da");
          c.drawImage(p.canvas, j, edge, 3, H - edge, x, -520 + dy + edge + lip, 3.4, H - edge - lip);
          c.drawImage(p.canvas, j, 0, 3, edge, x + 1300 * depart + 235 * d * d, -520 + dy - 113 * sin(d * pi * 0.77) - 300 * depart, 3.4, edge);
        }
      });
    };
  }
  let renderPouch;
  window.SFX = /* @__PURE__ */ (() => {
    const cues = { "enter": [0, 1.95], "pinch": [2.05, 0.24], "start": [2.39, 0.17], "fiber": [2.66, 1.5], "rustle": [4.26, 0.92], "breakOff": [5.28, 1.33], "tick": [6.71, 0.52], "turn": [7.33, 0.68], "end0": [8.11, 4.8], "end1": [13.01, 4.8], "end2": [17.91, 4.8], "grade0": [22.81, 4.2], "grade1": [27.11, 4.2], "grade2": [31.41, 4.2], "grade3": [35.71, 4.2], "grade4": [40.01, 4.2] };
    let ctx, master, loaded, enabled = true, epoch = 0, nextGrain = 0, lastProgress = 0, lastAt = 0;
    const voices = /* @__PURE__ */ new Set();
    function wake() {
      if (!enabled) return false;
      try {
        if (!ctx) {
          ctx = new AudioContext({ latencyHint: "interactive" });
          master = ctx.createDynamicsCompressor();
          master.threshold.value = -10;
          master.ratio.value = 5;
          master.attack.value = 3e-3;
          master.connect(ctx.destination);
          const src = "__AUDIO__";
          loaded = (src === "__AUDIO__" ? fetch(ASSET_BASE + "art/foil-reveal.mp3").then((r) => r.arrayBuffer()) : Promise.resolve(Uint8Array.from(atob(src), (c) => c.charCodeAt(0)).buffer)).then((b) => ctx.decodeAudioData(b)).catch((e) => {
            console.warn("\u9304\u97F3\u8F09\u5165\u5931\u6557", e);
            return null;
          });
        }
        if (ctx.state === "suspended") ctx.resume().catch(() => {
        });
        return true;
      } catch {
        return false;
      }
    }
    function play(id, { rate = 1, pan = 0, gain = 1, after = 0, from = 0, len = 0, attack = 2e-3, tail = 0.014, drag: drag2 = false } = {}) {
      if (!wake()) return;
      const tag = epoch, anchor = ctx.currentTime + after;
      loaded.then((buffer) => {
        if (!buffer || !enabled || tag !== epoch) return;
        const now = ctx.currentTime, start = Math.max(now, anchor);
        const [offset, dur] = cues[id], read = from + (start - anchor) * rate;
        const length = Math.min(len || dur, dur - read) / rate;
        if (length < 5e-3 || drag2 && start - anchor > 0.055) return;
        const src = ctx.createBufferSource(), amp = ctx.createGain();
        const p = ctx.createStereoPanner();
        p.pan.value = pan;
        src.buffer = buffer;
        src.playbackRate.value = rate;
        const end = start + length;
        amp.gain.setValueAtTime(0, start);
        amp.gain.linearRampToValueAtTime(gain, start + Math.min(attack, length * 0.25));
        amp.gain.setValueAtTime(gain, end - Math.min(tail, length * 0.5));
        amp.gain.linearRampToValueAtTime(0, end);
        src.connect(amp).connect(p).connect(master);
        const obj = { src, amp, p, drag: drag2, start };
        voices.add(obj);
        src.onended = () => {
          voices.delete(obj);
          src.disconnect();
          amp.disconnect();
          p.disconnect();
        };
        src.start(start, offset + read, length * rate);
      });
    }
    function silence(grainsOnly = false) {
      if (!grainsOnly) epoch++;
      if (!ctx) return;
      const t = ctx.currentTime;
      for (const v of voices) {
        if (grainsOnly && !v.drag) continue;
        const a = v.amp.gain;
        if (a.cancelAndHoldAtTime) a.cancelAndHoldAtTime(t);
        else {
          a.cancelScheduledValues(t);
          a.setValueAtTime(a.value, t);
        }
        a.linearRampToValueAtTime(0, t + 0.014);
        v.src.stop(t + 0.016);
        voices.delete(v);
      }
    }
    function pinch(f) {
      lastProgress = f;
      lastAt = performance.now();
      nextGrain = 0;
      play("pinch", { pan: f - 0.5, gain: 0.54, rate: 0.94 + 0.1 * Math.random(), drag: true });
    }
    function pull(progress, speed) {
      const ms = performance.now(), dx = progress - lastProgress;
      if (dx <= 0 || !enabled) return;
      const intensity = Math.min(1, Math.sqrt(speed / 2.6)), pan = 1.18 * (progress - 0.5);
      if (!lastProgress) play("start", { rate: 0.88 + 0.28 * intensity, pan: -0.52, gain: 0.42 + intensity * 0.46 });
      if (ms < nextGrain && progress < 1) return;
      const pitch = 0.79 + 0.49 * intensity + (Math.random() - 0.5) * 0.065;
      const duration = Math.min(0.091, 0.048 + 0.044 * intensity);
      const fine = (progress * 1.24 + 0.054 * Math.random()) % 1.34;
      const slow = ms - lastAt > 120;
      play("fiber", { rate: pitch, pan, gain: (0.29 + 0.59 * intensity) * (slow ? 0.78 : 1), from: fine, len: duration * pitch, attack: 8e-3, tail: 0.028, drag: true });
      if (dx > 2e-3 || slow) play("rustle", { from: Math.random() * 0.795, len: 0.063, rate: 0.83 + 0.33 * intensity, gain: 0.19 + 0.25 * intensity, pan, attack: 5e-3, tail: 0.023, drag: true });
      nextGrain = ms + 44 - 25 * intensity + (Math.random() - 0.5) * 18 * (1 - intensity);
      lastProgress = progress;
      lastAt = ms;
    }
    function release(edition, velocity, tier2) {
      const v = Math.min(1, velocity / 3);
      play("breakOff", { gain: 0.79 + 0.16 * v, rate: 0.96 + 0.08 * v, pan: 0.14 });
      play(tier2 === 5 ? "end" + edition : "grade" + tier2, { after: 1 });
    }
    return {
      enable(v) {
        enabled = v;
        if (!v) silence();
        else wake();
      },
      stop: () => silence(),
      pause: () => silence(true),
      tick: () => play("tick", { gain: 0.42, rate: 1.04 }),
      flip: () => play("turn", { gain: 0.83 }),
      enter: () => play("enter", { gain: 0.68 }),
      pinch,
      pull,
      release
    };
  })();
  const clamp = (v) => Math.max(0, Math.min(1, v));
  const out = (v) => 1 - (1 - v) ** 3;
  const smooth = (v) => v * v * (3 - 2 * v);
  const seg = (t, a, b) => clamp((t - a) / (b - a));
  function surround(c, i, t, p) {
    c.save();
    c.globalAlpha = p;
    const x = width / 2, y = stageY, d = cards[i], s = stageW, rand = random(1267);
    halo(c, x, y, s * 1.4, d.color + (tier < 2 ? "23" : "51"));
    if (tier < 3) {
      c.restore();
      return;
    }
    if (book === 3) {
      c.restore();
      return;
    }
    if (tier < 5 && book) {
      surroundExtra(c, i, t, p * (tier === 4 ? 0.68 : 0.43), s, x, y, rand);
      c.restore();
      return;
    }
    if (tier < 5) {
      c.globalAlpha *= 0.54;
      for (let j = 0; j < tier * 8; j++) star(c, rand() * width, (rand() * height + t * 15) % height, 2 + rand() * 7, tier === 4 ? "#ffda79" : d.color, t + j);
      c.restore();
      return;
    }
    if (book) {
      surroundExtra(c, i, t, p, s, x, y, rand);
      c.restore();
      return;
    }
    if (!i) {
      for (let j = 0; j < 6; j++) {
        let side = j % 2 ? -1 : 1;
        jelly(c, x + side * s * (0.73 + rand() * 0.77), y + s * (rand() * 1.6 - 0.76) + 16 * sin(t + j), (0.18 + rand() * 0.4) * s / 340, side * 0.46, t);
      }
    } else if (i === 1) {
      if (!branches) {
        branches = surface(c.canvas.width, c.canvas.height);
        branches.scale(dp, dp);
        for (let a of [-1, 1]) local(branches, x + a * width * 0.53, y - s * 0.79, 0, Math.min(s / 490, width / 1380), () => tree(branches, 0, 0, 185, a === -1 ? 0.33 : 2.78, 4, random(854 + a)));
      }
      c.globalAlpha = p * 0.66;
      c.drawImage(branches.canvas, 0, 0, width, height);
    } else {
      local(c, x, y, t * 0.04, 1, () => {
        c.globalAlpha = p * 0.48;
        metal(c, s * 0.88, 0, 0, 108);
        metal(c, s, 0, 0, 96);
        for (let j = -2; j <= 2; j++) {
          c.beginPath();
          c.ellipse(0, 0, s * 1.43, s * 0.398, 0.53 * j, 0, tau);
          paint(c, null, "#edd283a8", 1);
        }
      });
    }
    c.globalAlpha = p;
    for (let j = 0; j < 84; j++) {
      let u = rand() * width, v = ((rand() * height + (i === 0 ? -1 : 1) * t * (6 + rand() * 32)) % height + height) % height;
      if (!i) {
        disc(c, u + 7 * cos(j + t), v, 1 + rand() * 7, null, "#98fafe71", 1);
      }
      if (i === 1) local(c, u + 15 * sin(j + t), v, t + j, rand() * 0.46 + 0.12, () => {
        path(c, "M0 0Q-20 -15 -6 -32L0 -26L6 -32Q20 -15 0 0", "#ffad8ebb");
      });
      if (i === 2) star(c, u, v, (5 + 4 * cos(t + j)) * rand(), "#ffefa8", j + t * 0.1);
    }
    c.restore();
  }
  function scene(now, t) {
    const x = width / 2, y = stageY, s = stageW, gallery = mode === "gallery";
    const c = env;
    c.drawImage(base.canvas, 0, 0, width, height);
    if (!gallery) {
      const open = mode === "opening", after = open ? seg(t, 5.43, 6.23) : 1;
      if (after) surround(c, active, now, after);
      if (open) {
        const pulse = seg(t, 3.75, 4.6) * (1 - seg(t, 4.65, 4.84)), blast = seg(t, 5.35, 5.5) * (1 - seg(t, 5.5, 6.45));
        if (pulse || blast) {
          c.save();
          c.globalAlpha = Math.max(pulse, blast) * [0.07, 0.19, 0.36, 0.6, 0.82, 1][tier];
          const color = t < 5 ? "#ffcf60" : cards[active].color;
          halo(c, x, y, s * 1.32, color + "df");
          for (let j = 0; j < 62; j++) {
            let a = j * 2.4 + t * 0.07 + 0.035 * sin(j * 391);
            local(c, x, y, a, 1, () => {
              let r = s * (1.23 + 0.5 * sin(j * 54));
              c.beginPath();
              c.moveTo(0, 0);
              c.lineTo(r, -r * 0.021);
              c.lineTo(r, r * 0.021);
              paint(c, line(c, 0, 0, r, 0, "#fff3bf", color + "00"));
            });
          }
          c.restore();
        }
        if (pulse) {
          for (let j = 0; j < 90; j++) {
            let a = j * 2.4, r = (1.56 - (t * 1.35 + j * 0.617) % 1 * 1.28) * s;
            star(c, x + r * cos(a), y + r * sin(a), 3 + 3 * cos(j), "#ffdf97", a);
          }
        }
      }
    }
    for (let j = 0; j < 140; j++) {
      let x2 = width * (j * 0.61803 % 1) + sin(now * 0.32 + j) * 15, y2 = height - (j * 197 + now * (4 + j % 13)) % (height + 10);
      c.globalAlpha = 0.42 + 0.32 * sin(now * 1.7 + j);
      if (j % 12 === 0) star(c, x2, y2, 5, "#ffe6a1");
      else disc(c, x2, y2, 0.4 + 1.2 * (j % 7) / 7, "#f8cb7c");
    }
    c.globalAlpha = 1;
  }
  function sparks(t) {
    const c = spark, s = stageW, x = stageX, y = stageY, rand = random(841);
    c.clearRect(0, 0, width, height);
    if (t >= 5.4 && tier > 0) {
      const age = t - 5.4, v = out(seg(age, 0, 1.48));
      for (let j = 0; j < [0, 10, 34, 69, 106, 156][tier]; j++) {
        let a = rand() * tau, r = (0.17 + rand() * 1.46) * s * v, u = x + cos(a) * r, w = y + sin(a) * r + age * age * 38;
        if (Math.abs(u - x) < s * 0.44 && Math.abs(w - y) < s * 0.63) continue;
        c.globalAlpha = 1 - seg(age, 0.45, 1.67);
        if (tier < 5) star(c, u, w, rand() * 9 + 1, j % 2 ? "#fff9e8" : grades[tier].color, a + t);
        else if (book) star(c, u, w, rand() * 14 + 1, j % 2 ? "#fffddd" : cards[active].color, a + t);
        else if (active === 1 && j % 6 === 0) sakura(c, u, w, rand() * 0.57, age + j, j % 3);
        else if (!active && j % 4 === 0) disc(c, u, w, 1 + rand() * 10, null, "#cbfaffb3", 1.5);
        else star(c, u, w, rand() * 12 + 1, j % 2 ? "#fff0bf" : cards[active].color, a + t);
      }
      c.globalAlpha = 1;
    }
  }
  function printLabel(c, t, x, y, size, align) {
    const d = cards[active];
    let width2 = t === series[book]?.title ? 568 : void 0;
    if (d?.key !== void 0) {
      if (t === d.title && size > 40) {
        width2 = book === 2 ? tier === 5 ? 278 : 373 : book === 0 && tier < 2 ? 393 : 568;
      } else if (t === d.latin) {
        width2 = book === 2 ? 605 : align === "left" ? 385 : 526;
      }
    }
    const text = String(t);
    if (!width2) {
      c.fillText(text, x, y);
      return;
    }
    let chars = Array.from(text);
    if (c.measureText(text).width > width2) {
      c.letterSpacing = "1px";
      const scale = Math.max(0.6, Math.min(1, width2 / c.measureText(text).width));
      c.font = c.font.replace(/[\d.]+px/, size * scale + "px");
      while (chars.length > 1 && c.measureText(chars.join("")).width > width2 * 1.45) {
        chars.pop();
        chars[chars.length - 1] = "\u2026";
      }
    }
    c.fillText(chars.join(""), x, y, width2);
  }
  function drawPortrait(c, img, x, y, w, h) {
    const p = cards[active].portrait;
    if (!p) return c.drawImage(img, x, y, w, h);
    c.save();
    const cx = x + w / 2 + p.x * 2.16, cy = y + h * 0.3 + p.y * 2.23;
    const scale = (p.transparent ? h / img.height : Math.max(W / img.width, (H - y) / img.height)) * p.zoom;
    const width2 = img.width * scale, height2 = img.height * scale;
    if (!p.transparent) {
      c.shadowColor = "transparent";
      c.shadowBlur = 0;
    }
    c.drawImage(img, cx - width2 / 2, cy - height2 * 0.3, width2, height2);
    if (!p.transparent) {
      c.globalCompositeOperation = "destination-in";
      rect(c, 0, 0, W, H, line(c, 0, Math.max(0, y - 20), 0, Math.max(0, y - 20) + 126, "#0000", "#000", "#000"));
    }
    c.restore();
  }
  async function decodePortrait(file) {
    if (!file || !/^image\/(png|webp|jpeg)$/i.test(file.type)) throw Error("\u8ACB\u9078\u64C7 PNG\u3001WebP \u6216 JPEG \u7ACB\u7E6A\u3002");
    const url = URL.createObjectURL(file), img = new Image();
    try {
      img.src = url;
      await img.decode();
    } catch {
      throw Error("\u9019\u5F35\u5716\u7121\u6CD5\u8B80\u53D6\uFF0C\u8ACB\u63DB\u4E00\u5F35\u7ACB\u7E6A\u3002");
    } finally {
      URL.revokeObjectURL(url);
    }
    const s = Math.min(1, 640 / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * s)), h = Math.max(1, Math.round(img.naturalHeight * s));
    const t = surface(w, h);
    t.drawImage(img, 0, 0, w, h);
    const data = t.getImageData(0, 0, w, h).data;
    let l = w, r = -1, top = h, bottom = -1, clear = 0;
    for (let y = 0, k2 = 3; y < h; y++) for (let x = 0; x < w; x++, k2 += 4) {
      if (data[k2] < 12) {
        clear++;
        continue;
      }
      l = Math.min(l, x);
      r = Math.max(r, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    if (r < l) throw Error("\u9019\u5F35\u5716\u5B8C\u5168\u900F\u660E\uFF0C\u8ACB\u6539\u9078\u4E00\u5F35\u6709\u53EF\u898B\u5167\u5BB9\u7684\u7ACB\u7E6A\u3002");
    const iw = img.naturalWidth / w, ih = img.naturalHeight / h;
    l = Math.max(0, l - 1);
    top = Math.max(0, top - 1);
    const sw = (Math.min(w, r + 2) - l) * iw, sh = (Math.min(h, bottom + 2) - top) * ih;
    const k = Math.min(1, 2200 / Math.max(sw, sh));
    const art = surface(Math.max(1, Math.round(sw * k)), Math.max(1, Math.round(sh * k)));
    art.imageSmoothingQuality = "high";
    art.drawImage(img, l * iw, top * ih, sw, sh, 0, 0, art.canvas.width, art.canvas.height);
    return { img: art.canvas, transparent: clear > w * h * 1e-3, name: file.name, zoom: 1, x: 0, y: 0 };
  }
  const originals = Archive.SERIES.slice();
  const palettes = ["ocean", "ruby", "violet", "jade", "ruby", "midnight", "ocean", "sunset", "rose"];
  const catalogue = series.flatMap((s, b) => s.cards.map((d, i) => {
    const id = "S02-00" + (1 + b * 3 + i);
    Archive.SERIES.push({ id, name: d.title, en: d.latin, look: { palette: palettes[b * 3 + i], pattern: ["pinstripe", "mosaic", "bands"][b] } });
    return { ...d, b, i, code: id };
  }));
  series.push({ title: "\u7D93\u5178\u5FA9\u523B", pigment: [0.12, 0.064, 0.029] });
  const portraits = ["neon", "koi", "cloud", "forest", "ember", "arcade"];
  for (const [n, s] of originals.entries()) catalogue.push({ b: 3, i: n % 3, title: s.name, latin: s.en, code: s.id, id: portraits[n % 6], color: Archive.PALETTES[s.look.palette].accent });
  const images = /* @__PURE__ */ new Map();
  function artData(record) {
    const { design, spec } = record;
    return {
      ...design,
      grade: spec.grade,
      score: spec.score.toFixed(2),
      voice: spec.singer.slice(0, 5),
      song: spec.song.slice(0, 6),
      serial: spec.source === "audience" ? Archive.cardText("print.fanShort", "FAN") : Archive.serialLabel(spec.number, spec.cap),
      foil: Archive.gradeFor(spec.score).material
    };
  }
  function setDesign(record) {
    const d = artData(record);
    book = d.b;
    active = d.i;
    cards = book === 3 ? [d, d, d] : series[book].cards.map((a, i) => i === active ? d : a);
    tier = Archive.gradeFor(record.spec.score).tier;
  }
  function newFace(record) {
    const old = [cards, book, active, tier];
    setDesign(record);
    const i = active, img = record.portrait?.img || images.get(cards[i].id), bg = surface(), fg = surface(), body = surface();
    const { song, singer, key } = record.spec;
    cards[i] = { ...cards[i], title: song, latin: book === 2 ? "LIVE / " + singer.toUpperCase() : singer + "  \xB7  " + Archive.cardText("print.key", "KEY") + " " + key, key, portrait: record.portrait };
    try {
      if (tier < 5) gradeArt(bg, fg, body, img, i, book);
      else if (book) newArt(bg, fg, body, img, i, book);
      else {
        [ocean, hana, astral][i](bg);
        portrait(body, img, i);
        front(fg, i);
      }
      const trim = tier === 0 ? book === 2 ? cards[i].color : "#cab890" : tier === 1 ? silver(fg) : tier === 4 ? gold(fg) : alloy(fg);
      for (const [p, w, color] of [[7, 15, "#15121d"], [7, 11, trim], [10, 3, "#241a194f"], [4, 1.8, "#fffddbcb"], [17, 2, trim]]) {
        fg.beginPath();
        fg.roundRect(p, p, W - 2 * p, H - 2 * p, 32 - p * 0.71);
        paint(fg, null, color, w);
      }
      return { bg: bg.canvas, subject: body.canvas, overlay: fg.canvas, w: W, h: H };
    } finally {
      [cards, book, active, tier] = old;
    }
  }
  function plates(f, b) {
    const { w, h } = f, px = f.overlay.getContext("2d").getImageData(0, 0, w, h).data;
    const die = surface(w, h), height2 = die.createImageData(w, h), foil = new Uint8Array(w * h * 4);
    for (let y = 0, k = 0; y < h; y++) for (let x = 0; x < w; x++, k += 4) {
      const a = px[k + 3] / 255, l = (px[k] * 0.25 + px[k + 1] * 0.6 + px[k + 2] * 0.15) / 255;
      const dx = Math.max(32 - x, x - w + 32, 0), dy = Math.max(32 - y, y - h + 32, 0);
      const edge = dx && dy ? 32 - Math.sqrt(dx * dx + dy * dy) : Math.min(x, y, w - x, h - y);
      const raised = edge < 14 ? Math.min(1, edge / 4, (14 - edge) / 5) : edge < 19 ? 0.5 : 0;
      const ink = a * clamp((l - 0.31) * 1.68);
      const pattern = b === 1 ? cos(Math.sqrt((x - 360) ** 2 + (y - 355) ** 2) * 0.28) : b === 2 ? sin(x * 0.35 + y * 0.11) : cos((x + y) * 0.25 + sin(y * 0.026) * 4);
      foil[k] = Math.max(raised * 240, ink * 130);
      foil[k + 1] = 20 + 40 * (1 + pattern);
      foil[k + 2] = edge > 19 && y > 790 ? 170 * a : 0;
      foil[k + 3] = ink * (y > 765 ? 186 : 42);
      height2.data[k] = Math.max(raised * 255, ink * 145 + a * 26);
      height2.data[k + 3] = 255;
    }
    die.putImageData(height2, 0, 0);
    const blurred = surface(w, h);
    blurred.filter = "blur(1.75px)";
    blurred.drawImage(die.canvas, 0, 0);
    f.height = blurred.canvas;
    f.mask = foil;
  }
  async function texture(record, small = false) {
    const { design: d, spec } = record;
    if (d.b === 3) return Archive.composeFront(spec, record.portrait || { img: images.get(d.id), transparent: true, zoom: 1 }, small ? 0.32 : 0.95);
    const f = newFace(record);
    if (!small) plates(f, d.b);
    return f;
  }
  async function audienceFront(source, materials) {
    const print = await readAsset(materials.print, "\u5408\u6210\u5E95\u5716");
    if (!renderer) return { ...source, bg: print.img, subject: surface(1, 1).canvas };
    return layeredFront(source, [print, await readAsset(materials.depth, "\u7C21\u5316\u6DF1\u5EA6\u5716")]);
  }
  async function model(record) {
    const { design: d, spec } = record;
    await Archive.ensureFonts(spec);
    const source = await texture(record), grade = Archive.gradeFor(spec.score);
    const [f, r] = await Promise.all([
      record.materials ? audienceFront(source, record.materials) : renderer ? depthAssets(source, decoratedSubject(source, d, grade.tier)).then((parts) => layeredFront(source, parts)) : source,
      Archive.composeBack(spec, {
        autograph: record.portrait?.autograph,
        stamp: record.materials?.stamp ? (await readAsset(record.materials.stamp, "\u5361\u80CC\u7F72\u540D")).img : null
      })
    ]);
    const hc = r.height.getContext("2d"), die = surface(1e3, 1400);
    rect(die, 0, 0, 1e3, 1400, "#676767");
    Archive.drawLogo(die, 500, 770, 700, "#000");
    hc.filter = "blur(2px)";
    Archive.drawLogo(hc, 500, 770, 700, "#000");
    hc.globalAlpha = 0.94;
    hc.filter = "blur(2px)";
    hc.globalCompositeOperation = "lighten";
    hc.drawImage(die.canvas, 0, 0);
    hc.filter = "none";
    hc.globalAlpha = 1;
    hc.globalCompositeOperation = "source-over";
    hc.strokeStyle = "#fff";
    hc.lineWidth = 5;
    hc.beginPath();
    hc.roundRect(34, 34, 932, 1332, 22);
    hc.stroke();
    if (!renderer) return { f, r, record, seal: Archive.composeSeal().canvas, dispose() {
    } };
    const ed = Archive.editionById(spec.editionId);
    const card = new Archive.Card({ front: f, back: r, seal: Archive.sealAssets(), tier: grade.tier, edition: ed, edgeColor: grade.tier >= 4 ? "#ddb66f" : ed.color });
    card.record = record;
    card.front.position.z = Archive.CARD_T / 2;
    card.back.position.z = -Archive.CARD_T / 2;
    card.edge.material[1].fragmentShader = card.edge.material[1].fragmentShader.replace(
      "gl_FragColor = vec4(c *",
      "float bevel = smoothstep(0.002,0.007,abs(vUv.y - 0.993)); c = mix(c*0.84,vec3(1.,.93,.77),.36*bevel); gl_FragColor = vec4(c *"
    );
    card.shared.uEmboss.value = 1.14;
    card.shared.uGlare.value = 0.095;
    const animated = d.b !== 3 && grade.tier >= 2;
    const fx = animated ? surface(450, 650) : surface(1, 1);
    const tex = new Archive.THREE.CanvasTexture(fx.canvas);
    tex.generateMipmaps = false;
    tex.minFilter = Archive.THREE.LinearFilter;
    card.textures.push(tex);
    if (animated) card.motion = (t) => {
      animateArt({ fx, i: d.i, book: d.b }, t);
      tex.needsUpdate = true;
    };
    bindMotion(card.front.material, tex);
    installRelief(card, f, d);
    return card;
  }
  const renderer = Archive.getRenderer();
  const scene3 = new Archive.THREE.Scene();
  const camera = new Archive.THREE.PerspectiveCamera(26, 1 / 1.4, 0.1, 30);
  const flat = renderer ? null : surface(900, 1260);
  const canvas = renderer ? renderer.domElement : flat.canvas;
  canvas.className = "model";
  camera.position.z = 0.7 * 1.24 / Math.tan(13 * pi / 180);
  let current = null;
  let backSide = false;
  let angle = 0;
  let spinFrom = 0;
  let spinTime = null;
  let ax = 0;
  let ay = 0;
  let xGoal = 0;
  let yGoal = 0;
  function encode(layer, quality) {
    return new Promise((ok, bad) => layer.canvas.toBlob((blob) => blob ? ok(blob) : bad(Error("\u5716\u6A94\u7DE8\u78BC\u5931\u6557\uFF0C\u8ACB\u5617\u8A66\u7E2E\u5C0F\u7ACB\u7E6A\u3002")), "image/webp", quality));
  }
  async function readAsset(blob, label2) {
    const url = URL.createObjectURL(blob), img = new Image();
    try {
      img.src = url;
      await img.decode();
    } catch {
      throw Error("\u5716\u6A94\u89E3\u78BC\u5931\u6557\u3002");
    } finally {
      URL.revokeObjectURL(url);
    }
    return { blob, label: label2, img };
  }
  function cardPrint(f, subject, withFrame) {
    const ctx = surface(f.w, f.h);
    ctx.scale(f.w / W, f.h / H);
    const inset = 0.0175;
    ctx.drawImage(f.bg, f.w * inset, f.h * inset, f.w * 0.965, f.h * 0.965, 0, 0, W, H);
    ctx.drawImage(subject, 0, 0, W, H);
    if (withFrame) ctx.drawImage(f.overlay, 0, 0, W, H);
    return ctx;
  }
  function decoratedSubject(f, design, level) {
    const ctx = surface(f.w, f.h);
    ctx.scale(f.w / W, f.h / H);
    ctx.drawImage(f.subject, 0, 0, W, H);
    ctx.globalAlpha = 0.32 + 0.68 * (level / 5);
    ctx.globalCompositeOperation = "source-atop";
    const color = design.color;
    ctx.fillStyle = line(ctx, 0, 280, 0, 800, "#ffdf9900", color + "16", color + "57");
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 540, W, H - 540);
    ctx.clip();
    for (let j = 0; j < 17; j++) {
      ctx.beginPath();
      ctx.ellipse(390, 473, 550, 192 + j * 8, -0.16, 0, pi);
      ctx.strokeStyle = j % 4 ? "#ffe9b52b" : "#ffebb97c";
      ctx.lineWidth = j % 4 ? 1 : 2;
      ctx.stroke();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "destination-in";
    const foot = design.b === 3 ? H : 873;
    ctx.fillStyle = line(ctx, 0, foot - 143, 0, foot, "#000", "#000", "#0000");
    ctx.fillRect(0, 0, W, H);
    return ctx.canvas;
  }
  function makeDepth(subject) {
    const base2 = surface(144, 208), blur = surface(144, 208);
    base2.drawImage(subject, 0, 0, 144, 208);
    base2.globalCompositeOperation = "source-in";
    base2.fillStyle = "#fff";
    base2.fillRect(0, 0, 144, 208);
    blur.fillStyle = "#000";
    blur.fillRect(0, 0, 144, 208);
    blur.filter = "blur(2px)";
    blur.drawImage(base2.canvas, 0, 0);
    return blur;
  }
  async function depthAssets(f, decorated) {
    return Promise.all([
      encode(cardPrint(f, decorated, false), 0.88).then((b) => readAsset(b, "\u5408\u6210\u5E95\u5716")),
      encode(makeDepth(decorated), 0.76).then((b) => readAsset(b, "\u7C21\u5316\u6DF1\u5EA6\u5716"))
    ]);
  }
  function layeredFront(f, [print, depth]) {
    return { ...f, bg: print.img, subject: depth.img, scenery: f.bg };
  }
  function bindMotion(mat, motionTexture) {
    mat.uniforms.tMotion = { value: motionTexture };
    mat.fragmentShader = "uniform sampler2D tMotion;\n" + mat.fragmentShader.replace(
      "col = col * (1.0 - ov.a) + ov.rgb;",
      "vec4 movingInk=texture2D(tMotion,uv); col=mix(col,movingInk.rgb,movingInk.a); col=col*(1.0-ov.a)+ov.rgb;"
    );
  }
  function traceries(design, level) {
    const c = surface(), tint = design.color;
    const metal2 = line(c, 0, 0, W, 50, "#956237", "#fff4bd", tint, "#fff8e2", "#b47448", "#fff3bb");
    const angular = design.b === 2;
    const rails = [[0, 3], [11, 1.5], [35, 1]].slice(0, level < 2 ? 1 : level < 4 ? 2 : 3);
    c.globalAlpha = [0.44, 0.58, 0.72, 0.85, 0.94, 1][level];
    c.lineJoin = "round";
    const jewel = (x, y, r) => {
      c.save();
      c.translate(x, y);
      const points = [];
      for (let i = 0; i < 8; i++) {
        const angle2 = i * pi / 4, rad = i % 2 ? 0.32 : 1;
        points.push([cos(angle2) * rad * r * 0.78, sin(angle2) * rad * r * 1.26]);
      }
      c.shadowColor = "#14081dcc";
      c.shadowBlur = 8;
      c.shadowOffsetY = 5;
      c.beginPath();
      points.forEach(([u, v]) => c.lineTo(u, v));
      c.closePath();
      c.fillStyle = "#46270c";
      c.fill();
      c.shadowColor = "transparent";
      const colors = ["#fff2be", "#985023", "#ffd78b", "#fff", tint, "#fff9d8", "#ad7835", "#fff"];
      points.forEach((p, k) => {
        c.beginPath();
        c.moveTo(0, 0);
        c.lineTo(...p);
        c.lineTo(...points[(k + 1) % 8]);
        c.closePath();
        c.fillStyle = colors[k];
        c.fill();
      });
      c.restore();
    };
    for (let side = 0; side < 2; side++) {
      c.save();
      c.translate(W * side, 0);
      c.scale(1 - 2 * side, 1);
      for (const [offset, weight] of rails) {
        c.beginPath();
        c.moveTo(-75, 290 + offset);
        if (angular) {
          c.lineTo(104, 560 + offset);
          c.lineTo(104, 597 + offset);
          c.lineTo(330, 750 + offset);
        } else c.bezierCurveTo(32, 610 + offset, 184, 715 + offset, 402, 786 + offset);
        c.strokeStyle = level === 0 ? tint : metal2;
        c.lineWidth = weight;
        c.stroke();
      }
      const x = side ? 119 : 99, y = side ? 328 : 440;
      if (level < 2) {
        jewel(130, 616, level ? 13 : 8);
        c.restore();
        continue;
      }
      c.beginPath();
      c.moveTo(x, -12);
      c.lineTo(x, y + 55);
      c.strokeStyle = "#ffeabaac";
      c.lineWidth = 1.6;
      c.stroke();
      jewel(x, y - 75, 7);
      jewel(x, y, side ? 27 : 22);
      jewel(x, y + 49, 6);
      if (level >= 3) jewel(173, 650, 20);
      if (level >= 4) jewel(220, 689, 8);
      c.restore();
    }
    return c.canvas;
  }
  function installRelief(card, f, design) {
    const mat = card.front.material;
    const sampler = (name, source) => {
      const tex = new Archive.THREE.CanvasTexture(source);
      tex.anisotropy = 4;
      card.textures.push(tex);
      mat.uniforms[name] = { value: tex };
    };
    sampler("tScenery", f.scenery);
    sampler("tFiligree", traceries(design, card.shared.uTier.value));
    mat.uniforms.uDepth = { value: 1 };
    mat.uniforms.uEmboss = { value: 1.14 };
    card.setDepth = (value) => {
      mat.uniforms.uDepth.value = value;
      mat.uniforms.uEmboss.value = 1.14 + value * 0.54;
    };
    mat.fragmentShader = mat.fragmentShader.replace("vec2 sUv = uv - par * 0.007;", `
    vec2 tilt=clamp(par,vec2(-1.0),vec2(1.0));
    float depth=texture2D(tSub,uv).r;
    vec2 sUv=uv+tilt*mix(0.014,-0.006,depth);
    depth=mix(depth,texture2D(tSub,sUv).r,0.45);
    bgUv=uv+tilt*mix(0.014,-0.006,depth);`).replace("vec4 sb = texture2D(tSub, sUv);", "vec4 sb = vec4(0.,0.,0.,depth);").replace("vec3 col = bg * (1.0 - sb.a) + sb.rgb;", "vec3 col = bg;").replace(
      /float a0 = min\(min\(texture2D\(tSub,[\s\S]*?float rim = clamp\(sb.a - a0, 0.0, 1.0\)/,
      "float rim = 1.6 * depth * (1.0-depth)"
    );
    if (!mat.fragmentShader.includes("float rim = 1.6")) throw Error("\u6DF1\u5EA6\u6750\u8CEA\u8F09\u5165\u5931\u6557");
    const original = mat.fragmentShader;
    mat.fragmentShader = `uniform sampler2D tScenery,tFiligree;
 uniform float uDepth;
 float windowAt(vec2 q){
  vec2 a=smoothstep(vec2(.008),vec2(.064),min(q,1.-q));
  return a.x*a.y;
 }
 ` + original.replace("vec4 sb = vec4(0.,0.,0.,depth);", `
  float strength=smoothstep(0.,.55,uDepth);
  vec2 ray=par*vec2(1.,1./1.4);
  ray/=sqrt(1.+dot(ray,ray)*.62);
  vec2 shift=ray*uDepth;
  vec2 hero=uv+.034*shift;
  vec2 farUv=(uv-.5)*(.965-.082*uDepth)+.5-.062*shift;
  vec2 trimUv=uv+.074*shift;
  float mask=smoothstep(.06,.88,texture2D(tSub,hero).r)*windowAt(hero);
  vec2 lamp=normalize(vec2(-.46,.76)+ray*.55)*vec2(1.,.714);
  vec2 drop=hero+(.032*lamp+.004*ray)*uDepth;
  float shadow=texture2D(tSub,drop,1.4).r;
  vec3 farColor=texture2D(tScenery,farUv).rgb;
  farColor*=1.-strength*(.12+.55*shadow);
  vec3 person=texture2D(tBg,hero).rgb;
  float outline=texture2D(tSub,hero-lamp*.012,1.).r;
  person=screen(person,vec3(1.,.84,.54)*max(0.,mask-outline)*.92*strength);
  bg=mix(bg,mix(farColor,person,mask),strength);
  depth=mix(depth,mask,strength);
  bgUv=mix(bgUv,farUv,strength);
  vec4 sb=vec4(0.,0.,0.,depth);`).replace("vec4 movingInk=texture2D(tMotion,uv);", `
  vec4 movingInk=texture2D(tMotion,uv+.044*shift);
  movingInk.a*=mix(1.,windowAt(uv+.044*shift),strength);`).replace("col=col*(1.0-ov.a)+ov.rgb;", `
  vec4 trim=texture2D(tFiligree,trimUv);
  float trimShadow=texture2D(tFiligree,trimUv+lamp*.024*uDepth,2.).a;
  float innerShadow=texture2D(tOv,uv+.017*lamp*uDepth,1.5).a;
  float innerLip=texture2D(tOv,uv+.008*ray*uDepth).a;
  col*=1.-strength*(.34*innerShadow+.35*innerLip+.46*trimShadow);
  float sparkle=pow(.5+.5*cos(32.*trimUv.x+18.*trimUv.y+ray.x*13.-ray.y*9.),6.);
  col=mix(col,trim.rgb*(.93+.72*sparkle*(uTier*.2)),strength*trim.a*windowAt(trimUv));
  col=col*(1.-ov.a)+ov.rgb;`).replace("col = applyEmboss(col, emboss(uv, par), fcol, tier);", `
  float plate=texture2D(tHeight,uv).r;
  float contact=texture2D(tHeight,uv+lamp*.0045*uDepth).r;
  float sidewall=texture2D(tHeight,uv+shift*.005).r;
  col*=1.-strength*clamp(max(contact,sidewall)-plate,0.,.76)*.72;
  col=applyEmboss(col,emboss(uv,par),fcol,tier);`).replace("float wash =", "float wash = (1.-.48*strength)*").replace("float patt =", "float patt = (1.-.37*strength)*");
    if (!mat.fragmentShader.includes("float innerLip=") || !mat.fragmentShader.includes("float strength=")) throw Error("\u666F\u6DF1\u6750\u8CEA\u8F09\u5165\u5931\u6557");
  }
  const SFX = window.SFX;
  let hostMode = "idle";
  let previewHost = null;
  let previewCallbacks = null;
  let theatreCallbacks = null;
  let isObsMode = false;
  {
    const bindLabel = (item, field, key) => {
      const original = item[field];
      Object.defineProperty(item, field, {
        enumerable: true,
        configurable: true,
        get: () => cardText(key, original)
      });
    };
    series.forEach((s, i) => bindLabel(s, "title", "series." + i));
    for (const d of catalogue) {
      bindLabel(d, "title", "design." + d.code);
      if (d.song) bindLabel(d, "song", "sampleSong." + d.code);
      if (d.voice) bindLabel(d, "voice", "sampleVoice." + d.id);
    }
    for (const g of Archive.GRADES) {
      bindLabel(g, "label", g.id === "LR" ? "series.0" : "rarity." + g.id);
      bindLabel(g, "material", "material." + g.id);
    }
    for (const e of Archive.EDITIONS) bindLabel(e, "name", "edition." + e.id);
  }
  let depthValue = 100;
  let keyTilt = false;
  let inspectZoom = 1;
  let drag = null;
  let moving = false;
  let locked = false;
  let previewJob = 0;
  let theatreJob = 0;
  let rafId = 0;
  let automatic = false;
  let session = "";
  let releaseSent = false;
  let lastMove = 0;
  let lastTilt = "";
  let lastPose = "";
  let remote = null;
  let initPromise = null;
  const assetCache = /* @__PURE__ */ new Map();
  function getHostSize(el) {
    const r = el.getBoundingClientRect();
    return { w: Math.max(1, r.width || el.clientWidth || 300), h: Math.max(1, r.height || el.clientHeight || 420) };
  }
  function fitModel() {
    if (!current) return;
    let w = 260;
    if (hostMode === "preview" && previewHost) {
      const sz = getHostSize(previewHost);
      w = Math.min(sz.h / 1.4, sz.w) / 1.18;
    } else if (hostMode === "theatre" && $("stage")) {
      w = Math.max(120, $("stage").clientWidth || 320);
    }
    const normalWidth = Math.round(w * 1.24 * Math.min(2, Math.max(1.45, devicePixelRatio || 1)));
    const dw = Math.max(inspectZoom > 1 ? 1240 : 120, normalWidth);
    if (renderer && canvas.width !== dw) renderer.setSize(dw, Math.round(dw * 1.4), false);
    canvas.style.width = w * 1.24 + "px";
    canvas.style.height = w * 1.24 * 1.4 + "px";
  }
  function place(card, target) {
    if (current !== card) {
      current?.dispose();
      current = card;
      if (renderer) scene3.add(card.group);
    }
    setDesign(card.record);
    ax = ay = xGoal = yGoal = 0;
    keyTilt = false;
    spinTime = null;
    angle = backSide ? pi : 0;
    if (target) target.append(canvas);
    fitModel();
    if (renderer) {
      card.setDepth(depthValue / 100);
      card.useSeal(hostMode === "theatre" && mode === "opening");
    }
    dirty = true;
  }
  function renderModel(t, x, y, z = 0, seal = false) {
    if (!current) return;
    if (renderer) {
      camera.position.z = 0.7 * 1.24 / Math.tan(13 * pi / 180) * (1 + 0.142 * Math.abs(sin(y)) + 0.08 * Math.abs(sin(x)));
      current.group.rotation.set(x, y, z, "XYZ");
      current.time = t;
      current.shared.uLight.value.set(-ay * 0.42, ax * 0.45);
      current.useSeal(seal);
      if (tier >= 2 && cos(y) > 0 && current.motion) current.motion(t);
      if (seal) {
        current.sealMat.uniforms.uRainbow.value = tier === 5 ? 1 : 0;
        current.sealMat.uniforms.uGlow.value = 0.09 + 0.07 * cos(t * 5);
      }
      renderer.render(scene3, camera);
    } else {
      flat.clearRect(0, 0, 900, 1260);
      flat.save();
      flat.translate(450, 630);
      flat.scale(Math.max(0.012, Math.abs(cos(y))), 1);
      const sources = cos(y) < 0 ? [seal ? current.seal : current.r.canvas] : [current.f.bg, current.f.subject, current.f.overlay];
      for (const src of sources) flat.drawImage(src, -363, -508, 726, 1016);
      flat.restore();
    }
  }
  function resizeTheatre() {
    if (hostMode !== "theatre") return;
    const rootEl = $("root");
    const stageEl = $("stage");
    if (!rootEl || !stageEl) return;
    const rr = rootEl.getBoundingClientRect();
    width = Math.max(1, Math.round(rr.width || innerWidth));
    height = Math.max(1, Math.round(rr.height || innerHeight));
    dp = Math.min(devicePixelRatio || 1, 1.65);
    for (const c of [env, spark]) {
      if (!c) continue;
      c.canvas.width = Math.round(width * dp);
      c.canvas.height = Math.round(height * dp);
      c.setTransform(dp, 0, 0, dp, 0, 0);
    }
    const b = stageEl.getBoundingClientRect();
    stageW = b.width || 360;
    stageX = b.x - rr.x + b.width / 2;
    stageY = b.y - rr.y + b.height / 2;
    branches = null;
    if (!isObsMode && env) {
      base = surface(Math.round(width * dp), Math.round(height * dp));
      base.scale(dp, dp);
      const c = base, x = width / 2, y = height * 0.53, s = Math.min(height, width * 1.26);
      rect(c, 0, 0, width, height, "#0c0b0a");
      halo(c, x, y, s * 0.72, "#4a301a88");
      const r = random(98);
      for (let n = 0; n < 41; n++) {
        const p = r() * width;
        c.beginPath();
        c.moveTo(p, 0);
        c.lineTo(p + width * r() * 0.09, 0);
        c.lineTo(p + (p - x) * 0.75, height * 0.86);
        paint(c, line(c, 0, 0, 0, height * 0.75, "#d9ad7511", "#d4a87200"));
      }
      for (let j = 0; j < 15; j++) {
        c.beginPath();
        c.ellipse(x, y + s * 0.37, width * (0.27 + j * 0.031), s * (0.042 + j * 33e-4), 0, pi, 2 * pi);
        paint(c, null, j % 5 === 0 ? "#f2c56e45" : "#f5c26715", 0.8);
      }
      for (let j = 0; j < 640; j++) {
        const a = r() * tau, dx = s * (0.32 + 0.45 * r()) * cos(a), dy = s * (0.29 + 0.15 * r()) * sin(a);
        disc(c, x + dx, y + dy, 0.2 + 1.4 * r() ** 4, "#e2b66266");
      }
      for (let j = 0; j < 5; j++) {
        c.beginPath();
        c.ellipse(x, y, s * (0.56 + j * 0.024), s * (0.36 + j * 9e-3), -0.22, 0, tau);
        paint(c, null, "#f2cc7414", 0.8);
      }
    }
    fitModel();
    dirty = true;
  }
  function applyObsLayout(layout) {
    const rootEl = $("root");
    if (!rootEl || !layout) return;
    if (Number.isFinite(layout.x)) rootEl.style.setProperty("--obs-x", String(layout.x));
    if (Number.isFinite(layout.y)) rootEl.style.setProperty("--obs-y", String(layout.y));
    if (Number.isFinite(layout.scale)) rootEl.style.setProperty("--obs-scale", String(layout.scale));
    if (hostMode === "theatre") resizeTheatre();
  }
  function buildRelayStartPayload(record, { play = true, auto = false } = {}) {
    if (record.portrait && !record.portrait.assetId) {
      theatreCallbacks?.onNotice?.(cardText("reveal.savePortrait", "\u81E8\u6642\u7ACB\u7E6A\u50C5\u5728\u63A7\u53F0\u8A66\u62BD\u3002\u8ACB\u5148\u5132\u5B58\u5F62\u8C61\uFF0C\u518D\u540C\u6B65\u5230 OBS\u3002"));
      return null;
    }
    const { assetId, autographId, zoom, x, y } = record.portrait || {};
    const body = record.official ? { id: record.official } : {
      card: {
        spec: { ...record.spec, sample: true, signature: record.portrait?.signature || "" },
        portrait: assetId ? { assetId, autographId, zoom, x, y } : null
      }
    };
    const payload = { ...body, depth: depthValue, auto: !!auto };
    if (!play) payload.play = false;
    return payload;
  }
  function startInspectRelay(record) {
    if (isObsMode || hostMode !== "theatre" || !record) return false;
    stopRelay();
    const payload = buildRelayStartPayload(record, { play: false, auto: false });
    if (!payload) return false;
    session = crypto.randomUUID?.() || Date.now() + "-" + Math.random();
    lastMove = 0;
    lastTilt = "";
    emitRelay("start", payload);
    if (backSide) emitRelay("flip", { back: true });
    return true;
  }
  function isRelaying() {
    return !!session;
  }
  function emitRelay(kind, data = {}) {
    if (!session || isObsMode) return;
    theatreCallbacks?.onRelay?.({ kind, session, t: performance.now() - drawTime, ...data });
  }
  function stopRelay() {
    if (session) {
      emitRelay("stop");
      session = "";
    }
  }
  function announce(msg) {
    theatreCallbacks?.onStatus?.(msg);
  }
  const tear = {
    progress: 0,
    owner: null,
    waiting: false,
    auto: null,
    released: null,
    velocity: 0,
    bend: 0,
    last: 0,
    lastFrame: 0,
    grip: 0,
    origin: 0,
    anchor: 0,
    originY: 0,
    span: 1,
    reset() {
      this.detach();
      this.progress = 0;
      this.velocity = 0;
      this.grip = 0;
      this.bend = 0;
      this.waiting = false;
      this.auto = null;
      this.released = null;
      this.last = 0;
      this.lastFrame = 0;
      if ($("seam")) $("seam").hidden = true;
      if ($("manual")) $("manual").hidden = true;
      if ($("root")) delete $("root").dataset.rip;
    },
    detach() {
      const id = this.owner;
      this.owner = null;
      const seam = $("seam");
      if (id != null && seam && seam.hasPointerCapture(id)) seam.releasePointerCapture(id);
    },
    wait() {
      this.waiting = true;
      if ($("manual")) $("manual").hidden = false;
      if ($("seam")) $("seam").hidden = false;
      if ($("root")) $("root").dataset.rip = "ready";
      this.hint();
      announce(cardText("reveal.tearGuide", "\u6309\u4F4F\u5C01\u53E3\u5411\u53F3\u6495\u958B\uFF0C\u4E5F\u53EF\u9078\u64C7\u81EA\u52D5\u6495\u958B\u3002"));
      $("automatic")?.focus?.({ preventScroll: true });
    },
    hint() {
      const held = this.owner != null, cut = this.progress;
      if ($("message")) $("message").textContent = held ? cardText("reveal.tearRight", "\u5411\u53F3\u6495\u958B") : cut ? cardText("reveal.tearContinue", "\u6309\u4F4F\u88C2\u53E3\uFF0C\u7E7C\u7E8C\u5F80\u53F3\u6495") : cardText("reveal.tearStart", "\u6309\u4F4F\u5C01\u53E3\uFF0C\u5F80\u53F3\u6495\u958B");
      if ($("percent")) $("percent").textContent = cut > 0 ? Math.floor(cut * 100) + "%" : "";
      const seam = $("seam");
      if (seam) {
        seam.style.setProperty("--cut", 2 + cut * 96 + "%");
        seam.style.setProperty("--height", 11.8 + 1.7 * cut + "%");
        seam.classList.toggle("held", held);
      }
    },
    down(e) {
      if (!this.waiting || this.owner !== null || !e.isPrimary || e.button !== 0) return;
      e.preventDefault();
      this.owner = e.pointerId;
      $("seam")?.setPointerCapture?.(e.pointerId);
      const b = $("stage").getBoundingClientRect();
      this.origin = e.clientX;
      this.anchor = this.progress;
      this.originY = e.clientY;
      this.span = Math.min(0.96 * b.width, Math.max(0.22 * b.width, (b.right - e.clientX + 3) / Math.max(0.03, 1 - this.anchor)));
      this.last = performance.now();
      this.velocity = 0;
      this.hint();
      if (!isObsMode) SFX.pinch(this.progress);
    },
    move(e) {
      if (!this.waiting || this.owner !== e.pointerId) return;
      const now = performance.now(), dt = Math.max(1e-3, (now - this.last) / 1e3);
      this.bend = Math.max(-1, Math.min(1, (e.clientY - this.originY) / (stageW * 0.23)));
      const goal = clamp(this.anchor + (e.clientX - this.origin) / this.span);
      if (goal <= this.progress) return;
      this.advance(goal, dt, now);
    },
    advance(goal, dt, now) {
      const dx = goal - this.progress;
      if (dx <= 0) return;
      const speed = Math.min(7, dx / Math.min(dt, 0.08));
      this.velocity += (speed - this.velocity) * (1 - Math.exp(-dt * 76));
      this.last = now;
      this.progress = goal > 0.982 ? 1 : goal;
      if (!isObsMode) SFX.pull(this.progress, this.velocity);
      this.hint();
      if (this.progress === 1) {
        this.waiting = false;
        this.released = now;
        this.detach();
        this.auto = null;
        if ($("seam")) $("seam").hidden = true;
        if ($("manual")) $("manual").hidden = true;
        if ($("root")) delete $("root").dataset.rip;
        announce(cardText("reveal.opened", "\u5361\u5305\u5DF2\u6495\u958B"));
        if (!isObsMode) SFX.release(book % 3, this.velocity, tier);
        $("skip")?.focus?.({ preventScroll: true });
      }
    },
    pause(e) {
      if (this.owner === null || e?.pointerId != null && e.pointerId !== this.owner) return;
      if (e?.type === "pointerup") this.move(e);
      if (this.owner === null) return;
      this.detach();
      this.velocity = 0;
      this.hint();
      if (!isObsMode) SFX.pause();
    },
    automatic() {
      if (!this.waiting || this.auto) return;
      this.pause();
      if (!isObsMode) SFX.pinch(this.progress);
      const now = performance.now();
      announce(cardText("reveal.opening", "\u6B63\u5728\u6495\u958B\u5361\u5305"));
      this.auto = { at: now, from: this.progress, duration: Math.max(240, (1 - this.progress) * 890) };
      this.waiting = false;
      this.last = now;
      if ($("manual")) $("manual").hidden = true;
      if ($("seam")) $("seam").hidden = true;
      if ($("root")) delete $("root").dataset.rip;
      $("skip")?.focus?.({ preventScroll: true });
    },
    clock(ms) {
      const elapsed = Math.max(0, (ms - drawTime) / 1e3);
      if (isObsMode) {
        if (this.released != null) return 3.37 + Math.max(0, ms - this.released) / 1e3;
        return elapsed < 2.04 ? elapsed : 2.04 + Math.min(0.43, (elapsed - 2.04) * 0.77) + this.progress * 0.865;
      }
      if (elapsed < 2.04 && !this.waiting && this.released == null) return elapsed;
      const dt = Math.max(1e-3, Math.min(0.08, (ms - this.lastFrame) / 1e3));
      this.lastFrame = ms;
      if (this.released == null && !this.waiting && !this.auto) this.wait();
      if (automatic && this.waiting) this.automatic();
      if (this.auto) {
        const { at, from, duration } = this.auto, p = clamp((ms - at) / duration);
        this.advance(from + (1 - from) * (0.42 * p + 0.58 * smooth(p)), dt, ms);
      }
      const holding = this.owner != null || this.auto != null;
      this.grip += ((holding ? 1 : 0) - this.grip) * (1 - Math.exp(-dt * 24));
      if (!holding) this.bend *= Math.exp(-dt * 12);
      if (ms - this.last > 38) this.velocity *= Math.exp(-dt * 36);
      const real = this.released != null ? 3.37 + Math.max(0, ms - this.released) / 1e3 : 2.04 + Math.min(0.43, (elapsed - 2.04) * 0.77) + this.progress * 0.865;
      if (session && !releaseSent && (real >= 2.04 && ms - lastMove >= 40 || this.released != null)) {
        lastMove = ms;
        releaseSent = this.released != null;
        const pose = [this.progress, this.grip, this.bend, this.velocity].map((v) => v.toFixed(4)).join(",");
        if (releaseSent || pose !== lastPose) {
          lastPose = pose;
          emitRelay(releaseSent ? "release" : "move", {
            p: this.progress,
            grip: this.grip,
            bend: this.bend,
            velocity: this.velocity
          });
        }
      }
      return real;
    }
  };
  function resetInspectZoom() {
    if (inspectZoom === 1) return;
    inspectZoom = 1;
    const style = $("mount").style;
    style.transform = style.transformOrigin = style.pointerEvents = "";
    if ($("stamp")) $("stamp").style.visibility = "";
    theatreCallbacks?.onZoom?.(1);
  }
  function aimInspectZoom(x, y) {
    const percent = (n) => Math.min(1, Math.max(0, n)) * 100 + "%";
    $("mount").style.transformOrigin = percent(x) + " " + percent(y);
    keyTilt = false;
    xGoal = yGoal = 0;
  }
  function setInspectZoom(scale, x, y) {
    if (hostMode !== "theatre" || mode !== "focus" || locked || !current || isObsMode) return;
    if (scale <= 1.001) {
      if (inspectZoom > 1) {
        resetInspectZoom();
        fitModel();
      }
      return;
    }
    const initial = inspectZoom === 1;
    inspectZoom = Math.min(3, scale);
    const style = $("mount").style;
    style.pointerEvents = "auto";
    style.transform = "scale(" + inspectZoom + ")";
    if ($("stamp")) $("stamp").style.visibility = "hidden";
    aimInspectZoom(x, y);
    if (initial) fitModel();
    theatreCallbacks?.onZoom?.(inspectZoom);
  }
  function cancelSpin() {
    drag = null;
    xGoal = yGoal = 0;
  }
  function bindSpin(el, allowZoom = false) {
    if (!el) return () => {
    };
    const onWheel = (e) => {
      if (hostMode !== "theatre" || mode !== "focus" || locked || drag || !current || e.ctrlKey || e.metaKey || !e.deltaY || e.target.closest("button")) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? r.height : 1;
      const step = Math.min(0.35, Math.max(-0.35, -e.deltaY * unit * 2e-3));
      setInspectZoom(
        inspectZoom * Math.exp(step),
        (e.clientX - r.left) / Math.max(1, r.width),
        (e.clientY - r.top) / Math.max(1, r.height)
      );
    };
    const onDown = (e) => {
      if (hostMode === "theatre" && mode === "opening" || e.button !== 0 || e.target.closest("button")) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, start: ay };
      el.setPointerCapture?.(e.pointerId);
      moving = false;
    };
    const onMove = (e) => {
      if (hostMode === "theatre" && mode === "opening") return;
      const r = el.getBoundingClientRect();
      keyTilt = false;
      if (drag) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        moving = moving || Math.hypot(dx, dy) > 5;
        yGoal = drag.start + dx * 4.5 / Math.max(1, r.width);
        xGoal = Math.max(-0.6, Math.min(0.6, dy * 2 / Math.max(1, r.height)));
      } else if (allowZoom && inspectZoom > 1) {
        aimInspectZoom((e.clientX - r.left) / Math.max(1, r.width), (e.clientY - r.top) / Math.max(1, r.height));
      } else {
        yGoal = ((e.clientX - r.left) / Math.max(1, r.width) - 0.5) * 1.24;
        xGoal = ((e.clientY - r.top) / Math.max(1, r.height) - 0.5) * 0.88;
      }
    };
    const onUp = (e) => {
      if (!drag || drag.id !== e.pointerId) return;
      if (!moving) flipCurrent();
      else if (cos(ay) < 0) {
        angle += ay;
        ay = 0;
        flipCurrent();
      }
      drag = null;
      xGoal = yGoal = 0;
    };
    const onLeave = () => {
      if (!drag) xGoal = yGoal = 0;
    };
    const onCancel = cancelSpin;
    if (allowZoom) el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointerleave", onLeave);
    el.addEventListener("pointercancel", onCancel);
    return () => {
      if (allowZoom) el.removeEventListener("wheel", onWheel);
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointerleave", onLeave);
      el.removeEventListener("pointercancel", onCancel);
    };
  }
  function flipCurrent() {
    if (!current || locked || hostMode === "theatre" && mode === "opening") return;
    keyTilt = false;
    spinFrom = angle;
    backSide = !backSide;
    spinTime = performance.now();
    if (!isObsMode) SFX.flip();
    if (hostMode === "theatre") {
      emitRelay("flip", { back: backSide });
      theatreCallbacks?.onState?.(mode, current.record, backSide);
    } else if (hostMode === "preview") {
      previewCallbacks?.onFlip?.(backSide);
    }
    announce(backSide ? cardText("reveal.back", "\u6210\u7E3E\u5361\u80CC") : cardText("reveal.front", "\u6B63\u9762"));
  }
  function theatreStamp(record) {
    const d = artData(record);
    const { variant, source } = record.spec;
    const limited = source === "audience" && variant?.limit > 0;
    const serial = limited ? String(variant.number).padStart(String(variant.limit).length, "0") + "/" + variant.limit : d.serial;
    const kind = variant?.hidden ? cardText("variant.hidden", "\u96B1\u85CF\u6B3E") : limited ? cardText("variant.limited", "\u9650\u5B9A") : "";
    return [kind, d.title, d.grade, d.score, serial].filter(Boolean).join("\u3000\xB7\u3000");
  }
  if (window.I18n) window.addEventListener("i18n:change", () => {
    if (hostMode === "theatre" && mode === "focus" && current && $("stamp")) {
      $("stamp").textContent = theatreStamp(current.record);
    }
  });
  function finishTheatre(skip) {
    if (hostMode !== "theatre") return;
    const wasOpening = mode === "opening";
    if (wasOpening && !isObsMode) emitRelay("finish");
    tear.reset();
    if (skip && !isObsMode) SFX.stop();
    mode = "focus";
    if ($("root")) $("root").dataset.mode = "focus";
    if ($("mount")) $("mount").style.cssText = "";
    if (spark) spark.clearRect(0, 0, width, height);
    fitModel();
    if (current) {
      const { variant } = current.record.spec;
      const stampText = theatreStamp(current.record);
      if ($("stamp")) {
        $("stamp").style.cssText = "";
        $("stamp").textContent = stampText;
        if (variant?.hidden && wasOpening && !skip && !reduce.matches) {
          $("stamp").animate?.([
            { opacity: 0, translate: "0 6px", textShadow: "0 0 20px #ffdf85" },
            { opacity: 1, translate: "0 0", textShadow: "0 0 8px #ffdf85", offset: 0.48 },
            { opacity: 1, translate: "0 0", textShadow: "0 0 0 transparent" }
          ], { duration: 950, easing: "ease-out" });
        }
      }
      announce(stampText);
      if (wasOpening && !isObsMode) theatreCallbacks?.onReveal?.(current.record);
      theatreCallbacks?.onState?.("focus", current.record, backSide);
    }
    dirty = true;
  }
  function openingStep(t, real = t) {
    const mountEl = $("mount");
    const scoreEl = $("score");
    const caseEl = $("case");
    const stampEl = $("stamp");
    const meterEl = $("meter");
    const d = cards[active];
    const rise = out(seg(t, 0, 1.12));
    const lift = out(seg(real, 3.56, 4.53));
    const flip = smooth(seg(t, 5.08, 5.78));
    const settle = out(seg(t, 5.48, 6.25));
    if (scoreEl) {
      scoreEl.style.opacity = 1 - seg(t, 1.26, 1.62);
      scoreEl.style.transform = "scale(" + (1 + 0.08 * rise - 0.29 * smooth(seg(t, 1.18, 1.6))) + ")";
      if (t < 1.65) {
        const strong = scoreEl.querySelector("strong");
        if (strong) strong.textContent = (rise * d.score).toFixed(2);
        if (meterEl) {
          for (const [j, bar] of [...meterEl.children].entries()) {
            bar.style.height = 8 + (1 - Math.abs(24 - j) / 25) * 85 * pow(sin(j * 0.34 + t * 10), 2) + "%";
          }
        }
      }
    }
    if (caseEl) caseEl.style.opacity = seg(real, 1.34, 1.61) * (1 - seg(real, 4.32, 4.47));
    const cy = 0.07 - 0.159 * lift + 0.089 * smooth(seg(real, 4.26, 4.57));
    const zoom = 0.765 + 0.185 * smooth(seg(real, 4.26, 4.61));
    if (real >= 1.33 && real <= 4.48 && renderPouch) {
      renderPouch(real, tear.progress, tear.grip, tear.bend, tear.velocity, cy, zoom);
    }
    const change = smooth(seg(t, 3.8, 4.63)), hush = seg(t, 4.67, 4.91);
    if (mountEl) {
      mountEl.style.opacity = 1;
      mountEl.style.visibility = real < 3.37 ? "hidden" : "visible";
      mountEl.style.transform = "translateY(" + cy * 900 / 13 + "%) rotateZ(" + -3 * sin(pi * flip) + "deg) scale(" + (zoom + change * 0.05 + (-hush + 2 * flip - settle) * (0.042 + 0.0156 * tier)) + ")";
      mountEl.style.filter = t < 5.36 ? "saturate(" + (1 + change * 0.5) + ") brightness(" + (1 + change * 0.28 - hush * 0.44) + ")" : "none";
    }
    if (real >= 3.37) renderModel(real, -0.14 * sin(pi * flip), pi + pi * flip + 0.15 * sin(pi * settle), 0, flip < 0.5);
    if (stampEl) {
      stampEl.textContent = t > 6.32 ? d.grade + "\u3000\xB7\u3000" + d.foil + "   \xB7   " + d.serial : "";
      stampEl.style.opacity = seg(t, 6.32, 6.57);
      stampEl.style.transform = "scale(" + (1.45 - 0.45 * out(seg(t, 6.32, 6.65))) + ")";
    }
    if (spark) sparks(t);
    if (t >= 7.1) finishTheatre(false);
  }
  function tick(ms) {
    rafId = requestAnimationFrame(tick);
    if (!current || document.hidden || hostMode === "idle") return;
    if (!dirty && ms - lastTime < 30) return;
    if (hostMode === "preview" && previewHost) {
      const r = previewHost.getBoundingClientRect();
      if (!dirty && (r.width === 0 || r.bottom < 0 || r.top > innerHeight)) return;
    }
    lastTime = ms;
    dirty = false;
    const t = reduce.matches ? 0 : ms / 1e3;
    if (hostMode === "theatre" && mode === "opening") {
      const real = tear.clock(ms);
      const v = real - 0.89 * seg(real, 1.8, 3.76) + Math.max(0, real - 4.55) * (grades[tier].speed - 1);
      if (reduce.matches && tear.released != null) {
        finishTheatre(true);
        return;
      }
      if (!isObsMode && env && base) scene(t, v);
      openingStep(v, real);
      return;
    }
    if (hostMode === "theatre" && mode === "focus" && !isObsMode) {
      if (env && base) scene(t, 0);
      if (session && ms - lastMove >= 40) {
        const key = xGoal + "," + yGoal;
        if (lastTilt !== key) {
          lastTilt = key;
          lastMove = ms;
          emitRelay("tilt", { x: xGoal, y: yGoal });
        }
      }
    }
    if (spinTime != null) {
      const f = reduce.matches ? 1 : smooth(seg(ms - spinTime, 0, 640));
      angle = spinFrom + (Number(backSide) * pi - spinFrom) * f;
      if (f >= 1) spinTime = null;
    }
    ax += (xGoal - ax) * 0.23;
    ay += (yGoal - ay) * 0.23;
    const sway = keyTilt || drag || inspectZoom > 1 ? 0 : 1;
    renderModel(t, ax + sway * 0.045 * sin(t * 0.76), angle + ay + sway * 0.147 * sin(t * 0.83), sway * 0.015 * cos(t * 0.75), false);
  }
  function ensureLoop() {
    if (!rafId) rafId = requestAnimationFrame(tick);
  }
  function init() {
    if (initPromise) return initPromise;
    initPromise = (async () => {
      const chars = catalogue.map((d) => d.title).join("") + cardText("reveal.title", "\u6F14\u5531\u6536\u85CF\u5361");
      await Promise.all([
        Archive.prepareBrand(),
        document.fonts.load('900 44px "Noto Serif TC"', chars).catch(() => {
        }),
        ...portraits.map(async (id) => {
          if (images.has(id)) return;
          const img = new Image();
          img.src = ASSET_BASE + "art/" + id + ".webp";
          await img.decode();
          images.set(id, img);
        })
      ]);
      ready = true;
      ensureLoop();
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
    return initPromise;
  }
  function cachedImage(key, load) {
    if (!assetCache.has(key)) {
      if (assetCache.size >= 6) assetCache.delete(assetCache.keys().next().value);
      const task = load().catch((e) => {
        if (assetCache.get(key) === task) assetCache.delete(key);
        throw e;
      });
      assetCache.set(key, task);
    }
    return assetCache.get(key);
  }
  async function resolvePortrait(p, code, loadAsset) {
    if (!p?.assetId) return p?.img ? { ...p, ...p.overrides?.[code] || {} } : null;
    const id = p.assetId;
    const [{ img, transparent }, autograph] = await Promise.all([
      cachedImage(id, async () => decodePortrait(await loadAsset(id))),
      p.autographId ? cachedImage("ink:" + p.autographId, async () => (await readAsset(await loadAsset(p.autographId), "\u624B\u5BEB\u7C3D\u540D")).img) : null
    ]);
    return { img, transparent, autographId: p.autographId, autograph, assetId: id, zoom: p.zoom ?? 1, x: p.x ?? 0, y: p.y ?? 0, ...p.overrides?.[code] || {} };
  }
  async function unpackCard(card, loadAsset) {
    await init();
    const idx = catalogue.findIndex((d) => d.code === card.spec.seriesId);
    if (idx < 0) throw Error(cardText("reveal.needsUpdate", "\u6B64\u6B3E\u9700\u8981\u8F03\u65B0\u7684\u5361\u518A\u7248\u672C\u3002"));
    const design = catalogue[idx];
    const portrait2 = card.portrait ? await resolvePortrait(card.portrait, design.code, loadAsset) : null;
    return {
      idx,
      design,
      portrait: portrait2,
      key: card.id || "preview",
      official: card.id || null,
      spec: { ...card.spec, signature: card.portrait?.signature || card.spec.signature || "" }
    };
  }
  function buildPreviewRecord({
    designIdx = 4,
    song = cardText("sampleSong", "\u591C\u884C\u983B\u7387"),
    singer = cardText("singer", "\u6F14\u5531\u8005"),
    key = "0",
    score = 97.4,
    stats = null,
    portrait: portrait2 = null,
    signature = "",
    editionId = null,
    number = 0,
    sample = true,
    achievements = [],
    mintId = "SIM00001"
  } = {}) {
    const idx = Math.max(0, Math.min(catalogue.length - 1, designIdx));
    const design = catalogue[idx];
    const scoreVal = Archive.normaliseScore(score);
    const statArr = Array.isArray(stats) && stats.length === 3 ? stats.slice() : Archive.detailsFromTotal(scoreVal, song);
    const g = Archive.gradeFor(scoreVal);
    const ed = editionId ? Archive.editionById(editionId) : Archive.EDITIONS[g.tier];
    const spec = Archive.makeSpec({
      song: String(song || "").trim() || cardText("sampleUntitled", "\u7121\u984C"),
      singer: String(singer || "").trim() || cardText("singer", "\u6F14\u5531\u8005"),
      key: String(key || "0"),
      score: scoreVal,
      stats: statArr,
      seriesId: design.code,
      editionId: ed.id,
      number,
      seed: 277 + idx,
      sample,
      achievements,
      mintId,
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    });
    const sig = signature || portrait2?.signature || "";
    if (sig) spec.signature = sig;
    const resolvedPortrait = portrait2 ? { ...portrait2, ...portrait2.overrides?.[design.code] || {} } : null;
    return { idx, design, spec, portrait: resolvedPortrait };
  }
  function cardText(key, fallback) {
    const i18n = globalThis.window?.I18n;
    return i18n?.catalogs?.[i18n.current()]?.["practice.cards." + key] || fallback;
  }
  async function renderThumb(targetCanvas, record, back = false) {
    await init();
    if (back) {
      const face = await Archive.composeBack(record.spec, { autograph: record.portrait?.autograph }, 0.6);
      targetCanvas.width = face.canvas.width;
      targetCanvas.height = face.canvas.height;
      targetCanvas.getContext("2d").drawImage(face.canvas, 0, 0);
      return;
    }
    const f = await texture(record, true);
    targetCanvas.width = 320;
    targetCanvas.height = 448;
    const ctx = targetCanvas.getContext("2d");
    for (const src of [f.bg, f.subject, f.overlay]) ctx.drawImage(src, 0, 0, targetCanvas.width, targetCanvas.height);
  }
  async function renderShareFront(targetCanvas, spec, print) {
    const { mintId, ...frontSpec } = spec;
    const record = await unpackCard({ spec: frontSpec });
    await Archive.ensureFonts(frontSpec);
    const f = await texture(record);
    const baked = print ? (await readAsset(print, "\u5408\u6210\u5E95\u5716")).img : null;
    const w = targetCanvas.width = baked ? baked.naturalWidth : f.w;
    const h = targetCanvas.height = baked ? baked.naturalHeight : f.h;
    const ctx = targetCanvas.getContext("2d");
    for (const src of baked ? [baked, f.overlay] : [f.bg, f.subject, f.overlay]) {
      ctx.drawImage(src, 0, 0, w, h);
    }
  }
  let unbindPreviewSpin = null;
  let unbindPreviewKey = null;
  let previewResizeObs = null;
  function unmountPreview() {
    previewJob++;
    unbindPreviewSpin?.();
    unbindPreviewSpin = null;
    unbindPreviewKey?.();
    unbindPreviewKey = null;
    previewResizeObs?.disconnect?.();
    previewResizeObs = null;
    if (hostMode === "preview") {
      current?.dispose();
      current = null;
      hostMode = "idle";
      mode = "gallery";
    }
    previewHost = null;
    previewCallbacks = null;
  }
  function mountPreview(hostEl, callbacks = {}) {
    unmountPreview();
    if (!hostEl) return;
    previewHost = hostEl;
    previewCallbacks = callbacks;
    hostMode = "preview";
    mode = "gallery";
    unbindPreviewSpin = bindSpin(hostEl);
    const onKey = (e) => {
      if (hostMode !== "preview" || e.target !== hostEl) return;
      if (["ArrowLeft", "ArrowRight", "Home"].includes(e.key)) {
        e.preventDefault();
        keyTilt = e.key !== "Home";
        xGoal = 0;
        yGoal = keyTilt ? Math.max(-pi / 2, Math.min(pi / 2, yGoal + (e.key === "ArrowLeft" ? -1 : 1) * pi / 12)) : 0;
      } else if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        flipCurrent();
      }
    };
    hostEl.addEventListener("keydown", onKey);
    unbindPreviewKey = () => hostEl.removeEventListener("keydown", onKey);
    if (typeof ResizeObserver === "function") {
      previewResizeObs = new ResizeObserver(() => {
        if (hostMode === "preview") fitModel();
      });
      previewResizeObs.observe(hostEl);
    }
  }
  async function showPreview(record) {
    await init();
    if (!previewHost || hostMode !== "preview") return;
    const ticket = ++previewJob;
    const card = await model(record);
    if (ticket !== previewJob || hostMode !== "preview" || !previewHost) {
      card.dispose();
      return;
    }
    place(card, previewHost);
    previewCallbacks?.onFlip?.(backSide);
  }
  let unbindTheatreSpin = null;
  let unbindSeam = null;
  let unbindWindowResize = null;
  function unmountTheatre() {
    theatreJob++;
    locked = false;
    if (hostMode === "theatre") cancelSpin();
    resetInspectZoom();
    stopRelay();
    tear.reset();
    if (!isObsMode) SFX.stop();
    unbindTheatreSpin?.();
    unbindTheatreSpin = null;
    unbindSeam?.();
    unbindSeam = null;
    unbindWindowResize?.();
    unbindWindowResize = null;
    renderPouch = null;
    if (hostMode === "theatre") {
      current?.dispose();
      current = null;
      hostMode = "idle";
      mode = "gallery";
    }
    if (!isObsMode) {
      for (const context of [env, spark]) {
        if (context) context.canvas.width = context.canvas.height = 0;
      }
      base = null;
      branches = null;
    }
    env = null;
    spark = null;
    activeRefs = {};
    theatreCallbacks = null;
    isObsMode = false;
    remote = null;
  }
  function mountTheatre(refs, callbacks = {}) {
    unmountTheatre();
    activeRefs = refs || {};
    theatreCallbacks = callbacks;
    isObsMode = !!callbacks.isObs;
    if (isObsMode) {
      sound = false;
      SFX.enable(false);
    }
    env = activeRefs.envCanvas ? activeRefs.envCanvas.getContext("2d") : null;
    spark = activeRefs.sparkCanvas ? activeRefs.sparkCanvas.getContext("2d") : null;
    if (activeRefs.meter && !activeRefs.meter.children.length) {
      activeRefs.meter.innerHTML = "<i></i>".repeat(49);
    }
    if (!isObsMode) {
      unbindTheatreSpin = bindSpin(activeRefs.stage, true);
      const seam = activeRefs.seam;
      if (seam) {
        const onDown = (e) => tear.down(e);
        const onMove = (e) => tear.move(e);
        const onEnd = (e) => tear.pause(e);
        const onBlur = () => tear.pause();
        const onVis = () => {
          if (document.hidden) tear.pause();
        };
        seam.addEventListener("pointerdown", onDown);
        seam.addEventListener("pointermove", onMove);
        seam.addEventListener("pointerup", onEnd);
        seam.addEventListener("pointercancel", onEnd);
        seam.addEventListener("lostpointercapture", onEnd);
        window.addEventListener("blur", onBlur);
        document.addEventListener("visibilitychange", onVis);
        unbindSeam = () => {
          seam.removeEventListener("pointerdown", onDown);
          seam.removeEventListener("pointermove", onMove);
          seam.removeEventListener("pointerup", onEnd);
          seam.removeEventListener("pointercancel", onEnd);
          seam.removeEventListener("lostpointercapture", onEnd);
          window.removeEventListener("blur", onBlur);
          document.removeEventListener("visibilitychange", onVis);
        };
      }
    }
    const onResize = () => {
      if (hostMode === "theatre") {
        resetInspectZoom();
        resizeTheatre();
      }
    };
    window.addEventListener("resize", onResize);
    unbindWindowResize = () => window.removeEventListener("resize", onResize);
  }
  async function openInTheatre(record, { play = false, auto = false, relayObs = false, depth = null, remoteStartTime = null, initialBack = false } = {}) {
    const generation = theatreJob;
    await init();
    if (generation !== theatreJob || !activeRefs.stage || !activeRefs.mount) return;
    if (locked) return;
    locked = true;
    const ticket = ++theatreJob;
    try {
      stopRelay();
      if (depth != null) depthValue = Math.max(0, Math.min(150, Number(depth) || 0));
      if (play && !isObsMode) SFX.enable(sound);
      const card = await model(record);
      if (ticket !== theatreJob || !activeRefs.stage) {
        card.dispose();
        return;
      }
      hostMode = "theatre";
      resetInspectZoom();
      tear.reset();
      if (!isObsMode) SFX.stop();
      backSide = !play && !isObsMode && initialBack === true;
      mode = play ? "opening" : "focus";
      if ($("root")) {
        $("root").dataset.mode = mode;
        $("root").classList.toggle("is-sample", !!record.spec.sample);
      }
      if ($("mount")) $("mount").style.cssText = "";
      if ($("stamp")) {
        $("stamp").style.cssText = "";
        $("stamp").textContent = "";
      }
      if ($("score")?.firstElementChild) {
        $("score").firstElementChild.textContent = record.spec.sample ? cardText("reveal.trial", "\u6A21\u64EC\u8A66\u62BD") : cardText("reveal.complete", "\u6F14\u5531\u5B8C\u6210");
      }
      place(card, $("mount"));
      resizeTheatre();
      if (play) {
        if (!renderPouch || !renderPouch.refresh) renderPouch = pouch();
        else renderPouch.refresh();
        drawTime = remoteStartTime ?? performance.now();
        automatic = !!auto;
        releaseSent = false;
        lastMove = 0;
        lastTilt = "";
        lastPose = "";
        if (relayObs && !isObsMode) {
          const payload = buildRelayStartPayload(record, { play: true, auto: automatic });
          if (payload) {
            session = crypto.randomUUID?.() || Date.now() + "-" + Math.random();
            emitRelay("start", payload);
          }
        }
        if (!isObsMode) SFX.enter();
        theatreCallbacks?.onState?.("opening", record, false);
        openingStep(0, 0);
      } else {
        finishTheatre(false);
      }
    } catch (error) {
      if (ticket === theatreJob) throw error;
    } finally {
      if (ticket === theatreJob) locked = false;
    }
  }
  async function receiveObs(msg, loadAsset, onVisible) {
    if (!isObsMode || !msg) return;
    if (msg.kind === "start") {
      remote = { session: msg.session, time: performance.now() - (msg.t || 0), buffer: /* @__PURE__ */ new Map() };
      depthValue = Math.max(0, Math.min(150, Number(msg.depth ?? 100)));
      if (msg.layout) applyObsLayout(msg.layout);
      const record = await unpackCard(msg.card, loadAsset);
      if (remote?.session !== msg.session) return;
      const playAnim = msg.play !== false;
      await openInTheatre(record, { play: playAnim, auto: !!msg.auto, depth: depthValue, remoteStartTime: remote.time });
      if (!current || remote?.session !== msg.session) return;
      drawTime = remote.time;
      const buffered = remote.buffer;
      remote.buffer = null;
      for (const m of buffered.values()) await receiveObs(m, loadAsset, onVisible);
      onVisible?.(msg.session);
      return;
    }
    if (remote?.session !== msg.session) return;
    if (remote.buffer) {
      remote.buffer.set(msg.kind, msg);
      return;
    }
    if (msg.kind === "layout") {
      applyObsLayout(msg.layout || { x: msg.x, y: msg.y, scale: msg.scale });
      return;
    }
    if (msg.kind === "move" || msg.kind === "release") {
      Object.assign(tear, { progress: msg.p, grip: msg.grip, bend: msg.bend, velocity: msg.velocity });
      if (msg.kind === "release") tear.released = remote.time + msg.t;
    }
    if (msg.kind === "finish" && mode === "opening") finishTheatre(true);
    if (msg.kind === "flip" && backSide !== msg.back) flipCurrent();
    if (msg.kind === "tilt") {
      xGoal = msg.x;
      yGoal = msg.y;
    }
  }
  async function audienceMaterials(card, variants, loadAsset) {
    if (!card.portrait) return {};
    const materials = {};
    for (const spec of variants) {
      const record = await unpackCard({ spec, portrait: card.portrait }, loadAsset);
      const f = await texture(record);
      const subject = decoratedSubject(f, record.design, Archive.gradeFor(spec.score).tier);
      const print = cardPrint(f, subject, false);
      print.globalCompositeOperation = "destination-over";
      print.fillStyle = "#15121d";
      print.fillRect(0, 0, W, H);
      const webp = (canvas2, max, first) => {
        for (const quality of [first, first - 0.16, 0.52, 0.4]) {
          const url = canvas2.toDataURL("image/webp", quality);
          if (!url.startsWith("data:image/webp;base64,")) throw Error(cardText("reveal.composeError", "\u7121\u6CD5\u5408\u6210\u5361\u9762\u3002"));
          const data = url.split(",")[1];
          if (data.length <= max) return data;
        }
        throw Error(cardText("reveal.tooLarge", "\u5408\u6210\u5361\u9762\u904E\u5927\uFF0C\u8ACB\u5148\u7E2E\u5C0F\u7ACB\u7E6A\u3002"));
      };
      const ink = record.portrait.autograph;
      materials[spec.seriesId] = {
        print: webp(print.canvas, ink ? 595e3 : 625e3, 0.86),
        depth: webp(makeDepth(subject).canvas, 48e3, 0.76),
        ...ink ? { stamp: webp(Archive.autographPrint(spec, ink), 4e4, 0.9) } : {}
      };
    }
    return materials;
  }
  window.PracticeCardEngine = {
    audienceMaterials,
    init,
    getMeta() {
      return {
        series: series.map((s, i) => ({ index: i, title: s.title })),
        catalogue: catalogue.map((d, idx) => ({ idx, b: d.b, i: d.i, code: d.code, title: d.title, latin: d.latin, color: d.color, song: d.song, voice: d.voice })),
        grades: Archive.GRADES,
        editions: Archive.EDITIONS,
        detailLabels: Archive.DETAIL_LABELS.map((label2, i) => cardText("detail." + i, label2)),
        detailShort: Archive.DETAIL_SHORT,
        hasWebGL: !!renderer
      };
    },
    gradeFor: Archive.gradeFor,
    detailsFromTotal: Archive.detailsFromTotal,
    totalFromDetails: Archive.totalFromDetails,
    normaliseScore: Archive.normaliseScore,
    normalizeSong: Archive.normalizeSong,
    serialLabel: Archive.serialLabel,
    editionById: Archive.editionById,
    poolKey: Archive.poolKey,
    decodePortrait,
    unpackCard,
    resolvePortrait,
    buildPreviewRecord,
    renderThumb,
    renderShareFront,
    mountPreview,
    showPreview,
    unmountPreview,
    mountTheatre,
    openInTheatre,
    unmountTheatre,
    setInspectZoom,
    cancelSpin,
    receiveObs,
    flip: flipCurrent,
    skip: () => {
      if (hostMode === "theatre" && mode === "opening") finishTheatre(true);
    },
    automaticTear: () => tear.automatic(),
    startInspectRelay,
    stopRelay,
    isRelaying,
    applyObsLayout,
    setDepth(n) {
      depthValue = Math.max(0, Math.min(150, Number(n) || 0));
      current?.setDepth?.(depthValue / 100);
      dirty = true;
    },
    getDepth: () => depthValue,
    setSound(on) {
      sound = !!on;
      SFX.enable(sound);
      if (sound && !isObsMode) SFX.tick();
    },
    getSound: () => sound,
    nudgeTilt(delta) {
      if (!current || hostMode === "theatre" && mode === "opening") return;
      if (delta === 0 && inspectZoom > 1) {
        resetInspectZoom();
        fitModel();
      }
      if (delta === 0) {
        keyTilt = false;
        xGoal = 0;
        yGoal = 0;
      } else {
        keyTilt = true;
        xGoal = 0;
        yGoal = Math.max(-pi / 2, Math.min(pi / 2, yGoal + delta * pi / 12));
      }
    }
  };
})();
