// js/fonts.js
(function() {
  "use strict";
  const empty = () => ({ fonts: [], aliases: /* @__PURE__ */ Object.create(null), assets: /* @__PURE__ */ Object.create(null) });
  let catalog = empty();
  function local(name) {
    if (window.parent !== window) {
      try {
        if (parent.location.origin === location.origin && parent.AlertDemoFonts) {
          return parent.AlertDemoFonts.local(name);
        }
      } catch (_) {
      }
    }
    return { names: [name, ...catalog.aliases[name] || []] };
  }
  window.AlertDemoFonts = { local };
  const picker = window.ElitesandFontPicker;
  if (!picker) return;
  const strings = {
    ask: ["讀取本機字型", "List local fonts", "端末のフォント", "기기 글꼴 찾기", "读取本机字体"],
    refresh: ["重新整理", "Refresh", "更新", "새로 고침", "刷新"],
    hint: [
      "只讀取名稱，系統字型檔會留在你的裝置。",
      "Only names are listed. System font files stay on this device.",
      "読み取るのは名前のみです。フォントファイルは端末に残ります。",
      "이름만 불러옵니다. 시스템 글꼴 파일은 기기에 남습니다.",
      "仅读取名称，系统字体文件保留在你的设备上。"
    ],
    unsupported: [
      "此瀏覽器無法列出本機字型。可使用內建字型或選取 TTF、WOFF2 檔。",
      "This browser cannot list local fonts. Use a built-in font or choose a TTF or WOFF2 file.",
      "このブラウザーでは端末のフォントを一覧表示できません。内蔵フォントか TTF・WOFF2 ファイルを選んでください。",
      "이 브라우저에서는 기기 글꼴을 나열할 수 없습니다. 내장 글꼴이나 TTF, WOFF2 파일을 선택하세요.",
      "此浏览器无法列出本机字体。可使用内置字体或选择 TTF、WOFF2 文件。"
    ],
    blocked: [
      "瀏覽器封鎖了本機字型。請在新分頁以 HTTPS 開啟，或直接選取字型檔。",
      "Local fonts are blocked. Open this page in a new HTTPS tab or choose a font file.",
      "端末のフォントへのアクセスが制限されています。新しいタブで HTTPS ページを開くか、フォントファイルを選んでください。",
      "기기 글꼴이 차단되었습니다. 새 탭에서 HTTPS로 열거나 글꼴 파일을 선택하세요.",
      "浏览器已阻止读取本机字体。请在新标签页中使用 HTTPS 打开，或直接选择字体文件。"
    ],
    denied: [
      "未取得本機字型權限。可在網站設定允許後重試，或直接選取字型檔。",
      "Font access was denied. Allow local fonts in site settings and retry, or choose a font file.",
      "フォントの読み取りが許可されていません。サイト設定で許可して再試行するか、フォントファイルを選んでください。",
      "글꼴 접근 권한이 없습니다. 사이트 설정에서 허용 후 다시 시도하거나 글꼴 파일을 선택하세요.",
      "未获得本机字体权限。可在网站设置中允许后重试，或直接选择字体文件。"
    ],
    none: [
      "找不到可用的本機字型。請確認權限，或使用內建字型或字型檔。",
      "No local fonts were found. Check permissions, use a built-in font or choose a font file.",
      "端末に使えるフォントが見つかりません。権限を確認するか、内蔵フォントやファイルを選んでください。",
      "사용 가능한 기기 글꼴이 없습니다. 권한을 확인하거나 내장 글꼴 또는 글꼴 파일을 선택하세요.",
      "找不到可用的本机字体。请确认权限，或使用内置字体或字体文件。"
    ],
    failed: [
      "無法讀取字型清單。請在此分頁重試，或直接選取字型檔。",
      "Could not read the font list. Retry in this tab or choose a font file.",
      "フォント一覧を読み取れません。このタブで再試行するか、フォントファイルを選んでください。",
      "글꼴 목록을 불러올 수 없습니다. 이 탭에서 다시 시도하거나 글꼴 파일을 선택하세요.",
      "无法读取字体列表。请在此标签页重试，或直接选择字体文件。"
    ]
  };
  function message(key) {
    const lang = window.I18n?.current() || document.documentElement.lang;
    const i = ["zh-TW", "en", "ja", "ko", "zh-CN"].indexOf(lang);
    return strings[key][i < 0 ? 0 : i];
  }
  function clean(value) {
    return typeof value === "string" && value.length <= 256 && !/[\x00-\x1f\x7f]/.test(value) ? value.trim() : "";
  }
  function collect(rows) {
    const next = empty();
    for (const row of rows) {
      const name = clean(row.family);
      if (!name) continue;
      if (!next.aliases[name]) {
        if (next.fonts.length >= 2e4) break;
        next.fonts.push(name);
        next.aliases[name] = [];
      }
      const aliases = next.aliases[name];
      for (const value of [row.fullName, row.postscriptName]) {
        const alias = clean(value);
        if (!alias || alias === name || aliases.includes(alias)) continue;
        if (/^(regular|normal|book)$/i.test(row.style)) aliases.unshift(alias);
        else aliases.push(alias);
        if (aliases.length > 16) aliases.pop();
      }
    }
    next.fonts.sort(new Intl.Collator(void 0, { sensitivity: "base", numeric: true }).compare);
    return next;
  }
  const listeners = /* @__PURE__ */ new Set(), attach = picker.attach;
  picker.get = picker.refresh = async () => catalog;
  picker.subscribe = (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  picker.attach = function(select, placeholder, onRefresh, onOpen) {
    const unavailable = !window.isSecureContext ? "blocked" : typeof window.queryLocalFonts !== "function" ? "unsupported" : "";
    let trusted = false, notice = unavailable || "hint";
    const menu = attach(select, placeholder, async () => {
      if (!trusted || unavailable) return;
      trusted = false;
      notice = "";
      translate();
      try {
        catalog = collect(await window.queryLocalFonts());
        if (!catalog.fonts.length) notice = "none";
      } catch (error) {
        catalog = empty();
        notice = error?.name === "NotAllowedError" ? "denied" : error?.name === "SecurityError" ? "blocked" : "failed";
      }
      translate();
      for (const listener of listeners) listener(catalog);
      await onRefresh?.();
    }, onOpen);
    const popup = select.nextElementSibling.querySelector(".font-picker-popup");
    const button = popup.querySelector(".font-picker-toolbar button");
    const note = document.createElement("div");
    note.className = "font-picker-status";
    note.id = select.id + "-local-font-notice";
    note.setAttribute("role", "status");
    note.setAttribute("data-i18n-skip", "");
    popup.append(note);
    button.hidden = Boolean(unavailable);
    button.setAttribute("aria-describedby", note.id);
    button.setAttribute("data-i18n-skip", "");
    button.addEventListener("click", (event) => {
      trusted = event.isTrusted;
    }, true);
    function translate() {
      button.textContent = message(catalog.fonts.length ? "refresh" : "ask");
      button.title = message("hint");
      note.hidden = !notice;
      note.textContent = notice ? message(notice) : "";
    }
    window.addEventListener("i18n:change", translate);
    translate();
    return menu;
  };
})();

;
// alert-show/design-pieces.js
(function() {
  "use strict";
  const D = window.AlertDesign;
  const F = window.AlertFonts;
  function filters(l, p) {
    const list = [];
    if (p.fx === "cycle" || p.fx === "rainbow" && l.type !== "text" || p.fx === "tint" && l.type !== "text") {
      let degrees = p.cycle * 360;
      if (p.fx === "tint") {
        const [r, g, b] = [1, 3, 5].map((i) => parseInt(p.tone.slice(i, i + 2), 16));
        degrees = Math.atan2(Math.sqrt(3) * (g - b), 2 * r - g - b) * 180 / Math.PI;
        if (r === g && g === b) list.push("grayscale(1)", "brightness(" + r / 180 + ")");
      }
      if (!list.length) list.push("brightness(.76)", "sepia(1)", "saturate(7)", "hue-rotate(" + (degrees - 42) + "deg)");
    }
    if (p.hue) list.push("hue-rotate(" + p.hue + "deg)");
    if (l.brightness != null && l.brightness !== 100) list.push("brightness(" + l.brightness + "%)");
    if (l.saturation != null && l.saturation !== 100) list.push("saturate(" + l.saturation + "%)");
    if (l.glow && (l.effect !== "art" || l.icon === "custom")) {
      const col = l.glowCycle ? "hsl(" + Math.round(p.cycle * 360) + ",100%,62%)" : l.glowColor;
      const r = l.glow / 2;
      list.push(
        "drop-shadow(" + r + "px 0 0 " + col + ")",
        "drop-shadow(-" + r + "px 0 0 " + col + ")",
        "drop-shadow(0 0 " + r + "px " + col + ")"
      );
    }
    return list.join(" ");
  }
  const finishes = {
    gold: [
      [0, "#fff5ac"],
      [0.18, "#fffef4"],
      [0.43, "#ffd45d"],
      [0.49, "#fff3a7"],
      [0.51, "#d67b13"],
      [0.72, "#ffb429"],
      [0.92, "#ffe875"],
      [1, "#fff7c0"]
    ],
    ice: [
      [0, "#a4e9ff"],
      [0.22, "#f3fdff"],
      [0.47, "#fff"],
      [0.51, "#9be7ff"],
      [0.78, "#43b9ff"],
      [1, "#c2f6ff"]
    ],
    prism: [0, 35, 58, 130, 195, 270, 320].map((h, i) => [i / 6, "hsl(" + h + ",100%," + (i === 2 ? 58 : 60) + "%)"])
  };
  let segmenter;
  function graphemes(s) {
    if (typeof Intl.Segmenter !== "function") return Array.from(s);
    segmenter ||= new Intl.Segmenter(void 0, { granularity: "grapheme" });
    return Array.from(segmenter.segment(s), (item) => item.segment);
  }
  function sprite(layer, values, text = layer.text) {
    const out = document.createElement("canvas");
    const c = out.getContext("2d");
    let l = layer, family, depth, dx, rim, stroke, inset, width, layoutKey, boxKey, glyphCount;
    const extent = { w: l.w, h: l.h };
    let source, layout, previous, attached, counters, x0, y0, rw, rh, pad, tokens, tokenKey;
    function metrics() {
      return [
        l.w,
        l.h,
        Math.round(l.size),
        l.nameSize,
        l.weight,
        l.spacing,
        l.leading,
        l.align,
        l.autoFit,
        l.wrap,
        l.outline,
        l.rim,
        l.depth,
        l.font,
        l.systemFont,
        l.systemFontId,
        l.fontAsset,
        !!l.letters,
        l.countUp > 0
      ].join("/");
    }
    function tokenize(template) {
      const pattern = l.countUp > 0 ? /(\{(?:name|viewers|count|months)\})/g : /(\{name\})/g;
      return template.split(pattern).flatMap((part) => {
        const name = part === "{name}";
        const key = l.countUp > 0 && /^\{(viewers|count|months)\}$/.test(part) ? part.slice(1, -1) : "";
        if (key && Number.isInteger(values[key]) && values[key] > 1) {
          return [{ key, text: String(values[key]), name: false }];
        }
        const s = name ? values.name || "" : D.expand(part, values);
        const chunks = l.letters ? graphemes(s) : l.wrap ? Array.from(s) : s.split(/(\n)/);
        return chunks.map((text2) => ({ name, text: text2 }));
      });
    }
    function typeset(template) {
      const signature = [l.wrap, !!l.letters, l.countUp > 0].join("/");
      if (template !== source || tokenKey !== signature) {
        tokenKey = signature;
        tokens = tokenize(template);
      }
      source = template;
      layoutKey = metrics();
      family = F.family(layer);
      depth = l.depth || 0;
      dx = depth * 0.65;
      rim = l.rim || 0;
      stroke = l.outline + rim * 2;
      inset = stroke / 2 + 1;
      width = Math.max(1, l.w - inset * 2 - dx);
      c.letterSpacing = l.spacing + "px";
      function measure(size) {
        const rows = [];
        const widths = l.letters && /* @__PURE__ */ new Map();
        let digits, lastFont;
        function row() {
          rows.push({ runs: [], width: 0, limit: 0, height: size });
        }
        row();
        for (const { text: text2, name, key } of tokens) {
          if (text2 === "\n") {
            row();
            continue;
          }
          const height = size * (name ? l.nameSize / 100 : 1);
          const font = F.weight(layer) + " " + height + "px " + family;
          if (lastFont !== font) {
            c.font = font;
            lastFont = font;
          }
          const cacheKey = widths && (name ? "n" : "g") + text2;
          let advance = widths?.get(cacheKey);
          if (advance === void 0) {
            advance = c.measureText(text2).width;
            widths?.set(cacheKey, advance);
          }
          if (key && !digits) digits = Array.from("0123456789", (ch) => c.measureText(ch).width);
          const limit = key ? Math.max(advance, Math.max(...digits) * text2.length) : advance;
          const last = rows.at(-1);
          if (l.wrap && last.limit && last.limit + limit > width) row();
          const line = rows.at(-1);
          line.runs.push({ text: text2, font, name, advance, height, key, full: advance });
          line.width += advance;
          line.limit += limit;
          line.height = Math.max(line.height, height);
        }
        const h = rows.reduce((sum, line) => sum + line.height * l.leading, 0);
        return { rows, h, digits, fits: h + depth <= l.h - inset * 2 && rows.every((line) => line.limit <= width) };
      }
      let lo = l.autoFit ? 1 : Math.round(l.size), hi = Math.round(l.size);
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (measure(mid).fits) lo = mid;
        else hi = mid - 1;
      }
      layout = measure(lo);
      counters = [];
      for (const line of layout.rows) for (const run of line.runs) {
        run.bold = F.embolden(layer, run.height);
        if (run.key) counters.push({ line, run });
      }
      layout.em = lo * Math.max(1, l.nameSize / 100);
      surface(true);
    }
    function surface(force) {
      const a = l.letters;
      const extraSize = a ? layout.em * (Math.max(1, a.zoom / 100) - 1 + (a.spin || a.bend ? 0.65 : 0)) : 0;
      const px = a ? Math.ceil((Math.abs(a.fromX) + extraSize) / 32) * 32 : 0;
      const py = a ? Math.ceil((Math.abs(a.fromY) + a.wave + Math.abs(a.bend) + extraSize) / 32) * 32 : 0;
      const key = [px, py, l.shadow].join("/");
      if (!force && key === boxKey) return;
      boxKey = key;
      const total = layout.h + depth + rim * 2;
      extent.h = Math.max(l.h, total);
      pad = Math.ceil(inset + l.shadow * 2 + layout.em * 0.23 + 6);
      const extra = Math.max(0, ...layout.rows.map((row) => row.limit - width));
      x0 = -pad - px - (l.align === "right" ? extra : l.align === "center" ? extra / 2 : 0);
      y0 = -pad - py - Math.max(0, total - l.h) / 2;
      rw = l.w + extra + (pad + px) * 2;
      rh = extent.h + 2 * (pad + py);
      const scale = Math.min(1, 3072 / rw, 1536 / rh);
      const w = Math.ceil(rw * scale), h = Math.ceil(rh * scale);
      if (out.width !== w) out.width = w;
      if (out.height !== h) out.height = h;
      c.setTransform(scale, 0, 0, scale, -x0 * scale, -y0 * scale);
      c.textBaseline = "middle";
      c.lineJoin = "round";
      c.letterSpacing = l.spacing + "px";
      if (attached) positionCanvas();
      previous = null;
    }
    function positionCanvas() {
      Object.assign(out.style, {
        position: "absolute",
        left: x0 + "px",
        top: y0 + "px",
        width: rw + "px",
        height: rh + "px"
      });
    }
    function updateText(p, changed) {
      let progress = 0;
      if (counters.length) {
        const keyed = Number.isFinite(p.counter);
        const k = Math.max(0, Math.min(1, keyed ? p.counter / 100 : (p.elapsed || 0) / l.countUp));
        progress = keyed || !l.countCurve || l.countCurve === "linear" ? k : Math.max(0, Math.min(1, D.ease(l.countCurve, k)));
      }
      let vars;
      for (const { line, run } of counters) {
        const target = values[run.key], n = 1 + Math.floor((target - 1) * progress);
        if (run.n !== n) {
          run.n = n;
          run.text = String(n);
          const advance = n === target ? run.full : Array.from(run.text).reduce((w, d) => w + layout.digits[d], 0);
          line.width += advance - run.advance;
          run.advance = advance;
          changed = true;
        }
      }
      if (!changed) return false;
      if (counters.length) {
        vars = { ...values };
        for (const { run } of counters) vars[run.key] = run.n;
      }
      out.textContent = D.expand(source, vars || values);
      extent.w = l.w + Math.max(0, ...layout.rows.map((row) => row.width - width));
      let y = (l.h - depth - layout.h) / 2;
      glyphCount = 0;
      for (const line of layout.rows) {
        let x = l.align === "left" ? inset : l.align === "right" ? l.w - dx - inset - line.width : (l.w - dx - line.width) / 2;
        const left = x;
        for (const run of line.runs) {
          run.x = x;
          x += run.advance;
        }
        line.cy = y + line.height * l.leading / 2;
        if (l.letters) {
          line.glyphs = [];
          for (const run of line.runs) {
            if (!run.text.trim()) continue;
            if (!run.key) line.glyphs.push(run);
            else {
              let at = run.x;
              for (const digit of run.text) {
                const advance = layout.digits[digit];
                line.glyphs.push({ ...run, text: digit, advance, x: at });
                at += advance;
              }
            }
          }
          for (const g of line.glyphs) {
            g.index = glyphCount++;
            g.cx = g.x + g.advance / 2;
            g.u = Math.min(1, Math.max(-1, 2 * (g.cx - left) / Math.max(1, line.width) - 1));
          }
        }
        y += line.height * l.leading;
      }
      return true;
    }
    function transform(run, cy) {
      const m = run.motion;
      if (!m.opacity || !m.scale) return false;
      c.save();
      c.globalAlpha *= m.opacity;
      c.translate(run.cx + m.x, cy + m.y);
      if (m.angle) c.rotate(m.angle);
      c.scale(m.scale, m.scale);
      c.translate(-run.cx, -cy);
      return true;
    }
    function edge(offset, width2, color) {
      c.strokeStyle = color;
      for (const line of layout.rows) for (const run of line.glyphs || line.runs) {
        if (run.motion && !transform(run, line.cy)) continue;
        c.font = run.font;
        c.lineWidth = width2 + (rim ? run.bold : 0);
        c.strokeText(run.text, run.x + offset * 0.65, line.cy + offset);
        if (run.motion) c.restore();
      }
      c.shadowColor = "transparent";
    }
    function draw(p = {}, base = text) {
      l = p.style || layer;
      const template = p.caption || base;
      const changed = source !== template || metrics() !== layoutKey;
      if (changed) typeset(template);
      else surface(false);
      const color = p.fx === "tint" ? p.tone || l.tone || l.color : p.fx === "rainbow" ? Math.round((p.cycle || 0) * 90) : "";
      const finish = p.face || l.finish;
      const refresh = updateText(p, changed);
      const a = l.letters, time = p.elapsed || 0;
      const moving = a && (a.wave && a.frequency || a.progress < 0 && time < a.start + a.duration + a.stagger * Math.max(0, glyphCount - 1));
      const paintKey = [
        finish,
        color,
        l.color,
        l.accent,
        l.stroke,
        moving ? time : "",
        a && JSON.stringify(a),
        l.gradient && JSON.stringify(l.gradient)
      ].join(":");
      if (!refresh && previous === paintKey) return;
      previous = paintKey;
      if (a) for (const line of layout.rows) for (const run of line.glyphs) {
        run.motion = window.AlertLook.letter(a, time, run.index, glyphCount, run.u, line.width, D.ease);
      }
      c.clearRect(x0, y0, rw + 1, rh + 1);
      let gradient;
      if (p.fx === "rainbow" && finish !== "prism") {
        const start = a ? (l.w - extent.w) / 2 : x0 + pad;
        gradient = c.createLinearGradient(start, 0, a ? start + extent.w : x0 + rw - pad, 0);
        for (let i = 0; i <= 10; i++) gradient.addColorStop(i / 10, "hsl(" + (i * 36 + color * 4) + ",96%,67%)");
      } else if (l.gradient && p.fx !== "tint" && p.fx !== "rainbow" && (!p.face || p.face === l.finish)) {
        const left = l.align === "left" ? 0 : l.align === "right" ? l.w - extent.w : (l.w - extent.w) / 2;
        gradient = window.AlertLook.gradient(c, l.gradient, left, (l.h - layout.h) / 2, extent.w, layout.h);
      }
      const stops = !gradient && p.fx !== "tint" && finishes[finish];
      const shadow = l.shadow ? "rgba(0,0,0,.85)" : "transparent";
      c.shadowColor = shadow;
      c.shadowOffsetY = 4;
      c.shadowBlur = l.shadow;
      const layered = depth > 0 || rim > 0;
      if (layered) {
        const steps = Math.min(16, Math.ceil(depth / Math.max(1, Math.min(4, stroke / 3))));
        for (let i = steps; i > 0; i--) edge(depth * i / steps, Math.max(2 * depth / steps, stroke), l.stroke);
        if (l.outline) edge(0, stroke, l.stroke);
        if (rim) edge(0, rim * 2, "#ffffff");
      } else {
        c.lineWidth = l.outline;
        c.strokeStyle = l.stroke;
      }
      for (const line of layout.rows) {
        const cy = line.cy;
        let face, lastHeight;
        for (const run of line.glyphs || line.runs) {
          if (run.motion && !transform(run, cy)) continue;
          const x = run.x;
          c.font = run.font;
          if (!layered) {
            c.shadowColor = shadow;
            if (l.outline) {
              c.strokeText(run.text, x, cy);
              c.shadowColor = "transparent";
            }
          }
          if (stops && run.height !== lastHeight) {
            lastHeight = run.height;
            face = c.createLinearGradient(0, cy - run.height * 0.44, 0, cy + run.height * 0.44);
            for (const [at, tone] of stops) {
              face.addColorStop(at, p.fx === "rainbow" ? "hsl(" + (at * 320 + color * 4) + ",100%,60%)" : tone);
            }
          }
          c.fillStyle = gradient || face || color || (run.name ? l.accent : l.color);
          if (run.bold) {
            c.save();
            c.strokeStyle = c.fillStyle;
            c.lineWidth = run.bold;
            c.strokeText(run.text, x, cy);
            c.restore();
            c.shadowColor = "transparent";
          }
          c.fillText(run.text, x, cy);
          if (run.motion) c.restore();
        }
      }
    }
    function paint(ctx, x, y, w, h, p, base) {
      draw(p, base);
      const sx = w / l.w, sy = h / l.h;
      ctx.drawImage(out, x - w / 2 + x0 * sx, y - h / 2 + y0 * sy, rw * sx, rh * sy);
    }
    typeset(text);
    updateText({}, true);
    paint.extent = extent;
    paint.attach = (box) => {
      attached = true;
      positionCanvas();
      box.replaceChildren(out);
      return { draw, extent };
    };
    return paint;
  }
  function rect(ctx, x, y, w, h) {
    const m = ctx.getTransform();
    const cx = m.a * x + m.c * y + m.e, cy = m.b * x + m.d * y + m.f;
    const rx = (Math.abs(m.a * w) + Math.abs(m.c * h)) / 2;
    const ry = (Math.abs(m.b * w) + Math.abs(m.d * h)) / 2;
    if (!(rx > 1 && ry > 1 && cx + rx > 0 && cx - rx < 1920 && cy + ry > 0 && cy - ry < 1080)) return null;
    return {
      left: Math.max(0, cx - rx),
      right: Math.min(1920, cx + rx),
      top: Math.max(0, cy - ry),
      bottom: Math.min(1080, cy + ry)
    };
  }
  function union(a, b) {
    if (!a) return b;
    return {
      left: Math.min(a.left, b.left),
      top: Math.min(a.top, b.top),
      right: Math.max(a.right, b.right),
      bottom: Math.max(a.bottom, b.bottom)
    };
  }
  function bounds(raw) {
    const out = {};
    for (const [key, b] of Object.entries(raw)) {
      out[key] = {
        x: Math.round((b.left + b.right) / 2),
        y: Math.round((b.top + b.bottom) / 2),
        w: Math.max(12, Math.round(b.right - b.left)),
        h: Math.max(12, Math.round(b.bottom - b.top))
      };
    }
    return out;
  }
  function create(design, values, positionAt, still) {
    const art = /* @__PURE__ */ new Map();
    let time, measuring, boxes, references, labels = {};
    function textArt(part) {
      let draw;
      return (ctx, x, y, w, h, pos, original) => {
        let text = part.originalText && original ? original : part.text;
        if (original && part.originalText && values.name && !text.includes("{name}")) text = text.replace(values.name, "{name}");
        if (!draw) draw = sprite(part, values, pos.caption || text);
        draw(ctx, x, y, w, h, pos, text);
        if (still) art.get(part).extent = draw.extent;
      };
    }
    const seen = /* @__PURE__ */ new Set();
    function painter(ctx, key, x, y, w, h, paint) {
      if (still) {
        const b = rect(ctx, x, y, w, h);
        if (b) boxes[key] = union(boxes[key], b);
      }
      const part = design.pieces[key];
      if (measuring || !part || seen.has(key)) return paint();
      const pos = positionAt(part, time, design.duration);
      if (!pos) return;
      const { ref } = part, image = art.get(part);
      const filter = filters(part, pos);
      const changed = pos.angle || pos.x !== ref.x || pos.y !== ref.y || part.w !== ref.w || part.h !== ref.h || pos.alpha !== 1 || pos.scale !== 1 || part.flipX || part.flipY || filter;
      if (!image && !changed) return paint();
      const m = ctx.getTransform();
      ctx.save();
      seen.add(key);
      try {
        ctx.setTransform(1, 0, 0, 1, pos.x, pos.y);
        ctx.rotate((pos.angle || 0) * Math.PI / 180);
        ctx.scale((part.flipX ? -1 : 1) * pos.scale * part.w / ref.w, (part.flipY ? -1 : 1) * pos.scale * part.h / ref.h);
        ctx.translate(-ref.x, -ref.y);
        ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f);
        const fx = (pos.alpha < 1 ? "opacity(" + pos.alpha + ") " : "") + filter;
        if (fx) ctx.filter = (ctx.filter === "none" ? "" : ctx.filter + " ") + fx;
        if (!image) return paint();
        if (typeof image === "function") return image(ctx, x, y, w, h, pos, labels[key]);
        const iw = image.videoWidth || image.naturalWidth || image.width, ih = image.videoHeight || image.naturalHeight || image.height;
        if (!iw || !ih) return;
        if (part.lock && part.type !== "text") {
          const s = Math.min(w / iw, h / ih);
          w = iw * s;
          h = ih * s;
        }
        ctx.drawImage(image, x - w / 2, y - h / 2, w, h);
      } finally {
        seen.delete(key);
        ctx.restore();
      }
    }
    painter.label = (key, text) => {
      labels[key] = String(text);
    };
    painter.changed = (key) => !!design.pieces[key];
    painter.replaced = (key) => art.has(design.pieces[key]);
    painter.measuring = () => measuring;
    function render(draw, t, phase, original, inspect) {
      time = t;
      boxes = {};
      labels = {};
      const prev = window.alertPiecePainter;
      if (still || Object.keys(design.pieces).length) window.alertPiecePainter = painter;
      try {
        if (still && inspect && !references) {
          references = {};
          measuring = true;
          const samples = [0.8, 0.6, 0.36, 0.51, 0.18, 0.91, 0.24, 0.06];
          if (design.tier === "r4" && design.variant < 2) samples.push(0.03, 0.445, 0.412, 0.115);
          for (const at of samples) {
            boxes = {};
            draw(at * original);
            for (const [key, box] of Object.entries(bounds(boxes))) {
              if (!references[key]) references[key] = { ...box, at };
            }
          }
          measuring = false;
          boxes = {};
          labels = {};
        }
        draw(Math.min(original - 1e-3, phase * original));
      } finally {
        measuring = false;
        window.alertPiecePainter = prev;
      }
    }
    return {
      render,
      set: (part, element) => art.set(part, element),
      text: (part) => art.set(part, textArt(part)),
      card: (part) => art.get(part),
      extent: (part) => art.get(part)?.extent,
      info: () => ({ boxes: bounds(boxes || {}), references, labels })
    };
  }
  async function animation(data, type, motion, onStop, fail) {
    const decoder = new ImageDecoder({ data, type, preferAnimation: true });
    let next, stopped = false;
    function stop() {
      if (stopped) return;
      stopped = true;
      next?.close();
      next = null;
      decoder.close();
    }
    onStop(stop);
    try {
      let paint = function(frame) {
        try {
          ctx.drawImage(frame, 0, 0);
          canvas.alertFrame++;
          due += Math.max(0.01, (frame.duration || 1e5) / 1e6);
        } finally {
          frame.close();
        }
        if (++index >= cycles * frameCount) {
          stop();
          return;
        }
        decoder.decode({ frameIndex: index % frameCount }).then(({ image: image2 }) => {
          if (stopped) image2.close();
          else next = image2;
        }).catch((error) => {
          if (!stopped) {
            stop();
            fail(error);
          }
        });
      };
      await decoder.tracks.ready;
      const track = decoder.tracks.selectedTrack;
      if (!track?.animated || track.frameCount < 2) {
        stop();
        return null;
      }
      const { frameCount, repetitionCount } = track;
      const { image } = await decoder.decode({ frameIndex: 0 });
      if (stopped) {
        image.close();
        return null;
      }
      const canvas = document.createElement("canvas");
      canvas.width = image.displayWidth;
      canvas.height = image.displayHeight;
      canvas.alertFrame = 0;
      const ctx = canvas.getContext("2d");
      ctx.globalCompositeOperation = "copy";
      const cycles = motion.loop ? Infinity : motion.repeat > 1 ? motion.repeat : (repetitionCount || 0) + 1;
      let index = 0, due = 0;
      paint(image);
      return { canvas, tick(t) {
        if (next && (t - motion.delay) * motion.speed >= due) {
          const frame = next;
          next = null;
          paint(frame);
        }
      } };
    } catch (error) {
      stop();
      throw error;
    }
  }
  window.AlertPieces = { create, animation, filters, sprite };
})();

