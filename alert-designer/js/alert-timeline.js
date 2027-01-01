(function() {
  "use strict";
  const D = window.AlertDesign, S = window.AlertStudio, M = window.AlertMotion, Signals = window.AlertSignals;
  const key = (k) => "alertDesign.time." + k, tr = (k) => I18n.t(key(k));
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n)), round = (n) => Math.round(n * 100) / 100;
  function create(api) {
    const { el, text, input, button, read, tracks, seek, dialog, changed, status, locked, desk } = api;
    const bar = el("timebar"), list = el("tracks"), doc = () => read().design, len = () => doc().duration;
    let zoom = 1, lo = 0, hi = null, snap = true, board, axis, selected = /* @__PURE__ */ new Set(), expanded = /* @__PURE__ */ new Set(), dots = [], clipboard, points = [], pendingX = 0, pendingTop = 0;
    const cache = /* @__PURE__ */ new Map();
    const range = () => [clamp(lo, 0, len() - 0.01), clamp(hi ?? len(), Math.min(len(), lo + 0.01), len())];
    const pct = (t) => 100 * t / len() + "%";
    const label = (b, k) => {
      b.title = tr(k);
      b.setAttribute("aria-label", tr(k));
      return b;
    };
    function tool(k, icon, action) {
      const b = button(bar, key(k), action);
      b.id = "ad-time-" + k;
      if (icon) b.textContent = icon;
      label(b, k);
      bar.insertBefore(b, el("meter"));
      return b;
    }
    function panel(k) {
      const modal = text(dialog, "dialog", "", "ad-confirm ad-time-menu");
      modal.onclose = () => modal.remove();
      text(modal, "h4", tr(k));
      modal.onkeydown = (e) => e.stopPropagation();
      modal.showModal();
      return modal;
    }
    function number(parent, k, value, max) {
      const row2 = text(parent, "label", "", "ad-row");
      text(row2, "span", tr(k));
      const n = input(row2, "number", value, tr(k));
      Object.assign(n, { step: 0.01, min: 0, max, required: true });
      return n;
    }
    function warning(parent) {
      const note = text(parent, "p", "", "ad-note ad-error");
      note.hidden = true;
      note.setAttribute("role", "alert");
      return (msg) => {
        note.textContent = msg;
        note.hidden = !msg;
      };
    }
    function work() {
      const m = panel("range"), [a, b] = range();
      const start = number(m, "workIn", a, len()), end = number(m, "workOut", b, len());
      start.id = "ad-range-in";
      end.id = "ad-range-out";
      const warn = warning(m);
      m.oninput = () => warn("");
      const actions = text(m, "div", "", "ad-actions");
      button(actions, key("reset"), () => {
        lo = 0;
        hi = null;
        tracks();
        m.close();
      });
      button(actions, "common.cancel", () => m.close());
      button(actions, "common.confirm", () => {
        if (!start.reportValidity() || !end.reportValidity()) return;
        if (+end.value <= +start.value) {
          warn(tr("invalidRange"));
          end.focus();
          return;
        }
        lo = +start.value;
        hi = +end.value;
        tracks();
        seek(lo);
        m.close();
      }, true);
    }
    function marker(mark) {
      const m = panel("marker");
      const at = number(m, "at", round(mark?.at ?? read().playhead), len());
      const name = input(m, "text", mark?.label || "", tr("marker"));
      name.id = "ad-marker-label";
      name.placeholder = tr("marker");
      name.maxLength = 48;
      const warn = warning(m);
      const actions = text(m, "div", "", "ad-actions");
      const save = (remove) => {
        if (!remove && !at.reportValidity()) return;
        const next = (doc().markers || []).filter((x) => x !== mark);
        if (!remove) {
          if (next.length >= D.maxMarkers) return warn(I18n.t(key("markerLimit"), { max: D.maxMarkers }));
          next.push({ at: +at.value, label: name.value.trim() });
        }
        if (next.length) doc().markers = next.sort((a, b) => a.at - b.at);
        else delete doc().markers;
        m.close();
        changed(true);
      };
      if (mark) button(actions, "common.delete", () => save(true));
      button(actions, "common.cancel", () => m.close());
      button(actions, "common.confirm", () => save(false), true);
      name.onkeydown = (e) => {
        if (e.key === "Enter" && !e.isComposing) {
          e.preventDefault();
          save(false);
        }
      };
      name.focus();
    }
    function magnify(n, x) {
      if (!board) return;
      const at = x ?? read().playhead / len() * axis.clientWidth - list.scrollLeft;
      const pin = clamp(at, 0, list.clientWidth * 0.65);
      const t = x == null ? read().playhead / len() : (list.scrollLeft + x) / Math.max(1, axis.clientWidth);
      zoom = clamp(n, 1, 128);
      size();
      list.scrollLeft = t * axis.clientWidth - pin;
    }
    const minus = tool("zoomOut", "−", () => magnify(zoom / 2));
    const fit = tool("fit", "1×", () => magnify(1));
    const plus = tool("zoomIn", "+", () => magnify(zoom * 2));
    const workButton = tool("range", "", work);
    tool("marker", "+ " + tr("marker"), () => marker());
    const snapButton = tool("snap", "", () => {
      snap = !snap;
      snapButton.setAttribute("aria-pressed", String(snap));
    });
    snapButton.setAttribute("aria-pressed", "true");
    const retime = tool("retime", "", editKeys);
    retime.hidden = true;
    function size() {
      if (!board || !list.clientWidth || !doc()) return;
      const label2 = clamp(list.clientWidth * 0.22, 96, 174), width = Math.max(50, list.clientWidth - label2 - 16);
      board.style.setProperty("--ad-label", label2 + "px");
      board.style.width = label2 + 16 + Math.round(width * zoom) + "px";
      minus.disabled = zoom === 1;
      plus.disabled = zoom === 128;
      fit.textContent = zoom + "×";
      axis.replaceChildren();
      const pixels = width * zoom / len();
      const step = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300].find((v) => v * pixels >= 56) || 300;
      const left = Math.max(0, Math.floor(list.scrollLeft / pixels / step) - 1);
      const right = Math.ceil((list.scrollLeft + list.clientWidth) / pixels / step) + 1;
      for (let i = left; i < right && i * step <= len(); i++) {
        const tick = text(axis, "span", round(i * step) + "s");
        tick.style.left = pct(i * step);
      }
      const [a, b] = range();
      workButton.setAttribute("aria-pressed", String(a > 0 || b < len()));
      workButton.title = tr("range") + "  " + a + " – " + b + " s";
      board.style.setProperty("--ad-lo", pct(a));
      board.style.setProperty("--ad-hi", pct(b));
      for (const m of doc().markers || []) {
        const pin = text(axis, "button", m.label || "◆", "ad-marker");
        pin.type = "button";
        pin.style.left = pct(m.at);
        pin.title = m.label + " " + m.at + "s · " + tr("editMarker");
        pin.onclick = () => seek(m.at);
        pin.ondblclick = () => marker(m);
        pin.oncontextmenu = (e) => {
          e.preventDefault();
          marker(m);
        };
        pin.onkeydown = (e) => {
          if (e.key === "Enter") marker(m);
        };
      }
    }
    let lastX = 0;
    const scrolled = () => {
      if (board && lastX !== list.scrollLeft) {
        lastX = list.scrollLeft;
        size();
      }
    };
    const wheel = (e) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        magnify(zoom * (e.deltaY > 0 ? 0.5 : 2), e.clientX - axis.getBoundingClientRect().left - list.scrollLeft);
      }
    };
    list.addEventListener("scroll", scrolled);
    list.addEventListener("wheel", wheel, { passive: false });
    const resize = new ResizeObserver(() => size());
    resize.observe(list);
    function magnet(t, e, omit) {
      if (snap && !e?.altKey) {
        let distance = 6 * len() / Math.max(1, axis.clientWidth), best;
        for (const group of [range(), [read().playhead], points]) for (const p of group) {
          const v = typeof p === "number" ? p : p.at;
          if (omit?.has(p) || Math.abs(t - v) >= distance) continue;
          distance = Math.abs(t - v);
          best = v;
        }
        t = best ?? Math.round(t * desk.fps()) / desk.fps();
      }
      return round(clamp(t, 0, len()));
    }
    let header;
    const toggles = /* @__PURE__ */ new Map();
    let stripColor;
    function begin(container) {
      stripColor = null;
      board = container;
      dots = [];
      points = [...doc().markers || []];
      const ruler = text(board, "div", "", "ad-track ad-axis-head");
      const head = text(ruler, "button", tr("tracks"));
      header = head;
      toggles.clear();
      head.type = "button";
      head.title = tr("expand");
      head.onclick = () => {
        const close = [...toggles.values()].some(Boolean);
        for (const id of toggles.keys()) {
          if (close) {
            expanded.delete(id);
            collapsed.add(id);
          } else {
            expanded.add(id);
            collapsed.delete(id);
          }
        }
        tracks();
      };
      axis = text(ruler, "div", "", "ad-axis");
      axis.onpointerdown = (e) => {
        if (e.button !== 0 || e.target.closest("button")) return;
        axis.setPointerCapture(e.pointerId);
        const box = axis.getBoundingClientRect();
        const scrub = (ev) => seek(magnet((ev.clientX - box.left) * len() / box.width, ev));
        axis.onpointermove = scrub;
        axis.onlostpointercapture = () => {
          axis.onpointermove = null;
        };
        scrub(e);
      };
      size();
      if (pendingX != null) {
        list.scrollLeft = pendingX;
        pendingX = null;
      }
    }
    function finish(top) {
      header.disabled = !toggles.size;
      header.setAttribute("aria-expanded", String([...toggles.values()].some(Boolean)));
      const live = new Set(dots.map((d) => d.k));
      selected = new Set([...selected].filter((k) => live.has(k)));
      paint();
      list.scrollTop = pendingTop ?? top;
      pendingTop = null;
    }
    function paint() {
      for (const d of dots) d.dot.classList.toggle("ad-key-picked", selected.has(d.k));
      retime.hidden = !selected.size;
      retime.textContent = selected.size + " · " + tr("retime");
    }
    function clear() {
      if (selected.size) {
        selected.clear();
        paint();
      }
    }
    function outside(e) {
      if (!list.contains(e.target) && !bar.contains(e.target) && !e.target.closest("dialog.ad-confirm,#ad-player,#ad-props")) clear();
    }
    dialog.addEventListener("pointerdown", outside, true);
    function marquee(e) {
      if (e.button !== 0 || !e.isPrimary || e.target.closest(".ad-key,.ad-track-name")) return;
      const lane = e.target.closest(".ad-track")?.querySelector(".ad-lane");
      if (!lane || e.clientX < lane.getBoundingClientRect().left) return;
      if (e.target.closest(".ad-bar") && !e.shiftKey) return;
      e.preventDefault();
      const prev = e.shiftKey ? new Set(selected) : /* @__PURE__ */ new Set();
      let rect, items;
      const move = (m) => {
        if (!rect && Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < 4) return;
        if (!rect) {
          rect = text(dialog, "div", "", "ad-key-box");
          items = dots.filter((d) => !d.dot.closest("[hidden]") && !locked(d.item)).map((d) => [d, d.dot.getBoundingClientRect()]);
        }
        const x = Math.min(m.clientX, e.clientX), y = Math.min(m.clientY, e.clientY), w = Math.abs(m.clientX - e.clientX), h = Math.abs(m.clientY - e.clientY);
        Object.assign(rect.style, { left: x + "px", top: y + "px", width: w + "px", height: h + "px" });
        selected = new Set(prev);
        for (const [d, r] of items) if (r.left <= x + w && r.right >= x && r.top <= y + h && r.bottom >= y) selected.add(d.k);
        paint();
      };
      lane.setPointerCapture(e.pointerId);
      lane.onpointermove = move;
      lane.onlostpointercapture = () => {
        lane.onpointermove = null;
        if (rect) {
          rect.remove();
          lane.addEventListener("click", (ev) => ev.stopImmediatePropagation(), { capture: true, once: true });
          setTimeout(() => {
            if (lane.isConnected) tracks();
          }, 0);
        } else if (!e.shiftKey) clear();
      };
      if (e.shiftKey) e.stopPropagation();
    }
    list.addEventListener("pointerdown", marquee, true);
    const picks = () => dots.filter((d) => selected.has(d.k) && !locked(d.item));
    function shift(entries, delta, scale = 1, pivot = Math.min(...entries.map((d) => d.k.at)), apply = true) {
      const map = /* @__PURE__ */ new Map(), taken = /* @__PURE__ */ new Map();
      for (const d of entries) {
        const at = round(pivot + (d.k.at - pivot) * scale + delta);
        if (at < 0 || at > len() || !Number.isFinite(at) || scale <= 0) return false;
        if (!taken.has(d.frames)) taken.set(d.frames, new Set(d.frames.filter((f) => !selected.has(f)).map((k) => round(k.at))));
        const times = taken.get(d.frames);
        if (times.has(at)) return false;
        times.add(at);
        map.set(d, at);
      }
      if (apply) {
        for (const [d, t] of map) d.k.at = t;
        for (const frames of taken.keys()) frames.sort((a, b) => a.at - b.at);
        changed(true);
      } else for (const [d, t] of map) {
        d.dot.style.left = pct(t);
        d.dot.dataset.time = t.toFixed(2);
      }
      return true;
    }
    function editKeys() {
      const list2 = picks();
      if (!list2.length) return;
      const m = panel("retime"), first = Math.min(...list2.map((d) => d.k.at));
      const time = number(m, "at", first, len()), scale = number(m, "scale", 100, 1e4);
      scale.min = 1;
      scale.id = "ad-key-scale";
      scale.disabled = list2.length === 1;
      const note = text(m, "p", tr("hint"), "ad-note");
      const commands = text(m, "div", "", "ad-actions");
      for (const k of ["copy", "cut", "paste", "remove"]) {
        const action = button(commands, key(k), () => {
          m.close();
          shortcut(k);
        });
        action.disabled = k === "paste" && !clipboard;
      }
      button(commands, "common.cancel", () => m.close());
      button(commands, "common.confirm", () => {
        if (!time.reportValidity() || !scale.reportValidity()) return;
        if (shift(list2, +time.value - first, +scale.value / 100, first)) m.close();
        else note.textContent = tr("collision");
      }, true);
    }
    function paste() {
      const { selected: target, playhead, design, tab } = read(), copy = structuredClone(design);
      const single = new Set(clipboard.map((d) => d.key)).size === 1;
      const first = Math.min(...clipboard.map((d) => d.k.at));
      const from = clipboard[0].key;
      for (const d of clipboard) {
        const sound = String(d.key).startsWith("sound");
        const id = single && Number.isInteger(target) && Number.isInteger(from) ? target : d.key;
        const layer = sound ? S.audio(copy)[single && tab === "audio" ? S.sound() : +String(id).slice(5) || 0] : Number.isInteger(id) ? copy.layers[id] : copy[id] || copy.pieces[id];
        if (!layer || locked(layer) || d.path && M.get(layer, d.path) == null && !["anchorX", "anchorY", "distance", "groupScale"].includes(d.path)) return false;
        const frames = d.path ? (layer.tracks ||= {})[d.path] ||= [] : sound ? layer.envelope ||= [] : layer.frames;
        const at = round(playhead + d.k.at - first);
        if (!frames || at > len() || frames.length >= D.maxFrames || frames.some((k) => round(k.at) === at)) return false;
        frames.push({ ...structuredClone(d.k), at });
        frames.sort((a, b) => a.at - b.at);
      }
      try {
        api.commit(copy);
      } catch {
        return false;
      }
      clear();
      return true;
    }
    function shortcut(cmd) {
      const at = round(read().playhead);
      if (cmd === "workIn") {
        lo = Math.min(len() - 0.01, at);
        if (hi != null && hi <= lo) hi = null;
        tracks();
        return true;
      }
      if (cmd === "workOut") {
        hi = Math.max(0.01, at);
        if (lo >= hi) lo = 0;
        tracks();
        return true;
      }
      if (cmd === "marker") {
        marker();
        return true;
      }
      if (cmd === "zoomIn" || cmd === "zoomOut") {
        magnify(zoom * (cmd === "zoomIn" ? 2 : 0.5));
        return true;
      }
      if (cmd === "escape") clipboard = null;
      if (cmd === "paste" && clipboard) {
        if (!paste()) status(tr("collision"), true);
        return true;
      }
      if (!selected.size) return false;
      if (cmd === "escape") {
        clear();
        return true;
      }
      if (!["remove", "copy", "cut", "all", "clone"].includes(cmd)) return false;
      const chosen = picks();
      if (cmd === "all") {
        for (const d of dots) if (!locked(d.item) && !d.dot.closest("[hidden]")) selected.add(d.k);
        paint();
        return true;
      }
      if (!chosen.length) return true;
      if (cmd !== "remove") clipboard = chosen.map((d) => ({ key: d.key, path: d.path, k: structuredClone(d.k) }));
      if (cmd === "clone" && !paste()) status(tr("collision"), true);
      if (cmd === "remove" || cmd === "cut") {
        for (const d of chosen) {
          d.frames.splice(d.frames.indexOf(d.k), 1);
          if (!d.frames.length && d.path) delete d.item.tracks[d.path];
        }
        clear();
        changed(true);
      }
      return true;
    }
    function draw(lane, frames, item, id, path, title, choose, dense) {
      points.push(...frames);
      if (dense && frames.length) {
        const strip = text(lane, "canvas", "", "ad-key-strip");
        strip.width = 600;
        strip.height = 10;
        const ctx = strip.getContext("2d");
        stripColor ??= getComputedStyle(board).getPropertyValue("--text-dim");
        ctx.fillStyle = stripColor;
        for (const k of frames) ctx.fillRect(k.at * 600 / len(), 3, 2, 4);
        return;
      }
      for (const k of frames) {
        const dot = text(lane, "button", "", "ad-key");
        dot.type = "button";
        dot.title = title + " · " + k.at.toFixed(2) + " s";
        dot.setAttribute("aria-label", dot.title);
        dot.style.left = pct(k.at);
        const d = { dot, k, frames, item, key: id, path };
        dots.push(d);
        let dragged = false;
        dot.onclick = (e) => {
          e.stopPropagation();
          if (dragged) {
            dragged = false;
            return;
          }
          if (e.shiftKey || e.ctrlKey || e.metaKey) {
            if (selected.has(k)) selected.delete(k);
            else if (!locked(item)) selected.add(k);
            paint();
            return;
          }
          selected = new Set(locked(item) ? [] : [k]);
          choose();
          seek(k.at);
          paint();
        };
        dot.onpointerdown = (e) => {
          if (e.button !== 0 || locked(item) || !e.isPrimary) return;
          dragged = false;
          dot.setPointerCapture(e.pointerId);
          let group, delta = 0, scale = 1, pivot, ok = false;
          const width = lane.getBoundingClientRect().width;
          dot.onpointermove = (m) => {
            if (!dragged && Math.abs(m.clientX - e.clientX) < 3) return;
            if (!dragged) {
              dragged = true;
              if (!selected.has(k)) {
                if (!e.shiftKey) selected.clear();
                selected.add(k);
              }
              group = picks();
              paint();
              const times = group.map((d2) => d2.k.at), min = Math.min(...times), max = Math.max(...times);
              pivot = k.at === min ? max : min;
            }
            const target = magnet(k.at + (m.clientX - e.clientX) * len() / width, m, selected);
            if (e.altKey && pivot !== k.at) scale = (target - pivot) / (k.at - pivot);
            else delta = target - k.at;
            ok = shift(group, delta, scale, pivot, false);
            dot.classList.toggle("ad-collision", !ok);
          };
          dot.onpointercancel = () => {
            dragged = false;
            tracks();
          };
          dot.onlostpointercapture = () => {
            dot.onpointermove = null;
            if (!dragged) return;
            if (ok) {
              const at = round(pivot + (k.at - pivot) * scale + delta);
              shift(group, delta, scale, pivot);
              seek(at);
            } else {
              tracks();
              status(tr("collision"), true);
            }
          };
        };
      }
    }
    function row({ r, lane, item, frames, id, label: label2, choose, dense, audio, props }) {
      points.push(item.delay || 0, item.end || len());
      if (audio && item.enabled) waveform(lane, item);
      draw(lane, frames, item, id, null, label2.textContent, choose, dense);
      if (!props) return;
      const side = text(r, "div", "", "ad-track-name");
      r.prepend(side);
      const open = expanded.has(id) || read().tab === "animate" && read().selected === id && !collapsed.has(id);
      toggles.set(id, open);
      const toggle = text(side, "button", open ? "▾" : "▸");
      toggle.type = "button";
      toggle.className = "ad-expand";
      label2.title = label2.textContent;
      toggle.setAttribute("aria-expanded", String(open));
      toggle.title = tr("expand");
      toggle.setAttribute("aria-label", tr("expand") + " · " + label2.textContent);
      side.append(label2);
      toggle.onclick = () => {
        if (open) {
          expanded.delete(id);
          collapsed.add(id);
        } else {
          expanded.add(id);
          collapsed.delete(id);
        }
        tracks();
      };
      if (!open) return;
      const names = /* @__PURE__ */ new Set([...Object.keys(item.tracks || {}), "x", "y", "groupScale", "angle", "opacity"]);
      if (read().selected === id && read().tab === "animate") names.add(S.track());
      for (const path of names) {
        const list2 = item.tracks?.[path] || [];
        const title = path === "groupScale" ? api.t("alertDesign.signal.groupScale") : S.labelOf(item, path);
        const track = text(board, "div", "", "ad-track ad-subtrack");
        if (Number.isInteger(id)) track.dataset.custom = id;
        track.dataset.path = path;
        const name = text(track, "button", (list2.length ? "◆ " : "＋ ") + title);
        name.title = title;
        name.type = "button";
        const pick = () => {
          expanded.add(id);
          S.setTrack(path);
          api.property(id);
        };
        name.onclick = pick;
        const sub = text(track, "div", "", "ad-lane");
        sub.classList.toggle("current", read().selected === id && read().tab === "animate" && path === S.track());
        sub.onclick = (e) => {
          const box = sub.getBoundingClientRect();
          const at = magnet((e.clientX - box.left) / box.width * len(), e);
          clear();
          pick();
          seek(at);
        };
        draw(sub, list2, item, id, path, title, pick, dense && read().selected !== id);
      }
    }
    const collapsed = /* @__PURE__ */ new Set();
    async function waveform(lane, sound) {
      const id = Signals.inputId(doc(), sound), canvas = text(lane, "canvas", "", "ad-audio-wave");
      const duration = len(), frame = el("frame");
      const preset = frame.contentWindow?.VARS?.[doc().tier]?.[doc().variant];
      const rate = !sound.asset && !sound.source ? clamp((preset?.dur || duration) / duration, 0.25, 4) : 1;
      let wave = sound.wave?.id === id ? sound.wave : null;
      try {
        if (!wave) {
          if (!cache.has(id)) {
            const [tier, ix] = id.split(":");
            if (!sound.asset && !frame.contentWindow?.__alertStage) return;
            const url = sound.asset ? api.host.media(sound.asset) : new URL(frame.contentWindow.__alertStage.sfxBase(tier, +ix) + ".ogg", frame.src).href;
            if (cache.size >= 24) cache.delete(cache.keys().next().value);
            cache.set(id, fetch(url).then(async (res) => {
              if (!res.ok) return;
              const bytes = await res.arrayBuffer();
              if (bytes.byteLength > 32 * 1024 * 1024) return;
              return Signals.envelope(await new OfflineAudioContext(1, 1, 16e3).decodeAudioData(bytes));
            }).catch(() => null));
          }
          wave = await cache.get(id);
        }
        if (!canvas.isConnected || !wave) return;
        const ctx = canvas.getContext("2d");
        canvas.width = 1600;
        canvas.height = 24;
        ctx.fillStyle = getComputedStyle(canvas).color;
        for (let i = 0; i < canvas.width; i++) {
          const t = i * duration / canvas.width, local = (t - sound.delay) * rate + (sound.offset || 0);
          if (t < sound.delay || sound.end > sound.delay && t >= sound.end || !sound.loop && local >= wave.seconds) continue;
          const h = wave.data[Math.floor(local % wave.seconds * Signals.fps)] / 255 * 22;
          ctx.fillRect(i, 12 - h / 2, 1, h);
        }
      } catch {
        canvas.remove();
      }
    }
    function reset(view = {}) {
      selected.clear();
      collapsed.clear();
      expanded = new Set(view?.expanded || []);
      for (const id of view?.collapsed || []) collapsed.add(id);
      zoom = view?.zoom || 1;
      lo = view?.lo || 0;
      hi = view?.hi ?? null;
      pendingX = view?.scroll || 0;
      pendingTop = view?.top || 0;
      clipboard = null;
    }
    function capture() {
      return { zoom, lo, hi, expanded: [...expanded], collapsed: [...collapsed], scroll: list.scrollLeft, top: list.scrollTop };
    }
    function follow(time) {
      if (zoom === 1 || !axis) return;
      const x = axis.clientWidth * time / len(), w = list.clientWidth - axis.offsetLeft - 8;
      if (x < list.scrollLeft || x > list.scrollLeft + w) list.scrollLeft = Math.max(0, x - w * 0.15);
    }
    function destroy() {
      resize.disconnect();
      cache.clear();
      dialog.removeEventListener("pointerdown", outside, true);
      list.removeEventListener("pointerdown", marquee, true);
      list.removeEventListener("wheel", wheel);
      list.removeEventListener("scroll", scrolled);
    }
    return { begin, finish, range, magnet, row, clear, shortcut, reset, capture, destroy, follow, dropClipboard: () => {
      clipboard = null;
    } };
  }
  window.AlertTimeline = { create };
})();
