/**
 * 演出舞台的播放控制（訂閱／贈訂／揪團的全畫面與小卡演出）。
 *
 * 這一頁只負責「收到指令就演一次」：
 * - 外層頁面（OBS 的 /display 或面板的預覽框）用 postMessage 送 play／stop，只收同源、且只收直接外層。
 * - 演出本身是 engine.js 的 draw(t)；這裡管時間、音效、結束後清空畫布。
 * - 整頁透明，演完一定清空，不會在直播畫面上留下殘影（鐵則 11）。
 */
(function () {
  'use strict';

  var canvas = document.getElementById('c');
  var LANGS = ['zh-TW', 'en', 'ja', 'ko', 'zh-CN'];
  var raf = 0;
  var audio = null;
  var current = null; // { id, token }
  var token = 0;

  function post(type, extra) {
    if (window.parent === window) return;
    var message = { source: 'alert-show-stage', type: type };
    if (extra) Object.keys(extra).forEach(function (key) { message[key] = extra[key]; });
    try { window.parent.postMessage(message, location.origin); } catch (_) { /* 外層不見了就算了 */ }
  }

  function clearCanvas() {
    var ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.filter = 'none';
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }

  function stop(reason) {
    token += 1;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (audio) { try { audio.pause(); } catch (_) { /* 已經停了 */ } audio = null; }
    clearCanvas();
    if (current) { post('ended', { id: current.id, reason: reason || 'stopped' }); current = null; }
  }

  function clampInt(value, min, max, fallback) {
    var n = Math.round(Number(value));
    if (!isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  }

  function waitFonts(name) {
    // 名字可能是任何語言：給字型分片一點時間，但不讓演出卡住。
    var jobs = [];
    try {
      jobs.push(document.fonts.load("900 46px 'Noto Sans TC'", name));
      jobs.push(document.fonts.load("900 46px 'Noto Sans JP'", name));
      jobs.push(document.fonts.load("900 46px 'Noto Sans KR'", name));
      jobs.push(document.fonts.load("900 46px 'Noto Sans SC'", name));
    } catch (_) { /* 沒有 Font Loading API 就直接演 */ }
    var all = Promise.all(jobs).catch(function () {});
    var timeout = new Promise(function (resolve) { setTimeout(resolve, 450); });
    return Promise.race([all, timeout]);
  }

  function play(message) {
    var tier = String(message.tier || '');
    var list = window.VARS && window.VARS[tier];
    if (!Array.isArray(list) || !list.length) { post('error', { id: message.id, error: 'unknown-tier' }); return; }
    var variant = clampInt(message.variant, 0, list.length - 1, 0);
    if (!list[variant]) variant = 0;
    var donation = !!(window.DON_TIERS && window.DON_TIERS[tier]);
    var count = tier === 'sub' ? 0 : clampInt(message.n, 1, 9999999, 1);
    var lang = LANGS.indexOf(message.lang) >= 0 ? message.lang : 'zh-TW';
    var name = String(message.name == null ? '' : message.name).slice(0, 60);
    // 斗內：金額字串由伺服器排好；留言只會用 canvas 畫字（不當 HTML），長度與控制字元引擎會再清一次
    var don = donation ? {
      name: name,
      anonymous: message.anonymous === true,
      amountText: String(message.amountText == null ? '' : message.amountText).slice(0, 24),
      message: String(message.message == null ? '' : message.message).slice(0, 400),
      holdSec: typeof message.holdSec === 'number' ? message.holdSec : 0,
    } : null;
    var volume = Math.max(0, Math.min(1, Number(message.volume)));
    if (!isFinite(volume)) volume = 0.7;

    stop('replaced');
    var mine = ++token;
    current = { id: String(message.id || '') };

    // 換角色圖是非同步的：等最近一次換圖完成再開演，不會演到一半才換臉。
    window.ready.then(function () { return characterJob; }).then(function () { return waitFonts(name + (don ? don.message + don.amountText : '')); }).then(function () {
      if (mine !== token) return;
      P.n = donation ? 1 : count;
      P.bg = "0";
      window.setTier(tier, variant);
      window.setLang(lang);
      if (don) window.setDonation(don); else window.setName(name);
      var duration = Number(window.DUR) || 4;

      if (volume > 0 && !message.muted) {
        audio = new Audio('sfx/' + tier + '_' + variant + '.ogg');
        audio.volume = volume;
        var started = audio.play();
        if (started && typeof started.catch === 'function') started.catch(function () { /* 瀏覽器擋自動播放時只少了聲音 */ });
      }

      var t0 = performance.now();
      var frames = 0;
      var slow = 0;
      var worst = 0;
      var lastNow = t0;
      post('started', { id: current.id, tier: tier, variant: variant, duration: duration });
      var loop = function (now) {
        if (mine !== token) return;
        var t = (now - t0) / 1000;
        var gap = now - lastNow;
        lastNow = now;
        if (frames > 0) { if (gap > 34) slow += 1; if (gap > worst) worst = gap; }
        frames += 1;
        if (t >= duration) {
          raf = 0;
          clearCanvas();
          var done = current;
          current = null;
          audio = null;
          window.__alertStagePerf = { tier: tier, variant: variant, frames: frames, slowFrames: slow, worstGapMs: Math.round(worst), fps: Math.round(frames / duration) };
          post('ended', { id: done ? done.id : '', reason: 'finished', perf: window.__alertStagePerf });
          return;
        }
        window.draw(t);
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
    }).catch(function (err) {
      if (mine !== token) return;
      clearCanvas();
      post('error', { id: current ? current.id : '', error: String((err && err.message) || err) });
      current = null;
    });
  }

  function applyFace(face) {
    if (!face || typeof face !== 'object' || !window.FACE) return;
    var x = Number(face.x), y = Number(face.y), s = Number(face.s);
    if (isFinite(x)) window.FACE.x = Math.max(0, Math.min(1, x));
    if (isFinite(y)) window.FACE.y = Math.max(0, Math.min(1, y));
    if (isFinite(s)) window.FACE.s = Math.max(0.05, Math.min(0.35, s));
  }

  // ─── 角色圖（內建或使用者上傳）───
  var DEFAULT_GIRL = 'assets/girl.webp';
  var DEFAULT_MASCOT = 'assets/mascot.webp';
  var characterKey = 'default|default|0';
  var characterJob = Promise.resolve();

  function loadImage(src) {
    return new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { resolve(null); };
      img.src = src;
    });
  }

  function customUrl(kind, rev) { return '/alert-show/custom/' + kind + '?rev=' + rev; }

  /** 照設定換角色圖。自訂圖讀不到（被刪掉、還沒上傳）就退回內建，不讓畫面少一個人。 */
  function applyCharacter(character) {
    if (!character || typeof character !== 'object') return characterJob;
    applyFace(character.face);
    var girl = character.girl === 'custom' ? 'custom' : 'default';
    var mascot = character.mascot === 'custom' || character.mascot === 'none' ? character.mascot : 'default';
    var rev = Math.max(0, Math.floor(Number(character.rev) || 0));
    var key = girl + '|' + mascot + '|' + rev;
    if (key === characterKey) return characterJob;
    characterKey = key;
    characterJob = window.ready.then(function () {
      var girlJob = loadImage(girl === 'custom' ? customUrl('girl', rev) : DEFAULT_GIRL).then(function (img) {
        return img || (girl === 'custom' ? loadImage(DEFAULT_GIRL) : null);
      });
      var mascotJob = mascot === 'none' ? Promise.resolve(null) : loadImage(mascot === 'custom' ? customUrl('mascot', rev) : DEFAULT_MASCOT).then(function (img) {
        return img || (mascot === 'custom' ? loadImage(DEFAULT_MASCOT) : null);
      });
      return Promise.all([girlJob, mascotJob]);
    }).then(function (images) {
      if (key !== characterKey) return; // 載入期間又換了一次：以最新的為準
      if (images[0]) window.setGirl(images[0]);
      window.setMascot(images[1]);
      post('character', { key: key });
    }).catch(function () { /* 換圖失敗就維持原本的角色 */ });
    return characterJob;
  }

  window.addEventListener('message', function (event) {
    if (event.origin !== location.origin || event.source !== window.parent) return;
    var message = event.data;
    if (!message || typeof message !== 'object' || message.target !== 'alert-show-stage') return;
    if (message.type === 'play') { applyFace(message.face); play(message); }
    else if (message.type === 'stop') stop('stopped');
    else if (message.type === 'face') applyFace(message.face);
    else if (message.type === 'character') applyCharacter(message.character);
  });

  // 給效能量測與自動化測試用（同源頁面才碰得到）。
  window.__alertStage = { play: play, stop: stop, applyCharacter: applyCharacter };

  // 引擎自己把畫面畫成「背景透明」之前，先確保畫布是空的。
  P.bg = "0";
  window.ready.then(function () {
    clearCanvas();
    post('ready', {});
    // 斗內演出的快取先建好（載好一秒後、而且沒有在演才做；馬上要演的時候不搶第一場的時間）
    setTimeout(function () { if (!current && typeof window.warmDonation === 'function') window.warmDonation(function () { return !!current; }); }, 1000);
    // 開發用：stage.html?autoplay=g50:1&n=50&name=xxx 直接演一次（沒有外層頁面時）。
    var query = new URLSearchParams(location.search);
    var auto = query.get('autoplay');
    if (auto && window.parent === window) {
      var parts = auto.split(':');
      play({ id: 'autoplay', tier: parts[0], variant: Number(parts[1]) || 0, n: Number(query.get('n')) || 1, name: query.get('name') || '', lang: query.get('lang') || 'zh-TW', muted: query.get('mute') === '1', volume: 0.7 });
    }
  }).catch(function (err) { post('error', { error: String((err && err.message) || err) }); });
})();