;
// js/alert-geometry.js
(function(factory) {
  "use strict";
  if (typeof module !== "undefined" && module.exports) module.exports = factory();
  else window.AlertGeometry = factory();
})(function() {
  "use strict";
  const EPS = 1e-8;
  function points(l) {
    if (l.shape === "poly" && Array.isArray(l.points) && l.points.length >= 3 && l.points.length <= 20 && l.points.every((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]))) {
      return l.points.map(([x, y]) => [x, y]);
    }
    if (l.shape === "panel" || l.shape === "slant") {
      const a = l.slant || 0, b = l.slantRight || 0;
      return [
        [Math.max(0, -a), 0],
        [100 - Math.max(0, b), 0],
        [100 + Math.min(0, b), 100],
        [Math.max(0, a), 100]
      ];
    }
    return [[0, 0], [100, 0], [100, 100], [0, 100]];
  }
  function clip(l) {
    if (l.shape === "none") return "none";
    if (l.shape === "ellipse") return "ellipse(50% 50% at 50% 50%)";
    if (l.shape === "scope") return "circle(closest-side at 50% 50%)";
    if (l.shape === "panel" || l.shape === "slant" || l.shape === "poly") {
      const rule = l.shape === "poly" ? "evenodd, " : "";
      return "polygon(" + rule + points(l).map(([x, y]) => x + "% " + y + "%").join(", ") + ")";
    }
    return "inset(0)";
  }
  function contains(l, u, v) {
    const { w, h } = l;
    if (!(w > 0 && h > 0 && Math.abs(u) <= w / 2 + EPS && Math.abs(v) <= h / 2 + EPS)) return false;
    if (l.shape === "scope") return Math.hypot(u, v) <= Math.min(w, h) / 2 + EPS;
    if (l.shape === "ellipse") return Math.hypot(u / w, v / h) <= 0.5 + EPS;
    if (l.shape !== "panel" && l.shape !== "slant" && l.shape !== "poly") return true;
    const x = (u / w + 0.5) * 100, y = (v / h + 0.5) * 100;
    const vertices = points(l);
    let inside = false;
    for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
      const [ax, ay] = vertices[j], [bx, by] = vertices[i];
      const dx = bx - ax, dy = by - ay;
      if (Math.abs((x - ax) * dy - (y - ay) * dx) <= EPS * Math.hypot(dx, dy) && x >= Math.min(ax, bx) - EPS && x <= Math.max(ax, bx) + EPS && y >= Math.min(ay, by) - EPS && y <= Math.max(ay, by) + EPS) return true;
      if (ay > y !== by > y && x < ax + dx * (y - ay) / dy) inside = !inside;
    }
    return inside;
  }
  function axes(parent) {
    const a = (parent.angle || 0) * Math.PI / 180;
    return {
      c: Math.cos(a),
      s: Math.sin(a),
      scale: parent.scale ?? 1,
      fx: parent.flipX ? -1 : 1,
      fy: parent.flipY ? -1 : 1
    };
  }
  function world(box, parent) {
    if (!parent) return { ...box };
    const { c, s, scale, fx, fy } = axes(parent);
    const dx = (box.x - parent.w / 2) * scale * fx, dy = (box.y - parent.h / 2) * scale * fy;
    return {
      ...box,
      x: parent.x + dx * c - dy * s,
      y: parent.y + dx * s + dy * c,
      w: box.w * scale,
      h: box.h * scale,
      angle: (parent.angle || 0) + fx * fy * (box.angle || 0),
      flipX: !!box.flipX !== !!parent.flipX,
      flipY: !!box.flipY !== !!parent.flipY
    };
  }
  function vector(dx, dy, parent) {
    if (!parent) return { x: dx, y: dy };
    const { c, s, scale, fx, fy } = axes(parent);
    if (!scale) return { x: 0, y: 0 };
    return { x: (dx * c + dy * s) * fx / scale, y: (dy * c - dx * s) * fy / scale };
  }
  function inverse(x, y, parent) {
    if (!parent) return { x, y };
    const shift = vector(x - parent.x, y - parent.y, parent);
    return { x: shift.x + parent.w / 2, y: shift.y + parent.h / 2 };
  }
  return { points, clip, contains, world, inverse, vector };
});

