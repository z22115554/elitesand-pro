(function(factory) {
  "use strict";
  if (typeof module !== "undefined" && module.exports) {
    module.exports = factory(require("./alert-design"), require("./alert-motion"), require("./alert-geometry"));
  } else window.AlertPreflight = factory(window.AlertDesign, window.AlertMotion, window.AlertGeometry);
})(function(D, Motion, Geometry) {
  "use strict";
  const sizes = [[1920, 1080], [1280, 720], [3840, 2160], [1080, 1920]];
  const tag = (size) => size.join(" × ");
  const cases = ["sample", "long", "anonymous", "large"];
  const key = (name) => "alertDesign.preflight." + name;
  const clamp = (t, duration) => Math.min(duration - 1e-3, Math.max(0, t));
  const end = (l, duration) => l.end > l.delay ? Math.min(duration, l.end) : duration;
  function scenarios(design, input = {}) {
    const event = design.event;
    const basic = { ...D.Events.message(event, D.Events.sample(event)), ...input };
    const long = "WW觀眾之星".repeat(10);
    function stress(name, overrides = {}) {
      const out = { ...basic, name, anonymous: !name, ...overrides };
      if (basic.live) {
        const live = out.live = { ...basic.live, ...overrides.live };
        for (const list of ["leaders", "entries"]) {
          live[list] = (basic.live[list] || []).map((v) => ({ ...v, name, anonymous: !name }));
        }
      }
      return out;
    }
    return {
      sample: basic,
      long: stress(long),
      anonymous: stress("", { message: "" }),
      large: stress("Mika", {
        n: 9999999,
        months: 9999,
        amountText: "US$100,000,000.00",
        ...basic.live && { live: { current: 1e12, target: 1e12, total: 1e12, progress: 100, points: 1e12, bits: 1e12, milestone: 1e12 } }
      })
    };
  }
  function times(design, playhead = 0) {
    const d = design.duration, candidates = /* @__PURE__ */ new Set();
    const add = (t) => candidates.add(clamp(Math.round(t * 1e3) / 1e3, d));
    for (const l of [design.whole, design.camera, ...design.layers]) {
      if (!l?.visible) continue;
      const stop = end(l, d);
      if (stop > l.delay) add((stop + l.delay) / 2);
      if (l.type === "text" || l.effect === "paint" || l.effect === "component") {
        for (const f of l.frames) add(f.at);
        for (const track of Object.values(l.tracks || {})) {
          if (track.length) {
            add(track[0].at);
            add(track.at(-1).at);
          }
        }
      }
    }
    for (const c of design.cues) add(c.at);
    const sorted = [...candidates].filter(Number.isFinite).sort((a, b) => a - b);
    const result = /* @__PURE__ */ new Set([clamp(playhead, d), ...[0.08, 0.25, 0.5, 0.75, 0.92].map((n) => d * n)]);
    const step = Math.max(1, (sorted.length - 1) / 7);
    for (let i = 0; i < sorted.length; i += step) result.add(sorted[Math.min(sorted.length - 1, Math.round(i))]);
    return [...result].sort((a, b) => a - b);
  }
  function resources(d) {
    const out = [];
    function visit(l, k, at = l.delay || 0) {
      const ref = { key: k, at };
      if (l.asset) out.push({ ...ref, kind: l.type === "video" ? "video" : "image", asset: l.asset });
      if (l.surface?.asset) out.push({ ...ref, kind: "image", asset: l.surface.asset });
      if (l.fontAsset) out.push({ ...ref, kind: "font", asset: l.fontAsset });
      else if (l.systemFont) out.push({ ...ref, kind: "system", font: l.systemFont, fontId: l.systemFontId });
      else if (l.font && l.font !== "monospace") out.push({ ...ref, kind: "face", font: l.font });
    }
    for (const field of ["portrait", "mascot"]) if (d[field]) {
      out.push({ key: "base", at: d.base.delay, kind: "image", asset: d[field] });
    }
    for (const k of ["base", "faceBox", "titleBox", "lineBox"]) visit(d[k], k);
    for (const [k, l] of Object.entries(d.pieces)) visit(l, k);
    d.layers.forEach((l, i) => {
      visit(l, i);
      if (l.effect === "component") {
        const c = d.components.find((v) => v.id === l.component);
        for (const part of c.layers) visit(part, i, l.delay + Math.max(0, part.delay - l.offset) / l.speed);
      }
    });
    [d.sound, ...d.audio || []].forEach((s, track) => {
      if (s.enabled || s.asset) out.push({
        key: "base",
        at: s.delay,
        tab: "audio",
        track,
        kind: "audio",
        asset: s.asset,
        source: s.source || d.tier + ":" + d.variant
      });
    });
    return out;
  }
  function mix(d, lengths = [], master = 100, original = d.duration) {
    const tracks = [d.sound, ...d.audio || []], samples = /* @__PURE__ */ new Set();
    const spans = tracks.map((s, i) => {
      const rate = s.source || s.asset ? 1 : Math.max(0.25, Math.min(4, original / d.duration));
      const remaining = lengths[i] == null || s.loop ? Infinity : (lengths[i] - (s.offset || 0)) / rate;
      const stop = Math.min(end(s, d.duration), s.delay + remaining);
      if (s.enabled && stop > s.delay) {
        for (const at of [
          s.delay,
          stop - 1e-3,
          (s.delay + stop) / 2,
          s.delay + s.fadeIn,
          stop - s.fadeOut,
          ...(s.envelope || []).map((p) => p.at)
        ]) if (at >= s.delay && at < stop) samples.add(at);
      }
      return stop;
    });
    for (let i = 0; i < d.duration * 20; i++) samples.add(i / 20);
    let peak = null, overlap = null;
    for (const at of [...samples].sort((a, b) => a - b)) {
      let sum = 0;
      const ids = [];
      for (let i = 0; i < tracks.length; i++) {
        if (at >= spans[i]) continue;
        const gain = Motion.gainAt(tracks[i], at, spans[i] - at, D.ease) * master / 100;
        if (gain > 1e-3) {
          sum += gain;
          ids.push(i);
        }
      }
      if (ids.length && (!peak || sum > peak.sum)) peak = { at, sum, ids };
      if (ids.length > 1 && (!overlap || sum > overlap.sum)) overlap = { at, sum, ids };
    }
    return { peak, overlap };
  }
  function textBounds({ l, layout, depth, dx, inset, width }) {
    let left = Infinity, right = -Infinity, size = Infinity, overflow = false;
    for (const row of layout.rows) {
      if (!row.runs.length || row.width <= 0) continue;
      const x = row.runs[0].x;
      left = Math.min(left, x - inset);
      right = Math.max(right, x + row.width + dx + inset);
      overflow ||= row.width > width + 0.5;
      for (const run of row.runs) if (run.text.trim()) size = Math.min(size, run.height);
    }
    if (!Number.isFinite(size) || right <= left) return null;
    const h = layout.h + depth + 2 * inset;
    return { left, top: (l.h - h) / 2, w: right - left, h, size, overflow: overflow || h > l.h + 0.5, truncated: !!layout.truncated };
  }
  function transform([x, y], l, p) {
    const r = p.angle * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
    const dy = y - l.h / 2, dx = x - l.w / 2 + dy * Math.tan((p.skew || 0) * Math.PI / 180);
    const u = dx * p.scale * (l.flipX ? -1 : 1), v = dy * p.scale * (l.flipY ? -1 : 1);
    return [p.x + u * c - v * s, p.y + u * s + v * c];
  }
  function boundary(points) {
    const x = points.map((v) => v[0]), y = points.map((v) => v[1]);
    const left = Math.min(...x), top = Math.min(...y);
    return { left, top, w: Math.max(...x) - left, h: Math.max(...y) - top };
  }
  function project(box, chain, whole, [width, height]) {
    const { left: x, top: y, w, h } = box;
    let points = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
    let clipped = false, scale = 1;
    for (const { l, p } of chain) {
      if (!p || p.alpha < 0.25 || p.scale <= 0) return null;
      if (l.shape && l.shape !== "none" && D.isFrame(l) && points.some(([x2, y2]) => !Geometry.contains(l, x2 - l.w / 2, y2 - l.h / 2))) clipped = true;
      points = points.map((point) => transform(point, l, p));
      scale *= p.scale;
    }
    if (!whole || whole.alpha < 0.25) return null;
    const screenScale = Math.min(width / 1920, height / 1080);
    const pos = { ...whole, x: width / 2 + whole.x * width / 1920, y: height / 2 + whole.y * height / 1080, scale: whole.scale * screenScale };
    const outside = points.some(([x2, y2]) => x2 < -0.5 || y2 < -0.5 || x2 > 1920.5 || y2 > 1080.5);
    points = points.map((point) => transform(point, { w: 1920, h: 1080 }, pos));
    return {
      ...boundary(points),
      clipped,
      size: box.size * scale * pos.scale,
      outside: outside || points.some(([x2, y2]) => x2 < -0.5 || y2 < -0.5 || x2 > width + 0.5 || y2 > height + 0.5)
    };
  }
  function intersection(a, b) {
    const w = Math.min(a.left + a.w, b.left + b.w) - Math.max(a.left, b.left);
    const h = Math.min(a.top + a.h, b.top + b.h) - Math.max(a.top, b.top);
    return w > 0 && h > 0 ? w * h / Math.min(a.w * a.h, b.w * b.h) : 0;
  }
  function issues() {
    const rows = /* @__PURE__ */ new Map();
    function add(kind, location2, detail = "", severity = 1) {
      const { key: key2 = "base", at = 0, tab = "style", track, test, size, other } = location2;
      const id = [kind, key2, track, other].join("/");
      const previous = rows.get(id);
      if (!previous || severity > previous.severity || severity === previous.severity && test === previous.test && at < previous.at) {
        rows.set(id, { kind, key: key2, at, tab, track, test, size, detail, severity });
      }
    }
    return { add, list: () => [...rows.values()].sort((a, b) => b.severity - a.severity || a.at - b.at) };
  }
  function probe(report, costs, size, test) {
    const labels = /* @__PURE__ */ new Map(), keys = /* @__PURE__ */ new Map();
    const raw = [];
    let player, at;
    const id = (l) => keys.get(player.comp.scopes.get(l)?.host || l);
    function attach(p) {
      player = p;
      p.design.layers.forEach((l, i) => keys.set(l, i));
      for (const k of ["base", "faceBox", "titleBox", "lineBox"]) keys.set(p.design[k], k);
      for (const [k, l] of Object.entries(p.design.pieces)) keys.set(l, k);
    }
    function cost(l, ms, group) {
      const key2 = id(l);
      if (key2 == null || at == null || !(ms > 0)) return;
      const prior = costs.get(key2) || { key: key2, sum: 0, max: 0 };
      prior.sum += ms;
      if (ms > prior.max) Object.assign(prior, { max: ms, at, size, test, group: group || player.comp.scopes.has(l) });
      costs.set(key2, prior);
    }
    function capture(l, c, render) {
      const fill = c.fillText, own = Object.hasOwn(c, "fillText");
      c.fillText = function(value, x, y, limit) {
        if (raw.length < 512 && value && c.globalAlpha > 0.25) {
          const m = c.getTransform(), metrics = c.measureText(value);
          const scale = limit > 0 && metrics.width > limit ? limit / metrics.width : 1;
          const left = x - metrics.actualBoundingBoxLeft * scale, right = x + metrics.actualBoundingBoxRight * scale;
          const top = y - metrics.actualBoundingBoxAscent, bottom = y + metrics.actualBoundingBoxDescent;
          const sx = (l === player.design.base ? l.w : 1920) / c.canvas.width;
          const sy = (l === player.design.base ? l.h : 1080) / c.canvas.height;
          const point = (u, v) => [(u * m.a + v * m.c + m.e) * sx, (u * m.b + v * m.d + m.f) * sy];
          const box = boundary([point(left, top), point(right, top), point(left, bottom), point(right, bottom)]);
          if (box.w > 0 && box.h > 0) raw.push({ l, box });
        }
        return fill.apply(this, arguments);
      };
      try {
        render();
      } finally {
        if (own) c.fillText = fill;
        else delete c.fillText;
      }
    }
    function check() {
      const { design, comp, cues } = player;
      const whole = D.wholeAt(design, at, cues);
      const visible = [], images = [];
      if (!whole) return;
      for (const { l, box } of raw.splice(0)) {
        const chain = l === design.base ? [{ l, p: comp.sample(l, at) }] : [];
        const rect = project(box, chain, whole, size);
        if (rect?.outside && id(l) != null) report.add("crop", { key: id(l), at, test, size }, "", 2);
      }
      function geometry(l, bounds) {
        const chain = [];
        for (let layer = l; layer; layer = comp.groups.get(layer.inside)) {
          const p = comp.sample(layer, at);
          if (!p || p.alpha < 0.25) return null;
          chain.push({ l: p.style || layer, p });
        }
        if (typeof id(l) === "string") {
          const p = comp.sample(design.base, at);
          if (!p) return null;
          chain.push({ l: design.base, p });
        }
        return project(bounds, chain, whole, size);
      }
      for (const [l, read] of labels) {
        const key2 = id(l), box = textBounds(read());
        if (key2 == null || !box) continue;
        const rect = geometry(l, box);
        if (!rect) continue;
        const where = { key: key2, at, test, size };
        if (box.truncated) report.add("truncated", where);
        else if (box.overflow) report.add("overflow", where, Math.round(box.w) + " × " + Math.round(box.h) + " px", 2);
        if (rect.outside) report.add("crop", where, "", 2);
        if (rect.clipped) report.add("mask", where);
        if (rect.size < 12) report.add("tiny", where, Math.round(rect.size) + " px");
        visible.push({ l, rect, where });
      }
      if (!visible.length) return;
      for (const [i, l] of design.layers.entries()) {
        if (l.behind || !(l.type === "image" || l.type === "video" || l.effect === "art" || l.effect === "shape")) continue;
        const pose = comp.sample(l, at);
        if (!pose || pose.alpha < 0.7 || l.effect === "shape" && l.fillOpacity < 70) continue;
        const rect = geometry(l, { left: 0, top: 0, w: l.w, h: l.h });
        if (rect) images.push({ l, rect, where: { key: i } });
      }
      const boxes = [...visible, ...images];
      for (let i = 0; i < visible.length; i++) {
        const { rect, where, l } = visible[i];
        for (let j = i + 1; j < boxes.length; j++) {
          const b = boxes[j];
          if (where.key === b.where.key || l.inside !== b.l.inside) continue;
          if (j >= visible.length && (!Number.isInteger(where.key) || b.where.key < where.key)) continue;
          if (intersection(rect, b.rect) >= 0.3) {
            report.add("overlap", { ...where, other: b.where.key });
            break;
          }
        }
      }
    }
    return {
      attach,
      cost,
      capture,
      text: (layer, read) => labels.set(layer, read),
      captured(t) {
        this.capture = null;
        at = t;
        check();
      },
      draw(t) {
        if (!player) throw new Error("STAGE");
        at = t;
        return player.draw(t);
      },
      check
    };
  }
  function wait(signal, ms, register) {
    return new Promise((resolve, reject) => {
      let cleanup;
      const finish = (fn, value) => {
        clearTimeout(timer);
        signal.removeEventListener("abort", abort);
        cleanup?.();
        fn(value);
      };
      const abort = () => finish(reject, new Error("CANCELLED"));
      const timer = setTimeout(() => finish(reject, new Error("TIMEOUT")), ms);
      if (signal.aborted) return abort();
      signal.addEventListener("abort", abort, { once: true });
      try {
        cleanup = register((v) => finish(resolve, v), (e) => finish(reject, e));
      } catch (e) {
        finish(reject, e);
      }
    });
  }
  function deadline(signal, job, ms = 4500) {
    return wait(signal, ms, (ok, fail) => {
      Promise.resolve(job).then(ok, fail);
    });
  }
  function stageEvent(run, id, issue) {
    return wait(run.signal, 18e3, (ok, fail) => {
      function receive(event) {
        if (event.origin !== location.origin || event.source !== run.frame.contentWindow) return;
        const m = event.data;
        if (m?.source !== "alert-show-stage" || id && m.id !== id) return;
        if (m.type === "error") fail(new Error("STAGE"));
        else if (m.type === "design-warning") issue?.(m.error);
        else if (m.type === (id ? "frame" : "ready")) ok(m);
      }
      window.addEventListener("message", receive);
      return () => window.removeEventListener("message", receive);
    });
  }
  async function inspectFile(run, ref) {
    const win = run.frame.contentWindow;
    if (ref.font) {
      const fonts = win.document.fonts;
      if (ref.kind === "face" && Array.from(fonts).some((f) => f.family.replace(/["']/g, "") === ref.font)) {
        const faces = await deadline(run.signal, fonts.load("900 32px " + JSON.stringify(ref.font), "A名"));
        if (faces.length) return true;
      }
      if (ref.kind === "system" && win.ElitesandFontAssets?.isAssetId(ref.fontId)) {
        try {
          if (await deadline(run.signal, win.ElitesandFontAssets.load(ref.fontId))) return true;
        } catch (_) {
        }
      }
      return deadline(run.signal, new win.FontFace("inspection", "local(" + JSON.stringify(ref.font) + ")").load());
    }
    let src;
    if (ref.asset) src = run.host.media(ref.asset);
    else {
      const [tier, ix] = ref.source.split(":");
      if (!win.VARS?.[tier]?.[ix]) throw new Error("SOUND");
      src = new URL(win.__alertStage.sfxBase(tier, Number(ix)) + ".ogg", win.location.href).href;
    }
    const url = src && new URL(src, location.href);
    if (!url || url.origin !== location.origin) throw new Error("MEDIA");
    if (ref.kind === "font") return deadline(run.signal, new win.FontFace("inspection", "url(" + JSON.stringify(url.href) + ")").load());
    return wait(run.signal, 4500, (ok, fail) => {
      const el = win.document.createElement(ref.kind === "image" ? "img" : ref.kind);
      if (ref.kind === "image") el.onload = () => ok(true);
      else {
        el.muted = true;
        el.volume = 0;
        el.preload = "metadata";
        el.onloadedmetadata = () => ok(Number.isFinite(el.duration) ? el.duration : null);
      }
      el.onerror = () => fail(new Error("MEDIA"));
      el.src = url.href;
      return () => {
        el.onload = el.onerror = el.onloadedmetadata = null;
        el.removeAttribute("src");
        if (ref.kind !== "image") el.load();
      };
    });
  }
  async function inspectAssets(run) {
    const { design, report } = run;
    const cache = /* @__PURE__ */ new Map(), lengths = [];
    const jobs = resources(design);
    async function worker() {
      while (jobs.length && !run.signal.aborted) {
        const ref = jobs.shift();
        const id = [ref.kind, ref.asset || ref.source || ref.font, ref.fontId].join("/");
        if (!cache.has(id)) cache.set(id, inspectFile(run, ref));
        try {
          const data = await cache.get(id);
          if (ref.kind === "audio") lengths[ref.track] = data;
        } catch (e) {
          if (run.signal.aborted) return;
          const kind = ref.font || ref.kind === "font" ? "font" : ref.kind === "audio" ? "soundMissing" : "media";
          report.add(kind, ref, ref.font || ref.asset?.slice(0, 12) || ref.source, 3);
        }
      }
    }
    await Promise.all(Array.from({ length: 4 }, worker));
    const original = run.frame.contentWindow?.VARS?.[design.tier]?.[design.variant]?.dur;
    const { peak, overlap } = mix(design, lengths, run.volume, original);
    if (overlap) report.add("sounds", { key: "base", tab: "audio", track: overlap.ids.at(-1), at: overlap.at }, overlap.ids.map((n) => "#" + (n + 1)).join(" + "));
    if (peak && peak.sum >= 0.999) report.add("loud", { key: "base", tab: "audio", track: peak.ids[0], at: peak.at }, Math.round(peak.sum * 100) + "%", 2);
    run.peak = peak;
  }
  async function play(run, size, test, at, profile) {
    const win = run.frame.contentWindow;
    if (run.signal.aborted || !win?.__alertStage) throw new Error("STAGE");
    const d = run.design, id = "check-" + ++run.sequence;
    run.resize(size);
    const result = stageEvent(run, id, (e) => {
      if (e !== "MEDIA") run.report.add("render", { key: "base", at, size, test }, "", 3);
      else run.warnings = true;
    });
    win.__alertStage.play({
      ...run.inputs[test],
      id,
      tier: d.tier,
      variant: d.variant,
      eventType: d.event,
      design: d,
      lang: run.lang,
      titleOverride: run.title,
      frameAt: at,
      muted: true,
      volume: 0,
      preflight: profile
    });
    return result;
  }
  async function runCheck(run, progress) {
    const { signal, design, primary, head } = run;
    const frames = times(design, head), costs = /* @__PURE__ */ new Map(), summary = [];
    const plans = [...cases.map((test) => [primary, test]), ...sizes.filter((v) => v !== primary).map((v) => [v, "long"])];
    const total = 1 + plans.length + 3;
    let index = 0;
    const update = (label, size) => progress(++index, total, label, size);
    update("files");
    await inspectAssets(run);
    for (const [size, test] of plans) {
      if (signal.aborted) return;
      update(test, size);
      const probeApi = probe(run.report, costs, size, test);
      await play(run, size, test, head, probeApi);
      probeApi.captured(head);
      const row = { size, test, frames: 0, ms: 0, peak: 0 };
      const base = summary[0];
      const slow = base && base.ms / base.frames > 60;
      const sample = slow ? [.../* @__PURE__ */ new Set([design.duration * 0.25, design.duration * 0.75, base.at])].sort((a, b) => a - b) : frames;
      for (const t of sample) {
        if (signal.aborted) return;
        const before = performance.now();
        const done = probeApi.draw(t);
        if (done?.then) await deadline(signal, done);
        const elapsed = performance.now() - before;
        row.ms += elapsed;
        row.frames++;
        if (elapsed > row.peak) {
          row.peak = elapsed;
          row.at = t;
        }
        probeApi.check();
        if (performance.now() - run.yielded > 45) {
          await wait(signal, 6e3, (ok) => {
            const task = setTimeout(ok, 0);
            return () => clearTimeout(task);
          });
          run.yielded = performance.now();
        }
      }
      summary.push(row);
    }
    const burstStart = performance.now();
    for (const test of ["long", "anonymous", "large"]) {
      if (signal.aborted) return;
      update("burst", primary);
      await play(run, primary, test, head);
    }
    const burst = performance.now() - burstStart;
    const hot = [...costs.values()].sort((a, b) => b.sum - a.sum);
    if (run.warnings && !run.report.list().some((v) => ["media", "font", "soundMissing"].includes(v.kind))) {
      run.report.add("media", { key: "base", at: head }, "", 3);
    }
    return { summary, hot, burst };
  }
  function create(api) {
    const { dialog, text, button, t } = api;
    const tr = (v) => t(key(v));
    let modal, run;
    function stop() {
      if (!run) return;
      run.controller.abort();
      run.observer?.disconnect();
      run.frame.contentWindow?.__alertStage?.stop();
      run.frame.remove();
      run = null;
    }
    function destroy() {
      stop();
      if (!modal) return;
      modal.onclose = null;
      if (modal.open) modal.close();
      modal.remove();
      modal = null;
    }
    function open() {
      if (modal?.open) return;
      const state = api.read();
      if (!state.design || state.busy || state.drag) return;
      api.pause();
      const panel = modal = text(dialog, "dialog", "", "ad-confirm ad-preflight");
      panel.id = "ad-preflight";
      panel.setAttribute("aria-labelledby", "ad-pf-title");
      panel.oncancel = (e) => e.stopPropagation();
      panel.onkeydown = (e) => e.stopPropagation();
      panel.onclose = () => {
        if (modal === panel) destroy();
      };
      const top = text(panel, "div", "", "ad-pf-top");
      text(top, "strong", tr("title")).id = "ad-pf-title";
      text(top, "span", tr("silent"));
      const close = button(top, key("close"), destroy);
      close.id = "ad-pf-close";
      const grid = text(panel, "div", "", "ad-pf-grid");
      const preview = text(grid, "div", "", "ad-pf-left");
      const view = text(preview, "div", "", "ad-pf-view");
      const bar = text(preview, "div", "", "ad-pf-bar");
      function dropdown(id, label, list) {
        const select = text(bar, "select", "", "input");
        select.id = "ad-pf-" + id;
        select.setAttribute("aria-label", tr(label));
        for (const [i, name] of list.entries()) select.add(new Option(name, String(i)));
        return select;
      }
      const resolution = dropdown("resolution", "resolution", sizes.map(tag));
      const scenario = dropdown("scenario", "cases", cases.map(tr));
      const time = text(preview, "input", "", "ad-pf-time");
      time.id = "ad-pf-time";
      time.type = "range";
      time.min = 0;
      time.step = 0.01;
      time.setAttribute("aria-label", tr("previewTime"));
      const stats = text(preview, "div", "", "ad-pf-stats");
      const results = text(grid, "div", "", "ad-pf-results");
      results.id = "ad-pf-results";
      const footer = text(panel, "div", "", "ad-pf-footer");
      const status = text(footer, "span");
      status.id = "ad-pf-status";
      status.setAttribute("role", "status");
      const progress = text(footer, "progress");
      const again = button(footer, key("again"), start, true);
      again.id = "ad-pf-run";
      function busy(value) {
        resolution.disabled = scenario.disabled = time.disabled = again.disabled = value;
        panel.setAttribute("aria-busy", String(value));
        progress.hidden = !value;
      }
      const ms = (n) => (n < 0.1 ? "< 0.1" : n.toFixed(1)) + " ms";
      function jump(item) {
        destroy();
        api.show(item.key, item.tab || "style", item.at, item.track);
      }
      function link(container, item, headline, details) {
        const b = text(container, "button", "", "ad-pf-jump");
        b.type = "button";
        b.dataset.kind = item.kind || "cost";
        b.dataset.key = item.key;
        b.dataset.at = item.at;
        const label = item.track == null ? api.layerLabel(item.key) : tr("track") + " " + (item.track + 1);
        text(b, "strong", headline);
        text(b, "small", [label, item.at.toFixed(2) + " s", details].filter(Boolean).join(" · "));
        b.title = tr("jump") + " · " + label;
        b.onclick = () => jump(item);
      }
      function summary(r, { summary: summary2, hot, burst }) {
        const total = summary2.reduce((n, v) => n + v.frames, 0);
        const sum = summary2.reduce((n, v) => n + v.ms, 0);
        const worst = summary2.reduce((a, b) => a.peak > b.peak ? a : b);
        if (sum / total > 1e3 / 60) r.report.add("slow", hot[0] || worst, ms(sum / total), 2);
        const list = r.report.list();
        results.replaceChildren();
        text(results, "h4", list.length ? tr("review") + " · " + list.length : tr("clear"));
        const rows = text(results, "div", "", "ad-pf-rows");
        let index = 0;
        function more() {
          for (const item of list.slice(index, index + 30)) {
            const why = [
              item.detail,
              item.other == null ? "" : api.layerLabel(item.other),
              item.test ? tr(item.test) : "",
              item.size ? tag(item.size) : ""
            ].filter(Boolean);
            link(rows, item, tr(item.kind), why.join(" · "));
          }
          index += 30;
          if (index < list.length) {
            const next = button(rows, key("more"), () => {
              next.remove();
              more();
            });
          }
        }
        more();
        text(results, "h4", tr("cost"));
        for (const item of hot.slice(0, 3)) {
          link(
            results,
            item,
            (item.group ? tr("batch") + " · " : "") + ms(item.sum) + " " + tr("total"),
            tr("max") + " " + ms(item.max) + " · " + tr(item.test)
          );
        }
        if (!hot.length) text(results, "small", tr("fast"));
        text(results, "small", tr("scope"));
        stats.replaceChildren();
        function metric(title, value) {
          const row = text(stats, "div");
          text(row, "span", tr(title));
          text(row, "strong", value);
        }
        metric("time", ms(sum / total) + " / " + ms(worst.peak));
        metric("burst", ms(burst));
        metric("queue", (3 * r.design.duration).toFixed(1) + " s");
        metric("gain", r.peak ? Math.round(r.peak.sum * 100) + "%" : "0%");
        const details = text(stats, "details");
        text(details, "summary", tr("measurements"));
        for (const row of summary2) {
          text(details, "small", tag(row.size) + " · " + tr(row.test) + " · " + ms(row.ms / row.frames) + " × " + row.frames);
        }
        status.textContent = total + " " + tr("frames") + " · " + tr("jump");
      }
      async function previewSample() {
        const r = run;
        if (!r || again.disabled) return;
        busy(true);
        progress.hidden = true;
        try {
          await play(r, sizes[resolution.selectedIndex], cases[scenario.selectedIndex], Number(time.value));
        } catch (_) {
          if (run === r) status.textContent = tr("failed");
        } finally {
          if (run === r) busy(false);
        }
      }
      resolution.onchange = scenario.onchange = time.onchange = previewSample;
      async function start() {
        stop();
        panel.dataset.state = "running";
        busy(true);
        stats.replaceChildren();
        results.replaceChildren();
        text(results, "h4", tr("scanning"));
        text(results, "small", tr("scope"));
        status.textContent = tr("loading");
        progress.removeAttribute("value");
        const controller = new AbortController();
        const frame = text(view, "iframe");
        frame.id = "ad-pf-stage";
        frame.setAttribute("allow", "autoplay 'none'");
        frame.setAttribute("title", tr("silent"));
        frame.tabIndex = -1;
        const r = run = { controller, signal: controller.signal, frame, host: api.host, sequence: 0, report: issues() };
        try {
          const data = api.read();
          const d = D.normalize(data.design, data.catalog);
          const primary = sizes[resolution.selectedIndex];
          const head = clamp(data.playhead > 0.05 ? data.playhead : d.duration / 2, d.duration);
          Object.assign(r, {
            design: d,
            primary,
            head,
            inputs: scenarios(d, api.testValues()),
            volume: data.volume ?? 100,
            lang: window.I18n?.current?.() || "zh-TW",
            title: d.event === "follow" && !d.eventCopy ? t("alertShow.followTitle") : "",
            yielded: performance.now()
          });
          time.max = d.duration - 1e-3;
          time.value = head;
          let current;
          r.resize = ([w, h]) => {
            current = [w, h];
            frame.style.width = w + "px";
            frame.style.height = h + "px";
            frame.style.transform = "translate(-50%, -50%) scale(" + Math.min(view.clientWidth / w, view.clientHeight / h) + ")";
            void frame.offsetWidth;
          };
          r.resize(primary);
          r.observer = new ResizeObserver(() => r.resize(current));
          r.observer.observe(view);
          const url = new URL(api.el("frame").src, document.baseURI);
          if (url.origin !== location.origin) throw new Error("ORIGIN");
          url.search = "?mute=1&boards=child";
          const ready = stageEvent(r);
          frame.src = url.href;
          await ready;
          frame.contentDocument.documentElement.style.colorScheme = "normal";
          if (data.character) await frame.contentWindow.__alertStage.applyCharacter(data.character);
          const outcome = await runCheck(r, (n, count, label, size) => {
            progress.max = count;
            progress.value = n;
            status.textContent = [tr(label), size ? tag(size) : "", n + " / " + count].filter(Boolean).join(" · ");
          });
          if (r !== run) return;
          await play(r, primary, cases[scenario.selectedIndex], head);
          if (r !== run) return;
          summary(r, outcome);
          panel.dataset.state = "done";
        } catch (_) {
          if (r !== run) return;
          stop();
          results.replaceChildren();
          text(results, "h4", tr("failed"));
          status.textContent = tr("retry");
          panel.dataset.state = "failed";
        } finally {
          if (panel === modal && (!run || run === r)) busy(false);
        }
      }
      panel.showModal();
      start();
    }
    return { open, destroy };
  }
  return { create, scenarios, times, resources, mix, project, textBounds, intersection, issues };
});
