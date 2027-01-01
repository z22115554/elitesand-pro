/**
 * 演出舞台的播放控制（訂閱／贈訂／揪團的全畫面與小卡演出）。
 *
 * 這一頁只負責「收到指令就演一次」：
 * - 外層頁面（OBS 的 /display 或面板的預覽框）用 postMessage 送 play／stop，只收同源、且只收直接外層。
 * - 演出本身是 engine.js 的 draw(t)；這裡管時間、音效、結束後清空畫布。
 * - 整頁透明，演完一定清空，不會在直播畫面上留下殘影（鐵則 11）。
 */
(function initStage() {
  'use strict';

  var runtime = window.AlertStageRuntime;
  if (runtime && runtime.boards) {
    post('ready', {});
    return;
  }
  if (runtime && !window.ready) {
    runtime.load().then(initStage, function () { post('error', { error:'ENGINE' }); });
    return;
  }
  var canvas = document.getElementById('c');
  var raf = 0;
  var audio = null;
  var current = null; // { id, token }
  var token = 0;
  var designPlayer = null;

  function clearDesign() {
    if (designPlayer) designPlayer.stop();
    designPlayer = null;
    window.alertConversion = null;
    window.alertQuantity = null;
    window.alertEvent = '';
  }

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

  // ─── 最後一幕延長的配樂（Web Audio）───
  // 主題有登記 holdAudio、而且這次有延長：主檔 0～cut → 輕柔循環版（_loop.ogg）播 holdSec 秒 → 主檔從 cut 播到結尾，
  // 兩個接點交叉淡化，所以收尾音效照樣對上退場動畫。其他情況照舊用 new Audio 播主檔。
  // 循環版載入失敗：只播主檔的兩段、延長期間安靜；主檔也載不到（或沒有 Web Audio）：退回 new Audio。
  var HOLD_XFADE = 0.5;
  var audioCtx = null;   // 只開一個，之後的演出重用
  var holdNodes = null;
  var bufferJobs = {};
  var decodedBuffers = {};

  function getAudioContext() {
    if (audioCtx) return audioCtx;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { audioCtx = new AC(); } catch (_) { audioCtx = null; }
    return audioCtx;
  }

  function loadBuffer(ctx, url) {
    if (!bufferJobs[url]) {
      bufferJobs[url] = fetch(url).then(function (res) {
        if (!res.ok) throw new Error('http ' + res.status);
        return res.arrayBuffer();
      }).then(function (data) {
        return new Promise(function (resolve, reject) {
          var job = ctx.decodeAudioData(data, resolve, reject);
          if (job && typeof job.then === 'function') job.then(resolve, reject);
        });
      }).then(function (buffer) {
        decodedBuffers[url] = buffer;
        return buffer;
      }).catch(function () { delete bufferJobs[url]; return null; });   // 下次再試；這次當作沒有
    }
    return bufferJobs[url];
  }

  /** 解碼好留在記憶體的配樂共幾個位元組（float32 PCM）。 */
  function holdAudioBytes() {
    return Object.keys(decodedBuffers).reduce(function (sum, url) {
      var b = decodedBuffers[url];
      return sum + (b ? b.length * b.numberOfChannels * 4 : 0);
    }, 0);
  }

  /**
   * 閒置時先把支援延長的主題的主檔與循環版抓下來、解碼好，第一次延長播放就不用等。
   * 一次只做一個檔；有演出（busy() 為真）就先讓出，等演完再繼續。失敗的檔不重試，演出時還會再載一次（照樣有 3 秒保護）。
   */
  function prefetchHoldAudio(busy) {
    var ctx = getAudioContext();
    if (!ctx || !window.VARS || !window.DON_TIERS) return 0;
    var urls = [];
    Object.keys(window.DON_TIERS).forEach(function (tier) {
      (window.VARS[tier] || []).forEach(function (entry, v) {
        if (entry && entry.hold && entry.holdAudio) urls.push('sfx/' + tier + '_' + v + '.ogg', 'sfx/' + tier + '_' + v + '_loop.ogg');
      });
    });
    var i = 0;
    function next() {
      if (i >= urls.length) return;
      if (busy()) { setTimeout(next, 1500); return; }
      loadBuffer(ctx, urls[i]).then(function () { i += 1; setTimeout(next, 50); });
    }
    next();
    return urls.length;
  }

  function withTimeout(job, ms) {
    return Promise.race([job, new Promise(function (resolve) { setTimeout(function () { resolve(null); }, ms); })]);
  }

  /** 這次要不要走三段配樂：主題有登記 holdAudio，而且引擎算出來的長度比原長度多 0.1 秒以上。 */
  function holdPlan(entry, duration) {
    var meta = entry && entry.hold && entry.holdAudio;
    if (!meta) return null;
    var hold = Number(duration) - Number(entry.dur);
    var cut = Number(meta.cut), beat = Number(meta.beat), loopAt = Number(meta.loopAt);
    if (!(hold >= 0.1) || !(cut > 0) || !(beat > 0) || !(loopAt >= 0)) return null;
    return { cut: cut, beat: beat, loopAt: loopAt, hold: hold };
  }

  function fadeCurve(up) {
    var curve = new Float32Array(32);
    for (var i = 0; i < 32; i++) { var k = i / 31; curve[i] = up ? Math.sin(k * Math.PI / 2) : Math.cos(k * Math.PI / 2); }
    return curve;
  }

  /** 排三段：主檔第一段、循環版（loop=true）、主檔第二段。回傳所有節點（停的時候全部停掉、斷開）。 */
  function scheduleHold(ctx, out, main, loop, o) {
    var x = Math.min(HOLD_XFADE, o.hold / 2), a = o.when + o.cut - x / 2, b = a + o.hold, nodes = [];
    function voice(buffer, level) {
      var source = ctx.createBufferSource(), gain = ctx.createGain();
      source.buffer = buffer; gain.gain.value = level;
      source.connect(gain); gain.connect(out); nodes.push(source, gain);
      return { source: source, gain: gain };
    }
    var first = voice(main, 1);
    first.source.start(o.when, 0);
    first.gain.gain.setValueCurveAtTime(fadeCurve(false), a, x);
    first.source.stop(a + x + 0.05);
    var nudge = 0;
    if (loop) {
      var mid = voice(loop, 0), len = loop.duration;
      mid.source.loop = true; mid.source.loopStart = 0; mid.source.loopEnd = len;
      mid.source.start(a, (((o.loopAt - x / 2) % len) + len) % len);   // 從主檔停的那一拍接下去
      mid.gain.gain.setValueCurveAtTime(fadeCurve(true), a, x);
      mid.gain.gain.setValueCurveAtTime(fadeCurve(false), b, x);
      mid.source.stop(b + x + 0.05);
      // 接回主檔時對齊循環版的拍子（最多挪半拍），交叉淡化時兩邊的拍點不會打架
      var phase = (((o.loopAt + o.hold) % o.beat) + o.beat) % o.beat;
      nudge = phase > o.beat / 2 ? phase - o.beat : phase;
    }
    var last = voice(main, 0);
    last.source.start(b, Math.max(0, o.cut + nudge - x / 2));
    last.gain.gain.setValueCurveAtTime(fadeCurve(true), b, x);
    return nodes;
  }

  function stopHoldAudio() {
    if (!holdNodes) return;
    holdNodes.forEach(function (node) {
      try { if (typeof node.stop === 'function') node.stop(); } catch (_) { /* 已經停了 */ }
      try { node.disconnect(); } catch (_) { /* 已經斷開 */ }
    });
    holdNodes = null;
  }

  /**
   * 演出的音效檔名（不含 .ogg）：引擎登記的演出可以帶 sfx（例如借用斗內主題的 'd2_8'），沒有就照舊用 <等級>_<第幾種>。
   * 只接受小寫英數與底線，避免組出奇怪的路徑。
   */
  function sfxBase(tier, variant) {
    var entry = window.VARS && window.VARS[tier] && window.VARS[tier][variant];
    var own = entry && typeof entry.sfx === 'string' && /^[a-z0-9_]+$/.test(entry.sfx) ? entry.sfx : '';
    return 'sfx/' + (own || tier + '_' + variant);
  }

  /** 開始播聲音：有延長就排三段，否則（或排不起來）照舊 new Audio。 */
  function startSound(tier, variant, volume, plan, buffers) {
    var ctx = plan && buffers ? getAudioContext() : null;
    if (plan && buffers && buffers[0] && ctx) {
      try {
        if (ctx.state === 'suspended' && typeof ctx.resume === 'function') ctx.resume().catch(function () {});
        var out = ctx.createGain();
        out.gain.value = volume;
        out.connect(ctx.destination);
        holdNodes = scheduleHold(ctx, out, buffers[0], buffers[1], { when: ctx.currentTime + 0.03, cut: plan.cut, beat: plan.beat, loopAt: plan.loopAt, hold: plan.hold });
        holdNodes.push(out);
        return 'hold';
      } catch (_) { stopHoldAudio(); }
    }
    audio = new Audio(sfxBase(tier, variant) + '.ogg');
    audio.volume = volume;
    var started = audio.play();
    if (started && typeof started.catch === 'function') started.catch(function () { /* 瀏覽器擋自動播放時只少了聲音 */ });
    return 'audio';
  }

  /** 交給引擎的自訂標題（引擎比舞台舊、沒有這個函式時就略過）。 */
  function setTitle(text) {
    if (typeof window.setTitleOverride === 'function') window.setTitleOverride(text || '');
  }

  function stop(reason) {
    token += 1;
    setTitle('');
    clearDesign();
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (audio) { try { audio.pause(); } catch (_) { /* 已經停了 */ } audio = null; }
    stopHoldAudio();
    clearCanvas();
    if (current) { post('ended', { id: current.id, reason: reason || 'stopped' }); current = null; }
  }

  function clampInt(value, min, max, fallback) {
    var n = Math.round(Number(value));
    if (!isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  }

  function waitFonts(name, lang) {
    // 名字可能是任何語言：給字型分片一點時間，但不讓演出卡住。
    var jobs = [];
    try {
      if (lang === 'es') {
        jobs.push(document.fonts.load("900 46px 'Alertas ES'", "¡Gracias! ÁÉÍÓÚÑ"));
        jobs.push(document.fonts.load("700 46px 'Notas ES'", name));
      }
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
    var lang = typeof window.showLocale === 'function' ? window.showLocale(message.lang) : 'zh-TW';
    var name = String(message.name == null ? '' : message.name).slice(0, 60);
    // 主題的自訂標題：伺服器只在該主題有填時才帶；每一場都重設（沒帶就清掉），引擎會再清一次長度與控制字元
    var titleOverride = String(message.titleOverride == null ? '' : message.titleOverride).slice(0, 64);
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
    current = { id:String(message.id || ''), persistent:message.persistent === true };
    var pendingState, acceptingUpdates = false;
    if (current.persistent) current.update = function (data) {
      if (!acceptingUpdates || !designPlayer) { pendingState = data; return; }
      designPlayer.update(data);
      var view = designPlayer.values;
      window.alertConversion = designPlayer.eventCopy;
      window.alertQuantity = designPlayer.quantity;
      P.n = window.alertQuantity ?? (donation ? 1 : (data.n || 0));
      P.msg = view.message;
      P.amountText = view.amount;
      setTitle(designPlayer.title || '');
      if (don) window.setDonation(Object.assign(don,{name:view.name,amountText:view.amount,message:view.message}));
      else window.setName(view.name);
      if (window.alertConversion) Object.assign(CFG,window.alertConversion);
    };

    // 換角色圖是非同步的：等最近一次換圖完成再開演，不會演到一半才換臉。
    window.ready.then(function () { return characterJob; }).then(function () { return waitFonts(name + (don ? don.message + don.amountText : '') + titleOverride, lang); }).then(function () {
      if (mine !== token) return;
      window.alertEvent = message.eventType || '';
      if (message.design && window.AlertDesignPlayer) {
        designPlayer = window.AlertDesignPlayer.create(Object.assign({}, message, { name: name, volume: volume }),
          canvas, sfxBase(tier, variant) + '.ogg');
        if (designPlayer.eventCopy) titleOverride = '';
        if (designPlayer.title) titleOverride = designPlayer.title;
        return designPlayer.prepare();
      }
    }).then(function () {
      if (mine !== token) return;
      // Trigger data follows the document's event, even if the artwork
      // started on a different tier. Reset the shared renderer between plays.
      var values = designPlayer && designPlayer.values;
      window.alertConversion = designPlayer && designPlayer.eventCopy;
      if (values) {
        name = values.name;
        if (don) Object.assign(don, { name: name, amountText: values.amount, message: values.message });
      }
      P.dName = '';
      P.dAnon = false;
      P.amountText = values ? values.amount : '';
      P.msg = values ? values.message : '';
      window.alertQuantity = designPlayer && designPlayer.quantity;
      P.n = window.alertQuantity ?? (donation ? 1 : count);
      P.bg = "0";
      setTitle(titleOverride);
      window.setTier(tier, variant);
      window.setLang(lang);
      if (don) window.setDonation(don); else window.setName(name);
      if (window.alertConversion) {
        Object.assign(CFG, window.alertConversion);
        if (P.titleOverride) CFG.title = P.titleOverride;
      }
      acceptingUpdates = true;
      if (pendingState && current.persistent) current.update(pendingState);
      pendingState = null;
      var nativeDuration = Number(window.DUR) || 4;
      var duration = designPlayer ? designPlayer.duration : nativeDuration;
      var sound = !designPlayer && volume > 0 && !message.muted;
      var plan = sound ? holdPlan(list[variant], duration) : null;
      var ctx = plan ? getAudioContext() : null;
      var base = sfxBase(tier, variant);
      // 延長的配樂要先把兩個檔解碼好才能排時間；最多等 3 秒，等不到就照舊播主檔
      var buffers = ctx ? withTimeout(Promise.all([loadBuffer(ctx, base + '.ogg'), loadBuffer(ctx, base + '_loop.ogg')]), 3000) : Promise.resolve(null);
      return buffers.then(function (decoded) {
        if (mine !== token) return;
        var lead = sound && startSound(tier, variant, volume, plan, decoded) === 'hold' ? 30 : 0;   // Web Audio 排在 30 ms 後開始，畫面跟著晚 30 ms

        var partial = designPlayer && !message.persistent && !Number.isFinite(message.frameAt);
        if (partial && Number.isFinite(message.previewEnd)) duration = Math.min(duration,Math.max(.01,message.previewEnd));
        var from = partial && Number.isFinite(message.previewStart) ? Math.min(duration-.01,Math.max(0,message.previewStart)) : 0;
        var t0 = performance.now() + lead;
        var frames = 0;
        var slow = 0;
        var worst = 0;
        var lastNow = t0;
        post('started', { id: current.id, tier: tier, variant: variant, duration: duration });
        if (designPlayer && Number.isFinite(message.frameAt)) {
          current.seek = function (time) {
            return designPlayer.frame(Math.max(0, Math.min(duration - 0.001, time)), nativeDuration);
          };
          var drawOnce = current.seek(message.frameAt);
          return Promise.resolve(drawOnce).then(function () {
            if (mine === token && designPlayer) post('frame', Object.assign({ id: current.id }, designPlayer.info()));
          });
        }
        var loop = function (now) {
          if (mine !== token) return;
          var t = from + Math.max(0, (now - t0) / 1000);
          var gap = now - lastNow;
          lastNow = now;
          if (frames > 0) { if (gap > 34) slow += 1; if (gap > worst) worst = gap; }
          frames += 1;
          if (message.persistent && designPlayer) t = window.AlertLive.timeAt(t,duration,designPlayer.playback);
          if (t >= duration) {
            raf = 0;
            clearDesign();
            clearCanvas();
            var done = current;
            current = null;
            // 畫面已謝幕、音效卻連中繼資料都還沒收到：取消這次待播，避免遲到的聲音闖入下一場。
            // 已起播的尾音保留，不調整 Web Audio 的三段排程。
            if (audio && audio.readyState === 0 && audio.currentTime === 0 && audio.played.length === 0) {
              try { audio.pause(); } catch (_) { /* 已經停了 */ }
            }
            audio = null;
            stopHoldAudio();
            setTitle('');   // 演完清掉自訂標題，不帶到下一場
            window.__alertStagePerf = { tier: tier, variant: variant, frames: frames, slowFrames: slow, worstGapMs: Math.round(worst), fps: Math.round(frames / (duration-from)) };
            post('ended', { id: done ? done.id : '', reason: 'finished', perf: window.__alertStagePerf });
            return;
          }
          if (designPlayer) {
            try { designPlayer.frame(t, nativeDuration); }
            catch (_) { post('error', { id: current.id, error: 'DESIGN' }); stop('error'); return; }
          } else window.draw(t);
          raf = requestAnimationFrame(loop);
        };
        raf = requestAnimationFrame(loop);
      });
    }).catch(function (err) {
      if (mine !== token) return;
      clearDesign();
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
    else if (message.type === 'update' && current && current.persistent && message.id === current.id && message.payload) current.update(message.payload);
    else if (message.type === 'seek' && designPlayer && current && current.seek && message.id === current.id && Number.isFinite(message.frameAt)) {
      try {
        current.seek(message.frameAt);
        post('frame', Object.assign({ id: current.id }, designPlayer.info()));
      } catch (_) { post('error', { id: current.id, error: 'DESIGN' }); }
    }
    else if (message.type === 'layout' && designPlayer && current && message.id === current.id) {
      if(Array.isArray(message.items))designPlayer.repositionMany(message.items,message.frameAt);
      else designPlayer.reposition(message.key, message.box, message.frameAt, message.ref);
      if (message.reportFrame && current.seek) post('frame', Object.assign({ id: current.id }, designPlayer.info()));
    }
    else if (message.type === 'stop') stop('stopped');
    else if (message.type === 'face') applyFace(message.face);
    else if (message.type === 'character') applyCharacter(message.character);
    else if (message.type === 'titles' && typeof window.setThemeTitles === 'function') window.setThemeTitles(message.titles);   // 預熱用：每個主題的自訂標題
  });

  // 給效能量測與自動化測試用（同源頁面才碰得到）。
  window.__alertStage = { play: play, stop: stop, applyCharacter: applyCharacter, holdPlan: holdPlan, scheduleHold: scheduleHold, startSound: startSound, prefetchHoldAudio: prefetchHoldAudio, holdAudioBytes: holdAudioBytes, sfxBase: sfxBase, setTitle: setTitle };

  // 引擎自己把畫面畫成「背景透明」之前，先確保畫布是空的。
  P.bg = "0";
  window.ready.then(function () {
    clearCanvas();
    post('ready', {});
    // 斗內演出的快取先建好（載好一秒後、而且沒有在演才做；馬上要演的時候不搶第一場的時間）
    if (!new URLSearchParams(location.search).has('boards')) setTimeout(function () { if (!current && typeof window.warmDonation === 'function') window.warmDonation(function () { return !!current; }); }, 1000);
    var query = new URLSearchParams(location.search);
    // 有聲輸出才趁閒置預解碼延長用配樂；純預覽／Spout 不建這份音訊快取。
    if (query.get('mute') !== '1') {
      setTimeout(function () { prefetchHoldAudio(function () { return !!current; }); }, 1500);
    }
    // 開發用：stage.html?autoplay=g50:1&n=50&name=xxx 直接演一次（沒有外層頁面時）。
    var auto = query.get('autoplay');
    if (auto && window.parent === window) {
      var parts = auto.split(':');
      play({ id: 'autoplay', tier: parts[0], variant: Number(parts[1]) || 0, n: Number(query.get('n')) || 1, name: query.get('name') || '', lang: query.get('lang') || 'zh-TW', muted: query.get('mute') === '1', volume: 0.7 });
    }
  }).catch(function (err) { post('error', { error: String((err && err.message) || err) }); });
})();