;
// alert-show/design-graphics.js
(function() {
  "use strict";
  const D = window.AlertDesign, G = window.AlertGeometry;
  const TAU = 2 * Math.PI;
  function outline(l) {
    const path = new Path2D(), x = l.w / 2, y = l.h / 2;
    if (l.shape === "ellipse") path.ellipse(x, y, x, y, 0, 0, TAU);
    else if (l.shape === "scope") path.arc(x, y, Math.min(x, y), 0, TAU);
    else if (l.shape === "panel" || l.shape === "slant" || l.shape === "poly") {
      G.points(l).forEach(([a, b], i) => {
        if (i) path.lineTo(l.w * a / 100, l.h * b / 100);
        else path.moveTo(l.w * a / 100, l.h * b / 100);
      });
      path.closePath();
    } else path.rect(0, 0, l.w, l.h);
    return path;
  }
  function vertical(ctx, height, ...colors) {
    if (colors.every((c) => c === colors[0])) return colors[0];
    const gradient = ctx.createLinearGradient(0, 0, 0, height);
    colors.forEach((c, i) => gradient.addColorStop(i / (colors.length - 1), c));
    return gradient;
  }
  function fill(ctx, l, ...colors) {
    return l.gradient ? window.AlertLook.gradient(ctx, l.gradient, 0, 0, l.w, l.h) : vertical(ctx, l.h, ...colors);
  }
  function clipBounds(ctx, l) {
    const box = new Path2D();
    box.rect(0, 0, l.w, l.h);
    ctx.clip(box);
  }
  function rim(ctx, l, path) {
    const b = Math.min(l.border, l.w / 2, l.h / 2);
    if (!b || l.shape === "none") return;
    path ||= outline(l);
    ctx.save();
    clipBounds(ctx, l);
    ctx.clip(path, l.shape === "poly" ? "evenodd" : "nonzero");
    ctx.lineJoin = "miter";
    function stroke(width, color) {
      ctx.lineWidth = 2 * width;
      ctx.strokeStyle = color;
      ctx.stroke(path);
    }
    stroke(b, l.edge);
    if (l.shape === "panel") {
      stroke(b * 16 / 22, "#ffffff");
      stroke(b * 6 / 22, l.edge);
    } else if (l.shape === "scope") {
      const r = Math.min(l.w, l.h) / 2;
      const gold = ctx.createLinearGradient(0, l.h / 2 - r, 0, l.h / 2 + r);
      gold.addColorStop(0, "#fff2a0");
      gold.addColorStop(1, "#c87a00");
      stroke(b * 27 / 34, gold);
      stroke(b * 7 / 34, l.edge);
      ctx.translate(l.w / 2, l.h / 2);
      const ticks = new Path2D(), inner = r - b;
      for (let i = 0; i < 4; i++) {
        const x = Math.cos(i * TAU / 4), y = Math.sin(i * TAU / 4);
        ticks.moveTo(inner * x, inner * y);
        ticks.lineTo(inner * x * 0.82, inner * y * 0.82);
      }
      ctx.globalAlpha *= 0.72;
      ctx.lineWidth = Math.max(1, r * 3 / 427);
      ctx.strokeStyle = l.edge;
      ctx.stroke(ticks);
    }
    ctx.restore();
  }
  function ink(ctx, l, t, top, bottom) {
    if (!l.multi) return l.ink;
    const gradient = ctx.createLinearGradient(0, top, 0, bottom);
    const hues = [0, 35, 58, 130, 195, 270, 320];
    hues.forEach((h, i) => gradient.addColorStop(i / 6, "hsl(" + (h + t * 60) % 360 + ",100%," + (i === 2 ? 58 : 60) + "%)"));
    return gradient;
  }
  function lettering(ctx, l, text, t, height, width) {
    if (!text || height <= 0 || width <= 0) return;
    const size = Math.min(l.size, height);
    ctx.font = size + 'px "Dela Gothic One", "Noto Sans TC", sans-serif';
    ctx.textBaseline = "alphabetic";
    const metrics = ctx.measureText(text);
    const ascent = metrics.actualBoundingBoxAscent, descent = metrics.actualBoundingBoxDescent;
    const y = (l.h + ascent - descent) / 2;
    ctx.fillStyle = ink(ctx, l, t, y - ascent, y + descent);
    if (l.effect === "badge") {
      ctx.textAlign = "center";
      ctx.fillText(text, l.w / 2, y, width);
    } else {
      ctx.textAlign = "left";
      const stride = metrics.width + size * 1.4;
      const movement = t * 900 * l.rate * (l.reverse ? 1 : -1);
      const offset = (movement % stride + stride) % stride;
      for (let x = offset - stride; x < l.w; x += stride) ctx.fillText(text, x, y);
    }
  }
  function ticker(ctx, l, text, t) {
    const b = Math.min(l.border, l.h / 2);
    ctx.save();
    ctx.globalAlpha *= l.fillOpacity / 100;
    ctx.fillStyle = fill(ctx, l, l.color, l.color2, l.color);
    ctx.fillRect(0, 0, l.w, l.h);
    ctx.restore();
    const band = new Path2D();
    band.rect(0, b, l.w, l.h - b * 2);
    ctx.save();
    ctx.clip(band);
    lettering(ctx, l, text, t, l.h - b * 2, l.w);
    ctx.restore();
    ctx.fillStyle = l.edge;
    ctx.fillRect(0, 0, l.w, b);
    ctx.fillRect(0, l.h - b, l.w, b);
  }
  function sheen(top, bottom) {
    if (top === bottom) return top;
    const rgb = [1, 3, 5].map((i) => 0.425 * parseInt(top.slice(i, i + 2), 16) + 0.575 * parseInt(bottom.slice(i, i + 2), 16));
    const mid = (Math.max(...rgb) + Math.min(...rgb)) / 2;
    return "rgb(" + rgb.map((c) => Math.round(mid + (c - mid) * 2)).join(",") + ")";
  }
  function badge(ctx, l, text, t) {
    const { w, h } = l, u = Math.min(w / 388, h / 140);
    const border = Math.min(l.border, w / 2, h / 2);
    const x = Math.max(28 * u, border), y = Math.max(26 * u, border);
    const plate = new Path2D(), inset = new Path2D();
    plate.roundRect(0, 0, w, h, 34 * u);
    inset.roundRect(x, y, w - 2 * x, h - 2 * y, 20 * u);
    const metal = new Path2D(plate);
    metal.addPath(inset);
    ctx.save();
    ctx.globalAlpha *= l.fillOpacity / 100;
    ctx.fillStyle = fill(ctx, l, l.color, sheen(l.color, l.color2), l.color2);
    ctx.fill(metal, "evenodd");
    ctx.fillStyle = "#1a0838";
    ctx.fill(inset);
    ctx.restore();
    if (border) {
      ctx.save();
      ctx.clip(plate);
      ctx.strokeStyle = l.edge;
      ctx.lineWidth = border * 2;
      ctx.stroke(plate);
      ctx.restore();
    }
    ctx.clip(inset);
    lettering(ctx, l, text, t, h - 2 * y, w - 2 * x - 20 * u);
  }
  function sticker(sheet, l, image) {
    const { width: w, height: h } = sheet;
    const pad = l.glow + 1;
    Object.assign(sheet.style, {
      left: -pad + "px",
      top: -pad + "px",
      width: l.w + 2 * pad + "px",
      height: l.h + 2 * pad + "px"
    });
    const sx = w / (l.w + 2 * pad), sy = h / (l.h + 2 * pad);
    const stamp = document.createElement("canvas");
    stamp.width = w;
    stamp.height = h;
    const mask = stamp.getContext("2d"), ctx = sheet.getContext("2d");
    const ratio = Math.min(l.w / image.naturalWidth, l.h / image.naturalHeight);
    const iw = l.lock ? ratio * image.naturalWidth : l.w, ih = l.lock ? ratio * image.naturalHeight : l.h;
    mask.drawImage(image, (w - iw * sx) / 2, (h - ih * sy) / 2, iw * sx, ih * sy);
    mask.globalCompositeOperation = "source-in";
    for (const [r, color] of [[1, l.glowCycle ? "#ff2480" : l.glowColor], [0.45, "#ffffff"]]) {
      mask.fillStyle = color;
      mask.fillRect(0, 0, w, h);
      for (let i = 0; i < 12; i++) {
        const angle = TAU * i / 12;
        ctx.drawImage(stamp, r * sx * l.glow * Math.cos(angle), r * sy * l.glow * Math.sin(angle));
      }
    }
    stamp.width = stamp.height = 1;
  }
  function paint(ctx, l, values, t, p) {
    l = p?.style || l;
    const container = l.effect === "frame" || l.effect === "group";
    if (l.shape === "none" && (container || l.effect === "shape")) return;
    ctx.save();
    clipBounds(ctx, l);
    if (l.effect === "ticker" || l.effect === "badge") {
      const text = D.expand(p?.caption || l.text, values).replace(/\s+/g, " ").trim();
      if (l.effect === "ticker") ticker(ctx, l, text, t);
      else badge(ctx, l, text, t);
    } else {
      const path = outline(l);
      ctx.save();
      ctx.globalAlpha *= l.fillOpacity / 100;
      ctx.fillStyle = fill(ctx, l, l.color, l.color2);
      ctx.fill(path, l.shape === "poly" ? "evenodd" : "nonzero");
      ctx.restore();
      if (!container) rim(ctx, l, path);
    }
    ctx.restore();
  }
  window.AlertGraphics = { paint, rim, clip: G.clip, sticker };
})();

;
// alert-show/design-stack.js
(function() {
  "use strict";
  const NS = "http://www.w3.org/2000/svg";
  const margins = /* @__PURE__ */ new WeakMap();
  const parameters = ["kind", "amount", "color", "cycle", "opacity", "copies", "dx", "dy"];
  let serial = 0;
  function set(el, name, value) {
    const text = String(value);
    if (el.getAttribute(name) !== text) el.setAttribute(name, text);
  }
  function add(parent, tag, attrs) {
    const el = document.createElementNS(NS, tag);
    for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
    parent.appendChild(el);
    return el;
  }
  function bounds(box, w, h) {
    const content = box.firstElementChild;
    let left = 0, top = 0, right = w, bottom = h;
    if (content?.style.overflow === "visible") {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const child of content.children) {
        const css = child.style;
        if (css.visibility === "hidden") continue;
        const cw = parseFloat(css.width), ch = parseFloat(css.height);
        if (!(cw > 0 && ch > 0)) continue;
        const rect = bounds(child, cw, ch);
        const m = new DOMMatrixReadOnly(css.transform || void 0);
        const x = (rect.right + rect.left - cw) / 2, y = (rect.bottom + rect.top - ch) / 2;
        const cx = m.e + cw / 2 + m.a * x + m.c * y, cy = m.f + ch / 2 + m.b * x + m.d * y;
        const rx = (Math.abs(m.a) * (rect.right - rect.left) + Math.abs(m.c) * (rect.bottom - rect.top)) / 2;
        const ry = (Math.abs(m.b) * (rect.right - rect.left) + Math.abs(m.d) * (rect.bottom - rect.top)) / 2;
        x0 = Math.min(x0, cx - rx);
        x1 = Math.max(x1, cx + rx);
        y0 = Math.min(y0, cy - ry);
        y1 = Math.max(y1, cy + ry);
      }
      if (x1 > x0 && y1 > y0) {
        left = x0;
        top = y0;
        right = x1;
        bottom = y1;
        if (Number(content.nextElementSibling?.style.opacity) > 0) {
          left = Math.min(0, left);
          top = Math.min(0, top);
          right = Math.max(w, right);
          bottom = Math.max(h, bottom);
        }
      }
    } else if (content?.tagName === "CANVAS" && content.style.width.endsWith("px")) {
      const css = content.style, x = parseFloat(css.left) || 0, y = parseFloat(css.top) || 0;
      left = Math.min(left, x);
      right = Math.max(right, x + parseFloat(css.width));
      top = Math.min(top, y);
      bottom = Math.max(bottom, y + parseFloat(css.height));
    }
    const pad = margins.get(box);
    const glow = !pad && box.style.filter.includes("drop-shadow(") ? 28 * 3 : 0;
    return {
      left: left - (pad?.left ?? glow),
      top: top - (pad?.top ?? glow),
      right: right + (pad?.right ?? glow),
      bottom: bottom + (pad?.bottom ?? glow)
    };
  }
  function path(layer, fx, pos, time, poseAt) {
    const angle = (pos.angle || 0) * Math.PI / 180;
    const c = Math.cos(angle), s = Math.sin(angle), skew = Math.tan((pos.skew || 0) * Math.PI / 180);
    const scale = pos.scale ?? 1;
    if (!scale) return [];
    const points = [];
    for (let i = 1; i <= fx.copies; i++) {
      const t = time - i * fx.spacing;
      if (t < (fx.delay || 0)) break;
      const old = poseAt(t);
      if (!old || old.alpha === 0) continue;
      const x = old.x - pos.x + (fx.dx || 0) * i, y = old.y - pos.y + (fx.dy || 0) * i;
      const dy = (y * c - x * s) / (layer.flipY ? -scale : scale);
      const dx = (x * c + y * s) / (layer.flipX ? -scale : scale) - dy * skew;
      if (Math.abs(dx) + Math.abs(dy) < 0.1) continue;
      const alpha = (old.alpha ?? 1) * (1 - (i - 1) / fx.copies);
      points.push({ dx: Math.round(dx * 4) / 4, dy: Math.round(dy * 4) / 4, alpha });
    }
    return points;
  }
  function thinOutlines(box, stack, pos) {
    if (!stack.some((fx) => fx.kind === "outline")) return 0;
    let scale = (window.devicePixelRatio || 1) * (pos.scale ?? 1);
    for (let el = box.parentElement; el; el = el.parentElement) {
      const parent = el.style.transform.match(/\bscale\(\s*(-?[\d.e+-]+)/);
      if (parent) scale *= Math.abs(Number(parent[1]));
    }
    let thin = 0;
    stack.forEach((fx, i) => {
      if (fx.kind === "outline" && fx.amount * scale < 2) thin |= 1 << i;
    });
    return thin;
  }
  function compile(filter, stack, thin, reuse) {
    if (!reuse) filter.replaceChildren();
    const cursors = reuse && /* @__PURE__ */ new Map();
    function node(parent, tag, attrs) {
      if (!reuse) return add(parent, tag, attrs);
      const index = cursors.get(parent) || 0;
      cursors.set(parent, index + 1);
      const el = parent.children[index];
      for (const [name, value] of Object.entries(attrs)) set(el, name, value);
      return el;
    }
    let serial2 = 0, src = "SourceGraphic";
    const tick = [], pad = { left: 0, right: 0, top: 0, bottom: 0 };
    function primitive(type, attrs) {
      const result = "s" + ++serial2;
      const el = node(filter, type, { ...attrs, result });
      return { result, el };
    }
    function merge(parts) {
      const group = primitive("feMerge", {});
      for (const part of parts) node(group.el, "feMergeNode", { in: part });
      return group.result;
    }
    function blend(image, opacity) {
      if (opacity === 1) return image;
      return primitive("feComposite", { in: image, in2: src, operator: "arithmetic", k2: opacity, k3: 1 - opacity }).result;
    }
    function color(fx, mask, opacity, operator = "in") {
      const fill = primitive("feFlood", { "flood-color": fx.color, "flood-opacity": opacity });
      if (fx.cycle) tick.push((hue) => set(fill.el, "flood-color", "hsl(" + hue + ",100%,62%)"));
      return primitive("feComposite", { in: fill.result, in2: mask, operator }).result;
    }
    function extend(x, y, r) {
      pad.left += Math.max(0, r - x);
      pad.right += Math.max(0, r + x);
      pad.top += Math.max(0, r - y);
      pad.bottom += Math.max(0, r + y);
    }
    for (const [i, fx] of stack.entries()) {
      const { kind, amount, dx = 0, dy = 0 } = fx;
      const opacity = (fx.opacity ?? 100) / 100;
      if (kind === "wash") {
        const fill = primitive("feFlood", {});
        tick.push((hue, points, grade) => {
          set(fill.el, "flood-color", grade.wash);
          set(fill.el, "flood-opacity", grade.mix / 100);
        });
        src = primitive("feComposite", { in: fill.result, in2: src, operator: "atop" }).result;
      } else if (kind === "outline") {
        const alpha = src === "SourceGraphic" ? "SourceAlpha" : src;
        let edge;
        if (thin & 1 << i) {
          edge = primitive("feMorphology", { in: alpha, operator: "dilate", radius: amount });
        } else {
          const sigma = amount * (amount > 8 ? 0.56 : 0.5);
          const mask = primitive("feGaussianBlur", { in: alpha, stdDeviation: sigma });
          edge = primitive("feComponentTransfer", { in: mask.result });
          const slope = Math.max(24, amount * 8);
          node(edge.el, "feFuncA", { type: "linear", slope, intercept: 0.5 - slope * 0.027 });
        }
        extend(0, 0, amount * 1.7);
        src = merge([color(fx, edge.result, opacity), src]);
      } else if (kind === "shadow" || kind === "glow") {
        const shadow = primitive("feDropShadow", {
          in: src,
          dx,
          dy,
          stdDeviation: amount / 2,
          "flood-color": fx.color,
          "flood-opacity": opacity
        });
        if (fx.cycle) tick.push((hue) => set(shadow.el, "flood-color", "hsl(" + hue + ",100%,62%)"));
        extend(dx, dy, amount * 1.5);
        src = shadow.result;
      } else if (kind === "trail") {
        const parts = [];
        const tinted = color(fx, src, 0.4, "atop");
        for (let i2 = fx.copies - 1; i2 >= 0; i2--) {
          const move = primitive("feOffset", { in: tinted });
          const alpha = primitive("feComponentTransfer", { in: move.result });
          const a = node(alpha.el, "feFuncA", { type: "linear" });
          parts.push(alpha.result);
          tick.push((hue, points) => {
            const p = points[i2];
            set(move.el, "dx", p?.dx || 0);
            set(move.el, "dy", p?.dy || 0);
            set(a, "slope", p ? (opacity * p.alpha).toFixed(3) : 0);
          });
        }
        src = merge([...parts, src]);
      } else if (kind === "blur") {
        src = blend(primitive("feGaussianBlur", { in: src, stdDeviation: amount }).result, opacity);
        extend(0, 0, amount * 3);
      } else if (kind === "brightness") {
        const v = primitive("feComponentTransfer", { in: src });
        const slope = 1 + opacity * (amount / 100 - 1);
        for (const channel of ["R", "G", "B"]) node(v.el, "feFunc" + channel, { type: "linear", slope });
        src = v.result;
      } else if (kind === "saturate" || kind === "hue") {
        const rotate = kind === "hue";
        const v = primitive("feColorMatrix", { in: src, type: rotate ? "hueRotate" : "saturate", values: rotate ? amount : amount / 100 });
        if (rotate && fx.cycle) tick.push((hue) => set(v.el, "values", (amount + hue) % 360));
        src = blend(v.result, opacity);
      } else if (kind === "split") {
        const channel = (offset, values) => {
          const shifted = primitive("feOffset", { in: src, dx: offset });
          return primitive("feColorMatrix", { in: shifted.result, values }).result;
        };
        const red = channel(amount, "1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0");
        const cyan = channel(-amount, "0 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 1 0");
        src = blend(primitive("feBlend", { in: red, in2: cyan, mode: "screen" }).result, opacity);
        pad.left += amount;
        pad.right += amount;
      }
    }
    return { tick, pad, thin };
  }
  function correction(g) {
    if (!g) return "";
    const css = [];
    if (g.contrast !== 100) css.push("contrast(" + g.contrast + "%)");
    if (g.mono) css.push("grayscale(" + g.mono + "%)");
    if (g.sepia) css.push("sepia(" + g.sepia + "%)");
    if (g.invert) css.push("invert(" + g.invert + "%)");
    return css.join(" ");
  }
  function maskImage(g, w, h) {
    const ink = g.reverse ? "transparent" : "black", clear = g.reverse ? "black" : "transparent";
    const { centerX, centerY, softness } = g, r = g.size / 2;
    if (!r) return "linear-gradient(" + clear + "," + clear + ")";
    if (g.mask === "linear") {
      const angle = g.angle * Math.PI / 180, x = w * Math.cos(angle), y = h * Math.sin(angle);
      const at = r + (r - 50) * softness / 100 + ((centerX - 50) * x + (centerY - 50) * y) / Math.max(1, Math.abs(x) + Math.abs(y));
      return "linear-gradient(" + (g.angle + 90) + "deg," + ink + " " + (at - softness / 2) + "%," + clear + " " + (at + softness / 2) + "%)";
    }
    if (g.mask === "ellipse") return "radial-gradient(ellipse " + r + "% " + r + "% at " + centerX + "% " + centerY + "%," + ink + " " + (100 - softness) + "%," + clear + " 100%)";
    const inner = r * (1 - softness / 100);
    const axis = (angle, at) => "linear-gradient(" + angle + "deg," + clear + " " + (at - r) + "%," + ink + " " + (at - inner) + "%," + ink + " " + (at + inner) + "%," + clear + " " + (at + r) + "%)";
    return axis(90, centerX) + "," + axis(180, centerY);
  }
  function create(box, source) {
    let layer = source;
    const id = "ad-stack-" + ++serial;
    const group = layer.shape === "none" && ["group", "frame", "component"].includes(layer.effect);
    let svg, filter, spacer, compiled, last = [], stopped = false;
    let base = box.style.filter, applied, pending = false, savedMask, maskKey;
    function mask(g) {
      if (!g || g.mask === "none") {
        if (savedMask) {
          Object.assign(box.style, savedMask);
          savedMask = maskKey = null;
        }
        return;
      }
      const key = [g.mask, g.size, g.angle, g.centerX, g.centerY, g.softness, g.reverse, layer.w, layer.h].join("/");
      if (key === maskKey) return;
      savedMask ||= { maskImage: box.style.maskImage, maskComposite: box.style.maskComposite };
      maskKey = key;
      box.style.maskImage = maskImage(g, layer.w, layer.h);
      box.style.maskComposite = g.mask === "box" && !g.reverse ? "intersect" : "add";
    }
    function apply(extra) {
      if (box.style.filter !== applied) base = box.style.filter;
      box.style.filter = [base && base !== "none" ? base : "", extra].filter(Boolean).join(" ");
      applied = box.style.filter;
    }
    function restore() {
      margins.delete(box);
      if (spacer) {
        spacer.remove();
        spacer = null;
      }
      if (applied && box.style.filter === applied) box.style.filter = base;
      applied = null;
    }
    function region() {
      pending = false;
      if (!margins.has(box)) return;
      const { left, right, top, bottom } = bounds(box, layer.w, layer.h);
      const x = Math.floor(left / 8) * 8, y = Math.floor(top / 8) * 8;
      const w = Math.ceil(right / 8) * 8 - x, h = Math.ceil(bottom / 8) * 8 - y;
      set(filter, "x", x);
      set(filter, "y", y);
      set(filter, "width", w);
      set(filter, "height", h);
      if (group && (spacer || x < 0 || y < 0 || right > layer.w || bottom > layer.h)) {
        if (!spacer) {
          spacer = document.createElement("span");
          spacer.setAttribute("aria-hidden", "true");
          Object.assign(spacer.style, {
            position: "absolute",
            pointerEvents: "none",
            left: "0",
            top: "0",
            width: "1px",
            height: "1px",
            transformOrigin: "0 0"
          });
          box.appendChild(spacer);
        }
        spacer.style.transform = "translate(" + x + "px," + y + "px) scale(" + w + "," + h + ")";
      }
    }
    function update(pos, t, poseAt) {
      if (stopped) return;
      if (!pos) {
        mask();
        restore();
        return;
      }
      layer = pos.style || source;
      const grade = layer.grade;
      mask(grade);
      const css = correction(grade);
      let points = [];
      const stack = layer.stack || [];
      const active = (stack.length > 32 ? stack.slice(0, 32) : stack).filter((fx) => {
        if (fx.enabled === false || fx.opacity === 0 || t < fx.delay || fx.end > 0 && t >= fx.end) return false;
        if (fx.kind === "trail") {
          points = path(layer, fx, pos, t, poseAt);
          return points.length > 0;
        }
        if (fx.kind === "brightness" || fx.kind === "saturate") return fx.amount !== 100;
        return fx.amount > 0 || fx.kind === "shadow" || fx.kind === "hue" && fx.cycle;
      });
      if (grade?.mix) active.unshift({ kind: "wash" });
      if (!active.length) {
        restore();
        if (css) apply(css);
        return;
      }
      if (!filter) {
        svg = add(document.body, "svg", { width: 0, height: 0, "aria-hidden": "true" });
        svg.style.position = "absolute";
        filter = add(add(svg, "defs", {}), "filter", {
          id,
          filterUnits: "userSpaceOnUse",
          primitiveUnits: "userSpaceOnUse",
          "color-interpolation-filters": "sRGB"
        });
      }
      const thin = thinOutlines(box, active, pos);
      if (thin !== compiled?.thin || active.length !== last.length || active.some((fx, i) => parameters.some((k) => fx[k] !== last[i][k]))) {
        const reuse = thin === compiled?.thin && active.length === last.length && active.every((fx, i) => fx.kind === last[i].kind && fx.copies === last[i].copies && (fx.opacity ?? 100) === 100 === ((last[i].opacity ?? 100) === 100));
        last = active.map((fx) => ({ ...fx }));
        compiled = compile(filter, active, thin, reuse);
      }
      const hue = Math.round((pos.cycle || 0) * 360);
      for (const fn of compiled.tick) fn(hue, points, grade);
      let left = 0, right = 0, top = 0, bottom = 0;
      for (const p of points) {
        left = Math.max(left, -p.dx);
        right = Math.max(right, p.dx);
        top = Math.max(top, -p.dy);
        bottom = Math.max(bottom, p.dy);
      }
      const margin = (v) => Math.min(2048, v + (layer.glow || 0) * 3);
      const pad = compiled.pad;
      margins.set(box, {
        left: margin(left + pad.left),
        right: margin(right + pad.right),
        top: margin(top + pad.top),
        bottom: margin(bottom + pad.bottom)
      });
      if (!group) region();
      else if (!pending) {
        pending = true;
        queueMicrotask(region);
      }
      apply((css ? css + " " : "") + "url(#" + id + ")");
    }
    function stop() {
      stopped = true;
      mask();
      restore();
      svg?.remove();
    }
    return { update, stop };
  }
  window.AlertStack = { create };
})();

