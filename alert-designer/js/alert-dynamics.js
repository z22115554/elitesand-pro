(function(root, factory) {
  if (typeof module !== "undefined" && module.exports) module.exports = factory();
  else root.AlertDynamics = factory();
})(typeof window !== "undefined" ? window : globalThis, function() {
  "use strict";
  const ranges = { strength: [0, 100, 28, 1], speed: [-12, 12, 0.8, 0.05], cycles: [0.1, 10, 1.4, 0.1], phase: [-360, 360, 0, 1] };
  const modes = ["wave", "bend", "jelly"];
  function normalize(out, raw) {
    if (raw.warp == null || !(raw.type === "image" || raw.type === "effect" && raw.effect === "art")) return;
    const v = raw.warp;
    if (!v || typeof v !== "object" || Array.isArray(v) || !modes.includes(v.mode)) throw new TypeError("INVALID_DESIGN");
    const warp = { mode: v.mode, axis: v.axis === "x" ? "x" : "y" };
    for (const [key2, [lo, hi, def]] of Object.entries(ranges)) {
      warp[key2] = Number.isFinite(v[key2]) ? Math.max(lo, Math.min(hi, v[key2])) : def;
    }
    out.warp = warp;
  }
  const key = (k) => "alertDesign.dynamics." + k;
  const tau = 2 * Math.PI;
  function controls(api) {
    const { l, combo, num, pane, t, changed } = api;
    const select = (obj, prop, values) => combo(obj, prop, values, values.map((k) => t(key(k))), key(prop));
    const choice = select({ warp: l.warp?.mode || "off" }, "warp", ["off", ...modes]);
    choice.onchange = () => {
      if (choice.value === "off") delete l.warp;
      else normalize(l, { ...l, warp: { ...l.warp, mode: choice.value } });
      changed(true);
    };
    if (!l.warp) return;
    select(l.warp, "axis", ["y", "x"]);
    for (const [name, [lo, hi, , step]] of Object.entries(ranges)) {
      num(l.warp, name, lo, hi, step, pane, t(key(name)));
    }
  }
  const emitters = {
    snow: {
      mode: "continuous",
      life: 4,
      originX: 50,
      originY: 0,
      spreadX: 100,
      spreadY: 0,
      direction: 90,
      cone: 28,
      velocity: 180,
      gravity: 55,
      wind: 26,
      spin: 60,
      vary: 36
    },
    fountain: {
      mode: "continuous",
      life: 1.6,
      originX: 50,
      originY: 92,
      spreadX: 6,
      spreadY: 0,
      direction: -90,
      cone: 54,
      velocity: 1050,
      gravity: 1020,
      wind: 0,
      spin: 160,
      vary: 24
    },
    burst: {
      mode: "burst",
      interval: 1.6,
      life: 1.5,
      originX: 50,
      originY: 50,
      spreadX: 0,
      spreadY: 0,
      direction: 0,
      cone: 360,
      velocity: 560,
      gravity: 0,
      wind: 0,
      spin: 180,
      vary: 44
    }
  };
  const watchers = /* @__PURE__ */ new WeakMap();
  function particles(api) {
    const { l, pane, t, text, combo, button, upload, accept, playhead, changed, status } = api;
    const p = l.particles;
    const live = (name) => window.AlertStudio.binding(l, p, name, playhead, status);
    const choices = ["", ...Object.keys(emitters)];
    const menu = combo({ emitter: "" }, "emitter", choices, choices.map((k) => t(key(k || "preset"))), key("emitter"));
    menu.onchange = () => {
      if (!menu.value) return;
      const preset = Object.entries(emitters[menu.value]);
      const name = menu.selectedOptions[0].textContent;
      for (const [k, v] of preset) live(k)[k] = v;
      changed(true);
      if (preset.every(([k, v]) => live(k)[k] === v)) status(t(key("applied"), { name }));
    };
    const canvas = text(pane, "canvas", "", "ad-emitter");
    canvas.id = "ad-emitter";
    canvas.width = 640;
    canvas.height = 360;
    canvas.setAttribute("aria-label", t(key("emitter")));
    const ctx = canvas.getContext("2d");
    ctx.scale(2, 2);
    const color = getComputedStyle(canvas);
    const ink = (n) => color.getPropertyValue("--" + n).trim();
    const s = Math.min(268 / l.w, 128 / l.h), w = l.w * s, h = l.h * s, left = 160 - w / 2, top = 90 - h / 2;
    let x, y, dx, dy;
    function draw() {
      const value = (k) => live(k)[k];
      x = left + value("originX") * w / 100;
      y = top + value("originY") * h / 100;
      const theta = value("direction") * tau / 360;
      dx = Math.cos(theta) * 24;
      dy = Math.sin(theta) * 24;
      ctx.clearRect(0, 0, 320, 180);
      ctx.save();
      ctx.fillStyle = ink("bg-inset");
      ctx.fillRect(left, top, w, h);
      ctx.strokeStyle = ink("border-strong");
      ctx.strokeRect(left, top, w, h);
      ctx.beginPath();
      ctx.rect(left, top, w, h);
      ctx.clip();
      const sx = value("spreadX") * w / 100, sy = value("spreadY") * h / 100;
      ctx.fillStyle = ink("accent-soft");
      ctx.fillRect(x - sx / 2, y - sy / 2, Math.max(sx, 2), Math.max(sy, 2));
      const spread = value("cone") * tau / 720;
      const life = value("life"), velocity = value("velocity"), wind = value("wind"), gravity = value("gravity");
      for (const a of spread ? [theta - spread, theta + spread, theta] : [theta]) {
        ctx.strokeStyle = ink(a === theta ? "accent" : "text-faint");
        ctx.setLineDash(a === theta ? [] : [3, 4]);
        ctx.beginPath();
        ctx.moveTo(x, y);
        for (let i = 1; i <= 48; i++) {
          const age = i * life / 48;
          ctx.lineTo(x + s * age * (Math.cos(a) * velocity + wind * age / 2), y + s * age * (Math.sin(a) * velocity + gravity * age / 2));
        }
        ctx.stroke();
      }
      ctx.restore();
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(theta);
      ctx.fillStyle = ink("accent");
      ctx.beginPath();
      ctx.arc(0, 0, 6, 0, tau);
      ctx.fill();
      ctx.fillRect(0, -1, 19, 2);
      ctx.beginPath();
      ctx.moveTo(25, 0);
      ctx.lineTo(15, 6);
      ctx.lineTo(15, -6);
      ctx.fill();
      ctx.restore();
    }
    const relative = (e) => {
      const r = canvas.getBoundingClientRect();
      return [(e.clientX - r.left) * 320 / r.width, (e.clientY - r.top) * 180 / r.height];
    };
    let grab;
    canvas.onpointerdown = (e) => {
      if (e.button !== 0 || grab) return;
      const [a, b] = relative(e);
      const aim = Math.hypot(a - x - dx * 0.85, b - y - dy * 0.85) < 12;
      grab = { id: e.pointerId, aim };
      canvas.setPointerCapture(e.pointerId);
      if (!aim && Math.hypot(a - x, b - y) > 7) canvas.onpointermove(e);
    };
    canvas.onpointermove = (e) => {
      if (grab?.id !== e.pointerId) return;
      const [a, b] = relative(e);
      const write = (name, value) => {
        const field = live(name);
        field[name] = Math.round(value * 10) / 10;
        const input = pane.querySelector("#ad-prop-" + name);
        if (input) {
          input.value = field[name];
          const slider = input.parentNode.querySelector("input[type=range]");
          if (slider) slider.value = field[name];
        }
      };
      if (grab.aim) write("direction", Math.atan2(b - y, a - x) * 360 / tau);
      else {
        write("originX", Math.max(0, Math.min(100, (a - left) * 100 / w)));
        write("originY", Math.max(0, Math.min(100, (b - top) * 100 / h)));
      }
      draw();
      changed();
    };
    canvas.onlostpointercapture = () => {
      grab = null;
    };
    if (!watchers.has(pane)) pane.addEventListener("input", () => {
      const active = watchers.get(pane);
      if (active?.canvas.isConnected) active.draw();
      else watchers.set(pane, null);
    });
    watchers.set(pane, { canvas, draw });
    draw();
    text(pane, "p", t(key("hint")), "ad-note");
    if (p.kind !== "image") button(pane, key("upload"), () => upload(accept, (file) => {
      l.icon = "custom";
      l.asset = file.asset;
      p.kind = "image";
      changed(true);
    })).id = "ad-emitter-image";
  }
  function surface(el, source, l, sticker) {
    const node = el.ownerDocument.createElement("canvas");
    const ctx = node.getContext("2d");
    node.width = node.height = 1;
    node.style.position = "absolute";
    source.replaceWith(node);
    function draw(pos, resolution = 1) {
      if (!pos) {
        if (node.width !== 1 || node.height !== 1) node.width = node.height = 1;
        return;
      }
      const style = pos.style || l, p = style.warp;
      const sw = sticker ? source.width : source.naturalWidth;
      const sh = sticker ? source.height : source.naturalHeight;
      if (!sw || !sh) return;
      const vertical = p.axis === "y";
      const extra = sticker ? 1 + style.glow : 0;
      const fit = Math.min(l.w / sw, l.h / sh);
      const w = sticker ? l.w + extra * 2 : l.lock ? sw * fit : l.w;
      const h = sticker ? l.h + extra * 2 : l.lock ? sh * fit : l.h;
      const cross = vertical ? l.w : l.h;
      const padding = Math.ceil(cross * 0.25) + 1;
      const width = w + (vertical ? padding * 2 : 0), height = h + (vertical ? 0 : padding * 2);
      const scale = Math.min(1, resolution, Math.sqrt(14e5 / (width * height)), 4096 / Math.max(width, height));
      const W = Math.max(1, Math.round(width * scale)), H = Math.max(1, Math.round(height * scale));
      if (node.width !== W || node.height !== H) {
        node.width = W;
        node.height = H;
      } else ctx.clearRect(0, 0, W, H);
      Object.assign(node.style, { left: (l.w - width) / 2 + "px", top: (l.h - height) / 2 + "px", width: width + "px", height: height + "px" });
      if (sticker) node.style.filter = source.style.filter;
      const depth = p.strength * 0.01;
      const clock = tau * (p.phase / 360 + p.speed * pos.elapsed);
      const extent = vertical ? H : W;
      const center = (vertical ? W : H) / 2;
      const unit = 2 * center / (vertical ? width : height);
      const span = vertical ? h / l.h : w / l.w;
      const size = (vertical ? w : h) * unit;
      const shear = depth && p.mode !== "jelly";
      const count = !depth ? 1 : shear ? Math.min(extent, Math.ceil(32 + 24 * p.cycles)) : Math.min(extent, 448);
      const amplitude = cross * unit * depth;
      const offset = (u) => p.mode === "bend" ? 0.24 * amplitude * Math.min(1, Math.max(0, 0.5 - u)) ** 2 * Math.sin(clock + Math.PI * u * p.cycles * 0.4) : 0.18 * amplitude * Math.sin(clock + tau * p.cycles * u);
      let prev = shear ? offset(-span / 2) : 0;
      for (let i = 0; i < count; i++) {
        const a = Math.round(i * extent / count), b = Math.round((i + 1) * extent / count);
        let stretch = 1;
        if (shear) {
          const next = offset((b / extent - 0.5) * span);
          const slope = (next - prev) / (b - a), start = prev - slope * a;
          if (vertical) ctx.setTransform(1, 0, slope, 1, start, 0);
          else ctx.setTransform(1, slope, 0, 1, 0, start);
          prev = next;
        } else if (depth) {
          const u = ((a + b) * 0.5 / extent - 0.5) * span;
          stretch += 0.3 * depth * Math.sin(clock + tau * p.cycles * u);
        }
        const edge = center - size * stretch * 0.5;
        if (vertical) ctx.drawImage(source, 0, sh * a / H, sw, sh * (b - a) / H, edge, a, size * stretch, b - a);
        else ctx.drawImage(source, sw * a / W, 0, sw * (b - a) / W, sh, a, edge, b - a, size * stretch);
      }
      if (shear) ctx.resetTransform();
    }
    return draw;
  }
  function attach(el, l) {
    const source = el.querySelector("img");
    if (!source?.naturalWidth || !l.warp) return;
    const border = l.effect === "art" && el.querySelector("canvas:not(.ad-plate-sheet)");
    const outline = border && surface(el, border, l, true);
    const image = surface(el, source, l, false);
    return { draw(pos, resolution) {
      if (outline) outline(pos, resolution);
      image(pos, resolution);
    } };
  }
  return { normalize, controls, particles, attach };
});
