(function initStage() {
  "use strict";
  var runtime = window.AlertStageRuntime;
  if (runtime && runtime.boards) {
    post("ready", {});
    return;
  }
  if (runtime && !window.ready) {
    runtime.load().then(initStage, function() {
      post("error", { error: "ENGINE" });
    });
    return;
  }
  var canvas = document.getElementById("c");
  var raf = 0;
  var audio = null;
  var current = null;
  var token = 0;
  var designPlayer = null;
  function clearDesign() {
    if (designPlayer) designPlayer.stop();
    designPlayer = null;
    window.alertConversion = null;
    window.alertQuantity = null;
    window.alertEvent = "";
  }
  function post(type, extra) {
    if (window.parent === window) return;
    var message = { source: "alert-show-stage", type };
    if (extra) Object.keys(extra).forEach(function(key) {
      message[key] = extra[key];
    });
    try {
      window.parent.postMessage(message, location.origin);
    } catch (_) {
    }
  }
  function clearCanvas() {
    var ctx = canvas.getContext("2d");
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.filter = "none";
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
  var HOLD_XFADE = 0.5;
  var audioCtx = null;
  var holdNodes = null;
  var bufferJobs = {};
  var decodedBuffers = {};
  function getAudioContext() {
    if (audioCtx) return audioCtx;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      audioCtx = new AC();
    } catch (_) {
      audioCtx = null;
    }
    return audioCtx;
  }
  function loadBuffer(ctx, url) {
    if (!bufferJobs[url]) {
      bufferJobs[url] = fetch(url).then(function(res) {
        if (!res.ok) throw new Error("http " + res.status);
        return res.arrayBuffer();
      }).then(function(data) {
        return new Promise(function(resolve, reject) {
          var job = ctx.decodeAudioData(data, resolve, reject);
          if (job && typeof job.then === "function") job.then(resolve, reject);
        });
      }).then(function(buffer) {
        decodedBuffers[url] = buffer;
        return buffer;
      }).catch(function() {
        delete bufferJobs[url];
        return null;
      });
    }
    return bufferJobs[url];
  }
  function holdAudioBytes() {
    return Object.keys(decodedBuffers).reduce(function(sum, url) {
      var b = decodedBuffers[url];
      return sum + (b ? b.length * b.numberOfChannels * 4 : 0);
    }, 0);
  }
  function prefetchHoldAudio(busy) {
    var ctx = getAudioContext();
    if (!ctx || !window.VARS || !window.DON_TIERS) return 0;
    var urls = [];
    Object.keys(window.DON_TIERS).forEach(function(tier) {
      (window.VARS[tier] || []).forEach(function(entry, v) {
        if (entry && entry.hold && entry.holdAudio) urls.push("sfx/" + tier + "_" + v + ".ogg", "sfx/" + tier + "_" + v + "_loop.ogg");
      });
    });
    var i = 0;
    function next() {
      if (i >= urls.length) return;
      if (busy()) {
        setTimeout(next, 1500);
        return;
      }
      loadBuffer(ctx, urls[i]).then(function() {
        i += 1;
        setTimeout(next, 50);
      });
    }
    next();
    return urls.length;
  }
  function withTimeout(job, ms) {
    return Promise.race([job, new Promise(function(resolve) {
      setTimeout(function() {
        resolve(null);
      }, ms);
    })]);
  }
  function holdPlan(entry, duration) {
    var meta = entry && entry.hold && entry.holdAudio;
    if (!meta) return null;
    var hold = Number(duration) - Number(entry.dur);
    var cut = Number(meta.cut), beat = Number(meta.beat), loopAt = Number(meta.loopAt);
    if (!(hold >= 0.1) || !(cut > 0) || !(beat > 0) || !(loopAt >= 0)) return null;
    return { cut, beat, loopAt, hold };
  }
  function fadeCurve(up) {
    var curve = new Float32Array(32);
    for (var i = 0; i < 32; i++) {
      var k = i / 31;
      curve[i] = up ? Math.sin(k * Math.PI / 2) : Math.cos(k * Math.PI / 2);
    }
    return curve;
  }
  function scheduleHold(ctx, out, main, loop, o) {
    var x = Math.min(HOLD_XFADE, o.hold / 2), a = o.when + o.cut - x / 2, b = a + o.hold, nodes = [];
    function voice(buffer, level) {
      var source = ctx.createBufferSource(), gain = ctx.createGain();
      source.buffer = buffer;
      gain.gain.value = level;
      source.connect(gain);
      gain.connect(out);
      nodes.push(source, gain);
      return { source, gain };
    }
    var first = voice(main, 1);
    first.source.start(o.when, 0);
    first.gain.gain.setValueCurveAtTime(fadeCurve(false), a, x);
    first.source.stop(a + x + 0.05);
    var nudge = 0;
    if (loop) {
      var mid = voice(loop, 0), len = loop.duration;
      mid.source.loop = true;
      mid.source.loopStart = 0;
      mid.source.loopEnd = len;
      mid.source.start(a, ((o.loopAt - x / 2) % len + len) % len);
      mid.gain.gain.setValueCurveAtTime(fadeCurve(true), a, x);
      mid.gain.gain.setValueCurveAtTime(fadeCurve(false), b, x);
      mid.source.stop(b + x + 0.05);
      var phase = ((o.loopAt + o.hold) % o.beat + o.beat) % o.beat;
      nudge = phase > o.beat / 2 ? phase - o.beat : phase;
    }
    var last = voice(main, 0);
    last.source.start(b, Math.max(0, o.cut + nudge - x / 2));
    last.gain.gain.setValueCurveAtTime(fadeCurve(true), b, x);
    return nodes;
  }
  function stopHoldAudio() {
    if (!holdNodes) return;
    holdNodes.forEach(function(node) {
      try {
        if (typeof node.stop === "function") node.stop();
      } catch (_) {
      }
      try {
        node.disconnect();
      } catch (_) {
      }
    });
    holdNodes = null;
  }
  function sfxBase(tier, variant) {
    var entry = window.VARS && window.VARS[tier] && window.VARS[tier][variant];
    var own = entry && typeof entry.sfx === "string" && /^[a-z0-9_]+$/.test(entry.sfx) ? entry.sfx : "";
    return "sfx/" + (own || tier + "_" + variant);
  }
  function startSound(tier, variant, volume, plan, buffers) {
    var ctx = plan && buffers ? getAudioContext() : null;
    if (plan && buffers && buffers[0] && ctx) {
      try {
        if (ctx.state === "suspended" && typeof ctx.resume === "function") ctx.resume().catch(function() {
        });
        var out = ctx.createGain();
        out.gain.value = volume;
        out.connect(ctx.destination);
        holdNodes = scheduleHold(ctx, out, buffers[0], buffers[1], { when: ctx.currentTime + 0.03, cut: plan.cut, beat: plan.beat, loopAt: plan.loopAt, hold: plan.hold });
        holdNodes.push(out);
        return "hold";
      } catch (_) {
        stopHoldAudio();
      }
    }
    audio = new Audio(sfxBase(tier, variant) + ".ogg");
    audio.volume = volume;
    var started = audio.play();
    if (started && typeof started.catch === "function") started.catch(function() {
    });
    return "audio";
  }
  function setTitle(text) {
    if (typeof window.setTitleOverride === "function") window.setTitleOverride(text || "");
  }
  function stop(reason) {
    token += 1;
    setTitle("");
    clearDesign();
    if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
    if (audio) {
      try {
        audio.pause();
      } catch (_) {
      }
      audio = null;
    }
    stopHoldAudio();
    clearCanvas();
    if (current) {
      post("ended", { id: current.id, reason: reason || "stopped" });
      current = null;
    }
  }
  function clampInt(value, min, max, fallback) {
    var n = Math.round(Number(value));
    if (!isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  }
  function waitFonts(name, lang) {
    var jobs = [];
    try {
      if (lang === "es") {
        jobs.push(document.fonts.load("900 46px 'Alertas ES'", "¡Gracias! ÁÉÍÓÚÑ"));
        jobs.push(document.fonts.load("700 46px 'Notas ES'", name));
      }
      jobs.push(document.fonts.load("900 46px 'Noto Sans TC'", name));
      jobs.push(document.fonts.load("900 46px 'Noto Sans JP'", name));
      jobs.push(document.fonts.load("900 46px 'Noto Sans KR'", name));
      jobs.push(document.fonts.load("900 46px 'Noto Sans SC'", name));
    } catch (_) {
    }
    var all = Promise.all(jobs).catch(function() {
    });
    var timeout = new Promise(function(resolve) {
      setTimeout(resolve, 450);
    });
    return Promise.race([all, timeout]);
  }
  function play(message) {
    var tier = String(message.tier || "");
    var list = window.VARS && window.VARS[tier];
    if (!Array.isArray(list) || !list.length) {
      post("error", { id: message.id, error: "unknown-tier" });
      return;
    }
    var variant = clampInt(message.variant, 0, list.length - 1, 0);
    if (!list[variant]) variant = 0;
    var donation = !!(window.DON_TIERS && window.DON_TIERS[tier]);
    var count = tier === "sub" ? 0 : clampInt(message.n, 1, 9999999, 1);
    var lang = typeof window.showLocale === "function" ? window.showLocale(message.lang) : "zh-TW";
    var name = String(message.name == null ? "" : message.name).slice(0, 60);
    var titleOverride = String(message.titleOverride == null ? "" : message.titleOverride).slice(0, 64);
    var don = donation ? {
      name,
      anonymous: message.anonymous === true,
      amountText: String(message.amountText == null ? "" : message.amountText).slice(0, 24),
      message: String(message.message == null ? "" : message.message).slice(0, 400),
      holdSec: typeof message.holdSec === "number" ? message.holdSec : 0
    } : null;
    var volume = Math.max(0, Math.min(1, Number(message.volume)));
    if (!isFinite(volume)) volume = 0.7;
    stop("replaced");
    var mine = ++token;
    current = { id: String(message.id || ""), persistent: message.persistent === true };
    var pendingState, acceptingUpdates = false;
    if (current.persistent) current.update = function(data) {
      if (!acceptingUpdates || !designPlayer) {
        pendingState = data;
        return;
      }
      designPlayer.update(data);
      var view = designPlayer.values;
      window.alertConversion = designPlayer.eventCopy;
      window.alertQuantity = designPlayer.quantity;
      P.n = window.alertQuantity ?? (donation ? 1 : data.n || 0);
      P.msg = view.message;
      P.amountText = view.amount;
      setTitle(designPlayer.title || "");
      if (don) window.setDonation(Object.assign(don, { name: view.name, amountText: view.amount, message: view.message }));
      else window.setName(view.name);
      if (window.alertConversion) Object.assign(CFG, window.alertConversion);
    };
    window.ready.then(function() {
      return characterJob;
    }).then(function() {
      return waitFonts(name + (don ? don.message + don.amountText : "") + titleOverride, lang);
    }).then(function() {
      if (mine !== token) return;
      window.alertEvent = message.eventType || "";
      if (message.design && window.AlertDesignPlayer) {
        designPlayer = window.AlertDesignPlayer.create(
          Object.assign({}, message, { name, volume }),
          canvas,
          sfxBase(tier, variant) + ".ogg"
        );
        if (designPlayer.eventCopy) titleOverride = "";
        if (designPlayer.title) titleOverride = designPlayer.title;
        return designPlayer.prepare();
      }
    }).then(function() {
      if (mine !== token) return;
      var values = designPlayer && designPlayer.values;
      window.alertConversion = designPlayer && designPlayer.eventCopy;
      if (values) {
        name = values.name;
        if (don) Object.assign(don, { name, amountText: values.amount, message: values.message });
      }
      P.dName = "";
      P.dAnon = false;
      P.amountText = values ? values.amount : "";
      P.msg = values ? values.message : "";
      window.alertQuantity = designPlayer && designPlayer.quantity;
      P.n = window.alertQuantity ?? (donation ? 1 : count);
      P.bg = "0";
      setTitle(titleOverride);
      window.setTier(tier, variant);
      window.setLang(lang);
      if (don) window.setDonation(don);
      else window.setName(name);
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
      var buffers = ctx ? withTimeout(Promise.all([loadBuffer(ctx, base + ".ogg"), loadBuffer(ctx, base + "_loop.ogg")]), 3e3) : Promise.resolve(null);
      return buffers.then(function(decoded) {
        if (mine !== token) return;
        var lead = sound && startSound(tier, variant, volume, plan, decoded) === "hold" ? 30 : 0;
        var partial = designPlayer && !message.persistent && !Number.isFinite(message.frameAt);
        if (partial && Number.isFinite(message.previewEnd)) duration = Math.min(duration, Math.max(0.01, message.previewEnd));
        var from = partial && Number.isFinite(message.previewStart) ? Math.min(duration - 0.01, Math.max(0, message.previewStart)) : 0;
        var t0 = performance.now() + lead;
        var frames = 0;
        var slow = 0;
        var worst = 0;
        var lastNow = t0;
        post("started", { id: current.id, tier, variant, duration });
        if (designPlayer && Number.isFinite(message.frameAt)) {
          current.seek = function(time) {
            return designPlayer.frame(Math.max(0, Math.min(duration - 1e-3, time)), nativeDuration);
          };
          var drawOnce = current.seek(message.frameAt);
          return Promise.resolve(drawOnce).then(function() {
            if (mine === token && designPlayer) post("frame", Object.assign({ id: current.id }, designPlayer.info()));
          });
        }
        var loop = function(now) {
          if (mine !== token) return;
          var t = from + Math.max(0, (now - t0) / 1e3);
          var gap = now - lastNow;
          lastNow = now;
          if (frames > 0) {
            if (gap > 34) slow += 1;
            if (gap > worst) worst = gap;
          }
          frames += 1;
          if (message.persistent && designPlayer) t = window.AlertLive.timeAt(t, duration, designPlayer.playback);
          if (t >= duration) {
            raf = 0;
            clearDesign();
            clearCanvas();
            var done = current;
            current = null;
            if (audio && audio.readyState === 0 && audio.currentTime === 0 && audio.played.length === 0) {
              try {
                audio.pause();
              } catch (_) {
              }
            }
            audio = null;
            stopHoldAudio();
            setTitle("");
            window.__alertStagePerf = { tier, variant, frames, slowFrames: slow, worstGapMs: Math.round(worst), fps: Math.round(frames / (duration - from)) };
            post("ended", { id: done ? done.id : "", reason: "finished", perf: window.__alertStagePerf });
            return;
          }
          if (designPlayer) {
            try {
              designPlayer.frame(t, nativeDuration);
            } catch (_) {
              post("error", { id: current.id, error: "DESIGN" });
              stop("error");
              return;
            }
          } else window.draw(t);
          raf = requestAnimationFrame(loop);
        };
        raf = requestAnimationFrame(loop);
      });
    }).catch(function(err) {
      if (mine !== token) return;
      clearDesign();
      clearCanvas();
      post("error", { id: current ? current.id : "", error: String(err && err.message || err) });
      current = null;
    });
  }
  function applyFace(face) {
    if (!face || typeof face !== "object" || !window.FACE) return;
    var x = Number(face.x), y = Number(face.y), s = Number(face.s);
    if (isFinite(x)) window.FACE.x = Math.max(0, Math.min(1, x));
    if (isFinite(y)) window.FACE.y = Math.max(0, Math.min(1, y));
    if (isFinite(s)) window.FACE.s = Math.max(0.05, Math.min(0.35, s));
  }
  var DEFAULT_GIRL = "assets/girl.webp";
  var DEFAULT_MASCOT = "assets/mascot.webp";
  var characterKey = "default|default|0";
  var characterJob = Promise.resolve();
  function loadImage(src) {
    return new Promise(function(resolve) {
      var img = new Image();
      img.onload = function() {
        resolve(img);
      };
      img.onerror = function() {
        resolve(null);
      };
      img.src = window.AlertDemoArt?.[src] || src;
    });
  }
  function customUrl(kind) {
    return kind === "girl" ? DEFAULT_GIRL : DEFAULT_MASCOT;
  }
  function applyCharacter(character) {
    if (!character || typeof character !== "object") return characterJob;
    applyFace(character.face);
    var girl = character.girl === "custom" ? "custom" : "default";
    var mascot = character.mascot === "custom" || character.mascot === "none" ? character.mascot : "default";
    var rev = Math.max(0, Math.floor(Number(character.rev) || 0));
    var key = girl + "|" + mascot + "|" + rev;
    if (key === characterKey) return characterJob;
    characterKey = key;
    characterJob = window.ready.then(function() {
      var girlJob = loadImage(girl === "custom" ? customUrl("girl", rev) : DEFAULT_GIRL).then(function(img) {
        return img || (girl === "custom" ? loadImage(DEFAULT_GIRL) : null);
      });
      var mascotJob = mascot === "none" ? Promise.resolve(null) : loadImage(mascot === "custom" ? customUrl("mascot", rev) : DEFAULT_MASCOT).then(function(img) {
        return img || (mascot === "custom" ? loadImage(DEFAULT_MASCOT) : null);
      });
      return Promise.all([girlJob, mascotJob]);
    }).then(function(images) {
      if (key !== characterKey) return;
      if (images[0]) window.setGirl(images[0]);
      window.setMascot(images[1]);
      post("character", { key });
    }).catch(function() {
    });
    return characterJob;
  }
  window.addEventListener("message", function(event) {
    if (event.origin !== location.origin || event.source !== window.parent) return;
    var message = event.data;
    if (!message || typeof message !== "object" || message.target !== "alert-show-stage") return;
    if (message.type === "play") {
      applyFace(message.face);
      play(message);
    } else if (message.type === "update" && current && current.persistent && message.id === current.id && message.payload) current.update(message.payload);
    else if (message.type === "seek" && designPlayer && current && current.seek && message.id === current.id && Number.isFinite(message.frameAt)) {
      try {
        current.seek(message.frameAt);
        post("frame", Object.assign({ id: current.id }, designPlayer.info()));
      } catch (_) {
        post("error", { id: current.id, error: "DESIGN" });
      }
    } else if (message.type === "layout" && designPlayer && current && message.id === current.id) {
      if (Array.isArray(message.items)) designPlayer.repositionMany(message.items, message.frameAt);
      else designPlayer.reposition(message.key, message.box, message.frameAt, message.ref);
      if (message.reportFrame && current.seek) post("frame", Object.assign({ id: current.id }, designPlayer.info()));
    } else if (message.type === "stop") stop("stopped");
    else if (message.type === "face") applyFace(message.face);
    else if (message.type === "character") applyCharacter(message.character);
    else if (message.type === "titles" && typeof window.setThemeTitles === "function") window.setThemeTitles(message.titles);
  });
  window.__alertStage = { play, stop, applyCharacter, holdPlan, scheduleHold, startSound, prefetchHoldAudio, holdAudioBytes, sfxBase, setTitle };
  P.bg = "0";
  window.ready.then(function() {
    clearCanvas();
    post("ready", {});
    if (!new URLSearchParams(location.search).has("boards")) setTimeout(function() {
      if (!current && typeof window.warmDonation === "function") window.warmDonation(function() {
        return !!current;
      });
    }, 1e3);
    var query = new URLSearchParams(location.search);
    if (query.get("mute") !== "1") {
      setTimeout(function() {
        prefetchHoldAudio(function() {
          return !!current;
        });
      }, 1500);
    }
    var auto = query.get("autoplay");
    if (auto && window.parent === window) {
      var parts = auto.split(":");
      play({ id: "autoplay", tier: parts[0], variant: Number(parts[1]) || 0, n: Number(query.get("n")) || 1, name: query.get("name") || "", lang: query.get("lang") || "zh-TW", muted: query.get("mute") === "1", volume: 0.7 });
    }
  }).catch(function(err) {
    post("error", { error: String(err && err.message || err) });
  });
})();