;
// alert-show/design-effects.js
(function() {
  "use strict";
  const tau = 2 * Math.PI;
  const count = (l, fallback, max, min = 1) => clamp(Math.round(l.count ?? fallback), min, max);
  const rainbow = (i, n, time) => "hsl(" + (i * 360 / n + time * 130) + ",100%,68%)";
  const foam = "#8fd6ff", water = "#1f74e0";
  function ocean(ctx, l, time, power) {
    const n = count(l, 3, 6), sy = Math.min(l.w / W, l.h / 220), h = l.h / sy;
    ctx.scale(l.w / W, sy);
    const crest = l.color || foam, deep = l.color2 || water;
    const step = Math.min(42, (h - 90) / n);
    for (let i = 0; i < n; i++) {
      const z = i / Math.max(1, n - 1);
      const col = ctx.createLinearGradient(0, 0, 0, 32 + i * step + 90);
      col.addColorStop(0, crest);
      col.addColorStop(1, deep);
      seaLayer(ctx, time, 30 + i * step, {
        col,
        col2: deep,
        amp: (11 + 9 * z) * power,
        wl: 238 - 67 * z,
        sp: 1.1 + z,
        ph: (n - i) * 1.1,
        bottom: h + 12,
        lw: 4 + 3 * z,
        band: 50
      });
    }
    ctx.fillStyle = "#ffffff";
    const alpha = ctx.globalAlpha * power;
    for (let i = 0; i < 44; i++) {
      const x = R(i, 4) * W + Math.sin(i + time * 2) * 30;
      const y = 60 + R(i, 3) * (h - 60);
      ctx.globalAlpha = alpha * (0.19 + 0.13 * Math.sin(time * 3 + i));
      ctx.beginPath();
      ctx.ellipse(x, y, 9 + 55 * R(i, 2), 1.5 + R(i, 5) * 2, 0, 0, tau);
      ctx.fill();
    }
  }
  function sprite(l, image) {
    const useShip = l.effect === "particles" ? l.icon === "ship" && !image : !l.icon || l.icon === "ship";
    const native = useShip && typeof SHIP !== "undefined" && SHIP;
    const img = native || image;
    if (!img || img.complete === false) return null;
    const w = img.naturalWidth ?? img.videoWidth ?? img.width;
    const h = img.naturalHeight ?? img.videoHeight ?? img.height;
    if (!(w > 0 && h > 0)) return null;
    return { img, aspect: w / h, crew: native ? clamp(Math.round(l.crew ?? 0), 0, 2) : 0, native };
  }
  function floatArt(ctx, art, x, y, h, time, phase, power, front, tilt = 0) {
    const roll = Math.sin(time * 1.7 + phase) * 0.035;
    const bob = Math.sin(time * 2.2 + phase) * h * 0.018;
    if (art.native) {
      shipV2(ctx, x, y + h * (SHIP_GEO.water - 0.5) + bob * (power - 1), h, time, {
        ph: phase,
        rot: tilt + roll * (power - 1),
        crew: front ? art.crew : 0
      });
    } else {
      const w = art.aspect * h;
      ctx.save();
      ctx.translate(x, y + bob * power);
      ctx.rotate(tilt + roll * power);
      ctx.drawImage(art.img, -w / 2, -h / 2, w, h);
      ctx.restore();
    }
  }
  const decks = /* @__PURE__ */ new Map();
  function crewArt(ctx, art, time, h, seats) {
    if (!art.crew || seats < 2 || !MASCOT) return art;
    const m = ctx.getTransform(), pixels = h * Math.hypot(m.c, m.d);
    if (pixels > 512) return art;
    const size = pixels <= 110 ? 128 : pixels <= 220 ? 256 : 512;
    let tile = decks.get(size);
    if (!tile) {
      tile = document.createElement("canvas");
      tile.width = Math.round(size * art.aspect);
      tile.height = size;
      decks.set(size, tile);
    }
    const c = tile.getContext("2d");
    c.clearRect(0, 0, tile.width, size);
    shipV2(c, tile.width / 2, size * (SHIP_GEO.water - Math.sin(time * 2.2) * 0.018), size, time, {
      crew: art.crew,
      rot: -Math.sin(time * 1.7) * 0.035
    });
    return { img: tile, aspect: art.aspect };
  }
  function fleet(ctx, l, time, power, t, image) {
    const art = sprite(l, image);
    if (!art) return;
    const n = count(l, 18, 60), rows = clamp(Math.round(l.rows ?? 3), 1, Math.min(n, 6));
    const grow = l.grow ?? 1.6;
    const fade = l.order === "near" || l.order === "far";
    const ramp = fade ? Math.min(grow * 0.35, Math.max(0.2, grow * 1.6 / n)) : Math.min(grow * 0.35, 0.18);
    const k = grow > 0 ? clamp(t / grow) : 1;
    const clock = grow && l.curveGrow && l.curveGrow !== "linear" ? grow * clamp(window.AlertDesign?.ease?.(l.curveGrow, k) ?? k) : t;
    let near = Math.min(l.h / (1.04 + 0.5 * (rows - 1)), l.w * rows / (n * art.aspect) * (rows > 1 ? 1.24 : 0.95));
    const layout = [];
    let left = n;
    for (let row = 0; row < rows; row++) {
      const z = rows === 1 ? 1 : row / (rows - 1);
      const weight = 1.8 - z * 0.8;
      const seats = clamp(Math.round(left * weight * 2 / ((1 + weight) * (rows - row))), 1, left - (rows - row - 1));
      left -= seats;
      const cell = l.w / seats, depth = fade ? 0.48 + z * 0.52 : 0.56 + z * 0.44;
      if (fade) near = Math.min(near, cell * 0.97 / (art.aspect * depth));
      layout.push({ z, seats, left, cell, depth });
    }
    const y0 = rows === 1 ? l.h / 2 : near * 0.31 + l.h * 0.02;
    const y1 = l.h * 0.97 - near / 2;
    const alpha = ctx.globalAlpha;
    for (const { z, seats, left: left2, cell, depth } of layout) {
      const size = Math.min(near * depth, cell * 0.97 / art.aspect);
      const y = y0 + (y1 - y0) * z;
      const front = z === 1;
      let boat = front ? crewArt(ctx, art, time, size, seats) : art;
      if (fade && seats > 1 && (!front || !art.crew)) {
        const img = smallImage(ctx, art, size * Math.max(1, art.aspect));
        if (img !== art.img) boat = { img, aspect: art.aspect };
      }
      for (let i = 0; i < seats; i++) {
        const d = i * 2 + 1 - seats, rank = Math.abs(d) - (d < 0 ? 1 : 0);
        const index = left2 + rank;
        const place = l.order === "far" ? n - left2 - seats + rank : index;
        const start = (grow - ramp) * place / Math.max(1, n - 1);
        if (grow && place && clock <= start) continue;
        const progress = grow && place ? clamp((clock - start) / ramp) : 1;
        if (fade) ctx.globalAlpha = alpha * progress;
        const h = size * (fade ? 0.76 + 0.24 * eo(progress) : eback(progress, 1.6));
        const drift = Math.sin(time * 1.3 + index) * Math.min(cell * 0.013, h * 0.04) * power;
        floatArt(ctx, boat, cell * (i + 0.5) + drift, y + (size - h) * 0.43, h, time, index * 1.79, power, front);
      }
    }
  }
  function wave(ctx, l, time, power, t, image) {
    const grow = l.grow ?? 0.85, k = grow > 0 ? clamp(t / grow) : 1;
    const w = l.w * H / l.h, edge = w + 500 - (w + 1200) * (k * k * (3 - 2 * k));
    ctx.scale(l.h / H, l.h / H);
    const crest = l.color || foam, deep = l.color2 || water;
    ctx.save();
    ctx.translate(edge, 0);
    ctx.transform(0, 1, 1, 0, 0, 0);
    const shared = { x0: -90, x1: H + 90, bottom: w + 850, lw: 12, band: 128 };
    seaLayer(ctx, time, 0, { ...shared, col: crest, col2: deep, amp: 54 * power, wl: 480, sp: 5.2, ph: 1.2 });
    seaLayer(ctx, time, 125, { ...shared, col: deep, col2: "rgba(0,15,98,0.18)", amp: 65 * power, wl: 420, sp: 6.4 });
    ctx.restore();
    const n = count(l, 5, 16, 0), art = n && sprite(l, image);
    if (art && edge > -650) {
      const slot = H / n;
      const near = Math.min(440, 445 / art.aspect, slot * 1.42);
      const boat = crewArt(ctx, art, time, near, Math.ceil(n / 2));
      for (let i = 0; i < n; i++) {
        const front = i % 2 === 0, h = front ? near : Math.min(near, slot * 1.12);
        floatArt(ctx, front ? boat : art, edge + 100 + i % 2 * 206, (i + 0.5) * slot, h, time, i * 1.7, power, front, -0.22);
      }
    }
    const alpha = ctx.globalAlpha * power;
    ctx.fillStyle = "#ffffff";
    for (let i = 0; i < 30; i++) {
      const phase = (R(i, 11) + time * (1.2 + R(i, 12))) % 1;
      ctx.globalAlpha = alpha * (1 - phase);
      ctx.beginPath();
      ctx.arc(edge - 20 - phase * 310, R(i, 14) * H, (1 - phase) * 22 + 4, 0, tau);
      ctx.fill();
    }
    const span = w + 720;
    for (let i = 0; i < 28; i++) {
      const x = Math.max(0, edge + 250) + (R(i, 21) * span + time * 2500) % span - 240;
      if (x < edge + 215) continue;
      ctx.globalAlpha = alpha * (0.2 + 0.4 * R(i, 22));
      ctx.beginPath();
      ctx.roundRect(x, H * R(i, 23), 180 + 480 * R(i, 24), 4 + 8 * R(i, 25), 6);
      ctx.fill();
    }
  }
  function clouds(ctx, l, time, power) {
    const n = count(l, 4, 30), size = Math.min(l.w / (355 * Math.sqrt(n)), l.h / (210 * Math.pow(n, 0.36)));
    for (let i = 0; i < n; i++) {
      const z = n === 1 ? 1 : i / (n - 1);
      const scale = size * (0.46 + z * 0.54), pad = scale * 174;
      const phase = ((i + 0.5) / n + time * (0.016 + 0.012 * z)) % 1;
      const x = n === 1 ? l.w / 2 : phase * (l.w + 2 * pad) - pad;
      const y = scale * 110 + (l.h - scale * 198) * (n === 1 ? 0.5 : R(i, 3));
      cloudV2(ctx, x, y + Math.sin(time + i) * 8 * scale, scale, (0.66 + z * 0.34) * power);
    }
  }
  const wheels = /* @__PURE__ */ new Map();
  function wheel(n, softness, color) {
    const key = n + ":" + softness + ":" + color;
    if (wheels.has(key)) return wheels.get(key);
    const tile = document.createElement("canvas");
    tile.width = tile.height = 768;
    const c = tile.getContext("2d");
    const shift = softness ? (color ? -0.25 : -0.21) * tau / n : 0;
    const g = c.createConicGradient(shift, 384, 384);
    for (let i = 0; i < n; i++) {
      const hue = i * 360 / n;
      if (softness) {
        const opacity = color ? 1 : i % 2 ? 0.93 : 0.57;
        const edge = color ? 0.25 + 0.25 * softness : 0.34 + 0.16 * softness;
        const core = (color ? 0.25 : 0.14) * (1 - softness);
        const band = (x, alpha) => {
          const value = opacity * alpha;
          const col = color ? color + Math.round(value * 255).toString(16).padStart(2, "0") : "hsla(" + hue + ",100%,62%," + value + ")";
          g.addColorStop((i + 0.5 + x) / n, col);
        };
        for (let j = 4; j >= -4; j--) {
          const u = Math.abs(j) / 4;
          band((j >= 0 ? -1 : 1) * (core + (edge - core) * u), 1 - u * u * (3 - 2 * u));
          if (j === 0 && core) band(core, 1);
        }
        continue;
      }
      const clear = "hsla(" + hue + ",100%,62%,0)";
      const fill = "hsla(" + hue + ",100%,62%," + (i % 2 ? 0.93 : 0.57) + ")";
      g.addColorStop(i / n, clear);
      g.addColorStop((i + 0.15) / n, fill);
      g.addColorStop((i + 0.43) / n, fill);
      g.addColorStop((i + 0.63) / n, clear);
    }
    c.fillStyle = g;
    c.fillRect(0, 0, 768, 768);
    if (softness) {
      const glow = c.createRadialGradient(384, 384, 0, 384, 384, 360);
      glow.addColorStop(0, color || "#fff9d8");
      glow.addColorStop(0.28, color ? color + "40" : "#fffffd40");
      glow.addColorStop(1, "transparent");
      c.globalAlpha = softness * 0.87;
      c.fillStyle = glow;
      c.fillRect(0, 0, 768, 768);
    }
    if (wheels.size >= 4) wheels.delete(wheels.keys().next().value);
    wheels.set(key, tile);
    return tile;
  }
  let softLight;
  function rays(ctx, l, time, power) {
    if (l.softness > 0 && l.multi && Math.abs(ctx.getTransform().a) > 0.65) {
      if (!softLight) {
        softLight = document.createElement("canvas");
        softLight.width = W / 2;
        softLight.height = H / 2;
      }
      const c = softLight.getContext("2d");
      c.clearRect(0, 0, softLight.width, softLight.height);
      c.save();
      c.scale(0.5, 0.5);
      beams(c, l, time, power);
      c.restore();
      ctx.drawImage(softLight, 0, 0, W, H);
    } else beams(ctx, l, time, power);
  }
  function beams(ctx, l, time, power) {
    const n = count(l, 36, 96), angle = time * 0.73;
    const cx = W * (l.focusX ?? 50) / 100, cy = H * (l.focusY ?? 50) / 100;
    const reach = Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy));
    const color = l.multi === false ? l.color || "#ffe14a" : "";
    const softness = clamp((l.softness ?? 0) / 100);
    ctx.globalAlpha *= power;
    if (color && !softness) {
      if (n === 1) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(cx, cy, reach + 1, angle, angle + Math.PI);
        ctx.fill();
      } else {
        const length = Math.max(1200, (reach + 1) / Math.cos(Math.PI / (n * 2)));
        godRays(ctx, cx, cy, n, color, angle, length, 0.5, 0);
      }
      return;
    }
    if (!color) {
      rainbowBaseV2(ctx, cx, cy);
      ctx.globalCompositeOperation = "overlay";
    }
    const radius = Math.max(1120, reach + 16);
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.drawImage(wheel(n, softness, color), -radius, -radius, radius * 2, radius * 2);
  }
  function lines(ctx, l, time, power) {
    const col = l.multi ? rainbow(0, 1, time) : l.color || "#ffffff";
    ctx.globalAlpha *= power;
    speedLines(ctx, CX, CY, count(l, 90, 240), 500, col, Math.floor(time * 24), 0, 0.4 + power * 0.65);
  }
  const marks = /* @__PURE__ */ new Map();
  function mark(kind) {
    if (marks.has(kind)) return marks.get(kind);
    const path = new Path2D();
    if (kind === "heart") {
      path.moveTo(0, 0.47);
      path.bezierCurveTo(-0.16, 0.31, -0.5, 0.1, -0.5, -0.18);
      path.bezierCurveTo(-0.5, -0.51, -0.14, -0.55, 0, -0.32);
      path.bezierCurveTo(0.14, -0.55, 0.5, -0.51, 0.5, -0.18);
      path.bezierCurveTo(0.5, 0.1, 0.16, 0.31, 0, 0.47);
    } else if (kind === "star" || kind === "spark") {
      const points = kind === "star" ? 10 : 8;
      for (let i = 0; i < points; i++) {
        const a = i * tau / points - Math.PI / 2;
        const r = i % 2 ? kind === "star" ? 0.23 : 0.086 : 0.5;
        path.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      path.closePath();
    } else if (kind === "square") {
      path.rect(-0.5, -0.5, 1, 1);
    } else {
      path.arc(0, 0, 0.5, 0, tau);
      if (kind === "ring") {
        path.moveTo(0.36, 0);
        path.arc(0, 0, 0.36, 0, tau, true);
      }
    }
    marks.set(kind, path);
    return path;
  }
  const thumbnails = /* @__PURE__ */ new WeakMap();
  function smallImage(ctx, art, size) {
    const image = art.img;
    if (!art.native && !image.naturalWidth) return image;
    const m = ctx.getTransform();
    const scale = Math.max(Math.hypot(m.a, m.b), Math.hypot(m.c, m.d));
    const pixels = 2 ** Math.ceil(Math.log2(Math.max(32, size * scale * 1.2)));
    const longest = Math.max(image.naturalWidth || image.width, image.naturalHeight || image.height);
    if (pixels > 512 || longest <= pixels) return image;
    let sizes = thumbnails.get(image);
    if (!sizes || sizes.src !== image.currentSrc) {
      sizes = { src: image.currentSrc };
      thumbnails.set(image, sizes);
    }
    if (sizes[pixels]) return sizes[pixels];
    const tile = document.createElement("canvas");
    tile.width = Math.max(1, Math.round(pixels * Math.min(1, art.aspect)));
    tile.height = Math.max(1, Math.round(pixels / Math.max(1, art.aspect)));
    const c = tile.getContext("2d");
    c.imageSmoothingQuality = "high";
    c.drawImage(image, 0, 0, tile.width, tile.height);
    sizes[pixels] = tile;
    return tile;
  }
  function fieldPath(l, age, x, y, vx, vy, sizeFactor, trace) {
    const a = l.particles, f = l.field;
    const cx = l.w * f.focusX / 100, cy = l.h * f.focusY / 100;
    const restitution = f.bounce / 100;
    const step = Math.max(1 / 60, a.life / 240);
    const n = Math.ceil(age / step), damping = Math.exp(-f.drag * step);
    const keep = f.trail && f.tail ? Math.min(n, Math.ceil(f.trail / step)) : 0;
    const stride = Math.max(1, Math.ceil(keep / 16));
    let points = 0;
    for (let j = 0; j < n; j++) {
      if (n - j <= keep && (n - j - 1) % stride === 0) {
        trace[points++] = x;
        trace[points++] = y;
      }
      const dt = j === n - 1 ? age - j * step : step;
      const drag = j === n - 1 ? Math.exp(-f.drag * dt) : damping;
      const dx = x - cx, dy = y - cy, d = Math.sqrt(dx * dx + dy * dy);
      const influence = (f.radius ? Math.max(0, 1 - d / f.radius) : 1) / Math.max(16, d);
      const ax = a.wind - (dx * f.pull + dy * f.vortex) * influence;
      const ay = a.gravity + (dx * f.vortex - dy * f.pull) * influence;
      x += (vx + ax * dt / 2) * dt;
      y += (vy + ay * dt / 2) * dt;
      vx = (vx + ax * dt) * drag;
      vy = (vy + ay * dt) * drag;
      if (f.bounds === "none") continue;
      const radius = (a.size + (a.sizeEnd - a.size) * (j * step + dt) / a.life) * sizeFactor / 2;
      const rx = Math.min(radius, l.w / 2), ry = Math.min(radius, l.h / 2);
      if (f.bounds === "box") {
        if (x < rx) {
          x = Math.min(l.w - rx, rx + (rx - x) * restitution);
          vx = Math.abs(vx) * restitution;
        } else if (x > l.w - rx) {
          x = Math.max(rx, l.w - rx - (x - l.w + rx) * restitution);
          vx = -Math.abs(vx) * restitution;
        }
        if (y < ry) {
          y = Math.min(l.h - ry, ry + (ry - y) * restitution);
          vy = Math.abs(vy) * restitution;
        }
      }
      if (y > l.h - ry) {
        y = l.h - ry - (y - l.h + ry) * restitution;
        if (f.bounds === "box") y = Math.max(ry, y);
        vy = -Math.abs(vy) * restitution;
      }
    }
    return { x, y, points };
  }
  function drawTail(ctx, trace, state, size, color) {
    if (!state.points || !size) return;
    ctx.save();
    const ink = ctx.createLinearGradient(trace[0], trace[1], state.x, state.y);
    ink.addColorStop(0, "transparent");
    ink.addColorStop(1, color);
    ctx.globalAlpha *= 0.74;
    ctx.lineWidth = size;
    ctx.lineJoin = ctx.lineCap = "round";
    ctx.strokeStyle = ink;
    ctx.beginPath();
    ctx.moveTo(trace[0], trace[1]);
    for (let i = 2; i < state.points; i += 2) ctx.lineTo(trace[i], trace[i + 1]);
    ctx.lineTo(state.x, state.y);
    ctx.stroke();
    ctx.restore();
  }
  function particles(ctx, l, time, power, image) {
    const a = l.particles;
    if (!a || !power) return;
    const burst2 = a.mode === "burst", n = count(l, 60, 240);
    const life = a.life, interval = burst2 && a.interval > 0 ? Math.max(a.interval, 1e-4) : 0;
    let first = 0, end = n, stride = 1;
    if (!burst2) {
      end = Math.floor(time * n / life + 1e-9) + 1;
      first = Math.max(0, end - n);
    } else if (interval) {
      first = n * Math.max(0, Math.floor((time - life) / interval + 1e-9) + 1);
      end = n * (Math.floor(time / interval + 1e-9) + 1);
      stride = Math.ceil(Math.ceil(life / interval) * n / 480);
      if (first > n) first = n + Math.ceil((first - n) / stride) * stride;
    } else if (time >= life) return;
    if (first >= end) return;
    const seed = a.seed, vary = a.vary / 100, fade = a.fade / 100;
    const ox = l.w * a.originX / 100, oy = l.h * a.originY / 100;
    const sx = l.w * a.spreadX / 100, sy = l.h * a.spreadY / 100;
    const alpha = ctx.globalAlpha * power;
    const from = parseInt((l.color || "#ffdd6a").slice(1), 16), to = parseInt((l.color2 || "#fd3268").slice(1), 16);
    let path, tile, dw, dh;
    if (a.kind === "image") {
      const art = sprite(l, image);
      if (!art) return;
      tile = smallImage(ctx, art, Math.max(a.size, a.sizeEnd) * (1 + vary));
      dw = Math.min(1, art.aspect);
      dh = 1 / Math.max(1, art.aspect);
    } else path = mark(a.kind);
    if (a.blend === "add") ctx.globalCompositeOperation = "lighter";
    const trace = l.field && new Float64Array(32);
    for (let i = first; i < end; i += i < n ? 1 : stride) {
      const born = burst2 ? Math.floor(i / n) * interval : i * life / n;
      const age = Math.max(0, time - born), q = age / life;
      const angle = (a.direction + (R(i, seed) - 0.5) * a.cone) * Math.PI / 180;
      const speed = 1 + (2 * R(i, seed + 1) - 1) * vary;
      const distance = a.velocity * age * speed;
      const x0 = ox + (R(i, seed + 2) - 0.5) * sx, y0 = oy + (R(i, seed + 3) - 0.5) * sy;
      const sizeFactor = 1 + (2 * R(i, seed + 4) - 1) * vary;
      const size = (a.size + (a.sizeEnd - a.size) * q) * sizeFactor;
      if (size < 0.01) continue;
      const state = l.field && fieldPath(
        l,
        age,
        x0,
        y0,
        Math.cos(angle) * a.velocity * speed,
        Math.sin(angle) * a.velocity * speed,
        sizeFactor,
        trace
      );
      const x = state ? state.x : x0 + Math.cos(angle) * distance + a.wind * age * age / 2;
      const y = state ? state.y : y0 + Math.sin(angle) * distance + a.gravity * age * age / 2;
      if (!state?.points && (x < -size || x > l.w + size || y < -size || y > l.h + size)) continue;
      ctx.save();
      ctx.globalAlpha = alpha * (fade ? clamp((1 - q) / fade) : 1);
      if (!tile) {
        if (l.multi) ctx.fillStyle = rainbow(R(i, seed + 5), 1, age);
        else {
          const r = Math.round((from >> 16) * (1 - q) + (to >> 16) * q);
          const g = Math.round((from >> 8 & 255) * (1 - q) + (to >> 8 & 255) * q);
          const b = Math.round((from & 255) * (1 - q) + (to & 255) * q);
          ctx.fillStyle = "rgb(" + r + "," + g + "," + b + ")";
        }
      }
      if (state?.points) drawTail(ctx, trace, state, l.field.tail * size / 100, tile ? l.color : ctx.fillStyle);
      ctx.translate(x, y);
      if (a.spin) ctx.rotate(a.spin * age * Math.PI / 180);
      if (tile) {
        ctx.drawImage(tile, -size * dw / 2, -size * dh / 2, size * dw, size * dh);
      } else {
        ctx.scale(size, size);
        ctx.fill(path);
      }
      ctx.restore();
    }
  }
  function shower(ctx, l, time, power) {
    const paper = l.effect === "confetti";
    const n = count(l, paper ? 160 : 72, 240);
    const colors = l.multi === false ? [l.color || "#ffffff", l.color2 || "#ffc762"] : ["#ffe27a", "#fff4a6", "#ff5a8c", "#ffffff", "#69eaff", "#86f79b"];
    ctx.globalAlpha *= power;
    const period = paper ? 2.2 : 1.24, now = time + (paper ? 0.82 : 0.34);
    const current = Math.floor(now / period);
    for (let i = Math.max(0, current - 2); i <= current; i++) {
      const start = i * period;
      if (paper) confetti(ctx, now, start, n, colors, i % 19 * 6 + 1);
      else coinFountain(ctx, now, start, start + period, n);
    }
  }
  function fireworks(ctx, l, time, power) {
    const n = count(l, 6, 18), interval = Math.min(1.25, 3.2 / n);
    const now = time + 0.08;
    for (let i = Math.max(0, Math.ceil((now - 1.1) / interval)); i <= Math.floor(now / interval); i++) {
      const age = now - i * interval;
      const x = n === 1 ? CX : 260 + (i * 0.618034 + 0.22) % 1 * (W - 520);
      const y = n === 1 ? CY - 40 : 240 + R(i, 2) * (H - 555);
      const scale = (0.55 + 0.58 * power) * (0.8 + R(i, 3) * 0.45);
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(scale, scale);
      if (l.multi !== false) {
        fireworksAt(ctx, age, [[0, 0, 0, R(i, 4) * 360]]);
      } else {
        const q2 = age / 1.1, color = l.color || "#ffcf78";
        ctx.globalAlpha *= (1 - q2) * power;
        ctx.strokeStyle = color;
        ctx.lineCap = "round";
        ctx.lineWidth = 5 - q2 * 4;
        ctx.beginPath();
        for (let j = 0; j < 54; j++) {
          const angle = (j + R(j, i)) * tau / 54;
          const radius = (220 + 128 * R(j, 6)) * eo(q2);
          const dx = Math.cos(angle), dy = Math.sin(angle), tail = 45 * (1 - q2);
          ctx.moveTo(dx * radius, dy * radius + q2 * q2 * 174);
          ctx.lineTo(dx * (radius - tail), dy * (radius - tail) + q2 * q2 * 174);
        }
        ctx.stroke();
        star4(ctx, 0, 0, 133 * (1 - q2), color, ctx.globalAlpha);
      }
      const q = age / 1.1;
      for (let j = 0; j < 9; j++) {
        const angle = (j + R(j, i)) * tau / 9;
        const radius = eo(q) * (202 + R(j, 10) * 126);
        const size = (10 + Math.sin(time * 18 + j) * 6) * (1 - q);
        const color = l.multi === false ? l.color || "#ffcf78" : "#fff7c6";
        star4(ctx, Math.cos(angle) * radius, Math.sin(angle) * radius + 174 * q * q, size, color, power * (1 - q));
      }
      ctx.restore();
    }
  }
  function led(ctx, l, time, power) {
    const n = count(l, 96, 240, 8), w = l.w, h = l.h;
    const pad = Math.min(Math.min(w, h) * 0.022, (w + h) / n * 0.57);
    const dx = w - 2 * pad, dy = h - 2 * pad, perimeter = 2 * (dx + dy);
    const alpha = ctx.globalAlpha * power;
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = "rgba(21,6,34,0.85)";
    ctx.lineWidth = 2 * pad;
    ctx.strokeRect(pad, pad, dx, dy);
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < n; i++) {
      const d = perimeter * i / n;
      const x = pad + (d < dx ? d : d < dx + dy ? dx : Math.max(0, 2 * dx + dy - d));
      const y = pad + (d < dx ? 0 : d < dx + dy ? d - dx : Math.min(dy, perimeter - d));
      const pulse = Math.max(0, Math.cos((i / n * Math.round(n / 8) - time * 4.5) * tau));
      const color = l.multi === false ? l.color || "#fff199" : rainbow(i, n, time);
      const r = pad * 1.08;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, "#ffffff");
      g.addColorStop(0.32, pulse > 0.5 ? "#ffffff" : color);
      g.addColorStop(0.58, color);
      g.addColorStop(1, "transparent");
      ctx.globalAlpha = alpha * (0.58 + 0.42 * pulse);
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }
  function burst(ctx, l, t, power) {
    const n = count(l, 1, 6), duration = l.grow || 0.45;
    if (t >= duration) return;
    const span = duration / (1 + (n - 1) * 0.32);
    for (let i = 0; i < n; i++) {
      const age = t - i * span * 0.32;
      const col = l.multi ? rainbow(i, n, t) : l.color || "#ffffff";
      ringBurst(ctx, CX, CY, age, { r0: 64, r1: 850, sq: 0.55, dur: span, rot: 0, w: 52 * power, col });
    }
  }
  function paint(ctx, l, values, t, p, image) {
    l = p?.style || l;
    if (!ctx || !(l.w > 0 && l.h > 0) || !Number.isFinite(t) || t < 0) return;
    const power = clamp((l.intensity ?? 80) / 100);
    const time = t * clamp(l.rate ?? 1, 0.1, 5);
    ctx.save();
    try {
      switch (l.effect) {
        case "ocean":
          return ocean(ctx, l, time, power);
        case "fleet":
          return fleet(ctx, l, time, power, t, image);
        case "wave":
          return wave(ctx, l, time, power, t, image);
        case "clouds":
          return clouds(ctx, l, time, power);
        case "led":
          return led(ctx, l, time, power);
        case "particles":
          return particles(ctx, l, time, power, image);
      }
      if (power <= 0) return;
      ctx.scale(l.w / W, l.h / H);
      switch (l.effect) {
        case "rays":
          return rays(ctx, l, time, power);
        case "lines":
          return lines(ctx, l, time, power);
        case "confetti":
        case "coins":
          return shower(ctx, l, time, power);
        case "fireworks":
          return fireworks(ctx, l, time, power);
        case "burst":
          return burst(ctx, l, t, power);
        case "flash":
          flash(ctx, ctx.globalAlpha * power * (1 - clamp(t / (l.grow || 0.14))), l.color || "#ffffff");
      }
    } finally {
      ctx.restore();
    }
  }
  window.AlertEffects = { paint };
})();

