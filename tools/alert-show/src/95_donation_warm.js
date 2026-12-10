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
