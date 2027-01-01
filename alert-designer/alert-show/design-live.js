(function() {
  "use strict";
  const rows = /* @__PURE__ */ new Map();
  let timer = 0, last = 0, sequence = 0, playing = false;
  const send = (entry, value) => entry.frame?.contentWindow?.postMessage(
    { target: "alert-show-stage", id: entry.id, ...value },
    location.origin
  );
  function timeAt(seconds, duration, playback) {
    const { mode = "loop", from = 0, to = duration } = playback || {};
    if (seconds < to) return seconds;
    if (mode === "hold") return Math.max(0, to - 1e-3);
    const span = Math.max(0.01, to - from);
    const cycle = (seconds - from) / span;
    const f = cycle - Math.floor(cycle);
    return Math.min(to - 1e-3, from + (mode === "pingpong" && Math.floor(cycle) % 2 ? 1 - f : f) * span);
  }
  function dispose(entry) {
    rows.delete(entry.id);
    entry.closed = true;
    entry.player?.stop();
    entry.host.remove();
  }
  function error(entry, e) {
    if (entry.closed) return;
    if (window.parent !== window) window.parent.postMessage({
      source: "alert-show-stage",
      type: "design-warning",
      id: entry.id,
      error: e?.message || "DESIGN"
    }, location.origin);
    dispose(entry);
  }
  function project(entry, now, time) {
    const value = entry.payload;
    const live = { ...value.live };
    const server = entry.clock + now - entry.received;
    live.clockOrigin = server - time * 1e3;
    if (entry.expiresAt > 0 && !["lock", "end"].includes(live.phase)) {
      live.remaining = Math.max(0, Math.ceil((entry.expiresAt - server) / 1e3));
      if (live.target === 0 && entry.expiresAt > entry.startedAt && ["poll", "prediction"].includes(value.eventType)) {
        live.progress = Math.min(100, Math.max(0, Math.round(100 * (server - entry.startedAt) / (entry.expiresAt - entry.startedAt))));
      }
    }
    entry.remaining = live.remaining;
    return { ...value, live };
  }
  function message(entry) {
    const { design, id, lang } = entry;
    return {
      ...project(entry, performance.now(), 0),
      id,
      type: "play",
      design,
      tier: design.tier,
      variant: design.variant,
      lang,
      muted: true,
      volume: 0,
      persistent: true
    };
  }
  function position(entry, p) {
    const scale = Math.min(innerWidth / 1920, innerHeight / 1080);
    const factor = playing ? (p.during ?? 100) / 100 : 1;
    entry.obscured = factor === 0 || p.opacity === 0;
    Object.assign(entry.host.style, {
      transform: "translate(" + (p.x - 960) * scale + "px," + (p.y - 540) * scale + "px) scale(" + p.scale / 100 + ")",
      opacity: p.opacity / 100 * factor,
      zIndex: p.z * 1024 + entry.order,
      transition: "opacity 120ms linear"
    });
    entry.host.dataset.scale = String(p.scale / 100);
    entry.placement = p;
  }
  function legacy(entry) {
    const frame2 = document.createElement("iframe");
    Object.assign(frame2.style, { position: "absolute", inset: 0, width: "100%", height: "100%", border: 0, colorScheme: "normal" });
    frame2.setAttribute("tabindex", "-1");
    frame2.src = "stage.html?mute=1&boards=child";
    entry.frame = frame2;
    entry.host.appendChild(frame2);
  }
  async function start(entry) {
    const design = entry.design;
    const layers = [...design.layers, ...(design.components || []).flatMap((c) => c.layers)];
    if (design.base?.visible || layers.some((l) => l.brush?.kind === "motif")) return legacy(entry);
    const usesEngine = (layer) => layer.type === "effect" && layer.effect !== "art" && !["ink", "data"].includes(window.AlertBrush.tools.get(layer.brush?.kind)?.category);
    if (window.AlertStageRuntime && layers.some(usesEngine)) {
      await window.AlertStageRuntime.load();
      await window.ready;
      if (entry.closed) return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = 1920;
    canvas.height = 1080;
    const player = entry.player = window.AlertDesignPlayer.create(message(entry), canvas, "", entry.host);
    await player.prepare();
    if (entry.closed) return;
    entry.ready = true;
    entry.dirty = true;
    entry.start = performance.now();
    request();
  }
  function draw(entry, now) {
    if (!entry.ready || entry.obscured) return;
    const elapsed = Math.max(0, (now - entry.start) / 1e3);
    const player = entry.player;
    const time = timeAt(elapsed, player?.duration || entry.design.duration, player?.playback || entry.design.livePlayback);
    const seconds = Math.max(0, Math.ceil((entry.expiresAt - entry.clock - (now - entry.received)) / 1e3));
    const countdown = entry.expiresAt > 0 && !["lock", "end"].includes(entry.payload.live?.phase);
    const update = entry.dirty || countdown && entry.remaining > 0 && seconds !== entry.remaining || entry.lastTime > time && entry.payload.live?.entries?.length && entry.design.livePlayback?.mode !== "pingpong";
    if (update) {
      const data = project(entry, now, time);
      if (player) player.update(data);
      else send(entry, { type: "update", payload: data });
      entry.dirty = false;
    }
    if (player && (entry.lastTime !== time || update)) player.frame(time, player.duration);
    entry.lastTime = time;
  }
  function frame(now) {
    timer = 0;
    if (now - last >= 32) {
      last = now;
      for (const entry of rows.values()) {
        try {
          draw(entry, now);
        } catch (e) {
          error(entry, e);
        }
      }
    }
    if (rows.size) request();
  }
  function request() {
    if (!timer) timer = requestAnimationFrame(frame);
  }
  function set(data) {
    playing = data.playing === true;
    const visible = new Set(data.rows.map((r) => r.id));
    for (const entry of rows.values()) if (!visible.has(entry.id)) dispose(entry);
    for (const [order, row] of data.rows.entries()) {
      let entry = rows.get(row.id);
      if (entry && (entry.token !== row.token || entry.lang !== data.lang)) {
        dispose(entry);
        entry = null;
      }
      if (!entry) {
        if (!row.design) continue;
        const host = document.createElement("div");
        Object.assign(host.style, { position: "absolute", inset: 0, pointerEvents: "none" });
        host.dataset.board = row.id;
        host.dataset.instance = String(++sequence);
        document.body.appendChild(host);
        entry = { id: row.id, token: row.token, design: row.design, lang: data.lang, host };
        rows.set(row.id, entry);
      }
      entry.order = order;
      position(entry, row.placement);
      const { clockOrigin, ...live } = row.payload.live || {};
      const mark = JSON.stringify([{ ...row.payload, live }, row.startedAt, row.expiresAt]);
      if (entry.mark !== mark) {
        entry.mark = mark;
        entry.dirty = true;
      }
      entry.received = performance.now();
      entry.clock = data.serverNow;
      entry.expiresAt = row.expiresAt;
      entry.startedAt = row.startedAt;
      entry.payload = row.payload;
      if (!entry.started) {
        entry.started = true;
        start(entry).catch((e) => error(entry, e));
      }
    }
    if (rows.size) request();
  }
  window.addEventListener("resize", () => {
    for (const row of rows.values()) position(row, row.placement);
  });
  window.addEventListener("message", (event) => {
    if (event.origin !== location.origin) return;
    const data = event.data;
    if (!data) return;
    if (event.source === window.parent && data.target === "alert-show-stage") {
      if (data.type === "boards" && Array.isArray(data.rows)) set(data);
      if (data.type === "overlap") {
        playing = data.playing === true;
        for (const entry of rows.values()) position(entry, entry.placement);
      }
      if (data.type === "place" && data.placement && rows.has(data.id)) position(rows.get(data.id), data.placement);
    } else if (data.source === "alert-show-stage") {
      for (const entry of rows.values()) {
        if (!entry.frame || event.source !== entry.frame.contentWindow) continue;
        if (data.type === "ready") {
          send(entry, message(entry));
          entry.ready = true;
          entry.start = performance.now();
        }
        if (data.type === "error" || data.type === "design-warning") {
          window.parent.postMessage({ ...data, id: entry.id }, location.origin);
        }
      }
    }
  });
  window.AlertLive = { timeAt };
})();
