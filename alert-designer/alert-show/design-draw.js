(function() {
  "use strict";
  const W = 1920, H = 1080;
  const limit = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const num = (n, fallback = 0) => Number.isFinite(n) ? limit(n, -16384, 16384) : fallback;
  const rad = (degrees) => num(degrees) * Math.PI / 180;
  function eventData(values, fallback = "") {
    const E = window.AlertDesign.Events;
    const v = values || {};
    const text = (value, n) => typeof value === "string" ? value.slice(0, n) : "";
    const type = text(v.event || v.type || fallback, 36);
    const amount = text(v.amount, 40);
    const match = amount.replace(/,/g, "").match(/-?\d+(?:\.\d+)?/);
    return {
      ...E.live(v),
      type,
      event: type,
      name: v.anonymous ? "" : text(v.name, 60),
      message: text(v.message, 400),
      months: E.number(v.months),
      count: E.number(v.count),
      viewers: E.number(v.viewers),
      amount,
      amountValue: match ? Number(match[0]) : 0
    };
  }
  function color(value) {
    return typeof value === "string" && /^(?:#[0-9a-f]{3,8}|[a-z]{1,24}|(?:rgba?|hsla?)\([\d.%+ ,/-]{1,80}\))$/i.test(value) ? value : "#ffffff";
  }
  function sources(design, media) {
    const urls = /* @__PURE__ */ new Map();
    for (const icon of window.AlertDesign.icons) urls.set(icon, "assets/" + icon + ".webp");
    design.layers.forEach((l, i) => {
      if (urls.has(l.icon)) urls.set(i + 1, urls.get(l.icon));
      else if ((l.type === "image" || l.icon === "custom") && /^[0-9a-f]{64}\.(?:jpg|webp|gif|png)$/.test(l.asset)) {
        urls.set(i + 1, media(l.asset));
      }
    });
    return urls;
  }
  function applyMotion(active, next) {
    for (const [el, animation] of active) {
      if (!next.has(el)) {
        animation.cancel();
        active.delete(el);
      }
    }
    for (const [el, transform] of next) {
      const keys = [{ transform }, { transform }];
      const animation = active.get(el);
      if (animation) animation.effect.setKeyframes(keys);
      else {
        const added = el.animate(keys, { duration: 1, fill: "both", composite: "add" });
        added.pause();
        added.currentTime = 0;
        active.set(el, added);
      }
    }
  }
  function render(ctx, commands, elements, active, images) {
    const gradients = /* @__PURE__ */ new Map(), motion = /* @__PURE__ */ new Map();
    const style = (value) => gradients.get(value) || color(value);
    const move = (id, x, y, scale, angle) => {
      const el = elements.get(id);
      if (el) motion.set(el, "translate(" + num(x) + "px," + num(y) + "px) rotate(" + num(angle) + "deg) scale(" + limit(num(scale, 1), 0, 12) + ")");
    };
    let depth = 0, vertices = 0, pathBudget = 24e3, clips = 0, paints = 0;
    let pixels = 24 * W * H;
    function area(w, h) {
      const m = ctx.getTransform();
      pixels -= Math.min(W * H, Math.abs(w * h * (m.a * m.d - m.b * m.c)));
      if (pixels < 0) throw new Error("DRAW_LIMIT");
    }
    function usePath() {
      pathBudget -= vertices;
      if (pathBudget < 0) throw new Error("DRAW_LIMIT");
    }
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.beginPath();
    ctx.lineJoin = ctx.lineCap = "round";
    ctx.fillStyle = ctx.strokeStyle = "#ffffff";
    try {
      for (const [op, a, b, c, d, e, f, g, h] of commands) {
        switch (op) {
          case "save":
            if (depth >= 32) throw new Error("DRAW_LIMIT");
            depth++;
            ctx.save();
            break;
          case "restore":
            if (depth) {
              ctx.restore();
              depth--;
            }
            break;
          case "translate":
            ctx.translate(num(a), num(b));
            break;
          case "rotate":
            ctx.rotate(rad(a));
            break;
          case "scale": {
            const x = num(a, 1), y = num(b, x);
            const m = ctx.getTransform();
            if (Math.max(Math.hypot(m.a, m.b) * Math.abs(x), Math.hypot(m.c, m.d) * Math.abs(y)) > 48) throw new Error("DRAW_LIMIT");
            ctx.scale(x, y);
            break;
          }
          case "alpha":
            ctx.globalAlpha = limit(num(a, 1), 0, 1);
            break;
          case "fill":
            if (a != null) {
              ctx.fillStyle = style(a);
              break;
            }
            usePath();
            ctx.fill();
            break;
          case "stroke":
            if (a != null) {
              ctx.strokeStyle = style(a);
              if (b != null) ctx.lineWidth = limit(num(b, 1), 0.1, 160);
              break;
            }
            usePath();
            ctx.stroke();
            break;
          case "lineWidth":
            ctx.lineWidth = limit(num(a, 1), 0.1, 160);
            break;
          case "beginPath":
            vertices = 0;
            ctx.beginPath();
            break;
          case "moveTo":
            vertices++;
            ctx.moveTo(num(a), num(b));
            break;
          case "lineTo":
            vertices++;
            ctx.lineTo(num(a), num(b));
            break;
          case "arc":
            vertices += 8;
            ctx.arc(num(a), num(b), Math.abs(num(c)), num(d), num(e, Math.PI * 2), !!f);
            break;
          case "rect":
            vertices += 4;
            ctx.rect(num(a), num(b), num(c), num(d));
            break;
          case "roundRect":
            vertices += 12;
            ctx.roundRect(num(a), num(b), num(c), num(d), Math.abs(num(e)));
            break;
          case "quadraticCurveTo":
            vertices += 4;
            ctx.quadraticCurveTo(num(a), num(b), num(c), num(d));
            break;
          case "bezierCurveTo":
            vertices += 6;
            ctx.bezierCurveTo(num(a), num(b), num(c), num(d), num(e), num(f));
            break;
          case "closePath":
            ctx.closePath();
            break;
          case "clip":
            if (++clips > 12) throw new Error("DRAW_LIMIT");
            usePath();
            ctx.clip();
            break;
          case "paint":
            usePath();
            ctx.fill();
            break;
          case "outline":
            usePath();
            ctx.stroke();
            break;
          case "fillRect":
            area(num(c), num(d));
            ctx.fillRect(num(a), num(b), num(c), num(d));
            break;
          case "strokeRect":
            area(num(c), num(d));
            ctx.strokeRect(num(a), num(b), num(c), num(d));
            break;
          case "circle": {
            area(num(c) * 2, num(c) * 2);
            const disk = new Path2D();
            disk.arc(num(a), num(b), Math.abs(num(c)), 0, Math.PI * 2);
            ctx.fill(disk);
            break;
          }
          case "linear":
          case "radial":
            if (gradients.size >= 48) throw new Error("DRAW_LIMIT");
            gradients.set(a, op === "linear" ? ctx.createLinearGradient(num(b), num(c), num(d), num(e)) : ctx.createRadialGradient(num(b), num(c), Math.abs(num(d)), num(e), num(f), Math.abs(num(g))));
            break;
          case "stop":
            gradients.get(a)?.addColorStop(limit(num(b), 0, 1), color(c));
            break;
          case "text":
          case "strokeText": {
            if (++paints > 180) throw new Error("DRAW_LIMIT");
            const font = window.AlertDesign.fonts.includes(g) ? g : "Noto Sans TC";
            ctx.font = limit(Math.round(num(h, 900) / 100) * 100, 100, 900) + " " + limit(num(d, 64), 2, 400) + 'px "' + font + '", sans-serif';
            ctx.textAlign = ["left", "right"].includes(f) ? f : "center";
            ctx.textBaseline = "middle";
            const text = String(a ?? "").slice(0, 500), width = limit(num(e, W), 1, 4096);
            area(width, limit(num(d, 64), 2, 400));
            if (op === "text") ctx.fillText(text, num(b), num(c), width);
            else ctx.strokeText(text, num(b), num(c), width);
            break;
          }
          case "image": {
            if (++paints > 180) throw new Error("DRAW_LIMIT");
            const img = images.get(a);
            if (!img) break;
            const w = limit(num(d, 200), 0, 4096);
            const h2 = limit(num(e, w * img.naturalHeight / img.naturalWidth), 0, 4096);
            area(w, h2);
            ctx.save();
            ctx.translate(num(b), num(c));
            ctx.rotate(rad(f));
            ctx.drawImage(img, -w / 2, -h2 / 2, w, h2);
            ctx.restore();
            break;
          }
          case "camera":
            move(0, a, b, c, d);
            break;
          case "layer":
            if (Number.isInteger(a) && a > 0) move(a, b, c, d, e);
            break;
          default:
            throw new Error("DRAW_COMMAND");
        }
      }
    } finally {
      while (depth-- > 0) ctx.restore();
      ctx.restore();
      ctx.beginPath();
    }
    applyMotion(active, motion);
  }
  async function create({ world, design, values, onStop, fail, still, media, layers = [], frameAt }) {
    const code = design.code;
    if (!code?.enabled || !code.draw?.trim()) return null;
    const canvas = document.createElement("canvas");
    const ratio = limit(window.innerWidth / W || 1, 0.5, 1);
    canvas.width = Math.round(W * ratio);
    canvas.height = Math.round(H * ratio);
    Object.assign(canvas.style, { position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" });
    canvas.className = "design-drawing";
    const ctx = canvas.getContext("2d");
    ctx.scale(canvas.width / W, canvas.height / H);
    world.appendChild(canvas);
    const elements = /* @__PURE__ */ new Map([[0, world]]), motions = /* @__PURE__ */ new Map();
    for (const { l, el } of layers) {
      const index = design.layers.indexOf(l);
      if (index >= 0) elements.set(index + 1, el);
    }
    const urls = sources(design, media), images = /* @__PURE__ */ new Map(), loaded = /* @__PURE__ */ new Map(), cancelLoads = /* @__PURE__ */ new Set();
    let worker, watchdog, closed = false, pending, complete, requested, sent, painted;
    let currentEvent = eventData(values, design.event), sentEvent, paintedEvent;
    function finish() {
      pending = null;
      complete?.();
      complete = null;
    }
    function stop() {
      if (closed) return;
      closed = true;
      clearTimeout(watchdog);
      worker?.terminate();
      for (const cancel of cancelLoads) cancel();
      applyMotion(motions, /* @__PURE__ */ new Map());
      canvas.remove();
      finish();
    }
    function error(reason) {
      if (closed) return;
      stop();
      fail(new Error(reason));
    }
    onStop(stop);
    function load(url) {
      if (loaded.has(url)) return loaded.get(url);
      if (loaded.size >= 24) throw new Error("DRAW_LIMIT");
      const promise = new Promise((resolve) => {
        const img = new Image();
        const cancel = () => done(null);
        const timeout = setTimeout(cancel, 3500);
        function done(value) {
          clearTimeout(timeout);
          cancelLoads.delete(cancel);
          img.onload = img.onerror = null;
          if (!value) img.removeAttribute("src");
          resolve(value);
        }
        cancelLoads.add(cancel);
        img.onload = () => done(img);
        img.onerror = cancel;
        img.src = window.AlertDemoArt?.[url] || url;
      });
      loaded.set(url, promise);
      return promise;
    }
    function request() {
      const first = sent === void 0;
      sent = requested;
      const message = { t: sent };
      if (first) Object.assign(message, { source: code.draw, duration: design.duration, params: code.params });
      if (sentEvent !== currentEvent) message.event = sentEvent = currentEvent;
      watchdog = setTimeout(() => error("DRAW_LIMIT"), first ? 1500 : 450);
      worker.postMessage(message);
    }
    function frame(t) {
      if (closed || !Number.isFinite(t)) return;
      requested = limit(t, 0, design.duration);
      if (pending) return pending;
      if (painted === requested && paintedEvent === currentEvent) return;
      pending = new Promise((resolve) => {
        complete = resolve;
      });
      request();
      return pending;
    }
    async function update(next) {
      if (closed) return;
      currentEvent = eventData(next, design.event);
      return frame(requested);
    }
    async function accept({ data }) {
      clearTimeout(watchdog);
      if (closed) return;
      if (data.error) return error(data.error);
      try {
        if (!Array.isArray(data.commands) || data.commands.length > 1200) throw new Error("DRAW_LIMIT");
        if (sentEvent === currentEvent && (!still || sent === requested)) {
          const jobs = /* @__PURE__ */ new Map();
          for (const [op, id] of data.commands) {
            if (op !== "image" || images.has(id) || jobs.has(id)) continue;
            if (!urls.has(id)) throw new Error("DRAW_IMAGE");
            jobs.set(id, load(urls.get(id)));
          }
          if (jobs.size) {
            await Promise.all([...jobs].map(async ([id, job]) => {
              const img = await job;
              if (!img) throw new Error("DRAW_IMAGE");
              images.set(id, img);
            }));
          }
          if (closed) return;
          if (sentEvent === currentEvent && (!still || sent === requested)) {
            render(ctx, data.commands, elements, motions, images);
            painted = sent;
            paintedEvent = sentEvent;
          }
        }
        if (sent !== requested || sentEvent !== currentEvent) request();
        else finish();
      } catch (err) {
        error(err.message === "DRAW_IMAGE" || err.message === "DRAW_LIMIT" ? err.message : "DRAW_COMMAND");
      }
    }
    try {
      worker = new Worker("design-draw-worker.js");
      worker.onmessage = accept;
      worker.onmessageerror = worker.onerror = () => error("DRAW_SCRIPT");
      await frame(still && Number.isFinite(frameAt) ? frameAt : 0);
    } catch (_) {
      error("DRAW_SCRIPT");
    }
    return { frame, update, stop };
  }
  async function createText({ world, code, values, onStop, fail }) {
    if (!code?.enabled || !(code.html || code.css || code.js)) return null;
    const { html = "", css = "", js = "" } = code;
    if (css.length > 8e3 || css.includes("<") || /@import|url\s*\(/i.test(css)) throw new Error("CSS");
    if (html.length > 8e3) throw new Error("HTML");
    if (js.length > 4e3) throw new Error("SCRIPT");
    const input = document.createElement("template");
    input.innerHTML = html;
    const tags = ["div", "span", "p", "b", "i", "em", "strong", "br", "small", "h1", "h2", "h3", "section", "aside", "label", "ruby", "rt"];
    const bindings = [];
    let budget = 200;
    function copy(src, parent, depth) {
      if (--budget < 0 || depth > 14) throw new Error("HTML");
      const doc = parent.ownerDocument;
      if (src.nodeType === Node.TEXT_NODE) {
        const node = doc.createTextNode("");
        parent.appendChild(node);
        bindings.push({ node, template: src.data });
      } else if (src.nodeType === Node.ELEMENT_NODE) {
        if (!tags.includes(src.localName)) throw new Error("HTML");
        const dest = doc.createElement(src.localName);
        dest.className = src.getAttribute("class") || "";
        dest.id = src.id || "";
        parent.appendChild(dest);
        src.childNodes.forEach((child) => copy(child, dest, depth + 1));
      }
    }
    const frame = document.createElement("iframe");
    Object.assign(frame.style, { position: "absolute", inset: 0, width: "100%", height: "100%", border: 0, pointerEvents: "none" });
    frame.setAttribute("sandbox", "allow-same-origin");
    frame.srcdoc = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><style></style><body>`;
    let closed = false, worker, watchdog, pending, complete, latest, sent;
    function finish() {
      clearTimeout(watchdog);
      pending = null;
      complete?.();
      complete = null;
    }
    function stop() {
      if (closed) return;
      closed = true;
      frame.onload = null;
      frame.remove();
      worker?.terminate();
      finish();
    }
    function error() {
      if (closed) return;
      stop();
      fail(new Error("SCRIPT"));
    }
    function bind(result) {
      const data = { ...latest, result };
      for (const { node, template } of bindings) {
        const text = window.AlertDesign.expand(template, data);
        if (node.data !== text) node.data = text;
      }
    }
    function request() {
      sent = latest;
      watchdog = setTimeout(error, 1e3);
      worker.postMessage({ js, values: sent });
    }
    async function update(next) {
      if (closed) return;
      latest = eventData(next);
      if (!worker) return bind("");
      if (pending) return pending;
      pending = new Promise((resolve) => {
        complete = resolve;
      });
      request();
      return pending;
    }
    onStop(stop);
    try {
      await new Promise((resolve) => {
        complete = resolve;
        frame.onload = finish;
        watchdog = setTimeout(error, 2500);
        world.appendChild(frame);
      });
      if (closed) return null;
      frame.onload = null;
      const doc = frame.contentDocument;
      const content = doc.createDocumentFragment();
      input.content.childNodes.forEach((child) => copy(child, content, 0));
      doc.querySelector("style").textContent = "body{margin:0;color:white;font:64px sans-serif;overflow:hidden}" + css;
      if (js.trim()) {
        worker = new Worker("design-script.js");
        worker.onerror = worker.onmessageerror = error;
        worker.onmessage = ({ data }) => {
          if (closed) return;
          clearTimeout(watchdog);
          if (typeof data?.result !== "string") return error();
          if (sent !== latest) return request();
          bind(data.result);
          finish();
        };
      }
      await update(values);
      if (closed) return null;
      doc.body.appendChild(content);
      return { update, stop };
    } catch (err) {
      stop();
      throw err;
    }
  }
  window.AlertDrawing = { create, createText };
})();