;
// alert-show/design-draw.js
(function() {
  "use strict";
  const W = 1920, H = 1080;
  const limit = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const num = (n, fallback = 0) => Number.isFinite(n) ? limit(n, -16384, 16384) : fallback;
  const rad = (degrees) => num(degrees) * Math.PI / 180;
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
    const amount = String(values.amount || "").replace(/,/g, "").match(/-?\d+(?:\.\d+)?/);
    const init = {
      source: code.draw,
      duration: design.duration,
      params: code.params,
      event: { ...values, type: values.event || design.event, amountValue: amount ? Number(amount[0]) : 0 }
    };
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
      watchdog = setTimeout(() => error("DRAW_LIMIT"), first ? 1500 : 450);
      worker.postMessage(first ? { ...init, t: sent } : { t: sent });
    }
    function frame(t) {
      if (closed || !Number.isFinite(t)) return;
      requested = limit(t, 0, design.duration);
      if (pending) return pending;
      if (painted === requested) return;
      pending = new Promise((resolve) => {
        complete = resolve;
      });
      request();
      return pending;
    }
    async function accept({ data }) {
      clearTimeout(watchdog);
      if (closed) return;
      if (data.error) return error(data.error);
      try {
        if (!Array.isArray(data.commands) || data.commands.length > 1200) throw new Error("DRAW_LIMIT");
        if (!still || sent === requested) {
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
          if (!still || sent === requested) {
            render(ctx, data.commands, elements, motions, images);
            painted = sent;
          }
        }
        if (sent !== requested) request();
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
    return { frame, stop };
  }
  window.AlertDrawing = { create };
})();

