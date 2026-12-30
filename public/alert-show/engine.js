window.__V2_TEXT = "—…→◀★♪　、。〉》「」』】぀あいうえかがぎくけげこさしそぞたちっつでとなにのはぱへほまみもゅよらりるれろをんアィイェォカキギクコゴサザシジスズセゼソゾチッツテトドニノバパビピフブプマミムメャュョリルレロン・ーヿ㐀一七三上下不且世丘並中串临主之乐乗乘也亂了予二五些交亮人什今介他代以件任份仿众伙会伝传伴伺位低住体佔何作你佬併使來例依便保信個倍倒候借值假偏做停側偵偶偷備傳傷傾像價元先光兌免入內全兩八六共其具典再冒凍出击函刀分切列別利到制券刺刻則前剩剪副創劃劇力加動勝勞化匿區十升半卡印即厚原去参參反发取口句另只叫召可台右号各合吉吊同名向含吸告员周呼命和咖咻品員哥哪唱啡啪喔喚喜單嘯器噴囊四回固圈國圍圓圖團圣在地场址坐垂型城執堆報場塊塔塗塘塞填塵墊墜墨壁壓壞夏外多夜夥大天太央失头夾奇奖套好始子孔字宇完宙定宝害家容實寫寬寶寸对射將專對小少尖就尺尾局屋屏屑層屬山峙崩嶼工左巨差己已巴市布带席帶帷常幅幕幣平年幸幾序应底度座廓建式弦弧張強彈彎当形彩影往待很律後徑得從復微徽心必応快急意愛感態慢懂應成戒或截戲戳戶所扇扉手才打扭批把抓投抖报抽拆拉拍拖招括拱拼拿挂指按挖捲掃掉排掛探接控推描插換揪揭援搖搭撐撕撞撥播擊擋擔據擠擬擲擴擺攏攤支收改放效敗散数整數文斑斗料斜斩斬新斷方於旁旋旗日昇明星映是時晃普景晶暈暖暗暫曉更書替最會有服望朝期末本杀杆材束来板析果架柄柏某柔查柱树校核根格桅框案桌條棒棚楚構槍樂樓標模樣樹橇機橡橫檔檢檻次欢歌歡止正步歩死殘段殺殼殿母每比毛氣水池決沉沒沸油法泡波泥洞活派流浪浮海消液淡深清減測港游満準滑满滴滾滿漏演漫漲漸潮激濾瀏火灯灰炮炸点為热無然煙照熄熱燈爆爍爬爾牆片版牌物特狀狂獎獨獲率玉现玻珠現球璃環瓶生用甩由甲界留畫當疊疲痕登發白的皮盒盞盤目直相省看真眼眾着睛瞄瞬知短矮石砰破砸碎碰確碼示礼神祥票祭禮秒移稀程稍稜種稱稿空突窄窗立站章端竹符第筆等算管箭箱節範簡籠籤粉粒粗糊系約紅紋純紙級素紧紫細終組結給統絲綁經綠網緊総緒線緞緣緩縫縮繁繞繪繼續缺罩置羅羽翅翻翼者而聖聚聞聲聴聽股胃背胜能脈脹腦膀膠臂臉臨自至致與舊舞舰舷船艘艦色芒花英草获菊華菱落著蒙蓄蓋藍藏處號虹蛋螢螺蟲蠟血行街衝表衰被袭裁裂補裝裡製襲要覆見規視覽觀观角解觸言訂計訊記設詞試話該誕誘語說説調謝證警譯讀變讓讚订证诞说谢負貨貼資賞質贈赏赠赤走起超越跑距跟跡路跳蹦身躲軌転軸較載輕輪輸轉轟轰迎近追退送逆透逐這通速連進遇遊運過道達遠遮避還邊那部郵都配重野量金釘針鈕銀銭鋪鋸鋼錄錨錯録鎖鎮鏡鐘镇長門閃閉開間閱關阅队降限陣陰陽隊階隔隙際隧隨險隻集雙雜離雨雪雲雷電需震霓露霸青靜靠面韓音響頁頂順預頭頸頻顆題額顏類顯風飄飛飾餌餘首馬駁騰驚驾骨骰體高鬧鴉麒麗麟麼黃黑點齊齐齒鿿가감강개거격견고과광구권급기긴께꽃나내노눈뉴니님다대도독드득등뜨량레려로를리림립마매메명물박발별보볼부불비빛사살상새서선설속손수스습승시신썰아악야어에와외요운워원으을응의이익자장잭전점지집착참청초촤컬쾅쿠크큰탑터템트티파판팟필함합했형호획후힯！（）＋，／：；＝？～";
// 抖內「大物降臨」激熱演出：draw(t) 純函式逐格算圖，1920x1080
const W = 1920, H = 1080, CX = W / 2, CY = H / 2;
const cv = document.getElementById('c');
const g = cv.getContext('2d');
const P = Object.assign({ name: '星見ほたる', tier: 'g50', bg: '1' },
  Object.fromEntries(new URLSearchParams(location.search)));

// ---------- 工具 ----------
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lin = (t, a, b) => clamp((t - a) / (b - a));
const eo = (x) => 1 - Math.pow(1 - x, 3);
const eo5 = (x) => 1 - Math.pow(1 - x, 5);
const ei = (x) => x * x * x;
const eback = (x, s = 1.9) => 1 + (s + 1) * Math.pow(x - 1, 3) + s * Math.pow(x - 1, 2);
function hash(n) { n = Math.sin(n * 127.1 + 311.7) * 43758.5453; return n - Math.floor(n); }
const R = (i, k = 0) => hash(i * 13.37 + k * 71.13);
function mk(w = W, h = H) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
const buf = mk(), bctx = buf.getContext('2d');
const buf2 = mk(), b2 = buf2.getContext('2d');

// ---------- 素材 ----------
function assetUrl(src) { const m = /^\.\.\/assets\/([\w-]+)\.png$/.exec(String(src)); return m ? `assets/${m[1]}.webp` : src; }   /* 內建道具圖放在同資料夾的 assets/，一律 WebP */
function load(src) { return new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = assetUrl(src); }); }
let XS = 0;
let GIRL, GIRL_BW, GIRL_INV, GIRL_SIL, MASCOT, MASCOT_SIL;
const FACE = { x: 0.49, y: 0.15, s: 0.12 }; window.FACE = FACE;   // 臉在圖中的位置（比例），換圖後校正
function trimmed(img) {
  const c = mk(img.width, img.height), x = c.getContext('2d'); x.drawImage(img, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height).data;
  let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
  for (let y = 0; y < c.height; y += 2) for (let xx = 0; xx < c.width; xx += 2) if (d[(y * c.width + xx) * 4 + 3] > 20) { if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const o = mk(x1 - x0 + 2, y1 - y0 + 2); o.getContext('2d').drawImage(c, -x0, -y0); return o;
}
function variant(src, fn) {
  const c = mk(src.width, src.height), x = c.getContext('2d'); x.drawImage(src, 0, 0);
  const id = x.getImageData(0, 0, c.width, c.height), d = id.data;
  for (let i = 0; i < d.length; i += 4) { const L = (0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]) / 255; const v = fn(L); d[i] = d[i + 1] = d[i + 2] = v; }
  x.putImageData(id, 0, 0); return c;
}
function silhouette(src, col = '#fff') {
  const c = mk(src.width, src.height), x = c.getContext('2d'); x.drawImage(src, 0, 0);
  x.globalCompositeOperation = 'source-in'; x.fillStyle = col; x.fillRect(0, 0, c.width, c.height); return c;
}
function tinted(src, col) {   // 黑白圖套色：白→col
  const c = mk(src.width, src.height), x = c.getContext('2d'); x.drawImage(src, 0, 0);
  x.globalCompositeOperation = 'multiply'; x.fillStyle = col; x.fillRect(0, 0, c.width, c.height);
  x.globalCompositeOperation = 'destination-in'; x.drawImage(src, 0, 0); return c;
}
let GIRL_CY, GIRL_GD;

// ---------- 共用畫法 ----------
function drawImg(ctx, img, cx, cy, h, rot = 0, alpha = 1, flip = false) {
  if (!img) return;
  const w = img.width * h / img.height;
  ctx.save(); ctx.globalAlpha = alpha; ctx.translate(cx, cy); ctx.rotate(rot); if (flip) ctx.scale(-1, 1);
  ctx.drawImage(img, -w / 2, -h / 2, w, h); ctx.restore();
}
// 以臉為中心的特寫：zoom = 臉寬佔畫面高的倍率
function drawFace(ctx, img, zoom, dx = 0, dy = 0, rot = 0) {
  const h = H * zoom / FACE.s; const w = img.width * h / img.height;
  ctx.save(); ctx.translate(CX + dx, CY + dy); ctx.rotate(rot);
  ctx.drawImage(img, -FACE.x * w, -FACE.y * h, w, h); ctx.restore();
}
function sliceShift(ctx, src, t, amt, seed, n = 14) {  // 水平切片錯位
  let y = 0, k = 0;
  while (y < H) {
    const hh = 12 + R(seed + k, 1) * 90; const on = R(seed + k, 2) < 0.55;
    const dx = on ? (R(seed + k, 3) - 0.5) * amt : 0;
    ctx.drawImage(src, 0, y, W, hh, dx, y, W, hh); y += hh; k++;
  }
}
function rgbSplit(ctx, src, off) {
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const [col, dx] of [['#f00', -off], ['#0f0', 0], ['#00f', off]]) {
    b2.clearRect(0, 0, W, H); b2.globalCompositeOperation = 'source-over'; b2.drawImage(src, 0, 0);
    b2.globalCompositeOperation = 'multiply'; b2.fillStyle = col; b2.fillRect(0, 0, W, H);
    b2.globalCompositeOperation = 'destination-in'; b2.drawImage(src, 0, 0);
    ctx.drawImage(buf2, dx, 0);
  }
  ctx.restore();
}
function cracks(ctx, seed, cx, cy, grow, col = '#fff', lw = 3) {
  ctx.save(); ctx.strokeStyle = col; ctx.lineCap = 'round'; ctx.lineJoin = 'miter';
  for (let i = 0; i < 11; i++) {
    let a = (i / 11) * Math.PI * 2 + R(seed, i) * 0.5, x = cx, y = cy, len = 0;
    const L = (500 + R(seed, i + 30) * 900) * grow;
    ctx.lineWidth = lw * (0.6 + R(seed, i + 9)); ctx.beginPath(); ctx.moveTo(x, y);
    let j = 0;
    while (len < L) { const s = 40 + R(seed + i, j) * 110; a += (R(seed + i, j + 50) - 0.5) * 0.7; x += Math.cos(a) * s; y += Math.sin(a) * s; len += s; ctx.lineTo(x, y); j++;
      if (R(seed + i, j + 90) < 0.25) { ctx.moveTo(x, y); const b = a + (R(seed, j) - 0.5) * 2; ctx.lineTo(x + Math.cos(b) * 80, y + Math.sin(b) * 80); ctx.moveTo(x, y); } }
    ctx.stroke();
  }
  // 同心環
  ctx.lineWidth = lw * 0.6; ctx.beginPath();
  for (let r = 1; r <= 3; r++) { const rr = r * 150 * grow; for (let k = 0; k <= 14; k++) { const a = k / 14 * Math.PI * 2; const q = rr * (0.85 + R(seed + r, k) * 0.3); k ? ctx.lineTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q) : ctx.moveTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q); } }
  ctx.stroke(); ctx.restore();
}
function speedLines(ctx, cx, cy, n, inner, col, seed, rot = 0, wmul = 1) {
  ctx.save(); ctx.fillStyle = col; ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const a = rot + (i + R(seed, i) * 0.6) / n * Math.PI * 2; const w = (0.004 + R(seed, i + 300) * 0.012) * wmul;
    const r0 = inner * (0.7 + R(seed, i + 600) * 0.8), r1 = 2400;
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a - w) * r1, cy + Math.sin(a - w) * r1);
    ctx.lineTo(cx + Math.cos(a + w) * r1, cy + Math.sin(a + w) * r1);
  }
  ctx.fill(); ctx.restore();
}
function star4(ctx, x, y, r, col, a = 1) {
  ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = col; ctx.translate(x, y); ctx.beginPath();
  for (let i = 0; i < 8; i++) { const rr = i % 2 ? r * 0.16 : r; const an = i / 8 * Math.PI * 2 - Math.PI / 2; ctx.lineTo(Math.cos(an) * rr, Math.sin(an) * rr); }
  ctx.fill(); ctx.restore();
}
function flash(ctx, a, col = '#fff') { if (a <= 0) return; ctx.save(); ctx.globalAlpha = clamp(a); ctx.fillStyle = col; ctx.fillRect(0, 0, W, H); ctx.restore(); }

// ---------- 場景 ----------
// A：預告（紅色海平線＋鏡頭光暈）
function sceneTeaser(ctx, t) {
  const k = lin(t, 0, 0.62);
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#12020a'); bg.addColorStop(0.52, '#3a0613'); bg.addColorStop(0.56, '#200308'); bg.addColorStop(1, '#070003');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  const hy = 590 - k * 30;
  // 水面反光條紋
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 26; i++) { const y = hy + 12 + Math.pow(i / 26, 1.6) * 480; const w = 900 * (1 - i / 30) * (0.6 + R(i, 1) * 0.6);
    ctx.fillStyle = `rgba(255,${60 + R(i, 2) * 60 | 0},70,${0.18 * (1 - i / 26)})`; ctx.fillRect(CX - w / 2 + (R(i, 3) - 0.5) * 300 + Math.sin(t * 6 + i) * 20, y, w, 2 + i * 0.25); }
  // 地平線光
  let gr = ctx.createRadialGradient(CX, hy, 0, CX, hy, 900); gr.addColorStop(0, 'rgba(255,90,90,0.9)'); gr.addColorStop(0.15, 'rgba(255,40,60,0.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(255,200,190,0.95)'; ctx.fillRect(0, hy - 1.5, W, 3);
  // 橫向光暈
  const sx = CX + 220 - k * 160;
  gr = ctx.createLinearGradient(0, 0, W, 0); gr.addColorStop(0, 'rgba(255,60,90,0)'); gr.addColorStop(sx / W, 'rgba(255,230,230,0.9)'); gr.addColorStop(1, 'rgba(255,60,90,0)');
  ctx.fillStyle = gr; ctx.fillRect(0, hy - 5, W, 10);
  gr = ctx.createRadialGradient(sx, hy, 0, sx, hy, 160); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.2, 'rgba(255,150,170,0.5)'); gr.addColorStop(1, 'rgba(255,0,60,0)');
  ctx.fillStyle = gr; ctx.fillRect(sx - 160, hy - 160, 320, 320);
  for (let i = 0; i < 5; i++) { const gx = sx + (CX - sx) * (0.6 + i * 0.5), gy = hy + (i - 2) * 6; ctx.fillStyle = `rgba(255,${120 + i * 20},${150 + i * 10},0.08)`; ctx.beginPath(); ctx.arc(gx, gy, 20 + i * 14, 0, 7); ctx.fill(); }
  // 上升粒子
  for (let i = 0; i < 70; i++) { const life = (t * (0.4 + R(i, 4) * 0.5) + R(i, 5)) % 1; const x = R(i, 6) * W + Math.sin(life * 5 + i) * 30; const y = hy + 200 - life * 700 * (0.5 + R(i, 7));
    const a = Math.sin(life * Math.PI) * 0.8; ctx.fillStyle = `rgba(255,${150 + R(i, 8) * 100 | 0},160,${a})`; ctx.beginPath(); ctx.arc(x, y, 1 + R(i, 9) * 2.5, 0, 7); ctx.fill(); }
  ctx.restore();
  flash(ctx, (1 - lin(t, 0, 0.12)) * 0.75, '#ff5a8c');     // 開場粉紅一閃
  flash(ctx, ei(lin(t, 0.4, 0.66)), '#000');               // 淡出到黑
}
// B：全黑吊胃口，最後中央一點星光
function sceneBlack(ctx, t) {
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  const k = lin(t, 1.12, 1.3);
  if (k > 0) { ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const r = 10 + ei(k) * 260; star4(ctx, CX, CY, r, '#bff6ff', 0.9); star4(ctx, CX, CY, r * 0.4, '#fff', 1);
    const gr = ctx.createRadialGradient(CX, CY, 0, CX, CY, r * 0.6); gr.addColorStop(0, 'rgba(160,240,255,0.8)'); gr.addColorStop(1, 'rgba(0,120,255,0)'); ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H); ctx.restore(); }
}
// C：青色集中線爆發＋金色火花
function sceneBurst(ctx, t) {
  const k = lin(t, 1.3, 1.62);
  const bg = ctx.createRadialGradient(CX, CY, 0, CX, CY, 1200); bg.addColorStop(0, '#e8fdff'); bg.addColorStop(0.18, '#38d6ff'); bg.addColorStop(0.55, '#0750c8'); bg.addColorStop(1, '#020a3a');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  const f = Math.floor(t * 60 / 2);   // 每 2 格換一組線
  speedLines(ctx, CX, CY, 110, 140 + k * 120, 'rgba(255,255,255,0.9)', f, k * 0.3);
  speedLines(ctx, CX, CY, 60, 380, 'rgba(0,20,90,0.55)', f + 99, 0.05);
  // 金色火花劃過
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
  for (let i = 0; i < 9; i++) { const s = lin(t, 1.38 + R(i, 1) * 0.12, 1.56 + R(i, 1) * 0.12); if (s <= 0 || s >= 1) continue;
    const a = -0.5 + R(i, 2) * 0.35, y0 = R(i, 3) * H; const x = -300 + eo(s) * (W + 600), y = y0 - Math.tan(a) * x * 0.4;
    const gr = ctx.createLinearGradient(x - 420, y, x, y); gr.addColorStop(0, 'rgba(255,170,40,0)'); gr.addColorStop(1, 'rgba(255,240,180,1)');
    ctx.strokeStyle = gr; ctx.lineWidth = 3 + R(i, 4) * 5; ctx.beginPath(); ctx.moveTo(x - 420, y + Math.tan(a) * 168); ctx.lineTo(x, y); ctx.stroke(); }
  ctx.restore();
  flash(ctx, (1 - lin(t, 1.3, 1.4)) * 0.8);
}
// D：角色登場蒙太奇（黑白高反差、切片、裂痕、套色）
const CUTS = [
  { t: 1.62, kind: 'full', img: 'bw', rot: -0.1, inv: false },
  { t: 1.76, kind: 'face', img: 'cyan', z: 1.25 },
  { t: 1.88, kind: 'full', img: 'inv', rot: 0.06, crack: true },
  { t: 2.0, kind: 'splash' },
  { t: 2.12, kind: 'face', img: 'gold', z: 0.75, rot: -0.12 },
  { t: 2.26, kind: 'full', img: 'bw', rot: 0.0, shards: true, z: 1.5 },
  { t: 2.42, kind: 'face', img: 'bw', z: 1.5, glitch: true },
  { t: 2.56, kind: 'full', img: 'color', rot: -0.05, rgb: true },
  { t: 2.7, kind: 'face', img: 'inv', z: 1.0, crack: true },
];
function sceneMontage(ctx, t) {
  let ci = 0; for (let i = 0; i < CUTS.length; i++) if (t >= CUTS[i].t) ci = i;
  const c = CUTS[ci], lt = t - c.t, f = Math.floor(t * 60);
  const pick = (k) => ({ bw: GIRL_BW, inv: GIRL_INV, cyan: GIRL_CY, gold: GIRL_GD, color: GIRL })[k];
  bctx.clearRect(0, 0, W, H);
  const dark = c.img !== 'inv';
  bctx.fillStyle = dark ? '#000' : '#fff'; bctx.fillRect(0, 0, W, H);
  if (c.kind === 'splash') {
    // 白色墨爆＋黑色剪影
    bctx.fillStyle = '#fff';
    for (let i = 0; i < 26; i++) { const a = R(i, 1) * 7, d = eo5(lin(lt, 0, 0.1)) * (150 + R(i, 2) * 650); const r = (30 + R(i, 3) * 110) * (1 - lin(lt, 0.05, 0.14) * 0.5);
      bctx.beginPath(); bctx.arc(CX + Math.cos(a) * d, CY + Math.sin(a) * d * 0.7, r, 0, 7); bctx.fill(); }
    bctx.beginPath(); bctx.arc(CX, CY, 260 + eo(lin(lt, 0, 0.12)) * 200, 0, 7); bctx.fill();
    drawImg(bctx, GIRL_SIL ? silhouette(GIRL_SIL, '#000') : null, CX, CY + 60, H * 1.25 + lt * 300, 0.04);
  } else if (c.kind === 'full') {
    const z = (c.z || 1.05) + lt * 0.6;
    drawImg(bctx, pick(c.img), CX + (c.z ? 0 : 160), CY + (c.z ? H * 0.3 : 40), H * z, c.rot + lt * 0.15);
    if (c.shards) { bctx.save(); bctx.fillStyle = '#fff'; bctx.globalCompositeOperation = 'difference';
      for (let i = 0; i < 6; i++) { const x = R(i, 1) * W, w = 40 + R(i, 2) * 200; bctx.beginPath(); bctx.moveTo(x, 0); bctx.lineTo(x + w, 0); bctx.lineTo(x + w - 600, H); bctx.lineTo(x - 600 + w * 0.3, H); bctx.fill(); }
      bctx.restore(); }
  } else {
    drawFace(bctx, pick(c.img), c.z + lt * 0.5, 0, 0, (c.rot || 0) + lt * 0.1);
  }
  if (c.crack) cracks(bctx, ci * 7, CX + 120, CY - 40, eo5(lin(lt, 0, 0.08)), dark ? '#fff' : '#000', 4);
  // 輸出到主畫面：切片位移／RGB 分離
  const amt = (c.glitch || c.rgb ? 220 : 70) * (1 - lin(lt, 0, 0.1) * 0.6);
  bctx.save(); ctx.drawImage(buf, 0, 0); bctx.restore();
  if (f % 3 !== 0 || c.glitch) { ctx.fillStyle = dark ? '#000' : '#fff'; ctx.fillRect(0, 0, W, H); sliceShift(ctx, buf, t, amt, f); }
  if (c.rgb || c.glitch) { const tmp = mk(); tmp.getContext('2d').drawImage(cv, 0, 0); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); rgbSplit(ctx, tmp, 14); }
  // 掃描線雜訊
  ctx.save(); ctx.globalAlpha = 0.12; ctx.fillStyle = dark ? '#fff' : '#000';
  for (let i = 0; i < 8; i++) ctx.fillRect(0, R(f, i) * H, W, 1 + R(f, i + 9) * 3); ctx.restore();
  // 切點的一格反白（低強度，避免頻閃）
  if (lt < 1 / 60 && (ci === 0 || ci === 6)) flash(ctx, 0.3, dark ? '#fff' : '#000');
  // 結尾白閃
  flash(ctx, eo(lin(t, 2.8, 2.88)) * 0.9);
}
// E：霓虹雷射（快速頻閃、每拍換色、快速掃動）
function sceneLaser(ctx, t) {
  const k = lin(t, 2.88, 3.55), beat = Math.floor((t - 2.88) / 0.0625);
  ctx.fillStyle = beat % 2 ? '#07001a' : '#100022'; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
  const N = 26;
  for (let i = 0; i < N; i++) {
    if (R(Math.floor(t * 30), i + 5) < 0.35) continue;            // 每 2 格隨機熄燈＝頻閃
    const side = i % 3; const ox = side === 0 ? -200 : side === 1 ? W + 200 : CX + (R(i, 9) - 0.5) * 1400; const oy = side === 2 ? -150 : (R(i, 1) * 0.7 + 0.15) * H;
    const base = side === 0 ? 0 : side === 1 ? Math.PI : Math.PI / 2;
    const a = base + (R(i, 2) - 0.5) * 1.2 + Math.sin(t * (12 + R(i, 3) * 10) + i * 1.7) * 0.55;
    const hue = (i * 47 + beat * 97) % 360; const ex = ox + Math.cos(a) * 3200, ey = oy + Math.sin(a) * 3200;
    const on = eo5(lin(t, 2.88 + R(i, 4) * 0.18, 2.92 + R(i, 4) * 0.18));
    if (on <= 0) continue;
    const X1 = ox + (ex - ox) * on, Y1 = oy + (ey - oy) * on;
    for (const [dx, col, w] of [[-8, `hsla(${hue},100%,55%,0.55)`, 18], [8, `hsla(${(hue + 70) % 360},100%,55%,0.55)`, 18]]) {
      ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(ox + dx, oy); ctx.lineTo(X1 + dx, Y1); ctx.stroke(); }
    ctx.strokeStyle = `hsla(${hue},100%,94%,1)`; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(X1, Y1); ctx.stroke();
  }
  // 網格隨拍子往前衝
  ctx.strokeStyle = `hsla(${(beat * 60) % 360},100%,65%,0.5)`; ctx.lineWidth = 3;
  for (let i = -14; i <= 14; i++) { ctx.beginPath(); ctx.moveTo(CX + i * 40, 620); ctx.lineTo(CX + i * 460, H + 40); ctx.stroke(); }
  for (let j = 0; j < 10; j++) { const y = 620 + Math.pow(((j + t * 22) % 10) / 10, 2) * 500; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  // 中央光核每拍脈衝
  const pulse = Math.exp(-((t - 2.88) % 0.125) * 30);
  let gr = ctx.createRadialGradient(CX, CY, 0, CX, CY, 260 + pulse * 260); gr.addColorStop(0, `rgba(255,255,255,${0.35 + pulse * 0.5})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
  star4(ctx, CX, CY, 200 + pulse * 300, '#fff', 0.5 + pulse * 0.5);
  gr = ctx.createRadialGradient(CX, CY, 0, CX, CY, 700 + k * 900); gr.addColorStop(0, `rgba(255,255,255,${ei(k) * 0.9})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
  ctx.restore();
  flash(ctx, (1 - lin(t, 2.88, 3.0)) * 0.85);
}
// F：墨爆（白底黑墨 → 白色爆光）
function sceneInk(ctx, t) {
  const k = lin(t, 3.55, 3.82);
  ctx.fillStyle = '#f4f4f4'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#000';
  for (let i = 0; i < 40; i++) { const a = R(i, 1) * 7; const d = eo5(k) * (100 + R(i, 2) * 1000); const r = (20 + R(i, 3) * 150) * (0.4 + eo(k));
    ctx.beginPath(); ctx.arc(CX + Math.cos(a) * d, CY + Math.sin(a) * d * 0.75, r, 0, 7); ctx.fill();
    ctx.lineWidth = 3 + R(i, 4) * 10; ctx.strokeStyle = '#000'; ctx.beginPath(); ctx.moveTo(CX, CY); ctx.lineTo(CX + Math.cos(a) * d * 1.3, CY + Math.sin(a) * d * 0.95); ctx.stroke(); }
  ctx.beginPath(); ctx.arc(CX, CY, 120 + eo5(k) * 520, 0, 7); ctx.fill();
  if (GIRL_SIL) drawImg(ctx, silhouette(GIRL_SIL, '#fff'), CX + 40, CY + 140, H * (1.0 + k * 0.3), 0.05 - k * 0.05);
  const b = lin(t, 3.74, 3.86);
  if (b > 0) { const gr = ctx.createRadialGradient(CX, CY, 0, CX, CY, 100 + eo(b) * 1300); gr.addColorStop(0, '#fff'); gr.addColorStop(0.7, 'rgba(255,255,255,0.95)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H); }
}
// G：主畫面（虹彩放射背景＋大字＋角色＋吉祥物）
function rainbowBG(ctx, t) {
  const bg = ctx.createRadialGradient(560, 470, 0, 560, 470, 1500);
  bg.addColorStop(0, '#fffbe0'); bg.addColorStop(0.12, '#ffe14a'); bg.addColorStop(0.35, '#ff5aa5'); bg.addColorStop(0.62, '#7a3cff'); bg.addColorStop(1, '#10073a');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.globalCompositeOperation = 'overlay'; ctx.filter = 'blur(18px)';
  const n = 36, rot = t * 0.35;
  for (let i = 0; i < n; i++) { ctx.fillStyle = `hsla(${(i * 360 / n + t * 120) % 360},100%,62%,${i % 2 ? 0.75 : 0.3})`;
    const a0 = rot + i / n * Math.PI * 2, a1 = a0 + Math.PI / n;
    ctx.beginPath(); ctx.moveTo(560, 470); ctx.lineTo(560 + Math.cos(a0) * 2600, 470 + Math.sin(a0) * 2600); ctx.lineTo(560 + Math.cos(a1) * 2600, 470 + Math.sin(a1) * 2600); ctx.fill(); }
  ctx.restore();
  speedLines(ctx, 560, 470, 90, 520, 'rgba(255,255,255,0.55)', Math.floor(t * 30), 0, 0.7);
  // 閃爍星點
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 46; i++) { const ph = (t * (1.2 + R(i, 1)) + R(i, 2)) % 1; const s = Math.sin(ph * Math.PI);
    star4(ctx, R(i, 3) * W, R(i, 4) * H, 10 + s * (16 + R(i, 5) * 34), i % 3 ? '#fff' : '#fff2a8', s * 0.9); }
  ctx.restore();
}
function rainbowFill(ctx, y0, y1, t) {
  const gr = ctx.createLinearGradient(0, y0, 0, y1);
  const hs = [0, 35, 58, 130, 195, 270, 320]; const sh = t * 60;
  hs.forEach((h, i) => gr.addColorStop(i / (hs.length - 1), `hsl(${(h + sh) % 360},100%,${i === 2 ? 58 : 60}%)`));
  return gr;
}
function titleText(ctx, t, x, y, s, rot) {
  const txt = CFG.title; const pal = PAL[CFG.pal];
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s);
  ctx.font = "200px 'Dela Gothic One', 'Noto Sans TC'"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  // 外發光＋深色厚邊
  ctx.shadowColor = pal.glow; ctx.shadowBlur = 40;
  ctx.strokeStyle = '#1a0838'; ctx.lineWidth = 56; ctx.strokeText(txt, 0, 0);
  ctx.shadowBlur = 0;
  // 金邊
  const gold = ctx.createLinearGradient(0, -110, 0, 110); gold.addColorStop(0, '#fff6c0'); gold.addColorStop(0.45, '#ffb21a'); gold.addColorStop(0.55, '#c76a00'); gold.addColorStop(1, '#ffe27a');
  ctx.strokeStyle = gold; ctx.lineWidth = 34; ctx.strokeText(txt, 0, 0);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 10; ctx.strokeText(txt, 0, 0);
  // 虹彩填色
  ctx.fillStyle = palFill(ctx, -95, 95, t, pal); ctx.fillText(txt, 0, 0);
  // 上半高光
  ctx.save(); ctx.beginPath(); ctx.rect(-2000, -120, 4000, 95); ctx.clip();
  ctx.globalAlpha = 0.35; ctx.fillStyle = '#fff'; ctx.fillText(txt, 0, 0); ctx.restore();
  // 掃光
  const sw = ((t - 4.0) * 0.9) % 1.6; if (sw > 0 && sw < 1) { ctx.save(); ctx.globalCompositeOperation = 'source-atop';
    const gx = -900 + sw * 1800; const gr = ctx.createLinearGradient(gx - 120, 0, gx + 120, 0); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.85)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gr; ctx.fillText(txt, 0, 0); ctx.restore(); }
  ctx.restore();
}
function subLine(ctx, t, a, X = 800, Y = 750, SC = 1.25) {
  if (a <= 0) return;
  ctx.save(); ctx.globalAlpha = a; ctx.translate(X, Y); ctx.rotate(-0.06); ctx.scale(SC, SC);
  // 底帶
  ctx.fillStyle = '#1a0838'; ctx.beginPath(); ctx.moveTo(-470, -80); ctx.lineTo(470, -96); ctx.lineTo(450, 86); ctx.lineTo(-490, 98); ctx.fill();
  ctx.fillStyle = '#ffe14a'; ctx.fillRect(-470, 82, 920, 8);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  ctx.font = "900 46px 'Noto Sans TC'"; ctx.fillStyle = '#fff'; ctx.fillText(CFG.sub1, 0, -42);
  ctx.font = "900 80px 'Noto Sans TC'"; ctx.strokeStyle = '#fff'; ctx.lineWidth = 16; ctx.strokeText(CFG.sub2, 0, 40);
  const ag = ctx.createLinearGradient(0, -6, 0, 74); ag.addColorStop(0, '#fff3a0'); ag.addColorStop(0.5, '#ffb21a'); ag.addColorStop(0.52, '#ff7a00'); ag.addColorStop(1, '#ff3d8b');
  ctx.fillStyle = ag; ctx.fillText(CFG.sub2, 0, 40);
  ctx.restore();
}
function neonOutline(ctx, img, cx, cy, h, t, rot = 0) {
  if (!img) return;
  const sil = silhouette(img, `hsl(${(t * 500) % 360},100%,60%)`);
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; drawImg(ctx, sil, cx + Math.cos(a) * 12, cy + Math.sin(a) * 12, h, rot); }
  const sil2 = silhouette(img, '#fff');
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; drawImg(ctx, sil2, cx + Math.cos(a) * 5, cy + Math.sin(a) * 5, h, rot); }
}
function slash(ctx, t) {   // 漫畫斬擊
  const k = lin(t, 3.9, 4.18); if (k <= 0 || k >= 1) return;
  ctx.save(); ctx.translate(730, 420); ctx.rotate(-0.35); ctx.scale(1.3, 1.3);
  const a1 = -Math.PI * 0.95 + eo5(k) * Math.PI * 1.15, a0 = a1 - 1.6 * (1 - ei(k));
  ctx.fillStyle = '#fff'; ctx.shadowColor = '#ffb21a'; ctx.shadowBlur = 30; ctx.beginPath();
  ctx.ellipse(0, 0, 700, 240, 0, a0, a1); ctx.ellipse(0, 10, 640, 190, 0, a1, a0, true); ctx.fill();
  ctx.shadowBlur = 0; ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 18; i++) { const a = a0 + (a1 - a0) * R(i, 1); const x = Math.cos(a) * 690, y = Math.sin(a) * 230; const d = 30 + R(i, 2) * 90 * k;
    ctx.strokeStyle = i % 2 ? '#ffd23a' : '#ff7a1a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a + 1.6) * d, y + Math.sin(a + 1.6) * d); ctx.stroke(); }
  ctx.restore();
}
// G 用：拍點／衝擊
const T_HIT = 3.86, BEAT = 0.2;
let IMPACTS = [];
function buildImpacts(end) { IMPACTS = [[3.86, 1], [4.42, 0.7]]; if (CFG.mascot) IMPACTS.push([4.85, 0.5]); for (let b = 5.06; b < end; b += 0.4) IMPACTS.push([b, 0.35 * CFG.power]); }
function punch(t) { let s = 0; for (const [ti, a] of IMPACTS) if (t >= ti) s += a * Math.exp(-(t - ti) * 14); return s; }
function hotBG(ctx, t) {   // 激熱紅金放射（跟虹彩每 0.4 秒交替）
  const bg = ctx.createRadialGradient(730, 420, 0, 730, 420, 1500);
  bg.addColorStop(0, '#fffde8'); bg.addColorStop(0.12, '#ffd21a'); bg.addColorStop(0.4, '#ff6a00'); bg.addColorStop(0.7, '#c4002a'); bg.addColorStop(1, '#3a0010');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.filter = 'blur(16px)'; const n = 28, rot = -t * 1.1;
  for (let i = 0; i < n; i += 2) { ctx.fillStyle = 'rgba(255,240,150,0.35)'; const a0 = rot + i / n * Math.PI * 2, a1 = a0 + Math.PI / n;
    ctx.beginPath(); ctx.moveTo(730, 420); ctx.lineTo(730 + Math.cos(a0) * 2600, 420 + Math.sin(a0) * 2600); ctx.lineTo(730 + Math.cos(a1) * 2600, 420 + Math.sin(a1) * 2600); ctx.fill(); }
  ctx.restore();
  speedLines(ctx, 730, 420, 100, 480, 'rgba(255,255,255,0.6)', Math.floor(t * 30), 0, 0.7);
}
function ledFrame(ctx, t) {   // 機台邊框跑馬燈
  const per = 2 * (W + H), n = 96, sp = 46;
  ctx.save();
  ctx.fillStyle = 'rgba(20,0,30,0.85)';
  ctx.fillRect(0, 0, W, sp); ctx.fillRect(0, H - sp, W, sp); ctx.fillRect(0, 0, sp, H); ctx.fillRect(W - sp, 0, sp, H);
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < n; i++) {
    let d = (i / n) * per; let x, y;
    if (d < W) { x = d; y = sp / 2; } else if ((d -= W) < H) { x = W - sp / 2; y = d; } else if ((d -= H) < W) { x = W - d; y = H - sp / 2; } else { d -= W; x = sp / 2; y = H - d; }
    const chase = ((i - t * 40) % 8 + 8) % 8; const on = chase < 3 ? 1 : 0.25;
    const hue = (i * 15 + t * 600) % 360;
    const gr = ctx.createRadialGradient(x, y, 0, x, y, 26); gr.addColorStop(0, `hsla(${hue},100%,${on > 0.5 ? 90 : 60}%,${on})`); gr.addColorStop(1, `hsla(${hue},100%,50%,0)`);
    ctx.fillStyle = gr; ctx.fillRect(x - 26, y - 26, 52, 52);
  }
  ctx.restore();
}
function tickerBand(ctx, t, y, dir) {
  ctx.save(); ctx.translate(CX, y);
  const g2 = ctx.createLinearGradient(0, -40, 0, 40); g2.addColorStop(0, '#ff2a4a'); g2.addColorStop(0.5, '#b8001e'); g2.addColorStop(1, '#ff2a4a');
  if (CFG.pal === 'gold' || CFG.pal === 'premium') { g2.addColorStop(0, '#ffcf3a'); } ctx.fillStyle = g2; ctx.fillRect(-1400, -40, 2800, 80);
  ctx.fillStyle = '#ffe14a'; ctx.fillRect(-1400, -44, 2800, 5); ctx.fillRect(-1400, 39, 2800, 5);
  ctx.font = "50px 'Dela Gothic One', 'Noto Sans TC'"; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff6c0';
  const unit = ctx.measureText(CFG.ticker).width + 70, off = ((t * 900 * dir) % unit + unit) % unit;
  for (let x = -1400 - unit + off; x < 1400; x += unit) ctx.fillText(CFG.ticker, x, 3);
  ctx.restore();
}
function coins(ctx, t) {   // 衝擊時從大字噴出的金色碎片
  const lt = t - T_HIT; if (lt < 0 || lt > 1.6) return;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < CFG.coins; i++) { const a = R(i, 1) * Math.PI * 2, v = 900 + R(i, 2) * 1800;
    const x = 730 + Math.cos(a) * v * lt, y = 420 + Math.sin(a) * v * lt * 0.8 + 1400 * lt * lt;
    const s = 6 + R(i, 3) * 14, al = 1 - lt / 1.6, sp = Math.cos(lt * 20 + i);
    ctx.fillStyle = i % 3 ? `rgba(255,${200 + R(i, 4) * 55 | 0},60,${al})` : `rgba(255,255,255,${al})`;
    ctx.beginPath(); ctx.ellipse(x, y, s * Math.abs(sp) + 1, s, a, 0, 7); ctx.fill(); }
  ctx.restore();
}
function shockRings(ctx, t) {
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const [ti, a] of IMPACTS) { const lt = t - ti; if (lt < 0 || lt > 0.35) continue; const p = lt / 0.35;
    ctx.strokeStyle = `rgba(255,255,220,${(1 - p) * a})`; ctx.lineWidth = 40 * (1 - p) + 2;
    ctx.beginPath(); ctx.ellipse(730, 420, 200 + eo(p) * 1400, 120 + eo(p) * 900, -0.08, 0, 7); ctx.stroke(); }
  ctx.restore();
}
function sceneMain(ctx, t) {
  const f = Math.floor(t * 60), pk = punch(t);
  const shake = (4 + pk * 34) * CFG.power;
  const jx = (R(f, 1) - 0.5) * shake, jy = (R(f, 2) - 0.5) * shake;
  ctx.save(); ctx.translate(CX + jx, CY + jy); const zs = 1 + pk * 0.07; ctx.scale(zs, zs); ctx.rotate((R(f, 3) - 0.5) * pk * 0.03); ctx.translate(-CX, -CY);
  const phase = Math.floor(Math.max(0, t - T_HIT) / 0.4) % 2;
  if (CFG.flip && phase === 1) hotBG(ctx, t); else palBG(ctx, t, PAL[CFG.pal]);
  shockRings(ctx, t);
  // 角色從右邊衝進來（帶彩色殘影）
  const gk = lin(t, 4.12, 4.42), gx = 1500 + (1 - eo5(gk)) * 900, gy = 820 + (1 - eo(gk)) * 60;
  const gh = 1700 + Math.sin(t * 3) * 12 + pk * 40;
  if (gk > 0) {
    if (CFG.power > 0.6 && gk < 1 && GIRL_SIL) for (let k = 1; k <= 4; k++) drawImg(ctx, silhouette(GIRL_SIL, `hsl(${k * 70},100%,60%)`), gx + k * 90 * (1 - gk), gy, gh, 0.04, 0.35);
    neonOutline(ctx, GIRL_SIL, gx, gy, gh, t, 0.04); drawImg(ctx, GIRL, gx, gy, gh, 0.04); }
  coins(ctx, t);
  // 大字＋每拍殘影
  const tk = lin(t, 3.86, 4.06);
  if (tk > 0) {
    const s = tk < 1 ? 2.6 - 1.6 * eback(tk, 1.4) : 1 + pk * 0.08;
    if (CFG.echo && t > 4.06) { const bp = ((t - T_HIT) % BEAT) / BEAT; ctx.save(); ctx.globalAlpha = (1 - bp) * 0.45; titleText(ctx, t, 730, 420, 1.3 * (1 + bp * 0.35), -0.08); ctx.restore(); }
    titleText(ctx, t, 730, 420, s * 1.3, -0.08); }
  subLine(ctx, t, eo(lin(t, 4.35, 4.55)));
  const mk2 = lin(t, 4.55, 4.85);
  if (CFG.mascot && MASCOT && mk2 > 0) { const s = eback(mk2, 2.6) * (1 + pk * 0.06); const bob = Math.abs(Math.sin(t * 15.7)) * -26;
    const mr = -0.1 + Math.sin(t * 15.7) * 0.08;
    neonOutline(ctx, MASCOT_SIL, 245, 850 + bob, 470 * s, t + 0.3, mr); drawImg(ctx, MASCOT, 245, 850 + bob, 470 * s, mr); }
  if (CFG.slash) slash(ctx, t);
  if (CFG.extra) CFG.extra(ctx, t, pk);
  ctx.restore();
  if (CFG.ticker && t > 4.2) { const e = 1 - eo5(lin(t, 4.2, 4.4)); tickerBand(ctx, t, 92 - e * 180, -1); tickerBand(ctx, t, H - 92 + e * 180, 1); }
  if (CFG.led) ledFrame(ctx, t);
  flash(ctx, (1 - lin(t, 3.84, 3.98)) * 0.9);
  if (t >= 4.42) flash(ctx, (1 - lin(t, 4.42, 4.52)) * 0.4, '#ffe680');   // 角色落地的金色閃
  if (CFG.mascot && t >= 4.85) flash(ctx, (1 - lin(t, 4.85, 4.93)) * 0.3, '#ff9ad0');
}
// H：錄影帶式訊號崩壞退場
function sceneExit(ctx, t) {
  const k = lin(t, 6.05, 6.75);
  bctx.setTransform(1, 0, 0, 1, 0, 0); sceneMain(bctx, t + XS);
  ctx.clearRect(0, 0, W, H);
  const f = Math.floor(t * 60);
  let y = 0, i = 0;
  while (y < H) { const hh = 6 + R(f + i, 1) * 50; const smear = ei(k) * (300 + R(f + i, 2) * 1500) * (R(f + i, 3) < 0.6 ? 1 : 0.2);
    const sx = (R(f + i, 4) - 0.5) * 400 * k;
    ctx.globalAlpha = 1 - ei(lin(t, 6.4, 6.78));
    ctx.drawImage(buf, 0, y, W, hh, sx - smear * 0.5, y, W + smear, hh); y += hh; i++; }
  ctx.globalAlpha = 1;
  if (k > 0.1) { const tmp = mk(); tmp.getContext('2d').drawImage(cv, 0, 0); ctx.clearRect(0, 0, W, H); rgbSplit(ctx, tmp, 10 + k * 40); }
  ctx.save(); ctx.globalAlpha = 0.25 * k; ctx.fillStyle = '#fff';
  for (let j = 0; j < 30; j++) ctx.fillRect(R(f, j) * W, R(f, j + 40) * H, 40 + R(f, j + 80) * 300, 2); ctx.restore();
}


// ======================= 分級設定 =======================
const PAL = {
  sky:   { bg: ['#ffffff', '#d8f4ff', '#7cc8ff', '#2a6ad0', '#0a1a50'], fill: ['#ffffff', '#eafaff', '#a8e0ff', '#5aa8ff'], glow: 'rgba(150,220,255,0.9)', edge: ['#ffffff', '#8fd8ff'] },
  blue:  { bg: ['#f0fbff', '#7fd8ff', '#1f7ae0', '#0a2a8a', '#020a30'], fill: ['#ffffff', '#bdf0ff', '#3fb8ff', '#1a5cff'], glow: 'rgba(80,200,255,0.9)', edge: ['#bff4ff', '#2a8cff'] },
  green: { bg: ['#f4fff0', '#a8ff7a', '#18c25a', '#0a6a3a', '#021f12'], fill: ['#ffffff', '#e0ffb8', '#5cff70', '#00b35a'], glow: 'rgba(120,255,140,0.9)', edge: ['#eaffc0', '#22d36a'] },
  red:   { bg: ['#fff4ec', '#ffb04a', '#ff3030', '#a0001e', '#2a0008'], fill: ['#ffffff', '#ffd8a8', '#ff5a40', '#d0002a'], glow: 'rgba(255,90,60,0.9)', edge: ['#ffd8a0', '#ff2a3a'] },
  gold:  { bg: ['#fffde8', '#ffe46a', '#ffb000', '#a05a00', '#2a1400'], fill: ['#ffffff', '#fff2a0', '#ffc21a', '#d07800'], glow: 'rgba(255,210,80,0.95)', edge: ['#fff6c0', '#ffb21a'] },
  rainbow: { rainbow: true, glow: 'rgba(255,200,60,0.9)', edge: ['#fff6c0', '#ff5aa5'] },
  premium: { rainbow: true, glow: 'rgba(255,230,120,1)', edge: ['#fff6c0', '#ffb21a'] },
};
function palFill(ctx, y0, y1, t, pal) {
  if (pal.rainbow) return rainbowFill(ctx, y0, y1, t);
  const gr = ctx.createLinearGradient(0, y0, 0, y1); pal.fill.forEach((c, i) => gr.addColorStop(i / (pal.fill.length - 1), c)); return gr;
}
function palBG(ctx, t, pal, cx = 730, cy = 420) {
  if (pal.rainbow) return rainbowBG(ctx, t * 2.2);
  const bg = ctx.createRadialGradient(cx, cy, 0, cx, cy, 1500);
  [0, 0.12, 0.38, 0.7, 1].forEach((p, i) => bg.addColorStop(p, pal.bg[i]));
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.filter = 'blur(16px)'; const n = 32, rot = t * 0.5;
  for (let i = 0; i < n; i += 2) { ctx.fillStyle = 'rgba(255,255,255,0.16)'; const a0 = rot + i / n * Math.PI * 2, a1 = a0 + Math.PI / n;
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a0) * 2600, cy + Math.sin(a0) * 2600); ctx.lineTo(cx + Math.cos(a1) * 2600, cy + Math.sin(a1) * 2600); ctx.fill(); }
  ctx.restore();
  speedLines(ctx, cx, cy, 90, 500, 'rgba(255,255,255,0.5)', Math.floor(t * 30), 0, 0.7);
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 36; i++) { const ph = (t * (1.2 + R(i, 1)) + R(i, 2)) % 1; const s = Math.sin(ph * Math.PI);
    star4(ctx, R(i, 3) * W, R(i, 4) * H, 10 + s * (14 + R(i, 5) * 30), '#fff', s * 0.85); }
  ctx.restore();
}

const BASE = { power: 1, coins: 90, led: false, echo: false, mascot: false, slash: false, flip: false, ticker: '', extra: null, teaserHue: false };
const TIERS = {
  sub:  { label: '訂閱', kind: 'card', dur: 3.2, pal: 'sky', title: '感謝訂閱!', n: 0 },
  g1:   { label: '贈訂 ×1', kind: 'card', dur: 3.6, pal: 'blue', title: '贈送訂閱!', n: 1 },
  g5:   { label: '贈訂 ×5', kind: 'panel', dur: 4.0, pal: 'green', title: '贈訂 ×5!', n: 5, coins: 34, power: 0.4 },
  g10:  { label: '贈訂 ×10', kind: 'full', pal: 'red', title: '贈訂 ×10!!', n: 10, coins: 50, power: 0.6, ticker: 'CHANCE ★',
          segs: [['black', 1.08, 1.3], ['burst', 1.3, 1.62], ['main', 3.84, 6.0], ['exit', 6.05, 6.8]] },
  g25:  { label: '贈訂 ×25', kind: 'full', pal: 'gold', title: '大量贈訂!!', n: 25, coins: 70, power: 0.85, led: true, echo: true, mascot: true, slash: true, flip: true, ticker: 'BIG CHANCE ★',
          segs: [['black', 0.95, 1.3], ['burst', 1.3, 1.62], ['montage', 1.62, 2.12], ['ink', 3.55, 3.84], ['main', 3.84, 6.3], ['exit', 6.05, 6.8]] },
  g50:  { label: '贈訂 ×50', kind: 'full', pal: 'rainbow', title: '大物降臨!!', n: 50, led: true, echo: true, mascot: true, slash: true, flip: true, ticker: 'BIG CHANCE ★',
          segs: [['teaser', 0, 0.66], ['black', 0.66, 1.3], ['burst', 1.3, 1.62], ['montage', 1.62, 2.88], ['laser', 2.88, 3.55], ['ink', 3.55, 3.84], ['main', 3.84, 6.05], ['exit', 6.05, 6.8]] },
  g100: { label: '贈訂 ×100', kind: 'full', pal: 'premium', title: '神降臨!!', n: 100, coins: 160, power: 1.15, led: true, echo: true, mascot: true, slash: true, flip: true, teaserHue: true,
          ticker: 'PREMIUM ★ 神降臨 ★', extra: premiumExtra,
          segs: [['teaser', 0, 0.66], ['black', 0.66, 1.3], ['burst', 1.3, 1.62], ['montage', 1.62, 2.88], ['laser', 2.88, 3.55], ['ink', 3.55, 3.84], ['main', 3.84, 7.1], ['exit', 6.05, 6.8]] },
};
let CFG = Object.assign({}, BASE, TIERS.g50);
window.TIERS = TIERS;
window.setTier = function (id) {
  CFG = Object.assign({}, BASE, TIERS[id]); CFG.id = id;
  CFG.sub1 = CFG.n ? `${P.name} 送出了` : `${P.name}`;
  CFG.sub2 = CFG.n ? `${CFG.n} 份訂閱` : '訂閱了!';
  if (CFG.kind === 'full') {
    CFG.dur = CFG.segs.reduce((a, s) => a + s[2] - s[1], 0);
    const m = CFG.segs.find((s) => s[0] === 'main'); XS = m[2] - 6.05; buildImpacts(m[2]);
  } else { buildImpacts(6.0); }
  window.DUR = CFG.dur; return CFG.dur;
};
window.setName = (n) => { P.name = n; setTier(CFG.id); };

// ======================= 贈訂 ×100 專屬 =======================
function premiumExtra(ctx, t, pk) {
  const k = lin(t, 4.62, 4.8);
  if (k > 0) {
    const s = k < 1 ? 3 - 2 * eback(k, 1.6) : 1 + pk * 0.1;
    ctx.save(); ctx.translate(300, 240); ctx.rotate(-0.2 + Math.sin(t * 4) * 0.05); ctx.scale(s, s);
    ctx.save(); ctx.rotate(t * 1.5); ctx.beginPath();
    for (let i = 0; i < 48; i++) { const r = i % 2 ? 128 : 160, a = i / 48 * Math.PI * 2; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    const gg = ctx.createRadialGradient(0, 0, 20, 0, 0, 160); gg.addColorStop(0, '#fff6c0'); gg.addColorStop(0.7, '#ffb21a'); gg.addColorStop(1, '#c76a00');
    ctx.fillStyle = gg; ctx.shadowColor = 'rgba(255,220,100,1)'; ctx.shadowBlur = 40; ctx.fill(); ctx.restore();
    ctx.fillStyle = '#c4002a'; ctx.beginPath(); ctx.arc(0, 0, 112, 0, 7); ctx.fill();
    ctx.strokeStyle = '#fff2a0'; ctx.lineWidth = 8; ctx.stroke();
    ctx.font = "92px 'Dela Gothic One'"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    const ns = String(CFG.n); if (ns.length > 3) ctx.font = `${Math.round(92 * 3 / ns.length)}px 'Dela Gothic One'`; ctx.strokeStyle = '#1a0838'; ctx.lineWidth = 14; ctx.strokeText(ns, 0, 6);
    ctx.fillStyle = rainbowFill(ctx, -40, 50, t); ctx.fillText(ns, 0, 6);
    ctx.restore();
  }
  // 煙火
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const [ft, fx, fy, hue] of [[4.95, 430, 230, 50], [5.35, 1250, 180, 300], [5.8, 880, 130, 180], [6.25, 330, 330, 10], [6.6, 1450, 260, 120], [6.85, 700, 200, 260]]) {
    const lt = t - ft; if (lt < 0 || lt > 1) continue; const p = lt;
    for (let i = 0; i < 56; i++) { const a = i / 56 * Math.PI * 2 + R(i, ft); const r = eo(p) * (230 + R(i, 7) * 80);
      const x = fx + Math.cos(a) * r, y = fy + Math.sin(a) * r + 160 * p * p;
      ctx.strokeStyle = `hsla(${(hue + i * 4) % 360},100%,${70 + 20 * (1 - p)}%,${1 - p})`; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - Math.cos(a) * 30 * (1 - p), y - Math.sin(a) * 30 * (1 - p)); ctx.stroke(); }
    star4(ctx, fx, fy, 120 * (1 - p), '#fff', 1 - p);
  }
  ctx.restore();
}

// ======================= 訂閱／贈訂 ×1：左下角卡片 =======================
function drawBust(ctx, cx, cy, r, t) {
  const pal = PAL[CFG.pal];
  const bg = ctx.createRadialGradient(cx, cy - r * 0.3, 0, cx, cy, r); bg.addColorStop(0, pal.bg[1]); bg.addColorStop(1, pal.bg[3]);
  ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fillStyle = bg; ctx.fill(); ctx.clip();
  speedLines(ctx, cx, cy, 30, r * 0.5, 'rgba(255,255,255,0.35)', Math.floor(t * 20), t * 0.5);
  if (window.alertPortrait) {
    const portrait = window.alertPortrait;
    const k = Math.min(2 * r / portrait.width, 2 * r / portrait.height);
    ctx.drawImage(portrait, cx - portrait.width * k / 2, cy - portrait.height * k / 2, portrait.width * k, portrait.height * k);
  } else if (GIRL) { const fx = FACE.x * GIRL.width, fy = FACE.y * GIRL.height, sz = FACE.s * GIRL.height * 1.9;
    ctx.drawImage(GIRL, fx - sz / 2, fy - sz * 0.42, sz, sz, cx - r, cy - r, r * 2, r * 2); }
  ctx.restore();
  ctx.save(); ctx.lineWidth = 10; ctx.strokeStyle = '#fff'; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.stroke();
  ctx.lineWidth = 5; ctx.strokeStyle = pal.edge[1]; ctx.beginPath(); ctx.arc(cx, cy, r + 7, 0, 7); ctx.stroke(); ctx.restore();
}
function giftBox(ctx, x, y, s, col) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.fillStyle = col; ctx.strokeStyle = '#1a0838'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.rect(-36, -10, 72, 50); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.rect(-42, -26, 84, 18); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#ffe14a'; ctx.fillRect(-7, -26, 14, 66); ctx.strokeRect(-7, -26, 14, 66);
  ctx.beginPath(); ctx.ellipse(-16, -34, 16, 10, -0.5, 0, 7); ctx.ellipse(16, -34, 16, 10, 0.5, 0, 7); ctx.fill(); ctx.stroke();
  ctx.restore();
}
// Each part keeps its original animation. The editor offsets its resting box in stage pixels.
function cardPart(ctx, box, x, y, w, h, sc) {
  if (!box) return;
  const cx = x - 60, cy = y - 860;
  ctx.translate(cx + (box.x - x) / sc, cy + (box.y - y) / sc);
  ctx.rotate(box.angle * Math.PI / 180);
  ctx.scale(box.w / w, box.h / h);
  ctx.translate(-cx, -cy);
  ctx.globalAlpha *= box.opacity / 100;
}
function sceneCard(ctx, t) {
  const parts = window.alertCard || {};
  const big = CFG.n > 0, D = CFG.dur, pal = PAL[CFG.pal];
  const inK = lin(t, 0, 0.42), outK = ei(lin(t, D - 0.45, D - 0.05));
  const sc = big ? 1.15 : 1;
  const x0 = 60 + (1 - eback(inK, 1.2)) * -1100 - outK * 1100, y0 = 860;
  ctx.save(); ctx.translate(x0, y0); ctx.scale(sc, sc);
  // 卡片本體
  const path = () => { ctx.beginPath(); ctx.moveTo(40, -92); ctx.lineTo(900, -92); ctx.lineTo(866, 92); ctx.lineTo(6, 92); ctx.closePath(); };
  ctx.save(); ctx.shadowColor = pal.glow; ctx.shadowBlur = 30; path();
  const bd = ctx.createLinearGradient(0, -92, 0, 92); bd.addColorStop(0, '#22184a'); bd.addColorStop(1, '#0c0820'); ctx.fillStyle = bd; ctx.fill(); ctx.restore();
  ctx.save(); path(); ctx.clip();
  if (big) { ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 18; i++) { const yy = -92 + R(i, 1) * 184, len = 120 + R(i, 2) * 300, x = ((R(i, 3) * 1400 - t * (900 + R(i, 4) * 900)) % 1400 + 1400) % 1400 - 200;
      ctx.fillStyle = `rgba(150,220,255,${0.12 + R(i, 5) * 0.2})`; ctx.fillRect(x, yy, len, 2 + R(i, 6) * 3); }
    ctx.globalCompositeOperation = 'source-over'; }
  const sw = lin(t, 0.45, 0.95);
  if (sw > 0 && sw < 1) { const gx = -200 + sw * 1300; const gr = ctx.createLinearGradient(gx - 140, 0, gx + 140, 0);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = gr; ctx.fillRect(-100, -100, 1100, 200); }
  ctx.restore();
  // 邊框
  ctx.save(); path(); const eg = ctx.createLinearGradient(0, 0, 900, 0); eg.addColorStop(0, pal.edge[0]); eg.addColorStop(1, pal.edge[1]);
  ctx.strokeStyle = eg; ctx.lineWidth = 6; ctx.stroke(); ctx.restore();
  // 頭像（彈出）
  const bk = lin(t, 0.18, 0.46); if (bk > 0 && parts.faceBox?.visible !== false) { ctx.save(); cardPart(ctx, parts.faceBox, 200, 820, 236, 236, sc); ctx.translate(140, -40); const bs = eback(bk, 2.2); ctx.scale(bs, bs); drawBust(ctx, 0, 0, 118, t); ctx.restore(); }
  // 標題
  const tk = lin(t, 0.28, 0.5);
  if (tk > 0 && parts.titleBox?.visible !== false) { ctx.save(); cardPart(ctx, parts.titleBox, 620, 842, 540, 96, sc); ctx.translate(290, -18); const ts = tk < 1 ? 1.6 - 0.6 * eback(tk, 1.6) : 1; ctx.scale(ts, ts);
    ctx.font = /[閱]/.test(CFG.title) ? "900 84px 'Noto Sans TC'" : "84px 'Dela Gothic One', 'Noto Sans TC'"; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; { const _w = ctx.measureText(CFG.title).width; if (_w > 540) ctx.scale(540 / _w, 540 / _w); }
    ctx.strokeStyle = '#0c0820'; ctx.lineWidth = 22; ctx.strokeText(CFG.title, 0, 0);
    ctx.strokeStyle = pal.edge[1]; ctx.lineWidth = 12; ctx.strokeText(CFG.title, 0, 0);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.strokeText(CFG.title, 0, 0);
    ctx.fillStyle = palFill(ctx, -40, 40, t, pal); ctx.fillText(CFG.title, 0, 0); ctx.restore(); }
  // 名字
  const nk = eo(lin(t, 0.45, 0.65));
  if (nk > 0 && parts.lineBox?.visible !== false) { ctx.save(); ctx.globalAlpha = nk; cardPart(ctx, parts.lineBox, 625, 912, 545, 48, sc); ctx.translate(292 + (1 - nk) * 40, 52);
    ctx.font = "900 40px 'Noto Sans TC'"; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff';
    fitText(ctx, nameLine(), 0, 0, 545, "900 40px 'Noto Sans TC'", '#fff', null, 0, 'left'); ctx.restore(); }
  // 贈禮徽章
  if (big) { const gk = lin(t, 0.5, 0.75); if (gk > 0) { const s = eback(gk, 2.4) * (1 + Math.sin(t * 12) * 0.04); giftBox(ctx, 840, -98, s, '#ff5a8c');
    ctx.save(); ctx.translate(840, -98); ctx.scale(s, s); ctx.font = "44px 'Dela Gothic One'"; ctx.textAlign = 'center'; ctx.lineJoin = 'round';
    ctx.strokeStyle = '#1a0838'; ctx.lineWidth = 10; ctx.strokeText('×' + CFG.n, 62, 30); ctx.fillStyle = '#ffe14a'; ctx.fillText('×' + CFG.n, 62, 30); ctx.restore(); } }
  ctx.restore();
  // 星芒
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const n = big ? 14 : 8;
  for (let i = 0; i < n; i++) { const p = lin(t, 0.3 + R(i, 1) * 0.3, 0.8 + R(i, 1) * 0.3); if (p <= 0 || p >= 1) continue;
    const a = R(i, 2) * Math.PI * 2, d = 80 + eo(p) * (120 + R(i, 3) * 140);
    star4(ctx, x0 + 140 * sc + Math.cos(a) * d, y0 - 40 * sc + Math.sin(a) * d, (16 + R(i, 4) * 22) * Math.sin(p * Math.PI), i % 2 ? '#fff' : '#bff0ff', 1); }
  ctx.restore();
}

// ======================= 贈訂 ×5：中央橫帶 =======================
function scenePanel(ctx, t) {
  const D = CFG.dur, pal = PAL[CFG.pal];
  const open = eo5(lin(t, 0.04, 0.3)), close = ei(lin(t, D - 0.42, D - 0.1)), vis = open * (1 - close);
  if (vis <= 0) return;
  const hh = 270 * vis, sl = 46;
  const f = Math.floor(t * 60), pk = Math.exp(-Math.max(0, t - 0.42) * 12) * (t >= 0.42 ? 1 : 0);
  ctx.save(); ctx.translate((R(f, 1) - 0.5) * pk * 16, (R(f, 2) - 0.5) * pk * 16);
  ctx.fillStyle = `rgba(0,0,0,${0.35 * vis})`; ctx.fillRect(-20, -20, W + 40, H + 40);
  const band = () => { ctx.beginPath(); ctx.moveTo(-20, CY - hh + sl); ctx.lineTo(W + 20, CY - hh - sl); ctx.lineTo(W + 20, CY + hh - sl); ctx.lineTo(-20, CY + hh + sl); ctx.closePath(); };
  ctx.save(); band(); ctx.clip(); palBG(ctx, t + 4, pal, 720, CY); coins(ctx, t - 0.42 + T_HIT); ctx.restore();
  // 上邊線（畫在人物下層，人物探出時不會被切過）
  ctx.save(); ctx.lineWidth = 8; ctx.strokeStyle = pal.edge[0]; ctx.shadowColor = pal.glow; ctx.shadowBlur = 24;
  ctx.beginPath(); ctx.moveTo(-20, CY - hh + sl); ctx.lineTo(W + 20, CY - hh - sl); ctx.stroke(); ctx.restore();
  // 角色：從帶子上緣探出，下緣切齊
  const gk = lin(t, 0.36, 0.62);
  if (gk > 0) { ctx.save(); ctx.beginPath(); ctx.moveTo(-20, -20); ctx.lineTo(W + 20, -20); ctx.lineTo(W + 20, CY + hh - sl); ctx.lineTo(-20, CY + hh + sl); ctx.closePath(); ctx.clip();
    const gx = 1490 + (1 - eo5(gk)) * 800, gy = 900, gh = 1600 + Math.sin(t * 3) * 10;
    ctx.globalAlpha = 1 - close; neonOutline(ctx, GIRL_SIL, gx, gy, gh, t, 0.03); drawImg(ctx, GIRL, gx, gy, gh, 0.03, 1 - close); ctx.restore(); }
  // 下邊線（畫在人物上層，當作人物的下緣切線）
  ctx.save(); ctx.lineWidth = 8; ctx.strokeStyle = pal.edge[0]; ctx.shadowColor = pal.glow; ctx.shadowBlur = 24;
  ctx.beginPath(); ctx.moveTo(-20, CY + hh + sl); ctx.lineTo(W + 20, CY + hh - sl); ctx.stroke(); ctx.restore();
  // 大字
  const tk = lin(t, 0.26, 0.44);
  if (tk > 0) { const s = tk < 1 ? 2.4 - 1.4 * eback(tk, 1.4) : 1 + pk * 0.06; ctx.save(); ctx.globalAlpha = 1 - close; titleText(ctx, t + 3.6, 690, CY - 60, s * 1.05, -0.05); ctx.restore(); }
  subLine(ctx, t, eo(lin(t, 0.55, 0.75)) * (1 - close), 700, CY + 150, 1.05);
  ctx.restore();
  if (t < 0.16) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = `rgba(255,255,255,${1 - t / 0.16})`; ctx.fillRect(0, CY - 6 - 30 * t / 0.16, W, 12 + 60 * t / 0.16); ctx.restore(); }
  if (t >= 0.42) flash(ctx, (1 - lin(t, 0.42, 0.52)) * 0.3, '#eaffc0');
}


// ======================= 高階演出（×25 金扉／×50 拉霸／×100 神降臨） =======================
function shakeAt(ctx, t, amt) { const f = Math.floor(t * 60); ctx.translate((R(f, 11) - 0.5) * amt, (R(f, 12) - 0.5) * amt); }
function decay(t, list, k = 12) { let s = 0; for (const [ti, a] of list) if (t >= ti) s += a * Math.exp(-(t - ti) * k); return s; }
function godRays(ctx, cx, cy, n, col, rot, len = 2600, wfrac = 0.5, blur = 18) {
  ctx.save(); ctx.fillStyle = col; if (blur) ctx.filter = `blur(${blur}px)`; ctx.beginPath();
  for (let i = 0; i < n; i++) { const a0 = rot + i / n * Math.PI * 2, a1 = a0 + Math.PI * 2 / n * wfrac;
    ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a0) * len, cy + Math.sin(a0) * len); ctx.lineTo(cx + Math.cos(a1) * len, cy + Math.sin(a1) * len); }
  ctx.fill(); ctx.restore();
}
function confetti(ctx, t, t0, n, cols, seed = 1) {
  const lt = t - t0; if (lt < 0) return;
  ctx.save();
  for (let i = 0; i < n; i++) {
    const st = R(i, seed) * 2.2, l = lt - st; if (l < 0) continue;
    const x = R(i, seed + 1) * (W + 200) - 100 + Math.sin(l * (1.5 + R(i, seed + 2) * 2) + i) * 60;
    const y = -40 + l * (260 + R(i, seed + 3) * 260); if (y > H + 40) continue;
    const fl = Math.cos(l * (6 + R(i, seed + 4) * 8) + i);
    ctx.save(); ctx.translate(x, y); ctx.rotate(l * (2 + R(i, seed + 5) * 3) + i); ctx.scale(1, fl);
    ctx.fillStyle = cols[i % cols.length]; ctx.fillRect(-9, -5, 18, 10); ctx.restore();
  }
  ctx.restore();
}
function coinFountain(ctx, t, t0, t1, n) {
  const lt = t - t0; if (lt < 0) return;
  ctx.save();
  for (let i = 0; i < n; i++) {
    const st = R(i, 31) * (t1 - t0), l = lt - st; if (l < 0 || l > 1.8) continue;
    const vx = (R(i, 32) - 0.5) * 1400, vy = -1500 - R(i, 33) * 900;
    const x = CX + (R(i, 34) - 0.5) * 200 + vx * l, y = H + 40 + vy * l + 1500 * l * l; if (y > H + 60) continue;
    const s = 16 + R(i, 35) * 12, sp = Math.cos(l * 18 + i);
    const gg = ctx.createLinearGradient(x - s, y - s, x + s, y + s); gg.addColorStop(0, '#fff6c0'); gg.addColorStop(0.5, '#ffbf1a'); gg.addColorStop(1, '#a86400');
    ctx.fillStyle = gg; ctx.strokeStyle = '#7a4a00'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(x, y, s * Math.abs(sp) + 2, s, 0, 0, 7); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}
function title3D(ctx, t, x, y, s, rot, depth, col) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s);
  ctx.font = "200px 'Dela Gothic One', 'Noto Sans TC'"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  for (let i = depth; i >= 1; i--) { ctx.strokeStyle = col[i % 2]; ctx.lineWidth = 56; ctx.strokeText(CFG.title, i * 1.4, i * 2.2); }
  ctx.restore();
  titleText(ctx, t, x, y, s, rot);
}
function ledFrameHue(ctx, t, hueFn) {
  const per = 2 * (W + H), n = 96, sp = 46;
  ctx.save(); ctx.fillStyle = 'rgba(20,6,0,0.85)';
  ctx.fillRect(0, 0, W, sp); ctx.fillRect(0, H - sp, W, sp); ctx.fillRect(0, 0, sp, H); ctx.fillRect(W - sp, 0, sp, H);
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < n; i++) {
    let d = (i / n) * per; let x, y;
    if (d < W) { x = d; y = sp / 2; } else if ((d -= W) < H) { x = W - sp / 2; y = d; } else if ((d -= H) < W) { x = W - d; y = H - sp / 2; } else { d -= W; x = sp / 2; y = H - d; }
    const on = ((i - t * 40) % 8 + 8) % 8 < 3 ? 1 : 0.25, hue = hueFn(i);
    const gr = ctx.createRadialGradient(x, y, 0, x, y, 26); gr.addColorStop(0, `hsla(${hue},100%,${on > 0.5 ? 88 : 60}%,${on})`); gr.addColorStop(1, `hsla(${hue},100%,50%,0)`);
    ctx.fillStyle = gr; ctx.fillRect(x - 26, y - 26, 52, 52);
  }
  ctx.restore();
}
function girlAt(ctx, gx, gy, gh, t, outline = true, alpha = 1) {
  if (!GIRL) return; if (outline) neonOutline(ctx, GIRL_SIL, gx, gy, gh, t, 0.03); drawImg(ctx, GIRL, gx, gy, gh, 0.03, alpha);
}
function mascotAt(ctx, t, k, x = 245, y = 850, h = 470) {
  if (!MASCOT || k <= 0) return; const s = eback(k, 2.6); const bob = Math.abs(Math.sin(t * 15.7)) * -26, mr = -0.1 + Math.sin(t * 15.7) * 0.08;
  neonOutline(ctx, MASCOT_SIL, x, y + bob, h * s, t + 0.3, mr); drawImg(ctx, MASCOT, x, y + bob, h * s, mr);
}
function exitSmear(ctx, k, f, render) {   // 錄影帶式拉絲退場，k:0→1
  bctx.setTransform(1, 0, 0, 1, 0, 0); bctx.globalAlpha = 1; bctx.globalCompositeOperation = 'source-over'; bctx.clearRect(0, 0, W, H); render(bctx);
  ctx.clearRect(0, 0, W, H);
  let y = 0, i = 0; ctx.globalAlpha = 1 - ei(lin(k, 0.5, 1));
  while (y < H) { const hh = 6 + R(f + i, 1) * 50; const smear = ei(k) * (300 + R(f + i, 2) * 1500) * (R(f + i, 3) < 0.6 ? 1 : 0.2);
    ctx.drawImage(buf, 0, y, W, hh, (R(f + i, 4) - 0.5) * 400 * k - smear * 0.5, y, W + smear, hh); y += hh; i++; }
  ctx.globalAlpha = 1;
  if (k > 0.1) { const tmp = mk(); tmp.getContext('2d').drawImage(cv, 0, 0); ctx.clearRect(0, 0, W, H); rgbSplit(ctx, tmp, 10 + k * 40); }
}

// ---------------- ×25 金扉 ----------------
let DOOR_TEX = null;
function makeDoor(side) {   // side -1 左門（內緣在右），1 右門（內緣在左）
  const DW = CX, c = mk(DW, H), x = c.getContext('2d'), ex = side < 0 ? DW : 0;
  let gr = x.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#6a4200'); gr.addColorStop(0.18, '#e0aa28'); gr.addColorStop(0.5, '#fff0a0'); gr.addColorStop(0.82, '#c88e12'); gr.addColorStop(1, '#5a3800');
  x.fillStyle = gr; x.fillRect(0, 0, DW, H);
  gr = x.createLinearGradient(0, 0, DW, 0); gr.addColorStop(0, 'rgba(0,0,0,0.25)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.12)'); gr.addColorStop(1, 'rgba(0,0,0,0.25)');
  x.fillStyle = gr; x.fillRect(0, 0, DW, H);
  const bevel = (rx, ry, rw, rh, d = 10) => { x.lineWidth = d; x.strokeStyle = 'rgba(60,30,0,0.65)'; x.beginPath(); x.moveTo(rx, ry + rh); x.lineTo(rx, ry); x.lineTo(rx + rw, ry); x.stroke();
    x.strokeStyle = 'rgba(255,250,210,0.8)'; x.beginPath(); x.moveTo(rx + rw, ry); x.lineTo(rx + rw, ry + rh); x.lineTo(rx, ry + rh); x.stroke(); };
  bevel(26, 26, DW - 52, H - 52, 12);
  for (const [py, ph] of [[110, 330], [640, 330]]) { bevel(90, py, DW - 180, ph, 10);
    x.save(); x.beginPath(); x.rect(100, py + 10, DW - 200, ph - 20); x.clip(); x.strokeStyle = 'rgba(120,70,0,0.35)'; x.lineWidth = 3;
    for (let k = -10; k < 20; k++) { x.beginPath(); x.moveTo(100 + k * 70, py); x.lineTo(100 + k * 70 + ph, py + ph); x.moveTo(100 + k * 70 + ph, py); x.lineTo(100 + k * 70, py + ph); x.stroke(); } x.restore(); }
  for (let i = 0; i < 15; i++) for (const sx of [56, DW - 56]) { const sy = 70 + i * 67; const sg = x.createRadialGradient(sx - 4, sy - 4, 1, sx, sy, 14); sg.addColorStop(0, '#fffbe0'); sg.addColorStop(1, '#8a5a00'); x.fillStyle = sg; x.beginPath(); x.arc(sx, sy, 12, 0, 7); x.fill(); }
  // 內緣紋章（兩扇門合起來是一個完整的圓）
  const eg = x.createRadialGradient(ex, CY - 40, 20, ex, CY, 230); eg.addColorStop(0, '#ff5a5a'); eg.addColorStop(0.7, '#a0001e'); eg.addColorStop(1, '#4a0010');
  x.fillStyle = eg; x.beginPath(); x.arc(ex, CY, 220, 0, 7); x.fill();
  x.lineWidth = 22; x.strokeStyle = '#ffe27a'; x.stroke(); x.lineWidth = 6; x.strokeStyle = '#7a4a00'; x.beginPath(); x.arc(ex, CY, 186, 0, 7); x.stroke();
  x.font = "220px 'Dela Gothic One'"; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
  x.strokeStyle = '#3a1a00'; x.lineWidth = 26; x.strokeText(String(CFG.n), ex, CY + 8);
  const tg = x.createLinearGradient(0, CY - 90, 0, CY + 90); tg.addColorStop(0, '#fffbe0'); tg.addColorStop(0.5, '#ffc21a'); tg.addColorStop(1, '#c76a00');
  x.fillStyle = tg; x.fillText(String(CFG.n), ex, CY + 8);
  gr = x.createLinearGradient(side < 0 ? DW - 30 : 0, 0, side < 0 ? DW : 30, 0); gr.addColorStop(0, side < 0 ? 'rgba(0,0,0,0)' : 'rgba(40,20,0,0.7)'); gr.addColorStop(1, side < 0 ? 'rgba(40,20,0,0.7)' : 'rgba(0,0,0,0)');
  x.fillStyle = gr; x.fillRect(side < 0 ? DW - 30 : 0, 0, 30, H);
  return c;
}
function drawDoor(ctx, tex, side, th, slide = 0, alpha = 1) {
  const n = 64, DW = tex.width, f = 1700;
  ctx.save(); ctx.globalAlpha = alpha;
  for (let i = 0; i < n; i++) {
    const u0 = i / n, u1 = (i + 1) / n, um = (u0 + u1) / 2;
    const proj = (u) => { const xw = -CX + u * CX * Math.cos(th), z = u * CX * Math.sin(th); const s = f / (f - z); return [CX + (side < 0 ? xw : -xw) * s, s]; };
    const [X0] = proj(u0), [X1] = proj(u1), [, s] = proj(um);
    const sx = side < 0 ? u0 * DW : DW - u1 * DW;
    const x0 = Math.min(X0, X1) + slide, wd = Math.abs(X1 - X0) + 1.2;
    ctx.drawImage(tex, sx, 0, DW / n + 0.5, H, x0, CY - H * s / 2, wd, H * s);
    const sh = Math.sin(th) * um * 0.55; if (sh > 0.01) { ctx.fillStyle = `rgba(0,0,0,${sh})`; ctx.fillRect(x0, CY - H * s / 2, wd, H * s); }
  }
  ctx.restore();
}
function gateMain(ctx, m, t) {   // 金色聚光主畫面，m＝開門後經過秒數
  const pal = PAL.gold, hits = [[0, 1], [0.35, 0.9], [0.62, 0.5]]; for (let b = 1.0; b < 3.4; b += 0.4) hits.push([b, 0.3]);
  const pk = decay(m, hits, 13);
  ctx.save(); ctx.translate(CX, CY); ctx.scale(1 + pk * 0.05, 1 + pk * 0.05); ctx.translate(-CX, -CY); shakeAt(ctx, t, 4 + pk * 26);
  const bg = ctx.createRadialGradient(1400, 300, 0, 1400, 300, 1700);
  bg.addColorStop(0, '#fffbe6'); bg.addColorStop(0.15, '#ffe27a'); bg.addColorStop(0.45, '#d08a00'); bg.addColorStop(0.8, '#5a2a00'); bg.addColorStop(1, '#1a0a00');
  ctx.fillStyle = bg; ctx.fillRect(-60, -60, W + 120, H + 120);
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  godRays(ctx, 1400, -200, 26, 'rgba(255,240,170,0.12)', 1.2 + Math.sin(m * 0.8) * 0.15, 2600, 0.4);
  godRays(ctx, 730, 420, 40, 'rgba(255,255,220,0.10)', m * 0.6, 2600, 0.5);
  // 聚光燈柱
  const sp = ctx.createLinearGradient(1500, 0, 1500, H); sp.addColorStop(0, 'rgba(255,250,210,0.75)'); sp.addColorStop(1, 'rgba(255,220,120,0.1)');
  ctx.fillStyle = sp; ctx.beginPath(); ctx.moveTo(1380, -60); ctx.lineTo(1620, -60); ctx.lineTo(1900, H + 60); ctx.lineTo(1100, H + 60); ctx.fill();
  ctx.restore();
  const gk = lin(m, 0.12, 0.5); if (gk > 0) girlAt(ctx, 1500, 820 + (1 - eo5(gk)) * 700, 1700 + pk * 30, t);
  coins(ctx, m - 0.35 + T_HIT);
  const tk = lin(m, 0.35, 0.52);
  if (tk > 0) { const s = tk < 1 ? 2.8 - 1.8 * eback(tk, 1.4) : 1 + pk * 0.06;
    if (m > 0.6) { const bp = ((m - 0.35) % 0.2) / 0.2; ctx.save(); ctx.globalAlpha = (1 - bp) * 0.4; titleText(ctx, t, 730, 420, 1.3 * (1 + bp * 0.3), -0.08); ctx.restore(); }
    title3D(ctx, t, 730, 420, s * 1.3, -0.08, 16, ['#5a3000', '#7a4200']); }
  subLine(ctx, t, eo(lin(m, 0.7, 0.9)));
  mascotAt(ctx, t, lin(m, 0.62, 0.92));
  ctx.restore();
  confetti(ctx, m, 0.05, 160, ['#ffe27a', '#fff6c0', '#ffb21a', '#ffffff', '#ff5a5a'], 3);
  if (m > 0.6) { const e = 1 - eo5(lin(m, 0.6, 0.8)); tickerBand(ctx, t, 92 - e * 180, -1); tickerBand(ctx, t, H - 92 + e * 180, 1); }
  ledFrameHue(ctx, t, (i) => 38 + ((i * 7 + t * 80) % 20));
  if (m >= 0.35) flash(ctx, (1 - lin(m, 0.35, 0.45)) * 0.35, '#fff3b0');
}
function sceneGate(ctx, t) {
  if (!DOOR_TEX || DOOR_TEX.n !== CFG.n) DOOR_TEX = { L: makeDoor(-1), R: makeDoor(1), n: CFG.n };
  const D = CFG.dur, OPEN = 1.55, CLOSE = D - 0.75;
  const dim = eo(lin(t, 0, 0.3)) * (1 - lin(t, D - 0.3, D));
  // 門後：開門後才有主畫面
  if (t >= OPEN && t < CLOSE + 0.3) gateMain(ctx, t - OPEN, t);
  else if (t >= CLOSE + 0.3) { ctx.fillStyle = `rgba(0,0,0,${0.85 * dim})`; ctx.fillRect(0, 0, W, H); }
  else { ctx.fillStyle = `rgba(0,0,0,${0.85 * dim})`; ctx.fillRect(0, 0, W, H); }
  // 門
  let th = 0, slide = 0;
  if (t < 0.6) slide = (1 - ei(lin(t, 0.25, 0.6))) * CX * 1.05;
  else if (t < OPEN) th = 0;
  if (t >= OPEN) th = eo5(lin(t, OPEN, OPEN + 0.42)) * 1.42;
  if (t >= CLOSE) th = 1.42 * (1 - ei(lin(t, CLOSE, CLOSE + 0.3)));
  const doorA = t >= CLOSE + 0.3 ? 1 - lin(t, CLOSE + 0.35, D - 0.02) : 1;
  const beats = [[0.6, 1], [0.9, 0.5], [1.15, 0.7], [1.35, 0.9], [CLOSE + 0.3, 1]];
  const pk = decay(t, beats, 10);
  ctx.save(); shakeAt(ctx, t, pk * 30);
  if (t > 0.2 && th < 1.41) {
    // 門縫光（關著時）
    if (t >= 0.6 && t < OPEN + 0.1) { const pulse = 0.4 + decay(t, beats.slice(1, 4), 6) * 1.2 + lin(t, 1.35, OPEN) * 2;
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; const gr = ctx.createLinearGradient(CX - 140 * pulse, 0, CX + 140 * pulse, 0);
      gr.addColorStop(0, 'rgba(255,220,120,0)'); gr.addColorStop(0.5, `rgba(255,250,220,${Math.min(1, 0.6 * pulse)})`); gr.addColorStop(1, 'rgba(255,220,120,0)');
      ctx.fillStyle = gr; ctx.fillRect(CX - 300, 0, 600, H); ctx.restore(); }
    drawDoor(ctx, DOOR_TEX.L, -1, th, -slide, doorA);
    drawDoor(ctx, DOOR_TEX.R, 1, th, slide, doorA);
    if (t >= 0.6 && t < OPEN + 0.05) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; const p = decay(t, beats.slice(1, 4), 5) + lin(t, 1.35, OPEN);
      ctx.fillStyle = `rgba(255,250,220,${Math.min(1, 0.5 + p)})`; ctx.fillRect(CX - 2 - p * 3, 0, 4 + p * 6, H); ctx.restore(); }
  }
  ctx.restore();
  // 關門火花
  for (const ts of [0.6, CLOSE + 0.3]) { const l = t - ts; if (l < 0 || l > 0.6) continue;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 60; i++) { const y = R(i, ts) * H, a = (R(i, 2) < 0.5 ? Math.PI : 0) + (R(i, 3) - 0.5) * 1.2, v = 400 + R(i, 4) * 900;
      const x = CX + Math.cos(a) * v * l, yy = y + Math.sin(a) * v * l + 900 * l * l;
      ctx.strokeStyle = `rgba(255,${200 + R(i, 5) * 55 | 0},120,${1 - l / 0.6})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, yy); ctx.lineTo(x - Math.cos(a) * 30, yy - Math.sin(a) * 30); ctx.stroke(); }
    ctx.restore(); }
  // 開門的金光
  const ok = lin(t, OPEN - 0.05, OPEN + 0.5);
  if (ok > 0 && ok < 1) { ctx.save(); ctx.globalCompositeOperation = 'lighter';
    godRays(ctx, CX, CY, 30, `rgba(255,240,180,${0.5 * (1 - ok)})`, t * 0.5, 2600, 0.5);
    const gr = ctx.createRadialGradient(CX, CY, 0, CX, CY, 400 + ok * 1400); gr.addColorStop(0, `rgba(255,255,240,${1 - ok})`); gr.addColorStop(1, 'rgba(255,230,150,0)');
    ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H); ctx.restore(); }
  if (t >= OPEN) flash(ctx, (1 - lin(t, OPEN, OPEN + 0.14)) * 0.6, '#fff6d0');
  if (t >= D - 0.35) { ctx.save(); ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = `rgba(0,0,0,${lin(t, D - 0.35, D - 0.02)})`; ctx.fillRect(0, 0, W, H); ctx.restore(); }
}

// ---------------- ×50 拉霸 777 ----------------
const STRIPS = [['star', 'girl', 'bar', 'mascot', 'girl', 'star', '7', 'bar'], ['mascot', 'bar', 'girl', 'star', 'girl', '7', 'star', 'bar'], ['girl', 'star', '7', 'mascot', 'bar', 'girl', 'star', 'bar']];
const CELL = 250, RX = [CX - 340, CX, CX + 340], RY = 590;
function reelPos(r, t) {
  const v = 14, t0 = 0.5, sp = (tt) => tt < t0 ? 0 : (tt - t0 < 0.25 ? v * Math.pow(tt - t0, 2) / 0.5 : v * (tt - t0 - 0.125));
  if (r === 0) { if (t < 1.4) return sp(t); const a = sp(1.4), b = 14; return a + (b - a) * eo(lin(t, 1.4, 1.6)) - 0.12 * Math.sin(lin(t, 1.6, 1.85) * Math.PI); }
  if (r === 1) { if (t < 1.9) return sp(t); const a = sp(1.9), b = 21; return a + (b - a) * eo(lin(t, 1.9, 2.1)) - 0.12 * Math.sin(lin(t, 2.1, 2.35) * Math.PI); }
  if (t < 1.9) return sp(t);
  const a = sp(1.9), b = 26.45;
  if (t < 3.4) return a + (b - a) * (1 - Math.pow(1 - lin(t, 1.9, 3.4), 1.4));
  if (t < 3.62) return b + Math.sin(t * 60) * 0.004;
  return b - 0.45 * eback(lin(t, 3.62, 3.8), 2.2);
}
function reelSpeed(r, t) { return Math.abs(reelPos(r, t + 0.01) - reelPos(r, t - 0.01)) / 0.02; }
function drawSymbol(ctx, sym, x, y, t) {
  ctx.save(); ctx.translate(x, y);
  if (sym === '7') {
    ctx.font = "230px 'Dela Gothic One'"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    ctx.strokeStyle = '#2a0008'; ctx.lineWidth = 30; ctx.strokeText('7', 0, 8);
    const gg = ctx.createLinearGradient(0, -90, 0, 90); gg.addColorStop(0, '#fff6c0'); gg.addColorStop(1, '#c76a00'); ctx.strokeStyle = gg; ctx.lineWidth = 16; ctx.strokeText('7', 0, 8);
    const rg = ctx.createLinearGradient(0, -90, 0, 90); rg.addColorStop(0, '#ff8a8a'); rg.addColorStop(0.5, '#ff1a2a'); rg.addColorStop(1, '#8a0010'); ctx.fillStyle = rg; ctx.fillText('7', 0, 8);
  } else if (sym === 'bar') {
    ctx.fillStyle = '#111'; ctx.strokeStyle = '#ffc21a'; ctx.lineWidth = 8; ctx.beginPath(); ctx.roundRect(-110, -48, 220, 96, 14); ctx.fill(); ctx.stroke();
    ctx.font = "66px 'Dela Gothic One'"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.fillText('BAR', 0, 4);
  } else if (sym === 'star') {
    ctx.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 42 : 100, a = i / 10 * Math.PI * 2 - Math.PI / 2; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath();
    const sg = ctx.createRadialGradient(0, -20, 5, 0, 0, 100); sg.addColorStop(0, '#fffbe0'); sg.addColorStop(1, '#ffb000'); ctx.fillStyle = sg; ctx.fill(); ctx.lineWidth = 8; ctx.strokeStyle = '#8a5000'; ctx.stroke();
  } else if (sym === 'girl' && GIRL) {
    const r = 100; ctx.save(); ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); const bg = ctx.createRadialGradient(0, -30, 0, 0, 0, r); bg.addColorStop(0, '#c8f0ff'); bg.addColorStop(1, '#3a7ae0'); ctx.fillStyle = bg; ctx.fill(); ctx.clip();
    const fx = FACE.x * GIRL.width, fy = FACE.y * GIRL.height, sz = FACE.s * GIRL.height * 1.9; ctx.drawImage(GIRL, fx - sz / 2, fy - sz * 0.42, sz, sz, -r, -r, r * 2, r * 2); ctx.restore();
    ctx.lineWidth = 8; ctx.strokeStyle = '#ff5aa5'; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.stroke();
  } else if (sym === 'mascot' && MASCOT) { drawImg(ctx, MASCOT, 0, 0, 210); }
  else if (sym === 'mascot' || sym === 'girl') { ctx.fillStyle = '#ff5aa5'; ctx.beginPath(); ctx.arc(0, 0, 80, 0, 7); ctx.fill(); }
  ctx.restore();
}
function drawReel(ctx, r, t, glow) {
  const x = RX[r], p = reelPos(r, t), v = reelSpeed(r, t), strip = STRIPS[r], wW = 290, wH = 400;
  ctx.save(); ctx.beginPath(); ctx.roundRect(x - wW / 2, RY - wH / 2, wW, wH, 18); ctx.clip();
  const bg = ctx.createLinearGradient(0, RY - wH / 2, 0, RY + wH / 2); bg.addColorStop(0, '#cfd3dc'); bg.addColorStop(0.5, '#ffffff'); bg.addColorStop(1, '#cfd3dc');
  ctx.fillStyle = bg; ctx.fillRect(x - wW / 2, RY - wH / 2, wW, wH);
  if (glow > 0) { ctx.fillStyle = `hsla(${(t * 400 + r * 120) % 360},100%,70%,${glow * 0.5})`; ctx.fillRect(x - wW / 2, RY - wH / 2, wW, wH); }
  const k0 = Math.floor(p) - 2;
  for (let k = k0; k <= k0 + 4; k++) { const y = RY + (k - p) * CELL; const sym = strip[((k % 8) + 8) % 8];
    if (v > 5) { ctx.globalAlpha = 0.3; for (let j = -2; j <= 2; j++) drawSymbol(ctx, sym, x, y + j * Math.min(60, v * 2.5), t); ctx.globalAlpha = 1; }
    else drawSymbol(ctx, sym, x, y, t); }
  const sh = ctx.createLinearGradient(0, RY - wH / 2, 0, RY + wH / 2); sh.addColorStop(0, 'rgba(0,0,0,0.55)'); sh.addColorStop(0.25, 'rgba(0,0,0,0)'); sh.addColorStop(0.75, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,0.55)');
  ctx.fillStyle = sh; ctx.fillRect(x - wW / 2, RY - wH / 2, wW, wH);
  ctx.restore();
  ctx.save(); ctx.lineWidth = 10; ctx.strokeStyle = glow > 0 ? `hsl(${(t * 600 + r * 120) % 360},100%,65%)` : '#3a3f4a'; if (glow > 0) { ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = 30; }
  ctx.beginPath(); ctx.roundRect(x - wW / 2, RY - wH / 2, wW, wH, 18); ctx.stroke(); ctx.restore();
}
function drawMachine(ctx, t, reach, glow) {
  const mw = 1200, mh = 640, mx = CX - mw / 2, my = RY - mh / 2 + 10;
  // 霓虹外框
  ctx.save(); const hue = (t * 300) % 360; ctx.shadowColor = reach ? '#ff2a3a' : `hsl(${hue},100%,60%)`; ctx.shadowBlur = 40;
  ctx.strokeStyle = reach ? '#ff6a6a' : `hsl(${hue},100%,70%)`; ctx.lineWidth = 12; ctx.beginPath(); ctx.roundRect(mx - 22, my - 22, mw + 44, mh + 44, 46); ctx.stroke(); ctx.restore();
  const cg = ctx.createLinearGradient(0, my, 0, my + mh); cg.addColorStop(0, '#5a6070'); cg.addColorStop(0.08, '#e8ecf4'); cg.addColorStop(0.15, '#8a90a0'); cg.addColorStop(0.9, '#2a2e38'); cg.addColorStop(1, '#6a7080');
  ctx.fillStyle = cg; ctx.beginPath(); ctx.roundRect(mx, my, mw, mh, 36); ctx.fill();
  ctx.fillStyle = '#0c0d12'; ctx.beginPath(); ctx.roundRect(mx + 30, my + 90, mw - 60, mh - 130, 24); ctx.fill();
  // 上方招牌
  ctx.save(); ctx.font = "64px 'Dela Gothic One'"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.shadowColor = '#ffcf3a'; ctx.shadowBlur = 20; ctx.fillStyle = '#fff2a0'; ctx.fillText('★ JACKPOT ★', CX, my + 46); ctx.restore();
  // 燈泡
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 26; i++) { for (const yy of [my + 92, my + mh - 30]) { const x = mx + 60 + i * (mw - 120) / 25; const on = ((i + Math.floor(t * 16)) % 3 === 0);
    const gr = ctx.createRadialGradient(x, yy, 0, x, yy, 16); gr.addColorStop(0, reach ? `rgba(255,${on ? 200 : 60},60,${on ? 1 : 0.4})` : `hsla(${(i * 20 + t * 300) % 360},100%,${on ? 85 : 55}%,${on ? 1 : 0.4})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gr; ctx.fillRect(x - 16, yy - 16, 32, 32); } }
  ctx.restore();
  for (let r = 0; r < 3; r++) drawReel(ctx, r, t, glow);
  // 中獎線
  ctx.save(); ctx.strokeStyle = glow > 0 ? `hsl(${(t * 800) % 360},100%,65%)` : 'rgba(255,40,60,0.85)'; ctx.lineWidth = glow > 0 ? 10 : 5; if (glow > 0) { ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = 30; }
  ctx.beginPath(); ctx.moveTo(mx + 40, RY); ctx.lineTo(mx + mw - 40, RY); ctx.stroke();
  ctx.fillStyle = ctx.strokeStyle; for (const [ax, d] of [[mx + 40, 1], [mx + mw - 40, -1]]) { ctx.beginPath(); ctx.moveTo(ax, RY - 22); ctx.lineTo(ax + d * 30, RY); ctx.lineTo(ax, RY + 22); ctx.fill(); }
  ctx.restore();
}
function bigWord(ctx, txt, x, y, s, rot, fill, stroke = '#1a0838') {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s); ctx.font = "150px 'Dela Gothic One', 'Noto Sans TC'"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  ctx.strokeStyle = stroke; ctx.lineWidth = 40; ctx.strokeText(txt, 0, 0); ctx.strokeStyle = '#fff'; ctx.lineWidth = 12; ctx.strokeText(txt, 0, 0); ctx.fillStyle = fill; ctx.fillText(txt, 0, 0); ctx.restore();
}
function slotMain(ctx, m, t) {
  const hits = [[0, 1], [0.3, 0.8], [0.55, 0.5]]; for (let b = 0.8; b < 3.2; b += 0.4) hits.push([b, 0.35]);
  const pk = decay(m, hits, 13);
  ctx.save(); ctx.translate(CX, CY); ctx.scale(1 + pk * 0.06, 1 + pk * 0.06); ctx.translate(-CX, -CY); shakeAt(ctx, t, 4 + pk * 30);
  rainbowBG(ctx, t * 2.6);
  // 背後巨大 777
  ctx.save(); ctx.globalAlpha = 0.28; ctx.font = "620px 'Dela Gothic One'"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.translate(CX, CY + 20); ctx.scale(1 + pk * 0.08, 1 + pk * 0.08); ctx.fillStyle = '#fff'; ctx.fillText('777', 0, 0); ctx.restore();
  coinFountain(ctx, m, 0, 3.0, 220);
  const gk = lin(m, 0.12, 0.42); if (gk > 0) { if (gk < 1) for (let k = 1; k <= 4; k++) drawImg(ctx, silhouette(GIRL_SIL, `hsl(${k * 70},100%,60%)`), 1500 + (1 - eo5(gk)) * 900 + k * 90 * (1 - gk), 820, 1700, 0.03, 0.35);
    girlAt(ctx, 1500 + (1 - eo5(gk)) * 900, 820, 1700 + pk * 40, t); }
  const tk = lin(m, 0.3, 0.48);
  if (tk > 0) { const s = tk < 1 ? 2.6 - 1.6 * eback(tk, 1.4) : 1 + pk * 0.08;
    if (m > 0.55) { const bp = ((m - 0.3) % 0.2) / 0.2; ctx.save(); ctx.globalAlpha = (1 - bp) * 0.45; titleText(ctx, t, 730, 420, 1.3 * (1 + bp * 0.35), -0.08); ctx.restore(); }
    title3D(ctx, t, 730, 420, s * 1.3, -0.08, 18, ['#2a0a50', '#4a1080']); }
  subLine(ctx, t, eo(lin(m, 0.6, 0.8)));
  mascotAt(ctx, t, lin(m, 0.55, 0.85));
  ctx.restore();
  confetti(ctx, m, 0, 120, ['#ff5aa5', '#ffe14a', '#5ad8ff', '#7aff8a', '#fff'], 7);
  if (m > 0.5) { const e = 1 - eo5(lin(m, 0.5, 0.7)); tickerBand(ctx, t, 92 - e * 180, -1); tickerBand(ctx, t, H - 92 + e * 180, 1); }
  ledFrame(ctx, t);
  if (m >= 0.3) flash(ctx, (1 - lin(m, 0.3, 0.4)) * 0.4, '#fff');
}
function sceneSlot(ctx, t) {
  const D = CFG.dur, JP = 4.0, EX = D - 0.6;
  if (t >= EX) { const k = lin(t, EX, D - 0.02); exitSmear(ctx, k, Math.floor(t * 60), (c) => slotMain(c, t - JP, t)); return; }
  if (t >= JP) { slotMain(ctx, t - JP, t); flash(ctx, (1 - lin(t, JP, JP + 0.18)) * 0.85); return; }
  const reach = t >= 1.9 && t < 3.62, miss = t >= 3.4 && t < 3.62, win = t >= 3.8;
  const appear = eo5(lin(t, 0, 0.4));
  // 背景
  ctx.fillStyle = `rgba(0,0,0,${0.8 * appear})`; ctx.fillRect(0, 0, W, H);
  if (reach) { ctx.save(); ctx.globalAlpha = miss ? 0.35 : 0.65 + Math.sin(t * 25) * 0.15; palBG(ctx, t, PAL.red, CX + 340, RY); ctx.restore(); }
  if (t >= 3.62) { ctx.save(); ctx.globalAlpha = 0.8; rainbowBG(ctx, t * 3); ctx.restore(); }
  // 鏡頭推近第三輪
  const push = reach && !miss ? eo(lin(t, 2.3, 3.4)) * 0.45 : (miss ? 0.45 - 0.1 * eo(lin(t, 3.4, 3.62)) : 0);
  const pull = t >= 3.62 ? (1 - eo5(lin(t, 3.62, 3.78))) * 0.35 : 0;
  const z = 1 + push + pull, fx = CX + 340 * Math.min(1, (push + pull) / 0.45);
  const hitList = [[1.4, 0.6], [1.9, 0.8], [3.4, 0.5], [3.62, 1.2], [3.8, 0.9]];
  ctx.save(); shakeAt(ctx, t, decay(t, hitList, 10) * 26 + (reach && !miss ? 3 : 0));
  ctx.translate(fx, RY); ctx.scale(z, z); ctx.translate(-fx, -RY);
  ctx.translate(0, (1 - appear) * 900);
  drawMachine(ctx, t, reach, win ? 1 : 0);
  // 777 光柱
  if (win) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; const k = lin(t, 3.8, 4.0);
    for (let r = 0; r < 3; r++) { const gr = ctx.createLinearGradient(0, RY, 0, -200); gr.addColorStop(0, `hsla(${(t * 600 + r * 120) % 360},100%,70%,0.9)`); gr.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gr; ctx.fillRect(RX[r] - 90 * k, -200, 180 * k, RY + 200); } ctx.restore(); }
  ctx.restore();
  if (miss) { ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(0, 0, W, H); }
  // 字卡
  if (reach && !miss) { const k = lin(t, 1.92, 2.08); const s = k < 1 ? 2.2 - 1.2 * eback(k, 1.6) : 1 + Math.sin(t * 20) * 0.03;
    const col = Math.floor(t * 10) % 2 ? '#ff2a3a' : '#ffe14a'; bigWord(ctx, 'REACH!!', CX, 175, s * 1.05, -0.05, col); }
  if (t >= 3.62 && t < 4.0) { const k = lin(t, 3.62, 3.74); bigWord(ctx, '復活!!', CX - 560, 880, (k < 1 ? 2.4 - 1.4 * eback(k, 1.6) : 1) * 1.1, -0.18, rainbowFill(ctx, -60, 60, t)); }
  if (win) { const k = lin(t, 3.82, 3.95); bigWord(ctx, 'JACKPOT!!', CX, 175, (k < 1 ? 2.2 - 1.2 * eback(k, 1.6) : 1) * 1.1, -0.04, rainbowFill(ctx, -60, 60, t)); }
  if (t >= 3.62) flash(ctx, (1 - lin(t, 3.62, 3.74)) * 0.6, '#fff');
  for (const ts of [1.4, 1.9]) if (t >= ts) flash(ctx, (1 - lin(t, ts, ts + 0.08)) * 0.18, '#fff');
}

// ---------------- ×100 神降臨 ----------------
let SHARDS = null;
function makeShards() {
  const cols = 9, rows = 6, P = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) { const edge = i === 0 || j === 0 || i === cols || j === rows;
    P.push([i / cols * W + (edge ? 0 : (R(i + j * 20, 1) - 0.5) * W / cols * 0.8), j / rows * H + (edge ? 0 : (R(i + j * 20, 2) - 0.5) * H / rows * 0.8)]); }
  const S = [], id = (i, j) => j * (cols + 1) + i;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = P[id(i, j)], b = P[id(i + 1, j)], c = P[id(i + 1, j + 1)], d = P[id(i, j + 1)];
    for (const tri of (R(i, j) < 0.5 ? [[a, b, c], [a, c, d]] : [[a, b, d], [b, c, d]])) { const cx = (tri[0][0] + tri[1][0] + tri[2][0]) / 3, cy = (tri[0][1] + tri[1][1] + tri[2][1]) / 3; S.push({ tri, cx, cy, k: S.length }); } }
  return S;
}
function cosmos(ctx, t, warp) {
  const bg = ctx.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#020010'); bg.addColorStop(0.6, '#0e0630'); bg.addColorStop(1, '#2a0a3a');
  ctx.fillStyle = bg; ctx.fillRect(-60, -60, W + 120, H + 120);
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 7; i++) { const hue = (i * 52 + t * 40) % 360; const x = CX + Math.cos(i * 1.7 + t * 0.15) * 700, y = CY + Math.sin(i * 2.3 + t * 0.12) * 380;
    const gr = ctx.createRadialGradient(x, y, 0, x, y, 650); gr.addColorStop(0, `hsla(${hue},90%,55%,0.28)`); gr.addColorStop(1, `hsla(${hue},90%,40%,0)`); ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H); }
  for (let i = 0; i < 220; i++) { const a = R(i, 41) * Math.PI * 2, d = ((R(i, 42) + t * (0.08 + warp * 0.9)) % 1); const r = d * d * 1500;
    const x = 1350 + Math.cos(a) * r, y = 380 + Math.sin(a) * r, len = 2 + warp * r * 0.25;
    ctx.strokeStyle = `rgba(255,255,255,${0.3 + d * 0.7})`; ctx.lineWidth = 1 + d * 2.5; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - Math.cos(a) * len, y - Math.sin(a) * len); ctx.stroke(); }
  ctx.restore();
}
function haloRing(ctx, t, x, y, r, a, pulse) {
  ctx.save(); ctx.globalAlpha = a; ctx.translate(x, y); ctx.globalCompositeOperation = 'lighter';
  ctx.shadowColor = 'rgba(255,220,120,1)'; ctx.shadowBlur = 40 + pulse * 40;
  ctx.strokeStyle = `rgba(255,236,160,${0.9})`; ctx.lineWidth = 14 + pulse * 10; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.stroke();
  ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, r * 0.82, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, r * 1.12, 0, 7); ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.save(); ctx.rotate(t * 0.4); ctx.strokeStyle = 'rgba(255,240,190,0.9)'; ctx.lineWidth = 5;
  for (let i = 0; i < 48; i++) { const an = i / 48 * Math.PI * 2, l = i % 4 ? 16 : 40; ctx.beginPath(); ctx.moveTo(Math.cos(an) * r * 1.12, Math.sin(an) * r * 1.12); ctx.lineTo(Math.cos(an) * (r * 1.12 + l), Math.sin(an) * (r * 1.12 + l)); ctx.stroke(); }
  ctx.restore();
  ctx.save(); ctx.rotate(-t * 0.7); ctx.fillStyle = 'rgba(255,250,220,0.95)';
  for (let i = 0; i < 12; i++) { const an = i / 12 * Math.PI * 2; ctx.save(); ctx.translate(Math.cos(an) * r * 0.91, Math.sin(an) * r * 0.91); ctx.rotate(an); ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(9, 0); ctx.lineTo(0, 14); ctx.lineTo(-9, 0); ctx.fill(); ctx.restore(); }
  ctx.strokeStyle = 'rgba(255,230,160,0.35)'; ctx.lineWidth = 3; ctx.beginPath();
  for (let i = 0; i <= 12; i++) { const an = i * 5 / 12 * Math.PI * 2; i ? ctx.lineTo(Math.cos(an) * r * 0.8, Math.sin(an) * r * 0.8) : ctx.moveTo(Math.cos(an) * r * 0.8, Math.sin(an) * r * 0.8); } ctx.stroke();
  ctx.restore(); ctx.restore();
}
function fireworksAt(ctx, t, list) {
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const [ft, fx, fy, hue] of list) { const p = t - ft; if (p < 0 || p > 1.1) continue;
    for (let i = 0; i < 64; i++) { const a = i / 64 * Math.PI * 2 + R(i, ft); const r = eo(p / 1.1) * (260 + R(i, 7) * 90);
      const x = fx + Math.cos(a) * r, y = fy + Math.sin(a) * r + 170 * p * p, q = p / 1.1;
      ctx.strokeStyle = `hsla(${(hue + i * 5) % 360},100%,${70 + 20 * (1 - q)}%,${1 - q})`; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - Math.cos(a) * 34 * (1 - q), y - Math.sin(a) * 34 * (1 - q)); ctx.stroke(); }
    star4(ctx, fx, fy, 140 * (1 - p / 1.1), '#fff', 1 - p / 1.1); }
  ctx.restore();
}
function headPos(gx, gy, gh) { const w = GIRL.width * gh / GIRL.height; return [gx - w / 2 + FACE.x * w, gy - gh / 2 + FACE.y * gh]; }
function godMain(ctx, t) {   // t：本級時間（2.9 之後）
  const LAND = 4.1, TT = 4.35, hits = [[LAND, 1], [TT, 1.2], [4.85, 0.8]]; for (let b = 5.15; b < CFG.dur - 0.8; b += 0.4) hits.push([b, 0.4]);
  const pk = decay(t, hits, 12);
  ctx.save(); ctx.translate(CX, CY); ctx.scale(1 + pk * 0.06, 1 + pk * 0.06); ctx.translate(-CX, -CY); shakeAt(ctx, t, 3 + pk * 34);
  const warp = t < 3.7 ? 1 - lin(t, 2.9, 3.7) * 0.85 : 0.15;
  cosmos(ctx, t, warp);
  const gx = 1360, gh = 1700, gyF = 820;
  const dk = lin(t, 3.05, LAND), gy = gyF - (1 - eo(dk)) * 1900;
  // 光柱
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; const pa = lin(t, 2.9, 3.2) * (0.7 + pk * 0.3);
  let gr = ctx.createLinearGradient(gx - 300, 0, gx + 300, 0); gr.addColorStop(0, 'rgba(255,240,200,0)'); gr.addColorStop(0.5, `rgba(255,250,230,${0.55 * pa})`); gr.addColorStop(1, 'rgba(255,240,200,0)');
  ctx.fillStyle = gr; ctx.fillRect(gx - 300, -60, 600, H + 120);
  gr = ctx.createLinearGradient(gx - 70, 0, gx + 70, 0); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, `rgba(255,255,255,${0.8 * pa})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gr; ctx.fillRect(gx - 70, -60, 140, H + 120);
  if (t > LAND) godRays(ctx, gx, 300, 36, `rgba(255,240,190,${0.1 + pk * 0.15})`, t * 0.3, 2600, 0.45);
  if (t > LAND) for (let h = 0; h < 6; h++) godRays(ctx, gx, 300, 6, `hsla(${(h * 60 + t * 90) % 360},100%,60%,${0.16 * lin(t, LAND, LAND + 0.4)})`, -t * 0.25 + h * Math.PI / 18, 2600, 0.5);
  ctx.restore();
  // 光環（跟著頭）
  if (GIRL) { const [hx, hy] = headPos(gx, gy, gh); haloRing(ctx, t, hx, hy - 20, 330 + pk * 30, lin(t, 3.4, 4.0), decay(t, hits, 8)); }
  // 羽毛
  ctx.save(); for (let i = 0; i < 50; i++) { const st = 2.9 + R(i, 51) * 4, l = t - st; if (l < 0) continue; const y = -40 + l * (90 + R(i, 52) * 120); if (y > H + 40) continue;
    const x = gx + (R(i, 53) - 0.5) * 1500 + Math.sin(l * 2 + i) * 80; ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(l * 2.5 + i) * 0.8);
    ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.beginPath(); ctx.ellipse(0, 0, 7, 22, 0, 0, 7); ctx.fill(); ctx.restore(); } ctx.restore();
  // 角色降臨：先是白色光影，著地後轉成彩色
  if (GIRL && dk > 0) { const wk = lin(t, 3.6, LAND + 0.1);
    neonOutline(ctx, GIRL_SIL, gx, gy, gh + pk * 40, t, 0.03);
    drawImg(ctx, GIRL, gx, gy, gh + pk * 40, 0.03, wk);
    if (wk < 1) drawImg(ctx, silhouette(GIRL_SIL, '#fffbe8'), gx, gy, gh + pk * 40, 0.03, 1 - wk); }
  coins(ctx, t - TT + T_HIT); coins(ctx, t - 4.85 + T_HIT);
  const tk = lin(t, TT, TT + 0.2);
  if (tk > 0) { const s = tk < 1 ? 3.2 - 2.2 * eback(tk, 1.4) : 1 + pk * 0.08;
    if (t > TT + 0.25) { const bp = ((t - TT) % 0.2) / 0.2; ctx.save(); ctx.globalAlpha = (1 - bp) * 0.5; titleText(ctx, t, 640, 420, 1.45 * (1 + bp * 0.4), -0.08); ctx.restore(); }
    title3D(ctx, t, 640, 420, s * 1.45, -0.08, 22, ['#3a1a00', '#7a4a00']); }
  premiumExtra(ctx, t - 0.23, pk);   // ×100 徽章（4.85 砸下）
  subLine(ctx, t, eo(lin(t, 4.95, 5.15)), 760, 760, 1.25);
  mascotAt(ctx, t, lin(t, 5.05, 5.35), 230, 870, 470);
  fireworksAt(ctx, t, [[5.3, 420, 220, 50], [5.65, 1100, 160, 300], [6.0, 760, 120, 180], [6.35, 260, 360, 10], [6.7, 1550, 220, 120], [7.05, 980, 260, 260], [7.4, 420, 160, 330], [7.75, 1300, 140, 60], [8.1, 700, 220, 200]]);
  ctx.restore();
  confetti(ctx, t, 4.35, 200, ['#ffe27a', '#fff6c0', '#ff5aa5', '#5ad8ff', '#ffffff'], 5);
  if (t > 4.6) { const e = 1 - eo5(lin(t, 4.6, 4.8)); tickerBand(ctx, t, 92 - e * 180, -1); tickerBand(ctx, t, H - 92 + e * 180, 1); }
  if (t > 4.4) ledFrame(ctx, t);
  if (t >= LAND) flash(ctx, (1 - lin(t, LAND, LAND + 0.12)) * 0.55, '#fff3c8');
  if (t >= TT) flash(ctx, (1 - lin(t, TT, TT + 0.12)) * 0.75, '#fff');
}
function sceneGod(ctx, t) {
  const D = CFG.dur, SH = 2.9, EX = D - 0.8;
  if (!SHARDS) SHARDS = makeShards();
  if (t < 0.5) { sceneTeaser(bctx, t * 0.8); ctx.filter = `hue-rotate(${(t * 700) % 360}deg) saturate(1.6)`; ctx.drawImage(buf, 0, 0); ctx.filter = 'none'; return; }
  if (t < 1.1) {   // 凍結：畫面卡住＋訊號崩壞
    const f = Math.floor(t * 60), stut = Math.floor(t * 20) % 3;
    bctx.setTransform(1, 0, 0, 1, 0, 0); sceneTeaser(bctx, 0.4 - stut * 0.004);
    ctx.filter = 'hue-rotate(200deg) saturate(1.6)'; ctx.drawImage(buf, 0, 0); ctx.filter = 'none';
    const tmp = mk(); tmp.getContext('2d').drawImage(cv, 0, 0); ctx.clearRect(0, 0, W, H); sliceShift(ctx, tmp, t, 260 * lin(t, 0.5, 1.1) + 40, f);
    ctx.save(); for (let i = 0; i < 14; i++) { ctx.fillStyle = `hsla(${R(f, i) * 360},100%,60%,0.75)`; ctx.fillRect(R(f, i + 20) * W, R(f, i + 40) * H, 40 + R(f, i + 60) * 420, 8 + R(f, i + 80) * 50); } ctx.restore();
    ctx.save(); ctx.globalAlpha = 0.18; for (let y = 0; y < H; y += 4) { ctx.fillStyle = R(f, y) < 0.5 ? '#000' : '#fff'; ctx.fillRect(0, y, W, 2); } ctx.restore();
    if (t > 1.0) flash(ctx, lin(t, 1.0, 1.1), '#000');
    return;
  }
  if (t < SH) {   // 全黑 → 裂痕
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    const steps = [[2.0, 0.28], [2.3, 0.55], [2.6, 0.85]]; let gro = 0; for (const [ts, gv] of steps) if (t >= ts) gro = gv * (0.85 + 0.15 * eo5(lin(t, ts, ts + 0.08)));
    if (gro > 0) { ctx.save(); shakeAt(ctx, t, decay(t, steps.map(([a]) => [a, 1]), 14) * 22);
      ctx.save(); ctx.shadowColor = `hsl(${(t * 400) % 360},100%,60%)`; ctx.shadowBlur = 30; cracks(ctx, 77, CX + 60, CY - 30, gro, `hsl(${(t * 400) % 360},100%,75%)`, 9); ctx.restore();
      cracks(ctx, 77, CX + 60, CY - 30, gro, '#fff', 3);
      const gl = ctx.createRadialGradient(CX + 60, CY - 30, 0, CX + 60, CY - 30, 120 + gro * 300); gl.addColorStop(0, `rgba(255,255,255,${0.5 * gro})`); gl.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gl; ctx.fillRect(0, 0, W, H); ctx.restore(); }
    if (t > 2.65) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = `rgba(255,255,255,${ei(lin(t, 2.65, SH)) * 0.35})`; ctx.fillRect(0, 0, W, H); ctx.restore(); }
    return;
  }
  if (t >= EX) {   // 昇天退場：白光上升後淡出
    const k = lin(t, EX, D - 0.02);
    bctx.setTransform(1, 0, 0, 1, 0, 0); bctx.globalAlpha = 1; bctx.clearRect(0, 0, W, H); godMain(bctx, t);
    ctx.save(); ctx.globalAlpha = 1 - ei(lin(k, 0.35, 1)); ctx.translate(CX, CY); ctx.scale(1 + k * 0.08, 1 + k * 0.08); ctx.translate(-CX, -CY - k * 120); ctx.drawImage(buf, 0, 0); ctx.restore();
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; const gr = ctx.createLinearGradient(0, H, 0, H - 1600 * eo(k)); gr.addColorStop(0, `rgba(255,250,230,${Math.sin(k * Math.PI) * 0.9})`); gr.addColorStop(1, 'rgba(255,250,230,0)');
    ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H); ctx.restore();
    ctx.save(); ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = `rgba(0,0,0,${ei(lin(k, 0.6, 1))})`; ctx.fillRect(0, 0, W, H); ctx.restore();
    return;
  }
  godMain(ctx, t);
  // 玻璃碎片往鏡頭飛
  const k = lin(t, SH, SH + 0.75);
  if (k < 1) { ctx.save();
    for (const s of SHARDS) { const q = eo(Math.min(1, k * (0.8 + R(s.k, 1) * 0.6))); const dx = s.cx - CX, dy = s.cy - CY;
      const sc = 1 + q * (1.5 + R(s.k, 2) * 2); const nx = CX + dx * (1 + q * 2.2), ny = CY + dy * (1 + q * 2.2) + q * q * 300;
      ctx.save(); ctx.globalAlpha = 1 - ei(q); ctx.translate(nx, ny); ctx.rotate((R(s.k, 3) - 0.5) * 5 * q); ctx.scale(sc, sc);
      ctx.beginPath(); ctx.moveTo(s.tri[0][0] - s.cx, s.tri[0][1] - s.cy); ctx.lineTo(s.tri[1][0] - s.cx, s.tri[1][1] - s.cy); ctx.lineTo(s.tri[2][0] - s.cx, s.tri[2][1] - s.cy); ctx.closePath();
      ctx.fillStyle = '#05050a'; ctx.fill(); ctx.strokeStyle = `hsla(${(s.k * 37 + t * 300) % 360},100%,80%,0.9)`; ctx.lineWidth = 3 / sc; ctx.stroke(); ctx.restore(); }
    ctx.restore(); }
  if (t < SH + 0.15) flash(ctx, (1 - lin(t, SH, SH + 0.15)) * 0.7, '#fff');
}

// 覆寫高階等級
Object.assign(TIERS.g25, { kind: 'gate', dur: 5.6, pal: 'gold', title: '大量贈訂!!', ticker: 'GOLDEN ★ BIG CHANCE ★', mascot: true, coins: 80 });
Object.assign(TIERS.g50, { kind: 'slot', dur: 7.6, pal: 'rainbow', title: '大物降臨!!', ticker: 'JACKPOT ★ 777 ★', mascot: true, coins: 90 });
Object.assign(TIERS.g100, { kind: 'god', dur: 9.4, pal: 'premium', title: '神降臨!!', ticker: 'PREMIUM ★ 神降臨 ★', mascot: true, coins: 120 });
const HI = { gate: sceneGate, slot: sceneSlot, god: sceneGod };

// ======================= 第三輪：×10 PUSH／各級獨立結尾構圖／×50 慢速復活／×100 加碼 =======================
// （同名 function 會覆寫 tier_hi.js 的版本）
function glyph(ctx, t, ch, x, y, s, rot, pal, depth = 0, ext = ['#3a1a00', '#7a4a00']) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s);
  ctx.font = "200px 'Dela Gothic One', 'Noto Sans TC'"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  for (let i = depth; i >= 1; i--) { ctx.strokeStyle = ext[i % 2]; ctx.lineWidth = 56; ctx.strokeText(ch, i * 1.4, i * 2.2); }
  ctx.shadowColor = pal.glow; ctx.shadowBlur = 40; ctx.strokeStyle = '#1a0838'; ctx.lineWidth = 56; ctx.strokeText(ch, 0, 0); ctx.shadowBlur = 0;
  const gold = ctx.createLinearGradient(0, -110, 0, 110); gold.addColorStop(0, '#fff6c0'); gold.addColorStop(0.45, '#ffb21a'); gold.addColorStop(0.55, '#c76a00'); gold.addColorStop(1, '#ffe27a');
  ctx.strokeStyle = gold; ctx.lineWidth = 34; ctx.strokeText(ch, 0, 0); ctx.strokeStyle = '#fff'; ctx.lineWidth = 10; ctx.strokeText(ch, 0, 0);
  ctx.fillStyle = palFill(ctx, -95, 95, t, pal); ctx.fillText(ch, 0, 0);
  ctx.save(); ctx.beginPath(); ctx.rect(-300, -120, 600, 95); ctx.clip(); ctx.globalAlpha = 0.35; ctx.fillStyle = '#fff'; ctx.fillText(ch, 0, 0); ctx.restore();
  ctx.restore();
}
function splitTitle(txt) { const out = []; for (const ch of Array.from(txt)) { if (ch === '!' && out.length && /^!+$/.test(out[out.length - 1])) out[out.length - 1] += ch; else if (ch !== ' ') out.push(ch); } return out; }
let MASCOT_FLIP = null;
function mascotFlip() { if (!MASCOT) return null; if (!MASCOT_FLIP || MASCOT_FLIP.src !== MASCOT) { const c = mk(MASCOT.width, MASCOT.height), x = c.getContext('2d'); x.translate(c.width, 0); x.scale(-1, 1); x.drawImage(MASCOT, 0, 0); MASCOT_FLIP = { c, src: MASCOT }; } return MASCOT_FLIP.c; }
function mascotAt2(ctx, t, k, x, y, h, flip = false) {
  const img = flip ? mascotFlip() : MASCOT; if (!img || k <= 0) return;
  const s = eback(k, 2.6), bob = Math.abs(Math.sin(t * 15.7 + (flip ? 1 : 0))) * -26, mr = (flip ? 0.1 : -0.1) + Math.sin(t * 15.7) * 0.08;
  neonOutline(ctx, img, x, y + bob, h * s, t + 0.3, mr); drawImg(ctx, img, x, y + bob, h * s, mr);
}

// ---------------- ×25 結尾：直書大字（左）＋聚光角色（中右） ----------------
function gateMain(ctx, m, t) {
  const pal = PAL.gold, chars = splitTitle(CFG.title);
  const hits = [[0, 1]]; chars.forEach((c, i) => hits.push([0.35 + i * 0.1, 0.55])); for (let b = 1.2; b < 3.4; b += 0.4) hits.push([b, 0.3]);
  const pk = decay(m, hits, 13);
  ctx.save(); ctx.translate(CX, CY); ctx.scale(1 + pk * 0.04, 1 + pk * 0.04); ctx.translate(-CX, -CY); shakeAt(ctx, t, 4 + pk * 22);
  const bg = ctx.createRadialGradient(1250, 200, 0, 1250, 200, 1700);
  bg.addColorStop(0, '#fffbe6'); bg.addColorStop(0.15, '#ffe27a'); bg.addColorStop(0.45, '#d08a00'); bg.addColorStop(0.8, '#5a2a00'); bg.addColorStop(1, '#1a0a00');
  ctx.fillStyle = bg; ctx.fillRect(-60, -60, W + 120, H + 120);
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  godRays(ctx, 1250, -300, 22, 'rgba(255,240,170,0.13)', 1.1 + Math.sin(m * 0.8) * 0.12, 2600, 0.4);
  const sp = ctx.createLinearGradient(1250, 0, 1250, H); sp.addColorStop(0, 'rgba(255,250,210,0.8)'); sp.addColorStop(1, 'rgba(255,220,120,0.12)');
  ctx.fillStyle = sp; ctx.beginPath(); ctx.moveTo(1120, -60); ctx.lineTo(1380, -60); ctx.lineTo(1700, H + 60); ctx.lineTo(800, H + 60); ctx.fill();
  const fl = ctx.createRadialGradient(1250, 1010, 0, 1250, 1010, 520); fl.addColorStop(0, 'rgba(255,250,220,0.6)'); fl.addColorStop(1, 'rgba(255,220,120,0)');
  ctx.fillStyle = fl; ctx.save(); ctx.translate(0, 1010); ctx.scale(1, 0.22); ctx.translate(0, -1010); ctx.fillRect(600, 400, 1300, 1300); ctx.restore();
  ctx.restore();
  const gk = lin(m, 0.1, 0.5); if (gk > 0) girlAt(ctx, 1250, 840 + (1 - eo5(gk)) * 700, 1720 + pk * 30, t);
  // 直書大字（逐字砸下）
  const n = chars.length, step = Math.min(200, 960 / n), y0 = CY - step * (n - 1) / 2;
  if (isLatinTitle()) heroTitle(ctx, t, 300, CY, lin(m, 0.35, 0.53), { maxW: 900, rot: -Math.PI / 2, pk });   /* 英文標題不逐字直排，整行轉 90 度 */
  else chars.forEach((c, i) => { const k = lin(m, 0.35 + i * 0.1, 0.5 + i * 0.1); if (k <= 0) return;
    const s = k < 1 ? 2.6 - 1.65 * eback(k, 1.5) : 0.95 + decay(m, [[0.35 + i * 0.1, 1]], 10) * 0.06;
    glyph(ctx, t, c, 300 + (i % 2 ? 14 : -14), y0 + i * step, s * (c.length > 1 ? 0.9 : 1), (i % 2 ? 0.05 : -0.05), pal, 12, ['#5a3000', '#7a4200']); });
  for (let i = 0; i < n; i++) coins(ctx, m - 0.35 - i * 0.1 + T_HIT);
  subLine(ctx, t, eo(lin(m, 0.95, 1.15)), 1300, 955, 1.0);
  mascotAt2(ctx, t, lin(m, 1.05, 1.35), 690, 900, 380);
  ctx.restore();
  confetti(ctx, m, 0.05, 170, ['#ffe27a', '#fff6c0', '#ffb21a', '#ffffff', '#ff5a5a'], 3);
  ledFrameHue(ctx, t, (i) => 38 + ((i * 7 + t * 80) % 20));
  if (m >= 0.35) flash(ctx, (1 - lin(m, 0.35, 0.45)) * 0.3, '#fff3b0');
}

// ---------------- ×50：慢速差一格 → 靜止 → 倒退復活 ----------------
const SL = { STOP: 4.35, REV: 5.0, LOCK: 5.42, JP: 5.68 };
function reelPos(r, t) {
  const v = 14, t0 = 0.5, sp = (tt) => tt < t0 ? 0 : (tt - t0 < 0.25 ? v * Math.pow(tt - t0, 2) / 0.5 : v * (tt - t0 - 0.125));
  if (r === 0) { if (t < 1.4) return sp(t); const a = sp(1.4), b = 14; return a + (b - a) * eo(lin(t, 1.4, 1.6)) - 0.12 * Math.sin(lin(t, 1.6, 1.85) * Math.PI); }
  if (r === 1) { if (t < 1.9) return sp(t); const a = sp(1.9), b = 21; return a + (b - a) * eo(lin(t, 1.9, 2.1)) - 0.12 * Math.sin(lin(t, 2.1, 2.35) * Math.PI); }
  if (t < 1.9) return sp(t);
  const a = sp(1.9), K = 1.6, A = (26.5 - a) / (1 - Math.exp(-K * (SL.STOP - 1.9)));
  if (t < SL.STOP) return a + A * (1 - Math.exp(-K * (t - 1.9)));
  if (t < SL.REV) { const tw = lin(t, 4.68, 4.84); return 26.5 - (tw > 0 && tw < 1 ? Math.sin(tw * Math.PI * 3) * 0.04 : 0); }
  return 26.5 - 0.5 * eback(lin(t, SL.REV, SL.LOCK), 1.8);
}
function odometer(ctx, x, y, val, t) {   // 兩位數滾輪計數器
  const digits = [Math.floor(val / 10) + Math.max(0, (val % 10) - 9), val % 10];
  digits.forEach((dv, j) => { const cx = x + j * 170, wW = 150, wH = 210;
    ctx.save(); ctx.beginPath(); ctx.roundRect(cx - wW / 2, y - wH / 2, wW, wH, 16); const bg = ctx.createLinearGradient(0, y - wH / 2, 0, y + wH / 2); bg.addColorStop(0, '#3a0010'); bg.addColorStop(0.5, '#8a0020'); bg.addColorStop(1, '#3a0010');
    ctx.fillStyle = bg; ctx.fill(); ctx.clip();
    ctx.font = "170px 'Dela Gothic One'"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let k = Math.floor(dv) - 1; k <= Math.floor(dv) + 2; k++) { const yy = y + (k - dv) * -wH + 8; const d = ((k % 10) + 10) % 10;
      const gg = ctx.createLinearGradient(0, yy - 70, 0, yy + 70); gg.addColorStop(0, '#fff6c0'); gg.addColorStop(1, '#ffb000'); ctx.fillStyle = gg; ctx.fillText(String(d), cx, yy); }
    const sh = ctx.createLinearGradient(0, y - wH / 2, 0, y + wH / 2); sh.addColorStop(0, 'rgba(0,0,0,0.6)'); sh.addColorStop(0.3, 'rgba(0,0,0,0)'); sh.addColorStop(0.7, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,0.6)');
    ctx.fillStyle = sh; ctx.fillRect(cx - wW / 2, y - wH / 2, wW, wH); ctx.restore();
    ctx.save(); ctx.lineWidth = 8; ctx.strokeStyle = `hsl(${(t * 400 + j * 90) % 360},100%,65%)`; ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = 20; ctx.beginPath(); ctx.roundRect(cx - wW / 2, y - wH / 2, wW, wH, 16); ctx.stroke(); ctx.restore(); });
}
function slotMain(ctx, m, t) {   // 結尾：角色在左指向右邊的大字＋計數器
  const done = 1.7, hits = [[0, 1], [0.3, 0.8], [done, 0.9]]; for (let b = 2.1; b < 3.4; b += 0.4) hits.push([b, 0.35]);
  const pk = decay(m, hits, 13);
  ctx.save(); ctx.translate(CX, CY); ctx.scale(1 + pk * 0.05, 1 + pk * 0.05); ctx.translate(-CX, -CY); shakeAt(ctx, t, 4 + pk * 28);
  rainbowBG(ctx, t * 2.6);
  ctx.save(); ctx.globalAlpha = 0.25; ctx.font = "560px 'Dela Gothic One'"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.translate(1250, 560); ctx.rotate(-0.06); ctx.scale(1 + pk * 0.08, 1 + pk * 0.08); ctx.fillStyle = '#fff'; ctx.fillText('777', 0, 0); ctx.restore();
  coinFountain(ctx, m, 0, 3.2, 240);
  const gk = lin(m, 0.1, 0.4);
  if (gk > 0) { const gx = 470 - (1 - eo5(gk)) * 900; if (gk < 1) for (let k = 1; k <= 4; k++) drawImg(ctx, silhouette(GIRL_SIL, `hsl(${k * 70},100%,60%)`), gx - k * 90 * (1 - gk), 830, 1700, -0.02, 0.35);
    neonOutline(ctx, GIRL_SIL, gx, 830, 1700 + pk * 40, t, -0.02); drawImg(ctx, GIRL, gx, 830, 1700 + pk * 40, -0.02); }
  const tk = lin(m, 0.3, 0.48);
  if (tk > 0) { const s = tk < 1 ? 2.6 - 1.6 * eback(tk, 1.4) : 1 + pk * 0.06;
    title3D(ctx, t, 1250, 290, s * 1.05, -0.06, 18, ['#2a0a50', '#4a1080']); }
  // 名字＋計數器
  const nk = eo(lin(m, 0.5, 0.7));
  if (nk > 0) { ctx.save(); ctx.globalAlpha = nk;
    ctx.fillStyle = 'rgba(20,6,40,0.85)'; ctx.beginPath(); ctx.moveTo(840, 480); ctx.lineTo(1780, 460); ctx.lineTo(1760, 800); ctx.lineTo(860, 815); ctx.fill();
    ctx.font = "900 54px 'Noto Sans TC'"; ctx.textAlign = 'center'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#1a0838'; ctx.lineWidth = 12; fitText(ctx, CFG.sub1, 1300, 530, 860, "900 54px 'Noto Sans TC'", '#fff', '#1a0838', 12, 'center');
    const c = CFG.n * eo(lin(m, 0.6, done));
    odometer(ctx, 1060, 660, c, t);
    const ds = m >= done ? 1 + decay(m, [[done, 1]], 8) * 0.25 : 1;
    ctx.save(); ctx.translate(1530, 665); ctx.scale(ds, ds); ctx.font = "900 92px 'Noto Sans TC'"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.strokeStyle = '#1a0838'; ctx.lineWidth = 16; ctx.strokeText(LX('lblGift0'), 0, 0, 400); const ag = ctx.createLinearGradient(0, -46, 0, 46); ag.addColorStop(0, '#fff3a0'); ag.addColorStop(1, '#ff7a00'); ctx.fillStyle = ag; ctx.fillText(LX('lblGift0'), 0, 0, 400); ctx.restore();
    ctx.restore(); }
  mascotAt2(ctx, t, lin(m, 0.8, 1.1), 1690, 935, 300, true);
  ctx.restore();
  confetti(ctx, m, 0, 130, ['#ff5aa5', '#ffe14a', '#5ad8ff', '#7aff8a', '#fff'], 7);
  if (m > 0.5) { const e = 1 - eo5(lin(m, 0.5, 0.7)); tickerBand(ctx, t, 92 - e * 180, -1); tickerBand(ctx, t, H - 92 + e * 180, 1); }
  ledFrame(ctx, t);
  if (m >= 0.3) flash(ctx, (1 - lin(m, 0.3, 0.4)) * 0.4, '#fff');
  if (m >= done) flash(ctx, (1 - lin(m, done, done + 0.1)) * 0.3, '#ffe680');
}
function sceneSlot(ctx, t) {
  const D = CFG.dur, JP = SL.JP, EX = D - 0.6;
  if (t >= EX) { const k = lin(t, EX, D - 0.02); exitSmear(ctx, k, Math.floor(t * 60), (c) => slotMain(c, t - JP, t)); return; }
  if (t >= JP) { slotMain(ctx, t - JP, t); flash(ctx, (1 - lin(t, JP, JP + 0.18)) * 0.85); return; }
  const reach = t >= 1.9 && t < SL.STOP, miss = t >= SL.STOP && t < SL.REV, rev = t >= SL.REV, win = t >= SL.LOCK;
  const appear = eo5(lin(t, 0, 0.4));
  ctx.fillStyle = `rgba(0,0,0,${0.8 * appear})`; ctx.fillRect(0, 0, W, H);
  if (reach) { ctx.save(); ctx.globalAlpha = 0.65 + Math.sin(t * (18 + (t - 1.9) * 10)) * 0.15; palBG(ctx, t, PAL.red, CX + 340, RY); ctx.restore(); }
  if (miss) { ctx.save(); ctx.globalAlpha = 0.3 * (1 - lin(t, SL.STOP, SL.STOP + 0.3)); palBG(ctx, t, PAL.red, CX + 340, RY); ctx.restore(); }
  if (rev) { ctx.save(); ctx.globalAlpha = 0.85; rainbowBG(ctx, t * 3); ctx.restore(); }
  // 鏡頭：REACH 慢慢推近第三輪；差一格時停在近景；復活時拉回
  let z = 1;
  if (reach) z = 1 + eo(lin(t, 2.2, SL.STOP)) * 0.62;
  else if (miss) z = 1.62 + lin(t, SL.STOP, SL.REV) * 0.08;
  else if (rev) z = 1 + (1 - eo5(lin(t, SL.REV + 0.05, SL.REV + 0.4))) * 0.7;
  const fx = CX + 340 * Math.min(1, (z - 1) / 0.6);
  const hitList = [[1.4, 0.6], [1.9, 0.8], [SL.STOP, 0.5], [SL.REV, 1.3], [SL.LOCK, 0.9]];
  ctx.save(); shakeAt(ctx, t, decay(t, hitList, 10) * 26 + (reach ? 2 + lin(t, 3.2, SL.STOP) * 6 : 0));
  ctx.translate(fx, RY); ctx.scale(z, z); ctx.translate(-fx, -RY);
  ctx.translate(0, (1 - appear) * 900);
  drawMachine(ctx, t, reach || miss, win ? 1 : 0);
  if (win) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; const k = lin(t, SL.LOCK, SL.LOCK + 0.2);
    for (let r = 0; r < 3; r++) { const gr = ctx.createLinearGradient(0, RY, 0, -200); gr.addColorStop(0, `hsla(${(t * 600 + r * 120) % 360},100%,70%,0.9)`); gr.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gr; ctx.fillRect(RX[r] - 90 * k, -200, 180 * k, RY + 200); } ctx.restore(); }
  ctx.restore();
  if (miss) { ctx.fillStyle = `rgba(0,0,0,${0.45 * lin(t, SL.STOP, SL.STOP + 0.25)})`; ctx.fillRect(0, 0, W, H); }
  if (reach) { const k = lin(t, 1.92, 2.08); const s = k < 1 ? 2.2 - 1.2 * eback(k, 1.6) : 1 + Math.sin(t * 20) * 0.03;
    const col = Math.floor(t * 10) % 2 ? '#ff2a3a' : '#ffe14a'; bigWord(ctx, 'REACH!!', CX, 175, s * 1.05, -0.05, col); }
  if (rev && t < JP) { const k = lin(t, SL.REV, SL.REV + 0.14); bigWord(ctx, '復活!!', CX - 520, 860, (k < 1 ? 2.6 - 1.6 * eback(k, 1.6) : 1 + Math.sin(t * 16) * 0.03) * 1.25, -0.16, rainbowFill(ctx, -60, 60, t)); }
  if (win) { const k = lin(t, SL.LOCK + 0.02, SL.LOCK + 0.15); bigWord(ctx, 'JACKPOT!!', CX, 175, (k < 1 ? 2.2 - 1.2 * eback(k, 1.6) : 1) * 1.1, -0.04, rainbowFill(ctx, -60, 60, t)); }
  if (t >= SL.REV) flash(ctx, (1 - lin(t, SL.REV, SL.REV + 0.14)) * 0.6, '#fff');
  for (const ts of [1.4, 1.9]) if (t >= ts) flash(ctx, (1 - lin(t, ts, ts + 0.08)) * 0.18, '#fff');
}

// ---------------- ×10 PUSH 按鈕 → 漫畫分格 ----------------
function hazard(ctx, y, h, off) {
  ctx.save(); ctx.beginPath(); ctx.rect(0, y, W, h); ctx.clip(); ctx.fillStyle = '#ffd21a'; ctx.fillRect(0, y, W, h); ctx.fillStyle = '#111';
  for (let x = -200 + (off % 120); x < W + 200; x += 120) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 60, y); ctx.lineTo(x + 60 - h, y + h); ctx.lineTo(x - h, y + h); ctx.fill(); }
  ctx.restore();
}
function pushButton(ctx, x, y, s, press, glow, t) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  if (glow > 0) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; const gr = ctx.createRadialGradient(0, -40, 0, 0, -40, 420); gr.addColorStop(0, `rgba(255,60,60,${0.6 * glow})`); gr.addColorStop(1, 'rgba(255,0,0,0)'); ctx.fillStyle = gr; ctx.fillRect(-500, -500, 1000, 900); ctx.restore(); }
  const base = ctx.createLinearGradient(0, 40, 0, 170); base.addColorStop(0, '#d8dce6'); base.addColorStop(1, '#3a3f4a');
  ctx.fillStyle = base; ctx.beginPath(); ctx.ellipse(0, 90, 330, 120, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#16181e'; ctx.beginPath(); ctx.ellipse(0, 70, 270, 92, 0, 0, 7); ctx.fill();
  const hgt = 190 * (1 - press * 0.6);
  const dome = ctx.createRadialGradient(-70, 70 - hgt * 0.8, 10, 0, 70 - hgt * 0.4, 300); dome.addColorStop(0, '#ffb0b0'); dome.addColorStop(0.35, '#ff2a2a'); dome.addColorStop(1, '#6a0008');
  ctx.fillStyle = dome; ctx.beginPath(); ctx.ellipse(0, 70, 240, 82, 0, 0, Math.PI); ctx.ellipse(0, 70, 240, hgt, 0, Math.PI, 0); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.beginPath(); ctx.ellipse(-80, 70 - hgt * 0.62, 70, 26 * (1 - press * 0.5), -0.3, 0, 7); ctx.fill();
  ctx.font = "84px 'Dela Gothic One'"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(255,240,240,0.9)'; ctx.fillText('PUSH', 0, 70 - hgt * 0.35);
  ctx.restore();
}
function mangaPanel(ctx, poly, dx, dy, alpha, draw) {
  ctx.save(); ctx.globalAlpha = alpha; ctx.translate(dx, dy);
  const path = () => { ctx.beginPath(); poly.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); };
  ctx.save(); path(); ctx.clip(); draw(); ctx.restore();
  path(); ctx.lineJoin = 'miter'; ctx.strokeStyle = '#111'; ctx.lineWidth = 22; ctx.stroke(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 10; ctx.stroke();
  ctx.restore();
}
function halftone(ctx, x0, y0, x1, y1, col, t) {
  ctx.fillStyle = col;
  for (let y = y0; y < y1; y += 26) for (let x = x0 + ((y / 26) % 2) * 13; x < x1; x += 26) { const r = 2 + 9 * Math.max(0, Math.sin((x + y) * 0.004 + t * 2)); ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); }
}
const PA = [[30, 50], [1080, 50], [900, 1030], [30, 1030]], PB = [[1120, 50], [1890, 50], [1890, 520], [1036, 520]], PC = [[1028, 562], [1890, 562], [1890, 1030], [944, 1030]];
function tenMain(ctx, m, t, outK) {
  const hits = [[0, 1], [0.14, 0.8], [0.28, 0.8]]; for (let b = 0.7; b < 3.0; b += 0.4) hits.push([b, 0.3]);
  const pk = decay(m, hits, 13);
  ctx.save(); shakeAt(ctx, t, 3 + pk * 26);
  palBG(ctx, t, PAL.red, CX, CY);
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(0, 0, W, H);
  // A：大字＋名字
  const ka = lin(m, 0, 0.16), kb = lin(m, 0.14, 0.3), kc = lin(m, 0.28, 0.44);
  if (ka > 0) mangaPanel(ctx, PA, -(1 - eo5(ka)) * 1200 - ei(outK) * 1300, 0, 1, () => {
    palBG(ctx, t, PAL.red, 470, 480); speedLines(ctx, 470, 480, 70, 300, 'rgba(255,255,255,0.35)', Math.floor(t * 30));
    titleText(ctx, t, 480, 420, (1 + pk * 0.05) * 0.82, -0.05); coins(ctx, m - 0.1 + T_HIT);
    subLine(ctx, t, eo(lin(m, 0.45, 0.65)), 470, 760, 0.82); });
  // B：眼睛大特寫
  if (kb > 0 && GIRL) mangaPanel(ctx, PB, (1 - eo5(kb)) * 1000 + ei(outK) * 1100, 0, 1, () => {
    palBG(ctx, t, PAL.blue, 1460, 290); speedLines(ctx, 1460, 290, 60, 200, 'rgba(255,255,255,0.4)', Math.floor(t * 30));
    const z = 1 + m * 0.04, gh = 900 / FACE.s * z, w = GIRL.width * gh / GIRL.height;
    ctx.drawImage(GIRL, 1460 - FACE.x * w, 330 - (FACE.y - FACE.s * 0.05) * gh, w, gh); });
  // C：上半身＋網點
  if (kc > 0 && GIRL) mangaPanel(ctx, PC, 0, (1 - eo5(kc)) * 700 + ei(outK) * 800, 1, () => {
    ctx.fillStyle = '#ffe14a'; ctx.fillRect(900, 540, 1000, 520); halftone(ctx, 900, 540, 1900, 1060, 'rgba(255,140,0,0.55)', t);
    girlAt(ctx, 1440, 1330 - m * 20, 1700 + pk * 30, t); });
  ctx.restore();
  ledFrameHue(ctx, t, (i) => (i * 5 + t * 200) % 60);
  for (const [ts, a] of [[0, 0.5], [0.14, 0.3], [0.28, 0.3]]) if (m >= ts) flash(ctx, (1 - lin(m, ts, ts + 0.07)) * a, '#fff');
}
function sceneTen(ctx, t) {
  const D = CFG.dur, PRESS = 2.0, EXIT = D - 0.55;
  if (t >= PRESS + 0.06) { const outK = lin(t, EXIT, D - 0.05); tenMain(ctx, t - PRESS - 0.06, t, outK);
    if (outK > 0) { ctx.save(); ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = `rgba(0,0,0,${ei(outK)})`; ctx.fillRect(0, 0, W, H); ctx.restore(); }
    return; }
  const appear = eo(lin(t, 0, 0.3)), beats = [[0.8, 1], [1.2, 1], [1.6, 1], [PRESS, 1.6]], pk = decay(t, beats, 9);
  ctx.fillStyle = `rgba(0,0,0,${0.85 * appear})`; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; const vg = ctx.createRadialGradient(CX, CY, 300, CX, CY, 1100); vg.addColorStop(0, 'rgba(255,0,0,0)'); vg.addColorStop(1, `rgba(255,30,30,${0.15 + pk * 0.4})`); ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H); ctx.restore();
  const hz = eo5(lin(t, 0.1, 0.35)); hazard(ctx, -70 + hz * 70, 70, t * 300); hazard(ctx, H - hz * 70, 70, -t * 300);
  ctx.save(); shakeAt(ctx, t, pk * 18);
  const bk = lin(t, 0.3, 0.62), press = t >= PRESS ? 1 - eo(lin(t, PRESS + 0.02, PRESS + 0.06)) * 0 : 0;
  if (bk > 0) pushButton(ctx, CX, 780 + (1 - eback(bk, 1.6)) * 600, 1 + pk * 0.06, t >= PRESS ? 1 : 0, 0.3 + pk, t);
  // 倒數
  const cd = [['3', 0.8], ['2', 1.2], ['1', 1.6]];
  for (const [d, ts] of cd) { const l = t - ts; if (l < 0 || l >= 0.4) continue; const s = l < 0.12 ? 2.2 - 1.2 * eback(l / 0.12, 1.6) : 1 + (l - 0.12) * 0.15;
    ctx.save(); ctx.globalAlpha = 1 - lin(l, 0.3, 0.4); ctx.lineWidth = 14; ctx.strokeStyle = '#ffe14a'; ctx.shadowColor = '#ff2a2a'; ctx.shadowBlur = 30;
    ctx.beginPath(); ctx.arc(CX, 400, 150 * s, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - l / 0.4)); ctx.stroke(); ctx.restore();
    ctx.save(); ctx.globalAlpha = 1 - lin(l, 0.3, 0.4); bigWord(ctx, d, CX, 405, s * 1.3, 0, '#ffe14a', '#5a0008'); ctx.restore(); }
  if (t > 0.5 && t < 0.8) { const k = lin(t, 0.5, 0.62); bigWord(ctx, 'PUSH!!', CX, 400, (k < 1 ? 2 - eback(k, 1.6) : 1), -0.04, Math.floor(t * 12) % 2 ? '#ff2a3a' : '#ffe14a'); }
  ctx.restore();
  if (t >= PRESS) { const l = t - PRESS;
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; speedLines(ctx, CX, 760, 120, 120 + l * 4000, 'rgba(255,200,120,0.9)', 7);
    const gr = ctx.createRadialGradient(CX, 760, 0, CX, 760, 300 + l * 9000); gr.addColorStop(0, 'rgba(255,255,230,1)'); gr.addColorStop(1, 'rgba(255,120,40,0)'); ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H); ctx.restore(); }
}

// ---------------- ×100：彩虹隧道 → 光之翼降臨 → 對稱神殿構圖 ----------------
const GD = { SH: 2.9, DESC: 3.8, LAND: 4.9, T0: 5.2, MEDAL: 6.25 };
function wings(ctx, t, x, y, open, glow) {
  if (open <= 0) return;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const side of [-1, 1]) for (let layer = 0; layer < 2; layer++) for (let i = 0; i < 10; i++) {
    const th = 0.25 + i * 0.17 + Math.sin(t * 2.6) * 0.07 * (1 - i / 12), L = (620 - i * 30) * open * (layer ? 0.75 : 1);
    const dx = side * Math.sin(th), dy = -Math.cos(th); const cx = x + side * 70 + dx * L / 2, cy = y + dy * L / 2;
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(Math.atan2(dy, dx));
    const gr = ctx.createLinearGradient(-L / 2, 0, L / 2, 0); gr.addColorStop(0, `rgba(255,250,230,${0.55 + glow * 0.3})`); gr.addColorStop(1, `hsla(${(i * 30 + t * 80) % 360},100%,75%,0.05)`);
    ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(0, 0, L / 2, (layer ? 26 : 44), 0, 0, 7); ctx.fill(); ctx.restore(); }
  ctx.restore();
  ctx.save(); ctx.globalAlpha = Math.min(1, open);
  for (const side of [-1, 1]) for (let i = 0; i < 10; i++) {
    const th = 0.25 + i * 0.17 + Math.sin(t * 2.6) * 0.07 * (1 - i / 12), L = (620 - i * 30) * open;
    const dx = side * Math.sin(th), dy = -Math.cos(th); ctx.save(); ctx.translate(x + side * 70 + dx * L / 2, y + dy * L / 2); ctx.rotate(Math.atan2(dy, dx));
    const g2 = ctx.createLinearGradient(-L / 2, 0, L / 2, 0); g2.addColorStop(0, 'rgba(255,255,255,0.95)'); g2.addColorStop(0.7, 'rgba(255,246,210,0.8)'); g2.addColorStop(1, 'rgba(255,220,140,0.2)');
    ctx.fillStyle = g2; ctx.strokeStyle = 'rgba(200,150,40,0.9)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(0, 0, L / 2, 30, 0, 0, 7); ctx.fill(); ctx.stroke(); ctx.restore(); }
  ctx.restore();
}
function warpTunnel(ctx, t, k) {
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 18; i++) { const z = ((i / 18) + (t - GD.SH) * 1.6) % 1; const r = 30 * Math.pow(40, z);
    ctx.strokeStyle = `hsla(${(i * 40 + t * 200) % 360},100%,65%,${Math.min(1, z * 1.5) * (1 - k * 0.8)})`; ctx.lineWidth = 2 + z * 30;
    ctx.beginPath(); ctx.ellipse(CX + Math.sin(t * 3 + i) * 30 * z, CY + Math.cos(t * 2 + i) * 20 * z, r * 1.25, r, 0, 0, 7); ctx.stroke(); }
  ctx.restore();
}
function premiumSeal(ctx, t, x, y, k, pk) {
  if (k <= 0) return; const s = (k < 1 ? 3 - 2 * eback(k, 1.6) : 1) * (1 + pk * 0.08);
  ctx.save(); ctx.translate(x, y); ctx.rotate(0.12 + Math.sin(t * 4) * 0.04); ctx.scale(s, s);
  const gg = ctx.createLinearGradient(0, -70, 0, 70); gg.addColorStop(0, '#fff6c0'); gg.addColorStop(0.5, '#ffb21a'); gg.addColorStop(1, '#a86400');
  ctx.shadowColor = 'rgba(255,220,100,1)'; ctx.shadowBlur = 40; ctx.fillStyle = gg; ctx.beginPath(); ctx.roundRect(-230, -66, 460, 132, 30); ctx.fill(); ctx.shadowBlur = 0;
  ctx.lineWidth = 8; ctx.strokeStyle = '#fff'; ctx.stroke(); ctx.fillStyle = '#1a0838'; ctx.beginPath(); ctx.roundRect(-206, -44, 412, 88, 20); ctx.fill();
  ctx.font = "64px 'Dela Gothic One'"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = rainbowFill(ctx, -30, 30, t); ctx.fillText('PREMIUM', 0, 4);
  ctx.restore();
}
function godMain(ctx, t) {
  const chars = splitTitle(CFG.title), n = chars.length;
  const hits = [[GD.LAND, 1.2]]; chars.forEach((c, i) => hits.push([GD.T0 + i * Math.min(0.25, 0.9 / Math.max(1, splitTitle(CFG.title).length - 1)), 1.1])); hits.push([GD.MEDAL, 0.9]);
  for (let b = GD.MEDAL + 0.4; b < CFG.dur - 0.8; b += 0.4) hits.push([b, 0.45]);
  const pk = decay(t, hits, 12);
  ctx.save(); ctx.translate(CX, CY); ctx.scale(1 + pk * 0.05, 1 + pk * 0.05); ctx.translate(-CX, -CY); shakeAt(ctx, t, 3 + pk * 34);
  const warp = t < GD.DESC ? 1 : (t < GD.LAND ? 1 - lin(t, GD.DESC, GD.LAND) * 0.85 : 0.15);
  cosmos(ctx, t, warp);
  if (t < GD.DESC + 0.4) warpTunnel(ctx, t, lin(t, GD.DESC - 0.1, GD.DESC + 0.4));
  const gx = CX, gh = 1650, gyF = 860, dk = lin(t, GD.DESC, GD.LAND), gy = gyF - (1 - eo(dk)) * 1900;
  // 角色背後的柔和光暈（原本是巨大「神」字，低透明度時筆畫像一塊塊方塊，已拿掉）
  const kk = lin(t, GD.LAND, GD.LAND + 0.3);
  if (kk > 0) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; const r = (500 + eo5(kk) * 300) * (1 + pk * 0.08);
    const bl = ctx.createRadialGradient(CX, 430, 0, CX, 430, r); bl.addColorStop(0, `rgba(255,246,210,${0.45 * kk})`); bl.addColorStop(0.45, `rgba(255,200,120,${0.18 * kk})`); bl.addColorStop(1, 'rgba(255,160,80,0)');
    ctx.fillStyle = bl; ctx.fillRect(0, 0, W, H); ctx.restore(); }
  // 光柱與彩虹光芒
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; const pa = dk > 0 ? 0.8 + pk * 0.2 : 0;
  let gr = ctx.createLinearGradient(gx - 320, 0, gx + 320, 0); gr.addColorStop(0, 'rgba(255,240,200,0)'); gr.addColorStop(0.5, `rgba(255,250,230,${0.55 * pa})`); gr.addColorStop(1, 'rgba(255,240,200,0)');
  ctx.fillStyle = gr; ctx.fillRect(gx - 320, -60, 640, H + 120);
  if (t > GD.LAND) { godRays(ctx, gx, 300, 36, `rgba(255,240,190,${0.05 + pk * 0.1})`, t * 0.3, 2600, 0.45);
    for (let h = 0; h < 6; h++) godRays(ctx, gx, 300, 6, `hsla(${(h * 60 + t * 90) % 360},100%,60%,${0.085 * lin(t, GD.LAND, GD.LAND + 0.4)})`, -t * 0.25 + h * Math.PI / 18, 2600, 0.5); }
  ctx.restore();
  // 每拍從角色擴散的光環
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const [ti, a] of hits) { const l = t - ti; if (l < 0 || l > 0.5) continue; const p = l / 0.5;
    ctx.strokeStyle = `hsla(${(ti * 300) % 360},100%,80%,${(1 - p) * Math.min(1, a)})`; ctx.lineWidth = 30 * (1 - p) + 2; ctx.beginPath(); ctx.ellipse(gx, 420, 150 + eo(p) * 1300, 100 + eo(p) * 800, 0, 0, 7); ctx.stroke(); }
  ctx.restore();
  if (GIRL && dk > 0) { const [hx, hy] = headPos(gx, gy, gh);
    wings(ctx, t, gx, gy - gh * 0.12, eback(lin(t, GD.LAND, GD.LAND + 0.45), 1.6), pk);
    haloRing(ctx, t, hx, hy - 30, 300 + pk * 30, lin(t, GD.DESC + 0.3, GD.LAND), decay(t, hits, 8)); }
  // 羽毛
  ctx.save(); for (let i = 0; i < 70; i++) { const st = GD.DESC + R(i, 51) * 6, l = t - st; if (l < 0) continue; const y = -40 + l * (90 + R(i, 52) * 120); if (y > H + 40) continue;
    const x = (R(i, 53)) * W + Math.sin(l * 2 + i) * 80; ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(l * 2.5 + i) * 0.8);
    ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.beginPath(); ctx.ellipse(0, 0, 7, 22, 0, 0, 7); ctx.fill(); ctx.restore(); } ctx.restore();
  if (GIRL && dk > 0) { const wk = lin(t, GD.LAND - 0.3, GD.LAND + 0.1), hh = gh + pk * 40;
    neonOutline(ctx, GIRL_SIL, gx, gy, hh, t, 0); drawImg(ctx, GIRL, gx, gy, hh, 0, wk);
    if (wk < 1) drawImg(ctx, silhouette(GIRL_SIL, '#fffbe8'), gx, gy, hh, 0, 1 - wk); }
  // 大字：一字一字砸下（下方置中）
  const gf = Math.min(1, 1560 / (270 * n)), sp = 270 * gf, x0 = CX - sp * (n - 1) / 2;
  chars.forEach((c, i) => { const ts = GD.T0 + i * Math.min(0.25, 0.9 / Math.max(1, splitTitle(CFG.title).length - 1)), k = lin(t, ts, ts + 0.16); if (k <= 0) return;
    const s = k < 1 ? 3.4 - 2.15 * eback(k, 1.5) : 1.25 + decay(t, [[ts, 1]], 9) * 0.1 + pk * 0.03;
    glyph(ctx, t, c, x0 + i * sp, 790 + (i % 2 ? 10 : -10), s * gf * (c.length > 1 ? 0.85 : 1), (i % 2 ? 0.06 : -0.06), PAL.premium, 18); coins(ctx, t - ts + T_HIT); });
  subLine(ctx, t, eo(lin(t, GD.T0 + n * 0.25 + 0.2, GD.T0 + n * 0.25 + 0.4)), CX, 968, 0.8);
  premiumExtra(ctx, t - (GD.MEDAL - 4.62), pk);
  premiumSeal(ctx, t, 1640, 240, lin(t, GD.MEDAL + 0.12, GD.MEDAL + 0.3), pk);
  mascotAt2(ctx, t, lin(t, GD.MEDAL + 0.25, GD.MEDAL + 0.55), 200, 640, 360, false);
  mascotAt2(ctx, t, lin(t, GD.MEDAL + 0.3, GD.MEDAL + 0.6), 1720, 640, 360, true);
  fireworksAt(ctx, t, [[6.4, 420, 200, 50], [6.7, 1500, 160, 300], [7.0, 760, 120, 180], [7.3, 260, 360, 10], [7.6, 1650, 380, 120], [7.9, 980, 200, 260], [8.2, 420, 160, 330], [8.5, 1300, 140, 60], [8.8, 700, 220, 200], [9.1, 1550, 200, 30], [9.4, 300, 280, 280], [9.7, 1100, 150, 150]]);
  ctx.restore();
  confetti(ctx, t, GD.T0, 220, ['#ffe27a', '#fff6c0', '#ff5aa5', '#5ad8ff', '#ffffff'], 5);
  if (t > GD.MEDAL) { const e = 1 - eo5(lin(t, GD.MEDAL, GD.MEDAL + 0.2)); tickerBand(ctx, t, 92 - e * 180, -1); }
  if (t > GD.LAND) ledFrame(ctx, t);
  if (t >= GD.LAND) flash(ctx, (1 - lin(t, GD.LAND, GD.LAND + 0.14)) * 0.6, '#fff3c8');
  chars.forEach((c, i) => { const ts = GD.T0 + i * Math.min(0.25, 0.9 / Math.max(1, splitTitle(CFG.title).length - 1)); if (t >= ts) flash(ctx, (1 - lin(t, ts, ts + 0.06)) * 0.22, '#fff'); });
}
function sceneGod(ctx, t) {
  const D = CFG.dur, SH = GD.SH, EX = D - 0.8;
  if (!SHARDS) SHARDS = makeShards();
  if (t < 0.5) { bctx.setTransform(1, 0, 0, 1, 0, 0); sceneTeaser(bctx, t * 0.8); ctx.filter = `hue-rotate(${(t * 700) % 360}deg) saturate(1.6)`; ctx.drawImage(buf, 0, 0); ctx.filter = 'none'; return; }
  if (t < 1.1) {
    const f = Math.floor(t * 60), stut = Math.floor(t * 20) % 3;
    bctx.setTransform(1, 0, 0, 1, 0, 0); sceneTeaser(bctx, 0.4 - stut * 0.004);
    ctx.filter = 'hue-rotate(200deg) saturate(1.6)'; ctx.drawImage(buf, 0, 0); ctx.filter = 'none';
    const tmp = mk(); tmp.getContext('2d').drawImage(cv, 0, 0); ctx.clearRect(0, 0, W, H); sliceShift(ctx, tmp, t, 260 * lin(t, 0.5, 1.1) + 40, f);
    ctx.save(); for (let i = 0; i < 14; i++) { ctx.fillStyle = `hsla(${R(f, i) * 360},100%,60%,0.75)`; ctx.fillRect(R(f, i + 20) * W, R(f, i + 40) * H, 40 + R(f, i + 60) * 420, 8 + R(f, i + 80) * 50); } ctx.restore();
    ctx.save(); ctx.globalAlpha = 0.18; for (let y = 0; y < H; y += 4) { ctx.fillStyle = R(f, y) < 0.5 ? '#000' : '#fff'; ctx.fillRect(0, y, W, 2); } ctx.restore();
    if (t > 1.0) flash(ctx, lin(t, 1.0, 1.1), '#000');
    return;
  }
  if (t < SH) {
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    const steps = [[2.0, 0.28], [2.3, 0.55], [2.6, 0.85]]; let gro = 0; for (const [ts, gv] of steps) if (t >= ts) gro = gv * (0.85 + 0.15 * eo5(lin(t, ts, ts + 0.08)));
    if (gro > 0) { ctx.save(); shakeAt(ctx, t, decay(t, steps.map(([a]) => [a, 1]), 14) * 22);
      ctx.save(); ctx.shadowColor = `hsl(${(t * 400) % 360},100%,60%)`; ctx.shadowBlur = 30; cracks(ctx, 77, CX + 60, CY - 30, gro, `hsl(${(t * 400) % 360},100%,75%)`, 9); ctx.restore();
      cracks(ctx, 77, CX + 60, CY - 30, gro, '#fff', 3);
      const gl = ctx.createRadialGradient(CX + 60, CY - 30, 0, CX + 60, CY - 30, 120 + gro * 300); gl.addColorStop(0, `rgba(255,255,255,${0.5 * gro})`); gl.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gl; ctx.fillRect(0, 0, W, H); ctx.restore(); }
    if (t > 2.65) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = `rgba(255,255,255,${ei(lin(t, 2.65, SH)) * 0.35})`; ctx.fillRect(0, 0, W, H); ctx.restore(); }
    return;
  }
  if (t >= EX) {
    const k = lin(t, EX, D - 0.02);
    bctx.setTransform(1, 0, 0, 1, 0, 0); bctx.globalAlpha = 1; bctx.clearRect(0, 0, W, H); godMain(bctx, t);
    ctx.save(); ctx.globalAlpha = 1 - ei(lin(k, 0.35, 1)); ctx.translate(CX, CY); ctx.scale(1 + k * 0.08, 1 + k * 0.08); ctx.translate(-CX, -CY - k * 120); ctx.drawImage(buf, 0, 0); ctx.restore();
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; const gr = ctx.createLinearGradient(0, H, 0, H - 1600 * eo(k)); gr.addColorStop(0, `rgba(255,250,230,${Math.sin(k * Math.PI) * 0.9})`); gr.addColorStop(1, 'rgba(255,250,230,0)');
    ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H); ctx.restore();
    ctx.save(); ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = `rgba(0,0,0,${ei(lin(k, 0.6, 1))})`; ctx.fillRect(0, 0, W, H); ctx.restore();
    return;
  }
  godMain(ctx, t);
  const k = lin(t, SH, SH + 0.75);
  if (k < 1) { ctx.save();
    for (const s of SHARDS) { const q = eo(Math.min(1, k * (0.8 + R(s.k, 1) * 0.6))); const dx = s.cx - CX, dy = s.cy - CY;
      const sc = 1 + q * (1.5 + R(s.k, 2) * 2); const nx = CX + dx * (1 + q * 2.2), ny = CY + dy * (1 + q * 2.2) + q * q * 300;
      ctx.save(); ctx.globalAlpha = 1 - ei(q); ctx.translate(nx, ny); ctx.rotate((R(s.k, 3) - 0.5) * 5 * q); ctx.scale(sc, sc);
      ctx.beginPath(); ctx.moveTo(s.tri[0][0] - s.cx, s.tri[0][1] - s.cy); ctx.lineTo(s.tri[1][0] - s.cx, s.tri[1][1] - s.cy); ctx.lineTo(s.tri[2][0] - s.cx, s.tri[2][1] - s.cy); ctx.closePath();
      ctx.fillStyle = '#05050a'; ctx.fill(); ctx.strokeStyle = `hsla(${(s.k * 37 + t * 300) % 360},100%,80%,0.9)`; ctx.lineWidth = 3 / sc; ctx.stroke(); ctx.restore(); }
    ctx.restore(); }
  if (t < SH + 0.15) flash(ctx, (1 - lin(t, SH, SH + 0.15)) * 0.7, '#fff');
}

Object.assign(TIERS.g10, { kind: 'ten', dur: 5.3, pal: 'red', title: '贈訂 ×10!!' });
Object.assign(TIERS.g50, { dur: 9.25 });
Object.assign(TIERS.g100, { dur: 11.2 });
HI.ten = sceneTen;

// ======================= 第四輪：每級 5 種演出（變體）＋份數自訂 =======================
const HAND = "'LXGW WenKai TC', 'Noto Sans TC'";
function heartPath(ctx, x, y, s) { ctx.beginPath(); ctx.moveTo(x, y + s * 0.9); ctx.bezierCurveTo(x - s * 1.6, y - s * 0.1, x - s * 0.7, y - s * 1.3, x, y - s * 0.4); ctx.bezierCurveTo(x + s * 0.7, y - s * 1.3, x + s * 1.6, y - s * 0.1, x, y + s * 0.9); }
function smallTitle(ctx, t, text, x, y, size, pal, align = 'left', maxW = 0) {   // 小卡用的描邊標題；maxW：超過就縮小
  if (maxW) { ctx.save(); ctx.font = /[揪閱號]/.test(text) ? `900 ${size}px 'Noto Sans TC'` : `${size}px 'Dela Gothic One', 'Noto Sans TC'`; const _w = ctx.measureText(text).width; ctx.restore(); if (_w > maxW) size *= maxW / _w; }
  const k = size / 84;
  ctx.save(); ctx.font = /[揪閱號]/.test(text) ? `900 ${size}px 'Noto Sans TC'` : `${size}px 'Dela Gothic One', 'Noto Sans TC'`;
  ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  ctx.strokeStyle = '#0c0820'; ctx.lineWidth = 22 * k; ctx.strokeText(text, x, y);
  ctx.strokeStyle = pal.edge[1]; ctx.lineWidth = 12 * k; ctx.strokeText(text, x, y);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 4 * k; ctx.strokeText(text, x, y);
  ctx.fillStyle = palFill(ctx, y - size / 2, y + size / 2, t, pal); ctx.fillText(text, x, y); ctx.restore();
}
function nameLine() { return CFG.n ? `${P.name} 送出了 ${CFG.n} 份訂閱` : `${P.name} 訂閱了`; }
function sparkBurst(ctx, x, y, l, n = 10, spread = 1, col = '#fff') {
  if (l < 0 || l > 0.6) return; ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < n; i++) { const a = R(i, 3) * Math.PI * 2, d = (60 + l * 420) * spread; star4(ctx, x + Math.cos(a) * d, y + Math.sin(a) * d * 0.7, 16 * (1 - l / 0.6), col, 1 - l / 0.6); }
  ctx.restore();
}
function textBox(ctx, lines, x, y, pad = 34) {   // 量好寬度再畫底，避免字超出框
  let w = 0; for (const [txt, font] of lines) { ctx.font = font; w = Math.max(w, ctx.measureText(txt).width); } return w + pad * 2;
}

// ---------------- 訂閱 2：和紙便條 ----------------
function vMemo(ctx, t) {
  const D = CFG.dur, cx = 380, cy = 845, w = 600, h = 280;
  const fall = lin(t, 0, 0.38), land = t - 0.38;
  let y = cy - (1 - ei(fall)) * 760, rot = -0.05 + (1 - fall) * 0.3 * Math.sin(t * 9), sx = 1, sy = 1;
  if (land >= 0) { const b = Math.exp(-land * 9) * Math.sin(land * 30); sy = 1 - b * 0.12; sx = 1 + b * 0.08; rot = -0.05 + b * 0.04; }
  const out = ei(lin(t, D - 0.5, D - 0.05)); y -= out * 320; rot -= out * 0.7;
  ctx.save(); ctx.globalAlpha = 1 - out; ctx.translate(cx - out * 520, y); ctx.rotate(rot); ctx.scale(sx, sy);
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 26; ctx.shadowOffsetY = 12; ctx.fillStyle = '#fffaf0'; ctx.fillRect(-w / 2, -h / 2, w, h); ctx.restore();
  ctx.strokeStyle = 'rgba(120,160,220,0.35)'; ctx.lineWidth = 2;
  for (let ly = -h / 2 + 74; ly < h / 2; ly += 48) { ctx.beginPath(); ctx.moveTo(-w / 2 + 20, ly); ctx.lineTo(w / 2 - 20, ly); ctx.stroke(); }
  ctx.strokeStyle = 'rgba(230,90,110,0.5)'; ctx.beginPath(); ctx.moveTo(-w / 2 + 128, -h / 2); ctx.lineTo(-w / 2 + 128, h / 2); ctx.stroke();
  const bk = lin(t, 0.45, 0.7); if (bk > 0) { ctx.save(); ctx.translate(-w / 2 + 66, -h / 2 + 78); ctx.rotate(-0.15); const s = eback(bk, 2); ctx.scale(s, s); drawBust(ctx, 0, 0, 62, t); ctx.restore(); }
  const tw = lin(t, 0.6, 1.15);
  if (tw > 0) { ctx.save(); ctx.font = `700 76px ${HAND}`; ctx.textBaseline = 'middle'; const W2 = ctx.measureText(CFG.title).width;
    ctx.beginPath(); ctx.rect(-w / 2 + 140, -h / 2, W2 * tw + 12, h); ctx.clip(); ctx.fillStyle = '#2a2a40'; ctx.fillText(CFG.title, -w / 2 + 146, -h / 2 + 96); ctx.restore(); }
  const nw = lin(t, 1.05, 1.5);
  if (nw > 0) { ctx.save(); ctx.font = `700 42px ${HAND}`; ctx.textBaseline = 'middle'; const txt = nameLine(); { const _w = ctx.measureText(txt).width, _av = w - 196; if (_w > _av) ctx.font = `700 ${Math.floor(42 * _av / _w)}px ${HAND}`; } const W2 = ctx.measureText(txt).width;
    ctx.beginPath(); ctx.rect(-w / 2 + 140, -10, W2 * nw + 12, 120); ctx.clip(); ctx.fillStyle = '#d04a6a'; ctx.fillText(txt, -w / 2 + 146, 50); ctx.restore(); }
  const hk = lin(t, 1.45, 1.85); if (hk > 0) { heartPath(ctx, w / 2 - 64, h / 2 - 64, 30); ctx.setLineDash([400]); ctx.lineDashOffset = 400 * (1 - hk); ctx.strokeStyle = '#e8506a'; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.stroke(); ctx.setLineDash([]); }
  for (const [tx, ty, tr, k0, col] of [[-w / 2 + 34, -h / 2 - 4, -0.6, 0.42, '#ffb3c7'], [w / 2 - 34, -h / 2 - 4, 0.6, 0.5, '#a8e0ff']]) {
    const k = lin(t, k0, k0 + 0.12); if (k <= 0) continue;
    ctx.save(); ctx.translate(tx, ty); ctx.rotate(tr); const s = 1.4 - 0.4 * eo(k); ctx.scale(s, s); ctx.globalAlpha = (1 - out) * k * 0.92;
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(-62, -18); for (let i = 0; i <= 6; i++) ctx.lineTo(-62 + i * 20.6, -18 + (i % 2 ? 3 : 0)); ctx.lineTo(62, 18); for (let i = 6; i >= 0; i--) ctx.lineTo(-62 + i * 20.6, 18 - (i % 2 ? 3 : 0)); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.55)'; for (let i = -48; i < 60; i += 20) { ctx.beginPath(); ctx.arc(i, 0, 4, 0, 7); ctx.fill(); } ctx.restore(); }
  ctx.restore();
  sparkBurst(ctx, cx, cy + h / 2 - 20, land, 10, 1.2);
}

// ---------------- 訂閱 3：泡泡 ----------------
function bubbleDraw(ctx, x, y, r, t, wob = 1) {
  ctx.save(); ctx.translate(x, y); ctx.scale(1 + Math.sin(t * 7) * 0.04 * wob, 1 - Math.sin(t * 7) * 0.04 * wob);
  const g2 = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r); g2.addColorStop(0, 'rgba(255,255,255,0.04)'); g2.addColorStop(0.85, 'rgba(200,230,255,0.12)'); g2.addColorStop(1, 'rgba(255,255,255,0.45)');
  ctx.fillStyle = g2; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
  const rg = ctx.createLinearGradient(-r, -r, r, r); rg.addColorStop(0, 'rgba(255,120,200,0.75)'); rg.addColorStop(0.5, 'rgba(120,220,255,0.75)'); rg.addColorStop(1, 'rgba(255,230,120,0.75)');
  ctx.strokeStyle = rg; ctx.lineWidth = Math.max(2, r * 0.04); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.beginPath(); ctx.ellipse(-r * 0.4, -r * 0.45, r * 0.22, r * 0.1, -0.6, 0, 7); ctx.fill(); ctx.restore();
}
function vBubble(ctx, t) {
  const D = CFG.dur, bx = 300, POP = 1.05, by0 = 820;
  for (let i = 0; i < 24; i++) { const st = R(i, 1) * (D - 0.5), l = t - st; if (l < 0 || l > 2.2) continue;
    bubbleDraw(ctx, bx - 220 + R(i, 2) * 760 + Math.sin(l * 3 + i) * 20, 1110 - l * (220 + R(i, 3) * 200), 8 + R(i, 4) * 22, t + i, 0.5); }
  const out = ei(lin(t, D - 0.45, D - 0.05));
  if (t < POP) {
    const by = 1180 - (1180 - by0) * eo(lin(t, 0, 0.95)) + Math.sin(t * 4) * 8;
    ctx.save(); ctx.beginPath(); ctx.arc(bx, by, 118, 0, 7); ctx.clip(); drawBust(ctx, bx, by, 110, t); ctx.restore(); bubbleDraw(ctx, bx, by, 125, t);
    return;
  }
  const l = t - POP, s = eback(lin(t, POP, POP + 0.25), 2);
  ctx.save(); ctx.globalAlpha = 1 - out; ctx.translate(bx, by0 - out * 60); ctx.scale(s * (1 - out * 0.5), s * (1 - out * 0.5)); drawBust(ctx, 0, 0, 110, t); ctx.restore();
  if (l < 0.5) { const q = l / 0.5; ctx.save(); ctx.strokeStyle = `rgba(200,240,255,${1 - q})`; ctx.lineWidth = 6 * (1 - q); ctx.beginPath(); ctx.arc(bx, by0, 125 + l * 260, 0, 7); ctx.stroke();
    ctx.fillStyle = `rgba(220,245,255,${1 - q})`; for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2, d = 130 + eo(q) * 170; ctx.beginPath(); ctx.arc(bx + Math.cos(a) * d, by0 + Math.sin(a) * d + l * l * 300, 6 * (1 - q) + 1, 0, 7); ctx.fill(); } ctx.restore(); }
  const pk = lin(t, POP + 0.05, POP + 0.3);
  if (pk > 0) {
    const f1 = "900 60px 'Noto Sans TC'", f2 = "900 34px 'Noto Sans TC'", pw = textBox(ctx, [[CFG.title, f1], [nameLine(), f2]], 0, 0, 40), ph = 156;
    ctx.save(); ctx.globalAlpha = 1 - out; ctx.translate(bx + 150, by0 - 30 - out * 80); const ps = eback(pk, 1.8); ctx.scale(ps, ps);
    ctx.fillStyle = 'rgba(255,255,255,0.93)'; ctx.strokeStyle = '#7cc8ff'; ctx.lineWidth = 6; ctx.beginPath(); ctx.roundRect(0, -ph / 2, pw, ph, ph / 2); ctx.fill(); ctx.stroke();
    ctx.font = f1; ctx.textBaseline = 'middle'; let x = 40;
    Array.from(CFG.title).forEach((c, i) => { const k = lin(t, POP + 0.12 + i * 0.06, POP + 0.32 + i * 0.06); const cw = ctx.measureText(c).width; if (k > 0) { ctx.globalAlpha = (1 - out) * Math.min(1, k * 2); ctx.fillStyle = '#2a6ad0'; ctx.fillText(c, x, -24 - (1 - eback(k, 2.5)) * 40); } x += cw; });
    const nk = lin(t, POP + 0.5, POP + 0.75); if (nk > 0) { ctx.globalAlpha = (1 - out) * nk; ctx.font = f2; ctx.fillStyle = '#4a5878'; ctx.fillText(nameLine(), 40, 40); }
    ctx.restore();
  }
}

// ---------------- 訂閱 4：郵票蓋章 ----------------
const stC = mk(400, 480), stX = stC.getContext('2d');
function vStamp(ctx, t) {
  const D = CFG.dur, cx = 290, cy = 820, k = lin(t, 0, 0.28), land = t - 0.28, out = ei(lin(t, D - 0.45, D - 0.05));
  stX.setTransform(1, 0, 0, 1, 0, 0); stX.globalCompositeOperation = 'source-over'; stX.clearRect(0, 0, 400, 480); stX.save(); stX.translate(200, 240);
  stX.fillStyle = '#fffdf6'; stX.fillRect(-170, -210, 340, 420);
  const bg = stX.createLinearGradient(0, -185, 0, 115); bg.addColorStop(0, '#bfe6ff'); bg.addColorStop(1, '#6aa8f0'); stX.fillStyle = bg; stX.fillRect(-145, -185, 290, 300);
  stX.save(); stX.beginPath(); stX.rect(-145, -185, 290, 300); stX.clip();
  if (GIRL) { const fx = FACE.x * GIRL.width, fy = FACE.y * GIRL.height, sz = FACE.s * GIRL.height * 2.6; stX.drawImage(GIRL, fx - sz / 2, fy - sz * 0.32, sz, sz * 300 / 290, -145, -185, 290, 300); }
  stX.restore();
  stX.font = "36px 'Dela Gothic One'"; stX.fillStyle = '#d03050'; stX.textAlign = 'left'; stX.textBaseline = 'middle'; stX.fillText('SUB', -140, 160);
  stX.font = "900 26px 'Noto Sans TC'"; stX.fillStyle = '#334'; stX.textAlign = 'right'; stX.fillText('THANK YOU', 140, 162);
  stX.globalCompositeOperation = 'destination-out';
  for (let i = 0; i <= 17; i++) { const x = -170 + i * 20; stX.beginPath(); stX.arc(x, -210, 8, 0, 7); stX.fill(); stX.beginPath(); stX.arc(x, 210, 8, 0, 7); stX.fill(); }
  for (let i = 0; i <= 21; i++) { const y = -210 + i * 20; stX.beginPath(); stX.arc(-170, y, 8, 0, 7); stX.fill(); stX.beginPath(); stX.arc(170, y, 8, 0, 7); stX.fill(); }
  stX.restore();
  const s = k < 1 ? 2.4 - 1.4 * ei(k) : 1 + (land < 0.3 ? Math.exp(-land * 14) * Math.sin(land * 40) * 0.03 : 0);
  const ox = -out * 520;
  // 地址標籤（打字機）
  const lk = lin(t, 0.55, 0.75);
  if (lk > 0) {
    const f = "900 40px 'Noto Sans TC'", txt = 'TO：' + nameLine(), shown = Math.floor(lin(t, 0.75, 1.55) * Array.from(txt).length);
    const lw = textBox(ctx, [[txt, f]], 0, 0, 34);
    ctx.save(); ctx.globalAlpha = 1 - out; ctx.translate(cx + 150 + ox + (1 - eo5(lk)) * -120, cy + 60); ctx.rotate(0.02);
    ctx.shadowColor = 'rgba(0,0,0,0.3)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 6; ctx.fillStyle = '#ead4a6'; ctx.fillRect(0, -54, lw, 108); ctx.shadowColor = 'transparent';
    ctx.strokeStyle = 'rgba(120,80,30,0.35)'; ctx.setLineDash([10, 8]); ctx.lineWidth = 2; ctx.strokeRect(8, -46, lw - 16, 92); ctx.setLineDash([]);
    ctx.font = f; ctx.fillStyle = '#3a2a1a'; ctx.textBaseline = 'middle'; ctx.fillText(Array.from(txt).slice(0, shown).join(''), 34, 2);
    if (shown < Array.from(txt).length && Math.floor(t * 8) % 2) { ctx.fillRect(34 + ctx.measureText(Array.from(txt).slice(0, shown).join('')).width + 4, -20, 4, 44); }
    ctx.restore();
  }
  ctx.save(); ctx.globalAlpha = 1 - out; ctx.translate(cx + ox, cy); ctx.rotate(-0.08 - (1 - k) * 0.3); ctx.scale(s, s);
  ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 20; ctx.shadowOffsetY = 8; ctx.drawImage(stC, -200, -240); ctx.shadowColor = 'transparent';
  const pm = lin(t, 0.5, 0.62);
  if (pm > 0) { ctx.save(); ctx.translate(182, -196); ctx.rotate(0.25); const ps = (1.4 - 0.4 * eo(pm)) * 0.8; ctx.scale(ps, ps);   // 郵戳蓋在右上角外緣，不壓到臉 ctx.globalAlpha = (1 - out) * Math.min(1, pm * 2) * 0.85;
    ctx.strokeStyle = '#c8102e'; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(0, 0, 100, 0, 7); ctx.stroke(); ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, 78, 0, 7); ctx.stroke();
    ctx.fillStyle = '#c8102e'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = "900 34px 'Noto Sans TC'"; ctx.fillText(CFG.title.replace(/!/g, ''), 0, 2);
    ctx.font = "700 17px 'Noto Sans TC'"; ctx.fillText('THANK YOU', 0, -46); const d = new Date(); ctx.fillText(`${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}`, 0, 48);
    ctx.lineWidth = 4; for (let j = 0; j < 4; j++) { ctx.beginPath(); for (let x = 108; x < 320; x += 6) { const yy = -30 + j * 20 + Math.sin(x * 0.08) * 6; x === 108 ? ctx.moveTo(x, yy) : ctx.lineTo(x, yy); } ctx.stroke(); }
    ctx.restore(); }
  ctx.restore();
  if (land >= 0 && land < 0.35) { const q = land / 0.35; ctx.save(); ctx.strokeStyle = `rgba(255,255,255,${0.7 * (1 - q)})`; ctx.lineWidth = 10 * (1 - q); ctx.beginPath(); ctx.ellipse(cx, cy + 40, 200 + q * 220, 60 + q * 70, 0, 0, 7); ctx.stroke(); ctx.restore(); }
}

// ---------------- 訂閱 5：對話框 ----------------
function vSpeech(ctx, t) {
  const D = CFG.dur, gx = 1660, gh = 1500, rise = eback(lin(t, 0, 0.38), 1.6), out = ei(lin(t, D - 0.45, D - 0.05));
  const show = 440 * (rise - out * 1.15), gy = H + gh / 2 - show + Math.sin(t * 5) * 5;
  if (!GIRL) return;
  const tilt = Math.sin(t * 3) * 0.035 + (1 - lin(t, 0.3, 0.7)) * 0.12;
  ctx.save(); ctx.translate(gx, gy); ctx.rotate(tilt); ctx.translate(-gx, -gy);
  const sil = silhouette(GIRL_SIL, '#fff'); for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; drawImg(ctx, sil, gx + Math.cos(a) * 7, gy + Math.sin(a) * 7, gh, 0); }
  drawImg(ctx, GIRL, gx, gy, gh, 0); ctx.restore();
  const [hx, hy] = headPos(gx, gy, gh);
  // 漫畫的驚喜線
  const ek = lin(t, 0.38, 0.5), eo2 = lin(t, 0.95, 1.2);
  if (ek > 0 && eo2 < 1) { ctx.save(); ctx.globalAlpha = 1 - eo2; ctx.strokeStyle = '#1a1a2a'; ctx.lineWidth = 9; ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) { const a = -2.0 + i * 0.35, r0 = 190, r1 = 190 + 60 * eo(ek); ctx.beginPath(); ctx.moveTo(hx + Math.cos(a) * r0, hy - 40 + Math.sin(a) * r0); ctx.lineTo(hx + Math.cos(a) * r1, hy - 40 + Math.sin(a) * r1); ctx.stroke(); } ctx.restore(); }
  const bk = lin(t, 0.38, 0.58), bo = lin(t, D - 0.62, D - 0.42);
  if (bk > 0 && bo < 1) {
    const txt = window.alertCaption || (window.alertEvent === 'follow' ? P.name + ' · ' + CFG.title : CFG.n ? LX('speechGift', P.name, CFG.n) : LX('speechSub', P.name)), f = "900 52px 'Noto Sans TC'";
    const bw = Math.max(420, textBox(ctx, [[txt, f]], 0, 0, 50)), bh = 150, bxc = Math.min(hx - 260 - bw / 2, W - 60 - bw / 2), byc = hy - 230;
    const bs = eback(bk, 1.8) * (1 - ei(bo));
    ctx.save(); ctx.translate(hx - 170, hy - 140); ctx.scale(bs, bs); ctx.translate(-(hx - 170), -(hy - 140));
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#1a1a2a'; ctx.lineWidth = 8; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.ellipse(bxc, byc, bw / 2, bh / 2, 0, 0, 7); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(bxc + bw * 0.28, byc + bh * 0.3); ctx.lineTo(hx - 170, hy - 140); ctx.lineTo(bxc + bw * 0.38, byc + bh * 0.18); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(bxc, byc, bw / 2 - 5, bh / 2 - 5, 0, 0, 7); ctx.fill();
    const chars = Array.from(txt), shown = Math.floor(lin(t, 0.58, 1.55) * chars.length);
    ctx.font = f; ctx.fillStyle = '#1a1a2a'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    const full = ctx.measureText(txt).width; ctx.fillText(chars.slice(0, shown).join(''), bxc - full / 2, byc + 2);
    if (shown >= chars.length) { const hk = eback(lin(t, 1.6, 1.8), 2.4); if (hk > 0) { ctx.save(); ctx.translate(bxc + bw / 2 - 30, byc - bh / 2 + 10); ctx.scale(hk, hk); heartPath(ctx, 0, 0, 26); ctx.fillStyle = '#ff5a8c'; ctx.fill(); ctx.restore(); } }
    ctx.restore();
  }
}

// ---------------- 贈訂少量 2：禮盒開箱 ----------------
function giftBoxDraw(ctx, x, y, w, h, lx, ly, lr, la) {
  const d = w * 0.18;
  ctx.save(); ctx.translate(x, y); ctx.lineJoin = 'round';
  ctx.fillStyle = '#c23a6a'; ctx.beginPath(); ctx.moveTo(w / 2, -h); ctx.lineTo(w / 2 + d, -h - d * 0.7); ctx.lineTo(w / 2 + d, -d * 0.7); ctx.lineTo(w / 2, 0); ctx.fill();
  const fg = ctx.createLinearGradient(0, -h, 0, 0); fg.addColorStop(0, '#ff7aa8'); fg.addColorStop(1, '#e04a82'); ctx.fillStyle = fg; ctx.fillRect(-w / 2, -h, w, h);
  ctx.fillStyle = '#ffd24a'; ctx.fillRect(-w * 0.08, -h, w * 0.16, h); ctx.fillStyle = '#e8b020'; ctx.beginPath(); ctx.moveTo(w / 2, -h * 0.55); ctx.lineTo(w / 2 + d, -h * 0.55 - d * 0.7); ctx.lineTo(w / 2 + d, -h * 0.4 - d * 0.7); ctx.lineTo(w / 2, -h * 0.4); ctx.fill();
  ctx.strokeStyle = '#5a1030'; ctx.lineWidth = 4; ctx.strokeRect(-w / 2, -h, w, h);
  if (la > 0) {
    ctx.save(); ctx.globalAlpha = la; ctx.translate(lx, -h + ly); ctx.rotate(lr);
    const lh = h * 0.24;
    ctx.fillStyle = '#d24a7a'; ctx.beginPath(); ctx.moveTo(-w / 2 - 12, -lh); ctx.lineTo(-w / 2 - 12 + d, -lh - d * 0.7); ctx.lineTo(w / 2 + 12 + d, -lh - d * 0.7); ctx.lineTo(w / 2 + 12, -lh); ctx.fill();
    ctx.fillStyle = '#ff8ab4'; ctx.fillRect(-w / 2 - 12, -lh, w + 24, lh); ctx.fillStyle = '#ffd24a'; ctx.fillRect(-w * 0.08, -lh, w * 0.16, lh);
    ctx.strokeStyle = '#5a1030'; ctx.lineWidth = 4; ctx.strokeRect(-w / 2 - 12, -lh, w + 24, lh);
    ctx.fillStyle = '#ffd24a'; ctx.strokeStyle = '#a87a00'; ctx.lineWidth = 3;
    for (const sgn of [-1, 1]) { ctx.beginPath(); ctx.ellipse(sgn * 38, -lh - 30, 44, 26, sgn * 0.5, 0, 7); ctx.fill(); ctx.stroke(); }
    ctx.beginPath(); ctx.arc(0, -lh - 18, 16, 0, 7); ctx.fill(); ctx.stroke(); ctx.restore();
  }
  ctx.restore();
}
let GIFT_BODY = null, GIFT_LID = null, GACHA_BODY = null, GACHA_HANDLE = null, CAP_TOP = null, CAP_BOT = null;
window.loadVarAssets = async function () {
  const L2 = async (k, f) => { const im = await load(window[k] || ('../assets/' + f)); return im ? trimmed(im) : null; };
  GIFT_BODY = await L2('DEF_GIFT_BODY', 'gift_body.png'); GIFT_LID = await L2('DEF_GIFT_LID', 'gift_lid.png');
  GACHA_BODY = await L2('DEF_GACHA_BODY', 'gacha_body.png'); GACHA_HANDLE = await L2('DEF_GACHA_HANDLE', 'gacha_handle.png');
  CAP_TOP = await L2('DEF_CAP_TOP', 'cap_top.png'); CAP_BOT = await L2('DEF_CAP_BOT', 'cap_bot.png');
};
const GIFT_LID_DY = 0.36;
const GIFT_RIM = 0.432;   // 盒身前緣（開口下緣）在盒身圖上的高度比例，照圖量
function mixGift(a, b, k) { return a + (b - a) * k; }
const GACHA_GEO = { sx: 0.5, sy: 0.677, px: 0.5, hw: 0.36, chute: 0.88 };   // 機身圖上轉把插座中心、轉把軸心、轉把寬（機身寬比例）、出蛋口   // 蓋子蓋上時，蓋子底緣在盒身頂端往下多少（盒身高的比例）
function vGift(ctx, t) {
  if (!GIFT_BODY || !GIFT_LID) return;
  const D = CFG.dur, bx = 330, floor = 1018, OPEN = 1.05, pal = PAL[CFG.pal];
  const bw = 270, sc = bw / GIFT_BODY.width, bh = GIFT_BODY.height * sc, lw = GIFT_LID.width * sc, lh = GIFT_LID.height * sc;
  const k = lin(t, 0, 0.42), land = t - 0.42, out = ei(lin(t, D - 0.5, D - 0.05));
  const y = floor - (1 - ei(k)) * 1000 + out * 420, rot = (1 - k) * 0.22;
  let sx = 1, sy = 1; if (land >= 0 && land < 0.5) { const b = Math.exp(-land * 10) * Math.sin(land * 32); sy = 1 - b * 0.1; sx = 1 + b * 0.07; }
  const shk = (t > 0.5 && t < 0.66) || (t > 0.78 && t < 0.95), jx = shk ? Math.sin(t * 75) * 6 : 0, jr = shk ? Math.sin(t * 60) * 0.035 : 0, hop = shk ? Math.abs(Math.sin(t * 38)) * 16 : 0;
  ctx.save(); ctx.globalAlpha = 1 - out;
  ctx.fillStyle = `rgba(0,0,0,${0.3 * k})`; ctx.beginPath(); ctx.ellipse(bx, floor + 4, bw * 0.6 * (0.4 + 0.6 * k), 18, 0, 0, 7); ctx.fill();
  if (land > 0 && land < 0.6) { const q = land / 0.6; ctx.save(); ctx.filter = 'blur(8px)'; ctx.fillStyle = `rgba(255,255,255,${0.3 * (1 - q)})`;
    for (let i = 0; i < 10; i++) { const sd = i % 2 ? 1 : -1; ctx.beginPath(); ctx.arc(bx + sd * (bw * 0.45 + eo(q) * (60 + R(i, 1) * 90)), floor - 10 - eo(q) * R(i, 2) * 40, 18 + q * 34 * R(i, 3), 0, 7); ctx.fill(); } ctx.restore(); }
  // 光柱（開箱後）
  if (t >= OPEN) { const l = t - OPEN, a = Math.min(1, l * 5); ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.filter = 'blur(14px)';
    const top = y - bh * 0.95, gr = ctx.createLinearGradient(0, top, 0, top - 640); gr.addColorStop(0, `rgba(255,236,170,${0.85 * a})`); gr.addColorStop(1, 'rgba(255,236,170,0)');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.moveTo(bx - bw * 0.42, top); ctx.lineTo(bx + bw * 0.42, top); ctx.lineTo(bx + bw * 0.95, top - 640); ctx.lineTo(bx - bw * 0.95, top - 640); ctx.fill();
    godRays(ctx, bx, top, 16, `rgba(255,240,190,${0.18 * a * (1 - lin(l, 0.6, 1.6))})`, l * 0.4, 700, 0.35, 12); ctx.restore(); }
  ctx.save(); ctx.translate(bx + jx, y); ctx.rotate(rot + jr); ctx.scale(sx, sy);
  ctx.drawImage(GIFT_BODY, -bw / 2, -bh, bw, bh);
  const lidY = -bh + bh * GIFT_LID_DY - lh;
  if (t < OPEN) {
    if (shk || (t > 0.95 && t < OPEN)) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.filter = 'blur(6px)'; ctx.fillStyle = `rgba(255,240,180,${0.5 + 0.5 * lin(t, 0.9, OPEN)})`; ctx.fillRect(-bw * 0.5, lidY + lh - 10 - hop, bw, 10 + hop); ctx.restore(); }
    ctx.drawImage(GIFT_LID, -lw / 2 + 4, lidY - hop, lw, lh);
  }
  ctx.restore();
  // 角色從盒子裡升起：畫在盒身之後（壓在盒內後壁上），再用前緣的高度裁掉下半，看起來才是「從盒子裡冒出來」而不是躲在盒子後面
  const rk = lin(t, OPEN + 0.05, OPEN + 0.45), rimY = y - bh + bh * GIFT_RIM;
  if (rk > 0) { ctx.save(); ctx.beginPath(); ctx.rect(bx - 400, rimY - 900, 800, 900 + 3); ctx.clip(); const s = eback(rk, 1.8);
    ctx.translate(bx, mixGift(y - bh * 0.3, rimY - 88, eo(rk))); ctx.scale(s, s); drawBust(ctx, 0, 0, 100, t); ctx.restore();
    ctx.save(); ctx.beginPath(); ctx.rect(bx - bw / 2, rimY, bw, bh); ctx.clip(); ctx.translate(bx, y); ctx.drawImage(GIFT_BODY, -bw / 2, -bh, bw, bh); ctx.restore(); }   // 前壁再畫一次，蓋住頭像下緣
  if (t >= OPEN) { const l = t - OPEN, la = 1 - lin(l, 0.45, 0.75);
    for (let g2 = 3; g2 >= 0; g2--) { const ll = Math.max(0, l - g2 * 0.025); ctx.save(); ctx.globalAlpha = (1 - out) * la * (g2 ? 0.22 : 1);
      ctx.translate(bx + ll * 560, y - bh + bh * GIFT_LID_DY - lh / 2 - 1500 * ll + 2100 * ll * ll); ctx.rotate(ll * 7); ctx.drawImage(GIFT_LID, -lw / 2, -lh / 2, lw, lh); ctx.restore(); } }
  // 縫隙漏出的星點
  if (t > 0.5 && t < OPEN) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (let i = 0; i < 7; i++) { const ph = (t * 3 + R(i, 1)) % 1; star4(ctx, bx - bw / 2 + R(i, 2) * bw, y - bh * 0.7 - ph * 90, 11 * (1 - ph), '#fff6c0', 1 - ph); } ctx.restore(); }
  // 開箱：彩紙、緞帶
  if (t >= OPEN && t < OPEN + 1.5) { const l = t - OPEN, top = y - bh * 0.7; ctx.save();
    for (let i = 0; i < 60; i++) { const a = -Math.PI / 2 + (R(i, 5) - 0.5) * 1.5, v = 650 + R(i, 6) * 750, px = bx + Math.cos(a) * v * l, py = top + Math.sin(a) * v * l + 1300 * l * l;
      ctx.save(); ctx.translate(px, py); ctx.rotate(l * 10 + i); ctx.scale(1, Math.cos(l * 14 + i)); ctx.fillStyle = ['#ffd24a', '#ff7aa8', '#7cc8ff', '#9dff8a', '#fff'][i % 5]; ctx.fillRect(-8, -4, 16, 8); ctx.restore(); }
    for (const sgn of [-1, 1]) { const gg = ctx.createLinearGradient(bx, top, bx + sgn * 300, top - 300); gg.addColorStop(0, '#fff2a0'); gg.addColorStop(1, '#e8a800');
      ctx.strokeStyle = gg; ctx.lineWidth = 9; ctx.lineCap = 'round'; ctx.beginPath();
      for (let j2 = 0; j2 <= 24; j2++) { const u = j2 / 24, e = eo(Math.min(1, l * 2)), px = bx + sgn * (30 + u * 280 * e), py = top - u * 320 * e + Math.sin(u * 13 + l * 10) * 20 + l * l * 420; j2 ? ctx.lineTo(px, py) : ctx.moveTo(px, py); } ctx.stroke(); }
    ctx.restore(); }
  sparkBurst(ctx, bx, y - bh, t - OPEN, 14, 1.2, '#fff6c0');
  const tk = lin(t, OPEN + 0.2, OPEN + 0.4);
  if (tk > 0) { const s = tk < 1 ? 1.6 - 0.6 * eback(tk, 1.6) : 1; ctx.save(); ctx.translate(bx + 200, y - 270); ctx.scale(s, s); smallTitle(ctx, t, CFG.title, 0, 0, 80, pal, 'left', 760); ctx.restore(); }
  const nk = eo(lin(t, OPEN + 0.4, OPEN + 0.6));
  if (nk > 0) { ctx.save(); ctx.globalAlpha = (1 - out) * nk; ctx.font = "900 40px 'Noto Sans TC'"; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0c0820'; ctx.lineWidth = 10; fitText(ctx, nameLine(), bx + 204 + (1 - nk) * 30, y - 190, 860, "900 40px 'Noto Sans TC'", '#fff', '#0c0820', 10, 'left'); ctx.restore(); }
  ctx.restore();
}

// ---------------- 贈訂少量 3：扭蛋機 ----------------
function capsuleImg(ctx, x, y, w, rot, top) {   // top = [dx, dy, 旋轉, 透明度]；原點在上下殼接縫
  if (!CAP_TOP || !CAP_BOT) return; const s = w / CAP_BOT.width, bw = CAP_BOT.width * s, bh = CAP_BOT.height * s, tw = CAP_TOP.width * s, th = CAP_TOP.height * s;
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
  ctx.drawImage(CAP_BOT, -bw / 2, -bh * 0.3, bw, bh);
  if (top[3] > 0) { ctx.save(); ctx.translate(top[0], top[1]); ctx.rotate(top[2]); ctx.globalAlpha *= top[3]; ctx.drawImage(CAP_TOP, -tw / 2, -th * 0.86, tw, th); ctx.restore(); }
  ctx.restore();
}
function vGacha(ctx, t) {
  if (!GACHA_BODY) return;
  const D = CFG.dur, mx = 270, base = 1052, pal = PAL[CFG.pal], app = eo5(lin(t, 0, 0.35)), out = ei(lin(t, D - 0.5, D - 0.05));
  const bodyH = 440, sc = bodyH / GACHA_BODY.height, bodyW = GACHA_BODY.width * sc;
  const ox = (1 - app) * -520 - out * 620;
  const CR0 = 0.45, CR1 = 1.1, crank = eo(lin(t, CR0, CR1)) * Math.PI * 2, cranking = t > CR0 && t < CR1 + 0.05;
  const jx = cranking ? Math.sin(t * 55) * 2.5 : 0, jr = cranking ? Math.sin(t * 43) * 0.006 : 0;
  ctx.save(); ctx.globalAlpha = 1 - out; ctx.translate(ox, 0);
  ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(mx, base + 2, bodyW * 0.5, 16, 0, 0, 7); ctx.fill();
  ctx.save(); ctx.translate(mx + jx, base); ctx.rotate(jr); ctx.drawImage(GACHA_BODY, -bodyW / 2, -bodyH, bodyW, bodyH);
  if (GACHA_HANDLE) { const hw = GACHA_GEO.hw * bodyW, hh = GACHA_HANDLE.height * hw / GACHA_HANDLE.width;
    ctx.save(); ctx.translate((GACHA_GEO.sx - 0.5) * bodyW, -bodyH + GACHA_GEO.sy * bodyH); ctx.rotate(crank); ctx.drawImage(GACHA_HANDLE, -hw * GACHA_GEO.px, -hh * 0.5, hw, hh); ctx.restore(); }
  ctx.restore();
  // 膠囊從出貨口滾出來
  const DROP = 1.15, OPENC = 1.75, chuteX = mx, chuteY = base - bodyH + GACHA_GEO.chute * bodyH, capW = 96, floorY = base - 30;
  if (t >= DROP) {
    const l = t - DROP; let cx2, cy2, rot;
    const emerge = eo(lin(l, 0, 0.12));
    cx2 = chuteX + Math.min(l, 0.65) / 0.65 * 270 * eo(Math.min(1, l / 0.65));
    if (l < 0.12) cy2 = chuteY + 10; else { const b = l - 0.12; cy2 = floorY - Math.abs(Math.sin(b * 8.5 + 0.6)) * 80 * Math.exp(-b * 5.5); cy2 = Math.min(cy2, floorY); }
    rot = t < OPENC ? (cx2 - chuteX) / 48 : (270 / 48);
    let top = [0, 0, 0, 1];
    if (t >= OPENC) { const q = t - OPENC; top = [q * 160, -q * 640 + q * q * 950, -q * 7 - (270 / 48), 1 - lin(q, 0.5, 0.8)]; }
    const sz = capW * (0.5 + 0.5 * emerge);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(cx2, base - 8, sz * 0.45, 8, 0, 0, 7); ctx.fill();
    if (t >= OPENC) {
      const q = t - OPENC; ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.filter = 'blur(10px)';
      const gr = ctx.createRadialGradient(cx2, cy2 - 50, 0, cx2, cy2 - 50, 300); gr.addColorStop(0, `rgba(255,250,210,${0.9 * Math.max(0, 1 - q * 1.1)})`); gr.addColorStop(1, 'rgba(255,240,180,0)'); ctx.fillStyle = gr; ctx.fillRect(cx2 - 320, cy2 - 360, 640, 640);
      godRays(ctx, cx2, cy2 - 40, 14, `rgba(255,240,190,${0.22 * Math.max(0, 1 - q * 0.8)})`, q * 0.5, 500, 0.35, 10); ctx.restore();
      const s = eback(lin(t, OPENC, OPENC + 0.3), 2.2); ctx.save(); ctx.translate(cx2, cy2 - 150); ctx.scale(s, s); drawBust(ctx, 0, 0, 92, t); ctx.restore();
    }
    capsuleImg(ctx, cx2, cy2, sz, t < OPENC ? rot : 0, top);
    if (t >= OPENC) {
      const q = t - OPENC; sparkBurst(ctx, cx2, cy2 - 120, q, 14, 1.1, '#fff6c0');
      const tk = lin(t, OPENC + 0.15, OPENC + 0.35); if (tk > 0) { const ss = tk < 1 ? 1.6 - 0.6 * eback(tk, 1.6) : 1; ctx.save(); ctx.translate(cx2 + 120, cy2 - 205); ctx.scale(ss, ss); smallTitle(ctx, t, CFG.title, 0, 0, 76, pal); ctx.restore(); }
      const nk = eo(lin(t, OPENC + 0.35, OPENC + 0.55)); if (nk > 0) { ctx.save(); ctx.globalAlpha = (1 - out) * nk; ctx.font = "900 38px 'Noto Sans TC'"; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0c0820'; ctx.lineWidth = 10; fitText(ctx, nameLine(), cx2 + 124, cy2 - 125, 1390 - (cx2 + 124), "900 38px 'Noto Sans TC'", '#fff', '#0c0820', 10, 'left'); ctx.restore(); }
    }
  }
  ctx.restore();
}

// ---------------- 贈訂少量 4：紙飛機 ----------------
function bez(P0, P1, P2, P3, u) { const v = 1 - u; return [v * v * v * P0[0] + 3 * v * v * u * P1[0] + 3 * v * u * u * P2[0] + u * u * u * P3[0], v * v * v * P0[1] + 3 * v * v * u * P1[1] + 3 * v * u * u * P2[1] + u * u * u * P3[1]]; }
function planeDraw(ctx, x, y, ang, s, roll) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.scale(s, s * (0.7 + 0.3 * Math.cos(roll)));
  ctx.lineJoin = 'round'; ctx.strokeStyle = '#4a5a7a'; ctx.lineWidth = 2.5;
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.moveTo(46, 0); ctx.lineTo(-34, -26); ctx.lineTo(-20, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#dfe8f6'; ctx.beginPath(); ctx.moveTo(46, 0); ctx.lineTo(-34, 24); ctx.lineTo(-20, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#c4d2ea'; ctx.beginPath(); ctx.moveTo(46, 0); ctx.lineTo(-20, 0); ctx.lineTo(-30, 8); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
}
function vPlane(ctx, t) {
  const D = CFG.dur, P0 = [-200, 980], P1 = [760, 560], P2 = [980, 1040], P3 = [430, 820], FLY = 1.1, UNF = 1.45, FOLD = D - 0.85, pal = PAL[CFG.pal];
  const lx = 430, ly = 830, w = 560, h = 270;
  if (t < UNF) {
    const u = eo(lin(t, 0, FLY)), [x, y] = bez(P0, P1, P2, P3, u), [x2, y2] = bez(P0, P1, P2, P3, Math.min(1, u + 0.01));
    ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 4; ctx.setLineDash([14, 12]); ctx.beginPath();
    for (let j = 0; j <= 30; j++) { const uu = Math.max(0, u - 0.35 + j / 30 * 0.35); const [px, py] = bez(P0, P1, P2, P3, uu); j ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
    ctx.globalAlpha = 1 - lin(t, FLY, UNF); ctx.stroke(); ctx.setLineDash([]); ctx.restore();
    const shrink = 1 - lin(t, FLY, FLY + 0.2);
    if (shrink > 0) planeDraw(ctx, x, y, Math.atan2(y2 - y, x2 - x), 1.7 * shrink, t * 6);
  }
  if (t >= FLY + 0.1) {
    const a = lin(t, FLY + 0.1, FLY + 0.3), b = lin(t, FLY + 0.25, UNF + 0.1), fa = lin(t, FOLD, FOLD + 0.25), fb = lin(t, FOLD + 0.15, FOLD + 0.4);
    const sx = eo(a) * (1 - ei(fb)), sy = (0.06 + 0.94 * eback(b, 1.4)) * (1 - ei(fa) * 0.94);
    if (sx > 0.01) {
      ctx.save(); ctx.translate(lx, ly); ctx.rotate(-0.04); ctx.scale(sx, sy);
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.3)'; ctx.shadowBlur = 22; ctx.shadowOffsetY = 10; ctx.fillStyle = '#fffdf7'; ctx.fillRect(-w / 2, -h / 2, w, h); ctx.restore();
      ctx.strokeStyle = 'rgba(0,0,0,0.06)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-w / 2, 0); ctx.lineTo(w / 2, 0); ctx.moveTo(0, -h / 2); ctx.lineTo(0, h / 2); ctx.stroke();
      ctx.strokeStyle = '#7cc8ff'; ctx.lineWidth = 6; ctx.strokeRect(-w / 2 + 14, -h / 2 + 14, w - 28, h - 28);
      const tw = lin(t, UNF + 0.05, UNF + 0.5);
      if (tw > 0) { ctx.save(); ctx.font = `700 72px ${HAND}`; ctx.textBaseline = 'middle'; const W2 = ctx.measureText(CFG.title).width; ctx.beginPath(); ctx.rect(-w / 2 + 40, -h / 2, W2 * tw + 10, h); ctx.clip(); ctx.fillStyle = '#2a4a8a'; ctx.fillText(CFG.title, -w / 2 + 44, -38); ctx.restore(); }
      const nw = lin(t, UNF + 0.4, UNF + 0.8);
      if (nw > 0) { ctx.save(); ctx.font = `700 38px ${HAND}`; ctx.textBaseline = 'middle'; { const _w = ctx.measureText(nameLine()).width, _av = w - 92; if (_w > _av) ctx.font = `700 ${Math.floor(38 * _av / _w)}px ${HAND}`; } const W2 = ctx.measureText(nameLine()).width; ctx.beginPath(); ctx.rect(-w / 2 + 40, 0, W2 * nw + 10, h); ctx.clip(); ctx.fillStyle = '#d04a6a'; ctx.fillText(nameLine(), -w / 2 + 44, 50); ctx.restore(); }
      const bk = lin(t, UNF + 0.15, UNF + 0.4); if (bk > 0) { ctx.save(); ctx.translate(w / 2 - 70, -h / 2 + 50); ctx.rotate(0.15 + Math.sin(t * 4) * 0.05); const s = eback(bk, 2.2); ctx.scale(s, s); drawBust(ctx, 0, 0, 66, t); ctx.restore(); }
      ctx.restore();
    }
  }
  if (t >= FOLD + 0.35) { const l = lin(t, FOLD + 0.35, D - 0.02), x = lx + eo(l) * 1700, y = ly - eo(l) * 900 + Math.sin(l * 6) * 40; planeDraw(ctx, x, y, -0.5, 1.7, t * 6); }
}

// ---------------- 贈訂少量 5：霓虹招牌 ----------------
function neonStroke(ctx, draw, col, on, t, id) {
  const hum = on ? 0.88 + 0.12 * Math.sin(t * 47 + id * 3) : 0;
  ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = 8; draw('stroke');
  if (on) { ctx.globalAlpha = hum; ctx.shadowColor = col; ctx.shadowBlur = 34; ctx.strokeStyle = col; ctx.lineWidth = 8; draw('stroke'); ctx.shadowBlur = 12; draw('stroke');
    ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 2.5; draw('stroke'); }
  ctx.restore();
}
function neonText(ctx, text, x, y, col, on, t, id) {
  ctx.save();
  if (!on) { ctx.fillStyle = 'rgba(255,255,255,0.10)'; ctx.fillText(text, x, y); ctx.restore(); return; }
  ctx.globalAlpha = 0.9 + 0.1 * Math.sin(t * 47 + id * 3);
  ctx.shadowColor = col; ctx.shadowBlur = 22; ctx.fillStyle = col; ctx.globalAlpha *= 0.55; ctx.fillText(text, x, y);
  ctx.globalAlpha = 0.95; ctx.shadowBlur = 6; ctx.fillStyle = col; ctx.fillText(text, x, y);
  ctx.shadowBlur = 0; ctx.fillStyle = 'rgba(255,255,255,0.78)'; ctx.fillText(text, x + 0.5, y - 0.5);
  ctx.restore();
}
function neonOn(t, t0, id, offAt) { if (t >= offAt) return R(Math.floor(t * 30), id + 50) > 0.5 && t < offAt + 0.25; if (t < t0 - 0.28) return false; if (t < t0) return R(Math.floor(t * 30), id) > 0.55; return true; }
function vNeon(ctx, t) {
  const fT = "500 74px 'Noto Sans TC'", fN = "500 64px 'Noto Sans TC'", fM = `400 44px ${HAND}`;
  ctx.letterSpacing = '10px'; ctx.font = fT; const tW0 = ctx.measureText(CFG.title).width; ctx.font = fN; const nW0 = ctx.measureText('×' + (CFG.n || 1)).width; ctx.letterSpacing = '5px'; ctx.font = fM; const mW0 = ctx.measureText(nameLine()).width; ctx.letterSpacing = '0px';
  const w = Math.max(640, 245 + Math.max(tW0 + 24 + nW0, mW0) + 50), h = 290, cx = 60 + w / 2, cy = 850;
  const D = CFG.dur, OFF = D - 0.45, app = eo5(lin(t, 0, 0.22)), fade = 1 - lin(t, D - 0.2, D - 0.02);
  ctx.save(); ctx.globalAlpha = app * fade; ctx.translate(cx, cy);
  const bg = ctx.createLinearGradient(0, -h / 2, 0, h / 2); bg.addColorStop(0, 'rgba(18,12,34,0.92)'); bg.addColorStop(1, 'rgba(8,6,18,0.92)');
  ctx.fillStyle = bg; ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 26); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.05)'; ctx.lineWidth = 1; for (let i = -h / 2 + 24; i < h / 2; i += 24) { ctx.beginPath(); ctx.moveTo(-w / 2 + 10, i); ctx.lineTo(w / 2 - 10, i); ctx.stroke(); }
  ctx.fillStyle = '#555'; for (const [sx, sy] of [[-w / 2 + 18, -h / 2 + 18], [w / 2 - 18, -h / 2 + 18], [-w / 2 + 18, h / 2 - 18], [w / 2 - 18, h / 2 - 18]]) { ctx.beginPath(); ctx.arc(sx, sy, 5, 0, 7); ctx.fill(); }
  const frameOn = neonOn(t, 0.3, 1, OFF), titleOn = neonOn(t, 0.55, 2, OFF), numOn = neonOn(t, 0.8, 3, OFF), nameOn = neonOn(t, 1.0, 4, OFF);
  // 頭像（燈亮才看得清楚）
  ctx.save(); ctx.globalAlpha = app * fade * (frameOn ? 1 : 0.25); drawBust(ctx, -w / 2 + 120, 0, 82, t); ctx.restore();
  neonStroke(ctx, (m) => { ctx.beginPath(); ctx.arc(-w / 2 + 120, 0, 96, 0, 7); ctx[m](); }, '#7cc8ff', frameOn, t, 1);
  ctx.textBaseline = 'middle'; const tx = -w / 2 + 245;
  ctx.letterSpacing = '10px'; ctx.font = fT; neonText(ctx, CFG.title, tx, -50, '#ff4ac0', titleOn, t, 2);
  const tW = ctx.measureText(CFG.title).width;
  ctx.font = fN; neonText(ctx, '×' + (CFG.n || 1), tx + tW + 24, -46, '#ffd400', numOn, t, 3);
  ctx.letterSpacing = '5px'; ctx.font = fM; neonText(ctx, nameLine(), tx, 54, '#5cff8a', nameOn, t, 4); ctx.letterSpacing = '0px';
  // 繞框跑的火花
  const sp = lin(t, 1.2, 1.7); if (sp > 0 && sp < 1) { const a = sp * Math.PI * 2 - Math.PI / 2; ctx.save(); ctx.globalCompositeOperation = 'lighter'; star4(ctx, -w / 2 + 120 + Math.cos(a) * 96, Math.sin(a) * 96, 26, '#fff', 1); ctx.restore(); }
  ctx.restore();
}

// ======================= 變體表＋份數自訂 =======================
const VARS = {
  sub: [{ name: '滑入卡片' }, { name: '和紙便條', fn: vMemo, dur: 3.4 }, { name: '泡泡', fn: vBubble, dur: 3.4 }, { name: '郵票蓋章', fn: vStamp, dur: 3.3 }, { name: '對話框', fn: vSpeech, dur: 3.6 }],
  g1: [{ name: '卡片禮物' }, { name: '禮盒開箱', fn: vGift, dur: 3.8 }, { name: '扭蛋機', fn: vGacha, dur: 4.0 }, { name: '紙飛機', fn: vPlane, dur: 4.0 }, { name: '霓虹招牌', fn: vNeon, dur: 3.6 }],
  g5: [{ name: '斜橫帶' }], g10: [{ name: 'PUSH 按鈕' }], g25: [{ name: '金扉' }], g50: [{ name: '拉霸 777' }], g100: [{ name: '神降臨' }],
};
window.VARS = VARS;
const TITLE_T = { g5: '贈訂 ×{n}!', g10: '贈訂 ×{n}!!' };
window.TIER_MIN = { g1: 1, g5: 5, g10: 10, g25: 25, g50: 50, g100: 100 };
window.tierFor = function (n, mins = window.TIER_MIN) { let best = 'g1', bm = -1; for (const [k, m] of Object.entries(mins)) if (n >= m && m > bm) { best = k; bm = m; } return best; };
const _setTierBase = window.setTier;
window.setTier = function (id, v) {
  const d = _setTierBase(id); CFG.id = id;
  if (P.n && id !== 'sub') { CFG.n = Math.max(1, Math.round(Number(P.n))); }
  if (TITLE_T[id]) CFG.title = TITLE_T[id].replace('{n}', CFG.n);
  if (CFG.n) { CFG.sub1 = `${P.name} 送出了`; CFG.sub2 = `${CFG.n} 份訂閱`; }
  v = Number(v ?? P.v ?? 0) || 0; CFG.v = v;
  const V = (VARS[id] || [])[v];
  if (V && V.fn) { CFG.kind = 'var'; CFG.varFn = V.fn; CFG.dur = V.dur; window.DUR = V.dur; }
  return window.DUR;
};
window.setName = (n) => { P.name = n; setTier(CFG.id, CFG.v); };
window.setCount = (n) => { P.n = n; setTier(CFG.id, CFG.v); };
HI.var = (ctx, t) => CFG.varFn(ctx, t);

// ======================= 第四輪 第二批：贈訂中量（抽卡翻牌／小彈珠台／衝線／單發煙火） =======================
let _txtPts = { key: '', pts: [] };
function textPoints(text, font, step = 7) {   // 把文字取樣成點，給煙火粒子當目標
  const key = text + font; if (_txtPts.key === key) return _txtPts.pts;
  const c = mk(1400, 420), x = c.getContext('2d'); x.font = font; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fff'; x.fillText(text, 700, 210);
  const d = x.getImageData(0, 0, 1400, 420).data, pts = [];
  for (let yy = 0; yy < 420; yy += step) for (let xx = 0; xx < 1400; xx += step) if (d[(yy * 1400 + xx) * 4 + 3] > 128) pts.push([xx - 700, yy - 210]);
  _txtPts = { key, pts }; return pts;
}
function vFirework(ctx, t) {
  const D = CFG.dur, BURST = 1.0, FALL = D - 1.2, out = lin(t, D - 0.45, D - 0.05), pal = PAL[CFG.pal];
  const sky = eo(lin(t, 0, 0.35)) * (1 - out);
  ctx.save(); ctx.globalAlpha = sky;
  const g2 = ctx.createRadialGradient(CX, 420, 100, CX, 520, 1100); g2.addColorStop(0, 'rgba(10,8,40,0.85)'); g2.addColorStop(1, 'rgba(4,2,16,0.55)'); ctx.fillStyle = g2; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 60; i++) { const tw = 0.5 + 0.5 * Math.sin(t * (2 + R(i, 3) * 4) + i); ctx.fillStyle = `rgba(255,255,255,${0.5 * tw})`; ctx.beginPath(); ctx.arc(R(i, 1) * W, R(i, 2) * 650, 1 + R(i, 4) * 1.5, 0, 7); ctx.fill(); }
  ctx.restore();
  const TX = CX, TY = 400;
  // 火箭上升
  if (t < BURST) { const k = eo(lin(t, 0.25, BURST)), y = 1120 - (1120 - TY) * k, x = TX + Math.sin(t * 9) * 6 * (1 - k);
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 40; i++) { const tt2 = t - i * 0.012; if (tt2 < 0.25) break; const kk = eo(lin(tt2, 0.25, BURST)), yy = 1120 - (1120 - TY) * kk + R(i, 7) * 10; ctx.fillStyle = `rgba(255,${190 + R(i, 1) * 60 | 0},120,${(1 - i / 40) * 0.8})`; ctx.beginPath(); ctx.arc(TX + (R(i, 2) - 0.5) * 12, yy, 3.5 * (1 - i / 40) + 0.5, 0, 7); ctx.fill(); }
    star4(ctx, x, y, 22, '#fff8d0', 1); ctx.restore(); }
  else {
    const l = t - BURST, pts = textPoints('×' + CFG.n, "300px 'Dela Gothic One'", 6);
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    if (l < 0.5) { const gr = ctx.createRadialGradient(TX, TY, 0, TX, TY, 300 + l * 900); gr.addColorStop(0, `rgba(255,250,220,${0.9 * (1 - l / 0.5)})`); gr.addColorStop(1, 'rgba(255,200,120,0)'); ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H); }
    // 外圈散射
    for (let i = 0; i < 140; i++) { const a = R(i, 11) * Math.PI * 2, v = 500 + R(i, 12) * 600, q = Math.min(l, 1.6);
      const x = TX + Math.cos(a) * v * q * (1 - q * 0.3), y = TY + Math.sin(a) * v * q * (1 - q * 0.3) + 260 * q * q, al = 1 - q / 1.6;
      if (al <= 0) continue; ctx.fillStyle = `hsla(${(R(i, 13) * 60 + 30) % 360},100%,${70 + R(i, 14) * 20}%,${al})`; ctx.beginPath(); ctx.arc(x, y, 2.5 + R(i, 15) * 2, 0, 7); ctx.fill(); }
    // 粒子組成「×N」
    const fall = lin(t, FALL, D - 0.1);
    for (let i = 0; i < pts.length; i++) { const [px, py] = pts[i], k = eo5(lin(l, 0.05 + R(i, 21) * 0.15, 0.5 + R(i, 21) * 0.15));
      const sx = TX + px * k + (1 - k) * Math.cos(i) * 40, sy = TY + py * k + (1 - k) * Math.sin(i) * 40;
      const fy = fall > 0 ? fall * fall * (500 + R(i, 22) * 300) : 0, fx = fall > 0 ? (R(i, 23) - 0.5) * 80 * fall : 0;
      const tw = 0.65 + 0.35 * Math.sin(t * 14 + i * 1.7), al = Math.min(1, k * 1.5) * (1 - fall) * tw;
      if (al <= 0.02) continue; const hue = 40 + 20 * Math.sin(i * 0.05 + t * 2);
      ctx.fillStyle = `hsla(${hue},100%,${55 + 20 * tw}%,${al})`; ctx.beginPath(); ctx.arc(sx + fx, sy + fy, 4.6, 0, 7); ctx.fill(); ctx.fillStyle = `rgba(255,250,220,${al * 0.8})`; ctx.beginPath(); ctx.arc(sx + fx, sy + fy, 1.8, 0, 7); ctx.fill(); }
    // 次發煙火
    for (const [bt, bx, by, hue] of [[1.8, CX - 560, 300, 320], [2.25, CX + 560, 330, 190], [2.7, CX - 300, 220, 120]]) { const q = t - bt; if (q < 0 || q > 1.3) continue;
      for (let i = 0; i < 70; i++) { const a = i / 70 * Math.PI * 2 + bt, r = eo(q / 1.3) * (180 + R(i, bt) * 60), al = 1 - q / 1.3;
        ctx.strokeStyle = `hsla(${hue + i * 2},100%,72%,${al})`; ctx.lineWidth = 3; const x = bx + Math.cos(a) * r, y = by + Math.sin(a) * r + 120 * q * q;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - Math.cos(a) * 22 * (1 - q), y - Math.sin(a) * 22 * (1 - q)); ctx.stroke(); } }
    ctx.restore();
    // 標籤、頭像、名字
    const lk = lin(t, BURST + 0.35, BURST + 0.55), fade = 1 - out;
    if (lk > 0) { ctx.save(); ctx.globalAlpha = fade; const s = lk < 1 ? 1.5 - 0.5 * eback(lk, 1.6) : 1; ctx.translate(TX, TY - 190); ctx.scale(s, s); smallTitle(ctx, t, '贈訂', 0, 0, 72, pal, 'center'); ctx.restore(); }
    const bk = lin(t, BURST + 0.45, BURST + 0.75);
    if (bk > 0) { ctx.save(); ctx.globalAlpha = fade; ctx.translate(TX - 330, 700); const s = eback(bk, 2); ctx.scale(s, s); drawBust(ctx, 0, 0, 92, t); ctx.restore();
      ctx.save(); ctx.globalAlpha = fade * eo(bk); ctx.font = "900 46px 'Noto Sans TC'"; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      ctx.strokeStyle = '#0c0820'; ctx.lineWidth = 10; ctx.strokeText(nameLine(), TX - 210, 700); ctx.fillStyle = '#fff6d0'; ctx.fillText(nameLine(), TX - 210, 700); ctx.restore(); }
  }
}

// ---------------- 中量 2：抽卡翻牌 ----------------
let CARD_BACK = null, CARD_SSR = null, CARD_R = null, PIN_BOARD = null, FIN_ARCH = null;
const CARD_WIN = { ssr: [0.122, 0.156, 0.88, 0.785], r: [0.097, 0.141, 0.898, 0.884] };   // 卡框中央白色區（比例）
const _lvaBase = window.loadVarAssets;
window.loadVarAssets = async function () {
  await _lvaBase();
  const L2 = async (k, f) => { const im = await load(window[k] || ('../assets/' + f)); return im ? trimmed(im) : null; };
  CARD_BACK = await L2('DEF_CARD_BACK', 'card_back.png'); CARD_SSR = await L2('DEF_CARD_SSR', 'card_ssr.png'); CARD_R = await L2('DEF_CARD_R', 'card_r.png');
  PIN_BOARD = await L2('DEF_PIN_BOARD', 'pin_board.png'); FIN_ARCH = await L2('DEF_FIN_ARCH', 'fin_arch.png');
};
function cardFace(ctx, kind, h, t, sub) {   // 以卡片中心為原點畫正面
  const img = kind === 'ssr' ? CARD_SSR : CARD_R; if (!img) return;
  const hh = h * img.height / CARD_BACK.height, w = img.width * hh / img.height, [x0, y0, x1, y1] = CARD_WIN[kind];
  ctx.drawImage(img, -w / 2, -hh / 2, w, hh);
  const wx = -w / 2 + x0 * w, wy = -hh / 2 + y0 * hh, ww = (x1 - x0) * w, wh = (y1 - y0) * hh;
  ctx.save(); ctx.beginPath(); ctx.rect(wx, wy, ww, wh); ctx.clip();
  const bg = ctx.createLinearGradient(0, wy, 0, wy + wh);
  if (kind === 'ssr') { bg.addColorStop(0, '#fff6d0'); bg.addColorStop(0.5, '#ffd36a'); bg.addColorStop(1, '#ff9ad0'); } else { bg.addColorStop(0, '#e8f6ff'); bg.addColorStop(1, '#8fc8ff'); }
  ctx.fillStyle = bg; ctx.fillRect(wx, wy, ww, wh);
  if (kind === 'ssr') { ctx.save(); ctx.globalCompositeOperation = 'lighter'; godRays(ctx, 0, wy + wh * 0.3, 18, 'rgba(255,255,255,0.25)', t * 0.6, 900, 0.4, 6); ctx.restore();
    if (GIRL) { const gh = wh * 2.3, gw = GIRL.width * gh / GIRL.height; ctx.drawImage(GIRL, -gw / 2 + (0.5 - FACE.x) * gw * 0.6, wy - FACE.y * gh + wh * 0.32, gw, gh); } }
  else if (sub === 'r1' && MASCOT) { const mh = wh * 0.8; drawImg(ctx, MASCOT, 0, wy + wh * 0.52, mh, -0.05); }
  else { ctx.font = "900 " + Math.round(ww * 0.2) + "px 'Noto Sans TC'"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#2a6ad0'; ctx.fillText('THANK', 0, wy + wh * 0.42); ctx.fillText('YOU', 0, wy + wh * 0.6); }
  ctx.restore();
  return { plateY: kind === 'ssr' ? hh * 0.343 : null, w };
}
function vCards(ctx, t) {
  if (!CARD_BACK) return;
  const D = CFG.dur, out = ei(lin(t, D - 0.5, D - 0.05)), dim = eo(lin(t, 0, 0.3)) * (1 - lin(t, D - 0.35, D)), pal = PAL[CFG.pal];
  ctx.save(); ctx.fillStyle = `rgba(4,4,14,${0.5 * dim})`; ctx.fillRect(0, 0, W, H);
  const sp = ctx.createRadialGradient(CX, 520, 0, CX, 520, 700); sp.addColorStop(0, `rgba(120,140,255,${0.25 * dim})`); sp.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = sp; ctx.fillRect(0, 0, W, H); ctx.restore();
  const CH = 430, F3 = 2.0, cards = [{ x: CX - 420, t0: 0.12, flip: 0.8, kind: 'r1' }, { x: CX + 420, t0: 0.2, flip: 1.05, kind: 'r2' }, { x: CX, t0: 0.28, flip: F3, kind: 'ssr' }];
  // SSR 揭曉前的蓄力光
  const charge = lin(t, 1.3, F3), after = t - F3;
  if (charge > 0) { ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const a = after < 0 ? charge : Math.max(0, 1 - after * 0.8);
    for (let h = 0; h < 6; h++) godRays(ctx, CX, 520, 6, `hsla(${(h * 60 + t * 160) % 360},100%,60%,${0.1 * a})`, t * 0.8 + h * Math.PI / 18, 1400, 0.45, 14);
    const gr = ctx.createRadialGradient(CX, 520, 0, CX, 520, 420 + 200 * a); gr.addColorStop(0, `rgba(255,240,180,${0.45 * a})`); gr.addColorStop(1, 'rgba(255,200,120,0)'); ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H); ctx.restore(); }
  cards.forEach((c, i) => {
    const k = eback(lin(t, c.t0, c.t0 + 0.4), 1.4); if (k <= 0) return;
    let x = CX + (c.x - CX) * k, y = 1250 - (1250 - 520) * k, rot = (1 - k) * (i - 1) * 0.6, s = 1, al = 1 - out;
    if (c.kind === 'ssr') { if (after > 0) { const up = eback(lin(after, 0, 0.35), 1.6); s = 1 + 0.28 * up; y -= 30 * up; } else if (charge > 0) { x += Math.sin(t * 60) * 6 * charge; rot += Math.sin(t * 47) * 0.03 * charge; s = 1 + 0.04 * charge; } }
    else if (after > 0) { const q = ei(lin(after, 0.05, 0.45)); y += q * 500; al *= 1 - q; }
    if (out > 0) { y -= out * 500; rot += out * 3 * (i - 1 || 1); }
    const fk = lin(t, c.flip, c.flip + (c.kind === 'ssr' ? 0.25 : 0.2)), sx = Math.abs(Math.cos(Math.PI * fk)) || 0.001;
    ctx.save(); ctx.globalAlpha = al; ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s * sx, s);
    ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 14;
    if (fk < 0.5) { const bw = CARD_BACK.width * CH / CARD_BACK.height; ctx.drawImage(CARD_BACK, -bw / 2, -CH / 2, bw, CH); }
    else { ctx.shadowColor = 'transparent'; const r = cardFace(ctx, c.kind === 'ssr' ? 'ssr' : 'r', CH, t, c.kind);
      if (c.kind === 'ssr' && r) { const nk = lin(t, F3 + 0.45, F3 + 0.7); if (nk > 0) { ctx.globalAlpha = al * nk; ctx.font = "900 26px 'Noto Sans TC'"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#5a3000'; ctx.fillText(P.name, 0, r.plateY); } } }
    ctx.restore();
    if (fk > 0 && fk < 1 && c.kind !== 'ssr') sparkBurst(ctx, x, y, (t - c.flip) * 1.5, 8, 0.6, '#cfe8ff');
  });
  if (after > 0 && after < 0.2) flash(ctx, (1 - after / 0.2) * 0.45, '#fff3c0');
  sparkBurst(ctx, CX, 480, after, 18, 1.6, '#fff6c0');
  if (after > 0) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (let i = 0; i < 26; i++) { const ph = (t * (0.6 + R(i, 1)) + R(i, 2)) % 1; star4(ctx, CX + (R(i, 3) - 0.5) * 900, 820 - ph * 600, 14 * Math.sin(ph * Math.PI), i % 2 ? '#fff' : '#ffe9a0', (1 - out) * Math.sin(ph * Math.PI)); } ctx.restore(); }
  const tk = lin(t, F3 + 0.35, F3 + 0.55);
  if (tk > 0) { const s = tk < 1 ? 1.8 - 0.8 * eback(tk, 1.6) : 1; ctx.save(); ctx.globalAlpha = 1 - out; ctx.translate(CX - 640, 470); ctx.rotate(-0.06); ctx.scale(s, s); smallTitle(ctx, t, CFG.title, 0, 0, 96, pal, 'center'); ctx.restore(); }
  const nk = eo(lin(t, F3 + 0.55, F3 + 0.75));
  if (nk > 0) { ctx.save(); ctx.globalAlpha = (1 - out) * nk; ctx.font = "900 44px 'Noto Sans TC'"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0c0820'; ctx.lineWidth = 10; ctx.strokeText(nameLine(), CX - 640, 570); ctx.fillStyle = '#fff'; ctx.fillText(nameLine(), CX - 640, 570); ctx.restore(); }
}

VARS.g5[1] = { name: '抽卡翻牌', fn: vCards, dur: 4.6 };
VARS.g5[4] = { name: '單發煙火', fn: vFirework, dur: 4.4 };

// ---------------- 中量 3：小彈珠台 ----------------
function celBall(ctx, x, y, r, a = 1) {   // 平塗風鋼珠：底色＋暗面＋白色高光塊＋深色描線
  ctx.save(); ctx.globalAlpha *= a;
  ctx.fillStyle = '#c8cedb'; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  ctx.save(); ctx.clip(); ctx.fillStyle = '#8f97aa'; ctx.beginPath(); ctx.arc(x + r * 0.35, y + r * 0.4, r * 0.95, 0, 7); ctx.fill(); ctx.restore();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(x - r * 0.35, y - r * 0.38, r * 0.32, r * 0.22, -0.6, 0, 7); ctx.fill();
  ctx.lineWidth = Math.max(2, r * 0.16); ctx.strokeStyle = '#2b2442'; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke();
  ctx.restore();
}
// 盤面座標（原圖 646x887）：軌道圓心與半徑、釘子落點、入賞口燈泡，全部照圖量
const PIN_RAIL = { cx: 322.5, cy: 568, r: 368, a0: -2.12, a1: -1.08 };
const PIN_HITS = [[490, 259], [456, 309], [423, 358], [389, 408], [356, 456], [322, 494]];
const PIN_POCKET = [322, 652], PIN_BULBS = [[222, 650], [237, 603], [270, 566], [322, 553], [375, 566], [408, 603], [422, 650]];
const PIN_T = { rail0: 0.45, rail1: 1.0, first: 1.12, step: 0.15, hit: 2.32 };
function pinBallPos(t) {   // 回傳盤面座標的球心，或 null
  const T = PIN_T;
  if (t < 0.25) return null;
  if (t < T.rail0) { const a = PIN_RAIL.a0; return [PIN_RAIL.cx + Math.cos(a) * PIN_RAIL.r, PIN_RAIL.cy + Math.sin(a) * PIN_RAIL.r + (1 - lin(t, 0.25, T.rail0)) * 60]; }
  if (t < T.rail1) { const u = eo(lin(t, T.rail0, T.rail1)), a = PIN_RAIL.a0 + (PIN_RAIL.a1 - PIN_RAIL.a0) * u; return [PIN_RAIL.cx + Math.cos(a) * PIN_RAIL.r, PIN_RAIL.cy + Math.sin(a) * PIN_RAIL.r]; }
  const re = [PIN_RAIL.cx + Math.cos(PIN_RAIL.a1) * PIN_RAIL.r, PIN_RAIL.cy + Math.sin(PIN_RAIL.a1) * PIN_RAIL.r];
  if (t < T.first) { const u = lin(t, T.rail1, T.first); return [re[0] + (PIN_HITS[0][0] - re[0]) * u, re[1] + (PIN_HITS[0][1] - re[1]) * u * u]; }
  const k = Math.floor((t - T.first) / T.step);
  if (k < PIN_HITS.length - 1) { const u = (t - T.first - k * T.step) / T.step, a = PIN_HITS[k], b = PIN_HITS[k + 1];
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - 20 * 4 * u * (1 - u)]; }
  const last = PIN_HITS[PIN_HITS.length - 1], t5 = T.first + (PIN_HITS.length - 1) * T.step;
  if (t < T.hit) { const u = lin(t, t5, T.hit); return [last[0] + Math.sin(u * Math.PI * 3) * 6 * (1 - u), last[1] - 14 * Math.sin(Math.min(1, u * 3) * Math.PI) + (PIN_POCKET[1] - last[1]) * Math.pow(u, 2.2)]; }
  return null;
}
function vPinball(ctx, t) {
  if (!PIN_BOARD) return;
  const D = CFG.dur, T = PIN_T, HIT = T.hit, out = ei(lin(t, D - 0.5, D - 0.05)), dim = eo(lin(t, 0, 0.3)) * (1 - lin(t, D - 0.35, D)), pal = PAL[CFG.pal];
  ctx.save(); ctx.fillStyle = `rgba(4,4,14,${0.45 * dim})`; ctx.fillRect(0, 0, W, H); ctx.restore();
  const t5 = T.first + (PIN_HITS.length - 1) * T.step, reach = t > t5 && t < HIT;
  const zoom = 1 + 0.06 * ((u) => u * u * (3 - 2 * u))(lin(t, t5, HIT)) * (1 - eo(lin(t, HIT + 0.1, HIT + 0.6)));   // 最後一顆釘子到入賞口：慢慢推近
  const bh = 780, s = bh / PIN_BOARD.height, bw = PIN_BOARD.width * s, bx = CX - 330, by = 540 + (1 - eback(lin(t, 0, 0.4), 1.4)) * 700 + out * 700;
  const toS = (p) => [bx - bw / 2 + p[0] * s, by - bh / 2 + p[1] * s];
  const pp = toS(PIN_POCKET), px = pp[0], py = pp[1];
  const pk = t >= HIT ? Math.exp(-(t - HIT) * 9) : 0, sh = pk * 9;
  ctx.save();
  ctx.translate(px, py); ctx.scale(zoom, zoom); ctx.translate(-px, -py);
  ctx.translate((R(Math.floor(t * 60), 1) - 0.5) * sh, (R(Math.floor(t * 60), 2) - 0.5) * sh);
  ctx.drawImage(PIN_BOARD, bx - bw / 2, by - bh / 2, bw, bh);
  const BR = 18 * s;
  // 撞釘：釘子亮一下＋白色圓圈擴散
  for (let i = 0; i < PIN_HITS.length; i++) {
    const th = T.first + i * T.step, l = t - th; if (l < 0 || l > 0.3) continue;
    const p = toS([PIN_HITS[i][0], PIN_HITS[i][1] + 26]), q = l / 0.3;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(p[0], p[1], 0, p[0], p[1], 26); g.addColorStop(0, `rgba(255,250,210,${0.9 * (1 - q)})`); g.addColorStop(1, 'rgba(255,230,120,0)'); ctx.fillStyle = g; ctx.fillRect(p[0] - 26, p[1] - 26, 52, 52); ctx.restore();
    ctx.save(); ctx.strokeStyle = `rgba(255,255,255,${1 - q})`; ctx.lineWidth = 4 * (1 - q) + 1; ctx.beginPath(); ctx.arc(p[0], p[1], 10 + 30 * eo(q), 0, 7); ctx.stroke(); ctx.restore();
  }
  // 入賞口燈泡：最後一段依序跑燈（リーチ感），入賞後全亮交替閃
  for (let i = 0; i < PIN_BULBS.length; i++) {
    let on = 0;
    if (reach) on = Math.floor((t - t5) * 22) % PIN_BULBS.length === i ? 1 : 0.15;
    else if (t >= HIT) on = (Math.floor((t - HIT) * 12) + i) % 2 ? 1 : 0.45;
    if (!on) continue;
    const b = toS(PIN_BULBS[i]); ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(b[0], b[1], 0, b[0], b[1], 30); g.addColorStop(0, `rgba(255,248,200,${on})`); g.addColorStop(0.4, `rgba(255,200,120,${0.6 * on})`); g.addColorStop(1, 'rgba(255,160,80,0)'); ctx.fillStyle = g; ctx.fillRect(b[0] - 30, b[1] - 30, 60, 60); ctx.restore();
  }
  // 球：軌道上滑、撞釘、掉進入賞口（帶殘影）
  for (let k = 3; k >= 0; k--) { const bp = pinBallPos(t - k * 0.018); if (!bp) continue; const p = toS(bp); celBall(ctx, p[0], p[1], BR, k ? 0.18 * (4 - k) / 3 : 1); }
  // 入賞後：光柱、派彩鋼珠從入賞口噴出落進下方球盤
  if (t >= HIT) {
    const l = t - HIT;
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.filter = 'blur(14px)';
    const bm = ctx.createLinearGradient(0, py, 0, py - 620); bm.addColorStop(0, `rgba(255,236,170,${0.5 * Math.min(1, l * 5) * (1 - lin(l, 1.0, 2.0))})`); bm.addColorStop(1, 'rgba(255,236,170,0)');
    ctx.fillStyle = bm; ctx.fillRect(px - 60, py - 620, 120, 620); ctx.restore();
    const lip = toS([0, 724])[1], tl = toS([95, 0])[0], tr = toS([550, 0])[0];
    ctx.save(); ctx.beginPath(); ctx.rect(bx - bw, by - bh, bw * 2, lip - (by - bh)); ctx.clip();
    for (let i = 0; i < 30; i++) {
      const st = 0.05 + R(i, 3) * 1.1, q = l - st; if (q < 0 || q > 0.8) continue;
      const vx = (R(i, 5) - 0.5) * 520, x = px + vx * q, y = py + 30 - 260 * q + 1500 * q * q;
      celBall(ctx, Math.max(tl, Math.min(tr, x)), y, BR * 0.9);
    }
    ctx.restore();
    const pile = Math.min(18, Math.floor(l * 14));   // 球盤滿出來
    for (let i = 0; i < pile; i++) { const x = tl + 20 + R(i, 8) * (tr - tl - 40), y = lip - BR * 0.6 - (i > 9 ? BR * 1.4 : 0); celBall(ctx, x, y, BR * 0.9); }
  }
  ctx.restore();
  if (reach) { const k = lin(t, t5, t5 + 0.15); ctx.save(); ctx.globalAlpha = k; ctx.translate(px, py - 330); smallTitle(ctx, t, 'チャンス!', 0, 0, 54, PAL.red, 'center'); ctx.restore(); }
  if (t >= HIT) {
    const l = t - HIT;
    if (l < 0.6) { const k = lin(l, 0, 0.15); ctx.save(); ctx.translate(px, py - 190); ctx.rotate(-0.08); const ss = k < 1 ? 2 - eback(k, 1.6) : 1; ctx.scale(ss, ss); ctx.globalAlpha = 1 - lin(l, 0.45, 0.6); smallTitle(ctx, t, '入賞!', 0, 0, 96, PAL.gold, 'center'); ctx.restore(); }
    const rk = lin(l, 0.45, 0.8); if (rk > 0) { ctx.save(); ctx.globalAlpha = 1 - out; const s2 = 0.4 + 0.6 * eback(rk, 2); ctx.translate(px, py - 60 - 220 * eo(rk)); ctx.scale(s2, s2); drawBust(ctx, 0, 0, 96, t); ctx.restore(); }
    sparkBurst(ctx, px, py - 40, l, 16, 1.4, '#fff6c0');
    const tk = lin(l, 0.6, 0.8); if (tk > 0) { const ss = tk < 1 ? 1.7 - 0.7 * eback(tk, 1.6) : 1; ctx.save(); ctx.globalAlpha = 1 - out; ctx.translate(CX + 300, 470); ctx.rotate(-0.05); ctx.scale(ss, ss); smallTitle(ctx, t, CFG.title, 0, 0, 100, pal, 'center'); ctx.restore(); }
    const nk = eo(lin(l, 0.8, 1.0)); if (nk > 0) { ctx.save(); ctx.globalAlpha = (1 - out) * nk; ctx.font = "900 44px 'Noto Sans TC'"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0c0820'; ctx.lineWidth = 10; ctx.strokeText(nameLine(), CX + 300, 575); ctx.fillStyle = '#fff'; ctx.fillText(nameLine(), CX + 300, 575); ctx.restore(); }
    flash(ctx, (1 - lin(t, HIT, HIT + 0.1)) * 0.25, '#fff6c0');
  }
}

// ---------------- 中量 4：衝線（終點拍照） ----------------
let _finPhoto = null;
const FIN_BREAK = 1.5, FIN_SNAP = 1.62;
function finishScene(ctx, t, ARCX, ARCB, AH) {
  const aw = FIN_ARCH.width * AH / FIN_ARCH.height;
  // 跑道
  const tr = ctx.createLinearGradient(0, ARCB - 70, 0, ARCB + 60); tr.addColorStop(0, '#c8503a'); tr.addColorStop(1, '#8a2a1e');
  ctx.fillStyle = tr; ctx.beginPath(); ctx.moveTo(-50, ARCB - 40); ctx.lineTo(W + 50, ARCB - 70); ctx.lineTo(W + 50, ARCB + 130); ctx.lineTo(-50, ARCB + 130); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 4;
  for (const yy of [ARCB - 10, ARCB + 40]) { ctx.beginPath(); ctx.moveTo(-50, yy + 20); ctx.lineTo(W + 50, yy - 10); ctx.stroke(); }
  ctx.drawImage(FIN_ARCH, ARCX - aw / 2, ARCB - AH, aw, AH);
  // 終點線緞帶
  const ty = ARCB - AH * 0.45, x0 = ARCX - aw * 0.31, x1 = ARCX + aw * 0.31;
  ctx.strokeStyle = '#ff2a4a'; ctx.lineWidth = 9; ctx.lineCap = 'round';
  if (t < FIN_BREAK) { ctx.beginPath(); ctx.moveTo(x0, ty); ctx.quadraticCurveTo(ARCX, ty + 18, x1, ty); ctx.stroke(); }
  else {
    const l = t - FIN_BREAK;
    for (const sg of [-1, 1]) {
      const xa = sg < 0 ? x0 : x1; ctx.beginPath(); ctx.moveTo(xa, ty);
      for (let j = 1; j <= 12; j++) { const u = j / 12, xx = xa + (ARCX - xa) * u * (1 - Math.min(1, l * 2.2)) + sg * u * 40 * Math.min(1, l * 3), yy = ty + u * u * 260 * Math.min(1, l * 2.5) + Math.sin(u * 8 + l * 14) * 10 * u; ctx.lineTo(xx, yy); }
      ctx.stroke();
    }
  }
  // 角色衝刺
  const rk = lin(t, 0.4, FIN_BREAK), sm = rk * rk * (3 - 2 * rk), gx = -260 + (ARCX + 40 + 260) * sm + (t > FIN_BREAK ? (t - FIN_BREAK) * 120 : 0), gh = 600, gy = ARCB - gh / 2 + 24 - Math.abs(Math.sin(t * 26)) * 16;
  if (GIRL && rk > 0) {
    if (t < FIN_BREAK + 0.1) {
      for (let k = 1; k <= 4; k++) drawImg(ctx, silhouette(GIRL_SIL, `hsl(${200 + k * 30},100%,70%)`), gx - k * 70, gy, gh, 0.12, 0.22 * (1 - k / 5));
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 14; i++) { const yy = ARCB - 600 + R(i, 1) * 560, len = 180 + R(i, 2) * 260; ctx.fillStyle = `rgba(255,255,255,${0.25 + R(i, 3) * 0.3})`; ctx.fillRect(gx - 260 - len - ((t * 3000 + R(i, 4) * 900) % 400), yy, len, 3); }
      ctx.restore();
    }
    neonOutline(ctx, GIRL_SIL, gx, gy, gh, t, 0.12); drawImg(ctx, GIRL, gx, gy, gh, 0.12);
    for (let i = 0; i < 6; i++) { const l = (t * 4 + R(i, 7)) % 1; ctx.fillStyle = `rgba(255,240,220,${0.35 * (1 - l)})`; ctx.beginPath(); ctx.arc(gx - 60 - l * 160, ARCB + 20 - l * 30, 10 + l * 24, 0, 7); ctx.fill(); }
  }
}
function vFinish(ctx, t) {
  if (!FIN_ARCH) return;
  const D = CFG.dur, out = ei(lin(t, D - 0.5, D - 0.05)), pal = PAL[CFG.pal];
  const ARCX = 1240, ARCB = 960, AH = 800, app = eo5(lin(t, 0, 0.35));
  ctx.save(); ctx.fillStyle = `rgba(4,4,14,${0.4 * app * (1 - out)})`; ctx.fillRect(0, 0, W, H); ctx.restore();
  if (t < FIN_SNAP) {
    ctx.save(); ctx.globalAlpha = app; ctx.translate(0, (1 - app) * 300); finishScene(ctx, t, ARCX, ARCB, AH); ctx.restore();
    const gk = lin(t, 0.15, 0.45);
    if (gk > 0 && t < 0.9) { ctx.save(); ctx.globalAlpha = 1 - lin(t, 0.7, 0.9); const s = gk < 1 ? 2.2 - 1.2 * eback(gk, 1.6) : 1; ctx.translate(560, 330); ctx.rotate(-0.1); ctx.scale(s, s); smallTitle(ctx, t, 'GO!', 0, 0, 130, PAL.red, 'center'); ctx.restore(); }
    if (t >= FIN_BREAK) {
      confetti(ctx, t, FIN_BREAK - 0.2, 60, ['#ffd24a', '#ff7aa8', '#7cc8ff', '#9dff8a', '#fff'], 9);
      for (const f of [[ARCX - 300, 380, FIN_BREAK + 0.02], [ARCX + 260, 300, FIN_BREAK + 0.06], [ARCX - 80, 250, FIN_BREAK + 0.1]]) { const l = t - f[2]; if (l > 0 && l < 0.12) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; star4(ctx, f[0], f[1], 110 * (1 - l / 0.12), '#fff', 1); ctx.restore(); } }
    }
    return;
  }
  // 拍照定格：快門白閃，畫面縮成一張拍立得
  const key = P.name + '|' + CFG.n + '|' + (GIRL ? GIRL.width : 0);
  if (!_finPhoto || _finPhoto.key !== key) {
    const c = mk(), x = c.getContext('2d'); x.fillStyle = '#1a1f3a'; x.fillRect(0, 0, W, H); finishScene(x, FIN_BREAK + 0.06, ARCX, ARCB, AH);
    const ph = mk(860, 560), px = ph.getContext('2d'); px.drawImage(c, ARCX - 600, ARCB - 830, 1180, 768, 0, 0, 860, 560); _finPhoto = { key, img: ph };
  }
  const l = t - FIN_SNAP, k = eo5(lin(l, 0.05, 0.5)), photoW = 860 - 280 * k, photoH = photoW * 560 / 860, pxc = CX + (620 - CX) * k, pyc = 520 - 20 * k;
  ctx.save(); ctx.globalAlpha = 1 - out; ctx.translate(pxc - out * 600, pyc - out * 300); ctx.rotate(-0.07 * k - out * 1.2);
  ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 14; ctx.fillStyle = '#fbfbf6'; const pad = 22 * (photoW / 580);
  ctx.fillRect(-photoW / 2 - pad, -photoH / 2 - pad, photoW + pad * 2, photoH + pad * 5); ctx.shadowColor = 'transparent';
  ctx.drawImage(_finPhoto.img, -photoW / 2, -photoH / 2, photoW, photoH);
  ctx.font = `700 ${Math.round(34 * photoW / 580)}px ${HAND}`; ctx.fillStyle = '#334'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('PHOTO FINISH  ' + P.name, 0, photoH / 2 + pad * 2.4);
  ctx.restore();
  if (l < 0.18) flash(ctx, (1 - l / 0.18) * 0.85, '#fff');
  const tk = lin(l, 0.45, 0.65);
  if (tk > 0) { const ss = tk < 1 ? 1.7 - 0.7 * eback(tk, 1.6) : 1; ctx.save(); ctx.globalAlpha = 1 - out; ctx.translate(1340, 440); ctx.rotate(-0.05); ctx.scale(ss, ss); smallTitle(ctx, t, CFG.title, 0, 0, 100, pal, 'center'); ctx.restore(); }
  const nk = eo(lin(l, 0.65, 0.85));
  if (nk > 0) { ctx.save(); ctx.globalAlpha = (1 - out) * nk; ctx.font = "900 44px 'Noto Sans TC'"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0c0820'; ctx.lineWidth = 10; ctx.strokeText(nameLine(), 1340, 545); ctx.fillStyle = '#fff'; ctx.fillText(nameLine(), 1340, 545); ctx.restore(); }
  confetti(ctx, t, FIN_BREAK - 0.2, 60, ['#ffd24a', '#ff7aa8', '#7cc8ff', '#9dff8a', '#fff'], 9);
}
VARS.g5[2] = { name: '小彈珠台', fn: vPinball, dur: 4.6 };
VARS.g5[3] = { name: '衝線拍照', fn: vFinish, dur: 4.4 };

// ======================= 第三批：贈訂大量（g10） =======================
const HUD_C = '#5ff2ff', HUD_R = '#ff3a5a';
function hudText(ctx, txt, x, y, size, col, align = 'left', a = 1) {
  ctx.save(); ctx.globalAlpha *= a; ctx.font = `700 ${size}px 'Noto Sans TC'`; ctx.letterSpacing = `${Math.round(size * 0.12)}px`; ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.shadowColor = col; ctx.shadowBlur = 10; ctx.fillStyle = col; ctx.fillText(txt, x, y); ctx.restore();
}
function brackets(ctx, x, y, w, h, len, col, lw = 4, a = 1) {   // 四角括弧框
  ctx.save(); ctx.globalAlpha *= a; ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.shadowColor = col; ctx.shadowBlur = 8; ctx.beginPath();
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const cx = x + sx * w / 2, cy = y + sy * h / 2; ctx.moveTo(cx, cy - sy * len); ctx.lineTo(cx, cy); ctx.lineTo(cx - sx * len, cy); }
  ctx.stroke(); ctx.restore();
}
function girlGeo(gx, gy, gh) { const gw = GIRL.width * gh / GIRL.height; return { gw, fx: gx - gw / 2 + FACE.x * gw, fy: gy - gh / 2 + FACE.y * gh, fr: FACE.s * gh }; }

// ---------------- 大量 2：鎖定掃描 ----------------
function vScan(ctx, t) {
  const D = CFG.dur, out = ei(lin(t, D - 0.5, D - 0.05)), app = eo(lin(t, 0, 0.3)), pal = PAL[CFG.pal];
  const SCAN0 = 0.35, SCAN1 = 1.5, SEEK = 1.5, LOCK = 2.05, DATA = 2.45;
  ctx.save(); ctx.globalAlpha = 1 - out;
  ctx.fillStyle = `rgba(2,8,18,${0.82 * app})`; ctx.fillRect(0, 0, W, H);
  // 格線與掃描線
  ctx.save(); ctx.globalAlpha *= 0.18 * app; ctx.strokeStyle = HUD_C; ctx.lineWidth = 1;
  for (let x = 0; x <= W; x += 80) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
  for (let y = (t * 40) % 80; y <= H; y += 80) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  ctx.restore();
  const hot = eo(lin(t, LOCK + 0.05, LOCK + 0.4));
  if (hot > 0 && GIRL) { const G0 = girlGeo(1330, 560, 900); ctx.save(); ctx.globalAlpha *= hot; palBG(ctx, t, PAL.red, G0.fx, G0.fy); ctx.fillStyle = 'rgba(30,0,10,0.45)'; ctx.fillRect(0, 0, W, H); ctx.restore(); }
  // 角色：先是掃描中的藍色輪廓，掃描線經過的地方顯示本人
  const lockK = lin(t, LOCK, LOCK + 0.35), zoom = 1 + 0.18 * Math.sin(Math.PI * lockK);
  const gh = 900, gx = 1330, gy = 560, G = GIRL ? girlGeo(gx, gy, gh) : null;
  if (GIRL) {
    ctx.save(); if (G) { ctx.translate(G.fx, G.fy); ctx.scale(zoom, zoom); ctx.translate(-G.fx, -G.fy); }
    const scanY = -100 + (H + 200) * eio2(lin(t, SCAN0, SCAN1));
    drawImg(ctx, silhouette(GIRL_SIL, '#1d7fa0'), gx, gy, gh, 0, 0.55 * app);
    if (t >= LOCK) neonOutline(ctx, GIRL_SIL, gx, gy, gh, t, 0);
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, scanY); ctx.clip(); drawImg(ctx, GIRL, gx, gy, gh, 0, app); ctx.restore();
    if (t > SCAN0 && t < SCAN1 + 0.1) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; const g = ctx.createLinearGradient(0, scanY - 60, 0, scanY + 6); g.addColorStop(0, 'rgba(95,242,255,0)'); g.addColorStop(1, 'rgba(95,242,255,0.7)'); ctx.fillStyle = g; ctx.fillRect(gx - 520, scanY - 60, 1040, 66); ctx.fillStyle = '#c8fbff'; ctx.fillRect(gx - 520, scanY, 1040, 3); ctx.restore(); }
    ctx.restore();
  }
  // 誘餌目標框（亂飄）→ 準星衝到臉上鎖定
  if (t > 0.5 && t < LOCK) for (let i = 0; i < 3; i++) {
    const ph = t * (1.3 + i * 0.4) + i * 2, x = 380 + i * 260 + Math.sin(ph) * 120, y = 300 + i * 170 + Math.cos(ph * 1.3) * 90, a = (1 - lin(t, SEEK, LOCK)) * lin(t, 0.5 + i * 0.2, 0.7 + i * 0.2);
    brackets(ctx, x, y, 110, 110, 22, HUD_C, 2, a); hudText(ctx, '?', x, y, 34, HUD_C, 'center', a * (Math.floor(t * 8 + i) % 2 ? 1 : 0.4));
  }
  if (G && t > SEEK - 0.4) {
    const k = eo5(lin(t, SEEK - 0.4, LOCK)), sx = 560 + (G.fx - 560) * k, sy = 760 + (G.fy - 760) * k, sz = 520 - (520 - G.fr * 2.6) * k;
    const locked = t >= LOCK, col = locked ? HUD_R : HUD_C, pop = locked ? 1 + 0.25 * Math.exp(-(t - LOCK) * 10) : 1;
    ctx.save(); ctx.translate(sx, sy); ctx.rotate((1 - k) * 1.2 + (locked ? 0 : Math.sin(t * 9) * 0.04)); ctx.scale(pop, pop);
    brackets(ctx, 0, 0, sz, sz, sz * 0.22, col, 5);
    ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.globalAlpha = 0.8; ctx.beginPath(); ctx.arc(0, 0, sz * 0.62, 0, 7); ctx.moveTo(-sz * 0.75, 0); ctx.lineTo(-sz * 0.3, 0); ctx.moveTo(sz * 0.3, 0); ctx.lineTo(sz * 0.75, 0); ctx.moveTo(0, -sz * 0.75); ctx.lineTo(0, -sz * 0.3); ctx.moveTo(0, sz * 0.3); ctx.lineTo(0, sz * 0.75); ctx.stroke();
    ctx.restore();
    if (locked) { const l = t - LOCK;
      for (let i = 0; i < 3; i++) { const q = (l - i * 0.08) / 0.6; if (q < 0 || q > 1) continue; ctx.save(); ctx.strokeStyle = `rgba(255,${120 + i * 50},${120 + i * 40},${1 - q})`; ctx.lineWidth = 14 * (1 - q) + 2; ctx.beginPath(); ctx.arc(G.fx, G.fy, G.fr + 900 * eo(q), 0, 7); ctx.stroke(); ctx.restore(); }
      ctx.save(); ctx.translate(G.fx - G.fr * 1.5 - 300, G.fy - 20); ctx.rotate(-0.04); const s = l < 0.12 ? 2 - l / 0.12 : 1; ctx.scale(s, s); ctx.globalAlpha = Math.floor(l * 10) % 2 && l < 0.6 ? 0.6 : 1;
      ctx.fillStyle = HUD_R; ctx.fillRect(-190, -42, 380, 84); ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.strokeRect(-190, -42, 380, 84); hudText(ctx, 'LOCK ON', 0, 3, 58, '#fff', 'center'); ctx.restore(); }
  }
  // 上方狀態列
  const st = t < SEEK ? 'SCANNING' : t < LOCK ? 'TARGET FOUND' : 'LOCKED';
  hudText(ctx, st + (t < LOCK && Math.floor(t * 4) % 2 ? ' ...' : ''), 90, 84, 44, t < LOCK ? HUD_C : HUD_R, 'left', app);
  ctx.save(); ctx.globalAlpha *= app; ctx.fillStyle = HUD_C; ctx.fillRect(90, 120, 520 * Math.min(1, t / LOCK), 6); ctx.restore();
  if (t >= LOCK && t < LOCK + 0.5) { const l = t - LOCK; ctx.save(); ctx.globalAlpha = 0.35 * (1 - l / 0.5) * (Math.floor(l * 16) % 2); ctx.fillStyle = HUD_R; ctx.fillRect(0, 0, W, H); ctx.restore(); }
  // 資料面板（左）：一行一行打出來
  if (t >= DATA) {
    const l = t - DATA, px = 110, py = 300, pw = 820, ph = 500, op = eo5(lin(l, 0, 0.25));
    ctx.save(); ctx.translate(px, py); ctx.scale(1, op);
    ctx.fillStyle = 'rgba(4,20,34,0.85)'; ctx.fillRect(0, 0, pw, ph); ctx.strokeStyle = HUD_C; ctx.lineWidth = 2; ctx.strokeRect(0, 0, pw, ph);
    ctx.fillStyle = HUD_R; ctx.fillRect(0, 0, 12, ph); ctx.restore();
    const rows = [['GIFT FROM', P.name], ['SUBS', '×' + CFG.n], ['STATUS', 'MAX HAPPY']];
    rows.forEach((r, i) => { const k = l - 0.35 - i * 0.12; if (k < 0) return; const n = Math.ceil(r[1].length * Math.min(1, k / 0.2));
      hudText(ctx, r[0], px + 50, py + 260 + i * 72, 30, HUD_C); hudText(ctx, r[1].slice(0, n), px + 330, py + 260 + i * 72, 42, '#ffffff'); });
    const tk = lin(l, 0.2, 0.4); if (tk > 0) { const ss = tk < 1 ? 1.7 - 0.7 * eback(tk, 1.6) : 1; ctx.save(); ctx.translate(px + pw / 2, py + 110); ctx.scale(ss, ss); smallTitle(ctx, t, CFG.title, 0, 0, 124, pal, 'center'); ctx.restore(); }
  }
  ctx.restore();
}
function eio2(u) { return u * u * (3 - 2 * u); }
VARS.g10[2] = { name: '鎖定掃描', fn: vScan, dur: 5.0 };

// ---------------- 大量 1：幸運大轉盤 ----------------
let WHEEL_DISC = null, WHEEL_PTR = null, WHEEL_STAND = null;
const WHEEL_GEO = { hubY: 0.123, bulbR: 0.465, nB: 32, seg: 8, winA: -67.5 };   // 底座軸心高度、燈泡半徑（盤寬比例）、金色格中心角（圖上角度）
const _lvaBase3 = window.loadVarAssets;
window.loadVarAssets = async function () {
  await _lvaBase3();
  const L2 = async (k, f) => { const im = await load(window[k] || ('../assets/' + f)); return im ? trimmed(im) : null; };
  WHEEL_DISC = await L2('DEF_WHEEL_DISC', 'wheel_disc.png'); WHEEL_PTR = await L2('DEF_WHEEL_PTR', 'wheel_pointer.png'); WHEEL_STAND = await L2('DEF_WHEEL_STAND', 'wheel_stand.png');
};
const WH_T = { in: 0.45, slow: 2.5, hold: 2.95, stop: 3.25 };
function wheelAngle(t) {   // 度數；最後一段先停在金色格前一格，撐住，再爬過界線
  const fin = -90 - WHEEL_GEO.winA, pre = fin - 28 + 360 * 7;
  if (t < WH_T.in) return 0;
  if (t < WH_T.slow) { const u = lin(t, WH_T.in, WH_T.slow); return pre * (1 - Math.pow(1 - u, 3)); }
  if (t < WH_T.hold) return pre + Math.sin((t - WH_T.slow) * 30) * 0.6;
  const u = lin(t, WH_T.hold, WH_T.stop); return pre + 28 * (u < 1 ? u * u * (3 - 2 * u) : 1) + 360 * 0 - (pre + 28 - fin - 360 * 7) * 0;
}
function vRoulette(ctx, t) {
  if (!WHEEL_DISC) return;
  const D = CFG.dur, out = ei(lin(t, D - 0.5, D - 0.05)), app = eo(lin(t, 0, 0.3)), pal = PAL[CFG.pal], STOP = WH_T.stop, won = t >= STOP;
  ctx.save(); ctx.globalAlpha = app * (1 - out); palBG(ctx, t, PAL.red, 960, 540); ctx.fillStyle = `rgba(30,0,8,${won ? 0.15 : 0.4})`; ctx.fillRect(0, 0, W, H); ctx.restore();
  if (won) { ctx.save(); ctx.globalAlpha = (1 - out) * eo(lin(t, STOP, STOP + 0.3)); ctx.globalCompositeOperation = 'lighter'; godRays(ctx, 960 - 330 * eo5(lin(t, STOP + 0.15, STOP + 0.6)), 610, 14, 'rgba(255,230,150,0.22)', t * 0.4, 1800, 0.45, 16); ctx.restore(); }
  const ent = eback(lin(t, 0.05, 0.5), 1.5), mv = eo5(lin(t, STOP + 0.15, STOP + 0.6)), dia = 640, wx = 960 - 330 * mv - out * 900, wy = 540 + 70 * mv + (1 - ent) * 900;
  const stH = dia * 0.93, stW = WHEEL_STAND.width * stH / WHEEL_STAND.height;
  const pk = won ? Math.exp(-(t - STOP) * 8) : 0;
  ctx.save(); ctx.globalAlpha = 1 - out; ctx.translate((R(Math.floor(t * 60), 1) - 0.5) * pk * 14, (R(Math.floor(t * 60), 2) - 0.5) * pk * 14);
  ctx.drawImage(WHEEL_STAND, wx - stW / 2, wy - stH * WHEEL_GEO.hubY, stW, stH);
  // 盤面（高速時畫殘影）
  const ang = wheelAngle(t), om = Math.abs(wheelAngle(t) - wheelAngle(t - 1 / 60)) * 60;
  const ghosts = om > 200 ? 4 : 0;
  for (let g = ghosts; g >= 0; g--) { ctx.save(); ctx.globalAlpha *= g ? 0.22 : 1; ctx.translate(wx, wy); ctx.rotate((ang - g * om / 60 / (ghosts + 1)) * Math.PI / 180); ctx.drawImage(WHEEL_DISC, -dia / 2, -dia / 2, dia, dia); ctx.restore(); }
  // 外圈燈泡：跑燈，越慢越亮；中獎後全部交替閃
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < WHEEL_GEO.nB; i++) {
    const a = (i / WHEEL_GEO.nB) * Math.PI * 2 + ang * Math.PI / 180 - Math.PI / 2, bx = wx + Math.cos(a) * dia * WHEEL_GEO.bulbR, by = wy + Math.sin(a) * dia * WHEEL_GEO.bulbR;
    const on = won ? ((Math.floor((t - STOP) * 10) + i) % 2 ? 1 : 0.3) : (Math.floor(t * 18) - i) % 4 === 0 ? 0.9 : 0;
    if (!on) continue; const g = ctx.createRadialGradient(bx, by, 0, bx, by, 22); g.addColorStop(0, `rgba(255,250,210,${on})`); g.addColorStop(1, 'rgba(255,190,80,0)'); ctx.fillStyle = g; ctx.fillRect(bx - 22, by - 22, 44, 44);
  }
  ctx.restore();
  // 中獎格閃白
  if (won) { const l = t - STOP, a = (Math.floor(l * 8) % 2 ? 0.55 : 0.2) * (1 - lin(l, 1.2, 1.8));
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = `rgba(255,250,220,${a})`; ctx.beginPath(); ctx.moveTo(wx, wy); ctx.arc(wx, wy, dia * 0.43, -Math.PI / 2 - Math.PI / 8, -Math.PI / 2 + Math.PI / 8); ctx.fill(); ctx.restore(); }
  // 指針：每過一格被撥一下
  const f = (((ang + 90 + WHEEL_GEO.winA) % 45) + 45) % 45 / 45, flap = om > 900 ? Math.sin(t * 90) * 0.15 : -0.45 * Math.max(0, 1 - f * 5);
  const pw = 92, ph = WHEEL_PTR.height * pw / WHEEL_PTR.width;
  ctx.save(); ctx.translate(wx, wy - dia / 2 - ph * 0.35); ctx.rotate(flap); ctx.drawImage(WHEEL_PTR, -pw / 2, -ph * 0.3, pw, ph); ctx.restore();
  // 軸心上的份數
  if (won) { const k = lin(t, STOP + 0.15, STOP + 0.4); if (k > 0) { const s = k < 1 ? 2 - eback(k, 1.6) : 1; ctx.save(); ctx.translate(wx, wy); ctx.scale(s, s); ctx.beginPath(); ctx.arc(0, 0, 112, 0, 7); ctx.fillStyle = '#c8102e'; ctx.fill(); ctx.lineWidth = 8; ctx.strokeStyle = '#ffd34a'; ctx.stroke(); smallTitle(ctx, t, '×' + CFG.n, 0, 4, 92, PAL.gold, 'center'); ctx.restore(); } }
  ctx.restore();
  // 撐住的那一刻：CHANCE 閃字
  if (t > WH_T.slow + 0.05 && t < WH_T.stop) { ctx.save(); ctx.globalAlpha = Math.floor(t * 8) % 2 ? 1 : 0.5; ctx.translate(960, 1010); smallTitle(ctx, t, 'CHANCE!', 0, 0, 80, PAL.gold, 'center'); ctx.restore(); }
  if (won) {
    const l = t - STOP;
    coinFountain(ctx, t, STOP, STOP + 1.4, 40);
    const gk = lin(l, 0.2, 0.55); if (gk > 0 && GIRL) { ctx.save(); ctx.globalAlpha = 1 - out; const gx = 1520 + (1 - eback(gk, 1.6)) * 700 + out * 700; neonOutline(ctx, GIRL_SIL, gx, 650, 860, t, 0.04); drawImg(ctx, GIRL, gx, 650, 860, 0.04); ctx.restore(); }
    const tk = lin(l, 0.35, 0.55); if (tk > 0) { const ss = tk < 1 ? 1.8 - 0.8 * eback(tk, 1.6) : 1; ctx.save(); ctx.globalAlpha = 1 - out; ctx.translate(900, 110); ctx.rotate(-0.03); ctx.scale(ss, ss); smallTitle(ctx, t, CFG.title, 0, 0, 120, pal, 'center'); ctx.restore(); }
    const nk = eo(lin(l, 0.55, 0.75)); if (nk > 0) { ctx.save(); ctx.globalAlpha = (1 - out) * nk; ctx.font = "900 48px 'Noto Sans TC'"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#2a0008'; ctx.lineWidth = 12; ctx.strokeText(nameLine(), 900, 210); ctx.fillStyle = '#fff'; ctx.fillText(nameLine(), 900, 210); ctx.restore(); }
    flash(ctx, (1 - lin(t, STOP, STOP + 0.12)) * 0.5, '#fff3c0');
  }
}
VARS.g10[1] = { name: '幸運大轉盤', fn: vRoulette, dur: 5.3 };

// ---------------- 大量 4：號外 ----------------
let NEWS_PAPER = null;
const NEWS_GEO = { banner: [0.041, 0.04, 0.776, 0.151], stamp: [0.875, 0.1, 0.084], photo: [0.218, 0.187, 0.781, 0.556], band: 0.585 };   // 版面位置（報紙寬高比例）
const _lvaBase4 = window.loadVarAssets;
window.loadVarAssets = async function () { await _lvaBase4(); const im = await load(window.DEF_NEWS_PAPER || '../assets/news_paper.png'); NEWS_PAPER = im ? trimmed(im) : null; };
function drawPaper(ctx, PW, PH, t, l) {   // 以報紙中心為原點；l = 落地後經過秒數（<0 表示還沒落地，只畫空報紙）
  const G = NEWS_GEO, X = (u) => -PW / 2 + u * PW, Y = (v) => -PH / 2 + v * PH;
  ctx.drawImage(NEWS_PAPER, -PW / 2, -PH / 2, PW, PH);
  const [px0, py0, px1, py1] = G.photo, rx = X(px0), ry = Y(py0), rw = (px1 - px0) * PW, rh = (py1 - py0) * PH;
  ctx.save(); ctx.beginPath(); ctx.rect(rx, ry, rw, rh); ctx.clip(); ctx.fillStyle = '#f6efe2'; ctx.fillRect(rx, ry, rw, rh);
  if (l >= 0.05 && GIRL) { const gh = rh * 2.3, gw = GIRL.width * gh / GIRL.height; ctx.drawImage(GIRL, rx + rw / 2 - FACE.x * gw, ry + rh * 0.4 - FACE.y * gh, gw, gh);
    if (l < 0.25) { ctx.fillStyle = `rgba(255,255,255,${1 - l / 0.25})`; ctx.fillRect(rx, ry, rw, rh); } }
  ctx.restore(); ctx.strokeStyle = '#2a2420'; ctx.lineWidth = Math.max(3, PW * 0.006); ctx.strokeRect(rx, ry, rw, rh);
  if (l < 0) return;
  // 標題橫帶：黑底白字砸進來
  const [bx0, by0, bx1, by1] = G.banner, hk = lin(l, 0.15, 0.3);
  if (hk > 0) { ctx.save(); ctx.fillStyle = '#1a1414'; ctx.fillRect(X(bx0), Y(by0), (bx1 - bx0) * PW, (by1 - by0) * PH);
    const fs = (by1 - by0) * PH * 0.7, s = hk < 1 ? 1.6 - 0.6 * eback(hk, 1.5) : 1; ctx.translate(X((bx0 + bx1) / 2), Y((by0 + by1) / 2)); ctx.scale(s, s);
    ctx.font = `${fs}px 'Dela Gothic One', 'Noto Sans TC'`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff';
    const tw = ctx.measureText(CFG.title).width, sc = Math.min(1, (bx1 - bx0) * PW * 0.92 / tw); ctx.scale(sc, sc); ctx.fillText(CFG.title, 0, fs * 0.05); ctx.restore(); }
  // 紅色印章「號外」
  const sk = lin(l, 0.35, 0.47);
  if (sk > 0) { const [sx, sy, sr] = G.stamp, s = sk < 1 ? 2.4 - 1.4 * sk : 1; ctx.save(); ctx.translate(X(sx), Y(sy)); ctx.rotate(-0.18); ctx.scale(s, s); ctx.globalAlpha = Math.min(1, sk * 2);
    ctx.fillStyle = '#d0142c'; ctx.beginPath(); ctx.arc(0, 0, sr * PW * 0.92, 0, 7); ctx.fill();
    ctx.font = `900 ${sr * PW * 0.62}px 'Noto Sans TC'`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff6e8'; ctx.fillText(LX('ex1'), 0, -sr * PW * 0.33, sr * PW * 1.5); ctx.fillText(LX('ex2'), 0, sr * PW * 0.36, sr * PW * 1.5); ctx.restore(); }
  // 紅色副標帶：名字與份數
  const nk = eo(lin(l, 0.55, 0.8));
  if (nk > 0) { const by = Y(G.band), bh = PH * 0.06; ctx.save(); ctx.fillStyle = '#c8102e'; ctx.fillRect(X(0.03), by - bh / 2, PW * 0.94 * nk, bh);
    ctx.beginPath(); ctx.rect(X(0.03), by - bh / 2, PW * 0.94 * nk, bh); ctx.clip();
    ctx.font = `900 ${bh * 0.56}px 'Noto Sans TC'`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.fillText(nameLine(), 0, by + 2); ctx.restore(); }
}
let _newsSmall = null;
function newsSmall() {   // 背景小報紙：照片框先塗滿，避免露出透明洞
  if (_newsSmall) return _newsSmall; const w = 300, h = Math.round(w * NEWS_PAPER.height / NEWS_PAPER.width), c = mk(w, h), x = c.getContext('2d'), [a, b, cc, d] = NEWS_GEO.photo;
  x.fillStyle = '#e9e0cf'; x.fillRect(a * w, b * h, (cc - a) * w, (d - b) * h); x.drawImage(NEWS_PAPER, 0, 0, w, h); _newsSmall = c; return c;
}
function vExtra(ctx, t) {
  if (!NEWS_PAPER) return;
  const D = CFG.dur, out = ei(lin(t, D - 0.5, D - 0.05)), app = eo(lin(t, 0, 0.25)), pal = PAL[CFG.pal], LAND = 1.25, MOVE = 2.7;
  ctx.save(); ctx.globalAlpha = app * (1 - out); palBG(ctx, t, PAL.red, 960, 540); ctx.fillStyle = 'rgba(20,4,8,0.35)'; ctx.fillRect(0, 0, W, H);
  if (t > LAND) halftone(ctx, 0, 0, W, H, 'rgba(255,220,200,0.12)', t);
  ctx.restore();
  // 背景飛過的小報紙
  if (t > LAND) for (let i = 0; i < 12; i++) { const st = LAND + R(i, 1) * 1.6, q = (t - st) / 1.6; if (q < 0 || q > 1) continue;
    const ph = 150 + R(i, 2) * 120, pw = ph * NEWS_PAPER.width / NEWS_PAPER.height, x = -200 + (W + 400) * q * (0.7 + R(i, 3) * 0.6), y = 120 + R(i, 4) * 840 - Math.sin(q * 3) * 80;
    ctx.save(); ctx.globalAlpha = (1 - out) * 0.9; ctx.translate(R(i, 5) > 0.5 ? x : W - x, y); ctx.rotate(q * (R(i, 6) - 0.5) * 9); ctx.drawImage(newsSmall(), -pw / 2, -ph / 2, pw, ph); ctx.restore(); }
  // 主報紙：旋轉飛進來→落地→往左推、微傾
  const PH = 980, PW = PH * NEWS_PAPER.width / NEWS_PAPER.height, k = eo(lin(t, 0.15, LAND)), mv = eo5(lin(t, MOVE, MOVE + 0.45));
  const sc = (0.04 + 0.96 * k) * (1 - 0.12 * mv), rot = (1 - k) * Math.PI * 7 - 0.07 * mv, x = 960 - 420 * mv - out * 1300, y = 540 + 10 * mv;
  const pk = t >= LAND ? Math.exp(-(t - LAND) * 10) : 0;
  ctx.save(); ctx.globalAlpha = 1 - out; ctx.translate(x + (R(Math.floor(t * 60), 3) - 0.5) * pk * 24, y + (R(Math.floor(t * 60), 4) - 0.5) * pk * 24); ctx.rotate(rot); ctx.scale(sc, sc);
  ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 40; ctx.shadowOffsetY = 18; ctx.fillStyle = '#000'; ctx.fillRect(-PW / 2 + 6, -PH / 2 + 6, PW - 12, PH - 12); ctx.shadowColor = 'transparent';
  drawPaper(ctx, PW, PH, t, t >= LAND ? t - LAND : -1);
  ctx.restore();
  if (t >= LAND) flash(ctx, (1 - lin(t, LAND, LAND + 0.12)) * 0.5, '#fff');
  if (t >= LAND && t < LAND + 0.5) { ctx.save(); ctx.globalAlpha = 1 - (t - LAND) / 0.5; speedLines(ctx, 960, 540, 60, 560, 'rgba(255,255,255,0.8)', 7, 0, 1); ctx.restore(); }
  // 落地後：右側大字
  const l = t - MOVE;
  if (l > 0) {
    const gk = lin(l, 0.2, 0.5); if (gk > 0 && GIRL) { ctx.save(); ctx.globalAlpha = 1 - out; const gx = 1450 + (1 - eback(gk, 1.6)) * 600 + out * 700; neonOutline(ctx, GIRL_SIL, gx, 640, 860, t, -0.04); drawImg(ctx, GIRL, gx, 640, 860, -0.04); ctx.restore(); }
    const tk = lin(l, 0.4, 0.6); if (tk > 0) { const ss = tk < 1 ? 1.8 - 0.8 * eback(tk, 1.6) : 1; ctx.save(); ctx.globalAlpha = 1 - out; ctx.translate(1450, 110); ctx.rotate(-0.05); ctx.scale(ss, ss); smallTitle(ctx, t, '號外! 號外!', 0, 0, 84, PAL.gold, 'center'); ctx.restore(); }
  }
}
VARS.g10[4] = { name: '號外', fn: vExtra, dur: 5.2 };

// ---------------- 大量 3：VS 對決 ----------------
function bolt(ctx, x0, y0, x1, y1, seed, w, col) {   // 鋸齒閃電
  ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineJoin = 'miter'; ctx.shadowColor = col; ctx.shadowBlur = 20; ctx.beginPath(); ctx.moveTo(x0, y0);
  for (let i = 1; i < 8; i++) { const u = i / 8; ctx.lineTo(x0 + (x1 - x0) * u + (R(seed, i) - 0.5) * 70, y0 + (y1 - y0) * u + (R(seed, i + 9) - 0.5) * 70); }
  ctx.lineTo(x1, y1); ctx.stroke(); ctx.restore();
}
function vVersus(ctx, t) {
  const D = CFG.dur, out = ei(lin(t, D - 0.5, D - 0.05)), pal = PAL[CFG.pal];
  const IN = 0.15, VS = 0.6, CLASH = 0.95, PUSH = 2.35, WIN = 2.6;
  const ink = eo5(lin(t, IN, IN + 0.35));
  // 分界線位置：對峙時左右推擠，最後藍方一口氣推過去
  let cx = 960 + Math.sin(Math.max(0, t - CLASH) * 9) * 40 * lin(t, CLASH, PUSH) + Math.sin(Math.max(0, t - CLASH) * 23) * 12 * lin(t, CLASH, PUSH);
  if (t > PUSH) cx += (W + 700 - cx) * ei(lin(t, PUSH, WIN));
  const won = t >= WIN, edge = (y) => cx + (y - 540) * 0.32;
  ctx.save(); ctx.globalAlpha = 1 - out;
  if (!won) {
    // 右（紅）
    ctx.save(); ctx.globalAlpha *= ink; const gr = ctx.createLinearGradient(W, 0, 960, H); gr.addColorStop(0, '#ff3a4a'); gr.addColorStop(1, '#4a0010'); ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
    speedLines(ctx, 1500, 540, 40, 380, 'rgba(255,220,220,0.25)', Math.floor(t * 20), 0, 1); ctx.restore();
    if (GIRL) { const gx = 1440 + (1 - ink) * 900 + Math.max(0, cx - 960) * 0.4; ctx.save(); ctx.globalAlpha *= ink; neonOutline(ctx, GIRL_SIL, gx, 600, 900, t, -0.06); drawImg(ctx, GIRL, gx, 600, 900, -0.06); ctx.restore(); }
    // 左（藍）：用分界線裁切
    ctx.save(); ctx.beginPath(); ctx.moveTo(-10, -10); ctx.lineTo(edge(-10), -10); ctx.lineTo(edge(H + 10), H + 10); ctx.lineTo(-10, H + 10); ctx.closePath(); ctx.clip();
    ctx.globalAlpha *= ink; const gl = ctx.createLinearGradient(0, 0, 960, H); gl.addColorStop(0, '#3a8aff'); gl.addColorStop(1, '#0a1450'); ctx.fillStyle = gl; ctx.fillRect(0, 0, W, H);
    speedLines(ctx, 420, 540, 40, 380, 'rgba(210,230,255,0.25)', Math.floor(t * 20) + 50, 0, 1);
    const mx = 470 - (1 - ink) * 900 + Math.min(0, cx - 960) * 0.4 + (t > PUSH ? (cx - 960) * 0.5 : 0);
    if (MASCOT) drawImg(ctx, MASCOT, mx, 600, 640, 0.08);
    ctx.restore();
    // 分界線：白色粗線＋火花
    ctx.save(); ctx.globalAlpha *= ink; ctx.strokeStyle = '#fff'; ctx.lineWidth = 14; ctx.shadowColor = '#fff'; ctx.shadowBlur = 30; ctx.beginPath(); ctx.moveTo(edge(-20), -20); ctx.lineTo(edge(H + 20), H + 20); ctx.stroke(); ctx.restore();
    if (t > CLASH) for (let i = 0; i < 4; i++) { const y = 120 + ((t * 700 + i * 260) % 840); sparkBurst(ctx, edge(y), y, (t * 3 + i * 0.25) % 0.6, 8, 1.2, i % 2 ? '#bfe0ff' : '#ffd0c8'); }
    // 名牌
    const pk = eo5(lin(t, IN + 0.2, IN + 0.5));
    if (pk > 0) { ctx.save(); ctx.translate(-600 * (1 - pk), 0); ctx.fillStyle = 'rgba(5,10,40,0.85)'; ctx.beginPath(); ctx.moveTo(60, 860); ctx.lineTo(720, 860); ctx.lineTo(680, 960); ctx.lineTo(20, 960); ctx.fill();
      hudText(ctx, 'GIFTER', 90, 840, 26, '#8fc4ff'); ctx.font = "900 54px 'Noto Sans TC'"; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.fillText(P.name, 80, 912); ctx.restore(); }
    // 集氣條：份數一路數上去
    if (t > CLASH) { const g = lin(t, CLASH, PUSH), n = Math.max(1, Math.round(CFG.n * eo(g)));
      ctx.save(); ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(80, 70, 700, 40); const bar = ctx.createLinearGradient(80, 0, 780, 0); bar.addColorStop(0, '#5fd0ff'); bar.addColorStop(1, '#ffffff'); ctx.fillStyle = bar; ctx.fillRect(84, 74, 692 * eo(g), 32);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.strokeRect(80, 70, 700, 40); ctx.restore();
      hudText(ctx, 'GIFT POWER', 84, 140, 26, '#bfe0ff'); smallTitle(ctx, t, '×' + n, 820, 92, 70, PAL.sky, 'left'); }
    // VS 大字
    const vk = lin(t, VS, VS + 0.18);
    if (vk > 0) { const s = vk < 1 ? 3.2 - 2.2 * eo(vk) : 1 + Math.sin(t * 30) * 0.02 * lin(t, CLASH, PUSH); ctx.save(); ctx.translate(edge(470), 470); ctx.rotate(-0.12); ctx.scale(s, s);
      smallTitle(ctx, t, 'VS', 0, 0, 260, PAL.gold, 'center'); ctx.restore();
      if (t < VS + 0.5) for (let i = 0; i < 4; i++) bolt(ctx, edge(470), 470, edge(470) + Math.cos(i * 1.7 + 0.4) * 520, 470 + Math.sin(i * 1.7 + 0.4) * 380, i + Math.floor(t * 30), 6, '#fff6c0');
      if (t >= VS) flash(ctx, (1 - lin(t, VS, VS + 0.12)) * 0.45, '#fff'); }
  } else {
    // 勝負揭曉：金色背景，大勝利
    const l = t - WIN;
    palBG(ctx, t, PAL.gold, 960, 520); ctx.save(); ctx.globalCompositeOperation = 'lighter'; godRays(ctx, 960, 520, 14, 'rgba(255,240,180,0.2)', t * 0.4, 1800, 0.45, 16); ctx.restore();
    confetti(ctx, t, WIN, 70, ['#ffd24a', '#ff5a6a', '#5fb8ff', '#ffffff'], 21);
    const gk = lin(l, 0.1, 0.4); if (GIRL && gk > 0) { const s = eback(gk, 1.6); ctx.save(); ctx.translate(820, 620); ctx.scale(s, s); neonOutline(ctx, GIRL_SIL, 0, 0, 900, t, 0.03); drawImg(ctx, GIRL, 0, 0, 900, 0.03); ctx.restore(); }
    const mk2 = lin(l, 0.25, 0.5); if (MASCOT && mk2 > 0) drawImg(ctx, MASCOT, 300, 760 + (1 - eback(mk2, 1.6)) * 500, 440, -0.1);
    const wk = lin(l, 0.05, 0.22); if (wk > 0) { const s = wk < 1 ? 2.6 - 1.6 * eo(wk) : 1; ctx.save(); ctx.translate(1430, 300); ctx.rotate(-0.08); ctx.scale(s, s); smallTitle(ctx, t, '大勝利!', 0, 0, 150, PAL.red, 'center'); ctx.restore(); }
    const tk = lin(l, 0.45, 0.65); if (tk > 0) { const ss = tk < 1 ? 1.8 - 0.8 * eback(tk, 1.6) : 1; ctx.save(); ctx.translate(1430, 560); ctx.rotate(-0.05); ctx.scale(ss, ss); smallTitle(ctx, t, CFG.title, 0, 0, 110, pal, 'center'); ctx.restore(); }
    const nk = eo(lin(l, 0.65, 0.85)); if (nk > 0) { ctx.save(); ctx.globalAlpha *= nk; ctx.font = "900 48px 'Noto Sans TC'"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#3a1400'; ctx.lineWidth = 12; ctx.strokeText(nameLine(), 1430, 670); ctx.fillStyle = '#fff'; ctx.fillText(nameLine(), 1430, 670); ctx.restore(); }
    flash(ctx, (1 - lin(t, WIN, WIN + 0.15)) * 0.7, '#fff');
  }
  ctx.restore();
}
VARS.g10[3] = { name: 'VS 對決', fn: vVersus, dur: 5.2 };

// ======================= 第四批：贈訂特大（g25） =======================
let CHEST_BODY = null, CHEST_LID = null, ROCKET = null;
const CHEST_GEO = { lidDY: 0.43 };   // 蓋子蓋上時，蓋子底緣在箱身頂端往下多少（箱身高比例）
const _lvaBase5 = window.loadVarAssets;
window.loadVarAssets = async function () {
  await _lvaBase5();
  const L2 = async (k, f) => { const im = await load(window[k] || ('../assets/' + f)); return im ? trimmed(im) : null; };
  CHEST_BODY = await L2('DEF_CHEST_BODY', 'chest_body.png'); CHEST_LID = await L2('DEF_CHEST_LID', 'chest_lid.png'); ROCKET = await L2('DEF_ROCKET', 'rocket.png');
};
function bigCount(ctx, t, x, y, size, k) {   // 「×N」大字，k = 進場進度
  if (k <= 0) return; const s = k < 1 ? 2.2 - 1.2 * eback(k, 1.6) : 1 + Math.sin(t * 6) * 0.015;
  ctx.save(); ctx.translate(x, y); ctx.rotate(-0.06); ctx.scale(s, s); smallTitle(ctx, t, '×' + CFG.n, 0, 0, size, PAL.gold, 'center'); ctx.restore();
}
function nameAt(ctx, x, y, a, size = 48, stroke = '#3a1400') {
  if (a <= 0) return; ctx.save(); ctx.globalAlpha *= a; ctx.font = `900 ${size}px 'Noto Sans TC'`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  ctx.strokeStyle = stroke; ctx.lineWidth = size * 0.25; ctx.strokeText(nameLine(), x, y); ctx.fillStyle = '#fff'; ctx.fillText(nameLine(), x, y); ctx.restore();
}

// ---------------- 特大 1：寶箱 ----------------
const CH_T = { drop: 0.2, land: 0.55, r1: 1.0, r2: 1.55, r3: 2.0, open: 2.45 };
function vChest(ctx, t) {
  if (!CHEST_BODY) return;
  const D = CFG.dur, T = CH_T, out = ei(lin(t, D - 0.5, D - 0.05)), app = eo(lin(t, 0, 0.3)), opened = t >= T.open;
  ctx.save(); ctx.globalAlpha = app * (1 - out); palBG(ctx, t, PAL.gold, 960, 620); ctx.fillStyle = `rgba(40,16,0,${opened ? 0.1 : 0.45})`; ctx.fillRect(0, 0, W, H); ctx.restore();
  const bw = 560, sc = bw / CHEST_BODY.width, bh = CHEST_BODY.height * sc, lw = CHEST_LID.width * sc, lh = CHEST_LID.height * sc, cx = 960, base = 1010;
  // 落下＋三次搖晃（一次比一次大），每次蓋縫漏光
  let y = base, jx = 0, rot = 0, lift = 0, leak = 0;
  if (t < T.land) { const u = lin(t, T.drop, T.land); y = -200 + (base + 200) * u * u; }
  const sq = t >= T.land ? Math.exp(-(t - T.land) * 12) * Math.sin((t - T.land) * 40) : 0;
  [[T.r1, 0.5], [T.r2, 0.75], [T.r3, 1]].forEach(([rt, p]) => { const l = t - rt; if (l > 0 && l < 0.35) { const k = Math.sin(l / 0.35 * Math.PI); y -= 40 * p * k; jx += Math.sin(l * 70) * 10 * p; rot += Math.sin(l * 50) * 0.05 * p; lift += 26 * p * k; } if (l > 0) leak = Math.max(leak, p * Math.exp(-l * 1.5)); });
  if (t > T.r3) leak = Math.max(leak, lin(t, T.r3 + 0.2, T.open));
  const pk = t >= T.land && t < T.land + 0.3 ? 1 - (t - T.land) / 0.3 : opened ? Math.exp(-(t - T.open) * 7) : 0;
  ctx.save(); ctx.globalAlpha = 1 - out; ctx.translate((R(Math.floor(t * 60), 1) - 0.5) * pk * 20, (R(Math.floor(t * 60), 2) - 0.5) * pk * 20);
  // 開箱：光柱、角色從箱子裡升起（箱身前緣蓋住下半）
  if (opened) { const l = t - T.open;
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.filter = 'blur(20px)'; const gp = ctx.createLinearGradient(0, base - bh, 0, -100); gp.addColorStop(0, `rgba(255,245,200,${0.95 * Math.min(1, l * 4)})`); gp.addColorStop(1, 'rgba(255,220,120,0)');
    ctx.fillStyle = gp; ctx.beginPath(); ctx.moveTo(cx - bw * 0.4, base - bh * 0.6); ctx.lineTo(cx + bw * 0.4, base - bh * 0.6); ctx.lineTo(cx + bw * 0.9, -100); ctx.lineTo(cx - bw * 0.9, -100); ctx.fill(); ctx.restore();
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; godRays(ctx, cx, base - bh * 0.6, 16, `rgba(255,240,180,${0.25 * Math.min(1, l * 3)})`, l * 0.5, 1800, 0.4, 16); ctx.restore();
    coinFountain(ctx, t, T.open, T.open + 2.0, 110);   // 金幣在角色後面噴
    const gk = eo(lin(l, 0.15, 0.85)); if (GIRL && gk > 0) { const gh = 820, gy = base - bh * 0.4 + gh / 2 - (gh * 0.95) * gk; ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, base - bh * 0.55); ctx.clip(); neonOutline(ctx, GIRL_SIL, cx, gy, gh, t, 0); drawImg(ctx, GIRL, cx, gy, gh, 0); ctx.restore(); }
  }
  ctx.save(); ctx.translate(cx + jx, y); ctx.rotate(rot); ctx.scale(1 + sq * 0.06, 1 - sq * 0.06);
  if (leak > 0 && !opened) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.filter = 'blur(10px)'; ctx.fillStyle = `rgba(255,240,170,${leak})`; ctx.fillRect(-bw * 0.46, -bh + bh * CHEST_GEO.lidDY - 14 - lift, bw * 0.92, 18 + lift); ctx.restore();
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.filter = 'blur(12px)'; for (let i = 0; i < 8; i++) { const a = -Math.PI / 2 + (i - 3.5) * 0.18; ctx.strokeStyle = `rgba(255,240,180,${0.4 * leak})`; ctx.lineWidth = 26; ctx.beginPath(); ctx.moveTo(0, -bh + bh * CHEST_GEO.lidDY - lift); ctx.lineTo(Math.cos(a) * 900 * leak, -bh + Math.sin(a) * 900 * leak); ctx.stroke(); } ctx.restore(); }
  ctx.drawImage(CHEST_BODY, -bw / 2, -bh, bw, bh);
  if (!opened) ctx.drawImage(CHEST_LID, -lw / 2, -bh + bh * CHEST_GEO.lidDY - lh - lift, lw, lh);
  ctx.restore();
  if (opened) { const l = t - T.open, ly = y - bh + bh * CHEST_GEO.lidDY - lh / 2 - 2600 * l + 2400 * l * l; if (ly > -400) { ctx.save(); ctx.translate(cx + l * 700, ly); ctx.rotate(l * 9); ctx.drawImage(CHEST_LID, -lw / 2, -lh / 2, lw, lh); ctx.restore(); } }
  ctx.restore();
  if (t >= T.land && t < T.land + 0.6) for (const sx of [-1, 1]) for (let i = 0; i < 4; i++) { const l = (t - T.land) / 0.6; ctx.save(); ctx.globalAlpha = 0.5 * (1 - l); ctx.fillStyle = '#fff3d8'; ctx.beginPath(); ctx.arc(cx + sx * (bw * 0.45 + l * 220 + i * 30), base - 10 - i * 12 - l * 30, 22 + l * 40 - i * 4, 0, 7); ctx.fill(); ctx.restore(); }
  if (opened) {
    const l = t - T.open;
    confetti(ctx, t, T.open + 0.1, 80, ['#ffd24a', '#ff5a6a', '#ffffff', '#ffb000'], 31);
    const tk = lin(l, 0.6, 0.8); if (tk > 0) { const s = tk < 1 ? 1.8 - 0.8 * eback(tk, 1.6) : 1; ctx.save(); ctx.globalAlpha = 1 - out; ctx.translate(420, 330); ctx.rotate(-0.07); ctx.scale(s, s); smallTitle(ctx, t, CFG.title, 0, 0, 120, PAL.gold, 'center'); ctx.restore(); }
    ctx.save(); ctx.globalAlpha = 1 - out; bigCount(ctx, t, 1500, 380, 220, lin(l, 0.75, 0.95)); ctx.restore();
    nameAt(ctx, 420, 450, eo(lin(l, 0.85, 1.05)) * (1 - out));
    flash(ctx, (1 - lin(t, T.open, T.open + 0.15)) * 0.7, '#fff6d0');
  }
}

// ---------------- 特大 2：火箭 ----------------
const RK_T = { ign: 0.35, lift: 1.25, space: 2.2, loop0: 2.45, loop1: 3.55, exit: 3.85 };
const RK_LOOP = { cx: 960, cy: 470, r: 330 };
function rocketPos(t) {   // 回傳 [x, y, 角度]（畫面座標，已含鏡頭）
  const T = RK_T, L = RK_LOOP;
  if (t < T.lift) return [960, 820, 0];
  if (t < T.space) { const u = lin(t, T.lift, T.space); return [960, 820 - 1300 * u * u, 0]; }   // 衝出畫面（鏡頭追上）
  if (t < T.loop0) { const u = eo(lin(t, T.space, T.loop0)); return [960 - L.r * u * 0.0, 1300 - (1300 - (L.cy + L.r)) * u, -Math.PI / 2 + Math.PI / 2]; }
  if (t < T.loop1) { const u = lin(t, T.loop0, T.loop1), a = Math.PI / 2 - u * Math.PI * 2; return [L.cx + Math.cos(a) * L.r, L.cy + Math.sin(a) * L.r, a - Math.PI]; }
  const u = lin(t, T.loop1, T.exit + 0.6); return [L.cx + 700 * u * u * 1.2, L.cy + L.r - 1400 * u * u, 0.6];
}
function rocketFlame(ctx, x, y, s, t, rot) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); const f = 1 + Math.sin(t * 60) * 0.12 + R(Math.floor(t * 30), 3) * 0.15;
  for (const [col, w, h] of [['#ff4a2a', 0.42, 1.25], ['#ffb020', 0.3, 0.95], ['#fff6c0', 0.16, 0.6]]) { ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(-s * w, 0); ctx.quadraticCurveTo(-s * w * 0.6, s * h * f * 0.6, 0, s * h * f); ctx.quadraticCurveTo(s * w * 0.6, s * h * f * 0.6, s * w, 0); ctx.closePath(); ctx.fill(); }
  ctx.lineWidth = 4; ctx.strokeStyle = '#3a1400'; ctx.beginPath(); ctx.moveTo(-s * 0.42, 0); ctx.quadraticCurveTo(-s * 0.25, s * 1.25 * f * 0.6, 0, s * 1.25 * f); ctx.quadraticCurveTo(s * 0.25, s * 1.25 * f * 0.6, s * 0.42, 0); ctx.stroke();
  ctx.restore();
}
function vRocket(ctx, t) {
  if (!ROCKET) return;
  const D = CFG.dur, T = RK_T, L = RK_LOOP, out = ei(lin(t, D - 0.5, D - 0.05)), app = eo(lin(t, 0, 0.3));
  const cam = eio2(lin(t, T.lift + 0.3, T.space + 0.3));   // 0 = 地面，1 = 太空
  ctx.save(); ctx.globalAlpha = app * (1 - out);
  const sky = ctx.createLinearGradient(0, 0, 0, H); const mixc = (a, b) => a.map((v, i) => Math.round(v + (b[i] - v) * cam));
  const top = mixc([90, 170, 255], [16, 10, 50]), bot = mixc([200, 235, 255], [60, 20, 90]); sky.addColorStop(0, `rgb(${top})`); sky.addColorStop(1, `rgb(${bot})`); ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  // 星星（太空才出現）
  if (cam > 0) for (let i = 0; i < 90; i++) { const x = R(i, 1) * W, y = ((R(i, 2) * H + t * 120 * (1 - lin(t, T.space, T.loop0))) % H); ctx.fillStyle = `rgba(255,255,240,${cam * (0.4 + 0.6 * R(i, 3)) * (0.6 + 0.4 * Math.sin(t * 5 + i))})`; ctx.fillRect(x, y, 3, 3); }
  // 雲：鏡頭往上時往下掉
  for (let i = 0; i < 7; i++) { const cy0 = 120 + i * 150 + cam * 1600 + (t > T.lift ? (t - T.lift) * 200 : 0), cx0 = (R(i, 4) * W + i * 300) % W; if (cy0 > H + 200) continue;
    ctx.fillStyle = '#ffffff'; for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.arc(cx0 + k * 70 - 100, cy0 - (k % 2) * 30, 60 - (k % 2) * 8, 0, 7); ctx.fill(); }
    ctx.fillStyle = 'rgba(170,200,240,0.6)'; ctx.beginPath(); ctx.ellipse(cx0 + 5, cy0 + 34, 170, 26, 0, 0, 7); ctx.fill(); ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.ellipse(cx0 + 5, cy0 + 22, 168, 26, 0, 0, 7); ctx.fill(); }
  // 地面與發射台
  const gy = 960 + cam * 1400;
  if (gy < H + 300) { ctx.fillStyle = '#6ad06a'; ctx.fillRect(0, gy, W, H); ctx.fillStyle = '#4a4a5a'; ctx.fillRect(820, gy - 40, 280, 44); ctx.strokeStyle = '#2a2440'; ctx.lineWidth = 5; ctx.strokeRect(820, gy - 40, 280, 44); }
  ctx.restore();
  // 煙：點火後在發射台堆起，升空後留在地面
  if (t > T.ign) for (let i = 0; i < 26; i++) { const st = T.ign + R(i, 5) * 1.2, l = t - st; if (l < 0) continue; const side = R(i, 6) - 0.5, x = 960 + side * (200 + l * 700), y = gy - 30 - l * 60 * R(i, 7) + cam * 0, r = 50 + l * 90;
    ctx.save(); ctx.globalAlpha = (1 - out) * Math.max(0, 0.95 - l * 0.35); ctx.fillStyle = '#d8d4dc'; ctx.beginPath(); ctx.arc(x + r * 0.12, y + r * 0.15, r, 0, 7); ctx.fill(); ctx.fillStyle = '#f7f5f2'; ctx.beginPath(); ctx.arc(x, y, r * 0.92, 0, 7); ctx.fill(); ctx.restore(); }
  // 繞圈的光跡
  if (t > T.loop0) { const u1 = Math.min(1, lin(t, T.loop0, T.loop1)); ctx.save(); ctx.globalAlpha = 1 - out; ctx.lineCap = 'round';
    for (const [w, c] of [[44, 'rgba(255,190,80,0.35)'], [22, 'rgba(255,230,150,0.9)'], [8, '#ffffff']]) { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); ctx.arc(L.cx, L.cy, L.r, Math.PI / 2, Math.PI / 2 - u1 * Math.PI * 2 - 0.0001, true); ctx.stroke(); } ctx.restore(); }
  // 火箭
  const [rx, ry, ra] = rocketPos(t), shake = t > T.ign && t < T.lift ? (R(Math.floor(t * 60), 8) - 0.5) * 10 : 0, rh = t < T.space ? 360 : 230;
  if (rx > -300 && rx < W + 300 && ry > -400 && ry < H + 400) {
    ctx.save(); ctx.globalAlpha = 1 - out; ctx.translate(rx + shake, ry); ctx.rotate(ra);
    if (t > T.ign) rocketFlame(ctx, 0, rh * 0.46, rh * 0.32 * (t > T.lift ? 1.3 : 0.7 + 0.3 * lin(t, T.ign, T.lift)), t, 0);
    ctx.drawImage(ROCKET, -ROCKET.width * rh / ROCKET.height / 2, -rh / 2, ROCKET.width * rh / ROCKET.height, rh); ctx.restore();
  }
  // 倒數
  if (t < T.lift + 0.1) { const n = t < 0.65 ? '3' : t < 0.95 ? '2' : '1', st = t < 0.65 ? 0.35 : t < 0.95 ? 0.65 : 0.95, k = lin(t, st, st + 0.12); if (t > 0.35) { ctx.save(); ctx.translate(1420, 420); const s = 1.8 - 0.8 * eo(k); ctx.scale(s, s); ctx.globalAlpha = 1 - lin(t - st, 0.2, 0.3); smallTitle(ctx, t, n, 0, 0, 200, PAL.red, 'center'); ctx.restore(); } }
  if (t >= T.lift && t < T.lift + 0.5) { ctx.save(); ctx.globalAlpha = 1 - lin(t, T.lift + 0.3, T.lift + 0.5); ctx.translate(1420, 420); smallTitle(ctx, t, 'LIFT OFF!', 0, 0, 120, PAL.red, 'center'); ctx.restore(); }
  // 圈圈完成：光環裡出現角色，煙火
  if (t > T.loop1) { const l = t - T.loop1, k = eback(lin(l, 0.05, 0.4), 1.6);
    ctx.save(); ctx.globalAlpha = 1 - out; ctx.globalCompositeOperation = 'lighter'; godRays(ctx, L.cx, L.cy, 14, `rgba(255,230,160,${0.25 * Math.min(1, l * 3)})`, l * 0.4, 1600, 0.4, 16); ctx.restore();
    if (k > 0) { ctx.save(); ctx.globalAlpha = 1 - out; ctx.translate(L.cx, L.cy); ctx.scale(k, k); drawBust(ctx, 0, 0, L.r - 40, t); ctx.restore(); }
    fireworksAt(ctx, t, [[T.loop1 + 0.15, 380, 260, 40], [T.loop1 + 0.35, 1540, 230, 200], [T.loop1 + 0.6, 1600, 560, 320], [T.loop1 + 0.8, 320, 600, 120]]);
    const tk = lin(l, 0.35, 0.55); if (tk > 0) { const s = tk < 1 ? 1.8 - 0.8 * eback(tk, 1.6) : 1; ctx.save(); ctx.globalAlpha = 1 - out; ctx.translate(L.cx, L.cy + L.r + 110); ctx.rotate(-0.03); ctx.scale(s, s); smallTitle(ctx, t, CFG.title, 0, 0, 110, PAL.gold, 'center'); ctx.restore(); }
    ctx.save(); ctx.globalAlpha = 1 - out; bigCount(ctx, t, 1530, 470, 190, lin(l, 0.5, 0.7)); ctx.restore();
    nameAt(ctx, L.cx, L.cy + L.r + 210, eo(lin(l, 0.6, 0.8)) * (1 - out), 46, '#1a0838');
    flash(ctx, (1 - lin(t, T.loop1, T.loop1 + 0.15)) * 0.6, '#fff6d0');
  }
}
VARS.g25[1] = { name: '寶箱', fn: vChest, dur: 6.0 };
VARS.g25[2] = { name: '火箭', fn: vRocket, dur: 6.0 };

// ---------------- 特大 3：舞台大幕 ----------------
let CURT_L = null, CURT_R = null, CURT_TOP = null;
const _lvaBase6 = window.loadVarAssets;
window.loadVarAssets = async function () {
  await _lvaBase6();
  const L2 = async (k, f) => { const im = await load(window[k] || ('../assets/' + f)); return im ? trimmed(im) : null; };
  CURT_L = await L2('DEF_CURT_L', 'curtain_l.png'); CURT_R = await L2('DEF_CURT_R', 'curtain_r.png'); CURT_TOP = await L2('DEF_CURT_TOP', 'curtain_top.png');
};
const CU_T = { peek0: 1.25, peek1: 2.05, open: 2.35, opened: 3.0 };
function vCurtain(ctx, t) {
  if (!CURT_L) return;
  const D = CFG.dur, T = CU_T, out = ei(lin(t, D - 0.5, D - 0.05)), app = eo(lin(t, 0, 0.3)), pal = PAL[CFG.pal];
  const ok = eio2(lin(t, T.open, T.opened)), lit = lin(t, T.open + 0.2, T.open + 0.6);
  ctx.save(); ctx.globalAlpha = app * (1 - out);
  // 舞台：開幕前很暗，開幕後金色＋光束
  ctx.fillStyle = '#1a0606'; ctx.fillRect(0, 0, W, H);
  if (lit > 0) { ctx.save(); ctx.globalAlpha *= lit; palBG(ctx, t, PAL.gold, 960, 460); ctx.restore(); }
  ctx.fillStyle = '#5a2a14'; ctx.beginPath(); ctx.ellipse(960, 1080, 1100, 170, 0, Math.PI, 0); ctx.fill(); ctx.fillStyle = '#7a3e1e'; ctx.beginPath(); ctx.ellipse(960, 1090, 1000, 140, 0, Math.PI, 0); ctx.fill();
  if (lit > 0) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.filter = 'blur(18px)';
    [[300, '#ff6ab0', 0.4], [1620, '#5fc8ff', -0.4], [700, '#fff3c0', 0.15], [1220, '#fff3c0', -0.15]].forEach(([x, c, a], i) => { const sw = Math.sin(t * 1.6 + i) * 0.12; ctx.save(); ctx.translate(x, -40); ctx.rotate(a + sw); const g = ctx.createLinearGradient(0, 0, 0, 1200); g.addColorStop(0, c); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.globalAlpha = 0.45 * lit; ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(-30, 0); ctx.lineTo(30, 0); ctx.lineTo(260, 1200); ctx.lineTo(-260, 1200); ctx.fill(); ctx.restore(); });
    ctx.restore(); }
  // 角色：偷看時只露臉，開幕後全身
  if (GIRL) {
    const pk = t > T.peek0 && t < T.peek1 + 0.1 ? Math.sin(Math.PI * lin(t, T.peek0, T.peek1 + 0.1)) : 0;
    if (t < T.open && pk > 0) { const G = girlGeo(960, 0, 1100); const fx = 960 + 40, fy = 470; ctx.save(); ctx.translate(fx - (G.fx - 960) - 60 * (1 - pk), fy - G.fy); ctx.rotate(-0.12); drawImg(ctx, GIRL, 0, 0, 1100, 0); ctx.restore(); }
    if (t >= T.open) { const k = eback(lin(t, T.open + 0.25, T.opened + 0.1), 1.4); if (k > 0) { ctx.save(); ctx.translate(780, 700); ctx.scale(k, k); neonOutline(ctx, GIRL_SIL, 0, 0, 760, t, 0); drawImg(ctx, GIRL, 0, 0, 760, 0); ctx.restore(); } }
  }
  if (MASCOT && t > T.opened) { const k = eback(lin(t, T.opened, T.opened + 0.35), 1.6); drawImg(ctx, MASCOT, 520, 1100 - 200 * k, 340, -0.12); }
  // 布幕：關上時各蓋半邊，微微晃動；偷看時中間拉開一條縫；開幕時往兩側收攏
  const cH = 1180, sway = Math.sin(t * 2.2) * 6, peekGap = t > T.peek0 && t < T.open ? 70 * Math.sin(Math.PI * lin(t, T.peek0, T.peek1 + 0.1)) : 0;
  for (const side of [-1, 1]) {
    const img = side < 0 ? CURT_L : CURT_R, wClosed = 1010, w = wClosed * (1 - 0.62 * ok), xIn = 960 + side * (peekGap + 300 * 0) , edge = side < 0 ? 960 - peekGap - (960 - peekGap) * ok * 0 : 960 + peekGap;
    const x0 = side < 0 ? (edge - w) - ok * (960 - w) * 0 - ok * 0 : edge, xx = side < 0 ? -40 + (edge + 40 - w) * (1 - ok) + 0 : edge + (W + 40 - edge - w) * ok;
    const drawX = side < 0 ? (ok > 0 ? -40 : edge - w) : xx;
    ctx.save(); ctx.translate(sway * side * (1 - ok), 0); ctx.drawImage(img, drawX, -60, w, cH); ctx.restore();
  }
  // 帷頭
  const th = 290, tw = W + 80; ctx.drawImage(CURT_TOP, -40, -40, tw, th);
  ctx.restore();
  // 開幕前：聚光燈在布幕上掃
  if (t < T.open + 0.2) { const a = (1 - lin(t, T.open, T.open + 0.2)) * app; ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.filter = 'blur(26px)';
    for (const [ph, sp] of [[0, 1.3], [2, 1.7]]) { const x = 960 + Math.sin(t * sp + ph) * 520 * (1 - lin(t, T.peek0 - 0.3, T.peek0)), y = 560 + Math.cos(t * sp * 0.7 + ph) * 120; const g = ctx.createRadialGradient(x, y, 0, x, y, 260); g.addColorStop(0, `rgba(255,245,210,${0.55 * a})`); g.addColorStop(1, 'rgba(255,230,160,0)'); ctx.fillStyle = g; ctx.fillRect(x - 260, y - 260, 520, 520); }
    ctx.restore(); }
  if (t > T.peek0 + 0.15 && t < T.peek1) { ctx.save(); ctx.globalAlpha = Math.min(1, (t - T.peek0 - 0.15) * 6) * (1 - lin(t, T.peek1 - 0.15, T.peek1)); ctx.translate(1300, 420); ctx.rotate(0.08); smallTitle(ctx, t, 'まもなく開演', 0, 0, 64, PAL.gold, 'center'); ctx.restore(); }
  if (t >= T.open) {
    const l = t - T.open;
    confetti(ctx, t, T.open + 0.3, 90, ['#ffd24a', '#ff5a8a', '#5fc8ff', '#ffffff', '#9dff8a'], 41);
    for (const sx of [-1, 1]) { const q = l - 0.35; if (q > 0 && q < 0.8) for (let i = 0; i < 24; i++) { const a = -Math.PI / 2 - sx * (0.35 + R(i, 1) * 0.5), v = 900 + R(i, 2) * 700, x = 960 + sx * 900 + Math.cos(a) * v * q, y = 1000 + Math.sin(a) * v * q + 900 * q * q; ctx.fillStyle = ['#ffd24a', '#ff5a8a', '#5fc8ff', '#fff'][i % 4]; ctx.save(); ctx.translate(x, y); ctx.rotate(q * 12 + i); ctx.fillRect(-8, -4, 16, 8); ctx.restore(); } }
    const tk = lin(l, 0.6, 0.8); if (tk > 0) { const s = tk < 1 ? 1.8 - 0.8 * eback(tk, 1.6) : 1; ctx.save(); ctx.globalAlpha = 1 - out; ctx.translate(1260, 420); ctx.rotate(-0.05); ctx.scale(s, s); smallTitle(ctx, t, CFG.title, 0, 0, 100, pal, 'center'); ctx.restore(); }
    ctx.save(); ctx.globalAlpha = 1 - out; bigCount(ctx, t, 1270, 610, 180, lin(l, 0.75, 0.95)); ctx.restore();
    nameAt(ctx, 1260, 780, eo(lin(l, 0.85, 1.05)) * (1 - out), 40);
    flash(ctx, (1 - lin(t, T.open + 0.2, T.open + 0.35)) * 0.4 * (t > T.open + 0.2 ? 1 : 0), '#fff6d0');
  }
}
VARS.g25[3] = { name: '舞台大幕', fn: vCurtain, dur: 6.0 };

// ---------------- 特大 4：十連抽 ----------------
const TP_T = { deal: 0.3, flip0: 1.25, step: 0.14, conf: 2.55, fly: 3.35, flip: 3.7 };
function tenCardPos(i) { return [960 + (i % 5 - 2) * 236, i < 5 ? 330 : 690]; }
function vTenPull(ctx, t) {
  if (!CARD_BACK) return;
  const D = CFG.dur, T = TP_T, out = ei(lin(t, D - 0.5, D - 0.05)), app = eo(lin(t, 0, 0.3)), pal = PAL[CFG.pal], CH = 300;
  const conf = lin(t, T.conf, T.fly), won = t >= T.flip;
  ctx.save(); ctx.globalAlpha = app * (1 - out);
  const bg = ctx.createRadialGradient(960, 540, 0, 960, 540, 1200); bg.addColorStop(0, '#3a1a6a'); bg.addColorStop(1, '#0a0420'); ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  if (conf > 0 && !won) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (let h = 0; h < 6; h++) godRays(ctx, 960, 540, 6, `hsla(${(h * 60 + t * 200) % 360},100%,60%,${0.12 * conf})`, t * 1.2 + h * 0.5, 1600, 0.4, 14); ctx.restore(); }
  if (won) { palBG(ctx, t, PAL.rainbow, 960, 520); ctx.fillStyle = 'rgba(20,0,40,0.25)'; ctx.fillRect(0, 0, W, H); }
  // 召喚陣
  ctx.save(); ctx.translate(960, 560); ctx.scale(1, 0.42); ctx.rotate(t * 0.6); ctx.strokeStyle = `rgba(200,170,255,${0.5 + 0.4 * conf})`; ctx.lineWidth = 6; for (const r of [520, 470, 300]) { ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.stroke(); }
  for (let i = 0; i < 12; i++) { ctx.save(); ctx.rotate(i * Math.PI / 6); star4(ctx, 0, -495, 18, '#e8dcff', 0.8); ctx.restore(); } ctx.restore();
  ctx.restore();
  // 10 張卡
  const kinds = ['r1', 'r2', 'r1', 'r2', 'r1', 'r2', 'r1', 'r2', 'r1', 'ssr'];
  for (let i = 0; i < 10; i++) {
    const [tx, ty] = tenCardPos(i), dk = eback(lin(t, T.deal + i * 0.06, T.deal + i * 0.06 + 0.35), 1.4); if (dk <= 0) continue;
    let x = 960 + (tx - 960) * dk, y = 1300 + (ty - 1300) * dk, s = 1, rot = (1 - dk) * (i - 4.5) * 0.1, al = 1 - out;
    let fk = i < 9 ? lin(t, T.flip0 + i * T.step, T.flip0 + i * T.step + 0.16) : lin(t, T.flip, T.flip + 0.3);
    if (i === 9) { if (t > T.conf && t < T.fly) { x += Math.sin(t * 70) * 6 * conf; rot += Math.sin(t * 53) * 0.04 * conf; }
      const fl = eo5(lin(t, T.fly, T.fly + 0.35)); x += (960 - x) * fl; y += (520 - y) * fl; s = 1 + 0.75 * fl; }
    else if (t > T.conf) al *= 1 - 0.55 * lin(t, T.conf, T.conf + 0.4);
    if (i === 9 && won) { const up = eback(lin(t, T.flip + 0.15, T.flip + 0.5), 1.6); s *= 1 + 0.12 * up; }
    ctx.save(); ctx.globalAlpha = al; ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s * (Math.abs(Math.cos(Math.PI * fk)) || 0.001), s);
    if (i === 9 && t > T.conf && !won) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.filter = 'blur(20px)'; ctx.fillStyle = `hsla(${(t * 400) % 360},100%,65%,${0.9 * conf})`; ctx.fillRect(-CH * 0.42, -CH * 0.58, CH * 0.84, CH * 1.16); ctx.restore(); }
    ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 10;
    if (fk < 0.5) { const bw = CARD_BACK.width * CH / CARD_BACK.height; ctx.drawImage(CARD_BACK, -bw / 2, -CH / 2, bw, CH); }
    else { ctx.shadowColor = 'transparent'; const r = cardFace(ctx, kinds[i] === 'ssr' ? 'ssr' : 'r', CH, t, kinds[i]);
      if (kinds[i] === 'ssr' && r) { const nk = lin(t, T.flip + 0.4, T.flip + 0.6); if (nk > 0) { ctx.globalAlpha = al * nk; ctx.font = "900 22px 'Noto Sans TC'"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#5a3000'; ctx.fillText(P.name, 0, r.plateY); } } }
    ctx.restore();
    if (i < 9 && fk > 0 && fk < 1) sparkBurst(ctx, x, y, (t - T.flip0 - i * T.step) * 1.5, 6, 0.5, '#d8c8ff');
  }
  if (t > T.conf + 0.1 && t < T.flip) { ctx.save(); ctx.globalAlpha = Math.floor(t * 8) % 2 ? 1 : 0.6; ctx.translate(960, 950); smallTitle(ctx, t, 'SSR 確定!?', 0, 0, 90, PAL.rainbow.rainbow ? PAL.gold : PAL.gold, 'center'); ctx.restore(); }
  if (won) {
    const l = t - T.flip;
    sparkBurst(ctx, 960, 480, l, 24, 2.2, '#fff6c0');
    confetti(ctx, t, T.flip, 80, ['#ffd24a', '#ff7ab8', '#7ad8ff', '#ffffff', '#b89aff'], 51);
    const tk = lin(l, 0.4, 0.6); if (tk > 0) { const ss = tk < 1 ? 1.8 - 0.8 * eback(tk, 1.6) : 1; ctx.save(); ctx.globalAlpha = 1 - out; ctx.translate(420, 420); ctx.rotate(-0.07); ctx.scale(ss, ss); smallTitle(ctx, t, CFG.title, 0, 0, 104, PAL.gold, 'center'); ctx.restore(); }
    ctx.save(); ctx.globalAlpha = 1 - out; bigCount(ctx, t, 1500, 500, 200, lin(l, 0.55, 0.75)); ctx.restore();
    nameAt(ctx, 420, 530, eo(lin(l, 0.65, 0.85)) * (1 - out), 40, '#1a0838');
    flash(ctx, (1 - lin(t, T.flip, T.flip + 0.15)) * 0.6, '#fff');
  }
}
VARS.g25[4] = { name: '十連抽', fn: vTenPull, dur: 6.0 };

// ======================= 第五批：贈訂超大（g50） =======================
function inkText(ctx, txt, x, y, size, fill, stroke = '#1a0838', font = 'Noto Sans TC', w = 900) {
  ctx.save(); ctx.font = `${w} ${size}px '${font}'`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  ctx.strokeStyle = stroke; ctx.lineWidth = size * 0.22; ctx.strokeText(txt, x, y); ctx.fillStyle = fill; ctx.fillText(txt, x, y); ctx.restore();
}
function endBlock(ctx, t, l, out, x, y, opts = {}) {   // 標題＋×N＋名字（共用收尾），opts.count 位置
  const tk = lin(l, 0, 0.2); if (tk > 0) { const s = tk < 1 ? 1.8 - 0.8 * eback(tk, 1.6) : 1; ctx.save(); ctx.globalAlpha = 1 - out; ctx.translate(x, y); ctx.rotate(opts.rot ?? -0.05); ctx.scale(s, s); smallTitle(ctx, t, CFG.title, 0, 0, opts.size || 120, opts.pal || PAL.gold, 'center'); ctx.restore(); }
  const c = opts.count || [x, y + 190]; ctx.save(); ctx.globalAlpha = 1 - out; bigCount(ctx, t, c[0], c[1], opts.csize || 190, lin(l, 0.15, 0.35)); ctx.restore();
  const n = opts.name || [x, y + 330]; nameAt(ctx, n[0], n[1], eo(lin(l, 0.3, 0.5)) * (1 - out), 46, '#1a0838');
}

// ---------------- 超大 2：擲骰（ゾロ目） ----------------
const DICE_PIPS = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };
function drawDie(ctx, x, y, s, rot, face, glow = 0) {   // 平塗骰子：正面＋上面＋側面
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
  if (glow > 0) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.filter = 'blur(30px)'; ctx.fillStyle = `hsla(${(Date.now ? 0 : 0) + 45},100%,70%,${glow})`; ctx.fillRect(-s * 0.8, -s * 0.9, s * 1.7, s * 1.7); ctx.restore(); }
  const d = s * 0.22;
  ctx.lineJoin = 'round'; ctx.lineWidth = s * 0.045; ctx.strokeStyle = '#2b1a3a';
  ctx.fillStyle = '#e9e2f2'; ctx.beginPath(); ctx.moveTo(-s / 2, -s / 2); ctx.lineTo(-s / 2 + d, -s / 2 - d); ctx.lineTo(s / 2 + d, -s / 2 - d); ctx.lineTo(s / 2, -s / 2); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#c9bedb'; ctx.beginPath(); ctx.moveTo(s / 2, -s / 2); ctx.lineTo(s / 2 + d, -s / 2 - d); ctx.lineTo(s / 2 + d, s / 2 - d); ctx.lineTo(s / 2, s / 2); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.roundRect(-s / 2, -s / 2, s, s, s * 0.16); ctx.fill(); ctx.stroke();
  const pc = face === 1 ? '#e8183a' : '#2b1a3a', pr = face === 1 ? s * 0.13 : s * 0.085;
  for (const [px, py] of DICE_PIPS[face]) { ctx.fillStyle = pc; ctx.beginPath(); ctx.arc(px * s * 0.26, py * s * 0.26, pr, 0, 7); ctx.fill(); }
  ctx.restore();
}
const DI_T = { drop: 0.3, land1: 1.35, land2: 1.55, teeter: 2.6, settle: 2.95 };
function vDice(ctx, t) {
  const D = CFG.dur, T = DI_T, out = ei(lin(t, D - 0.5, D - 0.05)), app = eo(lin(t, 0, 0.3)), won = t >= T.settle;
  ctx.save(); ctx.globalAlpha = app * (1 - out);
  if (!won) { const g = ctx.createRadialGradient(960, 620, 0, 960, 620, 1100); g.addColorStop(0, '#1f8a5a'); g.addColorStop(1, '#063020'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#d8a83a'; ctx.lineWidth = 14; ctx.strokeRect(60, 60, W - 120, H - 120); ctx.strokeStyle = 'rgba(255,230,160,0.35)'; ctx.lineWidth = 4; ctx.strokeRect(84, 84, W - 168, H - 168); }
  else { palBG(ctx, t, PAL.rainbow, 960, 560); }
  ctx.restore();
  // 兩顆骰子：從上方甩進來翻滾；左邊先停 6，右邊在 5 跟 6 的邊上搖、最後倒向 6
  const s = 300, dice = [{ x0: 300, x1: 700, land: T.land1, seed: 1 }, { x0: 1700, x1: 1220, land: T.land2, seed: 2 }];
  dice.forEach((dd, i) => {
    const u = lin(t, T.drop, dd.land), x = dd.x0 + (dd.x1 - dd.x0) * eo(u), bounce = Math.abs(Math.sin(u * Math.PI * 3)) * (1 - u) * 380, y = 620 - bounce - (1 - u) * 300;
    let rot = (1 - eo(u)) * (i ? -14 : 12), face = 1 + Math.floor(R(Math.floor(t * 14), dd.seed) * 6), g = 0, yy = y;
    if (t >= dd.land) { face = 6; rot = 0; }
    if (i === 1 && t >= dd.land && t < T.settle) {   // 立在邊上搖
      const k = lin(t, dd.land, T.teeter), tilt = 0.75 * Math.sin(Math.PI * Math.min(1, k * 1.2));
      if (t < T.teeter) { rot = -tilt + Math.sin(t * 18) * 0.05 * k; face = 5; } else { const q = eo5(lin(t, T.teeter, T.settle)); rot = -0.75 * (1 - q) + 0.12 * Math.sin(q * Math.PI); face = q > 0.5 ? 6 : 5; }
      yy = 620 - Math.sin(Math.abs(rot)) * s * 0.2;
    }
    if (won) { g = 0.6 + 0.3 * Math.sin(t * 8); yy -= 40 * eo(lin(t, T.settle, T.settle + 0.4)); }
    ctx.save(); ctx.globalAlpha = 1 - out; ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(x, 620 + s * 0.52, s * 0.55 * (1 - bounce / 900), 26, 0, 0, 7); ctx.fill(); drawDie(ctx, x, yy, s, rot, face, g); ctx.restore();
  });
  if (t > T.land2 + 0.1 && t < T.settle) { ctx.save(); ctx.globalAlpha = Math.floor(t * 8) % 2 ? 1 : 0.55; ctx.translate(1220, 250); smallTitle(ctx, t, 'あと一歩…!?', 0, 0, 80, PAL.red, 'center'); ctx.restore(); }
  if (t > T.land1 && t < T.land1 + 0.4) sparkBurst(ctx, 700, 620, t - T.land1, 12, 1.2, '#fff6c0');
  if (won) {
    const l = t - T.settle;
    ctx.save(); ctx.globalAlpha = 1 - out; ctx.globalCompositeOperation = 'lighter'; godRays(ctx, 960, 560, 16, 'rgba(255,255,255,0.18)', t * 0.5, 1800, 0.4, 16); ctx.restore();
    const zk = lin(l, 0, 0.18); if (zk > 0 && l < 1.0) { const sc = zk < 1 ? 3 - 2 * eo(zk) : 1 + Math.sin(t * 20) * 0.02; ctx.save(); ctx.globalAlpha = (1 - lin(l, 0.8, 1.0)) * (1 - out); ctx.translate(960, 300); ctx.rotate(-0.08); ctx.scale(sc, sc); smallTitle(ctx, t, 'ゾロ目!!', 0, 0, 200, PAL.red, 'center'); ctx.restore(); }
    coinFountain(ctx, t, T.settle, T.settle + 2.4, 140);
    const gk = lin(l, 0.7, 1.05); if (GIRL && gk > 0) { const k = eback(gk, 1.6); ctx.save(); ctx.globalAlpha = 1 - out; ctx.translate(960, 680); ctx.scale(k, k); neonOutline(ctx, GIRL_SIL, 0, 0, 840, t, 0); drawImg(ctx, GIRL, 0, 0, 840, 0); ctx.restore(); }
    if (l > 0.9) endBlock(ctx, t, l - 0.9, out, 960, 140, { size: 110, count: [1560, 300], name: [960, 1010], csize: 170 });
    flash(ctx, (1 - lin(t, T.settle, T.settle + 0.18)) * 0.75, '#fff');
  }
}

// ---------------- 超大 3：流星墜落 ----------------
const MT_T = { appear: 0.9, crash: 2.7, rise: 3.3 };
function starShape(ctx, x, y, r, rot, fill, stroke) { ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); if (stroke) { ctx.lineJoin = 'round'; ctx.lineWidth = r * 0.08; ctx.strokeStyle = stroke; ctx.stroke(); } ctx.restore(); }
function vMeteor(ctx, t) {
  const D = CFG.dur, T = MT_T, out = ei(lin(t, D - 0.5, D - 0.05)), app = eo(lin(t, 0, 0.3)), crashed = t >= T.crash;
  const pk = crashed ? Math.exp(-(t - T.crash) * 5) : t > T.appear ? lin(t, T.appear, T.crash) * 0.35 : 0;
  ctx.save(); ctx.globalAlpha = app * (1 - out); ctx.translate((R(Math.floor(t * 60), 1) - 0.5) * pk * 30, (R(Math.floor(t * 60), 2) - 0.5) * pk * 30);
  if (!crashed) { const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0a0828'); g.addColorStop(1, `rgb(${60 + 140 * lin(t, T.appear, T.crash) | 0},30,70)`); ctx.fillStyle = g; ctx.fillRect(-40, -40, W + 80, H + 80); }
  else { palBG(ctx, t, PAL.rainbow, 960, 760); ctx.fillStyle = 'rgba(20,0,40,0.2)'; ctx.fillRect(-40, -40, W + 80, H + 80); }
  for (let i = 0; i < 120; i++) { ctx.fillStyle = `rgba(255,255,240,${0.3 + 0.6 * R(i, 3) * (0.6 + 0.4 * Math.sin(t * 4 + i))})`; ctx.fillRect(R(i, 1) * W, R(i, 2) * 700, 3, 3); }
  // 小流星
  for (let i = 0; i < 8; i++) { const st = 0.2 + i * 0.32, q = (t - st) / 0.5; if (q < 0 || q > 1 || st > T.crash) continue; const x = 300 + R(i, 4) * 1400 + 600 * q, y = 80 + R(i, 5) * 300 + 300 * q; ctx.save(); ctx.globalCompositeOperation = 'lighter'; const g = ctx.createLinearGradient(x - 240, y - 120, x, y); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, `rgba(255,250,220,${1 - q})`); ctx.strokeStyle = g; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x - 240, y - 120); ctx.lineTo(x, y); ctx.stroke(); ctx.restore(); }
  // 地平線山丘
  ctx.fillStyle = crashed ? '#3a1a5a' : '#140a26'; ctx.beginPath(); ctx.moveTo(-40, H + 40); ctx.lineTo(-40, 880); for (let x = 0; x <= W + 40; x += 80) ctx.lineTo(x, 860 + Math.sin(x * 0.006) * 40 + Math.sin(x * 0.017) * 20); ctx.lineTo(W + 40, H + 40); ctx.fill();
  ctx.restore();
  // 大流星：從右上角越來越大、拖著火尾
  if (t > T.appear && !crashed) {
    const u = lin(t, T.appear, T.crash), e = u * u, x = 1800 - 840 * e, y = -120 + 900 * e, r = 30 + 170 * e;
    ctx.save(); ctx.globalAlpha = 1 - out; ctx.globalCompositeOperation = 'lighter'; ctx.filter = 'blur(10px)';
    for (let k = 0; k < 5; k++) { const tl = r * (3 + k * 1.2); const g = ctx.createLinearGradient(x + tl * 0.7, y - tl * 0.9, x, y); g.addColorStop(0, 'rgba(255,120,40,0)'); g.addColorStop(1, ['rgba(255,240,180,0.9)', 'rgba(255,190,80,0.7)', 'rgba(255,120,60,0.55)', 'rgba(255,80,120,0.4)', 'rgba(200,120,255,0.3)'][k]); ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x - r * 0.8, y - r * 0.2 + k * 6); ctx.lineTo(x + tl * 0.7, y - tl * 0.9); ctx.lineTo(x + r * 0.2, y + r * 0.8); ctx.fill(); }
    ctx.restore();
    ctx.save(); ctx.globalAlpha = 1 - out; starShape(ctx, x, y, r, t * 6, '#ffd84a', '#7a3a00'); starShape(ctx, x - r * 0.12, y - r * 0.12, r * 0.45, t * 6, '#fff6c0'); ctx.restore();
    if (u > 0.55) { ctx.save(); ctx.globalAlpha = Math.floor(t * 10) % 2 ? 1 : 0.5; ctx.translate(560, 260); ctx.rotate(-0.06); smallTitle(ctx, t, 'WARNING!!', 0, 0, 110, PAL.red, 'center'); ctx.restore(); }
  }
  if (crashed) {
    const l = t - T.crash;
    for (let i = 0; i < 3; i++) { const q = (l - i * 0.1) / 0.8; if (q < 0 || q > 1) continue; ctx.save(); ctx.globalAlpha = (1 - q) * (1 - out); ctx.strokeStyle = '#fff6d0'; ctx.lineWidth = 30 * (1 - q) + 4; ctx.beginPath(); ctx.ellipse(960, 820, 100 + 1300 * eo(q), 40 + 380 * eo(q), 0, 0, 7); ctx.stroke(); ctx.restore(); }
    ctx.save(); ctx.globalAlpha = 1 - out; ctx.globalCompositeOperation = 'lighter'; ctx.filter = 'blur(26px)'; const gp = ctx.createLinearGradient(0, 820, 0, -100); gp.addColorStop(0, `rgba(255,250,220,${Math.min(1, l * 4)})`); gp.addColorStop(1, 'rgba(255,200,255,0)'); ctx.fillStyle = gp; ctx.fillRect(960 - 220 - l * 40, -100, 440 + l * 80, 920); ctx.restore();
    // 落下的小星星雨
    for (let i = 0; i < 40; i++) { const st = R(i, 6) * 3, q = ((l - st) % 1.6) / 1.6; if (l < st) continue; starShape(ctx, R(i, 7) * W, -60 + q * 1200, 14 + R(i, 8) * 16, q * 6 + i, `hsl(${(i * 37) % 360},90%,75%)`, '#3a1a5a'); }
    const gk = lin(l, T.rise - T.crash, T.rise - T.crash + 0.5); if (GIRL && gk > 0) { const k = eo(gk); ctx.save(); ctx.globalAlpha = 1 - out; starShape(ctx, 960, 560, 470 * eback(gk, 1.5), t * 0.3, 'rgba(255,240,170,0.9)', '#c87a00'); const gy = 1100 - 500 * k; ctx.beginPath(); ctx.rect(0, 0, W, 900); ctx.clip(); neonOutline(ctx, GIRL_SIL, 960, gy, 860, t, 0); drawImg(ctx, GIRL, 960, gy, 860, 0); ctx.restore(); }
    if (l > 1.1) endBlock(ctx, t, l - 1.1, out, 420, 330, { size: 108, count: [1520, 380], name: [420, 470], csize: 180 });
    flash(ctx, (1 - lin(t, T.crash, T.crash + 0.25)) * 0.85, '#fff');
  }
}

// ---------------- 超大 4：演唱會轉播 ----------------
const CO_T = { cut1: 1.6, cut2: 2.6, cut3: 3.5 };
function concertStage(ctx, t, l, showCount, gx = 960) {   // 全景舞台
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#120828'); g.addColorStop(1, '#3a0a4a'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // 雷射
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (let i = 0; i < 8; i++) { const a = Math.PI / 2 + Math.sin(t * 2 + i) * 0.7, x = 200 + i * 220; ctx.strokeStyle = `hsla(${(i * 45 + t * 60) % 360},100%,65%,0.5)`; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(x, 80); ctx.lineTo(x + Math.cos(a) * 1400, 80 + Math.sin(a) * 1400); ctx.stroke(); } ctx.restore();
  // LED 大螢幕
  ctx.fillStyle = '#05030c'; ctx.fillRect(560, 110, 800, 450); ctx.save(); ctx.beginPath(); ctx.rect(576, 126, 768, 418); ctx.clip();
  if (showCount) { palBG(ctx, t, PAL.rainbow, 960, 335); smallTitle(ctx, t, '×' + CFG.n, 960, 340, 220, PAL.gold, 'center'); }
  else if (GIRL) { ctx.fillStyle = '#ffd6f0'; ctx.fillRect(576, 126, 768, 418); const gh = 900, gw = GIRL.width * gh / GIRL.height; ctx.drawImage(GIRL, 960 - FACE.x * gw, 335 - FACE.y * gh + 60, gw, gh); }
  ctx.fillStyle = 'rgba(0,0,0,0.18)'; for (let y = 126; y < 544; y += 6) ctx.fillRect(576, y, 768, 2); ctx.restore();
  ctx.strokeStyle = '#6a5a8a'; ctx.lineWidth = 6; ctx.strokeRect(560, 110, 800, 450);
  // 舞台
  ctx.fillStyle = '#2a1640'; ctx.fillRect(0, 760, W, 320); ctx.fillStyle = '#ff5ab0'; ctx.fillRect(0, 760, W, 8);
  // 火柱
  if (l > 0) for (const x of [260, 660, 1260, 1660]) { const k = Math.max(0, Math.sin(Math.PI * lin(l, 0.05, 0.9))); if (k <= 0) continue; ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.filter = 'blur(8px)'; for (const [c, w] of [['rgba(255,80,30,0.8)', 70], ['rgba(255,200,60,0.9)', 40], ['rgba(255,255,220,0.9)', 18]]) { ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(x - w, 760); ctx.quadraticCurveTo(x - w * 0.4, 760 - 500 * k, x, 760 - 620 * k); ctx.quadraticCurveTo(x + w * 0.4, 760 - 500 * k, x + w, 760); ctx.fill(); } ctx.restore(); }
  // 角色
  if (GIRL) { neonOutline(ctx, GIRL_SIL, gx, 560, 560, t, 0); drawImg(ctx, GIRL, gx, 560, 560, 0); }
  crowd(ctx, t, 1);
}
function crowd(ctx, t, sc) {   // 觀眾剪影＋螢光棒
  for (let i = 0; i < 34; i++) { const x = (i + 0.5) * W / 34 + (R(i, 1) - 0.5) * 30, y = 1000 + R(i, 2) * 60, hr = 38 * sc + R(i, 3) * 8, wave = Math.sin(t * 7 + i * 0.6) * 0.5;
    const hue = [330, 200, 50, 280][Math.floor(t * 1.5 + i) % 4];
    ctx.save(); ctx.translate(x + 40, y - 70); ctx.rotate(wave); ctx.globalCompositeOperation = 'lighter'; ctx.filter = 'blur(4px)'; ctx.fillStyle = `hsl(${hue},100%,65%)`; ctx.fillRect(-7, -110, 14, 110); ctx.restore();
    ctx.fillStyle = '#0a0414'; ctx.beginPath(); ctx.arc(x, y - hr, hr, 0, 7); ctx.fill(); ctx.fillRect(x - hr * 1.3, y - 10, hr * 2.6, 200); }
}
function broadcastUI(ctx, t, label) {
  ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 5; const m = 50, L = 70;
  for (const [x, y, sx, sy] of [[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]]) { ctx.beginPath(); ctx.moveTo(x, y + sy * L); ctx.lineTo(x, y); ctx.lineTo(x + sx * L, y); ctx.stroke(); }
  ctx.fillStyle = Math.floor(t * 2) % 2 ? '#ff2a3a' : '#a0101a'; ctx.beginPath(); ctx.arc(110, 110, 16, 0, 7); ctx.fill();
  hudText(ctx, 'LIVE', 140, 112, 36, '#ffffff'); hudText(ctx, label, W - 110, 112, 28, '#ffffff', 'right');
  const s = Math.floor(t * 30); hudText(ctx, `00:0${Math.floor(t / 60)}:${String(Math.floor(t) % 60).padStart(2, '0')}:${String(s % 30).padStart(2, '0')}`, W - 110, H - 100, 26, '#ffffff', 'right');
  ctx.restore();
}
function vConcert(ctx, t) {
  const D = CFG.dur, T = CO_T, out = ei(lin(t, D - 0.5, D - 0.05)), app = eo(lin(t, 0, 0.3));
  ctx.save(); ctx.globalAlpha = app * (1 - out);
  if (t < T.cut1) { concertStage(ctx, t, -1, false); broadcastUI(ctx, t, 'CAM 1  WIDE'); }
  else if (t < T.cut2) {   // 臉部特寫
    const l = t - T.cut1, z = 1 + 0.08 * l; ctx.fillStyle = '#ffd6f0'; ctx.fillRect(0, 0, W, H); palBG(ctx, t, PAL.rainbow, 960, 540); ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(0, 0, W, H);
    if (GIRL) { const gh = 2600 * z, gw = GIRL.width * gh / GIRL.height; ctx.drawImage(GIRL, 1080 - FACE.x * gw, 520 - FACE.y * gh, gw, gh); }
    broadcastUI(ctx, t, 'CAM 3  CLOSE-UP');
    const k = eo5(lin(l, 0.15, 0.4)); ctx.save(); ctx.translate(-900 * (1 - k), 0); ctx.fillStyle = 'rgba(200,16,60,0.92)'; ctx.fillRect(0, 800, 900, 110); ctx.fillStyle = '#fff'; ctx.fillRect(0, 800, 900, 6); inkText(ctx, 'SPECIAL THANKS', 440, 830, 34, '#ffe08a', '#5a0018'); inkText(ctx, P.name, 440, 878, 44, '#ffffff', '#5a0018'); ctx.restore();
  } else if (t < T.cut3) {   // 觀眾席
    const l = t - T.cut2, g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#2a0a4a'); g.addColorStop(1, '#0a0418'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.save(); ctx.translate(960, 540); ctx.scale(1.9, 1.9); ctx.translate(-960, -760); crowd(ctx, t * 1.4, 1); ctx.restore();
    broadcastUI(ctx, t, 'CAM 5  AUDIENCE'); const k = lin(l, 0.05, 0.25); ctx.save(); ctx.globalAlpha = k; ctx.translate(960, 260); ctx.scale(1.4 - 0.4 * k, 1.4 - 0.4 * k); smallTitle(ctx, t, 'アンコール!!', 0, 0, 140, PAL.red, 'center'); ctx.restore();
  } else {   // 全景＋大螢幕顯示份數、火柱、彩帶
    const l = t - T.cut3; concertStage(ctx, t, l, true, 1460); confetti(ctx, t, T.cut3, 90, ['#ffd24a', '#ff5a8a', '#5fc8ff', '#ffffff'], 61); broadcastUI(ctx, t, 'CAM 1  WIDE');
    fireworksAt(ctx, t, [[T.cut3 + 0.1, 300, 220, 30], [T.cut3 + 0.3, 1620, 200, 200], [T.cut3 + 0.6, 260, 420, 300], [T.cut3 + 0.8, 1660, 420, 120]]);
    const tk = lin(l, 0.2, 0.4); if (tk > 0) { const s = tk < 1 ? 1.8 - 0.8 * eback(tk, 1.6) : 1; ctx.save(); ctx.translate(960, 660); ctx.rotate(-0.03); ctx.scale(s, s); smallTitle(ctx, t, CFG.title, 0, 0, 104, PAL.gold, 'center'); ctx.restore(); }
    nameAt(ctx, 960, 770, eo(lin(l, 0.4, 0.6)), 40, '#1a0838');
  }
  // 切鏡頭時白閃
  for (const ct of [T.cut1, T.cut2, T.cut3]) if (t >= ct && t < ct + 0.08) flash(ctx, (1 - (t - ct) / 0.08) * 0.6, '#fff');
  ctx.restore();
}
VARS.g50[2] = { name: '擲骰ゾロ目', fn: vDice, dur: 7.0 };
VARS.g50[3] = { name: '流星墜落', fn: vMeteor, dur: 7.0 };
VARS.g50[4] = { name: '演唱會轉播', fn: vConcert, dur: 7.0 };

// ---------------- 超大 1：保留變化＋機關合體 ----------------
let CREST = null;
const _lvaBase7 = window.loadVarAssets;
window.loadVarAssets = async function () { await _lvaBase7(); const im = await load(window.DEF_CREST || '../assets/crest.png'); CREST = im ? trimmed(im) : null; };
const GM_T = { hold: 0.3, chg: [0.75, 1.25, 1.75, 2.25, 2.85], fly: 3.3, gattai: 3.85, girl: 4.15 };
const HOLD_COL = [['#ffffff', '#c8c8d8'], ['#5fb0ff', '#1a5ad0'], ['#6aee6a', '#119a3a'], ['#ff4a5a', '#b0102a'], ['#ffd84a', '#c87a00']];
function holdIcon(ctx, x, y, r, lv, t) {   // 保留圖示：白→藍→綠→紅→金→虹
  ctx.save(); ctx.translate(x, y);
  if (lv >= 5) { const g = ctx.createLinearGradient(-r, -r, r, r); for (let i = 0; i <= 6; i++) g.addColorStop(i / 6, `hsl(${(i * 60 + t * 300) % 360},100%,60%)`); ctx.fillStyle = g; }
  else { const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 0, 0, 0, r); g.addColorStop(0, HOLD_COL[lv][0]); g.addColorStop(1, HOLD_COL[lv][1]); ctx.fillStyle = g; }
  ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill(); ctx.lineWidth = r * 0.12; ctx.strokeStyle = '#2b1a3a'; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.beginPath(); ctx.ellipse(-r * 0.32, -r * 0.36, r * 0.3, r * 0.18, -0.6, 0, 7); ctx.fill();
  ctx.restore();
}
function vGimmick(ctx, t) {
  if (!CREST) return;
  const D = CFG.dur, T = GM_T, out = ei(lin(t, D - 0.5, D - 0.05)), app = eo(lin(t, 0, 0.3)), done = t >= T.gattai;
  let lv = 0; T.chg.forEach((c) => { if (t >= c) lv++; });
  ctx.save(); ctx.globalAlpha = app * (1 - out);
  if (!done) { const g = ctx.createRadialGradient(960, 520, 0, 960, 520, 1200); g.addColorStop(0, ['#2a2a4a', '#123a7a', '#0e5a2e', '#7a0a1e', '#7a4a00', '#5a1a7a'][lv]); g.addColorStop(1, '#05030c'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    if (lv >= 3) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha *= 0.5; speedLines(ctx, 960, 900, 50, 300, lv >= 5 ? `hsla(${(t * 300) % 360},100%,70%,0.4)` : 'rgba(255,255,255,0.25)', Math.floor(t * 20), 0, 1); ctx.restore(); } }
  else { palBG(ctx, t, PAL.rainbow, 960, 470); }
  ctx.restore();
  // 保留圖示（下方 4 顆，最後一顆會變色）
  if (t < T.fly + 0.3) {
    const ha = (1 - lin(t, T.fly, T.fly + 0.3)) * app * (1 - out);
    ctx.save(); ctx.globalAlpha = ha; ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.beginPath(); ctx.roundRect(560, 860, 800, 130, 65); ctx.fill(); ctx.restore();
    for (let i = 0; i < 4; i++) { const x = 650 + i * 200, isLast = i === 3; let r = 46, l2 = 0;
      if (isLast) { const lc = T.chg[Math.max(0, lv - 1)], q = t - lc; l2 = lv; if (lv > 0 && q < 0.25) r *= 1 + 0.6 * Math.sin(q / 0.25 * Math.PI); r *= 1 + 0.12 * lv; if (lv >= 5) r *= 1 + 0.06 * Math.sin(t * 14); }
      ctx.save(); ctx.globalAlpha = ha; holdIcon(ctx, x, 925, r, l2, t); ctx.restore();
      if (isLast && lv > 0) { const q = t - T.chg[lv - 1]; if (q < 0.4) { ctx.save(); ctx.globalAlpha = ha; sparkBurst(ctx, x, 925, q, 12, 1 + lv * 0.3, lv >= 5 ? '#fff' : HOLD_COL[Math.min(4, lv)][0]); ctx.restore(); } } }
    // 變色時的文字
    const labels = ['', 'チャンス', 'チャンス!', '激アツ!!', '超激アツ!!', '虹保留!!!'];
    if (lv > 0 && t < T.fly) { const q = t - T.chg[lv - 1], k = lin(q, 0, 0.12); ctx.save(); ctx.globalAlpha = ha; ctx.translate(960, 420); const s = (k < 1 ? 2 - eo(k) : 1) * (0.8 + lv * 0.12); ctx.scale(s, s); smallTitle(ctx, t, labels[lv], 0, 0, 120, lv >= 3 ? PAL.red : lv === 2 ? PAL.green : PAL.sky, 'center'); ctx.restore(); }
    for (const c of T.chg) if (t >= c && t < c + 0.1) flash(ctx, (1 - (t - c) / 0.1) * 0.25, '#fff');
  }
  // 機關：四塊從四個方向撞進來合體
  if (t >= T.fly) {
    const cw = 1240, ch = cw * CREST.height / CREST.width, cx = 960, cy = 470, k = Math.min(1, lin(t, T.fly, T.gattai)), e = k * k;
    const pieces = [[0, 0, 0.34, 1, -760, 0], [0.66, 0, 0.34, 1, 760, 0], [0.34, 0, 0.32, 0.5, 0, -640], [0.34, 0.5, 0.32, 0.5, 0, 640]];
    const pk = done ? Math.exp(-(t - T.gattai) * 8) : 0;
    ctx.save(); ctx.globalAlpha = 1 - out; ctx.translate((R(Math.floor(t * 60), 1) - 0.5) * pk * 30, (R(Math.floor(t * 60), 2) - 0.5) * pk * 30);
    if (done) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; godRays(ctx, cx, cy, 16, 'rgba(255,255,255,0.22)', t * 0.6, 1800, 0.4, 16); ctx.filter = 'blur(40px)'; ctx.fillStyle = `hsla(${(t * 200) % 360},100%,70%,0.5)`; ctx.beginPath(); ctx.ellipse(cx, cy, cw * 0.45, ch * 0.5, 0, 0, 7); ctx.fill(); ctx.restore(); }
    for (const [sx, sy, sw, sh, dx, dy] of pieces) {
      const ox = dx * (1 - e), oy = dy * (1 - e), x0 = cx - cw / 2 + sx * cw, y0 = cy - ch / 2 + sy * ch;
      ctx.drawImage(CREST, sx * CREST.width, sy * CREST.height, sw * CREST.width, sh * CREST.height, x0 + ox, y0 + oy, sw * cw + 1, sh * ch + 1);
    }
    ctx.restore();
    if (!done) { ctx.save(); ctx.globalAlpha = lin(t, T.fly + 0.2, T.fly + 0.4); ctx.translate(1600, 960); smallTitle(ctx, t, '合体!!', 0, 0, 120, PAL.gold, 'center'); ctx.restore(); }
  }
  if (done) {
    const l = t - T.gattai;
    for (let i = 0; i < 3; i++) { const q = (l - i * 0.08) / 0.7; if (q < 0 || q > 1) continue; ctx.save(); ctx.globalAlpha = (1 - q) * (1 - out); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 26 * (1 - q) + 3; ctx.beginPath(); ctx.arc(960, 470, 200 + 1200 * eo(q), 0, 7); ctx.stroke(); ctx.restore(); }
    coinFountain(ctx, t, T.gattai, T.gattai + 2.4, 140);
    const gk = lin(t, T.girl, T.girl + 0.35); if (GIRL && gk > 0) { const k = eback(gk, 1.6); ctx.save(); ctx.globalAlpha = 1 - out; ctx.translate(960, 640); ctx.scale(k, k); neonOutline(ctx, GIRL_SIL, 0, 0, 820, t, 0); drawImg(ctx, GIRL, 0, 0, 820, 0); ctx.restore(); }
    if (l > 0.5) endBlock(ctx, t, l - 0.5, out, 400, 820, { size: 104, count: [1540, 820], name: [400, 940], csize: 180 });
    flash(ctx, (1 - lin(t, T.gattai, T.gattai + 0.2)) * 0.8, '#fff');
  }
}
VARS.g50[1] = { name: '保留變化＋機關合體', fn: vGimmick, dur: 7.0 };

// ======================= 第六批：贈訂頂級（g100） =======================
function bustSafe(ctx, x, y, r, t) {   // 彩虹／頂級配色沒有 drawBust 要的色票，畫頭像時暫借金色
  const keep = CFG.pal; if (!PAL[keep] || !PAL[keep].fill) CFG.pal = 'gold'; try { drawBust(ctx, x, y, r, t); } finally { CFG.pal = keep; }
}
function fakeNotice(ctx, t) {   // 開頭的「普通小通知」（之後被倒帶）
  const k = eo5(lin(t, 0, 0.3)); ctx.save(); ctx.translate(-700 * (1 - k), 0); ctx.fillStyle = 'rgba(20,16,36,0.92)'; ctx.beginPath(); ctx.roundRect(90, 790, 700, 170, 26); ctx.fill(); ctx.strokeStyle = '#8a7ad8'; ctx.lineWidth = 4; ctx.stroke();
  bustSafe(ctx, 190, 875, 62, t); ctx.font = "900 44px 'Noto Sans TC'"; ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.fillText(P.name, 280, 850, 480); ctx.font = "700 32px 'Noto Sans TC'"; ctx.fillStyle = '#c8c0f0'; ctx.fillText(LX('notice1'), 280, 905, 480); ctx.restore();
}
let CLOCK_FACE = null, CLOCK_HOUR = null, CLOCK_MIN = null;
const CLOCK_GEO = { cx: 0.5, cy: 0.503, hour: [0.456, 0.864, 0.3], min: [0.46, 0.898, 0.42] };   // 鐘面中心；指針軸心位置與長度（鐘面高比例）
const _lvaBase8 = window.loadVarAssets;
window.loadVarAssets = async function () {
  await _lvaBase8();
  const L2 = async (k, f) => { const im = await load(window[k] || ('../assets/' + f)); return im ? trimmed(im) : null; };
  CLOCK_FACE = await L2('DEF_CLOCK_FACE', 'clock_face.png'); CLOCK_HOUR = await L2('DEF_CLOCK_HOUR', 'clock_hour.png'); CLOCK_MIN = await L2('DEF_CLOCK_MIN', 'clock_min.png');
};
function premiumEnd(ctx, t, l, out, girl = {}) {   // 頂級共用收尾：彩虹背景已畫好，這裡畫角色、翅膀、標題、份數、名字
  const gx = girl.x ?? 960, gy = girl.y ?? 600, gh = girl.h ?? 860;
  const gk = lin(l, 0.1, 0.55); if (GIRL && gk > 0) { const k = eback(gk, 1.4); ctx.save(); ctx.globalAlpha = 1 - out; wings(ctx, t, gx, gy - gh * 0.12, eo(gk), 1); ctx.translate(gx, gy); ctx.scale(k, k); neonOutline(ctx, GIRL_SIL, 0, 0, gh, t, 0); drawImg(ctx, GIRL, 0, 0, gh, 0); ctx.restore(); }
  const tk = lin(l, 0.5, 0.7); if (tk > 0) { const s = tk < 1 ? 2 - eback(tk, 1.6) : 1 + Math.sin(t * 5) * 0.02; ctx.save(); ctx.globalAlpha = 1 - out; ctx.translate(girl.tx ?? 960, girl.ty ?? 930); ctx.scale(s, s); smallTitle(ctx, t, CFG.title, 0, 0, 150, PAL.gold, 'center'); ctx.restore(); }
  ctx.save(); ctx.globalAlpha = 1 - out; bigCount(ctx, t, girl.cx ?? 1560, girl.cy ?? 420, 210, lin(l, 0.7, 0.9)); ctx.restore();
  nameAt(ctx, girl.nx ?? 960, girl.ny ?? 1035, eo(lin(l, 0.85, 1.05)) * (1 - out), 42, '#1a0838');
}

// ---------------- 頂級 1：時間逆轉 ----------------
const TR_T = { freeze: 0.5, rew: 0.9, slow: 3.0, stop: 3.6, burst: 3.9 };
function vRewind(ctx, t) {
  if (!CLOCK_FACE) return;
  const D = CFG.dur, T = TR_T, out = ei(lin(t, D - 0.5, D - 0.05)), app = eo(lin(t, 0, 0.25)), done = t >= T.burst;
  ctx.save(); ctx.globalAlpha = app * (1 - out);
  if (!done) {
    // 先是一張普通的小卡通知，然後畫面凍結、倒帶
    if (t < T.rew) { ctx.fillStyle = '#16122a'; ctx.fillRect(0, 0, W, H); fakeNotice(ctx, Math.min(t, T.freeze)); if (t > T.freeze) { ctx.fillStyle = `rgba(20,10,40,${0.6 * lin(t, T.freeze, T.rew)})`; ctx.fillRect(0, 0, W, H); } }
    else { const g = ctx.createRadialGradient(960, 540, 0, 960, 540, 1200); g.addColorStop(0, '#3a2a7a'); g.addColorStop(1, '#06031a'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      // 時間粒子往中心吸
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (let i = 0; i < 90; i++) { const a = R(i, 1) * 7 - t * (0.6 + R(i, 2)), q = (R(i, 3) + t * 0.6) % 1, r = 1100 * (1 - q); ctx.fillStyle = `rgba(200,220,255,${0.7 * q})`; ctx.fillRect(960 + Math.cos(a) * r, 540 + Math.sin(a) * r * 0.7, 4, 4); } ctx.restore();
      // 背景大羅馬數字環倒轉
      ctx.save(); ctx.translate(960, 540); ctx.rotate(-t * 1.4 * lin(t, T.rew, T.rew + 0.5)); ctx.font = "700 90px 'Noto Serif', serif"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(200,190,255,0.18)';
      ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'].forEach((n, i) => { ctx.save(); ctx.rotate(i * Math.PI / 6); ctx.fillText(n, 0, -760); ctx.restore(); }); ctx.restore(); }
    // VHS 倒帶介面
    if (t > T.freeze) { const k = lin(t, T.freeze, T.freeze + 0.1); hudText(ctx, '◀◀ REWIND', 90, 90, 54, '#ffffff', 'left', k * (Math.floor(t * 3) % 2 ? 1 : 0.6));
      ctx.save(); ctx.globalAlpha = 0.5 * k; for (let i = 0; i < 3; i++) { const y = (t * 900 + i * 380) % (H + 100) - 50; ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(0, y, W, 14 + i * 6); } ctx.restore(); }
  } else { palBG(ctx, t, PAL.premium, 960, 500); }
  ctx.restore();
  // 大時鐘：倒轉越來越快，再急停在 XII
  if (t > T.rew - 0.1 && t < T.burst + 0.6) {
    const ck = eback(lin(t, T.rew - 0.1, T.rew + 0.35), 1.4), size = 760 * ck * (done ? 1 + 2.5 * eo(lin(t, T.burst, T.burst + 0.6)) : 1), ca = done ? 1 - lin(t, T.burst, T.burst + 0.6) : 1;
    const cw = CLOCK_FACE.width * size / CLOCK_FACE.height, cx = 960, cy = 540;
    let spin = 0; if (t > T.rew) { const u = lin(t, T.rew, T.slow); spin = -(u * u * 22 * Math.PI); if (t > T.slow) { const v = eo5(lin(t, T.slow, T.stop)); spin = -(22 * Math.PI) - v * 2 * Math.PI; } }
    const shake = t > T.rew && t < T.stop ? lin(t, T.rew, T.slow) * 8 : 0;
    ctx.save(); ctx.globalAlpha = ca * (1 - out); ctx.translate(cx + (R(Math.floor(t * 60), 4) - 0.5) * shake, cy + (R(Math.floor(t * 60), 5) - 0.5) * shake);
    ctx.drawImage(CLOCK_FACE, -cw * CLOCK_GEO.cx, -size * CLOCK_GEO.cy, cw, size);
    for (const [img, g, mul, ghost] of [[CLOCK_HOUR, CLOCK_GEO.hour, 1 / 12, 0], [CLOCK_MIN, CLOCK_GEO.min, 1, 1]]) {
      const hl = size * g[2] / (1 - (1 - g[1])), hh = size * g[2] / g[1] * 1, hw = img.width * hh / img.height;
      const n = ghost && t > T.rew + 0.5 && t < T.stop ? 4 : 0;
      for (let k = n; k >= 0; k--) { ctx.save(); ctx.globalAlpha *= k ? 0.18 : 1; ctx.rotate(spin * mul + k * 0.12 * (t < T.slow ? 1 : 0)); ctx.drawImage(img, -hw * g[0], -hh * g[1], hw, hh); ctx.restore(); }
    }
    ctx.restore();
    if (t >= T.stop && t < T.burst) { const k = lin(t, T.stop, T.stop + 0.1); ctx.save(); ctx.translate(960, 980); ctx.scale(1.6 - 0.6 * k, 1.6 - 0.6 * k); smallTitle(ctx, t, '0:00', 0, 0, 110, PAL.sky, 'center'); ctx.restore(); }
  }
  if (done) {
    const l = t - T.burst;
    ctx.save(); ctx.globalAlpha = 1 - out; ctx.globalCompositeOperation = 'lighter'; godRays(ctx, 960, 500, 18, 'rgba(255,255,255,0.2)', t * 0.4, 2000, 0.4, 16); ctx.restore();
    // 時鐘變成角色背後的光環
    const hk = eo(lin(l, 0.3, 0.8)); if (hk > 0) { const size = 900 * hk, cw = CLOCK_FACE.width * size / CLOCK_FACE.height; ctx.save(); ctx.globalAlpha = 0.85 * (1 - out); ctx.translate(960, 420); ctx.rotate(t * 0.2); ctx.drawImage(CLOCK_FACE, -cw / 2, -size / 2, cw, size); ctx.restore(); }
    fireworksAt(ctx, t, [[T.burst + 0.4, 300, 240, 30], [T.burst + 0.7, 1620, 220, 200], [T.burst + 1.0, 260, 520, 300], [T.burst + 1.3, 1660, 560, 120], [T.burst + 1.7, 960, 160, 60]]);
    coinFountain(ctx, t, T.burst, T.burst + 3.0, 180);
    premiumEnd(ctx, t, l, out, { y: 520, h: 760, ty: 955, cx: 1580, cy: 760, nx: 960, ny: 1042 });
    flash(ctx, (1 - lin(t, T.burst, T.burst + 0.25)) * 0.9, '#fff');
  }
}

// ---------------- 頂級 2：宇宙創世 ----------------
const CS_T = { beat: [0.5, 1.0, 1.4], bang: 1.75, galaxy: 2.4, form: 4.3 };
function vCosmos(ctx, t) {
  const D = CFG.dur, T = CS_T, out = ei(lin(t, D - 0.5, D - 0.05)), app = eo(lin(t, 0, 0.2)), banged = t >= T.bang, formed = t >= T.form;
  ctx.save(); ctx.globalAlpha = app * (1 - out);
  ctx.fillStyle = '#000005'; ctx.fillRect(0, 0, W, H);
  if (formed) { ctx.save(); ctx.globalAlpha *= lin(t, T.form, T.form + 0.5); palBG(ctx, t, PAL.premium, 960, 500); ctx.fillStyle = 'rgba(10,0,40,0.35)'; ctx.fillRect(0, 0, W, H); ctx.restore(); }
  // 創世前：一個光點心跳三下
  if (!banged) { let p = 0.3; T.beat.forEach((b) => { const l = t - b; if (l > 0) p += Math.exp(-l * 6) * 0.9; }); const r = 12 + 30 * p; ctx.save(); ctx.globalCompositeOperation = 'lighter'; const g = ctx.createRadialGradient(960, 540, 0, 960, 540, r * 6); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.15, 'rgba(255,240,200,0.8)'); g.addColorStop(1, 'rgba(120,80,255,0)'); ctx.fillStyle = g; ctx.fillRect(960 - r * 6, 540 - r * 6, r * 12, r * 12); ctx.restore(); }
  ctx.restore();
  if (banged) {
    const l = t - T.bang;
    // 爆炸粒子 → 漸漸被捲成螺旋星系
    const sw = lin(t, T.galaxy, T.galaxy + 1.1);
    ctx.save(); ctx.globalAlpha = 1 - out; ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 1100; i++) {
      const arm = i % 3, rr = Math.pow(R(i, 1), 0.7), a0 = R(i, 2) * Math.PI * 2, d0 = Math.min(1, l * 1.6) * 1100 * R(i, 3);
      const ga = arm * Math.PI * 2 / 3 + rr * 5.5 - t * 0.5 + (R(i, 4) - 0.5) * 0.6 * (1 - rr * 0.4), gd = 50 + rr * 560 + (R(i, 6) - 0.5) * 70;
      const x0 = 960 + Math.cos(a0) * d0, y0 = 540 + Math.sin(a0) * d0 * 0.8, x1 = 960 + Math.cos(ga) * gd, y1 = 520 + Math.sin(ga) * gd * 0.45;
      const x = x0 + (x1 - x0) * eio2(sw), y = y0 + (y1 - y0) * eio2(sw), hue = (200 + arm * 70 + rr * 80 + t * 20) % 360, s = 3 + 5 * R(i, 5) * (1 - rr * 0.5);
      ctx.fillStyle = `hsla(${hue},100%,${70 + 20 * (1 - rr)}%,${0.85 * (formed ? 1 - 0.5 * lin(t, T.form, T.form + 1) : 1)})`; ctx.fillRect(x, y, s, s);
    }
    if (sw > 0) { const g = ctx.createRadialGradient(960, 520, 0, 960, 520, 300); g.addColorStop(0, `rgba(255,250,230,${0.9 * sw})`); g.addColorStop(1, 'rgba(255,200,255,0)'); ctx.fillStyle = g; ctx.fillRect(660, 220, 600, 600); }
    ctx.restore();
    // 衝擊波
    for (let i = 0; i < 3; i++) { const q = (l - i * 0.12) / 1.0; if (q < 0 || q > 1) continue; ctx.save(); ctx.globalAlpha = (1 - q) * (1 - out); ctx.strokeStyle = `hsl(${(i * 80 + 200) % 360},100%,80%)`; ctx.lineWidth = 30 * (1 - q) + 3; ctx.beginPath(); ctx.arc(960, 540, 60 + 1500 * eo(q), 0, 7); ctx.stroke(); ctx.restore(); }
    // 誕生的行星
    const pk = lin(t, T.galaxy + 0.6, T.galaxy + 1.2);
    if (pk > 0) for (const [px, py, pr, hue, ring] of [[360, 260, 70, 20, 1], [1600, 300, 54, 200, 0], [1500, 820, 90, 300, 1], [300, 820, 46, 120, 0]]) { const k = eback(lin(pk, 0, 1), 1.6), r = pr * k; ctx.save(); ctx.globalAlpha = 1 - out; ctx.translate(px, py + Math.sin(t * 1.5 + px) * 10);
      if (ring) { ctx.strokeStyle = `hsl(${hue + 40},90%,75%)`; ctx.lineWidth = r * 0.12; ctx.beginPath(); ctx.ellipse(0, 0, r * 1.8, r * 0.45, -0.3, Math.PI, 0); ctx.stroke(); }
      const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 0, 0, 0, r); g.addColorStop(0, `hsl(${hue},90%,78%)`); g.addColorStop(1, `hsl(${hue},80%,45%)`); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = '#1a0838'; ctx.stroke();
      if (ring) { ctx.strokeStyle = `hsl(${hue + 40},90%,75%)`; ctx.lineWidth = r * 0.12; ctx.beginPath(); ctx.ellipse(0, 0, r * 1.8, r * 0.45, -0.3, 0, Math.PI); ctx.stroke(); } ctx.restore(); }
    if (t > T.galaxy && t < T.form) { ctx.save(); ctx.globalAlpha = lin(t, T.galaxy, T.galaxy + 0.3) * (1 - lin(t, T.form - 0.3, T.form)); ctx.translate(960, 960); smallTitle(ctx, t, '新しい宇宙が生まれる…', 0, 0, 64, PAL.sky, 'center'); ctx.restore(); }
    flash(ctx, (1 - lin(t, T.bang, T.bang + 0.3)) * 0.95, '#fff');
  }
  if (formed) { const l = t - T.form; premiumEnd(ctx, t, l, out, { y: 560, h: 820, ty: 950, cx: 1580, cy: 600, nx: 960, ny: 1040 }); flash(ctx, (1 - lin(t, T.form, T.form + 0.2)) * 0.7, '#fff'); }
}

// ---------------- 頂級 3：巨大化 ----------------
const GI_T = { appear: 0.5, grow0: 1.6, grow1: 3.4 };
function cityLayer(ctx, t, k, lit) {   // 夜景城市（平塗剪影＋窗戶）
  for (let i = 0; i < 16; i++) {
    const w = 110 + R(i, 1) * 90, x = i * 125 - 40 + R(i, 2) * 30, h = 260 + R(i, 3) * 380, y = 1080 - h;
    ctx.fillStyle = `rgb(${30 + i % 3 * 8},${24 + i % 2 * 6},${70 + i % 4 * 10})`; ctx.fillRect(x, y, w, h + 10); ctx.strokeStyle = '#0a0620'; ctx.lineWidth = 4; ctx.strokeRect(x, y, w, h + 10);
    for (let wy = y + 24; wy < 1060; wy += 40) for (let wx = x + 16; wx < x + w - 20; wx += 30) { const on = R(i * 97 + wx, wy) < 0.25 + 0.7 * lit; ctx.fillStyle = on ? (R(wx, wy + i) < 0.5 ? '#ffe28a' : '#ffb0e0') : '#1a1240'; ctx.fillRect(wx, wy, 16, 22); }
    if (i % 4 === 1 && lit > 0.5) { ctx.fillStyle = '#05030c'; ctx.fillRect(x + 8, y + 30, w - 16, 90); ctx.save(); ctx.beginPath(); ctx.rect(x + 12, y + 34, w - 24, 82); ctx.clip(); palBG(ctx, t, PAL.premium, x + w / 2, y + 75); smallTitle(ctx, t, '×' + CFG.n, x + w / 2, y + 76, 44, PAL.gold, 'center'); ctx.restore(); }
  }
}
function vGiant(ctx, t) {
  const D = CFG.dur, T = GI_T, out = ei(lin(t, D - 0.5, D - 0.05)), app = eo(lin(t, 0, 0.3)), gk = eio2(lin(t, T.grow0, T.grow1)), grown = t >= T.grow1;
  const sh = t > T.grow0 && t < T.grow1 + 0.4 ? 10 * (grown ? Math.exp(-(t - T.grow1) * 6) : 0.5 + 0.5 * gk) : 0;
  ctx.save(); ctx.globalAlpha = app * (1 - out); ctx.translate((R(Math.floor(t * 60), 1) - 0.5) * sh, (R(Math.floor(t * 60), 2) - 0.5) * sh);
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, grown ? '#4a1a8a' : '#0a0830'); g.addColorStop(1, grown ? '#ff7ab8' : '#3a1a5a'); ctx.fillStyle = g; ctx.fillRect(-40, -40, W + 80, H + 80);
  if (grown) { ctx.save(); ctx.globalAlpha *= lin(t, T.grow1, T.grow1 + 0.5); palBG(ctx, t, PAL.premium, 960, 380); ctx.fillStyle = 'rgba(20,0,50,0.3)'; ctx.fillRect(-40, -40, W + 80, H + 80); ctx.restore(); }
  for (let i = 0; i < 80; i++) { ctx.fillStyle = `rgba(255,255,240,${0.5 * R(i, 3)})`; ctx.fillRect(R(i, 1) * W, R(i, 2) * 500, 3, 3); }
  // 探照燈
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.filter = 'blur(10px)'; for (let i = 0; i < 4; i++) { const x = 250 + i * 470, a = -Math.PI / 2 + Math.sin(t * 1.3 + i * 1.7) * 0.5 * (grown ? 0.4 : 1); ctx.save(); ctx.translate(x, 1080); ctx.rotate(a + Math.PI / 2); const lg = ctx.createLinearGradient(0, 0, 0, -1300); lg.addColorStop(0, `rgba(255,240,200,${0.35 + 0.2 * gk})`); lg.addColorStop(1, 'rgba(255,240,200,0)'); ctx.fillStyle = lg; ctx.beginPath(); ctx.moveTo(-20, 0); ctx.lineTo(20, 0); ctx.lineTo(160, -1300); ctx.lineTo(-160, -1300); ctx.fill(); ctx.restore(); } ctx.restore();
  // 角色：從街上小小的，到比大樓還高
  if (GIRL) { const h0 = 180, h1 = 1900, gh = h0 + (h1 - h0) * gk, gy = 1060 - gh / 2 + (300 - FACE.y * h1 + h1 - 1060) * gk, gx = 960;
    const ak = lin(t, T.appear, T.appear + 0.3); if (ak > 0) { ctx.save(); ctx.globalAlpha = ak * (1 - out); if (gk > 0) neonOutline(ctx, GIRL_SIL, gx, gy, gh, t, 0); drawImg(ctx, GIRL, gx, gy, gh, 0); ctx.restore(); } }
  cityLayer(ctx, t, gk, lin(t, T.grow0, T.grow1));
  ctx.restore();
  if (t > T.grow0 && t < T.grow1) { ctx.save(); ctx.globalAlpha = Math.floor(t * 8) % 2 ? 1 : 0.55; ctx.translate(960, 180); const s = 0.8 + 0.4 * gk; ctx.scale(s, s); smallTitle(ctx, t, 'ゴゴゴゴ…', 0, 0, 110, PAL.red, 'center'); ctx.restore(); }
  if (t > T.appear + 0.2 && t < T.grow0) { ctx.save(); ctx.globalAlpha = lin(t, T.appear + 0.2, T.appear + 0.4); ctx.translate(1180, 760); ctx.rotate(0.05); smallTitle(ctx, t, '…あれ?', 0, 0, 60, PAL.sky, 'center'); ctx.restore(); }
  if (grown) { const l = t - T.grow1;
    fireworksAt(ctx, t, [[T.grow1 + 0.2, 300, 220, 30], [T.grow1 + 0.5, 1620, 200, 200], [T.grow1 + 0.9, 260, 480, 300], [T.grow1 + 1.2, 1660, 480, 120]]);
    const tk = lin(l, 0.3, 0.5); if (tk > 0) { const s = tk < 1 ? 2 - eback(tk, 1.6) : 1; ctx.save(); ctx.globalAlpha = 1 - out; ctx.translate(430, 200); ctx.rotate(-0.06); ctx.scale(s, s); smallTitle(ctx, t, CFG.title, 0, 0, 130, PAL.gold, 'center'); ctx.restore(); }
    ctx.save(); ctx.globalAlpha = 1 - out; bigCount(ctx, t, 1520, 220, 200, lin(l, 0.45, 0.65)); ctx.restore();
    nameAt(ctx, 430, 320, eo(lin(l, 0.6, 0.8)) * (1 - out), 42, '#1a0838');
    flash(ctx, (1 - lin(t, T.grow1, T.grow1 + 0.2)) * 0.7, '#fff'); }
}

// ---------------- 頂級 4：全回轉 ----------------
const ZK_T = { spin: 0.9, stop: [3.0, 3.35, 3.7], all: 3.9 };
let _zkFace = null;
function zkFace() {   // 拉霸符號：角色大頭圓章
  const key = (GIRL ? GIRL.width : 0) + '|' + FACE.x + '|' + FACE.y; if (_zkFace && _zkFace.key === key) return _zkFace.c;
  const c = mk(260, 260), x = c.getContext('2d'); x.translate(130, 130); bustSafe(x, 0, 0, 115, 0); _zkFace = { key, c }; return c;
}
function vZenkaiten(ctx, t) {
  const D = CFG.dur, T = ZK_T, out = ei(lin(t, D - 0.5, D - 0.05)), app = eo(lin(t, 0, 0.3)), all = t >= T.all;
  ctx.save(); ctx.globalAlpha = app * (1 - out);
  if (!all) { const g = ctx.createRadialGradient(960, 520, 0, 960, 520, 1200); g.addColorStop(0, '#5a0a3a'); g.addColorStop(1, '#0a0210'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    if (t > T.spin) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (let h = 0; h < 6; h++) godRays(ctx, 960, 500, 6, `hsla(${(h * 60 + t * 240) % 360},100%,60%,0.1)`, t * 1.5 + h * 0.5, 1800, 0.35, 14); ctx.restore(); } }
  else palBG(ctx, t, PAL.premium, 960, 500);
  ctx.restore();
  // 機台框＋三個捲軸，全部都是同一個角色圖案在轉
  const fx = 960, fy = 470, rw = 300, rh = 600, gap = 34, sym = 200;
  ctx.save(); ctx.globalAlpha = 1 - out;
  ctx.fillStyle = '#1a0828'; ctx.beginPath(); ctx.roundRect(fx - 560, fy - 360, 1120, 720, 40); ctx.fill();
  ledFrameHue(ctx, t, (i) => (i * 12 + t * 400) % 360);
  ctx.lineWidth = 14; const fg = ctx.createLinearGradient(0, fy - 360, 0, fy + 360); fg.addColorStop(0, '#ffe08a'); fg.addColorStop(1, '#c87a00'); ctx.strokeStyle = fg; ctx.beginPath(); ctx.roundRect(fx - 560, fy - 360, 1120, 720, 40); ctx.stroke();
  for (let r = 0; r < 3; r++) {
    const x = fx + (r - 1) * (rw + gap), stopT = T.stop[r];
    let pos; if (t < T.spin) pos = 0; else if (t < stopT) { const u = t - T.spin; pos = u * 9 + u * u * 4; } else { const ps = (stopT - T.spin) * 9 + Math.pow(stopT - T.spin, 2) * 4; pos = Math.ceil(ps) + eback(lin(t, stopT, stopT + 0.25), 1.8) * 0 - (1 - eo(lin(t, stopT, stopT + 0.25))) * 0.3; if (t >= stopT + 0.25) pos = Math.ceil(ps); }
    ctx.save(); ctx.beginPath(); ctx.roundRect(x - rw / 2, fy - rh / 2, rw, rh, 18); ctx.clip(); ctx.fillStyle = '#fff6fb'; ctx.fillRect(x - rw / 2, fy - rh / 2, rw, rh);
    const spinning = t > T.spin && t < stopT, fr = pos % 1;
    for (let k = -2; k <= 2; k++) { const y = fy + (k + fr) * sym * 1.25; ctx.save(); ctx.globalAlpha = spinning ? 0.75 : 1; if (spinning) { ctx.translate(x, y); ctx.scale(1, 1.25); ctx.drawImage(zkFace(), -sym / 2, -sym / 2, sym, sym); } else ctx.drawImage(zkFace(), x - sym / 2, y - sym / 2, sym, sym); ctx.restore(); }
    const sh = ctx.createLinearGradient(0, fy - rh / 2, 0, fy + rh / 2); sh.addColorStop(0, 'rgba(0,0,0,0.45)'); sh.addColorStop(0.25, 'rgba(0,0,0,0)'); sh.addColorStop(0.75, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,0.45)'); ctx.fillStyle = sh; ctx.fillRect(x - rw / 2, fy - rh / 2, rw, rh);
    ctx.restore();
    if (t >= stopT && t < stopT + 0.3) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = `rgba(255,255,220,${0.6 * (1 - (t - stopT) / 0.3)})`; ctx.fillRect(x - rw / 2, fy - rh / 2, rw, rh); ctx.restore(); }
  }
  ctx.restore();
  if (t > T.spin && t < T.all) { ctx.save(); ctx.globalAlpha = Math.floor(t * 10) % 2 ? 1 : 0.6; ctx.translate(960, 950); smallTitle(ctx, t, t < T.stop[0] ? 'プレミアム…!?' : '全部そろう…!?', 0, 0, 90, PAL.red, 'center'); ctx.restore(); }
  if (all) {
    const l = t - T.all, zk = lin(l, 0, 0.15);
    if (l < 1.3) { const s = zk < 1 ? 3 - 2 * eo(zk) : 1 + Math.sin(t * 20) * 0.02; ctx.save(); ctx.globalAlpha = (1 - lin(l, 1.0, 1.3)) * (1 - out); ctx.translate(960, 470); ctx.rotate(-0.08); ctx.scale(s, s); smallTitle(ctx, t, '全回転!!', 0, 0, 260, PAL.gold, 'center'); ctx.restore(); }
    coinFountain(ctx, t, T.all, T.all + 3.0, 200);
    if (l > 1.1) { ctx.save(); ctx.globalAlpha = 1 - out; ctx.fillStyle = 'rgba(20,0,40,0.35)'; ctx.fillRect(0, 0, W, H); ctx.restore(); premiumEnd(ctx, t, l - 1.1, out, { y: 560, h: 820, ty: 950, cx: 1580, cy: 560, nx: 960, ny: 1040 }); }
    flash(ctx, (1 - lin(t, T.all, T.all + 0.2)) * 0.85, '#fff');
  }
}
VARS.g100[1] = { name: '時間逆轉', fn: vRewind, dur: 8.0 };
VARS.g100[2] = { name: '宇宙創世', fn: vCosmos, dur: 8.0 };
VARS.g100[3] = { name: '巨大化', fn: vGiant, dur: 8.0 };
VARS.g100[4] = { name: '全回轉', fn: vZenkaiten, dur: 8.0 };

// ======================= V2 共用核心：結尾版面／退場／鏡頭／版面偵錯 =======================
// 規則（2026-11-11 重製）：
//   1. 主角（道具或角色）至少佔畫面高度六成；角色結尾一律半身大圖，不放小小一隻全身。
//   2. 大標題一律用 heroTitle（跟原始版同一套立體字），名字與份數用 plateV2（深色底帶）。
//   3. 疊層順序固定：背景 → 遠景道具 → 角色 → 近景道具 → 標題 → 名牌 → 粒子 → 外框 → 閃光。
//   4. 退場一律把整個畫面畫進緩衝再做轉場（exitV2），不可以各元素自己淡出。
const eio = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const sstep = (x) => x * x * (3 - 2 * x);
const slamK = (k, big = 2.6, s = 1.5) => (k < 1 ? big - (big - 1) * eback(k, s) : 1);   // 由大砸到 1
const popK = (k, s = 2) => (k <= 0 ? 0 : k < 1 ? eback(k, s) : 1);                      // 由 0 彈到 1
const hitStop = (t, hits, d = 0.07) => { for (const h of hits) if (t >= h && t < h + d) return h; return t; };
const mixv = (a, b, k) => a + (b - a) * k;

// ---------- 版面偵錯：畫的時候順手登記「臉」和「字」的外框，檢查工具用來抓字壓臉、字出框 ----------
const DBG = { on: false, boxes: [] };
function dbgBox(ctx, kind, name, x0, y0, x1, y1) {
  if (!DBG.on || ctx.globalAlpha < 0.5) return;
  const m = ctx.getTransform(); let X0 = 1e9, Y0 = 1e9, X1 = -1e9, Y1 = -1e9;
  for (const [x, y] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) {
    const px = m.a * x + m.c * y + m.e, py = m.b * x + m.d * y + m.f;
    X0 = Math.min(X0, px); X1 = Math.max(X1, px); Y0 = Math.min(Y0, py); Y1 = Math.max(Y1, py);
  }
  DBG.boxes.push({ kind, name, x0: X0, y0: Y0, x1: X1, y1: Y1 });
}
function dbgBoxC(ctx, kind, name, cx, cy, w, h, rot = 0) {   // 以中心點、寬高、旋轉登記
  if (!DBG.on) return; ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot); dbgBox(ctx, kind, name, -w / 2, -h / 2, w / 2, h / 2); ctx.restore();
}
window.__dbgFrame = function (t) { DBG.on = true; DBG.boxes = []; try { draw(t); } finally { DBG.on = false; } return DBG.boxes; };

// ---------- 角色 ----------
const _silCache = new Map();
function silC(img, col) { let m = _silCache.get(img); if (!m) { m = {}; _silCache.set(img, m); } return m[col] || (m[col] = silhouette(img, col)); }
function outlineV2(ctx, img, cx, cy, h, rot, col, w = 12, n = 16) {
  const s = silC(img, col); for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; drawImg(ctx, s, cx + Math.cos(a) * w, cy + Math.sin(a) * w, h, rot); }
}
function girlV2(ctx, gx, gy, gh, t, o = {}) {   // o: rot, alpha, outline(false 關閉), neon(強制彩虹描邊)
  if (!GIRL) return; const rot = o.rot ?? 0.02, pal = PAL[CFG.pal] || PAL.gold;
  if (o.outline !== false) {
    if (o.neon ?? pal.rainbow) neonOutline(ctx, GIRL_SIL, gx, gy, gh, t, rot);
    else { outlineV2(ctx, GIRL_SIL, gx, gy, gh, rot, o.col || pal.edge[1], Math.max(8, gh * 0.008)); outlineV2(ctx, GIRL_SIL, gx, gy, gh, rot, '#fff', Math.max(4, gh * 0.0035), 10); }
  }
  drawImg(ctx, GIRL, gx, gy, gh, rot, o.alpha ?? 1);
  if (DBG.on) { const w = GIRL.width * gh / GIRL.height, fx = gx - w / 2 + FACE.x * w, fy = gy - gh / 2 + FACE.y * gh, r = FACE.s * gh * 0.5; dbgBox(ctx, 'face', 'girl', fx - r, fy - r * 0.85, fx + r, fy + r * 1.05); }
}
function facePos(gx, gy, gh) { const w = GIRL ? GIRL.width * gh / GIRL.height : gh * 0.66; return [gx - w / 2 + FACE.x * w, gy - gh / 2 + FACE.y * gh]; }
function mascotV2(ctx, t, k, x, y, h, flip = false) {
  const img = flip ? mascotFlip() : MASCOT; if (!img || k <= 0) return;
  const s = popK(k, 2.6), bob = Math.abs(Math.sin(t * 9 + (flip ? 1 : 0))) * -22, mr = (flip ? 0.1 : -0.1) + Math.sin(t * 9) * 0.07, pal = PAL[CFG.pal] || PAL.gold;
  if (pal.rainbow) neonOutline(ctx, img, x, y + bob, h * s, t + 0.3, mr); else { outlineV2(ctx, img, x, y + bob, h * s, mr, pal.edge[1], 9); outlineV2(ctx, img, x, y + bob, h * s, mr, '#fff', 4, 10); }
  drawImg(ctx, img, x, y + bob, h * s, mr);
}

// ---------- 文字 ----------
const EXT = { sky: ['#0a2a6a', '#103a8a'], blue: ['#061a5a', '#0a2a8a'], green: ['#063a1a', '#0a5a2a'], red: ['#4a0010', '#7a0020'], gold: ['#5a3000', '#7a4200'], rainbow: ['#2a0a50', '#4a1080'], premium: ['#2a0a50', '#4a1080'] };
const _tw = {};
function titleW(txt) { if (_tw[txt]) return _tw[txt]; g.save(); g.font = titleFont(txt); const w = g.measureText(txt).width; g.restore(); return (_tw[txt] = w); }
function heroTitle(ctx, t, x, y, k, o = {}) {   // 大標題：k 進場進度；o.maxW 自動縮到放得下
  if (k <= 0) return; const w0 = titleW(CFG.title) + 70, fit = Math.min(o.s ?? 1.05, (o.maxW ?? 1100) / w0), rot = o.rot ?? -0.05;
  const s = fit * slamK(k, o.big ?? 2.6) * (1 + (o.pk ?? 0) * 0.06);
  _titleNoFit = true; try { title3D(ctx, t, x, y, s, rot, o.depth ?? 16, o.ext || EXT[CFG.pal] || EXT.gold); } finally { _titleNoFit = false; }
  if (k >= 1) dbgBoxC(ctx, 'text', 'title', x, y, w0 * fit, 215 * fit, rot);
}
function plateV2(ctx, t, a, x, y, sc = 1.1) {   // 名字＋份數的深色底帶
  if (a <= 0 || sc <= 0) return; subLine(ctx, t, a, x, y - (1 - a) * 30, sc);
  if (a >= 1) dbgBoxC(ctx, 'text', 'plate', x - 10 * sc, y, 950 * sc, 190 * sc, -0.06);
}
function wordV2(ctx, txt, x, y, k, o = {}) {   // 演出中的大字（チャンス、LOCK ON 之類）：白邊＋深色外框；o.font 可換字型（Dela 缺字時用）
  if (k <= 0) return; const s = (o.s ?? 1) * (o.pop === false ? 1 : slamK(k, o.big ?? 2.2, 1.6)) * (1 + (o.beat ?? 0));
  ctx.save(); ctx.globalAlpha *= o.a ?? 1; ctx.translate(x, y); ctx.rotate(o.rot ?? -0.05); ctx.scale(s, s);
  ctx.font = o.font || (curLang() === 'zh-TW' && DELA_MISSING.test(txt) ? "900 150px 'Noto Sans TC'" : "150px 'Dela Gothic One', 'Noto Sans TC'"); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  if (o.maxW) { const fit = Math.min(1, o.maxW / ((ctx.measureText(txt).width + 50) * (o.s ?? 1))); ctx.scale(fit, fit); }   /* 翻譯後變長就縮到放得下 */
  for (let i = o.depth ?? 8; i >= 1; i--) { ctx.strokeStyle = o.stroke || '#1a0838'; ctx.lineWidth = 40; ctx.strokeText(txt, i * 1.3, i * 2); }
  ctx.strokeStyle = o.stroke || '#1a0838'; ctx.lineWidth = 40; ctx.strokeText(txt, 0, 0); ctx.strokeStyle = '#fff'; ctx.lineWidth = 12; ctx.strokeText(txt, 0, 0);
  ctx.fillStyle = o.fill || '#ffe14a'; ctx.fillText(txt, 0, 0);
  ctx.save(); ctx.beginPath(); ctx.rect(-2000, -95, 4000, 80); ctx.clip(); ctx.globalAlpha *= 0.3; ctx.fillStyle = '#fff'; ctx.fillText(txt, 0, 0); ctx.restore();
  if (k >= 1 && o.box !== false) { const w = ctx.measureText(txt).width + 50; dbgBox(ctx, 'text', 'word:' + txt, -w / 2, -95, w / 2, 95); }
  ctx.restore();
}
function medalV2(ctx, t, x, y, k, pk = 0, sc = 1) {   // 金色星芒徽章「×N」
  if (k <= 0) return; const s = sc * (k < 1 ? 3 - 2 * eback(k, 1.6) : 1 + pk * 0.08);
  ctx.save(); ctx.translate(x, y); ctx.rotate(-0.14 + Math.sin(t * 3) * 0.04); ctx.scale(s, s);
  ctx.save(); ctx.rotate(t * 1.2); ctx.beginPath();
  for (let i = 0; i < 48; i++) { const r = i % 2 ? 132 : 164, a = i / 48 * Math.PI * 2; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
  ctx.closePath(); const gg = ctx.createRadialGradient(0, 0, 20, 0, 0, 164); gg.addColorStop(0, '#fff6c0'); gg.addColorStop(0.7, '#ffb21a'); gg.addColorStop(1, '#c76a00');
  ctx.fillStyle = gg; ctx.shadowColor = 'rgba(255,220,100,0.9)'; ctx.shadowBlur = 36; ctx.fill(); ctx.shadowBlur = 0; ctx.lineWidth = 5; ctx.strokeStyle = '#7a4200'; ctx.stroke(); ctx.restore();
  ctx.fillStyle = '#c4002a'; ctx.beginPath(); ctx.arc(0, 0, 116, 0, 7); ctx.fill(); ctx.strokeStyle = '#fff2a0'; ctx.lineWidth = 8; ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, 100, 0, 7); ctx.stroke();
  const ns = CFG.medalText || ('×' + CFG.n), fs = ns.length <= 3 ? 104 : Math.round(104 * 3.2 / ns.length);
  ctx.font = `${fs}px 'Dela Gothic One'`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  ctx.strokeStyle = '#3a0010'; ctx.lineWidth = 16; ctx.strokeText(ns, 0, 6);
  const fg = ctx.createLinearGradient(0, -50, 0, 56); fg.addColorStop(0, '#ffffff'); fg.addColorStop(0.45, '#fff2a0'); fg.addColorStop(1, '#ffb21a'); ctx.fillStyle = fg; ctx.fillText(ns, 0, 6);
  ctx.restore();
  if (k >= 1) dbgBoxC(ctx, 'text', 'medal', x, y, 250 * sc, 250 * sc);
}

// ---------- 鏡頭／特效 ----------
function camV2(ctx, cx, cy, z, rot = 0) { ctx.translate(cx, cy); ctx.scale(z, z); if (rot) ctx.rotate(rot); ctx.translate(-cx, -cy); }
function ringBurst(ctx, x, y, l, o = {}) {   // 衝擊波圓環
  const d = o.dur ?? 0.4; if (l < 0 || l > d) return; const p = l / d;
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = o.col || `rgba(255,255,230,${(1 - p) * (o.a ?? 0.9)})`; ctx.globalAlpha = 1 - p; ctx.lineWidth = (o.w ?? 40) * (1 - p) + 2;
  ctx.beginPath(); ctx.ellipse(x, y, (o.r0 ?? 120) + eo(p) * (o.r1 ?? 1300), ((o.r0 ?? 120) + eo(p) * (o.r1 ?? 1300)) * (o.sq ?? 0.62), o.rot ?? -0.08, 0, 7); ctx.stroke(); ctx.restore();
}
function dimBG(ctx, a, glow) {   // 中量用：不整個蓋掉直播畫面，只壓暗＋一團色光
  ctx.save(); ctx.fillStyle = `rgba(6,5,18,${0.62 * a})`; ctx.fillRect(-80, -80, W + 160, H + 160);
  if (glow) { const [x, y, r, col] = glow; const gr = ctx.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)'); ctx.globalAlpha = a; ctx.fillStyle = gr; ctx.fillRect(-80, -80, W + 160, H + 160); }
  ctx.restore();
}
function sparkleField(ctx, t, n, x0, y0, x1, y1, a = 1, cols = ['#fff', '#fff2a8']) {
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < n; i++) { const ph = (t * (0.7 + R(i, 1)) + R(i, 2)) % 1, s = Math.sin(ph * Math.PI); star4(ctx, x0 + R(i, 3) * (x1 - x0), y0 + R(i, 4) * (y1 - y0), 8 + s * (12 + R(i, 5) * 26), cols[i % cols.length], s * 0.9 * a); }
  ctx.restore();
}

function shardsV2(ctx, x, y, l, n = 28, cols = ['#fff6c0', '#ffd24a', '#ffffff']) {   // 暗底用的金色星屑（亮底用原本的 coins）
  if (l < 0 || l > 0.9) return; const p = l / 0.9;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < n; i++) { const a = R(i, 41) * Math.PI * 2, v = 500 + R(i, 42) * 900;
    star4(ctx, x + Math.cos(a) * v * l * (1 - p * 0.35), y + Math.sin(a) * v * l * 0.75 * (1 - p * 0.35) + 700 * l * l, (10 + R(i, 43) * 24) * (1 - p), cols[i % cols.length], 1 - p); }
  ctx.restore();
}
function rainbowBG2(ctx, t, cx = 560, cy = 470) {   // 彩虹放射背景（可指定光心、帶出血）
  const bg = ctx.createRadialGradient(cx, cy, 0, cx, cy, 1700);
  bg.addColorStop(0, '#fffbe0'); bg.addColorStop(0.12, '#ffe14a'); bg.addColorStop(0.35, '#ff5aa5'); bg.addColorStop(0.62, '#7a3cff'); bg.addColorStop(1, '#10073a');
  ctx.fillStyle = bg; ctx.fillRect(-80, -80, W + 160, H + 160);
  ctx.save(); ctx.globalCompositeOperation = 'overlay'; ctx.filter = 'blur(18px)'; const n = 36, rot = t * 0.35;
  for (let i = 0; i < n; i++) { ctx.fillStyle = `hsla(${(i * 360 / n + t * 120) % 360},100%,62%,${i % 2 ? 0.75 : 0.3})`; const a0 = rot + i / n * Math.PI * 2, a1 = a0 + Math.PI / n;
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a0) * 3200, cy + Math.sin(a0) * 3200); ctx.lineTo(cx + Math.cos(a1) * 3200, cy + Math.sin(a1) * 3200); ctx.fill(); }
  ctx.restore();
  speedLines(ctx, cx, cy, 90, 520, 'rgba(255,255,255,0.55)', Math.floor(t * 30), 0, 0.7);
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 46; i++) { const ph = (t * (1.2 + R(i, 1)) + R(i, 2)) % 1, s = Math.sin(ph * Math.PI); star4(ctx, R(i, 3) * W, R(i, 4) * H, 10 + s * (16 + R(i, 5) * 34), i % 3 ? '#fff' : '#fff2a8', s * 0.9); }
  ctx.restore();
}
// ---------- 退場：整個畫面一起收 ----------
function exitV2(ctx, k, f, render, kind = 'smear') {
  if (kind === 'smear') return exitSmear(ctx, k, f, render);
  bctx.setTransform(1, 0, 0, 1, 0, 0); bctx.globalAlpha = 1; bctx.globalCompositeOperation = 'source-over'; bctx.filter = 'none'; bctx.clearRect(0, 0, W, H); render(bctx);
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none'; ctx.clearRect(0, 0, W, H);
  if (kind === 'slice') {   // 斜切成條，上下交錯滑出
    const n = 10, sw = (W + 400) / n;
    for (let i = 0; i < n; i++) { const kk = ei(clamp(k * 1.5 - i * 0.045)), dir = i % 2 ? 1 : -1, x0 = -200 + i * sw;
      ctx.save(); ctx.beginPath(); ctx.moveTo(x0 + 160, 0); ctx.lineTo(x0 + sw + 160.5, 0); ctx.lineTo(x0 + sw - 159.5, H); ctx.lineTo(x0 - 160, H); ctx.closePath(); ctx.clip();
      ctx.drawImage(buf, dir * kk * -320, dir * kk * 1250); ctx.restore(); }
  } else if (kind === 'crt') {   // 映像管關機：壓成一條亮線再縮成一點
    const a = eio(lin(k, 0, 0.5)), b = eio(lin(k, 0.45, 0.95)), sy = Math.max(0.006, 1 - a), sx = Math.max(0.004, 1 - b);
    ctx.translate(CX, CY); ctx.scale(sx, sy); ctx.drawImage(buf, -CX, -CY);
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.55 * a * (1 - lin(k, 0.9, 1)); ctx.fillStyle = '#fff'; ctx.fillRect(-CX, -CY, W, H);
  } else if (kind === 'iris') {   // 圓形光圈收到臉上
    const [ix, iy] = exitV2.center || [CX, CY], r = Math.max(0.5, (1 - eio(k)) * 2300);
    ctx.beginPath(); ctx.arc(ix, iy, r, 0, 7); ctx.clip(); ctx.drawImage(buf, 0, 0);
    ctx.lineWidth = 14; ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.beginPath(); ctx.arc(ix, iy, Math.max(0.5, r - 7), 0, 7); ctx.stroke();
  } else {   // 'whip'：整個畫面往一側甩出去，帶殘影
    const e = ei(k), dx = (kind === 'whipL' ? -1 : 1) * e * (W + 500);
    for (let i = 5; i >= 0; i--) { ctx.globalAlpha = i ? 0.16 : 1; ctx.drawImage(buf, dx - (kind === 'whipL' ? -1 : 1) * i * 70 * Math.min(1, k * 4), 0); }
  }
  ctx.restore();
}
// 一支演出的骨架：前戲 pre(c, t) → 結尾 fin(c, m, t) → 退場
function runV2(ctx, t, o) {
  const D = CFG.dur, EX = D - (o.exit ?? 0.55);
  const scene = (c, tt) => {
    if (tt < o.T) o.pre(c, tt);
    else { o.fin(c, tt - o.T, tt); if (o.cut !== false) flash(c, (1 - lin(tt, o.T, o.T + 0.16)) * (o.cutA ?? 0.8), o.cutCol || '#fff'); }
  };
  if (t >= EX) exitV2(ctx, lin(t, EX, D - 0.02), Math.floor(t * 60), (c) => scene(c, t), o.exitKind);
  else scene(ctx, t);
}

// ---------- 結尾共用版面 ----------
const LAYS = {
  R: { girl: { x: 1400, h: 1650, from: 'right', rot: 0.02 }, title: { x: 650, y: 330, maxW: 1080, rot: -0.05 }, plate: { x: 660, y: 650, sc: 1.1 }, medal: { x: 250, y: 900, sc: 0.85 }, mascot: { x: 770, y: 935, h: 290 } },
  L: { girl: { x: 500, h: 1650, from: 'left', rot: -0.02 }, title: { x: 1270, y: 310, maxW: 1150, rot: -0.06 }, plate: { x: 1290, y: 640, sc: 1.1 }, medal: { x: 1000, y: 905, sc: 0.85 }, mascot: { x: 1690, y: 935, h: 300, flip: true } },
  C: { girl: { x: 960, h: 1650, from: 'below', rot: 0 }, title: { x: 960, y: 745, maxW: 1500, rot: -0.03 }, plate: { x: 960, y: 965, sc: 0.85 }, medal: { x: 330, y: 270, sc: 1 }, mascot: { x: 1640, y: 890, h: 320, flip: true } },
};
function finaleHero(ctx, m, t, o = {}) {   // 原本的結尾構圖（大標題＋名牌＋徽章）；其他構圖在 v2_fin.js
  const L = LAYS[o.lay || 'R'], hi = CFG.id === 'g25' || CFG.id === 'g50' || CFG.id === 'g100' || !!CFG.hi;
  const G = Object.assign({}, L.girl, o.girl), TT = Object.assign({}, L.title, o.title), PL = Object.assign({}, L.plate, o.plate);
  const MD = o.medal === false || (!hi && !o.medal) ? null : Object.assign({}, L.medal, o.medal);
  const MS = o.mascot === false || (!hi && !o.mascot) ? null : Object.assign({}, L.mascot, o.mascot);
  const T0 = o.tTitle ?? 0.32, pw = CFG.power ?? 1, pal = PAL[CFG.pal] || PAL.gold;
  const tick = o.ticker ?? (CFG.id === 'g50' || CFG.id === 'g100' || !!CFG.tick);   // 有上下跑馬燈時，下方的徽章和吉祥物往上讓
  // 角色高度：頭頂要留在上方外框（燈框、跑馬燈）下面，不要頂到畫面上緣
  if (G.y === undefined && G.h) G.y = (tick ? 150 : (o.led ?? hi) ? 100 : 66) + G.h / 2;
  if (tick && MD && !(o.medal && o.medal.y !== undefined) && MD.y > 800) { MD.y -= 66; MD.sc *= 0.9; if (!(o.plate && o.plate.y !== undefined)) PL.y -= 30; if (!(o.title && o.title.y !== undefined)) TT.y -= 20; } if (tick && MS && !(o.mascot && o.mascot.y !== undefined) && MS.y > 800) MS.y -= 60;
  const hits = [[0, 1], [T0, 0.9]]; if (MD) hits.push([T0 + 0.5, 0.6]); for (let b = T0 + 0.9; b < 5; b += 0.4) hits.push([b, 0.26]);
  const pk = decay(m, hits, 13);
  ctx.save();
  camV2(ctx, o.cam ? o.cam[0] : CX, o.cam ? o.cam[1] : CY, 1.014 + pk * 0.045 + Math.min(m, 5) * 0.005); shakeAt(ctx, t, (2 + pk * 24) * pw);
  if (o.bg) o.bg(ctx, m, t, pk); else if (pal.rainbow) rainbowBG2(ctx, t * 2.2, o.bgC ? o.bgC[0] : G.x - 120, o.bgC ? o.bgC[1] : 380); else { ctx.save(); ctx.translate(-30, -20); ctx.scale(1.03, 1.04); palBG(ctx, t, pal, G.x - 120, 360); ctx.restore(); }
  if (o.back) o.back(ctx, m, t, pk);
  // 角色
  const gk = lin(m, o.tGirl ?? 0.08, (o.tGirl ?? 0.08) + 0.36);
  if (gk > 0 && G.h) {
    const e = eo5(gk), dir = G.from === 'right' ? 1 : G.from === 'left' ? -1 : 0, gh = G.h * (1 + pk * 0.018);
    const gx = G.x + dir * (1 - e) * 1000, gy = G.y + (G.from === 'below' ? (1 - e) * 950 : 0) + Math.sin(t * 2.1) * 6;
    if (gk < 1 && dir) for (let i = 1; i <= 4; i++) drawImg(ctx, silC(GIRL_SIL, `hsl(${i * 70},100%,62%)`), gx + dir * i * 90 * (1 - gk), gy, gh, G.rot, 0.35);
    girlV2(ctx, gx, gy, gh, t, { rot: G.rot });
  }
  if (o.mid) o.mid(ctx, m, t, pk);
  // 標題（砸下的瞬間噴碎片、衝擊波）
  const tk = lin(m, T0, T0 + 0.18);
  if (m >= T0) { ctx.save(); ctx.translate(TT.x - 730, TT.y - 420); coins(ctx, m - T0 + T_HIT); ctx.restore(); ringBurst(ctx, TT.x, TT.y, m - T0, { r1: 1500 }); }
  heroTitle(ctx, t, TT.x, TT.y, tk, { maxW: TT.maxW, rot: TT.rot, pk, s: TT.s, depth: TT.depth });
  plateV2(ctx, t, eo(lin(m, T0 + 0.28, T0 + 0.48)), PL.x, PL.y, PL.sc);
  if (MD) medalV2(ctx, t, MD.x, MD.y, lin(m, T0 + 0.5, T0 + 0.68), pk, MD.sc);
  if (MS) mascotV2(ctx, t, lin(m, T0 + 0.7, T0 + 1.0), MS.x, MS.y, MS.h, MS.flip);
  if (o.front) o.front(ctx, m, t, pk);
  ctx.restore();
  if (o.confetti !== false) confetti(ctx, m, 0.05, o.confettiN ?? (hi ? 150 : 70), o.confetti || ['#ffe27a', '#fff6c0', '#ffffff', pal.edge ? pal.edge[1] : '#ff5aa5', '#ff5a8c'], 5);
  if (tick) { const e = 1 - eo5(lin(m, T0 + 0.2, T0 + 0.45)); if (m > T0 + 0.2) { tickerBand(ctx, t, 92 - e * 180, -1); tickerBand(ctx, t, H - 92 + e * 180, 1); } }
  if (o.led ?? hi) { ctx.save(); ctx.globalAlpha = lin(m, 0, 0.25); if (pal.rainbow) ledFrame(ctx, t); else ledFrameHue(ctx, t, (i) => ({ red: 0, blue: 205, sky: 200, green: 120 }[CFG.pal] ?? 38) + ((i * 7 + t * 80) % 20)); ctx.restore(); }
  if (m >= T0) flash(ctx, (1 - lin(m, T0, T0 + 0.1)) * 0.32, '#fff6d0');
}

// ---------- 字型預載：Google Fonts 的中日文字型是分片載入，第一次畫到才抓，會先用系統字型頂替（同一行兩種字體）。
// mkengine.py 會把所有原始檔裡出現過的字收進 window.__V2_TEXT，這裡一次載完。
const _lvaV2 = window.loadVarAssets;
window.loadVarAssets = async function () {
  if (_lvaV2) await _lvaV2();
  const s = (window.__V2_TEXT || '') + P.name;
  for (const f of ["150px 'Dela Gothic One'", "900 150px 'Noto Sans TC'", "700 40px 'Noto Sans TC'", "700 40px 'LXGW WenKai TC'"]) { try { await document.fonts.load(f, s); } catch (e) {} }
};

// 名字＋份數底帶（覆寫原版）：名字太長會自動縮字，不會衝出底帶
function subLine(ctx, t, a, X = 800, Y = 750, SC = 1.25) {
  if (a <= 0) return;
  ctx.save(); ctx.globalAlpha *= a; ctx.translate(X, Y); ctx.rotate(-0.06); ctx.scale(SC, SC);
  ctx.fillStyle = '#1a0838'; ctx.beginPath(); ctx.moveTo(-470, -80); ctx.lineTo(470, -96); ctx.lineTo(450, 86); ctx.lineTo(-490, 98); ctx.fill();
  ctx.fillStyle = '#ffe14a'; ctx.fillRect(-470, 82, 920, 8);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  ctx.font = "900 46px 'Noto Sans TC'"; const w1 = ctx.measureText(CFG.sub1).width, f1 = Math.min(1, 840 / w1);
  ctx.save(); ctx.translate(0, -42); ctx.scale(f1, f1); ctx.fillStyle = '#fff'; ctx.fillText(CFG.sub1, 0, 0); ctx.restore();
  ctx.font = "900 80px 'Noto Sans TC'"; const w2 = ctx.measureText(CFG.sub2).width, f2 = Math.min(1, 820 / w2);
  ctx.save(); ctx.translate(0, 40); ctx.scale(f2, f2); ctx.strokeStyle = '#fff'; ctx.lineWidth = 16; ctx.strokeText(CFG.sub2, 0, 0);
  const ag = ctx.createLinearGradient(0, -46, 0, 34); ag.addColorStop(0, '#fff3a0'); ag.addColorStop(0.5, '#ffb21a'); ag.addColorStop(0.52, '#ff7a00'); ag.addColorStop(1, '#ff3d8b');
  ctx.fillStyle = ag; ctx.fillText(CFG.sub2, 0, 0); ctx.restore();
  ctx.restore();
}

// ---------- 大標題字型：Dela Gothic One 缺的字（揪、閱、號…）整行改用 Noto Sans TC 900，不讓同一行出現兩種字體 ----------
const DELA_MISSING = /[揪閱號內]/;   // 內：斗內演出的標題（2026-11-25）
function titleFont(txt) { return DELA_MISSING.test(txt) ? "900 200px 'Noto Sans TC'" : "200px 'Dela Gothic One', 'Noto Sans TC'"; }
let _titleNoFit = false;   // heroTitle 自己會算縮放，不要再縮一次
function titleFit(x) { if (_titleNoFit) return 1; const av = 2 * Math.min(x - 40, W - 40 - x); return Math.min(1, av / ((titleW(CFG.title) + 70) * 1.08)); }
function titleText(ctx, t, x, y, s, rot) {   // 覆寫原版：字型依標題內容決定
  const txt = CFG.title, pal = PAL[CFG.pal]; s *= titleFit(x);
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s);
  ctx.font = titleFont(txt); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  ctx.shadowColor = pal.glow; ctx.shadowBlur = 40; ctx.strokeStyle = '#1a0838'; ctx.lineWidth = 56; ctx.strokeText(txt, 0, 0); ctx.shadowBlur = 0;
  const gold = ctx.createLinearGradient(0, -110, 0, 110); gold.addColorStop(0, '#fff6c0'); gold.addColorStop(0.45, '#ffb21a'); gold.addColorStop(0.55, '#c76a00'); gold.addColorStop(1, '#ffe27a');
  ctx.strokeStyle = gold; ctx.lineWidth = 34; ctx.strokeText(txt, 0, 0); ctx.strokeStyle = '#fff'; ctx.lineWidth = 10; ctx.strokeText(txt, 0, 0);
  ctx.fillStyle = palFill(ctx, -95, 95, t, pal); ctx.fillText(txt, 0, 0);
  ctx.save(); ctx.beginPath(); ctx.rect(-2000, -120, 4000, 95); ctx.clip(); ctx.globalAlpha = 0.35; ctx.fillStyle = '#fff'; ctx.fillText(txt, 0, 0); ctx.restore();
  const sw = ((t - 4.0) * 0.9) % 1.6; if (sw > 0 && sw < 1) { ctx.save(); ctx.globalCompositeOperation = 'source-atop'; const gx = -900 + sw * 1800, gr = ctx.createLinearGradient(gx - 120, 0, gx + 120, 0); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.85)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = gr; ctx.fillText(txt, 0, 0); ctx.restore(); }
  ctx.restore();
}
function title3D(ctx, t, x, y, s, rot, depth, col) {
  const f3 = titleFit(x);
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s * f3, s * f3);
  ctx.font = titleFont(CFG.title); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  for (let i = depth; i >= 1; i--) { ctx.strokeStyle = col[i % 2]; ctx.lineWidth = 56; ctx.strokeText(CFG.title, i * 1.4, i * 2.2); }
  ctx.restore(); titleText(ctx, t, x, y, s, rot);
}

// ======================= V2 訂閱／少量：小卡整體放大（原本字太小，直播畫面上讀不清楚） =======================
function scaledVar(fn, ax, ay, s0) { return (ctx, t) => { const s = typeof s0 === 'function' ? s0() : s0; ctx.save(); ctx.translate(ax, ay); ctx.scale(s, s); ctx.translate(-ax, -ay); fn(ctx, t); ctx.restore(); }; }
const nameUnits = () => Array.from(P.name).reduce((a, ch) => a + (ch.codePointAt(0) > 0x2E80 ? 1 : 0.55), 0);
for (const i of [1, 2, 3]) VARS.sub[i].fn = scaledVar(VARS.sub[i].fn, 0, H, 1.32);
VARS.sub[4].fn = scaledVar(VARS.sub[4].fn, W, H, () => (nameUnits() > 9 ? 1.0 : 1.18));   // 對話框往左長，名字太長就不放大，免得超出畫面
for (const i of [1, 2, 3, 4]) VARS.g1[i].fn = scaledVar(VARS.g1[i].fn, 0, H, 1.32);

// ======================= V2 大量（g10）：幸運大轉盤／鎖定掃描／VS 對決／號外 =======================
function redBG(ctx, t, cx, cy, dark = 0.15) {   // 紅色放射背景（帶出血，鏡頭晃動不露邊）
  ctx.save(); ctx.translate(-40, -30); ctx.scale(1.045, 1.06); palBG(ctx, t, PAL.red, cx, cy); ctx.restore();
  if (dark > 0) { ctx.fillStyle = `rgba(30,0,8,${dark})`; ctx.fillRect(-80, -80, W + 160, H + 160); }
}

// ---------------- 大量 1：幸運大轉盤 ----------------
function wheelV2(ctx, t, wx, wy, dia, o = {}) {   // o.ang 指定角度（結尾當背景慢轉）、o.stand/o.pointer 可關
  const STOP = WH_T.stop, won = t >= STOP, k = dia / 640;
  const ang = o.ang ?? wheelAngle(t), om = o.ang !== undefined ? 0 : Math.abs(wheelAngle(t) - wheelAngle(t - 1 / 60)) * 60;
  if (o.stand !== false) { const stH = dia * 0.93, stW = WHEEL_STAND.width * stH / WHEEL_STAND.height; ctx.drawImage(WHEEL_STAND, wx - stW / 2, wy - stH * WHEEL_GEO.hubY, stW, stH); }
  const ghosts = om > 200 ? 5 : 0;
  for (let q = ghosts; q >= 0; q--) { ctx.save(); ctx.globalAlpha *= q ? 0.2 : 1; ctx.translate(wx, wy); ctx.rotate((ang - q * om / 60 / (ghosts + 1)) * Math.PI / 180); ctx.drawImage(WHEEL_DISC, -dia / 2, -dia / 2, dia, dia); ctx.restore(); }
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < WHEEL_GEO.nB; i++) {   // 外圈跑燈；中獎後全部交替閃
    const a = (i / WHEEL_GEO.nB) * Math.PI * 2 + ang * Math.PI / 180 - Math.PI / 2, bx = wx + Math.cos(a) * dia * WHEEL_GEO.bulbR, by = wy + Math.sin(a) * dia * WHEEL_GEO.bulbR;
    const on = won ? ((Math.floor((t - STOP) * 10) + i) % 2 ? 1 : 0.3) : (Math.floor(t * 18) - i) % 4 === 0 ? 0.9 : 0; if (!on) continue;
    const r = 24 * k, gg = ctx.createRadialGradient(bx, by, 0, bx, by, r); gg.addColorStop(0, `rgba(255,250,210,${on})`); gg.addColorStop(1, 'rgba(255,190,80,0)'); ctx.fillStyle = gg; ctx.fillRect(bx - r, by - r, r * 2, r * 2);
  }
  ctx.restore();
  if (won && o.ang === undefined) { const l = t - STOP, a = (Math.floor(l * 8) % 2 ? 0.55 : 0.2) * (1 - lin(l, 1.2, 1.8));   // 中獎格閃白
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = `rgba(255,250,220,${a})`; ctx.beginPath(); ctx.moveTo(wx, wy); ctx.arc(wx, wy, dia * 0.43, -Math.PI / 2 - Math.PI / 8, -Math.PI / 2 + Math.PI / 8); ctx.fill(); ctx.restore(); }
  if (o.pointer !== false) { const f = (((ang + 90 + WHEEL_GEO.winA) % 45) + 45) % 45 / 45, flap = om > 900 ? Math.sin(t * 90) * 0.15 : -0.45 * Math.max(0, 1 - f * 5), pw = 96 * k, ph = WHEEL_PTR.height * pw / WHEEL_PTR.width;
    ctx.save(); ctx.translate(wx, wy - dia / 2 - ph * 0.35); ctx.rotate(flap); ctx.drawImage(WHEEL_PTR, -pw / 2, -ph * 0.3, pw, ph); ctx.restore(); }
  if (won) { const hk = lin(t, STOP + 0.12, STOP + 0.34); if (hk > 0) { const s = k * (hk < 1 ? 2 - eback(hk, 1.6) : 1); ctx.save(); ctx.translate(wx, wy); ctx.scale(s, s); ctx.beginPath(); ctx.arc(0, 0, 112, 0, 7); ctx.fillStyle = '#c8102e'; ctx.fill(); ctx.lineWidth = 8; ctx.strokeStyle = '#ffd34a'; ctx.stroke(); smallTitle(ctx, t, '×' + CFG.n, 0, 4, 92, PAL.gold, 'center'); ctx.restore(); } }
}
function v2RoulettePre(ctx, t) {
  const STOP = WH_T.stop, won = t >= STOP, app = eo(lin(t, 0, 0.3)), dia = 820, wx = 960, wy = 575 + (1 - eback(lin(t, 0.05, 0.5), 1.3)) * 1300;
  const zk = sstep(lin(t, 1.85, WH_T.slow + 0.2)) * (won ? 1 - eo(lin(t, STOP + 0.02, STOP + 0.25)) : 1), pk = decay(t, [[0.5, 0.5], [STOP, 1]], 9);
  ctx.save(); camV2(ctx, 960, mixv(540, wy - dia * 0.4, zk), 1.014 + 0.6 * zk + pk * 0.05); shakeAt(ctx, t, pk * 22 + (t > WH_T.slow && !won ? 3 : 0));
  ctx.save(); ctx.globalAlpha = app; redBG(ctx, t, 960, 540, won ? 0.12 : 0.42); ctx.restore();
  if (won) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; godRays(ctx, wx, wy, 16, `rgba(255,230,150,${0.24 * eo(lin(t, STOP, STOP + 0.3))})`, t * 0.5, 1900, 0.45, 16); ctx.restore(); }
  ctx.save(); ctx.shadowColor = 'rgba(40,0,10,0.5)'; ctx.shadowBlur = 50; ctx.shadowOffsetY = 20; wheelV2(ctx, t, wx, wy, dia); ctx.restore();
  ctx.restore();
  if (t > WH_T.slow + 0.05 && !won) wordV2(ctx, 'CHANCE!!', 960, 930, lin(t, WH_T.slow + 0.05, WH_T.slow + 0.2), { s: 1.0, fill: Math.floor(t * 10) % 2 ? '#ffe14a' : '#ffffff', beat: Math.sin(t * 28) * 0.03, rot: -0.04, stroke: '#4a0010' });
  if (won) { const l = t - STOP; ringBurst(ctx, wx, wy - dia * 0.4, l, { r1: 1500, dur: 0.45 }); coinFountain(ctx, t, STOP, STOP + 1.2, 70);
    wordV2(ctx, '大当り!!', 960, 900, lin(l, 0.02, 0.16), { s: 1.25, fill: '#ffd21a', rot: -0.05, stroke: '#4a0010' }); flash(ctx, (1 - lin(l, 0, 0.14)) * 0.6, '#fff3c0'); }
}
function v2RouletteFin(ctx, m, t) {   // 結尾：巨大數字（轉盤在角色背後）
  finaleV2(ctx, m, t, { style: 'count', bg: (c) => redBG(c, t, 500, 520, 0.05),
    back: (c, mm, tt, pk) => { const k = eo5(lin(mm, 0, 0.5)), fin = -90 - WHEEL_GEO.winA; c.save(); c.globalAlpha = 0.92; wheelV2(c, tt, 500 - (1 - k) * 300, 560, 1180 * (0.7 + 0.3 * k) * (1 + pk * 0.02), { ang: fin + mm * 16, stand: false, pointer: false }); c.restore();
      c.save(); c.globalCompositeOperation = 'lighter'; godRays(c, 500, 560, 16, 'rgba(255,236,170,0.16)', tt * 0.3, 1900, 0.4, 16); c.restore(); },
    mid: (c, mm) => coinFountain(c, mm, 0, 2.6, 110) });
}
function v2Roulette(ctx, t) { if (!WHEEL_DISC) return; runV2(ctx, t, { T: WH_T.stop + 0.5, exitKind: 'slice', pre: v2RoulettePre, fin: v2RouletteFin }); }

// ---------------- 大量 2：鎖定掃描 ----------------
const SC2 = { s0: 0.35, s1: 1.5, seek: 1.5, lock: 2.05, gx: 1380, gy: 895, gh: 1650 };
function hudGrid(ctx, t, a) {
  ctx.save(); ctx.fillStyle = `rgba(2,8,18,${0.86 * a})`; ctx.fillRect(-80, -80, W + 160, H + 160);
  ctx.globalAlpha = 0.16 * a; ctx.strokeStyle = HUD_C; ctx.lineWidth = 1; ctx.beginPath();
  for (let x = 0; x <= W; x += 80) { ctx.moveTo(x, 0); ctx.lineTo(x, H); } for (let y = (t * 40) % 80; y <= H; y += 80) { ctx.moveTo(0, y); ctx.lineTo(W, y); } ctx.stroke(); ctx.restore();
}
function reticleV2(ctx, x, y, sz, col, rot = 0, cross = true) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); brackets(ctx, 0, 0, sz, sz, sz * 0.22, col, 6);
  ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.globalAlpha *= 0.85; ctx.shadowColor = col; ctx.shadowBlur = 10; ctx.beginPath(); ctx.arc(0, 0, sz * 0.64, 0, 7);
  if (cross) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { ctx.moveTo(dx * sz * 0.52, dy * sz * 0.52); ctx.lineTo(dx * sz * 0.8, dy * sz * 0.8); }
  ctx.stroke(); ctx.setLineDash([10, 16]); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, sz * 0.74, 0, 7); ctx.stroke(); ctx.restore();
}
function hudStatus(ctx, t, txt, col, prog, a = 1) {
  hudText(ctx, txt, 90, 92, 50, col, 'left', a);
  ctx.save(); ctx.globalAlpha *= a; ctx.fillStyle = 'rgba(95,242,255,0.2)'; ctx.fillRect(90, 132, 560, 8); ctx.fillStyle = col; ctx.fillRect(90, 132, 560 * prog, 8); ctx.restore();
  for (let i = 0; i < 5; i++) hudText(ctx, ('0000' + Math.floor(R(i, Math.floor(t * 12)) * 65535).toString(16)).slice(-4).toUpperCase() + '  ' + (R(i + 9, Math.floor(t * 6)) * 99).toFixed(2), 90, 930 + i * 26 - 104, 20, col, 'left', 0.5 * a);
}
function v2ScanPre(ctx, t) {
  const S = SC2, app = eo(lin(t, 0, 0.3)), gy = S.gy + Math.sin(t * 2.1) * 6, G = girlGeo(S.gx, gy, S.gh);
  ctx.save(); camV2(ctx, G.fx, G.fy, 1.014 + 0.06 * sstep(lin(t, S.seek - 0.2, S.lock)));
  hudGrid(ctx, t, app);
  if (GIRL) {
    const scanY = -120 + (H + 240) * sstep(lin(t, S.s0, S.s1));
    drawImg(ctx, silC(GIRL_SIL, '#1d7fa0'), S.gx, gy, S.gh, 0, 0.6 * app);
    ctx.save(); ctx.beginPath(); ctx.rect(-80, -80, W + 160, scanY + 80); ctx.clip(); drawImg(ctx, GIRL, S.gx, gy, S.gh, 0, app); ctx.restore();
    if (t > S.s0 && t < S.s1 + 0.1) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; const gg = ctx.createLinearGradient(0, scanY - 110, 0, scanY + 6); gg.addColorStop(0, 'rgba(95,242,255,0)'); gg.addColorStop(1, 'rgba(95,242,255,0.75)'); ctx.fillStyle = gg; ctx.fillRect(S.gx - 620, scanY - 110, 1240, 116); ctx.fillStyle = '#d8fdff'; ctx.fillRect(S.gx - 620, scanY, 1240, 4); ctx.restore(); }
  }
  ctx.restore();
  if (t > 0.5) for (let i = 0; i < 3; i++) {   // 誘餌目標框
    const ph = t * (1.3 + i * 0.4) + i * 2, x = 300 + i * 250 + Math.sin(ph) * 130, y = 330 + i * 190 + Math.cos(ph * 1.3) * 90, a = (1 - lin(t, S.seek, S.lock - 0.2)) * lin(t, 0.5 + i * 0.2, 0.7 + i * 0.2);
    brackets(ctx, x, y, 150, 150, 30, HUD_C, 3, a); hudText(ctx, '?', x, y, 46, HUD_C, 'center', a * (Math.floor(t * 8 + i) % 2 ? 1 : 0.4));
  }
  if (G && t > S.seek - 0.45) {   // 準星衝向臉
    const k = eo5(lin(t, S.seek - 0.45, S.lock)), sz = mixv(680, G.fr * 2.0, k);
    reticleV2(ctx, mixv(520, G.fx, k), mixv(780, G.fy, k), sz, HUD_C, (1 - k) * 1.4 + Math.sin(t * 9) * 0.04 * (1 - k));
  }
  hudStatus(ctx, t, (t < S.seek ? 'SCANNING' : 'TARGET FOUND') + (Math.floor(t * 4) % 2 ? ' ...' : ''), HUD_C, Math.min(1, t / S.lock), app);
}
function v2ScanFin(ctx, m, t) {   // 結尾：轉播字幕條（HUD 資料列）
  const S = SC2, G = girlGeo(S.gx, S.gy, S.gh);
  finaleV2(ctx, m, t, { style: 'lower', tag: 'LOCK', cam: [G.fx, G.fy], tGirl: -1, tTitle: 0.42, confetti: false, girl: { x: S.gx, y: S.gy, h: S.gh, from: 'none', rot: 0 }, title: { x: 640, y: 250, maxW: 1060 },
    bg: (c, mm) => { redBG(c, t, G.fx, G.fy, 0.3); c.save(); c.globalAlpha = 0.5 * (1 - lin(mm, 0.1, 0.6)); hudGrid(c, t, 1); c.restore(); },
    back: (c, mm) => { for (let i = 0; i < 3; i++) ringBurst(c, G.fx, G.fy, mm - i * 0.08, { r1: 1500, dur: 0.6, sq: 1, w: 18, col: `rgba(255,${130 + i * 50},${130 + i * 40},1)` }); },
    front: (c, mm, tt, pk) => {
      const gyb = Math.sin(tt * 2.1) * 6; reticleV2(c, G.fx, G.fy + gyb, G.fr * 2.0 * (1 + 0.25 * Math.exp(-mm * 10)), HUD_R, 0, false);
      const lk = lin(mm, 0, 0.12); c.save(); c.translate(G.fx - 500, G.fy + 190); c.rotate(-0.04); c.scale(slamK(lk, 2.2), slamK(lk, 2.2)); c.globalAlpha = Math.floor(mm * 10) % 2 && mm < 0.6 ? 0.6 : 1;
      c.fillStyle = HUD_R; c.fillRect(-210, -48, 420, 96); c.strokeStyle = '#fff'; c.lineWidth = 5; c.strokeRect(-210, -48, 420, 96); hudText(c, 'LOCK ON', 0, 4, 66, '#fff', 'center'); c.restore();
      brackets(c, 640, 250, 1160, 300, 50, 'rgba(255,255,255,0.75)', 4, eo(lin(mm, 0.5, 0.8))); } });
  if (m < 0.5) { ctx.save(); ctx.globalAlpha = 0.3 * (1 - m / 0.5) * (Math.floor(m * 16) % 2); ctx.fillStyle = HUD_R; ctx.fillRect(0, 0, W, H); ctx.restore(); }
}
function v2Scan(ctx, t) { runV2(ctx, t, { T: SC2.lock, exitKind: 'crt', cutA: 0.55, cutCol: '#ffd0d0', pre: v2ScanPre, fin: v2ScanFin }); }

// ---------------- 大量 3：VS 對決 ----------------
const VS2 = { in: 0.15, vs: 0.6, clash: 0.95, push: 2.35, win: 2.6 };
function v2VersusPre(ctx, t) {
  const T = VS2, ink = eo5(lin(t, T.in, T.in + 0.35)), ten = lin(t, T.clash, T.push);
  let cx = 960 + Math.sin(Math.max(0, t - T.clash) * 9) * 46 * ten + Math.sin(Math.max(0, t - T.clash) * 23) * 14 * ten;
  if (t > T.push) cx += (W + 900 - cx) * ei(lin(t, T.push, T.win));
  const edge = (y) => cx + (y - 540) * 0.32, pk = decay(t, [[T.vs, 1], [T.clash, 0.5], [T.push, 0.8]], 10);
  ctx.save(); camV2(ctx, CX, CY, 1.02 + pk * 0.04 + ten * 0.03); shakeAt(ctx, t, pk * 22 + ten * 7);
  // 右（紅）：主播
  ctx.save(); ctx.globalAlpha = ink; const gr = ctx.createLinearGradient(W, 0, 960, H); gr.addColorStop(0, '#ff3a4a'); gr.addColorStop(1, '#4a0010'); ctx.fillStyle = gr; ctx.fillRect(-80, -80, W + 160, H + 160);
  speedLines(ctx, 1500, 420, 50, 420, 'rgba(255,220,220,0.28)', Math.floor(t * 20), 0, 1);
  if (GIRL) { const gx = 1500 + (1 - ink) * 1100 + Math.max(0, cx - 960) * 0.5; outlineV2(ctx, GIRL_SIL, gx, 880, 1560, -0.04, '#fff', 8); drawImg(ctx, GIRL, gx, 880, 1560, -0.04); }
  ctx.restore();
  // 左（藍）：贈訂者，用分界線裁切
  ctx.save(); ctx.beginPath(); ctx.moveTo(-90, -90); ctx.lineTo(edge(-90), -90); ctx.lineTo(edge(H + 90), H + 90); ctx.lineTo(-90, H + 90); ctx.closePath(); ctx.clip();
  ctx.globalAlpha = ink; const gl = ctx.createLinearGradient(0, 0, 960, H); gl.addColorStop(0, '#3a8aff'); gl.addColorStop(1, '#0a1450'); ctx.fillStyle = gl; ctx.fillRect(-80, -80, W + 160, H + 160);
  speedLines(ctx, 420, 480, 50, 420, 'rgba(210,230,255,0.28)', Math.floor(t * 20) + 50, 0, 1);
  if (MASCOT) { const mx = 450 - (1 - ink) * 1100 + Math.min(0, cx - 960) * 0.4 + (t > T.push ? (cx - 960) * 0.55 : 0), my = 560 + Math.abs(Math.sin(t * 10)) * -18 * ten; outlineV2(ctx, MASCOT, mx, my, 900, 0.08, '#fff', 8); drawImg(ctx, MASCOT, mx, my, 900, 0.08); }
  ctx.restore();
  ctx.save(); ctx.globalAlpha = ink; ctx.strokeStyle = '#fff'; ctx.lineWidth = 18; ctx.shadowColor = '#fff'; ctx.shadowBlur = 36; ctx.beginPath(); ctx.moveTo(edge(-90), -90); ctx.lineTo(edge(H + 90), H + 90); ctx.stroke(); ctx.restore();
  if (t > T.clash) for (let i = 0; i < 5; i++) { const y = 100 + ((t * 700 + i * 210) % 880); sparkBurst(ctx, edge(y), y, (t * 3 + i * 0.25) % 0.6, 9, 1.4, i % 2 ? '#bfe0ff' : '#ffd0c8'); }
  // 名牌（左下）
  const nk = eo5(lin(t, T.in + 0.2, T.in + 0.5));
  if (nk > 0) { ctx.save(); ctx.translate(-760 * (1 - nk), 0); ctx.fillStyle = 'rgba(5,10,40,0.88)'; ctx.beginPath(); ctx.moveTo(50, 880); ctx.lineTo(800, 880); ctx.lineTo(752, 1010); ctx.lineTo(2, 1010); ctx.fill(); ctx.fillStyle = '#5fd0ff'; ctx.fillRect(40, 1002, 720, 8);
    hudText(ctx, 'GIFTER', 96, 860, 30, '#8fc4ff'); ctx.font = "900 70px 'Noto Sans TC'"; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.fillText(P.name, 84, 946, 650); ctx.restore(); }
  // 集氣條＋份數
  if (t > T.clash) { const q = eo(ten), n = Math.max(1, Math.round(CFG.n * q)), a = eo(lin(t, T.clash, T.clash + 0.2));
    ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(70, 62, 780, 56); const bar = ctx.createLinearGradient(70, 0, 850, 0); bar.addColorStop(0, '#5fd0ff'); bar.addColorStop(1, '#ffffff'); ctx.fillStyle = bar; ctx.fillRect(76, 68, 768 * q, 44);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.strokeRect(70, 62, 780, 56); ctx.restore(); hudText(ctx, 'GIFT POWER', 76, 150, 30, '#bfe0ff', 'left', a);
    wordV2(ctx, '×' + n, 1010, 100, a, { s: 0.72, pop: false, fill: '#8fe0ff', rot: -0.04, beat: Math.sin(t * 30) * 0.03, stroke: '#061a5a', box: false }); }
  const vk = lin(t, T.vs, T.vs + 0.18);
  if (vk > 0) { const gg = ctx.createLinearGradient(0, -80, 0, 80); gg.addColorStop(0, '#fff6c0'); gg.addColorStop(0.5, '#ffc21a'); gg.addColorStop(1, '#e07800');
    wordV2(ctx, 'VS', edge(520) - 10, 520, vk, { s: 2.5, big: 3, fill: gg, rot: -0.12, beat: Math.sin(t * 30) * 0.02 * ten, stroke: '#3a1400', depth: 14, box: false });
    if (t < T.vs + 0.5) for (let i = 0; i < 5; i++) bolt(ctx, edge(520), 520, edge(520) + Math.cos(i * 1.4 + 0.4) * 640, 520 + Math.sin(i * 1.4 + 0.4) * 440, i + Math.floor(t * 30), 7, '#fff6c0'); }
  ctx.restore();
  if (t >= T.vs) flash(ctx, (1 - lin(t, T.vs, T.vs + 0.12)) * 0.5, '#fff');
}
function v2VersusFin(ctx, m, t) {   // 結尾：漫畫三分格（勝利特寫）
  finaleV2(ctx, m, t, { style: 'manga', mascot: {},
    bg: (c) => { c.save(); c.translate(-40, -30); c.scale(1.045, 1.06); palBG(c, t, PAL.gold, 960, 400); c.restore(); },
    panelBg: (c, tt) => { c.save(); c.translate(-40, -30); c.scale(1.045, 1.06); palBG(c, tt, PAL.gold, 430, 380); c.restore(); },
    front: (c, mm) => wordV2(c, LX('victory'), 420, 930, lin(mm, 0.12, 0.27), { s: 0.9, maxW: 700, big: 2.8, fill: '#ff3a4a', rot: -0.07, stroke: '#3a0010' }) });
}
function v2Versus(ctx, t) { runV2(ctx, t, { T: VS2.win, exitKind: 'whipR', pre: v2VersusPre, fin: v2VersusFin }); }

// ---------------- 大量 4：號外 ----------------
const NW2 = { land: 1.25, move: 2.7, PH: 1010 };
function newsMainV2(ctx, t, x, y, sc, rot) {
  const PH = NW2.PH, PW = PH * NEWS_PAPER.width / NEWS_PAPER.height;
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(sc, sc);
  ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 46; ctx.shadowOffsetY = 20; ctx.fillStyle = '#000'; ctx.fillRect(-PW / 2 + 6, -PH / 2 + 6, PW - 12, PH - 12); ctx.shadowColor = 'transparent';
  drawPaper(ctx, PW, PH, t, t >= NW2.land ? t - NW2.land : -1); ctx.restore();
}
function newsFlyV2(ctx, t) {   // 背景飛過的小報紙
  for (let i = 0; i < 14; i++) { const st = NW2.land + R(i, 1) * 3.2, q = (t - st) / 1.7; if (q < 0 || q > 1) continue;
    const ph = 190 + R(i, 2) * 170, pw = ph * NEWS_PAPER.width / NEWS_PAPER.height, x = -220 + (W + 440) * q * (0.7 + R(i, 3) * 0.6), y = 100 + R(i, 4) * 880 - Math.sin(q * 3) * 90;
    ctx.save(); ctx.globalAlpha = 0.85; ctx.translate(R(i, 5) > 0.5 ? x : W - x, y); ctx.rotate(q * (R(i, 6) - 0.5) * 9); ctx.drawImage(newsSmall(), -pw / 2, -ph / 2, pw, ph); ctx.restore(); }
}
function v2ExtraPre(ctx, t) {
  const T = NW2, app = eo(lin(t, 0, 0.25)), k = eo(lin(t, 0.15, T.land)), pk = decay(t, [[T.land, 1], [T.land + 0.35, 0.5]], 10);
  ctx.save(); camV2(ctx, CX, CY, 1.014 + pk * 0.05); shakeAt(ctx, t, pk * 26);
  ctx.save(); ctx.globalAlpha = app; redBG(ctx, t, 960, 540, 0.34); if (t > T.land) halftone(ctx, 0, 0, W, H, 'rgba(255,220,200,0.12)', t); ctx.restore();
  if (t > T.land) newsFlyV2(ctx, t);
  if (t < T.land) { ctx.save(); ctx.globalAlpha = 0.5 * k; speedLines(ctx, 960, 540, 70, 300 + 400 * k, 'rgba(255,255,255,0.7)', Math.floor(t * 30), 0, 1); ctx.restore(); }
  newsMainV2(ctx, t, 960, 540 + Math.sin(t * 1.6) * 5, 0.04 + 0.96 * k, (1 - k) * Math.PI * 7);
  ringBurst(ctx, 960, 540, t - T.land, { r1: 1500, dur: 0.45 });
  ctx.restore();
  if (t >= T.land) flash(ctx, (1 - lin(t, T.land, T.land + 0.12)) * 0.55, '#fff');
}
function v2ExtraFin(ctx, m, t) {
  finaleV2(ctx, m, t, { lay: 'R', tGirl: 0.12, tTitle: 0.5, girl: { x: 1320 }, title: { x: 1210, y: 735, maxW: 1180, rot: -0.04 }, plate: { x: 1230, y: 945, sc: 0.8 },
    bg: (c, mm) => { const e = eo5(lin(mm, 0, 0.45)); redBG(c, t, mixv(960, 1320, e), mixv(540, 420, e), mixv(0.34, 0.22, e)); halftone(c, 0, 0, W, H, 'rgba(255,220,200,0.12)', t); },
    back: (c) => newsFlyV2(c, t),
    mid: (c, mm) => { const e = eo5(lin(mm, 0, 0.45)); newsMainV2(c, t, mixv(960, 440, e), 540 + Math.sin(t * 1.6) * 5, 1 - 0.1 * e, -0.07 * e + Math.sin(t * 1.2) * 0.008); },
    front: (c, mm) => wordV2(c, LX('extra'), 1610, 175, lin(mm, 0.3, 0.44), { s: 0.82, maxW: 430, big: 2.6, fill: '#ffd21a', rot: 0.06, stroke: '#4a0010' }) });
}
function v2Extra(ctx, t) { if (!NEWS_PAPER) return; runV2(ctx, t, { T: NW2.move, cut: false, exitKind: 'smear', pre: v2ExtraPre, fin: v2ExtraFin }); }

VARS.g10[1] = { name: '幸運大轉盤', fn: v2Roulette, dur: 6.1 };
VARS.g10[2] = { name: '鎖定掃描', fn: v2Scan, dur: 5.4 };
VARS.g10[3] = { name: 'VS 對決', fn: v2Versus, dur: 5.6 };
VARS.g10[4] = { name: '號外', fn: v2Extra, dur: 5.8 };

// ======================= V2 頂級（g100）：時間逆轉／宇宙創世／巨大化／全回轉 =======================
// 頂級共用結尾：對稱構圖、光之翼、雙吉祥物、×N 徽章、PREMIUM 章、煙火、上下跑馬燈
function premiumFinV2(ctx, m, t, o = {}) {
  const st = !!o.style && o.style !== 'hero';   // 其他構圖：不套對稱版面的位置，也不放光之翼和左右吉祥物
  const base = { lay: 'C', tGirl: 0.1, tTitle: 0.62, bgC: [960, 420], confettiN: 210, mascot: false,
    girl: { x: 960, h: 1650, from: 'below' }, title: { x: 960, y: 640, maxW: 1500, s: 1.05, depth: 20 }, plate: { x: 960, y: 844, sc: 0.78 }, medal: { x: 320, y: 275, sc: 1.05 } };
  const merged = st ? Object.assign({ tGirl: 0.1, tTitle: 0.62, bgC: [960, 420], confettiN: 210, mascot: false }, o)
    : Object.assign({}, base, o, { girl: Object.assign({}, base.girl, o.girl), title: Object.assign({}, base.title, o.title), plate: Object.assign({}, base.plate, o.plate), medal: Object.assign({}, base.medal, o.medal) });
  const seal = o.seal || [1590, 268];
  finaleV2(ctx, m, t, Object.assign(merged, {
    back: (c, mm, tt, pk) => {
      if (o.back) o.back(c, mm, tt, pk);
      c.save(); c.globalCompositeOperation = 'lighter'; godRays(c, 960, 380, 18, 'rgba(255,255,255,0.2)', tt * 0.4, 2100, 0.4, 16); c.restore();
      fireworksAt(c, mm, [[0.4, 300, 250, 30], [0.7, 1620, 230, 200], [1.1, 620, 150, 300], [1.5, 1300, 160, 120], [1.9, 240, 520, 60], [2.3, 1680, 520, 260], [2.8, 960, 120, 180], [3.2, 420, 300, 330]]);
      if (!st && o.wings !== false) { c.save(); c.translate(960, (o.girl && o.girl.wy) || 450); c.scale(1.75, 1.75); wings(c, tt, 0, 0, eo(lin(mm, 0.15, 0.65)), 1); c.restore(); }
    },
    front: (c, mm, tt, pk) => {
      if (!st && o.twins !== false) { mascotV2(c, tt, lin(mm, 1.25, 1.55), 205, 810, 290); mascotV2(c, tt, lin(mm, 1.35, 1.65), 1715, 810, 290, true); }
      premiumSeal(c, tt, seal[0], seal[1], lin(mm, 1.45, 1.63), pk);
      if (o.front) o.front(c, mm, tt, pk);
    } }));
}

// ---------------- 頂級 1：時間逆轉 ----------------
function clockV2(ctx, cx, cy, size, spin, ghost = 0) {   // 鐘面＋時針分針（spin = 分針角度）
  const cw = CLOCK_FACE.width * size / CLOCK_FACE.height;
  ctx.save(); ctx.translate(cx, cy); ctx.drawImage(CLOCK_FACE, -cw * CLOCK_GEO.cx, -size * CLOCK_GEO.cy, cw, size);
  for (const [img, gq, mul, gh] of [[CLOCK_HOUR, CLOCK_GEO.hour, 1 / 12, 0], [CLOCK_MIN, CLOCK_GEO.min, 1, 1]]) {
    const hh = size * gq[2] / gq[1], hw = img.width * hh / img.height, n = gh ? ghost : 0;
    for (let k = n; k >= 0; k--) { ctx.save(); ctx.globalAlpha *= k ? 0.18 : 1; ctx.rotate(spin * mul + k * 0.12); ctx.drawImage(img, -hw * gq[0], -hh * gq[1], hw, hh); ctx.restore(); }
  }
  ctx.restore();
}
function v2RewindPre(ctx, t) {
  const T = TR_T, app = eo(lin(t, 0, 0.25)), rw = lin(t, T.rew, T.slow);
  let spin = 0; if (t > T.rew) { spin = -(rw * rw * 22 * Math.PI); if (t > T.slow) spin = -(22 * Math.PI) - eo5(lin(t, T.slow, T.stop)) * 2 * Math.PI; }
  const pk = decay(t, [[T.freeze, 0.5], [T.stop, 1]], 9);
  ctx.save(); camV2(ctx, 960, 560, 1.014 + 0.12 * sstep(rw) + pk * 0.04); shakeAt(ctx, t, pk * 18 + (t > T.rew && t < T.stop ? rw * 9 : 0));
  ctx.save(); ctx.globalAlpha = app;
  if (t < T.rew) { ctx.fillStyle = '#16122a'; ctx.fillRect(-80, -80, W + 160, H + 160); fakeNotice(ctx, Math.min(t, T.freeze)); if (t > T.freeze) { ctx.fillStyle = `rgba(20,10,40,${0.6 * lin(t, T.freeze, T.rew)})`; ctx.fillRect(-80, -80, W + 160, H + 160); } }
  else {
    const gg = ctx.createRadialGradient(960, 560, 0, 960, 560, 1300); gg.addColorStop(0, '#4a34a0'); gg.addColorStop(1, '#06031a'); ctx.fillStyle = gg; ctx.fillRect(-80, -80, W + 160, H + 160);
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (let i = 0; i < 110; i++) { const a = R(i, 1) * 7 - t * (0.6 + R(i, 2)), q = (R(i, 3) + t * 0.6) % 1, r = 1200 * (1 - q); star4(ctx, 960 + Math.cos(a) * r, 560 + Math.sin(a) * r * 0.7, 6 + 14 * q, '#cfe0ff', 0.75 * q); } ctx.restore();   // 時間粒子往中心吸
    ctx.save(); ctx.translate(960, 560); ctx.rotate(-t * 1.4 * lin(t, T.rew, T.rew + 0.5)); ctx.font = "700 110px 'Noto Serif', serif"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(200,190,255,0.2)';
    ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'].forEach((n, i) => { ctx.save(); ctx.rotate(i * Math.PI / 6); ctx.fillText(n, 0, -820); ctx.restore(); }); ctx.restore();
  }
  ctx.restore();
  if (t > T.rew - 0.1) { const ck = eback(lin(t, T.rew - 0.1, T.rew + 0.35), 1.4); ctx.save(); ctx.shadowColor = 'rgba(255,220,120,0.7)'; ctx.shadowBlur = 50 + 40 * rw; clockV2(ctx, 960, 560, 920 * ck, spin, t > T.rew + 0.5 && t < T.slow ? 4 : 0); ctx.restore();
    if (t >= T.stop) ringBurst(ctx, 960, 560, t - T.stop, { r0: 400, r1: 1100, dur: 0.4, sq: 1, w: 24 }); }
  ctx.restore();
  if (t > T.freeze) {   // 錄影帶倒帶介面
    const k = lin(t, T.freeze, T.freeze + 0.1); hudText(ctx, '◀◀ REWIND', 90, 96, 64, '#ffffff', 'left', k * (Math.floor(t * 3) % 2 ? 1 : 0.6));
    if (t < T.stop) { ctx.save(); ctx.globalAlpha = 0.5 * k; for (let i = 0; i < 4; i++) { ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(0, (t * 900 + i * 300) % (H + 100) - 50, W, 12 + i * 6); } ctx.restore(); }
    const c = Math.max(0, Math.round(100 * (1 - lin(t, T.rew, T.stop)))); hudText(ctx, `-0${Math.floor(c / 60)}:${String(c % 60).padStart(2, '0')}`, W - 90, 96, 64, '#ffffff', 'right', k);
  }
  if (t >= T.stop) wordV2(ctx, '0:00', 960, 560, lin(t, T.stop, T.stop + 0.12), { s: 1.35, big: 3, fill: '#bff4ff', rot: -0.04, stroke: '#0a1450', depth: 12 });
}
function v2RewindFin(ctx, m, t) {
  premiumFinV2(ctx, m, t, { wings: false, back: (c, mm, tt, pk) => { const k = eo5(lin(mm, 0, 0.6)); c.save(); c.globalAlpha = 0.95; c.translate(960, mixv(560, 430, k)); c.rotate(tt * 0.15); c.shadowColor = 'rgba(255,230,140,0.9)'; c.shadowBlur = 70; const size = mixv(2400, 1260, k) * (1 + pk * 0.02), cw = CLOCK_FACE.width * size / CLOCK_FACE.height; c.drawImage(CLOCK_FACE, -cw / 2, -size / 2, cw, size); c.restore(); coinFountain(c, mm, 0, 3.4, 190); } });
}
function v2Rewind(ctx, t) { if (!CLOCK_FACE) return; runV2(ctx, t, { T: TR_T.burst, cutA: 0.95, exitKind: 'crt', pre: v2RewindPre, fin: v2RewindFin }); }

// ---------------- 頂級 2：宇宙創世 ----------------
function galaxyV2(ctx, t, l, sw, a = 1, cy = 540) {   // 爆炸粒子 → 捲成三條旋臂的星系
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const e = sstep(sw);
  for (let i = 0; i < 1300; i++) {
    const arm = i % 3, rr = Math.pow(R(i, 1), 0.7), a0 = R(i, 2) * Math.PI * 2, d0 = Math.min(1, l * 1.6) * 1300 * R(i, 3);
    const ga = arm * Math.PI * 2 / 3 + rr * 5.5 - t * 0.5 + (R(i, 4) - 0.5) * 0.6 * (1 - rr * 0.4), gd = 60 + rr * 720 + (R(i, 6) - 0.5) * 80;
    const x0 = 960 + Math.cos(a0) * d0, y0 = cy + Math.sin(a0) * d0 * 0.8, x1 = 960 + Math.cos(ga) * gd, y1 = cy + Math.sin(ga) * gd * 0.5;
    const s = 4 + 9 * R(i, 5) * (1 - rr * 0.5);
    ctx.fillStyle = `hsla(${(200 + arm * 70 + rr * 80 + t * 20) % 360},100%,${70 + 20 * (1 - rr)}%,${0.85 * a})`; ctx.fillRect(x0 + (x1 - x0) * e, y0 + (y1 - y0) * e, s, s);
  }
  if (sw > 0) { const gg = ctx.createRadialGradient(960, cy, 0, 960, cy, 380); gg.addColorStop(0, `rgba(255,250,230,${0.9 * sw * a})`); gg.addColorStop(1, 'rgba(255,200,255,0)'); ctx.fillStyle = gg; ctx.fillRect(580, cy - 380, 760, 760); }
  ctx.restore();
}
function planetsV2(ctx, t, k) {
  if (k <= 0) return;
  for (const [px, py, pr, hue, ring] of [[330, 250, 84, 20, 1], [1630, 290, 62, 200, 0], [1560, 830, 104, 300, 1], [280, 830, 54, 120, 0]]) {
    const r = pr * eback(k, 1.6); ctx.save(); ctx.translate(px, py + Math.sin(t * 1.5 + px) * 10);
    const rg = (a0, a1) => { ctx.strokeStyle = `hsl(${hue + 40},90%,75%)`; ctx.lineWidth = r * 0.14; ctx.beginPath(); ctx.ellipse(0, 0, r * 1.8, r * 0.45, -0.3, a0, a1); ctx.stroke(); };
    if (ring) rg(Math.PI, 0);
    ctx.fillStyle = `hsl(${hue},85%,62%)`; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill(); ctx.save(); ctx.clip(); ctx.fillStyle = `hsl(${hue},80%,44%)`; ctx.beginPath(); ctx.arc(r * 0.35, r * 0.4, r * 0.95, 0, 7); ctx.fill(); ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.beginPath(); ctx.ellipse(-r * 0.35, -r * 0.4, r * 0.26, r * 0.16, -0.6, 0, 7); ctx.fill(); ctx.lineWidth = 5; ctx.strokeStyle = '#1a0838'; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.stroke();
    if (ring) rg(0, Math.PI); ctx.restore(); }
}
function v2CosmosPre(ctx, t) {
  const T = CS_T, app = eo(lin(t, 0, 0.2)), banged = t >= T.bang, l = t - T.bang, pk = decay(t, [...T.beat.map((b, i) => [b, 0.25 + i * 0.15]), [T.bang, 1]], 7);
  ctx.save(); camV2(ctx, 960, 540, 1.02 + pk * 0.07 + (banged ? 0.1 * (1 - eo(lin(l, 0, 1.2))) : 0.12 * lin(t, 0, T.bang))); shakeAt(ctx, t, pk * 26);
  ctx.fillStyle = `rgba(0,0,5,${app})`; ctx.fillRect(-80, -80, W + 160, H + 160);
  if (!banged) {   // 一個光點心跳三下，越跳越大
    let p = 0.3; T.beat.forEach((b, i) => { const q = t - b; if (q > 0) p += Math.exp(-q * 6) * (0.9 + i * 0.5); }); const r = 16 + 40 * p;
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; const gg = ctx.createRadialGradient(960, 540, 0, 960, 540, r * 6); gg.addColorStop(0, 'rgba(255,255,255,1)'); gg.addColorStop(0.15, 'rgba(255,240,200,0.8)'); gg.addColorStop(1, 'rgba(120,80,255,0)'); ctx.fillStyle = gg; ctx.fillRect(960 - r * 6, 540 - r * 6, r * 12, r * 12); star4(ctx, 960, 540, r * 3, '#fff', 0.9); ctx.restore();
    T.beat.forEach((b) => ringBurst(ctx, 960, 540, t - b, { r0: 30, r1: 500, dur: 0.4, sq: 1, w: 8, col: 'rgba(200,190,255,1)' }));
  } else {
    galaxyV2(ctx, t, l, lin(t, T.galaxy, T.galaxy + 1.1));
    for (let i = 0; i < 3; i++) ringBurst(ctx, 960, 540, l - i * 0.12, { r0: 60, r1: 1700, dur: 1.0, sq: 1, w: 34, col: `hsl(${(i * 80 + 200) % 360},100%,80%)` });
    planetsV2(ctx, t, lin(t, T.galaxy + 0.6, T.galaxy + 1.2));
  }
  ctx.restore();
  if (t > T.galaxy && t < T.form) { ctx.save(); ctx.globalAlpha = lin(t, T.galaxy, T.galaxy + 0.3) * (1 - lin(t, T.form - 0.3, T.form)); inkText(ctx, '新しい宇宙が、生まれる——', 960, 965, 70, '#e8f4ff', '#0a1450'); ctx.restore(); }
  if (banged) flash(ctx, (1 - lin(l, 0, 0.35)) * 0.95, '#fff');
}
function v2CosmosFin(ctx, m, t) {   // 結尾：漫畫三分格
  premiumFinV2(ctx, m, t, { style: 'manga', seal: [330, 846], mascot: {},
    bg: (c, mm) => { c.fillStyle = '#05021a'; c.fillRect(-80, -80, W + 160, H + 160); galaxyV2(c, t, 9, 1, 0.9, 540); } });
}
function v2Cosmos(ctx, t) { runV2(ctx, t, { T: CS_T.form, cutA: 0.75, exitKind: 'iris', pre: v2CosmosPre, fin: v2CosmosFin }); }

// ---------------- 頂級 3：巨大化 ----------------
function searchlights(ctx, t, a, swing = 1) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.filter = 'blur(10px)'; for (let i = 0; i < 4; i++) { ctx.save(); ctx.translate(250 + i * 470, 1090); ctx.rotate(Math.sin(t * 1.3 + i * 1.7) * 0.5 * swing); const lg = ctx.createLinearGradient(0, 0, 0, -1400); lg.addColorStop(0, `rgba(255,240,200,${a})`); lg.addColorStop(1, 'rgba(255,240,200,0)'); ctx.fillStyle = lg; ctx.beginPath(); ctx.moveTo(-20, 0); ctx.lineTo(20, 0); ctx.lineTo(170, -1400); ctx.lineTo(-170, -1400); ctx.fill(); ctx.restore(); } ctx.restore(); }
function skylineV2(ctx, t, o) {   // o: seed, n, prof(xc)→高度, cols, lit, boards, win
  const n = o.n, bw = (W + 200) / n;
  for (let i = 0; i < n; i++) {
    const w = bw * (0.82 + R(i, o.seed + 1) * 0.3), x = -100 + i * bw + R(i, o.seed + 2) * 20, h = o.prof(x + w / 2, i), y = 1080 - h;
    ctx.fillStyle = o.cols[i % o.cols.length]; ctx.fillRect(x, y, w, h + 20); ctx.strokeStyle = o.line; ctx.lineWidth = 4; ctx.strokeRect(x, y, w, h + 20);
    if (o.win) for (let wy = y + 22; wy < 1066; wy += 40) for (let wx = x + 16; wx < x + w - 22; wx += 30) { const on = R(i * 97 + Math.round(wx), Math.round(wy) + o.seed) < 0.25 + 0.7 * o.lit; ctx.fillStyle = on ? (R(Math.round(wx), Math.round(wy) + i) < 0.5 ? o.win[0] : o.win[1]) : o.win[2]; ctx.fillRect(wx, wy, 16, 22); }
    if (o.boards && o.boards.includes(i) && o.lit > 0.5 && h > 260) { ctx.fillStyle = '#05030c'; ctx.fillRect(x + 8, y + 30, w - 16, 96); ctx.save(); ctx.beginPath(); ctx.rect(x + 12, y + 34, w - 24, 88); ctx.clip(); rainbowBG2(ctx, t * 2.2, x + w / 2, y + 78); smallTitle(ctx, t, '×' + CFG.n, x + w / 2, y + 80, 46, PAL.gold, 'center'); ctx.restore(); }
  }
  ctx.fillStyle = o.line; ctx.fillRect(-100, 1072, W + 200, 100);
}
function cityFar(ctx, t, lit) {   // 角色後面：比較淡、比較高的一排
  skylineV2(ctx, t, { seed: 40, n: 19, lit: lit * 0.6, line: '#1a1446', cols: ['#2c2468', '#342a74', '#28205e'], win: ['#c9b46a', '#b98ac0', '#221a58'], prof: (xc, i) => 330 + R(i, 43) * 330 });
  ctx.fillStyle = 'rgba(60,40,120,0.35)'; ctx.fillRect(-100, 380, W + 200, 800);   // 空氣感：遠景壓淡
}
function cityNear(ctx, t, lit) {   // 角色前面：中間矮（一開始看得到角色）、兩側高
  skylineV2(ctx, t, { seed: 7, n: 16, lit, boards: [1, 3, 12, 14], line: '#0a0620', cols: ['#1e1846', '#241c50', '#1a1440', '#2a2058'], win: ['#ffe28a', '#ffb0e0', '#1a1240'],
    prof: (xc, i) => { const d = Math.min(1, Math.abs(xc - 960) / 760); return 120 + 40 * R(i, 9) + (300 + 240 * R(i, 10)) * Math.pow(d, 1.5); } });
}
const GI2 = { h0: 300, h1: 2050, faceY: 420 };
function giantGeo(gk) { const gh = GI2.h0 + (GI2.h1 - GI2.h0) * gk, gy = 1062 - gh / 2 + (GI2.faceY - FACE.y * GI2.h1 + GI2.h1 - 1062) * gk; return [gh, gy]; }
function v2GiantPre(ctx, t) {
  const T = GI_T, app = eo(lin(t, 0, 0.3)), gk = sstep(lin(t, T.grow0, T.grow1)), growing = t > T.grow0;
  ctx.save(); camV2(ctx, 960, 860, 1.03 + (1 - gk) * 0.3 * sstep(lin(t, 0.2, T.grow0))); shakeAt(ctx, t, growing ? 6 + 16 * gk : 0);
  ctx.save(); ctx.globalAlpha = app; const gg = ctx.createLinearGradient(0, 0, 0, H); gg.addColorStop(0, '#0a0830'); gg.addColorStop(1, '#3a1a5a'); ctx.fillStyle = gg; ctx.fillRect(-80, -80, W + 160, H + 160);
  for (let i = 0; i < 90; i++) { ctx.fillStyle = `rgba(255,255,240,${0.5 * R(i, 3)})`; ctx.fillRect(R(i, 1) * W, R(i, 2) * 560, 3, 3); }
  cityFar(ctx, t, lin(t, T.grow0, T.grow1)); searchlights(ctx, t, 0.35 + 0.2 * gk);
  if (GIRL) { const [gh, gy] = giantGeo(gk), ak = eback(lin(t, T.appear, T.appear + 0.3), 1.6); if (ak > 0) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; const sp = ctx.createRadialGradient(960, gy, 0, 960, gy, gh * 0.9); sp.addColorStop(0, `rgba(255,245,200,${0.4 * (1 - gk)})`); sp.addColorStop(1, 'rgba(255,245,200,0)'); ctx.fillStyle = sp; ctx.fillRect(960 - gh, gy - gh, gh * 2, gh * 2); ctx.restore();
    const hh = gh * ak, yy = 1062 - (1062 - gy) * ak; if (gk > 0) neonOutline(ctx, GIRL_SIL, 960, yy, hh, t, 0); else outlineV2(ctx, GIRL_SIL, 960, yy, hh, 0, '#fff', 4, 12); drawImg(ctx, GIRL, 960, yy, hh, 0); } }
  cityNear(ctx, t, lin(t, T.grow0, T.grow1));
  ctx.restore(); ctx.restore();
  if (t > T.appear + 0.2 && !growing) wordV2(ctx, '…あれ?', 1290, 760, lin(t, T.appear + 0.2, T.appear + 0.36), { s: 0.55, fill: '#bff4ff', rot: 0.05, stroke: '#0a1450' });
  if (growing) wordV2(ctx, 'ゴゴゴゴ…', 960, 170, lin(t, T.grow0, T.grow0 + 0.15), { s: 0.9 + 0.5 * gk, fill: Math.floor(t * 8) % 2 ? '#ff3a4a' : '#ffb21a', rot: -0.04 + Math.sin(t * 40) * 0.01, stroke: '#2a0010', beat: Math.sin(t * 30) * 0.03 });
}
function v2GiantFin(ctx, m, t) {
  const [gh, gy] = giantGeo(1);
  premiumFinV2(ctx, m, t, { tGirl: -1, tTitle: 0.45, twins: false, cam: [960, 420], girl: { x: 960, y: gy, h: gh, from: 'none', wy: 520 }, title: { y: 676, s: 0.95 }, plate: { y: 0, sc: 0 }, medal: { x: 300, y: 275 }, bgC: [960, 400],
    bg: (c, mm) => { const gg = c.createLinearGradient(0, 0, 0, H); gg.addColorStop(0, '#4a1a8a'); gg.addColorStop(1, '#ff7ab8'); c.fillStyle = gg; c.fillRect(-80, -80, W + 160, H + 160); c.save(); c.globalAlpha = lin(mm, 0, 0.5); rainbowBG2(c, t * 2.2, 960, 400); c.fillStyle = 'rgba(20,0,50,0.22)'; c.fillRect(-80, -80, W + 160, H + 160); c.restore(); cityFar(c, t, 1); searchlights(c, t, 0.4, 0.4); },
    mid: (c, mm, tt) => { cityNear(c, tt, 1); const gr = c.createLinearGradient(0, 600, 0, 1080); gr.addColorStop(0, 'rgba(10,0,40,0)'); gr.addColorStop(1, 'rgba(10,0,40,0.5)'); c.fillStyle = gr; c.fillRect(-80, 600, W + 160, 600); },
    front: (c, mm, tt) => plateV2(c, tt, eo(lin(mm, 0.75, 0.95)), 960, 848, 0.68) });
}
function v2Giant(ctx, t) { runV2(ctx, t, { T: GI_T.grow1, cutA: 0.7, exitKind: 'slice', pre: v2GiantPre, fin: v2GiantFin }); }

// ---------------- 頂級 4：全回轉 ----------------
function reelsV2(ctx, t, fx, fy, o = {}) {   // 三個捲軸，全部都是同一個角色圖案在轉
  const T = ZK_T, rw = 330, rh = 660, gap = 36, sym = 220;
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 50; ctx.fillStyle = '#1a0828'; ctx.beginPath(); ctx.roundRect(fx - 610, fy - 395, 1220, 790, 44); ctx.fill(); ctx.restore();
  ctx.lineWidth = 16; const fg = ctx.createLinearGradient(0, fy - 395, 0, fy + 395); fg.addColorStop(0, '#ffe08a'); fg.addColorStop(1, '#c87a00'); ctx.strokeStyle = fg; ctx.beginPath(); ctx.roundRect(fx - 610, fy - 395, 1220, 790, 44); ctx.stroke();
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (let i = 0; i < 44; i++) { const u = i / 44, per = 2 * (1220 + 790), d = u * per; let x, y; if (d < 1220) { x = fx - 610 + d; y = fy - 395; } else if (d < 2010) { x = fx + 610; y = fy - 395 + d - 1220; } else if (d < 3230) { x = fx + 610 - (d - 2010); y = fy + 395; } else { x = fx - 610; y = fy + 395 - (d - 3230); }
    const on = ((i - Math.floor(t * 24)) % 4 + 4) % 4 < 2 ? 1 : 0.25, gr = ctx.createRadialGradient(x, y, 0, x, y, 22); gr.addColorStop(0, `hsla(${(i * 12 + t * 400) % 360},100%,85%,${on})`); gr.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = gr; ctx.fillRect(x - 22, y - 22, 44, 44); } ctx.restore();
  for (let r = 0; r < 3; r++) {
    const x = fx + (r - 1) * (rw + gap), stopT = T.stop[r]; let pos;
    if (t < T.spin) pos = 0; else if (t < stopT) { const u = t - T.spin; pos = u * 9 + u * u * 4; } else { const ps = Math.ceil((stopT - T.spin) * 9 + Math.pow(stopT - T.spin, 2) * 4); pos = ps - (1 - eback(lin(t, stopT, stopT + 0.28), 2.4)) * 0.35; }
    const spinning = t > T.spin && t < stopT, fr = ((pos % 1) + 1) % 1;
    ctx.save(); ctx.beginPath(); ctx.roundRect(x - rw / 2, fy - rh / 2, rw, rh, 20); ctx.clip(); ctx.fillStyle = '#fff6fb'; ctx.fillRect(x - rw / 2, fy - rh / 2, rw, rh);
    for (let k = -3; k <= 2; k++) { const y = fy + (k + fr) * sym * 1.25; ctx.save(); ctx.globalAlpha = spinning ? 0.75 : 1; ctx.translate(x, y); if (spinning) ctx.scale(1, 1.3); ctx.drawImage(zkFace(), -sym / 2, -sym / 2, sym, sym); ctx.restore(); }
    const sh = ctx.createLinearGradient(0, fy - rh / 2, 0, fy + rh / 2); sh.addColorStop(0, 'rgba(0,0,0,0.5)'); sh.addColorStop(0.25, 'rgba(0,0,0,0)'); sh.addColorStop(0.75, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,0.5)'); ctx.fillStyle = sh; ctx.fillRect(x - rw / 2, fy - rh / 2, rw, rh);
    ctx.restore();
    if (t >= stopT && t < stopT + 0.3) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = `rgba(255,255,220,${0.6 * (1 - (t - stopT) / 0.3)})`; ctx.fillRect(x - rw / 2, fy - rh / 2, rw, rh); ctx.restore(); }
  }
  if (t >= T.stop[2]) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = `hsla(${(t * 400) % 360},100%,70%,0.9)`; ctx.lineWidth = 10; ctx.shadowColor = '#fff'; ctx.shadowBlur = 30; ctx.beginPath(); ctx.moveTo(fx - 560, fy); ctx.lineTo(fx + 560, fy); ctx.stroke(); ctx.restore(); }
}
function v2ZenPre(ctx, t) {
  const T = ZK_T, app = eo(lin(t, 0, 0.3)), all = t >= T.all, l = t - T.all;
  const pk = decay(t, [[T.spin, 0.5], [T.stop[0], 0.5], [T.stop[1], 0.65], [T.stop[2], 0.8], [T.all, 1]], 10), zk = sstep(lin(t, T.spin + 0.6, T.stop[2])) * (all ? 1 - eo(lin(l, 0, 0.3)) : 1);
  ctx.save(); camV2(ctx, 960, 520, 1.014 + 0.14 * zk + pk * 0.045); shakeAt(ctx, t, pk * 22 + (t > T.spin && !all ? 3 + 5 * zk : 0));
  ctx.save(); ctx.globalAlpha = app;
  if (!all) { const gg = ctx.createRadialGradient(960, 520, 0, 960, 520, 1300); gg.addColorStop(0, '#6a0a44'); gg.addColorStop(1, '#0a0210'); ctx.fillStyle = gg; ctx.fillRect(-80, -80, W + 160, H + 160);
    if (t > T.spin) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (let h = 0; h < 6; h++) godRays(ctx, 960, 520, 6, `hsla(${(h * 60 + t * 240) % 360},100%,60%,0.11)`, t * 1.5 + h * 0.5, 1900, 0.35, 14); ctx.restore(); } }
  else rainbowBG2(ctx, t * 2.2, 960, 520);
  ctx.restore();
  ctx.save(); ctx.translate(0, (1 - eback(lin(t, 0, 0.45), 1.3)) * 1200); reelsV2(ctx, t, 960, 520); ctx.restore();
  if (all) { ringBurst(ctx, 960, 520, l, { r1: 1600, dur: 0.5 }); coinFountain(ctx, t, T.all, T.all + 1.4, 110); }
  ctx.restore();
  if (t > T.spin && !all) wordV2(ctx, t < T.stop[0] ? 'プレミアム…!?' : '全部そろう…!?', 960, 985, 1, { s: 0.62, pop: false, fill: Math.floor(t * 10) % 2 ? '#ff3a8c' : '#ffe14a', rot: -0.02, stroke: '#2a0030', beat: Math.sin(t * 26) * 0.03 });
  if (all) { const gg = ctx.createLinearGradient(0, -80, 0, 80); gg.addColorStop(0, '#fff6c0'); gg.addColorStop(0.5, '#ffc21a'); gg.addColorStop(1, '#e07800');
    wordV2(ctx, '全回転!!', 960, 520, lin(l, 0, 0.16), { s: 2.3, big: 3.2, fill: gg, rot: -0.07, stroke: '#3a1400', depth: 16, beat: Math.sin(t * 20) * 0.02 }); flash(ctx, (1 - lin(l, 0, 0.2)) * 0.85, '#fff'); }
}
function v2ZenFin(ctx, m, t) {   // 結尾：巨大數字
  premiumFinV2(ctx, m, t, { style: 'count', seal: [330, 840], mascot: {}, back: (c, mm, tt) => { c.save(); c.globalAlpha = 0.4 * (1 - 0.5 * lin(mm, 0, 0.6)); camV2(c, 960, 520, 1.25); reelsV2(c, tt, 960, 480); c.restore(); c.fillStyle = 'rgba(30,0,60,0.12)'; c.fillRect(-80, -80, W + 160, H + 160); coinFountain(c, mm, 0, 3.4, 220); } });
}
function v2Zen(ctx, t) { runV2(ctx, t, { T: ZK_T.all + 1.0, exitKind: 'smear', pre: v2ZenPre, fin: v2ZenFin }); }

VARS.g100[1] = { name: '時間逆轉', fn: v2Rewind, dur: 8.6 };
VARS.g100[2] = { name: '宇宙創世', fn: v2Cosmos, dur: 9.0 };
VARS.g100[3] = { name: '巨大化', fn: v2Giant, dur: 8.2 };
VARS.g100[4] = { name: '全回轉', fn: v2Zen, dur: 9.4 };

// ======================= V2 特大（g25）：寶箱／火箭／舞台大幕／十連抽 =======================
function goldBG(ctx, t, cx, cy, dark = 0) {
  ctx.save(); ctx.translate(-40, -30); ctx.scale(1.045, 1.06); palBG(ctx, t, PAL.gold, cx, cy); ctx.restore();
  if (dark > 0) { ctx.fillStyle = `rgba(40,16,0,${dark})`; ctx.fillRect(-80, -80, W + 160, H + 160); }
}
function coinsFrom(ctx, x, y, t, t0, t1, n) { ctx.save(); ctx.translate(x - CX, y - (H + 40)); coinFountain(ctx, t, t0, t1, n); ctx.restore(); }
function lightPillar(ctx, x, y, w, a) {   // 從 (x,y) 往上的光柱
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.filter = 'blur(22px)'; const gp = ctx.createLinearGradient(0, y, 0, -160); gp.addColorStop(0, `rgba(255,245,200,${0.95 * a})`); gp.addColorStop(1, 'rgba(255,220,120,0)');
  ctx.fillStyle = gp; ctx.beginPath(); ctx.moveTo(x - w * 0.4, y); ctx.lineTo(x + w * 0.4, y); ctx.lineTo(x + w * 0.95, -160); ctx.lineTo(x - w * 0.95, -160); ctx.fill(); ctx.restore();
}

// ---------------- 特大 1：寶箱 ----------------
function chestV2(ctx, cx, y, bw, o = {}) {   // y = 箱底；o: lid, lift, leak, rot, sq, jx
  const sc = bw / CHEST_BODY.width, bh = CHEST_BODY.height * sc, lw = CHEST_LID.width * sc, lh = CHEST_LID.height * sc, seam = -bh + bh * CHEST_GEO.lidDY, lift = o.lift || 0, leak = o.leak || 0, sq = o.sq || 0;
  ctx.save(); ctx.translate(cx + (o.jx || 0), y); ctx.rotate(o.rot || 0); ctx.scale(1 + sq * 0.06, 1 - sq * 0.06);
  if (leak > 0 && o.lid !== false) {   // 蓋縫漏光
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.filter = 'blur(12px)'; ctx.fillStyle = `rgba(255,240,170,${leak})`; ctx.fillRect(-bw * 0.46, seam - 16 - lift, bw * 0.92, 22 + lift);
    for (let i = 0; i < 9; i++) { const a = -Math.PI / 2 + (i - 4) * 0.17; ctx.strokeStyle = `rgba(255,240,180,${0.4 * leak})`; ctx.lineWidth = 34; ctx.beginPath(); ctx.moveTo(0, seam - lift); ctx.lineTo(Math.cos(a) * 1300 * leak, seam + Math.sin(a) * 1300 * leak); ctx.stroke(); } ctx.restore();
  }
  ctx.drawImage(CHEST_BODY, -bw / 2, -bh, bw, bh);
  if (o.lid !== false) ctx.drawImage(CHEST_LID, -lw / 2, seam - lh - lift, lw, lh);
  ctx.restore(); return { bh, lw, lh, seam };
}
function v2ChestPre(ctx, t) {
  const T = CH_T, app = eo(lin(t, 0, 0.3)), opened = t >= T.open, l = t - T.open, mv = eio(lin(t, T.open + 0.12, T.open + 0.52));
  const bw = mixv(900, 740, mv), cx = mixv(960, 1440, mv), base = mixv(1010, 1170, mv);
  let y = base, jx = 0, rot = 0, lift = 0, leak = 0, zz = 0;
  if (t < T.land) { const u = lin(t, T.drop, T.land); y = -360 + (base + 360) * u * u; }
  const sq = t >= T.land ? Math.exp(-(t - T.land) * 12) * Math.sin((t - T.land) * 40) : 0;
  for (const [rt, p] of [[T.r1, 0.5], [T.r2, 0.75], [T.r3, 1]]) { const q = t - rt; if (q > 0 && q < 0.35) { const k = Math.sin(q / 0.35 * Math.PI); y -= 54 * p * k; jx += Math.sin(q * 70) * 15 * p; rot += Math.sin(q * 50) * 0.05 * p; lift += 40 * p * k; } if (q > 0) { leak = Math.max(leak, p * Math.exp(-q * 1.5)); zz = Math.max(zz, p); } }
  if (t > T.r3) leak = Math.max(leak, lin(t, T.r3 + 0.2, T.open));
  const pk = decay(t, [[T.land, 0.8], [T.r1, 0.25], [T.r2, 0.4], [T.r3, 0.55], [T.open, 1]], 9);
  ctx.save(); camV2(ctx, 960, 640, 1.014 + (opened ? (1 - eo(lin(l, 0, 0.3))) * 0.08 : zz * 0.08) + pk * 0.035); shakeAt(ctx, t, pk * 26);
  ctx.save(); ctx.globalAlpha = app; goldBG(ctx, t, mixv(960, 1400, mv), mixv(560, 480, mv), opened ? 0.5 * (1 - eo(lin(l, 0, 0.25))) : 0.5); ctx.restore();
  const g0 = chestV2(ctx, -9999, 0, bw);   // 只取尺寸
  if (opened) { lightPillar(ctx, cx, base - g0.bh * 0.6, bw, Math.min(1, l * 5)); ctx.save(); ctx.globalCompositeOperation = 'lighter'; godRays(ctx, cx, base - g0.bh * 0.6, 16, `rgba(255,240,180,${0.26 * Math.min(1, l * 3)})`, l * 0.5, 1900, 0.4, 16); ctx.restore(); coinsFrom(ctx, cx, base - g0.bh * 0.55, t, T.open, T.open + 3, 150); }
  ctx.save(); ctx.shadowColor = 'rgba(40,10,0,0.5)'; ctx.shadowBlur = 40; ctx.shadowOffsetY = 16; chestV2(ctx, cx, y, bw, { lid: !opened, lift, leak, rot, sq, jx }); ctx.restore();
  if (opened) { const ly = base + g0.seam - g0.lh / 2 - 3000 * l + 2400 * l * l; if (ly > -500) { ctx.save(); ctx.translate(960 + l * 500, ly); ctx.rotate(l * 9); ctx.drawImage(CHEST_LID, -g0.lw / 2, -g0.lh / 2, g0.lw, g0.lh); ctx.restore(); } ringBurst(ctx, 960, base - g0.bh * 0.6, l, { r1: 1500, dur: 0.45 }); }
  if (t >= T.land && t < T.land + 0.6) for (const sx of [-1, 1]) for (let i = 0; i < 5; i++) { const q = (t - T.land) / 0.6; ctx.save(); ctx.globalAlpha = 0.55 * (1 - q); ctx.fillStyle = '#fff3d8'; ctx.beginPath(); ctx.arc(960 + sx * (bw * 0.46 + q * 300 + i * 40), base - 10 - i * 14 - q * 40, 30 + q * 56 - i * 5, 0, 7); ctx.fill(); ctx.restore(); }
  ctx.restore();
  if (t > T.r3 + 0.15 && !opened) wordV2(ctx, '開くぞ…!!', 960, 190, lin(t, T.r3 + 0.15, T.r3 + 0.3), { s: 0.78, fill: '#fff2a0', stroke: '#5a3000', beat: Math.sin(t * 30) * 0.03 });
  if (opened) flash(ctx, (1 - lin(l, 0, 0.16)) * 0.8, '#fff6d0');
}
function v2ChestFin(ctx, m, t) {   // 結尾：直書大字
  finaleV2(ctx, m, t, { style: 'vertical', tGirl: 0, tTitle: 0.5, girl: { x: 1400, from: 'below' }, plate: { x: 840, y: 902 }, bg: (c) => goldBG(c, t, 1400, 480),
    back: (c, mm) => { const g0 = chestV2(c, -9999, 0, 740); lightPillar(c, 1440, 1170 - g0.bh * 0.6, 740, 0.8); c.save(); c.globalCompositeOperation = 'lighter'; godRays(c, 1400, 600, 16, 'rgba(255,240,180,0.2)', t * 0.4, 1900, 0.4, 16); c.restore(); coinsFrom(c, 1440, 1170 - g0.bh * 0.55, t, CH_T.open, CH_T.open + 3.4, 150); },
    mid: (c, mm, tt, pk) => { c.save(); c.shadowColor = 'rgba(40,10,0,0.5)'; c.shadowBlur = 40; c.shadowOffsetY = 16; chestV2(c, 1440, 1170 + pk * 10, 740, { lid: false }); c.restore(); sparkleField(c, tt, 16, 1000, 560, 1800, 1000, 1); } });
}
function v2Chest(ctx, t) { if (!CHEST_BODY) return; runV2(ctx, t, { T: CH_T.open + 0.52, cut: false, exitKind: 'slice', pre: v2ChestPre, fin: v2ChestFin }); }

// ---------------- 特大 2：火箭 ----------------
const RK2 = { ign: 0.35, lift: 1.25, space: 2.2, loop0: 2.45, loop1: 3.55, cx: 1400, cy: 520, r: 400 };
function rk2Space(t) {   // 太空段的火箭位置 [x, y, 角度]
  const T = RK2;
  if (t < T.loop0) { const u = eo(lin(t, T.space, T.loop0)); return [mixv(560, T.cx, u), mixv(1500, T.cy + T.r, u), mixv(0.5, Math.PI / 2, u * u)]; }
  const a = Math.PI / 2 - (t < T.loop1 ? lin(t, T.loop0, T.loop1) * Math.PI * 2 : Math.PI * 2 + (t - T.loop1) * 1.3);
  return [T.cx + Math.cos(a) * T.r, T.cy + Math.sin(a) * T.r, a];
}
function rocketV2(ctx, x, y, rot, rh, t, flame = 1) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); if (flame > 0) rocketFlame(ctx, 0, rh * 0.46, rh * 0.32 * flame, t, 0);
  const rw = ROCKET.width * rh / ROCKET.height; ctx.drawImage(ROCKET, -rw / 2, -rh / 2, rw, rh); ctx.restore();
}
function cloudV2(ctx, x, y, s, a = 1) {   // 平塗雲：白底＋淡藍陰影＋描線
  ctx.save(); ctx.globalAlpha *= a; ctx.translate(x, y); ctx.scale(s, s);
  const blob = () => { ctx.beginPath(); for (const [bx, by, br] of [[-110, 10, 62], [-40, -28, 78], [48, -14, 70], [120, 14, 54]]) { ctx.moveTo(bx + br, by); ctx.arc(bx, by, br, 0, 7); } ctx.rect(-150, 14, 300, 50); };
  ctx.fillStyle = '#b9d8f6'; ctx.save(); ctx.translate(0, 12); blob(); ctx.fill(); ctx.restore(); ctx.fillStyle = '#ffffff'; blob(); ctx.fill(); ctx.restore();
}
function spaceBG(ctx, t, warp = 0) {
  const gr = ctx.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#0c0830'); gr.addColorStop(0.6, '#2a1260'); gr.addColorStop(1, '#5a1f7a'); ctx.fillStyle = gr; ctx.fillRect(-80, -80, W + 160, H + 160);
  const nb = ctx.createRadialGradient(RK2.cx, RK2.cy, 0, RK2.cx, RK2.cy, 1100); nb.addColorStop(0, 'rgba(255,170,90,0.28)'); nb.addColorStop(0.5, 'rgba(200,80,200,0.14)'); nb.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = nb; ctx.fillRect(-80, -80, W + 160, H + 160);
  for (let i = 0; i < 130; i++) { const x = R(i, 1) * W, y = (R(i, 2) * H + warp * (300 + R(i, 5) * 900)) % H, tw = 0.55 + 0.45 * Math.sin(t * (2 + R(i, 4) * 4) + i), s = 1.5 + R(i, 3) * 2.5;
    ctx.fillStyle = `rgba(255,255,240,${0.4 + 0.6 * R(i, 3) * tw})`; if (warp > 0.02) ctx.fillRect(x, y, s, s + warp * 60); else if (i % 9 === 0) star4(ctx, x, y, 6 + s * 3 * tw, '#fff', 0.9 * tw); else ctx.fillRect(x, y, s, s); }
}
function v2RocketPre(ctx, t) {
  const T = RK2, app = eo(lin(t, 0, 0.3)), cam = sstep(lin(t, T.lift + 0.12, T.space + 0.1)), camY = cam * 2600;
  const pk = decay(t, [[T.ign, 0.4], [T.lift, 1]], 6), rumble = t > T.ign && t < T.space ? 8 + 10 * lin(t, T.ign, T.lift) : 0;
  ctx.save(); camV2(ctx, 960, 620, 1.02 + pk * 0.03); shakeAt(ctx, t, pk * 18 + rumble);
  ctx.save(); ctx.globalAlpha = app;
  if (t < T.space + 0.12) {
    const mixc = (a, b) => a.map((v, i) => Math.round(v + (b[i] - v) * cam)), sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, `rgb(${mixc([58, 140, 255], [12, 8, 48])})`); sky.addColorStop(0.65, `rgb(${mixc([150, 215, 255], [42, 18, 96])})`); sky.addColorStop(1, `rgb(${mixc([255, 244, 200], [90, 31, 122])})`); ctx.fillStyle = sky; ctx.fillRect(-80, -80, W + 160, H + 160);
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; godRays(ctx, 1500, 160 + camY * 0.3, 14, `rgba(255,255,220,${0.12 * (1 - cam)})`, 0.3, 1900, 0.4, 14); ctx.restore();
    for (let i = 0; i < 9; i++) cloudV2(ctx, (R(i, 4) * 2200 + t * 14 * (1 + i % 3)) % 2300 - 190, 150 + i * 170 - 900 + camY * (0.35 + (i % 3) * 0.3) % 2600, 0.8 + (i % 3) * 0.45, 0.95);
    const gy = 940 + camY;
    if (gy < H + 400) {
      ctx.fillStyle = '#58b868'; ctx.beginPath(); ctx.moveTo(-80, gy - 40); ctx.quadraticCurveTo(500, gy - 130, 1000, gy - 50); ctx.quadraticCurveTo(1500, gy - 120, W + 80, gy - 30); ctx.lineTo(W + 80, gy + 400); ctx.lineTo(-80, gy + 400); ctx.fill();
      ctx.fillStyle = '#74d67a'; ctx.fillRect(-80, gy, W + 160, 500);
      ctx.fillStyle = '#5a5a6e'; ctx.strokeStyle = '#2a2440'; ctx.lineWidth = 6; ctx.beginPath(); ctx.rect(760, gy - 34, 400, 50); ctx.fill(); ctx.stroke();
      ctx.lineWidth = 8; ctx.strokeStyle = '#c0392b'; ctx.beginPath(); for (let k = 0; k < 6; k++) { const y0 = gy - 34 - k * 90; ctx.moveTo(1180, y0); ctx.lineTo(1260, y0 - 90); ctx.moveTo(1260, y0); ctx.lineTo(1180, y0 - 90); } ctx.moveTo(1180, gy - 34); ctx.lineTo(1180, gy - 574); ctx.moveTo(1260, gy - 34); ctx.lineTo(1260, gy - 574); ctx.stroke();
    }
    // 發射煙
    if (t > T.ign) for (let i = 0; i < 34; i++) { const l = t - (T.ign + R(i, 5) * 1.3); if (l < 0) continue; const side = R(i, 6) - 0.5, x = 960 + side * (240 + l * 900), y = gy - 20 - l * 80 * R(i, 7), r = 60 + l * 120, a = Math.max(0, 0.95 - l * 0.3);
      ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = '#cfcbd6'; ctx.beginPath(); ctx.arc(x + r * 0.12, y + r * 0.16, r, 0, 7); ctx.fill(); ctx.fillStyle = '#f8f6f2'; ctx.beginPath(); ctx.arc(x, y, r * 0.92, 0, 7); ctx.fill(); ctx.restore(); }
    const u = lin(t, T.lift, T.space), ry = 690 - 300 * sstep(lin(u, 0, 0.7)) - 1500 * ei(lin(u, 0.55, 1));
    if (t > T.lift) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.filter = 'blur(14px)'; const tr = ctx.createLinearGradient(0, ry + 200, 0, ry + 1300); tr.addColorStop(0, 'rgba(255,220,150,0.7)'); tr.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = tr; ctx.fillRect(900, ry + 200, 120, 1100); ctx.restore(); }
    rocketV2(ctx, 960, ry, Math.sin(t * 40) * 0.006 * rumble / 8, 560, t, t > T.ign ? (t > T.lift ? 1.5 : 0.6 + 0.5 * lin(t, T.ign, T.lift)) : 0);
  } else {
    spaceBG(ctx, t, 1 - eo(lin(t, T.space + 0.1, T.loop0 + 0.2)));
    const u1 = Math.min(1, lin(t, T.loop0, T.loop1));   // 繞圈的光跡
    if (t > T.loop0) { ctx.save(); ctx.lineCap = 'round'; for (const [w, c] of [[60, 'rgba(255,190,80,0.3)'], [28, 'rgba(255,230,150,0.9)'], [10, '#ffffff']]) { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); ctx.arc(T.cx, T.cy, T.r, Math.PI / 2, Math.PI / 2 - u1 * Math.PI * 2 - 0.0001, true); ctx.stroke(); } ctx.restore(); }
    const [rx, ry, ra] = rk2Space(t); for (let i = 1; i <= 6; i++) { const [gx, gy] = rk2Space(t - i * 0.02); ctx.save(); ctx.globalCompositeOperation = 'lighter'; star4(ctx, gx + (R(i, Math.floor(t * 60)) - 0.5) * 30, gy + (R(i + 9, Math.floor(t * 60)) - 0.5) * 30, 40 - i * 5, '#fff2a8', 0.8 - i * 0.1); ctx.restore(); }
    rocketV2(ctx, rx, ry, ra, 300, t, 1.2);
  }
  ctx.restore(); ctx.restore();
  if (t > T.ign && t < T.lift + 0.05) { const n = t < 0.65 ? '3' : t < 0.95 ? '2' : '1', st = t < 0.65 ? 0.35 : t < 0.95 ? 0.65 : 0.95; ctx.save(); ctx.globalAlpha = 1 - lin(t - st, 0.2, 0.3); wordV2(ctx, n, 1470, 420, lin(t, st, st + 0.12), { s: 2.4, fill: '#ff3a4a', rot: -0.06, stroke: '#3a0010', box: false }); ctx.restore(); }
  if (t >= T.lift && t < T.lift + 0.7) { ctx.save(); ctx.globalAlpha = 1 - lin(t, T.lift + 0.5, T.lift + 0.7); wordV2(ctx, 'LIFT OFF!!', 500, 330, lin(t, T.lift, T.lift + 0.14), { s: 1.4, fill: '#ffd21a', stroke: '#3a0010', rot: -0.05, box: false }); ctx.restore(); flash(ctx, (1 - lin(t, T.lift, T.lift + 0.14)) * 0.5, '#fff3d0'); }
}
function v2RocketFin(ctx, m, t) {
  const T = RK2;
  finaleV2(ctx, m, t, { style: 'lower', tag: 'GIFT', tGirl: 0.02, tTitle: 0.42, girl: { x: 1400, from: 'below' },   // 結尾：轉播字幕條
    bg: (c) => { spaceBG(c, t, 0); c.save(); c.globalCompositeOperation = 'lighter'; godRays(c, T.cx, T.cy, 16, 'rgba(255,220,140,0.2)', t * 0.35, 1900, 0.42, 16); c.restore(); },
    back: (c, mm, tt, pk) => { fireworksAt(c, tt, [[T.loop1 + 0.2, 380, 220, 40], [T.loop1 + 0.55, 900, 170, 200], [T.loop1 + 1.0, 250, 560, 320], [T.loop1 + 1.5, 760, 300, 120], [T.loop1 + 2.0, 420, 380, 30]]);
      c.save(); c.lineCap = 'round'; for (const [w, col] of [[60, 'rgba(255,190,80,0.3)'], [28, 'rgba(255,230,150,0.9)'], [10, '#ffffff']]) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.arc(T.cx, T.cy, T.r * (1 + pk * 0.03), 0, 7); c.stroke(); } c.restore(); haloRing(c, tt, T.cx, T.cy, T.r * 0.86, 0.8, pk); const [rx, ry, ra] = rk2Space(tt); rocketV2(c, rx, ry, ra, 240, tt, 1); } });
}
function v2Rocket(ctx, t) { if (!ROCKET) return; runV2(ctx, t, { T: RK2.loop1, exitKind: 'whipL', pre: v2RocketPre, fin: v2RocketFin }); }

// ---------------- 特大 3：舞台大幕 ----------------
function stageV2(ctx, t, lit) {
  ctx.fillStyle = '#1a0606'; ctx.fillRect(-80, -80, W + 160, H + 160);
  if (lit > 0) { ctx.save(); ctx.globalAlpha = lit; goldBG(ctx, t, 960, 420); ctx.restore(); }
  ctx.fillStyle = '#4a2010'; ctx.beginPath(); ctx.ellipse(960, 1110, 1300, 190, 0, Math.PI, 0); ctx.fill(); ctx.fillStyle = '#7a3e1e'; ctx.beginPath(); ctx.ellipse(960, 1120, 1200, 160, 0, Math.PI, 0); ctx.fill();
  if (lit > 0) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.filter = 'blur(18px)';
    [[260, '#ff6ab0', 0.42], [1660, '#5fc8ff', -0.42], [680, '#fff3c0', 0.16], [1240, '#fff3c0', -0.16]].forEach(([x, col, a], i) => { ctx.save(); ctx.translate(x, -60); ctx.rotate(a + Math.sin(t * 1.6 + i) * 0.12); const gg = ctx.createLinearGradient(0, 0, 0, 1300); gg.addColorStop(0, col); gg.addColorStop(1, 'rgba(0,0,0,0)'); ctx.globalAlpha = 0.5 * lit; ctx.fillStyle = gg; ctx.beginPath(); ctx.moveTo(-34, 0); ctx.lineTo(34, 0); ctx.lineTo(290, 1300); ctx.lineTo(-290, 1300); ctx.fill(); ctx.restore(); });
    ctx.restore(); }
}
function curtainsV2(ctx, t, ok, gap = 0) {   // ok：開幕進度；gap：偷看時中間的縫（半寬）
  const cH = 1200, w = (1000 - gap) * (1 - 0.74 * ok) + Math.sin(t * 2.2) * 5 * (1 - ok);
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 40;
  ctx.drawImage(CURT_L, -40, -60, w, cH); ctx.drawImage(CURT_R, W + 40 - w, -60, w, cH); ctx.restore();
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 12; ctx.drawImage(CURT_TOP, -50, -46, W + 100, 250); ctx.restore();
}
function v2CurtainPre(ctx, t) {
  const T = CU_T, app = eo5(lin(t, 0, 0.4)), pkk = t > T.peek0 && t < T.peek1 + 0.1 ? Math.sin(Math.PI * lin(t, T.peek0, T.peek1 + 0.1)) : 0, gap = 96 * pkk;
  ctx.save(); camV2(ctx, 960, 520, 1.014 + 0.07 * sstep(lin(t, T.peek0 - 0.2, T.peek1))); ctx.translate(0, (1 - app) * -1200);
  stageV2(ctx, t, 0);
  if (GIRL && pkk > 0) {   // 縫裡露出半張臉
    const gh = 2500, [fx, fy] = facePos(0, 0, gh); ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.filter = 'blur(20px)'; ctx.fillStyle = `rgba(255,236,190,${0.28 * pkk})`; ctx.fillRect(960 - gap - 30, 0, gap * 2 + 60, H); ctx.restore();
    drawImg(ctx, GIRL, 975 - fx - 70 * (1 - pkk), 540 - fy, gh, -0.06);
  }
  curtainsV2(ctx, t, 0, gap);
  // 聚光燈在布幕上掃
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.filter = 'blur(28px)';
  for (const [ph, sp] of [[0, 1.3], [2, 1.7]]) { const x = 960 + Math.sin(t * sp + ph) * 620 * (1 - lin(t, T.peek0 - 0.3, T.peek0)), y = 580 + Math.cos(t * sp * 0.7 + ph) * 130, gg = ctx.createRadialGradient(x, y, 0, x, y, 320); gg.addColorStop(0, `rgba(255,245,210,${0.55 * app})`); gg.addColorStop(1, 'rgba(255,230,160,0)'); ctx.fillStyle = gg; ctx.fillRect(x - 320, y - 320, 640, 640); }
  ctx.restore(); ctx.restore();
  if (t > T.peek0 + 0.15 && t < T.peek1 + 0.25) { ctx.save(); ctx.globalAlpha = 1 - lin(t, T.peek1 + 0.05, T.peek1 + 0.25); wordV2(ctx, 'まもなく開演!', 1400, 470, lin(t, T.peek0 + 0.15, T.peek0 + 0.3), { s: 0.62, fill: '#ffe14a', rot: 0.06, stroke: '#4a0010', beat: Math.sin(t * 16) * 0.02 }); ctx.restore(); }
}
function v2CurtainFin(ctx, m, t) {
  finaleV2(ctx, m, t, { lay: 'C', tGirl: -1, tTitle: 0.95, cam: [960, 520], girl: { x: 960, y: 990, h: 1620, from: 'none' }, title: { x: 960, y: 722, maxW: 1320 }, plate: { x: 960, y: 912, sc: 0.8 }, medal: { x: 470, y: 440, sc: 0.95 }, mascot: { x: 1510, y: 520, h: 270, flip: true },
    bg: (c, mm) => stageV2(c, t, lin(mm, 0.15, 0.6)),
    front: (c, mm) => { curtainsV2(c, t, eio(lin(mm, 0, 0.7)), 0);
      for (const sx of [-1, 1]) { const q = mm - 0.55; if (q > 0 && q < 0.9) for (let i = 0; i < 30; i++) { const a = -Math.PI / 2 - sx * (0.3 + R(i, 1) * 0.5), v = 1000 + R(i, 2) * 800, x = 960 + sx * 820 + Math.cos(a) * v * q, y = 1040 + Math.sin(a) * v * q + 900 * q * q; c.fillStyle = ['#ffd24a', '#ff5a8a', '#5fc8ff', '#fff'][i % 4]; c.save(); c.translate(x, y); c.rotate(q * 12 + i); c.fillRect(-10, -5, 20, 10); c.restore(); } } } });
  if (m >= 0.55) flash(ctx, (1 - lin(m, 0.55, 0.7)) * 0.4, '#fff6d0');
}
function v2Curtain(ctx, t) { if (!CURT_L) return; runV2(ctx, t, { T: CU_T.open, cut: false, exitKind: 'smear', pre: v2CurtainPre, fin: v2CurtainFin }); }

// ---------------- 特大 4：十連抽 ----------------
const TP2 = { deal: 0.3, flip0: 1.25, step: 0.14, conf: 2.55, fly: 3.35, flip: 3.7, CH: 380 };
function tp2Pos(i) { return [960 + (i % 5 - 2) * 300, i < 5 ? 315 : 745]; }
function cardV2(ctx, x, y, h, rot, fk, kind, t, o = {}) {   // fk：翻面進度 0（背面）→1（正面）
  const sq = Math.abs(Math.cos(Math.PI * fk)) || 0.001, lift = Math.sin(Math.PI * clamp(fk));
  ctx.save(); ctx.globalAlpha *= o.a ?? 1; ctx.translate(x, y - lift * h * 0.05); ctx.rotate(rot); ctx.scale(sq * (1 + lift * 0.06), 1 + lift * 0.06);
  if (o.glow) { ctx.shadowColor = o.glow; ctx.shadowBlur = 50; } else { ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = h * 0.06; ctx.shadowOffsetY = h * 0.03; }
  if (fk < 0.5) { const bw = CARD_BACK.width * h / CARD_BACK.height; ctx.drawImage(CARD_BACK, -bw / 2, -h / 2, bw, h); }
  else { ctx.shadowColor = 'transparent'; const r = cardFace(ctx, kind === 'ssr' ? 'ssr' : 'r', h, t, kind);
    if (kind === 'ssr' && r && (o.name ?? 0) > 0) { ctx.globalAlpha *= o.name; ctx.font = `900 ${Math.round(h * 0.06)}px 'Noto Sans TC'`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#5a3000'; ctx.fillText(P.name, 0, r.plateY, r.w * 0.56); } }
  ctx.restore();
}
function tp2Others(ctx, t, a, spread = 0) {   // 另外 9 張（結尾退到背景）
  const T = TP2;
  for (let i = 0; i < 9; i++) { const [tx, ty] = tp2Pos(i), dk = eback(lin(t, T.deal + i * 0.06, T.deal + i * 0.06 + 0.35), 1.3); if (dk <= 0) continue;
    const fk = lin(t, T.flip0 + i * T.step, T.flip0 + i * T.step + 0.2), x = 960 + (tx - 960) * dk * (1 + spread * 0.25), y = 1500 - (1500 - ty) * dk + (ty - 540) * spread * 0.2;
    cardV2(ctx, x, y, T.CH, (1 - dk) * (i % 2 ? 0.5 : -0.5) + spread * (i % 2 ? 0.08 : -0.08), fk, i % 2 ? 'r2' : 'r1', t, { a });
    if (fk > 0 && fk < 1) sparkBurst(ctx, x, y, (t - T.flip0 - i * T.step) * 1.5, 8, 0.7, '#cfe8ff'); }
}
function magicCircle(ctx, t, x, y, a) {
  ctx.save(); ctx.translate(x, y); ctx.scale(1, 0.42); ctx.rotate(t * 0.6); ctx.strokeStyle = `rgba(210,180,255,${a})`; ctx.lineWidth = 7; for (const r of [820, 760, 480]) { ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.stroke(); }
  for (let i = 0; i < 12; i++) { ctx.save(); ctx.rotate(i * Math.PI / 6); star4(ctx, 0, -790, 26, '#e8dcff', a); ctx.restore(); } ctx.restore();
}
function v2TenPre(ctx, t) {
  const T = TP2, app = eo(lin(t, 0, 0.3)), conf = lin(t, T.conf, T.fly), fly = eio(lin(t, T.fly, T.flip)), [lx, ly] = tp2Pos(9), l = t - T.flip;
  const pk = decay(t, [[T.conf, 0.5], [T.flip, 1]], 10), zk = sstep(conf) * (1 - fly);
  ctx.save(); camV2(ctx, mixv(960, lx, zk * 0.8), mixv(540, ly, zk * 0.8), 1.014 + 0.4 * zk + pk * 0.04); shakeAt(ctx, t, pk * 22 + conf * (1 - fly) * 6);
  ctx.save(); ctx.globalAlpha = app; const bg = ctx.createRadialGradient(960, 540, 0, 960, 540, 1300); bg.addColorStop(0, '#42207a'); bg.addColorStop(1, '#0a0420'); ctx.fillStyle = bg; ctx.fillRect(-80, -80, W + 160, H + 160); magicCircle(ctx, t, 960, 580, 0.45 + 0.4 * conf); ctx.restore();
  const sx = mixv(lx, 960, fly), sy = mixv(ly, 540, fly);
  if (conf > 0) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (let h = 0; h < 6; h++) godRays(ctx, sx, sy, 6, `hsla(${(h * 60 + t * 200) % 360},100%,60%,${0.13 * conf})`, t * 1.2 + h * 0.5, 1900, 0.4, 14); ctx.restore(); }
  tp2Others(ctx, t, 1 - 0.6 * Math.max(conf * 0.6, fly), fly);
  const dk = eback(lin(t, T.deal + 0.54, T.deal + 0.89), 1.3);
  if (dk > 0) { const jit = conf * (1 - fly), fk = lin(t, T.flip, T.flip + 0.24);
    cardV2(ctx, 960 + (sx - 960) * dk + Math.sin(t * 60) * 7 * jit, 1500 - (1500 - sy) * dk, T.CH * (1 + 0.06 * jit + 0.7 * fly), (1 - dk) * 0.5 + Math.sin(t * 47) * 0.035 * jit, fk, 'ssr', t, { glow: conf > 0 ? `hsla(${(t * 300) % 360},100%,70%,${conf})` : null, name: lin(l, 0.2, 0.4) }); }
  if (l >= 0) { ringBurst(ctx, 960, 540, l, { r1: 1500, dur: 0.45 }); sparkBurst(ctx, 960, 500, l, 24, 2.4, '#fff6c0'); }
  ctx.restore();
  if (conf > 0 && t < T.flip) { ctx.save(); ctx.globalAlpha = 1 - lin(t, T.flip - 0.12, T.flip); wordV2(ctx, 'SSR 激アツ!!', 700, 180, lin(t, T.conf, T.conf + 0.15), { s: 1.0, fill: rainbowFill(ctx, -70, 70, t), rot: -0.05, beat: Math.sin(t * 24) * 0.03 }); ctx.restore(); }
  if (l >= 0) flash(ctx, (1 - lin(l, 0, 0.16)) * 0.75, '#fff3c0');
}
function v2TenFin(ctx, m, t) {
  const T = TP2;
  finaleV2(ctx, m, t, { lay: 'R', tTitle: 0.48, girl: { h: 0 }, title: { x: 1340, y: 310, maxW: 1020 }, plate: { x: 1350, y: 610, sc: 1.02 }, medal: { x: 1180, y: 880, sc: 0.9 }, mascot: false,
    bg: (c, mm) => { const bg0 = c.createRadialGradient(960, 540, 0, 960, 540, 1300); bg0.addColorStop(0, '#42207a'); bg0.addColorStop(1, '#0a0420'); c.fillStyle = bg0; c.fillRect(-80, -80, W + 160, H + 160); c.save(); c.globalAlpha = eo(lin(mm, 0, 0.4)); goldBG(c, t, 540, 540, 0.12); c.restore(); c.save(); c.globalCompositeOperation = 'lighter'; for (let h = 0; h < 6; h++) godRays(c, 540, 545, 6, `hsla(${(h * 60 + t * 160) % 360},100%,60%,0.09)`, t * 0.7 + h * Math.PI / 18, 1900, 0.45, 14); c.restore(); },
    back: (c, mm) => { c.save(); c.translate((540 - 960) * eio(lin(mm, 0, 0.45)), 0); tp2Others(c, t, 0.4 * (1 - 0.6 * lin(mm, 0, 0.5)), 1 + eo(lin(mm, 0, 0.5)) * 0.6); c.restore(); },
    mid: (c, mm, tt, pk) => { const e = eio(lin(mm, 0, 0.45)); cardV2(c, mixv(960, 540, e), mixv(540, 548, e) + Math.sin(tt * 1.7) * 7, mixv(T.CH * 1.7, 900, e) * (1 + pk * 0.015), -0.06 * e + Math.sin(tt * 1.3) * 0.012, 1, 'ssr', tt, { name: 1 }); sparkleField(c, tt, 26, 120, 60, 960, 1030, 1); } });
}
function v2Ten(ctx, t) { if (!CARD_BACK) return; runV2(ctx, t, { T: TP2.flip + 0.42, cut: false, exitKind: 'slice', pre: v2TenPre, fin: v2TenFin }); }

VARS.g25[1] = { name: '寶箱', fn: v2Chest, dur: 6.6 };
VARS.g25[2] = { name: '火箭', fn: v2Rocket, dur: 7.0 };
VARS.g25[3] = { name: '舞台大幕', fn: v2Curtain, dur: 6.4 };
VARS.g25[4] = { name: '十連抽', fn: v2Ten, dur: 7.4 };

// ======================= V2 中量（g5）：抽卡翻牌／小彈珠台／衝線拍照／單發煙火 =======================
// 中量不整個蓋掉直播畫面：壓暗＋大道具在左、標題與名牌在右。

// ---------------- 中量 1：抽卡翻牌 ----------------
function v2CardsScene(ctx, t) {
  const F3 = 2.0, CH = 600, Y0 = 545, after = t - F3, charge = lin(t, 1.3, F3), app = eo(lin(t, 0, 0.3));
  const fe = eio(lin(after, 0.42, 0.95)), TT = F3 + 0.74;
  const pk = decay(t, [[0.8, 0.25], [1.05, 0.25], [F3, 1], [TT, 0.8]], 11);
  ctx.save();
  camV2(ctx, CX, Y0, 1.014 + 0.1 * sstep(charge) * (after < 0 ? 1 : 1 - eo(lin(after, 0, 0.3))) + pk * 0.03);
  shakeAt(ctx, t, pk * 18 + (after < 0 ? charge * 5 : 0));
  dimBG(ctx, app, [CX, Y0, 1000, 'rgba(110,120,255,0.3)']);
  const sx = mixv(CX, 540, fe), sy = mixv(Y0, 545, fe);
  // SSR 背後的虹光（蓄力時漸強，揭曉後留著當底）
  if (charge > 0) {
    const a = after < 0 ? charge : 0.75; ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let h = 0; h < 6; h++) godRays(ctx, sx, sy, 6, `hsla(${(h * 60 + t * 160) % 360},100%,60%,${0.11 * a})`, t * 0.7 + h * Math.PI / 18, 1700, 0.45, 14);
    const gr = ctx.createRadialGradient(sx, sy, 0, sx, sy, 520 + 240 * a); gr.addColorStop(0, `rgba(255,240,180,${0.5 * a})`); gr.addColorStop(1, 'rgba(255,200,120,0)'); ctx.fillStyle = gr; ctx.fillRect(-80, -80, W + 160, H + 160); ctx.restore();
  }
  const cards = [{ x: CX - 500, t0: 0.1, flip: 0.8, kind: 'r1', dir: -1 }, { x: CX + 500, t0: 0.19, flip: 1.05, kind: 'r2', dir: 1 }, { x: CX, t0: 0.28, flip: F3, kind: 'ssr', dir: 0 }];
  for (const c of cards) {
    const dk = lin(t, c.t0, c.t0 + 0.42); if (dk <= 0) continue; const k = eback(dk, 1.3);
    let x = CX + (c.x - CX) * k, y = 1500 - (1500 - Y0) * k, rot = (1 - k) * (c.dir || 0.4) * 0.7, s = 1, al = 1;
    const ssr = c.kind === 'ssr', fd = ssr ? 0.26 : 0.2, fk = lin(t, c.flip, c.flip + fd);
    if (ssr) {
      if (after >= 0) { const up = eback(lin(after, 0, 0.32), 1.8); s = 1 + 0.2 * up + (860 / CH - 1.2) * fe; x = sx; y = sy - 20 * up * (1 - fe) + Math.sin(t * 1.7) * 7 * fe; rot = -0.06 * fe + Math.sin(t * 1.3) * 0.012 * fe; }
      else if (charge > 0) { x += Math.sin(t * 60) * 7 * charge; rot += Math.sin(t * 47) * 0.035 * charge; s = 1 + 0.05 * charge; }
    } else {
      if (charge > 0 && after < 0) al = 1 - 0.45 * charge;   // 蓄力時兩張 R 卡退到暗處
      if (after >= 0) { const q = ei(lin(after, 0, 0.4)); x += c.dir * q * 1100; y -= q * 160; rot += c.dir * q * 1.6; al = 0.55 * (1 - q); }
    }
    const sq = Math.abs(Math.cos(Math.PI * fk)) || 0.001, lift = Math.sin(Math.PI * fk);
    ctx.save(); ctx.globalAlpha = al; ctx.translate(x, y - lift * 30); ctx.rotate(rot); ctx.scale(s * sq * (1 + lift * 0.06), s * (1 + lift * 0.06));
    ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 34; ctx.shadowOffsetY = 16 + lift * 20;
    if (fk < 0.5) { const bw = CARD_BACK.width * CH / CARD_BACK.height; ctx.drawImage(CARD_BACK, -bw / 2, -CH / 2, bw, CH); }
    else {
      ctx.shadowColor = 'transparent'; const r = cardFace(ctx, ssr ? 'ssr' : 'r', CH, t, c.kind);
      if (ssr && r) { ctx.globalAlpha = al * lin(after, 0.3, 0.5); ctx.font = `900 ${Math.round(CH * 0.06)}px 'Noto Sans TC'`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#5a3000'; ctx.fillText(P.name, 0, r.plateY, r.w * 0.56); }
    }
    ctx.restore();
    if (!ssr) sparkBurst(ctx, x, y, (t - c.flip) * 1.4, 10, 0.8, '#cfe8ff');
  }
  if (after >= 0) {
    ringBurst(ctx, CX, Y0, after, { r1: 1500, dur: 0.45 }); sparkBurst(ctx, CX, Y0 - 40, after, 22, 2.2, '#fff6c0');
    sparkleField(ctx, t, 26, sx - 420, sy - 480, sx + 420, sy + 480, Math.min(1, after * 3));
    if (t >= TT) { shardsV2(ctx, 1340, 370, t - TT); ringBurst(ctx, 1340, 370, t - TT, { r1: 1100 }); }
    heroTitle(ctx, t, 1340, 370, lin(t, TT, TT + 0.18), { maxW: 980, pk });
    plateV2(ctx, t, eo(lin(t, TT + 0.28, TT + 0.48)), 1350, 650, 1.0);
  }
  ctx.restore();
  if (after >= 0) confetti(ctx, t, F3 + 0.05, 60, ['#ffe27a', '#ff9ad0', '#8fd8ff', '#ffffff', '#c8a0ff'], 11);
  if (after >= 0) flash(ctx, (1 - lin(after, 0, 0.16)) * 0.6, '#fff3c0');
  if (t >= TT) flash(ctx, (1 - lin(t, TT, TT + 0.1)) * 0.25, '#eaffc0');
}
function v2Cards(ctx, t) { if (!CARD_BACK) return; runV2(ctx, t, { T: 1e9, exitKind: 'slice', pre: v2CardsScene }); }

// ---------------- 中量 2：小彈珠台 ----------------
function pinBoardV2(ctx, t, bx, by, bh) {   // 只畫盤面、球、燈、派彩（盤面座標照圖量），回傳入賞口的畫面座標
  const T = PIN_T, HIT = T.hit, s = bh / PIN_BOARD.height, bw = PIN_BOARD.width * s, t5 = T.first + (PIN_HITS.length - 1) * T.step, reach = t > t5 && t < HIT;
  const toS = (p) => [bx - bw / 2 + p[0] * s, by - bh / 2 + p[1] * s], [px, py] = toS(PIN_POCKET), BR = 18 * s;
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 40; ctx.shadowOffsetY = 18; ctx.drawImage(PIN_BOARD, bx - bw / 2, by - bh / 2, bw, bh); ctx.restore();
  for (let i = 0; i < PIN_HITS.length; i++) {   // 撞釘：釘子亮一下＋白圈擴散
    const l = t - (T.first + i * T.step); if (l < 0 || l > 0.3) continue; const p = toS([PIN_HITS[i][0], PIN_HITS[i][1] + 26]), q = l / 0.3;
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; const gg = ctx.createRadialGradient(p[0], p[1], 0, p[0], p[1], 34 * s * 1.6); gg.addColorStop(0, `rgba(255,250,210,${0.95 * (1 - q)})`); gg.addColorStop(1, 'rgba(255,230,120,0)'); ctx.fillStyle = gg; ctx.fillRect(p[0] - 80, p[1] - 80, 160, 160); ctx.restore();
    ctx.save(); ctx.strokeStyle = `rgba(255,255,255,${1 - q})`; ctx.lineWidth = 5 * (1 - q) + 1; ctx.beginPath(); ctx.arc(p[0], p[1], (10 + 34 * eo(q)) * s * 1.3, 0, 7); ctx.stroke(); ctx.restore();
  }
  for (let i = 0; i < PIN_BULBS.length; i++) {   // 入賞口跑燈
    let on = 0; if (reach) on = Math.floor((t - t5) * 22) % PIN_BULBS.length === i ? 1 : 0.15; else if (t >= HIT) on = (Math.floor((t - HIT) * 12) + i) % 2 ? 1 : 0.45; if (!on) continue;
    const b = toS(PIN_BULBS[i]), r = 34 * s * 1.3; ctx.save(); ctx.globalCompositeOperation = 'lighter'; const gg = ctx.createRadialGradient(b[0], b[1], 0, b[0], b[1], r); gg.addColorStop(0, `rgba(255,248,200,${on})`); gg.addColorStop(0.4, `rgba(255,200,120,${0.6 * on})`); gg.addColorStop(1, 'rgba(255,160,80,0)'); ctx.fillStyle = gg; ctx.fillRect(b[0] - r, b[1] - r, r * 2, r * 2); ctx.restore();
  }
  for (let k = 4; k >= 0; k--) { const bp = pinBallPos(t - k * 0.016); if (!bp) continue; const p = toS(bp); celBall(ctx, p[0], p[1], BR, k ? 0.16 * (5 - k) / 4 : 1); }
  if (t >= HIT) {
    const l = t - HIT;
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.filter = 'blur(14px)'; const bm = ctx.createLinearGradient(0, py, 0, py - 760 * s); bm.addColorStop(0, `rgba(255,236,170,${0.55 * Math.min(1, l * 5) * (1 - lin(l, 1.2, 2.2))})`); bm.addColorStop(1, 'rgba(255,236,170,0)'); ctx.fillStyle = bm; ctx.fillRect(px - 70 * s, py - 760 * s, 140 * s, 760 * s); ctx.restore();
    const lip = toS([0, 724])[1], tl = toS([95, 0])[0], tr = toS([550, 0])[0];
    ctx.save(); ctx.beginPath(); ctx.rect(bx - bw, by - bh, bw * 2, lip - (by - bh)); ctx.clip();
    for (let i = 0; i < 40; i++) { const q = l - (0.05 + R(i, 3) * 1.4); if (q < 0 || q > 0.8) continue; const x = px + (R(i, 5) - 0.5) * 620 * s * q, y = py + 30 * s + (-300 * q + 1700 * q * q) * s; celBall(ctx, clamp(x, tl, tr), y, BR * 0.9); }
    ctx.restore();
    const pile = Math.min(20, Math.floor(l * 14)); for (let i = 0; i < pile; i++) celBall(ctx, tl + 20 * s + R(i, 8) * (tr - tl - 40 * s), lip - BR * 0.6 - (i > 10 ? BR * 1.4 : 0), BR * 0.9);
  }
  return [px, py, s, bw];
}
function v2PinballScene(ctx, t) {
  const T = PIN_T, HIT = T.hit, t5 = T.first + (PIN_HITS.length - 1) * T.step, app = eo(lin(t, 0, 0.3)), TF = HIT + 0.62, TT = TF + 0.3;
  const th = hitStop(t, [HIT], 0.07), l = t - HIT, fe = eio(lin(t, HIT + 0.3, TF + 0.25));
  const bh = 960, bx = mixv(CX, 500, fe), by = 548 + (1 - eback(lin(t, 0, 0.45), 1.3)) * 1100;
  const s = bh / PIN_BOARD.height, py0 = by - bh / 2 + PIN_POCKET[1] * s;
  const reachK = sstep(lin(t, t5, HIT)), z = 1.014 + 0.42 * reachK * (l < 0 ? 1 : 1 - eo(lin(l, 0.08, 0.5))) + (l >= 0 ? Math.exp(-l * 9) * 0.06 : 0);
  const pk = decay(t, [[HIT, 1], [TT, 0.8]], 10);
  ctx.save(); camV2(ctx, bx, mixv(by, py0 - 60, reachK * (l < 0 ? 1 : 1 - eo(lin(l, 0.08, 0.5)))), z); shakeAt(ctx, t, pk * 18);
  dimBG(ctx, app, [bx, by, 900, t >= HIT ? 'rgba(255,210,90,0.32)' : 'rgba(90,220,255,0.2)']);
  if (t >= HIT) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; godRays(ctx, bx, py0, 18, `rgba(255,190,50,${0.17 * Math.min(1, l * 4)})`, t * 0.4, 1700, 0.42, 16); ctx.restore(); }
  ctx.save(); ctx.translate(bx, by); ctx.rotate(-0.025 * fe + (t < 0.6 ? Math.sin(t * 30) * 0.01 * (1 - lin(t, 0.3, 0.6)) : 0)); ctx.translate(-bx, -by);
  const [px, py] = pinBoardV2(ctx, th, bx, by, bh);
  // 入賞後：頭像從入賞口上方彈出
  const rk = lin(l, 0.5, 0.85); if (rk > 0) { const s2 = popK(rk, 2.2), yy = py - 150 - 190 * eo(rk);
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; godRays(ctx, px, yy, 14, 'rgba(255,240,170,0.28)', -t * 0.8, 260, 0.45, 6); ctx.restore();
    ctx.save(); ctx.translate(px, yy); ctx.scale(s2, s2); bustSafe(ctx, 0, 0, 128, t); ctx.restore(); }
  ctx.restore();
  if (t > t5 && l < 0) wordV2(ctx, 'チャンス!', bx + 420, py0 - 300, lin(t, t5, t5 + 0.14), { s: 0.56, fill: Math.floor(t * 12) % 2 ? '#ff3a4a' : '#ffe14a', beat: Math.sin(t * 26) * 0.03, rot: -0.1 });
  if (l >= 0 && l < 0.75) { ctx.save(); ctx.globalAlpha = 1 - lin(l, 0.55, 0.75); wordV2(ctx, '入賞!!', px + 20, py - 250, lin(l, 0, 0.14), { s: 1.05, fill: '#ffd21a', rot: -0.08 }); ctx.restore(); ringBurst(ctx, px, py, l, { r1: 1200, dur: 0.45 }); sparkBurst(ctx, px, py - 40, l, 20, 2, '#fff6c0'); }
  if (t >= TT) { shardsV2(ctx, 1350, 370, t - TT); ringBurst(ctx, 1350, 370, t - TT, { r1: 1100 }); }
  heroTitle(ctx, t, 1350, 370, lin(t, TT, TT + 0.18), { maxW: 980, pk });
  plateV2(ctx, t, eo(lin(t, TT + 0.28, TT + 0.48)), 1360, 650, 1.0);
  ctx.restore();
  if (l >= 0) flash(ctx, (1 - lin(l, 0, 0.14)) * 0.55, '#fff6c0');
  if (t >= TT) flash(ctx, (1 - lin(t, TT, TT + 0.1)) * 0.25, '#eaffc0');
}
function v2Pinball(ctx, t) { if (!PIN_BOARD) return; runV2(ctx, t, { T: 1e9, exitKind: 'whipL', pre: v2PinballScene }); }

// ---------------- 中量 3：衝線拍照 ----------------
const FIN2 = { ARCX: 1250, ARCB: 1010, AH: 880, GH: 800 };
function finSceneV2(ctx, t, still = false) {   // 跑道、拱門、緞帶、衝刺中的角色（世界座標）
  const { ARCX, ARCB, AH, GH } = FIN2, aw = FIN_ARCH.width * AH / FIN_ARCH.height;
  const tr = ctx.createLinearGradient(0, ARCB - 80, 0, ARCB + 80); tr.addColorStop(0, '#d2583e'); tr.addColorStop(1, '#8a2a1e');
  ctx.fillStyle = tr; ctx.beginPath(); ctx.moveTo(-900, ARCB - 36); ctx.lineTo(W + 900, ARCB - 76); ctx.lineTo(W + 900, ARCB + 200); ctx.lineTo(-900, ARCB + 200); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 5; for (const yy of [ARCB - 8, ARCB + 46]) { ctx.beginPath(); ctx.moveTo(-900, yy + 30); ctx.lineTo(W + 900, yy - 12); ctx.stroke(); }
  ctx.drawImage(FIN_ARCH, ARCX - aw / 2, ARCB - AH, aw, AH);
  const ty = ARCB - AH * 0.45, x0 = ARCX - aw * 0.31, x1 = ARCX + aw * 0.31;
  ctx.save(); ctx.strokeStyle = '#ff2a4a'; ctx.lineWidth = 11; ctx.lineCap = 'round';
  if (t < FIN_BREAK) { const tens = lin(t, FIN_BREAK - 0.12, FIN_BREAK); ctx.beginPath(); ctx.moveTo(x0, ty); ctx.quadraticCurveTo(ARCX + 60 * tens, ty + 18 + 30 * tens, x1, ty); ctx.stroke(); }
  else { const l = t - FIN_BREAK; for (const sg of [-1, 1]) { const xa = sg < 0 ? x0 : x1; ctx.beginPath(); ctx.moveTo(xa, ty);
    for (let j = 1; j <= 12; j++) { const u = j / 12; ctx.lineTo(xa + (ARCX - xa) * u * (1 - Math.min(1, l * 2.2)) + sg * u * 46 * Math.min(1, l * 3), ty + u * u * 300 * Math.min(1, l * 2.5) + Math.sin(u * 8 + l * 14) * 12 * u); } ctx.stroke(); } }
  ctx.restore();
  const rk = lin(t, 0.4, FIN_BREAK), sm = sstep(rk), gx = -420 + (ARCX + 50 + 420) * sm + (t > FIN_BREAK ? (t - FIN_BREAK) * 160 : 0), gy = ARCB - GH / 2 + 30 - Math.abs(Math.sin(t * 24)) * 22, lean = 0.13;
  if (GIRL && rk > 0) {
    if (!still && t < FIN_BREAK + 0.1) {
      for (let k = 1; k <= 5; k++) drawImg(ctx, silC(GIRL_SIL, `hsl(${150 + k * 22},100%,70%)`), gx - k * 84, gy + k * 3, GH, lean, 0.26 * (1 - k / 6));
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 18; i++) { const yy = ARCB - GH + R(i, 1) * (GH - 40), len = 220 + R(i, 2) * 360; ctx.fillStyle = `rgba(255,255,255,${0.22 + R(i, 3) * 0.3})`; ctx.fillRect(gx - 300 - len - ((t * 3400 + R(i, 4) * 900) % 500), yy, len, 3 + R(i, 5) * 3); }
      ctx.restore();
    }
    ctx.save(); outlineV2(ctx, GIRL_SIL, gx, gy, GH, lean, '#22d36a', 9); outlineV2(ctx, GIRL_SIL, gx, gy, GH, lean, '#fff', 4, 10); drawImg(ctx, GIRL, gx, gy, GH, lean); ctx.restore();
    if (!still) for (let i = 0; i < 8; i++) { const l = (t * 4 + R(i, 7)) % 1; ctx.fillStyle = `rgba(255,240,220,${0.4 * (1 - l)})`; ctx.beginPath(); ctx.arc(gx - 90 - l * 220, ARCB + 24 - l * 40, 12 + l * 34, 0, 7); ctx.fill(); }
  }
}
let _finPhoto2 = null;
function v2FinishScene(ctx, t) {
  const { ARCX, ARCB, AH } = FIN2, app = eo5(lin(t, 0, 0.35));
  if (t < FIN_SNAP) {
    const th = hitStop(t, [FIN_BREAK], 0.06), pan = (1 - sstep(lin(t, 0.3, 1.42))) * 560, pk = decay(t, [[FIN_BREAK, 1]], 12);
    ctx.save(); dimBG(ctx, app, [ARCX - pan, 560, 1000, 'rgba(120,255,160,0.16)']);
    camV2(ctx, ARCX - 150, 640, 1.014 + 0.08 * sstep(lin(t, 0.9, FIN_BREAK)) + pk * 0.04); shakeAt(ctx, t, pk * 16);
    ctx.globalAlpha = app; ctx.translate(pan, (1 - app) * 320); finSceneV2(ctx, th); ctx.restore();
    const gk = lin(t, 0.14, 0.4); if (gk > 0 && t < 1.0) { ctx.save(); ctx.globalAlpha = 1 - lin(t, 0.8, 1.0); wordV2(ctx, 'GO!!', 420, 300, gk, { s: 1.35, fill: '#ff3a4a', rot: -0.1, beat: Math.sin(t * 22) * 0.02 }); ctx.restore(); }
    if (t >= FIN_BREAK) {
      for (const f of [[ARCX - 330, 400, 0.02], [ARCX + 280, 310, 0.05], [ARCX - 60, 240, 0.08]]) { const l = t - FIN_BREAK - f[2]; if (l > 0 && l < 0.1) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; star4(ctx, f[0], f[1], 150 * (1 - l / 0.1), '#fff', 1); ctx.restore(); } }
      confetti(ctx, t, FIN_BREAK - 0.2, 70, ['#ffd24a', '#ff7aa8', '#7cc8ff', '#9dff8a', '#fff'], 9);
    }
    return;
  }
  // 快門白閃 → 畫面定格縮成一張拍立得（左），標題在右
  const key = P.name + '|' + CFG.n + '|' + (GIRL ? GIRL.width : 0);
  if (!_finPhoto2 || _finPhoto2.key !== key) {
    const c = mk(), x = c.getContext('2d'), sky = x.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#4a8fe0'); sky.addColorStop(0.7, '#bfe6ff'); sky.addColorStop(1, '#fff3c8'); x.fillStyle = sky; x.fillRect(0, 0, W, H);
    x.save(); x.globalCompositeOperation = 'lighter'; godRays(x, ARCX, 300, 16, 'rgba(255,255,255,0.16)', 0.2, 1800, 0.45, 12); x.restore();
    finSceneV2(x, FIN_BREAK + 0.07, true);
    const ph = mk(900, 620), px = ph.getContext('2d'); px.drawImage(c, ARCX - 640, ARCB - 850, 1290, 889, 0, 0, 900, 620); _finPhoto2 = { key, img: ph };
  }
  const l = t - FIN_SNAP, k = eo5(lin(l, 0.06, 0.52)), TT = FIN_SNAP + 0.62, pk = decay(t, [[FIN_SNAP, 0.6], [TT, 0.8]], 11);
  const pw = mixv(1500, 760, k), phh = pw * 620 / 900, pxc = mixv(CX, 500, k), pyc = mixv(CY - 20, 520, k), pad = pw * 0.035;
  ctx.save(); camV2(ctx, CX, CY, 1.014 + pk * 0.03); shakeAt(ctx, t, pk * 12);
  dimBG(ctx, 1, [1300, 500, 1000, 'rgba(120,255,160,0.2)']);
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; godRays(ctx, pxc, pyc, 16, `rgba(190,255,200,${0.1 * k})`, t * 0.3, 1600, 0.4, 16); ctx.restore();
  ctx.save(); ctx.translate(pxc, pyc + Math.sin(t * 1.8) * 6 * k); ctx.rotate(-0.07 * k + Math.sin(t * 1.3) * 0.01 * k);
  ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 40; ctx.shadowOffsetY = 18; ctx.fillStyle = '#fbfbf6'; ctx.fillRect(-pw / 2 - pad, -phh / 2 - pad, pw + pad * 2, phh + pad * 5.2); ctx.shadowColor = 'transparent';
  ctx.drawImage(_finPhoto2.img, -pw / 2, -phh / 2, pw, phh);
  ctx.font = `700 ${Math.round(pw * 0.06)}px ${HAND}`; ctx.fillStyle = '#334'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('PHOTO FINISH!  ' + P.name, 0, phh / 2 + pad * 2.5, pw * 0.94);
  ctx.restore();
  sparkleField(ctx, t, 18, pxc - 480, pyc - 380, pxc + 480, pyc + 420, k);
  if (t >= TT) { shardsV2(ctx, 1420, 360, t - TT); ringBurst(ctx, 1420, 360, t - TT, { r1: 1100 }); }
  heroTitle(ctx, t, 1420, 360, lin(t, TT, TT + 0.18), { maxW: 900, pk });
  plateV2(ctx, t, eo(lin(t, TT + 0.28, TT + 0.48)), 1430, 640, 0.94);
  ctx.restore();
  confetti(ctx, t, FIN_BREAK - 0.2, 70, ['#ffd24a', '#ff7aa8', '#7cc8ff', '#9dff8a', '#fff'], 9);
  if (l < 0.2) flash(ctx, (1 - l / 0.2) * 0.9, '#fff');
  if (t >= TT) flash(ctx, (1 - lin(t, TT, TT + 0.1)) * 0.25, '#eaffc0');
}
function v2Finish(ctx, t) { if (!FIN_ARCH) return; runV2(ctx, t, { T: 1e9, exitKind: 'smear', pre: v2FinishScene }); }

// ---------------- 中量 4：單發煙火 ----------------
function fwBurst(ctx, x, y, q, dur, n, r, hue, seed, lw = 4) {   // 菊花型煙火：帶尾巴的光條＋末端閃粉
  if (q < 0 || q > dur) return; const p = q / dur, e = eo(p);
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + R(i, seed) * 0.12, rr = e * r * (0.82 + R(i, seed + 1) * 0.3), xx = x + Math.cos(a) * rr, yy = y + Math.sin(a) * rr + 150 * p * p, tl = (1 - p) * r * 0.22 + 10;
    ctx.strokeStyle = `hsla(${(hue + R(i, seed + 2) * 40) % 360},100%,${72 + 18 * (1 - p)}%,${1 - p * p})`; ctx.lineWidth = lw * (1 - p * 0.6); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(xx, yy); ctx.lineTo(xx - Math.cos(a) * tl, yy - Math.sin(a) * tl - 20 * p); ctx.stroke();
    if (p > 0.45 && (i + Math.floor(q * 30)) % 3 === 0) { ctx.fillStyle = `rgba(255,250,220,${(1 - p) * 0.9})`; ctx.beginPath(); ctx.arc(xx + (R(i, seed + 3) - 0.5) * 16, yy + (R(i, seed + 4) - 0.5) * 16, 2.4, 0, 7); ctx.fill(); } }
}
function v2FireworkScene(ctx, t) {
  const D = CFG.dur, BURST = 1.0, l = t - BURST, app = eo(lin(t, 0, 0.35)), TX = 1070, TY = 372, TT = BURST + 0.62;
  const pts = textPoints('×' + CFG.n, "300px 'Dela Gothic One'", 6), mx = pts.reduce((a, p) => Math.max(a, Math.abs(p[0])), 1), SC = Math.min(1.42, 560 / mx), wide = mx * SC > 520;   // 位數多就縮小，標籤移到上面
  const pk = decay(t, [[BURST, 1], [TT, 0.7], [1.8, 0.3], [2.25, 0.3], [2.7, 0.3]], 9);
  ctx.save(); camV2(ctx, CX, 420, 1.014 + pk * 0.035 + lin(t, 0.25, BURST) * 0.03); shakeAt(ctx, t, pk * 14);
  ctx.save(); ctx.globalAlpha = app; const sky = ctx.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, 'rgba(6,5,30,0.9)'); sky.addColorStop(0.75, 'rgba(14,10,46,0.78)'); sky.addColorStop(1, 'rgba(30,14,60,0.6)'); ctx.fillStyle = sky; ctx.fillRect(-80, -80, W + 160, H + 160);
  for (let i = 0; i < 90; i++) { const tw = 0.5 + 0.5 * Math.sin(t * (2 + R(i, 3) * 4) + i); ctx.fillStyle = `rgba(255,255,255,${0.55 * tw})`; ctx.beginPath(); ctx.arc(R(i, 1) * W, R(i, 2) * 760, 1 + R(i, 4) * 1.8, 0, 7); ctx.fill(); }
  ctx.restore();
  if (l >= 0) { const a = Math.exp(-l * 2.2); ctx.save(); ctx.globalCompositeOperation = 'lighter'; const gr = ctx.createRadialGradient(TX, TY, 0, TX, TY, 1300); gr.addColorStop(0, `rgba(255,190,90,${0.42 * a})`); gr.addColorStop(0.35, `rgba(255,120,60,${0.16 * a})`); gr.addColorStop(1, 'rgba(120,40,80,0)'); ctx.fillStyle = gr; ctx.fillRect(-80, -80, W + 160, H + 160); ctx.restore(); }
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  if (t < BURST) {   // 升空：咻一聲上去，尾巴搖晃
    const k = eo(lin(t, 0.22, BURST)), y = 1160 - (1160 - TY) * k, x = TX + Math.sin(t * 11) * 9 * (1 - k);
    for (let i = 0; i < 60; i++) { const t2 = t - i * 0.01; if (t2 < 0.22) break; const kk = eo(lin(t2, 0.22, BURST)); ctx.fillStyle = `rgba(255,${190 + R(i, 1) * 60 | 0},120,${(1 - i / 60) * 0.85})`; ctx.beginPath(); ctx.arc(TX + Math.sin(t2 * 11) * 9 * (1 - kk) + (R(i, 2) - 0.5) * 14 * (i / 60), 1160 - (1160 - TY) * kk + R(i, 7) * 12, 6 * (1 - i / 60) + 1, 0, 7); ctx.fill(); }
    star4(ctx, x, y, 34 + Math.sin(t * 50) * 8, '#fff8d0', 1);
  } else {
    fwBurst(ctx, TX, TY, l, 1.5, 96, 760, 38, 11, 6); fwBurst(ctx, TX, TY, l - 0.06, 1.3, 60, 430, 330, 17, 4);
    for (const [bt, bx, by, hue, r] of [[1.8, 330, 250, 320, 300], [2.25, 1640, 300, 190, 320], [2.7, 520, 190, 120, 260], [3.1, 1500, 210, 50, 280]]) fwBurst(ctx, bx, by, t - bt, 1.2, 64, r, hue, bt * 10, 4);
    // 粒子排成「×N」
    for (let i = 0; i < pts.length; i++) { const [px, py] = pts[i], k = eo5(lin(l, 0.04 + R(i, 21) * 0.16, 0.5 + R(i, 21) * 0.16)); if (k <= 0) continue;
      const a0 = R(i, 24) * Math.PI * 2, sx = TX + px * SC * k + (1 - k) * Math.cos(a0) * 520, sy = TY + py * SC * k + (1 - k) * Math.sin(a0) * 520;
      const tw = 0.62 + 0.38 * Math.sin(t * 14 + i * 1.7), al = Math.min(1, k * 1.6) * tw, hue = 42 + 16 * Math.sin(i * 0.05 + t * 2);
      ctx.fillStyle = `hsla(${hue},100%,${56 + 20 * tw}%,${al})`; ctx.beginPath(); ctx.arc(sx, sy, 6.2, 0, 7); ctx.fill(); ctx.fillStyle = `rgba(255,252,230,${al * 0.85})`; ctx.beginPath(); ctx.arc(sx, sy, 2.4, 0, 7); ctx.fill();
      if ((i + Math.floor(t * 20)) % 23 === 0) { const d = ((t * 1.3 + R(i, 25)) % 1); ctx.fillStyle = `rgba(255,236,170,${0.7 * (1 - d)})`; ctx.beginPath(); ctx.arc(sx + (R(i, 26) - 0.5) * 20, sy + d * 150, 2.2, 0, 7); ctx.fill(); } }   // 往下飄的火星
    star4(ctx, TX, TY, 520 * Math.exp(-l * 7), '#fff', Math.min(1, Math.exp(-l * 5) * 1.4));
  }
  ctx.restore();
  if (l >= 0) {
    ringBurst(ctx, TX, TY, l, { r1: 1500, dur: 0.5, sq: 1 });
    wordV2(ctx, LX('gift'), 420, wide ? 168 : 300, lin(t, TT, TT + 0.16), { s: wide ? 1.0 : 1.45, maxW: 520, fill: palFill(ctx, -70, 70, t, PAL.green), rot: -0.08, stroke: '#063a1a' });
    if (t >= TT) ringBurst(ctx, 420, wide ? 168 : 300, t - TT, { r1: 800 });
    const bk = lin(t, TT + 0.2, TT + 0.5); if (bk > 0) { ctx.save(); ctx.translate(318, 742); const s = popK(bk, 2.2); ctx.scale(s, s); bustSafe(ctx, 0, 0, 122, t); ctx.restore(); }
    plateV2(ctx, t, eo(lin(t, TT + 0.3, TT + 0.5)), 1000, 750, 1.08);
  }
  ctx.restore();
  if (l >= 0) flash(ctx, (1 - lin(l, 0, 0.18)) * 0.6, '#fff3d0');
  if (t >= TT) flash(ctx, (1 - lin(t, TT, TT + 0.1)) * 0.22, '#eaffc0');
}
function v2Firework(ctx, t) { runV2(ctx, t, { T: 1e9, exitKind: 'crt', pre: v2FireworkScene }); }

VARS.g5[1] = { name: '抽卡翻牌', fn: v2Cards, dur: 4.8 };
VARS.g5[2] = { name: '小彈珠台', fn: v2Pinball, dur: 4.8 };
VARS.g5[3] = { name: '衝線拍照', fn: v2Finish, dur: 4.6 };
VARS.g5[4] = { name: '單發煙火', fn: v2Firework, dur: 4.6 };

// ======================= V2 超大（g50）：保留變化＋機關合體／擲骰／流星墜落／演唱會轉播 =======================

// ---------------- 超大 1：保留變化＋機關合體 ----------------
const GM2 = { hold: 0.3, chg: [0.75, 1.25, 1.75, 2.25, 2.85], fly: 3.3, gattai: 3.85, labels: ['', 'チャンス', 'チャンス!', '激アツ!!', '超激アツ!!', '虹保留!!!'], bgc: ['#2a2a4a', '#123a7a', '#0e5a2e', '#7a0a1e', '#7a4a00', '#5a1a7a'] };
function crestV2(ctx, cx, cy, cw, e = 1) {   // e：四塊合體進度（0 = 在畫面外）
  const ch = cw * CREST.height / CREST.width;
  for (const [sx, sy, sw, sh, dx, dy] of [[0, 0, 0.34, 1, -1300, 0], [0.66, 0, 0.34, 1, 1300, 0], [0.34, 0, 0.32, 0.5, 0, -900], [0.34, 0.5, 0.32, 0.5, 0, 900]])
    ctx.drawImage(CREST, sx * CREST.width, sy * CREST.height, sw * CREST.width, sh * CREST.height, cx - cw / 2 + sx * cw + dx * (1 - e), cy - ch / 2 + sy * ch + dy * (1 - e), sw * cw + 1, sh * ch + 1);
}
function v2GimmickPre(ctx, t) {
  const T = GM2, app = eo(lin(t, 0, 0.3)); let lv = 0; for (const c of T.chg) if (t >= c) lv++;
  const lc = lv ? T.chg[lv - 1] : -9, q = t - lc, hits = T.chg.map((c, i) => [c, 0.45 + i * 0.14]), pk = decay(t, hits, 10), fly = lin(t, T.fly, T.gattai);
  ctx.save(); camV2(ctx, 960, 560, 1.014 + pk * 0.06 + lv * 0.012); shakeAt(ctx, t, pk * 26 + lv * 1.2);
  ctx.save(); ctx.globalAlpha = app; const gr = ctx.createRadialGradient(960, 560, 0, 960, 560, 1300); gr.addColorStop(0, T.bgc[lv]); gr.addColorStop(1, '#05030c'); ctx.fillStyle = gr; ctx.fillRect(-80, -80, W + 160, H + 160);
  if (lv >= 2) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.25 + lv * 0.09; speedLines(ctx, 960, 560, 60, 330, lv >= 5 ? `hsla(${(t * 300) % 360},100%,70%,0.5)` : 'rgba(255,255,255,0.3)', Math.floor(t * 20), 0, 1); ctx.restore(); }
  ctx.restore();
  // 中央的大保留玉：每變一次色就脹大一圈；起飛時炸成光
  const orbA = 1 - fly;
  if (orbA > 0) {
    const r = (150 + lv * 22) * (1 + (lv && q < 0.25 ? 0.5 * Math.sin(q / 0.25 * Math.PI) : 0)) * (lv >= 5 ? 1 + 0.05 * Math.sin(t * 14) : 1) * eback(lin(t, T.hold - 0.2, T.hold + 0.2), 1.6) * (1 + fly * 2);
    ctx.save(); ctx.globalAlpha = orbA; ctx.globalCompositeOperation = 'lighter'; const gl = ctx.createRadialGradient(960, 540, r * 0.6, 960, 540, r * 2.4); gl.addColorStop(0, lv >= 5 ? `hsla(${(t * 300) % 360},100%,70%,0.6)` : HOLD_COL[Math.min(4, lv)][0] + '99'); gl.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = gl; ctx.fillRect(960 - r * 2.4, 540 - r * 2.4, r * 4.8, r * 4.8); ctx.restore();
    ctx.save(); ctx.globalAlpha = orbA; holdIcon(ctx, 960, 540 + Math.sin(t * 3) * 8, r, lv, t); ctx.restore();
    if (lv) { ringBurst(ctx, 960, 540, q, { r0: r, r1: 1100, dur: 0.4, sq: 1, w: 24 }); sparkBurst(ctx, 960, 540, q, 14 + lv * 3, 1.6 + lv * 0.4, lv >= 5 ? '#fff' : HOLD_COL[Math.min(4, lv)][0]); }
    // 下方排隊的保留（3 顆白的）
    ctx.save(); ctx.globalAlpha = orbA * app; ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.beginPath(); ctx.roundRect(700, 900, 520, 116, 58); ctx.fill(); for (let i = 0; i < 3; i++) holdIcon(ctx, 800 + i * 160, 958, 40, 0, t); ctx.restore();
  }
  // 機關四塊從四個方向撞進來
  if (t >= T.fly) { ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 40; crestV2(ctx, 960, 540, 1500, fly * fly); ctx.restore(); }
  ctx.restore();
  if (lv && t < T.fly) { const colr = lv >= 5 ? rainbowFill(ctx, -70, 70, t) : lv >= 3 ? '#ff3a4a' : lv === 2 ? '#5cff70' : '#8fe0ff';
    wordV2(ctx, T.labels[lv], 960, 215, lin(q, 0, 0.12), { s: 0.95 + lv * 0.13, fill: colr, rot: -0.04, beat: Math.sin(t * 22) * 0.02 * lv, stroke: lv >= 3 ? '#3a0010' : '#0a1450' }); }
  if (t >= T.fly) wordV2(ctx, '合体!!', 960, 930, lin(t, T.fly + 0.1, T.fly + 0.25), { s: 1.2, fill: '#ffd21a', rot: -0.04, stroke: '#3a1400', beat: Math.sin(t * 30) * 0.03 });
  for (const c of T.chg) if (t >= c && t < c + 0.1) flash(ctx, (1 - (t - c) / 0.1) * 0.28, '#fff');
}
function v2GimmickFin(ctx, m, t) {
  finaleV2(ctx, m, t, { lay: 'C', tGirl: 0.3, tTitle: 0.75, bgC: [960, 470], title: { y: 640 }, plate: { y: 832 }, mascot: { y: 800 },
    back: (c, mm, tt, pk) => { c.save(); c.globalCompositeOperation = 'lighter'; godRays(c, 960, 470, 16, 'rgba(255,255,255,0.22)', tt * 0.6, 1900, 0.4, 16); c.filter = 'blur(40px)'; c.fillStyle = `hsla(${(tt * 200) % 360},100%,70%,0.45)`; c.beginPath(); c.ellipse(960, 470, 700, 400, 0, 0, 7); c.fill(); c.restore();
      for (let i = 0; i < 3; i++) ringBurst(c, 960, 470, mm - i * 0.08, { r1: 1500, dur: 0.7, sq: 1, w: 26 });
      c.save(); c.shadowColor = 'rgba(40,0,60,0.5)'; c.shadowBlur = 40; crestV2(c, 960, 470 + Math.sin(tt * 1.5) * 8, 1500 * (1 + pk * 0.03 + Math.exp(-mm * 9) * 0.08)); c.restore(); coinFountain(c, mm, 0, 3.2, 160); } });
}
function v2Gimmick(ctx, t) { if (!CREST) return; runV2(ctx, t, { T: GM2.gattai, exitKind: 'smear', pre: v2GimmickPre, fin: v2GimmickFin }); }

// ---------------- 超大 2：擲骰（ゾロ目） ----------------
// ---------- 立體骰子（正交投影）：三個可見面、照實際朝向畫點數；平塗兩階明暗＋深色描線 ----------
const m3mul = (a, b) => { const r = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]; return r; };
const m3v = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
const rotX3 = (a) => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, -s, 0, s, c]; };
const rotY3 = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 1, 0, -s, 0, c]; };
const rotZ3 = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, s, c, 0, 0, 0, 1]; };
const DIE_VIEW = m3mul(rotX3(0.62), rotY3(-0.5));   // 鏡頭：往下看 35 度、偏一點側面，同時看得到上、前、右三面
const DIE_FACES = [   // 法線、面上的兩個軸、點數（對面相加為 7）：上 6、下 1、左 5、右 2、前 3、後 4
  [[0, 1, 0], [1, 0, 0], [0, 0, 1], 6], [[0, -1, 0], [1, 0, 0], [0, 0, -1], 1], [[-1, 0, 0], [0, 0, 1], [0, 1, 0], 5],
  [[1, 0, 0], [0, 0, -1], [0, 1, 0], 2], [[0, 0, 1], [1, 0, 0], [0, 1, 0], 3], [[0, 0, -1], [-1, 0, 0], [0, 1, 0], 4]];
function dieRest(M) { let lo = 1e9; for (const sx of [-0.5, 0.5]) for (const sy of [-0.5, 0.5]) for (const sz of [-0.5, 0.5]) lo = Math.min(lo, m3v(M, [sx, sy, sz])[1]); return -lo; }   // 目前朝向下，骰子中心離桌面的高度（邊長為 1）
function die3D(ctx, x, y, s, M, o = {}) {   // (x,y) = 桌面上的接觸點；o.px 中心的水平位移（邊長倍數）、o.lift 離桌高度（像素）、o.glow
  const h = dieRest(M), P = m3v(DIE_VIEW, [o.px || 0, h, 0]), cx = x + P[0] * s, cy = y - P[1] * s - (o.lift || 0);
  const sh = m3v(DIE_VIEW, [o.px || 0, 0, 0]), ls = 1 / (1 + (o.lift || 0) / 500);
  ctx.save(); ctx.fillStyle = `rgba(0,0,0,${0.32 * ls})`; ctx.beginPath(); ctx.ellipse(x + sh[0] * s, y - sh[1] * s + s * 0.06, s * 0.78 * ls, s * 0.4 * ls, 0, 0, 7); ctx.fill(); ctx.restore();
  const VM = m3mul(DIE_VIEW, M);
  ctx.save(); ctx.translate(cx, cy); ctx.lineJoin = 'round';
  if (o.glow > 0) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.filter = 'blur(30px)'; ctx.fillStyle = `rgba(255,220,120,${o.glow})`; ctx.beginPath(); ctx.arc(0, 0, s * 0.95, 0, 7); ctx.fill(); ctx.restore(); }
  // 深色底（八個頂點的外框），圓角之間的縫才不會透出背景
  const pts = []; for (const sx of [-0.5, 0.5]) for (const sy of [-0.5, 0.5]) for (const sz of [-0.5, 0.5]) { const p = m3v(VM, [sx, sy, sz]); pts.push([p[0] * s, -p[1] * s]); }
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const cr = (o2, a, b) => (a[0] - o2[0]) * (b[1] - o2[1]) - (a[1] - o2[1]) * (b[0] - o2[0]), lo = [], up = [];
  for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (const p of pts.slice().reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  const hull = lo.slice(0, -1).concat(up.slice(0, -1));
  ctx.fillStyle = '#2b1a3a'; ctx.strokeStyle = '#2b1a3a'; ctx.lineWidth = s * 0.05; ctx.beginPath(); hull.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); ctx.fill(); ctx.stroke();
  for (const [n, u, v, num] of DIE_FACES) {
    const nv = m3v(VM, n); if (nv[2] <= 0.015) continue;   // 背對鏡頭的面不畫
    const C = m3v(VM, [n[0] * 0.5, n[1] * 0.5, n[2] * 0.5]), U = m3v(VM, u), Vv = m3v(VM, v), wn = m3v(M, n);
    const lit = wn[1] * 0.75 + wn[2] * 0.45 - wn[0] * 0.3;   // 光從左上前方來
    ctx.save(); ctx.transform(U[0] * s, -U[1] * s, Vv[0] * s, -Vv[1] * s, C[0] * s, -C[1] * s);
    ctx.fillStyle = lit > 0.55 ? '#ffffff' : lit > 0.1 ? '#e6def2' : '#c4b8d8'; ctx.beginPath(); ctx.roundRect(-0.47, -0.47, 0.94, 0.94, 0.13); ctx.fill();
    const pc = num === 1 ? '#e8183a' : '#2b1a3a', pr = num === 1 ? 0.14 : 0.088; ctx.fillStyle = pc;
    for (const [px, py] of DICE_PIPS[num]) { ctx.beginPath(); ctx.arc(px * 0.27, -py * 0.27, pr, 0, 7); ctx.fill(); }
    ctx.restore();
  }
  ctx.restore();
}

function v2DicePre(ctx, t) {
  const T = DI_T, app = eo(lin(t, 0, 0.3)), won = t >= T.settle, l = t - T.settle, th = hitStop(t, [T.settle], 0.07);
  const zk = sstep(lin(t, T.land2 + 0.15, T.teeter)) * (won ? 1 - eo(lin(l, 0.02, 0.3)) : 1), pk = decay(t, [[T.land1, 0.5], [T.land2, 0.5], [T.settle, 1]], 10);
  ctx.save(); camV2(ctx, mixv(960, 1290, zk), mixv(540, 620, zk), 1.014 + 0.5 * zk + pk * 0.05); shakeAt(ctx, t, pk * 24 + (t > T.land2 && !won ? 3 : 0));
  ctx.save(); ctx.globalAlpha = app;
  if (!won) { const gg = ctx.createRadialGradient(960, 640, 0, 960, 640, 1200); gg.addColorStop(0, '#229a64'); gg.addColorStop(1, '#052a1c'); ctx.fillStyle = gg; ctx.fillRect(-80, -80, W + 160, H + 160);
    ctx.strokeStyle = '#d8a83a'; ctx.lineWidth = 16; ctx.strokeRect(54, 54, W - 108, H - 108); ctx.strokeStyle = 'rgba(255,230,160,0.35)'; ctx.lineWidth = 4; ctx.strokeRect(80, 80, W - 160, H - 160);
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; const sp = ctx.createRadialGradient(960, 640, 0, 960, 640, 700); sp.addColorStop(0, 'rgba(255,255,220,0.16)'); sp.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = sp; ctx.fillRect(0, 0, W, H); ctx.restore(); }
  else { rainbowBG2(ctx, t * 2.2, 960, 600); ctx.save(); ctx.globalCompositeOperation = 'lighter'; godRays(ctx, 960, 600, 16, 'rgba(255,255,255,0.2)', t * 0.5, 1900, 0.4, 16); ctx.restore(); }
  ctx.restore();
  const s = 236, TY = 700;
  {   // 左骰：翻滾落下，停在 6
    const u = lin(th, T.drop, T.land1), e = eo(u), x = mixv(180, 700, e), lift = Math.abs(Math.sin(u * Math.PI * 3)) * (1 - u) * 430 + (1 - u) * 300;
    const M = u < 1 ? m3mul(rotX3((1 - e) * 13), rotZ3((1 - e) * -9)) : rotY3(0);
    die3D(ctx, x, TY, s, M, { lift: lift + (won ? 40 * eo(lin(l, 0, 0.4)) + Math.sin(t * 5) * 8 : 0), glow: won ? 0.5 + 0.25 * Math.sin(t * 8) : 0 });
    if (t >= T.land1) sparkBurst(ctx, 700, TY - 60, t - T.land1, 12, 1.4, '#fff6c0');
  }
  {   // 右骰：落在 5 和 6 之間的稜上，搖了幾下才倒向 6（以著地的那條稜為支點）
    const u = lin(th, T.drop, T.land2), e = eo(u), E = -Math.PI / 4; let a = E, lift = 0, x = 1330;
    if (u < 1) { lift = Math.abs(Math.sin(u * Math.PI * 3)) * (1 - u) * 430 + (1 - u) * 300; x = mixv(1900, 1330, e); }
    else if (th < T.teeter) { const k = lin(th, T.land2, T.teeter); a = E - 0.3 * Math.sin(k * Math.PI * 3.5) * (1 - 0.35 * k) - 0.06 * Math.sin(th * 21) * k; }   // 往 5 那邊晃得比較多
    else { const q = lin(th, T.teeter, T.settle); a = E * (1 - eo5(q)) + 0.07 * Math.sin(q * Math.PI) * (1 - q); }
    const M = u < 1 ? m3mul(m3mul(rotX3((1 - e) * -12), rotY3((1 - e) * 5)), rotZ3(E)) : rotZ3(a);
    const px = u < 1 ? 0 : -(0.5 * Math.cos(a) + 0.5 * Math.sin(a));   // 支點固定在桌面，中心跟著移動
    die3D(ctx, x, TY, s, M, { px, lift: lift + (won ? 40 * eo(lin(l, 0, 0.4)) + Math.sin(t * 5 + 1) * 8 : 0), glow: won ? 0.5 + 0.25 * Math.sin(t * 8) : 0 });
    if (t >= T.land2) sparkBurst(ctx, 1330, TY - 60, t - T.land2, 12, 1.4, '#fff6c0');
  }
  if (won) { ringBurst(ctx, 1000, 620, l, { r1: 1500, dur: 0.45 }); coinFountain(ctx, t, T.settle, T.settle + 1.2, 80); }
  ctx.restore();
  if (t > T.land2 + 0.1 && !won) wordV2(ctx, 'あと一歩…!?', 560, 230, lin(t, T.land2 + 0.1, T.land2 + 0.24), { s: 0.95, fill: Math.floor(t * 8) % 2 ? '#ff3a4a' : '#ffe14a', rot: -0.06, stroke: '#2a0010', beat: Math.sin(t * 24) * 0.03 });
  if (won) { wordV2(ctx, 'ゾロ目!!', 960, 250, lin(l, 0, 0.16), { s: 1.8, big: 3, fill: rainbowFill(ctx, -70, 70, t), rot: -0.07, beat: Math.sin(t * 20) * 0.02, depth: 12 }); flash(ctx, (1 - lin(l, 0, 0.18)) * 0.8, '#fff'); }
}
function v2DiceFin(ctx, m, t) {   // 結尾：巨大數字（兩顆 6 在數字兩旁）
  finaleV2(ctx, m, t, { style: 'count', mascot: false,
    front: (c, mm, tt, pk) => { const k = eo5(lin(mm, 0.75, 1.15)); if (k <= 0) return;
      [[985, 905, 0.35, 0], [1660, 905, -0.3, 1]].forEach(([x, y, yaw, i]) => die3D(c, x, y, 118, m3mul(rotY3(yaw + (1 - k) * 4), rotX3((1 - k) * 6)), { lift: (1 - k) * 500 + Math.abs(Math.sin(tt * 4 + i)) * 10, glow: 0.4 + 0.25 * Math.sin(tt * 8) })); },
    back: (c, mm) => coinFountain(c, mm, 0, 3.4, 170) });
}
function v2Dice(ctx, t) { runV2(ctx, t, { T: DI_T.settle + 0.95, exitKind: 'slice', pre: v2DicePre, fin: v2DiceFin }); }

// ---------------- 超大 3：流星墜落 ----------------
function hillsV2(ctx, col, y0 = 880) { ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(-80, H + 80); ctx.lineTo(-80, y0 + 20); for (let x = -80; x <= W + 80; x += 80) ctx.lineTo(x, y0 + Math.sin(x * 0.006) * 46 + Math.sin(x * 0.017) * 22); ctx.lineTo(W + 80, H + 80); ctx.fill(); }
function v2MeteorPre(ctx, t) {
  const T = MT_T, app = eo(lin(t, 0, 0.3)), crashed = t >= T.crash, l = t - T.crash, u = lin(t, T.appear, T.crash), e = u * u;
  const pk = crashed ? Math.exp(-l * 4) : u * 0.3;
  ctx.save(); camV2(ctx, 960, 620, 1.02 + pk * 0.05 + (crashed ? 0 : 0.05 * e)); shakeAt(ctx, t, pk * 40);
  ctx.save(); ctx.globalAlpha = app;
  if (!crashed) { const gg = ctx.createLinearGradient(0, 0, 0, H); gg.addColorStop(0, '#0a0828'); gg.addColorStop(1, `rgb(${60 + 150 * u | 0},${30 + 20 * u | 0},70)`); ctx.fillStyle = gg; ctx.fillRect(-80, -80, W + 160, H + 160); }
  else rainbowBG2(ctx, t * 2.2, 960, 820);
  for (let i = 0; i < 130; i++) { const tw = 0.6 + 0.4 * Math.sin(t * 4 + i); if (i % 10 === 0) star4(ctx, R(i, 1) * W, R(i, 2) * 760, 10 + 10 * tw, '#fff', 0.8 * tw); else { ctx.fillStyle = `rgba(255,255,240,${0.3 + 0.6 * R(i, 3) * tw})`; ctx.fillRect(R(i, 1) * W, R(i, 2) * 760, 3, 3); } }
  for (let i = 0; i < 9; i++) { const st = 0.15 + i * 0.3, q = (t - st) / 0.5; if (q < 0 || q > 1 || st > T.crash) continue; const x = 200 + R(i, 4) * 1500 + 700 * q, y = 60 + R(i, 5) * 320 + 340 * q;   // 小流星
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; const gg = ctx.createLinearGradient(x - 300, y - 150, x, y); gg.addColorStop(0, 'rgba(255,255,255,0)'); gg.addColorStop(1, `rgba(255,250,220,${1 - q})`); ctx.strokeStyle = gg; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x - 300, y - 150); ctx.lineTo(x, y); ctx.stroke(); ctx.restore(); }
  if (!crashed && u > 0) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; const gl = ctx.createRadialGradient(960, 900, 0, 960, 900, 1100); gl.addColorStop(0, `rgba(255,120,60,${0.45 * e})`); gl.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = gl; ctx.fillRect(-80, -80, W + 160, H + 160); ctx.restore(); }
  hillsV2(ctx, crashed ? '#3a1a5a' : '#120822');
  ctx.restore();
  if (t > T.appear && !crashed) {   // 大流星：越來越大，拖著火尾
    const x = 1880 - 920 * e, y = -160 + 1000 * e, r = 40 + 260 * e;
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.filter = 'blur(12px)';
    for (let k = 0; k < 5; k++) { const tl = r * (3 + k * 1.2), gg = ctx.createLinearGradient(x + tl * 0.7, y - tl * 0.9, x, y); gg.addColorStop(0, 'rgba(255,120,40,0)'); gg.addColorStop(1, ['rgba(255,240,180,0.9)', 'rgba(255,190,80,0.7)', 'rgba(255,120,60,0.55)', 'rgba(255,80,120,0.4)', 'rgba(200,120,255,0.3)'][k]); ctx.fillStyle = gg; ctx.beginPath(); ctx.moveTo(x - r * 0.8, y - r * 0.2 + k * 6); ctx.lineTo(x + tl * 0.7, y - tl * 0.9); ctx.lineTo(x + r * 0.2, y + r * 0.8); ctx.fill(); }
    ctx.restore();
    for (let i = 0; i < 12; i++) { const q = (t * 3 + R(i, 9)) % 1; ctx.save(); ctx.globalCompositeOperation = 'lighter'; star4(ctx, x + q * r * 3 * (0.6 + R(i, 10) * 0.6) + (R(i, 11) - 0.5) * r, y - q * r * 3.6 + (R(i, 12) - 0.5) * r, (26 + r * 0.12) * (1 - q), '#fff2a8', 1 - q); ctx.restore(); }
    starShape(ctx, x, y, r, t * 6, '#ffd84a', '#7a3a00'); starShape(ctx, x - r * 0.12, y - r * 0.12, r * 0.45, t * 6, '#fff6c0');
  }
  if (crashed) {
    for (let i = 0; i < 3; i++) { const q = (l - i * 0.1) / 0.8; if (q < 0 || q > 1) continue; ctx.save(); ctx.globalAlpha = 1 - q; ctx.strokeStyle = '#fff6d0'; ctx.lineWidth = 34 * (1 - q) + 4; ctx.beginPath(); ctx.ellipse(960, 860, 100 + 1500 * eo(q), 40 + 420 * eo(q), 0, 0, 7); ctx.stroke(); ctx.restore(); }
    lightPillar(ctx, 960, 880, 620 + l * 200, Math.min(1, l * 4));
  }
  ctx.restore();
  if (u > 0.4 && !crashed) {   // 警告：上下黃黑警示帶＋紅色大字
    const a = eo(lin(u, 0.4, 0.5)); hazard(ctx, -70 + 70 * a, 70, t * 300); hazard(ctx, H - 70 * a, 70, -t * 300);
    ctx.save(); ctx.globalAlpha = 0.14 * a * (Math.floor(t * 8) % 2); ctx.fillStyle = '#ff2a3a'; ctx.fillRect(0, 0, W, H); ctx.restore();
    wordV2(ctx, 'WARNING!!', 720, 300, lin(u, 0.4, 0.48), { s: 1.1, fill: Math.floor(t * 10) % 2 ? '#ff2a3a' : '#ffe14a', rot: -0.06, stroke: '#1a0008', beat: Math.sin(t * 30) * 0.03 });
  }
  if (crashed) flash(ctx, (1 - lin(l, 0, 0.3)) * 0.9, '#fff');
}
function v2MeteorFin(ctx, m, t) {
  finaleV2(ctx, m, t, { style: 'vertical', tGirl: 0.02, tTitle: 0.5, girl: { x: 1400, from: 'below' }, bgC: [1400, 520],   // 結尾：直書大字
    back: (c, mm, tt, pk) => { const k = eback(lin(mm, 0, 0.45), 1.5);
      for (let i = 0; i < 46; i++) { const q = ((tt * 0.55 + R(i, 6)) % 1); starShape(c, R(i, 7) * W, -80 + q * 1300, 16 + R(i, 8) * 20, q * 6 + i, `hsl(${(i * 37) % 360},90%,75%)`, '#3a1a5a'); }   // 星星雨
      c.save(); c.shadowColor = 'rgba(255,240,170,0.9)'; c.shadowBlur = 60; starShape(c, 1400, 540, 640 * k * (1 + pk * 0.03), tt * 0.25, 'rgba(255,240,170,0.95)', '#c87a00'); c.restore();
      c.save(); c.globalCompositeOperation = 'lighter'; godRays(c, 1400, 540, 10, 'rgba(255,255,255,0.2)', -tt * 0.3, 1900, 0.3, 16); c.restore(); } });
}
function v2Meteor(ctx, t) { runV2(ctx, t, { T: MT_T.crash + 0.5, cutA: 0.6, exitKind: 'crt', pre: v2MeteorPre, fin: v2MeteorFin }); }

// ---------------- 超大 4：演唱會轉播 ----------------
function lasersV2(ctx, t, n = 9, a = 0.5) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (let i = 0; i < n; i++) { const ang = Math.PI / 2 + Math.sin(t * 2 + i) * 0.7, x = 120 + i * (W - 240) / (n - 1); ctx.strokeStyle = `hsla(${(i * 45 + t * 60) % 360},100%,65%,${a})`; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(x, 40); ctx.lineTo(x + Math.cos(ang) * 1600, 40 + Math.sin(ang) * 1600); ctx.stroke(); } ctx.restore(); }
function crowdV2(ctx, t, y0, sc = 1, rows = 1) {   // 觀眾剪影＋螢光棒；y0 = 頭頂大約高度
  for (let rw = rows - 1; rw >= 0; rw--) { const n = Math.round(30 / sc) + rw * 3;
    for (let i = 0; i < n; i++) { const x = (i + 0.5 + (rw % 2) * 0.5) * W / n + (R(i, 1 + rw) - 0.5) * 30, y = y0 - rw * 90 * sc + R(i, 2 + rw) * 50 * sc, hr = (42 + R(i, 3) * 10) * sc, wave = Math.sin(t * 7 + i * 0.6 + rw) * 0.5, hue = [330, 200, 50, 280][Math.floor(t * 1.5 + i + rw) % 4];
      ctx.save(); ctx.translate(x + 44 * sc, y + 10 * sc); ctx.rotate(wave); ctx.globalCompositeOperation = 'lighter'; ctx.filter = 'blur(4px)'; ctx.fillStyle = `hsl(${hue},100%,65%)`; ctx.fillRect(-8 * sc, -150 * sc, 16 * sc, 150 * sc); ctx.restore();
      ctx.fillStyle = rw ? '#150826' : '#0a0414'; ctx.beginPath(); ctx.arc(x, y + hr, hr, 0, 7); ctx.fill(); ctx.fillRect(x - hr * 1.3, y + hr * 1.6, hr * 2.6, 400); } }
}
function fireJets(ctx, xs, y, k) { if (k <= 0) return; ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.filter = 'blur(8px)'; for (const x of xs) for (const [col, w] of [['rgba(255,80,30,0.8)', 80], ['rgba(255,200,60,0.9)', 46], ['rgba(255,255,220,0.9)', 20]]) { ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(x - w, y); ctx.quadraticCurveTo(x - w * 0.4, y - 560 * k, x, y - 700 * k); ctx.quadraticCurveTo(x + w * 0.4, y - 560 * k, x + w, y); ctx.fill(); } ctx.restore(); }
function stageWide(ctx, t) {   // 全景：大螢幕（臉部特寫）、舞台、角色、觀眾
  const gg = ctx.createLinearGradient(0, 0, 0, H); gg.addColorStop(0, '#120828'); gg.addColorStop(1, '#3a0a4a'); ctx.fillStyle = gg; ctx.fillRect(-80, -80, W + 160, H + 160); lasersV2(ctx, t);
  ctx.fillStyle = '#05030c'; ctx.fillRect(380, 70, 1160, 600); ctx.save(); ctx.beginPath(); ctx.rect(398, 88, 1124, 564); ctx.clip();
  ctx.fillStyle = '#ffd6f0'; ctx.fillRect(398, 88, 1124, 564); if (GIRL) { const gh = 2300, gw = GIRL.width * gh / GIRL.height; ctx.drawImage(GIRL, 960 - FACE.x * gw, 300 - FACE.y * gh, gw, gh); }
  ctx.fillStyle = 'rgba(0,0,0,0.16)'; for (let y = 88; y < 652; y += 6) ctx.fillRect(398, y, 1124, 2); ctx.restore(); ctx.strokeStyle = '#6a5a8a'; ctx.lineWidth = 7; ctx.strokeRect(380, 70, 1160, 600);
  ctx.fillStyle = '#2a1640'; ctx.fillRect(-80, 800, W + 160, 400); ctx.fillStyle = '#ff5ab0'; ctx.fillRect(-80, 800, W + 160, 9);
  if (GIRL) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.filter = 'blur(20px)'; ctx.fillStyle = 'rgba(255,240,200,0.35)'; ctx.beginPath(); ctx.moveTo(900, 60); ctx.lineTo(1020, 60); ctx.lineTo(1180, 810); ctx.lineTo(740, 810); ctx.fill(); ctx.restore(); outlineV2(ctx, GIRL_SIL, 960, 640, 340, 0, '#fff', 4); drawImg(ctx, GIRL, 960, 640, 340, 0); }
  crowdV2(ctx, t, 930, 1, 2);
}
function v2ConcertPre(ctx, t) {
  const T = CO_T, app = eo(lin(t, 0, 0.3));
  ctx.save(); ctx.globalAlpha = app;
  if (t < T.cut1) { ctx.save(); camV2(ctx, 960, 560, 1.02 + 0.06 * (t / T.cut1)); stageWide(ctx, t); ctx.restore(); broadcastUI(ctx, t, 'CAM 1  WIDE'); }
  else if (t < T.cut2) {   // 臉部特寫＋字幕條
    const l = t - T.cut1, z = 1 + 0.08 * l; rainbowBG2(ctx, t * 2.2, 960, 540); ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.fillRect(0, 0, W, H);
    if (GIRL) { const gh = 2700 * z, gw = GIRL.width * gh / GIRL.height; ctx.drawImage(GIRL, 1100 - FACE.x * gw, 500 - FACE.y * gh, gw, gh); }
    broadcastUI(ctx, t, 'CAM 3  CLOSE-UP');
    const k = eo5(lin(l, 0.12, 0.38)); ctx.save(); ctx.translate(-1100 * (1 - k), 0); ctx.fillStyle = 'rgba(200,16,60,0.94)'; ctx.fillRect(0, 780, 1060, 170); ctx.fillStyle = '#fff'; ctx.fillRect(0, 780, 1060, 8); ctx.fillStyle = '#ffe14a'; ctx.fillRect(0, 942, 1060, 8);
    inkText(ctx, 'SPECIAL THANKS', 520, 826, 46, '#ffe08a', '#5a0018'); inkText(ctx, P.name, 520, 896, 72, '#ffffff', '#5a0018'); ctx.restore();
  } else {   // 觀眾席：螢光棒海
    const l = t - T.cut2, gg = ctx.createLinearGradient(0, 0, 0, H); gg.addColorStop(0, '#2a0a4a'); gg.addColorStop(1, '#0a0418'); ctx.fillStyle = gg; ctx.fillRect(0, 0, W, H); lasersV2(ctx, t, 7, 0.35);
    ctx.save(); camV2(ctx, 960, 700, 1 + 0.06 * l); crowdV2(ctx, t * 1.4, 620, 1.9, 3); ctx.restore(); broadcastUI(ctx, t, 'CAM 5  AUDIENCE');
    wordV2(ctx, 'アンコール!!', 960, 250, lin(l, 0.05, 0.2), { s: 1.5, fill: '#ff3a8c', rot: -0.05, stroke: '#2a0030', beat: Math.sin(t * 16) * 0.03 });
  }
  ctx.restore();
  for (const ct of [T.cut1, T.cut2]) if (t >= ct && t < ct + 0.08) flash(ctx, (1 - (t - ct) / 0.08) * 0.6, '#fff');
}
function v2ConcertFin(ctx, m, t) {
  finaleV2(ctx, m, t, { style: 'lower', tag: 'LIVE', ticker: false, led: false, tTitle: 0.38, safe: { top: 70, bot: 972 }, title: { y: 290 },   // 結尾：轉播字幕條
    bg: (c) => { const gg = c.createLinearGradient(0, 0, 0, H); gg.addColorStop(0, '#1a0a3a'); gg.addColorStop(1, '#5a1070'); c.fillStyle = gg; c.fillRect(-80, -80, W + 160, H + 160); c.save(); c.globalAlpha = 0.55; rainbowBG2(c, t * 2.2, 1400, 420); c.restore(); lasersV2(c, t, 9, 0.45); },
    back: (c, mm, tt) => { fireJets(c, [150, 620, 1090, 1790], 1080, Math.max(0, Math.sin(Math.PI * lin(mm, 0.05, 1.1)))); fireworksAt(c, tt, [[CO_T.cut3 + 0.15, 300, 200, 30], [CO_T.cut3 + 0.45, 900, 150, 200], [CO_T.cut3 + 0.9, 560, 420, 300], [CO_T.cut3 + 1.4, 240, 380, 120], [CO_T.cut3 + 1.9, 820, 260, 60]]); },
    front: (c, mm, tt) => { crowdV2(c, tt, 985, 0.9, 1); } });
  broadcastUI(ctx, t, 'CAM 1  WIDE');
}
function v2Concert(ctx, t) { runV2(ctx, t, { T: CO_T.cut3, cutA: 0.6, exitKind: 'whipR', pre: v2ConcertPre, fin: v2ConcertFin }); }

VARS.g50[1] = { name: '保留變化＋機關合體', fn: v2Gimmick, dur: 7.6 };
VARS.g50[2] = { name: '擲骰ゾロ目', fn: v2Dice, dur: 7.6 };
VARS.g50[3] = { name: '流星墜落', fn: v2Meteor, dur: 7.2 };
VARS.g50[4] = { name: '演唱會轉播', fn: v2Concert, dur: 7.4 };

// ======================= V2 揪團（Raid）：四級，從角落小卡到全畫面 =======================
// 主題：別台的船隊開進港。r1 角落明信片／r2 下方海面橫帶／r3 全畫面「警報→雷達→大浪」／r4 全畫面最華麗「望遠鏡→漫畫分格→海嘯」
// 人數門檻可自訂（RAID_MIN）；顯示的人數＝實際人數（P.n）。
const RAID = {
  r1: { label: '揪團 小', title: '揪團來了!', n: 5, pal: 'sky', dur: 4.4, power: 0.4 },
  r2: { label: '揪團 中', title: '揪團來襲!', n: 24, pal: 'blue', dur: 5.6, power: 0.6 },
  r3: { label: '揪團 大', title: '揪團來襲!!', n: 120, pal: 'blue', dur: 7.2, power: 0.9, hi: true },
  r4: { label: '揪團 特大', title: '大揪團來襲!!', n: 500, pal: 'rainbow', dur: 9.6, power: 1.15, hi: true, tick: true, ticker: 'RAID ★ 大艦隊來襲 ★' },
};
for (const [id, r] of Object.entries(RAID)) TIERS[id] = Object.assign({ kind: 'card', coins: 90 }, r);
window.RAID = RAID; window.RAID_MIN = { r1: 1, r2: 10, r3: 50, r4: 200 };
window.raidFor = function (n, mins = window.RAID_MIN) { let best = 'r1', bm = -1; for (const [k, m] of Object.entries(mins)) if (n >= m && m > bm) { best = k; bm = m; } return best; };
const _setTierRaid = window.setTier;
window.setTier = function (id, v) {
  const d = _setTierRaid(id, v); CFG.medalText = null;
  if (RAID[id]) { CFG.n = Math.max(1, Math.round(Number(P.n) || RAID[id].n)); CFG.title = RAID[id].title; CFG.sub1 = `${P.name} 帶著`; CFG.sub2 = `${CFG.n} 位夥伴來了`; CFG.medalText = CFG.n + '人'; }
  return d;
};
const raidLine = () => raidLineL();

// ---------- 素材 ----------
let SHIP = null, LAMP = null, ANCHOR = null, SHIP_FLIP = null;
const SHIP_GEO = { water: 0.925, deck: [[0, 0.83], [0.5, 0.83], [0.68, 0.805], [0.85, 0.775], [1, 0.775]], crew: [0.2, 0.63], mast: 0.33 };   // 照圖量：水線、船舷上緣（由左到右）、站人的位置、桅杆
const _lvaRaid = window.loadVarAssets;
window.loadVarAssets = async function () {
  await _lvaRaid();
  const L2 = async (k, f) => { const im = await load(window[k] || ('../assets/' + f)); return im ? trimmed(im) : null; };
  SHIP = await L2('DEF_SHIP', 'ship.png'); LAMP = await L2('DEF_LAMP', 'lamp.png'); ANCHOR = await L2('DEF_ANCHOR', 'anchor.png');
};
// 一艘船：(x, y) = 船中央的水線位置；h = 船圖高度；o.flip 船頭朝左、o.crew 幾隻吉祥物、o.ph 搖晃相位、o.wake 船尾浪花
function shipV2(ctx, x, y, h, t, o = {}) {
  if (!SHIP) return; const w = SHIP.width * h / SHIP.height, ph = o.ph || 0, G = SHIP_GEO;
  ctx.save(); ctx.translate(x, y + Math.sin(t * 2.2 + ph) * h * 0.018); ctx.rotate(Math.sin(t * 1.7 + ph) * 0.035 + (o.rot || 0)); if (o.flip) ctx.scale(-1, 1);
  const X = (u) => -w / 2 + u * w, Y = (v) => (v - G.water) * h;
  ctx.drawImage(SHIP, -w / 2, -G.water * h, w, h);
  const n = o.crew ?? 0;
  if (n && MASCOT) {   // 吉祥物站在甲板上：下半身用船舷的線裁掉，看起來是站在船裡面
    ctx.save(); ctx.beginPath(); ctx.moveTo(X(-0.1), Y(-0.2)); ctx.lineTo(X(1.1), Y(-0.2)); for (let i = G.deck.length - 1; i >= 0; i--) ctx.lineTo(X(G.deck[i][0] + (i === G.deck.length - 1 ? 0.1 : i === 0 ? -0.1 : 0)), Y(G.deck[i][1]) + h * 0.012); ctx.closePath(); ctx.clip();
    for (let i = 0; i < Math.min(n, G.crew.length); i++) { const mh = h * 0.3, bob = Math.abs(Math.sin(t * 7 + i * 1.3 + ph)) * -h * 0.03, mx = X(G.crew[i]), my = Y(0.83) - mh * 0.36 + bob;
      ctx.save(); if (o.flip) { ctx.translate(mx, 0); ctx.scale(-1, 1); ctx.translate(-mx, 0); } outlineV2(ctx, MASCOT, mx, my, mh, Math.sin(t * 7 + i) * 0.08, '#fff', Math.max(2, h * 0.008), 10); drawImg(ctx, MASCOT, mx, my, mh, Math.sin(t * 7 + i) * 0.08); ctx.restore(); }
    ctx.restore();
  }
  if (o.wake) { ctx.fillStyle = 'rgba(255,255,255,0.9)'; for (let i = 0; i < 5; i++) { const q = (t * 1.6 + i / 5) % 1; ctx.beginPath(); ctx.ellipse(X(0.02) - q * h * 0.35, Y(G.water) + 4, h * 0.05 * (1 - q) + 3, h * 0.022 * (1 - q) + 2, 0, 0, 7); ctx.fill(); } }
  ctx.restore();
}
// 一層海浪：上緣是正弦波，白色浪頭線，平塗兩色
function seaLayer(ctx, t, y, o = {}) {
  const x0 = o.x0 ?? -100, x1 = o.x1 ?? W + 100, amp = o.amp ?? 14, wl = o.wl ?? 190, sp = o.sp ?? 1.6, ph = o.ph ?? 0, bottom = o.bottom ?? H + 100;
  const yy = (x) => y + Math.sin(x / wl * Math.PI * 2 + t * sp + ph) * amp + Math.sin(x / (wl * 0.37) * Math.PI * 2 - t * sp * 1.3 + ph) * amp * 0.3;
  ctx.beginPath(); ctx.moveTo(x0, bottom); for (let x = x0; x <= x1 + 12; x += 12) ctx.lineTo(x, yy(x)); ctx.lineTo(x1, bottom); ctx.closePath(); ctx.fillStyle = o.col || '#3f9af0'; ctx.fill();
  ctx.save(); ctx.clip(); ctx.fillStyle = o.col2 || 'rgba(0,30,110,0.22)'; ctx.fillRect(x0, y + amp + (o.band ?? 46), x1 - x0, bottom - y); ctx.restore();
  ctx.beginPath(); for (let x = x0; x <= x1 + 12; x += 12) (x === x0 ? ctx.moveTo(x, yy(x)) : ctx.lineTo(x, yy(x))); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = o.lw ?? 7; ctx.lineJoin = 'round'; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.75)'; for (let x = x0 + ((ph * 97) % wl); x < x1; x += wl) { ctx.beginPath(); ctx.ellipse(x + Math.sin(t * sp + x) * 10, yy(x) + amp + 16, wl * 0.11, 4, 0, 0, 7); ctx.fill(); }   // 浪面上的白色反光
}
const SEA_COL = [['#8fd6ff', 'rgba(20,90,200,0.2)'], ['#46a4f4', 'rgba(0,50,150,0.24)'], ['#1f74e0', 'rgba(0,20,100,0.3)']];
function seaBack(ctx, t, y, o = {}) { seaLayer(ctx, t, y - 34, Object.assign({ col: SEA_COL[0][0], col2: SEA_COL[0][1], amp: 10, wl: 230, sp: 1.1, ph: 1.7 }, o)); seaLayer(ctx, t, y - 12, Object.assign({ col: SEA_COL[1][0], col2: SEA_COL[1][1], amp: 13, wl: 200, sp: 1.5, ph: 0.6 }, o)); }
function seaFront(ctx, t, y, o = {}) { seaLayer(ctx, t, y + 14, Object.assign({ col: SEA_COL[2][0], col2: SEA_COL[2][1], amp: 16, wl: 170, sp: 2.0, ph: 2.9 }, o)); }
function gullV2(ctx, x, y, s, t) { const f = Math.sin(t * 9) * 0.5; ctx.save(); ctx.translate(x, y); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const [col, lw] of [['#2b1a3a', 9 * s], ['#ffffff', 5 * s]]) { ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(-34 * s, (-6 - 14 * f) * s); ctx.quadraticCurveTo(-16 * s, (-18 - 4 * f) * s, 0, 0); ctx.quadraticCurveTo(16 * s, (-18 - 4 * f) * s, 34 * s, (-6 - 14 * f) * s); ctx.stroke(); }
  ctx.restore(); }
function splashV2(ctx, x, y, l, s = 1) {   // 水花：白色水滴往上噴再落下
  if (l < 0 || l > 0.7) return; const p = l / 0.7;
  for (let i = 0; i < 16; i++) { const a = -Math.PI / 2 + (R(i, 61) - 0.5) * 2.2, v = (260 + R(i, 62) * 420) * s, px = x + Math.cos(a) * v * l, py = y + Math.sin(a) * v * l + 900 * s * l * l, r = (7 + R(i, 63) * 10) * s * (1 - p * 0.6);
    ctx.fillStyle = i % 3 ? '#ffffff' : '#bfe8ff'; ctx.strokeStyle = '#2b6ad0'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(px, py, r, 0, 7); ctx.fill(); ctx.stroke(); }
}
function lampV2(ctx, x, y, h, t, a = 1) {   // 旋轉警示燈：燈本體＋兩道掃動的紅光
  if (!LAMP) return; const w = LAMP.width * h / LAMP.height, sw = Math.sin(t * 9);
  ctx.save(); ctx.globalAlpha *= a; ctx.globalCompositeOperation = 'lighter'; ctx.filter = 'blur(14px)';
  for (const d of [-1, 1]) { const len = 900 * Math.abs(sw) + 120; const gr = ctx.createLinearGradient(x, y, x + d * len, y); gr.addColorStop(0, 'rgba(255,60,60,0.75)'); gr.addColorStop(1, 'rgba(255,60,60,0)'); ctx.fillStyle = gr; ctx.beginPath(); ctx.moveTo(x, y - h * 0.18); ctx.lineTo(x + d * len, y - h * 0.9); ctx.lineTo(x + d * len, y + h * 0.9); ctx.lineTo(x, y + h * 0.18); ctx.fill(); }
  const gl = ctx.createRadialGradient(x, y, 0, x, y, h * 1.3); gl.addColorStop(0, `rgba(255,80,80,${0.5 + 0.3 * Math.abs(sw)})`); gl.addColorStop(1, 'rgba(255,60,60,0)'); ctx.fillStyle = gl; ctx.fillRect(x - h * 1.3, y - h * 1.3, h * 2.6, h * 2.6);
  ctx.restore();
  ctx.save(); ctx.globalAlpha *= a; ctx.drawImage(LAMP, x - w / 2, y - h / 2, w, h); ctx.restore();
}
function fitText(ctx, txt, x, y, maxW, font, fill, stroke, lw, align = 'left') {
  ctx.save(); ctx.font = font; const w = ctx.measureText(txt).width, f = Math.min(1, maxW / w); ctx.translate(x, y); ctx.scale(f, f); ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.strokeText(txt, 0, 0); } ctx.fillStyle = fill; ctx.fillText(txt, 0, 0); ctx.restore();
}

// ---------------- 揪團 小：角落明信片（船開進窗景，桅杆探出框外） ----------------
function vRaid1(ctx, t) {
  if (!SHIP) return;
  const D = CFG.dur, X0 = 70, Y0 = 740, CW = 1000, CH = 292, k = eback(lin(t, 0, 0.45), 1.3), out = ei(lin(t, D - 0.5, D - 0.05)), STOP = 1.5, pal = PAL.sky;
  ctx.save(); ctx.globalAlpha = 1 - out; ctx.translate(0, (1 - k) * 460 + out * 460);
  const hit = decay(t, [[STOP, 1], [1.62, 0.7]], 12); ctx.translate((R(Math.floor(t * 60), 1) - 0.5) * hit * 8, (R(Math.floor(t * 60), 2) - 0.5) * hit * 8);
  const frame = () => { ctx.beginPath(); ctx.roundRect(X0, Y0, CW, CH, 30); };
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 12; frame(); ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.restore();
  // 窗景：天空、太陽光、雲、後面的海
  const inner = () => { ctx.beginPath(); ctx.roundRect(X0 + 12, Y0 + 12, CW - 24, CH - 24, 20); };
  ctx.save(); inner(); ctx.clip();
  const sky = ctx.createLinearGradient(0, Y0, 0, Y0 + CH); sky.addColorStop(0, '#5fb6ff'); sky.addColorStop(0.7, '#c8f0ff'); sky.addColorStop(1, '#f2fbff'); ctx.fillStyle = sky; ctx.fillRect(X0, Y0, CW, CH);
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; godRays(ctx, X0 + CW - 120, Y0 + 40, 14, 'rgba(255,255,255,0.22)', t * 0.25, 1300, 0.4, 8); ctx.restore();
  cloudV2(ctx, X0 + 700 - t * 16, Y0 + 70, 0.5, 0.95); cloudV2(ctx, X0 + 960 - t * 10, Y0 + 130, 0.36, 0.9);
  seaBack(ctx, t, Y0 + CH - 62, { x0: X0, x1: X0 + CW, bottom: Y0 + CH, amp: 7, wl: 150, lw: 5, band: 30 });
  ctx.restore();
  // 船：畫在「窗內＋窗框上方」的範圍，桅杆和旗子會探出框外
  const sx = mixv(X0 - 300, X0 + 232, eo5(lin(t, 0.3, STOP))), sh = 372, sy = Y0 + CH - 52;
  ctx.save(); ctx.beginPath(); ctx.roundRect(X0 + 12, Y0 + 12, CW - 24, CH - 24, 20); ctx.rect(X0 + 12, Y0 - 400, CW - 24, 430); ctx.clip();
  shipV2(ctx, sx, sy, sh, t, { crew: 2, wake: t < STOP + 0.2, rot: t < STOP ? -0.03 : 0 }); ctx.restore();
  ctx.save(); inner(); ctx.clip(); seaFront(ctx, t, Y0 + CH - 52, { x0: X0, x1: X0 + CW, bottom: Y0 + CH, amp: 9, wl: 130, lw: 5, band: 26 }); splashV2(ctx, X0 + 400, Y0 + CH - 50, t - STOP, 0.7); ctx.restore();
  // 白框描邊
  ctx.save(); frame(); ctx.lineWidth = 12; ctx.strokeStyle = '#ffffff'; ctx.stroke(); ctx.lineWidth = 4; ctx.strokeStyle = '#1a4a9a'; ctx.beginPath(); ctx.roundRect(X0 - 5, Y0 - 5, CW + 10, CH + 10, 34); ctx.stroke(); ctx.restore();
  // 文字（右側）
  const tk = lin(t, STOP + 0.08, STOP + 0.26); if (tk > 0) { const s = slamK(tk, 1.9); ctx.save(); ctx.translate(X0 + 716, Y0 + 104); ctx.rotate(-0.04); ctx.scale(s, s); smallTitle(ctx, t, CFG.title, 0, 0, 104, pal, 'center', 500); ctx.restore(); }
  const nk = eo(lin(t, STOP + 0.36, STOP + 0.58)); if (nk > 0) { ctx.save(); ctx.globalAlpha *= nk; ctx.translate((1 - nk) * 30, 0);
    ctx.fillStyle = '#1a3a8a'; ctx.beginPath(); ctx.roundRect(X0 + 456, Y0 + 176, 520, 76, 38); ctx.fill(); fitText(ctx, raidLine(), X0 + 716, Y0 + 216, 470, "900 42px 'Noto Sans TC'", '#ffffff', null, 0, 'center'); ctx.restore(); }
  // RAID 小旗標
  const rk = lin(t, STOP + 0.5, STOP + 0.7); if (rk > 0) { const s = popK(rk, 2.4); ctx.save(); ctx.translate(X0 + CW - 76, Y0 + 8); ctx.rotate(0.12); ctx.scale(s, s); ctx.fillStyle = '#e8243c'; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 5; ctx.beginPath(); ctx.roundRect(-78, -30, 156, 60, 12); ctx.fill(); ctx.stroke(); ctx.font = "34px 'Dela Gothic One'"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.fillText('RAID', 0, 3); ctx.restore(); }
  gullV2(ctx, X0 + 560 + Math.sin(t * 0.9) * 60, Y0 - 60 + Math.cos(t * 1.4) * 14, 0.9, t); gullV2(ctx, X0 + 880 - t * 22, Y0 - 108 + Math.sin(t * 1.1) * 12, 0.7, t + 0.4);
  sparkBurst(ctx, X0 + 716, Y0 + 104, t - STOP - 0.1, 12, 1.1, '#fff6c0');
  ctx.restore();
}

// ---------------- 揪團 中：下方海面橫帶（三艘船開進來，標題砸在海上） ----------------
function vRaid2Scene(ctx, t) {
  const SEA = 850, rise = (1 - eback(lin(t, 0, 0.5), 1.2)) * 460, TT = 1.75, pk = decay(t, [[1.45, 0.5], [TT, 1]], 11);
  ctx.save(); camV2(ctx, 960, 900, 1.012 + pk * 0.03); shakeAt(ctx, t, pk * 16); ctx.translate(0, rise);
  // 海面上方一點水氣光，讓船和標題跟直播畫面分開
  const hz = ctx.createLinearGradient(0, SEA - 420, 0, SEA); hz.addColorStop(0, 'rgba(120,200,255,0)'); hz.addColorStop(1, 'rgba(120,200,255,0.4)'); ctx.fillStyle = hz; ctx.fillRect(-100, SEA - 420, W + 200, 420);
  seaBack(ctx, t, SEA);
  const e1 = eo5(lin(t, 0.25, 1.45)), e2 = eo5(lin(t, 0.6, 1.9)), e3 = eo5(lin(t, 0.85, 2.15));
  shipV2(ctx, mixv(-300, 112, e2), SEA - 26, 330, t, { crew: 1, ph: 1.3, wake: e2 < 0.98 });
  shipV2(ctx, mixv(-420, 812, e3), SEA - 30, 215, t, { crew: 1, ph: 2.6, wake: e3 < 0.98 });
  seaLayer(ctx, t, SEA - 6, { col: SEA_COL[1][0], col2: SEA_COL[1][1], amp: 12, wl: 210, sp: 1.7, ph: 4.2 });
  shipV2(ctx, mixv(-520, 480, e1), SEA + 12, 620, t, { crew: 2, ph: 0, wake: e1 < 0.98, rot: e1 < 1 ? -0.035 * (1 - e1) : 0 });
  seaFront(ctx, t, SEA + 6);
  splashV2(ctx, 760, SEA + 10, t - 1.42, 1.2);
  for (let i = 0; i < 3; i++) gullV2(ctx, 300 + i * 420 + Math.sin(t * 0.8 + i) * 80, 300 + i * 60 + Math.cos(t * 1.3 + i * 2) * 20 - rise, 1.2 - i * 0.15, t + i * 0.3);
  if (t >= TT) { shardsV2(ctx, 1400, 590, t - TT, 34, ['#ffffff', '#bff0ff', '#fff2a8']); ringBurst(ctx, 1400, 590, t - TT, { r1: 1100, col: 'rgba(200,240,255,1)' }); }
  heroTitle(ctx, t, 1400, 590, lin(t, TT, TT + 0.18), { maxW: 930, pk });
  plateV2(ctx, t, eo(lin(t, TT + 0.28, TT + 0.48)), 1408, 876, 0.94);
  ctx.restore();
  if (t >= TT) confetti(ctx, t, TT, 60, ['#ffffff', '#8fd8ff', '#ffe27a', '#ff7aa8'], 71);
  if (t >= TT) flash(ctx, (1 - lin(t, TT, TT + 0.1)) * 0.22, '#dff4ff');
}
function vRaid2(ctx, t) { if (!SHIP) return; runV2(ctx, t, { T: 1e9, exitKind: 'whipL', pre: vRaid2Scene }); }

// ---------------- 揪團 大：警報 → 雷達偵測人數 → 大浪把船隊送進來 ----------------
const RD3 = { word: 0.35, radar: 0.6, lock: 2.0, wave: 2.1, T: 3.0 };
function radarV2(ctx, t, x, y, r, n, a = 1) {
  ctx.save(); ctx.globalAlpha *= a; ctx.shadowColor = 'rgba(44,255,154,0.6)'; ctx.shadowBlur = 40; ctx.fillStyle = '#062a1e'; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.shadowBlur = 0;
  ctx.save(); ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.clip();
  ctx.strokeStyle = 'rgba(44,255,154,0.45)'; ctx.lineWidth = 3; for (const q of [0.33, 0.66, 1]) { ctx.beginPath(); ctx.arc(x, y, r * q, 0, 7); ctx.stroke(); } ctx.beginPath(); ctx.moveTo(x - r, y); ctx.lineTo(x + r, y); ctx.moveTo(x, y - r); ctx.lineTo(x, y + r); ctx.stroke();
  const sw = t * 4.2; for (let i = 0; i < 40; i++) { ctx.fillStyle = `rgba(44,255,154,${0.5 * (1 - i / 40)})`; ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, r, sw - i * 0.03 - 0.03, sw - i * 0.03); ctx.fill(); }   // 掃描扇形
  for (let i = 0; i < n; i++) { const an = R(i, 81) * Math.PI * 2, rr = r * (0.15 + 0.8 * Math.sqrt(R(i, 82))), d = ((sw - an) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2), br = Math.max(0.35, 1 - d / 5);
    ctx.fillStyle = `rgba(255,${90 + 140 * br | 0},90,${br})`; ctx.beginPath(); ctx.arc(x + Math.cos(an) * rr, y + Math.sin(an) * rr, 7 + 6 * br, 0, 7); ctx.fill(); }
  ctx.restore();
  ctx.lineWidth = 14; ctx.strokeStyle = '#ffd24a'; ctx.beginPath(); ctx.arc(x, y, r + 5, 0, 7); ctx.stroke(); ctx.lineWidth = 5; ctx.strokeStyle = '#2b1a3a'; ctx.beginPath(); ctx.arc(x, y, r + 13, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.arc(x, y, r - 3, 0, 7); ctx.stroke();
  ctx.restore();
}
function bigWaveV2(ctx, t, top) {   // 整片大浪往上蓋（top = 浪頂高度）
  seaLayer(ctx, t, top + 90, { col: SEA_COL[0][0], col2: SEA_COL[0][1], amp: 46, wl: 520, sp: 5, ph: 1.2, lw: 12, band: 120 });
  seaLayer(ctx, t, top + 190, { col: SEA_COL[1][0], col2: SEA_COL[1][1], amp: 54, wl: 460, sp: 6, ph: 0.3, lw: 12, band: 140 });
}
function vRaid3Pre(ctx, t) {
  const T = RD3, app = eo(lin(t, 0, 0.25)), cnt = Math.max(1, Math.round(CFG.n * eo(lin(t, T.radar + 0.2, T.lock)))), nb = Math.round(46 * eo(lin(t, T.radar + 0.1, T.lock)));
  const pk = decay(t, [[T.word, 1], [T.lock, 1]], 10), wv = eio(lin(t, T.wave, T.T - 0.08));
  ctx.save(); camV2(ctx, 960, 560, 1.014 + pk * 0.045 + 0.05 * sstep(lin(t, T.radar, T.lock))); shakeAt(ctx, t, pk * 22 + (t > T.radar && t < T.lock ? 3 : 0) + wv * 14);
  ctx.fillStyle = `rgba(6,10,36,${0.9 * app})`; ctx.fillRect(-80, -80, W + 160, H + 160);
  ctx.save(); ctx.globalAlpha = app * (0.1 + 0.08 * Math.sin(t * 18)); ctx.fillStyle = '#ff2a3a'; ctx.fillRect(-80, -80, W + 160, H + 160); ctx.restore();   // 紅色警戒脈動（局部閃，不是全白）
  if (t > T.radar - 0.1) { const rk = eback(lin(t, T.radar - 0.1, T.radar + 0.3), 1.5); ctx.save(); ctx.translate(960, 600); ctx.scale(rk, rk); radarV2(ctx, t, 0, 0, 300, nb); ctx.restore(); }
  lampV2(ctx, 200, 190, 210, t, app); lampV2(ctx, W - 200, 190, 210, t + 0.35, app);
  if (wv > 0) {   // 大浪從下面蓋上來，三艘船跟著浪頂衝上來
    const top = mixv(1250, -260, wv); bigWaveV2(ctx, t, top);
    shipV2(ctx, 520, top + 150, 420, t, { crew: 1, ph: 1, rot: -0.18 }); shipV2(ctx, 1460, top + 190, 380, t, { crew: 1, ph: 2.2, rot: -0.14, flip: true });
    seaLayer(ctx, t, top + 290, { col: SEA_COL[2][0], col2: SEA_COL[2][1], amp: 60, wl: 420, sp: 7, ph: 2.2, lw: 14, band: 160 });
    shipV2(ctx, 960, top + 330, 640, t, { crew: 2, ph: 0, rot: -0.1 });
    seaLayer(ctx, t, top + 480, { col: '#1558c0', col2: 'rgba(0,10,80,0.35)', amp: 50, wl: 380, sp: 8, ph: 3.3, lw: 14, band: 200 });
  }
  ctx.restore();
  const hz = eo5(lin(t, 0.05, 0.3)) * (1 - eo(lin(t, T.wave + 0.15, T.wave + 0.5))); if (hz > 0) { hazard(ctx, -74 + 74 * hz, 74, t * 320); hazard(ctx, H - 74 * hz, 74, -t * 320); }
  if (t < T.wave + 0.25) { ctx.save(); ctx.globalAlpha = 1 - lin(t, T.wave, T.wave + 0.25);
    wordV2(ctx, 'RAID!!', 960, 212, lin(t, T.word, T.word + 0.14), { s: 1.25, big: 3, fill: Math.floor(t * 10) % 2 ? '#ff2a3a' : '#ffe14a', stroke: '#1a0008', rot: -0.04, beat: Math.sin(t * 28) * 0.03, depth: 12 });
    if (t > T.radar + 0.2) { hudText(ctx, 'RAID DETECTED', 960, 946, 34, '#7dffc0', 'center', eo(lin(t, T.radar + 0.2, T.radar + 0.4)));
      wordV2(ctx, ppl(cnt), 960, 600, 1, { pop: false, s: 0.9 + (t >= T.lock ? Math.exp(-(t - T.lock) * 8) * 0.5 : 0), font: "150px 'Dela Gothic One', 'Noto Sans TC'", fill: t >= T.lock ? '#ffe14a' : '#ffffff', stroke: '#04160f', rot: -0.03, box: false }); }
    ctx.restore(); }
  if (t >= T.lock) flash(ctx, (1 - lin(t, T.lock, T.lock + 0.12)) * 0.45, '#ffd0d0');
}
function raidSeaBack(c, t, y, ships) {   // 結尾共用：後面的海和船（船上有吉祥物）
  seaBack(c, t, y); for (const [x, h, o] of ships) shipV2(c, x, y - 10 + (o.dy || 0), h, t, o); seaFront(c, t, y + 4);
}
function vRaid3Fin(ctx, m, t) {   // 結尾：直書大字
  finaleV2(ctx, m, t, { style: 'vertical', tGirl: 0.05, tTitle: 0.42, mascot: false, girl: { x: 1400, from: 'right', rot: 0.02 }, plate: { x: 890, y: 560, sc: 0.9 },
    bg: (c, mm) => { c.save(); c.translate(-40, -30); c.scale(1.045, 1.06); palBG(c, t, PAL.blue, 1280, 380); c.restore(); },
    back: (c, mm, tt) => { const e = eo5(lin(mm, 0, 0.6)); c.save(); c.translate(0, (1 - e) * 420); raidSeaBack(c, tt, 905, [[1000, 215, { crew: 1, ph: 2 }], [680, 280, { crew: 2, ph: 0.4 }]]); c.restore(); splashV2(c, 820, 900, mm - 0.5, 1.2); },
    front: (c, mm, tt) => { for (let i = 0; i < 2; i++) gullV2(c, 560 + i * 380 + Math.sin(tt * 0.8 + i) * 70, 150 + i * 40 + Math.cos(tt * 1.3 + i) * 14, 1.1, tt + i * 0.3); } });
}
function vRaid3(ctx, t) { if (!SHIP) return; runV2(ctx, t, { T: RD3.T, cutA: 0.7, cutCol: '#e8f6ff', exitKind: 'slice', pre: vRaid3Pre, fin: vRaid3Fin }); }

// ---------------- 揪團 特大：望遠鏡看到船越來越多 → 漫畫分格 → 海嘯橫掃 → 彩虹大結尾 ----------------
const RD4 = { scope: 0.5, steps: [0.95, 1.35, 1.7, 2.0, 2.25], panel: [2.5, 2.85, 3.2], wave: 3.7, T: 4.5 };
function raidSeal(ctx, t, x, y, k, pk) {   // 金牌「RAID」
  if (k <= 0) return; const s = (k < 1 ? 3 - 2 * eback(k, 1.6) : 1) * (1 + pk * 0.08);
  ctx.save(); ctx.translate(x, y); ctx.rotate(0.12 + Math.sin(t * 4) * 0.04); ctx.scale(s, s);
  const gg = ctx.createLinearGradient(0, -70, 0, 70); gg.addColorStop(0, '#fff6c0'); gg.addColorStop(0.5, '#ffb21a'); gg.addColorStop(1, '#a86400');
  ctx.shadowColor = 'rgba(255,220,100,1)'; ctx.shadowBlur = 40; ctx.fillStyle = gg; ctx.beginPath(); ctx.roundRect(-190, -66, 380, 132, 30); ctx.fill(); ctx.shadowBlur = 0;
  ctx.lineWidth = 8; ctx.strokeStyle = '#fff'; ctx.stroke(); ctx.fillStyle = '#1a0838'; ctx.beginPath(); ctx.roundRect(-166, -44, 332, 88, 20); ctx.fill();
  ctx.font = "70px 'Dela Gothic One'"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = rainbowFill(ctx, -30, 30, t); ctx.fillText('RAID', 0, 4); ctx.restore();
  if (k >= 1) dbgBoxC(ctx, 'text', 'seal', x, y, 400, 150, 0.12);
}
function vRaid4Pre(ctx, t) {
  const T = RD4, app = eo(lin(t, 0, 0.2)); let lv = 0; for (const s of T.steps) if (t >= s) lv++;
  const hits = [[0.12, 0.6], ...T.steps.map((s, i) => [s, 0.4 + 0.14 * i]), ...T.panel.map((p) => [p, 0.9])], pk = decay(t, hits, 11), wv = eio(lin(t, T.wave, T.T - 0.06));
  const cnt = Math.max(1, Math.round(CFG.n * Math.pow(lin(t, T.scope + 0.3, T.steps[4]), 1.6)));
  ctx.save(); camV2(ctx, 960, 540, 1.014 + pk * 0.05 + lv * 0.012); shakeAt(ctx, t, pk * 24 + lv * 1.5 + wv * 16);
  ctx.fillStyle = `rgba(4,4,16,${0.95 * app})`; ctx.fillRect(-80, -80, W + 160, H + 160);
  if (t < T.panel[0] + 0.1) {
    // 望遠鏡：圓形視野裡的海平線，船越冒越多
    const r = 400 * eback(lin(t, T.scope - 0.1, T.scope + 0.3), 1.4), cx = 960 + Math.sin(t * 2.3) * 14, cy = 560 + Math.cos(t * 1.9) * 10;
    if (r > 2) { ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.clip();
      const sky = ctx.createLinearGradient(0, cy - r, 0, cy + r); sky.addColorStop(0, '#3a8ae8'); sky.addColorStop(0.55, '#c8f0ff'); ctx.fillStyle = sky; ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; godRays(ctx, cx, cy - 60, 14, 'rgba(255,255,255,0.18)', t * 0.3, 900, 0.4, 8); ctx.restore();
      cloudV2(ctx, cx - 190 + t * 12, cy - 210, 0.6, 0.95); cloudV2(ctx, cx + 220 - t * 9, cy - 120, 0.42, 0.9);
      seaLayer(ctx, t, cy + 40, { col: SEA_COL[0][0], col2: SEA_COL[0][1], amp: 5, wl: 130, sp: 1.2, lw: 4, band: 22, x0: cx - r, x1: cx + r });
      const ns = Math.round(mixv(1, 26, Math.pow(lin(t, T.scope + 0.3, T.steps[4]), 1.4)));   // 海平線上的船：先一艘，然後一排、兩排
      for (let i = ns - 1; i >= 0; i--) { const row = i < 5 ? 0 : i < 13 ? 1 : 2, kk = row === 0 ? i : row === 1 ? i - 5 : i - 13, nn = [5, 8, 13][row], hh = [150, 92, 56][row];
        shipV2(ctx, cx + (kk - (nn - 1) / 2) * (r * 1.7 / nn) + (row % 2) * 20, cy + 50 + [70, 22, -6][row], hh * popK(lin(t, T.scope + 0.3 + i * 0.065, T.scope + 0.5 + i * 0.065), 2.2), t, { ph: i * 1.7, flip: true }); }
      seaLayer(ctx, t, cy + 150, { col: SEA_COL[1][0], col2: SEA_COL[1][1], amp: 9, wl: 150, sp: 1.8, lw: 5, band: 30, x0: cx - r, x1: cx + r });
      ctx.restore();
      ctx.save(); ctx.lineWidth = 34; ctx.strokeStyle = '#2b1a3a'; ctx.beginPath(); ctx.arc(cx, cy, r + 10, 0, 7); ctx.stroke(); ctx.lineWidth = 20; const gg = ctx.createLinearGradient(0, cy - r, 0, cy + r); gg.addColorStop(0, '#fff2a0'); gg.addColorStop(1, '#c87a00'); ctx.strokeStyle = gg; ctx.beginPath(); ctx.arc(cx, cy, r + 10, 0, 7); ctx.stroke();
      ctx.strokeStyle = 'rgba(20,10,40,0.7)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(cx - r, cy); ctx.lineTo(cx - r + 70, cy); ctx.moveTo(cx + r - 70, cy); ctx.lineTo(cx + r, cy); ctx.moveTo(cx, cy - r); ctx.lineTo(cx, cy - r + 70); ctx.moveTo(cx, cy + r - 70); ctx.lineTo(cx, cy + r); ctx.stroke(); ctx.restore(); }
    if (t < T.scope) wordV2(ctx, '!', 960, 540, lin(t, 0.1, 0.22), { s: 2.4, fill: '#ff3a4a', stroke: '#ffffff', rot: 0, box: false });
  } else if (t < T.T) {
    // 漫畫三分格：船頭特寫／角色特寫／艦隊名
    rainbowBG2(ctx, t * 2.2, 960, 540); ctx.fillStyle = 'rgba(10,0,40,0.35)'; ctx.fillRect(-80, -80, W + 160, H + 160);
    const P1 = [[40, 40], [760, 40], [600, 1040], [40, 1040]], P2 = [[800, 40], [1880, 40], [1880, 560], [716, 560]], P3 = [[708, 610], [1880, 610], [1880, 1040], [640, 1040]];
    const pin = (i) => eo5(lin(t, T.panel[i], T.panel[i] + 0.22));
    if (t >= T.panel[0]) mangaPanel(ctx, P1, (1 - pin(0)) * -900, 0, 1, () => { const sk = ctx.createLinearGradient(0, 0, 0, H); sk.addColorStop(0, '#3a8ae8'); sk.addColorStop(1, '#c8f0ff'); ctx.fillStyle = sk; ctx.fillRect(0, 0, 800, H); speedLines(ctx, 380, 620, 40, 300, 'rgba(255,255,255,0.5)', Math.floor(t * 20), 0, 1); seaBack(ctx, t, 900); shipV2(ctx, 330 + (t - T.panel[0]) * 40, 930, 900, t, { crew: 2, rot: -0.05 }); seaFront(ctx, t, 930); });
    if (t >= T.panel[1]) mangaPanel(ctx, P2, 0, (1 - pin(1)) * -700, 1, () => { ctx.save(); ctx.translate(-40, -30); ctx.scale(1.045, 1.06); palBG(ctx, t, PAL.gold, 1300, 300); ctx.restore(); if (GIRL) { const gh = 2300, [fx, fy] = facePos(0, 0, gh); drawImg(ctx, GIRL, 1330 - fx, 320 - fy, gh, 0); } wordV2(ctx, 'えっ!?', 1610, 150, lin(t, T.panel[1] + 0.1, T.panel[1] + 0.22), { s: 0.7, fill: '#ffffff', stroke: '#1a0838', rot: 0.08, box: false }); });
    if (t >= T.panel[2]) mangaPanel(ctx, P3, (1 - pin(2)) * 1300, 0, 1, () => { ctx.fillStyle = '#12084a'; ctx.fillRect(600, 600, 1300, 460); speedLines(ctx, 1280, 830, 50, 260, `hsla(${(t * 300) % 360},100%,70%,0.4)`, Math.floor(t * 20), 0, 1);
      fitText(ctx, P.name, 1290, 760, 1000, "150px 'Dela Gothic One', 'Noto Sans TC'", '#ffffff', '#1a0838', 30, 'center'); fitText(ctx, LX('fleet'), 1290, 930, 1000, "900 96px 'Noto Sans TC'", '#ffe14a', '#1a0838', 22, 'center'); });
    for (const p of T.panel) if (t >= p) ringBurst(ctx, 960, 540, t - p, { r1: 1400, dur: 0.35, w: 20 });
  }
  if (wv > 0) {   // 海嘯由右往左掃過整個畫面（轉 90 度的大浪），船在浪頭上
    const edge = mixv(W + 500, -700, wv);
    ctx.save(); ctx.translate(edge, 0); ctx.rotate(Math.PI / 2); ctx.translate(0, -2600); bigWaveV2(ctx, t, 2600 - 260); ctx.restore();
    ctx.fillStyle = SEA_COL[2][0]; ctx.fillRect(edge + 330, -100, W + 1400, H + 200);
    for (let i = 0; i < 5; i++) shipV2(ctx, edge + 300 + (i % 2) * 190, 150 + i * 195, 330 - (i % 2) * 60, t, { crew: 1, ph: i, flip: true, rot: -0.2 });
    ctx.save(); ctx.beginPath(); ctx.rect(edge + 330, -100, W + 1400, H + 200); ctx.clip(); for (let i = 0; i < 22; i++) { const len = 260 + R(i, 93) * 420, x = edge + 380 + ((R(i, 94) * 2400 + t * 2600) % 2400); ctx.fillStyle = `rgba(255,255,255,${0.25 + R(i, 95) * 0.4})`; ctx.beginPath(); ctx.roundRect(x, 30 + R(i, 96) * (H - 60), len, 5 + R(i, 97) * 7, 6); ctx.fill(); } ctx.restore();
    for (let i = 0; i < 26; i++) { const q = (t * 2.2 + R(i, 91)) % 1; ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.beginPath(); ctx.arc(edge - 40 - q * 260, R(i, 92) * H, 20 * (1 - q) + 4, 0, 7); ctx.fill(); }
  }
  ctx.restore();
  if (wv > 0.28 && t < T.T) wordV2(ctx, 'ザッパーン!!', 960, 540, lin(wv, 0.28, 0.42), { s: 1.5, big: 3, fill: '#ffffff', stroke: '#0a3a9a', rot: -0.06, beat: Math.sin(t * 30) * 0.03, depth: 12, box: false });
  if (t >= T.scope + 0.3 && t < T.panel[0] + 0.1) {   // 人數一路往上跳，字的顏色跟著升級
    const colr = lv >= 5 ? rainbowFill(ctx, -70, 70, t) : ['#ffffff', '#8fe0ff', '#7dff9a', '#ff5a6a', '#ffd21a'][lv];
    wordV2(ctx, ppl(cnt), 960, 965, 1, { pop: false, s: 0.78 + lv * 0.06 + (lv ? Math.exp(-(t - T.steps[lv - 1]) * 9) * 0.3 : 0), fill: colr, stroke: '#0a0420', rot: -0.03, box: false });
    const lab = ['', '船影…?', '艦隊!?', '激アツ!!', '超激アツ!!', '大艦隊!!!'][lv]; if (lv) wordV2(ctx, lab, 960, 110, lin(t, T.steps[lv - 1], T.steps[lv - 1] + 0.12), { s: 0.7 + lv * 0.09, fill: colr, stroke: lv >= 3 ? '#3a0010' : '#0a1450', rot: -0.04, beat: Math.sin(t * 22) * 0.02 * lv, box: false });
  }
  for (const s of T.steps) if (t >= s && t < s + 0.1) flash(ctx, (1 - (t - s) / 0.1) * 0.22, '#fff');
  if (t >= T.panel[0] && t < T.panel[0] + 0.14) flash(ctx, (1 - (t - T.panel[0]) / 0.14) * 0.6, '#fff');
}
function vRaid4Fin(ctx, m, t) {   // 結尾：巨大人數（船錨徽章在角色背後）
  finaleV2(ctx, m, t, { style: 'count', tGirl: 0.12, tTitle: 0.62, bgC: [500, 400], confettiN: 220, mascot: false,
    back: (c, mm, tt, pk) => {
      c.save(); c.globalCompositeOperation = 'lighter'; godRays(c, 500, 380, 18, 'rgba(255,255,255,0.2)', tt * 0.4, 2100, 0.4, 16); c.restore();
      fireworksAt(c, mm, [[0.4, 1000, 230, 30], [0.7, 1700, 250, 200], [1.1, 1300, 170, 300], [1.5, 880, 420, 120], [1.9, 1760, 520, 60], [2.3, 1100, 300, 260], [2.8, 1500, 200, 180], [3.3, 920, 260, 330], [3.8, 1650, 380, 90]]);
      if (ANCHOR) { const k = eback(lin(mm, 0.05, 0.5), 1.5), ah = 1100 * k * (1 + pk * 0.02), aw = ANCHOR.width * ah / ANCHOR.height; c.save(); c.globalAlpha = 0.95; c.shadowColor = 'rgba(255,230,140,0.9)'; c.shadowBlur = 60; c.drawImage(ANCHOR, 500 - aw / 2, 480 - ah / 2 + Math.sin(tt * 1.5) * 8, aw, ah); c.restore(); }
      const e = eo5(lin(mm, 0.1, 0.7)); c.save(); c.translate(0, (1 - e) * 500); raidSeaBack(c, tt, 860, [[1010, 190, { crew: 1, ph: 0.5, flip: true }], [1700, 210, { crew: 1, ph: 2.1, flip: true }]]); c.restore();
      coinFountain(c, mm, 0.2, 3.6, 170); },
    front: (c, mm, tt, pk) => raidSeal(c, tt, 300, 836, lin(mm, 1.45, 1.63), pk) });
}
function vRaid4(ctx, t) { if (!SHIP) return; runV2(ctx, t, { T: RD4.T, cutA: 0.8, exitKind: 'smear', pre: vRaid4Pre, fin: vRaid4Fin }); }

VARS.r1 = [{ name: '小船靠港', fn: vRaid1, dur: 4.4 }];
VARS.r2 = [{ name: '船隊進港', fn: vRaid2, dur: 5.6 }];
VARS.r3 = [{ name: '警報・雷達・大浪', fn: vRaid3, dur: 7.2 }];
VARS.r4 = [{ name: '大艦隊來襲', fn: vRaid4, dur: 9.6 }];

// ======================= V2 結尾構圖變體（第七輪：結尾不能每支都長一樣） =======================
// finaleV2(ctx, m, t, { style })：
//   hero（預設）  大標題＋名牌＋徽章（原本那一種，另有 R／L／C 三種擺法）
//   vertical      直書大字逐字砸下（在角色對側），名牌橫放在下方
//   count         份數／人數變成主角：巨大數字一路數上去，標題縮小放上面
//   lower         轉播字幕條：標題在上，下方一條「下三分之一」字幕條放名字和份數
//   manga         漫畫三分格：角色特寫／標題／名字與份數
// 各種構圖的時間點一致（標題 T0、名牌 T0+0.28、徽章或數字定格 T0+0.5），音效不用跟著改。
const FIN_LAY = {
  vertical: { girl: { x: 1300, h: 1650, from: 'below', rot: 0 } },
  count: { girl: { x: 500, h: 1650, from: 'left', rot: -0.02 } },
  lower: { girl: { x: 1400, h: 1650, from: 'right', rot: 0.02 } },
  manga: { girl: { h: 0 } },
};
const isRaid = () => !!(window.RAID && window.RAID[CFG.id]);
const goldFill = (ctx, h = 80) => { const gg = ctx.createLinearGradient(0, -h, 0, h); gg.addColorStop(0, '#fffbe0'); gg.addColorStop(0.45, '#ffd21a'); gg.addColorStop(1, '#ff8a00'); return gg; };
function vGlyph(ctx, t, ch, x, y, s, rot, depth) {   // 直書用的單字（字型跟大標題同一套規則）
  const pal = PAL[CFG.pal] || PAL.gold, ext = EXT[CFG.pal] || EXT.gold;
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s);
  ctx.font = titleFont(CFG.title); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  for (let i = depth; i >= 1; i--) { ctx.strokeStyle = ext[i % 2]; ctx.lineWidth = 56; ctx.strokeText(ch, i * 1.4, i * 2.2); }
  ctx.shadowColor = pal.glow; ctx.shadowBlur = 40; ctx.strokeStyle = '#1a0838'; ctx.lineWidth = 56; ctx.strokeText(ch, 0, 0); ctx.shadowBlur = 0;
  const gold = ctx.createLinearGradient(0, -110, 0, 110); gold.addColorStop(0, '#fff6c0'); gold.addColorStop(0.45, '#ffb21a'); gold.addColorStop(0.55, '#c76a00'); gold.addColorStop(1, '#ffe27a');
  ctx.strokeStyle = gold; ctx.lineWidth = 34; ctx.strokeText(ch, 0, 0); ctx.strokeStyle = '#fff'; ctx.lineWidth = 10; ctx.strokeText(ch, 0, 0);
  ctx.fillStyle = palFill(ctx, -95, 95, t, pal); ctx.fillText(ch, 0, 0);
  ctx.save(); ctx.beginPath(); ctx.rect(-300, -120, 600, 95); ctx.clip(); ctx.globalAlpha = 0.35; ctx.fillStyle = '#fff'; ctx.fillText(ch, 0, 0); ctx.restore();
  ctx.restore();
}
function slamFx(ctx, x, y, l) { if (l < 0) return; ctx.save(); ctx.translate(x - 730, y - 420); coins(ctx, l + T_HIT); ctx.restore(); ringBurst(ctx, x, y, l, { r1: 1500 }); }

// ---------- vertical：直書大字 ----------
function finVertical(ctx, m, t, pk, T0, q) {
  const { sa, o, hi } = q, R = o.side === 'R', latin = isLatinTitle(), chars = latin ? [] : splitTitle(CFG.title), n = chars.length || 1, top = sa.top + 24, bot = sa.bot - 24, step = Math.min(205, (bot - top) / n), sc = step / 205, x = R ? W - 290 : 290, y0 = (top + bot) / 2 - step * (n - 1) / 2;
  slamFx(ctx, x, latin ? (top + bot) / 2 : y0, m - T0);
  if (latin) heroTitle(ctx, t, x, (top + bot) / 2, lin(m, T0, T0 + 0.18), { maxW: bot - top - 40, s: 0.95, rot: R ? Math.PI / 2 : -Math.PI / 2, pk });   /* 英文：整行轉 90 度 */
  chars.forEach((c, i) => { const ti = T0 + i * 0.08, k = lin(m, ti, ti + 0.15); if (k <= 0) return; const yy = y0 + i * step;
    ringBurst(ctx, x, yy, m - ti, { r0: 60, r1: 620, dur: 0.3, w: 18 });
    vGlyph(ctx, t, c, x + (i % 2 ? 12 : -12), yy, sc * 0.96 * (k < 1 ? 2.6 - 1.6 * eback(k, 1.5) : 1 + decay(m, [[ti, 1]], 10) * 0.06) * (c.length > 1 ? 0.88 : 1), i % 2 ? 0.05 : -0.05, 12); });
  if (!latin && m >= T0 + n * 0.08 + 0.15) dbgBoxC(ctx, 'text', 'title', x, (top + bot) / 2, 215 * sc + 20, step * n - 20, 0);
  const P = Object.assign({ x: CX + (R ? -340 : 340), y: sa.bot - 132, sc: 0.95 }, o.plate);
  plateV2(ctx, t, eo(lin(m, T0 + 0.28, T0 + 0.48)), P.x, P.y, P.sc);
  if ((hi || o.medal) && o.medal !== false) { const M = Object.assign({ x: R ? 250 : W - 240, y: sa.top + 150, sc: 0.9 }, o.medal); medalV2(ctx, t, M.x, M.y, lin(m, T0 + 0.5, T0 + 0.68), pk, M.sc); }
  if ((hi || o.mascot) && o.mascot !== false) { const S = Object.assign({ x: P.x + (R ? 300 : -300), y: P.y - 205, h: 250 }, o.mascot); /* 站在名牌上 */ mascotV2(ctx, t, lin(m, T0 + 0.7, T0 + 1.0), S.x, S.y, S.h, R); }
}

// ---------- count：巨大數字 ----------
function finCount(ctx, m, t, pk, T0, q) {
  const { sa, o, hi } = q, raid = isRaid(), x = o.side === 'L' ? 600 : 1320, av = sa.bot - sa.top, Y = (f) => sa.top + av * f;
  slamFx(ctx, x, Y(0.13), m - T0);
  heroTitle(ctx, t, x, Y(0.13), lin(m, T0, T0 + 0.18), { maxW: 940, s: 0.6, rot: -0.03, pk, depth: 12 });
  const a1 = eo(lin(m, T0 + 0.28, T0 + 0.48));
  if (a1 > 0) { ctx.save(); ctx.globalAlpha *= a1; ctx.translate(x + (1 - a1) * 60, Y(0.305)); ctx.rotate(-0.03);
    ctx.fillStyle = '#1a0838'; ctx.beginPath(); ctx.moveTo(-430, -44); ctx.lineTo(440, -52); ctx.lineTo(424, 46); ctx.lineTo(-446, 52); ctx.fill(); ctx.fillStyle = '#ffe14a'; ctx.fillRect(-438, 44, 860, 6);
    fitText(ctx, CFG.sub1, 0, 0, 800, "900 56px 'Noto Sans TC'", '#fff', null, 0, 'center'); ctx.restore();
    if (a1 >= 1) dbgBoxC(ctx, 'text', 'plate', x, Y(0.305), 880, 100, -0.03); }
  const ck = lin(m, T0 + 0.12, T0 + 0.5), l2 = m - T0 - 0.5;
  if (ck > 0) { const pre = raid ? '' : '×', full = pre + CFG.n, txt = pre + Math.max(1, Math.round(CFG.n * eo(ck)));
    ctx.save(); ctx.font = "150px 'Dela Gothic One'"; const w = ctx.measureText(full).width + 60; ctx.restore();
    const s0 = Math.min(av / 365, 900 / w), s = s0 * (l2 >= 0 ? 1 + Math.exp(-l2 * 9) * 0.28 + pk * 0.03 : 0.9);
    if (l2 >= 0) ringBurst(ctx, x, Y(0.59), l2, { r1: 1200, dur: 0.4 });
    wordV2(ctx, txt, x, Y(0.59), 1, { pop: false, s, fill: goldFill(ctx), stroke: '#3a1400', rot: -0.04, depth: 14, box: false, font: "150px 'Dela Gothic One'" });
    if (l2 >= 0.3) dbgBoxC(ctx, 'text', 'count', x, Y(0.59), w * s0 * 0.94, 132 * s0, -0.04); }
  const a2 = eo(lin(m, T0 + 0.5, T0 + 0.7));
  if (a2 > 0) { const fs = Math.round(84 * Math.min(1, av / 900)); ctx.save(); ctx.globalAlpha *= a2; inkText(ctx, LX(raid ? 'lblRaid' : 'lblGift'), x, Y(0.88) + (1 - a2) * 30, fs, '#ffe14a', '#1a0838'); ctx.restore();
    if (a2 >= 1) dbgBoxC(ctx, 'text', 'label', x, Y(0.88), fs * 5.4, fs * 1.2, 0); }
  if ((hi || o.mascot) && o.mascot !== false) { const S = Object.assign({ x: o.side === 'L' ? 150 : W - 150, y: sa.bot - 130, h: 240 }, o.mascot); mascotV2(ctx, t, lin(m, T0 + 0.7, T0 + 1.0), S.x, S.y, S.h, o.side !== 'L'); }
}

// ---------- lower：轉播字幕條 ----------
function finLower(ctx, m, t, pk, T0, q) {
  const { sa, o, hi, pal } = q, TT = Object.assign({ x: 650, y: sa.top + 200, maxW: 1080 }, o.title);
  slamFx(ctx, TT.x, TT.y, m - T0);
  heroTitle(ctx, t, TT.x, TT.y, lin(m, T0, T0 + 0.18), { maxW: TT.maxW, pk });
  const a = eo5(lin(m, T0 + 0.28, T0 + 0.56)), bh = 200, by = sa.bot - 36 - bh / 2, bw = 1210, x0 = sa.l, ac = pal.rainbow ? '#ff3d8b' : pal.edge[1];
  if (a > 0) { ctx.save(); ctx.translate(-(1 - a) * 1500, 0);
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 30; ctx.fillStyle = 'rgba(20,10,48,0.94)'; ctx.beginPath(); ctx.moveTo(x0, by - bh / 2); ctx.lineTo(x0 + bw, by - bh / 2); ctx.lineTo(x0 + bw - 70, by + bh / 2); ctx.lineTo(x0, by + bh / 2); ctx.closePath(); ctx.fill(); ctx.restore();
    ctx.fillStyle = ac; ctx.beginPath(); ctx.moveTo(x0, by - bh / 2); ctx.lineTo(x0 + 290, by - bh / 2); ctx.lineTo(x0 + 240, by + bh / 2); ctx.lineTo(x0, by + bh / 2); ctx.fill();
    ctx.fillStyle = '#ffe14a'; ctx.fillRect(x0, by - bh / 2 - 8, bw, 8);
    fitText(ctx, o.tag || (isRaid() ? 'RAID' : 'GIFT'), x0 + 150, by + 2, 170, "56px 'Dela Gothic One'", '#ffffff', 'rgba(20,10,48,0.55)', 8, 'center');
    fitText(ctx, CFG.sub1, x0 + 320, by - 50, 790, "900 54px 'Noto Sans TC'", '#ffffff', null, 0, 'left');
    fitText(ctx, CFG.sub2, x0 + 320, by + 40, 790, "900 90px 'Noto Sans TC'", goldFill(ctx, 46), '#ffffff', 14, 'left');
    ctx.restore(); if (a >= 1) dbgBox(ctx, 'text', 'plate', x0 + 300, by - bh / 2 + 14, x0 + 1120, by + bh / 2 - 8); }
  if ((hi || o.medal) && o.medal !== false) { const M = Object.assign({ x: x0 + bw + 40, y: by - bh / 2 - 36, sc: 0.78 }, o.medal); medalV2(ctx, t, M.x, M.y, lin(m, T0 + 0.5, T0 + 0.68), pk, M.sc); }
  if ((hi || o.mascot) && o.mascot !== false) { const S = Object.assign({ x: x0 + 400, y: by - bh / 2 - 112, h: 250 }, o.mascot); mascotV2(ctx, t, lin(m, T0 + 0.7, T0 + 1.0), S.x, S.y, S.h); }
}

// ---------- manga：漫畫三分格 ----------
function finManga(ctx, m, t, pk, T0, q) {
  const { sa, o, hi, pal } = q, top = sa.top + 16, bot = sa.bot - 16, L0 = sa.l + 24, R0 = sa.r - 24, mid = (top + bot) / 2 - 20, ex = (y) => 930 - 170 * (y - top) / (bot - top);
  const PA = [[L0, top], [ex(top) - 36, top], [ex(bot) - 36, bot], [L0, bot]], PB = [[ex(top), top], [R0, top], [R0, mid - 34], [ex(mid + 26), mid + 26]], PC = [[ex(mid + 62), mid + 62], [R0, mid + 2], [R0, bot], [ex(bot), bot]];
  const a = eo5(lin(m, 0.04, 0.3)), b = eo5(lin(m, T0 - 0.02, T0 + 0.14)), c = eo5(lin(m, T0 + 0.26, T0 + 0.46));
  if (a > 0) mangaPanel(ctx, PA, (1 - a) * -1000, 0, 1, () => {   // 角色特寫
    if (o.panelBg) o.panelBg(ctx, t); else if (pal.rainbow) rainbowBG2(ctx, t * 2.2, 430, 380); else { ctx.save(); ctx.translate(-40, -30); ctx.scale(1.045, 1.06); palBG(ctx, t, pal, 430, 380); ctx.restore(); }
    if (GIRL) { const gh = 1750 * (1 + pk * 0.02), [fx, fy] = facePos(0, 0, gh); girlV2(ctx, 440 - fx, top + (bot - top) * 0.34 - fy + Math.sin(t * 2.1) * 6, gh, t, { rot: 0 }); } });
  if (m >= T0 - 0.02) mangaPanel(ctx, PB, 0, (1 - b) * -700, 1, () => {   // 標題
    const bx = (ex(top) + R0) / 2 + 24, by = (top + mid) / 2 - 4; ctx.fillStyle = '#160a3a'; ctx.fillRect(600, -100, 1500, 1300);
    speedLines(ctx, bx, by, 60, 300, pal.rainbow ? `hsla(${(t * 300) % 360},100%,70%,0.35)` : 'rgba(255,255,255,0.22)', Math.floor(t * 20), 0, 1);
    if (m >= T0) ringBurst(ctx, bx, by, m - T0, { r1: 900 });
    heroTitle(ctx, t, bx, by, lin(m, T0, T0 + 0.18), { maxW: R0 - ex(top) - 150, pk, rot: -0.03 }); });
  if (c > 0) mangaPanel(ctx, PC, (1 - c) * 1300, 0, 1, () => {   // 名字＋份數
    const ms = (hi || o.mascot) && o.mascot !== false, cx = (ex(bot) + R0 - (ms ? 250 : 0)) / 2 + 24, cy = (mid + 40 + bot) / 2 + 4, mw = R0 - ex(bot) - (ms ? 470 : 240), gr = ctx.createLinearGradient(0, mid, 0, bot); gr.addColorStop(0, '#fff6c0'); gr.addColorStop(1, '#ffc21a');
    ctx.fillStyle = gr; ctx.fillRect(500, mid - 80, 1500, 800); halftone(ctx, 600, mid - 60, 1940, bot + 30, 'rgba(255,110,0,0.18)', t);
    fitText(ctx, CFG.sub1, cx, cy - 82, mw, "900 62px 'Noto Sans TC'", '#1a0838', null, 0, 'center');
    fitText(ctx, CFG.sub2, cx, cy + 36, mw, "900 128px 'Noto Sans TC'", '#ffffff', '#1a0838', 26, 'center');
    if (c >= 1) dbgBoxC(ctx, 'text', 'plate', cx, cy - 10, mw, 250, 0); });
  if ((hi || o.medal) && o.medal !== false) { const M = Object.assign({ x: ex(mid + 44) + 6, y: mid + 44, sc: 0.78 }, o.medal); medalV2(ctx, t, M.x, M.y, lin(m, T0 + 0.5, T0 + 0.68), pk, M.sc); }
  if ((hi || o.mascot) && o.mascot !== false) { const S = Object.assign({ x: R0 - 150, y: bot - 128, h: 250 }, o.mascot); mascotV2(ctx, t, lin(m, T0 + 0.7, T0 + 1.0), S.x, S.y, S.h, true); }
}
const FIN_TEXT = { vertical: finVertical, count: finCount, lower: finLower, manga: finManga };

function finaleV2(ctx, m, t, o = {}) {
  const style = o.style || 'hero'; if (style === 'hero') return finaleHero(ctx, m, t, o);
  const hi = CFG.id === 'g25' || CFG.id === 'g50' || CFG.id === 'g100' || !!CFG.hi, tick = o.ticker ?? (CFG.id === 'g50' || CFG.id === 'g100' || !!CFG.tick), led = o.led ?? hi;
  const pal = PAL[CFG.pal] || PAL.gold, pw = CFG.power ?? 1, T0 = o.tTitle ?? 0.32;
  const sa = Object.assign({ top: tick ? 132 : led ? 46 : 8, bot: tick ? 950 : led ? 1034 : 1072, l: led ? 46 : 0, r: W - (led ? 46 : 0) }, o.safe);   // 外框以內可以放字的範圍
  const G = Object.assign({}, FIN_LAY[style].girl, o.girl); if (G.y === undefined && G.h) G.y = (tick ? 150 : led ? 100 : 66) + G.h / 2;
  const hits = [[0, 1], [T0, 0.9], [T0 + 0.5, 0.6]]; for (let b = T0 + 0.9; b < 5; b += 0.4) hits.push([b, 0.26]);
  const pk = decay(m, hits, 13), bx = o.bgC ? o.bgC[0] : (G.x ?? 960) - 120, by = o.bgC ? o.bgC[1] : 380;
  ctx.save();
  camV2(ctx, o.cam ? o.cam[0] : CX, o.cam ? o.cam[1] : CY, 1.014 + pk * 0.045 + Math.min(m, 5) * 0.005); shakeAt(ctx, t, (2 + pk * 24) * pw);
  if (o.bg) o.bg(ctx, m, t, pk); else if (pal.rainbow) rainbowBG2(ctx, t * 2.2, bx, by); else { ctx.save(); ctx.translate(-30, -20); ctx.scale(1.03, 1.04); palBG(ctx, t, pal, bx, by - 20); ctx.restore(); }
  if (o.back) o.back(ctx, m, t, pk);
  const gk = lin(m, o.tGirl ?? 0.08, (o.tGirl ?? 0.08) + 0.36);
  if (gk > 0 && G.h) { const e = eo5(gk), dir = G.from === 'right' ? 1 : G.from === 'left' ? -1 : 0, gh = G.h * (1 + pk * 0.018), gx = G.x + dir * (1 - e) * 1000, gy = G.y + (G.from === 'below' ? (1 - e) * 950 : 0) + Math.sin(t * 2.1) * 6;
    if (gk < 1 && dir) for (let i = 1; i <= 4; i++) drawImg(ctx, silC(GIRL_SIL, `hsl(${i * 70},100%,62%)`), gx + dir * i * 90 * (1 - gk), gy, gh, G.rot, 0.35);
    girlV2(ctx, gx, gy, gh, t, { rot: G.rot }); }
  if (o.mid) o.mid(ctx, m, t, pk);
  FIN_TEXT[style](ctx, m, t, pk, T0, { sa, o, hi, pal, G });
  if (o.front) o.front(ctx, m, t, pk);
  ctx.restore();
  if (o.confetti !== false) confetti(ctx, m, 0.05, o.confettiN ?? (hi ? 150 : 70), o.confetti || ['#ffe27a', '#fff6c0', '#ffffff', pal.edge ? pal.edge[1] : '#ff5aa5', '#ff5a8c'], 5);
  if (tick) { const e = 1 - eo5(lin(m, T0 + 0.2, T0 + 0.45)); if (m > T0 + 0.2) { tickerBand(ctx, t, 92 - e * 180, -1); tickerBand(ctx, t, H - 92 + e * 180, 1); } }
  if (led) { ctx.save(); ctx.globalAlpha = lin(m, 0, 0.25); if (pal.rainbow) ledFrame(ctx, t); else ledFrameHue(ctx, t, (i) => ({ red: 0, blue: 205, sky: 200, green: 120 }[CFG.pal] ?? 38) + ((i * 7 + t * 80) % 20)); ctx.restore(); }
  if (m >= T0) flash(ctx, (1 - lin(m, T0, T0 + 0.1)) * 0.32, '#fff6d0');
}

// ---------- 滾輪計數器（覆寫原版）：原本只能兩位數，份數自訂後要能顯示任意位數 ----------
function odometer(ctx, x, y, val, t) {
  const nd = Math.max(2, String(Math.round(CFG.n)).length), pitch = 340 / nd, wW = pitch - 20 * Math.min(1, 2 / nd), wH = 210, left = x - 85, fs = Math.round(170 * Math.min(1, wW / 150));
  for (let j = 0; j < nd; j++) { const p = Math.pow(10, nd - 1 - j), dv = p === 1 ? val % 10 : Math.floor(val / p) % 10 + Math.max(0, ((val % p) / p) * 10 - 9), cx = left + pitch * (j + 0.5);
    ctx.save(); ctx.beginPath(); ctx.roundRect(cx - wW / 2, y - wH / 2, wW, wH, 16); const bg = ctx.createLinearGradient(0, y - wH / 2, 0, y + wH / 2); bg.addColorStop(0, '#3a0010'); bg.addColorStop(0.5, '#8a0020'); bg.addColorStop(1, '#3a0010'); ctx.fillStyle = bg; ctx.fill(); ctx.clip();
    ctx.font = `${fs}px 'Dela Gothic One'`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let k = Math.floor(dv) - 1; k <= Math.floor(dv) + 2; k++) { const yy = y + (k - dv) * -wH + 8, d = ((k % 10) + 10) % 10, gg = ctx.createLinearGradient(0, yy - 70, 0, yy + 70); gg.addColorStop(0, '#fff6c0'); gg.addColorStop(1, '#ffb000'); ctx.fillStyle = gg; ctx.fillText(String(d), cx, yy); }
    const sh = ctx.createLinearGradient(0, y - wH / 2, 0, y + wH / 2); sh.addColorStop(0, 'rgba(0,0,0,0.6)'); sh.addColorStop(0.3, 'rgba(0,0,0,0)'); sh.addColorStop(0.7, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,0.6)'); ctx.fillStyle = sh; ctx.fillRect(cx - wW / 2, y - wH / 2, wW, wH); ctx.restore();
    ctx.save(); ctx.lineWidth = 8; ctx.strokeStyle = `hsl(${(t * 400 + j * 90) % 360},100%,65%)`; ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = 20; ctx.beginPath(); ctx.roundRect(cx - wW / 2, y - wH / 2, wW, wH, 16); ctx.stroke(); ctx.restore(); }
}

// ---------- 名字長度：超過上限就截斷加「…」（全形字算 1、半形字算 0.55；預設 14，相當於 25 個英文字母） ----------
window.NAME_MAX_UNITS = 14;
function clipName(n) {
  const cs = Array.from(String(n ?? '').trim() || LX('viewer')), U = (ch) => (ch.codePointAt(0) > 0x2E80 ? 1 : 0.55), max = window.NAME_MAX_UNITS;
  if (cs.reduce((a, ch) => a + U(ch), 0) <= max) return cs.join('');
  let u = 0, out = ''; for (const ch of cs) { if (u + U(ch) > max - 1) break; u += U(ch); out += ch; } return out + '…';
}
const _setTierClip = window.setTier;
window.setTier = function (id, v) { P.name = clipName(P.name); return _setTierClip(id, v); };
window.setName = (n) => { P.name = clipName(n); setTier(CFG.id, CFG.v); };

// ======================= V2 揪團 第二組（每級第 2 種）：登船證蓋章／吉祥物遊行／擠爆滿員／傳送門艦隊 =======================
function mascotAt3(ctx, x, y, h, rot = 0, flip = false) {   // 白邊吉祥物
  const img = flip ? mascotFlip() : MASCOT; if (!img) return; outlineV2(ctx, img, x, y, h, rot, '#fff', Math.max(3, h * 0.02), 10); drawImg(ctx, img, x, y, h, rot);
}

// ---------------- 揪團 小 2：登船證蓋章 ----------------
function vRaid1B(ctx, t) {
  const D = CFG.dur, X0 = 76, Y0 = 772, TW = 940, TH = 252, SX = TW - 236, k = eback(lin(t, 0, 0.5), 1.25), out = ei(lin(t, D - 0.5, D - 0.05)), ST = 1.3, pal = PAL.sky, f = Math.floor(t * 60);
  const hit = decay(t, [[ST, 1]], 12);
  ctx.save(); ctx.globalAlpha = 1 - out; ctx.translate(-(1 - k) * 1200 - out * 1200 + (R(f, 1) - 0.5) * hit * 12, (R(f, 2) - 0.5) * hit * 12);
  ctx.translate(X0 + TW / 2, Y0 + TH / 2); ctx.rotate(-0.035 - (1 - k) * 0.2); ctx.translate(-TW / 2, -TH / 2);
  for (let i = 0; i < 3; i++) { const pk = popK(lin(t, 1.7 + i * 0.12, 2.0 + i * 0.12), 2.2); if (pk > 0) mascotAt3(ctx, 330 + i * 150, 8 - 78 * pk - Math.abs(Math.sin(t * 7 + i)) * 12, 170, Math.sin(t * 7 + i) * 0.08); }   // 從票後面探頭
  const body = () => { const r = 22; ctx.beginPath(); ctx.moveTo(r, 0); ctx.lineTo(SX - 18, 0); ctx.arc(SX, 0, 18, Math.PI, 0, true); ctx.lineTo(TW - r, 0); ctx.arcTo(TW, 0, TW, r, r); ctx.lineTo(TW, TH - r); ctx.arcTo(TW, TH, TW - r, TH, r); ctx.lineTo(SX + 18, TH); ctx.arc(SX, TH, 18, 0, Math.PI, true); ctx.lineTo(r, TH); ctx.arcTo(0, TH, 0, TH - r, r); ctx.lineTo(0, r); ctx.arcTo(0, 0, r, 0, r); ctx.closePath(); };
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 28; ctx.shadowOffsetY = 12; body(); ctx.fillStyle = '#fffaf0'; ctx.fill(); ctx.restore();
  ctx.save(); body(); ctx.clip();
  const lg = ctx.createLinearGradient(0, 0, 0, TH); lg.addColorStop(0, '#3f9af0'); lg.addColorStop(1, '#1f5fd0'); ctx.fillStyle = lg; ctx.fillRect(0, 0, 156, TH);
  if (ANCHOR) { const ah = 130, aw = ANCHOR.width * ah / ANCHOR.height; ctx.drawImage(ANCHOR, 78 - aw / 2, TH / 2 - ah / 2, aw, ah); }
  ctx.fillStyle = '#1a3a8a'; ctx.fillRect(156, 0, SX - 156, 50);
  ctx.save(); ctx.font = "900 26px 'Noto Sans TC'"; ctx.letterSpacing = '4px'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#ffffff'; ctx.fillText('BOARDING PASS' + LX('pass'), 180, 26); ctx.restore();
  ctx.fillStyle = '#ffe9ee'; ctx.fillRect(SX, 0, TW - SX, TH);
  ctx.setLineDash([10, 9]); ctx.strokeStyle = '#1a3a8a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(SX, 22); ctx.lineTo(SX, TH - 22); ctx.stroke(); ctx.setLineDash([]);
  const cxs = (SX + TW) / 2;
  ctx.font = "30px 'Dela Gothic One'"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#e8243c'; ctx.fillText('RAID', cxs, 34);
  fitText(ctx, String(CFG.n), cxs, 128, 196, "112px 'Dela Gothic One'", '#e8243c', null, 0, 'center');
  ctx.font = "900 34px 'Noto Sans TC'"; ctx.fillStyle = '#1a3a8a'; ctx.textAlign = 'center'; ctx.fillText(LX('unit'), cxs, 214);
  ctx.restore();
  ctx.save(); body(); ctx.lineWidth = 5; ctx.strokeStyle = '#1a3a8a'; ctx.stroke(); ctx.restore();
  const tk = lin(t, 0.5, 0.7); if (tk > 0) { ctx.save(); ctx.translate(182, 122); const s = slamK(tk, 1.7); ctx.scale(s, s); smallTitle(ctx, t, CFG.title, 0, 0, 74, pal, 'left', 350); ctx.restore(); }
  const nk = eo(lin(t, 0.75, 0.95)); if (nk > 0) { ctx.save(); ctx.globalAlpha *= nk; fitText(ctx, raidLine(), 184 + (1 - nk) * 24, 204, 352, "900 38px 'Noto Sans TC'", '#1a3a8a', null, 0, 'left'); ctx.restore(); }
  const sk = lin(t, ST, ST + 0.1);   // 紅色圓章「RAID」砸下
  if (sk > 0) { const s = 2.6 - 1.6 * eo(sk); ctx.save(); ctx.translate(SX - 80, 152); ctx.rotate(-0.28); ctx.scale(s * 0.86, s * 0.86); ctx.globalAlpha *= Math.min(1, sk * 2) * 0.88;
    ctx.strokeStyle = '#d0142c'; ctx.lineWidth = 9; ctx.beginPath(); ctx.arc(0, 0, 84, 0, 7); ctx.stroke(); ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, 68, 0, 7); ctx.stroke();
    ctx.fillStyle = '#d0142c'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = "46px 'Dela Gothic One'"; ctx.fillText('RAID', 0, 2); ctx.font = "900 15px 'Noto Sans TC'"; ctx.fillText('WELCOME', 0, -42); ctx.fillText('★ ★ ★', 0, 44); ctx.restore(); }
  ctx.restore();
  if (t >= ST) { ctx.save(); ctx.globalAlpha = 1 - out; sparkBurst(ctx, X0 + SX - 80, Y0 + 152, t - ST, 14, 1.2, '#ffd0d8'); ctx.restore(); }
}

// ---------------- 揪團 中 2：吉祥物遊行 ----------------
function vRaid2BScene(ctx, t) {
  const GY = 940, app = eo(lin(t, 0, 0.3)), rise = (1 - eback(lin(t, 0, 0.5), 1.2)) * 320, TT = 1.75, pk = decay(t, [[TT, 1]], 11), N = 9, l = t - TT;
  ctx.save(); camV2(ctx, 960, 900, 1.012 + pk * 0.03); shakeAt(ctx, t, pk * 16);
  dimBG(ctx, app * 0.6, [960, 560, 1000, 'rgba(90,170,255,0.3)']);
  ctx.save(); ctx.translate(0, rise);
  const cg = ctx.createLinearGradient(0, GY, 0, GY + 200); cg.addColorStop(0, '#2a86f0'); cg.addColorStop(1, '#144ab8'); ctx.fillStyle = cg; ctx.fillRect(-100, GY, W + 200, 300);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(-100, GY - 5, W + 200, 10); ctx.fillStyle = '#ffe14a'; ctx.fillRect(-100, GY + 14, W + 200, 5);
  ctx.fillStyle = 'rgba(255,255,255,0.3)'; for (let x = -120 - ((t * 260) % 120); x < W + 120; x += 120) { ctx.beginPath(); ctx.moveTo(x, GY + 78); ctx.lineTo(x + 30, GY + 52); ctx.lineTo(x + 60, GY + 78); ctx.lineTo(x + 30, GY + 104); ctx.fill(); }   // 往後流動的菱形，看起來在前進
  ctx.restore();
  for (let i = 0; i < N; i++) {   // 一隻一隻跳進來排成一排；標題砸下時一起跳
    const e = eo5(lin(t, 0.2 + (N - 1 - i) * 0.08, 1.15 + (N - 1 - i) * 0.08)), x = mixv(-260 - (N - 1 - i) * 40, 150 + i * 202, e), ph = t * 8.5 - i * 0.7, jump = l >= 0 && l < 0.5 ? Math.sin(l / 0.5 * Math.PI) * 170 * (1 - (i % 3) * 0.12) : 0, y = GY - 104 - Math.abs(Math.sin(ph)) * (e < 1 ? 40 : 20) - jump + rise;
    if (i % 2 === 0) { const fc = ['#ff5a8c', '#ffe14a', '#7dff9a', '#8fd8ff', '#c8a0ff'][(i / 2) % 5]; ctx.save(); ctx.translate(x + 62, y - 30); ctx.rotate(0.16 + Math.sin(ph) * 0.08); ctx.strokeStyle = '#fff2c0'; ctx.lineWidth = 8; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(0, 60); ctx.lineTo(0, -150); ctx.stroke();
      ctx.fillStyle = fc; ctx.strokeStyle = '#2b1a3a'; ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(0, -150); ctx.quadraticCurveTo(50, -140 + Math.sin(t * 9 + i) * 10, 96, -118); ctx.quadraticCurveTo(50, -100 + Math.sin(t * 9 + i) * 10, 0, -90); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore(); }
    mascotAt3(ctx, x, y, 236, Math.sin(ph) * 0.08);
  }
  if (l >= 0) { shardsV2(ctx, 960, 350, l, 36, ['#ffffff', '#bff0ff', '#fff2a8']); ringBurst(ctx, 960, 350, l, { r1: 1300, col: 'rgba(200,240,255,1)' });
    for (const sx of [-1, 1]) { const q = l - 0.05; if (q > 0 && q < 0.9) for (let i = 0; i < 30; i++) { const a = -Math.PI / 2 - sx * (0.25 + R(i, 1) * 0.55), v = 1000 + R(i, 2) * 800, x = 960 + sx * 900 + Math.cos(a) * v * q, y = 1000 + Math.sin(a) * v * q + 900 * q * q; ctx.fillStyle = ['#ffd24a', '#ff5a8a', '#5fc8ff', '#fff'][i % 4]; ctx.save(); ctx.translate(x, y); ctx.rotate(q * 12 + i); ctx.fillRect(-10, -5, 20, 10); ctx.restore(); } } }
  heroTitle(ctx, t, 960, 350, lin(t, TT, TT + 0.18), { maxW: 1320, pk, rot: -0.03 });
  plateV2(ctx, t, eo(lin(t, TT + 0.28, TT + 0.48)), 960, 585, 0.92);
  ctx.restore();
  if (l >= 0) confetti(ctx, t, TT, 70, ['#ffffff', '#8fd8ff', '#ffe27a', '#ff7aa8'], 73);
  if (l >= 0) flash(ctx, (1 - lin(l, 0, 0.1)) * 0.22, '#dff4ff');
}
function vRaid2B(ctx, t) { if (!MASCOT) return vRaid2(ctx, t); runV2(ctx, t, { T: 1e9, exitKind: 'slice', pre: vRaid2BScene }); }

// ---------------- 揪團 大 2：擠爆滿員 ----------------
const RF3 = { fill0: 0.45, full: 2.3, burst: 2.9, T: 3.25 };
function vRaid3BPre(ctx, t) {
  const T = RF3, app = eo(lin(t, 0, 0.25)), fk = lin(t, T.fill0, T.full), cnt = Math.max(1, Math.round(CFG.n * eo(fk))), full = t >= T.full, bl = t - T.burst, M = 84;
  const pk = decay(t, [[T.full, 0.8], [T.burst, 1]], 9);
  ctx.save(); camV2(ctx, 960, 560, 1.014 + 0.05 * sstep(fk) + pk * 0.05); shakeAt(ctx, t, pk * 24 + (full && bl < 0 ? 9 : fk * 3));
  const bg = ctx.createRadialGradient(960, 560, 0, 960, 560, 1300); bg.addColorStop(0, full ? '#7a1030' : '#1f4aa8'); bg.addColorStop(1, '#070a2a'); ctx.globalAlpha = app; ctx.fillStyle = bg; ctx.fillRect(-80, -80, W + 160, H + 160); ctx.globalAlpha = 1;
  for (let j = M - 1; j >= 0; j--) {   // 由下往上一排一排塞滿（先畫上排，下排蓋在前面）
    const r = Math.floor(j / 12), c = j % 12, aj = T.fill0 + (j / M) * (T.full - T.fill0) * 0.96, pop = popK(lin(t, aj, aj + 0.22), 2.2); if (pop <= 0) continue;
    let x = (c + 0.5 + (r % 2) * 0.5) * 165 - 50 + (R(j, 5) - 0.5) * 40, y = 1000 - r * 150 + (R(j, 6) - 0.5) * 30, rot = (R(j, 7) - 0.5) * 0.5, a = 1, h = 236 * pop;
    if (full && bl < 0) { x += Math.sin(t * 46 + j) * 7; y += Math.cos(t * 39 + j * 1.7) * 7; h *= 1 + 0.03 * Math.sin(t * 30 + j); }
    if (bl >= 0) { const dx = x - 960, dy = y - 560, d = Math.hypot(dx, dy) + 1, v = bl * (1500 + R(j, 8) * 1500); x += dx / d * v; y += dy / d * v - 300 * bl; rot += bl * (R(j, 9) - 0.5) * 16; h *= 1 + bl * 1.2; a = 1 - lin(bl, 0.3, 0.6); }
    if (a <= 0) continue; ctx.save(); ctx.globalAlpha = a; mascotAt3(ctx, x, y, h, rot + Math.sin(t * 6 + j) * 0.06, R(j, 10) > 0.5); ctx.restore();
  }
  if (bl >= 0) for (let i = 0; i < 3; i++) ringBurst(ctx, 960, 560, bl - i * 0.07, { r1: 1600, dur: 0.5, sq: 1, w: 30 });
  if (bl < 0.1) {   // 中央人數牌
    ctx.save(); ctx.globalAlpha = (1 - lin(bl, 0, 0.1)) * eo(lin(t, T.fill0 - 0.1, T.fill0 + 0.15)); ctx.translate(960, 560); const s = 1 + (full ? Math.exp(-(t - T.full) * 8) * 0.25 : 0); ctx.scale(s, s);
    ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 30; ctx.fillStyle = full ? '#c4002a' : '#12205a'; ctx.beginPath(); ctx.roundRect(-380, -150, 760, 300, 60); ctx.fill(); ctx.shadowBlur = 0; ctx.lineWidth = 12; ctx.strokeStyle = '#ffffff'; ctx.stroke(); ctx.lineWidth = 4; ctx.strokeStyle = '#ffe14a'; ctx.beginPath(); ctx.roundRect(-362, -132, 724, 264, 46); ctx.stroke();
    fitText(ctx, ppl(cnt), 0, 10, 640, "190px 'Dela Gothic One', 'Noto Sans TC'", full ? '#ffe14a' : '#ffffff', '#0a0420', 22, 'center'); ctx.restore();
  }
  ctx.restore();
  if (bl < 0.1) {   // 上方的乘載量表
    const a = app * (1 - lin(bl, 0, 0.1)); ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.beginPath(); ctx.roundRect(420, 60, 1080, 60, 30); ctx.fill();
    const gc = fk < 0.6 ? '#5cff70' : fk < 0.9 ? '#ffe14a' : '#ff3a4a'; ctx.fillStyle = gc; ctx.beginPath(); ctx.roundRect(428, 68, Math.max(44, 1064 * fk), 44, 22); ctx.fill(); ctx.lineWidth = 5; ctx.strokeStyle = '#ffffff'; ctx.beginPath(); ctx.roundRect(420, 60, 1080, 60, 30); ctx.stroke(); ctx.restore();
    hudText(ctx, 'CAPACITY', 250, 92, 34, '#ffffff', 'center', a); hudText(ctx, full ? 'OVER!!' : Math.round(fk * 100) + '%', 1650, 92, 40, full ? (Math.floor(t * 10) % 2 ? '#ff3a4a' : '#ffe14a') : '#ffffff', 'center', a);
  }
  if (t > 1.1 && !full) wordV2(ctx, 'ぎゅうぎゅう…', 960, 262, lin(t, 1.1, 1.25), { s: 0.9, fill: '#ffffff', stroke: '#0a1450', rot: -0.04, beat: Math.sin(t * 24) * 0.03 });
  if (full && bl < 0) { const hz = eo5(lin(t, T.full, T.full + 0.2)); hazard(ctx, H - 74 * hz, 74, -t * 320); wordV2(ctx, '満員!!', 960, 262, lin(t, T.full, T.full + 0.14), { s: 1.6, big: 3, fill: Math.floor(t * 10) % 2 ? '#ff2a3a' : '#ffe14a', stroke: '#1a0008', rot: -0.05, beat: Math.sin(t * 30) * 0.03, depth: 12 }); }
  if (bl >= 0 && t < T.T) wordV2(ctx, 'ドーン!!', 960, 540, lin(bl, 0, 0.12), { s: 2.0, big: 3, fill: '#ffffff', stroke: '#0a3a9a', rot: -0.06, depth: 14, box: false });
  if (full) flash(ctx, (1 - lin(t, T.full, T.full + 0.12)) * 0.4, '#ffd0d0');
  if (bl >= 0) flash(ctx, (1 - lin(bl, 0, 0.2)) * 0.8, '#fff');
}
function vRaid3BFin(ctx, m, t) {   // 結尾：轉播字幕條；後面還有吉祥物一直掉下來
  finaleV2(ctx, m, t, { style: 'lower', tag: 'RAID', tGirl: 0.05, tTitle: 0.42, mascot: false,
    bg: (c) => { c.save(); c.translate(-40, -30); c.scale(1.045, 1.06); palBG(c, t, PAL.blue, 1280, 380); c.restore(); },
    back: (c, mm, tt) => { for (let i = 0; i < 16; i++) { const q = (tt * (0.28 + R(i, 3) * 0.2) + R(i, 4)) % 1, x = 80 + R(i, 5) * 1000; c.save(); c.globalAlpha = 0.9; mascotAt3(c, x, -160 + q * 1400, 150 + R(i, 6) * 70, q * (R(i, 7) - 0.5) * 9, i % 2 === 0); c.restore(); } } });
}
function vRaid3B(ctx, t) { if (!MASCOT) return vRaid3(ctx, t); runV2(ctx, t, { T: RF3.T, cut: false, exitKind: 'whipR', pre: vRaid3BPre, fin: vRaid3BFin }); }

// ---------------- 揪團 特大 2：傳送門艦隊 ----------------
const RP4 = { c: [0.5, 0.95, 1.35], open: 1.75, flag: 3.5, hit: 4.15, T: 4.3 };
function portalV2(ctx, t, x, y, r, a = 1) {   // 彩虹隧道（圓形視窗）＋金色外環
  if (r < 2) return; ctx.save(); ctx.globalAlpha *= a; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.clip();
  const bg = ctx.createRadialGradient(x, y, 0, x, y, r); bg.addColorStop(0, '#ffffff'); bg.addColorStop(0.25, '#ffe9a0'); bg.addColorStop(0.6, '#b04aff'); bg.addColorStop(1, '#1a0a50'); ctx.fillStyle = bg; ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.globalCompositeOperation = 'lighter'; for (let i = 0; i < 16; i++) { const z = ((i / 16) + t * 1.2) % 1, rr = 24 * Math.pow(r / 18, z); ctx.strokeStyle = `hsla(${(i * 40 + t * 200) % 360},100%,65%,${Math.min(1, z * 1.6) * 0.8})`; ctx.lineWidth = 2 + z * 26; ctx.beginPath(); ctx.arc(x + Math.sin(t * 3 + i) * 12 * z, y + Math.cos(t * 2 + i) * 10 * z, rr, 0, 7); ctx.stroke(); }
  ctx.restore();
  ctx.save(); ctx.globalAlpha *= a; ctx.lineWidth = 30; ctx.strokeStyle = '#2b1a3a'; ctx.beginPath(); ctx.arc(x, y, r + 6, 0, 7); ctx.stroke(); const gg = ctx.createLinearGradient(0, y - r, 0, y + r); gg.addColorStop(0, '#fff2a0'); gg.addColorStop(1, '#c87a00'); ctx.lineWidth = 18; ctx.strokeStyle = gg; ctx.beginPath(); ctx.arc(x, y, r + 6, 0, 7); ctx.stroke();
  ctx.translate(x, y); ctx.rotate(t * 0.8); ctx.fillStyle = '#fffbe0'; for (let i = 0; i < 12; i++) { const an = i / 12 * Math.PI * 2; ctx.save(); ctx.translate(Math.cos(an) * (r + 6), Math.sin(an) * (r + 6)); ctx.rotate(an); ctx.beginPath(); ctx.moveTo(0, -16); ctx.lineTo(10, 0); ctx.lineTo(0, 16); ctx.lineTo(-10, 0); ctx.fill(); ctx.restore(); }
  ctx.restore();
}
function vRaid4BPre(ctx, t) {
  const T = RP4, app = eo(lin(t, 0, 0.25)), CXp = 960, CYp = 520; let lv = 0; for (const c of T.c) if (t >= c) lv++;
  const open = t >= T.open, ol = t - T.open, hits = [...T.c.map((c, i) => [c, 0.5 + 0.2 * i]), [T.open, 1], [T.flag, 0.6]], pk = decay(t, hits, 10), fu = lin(t, T.flag, T.hit);
  const cnt = Math.max(1, Math.round(CFG.n * Math.pow(lin(t, T.open + 0.25, T.flag + 0.2), 1.5)));
  ctx.save(); camV2(ctx, CXp, CYp, 1.014 + pk * 0.05 + lv * 0.015 + ei(fu) * 0.12); shakeAt(ctx, t, pk * 24 + lv * 2 + fu * 10);
  ctx.save(); ctx.globalAlpha = app; const sky = ctx.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#080626'); sky.addColorStop(1, '#2a1260'); ctx.fillStyle = sky; ctx.fillRect(-80, -80, W + 160, H + 160);
  for (let i = 0; i < 110; i++) { const tw = 0.55 + 0.45 * Math.sin(t * (2 + R(i, 4) * 4) + i); if (i % 9 === 0) star4(ctx, R(i, 1) * W, R(i, 2) * H, 8 + 12 * tw, '#fff', 0.8 * tw); else { ctx.fillStyle = `rgba(255,255,240,${0.3 + 0.6 * R(i, 3) * tw})`; ctx.fillRect(R(i, 1) * W, R(i, 2) * H, 3, 3); } }
  ctx.restore();
  if (!open && lv) {   // 天空裂開：三段，一次比一次大，裂縫漏出的光也升級
    const lc = T.c[lv - 1], grow = [0.22, 0.5, 0.85][lv - 1] * (0.75 + 0.25 * eo(lin(t, lc, lc + 0.15))), col = ['#ffffff', '#8fe0ff', '#ffd21a'][lv - 1];
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; const gl = ctx.createRadialGradient(CXp, CYp, 0, CXp, CYp, 260 + lv * 220); gl.addColorStop(0, col); gl.addColorStop(0.3, col + '88'); gl.addColorStop(1, 'rgba(0,0,0,0)'); ctx.globalAlpha = 0.5 + 0.15 * Math.sin(t * 30); ctx.fillStyle = gl; ctx.fillRect(-80, -80, W + 160, H + 160); ctx.restore();
    ctx.save(); ctx.shadowColor = col; ctx.shadowBlur = 24; cracks(ctx, 7, CXp, CYp, grow, col, 5 + lv * 2); ctx.restore(); cracks(ctx, 7, CXp, CYp, grow, '#ffffff', 2);
    ringBurst(ctx, CXp, CYp, t - lc, { r0: 40, r1: 700 + lv * 300, dur: 0.35, sq: 1, w: 16 });
  }
  if (open) {
    portalV2(ctx, t, CXp, CYp, 470 * eback(lin(ol, 0, 0.4), 1.5) * (1 + pk * 0.03));
    if (ol < 0.7) for (let i = 0; i < 26; i++) { const a = R(i, 21) * Math.PI * 2, d = 200 + ol * (900 + R(i, 22) * 1400), s = 30 + R(i, 23) * 70; ctx.save(); ctx.globalAlpha = 1 - ol / 0.7; ctx.translate(CXp + Math.cos(a) * d, CYp + Math.sin(a) * d * 0.8 + 600 * ol * ol); ctx.rotate(ol * 9 * (R(i, 24) - 0.5) + i); ctx.fillStyle = i % 2 ? 'rgba(200,220,255,0.85)' : 'rgba(255,255,255,0.9)'; ctx.beginPath(); ctx.moveTo(-s, -s * 0.4); ctx.lineTo(s, -s * 0.7); ctx.lineTo(s * 0.3, s); ctx.closePath(); ctx.fill(); ctx.restore(); }   // 天空的碎片
    const ships = [];   // 船從門裡一艘接一艘衝出來，往四周飛過鏡頭
    for (let i = 0; i < 18; i++) { const u = (t - (T.open + 0.25 + i * 0.105)) / 1.15; if (u <= 0 || u >= 1) continue; ships.push([u, i]); }
    ships.sort((a, b) => a[0] - b[0]);
    for (const [u, i] of ships) { const a = (i * 2.4) + R(i, 31) * 0.8, e = Math.pow(u, 2.3), d = 40 + e * 1500, x = CXp + Math.cos(a) * d * 1.25, y = CYp + Math.sin(a) * d * 0.7 + e * 200, h = 40 + e * 760;
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = `hsla(${(i * 47) % 360},100%,70%,${0.5 * (1 - u)})`; ctx.lineWidth = 6 + e * 40; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(CXp, CYp); ctx.lineTo(x, y - h * 0.4); ctx.stroke(); ctx.restore();
      ctx.save(); ctx.globalAlpha = Math.min(1, u * 5) * (1 - lin(u, 0.85, 1)); shipV2(ctx, x, y, h, t, { ph: i, flip: Math.cos(a) < 0, crew: h > 300 ? 1 : 0, rot: Math.cos(a) < 0 ? 0.08 : -0.08 }); ctx.restore(); }
    if (fu > 0) { const h = 160 + ei(fu) * 2900; shipV2(ctx, CXp - h * 0.06, CYp + h * 0.42, h, t, { crew: 2, ph: 0 }); }   // 旗艦正面衝過來
  }
  ctx.restore();
  if (!open && lv) wordV2(ctx, ['ピシッ', 'ピシピシ…!?', '来るぞ…!!'][lv - 1], 960, 170, lin(t, T.c[lv - 1], T.c[lv - 1] + 0.12), { s: 0.75 + lv * 0.12, fill: ['#ffffff', '#8fe0ff', '#ffd21a'][lv - 1], stroke: '#0a0420', rot: -0.04, beat: Math.sin(t * 24) * 0.02 * lv });
  if (open && t < T.hit) { const colr = t >= T.flag ? rainbowFill(ctx, -70, 70, t) : '#ffd21a';
    wordV2(ctx, ppl(cnt), 960, 975, 1, { pop: false, s: 0.8 + (t >= T.flag ? 0.12 : 0), fill: colr, stroke: '#0a0420', rot: -0.03, box: false });
    if (t >= T.flag) wordV2(ctx, '旗艦、突入!!', 960, 150, lin(t, T.flag, T.flag + 0.14), { s: 1.05, fill: '#ff3a4a', stroke: '#ffffff', rot: -0.04, beat: Math.sin(t * 28) * 0.03 }); }
  for (const c of T.c) if (t >= c && t < c + 0.1) flash(ctx, (1 - (t - c) / 0.1) * 0.25, '#fff');
  if (open) flash(ctx, (1 - lin(ol, 0, 0.2)) * 0.75, '#fff');
  if (t >= T.hit) { flash(ctx, lin(t, T.hit, T.hit + 0.08) * 0.95, '#fff'); cracks(ctx, 11, 960, 540, lin(t, T.hit, T.T) * 1.2, '#1a0838', 6); }
}
function vRaid4BFin(ctx, m, t) {   // 結尾：漫畫三分格
  finaleV2(ctx, m, t, { style: 'manga', tTitle: 0.62, confettiN: 220, mascot: {},
    bg: (c) => { rainbowBG2(c, t * 2.2, 960, 500); },
    front: (c, mm, tt, pk) => raidSeal(c, tt, 320, 846, lin(mm, 1.45, 1.63), pk) });
}
function vRaid4B(ctx, t) { if (!SHIP) return; runV2(ctx, t, { T: RP4.T, cutA: 0.9, exitKind: 'crt', pre: vRaid4BPre, fin: vRaid4BFin }); }

VARS.r1[1] = { name: '登船證蓋章', fn: vRaid1B, dur: 4.2 };
VARS.r2[1] = { name: '吉祥物遊行', fn: vRaid2B, dur: 5.6 };
VARS.r3[1] = { name: '擠爆滿員', fn: vRaid3B, dur: 7.4 };
VARS.r4[1] = { name: '傳送門艦隊', fn: vRaid4B, dur: 9.4 };

// ======================= V2 五語（zh-TW／en／ja／ko／zh-CN）=======================
// 用法：網址參數 ?lang=en，或執行期 setLang('ja')。語言代碼跟聲嶼的 i18n.js 一致。
// 原則：
//   1. 只翻「觀眾要看懂」的字：標題、名字與份數的句型、少數標籤。柏青哥風的日文效果字（チャンス、激アツ、ゾロ目…）和英文標籤（LOCK ON、RAID…）五個語言都保留原樣，那是風格的一部分。
//   2. 每個語言各有自己的標題字型，同一行不可以出現兩種字體（見 titleFont 與下面的字型設定）。
//   3. 語序不同，所以「名字／份數」兩行是各語言各自的句型，不是把中文拆開翻。
const LANGS = ['zh-TW', 'en', 'ja', 'ko', 'zh-CN'];
const subsEn = (n) => (Number(n) === 1 ? '1 sub' : `${n} subs`);
const L10N = {
  'zh-TW': {
    title: { sub: '感謝訂閱!', g1: '贈送訂閱!', g5: '贈訂 ×{n}!', g10: '贈訂 ×{n}!!', g25: '大量贈訂!!', g50: '大物降臨!!', g100: '神降臨!!', r1: '揪團來了!', r2: '揪團來襲!', r3: '揪團來襲!!', r4: '大揪團來襲!!' },
    sub1Gift: (name) => `${name} 送出了`, sub2Gift: (n) => `${n} 份訂閱`, sub1Sub: (name) => `${name}`, sub2Sub: '訂閱了!', sub1Raid: (name) => `${name} 帶著`, sub2Raid: (n) => `${n} 位夥伴來了`,
    nameGift: (name, n) => `${name} 送出了 ${n} 份訂閱`, nameSub: (name) => `${name} 訂閱了`, raidLine: (name, n) => `${name} 帶著 ${n} 位夥伴`,
    speechSub: (name) => `謝謝 ${name} 的訂閱！`, speechGift: (name, n) => `謝謝 ${name} 送的 ${n} 份訂閱！`,
    lblGift: '份訂閱!', lblRaid: '位夥伴來了!', lblGift0: '份訂閱', unit: '人', ppl: (n) => `${n} 人`, medal: (n) => `${n}人`,
    gift: '贈訂', victory: '大勝利!!', extra: '號外!!', ex1: '號', ex2: '外', fleet: '艦隊，全員到齊！', pass: ' ・ 登船證', notice1: '送出了 1 份訂閱', tickerR: 'RAID ★ 大艦隊來襲 ★', viewer: '觀眾' },
  'zh-CN': {
    title: { sub: '感谢订阅!', g1: '赠送订阅!', g5: '赠订 ×{n}!', g10: '赠订 ×{n}!!', g25: '大量赠订!!', g50: '大佬降临!!', g100: '神降临!!', r1: '突袭来了!', r2: '突袭驾到!', r3: '突袭驾到!!', r4: '超大突袭!!' },
    sub1Gift: (name) => `${name} 送出了`, sub2Gift: (n) => `${n} 份订阅`, sub1Sub: (name) => `${name}`, sub2Sub: '订阅了!', sub1Raid: (name) => `${name} 带着`, sub2Raid: (n) => `${n} 位伙伴来了`,
    nameGift: (name, n) => `${name} 送出了 ${n} 份订阅`, nameSub: (name) => `${name} 订阅了`, raidLine: (name, n) => `${name} 带着 ${n} 位伙伴`,
    speechSub: (name) => `谢谢 ${name} 的订阅！`, speechGift: (name, n) => `谢谢 ${name} 送的 ${n} 份订阅！`,
    lblGift: '份订阅!', lblRaid: '位伙伴来了!', lblGift0: '份订阅', unit: '人', ppl: (n) => `${n} 人`, medal: (n) => `${n}人`,
    gift: '赠订', victory: '大胜利!!', extra: '号外!!', ex1: '号', ex2: '外', fleet: '舰队，全员到齐！', pass: ' ・ 登船证', notice1: '送出了 1 份订阅', tickerR: 'RAID ★ 大舰队来袭 ★', viewer: '观众' },
  ja: {
    title: { sub: 'サブスク感謝!', g1: 'サブギフ!', g5: 'ギフト ×{n}!', g10: 'ギフト ×{n}!!', g25: '大量ギフト!!', g50: '大物降臨!!', g100: '神降臨!!', r1: 'レイド来た!', r2: 'レイド襲来!', r3: 'レイド襲来!!', r4: '大レイド襲来!!' },
    sub1Gift: (name) => `${name} さんから`, sub2Gift: (n) => `${n} 個のサブギフト`, sub1Sub: (name) => `${name} さん`, sub2Sub: 'サブスク登録!', sub1Raid: (name) => `${name} さんが`, sub2Raid: (n) => `${n} 人でレイド!`,
    nameGift: (name, n) => `${name} さんから ${n} 個のサブギフト`, nameSub: (name) => `${name} さんがサブスク登録`, raidLine: (name, n) => `${name} さんが ${n} 人とレイド`,
    speechSub: (name) => `${name} さん、サブスクありがとう！`, speechGift: (name, n) => `${name} さん、${n} 個のギフトありがとう！`,
    lblGift: 'サブギフト!', lblRaid: '人でレイド!', lblGift0: '個ギフト', unit: '人', ppl: (n) => `${n} 人`, medal: (n) => `${n}人`,
    gift: 'ギフト', victory: '大勝利!!', extra: '号外!!', ex1: '号', ex2: '外', fleet: '艦隊、全員集合！', pass: ' ・ 乗船券', notice1: '1 個のサブギフト', tickerR: 'RAID ★ 大艦隊襲来 ★', viewer: '視聴者' },
  ko: {
    title: { sub: '구독 감사!', g1: '구독 선물!', g5: '선물 ×{n}!', g10: '선물 ×{n}!!', g25: '대량 선물!!', g50: '큰손 강림!!', g100: '신 강림!!', r1: '레이드 도착!', r2: '레이드 습격!', r3: '레이드 습격!!', r4: '초대형 레이드!!' },
    sub1Gift: (name) => `${name} 님이`, sub2Gift: (n) => `구독 ${n}개 선물`, sub1Sub: (name) => `${name} 님`, sub2Sub: '구독했어요!', sub1Raid: (name) => `${name} 님이`, sub2Raid: (n) => `${n}명과 레이드!`,
    nameGift: (name, n) => `${name} 님이 구독 ${n}개 선물`, nameSub: (name) => `${name} 님이 구독`, raidLine: (name, n) => `${name} 님이 ${n}명과 함께`,
    speechSub: (name) => `${name} 님, 구독 감사합니다!`, speechGift: (name, n) => `${name} 님, 구독 ${n}개 감사합니다!`,
    lblGift: '구독 선물!', lblRaid: '명과 레이드!', lblGift0: '개 선물', unit: '명', ppl: (n) => `${n}명`, medal: (n) => `${n}명`,
    gift: '선물', victory: '대승리!!', extra: '호외!!', ex1: '호', ex2: '외', fleet: '함대, 전원 집합!', pass: ' ・ 승선권', notice1: '구독 1개 선물', tickerR: 'RAID ★ 대함대 습격 ★', viewer: '시청자' },
  en: {
    title: { sub: 'NEW SUB!', g1: 'GIFT SUB!', g5: 'GIFT ×{n}!', g10: 'GIFT ×{n}!!', g25: 'MEGA GIFT!!', g50: 'LEGENDARY!!', g100: 'GODLIKE!!', r1: 'RAID!', r2: 'RAID INCOMING!', r3: 'RAID ALERT!!', r4: 'MEGA RAID!!' },
    sub1Gift: (name) => `${name} gifted`, sub2Gift: (n) => subsEn(n), sub1Sub: (name) => `${name}`, sub2Sub: 'subscribed!', sub1Raid: (name) => `${name} is raiding`, sub2Raid: (n) => `with ${n} viewers`,
    nameGift: (name, n) => `${name} gifted ${subsEn(n)}`, nameSub: (name) => `${name} subscribed`, raidLine: (name, n) => `${name} raids with ${n}`,
    speechSub: (name) => `Thanks for the sub, ${name}!`, speechGift: (name, n) => `Thanks for ${subsEn(n)}, ${name}!`,
    lblGift: 'GIFT SUBS!', lblRaid: 'RAIDERS!', lblGift0: 'SUBS', unit: '', ppl: (n) => `×${n}`, medal: (n) => `×${n}`,
    gift: 'GIFT', victory: 'VICTORY!!', extra: 'EXTRA!!', ex1: 'EX', ex2: 'TRA', fleet: 'THE FLEET HAS ARRIVED!', pass: '', notice1: 'gifted 1 sub', tickerR: 'RAID ★ MEGA RAID ★', viewer: 'Viewer' },
};
const curLang = () => (L10N[P.lang] ? P.lang : 'zh-TW');
function LX(key, ...a) { const v = L10N[curLang()][key] ?? L10N['zh-TW'][key]; return typeof v === 'function' ? v(...a) : v; }
const ppl = (n) => LX('ppl', n);
const isLatinTitle = () => !/[぀-ヿ㐀-鿿가-힯]/.test(CFG.title);   // 英文標題：直書構圖改成整行轉 90 度

// ---------- 句型（覆寫原本寫死中文的版本） ----------
function nameLine() {
  if (window.alertCaption) return window.alertCaption;
  if (window.alertEvent === 'follow') return P.name;
  return CFG.n ? LX('nameGift', P.name, CFG.n) : LX('nameSub', P.name);
}
const raidLineL = () => LX('raidLine', P.name, CFG.n);
const _setTierL = window.setTier;
window.setTier = function (id, v) {
  if (!P.name || P.name === '觀眾') P.name = LX('viewer');
  const d = _setTierL(id, v), raid = !!(window.RAID && RAID[id]), tt = L10N[curLang()].title[id] ?? L10N['zh-TW'].title[id];
  if (tt) CFG.title = tt.replace('{n}', CFG.n);
  if (raid) { CFG.sub1 = LX('sub1Raid', P.name); CFG.sub2 = LX('sub2Raid', CFG.n); CFG.medalText = LX('medal', CFG.n); CFG.ticker = LX('tickerR'); }
  else if (CFG.n) { CFG.sub1 = LX('sub1Gift', P.name); CFG.sub2 = LX('sub2Gift', CFG.n); CFG.medalText = null; }
  else { CFG.sub1 = LX('sub1Sub', P.name); CFG.sub2 = LX('sub2Sub'); }
  if (id === 'g100') CFG.ticker = `PREMIUM ★ ${CFG.title.replace(/!+$/, '')} ★`;
  return d;
};
window.setLang = function (l) { P.lang = LANGS.includes(l) ? l : 'zh-TW'; for (const k of Object.keys(_tw)) delete _tw[k]; setTier(CFG.id, CFG.v); fontsForName(); };
window.LANGS = LANGS;

// ---------- 字型 ----------
// 標題字型：日文、英文用 Dela Gothic One；繁中遇到 Dela 沒有的字整行換 Noto Sans TC；韓文用 Black Han Sans；簡中用 Noto Sans SC。
function titleFont(txt) {
  const l = curLang();
  if (l === 'ko') return "200px 'Black Han Sans', 'Noto Sans KR'";
  if (l === 'zh-CN') return "900 200px 'Noto Sans SC'";
  if (l === 'zh-TW' && DELA_MISSING.test(txt)) return "900 200px 'Noto Sans TC'";
  return "200px 'Dela Gothic One', 'Noto Sans TC'";
}
function titleW(txt) { const k = curLang() + '|' + txt; if (_tw[k]) return _tw[k]; g.save(); g.font = titleFont(txt); const w = g.measureText(txt).width; g.restore(); return (_tw[k] = w); }
// 內文字型：程式裡到處寫死 'Noto Sans TC'／'Dela Gothic One'，這裡在「設定字型」的時候統一改寫，不用每個地方都改：
//   ・韓文、簡中：把 Dela Gothic One 換成該語言的標題字型（Dela 是日文字型，沒有韓文、簡體字也不全）
//   ・所有語言：Noto Sans TC 後面補上日、韓、簡的 Noto 當備用，觀眾名字是哪一國文字都有粗體可用
// Last of all a generic family (sans-serif): glyphs in a custom title or a viewer name that no bundled subset has (emoji
// included) fall back to an ordinary font instead of a missing-glyph box.
const _fontStack = new Map();
function canvasFontStack(v) {
  const cache = _fontStack;
  const l = curLang(), key = l + '|' + v; let out = cache.get(key); if (out) return out;
  out = v;
  if (l === 'ko') out = out.replace(/'Dela Gothic One'/, "'Black Han Sans', 'Noto Sans KR'").replace(/'LXGW WenKai TC'/, "'Gaegu', 'LXGW WenKai TC'");
  else if (l === 'zh-CN') out = out.replace(/^(?:(?:\d{3}|bold)\s+)?(\d+(?:\.\d+)?px)\s+'Dela Gothic One'/, "900 $1 'Noto Sans SC'");
  const first = { ja: "'Noto Sans JP', 'Noto Sans TC'", ko: "'Noto Sans KR', 'Noto Sans TC'", 'zh-CN': "'Noto Sans SC', 'Noto Sans TC'" }[l] || "'Noto Sans TC'";
  if (/'Noto Sans TC'/.test(out)) out = out.replace(/'Noto Sans TC'/, first) + ", 'Noto Sans JP', 'Noto Sans KR', 'Noto Sans SC'";
  else out += ", 'Noto Sans TC', 'Noto Sans JP', 'Noto Sans KR', 'Noto Sans SC'";
  if (!/(?:^|,)\s*sans-serif\s*$/.test(out)) out += ', sans-serif';
  if (cache.size > 600) cache.clear(); cache.set(key, out); return out;
}
(function patchCanvasFont() {
  const d = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, 'font'); if (!d || d.__v2) return;
  const rewrite = canvasFontStack;
  Object.defineProperty(CanvasRenderingContext2D.prototype, 'font', { configurable: true, get() { return d.get.call(this); }, set(v) { d.set.call(this, typeof v === 'string' ? rewrite(v) : v); } });
})();
const FONT_FAMS = ["150px 'Dela Gothic One'", "900 150px 'Noto Sans TC'", "900 150px 'Noto Sans JP'", "900 150px 'Noto Sans KR'", "900 150px 'Noto Sans SC'", "150px 'Black Han Sans'", "700 40px 'LXGW WenKai TC'", "700 40px 'Gaegu'"];
function fontsForName() { for (const f of FONT_FAMS) { try { document.fonts.load(f, P.name); } catch (e) {} } }   // 名字可能是任何語言：先叫瀏覽器把需要的字型分片抓回來
const _lvaL = window.loadVarAssets;
window.loadVarAssets = async function () {
  if (_lvaL) await _lvaL();
  const s = (window.__V2_TEXT || '') + P.name + 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789×!?★…';
  for (const f of FONT_FAMS) { try { await document.fonts.load(f, s); } catch (e) {} }
};
const _setNameL = window.setName;
window.setName = (n) => { _setNameL(n); fontsForName(); };

// ======================= 即時播放的效能 =======================
// 這些演出原本是離線逐格算成影片的，沒有即時播放的負擔。做進程式後要在 OBS 裡照實際時間播，
// 量到的瓶頸集中在「每一格都重畫粗描邊的大字」：200px 的中文字用 56px 線寬描 16 層立體厚度，
// 顯示卡每格都要重新鋪一次，會把結尾段拖到每秒 20 格以下。
// 做法：不會動的描邊疊層（立體厚度、深色外框＋光暈、金邊、白邊）先畫成一張圖，之後每格只貼圖；
// 會隨時間變化的字面（漸層、上半高光、掃光）照舊每格畫。量測工具在 tools/alert-show/。
const _titleLayers = new Map();
try { document.fonts.addEventListener('loadingdone', () => _titleLayers.clear()); } catch (e) { /* 沒有 Font Loading API：字型都在開場前載好 */ }
function titleLayer(depth, col) {
  const txt = CFG.title, font = titleFont(txt), pal = PAL[CFG.pal] || PAL.gold;
  const key = [txt, font, depth, depth ? col[0] : '', depth ? col[1] : '', pal.glow].join('|');
  const hit = _titleLayers.get(key); if (hit) return hit;
  if (_titleLayers.size > 8) _titleLayers.clear();
  const K = 1.25, w = titleW(txt) + 330, h = 560, ox = w / 2 - 12, oy = h / 2 - 18;   /* 立體厚度往右下長，原點稍微偏左上 */
  const cvs = mk(Math.ceil(w * K), Math.ceil(h * K)), x = cvs.getContext('2d');
  x.scale(K, K); x.translate(ox, oy);
  x.font = font; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
  for (let i = depth; i >= 1; i--) { x.strokeStyle = col[i % 2]; x.lineWidth = 56; x.strokeText(txt, i * 1.4, i * 2.2); }
  x.shadowColor = pal.glow; x.shadowBlur = 40 * K; x.strokeStyle = '#1a0838'; x.lineWidth = 56; x.strokeText(txt, 0, 0); x.shadowBlur = 0;
  const gold = x.createLinearGradient(0, -110, 0, 110); gold.addColorStop(0, '#fff6c0'); gold.addColorStop(0.45, '#ffb21a'); gold.addColorStop(0.55, '#c76a00'); gold.addColorStop(1, '#ffe27a');
  x.strokeStyle = gold; x.lineWidth = 34; x.strokeText(txt, 0, 0); x.strokeStyle = '#fff'; x.lineWidth = 10; x.strokeText(txt, 0, 0);
  const layer = { cvs, ox, oy, K };
  _titleLayers.set(key, layer); return layer;
}
function titleLayerDraw(ctx, x, y, s, rot, depth, col) {
  const L = titleLayer(depth, col);
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s / L.K, s / L.K); ctx.drawImage(L.cvs, -L.ox * L.K, -L.oy * L.K); ctx.restore();
}
function titleFace(ctx, t, x, y, s, rot) {   // 字面：漸層、上半高光、掃光（每格都會變，不能快取）
  const txt = CFG.title, pal = PAL[CFG.pal];
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s);
  ctx.font = titleFont(txt); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  ctx.fillStyle = palFill(ctx, -95, 95, t, pal); ctx.fillText(txt, 0, 0);
  ctx.save(); ctx.beginPath(); ctx.rect(-2000, -120, 4000, 95); ctx.clip(); ctx.globalAlpha = 0.35; ctx.fillStyle = '#fff'; ctx.fillText(txt, 0, 0); ctx.restore();
  const sw = ((t - 4.0) * 0.9) % 1.6; if (sw > 0 && sw < 1) { ctx.save(); ctx.globalCompositeOperation = 'source-atop'; const gx = -900 + sw * 1800, gr = ctx.createLinearGradient(gx - 120, 0, gx + 120, 0); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.85)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = gr; ctx.fillText(txt, 0, 0); ctx.restore(); }
  ctx.restore();
}
function titleText(ctx, t, x, y, s, rot) {   // 覆寫：外框用快取的圖
  s *= titleFit(x);
  titleLayerDraw(ctx, x, y, s, rot, 0, null); titleFace(ctx, t, x, y, s, rot);
}
function title3D(ctx, t, x, y, s, rot, depth, col) {   // 覆寫：立體厚度＋外框是一張圖
  s *= titleFit(x);
  titleLayerDraw(ctx, x, y, s, rot, depth, col); titleFace(ctx, t, x, y, s, rot);
}

// 直書大字、演出中的大字、巨大數字也是同樣的畫法（粗描邊疊出立體厚度），一樣先畫成圖。
const _strokeLayers = new Map(), _strokeSeen = new Map();
try { document.fonts.addEventListener('loadingdone', () => { _strokeLayers.clear(); _strokeSeen.clear(); }); } catch (e) { /* 同上 */ }
function strokeLayer(key, w, h, K, paint) {   // paint(x)：原點在圖的中心偏左上（立體厚度往右下長）
  const hit = _strokeLayers.get(key); if (hit) return hit;
  // 文字每格都在變（數字往上數的那一小段）就不值得快取：同一個內容出現第二次才建圖。
  if (!_strokeSeen.has(key)) { if (_strokeSeen.size > 200) _strokeSeen.clear(); _strokeSeen.set(key, 1); return null; }
  if (_strokeLayers.size > 24) _strokeLayers.clear();
  const ox = w / 2 - 12, oy = h / 2 - 18, cvs = mk(Math.ceil(w * K), Math.ceil(h * K)), x = cvs.getContext('2d');
  x.scale(K, K); x.translate(ox, oy); x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
  paint(x);
  const layer = { cvs, ox, oy, K }; _strokeLayers.set(key, layer); return layer;
}
function strokeLayerDraw(ctx, L) { ctx.save(); ctx.scale(1 / L.K, 1 / L.K); ctx.drawImage(L.cvs, -L.ox * L.K, -L.oy * L.K); ctx.restore(); }

function vGlyph(ctx, t, ch, x, y, s, rot, depth) {   // 覆寫：直書用的單字
  const pal = PAL[CFG.pal] || PAL.gold, ext = EXT[CFG.pal] || EXT.gold, font = titleFont(CFG.title);
  const strokes = (c) => {
    c.font = font;
    for (let i = depth; i >= 1; i--) { c.strokeStyle = ext[i % 2]; c.lineWidth = 56; c.strokeText(ch, i * 1.4, i * 2.2); }
    c.shadowColor = pal.glow; c.shadowBlur = 40 * (c === ctx ? 1 : 1.1); c.strokeStyle = '#1a0838'; c.lineWidth = 56; c.strokeText(ch, 0, 0); c.shadowBlur = 0;
    const gold = c.createLinearGradient(0, -110, 0, 110); gold.addColorStop(0, '#fff6c0'); gold.addColorStop(0.45, '#ffb21a'); gold.addColorStop(0.55, '#c76a00'); gold.addColorStop(1, '#ffe27a');
    c.strokeStyle = gold; c.lineWidth = 34; c.strokeText(ch, 0, 0); c.strokeStyle = '#fff'; c.lineWidth = 10; c.strokeText(ch, 0, 0);
  };
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s);
  ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  const L = strokeLayer(['vg', ch, font, depth, ext[0], ext[1], pal.glow].join('|'), ctx.measureText(ch).width + 330, 560, 1.1, strokes);
  if (L) strokeLayerDraw(ctx, L); else strokes(ctx);
  ctx.font = font; ctx.fillStyle = palFill(ctx, -95, 95, t, pal); ctx.fillText(ch, 0, 0);
  ctx.save(); ctx.beginPath(); ctx.rect(-300, -120, 600, 95); ctx.clip(); ctx.globalAlpha = 0.35; ctx.fillStyle = '#fff'; ctx.fillText(ch, 0, 0); ctx.restore();
  ctx.restore();
}

function wordV2(ctx, txt, x, y, k, o = {}) {   // 覆寫：演出中的大字與巨大數字
  if (k <= 0) return; const s = (o.s ?? 1) * (o.pop === false ? 1 : slamK(k, o.big ?? 2.2, 1.6)) * (1 + (o.beat ?? 0));
  const font = o.font || (curLang() === 'zh-TW' && DELA_MISSING.test(txt) ? "900 150px 'Noto Sans TC'" : "150px 'Dela Gothic One', 'Noto Sans TC'"), depth = o.depth ?? 8, stroke = o.stroke || '#1a0838';
  ctx.save(); ctx.globalAlpha *= o.a ?? 1; ctx.translate(x, y); ctx.rotate(o.rot ?? -0.05); ctx.scale(s, s);
  ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  const tw = ctx.measureText(txt).width; let fit = 1;
  if (o.maxW) { fit = Math.min(1, o.maxW / ((tw + 50) * (o.s ?? 1))); ctx.scale(fit, fit); }   /* 翻譯後變長就縮到放得下 */
  const strokes = (c) => {
    c.font = font;
    for (let i = depth; i >= 1; i--) { c.strokeStyle = stroke; c.lineWidth = 40; c.strokeText(txt, i * 1.3, i * 2); }
    c.strokeStyle = stroke; c.lineWidth = 40; c.strokeText(txt, 0, 0); c.strokeStyle = '#fff'; c.lineWidth = 12; c.strokeText(txt, 0, 0);
  };
  const K = Math.min(3, Math.max(1, (o.s ?? 1) * fit)) * 1.1;   /* 依停下來時的大小決定解析度，放大的數字才不會糊 */
  const L = tw * K < 3600 ? strokeLayer(['w', txt, font, depth, stroke, K.toFixed(2)].join('|'), tw + 190, 380, K, strokes) : null;
  if (L) strokeLayerDraw(ctx, L); else strokes(ctx);
  ctx.font = font; ctx.fillStyle = o.fill || '#ffe14a'; ctx.fillText(txt, 0, 0);
  ctx.save(); ctx.beginPath(); ctx.rect(-2000, -95, 4000, 80); ctx.clip(); ctx.globalAlpha *= 0.3; ctx.fillStyle = '#fff'; ctx.fillText(txt, 0, 0); ctx.restore();
  if (k >= 1 && o.box !== false) { const w = tw + 50; dbgBox(ctx, 'text', 'word:' + txt, -w / 2, -95, w / 2, 95); }
  ctx.restore();
}

// 彩虹放射背景：原本 36 道光芒每一道各自套一次 blur(18px)，等於每格整張畫面模糊 36 次。
// 改成光芒先畫在一張圖上，整張只模糊一次再疊上去（光芒之間有空隙，合併後再模糊，看起來一樣）。
let _raysCanvas = null;
function rainbowBG2(ctx, t, cx = 560, cy = 470) {
  const bg = ctx.createRadialGradient(cx, cy, 0, cx, cy, 1700);
  bg.addColorStop(0, '#fffbe0'); bg.addColorStop(0.12, '#ffe14a'); bg.addColorStop(0.35, '#ff5aa5'); bg.addColorStop(0.62, '#7a3cff'); bg.addColorStop(1, '#10073a');
  ctx.fillStyle = bg; ctx.fillRect(-80, -80, W + 160, H + 160);
  const cw = ctx.canvas.width, ch = ctx.canvas.height;
  if (!_raysCanvas || _raysCanvas.width !== cw || _raysCanvas.height !== ch) _raysCanvas = mk(cw, ch);
  const x = _raysCanvas.getContext('2d');
  x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, cw, ch); x.setTransform(ctx.getTransform());
  const n = 36, rot = t * 0.35;
  for (let i = 0; i < n; i++) { x.fillStyle = `hsla(${(i * 360 / n + t * 120) % 360},100%,62%,${i % 2 ? 0.75 : 0.3})`; const a0 = rot + i / n * Math.PI * 2, a1 = a0 + Math.PI / n;
    x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(a0) * 3200, cy + Math.sin(a0) * 3200); x.lineTo(cx + Math.cos(a1) * 3200, cy + Math.sin(a1) * 3200); x.fill(); }
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'overlay'; ctx.filter = 'blur(18px)'; ctx.drawImage(_raysCanvas, 0, 0); ctx.restore();
  speedLines(ctx, cx, cy, 90, 520, 'rgba(255,255,255,0.55)', Math.floor(t * 30), 0, 0.7);
}

// 觀眾的螢光棒：原本每一根都套一次 blur(4px)（一排三十幾根），改成每種顏色先畫好一張模糊過的小圖再貼。
const _stickSprites = new Map();
function stickSprite(hue, sc) {
  const key = hue + '|' + sc.toFixed(3);
  const hit = _stickSprites.get(key); if (hit) return hit;
  const pad = 12, sw = 16 * sc, sh = 150 * sc, c = mk(Math.ceil(sw) + pad * 2, Math.ceil(sh) + pad * 2), x = c.getContext('2d');
  x.filter = 'blur(4px)'; x.fillStyle = `hsl(${hue},100%,65%)`; x.fillRect(pad, pad, sw, sh);
  const sprite = { c, pad }; _stickSprites.set(key, sprite); return sprite;
}
function crowdV2(ctx, t, y0, sc = 1, rows = 1) {   // 覆寫：觀眾剪影＋螢光棒（畫法同原版，螢光棒改貼圖）
  for (let rw = rows - 1; rw >= 0; rw--) { const n = Math.round(30 / sc) + rw * 3;
    for (let i = 0; i < n; i++) { const x = (i + 0.5 + (rw % 2) * 0.5) * W / n + (R(i, 1 + rw) - 0.5) * 30, y = y0 - rw * 90 * sc + R(i, 2 + rw) * 50 * sc, hr = (42 + R(i, 3) * 10) * sc, wave = Math.sin(t * 7 + i * 0.6 + rw) * 0.5, hue = [330, 200, 50, 280][Math.floor(t * 1.5 + i + rw) % 4];
      const sp = stickSprite(hue, sc);
      ctx.save(); ctx.translate(x + 44 * sc, y + 10 * sc); ctx.rotate(wave); ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(sp.c, -8 * sc - sp.pad, -150 * sc - sp.pad); ctx.restore();
      ctx.fillStyle = rw ? '#150826' : '#0a0414'; ctx.beginPath(); ctx.arc(x, y + hr, hr, 0, 7); ctx.fill(); ctx.fillRect(x - hr * 1.3, y + hr * 1.6, hr * 2.6, 400); } }
}

// 巨大化的近景大樓：四塊看板各畫一次彩虹背景。改成每格只在一張小圖上畫一次，四塊看板共用。
let _boardTex = null, _boardTexT = -1;
function boardTexture(t) {
  const BW = 200, BH = 88, M = 40;
  if (!_boardTex) _boardTex = mk(BW + M * 2, BH + M * 2);
  if (_boardTexT !== t) {
    const x = _boardTex.getContext('2d');
    x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, _boardTex.width, _boardTex.height);
    x.translate(M, M);
    rainbowBG2(x, t * 2.2, BW / 2, 44);
    smallTitle(x, t, '×' + CFG.n, BW / 2, 46, 46, PAL.gold, 'center');
    _boardTexT = t;
  }
  return { c: _boardTex, BW, M };
}
function cityNear(ctx, t, lit) {   // 覆寫：看板另外畫（共用同一張），其餘跟原版一樣
  const o = { seed: 7, n: 16, lit, line: '#0a0620', cols: ['#1e1846', '#241c50', '#1a1440', '#2a2058'], win: ['#ffe28a', '#ffb0e0', '#1a1240'],
    prof: (xc, i) => { const d = Math.min(1, Math.abs(xc - 960) / 760); return 120 + 40 * R(i, 9) + (300 + 240 * R(i, 10)) * Math.pow(d, 1.5); } };
  skylineV2(ctx, t, o);
  if (lit <= 0.5) return;
  const bw = (W + 200) / o.n;
  let tex = null;
  for (const i of [1, 3, 12, 14]) {
    const w = bw * (0.82 + R(i, o.seed + 1) * 0.3), x = -100 + i * bw + R(i, o.seed + 2) * 20, h = o.prof(x + w / 2, i), y = 1080 - h;
    if (h <= 260) continue;
    if (!tex) tex = boardTexture(t);
    ctx.fillStyle = '#05030c'; ctx.fillRect(x + 8, y + 30, w - 16, 96);
    ctx.save(); ctx.beginPath(); ctx.rect(x + 12, y + 34, w - 24, 88); ctx.clip();
    ctx.drawImage(tex.c, x + w / 2 - tex.BW / 2 - tex.M, y + 34 - tex.M);
    ctx.restore();
  }
}

// ======================= 斗內演出：共用層（2026-11-25） =======================
// 斗內跟訂閱不同的地方：多了「金額」和「留言」，名字可能是匿名。三種主題（演唱會／夜市／柏青哥）共用這一層：
//   ・等級 d1～d4，第幾種＝第幾個主題：0 演唱會、1 夜市、2 柏青哥。
//   ・外層用 setDonation({ name, anonymous, amountText, message }) 帶資料；金額字串由伺服器排好（NT$1,000、US$40、¥500）。
//   ・留言最多 140 字，只能用 canvas 畫字（不當 HTML）；layoutMsg() 會量字自動換行、縮字，放不下才截斷加「…」。
const DON_TIERS = {   // 秒數以各演出的 VARS 登記為準，這裡只是預設
  d1: { label: '斗內 d1', kind: 'card', dur: 5, pal: 'sky', title: '', n: 0, power: 0.4 },
  d2: { label: '斗內 d2', kind: 'card', dur: 6.5, pal: 'blue', title: '', n: 0, power: 0.6 },
  d3: { label: '斗內 d3', kind: 'card', dur: 8, pal: 'red', title: '', n: 0, power: 0.8 },
  d4: { label: '斗內 d4', kind: 'card', dur: 13, pal: 'rainbow', title: '', n: 0, power: 1.15, hi: true },
};
for (const [id, d] of Object.entries(DON_TIERS)) TIERS[id] = Object.assign({ coins: 120 }, d);
VARS.d1 = []; VARS.d2 = []; VARS.d3 = []; VARS.d4 = [];
window.DON_TIERS = DON_TIERS;
// Donation themes kept in the engine but hidden for now: catalog.json leaves them out, so the server never picks them and the
// panel never lists them (the code and art stay; setTier still plays them for testing). To bring them back, empty this array.
const DON_HELD_THEMES = [0, 1, 2, 3, 4, 5, 6, 7];
window.DON_HELD_THEMES = DON_HELD_THEMES;
const DON_PAL = { d1: ['sky', 'gold', 'blue'], d2: ['blue', 'gold', 'green'], d3: ['red', 'gold', 'red'], d4: ['rainbow', 'gold', 'premium', 'red', 'sky', 'red', 'premium', 'gold', 'red', 'green', 'sky'] };   // 標題配色：每個主題不同（演唱會彩虹／夜市金色／柏青哥頂級）
const isDon = () => !!DON_TIERS[CFG.id];

// ---------- 五語：只放斗內用到的字 ----------
const DON_L10N = {
  'zh-TW': { anon: '匿名', sub1Don: (n) => `${n} 斗內了`, from: (n) => `來自 ${n}`, thanks: '謝謝你的斗內！', mkPrize: '頭獎',
    donTitle: { d1: ['應援收到!', '參加獎!', '斗內感謝!'], d2: ['全場應援!', '四獎!', '熱斗內!'], d3: ['大螢幕感謝!!', '三獎!!', '激熱!!'], d4: ['全場起立!!', '夜市大獎!!', '激熱斗內!!', '緊急快報!!', '謝謝你!!', '必殺斗內!!', '花火斗內!!', '傳說寶箱!!', '雪夜大禮!!', '點燈!!', '水晶球驚喜!!'] },
    nwShow: '斗內快報', nwFlash: '速報', nwMsg: '觀眾留言', nwExtra: '號外', nwIndex: '斗內指數', cyStamp: '感謝',
    mgSfx1: '轟轟轟', mgSfx2: '斬！', mgSfx3: '轟！！', mgAtk: (n) => `${n} 的必殺斗內！`, mgCrit: '會心一擊！',
    pxFound: (n) => `${n} 發現了傳說寶箱！`, pxGot: (n, a) => `${n} 獲得了 ${a}！`, pxRare: '傳說', pxItem: '物品說明' },
  'zh-CN': { anon: '匿名', sub1Don: (n) => `${n} 打赏了`, from: (n) => `来自 ${n}`, thanks: '谢谢你的打赏！',  mkPrize: '头奖',
    donTitle: { d1: ['应援收到!', '参加奖!', '打赏感谢!'], d2: ['全场应援!', '四奖!', '热打赏!'], d3: ['大屏幕感谢!!', '三奖!!', '激热!!'], d4: ['全场起立!!', '夜市大奖!!', '激热打赏!!', '紧急快报!!', '谢谢你!!', '必杀打赏!!', '花火打赏!!', '传说宝箱!!', '雪夜大奖!!', '星光!!', '水晶球之光!!'] },
    nwShow: '打赏快报', nwFlash: '速报', nwMsg: '观众留言', nwExtra: '号外', nwIndex: '打赏指数', cyStamp: '感谢',
    mgSfx1: '轰轰轰', mgSfx2: '斩！', mgSfx3: '轰！！', mgAtk: (n) => `${n} 的必杀打赏！`, mgCrit: '会心一击！',
    pxFound: (n) => `${n} 发现了传说宝箱！`, pxGot: (n, a) => `${n} 获得了 ${a}！`, pxRare: '传说', pxItem: '物品说明' },
  ja: { anon: '匿名さん', sub1Don: (n) => `${n} さんから`, from: (n) => `${n} さんより`, thanks: '投げ銭ありがとう！', mkPrize: '一等賞',
    donTitle: { d1: ['応援ありがとう!', '参加賞!', '投げ銭感謝!'], d2: ['みんなで応援!', '四等賞!', 'アツい投げ銭!'], d3: ['大型ビジョン感謝!!', '三等賞!!', '激アツ!!'], d4: ['総立ち!!', '屋台大当たり!!', '激アツ投げ銭!!', '緊急速報!!', 'ありがとう!!', '必殺投げ銭!!', '打ち上げ花火!!', '伝説の宝箱!!', '雪の贈り物!!', 'ツリーに光を!!', '雪の世界!!'] },
    nwShow: '投げ銭ニュース', nwFlash: '速報', nwMsg: '視聴者コメント', nwExtra: '号外', nwIndex: '投げ銭指数', cyStamp: '感謝',
    mgSfx1: 'ゴゴゴ', mgSfx2: 'ズバッ！', mgSfx3: 'ドォン！！', mgAtk: (n) => `${n} の必殺投げ銭！`, mgCrit: 'クリティカル！',
    pxFound: (n) => `${n} は 伝説の宝箱を 見つけた！`, pxGot: (n, a) => `${n} は ${a} を 手に入れた！`, pxRare: 'レジェンド', pxItem: 'アイテム説明' },
  ko: { anon: '익명', sub1Don: (n) => `${n} 님의 후원`, from: (n) => `${n} 님으로부터`, thanks: '후원 감사합니다!', mkPrize: '1등',
    donTitle: { d1: ['응원 고마워!', '참가상!', '후원 감사!'], d2: ['다 함께 응원!', '4등!', '뜨거운 후원!'], d3: ['전광판 감사!!', '3등!!', '대박!!'], d4: ['기립박수!!', '야시장 대박!!', '잭팟 후원!!', '긴급 속보!!', '고마워!!', '필살 후원!!', '불꽃 후원!!', '전설의 보물상자!!', '크리스마스 선물!!', '등불이 가득!!', '선물이 가득!!'] },
    nwShow: '후원 뉴스', nwFlash: '속보', nwMsg: '시청자 메시지', nwExtra: '호외', nwIndex: '후원 지수', cyStamp: '감사',
    mgSfx1: '쿠구구', mgSfx2: '촤악!', mgSfx3: '쾅!!', mgAtk: (n) => `${n} 님의 필살 후원!`, mgCrit: '크리티컬!',
    pxFound: (n) => `${n} 님이 전설의 보물상자를 발견했다!`, pxGot: (n, a) => `${n} 님이 ${a} 을(를) 획득했다!`, pxRare: '전설', pxItem: '아이템 설명' },
  en: { anon: 'Anonymous', sub1Don: (n) => `${n} tipped`, from: (n) => `from ${n}`, thanks: 'THANK YOU!', mkPrize: '1ST PRIZE',
    donTitle: { d1: ['THANKS FOR THE CHEER!', 'NICE TRY!', 'THANKS FOR THE TIP!'], d2: ['EVERYONE CHEER!', '4TH PRIZE!', 'HOT TIP!'], d3: ['ON THE BIG SCREEN!!', '3RD PRIZE!!', 'BIG HIT!!'], d4: ['STANDING OVATION!!', 'GRAND PRIZE!!', 'JACKPOT TIP!!', 'BREAKING NEWS!!', 'THANK YOU!!', 'FINISHING BLOW!!', 'FIREWORKS!!', 'LEGENDARY LOOT!!', 'CHRISTMAS DELIVERY!!', 'LIGHT THE TREE!!', 'SNOW GLOBE MAGIC!!'] },
    nwShow: 'TIP NEWS', nwFlash: 'BREAKING', nwMsg: 'VIEWER MESSAGE', nwExtra: 'EXTRA', nwIndex: 'TIP INDEX', cyStamp: 'THANKS',
    mgSfx1: 'RUMBLE', mgSfx2: 'SLASH!', mgSfx3: 'BOOM!!', mgAtk: (n) => `${n}'s FINISHING TIP!`, mgCrit: 'CRITICAL!',
    pxFound: (n) => `${n} found a legendary chest!`, pxGot: (n, a) => `${n} obtained ${a}!`, pxRare: 'LEGENDARY', pxItem: 'ITEM INFO' },
};
for (const l of Object.keys(DON_L10N)) Object.assign(L10N[l], DON_L10N[l]);

// ---------- 資料 ----------
const DON_DEMO_MSG = '第一次斗內！每次聽你唱歌，一整天的疲勞都不見了。今天的歌回也超讚，繼續加油喔～';
function cleanMsg(s) {   // 伺服器已經清過；這裡再保險一次：去控制字元、換行變空白、最多 140 字
  const out = Array.from(String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim());
  return out.slice(0, 140).join('');
}
if (P.amountText === undefined) P.amountText = 'NT$5,000';
P.msg = P.msg === undefined ? DON_DEMO_MSG : cleanMsg(P.msg);
function donorName() {
  const raw = String(P.dName ?? P.name ?? '').trim(), anon = P.dAnon === true || P.dAnon === '1';
  return anon || !raw ? LX('anon') : raw;
}
const FONT_DON = [];   // 留言用的字型（Noto 900）已經在 FONT_FAMS 裡
function fontsForDon() { for (const f of FONT_FAMS.concat(FONT_DON)) { try { document.fonts.load(f, P.name + P.msg + P.amountText); } catch (e) {} } }
// Hold the last scene: the donation settings can keep the final scene (name, amount, message on screen) up for 0-20 more seconds.
// Only themes registered with hold: true get longer: the snapped hold is added to CFG.dur and DUR, and runV2's exit follows CFG.dur.
// Ambient motion (snow, stars, the character's idle moves) keeps using the real t; one-off cues before the exit use donEndT(t).
function cleanHold(v) {
  const n = typeof v === 'number' || (typeof v === 'string' && v.trim() !== '') ? Number(v) : 0;
  return Number.isNaN(n) ? 0 : Math.min(20, Math.max(0, n));
}
// The hold snaps to whole phrases of the theme's music (holdAudio.unit beats), so the music returns to the ending on a
// phrase line: round to the nearest phrase, at least one, never past 20 s. catalog.json carries the phrase as holdStep and the
// server snaps the same way (server/services/overlay-show.js snapHoldSec), so its timer matches the stage.
function donHoldStep(V) {
  const a = V && V.holdAudio, s = a ? Math.round(Number(a.beat) * Number(a.unit) * 1000) / 1000 : 0;
  return s > 0 ? s : 0;
}
function donSnapHold(sec, step) {
  if (!(sec > 0)) return 0;
  if (!(step > 0)) return sec;
  const n = Math.min(Math.floor(20 / step + 1e-9), Math.max(1, Math.round(sec / step)));
  return Math.round(n * step * 1000) / 1000;
}
P.holdSec = 0;
function donEndT(t, at = 12.45) { const h = CFG.holdSec || 0; return t <= at ? t : Math.max(at, t - h); }   // stays at `at` during the hold, then carries on
window.setDonation = function (o = {}) {
  P.dName = String(o.name ?? ''); P.dAnon = !!o.anonymous; P.amountText = String(o.amountText ?? '').slice(0, 24); P.msg = cleanMsg(o.message);
  P.holdSec = cleanHold(o.holdSec);
  setTier(CFG.id, CFG.v); fontsForDon();
};
const _setTierDon = window.setTier;
window.setTier = function (id, v) {
  const don = !!DON_TIERS[id];
  if (don) P.name = donorName();
  const d = _setTierDon(id, v);
  if (don) {
    const list = (L10N[curLang()].donTitle || {})[id] || L10N['zh-TW'].donTitle[id] || [];
    CFG.title = list[CFG.v] || list[0] || ''; CFG.n = 0; CFG.pal = (DON_PAL[id] || [])[CFG.v] || CFG.pal;
    CFG.sub1 = LX('sub1Don', P.name); CFG.sub2 = P.amountText; CFG.medalText = P.amountText; CFG.ticker = `JACKPOT ★ ${CFG.title.replace(/!+$/, '')} ★ ${P.amountText} ★`;
    const V = (VARS[id] || [])[CFG.v];
    CFG.holdSec = V && V.hold ? donSnapHold(P.holdSec || 0, donHoldStep(V)) : 0;
    if (CFG.holdSec) { CFG.dur += CFG.holdSec; window.DUR = CFG.dur; return window.DUR; }
  }
  return d;
};

// ---------- 留言排版：量字換行，放不下就縮字，縮到最小還放不下才截斷 ----------
const CJK_RE = /[\u2E80-\u9FFF\uAC00-\uD7AF\u3040-\u30FF\uF900-\uFAFF\uFF00-\uFFEF]/;
const CLOSE_RE = /^[，。、！？：；」』）】〉》,.!?:;)\]}…～ー]/;   // 不放在行首的標點：掛在上一行尾巴
const TOK_RE = /[\u2E80-\u9FFF\uAC00-\uD7AF\u3040-\u30FF\uF900-\uFAFF\uFF00-\uFFEF]|[^\s\u2E80-\u9FFF\uAC00-\uD7AF\u3040-\u30FF\uF900-\uFAFF\uFF00-\uFFEF]+|\s+/gu;
function wrapLines(ctx, text, maxW) {
  const toks = text.match(TOK_RE) || [], lines = []; let cur = '';
  const fits = (s) => ctx.measureText(s.trimEnd()).width <= maxW;
  const pushLong = (tok) => {   // 一個字串就比一行寬（長網址、一長串英文）：拆成單字元
    for (const ch of Array.from(tok)) { if (fits(cur + ch)) cur += ch; else { if (cur.trim()) lines.push(cur.trimEnd()); cur = ch; } }
  };
  for (const tok of toks) {
    if (/^\s+$/.test(tok)) { if (cur) cur += ' '; continue; }
    if (fits(cur + tok)) { cur += tok; continue; }
    if (CLOSE_RE.test(tok) && Array.from(tok).length <= 2 && cur.trim()) { cur += tok; continue; }   // 標點不換到下一行開頭
    if (!cur.trim()) { cur = ''; pushLong(tok); continue; }
    lines.push(cur.trimEnd()); cur = '';
    if (fits(tok)) cur = tok; else pushLong(tok);
  }
  if (cur.trim()) lines.push(cur.trimEnd());
  return lines;
}
const _msgLay = new Map();
// 回傳 { size, lines, lh }：o.max／o.min 字級、o.gap 行距倍數、o.weight、o.fam
function layoutMsg(text, maxW, maxH, o = {}) {
  const fam = o.fam || "'Noto Sans TC'", wt = o.weight || 900, gap = o.gap || 1.32, max = o.max || 64, min = o.min || 26;
  const key = [curLang(), text, maxW, maxH, fam, wt, gap, max, min].join('|'); const hit = _msgLay.get(key); if (hit) return hit;
  g.save(); let size = max, lines = [];
  for (;;) {
    g.font = `${wt} ${size}px ${fam}`; lines = wrapLines(g, text, maxW);
    if (lines.length * size * gap <= maxH || size <= min) break;
    size = Math.max(min, Math.floor(size * 0.93));
  }
  const cap = Math.max(1, Math.floor(maxH / (size * gap)));
  if (lines.length > cap) {   // 最小字級還放不下：留前面幾行，最後一行截斷加「…」
    lines = lines.slice(0, cap); let last = lines[cap - 1];
    while (Array.from(last).length > 1 && g.measureText(last + '…').width > maxW) last = Array.from(last).slice(0, -1).join('');
    lines[cap - 1] = last.trimEnd() + '…';
  }
  g.restore();
  const out = { size, lines, lh: size * gap, fam, wt };
  if (_msgLay.size > 200) _msgLay.clear(); _msgLay.set(key, out); return out;
}
// 在 (x, y) 為中心的 w×h 框裡畫留言；o.reveal＝顯示前幾個字（打字效果，版面先照全文排好不會跳）
function drawMsg(ctx, text, x, y, w, h, o = {}) {
  if (!text) return null;
  const L = layoutMsg(text, w, h, o), n = L.lines.length, top = y - (n * L.lh) / 2 + L.lh / 2, align = o.align || 'center';
  const ax = align === 'left' ? x - w / 2 : align === 'right' ? x + w / 2 : x;
  ctx.save(); ctx.font = `${L.wt} ${L.size}px ${L.fam}`; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  let left = o.reveal ?? Infinity, maxLW = 0;
  for (let i = 0; i < n && left > 0; i++) {
    const chars = Array.from(L.lines[i]), s = left >= chars.length ? L.lines[i] : chars.slice(0, Math.floor(left)).join(''); left -= chars.length;
    const ly = top + i * L.lh;
    if (o.stroke) { ctx.strokeStyle = o.stroke; ctx.lineWidth = o.lw ?? L.size * 0.22; ctx.strokeText(s, ax, ly); }
    if (o.glow) { ctx.shadowColor = o.glow; ctx.shadowBlur = o.glowB ?? 18; }
    ctx.fillStyle = o.fill || '#fff'; ctx.fillText(s, ax, ly); ctx.shadowBlur = 0;
    maxLW = Math.max(maxLW, ctx.measureText(L.lines[i]).width);
  }
  if (o.box !== false && (o.reveal ?? Infinity) >= Array.from(text).length) {
    const bx = align === 'left' ? ax : align === 'right' ? ax - maxLW : ax - maxLW / 2;
    dbgBox(ctx, 'text', 'msg', bx, top - L.lh / 2, bx + maxLW, top + (n - 0.5) * L.lh);
  }
  ctx.restore(); return L;
}
const msgLen = () => Array.from(P.msg || '').length;

// ---------- 共用小元件 ----------
let _glowDot = null;
function glowDot() {   // 螢光點（手機燈、螢光棒的光點）：先畫好一張柔光小圖，貼上去不用每顆都模糊
  if (_glowDot) return _glowDot; const c = mk(64, 64), x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.18, 'rgba(255,255,255,0.85)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64); return (_glowDot = c);
}
const _tintDots = new Map();
function tintDot(col) { let c = _tintDots.get(col); if (c) return c; c = mk(64, 64); const x = c.getContext('2d'); x.drawImage(glowDot(), 0, 0); x.globalCompositeOperation = 'source-atop'; x.fillStyle = col; x.fillRect(0, 0, 64, 64); x.globalCompositeOperation = 'destination-over'; _tintDots.set(col, c); return c; }
// 銀色紙帶炮：o.from [[x, y, 方向角]...]、t0 發射時間；紙帶往上噴、在空中翻轉、慢慢飄落
const TAPE_SILVER = Array.from({ length: 8 }, (_, i) => `hsl(215,${10 + i / 7 * 18}%,${48 + i / 7 * 48}%)`);   // 顏色字串先排好，每格不用重組
const TAPE_GOLD = Array.from({ length: 8 }, (_, i) => `hsl(44,${70 + i / 7 * 30}%,${42 + i / 7 * 46}%)`);
function silverTapes(ctx, t, t0, o = {}) {
  const l = t - t0; if (l < 0) return; const n = o.n ?? 140, from = o.from || [[300, 1100, -1.75], [760, 1100, -1.62], [1160, 1100, -1.52], [1620, 1100, -1.4]];
  ctx.save(); ctx.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const [fx, fy, dir] = from[i % from.length], st = R(i, 61) * 0.18, q = l - st; if (q < 0) continue;
    const ang = dir + (R(i, 62) - 0.5) * 0.7, v = 2300 + R(i, 63) * 1100, k = 1 - Math.exp(-q * 3.2);   // 很快減速：像被空氣擋住
    let x = fx + Math.cos(ang) * v * k / 3.2 + Math.sin(q * 1.6 + i) * 40 * Math.min(1, q), y = fy + Math.sin(ang) * v * k / 3.2 + Math.max(0, q - 0.35) * (150 + R(i, 64) * 90);
    if (y > H + 200 && q > 1) continue;
    const len = 90 + R(i, 65) * 90, tw = q * (5 + R(i, 66) * 6) + i, seg = 4, a0 = ang + Math.PI + Math.sin(tw * 0.7) * 0.8, ca = Math.cos(a0), sa = Math.sin(a0), pal = o.gold && i % 4 === 0 ? TAPE_GOLD : TAPE_SILVER;
    for (let s = 0; s < seg; s++) {   // 一條紙帶分成幾段，每段照翻轉角度給不同亮度＝金屬反光
      const u0 = s / seg, u1 = (s + 1) / seg, w0 = Math.sin(tw + u0 * 3.2) * 26, w1 = Math.sin(tw + u1 * 3.2) * 26;
      const lit = 0.5 + 0.5 * Math.cos(tw + s * 1.3);
      ctx.strokeStyle = pal[Math.round(lit * 7)]; ctx.lineWidth = 9 + 5 * Math.abs(Math.cos(tw + s * 0.7));
      ctx.beginPath(); ctx.moveTo(x + ca * len * u0 + w0, y + sa * len * u0 * 0.4 + len * u0 * 0.9); ctx.lineTo(x + ca * len * u1 + w1, y + sa * len * u1 * 0.4 + len * u1 * 0.9); ctx.stroke();
    }
  }
  ctx.restore();
}

// ---------- 熱鬧感：跟著配樂的拍子動 ----------
// beatK：t0 起每 P 秒一拍，拍點上是 1，之後很快衰減（鏡頭彈一下、人跳一下用）
function beatK(t, t0, P, t1 = 1e9) { if (t < t0 || t > t1) return 0; return Math.exp(-(((t - t0) % P) / P) * 6); }
const beatN = (t, t0, P) => Math.floor((t - t0) / P);
// 往上飄的愛心、音符、星星（o: x0, x1, y0 出生高度, rise 飄多高, n, cols, size, sp 速度, a 透明度）
function joyFloat(ctx, t, t0, o = {}) {
  if (t < t0) return; const n = o.n ?? 24, cols = o.cols || ['#ff5aa5', '#ffd24a', '#5ad8ff', '#ffffff', '#b07aff'], rise = o.rise ?? 520, sz = o.size ?? 26;
  ctx.save();
  for (let i = 0; i < n; i++) {
    const q = ((t - t0) * (o.sp ?? 0.45) * (0.7 + R(i, 81) * 0.6) + R(i, 82)) % 1, born = t - t0 > R(i, 82) * 0.3; if (!born) continue;
    const x = o.x0 + R(i, 83) * (o.x1 - o.x0) + Math.sin(q * 7 + i) * 26, y = o.y0 - q * rise, a = Math.sin(q * Math.PI) * (o.a ?? 1), s = sz * (0.7 + R(i, 84) * 0.7) * (0.8 + 0.4 * Math.sin(q * Math.PI)), col = cols[i % cols.length], kind = i % 3;
    ctx.globalAlpha = a; ctx.fillStyle = col;
    if (kind === 0) { heartPath(ctx, x, y, s * 0.55); ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.stroke(); }
    else if (kind === 1) { ctx.font = `900 ${Math.round(s * 1.6)}px 'Noto Sans TC'`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(30,10,40,0.6)'; ctx.strokeText('♪', x, y); ctx.fillText('♪', x, y); }
    else star4(ctx, x, y, s * 0.9, col, a);
  }
  ctx.restore();
}
// 上升的氣球（o: x0, x1, n, cols, t1 什麼時候開始放）
function balloons(ctx, t, t0, o = {}) {
  if (t < t0) return; const n = o.n ?? 12, cols = o.cols || ['#ff4a6a', '#ffd24a', '#5ad8ff', '#ff8ab0', '#8a5aff', '#5aff8a'];
  ctx.save();
  for (let i = 0; i < n; i++) {
    const st = R(i, 91) * 1.2, l = t - t0 - st; if (l < 0) continue;
    const x = o.x0 + R(i, 92) * (o.x1 - o.x0) + Math.sin(l * 1.3 + i) * 30, y = H + 120 - l * (240 + R(i, 93) * 160), r = 46 + R(i, 94) * 22; if (y < -200) continue;
    ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y + r * 1.15); ctx.quadraticCurveTo(x + 14, y + r * 1.8, x - 6, y + r * 2.6); ctx.stroke();
    const gr = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r * 1.1); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.25, cols[i % cols.length]); gr.addColorStop(1, cols[i % cols.length]);
    ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(x, y, r * 0.86, r, Math.sin(l + i) * 0.1, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x - 8, y + r * 0.98); ctx.lineTo(x + 8, y + r * 0.98); ctx.lineTo(x, y + r * 1.15); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

// ======================= 斗內 d4・演唱會「全場起立」 =======================
// 劇本：巨蛋暗場、手機燈點點 → 中央大螢幕通電，打出斗內者的留言（鏡頭慢慢推近，讓觀眾讀得到）
//       → 觀眾席的螢光棒由左到右換成金色（人浪）→ 全場再暗、四盞追光一盞一盞打到舞台中央、停住
//       → 紙帶炮＋火柱炸開，角色從舞台下升起；結尾是「大螢幕構圖」：左邊大螢幕放留言與金額，右邊角色，標題在下方。
// 跟贈訂的「演唱會轉播」分開：那支是轉播鏡頭（字幕條結尾），這支是現場的大螢幕＋紙帶炮，留言才是主角。
const CC_T = { on: 1.55, type0: 2.05, type1: 4.95, wave0: 3.0, wave1: 4.6, dark: 5.75, spots: [5.95, 6.15, 6.35, 6.5], boom: 6.85, dur: 13.0, P: 60 / 170 };   // P：配樂一拍（170 BPM，配樂第一拍對在 on 與 boom）
const CC_JUMBO = { w: 1000, h: 540 };   // 大螢幕內容的座標系（畫的時候再縮放）
let _ccDots = null;
function ccDots() {   // 觀眾席的光點：左右看台＋場地，位置固定（照透視排成一排一排）
  if (_ccDots) return _ccDots; const out = [];
  const stand = (side) => { for (let r = 0; r < 14; r++) { const v = r / 13, y = 430 + v * 470, x0 = side < 0 ? -60 : 1980, x1 = side < 0 ? 560 - v * 160 : 1360 + v * 160, n = 22 + r * 3;
    for (let i = 0; i < n; i++) { const u = (i + R(r * 97 + i, side + 5) * 0.8) / n; out.push({ x: x0 + (x1 - x0) * u, y: y + (R(i, r + 9) - 0.5) * 10 - (side < 0 ? 1 - u : u) * 60 * (1 - v), s: 0.55 + v * 0.9, ph: R(i * 7 + r, 3) * 6.28, h: R(i, r * 3 + side) }); } } };
  stand(-1); stand(1);
  for (let r = 0; r < 9; r++) { const v = r / 8, y = 790 + v * 150, n = 40 + r * 6; for (let i = 0; i < n; i++) { const u = (i + R(i, r + 40) * 0.9) / n; out.push({ x: 380 - v * 420 + u * (1160 + v * 840), y: y + (R(i, r + 41) - 0.5) * 12, s: 0.8 + v * 0.8, ph: R(i, r + 42) * 6.28, h: R(i, r + 43) }); } }
  return (_ccDots = out);
}
const CC_HUES = ['#ff5ab0', '#5ad8ff', '#b07aff', '#ffffff'];
function ccPenlights(ctx, t, o = {}) {   // o.phone 0..1 手機白燈、o.wave 人浪進度（-1 沒有）、o.gold 全金色
  const dots = ccDots(), wx = (o.wave ?? -1) * 2400 - 240;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0, st = o.step || 1; i < dots.length; i += st) {
    const d = dots[i], gold = o.gold || (o.wave >= 0 && d.x < wx), lift = o.wave >= 0 ? Math.exp(-Math.pow((d.x - wx) / 160, 2)) : 0;
    const sw = Math.sin(t * (gold ? 6 : 3.4) + d.ph), col = (o.phone ?? 0) > 0.5 ? '#f4f6ff' : gold ? '#ffd24a' : CC_HUES[Math.floor(d.h * 4)];
    const sz = (o.phone > 0.5 ? 9 : 15) * d.s * (1 + lift * 0.9), a = (o.phone > 0.5 ? 0.5 + 0.5 * Math.sin(t * 5 + d.ph * 3) : 0.75) * (o.a ?? 1);
    ctx.globalAlpha = clamp(a); ctx.drawImage(tintDot(col), d.x + sw * 6 * d.s - sz, d.y - lift * 34 * d.s - sz - (gold ? Math.abs(sw) * 8 * d.s : 0), sz * 2, sz * 2);
  }
  ctx.restore();
}
function ccCrowd(ctx, t, y0, sc, hueFn, jump) {   // 前排觀眾剪影＋螢光棒（顏色可指定）
  for (let rw = 1; rw >= 0; rw--) { const n = Math.round(30 / sc) + rw * 3;
    for (let i = 0; i < n; i++) { const x = (i + 0.5 + (rw % 2) * 0.5) * W / n + (R(i, 1 + rw) - 0.5) * 30, y = y0 - rw * 90 * sc + R(i, 2 + rw) * 50 * sc - (jump ? jump(i, rw) : 0), hr = (42 + R(i, 3) * 10) * sc, wave = Math.sin(t * 7 + i * 0.6 + rw) * 0.5;
      const sp = stickSprite(hueFn(i, rw, x), sc);
      ctx.save(); ctx.translate(x + 44 * sc, y + 10 * sc); ctx.rotate(wave); ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(sp.c, -8 * sc - sp.pad, -150 * sc - sp.pad); ctx.restore();
      ctx.fillStyle = rw ? '#140a26' : '#07030f'; ctx.beginPath(); ctx.arc(x, y + hr, hr, 0, 7); ctx.fill(); ctx.fillRect(x - hr * 1.3, y + hr * 1.6, hr * 2.6, 400); } }
}
function ccTruss(ctx, t, y, on) {   // 天花板的燈架＋一排電腦燈
  ctx.save(); ctx.fillStyle = '#1c1830'; ctx.fillRect(-80, y - 16, W + 160, 32); ctx.strokeStyle = '#3a3456'; ctx.lineWidth = 3; ctx.beginPath();
  for (let x = -80; x < W + 80; x += 40) { ctx.moveTo(x, y - 16); ctx.lineTo(x + 20, y + 16); ctx.lineTo(x + 40, y - 16); } ctx.stroke();
  for (let i = 0; i < 12; i++) { const x = 90 + i * 158; ctx.fillStyle = '#0c0a18'; ctx.fillRect(x - 22, y + 14, 44, 30); if (on > 0) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = on * (0.6 + 0.4 * Math.sin(t * 9 + i)); ctx.drawImage(tintDot(i % 2 ? '#ffd9a0' : '#c9b8ff'), x - 26, y + 18, 52, 52); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; } }
  ctx.restore();
}
function ccBeam(ctx, x0, y0, x1, y1, w0, w1, a, col = '255,244,214') {   // 追光：上窄下寬，兩側柔邊（不用模糊濾鏡）
  if (a <= 0) return; const ang = Math.atan2(y1 - y0, x1 - x0), len = Math.hypot(x1 - x0, y1 - y0);
  ctx.save(); ctx.translate(x0, y0); ctx.rotate(ang - Math.PI / 2); ctx.globalCompositeOperation = 'lighter';
  for (const [k, al] of [[1.6, 0.18], [1.0, 0.45], [0.55, 0.6]]) { const gr = ctx.createLinearGradient(0, 0, 0, len); gr.addColorStop(0, `rgba(${col},${a * al})`); gr.addColorStop(1, `rgba(${col},${a * al * 0.35})`);
    ctx.fillStyle = gr; ctx.beginPath(); ctx.moveTo(-w0 * k / 2, 0); ctx.lineTo(w0 * k / 2, 0); ctx.lineTo(w1 * k / 2, len); ctx.lineTo(-w1 * k / 2, len); ctx.fill(); }
  ctx.restore();
}
function ccPool(ctx, x, y, r, a) {   // 追光打在舞台上的光圈
  if (a <= 0) return; ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = a; ctx.translate(x, y); ctx.scale(1, 0.26); ctx.drawImage(tintDot('#fff3d6'), -r, -r, r * 2, r * 2); ctx.restore();
}
const CC_WASH = ['255,90,176', '90,216,255', '255,210,74', '176,122,255', '120,255,160', '255,140,60'];
function ccWash(ctx, t, a, n0) {   // 天花板的彩色搖頭燈：六道光一直掃，每一拍換一次顏色
  if (a <= 0) return;
  for (let i = 0; i < 6; i++) { const x = 160 + i * 320, sw = Math.sin(t * 1.6 + i * 1.3) * 520, col = CC_WASH[(i + n0) % CC_WASH.length];
    ccBeam(ctx, x, 60, x + sw, 1000, 26, 300, a * 0.5, col); }
}
let _ccGrid = null;
function ccGrid() {   // 大螢幕的 LED 點陣（一次畫好）
  if (_ccGrid) return _ccGrid; const c = mk(CC_JUMBO.w, CC_JUMBO.h), x = c.getContext('2d'); x.fillStyle = 'rgba(0,0,0,0.32)';
  for (let i = 0; i < CC_JUMBO.w; i += 5) x.fillRect(i, 0, 1.4, CC_JUMBO.h); for (let j = 0; j < CC_JUMBO.h; j += 5) x.fillRect(0, j, CC_JUMBO.w, 1.4);
  const v = x.createRadialGradient(500, 270, 200, 500, 270, 620); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.5)'); x.fillStyle = v; x.fillRect(0, 0, CC_JUMBO.w, CC_JUMBO.h);
  return (_ccGrid = c);
}
// 大螢幕：(cx, cy) 中心、w 寬（高照比例）。o.open 通電進度 0..1、o.reveal 留言打到第幾個字、o.amt 金額出現 0..1、o.dim 暗掉、o.pk 拍點
function ccJumbo(ctx, t, cx, cy, w, o = {}) {
  const s = w / CC_JUMBO.w, JW = CC_JUMBO.w, JH = CC_JUMBO.h, open = o.open ?? 1; if (open <= 0 && !o.off) return;
  ctx.save(); ctx.translate(cx, cy); ctx.scale(s, s);
  ctx.fillStyle = '#05040c'; ctx.fillRect(-JW / 2 - 22, -JH / 2 - 22, JW + 44, JH + 44); ctx.strokeStyle = '#4a4466'; ctx.lineWidth = 6; ctx.strokeRect(-JW / 2 - 22, -JH / 2 - 22, JW + 44, JH + 44);
  if (o.chase) {   // 外框一圈跑馬燈（跟著拍子跑）
    const per = 2 * (JW + JH + 88), nb = 64; ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < nb; i++) { let d = i / nb * per, px, py; const w2 = JW + 44, h2 = JH + 44; if (d < w2) { px = -w2 / 2 + d; py = -h2 / 2; } else if ((d -= w2) < h2) { px = w2 / 2; py = -h2 / 2 + d; } else if ((d -= h2) < w2) { px = w2 / 2 - d; py = h2 / 2; } else { d -= w2; px = -w2 / 2; py = h2 / 2 - d; }
      const on = ((i + o.chase) % 4) < 2; ctx.globalAlpha = on ? 0.95 : 0.25; ctx.drawImage(tintDot(['#ff5ab0', '#5ad8ff', '#ffd24a', '#b07aff', '#78ffa0', '#ff8c3c'][i % 6]), px - 16, py - 16, 32, 32); }
    ctx.restore();
  }
  if (open <= 0) {   // 還沒通電：深色玻璃＋一道反光，看得出那裡有一面大螢幕
    const gl = ctx.createLinearGradient(-JW / 2, -JH / 2, JW / 2, JH / 2); gl.addColorStop(0, '#0c0a1c'); gl.addColorStop(0.48, '#141030'); gl.addColorStop(0.5, '#221c46'); gl.addColorStop(0.52, '#141030'); gl.addColorStop(1, '#08060f');
    ctx.fillStyle = gl; ctx.fillRect(-JW / 2, -JH / 2, JW, JH); ctx.globalAlpha *= 0.6; ctx.drawImage(ccGrid(), -JW / 2, -JH / 2); ctx.restore(); return;
  }
  ctx.save(); const oy = open < 1 ? Math.max(0.006, eo(open)) : 1; ctx.beginPath(); ctx.rect(-JW / 2, -JH / 2 * oy, JW, JH * oy); ctx.clip();
  const bg = ctx.createLinearGradient(0, -JH / 2, 0, JH / 2); bg.addColorStop(0, '#120a34'); bg.addColorStop(1, '#2a0a3e'); ctx.fillStyle = bg; ctx.fillRect(-JW / 2, -JH / 2, JW, JH);
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.35;   // 背景緩慢流動的色光
  for (let i = 0; i < 3; i++) { const bx = Math.sin(t * 0.7 + i * 2.1) * 360, by = Math.cos(t * 0.5 + i * 1.7) * 160; ctx.drawImage(tintDot(['#ff4aa0', '#3a8cff', '#ffb43a'][i]), bx - 420, by - 420, 840, 840); }
  ctx.restore();
  ctx.drawImage(ccGrid(), -JW / 2, -JH / 2);   // LED 點陣只蓋在底色上，字要清楚
  const msg = P.msg, yTop = -JH / 2;
  // 上方：MESSAGE 標籤＋斗內者
  ctx.fillStyle = '#ff3d8b'; ctx.beginPath(); ctx.roundRect(-JW / 2 + 34, yTop + 26, 214, 58, 29); ctx.fill();
  fitText(ctx, 'MESSAGE', -JW / 2 + 141, yTop + 56, 180, "34px 'Dela Gothic One'", '#ffffff', null, 0, 'center');
  fitText(ctx, LX('from', P.name), JW / 2 - 36, yTop + 56, 640, "900 40px 'Noto Sans TC'", '#ffe9a8', null, 0, 'right');
  if (o.amt !== 0 && o.box !== false) dbgBox(ctx, 'text', 'jumbo-name', JW / 2 - 676, yTop + 30, JW / 2 - 36, yTop + 82);
  ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(-JW / 2 + 34, yTop + 104, JW - 68, 3);
  // 中間：留言（沒有留言就放大大的謝謝）
  if (msg) drawMsg(ctx, msg, 0, 8, JW - 110, 268, { max: 62, min: 24, fill: '#ffffff', glow: 'rgba(160,200,255,0.6)', glowB: 14, reveal: o.reveal, box: o.box });
  else { const k = o.reveal === undefined ? 1 : clamp(o.reveal / 6); ctx.save(); ctx.globalAlpha *= k; fitText(ctx, LX('thanks'), 0, 6, JW - 140, "900 96px 'Noto Sans TC'", '#ffffff', null, 0, 'center'); ctx.restore(); if (k >= 1 && o.box !== false) dbgBoxC(ctx, 'text', 'msg', 0, 6, JW - 140, 110); }
  // 打字游標
  if (o.reveal !== undefined && o.reveal < Array.from(msg).length && Math.floor(t * 4) % 2) { ctx.fillStyle = '#ffffff'; ctx.fillRect(JW / 2 - 80, 120, 22, 40); }
  // 下方：金額
  const ak = o.amt ?? 1;
  if (ak > 0) { ctx.save(); ctx.translate(0, JH / 2 - 76); const sc = (ak < 1 ? eback(ak, 2.2) : 1) * (1 + (o.pk || 0) * 0.08); ctx.scale(sc, sc);
    const gg = ctx.createLinearGradient(0, -46, 0, 46); gg.addColorStop(0, '#fffbe0'); gg.addColorStop(0.5, '#ffd21a'); gg.addColorStop(1, '#ff9a00');
    ctx.save(); ctx.shadowColor = 'rgba(255,190,40,0.85)'; ctx.shadowBlur = 34; fitText(ctx, P.amountText, 0, 0, JW - 160, "92px 'Dela Gothic One'", '#3a1400', '#3a1400', 18, 'center'); ctx.restore();   // 先畫一層發光的深色底
    fitText(ctx, P.amountText, 0, 0, JW - 160, "92px 'Dela Gothic One'", gg, '#3a1400', 14, 'center'); ctx.restore();
    if (ak >= 1 && o.box !== false) dbgBoxC(ctx, 'text', 'amount', 0, JH / 2 - 76, Math.min(JW - 160, 760), 100); }
  ctx.fillStyle = 'rgba(255,255,255,0.05)'; ctx.fillRect(-JW / 2, ((t * 260) % (JH + 200)) - JH / 2 - 100, JW, 60);   // 掃描亮帶
  if (o.dim) { ctx.fillStyle = `rgba(0,0,0,${o.dim})`; ctx.fillRect(-JW / 2, -JH / 2, JW, JH); }
  ctx.restore();
  if (open < 1) { ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = `rgba(255,255,255,${0.9 * (1 - open)})`; ctx.fillRect(-JW / 2, -3 - JH / 2 * eo(open), JW, 6 + JH * eo(open)); }
  ctx.restore();
}
function ccArena(ctx, t, o = {}) {   // 全景：天花板燈架、看台、舞台、大螢幕。o.house 場燈亮度、o.jumbo 交給 ccJumbo 的參數
  const sky = ctx.createLinearGradient(0, -80, 0, H); sky.addColorStop(0, '#05030e'); sky.addColorStop(0.55, '#140a2c'); sky.addColorStop(1, '#0a0418'); ctx.fillStyle = sky; ctx.fillRect(-80, -80, W + 160, H + 160);
  ccTruss(ctx, t, 70, o.truss ?? 0);
  ctx.fillStyle = '#0b0718'; ctx.beginPath(); ctx.moveTo(-80, 400); ctx.lineTo(600, 600); ctx.lineTo(600, 780); ctx.lineTo(-80, 1000); ctx.fill(); ctx.beginPath(); ctx.moveTo(W + 80, 400); ctx.lineTo(1320, 600); ctx.lineTo(1320, 780); ctx.lineTo(W + 80, 1000); ctx.fill();
  const hl = o.house ?? 0;
  if (hl > 0) {   // 場燈：開演前暖黃色的場內照明，暗轉時一口氣熄掉
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = hl;
    for (let i = 0; i < 9; i++) { const x = 120 + i * 210; ctx.drawImage(tintDot('#ffd9a0'), x - 60, 120, 120, 120); }
    const wash = ctx.createLinearGradient(0, 150, 0, 1000); wash.addColorStop(0, 'rgba(255,200,140,0.22)'); wash.addColorStop(1, 'rgba(255,170,110,0.08)'); ctx.fillStyle = wash; ctx.fillRect(-80, 150, W + 160, 930);
    ctx.restore();
  }
  ccPenlights(ctx, t, o.lights || {});
  // 舞台與兩側音箱塔
  ctx.fillStyle = '#100a1e'; ctx.fillRect(330, 140, 120, 600); ctx.fillRect(1470, 140, 120, 600);
  ctx.fillStyle = '#1a1030'; ctx.beginPath(); ctx.moveTo(470, 690); ctx.lineTo(1450, 690); ctx.lineTo(1540, 770); ctx.lineTo(380, 770); ctx.fill();
  ctx.fillStyle = `rgba(255,90,176,${0.55 + 0.45 * (o.edge ?? 0)})`; ctx.fillRect(380, 766, 1160, 6);
  if (o.wash > 0) { ccWash(ctx, t, o.wash, o.washN || 0); lasersV2(ctx, t, 7, 0.28 * o.wash); }   // 搖頭燈與雷射在大螢幕後面，不掃過留言
  ccJumbo(ctx, t, 960, 380, 900, o.jumbo || { open: 0, off: true });
}
function v2CcPre(ctx, t) {
  const T = CC_T, app = eo(lin(t, 0, 0.45)), push = eio(lin(t, T.type0 - 0.2, T.dark - 0.1)), zoom = 1.0 + 0.04 * lin(t, 0, T.on) + 0.7 * push;
  const dark = lin(t, T.dark, T.dark + 0.22), n = msgLen() || 6, rev = n * lin(t, T.type0, T.type1), house = 1 - lin(t, 0.72, 0.9);
  const pk = decay(t, [[0.72, 0.4], [T.on, 0.5], ...T.spots.map((s) => [s, 0.35])], 10);
  ctx.save(); ctx.globalAlpha = app;
  // 鏡頭：推近大螢幕，同時把大螢幕移到畫面正中間（推到底大螢幕約 1570 寬，四邊都留得住）
  const P = T.P, bt = beatK(t, T.on, P * 2, T.dark), bn = Math.max(0, beatN(t, T.on, P));
  ctx.save(); ctx.translate(960, 380 + 160 * push); ctx.scale(zoom + pk * 0.02 + bt * 0.012, zoom + pk * 0.02 + bt * 0.012); ctx.translate(-960, -380); shakeAt(ctx, t, pk * 8);
  ccArena(ctx, t, { truss: lin(t, T.on, T.on + 0.4) * (1 - dark), edge: lin(t, T.on, T.on + 0.3), house, wash: t >= T.on ? lin(t, T.on, T.on + 0.4) * (1 - dark) : 0, washN: bn,
    lights: { phone: t < T.on ? 1 : 0, wave: t > T.wave0 && t < T.dark ? lin(t, T.wave0, T.wave1) : -1, gold: t >= T.wave1, a: (1 - dark * 0.75) * (t < 0.9 ? lin(t, 0.8, 0.9) : 1) },
    jumbo: t >= T.on ? { open: lin(t, T.on, T.on + 0.3), reveal: rev, amt: lin(t, T.type1 + 0.1, T.type1 + 0.4), dim: dark * 0.55, pk, chase: t < T.dark ? bn : 0 } : null });
  ctx.restore();
  // 前排觀眾：鏡頭推近時往下沉，不擋大螢幕下緣的金額
  if (t < T.dark + 0.4) { ctx.save(); camV2(ctx, 960, 1080, 1 + 0.06 * push); ctx.translate(0, push * 300); ccCrowd(ctx, t, 930, 1, (i, rw, x) => (t < T.on ? 220 : (t > T.wave0 && x < lin(t, T.wave0, T.wave1) * 2400 - 240) || t >= T.wave1 ? 46 : [330, 200, 280][(i + rw) % 3]), (i) => (t >= T.on ? beatK(t + (i % 2) * P, T.on, P * 2, T.dark) * 26 : 0)); ctx.restore(); }
  if (t > T.on + 0.3 && t < T.dark) { joyFloat(ctx, t, T.on + 0.3, { x0: 20, x1: 250, y0: 1060, rise: 700, n: 10, a: 1 - dark }); joyFloat(ctx, t + 0.7, T.on + 1.0, { x0: 1670, x1: 1900, y0: 1060, rise: 700, n: 10, a: 1 - dark }); }
  // 再暗場：整個場子壓暗，四盞追光一盞一盞打到舞台中央
  if (dark > 0) {
    ctx.fillStyle = `rgba(2,1,8,${0.72 * dark})`; ctx.fillRect(-80, -80, W + 160, H + 160);
    const tx = 960, ty = 900;
    T.spots.forEach((st, i) => { const a = lin(t, st, st + 0.05), sx = [260, 700, 1220, 1660][i]; ccBeam(ctx, sx, -40, mixv(sx, tx, eo5(lin(t, st, st + 0.18))), ty, 40, 300, a * 0.9); });
    const all = lin(t, T.spots[3], T.spots[3] + 0.08); ccPool(ctx, 960, ty, 330 + 60 * all, 0.5 * lin(t, T.spots[0], T.spots[0] + 0.1) + 0.5 * all);
    if (t > T.spots[3]) { sparkleField(ctx, t, 26, 700, 380, 1220, 900, 0.6 * all); }   // 光束裡的灰塵
  }
  ctx.restore();
  if (t >= T.on && t < T.on + 0.12) flash(ctx, (1 - (t - T.on) / 0.12) * 0.25, '#e8ecff');
}
function v2CcFin(ctx, m, t) {
  const T0 = 0.55, hits = [[0, 1.1], [T0, 0.9], [0.85, 0.55], [2.4, 0.5]]; for (let b = 1.25; b < 5.4; b += 0.45) hits.push([b, 0.22]);
  const pk = decay(m, hits, 12), pal = PAL.rainbow, JX = 590, JY = 455, P = CC_T.P, bt = beatK(m, 0, P * 2), bn = beatN(m, 0, P);
  ctx.save(); camV2(ctx, CX, CY, 1.014 + pk * 0.04 + Math.min(m, 5.5) * 0.005 + bt * 0.014); shakeAt(ctx, t, 2 + pk * 26);
  // 背景：場內、燈架、看台光點（全金）、雷射
  const sky = ctx.createLinearGradient(0, -80, 0, H); sky.addColorStop(0, '#0a0420'); sky.addColorStop(0.6, '#2a0c48'); sky.addColorStop(1, '#14061e'); ctx.fillStyle = sky; ctx.fillRect(-80, -80, W + 160, H + 160);
  ctx.save(); ctx.globalAlpha = 0.5; rainbowBG2(ctx, t * 2.2, 1500, 340); ctx.restore();
  ccTruss(ctx, t, 40, 1);
  lasersV2(ctx, t, 9, 0.42);
  ccWash(ctx, t, 0.8, bn);
  ccPenlights(ctx, t, { gold: true, a: 0.85, step: 2 });
  balloons(ctx, m, 0.2, { x0: 1120, x1: 1880, n: 14 });   // 結尾大半被大螢幕和角色擋住：光點減半
  fwBurst(ctx, 1240, 150, m - 1.0, 1.3, 70, 300, 40, 3); fwBurst(ctx, 1780, 230, m - 1.45, 1.3, 70, 280, 320, 5); fwBurst(ctx, 1180, 330, m - 2.1, 1.3, 64, 260, 190, 7); fwBurst(ctx, 1700, 120, m - 2.8, 1.3, 70, 300, 50, 9);
  // 角色後面的追光＋光柱
  for (let i = 0; i < 4; i++) { const sx = [980, 1240, 1760, 2000][i]; ccBeam(ctx, sx, -40, 1520 + Math.sin(t * 1.4 + i) * 60, 900, 36, 260, 0.6 * lin(m, 0, 0.2)); }
  lightPillar(ctx, 1520, 1080, 480, 0.85 * Math.exp(-Math.max(0, m - 0.5) * 0.9) + 0.25);
  // 左邊三門紙帶炮畫在大螢幕後面：只從螢幕上方和四周露出來，不擋留言
  silverTapes(ctx, m, 0, { gold: true, n: 55, from: [[120, 1100, -1.62], [520, 1100, -1.5], [930, 1100, -1.42]] });
  confetti(ctx, m, 0.1, 110, ['#ffe27a', '#fff6c0', '#ffffff', '#ff5aa5', '#5ad8ff'], 5);   // 彩紙也在大螢幕後面
  // 大螢幕（左）
  const jk = eo5(lin(m, 0, 0.32)); ccJumbo(ctx, t, JX - (1 - jk) * 80, JY, 1000 * mixv(0.94, 1, jk), { amt: lin(m, 0.85, 1.05), pk, chase: bn + 8 });
  // 角色從舞台下升上來
  const gk = lin(m, 0.08, 0.5);
  if (gk > 0 && GIRL) { const gh = 1640 * (1 + pk * 0.016), gy = 100 + gh / 2 + (1 - eo5(gk)) * 980 + Math.sin(t * 2.1) * 6 - bt * 18; girlV2(ctx, 1530, gy, gh, t, { rot: 0.015 }); }
  fireJets(ctx, [110, 1010, 1180, 1880], 1090, Math.max(0, Math.sin(Math.PI * lin(m, 0.02, 1.05))) + Math.max(0, Math.sin(Math.PI * lin(m, 2.4, 3.3))) * 0.8);
  ccCrowd(ctx, t, 968, 0.95, (i, rw) => (Math.floor(t * 2.2 + i * 0.25) % 2 ? 46 : 330), (i) => beatK(m + (i % 2) * P, 0, P * 2) * 30);
  joyFloat(ctx, m, 0.5, { x0: 1180, x1: 1900, y0: 1060, rise: 760, n: 18, size: 30 });
  mascotV2(ctx, t, lin(m, T0 + 0.7, T0 + 1.0), 1300, 905, 240);
  silverTapes(ctx, m, 0, { gold: true, n: 75, from: [[1250, 1100, -1.48], [1580, 1100, -1.38], [1890, 1100, -1.72]] });   // 右邊三門往右上噴，不飄進大螢幕
  // 標題（下方）
  if (m >= T0) { slamFx(ctx, 640, 890, m - T0); }
  heroTitle(ctx, t, 640, 890, lin(m, T0, T0 + 0.18), { maxW: 1120, rot: -0.04, pk, depth: 18 });
  ctx.restore();
  if (m >= T0) flash(ctx, (1 - lin(m, T0, T0 + 0.1)) * 0.3, '#fff6d0');
}
function v2Concert4(ctx, t) { runV2(ctx, t, { T: CC_T.boom, cutA: 0.85, exit: 0.55, exitKind: 'crt', pre: v2CcPre, fin: v2CcFin }); }
VARS.d4[0] = { name: '全場起立', fn: v2Concert4, dur: CC_T.dur };

// ======================= 斗內 d4・夜市「夜市大獎」（射氣球攤） =======================
// 2026-11-26 使用者不喜歡第一版（招牌牆＋收據），整支重做成夜市最熱鬧的「射氣球」攤：
//   開場：攤位上一整面彩色氣球牆，準星跟著配樂節拍一顆一顆射破，破掉的洞後面露出藏著的大字（頭獎）
//   高潮：最後瞄準中間的金色大氣球 → 停住 → 「砰」→ 整面氣球從中間連鎖爆開，大字整個亮出來
//   中段：「頭獎兌換券」滑進來，斗內者的名字、留言（一個字一個字打出來）、金額
//   結尾：攤位的條紋遮雨棚，招牌上是標題；剩下的氣球全飛上天、煙火；中間角色，左邊兌換券，右邊獎章緞帶
const MK_T = { P: 60 / 140, b0: 0.219, aim: 3.3, bang: 4.076, ticket: 4.6, type0: 4.95, type1: 5.95, boom: 6.648, dur: 13.0 };   // P：配樂一拍（140 BPM），b0：配樂第一拍
const MK_POPS = Array.from({ length: 12 }, (_, k) => MK_T.b0 + MK_T.P * (1.5 + k * 0.5));   // 前 12 槍：每半拍一槍，對著配樂
const MK_BOARD = { x0: 230, x1: 1690, y0: 210, y1: 900 };
const MK_COLS = ['#ff4a6a', '#ffd24a', '#5ad8ff', '#ff8ab0', '#8a5aff', '#5aff8a', '#ff9a3a'];
let _mkBalloons = null;
function mkBalloonsLayout() {   // 9×4 的氣球，中間兩格換成一顆金色大氣球
  if (_mkBalloons) return _mkBalloons; const out = [], cx = 960, cy = 512;
  for (let r = 0; r < 4; r++) for (let c = 0; c < 9; c++) {
    if (c === 4 && (r === 1 || r === 2)) continue;
    const x = 311 + c * 162 + (r % 2 ? 18 : -18), y = 285 + r * 152;
    out.push({ x, y, r: 60 + R(c * 7 + r, 3) * 8, col: MK_COLS[(c * 3 + r * 2) % MK_COLS.length], ph: R(c, r + 5) * 6.28, d: Math.hypot(x - cx, y - cy) });
  }
  const order = [3, 30, 11, 22, 6, 27, 15, 1, 33, 19, 9, 25];   // 前 12 槍射哪幾顆（左右上下輪流，不連著打同一區）
  order.forEach((idx, k) => { out[idx].pop = MK_POPS[k]; });
  for (const b of out) if (b.pop === undefined) b.pop = MK_T.bang + 0.06 + b.d / 1900;   // 其餘在大氣球破掉後從中間往外連鎖爆
  _mkBalloons = { list: out, gold: { x: cx, y: cy, r: 118, pop: MK_T.bang } };
  return _mkBalloons;
}
function mkBalloon(ctx, x, y, r, col, t, ph, gold = false) {   // 一顆氣球（亮面＋高光＋綁口＋線）
  const sw = Math.sin(t * 2.2 + ph) * 0.05, by = y + Math.sin(t * 1.8 + ph) * 4;
  ctx.save(); ctx.translate(x, by); ctx.rotate(sw);
  ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, r * 1.12); ctx.quadraticCurveTo(10, r * 1.5, 0, r * 1.95); ctx.stroke();
  const gr = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.08, 0, 0, r * 1.15);
  if (gold) { gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.25, '#fff2a0'); gr.addColorStop(0.6, '#ffc21a'); gr.addColorStop(1, '#b06a00'); }
  else { gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.22, col); gr.addColorStop(1, col); }
  ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(0, 0, r * 0.86, r, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 3; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-9, r * 0.98); ctx.lineTo(9, r * 0.98); ctx.lineTo(0, r * 1.14); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.beginPath(); ctx.ellipse(-r * 0.32, -r * 0.42, r * 0.16, r * 0.26, -0.5, 0, 7); ctx.fill();
  ctx.restore();
}
function mkPopFx(ctx, x, y, r, col, l, big = false) {   // 氣球破掉：橡皮碎片往外噴＋閃光＋小彩紙＋「POP!」
  if (l < 0 || l > 0.7) return; const p = l / 0.7;
  ctx.save();
  if (l < 0.12) { ctx.globalCompositeOperation = 'lighter'; star4(ctx, x, y, r * (big ? 3.2 : 1.8) * (1 - l / 0.12), '#ffffff', 1 - l / 0.12); ctx.globalCompositeOperation = 'source-over'; }
  const n = big ? 26 : 12;
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + R(i, 7), v = (big ? 900 : 520) * (0.6 + R(i, 8) * 0.6), px = x + Math.cos(a) * v * l, py = y + Math.sin(a) * v * l + 900 * l * l;
    ctx.globalAlpha = 1 - p; ctx.fillStyle = i % 3 ? col : MK_COLS[i % MK_COLS.length]; ctx.save(); ctx.translate(px, py); ctx.rotate(l * 12 + i); ctx.fillRect(-9, -5, 18, 10); ctx.restore(); }
  if (!big && l < 0.45) { ctx.globalAlpha = 1 - l / 0.45; fitText(ctx, 'POP!', x + 30, y - r - 20 - l * 60, 180, "54px 'Dela Gothic One'", '#ffffff', '#3a0a20', 12, 'center'); }
  ctx.restore();
}
function mkCross(ctx, x, y, t, lock = 0) {   // 射擊攤的準星（紅色圓圈＋十字；瞄準時縮小、變亮）
  const s = 1 - lock * 0.3, a = 0.9 + 0.1 * Math.sin(t * 20);
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.globalAlpha *= a; ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(20,0,10,0.6)'; ctx.lineWidth = 14; ctx.beginPath(); ctx.arc(0, 0, 70, 0, 7); ctx.stroke();
  ctx.strokeStyle = lock > 0.5 ? '#ffe14a' : '#ff2a4a'; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(0, 0, 70, 0, 7);
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { ctx.moveTo(dx * 40, dy * 40); ctx.lineTo(dx * 100, dy * 100); } ctx.stroke();
  ctx.fillStyle = ctx.strokeStyle; ctx.beginPath(); ctx.arc(0, 0, 8, 0, 7); ctx.fill();
  ctx.restore();
}
function mkBulbs(ctx, t, y0, sag, on, x0 = -80, x1 = W + 80, n = 26, chase = -1) {   // 一串燈泡（電線下垂；chase＝跟著拍子跑）
  ctx.save(); ctx.strokeStyle = '#1a1210'; ctx.lineWidth = 3; ctx.beginPath();
  for (let i = 0; i <= 40; i++) { const u = i / 40, x = x0 + (x1 - x0) * u, y = y0 + sag * 4 * u * (1 - u); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); } ctx.stroke();
  for (let i = 0; i < n; i++) { const u = (i + 0.5) / n, x = x0 + (x1 - x0) * u, y = y0 + sag * 4 * u * (1 - u) + 14, col = ['#ffd27a', '#ff8a5a', '#fff2c0', '#7ae0ff'][i % 4];
    ctx.fillStyle = on > 0 ? col : '#3a3028'; ctx.beginPath(); ctx.arc(x, y, 8, 0, 7); ctx.fill();
    if (on > 0) { ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = on * (chase >= 0 ? (((i + chase) % 3) === 0 ? 1 : 0.45) : 0.75 + 0.25 * Math.sin(t * 6 + i)); ctx.drawImage(tintDot(col), x - 30, y - 30, 60, 60); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; } }
  ctx.restore();
}
function mkAwning(ctx, t, y1 = 150) {   // 攤位的條紋遮雨棚（下緣波浪）
  const sw = 120;
  for (let k = -1; k < W / sw + 1; k++) { ctx.fillStyle = k % 2 ? '#fff4e0' : '#e8283a'; ctx.beginPath(); ctx.moveTo(k * sw, -80); ctx.lineTo((k + 1) * sw, -80); ctx.lineTo((k + 1) * sw, y1); ctx.arc(k * sw + sw / 2, y1, sw / 2, 0, Math.PI); ctx.closePath(); ctx.fill(); }
  ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fillRect(-80, y1 - 26, W + 160, 10);
}
function mkStall(ctx, t, o = {}) {   // 射氣球攤：夜空、柱子、氣球牆（含藏著的大字）、遮雨棚、燈泡
  const sky = ctx.createLinearGradient(0, -80, 0, H); sky.addColorStop(0, '#1a0c3a'); sky.addColorStop(0.6, '#5a1a4a'); sky.addColorStop(1, '#a8402a'); ctx.fillStyle = sky; ctx.fillRect(-80, -80, W + 160, H + 160);
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (let i = 0; i < 24; i++) { const c = ['#ff8a4a', '#ffd27a', '#ff4a6a', '#7ae0ff'][i % 4], s = 90 + R(i, 5) * 150; ctx.globalAlpha = 0.25 + 0.15 * Math.sin(t * 2 + i); ctx.drawImage(tintDot(c), R(i, 6) * W - s / 2, 760 + R(i, 7) * 320 - s / 2, s, s); } ctx.restore();
  for (const x of [80, 1780]) { ctx.fillStyle = '#5a2a14'; ctx.fillRect(x, 100, 60, H); ctx.fillStyle = '#7a3e1e'; ctx.fillRect(x + 8, 100, 14, H); }
  // 氣球牆
  const B = MK_BOARD; ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 30; ctx.fillStyle = '#123a4a'; ctx.beginPath(); ctx.roundRect(B.x0, B.y0, B.x1 - B.x0, B.y1 - B.y0, 20); ctx.fill(); ctx.restore();
  ctx.fillStyle = 'rgba(255,255,255,0.04)'; for (let x = B.x0 + 30; x < B.x1; x += 60) ctx.fillRect(x, B.y0, 3, B.y1 - B.y0);   // 布紋
  // 藏在氣球後面的大字（頭獎）：洞越多露越多；全破之後發光
  const rv = o.reveal ?? 0, L0 = mkBalloonsLayout(), tt0 = o.tb ?? t;
  ctx.save(); ctx.beginPath(); ctx.roundRect(B.x0, B.y0, B.x1 - B.x0, B.y1 - B.y0, 20); ctx.clip();
  if (rv <= 0) {   // 還沒全破：大字只從「被射破的洞」露出來（洞在破的瞬間張開）
    ctx.beginPath(); let any = false;
    for (const b of L0.list) { const l = tt0 - b.pop; if (l > 0) { const rr = b.r * 1.25 * eo5(Math.min(1, l / 0.15)); ctx.moveTo(b.x + rr, b.y); ctx.arc(b.x, b.y, rr, 0, 7); any = true; } }
    if (!any) ctx.rect(0, 0, 0, 0); ctx.clip();
  }
  if (rv > 0) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = rv; godRays(ctx, 960, 540, 16, 'rgba(255,220,120,0.35)', t * 0.5, 1200, 0.45, 12); ctx.restore(); }
  const pg = ctx.createLinearGradient(0, -170, 0, 170); pg.addColorStop(0, '#fff6c0'); pg.addColorStop(0.5, '#ffc21a'); pg.addColorStop(1, '#ff7a00');
  ctx.save(); ctx.translate(960, 555); const sc = 1 + rv * 0.06 + (o.pk || 0) * 0.05; ctx.scale(sc, sc);
  fitText(ctx, LX('mkPrize'), 0, 0, 1180, "900 330px 'Noto Sans TC'", pg, '#4a1a00', 26, 'center');
  ctx.restore();
  if (rv > 0 && o.box) dbgBoxC(ctx, 'text', 'prize', 960, 555, 1180, 330);
  ctx.restore();
  ctx.strokeStyle = '#ffc21a'; ctx.lineWidth = 10; ctx.beginPath(); ctx.roundRect(B.x0, B.y0, B.x1 - B.x0, B.y1 - B.y0, 20); ctx.stroke();
  // 氣球
  const L = mkBalloonsLayout(), tt = o.tb ?? t;
  for (const b of L.list) { if (tt < b.pop) mkBalloon(ctx, b.x, b.y, b.r, b.col, t, b.ph); }
  if (tt < L.gold.pop) mkBalloon(ctx, L.gold.x, L.gold.y, L.gold.r * (1 + (o.goldPulse || 0) * 0.05), null, t, 0, true);
  if (o.fx !== false) { for (const b of L.list) mkPopFx(ctx, b.x, b.y, b.r, b.col, tt - b.pop); mkPopFx(ctx, L.gold.x, L.gold.y, L.gold.r, '#ffc21a', tt - L.gold.pop, true); }
  mkAwning(ctx, t, 150); mkBulbs(ctx, t, 168, 30, 1, -80, W + 80, 30, o.bn ?? -1);
}
// ---------- 頭獎兌換券（名字、留言、金額） ----------
function mkTicket(ctx, t, x, y, w, h, o = {}) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(o.rot || 0);
  const shape = () => { ctx.beginPath(); ctx.moveTo(-w / 2, -h / 2); ctx.lineTo(w / 2, -h / 2); ctx.lineTo(w / 2, -30); ctx.arc(w / 2, 0, 30, -Math.PI / 2, Math.PI / 2, true); ctx.lineTo(w / 2, h / 2); ctx.lineTo(-w / 2, h / 2); ctx.lineTo(-w / 2, 30); ctx.arc(-w / 2, 0, 30, Math.PI / 2, -Math.PI / 2, true); ctx.closePath(); };
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 34; ctx.shadowOffsetY = 12; const gb = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2); gb.addColorStop(0, '#fff2a0'); gb.addColorStop(0.5, '#ffb21a'); gb.addColorStop(1, '#ffe27a'); ctx.fillStyle = gb; shape(); ctx.fill(); ctx.restore();
  ctx.fillStyle = '#fffaf0'; ctx.beginPath(); ctx.roundRect(-w / 2 + 22, -h / 2 + 22, w - 44, h - 44, 16); ctx.fill();
  ctx.strokeStyle = '#e8283a'; ctx.lineWidth = 4; ctx.setLineDash([14, 10]); ctx.beginPath(); ctx.roundRect(-w / 2 + 36, -h / 2 + 36, w - 72, h - 72, 12); ctx.stroke(); ctx.setLineDash([]);
  // 上：標頭與「頭獎」章
  const top = -h / 2 + 36, hh = 92;
  ctx.fillStyle = '#e8283a'; ctx.beginPath(); ctx.roundRect(-w / 2 + 36, top, w - 72, hh, [12, 12, 0, 0]); ctx.fill();
  fitText(ctx, '★ PRIZE TICKET ★', -w / 2 + 70, top + hh / 2, w * 0.5, "44px 'Dela Gothic One'", '#fff6c0', null, 0, 'left');
  fitText(ctx, LX('mkPrize'), w / 2 - 70, top + hh / 2 + 2, w * 0.3, "900 62px 'Noto Sans TC'", '#ffe14a', '#5a0010', 10, 'right');
  // 名字
  const ny = top + hh + 56; fitText(ctx, 'FROM', -w / 2 + 70, ny, 140, "34px 'Dela Gothic One'", '#e8283a', null, 0, 'left'); fitText(ctx, P.name, -w / 2 + 200, ny, w - 290, "900 52px 'Noto Sans TC'", '#2a1a10', null, 0, 'left');
  if (o.box !== false) dbgBox(ctx, 'text', 'tk-name', -w / 2 + 200, ny - 30, w / 2 - 90, ny + 30);
  // 金額（下）
  const ay = h / 2 - 36 - 58; ctx.fillStyle = 'rgba(232,40,58,0.08)'; ctx.fillRect(-w / 2 + 36, ay - 50, w - 72, 100);
  fitText(ctx, 'TOTAL', -w / 2 + 70, ay, 160, "34px 'Dela Gothic One'", '#e8283a', null, 0, 'left');
  fitText(ctx, P.amountText, w / 2 - 70, ay, w - 330, "80px 'Dela Gothic One'", '#1a1008', null, 0, 'right');
  if (o.box !== false) dbgBox(ctx, 'text', 'amount', -w / 2 + 250, ay - 44, w / 2 - 70, ay + 44);
  // 中：留言
  const my0 = ny + 44, my1 = ay - 60, mh = my1 - my0;
  if (P.msg) drawMsg(ctx, P.msg, 0, my0 + mh / 2, w - 160, mh, { max: o.max ?? 62, min: 22, weight: 900, fill: '#2a1a10', reveal: o.reveal, box: o.box });
  else { const k = o.reveal === undefined ? 1 : clamp(o.reveal / 6); ctx.globalAlpha *= k; fitText(ctx, LX('thanks'), 0, my0 + mh / 2, w - 200, "900 64px 'Noto Sans TC'", '#2a1a10', null, 0, 'center'); if (k >= 1 && o.box !== false) dbgBoxC(ctx, 'text', 'msg', 0, my0 + mh / 2, w - 200, 70); }
  ctx.restore();
}
function mkRosette(ctx, t, x, y, s, k) {   // 獎章緞帶（頭獎）
  if (k <= 0) return; const sc = s * (k < 1 ? eback(k, 2) : 1);
  ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(t * 1.6) * 0.05); ctx.scale(sc, sc);
  for (const sd of [-1, 1]) { ctx.fillStyle = sd < 0 ? '#c8182a' : '#e8283a'; ctx.beginPath(); ctx.moveTo(sd * 30, 60); ctx.lineTo(sd * 110, 330); ctx.lineTo(sd * 70, 300); ctx.lineTo(sd * 40, 345); ctx.lineTo(sd * -30, 80); ctx.closePath(); ctx.fill(); }
  ctx.beginPath(); for (let i = 0; i < 40; i++) { const a = i / 40 * Math.PI * 2, r = i % 2 ? 150 : 172; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); ctx.fillStyle = '#e8283a'; ctx.fill();
  const gg = ctx.createRadialGradient(-30, -30, 10, 0, 0, 130); gg.addColorStop(0, '#fff6c0'); gg.addColorStop(0.6, '#ffc21a'); gg.addColorStop(1, '#c87800'); ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(0, 0, 126, 0, 7); ctx.fill();
  ctx.strokeStyle = '#fff6c0'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(0, 0, 108, 0, 7); ctx.stroke();
  fitText(ctx, LX('mkPrize'), 0, 4, 190, "900 96px 'Noto Sans TC'", '#e8283a', '#ffffff', 10, 'center');
  ctx.restore();
}
function v2MkPre(ctx, t) {
  const T = MK_T, app = eo(lin(t, 0, 0.45)), L = mkBalloonsLayout(), bt = beatK(t, T.b0, T.P), bn = Math.max(0, beatN(t, T.b0, T.P));
  const hits = MK_POPS.map((p) => [p, 0.22]).concat([[T.bang, 1.2]]), pk = decay(t, hits, 12), hs = hitStop(t, [T.bang], 0.08);
  ctx.save(); ctx.globalAlpha = app;
  if (t < T.ticket) {
    // 射氣球：準星在氣球之間跳（每一槍前移到下一顆）
    const lock = lin(t, T.aim, T.bang - 0.3), z = 1.03 + pk * 0.03 + bt * 0.01 + 0.1 * eio(lock) * (t < T.bang ? 1 : 0);
    ctx.save(); camV2(ctx, 960, 540, z); shakeAt(ctx, hs, pk * 16);
    mkStall(ctx, t, { reveal: lin(t, T.bang, T.bang + 0.3), pk, goldPulse: t > T.aim ? Math.abs(Math.sin(t * 9)) : 0, bn, tb: hs });
    let cx = 960, cy = 980;
    const order = L.list.filter((b) => b.pop < T.bang).sort((a, b) => a.pop - b.pop);
    if (t < MK_POPS[0]) { const k = eo5(lin(t, 0.45, MK_POPS[0])); cx = mixv(960, order[0].x, k); cy = mixv(1000, order[0].y, k); }
    else if (t < T.aim) { let i = order.findIndex((b) => b.pop > t); if (i < 0) i = order.length; const a = order[Math.max(0, i - 1)], b = order[Math.min(order.length - 1, i)], k = i >= order.length ? 1 : eo5(lin(t, a.pop + 0.02, Math.max(a.pop + 0.03, b.pop - 0.04))); cx = mixv(a.x, b.x, k); cy = mixv(a.y, b.y, k); }
    else { const last = order[order.length - 1], k = eio(lin(t, T.aim, T.bang - 0.35)), tw = t > T.bang - 0.2 && t < T.bang ? Math.sin((t - T.bang) * 70) * 4 : 0; cx = mixv(last.x, L.gold.x, k) + tw; cy = mixv(last.y, L.gold.y, k); }   // 慢慢瞄準金色大氣球，停住，抖一下
    if (t < T.bang + 0.05) mkCross(ctx, cx, cy, t, lock);
    ctx.restore();
    const hit = MK_POPS.filter((p) => t >= p).length + (t >= T.bang ? 1 : 0);   // 命中數
    if (t > MK_POPS[0] - 0.2 && t < T.bang + 0.4) { ctx.save(); ctx.globalAlpha *= lin(t, MK_POPS[0] - 0.2, MK_POPS[0]); fitText(ctx, `HIT ×${hit}`, 1860, 1010, 400, "64px 'Dela Gothic One'", '#ffe14a', '#3a0a20', 14, 'right'); ctx.restore(); }
    if (t > T.aim && t < T.bang) pcWord(ctx, 'LAST!!', 960, 985, lin(t, T.aim, T.aim + 0.12), { s: 0.75, fill: ['#ffffff', '#ffe14a', '#ff8a00'], stroke: '#3a0a20', rot: -0.03, beat: Math.sin(t * 18) * 0.03 });
    if (t >= T.bang) joyFloat(ctx, t, T.bang, { x0: 100, x1: 1820, y0: 1080, rise: 600, n: 18 });
    if (t >= T.bang && t < T.bang + 0.12) flash(ctx, (1 - (t - T.bang) / 0.12) * 0.55, '#fff6d0');
  } else {
    // 兌換券：氣球牆（全破、頭獎發光）壓暗，券從下面彈上來
    ctx.save(); camV2(ctx, 960, 540, 1.04 + bt * 0.01); mkStall(ctx, t, { reveal: 1, bn, fx: false, tb: 99 }); ctx.restore();
    ctx.fillStyle = 'rgba(20,6,26,0.55)'; ctx.fillRect(-80, -80, W + 160, H + 160);
    joyFloat(ctx, t, T.bang, { x0: 40, x1: 360, y0: 1080, rise: 640, n: 10 }); joyFloat(ctx, t + 0.5, T.bang, { x0: 1560, x1: 1880, y0: 1080, rise: 640, n: 10 });
    const k = eback(lin(t, T.ticket, T.ticket + 0.35), 1.6), n = msgLen() || 6;
    mkTicket(ctx, t, 960, 560 + (1 - k) * 900, 1280, 640, { rot: -0.02 * k, reveal: n * lin(t, T.type0, T.type1), box: k >= 1 && t > T.ticket + 0.4 });
    mascotV2(ctx, t, lin(t, T.ticket + 0.2, T.ticket + 0.5), 230, 860 - bt * 30, 280);
  }
  ctx.restore();
}
function v2MkFin(ctx, m, t) {
  const T0 = 0.5, hits = [[0, 1.0], [T0, 0.9], [0.8, 0.5]]; for (let b = 1.2; b < 5.4; b += 0.5) hits.push([b, 0.2]);
  const pk = decay(m, hits, 12), bt = beatK(m, 0, MK_T.P), bn = beatN(m, 0, MK_T.P);
  ctx.save(); camV2(ctx, CX, CY, 1.014 + pk * 0.04 + Math.min(m, 5.5) * 0.004 + bt * 0.012); shakeAt(ctx, t, 2 + pk * 22);
  const sky = ctx.createLinearGradient(0, -80, 0, H); sky.addColorStop(0, '#2a0c4a'); sky.addColorStop(0.55, '#8a2a5a'); sky.addColorStop(1, '#ff8a4a'); ctx.fillStyle = sky; ctx.fillRect(-80, -80, W + 160, H + 160);
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (const [ts, x, y, hue, sd] of [[0.1, 640, 330, 30, 1], [0.45, 1300, 300, 340, 2], [0.9, 860, 260, 50, 3], [1.4, 1460, 380, 190, 4], [2.0, 520, 420, 10, 5], [2.7, 1240, 280, 300, 6], [3.4, 960, 360, 45, 7]]) fwBurst(ctx, x, y, m - ts, 1.4, 72, 300, hue, sd, 5); ctx.restore();
  balloons(ctx, m, 0.0, { x0: 160, x1: 1760, n: 26 });   // 剩下的氣球全飛上天
  for (const x of [80, 1780]) { ctx.fillStyle = '#5a2a14'; ctx.fillRect(x, 100, 60, H); ctx.fillStyle = '#7a3e1e'; ctx.fillRect(x + 8, 100, 14, H); }
  // 中間：角色
  const gk = lin(m, 0.08, 0.44);
  if (gk > 0 && GIRL) { const e = eo5(gk), gh = 1600 * (1 + pk * 0.016), gy = 260 + gh / 2 + (1 - e) * 900 + Math.sin(t * 2.1) * 6 - bt * 16; girlV2(ctx, 1090, gy, gh, t, { rot: 0, col: '#ff6a3a' }); }
  // 右：獎章緞帶；左：兌換券
  mkRosette(ctx, t, 1650, 560, 0.9 * (1 + pk * 0.04), lin(m, T0 + 0.45, T0 + 0.7));
  const tk = eo5(lin(m, 0.05, 0.42)); mkTicket(ctx, t, 470 - (1 - tk) * 900, 650, 820, 640, { rot: -0.03, max: 40, box: tk >= 1 });
  mascotV2(ctx, t, lin(m, T0 + 0.7, T0 + 1.0), 1640, 925, 240, true);
  joyFloat(ctx, m, 0.5, { x0: 1380, x1: 1900, y0: 1080, rise: 700, n: 14, size: 30 });
  confetti(ctx, m, 0.05, 90, ['#ffd27a', '#ff5a3a', '#ffffff', '#ff8ab0', '#7ae0ff'], 7);
  // 上：遮雨棚＋燈泡＋標題
  mkAwning(ctx, t, 120); mkBulbs(ctx, t, 140, 26, 1, -80, W + 80, 30, bn);
  if (m >= T0) slamFx(ctx, 960, 132, m - T0);
  heroTitle(ctx, t, 960, 132, lin(m, T0, T0 + 0.18), { maxW: 1200, rot: -0.02, pk, depth: 14, s: 0.76 });
  ctx.restore();
  if (m >= T0) flash(ctx, (1 - lin(m, T0, T0 + 0.1)) * 0.3, '#fff0d0');
}
function v2Market4(ctx, t) { runV2(ctx, t, { T: MK_T.boom, cutA: 0.8, cutCol: '#fff4e0', exit: 0.55, exitKind: 'slice', pre: v2MkPre, fin: v2MkFin }); }
VARS.d4[1] = { name: '夜市大獎', fn: v2Market4, dur: MK_T.dur };

// ======================= 斗內 d4・柏青哥「激熱斗內」 =======================
// 用的是贈訂那 43 種還沒用過的機台手法：
//   ・ステップアップ予告：青→綠→赤→金→麒麟紋，一段比一段高（STEP 1～5）
//   ・セリフ予告：角色特寫切進來，斗內留言當成台詞一個字一個字打出來（台詞框是彩虹＝最高期待度）
//   ・金額轉輪：金額的每一位數是一個轉輪，由左到右停；最後一位慢慢爬、停在半格、抖一下才落定（リーチ）
//   結尾是「機台液晶」構圖：麒麟紋＋彩虹背景、左邊角色特寫，右邊由上到下是標題、台詞框（留言）、金額轉輪；外框跑馬燈＋上下跑馬燈帶。
const PC_T = { bang: 0.12, step0: 0.7, stepGap: 0.46, serif: 3.1, type0: 3.35, type1: 5.0, drum: 5.85, stop0: 6.25, stop1: 7.1, crawl: 7.3, hold: 7.72, land: 8.05, kaku: 8.12, boom: 8.3, dur: 13.0 };
const PC_STOPS = [6.25, 6.53, 6.82, 7.1];   // 前面幾個轉輪停下的時間點（對音效）
const PC_STEPS = [   // 每一段的顏色和字（日文效果字是柏青哥的風格，五個語言都不翻）
  { col: ['#bfe8ff', '#2a8cff', '#062a7a'], word: 'チャンス?', fill: ['#ffffff', '#bff0ff', '#5ab8ff'], stroke: '#06205a' },
  { col: ['#d8ffc0', '#22c25a', '#06401a'], word: 'チャンス!', fill: ['#ffffff', '#e0ffb0', '#7aff5a'], stroke: '#043214' },
  { col: ['#ffd8c0', '#ff2a3a', '#5a0010'], word: '激アツ!!', fill: ['#fffbe0', '#ffe14a', '#ffa000'], stroke: '#3a000c' },
  { col: ['#fff6c0', '#ffb000', '#5a3000'], word: '超激アツ!!', fill: ['#ffffff', '#ff8a3a', '#e0101a'], stroke: '#3a0c00', plate: '#3a1200' },
  { kirin: true, word: 'キリン柄!!', fill: 'rainbow', stroke: '#2a0a00', plate: '#1a0800' },
];
// ---------- 麒麟紋：金底＋不規則的咖啡色斑塊（柏青哥最高期待度的花紋），一次畫好一張，之後平移 ----------
let _kirin = null;
function kirinTex() {
  if (_kirin) return _kirin; const TW = 960, TH = 720, c = mk(TW, TH), x = c.getContext('2d');
  const bg = x.createLinearGradient(0, 0, TW, TH); bg.addColorStop(0, '#ffe680'); bg.addColorStop(0.5, '#ffc21a'); bg.addColorStop(1, '#ffdc5a'); x.fillStyle = bg; x.fillRect(0, 0, TW, TH);
  const cs = 120;
  for (let gy = -1; gy <= TH / cs; gy++) for (let gx = -1; gx <= TW / cs; gx++) {
    const id = gy * 31 + gx, cx = gx * cs + cs / 2 + (R(id, 1) - 0.5) * 40 + (gy % 2) * 30, cy = gy * cs + cs / 2 + (R(id, 2) - 0.5) * 40, n = 7;
    for (const [ox, oy] of [[0, 0], [TW, 0], [0, TH], [TW, TH], [-TW, 0], [0, -TH]]) {   // 四邊接得起來（可以無縫平鋪）
      x.beginPath(); for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2 + R(id, 3) * 0.6, r = 44 + R(id * 7 + k, 4) * 12; const px = cx + ox + Math.cos(a) * r, py = cy + oy + Math.sin(a) * r * 0.92; if (k) x.lineTo(px, py); else x.moveTo(px, py); } x.closePath();
      const sp = x.createRadialGradient(cx + ox - 12, cy + oy - 12, 6, cx + ox, cy + oy, 58); sp.addColorStop(0, '#b05a14'); sp.addColorStop(1, '#6a2a06'); x.fillStyle = sp; x.fill(); }
  }
  return (_kirin = c);
}
function kirinBG(ctx, t, a = 1) {   // 麒麟紋鋪滿＋往右下慢慢流動＋一道掃光
  const tex = kirinTex(), ox = (t * 60) % tex.width, oy = (t * 36) % tex.height;
  ctx.save(); ctx.globalAlpha *= a;
  for (let y = -oy - tex.height; y < H + 80; y += tex.height) for (let x = -ox - tex.width; x < W + 80; x += tex.width) ctx.drawImage(tex, x, y);
  const sw = ((t * 0.8) % 1.4) / 1.4 * (W + 1200) - 600, gr = ctx.createLinearGradient(sw - 260, 0, sw + 260, 0); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = gr; ctx.fillRect(-80, -80, W + 160, H + 160);
  ctx.restore();
}
function pcStepBG(ctx, t, S, cx = 960, cy = 520) {
  if (S.kirin) { kirinBG(ctx, t); ctx.save(); ctx.globalAlpha = 0.35; rainbowBG2(ctx, t * 2.2, cx, cy); ctx.restore(); return; }
  const bg = ctx.createRadialGradient(cx, cy, 0, cx, cy, 1300); bg.addColorStop(0, S.col[0]); bg.addColorStop(0.4, S.col[1]); bg.addColorStop(1, S.col[2]); ctx.fillStyle = bg; ctx.fillRect(-80, -80, W + 160, H + 160);
  speedLines(ctx, cx, cy, 80, 380, 'rgba(255,255,255,0.45)', Math.floor(t * 30), 0, 1);
}
function pcMeter(ctx, t, lv, y = 960) {   // 期待度表：五格，亮到第幾格
  const cols = ['#3aa8ff', '#3ad86a', '#ff3a4a', '#ffc21a', null];
  ctx.save(); ctx.translate(960, y);
  for (let i = 0; i < 5; i++) { const x = (i - 2) * 190, on = i < lv;
    ctx.fillStyle = 'rgba(10,6,20,0.8)'; ctx.beginPath(); ctx.roundRect(x - 85, -32, 170, 64, 14); ctx.fill();
    if (on) { if (cols[i]) ctx.fillStyle = cols[i]; else { const gg = ctx.createLinearGradient(x - 80, 0, x + 80, 0); for (let k = 0; k < 6; k++) gg.addColorStop(k / 5, `hsl(${(k * 60 + t * 400) % 360},100%,60%)`); ctx.fillStyle = gg; } ctx.beginPath(); ctx.roundRect(x - 78, -25, 156, 50, 10); ctx.fill(); }
    ctx.strokeStyle = '#fff6c0'; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(x - 85, -32, 170, 64, 14); ctx.stroke(); }
  ctx.restore();
}
// ---------- 台詞框（セリフ）：彩虹框＝最高期待度 ----------
function pcSerif(ctx, t, x, y, w, h, o = {}) {   // (x, y) 中心；o.reveal 打字
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = 'rgba(12,6,26,0.92)'; ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 26); ctx.fill();
  const rb = ctx.createLinearGradient(-w / 2, 0, w / 2, 0); for (let k = 0; k < 7; k++) rb.addColorStop(k / 6, `hsl(${(k * 55 + t * 300) % 360},100%,62%)`);
  ctx.strokeStyle = rb; ctx.lineWidth = 12; ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 26); ctx.stroke(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(-w / 2 + 10, -h / 2 + 10, w - 20, h - 20, 18); ctx.stroke();
  // 名字的頁籤
  ctx.font = "900 40px 'Noto Sans TC'"; const nw = Math.min(w - 120, ctx.measureText(P.name).width + 60);
  ctx.fillStyle = '#ff2a6a'; ctx.beginPath(); ctx.roundRect(-w / 2 + 30, -h / 2 - 34, nw, 62, 14); ctx.fill(); ctx.strokeStyle = '#fff6c0'; ctx.lineWidth = 3; ctx.stroke();
  fitText(ctx, P.name, -w / 2 + 30 + nw / 2, -h / 2 - 3, nw - 40, "900 40px 'Noto Sans TC'", '#ffffff', null, 0, 'center');
  if (o.box !== false) dbgBox(ctx, 'text', 'pc-name', -w / 2 + 30, -h / 2 - 34, -w / 2 + 30 + nw, -h / 2 + 28);
  if (P.msg) drawMsg(ctx, P.msg, 0, 14, w - 90, h - 80, { max: o.max ?? 56, min: 22, fill: '#ffffff', stroke: '#2a0a4a', lw: 7, reveal: o.reveal, box: o.box });
  else { const k = o.reveal === undefined ? 1 : clamp(o.reveal / 6); ctx.globalAlpha *= k; fitText(ctx, LX('thanks'), 0, 14, w - 120, "900 72px 'Noto Sans TC'", '#ffffff', '#2a0a4a', 10, 'center'); if (k >= 1 && o.box !== false) dbgBoxC(ctx, 'text', 'msg', 0, 14, w - 120, 80); }
  ctx.restore();
}
// ---------- 金額轉輪 ----------
function pcDrumParts() { return Array.from(P.amountText || '0'); }
function pcDigitIdx() { const out = []; pcDrumParts().forEach((ch, i) => { if (/[0-9]/.test(ch)) out.push(i); }); return out; }
// 第 j 個數字轉輪在時間 t 的「偏移」（0＝停在正確數字；正數＝還差幾格）
function pcReelOff(j, nd, t) {
  const T = PC_T, last = j === nd - 1;
  if (!last) { const e = nd - 1, st = PC_STOPS[e <= 1 ? 3 : Math.round(j * 3 / (e - 1))];   /* 停的時間固定四個點（音效是先算好的）：位數多就幾個一起停 */ if (t >= st) { const b = t - st; return b < 0.18 ? -Math.sin(b / 0.18 * Math.PI) * 0.12 : 0; } return (st - t) * 14 + 0.0001; }
  if (t < T.crawl) return (T.crawl - t) * 14 + 2.2;
  if (t < T.hold) return 2.2 - 1.75 * eo(lin(t, T.crawl, T.hold));   // 慢慢爬
  if (t < T.land) { const tw = t > T.land - 0.14 ? Math.sin((t - T.land + 0.14) / 0.14 * Math.PI * 3) * 0.06 : 0; return 0.45 + tw; }   // 停在半格，最後抖一下
  const b = t - T.land; return b < 0.2 ? -Math.sin(b / 0.2 * Math.PI) * 0.16 : 0;
}
function pcDrums(ctx, t, x, y, maxW, o = {}) {   // (x, y) 中心；o.tt 轉輪用的時間（結尾固定停好）
  const parts = pcDrumParts(), digits = pcDigitIdx(), nd = digits.length, RW = 130, RH = 190, GAP = 12, tt = o.tt ?? t;
  ctx.save(); ctx.font = "150px 'Dela Gothic One'";
  const ws = parts.map((ch) => (/[0-9]/.test(ch) ? RW : Math.max(40, ctx.measureText(ch).width * 0.82))), tw = ws.reduce((a, b) => a + b + GAP, -GAP), sc = Math.min(o.sc ?? 1, maxW / tw);
  ctx.translate(x, y); ctx.scale(sc, sc);
  let cx = -tw / 2;
  parts.forEach((ch, i) => {
    const w = ws[i], mid = cx + w / 2; cx += w + GAP;
    if (!/[0-9]/.test(ch)) { ctx.save(); ctx.font = "120px 'Dela Gothic One'"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#3a0010'; ctx.lineWidth = 16; ctx.strokeText(ch, mid, 6); ctx.fillStyle = '#fff6c0'; ctx.fillText(ch, mid, 6); ctx.restore(); return; }
    const j = digits.indexOf(i), target = Number(ch), off = pcReelOff(j, nd, tt), v = target + off, fl = Math.floor(v), stopped = Math.abs(off) < 0.2 && tt > (j === nd - 1 ? PC_T.land : PC_T.stop0);
    ctx.save(); ctx.beginPath(); ctx.roundRect(mid - w / 2, -RH / 2, w, RH, 18); const bg = ctx.createLinearGradient(0, -RH / 2, 0, RH / 2); bg.addColorStop(0, '#2a0010'); bg.addColorStop(0.5, '#7a0020'); bg.addColorStop(1, '#2a0010'); ctx.fillStyle = bg; ctx.fill(); ctx.clip();
    ctx.font = "150px 'Dela Gothic One'"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const blur = Math.abs(off) > 3;   // 高速轉的時候字拉長、變淡（假的動態模糊）
    for (let k = fl - 1; k <= fl + 2; k++) { const yy = (v - k) * RH + 8, d = ((k % 10) + 10) % 10, gg = ctx.createLinearGradient(0, yy - 70, 0, yy + 70); gg.addColorStop(0, '#ffffff'); gg.addColorStop(0.5, '#fff2a0'); gg.addColorStop(1, '#ffb000');
      ctx.save(); ctx.translate(mid, yy); if (blur) { ctx.scale(1, 1.6); ctx.globalAlpha = 0.55; } ctx.fillStyle = gg; ctx.fillText(String(d), 0, 0); ctx.restore(); }
    const sh = ctx.createLinearGradient(0, -RH / 2, 0, RH / 2); sh.addColorStop(0, 'rgba(0,0,0,0.7)'); sh.addColorStop(0.28, 'rgba(0,0,0,0)'); sh.addColorStop(0.72, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,0.7)'); ctx.fillStyle = sh; ctx.fillRect(mid - w / 2, -RH / 2, w, RH); ctx.restore();
    ctx.save(); ctx.lineWidth = 8; const reach = o.reach && j === nd - 1 && !stopped; ctx.strokeStyle = stopped ? '#ffe14a' : reach ? `hsl(${(t * 900) % 360},100%,62%)` : '#6a3a4a'; if (stopped || reach) { ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = 24; }
    ctx.beginPath(); ctx.roundRect(mid - w / 2, -RH / 2, w, RH, 18); ctx.stroke(); ctx.restore();
  });
  if (o.box !== false) dbgBox(ctx, 'text', 'amount', -tw / 2, -RH / 2, tw / 2, RH / 2);
  ctx.restore();
  return tw * sc;
}
function v2PcPre(ctx, t) {
  const T = PC_T;
  // 0～0.7：整個畫面突然暗掉，「！」閃兩下
  if (t < T.step0) {
    const a = eo(lin(t, 0, 0.12)); ctx.fillStyle = `rgba(4,2,10,${0.92 * a})`; ctx.fillRect(-80, -80, W + 160, H + 160);
    if (t > T.bang) { const k = lin(t, T.bang, T.bang + 0.1), on = t < 0.4 || t > 0.5; if (on) wordV2(ctx, '!', 960, 520, k, { s: 2.4, big: 3, fill: '#ff2a4a', stroke: '#2a0008', rot: 0 }); }
    return;
  }
  // 0.7～3.1：ステップアップ（每 0.46 秒升一段，新的一段從右邊斜斜切進來）
  if (t < T.serif) {
    const si = Math.min(4, Math.floor((t - T.step0) / T.stepGap)), l = t - T.step0 - si * T.stepGap, S = PC_STEPS[si], pk = decay(l, [[0, 1]], 9), hs = hitStop(l, [0.08], 0.06);
    ctx.save(); camV2(ctx, 960, 520, 1.02 + pk * 0.05 + (si === 4 ? 0.04 * lin(t, T.step0 + 4 * T.stepGap, T.serif) : 0)); shakeAt(ctx, hs + t, pk * (8 + si * 5));
    if (si > 0 && l < 0.12) { pcStepBG(ctx, t, PC_STEPS[si - 1]); ctx.save(); const k = eo5(l / 0.12); ctx.beginPath(); ctx.moveTo(W + 200 - k * (W + 700), -80); ctx.lineTo(W + 200, -80); ctx.lineTo(W + 200, H + 80); ctx.lineTo(W + 200 - k * (W + 700) - 400, H + 80); ctx.closePath(); ctx.clip(); pcStepBG(ctx, t, S); ctx.restore(); }
    else pcStepBG(ctx, t, S);
    ctx.save(); ctx.globalAlpha = 0.9; fitText(ctx, `STEP ${si + 1}`, 120, 170, 420, "86px 'Dela Gothic One'", '#ffffff', '#1a0838', 16, 'left'); ctx.restore();
    pcWord(ctx, S.word, 960, 470, lin(l, 0.02, 0.14), { s: 1.35 + si * 0.08, big: 2.4, fill: S.fill, stroke: S.stroke, plate: S.plate, rot: -0.05, maxW: 1700, t });
    pcMeter(ctx, t, si + 1, 900);
    ctx.restore();
    if (l < 0.07) flash(ctx, (1 - l / 0.07) * (0.25 + si * 0.08), '#ffffff');
    return;
  }
  // 3.1～5.85：セリフ予告（角色特寫從左邊切進來，留言打在彩虹台詞框裡）
  if (t < T.drum) {
    const l = t - T.serif, k = eo5(lin(l, 0, 0.3)), pk = decay(l, [[0, 0.8]], 10), n = msgLen() || 6;
    ctx.save(); camV2(ctx, 960, 540, 1.02 + pk * 0.04 + 0.03 * lin(t, T.serif, T.drum)); shakeAt(ctx, t, pk * 14);
    rainbowBG2(ctx, t * 2.2, 560, 380); ctx.fillStyle = 'rgba(20,6,40,0.25)'; ctx.fillRect(-80, -80, W + 160, H + 160);
    if (GIRL) { const gh = 2100, [fx, fy] = facePos(0, 0, gh); girlV2(ctx, 520 - fx - (1 - k) * 900, 300 - fy + gh / 2 - gh / 2 + Math.sin(t * 2.1) * 6, gh, t, { rot: 0 }); }
    fitText(ctx, 'MESSAGE', 1880, 110, 420, "70px 'Dela Gothic One'", '#ffffff', '#1a0838', 14, 'right');
    const sk = eo5(lin(l, 0.12, 0.38)); ctx.save(); ctx.translate(0, (1 - sk) * 500); pcSerif(ctx, t, 1060, 790, 1480, 400, { max: 70, reveal: n * lin(t, T.type0, T.type1), box: sk >= 1 }); ctx.restore();
    ctx.restore();
    if (l < 0.08) flash(ctx, (1 - l / 0.08) * 0.5, '#ffffff');
    return;
  }
  // 5.85～8.3：金額轉輪（リーチ → 最後一位停在半格 → 抖一下落定 → 確定）
  const l = t - T.drum, pk = decay(t, [[T.drum, 0.6], [T.crawl, 0.4], [T.land, 1.2], [T.kaku, 0.8]], 10), hs = hitStop(t, [T.land], 0.08), tense = lin(t, T.crawl, T.hold);
  ctx.save(); camV2(ctx, 960, 540, 1.02 + pk * 0.05 + 0.1 * eio(tense) * (t < T.land ? 1 : 0)); shakeAt(ctx, hs, pk * 24);
  if (t < T.land) { const bg = ctx.createRadialGradient(960, 540, 0, 960, 540, 1300); bg.addColorStop(0, '#5a0a30'); bg.addColorStop(1, '#08020e'); ctx.fillStyle = bg; ctx.fillRect(-80, -80, W + 160, H + 160);
    speedLines(ctx, 960, 540, 70, 420, `rgba(255,${Math.round(120 + 120 * tense)},120,${0.3 + 0.3 * tense})`, Math.floor(t * 30), 0, 1); }
  else { kirinBG(ctx, t); ctx.save(); ctx.globalAlpha = 0.4; rainbowBG2(ctx, t * 2.2, 960, 540); ctx.restore(); }
  pcDrums(ctx, t, 960, 540, 1500, { reach: t > T.crawl - 0.1, box: false, sc: 1.25 });
  pcSerif(ctx, t, 960, 880, 1560, 250, { max: 46 });   // 台詞框縮小留在下方：留言從 3.1 秒一路看得到（不然轉輪這段留言會消失三秒）
  if (t > T.crawl - 0.1 && t < T.land) pcWord(ctx, 'リーチ!!', 960, 220, lin(t, T.crawl - 0.1, T.crawl + 0.02), { s: 1.15, fill: '#ff3a6a', stroke: '#2a0010', rot: -0.04, beat: Math.sin(t * 18) * 0.03, box: false });
  if (t >= T.kaku) pcWord(ctx, '確定!!', 960, 220, lin(t, T.kaku, T.kaku + 0.1), { s: 1.3, big: 3, fill: 'rainbow', stroke: '#2a0a00', plate: '#1a0800', rot: -0.04, t });
  ctx.restore();
  if (t >= T.land && t < T.land + 0.1) flash(ctx, (1 - (t - T.land) / 0.1) * 0.6, '#fff6c0');
}
function v2PcFin(ctx, m, t) {
  const T0 = 0.45, hits = [[0, 1.1], [T0, 0.9], [0.95, 0.6]]; for (let b = 1.3; b < 4.5; b += 0.4) hits.push([b, 0.3]);
  const pk = decay(m, hits, 12), RXc = 1390;
  ctx.save(); camV2(ctx, CX, CY, 1.014 + pk * 0.045 + Math.min(m, 4) * 0.004); shakeAt(ctx, t, 3 + pk * 28);
  kirinBG(ctx, t); ctx.save(); ctx.globalAlpha = 0.55; rainbowBG2(ctx, t * 2.2, 560, 420); ctx.restore();
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; godRays(ctx, 560, 420, 18, 'rgba(255,255,255,0.18)', t * 0.4, 2100, 0.4, 16); ctx.restore();
  coinFountain(ctx, m, 0.05, 3.4, 160);
  // 左：角色特寫（臉在左上三分之一）
  const gk = lin(m, 0.06, 0.4);
  if (gk > 0 && GIRL) { const e = eo5(gk), gh = 1900 * (1 + pk * 0.016), [fx, fy] = facePos(0, 0, gh); girlV2(ctx, 520 - fx - (1 - e) * 1000, 400 - fy + Math.sin(t * 2.1) * 6, gh, t, { rot: -0.01 }); }
  // 右：標題 → 台詞框 → 金額轉輪
  if (m >= T0) slamFx(ctx, RXc, 270, m - T0);
  heroTitle(ctx, t, RXc, 270, lin(m, T0, T0 + 0.18), { maxW: 860, rot: -0.05, pk, depth: 16, s: 0.9 });
  const sk = eo5(lin(m, T0 + 0.25, T0 + 0.5)); ctx.save(); ctx.translate((1 - sk) * 1100, 0); pcSerif(ctx, t, RXc, 560, 860, 290, { max: 46, box: sk >= 1 }); ctx.restore();
  const dk = eo5(lin(m, T0 + 0.5, T0 + 0.72)); if (dk > 0) { ctx.save(); ctx.translate(RXc, 830); ctx.scale(mixv(1.8, 1, dk) * (1 + pk * 0.04), mixv(1.8, 1, dk) * (1 + pk * 0.04)); ctx.globalAlpha *= dk; pcDrums(ctx, t, 0, 0, 860, { tt: 99, sc: 0.85, box: dk >= 1 }); ctx.restore(); }
  mascotV2(ctx, t, lin(m, T0 + 0.75, T0 + 1.05), 830, 845, 240);
  ctx.restore();
  confetti(ctx, m, 0.05, 180, ['#ffe27a', '#fff6c0', '#ffffff', '#ff5aa5', '#5ad8ff'], 9);
  const e = 1 - eo5(lin(m, T0 + 0.2, T0 + 0.45)); if (m > T0 + 0.2) { tickerBand(ctx, t, 92 - e * 180, -1); tickerBand(ctx, t, H - 92 + e * 180, 1); }
  ctx.save(); ctx.globalAlpha = lin(m, 0, 0.25); ledFrame(ctx, t); ctx.restore();
  if (m >= T0) flash(ctx, (1 - lin(m, T0, T0 + 0.1)) * 0.32, '#fff6d0');
}
function v2Pachi4(ctx, t) { runV2(ctx, t, { T: PC_T.boom, cutA: 0.85, exit: 0.55, exitKind: 'whipR', pre: v2PcPre, fin: v2PcFin }); }
VARS.d4[2] = { name: '激熱斗內', fn: v2Pachi4, dur: PC_T.dur };

// ---------- 柏青哥的大字（取代 wordV2）：筆畫多的字（超、激、柄、確）描邊太粗會把字裡的空隙填死，看起來一團白 ----------
// 做法：立體厚度用「填色」往右下疊（不用描邊）、外框細、白邊更細；字面一律用漸層色，不用白字配白邊；o.plate 在字後面墊深色底（背景太花時）
function pcWord(ctx, txt, x, y, k, o = {}) {
  if (k <= 0) return; const s = (o.s ?? 1) * slamK(k, o.big ?? 2.2, 1.6) * (1 + (o.beat ?? 0));
  ctx.save(); ctx.translate(x, y); ctx.rotate(o.rot ?? -0.05); ctx.scale(s, s);
  ctx.font = "150px 'Dela Gothic One', 'Noto Sans TC'"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  const tw = ctx.measureText(txt).width; if (o.maxW) { const f = Math.min(1, o.maxW / ((tw + 60) * (o.s ?? 1))); ctx.scale(f, f); }
  if (o.plate) { ctx.save(); ctx.globalAlpha *= 0.82; ctx.fillStyle = o.plate; ctx.beginPath(); ctx.roundRect(-tw / 2 - 50, -112, tw + 100, 224, 40); ctx.fill(); ctx.restore(); }
  const dark = o.stroke || '#2a0a10';
  ctx.fillStyle = dark; for (let i = 10; i >= 1; i--) ctx.fillText(txt, i * 1.2, i * 1.8);   // 立體厚度
  ctx.strokeStyle = dark; ctx.lineWidth = 14; ctx.strokeText(txt, 0, 0);
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 5; ctx.strokeText(txt, 0, 0);
  let fill = o.fill; if (Array.isArray(fill)) { const gr = ctx.createLinearGradient(0, -70, 0, 70); fill.forEach((c, i) => gr.addColorStop(i / (fill.length - 1), c)); fill = gr; }
  else if (fill === 'rainbow') { const gr = ctx.createLinearGradient(-tw / 2, 0, tw / 2, 0); for (let i = 0; i < 7; i++) gr.addColorStop(i / 6, `hsl(${(i * 52 + (o.t || 0) * 260) % 360},100%,60%)`); fill = gr; }
  ctx.fillStyle = fill || '#ffe14a'; ctx.fillText(txt, 0, 0);
  ctx.save(); ctx.beginPath(); ctx.rect(-2000, -95, 4000, 70); ctx.clip(); ctx.globalAlpha *= 0.35; ctx.fillStyle = '#fff'; ctx.fillText(txt, 0, 0); ctx.restore();   // 上半部高光
  ctx.restore();
}

// ======================= 斗內 d1～d4・演唱會 =======================
// 同一個主題一路升級上去（金額越小越短、越輕、越不擋畫面）：
//   d1 小螢幕（5 秒）：左下角一台小 LED 螢幕彈出來，打出留言與金額，飄幾顆愛心。只佔角落。
//   d2 應援橫幅（6.5 秒）：下方三分之一升起一排觀眾螢光棒＋一條 LED 應援橫幅，左右光柱、小紙帶炮。
//   d3 大螢幕（8 秒）：直播畫面只壓暗（不全蓋），中央大螢幕升起打出留言；紙帶炮、追光、觀眾。還沒有角色。
//   d4 全場起立（13 秒，51_d4_concert.js）：追光收束、全場起立。
// 配樂一樣是 170 BPM（CC_T.P），各級的第一拍時間寫在常數裡，音效對同一個時間。
const CX_T = {
  d1: { dur: 5.0, in: 0.0, on: 0.35, type0: 0.65, type1: 2.2, amt: 2.3, beat: 0.6 },
  d2: { dur: 6.5, up: 0.0, tape: 0.55, type0: 0.85, type1: 2.9, amt: 3.0, beat: 0.55 },
  d3: { dur: 8.0, lift: 0.3, on: 0.9, type0: 1.25, type1: 3.5, amt: 3.6, boom: 4.0, beat: 0.9 },
};
function cxTitlePill(ctx, x, y, k, o = {}) {   // 小標題（d1、d2 用）：粉紅底帶＋白字，跳出來
  if (k <= 0) return; const s = (k < 1 ? eback(k, 2.2) : 1) * (o.s ?? 1);
  ctx.save(); ctx.translate(x, y); ctx.rotate(o.rot ?? -0.04); ctx.scale(s, s);
  ctx.font = titleFont(CFG.title).replace('200px', '64px'); const tw = Math.min(o.maxW ?? 640, ctx.measureText(CFG.title).width);
  ctx.fillStyle = '#ff3d8b'; ctx.beginPath(); ctx.roundRect(-20, -46, tw + 40, 92, 20); ctx.fill(); ctx.strokeStyle = '#fff6c0'; ctx.lineWidth = 4; ctx.stroke();
  fitText(ctx, CFG.title, 0, 2, o.maxW ?? 640, titleFont(CFG.title).replace('200px', '64px'), '#ffffff', '#5a0030', 10, 'left');
  if (k >= 1) dbgBox(ctx, 'text', 'title', -20, -46, tw + 20, 46);
  ctx.restore();
}
// ---------------- d1 小螢幕 ----------------
function v2CxD1(ctx, t) {
  const T = CX_T.d1, D = T.dur, P = CC_T.P, inK = eback(lin(t, T.in, T.in + 0.4), 1.4), out = ei(lin(t, D - 0.5, D - 0.05)), n = msgLen() || 6, bt = beatK(t, T.beat, P * 2);
  ctx.save(); ctx.translate(-(1 - inK) * 820 - out * 820, 0);
  const JX = 400, JY = 862, JW = 660, sc = 1 + bt * 0.012;
  ctx.save(); ctx.translate(JX, JY); ctx.scale(sc, sc); ctx.translate(-JX, -JY);
  ccJumbo(ctx, t, JX, JY, JW, { open: lin(t, T.on, T.on + 0.25), reveal: n * lin(t, T.type0, T.type1), amt: lin(t, T.amt, T.amt + 0.25), chase: Math.max(0, beatN(t, T.beat, P)), box: true });
  ctx.restore();
  cxTitlePill(ctx, 76, 640, lin(t, 0.25, 0.45), { maxW: 600 });
  if (t > 0.9) joyFloat(ctx, t, 0.9, { x0: 80, x1: 720, y0: 680, rise: 280, n: 8, size: 22 });
  ctx.restore();
}
// ---------------- d2 應援橫幅 ----------------
function cxBanner(ctx, t, cx, cy, w, h, o = {}) {   // 寬版 LED 橫幅：上排標籤＋名字＋金額，下排留言
  ctx.save(); ctx.translate(cx, cy);
  ctx.fillStyle = '#05040c'; ctx.fillRect(-w / 2 - 16, -h / 2 - 16, w + 32, h + 32); ctx.strokeStyle = '#4a4466'; ctx.lineWidth = 5; ctx.strokeRect(-w / 2 - 16, -h / 2 - 16, w + 32, h + 32);
  const bg = ctx.createLinearGradient(0, -h / 2, 0, h / 2); bg.addColorStop(0, '#160a3a'); bg.addColorStop(1, '#2a0a3e'); ctx.fillStyle = bg; ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.3; for (let i = 0; i < 3; i++) ctx.drawImage(tintDot(['#ff4aa0', '#3a8cff', '#ffb43a'][i]), Math.sin(t * 0.8 + i * 2) * w * 0.35 - 300, -300, 600, 600); ctx.restore();
  ctx.save(); ctx.globalAlpha = 0.6; ctx.drawImage(ccGrid(), -w / 2, -h / 2, w, h); ctx.restore();
  // 跑馬燈外框
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; const nb = 44; for (let i = 0; i < nb; i++) { const u = i / nb, on = ((i + (o.chase || 0)) % 4) < 2; ctx.globalAlpha = on ? 0.9 : 0.25; const col = ['#ff5ab0', '#5ad8ff', '#ffd24a', '#b07aff'][i % 4]; ctx.drawImage(tintDot(col), -w / 2 - 16 + u * (w + 32) - 12, -h / 2 - 28, 24, 24); ctx.drawImage(tintDot(col), w / 2 + 16 - u * (w + 32) - 12, h / 2 + 4, 24, 24); } ctx.restore();
  const top = -h / 2 + 40;
  fitText(ctx, LX('from', P.name), -w / 2 + 30, top, w * 0.55, "900 40px 'Noto Sans TC'", '#ffe9a8', null, 0, 'left');
  if (o.box !== false) dbgBox(ctx, 'text', 'bn-name', -w / 2 + 30, top - 24, -w / 2 + 30 + w * 0.55, top + 24);
  const ak = o.amt ?? 1; if (ak > 0) { ctx.save(); ctx.translate(w / 2 - 30, top + 2); const s2 = ak < 1 ? eback(ak, 2.2) : 1; ctx.scale(s2, s2); const gg = ctx.createLinearGradient(0, -36, 0, 36); gg.addColorStop(0, '#fffbe0'); gg.addColorStop(0.5, '#ffd21a'); gg.addColorStop(1, '#ff9a00'); fitText(ctx, P.amountText, 0, 0, w * 0.38, "64px 'Dela Gothic One'", gg, '#3a1400', 12, 'right'); ctx.restore(); if (ak >= 1 && o.box !== false) dbgBox(ctx, 'text', 'amount', w / 2 - 30 - w * 0.38, top - 34, w / 2 - 30, top + 34); }
  ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fillRect(-w / 2 + 30, top + 40, w - 60, 3);
  const my = (top + 48 + h / 2 - 14) / 2, mh = h / 2 - 14 - (top + 48);
  if (P.msg) drawMsg(ctx, P.msg, 0, my, w - 80, mh, { max: 46, min: 20, fill: '#ffffff', glow: 'rgba(160,200,255,0.6)', glowB: 10, reveal: o.reveal, box: o.box });
  else { const k = o.reveal === undefined ? 1 : clamp(o.reveal / 6); ctx.globalAlpha *= k; fitText(ctx, LX('thanks'), 0, my, w - 120, "900 56px 'Noto Sans TC'", '#ffffff', null, 0, 'center'); if (k >= 1 && o.box !== false) dbgBoxC(ctx, 'text', 'msg', 0, my, w - 120, 60); }
  ctx.restore();
}
function v2CxD2(ctx, t) {
  const T = CX_T.d2, D = T.dur, P = CC_T.P, up = 1 - eo5(lin(t, T.up, T.up + 0.5)), out = ei(lin(t, D - 0.5, D - 0.05)), n = msgLen() || 6, bt = beatK(t, T.beat, P * 2), bn = Math.max(0, beatN(t, T.beat, P));
  ctx.save(); ctx.translate(0, (up + out) * 520);
  // 下方一層淡淡的舞台光，讓橫幅跟直播畫面分開（只在下半部）
  const hz = ctx.createLinearGradient(0, 560, 0, H); hz.addColorStop(0, 'rgba(40,10,70,0)'); hz.addColorStop(1, 'rgba(40,10,70,0.75)'); ctx.fillStyle = hz; ctx.fillRect(-80, 560, W + 160, H - 480);
  for (const [x, a0] of [[120, -0.35], [1800, 0.35]]) ccBeam(ctx, x, 1100, x + Math.sin(t * 1.5 + a0 * 6) * 260 + a0 * -900, 420, 30, 220, 0.5, a0 < 0 ? '255,90,176' : '90,216,255');
  silverTapes(ctx, t, T.tape, { n: 40, gold: true, from: [[60, 1100, -1.25], [1860, 1100, -1.9]] });
  ccCrowd(ctx, t, 985, 0.85, (i) => [330, 200, 46, 280][(i + bn) % 4], (i) => beatK(t + (i % 2) * P, T.beat, P * 2) * 22);
  const by = 830, bk = eback(lin(t, 0.2, 0.55), 1.3);
  ctx.save(); ctx.translate(960, by); ctx.scale(1, bk); ctx.translate(-960, -by);
  cxBanner(ctx, t, 960, by, 1260, 250, { reveal: n * lin(t, T.type0, T.type1), amt: lin(t, T.amt, T.amt + 0.25), chase: bn, box: bk >= 1 && t > 0.6 });
  ctx.restore();
  cxTitlePill(ctx, 350, 640, lin(t, 0.45, 0.65), { maxW: 760, s: 1 + bt * 0.03 });
  if (t > 1.0) { joyFloat(ctx, t, 1.0, { x0: 40, x1: 300, y0: 980, rise: 400, n: 7 }); joyFloat(ctx, t + 0.4, 1.0, { x0: 1620, x1: 1880, y0: 980, rise: 400, n: 7 }); }
  ctx.restore();
}
// ---------------- d3 大螢幕 ----------------
function v2CxD3Scene(ctx, t) {
  const T = CX_T.d3, P = CC_T.P, n = msgLen() || 6, bt = beatK(t, T.beat, P * 2), bn = Math.max(0, beatN(t, T.beat, P)), app = eo(lin(t, 0, 0.35));
  const pk = decay(t, [[T.on, 0.4], [T.boom, 1.0], [T.boom + 0.5, 0.4]], 11);
  ctx.save(); ctx.globalAlpha = app;
  // 直播畫面只壓暗＋一團紫光（中量：不整個蓋掉）
  dimBG(ctx, 1, [960, 460, 1100, 'rgba(120,40,200,0.45)']);
  ctx.save(); camV2(ctx, 960, 540, 1.01 + pk * 0.03 + bt * 0.01); shakeAt(ctx, t, pk * 14);
  ccWash(ctx, t, 0.7 * lin(t, T.on, T.on + 0.4), bn); lasersV2(ctx, t, 7, 0.25 * lin(t, T.boom, T.boom + 0.3));
  if (t > T.boom) for (const [sx, tx] of [[300, 760], [1620, 1160]]) ccBeam(ctx, sx, -40, tx, 640, 36, 320, 0.55 * lin(t, T.boom, T.boom + 0.15));
  silverTapes(ctx, t, T.boom, { gold: true, n: 60, from: [[200, 1100, -1.45], [700, 1100, -1.6], [1220, 1100, -1.55], [1720, 1100, -1.7]] });
  const lift = 1 - eo5(lin(t, T.lift, T.lift + 0.55));
  ccJumbo(ctx, t, 960, 420 + lift * 700, 1000, { open: lin(t, T.on, T.on + 0.3), reveal: n * lin(t, T.type0, T.type1), amt: lin(t, T.amt, T.amt + 0.25), pk, chase: bn, box: lift <= 0 });
  ccCrowd(ctx, t, 985, 0.9, (i) => (t > T.boom ? (Math.floor(t * 2.2 + i * 0.25) % 2 ? 46 : 330) : [330, 200, 280][i % 3]), (i) => beatK(t + (i % 2) * P, T.beat, P * 2) * 24);
  if (t >= T.boom + 0.15) slamFx(ctx, 960, 862, t - T.boom - 0.15);
  heroTitle(ctx, t, 960, 862, lin(t, T.boom + 0.15, T.boom + 0.33), { maxW: 1100, rot: -0.03, pk, depth: 14, s: 0.74 });
  ctx.restore();
  if (t > T.boom) { joyFloat(ctx, t, T.boom, { x0: 20, x1: 330, y0: 1060, rise: 620, n: 10 }); joyFloat(ctx, t + 0.6, T.boom, { x0: 1590, x1: 1900, y0: 1060, rise: 620, n: 10 }); }
  ctx.restore();
  if (t >= T.boom && t < T.boom + 0.1) flash(ctx, (1 - (t - T.boom) / 0.1) * 0.35, '#fff6d0');
}
function v2CxD3(ctx, t) { runV2(ctx, t, { T: 1e9, exit: 0.55, exitKind: 'crt', pre: v2CxD3Scene }); }
VARS.d1[0] = { name: '小螢幕', fn: v2CxD1, dur: CX_T.d1.dur };
VARS.d2[0] = { name: '應援橫幅', fn: v2CxD2, dur: CX_T.d2.dur };
VARS.d3[0] = { name: '大螢幕', fn: v2CxD3, dur: CX_T.d3.dur };

// ======================= 斗內 d4・主題 3「緊急快報」（2026-11-26） =======================
// 直播畫面被「插播」：訊號撕裂 → 雪花跳台（彩條、藍畫面）→ 垂直同步沒鎖好捲上來的新聞片頭 → 白斜條轉場進新聞棚。
// 新聞棚是原創節目（不是任何真實電視台）：主播（角色）在左，右邊上「觀眾留言」卡、下「斗內指數」股價面板，
// 下方速報條放名字、最底跑馬燈。金額像股價一樣一位一位跳動定格、線圖一路往上；
// 爆開：線圖衝破面板、號外滿天飛、紅色警示燈轉起來、標題砸下。最後映像管關機。
const NW_T = { snow: 0.42, flips: [0.62, 0.84, 1.06], open: 1.28, wipe0: 2.16, wipe1: 2.44, studio: 2.3, head0: 2.62, head1: 3.0, card: 3.15, type0: 3.4, type1: 5.55,
  stock: 5.7, roll0: 5.9, roll1: 7.1, boom: 7.5, dur: 13.0 };
const NW_CARD = { x: 1000, y: 196, w: 860, h: 336 }, NW_STOCK = { x: 1000, y: 556, w: 860, h: 222 };
function nwFont(px) { const l = curLang(); return `900 ${px}px ${l === 'zh-CN' ? "'Noto Sans SC'" : l === 'ja' ? "'Noto Sans JP'" : l === 'ko' ? "'Noto Sans KR'" : "'Noto Sans TC'"}`; }
function nwHead() { return LX('sub1Don', P.name) + (curLang() === 'en' ? '!' : '！'); }
function nwUpCol() { return curLang() === 'en' ? '#33f08a' : '#ff4b5c'; }   // 股價「漲」的顏色：英文用綠，其他語言用紅
// 先照全文量好縮放，再畫目前打出來的部分（打字時字不會一直變大變小）
function nwFitDraw(ctx, full, shown, x, y, maxW, font, fill, align = 'left', box = null) {
  ctx.save(); ctx.font = font; const fw = ctx.measureText(full).width, s = Math.min(1, maxW / Math.max(1, fw)), px = parseFloat(font.match(/(\d+)px/)[1]);
  ctx.translate(x, y); ctx.scale(s, s); ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillStyle = fill; ctx.fillText(shown, 0, px * 0.04);
  if (box) { const x0 = align === 'left' ? 0 : align === 'right' ? -fw : -fw / 2; dbgBox(ctx, 'text', box, x0, -px * 0.55, x0 + fw, px * 0.55); }
  ctx.restore(); return fw * s;
}

// ---------- 訊號：撕裂、雪花、彩條、頻道顯示、掃描線 ----------
let _nwSnow = null;
function nwSnowFrames() {
  if (_nwSnow) return _nwSnow; _nwSnow = [];
  for (let f = 0; f < 4; f++) {
    const c = mk(384, 216), x = c.getContext('2d'), im = x.createImageData(384, 216), d = im.data;
    for (let i = 0; i < 384 * 216; i++) { const v = Math.floor(R(i, f * 7 + 3) * 235) + 10; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
    x.putImageData(im, 0, 0); _nwSnow.push(c);
  }
  return _nwSnow;
}
function nwSnow(ctx, t, a) {
  ctx.save(); ctx.globalAlpha *= a; ctx.imageSmoothingEnabled = false; ctx.drawImage(nwSnowFrames()[Math.floor(t * 30) % 4], 0, 0, W, H);
  const by = (t * 760) % (H + 240) - 120; ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fillRect(0, by, W, 110); ctx.restore();
}
function nwTear(ctx, t, k) {   // 訊號撕裂：橫向錯位的色條＋方塊殘片（只畫自己的圖層，不動直播畫面）
  if (k <= 0) return; const f = Math.floor(t * 30); ctx.save();
  ctx.fillStyle = `rgba(0,0,0,${0.3 * k})`; ctx.fillRect(0, 0, W, H);
  const n = Math.round(3 + k * 16), cols = ['255,40,110', '40,230,255', '255,255,255', '20,10,40', '255,230,60'];
  for (let i = 0; i < n; i++) { const r = f * 31 + i, y = R(r, 1) * H, h = 4 + R(r, 2) * (14 + 70 * k), x = (R(r, 3) - 0.5) * 300 * k;
    ctx.fillStyle = `rgba(${cols[Math.floor(R(r, 4) * 5)]},${0.25 + 0.55 * k * R(r, 5)})`; ctx.fillRect(x, y, W, h); }
  for (let i = 0; i < Math.round(k * 22); i++) { const r = f * 17 + i;
    ctx.fillStyle = ['rgba(255,0,90,0.6)', 'rgba(0,255,220,0.55)', 'rgba(255,255,255,0.7)', 'rgba(0,0,0,0.8)'][i % 4]; ctx.fillRect(R(r, 6) * W, R(r, 7) * H, 30 + R(r, 8) * 220, 10 + R(r, 9) * 50); }
  ctx.restore();
}
function nwBars(ctx) {   // 測試彩條
  const cols = ['#c0c0c0', '#c0c000', '#00c0c0', '#00c000', '#c000c0', '#c00000', '#0000c0'], c2 = ['#0000c0', '#131313', '#c000c0', '#131313', '#00c0c0', '#131313', '#c0c0c0'], bw = W / 7;
  for (let i = 0; i < 7; i++) { ctx.fillStyle = cols[i]; ctx.fillRect(i * bw, 0, bw + 1, H * 0.68); ctx.fillStyle = c2[i]; ctx.fillRect(i * bw, H * 0.68, bw + 1, H * 0.08); }
  ctx.fillStyle = '#0a0a0a'; ctx.fillRect(0, H * 0.76, W, H * 0.24); ctx.fillStyle = '#f2f2f2'; ctx.fillRect(W * 0.18, H * 0.76, W * 0.16, H * 0.24);
}
function nwOSD(ctx, txt, a) {   // 映像管電視的綠色頻道數字
  if (a <= 0) return; ctx.save(); ctx.globalAlpha *= a; ctx.font = "110px 'Dela Gothic One'"; ctx.textAlign = 'right'; ctx.textBaseline = 'top';
  ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillText(txt, W - 62, 64); ctx.fillStyle = '#5dff7a'; ctx.fillText(txt, W - 70, 56); ctx.restore();
}
let _nwScan = null;
function nwScanlines(ctx, a) {   // 掃描線＋暗角（電視的質感）
  if (a <= 0) return; if (!_nwScan) { _nwScan = mk(4, 4); const x = _nwScan.getContext('2d'); x.fillStyle = 'rgba(0,0,0,0.5)'; x.fillRect(0, 2, 4, 2); }
  ctx.save(); ctx.globalAlpha *= a; ctx.fillStyle = ctx.createPattern(_nwScan, 'repeat'); ctx.fillRect(0, 0, W, H);
  const vg = ctx.createRadialGradient(CX, CY, H * 0.5, CX, CY, H * 1.08); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.6)'); ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H); ctx.restore();
}
function nwIntro(ctx, t) {
  const T = NW_T;
  if (t < T.snow) { const k = eio(lin(t, 0, T.snow)); nwTear(ctx, t, k); nwScanlines(ctx, k * 0.5); return; }
  const ch = T.flips.filter((x) => t >= x).length, flip = T.flips.some((x) => t >= x && t < x + 0.13);
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  if (flip && ch === 1) nwBars(ctx);
  else if (flip && ch === 2) { ctx.fillStyle = '#1636c8'; ctx.fillRect(0, 0, W, H); ctx.font = "90px 'Dela Gothic One'"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.fillText('NO SIGNAL', CX, CY); }
  else nwSnow(ctx, t, 1);
  nwTear(ctx, t, flip ? 0.2 : 0.4);
  nwOSD(ctx, 'CH ' + String(2 + ch).padStart(2, '0'), 1);
  nwScanlines(ctx, 0.7);
}

// ---------- 片頭：紅底、轉圈、白色帶子上的「速報」 ----------
function nwOpenerFrame(ctx, t) {
  const T = NW_T, q = t - T.open, bk = eo5(lin(q, 0.1, 0.42));
  const bg = ctx.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#c8001e'); bg.addColorStop(1, '#5a000c'); ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.globalAlpha = 0.12; ctx.fillStyle = '#fff'; ctx.translate(CX, CY); ctx.rotate(-0.45);
  for (let i = -16; i < 16; i++) ctx.fillRect(i * 150 + (q * 260) % 150, -1400, 64, 2800); ctx.restore();
  ctx.save(); ctx.translate(CX, CY); ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  for (let i = 0; i < 3; i++) { ctx.save(); ctx.rotate(q * (0.8 + i * 0.5) * (i % 2 ? -1 : 1)); ctx.lineWidth = 10 - i * 3; ctx.setLineDash([120 - i * 30, 40 + i * 20]); ctx.beginPath(); ctx.arc(0, 0, 330 + i * 140, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); }
  ctx.restore();
  // 白色帶子從左邊滑進來
  ctx.save(); ctx.translate(-(1 - bk) * W, 0);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, CY - 130, W, 230); ctx.fillStyle = '#0b1d48'; ctx.fillRect(0, CY + 100, W, 74);
  nwFitDraw(ctx, LX('nwFlash'), LX('nwFlash'), CX, CY - 14, 1500, nwFont(168), '#d0001c', 'center');
  nwFitDraw(ctx, LX('nwShow'), LX('nwShow'), CX, CY + 138, 1200, nwFont(46), '#ffffff', 'center');
  const sx = -400 + ((q * 1500) % (W + 800)); const sg = ctx.createLinearGradient(sx - 160, 0, sx + 160, 0); sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(0.5, 'rgba(255,255,255,0.55)'); sg.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = sg; ctx.fillRect(sx - 160, CY - 130, 320, 304);
  ctx.restore();
}
function nwOpener(ctx, t) {
  const roll = (1 - eo5(lin(t, NW_T.open, NW_T.open + 0.4))) * H * 0.55;   // 垂直同步沒鎖好：畫面從下面捲上來
  ctx.save(); ctx.translate(0, roll); nwOpenerFrame(ctx, t); ctx.restore();
  if (roll > 1) { ctx.save(); ctx.translate(0, roll - H - 40); nwOpenerFrame(ctx, t); ctx.restore(); ctx.fillStyle = '#000'; ctx.fillRect(0, roll - 40, W, 40); }
  nwOSD(ctx, 'CH 05', 1 - lin(t, NW_T.open + 0.5, NW_T.open + 0.8));
  nwTear(ctx, t, 0.25 * (1 - lin(t, NW_T.open, NW_T.open + 0.3)));
  nwScanlines(ctx, 0.35);
}
function nwWipe(ctx, x) {   // 白色斜條轉場（帶一條紅邊）
  ctx.save(); ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.moveTo(x - 260, 0); ctx.lineTo(x + 140, 0); ctx.lineTo(x - 60, H); ctx.lineTo(x - 460, H); ctx.fill();
  ctx.fillStyle = '#d80c2a'; ctx.beginPath(); ctx.moveTo(x + 140, 0); ctx.lineTo(x + 230, 0); ctx.lineTo(x + 30, H); ctx.lineTo(x - 60, H); ctx.fill(); ctx.restore();
}

// ---------- 新聞棚 ----------
function nwGlobe(ctx, cx, cy, r, rot, a) {   // 線框地球（慢慢轉）
  ctx.save(); ctx.globalAlpha *= a; ctx.strokeStyle = '#7fb2ff'; ctx.lineWidth = 3; ctx.translate(cx, cy);
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
  for (let i = -3; i <= 3; i++) { const la = i * Math.PI / 8, y = -r * Math.sin(la), rx = r * Math.cos(la); ctx.beginPath(); ctx.ellipse(0, y, rx, rx * 0.16, 0, 0, Math.PI * 2); ctx.stroke(); }
  for (let i = 0; i < 8; i++) { const lo = rot + i * Math.PI / 8, rx = Math.abs(r * Math.cos(lo)); ctx.beginPath(); ctx.ellipse(0, 0, rx, r, 0, 0, Math.PI * 2); ctx.stroke(); }
  ctx.restore();
}
function nwLogo(ctx, t, k) {   // 左上角：LIVE＋節目名
  if (k <= 0) return; ctx.save(); ctx.globalAlpha *= k; ctx.translate(-(1 - eo5(k)) * 500, 0);
  ctx.fillStyle = '#d80c2a'; ctx.fillRect(56, 40, 150, 64);
  ctx.fillStyle = Math.floor(t * 2) % 2 ? '#ffffff' : 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.arc(82, 72, 10, 0, Math.PI * 2); ctx.fill();
  nwFitDraw(ctx, 'LIVE', 'LIVE', 102, 72, 96, "40px 'Dela Gothic One'", '#ffffff', 'left');
  ctx.font = nwFont(38); const lw = Math.min(440, ctx.measureText(LX('nwShow')).width) + 44;
  ctx.fillStyle = 'rgba(8,22,60,0.92)'; ctx.fillRect(206, 40, lw, 64); ctx.fillStyle = '#ffcf1a'; ctx.fillRect(206, 100, lw, 4);
  nwFitDraw(ctx, LX('nwShow'), LX('nwShow'), 228, 72, 440, nwFont(38), '#ffffff', 'left', k >= 1 ? 'logo' : null);
  ctx.restore();
}
function nwCard(ctx, t, k, rev) {   // 觀眾留言卡（白底深字，新聞的投稿畫面）
  if (k <= 0) return; const C = NW_CARD, cx = C.x + C.w / 2, cy = C.y + C.h / 2, s = k < 1 ? eback(k, 1.6) : 1;
  ctx.save(); ctx.translate(cx, cy); ctx.scale(s, s); ctx.translate(-cx, -cy); ctx.globalAlpha *= clamp(k * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(C.x + 10, C.y + 12, C.w, C.h);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(C.x, C.y, C.w, C.h); ctx.fillStyle = '#0b1d48'; ctx.fillRect(C.x, C.y, C.w, 58); ctx.fillStyle = '#d80c2a'; ctx.fillRect(C.x, C.y + 58, C.w, 5);
  const ok = k >= 1;
  nwFitDraw(ctx, LX('nwMsg'), LX('nwMsg'), C.x + 24, C.y + 30, 330, nwFont(32), '#ffcf1a', 'left', ok ? 'card-label' : null);
  nwFitDraw(ctx, LX('from', P.name), LX('from', P.name), C.x + C.w - 24, C.y + 30, 420, nwFont(30), '#ffffff', 'right', ok ? 'card-from' : null);
  const my = C.y + 63 + (C.h - 63) / 2;
  if (P.msg) drawMsg(ctx, P.msg, cx, my, C.w - 70, C.h - 63 - 44, { max: 48, min: 22, fill: '#0b1d48', reveal: rev, box: ok });
  else { const tk = clamp(rev / 6); ctx.globalAlpha *= tk; nwFitDraw(ctx, LX('thanks'), LX('thanks'), cx, my, C.w - 100, nwFont(60), '#0b1d48', 'center', ok && tk >= 1 ? 'msg' : null); }
  ctx.restore();
}
function nwOdo(ctx, t, x, y, maxW, px, fill, box) {   // 金額像股價跳動：每一位數字亂跳，由左到右一位一位定住
  const T = NW_T, full = String(P.amountText || ''), ch = Array.from(full), dig = []; ch.forEach((c, i) => { if (c >= '0' && c <= '9') dig.push(i); });
  const shown = ch.map((c, i) => { const j = dig.indexOf(i); if (j < 0 || t >= T.roll0 + (T.roll1 - T.roll0) * (j + 1) / dig.length) return c; return String(Math.floor(R(Math.floor(t * 26), i + 3) * 10)); }).join('');
  ctx.save(); ctx.shadowColor = fill; ctx.shadowBlur = 18; nwFitDraw(ctx, full, shown, x, y, maxW, `${px}px 'Dela Gothic One'`, fill, 'left', box); ctx.restore();
}
function nwChartPts() { const pts = []; for (let i = 0; i < 28; i++) pts.push(0.08 + i / 27 * 0.72 + (R(i, 5) - 0.5) * 0.2 * (1 - i / 40)); return pts; }
const NW_PTS = nwChartPts();
function nwStock(ctx, t, k, pk) {   // 斗內指數面板：金額＋漲的箭頭＋一路往上的線圖
  if (k <= 0) return; const T = NW_T, S = NW_STOCK, up = nwUpCol();
  ctx.save(); ctx.translate((1 - eo5(k)) * 960, 0);
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(S.x + 10, S.y + 12, S.w, S.h);
  ctx.fillStyle = '#041026'; ctx.fillRect(S.x, S.y, S.w, S.h); ctx.strokeStyle = '#1d4fa8'; ctx.lineWidth = 4; ctx.strokeRect(S.x, S.y, S.w, S.h);
  ctx.save(); ctx.globalAlpha = 0.25; ctx.strokeStyle = '#1d4fa8'; ctx.lineWidth = 1.5; for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(S.x + 580, S.y + i * S.h / 4); ctx.lineTo(S.x + S.w - 20, S.y + i * S.h / 4); ctx.stroke(); } ctx.restore();
  nwFitDraw(ctx, LX('nwIndex'), LX('nwIndex'), S.x + 28, S.y + 40, 380, nwFont(30), '#8fb4ff', 'left', k >= 1 ? 'idx' : null);
  // 漲的三角形（閃）
  const on = t < T.roll0 || Math.floor(t * 3) % 2 === 0; ctx.fillStyle = up; ctx.globalAlpha *= on ? 1 : 0.35;
  ctx.beginPath(); ctx.moveTo(S.x + 470, S.y + 22); ctx.lineTo(S.x + 494, S.y + 58); ctx.lineTo(S.x + 446, S.y + 58); ctx.closePath(); ctx.fill(); ctx.globalAlpha /= on ? 1 : 0.35;
  if (t >= T.roll0) nwOdo(ctx, t, S.x + 28, S.y + 140, 530, 96, up, t >= T.roll1 && k >= 1 ? 'amount' : null);
  // 線圖
  const gx0 = S.x + 590, gx1 = S.x + S.w - 24, gy0 = S.y + 24, gy1 = S.y + S.h - 20, n = Math.max(2, Math.floor(NW_PTS.length * lin(t, T.roll0, T.roll1)));
  const P_ = (i) => [gx0 + (gx1 - gx0) * i / (NW_PTS.length - 1), gy1 - (gy1 - gy0) * NW_PTS[i]];
  if (t >= T.roll0) {
    ctx.save(); ctx.beginPath(); ctx.moveTo(gx0, gy1); for (let i = 0; i < n; i++) ctx.lineTo(...P_(i)); ctx.lineTo(P_(n - 1)[0], gy1); ctx.closePath();
    const fg = ctx.createLinearGradient(0, gy0, 0, gy1); fg.addColorStop(0, up + '88'); fg.addColorStop(1, up + '00'); ctx.fillStyle = fg; ctx.fill();
    ctx.beginPath(); for (let i = 0; i < n; i++) ctx[i ? 'lineTo' : 'moveTo'](...P_(i)); ctx.strokeStyle = up; ctx.lineWidth = 5; ctx.lineJoin = 'round'; ctx.shadowColor = up; ctx.shadowBlur = 12; ctx.stroke();
    const [ex, ey] = P_(n - 1); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(ex, ey, 7 + pk * 6, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }
  ctx.restore();
}
function nwSpike(ctx, t) {   // 爆開：線圖衝出面板、往右上飛出畫面
  const T = NW_T, q = lin(t, T.boom, T.boom + 0.32); if (q <= 0) return; const S = NW_STOCK, up = nwUpCol();
  const x0 = S.x + S.w - 24, y0 = S.y + S.h - 20 - (S.h - 44) * NW_PTS[NW_PTS.length - 1], x1 = mixv(x0, W + 60, eo5(q)), y1 = mixv(y0, -80, eo5(q));
  ctx.save(); ctx.strokeStyle = up; ctx.lineWidth = 12; ctx.lineCap = 'round'; ctx.shadowColor = up; ctx.shadowBlur = 30; ctx.globalAlpha *= 1 - lin(t, T.boom + 1.6, T.boom + 2.4);
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.stroke(); ctx.restore();
}
function nwLower(ctx, t, k, hk) {   // 速報條：紅色「速報」＋白底大字名字
  if (k <= 0) return; const y0 = 800, h = 130, ex = 60 + 1800 * eo5(k);
  ctx.save(); ctx.beginPath(); ctx.rect(56, y0 - 12, ex - 56, h + 24); ctx.clip();
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(70, y0 + 10, 1800, h);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(60, y0, 1800, h); ctx.fillStyle = '#d80c2a'; ctx.fillRect(60, y0, 250, h);
  ctx.fillStyle = Math.floor(t * 3) % 2 ? '#ffcf1a' : '#ffffff'; ctx.fillRect(60, y0, 250, 8);
  nwFitDraw(ctx, LX('nwFlash'), LX('nwFlash'), 185, y0 + h / 2, 216, nwFont(66), '#ffffff', 'center', k >= 1 ? 'flash' : null);
  const head = nwHead(), c = Array.from(head), shown = c.slice(0, Math.ceil(c.length * hk)).join('');
  nwFitDraw(ctx, head, shown, 340, y0 + h / 2, 1490, nwFont(74), '#0b1d48', 'left', hk >= 1 && k >= 1 ? 'headline' : null);
  ctx.restore();
}
function nwTicker(ctx, t, k) {   // 跑馬燈（裝飾：名字和留言都已經完整出現在上面）
  if (k <= 0) return; const y0 = 944, h = 64; ctx.save(); ctx.globalAlpha *= k;
  ctx.fillStyle = '#0a1d4a'; ctx.fillRect(0, y0, W, h); ctx.fillStyle = '#ffcf1a'; ctx.fillRect(0, y0, W, 4); ctx.fillRect(0, y0, 190, h);
  nwFitDraw(ctx, 'LIVE', 'LIVE', 95, y0 + h / 2 + 2, 150, "40px 'Dela Gothic One'", '#0a1d4a', 'center');
  ctx.beginPath(); ctx.rect(190, y0, W - 190, h); ctx.clip();
  const sep = '　・　', s = P.amountText + sep + nwHead() + (P.msg ? sep + P.msg : '') + sep; ctx.font = nwFont(36); ctx.textBaseline = 'middle'; ctx.fillStyle = '#ffffff';
  const tw = Math.max(400, ctx.measureText(s).width), off = ((t - NW_T.studio) * 260) % tw;
  for (let x = 210 - off; x < W; x += tw) ctx.fillText(s, x, y0 + h / 2 + 3);
  ctx.restore();
}
let _nwPaper = {};
function nwPaper() {   // 號外（每種語言一張）
  const l = curLang(); if (_nwPaper[l]) return _nwPaper[l];
  const c = mk(200, 270), x = c.getContext('2d');
  x.fillStyle = '#f4efe2'; x.fillRect(0, 0, 200, 270); x.strokeStyle = '#cfc6ae'; x.lineWidth = 3; x.strokeRect(1.5, 1.5, 197, 267);
  x.fillStyle = '#c4001c'; x.font = nwFont(78); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(LX('nwExtra'), 100, 66, 178);
  x.fillStyle = '#c4001c'; x.fillRect(12, 112, 176, 6);
  x.fillStyle = '#b5ac94'; x.fillRect(14, 132, 78, 64);
  for (let i = 0; i < 8; i++) { x.fillStyle = '#8f8772'; x.fillRect(i < 4 ? 102 : 14, 134 + (i < 4 ? i * 16 : 70 + (i - 4) * 16), i < 4 ? 84 : (i % 3 === 2 ? 110 : 172), 8); }
  return (_nwPaper[l] = c);
}
function nwPapers(ctx, q) {   // 爆開時號外從中間往外噴出畫面（1 秒內大多飛出去、2 秒內全部淡掉，不一直蓋住留言和金額）
  if (q < 0 || q > 2.0) return; const img = nwPaper();
  for (let i = 0; i < 18; i++) {
    const a = -Math.PI / 2 + (R(i, 41) - 0.5) * 3.4, v = 2600 + R(i, 42) * 2200, f = (1 - Math.exp(-1.6 * q)) / 1.6, sc = 0.7 + R(i, 46) * 0.55;
    const x = 960 + Math.cos(a) * v * f, y = 560 + Math.sin(a) * v * f + 320 * q * q, fl = Math.cos(q * (4 + R(i, 44) * 6) + i);
    if (y > H + 200 || x < -200 || x > W + 200) continue;
    ctx.save(); ctx.translate(x, y); ctx.rotate((R(i, 43) - 0.5) * 10 * q + R(i, 45) * 6); ctx.scale(Math.max(0.06, Math.abs(fl)) * sc, sc); ctx.globalAlpha *= 1 - lin(q, 1.3, 2.0);
    ctx.drawImage(img, -100, -135); if (fl < 0) { ctx.fillStyle = 'rgba(80,70,50,0.25)'; ctx.fillRect(-100, -135, 200, 270); } ctx.restore();
  }
}
function nwStudio(ctx, t) {
  const T = NW_T, B = T.boom, hits = [[B, 1.0], [B + 0.15, 0.8]]; for (let b = B + 0.8; b < T.dur; b += 0.6) hits.push([b, 0.18]);
  const pk = decay(t, hits, 11), after = t >= B, sk = eo5(lin(t, T.studio, T.studio + 0.4));
  ctx.save(); camV2(ctx, CX, CY, 1.0 + pk * 0.03); shakeAt(ctx, t, pk * 16);
  const bg = ctx.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#071433'); bg.addColorStop(0.6, '#0c2a62'); bg.addColorStop(1, '#06102a'); ctx.fillStyle = bg; ctx.fillRect(-80, -80, W + 160, H + 160);
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.45; ctx.drawImage(tintDot('#2f6cff'), 450 - 760, 470 - 760, 1520, 1520); ctx.restore();
  nwGlobe(ctx, 1440, 470, 560, t * 0.3, 0.16 + pk * 0.25);
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (let i = 0; i < 4; i++) { const y = 150 + i * 170, x = ((t * (240 + i * 90) + i * 500) % (W + 900)) - 450, gl = ctx.createLinearGradient(x - 450, 0, x + 450, 0);
    gl.addColorStop(0, 'rgba(90,150,255,0)'); gl.addColorStop(0.5, 'rgba(90,150,255,0.22)'); gl.addColorStop(1, 'rgba(90,150,255,0)'); ctx.fillStyle = gl; ctx.fillRect(x - 450, y, 900, 3); } ctx.restore();
  if (after) {   // 紅色警示燈從上方兩角掃過來
    const wa = 0.4 * lin(t, B, B + 0.2);
    for (const [sx, ph] of [[120, 0], [1800, 1.7]]) { const ang = Math.sin(t * 3.2 + ph) * 0.9; ccBeam(ctx, sx, -40, sx + Math.sin(ang) * 900, -40 + Math.cos(ang) * 900, 30, 300, wa, '255,40,60'); }
    for (let i = 0; i < 10; i++) {   // 記者的閃光燈（畫在主播後面）
      const tt = B + 0.35 + i * 0.36 + R(i, 51) * 0.2, q = t - tt; if (q < 0 || q > 0.2) continue;
      const fx = 80 + R(i, 52) * 860, fy = 160 + R(i, 53) * 520, s = 260 * (1 - q / 0.2 * 0.5);
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 1 - q / 0.2; ctx.drawImage(glowDot(), fx - s / 2, fy - s / 2, s, s); ctx.fillStyle = '#fff'; ctx.fillRect(fx - s * 0.6, fy - 2, s * 1.2, 4); ctx.fillRect(fx - 2, fy - s * 0.6, 4, s * 1.2); ctx.restore();
    }
  }
  if (GIRL) { const gh = 1350 * (1 + pk * 0.02), gy = 140 + gh / 2 + Math.sin(t * 2.1) * 5 - pk * 10; girlV2(ctx, 450 - (1 - sk) * 760, gy, gh, t, { rot: -0.012 }); }
  nwLogo(ctx, t, lin(t, T.studio + 0.1, T.studio + 0.45));
  nwCard(ctx, t, lin(t, T.card, T.card + 0.3), (msgLen() || 6) * lin(t, T.type0, T.type1));
  nwStock(ctx, t, lin(t, T.stock, T.stock + 0.35), pk);
  nwLower(ctx, t, lin(t, T.studio + 0.15, T.studio + 0.5), lin(t, T.head0, T.head1));
  nwTicker(ctx, t, lin(t, T.studio + 0.3, T.studio + 0.6));
  nwSpike(ctx, t);
  if (after) {
    nwPapers(ctx, t - B);
    confetti(ctx, t, B + 0.1, 80, ['#ffcf1a', '#ffffff', '#ff4b5c', '#7fb2ff'], 6);
    if (t >= B + 0.15) slamFx(ctx, 1430, 112, t - B - 0.15);
    heroTitle(ctx, t, 1430, 112, lin(t, B + 0.15, B + 0.33), { maxW: 820, rot: -0.03, pk, depth: 14, s: 0.62 });
    ctx.save(); ctx.strokeStyle = '#ff2a40'; ctx.lineWidth = 14; ctx.globalAlpha = 0.35 + 0.35 * Math.abs(Math.sin(t * 5)); ctx.strokeRect(7, 7, W - 14, H - 14); ctx.restore();
  }
  ctx.restore();
  // 平常偶爾跳一下訊號；爆開前訊號越來越亂
  const gl = (t > 4.4 && t < 4.48 ? 0.3 : 0) + (t > 6.35 && t < 6.42 ? 0.25 : 0) + (t > B - 0.28 && t < B ? 0.6 * lin(t, B - 0.28, B) : 0); nwTear(ctx, t, gl);
  nwScanlines(ctx, 0.22);
  if (after && t < B + 0.12) flash(ctx, (1 - (t - B) / 0.12) * 0.45, '#ffe0e0');
}
function v2NwScene(ctx, t) {
  const T = NW_T;
  if (t < T.open) { nwIntro(ctx, t); return; }
  if (t < T.wipe1) nwOpener(ctx, t);
  if (t >= T.wipe0) {
    if (t < T.wipe1) { const x = -400 + (W + 900) * eio(lin(t, T.wipe0, T.wipe1)); ctx.save(); ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(x - 260, 0); ctx.lineTo(x - 460, H); ctx.lineTo(-10, H); ctx.clip(); nwStudio(ctx, t); ctx.restore(); nwWipe(ctx, x); }
    else nwStudio(ctx, t);
  }
}
function v2NwD4(ctx, t) { runV2(ctx, t, { T: 1e9, exit: 0.55, exitKind: 'crt', pre: v2NwScene }); }
VARS.d4[3] = { name: '緊急快報', fn: v2NwD4, dur: NW_T.dur };

// ======================= 斗內 d4・主題 4「蠟筆塗鴉」（2026-11-26） =======================
// 一張筆記本紙滑上來，蠟筆一筆一筆寫出名字、金額（再圈起來），便利貼「啪」地貼上寫著留言，
// 角色變成貼紙貼在右邊，四周長出手繪星星、愛心、箭頭；蠟筆狂畫強調線 → 紅色「感謝」印章砸下、標題用彩色蠟筆寫在上面。
// 蠟筆質感：所有蠟筆筆畫先畫在一張圖層上，再用斜向的細紋「挖掉」一些（蠟筆在紙上的顆粒），
// 線條每 1/8 秒重新抖一次（手繪動畫的線條沸騰感）。
const CY_T = { name0: 0.6, name1: 1.7, amt0: 1.9, amt1: 2.85, circ0: 2.9, circ1: 3.4, note: 3.45, type0: 3.75, type1: 6.0, girl: 5.0, scrib: 6.55, boom: 7.2, dur: 13.0 };
const CY_COL = { blue: '#2f6fe0', red: '#ec3b2e', orange: '#ff8a12', yellow: '#f2b800', green: '#22a457', pink: '#ff4f93', purple: '#8a52e0' };
const CY_NAME = { x: 620, y: 330, w: 940, px: 124 }, CY_AMT = { x: 620, y: 540, w: 800, px: 150 }, CY_NOTE = { x: 600, y: 836, w: 860, h: 292, rot: -0.022 }, CY_STAMP = { x: 1290, y: 826, r: 150 };
const CY_TITLE = { x: 620, y: 150, w: 940, px: 150 }, CY_GIRL = { x: 1480, y: 560, h: 860 };
function cyFont(px) { return `700 ${px}px 'LXGW WenKai TC', 'Gaegu', 'Noto Sans TC'`; }
let _cyLayer = null, _cyGrain = null;
function cyGrain() {   // 蠟筆顆粒：斜向細紋（之後用 destination-out 從蠟筆圖層挖掉）
  if (_cyGrain) return _cyGrain; const c = mk(256, 256), x = c.getContext('2d'); x.lineCap = 'round';
  for (let i = 0; i < 1500; i++) { const px = R(i, 61) * 256, py = R(i, 62) * 256, l = 4 + R(i, 63) * 14, a = -0.55 + (R(i, 64) - 0.5) * 0.3;
    x.strokeStyle = `rgba(0,0,0,${0.25 + R(i, 65) * 0.6})`; x.lineWidth = 0.8 + R(i, 66) * 1.8; x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke(); }
  return (_cyGrain = c);
}
function cyLayer(ctx) { if (!_cyLayer) _cyLayer = mk(W, H); const x = _cyLayer.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, W, H); x.setTransform(ctx.getTransform()); return x; }
function cyFlush(ctx, lx, t) {
  lx.save(); lx.setTransform(1, 0, 0, 1, 0, 0); lx.globalCompositeOperation = 'destination-out'; const b = Math.floor(t * 8);
  lx.translate((b % 3) * 7, (b % 2) * 5); lx.fillStyle = lx.createPattern(cyGrain(), 'repeat'); lx.fillRect(-20, -20, W + 40, H + 40); lx.restore();
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(_cyLayer, 0, 0); ctx.restore();
}
// 蠟筆字：prog＝由左往右寫出來的比例；字邊抖幾份疊起來（蠟邊）
function cyText(lx, txt, x, y, maxW, px, col, prog, t, box) {
  if (prog <= 0 || !txt) return null; lx.save(); lx.font = cyFont(px); const fw = Math.max(1, lx.measureText(txt).width), s = Math.min(1, maxW / fw);
  lx.translate(x, y); lx.scale(s, s);
  if (prog < 1) { lx.beginPath(); lx.rect(-fw / 2 - 30, -px, fw * prog + 30, px * 2); lx.clip(); }
  lx.textAlign = 'center'; lx.textBaseline = 'middle'; lx.fillStyle = col; lx.strokeStyle = col; lx.lineWidth = px * 0.035; lx.lineJoin = 'round'; const b = Math.floor(t * 8);
  for (let k = 0; k < 3; k++) { lx.globalAlpha = k ? 0.45 : 1; const jx = (R(b, 70 + k) - 0.5) * 3.5, jy = (R(b, 80 + k) - 0.5) * 3.5; lx.fillText(txt, jx, jy); lx.strokeText(txt, jx, jy); }
  lx.restore();
  if (box && prog >= 1) dbgBox(lx, 'text', box, x - fw * s / 2, y - px * s * 0.55, x + fw * s / 2, y + px * s * 0.55);
  return { w: fw * s, s };
}
function cyCrayon(ctx, x, y, col, rot) {   // 正在寫字的那支蠟筆（筆尖在 x, y）
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
  ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fillRect(14, -6, 210, 34);
  ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(34, -14); ctx.lineTo(34, 14); ctx.closePath(); ctx.fill();
  ctx.fillRect(34, -14, 180, 28); ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fillRect(70, -14, 120, 28);
  ctx.fillStyle = col; ctx.fillRect(78, -14, 6, 28); ctx.fillRect(176, -14, 6, 28); ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(34, -12, 180, 6);
  ctx.restore();
}
// ---------- 手繪圖形（點列，畫的時候照比例畫前面幾點） ----------
function cyEdge(a, b, n, out) { for (let i = 0; i < n; i++) out.push([a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]); }
function cyStar(cx, cy, r, rot = 0) { const v = []; for (let i = 0; i < 10; i++) { const a = rot - Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; v.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]); } const out = []; for (let i = 0; i < 10; i++) cyEdge(v[i], v[(i + 1) % 10], 5, out); out.push(v[0]); return out; }
function cyHeart(cx, cy, s) { const out = []; for (let i = 0; i <= 60; i++) { const a = i / 60 * Math.PI * 2; out.push([cx + 16 * Math.pow(Math.sin(a), 3) * s / 16, cy - (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) * s / 16]); } return out; }
function cyArrow(x0, y0, x1, y1, bend) {
  const mx = (x0 + x1) / 2 - (y1 - y0) * bend, my = (y0 + y1) / 2 + (x1 - x0) * bend, out = [];
  for (let i = 0; i <= 30; i++) { const u = i / 30; out.push([(1 - u) * (1 - u) * x0 + 2 * (1 - u) * u * mx + u * u * x1, (1 - u) * (1 - u) * y0 + 2 * (1 - u) * u * my + u * u * y1]); }
  const a = Math.atan2(y1 - my, x1 - mx), L = 34; cyEdge([x1, y1], [x1 - Math.cos(a - 0.5) * L, y1 - Math.sin(a - 0.5) * L], 4, out); cyEdge([x1 - Math.cos(a - 0.5) * L, y1 - Math.sin(a - 0.5) * L], [x1, y1], 4, out); cyEdge([x1, y1], [x1 - Math.cos(a + 0.5) * L, y1 - Math.sin(a + 0.5) * L], 4, out);
  return out;
}
function cyLoop(cx, cy, rx, ry, turns = 1.18, tilt = -0.06) { const out = []; for (let i = 0; i <= 80; i++) { const a = -2.4 + i / 80 * Math.PI * 2 * turns, k = 1 + 0.06 * Math.sin(i / 80 * 9); out.push([cx + Math.cos(a) * rx * k * Math.cos(tilt) - Math.sin(a) * ry * Math.sin(tilt), cy + Math.cos(a) * rx * Math.sin(tilt) + Math.sin(a) * ry * k]); } return out; }
function cyWave(x0, x1, y, amp) { const out = []; for (let i = 0; i <= 40; i++) { const u = i / 40; out.push([x0 + (x1 - x0) * u, y + Math.sin(u * Math.PI * 5) * amp]); } return out; }
function cySpiral(cx, cy, r) { const out = []; for (let i = 0; i <= 50; i++) { const u = i / 50, a = u * Math.PI * 5; out.push([cx + Math.cos(a) * r * u, cy + Math.sin(a) * r * u]); } return out; }
function cyPath(lx, pts, prog, col, lw, t, seed = 1) {
  if (prog <= 0) return; const n = Math.max(2, Math.ceil(pts.length * Math.min(1, prog))), b = Math.floor(t * 8);
  lx.save(); lx.strokeStyle = col; lx.lineWidth = lw; lx.lineCap = 'round'; lx.lineJoin = 'round'; lx.beginPath();
  for (let i = 0; i < n; i++) { const [x, y] = pts[i], jx = (R(i + b * 101, seed) - 0.5) * 3.2, jy = (R(i + b * 101, seed + 1) - 0.5) * 3.2; if (i) lx.lineTo(x + jx, y + jy); else lx.moveTo(x + jx, y + jy); }
  lx.stroke(); lx.restore();
}
// 平常就有的塗鴉（都在字的外面）；pop＝爆開後才冒出來、會一直跳
const CY_DOODLES = [
  { p: cyStar(1150, 118, 40, 0.2), t0: 1.0, d: 0.35, c: 'yellow', lw: 9 },
  { p: cyHeart(1150, 300, 40), t0: 1.45, d: 0.4, c: 'pink', lw: 9 },
  { p: cyStar(1838, 940, 52, -0.2), t0: 2.3, d: 0.35, c: 'orange', lw: 9 },
  { p: cyHeart(1842, 150, 46), t0: 2.6, d: 0.4, c: 'red', lw: 9 },
  { p: cyArrow(64, 690, 232, 560, -0.25), t0: 3.0, d: 0.35, c: 'green', lw: 9 },
  { p: cyArrow(1150, 690, 1010, 572, 0.25), t0: 3.2, d: 0.35, c: 'purple', lw: 9 },
  { p: cySpiral(96, 1000, 40), t0: 4.2, d: 0.4, c: 'blue', lw: 7 },
  { p: cyStar(1090, 1006, 34, 0.4), t0: 4.6, d: 0.3, c: 'pink', lw: 8 },
  { p: cyWave(1150, 1240, 70, 8), t0: 5.6, d: 0.3, c: 'orange', lw: 7 },
  { p: cyStar(92, 430, 36, 0.1), t0: 5.9, d: 0.3, c: 'blue', lw: 8 },
];
const CY_POPS = [[1170, 230, 'orange'], [70, 250, 'pink'], [1880, 560, 'yellow'], [1160, 470, 'green'], [60, 800, 'purple'], [1880, 760, 'blue']];
let _cyStamp = {};
function cyStampImg() {   // 「感謝」印章（每種語言一張；印泥有斑駁）
  const l = curLang(); if (_cyStamp[l]) return _cyStamp[l]; const S = 340, c = mk(S, S), x = c.getContext('2d'), r = S / 2 - 14;
  x.strokeStyle = '#d8141e'; x.fillStyle = '#d8141e'; x.lineWidth = 16; x.beginPath(); x.arc(S / 2, S / 2, r, 0, Math.PI * 2); x.stroke();
  x.lineWidth = 5; x.beginPath(); x.arc(S / 2, S / 2, r - 22, 0, Math.PI * 2); x.stroke();
  const txt = LX('cyStamp'); x.font = nwFont(Array.from(txt).length > 3 ? 74 : 118); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(txt, S / 2, S / 2 + 6, r * 1.55);
  x.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 900; i++) { x.globalAlpha = 0.3 + R(i, 91) * 0.7; x.beginPath(); x.arc(R(i, 92) * S, R(i, 93) * S, 0.6 + R(i, 94) * 2.6, 0, Math.PI * 2); x.fill(); }
  for (let i = 0; i < 6; i++) { x.globalAlpha = 0.5; x.fillRect(R(i, 95) * S, R(i, 96) * S, 30 + R(i, 97) * 70, 3); }
  return (_cyStamp[l] = c);
}
function cyPage(ctx, t) {   // 筆記本紙（橫線、紅色邊線、活頁孔）
  const x0 = 30, y0 = 24, w = W - 60, h = H - 48;
  ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(x0 + 12, y0 + 16, w, h);
  ctx.fillStyle = '#fbf8ef'; ctx.fillRect(x0, y0, w, h);
  ctx.strokeStyle = 'rgba(120,165,225,0.45)'; ctx.lineWidth = 2; for (let y = y0 + 110; y < y0 + h - 16; y += 58) { ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x0 + w, y); ctx.stroke(); }
  ctx.strokeStyle = 'rgba(235,110,110,0.55)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x0 + 150, y0); ctx.lineTo(x0 + 150, y0 + h); ctx.stroke();
  for (let y = y0 + 100; y < y0 + h - 40; y += 170) { ctx.fillStyle = '#d9d3c4'; ctx.beginPath(); ctx.arc(x0 + 62, y + 3, 19, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#4a4656'; ctx.beginPath(); ctx.arc(x0 + 60, y, 17, 0, Math.PI * 2); ctx.fill(); }
}
function cyNote(ctx, t, k, rev) {   // 便利貼（黃色、上面貼一段膠帶）＋留言
  if (k <= 0) return; const N = CY_NOTE, s = k < 1 ? slamK(k, 1.5, 1.3) : 1, ok = k >= 1;
  ctx.save(); ctx.translate(N.x, N.y); ctx.rotate(N.rot + (1 - eo5(k)) * 0.12); ctx.scale(s, s); ctx.globalAlpha *= clamp(k * 3);
  ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(-N.w / 2 + 12, -N.h / 2 + 14, N.w, N.h);
  const ng = ctx.createLinearGradient(0, -N.h / 2, 0, N.h / 2); ng.addColorStop(0, '#fff3a0'); ng.addColorStop(1, '#ffe46a'); ctx.fillStyle = ng; ctx.fillRect(-N.w / 2, -N.h / 2, N.w, N.h);
  ctx.fillStyle = 'rgba(0,0,0,0.06)'; ctx.fillRect(-N.w / 2, -N.h / 2, N.w, 36);
  ctx.save(); ctx.rotate(-0.04); ctx.fillStyle = 'rgba(210,230,255,0.75)'; ctx.fillRect(-90, -N.h / 2 - 26, 180, 50); ctx.restore();
  if (P.msg) drawMsg(ctx, P.msg, 0, 16, N.w - 80, N.h - 84, { max: 50, min: 22, weight: 700, fam: "'LXGW WenKai TC', 'Gaegu', 'Noto Sans TC'", fill: '#3a3226', reveal: rev, box: ok });
  else { const tk = clamp(rev / 6); ctx.globalAlpha *= tk; ctx.font = cyFont(70); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#3a3226'; ctx.fillText(LX('thanks'), 0, 16, N.w - 100); if (ok && tk >= 1) dbgBoxC(ctx, 'text', 'msg', 0, 16, Math.min(N.w - 100, ctx.measureText(LX('thanks')).width), 80); }
  ctx.restore();
}
function cyGirl(ctx, t, k, pk) {   // 角色貼紙（白色厚邊＋淡影子，斜斜貼上去）
  if (k <= 0 || !GIRL) return; const G = CY_GIRL, e = k < 1 ? eback(k, 1.4) : 1, rot = 0.035 - (1 - k) * 0.2, gh = G.h * e * (1 + pk * 0.015), gy = G.y + Math.sin(t * 2.0) * 4;
  ctx.save(); ctx.globalAlpha *= clamp(k * 3);
  drawImg(ctx, silC(GIRL_SIL, 'rgba(60,40,20,0.28)'), G.x + 12, gy + 16, gh, rot);
  outlineV2(ctx, GIRL_SIL, G.x, gy, gh, rot, '#ffffff', 16);
  girlV2(ctx, G.x, gy, gh, t, { rot, outline: false });
  ctx.restore();
}
function cyTitle(lx, t, q) {   // 標題：一個字一種蠟筆顏色，一個一個掉下來彈一下
  if (q <= 0) return; const T = CY_TITLE, txt = CFG.title, ch = Array.from(txt), cols = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink'];
  lx.save(); lx.font = cyFont(T.px); const fw = lx.measureText(txt).width, s = Math.min(1, T.w / fw); lx.translate(T.x, T.y); lx.scale(s, s); lx.rotate(-0.03);
  lx.textAlign = 'left'; lx.textBaseline = 'middle'; lx.lineJoin = 'round'; lx.lineWidth = T.px * 0.04; let x = -fw / 2; const b = Math.floor(t * 8);
  for (let i = 0; i < ch.length; i++) {
    const cw = lx.measureText(ch[i]).width, kk = lin(q, i * 0.05, i * 0.05 + 0.28); if (kk > 0) {
      const y = -(1 - eback(kk, 2.2)) * 260, col = CY_COL[cols[i % cols.length]], wob = Math.sin(t * 6 + i) * 0.04;
      lx.save(); lx.translate(x + cw / 2, y); lx.rotate(wob); lx.fillStyle = col; lx.strokeStyle = col;
      for (let k = 0; k < 3; k++) { lx.globalAlpha = k ? 0.45 : 1; const jx = (R(b + i, 70 + k) - 0.5) * 4, jy = (R(b + i, 80 + k) - 0.5) * 4; lx.fillText(ch[i], -cw / 2 + jx, jy); lx.strokeText(ch[i], -cw / 2 + jx, jy); }
      lx.restore();
    }
    x += cw;
  }
  if (q >= 0.05 * ch.length + 0.3) dbgBox(lx, 'text', 'title', -fw / 2, -T.px * 0.55, fw / 2, T.px * 0.55);
  lx.restore();
}
function v2CyScene(ctx, t) {
  const T = CY_T, B = T.boom, hits = [[B, 1.0], [B + 0.2, 0.5]]; for (let b = B + 0.7; b < T.dur; b += 0.55) hits.push([b, 0.15]);
  const pk = decay(t, hits, 12), pin = eo5(lin(t, 0, 0.55));
  ctx.save(); dimBG(ctx, 1, [960, 540, 900, 'rgba(255,220,160,0.15)']);
  ctx.translate(0, (1 - pin) * H * 1.05); ctx.translate(CX, CY); ctx.rotate((1 - pin) * 0.08); ctx.translate(-CX, -CY);
  camV2(ctx, CX, CY, 1 + pk * 0.02); shakeAt(ctx, t, pk * 18);
  cyPage(ctx, t);
  cyGirl(ctx, t, lin(t, T.girl, T.girl + 0.35), pk);
  // ---- 蠟筆圖層 ----
  const lx = cyLayer(ctx);
  const np = lin(t, T.name0, T.name1), nm = cyText(lx, P.name, CY_NAME.x, CY_NAME.y, CY_NAME.w, CY_NAME.px, CY_COL.blue, np, t, 'name');
  if (nm && np >= 1) cyPath(lx, cyWave(CY_NAME.x - nm.w / 2, CY_NAME.x + nm.w / 2, CY_NAME.y + CY_NAME.px * nm.s * 0.62, 7), lin(t, T.name1, T.name1 + 0.25), CY_COL.blue, 7, t, 11);
  const ap = lin(t, T.amt0, T.amt1), am = cyText(lx, P.amountText, CY_AMT.x, CY_AMT.y, CY_AMT.w, CY_AMT.px, CY_COL.red, ap, t, 'amount');
  if (am && ap >= 1) cyPath(lx, cyLoop(CY_AMT.x, CY_AMT.y + 4, am.w / 2 + 70, CY_AMT.px * am.s * 0.68), lin(t, T.circ0, T.circ1), CY_COL.orange, 10, t, 21);
  for (const [i, d] of CY_DOODLES.entries()) cyPath(lx, d.p, lin(t, d.t0, d.t0 + d.d), CY_COL[d.c], d.lw, t, 31 + i * 3);
  // 爆開前：蠟筆狂畫強調線（從金額往外放射）
  const sk = lin(t, T.scrib, B - 0.05);
  if (sk > 0 && am) for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2 + 0.2, r0 = am.w / 2 + 110, r1 = r0 + 70 + (i % 3) * 30, kk = lin(sk, i / 20, i / 20 + 0.3);
    cyPath(lx, [[CY_AMT.x + Math.cos(a) * r0, CY_AMT.y + Math.sin(a) * r0 * 0.5], [CY_AMT.x + Math.cos(a) * r1, CY_AMT.y + Math.sin(a) * r1 * 0.5]], kk, CY_COL[['red', 'orange', 'yellow', 'pink'][i % 4]], 8, t, 51 + i); }
  if (t >= B) {
    for (const [i, [x, y, c]] of CY_POPS.entries()) { const q = t - B - 0.1 - i * 0.07, s = q > 0 ? popK(lin(q, 0, 0.3), 2.4) * (1 + 0.1 * Math.sin(t * 7 + i)) : 0; if (s > 0) cyPath(lx, cyStar(x, y, 40 * s, i), 1, CY_COL[c], 8, t, 71 + i); }
    cyTitle(lx, t, t - B - 0.15);
  }
  cyFlush(ctx, lx, t);
  // 寫字中的蠟筆
  const tip = (m, p0, y, px, col) => { if (!m || p0 <= 0 || p0 >= 1) return; const x = CY_NAME.x - m.w / 2 + m.w * p0; cyCrayon(ctx, x, y + px * m.s * 0.15 + Math.sin(t * 40) * 10, col, -0.75); };
  if (nm) tip(nm, np, CY_NAME.y, CY_NAME.px, CY_COL.blue);
  if (am && ap > 0 && ap < 1) cyCrayon(ctx, CY_AMT.x - am.w / 2 + am.w * ap, CY_AMT.y + CY_AMT.px * am.s * 0.15 + Math.sin(t * 40) * 10, CY_COL.red, -0.75);
  cyNote(ctx, t, lin(t, T.note, T.note + 0.22), (msgLen() || 6) * lin(t, T.type0, T.type1));
  // 印章：從上面砸下來＋墨點
  if (t >= B - 0.12) {
    const q = lin(t, B - 0.12, B), S = CY_STAMP, s = q < 1 ? mixv(2.6, 1, ei(q)) : 1 + pk * 0.03, img = cyStampImg();
    ctx.save(); ctx.translate(S.x, S.y); ctx.rotate(-0.14); ctx.scale(s, s); ctx.globalAlpha *= q < 1 ? 0.5 + q * 0.5 : 0.92; ctx.drawImage(img, -S.r - 20, -S.r - 20, S.r * 2 + 40, S.r * 2 + 40); ctx.restore();
    if (t >= B) for (let i = 0; i < 18; i++) { const a = R(i, 101) * Math.PI * 2, d = S.r + 20 + R(i, 102) * 90 * eo5(lin(t, B, B + 0.15)); ctx.fillStyle = 'rgba(216,20,30,0.8)'; ctx.beginPath(); ctx.arc(S.x + Math.cos(a) * d, S.y + Math.sin(a) * d, 3 + R(i, 103) * 8, 0, Math.PI * 2); ctx.fill(); }
    if (t >= B) dbgBoxC(ctx, 'text', 'stamp', S.x, S.y, S.r * 1.6, S.r * 1.0, -0.14);
  }
  if (t >= B) confetti(ctx, t, B, 70, ['#ff4f93', '#ffb020', '#2f6fe0', '#22a457', '#8a52e0'], 4);
  ctx.restore();
  if (t >= B && t < B + 0.1) flash(ctx, (1 - (t - B) / 0.1) * 0.25, '#fff4dd');
}
function v2CyD4(ctx, t) { runV2(ctx, t, { T: 1e9, exit: 0.55, exitKind: 'slice', pre: v2CyScene }); }
VARS.d4[4] = { name: '蠟筆塗鴉', fn: v2CyD4, dur: CY_T.dur };

// ======================= 斗內 d4・主題 5「必殺一擊」（2026-11-26） =======================
// 少年漫畫的三格分鏡（原創畫面，不模仿任何作品）：
//   A 格（左上大格）蓄力：黑白網點的角色、集中線、「轟轟轟」，左邊對話泡泡＝留言
//   B 格（右上）斬擊：斜向速度線、一道刀光、「斬！」，下方旁白框＝「某某的必殺斗內！」
//   C 格（下方長條）眼神特寫：眼睛一閃
// 爆開：分格裂開碎掉 → 滿版集中線＋超大擬聲字，金額像傷害數字爆出來（會心一擊），角色換成彩色衝進來，標題砸下。
const MG_T = { pA: 0.3, bub: 0.7, type0: 0.95, type1: 3.5, pB: 1.7, slash: 3.55, pC: 4.0, glint: 4.95, crack: 5.75, boom: 6.2, dur: 13.0 };
const MG_A = { x: 40, y: 40, w: 1140, h: 580 }, MG_B = { x: 1200, y: 40, w: 680, h: 580 }, MG_C = { x: 40, y: 640, w: 1840, h: 400 };
let _mgTone = null;
function mgTone() { if (_mgTone) return _mgTone; const c = mk(12, 12), x = c.getContext('2d'); x.fillStyle = '#000'; x.beginPath(); x.arc(6, 6, 2.6, 0, Math.PI * 2); x.fill(); return (_mgTone = c); }
function mgToneFill(ctx, x, y, w, h, a) { if (a <= 0) return; ctx.save(); ctx.globalAlpha *= a; ctx.fillStyle = ctx.createPattern(mgTone(), 'repeat'); ctx.fillRect(x, y, w, h); ctx.restore(); }
function mgFocus(ctx, cx, cy, n, r0, t, col = '#000', seed = 1, a = 1) {   // 集中線：從外往中心的黑色細長三角形（每 1/12 秒換一次）
  const f = Math.floor(t * 12); ctx.save(); ctx.globalAlpha *= a; ctx.fillStyle = col;
  for (let i = 0; i < n; i++) { const ang = (i + R(i + f * 7, seed) * 0.8) / n * Math.PI * 2, w = 0.004 + R(i + f * 3, seed + 1) * 0.012, rr = r0 * (0.75 + R(i + f * 5, seed + 2) * 0.6);
    ctx.beginPath(); ctx.moveTo(cx + Math.cos(ang) * rr, cy + Math.sin(ang) * rr); ctx.lineTo(cx + Math.cos(ang - w) * 2600, cy + Math.sin(ang - w) * 2600); ctx.lineTo(cx + Math.cos(ang + w) * 2600, cy + Math.sin(ang + w) * 2600); ctx.closePath(); ctx.fill(); }
  ctx.restore();
}
function mgSpeed(ctx, x, y, w, h, ang, t, col = '#000', n = 40, seed = 3) {   // 平行速度線
  const f = Math.floor(t * 12); ctx.save(); ctx.translate(x + w / 2, y + h / 2); ctx.rotate(ang); ctx.fillStyle = col; const L = Math.hypot(w, h);
  for (let i = 0; i < n; i++) { const yy = (R(i, seed) - 0.5) * L, len = L * (0.3 + R(i + f, seed + 1) * 0.7), xx = (R(i + f * 9, seed + 2) - 0.5) * L; ctx.fillRect(xx - len / 2, yy, len, 1.5 + R(i, seed + 3) * 5); }
  ctx.restore();
}
function mgSfx(ctx, txt, x, y, px, rot, k, o = {}) {   // 擬聲字：黑邊＋白邊＋填色，砸進來（筆畫多的字描邊要細，不然字裡的空隙會被塗滿，看不出是什麼字）
  if (k <= 0) return; const s = slamK(k, o.big ?? 2.2) * (o.s ?? 1); ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s); ctx.globalAlpha *= clamp(k * 3);
  ctx.font = nwFont(px); const fw = ctx.measureText(txt).width, fs = Math.min(1, (o.maxW ?? 1e9) / fw); ctx.scale(fs, fs);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  ctx.strokeStyle = '#000'; ctx.lineWidth = px * (o.bk ?? 0.2); ctx.strokeText(txt, 0, 0); if ((o.wh ?? 0.08) > 0) { ctx.strokeStyle = '#fff'; ctx.lineWidth = px * (o.wh ?? 0.08); ctx.strokeText(txt, 0, 0); }
  if (o.grad) { const gg = ctx.createLinearGradient(0, -px / 2, 0, px / 2); gg.addColorStop(0, o.grad[0]); gg.addColorStop(1, o.grad[1]); ctx.fillStyle = gg; } else ctx.fillStyle = o.fill || '#000';
  ctx.fillText(txt, 0, 0); ctx.restore();
}
function mgGirl(ctx, img, gx, gy, gh, rot = 0) {   // 畫角色並登記臉（給版面檢查用）
  drawImg(ctx, img, gx, gy, gh, rot);
  if (DBG.on && GIRL) { const w = GIRL.width * gh / GIRL.height, fx = gx - w / 2 + FACE.x * w, fy = gy - gh / 2 + FACE.y * gh, r = FACE.s * gh * 0.5; dbgBox(ctx, 'face', 'girl', fx - r, fy - r * 0.85, fx + r, fy + r * 1.05); }
}
function mgPanel(ctx, P_, k, draw) {   // 一格：白底、內容裁在格子裡、黑框
  if (k <= 0) return; const s = 1 + (1 - eo5(k)) * 0.06;
  ctx.save(); ctx.translate(P_.x + P_.w / 2, P_.y + P_.h / 2); ctx.scale(s, s); ctx.translate(-(P_.x + P_.w / 2), -(P_.y + P_.h / 2)); ctx.globalAlpha *= clamp(k * 2.5);
  ctx.save(); ctx.beginPath(); ctx.rect(P_.x, P_.y, P_.w, P_.h); ctx.clip(); ctx.fillStyle = '#fff'; ctx.fillRect(P_.x, P_.y, P_.w, P_.h); draw(); ctx.restore();
  ctx.strokeStyle = '#000'; ctx.lineWidth = 9; ctx.strokeRect(P_.x, P_.y, P_.w, P_.h); ctx.restore();
}
function mgBubble(ctx, x, y, w, h, tx, ty, k) {   // 對話泡泡（圓角＋尖角）
  if (k <= 0) return; const s = k < 1 ? eback(k, 1.8) : 1; ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.translate(-x, -y); ctx.globalAlpha *= clamp(k * 3);
  ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 6; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.ellipse(x, y, w / 2, h / 2, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + w * 0.24, y + h * 0.3); ctx.lineTo(tx, ty); ctx.lineTo(x + w * 0.36, y + h * 0.18); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(x, y, w / 2 - 4, h / 2 - 4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
function mgNarr(ctx, txt, x, y, maxW, px, k, box) {   // 旁白框（白底黑框方塊）
  if (k <= 0) return; ctx.save(); ctx.globalAlpha *= clamp(k * 3); ctx.font = nwFont(px); const fw = ctx.measureText(txt).width, s = Math.min(1, maxW / fw), w = fw * s + 50, h = px * s + 34;
  ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 6; ctx.fillRect(x - w / 2, y - h / 2, w, h); ctx.strokeRect(x - w / 2, y - h / 2, w, h);
  nwFitDraw(ctx, txt, txt, x, y, maxW, nwFont(px), '#000', 'center', k >= 1 ? box : null); ctx.restore();
}
function mgMsg(ctx, x, y, w, h, rev, ok) {   // 泡泡裡的留言（黑字）
  if (P.msg) drawMsg(ctx, P.msg, x, y, w, h, { max: 46, min: 20, fill: '#000', reveal: rev, box: ok });
  else { const tk = clamp(rev / 6); ctx.save(); ctx.globalAlpha *= tk; nwFitDraw(ctx, LX('thanks'), LX('thanks'), x, y, w, nwFont(56), '#000', 'center', ok && tk >= 1 ? 'msg' : null); ctx.restore(); }
}
function mgShards(ctx, q) {   // 分格碎片往外飛
  if (q < 0 || q > 1.0) return; ctx.save(); ctx.globalAlpha *= 1 - lin(q, 0.5, 1.0);
  for (let i = 0; i < 26; i++) { const sx = R(i, 111) * W, sy = R(i, 112) * H, a = Math.atan2(sy - CY, sx - CX), v = 900 + R(i, 113) * 1400, x = sx + Math.cos(a) * v * q, y = sy + Math.sin(a) * v * q + 600 * q * q, s = 60 + R(i, 114) * 140;
    ctx.save(); ctx.translate(x, y); ctx.rotate(R(i, 115) * 6 + q * (R(i, 116) - 0.5) * 12); ctx.fillStyle = i % 3 ? '#fff' : '#111'; ctx.strokeStyle = '#000'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(-s / 2, -s * 0.3); ctx.lineTo(s * 0.5, -s * 0.45); ctx.lineTo(s * 0.2, s * 0.5); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore(); }
  ctx.restore();
}
function v2MgPre(ctx, t) {
  const T = MG_T, pk = decay(t, [[T.pA, 0.3], [T.slash, 0.8], [T.pC, 0.3], [T.glint, 0.4]], 11), crack = lin(t, T.crack, T.boom), n = msgLen() || 6;
  ctx.save(); ctx.fillStyle = '#f4f1e8'; ctx.fillRect(-80, -80, W + 160, H + 160);   // 漫畫紙
  camV2(ctx, CX, CY, 1 + pk * 0.02 + crack * 0.03); shakeAt(ctx, t, pk * 14 + crack * 18);
  // A 格：蓄力
  mgPanel(ctx, MG_A, lin(t, T.pA, T.pA + 0.3), () => {
    mgToneFill(ctx, MG_A.x, MG_A.y, MG_A.w, MG_A.h, 0.35);
    if (GIRL) { const gh = 1500, gx = 940, gy = MG_A.y + 70 + gh / 2 + Math.sin(t * 30) * 2 * lin(t, 2.0, T.crack); const [fx, fy] = facePos(gx, gy, gh);
      mgFocus(ctx, fx, fy, 90, 250, t, '#000', 5, 0.9); mgGirl(ctx, GIRL_BW, gx, gy, gh, -0.02); }
    const sf = Array.from(LX('mgSfx1')), spx = Math.min(104, 420 / sf.length);   // 直排，一個字一個字蹦出來（字多就縮小）
    for (let i = 0; i < sf.length; i++) mgSfx(ctx, sf[i], 1085 - i * 8 * spx / 104, 150 + i * spx * 1.25, spx, 0.12, lin(t, 1.3 + i * 0.75 / sf.length, 1.5 + i * 0.75 / sf.length), { fill: '#000', bk: 0.12, wh: 0.07 });
  });
  // A 格的對話泡泡（留言）—— 畫在格子外層，尖角指向角色
  mgBubble(ctx, 400, 330, 660, 450, 700, 470, lin(t, T.bub, T.bub + 0.25));
  if (t >= T.bub) mgMsg(ctx, 400, 330, 470, 290, n * lin(t, T.type0, T.type1), t >= T.bub + 0.25);
  // B 格：斬擊
  mgPanel(ctx, MG_B, lin(t, T.pB, T.pB + 0.3), () => {
    ctx.fillStyle = '#111'; ctx.fillRect(MG_B.x, MG_B.y, MG_B.w, MG_B.h); mgSpeed(ctx, MG_B.x, MG_B.y, MG_B.w, MG_B.h, -0.6, t, '#fff', 46, 7);
    const q = lin(t, T.slash - 0.08, T.slash + 0.12); if (q > 0) {   // 刀光：一道白色彎弧掃過
      ctx.save(); ctx.translate(MG_B.x + MG_B.w / 2, MG_B.y + MG_B.h / 2 - 30); ctx.rotate(-0.55); const a1 = -Math.PI * 0.95 + Math.PI * 0.9 * eo(q);
      ctx.strokeStyle = '#fff'; ctx.lineCap = 'round'; ctx.shadowColor = '#9fd8ff'; ctx.shadowBlur = 30; ctx.lineWidth = 28 * (1 - lin(t, T.slash + 0.3, T.slash + 1.2) * 0.7); ctx.beginPath(); ctx.arc(0, 160, 420, -Math.PI * 0.95, a1); ctx.stroke(); ctx.restore(); }
    mgSfx(ctx, LX('mgSfx2'), MG_B.x + MG_B.w / 2 + 20, MG_B.y + 230, 170, -0.12, lin(t, T.slash + 0.02, T.slash + 0.18), { fill: '#fff', maxW: MG_B.w - 80, bk: 0.05, wh: 0 });
  });
  mgNarr(ctx, LX('mgAtk', P.name), MG_B.x + MG_B.w / 2, MG_B.y + MG_B.h - 70, MG_B.w - 90, 46, lin(t, T.slash + 0.3, T.slash + 0.5), 'atk');
  // C 格：眼神特寫
  mgPanel(ctx, MG_C, lin(t, T.pC, T.pC + 0.3), () => {
    ctx.fillStyle = '#222'; ctx.fillRect(MG_C.x, MG_C.y, MG_C.w, MG_C.h); mgSpeed(ctx, MG_C.x, MG_C.y, MG_C.w, MG_C.h, 0, t, 'rgba(255,255,255,0.5)', 36, 9);
    if (GIRL) { const gh = 5200, w = GIRL.width * gh / GIRL.height, ex = FACE.x * w - w / 2, ey = (FACE.y - 0.014) * gh - gh / 2, zx = 1 + lin(t, T.pC, T.boom) * 0.08;
      ctx.save(); ctx.translate(960, MG_C.y + MG_C.h / 2); ctx.scale(zx, zx); drawImg(ctx, GIRL_BW, -ex, -ey, gh, 0); ctx.restore(); }
    const g = lin(t, T.glint, T.glint + 0.35); if (g > 0 && g < 1) { const s = Math.sin(g * Math.PI) * 220; ctx.save(); ctx.translate(1060, MG_C.y + 170); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = '#fff'; ctx.drawImage(glowDot(), -s, -s, s * 2, s * 2); ctx.fillRect(-s * 1.4, -3, s * 2.8, 6); ctx.fillRect(-3, -s, 6, s * 2); ctx.restore(); }
  });
  // 爆開前：分格裂開
  if (crack > 0) { ctx.save(); ctx.strokeStyle = '#000'; ctx.lineWidth = 5; for (let i = 0; i < 9; i++) { const k = lin(crack, i / 12, i / 12 + 0.4); if (k <= 0) continue; let x = R(i, 121) * W, y = R(i, 122) * H; ctx.beginPath(); ctx.moveTo(x, y);
    for (let j = 0; j < 6 * k; j++) { x += (R(i * 9 + j, 123) - 0.5) * 220; y += (R(i * 9 + j, 124) - 0.5) * 220; ctx.lineTo(x, y); } ctx.stroke(); } ctx.restore(); }
  ctx.restore();
}
function v2MgFin(ctx, m, t) {
  const hits = [[0, 1.0], [0.18, 0.8], [0.45, 0.6]]; for (let b = 0.9; b < 7; b += 0.5) hits.push([b, 0.15]);
  const pk = decay(m, hits, 11);
  ctx.save(); camV2(ctx, CX, CY, 1.01 + pk * 0.04); shakeAt(ctx, t, 2 + pk * 26);
  ctx.fillStyle = '#fff8ec'; ctx.fillRect(-80, -80, W + 160, H + 160);
  const hg = ctx.createRadialGradient(1250, 430, 50, 1250, 430, 1100); hg.addColorStop(0, 'rgba(255,220,60,0.9)'); hg.addColorStop(0.45, 'rgba(255,90,40,0.55)'); hg.addColorStop(1, 'rgba(255,90,40,0)'); ctx.fillStyle = hg; ctx.fillRect(-80, -80, W + 160, H + 160);
  mgToneFill(ctx, -80, -80, W + 160, H + 160, 0.18);
  mgFocus(ctx, 1250, 430, 120, 380, t, '#000', 13, 0.85);
  // 滿版擬聲字：一開始蓋滿畫面，0.8 秒後退成背景
  const bgk = lin(m, 0.6, 1.1); ctx.save(); ctx.globalAlpha *= 1 - bgk * 0.78; mgSfx(ctx, LX('mgSfx3'), 1060 - bgk * 0, 520, 420, -0.1, lin(m, 0, 0.12), { grad: ['#ffe14a', '#ff3b1a'], bk: 0.07, wh: 0.035, maxW: 1900, s: 1.1 - bgk * 0.1, big: 1.6 }); ctx.restore();
  // 角色（彩色）從左衝進來，帶殘影
  const gk = lin(m, 0.3, 0.6); if (gk > 0 && GIRL) { const e = eo5(gk), gh = 1260 * (1 + pk * 0.02), gx = 440 - (1 - e) * 900, gy = 150 + gh / 2 + Math.sin(t * 2.2) * 6;
    if (gk < 1) for (let i = 1; i <= 4; i++) drawImg(ctx, silC(GIRL_SIL, '#ff7a1a'), gx - i * 90 * (1 - gk), gy, gh, -0.04, 0.3);
    girlV2(ctx, gx, gy, gh, t, { rot: -0.04 }); }
  // 會心一擊＋傷害數字（金額）
  const ck = lin(m, 0.45, 0.6); if (ck > 0) mgSfx(ctx, LX('mgCrit'), 1250, 395, 64, -0.06, ck, { grad: ['#ffffff', '#ffe14a'], maxW: 700, bk: 0.14, wh: 0.06 });
  const ak = lin(m, 0.18, 0.36); if (ak > 0) { const jit = (1 - lin(m, 0.36, 0.9)) * 10; ctx.save(); ctx.translate((R(Math.floor(t * 30), 131) - 0.5) * jit, (R(Math.floor(t * 30), 132) - 0.5) * jit);
    mgSfx(ctx, P.amountText, 1250, 520, 170, -0.06, ak, { grad: ['#fff36a', '#ff2a1a'], maxW: 860, big: 2.8 }); ctx.restore();
    if (ak >= 1) { ctx.save(); ctx.font = nwFont(170); const fw = Math.min(860, ctx.measureText(P.amountText).width); ctx.restore(); dbgBoxC(ctx, 'text', 'amount', 1250, 520, fw, 150, -0.06); } }
  for (let i = 0; i < 8; i++) { const q = m - 0.25 - i * 0.06; if (q < 0 || q > 1.2) continue; const a = -Math.PI / 2 + (R(i, 141) - 0.5) * 2.4, d = 300 * eo(lin(q, 0, 0.6)); ctx.save(); ctx.globalAlpha *= 1 - lin(q, 0.6, 1.2);
    mgSfx(ctx, Array.from(P.amountText.replace(/[^0-9]/g, '') || '9')[i % Math.max(1, P.amountText.replace(/[^0-9]/g, '').length)], 1250 + Math.cos(a) * d * 1.6, 520 + Math.sin(a) * d, 70, (R(i, 142) - 0.5) * 0.8, 1, { grad: ['#fff36a', '#ff6a1a'] }); ctx.restore(); }
  if (m >= 0.18) slamFx(ctx, 1250, 520, m - 0.18);
  mgNarr(ctx, LX('mgAtk', P.name), 1250, 682, 820, 46, lin(m, 0.6, 0.75), 'atk');
  mgBubble(ctx, 1330, 890, 900, 250, 1000, 760, lin(m, 0.75, 0.95));
  if (m >= 0.75) mgMsg(ctx, 1330, 890, 690, 160, 999, m >= 0.95);
  if (m >= 0.0) heroTitle(ctx, t, 1250, 150, lin(m, 0.0, 0.2), { maxW: 1000, rot: -0.04, pk, depth: 16, s: 0.72 });
  ctx.restore();
  mgShards(ctx, m);
}
function v2MgD4(ctx, t) { runV2(ctx, t, { T: MG_T.boom, cutA: 0.9, exit: 0.55, exitKind: 'slice', pre: v2MgPre, fin: v2MgFin }); }
VARS.d4[5] = { name: '必殺一擊', fn: v2MgD4, dur: MG_T.dur };

// ======================= 斗內 d4・主題 6「天燈花火」（2026-11-26） =======================
// 夏夜祭典：夜空、遠方山稜和攤位屋頂、一串紅燈籠。左邊升起一盞大天燈，留言寫在燈上；
// 螢火蟲從下面飄上來聚成名字；一發煙火衝上天炸開，火花在空中拼成金額；之後滿天煙火、角色在右下歡呼、標題。
// 光點拼字：先把字畫到小畫布、每隔幾像素取一個點當目標；點拼好以後改貼一張預先畫好的點陣圖（省效能），只留少數點閃爍。
const FW_T = { lan0: 0.45, lan1: 2.3, type0: 1.6, type1: 4.6, ffly0: 3.2, ffly1: 4.7, girl: 4.9, launch: 5.35, boom: 6.0, form: 0.9, title: 6.75, dur: 13.0 };
const FW_LAN = { x: 430, y: 560, w: 560, h: 660 }, FW_AMT = { x: 1110, y: 300, px: 190, w: 800 }, FW_NAME = { x: 1110, y: 520, px: 96, w: 780 }, FW_GIRL = { x: 1790, h: 760 };
const _fwPts = new Map();
function fwPts(txt, px, maxW, step) {   // 字的點陣（相對字中心的座標）
  const key = [curLang(), txt, px, maxW, step].join('|'); if (_fwPts.has(key)) return _fwPts.get(key);
  const m = mk(8, 8).getContext('2d'); m.font = nwFont(px); const fw = Math.max(1, m.measureText(txt).width), s = Math.min(1, maxW / fw);
  const cw = Math.ceil(fw * s) + 20, ch = Math.ceil(px * s * 1.4) + 10, c = mk(cw, ch), x = c.getContext('2d', { willReadFrequently: true });
  x.font = nwFont(px); x.textAlign = 'center'; x.textBaseline = 'middle'; x.translate(cw / 2, ch / 2); x.scale(s, s); x.fillStyle = '#fff'; x.fillText(txt, 0, px * 0.04);
  const d = x.getImageData(0, 0, cw, ch).data, pts = [];
  for (let y = 0; y < ch; y += step) for (let xx = 0; xx < cw; xx += step) if (d[(y * cw + xx) * 4 + 3] > 140) { const i = pts.length; pts.push([xx - cw / 2 + (R(i, 151) - 0.5) * step * 0.5, y - ch / 2 + (R(i, 152) - 0.5) * step * 0.5]); }
  const out = { pts, w: fw * s, h: px * s, s, dots: new Map() }; if (_fwPts.size > 30) _fwPts.clear(); _fwPts.set(key, out); return out;
}
function fwDotImg(P_, cols, size) {   // 拼好之後的點陣圖（一次畫好）
  const key = cols.join(',') + size; if (P_.dots.has(key)) return P_.dots.get(key);
  const pad = size, c = mk(Math.ceil(P_.w) + pad * 2 + 40, Math.ceil(P_.h * 1.4) + pad * 2 + 20), x = c.getContext('2d'); x.globalCompositeOperation = 'lighter';
  P_.pts.forEach(([px, py], i) => x.drawImage(tintDot(cols[i % cols.length]), c.width / 2 + px - size / 2, c.height / 2 + py - size / 2, size, size));
  P_.dots.set(key, c); return c;
}
function fwDots(ctx, t, P_, cx, cy, k, start, cols, size, under, box) {   // k：聚攏進度；start(i)：每個點的起點
  if (k <= 0) return;
  if (k >= 1) {
    if (under) { ctx.save(); ctx.globalAlpha *= 0.5; ctx.shadowColor = under.fill; ctx.shadowBlur = 24; nwFitDraw(ctx, under.txt, under.txt, cx, cy, under.w, nwFont(under.px), under.fill, 'center'); ctx.restore(); }
    const img = fwDotImg(P_, cols, size); ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(img, cx - img.width / 2, cy - img.height / 2);
    const f = Math.floor(t * 10); for (let j = 0; j < 40; j++) { const i = Math.floor(R(j + f * 41, 161) * P_.pts.length), [px, py] = P_.pts[i] || [0, 0], s = size * (1.6 + R(j + f, 162)); ctx.drawImage(tintDot('#ffffff'), cx + px - s / 2, cy + py - s / 2, s, s); }
    ctx.restore(); if (box) dbgBox(ctx, 'text', box, cx - P_.w / 2, cy - P_.h * 0.55, cx + P_.w / 2, cy + P_.h * 0.55); return;
  }
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  P_.pts.forEach(([px, py], i) => { const [sx, sy] = start(i), kk = eio(clamp((k - R(i, 163) * 0.25) / 0.75)), x = mixv(sx, cx + px, kk), y = mixv(sy, cy + py, kk), s = size * (1 + (1 - kk) * 0.6);
    ctx.drawImage(tintDot(cols[i % cols.length]), x - s / 2, y - s / 2, s, s); });
  ctx.restore();
}
function fwLantern(ctx, x, y, w, h, t, glow, sway, seed = 0) {   // 天燈（紙罩＋竹骨＋底下的火）
  ctx.save(); ctx.translate(x, y); ctx.rotate(sway);
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha *= 0.55 * glow; ctx.drawImage(tintDot('#ff9a3a'), -w * 1.4, -h * 1.15, w * 2.8, h * 2.3); ctx.restore();
  ctx.beginPath(); ctx.moveTo(-w * 0.4, -h / 2); ctx.quadraticCurveTo(0, -h / 2 - h * 0.07, w * 0.4, -h / 2); ctx.lineTo(w / 2, h / 2); ctx.quadraticCurveTo(0, h / 2 + h * 0.05, -w / 2, h / 2); ctx.closePath();
  const fl = 0.92 + 0.08 * Math.sin(t * 13 + seed) * Math.sin(t * 7.3 + seed * 2), gr = ctx.createRadialGradient(0, h * 0.28, w * 0.05, 0, h * 0.1, h * 0.75);
  gr.addColorStop(0, '#fff6d8'); gr.addColorStop(0.45 * fl, '#ffc878'); gr.addColorStop(1, '#d9662a'); ctx.fillStyle = gr; ctx.fill();
  ctx.strokeStyle = 'rgba(140,60,20,0.35)'; ctx.lineWidth = Math.max(1, w * 0.006);
  for (let i = 1; i < 5; i++) { const u = i / 5 - 0.5; ctx.beginPath(); ctx.moveTo(u * w * 0.8, -h / 2); ctx.lineTo(u * w, h / 2); ctx.stroke(); }
  ctx.strokeStyle = 'rgba(120,50,10,0.6)'; ctx.lineWidth = Math.max(1.5, w * 0.012); ctx.beginPath(); ctx.moveTo(-w / 2, h / 2); ctx.quadraticCurveTo(0, h / 2 + h * 0.05, w / 2, h / 2); ctx.stroke();
  const fh = h * 0.09 * fl; ctx.fillStyle = '#ffe08a'; ctx.beginPath(); ctx.moveTo(-w * 0.05, h / 2 + h * 0.06); ctx.quadraticCurveTo(0, h / 2 + h * 0.06 - fh * 2, w * 0.05, h / 2 + h * 0.06); ctx.quadraticCurveTo(0, h / 2 + h * 0.09, -w * 0.05, h / 2 + h * 0.06); ctx.fill();
  ctx.restore();
}
function fwSky(ctx, t) {   // 夜空、星星、遠山、攤位屋頂、一串紅燈籠
  const sk = ctx.createLinearGradient(0, 0, 0, H); sk.addColorStop(0, '#040822'); sk.addColorStop(0.55, '#1a1244'); sk.addColorStop(0.85, '#4a1c4e'); sk.addColorStop(1, '#2a0f2a'); ctx.fillStyle = sk; ctx.fillRect(-80, -80, W + 160, H + 160);
  for (let i = 0; i < 140; i++) { const a = 0.35 + 0.65 * Math.abs(Math.sin(t * (1 + R(i, 171) * 2) + i)); ctx.fillStyle = `rgba(255,255,255,${a * (0.3 + R(i, 172) * 0.6)})`; ctx.fillRect(R(i, 173) * W, R(i, 174) * H * 0.7, 2 + R(i, 175) * 2, 2 + R(i, 175) * 2); }
  ctx.fillStyle = '#120a2c'; ctx.beginPath(); ctx.moveTo(-80, 930); for (let x = -80; x <= W + 80; x += 40) ctx.lineTo(x, 900 - 60 * Math.sin(x / 260) - 30 * Math.sin(x / 97 + 1)); ctx.lineTo(W + 80, H + 80); ctx.lineTo(-80, H + 80); ctx.fill();
  ctx.fillStyle = '#0a0618'; for (let i = 0; i < 9; i++) { const x0 = -40 + i * 230, w = 200, y0 = 960 + (i % 2) * 18; ctx.beginPath(); ctx.moveTo(x0, y0 + 30); ctx.lineTo(x0 + w / 2, y0 - 26); ctx.lineTo(x0 + w, y0 + 30); ctx.lineTo(x0 + w, H + 80); ctx.lineTo(x0, H + 80); ctx.fill(); }
  for (let i = 0; i < 24; i++) { const u = i / 23, x = -20 + u * (W + 40), y = 952 + Math.sin(u * Math.PI) * -6 + Math.sin(u * Math.PI * 6) * 16, gl = 0.75 + 0.25 * Math.sin(t * 3 + i);
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.5 * gl; ctx.drawImage(tintDot('#ff4a3a'), x - 40, y - 40, 80, 80); ctx.restore(); ctx.fillStyle = '#e8402a'; ctx.beginPath(); ctx.ellipse(x, y, 13, 16, 0, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#ffd36a'; ctx.fillRect(x - 6, y - 18, 12, 4); }
}
function fwSmall(ctx, t) {   // 遠處慢慢升起的小天燈
  for (let i = 0; i < 14; i++) { const sp = 40 + R(i, 181) * 50, life = (H + 300) / sp, q = ((t + R(i, 182) * life) % life), y = H + 100 - q * sp, x = 80 + R(i, 183) * (W - 160) + Math.sin(t * 0.6 + i) * 20, s = 26 + R(i, 184) * 40;
    if (x > 120 && x < 760) continue; fwLantern(ctx, x, y, s, s * 1.2, t, 0.8, Math.sin(t + i) * 0.06, i); }
}
function fwRocket(ctx, t) {   // 衝上天的那一發：光點拖著火花尾巴
  const T = FW_T, q = lin(t, T.launch, T.boom); if (q <= 0 || q >= 1) return; const y = mixv(1050, FW_AMT.y, eo(q)), x = FW_AMT.x + Math.sin(q * 20) * 6;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 18; i++) { const yy = y + i * 22, a = 1 - i / 18; ctx.globalAlpha = a; ctx.drawImage(tintDot('#ffd06a'), x + (R(i + Math.floor(t * 30), 191) - 0.5) * 14 - 12, yy - 12, 24, 24); }
  ctx.globalAlpha = 1; ctx.drawImage(tintDot('#ffffff'), x - 26, y - 26, 52, 52); ctx.restore();
}
function v2FwScene(ctx, t) {
  const T = FW_T, B = T.boom, hits = [[B, 1.0], [B + 0.75, 0.5]]; for (let b = B + 1.2; b < T.dur; b += 0.7) hits.push([b, 0.2]);
  const pk = decay(t, hits, 10), app = eo(lin(t, 0, 0.45)), n = msgLen() || 6;
  ctx.save(); ctx.globalAlpha = app; camV2(ctx, CX, CY, 1.0 + pk * 0.015 + lin(t, 0, T.dur) * 0.03); shakeAt(ctx, t, pk * 8);
  fwSky(ctx, t); fwSmall(ctx, t);
  // 滿天煙火（避開中間的字）
  if (t >= B) { const fx = [[300, 180, 40], [1650, 160, 320], [820, 120, 190], [1560, 420, 50], [250, 300, 280], [1850, 300, 120], [700, 200, 330], [1620, 120, 200]];
    fx.forEach(([x, y, hue], i) => { const t0 = B + 0.55 + i * 0.75; fwBurst(ctx, x, y, t - t0, 1.5, 56, 200 + (i % 3) * 40, hue, 11 + i, 3.5); }); }
  if (t >= B) fwBurst(ctx, FW_AMT.x, FW_AMT.y, t - B, 1.4, 90, 560, 45, 7, 5);
  fwRocket(ctx, t);
  // 大天燈：從下面升上來，之後輕輕擺
  const lk = eo(lin(t, T.lan0, T.lan1)), ly = mixv(1500, FW_LAN.y, lk) + Math.sin(t * 1.3) * 10, sway = Math.sin(t * 0.9) * 0.035;
  if (lk > 0) {
    fwLantern(ctx, FW_LAN.x, ly, FW_LAN.w, FW_LAN.h, t, 1, sway);
    ctx.save(); ctx.translate(FW_LAN.x, ly); ctx.rotate(sway); const ok = lk >= 1 && t >= T.type1;
    if (P.msg) drawMsg(ctx, P.msg, 0, 10, FW_LAN.w * 0.66, FW_LAN.h * 0.6, { max: 50, min: 22, weight: 700, fam: "'LXGW WenKai TC', 'Gaegu', 'Noto Sans TC'", fill: '#5a1a08', reveal: n * lin(t, T.type0, T.type1), box: ok });
    else { const tk = lin(t, T.type0, T.type0 + 0.6); ctx.globalAlpha *= tk; ctx.font = cyFont(64); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#5a1a08'; ctx.fillText(LX('thanks'), 0, 10, FW_LAN.w * 0.62); if (ok && tk >= 1) dbgBoxC(ctx, 'text', 'msg', 0, 10, Math.min(FW_LAN.w * 0.62, ctx.measureText(LX('thanks')).width), 70); }
    ctx.restore();
  }
  // 螢火蟲聚成名字
  const NP = fwPts(P.name, FW_NAME.px, FW_NAME.w, 6), nk = lin(t, T.ffly0, T.ffly1);
  if (t >= T.ffly0 - 0.8) {
    if (nk <= 0) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (let i = 0; i < 40; i++) { const a = lin(t, T.ffly0 - 0.8, T.ffly0) * (0.5 + 0.5 * Math.sin(t * 5 + i)), x = 800 + R(i, 201) * 900 + Math.sin(t * 1.5 + i) * 30, y = 1000 - R(i, 202) * 300 - (t - T.ffly0 + 0.8) * 60; ctx.globalAlpha = a; ctx.drawImage(tintDot('#e8ff8a'), x - 9, y - 9, 18, 18); } ctx.restore(); }
    fwDots(ctx, t, NP, FW_NAME.x, FW_NAME.y, nk, (i) => [800 + R(i, 201) * 900 + Math.sin(t * 1.5 + i) * 30, 1000 - R(i, 202) * 300], ['#f4ff9a', '#fff2b0', '#c8ff7a'], 12, { txt: P.name, w: FW_NAME.w, px: FW_NAME.px, fill: '#fff6c0' }, 'name');
  }
  // 煙火拼成金額
  const AP = fwPts(P.amountText, FW_AMT.px, FW_AMT.w, 8), ak = lin(t, B + 0.12, B + T.form);
  fwDots(ctx, t, AP, FW_AMT.x, FW_AMT.y, ak, (i) => { const a = R(i, 211) * Math.PI * 2, d = (260 + R(i, 212) * 420) * eo(clamp((t - B) / 0.25)); return [FW_AMT.x + Math.cos(a) * d * 1.3, FW_AMT.y + Math.sin(a) * d]; }, ['#ffd24a', '#ff8ad8', '#ffffff', '#ffb04a'], 15, { txt: P.amountText, w: FW_AMT.w, px: FW_AMT.px, fill: '#ffe9a0' }, 'amount');
  // 角色在右下歡呼
  const gk = lin(t, T.girl, T.girl + 0.4); if (gk > 0 && GIRL) { const gh = FW_GIRL.h * (1 + pk * 0.015), gy = H - gh / 2 + 60 + (1 - eo5(gk)) * 700 - Math.abs(Math.sin(t * 4)) * 10 * lin(t, B, B + 0.5); girlV2(ctx, FW_GIRL.x, gy, gh, t, { rot: 0.02 }); }
  if (t >= T.title) heroTitle(ctx, t, 1110, 770, lin(t, T.title, T.title + 0.18), { maxW: 820, rot: -0.03, pk, depth: 14, s: 0.68 });
  ctx.restore();
  if (t >= B && t < B + 0.12) flash(ctx, (1 - (t - B) / 0.12) * 0.3, '#fff2d0');
}
function v2FwD4(ctx, t) { runV2(ctx, t, { T: 1e9, exit: 0.55, exitKind: 'iris', pre: v2FwScene }); }
VARS.d4[6] = { name: '天燈花火', fn: v2FwD4, dur: FW_T.dur };

// ======================= 斗內 d4・主題 7「傳說寶箱」（2026-11-26） =======================
// 像素風冒險地圖（原創，不模仿任何遊戲）：世界畫在 320×180 的小畫布上、放大 6 倍不平滑，就是一格一格的像素。
// 角色縮成像素小人走到寶箱旁；對話框打字機：「某某發現了傳說寶箱！」→ 角色說的話＝留言；
// 寶箱發光震動、稀有度光柱一路升級（白→綠→藍→紫→金）→ 打開：光柱衝天、金幣寶石噴出、金額浮在寶箱上、
// 對話框「某某獲得了 NT$5,000！」、右上道具說明視窗放留言、左上像素標題。
const PX_T = { walk0: 0.35, walk1: 1.9, p1: 0.55, p1e: 1.45, p2: 1.95, p2t0: 2.1, p2t1: 4.6, shake: 4.85, boom: 6.4, p3t0: 6.75, p3t1: 7.6, item: 7.0, dur: 13.0 };
const PX_S = 6, PX_LW = 320, PX_LH = 180, PX_CHEST = [160, 96], PX_HERO = [[34, 168], [130, 100]];
const PX_RARE = ['#d6dde4', '#4ade80', '#4aa8ff', '#c07aff', '#ffd23a'];
let _pxMap = null, _pxLo = null, _pxHero = null, _pxHeroSrc = null;   // 換角色圖時像素小人要重做
const _pxTxt = new Map();
function pxMap() {   // 靜態地圖（草地、小路、池塘、樹、花）只畫一次
  if (_pxMap) return _pxMap; const c = mk(PX_LW, PX_LH), x = c.getContext('2d');
  for (let ty = 0; ty < PX_LH; ty += 8) for (let tx = 0; tx < PX_LW; tx += 8) { x.fillStyle = R(tx * 7 + ty, 221) < 0.5 ? '#5ab544' : '#50aa3c'; x.fillRect(tx, ty, 8, 8); }
  for (let i = 0; i < 420; i++) { x.fillStyle = i % 3 ? '#3f9030' : '#6cc456'; x.fillRect(Math.floor(R(i, 222) * PX_LW), Math.floor(R(i, 223) * PX_LH), 1, i % 3 ? 2 : 1); }
  x.lineCap = 'round'; x.strokeStyle = '#b8955a'; x.lineWidth = 17; x.beginPath(); x.moveTo(-10, 178); x.quadraticCurveTo(70, 160, 150, 104); x.lineTo(200, 96); x.stroke();
  x.strokeStyle = '#d8b878'; x.lineWidth = 13; x.stroke();
  for (let i = 0; i < 60; i++) { x.fillStyle = '#c4a165'; const u = R(i, 224); x.fillRect(Math.floor(-10 + u * 200 + (R(i, 225) - 0.5) * 8), Math.floor(178 - u * 80 + (R(i, 226) - 0.5) * 6), 1, 1); }
  x.fillStyle = '#7ab8ff'; x.beginPath(); x.ellipse(272, 34, 52, 28, 0, 0, Math.PI * 2); x.fill(); x.fillStyle = '#3a7ad8'; x.beginPath(); x.ellipse(272, 36, 47, 23, 0, 0, Math.PI * 2); x.fill();
  const tree = (tx, ty, s) => { x.fillStyle = 'rgba(0,0,0,0.25)'; x.beginPath(); x.ellipse(tx, ty + s * 0.9, s * 0.8, s * 0.3, 0, 0, Math.PI * 2); x.fill(); x.fillStyle = '#6a3a1a'; x.fillRect(tx - 2, ty, 4, s * 0.8);
    x.fillStyle = '#2e7a2a'; x.beginPath(); x.arc(tx, ty - s * 0.2, s * 0.75, 0, Math.PI * 2); x.fill(); x.fillStyle = '#4ea83e'; x.beginPath(); x.arc(tx - s * 0.2, ty - s * 0.4, s * 0.38, 0, Math.PI * 2); x.fill(); };
  [[18, 30, 16], [52, 16, 14], [92, 26, 12], [16, 92, 14], [232, 120, 15], [300, 104, 14], [270, 156, 16], [205, 30, 12], [118, 150, 10], [312, 170, 12]].forEach(([a, b, s]) => tree(a, b, s));
  for (let i = 0; i < 70; i++) { x.fillStyle = ['#ffffff', '#ffe14a', '#ff7ab0'][i % 3]; x.fillRect(Math.floor(R(i, 227) * PX_LW), Math.floor(R(i, 228) * PX_LH), 1, 1); }
  return (_pxMap = c);
}
function pxHero() {   // 角色縮成像素小人（邊緣不留半透明，外圈描一圈深色）
  if (!GIRL) return null; if (_pxHero && _pxHeroSrc === GIRL) return _pxHero; _pxHeroSrc = GIRL; const h = 52, w = Math.max(8, Math.round(GIRL.width * h / GIRL.height)), c = mk(w + 2, h + 2), x = c.getContext('2d', { willReadFrequently: true });
  x.imageSmoothingQuality = 'high'; x.drawImage(GIRL, 1, 1, w, h); const im = x.getImageData(0, 0, w + 2, h + 2), d = im.data, a0 = new Uint8Array((w + 2) * (h + 2));
  for (let i = 0; i < a0.length; i++) a0[i] = d[i * 4 + 3] > 110 ? 1 : 0;
  for (let y = 0; y < h + 2; y++) for (let xx = 0; xx < w + 2; xx++) { const i = y * (w + 2) + xx;
    if (a0[i]) { d[i * 4 + 3] = 255; continue; } const nb = (xx > 0 && a0[i - 1]) || (xx < w + 1 && a0[i + 1]) || (y > 0 && a0[i - w - 2]) || (y < h + 1 && a0[i + w + 2]);
    if (nb) { d[i * 4] = 30; d[i * 4 + 1] = 20; d[i * 4 + 2] = 40; d[i * 4 + 3] = 255; } else d[i * 4 + 3] = 0; }
  x.putImageData(im, 0, 0); return (_pxHero = c);
}
function pxChest(x, cx, cy, open, glow) {   // 寶箱（低解析度座標）
  const L = cx - 13, T = cy - 4;
  if (glow) { x.fillStyle = glow; x.globalAlpha = 0.35; x.fillRect(L - 3, T - 13, 32, 23); x.globalAlpha = 1; }
  x.fillStyle = '#3a1a08'; x.fillRect(L - 1, T - 1, 28, 16); x.fillStyle = '#8a4a1a'; x.fillRect(L, T, 26, 14); x.fillStyle = '#6a3410'; x.fillRect(L, T + 11, 26, 3);
  x.fillStyle = '#ffd23a'; x.fillRect(L + 4, T, 3, 14); x.fillRect(L + 19, T, 3, 14);
  if (!open) { x.fillStyle = '#3a1a08'; x.fillRect(L - 1, T - 10, 28, 10); x.fillStyle = '#a85a22'; x.fillRect(L, T - 9, 26, 9); x.fillStyle = '#c06a2a'; x.fillRect(L + 1, T - 9, 24, 2);
    x.fillStyle = '#ffd23a'; x.fillRect(L + 4, T - 9, 3, 9); x.fillRect(L + 19, T - 9, 3, 9); x.fillStyle = '#fff3a0'; x.fillRect(L + 11, T - 3, 4, 5); x.fillStyle = '#3a1a08'; x.fillRect(L + 12, T - 1, 2, 2); }
  else { x.fillStyle = '#3a1a08'; x.fillRect(L - 1, T - 18, 28, 8); x.fillStyle = '#7a3a14'; x.fillRect(L, T - 17, 26, 6); x.fillStyle = '#ffd23a'; x.fillRect(L + 4, T - 17, 3, 6); x.fillRect(L + 19, T - 17, 3, 6);
    x.fillStyle = '#fff6c0'; x.fillRect(L + 2, T - 2, 22, 3); }
}
function pxText(ctx, txt, x, y, px, col, o = {}) {   // 像素字：先用 1/f 大小畫到小畫布，再不平滑放大（字小就不壓）
  if (!txt) return 0; const f = o.f ?? (px >= 34 ? 2 : 1), key = [curLang(), txt, px, col, f, o.font || '', o.edge || ''].join('|'); let c = _pxTxt.get(key);
  if (!c) { const fs = px / f, m = mk(8, 8).getContext('2d'), font = (o.font || nwFont)(fs); m.font = font; const w = Math.ceil(m.measureText(txt).width) + 6, h = Math.ceil(fs * 1.5) + 6;
    c = mk(w, h); const x = c.getContext('2d'); x.font = font; x.textBaseline = 'middle'; x.textAlign = 'left';
    if (o.edge) { x.strokeStyle = o.edge; x.lineWidth = Math.max(2, fs * 0.16); x.lineJoin = 'round'; x.strokeText(txt, 3, h / 2); }
    x.fillStyle = col; x.fillText(txt, 3, h / 2); c.f = f; if (_pxTxt.size > 240) _pxTxt.clear(); _pxTxt.set(key, c); }
  const W_ = c.width * c.f, H_ = c.height * c.f, ax = o.align === 'center' ? x - W_ / 2 : o.align === 'right' ? x - W_ : x;
  ctx.save(); ctx.imageSmoothingEnabled = false;
  if (o.reveal !== undefined && o.reveal < 1) { ctx.beginPath(); ctx.rect(ax, y - H_, W_ * o.reveal, H_ * 2); ctx.clip(); }
  ctx.drawImage(c, ax, y - H_ / 2, W_, H_); ctx.restore(); return W_;
}
function pxBox(ctx, x, y, w, h) {   // 像素風對話框外框
  ctx.fillStyle = 'rgba(8,8,40,0.94)'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(x + 6, y + 6, w - 12, 6); ctx.fillRect(x + 6, y + h - 12, w - 12, 6); ctx.fillRect(x + 6, y + 6, 6, h - 12); ctx.fillRect(x + w - 12, y + 6, 6, h - 12);
  ctx.fillStyle = '#8fa0ff'; ctx.fillRect(x + 18, y + 18, w - 36, 3); ctx.fillRect(x + 18, y + h - 21, w - 36, 3); ctx.fillRect(x + 18, y + 18, 3, h - 36); ctx.fillRect(x + w - 21, y + 18, 3, h - 36);
}
function pxLines(ctx, text, cx, cy, w, h, rev, o = {}) {   // 多行像素字（照全文排版，打字時一行一行露出來）
  const L = layoutMsg(text, w, h, { max: o.max ?? 48, min: o.min ?? 22, fam: "'Noto Sans TC'", weight: 900, gap: 1.4 }), n = L.lines.length, top = cy - (n * L.lh) / 2 + L.lh / 2;
  let left = rev, maxW = 0; g.save(); g.font = `900 ${L.size}px 'Noto Sans TC'`;
  for (let i = 0; i < n; i++) { const ch = Array.from(L.lines[i]), lw = g.measureText(L.lines[i]).width; maxW = Math.max(maxW, lw);
    if (left > 0) { const k = left >= ch.length ? 1 : g.measureText(ch.slice(0, Math.floor(left)).join('')).width / Math.max(1, lw), x0 = o.align === 'left' ? cx - w / 2 : cx - lw / 2;
      pxText(ctx, L.lines[i], x0, top + i * L.lh, L.size, o.col || '#fff', { reveal: k, f: L.size >= 34 ? 2 : 1 }); }
    left -= ch.length; }
  g.restore();
  if (rev >= Array.from(text).length && o.box) { const x0 = o.align === 'left' ? cx - w / 2 : cx - maxW / 2; dbgBox(ctx, 'text', o.box, x0, top - L.lh / 2, x0 + maxW, top + (n - 0.5) * L.lh); }
}
function pxCursor(ctx, t, x, y) { if (Math.floor(t * 3) % 2) return; ctx.fillStyle = '#fff'; for (let i = 0; i < 4; i++) ctx.fillRect(x - 15 + i * 6, y + i * 6, 30 - i * 12, 6); }
function v2PxScene(ctx, t) {
  const T = PX_T, B = T.boom, hits = [[B, 1.0], [B + 0.2, 0.4]]; for (let b = B + 0.8; b < T.dur; b += 0.6) hits.push([b, 0.12]);
  const pk = decay(t, hits, 11), shakeK = lin(t, T.shake, B), opened = t >= B;
  // ---- 低解析度世界 ----
  if (!_pxLo) _pxLo = mk(PX_LW, PX_LH); const x = _pxLo.getContext('2d'); x.imageSmoothingEnabled = false; x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
  x.drawImage(pxMap(), 0, 0);
  const f = Math.floor(t * 8); for (let i = 0; i < 18; i++) if ((i + f) % 3 === 0) { x.fillStyle = '#bfe0ff'; x.fillRect(Math.floor(240 + R(i, 231) * 64), Math.floor(22 + R(i, 232) * 26), 3, 1); }
  // 稀有度光柱（震動時一級一級升，打開時衝天）
  const rare = opened ? 4 : Math.min(4, Math.floor(lin(t, T.shake, B - 0.05) * 5)), rc = PX_RARE[rare], [CXl, CYl] = PX_CHEST;
  if (t >= T.shake) { const ph = opened ? 200 : 30 + shakeK * 70, pw = opened ? 22 + Math.round(Math.sin(t * 10) * 2) : 8 + rare * 2;
    x.globalAlpha = opened ? 0.55 : 0.35 + 0.25 * (f % 2); x.fillStyle = rc; x.fillRect(CXl - pw / 2, CYl - ph, pw, ph); x.globalAlpha = 0.9; x.fillStyle = '#ffffff'; x.fillRect(CXl - Math.floor(pw / 6), CYl - ph, Math.max(2, Math.floor(pw / 3)), ph); x.globalAlpha = 1;
    for (let i = 0; i < (opened ? 26 : 8); i++) { const q = (t * (opened ? 1.2 : 0.8) + R(i, 233)) % 1, sx = CXl + (R(i, 234) - 0.5) * (pw + 16), sy = CYl - q * (opened ? 170 : 60); x.fillStyle = i % 2 ? '#ffffff' : rc; x.fillRect(Math.floor(sx), Math.floor(sy), 2, 2); } }
  // 角色走過來
  const hero = pxHero(), wk = lin(t, T.walk0, T.walk1), hx = mixv(PX_HERO[0][0], PX_HERO[1][0], wk), hy = mixv(PX_HERO[0][1], PX_HERO[1][1], wk), bob = wk > 0 && wk < 1 ? (f % 2) : opened ? (Math.floor(t * 4) % 2) : 0;
  if (hero) { x.fillStyle = 'rgba(0,0,0,0.3)'; x.fillRect(Math.floor(hx - 8), Math.floor(hy + 24), 16, 3); x.drawImage(hero, Math.floor(hx - hero.width / 2), Math.floor(hy - hero.height / 2 - bob)); }
  const sh = shakeK > 0 && !opened ? ((f % 2) ? 1 : -1) * (shakeK > 0.6 ? 2 : 1) : 0;
  pxChest(x, CXl + sh, CYl, opened, t >= T.shake ? rc : null);
  if (opened) for (let i = 0; i < 30; i++) {   // 金幣、寶石噴出來
    const q = t - B - R(i, 241) * 0.3; if (q < 0 || q > 1.6) continue; const a = -Math.PI / 2 + (R(i, 242) - 0.5) * 2.6, v = 60 + R(i, 243) * 70;
    x.fillStyle = ['#ffd23a', '#ffffff', '#4aa8ff', '#ff5a8a', '#4ade80'][i % 5]; x.fillRect(Math.floor(CXl + Math.cos(a) * v * q), Math.floor(CYl - 10 + Math.sin(a) * v * q + 60 * q * q), i % 5 ? 2 : 3, i % 5 ? 2 : 3); }
  // ---- 放大到畫面 ----
  ctx.save(); const sx_ = Math.round((R(Math.floor(t * 30), 251) - 0.5) * pk * 4) * PX_S, sy_ = Math.round((R(Math.floor(t * 30), 252) - 0.5) * pk * 4) * PX_S;
  const dk = lin(t, 0, 0.5);   // 像素方塊一格一格出現
  if (dk < 1) { ctx.beginPath(); for (let i = 0; i < 144; i++) if (R(i, 261) < dk) ctx.rect((i % 16) * 120, Math.floor(i / 16) * 120, 120, 120); ctx.clip(); }
  ctx.imageSmoothingEnabled = false; ctx.drawImage(_pxLo, sx_, sy_, W, H);
  if (opened && t < B + 0.12) flash(ctx, (1 - (t - B) / 0.12) * 0.6, '#fffbe0');
  // 寶箱上方的金額（像素大字）
  if (opened) { const ak = lin(t, B + 0.1, B + 0.35), s = ak < 1 ? eback(ak, 2) : 1, ay = 330 - Math.sin(t * 3) * 6;
    if (ak > 0) { ctx.save(); ctx.translate(960, ay); ctx.scale(s, s); ctx.font = nwFont(120); const fw = ctx.measureText(P.amountText).width, fs = Math.min(1, 470 / fw); ctx.scale(fs, fs);
      pxText(ctx, P.amountText, 0, 0, 120, '#ffe14a', { f: 4, align: 'center', edge: '#5a2a00' }); ctx.restore();
      if (ak >= 1) { ctx.save(); ctx.font = nwFont(120); const w2 = Math.min(470, ctx.measureText(P.amountText).width); ctx.restore(); dbgBox(ctx, 'text', 'amount', 960 - w2 / 2, ay - 70, 960 + w2 / 2, ay + 70); } } }
  // 左上像素標題
  if (t >= B + 0.2) { const tk = lin(t, B + 0.2, B + 0.4), s = slamK(tk, 2.2); ctx.save(); ctx.translate(540, 122); ctx.scale(s, s); ctx.rotate(-0.03); ctx.font = nwFont(150); const fw = ctx.measureText(CFG.title).width, fs = Math.min(1, 880 / fw); ctx.scale(fs, fs);
    pxText(ctx, CFG.title, 8, 10, 150, '#2a1040', { f: 5, align: 'center' }); pxText(ctx, CFG.title, 0, 0, 150, '#ffd23a', { f: 5, align: 'center', edge: '#7a2a00' }); ctx.restore();
    if (tk >= 1) { ctx.save(); ctx.font = nwFont(150); const w2 = Math.min(880, ctx.measureText(CFG.title).width); ctx.restore(); dbgBox(ctx, 'text', 'title', 540 - w2 / 2, 122 - 80, 540 + w2 / 2, 122 + 80); } }
  // 右上：道具說明視窗（留言）
  if (t >= T.item) { const ik = lin(t, T.item, T.item + 0.25), X0 = 1210, Y0 = 70, IW = 650, IH = 470; ctx.save(); ctx.translate(0, (1 - eo5(ik)) * -600);
    pxBox(ctx, X0, Y0, IW, IH); pxText(ctx, LX('pxItem'), X0 + 40, Y0 + 62, 40, '#ffffff', { f: 2 }); pxText(ctx, '★ ' + LX('pxRare'), X0 + IW - 40, Y0 + 62, 40, '#ffd23a', { f: 2, align: 'right' });
    ctx.fillStyle = '#8fa0ff'; ctx.fillRect(X0 + 30, Y0 + 98, IW - 60, 3);
    if (ik >= 1) { dbgBox(ctx, 'text', 'item-h', X0 + 40, Y0 + 40, X0 + IW - 40, Y0 + 84); }
    pxLines(ctx, P.msg || LX('thanks'), X0 + IW / 2, Y0 + 98 + (IH - 98) / 2, IW - 90, IH - 150, ik >= 1 ? 999 : 0, { max: 40, min: 22, box: ik >= 1 ? 'item-msg' : null });
    ctx.restore(); }
  // 下方對話框
  const DX = 60, DY = 770, DW = 1800, DH = 270;
  if (t >= T.p1 - 0.15) { ctx.save(); ctx.globalAlpha *= lin(t, T.p1 - 0.15, T.p1); pxBox(ctx, DX, DY, DW, DH); ctx.restore();
    const page = t < T.p2 ? 1 : t < B + 0.2 ? 2 : 3;
    if (page === 1) { const s1 = LX('pxFound', P.name), r1 = Array.from(s1).length * lin(t, T.p1, T.p1e); pxLines(ctx, s1, DX + DW / 2, DY + DH / 2, DW - 120, DH - 80, r1, { max: 54, min: 30, align: 'left' }); if (r1 >= Array.from(s1).length) pxCursor(ctx, t, DX + DW - 60, DY + DH - 60); }
    if (page === 2) { const n = msgLen() || 6; ctx.font = nwFont(38); const nw = ctx.measureText(P.name).width, ns = Math.min(1, 820 / Math.max(1, nw));   // 名字標籤跟著名字長度，太長就縮字
      pxBox(ctx, DX + 30, DY - 70, Math.max(300, nw * ns + 74), 80); ctx.save(); ctx.translate(DX + 62, DY - 30); ctx.scale(ns, ns); pxText(ctx, P.name, 0, 0, 38, '#ffd23a', { f: 2 }); ctx.restore(); dbgBox(ctx, 'text', 'speaker', DX + 62, DY - 54, DX + 62 + nw * ns, DY - 6);
      pxLines(ctx, P.msg || LX('thanks'), DX + DW / 2, DY + DH / 2 + 4, DW - 120, DH - 80, n * lin(t, T.p2t0, T.p2t1), { max: 50, min: 26, align: 'left', box: t >= T.p2t1 ? 'msg' : null });
      if (t >= T.p2t1) pxCursor(ctx, t, DX + DW - 60, DY + DH - 60); }
    if (page === 3) { const s3 = LX('pxGot', P.name, P.amountText), r3 = Array.from(s3).length * lin(t, T.p3t0, T.p3t1); pxLines(ctx, s3, DX + DW / 2, DY + DH / 2, DW - 120, DH - 80, r3, { max: 56, min: 30, align: 'left', col: '#fff6b0', box: 'got' }); if (r3 >= Array.from(s3).length) pxCursor(ctx, t, DX + DW - 60, DY + DH - 60); }
  }
  ctx.restore();
}
function v2PxD4(ctx, t) { runV2(ctx, t, { T: 1e9, exit: 0.55, exitKind: 'slice', pre: v2PxScene }); }
VARS.d4[7] = { name: '傳說寶箱', fn: v2PxD4, dur: PX_T.dur };
// ======================= 斗內 d4・主題 8 (Christmas sleigh, 2026-12-10 重寫) =======================
// Script (synced to d4_8.ogg):
//   0-1.3   Snowy field under a full moon, camera close on the moon. 0.17 whoosh: the reindeer sleigh silhouette flies in from
//           the right and crosses right in front of the moon on the 1.33 bell, trailing gold stardust and dropping gifts.
//   1.3-4   Camera pulls back to the whole field, gifts land one by one; at 4.05 (thud) the biggest one lands near the camera
//           and opens into the message card (name ribbon + typed message).
//   5.15    Long whoosh: the sleigh comes back in front of the moon and dives at the camera; 6.26 it grazes the lens (climax:
//           stardust and snow crystals burst), the title slams in, the character enters wearing a Santa hat.
//   7.32    Bell: stardust gathers under the title and the amount lands. Then it holds for reading while snow falls,
//           stars twinkle, a tiny sleigh circles the moon and the snow glitters.
// Perf: sky, stars, moon, mountains, field, trees, every gallop frame of the sleigh and the card base are cached; per frame we only blit.
const XS8_T = { enter: 0.17, bell: 1.33, land: 4.05, card: 4.14, type0: 4.55, type1: 5.7, ret: 3.25, back: 5.15, boom: 6.26, girl: 6.3, title: 6.36, amt: 7.32, orbit: 7.6, dur: 13 };
const XS8_MOON = { x: 1130, y: 262, r: 150 };
const XS8_CARD = { x: 700, y: 742, w: 1180, h: 400 };
const XS8_TITLE = { x: 640, y: 152 }, XS8_AMT = { x: 640, y: 346 }, XS8_GIRL = { x: 1610, h: 960 };
const XS8_LX = -400, XS8_SX = -400, XS8_SY = -300;   // 地景、星空快取的左上角（世界座標）
const XS8_IMG = {}, XS8_C = {};
let xs8_A = 1, xs8_defW = 0, xs8_defH = 0;
function xs8_cv(key, w, h, paint) { let c = XS8_C[key]; if (!c) { c = mk(Math.ceil(w), Math.ceil(h)); paint(c.getContext('2d'), c); XS8_C[key] = c; } return c; }
load('../assets/xmas8_gift.png').then((im) => { XS8_IMG.gift = im; for (const k of ['gift0', 'gift1', 'gift2']) delete XS8_C[k]; });
load('../assets/xmas8_tree.png').then((im) => { XS8_IMG.tree = im; delete XS8_C.tree0; delete XS8_C.tree1; });
load('../assets/xmas8_celebration.png').then((im) => { XS8_IMG.cele = im; });
load('../assets/xmas8_ornament.png').then((im) => { XS8_IMG.orn = im; delete XS8_C.card; });
const xs8_lva = window.loadVarAssets;
window.loadVarAssets = async function () {   // remember the built-in character size: only the built-in one gets the Santa hat (a custom head may be elsewhere)
  if (!P.girl && GIRL) { xs8_defW = GIRL.width; xs8_defH = GIRL.height; }
  if (xs8_lva) await xs8_lva();
};

// ---------- camera: close on the moon first, pull back to the whole field after 3 s ----------
function xs8_cam(t) {
  const k = eio(lin(t, 2.85, 4.15));
  return { z: mixv(1.5 + 0.05 * lin(t, 0, 2.85), 1 + 0.02 * lin(t, 4.15, 12.5 + (CFG.holdSec || 0)), k), fx: mixv(1090, 960, k), fy: mixv(318, 540, k), sx: 960, sy: mixv(520, 540, k) };
}
function xs8_camOn(ctx, c, par = 1) {   // par < 1: far layers move less (parallax)
  const z = 1 + (c.z - 1) * par;
  ctx.translate(c.sx, c.sy); ctx.scale(z, z); ctx.translate(-mixv(c.sx, c.fx, par), -mixv(c.sy, c.fy, par));
}

// ---------- 背景快取 ----------
function xs8_sky() {
  return xs8_cv('sky', W, H, (x) => {
    const gr = x.createLinearGradient(0, 0, 0, H);
    [[0, '#050822'], [0.36, '#0e1544'], [0.64, '#222a66'], [0.85, '#3d3a7c'], [1, '#544888']].forEach(([p, c]) => gr.addColorStop(p, c));
    x.fillStyle = gr; x.fillRect(0, 0, W, H);
  });
}
function xs8_stars() {
  return xs8_cv('stars', 2720, 1060, (x) => {
    x.translate(-XS8_SX, -XS8_SY);
    x.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 110; i++) {   // milky way band
      const u = R(i, 801), px = -300 + u * 2600, py = 560 - u * 700 + (R(i, 802) - 0.5) * 240 * (0.4 + R(i, 803)), s = 80 + R(i, 805) * 170;
      x.globalAlpha = 0.045 + R(i, 804) * 0.06; x.drawImage(tintDot(i % 3 ? '#8f9cff' : '#d9b8ff'), px - s, py - s * 0.6, s * 2, s * 1.2);
    }
    x.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 560; i++) {
      const px = XS8_SX + R(i, 811) * 2720, py = XS8_SY + Math.pow(R(i, 812), 1.3) * 1000, s = R(i, 813);
      x.globalAlpha = 0.22 + s * 0.65; x.fillStyle = s > 0.93 ? '#fff1d0' : s > 0.8 ? '#cfe0ff' : '#ffffff';
      x.beginPath(); x.arc(px, py, 0.6 + s * s * 1.7, 0, 7); x.fill();
    }
    x.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 42; i++) { const px = XS8_SX + R(i, 821) * 2720, py = XS8_SY + R(i, 822) * 820, s = 8 + R(i, 823) * 14; x.globalAlpha = 0.5; x.drawImage(tintDot(i % 4 ? '#dfe8ff' : '#ffe6b8'), px - s, py - s, s * 2, s * 2); }
  });
}
function xs8_moon() {
  const S = 1400, c0 = S / 2, r = XS8_MOON.r;
  return xs8_cv('moon', S, S, (x) => {
    let gr = x.createRadialGradient(c0, c0, r * 0.8, c0, c0, c0);
    gr.addColorStop(0, 'rgba(255,240,214,0.5)'); gr.addColorStop(0.1, 'rgba(255,228,200,0.26)'); gr.addColorStop(0.3, 'rgba(176,170,255,0.11)'); gr.addColorStop(0.62, 'rgba(110,110,220,0.04)'); gr.addColorStop(1, 'rgba(90,90,200,0)');
    x.fillStyle = gr; x.fillRect(0, 0, S, S);
    gr = x.createRadialGradient(c0, c0, r * 2.35, c0, c0, r * 3.05);   // faint lunar halo ring
    gr.addColorStop(0, 'rgba(210,220,255,0)'); gr.addColorStop(0.5, 'rgba(225,232,255,0.075)'); gr.addColorStop(1, 'rgba(210,220,255,0)');
    x.fillStyle = gr; x.beginPath(); x.arc(c0, c0, r * 3.05, 0, 7); x.fill();
    x.save(); x.shadowColor = 'rgba(255,246,222,0.95)'; x.shadowBlur = 70;
    gr = x.createRadialGradient(c0 - r * 0.3, c0 - r * 0.35, r * 0.1, c0, c0, r);
    gr.addColorStop(0, '#fffef9'); gr.addColorStop(0.55, '#fff6e2'); gr.addColorStop(0.88, '#f5e6c8'); gr.addColorStop(1, '#ecd8b2');
    x.fillStyle = gr; x.beginPath(); x.arc(c0, c0, r, 0, 7); x.fill(); x.restore();
    x.save(); x.beginPath(); x.arc(c0, c0, r, 0, 7); x.clip(); x.filter = 'blur(7px)';
    for (const [dx, dy, rx, ry, a] of [[-0.35, -0.2, 0.34, 0.24, 0.2], [0.12, -0.4, 0.26, 0.17, 0.15], [0.32, 0.06, 0.3, 0.36, 0.16], [-0.1, 0.34, 0.36, 0.2, 0.13], [-0.56, 0.26, 0.16, 0.22, 0.12]]) {
      x.fillStyle = `rgba(196,174,148,${a})`; x.beginPath(); x.ellipse(c0 + dx * r, c0 + dy * r, rx * r, ry * r, dx, 0, 7); x.fill();
    }
    x.filter = 'none';
    for (let i = 0; i < 14; i++) {
      const a = R(i, 831) * 6.283, d = Math.sqrt(R(i, 832)) * r * 0.84, cr = 3 + R(i, 833) * 9, px = c0 + Math.cos(a) * d, py = c0 + Math.sin(a) * d;
      x.fillStyle = 'rgba(190,166,140,0.2)'; x.beginPath(); x.arc(px, py, cr, 0, 7); x.fill();
      x.strokeStyle = 'rgba(255,252,240,0.4)'; x.lineWidth = 1.2; x.beginPath(); x.arc(px - 0.6, py - 0.8, cr, 3.6, 5.8); x.stroke();
    }
    gr = x.createRadialGradient(c0 - r * 0.2, c0 - r * 0.25, r * 0.6, c0, c0, r * 1.02); gr.addColorStop(0, 'rgba(170,140,110,0)'); gr.addColorStop(1, 'rgba(170,140,110,0.26)');
    x.fillStyle = gr; x.fillRect(c0 - r, c0 - r, r * 2, r * 2);
    x.restore();
  });
}
function xs8_cloud(v) {   // thin moonlit clouds
  return xs8_cv('cloud' + v, 1100, 240, (x) => {
    for (let i = 0; i < 46; i++) {
      const u = R(i, 841 + v), px = 80 + u * 940, py = 120 + (R(i, 842 + v) - 0.5) * 70 * Math.sin(u * Math.PI), s = (50 + R(i, 843 + v) * 90) * (0.5 + Math.sin(u * Math.PI) * 0.6);
      x.globalAlpha = 0.15; x.drawImage(tintDot('#7d82c4'), px - s * 1.6, py - s * 0.55, s * 3.2, s * 1.1);
    }
    x.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 24; i++) { const u = R(i, 851 + v), px = 120 + u * 860, py = 100 + (R(i, 852 + v) - 0.5) * 40, s = 30 + R(i, 853 + v) * 60; x.globalAlpha = 0.08; x.drawImage(tintDot('#e8e6ff'), px - s * 1.8, py - s * 0.4, s * 3.6, s * 0.8); }
  });
}
function xs8_ridge(X) { return 700 - 95 * Math.pow(Math.max(0, Math.sin(X / 330 + 0.4)), 1.7) - 55 * Math.pow(Math.max(0, Math.sin(X / 160 + 2.2)), 2.2) - 16 * Math.sin(X / 57 + 1) - 7 * Math.sin(X / 21 + 0.3); }
function xs8_mount() {   // far mountains: snow caps, slopes facing the moon lit, haze at the base
  return xs8_cv('mount', 2720, 460, (x) => {
    x.translate(-XS8_LX, -480);
    const shape = () => { x.beginPath(); x.moveTo(XS8_LX, 940); for (let X = XS8_LX; X <= XS8_LX + 2720; X += 4) x.lineTo(X, xs8_ridge(X)); x.lineTo(XS8_LX + 2720, 940); x.closePath(); };
    let gr = x.createLinearGradient(0, 560, 0, 820); gr.addColorStop(0, '#5a60a4'); gr.addColorStop(1, '#363a78');
    shape(); x.fillStyle = gr; x.fill();
    const cap = mk(2720, 460), cx = cap.getContext('2d'); cx.translate(-XS8_LX, -480); cx.fillStyle = '#d6dbff';
    for (let X = XS8_LX; X <= XS8_LX + 2720; X += 3) {
      const y = xs8_ridge(X), sl = xs8_ridge(X + 3) - y, face = (X < XS8_MOON.x ? 1 : -1) * sl, lit = clamp(0.3 + face * 0.45), dep = (16 + 54 * clamp((700 - y) / 150)) * (0.55 + 0.45 * R(Math.floor(X / 9), 861));
      cx.globalAlpha = 0.12 + 0.6 * lit; cx.fillRect(X, y - 1, 3.4, dep);
    }
    x.save(); shape(); x.clip(); x.filter = 'blur(2.5px)'; x.drawImage(cap, XS8_LX, 480); x.filter = 'none';
    gr = x.createLinearGradient(0, 640, 0, 900); gr.addColorStop(0, 'rgba(126,122,204,0)'); gr.addColorStop(1, 'rgba(126,122,204,0.6)'); x.fillStyle = gr; x.fillRect(XS8_LX, 480, 2720, 460);
    x.restore();
  });
}
function xs8_hillY(X) { return 792 - 26 * Math.sin(X / 270 + 1.1) - 16 * Math.sin(X / 120 + 2.6) - 6 * Math.sin(X / 47); }
function xs8_pine(x, px, by, h, body, snow) {   // small pine: drooping tiers, snow on the lit side
  const lit = px < XS8_MOON.x ? 1 : -1;
  x.fillStyle = body; x.fillRect(px - h * 0.03, by - h * 0.14, h * 0.06, h * 0.16);
  for (let k = 0; k < 4; k++) {
    const top = by - h + k * h * 0.19, th = h * 0.36, w = h * (0.2 + k * 0.1);
    x.fillStyle = body; x.beginPath(); x.moveTo(px, top);
    x.quadraticCurveTo(px - w * 0.18, top + th * 0.55, px - w / 2, top + th); x.quadraticCurveTo(px - w * 0.2, top + th * 0.84, px, top + th * 0.92);
    x.quadraticCurveTo(px + w * 0.2, top + th * 0.84, px + w / 2, top + th); x.quadraticCurveTo(px + w * 0.18, top + th * 0.55, px, top); x.fill();
    x.strokeStyle = snow; x.lineWidth = Math.max(1, h * 0.03); x.beginPath(); x.moveTo(px, top + 1); x.quadraticCurveTo(px + lit * w * 0.16, top + th * 0.5, px + lit * w * 0.45, top + th * 0.92); x.stroke();
  }
}
const XS8_HOUSES = [0, 1, 2, 3, 4, 5].map((i) => { const X = 1270 + i * 66 + R(i, 881) * 20; return { x: X, y: xs8_hillY(X) + 12 + (i % 2) * 8, s: 0.8 + R(i, 882) * 0.4 }; });
function xs8_house(x, h) {
  const { x: px, y: by, s } = h, w = 46 * s, hh = 30 * s, rh = 22 * s;
  x.fillStyle = '#262a5c'; x.fillRect(px - w / 2, by - hh, w, hh);
  x.fillStyle = '#1d2050'; x.fillRect(px + w * 0.18, by - hh - rh - 6 * s, 7 * s, 16 * s);
  x.fillStyle = '#e2e6ff'; x.beginPath(); x.moveTo(px - w / 2 - 6 * s, by - hh + 3); x.lineTo(px, by - hh - rh); x.lineTo(px + w / 2 + 6 * s, by - hh + 3); x.closePath(); x.fill();
  x.fillStyle = '#9aa2dc'; x.beginPath(); x.moveTo(px + w / 2 + 6 * s, by - hh + 3); x.lineTo(px, by - hh - rh); x.lineTo(px + w * 0.12, by - hh + 3); x.closePath(); x.fill();
  x.save(); x.globalCompositeOperation = 'lighter'; x.globalAlpha = 0.55; x.drawImage(tintDot('#ffb350'), px - 44 * s, by - hh * 0.6 - 30 * s, 88 * s, 60 * s); x.restore();
  x.fillStyle = '#ffd27a'; x.fillRect(px - w * 0.32, by - hh * 0.72, 9 * s, 10 * s); x.fillRect(px + w * 0.08, by - hh * 0.72, 9 * s, 10 * s);
}
function xs8_hills() {   // mid ground: rolling hills, pines, a small village with warm windows
  return xs8_cv('hills', 2720, 380, (x) => {
    x.translate(-XS8_LX, -680);
    x.beginPath(); x.moveTo(XS8_LX, 1060); for (let X = XS8_LX; X <= XS8_LX + 2720; X += 6) x.lineTo(X, xs8_hillY(X)); x.lineTo(XS8_LX + 2720, 1060); x.closePath();
    const gr = x.createLinearGradient(0, 740, 0, 900); gr.addColorStop(0, '#4b5198'); gr.addColorStop(1, '#2c2f68'); x.fillStyle = gr; x.fill();
    x.strokeStyle = 'rgba(205,212,255,0.6)'; x.lineWidth = 2; x.beginPath(); for (let X = XS8_LX; X <= XS8_LX + 2720; X += 6) x.lineTo(X, xs8_hillY(X) + 1); x.stroke();
    for (let i = 0; i < 80; i++) {
      const X = XS8_LX + 40 + R(i, 871) * 2640; if (X > 1240 && X < 1680) continue;
      xs8_pine(x, X, xs8_hillY(X) + 8 + R(i, 873) * 16, 34 + R(i, 872) * 72, '#1f2354', 'rgba(205,214,255,0.75)');
    }
    for (const h of XS8_HOUSES) xs8_house(x, h);
  });
}
function xs8_field() {   // near snow field: layered drifts, brighter towards the camera; moonlight reflection path
  return xs8_cv('field', 2720, 460, (x) => {
    x.translate(-XS8_LX, -800);
    let gr = x.createLinearGradient(0, 800, 0, 1100); gr.addColorStop(0, '#6f78bd'); gr.addColorStop(0.4, '#8d97d4'); gr.addColorStop(1, '#bfc8f0');
    x.fillStyle = gr; x.fillRect(XS8_LX, 800, 2720, 460);
    const top = ['#a8b1e3', '#b5beeb', '#c3cbf1', '#d1d8f7', '#dee4fb'], mid = ['#9099d6', '#9ea8e0', '#aeb7e8', '#bcc5ef', '#cad1f4'], bot = ['#7a84c5', '#8690ce', '#959fd8', '#a5afe2', '#b3bce9'];
    for (let k = 0; k < 5; k++) {
      const y0 = 832 + k * 52, amp = 13 + k * 8, ph = R(k, 891) * 6, yy = (X) => y0 - amp * Math.sin(X / (260 + k * 70) + ph) - amp * 0.5 * Math.sin(X / (110 + k * 30) + ph * 2);
      x.beginPath(); x.moveTo(XS8_LX, 1260); for (let X = XS8_LX; X <= XS8_LX + 2720; X += 8) x.lineTo(X, yy(X)); x.lineTo(XS8_LX + 2720, 1260); x.closePath();
      const g2 = x.createLinearGradient(0, y0 - amp * 1.5, 0, y0 + 90); g2.addColorStop(0, top[k]); g2.addColorStop(0.25, mid[k]); g2.addColorStop(1, bot[k]);
      x.fillStyle = g2; x.fill();
      x.strokeStyle = 'rgba(246,248,255,0.75)'; x.lineWidth = 2 + k * 0.6; x.beginPath(); for (let X = XS8_LX; X <= XS8_LX + 2720; X += 8) x.lineTo(X, yy(X) + 1); x.stroke();
    }
    x.save(); x.globalCompositeOperation = 'lighter'; x.translate(XS8_MOON.x, 900); x.scale(0.36, 1);
    gr = x.createRadialGradient(0, 0, 0, 0, 0, 440); gr.addColorStop(0, 'rgba(255,238,212,0.42)'); gr.addColorStop(0.4, 'rgba(226,214,255,0.15)'); gr.addColorStop(1, 'rgba(200,200,255,0)');
    x.fillStyle = gr; x.fillRect(-440, -440, 880, 880); x.restore();
  });
}
function xs8_tree(v) {   // illustrated tree in night colours: 0 near (dark, rim light top right), 1 mid (hazy blue)
  const im = XS8_IMG.tree; if (!im) return null;
  return xs8_cv('tree' + v, im.width, im.height, (x, c) => {
    x.drawImage(im, 0, 0); x.globalCompositeOperation = 'source-atop';
    const gr = x.createLinearGradient(0, 0, 0, c.height);
    if (v === 0) { gr.addColorStop(0, 'rgba(36,54,112,0.6)'); gr.addColorStop(1, 'rgba(10,14,40,0.88)'); } else { gr.addColorStop(0, 'rgba(96,104,176,0.7)'); gr.addColorStop(1, 'rgba(74,78,146,0.84)'); }
    x.fillStyle = gr; x.fillRect(0, 0, c.width, c.height);
    const rim = mk(c.width, c.height), r = rim.getContext('2d');
    r.drawImage(im, 0, 0); r.globalCompositeOperation = 'source-in'; r.fillStyle = '#e6ebff'; r.fillRect(0, 0, c.width, c.height);
    r.globalCompositeOperation = 'destination-out'; r.drawImage(im, -7, 6);
    x.globalAlpha = v === 0 ? 0.55 : 0.3; x.drawImage(rim, 0, 0);
  });
}

// ---------- reindeer sleigh (side silhouette), origin at the sleigh, flying right; 10 gallop frames cached ----------
const XS8_TK = 1.25, XS8_TP = 22, XS8_TB = { x0: -150, y0: -205, x1: 580, y1: 92 }, XS8_TA = { x: 215, y: -45 };
function xs8_taper(x, ax, ay, bx, by, wa, wb) {
  const d = Math.hypot(bx - ax, by - ay) || 1, nx = -(by - ay) / d, ny = (bx - ax) / d;
  x.beginPath(); x.moveTo(ax + nx * wa / 2, ay + ny * wa / 2); x.lineTo(bx + nx * wb / 2, by + ny * wb / 2); x.lineTo(bx - nx * wb / 2, by - ny * wb / 2); x.lineTo(ax - nx * wa / 2, ay - ny * wa / 2); x.closePath(); x.fill();
  x.beginPath(); x.moveTo(ax + wa / 2, ay); x.arc(ax, ay, wa / 2, 0, 7); x.moveTo(bx + wb / 2, by); x.arc(bx, by, wb / 2, 0, 7); x.fill();
}
function xs8_limb(x, ax, ay, a1, l1, a2, l2, w0, w1, w2, e) {   // two-segment leg + hoof
  const kx = ax + Math.cos(a1) * l1, ky = ay + Math.sin(a1) * l1, hx = kx + Math.cos(a2) * l2, hy = ky + Math.sin(a2) * l2;
  xs8_taper(x, ax, ay, kx, ky, w0 + e, w1 + e); xs8_taper(x, kx, ky, hx, hy, w1 + e, w2 + e);
  x.beginPath(); x.ellipse(hx + Math.cos(a2) * 2.5, hy + Math.sin(a2) * 2.5, (w2 + 4 + e) / 2, (w2 + 1.5 + e) / 2, a2, 0, 7); x.fill();
}
function xs8_legs(x, A, e, front, hind) {   // flying gallop: front legs reach and tuck, hind legs kick straight back
  const fa = 0.55 + 0.45 * Math.sin(A), ha = 2.05 + 0.3 * Math.sin(A + Math.PI);
  xs8_limb(x, front[0], front[1], fa, 24, fa + 1.3 + 0.5 * Math.cos(A), 24, 15, 8, 6, e);
  xs8_limb(x, hind[0], hind[1], ha, 27, ha + 0.5 + 0.25 * Math.cos(A + Math.PI), 31, 22, 9, 6.5, e);
}
function xs8_antler(x, bx, by, k, w, e) {   // antler: main beam sweeps back and up, tip turns forward, tines point forward
  x.lineWidth = w + e; x.lineCap = 'round'; x.lineJoin = 'round';
  x.beginPath(); x.moveTo(bx, by); x.bezierCurveTo(bx - 10 * k, by - 22 * k, bx - 22 * k, by - 40 * k, bx - 18 * k, by - 58 * k); x.bezierCurveTo(bx - 16 * k, by - 70 * k, bx - 6 * k, by - 78 * k, bx + 6 * k, by - 82 * k); x.stroke();
  x.lineWidth = w * 0.72 + e; x.beginPath();
  for (const [a, b, c, d] of [[-2, -6, 16, -13], [-5, -15, 14, -24], [-14, -33, 2, -46], [-19, -50, -5, -66], [-17, -62, -31, -73]]) { x.moveTo(bx + a * k, by + b * k); x.quadraticCurveTo(bx + (a + c) * 0.5 * k, by + Math.min(b, d) * k, bx + c * k, by + d * k); }
  x.stroke();
}
function xs8_deer(x, ph, e, col, far, nose) {
  const A = ph * 6.2832;
  x.fillStyle = far; x.strokeStyle = far;
  xs8_legs(x, A + 0.8, e, [28, 4], [-46, 2]);   // far-side legs (darker, behind the body)
  xs8_antler(x, 57, -64, 0.94, 4.2, e);
  x.fillStyle = col; x.strokeStyle = col;
  x.beginPath(); x.moveTo(-50, -16);
  x.bezierCurveTo(-32, -25, 4, -21, 26, -25); x.bezierCurveTo(36, -30, 46, -46, 56, -60); x.bezierCurveTo(60, -68, 70, -70, 78, -64);
  x.bezierCurveTo(86, -58, 94, -52, 100, -47); x.bezierCurveTo(105, -43, 102, -37, 96, -38); x.bezierCurveTo(88, -38, 78, -41, 70, -42);
  x.bezierCurveTo(64, -38, 58, -30, 55, -22); x.lineTo(60, -16); x.lineTo(54, -13); x.lineTo(57, -7); x.lineTo(51, -4);
  x.bezierCurveTo(50, 8, 42, 18, 28, 20); x.bezierCurveTo(8, 23, -22, 22, -38, 17); x.bezierCurveTo(-54, 14, -63, 2, -60, -7); x.bezierCurveTo(-59, -12, -55, -15, -50, -16);
  x.closePath(); x.fill(); if (e) { x.lineWidth = e; x.lineJoin = 'round'; x.stroke(); }
  x.beginPath(); x.moveTo(64, -62); x.quadraticCurveTo(52, -75, 45, -73); x.quadraticCurveTo(51, -64, 59, -58); x.fill(); if (e) x.stroke();   // ear
  x.beginPath(); x.moveTo(-52, -15); x.quadraticCurveTo(-64, -27, -62, -31); x.quadraticCurveTo(-55, -25, -47, -17); x.fill(); if (e) x.stroke();   // 短尾巴
  xs8_legs(x, A, e, [36, 8], [-42, 6]);
  xs8_antler(x, 62, -66, 1, 4.6, e);
  if (nose === undefined) return;
  // moonlit details so the close-up reads as a reindeer: back and neck highlight, pale throat ruff, long muzzle, eye, antler shine
  x.lineCap = 'round'; x.lineJoin = 'round';
  x.strokeStyle = 'rgba(132,148,214,0.5)'; x.lineWidth = 2.2; x.beginPath(); x.moveTo(-44, -19); x.bezierCurveTo(-28, -26, 4, -22, 25, -26); x.bezierCurveTo(35, -31, 45, -46, 55, -60); x.stroke();
  x.strokeStyle = 'rgba(170,182,232,0.62)'; x.lineWidth = 2.4; x.beginPath();
  for (const [a, b, c, d] of [[63, -36, 55, -25], [60, -28, 52, -15], [57, -20, 50, -7], [53, -12, 46, 1]]) { x.moveTo(a, b); x.quadraticCurveTo((a + c) / 2 - 3, (b + d) / 2, c, d); }
  x.stroke();
  x.fillStyle = '#273064'; x.beginPath(); x.moveTo(66, -62); x.bezierCurveTo(76, -66, 88, -56, 99, -47); x.bezierCurveTo(102, -43, 99, -39, 94, -40); x.bezierCurveTo(86, -41, 76, -44, 70, -45); x.bezierCurveTo(66, -50, 64, -57, 66, -62); x.fill();   // face plate
  x.fillStyle = '#343e7a'; x.beginPath(); x.ellipse(95, -43.5, 6.5, 4.4, 0.45, 0, 7); x.fill();   // muzzle
  x.strokeStyle = '#090b22'; x.lineWidth = 1.4; x.beginPath(); x.moveTo(97, -38.5); x.quadraticCurveTo(92, -38, 88, -40); x.stroke();   // mouth
  x.fillStyle = '#eef1ff'; x.beginPath(); x.ellipse(77.5, -56.5, 2.6, 2, 0.4, 0, 7); x.fill(); x.fillStyle = '#0a0c24'; x.beginPath(); x.arc(78.2, -56.2, 1.2, 0, 7); x.fill();   // eye
  x.strokeStyle = 'rgba(206,214,255,0.7)'; x.lineWidth = 1.3; x.beginPath(); x.moveTo(62, -66); x.bezierCurveTo(52, -88, 40, -104, 44, -124); x.bezierCurveTo(46, -136, 56, -144, 68, -148); x.stroke();   // antler shine (follows the near antler's main beam)
  x.strokeStyle = '#a82a44'; x.lineWidth = 5; x.lineCap = 'round'; x.beginPath(); x.moveTo(44, -40); x.quadraticCurveTo(50, -28, 56, -20); x.stroke();   // collar + bell
  x.fillStyle = '#ffd77a'; x.beginPath(); x.arc(54, -14, 3.6, 0, 7); x.fill(); x.fillStyle = '#fff6d8'; x.beginPath(); x.arc(53, -15.2, 1.3, 0, 7); x.fill();
  if (nose) {   // lead reindeer: glowing red nose
    x.save(); x.globalCompositeOperation = 'lighter'; x.drawImage(tintDot('#ff4a40'), 100 - 16, -41 - 16, 32, 32); x.restore();
    x.fillStyle = '#ff6a5a'; x.beginPath(); x.arc(101, -41.5, 3.6, 0, 7); x.fill();
  }
}
function xs8_sleigh(x, e, body, dark, detail) {
  x.strokeStyle = body; x.lineCap = 'round'; x.lineJoin = 'round';
  const runner = () => { x.beginPath(); x.moveTo(-124, 44); x.bezierCurveTo(-138, 50, -130, 62, -112, 62); x.bezierCurveTo(-60, 66, 20, 66, 72, 60); x.bezierCurveTo(98, 56, 114, 40, 110, 22); x.bezierCurveTo(107, 10, 94, 10, 94, 20); x.bezierCurveTo(94, 27, 102, 28, 103, 22); };
  x.lineWidth = 5 + e; runner(); x.stroke();
  x.lineWidth = 4 + e; x.beginPath(); for (const sx of [-84, -24, 36]) { x.moveTo(sx, 38); x.lineTo(sx + 2, 62); } x.stroke();
  const shell = () => { x.beginPath(); x.moveTo(-100, 42); x.bezierCurveTo(-116, 22, -120, -16, -110, -42); x.bezierCurveTo(-104, -60, -84, -60, -86, -46); x.bezierCurveTo(-88, -36, -80, -26, -66, -24); x.lineTo(12, -22); x.bezierCurveTo(34, -24, 50, -34, 62, -50); x.bezierCurveTo(70, -62, 88, -62, 86, -48); x.bezierCurveTo(84, -38, 72, -40, 74, -30); x.bezierCurveTo(76, -6, 64, 28, 40, 42); x.closePath(); };
  // gift sack and Santa (inside the body, drawn first)
  x.fillStyle = dark; x.strokeStyle = dark; x.lineWidth = e;
  x.save(); x.translate(-96, -82); x.rotate(-0.35); x.fillRect(-11 - e / 2, -11 - e / 2, 22 + e, 20 + e); x.restore();
  x.beginPath(); x.ellipse(-76, -50, 34 + e / 2, 30 + e / 2, -0.2, 0, 7); x.fill();
  x.beginPath(); x.moveTo(-72, -76); x.lineTo(-60, -93); x.lineTo(-52, -87); x.lineTo(-62, -73); x.closePath(); x.fill(); if (e) x.stroke();
  x.beginPath(); x.ellipse(-34, -40, 26 + e / 2, 25 + e / 2, 0, 0, 7); x.fill();
  x.beginPath(); x.arc(-22, -72, 12 + e / 2, 0, 7); x.fill();
  x.beginPath(); x.ellipse(-13, -63, 9 + e / 2, 13 + e / 2, 0.3, 0, 7); x.fill();
  x.beginPath(); x.moveTo(-10, -78); x.bezierCurveTo(-12, -94, -24, -102, -36, -98); x.bezierCurveTo(-42, -96, -46, -90, -48, -86); x.lineTo(-40, -86); x.bezierCurveTo(-38, -84, -36, -80, -35, -77); x.closePath(); x.fill(); if (e) x.stroke();
  x.beginPath(); x.arc(-48, -86, 5.5 + e / 2, 0, 7); x.fill();
  x.lineWidth = 9 + e; x.beginPath(); x.moveTo(-24, -50); x.lineTo(2, -46); x.stroke();
  x.fillStyle = body; x.strokeStyle = body; shell(); x.fill(); if (e) { x.lineWidth = e; x.stroke(); }
  if (!detail) return;
  x.save(); shell(); x.clip(); const gr = x.createLinearGradient(0, -60, 0, 44); gr.addColorStop(0, 'rgba(120,30,58,0.55)'); gr.addColorStop(1, 'rgba(40,10,30,0)'); x.fillStyle = gr; x.fillRect(-130, -70, 230, 120); x.restore();
  x.strokeStyle = '#e8c070'; x.lineWidth = 2.4; x.beginPath(); x.moveTo(-100, 40); x.bezierCurveTo(-116, 22, -120, -16, -110, -42); x.bezierCurveTo(-104, -60, -84, -60, -86, -46); x.moveTo(12, -22); x.bezierCurveTo(34, -24, 50, -34, 62, -50); x.bezierCurveTo(70, -62, 88, -62, 86, -48); x.stroke();
  x.lineWidth = 1.6; x.beginPath(); x.moveTo(-96, 30); x.bezierCurveTo(-40, 34, 20, 32, 52, 24); x.stroke();
  star4(x, -30, 8, 10, '#ffd884', 0.95);
  x.strokeStyle = '#e2b866'; x.lineWidth = 3; runner(); x.stroke(); x.strokeStyle = 'rgba(255,244,210,0.8)'; x.lineWidth = 1; runner(); x.stroke();
  x.fillStyle = '#aeb6d8'; x.beginPath(); x.ellipse(-22, -78, 13, 3.5, 0, 0, 7); x.fill(); x.beginPath(); x.arc(-48, -86, 5, 0, 7); x.fill();   // hat trim, pompom, beard (moonlit white)
  x.fillStyle = 'rgba(174,182,216,0.75)'; x.beginPath(); x.ellipse(-12, -61, 7, 10, 0.3, 0, 7); x.fill();
  x.save(); x.globalCompositeOperation = 'lighter'; x.drawImage(tintDot('#ffc764'), 92 - 22, -36 - 22, 44, 44); x.restore();   // small lantern at the front
  x.strokeStyle = '#7a5a30'; x.lineWidth = 1.4; x.beginPath(); x.moveTo(86, -48); x.lineTo(92, -40); x.stroke();
  x.fillStyle = '#fff0c0'; x.beginPath(); x.arc(92, -36, 3.4, 0, 7); x.fill();
}
const XS8_DEER = [[430, -26, 0.0, true], [250, -10, 0.37, false]];   // [x, y, 動作錯開, 帶頭]
function xs8_team(x, ph, e, rim) {
  const C = rim ? { far: rim, farLeg: rim, near: rim, nearLeg: rim, body: rim, dark: rim } : { far: '#0e1130', farLeg: '#0a0c26', near: '#171c3c', nearLeg: '#10142f', body: '#231a3a', dark: '#2a1a34' };
  const bob = (o) => Math.sin((ph + o) * 6.2832) * 3;
  for (const [dx, dy, o] of XS8_DEER) { x.save(); x.translate(dx + 16, dy - 9 + bob(o + 0.3)); x.scale(0.94, 0.94); xs8_deer(x, ph + o + 0.27, e, C.far, C.farLeg); x.restore(); }
  if (!rim) {   // reins, harness bells
    x.strokeStyle = '#d7ad62'; x.lineWidth = 2; x.lineCap = 'round'; x.beginPath(); x.moveTo(74, -18); x.lineTo(222, -6 + bob(0.37)); x.lineTo(296, -18 + bob(0.37)); x.lineTo(402, -22 + bob(0)); x.lineTo(476, -34 + bob(0)); x.stroke();
    x.lineWidth = 1.3; x.beginPath(); x.moveTo(2, -46); x.quadraticCurveTo(160, -30, 318, -52 + bob(0.37)); x.lineTo(500, -70 + bob(0)); x.stroke();
    for (const [bx, by] of [[110, -15], [150, -12], [190, -9], [350, -20], [384, -21]]) { x.fillStyle = '#ffd77a'; x.beginPath(); x.arc(bx, by + 2, 3, 0, 7); x.fill(); x.fillStyle = '#fff8e0'; x.beginPath(); x.arc(bx - 0.8, by + 1, 1.1, 0, 7); x.fill(); }
  }
  xs8_sleigh(x, e, C.body, C.dark, !rim);
  for (const [dx, dy, o, lead] of [XS8_DEER[1], XS8_DEER[0]]) { x.save(); x.translate(dx, dy + bob(o)); xs8_deer(x, ph + o, e, C.near, C.nearLeg, rim ? undefined : lead); x.restore(); }
}
function xs8_teamFrame(f) {
  const B = XS8_TB, K = XS8_TK, p = XS8_TP, w = (B.x1 - B.x0 + p * 2) * K, h = (B.y1 - B.y0 + p * 2) * K;
  return xs8_cv('team' + f, w, h, (x, c) => {
    const ph = f / 10, place = (q) => { q.setTransform(K, 0, 0, K, (p - B.x0) * K, (p - B.y0) * K); };
    const rim = mk(c.width, c.height), r = rim.getContext('2d'); place(r); xs8_team(r, ph, 3.4, '#e2e8ff');
    x.filter = 'blur(6px)'; x.globalAlpha = 0.85; x.drawImage(rim, 0, 0); x.filter = 'none'; x.globalAlpha = 1; x.drawImage(rim, 0, 0);   // moonlight rim + glow
    place(x); xs8_team(x, ph, 0, null);
  });
}
function xs8_teamAt(ctx, S, a = 1) {   // S：{ x, y, s, face, rot, ph }
  const f = ((Math.floor(S.ph * 10) % 10) + 10) % 10, c = xs8_teamFrame(f), K = XS8_TK, B = XS8_TB, p = XS8_TP;
  ctx.save(); ctx.globalAlpha *= a; ctx.translate(S.x, S.y); ctx.rotate(S.rot); ctx.scale(S.face * S.s / K, S.s / K);
  ctx.drawImage(c, -(p - B.x0 + XS8_TA.x) * K, -(p - B.y0 + XS8_TA.y) * K); ctx.restore();
}
function xs8_raw(t) {   // main sleigh route (world coords): right-to-left across the moon, then climb back up to it (the dive is xs8_dive)
  const T = XS8_T, M = XS8_MOON;
  if (t >= T.enter - 0.05 && t < 2.95) { const u = t - T.bell; return { x: M.x - 470 * u - 212 * u * Math.abs(u), y: M.y - 48 * u + 10 * Math.sin(u * 3), s: 0.55, face: -1 }; }
  if (t >= T.ret && t < T.back) { const u = lin(t, T.ret, T.back); return { x: mixv(420, M.x, eio(u)), y: mixv(640, M.y + 6, u) - Math.sin(u * Math.PI) * 120, s: mixv(0.11, 0.2, u), face: 1 }; }
  return null;
}
function xs8_at(t) {
  const S = xs8_raw(t); if (!S) return null;
  const a = xs8_raw(t - 0.02) || S, b = xs8_raw(t + 0.02) || S, vx = b.x - a.x, vy = b.y - a.y;
  S.rot = vx || vy ? clamp(S.face > 0 ? Math.atan2(vy, vx) : Math.atan2(-vy, -vx), -0.3, 0.3) : 0; S.ph = t * 2.4; return S;
}
function xs8_off(S, lx, ly) { const c = Math.cos(S.rot), s = Math.sin(S.rot), X = lx * S.face * S.s, Y = ly * S.s; return [S.x + X * c - Y * s, S.y + X * s + Y * c]; }
// ---------- dive (5.15 to 6.4): the team turns towards the camera and grazes past it on the right ----------
// Camera space: eye at the origin looking down +Z, screen = centre + XS8_F * (X, Y) / Z. The team is a rigid body
// (sleigh, second pair, lead pair) along its heading; every part is a side silhouette drawn at its own depth, turned to
// its projected heading and squeezed along the body by the foreshortening, so the lead pair is nearest and largest.
const XS8_F = 1000, XS8_PARTS = [['s', 0, 0, 0], ['p', 250, -10, 2], ['l', 430, -26, 0]];   // [kind, along the body, up, frame offset]
const XS8_PB = { s: { x0: -146, y0: -112, x1: 120, y1: 74 }, p: { x0: -72, y0: -108, x1: 128, y1: 72 } }, XS8_PK = 2.2, XS8_PP = 14;
function xs8_part(kind, f) {   // one part as a cached silhouette with the moonlight rim (6 gallop frames for the pairs)
  const B = XS8_PB[kind === 's' ? 's' : 'p'], K = XS8_PK, p = XS8_PP;
  return xs8_cv('pt' + kind + f, (B.x1 - B.x0 + p * 2) * K, (B.y1 - B.y0 + p * 2) * K, (x, c) => {
    const place = (q) => q.setTransform(K, 0, 0, K, (p - B.x0) * K, (p - B.y0) * K);
    const paint = (q, e, rim) => {
      const C = rim ? { far: rim, farLeg: rim, near: rim, nearLeg: rim, body: rim, dark: rim } : { far: '#0e1130', farLeg: '#0a0c26', near: '#171c3c', nearLeg: '#10142f', body: '#231a3a', dark: '#2a1a34' };
      if (kind === 's') { xs8_sleigh(q, e, C.body, C.dark, !rim); return; }
      const ph = f / 6; q.save(); q.translate(16, -9); q.scale(0.94, 0.94); xs8_deer(q, ph + 0.27, e, C.far, C.farLeg); q.restore();
      xs8_deer(q, ph, e, C.near, C.nearLeg, rim ? undefined : kind === 'l');
    };
    const rim = mk(c.width, c.height), r = rim.getContext('2d'); place(r); paint(r, 3.4, '#e2e8ff');
    x.filter = 'blur(6px)'; x.globalAlpha = 0.85; x.drawImage(rim, 0, 0); x.filter = 'none'; x.globalAlpha = 1; x.drawImage(rim, 0, 0);
    place(x); paint(x, 0, null);
  });
}
let xs8_D0 = null;
function xs8_dive0() {   // where the climb ends (5.15) in camera space; the dive starts from there
  if (xs8_D0) return xs8_D0;
  const c = xs8_cam(XS8_T.back), S = xs8_at(XS8_T.back - 0.001), [wx, wy] = xs8_off(S, -XS8_TA.x, -XS8_TA.y), s0 = S.s * c.z;
  const X0 = c.z * (wx - c.fx) / s0, Y0 = (c.sy + c.z * (wy - c.fy) - 540) / s0, Z0 = XS8_F / s0, P = { x: 150, y: 70, z: XS8_F / 3 };   // P: sleigh at the climax (6.26)
  const d = [P.x - X0, P.y - Y0, P.z - Z0];
  return (xs8_D0 = { X0, Y0, Z0, P, sx0: X0 * s0, sy0: Y0 * s0, sx1: 480, sy1: 130, vp: [960 + XS8_F * d[0] / d[2], 540 + XS8_F * d[1] / d[2]] });
}
function xs8_divePos(u) {   // sleigh origin in camera space at dive progress u (0 at 5.15, 1 at the climax, past 1 it shoots by the camera)
  // Depth closes at a steady ratio per second, so the team visibly grows from the moment it turns at the moon instead of
  // all at once at the end.
  const D = xs8_dive0(), q = clamp(u);
  const Z = u <= 1 ? D.Z0 * Math.pow(D.P.z / D.Z0, Math.pow(q, 1.12)) : D.P.z * Math.max(0.04, 1 - (u - 1) * 6);
  const over = Math.max(0, u - 1);   // x eases out and y eases in: it leaves the moon still heading right, then curves down at the camera
  const sx = mixv(D.sx0, D.sx1, 1 - (1 - q) * (1 - q)) + over * 1900, sy = mixv(D.sy0, D.sy1, Math.pow(q, 1.7)) + over * 900;
  return [sx * Z / XS8_F, sy * Z / XS8_F, Z];
}
function xs8_dive3(t) {   // sleigh origin + heading in camera space (null before the dive)
  const u = (t - XS8_T.back) / (XS8_T.boom - XS8_T.back); if (u < 0) return null;
  const [X, Y, Z] = xs8_divePos(u), a = xs8_divePos(Math.max(0, u - 0.02)), b = xs8_divePos(u + 0.02);
  const h = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], n = Math.hypot(...h) || 1;
  const side = 1 - eio(lin(u, 0, 0.18));   // still facing right as the turn starts
  const hh = [h[0] / n + side * 2, h[1] / n, h[2] / n], m = Math.hypot(...hh);
  return { X, Y, Z, h: hh.map((v) => v / m), u };
}
function xs8_proj(X, Y, Z) { const s = XS8_F / Z; return [960 + X * s, 540 + Y * s, s]; }
function xs8_diveParts(t) {   // parts far to near: { kind, x, y, s, rot, fk, f }
  const R3 = xs8_dive3(t); if (!R3) return [];
  const out = [], [hx, hy, hz] = R3.h, fr = Math.floor(t * 2.6 * 6);
  for (const [kind, ox, oy, fo] of XS8_PARTS) {
    const X = R3.X + hx * ox, Y = R3.Y + hy * ox + oy, Z = R3.Z + hz * ox; if (Z < 70) continue;
    const [x, y, s0] = xs8_proj(X, Y, Z), Z2 = Z + hz * 40; if (Z2 < 60) continue;
    const s = s0 > 3.3 ? 3.3 + (s0 - 3.3) * 0.3 : s0;   // past this size a part sweeps out of frame instead of swallowing it, so the close-up stays a whole reindeer
    const [x2, y2] = xs8_proj(X + hx * 40, Y + hy * 40, Z2), L = Math.hypot(x2 - x, y2 - y);
    out.push({ kind, x, y, s, Z, a: 1 - lin(s0, 4.6, 6.4), rot: clamp(Math.atan2(y2 - y, x2 - x), -0.25, 0.8), fk: clamp(L / (40 * s0), kind === 'l' ? 0.78 : kind === 'p' ? 0.62 : 0.5, 1), f: (fr + fo) % 6 });   // the lead pair keeps most of its profile: head, muzzle and antlers stay readable up close
  }
  return out.sort((a, b) => b.Z - a.Z);
}
function xs8_drawPart(ctx, q, a) {
  const B = XS8_PB[q.kind === 's' ? 's' : 'p'], K = XS8_PK, p = XS8_PP, c = xs8_part(q.kind === 's' ? 's' : q.kind, q.kind === 's' ? 0 : q.f);
  ctx.save(); ctx.globalAlpha *= a; ctx.translate(q.x, q.y); ctx.rotate(q.rot); ctx.scale(q.s * q.fk / K, q.s / K); ctx.drawImage(c, -(p - B.x0) * K, -(p - B.y0) * K); ctx.restore();
}
function xs8_diveTrail(ctx, t) {   // stardust and snow crystals left behind in space: they stay where they were dropped, so they stream back to the moon
  const T = XS8_T, dt = 0.011, base = Math.floor(t / dt), cr = xs8_crystal();
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let k = 0; k < 110; k++) {
    const id = base - k, te = id * dt, age = t - te; if (te < T.back || te > T.boom + 0.06 || age < 0 || age > 1.1) continue;
    const R3 = xs8_dive3(te); if (!R3 || R3.Z < 120) continue;
    const [hx, hy, hz] = R3.h, bx = R3.X - hx * 130, by = R3.Y - hy * 130 + 46, bz = R3.Z - hz * 130; if (bz < 90) continue;
    const [x0, y0, s] = xs8_proj(bx, by, bz), q = age / 1.1, an = R(id, 911) * 6.283, spr = (26 + R(id, 912) * 70) * age * Math.max(0.4, s);
    const x = x0 + Math.cos(an) * spr, y = y0 + Math.sin(an) * spr * 0.7 + age * age * 60 * Math.max(0.4, s), a = Math.pow(1 - q, 1.4);
    if (id % 4 === 0) { const z = (14 + R(id, 913) * 22) * Math.max(0.35, s) * (1 - q * 0.4); ctx.globalAlpha = a * 0.9; ctx.save(); ctx.translate(x, y); ctx.rotate(age * 4 * (id % 8 ? 1 : -1)); ctx.drawImage(cr, -z / 2, -z / 2, z, z); ctx.restore(); continue; }
    const z = (5 + R(id, 914) * 12) * Math.max(0.4, s * 1.4) * (1 - q * 0.5);
    ctx.globalAlpha = a; ctx.drawImage(tintDot(id % 5 ? '#ffd88a' : '#ffffff'), x - z, y - z, z * 2, z * 2);
    if (id % 6 === 1) star4(ctx, x, y, z * 1.6, '#fff3c4', a * 0.9);
  }
  ctx.restore();
}
function xs8_dive(ctx, t) {
  const T = XS8_T; if (t < T.back || t > T.boom + 0.16) return;
  const D = xs8_dive0(), R3 = xs8_dive3(t), u = R3 ? R3.u : 1;
  xs8_streaks(ctx, t, D.vp[0], D.vp[1], lin(t, 5.55, 5.95) * (1 - lin(t, T.boom, T.boom + 0.12)) * (0.6 + 0.4 * u));
  xs8_diveTrail(ctx, t);
  if (t < T.back + 0.35) { const [x, y] = xs8_proj(R3.X, R3.Y, R3.Z), q = lin(t, T.back, T.back + 0.35); star4(ctx, x + 60, y - 10, 30 + 90 * eo(q), '#fff6dc', Math.sin(q * Math.PI)); }   // the turn: a glint on the long whoosh
  const parts = xs8_diveParts(t);
  if (u > 0.55) for (const k of [3, 2, 1]) for (const q of xs8_diveParts(t - k * 0.028)) xs8_drawPart(ctx, q, 0.13 * lin(u, 0.55, 0.8));   // afterimages
  const sl = parts.find((q) => q.kind === 's'), pr = parts.filter((q) => q.kind !== 's');
  if (sl && pr.length) {   // reins from the sleigh to each pair, on the far side of the near parts
    ctx.save(); ctx.strokeStyle = '#d7ad62'; ctx.lineCap = 'round'; ctx.globalAlpha *= 0.9;
    const front = (q, lx, ly) => { const c = Math.cos(q.rot), s = Math.sin(q.rot), X = lx * q.s * q.fk, Y = ly * q.s; return [q.x + X * c - Y * s, q.y + X * s + Y * c]; };
    let [ax, ay] = front(sl, 76, -20);
    for (const q of pr.slice().sort((a, b) => b.Z - a.Z)) { const [bx, by] = front(q, 44, -24); ctx.globalAlpha = 0.9 * Math.min(sl.a, q.a); ctx.lineWidth = Math.max(1.5, 2.2 * Math.min(sl.s, q.s)); ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); [ax, ay] = front(q, 50, -20); }
    ctx.restore();
  }
  for (const q of parts) xs8_drawPart(ctx, q, q.a);   // a part leaving the frame fades on its way out
}
function xs8_dust(ctx, t, t0, t1, o = {}) {   // gold stardust: one grain every dt seconds from the sleigh tail, drifting down, shrinking, fading
  const dt = o.dt ?? 0.016, n = o.n ?? 80, life = o.life ?? 1.3, base = Math.floor(t / dt);
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let k = 0; k < n; k++) {
    const id = base - k, te = id * dt, age = t - te; if (te < t0 || te > t1 || age > life || age < 0) continue;
    const S = o.at ? o.at(te) : xs8_at(te); if (!S) continue;
    const [ex, ey] = xs8_off(S, -300 + R(id, 902) * 60, 96 + R(id, 903) * 18), sp = S.s * 2, q = age / life;
    const x = ex + (R(id, 904) - 0.5) * 40 * sp + Math.sin(age * 3 + id) * 14 * age, y = ey + age * (22 + R(id, 905) * 46) + (R(id, 906) - 0.5) * 30 * sp;
    const a = Math.pow(1 - q, 1.5) * xs8_A, sz = (4 + R(id, 907) * 11) * (0.5 + sp) * (1 - q * 0.6);
    ctx.globalAlpha = a; ctx.drawImage(tintDot(id % 5 ? '#ffd88a' : '#ffffff'), x - sz, y - sz, sz * 2, sz * 2);
    if (id % 7 === 0) star4(ctx, x, y, sz * 1.5, '#fff3c4', a * 0.9);
    if (id % 4 === 0 && q < 0.5) { const g = sz * 4; ctx.globalAlpha = a * 0.12; ctx.drawImage(tintDot('#ffb860'), x - g, y - g, g * 2, g * 2); }
  }
  ctx.restore();
}

// ---------- 禮物雨 ----------
const XS8_GIFTS = (() => {
  const out = [{ i: 0, td: 1.42, tl: XS8_T.land, lx: 700, ly: 1012, h: 230, v: 1, spin: 0, hero: true }];
  for (let i = 1; i < 18; i++) { const z = Math.pow(R(i, 971), 1.3), td = 1.36 + i * 0.055; out.push({ i, td, tl: Math.min(3.95, td + 1.15 + R(i, 972) * 0.75), lx: 360 + R(i, 973) * 1560, ly: 822 + z * 136, h: 24 + z * 46, v: i % 3, spin: (R(i, 974) - 0.5) * 2 }); }
  return out.sort((a, b) => a.ly - b.ly);
})();
function xs8_gift(v) {   // three colours: original mint, red box with green bow, blue box with gold bow
  const im = XS8_IMG.gift; if (!im) return null;
  return xs8_cv('gift' + v, im.width, im.height, (x) => { x.filter = ['none', 'hue-rotate(205deg) saturate(1.3)', 'hue-rotate(60deg) saturate(1.1)'][v]; x.drawImage(im, 0, 0); });
}
function xs8_giftAt(G, t) {   // 回傳 [x, 底部 y, 高, 旋轉]
  const q = lin(t, G.td, G.tl), S = xs8_at(G.td), [dx, dy] = S ? xs8_off(S, -291, -5) : [XS8_MOON.x, XS8_MOON.y];
  const x = mixv(dx, G.lx, eio(q)) + Math.sin(q * 7 + G.i) * 26 * (1 - q), y = mixv(dy, G.ly, Math.pow(q, 1.3));
  const h = G.hero ? mixv(18, G.h, q * q * q) : mixv(G.h * 0.35, G.h, q), rot = G.hero ? Math.sin(q * 5) * 0.4 * (1 - q) : G.spin * (1 - q) * Math.sin(q * 6 + G.i);
  return [x, y, h, rot];
}
function xs8_gifts(ctx, t) {
  const T = XS8_T;
  for (const G of XS8_GIFTS) {
    if (t < G.td) continue;
    const img = xs8_gift(G.v); if (!img) continue;
    if (G.hero && t > T.card + 0.22) continue;
    const landed = t >= G.tl, [x, y, h, rot] = xs8_giftAt(G, t), tb = t - G.tl, w = h * img.width / img.height;
    if (!landed) {   // 落下中：後面拖一點星光
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let k = 1; k <= 4; k++) { const [px, py, ph] = xs8_giftAt(G, t - k * 0.05); const s = ph * 0.5 * (1 - k / 5); ctx.globalAlpha = 0.45 * (1 - k / 5) * xs8_A; ctx.drawImage(tintDot('#ffe1a0'), px - s, py - ph / 2 - s, s * 2, s * 2); }
      ctx.restore();
    }
    const hop = landed ? Math.abs(Math.sin(tb * 10)) * Math.exp(-tb * 6) * h * 0.18 : 0, sq = landed ? 1 - 0.14 * Math.exp(-tb * 14) : 1;
    let a = 1, sc = 1;
    if (G.hero && t > T.card) { const k = lin(t, T.card, T.card + 0.22); a = 1 - k; sc = 1 + k * 0.25; }
    const near = landed ? 1 : lin(lin(t, G.td, G.tl), 0.8, 1);
    if (near > 0) { ctx.save(); ctx.globalAlpha *= 0.35 * near * a; ctx.fillStyle = '#20245e'; ctx.beginPath(); ctx.ellipse(x, y, w * 0.55, h * 0.09, 0, 0, 7); ctx.fill(); ctx.restore(); }
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha *= (0.28 + 0.1 * Math.sin(t * 3 + G.i)) * a + (G.hero && t > T.card - 0.08 ? 0.6 * Math.sin(Math.PI * lin(t, T.card - 0.08, T.card + 0.22)) : 0);
    ctx.drawImage(tintDot('#ffd890'), x - h * 0.9, y - h * 0.5 - h * 0.9, h * 1.8, h * 1.8); ctx.restore();
    ctx.save(); ctx.globalAlpha *= a; ctx.translate(x, y - hop); ctx.rotate(rot); ctx.scale(sc / sq, sc * sq); ctx.drawImage(img, -w / 2, -h, w, h); ctx.restore();
    if (landed && tb < 0.8) {   // snow puff on landing
      const n = G.hero ? 34 : 9, big = G.hero ? 2.4 : 1;
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < n; i++) { const an = Math.PI + R(i + G.i * 50, 975) * Math.PI, d = (0.4 + R(i, 976)) * h * 0.9 * big * eo(tb / 0.8), s = (6 + R(i, 977) * 12) * (h / 60) * (G.hero ? 0.7 : 1);
        ctx.globalAlpha = (1 - tb / 0.8) * 0.75 * xs8_A; ctx.drawImage(tintDot('#f2f5ff'), x + Math.cos(an) * d * 1.4 - s, y + Math.sin(an) * d * 0.45 - s + tb * tb * 60, s * 2, s * 2); }
      ctx.restore();
    }
  }
  if (t >= T.land) ringBurst(ctx, 700, 1012, t - T.land, { r0: 60, r1: 620, sq: 0.18, w: 26, dur: 0.6, col: '#f6f2ff' });
}

// ---------- 留言卡（禮物打開變成的卡片） ----------
function xs8_holly(x, px, py, rot, s) {   // holly leaves + berries
  x.save(); x.translate(px, py); x.rotate(rot); x.scale(s, s);
  for (const a of [-0.55, 0.5, 1.6]) {
    x.save(); x.rotate(a); const L = 62, Wd = 19, n = 4;
    x.beginPath(); x.moveTo(0, 0);
    for (let i = 1; i <= n; i++) { const u = i / n, um = (i - 0.5) / n; x.quadraticCurveTo(L * um, -Wd * 0.55 * Math.sin(Math.PI * um), L * u, -Wd * Math.sin(Math.PI * u) - (i < n ? 4 : 0)); }
    for (let i = n - 1; i >= 0; i--) { const u = i / n, um = (i + 0.5) / n; x.quadraticCurveTo(L * um, Wd * 0.55 * Math.sin(Math.PI * um), L * u, Wd * Math.sin(Math.PI * u) + (i > 0 ? 4 : 0)); }
    const gr = x.createLinearGradient(0, -Wd, 0, Wd); gr.addColorStop(0, '#4f9a58'); gr.addColorStop(1, '#1f5a34'); x.fillStyle = gr; x.fill();
    x.strokeStyle = 'rgba(200,240,190,0.55)'; x.lineWidth = 2; x.beginPath(); x.moveTo(4, 0); x.lineTo(L - 6, 0); x.stroke(); x.restore();
  }
  for (const [bx, by] of [[-4, -8], [9, -3], [-1, 8]]) { const gr = x.createRadialGradient(bx - 3, by - 3, 1, bx, by, 9); gr.addColorStop(0, '#ff8a8a'); gr.addColorStop(0.6, '#d8283e'); gr.addColorStop(1, '#8a1024'); x.fillStyle = gr; x.beginPath(); x.arc(bx, by, 9, 0, 7); x.fill(); x.fillStyle = 'rgba(255,255,255,0.85)'; x.beginPath(); x.arc(bx - 3, by - 3.5, 2.2, 0, 7); x.fill(); }
  x.restore();
}
function xs8_cardBg() {
  const C = XS8_CARD, pad = 90;
  return xs8_cv('card', C.w + pad * 2, C.h + pad * 2, (x) => {
    x.translate(pad, pad); const w = C.w, h = C.h;
    x.save(); x.shadowColor = 'rgba(6,4,30,0.62)'; x.shadowBlur = 46; x.shadowOffsetY = 16;
    let gr = x.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#fff2c8'); gr.addColorStop(0.3, '#e3ae58'); gr.addColorStop(0.55, '#fff0c6'); gr.addColorStop(0.8, '#d69c48'); gr.addColorStop(1, '#f6d58e');
    x.fillStyle = gr; x.beginPath(); x.roundRect(0, 0, w, h, 38); x.fill(); x.restore();
    gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#fffcf4'); gr.addColorStop(1, '#f6e8d0');
    x.fillStyle = gr; x.beginPath(); x.roundRect(10, 10, w - 20, h - 20, 30); x.fill();
    x.save(); x.beginPath(); x.roundRect(10, 10, w - 20, h - 20, 30); x.clip();
    x.strokeStyle = 'rgba(214,186,150,0.2)'; x.lineWidth = 2; x.lineCap = 'round';
    for (let i = 0; i < 28; i++) { const px = 40 + R(i, 921) * (w - 80), py = 40 + R(i, 922) * (h - 80), r = 9 + R(i, 923) * 15; x.beginPath(); for (let k = 0; k < 3; k++) { const a = k * Math.PI / 3 + R(i, 924); x.moveTo(px + Math.cos(a) * r, py + Math.sin(a) * r); x.lineTo(px - Math.cos(a) * r, py - Math.sin(a) * r); } x.stroke(); }
    gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,0.7)'); gr.addColorStop(0.16, 'rgba(255,255,255,0)'); gr.addColorStop(0.84, 'rgba(150,100,60,0)'); gr.addColorStop(1, 'rgba(150,100,60,0.14)'); x.fillStyle = gr; x.fillRect(0, 0, w, h);
    x.restore();
    x.strokeStyle = 'rgba(196,64,86,0.55)'; x.lineWidth = 3; x.lineCap = 'round'; x.setLineDash([1, 10]); x.beginPath(); x.roundRect(26, 26, w - 52, h - 52, 22); x.stroke(); x.setLineDash([]);
    xs8_holly(x, w - 46, h - 40, -0.4, 0.95); xs8_holly(x, 44, h - 38, 0.2, 0.75);
    if (XS8_IMG.orn) { x.save(); x.translate(w - 30, 20); x.rotate(0.22); x.drawImage(XS8_IMG.orn, -62, -70, 124, 141); x.restore(); }
  });
}
function xs8_ribbon(ctx, cx, cy, ok) {   // 名字緞帶：長度跟著名字，太長就縮字
  ctx.save(); ctx.font = nwFont(56); const nw = ctx.measureText(P.name).width, bw = clamp(nw + 150, 460, 940), bh = 82;
  for (const d of [-1, 1]) {
    const ex = cx + d * bw / 2;
    ctx.fillStyle = '#8e1b36'; ctx.beginPath(); ctx.moveTo(ex - d * 30, cy - 26); ctx.lineTo(ex + d * 70, cy - 18); ctx.lineTo(ex + d * 46, cy + 10); ctx.lineTo(ex + d * 70, cy + 40); ctx.lineTo(ex - d * 30, cy + 36); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#5c0e22'; ctx.beginPath(); ctx.moveTo(ex - d * 2, cy + bh / 2 - 6); ctx.lineTo(ex - d * 26, cy + bh / 2 - 6); ctx.lineTo(ex - d * 26, cy + 40); ctx.closePath(); ctx.fill();
  }
  const x0 = cx - bw / 2, band = () => { ctx.beginPath(); ctx.moveTo(x0, cy - bh / 2 + 5); ctx.quadraticCurveTo(cx, cy - bh / 2 - 7, x0 + bw, cy - bh / 2 + 5); ctx.lineTo(x0 + bw, cy + bh / 2 + 3); ctx.quadraticCurveTo(cx, cy + bh / 2 - 9, x0, cy + bh / 2 + 3); ctx.closePath(); };
  let gr = ctx.createLinearGradient(0, cy - bh / 2, 0, cy + bh / 2); gr.addColorStop(0, '#f6697f'); gr.addColorStop(0.45, '#d23656'); gr.addColorStop(1, '#a11f3f');
  ctx.save(); ctx.shadowColor = 'rgba(40,0,20,0.45)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 6; band(); ctx.fillStyle = gr; ctx.fill(); ctx.restore();
  ctx.save(); band(); ctx.clip(); gr = ctx.createLinearGradient(0, cy - bh / 2, 0, cy); gr.addColorStop(0, 'rgba(255,255,255,0.32)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = gr; ctx.fillRect(x0, cy - bh / 2 - 10, bw, bh / 2 + 10); ctx.restore();
  ctx.strokeStyle = '#ffd98c'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(x0 + 4, cy - bh / 2 + 12); ctx.quadraticCurveTo(cx, cy - bh / 2, x0 + bw - 4, cy - bh / 2 + 12); ctx.moveTo(x0 + 4, cy + bh / 2 - 4); ctx.quadraticCurveTo(cx, cy + bh / 2 - 16, x0 + bw - 4, cy + bh / 2 - 4); ctx.stroke();
  ctx.shadowColor = 'rgba(90,0,24,0.7)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 3;
  nwFitDraw(ctx, P.name, P.name, cx, cy, bw - 120, nwFont(56), '#fff8ea', 'center', ok ? 'name' : null);
  ctx.restore();
}
function xs8_card(ctx, t, k, rev, ok) {
  const C = XS8_CARD, bg = xs8_cardBg(), s = k < 1 ? 0.15 + 0.85 * eback(k, 1.5) : 1, y = mixv(900, C.y, eo(k));
  ctx.save(); ctx.translate(C.x, y); ctx.rotate((1 - eo(k)) * -0.14); ctx.scale(s, s); ctx.translate(-C.x, -C.y);
  ctx.drawImage(bg, C.x - bg.width / 2, C.y - bg.height / 2);
  const fam = nwFont(24).split('px ')[1];
  if (P.msg) drawMsg(ctx, P.msg, C.x, C.y + 32, C.w - 130, C.h - 124, { max: 58, min: 26, fill: '#4a2232', fam, reveal: rev, box: ok });
  else { ctx.save(); ctx.globalAlpha *= clamp(rev / 6); nwFitDraw(ctx, LX('thanks'), LX('thanks'), C.x, C.y + 26, C.w - 200, nwFont(78), '#4a2232', 'center', ok && rev >= 6 ? 'msg' : null); ctx.restore(); }
  if (P.msg && rev < msgLen() && Math.floor(t * 4) % 2) { ctx.fillStyle = 'rgba(74,34,50,0.6)'; ctx.fillRect(C.x + C.w / 2 - 84, C.y + C.h / 2 - 70, 18, 34); }
  xs8_ribbon(ctx, C.x, C.y - C.h / 2 + 4, ok);
  for (let i = 0; i < 4; i++) { const ph = (t * 0.7 + i * 0.25) % 1, sp = Math.sin(ph * Math.PI); star4(ctx, C.x + [-1, 1, -1, 1][i] * (C.w / 2 - 6), C.y + [-1, -1, 1, 1][i] * (C.h / 2 - 6), 8 + sp * 16, '#fff6d0', sp * ctx.globalAlpha); }
  ctx.restore();
}

// ---------- Santa hat for the character ----------
function xs8_hat() {   // 以角色高 1000 為準畫好，貼的時候縮放；白色外框跟角色描邊一致
  return xs8_cv('hat', 330, 230, (x) => {
    x.translate(132, 156);
    const cone = () => { x.beginPath(); x.moveTo(-80, -4); x.bezierCurveTo(-78, -66, -34, -116, 24, -122); x.bezierCurveTo(70, -126, 110, -100, 128, -56); x.bezierCurveTo(116, -62, 98, -76, 80, -80); x.bezierCurveTo(70, -56, 76, -28, 80, -4); x.closePath(); };
    const fur = (pad) => { for (let i = 0; i < 11; i++) { const bx = -84 + i * 16.8, by = Math.sin(i * 1.7) * 3, r = 17 + R(i, 931) * 5 + pad; x.moveTo(bx + r, by); x.arc(bx, by, r, 0, 7); } };
    x.fillStyle = '#ffffff'; x.strokeStyle = '#ffffff'; x.lineWidth = 12; x.lineJoin = 'round';
    cone(); x.fill(); x.stroke(); x.beginPath(); fur(6); x.fill(); x.beginPath(); x.arc(128, -54, 30, 0, 7); x.fill();
    let gr = x.createLinearGradient(-70, -120, 90, 0); gr.addColorStop(0, '#ff8c95'); gr.addColorStop(0.38, '#ea3a52'); gr.addColorStop(1, '#8e122d');
    cone(); x.fillStyle = gr; x.fill();
    x.save(); cone(); x.clip(); x.filter = 'blur(4px)'; x.globalAlpha = 0.5; x.strokeStyle = '#ffd6dc'; x.lineWidth = 9; x.beginPath(); x.moveTo(-66, -10); x.bezierCurveTo(-62, -60, -30, -98, 18, -108); x.stroke();
    x.globalAlpha = 0.45; x.fillStyle = '#5a0a1e'; x.beginPath(); x.ellipse(0, 4, 96, 22, 0, 0, 7); x.fill(); x.beginPath(); x.ellipse(96, -70, 24, 30, 0.6, 0, 7); x.fill(); x.restore();
    gr = x.createLinearGradient(0, -24, 0, 24); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.6, '#f1f2fa'); gr.addColorStop(1, '#c4c9e2');
    for (let i = 0; i < 11; i++) { const bx = -84 + i * 16.8, by = Math.sin(i * 1.7) * 3, r = 17 + R(i, 931) * 5, g2 = x.createRadialGradient(bx - r * 0.3, by - r * 0.45, 1, bx, by, r); g2.addColorStop(0, '#ffffff'); g2.addColorStop(0.65, '#f2f3fa'); g2.addColorStop(1, '#c9cee6'); x.fillStyle = g2; x.beginPath(); x.arc(bx, by, r, 0, 7); x.fill(); }
    gr = x.createRadialGradient(119, -64, 3, 128, -54, 26); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.7, '#eef0f8'); gr.addColorStop(1, '#c3c8e0'); x.fillStyle = gr; x.beginPath(); x.arc(128, -54, 24, 0, 7); x.fill();
  });
}
function xs8_hatOn(x, gx, gy, gh, rot) {   // put the hat above the face
  const [fx, fy] = facePos(gx, gy, gh), hx = fx + 0.004 * gh - gx, hy = fy - 0.094 * gh - gy, c = Math.cos(rot), s = Math.sin(rot), sc = gh / 1000;
  x.save(); x.translate(gx + hx * c - hy * s, gy + hx * s + hy * c); x.rotate(rot - 0.14); x.scale(sc, sc); x.drawImage(xs8_hat(), -132, -156); x.restore();
}
let xs8_gs = null;
function xs8_girlSprite() {   // outline + character + hat baked into one sprite; the outline alone is 26 full-size draws per frame
  const pal = PAL[CFG.pal] || PAL.gold, col = pal.edge[1], hat = GIRL.width === xs8_defW && GIRL.height === xs8_defH;
  if (xs8_gs && xs8_gs.img === GIRL && xs8_gs.col === col && xs8_gs.hat === hat) return xs8_gs;
  const gh = XS8_GIRL.h, w = GIRL.width * gh / GIRL.height, px = 70, top = 180, c = mk(Math.ceil(w + px * 2), Math.ceil(gh + top + 24)), x = c.getContext('2d'), cx = px + w / 2, cy = top + gh / 2;
  outlineV2(x, GIRL_SIL, cx, cy, gh, 0, col, Math.max(8, gh * 0.008)); outlineV2(x, GIRL_SIL, cx, cy, gh, 0, '#fff', Math.max(4, gh * 0.0035), 10);
  drawImg(x, GIRL, cx, cy, gh, 0);
  if (hat) xs8_hatOn(x, cx, cy, gh, 0);
  xs8_gs = { img: GIRL, col, hat, c, cx, cy, gh };
  return xs8_gs;
}
function xs8_girl(ctx, t, k, pk) {
  if (k <= 0 || !GIRL) return;
  const e = eo5(k), gh = XS8_GIRL.h * (1 + pk * 0.012), gx = XS8_GIRL.x + (1 - e) * 720 + Math.sin(t * 1.3) * 5, gy = H - gh / 2 + 70 + (1 - e) * 160 + Math.sin(t * 2.2) * 7, rot = 0.03 + Math.sin(t * 1.6) * 0.012 + (1 - e) * 0.12;
  if (k < 1) for (let i = 2; i >= 1; i--) drawImg(ctx, GIRL, gx + i * 90 * (1 - e), gy + i * 20 * (1 - e), gh, rot, 0.18 * (1 - k));
  if ((PAL[CFG.pal] || PAL.gold).rainbow || !GIRL_SIL) {   // 彩虹描邊會動，不能快取
    girlV2(ctx, gx, gy, gh, t, { rot }); if (GIRL.width === xs8_defW && GIRL.height === xs8_defH) xs8_hatOn(ctx, gx, gy, gh, rot); return;
  }
  const S = xs8_girlSprite(), sc = gh / S.gh;
  ctx.save(); ctx.translate(gx, gy); ctx.rotate(rot); ctx.scale(sc, sc); ctx.drawImage(S.c, -S.cx, -S.cy); ctx.restore();
  if (DBG.on) { const [fx, fy] = facePos(gx, gy, gh), r = FACE.s * gh * 0.5; dbgBox(ctx, 'face', 'girl', fx - r, fy - r * 0.85, fx + r, fy + r * 1.05); }
}

// ---------- 特效 ----------
function xs8_rays() {
  return xs8_cv('rays', 1024, 1024, (x) => {
    x.translate(512, 512);
    for (let i = 0; i < 30; i++) {
      const a = i / 30 * Math.PI * 2 + R(i, 951) * 0.1, w = 0.018 + R(i, 952) * 0.045, L = 360 + R(i, 953) * 150, gr = x.createRadialGradient(0, 0, 0, 0, 0, L);
      gr.addColorStop(0, 'rgba(255,238,196,0.9)'); gr.addColorStop(0.4, 'rgba(255,222,166,0.32)'); gr.addColorStop(1, 'rgba(255,210,150,0)');
      x.fillStyle = gr; x.beginPath(); x.moveTo(0, 0); x.lineTo(Math.cos(a - w) * L, Math.sin(a - w) * L); x.lineTo(Math.cos(a + w) * L, Math.sin(a + w) * L); x.closePath(); x.fill();
    }
  });
}
function xs8_crystal() {   // snow crystal (six arms with side branches)
  return xs8_cv('crys', 100, 100, (x) => {
    x.translate(50, 50); x.strokeStyle = '#ffffff'; x.lineCap = 'round'; x.shadowColor = 'rgba(190,220,255,0.95)'; x.shadowBlur = 8; x.lineWidth = 3.4; x.beginPath();
    for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3, c = Math.cos(a), s = Math.sin(a); x.moveTo(0, 0); x.lineTo(c * 38, s * 38); for (const [d, l] of [[15, 11], [26, 8]]) for (const sg of [-1, 1]) { const b = a + sg * 0.8; x.moveTo(c * d, s * d); x.lineTo(c * d + Math.cos(b) * l, s * d + Math.sin(b) * l); } }
    x.stroke(); x.fillStyle = '#ffffff'; x.beginPath(); x.arc(0, 0, 5, 0, 7); x.fill();
  });
}
function xs8_snow(ctx, t, near) {   // 飄雪：遠的小點、近的柔光雪片；near＝最前面的大片散景
  if (near) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 12; i++) { const v = 150 + R(i, 1011) * 90, x = ((R(i, 1012) * 2200 + Math.sin(t * 0.6 + i) * 60 + t * 40) % 2200) - 140, y = ((R(i, 1013) * 1400 + t * v) % 1400) - 160, s = 18 + R(i, 1014) * 22; ctx.globalAlpha = (0.16 + R(i, 1015) * 0.16) * xs8_A; ctx.drawImage(tintDot('#eef3ff'), x - s, y - s, s * 2, s * 2); }
    ctx.restore(); return;
  }
  ctx.save(); ctx.fillStyle = '#f2f5ff'; ctx.globalAlpha = 0.75 * xs8_A; ctx.beginPath();
  for (let i = 0; i < 140; i++) { const v = 28 + R(i, 1021) * 34, x = ((R(i, 1022) * 2040 + Math.sin(t * 0.9 + i) * 18 + t * 14) % 2040) - 60, y = ((R(i, 1023) * 1140 + t * v) % 1140) - 30, r = 1 + R(i, 1024) * 1.6; ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 7); }
  ctx.fill(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 60; i++) { const v = 70 + R(i, 1031) * 60, x = ((R(i, 1032) * 2080 + Math.sin(t * 1.2 + i) * 30 + t * 24) % 2080) - 80, y = ((R(i, 1033) * 1180 + t * v) % 1180) - 50, s = 4 + R(i, 1034) * 5; ctx.globalAlpha = (0.5 + R(i, 1035) * 0.4) * xs8_A; ctx.drawImage(tintDot('#f4f7ff'), x - s, y - s, s * 2, s * 2); }
  ctx.restore();
}
function xs8_twinkle(ctx, t) {   // 星空裡閃的星、偶爾一顆流星
  for (let i = 0; i < 26; i++) { const ph = (t * (0.35 + R(i, 941) * 0.5) + R(i, 942)) % 1, s = Math.sin(ph * Math.PI); if (s < 0.08) continue; star4(ctx, -200 + R(i, 943) * 2300, -180 + R(i, 944) * 760, 5 + s * (6 + R(i, 945) * 12), i % 4 ? '#ffffff' : '#ffe7b0', s * 0.85 * xs8_A); }
  for (let k = 0, t0 = 8.7; t0 < CFG.dur - 0.9; k++, t0 = 8.7 + k * 2.1 + R(k, 948) * 0.6) {   // a shooting star every couple of seconds while the last scene holds
    const x0 = 120 + R(k, 946) * 620, y0 = -20 + R(k, 947) * 80;
    const q = lin(t, t0, t0 + 0.75); if (q <= 0 || q >= 1) continue; const x = x0 + eo(q) * 560, y = y0 + eo(q) * 210, a = Math.sin(q * Math.PI);
    const gr = ctx.createLinearGradient(x - 220, y - 82, x, y); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(1, `rgba(255,250,232,${0.9 * a})`);
    ctx.save(); ctx.strokeStyle = gr; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x - 220, y - 82); ctx.lineTo(x, y); ctx.stroke(); ctx.restore(); star4(ctx, x, y, 12, '#ffffff', a);
  }
}
function xs8_glints(ctx, t) {   // glitter on the snow (mostly in the moonlight path)
  for (let i = 0; i < 40; i++) { const ph = (t * (0.45 + R(i, 981) * 0.6) + R(i, 982)) % 1, s = Math.sin(ph * Math.PI) - 0.3; if (s <= 0) continue; star4(ctx, XS8_MOON.x + (R(i, 983) - 0.5) * (i % 3 ? 640 : 2100), 840 + R(i, 984) * 230, 3 + s * 13, '#ffffff', s * 1.3 * xs8_A); }
}
function xs8_orbit(ctx, t, behind) {   // hold: tiny sleigh circling the moon (upper half of the orbit is behind it)
  const T = XS8_T; if (t < T.orbit) return;
  const th0 = (t - T.orbit) * 1.2 + 2.6, sn = Math.sin(th0); if ((sn < 0) !== behind) return;
  const at = (tt) => { const th = (tt - T.orbit) * 1.2 + 2.6, s2 = Math.sin(th); return { x: XS8_MOON.x + Math.cos(th) * 250, y: XS8_MOON.y + 24 + s2 * 60, s: 0.13 + 0.03 * s2, face: s2 > 0 ? -1 : 1, rot: -0.12 * Math.cos(th) * (s2 > 0 ? -1 : 1), ph: tt * 2.4 }; };
  const a = lin(t, T.orbit, T.orbit + 0.6) * (behind ? 0.7 : 1), S = at(t), turn = clamp(Math.abs(sn) * 5);
  xs8_dust(ctx, t, T.orbit, 99, { n: 30, dt: 0.03, life: 0.9, at });
  ctx.save(); ctx.translate(S.x, S.y); ctx.scale(Math.max(0.12, turn), 1); ctx.translate(-S.x, -S.y); xs8_teamAt(ctx, S, a); ctx.restore();
}
function xs8_streaks(ctx, t, cx, cy, a) {   // speed lines out of the moon during the dive
  if (a <= 0) return; ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
  for (let i = 0; i < 46; i++) { const an = R(i, 991) * 6.283, d0 = 160 + ((R(i, 992) * 900 + t * 2400) % 1300), len = 60 + R(i, 993) * 220; ctx.globalAlpha = a * (0.25 + R(i, 994) * 0.5); ctx.strokeStyle = i % 3 ? '#fff4d8' : '#ffd88a'; ctx.lineWidth = 1.5 + R(i, 995) * 3; ctx.beginPath(); ctx.moveTo(cx + Math.cos(an) * d0, cy + Math.sin(an) * d0 * 0.8); ctx.lineTo(cx + Math.cos(an) * (d0 + len), cy + Math.sin(an) * (d0 + len) * 0.8); ctx.stroke(); }
  ctx.restore();
}
function xs8_boom(ctx, t) {   // 高潮：星塵大爆發＋雪花結晶飛散＋彩帶插圖炸開
  const q = t - XS8_T.boom; if (q < 0 || q > 3.4) return;
  const cx = 1100, cy = 450;
  if (XS8_IMG.cele && q < 1.25) { const k = eo(lin(q, 0, 1.2)), s = 0.9 + 2.1 * k, im = XS8_IMG.cele; ctx.save(); ctx.globalAlpha *= 0.85 * (1 - lin(q, 0.2, 1.2)); ctx.translate(cx - 60, cy + 20); ctx.rotate(k * 0.2); ctx.drawImage(im, -im.width * s / 2, -im.height * s / 2, im.width * s, im.height * s); ctx.restore(); }
  ringBurst(ctx, cx, cy, q, { r0: 80, r1: 1500, sq: 0.6, w: 46, dur: 0.6, col: '#fff1c8' }); ringBurst(ctx, cx, cy, q - 0.12, { r0: 60, r1: 1200, sq: 0.62, w: 20, dur: 0.7, col: '#cfe2ff' });
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 160; i++) {
    const life = 1.5 + R(i, 963) * 1.9; if (q > life) continue;
    const a = R(i, 961) * 6.283, v = 500 + R(i, 962) * 1500, k = (1 - Math.exp(-q * 3.2)) / 3.2, x = cx + Math.cos(a) * v * k * 1.3 + Math.sin(q * 2 + i) * 14 * q, y = cy + Math.sin(a) * v * k * 0.8 + q * q * 70;
    const al = Math.pow(1 - q / life, 1.3), s = (6 + R(i, 964) * 16) * (1 - q / life * 0.5);
    ctx.globalAlpha = al; ctx.drawImage(tintDot(['#ffe6a0', '#ffffff', '#cfe3ff', '#ffc070'][i % 4]), x - s, y - s, s * 2, s * 2);
  }
  ctx.restore();
  const cr = xs8_crystal();
  for (let i = 0; i < 26; i++) {
    const life = 1.8 + R(i, 1041) * 1.4; if (q > life) continue;
    const a = R(i, 1042) * 6.283, v = 700 + R(i, 1043) * 1300, k = (1 - Math.exp(-q * 2.6)) / 2.6, x = cx + Math.cos(a) * v * k * 1.25, y = cy + Math.sin(a) * v * k * 0.8 + q * q * 50, s = (26 + R(i, 1044) * 46) * (1 - q / life * 0.3);
    ctx.save(); ctx.globalAlpha *= Math.pow(1 - q / life, 1.2) * 0.95; ctx.translate(x, y); ctx.rotate(q * (2 + R(i, 1045) * 3) * (i % 2 ? 1 : -1)); ctx.drawImage(cr, -s / 2, -s / 2, s, s); ctx.restore();
  }
}
function xs8_gather(ctx, t) {   // before the amount: stardust spirals into the amount position
  const q = lin(t, 6.5, XS8_T.amt); if (q <= 0 || q >= 1) return; const A = XS8_AMT;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 70; i++) { const st = R(i, 1001) * 0.35, k = clamp((q - st) / (1 - st)); if (k <= 0) continue; const e = eio(k), an = R(i, 1002) * 6.283 + e * 3.4, r = (1 - e) * (360 + R(i, 1003) * 420), s = 5 + R(i, 1004) * 10;
    ctx.globalAlpha = Math.sin(k * Math.PI) * 0.85 + 0.1; ctx.drawImage(tintDot(i % 3 ? '#ffd877' : '#ffffff'), A.x + Math.cos(an) * r * 1.4 - s, A.y + Math.sin(an) * r * 0.55 - s, s * 2, s * 2); }
  ctx.globalAlpha = q * 0.55; ctx.drawImage(tintDot('#ffcf66'), A.x - 340 * q, A.y - 130 * q, 680 * q, 260 * q);
  ctx.restore();
}
function xs8_amount(ctx, t, pk) {
  const T = XS8_T, k = lin(t, T.amt, T.amt + 0.16); if (k <= 0) return; const A = XS8_AMT;
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha *= 0.35 + 0.08 * Math.sin(t * 2.6) + 0.5 * Math.exp(-(t - T.amt) * 3); ctx.drawImage(tintDot('#ffc85a'), A.x - 520, A.y - 150, 1040, 300); ctx.restore();
  const gold = ctx.createLinearGradient(0, -72, 0, 72); gold.addColorStop(0, '#fffdf0'); gold.addColorStop(0.42, '#ffe589'); gold.addColorStop(0.72, '#ffb52e'); gold.addColorStop(1, '#e27a12');
  wordV2(ctx, P.amountText, A.x, A.y, k, { s: 0.92, maxW: 1080, rot: -0.03, fill: gold, stroke: '#3c0d1e', depth: 9, big: 2.5, beat: pk * 0.04 });
  ringBurst(ctx, A.x, A.y, t - T.amt, { r0: 60, r1: 900, sq: 0.36, w: 30, dur: 0.55, col: '#ffe9a8' });
  shardsV2(ctx, A.x, A.y, t - T.amt - 0.02, 30);
}

// ---------- 整支演出 ----------
function xs8_scene(ctx, t) {
  const T = XS8_T, B = T.boom, M = XS8_MOON, n = msgLen() || 6;
  xs8_A = eo(lin(t, 0, 0.35));
  if (t > 2.9 && t < 6.2 && GIRL && GIRL_SIL && !(PAL[CFG.pal] || PAL.gold).rainbow) xs8_girlSprite();   // build it in a calm stretch, not on the climax frame
  const pk = decay(t, [[B, 1], [T.amt, 0.5]], 8), land = t >= T.land ? Math.exp(-(t - T.land) * 9) : 0, cam = xs8_cam(t);
  ctx.save(); ctx.globalAlpha = xs8_A;
  ctx.drawImage(xs8_sky(), 0, 0);
  ctx.save(); shakeAt(ctx, t, land * 20 + pk * 28 + (t < T.boom ? 9 * Math.pow(lin(t, 5.7, T.boom), 2) : 0));
  // world: stars (parallax), moon, clouds, mountains, hills + village, field, gifts, sleigh, near trees
  ctx.save(); xs8_camOn(ctx, cam, 0.55); ctx.drawImage(xs8_stars(), XS8_SX, XS8_SY); xs8_twinkle(ctx, t); ctx.restore();
  ctx.save(); xs8_camOn(ctx, cam, 1);
  xs8_orbit(ctx, t, true);
  ctx.drawImage(xs8_moon(), M.x - 700, M.y - 700);
  const mp = decay(t, [[T.bell, 0.8], [T.back, 0.5], [B, 1]], 3) + 0.08 * Math.sin(t * 1.7);
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha *= clamp(0.12 + mp * 0.4); ctx.drawImage(tintDot('#fff0d0'), M.x - 420, M.y - 420, 840, 840);
  const ra = (t >= B ? 0.7 * Math.exp(-(t - B) * 1.4) + 0.13 : 0.3 * lin(t, 5.6, B)) * xs8_A;
  if (ra > 0) { ctx.globalAlpha = ra; ctx.translate(M.x, M.y); ctx.rotate(t * 0.06); ctx.drawImage(xs8_rays(), -1330, -1330, 2660, 2660); }
  ctx.restore();
  if (t >= T.bell - 0.05 && t < T.bell + 0.9) { const q = lin(t, T.bell - 0.05, T.bell + 0.9), a = Math.sin(q * Math.PI) * xs8_A; star4(ctx, M.x - 40, M.y - 10, 60 + 160 * eo(q), '#fffaf0', a * 0.9); }
  for (const [v, y, sp, x0] of [[0, 330, 14, 380], [1, 175, -9, 1180]]) { ctx.save(); ctx.globalAlpha *= 0.9; ctx.drawImage(xs8_cloud(v), x0 + t * sp, y - 120); ctx.restore(); }
  xs8_orbit(ctx, t, false);
  ctx.drawImage(xs8_mount(), XS8_LX, 480); ctx.drawImage(xs8_hills(), XS8_LX, 680);
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (const [i, h] of XS8_HOUSES.entries()) { ctx.globalAlpha = (0.25 + 0.15 * Math.sin(t * (2 + i) + i * 2)) * xs8_A; ctx.drawImage(tintDot('#ffb860'), h.x - 34 * h.s, h.y - 46 * h.s, 68 * h.s, 52 * h.s); } ctx.restore();
  ctx.drawImage(xs8_field(), XS8_LX, 800);
  xs8_glints(ctx, t);
  const t1 = xs8_tree(1); if (t1) { for (const [x, y, h] of [[250, 1046, 430], [1700, 1040, 400]]) ctx.drawImage(t1, x - h / 3, y - h, h * 2 / 3, h); }
  xs8_gifts(ctx, t);
  if (t < T.back) { xs8_dust(ctx, t, T.enter, T.back); const S = xs8_at(t); if (S) xs8_teamAt(ctx, S, t < T.ret + 0.2 && t > T.ret ? lin(t, T.ret, T.ret + 0.2) : 1); }
  const t0 = xs8_tree(0); if (t0) { for (const [x, y, h] of [[40, 1130, 800], [1890, 1140, 860]]) ctx.drawImage(t0, x - h / 3, y - h, h * 2 / 3, h); }
  ctx.restore();
  xs8_snow(ctx, t, false);
  // screen layer: climax burst (behind the card), card, diving sleigh, title, amount, character
  xs8_boom(ctx, t);
  const ck = lin(t, T.card, T.card + 0.46);
  if (ck > 0) { ctx.save(); const s = 1 + pk * 0.015; ctx.translate(XS8_CARD.x, XS8_CARD.y); ctx.scale(s, s); ctx.translate(-XS8_CARD.x, -XS8_CARD.y); xs8_card(ctx, t, ck, n * lin(t, T.type0, T.type1), ck >= 1 && t >= T.type1); ctx.restore(); }
  if (t >= T.back) { ctx.save(); xs8_camOn(ctx, cam, 1); xs8_dust(ctx, t, T.enter, T.back); ctx.restore(); }   // the climb's dust fading out
  xs8_dive(ctx, t);
  if (t >= T.title - 0.05) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha *= 0.3 + 0.08 * Math.sin(t * 3); ctx.drawImage(tintDot('#ff8aa0'), XS8_TITLE.x - 600, XS8_TITLE.y - 170, 1200, 340); ctx.restore(); }
  heroTitle(ctx, t, XS8_TITLE.x, XS8_TITLE.y, lin(t, T.title, T.title + 0.2), { maxW: 1060, s: 1.02, rot: -0.035, depth: 16, pk: pk + 0.12 + 0.12 * Math.sin(t * 3.1), ext: ['#5a1020', '#7c1a30'] });
  if (t >= T.title) ringBurst(ctx, XS8_TITLE.x, XS8_TITLE.y, t - T.title - 0.1, { r0: 100, r1: 1100, sq: 0.4, w: 34, dur: 0.5, col: '#ffd6de' });
  xs8_gather(ctx, t); xs8_amount(ctx, t, pk);
  xs8_girl(ctx, t, lin(t, T.girl, T.girl + 0.55), pk);
  xs8_snow(ctx, t, true);
  ctx.restore();
  if (t >= B && t < B + 0.5) { flash(ctx, (1 - lin(t, B, B + 0.14)) * 0.9, '#fffaf0'); ctx.save(); ctx.globalCompositeOperation = 'lighter'; flash(ctx, (1 - lin(t, B, B + 0.5)) * 0.25, '#ffd9a0'); ctx.restore(); }
  if (t >= T.amt && t < T.amt + 0.15) flash(ctx, (1 - lin(t, T.amt, T.amt + 0.15)) * 0.2, '#fff3c8');
  ctx.restore();
}
function xs8_d4(ctx, t) { runV2(ctx, t, { T: 1e9, exit: 0.55, exitKind: 'iris', pre: xs8_scene }); }
VARS.d4[8] = { name: '\u8056誕雪\u6a47', fn: xs8_d4, dur: XS8_T.dur, hold: true, holdAudio: { cut: 7.68, beat: 0.378, loopAt: 7.56, unit: 16 } };   // holdAudio: see tools/alert-show/synthesize-xmas.py HOLD

// ======================= d4 theme 9: tree lighting (rewritten 2026-12-10) =======================
// A dark, snowy night in a small plaza. The big illustrated tree is only a cold silhouette until a little guide light
// rises out of the snow and lights the garlands ring by ring from the bottom (bells at 1.22 / 2.26 / 3.30 / 4.34 / 5.38 s).
// The gift tag with the donor's name and message drops onto a branch on the third bell. 5.75 s whoosh: the light drains
// into the top; 6.25 s the star ignites: white flash, rays, and the whole plaza turns warm. Title, character in a Santa
// hat, and the amount on the 7.40 s bell; then lights chase, snow falls and bokeh drifts while viewers read.
// Comments here stay ASCII: every non-ASCII character in src/ is checked against the stage font subset.
// Self-contained on purpose: nothing from the other Christmas files is used, every top-level name starts with xt9_.
const XT9_T = { cues: [1.22, 2.26, 3.3, 4.34, 5.38], charge: 5.75, boom: 6.25, card: 2.92, girl: 6.3, title: 6.4, amount: 7.4, mascot: 7.75, dur: 13 };
const XT9_TX = 960, XT9_TY = 188;                 // stage position of tree-image point (300, 0); drawn 1:1 (600x900)
const XT9_STAR = [960, 150];
const XT9_RINGY = [772, 638, 504, 370, 236];      // garland heights in tree-image px, bottom -> top
const XT9_COLS = ['#ffd36e', '#ff7486', '#fff0cc', '#9cf0c8', '#ffab5e'];
const XT9_ORN = [['bauble', 168, 712, 84, -0.06], ['gingerbread', 418, 700, 86, 0.05], ['stocking', 236, 584, 80, 0.04], ['gift', 378, 566, 72, -0.05],
  ['snowflake', 262, 444, 74, 0.03], ['bauble', 352, 448, 64, 0.06], ['star', 302, 300, 62, -0.04], ['gingerbread', 104, 808, 70, -0.08], ['bauble', 494, 810, 72, 0.07]];
const XT9_CARD = { x: 400, y: 704, w: 680, h: 424 }, XT9_TITLE = [452, 160], XT9_AMT = [452, 364], XT9_GIRL = { x: 1622, h: 930 };
const xt9_img = {};
let xt9_imgN = 0, xt9_defGirl = '';
for (const k of ['tree', 'topstar', 'bauble', 'gingerbread', 'snowflake', 'stocking', 'star', 'gift', 'celebration']) load(`assets/xmas9_${k}.webp`).then((im) => { if (im) { xt9_img[k] = im; xt9_imgN++; } });
load('assets/girl.webp').then((im) => { if (im) { const tr = trimmed(im); xt9_defGirl = tr.width + 'x' + tr.height; } });   // fingerprint of the built-in character (hat fits it)

const xt9_x = (ix) => XT9_TX + ix - 300, xt9_y = (iy) => XT9_TY + iy;
const xt9_hw = (iy) => clamp((iy - 12) / 815) * 292;   // half width of the tree silhouette at image row iy
function xt9_pal(pal, fn) { const p0 = CFG.pal; CFG.pal = pal; try { fn(); } finally { CFG.pal = p0; } }

// ---------- garlands: bulb positions (stage coords) ----------
let xt9_ringsC = null;
function xt9_rings() {
  if (xt9_ringsC) return xt9_ringsC;
  xt9_ringsC = XT9_RINGY.map((yc, i) => {
    const hw = xt9_hw(yc) * 0.9, sag = hw * 0.17, tilt = hw * 0.1 * (i % 2 ? -1 : 1), n = Math.max(6, Math.round(hw * 1.84 / 22)), pts = [];
    const at = (u) => [xt9_x(300 + u * hw), xt9_y(yc + sag * (1 - u * u) + tilt * u)];
    for (let j = 0; j < n; j++) pts.push(at(-0.94 + 1.88 * j / (n - 1)));
    const curve = []; for (let j = 0; j <= 24; j++) curve.push(at(-1 + 2 * j / 24));
    return { pts, curve, cy: xt9_y(yc + sag * 0.55), top: xt9_y(yc - sag * 0.3), hw, dir: i % 2 ? -1 : 1 };
  });
  return xt9_ringsC;
}
// bulb j of ring i switches on at this time (each ring runs left->right or right->left, zig-zagging up the tree)
function xt9_onAt(i, j, n) { return XT9_T.cues[i] + (xt9_rings()[i].dir > 0 ? j : n - 1 - j) * 0.3 / (n - 1); }

// ---------- cached layers ----------
let xt9_bgC = null, xt9_treeC = null, xt9_raysC = null, xt9_cardC = null;
function xt9_pine(x, px, py, h, body, snow) {   // stylised fir silhouette with snow on each tier
  for (let k = 0; k < 4; k++) {
    const ty = py - h * (0.12 + k * 0.22), tw = h * (0.36 - k * 0.07), th = h * 0.36;
    x.fillStyle = body; x.beginPath(); x.moveTo(px, ty - th); x.quadraticCurveTo(px - tw * 0.35, ty - th * 0.35, px - tw, ty); x.quadraticCurveTo(px, ty + th * 0.12, px + tw, ty); x.quadraticCurveTo(px + tw * 0.35, ty - th * 0.35, px, ty - th); x.fill();
    x.strokeStyle = snow; x.lineWidth = Math.max(2, h * 0.025); x.beginPath(); x.moveTo(px - tw * 0.82, ty - th * 0.06); x.quadraticCurveTo(px, ty + th * 0.08, px + tw * 0.82, ty - th * 0.06); x.stroke();
  }
  x.fillStyle = body; x.fillRect(px - h * 0.03, py - h * 0.14, h * 0.06, h * 0.16);
}
function xt9_paintBg(x, lit) {
  const sky = x.createLinearGradient(0, 0, 0, 900);
  (lit ? [[0, '#0b0c2c'], [0.45, '#22194c'], [0.78, '#58325f'], [1, '#a65c58']] : [[0, '#02051a'], [0.5, '#0a1132'], [0.85, '#151f4f'], [1, '#1d295b']]).forEach(([o, c]) => sky.addColorStop(o, c));
  x.fillStyle = sky; x.fillRect(0, 0, W, H);
  if (lit) { const hz = x.createRadialGradient(960, 860, 40, 960, 860, 980); hz.addColorStop(0, 'rgba(255,190,120,0.6)'); hz.addColorStop(0.45, 'rgba(255,140,100,0.2)'); hz.addColorStop(1, 'rgba(255,120,100,0)'); x.fillStyle = hz; x.fillRect(0, 0, W, H); }
  for (let i = 0; i < 170; i++) { const r = 0.6 + R(i, 903) * 1.7; x.globalAlpha = (lit ? 0.35 : 0.9) * (0.25 + 0.75 * R(i, 904)); x.fillStyle = i % 7 ? '#ffffff' : '#ffe9b0'; x.beginPath(); x.arc(R(i, 901) * W, R(i, 902) * 660, r, 0, 7); x.fill(); }
  x.globalAlpha = 1;
  // moon (top-left; the title covers it once the tree is lit)
  x.globalAlpha = lit ? 0.25 : 0.5; x.drawImage(tintDot('#b9c8ff'), 250 - 300, 150 - 300, 600, 600); x.globalAlpha = 1;
  const mg = x.createRadialGradient(236, 136, 6, 250, 150, 50); mg.addColorStop(0, '#fffdf2'); mg.addColorStop(0.8, '#f1e5c4'); mg.addColorStop(1, '#d9c9a4');
  x.globalAlpha = lit ? 0.55 : 1; x.fillStyle = mg; x.beginPath(); x.arc(250, 150, 48, 0, 7); x.fill(); x.globalAlpha = 1;
  // far hills
  x.fillStyle = lit ? '#3b2448' : '#0c1336'; x.beginPath(); x.moveTo(0, 900);
  for (let px = 0; px <= W; px += 30) x.lineTo(px, 772 - 46 * Math.sin(px / 310 + 0.6) - 22 * Math.sin(px / 117)); x.lineTo(W, 900); x.fill();
  x.strokeStyle = lit ? 'rgba(255,214,190,0.35)' : 'rgba(110,130,200,0.35)'; x.lineWidth = 3; x.beginPath();
  for (let px = 0; px <= W; px += 30) x.lineTo(px, 772 - 46 * Math.sin(px / 310 + 0.6) - 22 * Math.sin(px / 117)); x.stroke();
  // far pines
  for (let i = 0; i < 24; i++) { const px = 30 + i * 82 + (R(i, 911) - 0.5) * 40, h = 120 + R(i, 912) * 120; xt9_pine(x, px, 850 + R(i, 913) * 14, h, lit ? '#2c1c3a' : '#080d2a', lit ? 'rgba(255,222,200,0.55)' : 'rgba(120,140,205,0.45)'); }
  // cottages with snowy roofs; windows only glow in the lit version
  const houses = [[90, 150, 120], [250, 130, 100], [430, 170, 130], [1440, 160, 118], [1630, 140, 104], [1810, 170, 132]];
  houses.forEach(([hx, hw, hh], i) => {
    const by = 878 + (i % 2) * 10;
    x.fillStyle = lit ? '#4b2f42' : '#121a3e'; x.fillRect(hx - hw / 2, by - hh, hw, hh);
    x.fillStyle = lit ? '#3a2233' : '#0b1130'; x.beginPath(); x.moveTo(hx - hw / 2 - 16, by - hh + 4); x.lineTo(hx, by - hh - hw * 0.42); x.lineTo(hx + hw / 2 + 16, by - hh + 4); x.fill();
    x.fillStyle = lit ? '#ffe7d4' : '#5b6ca6'; x.beginPath(); x.moveTo(hx - hw / 2 - 18, by - hh + 6); x.lineTo(hx, by - hh - hw * 0.42 - 6); x.lineTo(hx + hw / 2 + 18, by - hh + 6); x.lineTo(hx + hw / 2 + 10, by - hh + 16); x.quadraticCurveTo(hx, by - hh - hw * 0.3, hx - hw / 2 - 10, by - hh + 16); x.fill();
    for (let k = 0; k < 2; k++) {
      const wx = hx + (k ? hw * 0.2 : -hw * 0.2) - 13, wy = by - hh * 0.62;
      if (lit) { x.save(); x.globalCompositeOperation = 'lighter'; x.globalAlpha = 0.55; x.drawImage(tintDot('#ffa048'), wx - 40, wy - 34, 110, 100); x.restore(); }
      const wg = x.createLinearGradient(0, wy, 0, wy + 30); wg.addColorStop(0, lit ? '#fff0b8' : '#1e2752'); wg.addColorStop(1, lit ? '#ffb455' : '#18204a');
      x.fillStyle = wg; x.fillRect(wx, wy, 26, 30); x.fillStyle = lit ? '#7a4630' : '#0b1130'; x.fillRect(wx + 12, wy, 2, 30); x.fillRect(wx, wy + 14, 26, 2);
    }
  });
  // snow field
  const gr = x.createLinearGradient(0, 850, 0, H);
  (lit ? [[0, '#5a3856'], [0.45, '#8e6078'], [1, '#c08a80']] : [[0, '#1a2352'], [0.5, '#25306a'], [1, '#34427e']]).forEach(([o, c]) => gr.addColorStop(o, c));
  x.fillStyle = gr; x.beginPath(); x.moveTo(0, H);
  for (let px = 0; px <= W; px += 24) x.lineTo(px, 872 + 10 * Math.sin(px / 140) + 8 * Math.sin(px / 53 + 1)); x.lineTo(W, H); x.fill();
  for (let i = 0; i < 9; i++) {   // soft drifts
    const dx = R(i, 921) * W, dy = 930 + R(i, 922) * 130, rw = 180 + R(i, 923) * 260, dg = x.createRadialGradient(dx, dy - 20, 10, dx, dy, rw);
    dg.addColorStop(0, lit ? 'rgba(255,236,214,0.35)' : 'rgba(150,170,235,0.18)'); dg.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = dg; x.save(); x.translate(dx, dy); x.scale(1, 0.25); x.translate(-dx, -dy); x.fillRect(dx - rw, dy - rw, rw * 2, rw * 2); x.restore();
  }
  if (lit) {
    x.save(); x.globalCompositeOperation = 'lighter';
    x.globalAlpha = 0.55; x.translate(960, 1010); x.scale(1, 0.24); x.drawImage(tintDot('#ffcf8a'), -1000, -1000, 2000, 2000); x.setTransform(1, 0, 0, 1, 0, 0);
    for (let i = 0; i < 44; i++) { const bx = R(i, 931) * W, by = 640 + R(i, 932) * 260, br = 18 + R(i, 933) * 46; x.globalAlpha = 0.12 + R(i, 934) * 0.2; x.drawImage(tintDot(['#ffc46a', '#ff8a7a', '#ffe7b0'][i % 3]), bx - br, by - br, br * 2, br * 2); }
    x.globalAlpha = 1; x.restore();
    for (let i = 0; i < 60; i++) star4(x, R(i, 941) * W, 900 + R(i, 942) * 170, 2 + R(i, 943) * 5, '#fff6e0', 0.5);
  }
  const vg = x.createRadialGradient(960, 560, 380, 960, 560, 1250); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, lit ? 'rgba(30,8,30,0.45)' : 'rgba(0,2,14,0.7)');
  x.fillStyle = vg; x.fillRect(0, 0, W, H);
}
function xt9_bg() {
  if (xt9_bgC) return xt9_bgC;
  const dark = mk(), lit = mk(); xt9_paintBg(dark.getContext('2d'), false); xt9_paintBg(lit.getContext('2d'), true);
  return (xt9_bgC = { dark, lit });
}
function xt9_tree() {   // decorated tree in two light states (+ a scratch canvas for the ring-by-ring reveal)
  if (!xt9_img.tree) return null;
  if (xt9_treeC && xt9_treeC.n === xt9_imgN) return xt9_treeC;
  const pad = 40, w = 600 + pad * 2, h = 900 + pad * 2, deco = mk(w, h), d = deco.getContext('2d');
  d.translate(pad, pad); d.drawImage(xt9_img.tree, 0, 0);
  // garland wires
  d.lineCap = 'round';
  xt9_rings().forEach((rg) => {
    d.beginPath(); rg.curve.forEach(([sx, sy], j) => { const lx = sx - XT9_TX + 300, ly = sy - XT9_TY; if (j) d.lineTo(lx, ly); else d.moveTo(lx, ly); });
    d.strokeStyle = 'rgba(40,40,30,0.55)'; d.lineWidth = 3.2; d.stroke(); d.strokeStyle = 'rgba(120,110,70,0.6)'; d.lineWidth = 1.4; d.stroke();
  });
  for (const [k, ix, iy, oh, rot] of XT9_ORN) { const im = xt9_img[k]; if (im) { d.save(); d.shadowColor = 'rgba(20,30,20,0.35)'; d.shadowBlur = 8; d.shadowOffsetY = 5; drawImg(d, im, ix, iy, oh, rot); d.restore(); } }
  // unlit glass bulbs (they get their colour per frame)
  xt9_rings().forEach((rg) => rg.pts.forEach(([sx, sy]) => { const lx = sx - XT9_TX + 300, ly = sy - XT9_TY; d.fillStyle = 'rgba(70,70,60,0.8)'; d.fillRect(lx - 2.5, ly - 8, 5, 5); d.fillStyle = 'rgba(210,220,200,0.75)'; d.beginPath(); d.ellipse(lx, ly, 4.6, 6, 0, 0, 7); d.fill(); }));
  // night version: deep blue body, cool rim light on the upper-left edges (moon side)
  const dark = mk(w, h), x = dark.getContext('2d');
  x.drawImage(deco, 0, 0); x.globalCompositeOperation = 'source-atop'; x.fillStyle = 'rgba(9,14,42,0.84)'; x.fillRect(0, 0, w, h);
  const rim = silhouette(deco, '#9fb6ff'), rx = rim.getContext('2d'); rx.globalCompositeOperation = 'destination-out'; rx.drawImage(deco, 5, 4);
  x.globalCompositeOperation = 'source-over'; x.globalAlpha = 0.7; x.drawImage(rim, 0, 0); x.globalAlpha = 1;
  // lit version: original colours warmed by the bulbs, darker towards the outer edge so the tree keeps its volume
  const lit = mk(w, h), y = lit.getContext('2d');
  y.drawImage(deco, 0, 0); y.globalCompositeOperation = 'multiply'; y.fillStyle = '#9cc489'; y.fillRect(0, 0, w, h);
  y.globalCompositeOperation = 'destination-in'; y.drawImage(deco, 0, 0); y.globalCompositeOperation = 'source-atop';
  const sh = y.createLinearGradient(pad, 0, pad + 600, 0); sh.addColorStop(0, 'rgba(40,20,50,0.38)'); sh.addColorStop(0.35, 'rgba(40,20,50,0)'); sh.addColorStop(0.7, 'rgba(40,20,50,0)'); sh.addColorStop(1, 'rgba(40,20,50,0.42)');
  y.fillStyle = sh; y.fillRect(0, 0, w, h);
  const wm = y.createRadialGradient(pad + 300, pad + 640, 40, pad + 300, pad + 520, 640); wm.addColorStop(0, 'rgba(255,196,110,0.22)'); wm.addColorStop(1, 'rgba(255,160,110,0.04)');
  y.globalCompositeOperation = 'source-atop'; y.fillStyle = wm; y.fillRect(0, 0, w, h);
  const rim2 = silhouette(deco, '#ffe3a8'), r2 = rim2.getContext('2d'); r2.globalCompositeOperation = 'destination-out'; r2.drawImage(deco, -4, 3);
  y.globalCompositeOperation = 'source-over'; y.globalAlpha = 0.85; y.drawImage(rim2, 0, 0); y.globalAlpha = 1;
  const star = xt9_img.topstar, sc = star ? mk(star.width, star.height - 30) : null;
  let starDark = null;
  if (star) { sc.getContext('2d').drawImage(star, 0, -30); starDark = mk(sc.width, sc.height); const s2 = starDark.getContext('2d'); s2.drawImage(sc, 0, 0); s2.globalCompositeOperation = 'source-atop'; s2.fillStyle = 'rgba(10,14,40,0.8)'; s2.fillRect(0, 0, sc.width, sc.height); }
  return (xt9_treeC = { n: xt9_imgN, dark, lit, scratch: mk(w, h), ox: XT9_TX - 300 - pad, oy: XT9_TY - pad, w, h, star: sc, starDark });
}
function xt9_rays() {
  if (xt9_raysC) return xt9_raysC;
  const c = mk(1024, 1024), x = c.getContext('2d'), fade = x.createRadialGradient(512, 512, 0, 512, 512, 512);
  fade.addColorStop(0, 'rgba(255,246,214,1)'); fade.addColorStop(0.35, 'rgba(255,220,150,0.55)'); fade.addColorStop(1, 'rgba(255,200,120,0)');
  x.fillStyle = fade; x.beginPath();
  for (let i = 0; i < 44; i++) { const a = i / 44 * Math.PI * 2 + R(i, 951) * 0.12, sp = 0.01 + R(i, 952) * (i % 2 ? 0.02 : 0.045); x.moveTo(512, 512); x.lineTo(512 + 512 * Math.cos(a - sp), 512 + 512 * Math.sin(a - sp)); x.lineTo(512 + 512 * Math.cos(a + sp), 512 + 512 * Math.sin(a + sp)); x.closePath(); }
  x.fill();
  return (xt9_raysC = c);
}
function xt9_holly(x, hx, hy, s, flip) {   // two leaves and three berries
  for (const [a, l] of [[-0.5, 1], [0.55, 0.9]]) {
    x.save(); x.translate(hx, hy); x.scale(flip ? -s : s, s); x.rotate(a); x.scale(l, l);
    const lg = x.createLinearGradient(0, -14, 0, 14); lg.addColorStop(0, '#5fae6e'); lg.addColorStop(1, '#22603e'); x.fillStyle = lg;
    x.beginPath(); x.moveTo(0, 0); x.bezierCurveTo(14, -16, 34, -14, 52, -4); x.lineTo(46, 2); x.bezierCurveTo(34, 12, 14, 12, 0, 0); x.fill();
    x.strokeStyle = 'rgba(220,255,210,0.55)'; x.lineWidth = 1.6; x.beginPath(); x.moveTo(4, 0); x.quadraticCurveTo(26, -3, 46, -2); x.stroke(); x.restore();
  }
  for (const [bx, by] of [[-4, -8], [8, -4], [0, 6]]) { const bg = x.createRadialGradient(hx + bx * s - 2, hy + by * s - 3, 1, hx + bx * s, hy + by * s, 8 * s); bg.addColorStop(0, '#ff9aa0'); bg.addColorStop(0.5, '#d8283e'); bg.addColorStop(1, '#7a0e22'); x.fillStyle = bg; x.beginPath(); x.arc(hx + bx * s, hy + by * s, 7 * s, 0, 7); x.fill(); }
}
function xt9_card() {   // the tag's paper, frame, holly and ribbon (text goes on per frame)
  if (xt9_cardC) return xt9_cardC;
  const { w, h } = XT9_CARD, pad = 60, c = mk(w + pad * 2, h + pad * 2), x = c.getContext('2d');
  x.translate(pad + w / 2, pad + h / 2);
  x.save(); x.shadowColor = 'rgba(16,4,18,0.6)'; x.shadowBlur = 30; x.shadowOffsetY = 16; x.beginPath(); x.roundRect(-w / 2, -h / 2, w, h, 26); x.fillStyle = '#efd9b4'; x.fill(); x.restore();
  const pg = x.createLinearGradient(0, -h / 2, 0, h / 2); pg.addColorStop(0, '#fffaf0'); pg.addColorStop(0.6, '#fbefd8'); pg.addColorStop(1, '#f1dcb8');
  x.beginPath(); x.roundRect(-w / 2, -h / 2, w, h, 26); x.fillStyle = pg; x.fill();
  x.save(); x.clip(); for (let i = 0; i < 900; i++) { x.fillStyle = i % 2 ? 'rgba(150,110,60,0.06)' : 'rgba(255,255,255,0.25)'; x.fillRect(-w / 2 + R(i, 961) * w, -h / 2 + R(i, 962) * h, 1.5, 1.5); } x.restore();
  x.strokeStyle = '#d6a75a'; x.lineWidth = 4; x.beginPath(); x.roundRect(-w / 2 + 14, -h / 2 + 14, w - 28, h - 28, 18); x.stroke();
  x.strokeStyle = 'rgba(214,167,90,0.55)'; x.lineWidth = 1.5; x.setLineDash([6, 6]); x.beginPath(); x.roundRect(-w / 2 + 24, -h / 2 + 24, w - 48, h - 48, 12); x.stroke(); x.setLineDash([]);
  xt9_holly(x, -w / 2 + 44, h / 2 - 40, 0.9, false); xt9_holly(x, w / 2 - 44, h / 2 - 40, 0.9, true);
  // eyelet at the top-right where the cord is tied
  x.fillStyle = '#c79744'; x.beginPath(); x.arc(w / 2 - 46, -h / 2 + 64, 13, 0, 7); x.fill(); x.fillStyle = '#5a3a24'; x.beginPath(); x.arc(w / 2 - 46, -h / 2 + 64, 6, 0, 7); x.fill();
  // ribbon across the top (tails fold behind the card edges)
  const ry = -h / 2 + 4, rw = w - 150;
  for (const d of [-1, 1]) { x.fillStyle = '#7e1a2e'; x.beginPath(); x.moveTo(d * (rw / 2 - 30), ry - 30); x.lineTo(d * (rw / 2 + 58), ry - 26); x.lineTo(d * (rw / 2 + 36), ry + 4); x.lineTo(d * (rw / 2 + 58), ry + 36); x.lineTo(d * (rw / 2 - 30), ry + 32); x.fill(); }
  const rg = x.createLinearGradient(0, ry - 38, 0, ry + 38); rg.addColorStop(0, '#f2566a'); rg.addColorStop(0.5, '#cc2a44'); rg.addColorStop(1, '#9a1830');
  x.save(); x.shadowColor = 'rgba(60,0,20,0.45)'; x.shadowBlur = 10; x.shadowOffsetY = 5; x.beginPath(); x.roundRect(-rw / 2, ry - 38, rw, 76, 12); x.fillStyle = rg; x.fill(); x.restore();
  x.strokeStyle = '#ffd98e'; x.lineWidth = 2.5; x.beginPath(); x.moveTo(-rw / 2 + 10, ry - 29); x.lineTo(rw / 2 - 10, ry - 29); x.moveTo(-rw / 2 + 10, ry + 29); x.lineTo(rw / 2 - 10, ry + 29); x.stroke();
  x.fillStyle = 'rgba(255,255,255,0.18)'; x.fillRect(-rw / 2 + 6, ry - 34, rw - 12, 16);
  return (xt9_cardC = { c, pad });
}

// ---------- character in a Santa hat (portrait with outline is cached) ----------
let xt9_gc = null;
function xt9_hatOk() { return (GIRL && GIRL.width + 'x' + GIRL.height === xt9_defGirl) || FACE.x !== 0.49 || FACE.y !== 0.15 || FACE.s !== 0.12; }
function xt9_hat(x, fx, fy, fw) {   // fw = face width; brim sits on the top of the head, tip flops to the right
  x.save(); x.translate(fx + fw * 0.04, fy - fw * 0.74); x.rotate(-0.16); x.scale(fw / 108, fw / 108);
  x.fillStyle = 'rgba(40,10,20,0.25)'; x.beginPath(); x.ellipse(0, 22, 78, 16, 0, 0, 7); x.fill();
  const cg = x.createLinearGradient(-60, -120, 70, 20); cg.addColorStop(0, '#ff7680'); cg.addColorStop(0.45, '#d62c44'); cg.addColorStop(1, '#7c1028');
  x.fillStyle = cg; x.beginPath(); x.moveTo(-70, 6); x.bezierCurveTo(-66, -70, -24, -118, 30, -116); x.bezierCurveTo(78, -112, 108, -82, 124, -34);
  x.bezierCurveTo(100, -62, 74, -70, 54, -60); x.bezierCurveTo(60, -36, 66, -14, 70, 6); x.closePath(); x.fill();
  x.strokeStyle = 'rgba(255,214,160,0.7)'; x.lineWidth = 4; x.beginPath(); x.moveTo(-62, -20); x.bezierCurveTo(-56, -72, -20, -108, 26, -110); x.stroke();
  x.strokeStyle = 'rgba(60,0,20,0.5)'; x.lineWidth = 3; x.beginPath(); x.moveTo(-70, 6); x.bezierCurveTo(-66, -70, -24, -118, 30, -116); x.bezierCurveTo(78, -112, 108, -82, 124, -34); x.stroke();
  // fur brim: soft bumps
  const bg = x.createLinearGradient(0, -12, 0, 30); bg.addColorStop(0, '#ffffff'); bg.addColorStop(0.6, '#f4ece4'); bg.addColorStop(1, '#cdbcb4');
  x.fillStyle = bg; x.beginPath(); x.roundRect(-84, -10, 168, 38, 19); x.fill();
  for (let i = 0; i < 9; i++) { x.beginPath(); x.arc(-76 + i * 19, -8 + (i % 2) * 3, 9, 0, 7); x.arc(-76 + i * 19, 26 - (i % 2) * 3, 9, 0, 7); x.fill(); }
  x.strokeStyle = 'rgba(120,90,90,0.35)'; x.lineWidth = 2; x.beginPath(); x.roundRect(-84, -10, 168, 38, 19); x.stroke();
  const pg = x.createRadialGradient(120, -42, 3, 126, -34, 24); pg.addColorStop(0, '#ffffff'); pg.addColorStop(0.7, '#f1e8e0'); pg.addColorStop(1, '#c8b6ae');
  x.fillStyle = pg; x.beginPath(); x.arc(126, -34, 22, 0, 7); x.fill();
  x.restore();
}
function xt9_girl() {
  if (!GIRL) return null; const key = [FACE.x, FACE.y, FACE.s, xt9_defGirl].join(',');
  if (xt9_gc && xt9_gc.src === GIRL && xt9_gc.key === key) return xt9_gc;
  const h = XT9_GIRL.h, w = GIRL.width * h / GIRL.height, top = 170, pad = 30, c = mk(Math.ceil(w + pad * 2 + 160), Math.ceil(h + pad + top)), x = c.getContext('2d'), cx = c.width / 2, cy = top + h / 2;
  outlineV2(x, GIRL_SIL, cx, cy, h, 0, '#ffb21a', 8); outlineV2(x, GIRL_SIL, cx, cy, h, 0, '#fff', 4, 10);
  drawImg(x, GIRL, cx, cy, h, 0);
  if (xt9_hatOk()) { const [fx, fy] = facePos(cx, cy, h), fw = FACE.s * h; x.save(); x.shadowColor = '#fff'; x.shadowBlur = 0; xt9_hat(x, fx, fy, fw); x.restore(); }
  return (xt9_gc = { src: GIRL, key, c, cx, cy, h });
}
let xt9_mc = null;
function xt9_mascot(ctx, t, k, x, y, h) {   // same motion as mascotV2, but the outlined sprite is drawn once
  if (!MASCOT || k <= 0) return;
  if (!xt9_mc || xt9_mc.src !== MASCOT) { const w = MASCOT.width * h / MASCOT.height, c = mk(Math.ceil(w + 40), Math.ceil(h + 40)), m = c.getContext('2d');
    outlineV2(m, MASCOT, c.width / 2, c.height / 2, h, 0, '#ffb21a', 9); outlineV2(m, MASCOT, c.width / 2, c.height / 2, h, 0, '#fff', 4, 10); drawImg(m, MASCOT, c.width / 2, c.height / 2, h, 0); xt9_mc = { src: MASCOT, c, h }; }
  const s = popK(k, 2.6), bob = Math.abs(Math.sin(t * 9)) * -22, mr = -0.1 + Math.sin(t * 9) * 0.07, c = xt9_mc.c;
  drawImg(ctx, c, x, y + bob, c.height * s * h / xt9_mc.h, mr, ctx.globalAlpha);
}
function xt9_drawGirl(ctx, t, gx, gy, gh, rot) {
  const G = xt9_girl(); if (!G) return; const s = gh / G.h;
  ctx.save(); ctx.translate(gx, gy); ctx.rotate(rot); ctx.scale(s, s); ctx.drawImage(G.c, -G.cx, -G.cy); ctx.restore();
  if (DBG.on) { const [fx, fy] = facePos(gx, gy, gh), r = FACE.s * gh * 0.5; dbgBox(ctx, 'face', 'girl', fx - r, fy - r * 0.85, fx + r, fy + r * 1.05); }
}

// ---------- per-frame pieces ----------
function xt9_level(t) {   // stage y above which the tree is still dark
  const T = XT9_T, rg = xt9_rings(); let L = XT9_TY + 920;
  T.cues.forEach((q, i) => { L = mixv(L, rg[i].top - 40, eo(lin(t, q, q + 0.5))); });
  return mixv(L, XT9_TY - 60, eio(lin(t, T.charge, T.boom)));
}
function xt9_drawTree(ctx, t, litA) {
  const C = xt9_tree(); if (!C) return;
  const lv = xt9_level(t);
  if (litA < 1 || lv > C.oy - 40) ctx.drawImage(C.dark, C.ox, C.oy);
  if (litA > 0 && lv < C.oy + C.h) {
    ctx.save(); ctx.globalAlpha *= litA;
    if (lv <= C.oy - 40) ctx.drawImage(C.lit, C.ox, C.oy);
    else {
      const x = C.scratch.getContext('2d'), ly = lv - C.oy;
      x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, C.w, C.h); x.drawImage(C.lit, 0, 0);
      const gr = x.createLinearGradient(0, ly - 120, 0, ly + 20); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,1)');
      x.globalCompositeOperation = 'destination-in'; x.fillStyle = gr; x.fillRect(0, 0, C.w, C.h);
      ctx.drawImage(C.scratch, C.ox, C.oy);
    }
    ctx.restore();
  }
}
function xt9_bulbs(ctx, t) {
  const T = XT9_T, B = T.boom, drain = t >= T.charge && t < B ? 1 - 0.55 * eo(lin(t, T.charge, B - 0.05)) : 1, post = t >= B ? Math.exp(-(t - B) * 3) : 0;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  xt9_rings().forEach((rg, i) => {
    const n = rg.pts.length;
    rg.pts.forEach(([x, y], j) => {
      const d = t - xt9_onAt(i, j, n); if (d < 0) return;
      const ord = rg.dir > 0 ? j : n - 1 - j, col = XT9_COLS[(j + i * 2) % XT9_COLS.length], pop = Math.exp(-d * 5);
      const chase = t >= B ? 0.55 + 0.45 * Math.pow(0.5 + 0.5 * Math.sin(t * 5.2 - ord * 0.75 + i * 1.3), 2) : 0.78 + 0.22 * Math.sin(t * 3.1 + j * 1.7 + i * 2.3);
      const a = clamp(d / 0.05) * Math.min(1.6, chase * drain + pop * 0.9 + post * 0.6), r = 30 + pop * 36 + post * 16;
      ctx.globalAlpha = clamp(a * 0.6); ctx.drawImage(tintDot(col), x - r, y - r, r * 2, r * 2);
      ctx.globalAlpha = clamp(a); ctx.drawImage(tintDot(col), x - 9, y - 9, 18, 18); ctx.drawImage(glowDot(), x - 6, y - 6, 12, 12);
    });
  });
  ctx.restore();
}
function xt9_ringGlow(ctx, t) {
  const T = XT9_T, drain = t >= T.charge && t < T.boom ? 1 - 0.5 * eo(lin(t, T.charge, T.boom - 0.05)) : 1;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  xt9_rings().forEach((rg, i) => { const f = eo(lin(t, T.cues[i], T.cues[i] + 0.4)); if (f <= 0) return;
    ctx.globalAlpha = 0.3 * f * drain * (t >= T.boom ? 0.85 + 0.15 * Math.sin(t * 2.6 + i) : 1); ctx.drawImage(tintDot('#ffc070'), XT9_TX - rg.hw * 1.35, rg.cy - rg.hw * 0.42 - 10, rg.hw * 2.7, rg.hw * 0.84 + 20); });
  ctx.restore();
}
function xt9_ringFx(ctx, t) {   // halo that spreads out from each ring when it lights
  xt9_rings().forEach((rg, i) => {
    const d = t - XT9_T.cues[i]; if (d < -0.05 || d > 1.1) return;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const a = Math.exp(-Math.max(0, d) * 3.2) * clamp((d + 0.05) / 0.08);
    ctx.globalAlpha = 0.55 * a; ctx.translate(XT9_TX, rg.cy); ctx.scale(1, 0.32); ctx.drawImage(tintDot('#ffd28a'), -rg.hw * 2.4, -rg.hw * 2.4, rg.hw * 4.8, rg.hw * 4.8);
    ctx.restore();
    ringBurst(ctx, XT9_TX, rg.cy, d, { r0: rg.hw * 0.6, r1: rg.hw * 2.2 + 260, sq: 0.24, dur: 0.8, w: 16, rot: 0, col: 'rgba(255,206,120,0.75)' });
    ringBurst(ctx, XT9_TX, rg.cy, d - 0.1, { r0: rg.hw * 0.4, r1: rg.hw * 1.6 + 160, sq: 0.24, dur: 0.6, w: 7, rot: 0, col: 'rgba(255,246,214,0.7)' });
    if (d > 0 && d < 0.9) for (let k = 0; k < 16; k++) {   // sparks thrown off the garland
      const p = rg.pts[k % rg.pts.length], q = d / 0.9, ang = R(k + i * 31, 971) * Math.PI * 2, v = 60 + R(k + i * 31, 972) * 140;
      star4(ctx, p[0] + Math.cos(ang) * v * eo(q), p[1] + Math.sin(ang) * v * eo(q) * 0.7 - 30 * q, (6 + R(k, 973) * 10) * (1 - q), k % 3 ? '#fff4c8' : '#ffd36e', 1 - q);
    }
  });
}
function xt9_orbPos(t) {   // the guide light: rises from the snow, runs along each garland, hops to the next one, then shoots to the top
  const T = XT9_T, rg = xt9_rings(), q0 = T.cues[0], st = (i) => rg[i].pts[rg[i].dir > 0 ? 0 : rg[i].pts.length - 1], en = (i) => rg[i].pts[rg[i].dir > 0 ? rg[i].pts.length - 1 : 0];
  const bez = (a, c, b, k) => [mixv(mixv(a[0], c[0], k), mixv(c[0], b[0], k), k), mixv(mixv(a[1], c[1], k), mixv(c[1], b[1], k), k)];
  if (t < 0.3) return null;
  if (t < q0) { const s = st(0); return bez([1420, 1140], [1240, 640], s, eio(lin(t, 0.3, q0))); }
  for (let i = 0; i < 5; i++) {
    const a = T.cues[i], e = a + 0.3, nx = i < 4 ? T.cues[i + 1] : T.charge;
    if (t < e) { const P_ = rg[i].pts, n = P_.length, f = lin(t, a, e) * (n - 1), j = Math.min(n - 2, Math.floor(f)), ii = rg[i].dir > 0 ? j : n - 1 - j, jj = rg[i].dir > 0 ? j + 1 : n - 2 - j;
      return [mixv(P_[ii][0], P_[jj][0], f - j), mixv(P_[ii][1], P_[jj][1], f - j)]; }
    if (t < nx) { const A = en(i), Bp = i < 4 ? st(i + 1) : [XT9_STAR[0], XT9_STAR[1] + 60], side = rg[i].dir; return bez(A, [A[0] + side * 110, mixv(A[1], Bp[1], 0.5)], Bp, eio(lin(t, e, nx))); }
  }
  if (t < T.boom) { const A = [XT9_STAR[0], XT9_STAR[1] + 60]; return [A[0], mixv(A[1], XT9_STAR[1], eo(lin(t, T.charge, T.boom - 0.05)))]; }
  return null;
}
function xt9_orb(ctx, t) {
  if (t < 0.3 || t >= XT9_T.boom) return;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let k = 26; k >= 0; k--) { const p = xt9_orbPos(t - k * 0.012); if (!p) continue; const s = (1 - k / 27), r = 5 + 24 * s; ctx.globalAlpha = 0.42 * s; ctx.drawImage(tintDot(k % 2 ? '#ffd36e' : '#fff4d0'), p[0] - r, p[1] - r, r * 2, r * 2); }
  const p = xt9_orbPos(t); if (p) { const fl = 1 + 0.15 * Math.sin(t * 40); ctx.globalAlpha = 0.85; ctx.drawImage(tintDot('#ffe2a0'), p[0] - 70 * fl, p[1] - 70 * fl, 140 * fl, 140 * fl); ctx.globalAlpha = 1; ctx.drawImage(glowDot(), p[0] - 18, p[1] - 18, 36, 36); star4(ctx, p[0], p[1], 26 * fl, '#ffffff', 0.9); }
  for (let k = 0; k < 10; k++) { const age = (t * 3 + R(k, 981)) % 1, p2 = xt9_orbPos(t - age * 0.35); if (p2) star4(ctx, p2[0] + (R(k, 982) - 0.5) * 40, p2[1] + age * 50, 7 * (1 - age), '#fff1c0', 1 - age); }
  ctx.restore();
}
function xt9_star(ctx, t) {
  const C = xt9_tree(), T = XT9_T, B = T.boom, [sx, sy] = XT9_STAR; if (!C || !C.star) return;
  const ch = eo(lin(t, T.charge, B)), lit = t >= B, pk = lit ? Math.exp(-(t - B) * 4) : 0, sh = 160 * (1 + 0.16 * pk + 0.03 * ch + (lit ? 0.02 * Math.sin(t * 3) : 0));
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const ga = lit ? 0.75 + 0.15 * Math.sin(t * 2.4) + 0.6 * pk : 0.12 + 0.6 * ch;
  ctx.globalAlpha = clamp(ga * 0.7); ctx.drawImage(tintDot('#ffcf78'), sx - 330, sy - 330, 660, 660);
  ctx.globalAlpha = clamp(ga); ctx.drawImage(tintDot('#fff2c8'), sx - 150, sy - 150, 300, 300);
  ctx.restore();
  const w = C.star.width * sh / C.star.height;
  ctx.drawImage(lit ? C.star : C.starDark, sx - w / 2, sy - sh / 2 + 6, w, sh);
  if (!lit && ch > 0) { ctx.save(); ctx.globalAlpha = ch; ctx.drawImage(C.star, sx - w / 2, sy - sh / 2 + 6, w, sh); ctx.restore(); }
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  if (lit || ch > 0) { const c = lit ? 0.55 + 0.25 * Math.sin(t * 5) + pk : ch; star4(ctx, sx, sy + 8, 90 * c + 30, '#ffffff', clamp(c)); ctx.save(); ctx.translate(sx, sy + 8); ctx.rotate(Math.PI / 4); star4(ctx, 0, 0, 50 * c + 14, '#fff4c8', clamp(c * 0.8)); ctx.restore(); }
  ctx.restore();
}
function xt9_gather(ctx, t) {   // 5.75 whoosh: light pulled in from all around the plaza to the star
  const T = XT9_T; if (t < T.charge - 0.05 || t >= T.boom) return; const [sx, sy] = XT9_STAR;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 70; i++) {
    const k = lin(t, T.charge + R(i, 991) * 0.18, T.boom - 0.02); if (k <= 0 || k >= 1) continue;
    const a0 = R(i, 992) * Math.PI * 2 + k * 2.2, r = (420 + R(i, 993) * 700) * (1 - ei(k)), x = sx + Math.cos(a0) * r, y = sy + Math.sin(a0) * r * 0.8;
    ctx.globalAlpha = Math.sin(k * Math.PI); ctx.drawImage(tintDot(i % 3 ? '#ffe0a0' : '#ffffff'), x - 14, y - 14, 28, 28);
    const x2 = sx + Math.cos(a0 - 0.15) * r * 1.12, y2 = sy + Math.sin(a0 - 0.15) * r * 0.9; ctx.strokeStyle = 'rgba(255,226,160,0.5)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x2, y2); ctx.stroke();
  }
  ctx.restore();
}
function xt9_boomBack(ctx, t) {   // behind the tree: rotating god rays from the star, ribbons thrown out by the ignition
  const B = XT9_T.boom, d = t - B; if (d < 0) return; const [sx, sy] = XT9_STAR, pk = Math.exp(-d * 2.6);
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = clamp(0.3 + 0.7 * pk + 0.06 * Math.sin(t * 2)); ctx.translate(sx, sy); ctx.rotate(t * 0.12);
  const rs = 1500 + 900 * eo(clamp(d / 0.5)); ctx.drawImage(xt9_rays(), -rs, -rs, rs * 2, rs * 2);
  ctx.restore();
  const cel = xt9_img.celebration;
  if (cel && d < 1.5) { const k = eo(clamp(d / 1.0)), a = 1 - lin(d, 0.6, 1.5); ctx.save(); ctx.globalAlpha *= a; drawImg(ctx, cel, sx, sy + 150 + d * 70, 380 + 560 * k, 0); ctx.restore(); }
}
function xt9_boomFx(ctx, t) {   // in front: shockwaves and sparks
  const B = XT9_T.boom, d = t - B; if (d < 0) return; const [sx, sy] = XT9_STAR;
  ringBurst(ctx, sx, sy, d, { r0: 60, r1: 1900, sq: 0.9, w: 56, dur: 0.8, col: 'rgba(255,230,160,0.95)' });
  ringBurst(ctx, sx, sy, d - 0.12, { r0: 40, r1: 1400, sq: 0.9, w: 22, dur: 0.85, col: 'rgba(255,255,240,0.9)' });
  if (d < 2.4) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 130; i++) {
      const q = d - R(i, 1001) * 0.12; if (q < 0) continue; const life = 1.4 + R(i, 1002) * 1.0; if (q > life) continue;
      const ang = R(i, 1003) * Math.PI * 2, v = 500 + R(i, 1004) * 1300, k = 1 - Math.exp(-q * 2.6), x = sx + Math.cos(ang) * v * k / 2.6, y = sy + Math.sin(ang) * v * k / 2.6 * 0.85 + 180 * q * q;
      star4(ctx, x, y, (8 + R(i, 1005) * 18) * (1 - q / life), ['#fff6d0', '#ffd36e', '#ff9aa8', '#b8f5d8'][i % 4], 1 - q / life);
    }
    ctx.restore();
  }
}
function xt9_snow(ctx, t, n, seed, size, sp, a, col, skip) {
  ctx.save(); ctx.fillStyle = col; ctx.globalAlpha = a; ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const x = ((R(i, seed) * (W + 200) + Math.sin(t * 0.9 + i) * 26 + t * 22) % (W + 200)) - 100, y = ((R(i, seed + 1) * (H + 120) + t * sp * (0.7 + R(i, seed + 2) * 0.6)) % (H + 120)) - 60, r = size * (0.6 + R(i, seed + 3) * 0.8);
    if (skip && skip(x, y)) continue;
    ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 7);
  }
  ctx.fill(); ctx.restore();
}
function xt9_bokeh(ctx, t, a) {
  if (a <= 0) return; ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 16; i++) {
    const x = (R(i, 1011) * W + Math.sin(t * 0.3 + i) * 50), y = ((R(i, 1012) * (H + 300) - t * (20 + R(i, 1013) * 30)) % (H + 300) + H + 300) % (H + 300) - 150, r = 40 + R(i, 1014) * 70;
    ctx.globalAlpha = a * (0.1 + 0.1 * Math.sin(t * 1.3 + i * 2)); ctx.drawImage(tintDot(['#ffd28a', '#ff9a8a', '#fff0c8'][i % 3]), x - r, y - r, r * 2, r * 2);
  }
  ctx.restore();
}
function xt9_drawCard(ctx, t, ax, ay) {   // gift tag tied to a branch; (ax, ay) = branch anchor on stage
  const T = XT9_T, k = lin(t, T.card, T.card + 0.5); if (k <= 0) return; const { x: CXc, y: CYc, w, h } = XT9_CARD, C = xt9_card();
  const dropY = (1 - eback(k, 1.4)) * -760, sw = t - T.card - 0.5, rot = (sw > 0 ? 0.07 * Math.exp(-sw * 1.8) * Math.sin(sw * 6.5) : -0.05 * (1 - k)) + 0.012 * Math.sin(t * 1.25) - 0.02;
  const px = CXc, py = CYc - h / 2 + dropY;   // pivot: top centre
  // cord from the eyelet to the branch (drawn first: it tucks behind the card)
  const ex = px + Math.cos(rot) * (w / 2 - 46) - Math.sin(rot) * 64, ey = py + Math.sin(rot) * (w / 2 - 46) + Math.cos(rot) * 64;
  ctx.save(); ctx.strokeStyle = '#b8862e'; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(ex, ey); ctx.quadraticCurveTo((ex + ax) / 2, Math.max(ey, ay) + 46, ax, ay); ctx.stroke();
  ctx.strokeStyle = '#ffe1a0'; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
  ctx.save(); ctx.translate(px, py); ctx.rotate(rot); ctx.translate(0, h / 2);
  ctx.drawImage(C.c, -w / 2 - C.pad, -h / 2 - C.pad);
  const done = k >= 1 && Math.abs(rot) < 0.2;
  nwFitDraw(ctx, P.name, P.name, 0, -h / 2 + 4, w - 210, nwFont(50), '#fff8ea', 'center', done ? 'name' : null);
  const n = msgLen(), rev = n ? n * lin(t, T.card + 0.45, T.card + 0.45 + Math.min(2.2, 0.4 + n * 0.035)) : undefined;
  const fam = nwFont(10).split('px ')[1];
  if (P.msg) drawMsg(ctx, P.msg, 0, 22, w - 120, h - 174, { max: 50, min: 22, fill: '#4b2230', fam, reveal: rev, box: done && rev >= n });
  else nwFitDraw(ctx, LX('thanks'), LX('thanks'), 0, 26, w - 140, nwFont(64), '#4b2230', 'center', done ? 'msg' : null);
  ctx.restore();
}
let xt9_ac = null;
function xt9_amtImg(font, mw) {
  const key = [curLang(), P.amountText, font, mw].join('|'); if (xt9_ac && xt9_ac.key === key) return xt9_ac;
  const c = mk(mw + 140, 240), x = c.getContext('2d'); x.translate(c.width / 2, c.height / 2);
  x.save(); x.shadowColor = 'rgba(255,170,60,0.9)'; x.shadowBlur = 30; fitText(x, P.amountText, 0, 0, mw, font, '#4a1006', '#4a1006', 26, 'center'); x.restore();
  fitText(x, P.amountText, 0, 0, mw, font, '#fff', '#fff', 12, 'center');
  const gg = x.createLinearGradient(0, -52, 0, 52); gg.addColorStop(0, '#fffdf0'); gg.addColorStop(0.42, '#ffe07a'); gg.addColorStop(0.58, '#ffb22e'); gg.addColorStop(1, '#ff8a1e');
  fitText(x, P.amountText, 0, 0, mw, font, gg, null, 0, 'center');
  return (xt9_ac = { key, c, s: mk(c.width, c.height) });
}
function xt9_amount(ctx, t, pk) {
  const T = XT9_T, k = lin(t, T.amount - 0.04, T.amount + 0.24); if (k <= 0 || !P.amountText) return; const [x, y] = XT9_AMT, d = t - T.amount;
  ringBurst(ctx, x, y, d, { r0: 60, r1: 620, sq: 0.3, w: 26, dur: 0.55, rot: 0, col: 'rgba(255,220,130,0.95)' });
  ctx.save(); ctx.translate(x, y); const s = (k < 1 ? eback(k, 2.6) : 1) * (1 + 0.06 * Math.exp(-Math.max(0, d) * 6) + pk * 0.02); ctx.scale(s, s); ctx.rotate(-0.03);
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.45; ctx.translate(0, 4); ctx.scale(1, 0.34); ctx.drawImage(tintDot('#ffb04a'), -460, -460, 920, 920); ctx.restore();
  const font = "118px 'Dela Gothic One', 'Noto Sans TC'", mw = 760, A = xt9_amtImg(font, mw), sw = ((t - T.amount) * 0.7) % 2.2;
  let img = A.c;
  if (sw > 0 && sw < 1) {   // light sweep across the digits (on a scratch copy, so the cached text stays clean)
    const x2 = A.s.getContext('2d'); x2.globalCompositeOperation = 'source-over'; x2.clearRect(0, 0, A.s.width, A.s.height); x2.drawImage(A.c, 0, 0);
    const gx = sw * A.s.width, gr = x2.createLinearGradient(gx - 90, 0, gx + 90, 0); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.75)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    x2.globalCompositeOperation = 'source-atop'; x2.fillStyle = gr; x2.fillRect(0, 0, A.s.width, A.s.height); img = A.s;
  }
  ctx.drawImage(img, -img.width / 2, -img.height / 2);
  ctx.restore();
  if (k >= 1) { ctx.save(); ctx.font = font; const aw = Math.min(mw, ctx.measureText(P.amountText).width); ctx.restore(); dbgBoxC(ctx, 'text', 'amount', x, y, aw, 120, -0.03); }
  if (d > 0 && d < 1.2) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (let i = 0; i < 26; i++) { const q = d / 1.2, a = R(i, 1021) * Math.PI * 2, v = 200 + R(i, 1022) * 380; star4(ctx, x + Math.cos(a) * v * eo(q), y + Math.sin(a) * v * eo(q) * 0.5, (8 + R(i, 1023) * 14) * (1 - q), i % 2 ? '#fff4c8' : '#ffd36e', 1 - q); } ctx.restore(); }
}

// ---------- the show ----------
function xt9_scene(ctx, t) {
  const T = XT9_T, B = T.boom, lit5 = T.cues.reduce((s, q) => s + eo(lin(t, q, q + 0.45)), 0) / 5, bk = eo(lin(t, B, B + 0.7));
  const hits = [[B, 1.0], [T.title, 0.6], [T.amount, 0.5]]; for (let b = T.amount + 0.95; b < T.dur; b += 0.95) hits.push([b, 0.1]);
  const pk = decay(t, hits, 9), app = eo(lin(t, 0, 0.45));
  ctx.save(); ctx.globalAlpha = app;
  // world camera: starts close on the dark tree, drifts up with the lights, looks up at the star on the whoosh, snaps wide on the boom
  let z, fy;
  if (t < B) { const u = eio(lin(t, 0, T.charge)), c = eo(lin(t, T.charge, B)); z = mixv(1.16, 1.05, u) + 0.05 * c; fy = mixv(mixv(760, 600, u), 430, c); }
  else { z = 1.0 + 0.01 * Math.sin(t * 0.7) + pk * 0.025 + lin(t, B, T.dur) * 0.015; fy = CY; }
  const wx = (px) => CX + (px - CX) * z + (t < XT9_T.boom ? 90 * eio(lin(t, 2.6, 3.5)) : 0), wy = (py) => fy + (py - fy) * z;
  const shx = t < B ? 90 * eio(lin(t, 2.6, 3.5)) : 0;
  ctx.save(); camV2(ctx, CX, fy, z); ctx.translate(shx / z, 0); shakeAt(ctx, t, pk * 16 + (t > T.charge && t < B ? 3 * lin(t, T.charge, B) : 0));
  const BG = xt9_bg(), bgA = Math.max(0.22 * lit5, bk);
  if (bgA < 1) ctx.drawImage(BG.dark, 0, 0);
  if (bgA > 0) { ctx.save(); ctx.globalAlpha *= bgA; ctx.drawImage(BG.lit, 0, 0); ctx.restore(); }
  xt9_snow(ctx, t, 90, 1031, 1.6, 40, 0.55, t >= B ? '#fff0dc' : '#cdd8ff');
  // warm light thrown on the snow and behind the tree
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = clamp(0.45 * lit5 + 0.35 * bk); ctx.translate(XT9_TX, 1010); ctx.scale(1, 0.3); ctx.drawImage(tintDot('#ffbf70'), -800, -800, 1600, 1600);
  ctx.restore();
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = clamp(0.25 * lit5 + 0.35 * bk + 0.1 * Math.sin(t * 1.7) * bk); ctx.drawImage(tintDot('#ffb56a'), XT9_TX - 620, 140, 1240, 1000); ctx.restore();
  xt9_boomBack(ctx, t);
  xt9_drawTree(ctx, t, t >= B ? 1 : 0.92);
  xt9_ringGlow(ctx, t);
  if (t >= B) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.5 * Math.exp(-(t - B) * 2.5); const C = xt9_tree(); if (C) ctx.drawImage(C.lit, C.ox, C.oy); ctx.restore(); }
  xt9_bulbs(ctx, t);
  xt9_ringFx(ctx, t);
  xt9_boomFx(ctx, t);
  xt9_star(ctx, t);
  xt9_gather(ctx, t);
  xt9_orb(ctx, t);
  if (t >= B) sparkleField(ctx, t * 0.8, 14, XT9_TX - 330, 260, XT9_TX + 330, 1000, 0.55, ['#fff', '#ffe6a8']);
  xt9_snow(ctx, t, 60, 1041, 3.2, 70, 0.75, t >= B ? '#fff6ea' : '#e2e9ff');
  ctx.restore();
  if (t > T.charge && t < B) { ctx.save(); const k = eio(lin(t, T.charge, B - 0.04)), vg = ctx.createRadialGradient(XT9_STAR[0], 300, 120, XT9_STAR[0], 300, 1300); vg.addColorStop(0, 'rgba(4,4,20,0)'); vg.addColorStop(1, `rgba(4,4,20,${0.55 * k})`); ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H); ctx.restore(); }
  // ---- stage-space layer (text and characters stay put while the world camera moves) ----
  ctx.save(); camV2(ctx, CX, CY, 1 + pk * 0.012); shakeAt(ctx, t, pk * 8);
  xt9_bokeh(ctx, t, bk);
  const gk = lin(t, T.girl, T.girl + 0.5);
  if (gk > 0 && GIRL) { const gh = XT9_GIRL.h * (1 + pk * 0.012), gy = H - gh / 2 + 24 + (1 - eo5(gk)) * 980 + Math.sin(t * 2.1) * 6 - Math.abs(Math.sin(t * 3.2)) * 8 * lin(t, T.amount, T.amount + 0.5); xt9_drawGirl(ctx, t, XT9_GIRL.x, gy, gh, 0.02 + Math.sin(t * 1.6) * 0.012); }
  xt9_mascot(ctx, t, lin(t, T.mascot, T.mascot + 0.3), 1236, 984, 214);
  xt9_drawCard(ctx, t, wx(842), wy(568));
  if (t >= T.title) { ringBurst(ctx, XT9_TITLE[0], XT9_TITLE[1], t - T.title, { r1: 1300, col: 'rgba(255,236,190,0.9)' }); }
  xt9_pal('red', () => heroTitle(ctx, t, XT9_TITLE[0], XT9_TITLE[1] + Math.sin(t * 2) * 3, lin(t, T.title, T.title + 0.18), { maxW: 820, rot: -0.04, pk: pk + 0.05 * Math.sin(t * 3), depth: 16, s: 1.0 }));
  xt9_amount(ctx, t, pk);
  // big soft foreground flakes, kept out of the reading column
  xt9_snow(ctx, t, 16, 1051, 7, 110, 0.5, '#ffffff', (x, y) => x < 860 && y > 40 && y < 920);
  ctx.restore();
  ctx.restore();
  if (t >= B && t < B + 0.35) flash(ctx, (1 - lin(t, B, B + 0.35)) * 0.92, '#fffaf0');
  if (t >= T.charge && t < B) flash(ctx, ei(lin(t, T.charge, B)) * 0.18, '#ffe6b0');
}
function xt9_d4(ctx, t) { runV2(ctx, t, { T: 1e9, exit: 0.55, exitKind: 'iris', pre: xt9_scene }); }
VARS.d4[9] = { name: '\u8056誕樹點燈', dur: XT9_T.dur, fn: xt9_d4, hold: true, holdAudio: { cut: 7.663, beat: 0.397, loopAt: 7.543, unit: 13 } };   // holdAudio: see tools/alert-show/synthesize-xmas.py HOLD
// ======================= 斗內 d4・主題 10「雪花水晶球」（2026-12-10 重製） =======================
// 劇本（對音效 d4_10.ogg）：雪夜的原野，一顆大水晶球從天上落下（0.98 重重落地、1.31／1.64 彈兩下，有擠壓和影子）
//   → 1.62～3.6 被搖晃，球裡下起大風雪；底座的金色名牌慢慢刻出斗內者的名字
//   → 3.9 音樂盒換成大合唱：球退到左邊，右邊飛進一張節日卡片（留言）
//   → 5.22 蓄力：球裡的雪轉成一圈一圈、四周的光被吸進去、鏡頭推近 → 6.40 玻璃發光、結晶裂紋、雪花衝出球外飄滿畫面
//   → 標題砸下、角色（頭上有紅色尖頂的節日頭飾）從右下升起、7.3 金額定格；之後雪一直飄、球裡的雪慢慢落、玻璃高光流動。
// 畫法：背景、球裡的小世界、玻璃、底座、卡片、雪花、光芒、裂紋都先畫進快取畫布，每格只是貼圖＋少量粒子。
const XG10_T = { fall: 0.17, hits: [0.98, 1.31, 1.64], sh0: 1.62, sh1: 3.6, name0: 2.05, name1: 2.95, band: 3.9, card0: 4.02, type0: 4.45, type1: 5.4, charge: 5.22, boom: 6.4, title: 6.52, girl: 6.46, amt0: 6.86, amt1: 7.3, dur: 13 };
const XG10_A = { x: 960, gy: 1004, r: 378 }, XG10_B = { x: 545, gy: 992, r: 345 };   // 球的位置：gy 是底座落地的那條線，r 是玻璃半徑
const XG10_CR = 400, XG10_BASE = 1.42;   // 快取畫布裡的玻璃半徑；底座底部在球心下方 1.42r
const XG10_CARD = { x: 1168, y: 650, w: 690, h: 430 }, XG10_AMT = { x: 1150, y: 338, px: 128, w: 660 }, XG10_TITLE = { x: 1130, y: 148, maxW: 900 }, XG10_GIRL = { x: 1712, h: 930 };
const XG10_IMG = {};
let xg10_defGirl = null, xg10_inner = null, xg10_cardC = null;
const xg10_lva = window.loadVarAssets;
window.loadVarAssets = async function () {
  if (xg10_lva) await xg10_lva();
  xg10_defGirl = P.girl ? null : GIRL;   // 節日頭飾只加在內建角色頭上（自訂角色的頭型不一定對得上）
  const setG = window.setGirl;
  if (setG && !setG.xg10) { window.setGirl = function (gi) { setG(gi); xg10_defGirl = gi && /\/assets\/girl\.webp(\?|$)/.test(gi.src || '') ? GIRL : null; }; window.setGirl.xg10 = true; }
  const list = [['tree', '../assets/xmas10_tree.png'], ['gift', '../assets/xmas10_gift.png'], ['ginger', '../assets/xmas10_ginger.png'], ['star', '../assets/xmas10_star.png'], ['cflake', '../assets/xmas10_cflake.png']];
  for (const [k, f] of list) XG10_IMG[k] = await load(f);
  xg10_inner = null; xg10_cardC = null;
};

// ---------- 時間軸上的數值 ----------
function xg10_storm(t) {   // 球裡的雪被搖動的強度：0.06 靜靜飄、1 大風雪、超過 1 是蓄力時往中心轉
  const T = XG10_T; let p = 0.06;
  if (t >= T.hits[0]) p += 0.5 * Math.exp(-(t - T.hits[0]) * 3);
  p += lin(t, T.sh0, T.sh0 + 0.3) * (1 - eio(lin(t, T.sh1 - 0.5, T.band + 0.2)));
  if (t < T.boom) p += 0.12 * lin(t, T.band, T.band + 0.4) + 1.3 * ei(lin(t, T.charge, T.boom));
  else p += 0.6 * Math.exp(-(t - T.boom) * 2.2);
  return p;
}
let xg10_Et = null;
function xg10_E(t) {   // 搖動強度加起來的量（雪轉了多少圈）：先算好一張表，每格查表＝純函式
  if (!xg10_Et) { const n = Math.ceil(XG10_T.dur * 120) + 2; xg10_Et = new Float32Array(n); for (let i = 1; i < n; i++) xg10_Et[i] = xg10_Et[i - 1] + xg10_storm(i / 120) / 120; }
  const f = clamp(t, 0, XG10_T.dur) * 120, i = Math.floor(f), j = Math.min(i + 1, xg10_Et.length - 1); return xg10_Et[i] + (xg10_Et[j] - xg10_Et[i]) * (f - i);
}
function xg10_pose(t) {   // 球的位置、大小、落下／彈跳、擠壓、搖晃
  const T = XG10_T, A = XG10_A, B = XG10_B, mv = eio(lin(t, T.band, T.band + 0.75));
  const x = mixv(A.x, B.x, mv), gy = mixv(A.gy, B.gy, mv), r = mixv(A.r, B.r, mv);
  let dy = 0, sx = 1, sy = 1;
  if (t < T.hits[0]) { const k = lin(t, T.fall, T.hits[0]); dy = -1180 * (1 - k * k); sy = 1 + 0.07 * k * k; sx = 1 - 0.035 * k * k; }
  else if (t < T.hits[1]) { const u = lin(t, T.hits[0], T.hits[1]); dy = -120 * 4 * u * (1 - u); }
  else if (t < T.hits[2]) { const u = lin(t, T.hits[1], T.hits[2]); dy = -44 * 4 * u * (1 - u); }
  let sq = 0; [[T.hits[0], 0.15], [T.hits[1], 0.08], [T.hits[2], 0.045]].forEach(([h, a]) => { if (t >= h) sq += a * Math.exp(-(t - h) * 12) * Math.cos((t - h) * 30); });
  sx *= 1 + sq * 0.7; sy *= 1 - sq;
  const env = lin(t, T.sh0, T.sh0 + 0.18) * (1 - eio(lin(t, T.sh1 - 0.45, T.sh1 + 0.1)));
  let rot = env * 0.075 * Math.sin((t - T.sh0) * Math.PI * 2 * 2.4), jx = env * 10 * Math.sin((t - T.sh0) * Math.PI * 2 * 4.8 + 1);
  if (t >= T.boom) rot += 0.025 * Math.exp(-(t - T.boom) * 3) * Math.sin((t - T.boom) * 22);
  return { x: x + jx, gy, r, dy, sx, sy, rot, cy: gy + dy - XG10_BASE * r };
}

// ---------- 快取：背景（雪夜原野） ----------
let xg10_bgC = null;
function xg10_bg() {
  if (xg10_bgC) return xg10_bgC; const c = mk(W, H), x = c.getContext('2d');
  const sk = x.createLinearGradient(0, 0, 0, H); sk.addColorStop(0, '#080d2a'); sk.addColorStop(0.42, '#18245a'); sk.addColorStop(0.7, '#36407e'); sk.addColorStop(0.78, '#5a5a92'); sk.addColorStop(1, '#2a2a5c'); x.fillStyle = sk; x.fillRect(0, 0, W, H);
  const glow = (gx, gy, r, col, a) => { const gr = x.createRadialGradient(gx, gy, 0, gx, gy, r); gr.addColorStop(0, col.replace('A', a)); gr.addColorStop(1, col.replace('A', 0)); x.fillStyle = gr; x.fillRect(gx - r, gy - r, r * 2, r * 2); };
  glow(230, 150, 700, 'rgba(150,170,255,A)', 0.22); glow(230, 150, 160, 'rgba(255,246,220,A)', 0.55);   // 夜光
  x.fillStyle = '#fff6e0'; x.beginPath(); x.arc(230, 150, 44, 0, 7); x.fill(); x.fillStyle = 'rgba(220,210,190,0.35)'; x.beginPath(); x.arc(216, 140, 10, 0, 7); x.arc(244, 166, 7, 0, 7); x.fill();
  glow(700, 760, 900, 'rgba(110,160,255,A)', 0.16); glow(260, 880, 520, 'rgba(255,190,130,A)', 0.14); glow(1700, 900, 560, 'rgba(255,140,170,A)', 0.1);
  for (let i = 0; i < 160; i++) { const sx = R(i, 701) * W, sy = R(i, 702) * 620, s = 0.6 + R(i, 703) * 1.8; x.globalAlpha = 0.25 + R(i, 704) * 0.6; x.fillStyle = '#fff'; x.beginPath(); x.arc(sx, sy, s, 0, 7); x.fill(); }
  x.globalAlpha = 1;
  for (let i = 0; i < 26; i++) {   // 散景光斑：邊緣稍亮，像鏡頭模糊的光
    const bx = R(i, 711) * W, by = 120 + R(i, 712) * 640, br = 26 + R(i, 713) * 90, col = ['255,214,160', '255,170,190', '180,220,255', '255,240,210'][i % 4], a = 0.05 + R(i, 714) * 0.09;
    const gr = x.createRadialGradient(bx, by, 0, bx, by, br); gr.addColorStop(0, `rgba(${col},${a * 0.7})`); gr.addColorStop(0.82, `rgba(${col},${a})`); gr.addColorStop(0.92, `rgba(${col},${a * 1.4})`); gr.addColorStop(1, `rgba(${col},0)`);
    x.fillStyle = gr; x.beginPath(); x.arc(bx, by, br, 0, 7); x.fill();
  }
  const hill = (y0, amp, f, ph, top, bot, hz = 220) => {   // 遠山：上緣亮（夜光照到的雪），往下變深
    x.beginPath(); x.moveTo(-10, H); for (let xx = -10; xx <= W + 10; xx += 20) x.lineTo(xx, y0 - amp * Math.sin(xx / f + ph) - amp * 0.4 * Math.sin(xx / (f * 0.37) + ph * 2)); x.lineTo(W + 10, H); x.closePath();
    const gr = x.createLinearGradient(0, y0 - amp * 1.4, 0, y0 + hz); gr.addColorStop(0, top); gr.addColorStop(1, bot); x.fillStyle = gr; x.fill();
  };
  hill(720, 46, 300, 0.4, '#8f97cc', '#3e4580'); hill(770, 34, 210, 2.1, '#a9b0dc', '#4d5590');
  for (let i = 0; i < 46; i++) {   // 遠處的小樹（遠景）
    const px = R(i, 721) * W, base = 790 + R(i, 722) * 30, h = 40 + R(i, 723) * 70; if (px > 700 && px < 1220 && R(i, 724) < 0.6) continue;
    const gr = x.createLinearGradient(0, base - h, 0, base); gr.addColorStop(0, '#5c6aa8'); gr.addColorStop(1, '#2e3870'); x.fillStyle = gr;
    for (let k = 0; k < 3; k++) { const w = h * (0.34 - k * 0.07), ty = base - h + k * h * 0.22; x.beginPath(); x.moveTo(px, ty); x.quadraticCurveTo(px + w * 0.4, ty + h * 0.3, px + w, ty + h * 0.48); x.quadraticCurveTo(px, ty + h * 0.42, px - w, ty + h * 0.48); x.quadraticCurveTo(px - w * 0.4, ty + h * 0.3, px, ty); x.fill(); }
    x.fillStyle = 'rgba(235,240,255,0.55)'; x.beginPath(); x.moveTo(px, base - h); x.lineTo(px + h * 0.1, base - h * 0.8); x.lineTo(px - h * 0.1, base - h * 0.8); x.fill();
  }
  const mist = x.createLinearGradient(0, 700, 0, 850); mist.addColorStop(0, 'rgba(170,180,230,0)'); mist.addColorStop(0.6, 'rgba(170,180,230,0.32)'); mist.addColorStop(1, 'rgba(200,210,245,0.1)'); x.fillStyle = mist; x.fillRect(0, 700, W, 150);   // 遠景上的一層白色光
  for (let i = 0; i < 18; i++) { const lx = 60 + R(i, 731) * (W - 120), ly = 800 + R(i, 732) * 26; if (lx > 640 && lx < 1280) continue; glow(lx, ly, 18 + R(i, 733) * 16, 'rgba(255,200,120,A)', 0.7); }   // 遠方小屋的窗光
  // 近景雪原：上緣照到光、往前變藍，有幾道雪丘的陰影
  x.beginPath(); x.moveTo(-10, H); x.lineTo(-10, 840); for (let xx = 0; xx <= W + 10; xx += 24) x.lineTo(xx, 830 - 16 * Math.sin(xx / 380 + 0.5) - 8 * Math.sin(xx / 140)); x.lineTo(W + 10, H); x.closePath();
  const sg = x.createLinearGradient(0, 810, 0, H); sg.addColorStop(0, '#e6ecff'); sg.addColorStop(0.18, '#c3cdf2'); sg.addColorStop(0.6, '#8d97d2'); sg.addColorStop(1, '#5d64a8'); x.fillStyle = sg; x.fill();
  x.save(); x.clip(); x.globalCompositeOperation = 'multiply';
  for (let i = 0; i < 6; i++) { const cx0 = R(i, 741) * W, cy0 = 900 + R(i, 742) * 160; x.save(); x.translate(cx0, cy0); x.scale(1, 0.16); const gr = x.createRadialGradient(0, 0, 0, 0, 0, 500); gr.addColorStop(0, 'rgba(120,130,200,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(-500, -500, 1000, 1000); x.restore(); }
  x.restore();
  x.globalCompositeOperation = 'lighter'; for (let i = 0; i < 90; i++) { x.globalAlpha = 0.25 + R(i, 751) * 0.5; x.drawImage(glowDot(), R(i, 752) * W - 4, 850 + R(i, 753) * 220 - 4, 8, 8); }   // 雪面的閃光
  return (xg10_bgC = c);
}

// ---------- 快取：球裡的小世界（節日的樹、禮物、小人偶、雪地） ----------
const XG10_BAUBLES = [[-40, -150, '#e8506a'], [52, -118, '#f2c25a'], [-78, -60, '#f2c25a'], [20, -40, '#e8506a'], [96, -18, '#8fd8ff'], [-110, 40, '#e8506a'], [-20, 60, '#8fd8ff'], [70, 76, '#f2c25a'], [-62, 122, '#f2c25a'], [128, 128, '#e8506a'], [10, -200, '#8fd8ff']];
const XG10_LIGHTS = Array.from({ length: 26 }, (_, i) => { const v = (i + 0.5) / 26, y = -235 + v * 400, w = 22 + v * 128, s = (i * 7) % 26 / 26; return [(s * 2 - 1) * w * 0.86, y + (R(i, 761) - 0.5) * 18]; });
function xg10_innerScene() {
  if (xg10_inner) return xg10_inner; const S = XG10_CR * 2, c = mk(S, S), x = c.getContext('2d'); x.translate(XG10_CR, XG10_CR);
  const sk = x.createLinearGradient(0, -400, 0, 200); sk.addColorStop(0, '#0f1f52'); sk.addColorStop(0.45, '#26468a'); sk.addColorStop(0.8, '#6f97cc'); sk.addColorStop(1, '#b9d2ee'); x.fillStyle = sk; x.fillRect(-400, -400, 800, 800);
  const glow = (gx, gy, r, col, a) => { const gr = x.createRadialGradient(gx, gy, 0, gx, gy, r); gr.addColorStop(0, col.replace('A', a)); gr.addColorStop(1, col.replace('A', 0)); x.fillStyle = gr; x.fillRect(gx - r, gy - r, r * 2, r * 2); };
  for (let i = 0; i < 60; i++) { x.globalAlpha = 0.3 + R(i, 771) * 0.6; x.fillStyle = '#fff'; x.beginPath(); x.arc((R(i, 772) * 2 - 1) * 380, -380 + R(i, 773) * 360, 0.8 + R(i, 774) * 1.6, 0, 7); x.fill(); }
  x.globalAlpha = 1; glow(-200, -215, 130, 'rgba(255,240,210,A)', 0.5); x.fillStyle = '#fff4dc'; x.beginPath(); x.arc(-200, -215, 30, 0, 7); x.fill();
  const hill = (y0, amp, f, ph, top, bot) => { x.beginPath(); x.moveTo(-410, 420); for (let xx = -410; xx <= 410; xx += 10) x.lineTo(xx, y0 - amp * Math.sin(xx / f + ph)); x.lineTo(410, 420); x.closePath(); const gr = x.createLinearGradient(0, y0 - amp, 0, y0 + 160); gr.addColorStop(0, top); gr.addColorStop(1, bot); x.fillStyle = gr; x.fill(); };
  hill(70, 40, 120, 0.7, '#c9d4f2', '#7f8fc6');
  for (let i = 0; i < 16; i++) { const px = -360 + i * 48 + (R(i, 775) - 0.5) * 20, h = 50 + R(i, 776) * 50, base = 110 - 20 * Math.sin(px / 120 + 0.7) + 30; if (Math.abs(px) < 170) continue; const gr = x.createLinearGradient(0, base - h, 0, base); gr.addColorStop(0, '#4f7a9a'); gr.addColorStop(1, '#2d4c70'); x.fillStyle = gr; x.beginPath(); x.moveTo(px, base - h); x.lineTo(px + h * 0.3, base); x.lineTo(px - h * 0.3, base); x.fill(); x.fillStyle = 'rgba(240,248,255,0.8)'; x.beginPath(); x.moveTo(px, base - h); x.lineTo(px + h * 0.1, base - h * 0.7); x.lineTo(px - h * 0.1, base - h * 0.72); x.fill(); }
  hill(150, 22, 160, 2.2, '#f4f8ff', '#b8c8ea');
  glow(0, 40, 300, 'rgba(255,214,150,A)', 0.55);   // 樹的暖光
  const shadow = (sx, sy, w) => { x.save(); x.translate(sx, sy); x.scale(1, 0.22); const gr = x.createRadialGradient(0, 0, 0, 0, 0, w); gr.addColorStop(0, 'rgba(60,80,150,0.45)'); gr.addColorStop(1, 'rgba(60,80,150,0)'); x.fillStyle = gr; x.fillRect(-w, -w, w * 2, w * 2); x.restore(); };
  const img = (im, cx, by, h, rot = 0, flip = false) => { if (!im) return; const w = im.width * h / im.height; x.save(); x.translate(cx, by); x.rotate(rot); if (flip) x.scale(-1, 1); x.drawImage(im, -w / 2, -h, w, h); x.restore(); };
  shadow(0, 196, 200); img(XG10_IMG.tree, 0, 200, 450);
  if (!XG10_IMG.tree) { x.fillStyle = '#7fa880'; x.beginPath(); x.moveTo(0, -250); x.lineTo(150, 190); x.lineTo(-150, 190); x.fill(); }
  for (const [bx, by, col] of XG10_BAUBLES) {   // 樹上的小彩球：有高光、底部反光
    const br = 11, gr = x.createRadialGradient(bx - br * 0.35, by - br * 0.4, 1, bx, by, br); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.3, col); gr.addColorStop(1, 'rgba(40,20,40,0.9)');
    x.fillStyle = gr; x.beginPath(); x.arc(bx, by, br, 0, 7); x.fill(); x.fillStyle = 'rgba(255,240,200,0.5)'; x.fillRect(bx - 3, by - br - 4, 6, 5);
  }
  img(XG10_IMG.star, 0, -232, 78);
  shadow(-150, 214, 80); img(XG10_IMG.gift, -150, 218, 104, -0.04); shadow(-78, 226, 56); img(XG10_IMG.gift, -84, 230, 66, 0.06, true);
  shadow(150, 214, 70); img(XG10_IMG.ginger, 148, 216, 118, 0.08); shadow(228, 230, 46); img(XG10_IMG.gift, 222, 234, 58, -0.08);
  // 前景的雪堆（蓋住物件的底部）
  x.beginPath(); x.moveTo(-410, 420); x.lineTo(-410, 246); for (let xx = -410; xx <= 410; xx += 10) x.lineTo(xx, 236 - 14 * Math.sin(xx / 70 + 1) - 6 * Math.sin(xx / 23)); x.lineTo(410, 420); x.closePath();
  const fg = x.createLinearGradient(0, 220, 0, 320); fg.addColorStop(0, '#ffffff'); fg.addColorStop(0.4, '#dfe8fa'); fg.addColorStop(1, '#a8b8e2'); x.fillStyle = fg; x.fill();
  x.strokeStyle = 'rgba(255,255,255,0.9)'; x.lineWidth = 2; x.stroke();
  x.globalCompositeOperation = 'lighter'; for (let i = 0; i < 40; i++) { x.globalAlpha = 0.3 + R(i, 781) * 0.5; x.drawImage(glowDot(), (R(i, 782) * 2 - 1) * 330 - 3, 236 + R(i, 783) * 70 - 3, 6, 6); }
  return (xg10_inner = c);
}

// ---------- 快取：玻璃（邊緣亮邊、弧形高光、窗形反光、底部聚光） ----------
let xg10_glassC = null, xg10_causC = null, xg10_bandC = null;
function xg10_glass() {
  if (xg10_glassC) return xg10_glassC; const r = XG10_CR, P_ = 30, c = mk(r * 2 + P_ * 2, r * 2 + P_ * 2), x = c.getContext('2d'); x.translate(r + P_, r + P_);
  const fr = x.createRadialGradient(-r * 0.1, -r * 0.12, r * 0.2, 0, 0, r); fr.addColorStop(0, 'rgba(200,230,255,0)'); fr.addColorStop(0.7, 'rgba(200,230,255,0.04)'); fr.addColorStop(0.88, 'rgba(205,232,255,0.14)'); fr.addColorStop(0.96, 'rgba(225,242,255,0.36)'); fr.addColorStop(1, 'rgba(255,255,255,0.7)');
  x.fillStyle = fr; x.beginPath(); x.arc(0, 0, r, 0, 7); x.fill();
  x.strokeStyle = 'rgba(20,30,80,0.28)'; x.lineWidth = 10; x.beginPath(); x.arc(0, 0, r - 9, 0, 7); x.stroke();   // 水和玻璃讓內緣變暗的一圈
  x.strokeStyle = 'rgba(255,255,255,0.75)'; x.lineWidth = 2.5; x.beginPath(); x.arc(0, 0, r - 1.5, 0, 7); x.stroke();
  x.save(); x.filter = 'blur(7px)';   // 左上的大弧形高光（兩個圓相減的弧形）
  x.beginPath(); x.arc(0, 0, r * 0.93, 0, 7); x.arc(r * 0.07, r * 0.09, r * 0.9, 0, 7, true);
  const hl = x.createLinearGradient(-r * 0.8, -r * 0.8, r * 0.2, r * 0.2); hl.addColorStop(0, 'rgba(255,255,255,0.85)'); hl.addColorStop(0.45, 'rgba(255,255,255,0.35)'); hl.addColorStop(0.7, 'rgba(255,255,255,0)'); x.fillStyle = hl; x.fill('evenodd');
  x.filter = 'blur(5px)'; x.save(); x.translate(-r * 0.42, -r * 0.5); x.rotate(-0.72); x.fillStyle = 'rgba(255,255,255,0.6)'; x.beginPath(); x.ellipse(0, 0, r * 0.2, r * 0.065, 0, 0, 7); x.fill(); x.restore();   // 窗形反光
  x.save(); x.translate(-r * 0.25, -r * 0.66); x.rotate(-0.36); x.fillStyle = 'rgba(255,255,255,0.42)'; x.beginPath(); x.ellipse(0, 0, r * 0.11, r * 0.04, 0, 0, 7); x.fill(); x.restore();
  x.filter = 'blur(2px)'; x.strokeStyle = 'rgba(255,255,255,0.45)'; x.lineWidth = 6; x.lineCap = 'round'; x.beginPath(); x.arc(0, 0, r * 0.9, 0.25, 0.95); x.stroke();   // 右下的第二道反光
  x.strokeStyle = 'rgba(255,214,170,0.55)'; x.lineWidth = 5; x.beginPath(); x.arc(0, 0, r * 0.965, -0.55, 0.15); x.stroke();   // 右側暖色輪廓光
  x.strokeStyle = 'rgba(160,210,255,0.5)'; x.lineWidth = 4; x.beginPath(); x.arc(0, 0, r * 0.965, 2.3, 3.2); x.stroke();
  x.restore();
  x.fillStyle = '#ffffff'; x.globalAlpha = 0.95; x.beginPath(); x.arc(-r * 0.53, -r * 0.47, 5, 0, 7); x.fill(); x.globalAlpha = 1;   // 尖尖的小亮點
  star4(x, -r * 0.53, -r * 0.47, 26, 'rgba(255,255,255,0.9)', 0.9);
  return (xg10_glassC = c);
}
function xg10_caustic() {   // 聚光：光透過球、聚在底部的亮紋
  if (xg10_causC) return xg10_causC; const c = mk(520, 140), x = c.getContext('2d'); x.translate(260, 70);
  x.save(); x.scale(1, 0.26); const gr = x.createRadialGradient(0, 0, 0, 0, 0, 250); gr.addColorStop(0, 'rgba(255,250,225,0.75)'); gr.addColorStop(0.5, 'rgba(190,235,255,0.32)'); gr.addColorStop(1, 'rgba(160,220,255,0)'); x.fillStyle = gr; x.beginPath(); x.arc(0, 0, 250, 0, 7); x.fill(); x.restore();
  x.filter = 'blur(1.5px)'; x.strokeStyle = 'rgba(255,255,255,0.75)'; x.lineWidth = 2.4;
  for (let i = 0; i < 14; i++) { const a0 = R(i, 791) * 6.28, rx = 60 + R(i, 792) * 170; x.beginPath(); for (let k = 0; k <= 16; k++) { const a = a0 + k * 0.16, px = Math.cos(a) * rx * (0.8 + 0.2 * Math.sin(k * 1.7 + i)), py = Math.sin(a) * rx * 0.24 * (0.8 + 0.25 * Math.cos(k * 1.3)); k ? x.lineTo(px, py) : x.moveTo(px, py); } x.stroke(); }
  return (xg10_causC = c);
}
function xg10_band() {   // 流動的高光帶（斜的柔光條）
  if (xg10_bandC) return xg10_bandC; const c = mk(240, 900), x = c.getContext('2d'), gr = x.createLinearGradient(0, 0, 240, 0);
  gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.42, 'rgba(255,255,255,0.5)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.58, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 240, 900);
  x.globalCompositeOperation = 'destination-in'; const v = x.createLinearGradient(0, 0, 0, 900); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(0.3, '#000'); v.addColorStop(0.7, '#000'); v.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = v; x.fillRect(0, 0, 240, 900);
  return (xg10_bandC = c);
}

// ---------- 快取：底座（金屬環、紋路、金色名牌） ----------
let xg10_baseC = null;
const XG10_PLATE = { y: 0.98, w: 1.22, h: 0.3 };   // 名牌：中心在球心下方 0.98r，寬 1.22r、高 0.3r
function xg10_base() {
  if (xg10_baseC) return xg10_baseC; const u = XG10_CR, pad = 40, top = 0.6 * u, c = mk(Math.ceil(1.9 * u + pad * 2), Math.ceil((XG10_BASE - 0.6) * u + pad * 2)), x = c.getContext('2d');
  x.translate(c.width / 2, pad - top);   // 座標原點＝球心
  const metal = (y0, y1, dark) => { const g2 = x.createLinearGradient(0, y0, 0, y1); g2.addColorStop(0, '#fff3c8'); g2.addColorStop(0.22, '#f1c868'); g2.addColorStop(0.5, dark ? '#7a4c14' : '#9a6420'); g2.addColorStop(0.72, '#e9b85a'); g2.addColorStop(1, '#6a4012'); return g2; };
  const cyl = (w, a) => { const g2 = x.createLinearGradient(-w, 0, w, 0); g2.addColorStop(0, `rgba(10,4,20,${a})`); g2.addColorStop(0.3, 'rgba(10,4,20,0)'); g2.addColorStop(0.42, 'rgba(255,240,220,0.1)'); g2.addColorStop(0.7, 'rgba(10,4,20,0)'); g2.addColorStop(1, `rgba(10,4,20,${a})`); return g2; };
  // 底座本體（轉出來的弧形輪廓）
  const body = new Path2D(); body.moveTo(-0.77 * u, 0.7 * u); body.bezierCurveTo(-0.86 * u, 0.86 * u, -0.86 * u, 1.08 * u, -0.79 * u, 1.22 * u); body.lineTo(0.79 * u, 1.22 * u); body.bezierCurveTo(0.86 * u, 1.08 * u, 0.86 * u, 0.86 * u, 0.77 * u, 0.7 * u); body.closePath();
  const wd = x.createLinearGradient(-0.86 * u, 0, 0.86 * u, 0); wd.addColorStop(0, '#2a120a'); wd.addColorStop(0.16, '#61331c'); wd.addColorStop(0.34, '#a8653a'); wd.addColorStop(0.46, '#8e522e'); wd.addColorStop(0.72, '#5a2f1a'); wd.addColorStop(1, '#22100a');
  x.fillStyle = wd; x.fill(body);
  x.save(); x.clip(body);
  for (let i = 0; i < 70; i++) {   // 紋路
    const y0 = 0.7 * u + R(i, 801) * 0.55 * u, amp = 3 + R(i, 802) * 7, f = 40 + R(i, 803) * 90, ph = R(i, 804) * 6;
    x.strokeStyle = i % 3 ? `rgba(40,14,4,${0.1 + R(i, 805) * 0.16})` : `rgba(255,200,150,${0.05 + R(i, 805) * 0.06})`; x.lineWidth = 0.6 + R(i, 806) * 2;
    x.beginPath(); for (let xx = -0.9 * u; xx <= 0.9 * u; xx += 8) { const yy = y0 + amp * Math.sin(xx / f + ph) + 4 * Math.sin(xx / 17 + i); xx > -0.9 * u ? x.lineTo(xx, yy) : x.moveTo(xx, yy); } x.stroke();
  }
  for (let i = 0; i < 3; i++) { const kx = (R(i, 807) * 2 - 1) * 0.6 * u, ky = 0.8 * u + R(i, 808) * 0.35 * u; x.strokeStyle = 'rgba(40,14,4,0.35)'; x.lineWidth = 1.5; for (let k = 1; k < 4; k++) { x.beginPath(); x.ellipse(kx, ky, k * 7, k * 3, 0, 0, 7); x.stroke(); } }
  const vs = x.createLinearGradient(0, 0.68 * u, 0, 1.22 * u); vs.addColorStop(0, 'rgba(0,0,0,0.55)'); vs.addColorStop(0.18, 'rgba(0,0,0,0)'); vs.addColorStop(0.5, 'rgba(255,220,180,0.06)'); vs.addColorStop(1, 'rgba(0,0,0,0.35)'); x.fillStyle = vs; x.fillRect(-u, 0.6 * u, 2 * u, 0.7 * u);
  x.filter = 'blur(10px)'; x.fillStyle = 'rgba(255,230,200,0.22)'; x.fillRect(-0.42 * u, 0.72 * u, 0.12 * u, 0.48 * u); x.filter = 'none';   // 亮面的直條反光
  x.restore();
  // 金屬環：球卡進去的地方
  x.save(); x.beginPath(); x.moveTo(-0.79 * u, 0.64 * u); x.quadraticCurveTo(0, 0.6 * u, 0.79 * u, 0.64 * u); x.lineTo(0.8 * u, 0.74 * u); x.quadraticCurveTo(0, 0.79 * u, -0.8 * u, 0.74 * u); x.closePath();
  x.fillStyle = metal(0.6 * u, 0.79 * u); x.fill(); x.fillStyle = cyl(0.8 * u, 0.55); x.fill(); x.strokeStyle = 'rgba(70,40,10,0.8)'; x.lineWidth = 2; x.stroke(); x.restore();
  for (let i = 0; i <= 22; i++) { const v = i / 22 * 2 - 1, bx = v * 0.74 * u, by = 0.69 * u + 0.03 * u * (1 - v * v); const gr = x.createRadialGradient(bx - 2, by - 2, 0.5, bx, by, 6); gr.addColorStop(0, '#fffbe6'); gr.addColorStop(0.5, '#e2b050'); gr.addColorStop(1, '#6a4012'); x.fillStyle = gr; x.beginPath(); x.arc(bx, by, 5.5, 0, 7); x.fill(); }   // 一圈金色珠飾
  // 金色中線＋台座
  x.fillStyle = metal(1.2 * u, 1.26 * u, true); x.beginPath(); x.roundRect(-0.83 * u, 1.2 * u, 1.66 * u, 0.06 * u, 4); x.fill(); x.fillStyle = cyl(0.83 * u, 0.5); x.fill();
  const pl = x.createLinearGradient(0, 1.26 * u, 0, XG10_BASE * u); pl.addColorStop(0, '#6e3a20'); pl.addColorStop(0.4, '#4a2414'); pl.addColorStop(1, '#2a120a'); x.fillStyle = pl; x.beginPath(); x.roundRect(-0.9 * u, 1.26 * u, 1.8 * u, (XG10_BASE - 1.26) * u, [2, 2, 10, 10]); x.fill(); x.fillStyle = cyl(0.9 * u, 0.6); x.fill();
  x.fillStyle = 'rgba(255,210,160,0.35)'; x.fillRect(-0.88 * u, 1.265 * u, 1.76 * u, 2);
  // 金色名牌（字每格另外刻上去）
  const P2 = XG10_PLATE, pw = P2.w * u, ph = P2.h * u, py = P2.y * u;
  x.save(); x.shadowColor = 'rgba(0,0,0,0.5)'; x.shadowBlur = 10; x.shadowOffsetY = 4; x.fillStyle = metal(py - ph / 2, py + ph / 2); x.beginPath(); x.roundRect(-pw / 2, py - ph / 2, pw, ph, 12); x.fill(); x.restore();
  x.fillStyle = cyl(pw / 2, 0.35); x.beginPath(); x.roundRect(-pw / 2, py - ph / 2, pw, ph, 12); x.fill();
  x.strokeStyle = '#5a3610'; x.lineWidth = 2; x.stroke();
  const inner = x.createLinearGradient(0, py - ph / 2, 0, py + ph / 2); inner.addColorStop(0, '#c99a44'); inner.addColorStop(0.5, '#e8c06a'); inner.addColorStop(1, '#f7dc94'); x.fillStyle = inner; x.beginPath(); x.roundRect(-pw / 2 + 12, py - ph / 2 + 10, pw - 24, ph - 20, 7); x.fill();
  x.strokeStyle = 'rgba(90,54,16,0.7)'; x.lineWidth = 1.5; x.stroke(); x.strokeStyle = 'rgba(255,248,220,0.6)'; x.beginPath(); x.moveTo(-pw / 2 + 18, py + ph / 2 - 9); x.lineTo(pw / 2 - 18, py + ph / 2 - 9); x.stroke();
  for (const [sx2, sy2] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const px = sx2 * (pw / 2 - 6.5), qy = py + sy2 * (ph / 2 - 6.5); x.fillStyle = '#6a4012'; x.beginPath(); x.arc(px, qy, 3.2, 0, 7); x.fill(); x.fillStyle = '#fff2c0'; x.beginPath(); x.arc(px - 0.8, qy - 0.8, 1.2, 0, 7); x.fill(); }
  // 台座上的雪
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) { const bx = s * (0.86 * u - i * 13), by = 1.26 * u - 3 + i * 0.6, br = 15 - i * 2; const gr = x.createRadialGradient(bx - 3, by - 5, 1, bx, by, br); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.7, '#e2eaff'); gr.addColorStop(1, 'rgba(170,185,230,0.9)'); x.fillStyle = gr; x.beginPath(); x.ellipse(bx, by, br * 1.4, br * 0.7, 0, Math.PI, 0); x.fill(); }
  c.ox = c.width / 2; c.oy = pad - top; return (xg10_baseC = c);
}

// ---------- 快取：光芒、裂紋、雪花 ----------
let xg10_raysC = null, xg10_crackC = null; const xg10_flakeC = [];
function xg10_rays() {
  if (xg10_raysC) return xg10_raysC; const S = 1600, c = mk(S, S), x = c.getContext('2d'); x.translate(S / 2, S / 2); x.filter = 'blur(6px)';
  for (let i = 0; i < 28; i++) { const a = i / 28 * Math.PI * 2 + R(i, 811) * 0.08, w = 0.03 + R(i, 812) * 0.05, L = 560 + R(i, 813) * 220, gr = x.createRadialGradient(0, 0, 0, 0, 0, L);
    gr.addColorStop(0, 'rgba(235,248,255,0.9)'); gr.addColorStop(0.35, 'rgba(180,225,255,0.4)'); gr.addColorStop(1, 'rgba(160,210,255,0)'); x.fillStyle = gr;
    x.beginPath(); x.moveTo(0, 0); x.lineTo(Math.cos(a - w) * L, Math.sin(a - w) * L); x.lineTo(Math.cos(a + w) * L, Math.sin(a + w) * L); x.closePath(); x.fill(); }
  return (xg10_raysC = c);
}
function xg10_crack() {   // 結晶裂紋：從玻璃邊緣往外的直線裂紋＋一圈一圈的連線（像玻璃碎裂）＋六角形的小分支
  if (xg10_crackC) return xg10_crackC; const S = 1600, c = mk(S, S), x = c.getContext('2d'); x.translate(S / 2, S / 2); x.lineCap = 'round'; x.lineJoin = 'miter';
  const segs = [], N = 13, rays = [];
  for (let i = 0; i < N; i++) {
    let a = i / N * Math.PI * 2 + (R(i, 821) - 0.5) * 0.3, rr = 330; const L = 520 + R(i, 822) * 260, pts = [[Math.cos(a) * rr, Math.sin(a) * rr, rr]];
    while (rr < L) { rr += 70 + R(i * 9 + pts.length, 823) * 90; a += (R(i * 9 + pts.length, 824) - 0.5) * 0.16; pts.push([Math.cos(a) * rr, Math.sin(a) * rr, rr]); }
    for (let k = 1; k < pts.length; k++) segs.push([pts[k - 1][0], pts[k - 1][1], pts[k][0], pts[k][1], 4.5 - k * 0.6]);
    rays.push(pts);
    for (let k = 1; k < pts.length - 1; k++) for (const sd of [-1, 1]) { if (R(i * 31 + k, 825 + sd) < 0.45) continue; const ang = Math.atan2(pts[k][1], pts[k][0]) + sd * Math.PI / 3, l = 22 + R(i + k, 827) * 36; segs.push([pts[k][0], pts[k][1], pts[k][0] + Math.cos(ang) * l, pts[k][1] + Math.sin(ang) * l, 2]); }
  }
  for (const ring of [400, 500, 620]) for (let i = 0; i < N; i++) {
    if (R(i, ring) < 0.35) continue; const A = rays[i], B = rays[(i + 1) % N], pa = A.find((q) => q[2] >= ring), pb = B.find((q) => q[2] >= ring); if (!pa || !pb) continue;
    const mx = (pa[0] + pb[0]) / 2 * 0.94, my = (pa[1] + pb[1]) / 2 * 0.94; segs.push([pa[0], pa[1], mx, my, 2.4]); segs.push([mx, my, pb[0], pb[1], 2.4]);
  }
  x.shadowColor = 'rgba(140,210,255,1)'; x.shadowBlur = 16; x.strokeStyle = 'rgba(170,225,255,0.75)';
  for (const [a, b, cc, d, w] of segs) { x.lineWidth = w * 2.4; x.beginPath(); x.moveTo(a, b); x.lineTo(cc, d); x.stroke(); }
  x.shadowBlur = 0; x.strokeStyle = '#ffffff'; for (const [a, b, cc, d, w] of segs) { x.lineWidth = Math.max(1.2, w * 0.7); x.beginPath(); x.moveTo(a, b); x.lineTo(cc, d); x.stroke(); }
  return (xg10_crackC = c);
}
function xg10_flake(v) {   // 雪花結晶（三種樣子；第 3 種是模糊的大雪花）
  if (xg10_flakeC[v]) return xg10_flakeC[v]; const S = 160, c = mk(S, S), x = c.getContext('2d'); x.translate(S / 2, S / 2); x.lineCap = 'round';
  if (v === 3) x.filter = 'blur(5px)';
  const arms = (lw, col) => { x.strokeStyle = col; x.lineWidth = lw;
    for (let i = 0; i < 6; i++) { x.save(); x.rotate(i * Math.PI / 3); x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -62);
      const br = v === 1 ? [[0.3, 20], [0.55, 16], [0.78, 10]] : v === 2 ? [[0.42, 26], [0.7, 12]] : [[0.35, 18], [0.62, 14], [0.84, 7]];
      for (const [p, l] of br) { x.moveTo(0, -62 * p); x.lineTo(-l * 0.8, -62 * p - l); x.moveTo(0, -62 * p); x.lineTo(l * 0.8, -62 * p - l); }
      x.stroke(); x.restore(); } };
  x.shadowColor = 'rgba(150,215,255,0.95)'; x.shadowBlur = 12; arms(9, 'rgba(190,230,255,0.9)'); x.shadowBlur = 0; arms(4, '#ffffff');
  x.fillStyle = '#ffffff'; x.beginPath(); for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; x.lineTo(Math.cos(a) * 11, Math.sin(a) * 11); } x.fill();
  return (xg10_flakeC[v] = c);
}

// ---------- 快取：節日卡片（留言） ----------
function xg10_card() {
  if (xg10_cardC) return xg10_cardC; const C = XG10_CARD, pad = 70, c = mk(C.w + pad * 2, C.h + pad * 2), x = c.getContext('2d'); x.translate(c.width / 2, c.height / 2);
  const w = C.w, h = C.h, rr = 22;
  x.save(); x.shadowColor = 'rgba(8,10,40,0.55)'; x.shadowBlur = 40; x.shadowOffsetY = 16; x.fillStyle = '#fff7ea'; x.beginPath(); x.roundRect(-w / 2, -h / 2, w, h, rr); x.fill(); x.restore();
  const pg = x.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2); pg.addColorStop(0, '#fffdf6'); pg.addColorStop(0.6, '#fbf1e0'); pg.addColorStop(1, '#f1e2c8'); x.fillStyle = pg; x.beginPath(); x.roundRect(-w / 2, -h / 2, w, h, rr); x.fill();
  x.save(); x.clip();
  for (let i = 0; i < 500; i++) { x.fillStyle = `rgba(160,120,80,${0.03 + R(i, 831) * 0.05})`; x.fillRect((R(i, 832) - 0.5) * w, (R(i, 833) - 0.5) * h, 1.5, 1.5); }   // 紙的小點
  x.save(); x.translate(w / 2 - 44, -h / 2 + 44); x.rotate(Math.PI / 4);   // 右上角斜綁的緞帶
  const rb = x.createLinearGradient(0, -26, 0, 26); rb.addColorStop(0, '#e86a7a'); rb.addColorStop(0.45, '#c8354e'); rb.addColorStop(1, '#8a1e36'); x.fillStyle = rb; x.fillRect(-200, -19, 400, 38);
  x.fillStyle = '#f2cf7a'; x.fillRect(-200, -21, 400, 3); x.fillRect(-200, 18, 400, 3); x.fillStyle = 'rgba(255,255,255,0.25)'; x.fillRect(-200, -14, 400, 5); x.restore();
  x.restore();
  const gold = x.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2); gold.addColorStop(0, '#f6dc8e'); gold.addColorStop(0.35, '#c9933a'); gold.addColorStop(0.65, '#f3d27a'); gold.addColorStop(1, '#a8752a');
  x.strokeStyle = gold; x.lineWidth = 4; x.beginPath(); x.roundRect(-w / 2 + 16, -h / 2 + 16, w - 32, h - 32, rr - 8); x.stroke();
  x.lineWidth = 1.5; x.beginPath(); x.roundRect(-w / 2 + 25, -h / 2 + 25, w - 50, h - 50, rr - 12); x.stroke();
  for (const [sx, sy] of [[-1, 1], [1, 1]]) star4(x, sx * (w / 2 - 25), sy * (h / 2 - 25), 14, '#d9a64a');
  const cf = XG10_IMG.cflake; if (cf) { const fh = 150, fw = cf.width * fh / cf.height; x.save(); x.translate(-w / 2 + 34, -h / 2 + 28); x.rotate(-0.22); x.shadowColor = 'rgba(40,20,10,0.35)'; x.shadowBlur = 10; x.shadowOffsetY = 4; x.drawImage(cf, -fw / 2, -fh / 2, fw, fh); x.restore(); }
  return (xg10_cardC = c);
}

// ---------- 快取：角色（描邊）＋節日頭飾、金額 ----------
let xg10_por = null, xg10_porSrc = null, xg10_hatC = null; const xg10_amtC = new Map();
function xg10_portrait() {
  if (!GIRL) return null; if (xg10_por && xg10_porSrc === GIRL) return xg10_por; xg10_porSrc = GIRL;
  const h = XG10_GIRL.h, w = Math.ceil(GIRL.width * h / GIRL.height), pad = 16, c = mk(w + pad * 2, h + pad * 2), x = c.getContext('2d');
  outlineV2(x, GIRL_SIL || GIRL, c.width / 2, c.height / 2, h, 0, '#8fd8ff', 9); outlineV2(x, GIRL_SIL || GIRL, c.width / 2, c.height / 2, h, 0, '#ffffff', 4, 10); drawImg(x, GIRL, c.width / 2, c.height / 2, h, 0);
  c.k = c.height / h; return (xg10_por = c);
}
function xg10_hat() {   // 節日頭飾：紅色布面（往右垂）、白色毛邊、毛球
  if (xg10_hatC) return xg10_hatC; const c = mk(340, 300), x = c.getContext('2d'); x.translate(150, 215);   // 原點＝毛邊中心
  const cone = new Path2D(); cone.moveTo(-104, 4); cone.bezierCurveTo(-98, -96, -30, -176, 64, -166); cone.bezierCurveTo(112, -160, 140, -122, 142, -74); cone.bezierCurveTo(118, -110, 84, -112, 70, -84); cone.bezierCurveTo(84, -50, 98, -18, 104, 4); cone.closePath();
  const rg = x.createRadialGradient(-30, -110, 10, 0, -60, 190); rg.addColorStop(0, '#ff7c86'); rg.addColorStop(0.45, '#d9304a'); rg.addColorStop(1, '#7a1028'); x.fillStyle = rg; x.fill(cone);
  x.save(); x.clip(cone); x.filter = 'blur(8px)'; x.strokeStyle = 'rgba(90,0,20,0.55)'; x.lineWidth = 16; x.beginPath(); x.moveTo(-10, 0); x.bezierCurveTo(0, -60, 40, -110, 100, -120); x.stroke();
  x.strokeStyle = 'rgba(255,200,200,0.5)'; x.lineWidth = 10; x.beginPath(); x.moveTo(-88, -10); x.bezierCurveTo(-80, -90, -30, -150, 50, -156); x.stroke(); x.restore();
  const fluff = (fx, fy, fr) => { const gr = x.createRadialGradient(fx - fr * 0.3, fy - fr * 0.4, 1, fx, fy, fr); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.6, '#eef2fb'); gr.addColorStop(1, '#b4c0da'); x.fillStyle = gr; x.beginPath(); x.arc(fx, fy, fr, 0, 7); x.fill(); };
  x.save(); x.shadowColor = 'rgba(40,20,60,0.35)'; x.shadowBlur = 10; x.shadowOffsetY = 5; x.fillStyle = '#e8edf8'; x.beginPath(); x.roundRect(-122, -18, 244, 46, 23); x.fill(); x.restore();
  for (let i = 0; i < 30; i++) { const v = R(i, 931), fx = -110 + v * 220, fy = 6 + Math.sin(v * Math.PI) * -4 + (R(i, 932) - 0.5) * 18; fluff(fx, fy, 13 + R(i, 933) * 11); }
  for (let i = 0; i < 14; i++) { const v = i / 13, fx = -106 + v * 212, fy = 0 + (R(i, 934) - 0.5) * 10; fluff(fx, fy, 15 + R(i, 935) * 6); }
  x.save(); x.shadowColor = 'rgba(40,20,60,0.35)'; x.shadowBlur = 8; x.shadowOffsetY = 4; fluff(140, -72, 30); x.restore();
  for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28; fluff(140 + Math.cos(a) * 14, -72 + Math.sin(a) * 14, 15); } fluff(136, -78, 16);
  c.ox = 150; c.oy = 215; return (xg10_hatC = c);
}
function xg10_amt(txt) {
  let c = xg10_amtC.get(txt); if (c) return c;
  const px = XG10_AMT.px, m = mk(8, 8).getContext('2d'), font = `${px}px 'Dela Gothic One', 'Noto Sans TC'`; m.font = font;
  const tw = Math.ceil(m.measureText(txt).width), pad = 60; c = mk(tw + pad * 2, Math.ceil(px * 1.5) + pad * 2); const x = c.getContext('2d');
  x.translate(c.width / 2, c.height / 2); x.font = font; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
  x.save(); x.shadowColor = 'rgba(150,215,255,0.95)'; x.shadowBlur = 40; x.strokeStyle = '#121a4a'; x.lineWidth = 30; x.strokeText(txt, 0, 4); x.restore();
  for (let i = 8; i >= 1; i--) { x.strokeStyle = i % 2 ? '#1c2a6a' : '#142058'; x.lineWidth = 24; x.strokeText(txt, i * 0.9, i * 1.6); }
  x.strokeStyle = '#ffffff'; x.lineWidth = 11; x.strokeText(txt, 0, 0);
  const gg = x.createLinearGradient(0, -px * 0.5, 0, px * 0.5); gg.addColorStop(0, '#fffbe6'); gg.addColorStop(0.42, '#ffe08a'); gg.addColorStop(0.55, '#f2b632'); gg.addColorStop(1, '#ffcf5a'); x.fillStyle = gg; x.fillText(txt, 0, 0);
  x.save(); x.beginPath(); x.rect(-c.width, -px * 0.62, c.width * 2, px * 0.5); x.clip(); x.globalAlpha = 0.4; x.fillStyle = '#fff'; x.fillText(txt, 0, 0); x.restore();
  c.tw = tw; c.th = px; if (xg10_amtC.size > 12) xg10_amtC.clear(); xg10_amtC.set(txt, c); return c;
}

// ---------- 每格畫的部分 ----------
function xg10_snowBg(ctx, t, a, n0, n1) {   // 背景的雪（遠的小、近的大而模糊）
  if (a <= 0) return; ctx.save(); const dot = glowDot();
  for (let i = n0; i < n1; i++) {
    const d = R(i, 841), sp = 30 + d * 90, life = (H + 160) / sp, q = (t + R(i, 842) * life) % life, y = -80 + q * sp, x = (R(i, 843) * (W + 200) - 100 + Math.sin(t * (0.5 + d) + i) * (14 + d * 30) + t * 12) % (W + 100), s = 3 + d * d * 16;
    ctx.globalAlpha = a * (0.35 + 0.55 * (1 - d * 0.5)); ctx.drawImage(dot, x - s, y - s, s * 2, s * 2);
  }
  ctx.restore();
}
function xg10_innerSnow(ctx, t, r) {   // 球裡的雪（在球的座標裡，已經裁成圓）
  const p = xg10_storm(t), E = xg10_E(t), a = sstep(clamp(p * 1.15)), vort = clamp(p - 1), dot = glowDot(), k = r / XG10_CR, n = 130 + Math.round(190 * a);
  for (let i = 0; i < n; i++) {
    const d = R(i, 851), v = 0.03 + d * 0.05, bx = (R(i, 852) * 2 - 1) * 0.88 + Math.sin(t * 0.7 + i) * 0.02, by = -0.95 + ((R(i, 853) * 1.55 + t * v) % 1.55);
    const ang = R(i, 854) * 6.283 + E * (1.5 + R(i, 855) * 2.3), rad = (0.18 + R(i, 856) * 0.68) * (1 - vort * 0.45), sx = Math.cos(ang) * rad, sy = Math.sin(ang) * rad * 0.85 - 0.08 + Math.sin(E * 2 + i) * 0.05 * a;
    const x = mixv(bx, sx, a), y = mixv(by, sy, a); if (x * x + y * y > 0.88) continue;
    let al = (i >= 130 ? a : 1) * (0.55 + d * 0.45); if (a < 0.5) al *= clamp((0.6 - by) / 0.25) * clamp((by + 0.95) / 0.12);
    if (al <= 0.02) continue; const s = (2.4 + d * 5 + (i % 9 === 0 ? 5 * a : 0)) * k * (1 + vort * 0.4 + a * 0.7);
    ctx.globalAlpha = al; ctx.drawImage(dot, x * r - s, y * r - s, s * 2, s * 2);
    if (a > 0.3 && i % 2 === 0) { const a2 = ang - 0.16, x2 = mixv(bx, Math.cos(a2) * rad, a), y2 = mixv(by, Math.sin(a2) * rad * 0.85 - 0.08 + Math.sin(E * 2 + i) * 0.05 * a, a), s2 = s * 0.8; ctx.globalAlpha = al * 0.45 * a; ctx.drawImage(dot, x2 * r - s2, y2 * r - s2, s2 * 2, s2 * 2); }   // 拖一點尾巴＝轉得很快
  }
  ctx.globalAlpha = 1;
}
function xg10_drawGlobe(ctx, t, o) {   // 畫整顆球（含底座）。o: x, gy, r, dy, sx, sy, rot, glow 發光、lit 高光流動、nk 名字刻好的程度
  const r = o.r, cs = r / XG10_CR, cy = -XG10_BASE * r;
  ctx.save(); ctx.translate(o.x, o.gy + o.dy); ctx.rotate(o.rot); ctx.scale(o.sx, o.sy);
  // 玻璃與裡面的小世界
  ctx.save(); ctx.translate(0, cy);
  ctx.save(); ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.clip();
  const sc = xg10_innerScene(), m = 1.05; ctx.drawImage(sc, -r * m, -r * m * 0.98, r * 2 * m, r * 2 * m);   // 中間被水放大一點
  ctx.save(); ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.arc(0, 0, r * 0.84, 0, 7, true); ctx.clip();   // 邊緣一圈：透過水看到被壓小的影像
  ctx.globalAlpha = 0.9; ctx.drawImage(sc, -r * 0.94, -r * 0.9, r * 1.88, r * 1.88); ctx.restore();
  const lights = 0.65 + 0.35 * Math.sin(t * 2.3);   // 樹上的燈一閃一閃
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.scale(cs * m, cs * m);
  XG10_LIGHTS.forEach(([lx, ly], i) => { const tw = 0.45 + 0.55 * Math.abs(Math.sin(t * (1.6 + R(i, 861) * 2.2) + i)); ctx.globalAlpha = tw * lights; ctx.drawImage(tintDot(['#ffd98a', '#ff9aa8', '#fff4d0', '#a8e4ff'][i % 4]), lx - 13, ly - 13 + 4, 26, 26); });
  ctx.restore();
  xg10_innerSnow(ctx, t, r);
  const sa = sstep(clamp(xg10_storm(t) - 0.15)); if (sa > 0.02) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.22 * sa; ctx.rotate(xg10_E(t) * 0.8); ctx.drawImage(glowDot(), -r * 0.9, -r * 0.75, r * 1.8, r * 1.5); ctx.restore(); }   // 大風雪時球裡一片白
  if (o.glow > 0) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; const gr = ctx.createRadialGradient(0, r * 0.1, 0, 0, 0, r); gr.addColorStop(0, `rgba(235,250,255,${0.9 * o.glow})`); gr.addColorStop(0.5, `rgba(170,225,255,${0.45 * o.glow})`); gr.addColorStop(1, `rgba(140,200,255,${0.25 * o.glow})`); ctx.fillStyle = gr; ctx.fillRect(-r, -r, r * 2, r * 2); ctx.restore(); }
  if (o.lit > 0) {   // 流動的高光
    const ph = (t * 0.28) % 1, bx = -1.6 * r + ph * 3.2 * r, bd = xg10_band(); ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.22 * o.lit; ctx.rotate(0.55); ctx.drawImage(bd, bx - 120 * cs * 1.4, -450 * cs * 1.2, 240 * cs * 1.4, 900 * cs * 1.2); ctx.restore();
  }
  const cg = ctx.createLinearGradient(0, r * 0.2, 0, r); cg.addColorStop(0, 'rgba(40,70,140,0)'); cg.addColorStop(1, 'rgba(40,70,140,0.35)'); ctx.fillStyle = cg; ctx.fillRect(-r, 0, r * 2, r);   // 水的藍色
  ctx.restore();
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; const cu = xg10_caustic(); ctx.globalAlpha = 0.55 + 0.25 * Math.sin(t * 3.1) + (o.glow || 0) * 0.4; ctx.drawImage(cu, -r * 0.62, r * 0.47, r * 1.24, r * 0.33);
  ctx.globalAlpha = 0.3 + 0.2 * Math.sin(t * 2.3 + 1); ctx.save(); ctx.scale(-1, 1); ctx.drawImage(cu, -r * 0.55, r * 0.5, r * 1.1, r * 0.29); ctx.restore(); ctx.restore();
  const gl = xg10_glass(), gp = 30 * cs; ctx.drawImage(gl, -r - gp, -r - gp, r * 2 + gp * 2, r * 2 + gp * 2);
  if (o.glow > 0) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = clamp(o.glow); ctx.drawImage(gl, -r - gp, -r - gp, r * 2 + gp * 2, r * 2 + gp * 2); ctx.restore(); }
  ctx.restore();
  // 底座
  const bs = xg10_base(); ctx.drawImage(bs, -bs.ox * cs, cy - bs.oy * cs, bs.width * cs, bs.height * cs);
  // 名牌上的字
  const nk = o.nk ?? 1;
  if (nk > 0) {
    const s = r / XG10_A.r, Pl = XG10_PLATE, pw = Pl.w * XG10_A.r - 44, ph = Pl.h * XG10_A.r - 26;
    ctx.save(); ctx.translate(0, cy + Pl.y * r); ctx.scale(s, s);
    const fam = nwFont(10).replace(/^900 10px /, '');
    if (nk < 1) { ctx.beginPath(); ctx.rect(-pw / 2 - 10, -ph, (pw + 20) * nk, ph * 2); ctx.clip(); }
    ctx.font = `900 52px ${fam}`; const nw1 = ctx.measureText(P.name).width, npx = Math.min(52, Math.floor(52 * pw / Math.max(1, nw1)));
    if (npx >= 28) {   // 一行放得下就用一行
      ctx.font = `900 ${npx}px ${fam}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(255,250,225,0.75)'; ctx.fillText(P.name, 0, 4); ctx.fillStyle = '#4a2a0c'; ctx.fillText(P.name, 0, 2);
    } else {
      drawMsg(ctx, P.name, 0, 2, pw, ph, { max: 52, min: 20, fam, weight: 900, gap: 1.1, fill: 'rgba(255,250,225,0.75)', box: false });
      drawMsg(ctx, P.name, 0, 0, pw, ph, { max: 52, min: 20, fam, weight: 900, gap: 1.1, fill: '#4a2a0c', box: false });
    }
    if (nk >= 1) dbgBox(ctx, 'text', 'name', -pw / 2, -ph / 2, pw / 2, ph / 2);
    ctx.restore();
    if (nk < 1) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; const hx = (-pw / 2 + pw * nk) * s, hy = cy + Pl.y * r; ctx.drawImage(tintDot('#fff2c0'), hx - 40, hy - 40, 80, 80); star4(ctx, hx, hy, 34, '#ffffff', 0.9); ctx.restore(); }
    const sw = ((t - XG10_T.name1) / 2.6) % 1;   // 刻好之後偶爾閃一道光
    if (t > XG10_T.name1 && sw < 0.35) { const q = sw / 0.35, hx = (-0.5 + q) * Pl.w * r; ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = Math.sin(q * Math.PI) * 0.7; ctx.drawImage(tintDot('#fff0c0'), hx - 30, cy + Pl.y * r - 30, 60, 60); ctx.restore(); }
  }
  ctx.restore();
}
function xg10_shadow(ctx, x, gy, r, lift, a) {
  const k = clamp(1 - lift / 1500), w = r * 1.25 * (0.4 + 0.6 * k); ctx.save(); ctx.translate(x, gy - 4); ctx.scale(1, 0.13); ctx.globalAlpha = a * (0.25 + 0.75 * k);
  const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, w); gr.addColorStop(0, 'rgba(20,20,60,0.75)'); gr.addColorStop(0.6, 'rgba(30,30,80,0.35)'); gr.addColorStop(1, 'rgba(30,30,80,0)'); ctx.fillStyle = gr; ctx.fillRect(-w, -w, w * 2, w * 2); ctx.restore();
}
function xg10_puffs(ctx, t, x, gy, r) {   // 落地時噴起來的雪
  const dot = glowDot(); ctx.save();
  XG10_T.hits.forEach((h, j) => { const q = (t - h) / 0.75; if (q < 0 || q > 1) return; const amp = [1, 0.55, 0.3][j];
    ringBurst(ctx, x, gy - 6, t - h, { r0: r * 0.8, r1: 420 * amp, sq: 0.14, dur: 0.5, col: 'rgba(225,240,255,0.85)', w: 26 * amp, rot: 0 });
    for (let i = 0; i < 34; i++) { const s = i % 2 ? 1 : -1, d = (r * 0.75 + R(i + j * 50, 871) * r * 0.9 * amp) * eo(q), px = x + s * d, py = gy - 10 - Math.sin(Math.min(1, q * 1.3) * Math.PI) * (20 + R(i, 872) * 110) * amp - q * 10, sz = (16 + R(i, 873) * 40) * (0.6 + amp * 0.5);
      ctx.globalAlpha = (1 - q) * 0.8; ctx.drawImage(dot, px - sz, py - sz, sz * 2, sz * 2); } });
  ctx.restore();
}
function xg10_burst(ctx, t, cx, cy, front) {   // 6.40 衝出球外的雪花：先往外噴，之後一直往下飄（到底再回到上面）
  const q = t - XG10_T.boom; if (q < 0) return;
  for (let i = 0; i < 64; i++) {
    const big = i % 5 === 0; if (front !== (i % 7 === 3)) continue;
    const a = R(i, 881) * Math.PI * 2, D = 300 + R(i, 882) * 1200, out = D * (1 - Math.exp(-q * 3.2)), sp = 45 + R(i, 883) * 70;
    let x = cx + Math.cos(a) * out * 1.25 + Math.sin(q * 0.9 + i) * 30 * Math.min(1, q), y = cy + Math.sin(a) * out * 0.85 + Math.max(0, q - 0.4) * sp;
    if (y > H + 120) y = ((y - H - 120) % (H + 240)) - 120;
    const s = (big ? 120 + R(i, 884) * 80 : 30 + R(i, 885) * 64) * (0.4 + 0.6 * eo(Math.min(1, q * 3))), v = big ? 3 : i % 3;
    ctx.save(); ctx.globalAlpha = (big ? 0.55 : 0.92) * Math.min(1, q * 6); ctx.translate(x, y); ctx.rotate(R(i, 886) * 6 + q * (R(i, 887) - 0.5) * 2.4); ctx.drawImage(xg10_flake(v), -s / 2, -s / 2, s, s); ctx.restore();
  }
  if (q < 1.4) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; const dot = tintDot('#dff4ff');   // 細碎的光粒
    for (let i = 0; i < 110; i++) { const a = R(i, 891) * 6.283, v = 500 + R(i, 892) * 1500, d = v * (1 - Math.exp(-q * 2.6)) / 2.6, s = (6 + R(i, 893) * 14) * (1 - q / 1.4); ctx.globalAlpha = 1 - q / 1.4; ctx.drawImage(dot, cx + Math.cos(a) * d - s, cy + Math.sin(a) * d * 0.8 + q * q * 80 - s, s * 2, s * 2); }
    ctx.restore(); }
}
function xg10_girl(ctx, t, k, pk) {
  const por = xg10_portrait(); if (!por || k <= 0) return;
  const h = XG10_GIRL.h, e = eo5(k), x = XG10_GIRL.x, y = H + 70 - h / 2 + (1 - e) * 820 + Math.sin(t * 2.2) * 7 - pk * 10, rot = 0.02 + Math.sin(t * 1.7) * 0.012;
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); const hh = h * por.k, ww = por.width * hh / por.height; ctx.drawImage(por, -ww / 2, -hh / 2, ww, hh);
  const w0 = GIRL.width * h / GIRL.height, fx = -w0 / 2 + FACE.x * w0, fy = -h / 2 + FACE.y * h, fr = FACE.s * h * 0.5;
  if (GIRL === xg10_defGirl) { const hat = xg10_hat(), hs = FACE.s * h * 2.1 / 244; ctx.save(); ctx.translate(fx + fr * 0.05, fy - fr * 1.72); ctx.rotate(-0.16 + Math.sin(t * 2.2) * 0.015); ctx.scale(hs, hs); ctx.drawImage(hat, -hat.ox, -hat.oy); ctx.restore(); }
  dbgBox(ctx, 'face', 'girl', fx - fr, fy - fr * 0.85, fx + fr, fy + fr * 1.05);
  ctx.restore();
}
function xg10_cardDraw(ctx, t) {
  const T = XG10_T, k = lin(t, T.card0, T.card0 + 0.5); if (k <= 0) return; const C = XG10_CARD, cc = xg10_card(), e = k < 1 ? eback(k, 1.4) : 1;
  ctx.save(); ctx.translate(C.x + (1 - eo5(k)) * 900, C.y + Math.sin(t * 1.3) * 4); ctx.rotate(-0.025 + (1 - e) * 0.35 + Math.sin(t * 1.1) * 0.004); ctx.drawImage(cc, -cc.width / 2, -cc.height / 2);
  const n = msgLen(), ok = t >= T.type1 && k >= 1, tw = C.w - 150, th = C.h - 110;
  if (P.msg) drawMsg(ctx, P.msg, -4, 10, tw, th, { max: 50, min: 22, weight: 700, fam: "'LXGW WenKai TC', 'Gaegu', 'Noto Sans TC'", fill: '#4a2638', reveal: n * lin(t, T.type0, T.type1), box: ok });
  else { const a = lin(t, T.type0, T.type0 + 0.5); ctx.globalAlpha *= a; fitText(ctx, LX('thanks'), 0, 8, tw, cyFont(76), '#4a2638', null, 0, 'center'); if (ok && a >= 1) dbgBoxC(ctx, 'text', 'msg', 0, 8, tw, 90); }
  ctx.restore();
}
function xg10_amtDraw(ctx, t, pk) {
  const T = XG10_T, k = lin(t, T.amt0, T.amt1); if (k <= 0) return; const c = xg10_amt(P.amountText), A = XG10_AMT, fit = Math.min(1, A.w / c.tw);
  const s = fit * (k < 1 ? eback(k, 2.4) : 1) * (1 + pk * 0.05 + 0.015 * Math.sin(t * 3)), y = A.y + Math.sin(t * 1.8) * 5;
  ctx.save(); ctx.globalAlpha *= Math.min(1, k * 3); ctx.translate(A.x, y); ctx.scale(s, s); ctx.drawImage(c, -c.width / 2, -c.height / 2); ctx.restore();
  if (k >= 1) { dbgBoxC(ctx, 'text', 'amount', A.x, y, c.tw * fit, c.th * fit * 1.1);
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (let i = 0; i < 7; i++) { const ph = (t * 0.7 + R(i, 901)) % 1, sa = Math.sin(ph * Math.PI); star4(ctx, A.x + (R(i, 902) - 0.5) * c.tw * fit * 1.05, y + (R(i, 903) - 0.5) * c.th * fit * 0.9, 8 + sa * 22, i % 2 ? '#ffffff' : '#fff2b0', sa * 0.9); } ctx.restore(); }
  const q = t - T.amt1; if (q >= 0 && q < 0.5) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 1 - q / 0.5; ctx.drawImage(tintDot('#fff6d0'), A.x - 420, y - 130, 840, 260); ctx.restore(); ringBurst(ctx, A.x, y, q, { r0: 160, r1: 520, sq: 0.36, dur: 0.45, col: 'rgba(255,240,200,0.9)', rot: 0 }); }
}

function xg10_scene(ctx, t) {
  const T = XG10_T, B = T.boom, po = xg10_pose(t), ck = lin(t, T.charge, B), cke = ei(ck), after = t >= B, qa = t - B;
  const hits = [[T.hits[0], 1], [T.hits[1], 0.5], [T.hits[2], 0.3], [B, 1.5], [T.title, 0.5], [T.amt1, 0.35]]; const pk = decay(t, hits, 9);
  const gcx = po.x, gcy = po.cy, glow = after ? 0.22 + 0.9 * Math.exp(-qa * 2.2) + 0.08 * Math.sin(t * 2.4) : 0.9 * cke;
  ctx.save(); ctx.globalAlpha = eo(lin(t, 0, 0.3));
  const z = 1 + 0.012 * lin(t, 0, T.band) + 0.075 * (after ? Math.exp(-qa * 5) : cke) + pk * 0.012 + (after ? 0.01 * lin(t, B, T.dur) : 0);
  camV2(ctx, after || t > T.charge ? XG10_B.x : CX, after || t > T.charge ? XG10_B.gy - XG10_BASE * XG10_B.r : CY, z); shakeAt(ctx, t, pk * 18 + (t < B ? cke * 7 : 0));
  // 背景
  ctx.drawImage(xg10_bg(), -60, -40, W + 120, H + 80);
  ctx.save(); ctx.globalCompositeOperation = 'lighter';   // 慢慢飄的大光斑（合唱後變亮）
  const bk = 0.5 + 0.5 * lin(t, T.band, T.band + 0.6);
  for (let i = 0; i < 9; i++) { const bx = (R(i, 911) * W + t * (8 + R(i, 912) * 14)) % (W + 300) - 150, by = 140 + R(i, 913) * 560 + Math.sin(t * 0.6 + i) * 20, br = 60 + R(i, 914) * 110; ctx.globalAlpha = bk * (0.1 + 0.1 * Math.sin(t * 1.3 + i * 2)); ctx.drawImage(tintDot(['#ffd8a0', '#ffb0c4', '#b8dcff'][i % 3]), bx - br, by - br, br * 2, br * 2); }
  ctx.restore();
  xg10_snowBg(ctx, t, 1, 0, 70);
  if (ck > 0 && t < B + 0.2) { ctx.fillStyle = `rgba(4,6,24,${0.6 * eo(ck) * (after ? 1 - qa / 0.2 : 1)})`; ctx.fillRect(-100, -100, W + 200, H + 200); }
  // 球後面的光芒（蓄力時出現，高潮後留一層慢慢轉）
  const ra = t < B ? 0.25 * eo(ck) + 0.75 * cke : 0.3 + 0.7 * Math.exp(-qa * 1.6);
  if (ra > 0) { const rc = xg10_rays(), rs = (t < B ? 0.75 + 0.25 * cke : 1.15 + 0.2 * Math.exp(-qa * 2)) * po.r / 300; ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = ra; ctx.translate(gcx, gcy); ctx.rotate(t * 0.16); ctx.drawImage(rc, -800 * rs, -800 * rs, 1600 * rs, 1600 * rs); ctx.rotate(-t * 0.37); ctx.globalAlpha = ra * 0.5; ctx.drawImage(rc, -650 * rs, -650 * rs, 1300 * rs, 1300 * rs); ctx.restore(); }
  if (t < T.hits[0] + 0.5) {   // 開場：天上打下一道光，球順著光掉下來
    const la = lin(t, 0.02, 0.3) * (1 - lin(t, T.hits[0], T.hits[0] + 0.5)); ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = la * 0.55;
    const lg = ctx.createLinearGradient(po.x - 300, 0, po.x + 300, 0); lg.addColorStop(0, 'rgba(180,215,255,0)'); lg.addColorStop(0.5, 'rgba(210,232,255,0.55)'); lg.addColorStop(1, 'rgba(180,215,255,0)'); ctx.fillStyle = lg;
    ctx.beginPath(); ctx.moveTo(po.x - 150, -60); ctx.lineTo(po.x + 150, -60); ctx.lineTo(po.x + 330, po.gy); ctx.lineTo(po.x - 330, po.gy); ctx.fill();
    ctx.globalAlpha = la; ctx.translate(po.x, po.gy); ctx.scale(1, 0.16); ctx.drawImage(tintDot('#e6f2ff'), -420, -420, 840, 840); ctx.restore();
    if (t > T.fall && t < T.hits[0]) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; const dot = tintDot('#dff2ff');
      for (let i = 0; i < 26; i++) { const lag = R(i, 941) * 0.25, tt = Math.max(T.fall, t - lag), k = lin(tt, T.fall, T.hits[0]), yy = po.gy - 1180 * (1 - k * k) - XG10_BASE * po.r * R(i, 942) * 1.9, xx = po.x + (R(i, 943) - 0.5) * po.r * 1.7, s = 8 + R(i, 944) * 16; ctx.globalAlpha = 0.8 * (1 - lag / 0.25); ctx.drawImage(dot, xx - s, yy - s, s * 2, s * 2); }
      ctx.restore(); }
  }
  if (t >= T.fall) {
    xg10_shadow(ctx, po.x, po.gy, po.r, -po.dy, 1);
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.35 + glow * 0.4; ctx.translate(po.x, po.gy + 18); ctx.scale(1, 0.18); ctx.drawImage(tintDot('#cfeeff'), -po.r * 1.4, -po.r * 1.4, po.r * 2.8, po.r * 2.8); ctx.restore();   // 地上的光
    if (t < T.hits[0] + 0.05) { const v = lin(t, T.fall, T.hits[0]) * (1 - lin(t, T.hits[0], T.hits[0] + 0.05)); ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';   // 掉很快：球兩側和上方的速度線
      for (let i = 0; i < 18; i++) { const sx = po.x + (R(i, 951) * 2 - 1) * po.r * 1.15, len = 160 + R(i, 952) * 320, y0 = po.cy - po.r * (0.2 + R(i, 953) * 0.9) - ((t * 2600 + R(i, 954) * 900) % 900); ctx.globalAlpha = v * (0.25 + R(i, 955) * 0.35); ctx.strokeStyle = '#d8ecff'; ctx.lineWidth = 2 + R(i, 956) * 4; ctx.beginPath(); ctx.moveTo(sx, y0); ctx.lineTo(sx, y0 - len); ctx.stroke(); }
      ctx.restore(); }
    xg10_drawGlobe(ctx, t, { ...po, glow, lit: lin(t, T.band, T.band + 1), nk: lin(t, T.name0, T.name1) });
    xg10_puffs(ctx, t, po.x, po.gy, po.r);
  }
  // 蓄力：光被吸進球裡
  if (ck > 0 && t < B) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; const dot = tintDot('#d6f2ff');
    ctx.lineCap = 'round';
    for (let i = 0; i < 70; i++) { const q = ((t - T.charge) * (0.8 + R(i, 921) * 0.9) * (1 + ck) + R(i, 922)) % 1, a = R(i, 923) * 6.283, d = po.r * 1.02 + (600 + R(i, 924) * 700) * Math.pow(1 - q, 1.6), d2 = d + 40 + 160 * (1 - q), s = 7 + R(i, 925) * 12, al = Math.sin(q * Math.PI) * Math.min(1, ck * 2.5);
      const ca = Math.cos(a), sa = Math.sin(a) * 0.85; ctx.globalAlpha = al * 0.55; ctx.strokeStyle = '#bfe8ff'; ctx.lineWidth = s * 0.5; ctx.beginPath(); ctx.moveTo(gcx + ca * d, gcy + sa * d); ctx.lineTo(gcx + ca * d2, gcy + sa * d2); ctx.stroke();
      ctx.globalAlpha = al; ctx.drawImage(dot, gcx + ca * d - s, gcy + sa * d - s, s * 2, s * 2); }
    ctx.restore(); }
  // 高潮：衝擊波＋結晶裂紋
  if (after && qa < 0.95) {
    ringBurst(ctx, gcx, gcy, qa, { r0: po.r * 0.9, r1: 1300, sq: 0.8, dur: 0.6, col: 'rgba(210,240,255,0.95)', w: 50, rot: 0 }); ringBurst(ctx, gcx, gcy, qa - 0.12, { r0: po.r, r1: 1000, sq: 0.8, dur: 0.6, col: 'rgba(255,255,255,0.8)', w: 24, rot: 0 });
    const cr = xg10_crack(), cs2 = po.r / 345 * (0.94 + 0.1 * eo(lin(qa, 0, 0.3))); ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 1 - lin(qa, 0.18, 0.9); ctx.translate(gcx, gcy); ctx.rotate(0.3); ctx.beginPath(); ctx.arc(0, 0, mixv(po.r, 1100, eo(lin(qa, 0, 0.16))), 0, 7); ctx.clip(); ctx.drawImage(cr, -800 * cs2, -800 * cs2, 1600 * cs2, 1600 * cs2); ctx.restore();
  }
  xg10_burst(ctx, t, gcx, gcy, false);
  // 卡片、角色、金額、標題
  xg10_girl(ctx, t, lin(t, T.girl, T.girl + 0.45), pk);
  xg10_cardDraw(ctx, t);
  if (MASCOT && t >= T.amt1 - 0.2) mascotV2(ctx, t, lin(t, T.amt1 - 0.2, T.amt1 + 0.15), 1385, 975, 190, true);
  xg10_amtDraw(ctx, t, pk);
  if (t >= T.title) { ringBurst(ctx, XG10_TITLE.x, XG10_TITLE.y, t - T.title, { r1: 1100, sq: 0.4, col: 'rgba(220,240,255,0.9)' }); shardsV2(ctx, XG10_TITLE.x, XG10_TITLE.y, t - T.title, 24, ['#ffffff', '#d6f2ff', '#fff2b0']); }
  heroTitle(ctx, t, XG10_TITLE.x, XG10_TITLE.y, lin(t, T.title, T.title + 0.2), { maxW: XG10_TITLE.maxW, rot: -0.035, pk: pk * 0.6 + 0.04 * Math.sin(t * 2.6), depth: 14, s: 0.9 });
  xg10_burst(ctx, t, gcx, gcy, true);
  xg10_snowBg(ctx, t * 1.1 + 3, 0.8, 70, 84);
  ctx.restore();
  // 閃光
  if (t >= T.hits[0] && t < T.hits[0] + 0.1) flash(ctx, (1 - (t - T.hits[0]) / 0.1) * 0.18, '#eaf4ff');
  if (after && qa < 0.28) flash(ctx, Math.pow(1 - qa / 0.28, 2) * 0.8, '#eef8ff');
}
function xg10_d4(ctx, t) {
  const keep = exitV2.center, po = xg10_pose(Math.min(t, XG10_T.dur - 0.6)); exitV2.center = [po.x, po.cy];
  try { runV2(ctx, t, { T: 1e9, exit: 0.55, exitKind: 'iris', pre: xg10_scene }); } finally { exitV2.center = keep; }
}
VARS.d4[10] = { name: '雪花水晶球', fn: xg10_d4, dur: XG10_T.dur, hold: true, holdAudio: { cut: 8.385, beat: 0.435, loopAt: 7.83, unit: 12 } };   // holdAudio: see tools/alert-show/synthesize-xmas.py HOLD
// ======================= Donation d1-d3, theme 8: Christmas sleigh (2026-12-10) =======================
// Same world as d4:8 (60_d4_xmas_sleigh.js): moonlit night, full moon, the reindeer team silhouette with a moonlight rim, gold stardust,
// gift boxes, the cream card with the red name ribbon. That file is still being reworked, so every drawing helper used here is a copy
// under the xs8t_ prefix; nothing calls into it.
//   d1 parachute gift (5 s): a small gift box floats down to the lower left under a parachute, lands, the lid pops and a small card
//      springs out of the box (name ribbon, message, amount).
//   d2 moonlit sleigh (6.5 s): a moon rises on the right, a small sleigh silhouette crosses in front of it and glides down to the left;
//      the stardust it drops falls onto the bottom third and weaves a starry banner (name, message, amount).
//   d3 gift shower (8 s): night closes over the screen (the stream still shows through), the sleigh sweeps across from the lower left
//      past the moon raining gifts; the biggest gift lands and opens into the message card; the sleigh turns back and its stardust
//      gathers into the amount (4.3 climax), the title slams in, then it holds for reading (snow, stars, a tiny sleigh circling the moon).
// Audio: public/alert-show/sfx/d1_8.ogg, d2_8.ogg, d3_8.ogg from tools/alert-show/synthesize-xmas-tiers-8.py (Jingle Bells), cued to the
// times below. Perf: moon, sky, land, every gallop frame of the team, the card and the banner are cached; per frame we only blit.
const XS8T_1 = { dur: 5, chute: 0.12, land: 1.1, pop: 1.3, type0: 1.7, type1: 2.85, amt: 3.1, out: 4.45 };
const XS8T_2 = { dur: 6.5, pass: 0.6, done: 1.85, type0: 2.05, type1: 3.1, amt: 3.24, back: 4.85, hey: 5.55, out: 6.0 };
const XS8T_3 = { dur: 8, sweep0: 0.2, moon: 1.5, sweep1: 2.15, card: 1.78, type0: 2.1, type1: 3.55, back: 3.45, boom: 4.3, title: 4.5, orbit: 4.9 };
const XS8T_IMG = {}, XS8T_C = {};
function xs8t_cv(key, w, h, paint) { let c = XS8T_C[key]; if (!c) { c = mk(Math.ceil(w), Math.ceil(h)); paint(c.getContext('2d'), c); XS8T_C[key] = c; } return c; }
function xs8t_drop(re) { for (const k of Object.keys(XS8T_C)) if (re.test(k)) delete XS8T_C[k]; }
load('../assets/xmas8_gift.png').then((im) => { XS8T_IMG.gift = im; xs8t_drop(/^gift/); });
load('../assets/xmas8_tree.png').then((im) => { XS8T_IMG.tree = im; xs8t_drop(/^(tree|land)/); });
load('../assets/xmas8_ornament.png').then((im) => { XS8T_IMG.orn = im; xs8t_drop(/^card/); });
load('../assets/xmas8_celebration.png').then((im) => { XS8T_IMG.cele = im; });

// ---------- titles in five languages and palettes for theme 8 (50_donation_core.js stays untouched) ----------
const XS8T_TITLE = {
  'zh-TW': ['驚喜送到!', '滿天星光!', '禮物雨!!'],
  'zh-CN': ['心意送到!', '雪夜星光!', '宝物雨!!'],
  ja: ['贈り物到着!', '星降る夜!', '空から贈り物!!'],
  ko: ['선물 도착!', '메리 크리스마스!', '선물 가득!!'],
  en: ['SPECIAL DELIVERY!', 'MOONLIT SLEIGH!', 'GIFT SHOWER!!'],
};
for (const [l, list] of Object.entries(XS8T_TITLE)) {
  for (const book of [DON_L10N[l], L10N[l]]) {   // 50 merges with Object.assign so donTitle is shared; set both to be safe
    if (!book) continue; if (!book.donTitle) book.donTitle = {};
    ['d1', 'd2', 'd3'].forEach((id, k) => { if (!book.donTitle[id]) book.donTitle[id] = []; book.donTitle[id][8] = list[k]; });
  }
}
DON_PAL.d1[8] = 'red'; DON_PAL.d2[8] = 'red'; DON_PAL.d3[8] = 'red';

// ---------- helpers ----------
function xs8t_font(px) { const l = curLang(); return `900 ${px}px ${l === 'zh-CN' ? "'Noto Sans SC'" : l === 'ja' ? "'Noto Sans JP'" : l === 'ko' ? "'Noto Sans KR'" : "'Noto Sans TC'"}`; }
function xs8t_fit(ctx, full, x, y, maxW, font, fill, align = 'center', box = null) {   // measure the full text, shrink to fit, draw
  ctx.save(); ctx.font = font; const fw = ctx.measureText(full).width, s = Math.min(1, maxW / Math.max(1, fw)), px = parseFloat(font.match(/(\d+)px/)[1]);
  ctx.translate(x, y); ctx.scale(s, s); ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillStyle = fill; ctx.fillText(full, 0, px * 0.04);
  if (box) { const x0 = align === 'left' ? 0 : align === 'right' ? -fw : -fw / 2; dbgBox(ctx, 'text', box, x0, -px * 0.55, x0 + fw, px * 0.55); }
  ctx.restore(); return fw * s;
}
const XS8T_GOLD = ['#fffdf0', '#ffe589', '#ffb52e', '#e27a12'];
function xs8t_gold(ctx) { const g = ctx.createLinearGradient(0, -72, 0, 72); g.addColorStop(0, XS8T_GOLD[0]); g.addColorStop(0.42, XS8T_GOLD[1]); g.addColorStop(0.72, XS8T_GOLD[2]); g.addColorStop(1, XS8T_GOLD[3]); return g; }
function xs8t_glow(ctx, col, x, y, w, h, a) { if (a <= 0) return; ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha *= a; ctx.drawImage(tintDot(col), x - w / 2, y - h / 2, w, h); ctx.restore(); }

// ---------- moon (same as d4: warm white disc, faint maria, glow and halo ring) ----------
function xs8t_moon(r) {
  const S = Math.ceil(r * 9.4), c0 = S / 2;
  return xs8t_cv('moon' + r, S, S, (x) => {
    let gr = x.createRadialGradient(c0, c0, r * 0.8, c0, c0, c0);
    gr.addColorStop(0, 'rgba(255,240,214,0.5)'); gr.addColorStop(0.1, 'rgba(255,228,200,0.26)'); gr.addColorStop(0.3, 'rgba(176,170,255,0.11)'); gr.addColorStop(0.62, 'rgba(110,110,220,0.04)'); gr.addColorStop(1, 'rgba(90,90,200,0)');
    x.fillStyle = gr; x.fillRect(0, 0, S, S);
    gr = x.createRadialGradient(c0, c0, r * 2.35, c0, c0, r * 3.05);
    gr.addColorStop(0, 'rgba(210,220,255,0)'); gr.addColorStop(0.5, 'rgba(225,232,255,0.075)'); gr.addColorStop(1, 'rgba(210,220,255,0)');
    x.fillStyle = gr; x.beginPath(); x.arc(c0, c0, r * 3.05, 0, 7); x.fill();
    x.save(); x.shadowColor = 'rgba(255,246,222,0.95)'; x.shadowBlur = r * 0.47;
    gr = x.createRadialGradient(c0 - r * 0.3, c0 - r * 0.35, r * 0.1, c0, c0, r);
    gr.addColorStop(0, '#fffef9'); gr.addColorStop(0.55, '#fff6e2'); gr.addColorStop(0.88, '#f5e6c8'); gr.addColorStop(1, '#ecd8b2');
    x.fillStyle = gr; x.beginPath(); x.arc(c0, c0, r, 0, 7); x.fill(); x.restore();
    x.save(); x.beginPath(); x.arc(c0, c0, r, 0, 7); x.clip(); x.filter = `blur(${Math.max(3, r * 0.047)}px)`;
    for (const [dx, dy, rx, ry, a] of [[-0.35, -0.2, 0.34, 0.24, 0.2], [0.12, -0.4, 0.26, 0.17, 0.15], [0.32, 0.06, 0.3, 0.36, 0.16], [-0.1, 0.34, 0.36, 0.2, 0.13], [-0.56, 0.26, 0.16, 0.22, 0.12]]) {
      x.fillStyle = `rgba(196,174,148,${a})`; x.beginPath(); x.ellipse(c0 + dx * r, c0 + dy * r, rx * r, ry * r, dx, 0, 7); x.fill();
    }
    x.filter = 'none';
    for (let i = 0; i < 14; i++) {
      const a = R(i, 831) * 6.283, d = Math.sqrt(R(i, 832)) * r * 0.84, cr = (3 + R(i, 833) * 9) * r / 150, px = c0 + Math.cos(a) * d, py = c0 + Math.sin(a) * d;
      x.fillStyle = 'rgba(190,166,140,0.2)'; x.beginPath(); x.arc(px, py, cr, 0, 7); x.fill();
      x.strokeStyle = 'rgba(255,252,240,0.4)'; x.lineWidth = 1.2; x.beginPath(); x.arc(px - 0.6, py - 0.8, cr, 3.6, 5.8); x.stroke();
    }
    gr = x.createRadialGradient(c0 - r * 0.2, c0 - r * 0.25, r * 0.6, c0, c0, r * 1.02); gr.addColorStop(0, 'rgba(170,140,110,0)'); gr.addColorStop(1, 'rgba(170,140,110,0.26)');
    x.fillStyle = gr; x.fillRect(c0 - r, c0 - r, r * 2, r * 2);
    x.restore();
  });
}
function xs8t_moonAt(ctx, M, k, pulse) {   // k: entrance 0..1 (grows and fades in)
  if (k <= 0) return; const c = xs8t_moon(M.r), s = 0.86 + 0.14 * eo(k);
  ctx.save(); ctx.globalAlpha *= clamp(k * 1.4); ctx.translate(M.x, M.y); ctx.scale(s, s); ctx.drawImage(c, -c.width / 2, -c.height / 2); ctx.restore();
  xs8t_glow(ctx, '#fff0d0', M.x, M.y, M.r * 5.6, M.r * 5.6, clamp(0.12 + pulse * 0.4) * k);
}

// ---------- reindeer team (side silhouette, origin at the sleigh, flying right; 10 gallop frames cached) ----------
const XS8T_TK = 1.25, XS8T_TP = 22, XS8T_TB = { x0: -150, y0: -205, x1: 580, y1: 92 }, XS8T_TA = { x: 215, y: -45 };
function xs8t_taper(x, ax, ay, bx, by, wa, wb) {
  const d = Math.hypot(bx - ax, by - ay) || 1, nx = -(by - ay) / d, ny = (bx - ax) / d;
  x.beginPath(); x.moveTo(ax + nx * wa / 2, ay + ny * wa / 2); x.lineTo(bx + nx * wb / 2, by + ny * wb / 2); x.lineTo(bx - nx * wb / 2, by - ny * wb / 2); x.lineTo(ax - nx * wa / 2, ay - ny * wa / 2); x.closePath(); x.fill();
  x.beginPath(); x.moveTo(ax + wa / 2, ay); x.arc(ax, ay, wa / 2, 0, 7); x.moveTo(bx + wb / 2, by); x.arc(bx, by, wb / 2, 0, 7); x.fill();
}
function xs8t_limb(x, ax, ay, a1, l1, a2, l2, w0, w1, w2, e) {
  const kx = ax + Math.cos(a1) * l1, ky = ay + Math.sin(a1) * l1, hx = kx + Math.cos(a2) * l2, hy = ky + Math.sin(a2) * l2;
  xs8t_taper(x, ax, ay, kx, ky, w0 + e, w1 + e); xs8t_taper(x, kx, ky, hx, hy, w1 + e, w2 + e);
  x.beginPath(); x.ellipse(hx + Math.cos(a2) * 2.5, hy + Math.sin(a2) * 2.5, (w2 + 4 + e) / 2, (w2 + 1.5 + e) / 2, a2, 0, 7); x.fill();
}
function xs8t_legs(x, A, e, front, hind) {   // flying gallop: front legs reach and tuck, hind legs kick back
  const fa = 0.55 + 0.45 * Math.sin(A), ha = 2.05 + 0.3 * Math.sin(A + Math.PI);
  xs8t_limb(x, front[0], front[1], fa, 24, fa + 1.3 + 0.5 * Math.cos(A), 24, 15, 8, 6, e);
  xs8t_limb(x, hind[0], hind[1], ha, 27, ha + 0.5 + 0.25 * Math.cos(A + Math.PI), 31, 22, 9, 6.5, e);
}
function xs8t_antler(x, bx, by, k, w, e) {
  x.lineWidth = w + e; x.lineCap = 'round'; x.lineJoin = 'round';
  x.beginPath(); x.moveTo(bx, by); x.bezierCurveTo(bx - 10 * k, by - 22 * k, bx - 22 * k, by - 40 * k, bx - 18 * k, by - 58 * k); x.bezierCurveTo(bx - 16 * k, by - 70 * k, bx - 6 * k, by - 78 * k, bx + 6 * k, by - 82 * k); x.stroke();
  x.lineWidth = w * 0.72 + e; x.beginPath();
  for (const [a, b, c, d] of [[-2, -6, 16, -13], [-5, -15, 14, -24], [-14, -33, 2, -46], [-19, -50, -5, -66], [-17, -62, -31, -73]]) { x.moveTo(bx + a * k, by + b * k); x.quadraticCurveTo(bx + (a + c) * 0.5 * k, by + Math.min(b, d) * k, bx + c * k, by + d * k); }
  x.stroke();
}
function xs8t_deer(x, ph, e, col, far, nose) {
  const A = ph * 6.2832;
  x.fillStyle = far; x.strokeStyle = far;
  xs8t_legs(x, A + 0.8, e, [28, 4], [-46, 2]);
  xs8t_antler(x, 57, -64, 0.94, 4.2, e);
  x.fillStyle = col; x.strokeStyle = col;
  x.beginPath(); x.moveTo(-50, -16);
  x.bezierCurveTo(-32, -25, 4, -21, 26, -25); x.bezierCurveTo(36, -30, 46, -46, 56, -60); x.bezierCurveTo(60, -68, 70, -70, 78, -64);
  x.bezierCurveTo(86, -58, 94, -52, 100, -47); x.bezierCurveTo(105, -43, 102, -37, 96, -38); x.bezierCurveTo(88, -38, 78, -41, 70, -42);
  x.bezierCurveTo(64, -38, 58, -30, 55, -22); x.lineTo(60, -16); x.lineTo(54, -13); x.lineTo(57, -7); x.lineTo(51, -4);
  x.bezierCurveTo(50, 8, 42, 18, 28, 20); x.bezierCurveTo(8, 23, -22, 22, -38, 17); x.bezierCurveTo(-54, 14, -63, 2, -60, -7); x.bezierCurveTo(-59, -12, -55, -15, -50, -16);
  x.closePath(); x.fill(); if (e) { x.lineWidth = e; x.lineJoin = 'round'; x.stroke(); }
  x.beginPath(); x.moveTo(64, -62); x.quadraticCurveTo(52, -75, 45, -73); x.quadraticCurveTo(51, -64, 59, -58); x.fill(); if (e) x.stroke();
  x.beginPath(); x.moveTo(-52, -15); x.quadraticCurveTo(-64, -27, -62, -31); x.quadraticCurveTo(-55, -25, -47, -17); x.fill(); if (e) x.stroke();
  xs8t_legs(x, A, e, [36, 8], [-42, 6]);
  xs8t_antler(x, 62, -66, 1, 4.6, e);
  if (nose === undefined) return;
  x.strokeStyle = '#a82a44'; x.lineWidth = 5; x.lineCap = 'round'; x.beginPath(); x.moveTo(44, -40); x.quadraticCurveTo(50, -28, 56, -20); x.stroke();
  x.fillStyle = '#ffd77a'; x.beginPath(); x.arc(54, -14, 3.6, 0, 7); x.fill(); x.fillStyle = '#fff6d8'; x.beginPath(); x.arc(53, -15.2, 1.3, 0, 7); x.fill();
  if (nose) {
    x.save(); x.globalCompositeOperation = 'lighter'; x.drawImage(tintDot('#ff4a40'), 100 - 16, -41 - 16, 32, 32); x.restore();
    x.fillStyle = '#ff6a5a'; x.beginPath(); x.arc(101, -41.5, 3.6, 0, 7); x.fill();
  }
}
function xs8t_sleigh(x, e, body, dark, detail) {
  x.strokeStyle = body; x.lineCap = 'round'; x.lineJoin = 'round';
  const runner = () => { x.beginPath(); x.moveTo(-124, 44); x.bezierCurveTo(-138, 50, -130, 62, -112, 62); x.bezierCurveTo(-60, 66, 20, 66, 72, 60); x.bezierCurveTo(98, 56, 114, 40, 110, 22); x.bezierCurveTo(107, 10, 94, 10, 94, 20); x.bezierCurveTo(94, 27, 102, 28, 103, 22); };
  x.lineWidth = 5 + e; runner(); x.stroke();
  x.lineWidth = 4 + e; x.beginPath(); for (const sx of [-84, -24, 36]) { x.moveTo(sx, 38); x.lineTo(sx + 2, 62); } x.stroke();
  const shell = () => { x.beginPath(); x.moveTo(-100, 42); x.bezierCurveTo(-116, 22, -120, -16, -110, -42); x.bezierCurveTo(-104, -60, -84, -60, -86, -46); x.bezierCurveTo(-88, -36, -80, -26, -66, -24); x.lineTo(12, -22); x.bezierCurveTo(34, -24, 50, -34, 62, -50); x.bezierCurveTo(70, -62, 88, -62, 86, -48); x.bezierCurveTo(84, -38, 72, -40, 74, -30); x.bezierCurveTo(76, -6, 64, 28, 40, 42); x.closePath(); };
  x.fillStyle = dark; x.strokeStyle = dark; x.lineWidth = e;
  x.save(); x.translate(-96, -82); x.rotate(-0.35); x.fillRect(-11 - e / 2, -11 - e / 2, 22 + e, 20 + e); x.restore();
  x.beginPath(); x.ellipse(-76, -50, 34 + e / 2, 30 + e / 2, -0.2, 0, 7); x.fill();
  x.beginPath(); x.moveTo(-72, -76); x.lineTo(-60, -93); x.lineTo(-52, -87); x.lineTo(-62, -73); x.closePath(); x.fill(); if (e) x.stroke();
  x.beginPath(); x.ellipse(-34, -40, 26 + e / 2, 25 + e / 2, 0, 0, 7); x.fill();
  x.beginPath(); x.arc(-22, -72, 12 + e / 2, 0, 7); x.fill();
  x.beginPath(); x.ellipse(-13, -63, 9 + e / 2, 13 + e / 2, 0.3, 0, 7); x.fill();
  x.beginPath(); x.moveTo(-10, -78); x.bezierCurveTo(-12, -94, -24, -102, -36, -98); x.bezierCurveTo(-42, -96, -46, -90, -48, -86); x.lineTo(-40, -86); x.bezierCurveTo(-38, -84, -36, -80, -35, -77); x.closePath(); x.fill(); if (e) x.stroke();
  x.beginPath(); x.arc(-48, -86, 5.5 + e / 2, 0, 7); x.fill();
  x.lineWidth = 9 + e; x.beginPath(); x.moveTo(-24, -50); x.lineTo(2, -46); x.stroke();
  x.fillStyle = body; x.strokeStyle = body; shell(); x.fill(); if (e) { x.lineWidth = e; x.stroke(); }
  if (!detail) return;
  x.save(); shell(); x.clip(); const gr = x.createLinearGradient(0, -60, 0, 44); gr.addColorStop(0, 'rgba(120,30,58,0.55)'); gr.addColorStop(1, 'rgba(40,10,30,0)'); x.fillStyle = gr; x.fillRect(-130, -70, 230, 120); x.restore();
  x.strokeStyle = '#e8c070'; x.lineWidth = 2.4; x.beginPath(); x.moveTo(-100, 40); x.bezierCurveTo(-116, 22, -120, -16, -110, -42); x.bezierCurveTo(-104, -60, -84, -60, -86, -46); x.moveTo(12, -22); x.bezierCurveTo(34, -24, 50, -34, 62, -50); x.bezierCurveTo(70, -62, 88, -62, 86, -48); x.stroke();
  x.lineWidth = 1.6; x.beginPath(); x.moveTo(-96, 30); x.bezierCurveTo(-40, 34, 20, 32, 52, 24); x.stroke();
  star4(x, -30, 8, 10, '#ffd884', 0.95);
  x.strokeStyle = '#e2b866'; x.lineWidth = 3; runner(); x.stroke(); x.strokeStyle = 'rgba(255,244,210,0.8)'; x.lineWidth = 1; runner(); x.stroke();
  x.fillStyle = '#aeb6d8'; x.beginPath(); x.ellipse(-22, -78, 13, 3.5, 0, 0, 7); x.fill(); x.beginPath(); x.arc(-48, -86, 5, 0, 7); x.fill();
  x.fillStyle = 'rgba(174,182,216,0.75)'; x.beginPath(); x.ellipse(-12, -61, 7, 10, 0.3, 0, 7); x.fill();
  x.save(); x.globalCompositeOperation = 'lighter'; x.drawImage(tintDot('#ffc764'), 92 - 22, -36 - 22, 44, 44); x.restore();
  x.strokeStyle = '#7a5a30'; x.lineWidth = 1.4; x.beginPath(); x.moveTo(86, -48); x.lineTo(92, -40); x.stroke();
  x.fillStyle = '#fff0c0'; x.beginPath(); x.arc(92, -36, 3.4, 0, 7); x.fill();
}
const XS8T_DEER = [[430, -26, 0.0, true], [250, -10, 0.37, false]];
function xs8t_team(x, ph, e, rim) {
  const C = rim ? { far: rim, farLeg: rim, near: rim, nearLeg: rim, body: rim, dark: rim } : { far: '#0e1130', farLeg: '#0a0c26', near: '#171c3c', nearLeg: '#10142f', body: '#231a3a', dark: '#2a1a34' };
  const bob = (o) => Math.sin((ph + o) * 6.2832) * 3;
  for (const [dx, dy, o] of XS8T_DEER) { x.save(); x.translate(dx + 16, dy - 9 + bob(o + 0.3)); x.scale(0.94, 0.94); xs8t_deer(x, ph + o + 0.27, e, C.far, C.farLeg); x.restore(); }
  if (!rim) {
    x.strokeStyle = '#d7ad62'; x.lineWidth = 2; x.lineCap = 'round'; x.beginPath(); x.moveTo(74, -18); x.lineTo(222, -6 + bob(0.37)); x.lineTo(296, -18 + bob(0.37)); x.lineTo(402, -22 + bob(0)); x.lineTo(476, -34 + bob(0)); x.stroke();
    x.lineWidth = 1.3; x.beginPath(); x.moveTo(2, -46); x.quadraticCurveTo(160, -30, 318, -52 + bob(0.37)); x.lineTo(500, -70 + bob(0)); x.stroke();
    for (const [bx, by] of [[110, -15], [150, -12], [190, -9], [350, -20], [384, -21]]) { x.fillStyle = '#ffd77a'; x.beginPath(); x.arc(bx, by + 2, 3, 0, 7); x.fill(); x.fillStyle = '#fff8e0'; x.beginPath(); x.arc(bx - 0.8, by + 1, 1.1, 0, 7); x.fill(); }
  }
  xs8t_sleigh(x, e, C.body, C.dark, !rim);
  for (const [dx, dy, o, lead] of [XS8T_DEER[1], XS8T_DEER[0]]) { x.save(); x.translate(dx, dy + bob(o)); xs8t_deer(x, ph + o, e, C.near, C.nearLeg, rim ? undefined : lead); x.restore(); }
}
function xs8t_teamFrame(f) {
  const B = XS8T_TB, K = XS8T_TK, p = XS8T_TP, w = (B.x1 - B.x0 + p * 2) * K, h = (B.y1 - B.y0 + p * 2) * K;
  return xs8t_cv('team' + f, w, h, (x, c) => {
    const ph = f / 10, place = (q) => { q.setTransform(K, 0, 0, K, (p - B.x0) * K, (p - B.y0) * K); };
    const rim = mk(c.width, c.height), r = rim.getContext('2d'); place(r); xs8t_team(r, ph, 3.4, '#e2e8ff');
    x.filter = 'blur(6px)'; x.globalAlpha = 0.85; x.drawImage(rim, 0, 0); x.filter = 'none'; x.globalAlpha = 1; x.drawImage(rim, 0, 0);
    place(x); xs8t_team(x, ph, 0, null);
  });
}
function xs8t_teamAt(ctx, S, a = 1) {   // S: { x, y, s, face, rot, ph }
  const f = ((Math.floor(S.ph * 10) % 10) + 10) % 10, c = xs8t_teamFrame(f), K = XS8T_TK, B = XS8T_TB, p = XS8T_TP;
  ctx.save(); ctx.globalAlpha *= a; ctx.translate(S.x, S.y); ctx.rotate(S.rot); ctx.scale(S.face * S.s / K, S.s / K);
  ctx.drawImage(c, -(p - B.x0 + XS8T_TA.x) * K, -(p - B.y0 + XS8T_TA.y) * K); ctx.restore();
}
function xs8t_aim(raw, t) {   // heading from the path velocity (clamped to +-0.3) and gallop phase
  const S = raw(t); if (!S) return null;
  const a = raw(t - 0.02) || S, b = raw(t + 0.02) || S, vx = b.x - a.x, vy = b.y - a.y;
  S.rot = vx || vy ? clamp(S.face > 0 ? Math.atan2(vy, vx) : Math.atan2(-vy, -vx), -0.3, 0.3) : 0; S.ph = t * 2.4; return S;
}
function xs8t_off(S, lx, ly) { const c = Math.cos(S.rot), s = Math.sin(S.rot), X = lx * S.face * S.s, Y = ly * S.s; return [S.x + X * c - Y * s, S.y + X * s + Y * c]; }
// gold stardust: one grain every dt seconds from the tail, drifting down, shrinking, fading (at(te) gives the team at that time)
function xs8t_dust(ctx, t, at, t0, t1, o = {}) {
  const dt = o.dt ?? 0.016, n = o.n ?? 80, life = o.life ?? 1.3, base = Math.floor(t / dt), A = o.a ?? 1;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let k = 0; k < n; k++) {
    const id = base - k, te = id * dt, age = t - te; if (te < t0 || te > t1 || age > life || age < 0) continue;
    const S = at(te); if (!S) continue;
    const [ex, ey] = xs8t_off(S, -300 + R(id, 902) * 60, 96 + R(id, 903) * 18), sp = S.s * 2, q = age / life;
    const x = ex + (R(id, 904) - 0.5) * 40 * sp + Math.sin(age * 3 + id) * 14 * age, y = ey + age * (22 + R(id, 905) * 46) + (R(id, 906) - 0.5) * 30 * sp;
    const a = Math.pow(1 - q, 1.5) * A, sz = (4 + R(id, 907) * 11) * (0.5 + sp) * (1 - q * 0.6);
    ctx.globalAlpha = a; ctx.drawImage(tintDot(id % 5 ? '#ffd88a' : '#ffffff'), x - sz, y - sz, sz * 2, sz * 2);
    if (id % 7 === 0) star4(ctx, x, y, sz * 1.5, '#fff3c4', a * 0.9);
    if (id % 4 === 0 && q < 0.5) { const gg = sz * 4; ctx.globalAlpha = a * 0.12; ctx.drawImage(tintDot('#ffb860'), x - gg, y - gg, gg * 2, gg * 2); }
  }
  ctx.restore();
}

// ---------- gift box, card, ribbon, holly, snow crystal ----------
const XS8T_LID = 101 / 206;   // gift picture: the lid (with the bow) is this top fraction
function xs8t_gift(v) {   // three colours: original mint, red box with green bow, blue box with gold bow
  const im = XS8T_IMG.gift; if (!im) return null;
  return xs8t_cv('gift' + v, im.width, im.height, (x) => { x.filter = ['none', 'hue-rotate(205deg) saturate(1.3)', 'hue-rotate(60deg) saturate(1.1)'][v]; x.drawImage(im, 0, 0); });
}
function xs8t_holly(x, px, py, rot, s) {
  x.save(); x.translate(px, py); x.rotate(rot); x.scale(s, s);
  for (const a of [-0.55, 0.5, 1.6]) {
    x.save(); x.rotate(a); const L = 62, Wd = 19, n = 4;
    x.beginPath(); x.moveTo(0, 0);
    for (let i = 1; i <= n; i++) { const u = i / n, um = (i - 0.5) / n; x.quadraticCurveTo(L * um, -Wd * 0.55 * Math.sin(Math.PI * um), L * u, -Wd * Math.sin(Math.PI * u) - (i < n ? 4 : 0)); }
    for (let i = n - 1; i >= 0; i--) { const u = i / n, um = (i + 0.5) / n; x.quadraticCurveTo(L * um, Wd * 0.55 * Math.sin(Math.PI * um), L * u, Wd * Math.sin(Math.PI * u) + (i > 0 ? 4 : 0)); }
    const gr = x.createLinearGradient(0, -Wd, 0, Wd); gr.addColorStop(0, '#4f9a58'); gr.addColorStop(1, '#1f5a34'); x.fillStyle = gr; x.fill();
    x.strokeStyle = 'rgba(200,240,190,0.55)'; x.lineWidth = 2; x.beginPath(); x.moveTo(4, 0); x.lineTo(L - 6, 0); x.stroke(); x.restore();
  }
  for (const [bx, by] of [[-4, -8], [9, -3], [-1, 8]]) { const gr = x.createRadialGradient(bx - 3, by - 3, 1, bx, by, 9); gr.addColorStop(0, '#ff8a8a'); gr.addColorStop(0.6, '#d8283e'); gr.addColorStop(1, '#8a1024'); x.fillStyle = gr; x.beginPath(); x.arc(bx, by, 9, 0, 7); x.fill(); x.fillStyle = 'rgba(255,255,255,0.85)'; x.beginPath(); x.arc(bx - 3, by - 3.5, 2.2, 0, 7); x.fill(); }
  x.restore();
}
function xs8t_cardBg(key, w, h, hs) {   // cream card: gold edge, faint snowflakes, dotted inner frame, holly and ornament in the corners (hs: decoration scale)
  const pad = 90;
  return xs8t_cv('card' + key, w + pad * 2, h + pad * 2, (x) => {
    x.translate(pad, pad);
    x.save(); x.shadowColor = 'rgba(6,4,30,0.62)'; x.shadowBlur = 46; x.shadowOffsetY = 16;
    let gr = x.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#fff2c8'); gr.addColorStop(0.3, '#e3ae58'); gr.addColorStop(0.55, '#fff0c6'); gr.addColorStop(0.8, '#d69c48'); gr.addColorStop(1, '#f6d58e');
    const rr = 38 * hs;
    x.fillStyle = gr; x.beginPath(); x.roundRect(0, 0, w, h, rr); x.fill(); x.restore();
    gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#fffcf4'); gr.addColorStop(1, '#f6e8d0');
    x.fillStyle = gr; x.beginPath(); x.roundRect(10 * hs, 10 * hs, w - 20 * hs, h - 20 * hs, rr - 8); x.fill();
    x.save(); x.beginPath(); x.roundRect(10 * hs, 10 * hs, w - 20 * hs, h - 20 * hs, rr - 8); x.clip();
    x.strokeStyle = 'rgba(214,186,150,0.2)'; x.lineWidth = 2; x.lineCap = 'round';
    for (let i = 0; i < Math.round(28 * w * h / 472000); i++) { const px = 40 + R(i, 921) * (w - 80), py = 40 + R(i, 922) * (h - 80), r = (9 + R(i, 923) * 15) * hs; x.beginPath(); for (let k = 0; k < 3; k++) { const a = k * Math.PI / 3 + R(i, 924); x.moveTo(px + Math.cos(a) * r, py + Math.sin(a) * r); x.lineTo(px - Math.cos(a) * r, py - Math.sin(a) * r); } x.stroke(); }
    gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,0.7)'); gr.addColorStop(0.16, 'rgba(255,255,255,0)'); gr.addColorStop(0.84, 'rgba(150,100,60,0)'); gr.addColorStop(1, 'rgba(150,100,60,0.14)'); x.fillStyle = gr; x.fillRect(0, 0, w, h);
    x.restore();
    x.strokeStyle = 'rgba(196,64,86,0.55)'; x.lineWidth = 3; x.lineCap = 'round'; x.setLineDash([1, 10]); x.beginPath(); x.roundRect(26 * hs, 26 * hs, w - 52 * hs, h - 52 * hs, rr - 16); x.stroke(); x.setLineDash([]);
    xs8t_holly(x, w - 46 * hs, h - 40 * hs, -0.4, 0.95 * hs); xs8t_holly(x, 44 * hs, h - 38 * hs, 0.2, 0.75 * hs);
    if (XS8T_IMG.orn) { x.save(); x.translate(w - 30 * hs, 20 * hs); x.rotate(0.22); x.scale(hs, hs); x.drawImage(XS8T_IMG.orn, -62, -70, 124, 141); x.restore(); }
  });
}
function xs8t_ribbon(ctx, cx, cy, s, maxW, ok) {   // red name ribbon (length follows the name, shrinks if too long); s: scale, maxW: widest band before scaling
  ctx.save(); ctx.translate(cx, cy); ctx.scale(s, s);
  ctx.font = xs8t_font(56); const nw = ctx.measureText(P.name).width, bw = clamp(nw + 150, Math.min(460, maxW), maxW), bh = 82;
  for (const d of [-1, 1]) {
    const ex = d * bw / 2;
    ctx.fillStyle = '#8e1b36'; ctx.beginPath(); ctx.moveTo(ex - d * 30, -26); ctx.lineTo(ex + d * 70, -18); ctx.lineTo(ex + d * 46, 10); ctx.lineTo(ex + d * 70, 40); ctx.lineTo(ex - d * 30, 36); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#5c0e22'; ctx.beginPath(); ctx.moveTo(ex - d * 2, bh / 2 - 6); ctx.lineTo(ex - d * 26, bh / 2 - 6); ctx.lineTo(ex - d * 26, 40); ctx.closePath(); ctx.fill();
  }
  const x0 = -bw / 2, band = () => { ctx.beginPath(); ctx.moveTo(x0, -bh / 2 + 5); ctx.quadraticCurveTo(0, -bh / 2 - 7, x0 + bw, -bh / 2 + 5); ctx.lineTo(x0 + bw, bh / 2 + 3); ctx.quadraticCurveTo(0, bh / 2 - 9, x0, bh / 2 + 3); ctx.closePath(); };
  let gr = ctx.createLinearGradient(0, -bh / 2, 0, bh / 2); gr.addColorStop(0, '#f6697f'); gr.addColorStop(0.45, '#d23656'); gr.addColorStop(1, '#a11f3f');
  ctx.save(); ctx.shadowColor = 'rgba(40,0,20,0.45)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 6; band(); ctx.fillStyle = gr; ctx.fill(); ctx.restore();
  ctx.save(); band(); ctx.clip(); gr = ctx.createLinearGradient(0, -bh / 2, 0, 0); gr.addColorStop(0, 'rgba(255,255,255,0.32)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = gr; ctx.fillRect(x0, -bh / 2 - 10, bw, bh / 2 + 10); ctx.restore();
  ctx.strokeStyle = '#ffd98c'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(x0 + 4, -bh / 2 + 12); ctx.quadraticCurveTo(0, -bh / 2, x0 + bw - 4, -bh / 2 + 12); ctx.moveTo(x0 + 4, bh / 2 - 4); ctx.quadraticCurveTo(0, bh / 2 - 16, x0 + bw - 4, bh / 2 - 4); ctx.stroke();
  ctx.shadowColor = 'rgba(90,0,24,0.7)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 3;
  xs8t_fit(ctx, P.name, 0, 0, bw - 120, xs8t_font(56), '#fff8ea', 'center', ok ? 'name' : null);
  ctx.restore();
}
function xs8t_crystal() {
  return xs8t_cv('crys', 100, 100, (x) => {
    x.translate(50, 50); x.strokeStyle = '#ffffff'; x.lineCap = 'round'; x.shadowColor = 'rgba(190,220,255,0.95)'; x.shadowBlur = 8; x.lineWidth = 3.4; x.beginPath();
    for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3, c = Math.cos(a), s = Math.sin(a); x.moveTo(0, 0); x.lineTo(c * 38, s * 38); for (const [d, l] of [[15, 11], [26, 8]]) for (const sg of [-1, 1]) { const b = a + sg * 0.8; x.moveTo(c * d, s * d); x.lineTo(c * d + Math.cos(b) * l, s * d + Math.sin(b) * l); } }
    x.stroke(); x.fillStyle = '#ffffff'; x.beginPath(); x.arc(0, 0, 5, 0, 7); x.fill();
  });
}
// message (or the thanks line when empty); laid out from the full text so typing does not reflow
function xs8t_msg(ctx, cx, cy, w, h, rev, ok, o) {
  const fam = xs8t_font(24).split('px ')[1];
  if (P.msg) { drawMsg(ctx, P.msg, cx, cy, w, h, Object.assign({ fill: '#4a2232', fam, reveal: rev, box: ok }, o)); return; }
  ctx.save(); ctx.globalAlpha *= clamp(rev / 6); xs8t_fit(ctx, LX('thanks'), cx, cy, w - 40, xs8t_font(o.max + 8), '#4a2232', 'center', ok && rev >= 6 ? 'msg' : null); ctx.restore();
}
function xs8t_caret(ctx, t, rev, x, y, h) { if (P.msg && rev > 0 && rev < msgLen() && Math.floor(t * 4) % 2) { ctx.fillStyle = 'rgba(74,34,50,0.6)'; ctx.fillRect(x, y - h / 2, h * 0.5, h); } }
// amount: gold 3D word (wordV2 like d4) with a ring and shards when it lands
function xs8t_amount(ctx, t, x, y, t0, o) {
  const k = lin(t, t0, t0 + 0.16); if (k <= 0) return;
  xs8t_glow(ctx, '#ffc85a', x, y, o.gw, o.gh, 0.32 + 0.08 * Math.sin(t * 2.6) + 0.5 * Math.exp(-(t - t0) * 3));
  wordV2(ctx, P.amountText, x, y, k, { s: o.s, maxW: o.maxW, rot: o.rot ?? -0.03, fill: xs8t_gold(ctx), stroke: '#3c0d1e', depth: o.depth ?? 8, big: o.big ?? 2.2, beat: o.beat ?? 0 });
  ringBurst(ctx, x, y, t - t0, { r0: 40 * o.s / 0.9, r1: o.ring, sq: 0.36, w: 26, dur: 0.5, col: '#ffe9a8' });
  shardsV2(ctx, x, y, t - t0 - 0.02, o.shards ?? 22);
}
// small title tag (d1, d2): red band with gold trim and a gold star; shrinks to o.maxW
function xs8t_tag(ctx, t, x, y, k, o = {}) {
  if (k <= 0) return; const px = o.px ?? 56, font = titleFont(CFG.title).replace('200px', `${px}px`), s = (k < 1 ? eback(k, 2.2) : 1) * (o.s ?? 1);
  ctx.save(); ctx.translate(x, y); ctx.rotate(o.rot ?? -0.04); ctx.scale(s, s);
  ctx.font = font; const tw0 = ctx.measureText(CFG.title).width, f = Math.min(1, (o.maxW ?? 600) / tw0), tw = tw0 * f, h = px * 1.5, x0 = -28, x1 = tw + 92;
  const band = () => { ctx.beginPath(); ctx.moveTo(x0, -h / 2); ctx.lineTo(x1, -h / 2); ctx.lineTo(x1 - 16, 0); ctx.lineTo(x1, h / 2); ctx.lineTo(x0, h / 2); ctx.quadraticCurveTo(x0 - 14, 0, x0, -h / 2); ctx.closePath(); };
  ctx.save(); ctx.shadowColor = 'rgba(30,0,16,0.5)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 6;
  let gr = ctx.createLinearGradient(0, -h / 2, 0, h / 2); gr.addColorStop(0, '#f05a74'); gr.addColorStop(0.5, '#c42a4c'); gr.addColorStop(1, '#8a1634'); band(); ctx.fillStyle = gr; ctx.fill(); ctx.restore();
  ctx.save(); band(); ctx.clip(); gr = ctx.createLinearGradient(0, -h / 2, 0, 0); gr.addColorStop(0, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = gr; ctx.fillRect(x0 - 20, -h / 2, x1 - x0 + 40, h / 2); ctx.restore();
  band(); ctx.strokeStyle = '#ffd98c'; ctx.lineWidth = 4; ctx.stroke();
  ctx.setLineDash([1, 8]); ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(255,236,190,0.75)'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(x0 + 8, -h / 2 + 9); ctx.lineTo(x1 - 8, -h / 2 + 9); ctx.moveTo(x0 + 8, h / 2 - 9); ctx.lineTo(x1 - 8, h / 2 - 9); ctx.stroke(); ctx.setLineDash([]);
  const sp = 0.75 + 0.25 * Math.sin(t * 5); star4(ctx, 12, 0, 22 * sp + 6, '#ffe7a0', 1); xs8t_glow(ctx, '#ffd890', 12, 0, 70, 70, 0.5);
  ctx.save(); ctx.translate(46, 2); ctx.scale(f, f); ctx.font = font; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  ctx.strokeStyle = '#5a0a22'; ctx.lineWidth = 9; ctx.strokeText(CFG.title, 0, 0);
  gr = ctx.createLinearGradient(0, -px / 2, 0, px / 2); gr.addColorStop(0, '#fffaf0'); gr.addColorStop(0.55, '#fff0c8'); gr.addColorStop(1, '#ffd27a'); ctx.fillStyle = gr; ctx.fillText(CFG.title, 0, 0);
  ctx.restore();
  if (k >= 1) dbgBox(ctx, 'text', 'title', x0, -h / 2, x1, h / 2);
  ctx.restore();
}
// local snow (d1, d2 only snow around their own area, not over the whole stream)
function xs8t_snowIn(ctx, t, n, x0, y0, x1, y1, a, seed = 0) {
  if (a <= 0) return; const w = x1 - x0, h = y1 - y0;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < n; i++) {
    const v = 40 + R(i, 1101 + seed) * 50, x = x0 + ((R(i, 1102 + seed) * w + Math.sin(t * 1.1 + i) * 22 + t * 12) % w), q = ((R(i, 1103 + seed) * h + t * v) % h) / h, y = y0 + q * h, s = 3 + R(i, 1104 + seed) * 6;
    ctx.globalAlpha = a * Math.sin(q * Math.PI) * (0.5 + R(i, 1105 + seed) * 0.4); ctx.drawImage(tintDot('#f4f7ff'), x - s, y - s, s * 2, s * 2);
  }
  ctx.restore();
}
function xs8t_twinkleIn(ctx, t, n, x0, y0, x1, y1, a, seed = 0) {
  for (let i = 0; i < n; i++) { const ph = (t * (0.35 + R(i, 941 + seed) * 0.5) + R(i, 942 + seed)) % 1, s = Math.sin(ph * Math.PI); if (s < 0.08) continue; star4(ctx, x0 + R(i, 943 + seed) * (x1 - x0), y0 + R(i, 944 + seed) * (y1 - y0), 4 + s * (5 + R(i, 945 + seed) * 10), i % 4 ? '#ffffff' : '#ffe7b0', s * 0.85 * a); }
}
function xs8t_puff(ctx, x, y, tb, n, size, a = 1) {   // snow puff on landing
  if (tb < 0 || tb > 0.8) return;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < n; i++) { const an = Math.PI + R(i, 975) * Math.PI, d = (0.4 + R(i, 976)) * size * eo(tb / 0.8), s = (6 + R(i, 977) * 12) * size / 70;
    ctx.globalAlpha = (1 - tb / 0.8) * 0.75 * a; ctx.drawImage(tintDot('#f2f5ff'), x + Math.cos(an) * d * 1.4 - s, y + Math.sin(an) * d * 0.45 - s + tb * tb * 60, s * 2, s * 2); }
  ctx.restore();
}

// ======================= d1 parachute gift =======================
const XS8T_C1 = { x: 450, y: 868, w: 680, h: 292 };   // card: 110-790 x 722-1014
const XS8T_B1 = { x: 882, y: 1044, h: 150 };            // gift box when landed: bottom centre, height
function xs8t_chute() {   // parachute: red and cream gores, lit from the top, moonlight rim, scalloped hem
  return xs8t_cv('chute', 320, 200, (x) => {
    x.translate(160, 170); const R0 = 140, H0 = 128, n = 6;
    const dome = () => { x.beginPath(); x.moveTo(-R0, 0); x.bezierCurveTo(-R0, -H0 * 1.08, R0, -H0 * 1.08, R0, 0); for (let i = n - 1; i >= 0; i--) { const a = -R0 + (i + 1) * 2 * R0 / n, b = -R0 + i * 2 * R0 / n; x.quadraticCurveTo((a + b) / 2, 22, b, 0); } x.closePath(); };
    x.save(); dome(); x.clip();
    for (let i = 0; i < n; i++) {
      const a = -R0 + i * 2 * R0 / n, b = a + 2 * R0 / n;
      x.fillStyle = i % 2 ? '#fff4e2' : '#d8304e'; x.beginPath(); x.moveTo(0, -H0 * 0.95); x.quadraticCurveTo(a * 0.75, -H0 * 0.5, a, 24); x.lineTo(b, 24); x.quadraticCurveTo(b * 0.75, -H0 * 0.5, 0, -H0 * 0.95); x.closePath(); x.fill();
    }
    let gr = x.createRadialGradient(-50, -100, 10, 0, -30, 220); gr.addColorStop(0, 'rgba(255,255,255,0.45)'); gr.addColorStop(0.45, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(40,10,60,0.45)');
    x.fillStyle = gr; x.fillRect(-R0 - 10, -H0 - 20, R0 * 2 + 20, H0 + 60);
    gr = x.createLinearGradient(0, -20, 0, 24); gr.addColorStop(0, 'rgba(60,10,40,0)'); gr.addColorStop(1, 'rgba(60,10,40,0.35)'); x.fillStyle = gr; x.fillRect(-R0, -20, R0 * 2, 44);
    x.restore();
    x.save(); dome(); x.strokeStyle = 'rgba(226,232,255,0.85)'; x.lineWidth = 3; x.stroke(); x.restore();
    x.fillStyle = '#ffd77a'; x.beginPath(); x.arc(0, -H0 * 0.86, 6, 0, 7); x.fill();
  });
}
function xs8t_d1box(t) {   // box bottom centre, rotation, squash
  const T = XS8T_1, B = XS8T_B1, u = lin(t, 0, T.land), fall = 1 - u;
  const x = B.x + 150 * Math.pow(fall, 1.4) + Math.sin(t * 4.2) * 34 * fall, y = B.y - (B.y + 170) * Math.pow(fall, 2.3);
  const rot = t < T.land ? Math.sin(t * 4.2 + 1.2) * 0.2 * fall : 0, tb = t - T.land, sq = tb >= 0 ? 1 - 0.16 * Math.exp(-tb * 12) * Math.cos(tb * 30) : 1;
  return { x, y, rot, sq };
}
function v2Xs8tD1(ctx, t) {
  const T = XS8T_1, C = XS8T_C1, B = XS8T_B1, n = msgLen() || 6, out = ei(lin(t, T.out, T.dur - 0.05)), img = xs8t_gift(0);
  const bh = B.h, bw = img ? bh * img.width / img.height : bh * 0.89, bx = xs8t_d1box(t), tb = t - T.land, lq = t - T.pop;
  ctx.save(); ctx.translate(-out * 140, out * 520); ctx.rotate(out * -0.06);
  // ground shadow, local snow
  xs8t_snowIn(ctx, t, 26, 60, 560, 1000, 1070, lin(t, 0.3, 1.0), 0);
  const near = lin(t, T.land - 0.4, T.land);
  if (near > 0) { ctx.save(); ctx.globalAlpha *= 0.35 * near; ctx.fillStyle = '#0c0a26'; ctx.beginPath(); ctx.ellipse(B.x, B.y + 4, bw * 0.62, bh * 0.08, 0, 0, 7); ctx.fill(); ctx.restore(); }
  // parachute opens at 0.12; after landing the canopy drifts right, collapses and fades
  const ok = lin(t, T.chute, T.chute + 0.3), dq = lin(t, T.land, T.land + 0.75);
  if (ok > 0 && dq < 1) {
    const ch = xs8t_chute(), sx = (0.25 + 0.75 * eback(ok, 2.4)) * (1 - dq * 0.45), sy = (0.4 + 0.6 * eo(ok)) * (1 - dq * 0.7);
    const top = [bx.x + Math.sin(bx.rot) * bh, bx.y - Math.cos(bx.rot) * bh];
    const cx = top[0] + Math.sin(bx.rot * 0.5) * bh * 0.9 + eo(dq) * 150, cy = top[1] - bh * 1.2 + dq * dq * 170 - (1 - eo(ok)) * 30, crot = bx.rot * 0.6 + dq * 0.7 + Math.sin(t * 3.1) * 0.05;
    ctx.save(); ctx.globalAlpha *= 1 - dq;
    ctx.strokeStyle = 'rgba(240,232,214,0.9)'; ctx.lineWidth = 2; ctx.beginPath();   // lines from four points on the hem to the top of the box
    for (const f of [-0.95, -0.35, 0.35, 0.95]) { const rx = cx + Math.cos(crot) * f * 140 * sx * 0.8, ry = cy + Math.sin(crot) * f * 140 * sx * 0.8; ctx.moveTo(rx, ry); ctx.quadraticCurveTo((rx + top[0]) / 2 + dq * 30, (ry + top[1]) / 2 + dq * 40, top[0] + f * bw * 0.22, top[1] + bh * 0.06); }
    ctx.stroke();
    ctx.translate(cx, cy); ctx.rotate(crot); ctx.scale(sx * 0.8, sy * 0.8); ctx.drawImage(ch, -160, -170); ctx.restore();
  }
  if (t < T.land + 0.3) {   // a short trail of gold sparkles behind the falling box
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let k = 1; k <= 7; k++) { const p = xs8t_d1box(t - k * 0.045); if (t - k * 0.045 < 0) break; const s = (12 - k) * 1.4, a = (1 - k / 8) * 0.55 * (1 - lin(t, T.land, T.land + 0.3)); ctx.globalAlpha = a; ctx.drawImage(tintDot(k % 2 ? '#ffd88a' : '#ffffff'), p.x + Math.sin(k * 2.1) * 14 - s, p.y - bh * 0.5 - s, s * 2, s * 2); if (k % 3 === 1) star4(ctx, p.x + Math.sin(k * 2.1) * 14, p.y - bh * 0.5, s * 1.4, '#fff3c4', a); }
    ctx.restore();
  }
  // gift box: bounces on landing; the lid pops at 1.3
  if (img) {
    const lidH = img.height * XS8T_LID;
    ctx.save(); ctx.translate(bx.x, bx.y); ctx.rotate(bx.rot); ctx.scale(1 / bx.sq, bx.sq);
    ctx.drawImage(img, 0, lidH, img.width, img.height - lidH, -bw / 2, -bh * (1 - XS8T_LID), bw, bh * (1 - XS8T_LID));
    if (lq < 0) ctx.drawImage(img, 0, 0, img.width, lidH, -bw / 2, -bh, bw, bh * XS8T_LID);
    ctx.restore();
    xs8t_glow(ctx, '#ffd890', bx.x, bx.y - bh * 0.5, bh * 1.9, bh * 1.9, (0.22 + 0.08 * Math.sin(t * 3)) * lin(t, 0.2, 0.8));
    if (lq >= 0) {   // the lid flies up to the right, turns and lands leaning against the box
      const lh2 = bh * XS8T_LID, k = Math.min(1, lq / 0.55), lx = bx.x + bw * 0.8 * eo(k), ly = mixv(bx.y - bh + lh2 / 2, B.y - lh2 * 0.62, k * k) - 190 * Math.sin(Math.PI * Math.min(1, k * 1.15)), lr = 0.5 * eo(k) + Math.sin(k * Math.PI) * 1.4;
      ctx.save(); ctx.translate(lx, Math.min(ly, B.y - lh2 * 0.62)); ctx.rotate(lr); ctx.drawImage(img, 0, 0, img.width, lidH, -bw / 2, -lh2 / 2, bw, lh2); ctx.restore();
      if (lq < 0.9) { const k = lq / 0.9; star4(ctx, bx.x, bx.y - bh * 0.82, 40 + 120 * eo(k), '#fff8e0', Math.sin(Math.PI * k)); ringBurst(ctx, bx.x, bx.y - bh * 0.8, lq, { r0: 20, r1: 260, sq: 0.5, w: 16, dur: 0.45, col: '#ffe6b0' }); }
      xs8t_glow(ctx, '#ffcf70', bx.x, bx.y - bh * 1.0, bh * 1.5, bh * 2.4, 0.55 * Math.exp(-lq * 2.2) + 0.18);
      ctx.save(); ctx.globalCompositeOperation = 'lighter';   // gold sparkles keep rising out of the box
      for (let i = 0; i < 14; i++) { const ph = (lq * (0.6 + R(i, 1201) * 0.5) + R(i, 1202)) % 1, s = 3 + R(i, 1203) * 6; ctx.globalAlpha = Math.sin(ph * Math.PI) * 0.8; ctx.drawImage(tintDot(i % 3 ? '#ffd88a' : '#ffffff'), bx.x + (R(i, 1204) - 0.5) * bw * 0.7 + Math.sin(ph * 6 + i) * 10 - s, bx.y - bh * 0.6 - ph * 170 - s, s * 2, s * 2); }
      ctx.restore();
    }
  }
  xs8t_puff(ctx, B.x, B.y, tb, 16, 80);
  // card: springs out of the box, straightens and grows into place on the left
  const ck = lin(t, T.pop + 0.05, T.pop + 0.5);
  if (ck > 0) {
    const e = eo(ck), s = 0.1 + 0.9 * eback(ck, 1.5), px = mixv(B.x - 10, C.x, e), py = mixv(B.y - bh * 0.8, C.y, e) - Math.sin(Math.PI * ck) * 60, bg = xs8t_cardBg('1', C.w, C.h, 0.72), ok2 = ck >= 1 && t >= T.type1;
    ctx.save(); ctx.translate(px, py); ctx.rotate((1 - e) * 0.32 - 0.012); ctx.scale(s, s); ctx.translate(-C.x, -C.y);
    ctx.drawImage(bg, C.x - bg.width / 2, C.y - bg.height / 2);
    const rev = n * lin(t, T.type0, T.type1);
    xs8t_msg(ctx, C.x, C.y - 14, C.w - 96, 156, rev, ok2, { max: 40, min: 19 });
    xs8t_caret(ctx, t, rev, C.x + C.w / 2 - 66, C.y + 58, 24);
    xs8t_ribbon(ctx, C.x, C.y - C.h / 2 + 4, 0.74, 820, ck >= 1);
    for (let i = 0; i < 4; i++) { const ph = (t * 0.7 + i * 0.25) % 1, sp = Math.sin(ph * Math.PI); star4(ctx, C.x + [-1, 1, -1, 1][i] * (C.w / 2 - 6), C.y + [-1, -1, 1, 1][i] * (C.h / 2 - 6), 6 + sp * 12, '#fff6d0', sp * ctx.globalAlpha); }
    ctx.restore();
  }
  xs8t_amount(ctx, t, C.x, C.y + C.h / 2 - 46, T.amt, { s: 0.36, maxW: 560, gw: 560, gh: 150, ring: 420, shards: 18, depth: 6 });
  xs8t_tag(ctx, t, 92, 652, lin(t, T.pop + 0.3, T.pop + 0.5), { px: 46, maxW: 470 });
  ctx.restore();
}

// ======================= d2 moonlit sleigh =======================
const XS8T_M2 = { x: 1500, y: 398, r: 92 };
const XS8T_BN = { x: 960, y: 862, w: 1300, h: 252 };   // banner: 310-1610 x 736-988
function xs8t_haze() {   // a patch of night around the moon (not a full cover) with a few stars
  return xs8t_cv('haze', 1200, 1000, (x) => {
    const gr = x.createRadialGradient(600, 500, 30, 600, 500, 560); gr.addColorStop(0, 'rgba(14,20,64,0.72)'); gr.addColorStop(0.55, 'rgba(12,16,56,0.42)'); gr.addColorStop(1, 'rgba(10,12,48,0)');
    x.fillStyle = gr; x.save(); x.translate(600, 500); x.scale(1, 0.84); x.translate(-600, -500); x.fillRect(0, 0, 1200, 1000); x.restore();
    for (let i = 0; i < 90; i++) { const a = R(i, 1301) * 6.283, d = Math.sqrt(R(i, 1302)) * 470, s = R(i, 1303); x.globalAlpha = (0.25 + s * 0.6) * (1 - d / 520); x.fillStyle = s > 0.9 ? '#fff1d0' : '#ffffff'; x.beginPath(); x.arc(600 + Math.cos(a) * d, 500 + Math.sin(a) * d * 0.8, 0.7 + s * s * 1.6, 0, 7); x.fill(); }
  });
}
function xs8t_banner() {   // starry banner: deep blue, gold frame, stars, snow along the top edge, holly in the corners
  const B = XS8T_BN, pad = 80;
  return xs8t_cv('banner', B.w + pad * 2, B.h + pad * 2, (x) => {
    x.translate(pad, pad); const w = B.w, h = B.h, rr = 30;
    x.save(); x.shadowColor = 'rgba(4,4,24,0.6)'; x.shadowBlur = 40; x.shadowOffsetY = 14;
    let gr = x.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#fff2c8'); gr.addColorStop(0.3, '#e3ae58'); gr.addColorStop(0.55, '#fff0c6'); gr.addColorStop(0.8, '#d69c48'); gr.addColorStop(1, '#f6d58e');
    x.fillStyle = gr; x.beginPath(); x.roundRect(0, 0, w, h, rr); x.fill(); x.restore();
    gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#1c2668'); gr.addColorStop(0.6, '#141c52'); gr.addColorStop(1, '#0e143e');
    x.fillStyle = gr; x.beginPath(); x.roundRect(9, 9, w - 18, h - 18, rr - 7); x.fill();
    x.save(); x.beginPath(); x.roundRect(9, 9, w - 18, h - 18, rr - 7); x.clip();
    x.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 9; i++) { const s = 160 + R(i, 1311) * 200; x.globalAlpha = 0.07; x.drawImage(tintDot(i % 2 ? '#8f9cff' : '#d9b8ff'), R(i, 1312) * w - s, R(i, 1313) * h - s * 0.5, s * 2, s); }
    x.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 150; i++) { const s = R(i, 1321); x.globalAlpha = 0.18 + s * 0.5; x.fillStyle = s > 0.9 ? '#ffe9b8' : '#ffffff'; x.beginPath(); x.arc(14 + R(i, 1322) * (w - 28), 14 + R(i, 1323) * (h - 28), 0.6 + s * s * 1.5, 0, 7); x.fill(); }
    x.globalAlpha = 1; gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,0.12)'); gr.addColorStop(0.2, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, w, h);
    x.restore();
    x.strokeStyle = 'rgba(255,216,140,0.7)'; x.lineWidth = 2.5; x.lineCap = 'round'; x.setLineDash([1, 9]); x.beginPath(); x.roundRect(24, 24, w - 48, h - 48, rr - 14); x.stroke(); x.setLineDash([]);
    // snow on the top edge: soft lumps lit from the upper right
    for (let i = 0; i < 58; i++) {
      const px = 6 + i * (w - 12) / 57 + (R(i, 1331) - 0.5) * 10, r = 9 + R(i, 1332) * 10 + 6 * Math.sin(i * 0.37) ** 2, py = 4 + (R(i, 1333) - 0.5) * 4;
      const g2 = x.createRadialGradient(px + r * 0.3, py - r * 0.4, 1, px, py, r); g2.addColorStop(0, '#ffffff'); g2.addColorStop(0.7, '#eef1ff'); g2.addColorStop(1, '#bcc4ea');
      x.fillStyle = g2; x.beginPath(); x.arc(px, py, r, Math.PI, 0); x.quadraticCurveTo(px + r * 0.6, py + r * 0.5, px, py + r * 0.45); x.quadraticCurveTo(px - r * 0.6, py + r * 0.5, px - r, py); x.fill();
    }
    xs8t_holly(x, 30, h - 30, 0.3, 0.8); xs8t_holly(x, w - 34, h - 32, -0.5, 0.9);
  });
}
function xs8t_d2raw(t) {   // team flies left: in front of the moon at 0.6, glides down to the left, then climbs out
  const M = XS8T_M2; if (t < 0.18 || t > 1.75) return null;
  const x = M.x - 1600 * (t - 0.6), y = M.y + 6 + 196 * Math.sin(Math.PI * clamp((t - 0.6) / 1.15)) - 300 * Math.pow(Math.max(0, t - 1.4), 1.3);
  return { x, y, s: 0.3 + 0.08 * clamp((t - 0.6) / 0.6), face: -1 };
}
function xs8t_d2back(t) {   // on the "hey": a tiny far sleigh flies back right across the moon
  const M = XS8T_M2, T = XS8T_2; if (t < T.back || t > T.back + 1.3) return null;
  return { x: M.x + 900 * (t - T.hey), y: M.y + 30 - 40 * (t - T.hey), s: 0.13, face: 1 };
}
const XS8T_FALL = 0.45;   // time for the stardust to fall onto the banner top (the banner is woven leftwards with this lag)
function xs8t_d2front(t) {   // how far the banner is woven (x, grows to the left)
  const S = xs8t_d2raw(t - XS8T_FALL); if (!S) return t < 1 ? 99999 : -99999;
  return S.x + 300 * S.s;
}
function xs8t_d2rain(ctx, t) {   // stardust falling from the team; it glints and settles when it reaches the banner top
  const dt = 0.012, base = Math.floor(t / dt), top = XS8T_BN.y - XS8T_BN.h / 2, L = XS8T_BN.x - XS8T_BN.w / 2, Rr = XS8T_BN.x + XS8T_BN.w / 2;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let k = 0; k < 120; k++) {
    const id = base - k, te = id * dt, age = t - te; if (age < 0 || age > 1.2) continue;
    const S0 = xs8t_d2raw(te); if (!S0) continue; const S = xs8t_aim(xs8t_d2raw, te);
    const [ex, ey] = xs8t_off(S, -300 + R(id, 1341) * 60, 90 + R(id, 1342) * 16); if (ex < L - 20 || ex > Rr + 20) continue;
    const fall = (top - ey) / XS8T_FALL, x = ex + (R(id, 1343) - 0.5) * 50 + Math.sin(age * 5 + id) * 8, y0 = ey + fall * age, sz = 4 + R(id, 1344) * 9;
    if (y0 < top) { ctx.globalAlpha = 0.85; ctx.drawImage(tintDot(id % 5 ? '#ffd88a' : '#ffffff'), x - sz, y0 - sz, sz * 2, sz * 2); if (id % 6 === 0) star4(ctx, x, y0, sz * 1.6, '#fff3c4', 0.9); continue; }
    const q = (age - XS8T_FALL) / 0.6; if (q > 1) continue;   // settled on the banner: a glint, then fades
    ctx.globalAlpha = (1 - q) * 0.9; ctx.drawImage(tintDot('#ffe3a0'), x - sz * 1.4, top - sz * 1.4 + q * 6, sz * 2.8, sz * 2.8);
    if (id % 3 === 0) star4(ctx, x, top + q * 6, sz * 2 * (1 - q), '#ffffff', 1 - q);
  }
  ctx.restore();
}
function v2Xs8tD2(ctx, t) {
  const T = XS8T_2, M = XS8T_M2, B = XS8T_BN, n = msgLen() || 6, out = ei(lin(t, T.out, T.dur - 0.05)), app = eo(lin(t, 0, 0.4));
  ctx.save(); ctx.translate(0, out * 1200);
  // faint night over the bottom third to lift the banner off the stream; a patch of night sky round the moon
  ctx.save(); ctx.globalAlpha *= app;
  const hz = ctx.createLinearGradient(0, 600, 0, H); hz.addColorStop(0, 'rgba(12,14,50,0)'); hz.addColorStop(1, 'rgba(12,14,50,0.72)'); ctx.fillStyle = hz; ctx.fillRect(-80, 600, W + 160, H - 520);
  const hc = xs8t_haze(); ctx.drawImage(hc, M.x - 600, M.y - 500);
  ctx.restore();
  xs8t_twinkleIn(ctx, t, 14, M.x - 460, M.y - 300, M.x + 400, M.y + 260, app, 7);
  const pulse = decay(t, [[T.pass, 0.8], [T.amt, 0.4], [T.hey, 0.6]], 3) + 0.08 * Math.sin(t * 1.7);
  xs8t_moonAt(ctx, M, lin(t, 0, 0.45), pulse);
  if (t >= T.pass - 0.05 && t < T.pass + 0.8) { const q = lin(t, T.pass - 0.05, T.pass + 0.8); star4(ctx, M.x - 30, M.y - 8, 40 + 110 * eo(q), '#fffaf0', Math.sin(q * Math.PI) * 0.9); }
  // the tiny sleigh flying back (in front of the moon)
  const Sb = xs8t_aim(xs8t_d2back, t);
  if (Sb) { xs8t_dust(ctx, t, (te) => xs8t_aim(xs8t_d2back, te), T.back, T.back + 1.3, { n: 30, dt: 0.03, life: 0.8 }); xs8t_teamAt(ctx, Sb, clamp(Math.min(t - T.back, T.back + 1.3 - t) * 4)); }
  if (t >= T.hey - 0.05 && t < T.hey + 0.6) { const q = lin(t, T.hey - 0.05, T.hey + 0.6); star4(ctx, M.x + 20, M.y + 20, 30 + 80 * eo(q), '#fff6dc', Math.sin(q * Math.PI)); }
  xs8t_snowIn(ctx, t, 34, 0, 520, W, 1080, app * 0.9, 20);
  // banner: woven right to left behind the falling stardust; gifts pop onto the corners once done
  const front = xs8t_d2front(t), L = B.x - B.w / 2 - 80, Rr = B.x + B.w / 2 + 80, bk = decay(t, [[T.done, 1], [T.amt, 0.7]], 9), bn = xs8t_banner();
  if (front < Rr) {
    ctx.save(); const s = 1 + bk * 0.012; ctx.translate(B.x, B.y); ctx.scale(s, s); ctx.translate(-B.x, -B.y);
    ctx.save(); ctx.beginPath(); ctx.rect(Math.max(L, front), B.y - B.h, Rr - Math.max(L, front), B.h * 2); ctx.clip(); ctx.drawImage(bn, B.x - bn.width / 2, B.y - bn.height / 2); ctx.restore();
    if (front > L && front < Rr) xs8t_glow(ctx, '#ffd890', front, B.y, 140, B.h * 1.5, 0.9);
    const ok = t >= T.type1, rev = n * lin(t, T.type0, T.type1);
    if (t >= T.done) {
      xs8t_msg(ctx, B.x - 40, B.y + 24, B.w - 220, B.h - 92, rev, ok, { max: 42, min: 20, fill: '#fdf6e6', glow: 'rgba(150,170,255,0.55)', glowB: 10 });
      xs8t_ribbon(ctx, 800, B.y - B.h / 2 + 2, 0.7 * (t < T.done + 0.3 ? eback(lin(t, T.done, T.done + 0.3), 1.8) : 1), 880, t > T.done + 0.3);
    }
    ctx.restore();
    if (t >= T.done) for (const [gx, gy, gh, v, d] of [[B.x - B.w / 2 + 34, B.y + B.h / 2 + 10, 96, 1, 0], [B.x + B.w / 2 - 28, B.y + B.h / 2 + 12, 112, 2, 0.08]]) {
      const img = xs8t_gift(v), k = lin(t, T.done + d, T.done + d + 0.35); if (!img || k <= 0) continue; const s = eback(k, 2.4), w = gh * img.width / img.height, hop = Math.abs(Math.sin((t - T.done) * 3 + d * 9)) * 4 * lin(t, T.amt, T.amt + 0.3);
      xs8t_glow(ctx, '#ffd890', gx, gy - gh * 0.5, gh * 1.6, gh * 1.6, 0.3);
      ctx.save(); ctx.translate(gx, gy - hop); ctx.rotate((d ? 0.1 : -0.12)); ctx.scale(s, s); ctx.drawImage(img, -w / 2, -gh, w, gh); ctx.restore();
    }
    if (t >= T.done && t < T.done + 0.6) {   // a sheen sweeps across the finished banner
      const q = eio(lin(t, T.done, T.done + 0.6)), sx = mixv(B.x - B.w / 2 - 200, B.x + B.w / 2 + 200, q);
      ctx.save(); ctx.beginPath(); ctx.roundRect(B.x - B.w / 2 + 9, B.y - B.h / 2 + 9, B.w - 18, B.h - 18, 23); ctx.clip(); ctx.globalCompositeOperation = 'lighter';
      const gr = ctx.createLinearGradient(sx - 160, 0, sx + 160, 0); gr.addColorStop(0, 'rgba(255,230,170,0)'); gr.addColorStop(0.5, 'rgba(255,236,190,0.38)'); gr.addColorStop(1, 'rgba(255,230,170,0)');
      ctx.fillStyle = gr; ctx.transform(1, 0, -0.35, 1, 0.35 * B.y, 0); ctx.fillRect(sx - 160, B.y - B.h, 320, B.h * 2); ctx.restore();
    }
  }
  // team gliding down-left with its stardust rain
  xs8t_d2rain(ctx, t);
  const S = xs8t_aim(xs8t_d2raw, t);
  if (S) { xs8t_dust(ctx, t, (te) => xs8t_aim(xs8t_d2raw, te), 0.2, 1.75, { n: 50, life: 0.7, a: 0.6 }); xs8t_teamAt(ctx, S, 1); }
  xs8t_tag(ctx, t, 330, 666, lin(t, T.done + 0.1, T.done + 0.3), { px: 50, maxW: 420 });
  xs8t_amount(ctx, t, 1400, B.y - B.h / 2 + 4, T.amt, { s: 0.5, maxW: 430, gw: 640, gh: 180, ring: 380, shards: 24, depth: 7, beat: bk * 0.03 });
  if (t >= T.amt) { ctx.save(); const q = t - T.amt, cr = xs8t_crystal(); for (let i = 0; i < 10; i++) { if (q > 1.4) break; const a = R(i, 1351) * 6.283, v = 300 + R(i, 1352) * 400, k = (1 - Math.exp(-q * 3)) / 3, s = (20 + R(i, 1353) * 22) * (1 - q / 1.6); ctx.globalAlpha = Math.pow(1 - q / 1.4, 1.2); ctx.save(); ctx.translate(1400 + Math.cos(a) * v * k * 1.4, B.y - B.h / 2 + Math.sin(a) * v * k * 0.7 + q * q * 60); ctx.rotate(q * 3 * (i % 2 ? 1 : -1)); ctx.drawImage(cr, -s / 2, -s / 2, s, s); ctx.restore(); } ctx.restore(); }
  ctx.restore();
}

// ======================= d3 gift shower =======================
const XS8T_M3 = { x: 1490, y: 236, r: 122 };
const XS8T_C3 = { x: 960, y: 716, w: 1120, h: 316 };   // 400-1520 x 558-874
const XS8T_TT3 = { x: 712, y: 150 }, XS8T_AM3 = { x: 712, y: 338 };
const XS8T_LX = -100, XS8T_DY = 80;   // left edge of the land cache; how far the land sits lower than in d4
function xs8t_sky() {   // translucent night sky: the stream still shows through faintly
  return xs8t_cv('sky3', W, H, (x) => {
    const gr = x.createLinearGradient(0, 0, 0, H);
    [[0, 'rgba(5,8,34,0.93)'], [0.4, 'rgba(14,21,68,0.88)'], [0.7, 'rgba(34,42,102,0.86)'], [1, 'rgba(61,58,124,0.86)']].forEach(([p, c]) => gr.addColorStop(p, c));
    x.fillStyle = gr; x.fillRect(0, 0, W, H);
    x.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 70; i++) { const u = R(i, 801), px = -200 + u * 2300, py = 520 - u * 600 + (R(i, 802) - 0.5) * 220, s = 80 + R(i, 805) * 160; x.globalAlpha = 0.04 + R(i, 804) * 0.05; x.drawImage(tintDot(i % 3 ? '#8f9cff' : '#d9b8ff'), px - s, py - s * 0.6, s * 2, s * 1.2); }
    x.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 380; i++) { const px = R(i, 811) * W, py = Math.pow(R(i, 812), 1.3) * 760, s = R(i, 813); x.globalAlpha = 0.22 + s * 0.65; x.fillStyle = s > 0.93 ? '#fff1d0' : s > 0.8 ? '#cfe0ff' : '#ffffff'; x.beginPath(); x.arc(px, py, 0.6 + s * s * 1.7, 0, 7); x.fill(); }
  });
}
function xs8t_ridge(X) { return 700 - 95 * Math.pow(Math.max(0, Math.sin(X / 330 + 0.4)), 1.7) - 55 * Math.pow(Math.max(0, Math.sin(X / 160 + 2.2)), 2.2) - 16 * Math.sin(X / 57 + 1) - 7 * Math.sin(X / 21 + 0.3); }
function xs8t_hillY(X) { return 792 - 26 * Math.sin(X / 270 + 1.1) - 16 * Math.sin(X / 120 + 2.6) - 6 * Math.sin(X / 47); }
function xs8t_pine(x, px, by, h, body, snow, mx) {
  const lit = px < mx ? 1 : -1;
  x.fillStyle = body; x.fillRect(px - h * 0.03, by - h * 0.14, h * 0.06, h * 0.16);
  for (let k = 0; k < 4; k++) {
    const top = by - h + k * h * 0.19, th = h * 0.36, w = h * (0.2 + k * 0.1);
    x.fillStyle = body; x.beginPath(); x.moveTo(px, top);
    x.quadraticCurveTo(px - w * 0.18, top + th * 0.55, px - w / 2, top + th); x.quadraticCurveTo(px - w * 0.2, top + th * 0.84, px, top + th * 0.92);
    x.quadraticCurveTo(px + w * 0.2, top + th * 0.84, px + w / 2, top + th); x.quadraticCurveTo(px + w * 0.18, top + th * 0.55, px, top); x.fill();
    x.strokeStyle = snow; x.lineWidth = Math.max(1, h * 0.03); x.beginPath(); x.moveTo(px, top + 1); x.quadraticCurveTo(px + lit * w * 0.16, top + th * 0.5, px + lit * w * 0.45, top + th * 0.92); x.stroke();
  }
}
const XS8T_HOUSES = [0, 1, 2, 3, 4].map((i) => { const X = 1580 + i * 62 + R(i, 881) * 18; return { x: X, y: xs8t_hillY(X) + 12 + (i % 2) * 8 + XS8T_DY, s: 0.8 + R(i, 882) * 0.4 }; });
function xs8t_house(x, h) {
  const { x: px, y: by, s } = h, w = 46 * s, hh = 30 * s, rh = 22 * s;
  x.fillStyle = '#262a5c'; x.fillRect(px - w / 2, by - hh, w, hh);
  x.fillStyle = '#1d2050'; x.fillRect(px + w * 0.18, by - hh - rh - 6 * s, 7 * s, 16 * s);
  x.fillStyle = '#e2e6ff'; x.beginPath(); x.moveTo(px - w / 2 - 6 * s, by - hh + 3); x.lineTo(px, by - hh - rh); x.lineTo(px + w / 2 + 6 * s, by - hh + 3); x.closePath(); x.fill();
  x.fillStyle = '#9aa2dc'; x.beginPath(); x.moveTo(px + w / 2 + 6 * s, by - hh + 3); x.lineTo(px, by - hh - rh); x.lineTo(px + w * 0.12, by - hh + 3); x.closePath(); x.fill();
  x.save(); x.globalCompositeOperation = 'lighter'; x.globalAlpha = 0.55; x.drawImage(tintDot('#ffb350'), px - 44 * s, by - hh * 0.6 - 30 * s, 88 * s, 60 * s); x.restore();
  x.fillStyle = '#ffd27a'; x.fillRect(px - w * 0.32, by - hh * 0.72, 9 * s, 10 * s); x.fillRect(px + w * 0.08, by - hh * 0.72, 9 * s, 10 * s);
}
function xs8t_treeImg(v) {   // illustrated tree in night colours: 0 near (dark, rim light top right), 1 mid (hazy blue)
  const im = XS8T_IMG.tree; if (!im) return null;
  return xs8t_cv('tree' + v, im.width, im.height, (x, c) => {
    x.drawImage(im, 0, 0); x.globalCompositeOperation = 'source-atop';
    const gr = x.createLinearGradient(0, 0, 0, c.height);
    if (v === 0) { gr.addColorStop(0, 'rgba(36,54,112,0.6)'); gr.addColorStop(1, 'rgba(10,14,40,0.88)'); } else { gr.addColorStop(0, 'rgba(96,104,176,0.7)'); gr.addColorStop(1, 'rgba(74,78,146,0.84)'); }
    x.fillStyle = gr; x.fillRect(0, 0, c.width, c.height);
    const rim = mk(c.width, c.height), r = rim.getContext('2d');
    r.drawImage(im, 0, 0); r.globalCompositeOperation = 'source-in'; r.fillStyle = '#e6ebff'; r.fillRect(0, 0, c.width, c.height);
    r.globalCompositeOperation = 'destination-out'; r.drawImage(im, -7, 6);
    x.globalAlpha = v === 0 ? 0.55 : 0.3; x.drawImage(rim, 0, 0);
  });
}
function xs8t_land() {   // far mountains (snow caps lit towards the moon), hills with a village and pines, the near snow field with drifts and the moon path, two mid trees: one image
  const Y0 = 520;
  return xs8t_cv('land' + (XS8T_IMG.tree ? 1 : 0), W, H - Y0, (x) => {
    x.translate(0, -Y0);
    const MX = XS8T_M3.x, LX = XS8T_LX, LW = W - LX * 2, DY = XS8T_DY;
    x.save(); x.translate(0, DY);
    const shape = () => { x.beginPath(); x.moveTo(LX, 940); for (let X = LX; X <= LX + LW; X += 4) x.lineTo(X, xs8t_ridge(X)); x.lineTo(LX + LW, 940); x.closePath(); };
    let gr = x.createLinearGradient(0, 560, 0, 820); gr.addColorStop(0, '#5a60a4'); gr.addColorStop(1, '#363a78');
    shape(); x.fillStyle = gr; x.fill();
    const cap = mk(LW, 460), cx = cap.getContext('2d'); cx.translate(-LX, -480); cx.fillStyle = '#d6dbff';
    for (let X = LX; X <= LX + LW; X += 3) {
      const y = xs8t_ridge(X), sl = xs8t_ridge(X + 3) - y, face = (X < MX ? 1 : -1) * sl, lit = clamp(0.3 + face * 0.45), dep = (16 + 54 * clamp((700 - y) / 150)) * (0.55 + 0.45 * R(Math.floor(X / 9), 861));
      cx.globalAlpha = 0.12 + 0.6 * lit; cx.fillRect(X, y - 1, 3.4, dep);
    }
    x.save(); shape(); x.clip(); x.filter = 'blur(2.5px)'; x.drawImage(cap, LX, 480); x.filter = 'none';
    gr = x.createLinearGradient(0, 640, 0, 900); gr.addColorStop(0, 'rgba(126,122,204,0)'); gr.addColorStop(1, 'rgba(126,122,204,0.6)'); x.fillStyle = gr; x.fillRect(LX, 480, LW, 460);
    x.restore();
    x.beginPath(); x.moveTo(LX, 1060); for (let X = LX; X <= LX + LW; X += 6) x.lineTo(X, xs8t_hillY(X)); x.lineTo(LX + LW, 1060); x.closePath();
    gr = x.createLinearGradient(0, 740, 0, 900); gr.addColorStop(0, '#4b5198'); gr.addColorStop(1, '#2c2f68'); x.fillStyle = gr; x.fill();
    x.strokeStyle = 'rgba(205,212,255,0.6)'; x.lineWidth = 2; x.beginPath(); for (let X = LX; X <= LX + LW; X += 6) x.lineTo(X, xs8t_hillY(X) + 1); x.stroke();
    x.restore();
    for (let i = 0; i < 60; i++) { const X = LX + 40 + R(i, 871) * (LW - 80); if (X > 1550 && X < 1900) continue; xs8t_pine(x, X, xs8t_hillY(X) + DY + 8 + R(i, 873) * 16, 34 + R(i, 872) * 72, '#1f2354', 'rgba(205,214,255,0.75)', MX); }
    for (const h of XS8T_HOUSES) xs8t_house(x, h);
    x.save(); x.translate(0, DY);
    gr = x.createLinearGradient(0, 800, 0, 1100); gr.addColorStop(0, '#6f78bd'); gr.addColorStop(0.4, '#8d97d4'); gr.addColorStop(1, '#bfc8f0');
    x.beginPath(); x.moveTo(LX, 840); for (let X = LX; X <= LX + LW; X += 8) x.lineTo(X, 832 - 13 * Math.sin(X / 260 + 1) - 6 * Math.sin(X / 110)); x.lineTo(LX + LW, 1260); x.lineTo(LX, 1260); x.closePath(); x.fillStyle = gr; x.fill();
    const top = ['#a8b1e3', '#b5beeb', '#c3cbf1', '#d1d8f7'], mid = ['#9099d6', '#9ea8e0', '#aeb7e8', '#bcc5ef'], bot = ['#7a84c5', '#8690ce', '#959fd8', '#a5afe2'];
    for (let k = 0; k < 4; k++) {
      const y0 = 852 + k * 44, amp = 11 + k * 7, ph = R(k, 891) * 6, yy = (X) => y0 - amp * Math.sin(X / (260 + k * 70) + ph) - amp * 0.5 * Math.sin(X / (110 + k * 30) + ph * 2);
      x.beginPath(); x.moveTo(LX, 1260); for (let X = LX; X <= LX + LW; X += 8) x.lineTo(X, yy(X)); x.lineTo(LX + LW, 1260); x.closePath();
      const g2 = x.createLinearGradient(0, y0 - amp * 1.5, 0, y0 + 90); g2.addColorStop(0, top[k]); g2.addColorStop(0.25, mid[k]); g2.addColorStop(1, bot[k]);
      x.fillStyle = g2; x.fill();
      x.strokeStyle = 'rgba(246,248,255,0.75)'; x.lineWidth = 2 + k * 0.6; x.beginPath(); for (let X = LX; X <= LX + LW; X += 8) x.lineTo(X, yy(X) + 1); x.stroke();
    }
    x.save(); x.globalCompositeOperation = 'lighter'; x.translate(MX, 920); x.scale(0.36, 1);
    gr = x.createRadialGradient(0, 0, 0, 0, 0, 440); gr.addColorStop(0, 'rgba(255,238,212,0.42)'); gr.addColorStop(0.4, 'rgba(226,214,255,0.15)'); gr.addColorStop(1, 'rgba(200,200,255,0)');
    x.fillStyle = gr; x.fillRect(-440, -440, 880, 880); x.restore();
    x.restore();
    const t1 = xs8t_treeImg(1); if (t1) for (const [tx, ty, th] of [[300, 1060, 330], [1640, 1056, 300]]) x.drawImage(t1, tx - th / 3, ty - th, th * 2 / 3, th);
  });
}
// the sweep: lower left (near, big), climbing to the right, in front of the moon at 1.5, out at the top right
const XS8T_P3 = (() => {
  const M = XS8T_M3, um = lin(XS8T_3.moon, XS8T_3.sweep0, XS8T_3.sweep1), P0 = [-640, 900], P1 = [420, 770], P3 = [2400, 40], tgt = [M.x - 130, M.y + 34];
  const a = (1 - um) ** 3, b = 3 * (1 - um) ** 2 * um, c = 3 * (1 - um) * um * um, d = um ** 3;
  return [P0, P1, [0, 1].map((i) => (tgt[i] - a * P0[i] - b * P1[i] - d * P3[i]) / c), P3];   // solve the third control point so the team is in front of the moon at exactly 1.5 s
})();
function xs8t_d3raw(t) {
  const T = XS8T_3; if (t < T.sweep0 || t > T.sweep1) return null;
  const u = lin(t, T.sweep0, T.sweep1), [P0, P1, P2, P3] = XS8T_P3, a = (1 - u) ** 3, b = 3 * (1 - u) ** 2 * u, c = 3 * (1 - u) * u * u, d = u ** 3;
  const um = lin(T.moon, T.sweep0, T.sweep1);
  return { x: a * P0[0] + b * P1[0] + c * P2[0] + d * P3[0], y: a * P0[1] + b * P1[1] + c * P2[1] + d * P3[1], s: u < um ? mixv(1.4, 0.44, eio(u / um)) : mixv(0.44, 0.34, (u - um) / (1 - um)), face: 1 };
}
function xs8t_d3back(t) {   // the return: from the right up to the left over the amount spot, leaving its stardust there
  const T = XS8T_3; if (t < T.back || t > T.back + 1.3) return null; const q = t - T.back;
  return { x: 2080 - 1580 * q, y: 520 - 330 * Math.pow(q, 1.25), s: 0.3, face: -1 };
}
const XS8T_GIFTS3 = (() => {   // drop time, landing x, landing y (bottom), height, colour; the biggest lands right under the card
  const out = [{ i: 0, td: 0.95, tl: XS8T_3.card - 0.1, lx: 960, ly: 1012, h: 190, v: 0, hero: true }];
  for (let i = 1; i < 15; i++) { const z = Math.pow(R(i, 1401), 1.2), td = 0.55 + i * 0.075, side = i % 2 ? -1 : 1, lx = 960 + side * (470 + R(i, 1402) * 420); out.push({ i, td, tl: Math.min(3.0, td + 0.95 + R(i, 1403) * 0.5), lx, ly: 938 + z * 118, h: 36 + z * 62, v: i % 3, spin: (R(i, 1404) - 0.5) * 2 }); }
  return out.sort((a, b) => a.ly - b.ly);
})();
function xs8t_d3giftAt(G, t) {
  const q = lin(t, G.td, G.tl), S = xs8t_aim(xs8t_d3raw, G.td), [dx, dy] = S ? xs8t_off(S, -76, -50) : [960, 300];
  const x = mixv(dx, G.lx, eio(q)) + Math.sin(q * 7 + G.i) * 24 * (1 - q), y = mixv(dy, G.ly, Math.pow(q, 1.35));
  const h = G.hero ? mixv(26, G.h, q * q) : mixv(G.h * 0.45, G.h, q), rot = G.hero ? Math.sin(q * 5) * 0.4 * (1 - q) : G.spin * (1 - q) * Math.sin(q * 6 + G.i);
  return [x, y, h, rot];
}
function xs8t_d3gifts(ctx, t) {
  const T = XS8T_3;
  for (const G of XS8T_GIFTS3) {
    if (t < G.td) continue; const img = xs8t_gift(G.v); if (!img) continue;
    if (G.hero && t > T.card + 0.22) continue;
    const landed = t >= G.tl, [x, y, h, rot] = xs8t_d3giftAt(G, t), tb = t - G.tl, w = h * img.width / img.height;
    if (!landed) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (let k = 1; k <= 4; k++) { const [px, py, ph] = xs8t_d3giftAt(G, t - k * 0.05), s = ph * 0.5 * (1 - k / 5); ctx.globalAlpha = 0.45 * (1 - k / 5); ctx.drawImage(tintDot('#ffe1a0'), px - s, py - ph / 2 - s, s * 2, s * 2); } ctx.restore(); }
    const hop = landed ? Math.abs(Math.sin(tb * 10)) * Math.exp(-tb * 6) * h * 0.18 : 0, sq = landed ? 1 - 0.14 * Math.exp(-tb * 14) : 1;
    let a = 1, sc = 1; if (G.hero && t > T.card) { const k = lin(t, T.card, T.card + 0.22); a = 1 - k; sc = 1 + k * 0.25; }
    const near = landed ? 1 : lin(lin(t, G.td, G.tl), 0.8, 1);
    if (near > 0) { ctx.save(); ctx.globalAlpha *= 0.35 * near * a; ctx.fillStyle = '#20245e'; ctx.beginPath(); ctx.ellipse(x, y, w * 0.55, h * 0.09, 0, 0, 7); ctx.fill(); ctx.restore(); }
    xs8t_glow(ctx, '#ffd890', x, y - h * 0.5, h * 1.8, h * 1.8, (0.28 + 0.1 * Math.sin(t * 3 + G.i)) * a + (G.hero && t > T.card - 0.08 ? 0.6 * Math.sin(Math.PI * lin(t, T.card - 0.08, T.card + 0.22)) : 0));
    ctx.save(); ctx.globalAlpha *= a; ctx.translate(x, y - hop); ctx.rotate(rot); ctx.scale(sc / sq, sc * sq); ctx.drawImage(img, -w / 2, -h, w, h); ctx.restore();
    if (landed) xs8t_puff(ctx, x, y, tb, G.hero ? 30 : 8, h * (G.hero ? 2 : 0.9));
  }
  const hero = XS8T_GIFTS3.find((G) => G.hero); if (t >= hero.tl) ringBurst(ctx, hero.lx, hero.ly, t - hero.tl, { r0: 60, r1: 560, sq: 0.18, w: 24, dur: 0.6, col: '#f6f2ff' });
}
function xs8t_d3card(ctx, t, k, rev, ok) {
  const C = XS8T_C3, bg = xs8t_cardBg('3', C.w, C.h, 1), s = k < 1 ? 0.15 + 0.85 * eback(k, 1.5) : 1, y = mixv(960, C.y, eo(k));
  ctx.save(); ctx.translate(C.x, y); ctx.rotate((1 - eo(k)) * -0.14); ctx.scale(s, s); ctx.translate(-C.x, -C.y);
  ctx.drawImage(bg, C.x - bg.width / 2, C.y - bg.height / 2);
  xs8t_msg(ctx, C.x, C.y + 30, C.w - 130, C.h - 120, rev, ok, { max: 54, min: 24 });
  xs8t_caret(ctx, t, rev, C.x + C.w / 2 - 84, C.y + C.h / 2 - 52, 32);
  xs8t_ribbon(ctx, C.x, C.y - C.h / 2 + 4, 0.94, 940, ok);
  for (let i = 0; i < 4; i++) { const ph = (t * 0.7 + i * 0.25) % 1, sp = Math.sin(ph * Math.PI); star4(ctx, C.x + [-1, 1, -1, 1][i] * (C.w / 2 - 6), C.y + [-1, -1, 1, 1][i] * (C.h / 2 - 6), 8 + sp * 16, '#fff6d0', sp * ctx.globalAlpha); }
  ctx.restore();
}
function xs8t_d3gather(ctx, t) {   // before the amount: stardust spirals into the amount spot
  const q = lin(t, 3.62, XS8T_3.boom); if (q <= 0 || q >= 1) return; const A = XS8T_AM3;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 64; i++) { const st = R(i, 1001) * 0.35, k = clamp((q - st) / (1 - st)); if (k <= 0) continue; const e = eio(k), an = R(i, 1002) * 6.283 + e * 3.4, r = (1 - e) * (300 + R(i, 1003) * 380), s = 5 + R(i, 1004) * 10;
    ctx.globalAlpha = Math.sin(k * Math.PI) * 0.85 + 0.1; ctx.drawImage(tintDot(i % 3 ? '#ffd877' : '#ffffff'), A.x + Math.cos(an) * r * 1.4 - s, A.y + Math.sin(an) * r * 0.55 - s, s * 2, s * 2); }
  ctx.globalAlpha = q * 0.55; ctx.drawImage(tintDot('#ffcf66'), A.x - 300 * q, A.y - 110 * q, 600 * q, 220 * q);
  ctx.restore();
}
function xs8t_d3boom(ctx, t) {   // climax: stardust burst, snow crystals, the celebration picture (about half of d4)
  const q = t - XS8T_3.boom; if (q < 0 || q > 3) return; const { x: cx, y: cy } = XS8T_AM3;
  if (XS8T_IMG.cele && q < 1.1) { const k = eo(lin(q, 0, 1.05)), s = 0.7 + 1.6 * k, im = XS8T_IMG.cele; ctx.save(); ctx.globalAlpha *= 0.8 * (1 - lin(q, 0.2, 1.05)); ctx.translate(cx, cy + 20); ctx.rotate(k * 0.2); ctx.drawImage(im, -im.width * s / 2, -im.height * s / 2, im.width * s, im.height * s); ctx.restore(); }
  ringBurst(ctx, cx, cy, q, { r0: 70, r1: 1200, sq: 0.55, w: 40, dur: 0.55, col: '#fff1c8' }); ringBurst(ctx, cx, cy, q - 0.1, { r0: 50, r1: 900, sq: 0.58, w: 18, dur: 0.65, col: '#cfe2ff' });
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 90; i++) {
    const life = 1.3 + R(i, 963) * 1.5; if (q > life) continue;
    const a = R(i, 961) * 6.283, v = 450 + R(i, 962) * 1200, k = (1 - Math.exp(-q * 3.2)) / 3.2, x = cx + Math.cos(a) * v * k * 1.3 + Math.sin(q * 2 + i) * 14 * q, y = cy + Math.sin(a) * v * k * 0.8 + q * q * 70;
    const al = Math.pow(1 - q / life, 1.3), s = (6 + R(i, 964) * 14) * (1 - q / life * 0.5);
    ctx.globalAlpha = al; ctx.drawImage(tintDot(['#ffe6a0', '#ffffff', '#cfe3ff', '#ffc070'][i % 4]), x - s, y - s, s * 2, s * 2);
  }
  ctx.restore();
  const cr = xs8t_crystal();
  for (let i = 0; i < 14; i++) {
    const life = 1.6 + R(i, 1041) * 1.2; if (q > life) continue;
    const a = R(i, 1042) * 6.283, v = 600 + R(i, 1043) * 1000, k = (1 - Math.exp(-q * 2.6)) / 2.6, x = cx + Math.cos(a) * v * k * 1.25, y = cy + Math.sin(a) * v * k * 0.8 + q * q * 50, s = (24 + R(i, 1044) * 40) * (1 - q / life * 0.3);
    ctx.save(); ctx.globalAlpha *= Math.pow(1 - q / life, 1.2) * 0.95; ctx.translate(x, y); ctx.rotate(q * (2 + R(i, 1045) * 3) * (i % 2 ? 1 : -1)); ctx.drawImage(cr, -s / 2, -s / 2, s, s); ctx.restore();
  }
}
function xs8t_d3orbit(ctx, t, behind) {   // hold: tiny sleigh circling the moon (upper half of the orbit behind it)
  const T = XS8T_3, M = XS8T_M3; if (t < T.orbit) return;
  const th0 = (t - T.orbit) * 1.2 + 2.6, sn = Math.sin(th0); if ((sn < 0) !== behind) return;
  const at = (tt) => { const th = (tt - T.orbit) * 1.2 + 2.6, s2 = Math.sin(th); return { x: M.x + Math.cos(th) * 220, y: M.y + 20 + s2 * 52, s: 0.11 + 0.025 * s2, face: s2 > 0 ? -1 : 1, rot: -0.12 * Math.cos(th) * (s2 > 0 ? -1 : 1), ph: tt * 2.4 }; };
  const a = lin(t, T.orbit, T.orbit + 0.6) * (behind ? 0.7 : 1), S = at(t), turn = clamp(Math.abs(sn) * 5);
  xs8t_dust(ctx, t, at, T.orbit, 99, { n: 26, dt: 0.03, life: 0.8 });
  ctx.save(); ctx.translate(S.x, S.y); ctx.scale(Math.max(0.12, turn), 1); ctx.translate(-S.x, -S.y); xs8t_teamAt(ctx, S, a); ctx.restore();
}
function xs8t_d3snow(ctx, t, A) {
  ctx.save(); ctx.fillStyle = '#f2f5ff'; ctx.globalAlpha = 0.7 * A; ctx.beginPath();
  for (let i = 0; i < 110; i++) { const v = 28 + R(i, 1021) * 34, x = ((R(i, 1022) * 2040 + Math.sin(t * 0.9 + i) * 18 + t * 14) % 2040) - 60, y = ((R(i, 1023) * 1140 + t * v) % 1140) - 30, r = 1 + R(i, 1024) * 1.6; ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 7); }
  ctx.fill(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 44; i++) { const v = 70 + R(i, 1031) * 60, x = ((R(i, 1032) * 2080 + Math.sin(t * 1.2 + i) * 30 + t * 24) % 2080) - 80, y = ((R(i, 1033) * 1180 + t * v) % 1180) - 50, s = 4 + R(i, 1034) * 5; ctx.globalAlpha = (0.5 + R(i, 1035) * 0.4) * A; ctx.drawImage(tintDot('#f4f7ff'), x - s, y - s, s * 2, s * 2); }
  for (let i = 0; i < 8; i++) { const v = 150 + R(i, 1011) * 90, x = ((R(i, 1012) * 2200 + Math.sin(t * 0.6 + i) * 60 + t * 40) % 2200) - 140, y = ((R(i, 1013) * 1400 + t * v) % 1400) - 160, s = 18 + R(i, 1014) * 22; ctx.globalAlpha = (0.14 + R(i, 1015) * 0.14) * A; ctx.drawImage(tintDot('#eef3ff'), x - s, y - s, s * 2, s * 2); }
  ctx.restore();
}
function xs8t_d3scene(ctx, t) {
  const T = XS8T_3, M = XS8T_M3, B = T.boom, n = msgLen() || 6, A = eo(lin(t, 0, 0.4));
  const pk = decay(t, [[B, 1], [T.title, 0.6]], 8), cardHit = t >= T.card ? Math.exp(-(t - T.card) * 9) : 0;
  ctx.save(); ctx.globalAlpha = A;
  ctx.drawImage(xs8t_sky(), 0, 0);
  ctx.save(); shakeAt(ctx, t, cardHit * 10 + pk * 20);
  xs8t_twinkleIn(ctx, t, 22, 0, 0, W, 600, A, 31);
  xs8t_d3orbit(ctx, t, true);
  const pulse = decay(t, [[T.moon, 0.8], [B, 1]], 3) + 0.08 * Math.sin(t * 1.7);
  xs8t_moonAt(ctx, M, lin(t, 0.05, 0.5), pulse);
  if (t >= T.moon - 0.05 && t < T.moon + 0.8) { const q = lin(t, T.moon - 0.05, T.moon + 0.8); star4(ctx, M.x - 30, M.y - 10, 50 + 140 * eo(q), '#fffaf0', Math.sin(q * Math.PI) * 0.9); }
  xs8t_d3orbit(ctx, t, false);
  ctx.drawImage(xs8t_land(), 0, 520);
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (const [i, h] of XS8T_HOUSES.entries()) { ctx.globalAlpha = (0.25 + 0.15 * Math.sin(t * (2 + i) + i * 2)) * A; ctx.drawImage(tintDot('#ffb860'), h.x - 34 * h.s, h.y - 46 * h.s, 68 * h.s, 52 * h.s); } ctx.restore();
  for (let i = 0; i < 30; i++) { const ph = (t * (0.45 + R(i, 981) * 0.6) + R(i, 982)) % 1, s = Math.sin(ph * Math.PI) - 0.3; if (s <= 0) continue; star4(ctx, M.x + (R(i, 983) - 0.5) * (i % 3 ? 640 : 2100), 930 + R(i, 984) * 140, 3 + s * 13, '#ffffff', s * 1.3 * A); }
  xs8t_d3gifts(ctx, t);
  const t0 = xs8t_treeImg(0); if (t0) for (const [x, y, h] of [[30, 1150, 700], [1900, 1160, 740]]) ctx.drawImage(t0, x - h / 3, y - h, h * 2 / 3, h);
  // first pass: the wide sweep, close to the camera (in front of the near trees)
  const S = xs8t_aim(xs8t_d3raw, t);
  xs8t_dust(ctx, t, (te) => xs8t_aim(xs8t_d3raw, te), T.sweep0, T.sweep1, { n: 90, dt: 0.014, life: 1.2 });
  if (S) xs8t_teamAt(ctx, S, 1);
  ctx.restore();
  xs8t_d3snow(ctx, t, A);
  // screen layer: climax burst (behind the card), card, the returning team and gathering stardust, amount, title
  xs8t_d3boom(ctx, t);
  const ck = lin(t, T.card, T.card + 0.46);
  if (ck > 0) { ctx.save(); const s = 1 + pk * 0.012; ctx.translate(XS8T_C3.x, XS8T_C3.y); ctx.scale(s, s); ctx.translate(-XS8T_C3.x, -XS8T_C3.y); xs8t_d3card(ctx, t, ck, n * lin(t, T.type0, T.type1), ck >= 1 && t >= T.type1); ctx.restore(); }
  const Sb = xs8t_aim(xs8t_d3back, t);
  xs8t_dust(ctx, t, (te) => xs8t_aim(xs8t_d3back, te), T.back, T.back + 1.3, { n: 70, dt: 0.014, life: 1.0 });
  if (Sb) xs8t_teamAt(ctx, Sb, clamp((t - T.back) * 5));
  xs8t_d3gather(ctx, t);
  if (t >= T.title - 0.05) xs8t_glow(ctx, '#ff8aa0', XS8T_TT3.x, XS8T_TT3.y, 1100, 300, (0.28 + 0.08 * Math.sin(t * 3)) / 0.9);
  xs8t_amount(ctx, t, XS8T_AM3.x, XS8T_AM3.y, B, { s: 0.84, maxW: 960, gw: 980, gh: 280, ring: 850, shards: 30, depth: 9, big: 2.5, beat: pk * 0.04 });
  heroTitle(ctx, t, XS8T_TT3.x, XS8T_TT3.y, lin(t, T.title, T.title + 0.2), { maxW: 1020, s: 0.86, rot: -0.035, depth: 14, pk: pk + 0.1 + 0.1 * Math.sin(t * 3.1), ext: ['#5a1020', '#7c1a30'] });
  if (t >= T.title) ringBurst(ctx, XS8T_TT3.x, XS8T_TT3.y, t - T.title - 0.08, { r0: 90, r1: 950, sq: 0.4, w: 30, dur: 0.5, col: '#ffd6de' });
  ctx.restore();
  if (t >= B && t < B + 0.45) { flash(ctx, (1 - lin(t, B, B + 0.13)) * 0.75, '#fffaf0'); ctx.save(); ctx.globalCompositeOperation = 'lighter'; flash(ctx, (1 - lin(t, B, B + 0.45)) * 0.2, '#ffd9a0'); ctx.restore(); }
  if (t >= T.card && t < T.card + 0.12) flash(ctx, (1 - lin(t, T.card, T.card + 0.12)) * 0.15, '#fff3c8');
}
function v2Xs8tD3(ctx, t) { runV2(ctx, t, { T: 1e9, exit: 0.55, exitKind: 'iris', pre: xs8t_d3scene }); }

VARS.d1[8] = { name: '降落\u5098禮物', fn: v2Xs8tD1, dur: XS8T_1.dur };
VARS.d2[8] = { name: '\u6708夜雪\u6a47', fn: v2Xs8tD2, dur: XS8T_2.dur };
VARS.d3[8] = { name: '禮物雨', fn: v2Xs8tD3, dur: XS8T_3.dur };

// ======================= donation d1 / d2 / d3, theme 9: tree lighting (same theme as 61_d4_xmas_tree.js) =======================
// Each tier is "something dark lights up", growing with the amount:
//   d1 (5 s)   bottom-left corner: a snowy fir branch slides in with a gift tag on two cords. One bell (0.55 s): the bulbs on
//              the branch and the tag light up; name on the ribbon, message types in, amount pops on the tag (2.34 s).
//   d2 (6.5 s) bottom third: a string of lights with the message card and a red amount tag is pulled in from the left
//              (cards swing as it stops). A spark runs along the wire lighting the bulbs one by one (1.2 -> 2.8 s);
//              climax on 2.8 s: every bulb flares, the amount tag lights. Then the lights chase while viewers read.
//   d3 (8 s)   stream dimmed, a half-size tree on the right is lit ring by ring (1.0 / 1.6 / 2.2 / 2.8 s), the light runs
//              up to the star, which ignites on 3.4 s (small flash, rays, sparks); title 3.5 s, amount bell 3.8 s.
// Audio: tools/alert-show/synthesize-xmas-tiers-9.py (O Tannenbaum), cue times are the same numbers as below.
// Comments stay ASCII (every non-ASCII character in src/ is checked against the stage font subset).
// Self-contained: every top-level name starts with xt9t_ / XT9T_; the illustrations are the xmas9_* assets of the d4.
const XT9T_T = {
  d1: { dur: 5.0, ring: 0.55, type0: 0.75, type1: 2.2, amt: 2.34, beat: 0.36, end: 3.42 },
  d2: { dur: 6.5, pull: 1.05, light0: 1.2, top: 2.8, type0: 1.6, type1: 2.75, beat: 0.4 },
  d3: { dur: 8.0, card: 0.45, cues: [1.0, 1.6, 2.2, 2.8], charge: 2.85, boom: 3.4, title: 3.5, amount: 3.8, type0: 1.05, type1: 3.0, beat: 0.4 },
};
const XT9T_COLS = ['#ffd36e', '#ff7486', '#fff0cc', '#9cf0c8', '#ffab5e'];
const xt9t_img = {};
let xt9t_imgN = 0;
for (const k of ['tree', 'topstar', 'bauble', 'gingerbread', 'snowflake', 'stocking', 'star', 'gift']) load(`assets/xmas9_${k}.webp`).then((im) => { if (im) { xt9t_img[k] = im; xt9t_imgN++; } });

// ---------- shared pieces ----------
function xt9t_holly(x, hx, hy, s, flip) {   // two leaves and three berries
  for (const [a, l] of [[-0.5, 1], [0.55, 0.9]]) {
    x.save(); x.translate(hx, hy); x.scale(flip ? -s : s, s); x.rotate(a); x.scale(l, l);
    const lg = x.createLinearGradient(0, -14, 0, 14); lg.addColorStop(0, '#5fae6e'); lg.addColorStop(1, '#22603e'); x.fillStyle = lg;
    x.beginPath(); x.moveTo(0, 0); x.bezierCurveTo(14, -16, 34, -14, 52, -4); x.lineTo(46, 2); x.bezierCurveTo(34, 12, 14, 12, 0, 0); x.fill();
    x.strokeStyle = 'rgba(220,255,210,0.55)'; x.lineWidth = 1.6; x.beginPath(); x.moveTo(4, 0); x.quadraticCurveTo(26, -3, 46, -2); x.stroke(); x.restore();
  }
  for (const [bx, by] of [[-4, -8], [8, -4], [0, 6]]) { const bg = x.createRadialGradient(hx + bx * s - 2, hy + by * s - 3, 1, hx + bx * s, hy + by * s, 8 * s); bg.addColorStop(0, '#ff9aa0'); bg.addColorStop(0.5, '#d8283e'); bg.addColorStop(1, '#7a0e22'); x.fillStyle = bg; x.beginPath(); x.arc(hx + bx * s, hy + by * s, 7 * s, 0, 7); x.fill(); }
}
function xt9t_darken(src, col) {   // night copy of a cached layer
  const c = mk(src.width, src.height), x = c.getContext('2d'); x.drawImage(src, 0, 0); x.globalCompositeOperation = 'source-atop'; x.fillStyle = col; x.fillRect(0, 0, c.width, c.height); return c;
}
const xt9t_cards = new Map();
function xt9t_card(w, h) {   // gift-tag paper with frame, holly, two eyelets and a red ribbon across the top (text goes on per frame)
  const key = w + 'x' + h; if (xt9t_cards.has(key)) return xt9t_cards.get(key);
  const pad = 60, c = mk(w + pad * 2, h + pad * 2), x = c.getContext('2d');
  x.translate(pad + w / 2, pad + h / 2);
  x.save(); x.shadowColor = 'rgba(16,4,18,0.55)'; x.shadowBlur = 26; x.shadowOffsetY = 14; x.beginPath(); x.roundRect(-w / 2, -h / 2, w, h, 22); x.fillStyle = '#efd9b4'; x.fill(); x.restore();
  const pg = x.createLinearGradient(0, -h / 2, 0, h / 2); pg.addColorStop(0, '#fffaf0'); pg.addColorStop(0.6, '#fbefd8'); pg.addColorStop(1, '#f1dcb8');
  x.beginPath(); x.roundRect(-w / 2, -h / 2, w, h, 22); x.fillStyle = pg; x.fill();
  x.save(); x.clip(); for (let i = 0; i < w * h / 300; i++) { x.fillStyle = i % 2 ? 'rgba(150,110,60,0.06)' : 'rgba(255,255,255,0.25)'; x.fillRect(-w / 2 + R(i, 1961) * w, -h / 2 + R(i, 1962) * h, 1.5, 1.5); } x.restore();
  x.strokeStyle = '#d6a75a'; x.lineWidth = 4; x.beginPath(); x.roundRect(-w / 2 + 12, -h / 2 + 12, w - 24, h - 24, 16); x.stroke();
  x.strokeStyle = 'rgba(214,167,90,0.55)'; x.lineWidth = 1.5; x.setLineDash([6, 6]); x.beginPath(); x.roundRect(-w / 2 + 21, -h / 2 + 21, w - 42, h - 42, 11); x.stroke(); x.setLineDash([]);
  xt9t_holly(x, -w / 2 + 40, h / 2 - 36, 0.8, false); xt9t_holly(x, w / 2 - 40, h / 2 - 36, 0.8, true);
  for (const d of [-1, 1]) { x.fillStyle = '#c79744'; x.beginPath(); x.arc(d * (w / 2 - 34), -h / 2 + 34, 11, 0, 7); x.fill(); x.fillStyle = '#5a3a24'; x.beginPath(); x.arc(d * (w / 2 - 34), -h / 2 + 34, 5, 0, 7); x.fill(); }
  const ry = -h / 2 + 4, rw = Math.min(w - 170, 720);
  for (const d of [-1, 1]) { x.fillStyle = '#7e1a2e'; x.beginPath(); x.moveTo(d * (rw / 2 - 26), ry - 26); x.lineTo(d * (rw / 2 + 50), ry - 22); x.lineTo(d * (rw / 2 + 31), ry + 4); x.lineTo(d * (rw / 2 + 50), ry + 31); x.lineTo(d * (rw / 2 - 26), ry + 28); x.fill(); }
  const rg = x.createLinearGradient(0, ry - 33, 0, ry + 33); rg.addColorStop(0, '#f2566a'); rg.addColorStop(0.5, '#cc2a44'); rg.addColorStop(1, '#9a1830');
  x.save(); x.shadowColor = 'rgba(60,0,20,0.45)'; x.shadowBlur = 9; x.shadowOffsetY = 4; x.beginPath(); x.roundRect(-rw / 2, ry - 33, rw, 66, 11); x.fillStyle = rg; x.fill(); x.restore();
  x.strokeStyle = '#ffd98e'; x.lineWidth = 2.2; x.beginPath(); x.moveTo(-rw / 2 + 9, ry - 25); x.lineTo(rw / 2 - 9, ry - 25); x.moveTo(-rw / 2 + 9, ry + 25); x.lineTo(rw / 2 - 9, ry + 25); x.stroke();
  x.fillStyle = 'rgba(255,255,255,0.18)'; x.fillRect(-rw / 2 + 6, ry - 29, rw - 12, 14);
  const out = { c, dark: xt9t_darken(c, 'rgba(14,20,52,0.78)'), pad, w, h, rw };
  xt9t_cards.set(key, out); return out;
}
// card text: name on the ribbon, message in the middle, optional amount at the bottom; lit = 0..1 fades text in
function xt9t_cardText(ctx, t, C, o) {
  const { w, h } = C, done = o.done, n = msgLen();
  nwFitDraw(ctx, P.name, P.name, 0, -h / 2 + 4, C.rw - 60, nwFont(o.nameF), '#fff8ea', 'center', done ? 'name' : null);
  const fam = nwFont(10).split('px ')[1], rev = n ? n * lin(t, o.type0, o.type1) : undefined;
  if (P.msg) drawMsg(ctx, P.msg, 0, o.my, o.mw, o.mh, { max: o.max, min: o.min, fill: '#4b2230', fam, reveal: rev, box: done && rev >= n });
  else { ctx.save(); ctx.globalAlpha *= lin(t, o.type0, o.type0 + 0.3); nwFitDraw(ctx, LX('thanks'), LX('thanks'), 0, o.my, o.mw - 40, nwFont(o.max + 8), '#4b2230', 'center', done ? 'msg' : null); ctx.restore(); }
}
const xt9t_amts = new Map();
function xt9t_amtImg(font, mw) {   // gold amount text with a warm glow, drawn once per text/size
  const key = [curLang(), P.amountText, font, mw].join('|'); if (xt9t_amts.has(key)) return xt9t_amts.get(key);
  const px = parseFloat(font.match(/(\d+)px/)[1]), c = mk(mw + px * 1.2, px * 2), x = c.getContext('2d'); x.translate(c.width / 2, c.height / 2);
  x.save(); x.shadowColor = 'rgba(255,170,60,0.9)'; x.shadowBlur = px * 0.25; fitText(x, P.amountText, 0, 0, mw, font, '#4a1006', '#4a1006', px * 0.22, 'center'); x.restore();
  fitText(x, P.amountText, 0, 0, mw, font, '#fff', '#fff', px * 0.1, 'center');
  const gg = x.createLinearGradient(0, -px * 0.44, 0, px * 0.44); gg.addColorStop(0, '#fffdf0'); gg.addColorStop(0.42, '#ffe07a'); gg.addColorStop(0.58, '#ffb22e'); gg.addColorStop(1, '#ff8a1e');
  fitText(x, P.amountText, 0, 0, mw, font, gg, null, 0, 'center');
  x.font = font; const out = { c, w: Math.min(mw, x.measureText(P.amountText).width), px };
  if (xt9t_amts.size > 12) xt9t_amts.clear(); xt9t_amts.set(key, out); return out;
}
function xt9t_amount(ctx, x, y, font, mw, k, done, rot = 0) {
  if (k <= 0 || !P.amountText) return; const A = xt9t_amtImg(font, mw), s = k < 1 ? eback(k, 2.6) : 1;
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s); ctx.drawImage(A.c, -A.c.width / 2, -A.c.height / 2); ctx.restore();
  if (done) dbgBoxC(ctx, 'text', 'amount', x, y, A.w, A.px, rot);
}
function xt9t_pill(ctx, x, y, k, o = {}) {   // small title on a red ribbon with holly (d1, d2)
  if (k <= 0) return; const s = (k < 1 ? eback(k, 2.2) : 1) * (o.s ?? 1), font = titleFont(CFG.title).replace('200px', (o.px ?? 58) + 'px');
  ctx.save(); ctx.translate(x, y); ctx.rotate(o.rot ?? -0.04); ctx.scale(s, s);
  ctx.font = font; const tw = Math.min(o.maxW ?? 600, ctx.measureText(CFG.title).width), hh = (o.px ?? 58) * 0.72;
  const rg = ctx.createLinearGradient(0, -hh, 0, hh); rg.addColorStop(0, '#f04a60'); rg.addColorStop(0.55, '#c8223e'); rg.addColorStop(1, '#8e1430');
  ctx.save(); ctx.shadowColor = 'rgba(30,0,10,0.5)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 6; ctx.beginPath(); ctx.roundRect(-22, -hh, tw + 70, hh * 2, 18); ctx.fillStyle = rg; ctx.fill(); ctx.restore();
  ctx.strokeStyle = '#ffd98e'; ctx.lineWidth = 4; ctx.beginPath(); ctx.roundRect(-22, -hh, tw + 70, hh * 2, 18); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,217,142,0.5)'; ctx.lineWidth = 1.5; ctx.setLineDash([5, 5]); ctx.beginPath(); ctx.roundRect(-14, -hh + 8, tw + 54, hh * 2 - 16, 12); ctx.stroke(); ctx.setLineDash([]);
  xt9t_holly(ctx, tw + 44, -hh + 2, 0.62, true);
  fitText(ctx, CFG.title, 4, 3, o.maxW ?? 600, font, '#fff7e2', '#5a0418', 9, 'left');
  if (k >= 1) dbgBox(ctx, 'text', 'title', -22, -hh, tw + 48, hh);
  ctx.restore();
}
function xt9t_bulb(ctx, x, y, col, a, r) {   // one lit bulb: halo + core (call inside a 'lighter' block)
  if (a <= 0) return;
  ctx.globalAlpha = clamp(a * 0.55); ctx.drawImage(tintDot(col), x - r, y - r, r * 2, r * 2);
  ctx.globalAlpha = clamp(a); ctx.drawImage(tintDot(col), x - 9, y - 9, 18, 18); ctx.drawImage(glowDot(), x - 6, y - 6, 12, 12);
}
function xt9t_glass(x, px, py, s = 1) {   // unlit bulb (baked into the cached layers)
  x.fillStyle = 'rgba(70,70,60,0.85)'; x.fillRect(px - 2.5 * s, py - 9 * s, 5 * s, 5 * s); x.fillStyle = 'rgba(210,220,200,0.8)'; x.beginPath(); x.ellipse(px, py, 4.6 * s, 6.2 * s, 0, 0, 7); x.fill();
}
function xt9t_snow(ctx, t, n, seed, x0, y0, w, h, size, sp, a, col) {
  ctx.save(); ctx.fillStyle = col; ctx.globalAlpha = a; ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const x = x0 + (((R(i, seed) * w + Math.sin(t * 0.9 + i) * 20 + t * 14) % w) + w) % w, y = y0 + (R(i, seed + 1) * h + t * sp * (0.7 + R(i, seed + 2) * 0.6)) % h, r = size * (0.6 + R(i, seed + 3) * 0.8);
    ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 7);
  }
  ctx.fill(); ctx.restore();
}
function xt9t_sparks(ctx, x, y, d, n, seed, v0, v1, size, dur = 0.9, sq = 0.7) {   // star sparks thrown out from a point
  if (d < 0 || d > dur) return; const q = d / dur;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let k = 0; k < n; k++) { const ang = R(k, seed) * Math.PI * 2, v = v0 + R(k, seed + 1) * (v1 - v0);
    star4(ctx, x + Math.cos(ang) * v * eo(q), y + Math.sin(ang) * v * eo(q) * sq + 40 * q * q, size * (0.5 + R(k, seed + 2)) * (1 - q), k % 3 ? '#fff4c8' : '#ffd36e', 1 - q); }
  ctx.restore();
}
// damped pendulum driven by the sideways acceleration of its hanging point; returns phi(t) from a cached table
const xt9t_swings = new Map();
function xt9t_swing(key, dur, posX, w0, damp, gain) {
  let tb = xt9t_swings.get(key);
  if (!tb) {
    tb = []; const dt = 1 / 240; let ph = 0, v = 0;
    const acc = (t) => t < 0.02 ? 0 : (posX(t + dt) - 2 * posX(t) + posX(t - dt)) / (dt * dt);
    for (let i = 0; i <= dur * 240 + 2; i++) { const t = i * dt; tb.push(ph); const a = -w0 * w0 * Math.sin(ph) - damp * v - gain * acc(t) * Math.cos(ph); v += a * dt; ph += v * dt; }
    xt9t_swings.set(key, tb);
  }
  return (t) => tb[Math.max(0, Math.min(tb.length - 1, Math.round(t * 240)))];
}

function xt9t_needles(x, pts) {   // fir needles in five layers (dark back -> light front tips), one path per layer
  const layers = [['#14352a', 1.15, 3.6], ['#1f4d37', 1.0, 3.2], ['#2f6e4a', 0.82, 2.8], ['#4e9466', 0.6, 2.4], ['#86c494', 0.3, 2]];
  x.lineCap = 'round';
  layers.forEach(([col, lk, lw], li) => {
    x.strokeStyle = col; x.lineWidth = lw; x.beginPath();
    for (const [px, py, ang, size, under, seed] of pts) for (const side of [-1, 1]) for (let k = 0; k < 2; k++) {
      const down = Math.sin(ang + side * 1.0) > 0.35, a = ang + side * (0.7 + k * 0.38 + (R(seed + k * 5 + side, 1971 + li) - 0.5) * 0.3);
      let l = size * lk * (0.75 + R(seed + k + side * 3, 1972 + li) * 0.5); if (down && !under) l *= 0.5;
      const o = li >= 3 ? l * 0.55 : 0;
      x.moveTo(px + Math.cos(a) * o, py + Math.sin(a) * o); x.lineTo(px + Math.cos(a) * (o + l), py + Math.sin(a) * (o + l));
    }
    x.stroke();
  });
}

// =============== d1: branch + gift tag (bottom-left corner) ===============
const XT9T_D1 = { bx: -30, by: 520, card: { x: 384, y: 880, w: 640, h: 320 }, title: [56, 552] };
const XT9T_D1BULB = [0.1, 0.23, 0.36, 0.5, 0.63, 0.77, 0.9];
function xt9t_stem(u) {   // branch stem in branch-local coords (canvas 880 x 330), u = 0 at the left edge
  const ax = 0, ay = 150, cx = 430, cy = 114, bx = 840, by = 176, x = (1 - u) * (1 - u) * ax + 2 * u * (1 - u) * cx + u * u * bx, y = (1 - u) * (1 - u) * ay + 2 * u * (1 - u) * cy + u * u * by;
  const tx = 2 * (1 - u) * (cx - ax) + 2 * u * (bx - cx), ty = 2 * (1 - u) * (cy - ay) + 2 * u * (by - cy), l = Math.hypot(tx, ty);
  return [x, y, tx / l, ty / l];
}
let xt9t_brC = null;
function xt9t_branch() {   // snowy fir branch with unlit bulbs and a bauble, plus its night copy
  if (xt9t_brC && xt9t_brC.n === xt9t_imgN) return xt9t_brC;
  const c = mk(880, 330), x = c.getContext('2d');
  x.lineCap = 'round';
  // a fir branch: woody stem, side twigs, then layers of needles (dark back, mid, light front tips); needles under the
  // stem stay short so they do not cover the ribbon of the tag hanging below
  const twigs = [[0.12, -1, 120], [0.3, -1, 150], [0.47, -1, 120], [0.64, -1, 140], [0.8, -1, 110], [0.93, 1, 80], [0.38, 1, 60], [0.72, 1, 55]];
  const runs = [];   // [x, y, dx, dy, len, size, under]
  for (const [u, side, len] of twigs) { const [sx, sy, tx, ty] = xt9t_stem(u), a = Math.atan2(ty, tx) + side * 0.6; runs.push([sx, sy, Math.cos(a), Math.sin(a), len, 34, side > 0]); }
  x.strokeStyle = '#4a3020'; x.lineWidth = 10; x.beginPath(); for (let i = 0; i <= 30; i++) { const [sx, sy] = xt9t_stem(i / 30); if (i) x.lineTo(sx, sy); else x.moveTo(sx, sy); } x.stroke();
  for (const [sx, sy, dx, dy, len] of runs) { x.lineWidth = 5; x.beginPath(); x.moveTo(sx, sy); x.lineTo(sx + dx * len, sy + dy * len); x.stroke(); }
  const pts = [];   // needle fans: [x, y, direction, size, allow long needles downwards, seed]
  for (let i = 0; i < 150; i++) { const u = i / 149, [sx, sy, tx, ty] = xt9t_stem(u); pts.push([sx, sy, Math.atan2(ty, tx), 46 * (1 - u * 0.35), false, i * 3]); }
  runs.forEach(([sx, sy, dx, dy, len, size, under], r) => { const n = Math.round(len / 7), ang = Math.atan2(dy, dx); for (let i = 0; i < n; i++) { const u = i / (n - 1); pts.push([sx + dx * len * u, sy + dy * len * u, ang, size * (1 - u * 0.5), under, 500 + r * 40 + i]); } });
  xt9t_needles(x, pts);
  // a few clumps of snow resting on top
  for (const [u, r] of [[0.06, 20], [0.2, 26], [0.36, 22], [0.53, 28], [0.69, 22], [0.84, 18]]) {
    const [sx, sy, tx, ty] = xt9t_stem(u), cy = sy - 18, sg = x.createLinearGradient(0, cy - r * 0.7, 0, cy + r * 0.5);
    sg.addColorStop(0, '#ffffff'); sg.addColorStop(0.6, '#eef3ff'); sg.addColorStop(1, '#b9c8ea'); x.fillStyle = sg;
    x.save(); x.translate(sx, cy); x.rotate(Math.atan2(ty, tx)); x.beginPath(); x.ellipse(0, 0, r * 1.5, r * 0.55, 0, 0, 7); x.ellipse(-r * 0.8, 3, r * 0.8, r * 0.42, 0, 0, 7); x.ellipse(r * 0.9, 2, r * 0.75, r * 0.4, 0, 0, 7); x.fill(); x.restore();
  }
  // wire + unlit bulbs hanging just under the stem
  x.strokeStyle = 'rgba(40,40,30,0.75)'; x.lineWidth = 2.4; x.beginPath();
  for (let i = 0; i <= 40; i++) { const u = 0.04 + 0.92 * i / 40, [sx, sy] = xt9t_stem(u); const yy = sy + 16 + 6 * Math.sin(u * Math.PI * 6.5); if (i) x.lineTo(sx, yy); else x.moveTo(sx, yy); }
  x.stroke();
  const bulbs = XT9T_D1BULB.map((u) => { const [sx, sy] = xt9t_stem(u); return [sx, sy + 26 + 6 * Math.sin(u * Math.PI * 6.5)]; });
  for (const [px, py] of bulbs) xt9t_glass(x, px, py, 1.5);
  const bb = xt9t_img.bauble; if (bb) { const [sx, sy] = xt9t_stem(0.97); x.strokeStyle = '#c79744'; x.lineWidth = 2; x.beginPath(); x.moveTo(sx, sy); x.lineTo(sx, sy + 70); x.stroke(); drawImg(x, bb, sx, sy + 112, 92, 0.05); }
  return (xt9t_brC = { n: xt9t_imgN, c, dark: xt9t_darken(c, 'rgba(12,18,48,0.7)'), bulbs });
}
function xt9t_d1(ctx, t) {
  const T = XT9T_T.d1, D = T.dur, inK = eback(lin(t, 0, 0.42), 1.25), out = ei(lin(t, D - 0.5, D - 0.05)), ring = T.ring, lit = eo(lin(t, ring, ring + 0.28));
  const pk = decay(t, [[ring, 1], [T.amt, 0.6]], 9), bt = t > T.end ? 0 : beatK(t, 0.9, T.beat * 3);
  const L = XT9T_D1, C = L.card, B = xt9t_branch();
  ctx.save(); ctx.translate(-(1 - inK) * 860 - out * 860, 0);
  // soft shade in the corner so the tag reads on any stream; warm glow once lit
  ctx.save(); const sh = ctx.createRadialGradient(360, 900, 60, 360, 900, 720); sh.addColorStop(0, 'rgba(8,10,30,0.55)'); sh.addColorStop(1, 'rgba(8,10,30,0)'); ctx.fillStyle = sh; ctx.fillRect(-200, 360, 1300, 800); ctx.restore();
  if (lit > 0) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.32 * lit + 0.25 * pk; ctx.drawImage(tintDot('#ffb860'), C.x - 520, C.y - 360, 1040, 680); ctx.restore(); }
  ringBurst(ctx, C.x, C.y - 120, t - ring, { r0: 60, r1: 520, sq: 0.45, w: 22, dur: 0.6, rot: 0, col: 'rgba(255,214,140,0.85)' });
  // tag on two cords (drawn before the branch so the knots hide in the needles)
  const sw = t - 0.38, swing = sw > 0 ? 0.045 * Math.exp(-sw * 2.2) * Math.sin(sw * 7.5) : 0, bump = decay(t, [[ring, 1]], 7) * Math.sin((t - ring) * 22) * 0.015;
  const rot = swing + bump + 0.008 * Math.sin(t * 1.3), CC = xt9t_card(C.w, C.h), top = C.y - C.h / 2;
  ctx.save(); ctx.translate(C.x, top); ctx.rotate(rot);
  ctx.strokeStyle = '#b8862e'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  for (const d of [-1, 1]) { const ex = d * (C.w / 2 - 34), ey = 34, [sx, sy] = xt9t_stem(d < 0 ? 0.13 : 0.86), ax = L.bx + sx - C.x, ay = L.by + sy - top; ctx.save(); ctx.rotate(-rot); ctx.beginPath(); ctx.moveTo(Math.cos(rot) * ex - Math.sin(rot) * ey, Math.sin(rot) * ex + Math.cos(rot) * ey); ctx.lineTo(ax, ay); ctx.stroke(); ctx.restore(); }
  ctx.translate(0, C.h / 2); const s = 1 + pk * 0.02 + bt * 0.006; ctx.scale(s, s);
  if (lit < 1) ctx.drawImage(CC.dark, -C.w / 2 - CC.pad, -C.h / 2 - CC.pad);
  if (lit > 0) { ctx.save(); ctx.globalAlpha *= lit; ctx.drawImage(CC.c, -C.w / 2 - CC.pad, -C.h / 2 - CC.pad);
    const done = inK >= 1 && out <= 0 && t > T.amt + 0.3;
    xt9t_cardText(ctx, t, CC, { nameF: 40, type0: T.type0, type1: T.type1, my: -28, mw: C.w - 110, mh: C.h - 150, max: 40, min: 19, done });
    xt9t_amount(ctx, 0, C.h / 2 - 50, "62px 'Dela Gothic One', 'Noto Sans TC'", C.w - 230, lin(t, T.amt - 0.04, T.amt + 0.22), done, -0.02);
    ctx.restore(); }
  ctx.restore();
  // branch: night copy, then the lit copy on the bell
  ctx.save(); ctx.translate(L.bx, L.by + bt * 2);
  if (lit < 1) ctx.drawImage(B.dark, 0, 0);
  if (lit > 0) { ctx.save(); ctx.globalAlpha *= lit; ctx.drawImage(B.c, 0, 0); ctx.restore(); }
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  B.bulbs.forEach(([bx, by], i) => { const d = t - ring - i * 0.03; if (d < 0) return; const pop = Math.exp(-d * 5), tw = 0.8 + 0.2 * Math.sin(t * 3.4 + i * 1.9);
    xt9t_bulb(ctx, bx, by, XT9T_COLS[i % 5], clamp(d / 0.05) * Math.min(1.5, tw + pop), 46 + pop * 34); });
  ctx.restore();
  for (let i = 0; i < B.bulbs.length; i += 2) xt9t_sparks(ctx, B.bulbs[i][0], B.bulbs[i][1], t - ring, 7, 1980 + i * 11, 40, 150, 11, 0.8);
  ctx.restore();
  // amount sparkle, title, falling snow in the corner
  if (t > T.amt) xt9t_sparks(ctx, C.x, C.y + C.h / 2 - 50, t - T.amt, 18, 1990, 120, 330, 14, 1.0, 0.45);
  xt9t_pill(ctx, L.title[0], L.title[1], lin(t, ring - 0.05, ring + 0.17), { maxW: 520, s: 1 + bt * 0.02 });
  if (lit > 0) { sparkleField(ctx, t * 0.8, 5, 40, 560, 800, 690, 0.6 * lit, ['#fff', '#ffe6a8']); sparkleField(ctx, t * 0.8 + 0.5, 3, 716, 700, 860, 1040, 0.6 * lit, ['#fff', '#ffe6a8']); }
  xt9t_snow(ctx, t, 26, 2001, -20, 460, 820, 640, 2.4, 50, 0.7, '#f2f5ff');
  ctx.restore();
}

// =============== d2: a string of lights pulled in from the left ===============
const XT9T_D2 = { y: 640, hang: [-2350, -1890, -1430, -970, -510, -50, 410, 830, 1250, 1600, 1990], card: { x: 830, y: 862, w: 1000, h: 296, l: 72 }, tag: { x: 1600, y: 790, w: 410, h: 150, l: 50 }, title: [338, 574] };
const xt9t_d2off = (t) => (1 - eo(lin(t, 0, XT9T_T.d2.pull))) * 2400;
function xt9t_wy(x) {
  const H_ = XT9T_D2.hang; let i = 0; while (i < H_.length - 2 && x > H_[i + 1]) i++;
  const a = H_[i], b = H_[i + 1], u = clamp((x - a) / (b - a)); return XT9T_D2.y + 0.085 * (b - a) * 4 * u * (1 - u) - (i % 2 ? 6 : 0) * Math.sin(u * Math.PI);
}
let xt9t_wireC = null;
function xt9t_wire() {   // the whole wire (x from -2400 to 2000) with unlit bulbs, cached, plus bulb list
  if (xt9t_wireC) return xt9t_wireC;
  const x0 = -2420, c = mk(4440, 140), x = c.getContext('2d'), oy = XT9T_D2.y - 50, bulbs = [];
  x.lineCap = 'round';
  for (const [col, lw] of [['rgba(30,34,26,0.85)', 4], ['rgba(120,130,90,0.55)', 1.6]]) { x.strokeStyle = col; x.lineWidth = lw; x.beginPath(); for (let px = -2400; px <= 2010; px += 10) { const py = xt9t_wy(px) - oy; if (px === -2400) x.moveTo(px - x0, py); else x.lineTo(px - x0, py); } x.stroke(); }
  const pts = []; for (let px = -2400; px <= 2010; px += 7) { const a = Math.atan2(xt9t_wy(px + 4) - xt9t_wy(px - 4), 8) + (px % 14 ? 0 : Math.PI); pts.push([px - x0, xt9t_wy(px) - oy, a, 20, true, px]); }
  xt9t_needles(x, pts);
  let i = 0; for (let px = -2380; px <= 1980; px += 46) { const py = xt9t_wy(px) + 16; bulbs.push([px, py, XT9T_COLS[i % 5], i]); xt9t_glass(x, px - x0, py - oy, 1.5); i++; }
  return (xt9t_wireC = { c, x0, oy, bulbs });
}
let xt9t_tagC = null;
function xt9t_tag() {   // red velvet amount tag
  if (xt9t_tagC) return xt9t_tagC; const { w, h } = XT9T_D2.tag, pad = 40, c = mk(w + pad * 2, h + pad * 2), x = c.getContext('2d'); x.translate(pad + w / 2, pad + h / 2);
  const shape = () => { x.beginPath(); x.moveTo(-w / 2 + 40, -h / 2); x.lineTo(w / 2 - 40, -h / 2); x.lineTo(w / 2, -h / 2 + 40); x.lineTo(w / 2, h / 2 - 16); x.quadraticCurveTo(w / 2, h / 2, w / 2 - 16, h / 2); x.lineTo(-w / 2 + 16, h / 2); x.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - 16); x.lineTo(-w / 2, -h / 2 + 40); x.closePath(); };
  x.save(); x.shadowColor = 'rgba(20,0,8,0.55)'; x.shadowBlur = 20; x.shadowOffsetY = 10; shape(); const g2 = x.createLinearGradient(0, -h / 2, 0, h / 2); g2.addColorStop(0, '#e03c52'); g2.addColorStop(0.6, '#b01c36'); g2.addColorStop(1, '#7c0e26'); x.fillStyle = g2; x.fill(); x.restore();
  x.strokeStyle = '#ffd98e'; x.lineWidth = 4; shape(); x.stroke();
  x.save(); x.translate(0, 0); x.scale((w - 22) / w, (h - 22) / h); x.strokeStyle = 'rgba(255,217,142,0.5)'; x.lineWidth = 1.6; x.setLineDash([5, 5]); shape(); x.stroke(); x.restore();
  x.fillStyle = '#c79744'; x.beginPath(); x.arc(0, -h / 2 + 22, 10, 0, 7); x.fill(); x.fillStyle = '#3a0a14'; x.beginPath(); x.arc(0, -h / 2 + 22, 4.5, 0, 7); x.fill();
  xt9t_holly(x, -w / 2 + 34, -h / 2 + 30, 0.6, false);
  return (xt9t_tagC = { c, dark: xt9t_darken(c, 'rgba(14,20,52,0.78)'), pad });
}
function xt9t_d2(ctx, t) {
  const T = XT9T_T.d2, D = T.dur, L = XT9T_D2, off = xt9t_d2off(t), up = 1 - eo5(lin(t, 0, 0.35)), out = ei(lin(t, D - 0.5, D - 0.05));
  const top = T.top, spark = t < T.light0 ? -1e9 : mixv(-40, 1990, lin(t, T.light0, top)), onAt = (px) => T.light0 + (top - T.light0) * (px + 40) / 2030;
  const pk = decay(t, [[top, 1], [top + 0.4, 0.3]], 8), bt = t > top ? beatK(t, top, T.beat * 3) : 0, ch = t > top + 0.2;
  const phiC = xt9t_swing('d2c', D, (q) => -xt9t_d2off(q), 6.2, 2.4, 0.0009)(t), phiT = xt9t_swing('d2t', D, (q) => -xt9t_d2off(q), 7.6, 2.6, 0.001)(t);
  ctx.save(); ctx.translate(0, (up + out) * 560);
  // lower-third shade; warm wash after the climax
  const hz = ctx.createLinearGradient(0, 500, 0, H); hz.addColorStop(0, 'rgba(8,10,34,0)'); hz.addColorStop(0.35, 'rgba(8,10,34,0.5)'); hz.addColorStop(1, 'rgba(8,10,34,0.8)'); ctx.fillStyle = hz; ctx.fillRect(-80, 500, W + 160, H - 420);
  const warm = t > T.light0 ? 0.25 * lin(t, T.light0, top) + 0.25 * lin(t, top, top + 0.3) + 0.25 * pk : 0;
  if (warm > 0) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = clamp(warm); ctx.translate(960, 860); ctx.scale(1, 0.32); ctx.drawImage(tintDot('#ffb05a'), -1100, -1100, 2200, 2200); ctx.restore(); }
  if (t > top) ringBurst(ctx, 960, L.y + 20, t - top, { r0: 100, r1: 1200, sq: 0.12, w: 14, dur: 0.6, rot: 0, col: 'rgba(255,220,150,0.5)' });
  ctx.save(); ctx.translate(-off, 0);
  const Wr = xt9t_wire(), lit = (px) => (t >= onAt(px) ? 1 : 0);
  // cords + card + tag hang under the wire
  const cardLit = eo(lin(t, onAt(L.card.x - L.card.w / 2 + 80), onAt(L.card.x - L.card.w / 2 + 80) + 0.3)), tagLit = eo(lin(t, top, top + 0.22));
  const C = L.card, CC = xt9t_card(C.w, C.h), dx = Math.sin(phiC) * C.l, dy = (1 - Math.cos(phiC)) * C.l, cx = C.x + dx, cy = C.y + dy;
  ctx.strokeStyle = '#b8862e'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  for (const d of [-1, 1]) { const ex = cx + d * (C.w / 2 - 34), ey = cy - C.h / 2 + 34, hx = C.x + d * (C.w / 2 - 34); ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(hx, xt9t_wy(hx) + 2); ctx.stroke(); }
  const G = L.tag, TG = xt9t_tag();
  ctx.beginPath(); ctx.moveTo(G.x, xt9t_wy(G.x) + 2); ctx.lineTo(G.x + Math.sin(phiT) * (G.l + 22), xt9t_wy(G.x) + Math.cos(phiT) * (G.l + 22)); ctx.stroke();
  ctx.drawImage(Wr.c, Wr.x0, Wr.oy);
  // card
  ctx.save(); ctx.translate(cx, cy); const s = 1 + pk * 0.015 + bt * 0.006; ctx.scale(s, s);
  if (cardLit < 1) ctx.drawImage(CC.dark, -C.w / 2 - CC.pad, -C.h / 2 - CC.pad);
  if (cardLit > 0) { ctx.save(); ctx.globalAlpha *= cardLit; ctx.drawImage(CC.c, -C.w / 2 - CC.pad, -C.h / 2 - CC.pad);
    xt9t_cardText(ctx, t, CC, { nameF: 44, type0: T.type0, type1: T.type1, my: 14, mw: C.w - 200, mh: C.h - 106, max: 44, min: 20, done: off < 1 && out <= 0 && t > top + 0.3 && Math.abs(phiC) < 0.05 });
    ctx.restore(); }
  ctx.restore();
  // amount tag (pivots on its cord)
  ctx.save(); ctx.translate(G.x, xt9t_wy(G.x) + 2); ctx.rotate(-phiT); ctx.translate(0, G.l + G.h / 2); const ts = 1 + 0.08 * decay(t, [[top, 1]], 6); ctx.scale(ts, ts);
  if (tagLit < 1) ctx.drawImage(TG.dark, -G.w / 2 - TG.pad, -G.h / 2 - TG.pad);
  if (tagLit > 0) { ctx.save(); ctx.globalAlpha *= tagLit; ctx.drawImage(TG.c, -G.w / 2 - TG.pad, -G.h / 2 - TG.pad); ctx.restore();
    xt9t_amount(ctx, 0, 12, "70px 'Dela Gothic One', 'Noto Sans TC'", G.w - 70, lin(t, top - 0.02, top + 0.22), off < 1 && out <= 0 && t > top + 0.3 && Math.abs(phiT) < 0.05); }
  ctx.restore();
  // bulbs
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const [px, py, col, i] of Wr.bulbs) {
    const sx = px - off; if (sx < -60 || sx > W + 60) continue;
    const d = t - onAt(px); if (d < 0) continue;
    const pop = Math.exp(-d * 5), chase = ch ? 0.55 + 0.45 * Math.pow(0.5 + 0.5 * Math.sin(t * 5 - i * 0.7), 2) : 0.85 + 0.15 * Math.sin(t * 3.1 + i * 1.7);
    xt9t_bulb(ctx, px, py, col, clamp(d / 0.05) * Math.min(1.6, chase + pop * 0.8 + pk * 0.7), 40 + pop * 30 + pk * 24);
  }
  // the spark running along the wire
  if (spark > -100 && t < top + 0.05) { const sy = xt9t_wy(spark) + 4, fl = 1 + 0.2 * Math.sin(t * 40);
    for (let k = 10; k >= 1; k--) { const px = spark - k * 18; ctx.globalAlpha = 0.35 * (1 - k / 11); ctx.drawImage(tintDot('#ffd36e'), px - 18, xt9t_wy(px) - 14, 36, 36); }
    ctx.globalAlpha = 0.9; ctx.drawImage(tintDot('#ffe2a0'), spark - 60 * fl, sy - 60 * fl, 120 * fl, 120 * fl); ctx.globalAlpha = 1; star4(ctx, spark, sy, 24 * fl, '#ffffff', 0.95); }
  ctx.restore();
  if (t > T.light0 && t < top + 0.6) for (let k = 0; k < 14; k++) { const px = -40 + (2030 * k) / 13, d = t - onAt(px); if (d > 0 && d < 0.6) xt9t_sparks(ctx, px, xt9t_wy(px) + 12, d, 5, 2010 + k * 7, 30, 110, 9, 0.6); }
  if (t > top) for (let k = 0; k < 6; k++) xt9t_sparks(ctx, 160 + k * 320, xt9t_wy(160 + k * 320) + 12, t - top - k * 0.03, 10, 2050 + k * 13, 80, 260, 14, 1.0);
  ctx.restore();
  // title, snow, floating sparkles
  xt9t_pill(ctx, L.title[0], L.title[1], lin(t, T.pull - 0.1, T.pull + 0.12), { maxW: 640, s: 1 + bt * 0.03 + pk * 0.04 });
  if (t > top) for (const [i, a, b, c, d] of [[0, 20, 560, 320, 1040], [1, 1340, 860, 1900, 1040], [2, 340, 520, 1900, 640]]) sparkleField(ctx, t * 0.8 + i * 0.37, 4 + i, a, b, c, d, 0.55, ['#fff', '#ffe6a8']);
  xt9t_snow(ctx, t, 40, 2101, -20, 480, W + 40, 600, 2.2, 46, 0.6, '#f2f5ff');
  ctx.restore();
}

// =============== d3: half-size tree on the right, lit ring by ring ===============
const XT9T_D3 = { tx: 1400, ty: 262, s: 0.8, ringY: [772, 590, 410, 252], card: { x: 600, y: 470, w: 820, h: 392 }, amt: [600, 770], title: [600, 938] };
const XT9T_ORN = [['bauble', 168, 712, 84, -0.06], ['gingerbread', 418, 700, 86, 0.05], ['stocking', 236, 584, 80, 0.04], ['gift', 378, 566, 72, -0.05],
  ['snowflake', 262, 444, 74, 0.03], ['bauble', 352, 448, 64, 0.06], ['star', 302, 300, 62, -0.04], ['gingerbread', 104, 808, 70, -0.08], ['bauble', 494, 810, 72, 0.07]];
const xt9t_hw = (iy) => clamp((iy - 12) / 815) * 292;
let xt9t_ringsC = null;
function xt9t_rings() {   // garlands in tree-image coords (x relative to the trunk centre)
  if (xt9t_ringsC) return xt9t_ringsC;
  return (xt9t_ringsC = XT9T_D3.ringY.map((yc, i) => {
    const hw = xt9t_hw(yc) * 0.9, sag = hw * 0.17, tilt = hw * 0.1 * (i % 2 ? -1 : 1), n = Math.max(6, Math.round(hw * 1.84 / 24)), pts = [], curve = [];
    const at = (u) => [u * hw, yc + sag * (1 - u * u) + tilt * u];
    for (let j = 0; j < n; j++) pts.push(at(-0.94 + 1.88 * j / (n - 1)));
    for (let j = 0; j <= 24; j++) curve.push(at(-1 + 2 * j / 24));
    return { pts, curve, cy: yc + sag * 0.55, top: yc - sag * 0.3, hw, dir: i % 2 ? -1 : 1 };
  }));
}
let xt9t_treeC = null;
function xt9t_tree() {   // decorated tree, night and lit versions, star crops (same look as the d4)
  if (!xt9t_img.tree) return null;
  if (xt9t_treeC && xt9t_treeC.n === xt9t_imgN) return xt9t_treeC;
  const pad = 40, w = 680, h = 980, deco = mk(w, h), d = deco.getContext('2d');
  d.translate(pad, pad); d.drawImage(xt9t_img.tree, 0, 0); d.lineCap = 'round';
  for (const rg of xt9t_rings()) { d.beginPath(); rg.curve.forEach(([lx, ly], j) => { if (j) d.lineTo(lx + 300, ly); else d.moveTo(lx + 300, ly); }); d.strokeStyle = 'rgba(40,40,30,0.55)'; d.lineWidth = 3.2; d.stroke(); d.strokeStyle = 'rgba(120,110,70,0.6)'; d.lineWidth = 1.4; d.stroke(); }
  for (const [k, ix, iy, oh, rot] of XT9T_ORN) { const im = xt9t_img[k]; if (im) { d.save(); d.shadowColor = 'rgba(20,30,20,0.35)'; d.shadowBlur = 8; d.shadowOffsetY = 5; drawImg(d, im, ix, iy, oh, rot); d.restore(); } }
  for (const rg of xt9t_rings()) for (const [lx, ly] of rg.pts) xt9t_glass(d, lx + 300, ly);
  const dark = mk(w, h), x = dark.getContext('2d');
  x.drawImage(deco, 0, 0); x.globalCompositeOperation = 'source-atop'; x.fillStyle = 'rgba(9,14,42,0.88)'; x.fillRect(0, 0, w, h);
  const rim = silhouette(deco, '#9fb6ff'), rx = rim.getContext('2d'); rx.globalCompositeOperation = 'destination-out'; rx.drawImage(deco, -5, 4);
  x.globalCompositeOperation = 'source-over'; x.globalAlpha = 0.5; x.drawImage(rim, 0, 0); x.globalAlpha = 1;
  const lit = mk(w, h), y = lit.getContext('2d');
  y.drawImage(deco, 0, 0); y.globalCompositeOperation = 'multiply'; y.fillStyle = '#7a9f6c'; y.fillRect(0, 0, w, h);
  y.globalCompositeOperation = 'destination-in'; y.drawImage(deco, 0, 0); y.globalCompositeOperation = 'source-atop';
  const sh = y.createLinearGradient(pad, 0, pad + 600, 0); sh.addColorStop(0, 'rgba(40,20,50,0.38)'); sh.addColorStop(0.35, 'rgba(40,20,50,0)'); sh.addColorStop(0.7, 'rgba(40,20,50,0)'); sh.addColorStop(1, 'rgba(40,20,50,0.42)');
  y.fillStyle = sh; y.fillRect(0, 0, w, h);
  const wm = y.createRadialGradient(pad + 300, pad + 640, 40, pad + 300, pad + 520, 640); wm.addColorStop(0, 'rgba(255,196,110,0.22)'); wm.addColorStop(1, 'rgba(255,160,110,0.04)'); y.fillStyle = wm; y.fillRect(0, 0, w, h);
  const rim2 = silhouette(deco, '#ffe3a8'), r2 = rim2.getContext('2d'); r2.globalCompositeOperation = 'destination-out'; r2.drawImage(deco, 4, 3);
  y.globalCompositeOperation = 'source-over'; y.globalAlpha = 0.85; y.drawImage(rim2, 0, 0); y.globalAlpha = 1;
  const star = xt9t_img.topstar, sc = star ? mk(star.width, star.height - 30) : null; let starDark = null;
  if (star) { sc.getContext('2d').drawImage(star, 0, -30); starDark = xt9t_darken(sc, 'rgba(10,14,40,0.8)'); }
  return (xt9t_treeC = { n: xt9t_imgN, dark, lit, scratch: mk(w, h), ox: -300 - pad, oy: -pad, w, h, star: sc, starDark });
}
let xt9t_raysC = null;
function xt9t_rays() {
  if (xt9t_raysC) return xt9t_raysC;
  const c = mk(512, 512), x = c.getContext('2d'), fade = x.createRadialGradient(256, 256, 0, 256, 256, 256);
  fade.addColorStop(0, 'rgba(255,246,214,1)'); fade.addColorStop(0.35, 'rgba(255,220,150,0.5)'); fade.addColorStop(1, 'rgba(255,200,120,0)');
  x.fillStyle = fade; x.beginPath();
  for (let i = 0; i < 30; i++) { const a = i / 30 * Math.PI * 2 + R(i, 2151) * 0.12, sp = 0.012 + R(i, 2152) * (i % 2 ? 0.02 : 0.04); x.moveTo(256, 256); x.lineTo(256 + 256 * Math.cos(a - sp), 256 + 256 * Math.sin(a - sp)); x.lineTo(256 + 256 * Math.cos(a + sp), 256 + 256 * Math.sin(a + sp)); x.closePath(); }
  x.fill(); return (xt9t_raysC = c);
}
function xt9t_level(t) {   // tree-image y above which the tree is still dark
  const T = XT9T_T.d3, rg = xt9t_rings(); let L = 940;
  T.cues.forEach((q, i) => { L = mixv(L, rg[i].top - 40, eo(lin(t, q, q + 0.45))); });
  return mixv(L, -80, eio(lin(t, T.charge, T.boom)));
}
function xt9t_onAt(i, j, n) { return XT9T_T.d3.cues[i] + (xt9t_rings()[i].dir > 0 ? j : n - 1 - j) * 0.26 / (n - 1); }
function xt9t_treeDraw(ctx, t) {   // inside the tree transform (tree-image coords, x centred)
  const T = XT9T_T.d3, B = T.boom, C = xt9t_tree(); if (!C) return; const lv = xt9t_level(t), litAll = t >= B;
  if (!litAll || lv > -20) ctx.drawImage(C.dark, C.ox, C.oy);
  if (lv < C.h) {
    if (lv <= -20 || litAll) ctx.drawImage(C.lit, C.ox, C.oy);
    else { const x = C.scratch.getContext('2d'), ly = lv - C.oy; x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, C.w, C.h); x.drawImage(C.lit, 0, 0);
      const gr = x.createLinearGradient(0, ly - 110, 0, ly + 20); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,1)'); x.globalCompositeOperation = 'destination-in'; x.fillStyle = gr; x.fillRect(0, 0, C.w, C.h);
      ctx.drawImage(C.scratch, C.ox, C.oy); }
  }
  if (t >= B) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.45 * Math.exp(-(t - B) * 2.5); ctx.drawImage(C.lit, C.ox, C.oy); ctx.restore(); }
  // ring glow, bulbs, ring halo + sparks
  const drain = t >= T.charge && t < B ? 1 - 0.5 * eo(lin(t, T.charge, B - 0.05)) : 1, post = t >= B ? Math.exp(-(t - B) * 3) : 0;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  xt9t_rings().forEach((rg, i) => {
    const f = eo(lin(t, T.cues[i], T.cues[i] + 0.4)); if (f > 0) { ctx.globalAlpha = 0.3 * f * drain; ctx.drawImage(tintDot('#ffc070'), -rg.hw * 1.35, rg.cy - rg.hw * 0.42 - 10, rg.hw * 2.7, rg.hw * 0.84 + 20); }
    const n = rg.pts.length;
    rg.pts.forEach(([x, y], j) => { const d = t - xt9t_onAt(i, j, n); if (d < 0) return; const ord = rg.dir > 0 ? j : n - 1 - j, pop = Math.exp(-d * 5);
      const chase = t >= B ? 0.55 + 0.45 * Math.pow(0.5 + 0.5 * Math.sin(t * 5.2 - ord * 0.75 + i * 1.3), 2) : 0.8 + 0.2 * Math.sin(t * 3.1 + j * 1.7 + i * 2.3);
      xt9t_bulb(ctx, x, y, XT9T_COLS[(j + i * 2) % 5], clamp(d / 0.05) * Math.min(1.6, chase * drain + pop * 0.9 + post * 0.6), 30 + pop * 34 + post * 14); });
    const d = t - T.cues[i]; if (d > -0.05 && d < 1) { ctx.save(); ctx.globalAlpha = 0.5 * Math.exp(-Math.max(0, d) * 3.2) * clamp((d + 0.05) / 0.08); ctx.translate(0, rg.cy); ctx.scale(1, 0.32); ctx.drawImage(tintDot('#ffd28a'), -rg.hw * 2.3, -rg.hw * 2.3, rg.hw * 4.6, rg.hw * 4.6); ctx.restore(); }
  });
  ctx.restore();
  xt9t_rings().forEach((rg, i) => { const d = t - T.cues[i];
    ringBurst(ctx, 0, rg.cy, d, { r0: rg.hw * 0.6, r1: rg.hw * 1.8 + 200, sq: 0.24, dur: 0.75, w: 14, rot: 0, col: 'rgba(255,206,120,0.75)' });
    if (d > 0 && d < 0.8) for (let k = 0; k < 10; k++) { const p = rg.pts[(k * 3) % rg.pts.length], q = d / 0.8, ang = R(k + i * 31, 2171) * Math.PI * 2, v = 50 + R(k + i * 31, 2172) * 110;
      star4(ctx, p[0] + Math.cos(ang) * v * eo(q), p[1] + Math.sin(ang) * v * eo(q) * 0.7 - 26 * q, (6 + R(k, 2173) * 9) * (1 - q), k % 3 ? '#fff4c8' : '#ffd36e', 1 - q); } });
}
function xt9t_orbPos(t) {   // guide light: runs along each ring, hops to the next, then climbs to the star
  const T = XT9T_T.d3, rg = xt9t_rings(), st = (i) => rg[i].pts[rg[i].dir > 0 ? 0 : rg[i].pts.length - 1], en = (i) => rg[i].pts[rg[i].dir > 0 ? rg[i].pts.length - 1 : 0];
  const bez = (a, c, b, k) => [mixv(mixv(a[0], c[0], k), mixv(c[0], b[0], k), k), mixv(mixv(a[1], c[1], k), mixv(c[1], b[1], k), k)];
  if (t < 0.55) return null;
  if (t < T.cues[0]) { const s = st(0); return bez([380, 1060], [300, 860], s, eio(lin(t, 0.55, T.cues[0]))); }
  for (let i = 0; i < 4; i++) {
    const a = T.cues[i], e = a + 0.26, nx = i < 3 ? T.cues[i + 1] : T.charge;
    if (t < e) { const P_ = rg[i].pts, n = P_.length, f = lin(t, a, e) * (n - 1), j = Math.min(n - 2, Math.floor(f)), ii = rg[i].dir > 0 ? j : n - 1 - j, jj = rg[i].dir > 0 ? j + 1 : n - 2 - j;
      return [mixv(P_[ii][0], P_[jj][0], f - j), mixv(P_[ii][1], P_[jj][1], f - j)]; }
    if (t < nx) { const A = en(i), Bp = i < 3 ? st(i + 1) : [0, 30]; return bez(A, [A[0] + rg[i].dir * 90, mixv(A[1], Bp[1], 0.5)], Bp, eio(lin(t, e, nx))); }
  }
  if (t < T.boom) return [0, mixv(30, -40, eo(lin(t, T.charge, T.boom - 0.05)))];
  return null;
}
function xt9t_orb(ctx, t) {
  if (t < 0.55 || t >= XT9T_T.d3.boom) return;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let k = 20; k >= 0; k--) { const p = xt9t_orbPos(t - k * 0.012); if (!p) continue; const s = 1 - k / 21, r = 5 + 20 * s; ctx.globalAlpha = 0.42 * s; ctx.drawImage(tintDot(k % 2 ? '#ffd36e' : '#fff4d0'), p[0] - r, p[1] - r, r * 2, r * 2); }
  const p = xt9t_orbPos(t); if (p) { const fl = 1 + 0.15 * Math.sin(t * 40); ctx.globalAlpha = 0.85; ctx.drawImage(tintDot('#ffe2a0'), p[0] - 60 * fl, p[1] - 60 * fl, 120 * fl, 120 * fl); ctx.globalAlpha = 1; ctx.drawImage(glowDot(), p[0] - 16, p[1] - 16, 32, 32); star4(ctx, p[0], p[1], 22 * fl, '#ffffff', 0.9); }
  ctx.restore();
}
function xt9t_star(ctx, t) {   // tree coords; the star sits at (0, -38)
  const C = xt9t_tree(), T = XT9T_T.d3, B = T.boom, sx = 0, sy = -38; if (!C || !C.star) return;
  const ch = eo(lin(t, T.charge, B)), lit = t >= B, pk = lit ? Math.exp(-(t - B) * 4) : 0, sh = 160 * (1 + 0.14 * pk + 0.03 * ch + (lit ? 0.02 * Math.sin(t * 3) : 0));
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; const ga = lit ? 0.7 + 0.15 * Math.sin(t * 2.4) + 0.5 * pk : 0.12 + 0.55 * ch;
  ctx.globalAlpha = clamp(ga * 0.65); ctx.drawImage(tintDot('#ffcf78'), sx - 300, sy - 300, 600, 600);
  ctx.globalAlpha = clamp(ga); ctx.drawImage(tintDot('#fff2c8'), sx - 140, sy - 140, 280, 280); ctx.restore();
  const w = C.star.width * sh / C.star.height;
  ctx.drawImage(lit ? C.star : C.starDark, sx - w / 2, sy - sh / 2 + 6, w, sh);
  if (!lit && ch > 0) { ctx.save(); ctx.globalAlpha *= ch; ctx.drawImage(C.star, sx - w / 2, sy - sh / 2 + 6, w, sh); ctx.restore(); }
  if (lit || ch > 0) { const c = lit ? 0.5 + 0.25 * Math.sin(t * 5) + pk : ch; ctx.save(); ctx.globalCompositeOperation = 'lighter'; star4(ctx, sx, sy + 8, 80 * c + 26, '#ffffff', clamp(c)); ctx.translate(sx, sy + 8); ctx.rotate(Math.PI / 4); star4(ctx, 0, 0, 44 * c + 12, '#fff4c8', clamp(c * 0.8)); ctx.restore(); }
}
function xt9t_gather(ctx, t) {   // 2.85 whoosh: light pulled in to the star (tree coords)
  const T = XT9T_T.d3; if (t < T.charge - 0.05 || t >= T.boom) return;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 44; i++) { const k = lin(t, T.charge + R(i, 2191) * 0.15, T.boom - 0.02); if (k <= 0 || k >= 1) continue;
    const a0 = R(i, 2192) * Math.PI * 2 + k * 2.2, r = (300 + R(i, 2193) * 520) * (1 - ei(k)), x = Math.cos(a0) * r, y = -38 + Math.sin(a0) * r * 0.8;
    ctx.globalAlpha = Math.sin(k * Math.PI); ctx.drawImage(tintDot(i % 3 ? '#ffe0a0' : '#ffffff'), x - 13, y - 13, 26, 26); }
  ctx.restore();
}
function xt9t_d3Scene(ctx, t) {
  const T = XT9T_T.d3, B = T.boom, L = XT9T_D3, app = eo(lin(t, 0, 0.35)), bk = eo(lin(t, B, B + 0.6)), lit4 = T.cues.reduce((s, q) => s + eo(lin(t, q, q + 0.4)), 0) / 4;
  const hits = [[B, 1.0], [T.title, 0.5], [T.amount, 0.45]]; for (let b = T.amount + 1.2; b < T.dur; b += 1.2) hits.push([b, 0.1]);
  const pk = decay(t, hits, 9);
  ctx.save(); ctx.globalAlpha = app;
  // dim the stream: cool blue before, warm after the star
  dimBG(ctx, 1, [L.tx, 620, 1000, `rgba(40,60,150,${0.4 * (1 - bk)})`]);
  ctx.save(); ctx.fillStyle = 'rgba(4,6,22,0.22)'; ctx.fillRect(-80, -80, W + 160, H + 160); ctx.restore();
  if (bk > 0 || lit4 > 0) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = clamp(0.25 * lit4 + 0.45 * bk + 0.08 * Math.sin(t * 1.7) * bk); ctx.drawImage(tintDot('#ffae5e'), L.tx - 700, 80, 1400, 1100); ctx.restore(); }
  ctx.save(); camV2(ctx, CX, CY, 1 + pk * 0.012); shakeAt(ctx, t, pk * 10);
  // snowy ground under the tree
  const gy = L.ty + 900 * L.s + 8, gg = ctx.createRadialGradient(L.tx, gy + 30, 20, L.tx, gy + 30, 520);
  gg.addColorStop(0, bk > 0 ? 'rgba(255,236,214,0.75)' : 'rgba(200,214,255,0.55)'); gg.addColorStop(1, 'rgba(200,214,255,0)');
  ctx.save(); ctx.translate(L.tx, gy + 30); ctx.scale(1, 0.18); ctx.translate(-L.tx, -gy - 30); ctx.fillStyle = gg; ctx.fillRect(L.tx - 560, gy - 500, 1120, 1100); ctx.restore();
  xt9t_snow(ctx, t, 70, 2201, -20, -40, W + 40, H + 80, 1.8, 46, 0.55, bk > 0 ? '#fff0dc' : '#d6e0ff');
  // rays behind the tree after the star ignites
  const d = t - B;
  if (d >= 0) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = clamp(0.16 + 0.34 * Math.exp(-d * 2.6)); ctx.translate(L.tx, L.ty - 38 * L.s); ctx.rotate(t * 0.12); const rs = 560 + 260 * eo(clamp(d / 0.5)); ctx.drawImage(xt9t_rays(), -rs, -rs, rs * 2, rs * 2); ctx.restore(); }
  ctx.save(); ctx.translate(L.tx, L.ty); ctx.scale(L.s, L.s);
  xt9t_treeDraw(ctx, t); xt9t_star(ctx, t); xt9t_gather(ctx, t); xt9t_orb(ctx, t);
  ctx.restore();
  const [sx, sy] = [L.tx, L.ty - 38 * L.s];
  ringBurst(ctx, sx, sy, d, { r0: 50, r1: 1100, sq: 0.9, w: 26, dur: 0.7, col: 'rgba(255,230,160,0.75)' });
  if (d >= 0 && d < 1.8) xt9t_sparks(ctx, sx, sy, d, 70, 2211, 300, 900, 20, 1.6, 0.85);
  if (d >= 0) sparkleField(ctx, t * 0.8, 12, L.tx - 300, 240, L.tx + 300, 980, 0.55, ['#fff', '#ffe6a8']);
  if (bk > 0) {   // warm bokeh drifting up once the tree is lit
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 14; i++) { const x = R(i, 2241) * W + Math.sin(t * 0.3 + i) * 40, y = ((R(i, 2242) * (H + 300) - t * (20 + R(i, 2243) * 26)) % (H + 300) + H + 300) % (H + 300) - 150, r = 36 + R(i, 2244) * 60;
      ctx.globalAlpha = bk * (0.08 + 0.08 * Math.sin(t * 1.3 + i * 2)); ctx.drawImage(tintDot(['#ffd28a', '#ff9a8a', '#fff0c8'][i % 3]), x - r, y - r, r * 2, r * 2); }
    ctx.restore();
  }
  // gift tag hung from the top edge on two gold cords
  const C = L.card, CC = xt9t_card(C.w, C.h), k = lin(t, T.card, T.card + 0.5);
  if (k > 0) {
    const dropY = (1 - eback(k, 1.3)) * -720, sw = t - T.card - 0.5, rot = (sw > 0 ? 0.04 * Math.exp(-sw * 2) * Math.sin(sw * 6.5) : 0) + 0.006 * Math.sin(t * 1.25), top = C.y - C.h / 2 + dropY;
    const cardLit = eo(lin(t, T.cues[0] - 0.05, T.cues[0] + 0.3));
    ctx.save(); ctx.translate(C.x, top); ctx.rotate(rot);
    ctx.strokeStyle = '#b8862e'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    for (const dd of [-1, 1]) { const ex = dd * (C.w / 2 - 34), ey = 34; ctx.save(); ctx.rotate(-rot); ctx.beginPath(); ctx.moveTo(Math.cos(rot) * ex - Math.sin(rot) * ey, Math.sin(rot) * ex + Math.cos(rot) * ey); ctx.lineTo(dd * (C.w / 2 - 70), -top - 40); ctx.stroke(); ctx.restore(); }
    ctx.translate(0, C.h / 2);
    if (cardLit < 1) ctx.drawImage(CC.dark, -C.w / 2 - CC.pad, -C.h / 2 - CC.pad);
    if (cardLit > 0) { ctx.save(); ctx.globalAlpha *= cardLit; ctx.drawImage(CC.c, -C.w / 2 - CC.pad, -C.h / 2 - CC.pad);
      xt9t_cardText(ctx, t, CC, { nameF: 46, type0: T.type0, type1: T.type1, my: 8, mw: C.w - 190, mh: C.h - 118, max: 46, min: 21, done: k >= 1 && Math.abs(rot) < 0.03 && t > T.amount + 0.3 });
      ctx.restore(); }
    ctx.restore();
  }
  // title and amount
  if (t >= T.title) ringBurst(ctx, L.title[0], L.title[1], t - T.title, { r1: 900, col: 'rgba(255,236,190,0.9)' });
  heroTitle(ctx, t, L.title[0], L.title[1] + Math.sin(t * 2) * 3, lin(t, T.title, T.title + 0.18), { maxW: 900, rot: -0.03, pk: pk + 0.04 * Math.sin(t * 3), depth: 14, s: 0.74 });
  const ak = lin(t, T.amount - 0.04, T.amount + 0.22);
  if (ak > 0) { ringBurst(ctx, L.amt[0], L.amt[1], t - T.amount, { r0: 50, r1: 520, sq: 0.3, w: 22, dur: 0.55, rot: 0, col: 'rgba(255,220,130,0.95)' });
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.4 * ak; ctx.translate(L.amt[0], L.amt[1] + 4); ctx.scale(1, 0.34); ctx.drawImage(tintDot('#ffb04a'), -420, -420, 840, 840); ctx.restore();
    xt9t_amount(ctx, L.amt[0], L.amt[1], "104px 'Dela Gothic One', 'Noto Sans TC'", 720, ak, t > T.amount + 0.3, -0.03);
    xt9t_sparks(ctx, L.amt[0], L.amt[1], t - T.amount, 22, 2231, 180, 360, 14, 1.1, 0.5); }
  ctx.restore();
  ctx.restore();
  if (d >= 0 && d < 0.22) flash(ctx, (1 - d / 0.22) * 0.38, '#fffaf0');
  if (t >= T.charge && t < B) flash(ctx, ei(lin(t, T.charge, B)) * 0.12, '#ffe6b0');
}
function xt9t_d3(ctx, t) { runV2(ctx, t, { T: 1e9, exit: 0.55, exitKind: 'iris', pre: xt9t_d3Scene }); }

// ---------- registration, titles (five languages; DON_L10N[l].donTitle is the same object as L10N[l].donTitle) ----------
const XT9T_TITLES = {
  'zh-TW': ['亮晶晶!', '燈串亮起!', '滿樹星光!!'], 'zh-CN': ['亮晶晶!', '亮起来!', '星星亮了!!'], ja: ['ピカッ!', '光をありがとう!', 'ツリーが光った!!'],
  ko: ['등불 고마워!', '감사의 등불!', '크리스마스 등불!!'], en: ['TWINKLE!', 'LIGHTS ON!', 'TREE LIGHTS UP!!'],
};
for (const l of Object.keys(XT9T_TITLES)) ['d1', 'd2', 'd3'].forEach((id, i) => { DON_L10N[l].donTitle[id][9] = XT9T_TITLES[l][i]; });
DON_PAL.d1[9] = 'gold'; DON_PAL.d2[9] = 'red'; DON_PAL.d3[9] = 'red';
VARS.d1[9] = { name: '\u8056\u8a95\u540a\u724c', fn: xt9t_d1, dur: XT9T_T.d1.dur };   // tag on a branch
VARS.d2[9] = { name: '\u8056\u8a95\u71c8\u4e32', fn: xt9t_d2, dur: XT9T_T.d2.dur };   // string of lights
VARS.d3[9] = { name: '\u8056\u8a95\u5c0f\u6a39', fn: xt9t_d3, dur: XT9T_T.d3.dur };   // small tree
// ======================= 斗內 d1～d3・主題 10「雪花水晶球」（2026-12-10） =======================
// 跟 d4（62_d4_xmas_globe.js）同一顆水晶球，金額越小越短、越輕、越不擋畫面。配樂是 We Wish You a Merry Christmas 的短版，以音樂盒為主：
//   d1（5 秒）：很小的水晶球從左下角一跳一跳地進來、輕輕搖一下，旁邊一張小卡片（名字、金額、留言）。只佔左下角。
//   d2（6.5 秒）：中型水晶球從上面落下、彈一次，被搖出大風雪；留言卡從球後面滑出來。3.2 小高潮：球發光、雪花噴出來。
//   d3（8 秒）：雪夜原野、大水晶球落下，名牌刻上名字、搖晃；蓄力後 4.0 玻璃發光、雪花噴出半個畫面（不碎裂），標題與金額。
// 球的玻璃、小世界、底座、卡片花樣都用 d4 那個檔裡的快取畫布（同一個主題，畫法一致）；這裡只畫各級自己的動作。
// 頂層名稱一律用 xg10t_ 開頭。時間點與 tools/alert-show/synthesize-xmas-tiers-10.py 的節拍一致。
const XG10T = {
  d1: { dur: 5.0, land: 0.5, hop: 0.74, sh0: 0.8, sh1: 1.7, card0: 0.3, type0: 0.75, type1: 2.2, amt: 2.3, end: 3.2, out: 4.45 },
  d2: { dur: 6.5, fall: 0.08, land: 0.5, hop: 0.76, sh0: 0.85, sh1: 2.25, card0: 1.0, type0: 1.35, type1: 3.0, pop: 3.2, end: 5.0, out: 6.0 },
  d3: { dur: 8.0, fall: 0.12, land: 0.62, hop: 0.88, name0: 0.95, name1: 1.6, sh0: 1.05, sh1: 2.45, card0: 1.5, type0: 1.9, type1: 3.3, charge: 3.0, boom: 4.0, title: 4.1, amt0: 4.38, amt1: 4.75 },
};
const XG10T_G = { d1: { x: 182, gy: 1042, r: 112 }, d2: { x: 330, gy: 1042, r: 185 }, d3: { x: 600, gy: 1012, r: 300 } };   // 球：gy 是底座落地的那條線，r 是玻璃半徑
const XG10T_C = { d1: { x: 640, y: 878, w: 640, h: 290 }, d2: { x: 1060, y: 872, w: 1060, h: 290 }, d3: { x: 1350, y: 668, w: 780, h: 400 } };   // 留言卡
const XG10T_AMT3 = { x: 1350, y: 372, w: 700 }, XG10T_TITLE3 = { x: 1310, y: 168, maxW: 880 };

// ---------- 標題五語與配色（不改 50_donation_core.js，在這裡補上第 10 個主題） ----------
const XG10T_TITLES = {
  'zh-TW': ['雪花小禮物!', '搖一搖!', '水晶球發光!!'],
  'zh-CN': ['雪花小心意!', '晃一晃!', '水晶球发光!!'],
  ja: ['雪のドーム!', 'シャカシャカ!', '光の雪!!'],
  ko: ['선물이야!', '메리 크리스마스!', '대박 선물!!'],
  en: ['SNOW GLOBE!', 'SHAKE IT UP!', 'SNOW BURST!!'],
};
for (const l of Object.keys(XG10T_TITLES)) {
  for (const book of [DON_L10N[l], L10N[l]]) {   // 兩邊通常是同一個物件；不是的話兩邊都要有
    if (!book) continue; book.donTitle = book.donTitle || {};
    ['d1', 'd2', 'd3'].forEach((id, i) => { (book.donTitle[id] = book.donTitle[id] || [])[10] = XG10T_TITLES[l][i]; });
  }
}
for (const id of ['d1', 'd2', 'd3']) DON_PAL[id][10] = 'sky';

// ---------- 球裡的雪：搖動強度（各級自己的時間表）與加起來的量（先算表，每格查表＝純函式） ----------
const xg10t_env = (t, a, b, fi = 0.15, fo = 0.45) => lin(t, a, a + fi) * (1 - eio(lin(t, b - fo * 0.6, b + fo * 0.4)));
const xg10t_after = (t, t0, a, k) => (t >= t0 ? a * Math.exp(-(t - t0) * k) : 0);
const XG10T_P = {
  d1: (t) => { const T = XG10T.d1; return 0.06 + xg10t_after(t, T.land, 0.35, 3) + 0.95 * xg10t_env(t, T.sh0, T.sh1) + xg10t_after(t, T.end, 0.3, 2.5); },
  d2: (t) => { const T = XG10T.d2; return 0.06 + xg10t_after(t, T.land, 0.45, 3) + xg10t_env(t, T.sh0, T.sh1) + xg10t_after(t, T.pop, 0.75, 2) + xg10t_after(t, T.end, 0.25, 2.5); },
  d3: (t) => { const T = XG10T.d3; let p = 0.06 + xg10t_after(t, T.land, 0.5, 3) + xg10t_env(t, T.sh0, T.sh1, 0.3, 0.6);
    return p + (t < T.boom ? 1.2 * ei(lin(t, T.charge, T.boom)) : 0.6 * Math.exp(-(t - T.boom) * 2.2)); },
};
const xg10t_Et = {};
function xg10t_E(id, t) {
  const D = XG10T[id].dur; let tb = xg10t_Et[id];
  if (!tb) { const n = Math.ceil(D * 120) + 2; tb = xg10t_Et[id] = new Float32Array(n); for (let i = 1; i < n; i++) tb[i] = tb[i - 1] + XG10T_P[id](i / 120) / 120; }
  const f = clamp(t, 0, D) * 120, i = Math.floor(f), j = Math.min(i + 1, tb.length - 1); return tb[i] + (tb[j] - tb[i]) * (f - i);
}
const xg10t_squash = (t, list) => { let s = 0; for (const [h, a] of list) if (t >= h) s += a * Math.exp(-(t - h) * 12) * Math.cos((t - h) * 30); return s; };

// ---------- 畫一顆球（含底座）：o = x, gy, r, dy, sx, sy, rot, glow, lit, p, E, nk（名牌刻字進度；沒有就畫一顆星） ----------
function xg10t_snow(ctx, t, r, p, E) {   // 球裡的雪（已經裁成圓、在球的座標裡）
  const a = sstep(clamp(p * 1.15)), vort = clamp(p - 1), dot = glowDot(), k = r / XG10_CR, sc = Math.min(1, r / 260), n0 = Math.round(50 + 80 * sc), n = n0 + Math.round(170 * sc * a);
  for (let i = 0; i < n; i++) {
    const d = R(i, 851), v = 0.03 + d * 0.05, bx = (R(i, 852) * 2 - 1) * 0.88 + Math.sin(t * 0.7 + i) * 0.02, by = -0.95 + ((R(i, 853) * 1.55 + t * v) % 1.55);
    const ang = R(i, 854) * 6.283 + E * (1.5 + R(i, 855) * 2.3), rad = (0.18 + R(i, 856) * 0.68) * (1 - vort * 0.45), sx = Math.cos(ang) * rad, sy = Math.sin(ang) * rad * 0.85 - 0.08 + Math.sin(E * 2 + i) * 0.05 * a;
    const x = mixv(bx, sx, a), y = mixv(by, sy, a); if (x * x + y * y > 0.88) continue;
    let al = (i >= n0 ? a : 1) * (0.55 + d * 0.45); if (a < 0.5) al *= clamp((0.6 - by) / 0.25) * clamp((by + 0.95) / 0.12);
    if (al <= 0.02) continue; const s = Math.max(1.6, (2.4 + d * 5 + (i % 9 === 0 ? 5 * a : 0)) * k * (1 + vort * 0.4 + a * 0.7) * (1.6 - 0.6 * sc));
    ctx.globalAlpha = al; ctx.drawImage(dot, x * r - s, y * r - s, s * 2, s * 2);
    if (a > 0.3 && i % 2 === 0) { const a2 = ang - 0.16, x2 = mixv(bx, Math.cos(a2) * rad, a), y2 = mixv(by, Math.sin(a2) * rad * 0.85 - 0.08 + Math.sin(E * 2 + i) * 0.05 * a, a), s2 = s * 0.8; ctx.globalAlpha = al * 0.45 * a; ctx.drawImage(dot, x2 * r - s2, y2 * r - s2, s2 * 2, s2 * 2); }   // 轉得快：拖一點尾巴
  }
  ctx.globalAlpha = 1;
}
function xg10t_globe(ctx, t, o) {
  const r = o.r, cs = r / XG10_CR, cy = -XG10_BASE * r, glow = o.glow || 0;
  ctx.save(); ctx.translate(o.x, o.gy + (o.dy || 0)); ctx.rotate(o.rot || 0); ctx.scale(o.sx ?? 1, o.sy ?? 1);
  ctx.save(); ctx.translate(0, cy);
  ctx.save(); ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.clip();
  const sc = xg10_innerScene(), m = 1.05; ctx.drawImage(sc, -r * m, -r * m * 0.98, r * 2 * m, r * 2 * m);
  ctx.save(); ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.arc(0, 0, r * 0.84, 0, 7, true); ctx.clip(); ctx.globalAlpha = 0.9; ctx.drawImage(sc, -r * 0.94, -r * 0.9, r * 1.88, r * 1.88); ctx.restore();   // 邊緣：透過水被壓小
  const lights = 0.65 + 0.35 * Math.sin(t * 2.3);   // 樹上的燈
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.scale(cs * m, cs * m);
  XG10_LIGHTS.forEach(([lx, ly], i) => { const tw = 0.45 + 0.55 * Math.abs(Math.sin(t * (1.6 + R(i, 861) * 2.2) + i)); ctx.globalAlpha = tw * lights; ctx.drawImage(tintDot(['#ffd98a', '#ff9aa8', '#fff4d0', '#a8e4ff'][i % 4]), lx - 13, ly - 13 + 4, 26, 26); });
  ctx.restore();
  xg10t_snow(ctx, t, r, o.p, o.E);
  const sa = sstep(clamp(o.p - 0.15)); if (sa > 0.02) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.22 * sa; ctx.rotate(o.E * 0.8); ctx.drawImage(glowDot(), -r * 0.9, -r * 0.75, r * 1.8, r * 1.5); ctx.restore(); }   // 大風雪：一片白
  if (glow > 0) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; const gr = ctx.createRadialGradient(0, r * 0.1, 0, 0, 0, r); gr.addColorStop(0, `rgba(235,250,255,${0.9 * glow})`); gr.addColorStop(0.5, `rgba(170,225,255,${0.45 * glow})`); gr.addColorStop(1, `rgba(140,200,255,${0.25 * glow})`); ctx.fillStyle = gr; ctx.fillRect(-r, -r, r * 2, r * 2); ctx.restore(); }
  if (o.lit > 0) { const ph = (t * 0.28 + (o.ph || 0)) % 1, bx = -1.6 * r + ph * 3.2 * r, bd = xg10_band(); ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.22 * o.lit; ctx.rotate(0.55); ctx.drawImage(bd, bx - 120 * cs * 1.4, -450 * cs * 1.2, 240 * cs * 1.4, 900 * cs * 1.2); ctx.restore(); }   // 流動的高光
  const cg = ctx.createLinearGradient(0, r * 0.2, 0, r); cg.addColorStop(0, 'rgba(40,70,140,0)'); cg.addColorStop(1, 'rgba(40,70,140,0.35)'); ctx.fillStyle = cg; ctx.fillRect(-r, 0, r * 2, r);
  ctx.restore();
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; const cu = xg10_caustic(); ctx.globalAlpha = clamp(0.55 + 0.25 * Math.sin(t * 3.1) + glow * 0.4); ctx.drawImage(cu, -r * 0.62, r * 0.47, r * 1.24, r * 0.33); ctx.restore();
  const gl = xg10_glass(), gp = 30 * cs; ctx.drawImage(gl, -r - gp, -r - gp, r * 2 + gp * 2, r * 2 + gp * 2);
  if (glow > 0) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = clamp(glow); ctx.drawImage(gl, -r - gp, -r - gp, r * 2 + gp * 2, r * 2 + gp * 2); ctx.restore(); }
  ctx.restore();
  const bs = xg10_base(); ctx.drawImage(bs, -bs.ox * cs, cy - bs.oy * cs, bs.width * cs, bs.height * cs);
  const Pl = XG10_PLATE, py = cy + Pl.y * r;
  if (o.nk === undefined) { star4(ctx, 0, py, r * 0.11, '#6a3c10', 0.85); star4(ctx, 0, py - r * 0.008, r * 0.09, '#fff2c0', 0.5); }   // 名牌太小：只刻一顆星
  else if (o.nk > 0) {
    const s = r / XG10_A.r, pw = Pl.w * XG10_A.r - 44, ph = Pl.h * XG10_A.r - 26, fam = nwFont(10).replace(/^900 10px /, '');
    ctx.save(); ctx.translate(0, py); ctx.scale(s, s);
    if (o.nk < 1) { ctx.beginPath(); ctx.rect(-pw / 2 - 10, -ph, (pw + 20) * o.nk, ph * 2); ctx.clip(); }
    ctx.font = `900 52px ${fam}`; const nw1 = ctx.measureText(P.name).width, npx = Math.min(52, Math.floor(52 * pw / Math.max(1, nw1)));
    if (npx >= 28) { ctx.font = `900 ${npx}px ${fam}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(255,250,225,0.75)'; ctx.fillText(P.name, 0, 4); ctx.fillStyle = '#4a2a0c'; ctx.fillText(P.name, 0, 2); }
    else { drawMsg(ctx, P.name, 0, 2, pw, ph, { max: 52, min: 20, fam, weight: 900, gap: 1.1, fill: 'rgba(255,250,225,0.75)', box: false }); drawMsg(ctx, P.name, 0, 0, pw, ph, { max: 52, min: 20, fam, weight: 900, gap: 1.1, fill: '#4a2a0c', box: false }); }
    if (o.nk >= 1 && o.box !== false) dbgBox(ctx, 'text', 'name', -pw / 2, -ph / 2, pw / 2, ph / 2);
    ctx.restore();
    if (o.nk < 1) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; const hx = (-pw / 2 + pw * o.nk) * s; ctx.drawImage(tintDot('#fff2c0'), hx - 40, py - 40, 80, 80); star4(ctx, hx, py, 34 * s, '#ffffff', 0.9); ctx.restore(); }
  }
  ctx.restore();
}
function xg10t_shadow(ctx, x, gy, r, lift, a = 1) {
  const k = clamp(1 - lift / 1400), w = r * 1.25 * (0.4 + 0.6 * k); ctx.save(); ctx.translate(x, gy - 4); ctx.scale(1, 0.13); ctx.globalAlpha = a * (0.25 + 0.75 * k);
  const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, w); gr.addColorStop(0, 'rgba(20,20,60,0.7)'); gr.addColorStop(0.6, 'rgba(30,30,80,0.3)'); gr.addColorStop(1, 'rgba(30,30,80,0)'); ctx.fillStyle = gr; ctx.fillRect(-w, -w, w * 2, w * 2); ctx.restore();
}
function xg10t_puffs(ctx, t, x, gy, r, hits) {   // 落地時噴起來的雪
  const dot = glowDot(); ctx.save();
  hits.forEach(([h, amp], j) => { const q = (t - h) / 0.7; if (q < 0 || q > 1) return;
    ringBurst(ctx, x, gy - 4, t - h, { r0: r * 0.8, r1: r * 2.4 * amp, sq: 0.14, dur: 0.45, col: 'rgba(225,240,255,0.85)', w: 18 * amp, rot: 0 });
    for (let i = 0; i < 20; i++) { const s = i % 2 ? 1 : -1, d = (r * 0.72 + R(i + j * 40, 871) * r * 0.9 * amp) * eo(q), py = gy - 8 - Math.sin(Math.min(1, q * 1.3) * Math.PI) * (12 + R(i, 872) * r * 0.5) * amp, sz = (8 + R(i, 873) * r * 0.2) * (0.6 + amp * 0.5);
      ctx.globalAlpha = (1 - q) * 0.75; ctx.drawImage(dot, x + s * d - sz, py - sz, sz * 2, sz * 2); } });
  ctx.restore();
}
function xg10t_flakes(ctx, t, t0, cx, cy, o) {   // 從球裡噴出來的雪花：先往外，之後慢慢往下飄。o: n, d0, d1, s0, s1, up（只往上半邊）, life, layer（1 只畫小的、2 只畫大的模糊雪花）
  const q = t - t0; if (q < 0) return; const life = o.life ?? 1e9, fade = clamp((life - q) / 0.6);
  if (fade <= 0) return;
  for (let i = 0; i < o.n; i++) {
    const big = i % 5 === 0; if ((o.layer === 1 && big) || (o.layer === 2 && !big)) continue;
    const a = o.up ? -Math.PI * (0.06 + 0.88 * R(i, 881)) : R(i, 881) * Math.PI * 2, D = o.d0 + R(i, 882) * (o.d1 - o.d0), out = D * (1 - Math.exp(-q * 3.2)), sp = 30 + R(i, 883) * 60;
    const x = cx + Math.cos(a) * out * 1.2 + Math.sin(q * 0.9 + i) * 24 * Math.min(1, q), y = cy + Math.sin(a) * out * 0.85 + Math.max(0, q - 0.4) * sp;
    const s = (big ? o.s1 : o.s0 + R(i, 885) * (o.s1 - o.s0) * 0.5) * (0.4 + 0.6 * eo(Math.min(1, q * 3))), v = big && o.blur !== false ? 3 : i % 3;
    ctx.save(); ctx.globalAlpha = (big ? 0.6 : 0.92) * Math.min(1, q * 6) * fade; ctx.translate(x, y); ctx.rotate(R(i, 886) * 6 + q * (R(i, 887) - 0.5) * 2.4); ctx.drawImage(xg10_flake(v), -s / 2, -s / 2, s, s); ctx.restore();
  }
}
function xg10t_sparks(ctx, t, t0, cx, cy, n, v0, v1, dur) {   // 細碎的光粒
  const q = t - t0; if (q < 0 || q > dur) return; ctx.save(); ctx.globalCompositeOperation = 'lighter'; const dot = tintDot('#dff4ff');
  for (let i = 0; i < n; i++) { const a = R(i, 891) * 6.283, v = v0 + R(i, 892) * (v1 - v0), d = v * (1 - Math.exp(-q * 2.6)) / 2.6, s = (5 + R(i, 893) * 12) * (1 - q / dur); ctx.globalAlpha = 1 - q / dur; ctx.drawImage(dot, cx + Math.cos(a) * d - s, cy + Math.sin(a) * d * 0.8 + q * q * 60 - s, s * 2, s * 2); }
  ctx.restore();
}
function xg10t_twinkle(ctx, t, t0, cx, cy, r, n) {   // 球四周一閃一閃的星
  const q = t - t0; if (q < 0) return; ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < n; i++) { const ph = (q * (0.8 + R(i, 961) * 0.6) + R(i, 962)) % 1, sa = Math.sin(ph * Math.PI) * Math.min(1, q * 4), a = R(i, 963) * 6.283, d = r * (1.05 + R(i, 964) * 0.35); star4(ctx, cx + Math.cos(a) * d, cy + Math.sin(a) * d, (6 + sa * 16) * r / 150, i % 2 ? '#ffffff' : '#fff2b0', sa * 0.9); }
  ctx.restore();
}
function xg10t_snowLocal(ctx, t, x0, y0, x1, y1, n, a) {   // 只在一塊地方飄的雪（d1、d2 不蓋滿畫面）
  if (a <= 0) return; const dot = glowDot(), hh = y1 - y0; ctx.save();
  for (let i = 0; i < n; i++) { const d = R(i, 971), sp = 28 + d * 50, q = (t * sp + R(i, 972) * hh) % hh, y = y0 + q, x = x0 + R(i, 973) * (x1 - x0) + Math.sin(t * (0.6 + d) + i) * 16, s = 3 + d * d * 9;
    ctx.globalAlpha = a * (0.4 + 0.5 * d) * Math.min(1, q / 60, (hh - q) / 60); ctx.drawImage(dot, x - s, y - s, s * 2, s * 2); }
  ctx.restore();
}

// ---------- 快取：留言卡（跟 d4 同樣的紙、緞帶、金框，大小各級不同） ----------
const xg10t_cardCs = new Map();
function xg10t_card(w, h) {
  const key = w + 'x' + h; let c = xg10t_cardCs.get(key); if (c) return c;
  const pad = 60, rr = 20, k = clamp(h / 400, 0.68, 1); c = mk(w + pad * 2, h + pad * 2); const x = c.getContext('2d'); x.translate(c.width / 2, c.height / 2);
  x.save(); x.shadowColor = 'rgba(8,10,40,0.5)'; x.shadowBlur = 34; x.shadowOffsetY = 14; x.fillStyle = '#fff7ea'; x.beginPath(); x.roundRect(-w / 2, -h / 2, w, h, rr); x.fill(); x.restore();
  const pg = x.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2); pg.addColorStop(0, '#fffdf6'); pg.addColorStop(0.6, '#fbf1e0'); pg.addColorStop(1, '#f1e2c8'); x.fillStyle = pg; x.beginPath(); x.roundRect(-w / 2, -h / 2, w, h, rr); x.fill();
  x.save(); x.clip();
  for (let i = 0; i < Math.round(w * h / 500); i++) { x.fillStyle = `rgba(160,120,80,${0.03 + R(i, 831) * 0.05})`; x.fillRect((R(i, 832) - 0.5) * w, (R(i, 833) - 0.5) * h, 1.5, 1.5); }   // 紙的小點
  x.save(); x.translate(w / 2 - 40 * k, -h / 2 + 40 * k); x.rotate(Math.PI / 4); const bw = 34 * k;   // 右上角斜綁的緞帶
  const rb = x.createLinearGradient(0, -bw / 2, 0, bw / 2); rb.addColorStop(0, '#e86a7a'); rb.addColorStop(0.45, '#c8354e'); rb.addColorStop(1, '#8a1e36'); x.fillStyle = rb; x.fillRect(-200, -bw / 2, 400, bw);
  x.fillStyle = '#f2cf7a'; x.fillRect(-200, -bw / 2 - 2, 400, 3); x.fillRect(-200, bw / 2 - 1, 400, 3); x.restore();
  x.restore();
  const gold = x.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2); gold.addColorStop(0, '#f6dc8e'); gold.addColorStop(0.35, '#c9933a'); gold.addColorStop(0.65, '#f3d27a'); gold.addColorStop(1, '#a8752a');
  x.strokeStyle = gold; x.lineWidth = 4; x.beginPath(); x.roundRect(-w / 2 + 14, -h / 2 + 14, w - 28, h - 28, rr - 8); x.stroke();
  x.lineWidth = 1.5; x.beginPath(); x.roundRect(-w / 2 + 22, -h / 2 + 22, w - 44, h - 44, rr - 12); x.stroke();
  for (const sx of [-1, 1]) star4(x, sx * (w / 2 - 22), h / 2 - 22, 12, '#d9a64a');
  const cf = XG10_IMG.cflake; if (cf) { const fh = 150 * k, fw = cf.width * fh / cf.height; x.save(); x.translate(-w / 2 + 30 * k, -h / 2 + 24 * k); x.rotate(-0.22); x.shadowColor = 'rgba(40,20,10,0.35)'; x.shadowBlur = 10; x.shadowOffsetY = 4; x.drawImage(cf, -fw / 2, -fh / 2, fw, fh); x.restore(); }
  if (xg10t_cardCs.size > 6) xg10t_cardCs.clear(); xg10t_cardCs.set(key, c); return c;
}
const XG10T_INK = '#4a2638', XG10T_HAND = "'LXGW WenKai TC', 'Gaegu', 'Noto Sans TC'";
function xg10t_cardBody(ctx, t, C, o) {   // d1、d2：上排「來自 名字」＋金額，下面是留言。o: reveal, tk（沒有留言時謝詞出現的進度）, amt（金額跳出的進度）, box, tag（金額改成右下角的吊牌）
  const w = C.w, h = C.h, top = -h / 2 + 50, lx = -w / 2 + 92, nameW = o.tag ? w - 140 : w * 0.5 - 70;
  fitText(ctx, LX('from', P.name), lx, top, nameW, nwFont(34), '#6a2a40', null, 0, 'left');
  if (o.box) dbgBox(ctx, 'text', 'name', lx, top - 22, lx + nameW, top + 22);
  const ak = o.amt ?? 1;
  if (ak > 0 && !o.tag) { ctx.save(); ctx.translate(w / 2 - 46, top + 2); const s = ak < 1 ? eback(ak, 2.4) : 1; ctx.scale(s, s);
    const gg = ctx.createLinearGradient(0, -26, 0, 26); gg.addColorStop(0, '#fff6c8'); gg.addColorStop(0.45, '#ffd44a'); gg.addColorStop(1, '#e89418');
    fitText(ctx, P.amountText, 0, 0, w * 0.36, "50px 'Dela Gothic One', 'Noto Sans TC'", gg, '#5a2a06', 10, 'right'); ctx.restore();
    if (ak >= 1 && o.box) dbgBox(ctx, 'text', 'amount', w / 2 - 46 - w * 0.36, top - 28, w / 2 - 46, top + 28); }
  ctx.save(); ctx.strokeStyle = 'rgba(190,140,60,0.55)'; ctx.lineWidth = 2; ctx.setLineDash([6, 7]); ctx.beginPath(); ctx.moveTo(-w / 2 + 40, top + 36); ctx.lineTo(w / 2 - 40, top + 36); ctx.stroke(); ctx.restore();
  const my0 = top + 44, my1 = h / 2 - (o.tag ? 50 : 28), my = (my0 + my1) / 2, mh = my1 - my0, mw = w - 96;
  if (P.msg) drawMsg(ctx, P.msg, 0, my, mw, mh, { max: o.max ?? 40, min: 17, weight: 700, fam: XG10T_HAND, fill: XG10T_INK, reveal: o.reveal, box: o.box });
  else { const a = clamp(o.tk ?? 1); ctx.save(); ctx.globalAlpha *= a; fitText(ctx, LX('thanks'), 0, my, mw, cyFont(Math.min(56, mh * 0.6)), XG10T_INK, null, 0, 'center'); ctx.restore(); if (o.box && a >= 1) dbgBoxC(ctx, 'text', 'msg', 0, my, mw, Math.min(56, mh * 0.6) * 1.2); }
}
function xg10t_pill(ctx, x, y, k, maxW) {   // d1、d2 的小標題：深藍底帶＋金邊＋白字，左邊一顆雪花
  if (k <= 0) return; const s = k < 1 ? eback(k, 2.2) : 1, font = titleFont(CFG.title).replace('200px', '54px');
  ctx.save(); ctx.translate(x, y); ctx.rotate(-0.035); ctx.scale(s, s);
  ctx.font = font; const tw = Math.min(maxW, ctx.measureText(CFG.title).width), w = tw + 96, h = 76;
  const bg = ctx.createLinearGradient(0, -h / 2, 0, h / 2); bg.addColorStop(0, '#2a4ea8'); bg.addColorStop(1, '#122a6a');
  ctx.save(); ctx.shadowColor = 'rgba(10,20,60,0.5)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 6; ctx.fillStyle = bg; ctx.beginPath(); ctx.roundRect(0, -h / 2, w, h, h / 2); ctx.fill(); ctx.restore();
  ctx.strokeStyle = '#f3d27a'; ctx.lineWidth = 4; ctx.beginPath(); ctx.roundRect(0, -h / 2, w, h, h / 2); ctx.stroke();
  ctx.save(); ctx.translate(40, 0); ctx.rotate(t0Spin(k)); ctx.drawImage(xg10_flake(0), -26, -26, 52, 52); ctx.restore();
  fitText(ctx, CFG.title, 72, 3, maxW, font, '#ffffff', '#0a1a4a', 8, 'left');
  if (k >= 1) dbgBox(ctx, 'text', 'title', 0, -h / 2, w, h / 2);
  ctx.restore();
}
function xg10t_tag(ctx, t, x, y, k, box) {   // d1 的金額吊牌：紅底金邊，掛在卡片右下角（x 是右緣）
  if (k <= 0) return; const font = "52px 'Dela Gothic One', 'Noto Sans TC'"; ctx.save(); ctx.font = font; const tw0 = ctx.measureText(P.amountText).width, f = Math.min(1, 300 / tw0), tw = tw0 * f, w = tw + 56, h = 70;
  const s = k < 1 ? eback(k, 2.4) : 1; ctx.translate(x - w / 2, y); ctx.rotate(-0.04 + Math.sin(t * 2) * 0.01); ctx.scale(s, s);
  ctx.save(); ctx.shadowColor = 'rgba(40,0,10,0.45)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 5; const bg = ctx.createLinearGradient(0, -h / 2, 0, h / 2); bg.addColorStop(0, '#e2485e'); bg.addColorStop(1, '#9a1a34'); ctx.fillStyle = bg; ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 16); ctx.fill(); ctx.restore();
  ctx.strokeStyle = '#f3d27a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(-w / 2 + 5, -h / 2 + 5, w - 10, h - 10, 12); ctx.stroke();
  const gg = ctx.createLinearGradient(0, -26, 0, 26); gg.addColorStop(0, '#fffbe0'); gg.addColorStop(0.5, '#ffd84a'); gg.addColorStop(1, '#ffb21a');
  fitText(ctx, P.amountText, 0, 2, 300, font, gg, '#4a0a14', 10, 'center');
  if (k >= 1 && box) dbgBox(ctx, 'text', 'amount', -tw / 2, -h / 2, tw / 2, h / 2);
  ctx.restore();
}
const t0Spin = (k) => (1 - eo(clamp(k))) * -2.4;

// ---------------- d1：小水晶球（左下角） ----------------
function xg10t_pose1(t) {
  const T = XG10T.d1, G = XG10T_G.d1, k = lin(t, 0, T.land), u = Math.min(1.999, k * 2), f = u % 1;
  let x = mixv(-230, G.x, eo(k)), dy = 0, rot = 0;
  if (t < T.land) { dy = -(Math.floor(u) ? 34 : 70) * 4 * f * (1 - f); rot = -0.3 * (1 - eo(k)) + 0.12 * Math.sin(f * Math.PI) * (Math.floor(u) ? 0.5 : 1); }   // 一跳一跳地進來
  else if (t < T.hop) { const v = lin(t, T.land, T.hop); dy = -16 * 4 * v * (1 - v); }
  const sq = xg10t_squash(t, [[T.land / 2, 0.06], [T.land, 0.12], [T.hop, 0.05]]), env = xg10t_env(t, T.sh0, T.sh1, 0.12, 0.4);
  rot += env * 0.11 * Math.sin((t - T.sh0) * Math.PI * 2 * 2.6) + 0.04 * Math.exp(-Math.max(0, t - T.land) * 5) * Math.sin((t - T.land) * 20) * (t > T.land ? 1 : 0);
  x += env * 5 * Math.sin((t - T.sh0) * Math.PI * 2 * 5.2);
  return { x, gy: G.gy, r: G.r, dy, sx: 1 + sq * 0.7, sy: 1 - sq, rot, cy: G.gy + dy - XG10_BASE * G.r };
}
function xg10t_d1(ctx, t) {
  const T = XG10T.d1, G = XG10T_G.d1, C = XG10T_C.d1, D = T.dur, out = ei(lin(t, T.out, D - 0.05)), po = xg10t_pose1(t);
  const glow = 0.55 * xg10t_after(t, T.end, 1, 2.2) + 0.3 * xg10t_after(t, T.amt, 1, 3) + 0.05 + 0.04 * Math.sin(t * 2.6);
  ctx.save(); ctx.translate(-out * 1080, 0);
  // 底下一層淡淡的藍光，讓小卡和直播畫面分開
  ctx.save(); ctx.globalAlpha = eo(lin(t, 0, 0.4)); ctx.translate(500, 1010); ctx.scale(1, 0.36); ctx.drawImage(tintDot('#2a3a8a'), -640, -640, 1280, 1280); ctx.restore();
  xg10t_snowLocal(ctx, t, 20, 660, 980, 1075, 16, eo(lin(t, 0.2, 0.8)));
  // 卡片
  const ck = lin(t, T.card0, T.card0 + 0.42);
  if (ck > 0) { const cc = xg10t_card(C.w, C.h), e = ck < 1 ? eback(ck, 1.5) : 1;
    ctx.save(); ctx.globalAlpha *= Math.min(1, ck * 3); ctx.translate(C.x - (1 - eo5(ck)) * 120, C.y + Math.sin(t * 1.4) * 3); ctx.rotate(-0.015 + (1 - e) * 0.12); ctx.scale(0.85 + 0.15 * e, 0.85 + 0.15 * e); ctx.drawImage(cc, -cc.width / 2, -cc.height / 2);
    xg10t_cardBody(ctx, t, C, { reveal: msgLen() * lin(t, T.type0, T.type1), tk: lin(t, T.type0, T.type0 + 0.5), box: ck >= 1 && t >= T.type1 && out <= 0, max: 36, tag: true });
    xg10t_tag(ctx, t, C.w / 2 - 26, C.h / 2 - 6, lin(t, T.amt, T.amt + 0.3), ck >= 1 && out <= 0);
    ctx.restore();
    const q = t - T.amt; if (q >= 0 && q < 0.45) { const ax = C.x + C.w / 2 - 150, ay = C.y + C.h / 2 - 6; ringBurst(ctx, ax, ay, q, { r0: 40, r1: 200, sq: 0.45, dur: 0.4, col: 'rgba(255,236,170,0.9)', w: 14, rot: 0 }); xg10t_sparks(ctx, t, T.amt, ax, ay, 18, 200, 520, 0.6); }
  }
  xg10t_pill(ctx, C.x - C.w / 2 + 6, C.y - C.h / 2 - 30, lin(t, 0.45, 0.68), 520);
  // 小水晶球
  xg10t_shadow(ctx, po.x, po.gy, po.r, -po.dy, Math.min(1, t * 4));
  xg10t_globe(ctx, t, { ...po, glow, lit: lin(t, T.land, T.land + 1), p: XG10T_P.d1(t), E: xg10t_E('d1', t), ph: 0.4 });
  xg10t_puffs(ctx, t, po.x, po.gy, po.r, [[T.land, 0.8], [T.hop, 0.35]]);
  xg10t_flakes(ctx, t, T.end, po.x, po.cy - po.r * 0.6, { n: 9, d0: 90, d1: 230, s0: 18, s1: 40, up: true, life: 1.3, blur: false });
  xg10t_twinkle(ctx, t, T.amt, po.x, po.cy, po.r, 6);
  ctx.restore();
}

// ---------------- d2：中型水晶球（下方三分之一） ----------------
let xg10t_bankC = null;
function xg10t_bank() {   // 下方的雪堆（快取）
  if (xg10t_bankC) return xg10t_bankC; const c = mk(W, 260), x = c.getContext('2d');
  const layer = (y0, amp, f, ph, c0, c1) => { const gr = x.createLinearGradient(0, y0 - amp, 0, 260); gr.addColorStop(0, c0); gr.addColorStop(1, c1); x.fillStyle = gr; x.beginPath(); x.moveTo(0, 260);
    for (let i = 0; i <= 64; i++) { const u = i / 64; x.lineTo(u * W, y0 - amp * (0.5 + 0.5 * Math.sin(u * f + ph)) - amp * 0.4 * Math.sin(u * f * 2.3 + ph * 2)); } x.lineTo(W, 260); x.fill(); };
  x.filter = 'blur(2px)'; layer(120, 60, 7, 1, 'rgba(170,190,240,0.75)', 'rgba(90,110,180,0.9)'); layer(170, 50, 9, 3, 'rgba(225,235,255,0.95)', 'rgba(150,170,225,1)'); x.filter = 'none';
  for (let i = 0; i < 90; i++) { x.globalAlpha = 0.4 + R(i, 981) * 0.5; star4(x, R(i, 982) * W, 150 + R(i, 983) * 100, 2 + R(i, 984) * 5, '#ffffff'); }
  return (xg10t_bankC = c);
}
function xg10t_pose2(t) {
  const T = XG10T.d2, G = XG10T_G.d2; let dy = 0;
  if (t < T.land) { const k = lin(t, T.fall, T.land); dy = -980 * (1 - k * k); }
  else if (t < T.hop) { const v = lin(t, T.land, T.hop); dy = -46 * 4 * v * (1 - v); }
  const sq = xg10t_squash(t, [[T.land, 0.14], [T.hop, 0.06]]), env = xg10t_env(t, T.sh0, T.sh1, 0.15, 0.45);
  let rot = env * 0.085 * Math.sin((t - T.sh0) * Math.PI * 2 * 2.4), x = G.x + env * 8 * Math.sin((t - T.sh0) * Math.PI * 2 * 4.8 + 1);
  rot += 0.022 * xg10t_after(t, T.pop, 1, 3) * Math.sin((t - T.pop) * 22);
  const fk = t < T.land ? lin(t, T.fall, T.land) : 1;
  return { x, gy: G.gy, r: G.r, dy, sx: (1 + sq * 0.7) * (1 - 0.03 * fk * fk * (t < T.land ? 1 : 0)), sy: (1 - sq) * (1 + 0.06 * fk * fk * (t < T.land ? 1 : 0)), rot, cy: G.gy + dy - XG10_BASE * G.r };
}
function xg10t_d2(ctx, t) {
  const T = XG10T.d2, C = XG10T_C.d2, D = T.dur, app = eo(lin(t, 0, 0.35)), out = ei(lin(t, T.out, D - 0.05)), po = xg10t_pose2(t);
  const pk = decay(t, [[T.land, 1], [T.hop, 0.35], [T.pop, 0.8]], 10), glow = 0.85 * xg10t_after(t, T.pop, 1, 1.8) + 0.4 * xg10t_after(t, T.end, 1, 2.2) + (t > T.pop ? 0.12 + 0.05 * Math.sin(t * 2.4) : 0);
  ctx.save(); ctx.globalAlpha = 1 - out * 0.6; ctx.translate(0, out * 600);
  ctx.save(); shakeAt(ctx, t, pk * 9);
  // 下方三分之一：夜色漸層＋雪堆
  ctx.save(); ctx.globalAlpha *= app; const hz = ctx.createLinearGradient(0, 520, 0, H); hz.addColorStop(0, 'rgba(12,18,60,0)'); hz.addColorStop(0.55, 'rgba(14,22,72,0.55)'); hz.addColorStop(1, 'rgba(10,14,50,0.82)'); ctx.fillStyle = hz; ctx.fillRect(-80, 520, W + 160, H - 440);
  ctx.drawImage(xg10t_bank(), 0, H - 200 + (1 - app) * 80, W, 260); ctx.restore();
  xg10t_snowLocal(ctx, t, -20, 470, W + 20, 1080, 38, app);
  // 卡片：從球後面滑出來
  const ck = lin(t, T.card0, T.card0 + 0.5);
  if (ck > 0) { const cc = xg10t_card(C.w, C.h), e = eo5(ck), cx = mixv(po.x + 60, C.x, e), sc = mixv(0.3, 1, e);
    ctx.save(); ctx.globalAlpha *= Math.min(1, ck * 4); ctx.translate(cx, C.y + Math.sin(t * 1.3) * 3); ctx.rotate(-0.012 + (1 - e) * 0.1); ctx.scale(sc, sc); ctx.drawImage(cc, -cc.width / 2, -cc.height / 2);
    xg10t_cardBody(ctx, t, C, { reveal: msgLen() * lin(t, T.type0, T.type1), tk: lin(t, T.type0, T.type0 + 0.5), amt: lin(t, T.pop, T.pop + 0.3), box: ck >= 1 && t >= T.type1 && out <= 0, max: 40 });
    ctx.restore();
    const q = t - T.pop; if (q >= 0 && q < 0.5) { const ax = C.x + C.w / 2 - 46 - C.w * 0.1, ay = C.y - C.h / 2 + 52; ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 1 - q / 0.5; ctx.drawImage(tintDot('#fff6d0'), ax - 260, ay - 80, 520, 160); ctx.restore(); ringBurst(ctx, ax, ay, q, { r0: 60, r1: 300, sq: 0.4, dur: 0.45, col: 'rgba(255,236,170,0.9)', w: 18, rot: 0 }); }
  }
  xg10t_pill(ctx, C.x - C.w / 2 + 8, C.y - C.h / 2 - 34, lin(t, T.card0 + 0.3, T.card0 + 0.5), 640);
  // 水晶球
  if (t >= T.fall) {
    xg10t_shadow(ctx, po.x, po.gy, po.r, -po.dy);
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.3 + glow * 0.45; ctx.translate(po.x, po.gy + 12); ctx.scale(1, 0.2); ctx.drawImage(tintDot('#cfeeff'), -po.r * 1.5, -po.r * 1.5, po.r * 3, po.r * 3); ctx.restore();   // 地上的光
    if (t > T.pop - 0.1) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.6 * xg10t_after(t, T.pop, 1, 1.2) + 0.15; ctx.translate(po.x, po.cy); ctx.rotate(t * 0.2); const rc = xg10_rays(), rs = po.r / 300 * 0.85; ctx.drawImage(rc, -800 * rs, -800 * rs, 1600 * rs, 1600 * rs); ctx.restore(); }   // 小高潮後球後面的光芒
    if (t < T.land) { const v = lin(t, T.fall, T.land); ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';   // 落下的速度線
      for (let i = 0; i < 10; i++) { const sx = po.x + (R(i, 951) * 2 - 1) * po.r * 1.1, len = 100 + R(i, 952) * 200, y0 = po.cy - po.r * (0.2 + R(i, 953) * 0.8) - ((t * 2200 + R(i, 954) * 700) % 700); ctx.globalAlpha = v * (0.25 + R(i, 955) * 0.3); ctx.strokeStyle = '#d8ecff'; ctx.lineWidth = 2 + R(i, 956) * 3; ctx.beginPath(); ctx.moveTo(sx, y0); ctx.lineTo(sx, y0 - len); ctx.stroke(); }
      ctx.restore(); }
    xg10t_globe(ctx, t, { ...po, glow, lit: lin(t, T.land, T.land + 1), p: XG10T_P.d2(t), E: xg10t_E('d2', t), ph: 0.7 });
    xg10t_puffs(ctx, t, po.x, po.gy, po.r, [[T.land, 1], [T.hop, 0.45]]);
  }
  // 小高潮：雪花從球裡噴出來
  if (t >= T.pop) { ringBurst(ctx, po.x, po.cy, t - T.pop, { r0: po.r * 0.95, r1: 520, sq: 0.8, dur: 0.5, col: 'rgba(210,240,255,0.95)', w: 30, rot: 0 }); xg10t_sparks(ctx, t, T.pop, po.x, po.cy, 40, 300, 900, 1.1); }
  xg10t_flakes(ctx, t, T.pop, po.x, po.cy - po.r * 0.3, { n: 20, d0: 220, d1: 560, s0: 26, s1: 90, up: true, life: 2.6 });
  xg10t_twinkle(ctx, t, T.end, po.x, po.cy, po.r, 8);
  ctx.restore();
  if (t >= T.pop && t < T.pop + 0.12) flash(ctx, (1 - (t - T.pop) / 0.12) * 0.12, '#eef8ff');
  ctx.restore();
}

// ---------------- d3：大水晶球（接近全螢幕） ----------------
function xg10t_pose3(t) {
  const T = XG10T.d3, G = XG10T_G.d3; let dy = 0, sx = 1, sy = 1;
  if (t < T.land) { const k = lin(t, T.fall, T.land); dy = -1100 * (1 - k * k); sy = 1 + 0.06 * k * k; sx = 1 - 0.03 * k * k; }
  else if (t < T.hop) { const v = lin(t, T.land, T.hop); dy = -70 * 4 * v * (1 - v); }
  const sq = xg10t_squash(t, [[T.land, 0.15], [T.hop, 0.07]]); sx *= 1 + sq * 0.7; sy *= 1 - sq;
  const env = xg10t_env(t, T.sh0, T.sh1, 0.18, 0.55);
  let rot = env * 0.075 * Math.sin((t - T.sh0) * Math.PI * 2 * 2.4), jx = env * 10 * Math.sin((t - T.sh0) * Math.PI * 2 * 4.8 + 1);
  if (t > T.charge && t < T.boom) { const c = lin(t, T.charge, T.boom); jx += (R(Math.floor(t * 40), 991) - 0.5) * 8 * c * c; }   // 蓄力：抖
  if (t >= T.boom) rot += 0.025 * Math.exp(-(t - T.boom) * 3) * Math.sin((t - T.boom) * 22);
  return { x: G.x + jx, gy: G.gy, r: G.r, dy, sx, sy, rot, cy: G.gy + dy - XG10_BASE * G.r };
}
function xg10t_d3Scene(ctx, t) {
  const T = XG10T.d3, C = XG10T_C.d3, B = T.boom, po = xg10t_pose3(t), ck = lin(t, T.charge, B), cke = ei(ck), after = t >= B, qa = t - B, app = eo(lin(t, 0, 0.35));
  const pk = decay(t, [[T.land, 1], [T.hop, 0.4], [B, 1.4], [T.title, 0.4], [T.amt1, 0.3]], 9), gcx = po.x, gcy = po.cy;
  const glow = after ? 0.2 + 0.85 * Math.exp(-qa * 2.2) + 0.07 * Math.sin(t * 2.4) : 0.85 * cke;
  ctx.save(); ctx.globalAlpha = app;
  dimBG(ctx, 1, [600, 500, 1000, 'rgba(90,140,255,0.35)']);
  ctx.save(); ctx.globalAlpha *= 0.9; ctx.drawImage(xg10_bg(), -60, -40, W + 120, H + 80); ctx.restore();
  ctx.save(); camV2(ctx, gcx, XG10T_G.d3.gy - XG10_BASE * XG10T_G.d3.r, 1 + 0.06 * (after ? Math.exp(-qa * 5) : cke) + pk * 0.01); shakeAt(ctx, t, pk * 16 + (t < B ? cke * 6 : 0));
  xg10_snowBg(ctx, t, 1, 0, 50);
  if (ck > 0 && t < B + 0.2) { ctx.fillStyle = `rgba(4,6,24,${0.45 * eo(ck) * (after ? 1 - qa / 0.2 : 1)})`; ctx.fillRect(-100, -100, W + 200, H + 200); }
  const ra = t < B ? 0.8 * cke : 0.28 + 0.6 * Math.exp(-qa * 1.6);   // 球後面的光芒
  if (ra > 0) { const rc = xg10_rays(), rs = (t < B ? 0.75 + 0.25 * cke : 1.05 + 0.15 * Math.exp(-qa * 2)) * po.r / 300; ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = ra; ctx.translate(gcx, gcy); ctx.rotate(t * 0.16); ctx.drawImage(rc, -800 * rs, -800 * rs, 1600 * rs, 1600 * rs); ctx.restore(); }
  xg10t_flakes(ctx, t, B, gcx, gcy - po.r * 0.2, { n: 40, d0: 260, d1: 950, s0: 30, s1: 150, layer: 2 });   // 大的模糊雪花在球後面，不擋名牌
  if (t >= T.fall) {
    xg10t_shadow(ctx, po.x, po.gy, po.r, -po.dy);
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.32 + glow * 0.4; ctx.translate(po.x, po.gy + 16); ctx.scale(1, 0.18); ctx.drawImage(tintDot('#cfeeff'), -po.r * 1.4, -po.r * 1.4, po.r * 2.8, po.r * 2.8); ctx.restore();
    if (t < T.land) { const v = lin(t, T.fall, T.land); ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
      for (let i = 0; i < 14; i++) { const sx = po.x + (R(i, 951) * 2 - 1) * po.r * 1.15, len = 140 + R(i, 952) * 280, y0 = po.cy - po.r * (0.2 + R(i, 953) * 0.9) - ((t * 2500 + R(i, 954) * 850) % 850); ctx.globalAlpha = v * (0.25 + R(i, 955) * 0.35); ctx.strokeStyle = '#d8ecff'; ctx.lineWidth = 2 + R(i, 956) * 4; ctx.beginPath(); ctx.moveTo(sx, y0); ctx.lineTo(sx, y0 - len); ctx.stroke(); }
      ctx.restore(); }
    xg10t_globe(ctx, t, { ...po, glow, lit: lin(t, T.land, T.land + 1), p: XG10T_P.d3(t), E: xg10t_E('d3', t), nk: lin(t, T.name0, T.name1) });
    xg10t_puffs(ctx, t, po.x, po.gy, po.r, [[T.land, 1], [T.hop, 0.45]]);
    const sw = ((t - T.name1) / 2.4) % 1;   // 名牌刻好之後偶爾閃一道光
    if (t > T.name1 && sw < 0.35) { const q = sw / 0.35, hx = po.x + (-0.5 + q) * XG10_PLATE.w * po.r, hy = po.cy + XG10_PLATE.y * po.r; ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = Math.sin(q * Math.PI) * 0.7; ctx.drawImage(tintDot('#fff0c0'), hx - 26, hy - 26, 52, 52); ctx.restore(); }
  }
  // 蓄力：光被吸進球裡
  if (ck > 0 && t < B) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round'; const dot = tintDot('#d6f2ff');
    for (let i = 0; i < 44; i++) { const q = ((t - T.charge) * (0.8 + R(i, 921) * 0.9) * (1 + ck) + R(i, 922)) % 1, a = R(i, 923) * 6.283, d = po.r * 1.02 + (450 + R(i, 924) * 550) * Math.pow(1 - q, 1.6), d2 = d + 30 + 130 * (1 - q), s = 6 + R(i, 925) * 10, al = Math.sin(q * Math.PI) * Math.min(1, ck * 2.5);
      const ca = Math.cos(a), sa = Math.sin(a) * 0.85; ctx.globalAlpha = al * 0.5; ctx.strokeStyle = '#bfe8ff'; ctx.lineWidth = s * 0.5; ctx.beginPath(); ctx.moveTo(gcx + ca * d, gcy + sa * d); ctx.lineTo(gcx + ca * d2, gcy + sa * d2); ctx.stroke();
      ctx.globalAlpha = al; ctx.drawImage(dot, gcx + ca * d - s, gcy + sa * d - s, s * 2, s * 2); }
    ctx.restore(); }
  // 爆點：衝擊波、雪花噴出半個畫面（不碎裂）
  if (after && qa < 0.8) { ringBurst(ctx, gcx, gcy, qa, { r0: po.r * 0.9, r1: 1000, sq: 0.8, dur: 0.55, col: 'rgba(210,240,255,0.95)', w: 44, rot: 0 }); ringBurst(ctx, gcx, gcy, qa - 0.12, { r0: po.r, r1: 760, sq: 0.8, dur: 0.55, col: 'rgba(255,255,255,0.8)', w: 20, rot: 0 }); }
  xg10t_sparks(ctx, t, B, gcx, gcy, 70, 400, 1300, 1.3);
  xg10t_flakes(ctx, t, B, gcx, gcy - po.r * 0.2, { n: 40, d0: 260, d1: 950, s0: 30, s1: 150, layer: 1 });
  // 卡片（留言）
  const k = lin(t, T.card0, T.card0 + 0.5);
  if (k > 0) { const cc = xg10t_card(C.w, C.h), e = k < 1 ? eback(k, 1.4) : 1;
    ctx.save(); ctx.translate(C.x + (1 - eo5(k)) * 900, C.y + Math.sin(t * 1.3) * 4); ctx.rotate(-0.022 + (1 - e) * 0.3 + Math.sin(t * 1.1) * 0.004); ctx.drawImage(cc, -cc.width / 2, -cc.height / 2);
    const ok = t >= T.type1 && k >= 1, tw = C.w - 150, th = C.h - 110;
    if (P.msg) drawMsg(ctx, P.msg, -4, 10, tw, th, { max: 48, min: 22, weight: 700, fam: XG10T_HAND, fill: XG10T_INK, reveal: msgLen() * lin(t, T.type0, T.type1), box: ok });
    else { const a = lin(t, T.type0, T.type0 + 0.5); ctx.globalAlpha *= a; fitText(ctx, LX('thanks'), 0, 8, tw, cyFont(72), XG10T_INK, null, 0, 'center'); if (ok && a >= 1) dbgBoxC(ctx, 'text', 'msg', 0, 8, tw, 86); }
    ctx.restore(); }
  if (MASCOT && t >= T.amt1 - 0.2) mascotV2(ctx, t, lin(t, T.amt1 - 0.2, T.amt1 + 0.15), 1800, 975, 170, true);
  // 金額（用 d4 的金色大字快取，縮小一點）
  const ak = lin(t, T.amt0, T.amt1);
  if (ak > 0) { const c = xg10_amt(P.amountText), A = XG10T_AMT3, fit = Math.min(0.82, A.w / c.tw), s = fit * (ak < 1 ? eback(ak, 2.4) : 1) * (1 + pk * 0.05 + 0.015 * Math.sin(t * 3)), y = A.y + Math.sin(t * 1.8) * 4;
    ctx.save(); ctx.globalAlpha *= Math.min(1, ak * 3); ctx.translate(A.x, y); ctx.scale(s, s); ctx.drawImage(c, -c.width / 2, -c.height / 2); ctx.restore();
    if (ak >= 1) { dbgBoxC(ctx, 'text', 'amount', A.x, y, c.tw * fit, c.th * fit * 1.1); ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (let i = 0; i < 6; i++) { const ph = (t * 0.7 + R(i, 901)) % 1, sa = Math.sin(ph * Math.PI); star4(ctx, A.x + (R(i, 902) - 0.5) * c.tw * fit, y + (R(i, 903) - 0.5) * c.th * fit * 0.9, 8 + sa * 18, i % 2 ? '#ffffff' : '#fff2b0', sa * 0.9); } ctx.restore(); }
    const q = t - T.amt1; if (q >= 0 && q < 0.45) ringBurst(ctx, A.x, y, q, { r0: 140, r1: 440, sq: 0.36, dur: 0.42, col: 'rgba(255,240,200,0.9)', rot: 0 }); }
  if (t >= T.title) { ringBurst(ctx, XG10T_TITLE3.x, XG10T_TITLE3.y, t - T.title, { r1: 900, sq: 0.4, col: 'rgba(220,240,255,0.9)' }); shardsV2(ctx, XG10T_TITLE3.x, XG10T_TITLE3.y, t - T.title, 20, ['#ffffff', '#d6f2ff', '#fff2b0']); }
  heroTitle(ctx, t, XG10T_TITLE3.x, XG10T_TITLE3.y, lin(t, T.title, T.title + 0.2), { maxW: XG10T_TITLE3.maxW, rot: -0.035, pk: pk * 0.6 + 0.04 * Math.sin(t * 2.6), depth: 14, s: 0.82 });
  xg10_snowBg(ctx, t * 1.1 + 3, 0.7 * lin(t, B, B + 0.6), 70, 80);
  ctx.restore(); ctx.restore();
  if (t >= T.land && t < T.land + 0.1) flash(ctx, (1 - (t - T.land) / 0.1) * 0.12, '#eaf4ff');
  if (after && qa < 0.26) flash(ctx, Math.pow(1 - qa / 0.26, 2) * 0.6, '#eef8ff');
}
function xg10t_d3(ctx, t) {
  const keep = exitV2.center, po = xg10t_pose3(Math.min(t, XG10T.d3.dur - 0.6)); exitV2.center = [po.x, po.cy];
  try { runV2(ctx, t, { T: 1e9, exit: 0.55, exitKind: 'iris', pre: xg10t_d3Scene }); } finally { exitV2.center = keep; }
}
VARS.d1[10] = { name: '小水晶球', fn: xg10t_d1, dur: XG10T.d1.dur };
VARS.d2[10] = { name: '搖一搖水晶球', fn: xg10t_d2, dur: XG10T.d2.dur };
VARS.d3[10] = { name: '水晶球發光', fn: xg10t_d3, dur: XG10T.d3.dur };
// ======================= Generic bridge: a donation show played for a sub, gift sub or raid =======================
// A donation show draws four things: the name (P.name), a big line (P.amountText), a small line (P.msg) and the title
// (CFG.title). genRegister() registers a donation theme on the sub / gift / raid tiers; when such an entry plays, the bridge
//   - picks the donation tier whose show to use (GEN_FROM) and takes that show's draw function, length and sound,
//   - sets the title for the kind (sub / gift / raid) from the theme's own five-language titles,
//   - swaps P.amountText and P.msg for the kind's text only while the frame is drawn, so the donation state is never touched
//     and nothing carries over between shows (the next donation still sees its own amount and message).
// Big / small line:  gift  "x N"            / "<name> gifted N subs"      (LX nameGift)
//                    raid  "N people"        / "<name> is here with N"    (LX sub1Raid + sub2Raid)
//                    sub   "<name>"          / the theme's thank-you line (o.subLine), else LX nameSub
// It never holds the last scene (CFG.holdSec = 0). Other donation themes can use it the same way: genRegister(index, {...}).
const GEN_FROM = { sub: 'd1', g1: 'd1', g5: 'd1', g10: 'd2', g25: 'd3', g50: 'd4', g100: 'd4', r1: 'd1', r2: 'd2', r3: 'd3', r4: 'd4' };
const genKind = (id) => (id === 'sub' ? 'sub' : id[0] === 'r' ? 'raid' : 'gift');
const GEN_L10N = {
  'zh-TW': { genRaidBig: (n) => `${n} 人` },
  'zh-CN': { genRaidBig: (n) => `${n} 人` },
  ja: { genRaidBig: (n) => `${n} 人` },
  ko: { genRaidBig: (n) => `${n}명` },
  en: { genRaidBig: (n) => `${n} RAIDERS` },
};
const genPick = (byLang) => (byLang ? byLang[curLang()] || byLang['zh-TW'] || '' : '');
for (const l of Object.keys(GEN_L10N)) Object.assign(L10N[l], GEN_L10N[l]);

function genText(G) {
  const n = CFG.n || 1, name = P.name;
  if (G.kind === 'gift') return { big: `×${n}`, small: LX('nameGift', name, n) };
  if (G.kind === 'raid') return { big: LX('genRaidBig', n), small: `${LX('sub1Raid', name)} ${LX('sub2Raid', n)}` };
  return { big: name, small: genPick(G.subLine) || LX('nameSub', name) };
}
function genWrap(fn) {
  return (ctx, t) => {
    const G = CFG.gen; if (!G) return fn(ctx, t);
    const keep = [P.amountText, P.msg], txt = genText(G);
    P.amountText = txt.big; P.msg = txt.small;
    try { return fn(ctx, t); } finally { P.amountText = keep[0]; P.msg = keep[1]; }
  };
}
// theme: the donation theme index; o.name: the entry name; o.titles: { sub, gift, raid } each { 'zh-TW': ..., en: ..., ... };
// o.subLine (optional): the small line for a sub, by language.
function genRegister(theme, o) {
  for (const [id, from] of Object.entries(GEN_FROM)) {
    const src = (VARS[from] || [])[theme];
    if (!src || !src.fn) throw new Error(`genRegister: ${from} has no theme ${theme}`);
    VARS[id].push({ name: o.name, fn: genWrap(src.fn), dur: src.dur, sfx: `${from}_${theme}`, gen: { from, theme, kind: genKind(id), titles: o.titles, subLine: o.subLine || null } });
  }
}
const _setTierGen = window.setTier;
window.setTier = function (id, v) {
  const d = _setTierGen(id, v), V = (VARS[id] || [])[CFG.v], G = !DON_TIERS[id] && V && V.gen ? V.gen : null;
  CFG.gen = G;
  if (G) {
    CFG.title = genPick(G.titles[G.kind]) || CFG.title;
    CFG.pal = (DON_PAL[G.from] || [])[G.theme] || DON_TIERS[G.from].pal;
    CFG.holdSec = 0;
    const txt = genText(G);
    for (const f of FONT_FAMS) { try { document.fonts.load(f, P.name + txt.big + txt.small + CFG.title); } catch (e) {} }
  }
  return d;
};
// ======================= The three Christmas donation themes, also on sub / gift sub / raid =======================
// Registered through the generic bridge (66_generic_bridge.js): appended after each tier's own shows, in this order
// (sleigh, tree, globe), so existing indexes stay as they are. Titles are per kind, in five languages; a sub's small line is
// the same Christmas thank-you for all three.
const XMAS_SUB_LINE = {
  'zh-TW': '謝謝你的訂閱！聖誕快樂！', 'zh-CN': '谢谢你的订阅！圣诞快乐！', ja: 'サブスクありがとう！メリークリスマス！',
  ko: '구독 감사합니다! 메리 크리스마스!', en: 'Thanks for subscribing! Merry Christmas!',
};
genRegister(8, {
  name: '聖誕雪橇',
  subLine: XMAS_SUB_LINE,
  titles: {
    gift: { 'zh-TW': '禮物雨!!', 'zh-CN': '礼物雨!!', ja: 'プレゼントの雨!!', ko: '선물 비가 내려요!!', en: 'GIFT DROP!!' },
    raid: { 'zh-TW': '聖誕大揪團!!', 'zh-CN': '圣诞大突袭!!', ja: 'クリスマス大レイド!!', ko: '크리스마스 레이드!!', en: 'CHRISTMAS RAID!!' },
    sub: { 'zh-TW': '歡迎搭上雪橇!!', 'zh-CN': '欢迎坐上雪橇!!', ja: 'ソリへようこそ!!', ko: '썰매에 탑승!!', en: 'ALL ABOARD!!' },
  },
});
genRegister(9, {
  name: '聖誕樹點燈',
  subLine: XMAS_SUB_LINE,
  titles: {
    gift: { 'zh-TW': '禮物掛滿樹!!', 'zh-CN': '礼物挂满树!!', ja: 'ツリーにギフト!!', ko: '트리에 선물 가득!!', en: 'GIFTS ON THE TREE!!' },
    raid: { 'zh-TW': '大家來點燈!!', 'zh-CN': '大家来点灯!!', ja: 'みんなで点灯!!', ko: '다 함께 점등!!', en: 'LIGHT IT UP TOGETHER!!' },
    sub: { 'zh-TW': '點亮新的星星!!', 'zh-CN': '点亮新的星星!!', ja: '新しい星が灯った!!', ko: '새 별이 빛나요!!', en: 'A NEW STAR!!' },
  },
});
genRegister(10, {
  name: '雪花水晶球',
  subLine: XMAS_SUB_LINE,
  titles: {
    gift: { 'zh-TW': '禮物滿滿!!', 'zh-CN': '礼物满满!!', ja: 'ギフトがいっぱい!!', ko: '선물이 가득!!', en: 'GIFTS GALORE!!' },
    raid: { 'zh-TW': '水晶球派對!!', 'zh-CN': '水晶球派对!!', ja: 'スノードームに集合!!', ko: '스노볼 파티!!', en: 'SNOW GLOBE PARTY!!' },
    sub: { 'zh-TW': '歡迎來到雪花小鎮!!', 'zh-CN': '欢迎来到雪花小镇!!', ja: '雪の街へようこそ!!', ko: '눈의 마을에 어서 와요!!', en: 'WELCOME TO SNOWTOWN!!' },
  },
});
// ======================= Custom title per theme =======================
// The streamer can give a theme its own title (settings.donations.themeTitles on the server). The server sends it with each
// show of that theme as titleOverride (a donation, or a sub / gift / raid show borrowing the theme), and the stage calls
// setTitleOverride() before setTier for every show (an empty string for shows without one) and again with '' when the show
// ends, so it never carries over to the next show. While set, it replaces CFG.title whatever the tier, kind or language.
// Each theme already shrinks its title to fit its band / plate (heroTitle's maxW, the d1-d3 tags' maxW), so a long custom
// title is scaled down, not drawn past the ribbon. Glyphs missing from the bundled font subsets fall back through the canvas
// font stack (canvasFontStack in 39_v2_zi18n.js ends with a generic family).
// setThemeTitles(map) keeps the whole map so the warm-up draws each theme with the title it will really show.
const TITLE_MAX = 16;   // the server cuts at the same length (server/services/donation-tiers.js cleanThemeTitle)
function cleanTitle(s) {
  const text = String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim();
  return Array.from(text).slice(0, TITLE_MAX).join('').trim();
}
P.titleOverride = '';
let THEME_TITLES = {};
window.setTitleOverride = function (s) {
  P.titleOverride = cleanTitle(s);
  if (CFG && CFG.id) setTier(CFG.id, CFG.v);
};
window.setThemeTitles = function (map) {
  const out = {};
  if (map && typeof map === 'object') for (const k of Object.keys(map)) { const v = /^\d{1,2}$/.test(k) ? cleanTitle(map[k]) : ''; if (v) out[k] = v; }
  THEME_TITLES = out;
};
const themeTitleFor = (theme) => THEME_TITLES[String(theme)] || '';
const _setTierTitle = window.setTier;
window.setTier = function (id, v) {
  const d = _setTierTitle(id, v);
  if (P.titleOverride) {
    CFG.title = P.titleOverride;
    for (const f of FONT_FAMS) { try { document.fonts.load(f, CFG.title); } catch (e) {} }
  }
  return d;
};

// ======================= 時間軸與輸出 =======================
const SCN = { teaser: sceneTeaser, black: sceneBlack, burst: sceneBurst, montage: sceneMontage, laser: sceneLaser, ink: sceneInk, main: sceneMain, exit: sceneExit };
function drawFull(t) {
  let acc = 0;
  for (let i = 0; i < CFG.segs.length; i++) {
    const [fn, s0, s1] = CFG.segs[i]; const d = s1 - s0;
    if (t < acc + d || i === CFG.segs.length - 1) {
      const src = Math.min(s1 - 1e-6, s0 + (t - acc));
      if (fn === 'teaser' && CFG.teaserHue) { bctx.setTransform(1, 0, 0, 1, 0, 0); sceneTeaser(bctx, src); g.filter = `hue-rotate(${(src * 520) % 360}deg) saturate(1.5)`; g.drawImage(buf, 0, 0); g.filter = 'none'; }
      else SCN[fn](g, src);
      return;
    }
    acc += d;
  }
}
const lay = mk(), lctx = lay.getContext('2d');
let NOISE = null; const nz = mk(), nzc = nz.getContext('2d');
function makeNoise() {   // 每像素 RGB 各加 0～3 階的隨機值，打散 8-bit 漸層的色階
  NOISE = mk(W + 256, H + 256); const x = NOISE.getContext('2d'); const id = x.createImageData(NOISE.width, NOISE.height), d = id.data;
  let s = 0x9e3779b9; const rnd = () => { s |= 0; s = (s + 0x6D2B79F5) | 0; let z = Math.imul(s ^ (s >>> 15), 1 | s); z = (z + Math.imul(z ^ (z >>> 7), 61 | z)) ^ z; return ((z ^ (z >>> 14)) >>> 0) / 4294967296; };   // mulberry32：沒有 LCG 那種網格紋
  for (let i = 0; i < d.length; i += 4) { const A = window.__amp || 6; d[i] = rnd() * A | 0; d[i + 1] = rnd() * A | 0; d[i + 2] = rnd() * A | 0; d[i + 3] = 255; }
  x.putImageData(id, 0, 0);
}
function dither(t) {
  if (!NOISE) makeNoise(); const f = Math.floor(t * 60), ox = (f * 97) % 256, oy = (f * 61) % 256;
  nzc.globalCompositeOperation = 'source-over'; nzc.clearRect(0, 0, W, H); nzc.drawImage(NOISE, -ox, -oy);
  nzc.globalCompositeOperation = 'destination-in'; nzc.drawImage(cv, 0, 0);
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'lighter'; g.drawImage(nz, 0, 0); g.globalCompositeOperation = 'source-over';
}
function drawBackdrop(ctx) {   // 模擬直播畫面（只給示範影片用）
  const gr = ctx.createLinearGradient(0, 0, W, H); gr.addColorStop(0, '#1d2a44'); gr.addColorStop(1, '#3a2148');
  ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 18; i++) { ctx.fillStyle = `hsla(${200 + R(i, 1) * 120},70%,70%,0.07)`; ctx.beginPath(); ctx.arc(R(i, 2) * W, R(i, 3) * H, 60 + R(i, 4) * 200, 0, 7); ctx.fill(); }
  ctx.fillStyle = 'rgba(255,255,255,0.05)'; ctx.fillRect(1440, 80, 400, 640);
  ctx.font = "900 30px 'Noto Sans TC'"; ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.textAlign = 'center'; ctx.fillText('（直播畫面示意）', CX, CY);
  ctx.textAlign = 'start';
}
window.draw = function (t) {
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.filter = 'none';
  g.clearRect(0, 0, W, H);
  if (CFG.kind === 'card') sceneCard(g, t);
  else if (CFG.kind === 'panel') scenePanel(g, t);
  else if (CFG.kind === 'full') drawFull(t);
  else HI[CFG.kind](g, t);
  if (P.bg === '1') { lctx.clearRect(0, 0, W, H); lctx.drawImage(cv, 0, 0); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; drawBackdrop(g); g.drawImage(lay, 0, 0); }
  if (P.dither !== '0') dither(t);
};
// Keep per-template art scoped to draw(). Global character updates can still arrive between frames.
window.prepareAlertPortrait = function (img, mascot) {
  const state = () => [GIRL, GIRL_SIL, GIRL_BW, GIRL_INV, GIRL_CY, GIRL_GD, xg10_defGirl, MASCOT, MASCOT_SIL, MASCOT_FLIP];
  const use = v => { [GIRL, GIRL_SIL, GIRL_BW, GIRL_INV, GIRL_CY, GIRL_GD, xg10_defGirl, MASCOT, MASCOT_SIL, MASCOT_FLIP] = v; };
  const original = state();
  let custom;
  try {
    if (img) window.setGirl(img);
    if (mascot) window.setMascot(mascot);
    custom = state();
  } finally { use(original); }
  return t => {
    const current = state();
    try { use(custom); window.draw(t); custom[9] = MASCOT_FLIP; } finally { use(current); }
  };
};
window.setGirl = function (gi) {
  GIRL = trimmed(gi); GIRL_SIL = GIRL;
  GIRL_BW = variant(GIRL, (L) => (L > 0.52 ? 255 : 0));
  GIRL_INV = variant(GIRL, (L) => (L > 0.52 ? 0 : 255));
  GIRL_CY = tinted(GIRL_BW, '#3fe0ff'); GIRL_GD = tinted(GIRL_BW, '#ffb43a');
};
window.setMascot = function (ma) { if (ma) { MASCOT = trimmed(ma); MASCOT_SIL = MASCOT; } else { MASCOT = MASCOT_SIL = null; } };
window.ready = (async () => {
  const all = Object.values(TIERS).map((x) => x.title).join('') + '×0123456789 CHANCE PREMIUM 神降臨★';
  await document.fonts.load("200px 'Dela Gothic One'", all);
  await document.fonts.load("900 46px 'Noto Sans TC'", all + P.name + '送出了份訂閱直播畫面示意（）謝謝的！TO：');
  try { await document.fonts.load("700 76px 'LXGW WenKai TC'", all + P.name + '送出了份訂閱謝謝你的'); } catch (e) {}
  const gi = await load(P.girl || window.DEFAULT_GIRL || '../assets/girl.png'); if (gi) setGirl(gi);
  const ma = await load(P.mascot || window.DEFAULT_MASCOT || '../assets/mascot.png'); setMascot(ma);
  if (window.loadVarAssets) await window.loadVarAssets();
  try { await document.fonts.load("400 44px 'LXGW WenKai TC'", P.name + '送出了份訂閱'); } catch (e) {}
  setTier(P.tier); draw(0); return true;
})();
// ======================= 斗內演出：預熱 =======================
// 光點貼圖、螢光棒、LED 點陣、標題立體字這些快取都是「第一次畫到才建」，實測第一場斗內演出開頭和爆開那一下
// 會連續掉格（每 0.5 秒只畫出 3～10 格），第二場就順了。OBS 每次重開都是第一場，所以先偷畫幾格再清掉。
// 不能放在 window.ready 裡做：載入後馬上要演的時候（舞台沒預先載好、試播），這些繪圖工作會擠到第一場的開頭，
// 反而讓訂閱／贈訂演出開頭更卡。所以由 stage.js 在載好約一秒後、而且沒有在演的時候才呼叫。
// 演出變多以後一次畫完要將近一秒（會卡住主執行緒），所以一支一支來、中間讓出時間；
// busy() 回傳 true（開始演了）就馬上停，不再碰畫布和目前的演出設定。
window.warmDonation = function (busy) {
  const keep = [CFG.id, CFG.v], list = [], isBusy = () => typeof busy === 'function' && busy();
  for (const id of Object.keys(DON_TIERS)) for (let v = 0; v < VARS[id].length; v++) if (VARS[id][v] && !DON_HELD_THEMES.includes(v)) list.push([id, v]);   // hidden themes are never played, so skip them
  const clean = () => { g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.filter = 'none'; g.clearRect(0, 0, W, H); };
  let i = 0;
  const step = () => {
    if (isBusy()) return;
    const keepTitle = P.titleOverride;   // warm each theme with its custom title (cached title art is per text), then put it back
    try { const [id, v] = list[i]; P.titleOverride = themeTitleFor(v); setTier(id, v); for (const f of [0.04, 0.12, 0.25, 0.4, 0.5, 0.56, 0.62, 0.7, 0.85]) draw(DUR * f); } catch (e) { /* 預熱失敗不影響演出，只是第一場可能卡一下 */ } finally { P.titleOverride = keepTitle; }
    i += 1;
    if (i < list.length) { clean(); setTimeout(step, 30); return; }
    try { setTier(keep[0] || 'sub', keep[1]); } catch (e) {}
    clean();
  };
  if (list.length) step();
};