;
// alert-show/design-composition.js
(function() {
  "use strict";
  const D = window.AlertDesign;
  function expand(design, values, cues) {
    const list = design.layers.slice(), scopes = /* @__PURE__ */ new Map(), instances = /* @__PURE__ */ new Map(), containers = /* @__PURE__ */ new Map(), groups = /* @__PURE__ */ new Map();
    let id = D.maxLayers;
    for (const host of design.layers) {
      if (D.isFrame(host)) groups.set(host.group, host);
      if (host.effect !== "component" || !host.visible) continue;
      const comp = design.components.find((c) => c.id === host.component);
      const scope = { host, comp, cues: D.resolveCues(comp, values), time: -1 };
      const wrapper = { ...D.layer({ type: "effect", effect: "group", enter: "none", exit: "none", x: 960, y: 540 }), group: ++id };
      const hostId = ++id;
      containers.set(host, hostId);
      groups.set(hostId, host);
      wrapper.inside = hostId;
      groups.set(wrapper.group, wrapper);
      const remap = /* @__PURE__ */ new Map([[0, wrapper.group]]);
      for (const l of comp.layers) if (D.isFrame(l)) remap.set(l.group, ++id);
      scope.wrapper = wrapper;
      instances.set(host, scope);
      list.push(wrapper);
      scopes.set(wrapper, scope);
      for (const src of comp.layers) {
        const child = { ...src, inside: remap.get(src.inside || 0) };
        if (D.isFrame(src)) {
          child.group = remap.get(src.group);
          groups.set(child.group, child);
        }
        scopes.set(child, scope);
        list.push(child);
      }
    }
    function time(l, t) {
      const scope = scopes.get(l);
      if (!scope) return t;
      if (scope.time !== t) {
        const { host, comp } = scope, p = sample(host, t);
        const raw = p && p.elapsed * (p.style || host).speed + host.offset;
        scope.time = t;
        scope.at = p && (host.loop || raw < comp.duration * host.repeat) ? raw % comp.duration : -1;
      }
      return scope.at;
    }
    function local(l, t) {
      const scope = scopes.get(l);
      if (!scope) return D.poseAt(l, t, design.duration, cues);
      if (t < 0) return null;
      if (l !== scope.wrapper) return D.poseAt(l, t, scope.comp.duration, scope.cues);
      const p = D.wholeAt(scope.comp, t, scope.cues);
      if (p) {
        p.x += 960;
        p.y += 540;
      }
      return p;
    }
    const cache = /* @__PURE__ */ new Map();
    let last = -1;
    function sample(l, t) {
      if (t !== last) {
        cache.clear();
        last = t;
      }
      if (!cache.has(l)) cache.set(l, local(l, time(l, t)));
      return cache.get(l);
    }
    function reset() {
      cache.clear();
      for (const l of containers.keys()) {
        const scope = instances.get(l);
        scope.time = -1;
      }
    }
    return { list, groups, containers, time, local, sample, scopes, reset };
  }
  function soundtrack({ design, message, defaultSound, media, fail, onStop, still }) {
    const tracks = [];
    if (!still && !message.muted && message.volume > 0) for (const s of [design.sound, ...design.audio || []]) {
      if (!s.enabled || !s.volume && !s.envelope?.length) continue;
      const el = new Audio();
      const [tier, ix] = s.source.split(":");
      const stock = window.VARS?.[tier]?.[ix] && window.__alertStage?.sfxBase(tier, Number(ix));
      el.preload = "auto";
      el.onerror = () => fail(new Error("MEDIA"));
      el.loop = !!s.loop;
      el.src = s.asset ? media(s.asset) : stock ? stock + ".ogg" : defaultSound;
      tracks.push({ s, el });
      onStop(() => {
        el.onerror = null;
        el.pause();
        el.removeAttribute("src");
        el.load();
      });
    }
    return (t, original) => {
      for (const track of tracks) {
        const { s, el } = track;
        if (t < s.delay || track.done) continue;
        if (s.end > s.delay && t >= s.end || el.ended) {
          el.pause();
          track.done = true;
          continue;
        }
        if (!track.started) {
          track.started = true;
          if (!s.asset && !s.source) el.playbackRate = Math.max(0.25, Math.min(4, original / design.duration));
          if (s.offset) el.currentTime = s.offset;
          el.play().catch(fail);
        }
        const left = !el.loop && Number.isFinite(el.duration) ? (el.duration - el.currentTime) / el.playbackRate : Infinity;
        const gain = window.AlertMotion.gainAt(s, t, Math.min(left, design.duration - t), D.ease);
        el.volume = Math.min(1, Math.max(0, message.volume * gain));
      }
    };
  }
  function batches(design) {
    const map = /* @__PURE__ */ new Map();
    if (design.layers.length < 24 || design.code.enabled && design.code.draw) return map;
    const ok = (l) => l.visible && l.effect === "shape" && !l.inside && l.w <= 256 && l.h <= 256 && !l.tracks && !l.stack?.length && !l.grade && !l.link?.track && (!l.blend || l.blend === "normal") && !l.hue && l.brightness === 100 && l.saturation === 100 && l.colorFx === "none" && ![l.enter, l.exit].some((k) => k === "glitch" || k === "smear") && l.frames.every((k) => !k.shift && k.colorFx === "none");
    let run = [], count = 0;
    function end() {
      if (run.length >= 24 && count < 4) {
        map.set(run[0], run);
        for (let i = 1; i < run.length; i++) map.set(run[i], null);
        count++;
      }
      run = [];
    }
    for (const l of design.layers) {
      if (!ok(l)) {
        end();
        continue;
      }
      if (run.length && run[0].behind !== l.behind) end();
      run.push(l);
    }
    end();
    return map;
  }
  function sprites(items, world, sample) {
    const atlas = document.createElement("canvas");
    const sheet = document.createElement("canvas");
    let x = 0, y = 0, row = 0;
    const cells = items.map((l) => {
      const w = Math.ceil(l.w), h = Math.ceil(l.h);
      if (x + w + 2 > 2048) {
        x = 0;
        y += row;
        row = 0;
      }
      const cell = { l, x: x + 1, y: y + 1, w, h };
      row = Math.max(row, h + 2);
      x += w + 2;
      return cell;
    });
    if (y + row > 2048) return null;
    atlas.width = 2048;
    atlas.height = y + row;
    const a = atlas.getContext("2d");
    for (const cell of cells) {
      const { l, x: x2, y: y2 } = cell;
      a.setTransform(1, 0, 0, 1, x2, y2);
      window.AlertGraphics.paint(a, l);
    }
    Object.assign(sheet.style, { position: "absolute", inset: "0", width: "100%", height: "100%", visibility: "visible" });
    if (items[0].behind) sheet.style.zIndex = "-1";
    world.appendChild(sheet);
    const ctx = sheet.getContext("2d");
    return (time, resolution) => {
      const w = Math.ceil(1920 * resolution), h = Math.ceil(1080 * resolution);
      if (sheet.width !== w || sheet.height !== h) {
        sheet.width = w;
        sheet.height = h;
      } else {
        ctx.resetTransform();
        ctx.clearRect(0, 0, w, h);
      }
      for (const cell of cells) {
        const { l, x: x2, y: y2 } = cell, p = sample(l, time);
        if (!p || p.alpha <= 0 || p.scale <= 0) continue;
        const angle = p.angle * Math.PI / 180, c = Math.cos(angle) * p.scale, s = Math.sin(angle) * p.scale;
        const sx = l.flipX ? -1 : 1, sy = l.flipY ? -1 : 1;
        ctx.setTransform(c * sx * w / 1920, s * sx * h / 1080, -s * sy * w / 1920, c * sy * h / 1080, p.x * w / 1920, p.y * h / 1080);
        ctx.globalAlpha = Math.min(p.alpha, 1);
        ctx.drawImage(atlas, x2, y2, cell.w, cell.h, -l.w / 2, -l.h / 2, l.w, l.h);
      }
    };
  }
  window.AlertComposition = { expand, soundtrack, batches, sprites };
})();

;
// alert-show/design-brush.js
(function() {
  "use strict";
  const B = window.AlertBrush, D = window.AlertDesign;
  const phase = (m, p) => {
    const q = lin(m, 0, p.span);
    switch (p.curve) {
      case "smooth":
        return eio(q);
      case "out":
        return eo(q);
      case "quint":
        return eo5(q);
      case "in":
        return ei(q);
      case "back":
        return eback(q, p.overshoot);
      default:
        return q;
    }
  };
  function camera(c, p, e, children) {
    const { x, y, t, m, pk, signal } = e;
    const level = signal(p.levels).level;
    const q = p.swellEnd > p.swellAt ? eio(lin(m, p.swellAt, p.swellEnd)) : 0;
    const z = p.zoom + pk * p.boost + level * p.grow + Math.min(Math.max(m, 0), p.driftEnd) * p.drift;
    camV2(c, x, y, Math.max(1e-3, z));
    shakeAt(c, t, (p.jitter + pk * p.kick + level * p.stepKick + q * p.swell) * p.strength);
    children(e.box);
  }
  function moving(c, p, e, children) {
    const k = phase(e.m, p);
    const x = (1 - k) * p.fromX + k * p.toX + e.x - 960, y = (1 - k) * p.fromY + k * p.toY + e.y - 540;
    if (p.move) c.translate(x, y);
    children({ x, y, k, r: 0 });
  }
  function iris(c, p, e, children) {
    const k = phase(e.m, p), r = p.radius * k;
    if (r <= 2) return;
    const x = e.x + Math.sin(e.t * p.rateX) * p.swayX, y = e.y + Math.cos(e.t * p.rateY) * p.swayY;
    c.save();
    c.beginPath();
    c.arc(x, y, r, 0, 7);
    c.clip();
    children({ x, y, r, k });
    c.restore();
    c.beginPath();
    c.arc(x, y, Math.max(0, r + p.offset), 0, 7);
    if (p.border) {
      c.lineWidth = p.border;
      c.strokeStyle = p.edge;
      c.stroke();
    }
    if (p.band) {
      const g = c.createLinearGradient(0, y - r, 0, y + r);
      g.addColorStop(0, p.top);
      g.addColorStop(1, p.endColor);
      c.lineWidth = p.band;
      c.strokeStyle = g;
      c.stroke();
    }
    if (p.ticks && p.line) {
      c.globalAlpha *= p.tickAlpha;
      c.strokeStyle = p.tickColor;
      c.lineWidth = p.line;
      c.beginPath();
      c.moveTo(x - r, y);
      c.lineTo(x - r + p.ticks, y);
      c.moveTo(x + r, y);
      c.lineTo(x + r - p.ticks, y);
      c.moveTo(x, y - r);
      c.lineTo(x, y - r + p.ticks);
      c.moveTo(x, y + r);
      c.lineTo(x, y + r - p.ticks);
      c.stroke();
    }
  }
  function panel(c, p, e, children) {
    moving(c, { ...p, move: true }, e, () => {
      function path() {
        c.beginPath();
        p.vertices.forEach(({ u, v }, i) => i ? c.lineTo(u, v) : c.moveTo(u, v));
        c.closePath();
      }
      c.save();
      path();
      c.clip();
      children(e.box);
      c.restore();
      path();
      c.lineJoin = "miter";
      if (p.border) {
        c.lineWidth = p.border;
        c.strokeStyle = p.edge;
        c.stroke();
      }
      if (p.inner) {
        c.lineWidth = p.inner;
        c.strokeStyle = p.color;
        c.stroke();
      }
    });
  }
  function rectangle(c, p, e) {
    const { layer, box, m } = e;
    const inside = p.mode === "aperture";
    const x = inside ? box.x : e.x + (p.relative ? box.x : 0), y = inside ? box.y : e.y + (p.relative ? box.y : 0);
    const w = inside ? box.r * 2 : layer.w, h = inside ? box.r * 2 : layer.h;
    if (p.mode !== "solid") {
      const g = c.createLinearGradient(0, y - h / 2, 0, y + h / 2);
      g.addColorStop(0, p.fill);
      g.addColorStop(p.stop, p.endColor);
      c.fillStyle = g;
    } else {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(p.fill.slice(i, i + 2), 16));
      c.fillStyle = "rgba(" + [r, g, b, p.alpha * (p.fade ? eo(lin(m, 0, p.fade)) : 1)].join(",") + ")";
    }
    if (p.mode !== "solid") c.globalAlpha *= p.alpha * (p.fade ? eo(lin(m, 0, p.fade)) : 1);
    c.fillRect(x - w / 2, y - h / 2, w, h);
  }
  const groups = { iris, panel, travel: moving, camera, rectangle };
  const metadata = (l) => l.brush?.kind === "beat" || l.brush?.kind === "transition";
  const origin = { x: 0, y: 0, r: 0, k: 0 };
  function create({ comp, design, values, world, canvas, media, mediaReady, jobs, still, onStop, lang }) {
    const images = /* @__PURE__ */ new Map(), members = /* @__PURE__ */ new Map(), runs = /* @__PURE__ */ new Map(), roots = [], boxes = {};
    const indices = new Map(design.layers.map((l, i) => [l, i]));
    const brushes = comp.list.filter((l) => l.effect === "paint");
    if (!brushes.length) return null;
    const signals = /* @__PURE__ */ new Map(), exits = /* @__PURE__ */ new Map(), effects = /* @__PURE__ */ new Map(), scratch = [];
    let depth = 0;
    function filtered(c, l, time, box, pos) {
      let data = effects.get(l);
      if (!data) {
        const node = document.createElement("div");
        const layer2 = { ...l, w: 1920, h: 1080 };
        const filter = window.AlertStack.create(node, layer2);
        data = { node, filter, pose: (t) => comp.local(l, t) };
        effects.set(l, data);
        onStop(() => filter.stop());
      }
      const stage = scratch[depth] ||= document.createElement("canvas");
      if (stage.width !== c.canvas.width || stage.height !== c.canvas.height) {
        stage.width = c.canvas.width;
        stage.height = c.canvas.height;
      }
      const layer = stage.getContext("2d");
      layer.resetTransform();
      layer.clearRect(0, 0, stage.width, stage.height);
      layer.setTransform(c.getTransform());
      depth++;
      try {
        paint(layer, l, time, box, true);
      } finally {
        depth--;
      }
      const active = pos.style ? { ...pos, style: { ...pos.style, w: 1920, h: 1080 } } : pos;
      data.filter.update(active, comp.time(l, time), data.pose);
      c.save();
      c.resetTransform();
      if (data.node.style.filter) c.filter = data.node.style.filter;
      if (l.blend && l.blend !== "normal") c.globalCompositeOperation = l.blend === "plus-lighter" ? "lighter" : l.blend;
      c.drawImage(stage, 0, 0);
      c.restore();
    }
    for (const l of brushes) {
      const icon = l.brush.params.icon;
      if (l.visible && icon) {
        const url = icon === "custom" && l.asset ? media(l.asset) : ["gift_body", "rocket", "crest", "fin_arch", "xmas10_cflake", "xmas10_star", "xmas10_tree"].includes(icon) ? "assets/" + icon + ".webp" : "";
        if (url) jobs.push(mediaReady(new Image(), url).then((img) => images.set(l, img)));
      }
      if (metadata(l)) {
        if (l.brush.kind === "transition" && l.visible) exits.set(comp.scopes.get(l), l);
        continue;
      }
      if (comp.groups.get(l.inside)?.effect === "paint") {
        if (!members.has(l.inside)) members.set(l.inside, []);
        members.get(l.inside).push(l);
      }
    }
    let last;
    for (const l of comp.list) {
      if (!l.visible || metadata(l) || comp.groups.get(l.inside)?.effect === "paint") continue;
      if (l.effect !== "paint") {
        last = null;
        continue;
      }
      const isolated = l.stack?.length || l.grade;
      if (!last || isolated || last.behind !== l.behind || last.inside !== l.inside) {
        last = l;
        runs.set(l, []);
        roots.push(l);
      }
      runs.get(last).push(l);
      if (isolated) last = null;
    }
    const direct = !design.base.visible && roots.length === 1 && !roots[0].inside && !design.layers.some((l) => l.visible && l.effect !== "paint");
    const expand = (text) => D.expand(text, values);
    let frameTime;
    function clocks(l, t) {
      if (frameTime !== t) {
        signals.clear();
        frameTime = t;
      }
      const scope = comp.scopes.get(l);
      if (!signals.has(scope)) {
        const at = comp.time(l, t);
        const list = (scope?.comp || design).layers.filter((x) => x.brush?.kind === "beat").map((x) => window.AlertMotion.styleAt(x, at, D.ease));
        signals.set(scope, B.signals(list, at));
      }
      return signals.get(scope);
    }
    function paint(c, l, time, box, isolated = false) {
      const pos = comp.sample(l, time);
      if (!pos || pos.alpha <= 0) return;
      if (!isolated && comp.groups.get(l.inside)?.effect === "paint" && (l.stack?.length || l.grade))
        return filtered(c, l, time, box, pos);
      const active = pos.style || l;
      const { kind, params, origin: start, beat } = active.brush;
      const schema = B.tools.get(kind), t = comp.time(l, time), signal = clocks(l, time);
      const e = {
        x: pos.x,
        y: pos.y,
        t,
        m: (t - start) * active.speed,
        elapsed: pos.elapsed,
        layer: active,
        box,
        family: l.fontAsset || params.family && (l.systemFont || l.font === params.family) ? window.AlertFonts.family(l) : "",
        image: images.get(l),
        values,
        expand,
        signal,
        pos,
        ...signal(beat)
      };
      const x = pos.x, y = pos.y;
      const parent = still && indices.has(l) ? c.getTransform() : null;
      c.save();
      try {
        if (pos.angle || pos.skew || pos.scale !== 1 || l.flipX || l.flipY) {
          c.translate(x, y);
          if (pos.angle) c.rotate(pos.angle * Math.PI / 180);
          c.scale(pos.scale * (l.flipX ? -1 : 1), pos.scale * (l.flipY ? -1 : 1));
          if (pos.skew) c.transform(1, 0, Math.tan(pos.skew * Math.PI / 180), 1, 0, 0);
          c.translate(-x, -y);
        }
        if (!isolated && l.blend && l.blend !== "normal") c.globalCompositeOperation = l.blend === "plus-lighter" ? "lighter" : l.blend;
        c.globalAlpha *= Math.min(1, pos.alpha);
        const filter = window.AlertPieces.filters(active, pos);
        if (filter) c.filter = filter;
        if (parent) {
          const matrix = c.getTransform();
          let px = x + (params.relative ? box.x : 0), py = y + (params.relative ? box.y : 0), bw = l.w, bh = l.h;
          if (kind === "iris") bw = bh = params.radius * 2 + params.border;
          if (kind === "rectangle" && params.mode === "aperture") {
            px = box.x;
            py = box.y;
            bw = bh = box.r * 2;
          }
          if (kind === "panel") {
            const k = phase(e.m, params);
            const xs = params.vertices.map((v) => v.u), ys = params.vertices.map((v) => v.v);
            bw = Math.max(...xs) - Math.min(...xs);
            bh = Math.max(...ys) - Math.min(...ys);
            px = Math.min(...xs) + bw / 2 + (1 - k) * params.fromX + k * params.toX + x - 960;
            py = Math.min(...ys) + bh / 2 + (1 - k) * params.fromY + k * params.toY + y - 540;
          }
          if (kind === "plate") {
            bw = params.width;
            bh = params.height;
          }
          if (kind === "sprite" || kind === "cloud" || kind === "sea") {
            px += (params.driftX || 0) * e.m;
            py += (params.driftY || 0) * e.m;
            if (kind === "sea") {
              bw = params.useRadius ? box.r * 2 : params.width;
              bh = Math.max(params.band, params.amplitude * 2, 40);
            }
            if (kind === "sprite") {
              bh = params.size;
              bw = bh * l.w / l.h;
              if (params.pivot === "face") {
                bw = Math.min(bw, 650);
                bh = Math.min(bh, 500);
              }
              if (params.enter === "slide") {
                const u = 1 - eo5(lin(e.m, params.start, params.start + params.duration));
                px += u * params.fromX;
                py += u * params.fromY;
              }
            }
          }
          const inv = parent.inverse();
          const h = Math.hypot(matrix.a, matrix.b);
          boxes[indices.get(l)] = {
            x: matrix.a * px + matrix.c * py + matrix.e,
            y: matrix.b * px + matrix.d * py + matrix.f,
            w: bw * h,
            h: bh * h,
            angle: Math.atan2(matrix.b, matrix.a) * 180 / Math.PI,
            inverse: [inv.a, inv.b, inv.c, inv.d]
          };
        }
        const children = (next) => {
          for (const inner of members.get(l.group) || []) paint(c, inner, time, next);
        };
        let p = pos.style ? B.fields(schema.params, params) : params;
        if (active.brush.translations?.[lang]) p = { ...p, ...active.brush.translations[lang] };
        if (pos.caption && "text" in p) p = { ...p, text: pos.caption };
        if (pos.face && "finish" in p && ["rainbow", "gold"].includes(pos.face)) p = { ...p, finish: pos.face };
        if (schema.category === "core") groups[kind](c, p, e, children);
        else schema.draw(c, kind, p, e);
      } finally {
        c.restore();
      }
    }
    function make(l) {
      const run = runs.get(l);
      if (!run) return;
      const sheet = direct ? canvas : document.createElement("canvas");
      const ctx = sheet.getContext("2d");
      if (!direct) {
        sheet.width = sheet.height = 1;
        Object.assign(sheet.style, { position: "absolute", left: 0, top: 0, width: "1920px", height: "1080px" });
        if (l.behind && !l.inside) sheet.style.zIndex = "-1";
        world.appendChild(sheet);
      }
      const resize = Math.min(1, Math.sqrt(8 / Math.max(1, runs.size)));
      const width = Math.round(1920 * resize), height = Math.round(1080 * resize);
      function render(t) {
        if (!direct && !run.some((r) => comp.sample(r, t))) {
          if (sheet.width > 1) sheet.width = sheet.height = 1;
          sheet.style.visibility = "hidden";
          return;
        }
        if (sheet.width !== width || sheet.height !== height) {
          sheet.width = width;
          sheet.height = height;
        }
        sheet.style.visibility = "visible";
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-over";
        ctx.filter = "none";
        ctx.clearRect(0, 0, width, height);
        const draw = (c) => {
          if (resize !== 1) c.setTransform(width / 1920, 0, 0, height / 1080, 0, 0);
          for (const item of run) paint(c, item, t, origin);
        };
        const scope = comp.scopes.get(l), exit = exits.get(scope), at = comp.time(l, t);
        const end = exit?.end > exit?.delay ? exit.end : (scope?.comp || design).duration;
        const p = exit && window.AlertMotion.styleAt(exit, at, D.ease).brush.params;
        if (exit && at >= end) return;
        if (exit && at >= end - p.span && resize === 1) {
          const k = lin(at, end - p.span, end - Math.min(p.tail, p.span - 1e-3));
          exitV2(ctx, k, Math.floor(at * 60), draw, p.kind);
        } else draw(ctx);
      }
      return { l, el: sheet, ink: render };
    }
    function reset() {
      if (still) for (const key in boxes) delete boxes[key];
    }
    return { make, boxes, direct, reset };
  }
  window.AlertBrushRenderer = { create };
})();

;
// alert-show/design-stage.js
(function() {
  "use strict";
  const D = window.AlertDesign;
  const media = (key) => window.parent.AlertDemoMedia(key);
  const clamp = (n) => Math.min(1, Math.max(0, n));
  function node(tag, parent, css) {
    const el = document.createElement(tag);
    if (css) Object.assign(el.style, css);
    if (parent) parent.appendChild(el);
    return el;
  }
  function scriptResult(values, source, onStop) {
    if (!source.trim()) return Promise.resolve("");
    return new Promise((resolve, reject) => {
      const worker = new Worker("design-script.js");
      const timer = setTimeout(() => finish(), 1e3);
      function finish(value) {
        clearTimeout(timer);
        worker.terminate();
        if (typeof value === "string") resolve(value);
        else reject(new Error("SCRIPT"));
      }
      onStop(() => finish(""));
      worker.onmessage = (e) => finish(e.data?.result);
      worker.onerror = () => finish();
      worker.postMessage({ js: source, values });
    });
  }
  function codeLayer(world, code, values) {
    if (code.css.includes("<") || /@import|url\s*\(/i.test(code.css)) throw new Error("CSS");
    const input = document.createElement("template");
    input.innerHTML = code.html;
    const clean = document.createElement("div");
    let limit = 200;
    function copy(src, parent, depth) {
      if (--limit < 0 || depth > 14) throw new Error("HTML");
      if (src.nodeType === Node.TEXT_NODE) {
        parent.appendChild(document.createTextNode(D.expand(src.textContent, values)));
        return;
      }
      if (src.nodeType !== Node.ELEMENT_NODE) return;
      const tag = src.localName;
      if (!["div", "span", "p", "b", "i", "em", "strong", "br", "small", "h1", "h2", "h3", "section", "aside", "label", "ruby", "rt"].includes(tag)) throw new Error("HTML");
      const dest = node(tag, parent);
      dest.className = src.getAttribute("class") || "";
      dest.id = src.id || "";
      src.childNodes.forEach((child) => copy(child, dest, depth + 1));
    }
    input.content.childNodes.forEach((child) => copy(child, clean, 0));
    const frame = node("iframe", null, { position: "absolute", inset: 0, width: "100%", height: "100%", border: 0, pointerEvents: "none" });
    frame.setAttribute("sandbox", "");
    frame.srcdoc = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><style>body{margin:0;color:white;font:64px sans-serif;overflow:hidden}` + code.css + "</style>" + clean.innerHTML;
    world.appendChild(frame);
  }
  const F = window.AlertFonts;
  const textLayers = /* @__PURE__ */ new WeakMap();
  function textLayer(box, l, values) {
    const art = window.AlertPieces.sprite(l, values);
    textLayers.set(box, art.attach(box));
  }
  const positionAt = D.poseAt;
  const filters = window.AlertPieces.filters;
  function colorFilter(l, pos) {
    const base = filters(l, pos);
    if (!pos.tear) return base;
    if (pos.smear) return base + " url(#ad-smear)";
    return base + " url(#ad-split)" + (pos.skew > 0 ? " hue-rotate(-12deg)" : "");
  }
  function smear(t) {
    let filter = document.getElementById("ad-smear");
    if (!filter) {
      const source = document.getElementById("ad-split");
      filter = source.cloneNode(true);
      filter.id = "ad-smear";
      const merge = filter.querySelector("feMerge");
      for (const tag of filter.querySelectorAll("feOffset[data-y],feMergeNode:not(:first-child)")) tag.remove();
      for (let i2 = 0; i2 < 23; i2++) {
        const slice = document.createElementNS(filter.namespaceURI, "feOffset");
        slice.setAttribute("in", "rgb");
        slice.setAttribute("height", String(7e-3 + i2 * 29 % 19 * 18e-4));
        slice.setAttribute("result", "line" + i2);
        filter.insertBefore(slice, merge);
        const combine = document.createElementNS(filter.namespaceURI, "feMergeNode");
        combine.setAttribute("in", "line" + i2);
        merge.append(combine);
      }
      source.after(filter);
    }
    const beat = Math.floor(t * 50);
    let i = 0;
    for (const band of filter.querySelectorAll("feOffset[result]")) {
      band.setAttribute("y", String((i + 0.4 + 0.4 * Math.sin(beat * 7 + i * 17)) / 23));
      band.setAttribute("dx", String(0.17 * Math.sin(beat * 17 + i * 3.1)));
      i++;
    }
  }
  function pose(el, l, t, duration, cues, pos = positionAt(l, t, duration, cues)) {
    el.style.visibility = pos ? "visible" : "hidden";
    if (!pos) return false;
    l = pos.style || l;
    const { x, y, scale, alpha } = pos;
    el.style.transform = "translate(" + (x - l.w / 2) + "px," + (y - l.h / 2) + "px) rotate(" + pos.angle + "deg) scale(" + (l.flipX ? -scale : scale) + "," + (l.flipY ? -scale : scale) + ")";
    el.style.opacity = String(alpha);
    if (pos.smear) smear(t);
    if (pos.skew) el.style.transform += " skewX(" + pos.skew + "deg)";
    el.style.filter = colorFilter(l, pos);
    if (l.type === "text") textLayers.get(el)?.draw(pos);
    return pos;
  }
  function create(message, canvas, defaultSound) {
    const design = D.normalize(message.design);
    const values = D.values({ ...message, eventType: design.event });
    if (!values.name || message.anonymous) {
      values.name = design.event === "donation" ? { "zh-TW": "匿名", en: "Anonymous", ja: "匿名", ko: "익명", "zh-CN": "匿名" }[message.lang] || "Anonymous" : { "zh-TW": "觀眾", en: "Viewer", ja: "視聴者", ko: "시청자", "zh-CN": "观众" }[message.lang] || "Viewer";
    }
    const cues = D.resolveCues(design, values);
    const still = typeof message.frameAt === "number";
    const pieces = window.AlertPieces.create(design, values, positionAt, still);
    const world = node("div", document.body, {
      position: "absolute",
      left: "50%",
      top: "50%",
      width: "1920px",
      height: "1080px",
      overflow: "hidden",
      visibility: "hidden",
      pointerEvents: "none"
    });
    world.id = "design-stage";
    const light = node("div", world, { position: "absolute", inset: "-50%", zIndex: 1, opacity: 0, visibility: "hidden" });
    let wholeScale = 1, wholeAngle = 0, wholeSkew = 0;
    const resize = () => {
      world.style.transform = "translate(-50%, -50%) rotate(" + wholeAngle + "deg) scale(" + Math.min(innerWidth / 1920, innerHeight / 1080) * wholeScale + ") skewX(" + wholeSkew + "deg)";
    };
    window.addEventListener("resize", resize);
    resize();
    const cleanup = [], layers = [], animations = [], masks = /* @__PURE__ */ new Map();
    const comp = window.AlertComposition.expand(design, values, cues);
    const needsGlow = (l) => l.glow || l.tracks?.glow?.length;
    const scene = comp.list.filter((l) => l.effect !== "paint" && l.effect !== "component" && !(D.isFrame(l) && l.shape === "none") && l.type === "effect" && l.visible && (l.effect !== "art" || needsGlow(l)));
    const area = scene.reduce((sum, l) => sum + l.w * l.h * (D.isFrame(l) ? 2 : 1), 0);
    let ticks = 0, meterStart = 0;
    let resolution = Math.min(1, Math.max(0.5, innerWidth / 1920), Math.sqrt(38e6 / Math.max(1, area)));
    const initial = resolution;
    function surface(box) {
      const sheet = node("canvas", box, { position: "absolute", inset: "0", width: "100%", height: "100%" });
      sheet.width = sheet.height = 1;
      return sheet;
    }
    function paint(layer, pos) {
      const { sheet, rim, clip, image } = layer;
      const l = pos?.style || layer.l;
      if (!pos) {
        if (sheet.width > 1) sheet.width = sheet.height = 1;
        if (rim && rim.width > 1) rim.width = rim.height = 1;
        return;
      }
      const w = Math.ceil(l.w * resolution), h = Math.ceil(l.h * resolution);
      const dirty = sheet.width !== w || sheet.height !== h;
      if (l.effect === "art") {
        if (l.glowCycle) sheet.style.filter = "hue-rotate(" + Math.round(pos.cycle * 360) + "deg)";
        const stampKey = l.glow + " " + l.glowColor;
        if (!dirty && layer.stampKey === stampKey || !image) return;
        layer.stampKey = stampKey;
        sheet.width = w;
        sheet.height = h;
        window.AlertGraphics.sticker(sheet, l, image);
        return;
      }
      const graphics = D.isFrame(l) || ["shape", "ticker", "badge"].includes(l.effect);
      if (!dirty && !pos.style && (clip || l.effect === "shape")) return;
      function start(target) {
        if (dirty) {
          target.width = w;
          target.height = h;
        }
        const ctx2 = target.getContext("2d");
        ctx2.setTransform(w / l.w, 0, 0, h / l.h, 0, 0);
        ctx2.clearRect(0, 0, l.w, l.h);
        return ctx2;
      }
      if (clip) {
        clip.style.overflow = l.shape === "none" ? "visible" : "hidden";
        clip.style.clipPath = window.AlertGraphics.clip(l);
        window.AlertGraphics.rim(start(rim), l);
      }
      const ctx = start(sheet);
      ctx.save();
      try {
        const painter = graphics ? window.AlertGraphics : window.AlertEffects;
        painter.paint(ctx, l, values, pos.elapsed, pos, image);
      } finally {
        ctx.restore();
      }
    }
    let ink, closed = false, draw = window.draw, soundtrack, drawing, portrait = null, nativeDuration;
    const onStop = (fn) => cleanup.push(fn);
    const fail = (error) => {
      if (!closed && window.parent !== window) window.parent.postMessage({
        source: "alert-show-stage",
        type: "design-warning",
        id: message.id,
        error: error.name === "NotAllowedError" ? "AUTOPLAY" : error.message || "MEDIA"
      }, location.origin);
    };
    function mediaReady(el, src) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => done(false), 1800);
        function done(ok) {
          clearTimeout(timer);
          el.onload = el.onerror = el.onloadeddata = null;
          if (ok) resolve(el);
          else reject(new Error("MEDIA"));
        }
        onStop(() => done(false));
        el.onload = el.onloadeddata = () => done(true);
        el.onerror = () => done(false);
        el.src = window.AlertDemoArt?.[src] || src;
      });
    }
    async function drawingImage(asset, motion, img = new Image()) {
      const src = media(asset);
      const type = asset.endsWith(".gif") ? "image/gif" : asset.endsWith(".webp") ? "image/webp" : "";
      if (!type || still || !window.ImageDecoder) return mediaReady(img, src);
      const controller = new AbortController();
      onStop(() => controller.abort());
      const timer = setTimeout(() => controller.abort(), 1800);
      try {
        const response = await fetch(src, { signal: controller.signal });
        if (!response.ok) throw new Error("MEDIA");
        const data = await response.arrayBuffer();
        if (closed) return;
        if (type === "image/gif" || new Uint8Array(data)[15] === 88 && new Uint8Array(data)[20] & 2) {
          const animation = await window.AlertPieces.animation(data, type, motion, onStop, fail).catch(fail);
          if (closed) return;
          if (animation) {
            animations.push(animation);
            return animation.canvas;
          }
        }
        const url = URL.createObjectURL(new Blob([data], { type }));
        onStop(() => URL.revokeObjectURL(url));
        return mediaReady(img, url);
      } finally {
        clearTimeout(timer);
      }
    }
    async function prepare() {
      const jobs = [];
      const { code } = design;
      let mascot;
      if (design.base.visible) {
        if (design.portrait) jobs.push(drawingImage(design.portrait, design.variant === 0 && ["sub", "g1"].includes(design.tier) ? design.faceBox : design.base).then((img) => {
          portrait = img;
        }));
        if (design.mascot) jobs.push(drawingImage(design.mascot, design.base).then((img) => {
          mascot = img;
        }));
      }
      soundtrack = window.AlertComposition.soundtrack({ design, message, defaultSound, media, fail, onStop, still });
      const native = [...Object.values(design.pieces), design.titleBox, design.lineBox];
      const batches = window.AlertComposition.batches(design);
      ink = window.AlertBrushRenderer.create({ comp, design, values, world, canvas, media, mediaReady, jobs, still, onStop, lang: message.lang });
      for (const l of [...comp.list, ...native]) {
        if (l.effect === "paint") {
          if (l.fontAsset || l.brush.params.family && (l.systemFont || l.font === l.brush.params.family)) jobs.push(F.load(l, values, onStop));
          const part = ink.make(l);
          if (part) layers.push(part);
          continue;
        }
        if (batches.has(l)) {
          const group = batches.get(l);
          if (!group) continue;
          const batch = window.AlertComposition.sprites(group, world, comp.sample);
          if (batch) {
            layers.push({ l, batch });
            continue;
          }
          for (const item of group) batches.delete(item);
        }
        if (!l.visible || !l.type) continue;
        let parent = l;
        while (parent.inside && parent.visible) parent = comp.groups.get(parent.inside);
        if (!parent.visible) continue;
        const piece = native.includes(l);
        const box = node("div", world, { position: "absolute", top: 0, left: 0, width: l.w + "px", height: l.h + "px", display: "flex", alignItems: "center", visibility: "hidden" });
        const layer = { el: box, l, piece };
        if (l.blend && l.blend !== "normal") box.style.mixBlendMode = l.blend;
        else if (l.particles?.blend === "add") box.style.mixBlendMode = "plus-lighter";
        if (piece) box.hidden = true;
        else if (l.behind && (!l.inside || comp.scopes.get(l)?.wrapper.group === l.inside)) box.style.zIndex = "-1";
        layers.push(layer);
        if (l.type === "effect") {
          const group = D.isFrame(l) || l.effect === "component";
          if ((!group || l.effect !== "component" && l.shape !== "none") && (l.effect !== "art" || needsGlow(l) && l.icon !== "custom")) layer.sheet = surface(box);
          if (group) {
            layer.clip = node("div", box, { position: "absolute", inset: "0", overflow: l.shape === "none" ? "visible" : "hidden" });
            if (layer.sheet) layer.rim = surface(box);
            masks.set(comp.containers.get(l) || l.group, layer);
            if (comp.scopes.get(l)?.wrapper === l) layer.light = node("div", box, { position: "absolute", inset: "0", opacity: 0, pointerEvents: "none" });
          }
          if (l.icon && !(l.icon === "ship" && ["fleet", "wave"].includes(l.effect))) {
            const img = node("img", l.effect === "art" ? box : null, { width: "100%", height: "100%", objectFit: l.lock ? "contain" : "fill" });
            if (layer.sheet && l.effect === "art") img.style.position = "relative";
            const src = l.icon === "custom" ? media(l.asset) : "assets/" + l.icon + ".webp";
            jobs.push(mediaReady(img, src).then((result) => {
              layer.image = result;
            }));
          }
        } else if (l.type === "text") {
          const ready = F.load(l, values, onStop);
          jobs.push(Promise.race([ready, new Promise((resolve) => setTimeout(resolve, l.fontAsset || l.systemFont ? 1500 : 400))]));
        } else {
          const visual = node(l.type === "video" ? "video" : "img", box, { width: "100%", height: "100%", objectFit: l.lock ? "contain" : "fill" });
          if (l.type === "video") {
            layer.video = visual;
            visual.muted = true;
            visual.playsInline = true;
            visual.loop = l.loop;
            visual.playbackRate = l.speed;
            onStop(() => {
              visual.pause();
              visual.removeAttribute("src");
              visual.load();
            });
          }
          const ready = piece && l.type === "image" ? drawingImage(l.asset, l, visual) : mediaReady(visual, media(l.asset));
          jobs.push(ready.then((source) => {
            if (piece && !closed) pieces.set(l, source);
          }).catch((e) => {
            visual.remove();
            throw e;
          }));
        }
      }
      for (const layer of layers) if (layer.l.inside && !layer.piece) {
        layer.parent = masks.get(layer.l.inside);
        if (layer.parent) layer.parent.clip.appendChild(layer.el);
      }
      if (code.enabled) {
        jobs.push(scriptResult(values, code.js, onStop).then((result) => {
          if (!closed) codeLayer(world, code, { ...values, result });
        }));
      }
      await Promise.all(jobs.map((job) => job.catch(fail)));
      if (closed) return;
      if ((portrait || mascot) && !(["sub", "g1"].includes(design.tier) && design.variant === 0)) {
        draw = window.prepareAlertPortrait(portrait, mascot);
      }
      for (const { el, l, piece } of layers) if (l.type === "text") {
        if (piece) pieces.text(l);
        else textLayer(el, l, values);
      }
      for (const layer of layers) {
        const { l, el } = layer;
        if (!layer.piece && (l.stack?.length || l.grade)) {
          layer.stack = window.AlertStack.create(el, layer.ink ? { ...l, w: 1920, h: 1080 } : l);
          layer.sample = (time) => comp.local(l, time);
          onStop(() => layer.stack.stop());
        }
        layer.parents = [];
        for (let parent = layer.parent; parent; parent = parent.parent) layer.parents.push(parent.l);
      }
      if (code.enabled && code.draw?.trim()) {
        try {
          drawing = await window.AlertDrawing.create({ world, design, values, onStop, fail, still, media, layers, frameAt: message.frameAt });
        } catch (e) {
          fail(e);
        }
        if (closed) return;
      }
      window.alertPortrait = portrait;
      window.alertCard = {};
      window.alertCardStyle = design.card;
      window.alertCaption = D.expand(design.caption, values);
      world.prepend(canvas);
      Object.assign(canvas.style, { position: "absolute", left: 0, top: 0, width: (ink?.direct ? 1920 : design.base.w) + "px", height: (ink?.direct ? 1080 : design.base.h) + "px", objectFit: "fill" });
    }
    function frame(t, original) {
      if (closed) return;
      nativeDuration = original;
      comp.reset();
      const b = design.base, duration = design.duration;
      ink?.reset();
      const whole = D.wholeAt(design, t, cues);
      light.style.visibility = whole?.flash > 0 ? "visible" : "hidden";
      if (whole?.flash > 0) {
        light.style.backgroundColor = whole.flashColor;
        light.style.opacity = whole.flash / 100;
      }
      world.style.opacity = whole ? whole.alpha : 0;
      if (whole) {
        if (whole.smear) smear(t);
        else if (whole.tear) {
          const split = document.getElementById("ad-split");
          const beat = Math.floor(t * 36);
          for (const strip of split.querySelectorAll("feOffset")) {
            const dx = Number(strip.dataset.dx);
            strip.setAttribute("dx", dx * whole.tear * (beat % 2 ? -1 : 1));
            if (strip.dataset.y) strip.setAttribute("y", Number(strip.dataset.y) + 0.055 * Math.sin(beat * 7 + dx * 500));
          }
        }
        world.style.left = 50 + whole.x / 19.2 + "%";
        world.style.top = 50 + whole.y / 10.8 + "%";
        world.style.filter = colorFilter(design.whole, whole);
        if (wholeScale !== whole.scale || wholeAngle !== whole.angle || wholeSkew !== whole.skew) {
          wholeScale = whole.scale;
          wholeAngle = whole.angle;
          wholeSkew = whole.skew;
          resize();
        }
      }
      if (pose(canvas, b, t, duration)) {
        for (const animation of animations) animation.tick(t);
        if ((design.tier === "sub" || design.tier === "g1") && design.variant === 0) {
          for (const key of ["faceBox", "titleBox", "lineBox"]) {
            const l = design[key], pos = positionAt(l, t, duration);
            window.alertCard[key] = pos ? {
              x: pos.x,
              y: pos.y,
              angle: pos.angle,
              pos,
              filter: filters(l, pos),
              paint: pieces.card(l),
              w: l.w * pos.scale,
              h: l.h * pos.scale,
              opacity: pos.alpha * 100
            } : { visible: false };
          }
        }
        const end = b.end > b.delay ? b.end : duration;
        const phase = clamp((t - b.delay) / Math.max(0.01, end - b.delay));
        pieces.render(draw, t, phase, original, message.inspectParts);
      }
      for (const layer of layers) {
        if (layer.ink) {
          if (layer.parents.every((p) => comp.sample(p, t))) layer.ink(t);
          else layer.el.style.visibility = "hidden";
          if (layer.stack) layer.stack.update(comp.sample(layer.l, t), comp.time(layer.l, t), layer.sample);
          continue;
        }
        if (layer.batch) {
          layer.batch(t, resolution);
          continue;
        }
        const { el, l, video } = layer;
        const active = layer.parents.every((p) => comp.sample(p, t));
        const visible = active && (layer.piece ? positionAt(l, t, duration) : pose(el, l, t, duration, cues, comp.sample(l, t)));
        if (layer.light) {
          layer.light.style.opacity = (visible?.flash || 0) / 100;
          if (visible?.flash) layer.light.style.backgroundColor = visible.flashColor;
        }
        if (!active) el.style.visibility = "hidden";
        if (layer.sheet) paint(layer, visible);
        if (layer.stack) layer.stack.update(visible || null, comp.time(l, t), layer.sample);
        if (video && visible && (!layer.started || layer.restartAt !== visible.restartAt)) {
          layer.started = true;
          layer.restartAt = visible.restartAt;
          if ((still || visible.restartAt != null) && Number.isFinite(video.duration) && video.duration > 0) {
            video.currentTime = visible.elapsed * l.speed % video.duration;
            if (layer.piece) video.onseeked = () => {
              video.onseeked = null;
              if (!closed) frame(t, original);
            };
          }
          if (!still) video.play().catch(fail);
        } else if (video && !visible && layer.started) {
          layer.started = false;
          if (!video.paused) video.pause();
        }
      }
      world.style.visibility = "visible";
      soundtrack(t, original);
      if (!still) {
        const now = performance.now();
        if (!meterStart) meterStart = now;
        ticks++;
        if (now - meterStart >= 1e3) {
          const fps = Math.round((ticks - 1) * 1e3 / (now - meterStart));
          if (fps < 24) resolution = Math.max(initial * 0.4, resolution * 0.8);
          else if (fps >= 48) resolution = Math.min(initial, resolution * 1.04);
          if (message.meter) window.parent.postMessage({
            source: "alert-show-stage",
            type: "design-meter",
            id: message.id,
            fps,
            quality: Math.round(resolution * 100)
          }, location.origin);
          meterStart = now;
          ticks = 1;
        }
      }
      return drawing?.frame(t);
    }
    function reposition(key, box, t, ref) {
      if (closed || !still || !nativeDuration || !box) return;
      if (D.pieceKeys.includes(key) && !design.pieces[key] && ref) design.pieces[key] = D.piece(ref, design.duration);
      const item = Number.isInteger(key) ? design.layers[key] : ["base", "faceBox", "titleBox", "lineBox"].includes(key) ? design[key] : D.pieceKeys.includes(key) ? design.pieces[key] : null;
      if (!item || ![box.x, box.y, box.w, box.h, t].every(Number.isFinite)) return;
      const resized = item.w !== box.w || item.h !== box.h;
      Object.assign(item, { x: box.x, y: box.y, w: box.w, h: box.h });
      if (box.tracks && item.tracks) {
        try {
          item.tracks = window.AlertMotion.tracks(box.tracks, design.duration, D.curves, D.bezier);
        } catch {
          return;
        }
      }
      const frameKey = box.frame && item.frames.find((k) => k.at === box.frame.at);
      if (frameKey && [box.frame.dx, box.frame.dy, box.frame.zoom].every(Number.isFinite)) {
        const { dx, dy, zoom } = box.frame;
        Object.assign(frameKey, { dx, dy, zoom });
      }
      if (item.effect === "paint" && Number.isFinite(box.groupScale)) item.groupScale = box.groupScale;
      if (resized && item.effect !== "paint") {
        const el = key === "base" ? canvas : layers.find((layer) => layer.l === item)?.el;
        if (el) {
          Object.assign(el.style, { width: item.w + "px", height: item.h + "px" });
          if (item.type === "text") {
            if (item.ref || key === "titleBox" || key === "lineBox") pieces.text(item);
            else {
              el.replaceChildren();
              textLayer(el, item, values);
            }
          }
        }
      }
      frame(t, nativeDuration);
    }
    function stop() {
      if (closed) return;
      closed = true;
      window.removeEventListener("resize", resize);
      cleanup.forEach((fn) => fn());
      if (world.contains(canvas)) {
        document.body.prepend(canvas);
        canvas.removeAttribute("style");
      }
      world.remove();
      window.alertPortrait = window.alertCard = window.alertCaption = window.alertCardStyle = null;
    }
    function info() {
      const extents = {};
      for (const [key, l] of Object.entries({ ...design.pieces, titleBox: design.titleBox, lineBox: design.lineBox })) {
        const size = pieces.extent(l);
        if (size) extents[key] = size;
      }
      for (const { l, el, piece } of layers) {
        const art = !piece && textLayers.get(el);
        if (art && !comp.scopes.has(l)) extents[design.layers.indexOf(l)] = art.extent;
      }
      return { ...pieces.info(), extents, inkBoxes: ink?.boxes };
    }
    return { prepare, frame, reposition, stop, info, duration: design.duration, title: D.expand(design.title, values) };
  }
  window.AlertDesignPlayer = { create };
})();

;
// alert-show/stage.js
(function() {
  "use strict";
  var canvas = document.getElementById("c");
  var LANGS = ["zh-TW", "en", "ja", "ko", "zh-CN"];
  var raf = 0;
  var audio = null;
  var current = null;
  var token = 0;
  var designPlayer = null;
  function clearDesign() {
    if (designPlayer) designPlayer.stop();
    designPlayer = null;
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
  function waitFonts(name) {
    var jobs = [];
    try {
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
    var lang = LANGS.indexOf(message.lang) >= 0 ? message.lang : "zh-TW";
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
    current = { id: String(message.id || "") };
    window.ready.then(function() {
      return characterJob;
    }).then(function() {
      return waitFonts(name + (don ? don.message + don.amountText : "") + titleOverride);
    }).then(function() {
      if (mine !== token) return;
      window.alertEvent = message.eventType || "";
      if (message.design && window.AlertDesignPlayer) {
        designPlayer = window.AlertDesignPlayer.create(
          Object.assign({}, message, { name, volume }),
          canvas,
          sfxBase(tier, variant) + ".ogg"
        );
        if (designPlayer.title) titleOverride = designPlayer.title;
        return designPlayer.prepare();
      }
    }).then(function() {
      if (mine !== token) return;
      P.n = donation ? 1 : count;
      P.bg = "0";
      setTitle(titleOverride);
      window.setTier(tier, variant);
      window.setLang(lang);
      if (don) window.setDonation(don);
      else window.setName(name);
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
        var t0 = performance.now() + lead;
        var frames = 0;
        var slow = 0;
        var worst = 0;
        var lastNow = t0;
        post("started", { id: current.id, tier, variant, duration });
        if (designPlayer && Number.isFinite(message.frameAt)) {
          var drawOnce = designPlayer.frame(Math.max(0, Math.min(duration - 1e-3, message.frameAt)), nativeDuration);
          return Promise.resolve(drawOnce).then(function() {
            if (mine === token && designPlayer) post("frame", Object.assign({ id: current.id }, designPlayer.info()));
          });
        }
        var loop = function(now) {
          if (mine !== token) return;
          var t = Math.max(0, (now - t0) / 1e3);
          var gap = now - lastNow;
          lastNow = now;
          if (frames > 0) {
            if (gap > 34) slow += 1;
            if (gap > worst) worst = gap;
          }
          frames += 1;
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
            window.__alertStagePerf = { tier, variant, frames, slowFrames: slow, worstGapMs: Math.round(worst), fps: Math.round(frames / duration) };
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
    } else if (message.type === "layout" && designPlayer && current && message.id === current.id) {
      designPlayer.reposition(message.key, message.box, message.frameAt, message.ref);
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
    setTimeout(function() {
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
