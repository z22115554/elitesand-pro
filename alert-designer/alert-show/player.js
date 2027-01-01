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
    ask: ["讀取本機字型", "List local fonts", "端末のフォントを読み込む", "설치된 글꼴 찾기", "读取本机字体", "Ver fuentes locales"],
    refresh: ["重新整理", "Refresh", "更新", "새로 고침", "刷新", "Actualizar"],
    hint: [
      "只讀取名稱，系統字型檔會留在你的裝置。",
      "Only names are listed. System font files stay on this device.",
      "読み取るのはフォント名だけです。フォントファイルは端末の外に送信されません。",
      "글꼴 이름만 불러옵니다. 시스템 글꼴 파일은 기기 밖으로 전송되지 않습니다.",
      "仅读取名称，系统字体文件保留在你的设备上。",
      "Solo se muestran los nombres. Los archivos de las fuentes del sistema se quedan en este equipo."
    ],
    unsupported: [
      "此瀏覽器無法列出本機字型。可使用內建字型或選取 TTF、WOFF2 檔。",
      "This browser cannot list local fonts. Use a built-in font or choose a TTF or WOFF2 file.",
      "このブラウザーでは端末のフォントを一覧表示できません。内蔵フォントか TTF・WOFF2 ファイルを選んでください。",
      "이 브라우저에서는 설치된 글꼴 목록을 불러올 수 없습니다. 내장 글꼴이나 TTF 또는 WOFF2 파일을 선택하세요.",
      "此浏览器不支持读取本机字体列表。可使用内置字体或选择 TTF、WOFF2 文件。",
      "Este navegador no permite listar las fuentes locales. Usa una fuente incluida o elige un archivo TTF o WOFF2."
    ],
    blocked: [
      "瀏覽器封鎖了本機字型。請在新分頁以 HTTPS 開啟，或直接選取字型檔。",
      "Local fonts are blocked. Open this page in a new HTTPS tab or choose a font file.",
      "端末のフォントへのアクセスが制限されています。新しいタブで HTTPS ページを開くか、フォントファイルを選んでください。",
      "설치된 글꼴에 대한 접근이 차단되었습니다. 새 탭에서 HTTPS 주소로 열거나 글꼴 파일을 선택하세요.",
      "浏览器已阻止访问本机字体。请在新标签页中通过 HTTPS 打开此页面，或直接选择字体文件。",
      "El acceso a las fuentes locales está bloqueado. Abre esta página en una pestaña HTTPS nueva o elige un archivo de fuente."
    ],
    denied: [
      "未取得本機字型權限。可在網站設定允許後重試，或直接選取字型檔。",
      "Font access was denied. Allow local fonts in site settings and retry, or choose a font file.",
      "フォントの読み取りが許可されていません。サイト設定で許可して再試行するか、フォントファイルを選んでください。",
      "글꼴 접근 권한이 없습니다. 사이트 설정에서 접근을 허용한 뒤 다시 시도하거나 글꼴 파일을 선택하세요.",
      "没有读取本机字体的权限。请在网站设置中授权后重试，或直接选择字体文件。",
      "Acceso a las fuentes denegado. Permite las fuentes locales en la configuración del sitio y vuelve a intentarlo o elige un archivo de fuente."
    ],
    none: [
      "找不到可用的本機字型。請確認權限，或使用內建字型或字型檔。",
      "No local fonts were found. Check permissions, use a built-in font or choose a font file.",
      "この端末で使えるフォントが見つかりません。アクセス権を確認するか、内蔵フォントまたはフォントファイルを選んでください。",
      "사용할 수 있는 글꼴이 없습니다. 접근 권한을 확인하거나 내장 글꼴 또는 글꼴 파일을 선택하세요.",
      "找不到可用的本机字体。请确认权限，或使用内置字体或字体文件。",
      "No se encontraron fuentes locales. Revisa los permisos, usa una fuente incluida o elige un archivo de fuente."
    ],
    failed: [
      "無法讀取字型清單。請在此分頁重試，或直接選取字型檔。",
      "Could not read the font list. Retry in this tab or choose a font file.",
      "フォント一覧を読み取れません。このタブで再試行するか、フォントファイルを選んでください。",
      "글꼴 목록을 불러올 수 없습니다. 이 탭에서 다시 시도하거나 글꼴 파일을 선택하세요.",
      "无法读取字体列表。请在此标签页重试，或直接选择字体文件。",
      "No se pudo leer la lista de fuentes. Inténtalo de nuevo en esta pestaña o elige un archivo de fuente."
    ]
  };
  function message(key) {
    const lang = window.I18n?.current() || document.documentElement.lang;
    const i = ["zh-TW", "en", "ja", "ko", "zh-CN", "es"].indexOf(lang);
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
    if (p.defocus) list.push("blur(" + p.defocus + "px)");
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
  function sprite(layer, values, text = layer.text, pixelLimit = Infinity) {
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
      const pattern = l.countUp > 0 ? D.Events.counterParts : /(\{name\})/g;
      return template.split(pattern).flatMap((part) => {
        const name = part === "{name}";
        const key = l.countUp > 0 && D.Events.counters.test(part) ? part.slice(1, -1) : "";
        const sequence = key && D.Events.counter(values[key]);
        if (sequence) return [{ key, text: sequence.text, sequence, name: false }];
        const s = name ? values.name || "" : D.expand(part, values);
        const chunks = l.letters || l.wrap ? graphemes(s) : s.split(/(\n)/);
        const parts = chunks.map((text2) => ({ name, text: text2 }));
        if (l.wrap) {
          for (let i = 0; i < parts.length; ) {
            if (/\s/u.test(parts[i].text)) {
              i++;
              continue;
            }
            const start = i;
            while (i < parts.length && !/\s/u.test(parts[i].text)) i++;
            if (i - start > 1) {
              const word = chunks.slice(start, i).join("");
              if (/[\p{Script=Latin}\p{Script=Hangul}]/u.test(word) && !/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(word)) {
                parts[start].word = chunks.slice(start, i);
              }
            }
          }
        }
        return parts;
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
        const widths = l.letters || l.wrap ? /* @__PURE__ */ new Map() : null;
        function advanceOf(text2, name) {
          const id = widths && (name ? "n" : "g") + text2;
          let value = widths?.get(id);
          if (value === void 0) {
            value = c.measureText(text2).width;
            widths?.set(id, value);
          }
          return value;
        }
        let digits, lastFont;
        function row() {
          rows.push({ runs: [], width: 0, limit: 0, height: size });
        }
        row();
        for (const { text: text2, name, key, sequence, word } of tokens) {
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
          const advance = advanceOf(text2, name);
          if (key && !digits) digits = Array.from("0123456789", (ch) => c.measureText(ch).width);
          let limit = advance;
          if (key) {
            const widest = Math.max(...digits);
            let reserved = 0;
            for (const ch of text2) {
              if (digits[ch] == null) digits[ch] = c.measureText(ch).width;
              reserved += /[0-9]/.test(ch) ? widest : digits[ch];
            }
            limit = Math.max(advance, reserved);
          }
          const last = rows.at(-1);
          if (l.wrap && last.limit) {
            const span = word ? word.reduce((sum, ch) => sum + advanceOf(ch, name), 0) : limit;
            if (last.limit + (span > width ? limit : span) > width) {
              if (/^\s+$/u.test(text2)) continue;
              const tail = last.runs.at(-1);
              if (tail && /^\s+$/u.test(tail.text)) {
                last.limit -= tail.advance;
                last.width -= tail.advance;
                tail.advance = 0;
              }
              row();
            }
          }
          const line = rows.at(-1);
          line.runs.push({ text: text2, font, name, advance, height, key, sequence, full: advance });
          line.width += advance;
          line.limit += limit;
          line.height = Math.max(line.height, height);
        }
        const h = rows.reduce((sum, line) => sum + line.height * l.leading, 0);
        return { rows, h, digits, fits: (!l.fitRule || rows.length <= l.fitRule.lines) && h + depth <= l.h - inset * 2 && rows.every((line) => line.limit <= width) };
      }
      let lo = l.autoFit ? 1 : Math.round(l.size), hi = Math.round(l.size);
      if (l.fitRule && l.autoFit) lo = Math.min(hi, Math.round(l.fitRule.minSize));
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (measure(mid).fits) lo = mid;
        else hi = mid - 1;
      }
      layout = measure(lo);
      if (l.fitRule && !layout.fits) trimLines(lo);
      counters = [];
      for (const line of layout.rows) for (const run of line.runs) {
        run.bold = F.embolden(layer, run.height);
        if (run.key) counters.push({ line, run });
      }
      layout.em = lo * Math.max(1, l.nameSize / 100);
      surface(true);
    }
    function trimLines(size) {
      const rows = layout.rows;
      let dropped = false;
      while (rows.length > 1 && (rows.length > l.fitRule.lines || layout.h + depth > l.h - inset * 2)) {
        layout.h -= rows.pop().height * l.leading;
        dropped = true;
      }
      for (const line of rows) {
        if (line.limit <= width && (!dropped || line !== rows.at(-1))) continue;
        layout.truncated = true;
        const font = F.weight(layer) + " " + size + "px " + family;
        c.font = font;
        const mark = l.fitRule.ellipsis ? "…" : "", advance = mark ? c.measureText(mark).width : 0;
        while (line.runs.length && line.width + advance > width) {
          const run = line.runs.pop();
          line.width -= run.advance;
          if (run.key || !run.text || line.width + advance >= width) continue;
          const chars = graphemes(run.text);
          c.font = run.font;
          let low = 0, high = Math.max(0, chars.length - 1);
          while (low < high) {
            const mid = Math.ceil((low + high) / 2);
            if (c.measureText(chars.slice(0, mid).join("")).width + line.width + advance <= width) low = mid;
            else high = mid - 1;
          }
          if (low) {
            run.text = chars.slice(0, low).join("");
            run.advance = c.measureText(run.text).width;
            line.runs.push(run);
            line.width += run.advance;
          }
        }
        if (mark && advance <= width) {
          line.runs.push({ text: mark, font, name: false, height: size, advance });
          line.width += advance;
        }
        line.limit = line.width;
      }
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
      if (Number.isFinite(pixelLimit) && !a && !l.countUp && l.colorFx === "none") {
        const used = Math.max(...layout.rows.map((row) => row.limit), 0) + dx + inset * 2;
        const trim = Math.floor(Math.max(0, l.w - used - layout.em) / 2);
        const top = Math.floor(Math.max(0, l.h - total - layout.em) / 2);
        x0 += l.align === "left" ? 0 : l.align === "right" ? 2 * trim : trim;
        y0 += top;
        rw -= 2 * trim;
        rh -= 2 * top;
      }
      const scale = Math.min(1, 3072 / rw, 1536 / rh, Math.sqrt(pixelLimit / (rw * rh)));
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
        const n = run.sequence.at(progress);
        if (run.n !== n) {
          run.n = n;
          run.text = String(n);
          const advance = n === run.sequence.text ? run.full : Array.from(run.text).reduce((w, d) => w + layout.digits[d], 0);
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
      out.textContent = layout.truncated ? layout.rows.map((line) => line.runs.map((run) => run.text).join("")).join("\n") : D.expand(source, vars || values);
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
    let generation = values.generation;
    function draw(p = {}, base = text) {
      if (generation !== values.generation) {
        source = null;
        generation = values.generation;
      }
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
    values.__preflight?.text(layer, () => ({ l, layout, depth, dx, inset, width, extent }));
    paint.extent = extent;
    paint.snapshot = () => {
      draw();
      return { source: out, left: x0 - l.w / 2, top: y0 - l.h / 2, w: rw, h: rh };
    };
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
  function surfaceGroup() {
    const anchors = [];
    return (ctx, key, box, surface, edited, phase = "", place) => {
      if (key !== "plate" && (edited || !["backdrop", "rim", "wave", "effect", "lights", "ticker", "ribbon"].includes(key))) return;
      const m = ctx.getTransform();
      for (const a of anchors) {
        if (a.ctx !== ctx || a.phase !== phase) continue;
        const r = a.inverse.multiply(m);
        const dx = r.a * box.x + r.c * box.y + r.e - a.box.x;
        const dy = r.b * box.x + r.d * box.y + r.f - a.box.y;
        const w = Math.abs(r.a * box.w) + Math.abs(r.c * box.h);
        const h = Math.abs(r.b * box.w) + Math.abs(r.d * box.h);
        const W = a.box.w, H = a.box.h;
        const across = Math.abs(dx) < W * 0.03 && Math.abs(w - W) < W * 0.05;
        const inset = Math.abs(dx) + w / 2 <= W * 0.54 && Math.abs(dy) + h / 2 <= H * 0.54;
        let attached;
        if (key === "plate") attached = inset && w * h < W * H * 0.96;
        else if (key === "ticker" || key === "ribbon") {
          attached = inset && (Math.abs(dx) + w / 2 >= W * 0.47 || Math.abs(dy) + h / 2 >= H * 0.47);
        } else if (key === "wave") attached = across && h < H && Math.abs(dy + h / 2 - H / 2) < H * 0.05;
        else attached = across && Math.abs(dy) < H * 0.03 && Math.abs(h - H) < H * 0.05;
        if (!attached) continue;
        if (!a.surface.keepDecor || key === "backdrop") return false;
        return (draw) => {
          ctx.save();
          try {
            ctx.setTransform(a.matrix);
            window.AlertSurface.clip(ctx, a.surface, a.box);
            ctx.setTransform(a.moved ? a.matrix.multiply(r) : m);
            return draw();
          } finally {
            ctx.restore();
          }
        };
      }
      if (key === "plate" && surface && box.w > 0 && box.h > 0 && m.a * m.d !== m.b * m.c) {
        const moved = surface.keepDecor && !!place;
        let matrix = m;
        if (moved) {
          ctx.save();
          try {
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            place(ctx);
            matrix = ctx.getTransform().multiply(m);
          } finally {
            ctx.restore();
          }
        }
        anchors.push({ ctx, box, surface, phase, matrix, moved, inverse: m.inverse() });
      }
    };
  }
  function placePart(ctx, part, pos) {
    const { ref } = part;
    ctx.setTransform(1, 0, 0, 1, pos.x, pos.y);
    ctx.rotate((pos.angle || 0) * Math.PI / 180);
    ctx.scale((part.flipX ? -1 : 1) * pos.scale * part.w / ref.w, (part.flipY ? -1 : 1) * pos.scale * part.h / ref.h);
    ctx.translate(-ref.x, -ref.y);
  }
  function create(design, values, positionAt, still, surfaces = /* @__PURE__ */ new Map()) {
    const art = /* @__PURE__ */ new Map();
    let time, measuring, boxes, references, decor, labels = {};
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
      const part = design.pieces[key];
      const active = !measuring && part && !seen.has(key);
      const pos = active && positionAt(part, time, design.duration);
      const surface = pos && (pos.style?.surface || part.surface);
      const replaces = surface && window.AlertSurface.replaces(surface, key, art.has(part));
      const attached = decor?.(
        ctx,
        key,
        { x, y, w, h },
        (replaces || art.has(part)) && surface,
        !!part,
        "",
        surface?.keepDecor ? (c) => placePart(c, part, pos) : null
      );
      if (still) {
        const area = replaces && attached === void 0 ? window.AlertSurface.bounds(surface, { x, y, w, h }) : null;
        const b = area ? rect(ctx, area.x, area.y, area.w, area.h) : rect(ctx, x, y, w, h);
        if (b && !(key === "plate" && attached !== void 0)) boxes[key] = union(boxes[key], b);
      }
      if (attached === false) return;
      if (attached) return attached(paint);
      if (!active) return paint();
      if (!pos) return;
      const { ref } = part, image = art.get(part);
      const filter = filters(part, pos);
      const changed = pos.angle || pos.x !== ref.x || pos.y !== ref.y || part.w !== ref.w || part.h !== ref.h || pos.alpha !== 1 || pos.scale !== 1 || part.flipX || part.flipY || filter;
      if (!surface && !image && !changed) return paint();
      const m = ctx.getTransform();
      ctx.save();
      seen.add(key);
      try {
        placePart(ctx, part, pos);
        ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f);
        const fx = (pos.alpha < 1 ? "opacity(" + pos.alpha + ") " : "") + filter;
        if (fx) ctx.filter = (ctx.filter === "none" ? "" : ctx.filter + " ") + fx;
        if (surface) {
          window.AlertSurface.draw(ctx, surface, { x, y, w, h }, surfaces.get(part));
          if (replaces) return;
        }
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
    painter.replaced = (key) => {
      const part = design.pieces[key];
      return art.has(part) || !!part?.surface && window.AlertSurface.replaces(part.surface, key, false);
    };
    painter.measuring = () => measuring;
    function render(draw, t, phase, original, inspect) {
      time = t;
      decor = null;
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
        if (design.pieces.plate?.surface) decor = surfaceGroup();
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
      card(part) {
        const custom = art.get(part);
        if (!part.surface) return custom;
        const key = part === design.faceBox ? "faceBox" : part === design.titleBox ? "titleBox" : "lineBox";
        return (ctx, x, y, w, h, pos, original) => {
          const surface = pos?.style?.surface || part.surface;
          window.AlertSurface.draw(ctx, surface, { x, y, w, h }, surfaces.get(part));
          if (window.AlertSurface.replaces(surface, key, !!custom)) return true;
          if (!custom) return false;
          custom(ctx, x, y, w, h, pos, original);
          return true;
        };
      },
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
  window.AlertPieces = { create, animation, filters, sprite, surfaceGroup };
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
  function particles(ctx, l, time, power, image, step = 1) {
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
    const hop = stride === 1 ? Math.min(n, step) : 1;
    first = Math.ceil(first / hop) * hop;
    for (let i = first; i < end; i += stride === 1 ? hop : i < n ? 1 : stride) {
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
  function paint(ctx, l, values, t, p, image, step) {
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
          return particles(ctx, l, time, power, image, step);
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
          const start = (s.offset || 0) + Math.max(0, (message.previewStart || 0) - s.delay) * el.playbackRate;
          if (start) {
            if (Number.isFinite(el.duration) && el.duration > 0) {
              if (!el.loop && start >= el.duration) {
                track.done = true;
                continue;
              }
              el.currentTime = start % el.duration;
            } else el.currentTime = start;
          }
          el.play().catch(fail);
        }
        const left = !el.loop && Number.isFinite(el.duration) ? (el.duration - el.currentTime) / el.playbackRate : Infinity;
        const gain = window.AlertMotion.gainAt(s, t, Math.min(left, design.duration - t), D.ease);
        el.volume = Math.min(1, Math.max(0, message.volume * gain));
      }
    };
  }
  function batches(design, flat) {
    const map = /* @__PURE__ */ new Map();
    if (design.lens?.blur || design.layers.length < 24 || design.code.enabled && design.code.draw) return map;
    const ok = (l) => l.visible && !l.surface && !l.distance && !l.drivers && !l.mask && l.effect === "shape" && !l.inside && l.w <= 256 && l.h <= 256 && !l.tracks && !l.stack?.length && !l.grade && !l.link?.track && (!l.blend || l.blend === "normal") && !l.hue && l.brightness === 100 && l.saturation === 100 && l.colorFx === "none" && ![l.enter, l.exit].some((k) => k === "glitch" || k === "smear") && l.frames.every((k) => !k.shift && k.colorFx === "none");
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
      if (flat?.has(l) || !ok(l)) {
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
  function flatRuns(design, staticImage = () => false) {
    const map = /* @__PURE__ */ new Map();
    if (design.layers.length < 16 || design.lens?.blur || design.code.enabled && design.code.draw || design.layers.some((l) => l.visible && l.brush?.kind === "transition")) return map;
    const eligible = (l) => {
      if (!l.visible || l.inside || l.brush?.translations || l.group || l.distance || l.surface || l.drivers || l.mask || l.warp || l.grade || l.link?.track || l.blend && l.blend !== "normal" || l.hue || l.saturation !== 100 || l.brightness !== 100 || l.glow || l.colorFx !== "none" || [l.enter, l.exit].some((k) => k === "glitch" || k === "smear") || l.frames.some((k) => k.shift || k.colorFx !== "none") || l.tracks && Object.keys(l.tracks).some((k) => !["x", "y", "angle", "opacity", "groupScale"].includes(k))) return false;
      if (l.stack?.length) {
        const [fx] = l.stack, p = l.brush?.params;
        return l.brush?.kind === "illustration" && l.stack.length === 1 && fx.kind === "glow" && fx.enabled && !fx.cycle && !fx.dx && !fx.dy && !fx.delay && !fx.end && fx.opacity > 0 && fx.amount > 0 && fx.amount <= 36 && p.areaWidth <= 256 && p.areaHeight <= 256 && p.lineWidth <= 24 && !p.jitter && !p.flicker && !p.relative && !l.tracks && (l.groupScale ?? 100) === 100 && !l.frames.some((k) => k.zoom !== 100) && l.opacity === 100 && l.frames.every((f) => f.alpha === 100) && l.enter === "none" && l.exit === "none";
      }
      if (l.type === "image") return !!l.asset && staticImage(l.asset);
      return l.type === "text" || l.brush?.kind === "illustration" || l.effect === "shape" && l.w <= 256 && l.h <= 256 || l.effect === "particles" && l.particles.kind !== "image" && l.particles.blend === "normal" && l.opacity === 100 && !l.tracks && l.frames.every((f) => f.alpha === 100) && l.enter === "none" && l.exit === "none";
    };
    let run = [], count = 0;
    function end() {
      if (run.length >= 16 && count < 4 && (run.some((l) => l.type === "text" || l.type === "image" || l.stack?.length || l.effect === "particles") || run.some((l) => l.effect !== run[0].effect))) {
        map.set(run[0], run);
        for (let i = 1; i < run.length; i++) map.set(run[i], null);
        count++;
      }
      run = [];
    }
    for (const l of design.layers) {
      if (!eligible(l)) {
        end();
        continue;
      }
      if (run.length && run[0].behind !== l.behind) end();
      run.push(l);
    }
    end();
    return map;
  }
  function stamp(l, limit) {
    const sheet = document.createElement("canvas"), ctx = sheet.getContext("2d");
    if (l.effect === "shape") {
      sheet.width = Math.ceil(l.w);
      sheet.height = Math.ceil(l.h);
      window.AlertGraphics.paint(ctx, l);
    } else {
      const p = l.brush.params, fx = l.stack[0];
      const gutter = Math.ceil(2 * fx.amount + p.lineWidth + 3);
      const w = Math.ceil(p.areaWidth * 1.5) + 2 * gutter, h = Math.ceil(p.areaHeight * 1.5) + 2 * gutter;
      const scale = Math.min(1, Math.sqrt(limit / (w * h)));
      sheet.width = Math.ceil(w * scale);
      sheet.height = Math.ceil(h * scale);
      const raw = document.createElement("canvas");
      raw.width = sheet.width;
      raw.height = sheet.height;
      const brush = raw.getContext("2d");
      brush.scale(raw.width / w, raw.height / h);
      window.AlertBrushInk.draw(brush, "illustration", p, { x: w / 2, y: h / 2, layer: l });
      const alpha = Math.round(fx.opacity * 2.55).toString(16).padStart(2, "0");
      ctx.filter = "drop-shadow(0px 0px " + fx.amount * scale / 2 + "px " + fx.color + alpha + ")";
      ctx.drawImage(raw, 0, 0);
      return { sheet, w, h };
    }
    return { sheet, w: l.w, h: l.h };
  }
  function drawImage(ctx, l, image) {
    if (!image) return;
    const { w, h, fitRule: fit } = l;
    const mode = fit?.mode || (l.lock ? "contain" : "fill");
    if (mode === "fill") return ctx.drawImage(image, -w / 2, -h / 2, w, h);
    const x = (fit?.x ?? 50) / 100, y = (fit?.y ?? 50) / 100;
    const iw = image.naturalWidth, ih = image.naturalHeight;
    if (mode === "cover") {
      const scale = Math.max(w / iw, h / ih), sw = w / scale, sh = h / scale;
      ctx.drawImage(image, (iw - sw) * x, (ih - sh) * y, sw, sh, -w / 2, -h / 2, w, h);
    } else {
      const scale = Math.min(w / iw, h / ih), dw = iw * scale, dh = ih * scale;
      ctx.drawImage(image, (w - dw) * x - w / 2, (h - dh) * y - h / 2, dw, dh);
    }
  }
  function composite(items, world, comp, values, ink, still, extents, total, images) {
    const probe = values.__preflight;
    const sheet = document.createElement("canvas"), ctx = sheet.getContext("2d");
    sheet.width = 1920;
    sheet.height = 1080;
    Object.assign(sheet.style, { position: "absolute", inset: "0", width: "100%", height: "100%", visibility: "visible" });
    if (items[0].behind) sheet.style.zIndex = "-1";
    world.appendChild(sheet);
    const cells = items.map((l) => ({ l }));
    const cached = /* @__PURE__ */ new Map();
    function tile(l) {
      const id = l.effect === "shape" ? l : JSON.stringify([l.brush.params, l.stack]);
      if (!cached.has(id)) cached.set(id, stamp(l, pixelLimit));
      return cached.get(id);
    }
    const pixelLimit = Math.floor(24e6 / total);
    const streams = /* @__PURE__ */ new Map();
    for (const cell of cells) {
      const l = cell.l;
      if (l.effect !== "particles" || l.w * l.h > 512 * 512 || l.w % 1 || l.h % 1) continue;
      const key = JSON.stringify([
        l.w,
        l.h,
        l.delay,
        l.count,
        l.multi,
        l.color,
        l.color2,
        l.intensity,
        l.rate,
        l.particles,
        l.field
      ]);
      if (!streams.has(key)) streams.set(key, []);
      streams.get(key).push(cell);
    }
    for (const group of streams.values()) {
      const { l } = group[0];
      if (group.length < 3 || l.w * l.h > pixelLimit * group.length) continue;
      const source = document.createElement("canvas");
      source.width = l.w;
      source.height = l.h;
      const stream = { source, ctx: source.getContext("2d"), w: l.w, h: l.h };
      for (const cell of group) cell.stream = stream;
    }
    let generation;
    function prepare() {
      generation = values.generation;
      let atlas, x = 0, y = 0, row = 0;
      for (const cell of cells) {
        const l = cell.l;
        if (l.type === "text") {
          const art = window.AlertPieces.sprite(l, values, l.text, pixelLimit);
          if (still) extents.set(l, art.extent);
          cell.label = null;
          cell.art = art;
          if (still || l.countUp || l.letters || l.frames.some((f) => f.caption || f.face)) continue;
          const label = art.snapshot();
          const { width: w, height: h } = label.source;
          if (w > 2044 || h > 1020) continue;
          if (x + w + 4 > 2048) {
            x = 0;
            y += row;
            row = 0;
          }
          if (!atlas || y + h + 4 > 1024) {
            atlas = document.createElement("canvas");
            atlas.width = 2048;
            atlas.height = 1024;
            x = y = row = 0;
          }
          atlas.getContext("2d").drawImage(label.source, x + 2, y + 2);
          cell.label = { ...label, source: atlas, x: x + 2, y: y + 2, sw: w, sh: h };
          cell.art = null;
          x += w + 4;
          row = Math.max(row, h + 4);
        } else if (l.effect === "shape" || l.stack?.length) cell.tile = tile(l);
      }
    }
    let fallback = false;
    function render(t, resolution, step, overdraw) {
      if (overdraw) fallback = true;
      if (generation !== values.generation) prepare();
      const scale = still ? 1 : resolution;
      const width = Math.ceil(1920 * scale), height = Math.ceil(1080 * scale);
      if (sheet.width !== width || sheet.height !== height) {
        sheet.width = width;
        sheet.height = height;
      }
      ctx.resetTransform();
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, width, height);
      for (const cell of cells) {
        const { l, art, label } = cell, p = comp.sample(l, t);
        if (!p || p.alpha <= 0 || p.scale <= 0) continue;
        if (l.effect === "paint" && !cell.tile) {
          ctx.setTransform(scale, 0, 0, scale, 0, 0);
          ctx.globalAlpha = 1;
          ink.paintOne(ctx, l, t);
          continue;
        }
        const start = probe && performance.now();
        const angle = p.angle * Math.PI / 180, a = Math.cos(angle) * p.scale * scale, b = Math.sin(angle) * p.scale * scale;
        const sx = l.flipX ? -1 : 1, sy = l.flipY ? -1 : 1;
        ctx.setTransform(a * sx, b * sx, -b * sy, a * sy, p.x * scale, p.y * scale);
        ctx.globalAlpha = Math.min(1, p.alpha);
        if (l.type === "image") drawImage(ctx, l, images.get(l.asset));
        else if (art) art(ctx, 0, 0, l.w, l.h, p);
        else if (label) {
          ctx.drawImage(label.source, label.x, label.y, label.sw, label.sh, label.left, label.top, label.w, label.h);
        } else if (cell.stream && cell.stream.w === l.w && cell.stream.h === l.h && !fallback) {
          const s = cell.stream;
          if (s.time !== p.elapsed || s.scale !== scale) {
            if (s.scale !== scale) {
              s.scale = scale;
              s.source.width = Math.ceil(l.w * scale);
              s.source.height = Math.ceil(l.h * scale);
              s.ctx.setTransform(s.source.width / l.w, 0, 0, s.source.height / l.h, 0, 0);
            }
            s.time = p.elapsed;
            s.ctx.clearRect(0, 0, l.w, l.h);
            window.AlertEffects.paint(s.ctx, l, values, p.elapsed, p);
          }
          ctx.drawImage(s.source, -l.w / 2, -l.h / 2, l.w, l.h);
        } else if (cell.tile) {
          const glow = l.effect === "paint";
          const w = glow ? cell.tile.w : l.w, h = glow ? cell.tile.h : l.h;
          ctx.drawImage(cell.tile.sheet, -w / 2, -h / 2, w, h);
          if (still && glow) ink.bounds(l, p);
        } else {
          ctx.save();
          ctx.translate(-l.w / 2, -l.h / 2);
          ctx.beginPath();
          ctx.rect(0, 0, l.w, l.h);
          ctx.clip();
          window.AlertEffects.paint(ctx, l, values, p.elapsed, p, null, step);
          ctx.restore();
        }
        probe?.cost(l, performance.now() - start);
      }
    }
    return {
      l: items[0],
      el: sheet,
      batch: render,
      prepare,
      emitters: cells.filter((c) => c.l.effect === "particles").map((c) => c.l)
    };
  }
  window.AlertComposition = { expand, soundtrack, batches, sprites, flatRuns, composite };
})();

;
// alert-show/motif-geometry.js
window.AlertGeometryPrograms = function({ stroke: $stroke, part: $part, group: $group, sequence: $sequence }) {
  function vRaid4B(ctx, t) {
    if (!SHIP) return;
    $sequence(ctx, t, { T: RP4.T, cutA: 0.9, exitKind: "crt", pre: vRaid4BPre, fin: vRaid4BFin });
  }
  function vRaid4BFin(ctx, m, t) {
    finaleV2(ctx, m, t, {
      style: "manga",
      tTitle: 0.62,
      confettiN: 220,
      mascot: {},
      separateRays: true,
      bgC: [960, 500],
      panelRim: "panelRim",
      front: (c, mm, tt, pk) => raidSeal(c, tt, 320, 846, lin(mm, 1.45, 1.63), pk)
    });
  }
  function raidSeal(ctx, t, x, y, k, pk) {
    if (k <= 0) return;
    const s = (k < 1 ? 3 - 2 * eback(k, 1.6) : 1) * (1 + pk * 0.08);
    window.alertPiecePainter?.label?.("badge", alertLabel("medalText", "RAID"));
    $part(ctx, "badge", x, y, 388 * s, 140 * s, () => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(0.12 + Math.sin(t * 4) * 0.04);
      ctx.scale(s, s);
      const gg = ctx.createLinearGradient(0, -70, 0, 70);
      gg.addColorStop(0, "#fff6c0");
      gg.addColorStop(0.5, "#ffb21a");
      gg.addColorStop(1, "#a86400");
      ctx.shadowColor = "rgba(255,220,100,1)";
      ctx.shadowBlur = 40;
      ctx.fillStyle = gg;
      ctx.beginPath();
      ctx.roundRect(-190, -66, 380, 132, 30);
      $stroke(ctx, "fill");
      ctx.shadowBlur = 0;
      ctx.lineWidth = 8;
      ctx.strokeStyle = "#fff";
      $stroke(ctx, "stroke");
      ctx.fillStyle = "#1a0838";
      ctx.beginPath();
      ctx.roundRect(-166, -44, 332, 88, 20);
      $stroke(ctx, "fill");
      ctx.font = "70px 'Dela Gothic One'";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = rainbowFill(ctx, -30, 30, t);
      $stroke(ctx, "fillText", alertLabel("medalText", "RAID"), 0, 4);
      ctx.restore();
    });
    if (k >= 1) dbgBoxC(ctx, "text", "seal", x, y, 400, 150, 0.12);
  }
  function finaleV2(ctx, m, t, o = {}) {
    const style = o.style || "hero";
    if (style === "hero") return finaleHero(ctx, m, t, o);
    const hi = CFG.id === "g25" || CFG.id === "g50" || CFG.id === "g100" || !!CFG.hi, tick = o.ticker ?? (CFG.id === "g50" || CFG.id === "g100" || !!CFG.tick), led = o.led ?? hi;
    const pal = PAL[CFG.pal] || PAL.gold, pw = CFG.power ?? 1, T0 = o.tTitle ?? 0.32;
    const sa = Object.assign({ top: tick ? 132 : led ? 46 : 8, bot: tick ? 950 : led ? 1034 : 1072, l: led ? 46 : 0, r: W - (led ? 46 : 0) }, o.safe);
    const G = Object.assign({}, FIN_LAY[style].girl, o.girl);
    if (G.y === void 0 && G.h) G.y = (tick ? 150 : led ? 100 : 66) + G.h / 2;
    const hits = [[0, 1], [T0, 0.9], [T0 + 0.5, 0.6]];
    for (let b = T0 + 0.9; b < 5; b += 0.4) hits.push([b, 0.26]);
    const pk = decay(m, hits, 13), bx = o.bgC ? o.bgC[0] : (G.x ?? 960) - 120, by = o.bgC ? o.bgC[1] : 380;
    ctx.save();
    camV2(ctx, o.cam ? o.cam[0] : CX, o.cam ? o.cam[1] : CY, 1.014 + pk * 0.045 + Math.min(m, 5) * 5e-3);
    shakeAt(ctx, t, (2 + pk * 24) * pw);
    if (o.separateRays) rainbowPiecesV2(ctx, t * 2.2, bx, by);
    else $part(ctx, "backdrop", CX, CY, W, H, () => {
      if (o.bg) o.bg(ctx, m, t, pk);
      else if (pal.rainbow) rainbowBG2(ctx, t * 2.2, bx, by);
      else {
        ctx.save();
        ctx.translate(-30, -20);
        ctx.scale(1.03, 1.04);
        palBG(ctx, t, pal, bx, by - 20);
        ctx.restore();
      }
    });
    if (o.back) o.back(ctx, m, t, pk);
    const gk = lin(m, o.tGirl ?? 0.08, (o.tGirl ?? 0.08) + 0.36);
    if (gk > 0 && G.h) {
      const e = eo5(gk), dir = G.from === "right" ? 1 : G.from === "left" ? -1 : 0, gh = G.h * (1 + pk * 0.018), gx = G.x + dir * (1 - e) * 1e3, gy = G.y + (G.from === "below" ? (1 - e) * 950 : 0) + Math.sin(t * 2.1) * 6;
      const trail = () => {
        if (gk < 1 && dir) for (let i = 1; i <= 4; i++) drawImg(ctx, silC(GIRL_SIL, `hsl(${i * 70},100%,62%)`), gx + dir * i * 90 * (1 - gk), gy, gh, G.rot, 0.35);
      };
      girlV2(ctx, gx, gy, gh, t, { rot: G.rot, trail });
    }
    if (o.mid) o.mid(ctx, m, t, pk);
    FIN_TEXT[style](ctx, m, t, pk, T0, { sa, o, hi, pal, G });
    if (o.front) o.front(ctx, m, t, pk);
    ctx.restore();
    if (o.confetti !== false) v2Confetti(ctx, m, 0.05, o.confettiN ?? (hi ? 150 : 70), o.confetti || ["#ffe27a", "#fff6c0", "#ffffff", pal.edge ? pal.edge[1] : "#ff5aa5", "#ff5a8c"], 5);
    if (tick) {
      const e = 1 - eo5(lin(m, T0 + 0.2, T0 + 0.45));
      if (m > T0 + 0.2) {
        $part(ctx, "ticker", CX, CY, W, H, () => {
          tickerBand(ctx, t, 92 - e * 180, -1);
          tickerBand(ctx, t, H - 92 + e * 180, 1);
        });
      }
    }
    if (led) $part(ctx, "rim", CX, CY, W, H, () => {
      ctx.save();
      ctx.globalAlpha = lin(m, 0, 0.25);
      if (pal.rainbow) ledFrame(ctx, t);
      else ledFrameHue(ctx, t, (i) => ({ red: 0, blue: 205, sky: 200, green: 120 }[CFG.pal] ?? 38) + (i * 7 + t * 80) % 20);
      ctx.restore();
    });
    if (m >= T0) v2Flash(ctx, (1 - lin(m, T0, T0 + 0.1)) * 0.32, "#fff6d0");
  }
  function v2Flash(ctx, alpha, color) {
    if (alpha > 0) $part(ctx, "effect", CX, CY, W, H, () => flash(ctx, alpha, color));
  }
  function flash(ctx, a, col = "#fff") {
    if (a <= 0) return;
    ctx.save();
    ctx.globalAlpha = clamp(a);
    ctx.fillStyle = col;
    $stroke(ctx, "fillRect", 0, 0, W, H);
    ctx.restore();
  }
  function ledFrameHue(ctx, t, hueFn) {
    const per = 2 * (W + H), n = 96, sp = 46;
    ctx.save();
    ctx.fillStyle = "rgba(20,6,0,0.85)";
    $stroke(ctx, "fillRect", 0, 0, W, sp);
    $stroke(ctx, "fillRect", 0, H - sp, W, sp);
    $stroke(ctx, "fillRect", 0, 0, sp, H);
    $stroke(ctx, "fillRect", W - sp, 0, sp, H);
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < n; i++) {
      let d = i / n * per;
      let x, y;
      if (d < W) {
        x = d;
        y = sp / 2;
      } else if ((d -= W) < H) {
        x = W - sp / 2;
        y = d;
      } else if ((d -= H) < W) {
        x = W - d;
        y = H - sp / 2;
      } else {
        d -= W;
        x = sp / 2;
        y = H - d;
      }
      const on = ((i - t * 40) % 8 + 8) % 8 < 3 ? 1 : 0.25, hue = hueFn(i);
      const gr = ctx.createRadialGradient(x, y, 0, x, y, 26);
      gr.addColorStop(0, `hsla(${hue},100%,${on > 0.5 ? 88 : 60}%,${on})`);
      gr.addColorStop(1, `hsla(${hue},100%,50%,0)`);
      ctx.fillStyle = gr;
      $stroke(ctx, "fillRect", x - 26, y - 26, 52, 52);
    }
    ctx.restore();
  }
  function ledFrame(ctx, t) {
    const per = 2 * (W + H), n = 96, sp = 46;
    ctx.save();
    ctx.fillStyle = "rgba(20,0,30,0.85)";
    $stroke(ctx, "fillRect", 0, 0, W, sp);
    $stroke(ctx, "fillRect", 0, H - sp, W, sp);
    $stroke(ctx, "fillRect", 0, 0, sp, H);
    $stroke(ctx, "fillRect", W - sp, 0, sp, H);
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < n; i++) {
      let d = i / n * per;
      let x, y;
      if (d < W) {
        x = d;
        y = sp / 2;
      } else if ((d -= W) < H) {
        x = W - sp / 2;
        y = d;
      } else if ((d -= H) < W) {
        x = W - d;
        y = H - sp / 2;
      } else {
        d -= W;
        x = sp / 2;
        y = H - d;
      }
      const chase = ((i - t * 40) % 8 + 8) % 8;
      const on = chase < 3 ? 1 : 0.25;
      const hue = (i * 15 + t * 600) % 360;
      const gr = ctx.createRadialGradient(x, y, 0, x, y, 26);
      gr.addColorStop(0, `hsla(${hue},100%,${on > 0.5 ? 90 : 60}%,${on})`);
      gr.addColorStop(1, `hsla(${hue},100%,50%,0)`);
      ctx.fillStyle = gr;
      $stroke(ctx, "fillRect", x - 26, y - 26, 52, 52);
    }
    ctx.restore();
  }
  function tickerBand(ctx, t, y, dir) {
    ctx.save();
    ctx.translate(CX, y);
    const g2 = ctx.createLinearGradient(0, -40, 0, 40);
    g2.addColorStop(0, "#ff2a4a");
    g2.addColorStop(0.5, "#b8001e");
    g2.addColorStop(1, "#ff2a4a");
    if (CFG.pal === "gold" || CFG.pal === "premium") {
      g2.addColorStop(0, "#ffcf3a");
    }
    ctx.fillStyle = g2;
    $stroke(ctx, "fillRect", -1400, -40, 2800, 80);
    ctx.fillStyle = "#ffe14a";
    $stroke(ctx, "fillRect", -1400, -44, 2800, 5);
    $stroke(ctx, "fillRect", -1400, 39, 2800, 5);
    ctx.font = "50px 'Dela Gothic One', 'Noto Sans TC'";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#fff6c0";
    const unit = ctx.measureText(CFG.ticker).width + 70, off = (t * 900 * dir % unit + unit) % unit;
    for (let x = -1400 - unit + off; x < 1400; x += unit) $stroke(ctx, "fillText", CFG.ticker, x, 3);
    ctx.restore();
  }
  function v2Confetti(ctx, ...args) {
    $part(ctx, "confetti", CX, CY, W, H, () => confetti(ctx, ...args));
  }
  function confetti(ctx, t, t0, n, cols, seed = 1) {
    const lt = t - t0;
    if (lt < 0) return;
    ctx.save();
    for (let i = 0; i < n; i++) {
      const st = R(i, seed) * 2.2, l = lt - st;
      if (l < 0) continue;
      const x = R(i, seed + 1) * (W + 200) - 100 + Math.sin(l * (1.5 + R(i, seed + 2) * 2) + i) * 60;
      const y = -40 + l * (260 + R(i, seed + 3) * 260);
      if (y > H + 40) continue;
      const fl = Math.cos(l * (6 + R(i, seed + 4) * 8) + i);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(l * (2 + R(i, seed + 5) * 3) + i);
      ctx.scale(1, fl);
      ctx.fillStyle = cols[i % cols.length];
      $stroke(ctx, "fillRect", -9, -5, 18, 10);
      ctx.restore();
    }
    ctx.restore();
  }
  const FIN_TEXT = { vertical: finVertical, count: finCount, lower: finLower, manga: finManga };
  function finManga(ctx, m, t, pk, T0, q) {
    const { sa, o, hi, pal } = q, top = sa.top + 16, bot = sa.bot - 16, L0 = sa.l + 24, R0 = sa.r - 24, mid = (top + bot) / 2 - 20, ex = (y) => 930 - 170 * (y - top) / (bot - top);
    const PA2 = [[L0, top], [ex(top) - 36, top], [ex(bot) - 36, bot], [L0, bot]], PB2 = [[ex(top), top], [R0, top], [R0, mid - 34], [ex(mid + 26), mid + 26]], PC2 = [[ex(mid + 62), mid + 62], [R0, mid + 2], [R0, bot], [ex(bot), bot]];
    const a = eo5(lin(m, 0.04, 0.3)), b = eo5(lin(m, T0 - 0.02, T0 + 0.14)), c = eo5(lin(m, T0 + 0.26, T0 + 0.46));
    if (a > 0) mangaPanel(ctx, PA2, (1 - a) * -1e3, 0, 1, () => {
      $part(ctx, "plate", (L0 + ex(top)) / 2, (top + bot) / 2, ex(top) - L0, bot - top, () => {
        if (o.panelBg) o.panelBg(ctx, t);
        else if (pal.rainbow) rainbowBG2(ctx, t * 2.2, 430, 380);
        else {
          ctx.save();
          ctx.translate(-40, -30);
          ctx.scale(1.045, 1.06);
          palBG(ctx, t, pal, 430, 380);
          ctx.restore();
        }
      });
      if (GIRL) {
        const gh = 1750 * (1 + pk * 0.02), [fx, fy] = facePos(0, 0, gh);
        girlV2(ctx, 440 - fx, top + (bot - top) * 0.34 - fy + Math.sin(t * 2.1) * 6, gh, t, { rot: 0 });
      }
    }, o.panelRim);
    if (m >= T0 - 0.02) mangaPanel(ctx, PB2, 0, (1 - b) * -700, 1, () => {
      const bx = (ex(top) + R0) / 2 + 24, by = (top + mid) / 2 - 4;
      $part(ctx, "plate", bx, by, R0 - ex(mid), mid - top + 28, () => {
        ctx.fillStyle = "#160a3a";
        $stroke(ctx, "fillRect", 600, -100, 1500, 1300);
      });
      $part(ctx, "effect", bx, by, R0 - ex(mid), mid - top + 28, () => {
        speedLines(ctx, bx, by, 60, 300, pal.rainbow ? `hsla(${t * 300 % 360},100%,70%,0.35)` : "rgba(255,255,255,0.22)", Math.floor(t * 20), 0, 1);
      });
      if (m >= T0) ringBurst(ctx, bx, by, m - T0, { r1: 900 });
      heroTitle(ctx, t, bx, by, lin(m, T0, T0 + 0.18), { maxW: R0 - ex(top) - 150, pk, rot: -0.03 });
    }, o.panelRim);
    if (c > 0) mangaPanel(ctx, PC2, (1 - c) * 1300, 0, 1, () => {
      const ms = (hi || o.mascot) && o.mascot !== false, cx = (ex(bot) + R0 - (ms ? 250 : 0)) / 2 + 24, cy = (mid + 40 + bot) / 2 + 4, mw = R0 - ex(bot) - (ms ? 470 : 240), gr = ctx.createLinearGradient(0, mid, 0, bot);
      gr.addColorStop(0, "#fff6c0");
      gr.addColorStop(1, "#ffc21a");
      $part(ctx, "plate", (ex(bot) + R0) / 2, cy, R0 - ex(bot), bot - mid, () => {
        ctx.fillStyle = gr;
        $stroke(ctx, "fillRect", 500, mid - 80, 1500, 800);
        halftone(ctx, 600, mid - 60, 1940, bot + 30, "rgba(255,110,0,0.18)", t);
      });
      fitText(ctx, CFG.sub1, cx, cy - 82, mw, "900 62px 'Noto Sans TC'", "#1a0838", null, 0, "center", "byline");
      fitText(ctx, CFG.sub2, cx, cy + 36, mw, "900 128px 'Noto Sans TC'", "#ffffff", "#1a0838", 26, "center", "amount");
      if (c >= 1) dbgBoxC(ctx, "text", "plate", cx, cy - 10, mw, 250, 0);
    }, o.panelRim);
    if ((hi || o.medal) && o.medal !== false) {
      const M = Object.assign({ x: ex(mid + 44) + 6, y: mid + 44, sc: 0.78 }, o.medal);
      medalV2(ctx, t, M.x, M.y, lin(m, T0 + 0.5, T0 + 0.68), pk, M.sc);
    }
    if ((hi || o.mascot) && o.mascot !== false) {
      const S = Object.assign({ x: R0 - 150, y: bot - 128, h: 250 }, o.mascot);
      mascotV2(ctx, t, lin(m, T0 + 0.7, T0 + 1), S.x, S.y, S.h, true);
    }
  }
  function mascotV2(ctx, t, k, x, y, h, flip = false) {
    const img = flip ? mascotFlip() : MASCOT;
    if (!img || k <= 0) return;
    const s = popK(k, 2.6), bob = Math.abs(Math.sin(t * 9 + (flip ? 1 : 0))) * -22, mr = (flip ? 0.1 : -0.1) + Math.sin(t * 9) * 0.07, pal = PAL[CFG.pal] || PAL.gold;
    $part(ctx, "pet", x, y + bob, img.width * h * s / img.height, h * s, () => {
      if (pal.rainbow) neonOutline(ctx, img, x, y + bob, h * s, t + 0.3, mr);
      else {
        outlineV2(ctx, img, x, y + bob, h * s, mr, pal.edge[1], 9);
        outlineV2(ctx, img, x, y + bob, h * s, mr, "#fff", 4, 10);
      }
      drawImg(ctx, img, x, y + bob, h * s, mr);
    });
  }
  function drawImg(ctx, img, cx, cy, h, rot = 0, alpha = 1, flip = false) {
    if (!img) return;
    const w = img.width * h / img.height;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    if (flip) ctx.scale(-1, 1);
    $stroke(ctx, "drawImage", img, -w / 2, -h / 2, w, h);
    ctx.restore();
  }
  function outlineV2(ctx, img, cx, cy, h, rot, col, w = 12, n = 16) {
    const s = silC(img, col);
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2;
      drawImg(ctx, s, cx + Math.cos(a) * w, cy + Math.sin(a) * w, h, rot);
    }
  }
  function silC(img, col) {
    let m = _silCache.get(img);
    if (!m) {
      m = {};
      _silCache.set(img, m);
    }
    return m[col] || (m[col] = silhouette(img, col));
  }
  function silhouette(src, col = "#fff") {
    const c = mk(src.width, src.height), x = c.getContext("2d");
    $stroke(x, "drawImage", src, 0, 0);
    x.globalCompositeOperation = "source-in";
    x.fillStyle = col;
    $stroke(x, "fillRect", 0, 0, c.width, c.height);
    return c;
  }
  function neonOutline(ctx, img, cx, cy, h, t, rot = 0) {
    if (!img) return;
    const sil = silhouette(img, `hsl(${t * 500 % 360},100%,60%)`);
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2;
      drawImg(ctx, sil, cx + Math.cos(a) * 12, cy + Math.sin(a) * 12, h, rot);
    }
    const sil2 = silhouette(img, "#fff");
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2;
      drawImg(ctx, sil2, cx + Math.cos(a) * 5, cy + Math.sin(a) * 5, h, rot);
    }
  }
  function mascotFlip() {
    if (!MASCOT) return null;
    if (!MASCOT_FLIP || MASCOT_FLIP.src !== MASCOT || MASCOT_FLIP.frame !== MASCOT.alertFrame) {
      const c = MASCOT_FLIP?.src === MASCOT ? MASCOT_FLIP.c : mk(MASCOT.width, MASCOT.height);
      const x = c.getContext("2d");
      x.setTransform(-1, 0, 0, 1, c.width, 0);
      x.clearRect(0, 0, c.width, c.height);
      $stroke(x, "drawImage", MASCOT, 0, 0);
      MASCOT_FLIP = { c, src: MASCOT, frame: MASCOT.alertFrame };
    }
    return MASCOT_FLIP.c;
  }
  function medalV2(ctx, t, x, y, k, pk = 0, sc = 1) {
    if (k <= 0) return;
    const s = sc * (k < 1 ? 3 - 2 * eback(k, 1.6) : 1 + pk * 0.08);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.14 + Math.sin(t * 3) * 0.04);
    ctx.scale(s, s);
    $part(ctx, "badge", 0, 0, 334, 334, () => {
      ctx.save();
      ctx.rotate(t * 1.2);
      ctx.beginPath();
      for (let i = 0; i < 48; i++) {
        const r = i % 2 ? 132 : 164, a = i / 48 * Math.PI * 2;
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      const gg = ctx.createRadialGradient(0, 0, 20, 0, 0, 164);
      gg.addColorStop(0, "#fff6c0");
      gg.addColorStop(0.7, "#ffb21a");
      gg.addColorStop(1, "#c76a00");
      ctx.fillStyle = gg;
      ctx.shadowColor = "rgba(255,220,100,0.9)";
      ctx.shadowBlur = 36;
      $stroke(ctx, "fill");
      ctx.shadowBlur = 0;
      ctx.lineWidth = 5;
      ctx.strokeStyle = "#7a4200";
      $stroke(ctx, "stroke");
      ctx.restore();
      ctx.fillStyle = "#c4002a";
      ctx.beginPath();
      ctx.arc(0, 0, 116, 0, 7);
      $stroke(ctx, "fill");
      ctx.strokeStyle = "#fff2a0";
      ctx.lineWidth = 8;
      $stroke(ctx, "stroke");
      ctx.strokeStyle = "rgba(255,255,255,0.35)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 100, 0, 7);
      $stroke(ctx, "stroke");
      const ns = CFG.medalText || "×" + CFG.n, fs = ns.length <= 3 ? 104 : Math.round(104 * 3.2 / ns.length);
      ctx.font = `${fs}px 'Dela Gothic One'`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineJoin = "round";
      ctx.strokeStyle = "#3a0010";
      ctx.lineWidth = 16;
      $stroke(ctx, "strokeText", ns, 0, 6);
      const fg = ctx.createLinearGradient(0, -50, 0, 56);
      fg.addColorStop(0, "#ffffff");
      fg.addColorStop(0.45, "#fff2a0");
      fg.addColorStop(1, "#ffb21a");
      ctx.fillStyle = fg;
      $stroke(ctx, "fillText", ns, 0, 6);
    });
    ctx.restore();
    if (k >= 1) dbgBoxC(ctx, "text", "medal", x, y, 250 * sc, 250 * sc);
  }
  function fitText(ctx, txt, x, y, maxW, font, fill, stroke, lw, align = "left", piece, splitCount = false) {
    ctx.save();
    ctx.font = font;
    const w = ctx.measureText(txt).width, f = Math.min(1, maxW / w);
    ctx.translate(x, y);
    ctx.scale(f, f);
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    const paint = () => {
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lw;
        $stroke(ctx, "strokeText", txt, 0, 0);
      }
      ctx.fillStyle = fill;
      $stroke(ctx, "fillText", txt, 0, 0);
    };
    if (piece) {
      const size = Number(font.match(/([\d.]+)px/)?.[1]) || 60;
      if (splitCount) countedByline(ctx, txt, w, size * 1.12, paint);
      else {
        window.alertPiecePainter?.label?.(piece, txt);
        $part(ctx, piece, align === "left" ? w / 2 : align === "right" ? -w / 2 : 0, 0, Math.max(1, w + lw), size * 1.12 + lw, paint);
      }
    } else paint();
    ctx.restore();
  }
  function countedByline(ctx, txt, width, height, paint, y = 0) {
    if (!window.alertPiecePainter) return paint();
    const at = txt.lastIndexOf(String(CFG.n));
    const left = ctx.textAlign === "center" ? -width / 2 : 0;
    if (at < P.name.length) return $part(ctx, "byline", left + width / 2, y, Math.max(1, width), height, paint);
    const cut = ctx.measureText(txt.slice(0, at)).width - ctx.measureText(" ").width / 2;
    const part = (key, x, w) => $part(ctx, key, x + w / 2, y, Math.max(1, w), height, () => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y - height, w, height * 2);
      ctx.clip();
      paint();
      ctx.restore();
    });
    part("byline", left - 4, cut + 4);
    part("amount", left + cut, width - cut + 4);
  }
  function halftone(ctx, x0, y0, x1, y1, col, t) {
    ctx.fillStyle = col;
    for (let y = y0; y < y1; y += 26) for (let x = x0 + y / 26 % 2 * 13; x < x1; x += 26) {
      const r = 2 + 9 * Math.max(0, Math.sin((x + y) * 4e-3 + t * 2));
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 7);
      $stroke(ctx, "fill");
    }
  }
  function heroTitle(ctx, t, x, y, k, o = {}) {
    if (k <= 0) return;
    const w0 = titleW(CFG.title) + 70, fit = Math.min(o.s ?? 1.05, (o.maxW ?? 1100) / w0), rot = o.rot ?? -0.05;
    const s = fit * slamK(k, o.big ?? 2.6) * (1 + (o.pk ?? 0) * 0.06);
    _titleNoFit = true;
    try {
      title3D(ctx, t, x, y, s, rot, o.depth ?? 16, o.ext || EXT[CFG.pal] || EXT.gold);
    } finally {
      _titleNoFit = false;
    }
    if (k >= 1) dbgBoxC(ctx, "text", "title", x, y, w0 * fit, 215 * fit, rot);
  }
  function title3D(ctx, t, x, y, s, rot, depth, col) {
    s *= titleFit(x);
    const w = (titleW(CFG.title) + 64 + depth * 1.4) * Math.abs(s), h = (242 + depth * 2.2) * Math.abs(s);
    const c = Math.abs(Math.cos(rot)), r = Math.abs(Math.sin(rot));
    window.alertPiecePainter?.label?.("heading", CFG.title);
    $part(ctx, "heading", x, y, Math.max(1, w * c + h * r), Math.max(1, w * r + h * c), () => {
      titleLayerDraw(ctx, x, y, s, rot, depth, col);
      titleFace(ctx, t, x, y, s, rot);
    });
  }
  function titleFace(ctx, t, x, y, s, rot) {
    const txt = CFG.title, pal = PAL[CFG.pal];
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(s, s);
    ctx.font = titleFont(txt);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.fillStyle = palFill(ctx, -95, 95, t, pal);
    $stroke(ctx, "fillText", txt, 0, 0);
    ctx.save();
    ctx.beginPath();
    ctx.rect(-2e3, -120, 4e3, 95);
    ctx.clip();
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = "#fff";
    $stroke(ctx, "fillText", txt, 0, 0);
    ctx.restore();
    const sw = (t - 4) * 0.9 % 1.6;
    if (sw > 0 && sw < 1) {
      ctx.save();
      ctx.globalCompositeOperation = "source-atop";
      const gx = -900 + sw * 1800, gr = ctx.createLinearGradient(gx - 120, 0, gx + 120, 0);
      gr.addColorStop(0, "rgba(255,255,255,0)");
      gr.addColorStop(0.5, "rgba(255,255,255,0.85)");
      gr.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = gr;
      $stroke(ctx, "fillText", txt, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }
  function titleLayerDraw(ctx, x, y, s, rot, depth, col) {
    const L = titleLayer(depth, col);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(s / L.K, s / L.K);
    $stroke(ctx, "drawImage", L.cvs, -L.ox * L.K, -L.oy * L.K);
    ctx.restore();
  }
  function titleLayer(depth, col) {
    const txt = CFG.title, font = titleFont(txt), pal = PAL[CFG.pal] || PAL.gold;
    const key = [txt, font, depth, depth ? col[0] : "", depth ? col[1] : "", pal.glow].join("|");
    const hit = _titleLayers.get(key);
    if (hit) return hit;
    if (_titleLayers.size > 8) _titleLayers.clear();
    const K = 1.25, w = titleW(txt) + 330, h = 560, ox = w / 2 - 12, oy = h / 2 - 18;
    const cvs = mk(Math.ceil(w * K), Math.ceil(h * K)), x = cvs.getContext("2d");
    x.scale(K, K);
    x.translate(ox, oy);
    x.font = font;
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.lineJoin = "round";
    for (let i = depth; i >= 1; i--) {
      x.strokeStyle = col[i % 2];
      x.lineWidth = 56;
      $stroke(x, "strokeText", txt, i * 1.4, i * 2.2);
    }
    x.shadowColor = pal.glow;
    x.shadowBlur = 40 * K;
    x.strokeStyle = "#1a0838";
    x.lineWidth = 56;
    $stroke(x, "strokeText", txt, 0, 0);
    x.shadowBlur = 0;
    const gold = x.createLinearGradient(0, -110, 0, 110);
    gold.addColorStop(0, "#fff6c0");
    gold.addColorStop(0.45, "#ffb21a");
    gold.addColorStop(0.55, "#c76a00");
    gold.addColorStop(1, "#ffe27a");
    x.strokeStyle = gold;
    x.lineWidth = 34;
    $stroke(x, "strokeText", txt, 0, 0);
    x.strokeStyle = "#fff";
    x.lineWidth = 10;
    $stroke(x, "strokeText", txt, 0, 0);
    const layer = { cvs, ox, oy, K };
    _titleLayers.set(key, layer);
    return layer;
  }
  function ringBurst(ctx, x, y, l, o = {}) {
    const d = o.dur ?? 0.4;
    if (l < 0 || l > d) return;
    const p = l / d;
    const r = (o.r0 ?? 120) + eo(p) * (o.r1 ?? 1300);
    $part(ctx, "effect", x, y, r * 2, r * 2 * (o.sq ?? 0.62), () => {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.strokeStyle = o.col || `rgba(255,255,230,${(1 - p) * (o.a ?? 0.9)})`;
      ctx.globalAlpha = 1 - p;
      ctx.lineWidth = (o.w ?? 40) * (1 - p) + 2;
      ctx.beginPath();
      ctx.ellipse(x, y, (o.r0 ?? 120) + eo(p) * (o.r1 ?? 1300), ((o.r0 ?? 120) + eo(p) * (o.r1 ?? 1300)) * (o.sq ?? 0.62), o.rot ?? -0.08, 0, 7);
      $stroke(ctx, "stroke");
      ctx.restore();
    });
  }
  function speedLines(ctx, cx, cy, n, inner, col, seed, rot = 0, wmul = 1) {
    ctx.save();
    ctx.fillStyle = col;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const a = rot + (i + R(seed, i) * 0.6) / n * Math.PI * 2;
      const w = (4e-3 + R(seed, i + 300) * 0.012) * wmul;
      const r0 = inner * (0.7 + R(seed, i + 600) * 0.8), r1 = 2400;
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a - w) * r1, cy + Math.sin(a - w) * r1);
      ctx.lineTo(cx + Math.cos(a + w) * r1, cy + Math.sin(a + w) * r1);
    }
    $stroke(ctx, "fill");
    ctx.restore();
  }
  function girlV2(ctx, gx, gy, gh, t, o = {}) {
    if (!GIRL) return;
    const rot = o.rot ?? 0.02, pal = PAL[CFG.pal] || PAL.gold;
    const paint = () => {
      if (o.trail) o.trail();
      if (o.outline !== false) {
        if (o.neon ?? pal.rainbow) neonOutline(ctx, GIRL_SIL, gx, gy, gh, t, rot);
        else {
          outlineV2(ctx, GIRL_SIL, gx, gy, gh, rot, o.col || pal.edge[1], Math.max(8, gh * 8e-3));
          outlineV2(ctx, GIRL_SIL, gx, gy, gh, rot, "#fff", Math.max(4, gh * 35e-4), 10);
        }
      }
      drawImg(ctx, GIRL, gx, gy, gh, rot, o.alpha ?? 1);
      if (DBG.on) {
        const w = GIRL.width * gh / GIRL.height, fx = gx - w / 2 + FACE.x * w, fy = gy - gh / 2 + FACE.y * gh, r = FACE.s * gh * 0.5;
        dbgBox(ctx, "face", "girl", fx - r, fy - r * 0.85, fx + r, fy + r * 1.05);
      }
    };
    if (o.piece === false) paint();
    else $part(ctx, "figure", gx, gy, GIRL.width * gh / GIRL.height, gh, paint);
  }
  function palBG(ctx, t, pal, cx = 730, cy = 420) {
    if (pal.rainbow) return rainbowBG(ctx, t * 2.2);
    const bg = ctx.createRadialGradient(cx, cy, 0, cx, cy, 1500);
    [0, 0.12, 0.38, 0.7, 1].forEach((p, i) => bg.addColorStop(p, pal.bg[i]));
    ctx.fillStyle = bg;
    $stroke(ctx, "fillRect", 0, 0, W, H);
    ctx.save();
    ctx.filter = "blur(16px)";
    const n = 32, rot = t * 0.5;
    for (let i = 0; i < n; i += 2) {
      ctx.fillStyle = "rgba(255,255,255,0.16)";
      const a0 = rot + i / n * Math.PI * 2, a1 = a0 + Math.PI / n;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a0) * 2600, cy + Math.sin(a0) * 2600);
      ctx.lineTo(cx + Math.cos(a1) * 2600, cy + Math.sin(a1) * 2600);
      $stroke(ctx, "fill");
    }
    ctx.restore();
    speedLines(ctx, cx, cy, 90, 500, "rgba(255,255,255,0.5)", Math.floor(t * 30), 0, 0.7);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 36; i++) {
      const ph = (t * (1.2 + R(i, 1)) + R(i, 2)) % 1;
      const s = Math.sin(ph * Math.PI);
      star4(ctx, R(i, 3) * W, R(i, 4) * H, 10 + s * (14 + R(i, 5) * 30), "#fff", s * 0.85);
    }
    ctx.restore();
  }
  function star4(ctx, x, y, r, col, a = 1) {
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = col;
    ctx.translate(x, y);
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const rr = i % 2 ? r * 0.16 : r;
      const an = i / 8 * Math.PI * 2 - Math.PI / 2;
      ctx.lineTo(Math.cos(an) * rr, Math.sin(an) * rr);
    }
    $stroke(ctx, "fill");
    ctx.restore();
  }
  function rainbowBG(ctx, t) {
    const bg = ctx.createRadialGradient(560, 470, 0, 560, 470, 1500);
    bg.addColorStop(0, "#fffbe0");
    bg.addColorStop(0.12, "#ffe14a");
    bg.addColorStop(0.35, "#ff5aa5");
    bg.addColorStop(0.62, "#7a3cff");
    bg.addColorStop(1, "#10073a");
    ctx.fillStyle = bg;
    $stroke(ctx, "fillRect", 0, 0, W, H);
    ctx.save();
    ctx.globalCompositeOperation = "overlay";
    ctx.filter = "blur(18px)";
    const n = 36, rot = t * 0.35;
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = `hsla(${(i * 360 / n + t * 120) % 360},100%,62%,${i % 2 ? 0.75 : 0.3})`;
      const a0 = rot + i / n * Math.PI * 2, a1 = a0 + Math.PI / n;
      ctx.beginPath();
      ctx.moveTo(560, 470);
      ctx.lineTo(560 + Math.cos(a0) * 2600, 470 + Math.sin(a0) * 2600);
      ctx.lineTo(560 + Math.cos(a1) * 2600, 470 + Math.sin(a1) * 2600);
      $stroke(ctx, "fill");
    }
    ctx.restore();
    speedLines(ctx, 560, 470, 90, 520, "rgba(255,255,255,0.55)", Math.floor(t * 30), 0, 0.7);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 46; i++) {
      const ph = (t * (1.2 + R(i, 1)) + R(i, 2)) % 1;
      const s = Math.sin(ph * Math.PI);
      star4(ctx, R(i, 3) * W, R(i, 4) * H, 10 + s * (16 + R(i, 5) * 34), i % 3 ? "#fff" : "#fff2a8", s * 0.9);
    }
    ctx.restore();
  }
  function rainbowBG2(ctx, t, cx = 560, cy = 470) {
    rainbowBaseV2(ctx, cx, cy);
    rainbowRaysV2(ctx, t, cx, cy);
    rainbowLinesV2(ctx, t, cx, cy);
  }
  function rainbowLinesV2(ctx, t, cx, cy) {
    speedLines(ctx, cx, cy, 90, 520, "rgba(255,255,255,0.55)", Math.floor(t * 30), 0, 0.7);
  }
  function rainbowRaysV2(ctx, t, cx, cy, editing = false) {
    const cw = ctx.canvas.width, ch = ctx.canvas.height;
    if (!_raysCanvas || _raysCanvas.width !== cw || _raysCanvas.height !== ch) _raysCanvas = mk(cw, ch);
    const x = _raysCanvas.getContext("2d");
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.clearRect(0, 0, cw, ch);
    x.setTransform(ctx.getTransform());
    const n = 36, rot = t * 0.35;
    for (let i = 0; i < n; i++) {
      x.fillStyle = `hsla(${(i * 360 / n + t * 120) % 360},100%,62%,${i % 2 ? 0.75 : 0.3})`;
      const a0 = rot + i / n * Math.PI * 2, a1 = a0 + Math.PI / n;
      x.beginPath();
      x.moveTo(cx, cy);
      x.lineTo(cx + Math.cos(a0) * 3200, cy + Math.sin(a0) * 3200);
      x.lineTo(cx + Math.cos(a1) * 3200, cy + Math.sin(a1) * 3200);
      $stroke(x, "fill");
    }
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "overlay";
    ctx.filter = editing && ctx.filter !== "none" ? ctx.filter + " blur(18px)" : "blur(18px)";
    $stroke(ctx, "drawImage", _raysCanvas, 0, 0);
    ctx.restore();
  }
  function rainbowBaseV2(ctx, cx, cy) {
    const bg = ctx.createRadialGradient(cx, cy, 0, cx, cy, 1700);
    bg.addColorStop(0, "#fffbe0");
    bg.addColorStop(0.12, "#ffe14a");
    bg.addColorStop(0.35, "#ff5aa5");
    bg.addColorStop(0.62, "#7a3cff");
    bg.addColorStop(1, "#10073a");
    ctx.fillStyle = bg;
    $stroke(ctx, "fillRect", -80, -80, W + 160, H + 160);
  }
  function mangaPanel(ctx, poly, dx, dy, alpha, draw, rimKey = "rim") {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(dx, dy);
    const path = () => {
      ctx.beginPath();
      poly.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
      ctx.closePath();
    };
    ctx.save();
    path();
    ctx.clip();
    draw();
    ctx.restore();
    $part(ctx, rimKey, CX, CY, W, H, () => {
      path();
      ctx.lineJoin = "miter";
      ctx.strokeStyle = "#111";
      ctx.lineWidth = 22;
      $stroke(ctx, "stroke");
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 10;
      $stroke(ctx, "stroke");
    });
    ctx.restore();
  }
  function finLower(ctx, m, t, pk, T0, q) {
    const { sa, o, hi, pal } = q, TT = Object.assign({ x: 650, y: sa.top + 200, maxW: 1080 }, o.title);
    slamFx(ctx, TT.x, TT.y, m - T0);
    heroTitle(ctx, t, TT.x, TT.y, lin(m, T0, T0 + 0.18), { maxW: TT.maxW, pk });
    const a = eo5(lin(m, T0 + 0.28, T0 + 0.56)), bh = 200, by = sa.bot - 36 - bh / 2, bw = 1210, x0 = sa.l, ac = pal.rainbow ? "#ff3d8b" : pal.edge[1];
    if (a > 0) {
      ctx.save();
      ctx.translate(-(1 - a) * 1500, 0);
      $part(ctx, "plate", x0 + bw / 2, by - 4, bw, bh + 8, () => {
        ctx.save();
        ctx.shadowColor = "rgba(0,0,0,0.5)";
        ctx.shadowBlur = 30;
        ctx.fillStyle = "rgba(20,10,48,0.94)";
        ctx.beginPath();
        ctx.moveTo(x0, by - bh / 2);
        ctx.lineTo(x0 + bw, by - bh / 2);
        ctx.lineTo(x0 + bw - 70, by + bh / 2);
        ctx.lineTo(x0, by + bh / 2);
        ctx.closePath();
        $stroke(ctx, "fill");
        ctx.restore();
        ctx.fillStyle = ac;
        ctx.beginPath();
        ctx.moveTo(x0, by - bh / 2);
        ctx.lineTo(x0 + 290, by - bh / 2);
        ctx.lineTo(x0 + 240, by + bh / 2);
        ctx.lineTo(x0, by + bh / 2);
        $stroke(ctx, "fill");
        ctx.fillStyle = "#ffe14a";
        $stroke(ctx, "fillRect", x0, by - bh / 2 - 8, bw, 8);
      });
      fitText(ctx, alertLabel("medalText", o.tag || (isRaid() ? "RAID" : "GIFT")), x0 + 150, by + 2, 170, "56px 'Dela Gothic One'", "#ffffff", "rgba(20,10,48,0.55)", 8, "center", "badge");
      fitText(ctx, CFG.sub1, x0 + 320, by - 50, 790, "900 54px 'Noto Sans TC'", "#ffffff", null, 0, "left", "byline");
      fitText(ctx, CFG.sub2, x0 + 320, by + 40, 790, "900 90px 'Noto Sans TC'", goldFill(ctx, 46), "#ffffff", 14, "left", "amount");
      ctx.restore();
      if (a >= 1) dbgBox(ctx, "text", "plate", x0 + 300, by - bh / 2 + 14, x0 + 1120, by + bh / 2 - 8);
    }
    if ((hi || o.medal) && o.medal !== false) {
      const M = Object.assign({ x: x0 + bw + 40, y: by - bh / 2 - 36, sc: 0.78 }, o.medal);
      medalV2(ctx, t, M.x, M.y, lin(m, T0 + 0.5, T0 + 0.68), pk, M.sc);
    }
    if ((hi || o.mascot) && o.mascot !== false) {
      const S = Object.assign({ x: x0 + 400, y: by - bh / 2 - 112, h: 250 }, o.mascot);
      mascotV2(ctx, t, lin(m, T0 + 0.7, T0 + 1), S.x, S.y, S.h);
    }
  }
  function slamFx(ctx, x, y, l) {
    if (l < 0) return;
    ctx.save();
    ctx.translate(x - 730, y - 420);
    v2Coins(ctx, l + T_HIT);
    ctx.restore();
    ringBurst(ctx, x, y, l, { r1: 1500 });
  }
  function v2Coins(ctx, t) {
    $part(ctx, "confetti", 730, 420, W, H, () => coins(ctx, t));
  }
  function coins(ctx, t) {
    const lt = t - T_HIT;
    if (lt < 0 || lt > 1.6) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < CFG.coins; i++) {
      const a = R(i, 1) * Math.PI * 2, v = 900 + R(i, 2) * 1800;
      const x = 730 + Math.cos(a) * v * lt, y = 420 + Math.sin(a) * v * lt * 0.8 + 1400 * lt * lt;
      const s = 6 + R(i, 3) * 14, al = 1 - lt / 1.6, sp = Math.cos(lt * 20 + i);
      ctx.fillStyle = i % 3 ? `rgba(255,${200 + R(i, 4) * 55 | 0},60,${al})` : `rgba(255,255,255,${al})`;
      ctx.beginPath();
      ctx.ellipse(x, y, s * Math.abs(sp) + 1, s, a, 0, 7);
      $stroke(ctx, "fill");
    }
    ctx.restore();
  }
  function finCount(ctx, m, t, pk, T0, q) {
    const { sa, o, hi } = q, raid = isRaid(), x = o.side === "L" ? 600 : 1320, av = sa.bot - sa.top, Y = (f) => sa.top + av * f;
    slamFx(ctx, x, Y(0.13), m - T0);
    heroTitle(ctx, t, x, Y(0.13), lin(m, T0, T0 + 0.18), { maxW: 940, s: 0.6, rot: -0.03, pk, depth: 12 });
    const a1 = eo(lin(m, T0 + 0.28, T0 + 0.48));
    if (a1 > 0) {
      ctx.save();
      ctx.globalAlpha *= a1;
      ctx.translate(x + (1 - a1) * 60, Y(0.305));
      ctx.rotate(-0.03);
      $part(ctx, "plate", -3, 0, 886, 104, () => {
        ctx.fillStyle = "#1a0838";
        ctx.beginPath();
        ctx.moveTo(-430, -44);
        ctx.lineTo(440, -52);
        ctx.lineTo(424, 46);
        ctx.lineTo(-446, 52);
        $stroke(ctx, "fill");
        ctx.fillStyle = "#ffe14a";
        $stroke(ctx, "fillRect", -438, 44, 860, 6);
      });
      fitText(ctx, CFG.sub1, 0, 0, 800, "900 56px 'Noto Sans TC'", "#fff", null, 0, "center", "byline");
      ctx.restore();
      if (a1 >= 1) dbgBoxC(ctx, "text", "plate", x, Y(0.305), 880, 100, -0.03);
    }
    const ck = lin(m, T0 + 0.12, T0 + 0.5), l2 = m - T0 - 0.5;
    if (ck > 0) {
      const pre = raid ? "" : "×", full = pre + CFG.n, txt = pre + animatedCount(eo(ck));
      ctx.save();
      ctx.font = "150px 'Dela Gothic One'";
      const w = ctx.measureText(full).width + 60;
      ctx.restore();
      const s0 = Math.min(av / 365, 900 / w), s = s0 * (l2 >= 0 ? 1 + Math.exp(-l2 * 9) * 0.28 + pk * 0.03 : 0.9);
      if (l2 >= 0) ringBurst(ctx, x, Y(0.59), l2, { r1: 1200, dur: 0.4 });
      wordV2(ctx, txt, x, Y(0.59), 1, { piece: "amount", pop: false, s, fill: goldFill(ctx), stroke: "#3a1400", rot: -0.04, depth: 14, box: false, font: "150px 'Dela Gothic One'" });
      if (l2 >= 0.3) dbgBoxC(ctx, "text", "count", x, Y(0.59), w * s0 * 0.94, 132 * s0, -0.04);
    }
    const a2 = eo(lin(m, T0 + 0.5, T0 + 0.7));
    if (a2 > 0) {
      const fs = Math.round(84 * Math.min(1, av / 900)), label = LX(raid ? "lblRaid" : "lblGift");
      window.alertPiecePainter?.label?.("accent", label);
      ctx.save();
      ctx.globalAlpha *= a2;
      $part(ctx, "accent", x, Y(0.88) + (1 - a2) * 30, fs * 5.4, fs * 1.2, () => inkText(ctx, label, x, Y(0.88) + (1 - a2) * 30, fs, "#ffe14a", "#1a0838"));
      ctx.restore();
      if (a2 >= 1) dbgBoxC(ctx, "text", "label", x, Y(0.88), fs * 5.4, fs * 1.2, 0);
    }
    if ((hi || o.mascot) && o.mascot !== false) {
      const S = Object.assign({ x: o.side === "L" ? 150 : W - 150, y: sa.bot - 130, h: 240 }, o.mascot);
      mascotV2(ctx, t, lin(m, T0 + 0.7, T0 + 1), S.x, S.y, S.h, o.side !== "L");
    }
  }
  function inkText(ctx, txt, x, y, size, fill, stroke = "#1a0838", font = "Noto Sans TC", w = 900) {
    ctx.save();
    ctx.font = `${w} ${size}px '${font}'`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.strokeStyle = stroke;
    ctx.lineWidth = size * 0.22;
    $stroke(ctx, "strokeText", txt, x, y);
    ctx.fillStyle = fill;
    $stroke(ctx, "fillText", txt, x, y);
    ctx.restore();
  }
  function wordV2(ctx, txt, x, y, k, o = {}) {
    if (k <= 0) return;
    const s = (o.s ?? 1) * (o.pop === false ? 1 : slamK(k, o.big ?? 2.2, 1.6)) * (1 + (o.beat ?? 0));
    const font = o.font || (curLang() === "zh-TW" && DELA_MISSING.test(txt) ? "900 150px 'Noto Sans TC'" : "150px 'Dela Gothic One', 'Noto Sans TC'"), depth = o.depth ?? 8, stroke = o.stroke || "#1a0838";
    ctx.save();
    ctx.globalAlpha *= o.a ?? 1;
    ctx.translate(x, y);
    ctx.rotate(o.rot ?? -0.05);
    ctx.scale(s, s);
    ctx.font = font;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    const tw = ctx.measureText(txt).width;
    let fit = 1;
    if (o.maxW) {
      fit = Math.min(1, o.maxW / ((tw + 50) * (o.s ?? 1)));
      ctx.scale(fit, fit);
    }
    const strokes = (c) => {
      c.font = font;
      for (let i = depth; i >= 1; i--) {
        c.strokeStyle = stroke;
        c.lineWidth = 40;
        $stroke(c, "strokeText", txt, i * 1.3, i * 2);
      }
      c.strokeStyle = stroke;
      c.lineWidth = 40;
      $stroke(c, "strokeText", txt, 0, 0);
      c.strokeStyle = "#fff";
      c.lineWidth = 12;
      $stroke(c, "strokeText", txt, 0, 0);
    };
    const key = o.piece || "heading";
    window.alertPiecePainter?.label?.(key, txt);
    $part(ctx, key, 0, 0, tw + 50, 190 + depth * 2, () => {
      const K = Math.min(3, Math.max(1, (o.s ?? 1) * fit)) * 1.1;
      const L = tw * K < 3600 ? strokeLayer(["w", txt, font, depth, stroke, K.toFixed(2)].join("|"), tw + 190, 380, K, strokes) : null;
      if (L) strokeLayerDraw(ctx, L);
      else strokes(ctx);
      ctx.font = font;
      ctx.fillStyle = o.fill || "#ffe14a";
      $stroke(ctx, "fillText", txt, 0, 0);
      ctx.save();
      ctx.beginPath();
      ctx.rect(-2e3, -95, 4e3, 80);
      ctx.clip();
      ctx.globalAlpha *= 0.3;
      ctx.fillStyle = "#fff";
      $stroke(ctx, "fillText", txt, 0, 0);
      ctx.restore();
    });
    if (k >= 1 && o.box !== false) {
      const w = tw + 50;
      dbgBox(ctx, "text", "word:" + txt, -w / 2, -95, w / 2, 95);
    }
    ctx.restore();
  }
  function strokeLayerDraw(ctx, L) {
    ctx.save();
    ctx.scale(1 / L.K, 1 / L.K);
    $stroke(ctx, "drawImage", L.cvs, -L.ox * L.K, -L.oy * L.K);
    ctx.restore();
  }
  function finVertical(ctx, m, t, pk, T0, q) {
    const { sa, o, hi } = q, R2 = o.side === "R", latin = isLatinTitle(), chars = latin ? [] : splitTitle(CFG.title), n = chars.length || 1, top = sa.top + 24, bot = sa.bot - 24, step = Math.min(205, (bot - top) / n), sc = step / 205, x = R2 ? W - 290 : 290, y0 = (top + bot) / 2 - step * (n - 1) / 2;
    slamFx(ctx, x, latin ? (top + bot) / 2 : y0, m - T0);
    if (latin) heroTitle(ctx, t, x, (top + bot) / 2, lin(m, T0, T0 + 0.18), { maxW: bot - top - 40, s: 0.95, rot: R2 ? Math.PI / 2 : -Math.PI / 2, pk });
    if (!latin && m > T0) $part(ctx, "heading", x, (top + bot) / 2, 240 * sc + 24, step * n + 20, () => {
      chars.forEach((c, i) => {
        const ti = T0 + i * 0.08, k = lin(m, ti, ti + 0.15);
        if (k <= 0) return;
        const yy = y0 + i * step;
        ringBurst(ctx, x, yy, m - ti, { r0: 60, r1: 620, dur: 0.3, w: 18 });
        vGlyph(ctx, t, c, x + (i % 2 ? 12 : -12), yy, sc * 0.96 * (k < 1 ? 2.6 - 1.6 * eback(k, 1.5) : 1 + decay(m, [[ti, 1]], 10) * 0.06) * (c.length > 1 ? 0.88 : 1), i % 2 ? 0.05 : -0.05, 12);
      });
    });
    if (!latin && m >= T0 + n * 0.08 + 0.15) dbgBoxC(ctx, "text", "title", x, (top + bot) / 2, 215 * sc + 20, step * n - 20, 0);
    const P2 = Object.assign({ x: CX + (R2 ? -340 : 340), y: sa.bot - 132, sc: 0.95 }, o.plate);
    plateV2(ctx, t, eo(lin(m, T0 + 0.28, T0 + 0.48)), P2.x, P2.y, P2.sc);
    if ((hi || o.medal) && o.medal !== false) {
      const M = Object.assign({ x: R2 ? 250 : W - 240, y: sa.top + 150, sc: 0.9 }, o.medal);
      medalV2(ctx, t, M.x, M.y, lin(m, T0 + 0.5, T0 + 0.68), pk, M.sc);
    }
    if ((hi || o.mascot) && o.mascot !== false) {
      const S = Object.assign({ x: P2.x + (R2 ? 300 : -300), y: P2.y - 205, h: 250 }, o.mascot);
      mascotV2(ctx, t, lin(m, T0 + 0.7, T0 + 1), S.x, S.y, S.h, R2);
    }
  }
  function plateV2(ctx, t, a, x, y, sc = 1.1) {
    if (a <= 0 || sc <= 0) return;
    subLine(ctx, t, a, x, y - (1 - a) * 30, sc);
    if (a >= 1) dbgBoxC(ctx, "text", "plate", x - 10 * sc, y, 950 * sc, 190 * sc, -0.06);
  }
  function subLine(ctx, t, a, X = 800, Y = 750, SC = 1.25) {
    if (a <= 0) return;
    ctx.save();
    ctx.globalAlpha *= a;
    ctx.translate(X, Y);
    ctx.rotate(-0.06);
    ctx.scale(SC, SC);
    $part(ctx, "plate", -10, 1, 960, 194, () => {
      ctx.fillStyle = "#1a0838";
      ctx.beginPath();
      ctx.moveTo(-470, -80);
      ctx.lineTo(470, -96);
      ctx.lineTo(450, 86);
      ctx.lineTo(-490, 98);
      $stroke(ctx, "fill");
      ctx.fillStyle = "#ffe14a";
      $stroke(ctx, "fillRect", -470, 82, 920, 8);
    });
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.font = "900 46px 'Noto Sans TC'";
    const w1 = ctx.measureText(CFG.sub1).width, f1 = Math.min(1, 840 / w1);
    $part(ctx, "byline", 0, -42, Math.max(1, w1 * f1), 52 * f1, () => {
      ctx.save();
      ctx.translate(0, -42);
      ctx.scale(f1, f1);
      ctx.fillStyle = "#fff";
      $stroke(ctx, "fillText", CFG.sub1, 0, 0);
      ctx.restore();
    });
    ctx.font = "900 80px 'Noto Sans TC'";
    const w2 = ctx.measureText(CFG.sub2).width, f2 = Math.min(1, 820 / w2);
    $part(ctx, "amount", 0, 40, w2 * f2 + 16, 96 * f2, () => {
      ctx.save();
      ctx.translate(0, 40);
      ctx.scale(f2, f2);
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 16;
      $stroke(ctx, "strokeText", CFG.sub2, 0, 0);
      const ag = ctx.createLinearGradient(0, -46, 0, 34);
      ag.addColorStop(0, "#fff3a0");
      ag.addColorStop(0.5, "#ffb21a");
      ag.addColorStop(0.52, "#ff7a00");
      ag.addColorStop(1, "#ff3d8b");
      ctx.fillStyle = ag;
      $stroke(ctx, "fillText", CFG.sub2, 0, 0);
      ctx.restore();
    });
    ctx.restore();
  }
  function vGlyph(ctx, t, ch, x, y, s, rot, depth) {
    const pal = PAL[CFG.pal] || PAL.gold, ext = EXT[CFG.pal] || EXT.gold, font = titleFont(CFG.title);
    const strokes = (c) => {
      c.font = font;
      for (let i = depth; i >= 1; i--) {
        c.strokeStyle = ext[i % 2];
        c.lineWidth = 56;
        $stroke(c, "strokeText", ch, i * 1.4, i * 2.2);
      }
      c.shadowColor = pal.glow;
      c.shadowBlur = 40 * (c === ctx ? 1 : 1.1);
      c.strokeStyle = "#1a0838";
      c.lineWidth = 56;
      $stroke(c, "strokeText", ch, 0, 0);
      c.shadowBlur = 0;
      const gold = c.createLinearGradient(0, -110, 0, 110);
      gold.addColorStop(0, "#fff6c0");
      gold.addColorStop(0.45, "#ffb21a");
      gold.addColorStop(0.55, "#c76a00");
      gold.addColorStop(1, "#ffe27a");
      c.strokeStyle = gold;
      c.lineWidth = 34;
      $stroke(c, "strokeText", ch, 0, 0);
      c.strokeStyle = "#fff";
      c.lineWidth = 10;
      $stroke(c, "strokeText", ch, 0, 0);
    };
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(s, s);
    ctx.font = font;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    const L = strokeLayer(["vg", ch, font, depth, ext[0], ext[1], pal.glow].join("|"), ctx.measureText(ch).width + 330, 560, 1.1, strokes);
    if (L) strokeLayerDraw(ctx, L);
    else strokes(ctx);
    ctx.font = font;
    ctx.fillStyle = palFill(ctx, -95, 95, t, pal);
    $stroke(ctx, "fillText", ch, 0, 0);
    ctx.save();
    ctx.beginPath();
    ctx.rect(-300, -120, 600, 95);
    ctx.clip();
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = "#fff";
    $stroke(ctx, "fillText", ch, 0, 0);
    ctx.restore();
    ctx.restore();
  }
  function rainbowPiecesV2(ctx, t, cx, cy) {
    $part(ctx, "backdrop", CX, CY, W, H, () => rainbowBaseV2(ctx, cx, cy));
    $part(ctx, "rays", CX, CY, W, H, () => rainbowRaysV2(ctx, t, cx, cy, true));
    $part(ctx, "glints", CX, CY, W, H, () => rainbowLinesV2(ctx, t, cx, cy));
  }
  function finaleHero(ctx, m, t, o = {}) {
    const L = LAYS[o.lay || "R"], hi = CFG.id === "g25" || CFG.id === "g50" || CFG.id === "g100" || !!CFG.hi;
    const G = Object.assign({}, L.girl, o.girl), TT = Object.assign({}, L.title, o.title), PL = Object.assign({}, L.plate, o.plate);
    const MD = o.medal === false || !hi && !o.medal ? null : Object.assign({}, L.medal, o.medal);
    const MS = o.mascot === false || !hi && !o.mascot ? null : Object.assign({}, L.mascot, o.mascot);
    const T0 = o.tTitle ?? 0.32, pw = CFG.power ?? 1, pal = PAL[CFG.pal] || PAL.gold;
    const tick = o.ticker ?? (CFG.id === "g50" || CFG.id === "g100" || !!CFG.tick);
    if (G.y === void 0 && G.h) G.y = (tick ? 150 : o.led ?? hi ? 100 : 66) + G.h / 2;
    if (tick && MD && !(o.medal && o.medal.y !== void 0) && MD.y > 800) {
      MD.y -= 66;
      MD.sc *= 0.9;
      if (!(o.plate && o.plate.y !== void 0)) PL.y -= 30;
      if (!(o.title && o.title.y !== void 0)) TT.y -= 20;
    }
    if (tick && MS && !(o.mascot && o.mascot.y !== void 0) && MS.y > 800) MS.y -= 60;
    const hits = [[0, 1], [T0, 0.9]];
    if (MD) hits.push([T0 + 0.5, 0.6]);
    for (let b = T0 + 0.9; b < 5; b += 0.4) hits.push([b, 0.26]);
    const pk = decay(m, hits, 13);
    ctx.save();
    camV2(ctx, o.cam ? o.cam[0] : CX, o.cam ? o.cam[1] : CY, 1.014 + pk * 0.045 + Math.min(m, 5) * 5e-3);
    shakeAt(ctx, t, (2 + pk * 24) * pw);
    $part(ctx, "backdrop", CX, CY, W, H, () => {
      if (o.bg) o.bg(ctx, m, t, pk);
      else if (pal.rainbow) rainbowBG2(ctx, t * 2.2, o.bgC ? o.bgC[0] : G.x - 120, o.bgC ? o.bgC[1] : 380);
      else {
        ctx.save();
        ctx.translate(-30, -20);
        ctx.scale(1.03, 1.04);
        palBG(ctx, t, pal, G.x - 120, 360);
        ctx.restore();
      }
    });
    if (o.back) o.back(ctx, m, t, pk);
    const gk = lin(m, o.tGirl ?? 0.08, (o.tGirl ?? 0.08) + 0.36);
    if (gk > 0 && G.h) {
      const e = eo5(gk), dir = G.from === "right" ? 1 : G.from === "left" ? -1 : 0, gh = G.h * (1 + pk * 0.018);
      const gx = G.x + dir * (1 - e) * 1e3, gy = G.y + (G.from === "below" ? (1 - e) * 950 : 0) + Math.sin(t * 2.1) * 6;
      const trail = () => {
        if (gk < 1 && dir) for (let i = 1; i <= 4; i++) drawImg(ctx, silC(GIRL_SIL, `hsl(${i * 70},100%,62%)`), gx + dir * i * 90 * (1 - gk), gy, gh, G.rot, 0.35);
      };
      girlV2(ctx, gx, gy, gh, t, { rot: G.rot, trail });
    }
    if (o.mid) o.mid(ctx, m, t, pk);
    const tk = lin(m, T0, T0 + 0.18);
    if (m >= T0) {
      ctx.save();
      ctx.translate(TT.x - 730, TT.y - 420);
      v2Coins(ctx, m - T0 + T_HIT);
      ctx.restore();
      ringBurst(ctx, TT.x, TT.y, m - T0, { r1: 1500 });
    }
    heroTitle(ctx, t, TT.x, TT.y, tk, { maxW: TT.maxW, rot: TT.rot, pk, s: TT.s, depth: TT.depth });
    plateV2(ctx, t, eo(lin(m, T0 + 0.28, T0 + 0.48)), PL.x, PL.y, PL.sc);
    if (MD) medalV2(ctx, t, MD.x, MD.y, lin(m, T0 + 0.5, T0 + 0.68), pk, MD.sc);
    if (MS) mascotV2(ctx, t, lin(m, T0 + 0.7, T0 + 1), MS.x, MS.y, MS.h, MS.flip);
    if (o.front) o.front(ctx, m, t, pk);
    ctx.restore();
    if (o.confetti !== false) v2Confetti(ctx, m, 0.05, o.confettiN ?? (hi ? 150 : 70), o.confetti || ["#ffe27a", "#fff6c0", "#ffffff", pal.edge ? pal.edge[1] : "#ff5aa5", "#ff5a8c"], 5);
    if (tick) {
      const e = 1 - eo5(lin(m, T0 + 0.2, T0 + 0.45));
      if (m > T0 + 0.2) {
        $part(ctx, "ticker", CX, CY, W, H, () => {
          tickerBand(ctx, t, 92 - e * 180, -1);
          tickerBand(ctx, t, H - 92 + e * 180, 1);
        });
      }
    }
    if (o.led ?? hi) $part(ctx, "rim", CX, CY, W, H, () => {
      ctx.save();
      ctx.globalAlpha = lin(m, 0, 0.25);
      if (pal.rainbow) ledFrame(ctx, t);
      else ledFrameHue(ctx, t, (i) => ({ red: 0, blue: 205, sky: 200, green: 120 }[CFG.pal] ?? 38) + (i * 7 + t * 80) % 20);
      ctx.restore();
    });
    if (m >= T0) v2Flash(ctx, (1 - lin(m, T0, T0 + 0.1)) * 0.32, "#fff6d0");
  }
  function vRaid4BPre(ctx, t) {
    const T = RP4, app = eo(lin(t, 0, 0.25)), CXp = 960, CYp = 520;
    let lv = 0;
    for (const c of T.c) if (t >= c) lv++;
    const open = t >= T.open, ol = t - T.open, hits = [...T.c.map((c, i) => [c, 0.5 + 0.2 * i]), [T.open, 1], [T.flag, 0.6]], pk = decay(t, hits, 10), fu = lin(t, T.flag, T.hit);
    const cnt = animatedCount(Math.pow(lin(t, T.open + 0.25, T.flag + 0.2), 1.5));
    ctx.save();
    camV2(ctx, CXp, CYp, 1.014 + pk * 0.05 + lv * 0.015 + ei(fu) * 0.12);
    shakeAt(ctx, t, pk * 24 + lv * 2 + fu * 10);
    $part(ctx, "backdrop", CX, CY, W, H, () => {
      ctx.save();
      ctx.globalAlpha = app;
      const sky = ctx.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, "#080626");
      sky.addColorStop(1, "#2a1260");
      ctx.fillStyle = sky;
      $stroke(ctx, "fillRect", -80, -80, W + 160, H + 160);
      for (let i = 0; i < 110; i++) {
        const tw = 0.55 + 0.45 * Math.sin(t * (2 + R(i, 4) * 4) + i);
        if (i % 9 === 0) star4(ctx, R(i, 1) * W, R(i, 2) * H, 8 + 12 * tw, "#fff", 0.8 * tw);
        else {
          ctx.fillStyle = `rgba(255,255,240,${0.3 + 0.6 * R(i, 3) * tw})`;
          $stroke(ctx, "fillRect", R(i, 1) * W, R(i, 2) * H, 3, 3);
        }
      }
      ctx.restore();
    });
    if (!open && lv) {
      const lc = T.c[lv - 1], grow = [0.22, 0.5, 0.85][lv - 1] * (0.75 + 0.25 * eo(lin(t, lc, lc + 0.15))), col = ["#ffffff", "#8fe0ff", "#ffd21a"][lv - 1];
      $part(ctx, "effect", CXp, CYp, W, H, () => {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const gl = ctx.createRadialGradient(CXp, CYp, 0, CXp, CYp, 260 + lv * 220);
        gl.addColorStop(0, col);
        gl.addColorStop(0.3, col + "88");
        gl.addColorStop(1, "rgba(0,0,0,0)");
        ctx.globalAlpha = 0.5 + 0.15 * Math.sin(t * 30);
        ctx.fillStyle = gl;
        $stroke(ctx, "fillRect", -80, -80, W + 160, H + 160);
        ctx.restore();
        ctx.save();
        ctx.shadowColor = col;
        ctx.shadowBlur = 24;
        cracks(ctx, 7, CXp, CYp, grow, col, 5 + lv * 2);
        ctx.restore();
        cracks(ctx, 7, CXp, CYp, grow, "#ffffff", 2);
      });
      ringBurst(ctx, CXp, CYp, t - lc, { r0: 40, r1: 700 + lv * 300, dur: 0.35, sq: 1, w: 16 });
    }
    if (open) {
      portalV2(ctx, t, CXp, CYp, 470 * eback(lin(ol, 0, 0.4), 1.5) * (1 + pk * 0.03));
      $part(ctx, "confetti", CX, CY, W, H, () => {
        if (ol < 0.7) for (let i = 0; i < 26; i++) {
          const a = R(i, 21) * Math.PI * 2, d = 200 + ol * (900 + R(i, 22) * 1400), s = 30 + R(i, 23) * 70;
          ctx.save();
          ctx.globalAlpha = 1 - ol / 0.7;
          ctx.translate(CXp + Math.cos(a) * d, CYp + Math.sin(a) * d * 0.8 + 600 * ol * ol);
          ctx.rotate(ol * 9 * (R(i, 24) - 0.5) + i);
          ctx.fillStyle = i % 2 ? "rgba(200,220,255,0.85)" : "rgba(255,255,255,0.9)";
          ctx.beginPath();
          ctx.moveTo(-s, -s * 0.4);
          ctx.lineTo(s, -s * 0.7);
          ctx.lineTo(s * 0.3, s);
          ctx.closePath();
          $stroke(ctx, "fill");
          ctx.restore();
        }
      });
      const ships = [];
      for (let i = 0; i < 18; i++) {
        const u = (t - (T.open + 0.25 + i * 0.105)) / 1.15;
        if (u <= 0 || u >= 1) continue;
        ships.push([u, i]);
      }
      ships.sort((a, b) => a[0] - b[0]);
      for (const [u, i] of ships) {
        const a = i * 2.4 + R(i, 31) * 0.8, e = Math.pow(u, 2.3), d = 40 + e * 1500, x = CXp + Math.cos(a) * d * 1.25, y = CYp + Math.sin(a) * d * 0.7 + e * 200, h = 40 + e * 760;
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.strokeStyle = `hsla(${i * 47 % 360},100%,70%,${0.5 * (1 - u)})`;
        ctx.lineWidth = 6 + e * 40;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(CXp, CYp);
        ctx.lineTo(x, y - h * 0.4);
        $stroke(ctx, "stroke");
        ctx.restore();
        ctx.save();
        ctx.globalAlpha = Math.min(1, u * 5) * (1 - lin(u, 0.85, 1));
        shipV2(ctx, x, y, h, t, { ph: i, flip: Math.cos(a) < 0, crew: h > 300 ? 1 : 0, rot: Math.cos(a) < 0 ? 0.08 : -0.08 });
        ctx.restore();
      }
      if (fu > 0) {
        const h = 160 + ei(fu) * 2900;
        shipV2(ctx, CXp - h * 0.06, CYp + h * 0.42, h, t, { crew: 2, ph: 0 });
      }
    }
    ctx.restore();
    if (!open && lv) wordV2(ctx, ["ピシッ", "ピシピシ…!?", "来るぞ…!!"][lv - 1], 960, 170, lin(t, T.c[lv - 1], T.c[lv - 1] + 0.12), { piece: "openingTitle", s: 0.75 + lv * 0.12, fill: ["#ffffff", "#8fe0ff", "#ffd21a"][lv - 1], stroke: "#0a0420", rot: -0.04, beat: Math.sin(t * 24) * 0.02 * lv });
    if (open && t < T.hit) {
      const colr = t >= T.flag ? rainbowFill(ctx, -70, 70, t) : "#ffd21a";
      wordV2(ctx, ppl(cnt), 960, 975, 1, { piece: "middleCount", pop: false, s: 0.8 + (t >= T.flag ? 0.12 : 0), fill: colr, stroke: "#0a0420", rot: -0.03, box: false });
      if (t >= T.flag) wordV2(ctx, "旗艦、突入!!", 960, 150, lin(t, T.flag, T.flag + 0.14), { piece: "middleTitle", s: 1.05, fill: "#ff3a4a", stroke: "#ffffff", rot: -0.04, beat: Math.sin(t * 28) * 0.03 });
    }
    for (const c of T.c) if (t >= c && t < c + 0.1) v2Flash(ctx, (1 - (t - c) / 0.1) * 0.25, "#fff");
    if (open) v2Flash(ctx, (1 - lin(ol, 0, 0.2)) * 0.75, "#fff");
    if (t >= T.hit) {
      v2Flash(ctx, lin(t, T.hit, T.hit + 0.08) * 0.95, "#fff");
      cracks(ctx, 11, 960, 540, lin(t, T.hit, T.T) * 1.2, "#1a0838", 6);
    }
  }
  function shipV2(ctx, x, y, h, t, o = {}) {
    if (!SHIP || h <= 0) return;
    const w = SHIP.width * h / SHIP.height, ph = o.ph || 0, G = SHIP_GEO;
    ctx.save();
    ctx.translate(x, y + Math.sin(t * 2.2 + ph) * h * 0.018);
    ctx.rotate(Math.sin(t * 1.7 + ph) * 0.035 + (o.rot || 0));
    if (o.flip) ctx.scale(-1, 1);
    const X = (u) => -w / 2 + u * w, Y = (v) => (v - G.water) * h;
    $part(ctx, "vehicle", 0, (0.5 - G.water) * h, w, h, () => {
      $stroke(ctx, "drawImage", SHIP, -w / 2, -G.water * h, w, h);
      const n = o.crew ?? 0;
      $part(ctx, "pet", 0, Y(0.72), w * 0.72, h * 0.32, () => {
        if (n && MASCOT) {
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(X(-0.1), Y(-0.2));
          ctx.lineTo(X(1.1), Y(-0.2));
          for (let i = G.deck.length - 1; i >= 0; i--) ctx.lineTo(X(G.deck[i][0] + (i === G.deck.length - 1 ? 0.1 : i === 0 ? -0.1 : 0)), Y(G.deck[i][1]) + h * 0.012);
          ctx.closePath();
          ctx.clip();
          for (let i = 0; i < Math.min(n, G.crew.length); i++) {
            const mh = h * 0.3, bob = Math.abs(Math.sin(t * 7 + i * 1.3 + ph)) * -h * 0.03, mx = X(G.crew[i]), my = Y(0.83) - mh * 0.36 + bob;
            ctx.save();
            if (o.flip) {
              ctx.translate(mx, 0);
              ctx.scale(-1, 1);
              ctx.translate(-mx, 0);
            }
            outlineV2(ctx, MASCOT, mx, my, mh, Math.sin(t * 7 + i) * 0.08, "#fff", Math.max(2, h * 8e-3), 10);
            drawImg(ctx, MASCOT, mx, my, mh, Math.sin(t * 7 + i) * 0.08);
            ctx.restore();
          }
          ctx.restore();
        }
      });
      if (o.wake) {
        ctx.fillStyle = "rgba(255,255,255,0.9)";
        for (let i = 0; i < 5; i++) {
          const q = (t * 1.6 + i / 5) % 1;
          ctx.beginPath();
          ctx.ellipse(X(0.02) - q * h * 0.35, Y(G.water) + 4, h * 0.05 * (1 - q) + 3, h * 0.022 * (1 - q) + 2, 0, 0, 7);
          $stroke(ctx, "fill");
        }
      }
    });
    ctx.restore();
  }
  function portalV2(ctx, t, x, y, r, a = 1) {
    if (r < 2) return;
    $part(ctx, "item", x, y, r * 2 + 30, r * 2 + 30, () => {
      ctx.save();
      ctx.globalAlpha *= a;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 7);
      ctx.clip();
      const bg = ctx.createRadialGradient(x, y, 0, x, y, r);
      bg.addColorStop(0, "#ffffff");
      bg.addColorStop(0.25, "#ffe9a0");
      bg.addColorStop(0.6, "#b04aff");
      bg.addColorStop(1, "#1a0a50");
      ctx.fillStyle = bg;
      $stroke(ctx, "fillRect", x - r, y - r, r * 2, r * 2);
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < 16; i++) {
        const z = (i / 16 + t * 1.2) % 1, rr = 24 * Math.pow(r / 18, z);
        ctx.strokeStyle = `hsla(${(i * 40 + t * 200) % 360},100%,65%,${Math.min(1, z * 1.6) * 0.8})`;
        ctx.lineWidth = 2 + z * 26;
        ctx.beginPath();
        ctx.arc(x + Math.sin(t * 3 + i) * 12 * z, y + Math.cos(t * 2 + i) * 10 * z, rr, 0, 7);
        $stroke(ctx, "stroke");
      }
      ctx.restore();
      $part(ctx, "scopeRim", x, y, r * 2 + 44, r * 2 + 44, () => {
        ctx.save();
        ctx.globalAlpha *= a;
        ctx.lineWidth = 30;
        ctx.strokeStyle = "#2b1a3a";
        ctx.beginPath();
        ctx.arc(x, y, r + 6, 0, 7);
        $stroke(ctx, "stroke");
        const gg = ctx.createLinearGradient(0, y - r, 0, y + r);
        gg.addColorStop(0, "#fff2a0");
        gg.addColorStop(1, "#c87a00");
        ctx.lineWidth = 18;
        ctx.strokeStyle = gg;
        ctx.beginPath();
        ctx.arc(x, y, r + 6, 0, 7);
        $stroke(ctx, "stroke");
        ctx.translate(x, y);
        ctx.rotate(t * 0.8);
        ctx.fillStyle = "#fffbe0";
        for (let i = 0; i < 12; i++) {
          const an = i / 12 * Math.PI * 2;
          ctx.save();
          ctx.translate(Math.cos(an) * (r + 6), Math.sin(an) * (r + 6));
          ctx.rotate(an);
          ctx.beginPath();
          ctx.moveTo(0, -16);
          ctx.lineTo(10, 0);
          ctx.lineTo(0, 16);
          ctx.lineTo(-10, 0);
          $stroke(ctx, "fill");
          ctx.restore();
        }
        ctx.restore();
      });
    });
  }
  function cracks(ctx, seed, cx, cy, grow, col = "#fff", lw = 3) {
    ctx.save();
    ctx.strokeStyle = col;
    ctx.lineCap = "round";
    ctx.lineJoin = "miter";
    for (let i = 0; i < 11; i++) {
      let a = i / 11 * Math.PI * 2 + R(seed, i) * 0.5, x = cx, y = cy, len = 0;
      const L = (500 + R(seed, i + 30) * 900) * grow;
      ctx.lineWidth = lw * (0.6 + R(seed, i + 9));
      ctx.beginPath();
      ctx.moveTo(x, y);
      let j = 0;
      while (len < L) {
        const s = 40 + R(seed + i, j) * 110;
        a += (R(seed + i, j + 50) - 0.5) * 0.7;
        x += Math.cos(a) * s;
        y += Math.sin(a) * s;
        len += s;
        ctx.lineTo(x, y);
        j++;
        if (R(seed + i, j + 90) < 0.25) {
          ctx.moveTo(x, y);
          const b = a + (R(seed, j) - 0.5) * 2;
          ctx.lineTo(x + Math.cos(b) * 80, y + Math.sin(b) * 80);
          ctx.moveTo(x, y);
        }
      }
      $stroke(ctx, "stroke");
    }
    ctx.lineWidth = lw * 0.6;
    ctx.beginPath();
    for (let r = 1; r <= 3; r++) {
      const rr = r * 150 * grow;
      for (let k = 0; k <= 14; k++) {
        const a = k / 14 * Math.PI * 2;
        const q = rr * (0.85 + R(seed + r, k) * 0.3);
        k ? ctx.lineTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q) : ctx.moveTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q);
      }
    }
    $stroke(ctx, "stroke");
    ctx.restore();
  }
  function vRaid4(ctx, t) {
    if (!SHIP) return;
    $sequence(ctx, t, { T: RD4.T, cutA: 0.8, exitKind: "smear", pre: vRaid4Pre, fin: vRaid4Fin });
  }
  function vRaid4Fin(ctx, m, t) {
    finaleV2(ctx, m, t, {
      style: "count",
      tGirl: 0.12,
      tTitle: 0.62,
      separateRays: true,
      bgC: [500, 400],
      confettiN: 220,
      mascot: false,
      back: (c, mm, tt, pk) => {
        $part(c, "lights", CX, CY, W, H, () => {
          c.save();
          c.globalCompositeOperation = "lighter";
          godRays(c, 500, 380, 18, "rgba(255,255,255,0.2)", tt * 0.4, 2100, 0.4, 16);
          c.restore();
        });
        $part(c, "star", CX, CY, W, H, () => {
          fireworksAt(c, mm, [[0.4, 1e3, 230, 30], [0.7, 1700, 250, 200], [1.1, 1300, 170, 300], [1.5, 880, 420, 120], [1.9, 1760, 520, 60], [2.3, 1100, 300, 260], [2.8, 1500, 200, 180], [3.3, 920, 260, 330], [3.8, 1650, 380, 90]]);
        });
        if (ANCHOR) {
          const k = eback(lin(mm, 0.05, 0.5), 1.5), ah = 1100 * k * (1 + pk * 0.02), aw = ANCHOR.width * ah / ANCHOR.height;
          c.save();
          c.globalAlpha = 0.95;
          c.shadowColor = "rgba(255,230,140,0.9)";
          c.shadowBlur = 60;
          $part(c, "item", 500, 480 + Math.sin(tt * 1.5) * 8, Math.max(1, aw), Math.max(1, ah), () => $stroke(c, "drawImage", ANCHOR, 500 - aw / 2, 480 - ah / 2 + Math.sin(tt * 1.5) * 8, aw, ah));
          c.restore();
        }
        const e = eo5(lin(mm, 0.1, 0.7));
        c.save();
        c.translate(0, (1 - e) * 500);
        raidSeaBack(c, tt, 860, [[1010, 190, { crew: 1, ph: 0.5, flip: true }], [1700, 210, { crew: 1, ph: 2.1, flip: true }]]);
        c.restore();
        v2CoinFountain(c, mm, 0.2, 3.6, 170);
      },
      front: (c, mm, tt, pk) => raidSeal(c, tt, 300, 836, lin(mm, 1.45, 1.63), pk)
    });
  }
  function v2CoinFountain(ctx, t, start, end, count) {
    $part(ctx, "confetti", CX, CY, W, H, () => coinFountain(ctx, t, start, end, count));
  }
  function coinFountain(ctx, t, t0, t1, n) {
    const lt = t - t0;
    if (lt < 0) return;
    ctx.save();
    for (let i = 0; i < n; i++) {
      const st = R(i, 31) * (t1 - t0), l = lt - st;
      if (l < 0 || l > 1.8) continue;
      const vx = (R(i, 32) - 0.5) * 1400, vy = -1500 - R(i, 33) * 900;
      const x = CX + (R(i, 34) - 0.5) * 200 + vx * l, y = H + 40 + vy * l + 1500 * l * l;
      if (y > H + 60) continue;
      const s = 16 + R(i, 35) * 12, sp = Math.cos(l * 18 + i);
      const gg = ctx.createLinearGradient(x - s, y - s, x + s, y + s);
      gg.addColorStop(0, "#fff6c0");
      gg.addColorStop(0.5, "#ffbf1a");
      gg.addColorStop(1, "#a86400");
      ctx.fillStyle = gg;
      ctx.strokeStyle = "#7a4a00";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(x, y, s * Math.abs(sp) + 2, s, 0, 0, 7);
      $stroke(ctx, "fill");
      $stroke(ctx, "stroke");
    }
    ctx.restore();
  }
  function raidSeaBack(c, t, y, ships) {
    seaBack(c, t, y);
    for (const [x, h, o] of ships) shipV2(c, x, y - 10 + (o.dy || 0), h, t, o);
    seaFront(c, t, y + 4);
  }
  function seaFront(ctx, t, y, o = {}) {
    seaLayer(ctx, t, y + 14, Object.assign({ col: SEA_COL[2][0], col2: SEA_COL[2][1], amp: 16, wl: 170, sp: 2, ph: 2.9 }, o));
  }
  function seaLayer(ctx, t, y, o = {}) {
    const x0 = o.x0 ?? -100, x1 = o.x1 ?? W + 100, amp = o.amp ?? 14, wl = o.wl ?? 190, sp = o.sp ?? 1.6, ph = o.ph ?? 0, bottom = o.bottom ?? H + 100;
    const yy = (x) => y + Math.sin(x / wl * Math.PI * 2 + t * sp + ph) * amp + Math.sin(x / (wl * 0.37) * Math.PI * 2 - t * sp * 1.3 + ph) * amp * 0.3;
    $part(ctx, "wave", (x0 + x1) / 2, (y + bottom - amp) / 2, x1 - x0, Math.max(1, bottom - y + amp), () => {
      ctx.beginPath();
      ctx.moveTo(x0, bottom);
      for (let x = x0; x <= x1 + 12; x += 12) ctx.lineTo(x, yy(x));
      ctx.lineTo(x1, bottom);
      ctx.closePath();
      ctx.fillStyle = o.col || "#3f9af0";
      $stroke(ctx, "fill");
      ctx.save();
      ctx.clip();
      ctx.fillStyle = o.col2 || "rgba(0,30,110,0.22)";
      $stroke(ctx, "fillRect", x0, y + amp + (o.band ?? 46), x1 - x0, bottom - y);
      ctx.restore();
      ctx.beginPath();
      for (let x = x0; x <= x1 + 12; x += 12) x === x0 ? ctx.moveTo(x, yy(x)) : ctx.lineTo(x, yy(x));
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = o.lw ?? 7;
      ctx.lineJoin = "round";
      $stroke(ctx, "stroke");
      ctx.fillStyle = "rgba(255,255,255,0.75)";
      for (let x = x0 + ph * 97 % wl; x < x1; x += wl) {
        ctx.beginPath();
        ctx.ellipse(x + Math.sin(t * sp + x) * 10, yy(x) + amp + 16, wl * 0.11, 4, 0, 0, 7);
        $stroke(ctx, "fill");
      }
    });
  }
  function seaBack(ctx, t, y, o = {}) {
    seaLayer(ctx, t, y - 34, Object.assign({ col: SEA_COL[0][0], col2: SEA_COL[0][1], amp: 10, wl: 230, sp: 1.1, ph: 1.7 }, o));
    seaLayer(ctx, t, y - 12, Object.assign({ col: SEA_COL[1][0], col2: SEA_COL[1][1], amp: 13, wl: 200, sp: 1.5, ph: 0.6 }, o));
  }
  function fireworksAt(ctx, t, list) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const [ft, fx, fy, hue] of list) {
      const p = t - ft;
      if (p < 0 || p > 1.1) continue;
      for (let i = 0; i < 64; i++) {
        const a = i / 64 * Math.PI * 2 + R(i, ft);
        const r = eo(p / 1.1) * (260 + R(i, 7) * 90);
        const x = fx + Math.cos(a) * r, y = fy + Math.sin(a) * r + 170 * p * p, q = p / 1.1;
        ctx.strokeStyle = `hsla(${(hue + i * 5) % 360},100%,${70 + 20 * (1 - q)}%,${1 - q})`;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - Math.cos(a) * 34 * (1 - q), y - Math.sin(a) * 34 * (1 - q));
        $stroke(ctx, "stroke");
      }
      star4(ctx, fx, fy, 140 * (1 - p / 1.1), "#fff", 1 - p / 1.1);
    }
    ctx.restore();
  }
  function godRays(ctx, cx, cy, n, col, rot, len = 2600, wfrac = 0.5, blur = 18) {
    ctx.save();
    ctx.fillStyle = col;
    if (blur) ctx.filter = `blur(${blur}px)`;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const a0 = rot + i / n * Math.PI * 2, a1 = a0 + Math.PI * 2 / n * wfrac;
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a0) * len, cy + Math.sin(a0) * len);
      ctx.lineTo(cx + Math.cos(a1) * len, cy + Math.sin(a1) * len);
    }
    $stroke(ctx, "fill");
    ctx.restore();
  }
  function vRaid4Pre(ctx, t) {
    const T = RD4, app = eo(lin(t, 0, 0.2));
    let lv = 0;
    for (const s of T.steps) if (t >= s) lv++;
    const hits = [[0.12, 0.6], ...T.steps.map((s, i) => [s, 0.4 + 0.14 * i]), ...T.panel.map((p) => [p, 0.9])], pk = decay(t, hits, 11), wv = eio(lin(t, T.wave, T.T - 0.06));
    const cnt = animatedCount(Math.pow(lin(t, T.scope + 0.3, T.steps[4]), 1.6));
    ctx.save();
    camV2(ctx, 960, 540, 1.014 + pk * 0.05 + lv * 0.012);
    shakeAt(ctx, t, pk * 24 + lv * 1.5 + wv * 16);
    $part(ctx, "backdrop", CX, CY, W, H, () => {
      ctx.fillStyle = `rgba(4,4,16,${0.95 * app})`;
      $stroke(ctx, "fillRect", -80, -80, W + 160, H + 160);
    });
    if (t < T.panel[0] + 0.1) {
      const r = 400 * eback(lin(t, T.scope - 0.1, T.scope + 0.3), 1.4), cx = 960 + Math.sin(t * 2.3) * 14, cy = 560 + Math.cos(t * 1.9) * 10;
      if (r > 2) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, 7);
        ctx.clip();
        $part(ctx, "backdrop", cx, cy, r * 2, r * 2, () => {
          const sky = ctx.createLinearGradient(0, cy - r, 0, cy + r);
          sky.addColorStop(0, "#3a8ae8");
          sky.addColorStop(0.55, "#c8f0ff");
          ctx.fillStyle = sky;
          $stroke(ctx, "fillRect", cx - r, cy - r, r * 2, r * 2);
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          godRays(ctx, cx, cy - 60, 14, "rgba(255,255,255,0.18)", t * 0.3, 900, 0.4, 8);
          ctx.restore();
          cloudV2(ctx, cx - 190 + t * 12, cy - 210, 0.6, 0.95);
          cloudV2(ctx, cx + 220 - t * 9, cy - 120, 0.42, 0.9);
        });
        seaLayer(ctx, t, cy + 40, { col: SEA_COL[0][0], col2: SEA_COL[0][1], amp: 5, wl: 130, sp: 1.2, lw: 4, band: 22, x0: cx - r, x1: cx + r });
        const ns = Math.round(mixv(1, 26, Math.pow(lin(t, T.scope + 0.3, T.steps[4]), 1.4)));
        for (let i = ns - 1; i >= 0; i--) {
          const row = i < 5 ? 0 : i < 13 ? 1 : 2, kk = row === 0 ? i : row === 1 ? i - 5 : i - 13, nn = [5, 8, 13][row], hh = [150, 92, 56][row];
          shipV2(ctx, cx + (kk - (nn - 1) / 2) * (r * 1.7 / nn) + row % 2 * 20, cy + 50 + [70, 22, -6][row], hh * popK(lin(t, T.scope + 0.3 + i * 0.065, T.scope + 0.5 + i * 0.065), 2.2), t, { ph: i * 1.7, flip: true });
        }
        seaLayer(ctx, t, cy + 150, { col: SEA_COL[1][0], col2: SEA_COL[1][1], amp: 9, wl: 150, sp: 1.8, lw: 5, band: 30, x0: cx - r, x1: cx + r });
        ctx.restore();
        $part(ctx, "scopeRim", cx, cy, r * 2 + 54, r * 2 + 54, () => {
          ctx.save();
          ctx.lineWidth = 34;
          ctx.strokeStyle = "#2b1a3a";
          ctx.beginPath();
          ctx.arc(cx, cy, r + 10, 0, 7);
          $stroke(ctx, "stroke");
          ctx.lineWidth = 20;
          const gg = ctx.createLinearGradient(0, cy - r, 0, cy + r);
          gg.addColorStop(0, "#fff2a0");
          gg.addColorStop(1, "#c87a00");
          ctx.strokeStyle = gg;
          ctx.beginPath();
          ctx.arc(cx, cy, r + 10, 0, 7);
          $stroke(ctx, "stroke");
          ctx.strokeStyle = "rgba(20,10,40,0.7)";
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(cx - r, cy);
          ctx.lineTo(cx - r + 70, cy);
          ctx.moveTo(cx + r - 70, cy);
          ctx.lineTo(cx + r, cy);
          ctx.moveTo(cx, cy - r);
          ctx.lineTo(cx, cy - r + 70);
          ctx.moveTo(cx, cy + r - 70);
          ctx.lineTo(cx, cy + r);
          $stroke(ctx, "stroke");
          ctx.restore();
        });
      }
      if (t < T.scope) wordV2(ctx, "!", 960, 540, lin(t, 0.1, 0.22), { piece: "cue", s: 2.4, fill: "#ff3a4a", stroke: "#ffffff", rot: 0, box: false });
    } else if (t < T.T) {
      rainbowPiecesV2(ctx, t * 2.2, 960, 540);
      if (!window.alertPiecePainter?.replaced?.("backdrop")) {
        $part(ctx, "backdrop", CX, CY, W, H, () => {
          ctx.fillStyle = "rgba(10,0,40,0.35)";
          $stroke(ctx, "fillRect", -80, -80, W + 160, H + 160);
        });
      }
      const P1 = [[40, 40], [760, 40], [600, 1040], [40, 1040]], P2 = [[800, 40], [1880, 40], [1880, 560], [716, 560]], P3 = [[708, 610], [1880, 610], [1880, 1040], [640, 1040]];
      const pin = (i) => eo5(lin(t, T.panel[i], T.panel[i] + 0.22));
      if (t >= T.panel[0]) mangaPanel(ctx, P1, (1 - pin(0)) * -900, 0, 1, () => {
        $part(ctx, "plate", 400, CY, 720, 1e3, () => {
          const sk = ctx.createLinearGradient(0, 0, 0, H);
          sk.addColorStop(0, "#3a8ae8");
          sk.addColorStop(1, "#c8f0ff");
          ctx.fillStyle = sk;
          $stroke(ctx, "fillRect", 0, 0, 800, H);
        });
        $part(ctx, "glints", 400, CY, 720, 1e3, () => speedLines(ctx, 380, 620, 40, 300, "rgba(255,255,255,0.5)", Math.floor(t * 20), 0, 1));
        seaBack(ctx, t, 900);
        shipV2(ctx, 330 + (t - T.panel[0]) * 40, 930, 900, t, { crew: 2, rot: -0.05 });
        seaFront(ctx, t, 930);
      }, "panelRim");
      if (t >= T.panel[1]) mangaPanel(ctx, P2, 0, (1 - pin(1)) * -700, 1, () => {
        $part(ctx, "plate", 1300, 300, 1160, 520, () => {
          ctx.save();
          ctx.translate(-40, -30);
          ctx.scale(1.045, 1.06);
          palBG(ctx, t, PAL.gold, 1300, 300);
          ctx.restore();
        });
        if (GIRL) {
          const gh = 2300, [fx, fy] = facePos(0, 0, gh);
          $part(ctx, "figure", 1300, 300, 1160, 520, () => drawImg(ctx, GIRL, 1330 - fx, 320 - fy, gh, 0));
        }
        wordV2(ctx, "えっ!?", 1610, 150, lin(t, T.panel[1] + 0.1, T.panel[1] + 0.22), { piece: "reaction", s: 0.7, fill: "#ffffff", stroke: "#1a0838", rot: 0.08, box: false });
      }, "panelRim");
      if (t >= T.panel[2]) mangaPanel(ctx, P3, (1 - pin(2)) * 1300, 0, 1, () => {
        $part(ctx, "plate", 1260, 825, 1240, 430, () => {
          ctx.fillStyle = "#12084a";
          $stroke(ctx, "fillRect", 600, 600, 1300, 460);
        });
        $part(ctx, "glints", 1260, 825, 1240, 430, () => speedLines(ctx, 1280, 830, 50, 260, `hsla(${t * 300 % 360},100%,70%,0.4)`, Math.floor(t * 20), 0, 1));
        fitText(ctx, P.name, 1290, 760, 1e3, "150px 'Dela Gothic One', 'Noto Sans TC'", "#ffffff", "#1a0838", 30, "center", "middleName");
        fitText(ctx, LX("fleet"), 1290, 930, 1e3, "900 96px 'Noto Sans TC'", "#ffe14a", "#1a0838", 22, "center", "middleLabel");
      }, "panelRim");
      for (const p of T.panel) if (t >= p) ringBurst(ctx, 960, 540, t - p, { r1: 1400, dur: 0.35, w: 20 });
    }
    if (wv > 0) {
      const edge = mixv(W + 500, -700, wv);
      ctx.save();
      ctx.translate(edge, 0);
      ctx.rotate(Math.PI / 2);
      ctx.translate(0, -2600);
      bigWaveV2(ctx, t, 2600 - 260);
      ctx.restore();
      $part(ctx, "wave", edge + 330 + (W + 1400) / 2, CY, W + 1400, H + 200, () => {
        ctx.fillStyle = SEA_COL[2][0];
        $stroke(ctx, "fillRect", edge + 330, -100, W + 1400, H + 200);
      });
      for (let i = 0; i < 5; i++) shipV2(ctx, edge + 300 + i % 2 * 190, 150 + i * 195, 330 - i % 2 * 60, t, { crew: 1, ph: i, flip: true, rot: -0.2 });
      $part(ctx, "lights", CX, CY, W, H, () => {
        ctx.save();
        ctx.beginPath();
        ctx.rect(edge + 330, -100, W + 1400, H + 200);
        ctx.clip();
        for (let i = 0; i < 22; i++) {
          const len = 260 + R(i, 93) * 420, x = edge + 380 + (R(i, 94) * 2400 + t * 2600) % 2400;
          ctx.fillStyle = `rgba(255,255,255,${0.25 + R(i, 95) * 0.4})`;
          ctx.beginPath();
          ctx.roundRect(x, 30 + R(i, 96) * (H - 60), len, 5 + R(i, 97) * 7, 6);
          $stroke(ctx, "fill");
        }
        ctx.restore();
      });
      $part(ctx, "confetti", CX, CY, W, H, () => {
        for (let i = 0; i < 26; i++) {
          const q = (t * 2.2 + R(i, 91)) % 1;
          ctx.fillStyle = "rgba(255,255,255,0.9)";
          ctx.beginPath();
          ctx.arc(edge - 40 - q * 260, R(i, 92) * H, 20 * (1 - q) + 4, 0, 7);
          $stroke(ctx, "fill");
        }
      });
    }
    ctx.restore();
    if (wv > 0.28 && t < T.T) wordV2(ctx, "ザッパーン!!", 960, 540, lin(wv, 0.28, 0.42), { piece: "middleTitle", s: 1.5, big: 3, fill: "#ffffff", stroke: "#0a3a9a", rot: -0.06, beat: Math.sin(t * 30) * 0.03, depth: 12, box: false });
    if (t >= T.scope + 0.3 && t < T.panel[0] + 0.1) {
      const colr = lv >= 5 ? rainbowFill(ctx, -70, 70, t) : ["#ffffff", "#8fe0ff", "#7dff9a", "#ff5a6a", "#ffd21a"][lv];
      wordV2(ctx, ppl(cnt), 960, 965, 1, { piece: "openingCount", pop: false, s: 0.78 + lv * 0.06 + (lv ? Math.exp(-(t - T.steps[lv - 1]) * 9) * 0.3 : 0), fill: colr, stroke: "#0a0420", rot: -0.03, box: false });
      const lab = ["", "船影…?", "艦隊!?", "激アツ!!", "超激アツ!!", "大艦隊!!!"][lv];
      if (lv) wordV2(ctx, lab, 960, 110, lin(t, T.steps[lv - 1], T.steps[lv - 1] + 0.12), { piece: "openingTitle", s: 0.7 + lv * 0.09, fill: colr, stroke: lv >= 3 ? "#3a0010" : "#0a1450", rot: -0.04, beat: Math.sin(t * 22) * 0.02 * lv, box: false });
    }
    for (const s of T.steps) if (t >= s && t < s + 0.1) v2Flash(ctx, (1 - (t - s) / 0.1) * 0.22, "#fff");
    if (t >= T.panel[0] && t < T.panel[0] + 0.14) v2Flash(ctx, (1 - (t - T.panel[0]) / 0.14) * 0.6, "#fff");
  }
  function bigWaveV2(ctx, t, top) {
    seaLayer(ctx, t, top + 90, { col: SEA_COL[0][0], col2: SEA_COL[0][1], amp: 46, wl: 520, sp: 5, ph: 1.2, lw: 12, band: 120 });
    seaLayer(ctx, t, top + 190, { col: SEA_COL[1][0], col2: SEA_COL[1][1], amp: 54, wl: 460, sp: 6, ph: 0.3, lw: 12, band: 140 });
  }
  function cloudV2(ctx, x, y, s, a = 1) {
    ctx.save();
    ctx.globalAlpha *= a;
    ctx.translate(x, y);
    ctx.scale(s, s);
    const blob = () => {
      ctx.beginPath();
      for (const [bx, by, br] of [[-110, 10, 62], [-40, -28, 78], [48, -14, 70], [120, 14, 54]]) {
        ctx.moveTo(bx + br, by);
        ctx.arc(bx, by, br, 0, 7);
      }
      ctx.rect(-150, 14, 300, 50);
    };
    ctx.fillStyle = "#b9d8f6";
    ctx.save();
    ctx.translate(0, 12);
    blob();
    $stroke(ctx, "fill");
    ctx.restore();
    ctx.fillStyle = "#ffffff";
    blob();
    $stroke(ctx, "fill");
    ctx.restore();
  }
  function vRaid3B(ctx, t) {
    if (!MASCOT) return vRaid3(ctx, t);
    $sequence(ctx, t, { T: RF3.T, cut: false, exitKind: "whipR", pre: vRaid3BPre, fin: vRaid3BFin });
  }
  function vRaid3BFin(ctx, m, t) {
    finaleV2(ctx, m, t, {
      style: "lower",
      tag: "RAID",
      tGirl: 0.05,
      tTitle: 0.42,
      mascot: false,
      bg: (c) => {
        c.save();
        c.translate(-40, -30);
        c.scale(1.045, 1.06);
        palBG(c, t, PAL.blue, 1280, 380);
        c.restore();
      },
      back: (c, mm, tt) => {
        for (let i = 0; i < 16; i++) {
          const q = (tt * (0.28 + R(i, 3) * 0.2) + R(i, 4)) % 1, x = 80 + R(i, 5) * 1e3;
          c.save();
          c.globalAlpha = 0.9;
          mascotAt3(c, x, -160 + q * 1400, 150 + R(i, 6) * 70, q * (R(i, 7) - 0.5) * 9, i % 2 === 0);
          c.restore();
        }
      }
    });
  }
  function mascotAt3(ctx, x, y, h, rot = 0, flip = false) {
    const img = flip ? mascotFlip() : MASCOT;
    if (!img) return;
    $part(ctx, "pet", x, y, img.width * h / img.height, h, () => {
      outlineV2(ctx, img, x, y, h, rot, "#fff", Math.max(3, h * 0.02), 10);
      drawImg(ctx, img, x, y, h, rot);
    });
  }
  function vRaid3BPre(ctx, t) {
    const T = RF3, app = eo(lin(t, 0, 0.25)), fk = lin(t, T.fill0, T.full), cnt = animatedCount(eo(fk)), full = t >= T.full, bl = t - T.burst, M = 84;
    const pk = decay(t, [[T.full, 0.8], [T.burst, 1]], 9);
    ctx.save();
    camV2(ctx, 960, 560, 1.014 + 0.05 * sstep(fk) + pk * 0.05);
    shakeAt(ctx, t, pk * 24 + (full && bl < 0 ? 9 : fk * 3));
    $part(ctx, "backdrop", CX, CY, W, H, () => {
      const bg = ctx.createRadialGradient(960, 560, 0, 960, 560, 1300);
      bg.addColorStop(0, full ? "#7a1030" : "#1f4aa8");
      bg.addColorStop(1, "#070a2a");
      ctx.globalAlpha = app;
      ctx.fillStyle = bg;
      $stroke(ctx, "fillRect", -80, -80, W + 160, H + 160);
      ctx.globalAlpha = 1;
    });
    for (let j = M - 1; j >= 0; j--) {
      const r = Math.floor(j / 12), c = j % 12, aj = T.fill0 + j / M * (T.full - T.fill0) * 0.96, pop = popK(lin(t, aj, aj + 0.22), 2.2);
      if (pop <= 0) continue;
      let x = (c + 0.5 + r % 2 * 0.5) * 165 - 50 + (R(j, 5) - 0.5) * 40, y = 1e3 - r * 150 + (R(j, 6) - 0.5) * 30, rot = (R(j, 7) - 0.5) * 0.5, a = 1, h = 236 * pop;
      if (full && bl < 0) {
        x += Math.sin(t * 46 + j) * 7;
        y += Math.cos(t * 39 + j * 1.7) * 7;
        h *= 1 + 0.03 * Math.sin(t * 30 + j);
      }
      if (bl >= 0) {
        const dx = x - 960, dy = y - 560, d = Math.hypot(dx, dy) + 1, v = bl * (1500 + R(j, 8) * 1500);
        x += dx / d * v;
        y += dy / d * v - 300 * bl;
        rot += bl * (R(j, 9) - 0.5) * 16;
        h *= 1 + bl * 1.2;
        a = 1 - lin(bl, 0.3, 0.6);
      }
      if (a <= 0) continue;
      ctx.save();
      ctx.globalAlpha = a;
      mascotAt3(ctx, x, y, h, rot + Math.sin(t * 6 + j) * 0.06, R(j, 10) > 0.5);
      ctx.restore();
    }
    if (bl >= 0) for (let i = 0; i < 3; i++) ringBurst(ctx, 960, 560, bl - i * 0.07, { r1: 1600, dur: 0.5, sq: 1, w: 30 });
    if (bl < 0.1) {
      ctx.save();
      ctx.globalAlpha = (1 - lin(bl, 0, 0.1)) * eo(lin(t, T.fill0 - 0.1, T.fill0 + 0.15));
      ctx.translate(960, 560);
      const s = 1 + (full ? Math.exp(-(t - T.full) * 8) * 0.25 : 0);
      ctx.scale(s, s);
      $part(ctx, "plate", 0, 0, 772, 312, () => {
        ctx.shadowColor = "rgba(0,0,0,0.5)";
        ctx.shadowBlur = 30;
        ctx.fillStyle = full ? "#c4002a" : "#12205a";
        ctx.beginPath();
        ctx.roundRect(-380, -150, 760, 300, 60);
        $stroke(ctx, "fill");
        ctx.shadowBlur = 0;
        ctx.lineWidth = 12;
        ctx.strokeStyle = "#ffffff";
        $stroke(ctx, "stroke");
        ctx.lineWidth = 4;
        ctx.strokeStyle = "#ffe14a";
        ctx.beginPath();
        ctx.roundRect(-362, -132, 724, 264, 46);
        $stroke(ctx, "stroke");
      });
      fitText(ctx, ppl(cnt), 0, 10, 640, "190px 'Dela Gothic One', 'Noto Sans TC'", full ? "#ffe14a" : "#ffffff", "#0a0420", 22, "center", "amount");
      ctx.restore();
    }
    ctx.restore();
    if (bl < 0.1) {
      $part(ctx, "ticker", 960, 90, 1660, 65, () => {
        const a = app * (1 - lin(bl, 0, 0.1));
        ctx.save();
        ctx.globalAlpha = a;
        ctx.fillStyle = "rgba(0,0,0,0.6)";
        ctx.beginPath();
        ctx.roundRect(420, 60, 1080, 60, 30);
        $stroke(ctx, "fill");
        const gc = fk < 0.6 ? "#5cff70" : fk < 0.9 ? "#ffe14a" : "#ff3a4a";
        ctx.fillStyle = gc;
        ctx.beginPath();
        ctx.roundRect(428, 68, Math.max(44, 1064 * fk), 44, 22);
        $stroke(ctx, "fill");
        ctx.lineWidth = 5;
        ctx.strokeStyle = "#ffffff";
        ctx.beginPath();
        ctx.roundRect(420, 60, 1080, 60, 30);
        $stroke(ctx, "stroke");
        ctx.restore();
        hudText(ctx, "CAPACITY", 250, 92, 34, "#ffffff", "center", a);
        hudText(ctx, full ? "OVER!!" : Math.round(fk * 100) + "%", 1650, 92, 40, full ? Math.floor(t * 10) % 2 ? "#ff3a4a" : "#ffe14a" : "#ffffff", "center", a);
      });
    }
    if (t > 1.1 && !full) wordV2(ctx, "ぎゅうぎゅう…", 960, 262, lin(t, 1.1, 1.25), { s: 0.9, fill: "#ffffff", stroke: "#0a1450", rot: -0.04, beat: Math.sin(t * 24) * 0.03 });
    if (full && bl < 0) {
      const hz = eo5(lin(t, T.full, T.full + 0.2));
      hazard(ctx, H - 74 * hz, 74, -t * 320);
      wordV2(ctx, "満員!!", 960, 262, lin(t, T.full, T.full + 0.14), { s: 1.6, big: 3, fill: Math.floor(t * 10) % 2 ? "#ff2a3a" : "#ffe14a", stroke: "#1a0008", rot: -0.05, beat: Math.sin(t * 30) * 0.03, depth: 12 });
    }
    if (bl >= 0 && t < T.T) wordV2(ctx, "ドーン!!", 960, 540, lin(bl, 0, 0.12), { s: 2, big: 3, fill: "#ffffff", stroke: "#0a3a9a", rot: -0.06, depth: 14, box: false });
    if (full) v2Flash(ctx, (1 - lin(t, T.full, T.full + 0.12)) * 0.4, "#ffd0d0");
    if (bl >= 0) v2Flash(ctx, (1 - lin(bl, 0, 0.2)) * 0.8, "#fff");
  }
  function hazard(ctx, y, h, off) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, y, W, h);
    ctx.clip();
    ctx.fillStyle = "#ffd21a";
    $stroke(ctx, "fillRect", 0, y, W, h);
    ctx.fillStyle = "#111";
    for (let x = -200 + off % 120; x < W + 200; x += 120) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 60, y);
      ctx.lineTo(x + 60 - h, y + h);
      ctx.lineTo(x - h, y + h);
      $stroke(ctx, "fill");
    }
    ctx.restore();
  }
  function hudText(ctx, txt, x, y, size, col, align = "left", a = 1) {
    ctx.save();
    ctx.globalAlpha *= a;
    ctx.font = `700 ${size}px 'Noto Sans TC'`;
    ctx.letterSpacing = `${Math.round(size * 0.12)}px`;
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    ctx.shadowColor = col;
    ctx.shadowBlur = 10;
    ctx.fillStyle = col;
    $stroke(ctx, "fillText", txt, x, y);
    ctx.restore();
  }
  function vRaid3(ctx, t) {
    if (!SHIP) return;
    $sequence(ctx, t, { T: RD3.T, cutA: 0.7, cutCol: "#e8f6ff", exitKind: "slice", pre: vRaid3Pre, fin: vRaid3Fin });
  }
  function vRaid3Fin(ctx, m, t) {
    finaleV2(ctx, m, t, {
      style: "vertical",
      tGirl: 0.05,
      tTitle: 0.42,
      mascot: false,
      girl: { x: 1400, from: "right", rot: 0.02 },
      plate: { x: 890, y: 560, sc: 0.9 },
      bg: (c, mm) => {
        c.save();
        c.translate(-40, -30);
        c.scale(1.045, 1.06);
        palBG(c, t, PAL.blue, 1280, 380);
        c.restore();
      },
      back: (c, mm, tt) => {
        const e = eo5(lin(mm, 0, 0.6));
        c.save();
        c.translate(0, (1 - e) * 420);
        raidSeaBack(c, tt, 905, [[1e3, 215, { crew: 1, ph: 2 }], [680, 280, { crew: 2, ph: 0.4 }]]);
        c.restore();
        splashV2(c, 820, 900, mm - 0.5, 1.2);
      },
      front: (c, mm, tt) => {
        for (let i = 0; i < 2; i++) gullV2(c, 560 + i * 380 + Math.sin(tt * 0.8 + i) * 70, 150 + i * 40 + Math.cos(tt * 1.3 + i) * 14, 1.1, tt + i * 0.3);
      }
    });
  }
  function gullV2(ctx, x, y, s, t) {
    const f = Math.sin(t * 9) * 0.5;
    ctx.save();
    ctx.translate(x, y);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    $part(ctx, "accent", 0, 0, 90 * s, 60 * s, () => {
      for (const [col, lw] of [["#2b1a3a", 9 * s], ["#ffffff", 5 * s]]) {
        ctx.strokeStyle = col;
        ctx.lineWidth = lw;
        ctx.beginPath();
        ctx.moveTo(-34 * s, (-6 - 14 * f) * s);
        ctx.quadraticCurveTo(-16 * s, (-18 - 4 * f) * s, 0, 0);
        ctx.quadraticCurveTo(16 * s, (-18 - 4 * f) * s, 34 * s, (-6 - 14 * f) * s);
        $stroke(ctx, "stroke");
      }
    });
    ctx.restore();
  }
  function splashV2(ctx, x, y, l, s = 1) {
    if (l < 0 || l > 0.7) return;
    const p = l / 0.7;
    $part(ctx, "confetti", x, y - 100 * s, 550 * s, 360 * s, () => {
      for (let i = 0; i < 16; i++) {
        const a = -Math.PI / 2 + (R(i, 61) - 0.5) * 2.2, v = (260 + R(i, 62) * 420) * s, px = x + Math.cos(a) * v * l, py = y + Math.sin(a) * v * l + 900 * s * l * l, r = (7 + R(i, 63) * 10) * s * (1 - p * 0.6);
        ctx.fillStyle = i % 3 ? "#ffffff" : "#bfe8ff";
        ctx.strokeStyle = "#2b6ad0";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, 7);
        $stroke(ctx, "fill");
        $stroke(ctx, "stroke");
      }
    });
  }
  function vRaid3Pre(ctx, t) {
    const T = RD3, app = eo(lin(t, 0, 0.25)), cnt = animatedCount(eo(lin(t, T.radar + 0.2, T.lock))), nb = Math.round(46 * eo(lin(t, T.radar + 0.1, T.lock)));
    const pk = decay(t, [[T.word, 1], [T.lock, 1]], 10), wv = eio(lin(t, T.wave, T.T - 0.08));
    ctx.save();
    camV2(ctx, 960, 560, 1.014 + pk * 0.045 + 0.05 * sstep(lin(t, T.radar, T.lock)));
    shakeAt(ctx, t, pk * 22 + (t > T.radar && t < T.lock ? 3 : 0) + wv * 14);
    $part(ctx, "backdrop", CX, CY, W, H, () => {
      ctx.fillStyle = `rgba(6,10,36,${0.9 * app})`;
      $stroke(ctx, "fillRect", -80, -80, W + 160, H + 160);
      ctx.save();
      ctx.globalAlpha = app * (0.1 + 0.08 * Math.sin(t * 18));
      ctx.fillStyle = "#ff2a3a";
      $stroke(ctx, "fillRect", -80, -80, W + 160, H + 160);
      ctx.restore();
    });
    if (t > T.radar - 0.1) {
      const rk = eback(lin(t, T.radar - 0.1, T.radar + 0.3), 1.5);
      ctx.save();
      ctx.translate(960, 600);
      ctx.scale(rk, rk);
      radarV2(ctx, t, 0, 0, 300, nb);
      ctx.restore();
    }
    lampV2(ctx, 200, 190, 210, t, app);
    lampV2(ctx, W - 200, 190, 210, t + 0.35, app);
    if (wv > 0) {
      const top = mixv(1250, -260, wv);
      bigWaveV2(ctx, t, top);
      shipV2(ctx, 520, top + 150, 420, t, { crew: 1, ph: 1, rot: -0.18 });
      shipV2(ctx, 1460, top + 190, 380, t, { crew: 1, ph: 2.2, rot: -0.14, flip: true });
      seaLayer(ctx, t, top + 290, { col: SEA_COL[2][0], col2: SEA_COL[2][1], amp: 60, wl: 420, sp: 7, ph: 2.2, lw: 14, band: 160 });
      shipV2(ctx, 960, top + 330, 640, t, { crew: 2, ph: 0, rot: -0.1 });
      seaLayer(ctx, t, top + 480, { col: "#1558c0", col2: "rgba(0,10,80,0.35)", amp: 50, wl: 380, sp: 8, ph: 3.3, lw: 14, band: 200 });
    }
    ctx.restore();
    const hz = eo5(lin(t, 0.05, 0.3)) * (1 - eo(lin(t, T.wave + 0.15, T.wave + 0.5)));
    if (hz > 0) {
      hazard(ctx, -74 + 74 * hz, 74, t * 320);
      hazard(ctx, H - 74 * hz, 74, -t * 320);
    }
    if (t < T.wave + 0.25) {
      ctx.save();
      ctx.globalAlpha = 1 - lin(t, T.wave, T.wave + 0.25);
      wordV2(ctx, alertLabel("title", "RAID!!"), 960, 212, lin(t, T.word, T.word + 0.14), { s: 1.25, big: 3, fill: Math.floor(t * 10) % 2 ? "#ff2a3a" : "#ffe14a", stroke: "#1a0008", rot: -0.04, beat: Math.sin(t * 28) * 0.03, depth: 12 });
      if (t > T.radar + 0.2) {
        hudText(ctx, alertLabel("ticker", "RAID DETECTED"), 960, 946, 34, "#7dffc0", "center", eo(lin(t, T.radar + 0.2, T.radar + 0.4)));
        wordV2(ctx, ppl(cnt), 960, 600, 1, { piece: "amount", pop: false, s: 0.9 + (t >= T.lock ? Math.exp(-(t - T.lock) * 8) * 0.5 : 0), font: "150px 'Dela Gothic One', 'Noto Sans TC'", fill: t >= T.lock ? "#ffe14a" : "#ffffff", stroke: "#04160f", rot: -0.03, box: false });
      }
      ctx.restore();
    }
    if (t >= T.lock) v2Flash(ctx, (1 - lin(t, T.lock, T.lock + 0.12)) * 0.45, "#ffd0d0");
  }
  function lampV2(ctx, x, y, h, t, a = 1) {
    if (!LAMP) return;
    const w = LAMP.width * h / LAMP.height, sw = Math.sin(t * 9);
    $part(ctx, "lights", x, y, w, h, () => {
      ctx.save();
      ctx.globalAlpha *= a;
      ctx.globalCompositeOperation = "lighter";
      ctx.filter = "blur(14px)";
      for (const d of [-1, 1]) {
        const len = 900 * Math.abs(sw) + 120;
        const gr = ctx.createLinearGradient(x, y, x + d * len, y);
        gr.addColorStop(0, "rgba(255,60,60,0.75)");
        gr.addColorStop(1, "rgba(255,60,60,0)");
        ctx.fillStyle = gr;
        ctx.beginPath();
        ctx.moveTo(x, y - h * 0.18);
        ctx.lineTo(x + d * len, y - h * 0.9);
        ctx.lineTo(x + d * len, y + h * 0.9);
        ctx.lineTo(x, y + h * 0.18);
        $stroke(ctx, "fill");
      }
      const gl = ctx.createRadialGradient(x, y, 0, x, y, h * 1.3);
      gl.addColorStop(0, `rgba(255,80,80,${0.5 + 0.3 * Math.abs(sw)})`);
      gl.addColorStop(1, "rgba(255,60,60,0)");
      ctx.fillStyle = gl;
      $stroke(ctx, "fillRect", x - h * 1.3, y - h * 1.3, h * 2.6, h * 2.6);
      ctx.restore();
      ctx.save();
      ctx.globalAlpha *= a;
      $stroke(ctx, "drawImage", LAMP, x - w / 2, y - h / 2, w, h);
      ctx.restore();
    });
  }
  function radarV2(ctx, t, x, y, r, n, a = 1) {
    $part(ctx, "item", x, y, r * 2 + 32, r * 2 + 32, () => {
      ctx.save();
      ctx.globalAlpha *= a;
      ctx.shadowColor = "rgba(44,255,154,0.6)";
      ctx.shadowBlur = 40;
      ctx.fillStyle = "#062a1e";
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 7);
      $stroke(ctx, "fill");
      ctx.shadowBlur = 0;
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 7);
      ctx.clip();
      ctx.strokeStyle = "rgba(44,255,154,0.45)";
      ctx.lineWidth = 3;
      for (const q of [0.33, 0.66, 1]) {
        ctx.beginPath();
        ctx.arc(x, y, r * q, 0, 7);
        $stroke(ctx, "stroke");
      }
      ctx.beginPath();
      ctx.moveTo(x - r, y);
      ctx.lineTo(x + r, y);
      ctx.moveTo(x, y - r);
      ctx.lineTo(x, y + r);
      $stroke(ctx, "stroke");
      const sw = t * 4.2;
      for (let i = 0; i < 40; i++) {
        ctx.fillStyle = `rgba(44,255,154,${0.5 * (1 - i / 40)})`;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.arc(x, y, r, sw - i * 0.03 - 0.03, sw - i * 0.03);
        $stroke(ctx, "fill");
      }
      for (let i = 0; i < n; i++) {
        const an = R(i, 81) * Math.PI * 2, rr = r * (0.15 + 0.8 * Math.sqrt(R(i, 82))), d = ((sw - an) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2), br = Math.max(0.35, 1 - d / 5);
        ctx.fillStyle = `rgba(255,${90 + 140 * br | 0},90,${br})`;
        ctx.beginPath();
        ctx.arc(x + Math.cos(an) * rr, y + Math.sin(an) * rr, 7 + 6 * br, 0, 7);
        $stroke(ctx, "fill");
      }
      ctx.restore();
      ctx.lineWidth = 14;
      ctx.strokeStyle = "#ffd24a";
      ctx.beginPath();
      ctx.arc(x, y, r + 5, 0, 7);
      $stroke(ctx, "stroke");
      ctx.lineWidth = 5;
      ctx.strokeStyle = "#2b1a3a";
      ctx.beginPath();
      ctx.arc(x, y, r + 13, 0, 7);
      $stroke(ctx, "stroke");
      ctx.beginPath();
      ctx.arc(x, y, r - 3, 0, 7);
      $stroke(ctx, "stroke");
      ctx.restore();
    });
  }
  function vRaid2B(ctx, t) {
    if (!MASCOT) return vRaid2(ctx, t);
    $sequence(ctx, t, { T: 1e9, exitKind: "slice", pre: vRaid2BScene });
  }
  function vRaid2BScene(ctx, t) {
    const GY = 940, app = eo(lin(t, 0, 0.3)), rise = (1 - eback(lin(t, 0, 0.5), 1.2)) * 320, TT = 1.75, pk = decay(t, [[TT, 1]], 11), N = 9, l = t - TT;
    ctx.save();
    camV2(ctx, 960, 900, 1.012 + pk * 0.03);
    shakeAt(ctx, t, pk * 16);
    dimBG(ctx, app * 0.6, [960, 560, 1e3, "rgba(90,170,255,0.3)"]);
    $part(ctx, "plate", CX, GY + rise + 100, W, 210, () => {
      ctx.save();
      ctx.translate(0, rise);
      const cg = ctx.createLinearGradient(0, GY, 0, GY + 200);
      cg.addColorStop(0, "#2a86f0");
      cg.addColorStop(1, "#144ab8");
      ctx.fillStyle = cg;
      $stroke(ctx, "fillRect", -100, GY, W + 200, 300);
      ctx.fillStyle = "#ffffff";
      $stroke(ctx, "fillRect", -100, GY - 5, W + 200, 10);
      ctx.fillStyle = "#ffe14a";
      $stroke(ctx, "fillRect", -100, GY + 14, W + 200, 5);
      ctx.fillStyle = "rgba(255,255,255,0.3)";
      for (let x = -120 - t * 260 % 120; x < W + 120; x += 120) {
        ctx.beginPath();
        ctx.moveTo(x, GY + 78);
        ctx.lineTo(x + 30, GY + 52);
        ctx.lineTo(x + 60, GY + 78);
        ctx.lineTo(x + 30, GY + 104);
        $stroke(ctx, "fill");
      }
      ctx.restore();
    });
    for (let i = 0; i < N; i++) {
      const e = eo5(lin(t, 0.2 + (N - 1 - i) * 0.08, 1.15 + (N - 1 - i) * 0.08)), x = mixv(-260 - (N - 1 - i) * 40, 150 + i * 202, e), ph = t * 8.5 - i * 0.7, jump = l >= 0 && l < 0.5 ? Math.sin(l / 0.5 * Math.PI) * 170 * (1 - i % 3 * 0.12) : 0, y = GY - 104 - Math.abs(Math.sin(ph)) * (e < 1 ? 40 : 20) - jump + rise;
      $part(ctx, "ribbon", x + 102, y - 74, 110, 218, () => {
        if (i % 2 === 0) {
          const fc = ["#ff5a8c", "#ffe14a", "#7dff9a", "#8fd8ff", "#c8a0ff"][i / 2 % 5];
          ctx.save();
          ctx.translate(x + 62, y - 30);
          ctx.rotate(0.16 + Math.sin(ph) * 0.08);
          ctx.strokeStyle = "#fff2c0";
          ctx.lineWidth = 8;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(0, 60);
          ctx.lineTo(0, -150);
          $stroke(ctx, "stroke");
          ctx.fillStyle = fc;
          ctx.strokeStyle = "#2b1a3a";
          ctx.lineWidth = 4;
          ctx.lineJoin = "round";
          ctx.beginPath();
          ctx.moveTo(0, -150);
          ctx.quadraticCurveTo(50, -140 + Math.sin(t * 9 + i) * 10, 96, -118);
          ctx.quadraticCurveTo(50, -100 + Math.sin(t * 9 + i) * 10, 0, -90);
          ctx.closePath();
          $stroke(ctx, "fill");
          $stroke(ctx, "stroke");
          ctx.restore();
        }
      });
      mascotAt3(ctx, x, y, 236, Math.sin(ph) * 0.08);
    }
    if (l >= 0) {
      shardsV2(ctx, 960, 350, l, 36, ["#ffffff", "#bff0ff", "#fff2a8"]);
      ringBurst(ctx, 960, 350, l, { r1: 1300, col: "rgba(200,240,255,1)" });
      $part(ctx, "confetti", CX, CY, W, H, () => {
        for (const sx of [-1, 1]) {
          const q = l - 0.05;
          if (q > 0 && q < 0.9) for (let i = 0; i < 30; i++) {
            const a = -Math.PI / 2 - sx * (0.25 + R(i, 1) * 0.55), v = 1e3 + R(i, 2) * 800, x = 960 + sx * 900 + Math.cos(a) * v * q, y = 1e3 + Math.sin(a) * v * q + 900 * q * q;
            ctx.fillStyle = ["#ffd24a", "#ff5a8a", "#5fc8ff", "#fff"][i % 4];
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(q * 12 + i);
            $stroke(ctx, "fillRect", -10, -5, 20, 10);
            ctx.restore();
          }
        }
      });
    }
    heroTitle(ctx, t, 960, 350, lin(t, TT, TT + 0.18), { maxW: 1320, pk, rot: -0.03 });
    plateV2(ctx, t, eo(lin(t, TT + 0.28, TT + 0.48)), 960, 585, 0.92);
    ctx.restore();
    if (l >= 0) v2Confetti(ctx, t, TT, 70, ["#ffffff", "#8fd8ff", "#ffe27a", "#ff7aa8"], 73);
    if (l >= 0) v2Flash(ctx, (1 - lin(l, 0, 0.1)) * 0.22, "#dff4ff");
  }
  function shardsV2(ctx, x, y, l, n = 28, cols = ["#fff6c0", "#ffd24a", "#ffffff"]) {
    if (l < 0 || l > 0.9) return;
    const p = l / 0.9;
    $part(ctx, "confetti", x, y + 700 * l * l, 68 + l * 2400, 68 + l * 1800, () => {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < n; i++) {
        const a = R(i, 41) * Math.PI * 2, v = 500 + R(i, 42) * 900;
        star4(ctx, x + Math.cos(a) * v * l * (1 - p * 0.35), y + Math.sin(a) * v * l * 0.75 * (1 - p * 0.35) + 700 * l * l, (10 + R(i, 43) * 24) * (1 - p), cols[i % cols.length], 1 - p);
      }
      ctx.restore();
    });
  }
  function dimBG(ctx, a, glow) {
    $part(ctx, "backdrop", CX, CY, W, H, () => {
      ctx.save();
      ctx.fillStyle = `rgba(6,5,18,${0.62 * a})`;
      $stroke(ctx, "fillRect", -80, -80, W + 160, H + 160);
      if (glow) {
        const [x, y, r, col] = glow;
        const gr = ctx.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, col);
        gr.addColorStop(1, "rgba(0,0,0,0)");
        ctx.globalAlpha = a;
        ctx.fillStyle = gr;
        $stroke(ctx, "fillRect", -80, -80, W + 160, H + 160);
      }
      ctx.restore();
    });
  }
  function vRaid2(ctx, t) {
    if (!SHIP) return;
    $sequence(ctx, t, { T: 1e9, exitKind: "whipL", pre: vRaid2Scene });
  }
  function vRaid2Scene(ctx, t) {
    const SEA = 850, rise = (1 - eback(lin(t, 0, 0.5), 1.2)) * 460, TT = 1.75, pk = decay(t, [[1.45, 0.5], [TT, 1]], 11);
    ctx.save();
    camV2(ctx, 960, 900, 1.012 + pk * 0.03);
    shakeAt(ctx, t, pk * 16);
    ctx.translate(0, rise);
    $part(ctx, "backdrop", CX, SEA - 210, W, 420, () => {
      const hz = ctx.createLinearGradient(0, SEA - 420, 0, SEA);
      hz.addColorStop(0, "rgba(120,200,255,0)");
      hz.addColorStop(1, "rgba(120,200,255,0.4)");
      ctx.fillStyle = hz;
      $stroke(ctx, "fillRect", -100, SEA - 420, W + 200, 420);
    });
    seaBack(ctx, t, SEA);
    const e1 = eo5(lin(t, 0.25, 1.45)), e2 = eo5(lin(t, 0.6, 1.9)), e3 = eo5(lin(t, 0.85, 2.15));
    shipV2(ctx, mixv(-300, 112, e2), SEA - 26, 330, t, { crew: 1, ph: 1.3, wake: e2 < 0.98 });
    shipV2(ctx, mixv(-420, 812, e3), SEA - 30, 215, t, { crew: 1, ph: 2.6, wake: e3 < 0.98 });
    seaLayer(ctx, t, SEA - 6, { col: SEA_COL[1][0], col2: SEA_COL[1][1], amp: 12, wl: 210, sp: 1.7, ph: 4.2 });
    shipV2(ctx, mixv(-520, 480, e1), SEA + 12, 620, t, { crew: 2, ph: 0, wake: e1 < 0.98, rot: e1 < 1 ? -0.035 * (1 - e1) : 0 });
    seaFront(ctx, t, SEA + 6);
    splashV2(ctx, 760, SEA + 10, t - 1.42, 1.2);
    for (let i = 0; i < 3; i++) gullV2(ctx, 300 + i * 420 + Math.sin(t * 0.8 + i) * 80, 300 + i * 60 + Math.cos(t * 1.3 + i * 2) * 20 - rise, 1.2 - i * 0.15, t + i * 0.3);
    if (t >= TT) {
      shardsV2(ctx, 1400, 590, t - TT, 34, ["#ffffff", "#bff0ff", "#fff2a8"]);
      ringBurst(ctx, 1400, 590, t - TT, { r1: 1100, col: "rgba(200,240,255,1)" });
    }
    heroTitle(ctx, t, 1400, 590, lin(t, TT, TT + 0.18), { maxW: 930, pk });
    plateV2(ctx, t, eo(lin(t, TT + 0.28, TT + 0.48)), 1408, 876, 0.94);
    ctx.restore();
    if (t >= TT) v2Confetti(ctx, t, TT, 60, ["#ffffff", "#8fd8ff", "#ffe27a", "#ff7aa8"], 71);
    if (t >= TT) v2Flash(ctx, (1 - lin(t, TT, TT + 0.1)) * 0.22, "#dff4ff");
  }
  function vRaid1B(ctx, t) {
    const D = CFG.dur, X0 = 76, Y0 = 772, TW = 940, TH = 252, SX = TW - 236, k = eback(lin(t, 0, 0.5), 1.25), out = ei(lin(t, D - 0.5, D - 0.05)), ST = 1.3, pal = PAL.sky, f = Math.floor(t * 60);
    const hit = decay(t, [[ST, 1]], 12);
    ctx.save();
    ctx.globalAlpha = 1 - out;
    ctx.translate(-(1 - k) * 1200 - out * 1200 + (R(f, 1) - 0.5) * hit * 12, (R(f, 2) - 0.5) * hit * 12);
    ctx.translate(X0 + TW / 2, Y0 + TH / 2);
    ctx.rotate(-0.035 - (1 - k) * 0.2);
    ctx.translate(-TW / 2, -TH / 2);
    for (let i = 0; i < 3; i++) {
      const pk = popK(lin(t, 1.7 + i * 0.12, 2 + i * 0.12), 2.2);
      if (pk > 0) mascotAt3(ctx, 330 + i * 150, 8 - 78 * pk - Math.abs(Math.sin(t * 7 + i)) * 12, 170, Math.sin(t * 7 + i) * 0.08);
    }
    const body = () => {
      const r = 22;
      ctx.beginPath();
      ctx.moveTo(r, 0);
      ctx.lineTo(SX - 18, 0);
      ctx.arc(SX, 0, 18, Math.PI, 0, true);
      ctx.lineTo(TW - r, 0);
      ctx.arcTo(TW, 0, TW, r, r);
      ctx.lineTo(TW, TH - r);
      ctx.arcTo(TW, TH, TW - r, TH, r);
      ctx.lineTo(SX + 18, TH);
      ctx.arc(SX, TH, 18, 0, Math.PI, true);
      ctx.lineTo(r, TH);
      ctx.arcTo(0, TH, 0, TH - r, r);
      ctx.lineTo(0, r);
      ctx.arcTo(0, 0, r, 0, r);
      ctx.closePath();
    };
    $part(ctx, "plate", TW / 2, TH / 2, TW, TH, () => {
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.45)";
      ctx.shadowBlur = 28;
      ctx.shadowOffsetY = 12;
      body();
      ctx.fillStyle = "#fffaf0";
      $stroke(ctx, "fill");
      ctx.restore();
    });
    ctx.save();
    body();
    ctx.clip();
    $part(ctx, "ribbon", 78, TH / 2, 156, TH, () => {
      const lg = ctx.createLinearGradient(0, 0, 0, TH);
      lg.addColorStop(0, "#3f9af0");
      lg.addColorStop(1, "#1f5fd0");
      ctx.fillStyle = lg;
      $stroke(ctx, "fillRect", 0, 0, 156, TH);
    });
    $part(ctx, "item", 78, TH / 2, 130, 130, () => {
      if (ANCHOR) {
        const ah = 130, aw = ANCHOR.width * ah / ANCHOR.height;
        $stroke(ctx, "drawImage", ANCHOR, 78 - aw / 2, TH / 2 - ah / 2, aw, ah);
      }
    });
    $part(ctx, "ticker", (156 + SX) / 2, 25, SX - 156, 50, () => {
      ctx.fillStyle = "#1a3a8a";
      $stroke(ctx, "fillRect", 156, 0, SX - 156, 50);
      ctx.save();
      ctx.font = "900 26px 'Noto Sans TC'";
      ctx.letterSpacing = "4px";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#ffffff";
      $stroke(ctx, "fillText", "BOARDING PASS" + LX("pass"), 180, 26);
      ctx.restore();
    });
    $part(ctx, "plate", (TW + SX) / 2, TH / 2, TW - SX, TH, () => {
      ctx.fillStyle = "#ffe9ee";
      $stroke(ctx, "fillRect", SX, 0, TW - SX, TH);
      ctx.setLineDash([10, 9]);
      ctx.strokeStyle = "#1a3a8a";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(SX, 22);
      ctx.lineTo(SX, TH - 22);
      $stroke(ctx, "stroke");
      ctx.setLineDash([]);
    });
    const cxs = (SX + TW) / 2;
    $part(ctx, "accent", cxs, 34, 115, 36, () => {
      ctx.font = "30px 'Dela Gothic One'";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#e8243c";
      $stroke(ctx, "fillText", alertLabel("medalText", "RAID"), cxs, 34);
    });
    fitText(ctx, String(CFG.n), cxs, 128, 196, "112px 'Dela Gothic One'", "#e8243c", null, 0, "center", "amount");
    $part(ctx, "accent", cxs, 214, 180, 40, () => {
      ctx.font = "900 34px 'Noto Sans TC'";
      ctx.fillStyle = "#1a3a8a";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      $stroke(ctx, "fillText", LX("unit"), cxs, 214);
    });
    ctx.restore();
    $part(ctx, "rim", TW / 2, TH / 2, TW, TH, () => {
      ctx.save();
      body();
      ctx.lineWidth = 5;
      ctx.strokeStyle = "#1a3a8a";
      $stroke(ctx, "stroke");
      ctx.restore();
    });
    const tk = lin(t, 0.5, 0.7);
    if (tk > 0) {
      ctx.save();
      ctx.translate(182, 122);
      const s = slamK(tk, 1.7);
      ctx.scale(s, s);
      $part(ctx, "heading", 175, 0, 350, 90, () => smallTitle(ctx, t, CFG.title, 0, 0, 74, pal, "left", 350));
      ctx.restore();
    }
    const nk = eo(lin(t, 0.75, 0.95));
    if (nk > 0) {
      ctx.save();
      ctx.globalAlpha *= nk;
      fitText(ctx, raidLine(), 184 + (1 - nk) * 24, 204, 352, "900 38px 'Noto Sans TC'", "#1a3a8a", null, 0, "left", "byline", true);
      ctx.restore();
    }
    const sk = lin(t, ST, ST + 0.1);
    $part(ctx, "badge", SX - 80, 152, 152, 152, () => {
      if (sk > 0) {
        const s = 2.6 - 1.6 * eo(sk);
        ctx.save();
        ctx.translate(SX - 80, 152);
        ctx.rotate(-0.28);
        ctx.scale(s * 0.86, s * 0.86);
        ctx.globalAlpha *= Math.min(1, sk * 2) * 0.88;
        ctx.strokeStyle = "#d0142c";
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.arc(0, 0, 84, 0, 7);
        $stroke(ctx, "stroke");
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, 68, 0, 7);
        $stroke(ctx, "stroke");
        ctx.fillStyle = "#d0142c";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = "46px 'Dela Gothic One'";
        $stroke(ctx, "fillText", alertLabel("medalText", "RAID"), 0, 2);
        ctx.font = "900 15px 'Noto Sans TC'";
        $stroke(ctx, "fillText", "WELCOME", 0, -42);
        $stroke(ctx, "fillText", "★ ★ ★", 0, 44);
        ctx.restore();
      }
    });
    ctx.restore();
    $part(ctx, "star", X0 + SX - 80, Y0 + 152, 400, 400, () => {
      if (t >= ST) {
        ctx.save();
        ctx.globalAlpha = 1 - out;
        sparkBurst(ctx, X0 + SX - 80, Y0 + 152, t - ST, 14, 1.2, "#ffd0d8");
        ctx.restore();
      }
    });
  }
  function sparkBurst(ctx, x, y, l, n = 10, spread = 1, col = "#fff") {
    if (l < 0 || l > 0.6) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < n; i++) {
      const a = R(i, 3) * Math.PI * 2, d = (60 + l * 420) * spread;
      star4(ctx, x + Math.cos(a) * d, y + Math.sin(a) * d * 0.7, 16 * (1 - l / 0.6), col, 1 - l / 0.6);
    }
    ctx.restore();
  }
  function smallTitle(ctx, t, text, x, y, size, pal, align = "left", maxW = 0, piece = "") {
    if (maxW) {
      ctx.save();
      ctx.font = /[揪閱號]/.test(text) ? `900 ${size}px 'Noto Sans TC'` : `${size}px 'Dela Gothic One', 'Noto Sans TC'`;
      const _w = ctx.measureText(text).width;
      ctx.restore();
      if (_w > maxW) size *= maxW / _w;
    }
    const k = size / 84;
    ctx.save();
    ctx.font = /[揪閱號]/.test(text) ? `900 ${size}px 'Noto Sans TC'` : `${size}px 'Dela Gothic One', 'Noto Sans TC'`;
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    const paint = () => {
      ctx.strokeStyle = "#0c0820";
      ctx.lineWidth = 22 * k;
      $stroke(ctx, "strokeText", text, x, y);
      ctx.strokeStyle = pal.edge[1];
      ctx.lineWidth = 12 * k;
      $stroke(ctx, "strokeText", text, x, y);
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 4 * k;
      $stroke(ctx, "strokeText", text, x, y);
      ctx.fillStyle = palFill(ctx, y - size / 2, y + size / 2, t, pal);
      $stroke(ctx, "fillText", text, x, y);
    };
    if (piece && window.alertPiecePainter) {
      const width = ctx.measureText(text).width;
      const cx = align === "left" ? x + width / 2 : align === "right" ? x - width / 2 : x;
      $part(ctx, piece, cx, y, width + 22 * k, size + 22 * k, paint);
    } else paint();
    ctx.restore();
  }
  function vRaid1(ctx, t) {
    if (!SHIP) return;
    const D = CFG.dur, X0 = 70, Y0 = 740, CW = 1e3, CH = 292, k = eback(lin(t, 0, 0.45), 1.3), out = ei(lin(t, D - 0.5, D - 0.05)), STOP = 1.5, pal = PAL.sky;
    ctx.save();
    ctx.globalAlpha = 1 - out;
    ctx.translate(0, (1 - k) * 460 + out * 460);
    const hit = decay(t, [[STOP, 1], [1.62, 0.7]], 12);
    ctx.translate((R(Math.floor(t * 60), 1) - 0.5) * hit * 8, (R(Math.floor(t * 60), 2) - 0.5) * hit * 8);
    const frame = () => {
      ctx.beginPath();
      ctx.roundRect(X0, Y0, CW, CH, 30);
    };
    $part(ctx, "plate", X0 + CW / 2, Y0 + CH / 2, CW, CH, () => {
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.45)";
      ctx.shadowBlur = 30;
      ctx.shadowOffsetY = 12;
      frame();
      ctx.fillStyle = "#ffffff";
      $stroke(ctx, "fill");
      ctx.restore();
    });
    const inner = () => {
      ctx.beginPath();
      ctx.roundRect(X0 + 12, Y0 + 12, CW - 24, CH - 24, 20);
    };
    ctx.save();
    inner();
    ctx.clip();
    $part(ctx, "backdrop", X0 + CW / 2, Y0 + CH / 2, CW, CH, () => {
      const sky = ctx.createLinearGradient(0, Y0, 0, Y0 + CH);
      sky.addColorStop(0, "#5fb6ff");
      sky.addColorStop(0.7, "#c8f0ff");
      sky.addColorStop(1, "#f2fbff");
      ctx.fillStyle = sky;
      $stroke(ctx, "fillRect", X0, Y0, CW, CH);
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      godRays(ctx, X0 + CW - 120, Y0 + 40, 14, "rgba(255,255,255,0.22)", t * 0.25, 1300, 0.4, 8);
      ctx.restore();
      cloudV2(ctx, X0 + 700 - t * 16, Y0 + 70, 0.5, 0.95);
      cloudV2(ctx, X0 + 960 - t * 10, Y0 + 130, 0.36, 0.9);
    });
    seaBack(ctx, t, Y0 + CH - 62, { x0: X0, x1: X0 + CW, bottom: Y0 + CH, amp: 7, wl: 150, lw: 5, band: 30 });
    ctx.restore();
    const sx = mixv(X0 - 300, X0 + 232, eo5(lin(t, 0.3, STOP))), sh = 372, sy = Y0 + CH - 52;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(X0 + 12, Y0 + 12, CW - 24, CH - 24, 20);
    ctx.rect(X0 + 12, Y0 - 400, CW - 24, 430);
    ctx.clip();
    shipV2(ctx, sx, sy, sh, t, { crew: 2, wake: t < STOP + 0.2, rot: t < STOP ? -0.03 : 0 });
    ctx.restore();
    ctx.save();
    inner();
    ctx.clip();
    seaFront(ctx, t, Y0 + CH - 52, { x0: X0, x1: X0 + CW, bottom: Y0 + CH, amp: 9, wl: 130, lw: 5, band: 26 });
    splashV2(ctx, X0 + 400, Y0 + CH - 50, t - STOP, 0.7);
    ctx.restore();
    $part(ctx, "rim", X0 + CW / 2, Y0 + CH / 2, CW, CH, () => {
      ctx.save();
      frame();
      ctx.lineWidth = 12;
      ctx.strokeStyle = "#ffffff";
      $stroke(ctx, "stroke");
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#1a4a9a";
      ctx.beginPath();
      ctx.roundRect(X0 - 5, Y0 - 5, CW + 10, CH + 10, 34);
      $stroke(ctx, "stroke");
      ctx.restore();
    });
    const tk = lin(t, STOP + 0.08, STOP + 0.26);
    if (tk > 0) {
      const s = slamK(tk, 1.9);
      ctx.save();
      ctx.translate(X0 + 716, Y0 + 104);
      ctx.rotate(-0.04);
      ctx.scale(s, s);
      $part(ctx, "heading", 0, 0, 500, 120, () => smallTitle(ctx, t, CFG.title, 0, 0, 104, pal, "center", 500));
      ctx.restore();
    }
    const nk = eo(lin(t, STOP + 0.36, STOP + 0.58));
    if (nk > 0) {
      ctx.save();
      ctx.globalAlpha *= nk;
      ctx.translate((1 - nk) * 30, 0);
      $part(ctx, "plate", X0 + 716, Y0 + 214, 520, 76, () => {
        ctx.fillStyle = "#1a3a8a";
        ctx.beginPath();
        ctx.roundRect(X0 + 456, Y0 + 176, 520, 76, 38);
        $stroke(ctx, "fill");
      });
      fitText(ctx, raidLine(), X0 + 716, Y0 + 216, 470, "900 42px 'Noto Sans TC'", "#ffffff", null, 0, "center", "byline", true);
      ctx.restore();
    }
    const rk = lin(t, STOP + 0.5, STOP + 0.7);
    if (rk > 0) {
      const s = popK(rk, 2.4);
      ctx.save();
      ctx.translate(X0 + CW - 76, Y0 + 8);
      ctx.rotate(0.12);
      ctx.scale(s, s);
      $part(ctx, "badge", 0, 0, 160, 64, () => {
        ctx.fillStyle = "#e8243c";
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.roundRect(-78, -30, 156, 60, 12);
        $stroke(ctx, "fill");
        $stroke(ctx, "stroke");
        ctx.font = "34px 'Dela Gothic One'";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#fff";
        $stroke(ctx, "fillText", alertLabel("medalText", "RAID"), 0, 3);
      });
      ctx.restore();
    }
    gullV2(ctx, X0 + 560 + Math.sin(t * 0.9) * 60, Y0 - 60 + Math.cos(t * 1.4) * 14, 0.9, t);
    gullV2(ctx, X0 + 880 - t * 22, Y0 - 108 + Math.sin(t * 1.1) * 12, 0.7, t + 0.4);
    $part(ctx, "star", X0 + 716, Y0 + 104, 640, 420, () => {
      sparkBurst(ctx, X0 + 716, Y0 + 104, t - STOP - 0.1, 12, 1.1, "#fff6c0");
    });
    ctx.restore();
  }
  function v2Zen(ctx, t) {
    $sequence(ctx, t, { T: ZK_T.all + 1, exitKind: "smear", pre: v2ZenPre, fin: v2ZenFin });
  }
  function v2ZenFin(ctx, m, t) {
    premiumFinV2(ctx, m, t, { style: "count", seal: [330, 840], mascot: {}, back: (c, mm, tt) => {
      c.save();
      c.globalAlpha = 0.4 * (1 - 0.5 * lin(mm, 0, 0.6));
      camV2(c, 960, 520, 1.25);
      reelsV2(c, tt, 960, 480);
      c.restore();
      $part(c, "backdrop", CX, CY, W, H, () => {
        c.fillStyle = "rgba(30,0,60,0.12)";
        $stroke(c, "fillRect", -80, -80, W + 160, H + 160);
      });
      v2CoinFountain(c, mm, 0, 3.4, 220);
    } });
  }
  function reelsV2(ctx, t, fx, fy, o = {}) {
    const T = ZK_T, rw = 330, rh = 660, gap = 36, sym = 220;
    $part(ctx, "item", fx, fy, 1200, 810, () => {
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.6)";
      ctx.shadowBlur = 50;
      ctx.fillStyle = "#1a0828";
      ctx.beginPath();
      ctx.roundRect(fx - 610, fy - 395, 1220, 790, 44);
      $stroke(ctx, "fill");
      ctx.restore();
      ctx.lineWidth = 16;
      const fg = ctx.createLinearGradient(0, fy - 395, 0, fy + 395);
      fg.addColorStop(0, "#ffe08a");
      fg.addColorStop(1, "#c87a00");
      ctx.strokeStyle = fg;
      ctx.beginPath();
      ctx.roundRect(fx - 610, fy - 395, 1220, 790, 44);
      $stroke(ctx, "stroke");
      $part(ctx, "lights", fx, fy, 1200, 800, () => {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        for (let i = 0; i < 44; i++) {
          const u = i / 44, per = 2 * (1220 + 790), d = u * per;
          let x, y;
          if (d < 1220) {
            x = fx - 610 + d;
            y = fy - 395;
          } else if (d < 2010) {
            x = fx + 610;
            y = fy - 395 + d - 1220;
          } else if (d < 3230) {
            x = fx + 610 - (d - 2010);
            y = fy + 395;
          } else {
            x = fx - 610;
            y = fy + 395 - (d - 3230);
          }
          const on = ((i - Math.floor(t * 24)) % 4 + 4) % 4 < 2 ? 1 : 0.25, gr = ctx.createRadialGradient(x, y, 0, x, y, 22);
          gr.addColorStop(0, `hsla(${(i * 12 + t * 400) % 360},100%,85%,${on})`);
          gr.addColorStop(1, "rgba(255,255,255,0)");
          ctx.fillStyle = gr;
          $stroke(ctx, "fillRect", x - 22, y - 22, 44, 44);
        }
        ctx.restore();
      });
      for (let r = 0; r < 3; r++) {
        const x = fx + (r - 1) * (rw + gap), stopT = T.stop[r];
        let pos;
        if (t < T.spin) pos = 0;
        else if (t < stopT) {
          const u = t - T.spin;
          pos = u * 9 + u * u * 4;
        } else {
          const ps = Math.ceil((stopT - T.spin) * 9 + Math.pow(stopT - T.spin, 2) * 4);
          pos = ps - (1 - eback(lin(t, stopT, stopT + 0.28), 2.4)) * 0.35;
        }
        const spinning = t > T.spin && t < stopT, fr = (pos % 1 + 1) % 1;
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(x - rw / 2, fy - rh / 2, rw, rh, 20);
        ctx.clip();
        ctx.fillStyle = "#fff6fb";
        $stroke(ctx, "fillRect", x - rw / 2, fy - rh / 2, rw, rh);
        for (let k = -3; k <= 2; k++) {
          const y = fy + (k + fr) * sym * 1.25;
          ctx.save();
          ctx.globalAlpha = spinning ? 0.75 : 1;
          ctx.translate(x, y);
          if (spinning) ctx.scale(1, 1.3);
          $part(ctx, "figure", 0, 0, sym, sym, () => $stroke(ctx, "drawImage", zkFace(), -sym / 2, -sym / 2, sym, sym));
          ctx.restore();
        }
        const sh = ctx.createLinearGradient(0, fy - rh / 2, 0, fy + rh / 2);
        sh.addColorStop(0, "rgba(0,0,0,0.5)");
        sh.addColorStop(0.25, "rgba(0,0,0,0)");
        sh.addColorStop(0.75, "rgba(0,0,0,0)");
        sh.addColorStop(1, "rgba(0,0,0,0.5)");
        ctx.fillStyle = sh;
        $stroke(ctx, "fillRect", x - rw / 2, fy - rh / 2, rw, rh);
        ctx.restore();
        if (t >= stopT && t < stopT + 0.3) {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.fillStyle = `rgba(255,255,220,${0.6 * (1 - (t - stopT) / 0.3)})`;
          $stroke(ctx, "fillRect", x - rw / 2, fy - rh / 2, rw, rh);
          ctx.restore();
        }
      }
      if (t >= T.stop[2]) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.strokeStyle = `hsla(${t * 400 % 360},100%,70%,0.9)`;
        ctx.lineWidth = 10;
        ctx.shadowColor = "#fff";
        ctx.shadowBlur = 30;
        ctx.beginPath();
        ctx.moveTo(fx - 560, fy);
        ctx.lineTo(fx + 560, fy);
        $stroke(ctx, "stroke");
        ctx.restore();
      }
    });
  }
  function zkFace() {
    const key = (GIRL ? GIRL.width : 0) + "|" + FACE.x + "|" + FACE.y;
    if (_zkFace && _zkFace.key === key) return _zkFace.c;
    const c = mk(260, 260), x = c.getContext("2d");
    x.translate(130, 130);
    bustSafe(x, 0, 0, 115, 0);
    _zkFace = { key, c };
    return c;
  }
  function bustSafe(ctx, x, y, r, t) {
    const keep = CFG.pal;
    if (!PAL[keep] || !PAL[keep].fill) CFG.pal = "gold";
    try {
      drawBust(ctx, x, y, r, t);
    } finally {
      CFG.pal = keep;
    }
  }
  function drawBust(ctx, cx, cy, r, t) {
    const pal = PAL[CFG.pal];
    const bg = ctx.createRadialGradient(cx, cy - r * 0.3, 0, cx, cy, r);
    bg.addColorStop(0, pal.bg[1]);
    bg.addColorStop(1, pal.bg[3]);
    const style = window.alertCardStyle;
    const crop = style?.crop || "circle", border = style?.border ?? 10;
    const outline = (radius) => {
      ctx.beginPath();
      if (crop === "circle") ctx.arc(cx, cy, radius, 0, 7);
      else ctx.roundRect(cx - radius, cy - radius, radius * 2, radius * 2, crop === "round" ? radius * 0.36 : 0);
    };
    ctx.save();
    if (crop !== "free") {
      outline(r);
      ctx.fillStyle = bg;
      $stroke(ctx, "fill");
      ctx.clip();
      speedLines(ctx, cx, cy, 30, r * 0.5, "rgba(255,255,255,0.35)", Math.floor(t * 20), t * 0.5);
    }
    if (window.alertPortrait) {
      const portrait = window.alertPortrait;
      const k = Math.min(2 * r / portrait.width, 2 * r / portrait.height);
      $stroke(ctx, "drawImage", portrait, cx - portrait.width * k / 2, cy - portrait.height * k / 2, portrait.width * k, portrait.height * k);
    } else if (GIRL) {
      const fx = FACE.x * GIRL.width, fy = FACE.y * GIRL.height, sz = FACE.s * GIRL.height * 1.9;
      $stroke(ctx, "drawImage", GIRL, fx - sz / 2, fy - sz * 0.42, sz, sz, cx - r, cy - r, r * 2, r * 2);
    }
    ctx.restore();
    if (crop === "free" || !border) return;
    ctx.save();
    ctx.lineWidth = border;
    ctx.strokeStyle = style?.custom ? style.edge : "#fff";
    outline(r);
    $stroke(ctx, "stroke");
    ctx.lineWidth = border / 2;
    ctx.strokeStyle = style?.custom ? style.highlight : pal.edge[1];
    outline(r + border * 0.7);
    $stroke(ctx, "stroke");
    ctx.restore();
  }
  function premiumFinV2(ctx, m, t, o = {}) {
    const st = !!o.style && o.style !== "hero";
    const base = {
      lay: "C",
      tGirl: 0.1,
      tTitle: 0.62,
      bgC: [960, 420],
      confettiN: 210,
      mascot: false,
      girl: { x: 960, h: 1650, from: "below" },
      title: { x: 960, y: 640, maxW: 1500, s: 1.05, depth: 20 },
      plate: { x: 960, y: 844, sc: 0.78 },
      medal: { x: 320, y: 275, sc: 1.05 }
    };
    const merged = st ? Object.assign({ tGirl: 0.1, tTitle: 0.62, bgC: [960, 420], confettiN: 210, mascot: false }, o) : Object.assign({}, base, o, { girl: Object.assign({}, base.girl, o.girl), title: Object.assign({}, base.title, o.title), plate: Object.assign({}, base.plate, o.plate), medal: Object.assign({}, base.medal, o.medal) });
    const seal = o.seal || [1590, 268];
    finaleV2(ctx, m, t, Object.assign(merged, {
      back: (c, mm, tt, pk) => {
        if (o.back) o.back(c, mm, tt, pk);
        $part(c, "lights", CX, CY, W, H, () => {
          c.save();
          c.globalCompositeOperation = "lighter";
          godRays(c, 960, 380, 18, "rgba(255,255,255,0.2)", tt * 0.4, 2100, 0.4, 16);
          c.restore();
        });
        $part(c, "star", CX, CY, W, H, () => {
          fireworksAt(c, mm, [[0.4, 300, 250, 30], [0.7, 1620, 230, 200], [1.1, 620, 150, 300], [1.5, 1300, 160, 120], [1.9, 240, 520, 60], [2.3, 1680, 520, 260], [2.8, 960, 120, 180], [3.2, 420, 300, 330]]);
        });
        $part(c, "ribbon", CX, CY, W, H, () => {
          if (!st && o.wings !== false) {
            c.save();
            c.translate(960, o.girl && o.girl.wy || 450);
            c.scale(1.75, 1.75);
            wings(c, tt, 0, 0, eo(lin(mm, 0.15, 0.65)), 1);
            c.restore();
          }
        });
      },
      front: (c, mm, tt, pk) => {
        if (!st && o.twins !== false) {
          mascotV2(c, tt, lin(mm, 1.25, 1.55), 205, 810, 290);
          mascotV2(c, tt, lin(mm, 1.35, 1.65), 1715, 810, 290, true);
        }
        if (mm > 1.45) $part(c, "badge", seal[0], seal[1], 400, 150, () => {
          premiumSeal(c, tt, seal[0], seal[1], lin(mm, 1.45, 1.63), pk);
        });
        if (o.front) o.front(c, mm, tt, pk);
      }
    }));
  }
  function premiumSeal(ctx, t, x, y, k, pk) {
    if (k <= 0) return;
    const s = (k < 1 ? 3 - 2 * eback(k, 1.6) : 1) * (1 + pk * 0.08);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(0.12 + Math.sin(t * 4) * 0.04);
    ctx.scale(s, s);
    const gg = ctx.createLinearGradient(0, -70, 0, 70);
    gg.addColorStop(0, "#fff6c0");
    gg.addColorStop(0.5, "#ffb21a");
    gg.addColorStop(1, "#a86400");
    ctx.shadowColor = "rgba(255,220,100,1)";
    ctx.shadowBlur = 40;
    ctx.fillStyle = gg;
    ctx.beginPath();
    ctx.roundRect(-230, -66, 460, 132, 30);
    $stroke(ctx, "fill");
    ctx.shadowBlur = 0;
    ctx.lineWidth = 8;
    ctx.strokeStyle = "#fff";
    $stroke(ctx, "stroke");
    ctx.fillStyle = "#1a0838";
    ctx.beginPath();
    ctx.roundRect(-206, -44, 412, 88, 20);
    $stroke(ctx, "fill");
    ctx.font = "64px 'Dela Gothic One'";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = rainbowFill(ctx, -30, 30, t);
    $stroke(ctx, "fillText", "PREMIUM", 0, 4);
    ctx.restore();
  }
  function wings(ctx, t, x, y, open, glow) {
    if (open <= 0) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const side of [-1, 1]) for (let layer = 0; layer < 2; layer++) for (let i = 0; i < 10; i++) {
      const th = 0.25 + i * 0.17 + Math.sin(t * 2.6) * 0.07 * (1 - i / 12), L = (620 - i * 30) * open * (layer ? 0.75 : 1);
      const dx = side * Math.sin(th), dy = -Math.cos(th);
      const cx = x + side * 70 + dx * L / 2, cy = y + dy * L / 2;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(Math.atan2(dy, dx));
      const gr = ctx.createLinearGradient(-L / 2, 0, L / 2, 0);
      gr.addColorStop(0, `rgba(255,250,230,${0.55 + glow * 0.3})`);
      gr.addColorStop(1, `hsla(${(i * 30 + t * 80) % 360},100%,75%,0.05)`);
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.ellipse(0, 0, L / 2, layer ? 26 : 44, 0, 0, 7);
      $stroke(ctx, "fill");
      ctx.restore();
    }
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = Math.min(1, open);
    for (const side of [-1, 1]) for (let i = 0; i < 10; i++) {
      const th = 0.25 + i * 0.17 + Math.sin(t * 2.6) * 0.07 * (1 - i / 12), L = (620 - i * 30) * open;
      const dx = side * Math.sin(th), dy = -Math.cos(th);
      ctx.save();
      ctx.translate(x + side * 70 + dx * L / 2, y + dy * L / 2);
      ctx.rotate(Math.atan2(dy, dx));
      const g2 = ctx.createLinearGradient(-L / 2, 0, L / 2, 0);
      g2.addColorStop(0, "rgba(255,255,255,0.95)");
      g2.addColorStop(0.7, "rgba(255,246,210,0.8)");
      g2.addColorStop(1, "rgba(255,220,140,0.2)");
      ctx.fillStyle = g2;
      ctx.strokeStyle = "rgba(200,150,40,0.9)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(0, 0, L / 2, 30, 0, 0, 7);
      $stroke(ctx, "fill");
      $stroke(ctx, "stroke");
      ctx.restore();
    }
    ctx.restore();
  }
  function v2ZenPre(ctx, t) {
    const T = ZK_T, app = eo(lin(t, 0, 0.3)), all = t >= T.all, l = t - T.all;
    const pk = decay(t, [[T.spin, 0.5], [T.stop[0], 0.5], [T.stop[1], 0.65], [T.stop[2], 0.8], [T.all, 1]], 10), zk = sstep(lin(t, T.spin + 0.6, T.stop[2])) * (all ? 1 - eo(lin(l, 0, 0.3)) : 1);
    ctx.save();
    camV2(ctx, 960, 520, 1.014 + 0.14 * zk + pk * 0.045);
    shakeAt(ctx, t, pk * 22 + (t > T.spin && !all ? 3 + 5 * zk : 0));
    $part(ctx, "backdrop", CX, CY, W, H, () => {
      ctx.save();
      ctx.globalAlpha = app;
      if (!all) {
        const gg = ctx.createRadialGradient(960, 520, 0, 960, 520, 1300);
        gg.addColorStop(0, "#6a0a44");
        gg.addColorStop(1, "#0a0210");
        ctx.fillStyle = gg;
        $stroke(ctx, "fillRect", -80, -80, W + 160, H + 160);
        if (t > T.spin) {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          for (let h = 0; h < 6; h++) godRays(ctx, 960, 520, 6, `hsla(${(h * 60 + t * 240) % 360},100%,60%,0.11)`, t * 1.5 + h * 0.5, 1900, 0.35, 14);
          ctx.restore();
        }
      } else rainbowBG2(ctx, t * 2.2, 960, 520);
      ctx.restore();
    });
    ctx.save();
    ctx.translate(0, (1 - eback(lin(t, 0, 0.45), 1.3)) * 1200);
    reelsV2(ctx, t, 960, 520);
    ctx.restore();
    if (all) {
      ringBurst(ctx, 960, 520, l, { r1: 1600, dur: 0.5 });
      v2CoinFountain(ctx, t, T.all, T.all + 1.4, 110);
    }
    ctx.restore();
    if (t > T.spin && !all) wordV2(ctx, t < T.stop[0] ? "プレミアム…!?" : "全部そろう…!?", 960, 985, 1, { s: 0.62, pop: false, fill: Math.floor(t * 10) % 2 ? "#ff3a8c" : "#ffe14a", rot: -0.02, stroke: "#2a0030", beat: Math.sin(t * 26) * 0.03 });
    if (all) {
      const gg = ctx.createLinearGradient(0, -80, 0, 80);
      gg.addColorStop(0, "#fff6c0");
      gg.addColorStop(0.5, "#ffc21a");
      gg.addColorStop(1, "#e07800");
      wordV2(ctx, "全回転!!", 960, 520, lin(l, 0, 0.16), { s: 2.3, big: 3.2, fill: gg, rot: -0.07, stroke: "#3a1400", depth: 16, beat: Math.sin(t * 20) * 0.02 });
      v2Flash(ctx, (1 - lin(l, 0, 0.2)) * 0.85, "#fff");
    }
  }
  function v2Giant(ctx, t) {
    $sequence(ctx, t, { T: GI_T.grow1, cutA: 0.7, exitKind: "slice", pre: v2GiantPre, fin: v2GiantFin });
  }
  function v2GiantFin(ctx, m, t) {
    const [gh, gy] = giantGeo(1);
    premiumFinV2(ctx, m, t, {
      tGirl: -1,
      tTitle: 0.45,
      twins: false,
      cam: [960, 420],
      girl: { x: 960, y: gy, h: gh, from: "none", wy: 520 },
      title: { y: 676, s: 0.95 },
      plate: { y: 0, sc: 0 },
      medal: { x: 300, y: 275 },
      bgC: [960, 400],
      bg: (c, mm) => {
        const gg = c.createLinearGradient(0, 0, 0, H);
        gg.addColorStop(0, "#4a1a8a");
        gg.addColorStop(1, "#ff7ab8");
        c.fillStyle = gg;
        $stroke(c, "fillRect", -80, -80, W + 160, H + 160);
        c.save();
        c.globalAlpha = lin(mm, 0, 0.5);
        rainbowBG2(c, t * 2.2, 960, 400);
        c.fillStyle = "rgba(20,0,50,0.22)";
        $stroke(c, "fillRect", -80, -80, W + 160, H + 160);
        c.restore();
        cityFar(c, t, 1);
        $part(c, "lights", CX, CY, W, H, () => searchlights(c, t, 0.4, 0.4));
      },
      mid: (c, mm, tt) => {
        cityNear(c, tt, 1);
        $part(c, "effect", CX, 900, W, 600, () => {
          const gr = c.createLinearGradient(0, 600, 0, 1080);
          gr.addColorStop(0, "rgba(10,0,40,0)");
          gr.addColorStop(1, "rgba(10,0,40,0.5)");
          c.fillStyle = gr;
          $stroke(c, "fillRect", -80, 600, W + 160, 600);
        });
      },
      front: (c, mm, tt) => plateV2(c, tt, eo(lin(mm, 0.75, 0.95)), 960, 848, 0.68)
    });
  }
  function cityNear(ctx, t, lit) {
    const o = {
      seed: 7,
      n: 16,
      lit,
      line: "#0a0620",
      cols: ["#1e1846", "#241c50", "#1a1440", "#2a2058"],
      win: ["#ffe28a", "#ffb0e0", "#1a1240"],
      prof: (xc, i) => {
        const d = Math.min(1, Math.abs(xc - 960) / 760);
        return 120 + 40 * R(i, 9) + (300 + 240 * R(i, 10)) * Math.pow(d, 1.5);
      }
    };
    $part(ctx, "item", CX, 745, W, 670, () => {
      skylineV2(ctx, t, o);
    });
    if (lit <= 0.5) return;
    const bw = (W + 200) / o.n;
    let tex = null;
    for (const i of [1, 3, 12, 14]) {
      const w = bw * (0.82 + R(i, o.seed + 1) * 0.3), x = -100 + i * bw + R(i, o.seed + 2) * 20, h = o.prof(x + w / 2, i), y = 1080 - h;
      if (h <= 260) continue;
      if (!tex) tex = boardTexture(t);
      $part(ctx, "amount", x + w / 2, y + 78, w - 16, 96, () => {
        ctx.fillStyle = "#05030c";
        $stroke(ctx, "fillRect", x + 8, y + 30, w - 16, 96);
        ctx.save();
        ctx.beginPath();
        ctx.rect(x + 12, y + 34, w - 24, 88);
        ctx.clip();
        $stroke(ctx, "drawImage", tex.c, x + w / 2 - tex.BW / 2 - tex.M, y + 34 - tex.M);
        ctx.restore();
      });
    }
  }
  function boardTexture(t) {
    const BW = 200, BH = 88, M = 40;
    if (!_boardTex) _boardTex = mk(BW + M * 2, BH + M * 2);
    if (_boardTexT !== t) {
      const x = _boardTex.getContext("2d");
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.clearRect(0, 0, _boardTex.width, _boardTex.height);
      x.translate(M, M);
      rainbowBG2(x, t * 2.2, BW / 2, 44);
      smallTitle(x, t, "×" + CFG.n, BW / 2, 46, 46, PAL.gold, "center");
      _boardTexT = t;
    }
    return { c: _boardTex, BW, M };
  }
  function skylineV2(ctx, t, o) {
    const n = o.n, bw = (W + 200) / n;
    for (let i = 0; i < n; i++) {
      const w = bw * (0.82 + R(i, o.seed + 1) * 0.3), x = -100 + i * bw + R(i, o.seed + 2) * 20, h = o.prof(x + w / 2, i), y = 1080 - h;
      ctx.fillStyle = o.cols[i % o.cols.length];
      $stroke(ctx, "fillRect", x, y, w, h + 20);
      ctx.strokeStyle = o.line;
      ctx.lineWidth = 4;
      $stroke(ctx, "strokeRect", x, y, w, h + 20);
      if (o.win) for (let wy = y + 22; wy < 1066; wy += 40) for (let wx = x + 16; wx < x + w - 22; wx += 30) {
        const on = R(i * 97 + Math.round(wx), Math.round(wy) + o.seed) < 0.25 + 0.7 * o.lit;
        ctx.fillStyle = on ? R(Math.round(wx), Math.round(wy) + i) < 0.5 ? o.win[0] : o.win[1] : o.win[2];
        $stroke(ctx, "fillRect", wx, wy, 16, 22);
      }
      if (o.boards && o.boards.includes(i) && o.lit > 0.5 && h > 260) {
        ctx.fillStyle = "#05030c";
        $stroke(ctx, "fillRect", x + 8, y + 30, w - 16, 96);
        ctx.save();
        ctx.beginPath();
        ctx.rect(x + 12, y + 34, w - 24, 88);
        ctx.clip();
        rainbowBG2(ctx, t * 2.2, x + w / 2, y + 78);
        smallTitle(ctx, t, "×" + CFG.n, x + w / 2, y + 80, 46, PAL.gold, "center");
        ctx.restore();
      }
    }
    ctx.fillStyle = o.line;
    $stroke(ctx, "fillRect", -100, 1072, W + 200, 100);
  }
  function searchlights(ctx, t, a, swing = 1) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.filter = "blur(10px)";
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.translate(250 + i * 470, 1090);
      ctx.rotate(Math.sin(t * 1.3 + i * 1.7) * 0.5 * swing);
      const lg = ctx.createLinearGradient(0, 0, 0, -1400);
      lg.addColorStop(0, `rgba(255,240,200,${a})`);
      lg.addColorStop(1, "rgba(255,240,200,0)");
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.moveTo(-20, 0);
      ctx.lineTo(20, 0);
      ctx.lineTo(170, -1400);
      ctx.lineTo(-170, -1400);
      $stroke(ctx, "fill");
      ctx.restore();
    }
    ctx.restore();
  }
  function cityFar(ctx, t, lit) {
    skylineV2(ctx, t, { seed: 40, n: 19, lit: lit * 0.6, line: "#1a1446", cols: ["#2c2468", "#342a74", "#28205e"], win: ["#c9b46a", "#b98ac0", "#221a58"], prof: (xc, i) => 330 + R(i, 43) * 330 });
    ctx.fillStyle = "rgba(60,40,120,0.35)";
    $stroke(ctx, "fillRect", -100, 380, W + 200, 800);
  }
  function v2GiantPre(ctx, t) {
    const T = GI_T, app = eo(lin(t, 0, 0.3)), gk = sstep(lin(t, T.grow0, T.grow1)), growing = t > T.grow0;
    ctx.save();
    camV2(ctx, 960, 860, 1.03 + (1 - gk) * 0.3 * sstep(lin(t, 0.2, T.grow0)));
    shakeAt(ctx, t, growing ? 6 + 16 * gk : 0);
    ctx.save();
    ctx.globalAlpha = app;
    $part(ctx, "backdrop", CX, CY, W, H, () => {
      const gg = ctx.createLinearGradient(0, 0, 0, H);
      gg.addColorStop(0, "#0a0830");
      gg.addColorStop(1, "#3a1a5a");
      ctx.fillStyle = gg;
      $stroke(ctx, "fillRect", -80, -80, W + 160, H + 160);
    });
    $part(ctx, "star", CX, 280, W, 560, () => {
      for (let i = 0; i < 90; i++) {
        ctx.fillStyle = `rgba(255,255,240,${0.5 * R(i, 3)})`;
        $stroke(ctx, "fillRect", R(i, 1) * W, R(i, 2) * 560, 3, 3);
      }
    });
    $part(ctx, "backdrop", CX, 720, W, 720, () => cityFar(ctx, t, lin(t, T.grow0, T.grow1)));
    $part(ctx, "lights", CX, CY, W, H, () => searchlights(ctx, t, 0.35 + 0.2 * gk));
    if (GIRL) {
      const [gh, gy] = giantGeo(gk), ak = eback(lin(t, T.appear, T.appear + 0.3), 1.6);
      if (ak > 0) {
        $part(ctx, "effect", 960, gy, gh * 2, gh * 2, () => {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          const sp = ctx.createRadialGradient(960, gy, 0, 960, gy, gh * 0.9);
          sp.addColorStop(0, `rgba(255,245,200,${0.4 * (1 - gk)})`);
          sp.addColorStop(1, "rgba(255,245,200,0)");
          ctx.fillStyle = sp;
          $stroke(ctx, "fillRect", 960 - gh, gy - gh, gh * 2, gh * 2);
          ctx.restore();
        });
        const hh = gh * ak, yy = 1062 - (1062 - gy) * ak;
        $part(ctx, "figure", 960, yy, GIRL.width * hh / GIRL.height, hh, () => {
          if (gk > 0) neonOutline(ctx, GIRL_SIL, 960, yy, hh, t, 0);
          else outlineV2(ctx, GIRL_SIL, 960, yy, hh, 0, "#fff", 4, 12);
          drawImg(ctx, GIRL, 960, yy, hh, 0);
        });
      }
    }
    cityNear(ctx, t, lin(t, T.grow0, T.grow1));
    ctx.restore();
    ctx.restore();
    if (t > T.appear + 0.2 && !growing) wordV2(ctx, "…あれ?", 1290, 760, lin(t, T.appear + 0.2, T.appear + 0.36), { s: 0.55, fill: "#bff4ff", rot: 0.05, stroke: "#0a1450" });
    if (growing) wordV2(ctx, "ゴゴゴゴ…", 960, 170, lin(t, T.grow0, T.grow0 + 0.15), { s: 0.9 + 0.5 * gk, fill: Math.floor(t * 8) % 2 ? "#ff3a4a" : "#ffb21a", rot: -0.04 + Math.sin(t * 40) * 0.01, stroke: "#2a0010", beat: Math.sin(t * 30) * 0.03 });
  }
  function v2Cosmos(ctx, t) {
    $sequence(ctx, t, { T: CS_T.form, cutA: 0.75, exitKind: "iris", pre: v2CosmosPre, fin: v2CosmosFin });
  }
  function v2CosmosFin(ctx, m, t) {
    premiumFinV2(ctx, m, t, {
      style: "manga",
      seal: [330, 846],
      mascot: {},
      bg: (c, mm) => {
        c.fillStyle = "#05021a";
        $stroke(c, "fillRect", -80, -80, W + 160, H + 160);
        $part(c, "confetti", CX, CY, W, H, () => galaxyV2(c, t, 9, 1, 0.9, 540));
      }
    });
  }
  function galaxyV2(ctx, t, l, sw, a = 1, cy = 540) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const e = sstep(sw);
    for (let i = 0; i < 1300; i++) {
      const arm = i % 3, rr = Math.pow(R(i, 1), 0.7), a0 = R(i, 2) * Math.PI * 2, d0 = Math.min(1, l * 1.6) * 1300 * R(i, 3);
      const ga = arm * Math.PI * 2 / 3 + rr * 5.5 - t * 0.5 + (R(i, 4) - 0.5) * 0.6 * (1 - rr * 0.4), gd = 60 + rr * 720 + (R(i, 6) - 0.5) * 80;
      const x0 = 960 + Math.cos(a0) * d0, y0 = cy + Math.sin(a0) * d0 * 0.8, x1 = 960 + Math.cos(ga) * gd, y1 = cy + Math.sin(ga) * gd * 0.5;
      const s = 4 + 9 * R(i, 5) * (1 - rr * 0.5);
      ctx.fillStyle = `hsla(${(200 + arm * 70 + rr * 80 + t * 20) % 360},100%,${70 + 20 * (1 - rr)}%,${0.85 * a})`;
      $stroke(ctx, "fillRect", x0 + (x1 - x0) * e, y0 + (y1 - y0) * e, s, s);
    }
    if (sw > 0) {
      const gg = ctx.createRadialGradient(960, cy, 0, 960, cy, 380);
      gg.addColorStop(0, `rgba(255,250,230,${0.9 * sw * a})`);
      gg.addColorStop(1, "rgba(255,200,255,0)");
      ctx.fillStyle = gg;
      $stroke(ctx, "fillRect", 580, cy - 380, 760, 760);
    }
    ctx.restore();
  }
  function v2CosmosPre(ctx, t) {
    const T = CS_T, app = eo(lin(t, 0, 0.2)), banged = t >= T.bang, l = t - T.bang, pk = decay(t, [...T.beat.map((b, i) => [b, 0.25 + i * 0.15]), [T.bang, 1]], 7);
    ctx.save();
    camV2(ctx, 960, 540, 1.02 + pk * 0.07 + (banged ? 0.1 * (1 - eo(lin(l, 0, 1.2))) : 0.12 * lin(t, 0, T.bang)));
    shakeAt(ctx, t, pk * 26);
    $part(ctx, "backdrop", CX, CY, W, H, () => {
      ctx.fillStyle = `rgba(0,0,5,${app})`;
      $stroke(ctx, "fillRect", -80, -80, W + 160, H + 160);
    });
    if (!banged) {
      let p = 0.3;
      T.beat.forEach((b, i) => {
        const q = t - b;
        if (q > 0) p += Math.exp(-q * 6) * (0.9 + i * 0.5);
      });
      const r = 16 + 40 * p;
      $part(ctx, "star", CX, CY, 320, 320, () => {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const gg = ctx.createRadialGradient(960, 540, 0, 960, 540, r * 6);
        gg.addColorStop(0, "rgba(255,255,255,1)");
        gg.addColorStop(0.15, "rgba(255,240,200,0.8)");
        gg.addColorStop(1, "rgba(120,80,255,0)");
        ctx.fillStyle = gg;
        $stroke(ctx, "fillRect", 960 - r * 6, 540 - r * 6, r * 12, r * 12);
        star4(ctx, 960, 540, r * 3, "#fff", 0.9);
        ctx.restore();
      });
      T.beat.forEach((b) => ringBurst(ctx, 960, 540, t - b, { r0: 30, r1: 500, dur: 0.4, sq: 1, w: 8, col: "rgba(200,190,255,1)" }));
    } else {
      $part(ctx, "confetti", CX, CY, W, H, () => {
        galaxyV2(ctx, t, l, lin(t, T.galaxy, T.galaxy + 1.1));
      });
      for (let i = 0; i < 3; i++) ringBurst(ctx, 960, 540, l - i * 0.12, { r0: 60, r1: 1700, dur: 1, sq: 1, w: 34, col: `hsl(${(i * 80 + 200) % 360},100%,80%)` });
      $part(ctx, "item", CX, CY, W, H, () => {
        planetsV2(ctx, t, lin(t, T.galaxy + 0.6, T.galaxy + 1.2));
      });
    }
    ctx.restore();
    if (t > T.galaxy && t < T.form) {
      ctx.save();
      ctx.globalAlpha = lin(t, T.galaxy, T.galaxy + 0.3) * (1 - lin(t, T.form - 0.3, T.form));
      inkText(ctx, "新しい宇宙が、生まれる——", 960, 965, 70, "#e8f4ff", "#0a1450");
      ctx.restore();
    }
    if (banged) v2Flash(ctx, (1 - lin(l, 0, 0.35)) * 0.95, "#fff");
  }
  function planetsV2(ctx, t, k) {
    if (k <= 0) return;
    for (const [px, py, pr, hue, ring] of [[330, 250, 84, 20, 1], [1630, 290, 62, 200, 0], [1560, 830, 104, 300, 1], [280, 830, 54, 120, 0]]) {
      const r = pr * eback(k, 1.6);
      ctx.save();
      ctx.translate(px, py + Math.sin(t * 1.5 + px) * 10);
      const rg = (a0, a1) => {
        ctx.strokeStyle = `hsl(${hue + 40},90%,75%)`;
        ctx.lineWidth = r * 0.14;
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 1.8, r * 0.45, -0.3, a0, a1);
        $stroke(ctx, "stroke");
      };
      if (ring) rg(Math.PI, 0);
      ctx.fillStyle = `hsl(${hue},85%,62%)`;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, 7);
      $stroke(ctx, "fill");
      ctx.save();
      ctx.clip();
      ctx.fillStyle = `hsl(${hue},80%,44%)`;
      ctx.beginPath();
      ctx.arc(r * 0.35, r * 0.4, r * 0.95, 0, 7);
      $stroke(ctx, "fill");
      ctx.restore();
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.beginPath();
      ctx.ellipse(-r * 0.35, -r * 0.4, r * 0.26, r * 0.16, -0.6, 0, 7);
      $stroke(ctx, "fill");
      ctx.lineWidth = 5;
      ctx.strokeStyle = "#1a0838";
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, 7);
      $stroke(ctx, "stroke");
      if (ring) rg(0, Math.PI);
      ctx.restore();
    }
  }
  function v2Rewind(ctx, t) {
    if (!CLOCK_FACE) return;
    $sequence(ctx, t, { T: TR_T.burst, cutA: 0.95, exitKind: "crt", pre: v2RewindPre, fin: v2RewindFin });
  }
  function v2RewindFin(ctx, m, t) {
    premiumFinV2(ctx, m, t, { wings: false, back: (c, mm, tt, pk) => {
      const k = eo5(lin(mm, 0, 0.6));
      c.save();
      c.globalAlpha = 0.95;
      c.translate(960, mixv(560, 430, k));
      c.rotate(tt * 0.15);
      c.shadowColor = "rgba(255,230,140,0.9)";
      c.shadowBlur = 70;
      const size = mixv(2400, 1260, k) * (1 + pk * 0.02), cw = CLOCK_FACE.width * size / CLOCK_FACE.height;
      $part(c, "item", 0, 0, cw, size, () => $stroke(c, "drawImage", CLOCK_FACE, -cw / 2, -size / 2, cw, size));
      c.restore();
      v2CoinFountain(c, mm, 0, 3.4, 190);
    } });
  }
  function v2RewindPre(ctx, t) {
    const T = TR_T, app = eo(lin(t, 0, 0.25)), rw = lin(t, T.rew, T.slow);
    let spin = 0;
    if (t > T.rew) {
      spin = -(rw * rw * 22 * Math.PI);
      if (t > T.slow) spin = -(22 * Math.PI) - eo5(lin(t, T.slow, T.stop)) * 2 * Math.PI;
    }
    const pk = decay(t, [[T.freeze, 0.5], [T.stop, 1]], 9);
    ctx.save();
    camV2(ctx, 960, 560, 1.014 + 0.12 * sstep(rw) + pk * 0.04);
    shakeAt(ctx, t, pk * 18 + (t > T.rew && t < T.stop ? rw * 9 : 0));
    $part(ctx, "backdrop", CX, CY, W, H, () => {
      ctx.save();
      ctx.globalAlpha = app;
      if (t < T.rew) {
        ctx.fillStyle = "#16122a";
        $stroke(ctx, "fillRect", -80, -80, W + 160, H + 160);
        fakeNotice(ctx, Math.min(t, T.freeze));
        if (t > T.freeze) {
          ctx.fillStyle = `rgba(20,10,40,${0.6 * lin(t, T.freeze, T.rew)})`;
          $stroke(ctx, "fillRect", -80, -80, W + 160, H + 160);
        }
      } else {
        const gg = ctx.createRadialGradient(960, 560, 0, 960, 560, 1300);
        gg.addColorStop(0, "#4a34a0");
        gg.addColorStop(1, "#06031a");
        ctx.fillStyle = gg;
        $stroke(ctx, "fillRect", -80, -80, W + 160, H + 160);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        for (let i = 0; i < 110; i++) {
          const a = R(i, 1) * 7 - t * (0.6 + R(i, 2)), q = (R(i, 3) + t * 0.6) % 1, r = 1200 * (1 - q);
          star4(ctx, 960 + Math.cos(a) * r, 560 + Math.sin(a) * r * 0.7, 6 + 14 * q, "#cfe0ff", 0.75 * q);
        }
        ctx.restore();
        ctx.save();
        ctx.translate(960, 560);
        ctx.rotate(-t * 1.4 * lin(t, T.rew, T.rew + 0.5));
        ctx.font = "700 110px 'Noto Serif', serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "rgba(200,190,255,0.2)";
        ["XII", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"].forEach((n, i) => {
          ctx.save();
          ctx.rotate(i * Math.PI / 6);
          $stroke(ctx, "fillText", n, 0, -820);
          ctx.restore();
        });
        ctx.restore();
      }
      ctx.restore();
    });
    if (t > T.rew - 0.1) {
      const ck = eback(lin(t, T.rew - 0.1, T.rew + 0.35), 1.4);
      ctx.save();
      ctx.shadowColor = "rgba(255,220,120,0.7)";
      ctx.shadowBlur = 50 + 40 * rw;
      clockV2(ctx, 960, 560, 920 * ck, spin, t > T.rew + 0.5 && t < T.slow ? 4 : 0);
      ctx.restore();
      if (t >= T.stop) ringBurst(ctx, 960, 560, t - T.stop, { r0: 400, r1: 1100, dur: 0.4, sq: 1, w: 24 });
    }
    ctx.restore();
    if (t > T.freeze) {
      $part(ctx, "ticker", CX, CY, W, H, () => {
        const k = lin(t, T.freeze, T.freeze + 0.1);
        hudText(ctx, "◀◀ REWIND", 90, 96, 64, "#ffffff", "left", k * (Math.floor(t * 3) % 2 ? 1 : 0.6));
        if (t < T.stop) {
          ctx.save();
          ctx.globalAlpha = 0.5 * k;
          for (let i = 0; i < 4; i++) {
            ctx.fillStyle = "rgba(255,255,255,0.22)";
            $stroke(ctx, "fillRect", 0, (t * 900 + i * 300) % (H + 100) - 50, W, 12 + i * 6);
          }
          ctx.restore();
        }
        const c = Math.max(0, Math.round(100 * (1 - lin(t, T.rew, T.stop))));
        hudText(ctx, `-0${Math.floor(c / 60)}:${String(c % 60).padStart(2, "0")}`, W - 90, 96, 64, "#ffffff", "right", k);
      });
    }
    if (t >= T.stop) wordV2(ctx, "0:00", 960, 560, lin(t, T.stop, T.stop + 0.12), { s: 1.35, big: 3, fill: "#bff4ff", rot: -0.04, stroke: "#0a1450", depth: 12 });
  }
  function clockV2(ctx, cx, cy, size, spin, ghost = 0) {
    const cw = CLOCK_FACE.width * size / CLOCK_FACE.height;
    $part(ctx, "item", cx, cy, Math.max(1, cw), Math.max(1, size), () => {
      ctx.save();
      ctx.translate(cx, cy);
      $stroke(ctx, "drawImage", CLOCK_FACE, -cw * CLOCK_GEO.cx, -size * CLOCK_GEO.cy, cw, size);
      for (const [img, gq, mul, gh] of [[CLOCK_HOUR, CLOCK_GEO.hour, 1 / 12, 0], [CLOCK_MIN, CLOCK_GEO.min, 1, 1]]) {
        const hh = size * gq[2] / gq[1], hw = img.width * hh / img.height, n = gh ? ghost : 0;
        for (let k = n; k >= 0; k--) {
          ctx.save();
          ctx.globalAlpha *= k ? 0.18 : 1;
          ctx.rotate(spin * mul + k * 0.12);
          $stroke(ctx, "drawImage", img, -hw * gq[0], -hh * gq[1], hw, hh);
          ctx.restore();
        }
      }
      ctx.restore();
    });
  }
  function fakeNotice(ctx, t) {
    const k = eo5(lin(t, 0, 0.3));
    ctx.save();
    ctx.translate(-700 * (1 - k), 0);
    ctx.fillStyle = "rgba(20,16,36,0.92)";
    ctx.beginPath();
    ctx.roundRect(90, 790, 700, 170, 26);
    $stroke(ctx, "fill");
    ctx.strokeStyle = "#8a7ad8";
    ctx.lineWidth = 4;
    $stroke(ctx, "stroke");
    bustSafe(ctx, 190, 875, 62, t);
    ctx.font = "900 44px 'Noto Sans TC'";
    ctx.fillStyle = "#fff";
    ctx.textBaseline = "middle";
    $stroke(ctx, "fillText", P.name, 280, 850, 480);
    ctx.font = "700 32px 'Noto Sans TC'";
    ctx.fillStyle = "#c8c0f0";
    $stroke(ctx, "fillText", LX("notice1"), 280, 905, 480);
    ctx.restore();
  }
  function sceneGod(ctx, t) {
    const D = CFG.dur, SH = GD.SH, EX = D - 0.8;
    if (!SHARDS) SHARDS = makeShards();
    if (t < 0.5) {
      bctx.setTransform(1, 0, 0, 1, 0, 0);
      sceneTeaser(bctx, t * 0.8);
      ctx.filter = `hue-rotate(${t * 700 % 360}deg) saturate(1.6)`;
      $stroke(ctx, "drawImage", buf, 0, 0);
      ctx.filter = "none";
      return;
    }
    if (t < 1.1) {
      const f = Math.floor(t * 60), stut = Math.floor(t * 20) % 3;
      bctx.setTransform(1, 0, 0, 1, 0, 0);
      sceneTeaser(bctx, 0.4 - stut * 4e-3);
      ctx.filter = "hue-rotate(200deg) saturate(1.6)";
      $stroke(ctx, "drawImage", buf, 0, 0);
      ctx.filter = "none";
      const tmp = mk();
      $stroke(tmp.getContext("2d"), "drawImage", ctx.canvas, 0, 0);
      ctx.clearRect(0, 0, W, H);
      sliceShift(ctx, tmp, t, 260 * lin(t, 0.5, 1.1) + 40, f);
      ctx.save();
      for (let i = 0; i < 14; i++) {
        ctx.fillStyle = `hsla(${R(f, i) * 360},100%,60%,0.75)`;
        $stroke(ctx, "fillRect", R(f, i + 20) * W, R(f, i + 40) * H, 40 + R(f, i + 60) * 420, 8 + R(f, i + 80) * 50);
      }
      ctx.restore();
      ctx.save();
      ctx.globalAlpha = 0.18;
      for (let y = 0; y < H; y += 4) {
        ctx.fillStyle = R(f, y) < 0.5 ? "#000" : "#fff";
        $stroke(ctx, "fillRect", 0, y, W, 2);
      }
      ctx.restore();
      if (t > 1) flash(ctx, lin(t, 1, 1.1), "#000");
      return;
    }
    if (t < SH) {
      ctx.fillStyle = "#000";
      $stroke(ctx, "fillRect", 0, 0, W, H);
      const steps = [[2, 0.28], [2.3, 0.55], [2.6, 0.85]];
      let gro = 0;
      for (const [ts, gv] of steps) if (t >= ts) gro = gv * (0.85 + 0.15 * eo5(lin(t, ts, ts + 0.08)));
      if (gro > 0) {
        ctx.save();
        shakeAt(ctx, t, decay(t, steps.map(([a]) => [a, 1]), 14) * 22);
        ctx.save();
        ctx.shadowColor = `hsl(${t * 400 % 360},100%,60%)`;
        ctx.shadowBlur = 30;
        cracks(ctx, 77, CX + 60, CY - 30, gro, `hsl(${t * 400 % 360},100%,75%)`, 9);
        ctx.restore();
        cracks(ctx, 77, CX + 60, CY - 30, gro, "#fff", 3);
        const gl = ctx.createRadialGradient(CX + 60, CY - 30, 0, CX + 60, CY - 30, 120 + gro * 300);
        gl.addColorStop(0, `rgba(255,255,255,${0.5 * gro})`);
        gl.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = gl;
        $stroke(ctx, "fillRect", 0, 0, W, H);
        ctx.restore();
      }
      if (t > 2.65) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.fillStyle = `rgba(255,255,255,${ei(lin(t, 2.65, SH)) * 0.35})`;
        $stroke(ctx, "fillRect", 0, 0, W, H);
        ctx.restore();
      }
      return;
    }
    if (t >= EX) {
      const k2 = lin(t, EX, D - 0.02);
      bctx.setTransform(1, 0, 0, 1, 0, 0);
      bctx.globalAlpha = 1;
      bctx.clearRect(0, 0, W, H);
      godMain(bctx, t);
      ctx.save();
      ctx.globalAlpha = 1 - ei(lin(k2, 0.35, 1));
      ctx.translate(CX, CY);
      ctx.scale(1 + k2 * 0.08, 1 + k2 * 0.08);
      ctx.translate(-CX, -CY - k2 * 120);
      $stroke(ctx, "drawImage", buf, 0, 0);
      ctx.restore();
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const gr = ctx.createLinearGradient(0, H, 0, H - 1600 * eo(k2));
      gr.addColorStop(0, `rgba(255,250,230,${Math.sin(k2 * Math.PI) * 0.9})`);
      gr.addColorStop(1, "rgba(255,250,230,0)");
      ctx.fillStyle = gr;
      $stroke(ctx, "fillRect", 0, 0, W, H);
      ctx.restore();
      ctx.save();
      ctx.globalCompositeOperation = "destination-out";
      ctx.fillStyle = `rgba(0,0,0,${ei(lin(k2, 0.6, 1))})`;
      $stroke(ctx, "fillRect", 0, 0, W, H);
      ctx.restore();
      return;
    }
    godMain(ctx, t);
    const k = lin(t, SH, SH + 0.75);
    if (k < 1) {
      ctx.save();
      for (const s of SHARDS) {
        const q = eo(Math.min(1, k * (0.8 + R(s.k, 1) * 0.6)));
        const dx = s.cx - CX, dy = s.cy - CY;
        const sc = 1 + q * (1.5 + R(s.k, 2) * 2);
        const nx = CX + dx * (1 + q * 2.2), ny = CY + dy * (1 + q * 2.2) + q * q * 300;
        ctx.save();
        ctx.globalAlpha = 1 - ei(q);
        ctx.translate(nx, ny);
        ctx.rotate((R(s.k, 3) - 0.5) * 5 * q);
        ctx.scale(sc, sc);
        ctx.beginPath();
        ctx.moveTo(s.tri[0][0] - s.cx, s.tri[0][1] - s.cy);
        ctx.lineTo(s.tri[1][0] - s.cx, s.tri[1][1] - s.cy);
        ctx.lineTo(s.tri[2][0] - s.cx, s.tri[2][1] - s.cy);
        ctx.closePath();
        ctx.fillStyle = "#05050a";
        $stroke(ctx, "fill");
        ctx.strokeStyle = `hsla(${(s.k * 37 + t * 300) % 360},100%,80%,0.9)`;
        ctx.lineWidth = 3 / sc;
        $stroke(ctx, "stroke");
        ctx.restore();
      }
      ctx.restore();
    }
    if (t < SH + 0.15) flash(ctx, (1 - lin(t, SH, SH + 0.15)) * 0.7, "#fff");
  }
  function godMain(ctx, t) {
    const chars = splitTitle(CFG.title), n = chars.length;
    const hits = [[GD.LAND, 1.2]];
    chars.forEach((c, i) => hits.push([GD.T0 + i * Math.min(0.25, 0.9 / Math.max(1, splitTitle(CFG.title).length - 1)), 1.1]));
    hits.push([GD.MEDAL, 0.9]);
    for (let b = GD.MEDAL + 0.4; b < CFG.dur - 0.8; b += 0.4) hits.push([b, 0.45]);
    const pk = decay(t, hits, 12);
    ctx.save();
    ctx.translate(CX, CY);
    ctx.scale(1 + pk * 0.05, 1 + pk * 0.05);
    ctx.translate(-CX, -CY);
    shakeAt(ctx, t, 3 + pk * 34);
    const warp = t < GD.DESC ? 1 : t < GD.LAND ? 1 - lin(t, GD.DESC, GD.LAND) * 0.85 : 0.15;
    cosmos(ctx, t, warp);
    if (t < GD.DESC + 0.4) warpTunnel(ctx, t, lin(t, GD.DESC - 0.1, GD.DESC + 0.4));
    const gx = CX, gh = 1650, gyF = 860, dk = lin(t, GD.DESC, GD.LAND), gy = gyF - (1 - eo(dk)) * 1900;
    const kk = lin(t, GD.LAND, GD.LAND + 0.3);
    if (kk > 0) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const r = (500 + eo5(kk) * 300) * (1 + pk * 0.08);
      const bl = ctx.createRadialGradient(CX, 430, 0, CX, 430, r);
      bl.addColorStop(0, `rgba(255,246,210,${0.45 * kk})`);
      bl.addColorStop(0.45, `rgba(255,200,120,${0.18 * kk})`);
      bl.addColorStop(1, "rgba(255,160,80,0)");
      ctx.fillStyle = bl;
      $stroke(ctx, "fillRect", 0, 0, W, H);
      ctx.restore();
    }
    $part(ctx, "lights", CX, CY, W, H, () => {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const pa = dk > 0 ? 0.8 + pk * 0.2 : 0;
      let gr = ctx.createLinearGradient(gx - 320, 0, gx + 320, 0);
      gr.addColorStop(0, "rgba(255,240,200,0)");
      gr.addColorStop(0.5, `rgba(255,250,230,${0.55 * pa})`);
      gr.addColorStop(1, "rgba(255,240,200,0)");
      ctx.fillStyle = gr;
      $stroke(ctx, "fillRect", gx - 320, -60, 640, H + 120);
      if (t > GD.LAND) {
        godRays(ctx, gx, 300, 36, `rgba(255,240,190,${0.05 + pk * 0.1})`, t * 0.3, 2600, 0.45);
        for (let h = 0; h < 6; h++) godRays(ctx, gx, 300, 6, `hsla(${(h * 60 + t * 90) % 360},100%,60%,${0.085 * lin(t, GD.LAND, GD.LAND + 0.4)})`, -t * 0.25 + h * Math.PI / 18, 2600, 0.5);
      }
      ctx.restore();
    });
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const [ti, a] of hits) {
      const l = t - ti;
      if (l < 0 || l > 0.5) continue;
      const p = l / 0.5;
      ctx.strokeStyle = `hsla(${ti * 300 % 360},100%,80%,${(1 - p) * Math.min(1, a)})`;
      ctx.lineWidth = 30 * (1 - p) + 2;
      ctx.beginPath();
      ctx.ellipse(gx, 420, 150 + eo(p) * 1300, 100 + eo(p) * 800, 0, 0, 7);
      $stroke(ctx, "stroke");
    }
    ctx.restore();
    if (GIRL && dk > 0) $part(ctx, "accent", gx, gy - gh * 0.12, 1450, 760, () => {
      if (GIRL && dk > 0) {
        const [hx, hy] = headPos(gx, gy, gh);
        wings(ctx, t, gx, gy - gh * 0.12, eback(lin(t, GD.LAND, GD.LAND + 0.45), 1.6), pk);
        haloRing(ctx, t, hx, hy - 30, 300 + pk * 30, lin(t, GD.DESC + 0.3, GD.LAND), decay(t, hits, 8));
      }
    });
    $part(ctx, "snow", CX, CY, W, H, () => {
      ctx.save();
      for (let i = 0; i < 70; i++) {
        const st = GD.DESC + R(i, 51) * 6, l = t - st;
        if (l < 0) continue;
        const y = -40 + l * (90 + R(i, 52) * 120);
        if (y > H + 40) continue;
        const x = R(i, 53) * W + Math.sin(l * 2 + i) * 80;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.sin(l * 2.5 + i) * 0.8);
        ctx.fillStyle = "rgba(255,255,255,0.85)";
        ctx.beginPath();
        ctx.ellipse(0, 0, 7, 22, 0, 0, 7);
        $stroke(ctx, "fill");
        ctx.restore();
      }
      ctx.restore();
    });
    if (GIRL && dk > 0) $part(ctx, "figure", gx, 470, 825, 940, () => {
      if (GIRL && dk > 0) {
        const wk = lin(t, GD.LAND - 0.3, GD.LAND + 0.1), hh = gh + pk * 40;
        neonOutline(ctx, GIRL_SIL, gx, gy, hh, t, 0);
        drawImg(ctx, GIRL, gx, gy, hh, 0, wk);
        if (wk < 1) drawImg(ctx, silhouette(GIRL_SIL, "#fffbe8"), gx, gy, hh, 0, 1 - wk);
      }
    });
    const gf = Math.min(1, 1560 / (270 * n)), sp = 270 * gf, x0 = CX - sp * (n - 1) / 2;
    if (t >= GD.T0) $part(ctx, "heading", CX, 790, sp * n, 258, () => {
      chars.forEach((c, i) => {
        const ts = GD.T0 + i * Math.min(0.25, 0.9 / Math.max(1, splitTitle(CFG.title).length - 1)), k = lin(t, ts, ts + 0.16);
        if (k <= 0) return;
        const s = k < 1 ? 3.4 - 2.15 * eback(k, 1.5) : 1.25 + decay(t, [[ts, 1]], 9) * 0.1 + pk * 0.03;
        glyph(ctx, t, c, x0 + i * sp, 790 + (i % 2 ? 10 : -10), s * gf * (c.length > 1 ? 0.85 : 1), i % 2 ? 0.06 : -0.06, PAL.premium, 18);
        coins(ctx, t - ts + T_HIT);
      });
    });
    subLine(ctx, t, eo(lin(t, GD.T0 + n * 0.25 + 0.2, GD.T0 + n * 0.25 + 0.4)), CX, 968, 0.8);
    if (t >= GD.MEDAL) $part(ctx, "badge", 1640, 240, 430, 430, () => {
      premiumExtra(ctx, t - (GD.MEDAL - 4.62), pk);
      premiumSeal(ctx, t, 1640, 240, lin(t, GD.MEDAL + 0.12, GD.MEDAL + 0.3), pk);
    });
    if (t >= GD.MEDAL + 0.25) $part(ctx, "pet", CX, 640, W, 360, () => {
      mascotAt2(ctx, t, lin(t, GD.MEDAL + 0.25, GD.MEDAL + 0.55), 200, 640, 360, false);
      mascotAt2(ctx, t, lin(t, GD.MEDAL + 0.3, GD.MEDAL + 0.6), 1720, 640, 360, true);
    });
    $part(ctx, "effect", CX, CY, W, H, () => {
      fireworksAt(ctx, t, [[6.4, 420, 200, 50], [6.7, 1500, 160, 300], [7, 760, 120, 180], [7.3, 260, 360, 10], [7.6, 1650, 380, 120], [7.9, 980, 200, 260], [8.2, 420, 160, 330], [8.5, 1300, 140, 60], [8.8, 700, 220, 200], [9.1, 1550, 200, 30], [9.4, 300, 280, 280], [9.7, 1100, 150, 150]]);
    });
    ctx.restore();
    $part(ctx, "confetti", CX, CY, W, H, () => {
      confetti(ctx, t, GD.T0, 220, ["#ffe27a", "#fff6c0", "#ff5aa5", "#5ad8ff", "#ffffff"], 5);
    });
    if (t > GD.MEDAL) $part(ctx, "ticker", CX, CY, W, H, () => {
      if (t > GD.MEDAL) {
        const e = 1 - eo5(lin(t, GD.MEDAL, GD.MEDAL + 0.2));
        tickerBand(ctx, t, 92 - e * 180, -1);
      }
    });
    if (t > GD.LAND) $part(ctx, "rim", CX, CY, W, H, () => {
      if (t > GD.LAND) ledFrame(ctx, t);
    });
    if (t >= GD.LAND) flash(ctx, (1 - lin(t, GD.LAND, GD.LAND + 0.14)) * 0.6, "#fff3c8");
    chars.forEach((c, i) => {
      const ts = GD.T0 + i * Math.min(0.25, 0.9 / Math.max(1, splitTitle(CFG.title).length - 1));
      if (t >= ts) flash(ctx, (1 - lin(t, ts, ts + 0.06)) * 0.22, "#fff");
    });
  }
  function mascotAt2(ctx, t, k, x, y, h, flip = false) {
    const img = flip ? mascotFlip() : MASCOT;
    if (!img || k <= 0) return;
    const s = eback(k, 2.6), bob = Math.abs(Math.sin(t * 15.7 + (flip ? 1 : 0))) * -26, mr = (flip ? 0.1 : -0.1) + Math.sin(t * 15.7) * 0.08;
    neonOutline(ctx, img, x, y + bob, h * s, t + 0.3, mr);
    drawImg(ctx, img, x, y + bob, h * s, mr);
  }
  function premiumExtra(ctx, t, pk) {
    const k = lin(t, 4.62, 4.8);
    if (k > 0) {
      const s = k < 1 ? 3 - 2 * eback(k, 1.6) : 1 + pk * 0.1;
      ctx.save();
      ctx.translate(300, 240);
      ctx.rotate(-0.2 + Math.sin(t * 4) * 0.05);
      ctx.scale(s, s);
      ctx.save();
      ctx.rotate(t * 1.5);
      ctx.beginPath();
      for (let i = 0; i < 48; i++) {
        const r = i % 2 ? 128 : 160, a = i / 48 * Math.PI * 2;
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      const gg = ctx.createRadialGradient(0, 0, 20, 0, 0, 160);
      gg.addColorStop(0, "#fff6c0");
      gg.addColorStop(0.7, "#ffb21a");
      gg.addColorStop(1, "#c76a00");
      ctx.fillStyle = gg;
      ctx.shadowColor = "rgba(255,220,100,1)";
      ctx.shadowBlur = 40;
      $stroke(ctx, "fill");
      ctx.restore();
      ctx.fillStyle = "#c4002a";
      ctx.beginPath();
      ctx.arc(0, 0, 112, 0, 7);
      $stroke(ctx, "fill");
      ctx.strokeStyle = "#fff2a0";
      ctx.lineWidth = 8;
      $stroke(ctx, "stroke");
      ctx.font = "92px 'Dela Gothic One'";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineJoin = "round";
      const ns = String(CFG.n);
      if (ns.length > 3) ctx.font = `${Math.round(92 * 3 / ns.length)}px 'Dela Gothic One'`;
      ctx.strokeStyle = "#1a0838";
      ctx.lineWidth = 14;
      $stroke(ctx, "strokeText", ns, 0, 6);
      ctx.fillStyle = rainbowFill(ctx, -40, 50, t);
      $stroke(ctx, "fillText", ns, 0, 6);
      ctx.restore();
    }
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const [ft, fx, fy, hue] of [[4.95, 430, 230, 50], [5.35, 1250, 180, 300], [5.8, 880, 130, 180], [6.25, 330, 330, 10], [6.6, 1450, 260, 120], [6.85, 700, 200, 260]]) {
      const lt = t - ft;
      if (lt < 0 || lt > 1) continue;
      const p = lt;
      for (let i = 0; i < 56; i++) {
        const a = i / 56 * Math.PI * 2 + R(i, ft);
        const r = eo(p) * (230 + R(i, 7) * 80);
        const x = fx + Math.cos(a) * r, y = fy + Math.sin(a) * r + 160 * p * p;
        ctx.strokeStyle = `hsla(${(hue + i * 4) % 360},100%,${70 + 20 * (1 - p)}%,${1 - p})`;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - Math.cos(a) * 30 * (1 - p), y - Math.sin(a) * 30 * (1 - p));
        $stroke(ctx, "stroke");
      }
      star4(ctx, fx, fy, 120 * (1 - p), "#fff", 1 - p);
    }
    ctx.restore();
  }
  function glyph(ctx, t, ch, x, y, s, rot, pal, depth = 0, ext = ["#3a1a00", "#7a4a00"]) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(s, s);
    ctx.font = "200px 'Dela Gothic One', 'Noto Sans TC'";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    for (let i = depth; i >= 1; i--) {
      ctx.strokeStyle = ext[i % 2];
      ctx.lineWidth = 56;
      $stroke(ctx, "strokeText", ch, i * 1.4, i * 2.2);
    }
    ctx.shadowColor = pal.glow;
    ctx.shadowBlur = 40;
    ctx.strokeStyle = "#1a0838";
    ctx.lineWidth = 56;
    $stroke(ctx, "strokeText", ch, 0, 0);
    ctx.shadowBlur = 0;
    const gold = ctx.createLinearGradient(0, -110, 0, 110);
    gold.addColorStop(0, "#fff6c0");
    gold.addColorStop(0.45, "#ffb21a");
    gold.addColorStop(0.55, "#c76a00");
    gold.addColorStop(1, "#ffe27a");
    ctx.strokeStyle = gold;
    ctx.lineWidth = 34;
    $stroke(ctx, "strokeText", ch, 0, 0);
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 10;
    $stroke(ctx, "strokeText", ch, 0, 0);
    ctx.fillStyle = palFill(ctx, -95, 95, t, pal);
    $stroke(ctx, "fillText", ch, 0, 0);
    ctx.save();
    ctx.beginPath();
    ctx.rect(-300, -120, 600, 95);
    ctx.clip();
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = "#fff";
    $stroke(ctx, "fillText", ch, 0, 0);
    ctx.restore();
    ctx.restore();
  }
  function haloRing(ctx, t, x, y, r, a, pulse) {
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(x, y);
    ctx.globalCompositeOperation = "lighter";
    ctx.shadowColor = "rgba(255,220,120,1)";
    ctx.shadowBlur = 40 + pulse * 40;
    ctx.strokeStyle = `rgba(255,236,160,${0.9})`;
    ctx.lineWidth = 14 + pulse * 10;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, 7);
    $stroke(ctx, "stroke");
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.82, 0, 7);
    $stroke(ctx, "stroke");
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.12, 0, 7);
    $stroke(ctx, "stroke");
    ctx.shadowBlur = 0;
    ctx.save();
    ctx.rotate(t * 0.4);
    ctx.strokeStyle = "rgba(255,240,190,0.9)";
    ctx.lineWidth = 5;
    for (let i = 0; i < 48; i++) {
      const an = i / 48 * Math.PI * 2, l = i % 4 ? 16 : 40;
      ctx.beginPath();
      ctx.moveTo(Math.cos(an) * r * 1.12, Math.sin(an) * r * 1.12);
      ctx.lineTo(Math.cos(an) * (r * 1.12 + l), Math.sin(an) * (r * 1.12 + l));
      $stroke(ctx, "stroke");
    }
    ctx.restore();
    ctx.save();
    ctx.rotate(-t * 0.7);
    ctx.fillStyle = "rgba(255,250,220,0.95)";
    for (let i = 0; i < 12; i++) {
      const an = i / 12 * Math.PI * 2;
      ctx.save();
      ctx.translate(Math.cos(an) * r * 0.91, Math.sin(an) * r * 0.91);
      ctx.rotate(an);
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(9, 0);
      ctx.lineTo(0, 14);
      ctx.lineTo(-9, 0);
      $stroke(ctx, "fill");
      ctx.restore();
    }
    ctx.strokeStyle = "rgba(255,230,160,0.35)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i <= 12; i++) {
      const an = i * 5 / 12 * Math.PI * 2;
      i ? ctx.lineTo(Math.cos(an) * r * 0.8, Math.sin(an) * r * 0.8) : ctx.moveTo(Math.cos(an) * r * 0.8, Math.sin(an) * r * 0.8);
    }
    $stroke(ctx, "stroke");
    ctx.restore();
    ctx.restore();
  }
  function warpTunnel(ctx, t, k) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 18; i++) {
      const z = (i / 18 + (t - GD.SH) * 1.6) % 1;
      const r = 30 * Math.pow(40, z);
      ctx.strokeStyle = `hsla(${(i * 40 + t * 200) % 360},100%,65%,${Math.min(1, z * 1.5) * (1 - k * 0.8)})`;
      ctx.lineWidth = 2 + z * 30;
      ctx.beginPath();
      ctx.ellipse(CX + Math.sin(t * 3 + i) * 30 * z, CY + Math.cos(t * 2 + i) * 20 * z, r * 1.25, r, 0, 0, 7);
      $stroke(ctx, "stroke");
    }
    ctx.restore();
  }
  function cosmos(ctx, t, warp) {
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#020010");
    bg.addColorStop(0.6, "#0e0630");
    bg.addColorStop(1, "#2a0a3a");
    ctx.fillStyle = bg;
    $stroke(ctx, "fillRect", -60, -60, W + 120, H + 120);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 7; i++) {
      const hue = (i * 52 + t * 40) % 360;
      const x = CX + Math.cos(i * 1.7 + t * 0.15) * 700, y = CY + Math.sin(i * 2.3 + t * 0.12) * 380;
      const gr = ctx.createRadialGradient(x, y, 0, x, y, 650);
      gr.addColorStop(0, `hsla(${hue},90%,55%,0.28)`);
      gr.addColorStop(1, `hsla(${hue},90%,40%,0)`);
      ctx.fillStyle = gr;
      $stroke(ctx, "fillRect", 0, 0, W, H);
    }
    for (let i = 0; i < 220; i++) {
      const a = R(i, 41) * Math.PI * 2, d = (R(i, 42) + t * (0.08 + warp * 0.9)) % 1;
      const r = d * d * 1500;
      const x = 1350 + Math.cos(a) * r, y = 380 + Math.sin(a) * r, len = 2 + warp * r * 0.25;
      ctx.strokeStyle = `rgba(255,255,255,${0.3 + d * 0.7})`;
      ctx.lineWidth = 1 + d * 2.5;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - Math.cos(a) * len, y - Math.sin(a) * len);
      $stroke(ctx, "stroke");
    }
    ctx.restore();
  }
  function sliceShift(ctx, src, t, amt, seed, n = 14) {
    let y = 0, k = 0;
    while (y < H) {
      const hh = 12 + R(seed + k, 1) * 90;
      const on = R(seed + k, 2) < 0.55;
      const dx = on ? (R(seed + k, 3) - 0.5) * amt : 0;
      $stroke(ctx, "drawImage", src, 0, y, W, hh, dx, y, W, hh);
      y += hh;
      k++;
    }
  }
  function sceneTeaser(ctx, t) {
    const k = lin(t, 0, 0.62);
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#12020a");
    bg.addColorStop(0.52, "#3a0613");
    bg.addColorStop(0.56, "#200308");
    bg.addColorStop(1, "#070003");
    ctx.fillStyle = bg;
    $stroke(ctx, "fillRect", 0, 0, W, H);
    const hy = 590 - k * 30;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 26; i++) {
      const y = hy + 12 + Math.pow(i / 26, 1.6) * 480;
      const w = 900 * (1 - i / 30) * (0.6 + R(i, 1) * 0.6);
      ctx.fillStyle = `rgba(255,${60 + R(i, 2) * 60 | 0},70,${0.18 * (1 - i / 26)})`;
      $stroke(ctx, "fillRect", CX - w / 2 + (R(i, 3) - 0.5) * 300 + Math.sin(t * 6 + i) * 20, y, w, 2 + i * 0.25);
    }
    let gr = ctx.createRadialGradient(CX, hy, 0, CX, hy, 900);
    gr.addColorStop(0, "rgba(255,90,90,0.9)");
    gr.addColorStop(0.15, "rgba(255,40,60,0.35)");
    gr.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = gr;
    $stroke(ctx, "fillRect", 0, 0, W, H);
    ctx.fillStyle = "rgba(255,200,190,0.95)";
    $stroke(ctx, "fillRect", 0, hy - 1.5, W, 3);
    const sx = CX + 220 - k * 160;
    gr = ctx.createLinearGradient(0, 0, W, 0);
    gr.addColorStop(0, "rgba(255,60,90,0)");
    gr.addColorStop(sx / W, "rgba(255,230,230,0.9)");
    gr.addColorStop(1, "rgba(255,60,90,0)");
    ctx.fillStyle = gr;
    $stroke(ctx, "fillRect", 0, hy - 5, W, 10);
    gr = ctx.createRadialGradient(sx, hy, 0, sx, hy, 160);
    gr.addColorStop(0, "rgba(255,255,255,1)");
    gr.addColorStop(0.2, "rgba(255,150,170,0.5)");
    gr.addColorStop(1, "rgba(255,0,60,0)");
    ctx.fillStyle = gr;
    $stroke(ctx, "fillRect", sx - 160, hy - 160, 320, 320);
    for (let i = 0; i < 5; i++) {
      const gx = sx + (CX - sx) * (0.6 + i * 0.5), gy = hy + (i - 2) * 6;
      ctx.fillStyle = `rgba(255,${120 + i * 20},${150 + i * 10},0.08)`;
      ctx.beginPath();
      ctx.arc(gx, gy, 20 + i * 14, 0, 7);
      $stroke(ctx, "fill");
    }
    for (let i = 0; i < 70; i++) {
      const life = (t * (0.4 + R(i, 4) * 0.5) + R(i, 5)) % 1;
      const x = R(i, 6) * W + Math.sin(life * 5 + i) * 30;
      const y = hy + 200 - life * 700 * (0.5 + R(i, 7));
      const a = Math.sin(life * Math.PI) * 0.8;
      ctx.fillStyle = `rgba(255,${150 + R(i, 8) * 100 | 0},160,${a})`;
      ctx.beginPath();
      ctx.arc(x, y, 1 + R(i, 9) * 2.5, 0, 7);
      $stroke(ctx, "fill");
    }
    ctx.restore();
    flash(ctx, (1 - lin(t, 0, 0.12)) * 0.75, "#ff5a8c");
    flash(ctx, ei(lin(t, 0.4, 0.66)), "#000");
  }
  function xg10_d4(ctx, t) {
    const keep = exitV2.center, po = xg10_pose(Math.min(t, XG10_T.dur - 0.6));
    exitV2.center = [po.x, po.cy];
    try {
      $sequence(ctx, t, { T: 1e9, exit: 0.55, exitKind: "iris", pre: xg10_scene });
    } finally {
      exitV2.center = keep;
    }
  }
  function xg10_scene(ctx, t) {
    const T = XG10_T, B = T.boom, po = xg10_pose(t), ck = lin(t, T.charge, B), cke = ei(ck), after = t >= B, qa = t - B;
    const hits = [[T.hits[0], 1], [T.hits[1], 0.5], [T.hits[2], 0.3], [B, 1.5], [T.title, 0.5], [T.amt1, 0.35]];
    const pk = decay(t, hits, 9);
    const gcx = po.x, gcy = po.cy, glow = after ? 0.22 + 0.9 * Math.exp(-qa * 2.2) + 0.08 * Math.sin(t * 2.4) : 0.9 * cke;
    ctx.save();
    ctx.globalAlpha = eo(lin(t, 0, 0.3));
    const z = 1 + 0.012 * lin(t, 0, T.band) + 0.075 * (after ? Math.exp(-qa * 5) : cke) + pk * 0.012 + (after ? 0.01 * lin(t, B, T.dur) : 0);
    camV2(ctx, after || t > T.charge ? XG10_B.x : CX, after || t > T.charge ? XG10_B.gy - XG10_BASE * XG10_B.r : CY, z);
    shakeAt(ctx, t, pk * 18 + (t < B ? cke * 7 : 0));
    $part(ctx, "backdrop", CX, CY, W, H, () => $stroke(ctx, "drawImage", xg10_bg(), -60, -40, W + 120, H + 80));
    $part(ctx, "accent", CX, CY, W, H, () => {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const bk = 0.5 + 0.5 * lin(t, T.band, T.band + 0.6);
      for (let i = 0; i < 9; i++) {
        const bx = (R(i, 911) * W + t * (8 + R(i, 912) * 14)) % (W + 300) - 150, by = 140 + R(i, 913) * 560 + Math.sin(t * 0.6 + i) * 20, br = 60 + R(i, 914) * 110;
        ctx.globalAlpha = bk * (0.1 + 0.1 * Math.sin(t * 1.3 + i * 2));
        $stroke(ctx, "drawImage", tintDot(["#ffd8a0", "#ffb0c4", "#b8dcff"][i % 3]), bx - br, by - br, br * 2, br * 2);
      }
      ctx.restore();
    });
    $part(ctx, "snow", CX, CY, W, H, () => xg10_snowBg(ctx, t, 1, 0, 70));
    if (ck > 0 && t < B + 0.2) $part(ctx, "effect", CX, CY, W, H, () => {
      ctx.fillStyle = `rgba(4,6,24,${0.6 * eo(ck) * (after ? 1 - qa / 0.2 : 1)})`;
      $stroke(ctx, "fillRect", -100, -100, W + 200, H + 200);
    });
    const ra = t < B ? 0.25 * eo(ck) + 0.75 * cke : 0.3 + 0.7 * Math.exp(-qa * 1.6);
    if (ra > 0) $part(ctx, "effect", gcx, gcy, po.r * 3, po.r * 3, () => {
      const rc = xg10_rays(), rs = (t < B ? 0.75 + 0.25 * cke : 1.15 + 0.2 * Math.exp(-qa * 2)) * po.r / 300;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = ra;
      ctx.translate(gcx, gcy);
      ctx.rotate(t * 0.16);
      $stroke(ctx, "drawImage", rc, -800 * rs, -800 * rs, 1600 * rs, 1600 * rs);
      ctx.rotate(-t * 0.37);
      ctx.globalAlpha = ra * 0.5;
      $stroke(ctx, "drawImage", rc, -650 * rs, -650 * rs, 1300 * rs, 1300 * rs);
      ctx.restore();
    });
    if (t < T.hits[0] + 0.5) {
      $part(ctx, "intro", po.x, po.gy / 2, 760, po.gy, () => {
        const la = lin(t, 0.02, 0.3) * (1 - lin(t, T.hits[0], T.hits[0] + 0.5));
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = la * 0.55;
        const lg = ctx.createLinearGradient(po.x - 300, 0, po.x + 300, 0);
        lg.addColorStop(0, "rgba(180,215,255,0)");
        lg.addColorStop(0.5, "rgba(210,232,255,0.55)");
        lg.addColorStop(1, "rgba(180,215,255,0)");
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.moveTo(po.x - 150, -60);
        ctx.lineTo(po.x + 150, -60);
        ctx.lineTo(po.x + 330, po.gy);
        ctx.lineTo(po.x - 330, po.gy);
        $stroke(ctx, "fill");
        ctx.globalAlpha = la;
        ctx.translate(po.x, po.gy);
        ctx.scale(1, 0.16);
        $stroke(ctx, "drawImage", tintDot("#e6f2ff"), -420, -420, 840, 840);
        ctx.restore();
        if (t > T.fall && t < T.hits[0]) {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          const dot = tintDot("#dff2ff");
          for (let i = 0; i < 26; i++) {
            const lag = R(i, 941) * 0.25, tt = Math.max(T.fall, t - lag), k = lin(tt, T.fall, T.hits[0]), yy = po.gy - 1180 * (1 - k * k) - XG10_BASE * po.r * R(i, 942) * 1.9, xx = po.x + (R(i, 943) - 0.5) * po.r * 1.7, s = 8 + R(i, 944) * 16;
            ctx.globalAlpha = 0.8 * (1 - lag / 0.25);
            $stroke(ctx, "drawImage", dot, xx - s, yy - s, s * 2, s * 2);
          }
          ctx.restore();
        }
      });
    }
    if (t >= T.fall) {
      $part(ctx, "effect", gcx, gcy, po.r * 3, po.r * 3, () => {
        xg10_shadow(ctx, po.x, po.gy, po.r, -po.dy, 1);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = 0.35 + glow * 0.4;
        ctx.translate(po.x, po.gy + 18);
        ctx.scale(1, 0.18);
        $stroke(ctx, "drawImage", tintDot("#cfeeff"), -po.r * 1.4, -po.r * 1.4, po.r * 2.8, po.r * 2.8);
        ctx.restore();
      });
      if (t < T.hits[0] + 0.05) $part(ctx, "intro", gcx, gcy, po.r * 2.5, po.r * 3, () => {
        const v = lin(t, T.fall, T.hits[0]) * (1 - lin(t, T.hits[0], T.hits[0] + 0.05));
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.lineCap = "round";
        for (let i = 0; i < 18; i++) {
          const sx = po.x + (R(i, 951) * 2 - 1) * po.r * 1.15, len = 160 + R(i, 952) * 320, y0 = po.cy - po.r * (0.2 + R(i, 953) * 0.9) - (t * 2600 + R(i, 954) * 900) % 900;
          ctx.globalAlpha = v * (0.25 + R(i, 955) * 0.35);
          ctx.strokeStyle = "#d8ecff";
          ctx.lineWidth = 2 + R(i, 956) * 4;
          ctx.beginPath();
          ctx.moveTo(sx, y0);
          ctx.lineTo(sx, y0 - len);
          $stroke(ctx, "stroke");
        }
        ctx.restore();
      });
      xg10_drawGlobe(ctx, t, { ...po, glow, lit: lin(t, T.band, T.band + 1), nk: lin(t, T.name0, T.name1) });
      xg10_puffs(ctx, t, po.x, po.gy, po.r);
    }
    if (ck > 0 && t < B) $part(ctx, "confetti", CX, CY, W, H, () => {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const dot = tintDot("#d6f2ff");
      ctx.lineCap = "round";
      for (let i = 0; i < 70; i++) {
        const q = ((t - T.charge) * (0.8 + R(i, 921) * 0.9) * (1 + ck) + R(i, 922)) % 1, a = R(i, 923) * 6.283, d = po.r * 1.02 + (600 + R(i, 924) * 700) * Math.pow(1 - q, 1.6), d2 = d + 40 + 160 * (1 - q), s = 7 + R(i, 925) * 12, al = Math.sin(q * Math.PI) * Math.min(1, ck * 2.5);
        const ca = Math.cos(a), sa = Math.sin(a) * 0.85;
        ctx.globalAlpha = al * 0.55;
        ctx.strokeStyle = "#bfe8ff";
        ctx.lineWidth = s * 0.5;
        ctx.beginPath();
        ctx.moveTo(gcx + ca * d, gcy + sa * d);
        ctx.lineTo(gcx + ca * d2, gcy + sa * d2);
        $stroke(ctx, "stroke");
        ctx.globalAlpha = al;
        $stroke(ctx, "drawImage", dot, gcx + ca * d - s, gcy + sa * d - s, s * 2, s * 2);
      }
      ctx.restore();
    });
    if (after && qa < 0.95) {
      ringBurst(ctx, gcx, gcy, qa, { r0: po.r * 0.9, r1: 1300, sq: 0.8, dur: 0.6, col: "rgba(210,240,255,0.95)", w: 50, rot: 0 });
      ringBurst(ctx, gcx, gcy, qa - 0.12, { r0: po.r, r1: 1e3, sq: 0.8, dur: 0.6, col: "rgba(255,255,255,0.8)", w: 24, rot: 0 });
      $part(ctx, "effect", gcx, gcy, po.r * 2, po.r * 2, () => {
        const cr = xg10_crack(), cs2 = po.r / 345 * (0.94 + 0.1 * eo(lin(qa, 0, 0.3)));
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = 1 - lin(qa, 0.18, 0.9);
        ctx.translate(gcx, gcy);
        ctx.rotate(0.3);
        ctx.beginPath();
        ctx.arc(0, 0, mixv(po.r, 1100, eo(lin(qa, 0, 0.16))), 0, 7);
        ctx.clip();
        $stroke(ctx, "drawImage", cr, -800 * cs2, -800 * cs2, 1600 * cs2, 1600 * cs2);
        ctx.restore();
      });
    }
    if (after) xg10_burst(ctx, t, gcx, gcy, false);
    xg10_girl(ctx, t, lin(t, T.girl, T.girl + 0.45), pk);
    xg10_cardDraw(ctx, t);
    if (MASCOT && t >= T.amt1 - 0.2) mascotV2(ctx, t, lin(t, T.amt1 - 0.2, T.amt1 + 0.15), 1385, 975, 190, true);
    xg10_amtDraw(ctx, t, pk);
    if (t >= T.title) {
      ringBurst(ctx, XG10_TITLE.x, XG10_TITLE.y, t - T.title, { r1: 1100, sq: 0.4, col: "rgba(220,240,255,0.9)" });
      shardsV2(ctx, XG10_TITLE.x, XG10_TITLE.y, t - T.title, 24, ["#ffffff", "#d6f2ff", "#fff2b0"]);
    }
    heroTitle(ctx, t, XG10_TITLE.x, XG10_TITLE.y, lin(t, T.title, T.title + 0.2), { maxW: XG10_TITLE.maxW, rot: -0.035, pk: pk * 0.6 + 0.04 * Math.sin(t * 2.6), depth: 14, s: 0.9 });
    if (after) xg10_burst(ctx, t, gcx, gcy, true);
    $part(ctx, "snow", CX, CY, W, H, () => xg10_snowBg(ctx, t * 1.1 + 3, 0.8, 70, 84));
    ctx.restore();
    if (t >= T.hits[0] && t < T.hits[0] + 0.1) $part(ctx, "effect", CX, CY, W, H, () => flash(ctx, (1 - (t - T.hits[0]) / 0.1) * 0.18, "#eaf4ff"));
    if (after && qa < 0.28) $part(ctx, "effect", CX, CY, W, H, () => flash(ctx, Math.pow(1 - qa / 0.28, 2) * 0.8, "#eef8ff"));
  }
  function xg10_amtDraw(ctx, t, pk) {
    const T = XG10_T, k = lin(t, T.amt0, T.amt1);
    if (k <= 0) return;
    const c = xg10_amt(P.amountText), A = XG10_AMT, fit = Math.min(1, A.w / c.tw);
    const s = fit * (k < 1 ? eback(k, 2.4) : 1) * (1 + pk * 0.05 + 0.015 * Math.sin(t * 3)), y = A.y + Math.sin(t * 1.8) * 5;
    $part(ctx, "amount", A.x, y, Math.max(1, c.tw * fit), c.th * fit * 1.1, () => {
      ctx.save();
      ctx.globalAlpha *= Math.min(1, k * 3);
      ctx.translate(A.x, y);
      ctx.scale(s, s);
      $stroke(ctx, "drawImage", c, -c.width / 2, -c.height / 2);
      ctx.restore();
      if (k >= 1) {
        dbgBoxC(ctx, "text", "amount", A.x, y, c.tw * fit, c.th * fit * 1.1);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        for (let i = 0; i < 7; i++) {
          const ph = (t * 0.7 + R(i, 901)) % 1, sa = Math.sin(ph * Math.PI);
          star4(ctx, A.x + (R(i, 902) - 0.5) * c.tw * fit * 1.05, y + (R(i, 903) - 0.5) * c.th * fit * 0.9, 8 + sa * 22, i % 2 ? "#ffffff" : "#fff2b0", sa * 0.9);
        }
        ctx.restore();
      }
      const q = t - T.amt1;
      if (q >= 0 && q < 0.5) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = 1 - q / 0.5;
        $stroke(ctx, "drawImage", tintDot("#fff6d0"), A.x - 420, y - 130, 840, 260);
        ctx.restore();
        ringBurst(ctx, A.x, y, q, { r0: 160, r1: 520, sq: 0.36, dur: 0.45, col: "rgba(255,240,200,0.9)", rot: 0 });
      }
    });
  }
  function tintDot(col) {
    let c = _tintDots.get(col);
    if (c) return c;
    c = mk(64, 64);
    const x = c.getContext("2d");
    $stroke(x, "drawImage", glowDot(), 0, 0);
    x.globalCompositeOperation = "source-atop";
    x.fillStyle = col;
    $stroke(x, "fillRect", 0, 0, 64, 64);
    x.globalCompositeOperation = "destination-over";
    _tintDots.set(col, c);
    return c;
  }
  function glowDot() {
    if (_glowDot) return _glowDot;
    const c = mk(64, 64), x = c.getContext("2d"), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,255,255,1)");
    gr.addColorStop(0.18, "rgba(255,255,255,0.85)");
    gr.addColorStop(0.45, "rgba(255,255,255,0.22)");
    gr.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = gr;
    $stroke(x, "fillRect", 0, 0, 64, 64);
    return _glowDot = c;
  }
  function xg10_amt(txt) {
    let c = xg10_amtC.get(txt);
    if (c) return c;
    const px = XG10_AMT.px, m = mk(8, 8).getContext("2d"), font = `${px}px 'Dela Gothic One', 'Noto Sans TC'`;
    m.font = font;
    const tw = Math.ceil(m.measureText(txt).width), pad = 60;
    c = mk(tw + pad * 2, Math.ceil(px * 1.5) + pad * 2);
    const x = c.getContext("2d");
    x.translate(c.width / 2, c.height / 2);
    x.font = font;
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.lineJoin = "round";
    x.save();
    x.shadowColor = "rgba(150,215,255,0.95)";
    x.shadowBlur = 40;
    x.strokeStyle = "#121a4a";
    x.lineWidth = 30;
    $stroke(x, "strokeText", txt, 0, 4);
    x.restore();
    for (let i = 8; i >= 1; i--) {
      x.strokeStyle = i % 2 ? "#1c2a6a" : "#142058";
      x.lineWidth = 24;
      $stroke(x, "strokeText", txt, i * 0.9, i * 1.6);
    }
    x.strokeStyle = "#ffffff";
    x.lineWidth = 11;
    $stroke(x, "strokeText", txt, 0, 0);
    const gg = x.createLinearGradient(0, -px * 0.5, 0, px * 0.5);
    gg.addColorStop(0, "#fffbe6");
    gg.addColorStop(0.42, "#ffe08a");
    gg.addColorStop(0.55, "#f2b632");
    gg.addColorStop(1, "#ffcf5a");
    x.fillStyle = gg;
    $stroke(x, "fillText", txt, 0, 0);
    x.save();
    x.beginPath();
    x.rect(-c.width, -px * 0.62, c.width * 2, px * 0.5);
    x.clip();
    x.globalAlpha = 0.4;
    x.fillStyle = "#fff";
    $stroke(x, "fillText", txt, 0, 0);
    x.restore();
    c.tw = tw;
    c.th = px;
    if (xg10_amtC.size > 12) xg10_amtC.clear();
    xg10_amtC.set(txt, c);
    return c;
  }
  function xg10_cardDraw(ctx, t) {
    const T = XG10_T, k = lin(t, T.card0, T.card0 + 0.5);
    if (k <= 0) return;
    const C = XG10_CARD, cc = xg10_card(), e = k < 1 ? eback(k, 1.4) : 1;
    ctx.save();
    ctx.translate(C.x + (1 - eo5(k)) * 900, C.y + Math.sin(t * 1.3) * 4);
    ctx.rotate(-0.025 + (1 - e) * 0.35 + Math.sin(t * 1.1) * 4e-3);
    $part(ctx, "plate", 0, 0, C.w, C.h, () => $stroke(ctx, "drawImage", cc, -cc.width / 2, -cc.height / 2));
    const n = msgLen(), ok = t >= T.type1 && k >= 1, tw = C.w - 150, th = C.h - 110;
    $part(ctx, "message", -4, 10, tw, th, () => {
      if (P.msg) drawMsg(ctx, P.msg, -4, 10, tw, th, { max: 50, min: 22, weight: 700, fam: "'LXGW WenKai TC', 'Gaegu', 'Noto Sans TC'", fill: "#4a2638", reveal: n * lin(t, T.type0, T.type1), box: ok });
      else {
        const a = lin(t, T.type0, T.type0 + 0.5);
        ctx.globalAlpha *= a;
        fitText(ctx, LX("thanks"), 0, 8, tw, cyFont(76), "#4a2638", null, 0, "center");
        if (ok && a >= 1) dbgBoxC(ctx, "text", "msg", 0, 8, tw, 90);
      }
    });
    ctx.restore();
  }
  function drawMsg(ctx, text, x, y, w, h, o = {}) {
    if (!text) return null;
    const L = layoutMsg(text, w, h, o), n = L.lines.length, top = y - n * L.lh / 2 + L.lh / 2, align = o.align || "center";
    const ax = align === "left" ? x - w / 2 : align === "right" ? x + w / 2 : x;
    ctx.save();
    ctx.font = `${L.wt} ${L.size}px ${L.fam}`;
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    let left = o.reveal ?? Infinity, maxLW = 0;
    for (let i = 0; i < n && left > 0; i++) {
      const chars = Array.from(L.lines[i]), s = left >= chars.length ? L.lines[i] : chars.slice(0, Math.floor(left)).join("");
      left -= chars.length;
      const ly = top + i * L.lh;
      if (o.stroke) {
        ctx.strokeStyle = o.stroke;
        ctx.lineWidth = o.lw ?? L.size * 0.22;
        $stroke(ctx, "strokeText", s, ax, ly);
      }
      if (o.glow) {
        ctx.shadowColor = o.glow;
        ctx.shadowBlur = o.glowB ?? 18;
      }
      ctx.fillStyle = o.fill || "#fff";
      $stroke(ctx, "fillText", s, ax, ly);
      ctx.shadowBlur = 0;
      maxLW = Math.max(maxLW, ctx.measureText(L.lines[i]).width);
    }
    if (o.box !== false && (o.reveal ?? Infinity) >= Array.from(text).length) {
      const bx = align === "left" ? ax : align === "right" ? ax - maxLW : ax - maxLW / 2;
      dbgBox(ctx, "text", "msg", bx, top - L.lh / 2, bx + maxLW, top + (n - 0.5) * L.lh);
    }
    ctx.restore();
    return L;
  }
  function xg10_card() {
    if (xg10_cardC) return xg10_cardC;
    const C = XG10_CARD, pad = 70, c = mk(C.w + pad * 2, C.h + pad * 2), x = c.getContext("2d");
    x.translate(c.width / 2, c.height / 2);
    const w = C.w, h = C.h, rr = 22;
    x.save();
    x.shadowColor = "rgba(8,10,40,0.55)";
    x.shadowBlur = 40;
    x.shadowOffsetY = 16;
    x.fillStyle = "#fff7ea";
    x.beginPath();
    x.roundRect(-w / 2, -h / 2, w, h, rr);
    $stroke(x, "fill");
    x.restore();
    const pg = x.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
    pg.addColorStop(0, "#fffdf6");
    pg.addColorStop(0.6, "#fbf1e0");
    pg.addColorStop(1, "#f1e2c8");
    x.fillStyle = pg;
    x.beginPath();
    x.roundRect(-w / 2, -h / 2, w, h, rr);
    $stroke(x, "fill");
    x.save();
    x.clip();
    for (let i = 0; i < 500; i++) {
      x.fillStyle = `rgba(160,120,80,${0.03 + R(i, 831) * 0.05})`;
      $stroke(x, "fillRect", (R(i, 832) - 0.5) * w, (R(i, 833) - 0.5) * h, 1.5, 1.5);
    }
    x.save();
    x.translate(w / 2 - 44, -h / 2 + 44);
    x.rotate(Math.PI / 4);
    const rb = x.createLinearGradient(0, -26, 0, 26);
    rb.addColorStop(0, "#e86a7a");
    rb.addColorStop(0.45, "#c8354e");
    rb.addColorStop(1, "#8a1e36");
    x.fillStyle = rb;
    $stroke(x, "fillRect", -200, -19, 400, 38);
    x.fillStyle = "#f2cf7a";
    $stroke(x, "fillRect", -200, -21, 400, 3);
    $stroke(x, "fillRect", -200, 18, 400, 3);
    x.fillStyle = "rgba(255,255,255,0.25)";
    $stroke(x, "fillRect", -200, -14, 400, 5);
    x.restore();
    x.restore();
    const gold = x.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
    gold.addColorStop(0, "#f6dc8e");
    gold.addColorStop(0.35, "#c9933a");
    gold.addColorStop(0.65, "#f3d27a");
    gold.addColorStop(1, "#a8752a");
    x.strokeStyle = gold;
    x.lineWidth = 4;
    x.beginPath();
    x.roundRect(-w / 2 + 16, -h / 2 + 16, w - 32, h - 32, rr - 8);
    $stroke(x, "stroke");
    x.lineWidth = 1.5;
    x.beginPath();
    x.roundRect(-w / 2 + 25, -h / 2 + 25, w - 50, h - 50, rr - 12);
    $stroke(x, "stroke");
    for (const [sx, sy] of [[-1, 1], [1, 1]]) star4(x, sx * (w / 2 - 25), sy * (h / 2 - 25), 14, "#d9a64a");
    const cf = XG10_IMG.cflake;
    if (cf) {
      const fh = 150, fw = cf.width * fh / cf.height;
      x.save();
      x.translate(-w / 2 + 34, -h / 2 + 28);
      x.rotate(-0.22);
      x.shadowColor = "rgba(40,20,10,0.35)";
      x.shadowBlur = 10;
      x.shadowOffsetY = 4;
      $stroke(x, "drawImage", cf, -fw / 2, -fh / 2, fw, fh);
      x.restore();
    }
    return xg10_cardC = c;
  }
  function xg10_girl(ctx, t, k, pk) {
    const por = xg10_portrait();
    if (!por || k <= 0) return;
    const h = XG10_GIRL.h, e = eo5(k), x = XG10_GIRL.x, y = H + 70 - h / 2 + (1 - e) * 820 + Math.sin(t * 2.2) * 7 - pk * 10, rot = 0.02 + Math.sin(t * 1.7) * 0.012;
    $part(ctx, "figure", x, y, GIRL.width * h / GIRL.height, h, () => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      const hh = h * por.k, ww = por.width * hh / por.height;
      $stroke(ctx, "drawImage", por, -ww / 2, -hh / 2, ww, hh);
      const w0 = GIRL.width * h / GIRL.height, fx = -w0 / 2 + FACE.x * w0, fy = -h / 2 + FACE.y * h, fr = FACE.s * h * 0.5;
      if (GIRL === xg10_defGirl) {
        const hat = xg10_hat(), hs = FACE.s * h * 2.1 / 244;
        ctx.save();
        ctx.translate(fx + fr * 0.05, fy - fr * 1.72);
        ctx.rotate(-0.16 + Math.sin(t * 2.2) * 0.015);
        ctx.scale(hs, hs);
        $stroke(ctx, "drawImage", hat, -hat.ox, -hat.oy);
        ctx.restore();
      }
      dbgBox(ctx, "face", "girl", fx - fr, fy - fr * 0.85, fx + fr, fy + fr * 1.05);
      ctx.restore();
    });
  }
  function xg10_hat() {
    if (xg10_hatC) return xg10_hatC;
    const c = mk(340, 300), x = c.getContext("2d");
    x.translate(150, 215);
    const cone = new Path2D();
    cone.moveTo(-104, 4);
    cone.bezierCurveTo(-98, -96, -30, -176, 64, -166);
    cone.bezierCurveTo(112, -160, 140, -122, 142, -74);
    cone.bezierCurveTo(118, -110, 84, -112, 70, -84);
    cone.bezierCurveTo(84, -50, 98, -18, 104, 4);
    cone.closePath();
    const rg = x.createRadialGradient(-30, -110, 10, 0, -60, 190);
    rg.addColorStop(0, "#ff7c86");
    rg.addColorStop(0.45, "#d9304a");
    rg.addColorStop(1, "#7a1028");
    x.fillStyle = rg;
    $stroke(x, "fill", cone);
    x.save();
    x.clip(cone);
    x.filter = "blur(8px)";
    x.strokeStyle = "rgba(90,0,20,0.55)";
    x.lineWidth = 16;
    x.beginPath();
    x.moveTo(-10, 0);
    x.bezierCurveTo(0, -60, 40, -110, 100, -120);
    $stroke(x, "stroke");
    x.strokeStyle = "rgba(255,200,200,0.5)";
    x.lineWidth = 10;
    x.beginPath();
    x.moveTo(-88, -10);
    x.bezierCurveTo(-80, -90, -30, -150, 50, -156);
    $stroke(x, "stroke");
    x.restore();
    const fluff = (fx, fy, fr) => {
      const gr = x.createRadialGradient(fx - fr * 0.3, fy - fr * 0.4, 1, fx, fy, fr);
      gr.addColorStop(0, "#ffffff");
      gr.addColorStop(0.6, "#eef2fb");
      gr.addColorStop(1, "#b4c0da");
      x.fillStyle = gr;
      x.beginPath();
      x.arc(fx, fy, fr, 0, 7);
      $stroke(x, "fill");
    };
    x.save();
    x.shadowColor = "rgba(40,20,60,0.35)";
    x.shadowBlur = 10;
    x.shadowOffsetY = 5;
    x.fillStyle = "#e8edf8";
    x.beginPath();
    x.roundRect(-122, -18, 244, 46, 23);
    $stroke(x, "fill");
    x.restore();
    for (let i = 0; i < 30; i++) {
      const v = R(i, 931), fx = -110 + v * 220, fy = 6 + Math.sin(v * Math.PI) * -4 + (R(i, 932) - 0.5) * 18;
      fluff(fx, fy, 13 + R(i, 933) * 11);
    }
    for (let i = 0; i < 14; i++) {
      const v = i / 13, fx = -106 + v * 212, fy = 0 + (R(i, 934) - 0.5) * 10;
      fluff(fx, fy, 15 + R(i, 935) * 6);
    }
    x.save();
    x.shadowColor = "rgba(40,20,60,0.35)";
    x.shadowBlur = 8;
    x.shadowOffsetY = 4;
    fluff(140, -72, 30);
    x.restore();
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * 6.28;
      fluff(140 + Math.cos(a) * 14, -72 + Math.sin(a) * 14, 15);
    }
    fluff(136, -78, 16);
    c.ox = 150;
    c.oy = 215;
    return xg10_hatC = c;
  }
  function xg10_portrait() {
    if (!GIRL) return null;
    if (xg10_por && xg10_porSrc === GIRL) return xg10_por;
    xg10_porSrc = GIRL;
    const h = XG10_GIRL.h, w = Math.ceil(GIRL.width * h / GIRL.height), pad = 16, c = mk(w + pad * 2, h + pad * 2), x = c.getContext("2d");
    outlineV2(x, GIRL_SIL || GIRL, c.width / 2, c.height / 2, h, 0, "#8fd8ff", 9);
    outlineV2(x, GIRL_SIL || GIRL, c.width / 2, c.height / 2, h, 0, "#ffffff", 4, 10);
    drawImg(x, GIRL, c.width / 2, c.height / 2, h, 0);
    c.k = c.height / h;
    return xg10_por = c;
  }
  function xg10_burst(ctx, t, cx, cy, front) {
    const q = t - XG10_T.boom;
    if (q < 0) return;
    $part(ctx, "flakes", CX, CY, W, H, () => {
      for (let i = 0; i < 64; i++) {
        const big = i % 5 === 0;
        if (front !== (i % 7 === 3)) continue;
        const a = R(i, 881) * Math.PI * 2, D = 300 + R(i, 882) * 1200, out = D * (1 - Math.exp(-q * 3.2)), sp = 45 + R(i, 883) * 70;
        let x = cx + Math.cos(a) * out * 1.25 + Math.sin(q * 0.9 + i) * 30 * Math.min(1, q), y = cy + Math.sin(a) * out * 0.85 + Math.max(0, q - 0.4) * sp;
        if (y > H + 120) y = (y - H - 120) % (H + 240) - 120;
        const s = (big ? 120 + R(i, 884) * 80 : 30 + R(i, 885) * 64) * (0.4 + 0.6 * eo(Math.min(1, q * 3))), v = big ? 3 : i % 3;
        ctx.save();
        ctx.globalAlpha = (big ? 0.55 : 0.92) * Math.min(1, q * 6);
        ctx.translate(x, y);
        ctx.rotate(R(i, 886) * 6 + q * (R(i, 887) - 0.5) * 2.4);
        $stroke(ctx, "drawImage", xg10_flake(v), -s / 2, -s / 2, s, s);
        ctx.restore();
      }
    });
    if (q < 1.4 - 1e-9) $part(ctx, "confetti", CX, CY, W, H, () => {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const dot = tintDot("#dff4ff");
      for (let i = 0; i < 110; i++) {
        const a = R(i, 891) * 6.283, v = 500 + R(i, 892) * 1500, d = v * (1 - Math.exp(-q * 2.6)) / 2.6, s = (6 + R(i, 893) * 14) * (1 - q / 1.4);
        ctx.globalAlpha = 1 - q / 1.4;
        $stroke(ctx, "drawImage", dot, cx + Math.cos(a) * d - s, cy + Math.sin(a) * d * 0.8 + q * q * 80 - s, s * 2, s * 2);
      }
      ctx.restore();
    });
  }
  function xg10_flake(v) {
    if (xg10_flakeC[v]) return xg10_flakeC[v];
    const S = 160, c = mk(S, S), x = c.getContext("2d");
    x.translate(S / 2, S / 2);
    x.lineCap = "round";
    if (v === 3) x.filter = "blur(5px)";
    const arms = (lw, col) => {
      x.strokeStyle = col;
      x.lineWidth = lw;
      for (let i = 0; i < 6; i++) {
        x.save();
        x.rotate(i * Math.PI / 3);
        x.beginPath();
        x.moveTo(0, 0);
        x.lineTo(0, -62);
        const br = v === 1 ? [[0.3, 20], [0.55, 16], [0.78, 10]] : v === 2 ? [[0.42, 26], [0.7, 12]] : [[0.35, 18], [0.62, 14], [0.84, 7]];
        for (const [p, l] of br) {
          x.moveTo(0, -62 * p);
          x.lineTo(-l * 0.8, -62 * p - l);
          x.moveTo(0, -62 * p);
          x.lineTo(l * 0.8, -62 * p - l);
        }
        $stroke(x, "stroke");
        x.restore();
      }
    };
    x.shadowColor = "rgba(150,215,255,0.95)";
    x.shadowBlur = 12;
    arms(9, "rgba(190,230,255,0.9)");
    x.shadowBlur = 0;
    arms(4, "#ffffff");
    x.fillStyle = "#ffffff";
    x.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2;
      x.lineTo(Math.cos(a) * 11, Math.sin(a) * 11);
    }
    $stroke(x, "fill");
    return xg10_flakeC[v] = c;
  }
  function xg10_crack() {
    if (xg10_crackC) return xg10_crackC;
    const S = 1600, c = mk(S, S), x = c.getContext("2d");
    x.translate(S / 2, S / 2);
    x.lineCap = "round";
    x.lineJoin = "miter";
    const segs = [], N = 13, rays = [];
    for (let i = 0; i < N; i++) {
      let a = i / N * Math.PI * 2 + (R(i, 821) - 0.5) * 0.3, rr = 330;
      const L = 520 + R(i, 822) * 260, pts = [[Math.cos(a) * rr, Math.sin(a) * rr, rr]];
      while (rr < L) {
        rr += 70 + R(i * 9 + pts.length, 823) * 90;
        a += (R(i * 9 + pts.length, 824) - 0.5) * 0.16;
        pts.push([Math.cos(a) * rr, Math.sin(a) * rr, rr]);
      }
      for (let k = 1; k < pts.length; k++) segs.push([pts[k - 1][0], pts[k - 1][1], pts[k][0], pts[k][1], 4.5 - k * 0.6]);
      rays.push(pts);
      for (let k = 1; k < pts.length - 1; k++) for (const sd of [-1, 1]) {
        if (R(i * 31 + k, 825 + sd) < 0.45) continue;
        const ang = Math.atan2(pts[k][1], pts[k][0]) + sd * Math.PI / 3, l = 22 + R(i + k, 827) * 36;
        segs.push([pts[k][0], pts[k][1], pts[k][0] + Math.cos(ang) * l, pts[k][1] + Math.sin(ang) * l, 2]);
      }
    }
    for (const ring of [400, 500, 620]) for (let i = 0; i < N; i++) {
      if (R(i, ring) < 0.35) continue;
      const A = rays[i], B = rays[(i + 1) % N], pa = A.find((q) => q[2] >= ring), pb = B.find((q) => q[2] >= ring);
      if (!pa || !pb) continue;
      const mx = (pa[0] + pb[0]) / 2 * 0.94, my = (pa[1] + pb[1]) / 2 * 0.94;
      segs.push([pa[0], pa[1], mx, my, 2.4]);
      segs.push([mx, my, pb[0], pb[1], 2.4]);
    }
    x.shadowColor = "rgba(140,210,255,1)";
    x.shadowBlur = 16;
    x.strokeStyle = "rgba(170,225,255,0.75)";
    for (const [a, b, cc, d, w] of segs) {
      x.lineWidth = w * 2.4;
      x.beginPath();
      x.moveTo(a, b);
      x.lineTo(cc, d);
      $stroke(x, "stroke");
    }
    x.shadowBlur = 0;
    x.strokeStyle = "#ffffff";
    for (const [a, b, cc, d, w] of segs) {
      x.lineWidth = Math.max(1.2, w * 0.7);
      x.beginPath();
      x.moveTo(a, b);
      x.lineTo(cc, d);
      $stroke(x, "stroke");
    }
    return xg10_crackC = c;
  }
  function xg10_puffs(ctx, t, x, gy, r) {
    const dot = glowDot();
    ctx.save();
    XG10_T.hits.forEach((h, j) => {
      const q = (t - h) / 0.75;
      if (q < 0 || q > 1) return;
      const amp = [1, 0.55, 0.3][j];
      ringBurst(ctx, x, gy - 6, t - h, { r0: r * 0.8, r1: 420 * amp, sq: 0.14, dur: 0.5, col: "rgba(225,240,255,0.85)", w: 26 * amp, rot: 0 });
      $part(ctx, "confetti", x, gy, r * 4, r * 1.5, () => {
        for (let i = 0; i < 34; i++) {
          const s = i % 2 ? 1 : -1, d = (r * 0.75 + R(i + j * 50, 871) * r * 0.9 * amp) * eo(q), px = x + s * d, py = gy - 10 - Math.sin(Math.min(1, q * 1.3) * Math.PI) * (20 + R(i, 872) * 110) * amp - q * 10, sz = (16 + R(i, 873) * 40) * (0.6 + amp * 0.5);
          ctx.globalAlpha = (1 - q) * 0.8;
          $stroke(ctx, "drawImage", dot, px - sz, py - sz, sz * 2, sz * 2);
        }
      });
    });
    ctx.restore();
  }
  function xg10_drawGlobe(ctx, t, o) {
    const r = o.r, cs = r / XG10_CR, cy = -XG10_BASE * r;
    ctx.save();
    ctx.translate(o.x, o.gy + o.dy);
    ctx.rotate(o.rot);
    ctx.scale(o.sx, o.sy);
    $part(ctx, "globe", 0, (cy - r) / 2, r * 2, r - cy, () => {
      ctx.save();
      ctx.translate(0, cy);
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, 7);
      ctx.clip();
      const sc = xg10_innerScene(), m = 1.05;
      $stroke(ctx, "drawImage", sc, -r * m, -r * m * 0.98, r * 2 * m, r * 2 * m);
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, 7);
      ctx.arc(0, 0, r * 0.84, 0, 7, true);
      ctx.clip();
      ctx.globalAlpha = 0.9;
      $stroke(ctx, "drawImage", sc, -r * 0.94, -r * 0.9, r * 1.88, r * 1.88);
      ctx.restore();
      $part(ctx, "lights", 0, 0, r * 2, r * 2, () => {
        const lights = 0.65 + 0.35 * Math.sin(t * 2.3);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.scale(cs * m, cs * m);
        XG10_LIGHTS.forEach(([lx, ly], i) => {
          const tw = 0.45 + 0.55 * Math.abs(Math.sin(t * (1.6 + R(i, 861) * 2.2) + i));
          ctx.globalAlpha = tw * lights;
          $stroke(ctx, "drawImage", tintDot(["#ffd98a", "#ff9aa8", "#fff4d0", "#a8e4ff"][i % 4]), lx - 13, ly - 13 + 4, 26, 26);
        });
        ctx.restore();
      });
      $part(ctx, "globeSnow", 0, 0, r * 2, r * 2, () => {
        xg10_innerSnow(ctx, t, r);
        const sa = sstep(clamp(xg10_storm(t) - 0.15));
        if (sa > 0.02) {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.globalAlpha = 0.22 * sa;
          ctx.rotate(xg10_E(t) * 0.8);
          $stroke(ctx, "drawImage", glowDot(), -r * 0.9, -r * 0.75, r * 1.8, r * 1.5);
          ctx.restore();
        }
      });
      if (o.glow > 0) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const gr = ctx.createRadialGradient(0, r * 0.1, 0, 0, 0, r);
        gr.addColorStop(0, `rgba(235,250,255,${0.9 * o.glow})`);
        gr.addColorStop(0.5, `rgba(170,225,255,${0.45 * o.glow})`);
        gr.addColorStop(1, `rgba(140,200,255,${0.25 * o.glow})`);
        ctx.fillStyle = gr;
        $stroke(ctx, "fillRect", -r, -r, r * 2, r * 2);
        ctx.restore();
      }
      if (o.lit > 0) {
        const ph = t * 0.28 % 1, bx = -1.6 * r + ph * 3.2 * r, bd = xg10_band();
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = 0.22 * o.lit;
        ctx.rotate(0.55);
        $stroke(ctx, "drawImage", bd, bx - 120 * cs * 1.4, -450 * cs * 1.2, 240 * cs * 1.4, 900 * cs * 1.2);
        ctx.restore();
      }
      const cg = ctx.createLinearGradient(0, r * 0.2, 0, r);
      cg.addColorStop(0, "rgba(40,70,140,0)");
      cg.addColorStop(1, "rgba(40,70,140,0.35)");
      ctx.fillStyle = cg;
      $stroke(ctx, "fillRect", -r, 0, r * 2, r);
      ctx.restore();
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const cu = xg10_caustic();
      ctx.globalAlpha = 0.55 + 0.25 * Math.sin(t * 3.1) + (o.glow || 0) * 0.4;
      $stroke(ctx, "drawImage", cu, -r * 0.62, r * 0.47, r * 1.24, r * 0.33);
      ctx.globalAlpha = 0.3 + 0.2 * Math.sin(t * 2.3 + 1);
      ctx.save();
      ctx.scale(-1, 1);
      $stroke(ctx, "drawImage", cu, -r * 0.55, r * 0.5, r * 1.1, r * 0.29);
      ctx.restore();
      ctx.restore();
      const gl = xg10_glass(), gp = 30 * cs;
      $stroke(ctx, "drawImage", gl, -r - gp, -r - gp, r * 2 + gp * 2, r * 2 + gp * 2);
      if (o.glow > 0) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = clamp(o.glow);
        $stroke(ctx, "drawImage", gl, -r - gp, -r - gp, r * 2 + gp * 2, r * 2 + gp * 2);
        ctx.restore();
      }
      ctx.restore();
      const bs = xg10_base();
      $stroke(ctx, "drawImage", bs, -bs.ox * cs, cy - bs.oy * cs, bs.width * cs, bs.height * cs);
    });
    const nk = o.nk ?? 1;
    if (nk > 0) {
      const s = r / XG10_A.r, Pl = XG10_PLATE, pw = Pl.w * XG10_A.r - 44, ph = Pl.h * XG10_A.r - 26;
      $part(ctx, "byline", 0, cy + Pl.y * r, pw * s, ph * s, () => {
        ctx.save();
        ctx.translate(0, cy + Pl.y * r);
        ctx.scale(s, s);
        const fam = nwFont(10).replace(/^900 10px /, "");
        if (nk < 1) {
          ctx.beginPath();
          ctx.rect(-pw / 2 - 10, -ph, (pw + 20) * nk, ph * 2);
          ctx.clip();
        }
        ctx.font = `900 52px ${fam}`;
        const nw1 = ctx.measureText(P.name).width, npx = Math.min(52, Math.floor(52 * pw / Math.max(1, nw1)));
        if (npx >= 28) {
          ctx.font = `900 ${npx}px ${fam}`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillStyle = "rgba(255,250,225,0.75)";
          $stroke(ctx, "fillText", P.name, 0, 4);
          ctx.fillStyle = "#4a2a0c";
          $stroke(ctx, "fillText", P.name, 0, 2);
        } else {
          drawMsg(ctx, P.name, 0, 2, pw, ph, { max: 52, min: 20, fam, weight: 900, gap: 1.1, fill: "rgba(255,250,225,0.75)", box: false });
          drawMsg(ctx, P.name, 0, 0, pw, ph, { max: 52, min: 20, fam, weight: 900, gap: 1.1, fill: "#4a2a0c", box: false });
        }
        if (nk >= 1) dbgBox(ctx, "text", "name", -pw / 2, -ph / 2, pw / 2, ph / 2);
        ctx.restore();
        if (nk < 1) {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          const hx = (-pw / 2 + pw * nk) * s, hy = cy + Pl.y * r;
          $stroke(ctx, "drawImage", tintDot("#fff2c0"), hx - 40, hy - 40, 80, 80);
          star4(ctx, hx, hy, 34, "#ffffff", 0.9);
          ctx.restore();
        }
        const sw = (t - XG10_T.name1) / 2.6 % 1;
        if (t > XG10_T.name1 && sw < 0.35) {
          const q = sw / 0.35, hx = (-0.5 + q) * Pl.w * r;
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.globalAlpha = Math.sin(q * Math.PI) * 0.7;
          $stroke(ctx, "drawImage", tintDot("#fff0c0"), hx - 30, cy + Pl.y * r - 30, 60, 60);
          ctx.restore();
        }
      });
    }
    ctx.restore();
  }
  function xg10_base() {
    if (xg10_baseC) return xg10_baseC;
    const u = XG10_CR, pad = 40, top = 0.6 * u, c = mk(Math.ceil(1.9 * u + pad * 2), Math.ceil((XG10_BASE - 0.6) * u + pad * 2)), x = c.getContext("2d");
    x.translate(c.width / 2, pad - top);
    const metal = (y0, y1, dark) => {
      const g2 = x.createLinearGradient(0, y0, 0, y1);
      g2.addColorStop(0, "#fff3c8");
      g2.addColorStop(0.22, "#f1c868");
      g2.addColorStop(0.5, dark ? "#7a4c14" : "#9a6420");
      g2.addColorStop(0.72, "#e9b85a");
      g2.addColorStop(1, "#6a4012");
      return g2;
    };
    const cyl = (w, a) => {
      const g2 = x.createLinearGradient(-w, 0, w, 0);
      g2.addColorStop(0, `rgba(10,4,20,${a})`);
      g2.addColorStop(0.3, "rgba(10,4,20,0)");
      g2.addColorStop(0.42, "rgba(255,240,220,0.1)");
      g2.addColorStop(0.7, "rgba(10,4,20,0)");
      g2.addColorStop(1, `rgba(10,4,20,${a})`);
      return g2;
    };
    const body = new Path2D();
    body.moveTo(-0.77 * u, 0.7 * u);
    body.bezierCurveTo(-0.86 * u, 0.86 * u, -0.86 * u, 1.08 * u, -0.79 * u, 1.22 * u);
    body.lineTo(0.79 * u, 1.22 * u);
    body.bezierCurveTo(0.86 * u, 1.08 * u, 0.86 * u, 0.86 * u, 0.77 * u, 0.7 * u);
    body.closePath();
    const wd = x.createLinearGradient(-0.86 * u, 0, 0.86 * u, 0);
    wd.addColorStop(0, "#2a120a");
    wd.addColorStop(0.16, "#61331c");
    wd.addColorStop(0.34, "#a8653a");
    wd.addColorStop(0.46, "#8e522e");
    wd.addColorStop(0.72, "#5a2f1a");
    wd.addColorStop(1, "#22100a");
    x.fillStyle = wd;
    $stroke(x, "fill", body);
    x.save();
    x.clip(body);
    for (let i = 0; i < 70; i++) {
      const y0 = 0.7 * u + R(i, 801) * 0.55 * u, amp = 3 + R(i, 802) * 7, f = 40 + R(i, 803) * 90, ph2 = R(i, 804) * 6;
      x.strokeStyle = i % 3 ? `rgba(40,14,4,${0.1 + R(i, 805) * 0.16})` : `rgba(255,200,150,${0.05 + R(i, 805) * 0.06})`;
      x.lineWidth = 0.6 + R(i, 806) * 2;
      x.beginPath();
      for (let xx = -0.9 * u; xx <= 0.9 * u; xx += 8) {
        const yy = y0 + amp * Math.sin(xx / f + ph2) + 4 * Math.sin(xx / 17 + i);
        xx > -0.9 * u ? x.lineTo(xx, yy) : x.moveTo(xx, yy);
      }
      $stroke(x, "stroke");
    }
    for (let i = 0; i < 3; i++) {
      const kx = (R(i, 807) * 2 - 1) * 0.6 * u, ky = 0.8 * u + R(i, 808) * 0.35 * u;
      x.strokeStyle = "rgba(40,14,4,0.35)";
      x.lineWidth = 1.5;
      for (let k = 1; k < 4; k++) {
        x.beginPath();
        x.ellipse(kx, ky, k * 7, k * 3, 0, 0, 7);
        $stroke(x, "stroke");
      }
    }
    const vs = x.createLinearGradient(0, 0.68 * u, 0, 1.22 * u);
    vs.addColorStop(0, "rgba(0,0,0,0.55)");
    vs.addColorStop(0.18, "rgba(0,0,0,0)");
    vs.addColorStop(0.5, "rgba(255,220,180,0.06)");
    vs.addColorStop(1, "rgba(0,0,0,0.35)");
    x.fillStyle = vs;
    $stroke(x, "fillRect", -u, 0.6 * u, 2 * u, 0.7 * u);
    x.filter = "blur(10px)";
    x.fillStyle = "rgba(255,230,200,0.22)";
    $stroke(x, "fillRect", -0.42 * u, 0.72 * u, 0.12 * u, 0.48 * u);
    x.filter = "none";
    x.restore();
    x.save();
    x.beginPath();
    x.moveTo(-0.79 * u, 0.64 * u);
    x.quadraticCurveTo(0, 0.6 * u, 0.79 * u, 0.64 * u);
    x.lineTo(0.8 * u, 0.74 * u);
    x.quadraticCurveTo(0, 0.79 * u, -0.8 * u, 0.74 * u);
    x.closePath();
    x.fillStyle = metal(0.6 * u, 0.79 * u);
    $stroke(x, "fill");
    x.fillStyle = cyl(0.8 * u, 0.55);
    $stroke(x, "fill");
    x.strokeStyle = "rgba(70,40,10,0.8)";
    x.lineWidth = 2;
    $stroke(x, "stroke");
    x.restore();
    for (let i = 0; i <= 22; i++) {
      const v = i / 22 * 2 - 1, bx = v * 0.74 * u, by = 0.69 * u + 0.03 * u * (1 - v * v);
      const gr = x.createRadialGradient(bx - 2, by - 2, 0.5, bx, by, 6);
      gr.addColorStop(0, "#fffbe6");
      gr.addColorStop(0.5, "#e2b050");
      gr.addColorStop(1, "#6a4012");
      x.fillStyle = gr;
      x.beginPath();
      x.arc(bx, by, 5.5, 0, 7);
      $stroke(x, "fill");
    }
    x.fillStyle = metal(1.2 * u, 1.26 * u, true);
    x.beginPath();
    x.roundRect(-0.83 * u, 1.2 * u, 1.66 * u, 0.06 * u, 4);
    $stroke(x, "fill");
    x.fillStyle = cyl(0.83 * u, 0.5);
    $stroke(x, "fill");
    const pl = x.createLinearGradient(0, 1.26 * u, 0, XG10_BASE * u);
    pl.addColorStop(0, "#6e3a20");
    pl.addColorStop(0.4, "#4a2414");
    pl.addColorStop(1, "#2a120a");
    x.fillStyle = pl;
    x.beginPath();
    x.roundRect(-0.9 * u, 1.26 * u, 1.8 * u, (XG10_BASE - 1.26) * u, [2, 2, 10, 10]);
    $stroke(x, "fill");
    x.fillStyle = cyl(0.9 * u, 0.6);
    $stroke(x, "fill");
    x.fillStyle = "rgba(255,210,160,0.35)";
    $stroke(x, "fillRect", -0.88 * u, 1.265 * u, 1.76 * u, 2);
    const P2 = XG10_PLATE, pw = P2.w * u, ph = P2.h * u, py = P2.y * u;
    x.save();
    x.shadowColor = "rgba(0,0,0,0.5)";
    x.shadowBlur = 10;
    x.shadowOffsetY = 4;
    x.fillStyle = metal(py - ph / 2, py + ph / 2);
    x.beginPath();
    x.roundRect(-pw / 2, py - ph / 2, pw, ph, 12);
    $stroke(x, "fill");
    x.restore();
    x.fillStyle = cyl(pw / 2, 0.35);
    x.beginPath();
    x.roundRect(-pw / 2, py - ph / 2, pw, ph, 12);
    $stroke(x, "fill");
    x.strokeStyle = "#5a3610";
    x.lineWidth = 2;
    $stroke(x, "stroke");
    const inner = x.createLinearGradient(0, py - ph / 2, 0, py + ph / 2);
    inner.addColorStop(0, "#c99a44");
    inner.addColorStop(0.5, "#e8c06a");
    inner.addColorStop(1, "#f7dc94");
    x.fillStyle = inner;
    x.beginPath();
    x.roundRect(-pw / 2 + 12, py - ph / 2 + 10, pw - 24, ph - 20, 7);
    $stroke(x, "fill");
    x.strokeStyle = "rgba(90,54,16,0.7)";
    x.lineWidth = 1.5;
    $stroke(x, "stroke");
    x.strokeStyle = "rgba(255,248,220,0.6)";
    x.beginPath();
    x.moveTo(-pw / 2 + 18, py + ph / 2 - 9);
    x.lineTo(pw / 2 - 18, py + ph / 2 - 9);
    $stroke(x, "stroke");
    for (const [sx2, sy2] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const px = sx2 * (pw / 2 - 6.5), qy = py + sy2 * (ph / 2 - 6.5);
      x.fillStyle = "#6a4012";
      x.beginPath();
      x.arc(px, qy, 3.2, 0, 7);
      $stroke(x, "fill");
      x.fillStyle = "#fff2c0";
      x.beginPath();
      x.arc(px - 0.8, qy - 0.8, 1.2, 0, 7);
      $stroke(x, "fill");
    }
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) {
      const bx = s * (0.86 * u - i * 13), by = 1.26 * u - 3 + i * 0.6, br = 15 - i * 2;
      const gr = x.createRadialGradient(bx - 3, by - 5, 1, bx, by, br);
      gr.addColorStop(0, "#ffffff");
      gr.addColorStop(0.7, "#e2eaff");
      gr.addColorStop(1, "rgba(170,185,230,0.9)");
      x.fillStyle = gr;
      x.beginPath();
      x.ellipse(bx, by, br * 1.4, br * 0.7, 0, Math.PI, 0);
      $stroke(x, "fill");
    }
    c.ox = c.width / 2;
    c.oy = pad - top;
    return xg10_baseC = c;
  }
  function xg10_glass() {
    if (xg10_glassC) return xg10_glassC;
    const r = XG10_CR, P_ = 30, c = mk(r * 2 + P_ * 2, r * 2 + P_ * 2), x = c.getContext("2d");
    x.translate(r + P_, r + P_);
    const fr = x.createRadialGradient(-r * 0.1, -r * 0.12, r * 0.2, 0, 0, r);
    fr.addColorStop(0, "rgba(200,230,255,0)");
    fr.addColorStop(0.7, "rgba(200,230,255,0.04)");
    fr.addColorStop(0.88, "rgba(205,232,255,0.14)");
    fr.addColorStop(0.96, "rgba(225,242,255,0.36)");
    fr.addColorStop(1, "rgba(255,255,255,0.7)");
    x.fillStyle = fr;
    x.beginPath();
    x.arc(0, 0, r, 0, 7);
    $stroke(x, "fill");
    x.strokeStyle = "rgba(20,30,80,0.28)";
    x.lineWidth = 10;
    x.beginPath();
    x.arc(0, 0, r - 9, 0, 7);
    $stroke(x, "stroke");
    x.strokeStyle = "rgba(255,255,255,0.75)";
    x.lineWidth = 2.5;
    x.beginPath();
    x.arc(0, 0, r - 1.5, 0, 7);
    $stroke(x, "stroke");
    x.save();
    x.filter = "blur(7px)";
    x.beginPath();
    x.arc(0, 0, r * 0.93, 0, 7);
    x.arc(r * 0.07, r * 0.09, r * 0.9, 0, 7, true);
    const hl = x.createLinearGradient(-r * 0.8, -r * 0.8, r * 0.2, r * 0.2);
    hl.addColorStop(0, "rgba(255,255,255,0.85)");
    hl.addColorStop(0.45, "rgba(255,255,255,0.35)");
    hl.addColorStop(0.7, "rgba(255,255,255,0)");
    x.fillStyle = hl;
    $stroke(x, "fill", "evenodd");
    x.filter = "blur(5px)";
    x.save();
    x.translate(-r * 0.42, -r * 0.5);
    x.rotate(-0.72);
    x.fillStyle = "rgba(255,255,255,0.6)";
    x.beginPath();
    x.ellipse(0, 0, r * 0.2, r * 0.065, 0, 0, 7);
    $stroke(x, "fill");
    x.restore();
    x.save();
    x.translate(-r * 0.25, -r * 0.66);
    x.rotate(-0.36);
    x.fillStyle = "rgba(255,255,255,0.42)";
    x.beginPath();
    x.ellipse(0, 0, r * 0.11, r * 0.04, 0, 0, 7);
    $stroke(x, "fill");
    x.restore();
    x.filter = "blur(2px)";
    x.strokeStyle = "rgba(255,255,255,0.45)";
    x.lineWidth = 6;
    x.lineCap = "round";
    x.beginPath();
    x.arc(0, 0, r * 0.9, 0.25, 0.95);
    $stroke(x, "stroke");
    x.strokeStyle = "rgba(255,214,170,0.55)";
    x.lineWidth = 5;
    x.beginPath();
    x.arc(0, 0, r * 0.965, -0.55, 0.15);
    $stroke(x, "stroke");
    x.strokeStyle = "rgba(160,210,255,0.5)";
    x.lineWidth = 4;
    x.beginPath();
    x.arc(0, 0, r * 0.965, 2.3, 3.2);
    $stroke(x, "stroke");
    x.restore();
    x.fillStyle = "#ffffff";
    x.globalAlpha = 0.95;
    x.beginPath();
    x.arc(-r * 0.53, -r * 0.47, 5, 0, 7);
    $stroke(x, "fill");
    x.globalAlpha = 1;
    star4(x, -r * 0.53, -r * 0.47, 26, "rgba(255,255,255,0.9)", 0.9);
    return xg10_glassC = c;
  }
  function xg10_caustic() {
    if (xg10_causC) return xg10_causC;
    const c = mk(520, 140), x = c.getContext("2d");
    x.translate(260, 70);
    x.save();
    x.scale(1, 0.26);
    const gr = x.createRadialGradient(0, 0, 0, 0, 0, 250);
    gr.addColorStop(0, "rgba(255,250,225,0.75)");
    gr.addColorStop(0.5, "rgba(190,235,255,0.32)");
    gr.addColorStop(1, "rgba(160,220,255,0)");
    x.fillStyle = gr;
    x.beginPath();
    x.arc(0, 0, 250, 0, 7);
    $stroke(x, "fill");
    x.restore();
    x.filter = "blur(1.5px)";
    x.strokeStyle = "rgba(255,255,255,0.75)";
    x.lineWidth = 2.4;
    for (let i = 0; i < 14; i++) {
      const a0 = R(i, 791) * 6.28, rx = 60 + R(i, 792) * 170;
      x.beginPath();
      for (let k = 0; k <= 16; k++) {
        const a = a0 + k * 0.16, px = Math.cos(a) * rx * (0.8 + 0.2 * Math.sin(k * 1.7 + i)), py = Math.sin(a) * rx * 0.24 * (0.8 + 0.25 * Math.cos(k * 1.3));
        k ? x.lineTo(px, py) : x.moveTo(px, py);
      }
      $stroke(x, "stroke");
    }
    return xg10_causC = c;
  }
  function xg10_band() {
    if (xg10_bandC) return xg10_bandC;
    const c = mk(240, 900), x = c.getContext("2d"), gr = x.createLinearGradient(0, 0, 240, 0);
    gr.addColorStop(0, "rgba(255,255,255,0)");
    gr.addColorStop(0.42, "rgba(255,255,255,0.5)");
    gr.addColorStop(0.5, "rgba(255,255,255,0.9)");
    gr.addColorStop(0.58, "rgba(255,255,255,0.5)");
    gr.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = gr;
    $stroke(x, "fillRect", 0, 0, 240, 900);
    x.globalCompositeOperation = "destination-in";
    const v = x.createLinearGradient(0, 0, 0, 900);
    v.addColorStop(0, "rgba(0,0,0,0)");
    v.addColorStop(0.3, "#000");
    v.addColorStop(0.7, "#000");
    v.addColorStop(1, "rgba(0,0,0,0)");
    x.fillStyle = v;
    $stroke(x, "fillRect", 0, 0, 240, 900);
    return xg10_bandC = c;
  }
  function xg10_innerSnow(ctx, t, r) {
    const p = xg10_storm(t), E = xg10_E(t), a = sstep(clamp(p * 1.15)), vort = clamp(p - 1), dot = glowDot(), k = r / XG10_CR, n = 130 + Math.round(190 * a);
    for (let i = 0; i < n; i++) {
      const d = R(i, 851), v = 0.03 + d * 0.05, bx = (R(i, 852) * 2 - 1) * 0.88 + Math.sin(t * 0.7 + i) * 0.02, by = -0.95 + (R(i, 853) * 1.55 + t * v) % 1.55;
      const ang = R(i, 854) * 6.283 + E * (1.5 + R(i, 855) * 2.3), rad = (0.18 + R(i, 856) * 0.68) * (1 - vort * 0.45), sx = Math.cos(ang) * rad, sy = Math.sin(ang) * rad * 0.85 - 0.08 + Math.sin(E * 2 + i) * 0.05 * a;
      const x = mixv(bx, sx, a), y = mixv(by, sy, a);
      if (x * x + y * y > 0.88) continue;
      let al = (i >= 130 ? a : 1) * (0.55 + d * 0.45);
      if (a < 0.5) al *= clamp((0.6 - by) / 0.25) * clamp((by + 0.95) / 0.12);
      if (al <= 0.02) continue;
      const s = (2.4 + d * 5 + (i % 9 === 0 ? 5 * a : 0)) * k * (1 + vort * 0.4 + a * 0.7);
      ctx.globalAlpha = al;
      $stroke(ctx, "drawImage", dot, x * r - s, y * r - s, s * 2, s * 2);
      if (a > 0.3 && i % 2 === 0) {
        const a2 = ang - 0.16, x2 = mixv(bx, Math.cos(a2) * rad, a), y2 = mixv(by, Math.sin(a2) * rad * 0.85 - 0.08 + Math.sin(E * 2 + i) * 0.05 * a, a), s2 = s * 0.8;
        ctx.globalAlpha = al * 0.45 * a;
        $stroke(ctx, "drawImage", dot, x2 * r - s2, y2 * r - s2, s2 * 2, s2 * 2);
      }
    }
    ctx.globalAlpha = 1;
  }
  function xg10_innerScene() {
    if (xg10_inner) return xg10_inner;
    const S = XG10_CR * 2, c = mk(S, S), x = c.getContext("2d");
    x.translate(XG10_CR, XG10_CR);
    const sk = x.createLinearGradient(0, -400, 0, 200);
    sk.addColorStop(0, "#0f1f52");
    sk.addColorStop(0.45, "#26468a");
    sk.addColorStop(0.8, "#6f97cc");
    sk.addColorStop(1, "#b9d2ee");
    x.fillStyle = sk;
    $stroke(x, "fillRect", -400, -400, 800, 800);
    const glow = (gx, gy, r, col, a) => {
      const gr = x.createRadialGradient(gx, gy, 0, gx, gy, r);
      gr.addColorStop(0, col.replace("A", a));
      gr.addColorStop(1, col.replace("A", 0));
      x.fillStyle = gr;
      $stroke(x, "fillRect", gx - r, gy - r, r * 2, r * 2);
    };
    for (let i = 0; i < 60; i++) {
      x.globalAlpha = 0.3 + R(i, 771) * 0.6;
      x.fillStyle = "#fff";
      x.beginPath();
      x.arc((R(i, 772) * 2 - 1) * 380, -380 + R(i, 773) * 360, 0.8 + R(i, 774) * 1.6, 0, 7);
      $stroke(x, "fill");
    }
    x.globalAlpha = 1;
    glow(-200, -215, 130, "rgba(255,240,210,A)", 0.5);
    x.fillStyle = "#fff4dc";
    x.beginPath();
    x.arc(-200, -215, 30, 0, 7);
    $stroke(x, "fill");
    const hill = (y0, amp, f, ph, top, bot) => {
      x.beginPath();
      x.moveTo(-410, 420);
      for (let xx = -410; xx <= 410; xx += 10) x.lineTo(xx, y0 - amp * Math.sin(xx / f + ph));
      x.lineTo(410, 420);
      x.closePath();
      const gr = x.createLinearGradient(0, y0 - amp, 0, y0 + 160);
      gr.addColorStop(0, top);
      gr.addColorStop(1, bot);
      x.fillStyle = gr;
      $stroke(x, "fill");
    };
    hill(70, 40, 120, 0.7, "#c9d4f2", "#7f8fc6");
    for (let i = 0; i < 16; i++) {
      const px = -360 + i * 48 + (R(i, 775) - 0.5) * 20, h = 50 + R(i, 776) * 50, base = 110 - 20 * Math.sin(px / 120 + 0.7) + 30;
      if (Math.abs(px) < 170) continue;
      const gr = x.createLinearGradient(0, base - h, 0, base);
      gr.addColorStop(0, "#4f7a9a");
      gr.addColorStop(1, "#2d4c70");
      x.fillStyle = gr;
      x.beginPath();
      x.moveTo(px, base - h);
      x.lineTo(px + h * 0.3, base);
      x.lineTo(px - h * 0.3, base);
      $stroke(x, "fill");
      x.fillStyle = "rgba(240,248,255,0.8)";
      x.beginPath();
      x.moveTo(px, base - h);
      x.lineTo(px + h * 0.1, base - h * 0.7);
      x.lineTo(px - h * 0.1, base - h * 0.72);
      $stroke(x, "fill");
    }
    hill(150, 22, 160, 2.2, "#f4f8ff", "#b8c8ea");
    glow(0, 40, 300, "rgba(255,214,150,A)", 0.55);
    const shadow = (sx, sy, w) => {
      x.save();
      x.translate(sx, sy);
      x.scale(1, 0.22);
      const gr = x.createRadialGradient(0, 0, 0, 0, 0, w);
      gr.addColorStop(0, "rgba(60,80,150,0.45)");
      gr.addColorStop(1, "rgba(60,80,150,0)");
      x.fillStyle = gr;
      $stroke(x, "fillRect", -w, -w, w * 2, w * 2);
      x.restore();
    };
    const img = (im, cx, by, h, rot = 0, flip = false) => {
      if (!im) return;
      const w = im.width * h / im.height;
      x.save();
      x.translate(cx, by);
      x.rotate(rot);
      if (flip) x.scale(-1, 1);
      $stroke(x, "drawImage", im, -w / 2, -h, w, h);
      x.restore();
    };
    shadow(0, 196, 200);
    img(XG10_IMG.tree, 0, 200, 450);
    if (!XG10_IMG.tree) {
      x.fillStyle = "#7fa880";
      x.beginPath();
      x.moveTo(0, -250);
      x.lineTo(150, 190);
      x.lineTo(-150, 190);
      $stroke(x, "fill");
    }
    for (const [bx, by, col] of XG10_BAUBLES) {
      const br = 11, gr = x.createRadialGradient(bx - br * 0.35, by - br * 0.4, 1, bx, by, br);
      gr.addColorStop(0, "#ffffff");
      gr.addColorStop(0.3, col);
      gr.addColorStop(1, "rgba(40,20,40,0.9)");
      x.fillStyle = gr;
      x.beginPath();
      x.arc(bx, by, br, 0, 7);
      $stroke(x, "fill");
      x.fillStyle = "rgba(255,240,200,0.5)";
      $stroke(x, "fillRect", bx - 3, by - br - 4, 6, 5);
    }
    img(XG10_IMG.star, 0, -232, 78);
    shadow(-150, 214, 80);
    img(XG10_IMG.gift, -150, 218, 104, -0.04);
    shadow(-78, 226, 56);
    img(XG10_IMG.gift, -84, 230, 66, 0.06, true);
    shadow(150, 214, 70);
    img(XG10_IMG.ginger, 148, 216, 118, 0.08);
    shadow(228, 230, 46);
    img(XG10_IMG.gift, 222, 234, 58, -0.08);
    x.beginPath();
    x.moveTo(-410, 420);
    x.lineTo(-410, 246);
    for (let xx = -410; xx <= 410; xx += 10) x.lineTo(xx, 236 - 14 * Math.sin(xx / 70 + 1) - 6 * Math.sin(xx / 23));
    x.lineTo(410, 420);
    x.closePath();
    const fg = x.createLinearGradient(0, 220, 0, 320);
    fg.addColorStop(0, "#ffffff");
    fg.addColorStop(0.4, "#dfe8fa");
    fg.addColorStop(1, "#a8b8e2");
    x.fillStyle = fg;
    $stroke(x, "fill");
    x.strokeStyle = "rgba(255,255,255,0.9)";
    x.lineWidth = 2;
    $stroke(x, "stroke");
    x.globalCompositeOperation = "lighter";
    for (let i = 0; i < 40; i++) {
      x.globalAlpha = 0.3 + R(i, 781) * 0.5;
      $stroke(x, "drawImage", glowDot(), (R(i, 782) * 2 - 1) * 330 - 3, 236 + R(i, 783) * 70 - 3, 6, 6);
    }
    return xg10_inner = c;
  }
  function xg10_shadow(ctx, x, gy, r, lift, a) {
    const k = clamp(1 - lift / 1500), w = r * 1.25 * (0.4 + 0.6 * k);
    ctx.save();
    ctx.translate(x, gy - 4);
    ctx.scale(1, 0.13);
    ctx.globalAlpha = a * (0.25 + 0.75 * k);
    const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, w);
    gr.addColorStop(0, "rgba(20,20,60,0.75)");
    gr.addColorStop(0.6, "rgba(30,30,80,0.35)");
    gr.addColorStop(1, "rgba(30,30,80,0)");
    ctx.fillStyle = gr;
    $stroke(ctx, "fillRect", -w, -w, w * 2, w * 2);
    ctx.restore();
  }
  function xg10_rays() {
    if (xg10_raysC) return xg10_raysC;
    const S = 1600, c = mk(S, S), x = c.getContext("2d");
    x.translate(S / 2, S / 2);
    x.filter = "blur(6px)";
    for (let i = 0; i < 28; i++) {
      const a = i / 28 * Math.PI * 2 + R(i, 811) * 0.08, w = 0.03 + R(i, 812) * 0.05, L = 560 + R(i, 813) * 220, gr = x.createRadialGradient(0, 0, 0, 0, 0, L);
      gr.addColorStop(0, "rgba(235,248,255,0.9)");
      gr.addColorStop(0.35, "rgba(180,225,255,0.4)");
      gr.addColorStop(1, "rgba(160,210,255,0)");
      x.fillStyle = gr;
      x.beginPath();
      x.moveTo(0, 0);
      x.lineTo(Math.cos(a - w) * L, Math.sin(a - w) * L);
      x.lineTo(Math.cos(a + w) * L, Math.sin(a + w) * L);
      x.closePath();
      $stroke(x, "fill");
    }
    return xg10_raysC = c;
  }
  function xg10_snowBg(ctx, t, a, n0, n1) {
    if (a <= 0) return;
    ctx.save();
    const dot = glowDot();
    for (let i = n0; i < n1; i++) {
      const d = R(i, 841), sp = 30 + d * 90, life = (H + 160) / sp, q = (t + R(i, 842) * life) % life, y = -80 + q * sp, x = (R(i, 843) * (W + 200) - 100 + Math.sin(t * (0.5 + d) + i) * (14 + d * 30) + t * 12) % (W + 100), s = 3 + d * d * 16;
      ctx.globalAlpha = a * (0.35 + 0.55 * (1 - d * 0.5));
      $stroke(ctx, "drawImage", dot, x - s, y - s, s * 2, s * 2);
    }
    ctx.restore();
  }
  function xg10_bg() {
    if (xg10_bgC) return xg10_bgC;
    const c = mk(W, H), x = c.getContext("2d");
    const sk = x.createLinearGradient(0, 0, 0, H);
    sk.addColorStop(0, "#080d2a");
    sk.addColorStop(0.42, "#18245a");
    sk.addColorStop(0.7, "#36407e");
    sk.addColorStop(0.78, "#5a5a92");
    sk.addColorStop(1, "#2a2a5c");
    x.fillStyle = sk;
    $stroke(x, "fillRect", 0, 0, W, H);
    const glow = (gx, gy, r, col, a) => {
      const gr = x.createRadialGradient(gx, gy, 0, gx, gy, r);
      gr.addColorStop(0, col.replace("A", a));
      gr.addColorStop(1, col.replace("A", 0));
      x.fillStyle = gr;
      $stroke(x, "fillRect", gx - r, gy - r, r * 2, r * 2);
    };
    glow(230, 150, 700, "rgba(150,170,255,A)", 0.22);
    glow(230, 150, 160, "rgba(255,246,220,A)", 0.55);
    x.fillStyle = "#fff6e0";
    x.beginPath();
    x.arc(230, 150, 44, 0, 7);
    $stroke(x, "fill");
    x.fillStyle = "rgba(220,210,190,0.35)";
    x.beginPath();
    x.arc(216, 140, 10, 0, 7);
    x.arc(244, 166, 7, 0, 7);
    $stroke(x, "fill");
    glow(700, 760, 900, "rgba(110,160,255,A)", 0.16);
    glow(260, 880, 520, "rgba(255,190,130,A)", 0.14);
    glow(1700, 900, 560, "rgba(255,140,170,A)", 0.1);
    for (let i = 0; i < 160; i++) {
      const sx = R(i, 701) * W, sy = R(i, 702) * 620, s = 0.6 + R(i, 703) * 1.8;
      x.globalAlpha = 0.25 + R(i, 704) * 0.6;
      x.fillStyle = "#fff";
      x.beginPath();
      x.arc(sx, sy, s, 0, 7);
      $stroke(x, "fill");
    }
    x.globalAlpha = 1;
    for (let i = 0; i < 26; i++) {
      const bx = R(i, 711) * W, by = 120 + R(i, 712) * 640, br = 26 + R(i, 713) * 90, col = ["255,214,160", "255,170,190", "180,220,255", "255,240,210"][i % 4], a = 0.05 + R(i, 714) * 0.09;
      const gr = x.createRadialGradient(bx, by, 0, bx, by, br);
      gr.addColorStop(0, `rgba(${col},${a * 0.7})`);
      gr.addColorStop(0.82, `rgba(${col},${a})`);
      gr.addColorStop(0.92, `rgba(${col},${a * 1.4})`);
      gr.addColorStop(1, `rgba(${col},0)`);
      x.fillStyle = gr;
      x.beginPath();
      x.arc(bx, by, br, 0, 7);
      $stroke(x, "fill");
    }
    const hill = (y0, amp, f, ph, top, bot, hz = 220) => {
      x.beginPath();
      x.moveTo(-10, H);
      for (let xx = -10; xx <= W + 10; xx += 20) x.lineTo(xx, y0 - amp * Math.sin(xx / f + ph) - amp * 0.4 * Math.sin(xx / (f * 0.37) + ph * 2));
      x.lineTo(W + 10, H);
      x.closePath();
      const gr = x.createLinearGradient(0, y0 - amp * 1.4, 0, y0 + hz);
      gr.addColorStop(0, top);
      gr.addColorStop(1, bot);
      x.fillStyle = gr;
      $stroke(x, "fill");
    };
    hill(720, 46, 300, 0.4, "#8f97cc", "#3e4580");
    hill(770, 34, 210, 2.1, "#a9b0dc", "#4d5590");
    for (let i = 0; i < 46; i++) {
      const px = R(i, 721) * W, base = 790 + R(i, 722) * 30, h = 40 + R(i, 723) * 70;
      if (px > 700 && px < 1220 && R(i, 724) < 0.6) continue;
      const gr = x.createLinearGradient(0, base - h, 0, base);
      gr.addColorStop(0, "#5c6aa8");
      gr.addColorStop(1, "#2e3870");
      x.fillStyle = gr;
      for (let k = 0; k < 3; k++) {
        const w = h * (0.34 - k * 0.07), ty = base - h + k * h * 0.22;
        x.beginPath();
        x.moveTo(px, ty);
        x.quadraticCurveTo(px + w * 0.4, ty + h * 0.3, px + w, ty + h * 0.48);
        x.quadraticCurveTo(px, ty + h * 0.42, px - w, ty + h * 0.48);
        x.quadraticCurveTo(px - w * 0.4, ty + h * 0.3, px, ty);
        $stroke(x, "fill");
      }
      x.fillStyle = "rgba(235,240,255,0.55)";
      x.beginPath();
      x.moveTo(px, base - h);
      x.lineTo(px + h * 0.1, base - h * 0.8);
      x.lineTo(px - h * 0.1, base - h * 0.8);
      $stroke(x, "fill");
    }
    const mist = x.createLinearGradient(0, 700, 0, 850);
    mist.addColorStop(0, "rgba(170,180,230,0)");
    mist.addColorStop(0.6, "rgba(170,180,230,0.32)");
    mist.addColorStop(1, "rgba(200,210,245,0.1)");
    x.fillStyle = mist;
    $stroke(x, "fillRect", 0, 700, W, 150);
    for (let i = 0; i < 18; i++) {
      const lx = 60 + R(i, 731) * (W - 120), ly = 800 + R(i, 732) * 26;
      if (lx > 640 && lx < 1280) continue;
      glow(lx, ly, 18 + R(i, 733) * 16, "rgba(255,200,120,A)", 0.7);
    }
    x.beginPath();
    x.moveTo(-10, H);
    x.lineTo(-10, 840);
    for (let xx = 0; xx <= W + 10; xx += 24) x.lineTo(xx, 830 - 16 * Math.sin(xx / 380 + 0.5) - 8 * Math.sin(xx / 140));
    x.lineTo(W + 10, H);
    x.closePath();
    const sg = x.createLinearGradient(0, 810, 0, H);
    sg.addColorStop(0, "#e6ecff");
    sg.addColorStop(0.18, "#c3cdf2");
    sg.addColorStop(0.6, "#8d97d2");
    sg.addColorStop(1, "#5d64a8");
    x.fillStyle = sg;
    $stroke(x, "fill");
    x.save();
    x.clip();
    x.globalCompositeOperation = "multiply";
    for (let i = 0; i < 6; i++) {
      const cx0 = R(i, 741) * W, cy0 = 900 + R(i, 742) * 160;
      x.save();
      x.translate(cx0, cy0);
      x.scale(1, 0.16);
      const gr = x.createRadialGradient(0, 0, 0, 0, 0, 500);
      gr.addColorStop(0, "rgba(120,130,200,0.5)");
      gr.addColorStop(1, "rgba(255,255,255,0)");
      x.fillStyle = gr;
      $stroke(x, "fillRect", -500, -500, 1e3, 1e3);
      x.restore();
    }
    x.restore();
    x.globalCompositeOperation = "lighter";
    for (let i = 0; i < 90; i++) {
      x.globalAlpha = 0.25 + R(i, 751) * 0.5;
      $stroke(x, "drawImage", glowDot(), R(i, 752) * W - 4, 850 + R(i, 753) * 220 - 4, 8, 8);
    }
    return xg10_bgC = c;
  }
  function xt9_d4(ctx, t) {
    $sequence(ctx, t, { T: 1e9, exit: 0.55, exitKind: "iris", pre: xt9_scene });
  }
  function xt9_scene(ctx, t) {
    const T = XT9_T, B = T.boom, lit5 = T.cues.reduce((s, q) => s + eo(lin(t, q, q + 0.45)), 0) / 5, bk = eo(lin(t, B, B + 0.7));
    const hits = [[B, 1], [T.title, 0.6], [T.amount, 0.5]];
    for (let b = T.amount + 0.95; b < T.dur; b += 0.95) hits.push([b, 0.1]);
    const pk = decay(t, hits, 9), app = eo(lin(t, 0, 0.45));
    ctx.save();
    ctx.globalAlpha = app;
    let z, fy;
    if (t < B) {
      const u = eio(lin(t, 0, T.charge)), c = eo(lin(t, T.charge, B));
      z = mixv(1.16, 1.05, u) + 0.05 * c;
      fy = mixv(mixv(760, 600, u), 430, c);
    } else {
      z = 1 + 0.01 * Math.sin(t * 0.7) + pk * 0.025 + lin(t, B, T.dur) * 0.015;
      fy = CY;
    }
    const wx = (px) => CX + (px - CX) * z + (t < XT9_T.boom ? 90 * eio(lin(t, 2.6, 3.5)) : 0), wy = (py) => fy + (py - fy) * z;
    const shx = t < B ? 90 * eio(lin(t, 2.6, 3.5)) : 0;
    ctx.save();
    camV2(ctx, CX, fy, z);
    ctx.translate(shx / z, 0);
    shakeAt(ctx, t, pk * 16 + (t > T.charge && t < B ? 3 * lin(t, T.charge, B) : 0));
    const BG = xt9_bg(), bgA = Math.max(0.22 * lit5, bk);
    $part(ctx, "backdrop", CX, CY, W, H, () => {
      if (bgA < 1) $stroke(ctx, "drawImage", BG.dark, 0, 0);
      if (bgA > 0) {
        ctx.save();
        ctx.globalAlpha *= bgA;
        $stroke(ctx, "drawImage", BG.lit, 0, 0);
        ctx.restore();
      }
    });
    $part(ctx, "snow", CX, CY, W, H, () => xt9_snow(ctx, t, 90, 1031, 1.6, 40, 0.55, t >= B ? "#fff0dc" : "#cdd8ff"));
    $part(ctx, "effect", CX, CY, W, H, () => {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = clamp(0.45 * lit5 + 0.35 * bk);
      ctx.translate(XT9_TX, 1010);
      ctx.scale(1, 0.3);
      $stroke(ctx, "drawImage", tintDot("#ffbf70"), -800, -800, 1600, 1600);
      ctx.restore();
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = clamp(0.25 * lit5 + 0.35 * bk + 0.1 * Math.sin(t * 1.7) * bk);
      $stroke(ctx, "drawImage", tintDot("#ffb56a"), XT9_TX - 620, 140, 1240, 1e3);
      ctx.restore();
    });
    if (t >= B) $part(ctx, "effect", CX, CY, W, H, () => xt9_boomBack(ctx, t));
    $part(ctx, "tree", XT9_TX, XT9_TY + 450, 600, 900, () => {
      xt9_drawTree(ctx, t, t >= B ? 1 : 0.92);
      if (t >= T.cues[0] - 0.05) $part(ctx, "lights", XT9_TX, XT9_TY + 450, 600, 900, () => {
        xt9_ringGlow(ctx, t);
        if (t >= B) {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.globalAlpha = 0.5 * Math.exp(-(t - B) * 2.5);
          const C = xt9_tree();
          if (C) $stroke(ctx, "drawImage", C.lit, C.ox, C.oy);
          ctx.restore();
        }
        xt9_bulbs(ctx, t);
        xt9_ringFx(ctx, t);
      });
    });
    xt9_boomFx(ctx, t);
    xt9_star(ctx, t);
    xt9_gather(ctx, t);
    xt9_orb(ctx, t);
    if (t >= B) sparkleField(ctx, t * 0.8, 14, XT9_TX - 330, 260, XT9_TX + 330, 1e3, 0.55, ["#fff", "#ffe6a8"], "confetti");
    $part(ctx, "snow", CX, CY, W, H, () => xt9_snow(ctx, t, 60, 1041, 3.2, 70, 0.75, t >= B ? "#fff6ea" : "#e2e9ff"));
    ctx.restore();
    if (t > T.charge && t < B) $part(ctx, "effect", CX, CY, W, H, () => {
      ctx.save();
      const k = eio(lin(t, T.charge, B - 0.04)), vg = ctx.createRadialGradient(XT9_STAR[0], 300, 120, XT9_STAR[0], 300, 1300);
      vg.addColorStop(0, "rgba(4,4,20,0)");
      vg.addColorStop(1, `rgba(4,4,20,${0.55 * k})`);
      ctx.fillStyle = vg;
      $stroke(ctx, "fillRect", 0, 0, W, H);
      ctx.restore();
    });
    ctx.save();
    camV2(ctx, CX, CY, 1 + pk * 0.012);
    shakeAt(ctx, t, pk * 8);
    if (bk > 0) $part(ctx, "accent", CX, CY, W, H, () => xt9_bokeh(ctx, t, bk));
    const gk = lin(t, T.girl, T.girl + 0.5);
    if (gk > 0 && GIRL) {
      const gh = XT9_GIRL.h * (1 + pk * 0.012), gy = H - gh / 2 + 24 + (1 - eo5(gk)) * 980 + Math.sin(t * 2.1) * 6 - Math.abs(Math.sin(t * 3.2)) * 8 * lin(t, T.amount, T.amount + 0.5);
      xt9_drawGirl(ctx, t, XT9_GIRL.x, gy, gh, 0.02 + Math.sin(t * 1.6) * 0.012);
    }
    xt9_mascot(ctx, t, lin(t, T.mascot, T.mascot + 0.3), 1236, 984, 214);
    xt9_drawCard(ctx, t, wx(842), wy(568));
    if (t >= T.title) {
      ringBurst(ctx, XT9_TITLE[0], XT9_TITLE[1], t - T.title, { r1: 1300, col: "rgba(255,236,190,0.9)" });
    }
    xt9_pal("red", () => heroTitle(ctx, t, XT9_TITLE[0], XT9_TITLE[1] + Math.sin(t * 2) * 3, lin(t, T.title, T.title + 0.18), { maxW: 820, rot: -0.04, pk: pk + 0.05 * Math.sin(t * 3), depth: 16, s: 1 }));
    xt9_amount(ctx, t, pk);
    $part(ctx, "snow", CX, CY, W, H, () => xt9_snow(ctx, t, 16, 1051, 7, 110, 0.5, "#ffffff", (x, y) => x < 860 && y > 40 && y < 920));
    ctx.restore();
    ctx.restore();
    if (t >= B && t < B + 0.35) $part(ctx, "effect", CX, CY, W, H, () => flash(ctx, (1 - lin(t, B, B + 0.35)) * 0.92, "#fffaf0"));
    if (t >= T.charge && t < B) $part(ctx, "effect", CX, CY, W, H, () => flash(ctx, ei(lin(t, T.charge, B)) * 0.18, "#ffe6b0"));
  }
  function xt9_amount(ctx, t, pk) {
    const T = XT9_T, k = lin(t, T.amount - 0.04, T.amount + 0.24);
    if (k <= 0 || !P.amountText) return;
    const [x, y] = XT9_AMT, d = t - T.amount;
    ringBurst(ctx, x, y, d, { r0: 60, r1: 620, sq: 0.3, w: 26, dur: 0.55, rot: 0, col: "rgba(255,220,130,0.95)" });
    $part(ctx, "amount", x, y, 760, 150, () => {
      ctx.save();
      ctx.translate(x, y);
      const s = (k < 1 ? eback(k, 2.6) : 1) * (1 + 0.06 * Math.exp(-Math.max(0, d) * 6) + pk * 0.02);
      ctx.scale(s, s);
      ctx.rotate(-0.03);
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = 0.45;
      ctx.translate(0, 4);
      ctx.scale(1, 0.34);
      $stroke(ctx, "drawImage", tintDot("#ffb04a"), -460, -460, 920, 920);
      ctx.restore();
      const font = "118px 'Dela Gothic One', 'Noto Sans TC'", mw = 760, A = xt9_amtImg(font, mw), sw = (t - T.amount) * 0.7 % 2.2;
      let img = A.c;
      if (sw > 0 && sw < 1) {
        const x2 = A.s.getContext("2d");
        x2.globalCompositeOperation = "source-over";
        x2.clearRect(0, 0, A.s.width, A.s.height);
        $stroke(x2, "drawImage", A.c, 0, 0);
        const gx = sw * A.s.width, gr = x2.createLinearGradient(gx - 90, 0, gx + 90, 0);
        gr.addColorStop(0, "rgba(255,255,255,0)");
        gr.addColorStop(0.5, "rgba(255,255,255,0.75)");
        gr.addColorStop(1, "rgba(255,255,255,0)");
        x2.globalCompositeOperation = "source-atop";
        x2.fillStyle = gr;
        $stroke(x2, "fillRect", 0, 0, A.s.width, A.s.height);
        img = A.s;
      }
      $stroke(ctx, "drawImage", img, -img.width / 2, -img.height / 2);
      ctx.restore();
      if (k >= 1) {
        ctx.save();
        ctx.font = font;
        const aw = Math.min(mw, ctx.measureText(P.amountText).width);
        ctx.restore();
        dbgBoxC(ctx, "text", "amount", x, y, aw, 120, -0.03);
      }
    });
    if (d > 0 && d < 1.2) $part(ctx, "confetti", x, y, 1160, 580, () => {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < 26; i++) {
        const q = d / 1.2, a = R(i, 1021) * Math.PI * 2, v = 200 + R(i, 1022) * 380;
        star4(ctx, x + Math.cos(a) * v * eo(q), y + Math.sin(a) * v * eo(q) * 0.5, (8 + R(i, 1023) * 14) * (1 - q), i % 2 ? "#fff4c8" : "#ffd36e", 1 - q);
      }
      ctx.restore();
    });
  }
  function xt9_amtImg(font, mw) {
    const key = [curLang(), P.amountText, font, mw].join("|");
    if (xt9_ac && xt9_ac.key === key) return xt9_ac;
    const c = mk(mw + 140, 240), x = c.getContext("2d");
    x.translate(c.width / 2, c.height / 2);
    x.save();
    x.shadowColor = "rgba(255,170,60,0.9)";
    x.shadowBlur = 30;
    fitText(x, P.amountText, 0, 0, mw, font, "#4a1006", "#4a1006", 26, "center");
    x.restore();
    fitText(x, P.amountText, 0, 0, mw, font, "#fff", "#fff", 12, "center");
    const gg = x.createLinearGradient(0, -52, 0, 52);
    gg.addColorStop(0, "#fffdf0");
    gg.addColorStop(0.42, "#ffe07a");
    gg.addColorStop(0.58, "#ffb22e");
    gg.addColorStop(1, "#ff8a1e");
    fitText(x, P.amountText, 0, 0, mw, font, gg, null, 0, "center");
    return xt9_ac = { key, c, s: mk(c.width, c.height) };
  }
  function xt9_drawCard(ctx, t, ax, ay) {
    const T = XT9_T, k = lin(t, T.card, T.card + 0.5);
    if (k <= 0) return;
    const { x: CXc, y: CYc, w, h } = XT9_CARD, C = xt9_card();
    const dropY = (1 - eback(k, 1.4)) * -760, sw = t - T.card - 0.5, rot = (sw > 0 ? 0.07 * Math.exp(-sw * 1.8) * Math.sin(sw * 6.5) : -0.05 * (1 - k)) + 0.012 * Math.sin(t * 1.25) - 0.02;
    const px = CXc, py = CYc - h / 2 + dropY;
    const ex = px + Math.cos(rot) * (w / 2 - 46) - Math.sin(rot) * 64, ey = py + Math.sin(rot) * (w / 2 - 46) + Math.cos(rot) * 64;
    $part(ctx, "ribbon", (ex + ax) / 2, (ey + ay) / 2, Math.abs(ex - ax) + 8, Math.abs(ey - ay) + 12, () => {
      ctx.save();
      ctx.strokeStyle = "#b8862e";
      ctx.lineWidth = 5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(ex, ey);
      ctx.quadraticCurveTo((ex + ax) / 2, Math.max(ey, ay) + 46, ax, ay);
      $stroke(ctx, "stroke");
      ctx.strokeStyle = "#ffe1a0";
      ctx.lineWidth = 2;
      $stroke(ctx, "stroke");
      ctx.restore();
    });
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(rot);
    ctx.translate(0, h / 2);
    $part(ctx, "plate", 0, 0, w, h, () => $stroke(ctx, "drawImage", C.c, -w / 2 - C.pad, -h / 2 - C.pad));
    const done = k >= 1 && Math.abs(rot) < 0.2;
    $part(ctx, "byline", 0, -h / 2 + 4, w - 210, 58, () => nwFitDraw(ctx, P.name, P.name, 0, -h / 2 + 4, w - 210, nwFont(50), "#fff8ea", "center", done ? "name" : null));
    const n = msgLen(), rev = n ? n * lin(t, T.card + 0.45, T.card + 0.45 + Math.min(2.2, 0.4 + n * 0.035)) : void 0;
    const fam = nwFont(10).split("px ")[1];
    $part(ctx, "message", 0, 22, w - 120, h - 174, () => {
      if (P.msg) drawMsg(ctx, P.msg, 0, 22, w - 120, h - 174, { max: 50, min: 22, fill: "#4b2230", fam, reveal: rev, box: done && rev >= n });
      else nwFitDraw(ctx, LX("thanks"), LX("thanks"), 0, 26, w - 140, nwFont(64), "#4b2230", "center", done ? "msg" : null);
    });
    ctx.restore();
  }
  function nwFitDraw(ctx, full, shown, x, y, maxW, font, fill, align = "left", box = null) {
    ctx.save();
    ctx.font = font;
    const fw = ctx.measureText(full).width, s = Math.min(1, maxW / Math.max(1, fw)), px = parseFloat(font.match(/(\d+)px/)[1]);
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    ctx.fillStyle = fill;
    $stroke(ctx, "fillText", shown, 0, px * 0.04);
    if (box) {
      const x0 = align === "left" ? 0 : align === "right" ? -fw : -fw / 2;
      dbgBox(ctx, "text", box, x0, -px * 0.55, x0 + fw, px * 0.55);
    }
    ctx.restore();
    return fw * s;
  }
  function xt9_card() {
    if (xt9_cardC) return xt9_cardC;
    const { w, h } = XT9_CARD, pad = 60, c = mk(w + pad * 2, h + pad * 2), x = c.getContext("2d");
    x.translate(pad + w / 2, pad + h / 2);
    x.save();
    x.shadowColor = "rgba(16,4,18,0.6)";
    x.shadowBlur = 30;
    x.shadowOffsetY = 16;
    x.beginPath();
    x.roundRect(-w / 2, -h / 2, w, h, 26);
    x.fillStyle = "#efd9b4";
    $stroke(x, "fill");
    x.restore();
    const pg = x.createLinearGradient(0, -h / 2, 0, h / 2);
    pg.addColorStop(0, "#fffaf0");
    pg.addColorStop(0.6, "#fbefd8");
    pg.addColorStop(1, "#f1dcb8");
    x.beginPath();
    x.roundRect(-w / 2, -h / 2, w, h, 26);
    x.fillStyle = pg;
    $stroke(x, "fill");
    x.save();
    x.clip();
    for (let i = 0; i < 900; i++) {
      x.fillStyle = i % 2 ? "rgba(150,110,60,0.06)" : "rgba(255,255,255,0.25)";
      $stroke(x, "fillRect", -w / 2 + R(i, 961) * w, -h / 2 + R(i, 962) * h, 1.5, 1.5);
    }
    x.restore();
    x.strokeStyle = "#d6a75a";
    x.lineWidth = 4;
    x.beginPath();
    x.roundRect(-w / 2 + 14, -h / 2 + 14, w - 28, h - 28, 18);
    $stroke(x, "stroke");
    x.strokeStyle = "rgba(214,167,90,0.55)";
    x.lineWidth = 1.5;
    x.setLineDash([6, 6]);
    x.beginPath();
    x.roundRect(-w / 2 + 24, -h / 2 + 24, w - 48, h - 48, 12);
    $stroke(x, "stroke");
    x.setLineDash([]);
    xt9_holly(x, -w / 2 + 44, h / 2 - 40, 0.9, false);
    xt9_holly(x, w / 2 - 44, h / 2 - 40, 0.9, true);
    x.fillStyle = "#c79744";
    x.beginPath();
    x.arc(w / 2 - 46, -h / 2 + 64, 13, 0, 7);
    $stroke(x, "fill");
    x.fillStyle = "#5a3a24";
    x.beginPath();
    x.arc(w / 2 - 46, -h / 2 + 64, 6, 0, 7);
    $stroke(x, "fill");
    const ry = -h / 2 + 4, rw = w - 150;
    for (const d of [-1, 1]) {
      x.fillStyle = "#7e1a2e";
      x.beginPath();
      x.moveTo(d * (rw / 2 - 30), ry - 30);
      x.lineTo(d * (rw / 2 + 58), ry - 26);
      x.lineTo(d * (rw / 2 + 36), ry + 4);
      x.lineTo(d * (rw / 2 + 58), ry + 36);
      x.lineTo(d * (rw / 2 - 30), ry + 32);
      $stroke(x, "fill");
    }
    const rg = x.createLinearGradient(0, ry - 38, 0, ry + 38);
    rg.addColorStop(0, "#f2566a");
    rg.addColorStop(0.5, "#cc2a44");
    rg.addColorStop(1, "#9a1830");
    x.save();
    x.shadowColor = "rgba(60,0,20,0.45)";
    x.shadowBlur = 10;
    x.shadowOffsetY = 5;
    x.beginPath();
    x.roundRect(-rw / 2, ry - 38, rw, 76, 12);
    x.fillStyle = rg;
    $stroke(x, "fill");
    x.restore();
    x.strokeStyle = "#ffd98e";
    x.lineWidth = 2.5;
    x.beginPath();
    x.moveTo(-rw / 2 + 10, ry - 29);
    x.lineTo(rw / 2 - 10, ry - 29);
    x.moveTo(-rw / 2 + 10, ry + 29);
    x.lineTo(rw / 2 - 10, ry + 29);
    $stroke(x, "stroke");
    x.fillStyle = "rgba(255,255,255,0.18)";
    $stroke(x, "fillRect", -rw / 2 + 6, ry - 34, rw - 12, 16);
    return xt9_cardC = { c, pad };
  }
  function xt9_holly(x, hx, hy, s, flip) {
    for (const [a, l] of [[-0.5, 1], [0.55, 0.9]]) {
      x.save();
      x.translate(hx, hy);
      x.scale(flip ? -s : s, s);
      x.rotate(a);
      x.scale(l, l);
      const lg = x.createLinearGradient(0, -14, 0, 14);
      lg.addColorStop(0, "#5fae6e");
      lg.addColorStop(1, "#22603e");
      x.fillStyle = lg;
      x.beginPath();
      x.moveTo(0, 0);
      x.bezierCurveTo(14, -16, 34, -14, 52, -4);
      x.lineTo(46, 2);
      x.bezierCurveTo(34, 12, 14, 12, 0, 0);
      $stroke(x, "fill");
      x.strokeStyle = "rgba(220,255,210,0.55)";
      x.lineWidth = 1.6;
      x.beginPath();
      x.moveTo(4, 0);
      x.quadraticCurveTo(26, -3, 46, -2);
      $stroke(x, "stroke");
      x.restore();
    }
    for (const [bx, by] of [[-4, -8], [8, -4], [0, 6]]) {
      const bg = x.createRadialGradient(hx + bx * s - 2, hy + by * s - 3, 1, hx + bx * s, hy + by * s, 8 * s);
      bg.addColorStop(0, "#ff9aa0");
      bg.addColorStop(0.5, "#d8283e");
      bg.addColorStop(1, "#7a0e22");
      x.fillStyle = bg;
      x.beginPath();
      x.arc(hx + bx * s, hy + by * s, 7 * s, 0, 7);
      $stroke(x, "fill");
    }
  }
  function xt9_mascot(ctx, t, k, x, y, h) {
    if (!MASCOT || k <= 0) return;
    if (!xt9_mc || xt9_mc.src !== MASCOT) {
      const w = MASCOT.width * h / MASCOT.height, c2 = mk(Math.ceil(w + 40), Math.ceil(h + 40)), m = c2.getContext("2d");
      outlineV2(m, MASCOT, c2.width / 2, c2.height / 2, h, 0, "#ffb21a", 9);
      outlineV2(m, MASCOT, c2.width / 2, c2.height / 2, h, 0, "#fff", 4, 10);
      drawImg(m, MASCOT, c2.width / 2, c2.height / 2, h, 0);
      xt9_mc = { src: MASCOT, c: c2, h };
    }
    const s = popK(k, 2.6), bob = Math.abs(Math.sin(t * 9)) * -22, mr = -0.1 + Math.sin(t * 9) * 0.07, c = xt9_mc.c;
    $part(ctx, "pet", x, y + bob, c.width * s * h / xt9_mc.h, c.height * s * h / xt9_mc.h, () => drawImg(ctx, c, x, y + bob, c.height * s * h / xt9_mc.h, mr, ctx.globalAlpha));
  }
  function xt9_drawGirl(ctx, t, gx, gy, gh, rot) {
    const G = xt9_girl();
    if (!G) return;
    const s = gh / G.h;
    $part(ctx, "figure", gx, gy, gh * GIRL.width / GIRL.height, gh, () => {
      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(rot);
      ctx.scale(s, s);
      $stroke(ctx, "drawImage", G.c, -G.cx, -G.cy);
      ctx.restore();
      if (DBG.on) {
        const [fx, fy] = facePos(gx, gy, gh), r = FACE.s * gh * 0.5;
        dbgBox(ctx, "face", "girl", fx - r, fy - r * 0.85, fx + r, fy + r * 1.05);
      }
    });
  }
  function xt9_girl() {
    if (!GIRL) return null;
    const key = [FACE.x, FACE.y, FACE.s, xt9_defGirl].join(",");
    if (xt9_gc && xt9_gc.src === GIRL && xt9_gc.key === key) return xt9_gc;
    const h = XT9_GIRL.h, w = GIRL.width * h / GIRL.height, top = 170, pad = 30, c = mk(Math.ceil(w + pad * 2 + 160), Math.ceil(h + pad + top)), x = c.getContext("2d"), cx = c.width / 2, cy = top + h / 2;
    outlineV2(x, GIRL_SIL, cx, cy, h, 0, "#ffb21a", 8);
    outlineV2(x, GIRL_SIL, cx, cy, h, 0, "#fff", 4, 10);
    drawImg(x, GIRL, cx, cy, h, 0);
    if (xt9_hatOk()) {
      const [fx, fy] = facePos(cx, cy, h), fw = FACE.s * h;
      x.save();
      x.shadowColor = "#fff";
      x.shadowBlur = 0;
      xt9_hat(x, fx, fy, fw);
      x.restore();
    }
    return xt9_gc = { src: GIRL, key, c, cx, cy, h };
  }
  function xt9_hat(x, fx, fy, fw) {
    x.save();
    x.translate(fx + fw * 0.04, fy - fw * 0.74);
    x.rotate(-0.16);
    x.scale(fw / 108, fw / 108);
    x.fillStyle = "rgba(40,10,20,0.25)";
    x.beginPath();
    x.ellipse(0, 22, 78, 16, 0, 0, 7);
    $stroke(x, "fill");
    const cg = x.createLinearGradient(-60, -120, 70, 20);
    cg.addColorStop(0, "#ff7680");
    cg.addColorStop(0.45, "#d62c44");
    cg.addColorStop(1, "#7c1028");
    x.fillStyle = cg;
    x.beginPath();
    x.moveTo(-70, 6);
    x.bezierCurveTo(-66, -70, -24, -118, 30, -116);
    x.bezierCurveTo(78, -112, 108, -82, 124, -34);
    x.bezierCurveTo(100, -62, 74, -70, 54, -60);
    x.bezierCurveTo(60, -36, 66, -14, 70, 6);
    x.closePath();
    $stroke(x, "fill");
    x.strokeStyle = "rgba(255,214,160,0.7)";
    x.lineWidth = 4;
    x.beginPath();
    x.moveTo(-62, -20);
    x.bezierCurveTo(-56, -72, -20, -108, 26, -110);
    $stroke(x, "stroke");
    x.strokeStyle = "rgba(60,0,20,0.5)";
    x.lineWidth = 3;
    x.beginPath();
    x.moveTo(-70, 6);
    x.bezierCurveTo(-66, -70, -24, -118, 30, -116);
    x.bezierCurveTo(78, -112, 108, -82, 124, -34);
    $stroke(x, "stroke");
    const bg = x.createLinearGradient(0, -12, 0, 30);
    bg.addColorStop(0, "#ffffff");
    bg.addColorStop(0.6, "#f4ece4");
    bg.addColorStop(1, "#cdbcb4");
    x.fillStyle = bg;
    x.beginPath();
    x.roundRect(-84, -10, 168, 38, 19);
    $stroke(x, "fill");
    for (let i = 0; i < 9; i++) {
      x.beginPath();
      x.arc(-76 + i * 19, -8 + i % 2 * 3, 9, 0, 7);
      x.arc(-76 + i * 19, 26 - i % 2 * 3, 9, 0, 7);
      $stroke(x, "fill");
    }
    x.strokeStyle = "rgba(120,90,90,0.35)";
    x.lineWidth = 2;
    x.beginPath();
    x.roundRect(-84, -10, 168, 38, 19);
    $stroke(x, "stroke");
    const pg = x.createRadialGradient(120, -42, 3, 126, -34, 24);
    pg.addColorStop(0, "#ffffff");
    pg.addColorStop(0.7, "#f1e8e0");
    pg.addColorStop(1, "#c8b6ae");
    x.fillStyle = pg;
    x.beginPath();
    x.arc(126, -34, 22, 0, 7);
    $stroke(x, "fill");
    x.restore();
  }
  function xt9_bokeh(ctx, t, a) {
    if (a <= 0) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 16; i++) {
      const x = R(i, 1011) * W + Math.sin(t * 0.3 + i) * 50, y = ((R(i, 1012) * (H + 300) - t * (20 + R(i, 1013) * 30)) % (H + 300) + H + 300) % (H + 300) - 150, r = 40 + R(i, 1014) * 70;
      ctx.globalAlpha = a * (0.1 + 0.1 * Math.sin(t * 1.3 + i * 2));
      $stroke(ctx, "drawImage", tintDot(["#ffd28a", "#ff9a8a", "#fff0c8"][i % 3]), x - r, y - r, r * 2, r * 2);
    }
    ctx.restore();
  }
  function sparkleField(ctx, t, n, x0, y0, x1, y1, a = 1, cols = ["#fff", "#fff2a8"], key = "star") {
    $part(ctx, key, (x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0, () => {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < n; i++) {
        const ph = (t * (0.7 + R(i, 1)) + R(i, 2)) % 1, s = Math.sin(ph * Math.PI);
        star4(ctx, x0 + R(i, 3) * (x1 - x0), y0 + R(i, 4) * (y1 - y0), 8 + s * (12 + R(i, 5) * 26), cols[i % cols.length], s * 0.9 * a);
      }
      ctx.restore();
    });
  }
  function xt9_orb(ctx, t) {
    if (t < 0.3 || t >= XT9_T.boom) return;
    const p = xt9_orbPos(t);
    if (!p) return;
    $part(ctx, "item", p[0], p[1], 120, 120, () => {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let k = 26; k >= 0; k--) {
        const p2 = xt9_orbPos(t - k * 0.012);
        if (!p2) continue;
        const s = 1 - k / 27, r = 5 + 24 * s;
        ctx.globalAlpha = 0.42 * s;
        $stroke(ctx, "drawImage", tintDot(k % 2 ? "#ffd36e" : "#fff4d0"), p2[0] - r, p2[1] - r, r * 2, r * 2);
      }
      const fl = 1 + 0.15 * Math.sin(t * 40);
      ctx.globalAlpha = 0.85;
      $stroke(ctx, "drawImage", tintDot("#ffe2a0"), p[0] - 70 * fl, p[1] - 70 * fl, 140 * fl, 140 * fl);
      ctx.globalAlpha = 1;
      $stroke(ctx, "drawImage", glowDot(), p[0] - 18, p[1] - 18, 36, 36);
      star4(ctx, p[0], p[1], 26 * fl, "#ffffff", 0.9);
      for (let k = 0; k < 10; k++) {
        const age = (t * 3 + R(k, 981)) % 1, p2 = xt9_orbPos(t - age * 0.35);
        if (p2) star4(ctx, p2[0] + (R(k, 982) - 0.5) * 40, p2[1] + age * 50, 7 * (1 - age), "#fff1c0", 1 - age);
      }
      ctx.restore();
    });
  }
  function xt9_gather(ctx, t) {
    const T = XT9_T;
    if (t < T.charge - 0.05 || t >= T.boom) return;
    const [sx, sy] = XT9_STAR;
    $part(ctx, "confetti", CX, CY, W, H, () => {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < 70; i++) {
        const k = lin(t, T.charge + R(i, 991) * 0.18, T.boom - 0.02);
        if (k <= 0 || k >= 1) continue;
        const a0 = R(i, 992) * Math.PI * 2 + k * 2.2, r = (420 + R(i, 993) * 700) * (1 - ei(k)), x = sx + Math.cos(a0) * r, y = sy + Math.sin(a0) * r * 0.8;
        ctx.globalAlpha = Math.sin(k * Math.PI);
        $stroke(ctx, "drawImage", tintDot(i % 3 ? "#ffe0a0" : "#ffffff"), x - 14, y - 14, 28, 28);
        const x2 = sx + Math.cos(a0 - 0.15) * r * 1.12, y2 = sy + Math.sin(a0 - 0.15) * r * 0.9;
        ctx.strokeStyle = "rgba(255,226,160,0.5)";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x2, y2);
        $stroke(ctx, "stroke");
      }
      ctx.restore();
    });
  }
  function xt9_star(ctx, t) {
    const C = xt9_tree(), T = XT9_T, B = T.boom, [sx, sy] = XT9_STAR;
    if (!C || !C.star) return;
    const ch = eo(lin(t, T.charge, B)), lit = t >= B, pk = lit ? Math.exp(-(t - B) * 4) : 0, sh = 160 * (1 + 0.16 * pk + 0.03 * ch + (lit ? 0.02 * Math.sin(t * 3) : 0));
    $part(ctx, "star", sx, sy + 6, sh, sh, () => {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const ga = lit ? 0.75 + 0.15 * Math.sin(t * 2.4) + 0.6 * pk : 0.12 + 0.6 * ch;
      ctx.globalAlpha = clamp(ga * 0.7);
      $stroke(ctx, "drawImage", tintDot("#ffcf78"), sx - 330, sy - 330, 660, 660);
      ctx.globalAlpha = clamp(ga);
      $stroke(ctx, "drawImage", tintDot("#fff2c8"), sx - 150, sy - 150, 300, 300);
      ctx.restore();
      const w = C.star.width * sh / C.star.height;
      $stroke(ctx, "drawImage", lit ? C.star : C.starDark, sx - w / 2, sy - sh / 2 + 6, w, sh);
      if (!lit && ch > 0) {
        ctx.save();
        ctx.globalAlpha = ch;
        $stroke(ctx, "drawImage", C.star, sx - w / 2, sy - sh / 2 + 6, w, sh);
        ctx.restore();
      }
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      if (lit || ch > 0) {
        const c = lit ? 0.55 + 0.25 * Math.sin(t * 5) + pk : ch;
        star4(ctx, sx, sy + 8, 90 * c + 30, "#ffffff", clamp(c));
        ctx.save();
        ctx.translate(sx, sy + 8);
        ctx.rotate(Math.PI / 4);
        star4(ctx, 0, 0, 50 * c + 14, "#fff4c8", clamp(c * 0.8));
        ctx.restore();
      }
      ctx.restore();
    });
  }
  function xt9_tree() {
    if (!xt9_img.tree) return null;
    if (xt9_treeC && xt9_treeC.n === xt9_imgN) return xt9_treeC;
    const pad = 40, w = 600 + pad * 2, h = 900 + pad * 2, deco = mk(w, h), d = deco.getContext("2d");
    d.translate(pad, pad);
    $stroke(d, "drawImage", xt9_img.tree, 0, 0);
    d.lineCap = "round";
    xt9_rings().forEach((rg) => {
      d.beginPath();
      rg.curve.forEach(([sx, sy], j) => {
        const lx = sx - XT9_TX + 300, ly = sy - XT9_TY;
        if (j) d.lineTo(lx, ly);
        else d.moveTo(lx, ly);
      });
      d.strokeStyle = "rgba(40,40,30,0.55)";
      d.lineWidth = 3.2;
      $stroke(d, "stroke");
      d.strokeStyle = "rgba(120,110,70,0.6)";
      d.lineWidth = 1.4;
      $stroke(d, "stroke");
    });
    for (const [k, ix, iy, oh, rot] of XT9_ORN) {
      const im = xt9_img[k];
      if (im) {
        d.save();
        d.shadowColor = "rgba(20,30,20,0.35)";
        d.shadowBlur = 8;
        d.shadowOffsetY = 5;
        drawImg(d, im, ix, iy, oh, rot);
        d.restore();
      }
    }
    xt9_rings().forEach((rg) => rg.pts.forEach(([sx, sy]) => {
      const lx = sx - XT9_TX + 300, ly = sy - XT9_TY;
      d.fillStyle = "rgba(70,70,60,0.8)";
      $stroke(d, "fillRect", lx - 2.5, ly - 8, 5, 5);
      d.fillStyle = "rgba(210,220,200,0.75)";
      d.beginPath();
      d.ellipse(lx, ly, 4.6, 6, 0, 0, 7);
      $stroke(d, "fill");
    }));
    const dark = mk(w, h), x = dark.getContext("2d");
    $stroke(x, "drawImage", deco, 0, 0);
    x.globalCompositeOperation = "source-atop";
    x.fillStyle = "rgba(9,14,42,0.84)";
    $stroke(x, "fillRect", 0, 0, w, h);
    const rim = silhouette(deco, "#9fb6ff"), rx = rim.getContext("2d");
    rx.globalCompositeOperation = "destination-out";
    $stroke(rx, "drawImage", deco, 5, 4);
    x.globalCompositeOperation = "source-over";
    x.globalAlpha = 0.7;
    $stroke(x, "drawImage", rim, 0, 0);
    x.globalAlpha = 1;
    const lit = mk(w, h), y = lit.getContext("2d");
    $stroke(y, "drawImage", deco, 0, 0);
    y.globalCompositeOperation = "multiply";
    y.fillStyle = "#9cc489";
    $stroke(y, "fillRect", 0, 0, w, h);
    y.globalCompositeOperation = "destination-in";
    $stroke(y, "drawImage", deco, 0, 0);
    y.globalCompositeOperation = "source-atop";
    const sh = y.createLinearGradient(pad, 0, pad + 600, 0);
    sh.addColorStop(0, "rgba(40,20,50,0.38)");
    sh.addColorStop(0.35, "rgba(40,20,50,0)");
    sh.addColorStop(0.7, "rgba(40,20,50,0)");
    sh.addColorStop(1, "rgba(40,20,50,0.42)");
    y.fillStyle = sh;
    $stroke(y, "fillRect", 0, 0, w, h);
    const wm = y.createRadialGradient(pad + 300, pad + 640, 40, pad + 300, pad + 520, 640);
    wm.addColorStop(0, "rgba(255,196,110,0.22)");
    wm.addColorStop(1, "rgba(255,160,110,0.04)");
    y.globalCompositeOperation = "source-atop";
    y.fillStyle = wm;
    $stroke(y, "fillRect", 0, 0, w, h);
    const rim2 = silhouette(deco, "#ffe3a8"), r2 = rim2.getContext("2d");
    r2.globalCompositeOperation = "destination-out";
    $stroke(r2, "drawImage", deco, -4, 3);
    y.globalCompositeOperation = "source-over";
    y.globalAlpha = 0.85;
    $stroke(y, "drawImage", rim2, 0, 0);
    y.globalAlpha = 1;
    const star = xt9_img.topstar, sc = star ? mk(star.width, star.height - 30) : null;
    let starDark = null;
    if (star) {
      $stroke(sc.getContext("2d"), "drawImage", star, 0, -30);
      starDark = mk(sc.width, sc.height);
      const s2 = starDark.getContext("2d");
      $stroke(s2, "drawImage", sc, 0, 0);
      s2.globalCompositeOperation = "source-atop";
      s2.fillStyle = "rgba(10,14,40,0.8)";
      $stroke(s2, "fillRect", 0, 0, sc.width, sc.height);
    }
    return xt9_treeC = { n: xt9_imgN, dark, lit, scratch: mk(w, h), ox: XT9_TX - 300 - pad, oy: XT9_TY - pad, w, h, star: sc, starDark };
  }
  function xt9_boomFx(ctx, t) {
    const B = XT9_T.boom, d = t - B;
    if (d < 0) return;
    const [sx, sy] = XT9_STAR;
    ringBurst(ctx, sx, sy, d, { r0: 60, r1: 1900, sq: 0.9, w: 56, dur: 0.8, col: "rgba(255,230,160,0.95)" });
    ringBurst(ctx, sx, sy, d - 0.12, { r0: 40, r1: 1400, sq: 0.9, w: 22, dur: 0.85, col: "rgba(255,255,240,0.9)" });
    if (d < 2.4) {
      $part(ctx, "confetti", CX, CY, W, H, () => {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        for (let i = 0; i < 130; i++) {
          const q = d - R(i, 1001) * 0.12;
          if (q < 0) continue;
          const life = 1.4 + R(i, 1002) * 1;
          if (q > life) continue;
          const ang = R(i, 1003) * Math.PI * 2, v = 500 + R(i, 1004) * 1300, k = 1 - Math.exp(-q * 2.6), x = sx + Math.cos(ang) * v * k / 2.6, y = sy + Math.sin(ang) * v * k / 2.6 * 0.85 + 180 * q * q;
          star4(ctx, x, y, (8 + R(i, 1005) * 18) * (1 - q / life), ["#fff6d0", "#ffd36e", "#ff9aa8", "#b8f5d8"][i % 4], 1 - q / life);
        }
        ctx.restore();
      });
    }
  }
  function xt9_ringFx(ctx, t) {
    xt9_rings().forEach((rg, i) => {
      const d = t - XT9_T.cues[i];
      if (d < -0.05 || d > 1.1) return;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const a = Math.exp(-Math.max(0, d) * 3.2) * clamp((d + 0.05) / 0.08);
      ctx.globalAlpha = 0.55 * a;
      ctx.translate(XT9_TX, rg.cy);
      ctx.scale(1, 0.32);
      $stroke(ctx, "drawImage", tintDot("#ffd28a"), -rg.hw * 2.4, -rg.hw * 2.4, rg.hw * 4.8, rg.hw * 4.8);
      ctx.restore();
      ringBurst(ctx, XT9_TX, rg.cy, d, { r0: rg.hw * 0.6, r1: rg.hw * 2.2 + 260, sq: 0.24, dur: 0.8, w: 16, rot: 0, col: "rgba(255,206,120,0.75)" });
      ringBurst(ctx, XT9_TX, rg.cy, d - 0.1, { r0: rg.hw * 0.4, r1: rg.hw * 1.6 + 160, sq: 0.24, dur: 0.6, w: 7, rot: 0, col: "rgba(255,246,214,0.7)" });
      if (d > 0 && d < 0.9) for (let k = 0; k < 16; k++) {
        const p = rg.pts[k % rg.pts.length], q = d / 0.9, ang = R(k + i * 31, 971) * Math.PI * 2, v = 60 + R(k + i * 31, 972) * 140;
        star4(ctx, p[0] + Math.cos(ang) * v * eo(q), p[1] + Math.sin(ang) * v * eo(q) * 0.7 - 30 * q, (6 + R(k, 973) * 10) * (1 - q), k % 3 ? "#fff4c8" : "#ffd36e", 1 - q);
      }
    });
  }
  function xt9_bulbs(ctx, t) {
    const T = XT9_T, B = T.boom, drain = t >= T.charge && t < B ? 1 - 0.55 * eo(lin(t, T.charge, B - 0.05)) : 1, post = t >= B ? Math.exp(-(t - B) * 3) : 0;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    xt9_rings().forEach((rg, i) => {
      const n = rg.pts.length;
      rg.pts.forEach(([x, y], j) => {
        const d = t - xt9_onAt(i, j, n);
        if (d < 0) return;
        const ord = rg.dir > 0 ? j : n - 1 - j, col = XT9_COLS[(j + i * 2) % XT9_COLS.length], pop = Math.exp(-d * 5);
        const chase = t >= B ? 0.55 + 0.45 * Math.pow(0.5 + 0.5 * Math.sin(t * 5.2 - ord * 0.75 + i * 1.3), 2) : 0.78 + 0.22 * Math.sin(t * 3.1 + j * 1.7 + i * 2.3);
        const a = clamp(d / 0.05) * Math.min(1.6, chase * drain + pop * 0.9 + post * 0.6), r = 30 + pop * 36 + post * 16;
        ctx.globalAlpha = clamp(a * 0.6);
        $stroke(ctx, "drawImage", tintDot(col), x - r, y - r, r * 2, r * 2);
        ctx.globalAlpha = clamp(a);
        $stroke(ctx, "drawImage", tintDot(col), x - 9, y - 9, 18, 18);
        $stroke(ctx, "drawImage", glowDot(), x - 6, y - 6, 12, 12);
      });
    });
    ctx.restore();
  }
  function xt9_ringGlow(ctx, t) {
    const T = XT9_T, drain = t >= T.charge && t < T.boom ? 1 - 0.5 * eo(lin(t, T.charge, T.boom - 0.05)) : 1;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    xt9_rings().forEach((rg, i) => {
      const f = eo(lin(t, T.cues[i], T.cues[i] + 0.4));
      if (f <= 0) return;
      ctx.globalAlpha = 0.3 * f * drain * (t >= T.boom ? 0.85 + 0.15 * Math.sin(t * 2.6 + i) : 1);
      $stroke(ctx, "drawImage", tintDot("#ffc070"), XT9_TX - rg.hw * 1.35, rg.cy - rg.hw * 0.42 - 10, rg.hw * 2.7, rg.hw * 0.84 + 20);
    });
    ctx.restore();
  }
  function xt9_drawTree(ctx, t, litA) {
    const C = xt9_tree();
    if (!C) return;
    const lv = xt9_level(t);
    if (litA < 1 || lv > C.oy - 40) $stroke(ctx, "drawImage", C.dark, C.ox, C.oy);
    if (litA > 0 && lv < C.oy + C.h) {
      ctx.save();
      ctx.globalAlpha *= litA;
      if (lv <= C.oy - 40) $stroke(ctx, "drawImage", C.lit, C.ox, C.oy);
      else {
        const x = C.scratch.getContext("2d"), ly = lv - C.oy;
        x.globalCompositeOperation = "source-over";
        x.clearRect(0, 0, C.w, C.h);
        $stroke(x, "drawImage", C.lit, 0, 0);
        const gr = x.createLinearGradient(0, ly - 120, 0, ly + 20);
        gr.addColorStop(0, "rgba(0,0,0,0)");
        gr.addColorStop(1, "rgba(0,0,0,1)");
        x.globalCompositeOperation = "destination-in";
        x.fillStyle = gr;
        $stroke(x, "fillRect", 0, 0, C.w, C.h);
        $stroke(ctx, "drawImage", C.scratch, C.ox, C.oy);
      }
      ctx.restore();
    }
  }
  function xt9_boomBack(ctx, t) {
    const B = XT9_T.boom, d = t - B;
    if (d < 0) return;
    const [sx, sy] = XT9_STAR, pk = Math.exp(-d * 2.6);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = clamp(0.3 + 0.7 * pk + 0.06 * Math.sin(t * 2));
    ctx.translate(sx, sy);
    ctx.rotate(t * 0.12);
    const rs = 1500 + 900 * eo(clamp(d / 0.5));
    $stroke(ctx, "drawImage", xt9_rays(), -rs, -rs, rs * 2, rs * 2);
    ctx.restore();
    const cel = xt9_img.celebration;
    if (cel && d < 1.5) {
      const k = eo(clamp(d / 1)), a = 1 - lin(d, 0.6, 1.5);
      ctx.save();
      ctx.globalAlpha *= a;
      drawImg(ctx, cel, sx, sy + 150 + d * 70, 380 + 560 * k, 0);
      ctx.restore();
    }
  }
  function xt9_rays() {
    if (xt9_raysC) return xt9_raysC;
    const c = mk(1024, 1024), x = c.getContext("2d"), fade = x.createRadialGradient(512, 512, 0, 512, 512, 512);
    fade.addColorStop(0, "rgba(255,246,214,1)");
    fade.addColorStop(0.35, "rgba(255,220,150,0.55)");
    fade.addColorStop(1, "rgba(255,200,120,0)");
    x.fillStyle = fade;
    x.beginPath();
    for (let i = 0; i < 44; i++) {
      const a = i / 44 * Math.PI * 2 + R(i, 951) * 0.12, sp = 0.01 + R(i, 952) * (i % 2 ? 0.02 : 0.045);
      x.moveTo(512, 512);
      x.lineTo(512 + 512 * Math.cos(a - sp), 512 + 512 * Math.sin(a - sp));
      x.lineTo(512 + 512 * Math.cos(a + sp), 512 + 512 * Math.sin(a + sp));
      x.closePath();
    }
    $stroke(x, "fill");
    return xt9_raysC = c;
  }
  function xt9_snow(ctx, t, n, seed, size, sp, a, col, skip) {
    ctx.save();
    ctx.fillStyle = col;
    ctx.globalAlpha = a;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const x = (R(i, seed) * (W + 200) + Math.sin(t * 0.9 + i) * 26 + t * 22) % (W + 200) - 100, y = (R(i, seed + 1) * (H + 120) + t * sp * (0.7 + R(i, seed + 2) * 0.6)) % (H + 120) - 60, r = size * (0.6 + R(i, seed + 3) * 0.8);
      if (skip && skip(x, y)) continue;
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, 7);
    }
    $stroke(ctx, "fill");
    ctx.restore();
  }
  function xt9_bg() {
    if (xt9_bgC) return xt9_bgC;
    const dark = mk(), lit = mk();
    xt9_paintBg(dark.getContext("2d"), false);
    xt9_paintBg(lit.getContext("2d"), true);
    return xt9_bgC = { dark, lit };
  }
  function xt9_paintBg(x, lit) {
    const sky = x.createLinearGradient(0, 0, 0, 900);
    (lit ? [[0, "#0b0c2c"], [0.45, "#22194c"], [0.78, "#58325f"], [1, "#a65c58"]] : [[0, "#02051a"], [0.5, "#0a1132"], [0.85, "#151f4f"], [1, "#1d295b"]]).forEach(([o, c]) => sky.addColorStop(o, c));
    x.fillStyle = sky;
    $stroke(x, "fillRect", 0, 0, W, H);
    if (lit) {
      const hz = x.createRadialGradient(960, 860, 40, 960, 860, 980);
      hz.addColorStop(0, "rgba(255,190,120,0.6)");
      hz.addColorStop(0.45, "rgba(255,140,100,0.2)");
      hz.addColorStop(1, "rgba(255,120,100,0)");
      x.fillStyle = hz;
      $stroke(x, "fillRect", 0, 0, W, H);
    }
    for (let i = 0; i < 170; i++) {
      const r = 0.6 + R(i, 903) * 1.7;
      x.globalAlpha = (lit ? 0.35 : 0.9) * (0.25 + 0.75 * R(i, 904));
      x.fillStyle = i % 7 ? "#ffffff" : "#ffe9b0";
      x.beginPath();
      x.arc(R(i, 901) * W, R(i, 902) * 660, r, 0, 7);
      $stroke(x, "fill");
    }
    x.globalAlpha = 1;
    x.globalAlpha = lit ? 0.25 : 0.5;
    $stroke(x, "drawImage", tintDot("#b9c8ff"), 250 - 300, 150 - 300, 600, 600);
    x.globalAlpha = 1;
    const mg = x.createRadialGradient(236, 136, 6, 250, 150, 50);
    mg.addColorStop(0, "#fffdf2");
    mg.addColorStop(0.8, "#f1e5c4");
    mg.addColorStop(1, "#d9c9a4");
    x.globalAlpha = lit ? 0.55 : 1;
    x.fillStyle = mg;
    x.beginPath();
    x.arc(250, 150, 48, 0, 7);
    $stroke(x, "fill");
    x.globalAlpha = 1;
    x.fillStyle = lit ? "#3b2448" : "#0c1336";
    x.beginPath();
    x.moveTo(0, 900);
    for (let px = 0; px <= W; px += 30) x.lineTo(px, 772 - 46 * Math.sin(px / 310 + 0.6) - 22 * Math.sin(px / 117));
    x.lineTo(W, 900);
    $stroke(x, "fill");
    x.strokeStyle = lit ? "rgba(255,214,190,0.35)" : "rgba(110,130,200,0.35)";
    x.lineWidth = 3;
    x.beginPath();
    for (let px = 0; px <= W; px += 30) x.lineTo(px, 772 - 46 * Math.sin(px / 310 + 0.6) - 22 * Math.sin(px / 117));
    $stroke(x, "stroke");
    for (let i = 0; i < 24; i++) {
      const px = 30 + i * 82 + (R(i, 911) - 0.5) * 40, h = 120 + R(i, 912) * 120;
      xt9_pine(x, px, 850 + R(i, 913) * 14, h, lit ? "#2c1c3a" : "#080d2a", lit ? "rgba(255,222,200,0.55)" : "rgba(120,140,205,0.45)");
    }
    const houses = [[90, 150, 120], [250, 130, 100], [430, 170, 130], [1440, 160, 118], [1630, 140, 104], [1810, 170, 132]];
    houses.forEach(([hx, hw, hh], i) => {
      const by = 878 + i % 2 * 10;
      x.fillStyle = lit ? "#4b2f42" : "#121a3e";
      $stroke(x, "fillRect", hx - hw / 2, by - hh, hw, hh);
      x.fillStyle = lit ? "#3a2233" : "#0b1130";
      x.beginPath();
      x.moveTo(hx - hw / 2 - 16, by - hh + 4);
      x.lineTo(hx, by - hh - hw * 0.42);
      x.lineTo(hx + hw / 2 + 16, by - hh + 4);
      $stroke(x, "fill");
      x.fillStyle = lit ? "#ffe7d4" : "#5b6ca6";
      x.beginPath();
      x.moveTo(hx - hw / 2 - 18, by - hh + 6);
      x.lineTo(hx, by - hh - hw * 0.42 - 6);
      x.lineTo(hx + hw / 2 + 18, by - hh + 6);
      x.lineTo(hx + hw / 2 + 10, by - hh + 16);
      x.quadraticCurveTo(hx, by - hh - hw * 0.3, hx - hw / 2 - 10, by - hh + 16);
      $stroke(x, "fill");
      for (let k = 0; k < 2; k++) {
        const wx = hx + (k ? hw * 0.2 : -hw * 0.2) - 13, wy = by - hh * 0.62;
        if (lit) {
          x.save();
          x.globalCompositeOperation = "lighter";
          x.globalAlpha = 0.55;
          $stroke(x, "drawImage", tintDot("#ffa048"), wx - 40, wy - 34, 110, 100);
          x.restore();
        }
        const wg = x.createLinearGradient(0, wy, 0, wy + 30);
        wg.addColorStop(0, lit ? "#fff0b8" : "#1e2752");
        wg.addColorStop(1, lit ? "#ffb455" : "#18204a");
        x.fillStyle = wg;
        $stroke(x, "fillRect", wx, wy, 26, 30);
        x.fillStyle = lit ? "#7a4630" : "#0b1130";
        $stroke(x, "fillRect", wx + 12, wy, 2, 30);
        $stroke(x, "fillRect", wx, wy + 14, 26, 2);
      }
    });
    const gr = x.createLinearGradient(0, 850, 0, H);
    (lit ? [[0, "#5a3856"], [0.45, "#8e6078"], [1, "#c08a80"]] : [[0, "#1a2352"], [0.5, "#25306a"], [1, "#34427e"]]).forEach(([o, c]) => gr.addColorStop(o, c));
    x.fillStyle = gr;
    x.beginPath();
    x.moveTo(0, H);
    for (let px = 0; px <= W; px += 24) x.lineTo(px, 872 + 10 * Math.sin(px / 140) + 8 * Math.sin(px / 53 + 1));
    x.lineTo(W, H);
    $stroke(x, "fill");
    for (let i = 0; i < 9; i++) {
      const dx = R(i, 921) * W, dy = 930 + R(i, 922) * 130, rw = 180 + R(i, 923) * 260, dg = x.createRadialGradient(dx, dy - 20, 10, dx, dy, rw);
      dg.addColorStop(0, lit ? "rgba(255,236,214,0.35)" : "rgba(150,170,235,0.18)");
      dg.addColorStop(1, "rgba(0,0,0,0)");
      x.fillStyle = dg;
      x.save();
      x.translate(dx, dy);
      x.scale(1, 0.25);
      x.translate(-dx, -dy);
      $stroke(x, "fillRect", dx - rw, dy - rw, rw * 2, rw * 2);
      x.restore();
    }
    if (lit) {
      x.save();
      x.globalCompositeOperation = "lighter";
      x.globalAlpha = 0.55;
      x.translate(960, 1010);
      x.scale(1, 0.24);
      $stroke(x, "drawImage", tintDot("#ffcf8a"), -1e3, -1e3, 2e3, 2e3);
      x.setTransform(1, 0, 0, 1, 0, 0);
      for (let i = 0; i < 44; i++) {
        const bx = R(i, 931) * W, by = 640 + R(i, 932) * 260, br = 18 + R(i, 933) * 46;
        x.globalAlpha = 0.12 + R(i, 934) * 0.2;
        $stroke(x, "drawImage", tintDot(["#ffc46a", "#ff8a7a", "#ffe7b0"][i % 3]), bx - br, by - br, br * 2, br * 2);
      }
      x.globalAlpha = 1;
      x.restore();
      for (let i = 0; i < 60; i++) star4(x, R(i, 941) * W, 900 + R(i, 942) * 170, 2 + R(i, 943) * 5, "#fff6e0", 0.5);
    }
    const vg = x.createRadialGradient(960, 560, 380, 960, 560, 1250);
    vg.addColorStop(0, "rgba(0,0,0,0)");
    vg.addColorStop(1, lit ? "rgba(30,8,30,0.45)" : "rgba(0,2,14,0.7)");
    x.fillStyle = vg;
    $stroke(x, "fillRect", 0, 0, W, H);
  }
  function xt9_pine(x, px, py, h, body, snow) {
    for (let k = 0; k < 4; k++) {
      const ty = py - h * (0.12 + k * 0.22), tw = h * (0.36 - k * 0.07), th = h * 0.36;
      x.fillStyle = body;
      x.beginPath();
      x.moveTo(px, ty - th);
      x.quadraticCurveTo(px - tw * 0.35, ty - th * 0.35, px - tw, ty);
      x.quadraticCurveTo(px, ty + th * 0.12, px + tw, ty);
      x.quadraticCurveTo(px + tw * 0.35, ty - th * 0.35, px, ty - th);
      $stroke(x, "fill");
      x.strokeStyle = snow;
      x.lineWidth = Math.max(2, h * 0.025);
      x.beginPath();
      x.moveTo(px - tw * 0.82, ty - th * 0.06);
      x.quadraticCurveTo(px, ty + th * 0.08, px + tw * 0.82, ty - th * 0.06);
      $stroke(x, "stroke");
    }
    x.fillStyle = body;
    $stroke(x, "fillRect", px - h * 0.03, py - h * 0.14, h * 0.06, h * 0.16);
  }
  function xs8_d4(ctx, t) {
    $sequence(ctx, t, { T: 1e9, exit: 0.55, exitKind: "iris", pre: xs8_scene });
  }
  function xs8_scene(ctx, t) {
    const T = XS8_T, B = T.boom, M = XS8_MOON, n = msgLen() || 6;
    xs8_A = eo(lin(t, 0, 0.35));
    if (t > 2.9 && t < 6.2 && GIRL && GIRL_SIL && !(PAL[CFG.pal] || PAL.gold).rainbow) xs8_girlSprite();
    const pk = decay(t, [[B, 1], [T.amt, 0.5]], 8), land = t >= T.land ? Math.exp(-(t - T.land) * 9) : 0, cam = xs8_cam(t);
    ctx.save();
    ctx.globalAlpha = xs8_A;
    $part(ctx, "backdrop", CX, CY, W, H, () => $stroke(ctx, "drawImage", xs8_sky(), 0, 0));
    ctx.save();
    shakeAt(ctx, t, land * 20 + pk * 28 + (t < T.boom ? 9 * Math.pow(lin(t, 5.7, T.boom), 2) : 0));
    $part(ctx, "star", CX, CY, W, H, () => {
      ctx.save();
      xs8_camOn(ctx, cam, 0.55);
      $stroke(ctx, "drawImage", xs8_stars(), XS8_SX, XS8_SY);
      xs8_twinkle(ctx, t);
      ctx.restore();
    });
    ctx.save();
    xs8_camOn(ctx, cam, 1);
    xs8_orbit(ctx, t, true);
    $part(ctx, "item", M.x, M.y, M.r * 2, M.r * 2, () => {
      $stroke(ctx, "drawImage", xs8_moon(), M.x - 700, M.y - 700);
      const mp = decay(t, [[T.bell, 0.8], [T.back, 0.5], [B, 1]], 3) + 0.08 * Math.sin(t * 1.7);
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha *= clamp(0.12 + mp * 0.4);
      $stroke(ctx, "drawImage", tintDot("#fff0d0"), M.x - 420, M.y - 420, 840, 840);
      const ra = (t >= B ? 0.7 * Math.exp(-(t - B) * 1.4) + 0.13 : 0.3 * lin(t, 5.6, B)) * xs8_A;
      if (ra > 0) {
        ctx.globalAlpha = ra;
        ctx.translate(M.x, M.y);
        ctx.rotate(t * 0.06);
        $stroke(ctx, "drawImage", xs8_rays(), -1330, -1330, 2660, 2660);
      }
      ctx.restore();
      if (t >= T.bell - 0.05 && t < T.bell + 0.9) {
        const q = lin(t, T.bell - 0.05, T.bell + 0.9), a = Math.sin(q * Math.PI) * xs8_A;
        star4(ctx, M.x - 40, M.y - 10, 60 + 160 * eo(q), "#fffaf0", a * 0.9);
      }
    });
    $part(ctx, "backdrop", CX, 270, W, 400, () => {
      for (const [v, y, sp, x0] of [[0, 330, 14, 380], [1, 175, -9, 1180]]) {
        ctx.save();
        ctx.globalAlpha *= 0.9;
        $stroke(ctx, "drawImage", xs8_cloud(v), x0 + t * sp, y - 120);
        ctx.restore();
      }
    });
    xs8_orbit(ctx, t, false);
    $part(ctx, "backdrop", CX, 780, W, 600, () => {
      $stroke(ctx, "drawImage", xs8_mount(), XS8_LX, 480);
      $stroke(ctx, "drawImage", xs8_hills(), XS8_LX, 680);
    });
    $part(ctx, "lights", CX, 810, W, 320, () => {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (const [i, h] of XS8_HOUSES.entries()) {
        ctx.globalAlpha = (0.25 + 0.15 * Math.sin(t * (2 + i) + i * 2)) * xs8_A;
        $stroke(ctx, "drawImage", tintDot("#ffb860"), h.x - 34 * h.s, h.y - 46 * h.s, 68 * h.s, 52 * h.s);
      }
      ctx.restore();
    });
    $part(ctx, "backdrop", CX, 940, W, 280, () => $stroke(ctx, "drawImage", xs8_field(), XS8_LX, 800));
    $part(ctx, "effect", CX, 940, W, 280, () => xs8_glints(ctx, t));
    const t1 = xs8_tree(1);
    if (t1) {
      for (const [x, y, h] of [[250, 1046, 430], [1700, 1040, 400]]) $part(ctx, "tree", x, y - h / 2, h * 2 / 3, h, () => $stroke(ctx, "drawImage", t1, x - h / 3, y - h, h * 2 / 3, h));
    }
    xs8_gifts(ctx, t);
    if (t < T.back) {
      xs8_dust(ctx, t, T.enter, T.back);
      const S = xs8_at(t);
      if (S) xs8_teamAt(ctx, S, t < T.ret + 0.2 && t > T.ret ? lin(t, T.ret, T.ret + 0.2) : 1);
    }
    const t0 = xs8_tree(0);
    if (t0) {
      for (const [x, y, h] of [[40, 1130, 800], [1890, 1140, 860]]) $part(ctx, "tree", x, y - h / 2, h * 2 / 3, h, () => $stroke(ctx, "drawImage", t0, x - h / 3, y - h, h * 2 / 3, h));
    }
    ctx.restore();
    $part(ctx, "snow", CX, CY, W, H, () => xs8_snow(ctx, t, false));
    xs8_boom(ctx, t);
    const ck = lin(t, T.card, T.card + 0.46);
    if (ck > 0) {
      ctx.save();
      const s = 1 + pk * 0.015;
      ctx.translate(XS8_CARD.x, XS8_CARD.y);
      ctx.scale(s, s);
      ctx.translate(-XS8_CARD.x, -XS8_CARD.y);
      xs8_card(ctx, t, ck, n * lin(t, T.type0, T.type1), ck >= 1 && t >= T.type1);
      ctx.restore();
    }
    if (t >= T.back) {
      ctx.save();
      xs8_camOn(ctx, cam, 1);
      xs8_dust(ctx, t, T.enter, T.back);
      ctx.restore();
    }
    xs8_dive(ctx, t);
    if (t >= T.title - 0.05) $part(ctx, "effect", XS8_TITLE.x, XS8_TITLE.y, 1060, 210, () => {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha *= 0.3 + 0.08 * Math.sin(t * 3);
      $stroke(ctx, "drawImage", tintDot("#ff8aa0"), XS8_TITLE.x - 600, XS8_TITLE.y - 170, 1200, 340);
      ctx.restore();
    });
    heroTitle(ctx, t, XS8_TITLE.x, XS8_TITLE.y, lin(t, T.title, T.title + 0.2), { maxW: 1060, s: 1.02, rot: -0.035, depth: 16, pk: pk + 0.12 + 0.12 * Math.sin(t * 3.1), ext: ["#5a1020", "#7c1a30"] });
    if (t >= T.title) ringBurst(ctx, XS8_TITLE.x, XS8_TITLE.y, t - T.title - 0.1, { r0: 100, r1: 1100, sq: 0.4, w: 34, dur: 0.5, col: "#ffd6de" });
    xs8_gather(ctx, t);
    xs8_amount(ctx, t, pk);
    xs8_girl(ctx, t, lin(t, T.girl, T.girl + 0.55), pk);
    $part(ctx, "snow", CX, CY, W, H, () => xs8_snow(ctx, t, true));
    ctx.restore();
    if (t >= B && t < B + 0.5) $part(ctx, "effect", CX, CY, W, H, () => {
      flash(ctx, (1 - lin(t, B, B + 0.14)) * 0.9, "#fffaf0");
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      flash(ctx, (1 - lin(t, B, B + 0.5)) * 0.25, "#ffd9a0");
      ctx.restore();
    });
    if (t >= T.amt && t < T.amt + 0.15) $part(ctx, "effect", CX, CY, W, H, () => flash(ctx, (1 - lin(t, T.amt, T.amt + 0.15)) * 0.2, "#fff3c8"));
    ctx.restore();
  }
  function xs8_girl(ctx, t, k, pk) {
    if (k <= 0 || !GIRL) return;
    const e = eo5(k), gh = XS8_GIRL.h * (1 + pk * 0.012), gx = XS8_GIRL.x + (1 - e) * 720 + Math.sin(t * 1.3) * 5, gy = H - gh / 2 + 70 + (1 - e) * 160 + Math.sin(t * 2.2) * 7, rot = 0.03 + Math.sin(t * 1.6) * 0.012 + (1 - e) * 0.12;
    $part(ctx, "figure", gx, gy, gh * GIRL.width / GIRL.height, gh, () => {
      if (k < 1) for (let i = 2; i >= 1; i--) drawImg(ctx, GIRL, gx + i * 90 * (1 - e), gy + i * 20 * (1 - e), gh, rot, 0.18 * (1 - k));
      if ((PAL[CFG.pal] || PAL.gold).rainbow || !GIRL_SIL) {
        girlV2(ctx, gx, gy, gh, t, { rot, piece: false });
        if (GIRL.width === xs8_defW && GIRL.height === xs8_defH) xs8_hatOn(ctx, gx, gy, gh, rot);
        return;
      }
      const S = xs8_girlSprite(), sc = gh / S.gh;
      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(rot);
      ctx.scale(sc, sc);
      $stroke(ctx, "drawImage", S.c, -S.cx, -S.cy);
      ctx.restore();
      if (DBG.on) {
        const [fx, fy] = facePos(gx, gy, gh), r = FACE.s * gh * 0.5;
        dbgBox(ctx, "face", "girl", fx - r, fy - r * 0.85, fx + r, fy + r * 1.05);
      }
    });
  }
  function xs8_girlSprite() {
    const pal = PAL[CFG.pal] || PAL.gold, col = pal.edge[1], hat = GIRL.width === xs8_defW && GIRL.height === xs8_defH;
    if (xs8_gs && xs8_gs.img === GIRL && xs8_gs.col === col && xs8_gs.hat === hat) return xs8_gs;
    const gh = XS8_GIRL.h, w = GIRL.width * gh / GIRL.height, px = 70, top = 180, c = mk(Math.ceil(w + px * 2), Math.ceil(gh + top + 24)), x = c.getContext("2d"), cx = px + w / 2, cy = top + gh / 2;
    outlineV2(x, GIRL_SIL, cx, cy, gh, 0, col, Math.max(8, gh * 8e-3));
    outlineV2(x, GIRL_SIL, cx, cy, gh, 0, "#fff", Math.max(4, gh * 35e-4), 10);
    drawImg(x, GIRL, cx, cy, gh, 0);
    if (hat) xs8_hatOn(x, cx, cy, gh, 0);
    xs8_gs = { img: GIRL, col, hat, c, cx, cy, gh };
    return xs8_gs;
  }
  function xs8_hatOn(x, gx, gy, gh, rot) {
    const [fx, fy] = facePos(gx, gy, gh), hx = fx + 4e-3 * gh - gx, hy = fy - 0.094 * gh - gy, c = Math.cos(rot), s = Math.sin(rot), sc = gh / 1e3;
    x.save();
    x.translate(gx + hx * c - hy * s, gy + hx * s + hy * c);
    x.rotate(rot - 0.14);
    x.scale(sc, sc);
    $stroke(x, "drawImage", xs8_hat(), -132, -156);
    x.restore();
  }
  function xs8_hat() {
    return xs8_cv("hat", 330, 230, (x) => {
      x.translate(132, 156);
      const cone = () => {
        x.beginPath();
        x.moveTo(-80, -4);
        x.bezierCurveTo(-78, -66, -34, -116, 24, -122);
        x.bezierCurveTo(70, -126, 110, -100, 128, -56);
        x.bezierCurveTo(116, -62, 98, -76, 80, -80);
        x.bezierCurveTo(70, -56, 76, -28, 80, -4);
        x.closePath();
      };
      const fur = (pad) => {
        for (let i = 0; i < 11; i++) {
          const bx = -84 + i * 16.8, by = Math.sin(i * 1.7) * 3, r = 17 + R(i, 931) * 5 + pad;
          x.moveTo(bx + r, by);
          x.arc(bx, by, r, 0, 7);
        }
      };
      x.fillStyle = "#ffffff";
      x.strokeStyle = "#ffffff";
      x.lineWidth = 12;
      x.lineJoin = "round";
      cone();
      $stroke(x, "fill");
      $stroke(x, "stroke");
      x.beginPath();
      fur(6);
      $stroke(x, "fill");
      x.beginPath();
      x.arc(128, -54, 30, 0, 7);
      $stroke(x, "fill");
      let gr = x.createLinearGradient(-70, -120, 90, 0);
      gr.addColorStop(0, "#ff8c95");
      gr.addColorStop(0.38, "#ea3a52");
      gr.addColorStop(1, "#8e122d");
      cone();
      x.fillStyle = gr;
      $stroke(x, "fill");
      x.save();
      cone();
      x.clip();
      x.filter = "blur(4px)";
      x.globalAlpha = 0.5;
      x.strokeStyle = "#ffd6dc";
      x.lineWidth = 9;
      x.beginPath();
      x.moveTo(-66, -10);
      x.bezierCurveTo(-62, -60, -30, -98, 18, -108);
      $stroke(x, "stroke");
      x.globalAlpha = 0.45;
      x.fillStyle = "#5a0a1e";
      x.beginPath();
      x.ellipse(0, 4, 96, 22, 0, 0, 7);
      $stroke(x, "fill");
      x.beginPath();
      x.ellipse(96, -70, 24, 30, 0.6, 0, 7);
      $stroke(x, "fill");
      x.restore();
      gr = x.createLinearGradient(0, -24, 0, 24);
      gr.addColorStop(0, "#ffffff");
      gr.addColorStop(0.6, "#f1f2fa");
      gr.addColorStop(1, "#c4c9e2");
      for (let i = 0; i < 11; i++) {
        const bx = -84 + i * 16.8, by = Math.sin(i * 1.7) * 3, r = 17 + R(i, 931) * 5, g2 = x.createRadialGradient(bx - r * 0.3, by - r * 0.45, 1, bx, by, r);
        g2.addColorStop(0, "#ffffff");
        g2.addColorStop(0.65, "#f2f3fa");
        g2.addColorStop(1, "#c9cee6");
        x.fillStyle = g2;
        x.beginPath();
        x.arc(bx, by, r, 0, 7);
        $stroke(x, "fill");
      }
      gr = x.createRadialGradient(119, -64, 3, 128, -54, 26);
      gr.addColorStop(0, "#ffffff");
      gr.addColorStop(0.7, "#eef0f8");
      gr.addColorStop(1, "#c3c8e0");
      x.fillStyle = gr;
      x.beginPath();
      x.arc(128, -54, 24, 0, 7);
      $stroke(x, "fill");
    });
  }
  function xs8_amount(ctx, t, pk) {
    const T = XS8_T, k = lin(t, T.amt, T.amt + 0.16);
    if (k <= 0) return;
    const A = XS8_AMT;
    $part(ctx, "effect", A.x, A.y, 1040, 300, () => {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha *= 0.35 + 0.08 * Math.sin(t * 2.6) + 0.5 * Math.exp(-(t - T.amt) * 3);
      $stroke(ctx, "drawImage", tintDot("#ffc85a"), A.x - 520, A.y - 150, 1040, 300);
      ctx.restore();
    });
    const gold = ctx.createLinearGradient(0, -72, 0, 72);
    gold.addColorStop(0, "#fffdf0");
    gold.addColorStop(0.42, "#ffe589");
    gold.addColorStop(0.72, "#ffb52e");
    gold.addColorStop(1, "#e27a12");
    wordV2(ctx, P.amountText, A.x, A.y, k, { piece: "amount", s: 0.92, maxW: 1080, rot: -0.03, fill: gold, stroke: "#3c0d1e", depth: 9, big: 2.5, beat: pk * 0.04 });
    ringBurst(ctx, A.x, A.y, t - T.amt, { r0: 60, r1: 900, sq: 0.36, w: 30, dur: 0.55, col: "#ffe9a8" });
    shardsV2(ctx, A.x, A.y, t - T.amt - 0.02, 30);
  }
  function xs8_gather(ctx, t) {
    const q = lin(t, 6.5, XS8_T.amt);
    if (q <= 0 || q >= 1) return;
    const A = XS8_AMT;
    $part(ctx, "confetti", A.x, A.y, 980, 440, () => {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < 70; i++) {
        const st = R(i, 1001) * 0.35, k = clamp((q - st) / (1 - st));
        if (k <= 0) continue;
        const e = eio(k), an = R(i, 1002) * 6.283 + e * 3.4, r = (1 - e) * (360 + R(i, 1003) * 420), s = 5 + R(i, 1004) * 10;
        ctx.globalAlpha = Math.sin(k * Math.PI) * 0.85 + 0.1;
        $stroke(ctx, "drawImage", tintDot(i % 3 ? "#ffd877" : "#ffffff"), A.x + Math.cos(an) * r * 1.4 - s, A.y + Math.sin(an) * r * 0.55 - s, s * 2, s * 2);
      }
      ctx.globalAlpha = q * 0.55;
      $stroke(ctx, "drawImage", tintDot("#ffcf66"), A.x - 340 * q, A.y - 130 * q, 680 * q, 260 * q);
      ctx.restore();
    });
  }
  function xs8_dive(ctx, t) {
    const T = XS8_T;
    if (t < T.back || t > T.boom + 0.16) return;
    const D = xs8_dive0(), R3 = xs8_dive3(t), u = R3 ? R3.u : 1;
    $part(ctx, "effect", CX, CY, W, H, () => {
      xs8_streaks(ctx, t, D.vp[0], D.vp[1], lin(t, 5.55, 5.95) * (1 - lin(t, T.boom, T.boom + 0.12)) * (0.6 + 0.4 * u));
      xs8_diveTrail(ctx, t);
      if (t < T.back + 0.35) {
        const [x, y] = xs8_proj(R3.X, R3.Y, R3.Z), q = lin(t, T.back, T.back + 0.35);
        star4(ctx, x + 60, y - 10, 30 + 90 * eo(q), "#fff6dc", Math.sin(q * Math.PI));
      }
    });
    const parts = xs8_diveParts(t);
    const front = (q, lx, ly) => {
      const c = Math.cos(q.rot), s = Math.sin(q.rot), X = lx * q.s * q.fk, Y = ly * q.s;
      return [q.x + X * c - Y * s, q.y + X * s + Y * c];
    };
    let left = 0, right = W, top = 0, bottom = H;
    if (window.alertPiecePainter) {
      const visible = parts.length ? parts : xs8_diveParts(t - 3 * 0.028);
      if (!visible.length) return;
      left = top = Infinity;
      right = bottom = -Infinity;
      for (const q of visible) {
        const box = XS8_PB[q.kind === "s" ? "s" : "p"];
        for (const x of [box.x0, box.x1]) for (const y of [box.y0, box.y1]) {
          const [px, py] = front(q, x, y);
          left = Math.min(left, px);
          right = Math.max(right, px);
          top = Math.min(top, py);
          bottom = Math.max(bottom, py);
        }
      }
    }
    $part(ctx, "sleigh", (left + right) / 2, (top + bottom) / 2, right - left, bottom - top, () => {
      if (u > 0.55) for (const k of [3, 2, 1]) for (const q of xs8_diveParts(t - k * 0.028)) xs8_drawPart(ctx, q, 0.13 * lin(u, 0.55, 0.8));
      const sl = parts.find((q) => q.kind === "s"), pr = parts.filter((q) => q.kind !== "s");
      if (sl && pr.length) {
        ctx.save();
        ctx.strokeStyle = "#d7ad62";
        ctx.lineCap = "round";
        ctx.globalAlpha *= 0.9;
        let [ax, ay] = front(sl, 76, -20);
        for (const q of pr.slice().sort((a, b) => b.Z - a.Z)) {
          const [bx, by] = front(q, 44, -24);
          ctx.globalAlpha = 0.9 * Math.min(sl.a, q.a);
          ctx.lineWidth = Math.max(1.5, 2.2 * Math.min(sl.s, q.s));
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.lineTo(bx, by);
          $stroke(ctx, "stroke");
          [ax, ay] = front(q, 50, -20);
        }
        ctx.restore();
      }
      for (const q of parts) xs8_drawPart(ctx, q, q.a);
    });
  }
  function xs8_drawPart(ctx, q, a) {
    const B = XS8_PB[q.kind === "s" ? "s" : "p"], K = XS8_PK, p = XS8_PP, c = xs8_part(q.kind === "s" ? "s" : q.kind, q.kind === "s" ? 0 : q.f);
    ctx.save();
    ctx.globalAlpha *= a;
    ctx.translate(q.x, q.y);
    ctx.rotate(q.rot);
    ctx.scale(q.s * q.fk / K, q.s / K);
    $stroke(ctx, "drawImage", c, -(p - B.x0) * K, -(p - B.y0) * K);
    ctx.restore();
  }
  function xs8_part(kind, f) {
    const B = XS8_PB[kind === "s" ? "s" : "p"], K = XS8_PK, p = XS8_PP;
    return xs8_cv("pt" + kind + f, (B.x1 - B.x0 + p * 2) * K, (B.y1 - B.y0 + p * 2) * K, (x, c) => {
      const place = (q) => q.setTransform(K, 0, 0, K, (p - B.x0) * K, (p - B.y0) * K);
      const paint = (q, e, rim2) => {
        const C = rim2 ? { far: rim2, farLeg: rim2, near: rim2, nearLeg: rim2, body: rim2, dark: rim2 } : { far: "#0e1130", farLeg: "#0a0c26", near: "#171c3c", nearLeg: "#10142f", body: "#231a3a", dark: "#2a1a34" };
        if (kind === "s") {
          xs8_sleigh(q, e, C.body, C.dark, !rim2);
          return;
        }
        const ph = f / 6;
        q.save();
        q.translate(16, -9);
        q.scale(0.94, 0.94);
        xs8_deer(q, ph + 0.27, e, C.far, C.farLeg);
        q.restore();
        xs8_deer(q, ph, e, C.near, C.nearLeg, rim2 ? void 0 : kind === "l");
      };
      const rim = mk(c.width, c.height), r = rim.getContext("2d");
      place(r);
      paint(r, 3.4, "#e2e8ff");
      x.filter = "blur(6px)";
      x.globalAlpha = 0.85;
      $stroke(x, "drawImage", rim, 0, 0);
      x.filter = "none";
      x.globalAlpha = 1;
      $stroke(x, "drawImage", rim, 0, 0);
      place(x);
      paint(x, 0, null);
    });
  }
  function xs8_deer(x, ph, e, col, far, nose) {
    const A = ph * 6.2832;
    x.fillStyle = far;
    x.strokeStyle = far;
    xs8_legs(x, A + 0.8, e, [28, 4], [-46, 2]);
    xs8_antler(x, 57, -64, 0.94, 4.2, e);
    x.fillStyle = col;
    x.strokeStyle = col;
    x.beginPath();
    x.moveTo(-50, -16);
    x.bezierCurveTo(-32, -25, 4, -21, 26, -25);
    x.bezierCurveTo(36, -30, 46, -46, 56, -60);
    x.bezierCurveTo(60, -68, 70, -70, 78, -64);
    x.bezierCurveTo(86, -58, 94, -52, 100, -47);
    x.bezierCurveTo(105, -43, 102, -37, 96, -38);
    x.bezierCurveTo(88, -38, 78, -41, 70, -42);
    x.bezierCurveTo(64, -38, 58, -30, 55, -22);
    x.lineTo(60, -16);
    x.lineTo(54, -13);
    x.lineTo(57, -7);
    x.lineTo(51, -4);
    x.bezierCurveTo(50, 8, 42, 18, 28, 20);
    x.bezierCurveTo(8, 23, -22, 22, -38, 17);
    x.bezierCurveTo(-54, 14, -63, 2, -60, -7);
    x.bezierCurveTo(-59, -12, -55, -15, -50, -16);
    x.closePath();
    $stroke(x, "fill");
    if (e) {
      x.lineWidth = e;
      x.lineJoin = "round";
      $stroke(x, "stroke");
    }
    x.beginPath();
    x.moveTo(64, -62);
    x.quadraticCurveTo(52, -75, 45, -73);
    x.quadraticCurveTo(51, -64, 59, -58);
    $stroke(x, "fill");
    if (e) $stroke(x, "stroke");
    x.beginPath();
    x.moveTo(-52, -15);
    x.quadraticCurveTo(-64, -27, -62, -31);
    x.quadraticCurveTo(-55, -25, -47, -17);
    $stroke(x, "fill");
    if (e) $stroke(x, "stroke");
    xs8_legs(x, A, e, [36, 8], [-42, 6]);
    xs8_antler(x, 62, -66, 1, 4.6, e);
    if (nose === void 0) return;
    x.lineCap = "round";
    x.lineJoin = "round";
    x.strokeStyle = "rgba(132,148,214,0.5)";
    x.lineWidth = 2.2;
    x.beginPath();
    x.moveTo(-44, -19);
    x.bezierCurveTo(-28, -26, 4, -22, 25, -26);
    x.bezierCurveTo(35, -31, 45, -46, 55, -60);
    $stroke(x, "stroke");
    x.strokeStyle = "rgba(170,182,232,0.62)";
    x.lineWidth = 2.4;
    x.beginPath();
    for (const [a, b, c, d] of [[63, -36, 55, -25], [60, -28, 52, -15], [57, -20, 50, -7], [53, -12, 46, 1]]) {
      x.moveTo(a, b);
      x.quadraticCurveTo((a + c) / 2 - 3, (b + d) / 2, c, d);
    }
    $stroke(x, "stroke");
    x.fillStyle = "#273064";
    x.beginPath();
    x.moveTo(66, -62);
    x.bezierCurveTo(76, -66, 88, -56, 99, -47);
    x.bezierCurveTo(102, -43, 99, -39, 94, -40);
    x.bezierCurveTo(86, -41, 76, -44, 70, -45);
    x.bezierCurveTo(66, -50, 64, -57, 66, -62);
    $stroke(x, "fill");
    x.fillStyle = "#343e7a";
    x.beginPath();
    x.ellipse(95, -43.5, 6.5, 4.4, 0.45, 0, 7);
    $stroke(x, "fill");
    x.strokeStyle = "#090b22";
    x.lineWidth = 1.4;
    x.beginPath();
    x.moveTo(97, -38.5);
    x.quadraticCurveTo(92, -38, 88, -40);
    $stroke(x, "stroke");
    x.fillStyle = "#eef1ff";
    x.beginPath();
    x.ellipse(77.5, -56.5, 2.6, 2, 0.4, 0, 7);
    $stroke(x, "fill");
    x.fillStyle = "#0a0c24";
    x.beginPath();
    x.arc(78.2, -56.2, 1.2, 0, 7);
    $stroke(x, "fill");
    x.strokeStyle = "rgba(206,214,255,0.7)";
    x.lineWidth = 1.3;
    x.beginPath();
    x.moveTo(62, -66);
    x.bezierCurveTo(52, -88, 40, -104, 44, -124);
    x.bezierCurveTo(46, -136, 56, -144, 68, -148);
    $stroke(x, "stroke");
    x.strokeStyle = "#a82a44";
    x.lineWidth = 5;
    x.lineCap = "round";
    x.beginPath();
    x.moveTo(44, -40);
    x.quadraticCurveTo(50, -28, 56, -20);
    $stroke(x, "stroke");
    x.fillStyle = "#ffd77a";
    x.beginPath();
    x.arc(54, -14, 3.6, 0, 7);
    $stroke(x, "fill");
    x.fillStyle = "#fff6d8";
    x.beginPath();
    x.arc(53, -15.2, 1.3, 0, 7);
    $stroke(x, "fill");
    if (nose) {
      x.save();
      x.globalCompositeOperation = "lighter";
      $stroke(x, "drawImage", tintDot("#ff4a40"), 100 - 16, -41 - 16, 32, 32);
      x.restore();
      x.fillStyle = "#ff6a5a";
      x.beginPath();
      x.arc(101, -41.5, 3.6, 0, 7);
      $stroke(x, "fill");
    }
  }
  function xs8_antler(x, bx, by, k, w, e) {
    x.lineWidth = w + e;
    x.lineCap = "round";
    x.lineJoin = "round";
    x.beginPath();
    x.moveTo(bx, by);
    x.bezierCurveTo(bx - 10 * k, by - 22 * k, bx - 22 * k, by - 40 * k, bx - 18 * k, by - 58 * k);
    x.bezierCurveTo(bx - 16 * k, by - 70 * k, bx - 6 * k, by - 78 * k, bx + 6 * k, by - 82 * k);
    $stroke(x, "stroke");
    x.lineWidth = w * 0.72 + e;
    x.beginPath();
    for (const [a, b, c, d] of [[-2, -6, 16, -13], [-5, -15, 14, -24], [-14, -33, 2, -46], [-19, -50, -5, -66], [-17, -62, -31, -73]]) {
      x.moveTo(bx + a * k, by + b * k);
      x.quadraticCurveTo(bx + (a + c) * 0.5 * k, by + Math.min(b, d) * k, bx + c * k, by + d * k);
    }
    $stroke(x, "stroke");
  }
  function xs8_legs(x, A, e, front, hind) {
    const fa = 0.55 + 0.45 * Math.sin(A), ha = 2.05 + 0.3 * Math.sin(A + Math.PI);
    xs8_limb(x, front[0], front[1], fa, 24, fa + 1.3 + 0.5 * Math.cos(A), 24, 15, 8, 6, e);
    xs8_limb(x, hind[0], hind[1], ha, 27, ha + 0.5 + 0.25 * Math.cos(A + Math.PI), 31, 22, 9, 6.5, e);
  }
  function xs8_limb(x, ax, ay, a1, l1, a2, l2, w0, w1, w2, e) {
    const kx = ax + Math.cos(a1) * l1, ky = ay + Math.sin(a1) * l1, hx = kx + Math.cos(a2) * l2, hy = ky + Math.sin(a2) * l2;
    xs8_taper(x, ax, ay, kx, ky, w0 + e, w1 + e);
    xs8_taper(x, kx, ky, hx, hy, w1 + e, w2 + e);
    x.beginPath();
    x.ellipse(hx + Math.cos(a2) * 2.5, hy + Math.sin(a2) * 2.5, (w2 + 4 + e) / 2, (w2 + 1.5 + e) / 2, a2, 0, 7);
    $stroke(x, "fill");
  }
  function xs8_taper(x, ax, ay, bx, by, wa, wb) {
    const d = Math.hypot(bx - ax, by - ay) || 1, nx = -(by - ay) / d, ny = (bx - ax) / d;
    x.beginPath();
    x.moveTo(ax + nx * wa / 2, ay + ny * wa / 2);
    x.lineTo(bx + nx * wb / 2, by + ny * wb / 2);
    x.lineTo(bx - nx * wb / 2, by - ny * wb / 2);
    x.lineTo(ax - nx * wa / 2, ay - ny * wa / 2);
    x.closePath();
    $stroke(x, "fill");
    x.beginPath();
    x.moveTo(ax + wa / 2, ay);
    x.arc(ax, ay, wa / 2, 0, 7);
    x.moveTo(bx + wb / 2, by);
    x.arc(bx, by, wb / 2, 0, 7);
    $stroke(x, "fill");
  }
  function xs8_sleigh(x, e, body, dark, detail) {
    x.strokeStyle = body;
    x.lineCap = "round";
    x.lineJoin = "round";
    const runner = () => {
      x.beginPath();
      x.moveTo(-124, 44);
      x.bezierCurveTo(-138, 50, -130, 62, -112, 62);
      x.bezierCurveTo(-60, 66, 20, 66, 72, 60);
      x.bezierCurveTo(98, 56, 114, 40, 110, 22);
      x.bezierCurveTo(107, 10, 94, 10, 94, 20);
      x.bezierCurveTo(94, 27, 102, 28, 103, 22);
    };
    x.lineWidth = 5 + e;
    runner();
    $stroke(x, "stroke");
    x.lineWidth = 4 + e;
    x.beginPath();
    for (const sx of [-84, -24, 36]) {
      x.moveTo(sx, 38);
      x.lineTo(sx + 2, 62);
    }
    $stroke(x, "stroke");
    const shell = () => {
      x.beginPath();
      x.moveTo(-100, 42);
      x.bezierCurveTo(-116, 22, -120, -16, -110, -42);
      x.bezierCurveTo(-104, -60, -84, -60, -86, -46);
      x.bezierCurveTo(-88, -36, -80, -26, -66, -24);
      x.lineTo(12, -22);
      x.bezierCurveTo(34, -24, 50, -34, 62, -50);
      x.bezierCurveTo(70, -62, 88, -62, 86, -48);
      x.bezierCurveTo(84, -38, 72, -40, 74, -30);
      x.bezierCurveTo(76, -6, 64, 28, 40, 42);
      x.closePath();
    };
    x.fillStyle = dark;
    x.strokeStyle = dark;
    x.lineWidth = e;
    x.save();
    x.translate(-96, -82);
    x.rotate(-0.35);
    $stroke(x, "fillRect", -11 - e / 2, -11 - e / 2, 22 + e, 20 + e);
    x.restore();
    x.beginPath();
    x.ellipse(-76, -50, 34 + e / 2, 30 + e / 2, -0.2, 0, 7);
    $stroke(x, "fill");
    x.beginPath();
    x.moveTo(-72, -76);
    x.lineTo(-60, -93);
    x.lineTo(-52, -87);
    x.lineTo(-62, -73);
    x.closePath();
    $stroke(x, "fill");
    if (e) $stroke(x, "stroke");
    x.beginPath();
    x.ellipse(-34, -40, 26 + e / 2, 25 + e / 2, 0, 0, 7);
    $stroke(x, "fill");
    x.beginPath();
    x.arc(-22, -72, 12 + e / 2, 0, 7);
    $stroke(x, "fill");
    x.beginPath();
    x.ellipse(-13, -63, 9 + e / 2, 13 + e / 2, 0.3, 0, 7);
    $stroke(x, "fill");
    x.beginPath();
    x.moveTo(-10, -78);
    x.bezierCurveTo(-12, -94, -24, -102, -36, -98);
    x.bezierCurveTo(-42, -96, -46, -90, -48, -86);
    x.lineTo(-40, -86);
    x.bezierCurveTo(-38, -84, -36, -80, -35, -77);
    x.closePath();
    $stroke(x, "fill");
    if (e) $stroke(x, "stroke");
    x.beginPath();
    x.arc(-48, -86, 5.5 + e / 2, 0, 7);
    $stroke(x, "fill");
    x.lineWidth = 9 + e;
    x.beginPath();
    x.moveTo(-24, -50);
    x.lineTo(2, -46);
    $stroke(x, "stroke");
    x.fillStyle = body;
    x.strokeStyle = body;
    shell();
    $stroke(x, "fill");
    if (e) {
      x.lineWidth = e;
      $stroke(x, "stroke");
    }
    if (!detail) return;
    x.save();
    shell();
    x.clip();
    const gr = x.createLinearGradient(0, -60, 0, 44);
    gr.addColorStop(0, "rgba(120,30,58,0.55)");
    gr.addColorStop(1, "rgba(40,10,30,0)");
    x.fillStyle = gr;
    $stroke(x, "fillRect", -130, -70, 230, 120);
    x.restore();
    x.strokeStyle = "#e8c070";
    x.lineWidth = 2.4;
    x.beginPath();
    x.moveTo(-100, 40);
    x.bezierCurveTo(-116, 22, -120, -16, -110, -42);
    x.bezierCurveTo(-104, -60, -84, -60, -86, -46);
    x.moveTo(12, -22);
    x.bezierCurveTo(34, -24, 50, -34, 62, -50);
    x.bezierCurveTo(70, -62, 88, -62, 86, -48);
    $stroke(x, "stroke");
    x.lineWidth = 1.6;
    x.beginPath();
    x.moveTo(-96, 30);
    x.bezierCurveTo(-40, 34, 20, 32, 52, 24);
    $stroke(x, "stroke");
    star4(x, -30, 8, 10, "#ffd884", 0.95);
    x.strokeStyle = "#e2b866";
    x.lineWidth = 3;
    runner();
    $stroke(x, "stroke");
    x.strokeStyle = "rgba(255,244,210,0.8)";
    x.lineWidth = 1;
    runner();
    $stroke(x, "stroke");
    x.fillStyle = "#aeb6d8";
    x.beginPath();
    x.ellipse(-22, -78, 13, 3.5, 0, 0, 7);
    $stroke(x, "fill");
    x.beginPath();
    x.arc(-48, -86, 5, 0, 7);
    $stroke(x, "fill");
    x.fillStyle = "rgba(174,182,216,0.75)";
    x.beginPath();
    x.ellipse(-12, -61, 7, 10, 0.3, 0, 7);
    $stroke(x, "fill");
    x.save();
    x.globalCompositeOperation = "lighter";
    $stroke(x, "drawImage", tintDot("#ffc764"), 92 - 22, -36 - 22, 44, 44);
    x.restore();
    x.strokeStyle = "#7a5a30";
    x.lineWidth = 1.4;
    x.beginPath();
    x.moveTo(86, -48);
    x.lineTo(92, -40);
    $stroke(x, "stroke");
    x.fillStyle = "#fff0c0";
    x.beginPath();
    x.arc(92, -36, 3.4, 0, 7);
    $stroke(x, "fill");
  }
  function xs8_diveTrail(ctx, t) {
    const T = XS8_T, dt = 0.011, base = Math.floor(t / dt), cr = xs8_crystal();
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let k = 0; k < 110; k++) {
      const id = base - k, te = id * dt, age = t - te;
      if (te < T.back || te > T.boom + 0.06 || age < 0 || age > 1.1) continue;
      const R3 = xs8_dive3(te);
      if (!R3 || R3.Z < 120) continue;
      const [hx, hy, hz] = R3.h, bx = R3.X - hx * 130, by = R3.Y - hy * 130 + 46, bz = R3.Z - hz * 130;
      if (bz < 90) continue;
      const [x0, y0, s] = xs8_proj(bx, by, bz), q = age / 1.1, an = R(id, 911) * 6.283, spr = (26 + R(id, 912) * 70) * age * Math.max(0.4, s);
      const x = x0 + Math.cos(an) * spr, y = y0 + Math.sin(an) * spr * 0.7 + age * age * 60 * Math.max(0.4, s), a = Math.pow(1 - q, 1.4);
      if (id % 4 === 0) {
        const z2 = (14 + R(id, 913) * 22) * Math.max(0.35, s) * (1 - q * 0.4);
        ctx.globalAlpha = a * 0.9;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(age * 4 * (id % 8 ? 1 : -1));
        $stroke(ctx, "drawImage", cr, -z2 / 2, -z2 / 2, z2, z2);
        ctx.restore();
        continue;
      }
      const z = (5 + R(id, 914) * 12) * Math.max(0.4, s * 1.4) * (1 - q * 0.5);
      ctx.globalAlpha = a;
      $stroke(ctx, "drawImage", tintDot(id % 5 ? "#ffd88a" : "#ffffff"), x - z, y - z, z * 2, z * 2);
      if (id % 6 === 1) star4(ctx, x, y, z * 1.6, "#fff3c4", a * 0.9);
    }
    ctx.restore();
  }
  function xs8_crystal() {
    return xs8_cv("crys", 100, 100, (x) => {
      x.translate(50, 50);
      x.strokeStyle = "#ffffff";
      x.lineCap = "round";
      x.shadowColor = "rgba(190,220,255,0.95)";
      x.shadowBlur = 8;
      x.lineWidth = 3.4;
      x.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = k * Math.PI / 3, c = Math.cos(a), s = Math.sin(a);
        x.moveTo(0, 0);
        x.lineTo(c * 38, s * 38);
        for (const [d, l] of [[15, 11], [26, 8]]) for (const sg of [-1, 1]) {
          const b = a + sg * 0.8;
          x.moveTo(c * d, s * d);
          x.lineTo(c * d + Math.cos(b) * l, s * d + Math.sin(b) * l);
        }
      }
      $stroke(x, "stroke");
      x.fillStyle = "#ffffff";
      x.beginPath();
      x.arc(0, 0, 5, 0, 7);
      $stroke(x, "fill");
    });
  }
  function xs8_streaks(ctx, t, cx, cy, a) {
    if (a <= 0) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.lineCap = "round";
    for (let i = 0; i < 46; i++) {
      const an = R(i, 991) * 6.283, d0 = 160 + (R(i, 992) * 900 + t * 2400) % 1300, len = 60 + R(i, 993) * 220;
      ctx.globalAlpha = a * (0.25 + R(i, 994) * 0.5);
      ctx.strokeStyle = i % 3 ? "#fff4d8" : "#ffd88a";
      ctx.lineWidth = 1.5 + R(i, 995) * 3;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(an) * d0, cy + Math.sin(an) * d0 * 0.8);
      ctx.lineTo(cx + Math.cos(an) * (d0 + len), cy + Math.sin(an) * (d0 + len) * 0.8);
      $stroke(ctx, "stroke");
    }
    ctx.restore();
  }
  function xs8_card(ctx, t, k, rev, ok) {
    const C = XS8_CARD, bg = xs8_cardBg(), s = k < 1 ? 0.15 + 0.85 * eback(k, 1.5) : 1, y = mixv(900, C.y, eo(k));
    ctx.save();
    ctx.translate(C.x, y);
    ctx.rotate((1 - eo(k)) * -0.14);
    ctx.scale(s, s);
    ctx.translate(-C.x, -C.y);
    $part(ctx, "plate", C.x, C.y, C.w, C.h, () => $stroke(ctx, "drawImage", bg, C.x - bg.width / 2, C.y - bg.height / 2));
    const fam = nwFont(24).split("px ")[1];
    $part(ctx, "message", C.x, C.y + 32, C.w - 130, C.h - 124, () => {
      if (P.msg) drawMsg(ctx, P.msg, C.x, C.y + 32, C.w - 130, C.h - 124, { max: 58, min: 26, fill: "#4a2232", fam, reveal: rev, box: ok });
      else {
        ctx.save();
        ctx.globalAlpha *= clamp(rev / 6);
        nwFitDraw(ctx, LX("thanks"), LX("thanks"), C.x, C.y + 26, C.w - 200, nwFont(78), "#4a2232", "center", ok && rev >= 6 ? "msg" : null);
        ctx.restore();
      }
      if (P.msg && rev < msgLen() && Math.floor(t * 4) % 2) {
        ctx.fillStyle = "rgba(74,34,50,0.6)";
        $stroke(ctx, "fillRect", C.x + C.w / 2 - 84, C.y + C.h / 2 - 70, 18, 34);
      }
    });
    xs8_ribbon(ctx, C.x, C.y - C.h / 2 + 4, ok);
    $part(ctx, "accent", C.x, C.y, C.w, C.h, () => {
      for (let i = 0; i < 4; i++) {
        const ph = (t * 0.7 + i * 0.25) % 1, sp = Math.sin(ph * Math.PI);
        star4(ctx, C.x + [-1, 1, -1, 1][i] * (C.w / 2 - 6), C.y + [-1, -1, 1, 1][i] * (C.h / 2 - 6), 8 + sp * 16, "#fff6d0", sp * ctx.globalAlpha);
      }
    });
    ctx.restore();
  }
  function xs8_ribbon(ctx, cx, cy, ok) {
    ctx.save();
    ctx.font = nwFont(56);
    const nw = ctx.measureText(P.name).width, bw = clamp(nw + 150, 460, 940), bh = 82;
    $part(ctx, "ribbon", cx, cy, bw + 140, bh, () => {
      for (const d of [-1, 1]) {
        const ex = cx + d * bw / 2;
        ctx.fillStyle = "#8e1b36";
        ctx.beginPath();
        ctx.moveTo(ex - d * 30, cy - 26);
        ctx.lineTo(ex + d * 70, cy - 18);
        ctx.lineTo(ex + d * 46, cy + 10);
        ctx.lineTo(ex + d * 70, cy + 40);
        ctx.lineTo(ex - d * 30, cy + 36);
        ctx.closePath();
        $stroke(ctx, "fill");
        ctx.fillStyle = "#5c0e22";
        ctx.beginPath();
        ctx.moveTo(ex - d * 2, cy + bh / 2 - 6);
        ctx.lineTo(ex - d * 26, cy + bh / 2 - 6);
        ctx.lineTo(ex - d * 26, cy + 40);
        ctx.closePath();
        $stroke(ctx, "fill");
      }
      const x0 = cx - bw / 2, band = () => {
        ctx.beginPath();
        ctx.moveTo(x0, cy - bh / 2 + 5);
        ctx.quadraticCurveTo(cx, cy - bh / 2 - 7, x0 + bw, cy - bh / 2 + 5);
        ctx.lineTo(x0 + bw, cy + bh / 2 + 3);
        ctx.quadraticCurveTo(cx, cy + bh / 2 - 9, x0, cy + bh / 2 + 3);
        ctx.closePath();
      };
      let gr = ctx.createLinearGradient(0, cy - bh / 2, 0, cy + bh / 2);
      gr.addColorStop(0, "#f6697f");
      gr.addColorStop(0.45, "#d23656");
      gr.addColorStop(1, "#a11f3f");
      ctx.save();
      ctx.shadowColor = "rgba(40,0,20,0.45)";
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 6;
      band();
      ctx.fillStyle = gr;
      $stroke(ctx, "fill");
      ctx.restore();
      ctx.save();
      band();
      ctx.clip();
      gr = ctx.createLinearGradient(0, cy - bh / 2, 0, cy);
      gr.addColorStop(0, "rgba(255,255,255,0.32)");
      gr.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = gr;
      $stroke(ctx, "fillRect", x0, cy - bh / 2 - 10, bw, bh / 2 + 10);
      ctx.restore();
      ctx.strokeStyle = "#ffd98c";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(x0 + 4, cy - bh / 2 + 12);
      ctx.quadraticCurveTo(cx, cy - bh / 2, x0 + bw - 4, cy - bh / 2 + 12);
      ctx.moveTo(x0 + 4, cy + bh / 2 - 4);
      ctx.quadraticCurveTo(cx, cy + bh / 2 - 16, x0 + bw - 4, cy + bh / 2 - 4);
      $stroke(ctx, "stroke");
    });
    $part(ctx, "byline", cx, cy, bw - 120, 64, () => {
      ctx.shadowColor = "rgba(90,0,24,0.7)";
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 3;
      nwFitDraw(ctx, P.name, P.name, cx, cy, bw - 120, nwFont(56), "#fff8ea", "center", ok ? "name" : null);
    });
    ctx.restore();
  }
  function xs8_cardBg() {
    const C = XS8_CARD, pad = 90;
    return xs8_cv("card", C.w + pad * 2, C.h + pad * 2, (x) => {
      x.translate(pad, pad);
      const w = C.w, h = C.h;
      x.save();
      x.shadowColor = "rgba(6,4,30,0.62)";
      x.shadowBlur = 46;
      x.shadowOffsetY = 16;
      let gr = x.createLinearGradient(0, 0, w, h);
      gr.addColorStop(0, "#fff2c8");
      gr.addColorStop(0.3, "#e3ae58");
      gr.addColorStop(0.55, "#fff0c6");
      gr.addColorStop(0.8, "#d69c48");
      gr.addColorStop(1, "#f6d58e");
      x.fillStyle = gr;
      x.beginPath();
      x.roundRect(0, 0, w, h, 38);
      $stroke(x, "fill");
      x.restore();
      gr = x.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, "#fffcf4");
      gr.addColorStop(1, "#f6e8d0");
      x.fillStyle = gr;
      x.beginPath();
      x.roundRect(10, 10, w - 20, h - 20, 30);
      $stroke(x, "fill");
      x.save();
      x.beginPath();
      x.roundRect(10, 10, w - 20, h - 20, 30);
      x.clip();
      x.strokeStyle = "rgba(214,186,150,0.2)";
      x.lineWidth = 2;
      x.lineCap = "round";
      for (let i = 0; i < 28; i++) {
        const px = 40 + R(i, 921) * (w - 80), py = 40 + R(i, 922) * (h - 80), r = 9 + R(i, 923) * 15;
        x.beginPath();
        for (let k = 0; k < 3; k++) {
          const a = k * Math.PI / 3 + R(i, 924);
          x.moveTo(px + Math.cos(a) * r, py + Math.sin(a) * r);
          x.lineTo(px - Math.cos(a) * r, py - Math.sin(a) * r);
        }
        $stroke(x, "stroke");
      }
      gr = x.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, "rgba(255,255,255,0.7)");
      gr.addColorStop(0.16, "rgba(255,255,255,0)");
      gr.addColorStop(0.84, "rgba(150,100,60,0)");
      gr.addColorStop(1, "rgba(150,100,60,0.14)");
      x.fillStyle = gr;
      $stroke(x, "fillRect", 0, 0, w, h);
      x.restore();
      x.strokeStyle = "rgba(196,64,86,0.55)";
      x.lineWidth = 3;
      x.lineCap = "round";
      x.setLineDash([1, 10]);
      x.beginPath();
      x.roundRect(26, 26, w - 52, h - 52, 22);
      $stroke(x, "stroke");
      x.setLineDash([]);
      xs8_holly(x, w - 46, h - 40, -0.4, 0.95);
      xs8_holly(x, 44, h - 38, 0.2, 0.75);
      if (XS8_IMG.orn) {
        x.save();
        x.translate(w - 30, 20);
        x.rotate(0.22);
        $stroke(x, "drawImage", XS8_IMG.orn, -62, -70, 124, 141);
        x.restore();
      }
    });
  }
  function xs8_holly(x, px, py, rot, s) {
    x.save();
    x.translate(px, py);
    x.rotate(rot);
    x.scale(s, s);
    for (const a of [-0.55, 0.5, 1.6]) {
      x.save();
      x.rotate(a);
      const L = 62, Wd = 19, n = 4;
      x.beginPath();
      x.moveTo(0, 0);
      for (let i = 1; i <= n; i++) {
        const u = i / n, um = (i - 0.5) / n;
        x.quadraticCurveTo(L * um, -Wd * 0.55 * Math.sin(Math.PI * um), L * u, -Wd * Math.sin(Math.PI * u) - (i < n ? 4 : 0));
      }
      for (let i = n - 1; i >= 0; i--) {
        const u = i / n, um = (i + 0.5) / n;
        x.quadraticCurveTo(L * um, Wd * 0.55 * Math.sin(Math.PI * um), L * u, Wd * Math.sin(Math.PI * u) + (i > 0 ? 4 : 0));
      }
      const gr = x.createLinearGradient(0, -Wd, 0, Wd);
      gr.addColorStop(0, "#4f9a58");
      gr.addColorStop(1, "#1f5a34");
      x.fillStyle = gr;
      $stroke(x, "fill");
      x.strokeStyle = "rgba(200,240,190,0.55)";
      x.lineWidth = 2;
      x.beginPath();
      x.moveTo(4, 0);
      x.lineTo(L - 6, 0);
      $stroke(x, "stroke");
      x.restore();
    }
    for (const [bx, by] of [[-4, -8], [9, -3], [-1, 8]]) {
      const gr = x.createRadialGradient(bx - 3, by - 3, 1, bx, by, 9);
      gr.addColorStop(0, "#ff8a8a");
      gr.addColorStop(0.6, "#d8283e");
      gr.addColorStop(1, "#8a1024");
      x.fillStyle = gr;
      x.beginPath();
      x.arc(bx, by, 9, 0, 7);
      $stroke(x, "fill");
      x.fillStyle = "rgba(255,255,255,0.85)";
      x.beginPath();
      x.arc(bx - 3, by - 3.5, 2.2, 0, 7);
      $stroke(x, "fill");
    }
    x.restore();
  }
  function xs8_boom(ctx, t) {
    const q = t - XS8_T.boom;
    if (q < 0 || q > 3.4) return;
    const cx = 1100, cy = 450;
    if (XS8_IMG.cele && q < 1.25) $part(ctx, "confetti", CX, CY, W, H, () => {
      const k = eo(lin(q, 0, 1.2)), s = 0.9 + 2.1 * k, im = XS8_IMG.cele;
      ctx.save();
      ctx.globalAlpha *= 0.85 * (1 - lin(q, 0.2, 1.2));
      ctx.translate(cx - 60, cy + 20);
      ctx.rotate(k * 0.2);
      $stroke(ctx, "drawImage", im, -im.width * s / 2, -im.height * s / 2, im.width * s, im.height * s);
      ctx.restore();
    });
    ringBurst(ctx, cx, cy, q, { r0: 80, r1: 1500, sq: 0.6, w: 46, dur: 0.6, col: "#fff1c8" });
    ringBurst(ctx, cx, cy, q - 0.12, { r0: 60, r1: 1200, sq: 0.62, w: 20, dur: 0.7, col: "#cfe2ff" });
    $part(ctx, "confetti", CX, CY, W, H, () => {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < 160; i++) {
        const life = 1.5 + R(i, 963) * 1.9;
        if (q > life) continue;
        const a = R(i, 961) * 6.283, v = 500 + R(i, 962) * 1500, k = (1 - Math.exp(-q * 3.2)) / 3.2, x = cx + Math.cos(a) * v * k * 1.3 + Math.sin(q * 2 + i) * 14 * q, y = cy + Math.sin(a) * v * k * 0.8 + q * q * 70;
        const al = Math.pow(1 - q / life, 1.3), s = (6 + R(i, 964) * 16) * (1 - q / life * 0.5);
        ctx.globalAlpha = al;
        $stroke(ctx, "drawImage", tintDot(["#ffe6a0", "#ffffff", "#cfe3ff", "#ffc070"][i % 4]), x - s, y - s, s * 2, s * 2);
      }
      ctx.restore();
    });
    if (q < 3.2) $part(ctx, "flakes", CX, CY, W, H, () => {
      const cr = xs8_crystal();
      for (let i = 0; i < 26; i++) {
        const life = 1.8 + R(i, 1041) * 1.4;
        if (q > life) continue;
        const a = R(i, 1042) * 6.283, v = 700 + R(i, 1043) * 1300, k = (1 - Math.exp(-q * 2.6)) / 2.6, x = cx + Math.cos(a) * v * k * 1.25, y = cy + Math.sin(a) * v * k * 0.8 + q * q * 50, s = (26 + R(i, 1044) * 46) * (1 - q / life * 0.3);
        ctx.save();
        ctx.globalAlpha *= Math.pow(1 - q / life, 1.2) * 0.95;
        ctx.translate(x, y);
        ctx.rotate(q * (2 + R(i, 1045) * 3) * (i % 2 ? 1 : -1));
        $stroke(ctx, "drawImage", cr, -s / 2, -s / 2, s, s);
        ctx.restore();
      }
    });
  }
  function xs8_snow(ctx, t, near) {
    if (near) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < 12; i++) {
        const v = 150 + R(i, 1011) * 90, x = (R(i, 1012) * 2200 + Math.sin(t * 0.6 + i) * 60 + t * 40) % 2200 - 140, y = (R(i, 1013) * 1400 + t * v) % 1400 - 160, s = 18 + R(i, 1014) * 22;
        ctx.globalAlpha = (0.16 + R(i, 1015) * 0.16) * xs8_A;
        $stroke(ctx, "drawImage", tintDot("#eef3ff"), x - s, y - s, s * 2, s * 2);
      }
      ctx.restore();
      return;
    }
    ctx.save();
    ctx.fillStyle = "#f2f5ff";
    ctx.globalAlpha = 0.75 * xs8_A;
    ctx.beginPath();
    for (let i = 0; i < 140; i++) {
      const v = 28 + R(i, 1021) * 34, x = (R(i, 1022) * 2040 + Math.sin(t * 0.9 + i) * 18 + t * 14) % 2040 - 60, y = (R(i, 1023) * 1140 + t * v) % 1140 - 30, r = 1 + R(i, 1024) * 1.6;
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, 7);
    }
    $stroke(ctx, "fill");
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 60; i++) {
      const v = 70 + R(i, 1031) * 60, x = (R(i, 1032) * 2080 + Math.sin(t * 1.2 + i) * 30 + t * 24) % 2080 - 80, y = (R(i, 1033) * 1180 + t * v) % 1180 - 50, s = 4 + R(i, 1034) * 5;
      ctx.globalAlpha = (0.5 + R(i, 1035) * 0.4) * xs8_A;
      $stroke(ctx, "drawImage", tintDot("#f4f7ff"), x - s, y - s, s * 2, s * 2);
    }
    ctx.restore();
  }
  function xs8_teamAt(ctx, S, a = 1) {
    const f = (Math.floor(S.ph * 10) % 10 + 10) % 10, c = xs8_teamFrame(f), K = XS8_TK, B = XS8_TB, p = XS8_TP;
    ctx.save();
    ctx.globalAlpha *= a;
    ctx.translate(S.x, S.y);
    ctx.rotate(S.rot);
    ctx.scale(S.face * S.s / K, S.s / K);
    const x = -(p - B.x0 + XS8_TA.x) * K, y = -(p - B.y0 + XS8_TA.y) * K;
    $part(ctx, "sleigh", x + c.width / 2, y + c.height / 2, c.width, c.height, () => $stroke(ctx, "drawImage", c, x, y));
    ctx.restore();
  }
  function xs8_teamFrame(f) {
    const B = XS8_TB, K = XS8_TK, p = XS8_TP, w = (B.x1 - B.x0 + p * 2) * K, h = (B.y1 - B.y0 + p * 2) * K;
    return xs8_cv("team" + f, w, h, (x, c) => {
      const ph = f / 10, place = (q) => {
        q.setTransform(K, 0, 0, K, (p - B.x0) * K, (p - B.y0) * K);
      };
      const rim = mk(c.width, c.height), r = rim.getContext("2d");
      place(r);
      xs8_team(r, ph, 3.4, "#e2e8ff");
      x.filter = "blur(6px)";
      x.globalAlpha = 0.85;
      $stroke(x, "drawImage", rim, 0, 0);
      x.filter = "none";
      x.globalAlpha = 1;
      $stroke(x, "drawImage", rim, 0, 0);
      place(x);
      xs8_team(x, ph, 0, null);
    });
  }
  function xs8_team(x, ph, e, rim) {
    const C = rim ? { far: rim, farLeg: rim, near: rim, nearLeg: rim, body: rim, dark: rim } : { far: "#0e1130", farLeg: "#0a0c26", near: "#171c3c", nearLeg: "#10142f", body: "#231a3a", dark: "#2a1a34" };
    const bob = (o) => Math.sin((ph + o) * 6.2832) * 3;
    for (const [dx, dy, o] of XS8_DEER) {
      x.save();
      x.translate(dx + 16, dy - 9 + bob(o + 0.3));
      x.scale(0.94, 0.94);
      xs8_deer(x, ph + o + 0.27, e, C.far, C.farLeg);
      x.restore();
    }
    if (!rim) {
      x.strokeStyle = "#d7ad62";
      x.lineWidth = 2;
      x.lineCap = "round";
      x.beginPath();
      x.moveTo(74, -18);
      x.lineTo(222, -6 + bob(0.37));
      x.lineTo(296, -18 + bob(0.37));
      x.lineTo(402, -22 + bob(0));
      x.lineTo(476, -34 + bob(0));
      $stroke(x, "stroke");
      x.lineWidth = 1.3;
      x.beginPath();
      x.moveTo(2, -46);
      x.quadraticCurveTo(160, -30, 318, -52 + bob(0.37));
      x.lineTo(500, -70 + bob(0));
      $stroke(x, "stroke");
      for (const [bx, by] of [[110, -15], [150, -12], [190, -9], [350, -20], [384, -21]]) {
        x.fillStyle = "#ffd77a";
        x.beginPath();
        x.arc(bx, by + 2, 3, 0, 7);
        $stroke(x, "fill");
        x.fillStyle = "#fff8e0";
        x.beginPath();
        x.arc(bx - 0.8, by + 1, 1.1, 0, 7);
        $stroke(x, "fill");
      }
    }
    xs8_sleigh(x, e, C.body, C.dark, !rim);
    for (const [dx, dy, o, lead] of [XS8_DEER[1], XS8_DEER[0]]) {
      x.save();
      x.translate(dx, dy + bob(o));
      xs8_deer(x, ph + o, e, C.near, C.nearLeg, rim ? void 0 : lead);
      x.restore();
    }
  }
  function xs8_dust(ctx, t, t0, t1, o = {}) {
    const dt = o.dt ?? 0.016, n = o.n ?? 80, life = o.life ?? 1.3, base = Math.floor(t / dt);
    if (t >= t0 && t <= t1 + life) $part(ctx, "confetti", CX, CY, W, H, () => {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let k = 0; k < n; k++) {
        const id = base - k, te = id * dt, age = t - te;
        if (te < t0 || te > t1 || age > life || age < 0) continue;
        const S = o.at ? o.at(te) : xs8_at(te);
        if (!S) continue;
        const [ex, ey] = xs8_off(S, -300 + R(id, 902) * 60, 96 + R(id, 903) * 18), sp = S.s * 2, q = age / life;
        const x = ex + (R(id, 904) - 0.5) * 40 * sp + Math.sin(age * 3 + id) * 14 * age, y = ey + age * (22 + R(id, 905) * 46) + (R(id, 906) - 0.5) * 30 * sp;
        const a = Math.pow(1 - q, 1.5) * xs8_A, sz = (4 + R(id, 907) * 11) * (0.5 + sp) * (1 - q * 0.6);
        ctx.globalAlpha = a;
        $stroke(ctx, "drawImage", tintDot(id % 5 ? "#ffd88a" : "#ffffff"), x - sz, y - sz, sz * 2, sz * 2);
        if (id % 7 === 0) star4(ctx, x, y, sz * 1.5, "#fff3c4", a * 0.9);
        if (id % 4 === 0 && q < 0.5) {
          const g = sz * 4;
          ctx.globalAlpha = a * 0.12;
          $stroke(ctx, "drawImage", tintDot("#ffb860"), x - g, y - g, g * 2, g * 2);
        }
      }
      ctx.restore();
    });
  }
  function xs8_gifts(ctx, t) {
    const T = XS8_T;
    for (const G of XS8_GIFTS) {
      if (t < G.td) continue;
      const img = xs8_gift(G.v);
      if (!img) continue;
      if (G.hero && t > T.card + 0.22) continue;
      const landed = t >= G.tl, [x, y, h, rot] = xs8_giftAt(G, t), tb = t - G.tl, w = h * img.width / img.height;
      $part(ctx, "gift", x, y - h / 2, w, h, () => {
        if (!landed) {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          for (let k = 1; k <= 4; k++) {
            const [px, py, ph] = xs8_giftAt(G, t - k * 0.05);
            const s = ph * 0.5 * (1 - k / 5);
            ctx.globalAlpha = 0.45 * (1 - k / 5) * xs8_A;
            $stroke(ctx, "drawImage", tintDot("#ffe1a0"), px - s, py - ph / 2 - s, s * 2, s * 2);
          }
          ctx.restore();
        }
        const hop = landed ? Math.abs(Math.sin(tb * 10)) * Math.exp(-tb * 6) * h * 0.18 : 0, sq = landed ? 1 - 0.14 * Math.exp(-tb * 14) : 1;
        let a = 1, sc = 1;
        if (G.hero && t > T.card) {
          const k = lin(t, T.card, T.card + 0.22);
          a = 1 - k;
          sc = 1 + k * 0.25;
        }
        const near = landed ? 1 : lin(lin(t, G.td, G.tl), 0.8, 1);
        if (near > 0) {
          ctx.save();
          ctx.globalAlpha *= 0.35 * near * a;
          ctx.fillStyle = "#20245e";
          ctx.beginPath();
          ctx.ellipse(x, y, w * 0.55, h * 0.09, 0, 0, 7);
          $stroke(ctx, "fill");
          ctx.restore();
        }
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha *= (0.28 + 0.1 * Math.sin(t * 3 + G.i)) * a + (G.hero && t > T.card - 0.08 ? 0.6 * Math.sin(Math.PI * lin(t, T.card - 0.08, T.card + 0.22)) : 0);
        $stroke(ctx, "drawImage", tintDot("#ffd890"), x - h * 0.9, y - h * 0.5 - h * 0.9, h * 1.8, h * 1.8);
        ctx.restore();
        ctx.save();
        ctx.globalAlpha *= a;
        ctx.translate(x, y - hop);
        ctx.rotate(rot);
        ctx.scale(sc / sq, sc * sq);
        $stroke(ctx, "drawImage", img, -w / 2, -h, w, h);
        ctx.restore();
        if (landed && tb < 0.8) {
          const n = G.hero ? 34 : 9, big = G.hero ? 2.4 : 1;
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          for (let i = 0; i < n; i++) {
            const an = Math.PI + R(i + G.i * 50, 975) * Math.PI, d = (0.4 + R(i, 976)) * h * 0.9 * big * eo(tb / 0.8), s = (6 + R(i, 977) * 12) * (h / 60) * (G.hero ? 0.7 : 1);
            ctx.globalAlpha = (1 - tb / 0.8) * 0.75 * xs8_A;
            $stroke(ctx, "drawImage", tintDot("#f2f5ff"), x + Math.cos(an) * d * 1.4 - s, y + Math.sin(an) * d * 0.45 - s + tb * tb * 60, s * 2, s * 2);
          }
          ctx.restore();
        }
      });
    }
    if (t >= T.land) ringBurst(ctx, 700, 1012, t - T.land, { r0: 60, r1: 620, sq: 0.18, w: 26, dur: 0.6, col: "#f6f2ff" });
  }
  function xs8_gift(v) {
    const im = XS8_IMG.gift;
    if (!im) return null;
    return xs8_cv("gift" + v, im.width, im.height, (x) => {
      x.filter = ["none", "hue-rotate(205deg) saturate(1.3)", "hue-rotate(60deg) saturate(1.1)"][v];
      $stroke(x, "drawImage", im, 0, 0);
    });
  }
  function xs8_tree(v) {
    const im = XS8_IMG.tree;
    if (!im) return null;
    return xs8_cv("tree" + v, im.width, im.height, (x, c) => {
      $stroke(x, "drawImage", im, 0, 0);
      x.globalCompositeOperation = "source-atop";
      const gr = x.createLinearGradient(0, 0, 0, c.height);
      if (v === 0) {
        gr.addColorStop(0, "rgba(36,54,112,0.6)");
        gr.addColorStop(1, "rgba(10,14,40,0.88)");
      } else {
        gr.addColorStop(0, "rgba(96,104,176,0.7)");
        gr.addColorStop(1, "rgba(74,78,146,0.84)");
      }
      x.fillStyle = gr;
      $stroke(x, "fillRect", 0, 0, c.width, c.height);
      const rim = mk(c.width, c.height), r = rim.getContext("2d");
      $stroke(r, "drawImage", im, 0, 0);
      r.globalCompositeOperation = "source-in";
      r.fillStyle = "#e6ebff";
      $stroke(r, "fillRect", 0, 0, c.width, c.height);
      r.globalCompositeOperation = "destination-out";
      $stroke(r, "drawImage", im, -7, 6);
      x.globalAlpha = v === 0 ? 0.55 : 0.3;
      $stroke(x, "drawImage", rim, 0, 0);
    });
  }
  function xs8_glints(ctx, t) {
    for (let i = 0; i < 40; i++) {
      const ph = (t * (0.45 + R(i, 981) * 0.6) + R(i, 982)) % 1, s = Math.sin(ph * Math.PI) - 0.3;
      if (s <= 0) continue;
      star4(ctx, XS8_MOON.x + (R(i, 983) - 0.5) * (i % 3 ? 640 : 2100), 840 + R(i, 984) * 230, 3 + s * 13, "#ffffff", s * 1.3 * xs8_A);
    }
  }
  function xs8_field() {
    return xs8_cv("field", 2720, 460, (x) => {
      x.translate(-XS8_LX, -800);
      let gr = x.createLinearGradient(0, 800, 0, 1100);
      gr.addColorStop(0, "#6f78bd");
      gr.addColorStop(0.4, "#8d97d4");
      gr.addColorStop(1, "#bfc8f0");
      x.fillStyle = gr;
      $stroke(x, "fillRect", XS8_LX, 800, 2720, 460);
      const top = ["#a8b1e3", "#b5beeb", "#c3cbf1", "#d1d8f7", "#dee4fb"], mid = ["#9099d6", "#9ea8e0", "#aeb7e8", "#bcc5ef", "#cad1f4"], bot = ["#7a84c5", "#8690ce", "#959fd8", "#a5afe2", "#b3bce9"];
      for (let k = 0; k < 5; k++) {
        const y0 = 832 + k * 52, amp = 13 + k * 8, ph = R(k, 891) * 6, yy = (X) => y0 - amp * Math.sin(X / (260 + k * 70) + ph) - amp * 0.5 * Math.sin(X / (110 + k * 30) + ph * 2);
        x.beginPath();
        x.moveTo(XS8_LX, 1260);
        for (let X = XS8_LX; X <= XS8_LX + 2720; X += 8) x.lineTo(X, yy(X));
        x.lineTo(XS8_LX + 2720, 1260);
        x.closePath();
        const g2 = x.createLinearGradient(0, y0 - amp * 1.5, 0, y0 + 90);
        g2.addColorStop(0, top[k]);
        g2.addColorStop(0.25, mid[k]);
        g2.addColorStop(1, bot[k]);
        x.fillStyle = g2;
        $stroke(x, "fill");
        x.strokeStyle = "rgba(246,248,255,0.75)";
        x.lineWidth = 2 + k * 0.6;
        x.beginPath();
        for (let X = XS8_LX; X <= XS8_LX + 2720; X += 8) x.lineTo(X, yy(X) + 1);
        $stroke(x, "stroke");
      }
      x.save();
      x.globalCompositeOperation = "lighter";
      x.translate(XS8_MOON.x, 900);
      x.scale(0.36, 1);
      gr = x.createRadialGradient(0, 0, 0, 0, 0, 440);
      gr.addColorStop(0, "rgba(255,238,212,0.42)");
      gr.addColorStop(0.4, "rgba(226,214,255,0.15)");
      gr.addColorStop(1, "rgba(200,200,255,0)");
      x.fillStyle = gr;
      $stroke(x, "fillRect", -440, -440, 880, 880);
      x.restore();
    });
  }
  function xs8_hills() {
    return xs8_cv("hills", 2720, 380, (x) => {
      x.translate(-XS8_LX, -680);
      x.beginPath();
      x.moveTo(XS8_LX, 1060);
      for (let X = XS8_LX; X <= XS8_LX + 2720; X += 6) x.lineTo(X, xs8_hillY(X));
      x.lineTo(XS8_LX + 2720, 1060);
      x.closePath();
      const gr = x.createLinearGradient(0, 740, 0, 900);
      gr.addColorStop(0, "#4b5198");
      gr.addColorStop(1, "#2c2f68");
      x.fillStyle = gr;
      $stroke(x, "fill");
      x.strokeStyle = "rgba(205,212,255,0.6)";
      x.lineWidth = 2;
      x.beginPath();
      for (let X = XS8_LX; X <= XS8_LX + 2720; X += 6) x.lineTo(X, xs8_hillY(X) + 1);
      $stroke(x, "stroke");
      for (let i = 0; i < 80; i++) {
        const X = XS8_LX + 40 + R(i, 871) * 2640;
        if (X > 1240 && X < 1680) continue;
        xs8_pine(x, X, xs8_hillY(X) + 8 + R(i, 873) * 16, 34 + R(i, 872) * 72, "#1f2354", "rgba(205,214,255,0.75)");
      }
      for (const h of XS8_HOUSES) xs8_house(x, h);
    });
  }
  function xs8_house(x, h) {
    const { x: px, y: by, s } = h, w = 46 * s, hh = 30 * s, rh = 22 * s;
    x.fillStyle = "#262a5c";
    $stroke(x, "fillRect", px - w / 2, by - hh, w, hh);
    x.fillStyle = "#1d2050";
    $stroke(x, "fillRect", px + w * 0.18, by - hh - rh - 6 * s, 7 * s, 16 * s);
    x.fillStyle = "#e2e6ff";
    x.beginPath();
    x.moveTo(px - w / 2 - 6 * s, by - hh + 3);
    x.lineTo(px, by - hh - rh);
    x.lineTo(px + w / 2 + 6 * s, by - hh + 3);
    x.closePath();
    $stroke(x, "fill");
    x.fillStyle = "#9aa2dc";
    x.beginPath();
    x.moveTo(px + w / 2 + 6 * s, by - hh + 3);
    x.lineTo(px, by - hh - rh);
    x.lineTo(px + w * 0.12, by - hh + 3);
    x.closePath();
    $stroke(x, "fill");
    x.save();
    x.globalCompositeOperation = "lighter";
    x.globalAlpha = 0.55;
    $stroke(x, "drawImage", tintDot("#ffb350"), px - 44 * s, by - hh * 0.6 - 30 * s, 88 * s, 60 * s);
    x.restore();
    x.fillStyle = "#ffd27a";
    $stroke(x, "fillRect", px - w * 0.32, by - hh * 0.72, 9 * s, 10 * s);
    $stroke(x, "fillRect", px + w * 0.08, by - hh * 0.72, 9 * s, 10 * s);
  }
  function xs8_pine(x, px, by, h, body, snow) {
    const lit = px < XS8_MOON.x ? 1 : -1;
    x.fillStyle = body;
    $stroke(x, "fillRect", px - h * 0.03, by - h * 0.14, h * 0.06, h * 0.16);
    for (let k = 0; k < 4; k++) {
      const top = by - h + k * h * 0.19, th = h * 0.36, w = h * (0.2 + k * 0.1);
      x.fillStyle = body;
      x.beginPath();
      x.moveTo(px, top);
      x.quadraticCurveTo(px - w * 0.18, top + th * 0.55, px - w / 2, top + th);
      x.quadraticCurveTo(px - w * 0.2, top + th * 0.84, px, top + th * 0.92);
      x.quadraticCurveTo(px + w * 0.2, top + th * 0.84, px + w / 2, top + th);
      x.quadraticCurveTo(px + w * 0.18, top + th * 0.55, px, top);
      $stroke(x, "fill");
      x.strokeStyle = snow;
      x.lineWidth = Math.max(1, h * 0.03);
      x.beginPath();
      x.moveTo(px, top + 1);
      x.quadraticCurveTo(px + lit * w * 0.16, top + th * 0.5, px + lit * w * 0.45, top + th * 0.92);
      $stroke(x, "stroke");
    }
  }
  function xs8_mount() {
    return xs8_cv("mount", 2720, 460, (x) => {
      x.translate(-XS8_LX, -480);
      const shape = () => {
        x.beginPath();
        x.moveTo(XS8_LX, 940);
        for (let X = XS8_LX; X <= XS8_LX + 2720; X += 4) x.lineTo(X, xs8_ridge(X));
        x.lineTo(XS8_LX + 2720, 940);
        x.closePath();
      };
      let gr = x.createLinearGradient(0, 560, 0, 820);
      gr.addColorStop(0, "#5a60a4");
      gr.addColorStop(1, "#363a78");
      shape();
      x.fillStyle = gr;
      $stroke(x, "fill");
      const cap = mk(2720, 460), cx = cap.getContext("2d");
      cx.translate(-XS8_LX, -480);
      cx.fillStyle = "#d6dbff";
      for (let X = XS8_LX; X <= XS8_LX + 2720; X += 3) {
        const y = xs8_ridge(X), sl = xs8_ridge(X + 3) - y, face = (X < XS8_MOON.x ? 1 : -1) * sl, lit = clamp(0.3 + face * 0.45), dep = (16 + 54 * clamp((700 - y) / 150)) * (0.55 + 0.45 * R(Math.floor(X / 9), 861));
        cx.globalAlpha = 0.12 + 0.6 * lit;
        $stroke(cx, "fillRect", X, y - 1, 3.4, dep);
      }
      x.save();
      shape();
      x.clip();
      x.filter = "blur(2.5px)";
      $stroke(x, "drawImage", cap, XS8_LX, 480);
      x.filter = "none";
      gr = x.createLinearGradient(0, 640, 0, 900);
      gr.addColorStop(0, "rgba(126,122,204,0)");
      gr.addColorStop(1, "rgba(126,122,204,0.6)");
      x.fillStyle = gr;
      $stroke(x, "fillRect", XS8_LX, 480, 2720, 460);
      x.restore();
    });
  }
  function xs8_cloud(v) {
    return xs8_cv("cloud" + v, 1100, 240, (x) => {
      for (let i = 0; i < 46; i++) {
        const u = R(i, 841 + v), px = 80 + u * 940, py = 120 + (R(i, 842 + v) - 0.5) * 70 * Math.sin(u * Math.PI), s = (50 + R(i, 843 + v) * 90) * (0.5 + Math.sin(u * Math.PI) * 0.6);
        x.globalAlpha = 0.15;
        $stroke(x, "drawImage", tintDot("#7d82c4"), px - s * 1.6, py - s * 0.55, s * 3.2, s * 1.1);
      }
      x.globalCompositeOperation = "lighter";
      for (let i = 0; i < 24; i++) {
        const u = R(i, 851 + v), px = 120 + u * 860, py = 100 + (R(i, 852 + v) - 0.5) * 40, s = 30 + R(i, 853 + v) * 60;
        x.globalAlpha = 0.08;
        $stroke(x, "drawImage", tintDot("#e8e6ff"), px - s * 1.8, py - s * 0.4, s * 3.6, s * 0.8);
      }
    });
  }
  function xs8_rays() {
    return xs8_cv("rays", 1024, 1024, (x) => {
      x.translate(512, 512);
      for (let i = 0; i < 30; i++) {
        const a = i / 30 * Math.PI * 2 + R(i, 951) * 0.1, w = 0.018 + R(i, 952) * 0.045, L = 360 + R(i, 953) * 150, gr = x.createRadialGradient(0, 0, 0, 0, 0, L);
        gr.addColorStop(0, "rgba(255,238,196,0.9)");
        gr.addColorStop(0.4, "rgba(255,222,166,0.32)");
        gr.addColorStop(1, "rgba(255,210,150,0)");
        x.fillStyle = gr;
        x.beginPath();
        x.moveTo(0, 0);
        x.lineTo(Math.cos(a - w) * L, Math.sin(a - w) * L);
        x.lineTo(Math.cos(a + w) * L, Math.sin(a + w) * L);
        x.closePath();
        $stroke(x, "fill");
      }
    });
  }
  function xs8_moon() {
    const S = 1400, c0 = S / 2, r = XS8_MOON.r;
    return xs8_cv("moon", S, S, (x) => {
      let gr = x.createRadialGradient(c0, c0, r * 0.8, c0, c0, c0);
      gr.addColorStop(0, "rgba(255,240,214,0.5)");
      gr.addColorStop(0.1, "rgba(255,228,200,0.26)");
      gr.addColorStop(0.3, "rgba(176,170,255,0.11)");
      gr.addColorStop(0.62, "rgba(110,110,220,0.04)");
      gr.addColorStop(1, "rgba(90,90,200,0)");
      x.fillStyle = gr;
      $stroke(x, "fillRect", 0, 0, S, S);
      gr = x.createRadialGradient(c0, c0, r * 2.35, c0, c0, r * 3.05);
      gr.addColorStop(0, "rgba(210,220,255,0)");
      gr.addColorStop(0.5, "rgba(225,232,255,0.075)");
      gr.addColorStop(1, "rgba(210,220,255,0)");
      x.fillStyle = gr;
      x.beginPath();
      x.arc(c0, c0, r * 3.05, 0, 7);
      $stroke(x, "fill");
      x.save();
      x.shadowColor = "rgba(255,246,222,0.95)";
      x.shadowBlur = 70;
      gr = x.createRadialGradient(c0 - r * 0.3, c0 - r * 0.35, r * 0.1, c0, c0, r);
      gr.addColorStop(0, "#fffef9");
      gr.addColorStop(0.55, "#fff6e2");
      gr.addColorStop(0.88, "#f5e6c8");
      gr.addColorStop(1, "#ecd8b2");
      x.fillStyle = gr;
      x.beginPath();
      x.arc(c0, c0, r, 0, 7);
      $stroke(x, "fill");
      x.restore();
      x.save();
      x.beginPath();
      x.arc(c0, c0, r, 0, 7);
      x.clip();
      x.filter = "blur(7px)";
      for (const [dx, dy, rx, ry, a] of [[-0.35, -0.2, 0.34, 0.24, 0.2], [0.12, -0.4, 0.26, 0.17, 0.15], [0.32, 0.06, 0.3, 0.36, 0.16], [-0.1, 0.34, 0.36, 0.2, 0.13], [-0.56, 0.26, 0.16, 0.22, 0.12]]) {
        x.fillStyle = `rgba(196,174,148,${a})`;
        x.beginPath();
        x.ellipse(c0 + dx * r, c0 + dy * r, rx * r, ry * r, dx, 0, 7);
        $stroke(x, "fill");
      }
      x.filter = "none";
      for (let i = 0; i < 14; i++) {
        const a = R(i, 831) * 6.283, d = Math.sqrt(R(i, 832)) * r * 0.84, cr = 3 + R(i, 833) * 9, px = c0 + Math.cos(a) * d, py = c0 + Math.sin(a) * d;
        x.fillStyle = "rgba(190,166,140,0.2)";
        x.beginPath();
        x.arc(px, py, cr, 0, 7);
        $stroke(x, "fill");
        x.strokeStyle = "rgba(255,252,240,0.4)";
        x.lineWidth = 1.2;
        x.beginPath();
        x.arc(px - 0.6, py - 0.8, cr, 3.6, 5.8);
        $stroke(x, "stroke");
      }
      gr = x.createRadialGradient(c0 - r * 0.2, c0 - r * 0.25, r * 0.6, c0, c0, r * 1.02);
      gr.addColorStop(0, "rgba(170,140,110,0)");
      gr.addColorStop(1, "rgba(170,140,110,0.26)");
      x.fillStyle = gr;
      $stroke(x, "fillRect", c0 - r, c0 - r, r * 2, r * 2);
      x.restore();
    });
  }
  function xs8_orbit(ctx, t, behind) {
    const T = XS8_T;
    if (t < T.orbit) return;
    const th0 = (t - T.orbit) * 1.2 + 2.6, sn = Math.sin(th0);
    if (sn < 0 !== behind) return;
    const at = (tt) => {
      const th = (tt - T.orbit) * 1.2 + 2.6, s2 = Math.sin(th);
      return { x: XS8_MOON.x + Math.cos(th) * 250, y: XS8_MOON.y + 24 + s2 * 60, s: 0.13 + 0.03 * s2, face: s2 > 0 ? -1 : 1, rot: -0.12 * Math.cos(th) * (s2 > 0 ? -1 : 1), ph: tt * 2.4 };
    };
    const a = lin(t, T.orbit, T.orbit + 0.6) * (behind ? 0.7 : 1), S = at(t), turn = clamp(Math.abs(sn) * 5);
    xs8_dust(ctx, t, T.orbit, 99, { n: 30, dt: 0.03, life: 0.9, at });
    ctx.save();
    ctx.translate(S.x, S.y);
    ctx.scale(Math.max(0.12, turn), 1);
    ctx.translate(-S.x, -S.y);
    xs8_teamAt(ctx, S, a);
    ctx.restore();
  }
  function xs8_twinkle(ctx, t) {
    for (let i = 0; i < 26; i++) {
      const ph = (t * (0.35 + R(i, 941) * 0.5) + R(i, 942)) % 1, s = Math.sin(ph * Math.PI);
      if (s < 0.08) continue;
      star4(ctx, -200 + R(i, 943) * 2300, -180 + R(i, 944) * 760, 5 + s * (6 + R(i, 945) * 12), i % 4 ? "#ffffff" : "#ffe7b0", s * 0.85 * xs8_A);
    }
    for (let k = 0, t0 = 8.7; t0 < CFG.dur - 0.9; k++, t0 = 8.7 + k * 2.1 + R(k, 948) * 0.6) {
      const x0 = 120 + R(k, 946) * 620, y0 = -20 + R(k, 947) * 80;
      const q = lin(t, t0, t0 + 0.75);
      if (q <= 0 || q >= 1) continue;
      const x = x0 + eo(q) * 560, y = y0 + eo(q) * 210, a = Math.sin(q * Math.PI);
      const gr = ctx.createLinearGradient(x - 220, y - 82, x, y);
      gr.addColorStop(0, "rgba(255,255,255,0)");
      gr.addColorStop(1, `rgba(255,250,232,${0.9 * a})`);
      ctx.save();
      ctx.strokeStyle = gr;
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x - 220, y - 82);
      ctx.lineTo(x, y);
      $stroke(ctx, "stroke");
      ctx.restore();
      star4(ctx, x, y, 12, "#ffffff", a);
    }
  }
  function xs8_stars() {
    return xs8_cv("stars", 2720, 1060, (x) => {
      x.translate(-XS8_SX, -XS8_SY);
      x.globalCompositeOperation = "lighter";
      for (let i = 0; i < 110; i++) {
        const u = R(i, 801), px = -300 + u * 2600, py = 560 - u * 700 + (R(i, 802) - 0.5) * 240 * (0.4 + R(i, 803)), s = 80 + R(i, 805) * 170;
        x.globalAlpha = 0.045 + R(i, 804) * 0.06;
        $stroke(x, "drawImage", tintDot(i % 3 ? "#8f9cff" : "#d9b8ff"), px - s, py - s * 0.6, s * 2, s * 1.2);
      }
      x.globalCompositeOperation = "source-over";
      for (let i = 0; i < 560; i++) {
        const px = XS8_SX + R(i, 811) * 2720, py = XS8_SY + Math.pow(R(i, 812), 1.3) * 1e3, s = R(i, 813);
        x.globalAlpha = 0.22 + s * 0.65;
        x.fillStyle = s > 0.93 ? "#fff1d0" : s > 0.8 ? "#cfe0ff" : "#ffffff";
        x.beginPath();
        x.arc(px, py, 0.6 + s * s * 1.7, 0, 7);
        $stroke(x, "fill");
      }
      x.globalCompositeOperation = "lighter";
      for (let i = 0; i < 42; i++) {
        const px = XS8_SX + R(i, 821) * 2720, py = XS8_SY + R(i, 822) * 820, s = 8 + R(i, 823) * 14;
        x.globalAlpha = 0.5;
        $stroke(x, "drawImage", tintDot(i % 4 ? "#dfe8ff" : "#ffe6b8"), px - s, py - s, s * 2, s * 2);
      }
    });
  }
  function xs8_sky() {
    return xs8_cv("sky", W, H, (x) => {
      const gr = x.createLinearGradient(0, 0, 0, H);
      [[0, "#050822"], [0.36, "#0e1544"], [0.64, "#222a66"], [0.85, "#3d3a7c"], [1, "#544888"]].forEach(([p, c]) => gr.addColorStop(p, c));
      x.fillStyle = gr;
      $stroke(x, "fillRect", 0, 0, W, H);
    });
  }
  function v2Concert(ctx, t) {
    $sequence(ctx, t, { T: CO_T.cut3, cutA: 0.6, exitKind: "whipR", pre: v2ConcertPre, fin: v2ConcertFin });
  }
  function v2ConcertFin(ctx, m, t) {
    finaleV2(ctx, m, t, {
      style: "lower",
      tag: "LIVE",
      ticker: false,
      led: false,
      tTitle: 0.38,
      safe: { top: 70, bot: 972 },
      title: { y: 290 },
      // 結尾：轉播字幕條
      bg: (c) => {
        const gg = c.createLinearGradient(0, 0, 0, H);
        gg.addColorStop(0, "#1a0a3a");
        gg.addColorStop(1, "#5a1070");
        c.fillStyle = gg;
        $stroke(c, "fillRect", -80, -80, W + 160, H + 160);
        c.save();
        c.globalAlpha = 0.55;
        rainbowBG2(c, t * 2.2, 1400, 420);
        c.restore();
        $part(c, "lights", CX, CY, W, H, () => lasersV2(c, t, 9, 0.45));
      },
      back: (c, mm, tt) => {
        $part(c, "lights", CX, CY, W, H, () => fireJets(c, [150, 620, 1090, 1790], 1080, Math.max(0, Math.sin(Math.PI * lin(mm, 0.05, 1.1)))));
        $part(c, "star", CX, CY, W, H, () => fireworksAt(c, tt, [[CO_T.cut3 + 0.15, 300, 200, 30], [CO_T.cut3 + 0.45, 900, 150, 200], [CO_T.cut3 + 0.9, 560, 420, 300], [CO_T.cut3 + 1.4, 240, 380, 120], [CO_T.cut3 + 1.9, 820, 260, 60]]));
      },
      front: (c, mm, tt) => {
        crowdV2(c, tt, 985, 0.9, 1);
      }
    });
    $part(ctx, "rim", CX, CY, W, H, () => {
      broadcastUI(ctx, t, "CAM 1  WIDE");
    });
  }
  function broadcastUI(ctx, t, label) {
    ctx.save();
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.lineWidth = 5;
    const m = 50, L = 70;
    for (const [x, y, sx, sy] of [[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]]) {
      ctx.beginPath();
      ctx.moveTo(x, y + sy * L);
      ctx.lineTo(x, y);
      ctx.lineTo(x + sx * L, y);
      $stroke(ctx, "stroke");
    }
    ctx.fillStyle = Math.floor(t * 2) % 2 ? "#ff2a3a" : "#a0101a";
    ctx.beginPath();
    ctx.arc(110, 110, 16, 0, 7);
    $stroke(ctx, "fill");
    hudText(ctx, "LIVE", 140, 112, 36, "#ffffff");
    hudText(ctx, label, W - 110, 112, 28, "#ffffff", "right");
    const s = Math.floor(t * 30);
    hudText(ctx, `00:0${Math.floor(t / 60)}:${String(Math.floor(t) % 60).padStart(2, "0")}:${String(s % 30).padStart(2, "0")}`, W - 110, H - 100, 26, "#ffffff", "right");
    ctx.restore();
  }
  function crowdV2(ctx, t, y0, sc = 1, rows = 1) {
    $part(ctx, "accent", CX, (y0 + H - (150 + (rows - 1) * 90) * sc) / 2, W, Math.max(1, H - y0 + (150 + (rows - 1) * 90) * sc), () => {
      for (let rw = rows - 1; rw >= 0; rw--) {
        const n = Math.round(30 / sc) + rw * 3;
        for (let i = 0; i < n; i++) {
          const x = (i + 0.5 + rw % 2 * 0.5) * W / n + (R(i, 1 + rw) - 0.5) * 30, y = y0 - rw * 90 * sc + R(i, 2 + rw) * 50 * sc, hr = (42 + R(i, 3) * 10) * sc, wave = Math.sin(t * 7 + i * 0.6 + rw) * 0.5, hue = [330, 200, 50, 280][Math.floor(t * 1.5 + i + rw) % 4];
          const sp = stickSprite(hue, sc);
          ctx.save();
          ctx.translate(x + 44 * sc, y + 10 * sc);
          ctx.rotate(wave);
          ctx.globalCompositeOperation = "lighter";
          $stroke(ctx, "drawImage", sp.c, -8 * sc - sp.pad, -150 * sc - sp.pad);
          ctx.restore();
          ctx.fillStyle = rw ? "#150826" : "#0a0414";
          ctx.beginPath();
          ctx.arc(x, y + hr, hr, 0, 7);
          $stroke(ctx, "fill");
          $stroke(ctx, "fillRect", x - hr * 1.3, y + hr * 1.6, hr * 2.6, 400);
        }
      }
    });
  }
  function stickSprite(hue, sc) {
    const key = hue + "|" + sc.toFixed(3);
    const hit = _stickSprites.get(key);
    if (hit) return hit;
    const pad = 12, sw = 16 * sc, sh = 150 * sc, c = mk(Math.ceil(sw) + pad * 2, Math.ceil(sh) + pad * 2), x = c.getContext("2d");
    x.filter = "blur(4px)";
    x.fillStyle = `hsl(${hue},100%,65%)`;
    $stroke(x, "fillRect", pad, pad, sw, sh);
    const sprite = { c, pad };
    _stickSprites.set(key, sprite);
    return sprite;
  }
  function fireJets(ctx, xs, y, k) {
    if (k <= 0) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.filter = "blur(8px)";
    for (const x of xs) for (const [col, w] of [["rgba(255,80,30,0.8)", 80], ["rgba(255,200,60,0.9)", 46], ["rgba(255,255,220,0.9)", 20]]) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(x - w, y);
      ctx.quadraticCurveTo(x - w * 0.4, y - 560 * k, x, y - 700 * k);
      ctx.quadraticCurveTo(x + w * 0.4, y - 560 * k, x + w, y);
      $stroke(ctx, "fill");
    }
    ctx.restore();
  }
  function lasersV2(ctx, t, n = 9, a = 0.5) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < n; i++) {
      const ang = Math.PI / 2 + Math.sin(t * 2 + i) * 0.7, x = 120 + i * (W - 240) / (n - 1);
      ctx.strokeStyle = `hsla(${(i * 45 + t * 60) % 360},100%,65%,${a})`;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(x, 40);
      ctx.lineTo(x + Math.cos(ang) * 1600, 40 + Math.sin(ang) * 1600);
      $stroke(ctx, "stroke");
    }
    ctx.restore();
  }
  function v2ConcertPre(ctx, t) {
    const T = CO_T, app = eo(lin(t, 0, 0.3));
    ctx.save();
    ctx.globalAlpha = app;
    if (t < T.cut1) {
      ctx.save();
      camV2(ctx, 960, 560, 1.02 + 0.06 * (t / T.cut1));
      stageWide(ctx, t);
      ctx.restore();
      $part(ctx, "rim", CX, CY, W, H, () => broadcastUI(ctx, t, "CAM 1  WIDE"));
    } else if (t < T.cut2) {
      const l = t - T.cut1, z = 1 + 0.08 * l;
      $part(ctx, "backdrop", CX, CY, W, H, () => {
        rainbowBG2(ctx, t * 2.2, 960, 540);
        ctx.fillStyle = "rgba(255,255,255,0.3)";
        $stroke(ctx, "fillRect", 0, 0, W, H);
      });
      if (GIRL) {
        const gh = 2700 * z, gw = GIRL.width * gh / GIRL.height;
        $part(ctx, "figure", 1100 + (0.5 - FACE.x) * gw, 500 + (0.5 - FACE.y) * gh, gw, gh, () => $stroke(ctx, "drawImage", GIRL, 1100 - FACE.x * gw, 500 - FACE.y * gh, gw, gh));
      }
      $part(ctx, "rim", CX, CY, W, H, () => {
        broadcastUI(ctx, t, "CAM 3  CLOSE-UP");
      });
      const k = eo5(lin(l, 0.12, 0.38));
      ctx.save();
      ctx.translate(-1100 * (1 - k), 0);
      $part(ctx, "plate", 530, 865, 1060, 170, () => {
        ctx.fillStyle = "rgba(200,16,60,0.94)";
        $stroke(ctx, "fillRect", 0, 780, 1060, 170);
        ctx.fillStyle = "#fff";
        $stroke(ctx, "fillRect", 0, 780, 1060, 8);
        ctx.fillStyle = "#ffe14a";
        $stroke(ctx, "fillRect", 0, 942, 1060, 8);
      });
      $part(ctx, "heading", 520, 826, 520, 62, () => inkText(ctx, "SPECIAL THANKS", 520, 826, 46, "#ffe08a", "#5a0018"));
      $part(ctx, "byline", 520, 896, 950, 84, () => inkText(ctx, P.name, 520, 896, 72, "#ffffff", "#5a0018"));
      ctx.restore();
    } else {
      const l = t - T.cut2, gg = ctx.createLinearGradient(0, 0, 0, H);
      gg.addColorStop(0, "#2a0a4a");
      gg.addColorStop(1, "#0a0418");
      ctx.fillStyle = gg;
      $stroke(ctx, "fillRect", 0, 0, W, H);
      lasersV2(ctx, t, 7, 0.35);
      ctx.save();
      camV2(ctx, 960, 700, 1 + 0.06 * l);
      crowdV2(ctx, t * 1.4, 620, 1.9, 3);
      ctx.restore();
      $part(ctx, "rim", CX, CY, W, H, () => broadcastUI(ctx, t, "CAM 5  AUDIENCE"));
      wordV2(ctx, "アンコール!!", 960, 250, lin(l, 0.05, 0.2), { s: 1.5, fill: "#ff3a8c", rot: -0.05, stroke: "#2a0030", beat: Math.sin(t * 16) * 0.03 });
    }
    ctx.restore();
    for (const ct of [T.cut1, T.cut2]) if (t >= ct && t < ct + 0.08) v2Flash(ctx, (1 - (t - ct) / 0.08) * 0.6, "#fff");
  }
  function stageWide(ctx, t) {
    $part(ctx, "backdrop", CX, CY, W, H, () => {
      const gg = ctx.createLinearGradient(0, 0, 0, H);
      gg.addColorStop(0, "#120828");
      gg.addColorStop(1, "#3a0a4a");
      ctx.fillStyle = gg;
      $stroke(ctx, "fillRect", -80, -80, W + 160, H + 160);
    });
    $part(ctx, "lights", CX, CY, W, H, () => lasersV2(ctx, t));
    $part(ctx, "item", 960, 370, 1160, 600, () => {
      ctx.fillStyle = "#05030c";
      $stroke(ctx, "fillRect", 380, 70, 1160, 600);
      ctx.save();
      ctx.beginPath();
      ctx.rect(398, 88, 1124, 564);
      ctx.clip();
      ctx.fillStyle = "#ffd6f0";
      $stroke(ctx, "fillRect", 398, 88, 1124, 564);
      if (GIRL) {
        const gh = 2300, gw = GIRL.width * gh / GIRL.height;
        $part(ctx, "figure", 960, 370, 1124, 564, () => $stroke(ctx, "drawImage", GIRL, 960 - FACE.x * gw, 300 - FACE.y * gh, gw, gh));
      }
      ctx.fillStyle = "rgba(0,0,0,0.16)";
      for (let y = 88; y < 652; y += 6) $stroke(ctx, "fillRect", 398, y, 1124, 2);
      ctx.restore();
      ctx.strokeStyle = "#6a5a8a";
      ctx.lineWidth = 7;
      $stroke(ctx, "strokeRect", 380, 70, 1160, 600);
    });
    $part(ctx, "plate", 960, 940, W, 280, () => {
      ctx.fillStyle = "#2a1640";
      $stroke(ctx, "fillRect", -80, 800, W + 160, 400);
      ctx.fillStyle = "#ff5ab0";
      $stroke(ctx, "fillRect", -80, 800, W + 160, 9);
    });
    if (GIRL) {
      $part(ctx, "lights", 960, 435, 440, 750, () => {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.filter = "blur(20px)";
        ctx.fillStyle = "rgba(255,240,200,0.35)";
        ctx.beginPath();
        ctx.moveTo(900, 60);
        ctx.lineTo(1020, 60);
        ctx.lineTo(1180, 810);
        ctx.lineTo(740, 810);
        $stroke(ctx, "fill");
        ctx.restore();
      });
      $part(ctx, "figure", 960, 640, GIRL.width * 340 / GIRL.height, 340, () => {
        outlineV2(ctx, GIRL_SIL, 960, 640, 340, 0, "#fff", 4);
        drawImg(ctx, GIRL, 960, 640, 340, 0);
      });
    }
    crowdV2(ctx, t, 930, 1, 2);
  }
  function v2Meteor(ctx, t) {
    $sequence(ctx, t, { T: MT_T.crash + 0.5, cutA: 0.6, exitKind: "crt", pre: v2MeteorPre, fin: v2MeteorFin });
  }
  function v2MeteorFin(ctx, m, t) {
    finaleV2(ctx, m, t, {
      style: "vertical",
      tGirl: 0.02,
      tTitle: 0.5,
      girl: { x: 1400, from: "below" },
      bgC: [1400, 520],
      // 結尾：直書大字
      back: (c, mm, tt, pk) => {
        const k = eback(lin(mm, 0, 0.45), 1.5);
        $part(c, "confetti", CX, CY, W, H, () => {
          for (let i = 0; i < 46; i++) {
            const q = (tt * 0.55 + R(i, 6)) % 1;
            starShape(c, R(i, 7) * W, -80 + q * 1300, 16 + R(i, 8) * 20, q * 6 + i, `hsl(${i * 37 % 360},90%,75%)`, "#3a1a5a");
          }
        });
        $part(c, "star", 1400, 540, Math.max(1, 1280 * k), Math.max(1, 1280 * k), () => {
          c.save();
          c.shadowColor = "rgba(255,240,170,0.9)";
          c.shadowBlur = 60;
          starShape(c, 1400, 540, 640 * k * (1 + pk * 0.03), tt * 0.25, "rgba(255,240,170,0.95)", "#c87a00");
          c.restore();
        });
        $part(c, "lights", CX, CY, W, H, () => {
          c.save();
          c.globalCompositeOperation = "lighter";
          godRays(c, 1400, 540, 10, "rgba(255,255,255,0.2)", -tt * 0.3, 1900, 0.3, 16);
          c.restore();
        });
      }
    });
  }
  function starShape(ctx, x, y, r, rot, fill, stroke) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r;
      ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fillStyle = fill;
    $stroke(ctx, "fill");
    if (stroke) {
      ctx.lineJoin = "round";
      ctx.lineWidth = r * 0.08;
      ctx.strokeStyle = stroke;
      $stroke(ctx, "stroke");
    }
    ctx.restore();
  }
  function v2MeteorPre(ctx, t) {
    const T = MT_T, app = eo(lin(t, 0, 0.3)), crashed = t >= T.crash, l = t - T.crash, u = lin(t, T.appear, T.crash), e = u * u;
    const pk = crashed ? Math.exp(-l * 4) : u * 0.3;
    ctx.save();
    camV2(ctx, 960, 620, 1.02 + pk * 0.05 + (crashed ? 0 : 0.05 * e));
    shakeAt(ctx, t, pk * 40);
    $part(ctx, "backdrop", CX, CY, W, H, () => {
      ctx.save();
      ctx.globalAlpha = app;
      if (!crashed) {
        const gg = ctx.createLinearGradient(0, 0, 0, H);
        gg.addColorStop(0, "#0a0828");
        gg.addColorStop(1, `rgb(${60 + 150 * u | 0},${30 + 20 * u | 0},70)`);
        ctx.fillStyle = gg;
        $stroke(ctx, "fillRect", -80, -80, W + 160, H + 160);
      } else rainbowBG2(ctx, t * 2.2, 960, 820);
      for (let i = 0; i < 130; i++) {
        const tw = 0.6 + 0.4 * Math.sin(t * 4 + i);
        if (i % 10 === 0) star4(ctx, R(i, 1) * W, R(i, 2) * 760, 10 + 10 * tw, "#fff", 0.8 * tw);
        else {
          ctx.fillStyle = `rgba(255,255,240,${0.3 + 0.6 * R(i, 3) * tw})`;
          $stroke(ctx, "fillRect", R(i, 1) * W, R(i, 2) * 760, 3, 3);
        }
      }
      for (let i = 0; i < 9; i++) {
        const st = 0.15 + i * 0.3, q = (t - st) / 0.5;
        if (q < 0 || q > 1 || st > T.crash) continue;
        const x = 200 + R(i, 4) * 1500 + 700 * q, y = 60 + R(i, 5) * 320 + 340 * q;
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const gg = ctx.createLinearGradient(x - 300, y - 150, x, y);
        gg.addColorStop(0, "rgba(255,255,255,0)");
        gg.addColorStop(1, `rgba(255,250,220,${1 - q})`);
        ctx.strokeStyle = gg;
        ctx.lineWidth = 5;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(x - 300, y - 150);
        ctx.lineTo(x, y);
        $stroke(ctx, "stroke");
        ctx.restore();
      }
      if (!crashed && u > 0) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const gl = ctx.createRadialGradient(960, 900, 0, 960, 900, 1100);
        gl.addColorStop(0, `rgba(255,120,60,${0.45 * e})`);
        gl.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = gl;
        $stroke(ctx, "fillRect", -80, -80, W + 160, H + 160);
        ctx.restore();
      }
      hillsV2(ctx, crashed ? "#3a1a5a" : "#120822");
      ctx.restore();
    });
    if (t > T.appear && !crashed) {
      const x = 1880 - 920 * e, y = -160 + 1e3 * e, r = 40 + 260 * e;
      $part(ctx, "star", x, y, r * 2, r * 2, () => {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.filter = "blur(12px)";
        for (let k = 0; k < 5; k++) {
          const tl = r * (3 + k * 1.2), gg = ctx.createLinearGradient(x + tl * 0.7, y - tl * 0.9, x, y);
          gg.addColorStop(0, "rgba(255,120,40,0)");
          gg.addColorStop(1, ["rgba(255,240,180,0.9)", "rgba(255,190,80,0.7)", "rgba(255,120,60,0.55)", "rgba(255,80,120,0.4)", "rgba(200,120,255,0.3)"][k]);
          ctx.fillStyle = gg;
          ctx.beginPath();
          ctx.moveTo(x - r * 0.8, y - r * 0.2 + k * 6);
          ctx.lineTo(x + tl * 0.7, y - tl * 0.9);
          ctx.lineTo(x + r * 0.2, y + r * 0.8);
          $stroke(ctx, "fill");
        }
        ctx.restore();
        for (let i = 0; i < 12; i++) {
          const q = (t * 3 + R(i, 9)) % 1;
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          star4(ctx, x + q * r * 3 * (0.6 + R(i, 10) * 0.6) + (R(i, 11) - 0.5) * r, y - q * r * 3.6 + (R(i, 12) - 0.5) * r, (26 + r * 0.12) * (1 - q), "#fff2a8", 1 - q);
          ctx.restore();
        }
        starShape(ctx, x, y, r, t * 6, "#ffd84a", "#7a3a00");
        starShape(ctx, x - r * 0.12, y - r * 0.12, r * 0.45, t * 6, "#fff6c0");
      });
    }
    if (crashed) {
      $part(ctx, "effect", CX, CY, W, H, () => {
        for (let i = 0; i < 3; i++) {
          const q = (l - i * 0.1) / 0.8;
          if (q < 0 || q > 1) continue;
          ctx.save();
          ctx.globalAlpha = 1 - q;
          ctx.strokeStyle = "#fff6d0";
          ctx.lineWidth = 34 * (1 - q) + 4;
          ctx.beginPath();
          ctx.ellipse(960, 860, 100 + 1500 * eo(q), 40 + 420 * eo(q), 0, 0, 7);
          $stroke(ctx, "stroke");
          ctx.restore();
        }
      });
      lightPillar(ctx, 960, 880, 620 + l * 200, Math.min(1, l * 4));
    }
    ctx.restore();
    if (u > 0.4 && !crashed) {
      const a = eo(lin(u, 0.4, 0.5));
      hazard(ctx, -70 + 70 * a, 70, t * 300);
      hazard(ctx, H - 70 * a, 70, -t * 300);
      ctx.save();
      ctx.globalAlpha = 0.14 * a * (Math.floor(t * 8) % 2);
      ctx.fillStyle = "#ff2a3a";
      $stroke(ctx, "fillRect", 0, 0, W, H);
      ctx.restore();
      wordV2(ctx, "WARNING!!", 720, 300, lin(u, 0.4, 0.48), { s: 1.1, fill: Math.floor(t * 10) % 2 ? "#ff2a3a" : "#ffe14a", rot: -0.06, stroke: "#1a0008", beat: Math.sin(t * 30) * 0.03 });
    }
    if (crashed) v2Flash(ctx, (1 - lin(l, 0, 0.3)) * 0.9, "#fff");
  }
  function lightPillar(ctx, x, y, w, a) {
    $part(ctx, "lights", x, y / 2, w * 1.9, Math.max(1, y), () => {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.filter = "blur(22px)";
      const gp = ctx.createLinearGradient(0, y, 0, -160);
      gp.addColorStop(0, `rgba(255,245,200,${0.95 * a})`);
      gp.addColorStop(1, "rgba(255,220,120,0)");
      ctx.fillStyle = gp;
      ctx.beginPath();
      ctx.moveTo(x - w * 0.4, y);
      ctx.lineTo(x + w * 0.4, y);
      ctx.lineTo(x + w * 0.95, -160);
      ctx.lineTo(x - w * 0.95, -160);
      $stroke(ctx, "fill");
      ctx.restore();
    });
  }
  function hillsV2(ctx, col, y0 = 880) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(-80, H + 80);
    ctx.lineTo(-80, y0 + 20);
    for (let x = -80; x <= W + 80; x += 80) ctx.lineTo(x, y0 + Math.sin(x * 6e-3) * 46 + Math.sin(x * 0.017) * 22);
    ctx.lineTo(W + 80, H + 80);
    $stroke(ctx, "fill");
  }
  function v2Dice(ctx, t) {
    $sequence(ctx, t, { T: DI_T.settle + 0.95, exitKind: "slice", pre: v2DicePre, fin: v2DiceFin });
  }
  function v2DiceFin(ctx, m, t) {
    finaleV2(ctx, m, t, {
      style: "count",
      mascot: false,
      front: (c, mm, tt, pk) => {
        const k = eo5(lin(mm, 0.75, 1.15));
        if (k <= 0) return;
        [[985, 905, 0.35, 0], [1660, 905, -0.3, 1]].forEach(([x, y, yaw, i]) => die3D(c, x, y, 118, m3mul(rotY3(yaw + (1 - k) * 4), rotX3((1 - k) * 6)), { lift: (1 - k) * 500 + Math.abs(Math.sin(tt * 4 + i)) * 10, glow: 0.4 + 0.25 * Math.sin(tt * 8) }));
      },
      back: (c, mm) => v2CoinFountain(c, mm, 0, 3.4, 170)
    });
  }
  function die3D(ctx, x, y, s, M, o = {}) {
    const h = dieRest(M), P2 = m3v(DIE_VIEW, [o.px || 0, h, 0]), cx = x + P2[0] * s, cy = y - P2[1] * s - (o.lift || 0);
    $part(ctx, "item", cx, cy, s * 1.5, s * 1.5, () => {
      const sh = m3v(DIE_VIEW, [o.px || 0, 0, 0]), ls = 1 / (1 + (o.lift || 0) / 500);
      ctx.save();
      ctx.fillStyle = `rgba(0,0,0,${0.32 * ls})`;
      ctx.beginPath();
      ctx.ellipse(x + sh[0] * s, y - sh[1] * s + s * 0.06, s * 0.78 * ls, s * 0.4 * ls, 0, 0, 7);
      $stroke(ctx, "fill");
      ctx.restore();
      const VM = m3mul(DIE_VIEW, M);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.lineJoin = "round";
      if (o.glow > 0) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.filter = "blur(30px)";
        ctx.fillStyle = `rgba(255,220,120,${o.glow})`;
        ctx.beginPath();
        ctx.arc(0, 0, s * 0.95, 0, 7);
        $stroke(ctx, "fill");
        ctx.restore();
      }
      const pts = [];
      for (const sx of [-0.5, 0.5]) for (const sy of [-0.5, 0.5]) for (const sz of [-0.5, 0.5]) {
        const p = m3v(VM, [sx, sy, sz]);
        pts.push([p[0] * s, -p[1] * s]);
      }
      pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const cr = (o2, a, b) => (a[0] - o2[0]) * (b[1] - o2[1]) - (a[1] - o2[1]) * (b[0] - o2[0]), lo = [], up = [];
      for (const p of pts) {
        while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop();
        lo.push(p);
      }
      for (const p of pts.slice().reverse()) {
        while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop();
        up.push(p);
      }
      const hull = lo.slice(0, -1).concat(up.slice(0, -1));
      ctx.fillStyle = "#2b1a3a";
      ctx.strokeStyle = "#2b1a3a";
      ctx.lineWidth = s * 0.05;
      ctx.beginPath();
      hull.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
      ctx.closePath();
      $stroke(ctx, "fill");
      $stroke(ctx, "stroke");
      for (const [n, u, v, num] of DIE_FACES) {
        const nv = m3v(VM, n);
        if (nv[2] <= 0.015) continue;
        const C = m3v(VM, [n[0] * 0.5, n[1] * 0.5, n[2] * 0.5]), U = m3v(VM, u), Vv = m3v(VM, v), wn = m3v(M, n);
        const lit = wn[1] * 0.75 + wn[2] * 0.45 - wn[0] * 0.3;
        ctx.save();
        ctx.transform(U[0] * s, -U[1] * s, Vv[0] * s, -Vv[1] * s, C[0] * s, -C[1] * s);
        ctx.fillStyle = lit > 0.55 ? "#ffffff" : lit > 0.1 ? "#e6def2" : "#c4b8d8";
        ctx.beginPath();
        ctx.roundRect(-0.47, -0.47, 0.94, 0.94, 0.13);
        $stroke(ctx, "fill");
        const pc = num === 1 ? "#e8183a" : "#2b1a3a", pr = num === 1 ? 0.14 : 0.088;
        ctx.fillStyle = pc;
        for (const [px, py] of DICE_PIPS[num]) {
          ctx.beginPath();
          ctx.arc(px * 0.27, -py * 0.27, pr, 0, 7);
          $stroke(ctx, "fill");
        }
        ctx.restore();
      }
      ctx.restore();
    });
  }
  function v2DicePre(ctx, t) {
    const T = DI_T, app = eo(lin(t, 0, 0.3)), won = t >= T.settle, l = t - T.settle, th = hitStop(t, [T.settle], 0.07);
    const zk = sstep(lin(t, T.land2 + 0.15, T.teeter)) * (won ? 1 - eo(lin(l, 0.02, 0.3)) : 1), pk = decay(t, [[T.land1, 0.5], [T.land2, 0.5], [T.settle, 1]], 10);
    ctx.save();
    camV2(ctx, mixv(960, 1290, zk), mixv(540, 620, zk), 1.014 + 0.5 * zk + pk * 0.05);
    shakeAt(ctx, t, pk * 24 + (t > T.land2 && !won ? 3 : 0));
    $part(ctx, "backdrop", CX, CY, W, H, () => {
      ctx.save();
      ctx.globalAlpha = app;
      if (!won) {
        const gg = ctx.createRadialGradient(960, 640, 0, 960, 640, 1200);
        gg.addColorStop(0, "#229a64");
        gg.addColorStop(1, "#052a1c");
        ctx.fillStyle = gg;
        $stroke(ctx, "fillRect", -80, -80, W + 160, H + 160);
        ctx.strokeStyle = "#d8a83a";
        ctx.lineWidth = 16;
        $stroke(ctx, "strokeRect", 54, 54, W - 108, H - 108);
        ctx.strokeStyle = "rgba(255,230,160,0.35)";
        ctx.lineWidth = 4;
        $stroke(ctx, "strokeRect", 80, 80, W - 160, H - 160);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const sp = ctx.createRadialGradient(960, 640, 0, 960, 640, 700);
        sp.addColorStop(0, "rgba(255,255,220,0.16)");
        sp.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = sp;
        $stroke(ctx, "fillRect", 0, 0, W, H);
        ctx.restore();
      } else {
        rainbowBG2(ctx, t * 2.2, 960, 600);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        godRays(ctx, 960, 600, 16, "rgba(255,255,255,0.2)", t * 0.5, 1900, 0.4, 16);
        ctx.restore();
      }
      ctx.restore();
    });
    const s = 236, TY = 700;
    {
      const u = lin(th, T.drop, T.land1), e = eo(u), x = mixv(180, 700, e), lift = Math.abs(Math.sin(u * Math.PI * 3)) * (1 - u) * 430 + (1 - u) * 300;
      const M = u < 1 ? m3mul(rotX3((1 - e) * 13), rotZ3((1 - e) * -9)) : rotY3(0);
      die3D(ctx, x, TY, s, M, { lift: lift + (won ? 40 * eo(lin(l, 0, 0.4)) + Math.sin(t * 5) * 8 : 0), glow: won ? 0.5 + 0.25 * Math.sin(t * 8) : 0 });
      $part(ctx, "star", 700, TY - 60, 640, 480, () => {
        if (t >= T.land1) sparkBurst(ctx, 700, TY - 60, t - T.land1, 12, 1.4, "#fff6c0");
      });
    }
    {
      const u = lin(th, T.drop, T.land2), e = eo(u), E = -Math.PI / 4;
      let a = E, lift = 0, x = 1330;
      if (u < 1) {
        lift = Math.abs(Math.sin(u * Math.PI * 3)) * (1 - u) * 430 + (1 - u) * 300;
        x = mixv(1900, 1330, e);
      } else if (th < T.teeter) {
        const k = lin(th, T.land2, T.teeter);
        a = E - 0.3 * Math.sin(k * Math.PI * 3.5) * (1 - 0.35 * k) - 0.06 * Math.sin(th * 21) * k;
      } else {
        const q = lin(th, T.teeter, T.settle);
        a = E * (1 - eo5(q)) + 0.07 * Math.sin(q * Math.PI) * (1 - q);
      }
      const M = u < 1 ? m3mul(m3mul(rotX3((1 - e) * -12), rotY3((1 - e) * 5)), rotZ3(E)) : rotZ3(a);
      const px = u < 1 ? 0 : -(0.5 * Math.cos(a) + 0.5 * Math.sin(a));
      die3D(ctx, x, TY, s, M, { px, lift: lift + (won ? 40 * eo(lin(l, 0, 0.4)) + Math.sin(t * 5 + 1) * 8 : 0), glow: won ? 0.5 + 0.25 * Math.sin(t * 8) : 0 });
      $part(ctx, "star", 1330, TY - 60, 640, 480, () => {
        if (t >= T.land2) sparkBurst(ctx, 1330, TY - 60, t - T.land2, 12, 1.4, "#fff6c0");
      });
    }
    if (won) {
      ringBurst(ctx, 1e3, 620, l, { r1: 1500, dur: 0.45 });
      v2CoinFountain(ctx, t, T.settle, T.settle + 1.2, 80);
    }
    ctx.restore();
    if (t > T.land2 + 0.1 && !won) wordV2(ctx, "あと一歩…!?", 560, 230, lin(t, T.land2 + 0.1, T.land2 + 0.24), { s: 0.95, fill: Math.floor(t * 8) % 2 ? "#ff3a4a" : "#ffe14a", rot: -0.06, stroke: "#2a0010", beat: Math.sin(t * 24) * 0.03 });
    if (won) {
      wordV2(ctx, "ゾロ目!!", 960, 250, lin(l, 0, 0.16), { s: 1.8, big: 3, fill: rainbowFill(ctx, -70, 70, t), rot: -0.07, beat: Math.sin(t * 20) * 0.02, depth: 12 });
      v2Flash(ctx, (1 - lin(l, 0, 0.18)) * 0.8, "#fff");
    }
  }
  function v2Gimmick(ctx, t) {
    if (!CREST) return;
    $sequence(ctx, t, { T: GM2.gattai, exitKind: "smear", pre: v2GimmickPre, fin: v2GimmickFin });
  }
  function v2GimmickFin(ctx, m, t) {
    finaleV2(ctx, m, t, {
      lay: "C",
      tGirl: 0.3,
      tTitle: 0.75,
      bgC: [960, 470],
      title: { y: 640 },
      plate: { y: 832 },
      mascot: { y: 800 },
      back: (c, mm, tt, pk) => {
        $part(c, "lights", CX, CY, W, H, () => {
          c.save();
          c.globalCompositeOperation = "lighter";
          godRays(c, 960, 470, 16, "rgba(255,255,255,0.22)", tt * 0.6, 1900, 0.4, 16);
          c.filter = "blur(40px)";
          c.fillStyle = `hsla(${tt * 200 % 360},100%,70%,0.45)`;
          c.beginPath();
          c.ellipse(960, 470, 700, 400, 0, 0, 7);
          $stroke(c, "fill");
          c.restore();
        });
        for (let i = 0; i < 3; i++) ringBurst(c, 960, 470, mm - i * 0.08, { r1: 1500, dur: 0.7, sq: 1, w: 26 });
        c.save();
        c.shadowColor = "rgba(40,0,60,0.5)";
        c.shadowBlur = 40;
        crestV2(c, 960, 470 + Math.sin(tt * 1.5) * 8, 1500 * (1 + pk * 0.03 + Math.exp(-mm * 9) * 0.08));
        c.restore();
        v2CoinFountain(c, mm, 0, 3.2, 160);
      }
    });
  }
  function crestV2(ctx, cx, cy, cw, e = 1) {
    const ch = cw * CREST.height / CREST.width;
    $part(ctx, "item", cx, cy, cw, ch, () => {
      for (const [sx, sy, sw, sh, dx, dy] of [[0, 0, 0.34, 1, -1300, 0], [0.66, 0, 0.34, 1, 1300, 0], [0.34, 0, 0.32, 0.5, 0, -900], [0.34, 0.5, 0.32, 0.5, 0, 900]])
        $stroke(ctx, "drawImage", CREST, sx * CREST.width, sy * CREST.height, sw * CREST.width, sh * CREST.height, cx - cw / 2 + sx * cw + dx * (1 - e), cy - ch / 2 + sy * ch + dy * (1 - e), sw * cw + 1, sh * ch + 1);
    });
  }
  function v2GimmickPre(ctx, t) {
    const T = GM2, app = eo(lin(t, 0, 0.3));
    let lv = 0;
    for (const c of T.chg) if (t >= c) lv++;
    const lc = lv ? T.chg[lv - 1] : -9, q = t - lc, hits = T.chg.map((c, i) => [c, 0.45 + i * 0.14]), pk = decay(t, hits, 10), fly = lin(t, T.fly, T.gattai);
    ctx.save();
    camV2(ctx, 960, 560, 1.014 + pk * 0.06 + lv * 0.012);
    shakeAt(ctx, t, pk * 26 + lv * 1.2);
    $part(ctx, "backdrop", CX, CY, W, H, () => {
      ctx.save();
      ctx.globalAlpha = app;
      const gr = ctx.createRadialGradient(960, 560, 0, 960, 560, 1300);
      gr.addColorStop(0, T.bgc[lv]);
      gr.addColorStop(1, "#05030c");
      ctx.fillStyle = gr;
      $stroke(ctx, "fillRect", -80, -80, W + 160, H + 160);
      if (lv >= 2) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = 0.25 + lv * 0.09;
        speedLines(ctx, 960, 560, 60, 330, lv >= 5 ? `hsla(${t * 300 % 360},100%,70%,0.5)` : "rgba(255,255,255,0.3)", Math.floor(t * 20), 0, 1);
        ctx.restore();
      }
      ctx.restore();
    });
    const orbA = 1 - fly;
    if (orbA > 0) {
      const r = (150 + lv * 22) * (1 + (lv && q < 0.25 ? 0.5 * Math.sin(q / 0.25 * Math.PI) : 0)) * (lv >= 5 ? 1 + 0.05 * Math.sin(t * 14) : 1) * eback(lin(t, T.hold - 0.2, T.hold + 0.2), 1.6) * (1 + fly * 2);
      if (r > 0) $part(ctx, "lights", 960, 540, r * 4, r * 4, () => {
        ctx.save();
        ctx.globalAlpha = orbA;
        ctx.globalCompositeOperation = "lighter";
        const gl = ctx.createRadialGradient(960, 540, r * 0.6, 960, 540, r * 2.4);
        gl.addColorStop(0, lv >= 5 ? `hsla(${t * 300 % 360},100%,70%,0.6)` : HOLD_COL[Math.min(4, lv)][0] + "99");
        gl.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = gl;
        $stroke(ctx, "fillRect", 960 - r * 2.4, 540 - r * 2.4, r * 4.8, r * 4.8);
        ctx.restore();
      });
      if (r > 0) $part(ctx, "item", 960, 540 + Math.sin(t * 3) * 8, r * 2, r * 2, () => {
        ctx.save();
        ctx.globalAlpha = orbA;
        holdIcon(ctx, 960, 540 + Math.sin(t * 3) * 8, r, lv, t);
        ctx.restore();
      });
      if (lv) {
        ringBurst(ctx, 960, 540, q, { r0: r, r1: 1100, dur: 0.4, sq: 1, w: 24 });
        sparkBurst(ctx, 960, 540, q, 14 + lv * 3, 1.6 + lv * 0.4, lv >= 5 ? "#fff" : HOLD_COL[Math.min(4, lv)][0]);
      }
      $part(ctx, "accent", 960, 944, 590, 150, () => {
        ctx.save();
        ctx.globalAlpha = orbA * app;
        ctx.fillStyle = "rgba(0,0,0,0.5)";
        ctx.beginPath();
        ctx.roundRect(700, 900, 520, 116, 58);
        $stroke(ctx, "fill");
        for (let i = 0; i < 3; i++) holdIcon(ctx, 800 + i * 160, 958, 40, 0, t);
        ctx.restore();
      });
    }
    if (t >= T.fly) {
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.5)";
      ctx.shadowBlur = 40;
      crestV2(ctx, 960, 540, 1500, fly * fly);
      ctx.restore();
    }
    ctx.restore();
    if (lv && t < T.fly) {
      const colr = lv >= 5 ? rainbowFill(ctx, -70, 70, t) : lv >= 3 ? "#ff3a4a" : lv === 2 ? "#5cff70" : "#8fe0ff";
      wordV2(ctx, T.labels[lv], 960, 215, lin(q, 0, 0.12), { s: 0.95 + lv * 0.13, fill: colr, rot: -0.04, beat: Math.sin(t * 22) * 0.02 * lv, stroke: lv >= 3 ? "#3a0010" : "#0a1450" });
    }
    if (t >= T.fly) wordV2(ctx, "合体!!", 960, 930, lin(t, T.fly + 0.1, T.fly + 0.25), { s: 1.2, fill: "#ffd21a", rot: -0.04, stroke: "#3a1400", beat: Math.sin(t * 30) * 0.03 });
    for (const c of T.chg) if (t >= c && t < c + 0.1) v2Flash(ctx, (1 - (t - c) / 0.1) * 0.28, "#fff");
  }
  function holdIcon(ctx, x, y, r, lv, t) {
    ctx.save();
    ctx.translate(x, y);
    if (lv >= 5) {
      const g = ctx.createLinearGradient(-r, -r, r, r);
      for (let i = 0; i <= 6; i++) g.addColorStop(i / 6, `hsl(${(i * 60 + t * 300) % 360},100%,60%)`);
      ctx.fillStyle = g;
    } else {
      const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 0, 0, 0, r);
      g.addColorStop(0, HOLD_COL[lv][0]);
      g.addColorStop(1, HOLD_COL[lv][1]);
      ctx.fillStyle = g;
    }
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, 7);
    $stroke(ctx, "fill");
    ctx.lineWidth = r * 0.12;
    ctx.strokeStyle = "#2b1a3a";
    $stroke(ctx, "stroke");
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.beginPath();
    ctx.ellipse(-r * 0.32, -r * 0.36, r * 0.3, r * 0.18, -0.6, 0, 7);
    $stroke(ctx, "fill");
    ctx.restore();
  }
  function sceneSlot(ctx, t) {
    const D = CFG.dur, JP = SL.JP, EX = D - 0.6;
    if (t >= EX) {
      const k = lin(t, EX, D - 0.02);
      exitSmear(ctx, k, Math.floor(t * 60), (c) => slotMain(c, t - JP, t));
      return;
    }
    if (t >= JP) {
      slotMain(ctx, t - JP, t);
      flash(ctx, (1 - lin(t, JP, JP + 0.18)) * 0.85);
      return;
    }
    const reach = t >= 1.9 && t < SL.STOP, miss = t >= SL.STOP && t < SL.REV, rev = t >= SL.REV, win = t >= SL.LOCK;
    const appear = eo5(lin(t, 0, 0.4));
    ctx.fillStyle = `rgba(0,0,0,${0.8 * appear})`;
    $stroke(ctx, "fillRect", 0, 0, W, H);
    if (reach) {
      ctx.save();
      ctx.globalAlpha = 0.65 + Math.sin(t * (18 + (t - 1.9) * 10)) * 0.15;
      palBG(ctx, t, PAL.red, CX + 340, RY);
      ctx.restore();
    }
    if (miss) {
      ctx.save();
      ctx.globalAlpha = 0.3 * (1 - lin(t, SL.STOP, SL.STOP + 0.3));
      palBG(ctx, t, PAL.red, CX + 340, RY);
      ctx.restore();
    }
    if (rev) {
      ctx.save();
      ctx.globalAlpha = 0.85;
      rainbowBG(ctx, t * 3);
      ctx.restore();
    }
    let z = 1;
    if (reach) z = 1 + eo(lin(t, 2.2, SL.STOP)) * 0.62;
    else if (miss) z = 1.62 + lin(t, SL.STOP, SL.REV) * 0.08;
    else if (rev) z = 1 + (1 - eo5(lin(t, SL.REV + 0.05, SL.REV + 0.4))) * 0.7;
    const fx = CX + 340 * Math.min(1, (z - 1) / 0.6);
    const hitList = [[1.4, 0.6], [1.9, 0.8], [SL.STOP, 0.5], [SL.REV, 1.3], [SL.LOCK, 0.9]];
    ctx.save();
    shakeAt(ctx, t, decay(t, hitList, 10) * 26 + (reach ? 2 + lin(t, 3.2, SL.STOP) * 6 : 0));
    ctx.translate(fx, RY);
    ctx.scale(z, z);
    ctx.translate(-fx, -RY);
    ctx.translate(0, (1 - appear) * 900);
    $part(ctx, "item", CX, RY, 1310, 890, () => {
      drawMachine(ctx, t, reach || miss, win ? 1 : 0);
    });
    if (win) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const k = lin(t, SL.LOCK, SL.LOCK + 0.2);
      for (let r = 0; r < 3; r++) {
        const gr = ctx.createLinearGradient(0, RY, 0, -200);
        gr.addColorStop(0, `hsla(${(t * 600 + r * 120) % 360},100%,70%,0.9)`);
        gr.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = gr;
        $stroke(ctx, "fillRect", RX[r] - 90 * k, -200, 180 * k, RY + 200);
      }
      ctx.restore();
    }
    ctx.restore();
    if (miss) {
      ctx.fillStyle = `rgba(0,0,0,${0.45 * lin(t, SL.STOP, SL.STOP + 0.25)})`;
      $stroke(ctx, "fillRect", 0, 0, W, H);
    }
    if (reach) {
      const k = lin(t, 1.92, 2.08);
      const s = k < 1 ? 2.2 - 1.2 * eback(k, 1.6) : 1 + Math.sin(t * 20) * 0.03;
      const col = Math.floor(t * 10) % 2 ? "#ff2a3a" : "#ffe14a";
      bigWord(ctx, "REACH!!", CX, 175, s * 1.05, -0.05, col);
    }
    if (rev && t < JP) {
      const k = lin(t, SL.REV, SL.REV + 0.14);
      bigWord(ctx, "復活!!", CX - 520, 860, (k < 1 ? 2.6 - 1.6 * eback(k, 1.6) : 1 + Math.sin(t * 16) * 0.03) * 1.25, -0.16, rainbowFill(ctx, -60, 60, t));
    }
    if (win) {
      const k = lin(t, SL.LOCK + 0.02, SL.LOCK + 0.15);
      bigWord(ctx, "JACKPOT!!", CX, 175, (k < 1 ? 2.2 - 1.2 * eback(k, 1.6) : 1) * 1.1, -0.04, rainbowFill(ctx, -60, 60, t));
    }
    if (t >= SL.REV) flash(ctx, (1 - lin(t, SL.REV, SL.REV + 0.14)) * 0.6, "#fff");
    for (const ts of [1.4, 1.9]) if (t >= ts) flash(ctx, (1 - lin(t, ts, ts + 0.08)) * 0.18, "#fff");
  }
  function bigWord(ctx, txt, x, y, s, rot, fill, stroke = "#1a0838") {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(s, s);
    ctx.font = "150px 'Dela Gothic One', 'Noto Sans TC'";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 40;
    $stroke(ctx, "strokeText", txt, 0, 0);
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 12;
    $stroke(ctx, "strokeText", txt, 0, 0);
    ctx.fillStyle = fill;
    $stroke(ctx, "fillText", txt, 0, 0);
    ctx.restore();
  }
  function drawMachine(ctx, t, reach, glow) {
    const mw = 1200, mh = 640, mx = CX - mw / 2, my = RY - mh / 2 + 10;
    ctx.save();
    const hue = t * 300 % 360;
    ctx.shadowColor = reach ? "#ff2a3a" : `hsl(${hue},100%,60%)`;
    ctx.shadowBlur = 40;
    ctx.strokeStyle = reach ? "#ff6a6a" : `hsl(${hue},100%,70%)`;
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.roundRect(mx - 22, my - 22, mw + 44, mh + 44, 46);
    $stroke(ctx, "stroke");
    ctx.restore();
    const cg = ctx.createLinearGradient(0, my, 0, my + mh);
    cg.addColorStop(0, "#5a6070");
    cg.addColorStop(0.08, "#e8ecf4");
    cg.addColorStop(0.15, "#8a90a0");
    cg.addColorStop(0.9, "#2a2e38");
    cg.addColorStop(1, "#6a7080");
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.roundRect(mx, my, mw, mh, 36);
    $stroke(ctx, "fill");
    ctx.fillStyle = "#0c0d12";
    ctx.beginPath();
    ctx.roundRect(mx + 30, my + 90, mw - 60, mh - 130, 24);
    $stroke(ctx, "fill");
    ctx.save();
    ctx.font = "64px 'Dela Gothic One'";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.shadowColor = "#ffcf3a";
    ctx.shadowBlur = 20;
    ctx.fillStyle = "#fff2a0";
    $stroke(ctx, "fillText", "★ JACKPOT ★", CX, my + 46);
    ctx.restore();
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 26; i++) {
      for (const yy of [my + 92, my + mh - 30]) {
        const x = mx + 60 + i * (mw - 120) / 25;
        const on = (i + Math.floor(t * 16)) % 3 === 0;
        const gr = ctx.createRadialGradient(x, yy, 0, x, yy, 16);
        gr.addColorStop(0, reach ? `rgba(255,${on ? 200 : 60},60,${on ? 1 : 0.4})` : `hsla(${(i * 20 + t * 300) % 360},100%,${on ? 85 : 55}%,${on ? 1 : 0.4})`);
        gr.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = gr;
        $stroke(ctx, "fillRect", x - 16, yy - 16, 32, 32);
      }
    }
    ctx.restore();
    for (let r = 0; r < 3; r++) drawReel(ctx, r, t, glow);
    ctx.save();
    ctx.strokeStyle = glow > 0 ? `hsl(${t * 800 % 360},100%,65%)` : "rgba(255,40,60,0.85)";
    ctx.lineWidth = glow > 0 ? 10 : 5;
    if (glow > 0) {
      ctx.shadowColor = ctx.strokeStyle;
      ctx.shadowBlur = 30;
    }
    ctx.beginPath();
    ctx.moveTo(mx + 40, RY);
    ctx.lineTo(mx + mw - 40, RY);
    $stroke(ctx, "stroke");
    ctx.fillStyle = ctx.strokeStyle;
    for (const [ax, d] of [[mx + 40, 1], [mx + mw - 40, -1]]) {
      ctx.beginPath();
      ctx.moveTo(ax, RY - 22);
      ctx.lineTo(ax + d * 30, RY);
      ctx.lineTo(ax, RY + 22);
      $stroke(ctx, "fill");
    }
    ctx.restore();
  }
  function drawReel(ctx, r, t, glow) {
    const x = RX[r], p = reelPos(r, t), v = reelSpeed(r, t), strip = STRIPS[r], wW = 290, wH = 400;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x - wW / 2, RY - wH / 2, wW, wH, 18);
    ctx.clip();
    const bg = ctx.createLinearGradient(0, RY - wH / 2, 0, RY + wH / 2);
    bg.addColorStop(0, "#cfd3dc");
    bg.addColorStop(0.5, "#ffffff");
    bg.addColorStop(1, "#cfd3dc");
    ctx.fillStyle = bg;
    $stroke(ctx, "fillRect", x - wW / 2, RY - wH / 2, wW, wH);
    if (glow > 0) {
      ctx.fillStyle = `hsla(${(t * 400 + r * 120) % 360},100%,70%,${glow * 0.5})`;
      $stroke(ctx, "fillRect", x - wW / 2, RY - wH / 2, wW, wH);
    }
    const k0 = Math.floor(p) - 2;
    for (let k = k0; k <= k0 + 4; k++) {
      const y = RY + (k - p) * CELL;
      const sym = strip[(k % 8 + 8) % 8];
      if (v > 5) {
        ctx.globalAlpha = 0.3;
        for (let j = -2; j <= 2; j++) drawSymbol(ctx, sym, x, y + j * Math.min(60, v * 2.5), t);
        ctx.globalAlpha = 1;
      } else drawSymbol(ctx, sym, x, y, t);
    }
    const sh = ctx.createLinearGradient(0, RY - wH / 2, 0, RY + wH / 2);
    sh.addColorStop(0, "rgba(0,0,0,0.55)");
    sh.addColorStop(0.25, "rgba(0,0,0,0)");
    sh.addColorStop(0.75, "rgba(0,0,0,0)");
    sh.addColorStop(1, "rgba(0,0,0,0.55)");
    ctx.fillStyle = sh;
    $stroke(ctx, "fillRect", x - wW / 2, RY - wH / 2, wW, wH);
    ctx.restore();
    ctx.save();
    ctx.lineWidth = 10;
    ctx.strokeStyle = glow > 0 ? `hsl(${(t * 600 + r * 120) % 360},100%,65%)` : "#3a3f4a";
    if (glow > 0) {
      ctx.shadowColor = ctx.strokeStyle;
      ctx.shadowBlur = 30;
    }
    ctx.beginPath();
    ctx.roundRect(x - wW / 2, RY - wH / 2, wW, wH, 18);
    $stroke(ctx, "stroke");
    ctx.restore();
  }
  function drawSymbol(ctx, sym, x, y, t) {
    ctx.save();
    ctx.translate(x, y);
    if (sym === "7") {
      ctx.font = "230px 'Dela Gothic One'";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineJoin = "round";
      ctx.strokeStyle = "#2a0008";
      ctx.lineWidth = 30;
      $stroke(ctx, "strokeText", "7", 0, 8);
      const gg = ctx.createLinearGradient(0, -90, 0, 90);
      gg.addColorStop(0, "#fff6c0");
      gg.addColorStop(1, "#c76a00");
      ctx.strokeStyle = gg;
      ctx.lineWidth = 16;
      $stroke(ctx, "strokeText", "7", 0, 8);
      const rg = ctx.createLinearGradient(0, -90, 0, 90);
      rg.addColorStop(0, "#ff8a8a");
      rg.addColorStop(0.5, "#ff1a2a");
      rg.addColorStop(1, "#8a0010");
      ctx.fillStyle = rg;
      $stroke(ctx, "fillText", "7", 0, 8);
    } else if (sym === "bar") {
      ctx.fillStyle = "#111";
      ctx.strokeStyle = "#ffc21a";
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.roundRect(-110, -48, 220, 96, 14);
      $stroke(ctx, "fill");
      $stroke(ctx, "stroke");
      ctx.font = "66px 'Dela Gothic One'";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#fff";
      $stroke(ctx, "fillText", "BAR", 0, 4);
    } else if (sym === "star") {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? 42 : 100, a = i / 10 * Math.PI * 2 - Math.PI / 2;
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      const sg = ctx.createRadialGradient(0, -20, 5, 0, 0, 100);
      sg.addColorStop(0, "#fffbe0");
      sg.addColorStop(1, "#ffb000");
      ctx.fillStyle = sg;
      $stroke(ctx, "fill");
      ctx.lineWidth = 8;
      ctx.strokeStyle = "#8a5000";
      $stroke(ctx, "stroke");
    } else if (sym === "girl" && GIRL) {
      const r = 100;
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, 7);
      const bg = ctx.createRadialGradient(0, -30, 0, 0, 0, r);
      bg.addColorStop(0, "#c8f0ff");
      bg.addColorStop(1, "#3a7ae0");
      ctx.fillStyle = bg;
      $stroke(ctx, "fill");
      ctx.clip();
      const fx = FACE.x * GIRL.width, fy = FACE.y * GIRL.height, sz = FACE.s * GIRL.height * 1.9;
      $stroke(ctx, "drawImage", GIRL, fx - sz / 2, fy - sz * 0.42, sz, sz, -r, -r, r * 2, r * 2);
      ctx.restore();
      ctx.lineWidth = 8;
      ctx.strokeStyle = "#ff5aa5";
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, 7);
      $stroke(ctx, "stroke");
    } else if (sym === "mascot" && MASCOT) {
      drawImg(ctx, MASCOT, 0, 0, 210);
    } else if (sym === "mascot" || sym === "girl") {
      ctx.fillStyle = "#ff5aa5";
      ctx.beginPath();
      ctx.arc(0, 0, 80, 0, 7);
      $stroke(ctx, "fill");
    }
    ctx.restore();
  }
  function slotMain(ctx, m, t) {
    const done = 1.7, hits = [[0, 1], [0.3, 0.8], [done, 0.9]];
    for (let b = 2.1; b < 3.4; b += 0.4) hits.push([b, 0.35]);
    const pk = decay(m, hits, 13);
    ctx.save();
    ctx.translate(CX, CY);
    ctx.scale(1 + pk * 0.05, 1 + pk * 0.05);
    ctx.translate(-CX, -CY);
    shakeAt(ctx, t, 4 + pk * 28);
    $part(ctx, "backdrop", CX, CY, W, H, () => {
      rainbowBG(ctx, t * 2.6);
    });
    $part(ctx, "accent", 1250, 560, 1190, 500, () => {
      ctx.save();
      ctx.globalAlpha = 0.25;
      ctx.font = "560px 'Dela Gothic One'";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.translate(1250, 560);
      ctx.rotate(-0.06);
      ctx.scale(1 + pk * 0.08, 1 + pk * 0.08);
      ctx.fillStyle = "#fff";
      $stroke(ctx, "fillText", "777", 0, 0);
      ctx.restore();
    });
    $part(ctx, "effect", CX, CY, W, H, () => {
      coinFountain(ctx, m, 0, 3.2, 240);
    });
    const gk = lin(m, 0.1, 0.4);
    if (gk > 0) $part(ctx, "figure", 470 - (1 - eo5(gk)) * 900, 540, 840, 1080, () => {
      if (gk > 0) {
        const gx = 470 - (1 - eo5(gk)) * 900;
        if (gk < 1) for (let k = 1; k <= 4; k++) drawImg(ctx, silhouette(GIRL_SIL, `hsl(${k * 70},100%,60%)`), gx - k * 90 * (1 - gk), 830, 1700, -0.02, 0.35);
        neonOutline(ctx, GIRL_SIL, gx, 830, 1700 + pk * 40, t, -0.02);
        drawImg(ctx, GIRL, gx, 830, 1700 + pk * 40, -0.02);
      }
    });
    const tk = lin(m, 0.3, 0.48);
    if (tk > 0) {
      const s = tk < 1 ? 2.6 - 1.6 * eback(tk, 1.4) : 1 + pk * 0.06;
      title3D(ctx, t, 1250, 290, s * 1.05, -0.06, 18, ["#2a0a50", "#4a1080"]);
    }
    const nk = eo(lin(m, 0.5, 0.7));
    if (nk > 0) {
      ctx.save();
      ctx.globalAlpha = nk;
      $part(ctx, "plate", 1310, 638, 950, 355, () => {
        ctx.fillStyle = "rgba(20,6,40,0.85)";
        ctx.beginPath();
        ctx.moveTo(840, 480);
        ctx.lineTo(1780, 460);
        ctx.lineTo(1760, 800);
        ctx.lineTo(860, 815);
        $stroke(ctx, "fill");
      });
      $part(ctx, "byline", 1300, 530, 860, 76, () => {
        ctx.font = "900 54px 'Noto Sans TC'";
        ctx.textAlign = "center";
        ctx.lineJoin = "round";
        ctx.strokeStyle = "#1a0838";
        ctx.lineWidth = 12;
        fitText(ctx, CFG.sub1, 1300, 530, 860, "900 54px 'Noto Sans TC'", "#fff", "#1a0838", 12, "center");
      });
      const c = CFG.n * eo(lin(m, 0.6, done));
      $part(ctx, "amount", 1150, 660, 350, 212, () => {
        odometer(ctx, 1060, 660, c, t);
      });
      const ds = m >= done ? 1 + decay(m, [[done, 1]], 8) * 0.25 : 1;
      $part(ctx, "badge", 1530, 665, 400, 120, () => {
        ctx.save();
        ctx.translate(1530, 665);
        ctx.scale(ds, ds);
        ctx.font = "900 92px 'Noto Sans TC'";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.strokeStyle = "#1a0838";
        ctx.lineWidth = 16;
        $stroke(ctx, "strokeText", LX("lblGift0"), 0, 0, 400);
        const ag = ctx.createLinearGradient(0, -46, 0, 46);
        ag.addColorStop(0, "#fff3a0");
        ag.addColorStop(1, "#ff7a00");
        ctx.fillStyle = ag;
        $stroke(ctx, "fillText", LX("lblGift0"), 0, 0, 400);
        ctx.restore();
      });
      ctx.restore();
    }
    if (m > 0.8) $part(ctx, "pet", 1690, 935, 310, 300, () => {
      mascotAt2(ctx, t, lin(m, 0.8, 1.1), 1690, 935, 300, true);
    });
    ctx.restore();
    $part(ctx, "confetti", CX, CY, W, H, () => {
      confetti(ctx, m, 0, 130, ["#ff5aa5", "#ffe14a", "#5ad8ff", "#7aff8a", "#fff"], 7);
    });
    if (m > 0.5) $part(ctx, "ticker", CX, CY, W, H, () => {
      if (m > 0.5) {
        const e = 1 - eo5(lin(m, 0.5, 0.7));
        tickerBand(ctx, t, 92 - e * 180, -1);
        tickerBand(ctx, t, H - 92 + e * 180, 1);
      }
    });
    $part(ctx, "lights", CX, CY, W, H, () => {
      ledFrame(ctx, t);
    });
    if (m >= 0.3) flash(ctx, (1 - lin(m, 0.3, 0.4)) * 0.4, "#fff");
    if (m >= done) flash(ctx, (1 - lin(m, done, done + 0.1)) * 0.3, "#ffe680");
  }
  function odometer(ctx, x, y, val, t) {
    const nd = Math.max(2, String(Math.round(CFG.n)).length), pitch = 340 / nd, wW = pitch - 20 * Math.min(1, 2 / nd), wH = 210, left = x - 85, fs = Math.round(170 * Math.min(1, wW / 150));
    $part(ctx, "amount", x + 85, y, 348, wH + 8, () => {
      for (let j = 0; j < nd; j++) {
        const p = Math.pow(10, nd - 1 - j), dv = p === 1 ? val % 10 : Math.floor(val / p) % 10 + Math.max(0, val % p / p * 10 - 9), cx = left + pitch * (j + 0.5);
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(cx - wW / 2, y - wH / 2, wW, wH, 16);
        const bg = ctx.createLinearGradient(0, y - wH / 2, 0, y + wH / 2);
        bg.addColorStop(0, "#3a0010");
        bg.addColorStop(0.5, "#8a0020");
        bg.addColorStop(1, "#3a0010");
        ctx.fillStyle = bg;
        $stroke(ctx, "fill");
        ctx.clip();
        ctx.font = `${fs}px 'Dela Gothic One'`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        for (let k = Math.floor(dv) - 1; k <= Math.floor(dv) + 2; k++) {
          const yy = y + (k - dv) * -wH + 8, d = (k % 10 + 10) % 10, gg = ctx.createLinearGradient(0, yy - 70, 0, yy + 70);
          gg.addColorStop(0, "#fff6c0");
          gg.addColorStop(1, "#ffb000");
          ctx.fillStyle = gg;
          $stroke(ctx, "fillText", String(d), cx, yy);
        }
        const sh = ctx.createLinearGradient(0, y - wH / 2, 0, y + wH / 2);
        sh.addColorStop(0, "rgba(0,0,0,0.6)");
        sh.addColorStop(0.3, "rgba(0,0,0,0)");
        sh.addColorStop(0.7, "rgba(0,0,0,0)");
        sh.addColorStop(1, "rgba(0,0,0,0.6)");
        ctx.fillStyle = sh;
        $stroke(ctx, "fillRect", cx - wW / 2, y - wH / 2, wW, wH);
        ctx.restore();
        ctx.save();
        ctx.lineWidth = 8;
        ctx.strokeStyle = `hsl(${(t * 400 + j * 90) % 360},100%,65%)`;
        ctx.shadowColor = ctx.strokeStyle;
        ctx.shadowBlur = 20;
        ctx.beginPath();
        ctx.roundRect(cx - wW / 2, y - wH / 2, wW, wH, 16);
        $stroke(ctx, "stroke");
        ctx.restore();
      }
    });
  }
  function xg10t_d3(ctx, t) {
    const keep = exitV2.center, po = xg10t_pose3(Math.min(t, XG10T.d3.dur - 0.6));
    exitV2.center = [po.x, po.cy];
    try {
      $sequence(ctx, t, { T: 1e9, exit: 0.55, exitKind: "iris", pre: xg10t_d3Scene });
    } finally {
      exitV2.center = keep;
    }
  }
  function xg10t_d3Scene(ctx, t) {
    const T = XG10T.d3, C = XG10T_C.d3, B = T.boom, po = xg10t_pose3(t), ck = lin(t, T.charge, B), cke = ei(ck), after = t >= B, qa = t - B, app = eo(lin(t, 0, 0.35));
    const pk = decay(t, [[T.land, 1], [T.hop, 0.4], [B, 1.4], [T.title, 0.4], [T.amt1, 0.3]], 9), gcx = po.x, gcy = po.cy;
    const glow = after ? 0.2 + 0.85 * Math.exp(-qa * 2.2) + 0.07 * Math.sin(t * 2.4) : 0.85 * cke;
    ctx.save();
    ctx.globalAlpha = app;
    dimBG(ctx, 1, [600, 500, 1e3, "rgba(90,140,255,0.35)"]);
    $part(ctx, "backdrop", CX, CY, W, H, () => {
      ctx.save();
      ctx.globalAlpha *= 0.9;
      $stroke(ctx, "drawImage", xg10_bg(), -60, -40, W + 120, H + 80);
      ctx.restore();
    });
    ctx.save();
    camV2(ctx, gcx, XG10T_G.d3.gy - XG10_BASE * XG10T_G.d3.r, 1 + 0.06 * (after ? Math.exp(-qa * 5) : cke) + pk * 0.01);
    shakeAt(ctx, t, pk * 16 + (t < B ? cke * 6 : 0));
    $part(ctx, "snow", CX, CY, W, H, () => xg10_snowBg(ctx, t, 1, 0, 50));
    if (ck > 0 && t < B + 0.2) $part(ctx, "effect", CX, CY, W, H, () => {
      ctx.fillStyle = `rgba(4,6,24,${0.45 * eo(ck) * (after ? 1 - qa / 0.2 : 1)})`;
      $stroke(ctx, "fillRect", -100, -100, W + 200, H + 200);
    });
    const ra = t < B ? 0.8 * cke : 0.28 + 0.6 * Math.exp(-qa * 1.6);
    if (ra > 0) $part(ctx, "effect", gcx, gcy, po.r * 3, po.r * 3, () => {
      const rc = xg10_rays(), rs = (t < B ? 0.75 + 0.25 * cke : 1.05 + 0.15 * Math.exp(-qa * 2)) * po.r / 300;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = ra;
      ctx.translate(gcx, gcy);
      ctx.rotate(t * 0.16);
      $stroke(ctx, "drawImage", rc, -800 * rs, -800 * rs, 1600 * rs, 1600 * rs);
      ctx.restore();
    });
    xg10t_flakes(ctx, t, B, gcx, gcy - po.r * 0.2, { n: 40, d0: 260, d1: 950, s0: 30, s1: 150, layer: 2 });
    if (t >= T.fall) {
      xg10t_shadow(ctx, po.x, po.gy, po.r, -po.dy);
      $part(ctx, "effect", gcx, gcy, po.r * 3, po.r * 3, () => {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = 0.32 + glow * 0.4;
        ctx.translate(po.x, po.gy + 16);
        ctx.scale(1, 0.18);
        $stroke(ctx, "drawImage", tintDot("#cfeeff"), -po.r * 1.4, -po.r * 1.4, po.r * 2.8, po.r * 2.8);
        ctx.restore();
      });
      if (t < T.land) $part(ctx, "intro", gcx, gcy, po.r * 2.3, po.r * 3, () => {
        const v = lin(t, T.fall, T.land);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.lineCap = "round";
        for (let i = 0; i < 14; i++) {
          const sx = po.x + (R(i, 951) * 2 - 1) * po.r * 1.15, len = 140 + R(i, 952) * 280, y0 = po.cy - po.r * (0.2 + R(i, 953) * 0.9) - (t * 2500 + R(i, 954) * 850) % 850;
          ctx.globalAlpha = v * (0.25 + R(i, 955) * 0.35);
          ctx.strokeStyle = "#d8ecff";
          ctx.lineWidth = 2 + R(i, 956) * 4;
          ctx.beginPath();
          ctx.moveTo(sx, y0);
          ctx.lineTo(sx, y0 - len);
          $stroke(ctx, "stroke");
        }
        ctx.restore();
      });
      xg10t_globe(ctx, t, { ...po, glow, lit: lin(t, T.land, T.land + 1), p: XG10T_P.d3(t), E: xg10t_E("d3", t), nk: lin(t, T.name0, T.name1) });
      xg10t_puffs(ctx, t, po.x, po.gy, po.r, [[T.land, 1], [T.hop, 0.45]]);
      const sw = (t - T.name1) / 2.4 % 1;
      if (t > T.name1 && sw < 0.35) $part(ctx, "accent", po.x, gcy + XG10_PLATE.y * po.r, XG10_PLATE.w * po.r, 48, () => {
        const q = sw / 0.35, hx = po.x + (-0.5 + q) * XG10_PLATE.w * po.r, hy = po.cy + XG10_PLATE.y * po.r;
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = Math.sin(q * Math.PI) * 0.7;
        $stroke(ctx, "drawImage", tintDot("#fff0c0"), hx - 26, hy - 26, 52, 52);
        ctx.restore();
      });
    }
    if (ck > 0 && t < B) $part(ctx, "confetti", CX, CY, W, H, () => {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.lineCap = "round";
      const dot = tintDot("#d6f2ff");
      for (let i = 0; i < 44; i++) {
        const q = ((t - T.charge) * (0.8 + R(i, 921) * 0.9) * (1 + ck) + R(i, 922)) % 1, a = R(i, 923) * 6.283, d = po.r * 1.02 + (450 + R(i, 924) * 550) * Math.pow(1 - q, 1.6), d2 = d + 30 + 130 * (1 - q), s = 6 + R(i, 925) * 10, al = Math.sin(q * Math.PI) * Math.min(1, ck * 2.5);
        const ca = Math.cos(a), sa = Math.sin(a) * 0.85;
        ctx.globalAlpha = al * 0.5;
        ctx.strokeStyle = "#bfe8ff";
        ctx.lineWidth = s * 0.5;
        ctx.beginPath();
        ctx.moveTo(gcx + ca * d, gcy + sa * d);
        ctx.lineTo(gcx + ca * d2, gcy + sa * d2);
        $stroke(ctx, "stroke");
        ctx.globalAlpha = al;
        $stroke(ctx, "drawImage", dot, gcx + ca * d - s, gcy + sa * d - s, s * 2, s * 2);
      }
      ctx.restore();
    });
    if (after && qa < 0.8) {
      ringBurst(ctx, gcx, gcy, qa, { r0: po.r * 0.9, r1: 1e3, sq: 0.8, dur: 0.55, col: "rgba(210,240,255,0.95)", w: 44, rot: 0 });
      ringBurst(ctx, gcx, gcy, qa - 0.12, { r0: po.r, r1: 760, sq: 0.8, dur: 0.55, col: "rgba(255,255,255,0.8)", w: 20, rot: 0 });
    }
    xg10t_sparks(ctx, t, B, gcx, gcy, 70, 400, 1300, 1.3);
    xg10t_flakes(ctx, t, B, gcx, gcy - po.r * 0.2, { n: 40, d0: 260, d1: 950, s0: 30, s1: 150, layer: 1 });
    const k = lin(t, T.card0, T.card0 + 0.5);
    if (k > 0) {
      const cc = xg10t_card(C.w, C.h), e = k < 1 ? eback(k, 1.4) : 1;
      ctx.save();
      ctx.translate(C.x + (1 - eo5(k)) * 900, C.y + Math.sin(t * 1.3) * 4);
      ctx.rotate(-0.022 + (1 - e) * 0.3 + Math.sin(t * 1.1) * 4e-3);
      $part(ctx, "plate", 0, 0, C.w, C.h, () => $stroke(ctx, "drawImage", cc, -cc.width / 2, -cc.height / 2));
      const ok = t >= T.type1 && k >= 1, tw = C.w - 150, th = C.h - 110;
      $part(ctx, "message", -4, 10, tw, th, () => {
        if (P.msg) drawMsg(ctx, P.msg, -4, 10, tw, th, { max: 48, min: 22, weight: 700, fam: XG10T_HAND, fill: XG10T_INK, reveal: msgLen() * lin(t, T.type0, T.type1), box: ok });
        else {
          const a = lin(t, T.type0, T.type0 + 0.5);
          ctx.globalAlpha *= a;
          fitText(ctx, LX("thanks"), 0, 8, tw, cyFont(72), XG10T_INK, null, 0, "center");
          if (ok && a >= 1) dbgBoxC(ctx, "text", "msg", 0, 8, tw, 86);
        }
      });
      ctx.restore();
    }
    if (MASCOT && t >= T.amt1 - 0.2) mascotV2(ctx, t, lin(t, T.amt1 - 0.2, T.amt1 + 0.15), 1800, 975, 170, true);
    const ak = lin(t, T.amt0, T.amt1);
    if (ak > 0) {
      const c = xg10_amt(P.amountText), A = XG10T_AMT3, fit = Math.min(0.82, A.w / c.tw), s = fit * (ak < 1 ? eback(ak, 2.4) : 1) * (1 + pk * 0.05 + 0.015 * Math.sin(t * 3)), y = A.y + Math.sin(t * 1.8) * 4;
      $part(ctx, "amount", A.x, y, Math.max(1, c.tw * fit), c.th * fit * 1.1, () => {
        ctx.save();
        ctx.globalAlpha *= Math.min(1, ak * 3);
        ctx.translate(A.x, y);
        ctx.scale(s, s);
        $stroke(ctx, "drawImage", c, -c.width / 2, -c.height / 2);
        ctx.restore();
        if (ak >= 1) {
          dbgBoxC(ctx, "text", "amount", A.x, y, c.tw * fit, c.th * fit * 1.1);
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          for (let i = 0; i < 6; i++) {
            const ph = (t * 0.7 + R(i, 901)) % 1, sa = Math.sin(ph * Math.PI);
            star4(ctx, A.x + (R(i, 902) - 0.5) * c.tw * fit, y + (R(i, 903) - 0.5) * c.th * fit * 0.9, 8 + sa * 18, i % 2 ? "#ffffff" : "#fff2b0", sa * 0.9);
          }
          ctx.restore();
        }
      });
      const q = t - T.amt1;
      if (q >= 0 && q < 0.45) ringBurst(ctx, A.x, y, q, { r0: 140, r1: 440, sq: 0.36, dur: 0.42, col: "rgba(255,240,200,0.9)", rot: 0 });
    }
    if (t >= T.title) {
      ringBurst(ctx, XG10T_TITLE3.x, XG10T_TITLE3.y, t - T.title, { r1: 900, sq: 0.4, col: "rgba(220,240,255,0.9)" });
      shardsV2(ctx, XG10T_TITLE3.x, XG10T_TITLE3.y, t - T.title, 20, ["#ffffff", "#d6f2ff", "#fff2b0"]);
    }
    heroTitle(ctx, t, XG10T_TITLE3.x, XG10T_TITLE3.y, lin(t, T.title, T.title + 0.2), { maxW: XG10T_TITLE3.maxW, rot: -0.035, pk: pk * 0.6 + 0.04 * Math.sin(t * 2.6), depth: 14, s: 0.82 });
    if (after) $part(ctx, "snow", CX, CY, W, H, () => xg10_snowBg(ctx, t * 1.1 + 3, 0.7 * lin(t, B, B + 0.6), 70, 80));
    ctx.restore();
    ctx.restore();
    if (t >= T.land && t < T.land + 0.1) $part(ctx, "effect", CX, CY, W, H, () => flash(ctx, (1 - (t - T.land) / 0.1) * 0.12, "#eaf4ff"));
    if (after && qa < 0.26) $part(ctx, "effect", CX, CY, W, H, () => flash(ctx, Math.pow(1 - qa / 0.26, 2) * 0.6, "#eef8ff"));
  }
  function xg10t_card(w, h) {
    const key = w + "x" + h;
    let c = xg10t_cardCs.get(key);
    if (c) return c;
    const pad = 60, rr = 20, k = clamp(h / 400, 0.68, 1);
    c = mk(w + pad * 2, h + pad * 2);
    const x = c.getContext("2d");
    x.translate(c.width / 2, c.height / 2);
    x.save();
    x.shadowColor = "rgba(8,10,40,0.5)";
    x.shadowBlur = 34;
    x.shadowOffsetY = 14;
    x.fillStyle = "#fff7ea";
    x.beginPath();
    x.roundRect(-w / 2, -h / 2, w, h, rr);
    $stroke(x, "fill");
    x.restore();
    const pg = x.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
    pg.addColorStop(0, "#fffdf6");
    pg.addColorStop(0.6, "#fbf1e0");
    pg.addColorStop(1, "#f1e2c8");
    x.fillStyle = pg;
    x.beginPath();
    x.roundRect(-w / 2, -h / 2, w, h, rr);
    $stroke(x, "fill");
    x.save();
    x.clip();
    for (let i = 0; i < Math.round(w * h / 500); i++) {
      x.fillStyle = `rgba(160,120,80,${0.03 + R(i, 831) * 0.05})`;
      $stroke(x, "fillRect", (R(i, 832) - 0.5) * w, (R(i, 833) - 0.5) * h, 1.5, 1.5);
    }
    x.save();
    x.translate(w / 2 - 40 * k, -h / 2 + 40 * k);
    x.rotate(Math.PI / 4);
    const bw = 34 * k;
    const rb = x.createLinearGradient(0, -bw / 2, 0, bw / 2);
    rb.addColorStop(0, "#e86a7a");
    rb.addColorStop(0.45, "#c8354e");
    rb.addColorStop(1, "#8a1e36");
    x.fillStyle = rb;
    $stroke(x, "fillRect", -200, -bw / 2, 400, bw);
    x.fillStyle = "#f2cf7a";
    $stroke(x, "fillRect", -200, -bw / 2 - 2, 400, 3);
    $stroke(x, "fillRect", -200, bw / 2 - 1, 400, 3);
    x.restore();
    x.restore();
    const gold = x.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
    gold.addColorStop(0, "#f6dc8e");
    gold.addColorStop(0.35, "#c9933a");
    gold.addColorStop(0.65, "#f3d27a");
    gold.addColorStop(1, "#a8752a");
    x.strokeStyle = gold;
    x.lineWidth = 4;
    x.beginPath();
    x.roundRect(-w / 2 + 14, -h / 2 + 14, w - 28, h - 28, rr - 8);
    $stroke(x, "stroke");
    x.lineWidth = 1.5;
    x.beginPath();
    x.roundRect(-w / 2 + 22, -h / 2 + 22, w - 44, h - 44, rr - 12);
    $stroke(x, "stroke");
    for (const sx of [-1, 1]) star4(x, sx * (w / 2 - 22), h / 2 - 22, 12, "#d9a64a");
    const cf = XG10_IMG.cflake;
    if (cf) {
      const fh = 150 * k, fw = cf.width * fh / cf.height;
      x.save();
      x.translate(-w / 2 + 30 * k, -h / 2 + 24 * k);
      x.rotate(-0.22);
      x.shadowColor = "rgba(40,20,10,0.35)";
      x.shadowBlur = 10;
      x.shadowOffsetY = 4;
      $stroke(x, "drawImage", cf, -fw / 2, -fh / 2, fw, fh);
      x.restore();
    }
    if (xg10t_cardCs.size > 6) xg10t_cardCs.clear();
    xg10t_cardCs.set(key, c);
    return c;
  }
  function xg10t_sparks(ctx, t, t0, cx, cy, n, v0, v1, dur) {
    const q = t - t0;
    if (q < 0 || q > dur) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const dot = tintDot("#dff4ff");
    $part(ctx, "confetti", cx, cy, v1 * 2, v1 * 2, () => {
      for (let i = 0; i < n; i++) {
        const a = R(i, 891) * 6.283, v = v0 + R(i, 892) * (v1 - v0), d = v * (1 - Math.exp(-q * 2.6)) / 2.6, s = (5 + R(i, 893) * 12) * (1 - q / dur);
        ctx.globalAlpha = 1 - q / dur;
        $stroke(ctx, "drawImage", dot, cx + Math.cos(a) * d - s, cy + Math.sin(a) * d * 0.8 + q * q * 60 - s, s * 2, s * 2);
      }
    });
    ctx.restore();
  }
  function xg10t_puffs(ctx, t, x, gy, r, hits) {
    const dot = glowDot();
    ctx.save();
    hits.forEach(([h, amp], j) => {
      const q = (t - h) / 0.7;
      if (q < 0 || q > 1) return;
      ringBurst(ctx, x, gy - 4, t - h, { r0: r * 0.8, r1: r * 2.4 * amp, sq: 0.14, dur: 0.45, col: "rgba(225,240,255,0.85)", w: 18 * amp, rot: 0 });
      $part(ctx, "confetti", x, gy, r * 4, r * 1.5, () => {
        for (let i = 0; i < 20; i++) {
          const s = i % 2 ? 1 : -1, d = (r * 0.72 + R(i + j * 40, 871) * r * 0.9 * amp) * eo(q), py = gy - 8 - Math.sin(Math.min(1, q * 1.3) * Math.PI) * (12 + R(i, 872) * r * 0.5) * amp, sz = (8 + R(i, 873) * r * 0.2) * (0.6 + amp * 0.5);
          ctx.globalAlpha = (1 - q) * 0.75;
          $stroke(ctx, "drawImage", dot, x + s * d - sz, py - sz, sz * 2, sz * 2);
        }
      });
    });
    ctx.restore();
  }
  function xg10t_globe(ctx, t, o) {
    const r = o.r, cs = r / XG10_CR, cy = -XG10_BASE * r, glow = o.glow || 0;
    ctx.save();
    ctx.translate(o.x, o.gy + (o.dy || 0));
    ctx.rotate(o.rot || 0);
    ctx.scale(o.sx ?? 1, o.sy ?? 1);
    const Pl = XG10_PLATE, py = cy + Pl.y * r;
    $part(ctx, "globe", 0, (cy - r) / 2, r * 2, r - cy, () => {
      ctx.save();
      ctx.translate(0, cy);
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, 7);
      ctx.clip();
      const sc = xg10_innerScene(), m = 1.05;
      $stroke(ctx, "drawImage", sc, -r * m, -r * m * 0.98, r * 2 * m, r * 2 * m);
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, 7);
      ctx.arc(0, 0, r * 0.84, 0, 7, true);
      ctx.clip();
      ctx.globalAlpha = 0.9;
      $stroke(ctx, "drawImage", sc, -r * 0.94, -r * 0.9, r * 1.88, r * 1.88);
      ctx.restore();
      $part(ctx, "lights", 0, 0, r * 2, r * 2, () => {
        const lights = 0.65 + 0.35 * Math.sin(t * 2.3);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.scale(cs * m, cs * m);
        XG10_LIGHTS.forEach(([lx, ly], i) => {
          const tw = 0.45 + 0.55 * Math.abs(Math.sin(t * (1.6 + R(i, 861) * 2.2) + i));
          ctx.globalAlpha = tw * lights;
          $stroke(ctx, "drawImage", tintDot(["#ffd98a", "#ff9aa8", "#fff4d0", "#a8e4ff"][i % 4]), lx - 13, ly - 13 + 4, 26, 26);
        });
        ctx.restore();
      });
      $part(ctx, "globeSnow", 0, 0, r * 2, r * 2, () => {
        xg10t_snow(ctx, t, r, o.p, o.E);
        const sa = sstep(clamp(o.p - 0.15));
        if (sa > 0.02) {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.globalAlpha = 0.22 * sa;
          ctx.rotate(o.E * 0.8);
          $stroke(ctx, "drawImage", glowDot(), -r * 0.9, -r * 0.75, r * 1.8, r * 1.5);
          ctx.restore();
        }
      });
      if (glow > 0) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const gr = ctx.createRadialGradient(0, r * 0.1, 0, 0, 0, r);
        gr.addColorStop(0, `rgba(235,250,255,${0.9 * glow})`);
        gr.addColorStop(0.5, `rgba(170,225,255,${0.45 * glow})`);
        gr.addColorStop(1, `rgba(140,200,255,${0.25 * glow})`);
        ctx.fillStyle = gr;
        $stroke(ctx, "fillRect", -r, -r, r * 2, r * 2);
        ctx.restore();
      }
      if (o.lit > 0) {
        const ph = (t * 0.28 + (o.ph || 0)) % 1, bx = -1.6 * r + ph * 3.2 * r, bd = xg10_band();
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = 0.22 * o.lit;
        ctx.rotate(0.55);
        $stroke(ctx, "drawImage", bd, bx - 120 * cs * 1.4, -450 * cs * 1.2, 240 * cs * 1.4, 900 * cs * 1.2);
        ctx.restore();
      }
      const cg = ctx.createLinearGradient(0, r * 0.2, 0, r);
      cg.addColorStop(0, "rgba(40,70,140,0)");
      cg.addColorStop(1, "rgba(40,70,140,0.35)");
      ctx.fillStyle = cg;
      $stroke(ctx, "fillRect", -r, 0, r * 2, r);
      ctx.restore();
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const cu = xg10_caustic();
      ctx.globalAlpha = clamp(0.55 + 0.25 * Math.sin(t * 3.1) + glow * 0.4);
      $stroke(ctx, "drawImage", cu, -r * 0.62, r * 0.47, r * 1.24, r * 0.33);
      ctx.restore();
      const gl = xg10_glass(), gp = 30 * cs;
      $stroke(ctx, "drawImage", gl, -r - gp, -r - gp, r * 2 + gp * 2, r * 2 + gp * 2);
      if (glow > 0) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = clamp(glow);
        $stroke(ctx, "drawImage", gl, -r - gp, -r - gp, r * 2 + gp * 2, r * 2 + gp * 2);
        ctx.restore();
      }
      ctx.restore();
      const bs = xg10_base();
      $stroke(ctx, "drawImage", bs, -bs.ox * cs, cy - bs.oy * cs, bs.width * cs, bs.height * cs);
      if (o.nk === void 0) {
        star4(ctx, 0, py, r * 0.11, "#6a3c10", 0.85);
        star4(ctx, 0, py - r * 8e-3, r * 0.09, "#fff2c0", 0.5);
      }
    });
    if (o.nk > 0) {
      const s = r / XG10_A.r, pw = Pl.w * XG10_A.r - 44, ph = Pl.h * XG10_A.r - 26, fam = nwFont(10).replace(/^900 10px /, "");
      $part(ctx, "byline", 0, py, pw * s, ph * s, () => {
        ctx.save();
        ctx.translate(0, py);
        ctx.scale(s, s);
        if (o.nk < 1) {
          ctx.beginPath();
          ctx.rect(-pw / 2 - 10, -ph, (pw + 20) * o.nk, ph * 2);
          ctx.clip();
        }
        ctx.font = `900 52px ${fam}`;
        const nw1 = ctx.measureText(P.name).width, npx = Math.min(52, Math.floor(52 * pw / Math.max(1, nw1)));
        if (npx >= 28) {
          ctx.font = `900 ${npx}px ${fam}`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillStyle = "rgba(255,250,225,0.75)";
          $stroke(ctx, "fillText", P.name, 0, 4);
          ctx.fillStyle = "#4a2a0c";
          $stroke(ctx, "fillText", P.name, 0, 2);
        } else {
          drawMsg(ctx, P.name, 0, 2, pw, ph, { max: 52, min: 20, fam, weight: 900, gap: 1.1, fill: "rgba(255,250,225,0.75)", box: false });
          drawMsg(ctx, P.name, 0, 0, pw, ph, { max: 52, min: 20, fam, weight: 900, gap: 1.1, fill: "#4a2a0c", box: false });
        }
        if (o.nk >= 1 && o.box !== false) dbgBox(ctx, "text", "name", -pw / 2, -ph / 2, pw / 2, ph / 2);
        ctx.restore();
        if (o.nk < 1) {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          const hx = (-pw / 2 + pw * o.nk) * s;
          $stroke(ctx, "drawImage", tintDot("#fff2c0"), hx - 40, py - 40, 80, 80);
          star4(ctx, hx, py, 34 * s, "#ffffff", 0.9);
          ctx.restore();
        }
      });
    }
    ctx.restore();
  }
  function xg10t_snow(ctx, t, r, p, E) {
    const a = sstep(clamp(p * 1.15)), vort = clamp(p - 1), dot = glowDot(), k = r / XG10_CR, sc = Math.min(1, r / 260), n0 = Math.round(50 + 80 * sc), n = n0 + Math.round(170 * sc * a);
    for (let i = 0; i < n; i++) {
      const d = R(i, 851), v = 0.03 + d * 0.05, bx = (R(i, 852) * 2 - 1) * 0.88 + Math.sin(t * 0.7 + i) * 0.02, by = -0.95 + (R(i, 853) * 1.55 + t * v) % 1.55;
      const ang = R(i, 854) * 6.283 + E * (1.5 + R(i, 855) * 2.3), rad = (0.18 + R(i, 856) * 0.68) * (1 - vort * 0.45), sx = Math.cos(ang) * rad, sy = Math.sin(ang) * rad * 0.85 - 0.08 + Math.sin(E * 2 + i) * 0.05 * a;
      const x = mixv(bx, sx, a), y = mixv(by, sy, a);
      if (x * x + y * y > 0.88) continue;
      let al = (i >= n0 ? a : 1) * (0.55 + d * 0.45);
      if (a < 0.5) al *= clamp((0.6 - by) / 0.25) * clamp((by + 0.95) / 0.12);
      if (al <= 0.02) continue;
      const s = Math.max(1.6, (2.4 + d * 5 + (i % 9 === 0 ? 5 * a : 0)) * k * (1 + vort * 0.4 + a * 0.7) * (1.6 - 0.6 * sc));
      ctx.globalAlpha = al;
      $stroke(ctx, "drawImage", dot, x * r - s, y * r - s, s * 2, s * 2);
      if (a > 0.3 && i % 2 === 0) {
        const a2 = ang - 0.16, x2 = mixv(bx, Math.cos(a2) * rad, a), y2 = mixv(by, Math.sin(a2) * rad * 0.85 - 0.08 + Math.sin(E * 2 + i) * 0.05 * a, a), s2 = s * 0.8;
        ctx.globalAlpha = al * 0.45 * a;
        $stroke(ctx, "drawImage", dot, x2 * r - s2, y2 * r - s2, s2 * 2, s2 * 2);
      }
    }
    ctx.globalAlpha = 1;
  }
  function xg10t_shadow(ctx, x, gy, r, lift, a = 1) {
    $part(ctx, "effect", x, gy, r * 2.5, r * 0.3, () => {
      const k = clamp(1 - lift / 1400), w = r * 1.25 * (0.4 + 0.6 * k);
      ctx.save();
      ctx.translate(x, gy - 4);
      ctx.scale(1, 0.13);
      ctx.globalAlpha = a * (0.25 + 0.75 * k);
      const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, w);
      gr.addColorStop(0, "rgba(20,20,60,0.7)");
      gr.addColorStop(0.6, "rgba(30,30,80,0.3)");
      gr.addColorStop(1, "rgba(30,30,80,0)");
      ctx.fillStyle = gr;
      $stroke(ctx, "fillRect", -w, -w, w * 2, w * 2);
      ctx.restore();
    });
  }
  function xg10t_flakes(ctx, t, t0, cx, cy, o) {
    const q = t - t0;
    if (q < 0) return;
    const life = o.life ?? 1e9, fade = clamp((life - q) / 0.6);
    if (fade <= 0) return;
    $part(ctx, "flakes", cx, cy, o.d1 * 2.4, o.d1 * 2, () => {
      for (let i = 0; i < o.n; i++) {
        const big = i % 5 === 0;
        if (o.layer === 1 && big || o.layer === 2 && !big) continue;
        const a = o.up ? -Math.PI * (0.06 + 0.88 * R(i, 881)) : R(i, 881) * Math.PI * 2, D = o.d0 + R(i, 882) * (o.d1 - o.d0), out = D * (1 - Math.exp(-q * 3.2)), sp = 30 + R(i, 883) * 60;
        const x = cx + Math.cos(a) * out * 1.2 + Math.sin(q * 0.9 + i) * 24 * Math.min(1, q), y = cy + Math.sin(a) * out * 0.85 + Math.max(0, q - 0.4) * sp;
        const s = (big ? o.s1 : o.s0 + R(i, 885) * (o.s1 - o.s0) * 0.5) * (0.4 + 0.6 * eo(Math.min(1, q * 3))), v = big && o.blur !== false ? 3 : i % 3;
        ctx.save();
        ctx.globalAlpha = (big ? 0.6 : 0.92) * Math.min(1, q * 6) * fade;
        ctx.translate(x, y);
        ctx.rotate(R(i, 886) * 6 + q * (R(i, 887) - 0.5) * 2.4);
        $stroke(ctx, "drawImage", xg10_flake(v), -s / 2, -s / 2, s, s);
        ctx.restore();
      }
    });
  }
  function xt9t_d3(ctx, t) {
    $sequence(ctx, t, { T: 1e9, exit: 0.55, exitKind: "iris", pre: xt9t_d3Scene });
  }
  function xt9t_d3Scene(ctx, t) {
    const T = XT9T_T.d3, B = T.boom, L = XT9T_D3, app = eo(lin(t, 0, 0.35)), bk = eo(lin(t, B, B + 0.6)), lit4 = T.cues.reduce((s, q) => s + eo(lin(t, q, q + 0.4)), 0) / 4;
    const hits = [[B, 1], [T.title, 0.5], [T.amount, 0.45]];
    for (let b = T.amount + 1.2; b < T.dur; b += 1.2) hits.push([b, 0.1]);
    const pk = decay(t, hits, 9);
    ctx.save();
    ctx.globalAlpha = app;
    dimBG(ctx, 1, [L.tx, 620, 1e3, `rgba(40,60,150,${0.4 * (1 - bk)})`]);
    $part(ctx, "backdrop", CX, CY, W, H, () => {
      ctx.save();
      ctx.fillStyle = "rgba(4,6,22,0.22)";
      $stroke(ctx, "fillRect", -80, -80, W + 160, H + 160);
      ctx.restore();
    });
    if (bk > 0 || lit4 > 0) $part(ctx, "effect", L.tx, 620, 1100, 900, () => {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = clamp(0.25 * lit4 + 0.45 * bk + 0.08 * Math.sin(t * 1.7) * bk);
      $stroke(ctx, "drawImage", tintDot("#ffae5e"), L.tx - 700, 80, 1400, 1100);
      ctx.restore();
    });
    ctx.save();
    camV2(ctx, CX, CY, 1 + pk * 0.012);
    shakeAt(ctx, t, pk * 10);
    $part(ctx, "backdrop", L.tx, L.ty + 900 * L.s + 38, 1100, 210, () => {
      const gy = L.ty + 900 * L.s + 8, gg = ctx.createRadialGradient(L.tx, gy + 30, 20, L.tx, gy + 30, 520);
      gg.addColorStop(0, bk > 0 ? "rgba(255,236,214,0.75)" : "rgba(200,214,255,0.55)");
      gg.addColorStop(1, "rgba(200,214,255,0)");
      ctx.save();
      ctx.translate(L.tx, gy + 30);
      ctx.scale(1, 0.18);
      ctx.translate(-L.tx, -gy - 30);
      ctx.fillStyle = gg;
      $stroke(ctx, "fillRect", L.tx - 560, gy - 500, 1120, 1100);
      ctx.restore();
    });
    xt9t_snow(ctx, t, 70, 2201, -20, -40, W + 40, H + 80, 1.8, 46, 0.55, bk > 0 ? "#fff0dc" : "#d6e0ff");
    const d = t - B;
    if (d >= 0) $part(ctx, "effect", CX, CY, W, H, () => {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = clamp(0.16 + 0.34 * Math.exp(-d * 2.6));
      ctx.translate(L.tx, L.ty - 38 * L.s);
      ctx.rotate(t * 0.12);
      const rs = 560 + 260 * eo(clamp(d / 0.5));
      $stroke(ctx, "drawImage", xt9t_rays(), -rs, -rs, rs * 2, rs * 2);
      ctx.restore();
    });
    ctx.save();
    ctx.translate(L.tx, L.ty);
    ctx.scale(L.s, L.s);
    xt9t_treeDraw(ctx, t);
    xt9t_star(ctx, t);
    xt9t_gather(ctx, t);
    xt9t_orb(ctx, t);
    ctx.restore();
    const [sx, sy] = [L.tx, L.ty - 38 * L.s];
    ringBurst(ctx, sx, sy, d, { r0: 50, r1: 1100, sq: 0.9, w: 26, dur: 0.7, col: "rgba(255,230,160,0.75)" });
    if (d >= 0 && d < 1.8) xt9t_sparks(ctx, sx, sy, d, 70, 2211, 300, 900, 20, 1.6, 0.85);
    if (d >= 0) sparkleField(ctx, t * 0.8, 12, L.tx - 300, 240, L.tx + 300, 980, 0.55, ["#fff", "#ffe6a8"], "confetti");
    if (bk > 0) {
      $part(ctx, "accent", CX, CY, W, H, () => {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        for (let i = 0; i < 14; i++) {
          const x = R(i, 2241) * W + Math.sin(t * 0.3 + i) * 40, y = ((R(i, 2242) * (H + 300) - t * (20 + R(i, 2243) * 26)) % (H + 300) + H + 300) % (H + 300) - 150, r = 36 + R(i, 2244) * 60;
          ctx.globalAlpha = bk * (0.08 + 0.08 * Math.sin(t * 1.3 + i * 2));
          $stroke(ctx, "drawImage", tintDot(["#ffd28a", "#ff9a8a", "#fff0c8"][i % 3]), x - r, y - r, r * 2, r * 2);
        }
        ctx.restore();
      });
    }
    const C = L.card, CC = xt9t_card(C.w, C.h), k = lin(t, T.card, T.card + 0.5);
    if (k > 0) {
      const dropY = (1 - eback(k, 1.3)) * -720, sw = t - T.card - 0.5, rot = (sw > 0 ? 0.04 * Math.exp(-sw * 2) * Math.sin(sw * 6.5) : 0) + 6e-3 * Math.sin(t * 1.25), top = C.y - C.h / 2 + dropY;
      const cardLit = eo(lin(t, T.cues[0] - 0.05, T.cues[0] + 0.3));
      ctx.save();
      ctx.translate(C.x, top);
      ctx.rotate(rot);
      $part(ctx, "ribbon", 0, (34 - top) / 2, C.w - 60, Math.abs(top) + 34, () => {
        ctx.strokeStyle = "#b8862e";
        ctx.lineWidth = 4;
        ctx.lineCap = "round";
        for (const dd of [-1, 1]) {
          const ex = dd * (C.w / 2 - 34), ey = 34;
          ctx.save();
          ctx.rotate(-rot);
          ctx.beginPath();
          ctx.moveTo(Math.cos(rot) * ex - Math.sin(rot) * ey, Math.sin(rot) * ex + Math.cos(rot) * ey);
          ctx.lineTo(dd * (C.w / 2 - 70), -top - 40);
          $stroke(ctx, "stroke");
          ctx.restore();
        }
      });
      ctx.translate(0, C.h / 2);
      xt9t_plate(ctx, C, CC, cardLit);
      if (cardLit > 0) {
        ctx.save();
        ctx.globalAlpha *= cardLit;
        xt9t_cardText(ctx, t, CC, { nameF: 46, type0: T.type0, type1: T.type1, my: 8, mw: C.w - 190, mh: C.h - 118, max: 46, min: 21, done: k >= 1 && Math.abs(rot) < 0.03 && t > T.amount + 0.3 });
        ctx.restore();
      }
      ctx.restore();
    }
    if (t >= T.title) ringBurst(ctx, L.title[0], L.title[1], t - T.title, { r1: 900, col: "rgba(255,236,190,0.9)" });
    heroTitle(ctx, t, L.title[0], L.title[1] + Math.sin(t * 2) * 3, lin(t, T.title, T.title + 0.18), { maxW: 900, rot: -0.03, pk: pk + 0.04 * Math.sin(t * 3), depth: 14, s: 0.74 });
    const ak = lin(t, T.amount - 0.04, T.amount + 0.22);
    if (ak > 0) {
      ringBurst(ctx, L.amt[0], L.amt[1], t - T.amount, { r0: 50, r1: 520, sq: 0.3, w: 22, dur: 0.55, rot: 0, col: "rgba(255,220,130,0.95)" });
      $part(ctx, "effect", L.amt[0], L.amt[1], 840, 280, () => {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = 0.4 * ak;
        ctx.translate(L.amt[0], L.amt[1] + 4);
        ctx.scale(1, 0.34);
        $stroke(ctx, "drawImage", tintDot("#ffb04a"), -420, -420, 840, 840);
        ctx.restore();
      });
      xt9t_amount(ctx, L.amt[0], L.amt[1], "104px 'Dela Gothic One', 'Noto Sans TC'", 720, ak, t > T.amount + 0.3, -0.03);
      xt9t_sparks(ctx, L.amt[0], L.amt[1], t - T.amount, 22, 2231, 180, 360, 14, 1.1, 0.5);
    }
    ctx.restore();
    ctx.restore();
    if (d >= 0 && d < 0.22) $part(ctx, "effect", CX, CY, W, H, () => flash(ctx, (1 - d / 0.22) * 0.38, "#fffaf0"));
    if (t >= T.charge && t < B) $part(ctx, "effect", CX, CY, W, H, () => flash(ctx, ei(lin(t, T.charge, B)) * 0.12, "#ffe6b0"));
  }
  function xt9t_amount(ctx, x, y, font, mw, k, done, rot = 0) {
    if (k <= 0 || !P.amountText) return;
    const A = xt9t_amtImg(font, mw), s = k < 1 ? eback(k, 2.6) : 1;
    $part(ctx, "amount", x, y, Math.max(1, A.w * s), A.px * s, () => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.scale(s, s);
      $stroke(ctx, "drawImage", A.c, -A.c.width / 2, -A.c.height / 2);
      ctx.restore();
      if (done) dbgBoxC(ctx, "text", "amount", x, y, A.w, A.px, rot);
    });
  }
  function xt9t_amtImg(font, mw) {
    const key = [curLang(), P.amountText, font, mw].join("|");
    if (xt9t_amts.has(key)) return xt9t_amts.get(key);
    const px = parseFloat(font.match(/(\d+)px/)[1]), c = mk(mw + px * 1.2, px * 2), x = c.getContext("2d");
    x.translate(c.width / 2, c.height / 2);
    x.save();
    x.shadowColor = "rgba(255,170,60,0.9)";
    x.shadowBlur = px * 0.25;
    fitText(x, P.amountText, 0, 0, mw, font, "#4a1006", "#4a1006", px * 0.22, "center");
    x.restore();
    fitText(x, P.amountText, 0, 0, mw, font, "#fff", "#fff", px * 0.1, "center");
    const gg = x.createLinearGradient(0, -px * 0.44, 0, px * 0.44);
    gg.addColorStop(0, "#fffdf0");
    gg.addColorStop(0.42, "#ffe07a");
    gg.addColorStop(0.58, "#ffb22e");
    gg.addColorStop(1, "#ff8a1e");
    fitText(x, P.amountText, 0, 0, mw, font, gg, null, 0, "center");
    x.font = font;
    const out = { c, w: Math.min(mw, x.measureText(P.amountText).width), px };
    if (xt9t_amts.size > 12) xt9t_amts.clear();
    xt9t_amts.set(key, out);
    return out;
  }
  function xt9t_cardText(ctx, t, C, o) {
    const { w, h } = C, done = o.done, n = msgLen();
    $part(ctx, "byline", 0, -h / 2 + 4, C.rw - 60, o.nameF * 1.2, () => nwFitDraw(ctx, P.name, P.name, 0, -h / 2 + 4, C.rw - 60, nwFont(o.nameF), "#fff8ea", "center", done ? "name" : null));
    const fam = nwFont(10).split("px ")[1], rev = n ? n * lin(t, o.type0, o.type1) : void 0;
    $part(ctx, "message", 0, o.my, o.mw, o.mh, () => {
      if (P.msg) drawMsg(ctx, P.msg, 0, o.my, o.mw, o.mh, { max: o.max, min: o.min, fill: "#4b2230", fam, reveal: rev, box: done && rev >= n });
      else {
        ctx.save();
        ctx.globalAlpha *= lin(t, o.type0, o.type0 + 0.3);
        nwFitDraw(ctx, LX("thanks"), LX("thanks"), 0, o.my, o.mw - 40, nwFont(o.max + 8), "#4b2230", "center", done ? "msg" : null);
        ctx.restore();
      }
    });
  }
  function xt9t_plate(ctx, C, bg, lit, piece = "plate") {
    $part(ctx, piece, 0, 0, C.w, C.h, () => {
      const x = -C.w / 2 - bg.pad, y = -C.h / 2 - bg.pad;
      if (lit < 1) $stroke(ctx, "drawImage", bg.dark, x, y);
      if (lit > 0) {
        ctx.save();
        ctx.globalAlpha *= lit;
        $stroke(ctx, "drawImage", bg.c, x, y);
        ctx.restore();
      }
    });
  }
  function xt9t_card(w, h) {
    const key = w + "x" + h;
    if (xt9t_cards.has(key)) return xt9t_cards.get(key);
    const pad = 60, c = mk(w + pad * 2, h + pad * 2), x = c.getContext("2d");
    x.translate(pad + w / 2, pad + h / 2);
    x.save();
    x.shadowColor = "rgba(16,4,18,0.55)";
    x.shadowBlur = 26;
    x.shadowOffsetY = 14;
    x.beginPath();
    x.roundRect(-w / 2, -h / 2, w, h, 22);
    x.fillStyle = "#efd9b4";
    $stroke(x, "fill");
    x.restore();
    const pg = x.createLinearGradient(0, -h / 2, 0, h / 2);
    pg.addColorStop(0, "#fffaf0");
    pg.addColorStop(0.6, "#fbefd8");
    pg.addColorStop(1, "#f1dcb8");
    x.beginPath();
    x.roundRect(-w / 2, -h / 2, w, h, 22);
    x.fillStyle = pg;
    $stroke(x, "fill");
    x.save();
    x.clip();
    for (let i = 0; i < w * h / 300; i++) {
      x.fillStyle = i % 2 ? "rgba(150,110,60,0.06)" : "rgba(255,255,255,0.25)";
      $stroke(x, "fillRect", -w / 2 + R(i, 1961) * w, -h / 2 + R(i, 1962) * h, 1.5, 1.5);
    }
    x.restore();
    x.strokeStyle = "#d6a75a";
    x.lineWidth = 4;
    x.beginPath();
    x.roundRect(-w / 2 + 12, -h / 2 + 12, w - 24, h - 24, 16);
    $stroke(x, "stroke");
    x.strokeStyle = "rgba(214,167,90,0.55)";
    x.lineWidth = 1.5;
    x.setLineDash([6, 6]);
    x.beginPath();
    x.roundRect(-w / 2 + 21, -h / 2 + 21, w - 42, h - 42, 11);
    $stroke(x, "stroke");
    x.setLineDash([]);
    xt9t_holly(x, -w / 2 + 40, h / 2 - 36, 0.8, false);
    xt9t_holly(x, w / 2 - 40, h / 2 - 36, 0.8, true);
    for (const d of [-1, 1]) {
      x.fillStyle = "#c79744";
      x.beginPath();
      x.arc(d * (w / 2 - 34), -h / 2 + 34, 11, 0, 7);
      $stroke(x, "fill");
      x.fillStyle = "#5a3a24";
      x.beginPath();
      x.arc(d * (w / 2 - 34), -h / 2 + 34, 5, 0, 7);
      $stroke(x, "fill");
    }
    const ry = -h / 2 + 4, rw = Math.min(w - 170, 720);
    for (const d of [-1, 1]) {
      x.fillStyle = "#7e1a2e";
      x.beginPath();
      x.moveTo(d * (rw / 2 - 26), ry - 26);
      x.lineTo(d * (rw / 2 + 50), ry - 22);
      x.lineTo(d * (rw / 2 + 31), ry + 4);
      x.lineTo(d * (rw / 2 + 50), ry + 31);
      x.lineTo(d * (rw / 2 - 26), ry + 28);
      $stroke(x, "fill");
    }
    const rg = x.createLinearGradient(0, ry - 33, 0, ry + 33);
    rg.addColorStop(0, "#f2566a");
    rg.addColorStop(0.5, "#cc2a44");
    rg.addColorStop(1, "#9a1830");
    x.save();
    x.shadowColor = "rgba(60,0,20,0.45)";
    x.shadowBlur = 9;
    x.shadowOffsetY = 4;
    x.beginPath();
    x.roundRect(-rw / 2, ry - 33, rw, 66, 11);
    x.fillStyle = rg;
    $stroke(x, "fill");
    x.restore();
    x.strokeStyle = "#ffd98e";
    x.lineWidth = 2.2;
    x.beginPath();
    x.moveTo(-rw / 2 + 9, ry - 25);
    x.lineTo(rw / 2 - 9, ry - 25);
    x.moveTo(-rw / 2 + 9, ry + 25);
    x.lineTo(rw / 2 - 9, ry + 25);
    $stroke(x, "stroke");
    x.fillStyle = "rgba(255,255,255,0.18)";
    $stroke(x, "fillRect", -rw / 2 + 6, ry - 29, rw - 12, 14);
    const out = { c, dark: xt9t_darken(c, "rgba(14,20,52,0.78)"), pad, w, h, rw };
    xt9t_cards.set(key, out);
    return out;
  }
  function xt9t_darken(src, col) {
    const c = mk(src.width, src.height), x = c.getContext("2d");
    $stroke(x, "drawImage", src, 0, 0);
    x.globalCompositeOperation = "source-atop";
    x.fillStyle = col;
    $stroke(x, "fillRect", 0, 0, c.width, c.height);
    return c;
  }
  function xt9t_holly(x, hx, hy, s, flip) {
    for (const [a, l] of [[-0.5, 1], [0.55, 0.9]]) {
      x.save();
      x.translate(hx, hy);
      x.scale(flip ? -s : s, s);
      x.rotate(a);
      x.scale(l, l);
      const lg = x.createLinearGradient(0, -14, 0, 14);
      lg.addColorStop(0, "#5fae6e");
      lg.addColorStop(1, "#22603e");
      x.fillStyle = lg;
      x.beginPath();
      x.moveTo(0, 0);
      x.bezierCurveTo(14, -16, 34, -14, 52, -4);
      x.lineTo(46, 2);
      x.bezierCurveTo(34, 12, 14, 12, 0, 0);
      $stroke(x, "fill");
      x.strokeStyle = "rgba(220,255,210,0.55)";
      x.lineWidth = 1.6;
      x.beginPath();
      x.moveTo(4, 0);
      x.quadraticCurveTo(26, -3, 46, -2);
      $stroke(x, "stroke");
      x.restore();
    }
    for (const [bx, by] of [[-4, -8], [8, -4], [0, 6]]) {
      const bg = x.createRadialGradient(hx + bx * s - 2, hy + by * s - 3, 1, hx + bx * s, hy + by * s, 8 * s);
      bg.addColorStop(0, "#ff9aa0");
      bg.addColorStop(0.5, "#d8283e");
      bg.addColorStop(1, "#7a0e22");
      x.fillStyle = bg;
      x.beginPath();
      x.arc(hx + bx * s, hy + by * s, 7 * s, 0, 7);
      $stroke(x, "fill");
    }
  }
  function xt9t_sparks(ctx, x, y, d, n, seed, v0, v1, size, dur = 0.9, sq = 0.7) {
    if (d < 0 || d > dur) return;
    const q = d / dur;
    $part(ctx, "confetti", x, y, v1 * 2, v1 * 2 * sq, () => {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let k = 0; k < n; k++) {
        const ang = R(k, seed) * Math.PI * 2, v = v0 + R(k, seed + 1) * (v1 - v0);
        star4(ctx, x + Math.cos(ang) * v * eo(q), y + Math.sin(ang) * v * eo(q) * sq + 40 * q * q, size * (0.5 + R(k, seed + 2)) * (1 - q), k % 3 ? "#fff4c8" : "#ffd36e", 1 - q);
      }
      ctx.restore();
    });
  }
  function xt9t_orb(ctx, t) {
    if (t < 0.55 || t >= XT9T_T.d3.boom) return;
    const p = xt9t_orbPos(t);
    if (!p) return;
    $part(ctx, "item", p[0], p[1], 120, 120, () => {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let k = 20; k >= 0; k--) {
        const p2 = xt9t_orbPos(t - k * 0.012);
        if (!p2) continue;
        const s = 1 - k / 21, r = 5 + 20 * s;
        ctx.globalAlpha = 0.42 * s;
        $stroke(ctx, "drawImage", tintDot(k % 2 ? "#ffd36e" : "#fff4d0"), p2[0] - r, p2[1] - r, r * 2, r * 2);
      }
      const fl = 1 + 0.15 * Math.sin(t * 40);
      ctx.globalAlpha = 0.85;
      $stroke(ctx, "drawImage", tintDot("#ffe2a0"), p[0] - 60 * fl, p[1] - 60 * fl, 120 * fl, 120 * fl);
      ctx.globalAlpha = 1;
      $stroke(ctx, "drawImage", glowDot(), p[0] - 16, p[1] - 16, 32, 32);
      star4(ctx, p[0], p[1], 22 * fl, "#ffffff", 0.9);
      ctx.restore();
    });
  }
  function xt9t_gather(ctx, t) {
    const T = XT9T_T.d3;
    if (t < T.charge - 0.05 || t >= T.boom) return;
    $part(ctx, "confetti", 0, -38, 1300, 980, () => {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < 44; i++) {
        const k = lin(t, T.charge + R(i, 2191) * 0.15, T.boom - 0.02);
        if (k <= 0 || k >= 1) continue;
        const a0 = R(i, 2192) * Math.PI * 2 + k * 2.2, r = (300 + R(i, 2193) * 520) * (1 - ei(k)), x = Math.cos(a0) * r, y = -38 + Math.sin(a0) * r * 0.8;
        ctx.globalAlpha = Math.sin(k * Math.PI);
        $stroke(ctx, "drawImage", tintDot(i % 3 ? "#ffe0a0" : "#ffffff"), x - 13, y - 13, 26, 26);
      }
      ctx.restore();
    });
  }
  function xt9t_star(ctx, t) {
    const C = xt9t_tree(), T = XT9T_T.d3, B = T.boom, sx = 0, sy = -38;
    if (!C || !C.star) return;
    const ch = eo(lin(t, T.charge, B)), lit = t >= B, pk = lit ? Math.exp(-(t - B) * 4) : 0, sh = 160 * (1 + 0.14 * pk + 0.03 * ch + (lit ? 0.02 * Math.sin(t * 3) : 0));
    $part(ctx, "star", sx, sy + 6, sh, sh, () => {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const ga = lit ? 0.7 + 0.15 * Math.sin(t * 2.4) + 0.5 * pk : 0.12 + 0.55 * ch;
      ctx.globalAlpha = clamp(ga * 0.65);
      $stroke(ctx, "drawImage", tintDot("#ffcf78"), sx - 300, sy - 300, 600, 600);
      ctx.globalAlpha = clamp(ga);
      $stroke(ctx, "drawImage", tintDot("#fff2c8"), sx - 140, sy - 140, 280, 280);
      ctx.restore();
      const w = C.star.width * sh / C.star.height;
      $stroke(ctx, "drawImage", lit ? C.star : C.starDark, sx - w / 2, sy - sh / 2 + 6, w, sh);
      if (!lit && ch > 0) {
        ctx.save();
        ctx.globalAlpha *= ch;
        $stroke(ctx, "drawImage", C.star, sx - w / 2, sy - sh / 2 + 6, w, sh);
        ctx.restore();
      }
      if (lit || ch > 0) {
        const c = lit ? 0.5 + 0.25 * Math.sin(t * 5) + pk : ch;
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        star4(ctx, sx, sy + 8, 80 * c + 26, "#ffffff", clamp(c));
        ctx.translate(sx, sy + 8);
        ctx.rotate(Math.PI / 4);
        star4(ctx, 0, 0, 44 * c + 12, "#fff4c8", clamp(c * 0.8));
        ctx.restore();
      }
    });
  }
  function xt9t_tree() {
    if (!xt9t_img.tree) return null;
    if (xt9t_treeC && xt9t_treeC.n === xt9t_imgN) return xt9t_treeC;
    const pad = 40, w = 680, h = 980, deco = mk(w, h), d = deco.getContext("2d");
    d.translate(pad, pad);
    $stroke(d, "drawImage", xt9t_img.tree, 0, 0);
    d.lineCap = "round";
    for (const rg of xt9t_rings()) {
      d.beginPath();
      rg.curve.forEach(([lx, ly], j) => {
        if (j) d.lineTo(lx + 300, ly);
        else d.moveTo(lx + 300, ly);
      });
      d.strokeStyle = "rgba(40,40,30,0.55)";
      d.lineWidth = 3.2;
      $stroke(d, "stroke");
      d.strokeStyle = "rgba(120,110,70,0.6)";
      d.lineWidth = 1.4;
      $stroke(d, "stroke");
    }
    for (const [k, ix, iy, oh, rot] of XT9T_ORN) {
      const im = xt9t_img[k];
      if (im) {
        d.save();
        d.shadowColor = "rgba(20,30,20,0.35)";
        d.shadowBlur = 8;
        d.shadowOffsetY = 5;
        drawImg(d, im, ix, iy, oh, rot);
        d.restore();
      }
    }
    for (const rg of xt9t_rings()) for (const [lx, ly] of rg.pts) xt9t_glass(d, lx + 300, ly);
    const dark = mk(w, h), x = dark.getContext("2d");
    $stroke(x, "drawImage", deco, 0, 0);
    x.globalCompositeOperation = "source-atop";
    x.fillStyle = "rgba(9,14,42,0.88)";
    $stroke(x, "fillRect", 0, 0, w, h);
    const rim = silhouette(deco, "#9fb6ff"), rx = rim.getContext("2d");
    rx.globalCompositeOperation = "destination-out";
    $stroke(rx, "drawImage", deco, -5, 4);
    x.globalCompositeOperation = "source-over";
    x.globalAlpha = 0.5;
    $stroke(x, "drawImage", rim, 0, 0);
    x.globalAlpha = 1;
    const lit = mk(w, h), y = lit.getContext("2d");
    $stroke(y, "drawImage", deco, 0, 0);
    y.globalCompositeOperation = "multiply";
    y.fillStyle = "#7a9f6c";
    $stroke(y, "fillRect", 0, 0, w, h);
    y.globalCompositeOperation = "destination-in";
    $stroke(y, "drawImage", deco, 0, 0);
    y.globalCompositeOperation = "source-atop";
    const sh = y.createLinearGradient(pad, 0, pad + 600, 0);
    sh.addColorStop(0, "rgba(40,20,50,0.38)");
    sh.addColorStop(0.35, "rgba(40,20,50,0)");
    sh.addColorStop(0.7, "rgba(40,20,50,0)");
    sh.addColorStop(1, "rgba(40,20,50,0.42)");
    y.fillStyle = sh;
    $stroke(y, "fillRect", 0, 0, w, h);
    const wm = y.createRadialGradient(pad + 300, pad + 640, 40, pad + 300, pad + 520, 640);
    wm.addColorStop(0, "rgba(255,196,110,0.22)");
    wm.addColorStop(1, "rgba(255,160,110,0.04)");
    y.fillStyle = wm;
    $stroke(y, "fillRect", 0, 0, w, h);
    const rim2 = silhouette(deco, "#ffe3a8"), r2 = rim2.getContext("2d");
    r2.globalCompositeOperation = "destination-out";
    $stroke(r2, "drawImage", deco, 4, 3);
    y.globalCompositeOperation = "source-over";
    y.globalAlpha = 0.85;
    $stroke(y, "drawImage", rim2, 0, 0);
    y.globalAlpha = 1;
    const star = xt9t_img.topstar, sc = star ? mk(star.width, star.height - 30) : null;
    let starDark = null;
    if (star) {
      $stroke(sc.getContext("2d"), "drawImage", star, 0, -30);
      starDark = xt9t_darken(sc, "rgba(10,14,40,0.8)");
    }
    return xt9t_treeC = { n: xt9t_imgN, dark, lit, scratch: mk(w, h), ox: -300 - pad, oy: -pad, w, h, star: sc, starDark };
  }
  function xt9t_glass(x, px, py, s = 1) {
    x.fillStyle = "rgba(70,70,60,0.85)";
    $stroke(x, "fillRect", px - 2.5 * s, py - 9 * s, 5 * s, 5 * s);
    x.fillStyle = "rgba(210,220,200,0.8)";
    x.beginPath();
    x.ellipse(px, py, 4.6 * s, 6.2 * s, 0, 0, 7);
    $stroke(x, "fill");
  }
  function xt9t_treeDraw(ctx, t) {
    const T = XT9T_T.d3, B = T.boom, C = xt9t_tree();
    if (!C) return;
    const lv = xt9t_level(t), litAll = t >= B;
    $part(ctx, "tree", 0, 450, 600, 900, () => {
      if (!litAll || lv > -20) $stroke(ctx, "drawImage", C.dark, C.ox, C.oy);
      if (lv < C.h) {
        if (lv <= -20 || litAll) $stroke(ctx, "drawImage", C.lit, C.ox, C.oy);
        else {
          const x = C.scratch.getContext("2d"), ly = lv - C.oy;
          x.globalCompositeOperation = "source-over";
          x.clearRect(0, 0, C.w, C.h);
          $stroke(x, "drawImage", C.lit, 0, 0);
          const gr = x.createLinearGradient(0, ly - 110, 0, ly + 20);
          gr.addColorStop(0, "rgba(0,0,0,0)");
          gr.addColorStop(1, "rgba(0,0,0,1)");
          x.globalCompositeOperation = "destination-in";
          x.fillStyle = gr;
          $stroke(x, "fillRect", 0, 0, C.w, C.h);
          $stroke(ctx, "drawImage", C.scratch, C.ox, C.oy);
        }
      }
      if (t >= B) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = 0.45 * Math.exp(-(t - B) * 2.5);
        $stroke(ctx, "drawImage", C.lit, C.ox, C.oy);
        ctx.restore();
      }
      if (t >= T.cues[0] - 0.05) $part(ctx, "lights", 0, 450, 600, 900, () => {
        const drain = t >= T.charge && t < B ? 1 - 0.5 * eo(lin(t, T.charge, B - 0.05)) : 1, post = t >= B ? Math.exp(-(t - B) * 3) : 0;
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        xt9t_rings().forEach((rg, i) => {
          const f = eo(lin(t, T.cues[i], T.cues[i] + 0.4));
          if (f > 0) {
            ctx.globalAlpha = 0.3 * f * drain;
            $stroke(ctx, "drawImage", tintDot("#ffc070"), -rg.hw * 1.35, rg.cy - rg.hw * 0.42 - 10, rg.hw * 2.7, rg.hw * 0.84 + 20);
          }
          const n = rg.pts.length;
          rg.pts.forEach(([x, y], j) => {
            const d2 = t - xt9t_onAt(i, j, n);
            if (d2 < 0) return;
            const ord = rg.dir > 0 ? j : n - 1 - j, pop = Math.exp(-d2 * 5);
            const chase = t >= B ? 0.55 + 0.45 * Math.pow(0.5 + 0.5 * Math.sin(t * 5.2 - ord * 0.75 + i * 1.3), 2) : 0.8 + 0.2 * Math.sin(t * 3.1 + j * 1.7 + i * 2.3);
            xt9t_bulb(ctx, x, y, XT9T_COLS[(j + i * 2) % 5], clamp(d2 / 0.05) * Math.min(1.6, chase * drain + pop * 0.9 + post * 0.6), 30 + pop * 34 + post * 14);
          });
          const d = t - T.cues[i];
          if (d > -0.05 && d < 1) {
            ctx.save();
            ctx.globalAlpha = 0.5 * Math.exp(-Math.max(0, d) * 3.2) * clamp((d + 0.05) / 0.08);
            ctx.translate(0, rg.cy);
            ctx.scale(1, 0.32);
            $stroke(ctx, "drawImage", tintDot("#ffd28a"), -rg.hw * 2.3, -rg.hw * 2.3, rg.hw * 4.6, rg.hw * 4.6);
            ctx.restore();
          }
        });
        ctx.restore();
      });
      xt9t_rings().forEach((rg, i) => {
        const d = t - T.cues[i];
        ringBurst(ctx, 0, rg.cy, d, { r0: rg.hw * 0.6, r1: rg.hw * 1.8 + 200, sq: 0.24, dur: 0.75, w: 14, rot: 0, col: "rgba(255,206,120,0.75)" });
        if (d > 0 && d < 0.8) $part(ctx, "confetti", 0, rg.cy, rg.hw * 2, 240, () => {
          for (let k = 0; k < 10; k++) {
            const p = rg.pts[k * 3 % rg.pts.length], q = d / 0.8, ang = R(k + i * 31, 2171) * Math.PI * 2, v = 50 + R(k + i * 31, 2172) * 110;
            star4(ctx, p[0] + Math.cos(ang) * v * eo(q), p[1] + Math.sin(ang) * v * eo(q) * 0.7 - 26 * q, (6 + R(k, 2173) * 9) * (1 - q), k % 3 ? "#fff4c8" : "#ffd36e", 1 - q);
          }
        });
      });
    });
  }
  function xt9t_bulb(ctx, x, y, col, a, r) {
    if (a <= 0) return;
    ctx.globalAlpha = clamp(a * 0.55);
    $stroke(ctx, "drawImage", tintDot(col), x - r, y - r, r * 2, r * 2);
    ctx.globalAlpha = clamp(a);
    $stroke(ctx, "drawImage", tintDot(col), x - 9, y - 9, 18, 18);
    $stroke(ctx, "drawImage", glowDot(), x - 6, y - 6, 12, 12);
  }
  function xt9t_rays() {
    if (xt9t_raysC) return xt9t_raysC;
    const c = mk(512, 512), x = c.getContext("2d"), fade = x.createRadialGradient(256, 256, 0, 256, 256, 256);
    fade.addColorStop(0, "rgba(255,246,214,1)");
    fade.addColorStop(0.35, "rgba(255,220,150,0.5)");
    fade.addColorStop(1, "rgba(255,200,120,0)");
    x.fillStyle = fade;
    x.beginPath();
    for (let i = 0; i < 30; i++) {
      const a = i / 30 * Math.PI * 2 + R(i, 2151) * 0.12, sp = 0.012 + R(i, 2152) * (i % 2 ? 0.02 : 0.04);
      x.moveTo(256, 256);
      x.lineTo(256 + 256 * Math.cos(a - sp), 256 + 256 * Math.sin(a - sp));
      x.lineTo(256 + 256 * Math.cos(a + sp), 256 + 256 * Math.sin(a + sp));
      x.closePath();
    }
    $stroke(x, "fill");
    return xt9t_raysC = c;
  }
  function xt9t_snow(ctx, t, n, seed, x0, y0, w, h, size, sp, a, col) {
    $part(ctx, "snow", x0 + w / 2, y0 + h / 2, w, h, () => {
      ctx.save();
      ctx.fillStyle = col;
      ctx.globalAlpha = a;
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const x = x0 + ((R(i, seed) * w + Math.sin(t * 0.9 + i) * 20 + t * 14) % w + w) % w, y = y0 + (R(i, seed + 1) * h + t * sp * (0.7 + R(i, seed + 2) * 0.6)) % h, r = size * (0.6 + R(i, seed + 3) * 0.8);
        ctx.moveTo(x + r, y);
        ctx.arc(x, y, r, 0, 7);
      }
      $stroke(ctx, "fill");
      ctx.restore();
    });
  }
  function v2Xs8tD3(ctx, t) {
    $sequence(ctx, t, { T: 1e9, exit: 0.55, exitKind: "iris", pre: xs8t_d3scene });
  }
  function xs8t_d3scene(ctx, t) {
    const T = XS8T_3, M = XS8T_M3, B = T.boom, n = msgLen() || 6, A = eo(lin(t, 0, 0.4));
    const pk = decay(t, [[B, 1], [T.title, 0.6]], 8), cardHit = t >= T.card ? Math.exp(-(t - T.card) * 9) : 0;
    ctx.save();
    ctx.globalAlpha = A;
    $part(ctx, "backdrop", CX, CY, W, H, () => $stroke(ctx, "drawImage", xs8t_sky(), 0, 0));
    ctx.save();
    shakeAt(ctx, t, cardHit * 10 + pk * 20);
    $part(ctx, "star", CX, 300, W, 600, () => xs8t_twinkleIn(ctx, t, 22, 0, 0, W, 600, A, 31));
    xs8t_d3orbit(ctx, t, true);
    const pulse = decay(t, [[T.moon, 0.8], [B, 1]], 3) + 0.08 * Math.sin(t * 1.7);
    $part(ctx, "item", M.x, M.y, M.r * 2, M.r * 2, () => {
      xs8t_moonAt(ctx, M, lin(t, 0.05, 0.5), pulse);
      if (t >= T.moon - 0.05 && t < T.moon + 0.8) {
        const q = lin(t, T.moon - 0.05, T.moon + 0.8);
        star4(ctx, M.x - 30, M.y - 10, 50 + 140 * eo(q), "#fffaf0", Math.sin(q * Math.PI) * 0.9);
      }
    });
    xs8t_d3orbit(ctx, t, false);
    $part(ctx, "backdrop", CX, 800, W, 560, () => $stroke(ctx, "drawImage", xs8t_land(), 0, 520));
    $part(ctx, "lights", CX, 810, W, 320, () => {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (const [i, h] of XS8T_HOUSES.entries()) {
        ctx.globalAlpha = (0.25 + 0.15 * Math.sin(t * (2 + i) + i * 2)) * A;
        $stroke(ctx, "drawImage", tintDot("#ffb860"), h.x - 34 * h.s, h.y - 46 * h.s, 68 * h.s, 52 * h.s);
      }
      ctx.restore();
    });
    $part(ctx, "accent", CX, 930, W, 300, () => {
      for (let i = 0; i < 30; i++) {
        const ph = (t * (0.45 + R(i, 981) * 0.6) + R(i, 982)) % 1, s = Math.sin(ph * Math.PI) - 0.3;
        if (s <= 0) continue;
        star4(ctx, M.x + (R(i, 983) - 0.5) * (i % 3 ? 640 : 2100), 930 + R(i, 984) * 140, 3 + s * 13, "#ffffff", s * 1.3 * A);
      }
    });
    xs8t_d3gifts(ctx, t);
    const t0 = xs8t_treeImg(0);
    if (t0) for (const [x, y, h] of [[30, 1150, 700], [1900, 1160, 740]]) $part(ctx, "tree", x, y - h / 2, h * 2 / 3, h, () => $stroke(ctx, "drawImage", t0, x - h / 3, y - h, h * 2 / 3, h));
    const S = xs8t_aim(xs8t_d3raw, t);
    xs8t_dust(ctx, t, (te) => xs8t_aim(xs8t_d3raw, te), T.sweep0, T.sweep1, { n: 90, dt: 0.014, life: 1.2 });
    if (S) xs8t_teamAt(ctx, S, 1);
    ctx.restore();
    $part(ctx, "snow", CX, CY, W, H, () => xs8t_d3snow(ctx, t, A));
    xs8t_d3boom(ctx, t);
    const ck = lin(t, T.card, T.card + 0.46);
    if (ck > 0) {
      ctx.save();
      const s = 1 + pk * 0.012;
      ctx.translate(XS8T_C3.x, XS8T_C3.y);
      ctx.scale(s, s);
      ctx.translate(-XS8T_C3.x, -XS8T_C3.y);
      xs8t_d3card(ctx, t, ck, n * lin(t, T.type0, T.type1), ck >= 1 && t >= T.type1);
      ctx.restore();
    }
    const Sb = xs8t_aim(xs8t_d3back, t);
    xs8t_dust(ctx, t, (te) => xs8t_aim(xs8t_d3back, te), T.back, T.back + 1.3, { n: 70, dt: 0.014, life: 1 });
    if (Sb) xs8t_teamAt(ctx, Sb, clamp((t - T.back) * 5));
    xs8t_d3gather(ctx, t);
    if (t >= T.title - 0.05) $part(ctx, "effect", XS8T_TT3.x, XS8T_TT3.y, 1100, 300, () => xs8t_glow(ctx, "#ff8aa0", XS8T_TT3.x, XS8T_TT3.y, 1100, 300, (0.28 + 0.08 * Math.sin(t * 3)) / 0.9));
    xs8t_amount(ctx, t, XS8T_AM3.x, XS8T_AM3.y, B, { s: 0.84, maxW: 960, gw: 980, gh: 280, ring: 850, shards: 30, depth: 9, big: 2.5, beat: pk * 0.04 });
    heroTitle(ctx, t, XS8T_TT3.x, XS8T_TT3.y, lin(t, T.title, T.title + 0.2), { maxW: 1020, s: 0.86, rot: -0.035, depth: 14, pk: pk + 0.1 + 0.1 * Math.sin(t * 3.1), ext: ["#5a1020", "#7c1a30"] });
    if (t >= T.title) ringBurst(ctx, XS8T_TT3.x, XS8T_TT3.y, t - T.title - 0.08, { r0: 90, r1: 950, sq: 0.4, w: 30, dur: 0.5, col: "#ffd6de" });
    ctx.restore();
    if (t >= B && t < B + 0.45) $part(ctx, "effect", CX, CY, W, H, () => {
      flash(ctx, (1 - lin(t, B, B + 0.13)) * 0.75, "#fffaf0");
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      flash(ctx, (1 - lin(t, B, B + 0.45)) * 0.2, "#ffd9a0");
      ctx.restore();
    });
    if (t >= T.card && t < T.card + 0.12) $part(ctx, "effect", CX, CY, W, H, () => flash(ctx, (1 - lin(t, T.card, T.card + 0.12)) * 0.15, "#fff3c8"));
  }
  function xs8t_amount(ctx, t, x, y, t0, o) {
    const k = lin(t, t0, t0 + 0.16);
    if (k <= 0) return;
    $part(ctx, "effect", x, y, o.gw, o.gh, () => xs8t_glow(ctx, "#ffc85a", x, y, o.gw, o.gh, 0.32 + 0.08 * Math.sin(t * 2.6) + 0.5 * Math.exp(-(t - t0) * 3)));
    wordV2(ctx, P.amountText, x, y, k, { piece: "amount", s: o.s, maxW: o.maxW, rot: o.rot ?? -0.03, fill: xs8t_gold(ctx), stroke: "#3c0d1e", depth: o.depth ?? 8, big: o.big ?? 2.2, beat: o.beat ?? 0 });
    ringBurst(ctx, x, y, t - t0, { r0: 40 * o.s / 0.9, r1: o.ring, sq: 0.36, w: 26, dur: 0.5, col: "#ffe9a8" });
    shardsV2(ctx, x, y, t - t0 - 0.02, o.shards ?? 22);
  }
  function xs8t_glow(ctx, col, x, y, w, h, a) {
    if (a <= 0) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha *= a;
    $stroke(ctx, "drawImage", tintDot(col), x - w / 2, y - h / 2, w, h);
    ctx.restore();
  }
  function xs8t_d3gather(ctx, t) {
    const q = lin(t, 3.62, XS8T_3.boom);
    if (q <= 0 || q >= 1) return;
    const A = XS8T_AM3;
    $part(ctx, "confetti", A.x, A.y, 980, 440, () => {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < 64; i++) {
        const st = R(i, 1001) * 0.35, k = clamp((q - st) / (1 - st));
        if (k <= 0) continue;
        const e = eio(k), an = R(i, 1002) * 6.283 + e * 3.4, r = (1 - e) * (300 + R(i, 1003) * 380), s = 5 + R(i, 1004) * 10;
        ctx.globalAlpha = Math.sin(k * Math.PI) * 0.85 + 0.1;
        $stroke(ctx, "drawImage", tintDot(i % 3 ? "#ffd877" : "#ffffff"), A.x + Math.cos(an) * r * 1.4 - s, A.y + Math.sin(an) * r * 0.55 - s, s * 2, s * 2);
      }
      ctx.globalAlpha = q * 0.55;
      $stroke(ctx, "drawImage", tintDot("#ffcf66"), A.x - 300 * q, A.y - 110 * q, 600 * q, 220 * q);
      ctx.restore();
    });
  }
  function xs8t_d3card(ctx, t, k, rev, ok) {
    const C = XS8T_C3, bg = xs8t_cardBg("3", C.w, C.h, 1), s = k < 1 ? 0.15 + 0.85 * eback(k, 1.5) : 1, y = mixv(960, C.y, eo(k));
    ctx.save();
    ctx.translate(C.x, y);
    ctx.rotate((1 - eo(k)) * -0.14);
    ctx.scale(s, s);
    ctx.translate(-C.x, -C.y);
    $part(ctx, "plate", C.x, C.y, C.w, C.h, () => $stroke(ctx, "drawImage", bg, C.x - bg.width / 2, C.y - bg.height / 2));
    $part(ctx, "message", C.x, C.y + 30, C.w - 130, C.h - 120, () => {
      xs8t_msg(ctx, C.x, C.y + 30, C.w - 130, C.h - 120, rev, ok, { max: 54, min: 24 });
      xs8t_caret(ctx, t, rev, C.x + C.w / 2 - 84, C.y + C.h / 2 - 52, 32);
    });
    xs8t_ribbon(ctx, C.x, C.y - C.h / 2 + 4, 0.94, 940, ok);
    $part(ctx, "accent", C.x, C.y, C.w, C.h, () => {
      for (let i = 0; i < 4; i++) {
        const ph = (t * 0.7 + i * 0.25) % 1, sp = Math.sin(ph * Math.PI);
        star4(ctx, C.x + [-1, 1, -1, 1][i] * (C.w / 2 - 6), C.y + [-1, -1, 1, 1][i] * (C.h / 2 - 6), 8 + sp * 16, "#fff6d0", sp * ctx.globalAlpha);
      }
    });
    ctx.restore();
  }
  function xs8t_ribbon(ctx, cx, cy, s, maxW, ok) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(s, s);
    ctx.font = xs8t_font(56);
    const nw = ctx.measureText(P.name).width, bw = clamp(nw + 150, Math.min(460, maxW), maxW), bh = 82;
    $part(ctx, "ribbon", 0, 0, bw + 140, bh, () => {
      for (const d of [-1, 1]) {
        const ex = d * bw / 2;
        ctx.fillStyle = "#8e1b36";
        ctx.beginPath();
        ctx.moveTo(ex - d * 30, -26);
        ctx.lineTo(ex + d * 70, -18);
        ctx.lineTo(ex + d * 46, 10);
        ctx.lineTo(ex + d * 70, 40);
        ctx.lineTo(ex - d * 30, 36);
        ctx.closePath();
        $stroke(ctx, "fill");
        ctx.fillStyle = "#5c0e22";
        ctx.beginPath();
        ctx.moveTo(ex - d * 2, bh / 2 - 6);
        ctx.lineTo(ex - d * 26, bh / 2 - 6);
        ctx.lineTo(ex - d * 26, 40);
        ctx.closePath();
        $stroke(ctx, "fill");
      }
      const x0 = -bw / 2, band = () => {
        ctx.beginPath();
        ctx.moveTo(x0, -bh / 2 + 5);
        ctx.quadraticCurveTo(0, -bh / 2 - 7, x0 + bw, -bh / 2 + 5);
        ctx.lineTo(x0 + bw, bh / 2 + 3);
        ctx.quadraticCurveTo(0, bh / 2 - 9, x0, bh / 2 + 3);
        ctx.closePath();
      };
      let gr = ctx.createLinearGradient(0, -bh / 2, 0, bh / 2);
      gr.addColorStop(0, "#f6697f");
      gr.addColorStop(0.45, "#d23656");
      gr.addColorStop(1, "#a11f3f");
      ctx.save();
      ctx.shadowColor = "rgba(40,0,20,0.45)";
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 6;
      band();
      ctx.fillStyle = gr;
      $stroke(ctx, "fill");
      ctx.restore();
      ctx.save();
      band();
      ctx.clip();
      gr = ctx.createLinearGradient(0, -bh / 2, 0, 0);
      gr.addColorStop(0, "rgba(255,255,255,0.32)");
      gr.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = gr;
      $stroke(ctx, "fillRect", x0, -bh / 2 - 10, bw, bh / 2 + 10);
      ctx.restore();
      ctx.strokeStyle = "#ffd98c";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(x0 + 4, -bh / 2 + 12);
      ctx.quadraticCurveTo(0, -bh / 2, x0 + bw - 4, -bh / 2 + 12);
      ctx.moveTo(x0 + 4, bh / 2 - 4);
      ctx.quadraticCurveTo(0, bh / 2 - 16, x0 + bw - 4, bh / 2 - 4);
      $stroke(ctx, "stroke");
    });
    $part(ctx, "byline", 0, 0, bw - 120, 64, () => {
      ctx.shadowColor = "rgba(90,0,24,0.7)";
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 3;
      xs8t_fit(ctx, P.name, 0, 0, bw - 120, xs8t_font(56), "#fff8ea", "center", ok ? "name" : null);
    });
    ctx.restore();
  }
  function xs8t_fit(ctx, full, x, y, maxW, font, fill, align = "center", box = null) {
    ctx.save();
    ctx.font = font;
    const fw = ctx.measureText(full).width, s = Math.min(1, maxW / Math.max(1, fw)), px = parseFloat(font.match(/(\d+)px/)[1]);
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    ctx.fillStyle = fill;
    $stroke(ctx, "fillText", full, 0, px * 0.04);
    if (box) {
      const x0 = align === "left" ? 0 : align === "right" ? -fw : -fw / 2;
      dbgBox(ctx, "text", box, x0, -px * 0.55, x0 + fw, px * 0.55);
    }
    ctx.restore();
    return fw * s;
  }
  function xs8t_caret(ctx, t, rev, x, y, h) {
    if (P.msg && rev > 0 && rev < msgLen() && Math.floor(t * 4) % 2) {
      ctx.fillStyle = "rgba(74,34,50,0.6)";
      $stroke(ctx, "fillRect", x, y - h / 2, h * 0.5, h);
    }
  }
  function xs8t_msg(ctx, cx, cy, w, h, rev, ok, o) {
    const fam = xs8t_font(24).split("px ")[1];
    if (P.msg) {
      drawMsg(ctx, P.msg, cx, cy, w, h, Object.assign({ fill: "#4a2232", fam, reveal: rev, box: ok }, o));
      return;
    }
    ctx.save();
    ctx.globalAlpha *= clamp(rev / 6);
    xs8t_fit(ctx, LX("thanks"), cx, cy, w - 40, xs8t_font(o.max + 8), "#4a2232", "center", ok && rev >= 6 ? "msg" : null);
    ctx.restore();
  }
  function xs8t_cardBg(key, w, h, hs) {
    const pad = 90;
    return xs8t_cv("card" + key, w + pad * 2, h + pad * 2, (x) => {
      x.translate(pad, pad);
      x.save();
      x.shadowColor = "rgba(6,4,30,0.62)";
      x.shadowBlur = 46;
      x.shadowOffsetY = 16;
      let gr = x.createLinearGradient(0, 0, w, h);
      gr.addColorStop(0, "#fff2c8");
      gr.addColorStop(0.3, "#e3ae58");
      gr.addColorStop(0.55, "#fff0c6");
      gr.addColorStop(0.8, "#d69c48");
      gr.addColorStop(1, "#f6d58e");
      const rr = 38 * hs;
      x.fillStyle = gr;
      x.beginPath();
      x.roundRect(0, 0, w, h, rr);
      $stroke(x, "fill");
      x.restore();
      gr = x.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, "#fffcf4");
      gr.addColorStop(1, "#f6e8d0");
      x.fillStyle = gr;
      x.beginPath();
      x.roundRect(10 * hs, 10 * hs, w - 20 * hs, h - 20 * hs, rr - 8);
      $stroke(x, "fill");
      x.save();
      x.beginPath();
      x.roundRect(10 * hs, 10 * hs, w - 20 * hs, h - 20 * hs, rr - 8);
      x.clip();
      x.strokeStyle = "rgba(214,186,150,0.2)";
      x.lineWidth = 2;
      x.lineCap = "round";
      for (let i = 0; i < Math.round(28 * w * h / 472e3); i++) {
        const px = 40 + R(i, 921) * (w - 80), py = 40 + R(i, 922) * (h - 80), r = (9 + R(i, 923) * 15) * hs;
        x.beginPath();
        for (let k = 0; k < 3; k++) {
          const a = k * Math.PI / 3 + R(i, 924);
          x.moveTo(px + Math.cos(a) * r, py + Math.sin(a) * r);
          x.lineTo(px - Math.cos(a) * r, py - Math.sin(a) * r);
        }
        $stroke(x, "stroke");
      }
      gr = x.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, "rgba(255,255,255,0.7)");
      gr.addColorStop(0.16, "rgba(255,255,255,0)");
      gr.addColorStop(0.84, "rgba(150,100,60,0)");
      gr.addColorStop(1, "rgba(150,100,60,0.14)");
      x.fillStyle = gr;
      $stroke(x, "fillRect", 0, 0, w, h);
      x.restore();
      x.strokeStyle = "rgba(196,64,86,0.55)";
      x.lineWidth = 3;
      x.lineCap = "round";
      x.setLineDash([1, 10]);
      x.beginPath();
      x.roundRect(26 * hs, 26 * hs, w - 52 * hs, h - 52 * hs, rr - 16);
      $stroke(x, "stroke");
      x.setLineDash([]);
      xs8t_holly(x, w - 46 * hs, h - 40 * hs, -0.4, 0.95 * hs);
      xs8t_holly(x, 44 * hs, h - 38 * hs, 0.2, 0.75 * hs);
      if (XS8T_IMG.orn) {
        x.save();
        x.translate(w - 30 * hs, 20 * hs);
        x.rotate(0.22);
        x.scale(hs, hs);
        $stroke(x, "drawImage", XS8T_IMG.orn, -62, -70, 124, 141);
        x.restore();
      }
    });
  }
  function xs8t_holly(x, px, py, rot, s) {
    x.save();
    x.translate(px, py);
    x.rotate(rot);
    x.scale(s, s);
    for (const a of [-0.55, 0.5, 1.6]) {
      x.save();
      x.rotate(a);
      const L = 62, Wd = 19, n = 4;
      x.beginPath();
      x.moveTo(0, 0);
      for (let i = 1; i <= n; i++) {
        const u = i / n, um = (i - 0.5) / n;
        x.quadraticCurveTo(L * um, -Wd * 0.55 * Math.sin(Math.PI * um), L * u, -Wd * Math.sin(Math.PI * u) - (i < n ? 4 : 0));
      }
      for (let i = n - 1; i >= 0; i--) {
        const u = i / n, um = (i + 0.5) / n;
        x.quadraticCurveTo(L * um, Wd * 0.55 * Math.sin(Math.PI * um), L * u, Wd * Math.sin(Math.PI * u) + (i > 0 ? 4 : 0));
      }
      const gr = x.createLinearGradient(0, -Wd, 0, Wd);
      gr.addColorStop(0, "#4f9a58");
      gr.addColorStop(1, "#1f5a34");
      x.fillStyle = gr;
      $stroke(x, "fill");
      x.strokeStyle = "rgba(200,240,190,0.55)";
      x.lineWidth = 2;
      x.beginPath();
      x.moveTo(4, 0);
      x.lineTo(L - 6, 0);
      $stroke(x, "stroke");
      x.restore();
    }
    for (const [bx, by] of [[-4, -8], [9, -3], [-1, 8]]) {
      const gr = x.createRadialGradient(bx - 3, by - 3, 1, bx, by, 9);
      gr.addColorStop(0, "#ff8a8a");
      gr.addColorStop(0.6, "#d8283e");
      gr.addColorStop(1, "#8a1024");
      x.fillStyle = gr;
      x.beginPath();
      x.arc(bx, by, 9, 0, 7);
      $stroke(x, "fill");
      x.fillStyle = "rgba(255,255,255,0.85)";
      x.beginPath();
      x.arc(bx - 3, by - 3.5, 2.2, 0, 7);
      $stroke(x, "fill");
    }
    x.restore();
  }
  function xs8t_d3boom(ctx, t) {
    const q = t - XS8T_3.boom;
    if (q < 0 || q > 3) return;
    const { x: cx, y: cy } = XS8T_AM3;
    if (XS8T_IMG.cele && q < 1.1) $part(ctx, "confetti", CX, CY, W, H, () => {
      const k = eo(lin(q, 0, 1.05)), s = 0.7 + 1.6 * k, im = XS8T_IMG.cele;
      ctx.save();
      ctx.globalAlpha *= 0.8 * (1 - lin(q, 0.2, 1.05));
      ctx.translate(cx, cy + 20);
      ctx.rotate(k * 0.2);
      $stroke(ctx, "drawImage", im, -im.width * s / 2, -im.height * s / 2, im.width * s, im.height * s);
      ctx.restore();
    });
    ringBurst(ctx, cx, cy, q, { r0: 70, r1: 1200, sq: 0.55, w: 40, dur: 0.55, col: "#fff1c8" });
    ringBurst(ctx, cx, cy, q - 0.1, { r0: 50, r1: 900, sq: 0.58, w: 18, dur: 0.65, col: "#cfe2ff" });
    $part(ctx, "confetti", CX, CY, W, H, () => {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < 90; i++) {
        const life = 1.3 + R(i, 963) * 1.5;
        if (q > life) continue;
        const a = R(i, 961) * 6.283, v = 450 + R(i, 962) * 1200, k = (1 - Math.exp(-q * 3.2)) / 3.2, x = cx + Math.cos(a) * v * k * 1.3 + Math.sin(q * 2 + i) * 14 * q, y = cy + Math.sin(a) * v * k * 0.8 + q * q * 70;
        const al = Math.pow(1 - q / life, 1.3), s = (6 + R(i, 964) * 14) * (1 - q / life * 0.5);
        ctx.globalAlpha = al;
        $stroke(ctx, "drawImage", tintDot(["#ffe6a0", "#ffffff", "#cfe3ff", "#ffc070"][i % 4]), x - s, y - s, s * 2, s * 2);
      }
      ctx.restore();
    });
    if (q < 2.8) $part(ctx, "flakes", CX, CY, W, H, () => {
      const cr = xs8t_crystal();
      for (let i = 0; i < 14; i++) {
        const life = 1.6 + R(i, 1041) * 1.2;
        if (q > life) continue;
        const a = R(i, 1042) * 6.283, v = 600 + R(i, 1043) * 1e3, k = (1 - Math.exp(-q * 2.6)) / 2.6, x = cx + Math.cos(a) * v * k * 1.25, y = cy + Math.sin(a) * v * k * 0.8 + q * q * 50, s = (24 + R(i, 1044) * 40) * (1 - q / life * 0.3);
        ctx.save();
        ctx.globalAlpha *= Math.pow(1 - q / life, 1.2) * 0.95;
        ctx.translate(x, y);
        ctx.rotate(q * (2 + R(i, 1045) * 3) * (i % 2 ? 1 : -1));
        $stroke(ctx, "drawImage", cr, -s / 2, -s / 2, s, s);
        ctx.restore();
      }
    });
  }
  function xs8t_crystal() {
    return xs8t_cv("crys", 100, 100, (x) => {
      x.translate(50, 50);
      x.strokeStyle = "#ffffff";
      x.lineCap = "round";
      x.shadowColor = "rgba(190,220,255,0.95)";
      x.shadowBlur = 8;
      x.lineWidth = 3.4;
      x.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = k * Math.PI / 3, c = Math.cos(a), s = Math.sin(a);
        x.moveTo(0, 0);
        x.lineTo(c * 38, s * 38);
        for (const [d, l] of [[15, 11], [26, 8]]) for (const sg of [-1, 1]) {
          const b = a + sg * 0.8;
          x.moveTo(c * d, s * d);
          x.lineTo(c * d + Math.cos(b) * l, s * d + Math.sin(b) * l);
        }
      }
      $stroke(x, "stroke");
      x.fillStyle = "#ffffff";
      x.beginPath();
      x.arc(0, 0, 5, 0, 7);
      $stroke(x, "fill");
    });
  }
  function xs8t_d3snow(ctx, t, A) {
    ctx.save();
    ctx.fillStyle = "#f2f5ff";
    ctx.globalAlpha = 0.7 * A;
    ctx.beginPath();
    for (let i = 0; i < 110; i++) {
      const v = 28 + R(i, 1021) * 34, x = (R(i, 1022) * 2040 + Math.sin(t * 0.9 + i) * 18 + t * 14) % 2040 - 60, y = (R(i, 1023) * 1140 + t * v) % 1140 - 30, r = 1 + R(i, 1024) * 1.6;
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, 7);
    }
    $stroke(ctx, "fill");
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 44; i++) {
      const v = 70 + R(i, 1031) * 60, x = (R(i, 1032) * 2080 + Math.sin(t * 1.2 + i) * 30 + t * 24) % 2080 - 80, y = (R(i, 1033) * 1180 + t * v) % 1180 - 50, s = 4 + R(i, 1034) * 5;
      ctx.globalAlpha = (0.5 + R(i, 1035) * 0.4) * A;
      $stroke(ctx, "drawImage", tintDot("#f4f7ff"), x - s, y - s, s * 2, s * 2);
    }
    for (let i = 0; i < 8; i++) {
      const v = 150 + R(i, 1011) * 90, x = (R(i, 1012) * 2200 + Math.sin(t * 0.6 + i) * 60 + t * 40) % 2200 - 140, y = (R(i, 1013) * 1400 + t * v) % 1400 - 160, s = 18 + R(i, 1014) * 22;
      ctx.globalAlpha = (0.14 + R(i, 1015) * 0.14) * A;
      $stroke(ctx, "drawImage", tintDot("#eef3ff"), x - s, y - s, s * 2, s * 2);
    }
    ctx.restore();
  }
  function xs8t_teamAt(ctx, S, a = 1) {
    const f = (Math.floor(S.ph * 10) % 10 + 10) % 10, c = xs8t_teamFrame(f), K = XS8T_TK, B = XS8T_TB, p = XS8T_TP;
    ctx.save();
    ctx.globalAlpha *= a;
    ctx.translate(S.x, S.y);
    ctx.rotate(S.rot);
    ctx.scale(S.face * S.s / K, S.s / K);
    const x = -(p - B.x0 + XS8T_TA.x) * K, y = -(p - B.y0 + XS8T_TA.y) * K;
    $part(ctx, "sleigh", x + c.width / 2, y + c.height / 2, c.width, c.height, () => $stroke(ctx, "drawImage", c, x, y));
    ctx.restore();
  }
  function xs8t_teamFrame(f) {
    const B = XS8T_TB, K = XS8T_TK, p = XS8T_TP, w = (B.x1 - B.x0 + p * 2) * K, h = (B.y1 - B.y0 + p * 2) * K;
    return xs8t_cv("team" + f, w, h, (x, c) => {
      const ph = f / 10, place = (q) => {
        q.setTransform(K, 0, 0, K, (p - B.x0) * K, (p - B.y0) * K);
      };
      const rim = mk(c.width, c.height), r = rim.getContext("2d");
      place(r);
      xs8t_team(r, ph, 3.4, "#e2e8ff");
      x.filter = "blur(6px)";
      x.globalAlpha = 0.85;
      $stroke(x, "drawImage", rim, 0, 0);
      x.filter = "none";
      x.globalAlpha = 1;
      $stroke(x, "drawImage", rim, 0, 0);
      place(x);
      xs8t_team(x, ph, 0, null);
    });
  }
  function xs8t_team(x, ph, e, rim) {
    const C = rim ? { far: rim, farLeg: rim, near: rim, nearLeg: rim, body: rim, dark: rim } : { far: "#0e1130", farLeg: "#0a0c26", near: "#171c3c", nearLeg: "#10142f", body: "#231a3a", dark: "#2a1a34" };
    const bob = (o) => Math.sin((ph + o) * 6.2832) * 3;
    for (const [dx, dy, o] of XS8T_DEER) {
      x.save();
      x.translate(dx + 16, dy - 9 + bob(o + 0.3));
      x.scale(0.94, 0.94);
      xs8t_deer(x, ph + o + 0.27, e, C.far, C.farLeg);
      x.restore();
    }
    if (!rim) {
      x.strokeStyle = "#d7ad62";
      x.lineWidth = 2;
      x.lineCap = "round";
      x.beginPath();
      x.moveTo(74, -18);
      x.lineTo(222, -6 + bob(0.37));
      x.lineTo(296, -18 + bob(0.37));
      x.lineTo(402, -22 + bob(0));
      x.lineTo(476, -34 + bob(0));
      $stroke(x, "stroke");
      x.lineWidth = 1.3;
      x.beginPath();
      x.moveTo(2, -46);
      x.quadraticCurveTo(160, -30, 318, -52 + bob(0.37));
      x.lineTo(500, -70 + bob(0));
      $stroke(x, "stroke");
      for (const [bx, by] of [[110, -15], [150, -12], [190, -9], [350, -20], [384, -21]]) {
        x.fillStyle = "#ffd77a";
        x.beginPath();
        x.arc(bx, by + 2, 3, 0, 7);
        $stroke(x, "fill");
        x.fillStyle = "#fff8e0";
        x.beginPath();
        x.arc(bx - 0.8, by + 1, 1.1, 0, 7);
        $stroke(x, "fill");
      }
    }
    xs8t_sleigh(x, e, C.body, C.dark, !rim);
    for (const [dx, dy, o, lead] of [XS8T_DEER[1], XS8T_DEER[0]]) {
      x.save();
      x.translate(dx, dy + bob(o));
      xs8t_deer(x, ph + o, e, C.near, C.nearLeg, rim ? void 0 : lead);
      x.restore();
    }
  }
  function xs8t_sleigh(x, e, body, dark, detail) {
    x.strokeStyle = body;
    x.lineCap = "round";
    x.lineJoin = "round";
    const runner = () => {
      x.beginPath();
      x.moveTo(-124, 44);
      x.bezierCurveTo(-138, 50, -130, 62, -112, 62);
      x.bezierCurveTo(-60, 66, 20, 66, 72, 60);
      x.bezierCurveTo(98, 56, 114, 40, 110, 22);
      x.bezierCurveTo(107, 10, 94, 10, 94, 20);
      x.bezierCurveTo(94, 27, 102, 28, 103, 22);
    };
    x.lineWidth = 5 + e;
    runner();
    $stroke(x, "stroke");
    x.lineWidth = 4 + e;
    x.beginPath();
    for (const sx of [-84, -24, 36]) {
      x.moveTo(sx, 38);
      x.lineTo(sx + 2, 62);
    }
    $stroke(x, "stroke");
    const shell = () => {
      x.beginPath();
      x.moveTo(-100, 42);
      x.bezierCurveTo(-116, 22, -120, -16, -110, -42);
      x.bezierCurveTo(-104, -60, -84, -60, -86, -46);
      x.bezierCurveTo(-88, -36, -80, -26, -66, -24);
      x.lineTo(12, -22);
      x.bezierCurveTo(34, -24, 50, -34, 62, -50);
      x.bezierCurveTo(70, -62, 88, -62, 86, -48);
      x.bezierCurveTo(84, -38, 72, -40, 74, -30);
      x.bezierCurveTo(76, -6, 64, 28, 40, 42);
      x.closePath();
    };
    x.fillStyle = dark;
    x.strokeStyle = dark;
    x.lineWidth = e;
    x.save();
    x.translate(-96, -82);
    x.rotate(-0.35);
    $stroke(x, "fillRect", -11 - e / 2, -11 - e / 2, 22 + e, 20 + e);
    x.restore();
    x.beginPath();
    x.ellipse(-76, -50, 34 + e / 2, 30 + e / 2, -0.2, 0, 7);
    $stroke(x, "fill");
    x.beginPath();
    x.moveTo(-72, -76);
    x.lineTo(-60, -93);
    x.lineTo(-52, -87);
    x.lineTo(-62, -73);
    x.closePath();
    $stroke(x, "fill");
    if (e) $stroke(x, "stroke");
    x.beginPath();
    x.ellipse(-34, -40, 26 + e / 2, 25 + e / 2, 0, 0, 7);
    $stroke(x, "fill");
    x.beginPath();
    x.arc(-22, -72, 12 + e / 2, 0, 7);
    $stroke(x, "fill");
    x.beginPath();
    x.ellipse(-13, -63, 9 + e / 2, 13 + e / 2, 0.3, 0, 7);
    $stroke(x, "fill");
    x.beginPath();
    x.moveTo(-10, -78);
    x.bezierCurveTo(-12, -94, -24, -102, -36, -98);
    x.bezierCurveTo(-42, -96, -46, -90, -48, -86);
    x.lineTo(-40, -86);
    x.bezierCurveTo(-38, -84, -36, -80, -35, -77);
    x.closePath();
    $stroke(x, "fill");
    if (e) $stroke(x, "stroke");
    x.beginPath();
    x.arc(-48, -86, 5.5 + e / 2, 0, 7);
    $stroke(x, "fill");
    x.lineWidth = 9 + e;
    x.beginPath();
    x.moveTo(-24, -50);
    x.lineTo(2, -46);
    $stroke(x, "stroke");
    x.fillStyle = body;
    x.strokeStyle = body;
    shell();
    $stroke(x, "fill");
    if (e) {
      x.lineWidth = e;
      $stroke(x, "stroke");
    }
    if (!detail) return;
    x.save();
    shell();
    x.clip();
    const gr = x.createLinearGradient(0, -60, 0, 44);
    gr.addColorStop(0, "rgba(120,30,58,0.55)");
    gr.addColorStop(1, "rgba(40,10,30,0)");
    x.fillStyle = gr;
    $stroke(x, "fillRect", -130, -70, 230, 120);
    x.restore();
    x.strokeStyle = "#e8c070";
    x.lineWidth = 2.4;
    x.beginPath();
    x.moveTo(-100, 40);
    x.bezierCurveTo(-116, 22, -120, -16, -110, -42);
    x.bezierCurveTo(-104, -60, -84, -60, -86, -46);
    x.moveTo(12, -22);
    x.bezierCurveTo(34, -24, 50, -34, 62, -50);
    x.bezierCurveTo(70, -62, 88, -62, 86, -48);
    $stroke(x, "stroke");
    x.lineWidth = 1.6;
    x.beginPath();
    x.moveTo(-96, 30);
    x.bezierCurveTo(-40, 34, 20, 32, 52, 24);
    $stroke(x, "stroke");
    star4(x, -30, 8, 10, "#ffd884", 0.95);
    x.strokeStyle = "#e2b866";
    x.lineWidth = 3;
    runner();
    $stroke(x, "stroke");
    x.strokeStyle = "rgba(255,244,210,0.8)";
    x.lineWidth = 1;
    runner();
    $stroke(x, "stroke");
    x.fillStyle = "#aeb6d8";
    x.beginPath();
    x.ellipse(-22, -78, 13, 3.5, 0, 0, 7);
    $stroke(x, "fill");
    x.beginPath();
    x.arc(-48, -86, 5, 0, 7);
    $stroke(x, "fill");
    x.fillStyle = "rgba(174,182,216,0.75)";
    x.beginPath();
    x.ellipse(-12, -61, 7, 10, 0.3, 0, 7);
    $stroke(x, "fill");
    x.save();
    x.globalCompositeOperation = "lighter";
    $stroke(x, "drawImage", tintDot("#ffc764"), 92 - 22, -36 - 22, 44, 44);
    x.restore();
    x.strokeStyle = "#7a5a30";
    x.lineWidth = 1.4;
    x.beginPath();
    x.moveTo(86, -48);
    x.lineTo(92, -40);
    $stroke(x, "stroke");
    x.fillStyle = "#fff0c0";
    x.beginPath();
    x.arc(92, -36, 3.4, 0, 7);
    $stroke(x, "fill");
  }
  function xs8t_deer(x, ph, e, col, far, nose) {
    const A = ph * 6.2832;
    x.fillStyle = far;
    x.strokeStyle = far;
    xs8t_legs(x, A + 0.8, e, [28, 4], [-46, 2]);
    xs8t_antler(x, 57, -64, 0.94, 4.2, e);
    x.fillStyle = col;
    x.strokeStyle = col;
    x.beginPath();
    x.moveTo(-50, -16);
    x.bezierCurveTo(-32, -25, 4, -21, 26, -25);
    x.bezierCurveTo(36, -30, 46, -46, 56, -60);
    x.bezierCurveTo(60, -68, 70, -70, 78, -64);
    x.bezierCurveTo(86, -58, 94, -52, 100, -47);
    x.bezierCurveTo(105, -43, 102, -37, 96, -38);
    x.bezierCurveTo(88, -38, 78, -41, 70, -42);
    x.bezierCurveTo(64, -38, 58, -30, 55, -22);
    x.lineTo(60, -16);
    x.lineTo(54, -13);
    x.lineTo(57, -7);
    x.lineTo(51, -4);
    x.bezierCurveTo(50, 8, 42, 18, 28, 20);
    x.bezierCurveTo(8, 23, -22, 22, -38, 17);
    x.bezierCurveTo(-54, 14, -63, 2, -60, -7);
    x.bezierCurveTo(-59, -12, -55, -15, -50, -16);
    x.closePath();
    $stroke(x, "fill");
    if (e) {
      x.lineWidth = e;
      x.lineJoin = "round";
      $stroke(x, "stroke");
    }
    x.beginPath();
    x.moveTo(64, -62);
    x.quadraticCurveTo(52, -75, 45, -73);
    x.quadraticCurveTo(51, -64, 59, -58);
    $stroke(x, "fill");
    if (e) $stroke(x, "stroke");
    x.beginPath();
    x.moveTo(-52, -15);
    x.quadraticCurveTo(-64, -27, -62, -31);
    x.quadraticCurveTo(-55, -25, -47, -17);
    $stroke(x, "fill");
    if (e) $stroke(x, "stroke");
    xs8t_legs(x, A, e, [36, 8], [-42, 6]);
    xs8t_antler(x, 62, -66, 1, 4.6, e);
    if (nose === void 0) return;
    x.strokeStyle = "#a82a44";
    x.lineWidth = 5;
    x.lineCap = "round";
    x.beginPath();
    x.moveTo(44, -40);
    x.quadraticCurveTo(50, -28, 56, -20);
    $stroke(x, "stroke");
    x.fillStyle = "#ffd77a";
    x.beginPath();
    x.arc(54, -14, 3.6, 0, 7);
    $stroke(x, "fill");
    x.fillStyle = "#fff6d8";
    x.beginPath();
    x.arc(53, -15.2, 1.3, 0, 7);
    $stroke(x, "fill");
    if (nose) {
      x.save();
      x.globalCompositeOperation = "lighter";
      $stroke(x, "drawImage", tintDot("#ff4a40"), 100 - 16, -41 - 16, 32, 32);
      x.restore();
      x.fillStyle = "#ff6a5a";
      x.beginPath();
      x.arc(101, -41.5, 3.6, 0, 7);
      $stroke(x, "fill");
    }
  }
  function xs8t_antler(x, bx, by, k, w, e) {
    x.lineWidth = w + e;
    x.lineCap = "round";
    x.lineJoin = "round";
    x.beginPath();
    x.moveTo(bx, by);
    x.bezierCurveTo(bx - 10 * k, by - 22 * k, bx - 22 * k, by - 40 * k, bx - 18 * k, by - 58 * k);
    x.bezierCurveTo(bx - 16 * k, by - 70 * k, bx - 6 * k, by - 78 * k, bx + 6 * k, by - 82 * k);
    $stroke(x, "stroke");
    x.lineWidth = w * 0.72 + e;
    x.beginPath();
    for (const [a, b, c, d] of [[-2, -6, 16, -13], [-5, -15, 14, -24], [-14, -33, 2, -46], [-19, -50, -5, -66], [-17, -62, -31, -73]]) {
      x.moveTo(bx + a * k, by + b * k);
      x.quadraticCurveTo(bx + (a + c) * 0.5 * k, by + Math.min(b, d) * k, bx + c * k, by + d * k);
    }
    $stroke(x, "stroke");
  }
  function xs8t_legs(x, A, e, front, hind) {
    const fa = 0.55 + 0.45 * Math.sin(A), ha = 2.05 + 0.3 * Math.sin(A + Math.PI);
    xs8t_limb(x, front[0], front[1], fa, 24, fa + 1.3 + 0.5 * Math.cos(A), 24, 15, 8, 6, e);
    xs8t_limb(x, hind[0], hind[1], ha, 27, ha + 0.5 + 0.25 * Math.cos(A + Math.PI), 31, 22, 9, 6.5, e);
  }
  function xs8t_limb(x, ax, ay, a1, l1, a2, l2, w0, w1, w2, e) {
    const kx = ax + Math.cos(a1) * l1, ky = ay + Math.sin(a1) * l1, hx = kx + Math.cos(a2) * l2, hy = ky + Math.sin(a2) * l2;
    xs8t_taper(x, ax, ay, kx, ky, w0 + e, w1 + e);
    xs8t_taper(x, kx, ky, hx, hy, w1 + e, w2 + e);
    x.beginPath();
    x.ellipse(hx + Math.cos(a2) * 2.5, hy + Math.sin(a2) * 2.5, (w2 + 4 + e) / 2, (w2 + 1.5 + e) / 2, a2, 0, 7);
    $stroke(x, "fill");
  }
  function xs8t_taper(x, ax, ay, bx, by, wa, wb) {
    const d = Math.hypot(bx - ax, by - ay) || 1, nx = -(by - ay) / d, ny = (bx - ax) / d;
    x.beginPath();
    x.moveTo(ax + nx * wa / 2, ay + ny * wa / 2);
    x.lineTo(bx + nx * wb / 2, by + ny * wb / 2);
    x.lineTo(bx - nx * wb / 2, by - ny * wb / 2);
    x.lineTo(ax - nx * wa / 2, ay - ny * wa / 2);
    x.closePath();
    $stroke(x, "fill");
    x.beginPath();
    x.moveTo(ax + wa / 2, ay);
    x.arc(ax, ay, wa / 2, 0, 7);
    x.moveTo(bx + wb / 2, by);
    x.arc(bx, by, wb / 2, 0, 7);
    $stroke(x, "fill");
  }
  function xs8t_dust(ctx, t, at, t0, t1, o = {}) {
    const dt = o.dt ?? 0.016, n = o.n ?? 80, life = o.life ?? 1.3, base = Math.floor(t / dt), A = o.a ?? 1;
    if (t >= t0 && t <= t1 + life) $part(ctx, "confetti", CX, CY, W, H, () => {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let k = 0; k < n; k++) {
        const id = base - k, te = id * dt, age = t - te;
        if (te < t0 || te > t1 || age > life || age < 0) continue;
        const S = at(te);
        if (!S) continue;
        const [ex, ey] = xs8t_off(S, -300 + R(id, 902) * 60, 96 + R(id, 903) * 18), sp = S.s * 2, q = age / life;
        const x = ex + (R(id, 904) - 0.5) * 40 * sp + Math.sin(age * 3 + id) * 14 * age, y = ey + age * (22 + R(id, 905) * 46) + (R(id, 906) - 0.5) * 30 * sp;
        const a = Math.pow(1 - q, 1.5) * A, sz = (4 + R(id, 907) * 11) * (0.5 + sp) * (1 - q * 0.6);
        ctx.globalAlpha = a;
        $stroke(ctx, "drawImage", tintDot(id % 5 ? "#ffd88a" : "#ffffff"), x - sz, y - sz, sz * 2, sz * 2);
        if (id % 7 === 0) star4(ctx, x, y, sz * 1.5, "#fff3c4", a * 0.9);
        if (id % 4 === 0 && q < 0.5) {
          const gg = sz * 4;
          ctx.globalAlpha = a * 0.12;
          $stroke(ctx, "drawImage", tintDot("#ffb860"), x - gg, y - gg, gg * 2, gg * 2);
        }
      }
      ctx.restore();
    });
  }
  function xs8t_treeImg(v) {
    const im = XS8T_IMG.tree;
    if (!im) return null;
    return xs8t_cv("tree" + v, im.width, im.height, (x, c) => {
      $stroke(x, "drawImage", im, 0, 0);
      x.globalCompositeOperation = "source-atop";
      const gr = x.createLinearGradient(0, 0, 0, c.height);
      if (v === 0) {
        gr.addColorStop(0, "rgba(36,54,112,0.6)");
        gr.addColorStop(1, "rgba(10,14,40,0.88)");
      } else {
        gr.addColorStop(0, "rgba(96,104,176,0.7)");
        gr.addColorStop(1, "rgba(74,78,146,0.84)");
      }
      x.fillStyle = gr;
      $stroke(x, "fillRect", 0, 0, c.width, c.height);
      const rim = mk(c.width, c.height), r = rim.getContext("2d");
      $stroke(r, "drawImage", im, 0, 0);
      r.globalCompositeOperation = "source-in";
      r.fillStyle = "#e6ebff";
      $stroke(r, "fillRect", 0, 0, c.width, c.height);
      r.globalCompositeOperation = "destination-out";
      $stroke(r, "drawImage", im, -7, 6);
      x.globalAlpha = v === 0 ? 0.55 : 0.3;
      $stroke(x, "drawImage", rim, 0, 0);
    });
  }
  function xs8t_d3gifts(ctx, t) {
    const T = XS8T_3;
    for (const G of XS8T_GIFTS3) {
      if (t < G.td) continue;
      const img = xs8t_gift(G.v);
      if (!img) continue;
      if (G.hero && t > T.card + 0.22) continue;
      const landed = t >= G.tl, [x, y, h, rot] = xs8t_d3giftAt(G, t), tb = t - G.tl, w = h * img.width / img.height;
      $part(ctx, "gift", x, y - h / 2, w, h, () => {
        if (!landed) {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          for (let k = 1; k <= 4; k++) {
            const [px, py, ph] = xs8t_d3giftAt(G, t - k * 0.05), s = ph * 0.5 * (1 - k / 5);
            ctx.globalAlpha = 0.45 * (1 - k / 5);
            $stroke(ctx, "drawImage", tintDot("#ffe1a0"), px - s, py - ph / 2 - s, s * 2, s * 2);
          }
          ctx.restore();
        }
        const hop = landed ? Math.abs(Math.sin(tb * 10)) * Math.exp(-tb * 6) * h * 0.18 : 0, sq = landed ? 1 - 0.14 * Math.exp(-tb * 14) : 1;
        let a = 1, sc = 1;
        if (G.hero && t > T.card) {
          const k = lin(t, T.card, T.card + 0.22);
          a = 1 - k;
          sc = 1 + k * 0.25;
        }
        const near = landed ? 1 : lin(lin(t, G.td, G.tl), 0.8, 1);
        if (near > 0) {
          ctx.save();
          ctx.globalAlpha *= 0.35 * near * a;
          ctx.fillStyle = "#20245e";
          ctx.beginPath();
          ctx.ellipse(x, y, w * 0.55, h * 0.09, 0, 0, 7);
          $stroke(ctx, "fill");
          ctx.restore();
        }
        xs8t_glow(ctx, "#ffd890", x, y - h * 0.5, h * 1.8, h * 1.8, (0.28 + 0.1 * Math.sin(t * 3 + G.i)) * a + (G.hero && t > T.card - 0.08 ? 0.6 * Math.sin(Math.PI * lin(t, T.card - 0.08, T.card + 0.22)) : 0));
        ctx.save();
        ctx.globalAlpha *= a;
        ctx.translate(x, y - hop);
        ctx.rotate(rot);
        ctx.scale(sc / sq, sc * sq);
        $stroke(ctx, "drawImage", img, -w / 2, -h, w, h);
        ctx.restore();
        if (landed) xs8t_puff(ctx, x, y, tb, G.hero ? 30 : 8, h * (G.hero ? 2 : 0.9));
      });
    }
    const hero = XS8T_GIFTS3.find((G) => G.hero);
    if (t >= hero.tl) ringBurst(ctx, hero.lx, hero.ly, t - hero.tl, { r0: 60, r1: 560, sq: 0.18, w: 24, dur: 0.6, col: "#f6f2ff" });
  }
  function xs8t_puff(ctx, x, y, tb, n, size, a = 1) {
    if (tb < 0 || tb > 0.8) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < n; i++) {
      const an = Math.PI + R(i, 975) * Math.PI, d = (0.4 + R(i, 976)) * size * eo(tb / 0.8), s = (6 + R(i, 977) * 12) * size / 70;
      ctx.globalAlpha = (1 - tb / 0.8) * 0.75 * a;
      $stroke(ctx, "drawImage", tintDot("#f2f5ff"), x + Math.cos(an) * d * 1.4 - s, y + Math.sin(an) * d * 0.45 - s + tb * tb * 60, s * 2, s * 2);
    }
    ctx.restore();
  }
  function xs8t_gift(v) {
    const im = XS8T_IMG.gift;
    if (!im) return null;
    return xs8t_cv("gift" + v, im.width, im.height, (x) => {
      x.filter = ["none", "hue-rotate(205deg) saturate(1.3)", "hue-rotate(60deg) saturate(1.1)"][v];
      $stroke(x, "drawImage", im, 0, 0);
    });
  }
  function xs8t_land() {
    const Y0 = 520;
    return xs8t_cv("land" + (XS8T_IMG.tree ? 1 : 0), W, H - Y0, (x) => {
      x.translate(0, -Y0);
      const MX = XS8T_M3.x, LX2 = XS8T_LX, LW = W - LX2 * 2, DY = XS8T_DY;
      x.save();
      x.translate(0, DY);
      const shape = () => {
        x.beginPath();
        x.moveTo(LX2, 940);
        for (let X = LX2; X <= LX2 + LW; X += 4) x.lineTo(X, xs8t_ridge(X));
        x.lineTo(LX2 + LW, 940);
        x.closePath();
      };
      let gr = x.createLinearGradient(0, 560, 0, 820);
      gr.addColorStop(0, "#5a60a4");
      gr.addColorStop(1, "#363a78");
      shape();
      x.fillStyle = gr;
      $stroke(x, "fill");
      const cap = mk(LW, 460), cx = cap.getContext("2d");
      cx.translate(-LX2, -480);
      cx.fillStyle = "#d6dbff";
      for (let X = LX2; X <= LX2 + LW; X += 3) {
        const y = xs8t_ridge(X), sl = xs8t_ridge(X + 3) - y, face = (X < MX ? 1 : -1) * sl, lit = clamp(0.3 + face * 0.45), dep = (16 + 54 * clamp((700 - y) / 150)) * (0.55 + 0.45 * R(Math.floor(X / 9), 861));
        cx.globalAlpha = 0.12 + 0.6 * lit;
        $stroke(cx, "fillRect", X, y - 1, 3.4, dep);
      }
      x.save();
      shape();
      x.clip();
      x.filter = "blur(2.5px)";
      $stroke(x, "drawImage", cap, LX2, 480);
      x.filter = "none";
      gr = x.createLinearGradient(0, 640, 0, 900);
      gr.addColorStop(0, "rgba(126,122,204,0)");
      gr.addColorStop(1, "rgba(126,122,204,0.6)");
      x.fillStyle = gr;
      $stroke(x, "fillRect", LX2, 480, LW, 460);
      x.restore();
      x.beginPath();
      x.moveTo(LX2, 1060);
      for (let X = LX2; X <= LX2 + LW; X += 6) x.lineTo(X, xs8t_hillY(X));
      x.lineTo(LX2 + LW, 1060);
      x.closePath();
      gr = x.createLinearGradient(0, 740, 0, 900);
      gr.addColorStop(0, "#4b5198");
      gr.addColorStop(1, "#2c2f68");
      x.fillStyle = gr;
      $stroke(x, "fill");
      x.strokeStyle = "rgba(205,212,255,0.6)";
      x.lineWidth = 2;
      x.beginPath();
      for (let X = LX2; X <= LX2 + LW; X += 6) x.lineTo(X, xs8t_hillY(X) + 1);
      $stroke(x, "stroke");
      x.restore();
      for (let i = 0; i < 60; i++) {
        const X = LX2 + 40 + R(i, 871) * (LW - 80);
        if (X > 1550 && X < 1900) continue;
        xs8t_pine(x, X, xs8t_hillY(X) + DY + 8 + R(i, 873) * 16, 34 + R(i, 872) * 72, "#1f2354", "rgba(205,214,255,0.75)", MX);
      }
      for (const h of XS8T_HOUSES) xs8t_house(x, h);
      x.save();
      x.translate(0, DY);
      gr = x.createLinearGradient(0, 800, 0, 1100);
      gr.addColorStop(0, "#6f78bd");
      gr.addColorStop(0.4, "#8d97d4");
      gr.addColorStop(1, "#bfc8f0");
      x.beginPath();
      x.moveTo(LX2, 840);
      for (let X = LX2; X <= LX2 + LW; X += 8) x.lineTo(X, 832 - 13 * Math.sin(X / 260 + 1) - 6 * Math.sin(X / 110));
      x.lineTo(LX2 + LW, 1260);
      x.lineTo(LX2, 1260);
      x.closePath();
      x.fillStyle = gr;
      $stroke(x, "fill");
      const top = ["#a8b1e3", "#b5beeb", "#c3cbf1", "#d1d8f7"], mid = ["#9099d6", "#9ea8e0", "#aeb7e8", "#bcc5ef"], bot = ["#7a84c5", "#8690ce", "#959fd8", "#a5afe2"];
      for (let k = 0; k < 4; k++) {
        const y0 = 852 + k * 44, amp = 11 + k * 7, ph = R(k, 891) * 6, yy = (X) => y0 - amp * Math.sin(X / (260 + k * 70) + ph) - amp * 0.5 * Math.sin(X / (110 + k * 30) + ph * 2);
        x.beginPath();
        x.moveTo(LX2, 1260);
        for (let X = LX2; X <= LX2 + LW; X += 8) x.lineTo(X, yy(X));
        x.lineTo(LX2 + LW, 1260);
        x.closePath();
        const g2 = x.createLinearGradient(0, y0 - amp * 1.5, 0, y0 + 90);
        g2.addColorStop(0, top[k]);
        g2.addColorStop(0.25, mid[k]);
        g2.addColorStop(1, bot[k]);
        x.fillStyle = g2;
        $stroke(x, "fill");
        x.strokeStyle = "rgba(246,248,255,0.75)";
        x.lineWidth = 2 + k * 0.6;
        x.beginPath();
        for (let X = LX2; X <= LX2 + LW; X += 8) x.lineTo(X, yy(X) + 1);
        $stroke(x, "stroke");
      }
      x.save();
      x.globalCompositeOperation = "lighter";
      x.translate(MX, 920);
      x.scale(0.36, 1);
      gr = x.createRadialGradient(0, 0, 0, 0, 0, 440);
      gr.addColorStop(0, "rgba(255,238,212,0.42)");
      gr.addColorStop(0.4, "rgba(226,214,255,0.15)");
      gr.addColorStop(1, "rgba(200,200,255,0)");
      x.fillStyle = gr;
      $stroke(x, "fillRect", -440, -440, 880, 880);
      x.restore();
      x.restore();
      const t1 = xs8t_treeImg(1);
      if (t1) for (const [tx, ty, th] of [[300, 1060, 330], [1640, 1056, 300]]) $stroke(x, "drawImage", t1, tx - th / 3, ty - th, th * 2 / 3, th);
    });
  }
  function xs8t_house(x, h) {
    const { x: px, y: by, s } = h, w = 46 * s, hh = 30 * s, rh = 22 * s;
    x.fillStyle = "#262a5c";
    $stroke(x, "fillRect", px - w / 2, by - hh, w, hh);
    x.fillStyle = "#1d2050";
    $stroke(x, "fillRect", px + w * 0.18, by - hh - rh - 6 * s, 7 * s, 16 * s);
    x.fillStyle = "#e2e6ff";
    x.beginPath();
    x.moveTo(px - w / 2 - 6 * s, by - hh + 3);
    x.lineTo(px, by - hh - rh);
    x.lineTo(px + w / 2 + 6 * s, by - hh + 3);
    x.closePath();
    $stroke(x, "fill");
    x.fillStyle = "#9aa2dc";
    x.beginPath();
    x.moveTo(px + w / 2 + 6 * s, by - hh + 3);
    x.lineTo(px, by - hh - rh);
    x.lineTo(px + w * 0.12, by - hh + 3);
    x.closePath();
    $stroke(x, "fill");
    x.save();
    x.globalCompositeOperation = "lighter";
    x.globalAlpha = 0.55;
    $stroke(x, "drawImage", tintDot("#ffb350"), px - 44 * s, by - hh * 0.6 - 30 * s, 88 * s, 60 * s);
    x.restore();
    x.fillStyle = "#ffd27a";
    $stroke(x, "fillRect", px - w * 0.32, by - hh * 0.72, 9 * s, 10 * s);
    $stroke(x, "fillRect", px + w * 0.08, by - hh * 0.72, 9 * s, 10 * s);
  }
  function xs8t_pine(x, px, by, h, body, snow, mx) {
    const lit = px < mx ? 1 : -1;
    x.fillStyle = body;
    $stroke(x, "fillRect", px - h * 0.03, by - h * 0.14, h * 0.06, h * 0.16);
    for (let k = 0; k < 4; k++) {
      const top = by - h + k * h * 0.19, th = h * 0.36, w = h * (0.2 + k * 0.1);
      x.fillStyle = body;
      x.beginPath();
      x.moveTo(px, top);
      x.quadraticCurveTo(px - w * 0.18, top + th * 0.55, px - w / 2, top + th);
      x.quadraticCurveTo(px - w * 0.2, top + th * 0.84, px, top + th * 0.92);
      x.quadraticCurveTo(px + w * 0.2, top + th * 0.84, px + w / 2, top + th);
      x.quadraticCurveTo(px + w * 0.18, top + th * 0.55, px, top);
      $stroke(x, "fill");
      x.strokeStyle = snow;
      x.lineWidth = Math.max(1, h * 0.03);
      x.beginPath();
      x.moveTo(px, top + 1);
      x.quadraticCurveTo(px + lit * w * 0.16, top + th * 0.5, px + lit * w * 0.45, top + th * 0.92);
      $stroke(x, "stroke");
    }
  }
  function xs8t_moonAt(ctx, M, k, pulse) {
    if (k <= 0) return;
    const c = xs8t_moon(M.r), s = 0.86 + 0.14 * eo(k);
    ctx.save();
    ctx.globalAlpha *= clamp(k * 1.4);
    ctx.translate(M.x, M.y);
    ctx.scale(s, s);
    $stroke(ctx, "drawImage", c, -c.width / 2, -c.height / 2);
    ctx.restore();
    xs8t_glow(ctx, "#fff0d0", M.x, M.y, M.r * 5.6, M.r * 5.6, clamp(0.12 + pulse * 0.4) * k);
  }
  function xs8t_moon(r) {
    const S = Math.ceil(r * 9.4), c0 = S / 2;
    return xs8t_cv("moon" + r, S, S, (x) => {
      let gr = x.createRadialGradient(c0, c0, r * 0.8, c0, c0, c0);
      gr.addColorStop(0, "rgba(255,240,214,0.5)");
      gr.addColorStop(0.1, "rgba(255,228,200,0.26)");
      gr.addColorStop(0.3, "rgba(176,170,255,0.11)");
      gr.addColorStop(0.62, "rgba(110,110,220,0.04)");
      gr.addColorStop(1, "rgba(90,90,200,0)");
      x.fillStyle = gr;
      $stroke(x, "fillRect", 0, 0, S, S);
      gr = x.createRadialGradient(c0, c0, r * 2.35, c0, c0, r * 3.05);
      gr.addColorStop(0, "rgba(210,220,255,0)");
      gr.addColorStop(0.5, "rgba(225,232,255,0.075)");
      gr.addColorStop(1, "rgba(210,220,255,0)");
      x.fillStyle = gr;
      x.beginPath();
      x.arc(c0, c0, r * 3.05, 0, 7);
      $stroke(x, "fill");
      x.save();
      x.shadowColor = "rgba(255,246,222,0.95)";
      x.shadowBlur = r * 0.47;
      gr = x.createRadialGradient(c0 - r * 0.3, c0 - r * 0.35, r * 0.1, c0, c0, r);
      gr.addColorStop(0, "#fffef9");
      gr.addColorStop(0.55, "#fff6e2");
      gr.addColorStop(0.88, "#f5e6c8");
      gr.addColorStop(1, "#ecd8b2");
      x.fillStyle = gr;
      x.beginPath();
      x.arc(c0, c0, r, 0, 7);
      $stroke(x, "fill");
      x.restore();
      x.save();
      x.beginPath();
      x.arc(c0, c0, r, 0, 7);
      x.clip();
      x.filter = `blur(${Math.max(3, r * 0.047)}px)`;
      for (const [dx, dy, rx, ry, a] of [[-0.35, -0.2, 0.34, 0.24, 0.2], [0.12, -0.4, 0.26, 0.17, 0.15], [0.32, 0.06, 0.3, 0.36, 0.16], [-0.1, 0.34, 0.36, 0.2, 0.13], [-0.56, 0.26, 0.16, 0.22, 0.12]]) {
        x.fillStyle = `rgba(196,174,148,${a})`;
        x.beginPath();
        x.ellipse(c0 + dx * r, c0 + dy * r, rx * r, ry * r, dx, 0, 7);
        $stroke(x, "fill");
      }
      x.filter = "none";
      for (let i = 0; i < 14; i++) {
        const a = R(i, 831) * 6.283, d = Math.sqrt(R(i, 832)) * r * 0.84, cr = (3 + R(i, 833) * 9) * r / 150, px = c0 + Math.cos(a) * d, py = c0 + Math.sin(a) * d;
        x.fillStyle = "rgba(190,166,140,0.2)";
        x.beginPath();
        x.arc(px, py, cr, 0, 7);
        $stroke(x, "fill");
        x.strokeStyle = "rgba(255,252,240,0.4)";
        x.lineWidth = 1.2;
        x.beginPath();
        x.arc(px - 0.6, py - 0.8, cr, 3.6, 5.8);
        $stroke(x, "stroke");
      }
      gr = x.createRadialGradient(c0 - r * 0.2, c0 - r * 0.25, r * 0.6, c0, c0, r * 1.02);
      gr.addColorStop(0, "rgba(170,140,110,0)");
      gr.addColorStop(1, "rgba(170,140,110,0.26)");
      x.fillStyle = gr;
      $stroke(x, "fillRect", c0 - r, c0 - r, r * 2, r * 2);
      x.restore();
    });
  }
  function xs8t_d3orbit(ctx, t, behind) {
    const T = XS8T_3, M = XS8T_M3;
    if (t < T.orbit) return;
    const th0 = (t - T.orbit) * 1.2 + 2.6, sn = Math.sin(th0);
    if (sn < 0 !== behind) return;
    const at = (tt) => {
      const th = (tt - T.orbit) * 1.2 + 2.6, s2 = Math.sin(th);
      return { x: M.x + Math.cos(th) * 220, y: M.y + 20 + s2 * 52, s: 0.11 + 0.025 * s2, face: s2 > 0 ? -1 : 1, rot: -0.12 * Math.cos(th) * (s2 > 0 ? -1 : 1), ph: tt * 2.4 };
    };
    const a = lin(t, T.orbit, T.orbit + 0.6) * (behind ? 0.7 : 1), S = at(t), turn = clamp(Math.abs(sn) * 5);
    xs8t_dust(ctx, t, at, T.orbit, 99, { n: 26, dt: 0.03, life: 0.8 });
    ctx.save();
    ctx.translate(S.x, S.y);
    ctx.scale(Math.max(0.12, turn), 1);
    ctx.translate(-S.x, -S.y);
    xs8t_teamAt(ctx, S, a);
    ctx.restore();
  }
  function xs8t_twinkleIn(ctx, t, n, x0, y0, x1, y1, a, seed = 0) {
    for (let i = 0; i < n; i++) {
      const ph = (t * (0.35 + R(i, 941 + seed) * 0.5) + R(i, 942 + seed)) % 1, s = Math.sin(ph * Math.PI);
      if (s < 0.08) continue;
      star4(ctx, x0 + R(i, 943 + seed) * (x1 - x0), y0 + R(i, 944 + seed) * (y1 - y0), 4 + s * (5 + R(i, 945 + seed) * 10), i % 4 ? "#ffffff" : "#ffe7b0", s * 0.85 * a);
    }
  }
  function xs8t_sky() {
    return xs8t_cv("sky3", W, H, (x) => {
      const gr = x.createLinearGradient(0, 0, 0, H);
      [[0, "rgba(5,8,34,0.93)"], [0.4, "rgba(14,21,68,0.88)"], [0.7, "rgba(34,42,102,0.86)"], [1, "rgba(61,58,124,0.86)"]].forEach(([p, c]) => gr.addColorStop(p, c));
      x.fillStyle = gr;
      $stroke(x, "fillRect", 0, 0, W, H);
      x.globalCompositeOperation = "lighter";
      for (let i = 0; i < 70; i++) {
        const u = R(i, 801), px = -200 + u * 2300, py = 520 - u * 600 + (R(i, 802) - 0.5) * 220, s = 80 + R(i, 805) * 160;
        x.globalAlpha = 0.04 + R(i, 804) * 0.05;
        $stroke(x, "drawImage", tintDot(i % 3 ? "#8f9cff" : "#d9b8ff"), px - s, py - s * 0.6, s * 2, s * 1.2);
      }
      x.globalCompositeOperation = "source-over";
      for (let i = 0; i < 380; i++) {
        const px = R(i, 811) * W, py = Math.pow(R(i, 812), 1.3) * 760, s = R(i, 813);
        x.globalAlpha = 0.22 + s * 0.65;
        x.fillStyle = s > 0.93 ? "#fff1d0" : s > 0.8 ? "#cfe0ff" : "#ffffff";
        x.beginPath();
        x.arc(px, py, 0.6 + s * s * 1.7, 0, 7);
        $stroke(x, "fill");
      }
    });
  }
  function v2Ten(ctx, t) {
    if (!CARD_BACK) return;
    $sequence(ctx, t, { T: TP2.flip + 0.42, cut: false, exitKind: "slice", pre: v2TenPre, fin: v2TenFin });
  }
  function v2TenFin(ctx, m, t) {
    const T = TP2;
    finaleV2(ctx, m, t, {
      lay: "R",
      tTitle: 0.48,
      girl: { h: 0 },
      title: { x: 1340, y: 310, maxW: 1020 },
      plate: { x: 1350, y: 610, sc: 1.02 },
      medal: { x: 1180, y: 880, sc: 0.9 },
      mascot: false,
      bg: (c, mm) => {
        const bg0 = c.createRadialGradient(960, 540, 0, 960, 540, 1300);
        bg0.addColorStop(0, "#42207a");
        bg0.addColorStop(1, "#0a0420");
        c.fillStyle = bg0;
        $stroke(c, "fillRect", -80, -80, W + 160, H + 160);
        c.save();
        c.globalAlpha = eo(lin(mm, 0, 0.4));
        goldBG(c, t, 540, 540, 0.12);
        c.restore();
        c.save();
        c.globalCompositeOperation = "lighter";
        for (let h = 0; h < 6; h++) godRays(c, 540, 545, 6, `hsla(${(h * 60 + t * 160) % 360},100%,60%,0.09)`, t * 0.7 + h * Math.PI / 18, 1900, 0.45, 14);
        c.restore();
      },
      back: (c, mm) => {
        c.save();
        c.translate((540 - 960) * eio(lin(mm, 0, 0.45)), 0);
        tp2Others(c, t, 0.4 * (1 - 0.6 * lin(mm, 0, 0.5)), 1 + eo(lin(mm, 0, 0.5)) * 0.6);
        c.restore();
      },
      mid: (c, mm, tt, pk) => {
        const e = eio(lin(mm, 0, 0.45));
        cardV2(c, mixv(960, 540, e), mixv(540, 548, e) + Math.sin(tt * 1.7) * 7, mixv(T.CH * 1.7, 900, e) * (1 + pk * 0.015), -0.06 * e + Math.sin(tt * 1.3) * 0.012, 1, "ssr", tt, { name: 1 });
        sparkleField(c, tt, 26, 120, 60, 960, 1030, 1);
      }
    });
  }
  function cardV2(ctx, x, y, h, rot, fk, kind, t, o = {}) {
    const sq = Math.abs(Math.cos(Math.PI * fk)) || 1e-3, lift = Math.sin(Math.PI * clamp(fk));
    ctx.save();
    ctx.globalAlpha *= o.a ?? 1;
    ctx.translate(x, y - lift * h * 0.05);
    ctx.rotate(rot);
    ctx.scale(sq * (1 + lift * 0.06), 1 + lift * 0.06);
    $part(ctx, kind === "ssr" ? "item" : "gift", 0, 0, CARD_BACK.width * h / CARD_BACK.height, h, () => {
      if (o.glow) {
        ctx.shadowColor = o.glow;
        ctx.shadowBlur = 50;
      } else {
        ctx.shadowColor = "rgba(0,0,0,0.5)";
        ctx.shadowBlur = h * 0.06;
        ctx.shadowOffsetY = h * 0.03;
      }
      if (fk < 0.5) {
        const bw = CARD_BACK.width * h / CARD_BACK.height;
        $stroke(ctx, "drawImage", CARD_BACK, -bw / 2, -h / 2, bw, h);
      } else {
        ctx.shadowColor = "transparent";
        const r = cardFace(ctx, kind === "ssr" ? "ssr" : "r", h, t, kind);
        if (kind === "ssr" && r && (o.name ?? 0) > 0) {
          ctx.globalAlpha *= o.name;
          ctx.font = `900 ${Math.round(h * 0.06)}px 'Noto Sans TC'`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillStyle = "#5a3000";
          $part(ctx, "byline", 0, r.plateY, r.w * 0.56, h * 0.07, () => $stroke(ctx, "fillText", P.name, 0, r.plateY, r.w * 0.56));
        }
      }
    });
    ctx.restore();
  }
  function cardFace(ctx, kind, h, t, sub) {
    const img = kind === "ssr" ? CARD_SSR : CARD_R;
    if (!img) return;
    const hh = h * img.height / CARD_BACK.height, w = img.width * hh / img.height, [x0, y0, x1, y1] = CARD_WIN[kind];
    $stroke(ctx, "drawImage", img, -w / 2, -hh / 2, w, hh);
    const wx = -w / 2 + x0 * w, wy = -hh / 2 + y0 * hh, ww = (x1 - x0) * w, wh = (y1 - y0) * hh;
    ctx.save();
    ctx.beginPath();
    ctx.rect(wx, wy, ww, wh);
    ctx.clip();
    const bg = ctx.createLinearGradient(0, wy, 0, wy + wh);
    if (kind === "ssr") {
      bg.addColorStop(0, "#fff6d0");
      bg.addColorStop(0.5, "#ffd36a");
      bg.addColorStop(1, "#ff9ad0");
    } else {
      bg.addColorStop(0, "#e8f6ff");
      bg.addColorStop(1, "#8fc8ff");
    }
    ctx.fillStyle = bg;
    $stroke(ctx, "fillRect", wx, wy, ww, wh);
    if (kind === "ssr") {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      godRays(ctx, 0, wy + wh * 0.3, 18, "rgba(255,255,255,0.25)", t * 0.6, 900, 0.4, 6);
      ctx.restore();
      if (GIRL) {
        const gh = wh * 2.3, gw = GIRL.width * gh / GIRL.height;
        $part(ctx, "figure", wx + ww / 2, wy + wh / 2, ww, wh, () => $stroke(ctx, "drawImage", GIRL, -gw / 2 + (0.5 - FACE.x) * gw * 0.6, wy - FACE.y * gh + wh * 0.32, gw, gh));
      }
    } else if (sub === "r1" && MASCOT) {
      const mh = wh * 0.8;
      $part(ctx, "pet", 0, wy + wh * 0.52, MASCOT.width * mh / MASCOT.height, mh, () => drawImg(ctx, MASCOT, 0, wy + wh * 0.52, mh, -0.05));
    } else {
      ctx.font = "900 " + Math.round(ww * 0.2) + "px 'Noto Sans TC'";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#2a6ad0";
      $stroke(ctx, "fillText", "THANK", 0, wy + wh * 0.42);
      $stroke(ctx, "fillText", "YOU", 0, wy + wh * 0.6);
    }
    ctx.restore();
    return { plateY: kind === "ssr" ? hh * 0.343 : null, w };
  }
  function tp2Others(ctx, t, a, spread = 0) {
    const T = TP2;
    for (let i = 0; i < 9; i++) {
      const [tx, ty] = tp2Pos(i), dk = eback(lin(t, T.deal + i * 0.06, T.deal + i * 0.06 + 0.35), 1.3);
      if (dk <= 0) continue;
      const fk = lin(t, T.flip0 + i * T.step, T.flip0 + i * T.step + 0.2), x = 960 + (tx - 960) * dk * (1 + spread * 0.25), y = 1500 - (1500 - ty) * dk + (ty - 540) * spread * 0.2;
      cardV2(ctx, x, y, T.CH, (1 - dk) * (i % 2 ? 0.5 : -0.5) + spread * (i % 2 ? 0.08 : -0.08), fk, i % 2 ? "r2" : "r1", t, { a });
      if (fk > 0 && fk < 1) sparkBurst(ctx, x, y, (t - T.flip0 - i * T.step) * 1.5, 8, 0.7, "#cfe8ff");
    }
  }
  function goldBG(ctx, t, cx, cy, dark = 0) {
    ctx.save();
    ctx.translate(-40, -30);
    ctx.scale(1.045, 1.06);
    palBG(ctx, t, PAL.gold, cx, cy);
    ctx.restore();
    if (dark > 0) {
      ctx.fillStyle = `rgba(40,16,0,${dark})`;
      $stroke(ctx, "fillRect", -80, -80, W + 160, H + 160);
    }
  }
  function v2TenPre(ctx, t) {
    const T = TP2, app = eo(lin(t, 0, 0.3)), conf = lin(t, T.conf, T.fly), fly = eio(lin(t, T.fly, T.flip)), [lx, ly] = tp2Pos(9), l = t - T.flip;
    const pk = decay(t, [[T.conf, 0.5], [T.flip, 1]], 10), zk = sstep(conf) * (1 - fly);
    ctx.save();
    camV2(ctx, mixv(960, lx, zk * 0.8), mixv(540, ly, zk * 0.8), 1.014 + 0.4 * zk + pk * 0.04);
    shakeAt(ctx, t, pk * 22 + conf * (1 - fly) * 6);
    $part(ctx, "backdrop", CX, CY, W, H, () => {
      ctx.save();
      ctx.globalAlpha = app;
      const bg = ctx.createRadialGradient(960, 540, 0, 960, 540, 1300);
      bg.addColorStop(0, "#42207a");
      bg.addColorStop(1, "#0a0420");
      ctx.fillStyle = bg;
      $stroke(ctx, "fillRect", -80, -80, W + 160, H + 160);
      magicCircle(ctx, t, 960, 580, 0.45 + 0.4 * conf);
      ctx.restore();
    });
    const sx = mixv(lx, 960, fly), sy = mixv(ly, 540, fly);
    $part(ctx, "lights", CX, CY, W, H, () => {
      if (conf > 0) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        for (let h = 0; h < 6; h++) godRays(ctx, sx, sy, 6, `hsla(${(h * 60 + t * 200) % 360},100%,60%,${0.13 * conf})`, t * 1.2 + h * 0.5, 1900, 0.4, 14);
        ctx.restore();
      }
    });
    tp2Others(ctx, t, 1 - 0.6 * Math.max(conf * 0.6, fly), fly);
    const dk = eback(lin(t, T.deal + 0.54, T.deal + 0.89), 1.3);
    if (dk > 0) {
      const jit = conf * (1 - fly), fk = lin(t, T.flip, T.flip + 0.24);
      cardV2(ctx, 960 + (sx - 960) * dk + Math.sin(t * 60) * 7 * jit, 1500 - (1500 - sy) * dk, T.CH * (1 + 0.06 * jit + 0.7 * fly), (1 - dk) * 0.5 + Math.sin(t * 47) * 0.035 * jit, fk, "ssr", t, { glow: conf > 0 ? `hsla(${t * 300 % 360},100%,70%,${conf})` : null, name: lin(l, 0.2, 0.4) });
    }
    if (l >= 0) {
      ringBurst(ctx, 960, 540, l, { r1: 1500, dur: 0.45 });
      sparkBurst(ctx, 960, 500, l, 24, 2.4, "#fff6c0");
    }
    ctx.restore();
    if (conf > 0 && t < T.flip) {
      ctx.save();
      ctx.globalAlpha = 1 - lin(t, T.flip - 0.12, T.flip);
      wordV2(ctx, "SSR 激アツ!!", 700, 180, lin(t, T.conf, T.conf + 0.15), { s: 1, fill: rainbowFill(ctx, -70, 70, t), rot: -0.05, beat: Math.sin(t * 24) * 0.03 });
      ctx.restore();
    }
    if (l >= 0) v2Flash(ctx, (1 - lin(l, 0, 0.16)) * 0.75, "#fff3c0");
  }
  function magicCircle(ctx, t, x, y, a) {
    $part(ctx, "effect", x, y, 1650, 700, () => {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1, 0.42);
      ctx.rotate(t * 0.6);
      ctx.strokeStyle = `rgba(210,180,255,${a})`;
      ctx.lineWidth = 7;
      for (const r of [820, 760, 480]) {
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, 7);
        $stroke(ctx, "stroke");
      }
      for (let i = 0; i < 12; i++) {
        ctx.save();
        ctx.rotate(i * Math.PI / 6);
        star4(ctx, 0, -790, 26, "#e8dcff", a);
        ctx.restore();
      }
      ctx.restore();
    });
  }
  function v2Curtain(ctx, t) {
    if (!CURT_L) return;
    $sequence(ctx, t, { T: CU_T.open, cut: false, exitKind: "smear", pre: v2CurtainPre, fin: v2CurtainFin });
  }
  function v2CurtainFin(ctx, m, t) {
    finaleV2(ctx, m, t, {
      lay: "C",
      tGirl: -1,
      tTitle: 0.95,
      cam: [960, 520],
      girl: { x: 960, y: 990, h: 1620, from: "none" },
      title: { x: 960, y: 722, maxW: 1320 },
      plate: { x: 960, y: 912, sc: 0.8 },
      medal: { x: 470, y: 440, sc: 0.95 },
      mascot: { x: 1510, y: 520, h: 270, flip: true },
      bg: (c, mm) => stageV2(c, t, lin(mm, 0.15, 0.6)),
      front: (c, mm) => {
        curtainsV2(c, t, eio(lin(mm, 0, 0.7)), 0);
        $part(c, "confetti", CX, CY, W, H, () => {
          for (const sx of [-1, 1]) {
            const q = mm - 0.55;
            if (q > 0 && q < 0.9) for (let i = 0; i < 30; i++) {
              const a = -Math.PI / 2 - sx * (0.3 + R(i, 1) * 0.5), v = 1e3 + R(i, 2) * 800, x = 960 + sx * 820 + Math.cos(a) * v * q, y = 1040 + Math.sin(a) * v * q + 900 * q * q;
              c.fillStyle = ["#ffd24a", "#ff5a8a", "#5fc8ff", "#fff"][i % 4];
              c.save();
              c.translate(x, y);
              c.rotate(q * 12 + i);
              $stroke(c, "fillRect", -10, -5, 20, 10);
              c.restore();
            }
          }
        });
      }
    });
    if (m >= 0.55) v2Flash(ctx, (1 - lin(m, 0.55, 0.7)) * 0.4, "#fff6d0");
  }
  function curtainsV2(ctx, t, ok, gap = 0) {
    const cH = 1200, w = (1e3 - gap) * (1 - 0.74 * ok) + Math.sin(t * 2.2) * 5 * (1 - ok);
    $part(ctx, "ribbon", CX, CY, W, H, () => {
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.55)";
      ctx.shadowBlur = 40;
      $stroke(ctx, "drawImage", CURT_L, -40, -60, w, cH);
      $stroke(ctx, "drawImage", CURT_R, W + 40 - w, -60, w, cH);
      ctx.restore();
    });
    $part(ctx, "accent", CX, 79, W + 100, 250, () => {
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.5)";
      ctx.shadowBlur = 30;
      ctx.shadowOffsetY = 12;
      $stroke(ctx, "drawImage", CURT_TOP, -50, -46, W + 100, 250);
      ctx.restore();
    });
  }
  function stageV2(ctx, t, lit) {
    ctx.fillStyle = "#1a0606";
    $stroke(ctx, "fillRect", -80, -80, W + 160, H + 160);
    if (lit > 0) {
      ctx.save();
      ctx.globalAlpha = lit;
      goldBG(ctx, t, 960, 420);
      ctx.restore();
    }
    ctx.fillStyle = "#4a2010";
    ctx.beginPath();
    ctx.ellipse(960, 1110, 1300, 190, 0, Math.PI, 0);
    $stroke(ctx, "fill");
    ctx.fillStyle = "#7a3e1e";
    ctx.beginPath();
    ctx.ellipse(960, 1120, 1200, 160, 0, Math.PI, 0);
    $stroke(ctx, "fill");
    $part(ctx, "lights", CX, CY, W, H, () => {
      if (lit > 0) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.filter = "blur(18px)";
        [[260, "#ff6ab0", 0.42], [1660, "#5fc8ff", -0.42], [680, "#fff3c0", 0.16], [1240, "#fff3c0", -0.16]].forEach(([x, col, a], i) => {
          ctx.save();
          ctx.translate(x, -60);
          ctx.rotate(a + Math.sin(t * 1.6 + i) * 0.12);
          const gg = ctx.createLinearGradient(0, 0, 0, 1300);
          gg.addColorStop(0, col);
          gg.addColorStop(1, "rgba(0,0,0,0)");
          ctx.globalAlpha = 0.5 * lit;
          ctx.fillStyle = gg;
          ctx.beginPath();
          ctx.moveTo(-34, 0);
          ctx.lineTo(34, 0);
          ctx.lineTo(290, 1300);
          ctx.lineTo(-290, 1300);
          $stroke(ctx, "fill");
          ctx.restore();
        });
        ctx.restore();
      }
    });
  }
  function v2CurtainPre(ctx, t) {
    const T = CU_T, app = eo5(lin(t, 0, 0.4)), pkk = t > T.peek0 && t < T.peek1 + 0.1 ? Math.sin(Math.PI * lin(t, T.peek0, T.peek1 + 0.1)) : 0, gap = 96 * pkk;
    ctx.save();
    camV2(ctx, 960, 520, 1.014 + 0.07 * sstep(lin(t, T.peek0 - 0.2, T.peek1)));
    ctx.translate(0, (1 - app) * -1200);
    $part(ctx, "backdrop", CX, CY, W, H, () => {
      stageV2(ctx, t, 0);
    });
    if (GIRL && pkk > 0) {
      const gh = 2500, [fx, fy] = facePos(0, 0, gh);
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.filter = "blur(20px)";
      ctx.fillStyle = `rgba(255,236,190,${0.28 * pkk})`;
      $stroke(ctx, "fillRect", 960 - gap - 30, 0, gap * 2 + 60, H);
      ctx.restore();
      $part(ctx, "figure", 975 - fx - 70 * (1 - pkk), 540 - fy, GIRL.width * gh / GIRL.height, gh, () => {
        drawImg(ctx, GIRL, 975 - fx - 70 * (1 - pkk), 540 - fy, gh, -0.06);
      });
    }
    curtainsV2(ctx, t, 0, gap);
    $part(ctx, "lights", CX, CY, W, H, () => {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.filter = "blur(28px)";
      for (const [ph, sp] of [[0, 1.3], [2, 1.7]]) {
        const x = 960 + Math.sin(t * sp + ph) * 620 * (1 - lin(t, T.peek0 - 0.3, T.peek0)), y = 580 + Math.cos(t * sp * 0.7 + ph) * 130, gg = ctx.createRadialGradient(x, y, 0, x, y, 320);
        gg.addColorStop(0, `rgba(255,245,210,${0.55 * app})`);
        gg.addColorStop(1, "rgba(255,230,160,0)");
        ctx.fillStyle = gg;
        $stroke(ctx, "fillRect", x - 320, y - 320, 640, 640);
      }
      ctx.restore();
    });
    ctx.restore();
    if (t > T.peek0 + 0.15 && t < T.peek1 + 0.25) {
      ctx.save();
      ctx.globalAlpha = 1 - lin(t, T.peek1 + 0.05, T.peek1 + 0.25);
      wordV2(ctx, "まもなく開演!", 1400, 470, lin(t, T.peek0 + 0.15, T.peek0 + 0.3), { s: 0.62, fill: "#ffe14a", rot: 0.06, stroke: "#4a0010", beat: Math.sin(t * 16) * 0.02 });
      ctx.restore();
    }
  }
  function v2Rocket(ctx, t) {
    if (!ROCKET) return;
    $sequence(ctx, t, { T: RK2.loop1, exitKind: "whipL", pre: v2RocketPre, fin: v2RocketFin });
  }
  function v2RocketFin(ctx, m, t) {
    const T = RK2;
    finaleV2(ctx, m, t, {
      style: "lower",
      tag: "GIFT",
      tGirl: 0.02,
      tTitle: 0.42,
      girl: { x: 1400, from: "below" },
      // 結尾：轉播字幕條
      bg: (c) => {
        spaceBG(c, t, 0);
        c.save();
        c.globalCompositeOperation = "lighter";
        godRays(c, T.cx, T.cy, 16, "rgba(255,220,140,0.2)", t * 0.35, 1900, 0.42, 16);
        c.restore();
      },
      back: (c, mm, tt, pk) => {
        $part(c, "star", CX, CY, W, H, () => fireworksAt(c, tt, [[T.loop1 + 0.2, 380, 220, 40], [T.loop1 + 0.55, 900, 170, 200], [T.loop1 + 1, 250, 560, 320], [T.loop1 + 1.5, 760, 300, 120], [T.loop1 + 2, 420, 380, 30]]));
        $part(c, "effect", T.cx, T.cy, T.r * 2, T.r * 2, () => {
          c.save();
          c.lineCap = "round";
          for (const [w, col] of [[60, "rgba(255,190,80,0.3)"], [28, "rgba(255,230,150,0.9)"], [10, "#ffffff"]]) {
            c.strokeStyle = col;
            c.lineWidth = w;
            c.beginPath();
            c.arc(T.cx, T.cy, T.r * (1 + pk * 0.03), 0, 7);
            $stroke(c, "stroke");
          }
          c.restore();
          haloRing(c, tt, T.cx, T.cy, T.r * 0.86, 0.8, pk);
        });
        const [rx, ry, ra] = rk2Space(tt);
        rocketV2(c, rx, ry, ra, 240, tt, 1);
      }
    });
  }
  function rocketV2(ctx, x, y, rot, rh, t, flame = 1) {
    $part(ctx, "vehicle", x, y, ROCKET.width * rh / ROCKET.height, rh, () => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      if (flame > 0) rocketFlame(ctx, 0, rh * 0.46, rh * 0.32 * flame, t, 0);
      const rw = ROCKET.width * rh / ROCKET.height;
      $stroke(ctx, "drawImage", ROCKET, -rw / 2, -rh / 2, rw, rh);
      ctx.restore();
    });
  }
  function rocketFlame(ctx, x, y, s, t, rot) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    const f = 1 + Math.sin(t * 60) * 0.12 + R(Math.floor(t * 30), 3) * 0.15;
    for (const [col, w, h] of [["#ff4a2a", 0.42, 1.25], ["#ffb020", 0.3, 0.95], ["#fff6c0", 0.16, 0.6]]) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(-s * w, 0);
      ctx.quadraticCurveTo(-s * w * 0.6, s * h * f * 0.6, 0, s * h * f);
      ctx.quadraticCurveTo(s * w * 0.6, s * h * f * 0.6, s * w, 0);
      ctx.closePath();
      $stroke(ctx, "fill");
    }
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#3a1400";
    ctx.beginPath();
    ctx.moveTo(-s * 0.42, 0);
    ctx.quadraticCurveTo(-s * 0.25, s * 1.25 * f * 0.6, 0, s * 1.25 * f);
    ctx.quadraticCurveTo(s * 0.25, s * 1.25 * f * 0.6, s * 0.42, 0);
    $stroke(ctx, "stroke");
    ctx.restore();
  }
  function spaceBG(ctx, t, warp = 0) {
    const gr = ctx.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, "#0c0830");
    gr.addColorStop(0.6, "#2a1260");
    gr.addColorStop(1, "#5a1f7a");
    ctx.fillStyle = gr;
    $stroke(ctx, "fillRect", -80, -80, W + 160, H + 160);
    const nb = ctx.createRadialGradient(RK2.cx, RK2.cy, 0, RK2.cx, RK2.cy, 1100);
    nb.addColorStop(0, "rgba(255,170,90,0.28)");
    nb.addColorStop(0.5, "rgba(200,80,200,0.14)");
    nb.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = nb;
    $stroke(ctx, "fillRect", -80, -80, W + 160, H + 160);
    for (let i = 0; i < 130; i++) {
      const x = R(i, 1) * W, y = (R(i, 2) * H + warp * (300 + R(i, 5) * 900)) % H, tw = 0.55 + 0.45 * Math.sin(t * (2 + R(i, 4) * 4) + i), s = 1.5 + R(i, 3) * 2.5;
      ctx.fillStyle = `rgba(255,255,240,${0.4 + 0.6 * R(i, 3) * tw})`;
      if (warp > 0.02) $stroke(ctx, "fillRect", x, y, s, s + warp * 60);
      else if (i % 9 === 0) star4(ctx, x, y, 6 + s * 3 * tw, "#fff", 0.9 * tw);
      else $stroke(ctx, "fillRect", x, y, s, s);
    }
  }
  function v2RocketPre(ctx, t) {
    const T = RK2, app = eo(lin(t, 0, 0.3)), cam = sstep(lin(t, T.lift + 0.12, T.space + 0.1)), camY = cam * 2600;
    const pk = decay(t, [[T.ign, 0.4], [T.lift, 1]], 6), rumble = t > T.ign && t < T.space ? 8 + 10 * lin(t, T.ign, T.lift) : 0;
    ctx.save();
    camV2(ctx, 960, 620, 1.02 + pk * 0.03);
    shakeAt(ctx, t, pk * 18 + rumble);
    ctx.save();
    ctx.globalAlpha = app;
    if (t < T.space + 0.12) {
      const gy = 940 + camY;
      $part(ctx, "backdrop", CX, CY, W, H, () => {
        const mixc = (a, b) => a.map((v, i) => Math.round(v + (b[i] - v) * cam)), sky = ctx.createLinearGradient(0, 0, 0, H);
        sky.addColorStop(0, `rgb(${mixc([58, 140, 255], [12, 8, 48])})`);
        sky.addColorStop(0.65, `rgb(${mixc([150, 215, 255], [42, 18, 96])})`);
        sky.addColorStop(1, `rgb(${mixc([255, 244, 200], [90, 31, 122])})`);
        ctx.fillStyle = sky;
        $stroke(ctx, "fillRect", -80, -80, W + 160, H + 160);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        godRays(ctx, 1500, 160 + camY * 0.3, 14, `rgba(255,255,220,${0.12 * (1 - cam)})`, 0.3, 1900, 0.4, 14);
        ctx.restore();
        for (let i = 0; i < 9; i++) cloudV2(ctx, (R(i, 4) * 2200 + t * 14 * (1 + i % 3)) % 2300 - 190, 150 + i * 170 - 900 + camY * (0.35 + i % 3 * 0.3) % 2600, 0.8 + i % 3 * 0.45, 0.95);
        if (gy < H + 400) {
          ctx.fillStyle = "#58b868";
          ctx.beginPath();
          ctx.moveTo(-80, gy - 40);
          ctx.quadraticCurveTo(500, gy - 130, 1e3, gy - 50);
          ctx.quadraticCurveTo(1500, gy - 120, W + 80, gy - 30);
          ctx.lineTo(W + 80, gy + 400);
          ctx.lineTo(-80, gy + 400);
          $stroke(ctx, "fill");
          ctx.fillStyle = "#74d67a";
          $stroke(ctx, "fillRect", -80, gy, W + 160, 500);
          ctx.fillStyle = "#5a5a6e";
          ctx.strokeStyle = "#2a2440";
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.rect(760, gy - 34, 400, 50);
          $stroke(ctx, "fill");
          $stroke(ctx, "stroke");
          ctx.lineWidth = 8;
          ctx.strokeStyle = "#c0392b";
          ctx.beginPath();
          for (let k = 0; k < 6; k++) {
            const y0 = gy - 34 - k * 90;
            ctx.moveTo(1180, y0);
            ctx.lineTo(1260, y0 - 90);
            ctx.moveTo(1260, y0);
            ctx.lineTo(1180, y0 - 90);
          }
          ctx.moveTo(1180, gy - 34);
          ctx.lineTo(1180, gy - 574);
          ctx.moveTo(1260, gy - 34);
          ctx.lineTo(1260, gy - 574);
          $stroke(ctx, "stroke");
        }
      });
      $part(ctx, "confetti", CX, CY, W, H, () => {
        if (t > T.ign) for (let i = 0; i < 34; i++) {
          const l = t - (T.ign + R(i, 5) * 1.3);
          if (l < 0) continue;
          const side = R(i, 6) - 0.5, x = 960 + side * (240 + l * 900), y = gy - 20 - l * 80 * R(i, 7), r = 60 + l * 120, a = Math.max(0, 0.95 - l * 0.3);
          ctx.save();
          ctx.globalAlpha = a;
          ctx.fillStyle = "#cfcbd6";
          ctx.beginPath();
          ctx.arc(x + r * 0.12, y + r * 0.16, r, 0, 7);
          $stroke(ctx, "fill");
          ctx.fillStyle = "#f8f6f2";
          ctx.beginPath();
          ctx.arc(x, y, r * 0.92, 0, 7);
          $stroke(ctx, "fill");
          ctx.restore();
        }
      });
      const u = lin(t, T.lift, T.space), ry = 690 - 300 * sstep(lin(u, 0, 0.7)) - 1500 * ei(lin(u, 0.55, 1));
      $part(ctx, "lights", CX, CY, W, H, () => {
        if (t > T.lift) {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.filter = "blur(14px)";
          const tr = ctx.createLinearGradient(0, ry + 200, 0, ry + 1300);
          tr.addColorStop(0, "rgba(255,220,150,0.7)");
          tr.addColorStop(1, "rgba(255,255,255,0)");
          ctx.fillStyle = tr;
          $stroke(ctx, "fillRect", 900, ry + 200, 120, 1100);
          ctx.restore();
        }
      });
      rocketV2(ctx, 960, ry, Math.sin(t * 40) * 6e-3 * rumble / 8, 560, t, t > T.ign ? t > T.lift ? 1.5 : 0.6 + 0.5 * lin(t, T.ign, T.lift) : 0);
    } else {
      $part(ctx, "backdrop", CX, CY, W, H, () => {
        spaceBG(ctx, t, 1 - eo(lin(t, T.space + 0.1, T.loop0 + 0.2)));
      });
      const u1 = Math.min(1, lin(t, T.loop0, T.loop1));
      $part(ctx, "effect", CX, CY, W, H, () => {
        if (t > T.loop0) {
          ctx.save();
          ctx.lineCap = "round";
          for (const [w, c] of [[60, "rgba(255,190,80,0.3)"], [28, "rgba(255,230,150,0.9)"], [10, "#ffffff"]]) {
            ctx.strokeStyle = c;
            ctx.lineWidth = w;
            ctx.beginPath();
            ctx.arc(T.cx, T.cy, T.r, Math.PI / 2, Math.PI / 2 - u1 * Math.PI * 2 - 1e-4, true);
            $stroke(ctx, "stroke");
          }
          ctx.restore();
        }
      });
      const [rx, ry, ra] = rk2Space(t);
      $part(ctx, "star", rx, ry, 340, 340, () => {
        for (let i = 1; i <= 6; i++) {
          const [gx, gy] = rk2Space(t - i * 0.02);
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          star4(ctx, gx + (R(i, Math.floor(t * 60)) - 0.5) * 30, gy + (R(i + 9, Math.floor(t * 60)) - 0.5) * 30, 40 - i * 5, "#fff2a8", 0.8 - i * 0.1);
          ctx.restore();
        }
      });
      rocketV2(ctx, rx, ry, ra, 300, t, 1.2);
    }
    ctx.restore();
    ctx.restore();
    if (t > T.ign && t < T.lift + 0.05) {
      const n = t < 0.65 ? "3" : t < 0.95 ? "2" : "1", st = t < 0.65 ? 0.35 : t < 0.95 ? 0.65 : 0.95;
      ctx.save();
      ctx.globalAlpha = 1 - lin(t - st, 0.2, 0.3);
      wordV2(ctx, n, 1470, 420, lin(t, st, st + 0.12), { s: 2.4, fill: "#ff3a4a", rot: -0.06, stroke: "#3a0010", box: false });
      ctx.restore();
    }
    if (t >= T.lift && t < T.lift + 0.7) {
      ctx.save();
      ctx.globalAlpha = 1 - lin(t, T.lift + 0.5, T.lift + 0.7);
      wordV2(ctx, "LIFT OFF!!", 500, 330, lin(t, T.lift, T.lift + 0.14), { s: 1.4, fill: "#ffd21a", stroke: "#3a0010", rot: -0.05, box: false });
      ctx.restore();
      v2Flash(ctx, (1 - lin(t, T.lift, T.lift + 0.14)) * 0.5, "#fff3d0");
    }
  }
  function v2Chest(ctx, t) {
    if (!CHEST_BODY) return;
    $sequence(ctx, t, { T: CH_T.open + 0.52, cut: false, exitKind: "slice", pre: v2ChestPre, fin: v2ChestFin });
  }
  function v2ChestFin(ctx, m, t) {
    finaleV2(ctx, m, t, {
      style: "vertical",
      tGirl: 0,
      tTitle: 0.5,
      girl: { x: 1400, from: "below" },
      plate: { x: 840, y: 902 },
      bg: (c) => goldBG(c, t, 1400, 480),
      back: (c, mm) => {
        const g0 = chestV2(c, 0, 0, 740, { measure: true });
        lightPillar(c, 1440, 1170 - g0.bh * 0.6, 740, 0.8);
        $part(c, "lights", CX, CY, W, H, () => {
          c.save();
          c.globalCompositeOperation = "lighter";
          godRays(c, 1400, 600, 16, "rgba(255,240,180,0.2)", t * 0.4, 1900, 0.4, 16);
          c.restore();
        });
        coinsFrom(c, 1440, 1170 - g0.bh * 0.55, t, CH_T.open, CH_T.open + 3.4, 150);
      },
      mid: (c, mm, tt, pk) => {
        c.save();
        c.shadowColor = "rgba(40,10,0,0.5)";
        c.shadowBlur = 40;
        c.shadowOffsetY = 16;
        chestV2(c, 1440, 1170 + pk * 10, 740, { lid: false });
        c.restore();
        sparkleField(c, tt, 16, 1e3, 560, 1800, 1e3, 1);
      }
    });
  }
  function coinsFrom(ctx, x, y, t, t0, t1, n) {
    ctx.save();
    ctx.translate(x - CX, y - (H + 40));
    v2CoinFountain(ctx, t, t0, t1, n);
    ctx.restore();
  }
  function chestV2(ctx, cx, y, bw, o = {}) {
    const sc = bw / CHEST_BODY.width, bh = CHEST_BODY.height * sc, lw = CHEST_LID.width * sc, lh = CHEST_LID.height * sc, seam = -bh + bh * CHEST_GEO.lidDY, lift = o.lift || 0, leak = o.leak || 0, sq = o.sq || 0;
    const size = { bh, lw, lh, seam };
    if (o.measure) return size;
    const height = o.lid === false ? bh : lh + lift - seam;
    $part(ctx, "gift", cx + (o.jx || 0), y - height / 2, bw, height, () => {
      ctx.save();
      ctx.translate(cx + (o.jx || 0), y);
      ctx.rotate(o.rot || 0);
      ctx.scale(1 + sq * 0.06, 1 - sq * 0.06);
      $part(ctx, "lights", 0, seam, bw, 180 + lift, () => {
        if (leak > 0 && o.lid !== false) {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.filter = "blur(12px)";
          ctx.fillStyle = `rgba(255,240,170,${leak})`;
          $stroke(ctx, "fillRect", -bw * 0.46, seam - 16 - lift, bw * 0.92, 22 + lift);
          for (let i = 0; i < 9; i++) {
            const a = -Math.PI / 2 + (i - 4) * 0.17;
            ctx.strokeStyle = `rgba(255,240,180,${0.4 * leak})`;
            ctx.lineWidth = 34;
            ctx.beginPath();
            ctx.moveTo(0, seam - lift);
            ctx.lineTo(Math.cos(a) * 1300 * leak, seam + Math.sin(a) * 1300 * leak);
            $stroke(ctx, "stroke");
          }
          ctx.restore();
        }
      });
      $stroke(ctx, "drawImage", CHEST_BODY, -bw / 2, -bh, bw, bh);
      if (o.lid !== false) $stroke(ctx, "drawImage", CHEST_LID, -lw / 2, seam - lh - lift, lw, lh);
      ctx.restore();
    });
    return size;
  }
  function v2ChestPre(ctx, t) {
    const T = CH_T, app = eo(lin(t, 0, 0.3)), opened = t >= T.open, l = t - T.open, mv = eio(lin(t, T.open + 0.12, T.open + 0.52));
    const bw = mixv(900, 740, mv), cx = mixv(960, 1440, mv), base = mixv(1010, 1170, mv);
    let y = base, jx = 0, rot = 0, lift = 0, leak = 0, zz = 0;
    if (t < T.land) {
      const u = lin(t, T.drop, T.land);
      y = -360 + (base + 360) * u * u;
    }
    const sq = t >= T.land ? Math.exp(-(t - T.land) * 12) * Math.sin((t - T.land) * 40) : 0;
    for (const [rt, p] of [[T.r1, 0.5], [T.r2, 0.75], [T.r3, 1]]) {
      const q = t - rt;
      if (q > 0 && q < 0.35) {
        const k = Math.sin(q / 0.35 * Math.PI);
        y -= 54 * p * k;
        jx += Math.sin(q * 70) * 15 * p;
        rot += Math.sin(q * 50) * 0.05 * p;
        lift += 40 * p * k;
      }
      if (q > 0) {
        leak = Math.max(leak, p * Math.exp(-q * 1.5));
        zz = Math.max(zz, p);
      }
    }
    if (t > T.r3) leak = Math.max(leak, lin(t, T.r3 + 0.2, T.open));
    const pk = decay(t, [[T.land, 0.8], [T.r1, 0.25], [T.r2, 0.4], [T.r3, 0.55], [T.open, 1]], 9);
    ctx.save();
    camV2(ctx, 960, 640, 1.014 + (opened ? (1 - eo(lin(l, 0, 0.3))) * 0.08 : zz * 0.08) + pk * 0.035);
    shakeAt(ctx, t, pk * 26);
    $part(ctx, "backdrop", CX, CY, W, H, () => {
      ctx.save();
      ctx.globalAlpha = app;
      goldBG(ctx, t, mixv(960, 1400, mv), mixv(560, 480, mv), opened ? 0.5 * (1 - eo(lin(l, 0, 0.25))) : 0.5);
      ctx.restore();
    });
    const g0 = chestV2(ctx, 0, 0, bw, { measure: true });
    if (opened) {
      lightPillar(ctx, cx, base - g0.bh * 0.6, bw, Math.min(1, l * 5));
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      godRays(ctx, cx, base - g0.bh * 0.6, 16, `rgba(255,240,180,${0.26 * Math.min(1, l * 3)})`, l * 0.5, 1900, 0.4, 16);
      ctx.restore();
      coinsFrom(ctx, cx, base - g0.bh * 0.55, t, T.open, T.open + 3, 150);
    }
    ctx.save();
    ctx.shadowColor = "rgba(40,10,0,0.5)";
    ctx.shadowBlur = 40;
    ctx.shadowOffsetY = 16;
    chestV2(ctx, cx, y, bw, { lid: !opened, lift, leak, rot, sq, jx });
    ctx.restore();
    if (opened) {
      const ly = base + g0.seam - g0.lh / 2 - 3e3 * l + 2400 * l * l;
      if (ly > -500) {
        ctx.save();
        ctx.translate(960 + l * 500, ly);
        ctx.rotate(l * 9);
        $part(ctx, "gift", 0, 0, g0.lw, g0.lh, () => $stroke(ctx, "drawImage", CHEST_LID, -g0.lw / 2, -g0.lh / 2, g0.lw, g0.lh));
        ctx.restore();
      }
      ringBurst(ctx, 960, base - g0.bh * 0.6, l, { r1: 1500, dur: 0.45 });
    }
    $part(ctx, "confetti", CX, CY, W, H, () => {
      if (t >= T.land && t < T.land + 0.6) for (const sx of [-1, 1]) for (let i = 0; i < 5; i++) {
        const q = (t - T.land) / 0.6;
        ctx.save();
        ctx.globalAlpha = 0.55 * (1 - q);
        ctx.fillStyle = "#fff3d8";
        ctx.beginPath();
        ctx.arc(960 + sx * (bw * 0.46 + q * 300 + i * 40), base - 10 - i * 14 - q * 40, 30 + q * 56 - i * 5, 0, 7);
        $stroke(ctx, "fill");
        ctx.restore();
      }
    });
    ctx.restore();
    if (t > T.r3 + 0.15 && !opened) wordV2(ctx, "開くぞ…!!", 960, 190, lin(t, T.r3 + 0.15, T.r3 + 0.3), { s: 0.78, fill: "#fff2a0", stroke: "#5a3000", beat: Math.sin(t * 30) * 0.03 });
    if (opened) v2Flash(ctx, (1 - lin(l, 0, 0.16)) * 0.8, "#fff6d0");
  }
  function sceneGate(ctx, t) {
    if (!DOOR_TEX || DOOR_TEX.n !== CFG.n) DOOR_TEX = { L: makeDoor(-1), R: makeDoor(1), n: CFG.n };
    const D = CFG.dur, OPEN = 1.55, CLOSE = D - 0.75;
    const dim = eo(lin(t, 0, 0.3)) * (1 - lin(t, D - 0.3, D));
    if (t >= OPEN && t < CLOSE + 0.3) gateMain(ctx, t - OPEN, t);
    else if (t >= CLOSE + 0.3) {
      ctx.fillStyle = `rgba(0,0,0,${0.85 * dim})`;
      $stroke(ctx, "fillRect", 0, 0, W, H);
    } else {
      ctx.fillStyle = `rgba(0,0,0,${0.85 * dim})`;
      $stroke(ctx, "fillRect", 0, 0, W, H);
    }
    let th = 0, slide = 0;
    if (t < 0.6) slide = (1 - ei(lin(t, 0.25, 0.6))) * CX * 1.05;
    else if (t < OPEN) th = 0;
    if (t >= OPEN) th = eo5(lin(t, OPEN, OPEN + 0.42)) * 1.42;
    if (t >= CLOSE) th = 1.42 * (1 - ei(lin(t, CLOSE, CLOSE + 0.3)));
    const doorA = t >= CLOSE + 0.3 ? 1 - lin(t, CLOSE + 0.35, D - 0.02) : 1;
    const beats = [[0.6, 1], [0.9, 0.5], [1.15, 0.7], [1.35, 0.9], [CLOSE + 0.3, 1]];
    const pk = decay(t, beats, 10);
    ctx.save();
    shakeAt(ctx, t, pk * 30);
    if (t > 0.2 && th < 1.41) {
      if (t >= 0.6 && t < OPEN + 0.1) {
        const pulse = 0.4 + decay(t, beats.slice(1, 4), 6) * 1.2 + lin(t, 1.35, OPEN) * 2;
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const gr = ctx.createLinearGradient(CX - 140 * pulse, 0, CX + 140 * pulse, 0);
        gr.addColorStop(0, "rgba(255,220,120,0)");
        gr.addColorStop(0.5, `rgba(255,250,220,${Math.min(1, 0.6 * pulse)})`);
        gr.addColorStop(1, "rgba(255,220,120,0)");
        ctx.fillStyle = gr;
        $stroke(ctx, "fillRect", CX - 300, 0, 600, H);
        ctx.restore();
      }
      $part(ctx, "item", CX, CY, W, H, () => {
        drawDoor(ctx, DOOR_TEX.L, -1, th, -slide, doorA);
        drawDoor(ctx, DOOR_TEX.R, 1, th, slide, doorA);
      });
      if (t >= 0.6 && t < OPEN + 0.05) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const p = decay(t, beats.slice(1, 4), 5) + lin(t, 1.35, OPEN);
        ctx.fillStyle = `rgba(255,250,220,${Math.min(1, 0.5 + p)})`;
        $stroke(ctx, "fillRect", CX - 2 - p * 3, 0, 4 + p * 6, H);
        ctx.restore();
      }
    }
    ctx.restore();
    for (const ts of [0.6, CLOSE + 0.3]) {
      const l = t - ts;
      if (l < 0 || l > 0.6) continue;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < 60; i++) {
        const y = R(i, ts) * H, a = (R(i, 2) < 0.5 ? Math.PI : 0) + (R(i, 3) - 0.5) * 1.2, v = 400 + R(i, 4) * 900;
        const x = CX + Math.cos(a) * v * l, yy = y + Math.sin(a) * v * l + 900 * l * l;
        ctx.strokeStyle = `rgba(255,${200 + R(i, 5) * 55 | 0},120,${1 - l / 0.6})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x, yy);
        ctx.lineTo(x - Math.cos(a) * 30, yy - Math.sin(a) * 30);
        $stroke(ctx, "stroke");
      }
      ctx.restore();
    }
    const ok = lin(t, OPEN - 0.05, OPEN + 0.5);
    if (ok > 0 && ok < 1) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      godRays(ctx, CX, CY, 30, `rgba(255,240,180,${0.5 * (1 - ok)})`, t * 0.5, 2600, 0.5);
      const gr = ctx.createRadialGradient(CX, CY, 0, CX, CY, 400 + ok * 1400);
      gr.addColorStop(0, `rgba(255,255,240,${1 - ok})`);
      gr.addColorStop(1, "rgba(255,230,150,0)");
      ctx.fillStyle = gr;
      $stroke(ctx, "fillRect", 0, 0, W, H);
      ctx.restore();
    }
    if (t >= OPEN) flash(ctx, (1 - lin(t, OPEN, OPEN + 0.14)) * 0.6, "#fff6d0");
    if (t >= D - 0.35) {
      ctx.save();
      ctx.globalCompositeOperation = "destination-out";
      ctx.fillStyle = `rgba(0,0,0,${lin(t, D - 0.35, D - 0.02)})`;
      $stroke(ctx, "fillRect", 0, 0, W, H);
      ctx.restore();
    }
  }
  function drawDoor(ctx, tex, side, th, slide = 0, alpha = 1) {
    const n = 64, DW = tex.width, f = 1700;
    ctx.save();
    ctx.globalAlpha = alpha;
    for (let i = 0; i < n; i++) {
      const u0 = i / n, u1 = (i + 1) / n, um = (u0 + u1) / 2;
      const proj = (u) => {
        const xw = -CX + u * CX * Math.cos(th), z = u * CX * Math.sin(th);
        const s2 = f / (f - z);
        return [CX + (side < 0 ? xw : -xw) * s2, s2];
      };
      const [X0] = proj(u0), [X1] = proj(u1), [, s] = proj(um);
      const sx = side < 0 ? u0 * DW : DW - u1 * DW;
      const x0 = Math.min(X0, X1) + slide, wd = Math.abs(X1 - X0) + 1.2;
      $stroke(ctx, "drawImage", tex, sx, 0, DW / n + 0.5, H, x0, CY - H * s / 2, wd, H * s);
      const sh = Math.sin(th) * um * 0.55;
      if (sh > 0.01) {
        ctx.fillStyle = `rgba(0,0,0,${sh})`;
        $stroke(ctx, "fillRect", x0, CY - H * s / 2, wd, H * s);
      }
    }
    ctx.restore();
  }
  function gateMain(ctx, m, t) {
    const pal = PAL.gold, chars = splitTitle(CFG.title);
    const hits = [[0, 1]];
    chars.forEach((c, i) => hits.push([0.35 + i * 0.1, 0.55]));
    for (let b = 1.2; b < 3.4; b += 0.4) hits.push([b, 0.3]);
    const pk = decay(m, hits, 13);
    ctx.save();
    ctx.translate(CX, CY);
    ctx.scale(1 + pk * 0.04, 1 + pk * 0.04);
    ctx.translate(-CX, -CY);
    shakeAt(ctx, t, 4 + pk * 22);
    $part(ctx, "backdrop", CX, CY, W, H, () => {
      const bg = ctx.createRadialGradient(1250, 200, 0, 1250, 200, 1700);
      bg.addColorStop(0, "#fffbe6");
      bg.addColorStop(0.15, "#ffe27a");
      bg.addColorStop(0.45, "#d08a00");
      bg.addColorStop(0.8, "#5a2a00");
      bg.addColorStop(1, "#1a0a00");
      ctx.fillStyle = bg;
      $stroke(ctx, "fillRect", -60, -60, W + 120, H + 120);
    });
    $part(ctx, "lights", CX, CY, W, H, () => {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      godRays(ctx, 1250, -300, 22, "rgba(255,240,170,0.13)", 1.1 + Math.sin(m * 0.8) * 0.12, 2600, 0.4);
      const sp = ctx.createLinearGradient(1250, 0, 1250, H);
      sp.addColorStop(0, "rgba(255,250,210,0.8)");
      sp.addColorStop(1, "rgba(255,220,120,0.12)");
      ctx.fillStyle = sp;
      ctx.beginPath();
      ctx.moveTo(1120, -60);
      ctx.lineTo(1380, -60);
      ctx.lineTo(1700, H + 60);
      ctx.lineTo(800, H + 60);
      $stroke(ctx, "fill");
      const fl = ctx.createRadialGradient(1250, 1010, 0, 1250, 1010, 520);
      fl.addColorStop(0, "rgba(255,250,220,0.6)");
      fl.addColorStop(1, "rgba(255,220,120,0)");
      ctx.fillStyle = fl;
      ctx.save();
      ctx.translate(0, 1010);
      ctx.scale(1, 0.22);
      ctx.translate(0, -1010);
      $stroke(ctx, "fillRect", 600, 400, 1300, 1300);
      ctx.restore();
      ctx.restore();
    });
    if (m > 0.1) $part(ctx, "figure", 1250, 520, 850, 1040, () => {
      const gk = lin(m, 0.1, 0.5);
      if (gk > 0) girlAt(ctx, 1250, 840 + (1 - eo5(gk)) * 700, 1720 + pk * 30, t);
    });
    const n = chars.length, step = Math.min(200, 960 / n), y0 = CY - step * (n - 1) / 2;
    if (m > 0.35) $part(ctx, "heading", 300, CY, 270, 975, () => {
      if (isLatinTitle()) heroTitle(ctx, t, 300, CY, lin(m, 0.35, 0.53), { maxW: 900, rot: -Math.PI / 2, pk });
      else chars.forEach((c, i) => {
        const k = lin(m, 0.35 + i * 0.1, 0.5 + i * 0.1);
        if (k <= 0) return;
        const s = k < 1 ? 2.6 - 1.65 * eback(k, 1.5) : 0.95 + decay(m, [[0.35 + i * 0.1, 1]], 10) * 0.06;
        glyph(ctx, t, c, 300 + (i % 2 ? 14 : -14), y0 + i * step, s * (c.length > 1 ? 0.9 : 1), i % 2 ? 0.05 : -0.05, pal, 12, ["#5a3000", "#7a4200"]);
      });
    });
    $part(ctx, "effect", CX, CY, W, H, () => {
      for (let i = 0; i < n; i++) coins(ctx, m - 0.35 - i * 0.1 + T_HIT);
    });
    subLine(ctx, t, eo(lin(m, 0.95, 1.15)), 1300, 955, 1);
    if (m > 1.05) $part(ctx, "pet", 690, 900, 380, 380, () => {
      mascotAt2(ctx, t, lin(m, 1.05, 1.35), 690, 900, 380);
    });
    ctx.restore();
    $part(ctx, "confetti", CX, CY, W, H, () => {
      confetti(ctx, m, 0.05, 170, ["#ffe27a", "#fff6c0", "#ffb21a", "#ffffff", "#ff5a5a"], 3);
    });
    $part(ctx, "rim", CX, CY, W, H, () => {
      ledFrameHue(ctx, t, (i) => 38 + (i * 7 + t * 80) % 20);
    });
    if (m >= 0.35) flash(ctx, (1 - lin(m, 0.35, 0.45)) * 0.3, "#fff3b0");
  }
  function girlAt(ctx, gx, gy, gh, t, outline = true, alpha = 1) {
    if (!GIRL) return;
    if (outline) neonOutline(ctx, GIRL_SIL, gx, gy, gh, t, 0.03);
    drawImg(ctx, GIRL, gx, gy, gh, 0.03, alpha);
  }
  function makeDoor(side) {
    const DW = CX, c = mk(DW, H), x = c.getContext("2d"), ex = side < 0 ? DW : 0;
    let gr = x.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, "#6a4200");
    gr.addColorStop(0.18, "#e0aa28");
    gr.addColorStop(0.5, "#fff0a0");
    gr.addColorStop(0.82, "#c88e12");
    gr.addColorStop(1, "#5a3800");
    x.fillStyle = gr;
    $stroke(x, "fillRect", 0, 0, DW, H);
    gr = x.createLinearGradient(0, 0, DW, 0);
    gr.addColorStop(0, "rgba(0,0,0,0.25)");
    gr.addColorStop(0.5, "rgba(255,255,255,0.12)");
    gr.addColorStop(1, "rgba(0,0,0,0.25)");
    x.fillStyle = gr;
    $stroke(x, "fillRect", 0, 0, DW, H);
    const bevel = (rx, ry, rw, rh, d = 10) => {
      x.lineWidth = d;
      x.strokeStyle = "rgba(60,30,0,0.65)";
      x.beginPath();
      x.moveTo(rx, ry + rh);
      x.lineTo(rx, ry);
      x.lineTo(rx + rw, ry);
      $stroke(x, "stroke");
      x.strokeStyle = "rgba(255,250,210,0.8)";
      x.beginPath();
      x.moveTo(rx + rw, ry);
      x.lineTo(rx + rw, ry + rh);
      x.lineTo(rx, ry + rh);
      $stroke(x, "stroke");
    };
    bevel(26, 26, DW - 52, H - 52, 12);
    for (const [py, ph] of [[110, 330], [640, 330]]) {
      bevel(90, py, DW - 180, ph, 10);
      x.save();
      x.beginPath();
      x.rect(100, py + 10, DW - 200, ph - 20);
      x.clip();
      x.strokeStyle = "rgba(120,70,0,0.35)";
      x.lineWidth = 3;
      for (let k = -10; k < 20; k++) {
        x.beginPath();
        x.moveTo(100 + k * 70, py);
        x.lineTo(100 + k * 70 + ph, py + ph);
        x.moveTo(100 + k * 70 + ph, py);
        x.lineTo(100 + k * 70, py + ph);
        $stroke(x, "stroke");
      }
      x.restore();
    }
    for (let i = 0; i < 15; i++) for (const sx of [56, DW - 56]) {
      const sy = 70 + i * 67;
      const sg = x.createRadialGradient(sx - 4, sy - 4, 1, sx, sy, 14);
      sg.addColorStop(0, "#fffbe0");
      sg.addColorStop(1, "#8a5a00");
      x.fillStyle = sg;
      x.beginPath();
      x.arc(sx, sy, 12, 0, 7);
      $stroke(x, "fill");
    }
    const eg = x.createRadialGradient(ex, CY - 40, 20, ex, CY, 230);
    eg.addColorStop(0, "#ff5a5a");
    eg.addColorStop(0.7, "#a0001e");
    eg.addColorStop(1, "#4a0010");
    x.fillStyle = eg;
    x.beginPath();
    x.arc(ex, CY, 220, 0, 7);
    $stroke(x, "fill");
    x.lineWidth = 22;
    x.strokeStyle = "#ffe27a";
    $stroke(x, "stroke");
    x.lineWidth = 6;
    x.strokeStyle = "#7a4a00";
    x.beginPath();
    x.arc(ex, CY, 186, 0, 7);
    $stroke(x, "stroke");
    x.font = "220px 'Dela Gothic One'";
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.lineJoin = "round";
    x.strokeStyle = "#3a1a00";
    x.lineWidth = 26;
    $stroke(x, "strokeText", String(CFG.n), ex, CY + 8);
    const tg = x.createLinearGradient(0, CY - 90, 0, CY + 90);
    tg.addColorStop(0, "#fffbe0");
    tg.addColorStop(0.5, "#ffc21a");
    tg.addColorStop(1, "#c76a00");
    x.fillStyle = tg;
    $stroke(x, "fillText", String(CFG.n), ex, CY + 8);
    gr = x.createLinearGradient(side < 0 ? DW - 30 : 0, 0, side < 0 ? DW : 30, 0);
    gr.addColorStop(0, side < 0 ? "rgba(0,0,0,0)" : "rgba(40,20,0,0.7)");
    gr.addColorStop(1, side < 0 ? "rgba(40,20,0,0.7)" : "rgba(0,0,0,0)");
    x.fillStyle = gr;
    $stroke(x, "fillRect", side < 0 ? DW - 30 : 0, 0, 30, H);
    return c;
  }
  function xg10t_d2(ctx, t) {
    const T = XG10T.d2, C = XG10T_C.d2, D = T.dur, app = eo(lin(t, 0, 0.35)), out = ei(lin(t, T.out, D - 0.05)), po = xg10t_pose2(t);
    const pk = decay(t, [[T.land, 1], [T.hop, 0.35], [T.pop, 0.8]], 10), glow = 0.85 * xg10t_after(t, T.pop, 1, 1.8) + 0.4 * xg10t_after(t, T.end, 1, 2.2) + (t > T.pop ? 0.12 + 0.05 * Math.sin(t * 2.4) : 0);
    ctx.save();
    ctx.globalAlpha = 1 - out * 0.6;
    ctx.translate(0, out * 600);
    ctx.save();
    shakeAt(ctx, t, pk * 9);
    $part(ctx, "backdrop", CX, 800, W, 560, () => {
      ctx.save();
      ctx.globalAlpha *= app;
      const hz = ctx.createLinearGradient(0, 520, 0, H);
      hz.addColorStop(0, "rgba(12,18,60,0)");
      hz.addColorStop(0.55, "rgba(14,22,72,0.55)");
      hz.addColorStop(1, "rgba(10,14,50,0.82)");
      ctx.fillStyle = hz;
      $stroke(ctx, "fillRect", -80, 520, W + 160, H - 440);
      $stroke(ctx, "drawImage", xg10t_bank(), 0, H - 200 + (1 - app) * 80, W, 260);
      ctx.restore();
    });
    xg10t_snowLocal(ctx, t, -20, 470, W + 20, 1080, 38, app);
    const ck = lin(t, T.card0, T.card0 + 0.5);
    if (ck > 0) {
      const cc = xg10t_card(C.w, C.h), e = eo5(ck), cx = mixv(po.x + 60, C.x, e), sc = mixv(0.3, 1, e);
      ctx.save();
      ctx.globalAlpha *= Math.min(1, ck * 4);
      ctx.translate(cx, C.y + Math.sin(t * 1.3) * 3);
      ctx.rotate(-0.012 + (1 - e) * 0.1);
      ctx.scale(sc, sc);
      $part(ctx, "plate", 0, 0, C.w, C.h, () => $stroke(ctx, "drawImage", cc, -cc.width / 2, -cc.height / 2));
      xg10t_cardBody(ctx, t, C, { reveal: msgLen() * lin(t, T.type0, T.type1), tk: lin(t, T.type0, T.type0 + 0.5), amt: lin(t, T.pop, T.pop + 0.3), box: ck >= 1 && t >= T.type1 && out <= 0, max: 40 });
      ctx.restore();
      const q = t - T.pop;
      if (q >= 0 && q < 0.5) {
        const ax = C.x + C.w / 2 - 46 - C.w * 0.1, ay = C.y - C.h / 2 + 52;
        $part(ctx, "effect", ax, ay, 520, 160, () => {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.globalAlpha = 1 - q / 0.5;
          $stroke(ctx, "drawImage", tintDot("#fff6d0"), ax - 260, ay - 80, 520, 160);
          ctx.restore();
        });
        ringBurst(ctx, ax, ay, q, { r0: 60, r1: 300, sq: 0.4, dur: 0.45, col: "rgba(255,236,170,0.9)", w: 18, rot: 0 });
      }
    }
    xg10t_pill(ctx, C.x - C.w / 2 + 8, C.y - C.h / 2 - 34, lin(t, T.card0 + 0.3, T.card0 + 0.5), 640);
    if (t >= T.fall) {
      xg10t_shadow(ctx, po.x, po.gy, po.r, -po.dy);
      $part(ctx, "effect", po.x, po.cy, po.r * 3, po.r * 3, () => {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = 0.3 + glow * 0.45;
        ctx.translate(po.x, po.gy + 12);
        ctx.scale(1, 0.2);
        $stroke(ctx, "drawImage", tintDot("#cfeeff"), -po.r * 1.5, -po.r * 1.5, po.r * 3, po.r * 3);
        ctx.restore();
      });
      $part(ctx, "effect", po.x, po.cy, po.r * 3, po.r * 3, () => {
        if (t > T.pop - 0.1) {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.globalAlpha = 0.6 * xg10t_after(t, T.pop, 1, 1.2) + 0.15;
          ctx.translate(po.x, po.cy);
          ctx.rotate(t * 0.2);
          const rc = xg10_rays(), rs = po.r / 300 * 0.85;
          $stroke(ctx, "drawImage", rc, -800 * rs, -800 * rs, 1600 * rs, 1600 * rs);
          ctx.restore();
        }
      });
      if (t < T.land) $part(ctx, "intro", po.x, po.cy, po.r * 2.2, po.r * 3, () => {
        const v = lin(t, T.fall, T.land);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.lineCap = "round";
        for (let i = 0; i < 10; i++) {
          const sx = po.x + (R(i, 951) * 2 - 1) * po.r * 1.1, len = 100 + R(i, 952) * 200, y0 = po.cy - po.r * (0.2 + R(i, 953) * 0.8) - (t * 2200 + R(i, 954) * 700) % 700;
          ctx.globalAlpha = v * (0.25 + R(i, 955) * 0.3);
          ctx.strokeStyle = "#d8ecff";
          ctx.lineWidth = 2 + R(i, 956) * 3;
          ctx.beginPath();
          ctx.moveTo(sx, y0);
          ctx.lineTo(sx, y0 - len);
          $stroke(ctx, "stroke");
        }
        ctx.restore();
      });
      xg10t_globe(ctx, t, { ...po, glow, lit: lin(t, T.land, T.land + 1), p: XG10T_P.d2(t), E: xg10t_E("d2", t), ph: 0.7 });
      xg10t_puffs(ctx, t, po.x, po.gy, po.r, [[T.land, 1], [T.hop, 0.45]]);
    }
    if (t >= T.pop) {
      ringBurst(ctx, po.x, po.cy, t - T.pop, { r0: po.r * 0.95, r1: 520, sq: 0.8, dur: 0.5, col: "rgba(210,240,255,0.95)", w: 30, rot: 0 });
      xg10t_sparks(ctx, t, T.pop, po.x, po.cy, 40, 300, 900, 1.1);
    }
    xg10t_flakes(ctx, t, T.pop, po.x, po.cy - po.r * 0.3, { n: 20, d0: 220, d1: 560, s0: 26, s1: 90, up: true, life: 2.6 });
    xg10t_twinkle(ctx, t, T.end, po.x, po.cy, po.r, 8);
    ctx.restore();
    if (t >= T.pop && t < T.pop + 0.12) $part(ctx, "effect", CX, CY, W, H, () => flash(ctx, (1 - (t - T.pop) / 0.12) * 0.12, "#eef8ff"));
    ctx.restore();
  }
  function xg10t_twinkle(ctx, t, t0, cx, cy, r, n) {
    const q = t - t0;
    if (q < 0) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    $part(ctx, "star", cx, cy, r * 3, r * 3, () => {
      for (let i = 0; i < n; i++) {
        const ph = (q * (0.8 + R(i, 961) * 0.6) + R(i, 962)) % 1, sa = Math.sin(ph * Math.PI) * Math.min(1, q * 4), a = R(i, 963) * 6.283, d = r * (1.05 + R(i, 964) * 0.35);
        star4(ctx, cx + Math.cos(a) * d, cy + Math.sin(a) * d, (6 + sa * 16) * r / 150, i % 2 ? "#ffffff" : "#fff2b0", sa * 0.9);
      }
    });
    ctx.restore();
  }
  function xg10t_pill(ctx, x, y, k, maxW) {
    if (k <= 0) return;
    const s = k < 1 ? eback(k, 2.2) : 1, font = titleFont(CFG.title).replace("200px", "54px");
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.035);
    ctx.scale(s, s);
    ctx.font = font;
    const tw = Math.min(maxW, ctx.measureText(CFG.title).width), w = tw + 96, h = 76;
    $part(ctx, "badge", w / 2, 0, w, h, () => {
      const bg = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
      bg.addColorStop(0, "#2a4ea8");
      bg.addColorStop(1, "#122a6a");
      ctx.save();
      ctx.shadowColor = "rgba(10,20,60,0.5)";
      ctx.shadowBlur = 16;
      ctx.shadowOffsetY = 6;
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.roundRect(0, -h / 2, w, h, h / 2);
      $stroke(ctx, "fill");
      ctx.restore();
      ctx.strokeStyle = "#f3d27a";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(0, -h / 2, w, h, h / 2);
      $stroke(ctx, "stroke");
      ctx.save();
      ctx.translate(40, 0);
      ctx.rotate(t0Spin(k));
      $stroke(ctx, "drawImage", xg10_flake(0), -26, -26, 52, 52);
      ctx.restore();
    });
    $part(ctx, "heading", 72 + tw / 2, 3, Math.max(1, tw), h * 0.7, () => {
      fitText(ctx, CFG.title, 72, 3, maxW, font, "#ffffff", "#0a1a4a", 8, "left");
      if (k >= 1) dbgBox(ctx, "text", "title", 0, -h / 2, w, h / 2);
    });
    ctx.restore();
  }
  function xg10t_cardBody(ctx, t, C, o) {
    const w = C.w, h = C.h, top = -h / 2 + 50, lx = -w / 2 + 92, nameW = o.tag ? w - 140 : w * 0.5 - 70;
    $part(ctx, "byline", lx + nameW / 2, top, nameW, 44, () => {
      fitText(ctx, LX("from", P.name), lx, top, nameW, nwFont(34), "#6a2a40", null, 0, "left");
      if (o.box) dbgBox(ctx, "text", "name", lx, top - 22, lx + nameW, top + 22);
    });
    const ak = o.amt ?? 1;
    if (ak > 0 && !o.tag) $part(ctx, "amount", w / 2 - 46 - w * 0.18, top + 2, w * 0.36, 56, () => {
      ctx.save();
      ctx.translate(w / 2 - 46, top + 2);
      const s = ak < 1 ? eback(ak, 2.4) : 1;
      ctx.scale(s, s);
      const gg = ctx.createLinearGradient(0, -26, 0, 26);
      gg.addColorStop(0, "#fff6c8");
      gg.addColorStop(0.45, "#ffd44a");
      gg.addColorStop(1, "#e89418");
      fitText(ctx, P.amountText, 0, 0, w * 0.36, "50px 'Dela Gothic One', 'Noto Sans TC'", gg, "#5a2a06", 10, "right");
      ctx.restore();
      if (ak >= 1 && o.box) dbgBox(ctx, "text", "amount", w / 2 - 46 - w * 0.36, top - 28, w / 2 - 46, top + 28);
    });
    $part(ctx, "rim", 0, top + 36, w - 80, 8, () => {
      ctx.save();
      ctx.strokeStyle = "rgba(190,140,60,0.55)";
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 7]);
      ctx.beginPath();
      ctx.moveTo(-w / 2 + 40, top + 36);
      ctx.lineTo(w / 2 - 40, top + 36);
      $stroke(ctx, "stroke");
      ctx.restore();
    });
    const my0 = top + 44, my1 = h / 2 - (o.tag ? 50 : 28), my = (my0 + my1) / 2, mh = my1 - my0, mw = w - 96;
    $part(ctx, "message", 0, my, mw, mh, () => {
      if (P.msg) drawMsg(ctx, P.msg, 0, my, mw, mh, { max: o.max ?? 40, min: 17, weight: 700, fam: XG10T_HAND, fill: XG10T_INK, reveal: o.reveal, box: o.box });
      else {
        const a = clamp(o.tk ?? 1);
        ctx.save();
        ctx.globalAlpha *= a;
        fitText(ctx, LX("thanks"), 0, my, mw, cyFont(Math.min(56, mh * 0.6)), XG10T_INK, null, 0, "center");
        ctx.restore();
        if (o.box && a >= 1) dbgBoxC(ctx, "text", "msg", 0, my, mw, Math.min(56, mh * 0.6) * 1.2);
      }
    });
  }
  function xg10t_snowLocal(ctx, t, x0, y0, x1, y1, n, a) {
    if (a <= 0) return;
    const dot = glowDot(), hh = y1 - y0;
    ctx.save();
    $part(ctx, "snow", (x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, hh, () => {
      for (let i = 0; i < n; i++) {
        const d = R(i, 971), sp = 28 + d * 50, q = (t * sp + R(i, 972) * hh) % hh, y = y0 + q, x = x0 + R(i, 973) * (x1 - x0) + Math.sin(t * (0.6 + d) + i) * 16, s = 3 + d * d * 9;
        ctx.globalAlpha = a * (0.4 + 0.5 * d) * Math.min(1, q / 60, (hh - q) / 60);
        $stroke(ctx, "drawImage", dot, x - s, y - s, s * 2, s * 2);
      }
    });
    ctx.restore();
  }
  function xg10t_bank() {
    if (xg10t_bankC) return xg10t_bankC;
    const c = mk(W, 260), x = c.getContext("2d");
    const layer = (y0, amp, f, ph, c0, c1) => {
      const gr = x.createLinearGradient(0, y0 - amp, 0, 260);
      gr.addColorStop(0, c0);
      gr.addColorStop(1, c1);
      x.fillStyle = gr;
      x.beginPath();
      x.moveTo(0, 260);
      for (let i = 0; i <= 64; i++) {
        const u = i / 64;
        x.lineTo(u * W, y0 - amp * (0.5 + 0.5 * Math.sin(u * f + ph)) - amp * 0.4 * Math.sin(u * f * 2.3 + ph * 2));
      }
      x.lineTo(W, 260);
      $stroke(x, "fill");
    };
    x.filter = "blur(2px)";
    layer(120, 60, 7, 1, "rgba(170,190,240,0.75)", "rgba(90,110,180,0.9)");
    layer(170, 50, 9, 3, "rgba(225,235,255,0.95)", "rgba(150,170,225,1)");
    x.filter = "none";
    for (let i = 0; i < 90; i++) {
      x.globalAlpha = 0.4 + R(i, 981) * 0.5;
      star4(x, R(i, 982) * W, 150 + R(i, 983) * 100, 2 + R(i, 984) * 5, "#ffffff");
    }
    return xg10t_bankC = c;
  }
  function xt9t_d2(ctx, t) {
    const T = XT9T_T.d2, D = T.dur, L = XT9T_D2, off = xt9t_d2off(t), up = 1 - eo5(lin(t, 0, 0.35)), out = ei(lin(t, D - 0.5, D - 0.05));
    const top = T.top, spark = t < T.light0 ? -1e9 : mixv(-40, 1990, lin(t, T.light0, top)), onAt = (px) => T.light0 + (top - T.light0) * (px + 40) / 2030;
    const pk = decay(t, [[top, 1], [top + 0.4, 0.3]], 8), bt = t > top ? beatK(t, top, T.beat * 3) : 0, ch = t > top + 0.2;
    const phiC = xt9t_swing("d2c", D, (q) => -xt9t_d2off(q), 6.2, 2.4, 9e-4)(t), phiT = xt9t_swing("d2t", D, (q) => -xt9t_d2off(q), 7.6, 2.6, 1e-3)(t);
    ctx.save();
    ctx.translate(0, (up + out) * 560);
    $part(ctx, "backdrop", CX, 790, W, 580, () => {
      const hz = ctx.createLinearGradient(0, 500, 0, H);
      hz.addColorStop(0, "rgba(8,10,34,0)");
      hz.addColorStop(0.35, "rgba(8,10,34,0.5)");
      hz.addColorStop(1, "rgba(8,10,34,0.8)");
      ctx.fillStyle = hz;
      $stroke(ctx, "fillRect", -80, 500, W + 160, H - 420);
    });
    const warm = t > T.light0 ? 0.25 * lin(t, T.light0, top) + 0.25 * lin(t, top, top + 0.3) + 0.25 * pk : 0;
    if (warm > 0) $part(ctx, "effect", CX, L.y, W, 500, () => {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = clamp(warm);
      ctx.translate(960, 860);
      ctx.scale(1, 0.32);
      $stroke(ctx, "drawImage", tintDot("#ffb05a"), -1100, -1100, 2200, 2200);
      ctx.restore();
    });
    if (t > top) ringBurst(ctx, 960, L.y + 20, t - top, { r0: 100, r1: 1200, sq: 0.12, w: 14, dur: 0.6, rot: 0, col: "rgba(255,220,150,0.5)" });
    ctx.save();
    ctx.translate(-off, 0);
    const Wr = xt9t_wire(), lit = (px) => t >= onAt(px) ? 1 : 0;
    const cardLit = eo(lin(t, onAt(L.card.x - L.card.w / 2 + 80), onAt(L.card.x - L.card.w / 2 + 80) + 0.3)), tagLit = eo(lin(t, top, top + 0.22));
    const C = L.card, CC = xt9t_card(C.w, C.h), dx = Math.sin(phiC) * C.l, dy = (1 - Math.cos(phiC)) * C.l, cx = C.x + dx, cy = C.y + dy;
    const G = L.tag, TG = xt9t_tag();
    $part(ctx, "ribbon", (cx + G.x) / 2 - C.w / 4, L.y + 40, G.x - cx + C.w / 2, 160, () => {
      ctx.strokeStyle = "#b8862e";
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      for (const d of [-1, 1]) {
        const ex = cx + d * (C.w / 2 - 34), ey = cy - C.h / 2 + 34, hx = C.x + d * (C.w / 2 - 34);
        ctx.beginPath();
        ctx.moveTo(ex, ey);
        ctx.lineTo(hx, xt9t_wy(hx) + 2);
        $stroke(ctx, "stroke");
      }
      ctx.beginPath();
      ctx.moveTo(G.x, xt9t_wy(G.x) + 2);
      ctx.lineTo(G.x + Math.sin(phiT) * (G.l + 22), xt9t_wy(G.x) + Math.cos(phiT) * (G.l + 22));
      $stroke(ctx, "stroke");
    });
    $part(ctx, "accent", CX + off, Wr.oy + Wr.c.height / 2, W, Wr.c.height, () => $stroke(ctx, "drawImage", Wr.c, Wr.x0, Wr.oy));
    ctx.save();
    ctx.translate(cx, cy);
    const s = 1 + pk * 0.015 + bt * 6e-3;
    ctx.scale(s, s);
    xt9t_plate(ctx, C, CC, cardLit);
    if (cardLit > 0) {
      ctx.save();
      ctx.globalAlpha *= cardLit;
      xt9t_cardText(ctx, t, CC, { nameF: 44, type0: T.type0, type1: T.type1, my: 14, mw: C.w - 200, mh: C.h - 106, max: 44, min: 20, done: off < 1 && out <= 0 && t > top + 0.3 && Math.abs(phiC) < 0.05 });
      ctx.restore();
    }
    ctx.restore();
    ctx.save();
    ctx.translate(G.x, xt9t_wy(G.x) + 2);
    ctx.rotate(-phiT);
    ctx.translate(0, G.l + G.h / 2);
    const ts = 1 + 0.08 * decay(t, [[top, 1]], 6);
    ctx.scale(ts, ts);
    xt9t_plate(ctx, G, TG, tagLit, "item");
    if (tagLit > 0) {
      xt9t_amount(ctx, 0, 12, "70px 'Dela Gothic One', 'Noto Sans TC'", G.w - 70, lin(t, top - 0.02, top + 0.22), off < 1 && out <= 0 && t > top + 0.3 && Math.abs(phiT) < 0.05);
    }
    ctx.restore();
    if (t >= T.light0) $part(ctx, "lights", CX + off, L.y, W, 130, () => {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (const [px, py, col, i] of Wr.bulbs) {
        const sx = px - off;
        if (sx < -60 || sx > W + 60) continue;
        const d = t - onAt(px);
        if (d < 0) continue;
        const pop = Math.exp(-d * 5), chase = ch ? 0.55 + 0.45 * Math.pow(0.5 + 0.5 * Math.sin(t * 5 - i * 0.7), 2) : 0.85 + 0.15 * Math.sin(t * 3.1 + i * 1.7);
        xt9t_bulb(ctx, px, py, col, clamp(d / 0.05) * Math.min(1.6, chase + pop * 0.8 + pk * 0.7), 40 + pop * 30 + pk * 24);
      }
      if (spark > -100 && t < top + 0.05) {
        const sy = xt9t_wy(spark) + 4, fl = 1 + 0.2 * Math.sin(t * 40);
        for (let k = 10; k >= 1; k--) {
          const px = spark - k * 18;
          ctx.globalAlpha = 0.35 * (1 - k / 11);
          $stroke(ctx, "drawImage", tintDot("#ffd36e"), px - 18, xt9t_wy(px) - 14, 36, 36);
        }
        ctx.globalAlpha = 0.9;
        $stroke(ctx, "drawImage", tintDot("#ffe2a0"), spark - 60 * fl, sy - 60 * fl, 120 * fl, 120 * fl);
        ctx.globalAlpha = 1;
        star4(ctx, spark, sy, 24 * fl, "#ffffff", 0.95);
      }
      ctx.restore();
    });
    if (t > T.light0 && t < top + 0.6) for (let k = 0; k < 14; k++) {
      const px = -40 + 2030 * k / 13, d = t - onAt(px);
      if (d > 0 && d < 0.6) xt9t_sparks(ctx, px, xt9t_wy(px) + 12, d, 5, 2010 + k * 7, 30, 110, 9, 0.6);
    }
    if (t > top) for (let k = 0; k < 6; k++) xt9t_sparks(ctx, 160 + k * 320, xt9t_wy(160 + k * 320) + 12, t - top - k * 0.03, 10, 2050 + k * 13, 80, 260, 14, 1);
    ctx.restore();
    xt9t_pill(ctx, L.title[0], L.title[1], lin(t, T.pull - 0.1, T.pull + 0.12), { maxW: 640, s: 1 + bt * 0.03 + pk * 0.04 });
    if (t > top) for (const [i, a, b, c, d] of [[0, 20, 560, 320, 1040], [1, 1340, 860, 1900, 1040], [2, 340, 520, 1900, 640]]) sparkleField(ctx, t * 0.8 + i * 0.37, 4 + i, a, b, c, d, 0.55, ["#fff", "#ffe6a8"]);
    xt9t_snow(ctx, t, 40, 2101, -20, 480, W + 40, 600, 2.2, 46, 0.6, "#f2f5ff");
    ctx.restore();
  }
  function xt9t_pill(ctx, x, y, k, o = {}) {
    if (k <= 0) return;
    const s = (k < 1 ? eback(k, 2.2) : 1) * (o.s ?? 1), font = titleFont(CFG.title).replace("200px", (o.px ?? 58) + "px");
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(o.rot ?? -0.04);
    ctx.scale(s, s);
    ctx.font = font;
    const tw = Math.min(o.maxW ?? 600, ctx.measureText(CFG.title).width), hh = (o.px ?? 58) * 0.72;
    $part(ctx, "badge", tw / 2 + 13, 0, tw + 70, hh * 2, () => {
      const rg = ctx.createLinearGradient(0, -hh, 0, hh);
      rg.addColorStop(0, "#f04a60");
      rg.addColorStop(0.55, "#c8223e");
      rg.addColorStop(1, "#8e1430");
      ctx.save();
      ctx.shadowColor = "rgba(30,0,10,0.5)";
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 6;
      ctx.beginPath();
      ctx.roundRect(-22, -hh, tw + 70, hh * 2, 18);
      ctx.fillStyle = rg;
      $stroke(ctx, "fill");
      ctx.restore();
      ctx.strokeStyle = "#ffd98e";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(-22, -hh, tw + 70, hh * 2, 18);
      $stroke(ctx, "stroke");
      ctx.strokeStyle = "rgba(255,217,142,0.5)";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.roundRect(-14, -hh + 8, tw + 54, hh * 2 - 16, 12);
      $stroke(ctx, "stroke");
      ctx.setLineDash([]);
      xt9t_holly(ctx, tw + 44, -hh + 2, 0.62, true);
    });
    $part(ctx, "heading", 4 + tw / 2, 3, Math.max(1, tw), hh * 1.5, () => {
      fitText(ctx, CFG.title, 4, 3, o.maxW ?? 600, font, "#fff7e2", "#5a0418", 9, "left");
      if (k >= 1) dbgBox(ctx, "text", "title", -22, -hh, tw + 48, hh);
    });
    ctx.restore();
  }
  function xt9t_tag() {
    if (xt9t_tagC) return xt9t_tagC;
    const { w, h } = XT9T_D2.tag, pad = 40, c = mk(w + pad * 2, h + pad * 2), x = c.getContext("2d");
    x.translate(pad + w / 2, pad + h / 2);
    const shape = () => {
      x.beginPath();
      x.moveTo(-w / 2 + 40, -h / 2);
      x.lineTo(w / 2 - 40, -h / 2);
      x.lineTo(w / 2, -h / 2 + 40);
      x.lineTo(w / 2, h / 2 - 16);
      x.quadraticCurveTo(w / 2, h / 2, w / 2 - 16, h / 2);
      x.lineTo(-w / 2 + 16, h / 2);
      x.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - 16);
      x.lineTo(-w / 2, -h / 2 + 40);
      x.closePath();
    };
    x.save();
    x.shadowColor = "rgba(20,0,8,0.55)";
    x.shadowBlur = 20;
    x.shadowOffsetY = 10;
    shape();
    const g2 = x.createLinearGradient(0, -h / 2, 0, h / 2);
    g2.addColorStop(0, "#e03c52");
    g2.addColorStop(0.6, "#b01c36");
    g2.addColorStop(1, "#7c0e26");
    x.fillStyle = g2;
    $stroke(x, "fill");
    x.restore();
    x.strokeStyle = "#ffd98e";
    x.lineWidth = 4;
    shape();
    $stroke(x, "stroke");
    x.save();
    x.translate(0, 0);
    x.scale((w - 22) / w, (h - 22) / h);
    x.strokeStyle = "rgba(255,217,142,0.5)";
    x.lineWidth = 1.6;
    x.setLineDash([5, 5]);
    shape();
    $stroke(x, "stroke");
    x.restore();
    x.fillStyle = "#c79744";
    x.beginPath();
    x.arc(0, -h / 2 + 22, 10, 0, 7);
    $stroke(x, "fill");
    x.fillStyle = "#3a0a14";
    x.beginPath();
    x.arc(0, -h / 2 + 22, 4.5, 0, 7);
    $stroke(x, "fill");
    xt9t_holly(x, -w / 2 + 34, -h / 2 + 30, 0.6, false);
    return xt9t_tagC = { c, dark: xt9t_darken(c, "rgba(14,20,52,0.78)"), pad };
  }
  function xt9t_wire() {
    if (xt9t_wireC) return xt9t_wireC;
    const x0 = -2420, c = mk(4440, 140), x = c.getContext("2d"), oy = XT9T_D2.y - 50, bulbs = [];
    x.lineCap = "round";
    for (const [col, lw] of [["rgba(30,34,26,0.85)", 4], ["rgba(120,130,90,0.55)", 1.6]]) {
      x.strokeStyle = col;
      x.lineWidth = lw;
      x.beginPath();
      for (let px = -2400; px <= 2010; px += 10) {
        const py = xt9t_wy(px) - oy;
        if (px === -2400) x.moveTo(px - x0, py);
        else x.lineTo(px - x0, py);
      }
      $stroke(x, "stroke");
    }
    const pts = [];
    for (let px = -2400; px <= 2010; px += 7) {
      const a = Math.atan2(xt9t_wy(px + 4) - xt9t_wy(px - 4), 8) + (px % 14 ? 0 : Math.PI);
      pts.push([px - x0, xt9t_wy(px) - oy, a, 20, true, px]);
    }
    xt9t_needles(x, pts);
    let i = 0;
    for (let px = -2380; px <= 1980; px += 46) {
      const py = xt9t_wy(px) + 16;
      bulbs.push([px, py, XT9T_COLS[i % 5], i]);
      xt9t_glass(x, px - x0, py - oy, 1.5);
      i++;
    }
    return xt9t_wireC = { c, x0, oy, bulbs };
  }
  function xt9t_needles(x, pts) {
    const layers = [["#14352a", 1.15, 3.6], ["#1f4d37", 1, 3.2], ["#2f6e4a", 0.82, 2.8], ["#4e9466", 0.6, 2.4], ["#86c494", 0.3, 2]];
    x.lineCap = "round";
    layers.forEach(([col, lk, lw], li) => {
      x.strokeStyle = col;
      x.lineWidth = lw;
      x.beginPath();
      for (const [px, py, ang, size, under, seed] of pts) for (const side of [-1, 1]) for (let k = 0; k < 2; k++) {
        const down = Math.sin(ang + side * 1) > 0.35, a = ang + side * (0.7 + k * 0.38 + (R(seed + k * 5 + side, 1971 + li) - 0.5) * 0.3);
        let l = size * lk * (0.75 + R(seed + k + side * 3, 1972 + li) * 0.5);
        if (down && !under) l *= 0.5;
        const o = li >= 3 ? l * 0.55 : 0;
        x.moveTo(px + Math.cos(a) * o, py + Math.sin(a) * o);
        x.lineTo(px + Math.cos(a) * (o + l), py + Math.sin(a) * (o + l));
      }
      $stroke(x, "stroke");
    });
  }
  function v2Xs8tD2(ctx, t) {
    const T = XS8T_2, M = XS8T_M2, B = XS8T_BN, n = msgLen() || 6, out = ei(lin(t, T.out, T.dur - 0.05)), app = eo(lin(t, 0, 0.4));
    ctx.save();
    ctx.translate(0, out * 1200);
    $part(ctx, "backdrop", CX, CY, W, H, () => {
      ctx.save();
      ctx.globalAlpha *= app;
      const hz = ctx.createLinearGradient(0, 600, 0, H);
      hz.addColorStop(0, "rgba(12,14,50,0)");
      hz.addColorStop(1, "rgba(12,14,50,0.72)");
      ctx.fillStyle = hz;
      $stroke(ctx, "fillRect", -80, 600, W + 160, H - 520);
      const hc = xs8t_haze();
      $stroke(ctx, "drawImage", hc, M.x - 600, M.y - 500);
      ctx.restore();
    });
    $part(ctx, "star", M.x, M.y, 860, 560, () => xs8t_twinkleIn(ctx, t, 14, M.x - 460, M.y - 300, M.x + 400, M.y + 260, app, 7));
    const pulse = decay(t, [[T.pass, 0.8], [T.amt, 0.4], [T.hey, 0.6]], 3) + 0.08 * Math.sin(t * 1.7);
    $part(ctx, "item", M.x, M.y, M.r * 2, M.r * 2, () => {
      xs8t_moonAt(ctx, M, lin(t, 0, 0.45), pulse);
      if (t >= T.pass - 0.05 && t < T.pass + 0.8) {
        const q = lin(t, T.pass - 0.05, T.pass + 0.8);
        star4(ctx, M.x - 30, M.y - 8, 40 + 110 * eo(q), "#fffaf0", Math.sin(q * Math.PI) * 0.9);
      }
    });
    const Sb = xs8t_aim(xs8t_d2back, t);
    if (Sb) {
      xs8t_dust(ctx, t, (te) => xs8t_aim(xs8t_d2back, te), T.back, T.back + 1.3, { n: 30, dt: 0.03, life: 0.8 });
      xs8t_teamAt(ctx, Sb, clamp(Math.min(t - T.back, T.back + 1.3 - t) * 4));
    }
    if (t >= T.hey - 0.05 && t < T.hey + 0.6) $part(ctx, "effect", M.x, M.y, M.r * 2, M.r * 2, () => {
      const q = lin(t, T.hey - 0.05, T.hey + 0.6);
      star4(ctx, M.x + 20, M.y + 20, 30 + 80 * eo(q), "#fff6dc", Math.sin(q * Math.PI));
    });
    $part(ctx, "snow", CX, 800, W, 560, () => xs8t_snowIn(ctx, t, 34, 0, 520, W, 1080, app * 0.9, 20));
    const front = xs8t_d2front(t), L = B.x - B.w / 2 - 80, Rr = B.x + B.w / 2 + 80, bk = decay(t, [[T.done, 1], [T.amt, 0.7]], 9), bn = xs8t_banner();
    if (front < Rr) {
      ctx.save();
      const s = 1 + bk * 0.012;
      ctx.translate(B.x, B.y);
      ctx.scale(s, s);
      ctx.translate(-B.x, -B.y);
      $part(ctx, "plate", B.x, B.y, B.w, B.h, () => {
        ctx.save();
        ctx.beginPath();
        ctx.rect(Math.max(L, front), B.y - B.h, Rr - Math.max(L, front), B.h * 2);
        ctx.clip();
        $stroke(ctx, "drawImage", bn, B.x - bn.width / 2, B.y - bn.height / 2);
        ctx.restore();
        if (front > L && front < Rr) xs8t_glow(ctx, "#ffd890", front, B.y, 140, B.h * 1.5, 0.9);
      });
      const ok = t >= T.type1, rev = n * lin(t, T.type0, T.type1);
      if (t >= T.done) {
        $part(ctx, "message", B.x - 40, B.y + 24, B.w - 220, B.h - 92, () => xs8t_msg(ctx, B.x - 40, B.y + 24, B.w - 220, B.h - 92, rev, ok, { max: 42, min: 20, fill: "#fdf6e6", glow: "rgba(150,170,255,0.55)", glowB: 10 }));
        xs8t_ribbon(ctx, 800, B.y - B.h / 2 + 2, 0.7 * (t < T.done + 0.3 ? eback(lin(t, T.done, T.done + 0.3), 1.8) : 1), 880, t > T.done + 0.3);
      }
      ctx.restore();
      if (t >= T.done) for (const [gx, gy, gh, v, d] of [[B.x - B.w / 2 + 34, B.y + B.h / 2 + 10, 96, 1, 0], [B.x + B.w / 2 - 28, B.y + B.h / 2 + 12, 112, 2, 0.08]]) {
        const img = xs8t_gift(v), k = lin(t, T.done + d, T.done + d + 0.35);
        if (!img || k <= 0) continue;
        const s2 = eback(k, 2.4), w = gh * img.width / img.height, hop = Math.abs(Math.sin((t - T.done) * 3 + d * 9)) * 4 * lin(t, T.amt, T.amt + 0.3);
        $part(ctx, "gift", gx, gy - hop - gh * s2 / 2, w * s2, gh * s2, () => {
          xs8t_glow(ctx, "#ffd890", gx, gy - gh * 0.5, gh * 1.6, gh * 1.6, 0.3);
          ctx.save();
          ctx.translate(gx, gy - hop);
          ctx.rotate(d ? 0.1 : -0.12);
          ctx.scale(s2, s2);
          $stroke(ctx, "drawImage", img, -w / 2, -gh, w, gh);
          ctx.restore();
        });
      }
      if (t >= T.done && t < T.done + 0.6) {
        $part(ctx, "accent", B.x, B.y, B.w, B.h, () => {
          const q = eio(lin(t, T.done, T.done + 0.6)), sx = mixv(B.x - B.w / 2 - 200, B.x + B.w / 2 + 200, q);
          ctx.save();
          ctx.beginPath();
          ctx.roundRect(B.x - B.w / 2 + 9, B.y - B.h / 2 + 9, B.w - 18, B.h - 18, 23);
          ctx.clip();
          ctx.globalCompositeOperation = "lighter";
          const gr = ctx.createLinearGradient(sx - 160, 0, sx + 160, 0);
          gr.addColorStop(0, "rgba(255,230,170,0)");
          gr.addColorStop(0.5, "rgba(255,236,190,0.38)");
          gr.addColorStop(1, "rgba(255,230,170,0)");
          ctx.fillStyle = gr;
          ctx.transform(1, 0, -0.35, 1, 0.35 * B.y, 0);
          $stroke(ctx, "fillRect", sx - 160, B.y - B.h, 320, B.h * 2);
          ctx.restore();
        });
      }
    }
    if (t >= 0.18 && t <= 1.75 + 1.2) $part(ctx, "confetti", CX, 520, W, 820, () => xs8t_d2rain(ctx, t));
    const S = xs8t_aim(xs8t_d2raw, t);
    if (S) {
      xs8t_dust(ctx, t, (te) => xs8t_aim(xs8t_d2raw, te), 0.2, 1.75, { n: 50, life: 0.7, a: 0.6 });
      xs8t_teamAt(ctx, S, 1);
    }
    xs8t_tag(ctx, t, 330, 666, lin(t, T.done + 0.1, T.done + 0.3), { px: 50, maxW: 420 });
    xs8t_amount(ctx, t, 1400, B.y - B.h / 2 + 4, T.amt, { s: 0.5, maxW: 430, gw: 640, gh: 180, ring: 380, shards: 24, depth: 7, beat: bk * 0.03 });
    if (t >= T.amt && t <= T.amt + 1.4) $part(ctx, "flakes", 1400, B.y - B.h / 2 + 4, 560, 240, () => {
      ctx.save();
      const q = t - T.amt, cr = xs8t_crystal();
      for (let i = 0; i < 10; i++) {
        const a = R(i, 1351) * 6.283, v = 300 + R(i, 1352) * 400, k = (1 - Math.exp(-q * 3)) / 3, s = (20 + R(i, 1353) * 22) * (1 - q / 1.6);
        ctx.globalAlpha = Math.pow(1 - q / 1.4, 1.2);
        ctx.save();
        ctx.translate(1400 + Math.cos(a) * v * k * 1.4, B.y - B.h / 2 + Math.sin(a) * v * k * 0.7 + q * q * 60);
        ctx.rotate(q * 3 * (i % 2 ? 1 : -1));
        $stroke(ctx, "drawImage", cr, -s / 2, -s / 2, s, s);
        ctx.restore();
      }
      ctx.restore();
    });
    ctx.restore();
  }
  function xs8t_tag(ctx, t, x, y, k, o = {}) {
    if (k <= 0) return;
    const px = o.px ?? 56, font = titleFont(CFG.title).replace("200px", `${px}px`), s = (k < 1 ? eback(k, 2.2) : 1) * (o.s ?? 1);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(o.rot ?? -0.04);
    ctx.scale(s, s);
    ctx.font = font;
    const tw0 = ctx.measureText(CFG.title).width, f = Math.min(1, (o.maxW ?? 600) / tw0), tw = tw0 * f, h = px * 1.5, x0 = -28, x1 = tw + 92;
    $part(ctx, "badge", (x0 + x1) / 2, 0, x1 - x0, h, () => {
      const band = () => {
        ctx.beginPath();
        ctx.moveTo(x0, -h / 2);
        ctx.lineTo(x1, -h / 2);
        ctx.lineTo(x1 - 16, 0);
        ctx.lineTo(x1, h / 2);
        ctx.lineTo(x0, h / 2);
        ctx.quadraticCurveTo(x0 - 14, 0, x0, -h / 2);
        ctx.closePath();
      };
      ctx.save();
      ctx.shadowColor = "rgba(30,0,16,0.5)";
      ctx.shadowBlur = 16;
      ctx.shadowOffsetY = 6;
      let gr = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
      gr.addColorStop(0, "#f05a74");
      gr.addColorStop(0.5, "#c42a4c");
      gr.addColorStop(1, "#8a1634");
      band();
      ctx.fillStyle = gr;
      $stroke(ctx, "fill");
      ctx.restore();
      ctx.save();
      band();
      ctx.clip();
      gr = ctx.createLinearGradient(0, -h / 2, 0, 0);
      gr.addColorStop(0, "rgba(255,255,255,0.35)");
      gr.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = gr;
      $stroke(ctx, "fillRect", x0 - 20, -h / 2, x1 - x0 + 40, h / 2);
      ctx.restore();
      band();
      ctx.strokeStyle = "#ffd98c";
      ctx.lineWidth = 4;
      $stroke(ctx, "stroke");
      ctx.setLineDash([1, 8]);
      ctx.lineCap = "round";
      ctx.strokeStyle = "rgba(255,236,190,0.75)";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(x0 + 8, -h / 2 + 9);
      ctx.lineTo(x1 - 8, -h / 2 + 9);
      ctx.moveTo(x0 + 8, h / 2 - 9);
      ctx.lineTo(x1 - 8, h / 2 - 9);
      $stroke(ctx, "stroke");
      ctx.setLineDash([]);
      const sp = 0.75 + 0.25 * Math.sin(t * 5);
      star4(ctx, 12, 0, 22 * sp + 6, "#ffe7a0", 1);
      xs8t_glow(ctx, "#ffd890", 12, 0, 70, 70, 0.5);
    });
    $part(ctx, "heading", 46 + tw / 2, 2, Math.max(1, tw), px * f, () => {
      ctx.save();
      ctx.translate(46, 2);
      ctx.scale(f, f);
      ctx.font = font;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.lineJoin = "round";
      ctx.strokeStyle = "#5a0a22";
      ctx.lineWidth = 9;
      $stroke(ctx, "strokeText", CFG.title, 0, 0);
      const gr = ctx.createLinearGradient(0, -px / 2, 0, px / 2);
      gr.addColorStop(0, "#fffaf0");
      gr.addColorStop(0.55, "#fff0c8");
      gr.addColorStop(1, "#ffd27a");
      ctx.fillStyle = gr;
      $stroke(ctx, "fillText", CFG.title, 0, 0);
      ctx.restore();
      if (k >= 1) dbgBox(ctx, "text", "title", x0, -h / 2, x1, h / 2);
    });
    ctx.restore();
  }
  function xs8t_d2rain(ctx, t) {
    const dt = 0.012, base = Math.floor(t / dt), top = XS8T_BN.y - XS8T_BN.h / 2, L = XS8T_BN.x - XS8T_BN.w / 2, Rr = XS8T_BN.x + XS8T_BN.w / 2;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let k = 0; k < 120; k++) {
      const id = base - k, te = id * dt, age = t - te;
      if (age < 0 || age > 1.2) continue;
      const S0 = xs8t_d2raw(te);
      if (!S0) continue;
      const S = xs8t_aim(xs8t_d2raw, te);
      const [ex, ey] = xs8t_off(S, -300 + R(id, 1341) * 60, 90 + R(id, 1342) * 16);
      if (ex < L - 20 || ex > Rr + 20) continue;
      const fall = (top - ey) / XS8T_FALL, x = ex + (R(id, 1343) - 0.5) * 50 + Math.sin(age * 5 + id) * 8, y0 = ey + fall * age, sz = 4 + R(id, 1344) * 9;
      if (y0 < top) {
        ctx.globalAlpha = 0.85;
        $stroke(ctx, "drawImage", tintDot(id % 5 ? "#ffd88a" : "#ffffff"), x - sz, y0 - sz, sz * 2, sz * 2);
        if (id % 6 === 0) star4(ctx, x, y0, sz * 1.6, "#fff3c4", 0.9);
        continue;
      }
      const q = (age - XS8T_FALL) / 0.6;
      if (q > 1) continue;
      ctx.globalAlpha = (1 - q) * 0.9;
      $stroke(ctx, "drawImage", tintDot("#ffe3a0"), x - sz * 1.4, top - sz * 1.4 + q * 6, sz * 2.8, sz * 2.8);
      if (id % 3 === 0) star4(ctx, x, top + q * 6, sz * 2 * (1 - q), "#ffffff", 1 - q);
    }
    ctx.restore();
  }
  function xs8t_banner() {
    const B = XS8T_BN, pad = 80;
    return xs8t_cv("banner", B.w + pad * 2, B.h + pad * 2, (x) => {
      x.translate(pad, pad);
      const w = B.w, h = B.h, rr = 30;
      x.save();
      x.shadowColor = "rgba(4,4,24,0.6)";
      x.shadowBlur = 40;
      x.shadowOffsetY = 14;
      let gr = x.createLinearGradient(0, 0, w, h);
      gr.addColorStop(0, "#fff2c8");
      gr.addColorStop(0.3, "#e3ae58");
      gr.addColorStop(0.55, "#fff0c6");
      gr.addColorStop(0.8, "#d69c48");
      gr.addColorStop(1, "#f6d58e");
      x.fillStyle = gr;
      x.beginPath();
      x.roundRect(0, 0, w, h, rr);
      $stroke(x, "fill");
      x.restore();
      gr = x.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, "#1c2668");
      gr.addColorStop(0.6, "#141c52");
      gr.addColorStop(1, "#0e143e");
      x.fillStyle = gr;
      x.beginPath();
      x.roundRect(9, 9, w - 18, h - 18, rr - 7);
      $stroke(x, "fill");
      x.save();
      x.beginPath();
      x.roundRect(9, 9, w - 18, h - 18, rr - 7);
      x.clip();
      x.globalCompositeOperation = "lighter";
      for (let i = 0; i < 9; i++) {
        const s = 160 + R(i, 1311) * 200;
        x.globalAlpha = 0.07;
        $stroke(x, "drawImage", tintDot(i % 2 ? "#8f9cff" : "#d9b8ff"), R(i, 1312) * w - s, R(i, 1313) * h - s * 0.5, s * 2, s);
      }
      x.globalCompositeOperation = "source-over";
      for (let i = 0; i < 150; i++) {
        const s = R(i, 1321);
        x.globalAlpha = 0.18 + s * 0.5;
        x.fillStyle = s > 0.9 ? "#ffe9b8" : "#ffffff";
        x.beginPath();
        x.arc(14 + R(i, 1322) * (w - 28), 14 + R(i, 1323) * (h - 28), 0.6 + s * s * 1.5, 0, 7);
        $stroke(x, "fill");
      }
      x.globalAlpha = 1;
      gr = x.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, "rgba(255,255,255,0.12)");
      gr.addColorStop(0.2, "rgba(255,255,255,0)");
      x.fillStyle = gr;
      $stroke(x, "fillRect", 0, 0, w, h);
      x.restore();
      x.strokeStyle = "rgba(255,216,140,0.7)";
      x.lineWidth = 2.5;
      x.lineCap = "round";
      x.setLineDash([1, 9]);
      x.beginPath();
      x.roundRect(24, 24, w - 48, h - 48, rr - 14);
      $stroke(x, "stroke");
      x.setLineDash([]);
      for (let i = 0; i < 58; i++) {
        const px = 6 + i * (w - 12) / 57 + (R(i, 1331) - 0.5) * 10, r = 9 + R(i, 1332) * 10 + 6 * Math.sin(i * 0.37) ** 2, py = 4 + (R(i, 1333) - 0.5) * 4;
        const g2 = x.createRadialGradient(px + r * 0.3, py - r * 0.4, 1, px, py, r);
        g2.addColorStop(0, "#ffffff");
        g2.addColorStop(0.7, "#eef1ff");
        g2.addColorStop(1, "#bcc4ea");
        x.fillStyle = g2;
        x.beginPath();
        x.arc(px, py, r, Math.PI, 0);
        x.quadraticCurveTo(px + r * 0.6, py + r * 0.5, px, py + r * 0.45);
        x.quadraticCurveTo(px - r * 0.6, py + r * 0.5, px - r, py);
        $stroke(x, "fill");
      }
      xs8t_holly(x, 30, h - 30, 0.3, 0.8);
      xs8t_holly(x, w - 34, h - 32, -0.5, 0.9);
    });
  }
  function xs8t_snowIn(ctx, t, n, x0, y0, x1, y1, a, seed = 0) {
    if (a <= 0) return;
    const w = x1 - x0, h = y1 - y0;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < n; i++) {
      const v = 40 + R(i, 1101 + seed) * 50, x = x0 + (R(i, 1102 + seed) * w + Math.sin(t * 1.1 + i) * 22 + t * 12) % w, q = (R(i, 1103 + seed) * h + t * v) % h / h, y = y0 + q * h, s = 3 + R(i, 1104 + seed) * 6;
      ctx.globalAlpha = a * Math.sin(q * Math.PI) * (0.5 + R(i, 1105 + seed) * 0.4);
      $stroke(ctx, "drawImage", tintDot("#f4f7ff"), x - s, y - s, s * 2, s * 2);
    }
    ctx.restore();
  }
  function xs8t_haze() {
    return xs8t_cv("haze", 1200, 1e3, (x) => {
      const gr = x.createRadialGradient(600, 500, 30, 600, 500, 560);
      gr.addColorStop(0, "rgba(14,20,64,0.72)");
      gr.addColorStop(0.55, "rgba(12,16,56,0.42)");
      gr.addColorStop(1, "rgba(10,12,48,0)");
      x.fillStyle = gr;
      x.save();
      x.translate(600, 500);
      x.scale(1, 0.84);
      x.translate(-600, -500);
      $stroke(x, "fillRect", 0, 0, 1200, 1e3);
      x.restore();
      for (let i = 0; i < 90; i++) {
        const a = R(i, 1301) * 6.283, d = Math.sqrt(R(i, 1302)) * 470, s = R(i, 1303);
        x.globalAlpha = (0.25 + s * 0.6) * (1 - d / 520);
        x.fillStyle = s > 0.9 ? "#fff1d0" : "#ffffff";
        x.beginPath();
        x.arc(600 + Math.cos(a) * d, 500 + Math.sin(a) * d * 0.8, 0.7 + s * s * 1.6, 0, 7);
        $stroke(x, "fill");
      }
    });
  }
  function v2Extra(ctx, t) {
    if (!NEWS_PAPER) return;
    $sequence(ctx, t, { T: NW2.move, cut: false, exitKind: "smear", pre: v2ExtraPre, fin: v2ExtraFin });
  }
  function v2ExtraFin(ctx, m, t) {
    finaleV2(ctx, m, t, {
      lay: "R",
      tGirl: 0.12,
      tTitle: 0.5,
      girl: { x: 1320 },
      title: { x: 1210, y: 735, maxW: 1180, rot: -0.04 },
      plate: { x: 1230, y: 945, sc: 0.8 },
      bg: (c, mm) => {
        const e = eo5(lin(mm, 0, 0.45));
        redBG(c, t, mixv(960, 1320, e), mixv(540, 420, e), mixv(0.34, 0.22, e));
        halftone(c, 0, 0, W, H, "rgba(255,220,200,0.12)", t);
      },
      back: (c) => newsFlyV2(c, t),
      mid: (c, mm) => {
        const e = eo5(lin(mm, 0, 0.45));
        newsMainV2(c, t, mixv(960, 440, e), 540 + Math.sin(t * 1.6) * 5, 1 - 0.1 * e, -0.07 * e + Math.sin(t * 1.2) * 8e-3);
      },
      front: (c, mm) => wordV2(c, LX("extra"), 1610, 175, lin(mm, 0.3, 0.44), { piece: "accent", s: 0.82, maxW: 430, big: 2.6, fill: "#ffd21a", rot: 0.06, stroke: "#4a0010" })
    });
  }
  function newsMainV2(ctx, t, x, y, sc, rot) {
    const PH = NW2.PH, PW = PH * NEWS_PAPER.width / NEWS_PAPER.height;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(sc, sc);
    $part(ctx, "item", 0, 0, PW, PH, () => {
      ctx.shadowColor = "rgba(0,0,0,0.5)";
      ctx.shadowBlur = 46;
      ctx.shadowOffsetY = 20;
      ctx.fillStyle = "#000";
      $stroke(ctx, "fillRect", -PW / 2 + 6, -PH / 2 + 6, PW - 12, PH - 12);
      ctx.shadowColor = "transparent";
      drawPaper(ctx, PW, PH, t, t >= NW2.land ? t - NW2.land : -1);
    });
    ctx.restore();
  }
  function drawPaper(ctx, PW, PH, t, l) {
    const G = NEWS_GEO, X = (u) => -PW / 2 + u * PW, Y = (v) => -PH / 2 + v * PH;
    $stroke(ctx, "drawImage", NEWS_PAPER, -PW / 2, -PH / 2, PW, PH);
    const [px0, py0, px1, py1] = G.photo, rx = X(px0), ry = Y(py0), rw = (px1 - px0) * PW, rh = (py1 - py0) * PH;
    ctx.save();
    ctx.beginPath();
    ctx.rect(rx, ry, rw, rh);
    ctx.clip();
    ctx.fillStyle = "#f6efe2";
    $stroke(ctx, "fillRect", rx, ry, rw, rh);
    $part(ctx, "figure", rx + rw / 2, ry + rh / 2, rw, rh, () => {
      if (l >= 0.05 && GIRL) {
        const gh = rh * 2.3, gw = GIRL.width * gh / GIRL.height;
        $stroke(ctx, "drawImage", GIRL, rx + rw / 2 - FACE.x * gw, ry + rh * 0.4 - FACE.y * gh, gw, gh);
        if (l < 0.25) {
          ctx.fillStyle = `rgba(255,255,255,${1 - l / 0.25})`;
          $stroke(ctx, "fillRect", rx, ry, rw, rh);
        }
      }
    });
    ctx.restore();
    $part(ctx, "rim", rx + rw / 2, ry + rh / 2, rw, rh, () => {
      ctx.strokeStyle = "#2a2420";
      ctx.lineWidth = Math.max(3, PW * 6e-3);
      $stroke(ctx, "strokeRect", rx, ry, rw, rh);
    });
    if (l < 0) return;
    const [bx0, by0, bx1, by1] = G.banner, hk = lin(l, 0.15, 0.3);
    if (hk > 0) {
      ctx.save();
      $part(ctx, "plate", X((bx0 + bx1) / 2), Y((by0 + by1) / 2), (bx1 - bx0) * PW, (by1 - by0) * PH, () => {
        ctx.fillStyle = "#1a1414";
        $stroke(ctx, "fillRect", X(bx0), Y(by0), (bx1 - bx0) * PW, (by1 - by0) * PH);
      });
      const fs = (by1 - by0) * PH * 0.7, s = hk < 1 ? 1.6 - 0.6 * eback(hk, 1.5) : 1;
      ctx.translate(X((bx0 + bx1) / 2), Y((by0 + by1) / 2));
      ctx.scale(s, s);
      ctx.font = `${fs}px 'Dela Gothic One', 'Noto Sans TC'`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#fff";
      const tw = ctx.measureText(CFG.title).width, sc = Math.min(1, (bx1 - bx0) * PW * 0.92 / tw);
      ctx.scale(sc, sc);
      $part(ctx, "heading", 0, fs * 0.05, Math.max(1, tw), fs * 1.1, () => $stroke(ctx, "fillText", CFG.title, 0, fs * 0.05));
      ctx.restore();
    }
    const sk = lin(l, 0.35, 0.47);
    if (sk > 0) {
      const [sx, sy, sr] = G.stamp, s = sk < 1 ? 2.4 - 1.4 * sk : 1;
      ctx.save();
      ctx.translate(X(sx), Y(sy));
      ctx.rotate(-0.18);
      ctx.scale(s, s);
      ctx.globalAlpha = Math.min(1, sk * 2);
      $part(ctx, "badge", 0, 0, sr * PW * 1.84, sr * PW * 1.84, () => {
        ctx.fillStyle = "#d0142c";
        ctx.beginPath();
        ctx.arc(0, 0, sr * PW * 0.92, 0, 7);
        $stroke(ctx, "fill");
        ctx.font = `900 ${sr * PW * 0.62}px 'Noto Sans TC'`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#fff6e8";
        $stroke(ctx, "fillText", LX("ex1"), 0, -sr * PW * 0.33, sr * PW * 1.5);
        $stroke(ctx, "fillText", LX("ex2"), 0, sr * PW * 0.36, sr * PW * 1.5);
      });
      ctx.restore();
    }
    const nk = eo(lin(l, 0.55, 0.8));
    if (nk > 0) {
      const by = Y(G.band), bh = PH * 0.06;
      ctx.save();
      $part(ctx, "ribbon", X(0.03) + PW * 0.47 * nk, by, PW * 0.94 * nk, bh, () => {
        ctx.fillStyle = "#c8102e";
        $stroke(ctx, "fillRect", X(0.03), by - bh / 2, PW * 0.94 * nk, bh);
      });
      ctx.beginPath();
      ctx.rect(X(0.03), by - bh / 2, PW * 0.94 * nk, bh);
      ctx.clip();
      ctx.font = `900 ${bh * 0.56}px 'Noto Sans TC'`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#fff";
      const txt = nameLine();
      countedByline(ctx, txt, ctx.measureText(txt).width, bh * 0.6, () => $stroke(ctx, "fillText", txt, 0, by + 2), by + 2);
      ctx.restore();
    }
  }
  function newsFlyV2(ctx, t) {
    $part(ctx, "confetti", CX, CY, W, H, () => {
      for (let i = 0; i < 14; i++) {
        const st = NW2.land + R(i, 1) * 3.2, q = (t - st) / 1.7;
        if (q < 0 || q > 1) continue;
        const ph = 190 + R(i, 2) * 170, pw = ph * NEWS_PAPER.width / NEWS_PAPER.height, x = -220 + (W + 440) * q * (0.7 + R(i, 3) * 0.6), y = 100 + R(i, 4) * 880 - Math.sin(q * 3) * 90;
        ctx.save();
        ctx.globalAlpha = 0.85;
        ctx.translate(R(i, 5) > 0.5 ? x : W - x, y);
        ctx.rotate(q * (R(i, 6) - 0.5) * 9);
        $stroke(ctx, "drawImage", newsSmall(), -pw / 2, -ph / 2, pw, ph);
        ctx.restore();
      }
    });
  }
  function newsSmall() {
    if (_newsSmall) return _newsSmall;
    const w = 300, h = Math.round(w * NEWS_PAPER.height / NEWS_PAPER.width), c = mk(w, h), x = c.getContext("2d"), [a, b, cc, d] = NEWS_GEO.photo;
    x.fillStyle = "#e9e0cf";
    $stroke(x, "fillRect", a * w, b * h, (cc - a) * w, (d - b) * h);
    $stroke(x, "drawImage", NEWS_PAPER, 0, 0, w, h);
    _newsSmall = c;
    return c;
  }
  function redBG(ctx, t, cx, cy, dark = 0.15) {
    ctx.save();
    ctx.translate(-40, -30);
    ctx.scale(1.045, 1.06);
    palBG(ctx, t, PAL.red, cx, cy);
    ctx.restore();
    if (dark > 0) {
      ctx.fillStyle = `rgba(30,0,8,${dark})`;
      $stroke(ctx, "fillRect", -80, -80, W + 160, H + 160);
    }
  }
  function v2ExtraPre(ctx, t) {
    const T = NW2, app = eo(lin(t, 0, 0.25)), k = eo(lin(t, 0.15, T.land)), pk = decay(t, [[T.land, 1], [T.land + 0.35, 0.5]], 10);
    ctx.save();
    camV2(ctx, CX, CY, 1.014 + pk * 0.05);
    shakeAt(ctx, t, pk * 26);
    $part(ctx, "backdrop", CX, CY, W, H, () => {
      ctx.save();
      ctx.globalAlpha = app;
      redBG(ctx, t, 960, 540, 0.34);
      if (t > T.land) halftone(ctx, 0, 0, W, H, "rgba(255,220,200,0.12)", t);
      ctx.restore();
    });
    if (t > T.land) newsFlyV2(ctx, t);
    $part(ctx, "effect", CX, CY, W, H, () => {
      if (t < T.land) {
        ctx.save();
        ctx.globalAlpha = 0.5 * k;
        speedLines(ctx, 960, 540, 70, 300 + 400 * k, "rgba(255,255,255,0.7)", Math.floor(t * 30), 0, 1);
        ctx.restore();
      }
    });
    newsMainV2(ctx, t, 960, 540 + Math.sin(t * 1.6) * 5, 0.04 + 0.96 * k, (1 - k) * Math.PI * 7);
    ringBurst(ctx, 960, 540, t - T.land, { r1: 1500, dur: 0.45 });
    ctx.restore();
    if (t >= T.land) v2Flash(ctx, (1 - lin(t, T.land, T.land + 0.12)) * 0.55, "#fff");
  }
  function v2Versus(ctx, t) {
    $sequence(ctx, t, { T: VS2.win, exitKind: "whipR", pre: v2VersusPre, fin: v2VersusFin });
  }
  function v2VersusFin(ctx, m, t) {
    finaleV2(ctx, m, t, {
      style: "manga",
      mascot: {},
      bg: (c) => {
        c.save();
        c.translate(-40, -30);
        c.scale(1.045, 1.06);
        palBG(c, t, PAL.gold, 960, 400);
        c.restore();
      },
      panelBg: (c, tt) => {
        c.save();
        c.translate(-40, -30);
        c.scale(1.045, 1.06);
        palBG(c, tt, PAL.gold, 430, 380);
        c.restore();
      },
      front: (c, mm) => wordV2(c, LX("victory"), 420, 930, lin(mm, 0.12, 0.27), { piece: "accent", s: 0.9, maxW: 700, big: 2.8, fill: "#ff3a4a", rot: -0.07, stroke: "#3a0010" })
    });
  }
  function v2VersusPre(ctx, t) {
    const T = VS2, ink = eo5(lin(t, T.in, T.in + 0.35)), ten = lin(t, T.clash, T.push);
    let cx = 960 + Math.sin(Math.max(0, t - T.clash) * 9) * 46 * ten + Math.sin(Math.max(0, t - T.clash) * 23) * 14 * ten;
    if (t > T.push) cx += (W + 900 - cx) * ei(lin(t, T.push, T.win));
    const edge = (y) => cx + (y - 540) * 0.32, pk = decay(t, [[T.vs, 1], [T.clash, 0.5], [T.push, 0.8]], 10);
    ctx.save();
    camV2(ctx, CX, CY, 1.02 + pk * 0.04 + ten * 0.03);
    shakeAt(ctx, t, pk * 22 + ten * 7);
    ctx.save();
    ctx.globalAlpha = ink;
    const gr = ctx.createLinearGradient(W, 0, 960, H);
    gr.addColorStop(0, "#ff3a4a");
    gr.addColorStop(1, "#4a0010");
    ctx.fillStyle = gr;
    $stroke(ctx, "fillRect", -80, -80, W + 160, H + 160);
    speedLines(ctx, 1500, 420, 50, 420, "rgba(255,220,220,0.28)", Math.floor(t * 20), 0, 1);
    if (GIRL) {
      const gx = 1500 + (1 - ink) * 1100 + Math.max(0, cx - 960) * 0.5;
      $part(ctx, "figure", gx, 880, GIRL.width * 1560 / GIRL.height, 1560, () => {
        outlineV2(ctx, GIRL_SIL, gx, 880, 1560, -0.04, "#fff", 8);
        drawImg(ctx, GIRL, gx, 880, 1560, -0.04);
      });
    }
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-90, -90);
    ctx.lineTo(edge(-90), -90);
    ctx.lineTo(edge(H + 90), H + 90);
    ctx.lineTo(-90, H + 90);
    ctx.closePath();
    ctx.clip();
    ctx.globalAlpha = ink;
    const gl = ctx.createLinearGradient(0, 0, 960, H);
    gl.addColorStop(0, "#3a8aff");
    gl.addColorStop(1, "#0a1450");
    ctx.fillStyle = gl;
    $stroke(ctx, "fillRect", -80, -80, W + 160, H + 160);
    speedLines(ctx, 420, 480, 50, 420, "rgba(210,230,255,0.28)", Math.floor(t * 20) + 50, 0, 1);
    if (MASCOT) {
      const mx = 450 - (1 - ink) * 1100 + Math.min(0, cx - 960) * 0.4 + (t > T.push ? (cx - 960) * 0.55 : 0), my = 560 + Math.abs(Math.sin(t * 10)) * -18 * ten;
      $part(ctx, "pet", mx, my, MASCOT.width * 900 / MASCOT.height, 900, () => {
        outlineV2(ctx, MASCOT, mx, my, 900, 0.08, "#fff", 8);
        drawImg(ctx, MASCOT, mx, my, 900, 0.08);
      });
    }
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = ink;
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 18;
    ctx.shadowColor = "#fff";
    ctx.shadowBlur = 36;
    ctx.beginPath();
    ctx.moveTo(edge(-90), -90);
    ctx.lineTo(edge(H + 90), H + 90);
    $stroke(ctx, "stroke");
    ctx.restore();
    if (t > T.clash) for (let i = 0; i < 5; i++) {
      const y = 100 + (t * 700 + i * 210) % 880;
      sparkBurst(ctx, edge(y), y, (t * 3 + i * 0.25) % 0.6, 9, 1.4, i % 2 ? "#bfe0ff" : "#ffd0c8");
    }
    const nk = eo5(lin(t, T.in + 0.2, T.in + 0.5));
    if (nk > 0) {
      ctx.save();
      ctx.translate(-760 * (1 - nk), 0);
      $part(ctx, "plate", 360, 904, 720, 200, () => {
        ctx.fillStyle = "rgba(5,10,40,0.88)";
        ctx.beginPath();
        ctx.moveTo(50, 880);
        ctx.lineTo(800, 880);
        ctx.lineTo(752, 1010);
        ctx.lineTo(2, 1010);
        $stroke(ctx, "fill");
        ctx.fillStyle = "#5fd0ff";
        $stroke(ctx, "fillRect", 40, 1002, 720, 8);
      });
      hudText(ctx, alertLabel("title", "GIFTER"), 96, 860, 30, "#8fc4ff");
      ctx.font = "900 70px 'Noto Sans TC'";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#fff";
      $part(ctx, "byline", 409, 946, 650, 80, () => $stroke(ctx, "fillText", P.name, 84, 946, 650));
      ctx.restore();
    }
    if (t > T.clash) {
      const q = eo(ten), n = animatedCount(q), a = eo(lin(t, T.clash, T.clash + 0.2));
      $part(ctx, "ticker", 500, 90, 900, 64, () => {
        ctx.save();
        ctx.globalAlpha = a;
        ctx.fillStyle = "rgba(0,0,0,0.6)";
        $stroke(ctx, "fillRect", 70, 62, 780, 56);
        const bar = ctx.createLinearGradient(70, 0, 850, 0);
        bar.addColorStop(0, "#5fd0ff");
        bar.addColorStop(1, "#ffffff");
        ctx.fillStyle = bar;
        $stroke(ctx, "fillRect", 76, 68, 768 * q, 44);
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 4;
        $stroke(ctx, "strokeRect", 70, 62, 780, 56);
        ctx.restore();
        hudText(ctx, alertLabel("title", "GIFT POWER"), 76, 150, 30, "#bfe0ff", "left", a);
      });
      wordV2(ctx, "×" + n, 1010, 100, a, { piece: "amount", s: 0.72, pop: false, fill: "#8fe0ff", rot: -0.04, beat: Math.sin(t * 30) * 0.03, stroke: "#061a5a", box: false });
    }
    const vk = lin(t, T.vs, T.vs + 0.18);
    if (vk > 0) {
      const gg = ctx.createLinearGradient(0, -80, 0, 80);
      gg.addColorStop(0, "#fff6c0");
      gg.addColorStop(0.5, "#ffc21a");
      gg.addColorStop(1, "#e07800");
      wordV2(ctx, "VS", edge(520) - 10, 520, vk, { s: 2.5, big: 3, fill: gg, rot: -0.12, beat: Math.sin(t * 30) * 0.02 * ten, stroke: "#3a1400", depth: 14, box: false });
      if (t < T.vs + 0.5) for (let i = 0; i < 5; i++) bolt(ctx, edge(520), 520, edge(520) + Math.cos(i * 1.4 + 0.4) * 640, 520 + Math.sin(i * 1.4 + 0.4) * 440, i + Math.floor(t * 30), 7, "#fff6c0");
    }
    ctx.restore();
    if (t >= T.vs) v2Flash(ctx, (1 - lin(t, T.vs, T.vs + 0.12)) * 0.5, "#fff");
  }
  function bolt(ctx, x0, y0, x1, y1, seed, w, col) {
    ctx.save();
    ctx.strokeStyle = col;
    ctx.lineWidth = w;
    ctx.lineJoin = "miter";
    ctx.shadowColor = col;
    ctx.shadowBlur = 20;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    for (let i = 1; i < 8; i++) {
      const u = i / 8;
      ctx.lineTo(x0 + (x1 - x0) * u + (R(seed, i) - 0.5) * 70, y0 + (y1 - y0) * u + (R(seed, i + 9) - 0.5) * 70);
    }
    ctx.lineTo(x1, y1);
    $stroke(ctx, "stroke");
    ctx.restore();
  }
  function v2Scan(ctx, t) {
    $sequence(ctx, t, { T: SC2.lock, exitKind: "crt", cutA: 0.55, cutCol: "#ffd0d0", pre: v2ScanPre, fin: v2ScanFin });
  }
  function v2ScanFin(ctx, m, t) {
    const S = SC2, G = girlGeo(S.gx, S.gy, S.gh);
    finaleV2(ctx, m, t, {
      style: "lower",
      tag: "LOCK",
      cam: [G.fx, G.fy],
      tGirl: -1,
      tTitle: 0.42,
      confetti: false,
      girl: { x: S.gx, y: S.gy, h: S.gh, from: "none", rot: 0 },
      title: { x: 640, y: 250, maxW: 1060 },
      bg: (c, mm) => {
        redBG(c, t, G.fx, G.fy, 0.3);
        c.save();
        c.globalAlpha = 0.5 * (1 - lin(mm, 0.1, 0.6));
        hudGrid(c, t, 1);
        c.restore();
      },
      back: (c, mm) => {
        for (let i = 0; i < 3; i++) ringBurst(c, G.fx, G.fy, mm - i * 0.08, { r1: 1500, dur: 0.6, sq: 1, w: 18, col: `rgba(255,${130 + i * 50},${130 + i * 40},1)` });
      },
      front: (c, mm, tt, pk) => {
        const gyb = Math.sin(tt * 2.1) * 6;
        reticleV2(c, G.fx, G.fy + gyb, G.fr * 2 * (1 + 0.25 * Math.exp(-mm * 10)), HUD_R, 0, false);
        const lk = lin(mm, 0, 0.12);
        c.save();
        c.translate(G.fx - 500, G.fy + 190);
        c.rotate(-0.04);
        c.scale(slamK(lk, 2.2), slamK(lk, 2.2));
        c.globalAlpha = Math.floor(mm * 10) % 2 && mm < 0.6 ? 0.6 : 1;
        $part(c, "badge", 0, 0, 426, 102, () => {
          c.fillStyle = HUD_R;
          $stroke(c, "fillRect", -210, -48, 420, 96);
          c.strokeStyle = "#fff";
          c.lineWidth = 5;
          $stroke(c, "strokeRect", -210, -48, 420, 96);
          hudText(c, "LOCK ON", 0, 4, 66, "#fff", "center");
        });
        c.restore();
        $part(c, "rim", 640, 250, 1160, 300, () => brackets(c, 640, 250, 1160, 300, 50, "rgba(255,255,255,0.75)", 4, eo(lin(mm, 0.5, 0.8))));
      }
    });
    $part(ctx, "effect", CX, CY, W, H, () => {
      if (m < 0.5) {
        ctx.save();
        ctx.globalAlpha = 0.3 * (1 - m / 0.5) * (Math.floor(m * 16) % 2);
        ctx.fillStyle = HUD_R;
        $stroke(ctx, "fillRect", 0, 0, W, H);
        ctx.restore();
      }
    });
  }
  function brackets(ctx, x, y, w, h, len, col, lw = 4, a = 1) {
    ctx.save();
    ctx.globalAlpha *= a;
    ctx.strokeStyle = col;
    ctx.lineWidth = lw;
    ctx.shadowColor = col;
    ctx.shadowBlur = 8;
    ctx.beginPath();
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const cx = x + sx * w / 2, cy = y + sy * h / 2;
      ctx.moveTo(cx, cy - sy * len);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx - sx * len, cy);
    }
    $stroke(ctx, "stroke");
    ctx.restore();
  }
  function reticleV2(ctx, x, y, sz, col, rot = 0, cross = true) {
    $part(ctx, "item", x, y, sz * 1.52, sz * 1.52, () => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      brackets(ctx, 0, 0, sz, sz, sz * 0.22, col, 6);
      ctx.strokeStyle = col;
      ctx.lineWidth = 3;
      ctx.globalAlpha *= 0.85;
      ctx.shadowColor = col;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(0, 0, sz * 0.64, 0, 7);
      if (cross) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        ctx.moveTo(dx * sz * 0.52, dy * sz * 0.52);
        ctx.lineTo(dx * sz * 0.8, dy * sz * 0.8);
      }
      $stroke(ctx, "stroke");
      ctx.setLineDash([10, 16]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, sz * 0.74, 0, 7);
      $stroke(ctx, "stroke");
      ctx.restore();
    });
  }
  function hudGrid(ctx, t, a) {
    ctx.save();
    ctx.fillStyle = `rgba(2,8,18,${0.86 * a})`;
    $stroke(ctx, "fillRect", -80, -80, W + 160, H + 160);
    ctx.globalAlpha = 0.16 * a;
    ctx.strokeStyle = HUD_C;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 80) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
    }
    for (let y = t * 40 % 80; y <= H; y += 80) {
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
    }
    $stroke(ctx, "stroke");
    ctx.restore();
  }
  function v2ScanPre(ctx, t) {
    const S = SC2, app = eo(lin(t, 0, 0.3)), gy = S.gy + Math.sin(t * 2.1) * 6, G = girlGeo(S.gx, gy, S.gh);
    ctx.save();
    camV2(ctx, G.fx, G.fy, 1.014 + 0.06 * sstep(lin(t, S.seek - 0.2, S.lock)));
    $part(ctx, "backdrop", CX, CY, W, H, () => {
      hudGrid(ctx, t, app);
    });
    if (GIRL) {
      const scanY = -120 + (H + 240) * sstep(lin(t, S.s0, S.s1));
      $part(ctx, "figure", S.gx, gy, GIRL.width * S.gh / GIRL.height, S.gh, () => {
        drawImg(ctx, silC(GIRL_SIL, "#1d7fa0"), S.gx, gy, S.gh, 0, 0.6 * app);
        ctx.save();
        ctx.beginPath();
        ctx.rect(-80, -80, W + 160, scanY + 80);
        ctx.clip();
        drawImg(ctx, GIRL, S.gx, gy, S.gh, 0, app);
        ctx.restore();
      });
      $part(ctx, "lights", S.gx, scanY - 52, 1240, 116, () => {
        if (t > S.s0 && t < S.s1 + 0.1) {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          const gg = ctx.createLinearGradient(0, scanY - 110, 0, scanY + 6);
          gg.addColorStop(0, "rgba(95,242,255,0)");
          gg.addColorStop(1, "rgba(95,242,255,0.75)");
          ctx.fillStyle = gg;
          $stroke(ctx, "fillRect", S.gx - 620, scanY - 110, 1240, 116);
          ctx.fillStyle = "#d8fdff";
          $stroke(ctx, "fillRect", S.gx - 620, scanY, 1240, 4);
          ctx.restore();
        }
      });
    }
    ctx.restore();
    if (t > 0.5) for (let i = 0; i < 3; i++) {
      const ph = t * (1.3 + i * 0.4) + i * 2, x = 300 + i * 250 + Math.sin(ph) * 130, y = 330 + i * 190 + Math.cos(ph * 1.3) * 90, a = (1 - lin(t, S.seek, S.lock - 0.2)) * lin(t, 0.5 + i * 0.2, 0.7 + i * 0.2);
      brackets(ctx, x, y, 150, 150, 30, HUD_C, 3, a);
      hudText(ctx, "?", x, y, 46, HUD_C, "center", a * (Math.floor(t * 8 + i) % 2 ? 1 : 0.4));
    }
    if (G && t > S.seek - 0.45) {
      const k = eo5(lin(t, S.seek - 0.45, S.lock)), sz = mixv(680, G.fr * 2, k);
      reticleV2(ctx, mixv(520, G.fx, k), mixv(780, G.fy, k), sz, HUD_C, (1 - k) * 1.4 + Math.sin(t * 9) * 0.04 * (1 - k));
    }
    hudStatus(ctx, t, (t < S.seek ? "SCANNING" : "TARGET FOUND") + (Math.floor(t * 4) % 2 ? " ..." : ""), HUD_C, Math.min(1, t / S.lock), app);
  }
  function hudStatus(ctx, t, txt, col, prog, a = 1) {
    hudText(ctx, txt, 90, 92, 50, col, "left", a);
    ctx.save();
    ctx.globalAlpha *= a;
    ctx.fillStyle = "rgba(95,242,255,0.2)";
    $stroke(ctx, "fillRect", 90, 132, 560, 8);
    ctx.fillStyle = col;
    $stroke(ctx, "fillRect", 90, 132, 560 * prog, 8);
    ctx.restore();
    for (let i = 0; i < 5; i++) hudText(ctx, ("0000" + Math.floor(R(i, Math.floor(t * 12)) * 65535).toString(16)).slice(-4).toUpperCase() + "  " + (R(i + 9, Math.floor(t * 6)) * 99).toFixed(2), 90, 930 + i * 26 - 104, 20, col, "left", 0.5 * a);
  }
  function v2Roulette(ctx, t) {
    if (!WHEEL_DISC) return;
    $sequence(ctx, t, { T: WH_T.stop + 0.5, exitKind: "slice", pre: v2RoulettePre, fin: v2RouletteFin });
  }
  function v2RouletteFin(ctx, m, t) {
    finaleV2(ctx, m, t, {
      style: "count",
      bg: (c) => redBG(c, t, 500, 520, 0.05),
      back: (c, mm, tt, pk) => {
        const k = eo5(lin(mm, 0, 0.5)), fin = -90 - WHEEL_GEO.winA;
        c.save();
        c.globalAlpha = 0.92;
        wheelV2(c, tt, 500 - (1 - k) * 300, 560, 1180 * (0.7 + 0.3 * k) * (1 + pk * 0.02), { ang: fin + mm * 16, stand: false, pointer: false });
        c.restore();
        $part(c, "lights", CX, CY, W, H, () => {
          c.save();
          c.globalCompositeOperation = "lighter";
          godRays(c, 500, 560, 16, "rgba(255,236,170,0.16)", tt * 0.3, 1900, 0.4, 16);
          c.restore();
        });
      },
      mid: (c, mm) => v2CoinFountain(c, mm, 0, 2.6, 110)
    });
  }
  function wheelV2(ctx, t, wx, wy, dia, o = {}) {
    const STOP = WH_T.stop, won = t >= STOP, k = dia / 640;
    const ang = o.ang ?? wheelAngle(t), om = o.ang !== void 0 ? 0 : Math.abs(wheelAngle(t) - wheelAngle(t - 1 / 60)) * 60;
    $part(ctx, "item", wx, wy, dia, dia, () => {
      if (o.stand !== false) {
        const stH = dia * 0.93, stW = WHEEL_STAND.width * stH / WHEEL_STAND.height;
        $stroke(ctx, "drawImage", WHEEL_STAND, wx - stW / 2, wy - stH * WHEEL_GEO.hubY, stW, stH);
      }
      const ghosts = om > 200 ? 5 : 0;
      for (let q = ghosts; q >= 0; q--) {
        ctx.save();
        ctx.globalAlpha *= q ? 0.2 : 1;
        ctx.translate(wx, wy);
        ctx.rotate((ang - q * om / 60 / (ghosts + 1)) * Math.PI / 180);
        $stroke(ctx, "drawImage", WHEEL_DISC, -dia / 2, -dia / 2, dia, dia);
        ctx.restore();
      }
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < WHEEL_GEO.nB; i++) {
        const a = i / WHEEL_GEO.nB * Math.PI * 2 + ang * Math.PI / 180 - Math.PI / 2, bx = wx + Math.cos(a) * dia * WHEEL_GEO.bulbR, by = wy + Math.sin(a) * dia * WHEEL_GEO.bulbR;
        const on = won ? (Math.floor((t - STOP) * 10) + i) % 2 ? 1 : 0.3 : (Math.floor(t * 18) - i) % 4 === 0 ? 0.9 : 0;
        if (!on) continue;
        const r = 24 * k, gg = ctx.createRadialGradient(bx, by, 0, bx, by, r);
        gg.addColorStop(0, `rgba(255,250,210,${on})`);
        gg.addColorStop(1, "rgba(255,190,80,0)");
        ctx.fillStyle = gg;
        $stroke(ctx, "fillRect", bx - r, by - r, r * 2, r * 2);
      }
      ctx.restore();
      if (won && o.ang === void 0) {
        const l = t - STOP, a = (Math.floor(l * 8) % 2 ? 0.55 : 0.2) * (1 - lin(l, 1.2, 1.8));
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.fillStyle = `rgba(255,250,220,${a})`;
        ctx.beginPath();
        ctx.moveTo(wx, wy);
        ctx.arc(wx, wy, dia * 0.43, -Math.PI / 2 - Math.PI / 8, -Math.PI / 2 + Math.PI / 8);
        $stroke(ctx, "fill");
        ctx.restore();
      }
      if (o.pointer !== false) {
        const f = ((ang + 90 + WHEEL_GEO.winA) % 45 + 45) % 45 / 45, flap = om > 900 ? Math.sin(t * 90) * 0.15 : -0.45 * Math.max(0, 1 - f * 5), pw = 96 * k, ph = WHEEL_PTR.height * pw / WHEEL_PTR.width;
        ctx.save();
        ctx.translate(wx, wy - dia / 2 - ph * 0.35);
        ctx.rotate(flap);
        $part(ctx, "accent", 0, ph * 0.2, pw, ph, () => $stroke(ctx, "drawImage", WHEEL_PTR, -pw / 2, -ph * 0.3, pw, ph));
        ctx.restore();
      }
      if (won) {
        const hk = lin(t, STOP + 0.12, STOP + 0.34);
        if (hk > 0) {
          const s = k * (hk < 1 ? 2 - eback(hk, 1.6) : 1);
          ctx.save();
          ctx.translate(wx, wy);
          ctx.scale(s, s);
          ctx.beginPath();
          ctx.arc(0, 0, 112, 0, 7);
          ctx.fillStyle = "#c8102e";
          $stroke(ctx, "fill");
          ctx.lineWidth = 8;
          ctx.strokeStyle = "#ffd34a";
          $stroke(ctx, "stroke");
          $part(ctx, "amount", 0, 4, 220, 108, () => smallTitle(ctx, t, "×" + CFG.n, 0, 4, 92, PAL.gold, "center"));
          ctx.restore();
        }
      }
    });
  }
  function v2RoulettePre(ctx, t) {
    const STOP = WH_T.stop, won = t >= STOP, app = eo(lin(t, 0, 0.3)), dia = 820, wx = 960, wy = 575 + (1 - eback(lin(t, 0.05, 0.5), 1.3)) * 1300;
    const zk = sstep(lin(t, 1.85, WH_T.slow + 0.2)) * (won ? 1 - eo(lin(t, STOP + 0.02, STOP + 0.25)) : 1), pk = decay(t, [[0.5, 0.5], [STOP, 1]], 9);
    ctx.save();
    camV2(ctx, 960, mixv(540, wy - dia * 0.4, zk), 1.014 + 0.6 * zk + pk * 0.05);
    shakeAt(ctx, t, pk * 22 + (t > WH_T.slow && !won ? 3 : 0));
    $part(ctx, "backdrop", CX, CY, W, H, () => {
      ctx.save();
      ctx.globalAlpha = app;
      redBG(ctx, t, 960, 540, won ? 0.12 : 0.42);
      ctx.restore();
    });
    $part(ctx, "lights", CX, CY, W, H, () => {
      if (won) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        godRays(ctx, wx, wy, 16, `rgba(255,230,150,${0.24 * eo(lin(t, STOP, STOP + 0.3))})`, t * 0.5, 1900, 0.45, 16);
        ctx.restore();
      }
    });
    ctx.save();
    ctx.shadowColor = "rgba(40,0,10,0.5)";
    ctx.shadowBlur = 50;
    ctx.shadowOffsetY = 20;
    wheelV2(ctx, t, wx, wy, dia);
    ctx.restore();
    ctx.restore();
    if (t > WH_T.slow + 0.05 && !won) wordV2(ctx, "CHANCE!!", 960, 930, lin(t, WH_T.slow + 0.05, WH_T.slow + 0.2), { s: 1, fill: Math.floor(t * 10) % 2 ? "#ffe14a" : "#ffffff", beat: Math.sin(t * 28) * 0.03, rot: -0.04, stroke: "#4a0010" });
    if (won) {
      const l = t - STOP;
      ringBurst(ctx, wx, wy - dia * 0.4, l, { r1: 1500, dur: 0.45 });
      v2CoinFountain(ctx, t, STOP, STOP + 1.2, 70);
      wordV2(ctx, "大当り!!", 960, 900, lin(l, 0.02, 0.16), { s: 1.25, fill: "#ffd21a", rot: -0.05, stroke: "#4a0010" });
      v2Flash(ctx, (1 - lin(l, 0, 0.14)) * 0.6, "#fff3c0");
    }
  }
  function sceneTen(ctx, t) {
    const D = CFG.dur, PRESS = 2, EXIT = D - 0.55;
    if (t >= PRESS + 0.06) {
      const outK = lin(t, EXIT, D - 0.05);
      tenMain(ctx, t - PRESS - 0.06, t, outK);
      if (outK > 0) {
        ctx.save();
        ctx.globalCompositeOperation = "destination-out";
        ctx.fillStyle = `rgba(0,0,0,${ei(outK)})`;
        $stroke(ctx, "fillRect", 0, 0, W, H);
        ctx.restore();
      }
      return;
    }
    const appear = eo(lin(t, 0, 0.3)), beats = [[0.8, 1], [1.2, 1], [1.6, 1], [PRESS, 1.6]], pk = decay(t, beats, 9);
    ctx.fillStyle = `rgba(0,0,0,${0.85 * appear})`;
    $stroke(ctx, "fillRect", 0, 0, W, H);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const vg = ctx.createRadialGradient(CX, CY, 300, CX, CY, 1100);
    vg.addColorStop(0, "rgba(255,0,0,0)");
    vg.addColorStop(1, `rgba(255,30,30,${0.15 + pk * 0.4})`);
    ctx.fillStyle = vg;
    $stroke(ctx, "fillRect", 0, 0, W, H);
    ctx.restore();
    $part(ctx, "ribbon", CX, CY, W, H, () => {
      const hz = eo5(lin(t, 0.1, 0.35));
      hazard(ctx, -70 + hz * 70, 70, t * 300);
      hazard(ctx, H - hz * 70, 70, -t * 300);
    });
    ctx.save();
    shakeAt(ctx, t, pk * 18);
    const bk = lin(t, 0.3, 0.62), press = t >= PRESS ? 1 - eo(lin(t, PRESS + 0.02, PRESS + 0.06)) * 0 : 0;
    if (bk > 0) $part(ctx, "item", CX, 780, 660, 360, () => {
      if (bk > 0) pushButton(ctx, CX, 780 + (1 - eback(bk, 1.6)) * 600, 1 + pk * 0.06, t >= PRESS ? 1 : 0, 0.3 + pk, t);
    });
    if (t > 0.5 && t < 2) $part(ctx, "intro", CX, 400, 580, 380, () => {
      const cd = [["3", 0.8], ["2", 1.2], ["1", 1.6]];
      for (const [d, ts] of cd) {
        const l = t - ts;
        if (l < 0 || l >= 0.4) continue;
        const s = l < 0.12 ? 2.2 - 1.2 * eback(l / 0.12, 1.6) : 1 + (l - 0.12) * 0.15;
        ctx.save();
        ctx.globalAlpha = 1 - lin(l, 0.3, 0.4);
        ctx.lineWidth = 14;
        ctx.strokeStyle = "#ffe14a";
        ctx.shadowColor = "#ff2a2a";
        ctx.shadowBlur = 30;
        ctx.beginPath();
        ctx.arc(CX, 400, 150 * s, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - l / 0.4));
        $stroke(ctx, "stroke");
        ctx.restore();
        ctx.save();
        ctx.globalAlpha = 1 - lin(l, 0.3, 0.4);
        bigWord(ctx, d, CX, 405, s * 1.3, 0, "#ffe14a", "#5a0008");
        ctx.restore();
      }
      if (t > 0.5 && t < 0.8) {
        const k = lin(t, 0.5, 0.62);
        bigWord(ctx, "PUSH!!", CX, 400, k < 1 ? 2 - eback(k, 1.6) : 1, -0.04, Math.floor(t * 12) % 2 ? "#ff2a3a" : "#ffe14a");
      }
    });
    ctx.restore();
    if (t >= PRESS) {
      const l = t - PRESS;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      speedLines(ctx, CX, 760, 120, 120 + l * 4e3, "rgba(255,200,120,0.9)", 7);
      const gr = ctx.createRadialGradient(CX, 760, 0, CX, 760, 300 + l * 9e3);
      gr.addColorStop(0, "rgba(255,255,230,1)");
      gr.addColorStop(1, "rgba(255,120,40,0)");
      ctx.fillStyle = gr;
      $stroke(ctx, "fillRect", 0, 0, W, H);
      ctx.restore();
    }
  }
  function pushButton(ctx, x, y, s, press, glow, t) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    if (glow > 0) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const gr = ctx.createRadialGradient(0, -40, 0, 0, -40, 420);
      gr.addColorStop(0, `rgba(255,60,60,${0.6 * glow})`);
      gr.addColorStop(1, "rgba(255,0,0,0)");
      ctx.fillStyle = gr;
      $stroke(ctx, "fillRect", -500, -500, 1e3, 900);
      ctx.restore();
    }
    const base = ctx.createLinearGradient(0, 40, 0, 170);
    base.addColorStop(0, "#d8dce6");
    base.addColorStop(1, "#3a3f4a");
    ctx.fillStyle = base;
    ctx.beginPath();
    ctx.ellipse(0, 90, 330, 120, 0, 0, 7);
    $stroke(ctx, "fill");
    ctx.fillStyle = "#16181e";
    ctx.beginPath();
    ctx.ellipse(0, 70, 270, 92, 0, 0, 7);
    $stroke(ctx, "fill");
    const hgt = 190 * (1 - press * 0.6);
    const dome = ctx.createRadialGradient(-70, 70 - hgt * 0.8, 10, 0, 70 - hgt * 0.4, 300);
    dome.addColorStop(0, "#ffb0b0");
    dome.addColorStop(0.35, "#ff2a2a");
    dome.addColorStop(1, "#6a0008");
    ctx.fillStyle = dome;
    ctx.beginPath();
    ctx.ellipse(0, 70, 240, 82, 0, 0, Math.PI);
    ctx.ellipse(0, 70, 240, hgt, 0, Math.PI, 0);
    $stroke(ctx, "fill");
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ctx.beginPath();
    ctx.ellipse(-80, 70 - hgt * 0.62, 70, 26 * (1 - press * 0.5), -0.3, 0, 7);
    $stroke(ctx, "fill");
    ctx.font = "84px 'Dela Gothic One'";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(255,240,240,0.9)";
    $stroke(ctx, "fillText", "PUSH", 0, 70 - hgt * 0.35);
    ctx.restore();
  }
  function tenMain(ctx, m, t, outK) {
    const hits = [[0, 1], [0.14, 0.8], [0.28, 0.8]];
    for (let b = 0.7; b < 3; b += 0.4) hits.push([b, 0.3]);
    const pk = decay(m, hits, 13);
    ctx.save();
    shakeAt(ctx, t, 3 + pk * 26);
    $part(ctx, "backdrop", CX, CY, W, H, () => {
      palBG(ctx, t, PAL.red, CX, CY);
      ctx.fillStyle = "rgba(0,0,0,0.35)";
      $stroke(ctx, "fillRect", 0, 0, W, H);
    });
    const ka = lin(m, 0, 0.16), kb = lin(m, 0.14, 0.3), kc = lin(m, 0.28, 0.44);
    if (ka > 0) mangaPanel(ctx, PA, -(1 - eo5(ka)) * 1200 - ei(outK) * 1300, 0, 1, () => {
      palBG(ctx, t, PAL.red, 470, 480);
      speedLines(ctx, 470, 480, 70, 300, "rgba(255,255,255,0.35)", Math.floor(t * 30));
      titleText(ctx, t, 480, 420, (1 + pk * 0.05) * 0.82, -0.05);
      coins(ctx, m - 0.1 + T_HIT);
      subLine(ctx, t, eo(lin(m, 0.45, 0.65)), 470, 760, 0.82);
    });
    if (kb > 0 && GIRL) mangaPanel(ctx, PB, (1 - eo5(kb)) * 1e3 + ei(outK) * 1100, 0, 1, () => {
      palBG(ctx, t, PAL.blue, 1460, 290);
      speedLines(ctx, 1460, 290, 60, 200, "rgba(255,255,255,0.4)", Math.floor(t * 30));
      const z = 1 + m * 0.04, gh = 900 / FACE.s * z, w = GIRL.width * gh / GIRL.height;
      $part(ctx, "accent", 1460, 285, 830, 465, () => $stroke(ctx, "drawImage", GIRL, 1460 - FACE.x * w, 330 - (FACE.y - FACE.s * 0.05) * gh, w, gh));
    });
    if (kc > 0 && GIRL) mangaPanel(ctx, PC, 0, (1 - eo5(kc)) * 700 + ei(outK) * 800, 1, () => {
      ctx.fillStyle = "#ffe14a";
      $stroke(ctx, "fillRect", 900, 540, 1e3, 520);
      halftone(ctx, 900, 540, 1900, 1060, "rgba(255,140,0,0.55)", t);
      $part(ctx, "figure", 1420, 790, 940, 470, () => girlAt(ctx, 1440, 1330 - m * 20, 1700 + pk * 30, t));
    });
    ctx.restore();
    $part(ctx, "lights", CX, CY, W, H, () => {
      ledFrameHue(ctx, t, (i) => (i * 5 + t * 200) % 60);
    });
    for (const [ts, a] of [[0, 0.5], [0.14, 0.3], [0.28, 0.3]]) if (m >= ts) flash(ctx, (1 - lin(m, ts, ts + 0.07)) * a, "#fff");
  }
  function titleText(ctx, t, x, y, s, rot) {
    title3D(ctx, t, x, y, s, rot, 0, null);
  }
  function v2Firework(ctx, t) {
    $sequence(ctx, t, { T: 1e9, exitKind: "crt", pre: v2FireworkScene });
  }
  function v2FireworkScene(ctx, t) {
    const D = CFG.dur, BURST = 1, l = t - BURST, app = eo(lin(t, 0, 0.35)), TX = 1070, TY = 372, TT = BURST + 0.62;
    const pts = textPoints("×" + CFG.n, "300px 'Dela Gothic One'", 6), mx = pts.reduce((a, p) => Math.max(a, Math.abs(p[0])), 1), SC = Math.min(1.42, 560 / mx), wide = mx * SC > 520;
    const pk = decay(t, [[BURST, 1], [TT, 0.7], [1.8, 0.3], [2.25, 0.3], [2.7, 0.3]], 9);
    ctx.save();
    camV2(ctx, CX, 420, 1.014 + pk * 0.035 + lin(t, 0.25, BURST) * 0.03);
    shakeAt(ctx, t, pk * 14);
    $part(ctx, "backdrop", CX, CY, W, H, () => {
      ctx.save();
      ctx.globalAlpha = app;
      const sky = ctx.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, "rgba(6,5,30,0.9)");
      sky.addColorStop(0.75, "rgba(14,10,46,0.78)");
      sky.addColorStop(1, "rgba(30,14,60,0.6)");
      ctx.fillStyle = sky;
      $stroke(ctx, "fillRect", -80, -80, W + 160, H + 160);
      for (let i = 0; i < 90; i++) {
        const tw = 0.5 + 0.5 * Math.sin(t * (2 + R(i, 3) * 4) + i);
        ctx.fillStyle = `rgba(255,255,255,${0.55 * tw})`;
        ctx.beginPath();
        ctx.arc(R(i, 1) * W, R(i, 2) * 760, 1 + R(i, 4) * 1.8, 0, 7);
        $stroke(ctx, "fill");
      }
      ctx.restore();
    });
    $part(ctx, "lights", CX, CY, W, H, () => {
      if (l >= 0) {
        const a = Math.exp(-l * 2.2);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const gr = ctx.createRadialGradient(TX, TY, 0, TX, TY, 1300);
        gr.addColorStop(0, `rgba(255,190,90,${0.42 * a})`);
        gr.addColorStop(0.35, `rgba(255,120,60,${0.16 * a})`);
        gr.addColorStop(1, "rgba(120,40,80,0)");
        ctx.fillStyle = gr;
        $stroke(ctx, "fillRect", -80, -80, W + 160, H + 160);
        ctx.restore();
      }
    });
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    if (t < BURST) {
      const k = eo(lin(t, 0.22, BURST)), y = 1160 - (1160 - TY) * k, x = TX + Math.sin(t * 11) * 9 * (1 - k);
      $part(ctx, "item", x, (y + 1160) / 2, 90, 1240 - y, () => {
        for (let i = 0; i < 60; i++) {
          const t2 = t - i * 0.01;
          if (t2 < 0.22) break;
          const kk = eo(lin(t2, 0.22, BURST));
          ctx.fillStyle = `rgba(255,${190 + R(i, 1) * 60 | 0},120,${(1 - i / 60) * 0.85})`;
          ctx.beginPath();
          ctx.arc(TX + Math.sin(t2 * 11) * 9 * (1 - kk) + (R(i, 2) - 0.5) * 14 * (i / 60), 1160 - (1160 - TY) * kk + R(i, 7) * 12, 6 * (1 - i / 60) + 1, 0, 7);
          $stroke(ctx, "fill");
        }
        star4(ctx, x, y, 34 + Math.sin(t * 50) * 8, "#fff8d0", 1);
      });
    } else {
      fwBurst(ctx, TX, TY, l, 1.5, 96, 760, 38, 11, 6);
      fwBurst(ctx, TX, TY, l - 0.06, 1.3, 60, 430, 330, 17, 4);
      for (const [bt, bx, by, hue, r] of [[1.8, 330, 250, 320, 300], [2.25, 1640, 300, 190, 320], [2.7, 520, 190, 120, 260], [3.1, 1500, 210, 50, 280]]) fwBurst(ctx, bx, by, t - bt, 1.2, 64, r, hue, bt * 10, 4);
      $part(ctx, "amount", TX, TY, mx * SC * 2 + 14, 300 * SC + 14, () => {
        for (let i = 0; i < pts.length; i++) {
          const [px, py] = pts[i], k = eo5(lin(l, 0.04 + R(i, 21) * 0.16, 0.5 + R(i, 21) * 0.16));
          if (k <= 0) continue;
          const a0 = R(i, 24) * Math.PI * 2, sx = TX + px * SC * k + (1 - k) * Math.cos(a0) * 520, sy = TY + py * SC * k + (1 - k) * Math.sin(a0) * 520;
          const tw = 0.62 + 0.38 * Math.sin(t * 14 + i * 1.7), al = Math.min(1, k * 1.6) * tw, hue = 42 + 16 * Math.sin(i * 0.05 + t * 2);
          ctx.fillStyle = `hsla(${hue},100%,${56 + 20 * tw}%,${al})`;
          ctx.beginPath();
          ctx.arc(sx, sy, 6.2, 0, 7);
          $stroke(ctx, "fill");
          ctx.fillStyle = `rgba(255,252,230,${al * 0.85})`;
          ctx.beginPath();
          ctx.arc(sx, sy, 2.4, 0, 7);
          $stroke(ctx, "fill");
          if ((i + Math.floor(t * 20)) % 23 === 0) {
            const d = (t * 1.3 + R(i, 25)) % 1;
            ctx.fillStyle = `rgba(255,236,170,${0.7 * (1 - d)})`;
            ctx.beginPath();
            ctx.arc(sx + (R(i, 26) - 0.5) * 20, sy + d * 150, 2.2, 0, 7);
            $stroke(ctx, "fill");
          }
        }
      });
      $part(ctx, "star", TX, TY, 1040, 1040, () => {
        star4(ctx, TX, TY, 520 * Math.exp(-l * 7), "#fff", Math.min(1, Math.exp(-l * 5) * 1.4));
      });
    }
    ctx.restore();
    if (l >= 0) {
      ringBurst(ctx, TX, TY, l, { r1: 1500, dur: 0.5, sq: 1 });
      wordV2(ctx, LX("gift"), 420, wide ? 168 : 300, lin(t, TT, TT + 0.16), { s: wide ? 1 : 1.45, maxW: 520, fill: palFill(ctx, -70, 70, t, PAL.green), rot: -0.08, stroke: "#063a1a" });
      if (t >= TT) ringBurst(ctx, 420, wide ? 168 : 300, t - TT, { r1: 800 });
      const bk = lin(t, TT + 0.2, TT + 0.5);
      if (bk > 0) {
        ctx.save();
        ctx.translate(318, 742);
        const s = popK(bk, 2.2);
        ctx.scale(s, s);
        $part(ctx, "figure", 0, 0, 244, 244, () => bustSafe(ctx, 0, 0, 122, t));
        ctx.restore();
      }
      plateV2(ctx, t, eo(lin(t, TT + 0.3, TT + 0.5)), 1e3, 750, 1.08);
    }
    ctx.restore();
    if (l >= 0) v2Flash(ctx, (1 - lin(l, 0, 0.18)) * 0.6, "#fff3d0");
    if (t >= TT) v2Flash(ctx, (1 - lin(t, TT, TT + 0.1)) * 0.22, "#eaffc0");
  }
  function fwBurst(ctx, x, y, q, dur, n, r, hue, seed, lw = 4) {
    if (q < 0 || q > dur) return;
    const p = q / dur, e = eo(p);
    $part(ctx, "confetti", x, y + 150 * p * p, r * 2, r * 2, () => {
      for (let i = 0; i < n; i++) {
        const a = i / n * Math.PI * 2 + R(i, seed) * 0.12, rr = e * r * (0.82 + R(i, seed + 1) * 0.3), xx = x + Math.cos(a) * rr, yy = y + Math.sin(a) * rr + 150 * p * p, tl = (1 - p) * r * 0.22 + 10;
        ctx.strokeStyle = `hsla(${(hue + R(i, seed + 2) * 40) % 360},100%,${72 + 18 * (1 - p)}%,${1 - p * p})`;
        ctx.lineWidth = lw * (1 - p * 0.6);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(xx, yy);
        ctx.lineTo(xx - Math.cos(a) * tl, yy - Math.sin(a) * tl - 20 * p);
        $stroke(ctx, "stroke");
        if (p > 0.45 && (i + Math.floor(q * 30)) % 3 === 0) {
          ctx.fillStyle = `rgba(255,250,220,${(1 - p) * 0.9})`;
          ctx.beginPath();
          ctx.arc(xx + (R(i, seed + 3) - 0.5) * 16, yy + (R(i, seed + 4) - 0.5) * 16, 2.4, 0, 7);
          $stroke(ctx, "fill");
        }
      }
    });
  }
  function textPoints(text, font, step = 7) {
    const key = text + font;
    if (_txtPts.key === key) return _txtPts.pts;
    const c = mk(1400, 420), x = c.getContext("2d");
    x.font = font;
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillStyle = "#fff";
    $stroke(x, "fillText", text, 700, 210);
    const d = x.getImageData(0, 0, 1400, 420).data, pts = [];
    for (let yy = 0; yy < 420; yy += step) for (let xx = 0; xx < 1400; xx += step) if (d[(yy * 1400 + xx) * 4 + 3] > 128) pts.push([xx - 700, yy - 210]);
    _txtPts = { key, pts };
    return pts;
  }
  function v2Finish(ctx, t) {
    if (!FIN_ARCH) return;
    $sequence(ctx, t, { T: 1e9, exitKind: "smear", pre: v2FinishScene });
  }
  function v2FinishScene(ctx, t) {
    const { ARCX, ARCB, AH } = FIN2, app = eo5(lin(t, 0, 0.35));
    if (t < FIN_SNAP) {
      const th = hitStop(t, [FIN_BREAK], 0.06), pan = (1 - sstep(lin(t, 0.3, 1.42))) * 560, pk2 = decay(t, [[FIN_BREAK, 1]], 12);
      ctx.save();
      dimBG(ctx, app, [ARCX - pan, 560, 1e3, "rgba(120,255,160,0.16)"]);
      camV2(ctx, ARCX - 150, 640, 1.014 + 0.08 * sstep(lin(t, 0.9, FIN_BREAK)) + pk2 * 0.04);
      shakeAt(ctx, t, pk2 * 16);
      ctx.globalAlpha = app;
      ctx.translate(pan, (1 - app) * 320);
      finSceneV2(ctx, th);
      ctx.restore();
      const gk = lin(t, 0.14, 0.4);
      if (gk > 0 && t < 1) {
        ctx.save();
        ctx.globalAlpha = 1 - lin(t, 0.8, 1);
        wordV2(ctx, "GO!!", 420, 300, gk, { s: 1.35, fill: "#ff3a4a", rot: -0.1, beat: Math.sin(t * 22) * 0.02 });
        ctx.restore();
      }
      if (t >= FIN_BREAK) {
        $part(ctx, "star", ARCX, 320, 920, 480, () => {
          for (const f of [[ARCX - 330, 400, 0.02], [ARCX + 280, 310, 0.05], [ARCX - 60, 240, 0.08]]) {
            const l2 = t - FIN_BREAK - f[2];
            if (l2 > 0 && l2 < 0.1) {
              ctx.save();
              ctx.globalCompositeOperation = "lighter";
              star4(ctx, f[0], f[1], 150 * (1 - l2 / 0.1), "#fff", 1);
              ctx.restore();
            }
          }
        });
        v2Confetti(ctx, t, FIN_BREAK - 0.2, 70, ["#ffd24a", "#ff7aa8", "#7cc8ff", "#9dff8a", "#fff"], 9);
      }
      return;
    }
    const key = P.name + "|" + CFG.n + "|" + (GIRL ? GIRL.width : 0);
    if (!_finPhoto2 || _finPhoto2.key !== key) {
      const c = mk(), x = c.getContext("2d"), sky = x.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, "#4a8fe0");
      sky.addColorStop(0.7, "#bfe6ff");
      sky.addColorStop(1, "#fff3c8");
      x.fillStyle = sky;
      $stroke(x, "fillRect", 0, 0, W, H);
      x.save();
      x.globalCompositeOperation = "lighter";
      godRays(x, ARCX, 300, 16, "rgba(255,255,255,0.16)", 0.2, 1800, 0.45, 12);
      x.restore();
      finSceneV2(x, FIN_BREAK + 0.07, true);
      const ph = mk(900, 620), px = ph.getContext("2d");
      $stroke(px, "drawImage", c, ARCX - 640, ARCB - 850, 1290, 889, 0, 0, 900, 620);
      _finPhoto2 = { key, img: ph };
    }
    const l = t - FIN_SNAP, k = eo5(lin(l, 0.06, 0.52)), TT = FIN_SNAP + 0.62, pk = decay(t, [[FIN_SNAP, 0.6], [TT, 0.8]], 11);
    const pw = mixv(1500, 760, k), phh = pw * 620 / 900, pxc = mixv(CX, 500, k), pyc = mixv(CY - 20, 520, k), pad = pw * 0.035;
    ctx.save();
    camV2(ctx, CX, CY, 1.014 + pk * 0.03);
    shakeAt(ctx, t, pk * 12);
    dimBG(ctx, 1, [1300, 500, 1e3, "rgba(120,255,160,0.2)"]);
    $part(ctx, "lights", CX, CY, W, H, () => {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      godRays(ctx, pxc, pyc, 16, `rgba(190,255,200,${0.1 * k})`, t * 0.3, 1600, 0.4, 16);
      ctx.restore();
    });
    ctx.save();
    ctx.translate(pxc, pyc + Math.sin(t * 1.8) * 6 * k);
    ctx.rotate(-0.07 * k + Math.sin(t * 1.3) * 0.01 * k);
    $part(ctx, "rim", 0, pad * 1.6, pw + pad * 2, phh + pad * 5.2, () => {
      ctx.shadowColor = "rgba(0,0,0,0.55)";
      ctx.shadowBlur = 40;
      ctx.shadowOffsetY = 18;
      ctx.fillStyle = "#fbfbf6";
      $stroke(ctx, "fillRect", -pw / 2 - pad, -phh / 2 - pad, pw + pad * 2, phh + pad * 5.2);
      ctx.shadowColor = "transparent";
    });
    $part(ctx, "figure", 0, 0, pw, phh, () => {
      $stroke(ctx, "drawImage", _finPhoto2.img, -pw / 2, -phh / 2, pw, phh);
    });
    $part(ctx, "byline", 0, phh / 2 + pad * 2.5, pw * 0.94, pw * 0.07, () => {
      ctx.font = `700 ${Math.round(pw * 0.06)}px ${HAND}`;
      ctx.fillStyle = "#334";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      $stroke(ctx, "fillText", "PHOTO FINISH!  " + P.name, 0, phh / 2 + pad * 2.5, pw * 0.94);
    });
    ctx.restore();
    sparkleField(ctx, t, 18, pxc - 480, pyc - 380, pxc + 480, pyc + 420, k);
    if (t >= TT) {
      shardsV2(ctx, 1420, 360, t - TT);
      ringBurst(ctx, 1420, 360, t - TT, { r1: 1100 });
    }
    heroTitle(ctx, t, 1420, 360, lin(t, TT, TT + 0.18), { maxW: 900, pk });
    plateV2(ctx, t, eo(lin(t, TT + 0.28, TT + 0.48)), 1430, 640, 0.94);
    ctx.restore();
    v2Confetti(ctx, t, FIN_BREAK - 0.2, 70, ["#ffd24a", "#ff7aa8", "#7cc8ff", "#9dff8a", "#fff"], 9);
    if (l < 0.2) v2Flash(ctx, (1 - l / 0.2) * 0.9, "#fff");
    if (t >= TT) v2Flash(ctx, (1 - lin(t, TT, TT + 0.1)) * 0.25, "#eaffc0");
  }
  function finSceneV2(ctx, t, still = false) {
    const { ARCX, ARCB, AH, GH } = FIN2, aw = FIN_ARCH.width * AH / FIN_ARCH.height;
    const piece = still ? (ctx2, key, x, y, w, h, paint) => paint() : alertPiece;
    const tr = ctx.createLinearGradient(0, ARCB - 80, 0, ARCB + 80);
    tr.addColorStop(0, "#d2583e");
    tr.addColorStop(1, "#8a2a1e");
    piece(ctx, "plate", CX, ARCB + 62, W + 1800, 276, () => {
      ctx.fillStyle = tr;
      ctx.beginPath();
      ctx.moveTo(-900, ARCB - 36);
      ctx.lineTo(W + 900, ARCB - 76);
      ctx.lineTo(W + 900, ARCB + 200);
      ctx.lineTo(-900, ARCB + 200);
      $stroke(ctx, "fill");
      ctx.strokeStyle = "rgba(255,255,255,0.8)";
      ctx.lineWidth = 5;
      for (const yy of [ARCB - 8, ARCB + 46]) {
        ctx.beginPath();
        ctx.moveTo(-900, yy + 30);
        ctx.lineTo(W + 900, yy - 12);
        $stroke(ctx, "stroke");
      }
    });
    piece(ctx, "item", ARCX, ARCB - AH / 2, aw, AH, () => {
      $stroke(ctx, "drawImage", FIN_ARCH, ARCX - aw / 2, ARCB - AH, aw, AH);
    });
    const ty = ARCB - AH * 0.45, x0 = ARCX - aw * 0.31, x1 = ARCX + aw * 0.31;
    piece(ctx, "ribbon", ARCX, ty + 150 * lin(t, FIN_BREAK, FIN_BREAK + 0.4), x1 - x0, 54 + 280 * lin(t, FIN_BREAK, FIN_BREAK + 0.4), () => {
      ctx.save();
      ctx.strokeStyle = "#ff2a4a";
      ctx.lineWidth = 11;
      ctx.lineCap = "round";
      if (t < FIN_BREAK) {
        const tens = lin(t, FIN_BREAK - 0.12, FIN_BREAK);
        ctx.beginPath();
        ctx.moveTo(x0, ty);
        ctx.quadraticCurveTo(ARCX + 60 * tens, ty + 18 + 30 * tens, x1, ty);
        $stroke(ctx, "stroke");
      } else {
        const l = t - FIN_BREAK;
        for (const sg of [-1, 1]) {
          const xa = sg < 0 ? x0 : x1;
          ctx.beginPath();
          ctx.moveTo(xa, ty);
          for (let j = 1; j <= 12; j++) {
            const u = j / 12;
            ctx.lineTo(xa + (ARCX - xa) * u * (1 - Math.min(1, l * 2.2)) + sg * u * 46 * Math.min(1, l * 3), ty + u * u * 300 * Math.min(1, l * 2.5) + Math.sin(u * 8 + l * 14) * 12 * u);
          }
          $stroke(ctx, "stroke");
        }
      }
      ctx.restore();
    });
    const rk = lin(t, 0.4, FIN_BREAK), sm = sstep(rk), gx = -420 + (ARCX + 50 + 420) * sm + (t > FIN_BREAK ? (t - FIN_BREAK) * 160 : 0), gy = ARCB - GH / 2 + 30 - Math.abs(Math.sin(t * 24)) * 22, lean = 0.13;
    if (GIRL && rk > 0) {
      piece(ctx, "figure", gx, gy, GIRL.width * GH / GIRL.height, GH, () => {
        if (!still && t < FIN_BREAK + 0.1) {
          for (let k = 1; k <= 5; k++) drawImg(ctx, silC(GIRL_SIL, `hsl(${150 + k * 22},100%,70%)`), gx - k * 84, gy + k * 3, GH, lean, 0.26 * (1 - k / 6));
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          for (let i = 0; i < 18; i++) {
            const yy = ARCB - GH + R(i, 1) * (GH - 40), len = 220 + R(i, 2) * 360;
            ctx.fillStyle = `rgba(255,255,255,${0.22 + R(i, 3) * 0.3})`;
            $stroke(ctx, "fillRect", gx - 300 - len - (t * 3400 + R(i, 4) * 900) % 500, yy, len, 3 + R(i, 5) * 3);
          }
          ctx.restore();
        }
        ctx.save();
        outlineV2(ctx, GIRL_SIL, gx, gy, GH, lean, "#22d36a", 9);
        outlineV2(ctx, GIRL_SIL, gx, gy, GH, lean, "#fff", 4, 10);
        drawImg(ctx, GIRL, gx, gy, GH, lean);
        ctx.restore();
      });
      piece(ctx, "confetti", gx - 200, ARCB, 360, 120, () => {
        if (!still) for (let i = 0; i < 8; i++) {
          const l = (t * 4 + R(i, 7)) % 1;
          ctx.fillStyle = `rgba(255,240,220,${0.4 * (1 - l)})`;
          ctx.beginPath();
          ctx.arc(gx - 90 - l * 220, ARCB + 24 - l * 40, 12 + l * 34, 0, 7);
          $stroke(ctx, "fill");
        }
      });
    }
  }
  function v2Pinball(ctx, t) {
    if (!PIN_BOARD) return;
    $sequence(ctx, t, { T: 1e9, exitKind: "whipL", pre: v2PinballScene });
  }
  function v2PinballScene(ctx, t) {
    const T = PIN_T, HIT = T.hit, t5 = T.first + (PIN_HITS.length - 1) * T.step, app = eo(lin(t, 0, 0.3)), TF = HIT + 0.62, TT = TF + 0.3;
    const th = hitStop(t, [HIT], 0.07), l = t - HIT, fe = eio(lin(t, HIT + 0.3, TF + 0.25));
    const bh = 960, bx = mixv(CX, 500, fe), by = 548 + (1 - eback(lin(t, 0, 0.45), 1.3)) * 1100;
    const s = bh / PIN_BOARD.height, py0 = by - bh / 2 + PIN_POCKET[1] * s;
    const reachK = sstep(lin(t, t5, HIT)), z = 1.014 + 0.42 * reachK * (l < 0 ? 1 : 1 - eo(lin(l, 0.08, 0.5))) + (l >= 0 ? Math.exp(-l * 9) * 0.06 : 0);
    const pk = decay(t, [[HIT, 1], [TT, 0.8]], 10);
    ctx.save();
    camV2(ctx, bx, mixv(by, py0 - 60, reachK * (l < 0 ? 1 : 1 - eo(lin(l, 0.08, 0.5)))), z);
    shakeAt(ctx, t, pk * 18);
    dimBG(ctx, app, [bx, by, 900, t >= HIT ? "rgba(255,210,90,0.32)" : "rgba(90,220,255,0.2)"]);
    $part(ctx, "lights", CX, CY, W, H, () => {
      if (t >= HIT) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        godRays(ctx, bx, py0, 18, `rgba(255,190,50,${0.17 * Math.min(1, l * 4)})`, t * 0.4, 1700, 0.42, 16);
        ctx.restore();
      }
    });
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(-0.025 * fe + (t < 0.6 ? Math.sin(t * 30) * 0.01 * (1 - lin(t, 0.3, 0.6)) : 0));
    ctx.translate(-bx, -by);
    const [px, py] = pinBoardV2(ctx, th, bx, by, bh);
    const rk = lin(l, 0.5, 0.85);
    if (rk > 0) {
      const s2 = popK(rk, 2.2), yy = py - 150 - 190 * eo(rk);
      $part(ctx, "lights", px, yy, 520, 520, () => {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        godRays(ctx, px, yy, 14, "rgba(255,240,170,0.28)", -t * 0.8, 260, 0.45, 6);
        ctx.restore();
      });
      ctx.save();
      ctx.translate(px, yy);
      ctx.scale(s2, s2);
      $part(ctx, "figure", 0, 0, 256, 256, () => bustSafe(ctx, 0, 0, 128, t));
      ctx.restore();
    }
    ctx.restore();
    if (t > t5 && l < 0) wordV2(ctx, "チャンス!", bx + 420, py0 - 300, lin(t, t5, t5 + 0.14), { s: 0.56, fill: Math.floor(t * 12) % 2 ? "#ff3a4a" : "#ffe14a", beat: Math.sin(t * 26) * 0.03, rot: -0.1 });
    if (l >= 0 && l < 0.75) {
      ctx.save();
      ctx.globalAlpha = 1 - lin(l, 0.55, 0.75);
      wordV2(ctx, "入賞!!", px + 20, py - 250, lin(l, 0, 0.14), { s: 1.05, fill: "#ffd21a", rot: -0.08 });
      ctx.restore();
      ringBurst(ctx, px, py, l, { r1: 1200, dur: 0.45 });
      $part(ctx, "star", px, py, 760, 720, () => sparkBurst(ctx, px, py - 40, l, 20, 2, "#fff6c0"));
    }
    if (t >= TT) {
      shardsV2(ctx, 1350, 370, t - TT);
      ringBurst(ctx, 1350, 370, t - TT, { r1: 1100 });
    }
    heroTitle(ctx, t, 1350, 370, lin(t, TT, TT + 0.18), { maxW: 980, pk });
    plateV2(ctx, t, eo(lin(t, TT + 0.28, TT + 0.48)), 1360, 650, 1);
    ctx.restore();
    if (l >= 0) v2Flash(ctx, (1 - lin(l, 0, 0.14)) * 0.55, "#fff6c0");
    if (t >= TT) v2Flash(ctx, (1 - lin(t, TT, TT + 0.1)) * 0.25, "#eaffc0");
  }
  function pinBoardV2(ctx, t, bx, by, bh) {
    const T = PIN_T, HIT = T.hit, s = bh / PIN_BOARD.height, bw = PIN_BOARD.width * s, t5 = T.first + (PIN_HITS.length - 1) * T.step, reach = t > t5 && t < HIT;
    const toS = (p) => [bx - bw / 2 + p[0] * s, by - bh / 2 + p[1] * s], [px, py] = toS(PIN_POCKET), BR = 18 * s;
    $part(ctx, "item", bx, by, bw, bh, () => {
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.55)";
      ctx.shadowBlur = 40;
      ctx.shadowOffsetY = 18;
      $stroke(ctx, "drawImage", PIN_BOARD, bx - bw / 2, by - bh / 2, bw, bh);
      ctx.restore();
      for (let i = 0; i < PIN_HITS.length; i++) {
        const l = t - (T.first + i * T.step);
        if (l < 0 || l > 0.3) continue;
        const p = toS([PIN_HITS[i][0], PIN_HITS[i][1] + 26]), q = l / 0.3;
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const gg = ctx.createRadialGradient(p[0], p[1], 0, p[0], p[1], 34 * s * 1.6);
        gg.addColorStop(0, `rgba(255,250,210,${0.95 * (1 - q)})`);
        gg.addColorStop(1, "rgba(255,230,120,0)");
        ctx.fillStyle = gg;
        $stroke(ctx, "fillRect", p[0] - 80, p[1] - 80, 160, 160);
        ctx.restore();
        ctx.save();
        ctx.strokeStyle = `rgba(255,255,255,${1 - q})`;
        ctx.lineWidth = 5 * (1 - q) + 1;
        ctx.beginPath();
        ctx.arc(p[0], p[1], (10 + 34 * eo(q)) * s * 1.3, 0, 7);
        $stroke(ctx, "stroke");
        ctx.restore();
      }
      $part(ctx, "lights", px, py, bw * 0.5, 160 * s, () => {
        for (let i = 0; i < PIN_BULBS.length; i++) {
          let on = 0;
          if (reach) on = Math.floor((t - t5) * 22) % PIN_BULBS.length === i ? 1 : 0.15;
          else if (t >= HIT) on = (Math.floor((t - HIT) * 12) + i) % 2 ? 1 : 0.45;
          if (!on) continue;
          const b = toS(PIN_BULBS[i]), r = 34 * s * 1.3;
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          const gg = ctx.createRadialGradient(b[0], b[1], 0, b[0], b[1], r);
          gg.addColorStop(0, `rgba(255,248,200,${on})`);
          gg.addColorStop(0.4, `rgba(255,200,120,${0.6 * on})`);
          gg.addColorStop(1, "rgba(255,160,80,0)");
          ctx.fillStyle = gg;
          $stroke(ctx, "fillRect", b[0] - r, b[1] - r, r * 2, r * 2);
          ctx.restore();
        }
      });
      for (let k = 4; k >= 0; k--) {
        const bp = pinBallPos(t - k * 0.016);
        if (!bp) continue;
        const p = toS(bp);
        celBall(ctx, p[0], p[1], BR, k ? 0.16 * (5 - k) / 4 : 1);
      }
      if (t >= HIT) {
        const l = t - HIT;
        $part(ctx, "lights", px, py - 380 * s, 140 * s, 760 * s, () => {
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          ctx.filter = "blur(14px)";
          const bm = ctx.createLinearGradient(0, py, 0, py - 760 * s);
          bm.addColorStop(0, `rgba(255,236,170,${0.55 * Math.min(1, l * 5) * (1 - lin(l, 1.2, 2.2))})`);
          bm.addColorStop(1, "rgba(255,236,170,0)");
          ctx.fillStyle = bm;
          $stroke(ctx, "fillRect", px - 70 * s, py - 760 * s, 140 * s, 760 * s);
          ctx.restore();
        });
        const lip = toS([0, 724])[1], tl = toS([95, 0])[0], tr = toS([550, 0])[0];
        $part(ctx, "confetti", (tl + tr) / 2, (py + lip) / 2, tr - tl, Math.abs(lip - py) + BR * 2, () => {
          ctx.save();
          ctx.beginPath();
          ctx.rect(bx - bw, by - bh, bw * 2, lip - (by - bh));
          ctx.clip();
          for (let i = 0; i < 40; i++) {
            const q = l - (0.05 + R(i, 3) * 1.4);
            if (q < 0 || q > 0.8) continue;
            const x = px + (R(i, 5) - 0.5) * 620 * s * q, y = py + 30 * s + (-300 * q + 1700 * q * q) * s;
            celBall(ctx, clamp(x, tl, tr), y, BR * 0.9);
          }
          ctx.restore();
          const pile = Math.min(20, Math.floor(l * 14));
          for (let i = 0; i < pile; i++) celBall(ctx, tl + 20 * s + R(i, 8) * (tr - tl - 40 * s), lip - BR * 0.6 - (i > 10 ? BR * 1.4 : 0), BR * 0.9);
        });
      }
    });
    return [px, py, s, bw];
  }
  function celBall(ctx, x, y, r, a = 1) {
    ctx.save();
    ctx.globalAlpha *= a;
    ctx.fillStyle = "#c8cedb";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 7);
    $stroke(ctx, "fill");
    ctx.save();
    ctx.clip();
    ctx.fillStyle = "#8f97aa";
    ctx.beginPath();
    ctx.arc(x + r * 0.35, y + r * 0.4, r * 0.95, 0, 7);
    $stroke(ctx, "fill");
    ctx.restore();
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.ellipse(x - r * 0.35, y - r * 0.38, r * 0.32, r * 0.22, -0.6, 0, 7);
    $stroke(ctx, "fill");
    ctx.lineWidth = Math.max(2, r * 0.16);
    ctx.strokeStyle = "#2b2442";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 7);
    $stroke(ctx, "stroke");
    ctx.restore();
  }
  function v2Cards(ctx, t) {
    if (!CARD_BACK) return;
    $sequence(ctx, t, { T: 1e9, exitKind: "slice", pre: v2CardsScene });
  }
  function v2CardsScene(ctx, t) {
    const F3 = 2, CH = 600, Y0 = 545, after = t - F3, charge = lin(t, 1.3, F3), app = eo(lin(t, 0, 0.3));
    const fe = eio(lin(after, 0.42, 0.95)), TT = F3 + 0.74;
    const pk = decay(t, [[0.8, 0.25], [1.05, 0.25], [F3, 1], [TT, 0.8]], 11);
    ctx.save();
    camV2(ctx, CX, Y0, 1.014 + 0.1 * sstep(charge) * (after < 0 ? 1 : 1 - eo(lin(after, 0, 0.3))) + pk * 0.03);
    shakeAt(ctx, t, pk * 18 + (after < 0 ? charge * 5 : 0));
    dimBG(ctx, app, [CX, Y0, 1e3, "rgba(110,120,255,0.3)"]);
    const sx = mixv(CX, 540, fe), sy = mixv(Y0, 545, fe);
    if (charge > 0) {
      $part(ctx, "lights", CX, CY, W, H, () => {
        const a = after < 0 ? charge : 0.75;
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        for (let h = 0; h < 6; h++) godRays(ctx, sx, sy, 6, `hsla(${(h * 60 + t * 160) % 360},100%,60%,${0.11 * a})`, t * 0.7 + h * Math.PI / 18, 1700, 0.45, 14);
        const gr = ctx.createRadialGradient(sx, sy, 0, sx, sy, 520 + 240 * a);
        gr.addColorStop(0, `rgba(255,240,180,${0.5 * a})`);
        gr.addColorStop(1, "rgba(255,200,120,0)");
        ctx.fillStyle = gr;
        $stroke(ctx, "fillRect", -80, -80, W + 160, H + 160);
        ctx.restore();
      });
    }
    const cards = [{ x: CX - 500, t0: 0.1, flip: 0.8, kind: "r1", dir: -1 }, { x: CX + 500, t0: 0.19, flip: 1.05, kind: "r2", dir: 1 }, { x: CX, t0: 0.28, flip: F3, kind: "ssr", dir: 0 }];
    for (const c of cards) {
      const dk = lin(t, c.t0, c.t0 + 0.42);
      if (dk <= 0) continue;
      const k = eback(dk, 1.3);
      let x = CX + (c.x - CX) * k, y = 1500 - (1500 - Y0) * k, rot = (1 - k) * (c.dir || 0.4) * 0.7, s = 1, al = 1;
      const ssr = c.kind === "ssr", fd = ssr ? 0.26 : 0.2, fk = lin(t, c.flip, c.flip + fd);
      if (ssr) {
        if (after >= 0) {
          const up = eback(lin(after, 0, 0.32), 1.8);
          s = 1 + 0.2 * up + (860 / CH - 1.2) * fe;
          x = sx;
          y = sy - 20 * up * (1 - fe) + Math.sin(t * 1.7) * 7 * fe;
          rot = -0.06 * fe + Math.sin(t * 1.3) * 0.012 * fe;
        } else if (charge > 0) {
          x += Math.sin(t * 60) * 7 * charge;
          rot += Math.sin(t * 47) * 0.035 * charge;
          s = 1 + 0.05 * charge;
        }
      } else {
        if (charge > 0 && after < 0) al = 1 - 0.45 * charge;
        if (after >= 0) {
          const q = ei(lin(after, 0, 0.4));
          x += c.dir * q * 1100;
          y -= q * 160;
          rot += c.dir * q * 1.6;
          al = 0.55 * (1 - q);
        }
      }
      const sq = Math.abs(Math.cos(Math.PI * fk)) || 1e-3, lift = Math.sin(Math.PI * fk);
      ctx.save();
      ctx.globalAlpha = al;
      ctx.translate(x, y - lift * 30);
      ctx.rotate(rot);
      ctx.scale(s * sq * (1 + lift * 0.06), s * (1 + lift * 0.06));
      $part(ctx, "item", 0, 0, CARD_BACK.width * CH / CARD_BACK.height, CH, () => {
        ctx.shadowColor = "rgba(0,0,0,0.5)";
        ctx.shadowBlur = 34;
        ctx.shadowOffsetY = 16 + lift * 20;
        if (fk < 0.5) {
          const bw = CARD_BACK.width * CH / CARD_BACK.height;
          $stroke(ctx, "drawImage", CARD_BACK, -bw / 2, -CH / 2, bw, CH);
        } else {
          ctx.shadowColor = "transparent";
          const r = cardFace(ctx, ssr ? "ssr" : "r", CH, t, c.kind);
          if (ssr && r) {
            ctx.globalAlpha = al * lin(after, 0.3, 0.5);
            ctx.font = `900 ${Math.round(CH * 0.06)}px 'Noto Sans TC'`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillStyle = "#5a3000";
            $part(ctx, "byline", 0, r.plateY, r.w * 0.56, CH * 0.07, () => $stroke(ctx, "fillText", P.name, 0, r.plateY, r.w * 0.56));
          }
        }
      });
      ctx.restore();
      if (!ssr) $part(ctx, "star", x, y, 400, 400, () => sparkBurst(ctx, x, y, (t - c.flip) * 1.4, 10, 0.8, "#cfe8ff"));
    }
    if (after >= 0) {
      ringBurst(ctx, CX, Y0, after, { r1: 1500, dur: 0.45 });
      $part(ctx, "star", CX, Y0 - 40, 1100, 940, () => sparkBurst(ctx, CX, Y0 - 40, after, 22, 2.2, "#fff6c0"));
      sparkleField(ctx, t, 26, sx - 420, sy - 480, sx + 420, sy + 480, Math.min(1, after * 3));
      if (t >= TT) {
        shardsV2(ctx, 1340, 370, t - TT);
        ringBurst(ctx, 1340, 370, t - TT, { r1: 1100 });
      }
      heroTitle(ctx, t, 1340, 370, lin(t, TT, TT + 0.18), { maxW: 980, pk });
      plateV2(ctx, t, eo(lin(t, TT + 0.28, TT + 0.48)), 1350, 650, 1);
    }
    ctx.restore();
    if (after >= 0) v2Confetti(ctx, t, F3 + 0.05, 60, ["#ffe27a", "#ff9ad0", "#8fd8ff", "#ffffff", "#c8a0ff"], 11);
    if (after >= 0) v2Flash(ctx, (1 - lin(after, 0, 0.16)) * 0.6, "#fff3c0");
    if (t >= TT) v2Flash(ctx, (1 - lin(t, TT, TT + 0.1)) * 0.25, "#eaffc0");
  }
  function scenePanel(ctx, t) {
    const D = CFG.dur, pal = PAL[CFG.pal];
    const open = eo5(lin(t, 0.04, 0.3)), close = ei(lin(t, D - 0.42, D - 0.1)), vis = open * (1 - close);
    if (vis <= 0) return;
    const hh = 270 * vis, sl = 46;
    const f = Math.floor(t * 60), pk = Math.exp(-Math.max(0, t - 0.42) * 12) * (t >= 0.42 ? 1 : 0);
    ctx.save();
    ctx.translate((R(f, 1) - 0.5) * pk * 16, (R(f, 2) - 0.5) * pk * 16);
    $part(ctx, "backdrop", CX, CY, W, H, () => {
      ctx.fillStyle = `rgba(0,0,0,${0.35 * vis})`;
      $stroke(ctx, "fillRect", -20, -20, W + 40, H + 40);
    });
    const band = () => {
      ctx.beginPath();
      ctx.moveTo(-20, CY - hh + sl);
      ctx.lineTo(W + 20, CY - hh - sl);
      ctx.lineTo(W + 20, CY + hh - sl);
      ctx.lineTo(-20, CY + hh + sl);
      ctx.closePath();
    };
    $part(ctx, "ribbon", CX, CY, W, hh * 2 + sl * 2, () => {
      ctx.save();
      band();
      ctx.clip();
      palBG(ctx, t + 4, pal, 720, CY);
      coins(ctx, t - 0.42 + T_HIT);
      ctx.restore();
    });
    $part(ctx, "rim", CX, CY - hh, W, 98, () => {
      ctx.save();
      ctx.lineWidth = 8;
      ctx.strokeStyle = pal.edge[0];
      ctx.shadowColor = pal.glow;
      ctx.shadowBlur = 24;
      ctx.beginPath();
      ctx.moveTo(-20, CY - hh + sl);
      ctx.lineTo(W + 20, CY - hh - sl);
      $stroke(ctx, "stroke");
      ctx.restore();
    });
    const gk = lin(t, 0.36, 0.62);
    if (gk > 0) $part(ctx, "figure", 1490 + (1 - eo5(gk)) * 800, 450, 840, 720, () => {
      if (gk > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(-20, -20);
        ctx.lineTo(W + 20, -20);
        ctx.lineTo(W + 20, CY + hh - sl);
        ctx.lineTo(-20, CY + hh + sl);
        ctx.closePath();
        ctx.clip();
        const gx = 1490 + (1 - eo5(gk)) * 800, gy = 900, gh = 1600 + Math.sin(t * 3) * 10;
        ctx.globalAlpha = 1 - close;
        neonOutline(ctx, GIRL_SIL, gx, gy, gh, t, 0.03);
        drawImg(ctx, GIRL, gx, gy, gh, 0.03, 1 - close);
        ctx.restore();
      }
    });
    $part(ctx, "rim", CX, CY + hh, W, 98, () => {
      ctx.save();
      ctx.lineWidth = 8;
      ctx.strokeStyle = pal.edge[0];
      ctx.shadowColor = pal.glow;
      ctx.shadowBlur = 24;
      ctx.beginPath();
      ctx.moveTo(-20, CY + hh + sl);
      ctx.lineTo(W + 20, CY + hh - sl);
      $stroke(ctx, "stroke");
      ctx.restore();
    });
    const tk = lin(t, 0.26, 0.44);
    if (tk > 0) {
      const s = tk < 1 ? 2.4 - 1.4 * eback(tk, 1.4) : 1 + pk * 0.06;
      ctx.save();
      ctx.globalAlpha = 1 - close;
      titleText(ctx, t + 3.6, 690, CY - 60, s * 1.05, -0.05);
      ctx.restore();
    }
    subLine(ctx, t, eo(lin(t, 0.55, 0.75)) * (1 - close), 700, CY + 150, 1.05);
    ctx.restore();
    if (t < 0.16) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = `rgba(255,255,255,${1 - t / 0.16})`;
      $stroke(ctx, "fillRect", 0, CY - 6 - 30 * t / 0.16, W, 12 + 60 * t / 0.16);
      ctx.restore();
    }
    if (t >= 0.42) flash(ctx, (1 - lin(t, 0.42, 0.52)) * 0.3, "#eaffc0");
  }
  function vNeon(ctx, t) {
    const fT = "500 74px 'Noto Sans TC'", fN = "500 64px 'Noto Sans TC'", fM = `400 44px ${HAND}`;
    ctx.letterSpacing = "10px";
    ctx.font = fT;
    const tW0 = ctx.measureText(CFG.title).width;
    ctx.font = fN;
    const nW0 = ctx.measureText("×" + (window.alertQuantity ?? (CFG.n || 1))).width;
    ctx.letterSpacing = "5px";
    ctx.font = fM;
    const mW0 = ctx.measureText(nameLine()).width;
    ctx.letterSpacing = "0px";
    const w = Math.max(640, 245 + Math.max(tW0 + 24 + nW0, mW0) + 50), h = 290, cx = 60 + w / 2, cy = 850;
    const D = CFG.dur, OFF = D - 0.45, app = eo5(lin(t, 0, 0.22)), fade = 1 - lin(t, D - 0.2, D - 0.02);
    ctx.save();
    ctx.globalAlpha = app * fade;
    ctx.translate(cx, cy);
    $part(ctx, "plate", 0, 0, w, h, () => {
      const bg = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
      bg.addColorStop(0, "rgba(18,12,34,0.92)");
      bg.addColorStop(1, "rgba(8,6,18,0.92)");
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, 26);
      $stroke(ctx, "fill");
    });
    $part(ctx, "accent", 0, 0, w - 20, h - 16, () => {
      ctx.strokeStyle = "rgba(255,255,255,0.05)";
      ctx.lineWidth = 1;
      for (let i = -h / 2 + 24; i < h / 2; i += 24) {
        ctx.beginPath();
        ctx.moveTo(-w / 2 + 10, i);
        ctx.lineTo(w / 2 - 10, i);
        $stroke(ctx, "stroke");
      }
    });
    $part(ctx, "badge", 0, 0, w - 26, h - 26, () => {
      ctx.fillStyle = "#555";
      for (const [sx, sy] of [[-w / 2 + 18, -h / 2 + 18], [w / 2 - 18, -h / 2 + 18], [-w / 2 + 18, h / 2 - 18], [w / 2 - 18, h / 2 - 18]]) {
        ctx.beginPath();
        ctx.arc(sx, sy, 5, 0, 7);
        $stroke(ctx, "fill");
      }
    });
    const frameOn = neonOn(t, 0.3, 1, OFF), titleOn = neonOn(t, 0.55, 2, OFF), numOn = neonOn(t, 0.8, 3, OFF), nameOn = neonOn(t, 1, 4, OFF);
    ctx.save();
    ctx.globalAlpha = app * fade * (frameOn ? 1 : 0.25);
    $part(ctx, "figure", -w / 2 + 120, 0, 184, 184, () => drawBust(ctx, -w / 2 + 120, 0, 82, t));
    ctx.restore();
    $part(ctx, "rim", -w / 2 + 120, 0, 200, 200, () => {
      neonStroke(ctx, (m) => {
        ctx.beginPath();
        ctx.arc(-w / 2 + 120, 0, 96, 0, 7);
        ctx[m]();
      }, "#7cc8ff", frameOn, t, 1);
    });
    ctx.textBaseline = "middle";
    const tx = -w / 2 + 245;
    ctx.letterSpacing = "10px";
    ctx.font = fT;
    $part(ctx, "heading", tx + tW0 / 2, -50, Math.max(1, tW0), 74, () => neonText(ctx, CFG.title, tx, -50, "#ff4ac0", titleOn, t, 2));
    const tW = ctx.measureText(CFG.title).width;
    ctx.font = fN;
    $part(ctx, "amount", tx + tW + 24 + nW0 / 2, -46, Math.max(1, nW0), 64, () => neonText(ctx, "×" + (window.alertQuantity ?? (CFG.n || 1)), tx + tW + 24, -46, "#ffd400", numOn, t, 3));
    ctx.letterSpacing = "5px";
    ctx.font = fM;
    $part(ctx, "byline", tx + mW0 / 2, 54, Math.max(1, mW0), 44, () => neonText(ctx, nameLine(), tx, 54, "#5cff8a", nameOn, t, 4));
    ctx.letterSpacing = "0px";
    const sp = lin(t, 1.2, 1.7);
    if (sp > 0 && sp < 1) {
      const a = sp * Math.PI * 2 - Math.PI / 2;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      $part(ctx, "star", -w / 2 + 120 + Math.cos(a) * 96, Math.sin(a) * 96, 52, 52, () => star4(ctx, -w / 2 + 120 + Math.cos(a) * 96, Math.sin(a) * 96, 26, "#fff", 1));
      ctx.restore();
    }
    ctx.restore();
  }
  function neonText(ctx, text, x, y, col, on, t, id) {
    ctx.save();
    if (!on) {
      ctx.fillStyle = "rgba(255,255,255,0.10)";
      $stroke(ctx, "fillText", text, x, y);
      ctx.restore();
      return;
    }
    ctx.globalAlpha = 0.9 + 0.1 * Math.sin(t * 47 + id * 3);
    ctx.shadowColor = col;
    ctx.shadowBlur = 22;
    ctx.fillStyle = col;
    ctx.globalAlpha *= 0.55;
    $stroke(ctx, "fillText", text, x, y);
    ctx.globalAlpha = 0.95;
    ctx.shadowBlur = 6;
    ctx.fillStyle = col;
    $stroke(ctx, "fillText", text, x, y);
    ctx.shadowBlur = 0;
    ctx.fillStyle = "rgba(255,255,255,0.78)";
    $stroke(ctx, "fillText", text, x + 0.5, y - 0.5);
    ctx.restore();
  }
  function vPlane(ctx, t) {
    const D = CFG.dur, P0 = [-200, 980], P1 = [760, 560], P2 = [980, 1040], P3 = [430, 820], FLY = 1.1, UNF = 1.45, FOLD = D - 0.85, pal = PAL[CFG.pal];
    const lx = 430, ly = 830, w = 560, h = 270;
    if (t < UNF) {
      const u = eo(lin(t, 0, FLY)), [x, y] = bez(P0, P1, P2, P3, u), [x2, y2] = bez(P0, P1, P2, P3, Math.min(1, u + 0.01));
      const trail = [];
      let left = x, top = y, right = x, bottom = y;
      for (let j = 0; j <= 30; j++) {
        const [px, py] = bez(P0, P1, P2, P3, Math.max(0, u - 0.35 + j / 30 * 0.35));
        trail.push([px, py]);
        left = Math.min(left, px);
        right = Math.max(right, px);
        top = Math.min(top, py);
        bottom = Math.max(bottom, py);
      }
      $part(ctx, "effect", (left + right) / 2, (top + bottom) / 2, right - left + 4, bottom - top + 4, () => {
        ctx.save();
        ctx.strokeStyle = "rgba(255,255,255,0.7)";
        ctx.lineWidth = 4;
        ctx.setLineDash([14, 12]);
        ctx.beginPath();
        trail.forEach(([px, py], j) => j ? ctx.lineTo(px, py) : ctx.moveTo(px, py));
        ctx.globalAlpha = 1 - lin(t, FLY, UNF);
        $stroke(ctx, "stroke");
        ctx.setLineDash([]);
        ctx.restore();
      });
      const shrink = 1 - lin(t, FLY, FLY + 0.2);
      if (shrink > 0) planeDraw(ctx, x, y, Math.atan2(y2 - y, x2 - x), 1.7 * shrink, t * 6);
    }
    if (t >= FLY + 0.1) {
      const a = lin(t, FLY + 0.1, FLY + 0.3), b = lin(t, FLY + 0.25, UNF + 0.1), fa = lin(t, FOLD, FOLD + 0.25), fb = lin(t, FOLD + 0.15, FOLD + 0.4);
      const sx = eo(a) * (1 - ei(fb)), sy = (0.06 + 0.94 * eback(b, 1.4)) * (1 - ei(fa) * 0.94);
      if (sx > 0.01) {
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(-0.04);
        ctx.scale(sx, sy);
        $part(ctx, "paper", 0, 0, w, h, () => {
          ctx.save();
          ctx.shadowColor = "rgba(0,0,0,0.3)";
          ctx.shadowBlur = 22;
          ctx.shadowOffsetY = 10;
          ctx.fillStyle = "#fffdf7";
          $stroke(ctx, "fillRect", -w / 2, -h / 2, w, h);
          ctx.restore();
        });
        $part(ctx, "accent", 0, 0, w, h, () => {
          ctx.strokeStyle = "rgba(0,0,0,0.06)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(-w / 2, 0);
          ctx.lineTo(w / 2, 0);
          ctx.moveTo(0, -h / 2);
          ctx.lineTo(0, h / 2);
          $stroke(ctx, "stroke");
        });
        $part(ctx, "rim", 0, 0, w - 22, h - 22, () => {
          ctx.strokeStyle = "#7cc8ff";
          ctx.lineWidth = 6;
          $stroke(ctx, "strokeRect", -w / 2 + 14, -h / 2 + 14, w - 28, h - 28);
        });
        const tw = lin(t, UNF + 0.05, UNF + 0.5);
        if (tw > 0) {
          ctx.save();
          ctx.font = `700 72px ${HAND}`;
          ctx.textBaseline = "middle";
          const W2 = ctx.measureText(CFG.title).width;
          $part(ctx, "heading", -w / 2 + 44 + W2 / 2, -38, Math.max(1, W2), 72, () => {
            ctx.beginPath();
            ctx.rect(-w / 2 + 40, -h / 2, W2 * tw + 10, h);
            ctx.clip();
            ctx.fillStyle = "#2a4a8a";
            $stroke(ctx, "fillText", CFG.title, -w / 2 + 44, -38);
          });
          ctx.restore();
        }
        const nw = lin(t, UNF + 0.4, UNF + 0.8);
        if (nw > 0) {
          ctx.save();
          ctx.font = `700 38px ${HAND}`;
          ctx.textBaseline = "middle";
          {
            const _w = ctx.measureText(nameLine()).width, _av = w - 92;
            if (_w > _av) ctx.font = `700 ${Math.floor(38 * _av / _w)}px ${HAND}`;
          }
          const W2 = ctx.measureText(nameLine()).width;
          $part(ctx, "byline", -w / 2 + 44 + W2 / 2, 50, Math.max(1, W2), 38, () => {
            ctx.beginPath();
            ctx.rect(-w / 2 + 40, 0, W2 * nw + 10, h);
            ctx.clip();
            ctx.fillStyle = "#d04a6a";
            $stroke(ctx, "fillText", nameLine(), -w / 2 + 44, 50);
          });
          ctx.restore();
        }
        const bk = lin(t, UNF + 0.15, UNF + 0.4);
        if (bk > 0) {
          ctx.save();
          ctx.translate(w / 2 - 70, -h / 2 + 50);
          ctx.rotate(0.15 + Math.sin(t * 4) * 0.05);
          const s = eback(bk, 2.2);
          ctx.scale(s, s);
          $part(ctx, "figure", 0, 0, 152, 152, () => drawBust(ctx, 0, 0, 66, t));
          ctx.restore();
        }
        ctx.restore();
      }
    }
    if (t >= FOLD + 0.35) {
      const l = lin(t, FOLD + 0.35, D - 0.02), x = lx + eo(l) * 1700, y = ly - eo(l) * 900 + Math.sin(l * 6) * 40;
      planeDraw(ctx, x, y, -0.5, 1.7, t * 6);
    }
  }
  function planeDraw(ctx, x, y, ang, s, roll) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.scale(s, s * (0.7 + 0.3 * Math.cos(roll)));
    $part(ctx, "vehicle", 6, -1, 83, 53, () => {
      ctx.lineJoin = "round";
      ctx.strokeStyle = "#4a5a7a";
      ctx.lineWidth = 2.5;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.moveTo(46, 0);
      ctx.lineTo(-34, -26);
      ctx.lineTo(-20, 0);
      ctx.closePath();
      $stroke(ctx, "fill");
      $stroke(ctx, "stroke");
      ctx.fillStyle = "#dfe8f6";
      ctx.beginPath();
      ctx.moveTo(46, 0);
      ctx.lineTo(-34, 24);
      ctx.lineTo(-20, 0);
      ctx.closePath();
      $stroke(ctx, "fill");
      $stroke(ctx, "stroke");
      ctx.fillStyle = "#c4d2ea";
      ctx.beginPath();
      ctx.moveTo(46, 0);
      ctx.lineTo(-20, 0);
      ctx.lineTo(-30, 8);
      ctx.closePath();
      $stroke(ctx, "fill");
      $stroke(ctx, "stroke");
    });
    ctx.restore();
  }
  function vGacha(ctx, t) {
    if (!GACHA_BODY) return;
    const D = CFG.dur, mx = 270, base = 1052, pal = PAL[CFG.pal], app = eo5(lin(t, 0, 0.35)), out = ei(lin(t, D - 0.5, D - 0.05));
    const bodyH = 440, sc = bodyH / GACHA_BODY.height, bodyW = GACHA_BODY.width * sc;
    const ox = (1 - app) * -520 - out * 620;
    const CR0 = 0.45, CR1 = 1.1, crank = eo(lin(t, CR0, CR1)) * Math.PI * 2, cranking = t > CR0 && t < CR1 + 0.05;
    const jx = cranking ? Math.sin(t * 55) * 2.5 : 0, jr = cranking ? Math.sin(t * 43) * 6e-3 : 0;
    ctx.save();
    ctx.globalAlpha = 1 - out;
    ctx.translate(ox, 0);
    $part(ctx, "backdrop", mx, base + 2, bodyW, 32, () => {
      ctx.fillStyle = "rgba(0,0,0,0.3)";
      ctx.beginPath();
      ctx.ellipse(mx, base + 2, bodyW * 0.5, 16, 0, 0, 7);
      $stroke(ctx, "fill");
    });
    ctx.save();
    ctx.translate(mx + jx, base);
    ctx.rotate(jr);
    $part(ctx, "item", 0, -bodyH / 2, bodyW, bodyH, () => $stroke(ctx, "drawImage", GACHA_BODY, -bodyW / 2, -bodyH, bodyW, bodyH));
    if (GACHA_HANDLE) {
      const hw = GACHA_GEO.hw * bodyW, hh = GACHA_HANDLE.height * hw / GACHA_HANDLE.width;
      ctx.save();
      ctx.translate((GACHA_GEO.sx - 0.5) * bodyW, -bodyH + GACHA_GEO.sy * bodyH);
      ctx.rotate(crank);
      $part(ctx, "accent", (0.5 - GACHA_GEO.px) * hw, 0, hw, hh, () => $stroke(ctx, "drawImage", GACHA_HANDLE, -hw * GACHA_GEO.px, -hh * 0.5, hw, hh));
      ctx.restore();
    }
    ctx.restore();
    const DROP = 1.15, OPENC = 1.75, chuteX = mx, chuteY = base - bodyH + GACHA_GEO.chute * bodyH, capW = 96, floorY = base - 30;
    if (t >= DROP) {
      const l = t - DROP;
      let cx2, cy2, rot;
      const emerge = eo(lin(l, 0, 0.12));
      cx2 = chuteX + Math.min(l, 0.65) / 0.65 * 270 * eo(Math.min(1, l / 0.65));
      if (l < 0.12) cy2 = chuteY + 10;
      else {
        const b = l - 0.12;
        cy2 = floorY - Math.abs(Math.sin(b * 8.5 + 0.6)) * 80 * Math.exp(-b * 5.5);
        cy2 = Math.min(cy2, floorY);
      }
      rot = t < OPENC ? (cx2 - chuteX) / 48 : 270 / 48;
      let top = [0, 0, 0, 1];
      if (t >= OPENC) {
        const q = t - OPENC;
        top = [q * 160, -q * 640 + q * q * 950, -q * 7 - 270 / 48, 1 - lin(q, 0.5, 0.8)];
      }
      const sz = capW * (0.5 + 0.5 * emerge);
      $part(ctx, "plate", cx2, base - 8, sz * 0.9, 16, () => {
        ctx.fillStyle = "rgba(0,0,0,0.25)";
        ctx.beginPath();
        ctx.ellipse(cx2, base - 8, sz * 0.45, 8, 0, 0, 7);
        $stroke(ctx, "fill");
      });
      if (t >= OPENC) {
        const q = t - OPENC;
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.filter = "blur(10px)";
        if (q * 1.1 < 1) $part(ctx, "lights", cx2, cy2 - 50, 600, 600, () => {
          const gr = ctx.createRadialGradient(cx2, cy2 - 50, 0, cx2, cy2 - 50, 300);
          gr.addColorStop(0, `rgba(255,250,210,${0.9 * Math.max(0, 1 - q * 1.1)})`);
          gr.addColorStop(1, "rgba(255,240,180,0)");
          ctx.fillStyle = gr;
          $stroke(ctx, "fillRect", cx2 - 320, cy2 - 360, 640, 640);
        });
        if (q * 0.8 < 1) $part(ctx, "effect", cx2, cy2 - 40, 1e3, 1e3, () => {
          godRays(ctx, cx2, cy2 - 40, 14, `rgba(255,240,190,${0.22 * Math.max(0, 1 - q * 0.8)})`, q * 0.5, 500, 0.35, 10);
        });
        ctx.restore();
        const s = eback(lin(t, OPENC, OPENC + 0.3), 2.2);
        ctx.save();
        ctx.translate(cx2, cy2 - 150);
        ctx.scale(s, s);
        $part(ctx, "figure", 0, 0, 204, 204, () => drawBust(ctx, 0, 0, 92, t));
        ctx.restore();
      }
      capsuleImg(ctx, cx2, cy2, sz, t < OPENC ? rot : 0, top);
      if (t >= OPENC) {
        const q = t - OPENC;
        smallBurst(ctx, cx2, cy2 - 120, q, 14, 1.1, "#fff6c0");
        const tk = lin(t, OPENC + 0.15, OPENC + 0.35);
        if (tk > 0) {
          const ss = tk < 1 ? 1.6 - 0.6 * eback(tk, 1.6) : 1;
          ctx.save();
          ctx.translate(cx2 + 120, cy2 - 205);
          ctx.scale(ss, ss);
          smallTitle(ctx, t, CFG.title, 0, 0, 76, pal, "left", 0, "heading");
          ctx.restore();
        }
        const nk = eo(lin(t, OPENC + 0.35, OPENC + 0.55));
        if (nk > 0) {
          ctx.save();
          ctx.globalAlpha = (1 - out) * nk;
          ctx.font = "900 38px 'Noto Sans TC'";
          ctx.textAlign = "left";
          ctx.textBaseline = "middle";
          ctx.lineJoin = "round";
          ctx.strokeStyle = "#0c0820";
          ctx.lineWidth = 10;
          fitText(ctx, nameLine(), cx2 + 124, cy2 - 125, 1390 - (cx2 + 124), "900 38px 'Noto Sans TC'", "#fff", "#0c0820", 10, "left", "byline");
          ctx.restore();
        }
      }
    }
    ctx.restore();
  }
  function smallBurst(ctx, x, y, l, n, spread, col) {
    if (l < 0 || l > 0.6) return;
    const r = (60 + l * 420) * spread;
    $part(ctx, "star", x, y, 2 * r + 32, 1.4 * r + 32, () => sparkBurst(ctx, x, y, l, n, spread, col));
  }
  function capsuleImg(ctx, x, y, w, rot, top) {
    if (!CAP_TOP || !CAP_BOT) return;
    const s = w / CAP_BOT.width, bw = CAP_BOT.width * s, bh = CAP_BOT.height * s, tw = CAP_TOP.width * s, th = CAP_TOP.height * s;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    $part(ctx, "gift", 0, bh * 0.2, bw, bh, () => $stroke(ctx, "drawImage", CAP_BOT, -bw / 2, -bh * 0.3, bw, bh));
    if (top[3] > 0) {
      ctx.save();
      ctx.translate(top[0], top[1]);
      ctx.rotate(top[2]);
      ctx.globalAlpha *= top[3];
      $part(ctx, "badge", 0, -th * 0.36, tw, th, () => $stroke(ctx, "drawImage", CAP_TOP, -tw / 2, -th * 0.86, tw, th));
      ctx.restore();
    }
    ctx.restore();
  }
  function vGift(ctx, t) {
    if (!GIFT_BODY || !GIFT_LID) return;
    const D = CFG.dur, bx = 330, floor = 1018, OPEN = 1.05, pal = PAL[CFG.pal];
    const bw = 270, sc = bw / GIFT_BODY.width, bh = GIFT_BODY.height * sc, lw = GIFT_LID.width * sc, lh = GIFT_LID.height * sc;
    const k = lin(t, 0, 0.42), land = t - 0.42, out = ei(lin(t, D - 0.5, D - 0.05));
    const y = floor - (1 - ei(k)) * 1e3 + out * 420, rot = (1 - k) * 0.22;
    let sx = 1, sy = 1;
    if (land >= 0 && land < 0.5) {
      const b = Math.exp(-land * 10) * Math.sin(land * 32);
      sy = 1 - b * 0.1;
      sx = 1 + b * 0.07;
    }
    const shk = t > 0.5 && t < 0.66 || t > 0.78 && t < 0.95, jx = shk ? Math.sin(t * 75) * 6 : 0, jr = shk ? Math.sin(t * 60) * 0.035 : 0, hop = shk ? Math.abs(Math.sin(t * 38)) * 16 : 0;
    ctx.save();
    ctx.globalAlpha = 1 - out;
    $part(ctx, "backdrop", bx, floor + 4, bw * 1.2 * (0.4 + 0.6 * k), 36, () => {
      ctx.fillStyle = `rgba(0,0,0,${0.3 * k})`;
      ctx.beginPath();
      ctx.ellipse(bx, floor + 4, bw * 0.6 * (0.4 + 0.6 * k), 18, 0, 0, 7);
      $stroke(ctx, "fill");
    });
    if (land > 0 && land < 0.6) {
      const q = land / 0.6;
      $part(ctx, "intro", bx, floor - 30, bw * 0.9 + 300 * eo(q) + 104, 144, () => {
        ctx.save();
        ctx.filter = "blur(8px)";
        ctx.fillStyle = `rgba(255,255,255,${0.3 * (1 - q)})`;
        for (let i = 0; i < 10; i++) {
          const sd = i % 2 ? 1 : -1;
          ctx.beginPath();
          ctx.arc(bx + sd * (bw * 0.45 + eo(q) * (60 + R(i, 1) * 90)), floor - 10 - eo(q) * R(i, 2) * 40, 18 + q * 34 * R(i, 3), 0, 7);
          $stroke(ctx, "fill");
        }
        ctx.restore();
      });
    }
    if (t >= OPEN) {
      const l = t - OPEN, a = Math.min(1, l * 5);
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.filter = "blur(14px)";
      const top = y - bh * 0.95;
      $part(ctx, "lights", bx, top - 320, bw * 1.9, 640, () => {
        const gr = ctx.createLinearGradient(0, top, 0, top - 640);
        gr.addColorStop(0, `rgba(255,236,170,${0.85 * a})`);
        gr.addColorStop(1, "rgba(255,236,170,0)");
        ctx.fillStyle = gr;
        ctx.beginPath();
        ctx.moveTo(bx - bw * 0.42, top);
        ctx.lineTo(bx + bw * 0.42, top);
        ctx.lineTo(bx + bw * 0.95, top - 640);
        ctx.lineTo(bx - bw * 0.95, top - 640);
        $stroke(ctx, "fill");
      });
      if (l < 1.6) $part(ctx, "effect", bx, top, 1400, 1400, () => {
        godRays(ctx, bx, top, 16, `rgba(255,240,190,${0.18 * a * (1 - lin(l, 0.6, 1.6))})`, l * 0.4, 700, 0.35, 12);
      });
      ctx.restore();
    }
    ctx.save();
    ctx.translate(bx + jx, y);
    ctx.rotate(rot + jr);
    ctx.scale(sx, sy);
    $part(ctx, "gift", 0, -bh / 2, bw, bh, () => $stroke(ctx, "drawImage", GIFT_BODY, -bw / 2, -bh, bw, bh));
    const lidY = -bh + bh * GIFT_LID_DY - lh;
    if (t < OPEN) {
      if (shk || t > 0.95 && t < OPEN) $part(ctx, "rim", 0, lidY + lh - 5 - hop / 2, bw, 10 + hop, () => {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.filter = "blur(6px)";
        ctx.fillStyle = `rgba(255,240,180,${0.5 + 0.5 * lin(t, 0.9, OPEN)})`;
        $stroke(ctx, "fillRect", -bw * 0.5, lidY + lh - 10 - hop, bw, 10 + hop);
        ctx.restore();
      });
      $part(ctx, "item", 4, lidY - hop + lh / 2, lw, lh, () => $stroke(ctx, "drawImage", GIFT_LID, -lw / 2 + 4, lidY - hop, lw, lh));
    }
    ctx.restore();
    const rk = lin(t, OPEN + 0.05, OPEN + 0.45), rimY = y - bh + bh * GIFT_RIM;
    if (rk > 0) {
      const s = eback(rk, 1.8), fy = mixGift(y - bh * 0.3, rimY - 88, eo(rk));
      $part(ctx, "figure", bx, fy, 220 * s, 220 * s, () => {
        ctx.save();
        ctx.beginPath();
        ctx.rect(bx - 400, rimY - 900, 800, 900 + 3);
        ctx.clip();
        ctx.translate(bx, fy);
        ctx.scale(s, s);
        drawBust(ctx, 0, 0, 100, t);
        ctx.restore();
      });
      if (!window.alertPiecePainter?.replaced?.("gift")) $part(ctx, "gift", bx, y - bh / 2, bw, bh, () => {
        ctx.save();
        ctx.beginPath();
        ctx.rect(bx - bw / 2, rimY, bw, bh);
        ctx.clip();
        ctx.translate(bx, y);
        $stroke(ctx, "drawImage", GIFT_BODY, -bw / 2, -bh, bw, bh);
        ctx.restore();
      });
    }
    if (t >= OPEN && t < OPEN + 0.75) {
      const l = t - OPEN, la = 1 - lin(l, 0.45, 0.75);
      for (let g2 = 3; g2 >= 0; g2--) {
        const ll = Math.max(0, l - g2 * 0.025);
        ctx.save();
        ctx.globalAlpha = (1 - out) * la * (g2 ? 0.22 : 1);
        ctx.translate(bx + ll * 560, y - bh + bh * GIFT_LID_DY - lh / 2 - 1500 * ll + 2100 * ll * ll);
        ctx.rotate(ll * 7);
        $part(ctx, "item", 0, 0, lw, lh, () => $stroke(ctx, "drawImage", GIFT_LID, -lw / 2, -lh / 2, lw, lh));
        ctx.restore();
      }
    }
    if (t > 0.5 && t < OPEN) $part(ctx, "star", bx, y - bh * 0.7 - 45, bw + 22, 112, () => {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < 7; i++) {
        const ph = (t * 3 + R(i, 1)) % 1;
        star4(ctx, bx - bw / 2 + R(i, 2) * bw, y - bh * 0.7 - ph * 90, 11 * (1 - ph), "#fff6c0", 1 - ph);
      }
      ctx.restore();
    });
    if (t >= OPEN && t < OPEN + 1.5) {
      const l = t - OPEN, top = y - bh * 0.7;
      ctx.save();
      $part(ctx, "confetti", bx, top - 940 * l + 1300 * l * l, 1920 * l + 20, 940 * l + 20, () => {
        for (let i = 0; i < 60; i++) {
          const a = -Math.PI / 2 + (R(i, 5) - 0.5) * 1.5, v = 650 + R(i, 6) * 750, px = bx + Math.cos(a) * v * l, py = top + Math.sin(a) * v * l + 1300 * l * l;
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(l * 10 + i);
          ctx.scale(1, Math.cos(l * 14 + i));
          ctx.fillStyle = ["#ffd24a", "#ff7aa8", "#7cc8ff", "#9dff8a", "#fff"][i % 5];
          $stroke(ctx, "fillRect", -8, -4, 16, 8);
          ctx.restore();
        }
      });
      const e = eo(Math.min(1, l * 2));
      $part(ctx, "ribbon", bx, top - 160 * e + l * l * 420, 70 + 560 * e, 50 + 320 * e, () => {
        for (const sgn of [-1, 1]) {
          const gg = ctx.createLinearGradient(bx, top, bx + sgn * 300, top - 300);
          gg.addColorStop(0, "#fff2a0");
          gg.addColorStop(1, "#e8a800");
          ctx.strokeStyle = gg;
          ctx.lineWidth = 9;
          ctx.lineCap = "round";
          ctx.beginPath();
          for (let j2 = 0; j2 <= 24; j2++) {
            const u = j2 / 24, px = bx + sgn * (30 + u * 280 * e), py = top - u * 320 * e + Math.sin(u * 13 + l * 10) * 20 + l * l * 420;
            j2 ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
          }
          $stroke(ctx, "stroke");
        }
      });
      ctx.restore();
    }
    smallBurst(ctx, bx, y - bh, t - OPEN, 14, 1.2, "#fff6c0");
    const tk = lin(t, OPEN + 0.2, OPEN + 0.4);
    if (tk > 0) {
      const s = tk < 1 ? 1.6 - 0.6 * eback(tk, 1.6) : 1;
      ctx.save();
      ctx.translate(bx + 200, y - 270);
      ctx.scale(s, s);
      smallTitle(ctx, t, CFG.title, 0, 0, 80, pal, "left", 760, "heading");
      ctx.restore();
    }
    const nk = eo(lin(t, OPEN + 0.4, OPEN + 0.6));
    if (nk > 0) {
      ctx.save();
      ctx.globalAlpha = (1 - out) * nk;
      ctx.font = "900 40px 'Noto Sans TC'";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.lineJoin = "round";
      ctx.strokeStyle = "#0c0820";
      ctx.lineWidth = 10;
      fitText(ctx, nameLine(), bx + 204 + (1 - nk) * 30, y - 190, 860, "900 40px 'Noto Sans TC'", "#fff", "#0c0820", 10, "left", "byline");
      ctx.restore();
    }
    ctx.restore();
  }
  function xg10t_d1(ctx, t) {
    const T = XG10T.d1, G = XG10T_G.d1, C = XG10T_C.d1, D = T.dur, out = ei(lin(t, T.out, D - 0.05)), po = xg10t_pose1(t);
    const glow = 0.55 * xg10t_after(t, T.end, 1, 2.2) + 0.3 * xg10t_after(t, T.amt, 1, 3) + 0.05 + 0.04 * Math.sin(t * 2.6);
    ctx.save();
    ctx.translate(-out * 1080, 0);
    $part(ctx, "backdrop", 500, 1010, 1280, 460, () => {
      ctx.save();
      ctx.globalAlpha = eo(lin(t, 0, 0.4));
      ctx.translate(500, 1010);
      ctx.scale(1, 0.36);
      $stroke(ctx, "drawImage", tintDot("#2a3a8a"), -640, -640, 1280, 1280);
      ctx.restore();
    });
    xg10t_snowLocal(ctx, t, 20, 660, 980, 1075, 16, eo(lin(t, 0.2, 0.8)));
    const ck = lin(t, T.card0, T.card0 + 0.42);
    if (ck > 0) {
      const cc = xg10t_card(C.w, C.h), e = ck < 1 ? eback(ck, 1.5) : 1;
      ctx.save();
      ctx.globalAlpha *= Math.min(1, ck * 3);
      ctx.translate(C.x - (1 - eo5(ck)) * 120, C.y + Math.sin(t * 1.4) * 3);
      ctx.rotate(-0.015 + (1 - e) * 0.12);
      ctx.scale(0.85 + 0.15 * e, 0.85 + 0.15 * e);
      $part(ctx, "plate", 0, 0, C.w, C.h, () => $stroke(ctx, "drawImage", cc, -cc.width / 2, -cc.height / 2));
      xg10t_cardBody(ctx, t, C, { reveal: msgLen() * lin(t, T.type0, T.type1), tk: lin(t, T.type0, T.type0 + 0.5), box: ck >= 1 && t >= T.type1 && out <= 0, max: 36, tag: true });
      xg10t_tag(ctx, t, C.w / 2 - 26, C.h / 2 - 6, lin(t, T.amt, T.amt + 0.3), ck >= 1 && out <= 0);
      ctx.restore();
      const q = t - T.amt;
      if (q >= 0 && q < 0.45) {
        const ax = C.x + C.w / 2 - 150, ay = C.y + C.h / 2 - 6;
        ringBurst(ctx, ax, ay, q, { r0: 40, r1: 200, sq: 0.45, dur: 0.4, col: "rgba(255,236,170,0.9)", w: 14, rot: 0 });
        xg10t_sparks(ctx, t, T.amt, ax, ay, 18, 200, 520, 0.6);
      }
    }
    xg10t_pill(ctx, C.x - C.w / 2 + 6, C.y - C.h / 2 - 30, lin(t, 0.45, 0.68), 520);
    xg10t_shadow(ctx, po.x, po.gy, po.r, -po.dy, Math.min(1, t * 4));
    xg10t_globe(ctx, t, { ...po, glow, lit: lin(t, T.land, T.land + 1), p: XG10T_P.d1(t), E: xg10t_E("d1", t), ph: 0.4 });
    xg10t_puffs(ctx, t, po.x, po.gy, po.r, [[T.land, 0.8], [T.hop, 0.35]]);
    xg10t_flakes(ctx, t, T.end, po.x, po.cy - po.r * 0.6, { n: 9, d0: 90, d1: 230, s0: 18, s1: 40, up: true, life: 1.3, blur: false });
    xg10t_twinkle(ctx, t, T.amt, po.x, po.cy, po.r, 6);
    ctx.restore();
  }
  function xg10t_tag(ctx, t, x, y, k, box) {
    if (k <= 0) return;
    const font = "52px 'Dela Gothic One', 'Noto Sans TC'";
    ctx.save();
    ctx.font = font;
    const tw0 = ctx.measureText(P.amountText).width, f = Math.min(1, 300 / tw0), tw = tw0 * f, w = tw + 56, h = 70;
    const s = k < 1 ? eback(k, 2.4) : 1;
    ctx.translate(x - w / 2, y);
    ctx.rotate(-0.04 + Math.sin(t * 2) * 0.01);
    ctx.scale(s, s);
    $part(ctx, "item", 0, 0, w, h, () => {
      ctx.save();
      ctx.shadowColor = "rgba(40,0,10,0.45)";
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 5;
      const bg = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
      bg.addColorStop(0, "#e2485e");
      bg.addColorStop(1, "#9a1a34");
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, 16);
      $stroke(ctx, "fill");
      ctx.restore();
      ctx.strokeStyle = "#f3d27a";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(-w / 2 + 5, -h / 2 + 5, w - 10, h - 10, 12);
      $stroke(ctx, "stroke");
    });
    $part(ctx, "amount", 0, 2, Math.max(1, tw), h, () => {
      const gg = ctx.createLinearGradient(0, -26, 0, 26);
      gg.addColorStop(0, "#fffbe0");
      gg.addColorStop(0.5, "#ffd84a");
      gg.addColorStop(1, "#ffb21a");
      fitText(ctx, P.amountText, 0, 2, 300, font, gg, "#4a0a14", 10, "center");
      if (k >= 1 && box) dbgBox(ctx, "text", "amount", -tw / 2, -h / 2, tw / 2, h / 2);
    });
    ctx.restore();
  }
  function xt9t_d1(ctx, t) {
    const T = XT9T_T.d1, D = T.dur, inK = eback(lin(t, 0, 0.42), 1.25), out = ei(lin(t, D - 0.5, D - 0.05)), ring = T.ring, lit = eo(lin(t, ring, ring + 0.28));
    const pk = decay(t, [[ring, 1], [T.amt, 0.6]], 9), bt = t > T.end ? 0 : beatK(t, 0.9, T.beat * 3);
    const L = XT9T_D1, C = L.card, B = xt9t_branch();
    ctx.save();
    ctx.translate(-(1 - inK) * 860 - out * 860, 0);
    $part(ctx, "backdrop", 430, 800, 860, 560, () => {
      ctx.save();
      const sh = ctx.createRadialGradient(360, 900, 60, 360, 900, 720);
      sh.addColorStop(0, "rgba(8,10,30,0.55)");
      sh.addColorStop(1, "rgba(8,10,30,0)");
      ctx.fillStyle = sh;
      $stroke(ctx, "fillRect", -200, 360, 1300, 800);
      ctx.restore();
    });
    if (lit > 0) $part(ctx, "effect", C.x, C.y, C.w * 1.5, C.h * 1.5, () => {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = 0.32 * lit + 0.25 * pk;
      $stroke(ctx, "drawImage", tintDot("#ffb860"), C.x - 520, C.y - 360, 1040, 680);
      ctx.restore();
    });
    ringBurst(ctx, C.x, C.y - 120, t - ring, { r0: 60, r1: 520, sq: 0.45, w: 22, dur: 0.6, rot: 0, col: "rgba(255,214,140,0.85)" });
    const sw = t - 0.38, swing = sw > 0 ? 0.045 * Math.exp(-sw * 2.2) * Math.sin(sw * 7.5) : 0, bump = decay(t, [[ring, 1]], 7) * Math.sin((t - ring) * 22) * 0.015;
    const rot = swing + bump + 8e-3 * Math.sin(t * 1.3), CC = xt9t_card(C.w, C.h), top = C.y - C.h / 2;
    ctx.save();
    ctx.translate(C.x, top);
    ctx.rotate(rot);
    $part(ctx, "ribbon", 0, -25, C.w - 60, 120, () => {
      ctx.strokeStyle = "#b8862e";
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      for (const d of [-1, 1]) {
        const ex = d * (C.w / 2 - 34), ey = 34, [sx, sy] = xt9t_stem(d < 0 ? 0.13 : 0.86), ax = L.bx + sx - C.x, ay = L.by + sy - top;
        ctx.save();
        ctx.rotate(-rot);
        ctx.beginPath();
        ctx.moveTo(Math.cos(rot) * ex - Math.sin(rot) * ey, Math.sin(rot) * ex + Math.cos(rot) * ey);
        ctx.lineTo(ax, ay);
        $stroke(ctx, "stroke");
        ctx.restore();
      }
    });
    ctx.translate(0, C.h / 2);
    const s = 1 + pk * 0.02 + bt * 6e-3;
    ctx.scale(s, s);
    xt9t_plate(ctx, C, CC, lit);
    if (lit > 0) {
      ctx.save();
      ctx.globalAlpha *= lit;
      const done = inK >= 1 && out <= 0 && t > T.amt + 0.3;
      xt9t_cardText(ctx, t, CC, { nameF: 40, type0: T.type0, type1: T.type1, my: -28, mw: C.w - 110, mh: C.h - 150, max: 40, min: 19, done });
      xt9t_amount(ctx, 0, C.h / 2 - 50, "62px 'Dela Gothic One', 'Noto Sans TC'", C.w - 230, lin(t, T.amt - 0.04, T.amt + 0.22), done, -0.02);
      ctx.restore();
    }
    ctx.restore();
    ctx.save();
    ctx.translate(L.bx, L.by + bt * 2);
    $part(ctx, "tree", B.c.width / 2, B.c.height / 2, B.c.width, B.c.height, () => {
      if (lit < 1) $stroke(ctx, "drawImage", B.dark, 0, 0);
      if (lit > 0) {
        ctx.save();
        ctx.globalAlpha *= lit;
        $stroke(ctx, "drawImage", B.c, 0, 0);
        ctx.restore();
      }
      if (lit > 0) $part(ctx, "lights", B.c.width / 2, B.c.height / 2, B.c.width, B.c.height, () => {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        B.bulbs.forEach(([bx, by], i) => {
          const d = t - ring - i * 0.03;
          if (d < 0) return;
          const pop = Math.exp(-d * 5), tw = 0.8 + 0.2 * Math.sin(t * 3.4 + i * 1.9);
          xt9t_bulb(ctx, bx, by, XT9T_COLS[i % 5], clamp(d / 0.05) * Math.min(1.5, tw + pop), 46 + pop * 34);
        });
        ctx.restore();
      });
    });
    for (let i = 0; i < B.bulbs.length; i += 2) xt9t_sparks(ctx, B.bulbs[i][0], B.bulbs[i][1], t - ring, 7, 1980 + i * 11, 40, 150, 11, 0.8);
    ctx.restore();
    if (t > T.amt) xt9t_sparks(ctx, C.x, C.y + C.h / 2 - 50, t - T.amt, 18, 1990, 120, 330, 14, 1, 0.45);
    xt9t_pill(ctx, L.title[0], L.title[1], lin(t, ring - 0.05, ring + 0.17), { maxW: 520, s: 1 + bt * 0.02 });
    if (lit > 0) {
      sparkleField(ctx, t * 0.8, 5, 40, 560, 800, 690, 0.6 * lit, ["#fff", "#ffe6a8"]);
      sparkleField(ctx, t * 0.8 + 0.5, 3, 716, 700, 860, 1040, 0.6 * lit, ["#fff", "#ffe6a8"]);
    }
    xt9t_snow(ctx, t, 26, 2001, -20, 460, 820, 640, 2.4, 50, 0.7, "#f2f5ff");
    ctx.restore();
  }
  function xt9t_branch() {
    if (xt9t_brC && xt9t_brC.n === xt9t_imgN) return xt9t_brC;
    const c = mk(880, 330), x = c.getContext("2d");
    x.lineCap = "round";
    const twigs = [[0.12, -1, 120], [0.3, -1, 150], [0.47, -1, 120], [0.64, -1, 140], [0.8, -1, 110], [0.93, 1, 80], [0.38, 1, 60], [0.72, 1, 55]];
    const runs = [];
    for (const [u, side, len] of twigs) {
      const [sx, sy, tx, ty] = xt9t_stem(u), a = Math.atan2(ty, tx) + side * 0.6;
      runs.push([sx, sy, Math.cos(a), Math.sin(a), len, 34, side > 0]);
    }
    x.strokeStyle = "#4a3020";
    x.lineWidth = 10;
    x.beginPath();
    for (let i = 0; i <= 30; i++) {
      const [sx, sy] = xt9t_stem(i / 30);
      if (i) x.lineTo(sx, sy);
      else x.moveTo(sx, sy);
    }
    $stroke(x, "stroke");
    for (const [sx, sy, dx, dy, len] of runs) {
      x.lineWidth = 5;
      x.beginPath();
      x.moveTo(sx, sy);
      x.lineTo(sx + dx * len, sy + dy * len);
      $stroke(x, "stroke");
    }
    const pts = [];
    for (let i = 0; i < 150; i++) {
      const u = i / 149, [sx, sy, tx, ty] = xt9t_stem(u);
      pts.push([sx, sy, Math.atan2(ty, tx), 46 * (1 - u * 0.35), false, i * 3]);
    }
    runs.forEach(([sx, sy, dx, dy, len, size, under], r) => {
      const n = Math.round(len / 7), ang = Math.atan2(dy, dx);
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1);
        pts.push([sx + dx * len * u, sy + dy * len * u, ang, size * (1 - u * 0.5), under, 500 + r * 40 + i]);
      }
    });
    xt9t_needles(x, pts);
    for (const [u, r] of [[0.06, 20], [0.2, 26], [0.36, 22], [0.53, 28], [0.69, 22], [0.84, 18]]) {
      const [sx, sy, tx, ty] = xt9t_stem(u), cy = sy - 18, sg = x.createLinearGradient(0, cy - r * 0.7, 0, cy + r * 0.5);
      sg.addColorStop(0, "#ffffff");
      sg.addColorStop(0.6, "#eef3ff");
      sg.addColorStop(1, "#b9c8ea");
      x.fillStyle = sg;
      x.save();
      x.translate(sx, cy);
      x.rotate(Math.atan2(ty, tx));
      x.beginPath();
      x.ellipse(0, 0, r * 1.5, r * 0.55, 0, 0, 7);
      x.ellipse(-r * 0.8, 3, r * 0.8, r * 0.42, 0, 0, 7);
      x.ellipse(r * 0.9, 2, r * 0.75, r * 0.4, 0, 0, 7);
      $stroke(x, "fill");
      x.restore();
    }
    x.strokeStyle = "rgba(40,40,30,0.75)";
    x.lineWidth = 2.4;
    x.beginPath();
    for (let i = 0; i <= 40; i++) {
      const u = 0.04 + 0.92 * i / 40, [sx, sy] = xt9t_stem(u);
      const yy = sy + 16 + 6 * Math.sin(u * Math.PI * 6.5);
      if (i) x.lineTo(sx, yy);
      else x.moveTo(sx, yy);
    }
    $stroke(x, "stroke");
    const bulbs = XT9T_D1BULB.map((u) => {
      const [sx, sy] = xt9t_stem(u);
      return [sx, sy + 26 + 6 * Math.sin(u * Math.PI * 6.5)];
    });
    for (const [px, py] of bulbs) xt9t_glass(x, px, py, 1.5);
    const bb = xt9t_img.bauble;
    if (bb) {
      const [sx, sy] = xt9t_stem(0.97);
      x.strokeStyle = "#c79744";
      x.lineWidth = 2;
      x.beginPath();
      x.moveTo(sx, sy);
      x.lineTo(sx, sy + 70);
      $stroke(x, "stroke");
      drawImg(x, bb, sx, sy + 112, 92, 0.05);
    }
    return xt9t_brC = { n: xt9t_imgN, c, dark: xt9t_darken(c, "rgba(12,18,48,0.7)"), bulbs };
  }
  function v2Xs8tD1(ctx, t) {
    const T = XS8T_1, C = XS8T_C1, B = XS8T_B1, n = msgLen() || 6, out = ei(lin(t, T.out, T.dur - 0.05)), img = xs8t_gift(0);
    const bh = B.h, bw = img ? bh * img.width / img.height : bh * 0.89, bx = xs8t_d1box(t), tb = t - T.land, lq = t - T.pop;
    ctx.save();
    ctx.translate(-out * 140, out * 520);
    ctx.rotate(out * -0.06);
    $part(ctx, "snow", 530, 815, 940, 510, () => xs8t_snowIn(ctx, t, 26, 60, 560, 1e3, 1070, lin(t, 0.3, 1), 0));
    const near = lin(t, T.land - 0.4, T.land);
    if (near > 0) $part(ctx, "effect", B.x, B.y, bw * 1.5, 40, () => {
      ctx.save();
      ctx.globalAlpha *= 0.35 * near;
      ctx.fillStyle = "#0c0a26";
      ctx.beginPath();
      ctx.ellipse(B.x, B.y + 4, bw * 0.62, bh * 0.08, 0, 0, 7);
      $stroke(ctx, "fill");
      ctx.restore();
    });
    const ok = lin(t, T.chute, T.chute + 0.3), dq = lin(t, T.land, T.land + 0.75);
    if (ok > 0 && dq < 1) {
      const ch = xs8t_chute(), sx = (0.25 + 0.75 * eback(ok, 2.4)) * (1 - dq * 0.45), sy = (0.4 + 0.6 * eo(ok)) * (1 - dq * 0.7);
      const top = [bx.x + Math.sin(bx.rot) * bh, bx.y - Math.cos(bx.rot) * bh];
      const cx = top[0] + Math.sin(bx.rot * 0.5) * bh * 0.9 + eo(dq) * 150, cy = top[1] - bh * 1.2 + dq * dq * 170 - (1 - eo(ok)) * 30, crot = bx.rot * 0.6 + dq * 0.7 + Math.sin(t * 3.1) * 0.05;
      $part(ctx, "item", cx, cy - 32, 240 * sx, 200 * sy, () => {
        ctx.save();
        ctx.globalAlpha *= 1 - dq;
        ctx.strokeStyle = "rgba(240,232,214,0.9)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (const f of [-0.95, -0.35, 0.35, 0.95]) {
          const rx = cx + Math.cos(crot) * f * 140 * sx * 0.8, ry = cy + Math.sin(crot) * f * 140 * sx * 0.8;
          ctx.moveTo(rx, ry);
          ctx.quadraticCurveTo((rx + top[0]) / 2 + dq * 30, (ry + top[1]) / 2 + dq * 40, top[0] + f * bw * 0.22, top[1] + bh * 0.06);
        }
        $stroke(ctx, "stroke");
        ctx.translate(cx, cy);
        ctx.rotate(crot);
        ctx.scale(sx * 0.8, sy * 0.8);
        $stroke(ctx, "drawImage", ch, -160, -170);
        ctx.restore();
      });
    }
    if (t < T.land + 0.3) {
      $part(ctx, "confetti", bx.x, bx.y - bh, 220, 260, () => {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        for (let k = 1; k <= 7; k++) {
          const p = xs8t_d1box(t - k * 0.045);
          if (t - k * 0.045 < 0) break;
          const s = (12 - k) * 1.4, a = (1 - k / 8) * 0.55 * (1 - lin(t, T.land, T.land + 0.3));
          ctx.globalAlpha = a;
          $stroke(ctx, "drawImage", tintDot(k % 2 ? "#ffd88a" : "#ffffff"), p.x + Math.sin(k * 2.1) * 14 - s, p.y - bh * 0.5 - s, s * 2, s * 2);
          if (k % 3 === 1) star4(ctx, p.x + Math.sin(k * 2.1) * 14, p.y - bh * 0.5, s * 1.4, "#fff3c4", a);
        }
        ctx.restore();
      });
    }
    if (img) {
      $part(ctx, "gift", bx.x, bx.y - bh / 2, bw * 1.4, bh, () => {
        const lidH = img.height * XS8T_LID;
        ctx.save();
        ctx.translate(bx.x, bx.y);
        ctx.rotate(bx.rot);
        ctx.scale(1 / bx.sq, bx.sq);
        $stroke(ctx, "drawImage", img, 0, lidH, img.width, img.height - lidH, -bw / 2, -bh * (1 - XS8T_LID), bw, bh * (1 - XS8T_LID));
        if (lq < 0) $stroke(ctx, "drawImage", img, 0, 0, img.width, lidH, -bw / 2, -bh, bw, bh * XS8T_LID);
        ctx.restore();
        xs8t_glow(ctx, "#ffd890", bx.x, bx.y - bh * 0.5, bh * 1.9, bh * 1.9, (0.22 + 0.08 * Math.sin(t * 3)) * lin(t, 0.2, 0.8));
        if (lq >= 0) {
          const lh2 = bh * XS8T_LID, k = Math.min(1, lq / 0.55), lx = bx.x + bw * 0.8 * eo(k), ly = mixv(bx.y - bh + lh2 / 2, B.y - lh2 * 0.62, k * k) - 190 * Math.sin(Math.PI * Math.min(1, k * 1.15)), lr = 0.5 * eo(k) + Math.sin(k * Math.PI) * 1.4;
          ctx.save();
          ctx.translate(lx, Math.min(ly, B.y - lh2 * 0.62));
          ctx.rotate(lr);
          $stroke(ctx, "drawImage", img, 0, 0, img.width, lidH, -bw / 2, -lh2 / 2, bw, lh2);
          ctx.restore();
          if (lq < 0.9) {
            const k2 = lq / 0.9;
            star4(ctx, bx.x, bx.y - bh * 0.82, 40 + 120 * eo(k2), "#fff8e0", Math.sin(Math.PI * k2));
            ringBurst(ctx, bx.x, bx.y - bh * 0.8, lq, { r0: 20, r1: 260, sq: 0.5, w: 16, dur: 0.45, col: "#ffe6b0" });
          }
          xs8t_glow(ctx, "#ffcf70", bx.x, bx.y - bh * 1, bh * 1.5, bh * 2.4, 0.55 * Math.exp(-lq * 2.2) + 0.18);
          ctx.save();
          ctx.globalCompositeOperation = "lighter";
          for (let i = 0; i < 14; i++) {
            const ph = (lq * (0.6 + R(i, 1201) * 0.5) + R(i, 1202)) % 1, s = 3 + R(i, 1203) * 6;
            ctx.globalAlpha = Math.sin(ph * Math.PI) * 0.8;
            $stroke(ctx, "drawImage", tintDot(i % 3 ? "#ffd88a" : "#ffffff"), bx.x + (R(i, 1204) - 0.5) * bw * 0.7 + Math.sin(ph * 6 + i) * 10 - s, bx.y - bh * 0.6 - ph * 170 - s, s * 2, s * 2);
          }
          ctx.restore();
        }
      });
    }
    if (tb >= 0 && tb <= 0.8) $part(ctx, "confetti", B.x, B.y, 280, 140, () => xs8t_puff(ctx, B.x, B.y, tb, 16, 80));
    const ck = lin(t, T.pop + 0.05, T.pop + 0.5);
    if (ck > 0) {
      const e = eo(ck), s = 0.1 + 0.9 * eback(ck, 1.5), px = mixv(B.x - 10, C.x, e), py = mixv(B.y - bh * 0.8, C.y, e) - Math.sin(Math.PI * ck) * 60, bg = xs8t_cardBg("1", C.w, C.h, 0.72), ok2 = ck >= 1 && t >= T.type1;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate((1 - e) * 0.32 - 0.012);
      ctx.scale(s, s);
      ctx.translate(-C.x, -C.y);
      $part(ctx, "plate", C.x, C.y, C.w, C.h, () => $stroke(ctx, "drawImage", bg, C.x - bg.width / 2, C.y - bg.height / 2));
      const rev = n * lin(t, T.type0, T.type1);
      $part(ctx, "message", C.x, C.y - 14, C.w - 96, 156, () => {
        xs8t_msg(ctx, C.x, C.y - 14, C.w - 96, 156, rev, ok2, { max: 40, min: 19 });
        xs8t_caret(ctx, t, rev, C.x + C.w / 2 - 66, C.y + 58, 24);
      });
      xs8t_ribbon(ctx, C.x, C.y - C.h / 2 + 4, 0.74, 820, ck >= 1);
      $part(ctx, "accent", C.x, C.y, C.w, C.h, () => {
        for (let i = 0; i < 4; i++) {
          const ph = (t * 0.7 + i * 0.25) % 1, sp = Math.sin(ph * Math.PI);
          star4(ctx, C.x + [-1, 1, -1, 1][i] * (C.w / 2 - 6), C.y + [-1, -1, 1, 1][i] * (C.h / 2 - 6), 6 + sp * 12, "#fff6d0", sp * ctx.globalAlpha);
        }
      });
      ctx.restore();
    }
    xs8t_amount(ctx, t, C.x, C.y + C.h / 2 - 46, T.amt, { s: 0.36, maxW: 560, gw: 560, gh: 150, ring: 420, shards: 18, depth: 6 });
    xs8t_tag(ctx, t, 92, 652, lin(t, T.pop + 0.3, T.pop + 0.5), { px: 46, maxW: 470 });
    ctx.restore();
  }
  function xs8t_chute() {
    return xs8t_cv("chute", 320, 200, (x) => {
      x.translate(160, 170);
      const R0 = 140, H0 = 128, n = 6;
      const dome = () => {
        x.beginPath();
        x.moveTo(-R0, 0);
        x.bezierCurveTo(-R0, -H0 * 1.08, R0, -H0 * 1.08, R0, 0);
        for (let i = n - 1; i >= 0; i--) {
          const a = -R0 + (i + 1) * 2 * R0 / n, b = -R0 + i * 2 * R0 / n;
          x.quadraticCurveTo((a + b) / 2, 22, b, 0);
        }
        x.closePath();
      };
      x.save();
      dome();
      x.clip();
      for (let i = 0; i < n; i++) {
        const a = -R0 + i * 2 * R0 / n, b = a + 2 * R0 / n;
        x.fillStyle = i % 2 ? "#fff4e2" : "#d8304e";
        x.beginPath();
        x.moveTo(0, -H0 * 0.95);
        x.quadraticCurveTo(a * 0.75, -H0 * 0.5, a, 24);
        x.lineTo(b, 24);
        x.quadraticCurveTo(b * 0.75, -H0 * 0.5, 0, -H0 * 0.95);
        x.closePath();
        $stroke(x, "fill");
      }
      let gr = x.createRadialGradient(-50, -100, 10, 0, -30, 220);
      gr.addColorStop(0, "rgba(255,255,255,0.45)");
      gr.addColorStop(0.45, "rgba(255,255,255,0)");
      gr.addColorStop(1, "rgba(40,10,60,0.45)");
      x.fillStyle = gr;
      $stroke(x, "fillRect", -R0 - 10, -H0 - 20, R0 * 2 + 20, H0 + 60);
      gr = x.createLinearGradient(0, -20, 0, 24);
      gr.addColorStop(0, "rgba(60,10,40,0)");
      gr.addColorStop(1, "rgba(60,10,40,0.35)");
      x.fillStyle = gr;
      $stroke(x, "fillRect", -R0, -20, R0 * 2, 44);
      x.restore();
      x.save();
      dome();
      x.strokeStyle = "rgba(226,232,255,0.85)";
      x.lineWidth = 3;
      $stroke(x, "stroke");
      x.restore();
      x.fillStyle = "#ffd77a";
      x.beginPath();
      x.arc(0, -H0 * 0.86, 6, 0, 7);
      $stroke(x, "fill");
    });
  }
  function vSpeech(ctx, t) {
    const D = CFG.dur, gx = 1660, gh = 1500, rise = eback(lin(t, 0, 0.38), 1.6), out = ei(lin(t, D - 0.45, D - 0.05));
    const show = 440 * (rise - out * 1.15), gy = H + gh / 2 - show + Math.sin(t * 5) * 5;
    if (!GIRL) return;
    const tilt = Math.sin(t * 3) * 0.035 + (1 - lin(t, 0.3, 0.7)) * 0.12;
    ctx.save();
    ctx.translate(gx, gy);
    ctx.rotate(tilt);
    ctx.translate(-gx, -gy);
    $part(ctx, "figure", gx, gy, gh * GIRL.width / GIRL.height + 14, gh + 14, () => {
      const sil = silhouette(GIRL_SIL, "#fff");
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * Math.PI * 2;
        drawImg(ctx, sil, gx + Math.cos(a) * 7, gy + Math.sin(a) * 7, gh, 0);
      }
      drawImg(ctx, GIRL, gx, gy, gh, 0);
    });
    ctx.restore();
    const [hx, hy] = headPos(gx, gy, gh);
    const ek = lin(t, 0.38, 0.5), eo2 = lin(t, 0.95, 1.2);
    if (ek > 0 && eo2 < 1) $part(ctx, "effect", hx - 18, hy - 251, 184, 88, () => {
      ctx.save();
      ctx.globalAlpha = 1 - eo2;
      ctx.strokeStyle = "#1a1a2a";
      ctx.lineWidth = 9;
      ctx.lineCap = "round";
      for (let i = 0; i < 3; i++) {
        const a = -2 + i * 0.35, r0 = 190, r1 = 190 + 60 * eo(ek);
        ctx.beginPath();
        ctx.moveTo(hx + Math.cos(a) * r0, hy - 40 + Math.sin(a) * r0);
        ctx.lineTo(hx + Math.cos(a) * r1, hy - 40 + Math.sin(a) * r1);
        $stroke(ctx, "stroke");
      }
      ctx.restore();
    });
    const bk = lin(t, 0.38, 0.58), bo = lin(t, D - 0.62, D - 0.42);
    if (bk > 0 && bo < 1) {
      const txt = window.alertCaption || (window.alertEvent === "follow" ? P.name + " · " + CFG.title : CFG.n ? LX("speechGift", P.name, CFG.n) : LX("speechSub", P.name)), f = "900 52px 'Noto Sans TC'";
      const bw = Math.max(420, textBox(ctx, [[txt, f]], 0, 0, 50)), bh = 150, bxc = Math.min(hx - 260 - bw / 2, W - 60 - bw / 2), byc = hy - 230;
      const bs = eback(bk, 1.8) * (1 - ei(bo));
      ctx.save();
      ctx.translate(hx - 170, hy - 140);
      ctx.scale(bs, bs);
      ctx.translate(-(hx - 170), -(hy - 140));
      $part(ctx, "bubble", bxc + 45, byc + 7.5, bw + 98, bh + 23, () => {
        ctx.fillStyle = "#fff";
        ctx.strokeStyle = "#1a1a2a";
        ctx.lineWidth = 8;
        ctx.lineJoin = "round";
        ctx.beginPath();
        ctx.ellipse(bxc, byc, bw / 2, bh / 2, 0, 0, 7);
        $stroke(ctx, "fill");
        $stroke(ctx, "stroke");
        ctx.beginPath();
        ctx.moveTo(bxc + bw * 0.28, byc + bh * 0.3);
        ctx.lineTo(hx - 170, hy - 140);
        ctx.lineTo(bxc + bw * 0.38, byc + bh * 0.18);
        $stroke(ctx, "fill");
        $stroke(ctx, "stroke");
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.ellipse(bxc, byc, bw / 2 - 5, bh / 2 - 5, 0, 0, 7);
        $stroke(ctx, "fill");
      });
      const chars = Array.from(txt), shown = Math.floor(lin(t, 0.58, 1.55) * chars.length);
      ctx.font = f;
      ctx.fillStyle = "#1a1a2a";
      ctx.textBaseline = "middle";
      ctx.textAlign = "left";
      const full = ctx.measureText(txt).width;
      if (shown > 0) $part(ctx, "byline", bxc, byc + 2, Math.max(1, full), 52, () => {
        $stroke(ctx, "fillText", chars.slice(0, shown).join(""), bxc - full / 2, byc + 2);
      });
      if (shown >= chars.length) {
        const hk = eback(lin(t, 1.6, 1.8), 2.4);
        if (hk > 0) {
          ctx.save();
          ctx.translate(bxc + bw / 2 - 30, byc - bh / 2 + 10);
          ctx.scale(hk, hk);
          $part(ctx, "badge", 0, 0, 42, 44, () => {
            heartPath(ctx, 0, 0, 26);
            ctx.fillStyle = "#ff5a8c";
            $stroke(ctx, "fill");
          });
          ctx.restore();
        }
      }
      ctx.restore();
    }
  }
  function vStamp(ctx, t) {
    const D = CFG.dur, cx = 290, cy = 820, k = lin(t, 0, 0.28), land = t - 0.28, out = ei(lin(t, D - 0.45, D - 0.05));
    stX.setTransform(1, 0, 0, 1, 0, 0);
    stX.globalCompositeOperation = "source-over";
    stX.clearRect(0, 0, 400, 480);
    stX.save();
    stX.translate(200, 240);
    stX.fillStyle = "#fffdf6";
    $stroke(stX, "fillRect", -170, -210, 340, 420);
    const bg = stX.createLinearGradient(0, -185, 0, 115);
    bg.addColorStop(0, "#bfe6ff");
    bg.addColorStop(1, "#6aa8f0");
    stX.fillStyle = bg;
    $stroke(stX, "fillRect", -145, -185, 290, 300);
    const photo = (c) => {
      if (!GIRL) return;
      const fx = FACE.x * GIRL.width, fy = FACE.y * GIRL.height, sz = FACE.s * GIRL.height * 2.6;
      c.save();
      c.beginPath();
      c.rect(-145, -185, 290, 300);
      c.clip();
      $stroke(c, "drawImage", GIRL, fx - sz / 2, fy - sz * 0.32, sz, sz * 300 / 290, -145, -185, 290, 300);
      c.restore();
    };
    const painter = window.alertPiecePainter;
    const split = painter && (painter.measuring?.() !== false || painter.changed("paper") || painter.changed("figure"));
    if (!split) photo(stX);
    stX.font = "36px 'Dela Gothic One'";
    stX.fillStyle = "#d03050";
    stX.textAlign = "left";
    stX.textBaseline = "middle";
    $stroke(stX, "fillText", alertLabel("medalText", "SUB"), -140, 160, 110);
    stX.font = "900 26px 'Noto Sans TC'";
    stX.fillStyle = "#334";
    stX.textAlign = "right";
    $stroke(stX, "fillText", "THANK YOU", 140, 162);
    stX.globalCompositeOperation = "destination-out";
    for (let i = 0; i <= 17; i++) {
      const x = -170 + i * 20;
      stX.beginPath();
      stX.arc(x, -210, 8, 0, 7);
      $stroke(stX, "fill");
      stX.beginPath();
      stX.arc(x, 210, 8, 0, 7);
      $stroke(stX, "fill");
    }
    for (let i = 0; i <= 21; i++) {
      const y = -210 + i * 20;
      stX.beginPath();
      stX.arc(-170, y, 8, 0, 7);
      $stroke(stX, "fill");
      stX.beginPath();
      stX.arc(170, y, 8, 0, 7);
      $stroke(stX, "fill");
    }
    stX.restore();
    const s = k < 1 ? 2.4 - 1.4 * ei(k) : 1 + (land < 0.3 ? Math.exp(-land * 14) * Math.sin(land * 40) * 0.03 : 0);
    const ox = -out * 520;
    const lk = lin(t, 0.55, 0.75);
    if (lk > 0) {
      const f = "900 40px 'Noto Sans TC'", txt = "TO：" + nameLine(), shown = Math.floor(lin(t, 0.75, 1.55) * Array.from(txt).length);
      const lw = textBox(ctx, [[txt, f]], 0, 0, 34);
      ctx.save();
      ctx.globalAlpha = 1 - out;
      ctx.translate(cx + 150 + ox + (1 - eo5(lk)) * -120, cy + 60);
      ctx.rotate(0.02);
      $part(ctx, "plate", lw / 2, 0, lw, 108, () => {
        ctx.shadowColor = "rgba(0,0,0,0.3)";
        ctx.shadowBlur = 14;
        ctx.shadowOffsetY = 6;
        ctx.fillStyle = "#ead4a6";
        $stroke(ctx, "fillRect", 0, -54, lw, 108);
        ctx.shadowColor = "transparent";
      });
      $part(ctx, "rim", lw / 2, 0, lw - 14, 94, () => {
        ctx.strokeStyle = "rgba(120,80,30,0.35)";
        ctx.setLineDash([10, 8]);
        ctx.lineWidth = 2;
        $stroke(ctx, "strokeRect", 8, -46, lw - 16, 92);
        ctx.setLineDash([]);
      });
      $part(ctx, "byline", lw / 2, 2, Math.max(1, lw - 68), 44, () => {
        ctx.font = f;
        ctx.fillStyle = "#3a2a1a";
        ctx.textBaseline = "middle";
        $stroke(ctx, "fillText", Array.from(txt).slice(0, shown).join(""), 34, 2);
        if (shown < Array.from(txt).length && Math.floor(t * 8) % 2) {
          $stroke(ctx, "fillRect", 34 + ctx.measureText(Array.from(txt).slice(0, shown).join("")).width + 4, -20, 4, 44);
        }
      });
      ctx.restore();
    }
    ctx.save();
    ctx.globalAlpha = 1 - out;
    ctx.translate(cx + ox, cy);
    ctx.rotate(-0.08 - (1 - k) * 0.3);
    ctx.scale(s, s);
    $part(ctx, "paper", 0, 0, 340, 420, () => {
      ctx.shadowColor = "rgba(0,0,0,0.35)";
      ctx.shadowBlur = 20;
      ctx.shadowOffsetY = 8;
      $stroke(ctx, "drawImage", stC, -200, -240);
      ctx.shadowColor = "transparent";
    });
    if (split && GIRL) $part(ctx, "figure", 0, -35, 290, 300, () => photo(ctx));
    const pm = lin(t, 0.5, 0.62);
    if (pm > 0) {
      ctx.save();
      ctx.translate(182, -196);
      ctx.rotate(0.25);
      const ps = (1.4 - 0.4 * eo(pm)) * 0.8;
      ctx.scale(ps, ps);
      ctx.strokeStyle = "#c8102e";
      ctx.fillStyle = "#c8102e";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      $part(ctx, "stamp", 0, 0, 207, 207, () => {
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.arc(0, 0, 100, 0, 7);
        $stroke(ctx, "stroke");
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, 78, 0, 7);
        $stroke(ctx, "stroke");
      });
      ctx.font = "900 34px 'Noto Sans TC'";
      const title = CFG.title.replace(/[¡!]/g, "");
      $part(ctx, "heading", 0, 2, Math.max(1, ctx.measureText(title).width), 34, () => $stroke(ctx, "fillText", title, 0, 2));
      $part(ctx, "badge", 0, 1, 118, 112, () => {
        ctx.font = "700 17px 'Noto Sans TC'";
        $stroke(ctx, "fillText", "THANK YOU", 0, -46);
        const d = /* @__PURE__ */ new Date();
        $stroke(ctx, "fillText", `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}`, 0, 48);
      });
      $part(ctx, "accent", 213, 0, 214, 76, () => {
        ctx.lineWidth = 4;
        for (let j = 0; j < 4; j++) {
          ctx.beginPath();
          for (let x = 108; x < 320; x += 6) {
            const yy = -30 + j * 20 + Math.sin(x * 0.08) * 6;
            x === 108 ? ctx.moveTo(x, yy) : ctx.lineTo(x, yy);
          }
          $stroke(ctx, "stroke");
        }
      });
      ctx.restore();
    }
    ctx.restore();
    if (land >= 0 && land < 0.35) {
      const q = land / 0.35;
      $part(ctx, "effect", cx, cy + 40, 410 + q * 440, 130 + q * 140, () => {
        ctx.save();
        ctx.strokeStyle = `rgba(255,255,255,${0.7 * (1 - q)})`;
        ctx.lineWidth = 10 * (1 - q);
        ctx.beginPath();
        ctx.ellipse(cx, cy + 40, 200 + q * 220, 60 + q * 70, 0, 0, 7);
        $stroke(ctx, "stroke");
        ctx.restore();
      });
    }
  }
  function vBubble(ctx, t) {
    const D = CFG.dur, bx = 300, POP = 1.05, by0 = 820;
    for (let i = 0; i < 24; i++) {
      const st = R(i, 1) * (D - 0.5), l2 = t - st;
      if (l2 < 0 || l2 > 2.2) continue;
      const x = bx - 220 + R(i, 2) * 760 + Math.sin(l2 * 3 + i) * 20, y = 1110 - l2 * (220 + R(i, 3) * 200), r = 8 + R(i, 4) * 22;
      $part(ctx, "confetti", x, y, 2 * r + 2, 2 * r + 2, () => bubbleDraw(ctx, x, y, r, t + i, 0.5));
    }
    const out = ei(lin(t, D - 0.45, D - 0.05));
    if (t < POP) {
      const by = 1180 - (1180 - by0) * eo(lin(t, 0, 0.95)) + Math.sin(t * 4) * 8;
      $part(ctx, "figure", bx, by, 236, 236, () => {
        ctx.save();
        ctx.beginPath();
        ctx.arc(bx, by, 118, 0, 7);
        ctx.clip();
        drawBust(ctx, bx, by, 110, t);
        ctx.restore();
      });
      $part(ctx, "bubble", bx, by, 255, 255, () => bubbleDraw(ctx, bx, by, 125, t));
      return;
    }
    const l = t - POP, s = eback(lin(t, POP, POP + 0.25), 2);
    ctx.save();
    ctx.globalAlpha = 1 - out;
    ctx.translate(bx, by0 - out * 60);
    ctx.scale(s * (1 - out * 0.5), s * (1 - out * 0.5));
    $part(ctx, "figure", 0, 0, 240, 240, () => drawBust(ctx, 0, 0, 110, t));
    ctx.restore();
    if (l < 0.5) {
      const q = l / 0.5, r = 125 + l * 260, d = 130 + eo(q) * 170;
      ctx.save();
      $part(ctx, "effect", bx, by0, 2 * r + 6, 2 * r + 6, () => {
        ctx.strokeStyle = `rgba(200,240,255,${1 - q})`;
        ctx.lineWidth = 6 * (1 - q);
        ctx.beginPath();
        ctx.arc(bx, by0, r, 0, 7);
        $stroke(ctx, "stroke");
      });
      $part(ctx, "accent", bx, by0 + l * l * 300, 2 * d + 14, 2 * d + 14, () => {
        ctx.fillStyle = `rgba(220,245,255,${1 - q})`;
        for (let i = 0; i < 18; i++) {
          const a = i / 18 * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(bx + Math.cos(a) * d, by0 + Math.sin(a) * d + l * l * 300, 6 * (1 - q) + 1, 0, 7);
          $stroke(ctx, "fill");
        }
      });
      ctx.restore();
    }
    const pk = lin(t, POP + 0.05, POP + 0.3);
    if (pk > 0) {
      const f1 = "900 60px 'Noto Sans TC'", f2 = "900 34px 'Noto Sans TC'", pw = textBox(ctx, [[CFG.title, f1], [nameLine(), f2]], 0, 0, 40), ph = 156;
      ctx.save();
      ctx.globalAlpha = 1 - out;
      ctx.translate(bx + 150, by0 - 30 - out * 80);
      const ps = eback(pk, 1.8);
      ctx.scale(ps, ps);
      $part(ctx, "plate", pw / 2, 0, pw, ph, () => {
        ctx.fillStyle = "rgba(255,255,255,0.93)";
        ctx.beginPath();
        ctx.roundRect(0, -ph / 2, pw, ph, ph / 2);
        $stroke(ctx, "fill");
      });
      $part(ctx, "rim", pw / 2, 0, pw + 6, ph + 6, () => {
        ctx.strokeStyle = "#7cc8ff";
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.roundRect(0, -ph / 2, pw, ph, ph / 2);
        $stroke(ctx, "stroke");
      });
      ctx.font = f1;
      ctx.textBaseline = "middle";
      const titleW2 = Math.max(1, ctx.measureText(CFG.title).width);
      $part(ctx, "heading", 40 + titleW2 / 2, -24, titleW2, 60, () => {
        let x = 40;
        Array.from(CFG.title).forEach((c, i) => {
          const k = lin(t, POP + 0.12 + i * 0.06, POP + 0.32 + i * 0.06);
          const cw = ctx.measureText(c).width;
          if (k > 0) {
            ctx.globalAlpha = (1 - out) * Math.min(1, k * 2);
            ctx.fillStyle = "#2a6ad0";
            $stroke(ctx, "fillText", c, x, -24 - (1 - eback(k, 2.5)) * 40);
          }
          x += cw;
        });
      });
      const nk = lin(t, POP + 0.5, POP + 0.75);
      if (nk > 0) {
        ctx.globalAlpha = (1 - out) * nk;
        ctx.font = f2;
        ctx.fillStyle = "#4a5878";
        const nameW = Math.max(1, ctx.measureText(nameLine()).width);
        $part(ctx, "byline", 40 + nameW / 2, 40, nameW, 34, () => $stroke(ctx, "fillText", nameLine(), 40, 40));
      }
      ctx.restore();
    }
  }
  function bubbleDraw(ctx, x, y, r, t, wob = 1) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1 + Math.sin(t * 7) * 0.04 * wob, 1 - Math.sin(t * 7) * 0.04 * wob);
    const g2 = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
    g2.addColorStop(0, "rgba(255,255,255,0.04)");
    g2.addColorStop(0.85, "rgba(200,230,255,0.12)");
    g2.addColorStop(1, "rgba(255,255,255,0.45)");
    ctx.fillStyle = g2;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, 7);
    $stroke(ctx, "fill");
    const rg = ctx.createLinearGradient(-r, -r, r, r);
    rg.addColorStop(0, "rgba(255,120,200,0.75)");
    rg.addColorStop(0.5, "rgba(120,220,255,0.75)");
    rg.addColorStop(1, "rgba(255,230,120,0.75)");
    ctx.strokeStyle = rg;
    ctx.lineWidth = Math.max(2, r * 0.04);
    $stroke(ctx, "stroke");
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.beginPath();
    ctx.ellipse(-r * 0.4, -r * 0.45, r * 0.22, r * 0.1, -0.6, 0, 7);
    $stroke(ctx, "fill");
    ctx.restore();
  }
  function vMemo(ctx, t) {
    const D = CFG.dur, cx = 380, cy = 845, w = 600, h = 280;
    const fall = lin(t, 0, 0.38), land = t - 0.38;
    let y = cy - (1 - ei(fall)) * 760, rot = -0.05 + (1 - fall) * 0.3 * Math.sin(t * 9), sx = 1, sy = 1;
    if (land >= 0) {
      const b = Math.exp(-land * 9) * Math.sin(land * 30);
      sy = 1 - b * 0.12;
      sx = 1 + b * 0.08;
      rot = -0.05 + b * 0.04;
    }
    const out = ei(lin(t, D - 0.5, D - 0.05));
    y -= out * 320;
    rot -= out * 0.7;
    ctx.save();
    ctx.globalAlpha = 1 - out;
    ctx.translate(cx - out * 520, y);
    ctx.rotate(rot);
    ctx.scale(sx, sy);
    $part(ctx, "paper", 0, 0, w, h, () => {
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.35)";
      ctx.shadowBlur = 26;
      ctx.shadowOffsetY = 12;
      ctx.fillStyle = "#fffaf0";
      $stroke(ctx, "fillRect", -w / 2, -h / 2, w, h);
      ctx.restore();
    });
    $part(ctx, "accent", 0, 0, w - 40, h, () => {
      ctx.strokeStyle = "rgba(120,160,220,0.35)";
      ctx.lineWidth = 2;
      for (let ly = -h / 2 + 74; ly < h / 2; ly += 48) {
        ctx.beginPath();
        ctx.moveTo(-w / 2 + 20, ly);
        ctx.lineTo(w / 2 - 20, ly);
        $stroke(ctx, "stroke");
      }
      ctx.strokeStyle = "rgba(230,90,110,0.5)";
      ctx.beginPath();
      ctx.moveTo(-w / 2 + 128, -h / 2);
      ctx.lineTo(-w / 2 + 128, h / 2);
      $stroke(ctx, "stroke");
    });
    const bk = lin(t, 0.45, 0.7);
    if (bk > 0) {
      ctx.save();
      ctx.translate(-w / 2 + 66, -h / 2 + 78);
      ctx.rotate(-0.15);
      const s = eback(bk, 2);
      ctx.scale(s, s);
      $part(ctx, "figure", 0, 0, 144, 144, () => drawBust(ctx, 0, 0, 62, t));
      ctx.restore();
    }
    const tw = lin(t, 0.6, 1.15);
    if (tw > 0) {
      ctx.save();
      ctx.font = `700 76px ${HAND}`;
      ctx.textBaseline = "middle";
      const W2 = ctx.measureText(CFG.title).width;
      $part(ctx, "heading", -w / 2 + 146 + W2 / 2, -h / 2 + 96, Math.max(1, W2), 76, () => {
        ctx.beginPath();
        ctx.rect(-w / 2 + 140, -h / 2, W2 * tw + 12, h);
        ctx.clip();
        ctx.fillStyle = "#2a2a40";
        $stroke(ctx, "fillText", CFG.title, -w / 2 + 146, -h / 2 + 96);
      });
      ctx.restore();
    }
    const nw = lin(t, 1.05, 1.5);
    if (nw > 0) {
      ctx.save();
      ctx.font = `700 42px ${HAND}`;
      ctx.textBaseline = "middle";
      const txt = nameLine();
      {
        const _w = ctx.measureText(txt).width, _av = w - 196;
        if (_w > _av) ctx.font = `700 ${Math.floor(42 * _av / _w)}px ${HAND}`;
      }
      const W2 = ctx.measureText(txt).width;
      $part(ctx, "byline", -w / 2 + 146 + W2 / 2, 50, Math.max(1, W2), 42, () => {
        ctx.beginPath();
        ctx.rect(-w / 2 + 140, -10, W2 * nw + 12, 120);
        ctx.clip();
        ctx.fillStyle = "#d04a6a";
        $stroke(ctx, "fillText", txt, -w / 2 + 146, 50);
      });
      ctx.restore();
    }
    const hk = lin(t, 1.45, 1.85);
    if (hk > 0) $part(ctx, "badge", w / 2 - 64, h / 2 - 64, 58, 58, () => {
      heartPath(ctx, w / 2 - 64, h / 2 - 64, 30);
      ctx.setLineDash([400]);
      ctx.lineDashOffset = 400 * (1 - hk);
      ctx.strokeStyle = "#e8506a";
      ctx.lineWidth = 6;
      ctx.lineCap = "round";
      $stroke(ctx, "stroke");
      ctx.setLineDash([]);
    });
    for (const [tx, ty, tr, k0, col] of [[-w / 2 + 34, -h / 2 - 4, -0.6, 0.42, "#ffb3c7"], [w / 2 - 34, -h / 2 - 4, 0.6, 0.5, "#a8e0ff"]]) {
      const k = lin(t, k0, k0 + 0.12);
      if (k <= 0) continue;
      ctx.save();
      ctx.translate(tx, ty);
      ctx.rotate(tr);
      const s = 1.4 - 0.4 * eo(k);
      ctx.scale(s, s);
      ctx.globalAlpha = (1 - out) * k * 0.92;
      $part(ctx, "ribbon", 0, 0, 124, 36, () => {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(-62, -18);
        for (let i = 0; i <= 6; i++) ctx.lineTo(-62 + i * 20.6, -18 + (i % 2 ? 3 : 0));
        ctx.lineTo(62, 18);
        for (let i = 6; i >= 0; i--) ctx.lineTo(-62 + i * 20.6, 18 - (i % 2 ? 3 : 0));
        $stroke(ctx, "fill");
        ctx.fillStyle = "rgba(255,255,255,0.55)";
        for (let i = -48; i < 60; i += 20) {
          ctx.beginPath();
          ctx.arc(i, 0, 4, 0, 7);
          $stroke(ctx, "fill");
        }
      });
      ctx.restore();
    }
    ctx.restore();
    smallBurst(ctx, cx, cy + h / 2 - 20, land, 10, 1.2);
  }
  function sceneCard(ctx, t) {
    const parts = window.alertCard || {};
    const style = window.alertCardStyle?.custom ? window.alertCardStyle : null;
    const big = CFG.n > 0, D = CFG.dur, pal = PAL[CFG.pal];
    if (window.alertPiecePainter?.label) {
      window.alertPiecePainter.label("titleBox", CFG.title);
      window.alertPiecePainter.label("lineBox", window.alertEvent === "follow" ? "{name}" : big ? LX("nameGift", "{name}", "{count}") : LX("nameSub", "{name}"));
    }
    const inK = lin(t, 0, 0.42), outK = ei(lin(t, D - 0.45, D - 0.05));
    const sc = big ? 1.15 : 1;
    const x0 = 60 + (1 - eback(inK, 1.2)) * -1100 - outK * 1100, y0 = 860;
    ctx.save();
    ctx.translate(x0, y0);
    ctx.scale(sc, sc);
    const path = () => {
      const offset = style?.slant ?? 34, radius = style?.radius || 0;
      ctx.beginPath();
      if (!radius) {
        ctx.moveTo(23 + offset / 2, -92);
        ctx.lineTo(883 + offset / 2, -92);
        ctx.lineTo(883 - offset / 2, 92);
        ctx.lineTo(23 - offset / 2, 92);
      } else {
        ctx.save();
        ctx.transform(1, 0, -offset / 184, 1, 0, 0);
        ctx.roundRect(23, -92, 860, 184, radius);
        ctx.restore();
      }
      ctx.closePath();
    };
    $part(ctx, "plate", 453, 0, 894, 184, () => {
      ctx.save();
      ctx.shadowColor = style?.highlight || pal.glow;
      ctx.shadowBlur = style?.glow ?? 30;
      path();
      const bd = ctx.createLinearGradient(0, -92, 0, 92);
      bd.addColorStop(0, style?.top || "#22184a");
      bd.addColorStop(1, style?.bottom || "#0c0820");
      ctx.fillStyle = bd;
      $stroke(ctx, "fill");
      ctx.restore();
    });
    if (big || t > 0.45 && t < 0.95) $part(ctx, "effect", 453, 0, 894, 184, () => {
      ctx.save();
      path();
      ctx.clip();
      if (big) {
        ctx.globalCompositeOperation = "lighter";
        for (let i = 0; i < 18; i++) {
          const yy = -92 + R(i, 1) * 184, len = 120 + R(i, 2) * 300, x = ((R(i, 3) * 1400 - t * (900 + R(i, 4) * 900)) % 1400 + 1400) % 1400 - 200;
          ctx.fillStyle = `rgba(150,220,255,${0.12 + R(i, 5) * 0.2})`;
          $stroke(ctx, "fillRect", x, yy, len, 2 + R(i, 6) * 3);
        }
        ctx.globalCompositeOperation = "source-over";
      }
      const sw = lin(t, 0.45, 0.95);
      if (sw > 0 && sw < 1) {
        const gx = -200 + sw * 1300;
        const gr = ctx.createLinearGradient(gx - 140, 0, gx + 140, 0);
        gr.addColorStop(0, "rgba(255,255,255,0)");
        gr.addColorStop(0.5, "rgba(255,255,255,0.35)");
        gr.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = gr;
        $stroke(ctx, "fillRect", -100, -100, 1100, 200);
      }
      ctx.restore();
    });
    if (!style || style.thickness) $part(ctx, "rim", 453, 0, 894, 184, () => {
      ctx.save();
      path();
      const eg = ctx.createLinearGradient(0, 0, 900, 0);
      eg.addColorStop(0, style?.edge || pal.edge[0]);
      eg.addColorStop(1, style?.highlight || pal.edge[1]);
      ctx.strokeStyle = eg;
      ctx.lineWidth = style?.thickness ?? 6;
      $stroke(ctx, "stroke");
      ctx.restore();
    });
    const bk = lin(t, 0.18, 0.46);
    if (bk > 0 && parts.faceBox?.visible !== false) {
      $group("faceBox", () => {
        ctx.save();
        cardPart(ctx, parts.faceBox?.motionOnly ? null : parts.faceBox, 200, 820, 236, 236, sc);
        ctx.translate(140, -40);
        const bs = eback(bk, 2.2);
        ctx.scale(bs, bs);
        if (!parts.faceBox?.paint || parts.faceBox.paint(ctx, 0, 0, 236, 236, parts.faceBox.pos) === false) drawBust(ctx, 0, 0, 118, t);
        ctx.restore();
      });
    }
    const tk = lin(t, 0.28, 0.5);
    if (tk > 0 && parts.titleBox?.visible !== false) {
      $group("titleBox", () => {
        ctx.save();
        cardPart(ctx, parts.titleBox?.motionOnly ? null : parts.titleBox, 620, 842, 540, 96, sc);
        ctx.translate(290, -18);
        const ts = tk < 1 ? 1.6 - 0.6 * eback(tk, 1.6) : 1;
        ctx.scale(ts, ts);
        if (!parts.titleBox?.paint || parts.titleBox.paint(ctx, 270, 0, 540, 96, parts.titleBox.pos, CFG.title) === false) {
          ctx.font = /[閱]/.test(CFG.title) ? "900 84px 'Noto Sans TC'" : "84px 'Dela Gothic One', 'Noto Sans TC'";
          ctx.textBaseline = "middle";
          ctx.lineJoin = "round";
          {
            const _w = ctx.measureText(CFG.title).width;
            if (_w > 540) ctx.scale(540 / _w, 540 / _w);
          }
          ctx.strokeStyle = "#0c0820";
          ctx.lineWidth = 22;
          $stroke(ctx, "strokeText", CFG.title, 0, 0);
          ctx.strokeStyle = pal.edge[1];
          ctx.lineWidth = 12;
          $stroke(ctx, "strokeText", CFG.title, 0, 0);
          ctx.strokeStyle = "#fff";
          ctx.lineWidth = 4;
          $stroke(ctx, "strokeText", CFG.title, 0, 0);
          ctx.fillStyle = palFill(ctx, -40, 40, t, pal);
          $stroke(ctx, "fillText", CFG.title, 0, 0);
        }
        ctx.restore();
      });
    }
    const nk = eo(lin(t, 0.45, 0.65));
    if (nk > 0 && parts.lineBox?.visible !== false) {
      $group("lineBox", () => {
        ctx.save();
        ctx.globalAlpha = nk;
        cardPart(ctx, parts.lineBox?.motionOnly ? null : parts.lineBox, 625, 912, 545, 48, sc);
        ctx.translate(292 + (1 - nk) * 40, 52);
        const line = window.alertEvent === "follow" ? "{name}" : CFG.n ? LX("nameGift", "{name}", CFG.n) : LX("nameSub", "{name}");
        if (!parts.lineBox?.paint || parts.lineBox.paint(ctx, 272.5, 0, 545, 48, parts.lineBox.pos, line) === false) {
          ctx.font = "900 40px 'Noto Sans TC'";
          ctx.textBaseline = "middle";
          ctx.fillStyle = "#fff";
          fitText(ctx, nameLine(), 0, 0, 545, "900 40px 'Noto Sans TC'", "#fff", null, 0, "left");
        }
        ctx.restore();
      });
    }
    if (big) {
      const gk = lin(t, 0.5, 0.75);
      if (gk > 0) {
        const s = eback(gk, 2.4) * (1 + Math.sin(t * 12) * 0.04);
        $part(ctx, "gift", 840, -98, 90, 90, () => giftBox(ctx, 840, -98, s, "#ff5a8c"));
        $part(ctx, "amount", 902, -80, 115, 60, () => {
          ctx.save();
          ctx.translate(840, -98);
          ctx.scale(s, s);
          ctx.font = "44px 'Dela Gothic One'";
          ctx.textAlign = "center";
          ctx.lineJoin = "round";
          ctx.strokeStyle = "#1a0838";
          ctx.lineWidth = 10;
          $stroke(ctx, "strokeText", "×" + CFG.n, 62, 30);
          ctx.fillStyle = "#ffe14a";
          $stroke(ctx, "fillText", "×" + CFG.n, 62, 30);
          ctx.restore();
        });
      }
    }
    ctx.restore();
    if (t > 0.3 && t < 1.1) $part(ctx, "star", x0 + 140 * sc, y0 - 40 * sc, 600, 600, () => {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const n = big ? 14 : 8;
      for (let i = 0; i < n; i++) {
        const p = lin(t, 0.3 + R(i, 1) * 0.3, 0.8 + R(i, 1) * 0.3);
        if (p <= 0 || p >= 1) continue;
        const a = R(i, 2) * Math.PI * 2, d = 80 + eo(p) * (120 + R(i, 3) * 140);
        star4(ctx, x0 + 140 * sc + Math.cos(a) * d, y0 - 40 * sc + Math.sin(a) * d, (16 + R(i, 4) * 22) * Math.sin(p * Math.PI), i % 2 ? "#fff" : "#bff0ff", 1);
      }
      ctx.restore();
    });
  }
  function giftBox(ctx, x, y, s, col) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.fillStyle = col;
    ctx.strokeStyle = "#1a0838";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.rect(-36, -10, 72, 50);
    $stroke(ctx, "fill");
    $stroke(ctx, "stroke");
    ctx.beginPath();
    ctx.rect(-42, -26, 84, 18);
    $stroke(ctx, "fill");
    $stroke(ctx, "stroke");
    ctx.fillStyle = "#ffe14a";
    $stroke(ctx, "fillRect", -7, -26, 14, 66);
    $stroke(ctx, "strokeRect", -7, -26, 14, 66);
    ctx.beginPath();
    ctx.ellipse(-16, -34, 16, 10, -0.5, 0, 7);
    ctx.ellipse(16, -34, 16, 10, 0.5, 0, 7);
    $stroke(ctx, "fill");
    $stroke(ctx, "stroke");
    ctx.restore();
  }
  return { sceneCard, sceneGate, sceneGod, scenePanel, sceneSlot, sceneTen, v2Cards, v2Chest, v2Concert, v2Cosmos, v2Curtain, v2Dice, v2Extra, v2Finish, v2Firework, v2Giant, v2Gimmick, v2Meteor, v2Pinball, v2Rewind, v2Rocket, v2Roulette, v2Scan, v2Ten, v2Versus, v2Xs8tD1, v2Xs8tD2, v2Xs8tD3, v2Zen, vBubble, vGacha, vGift, vMemo, vNeon, vPlane, vRaid1, vRaid1B, vRaid2, vRaid2B, vRaid3, vRaid3B, vRaid4, vRaid4B, vSpeech, vStamp, xg10_d4, xg10t_d1, xg10t_d2, xg10t_d3, xs8_d4, xt9_d4, xt9t_d1, xt9t_d2, xt9t_d3 };
};

;
// alert-show/design-motifs.js
(function() {
  "use strict";
  const patterns = new Map(window.AlertMotifData.map((k) => [k.id, k]));
  const channels = {
    drawImage: "bitmap",
    putImageData: "bitmap",
    stroke: "outline",
    strokeRect: "outline",
    fillText: "letters",
    strokeText: "letters",
    fill: "surface",
    fillRect: "surface"
  };
  const inks = { bitmap: "images", outline: "strokes", letters: "glyphs", surface: "fills" };
  let state;
  function replace(ctx, item, x, y, w, h, key, measured = false) {
    if (!(w > 0 && h > 0)) return true;
    const replaces = item.surface && window.AlertSurface.replaces(item.surface, key, !!(item.image || item.text));
    ctx.save();
    try {
      ctx.globalAlpha *= item.alpha;
      if (item.filter) ctx.filter = item.filter;
      if (item.blend) ctx.globalCompositeOperation = item.blend;
      if (item.surface) {
        window.AlertSurface.draw(ctx, item.surface, { x, y, w, h }, item.surfaceImage);
        if (replaces || measured) return true;
      }
      if (item.image) {
        const scale = Math.min(w / item.image.width, h / item.image.height);
        const iw = item.image.width * scale, ih = item.image.height * scale;
        ctx.drawImage(item.image, x - iw / 2, y - ih / 2, iw, ih);
      } else if (item.text) {
        const p = item.params;
        ctx.font = Math.round(p.weight / 100) * 100 + " " + p.size + "px " + item.font;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.lineJoin = "round";
        ctx.strokeStyle = p.stroke;
        ctx.fillStyle = p.color;
        if (p.outline) ctx.lineWidth = p.outline * 2;
        const lines = item.text.split("\n");
        lines.forEach((line, i) => {
          const cy = y + (i - (lines.length - 1) / 2) * p.size * 1.2;
          if (p.outline) ctx.strokeText(line, x, cy);
          ctx.fillText(line, x, cy);
        });
      } else return false;
      return true;
    } finally {
      ctx.restore();
    }
  }
  function selected(key) {
    if (state.probe) state.probe.add(key);
    return state.layers.get(key);
  }
  function stroke(ctx, op, ...args) {
    if (ctx !== state.ctx && ctx !== bctx) return ctx[op](...args);
    const slot = state.phase + (state.part || channels[op]);
    const item = selected(slot);
    if (!item || state.replaced === item) return;
    const { params, text, image } = item;
    if (params.ink !== "allInk" && params.ink !== inks[channels[op]]) return;
    const index = ++item.index;
    if (index < params.firstInk || params.lastInk && index > params.lastInk) return;
    if (text && channels[op] === "letters") args[0] = text;
    if (image && op === "drawImage") {
      args[0] = image;
      if (args.length === 9) args.splice(1, 4, 0, 0, image.width, image.height);
    }
    if (!params.tint && !item.filter && !item.blend && item.alpha === 1) return ctx[op](...args);
    ctx.save();
    try {
      ctx.globalAlpha *= item.alpha;
      if (item.filter) ctx.filter = item.filter;
      if (item.blend) ctx.globalCompositeOperation = item.blend;
      if (params.tint) ctx.fillStyle = ctx.strokeStyle = ctx.shadowColor = params.color;
      ctx[op](...args);
    } finally {
      ctx.restore();
    }
  }
  function group(key, draw) {
    const prior = state.part;
    state.part = key;
    try {
      return draw();
    } finally {
      state.part = prior;
    }
  }
  function anchor(c, item, x, y, w, h, key) {
    if (item.surface) {
      item.anchored = true;
      if (!item.bounds) return;
      if (window.AlertSurface.replaces(item.surface, key, !!(item.text || item.image)))
        ({ x, y, w, h } = window.AlertSurface.bounds(item.surface, { x, y, w, h }));
    }
    item.bounds?.(c, x, y, w, h);
  }
  function part(c, key, x, y, w, h, draw) {
    if (key === "intro") return phase("in.", draw);
    const item = state.layers.get(state.phase + key);
    let attached;
    if (state.decor) {
      const custom = item?.text || item?.image;
      const paired = !item && state.plates?.get(state.phase + key);
      const owner = item ? (custom || window.AlertSurface.replaces(item.surface, key)) && item.surface : paired?.surface;
      attached = state.decor(c, key, { x, y, w, h }, owner, item?.edited || item?.surface || custom, state.phase, paired?.place);
    }
    if (!item || state.replaced === item) return group(key, draw);
    if (attached) return attached(() => group(key, draw));
    if (attached !== false || key !== "plate") anchor(c, item, x, y, w, h, key);
    if (attached !== false && !item.surface && !item.text && !item.image) return group(key, draw);
    if (attached !== false && !replace(c, item, x, y, w, h, key)) return group(key, draw);
    const old = state.replaced;
    state.replaced = item;
    try {
      return group(key, draw);
    } finally {
      state.replaced = old;
    }
  }
  function phase(tag, draw) {
    const prior = state.phase;
    state.phase = tag;
    try {
      return draw();
    } finally {
      state.phase = prior;
    }
  }
  function sequence(ctx, t, o) {
    const transition = state.layers.get("exit")?.params;
    const end = CFG.dur - (transition?.exitSpan || (o.exit ?? 0.55));
    const mode = transition && transition.exitMode !== "inherit" ? transition.exitMode : o.exitKind;
    const scene = (c) => {
      if (t < o.T) {
        if (o.fin) phase("in.", () => o.pre(c, t));
        else o.pre(c, t);
      } else {
        o.fin(c, t - o.T, t);
        if (o.cut !== false) {
          const alpha = (1 - lin(t, o.T, o.T + 0.16)) * (o.cutA ?? 0.8);
          if (alpha > 0) group("flash", () => {
            c.save();
            c.globalAlpha = alpha;
            c.fillStyle = o.cutCol || "#fff";
            stroke(c, "fillRect", 0, 0, W, H);
            c.restore();
          });
        }
      }
    };
    if (t >= end && selected("exit")) exitV2(ctx, lin(t, end, CFG.dur - 0.02), Math.floor(t * 60), scene, mode);
    else scene(ctx);
  }
  const shapes = window.AlertGeometryPrograms({ stroke, part, group, sequence });
  function render(ctx, kit, t, layers, probe, plates) {
    const prior = state, old = CFG, amount = P.amountText, msg = P.msg, card = window.alertCard, style = window.alertCardStyle;
    const quantity = kit.quantity ? window.alertQuantity ?? Math.max(1, Math.round(Number(P.n) || kit.quantity)) : 0;
    const data = { quantity, name: P.name, amount };
    state = { ctx, layers, probe, phase: "", part: "", plates };
    if (plates?.size || layers.get("plate")?.surface || layers.get("in.plate")?.surface)
      state.decor = window.AlertPieces.surfaceGroup();
    ctx.save();
    try {
      CFG = { ...kit.style, dur: kit.duration, n: quantity, gen: kit.binding };
      for (const [k, v] of Object.entries(kit.labels[P.lang] || kit.labels["zh-TW"]))
        CFG[k] = v.replace(/\{(name|quantity|amount)\}/g, (_, id) => data[id]);
      if (window.alertConversion) Object.assign(CFG, window.alertConversion);
      if (P.titleOverride) CFG.title = P.titleOverride;
      if (kit.binding) {
        const txt = genText(kit.binding);
        P.amountText = txt.big;
        P.msg = txt.small;
      }
      window.alertCard = {};
      window.alertCardStyle = null;
      for (const name of ["faceBox", "titleBox", "lineBox"]) {
        const item = layers.get(name);
        if (!item || !item.surface && (name === "faceBox" || !item.text && !item.image)) continue;
        window.alertCard[name] = { paint: (c, x, y, w, h) => {
          anchor(c, item, x, y, w, h, name);
          return replace(c, item, x, y, w, h, name);
        }, motionOnly: true };
      }
      if (kit.scale) {
        const [x, y, z] = kit.scale, ratio = z ?? (nameUnits() > 9 ? 1 : 1.18);
        ctx.translate(x, y);
        ctx.scale(ratio, ratio);
        ctx.translate(-x, -y);
      }
      shapes[kit.shape](ctx, t);
    } finally {
      ctx.restore();
      P.amountText = amount;
      P.msg = msg;
      CFG = old;
      state = prior;
      window.alertCard = card;
      window.alertCardStyle = style;
    }
  }
  window.AlertMotifs = { patterns, render, replace };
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
  function placeMotif(c, l, pos) {
    c.translate(pos.x, pos.y);
    c.rotate(pos.angle * Math.PI / 180);
    c.scale(pos.scale * (l.flipX ? -1 : 1), pos.scale * (l.flipY ? -1 : 1));
    if (pos.skew) c.transform(1, 0, Math.tan(pos.skew * Math.PI / 180), 1, 0, 0);
    c.translate(-960, -540);
  }
  function create({ comp, design, values, world, canvas, surfaces = /* @__PURE__ */ new Map(), media, mediaReady, jobs, still, onStop, lang, boardScale, flat = /* @__PURE__ */ new Map() }) {
    const probe = values.__preflight;
    const images = /* @__PURE__ */ new Map(), members = /* @__PURE__ */ new Map(), runs = /* @__PURE__ */ new Map(), roots = [], boxes = {};
    const indices = new Map(design.layers.map((l, i) => [l, i]));
    const brushes = comp.list.filter((l) => l.effect === "paint");
    if (!brushes.length) return null;
    const plateSets = /* @__PURE__ */ new WeakMap();
    if (brushes.some((l) => l.visible && l.surface && l.brush.kind === "motif" && ["plate", "in.plate"].includes(l.brush.params.slot))) {
      const sets = [];
      for (const l of brushes) {
        if (l.brush.kind !== "motif") continue;
        const { pattern, slot } = l.brush.params, scope = comp.scopes.get(l);
        let set = sets.find((s) => s.pattern === pattern && s.inside === l.inside && s.scope === scope && !s.channels.has(slot));
        if (!set) {
          set = { pattern, scope, inside: l.inside, channels: /* @__PURE__ */ new Map() };
          sets.push(set);
        }
        set.channels.set(slot, l);
        plateSets.set(l, set.channels);
      }
    }
    function platesFor(l, kit, time) {
      const set = plateSets.get(l);
      if (!set) return;
      let owners;
      for (const slot of ["plate", "in.plate"]) {
        const plate = set.get(slot);
        if (!plate?.visible || !plate.surface) continue;
        const pos = comp.sample(plate, time);
        if (!pos || pos.alpha <= 0) continue;
        const active = pos.style || plate;
        const at = (comp.time(plate, time) - active.brush.origin) * active.speed + active.brush.params.shift;
        if (at < 0 || at >= kit.duration) continue;
        const surface = active.surface || plate.surface;
        const custom = images.get(plate) || pos.caption || active.brush.translations?.[lang]?.text || active.brush.params.text;
        if (custom || window.AlertSurface.replaces(surface, slot)) {
          const place = surface.keepDecor ? (c) => placeMotif(c, plate, pos) : null;
          (owners ||= /* @__PURE__ */ new Map()).set(slot, { surface, place });
        }
      }
      return owners;
    }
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
      if (l.effect !== "paint" || flat.has(l)) {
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
    const direct = !flat.size && !design.base.visible && roots.length === 1 && !roots[0].inside && !design.layers.some((l) => l.visible && l.effect !== "paint");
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
    let motionSheet;
    const maskAreas = /* @__PURE__ */ new WeakMap();
    let outline;
    function inkArea(l, skipEmpty = false) {
      if (!outline) outline = mk(320, 180).getContext("2d", { willReadFrequently: true });
      outline.clearRect(0, 0, 320, 180);
      outline.drawImage(motionSheet, 0, 0, 320, 180);
      const data = outline.getImageData(0, 0, 320, 180).data;
      let left = 320, right = -1, top = 180, bottom = -1;
      for (let i = 3; i < data.length; i += 4) {
        if (data[i] < 4) continue;
        const n = i >> 2, x = n % 320, y = Math.floor(n / 320);
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
      if (right < left) return skipEmpty ? null : { x: 960, y: 540, w: l.w, h: l.h, matrix: new DOMMatrix() };
      return {
        x: (left + right + 1) * 3,
        y: (top + bottom + 1) * 3,
        w: (right - left + 1) * 6,
        h: (bottom - top + 1) * 6,
        matrix: new DOMMatrix()
      };
    }
    function masked(c, l, time, box) {
      const pos = comp.sample(l, time);
      if (!pos || pos.alpha <= 0) return;
      const surface = scratch[depth] ||= document.createElement("canvas");
      if (surface.width !== c.canvas.width || surface.height !== c.canvas.height) {
        surface.width = c.canvas.width;
        surface.height = c.canvas.height;
      }
      const local = surface.getContext("2d");
      local.resetTransform();
      local.clearRect(0, 0, surface.width, surface.height);
      local.setTransform(c.getTransform());
      maskAreas.delete(l);
      depth++;
      try {
        paintList(local, [l], time, box, true);
      } finally {
        depth--;
      }
      const area = maskAreas.get(l);
      if (!area) return;
      window.AlertMask.paint(local, l.mask, comp.time(l, time), area);
      c.save();
      try {
        c.resetTransform();
        if (l.blend && l.blend !== "normal") c.globalCompositeOperation = l.blend === "plus-lighter" ? "lighter" : l.blend;
        c.drawImage(surface, 0, 0);
      } finally {
        c.restore();
      }
    }
    function paintList(c, list, time, box, single = false) {
      let batch;
      function flush() {
        if (!batch) return;
        const start = probe && performance.now();
        const { kit, at, items, transform, owners } = batch;
        const separate = transform || list.length !== items.size || c === bctx || members.has(list[0].inside);
        if (!separate) window.AlertMotifs.render(c, kit, at, items, null, owners);
        else {
          if (!motionSheet) motionSheet = mk();
          const local = motionSheet.getContext("2d");
          let behind;
          local.setTransform(1, 0, 0, 1, 0, 0);
          local.clearRect(0, 0, 1920, 1080);
          window.AlertMotifs.render(local, kit, at, items, null, owners);
          if (transform?.measure) {
            const { l } = transform;
            const slot = l.brush.params.slot, item = items.get(slot);
            if (!item.anchored) {
              const area = inkArea(l, true);
              if (!area) {
                batch = null;
                return;
              }
              const args = [item, area.x, area.y, area.w, area.h, slot, true];
              if (window.AlertSurface.replaces(item.surface, slot, !!(item.text || item.image))) {
                local.clearRect(0, 0, 1920, 1080);
                window.AlertMotifs.replace(local, ...args);
                maskAreas.set(l, { ...window.AlertSurface.bounds(item.surface, area), matrix: area.matrix });
              } else {
                behind = args;
                maskAreas.set(l, area);
              }
            }
          }
          c.save();
          if (transform) {
            const { pos, l } = transform;
            placeMotif(c, l, pos);
            if (behind) window.AlertMotifs.replace(c, ...behind);
            if (l.mask || transform.measure) {
              const a = maskAreas.get(l) || inkArea(l);
              a.matrix = c.getTransform().multiply(a.matrix);
              maskAreas.set(l, a);
              if (still && indices.has(l)) {
                const m = a.matrix, r = Math.hypot(m.a, m.b);
                boxes[indices.get(l)] = {
                  x: m.a * a.x + m.c * a.y + m.e,
                  y: m.b * a.x + m.d * a.y + m.f,
                  w: r * a.w,
                  h: r * a.h,
                  angle: Math.atan2(m.b, m.a) * 180 / Math.PI,
                  inverse: [1, 0, 0, 1]
                };
              }
            }
          }
          c.drawImage(motionSheet, 0, 0);
          c.restore();
        }
        probe?.cost(batch.first, performance.now() - start, items.size > 1 ? "batch" : "");
        batch = null;
      }
      for (const l of list) {
        if (l.mask && !single) {
          flush();
          masked(c, l, time, box);
          continue;
        }
        if (l.brush.kind !== "motif") {
          flush();
          paint(c, l, time, box);
          continue;
        }
        const pos = comp.sample(l, time);
        if (!pos || pos.alpha <= 0) continue;
        const active = pos.style || l, b = active.brush;
        const p = pos.style ? B.fields(B.tools.get("motif").params, b.params) : b.params;
        const at = ((pos.sampleTime ?? comp.time(l, time)) - b.origin) * active.speed + p.shift;
        const kit = window.AlertMotifs.patterns.get(p.pattern);
        if (!kit || at < 0 || at >= kit.duration) continue;
        const rank = kit.slots.indexOf(p.slot);
        const surface = active.surface || l.surface;
        const measure = surface && ["surface", "outline", "letters", "bitmap", "flash"].includes(p.slot.replace(/^in\./, ""));
        const move = measure || !!l.mask || pos.x !== 960 || pos.y !== 540 || pos.angle || pos.skew || pos.scale !== 1 || l.flipX || l.flipY;
        const set = plateSets.get(l);
        if (batch && (kit !== batch.kit || at !== batch.at || rank <= batch.rank || move || batch.set !== set)) flush();
        if (!batch) batch = { kit, at, set, first: l, items: /* @__PURE__ */ new Map(), owners: platesFor(l, kit, time), transform: move ? { pos, l, measure } : null };
        batch.rank = rank;
        const text = expand(pos.caption || b.translations?.[lang]?.text || p.text);
        const item = {
          params: p,
          index: 0,
          text,
          font: text ? window.AlertFonts.family(l) : "",
          surface,
          surfaceImage: surfaces.get(l),
          image: images.get(l),
          alpha: Math.min(pos.alpha, 1),
          filter: window.AlertPieces.filters(active, pos),
          blend: l.mask || l.blend === "normal" ? "" : l.blend === "plus-lighter" ? "lighter" : l.blend
        };
        item.edited = move || item.alpha !== 1 || item.filter || item.blend || p.tint || p.ink !== "allInk" || p.firstInk > 1 || p.lastInk || p.shift || l.stack?.length || l.grade || l.tracks || l.frames?.length || l.delay || l.speed !== 1 || b.origin;
        if (l.mask || measure) {
          maskAreas.delete(l);
          item.bounds = (ctx, x, y, w, h) => maskAreas.set(l, { x, y, w, h, matrix: ctx.getTransform() });
        } else if (still && indices.has(l)) {
          const i = indices.get(l);
          item.bounds = (ctx, x, y, w, h) => {
            const m = ctx.getTransform(), s = Math.hypot(m.a, m.b) * pos.scale;
            boxes[i] = {
              x: m.a * x + m.c * y + m.e + pos.x - 960,
              y: m.b * x + m.d * y + m.f + pos.y - 540,
              w: s * w,
              h: s * h,
              angle: Math.atan2(m.b, m.a) * 180 / Math.PI + pos.angle,
              inverse: [1, 0, 0, 1]
            };
          };
          boxes[i] = { x: pos.x, y: pos.y, w: l.w * pos.scale, h: l.h * pos.scale, angle: pos.angle, inverse: [1, 0, 0, 1] };
        }
        batch.items.set(p.slot, item);
        if (move) flush();
      }
      flush();
    }
    function paint(c, l, time, box, isolated = false) {
      const pos = comp.sample(l, time);
      if (!pos || pos.alpha <= 0) return;
      const startCost = probe && performance.now();
      let nested = 0;
      if (!isolated && comp.groups.get(l.inside)?.effect === "paint" && (l.stack?.length || l.grade))
        return filtered(c, l, time, box, pos);
      const active = pos.style || l;
      const { kind, params, origin: start, beat } = active.brush;
      const schema = B.tools.get(kind), t = pos.sampleTime ?? comp.time(l, time), signal = clocks(l, time);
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
        lang,
        ...signal(beat)
      };
      const x = pos.x, y = pos.y;
      const surface = (kind === "plate" || kind === "rectangle") && (active.surface || l.surface);
      const parent = surface || l.mask || still && indices.has(l) ? c.getTransform() : null;
      c.save();
      try {
        if (pos.angle || pos.skew || pos.scale !== 1 || l.flipX || l.flipY) {
          c.translate(x, y);
          if (pos.angle) c.rotate(pos.angle * Math.PI / 180);
          c.scale(pos.scale * (l.flipX ? -1 : 1), pos.scale * (l.flipY ? -1 : 1));
          if (pos.skew) c.transform(1, 0, Math.tan(pos.skew * Math.PI / 180), 1, 0, 0);
          c.translate(-x, -y);
        }
        if (!isolated && !l.mask && l.blend && l.blend !== "normal") c.globalCompositeOperation = l.blend === "plus-lighter" ? "lighter" : l.blend;
        c.globalAlpha *= Math.min(1, pos.alpha);
        const filter = window.AlertPieces.filters(active, pos);
        if (filter) c.filter = filter;
        if (parent) {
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
          if (schema.category === "data") {
            const area = window.AlertBrushData.bounds(kind, params);
            bw = area.w;
            bh = area.h;
          }
          if (schema.category === "ink") {
            bw = params.areaWidth;
            bh = params.areaHeight;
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
          if (surface) {
            const replace = window.AlertSurface.replaces(surface, kind);
            if (!replace) c.save();
            try {
              let sx = px, sy = py;
              if (kind === "plate") {
                const a = eo(params.span > 0 ? lin(e.m, 0, params.span) : e.m < 0 ? 0 : 1);
                if (a <= 0) return;
                c.globalAlpha *= a;
                c.translate(x + (1 - a) * params.offsetX, y + (1 - a) * params.offsetY);
                c.rotate(params.angle * Math.PI / 180);
                sx = sy = 0;
              } else c.globalAlpha *= params.alpha * (params.fade ? eo(lin(e.m, 0, params.fade)) : 1);
              const area = { x: sx, y: sy, w: bw, h: bh };
              window.AlertSurface.draw(c, surface, area, surfaces.get(l));
              if (replace) ({ x: px, y: py, w: bw, h: bh } = window.AlertSurface.bounds(surface, area));
            } finally {
              if (!replace) c.restore();
            }
          }
          const matrix = c.getTransform();
          if (l.mask) maskAreas.set(l, { x: px, y: py, w: bw, h: bh, matrix });
          if (still && indices.has(l)) {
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
          if (surface && window.AlertSurface.replaces(surface, kind)) return;
        }
        const children = (next) => {
          if (!probe) return paintList(c, members.get(l.group) || [], time, next);
          const before = performance.now();
          try {
            return paintList(c, members.get(l.group) || [], time, next);
          } finally {
            nested += performance.now() - before;
          }
        };
        let p = pos.style ? B.fields(schema.params, params) : params;
        if (active.brush.translations?.[lang]) p = { ...p, ...active.brush.translations[lang] };
        if (pos.caption && "text" in p) p = { ...p, text: pos.caption };
        if (pos.face && "finish" in p && ["rainbow", "gold"].includes(pos.face)) p = { ...p, finish: pos.face };
        if (schema.category === "core") groups[kind](c, p, e, children);
        else if (probe?.capture && schema.category === "type") probe.capture(l, c, () => schema.draw(c, kind, p, e));
        else schema.draw(c, kind, p, e);
      } finally {
        c.restore();
        probe?.cost(l, performance.now() - startCost - nested);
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
      const maxScale = Math.min(1, Math.sqrt(8 / Math.max(1, runs.size)));
      const fixed = !still && !exits.size && !comp.scopes.has(l) && run.every((r) => r.brush.kind === "illustration" && !r.inside && !r.delay && !r.end && !r.shake && !r.frames.length && !r.tracks && !r.drivers && !r.gate && !r.link?.track && !r.brush.params.flicker && !r.glowCycle && r.enter === "none" && r.exit === "none" && r.colorFx === "none");
      let drawn = false;
      function render(t) {
        const resize = boardScale && !direct && !exits.size ? Math.min(maxScale, boardScale()) : maxScale;
        const width = Math.round(1920 * resize), height = Math.round(1080 * resize);
        if (fixed && drawn && sheet.width === width && sheet.height === height) return;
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
          paintList(c, run, t, origin);
        };
        const scope = comp.scopes.get(l), exit = exits.get(scope), at = comp.time(l, t);
        const end = exit?.end > exit?.delay ? exit.end : (scope?.comp || design).duration;
        const p = exit && window.AlertMotion.styleAt(exit, at, D.ease).brush.params;
        if (exit && at >= end) return;
        if (exit && at >= end - p.span && resize === 1) {
          const k = lin(at, end - p.span, end - Math.min(p.tail, p.span - 1e-3));
          exitV2(ctx, k, Math.floor(at * 60), draw, p.kind);
        } else draw(ctx);
        drawn = true;
      }
      return { l, el: sheet, ink: render };
    }
    function reset() {
      if (still) for (const key in boxes) delete boxes[key];
    }
    function bounds(l, p) {
      const b = l.brush.params;
      boxes[indices.get(l)] = { x: p.x, y: p.y, w: b.areaWidth * p.scale, h: b.areaHeight * p.scale, angle: p.angle, inverse: [1, 0, 0, 1] };
    }
    return { make, boxes, direct, reset, bounds, paintOne: (c, l, t) => paint(c, l, t, origin) };
  }
  window.AlertBrushRenderer = { create };
})();

;
// alert-show/design-stage.js
(function() {
  "use strict";
  const D = window.AlertDesign;
  const media = (key) => window.parent.AlertDemoMedia(key);
  const staticImages = /* @__PURE__ */ new Map();
  function singleFrame(header) {
    const view = new DataView(header);
    if (view.byteLength < 26) return false;
    if (view.getUint32(0) === 1380533830 && view.getUint32(8) === 1464156752) {
      return view.getUint32(12) !== 1448097880 || !(view.getUint8(20) & 2);
    }
    if (view.getUint32(0) !== 2303741511) return false;
    for (let i = 8; i + 8 <= view.byteLength; i += view.getUint32(i) + 12) {
      const type = view.getUint32(i + 4);
      if (type === 1633899596) return false;
      if (type === 1229209940) return true;
    }
    return false;
  }
  const clamp = (n) => Math.min(1, Math.max(0, n));
  function node(tag, parent, css) {
    const el = document.createElement(tag);
    if (css) Object.assign(el.style, css);
    if (parent) parent.appendChild(el);
    return el;
  }
  const F = window.AlertFonts;
  const textLayers = /* @__PURE__ */ new WeakMap();
  function textLayer(box, l, values) {
    const plate = l.surface && box.querySelector(".ad-plate-sheet");
    const art = window.AlertPieces.sprite(l, values);
    textLayers.set(box, art.attach(box));
    if (plate) box.prepend(plate);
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
  function mediaStyle(l) {
    const fit = l.fitRule;
    return {
      width: "100%",
      height: "100%",
      objectFit: fit?.mode || (l.lock ? "contain" : "fill"),
      ...fit ? { objectPosition: fit.x + "% " + fit.y + "%" } : {}
    };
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
  function create(message, canvas, defaultSound, mount) {
    const design = D.normalize(message.design);
    const values = {};
    const copy = design.eventCopy;
    const eventCopy = copy ? {} : null;
    const metric = D.metric[design.visualEvent] || D.metric[design.event];
    function project(input) {
      const raw = D.values({ ...input, design: null, eventType: design.event });
      if ((!raw.name || input.anonymous) && (!message.persistent || D.Events.inputs.includes(design.event))) {
        raw.name = design.event === "donation" ? { "zh-TW": "匿名", en: "Anonymous", ja: "匿名", ko: "익명", "zh-CN": "匿名", es: "Anónimo" }[message.lang] || "Anonymous" : { "zh-TW": "觀眾", en: "Viewer", ja: "視聴者", ko: "시청자", "zh-CN": "观众", es: "Espectador" }[message.lang] || "Viewer";
      }
      Object.assign(values, D.mapped(design, raw));
      if (copy) for (const [key, template] of Object.entries({
        title: copy.title,
        sub1: copy.byline,
        sub2: copy.detail,
        ticker: copy.ticker,
        medalText: copy.badge,
        unit: copy.unit ?? copy.title
      })) eventCopy[key] = D.expand(template, values);
    }
    project(message);
    Object.defineProperty(values, "generation", { value: 0, writable: true });
    const cues = D.resolveCues(design, values);
    const still = typeof message.frameAt === "number";
    const probe = still && message.muted && typeof message.preflight?.attach === "function" ? message.preflight : null;
    if (probe) Object.defineProperty(values, "__preflight", { value: probe });
    const surfaces = /* @__PURE__ */ new Map();
    const pieces = window.AlertPieces.create(design, values, (l, t, duration) => positionAt(l, t, duration, cues), still, surfaces);
    const world = node("div", mount || document.body, {
      position: "absolute",
      left: "50%",
      top: "50%",
      width: "1920px",
      height: "1080px",
      overflow: "hidden",
      visibility: "hidden",
      pointerEvents: "none"
    });
    if (mount) world.dataset.liveBoard = message.id;
    else world.id = "design-stage";
    const light = node("div", world, { position: "absolute", inset: "-50%", zIndex: 1, opacity: 0, visibility: "hidden" });
    let wholeScale = 1, wholeAngle = 0, wholeSkew = 0;
    const resize = () => {
      world.style.transform = "translate(-50%, -50%) rotate(" + wholeAngle + "deg) scale(" + Math.min(innerWidth / 1920, innerHeight / 1080) * wholeScale + ") skewX(" + wholeSkew + "deg)";
    };
    window.addEventListener("resize", resize);
    resize();
    const cleanup = [], layers = [], animations = [], masks = /* @__PURE__ */ new Map();
    const comp = window.AlertComposition.expand(design, values, cues);
    let flat = window.AlertComposition.flatRuns(design, (key) => !key.endsWith(".gif") && staticImages.get(key) !== false);
    const flatExtents = /* @__PURE__ */ new Map();
    const needsGlow = (l) => l.glow || l.tracks?.glow?.length;
    function pixelArea() {
      const scene = comp.list.filter((l) => !flat.has(l) && l.effect !== "paint" && l.effect !== "component" && !(D.isFrame(l) && l.shape === "none") && l.type === "effect" && l.visible && (l.effect !== "art" || needsGlow(l)));
      return scene.reduce((sum, l) => sum + l.w * l.h * (D.isFrame(l) ? 2 : 1), 0) + comp.list.reduce((sum, l) => sum + (l.visible && l.warp ? l.w * l.h * (needsGlow(l) ? 4 : 2) : 0), 0);
    }
    const sheetCount = comp.list.filter((l) => l.visible && l.surface && l.effect !== "paint").length;
    const sheetBudget = 38e6 / Math.max(1, sheetCount);
    const emitters = [];
    let ticks = 0, meterStart = 0, workMs = 0, last = 0, stalls = 0, fast = 0, step = 1, overdraw = false;
    let initial = 1, resolution = 1;
    function surface(box) {
      const sheet = node("canvas", box, { position: "absolute", inset: "0", width: "100%", height: "100%" });
      sheet.width = sheet.height = 1;
      return sheet;
    }
    function plate(layer, pos) {
      const sheet = layer.plate, l = pos?.style || layer.l, s = l.surface;
      if (!pos) {
        if (sheet.width !== 1 || sheet.height !== 1) sheet.width = sheet.height = 1;
        return;
      }
      if (!s) return;
      const box = { x: l.w / 2, y: l.h / 2, w: l.w, h: l.h };
      const b = window.AlertSurface.bounds(s, box);
      const margin = s.strokeWidth + 2, w = Math.ceil(b.w + 2 * margin), h = Math.ceil(b.h + 2 * margin);
      const scale = Math.min(resolution, 3840 / w, 2160 / h, Math.sqrt(sheetBudget / (w * h)));
      const width = Math.max(1, Math.round(w * scale)), height = Math.max(1, Math.round(h * scale));
      const dirty = sheet.width !== width || sheet.height !== height;
      if (!dirty && !pos.style && !s.asset) return;
      if (dirty) {
        sheet.width = width;
        sheet.height = height;
      }
      const x = b.x - w / 2, y = b.y - h / 2;
      Object.assign(sheet.style, { left: x + "px", top: y + "px", right: "auto", bottom: "auto", width: w + "px", height: h + "px" });
      const ctx = sheet.getContext("2d");
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.setTransform(width / w, 0, 0, height / h, -x * width / w, -y * height / h);
      window.AlertSurface.draw(ctx, s, box, surfaces.get(layer.l));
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
        painter.paint(ctx, l, values, pos.elapsed, pos, image, step);
      } finally {
        ctx.restore();
      }
    }
    let ink, closed = false, draw = window.draw, soundtrack, drawing, textCode, portrait = null, nativeDuration;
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
    async function prepareImages(images, jobs) {
      const sources = /* @__PURE__ */ new Map();
      const assets = () => new Set([...flat.keys()].filter((l) => l.type === "image").map((l) => l.asset));
      const inspect = [...assets()].filter((key) => !key.endsWith(".jpg") && !staticImages.has(key));
      if (inspect.length) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 1800);
        onStop(() => controller.abort());
        await Promise.all(inspect.map(async (key) => {
          try {
            const response = await fetch(media(key), { signal: controller.signal });
            if (!response.ok) return;
            const blob = await response.blob();
            const single = singleFrame(await blob.slice(0, 65536).arrayBuffer());
            if (closed) return;
            if (staticImages.size >= 1024) staticImages.delete(staticImages.keys().next().value);
            staticImages.set(key, single);
            if (single) sources.set(key, blob);
          } catch {
          }
        }));
        clearTimeout(timeout);
        if (closed) return;
        flat = window.AlertComposition.flatRuns(design, (key) => key.endsWith(".jpg") || staticImages.get(key) === true);
      }
      initial = resolution = Math.min(1, Math.max(0.5, innerWidth / 1920), Math.sqrt(38e6 / Math.max(1, pixelArea())));
      for (const key of assets()) {
        const url = sources.has(key) ? URL.createObjectURL(sources.get(key)) : null;
        jobs.push(mediaReady(new Image(), url || media(key)).then((img) => images.set(key, img)).finally(() => {
          if (url) URL.revokeObjectURL(url);
        }));
      }
    }
    async function prepare() {
      const jobs = [], images = /* @__PURE__ */ new Map();
      await prepareImages(images, jobs);
      if (closed) return;
      function loadText(l) {
        const ready = F.load(l, values, onStop);
        jobs.push(Promise.race([ready, new Promise((resolve) => setTimeout(resolve, l.fontAsset || l.systemFont ? 1500 : 400))]));
      }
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
      const batches = window.AlertComposition.batches(design, flat);
      probe?.attach({ design, values, comp, cues, flat, batches, info, draw: (t) => frame(t, nativeDuration) });
      const boardScale = mount ? () => Math.min(1, Math.max(0.25, Math.ceil(
        Math.min(innerWidth / 1920, innerHeight / 1080) * (window.devicePixelRatio || 1) * (Number(mount.dataset.scale) || 1) * 8
      ) / 8)) : null;
      ink = window.AlertBrushRenderer.create({ comp, design, values, world, canvas, surfaces, media, mediaReady, jobs, still, onStop, lang: message.lang, boardScale, flat });
      for (const l of [...comp.list, ...native, design.faceBox]) {
        if (l.visible && l.surface?.asset) {
          jobs.push(drawingImage(l.surface.asset, l).then((source) => surfaces.set(l, source)));
        }
      }
      for (const l of [...comp.list, ...native]) {
        if (flat.has(l)) {
          if (l.type === "text") loadText(l);
          const group = flat.get(l);
          if (group) layers.push(window.AlertComposition.composite(group, world, comp, values, ink, still, flatExtents, flat.size, images));
          continue;
        }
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
        if (!piece && l.surface) {
          layer.plate = surface(box);
          layer.plate.className = "ad-plate-sheet";
          layer.plate.style.zIndex = "-1";
          if (l.effect === "shape") continue;
        }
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
            const img = node("img", l.effect === "art" ? box : null, mediaStyle(l));
            if (layer.sheet && l.effect === "art") img.style.position = "relative";
            const src = l.icon === "custom" ? media(l.asset) : "assets/" + l.icon + ".webp";
            jobs.push(mediaReady(img, src).then((result) => {
              layer.image = result;
            }));
          }
        } else if (l.type === "text") {
          loadText(l);
        } else {
          const visual = node(l.type === "video" ? "video" : "img", box, mediaStyle(l));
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
        jobs.push(window.AlertDrawing.createText({ world, code, values, onStop, fail }).then((result) => {
          textCode = result;
        }));
      }
      await Promise.all(jobs.map((job) => job.catch(fail)));
      if (closed) return;
      if ((portrait || mascot) && !(["sub", "g1"].includes(design.tier) && design.variant === 0)) {
        draw = window.prepareAlertPortrait(portrait, mascot);
      }
      for (const { el, l, piece, batch } of layers) if (!batch && l.type === "text") {
        if (piece) pieces.text(l);
        else textLayer(el, l, values);
      }
      for (const layer of layers) {
        const { l, el } = layer;
        if (layer.batch) {
          layer.prepare?.();
          if (layer.emitters) emitters.push(...layer.emitters);
          continue;
        }
        if (l.effect === "particles") emitters.push(l);
        if (!layer.piece && l.warp) layer.warp = window.AlertDynamics.attach(el, l);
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
      if (!mount) {
        window.alertPortrait = portrait;
        window.alertCard = {};
        window.alertCardStyle = design.card;
        window.alertCaption = D.expand(design.caption, values) || eventCopy?.sub1 || "";
      }
      world.prepend(canvas);
      Object.assign(canvas.style, { position: "absolute", left: 0, top: 0, width: (ink?.direct ? 1920 : design.base.w) + "px", height: (ink?.direct ? 1080 : design.base.h) + "px", objectFit: "fill" });
    }
    function update(next) {
      if (closed) return;
      project(next);
      values.generation++;
      if (!mount) window.alertCaption = D.expand(design.caption, values) || eventCopy?.sub1 || "";
      if (design.cues.length) cues.splice(0, cues.length, ...D.resolveCues(design, values));
      for (const scope of new Set(comp.scopes.values())) {
        if (scope.comp.cues?.length) scope.cues.splice(0, scope.cues.length, ...D.resolveCues(scope.comp, values));
      }
      for (const job of [drawing?.update(values), textCode?.update(values)]) job?.catch(fail);
    }
    function syncVideo(layer, pos, t, original) {
      const { video, l } = layer;
      if (!pos) {
        layer.started = false;
        if (!video.paused) video.pause();
        return;
      }
      const duration = video.duration;
      if (!(duration > 0 && Number.isFinite(duration))) return;
      const speed = (pos.style || l).speed, seconds = Math.max(0, pos.elapsed * speed);
      const target = l.loop ? seconds % duration : Math.min(seconds, Math.max(0, duration - 1e-3));
      const start = !layer.started || layer.restartAt !== pos.restartAt;
      const step2 = t - layer.videoAt, delta = seconds - layer.videoSeconds;
      const moving = !still && (l.loop || seconds < duration) && (start || step2 < 0 || delta > 0);
      layer.started = true;
      layer.restartAt = pos.restartAt;
      layer.videoAt = t;
      layer.videoSeconds = seconds;
      if (!moving && !video.paused) video.pause();
      const jump = step2 < 0 || Math.abs(delta - step2 * video.playbackRate) > 0.04;
      const tolerance = still || start || !delta || jump ? 1e-3 : moving ? 0.12 : 1 / 30;
      if (Math.abs(video.currentTime - target) > tolerance && (still || start || !video.seeking)) {
        video.currentTime = target;
        if (still && layer.piece) video.onseeked = () => {
          video.onseeked = null;
          if (!closed && layer.videoAt === t) frame(t, original);
        };
      }
      if (!moving) return;
      const rate = !start && step2 > 0 ? delta / step2 : speed;
      const usable = rate >= 0.0625 && rate <= 16 ? rate : speed;
      if (Math.abs(video.playbackRate - usable) > 1e-3) video.playbackRate = usable;
      if (video.paused && !layer.blocked) video.play().catch((e) => {
        if (!closed && e.name !== "AbortError") {
          layer.blocked = true;
          fail(e);
        }
      });
    }
    function frame(t, original) {
      if (closed) return;
      const begin = still ? 0 : performance.now();
      nativeDuration = original;
      if (cues.context) cues.context.original = original;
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
      for (const animation of animations) animation.tick(t);
      const baseStart = probe && performance.now();
      if (pose(canvas, b, t, duration, cues)) {
        if ((design.tier === "sub" || design.tier === "g1") && design.variant === 0) {
          for (const key of ["faceBox", "titleBox", "lineBox"]) {
            const l = design[key], pos = positionAt(l, t, duration, cues);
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
        if (probe?.capture) probe.capture(b, canvas.getContext("2d"), () => pieces.render(draw, t, phase, original, message.inspectParts));
        else pieces.render(draw, t, phase, original, message.inspectParts);
        probe?.cost(b, performance.now() - baseStart);
      }
      for (const layer of layers) {
        const start = probe && performance.now();
        if (layer.ink) {
          if (layer.parents.every((p) => comp.sample(p, t))) layer.ink(t);
          else layer.el.style.visibility = "hidden";
          if (layer.stack) {
            const pos = comp.sample(layer.l, t);
            layer.stack.update(pos, pos?.sampleTime ?? comp.time(layer.l, t), layer.sample);
          }
          continue;
        }
        if (layer.batch) {
          layer.batch(t, resolution, step, overdraw);
          if (!flat.has(layer.l)) probe?.cost(layer.l, performance.now() - start, "batch");
          continue;
        }
        const { el, l, video } = layer;
        const active = layer.parents.every((p) => comp.sample(p, t));
        const visible = active && (layer.piece ? positionAt(l, t, duration, cues) : pose(el, l, t, duration, cues, comp.sample(l, t)));
        if (layer.light) {
          layer.light.style.opacity = (visible?.flash || 0) / 100;
          if (visible?.flash) layer.light.style.backgroundColor = visible.flashColor;
        }
        if (!active) el.style.visibility = "hidden";
        if (layer.plate) plate(layer, visible);
        if (layer.sheet) paint(layer, visible);
        layer.warp?.draw(visible || null, resolution);
        if (layer.stack) layer.stack.update(visible || null, visible?.sampleTime ?? comp.time(l, t), layer.sample);
        if (visible && l.mask) window.AlertMask.apply(el, l.mask, visible.sampleTime ?? comp.time(l, t));
        if (video) syncVideo(layer, visible, t, original);
        if (visible) probe?.cost(l, performance.now() - start);
      }
      world.style.visibility = "visible";
      soundtrack(t, original);
      if (!still) {
        const now = performance.now();
        if (last) {
          if (begin - last > 45) stalls++;
          ticks++;
          workMs += now - begin;
        } else meterStart = begin;
        last = begin;
        const span = begin - meterStart;
        if (span >= 450 && ticks >= 3) {
          const fps = Math.round(ticks * 1e3 / span);
          const slow = fps < 22 || fps < 30 && (stalls >= 2 || workMs / ticks > 22);
          const cost = workMs / ticks;
          let count = 0;
          if (emitters.length > 6) {
            for (const l of emitters) {
              const p = comp.sample(l, t);
              if (p?.alpha > 0) count += (p.style || l).count;
            }
          }
          if (count < 1500) step = 1;
          if (slow) {
            fast = 0;
            if (count >= 1500 && fps < 16) overdraw = true;
            if (!design.fullParticles && count >= 1500 && (cost > 12 || overdraw) && step < 8) {
              step = Math.min(8, step * (cost > 34 || fps < 16 ? 4 : 2));
            } else resolution = Math.max(initial * 0.4, resolution * (fps < 16 ? 0.55 : 0.8));
          } else if (fps >= 48 && !stalls) {
            if (++fast >= 4) {
              if (step > 1 && cost < 8) step /= 2;
              else resolution = Math.min(initial, resolution * 1.1);
              fast = 0;
            }
          } else fast = 0;
          if (message.meter) window.parent.postMessage({
            source: "alert-show-stage",
            type: "design-meter",
            id: message.id,
            fps,
            quality: Math.round(resolution * 100),
            density: Math.round(100 / step)
          }, location.origin);
          meterStart = begin;
          ticks = 0;
          workMs = 0;
          stalls = 0;
        }
      }
      return drawing?.frame(t);
    }
    function repositionMany(items, t) {
      if (closed || !still || !nativeDuration || !Number.isFinite(t) || items.length > D.maxLayers) return;
      for (const item of items) if (Number.isInteger(item?.key) || typeof item?.key === "string") reposition(item.key, item.box, t, item.ref, true);
      frame(t, nativeDuration);
    }
    function reposition(key, box, t, ref, batch = false) {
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
      for (const k of ["angle", "anchorX", "anchorY", "groupScale"]) if (Number.isFinite(box[k])) item[k] = box[k];
      if (frameKey && Number.isFinite(box.frame.turn)) frameKey.turn = box.frame.turn;
      if (resized && item.effect !== "paint") {
        const el = key === "base" ? canvas : layers.find((layer) => !layer.batch && layer.l === item)?.el;
        if (el) {
          Object.assign(el.style, { width: item.w + "px", height: item.h + "px" });
          if (item.type === "text") {
            if (item.ref || key === "titleBox" || key === "lineBox") pieces.text(item);
            else textLayer(el, item, values);
          }
        }
      }
      if (!batch) frame(t, nativeDuration);
    }
    function stop() {
      if (closed) return;
      closed = true;
      window.removeEventListener("resize", resize);
      cleanup.forEach((fn) => fn());
      if (!mount && world.contains(canvas)) {
        document.body.prepend(canvas);
        canvas.removeAttribute("style");
      }
      world.remove();
      if (!mount) window.alertPortrait = window.alertCard = window.alertCaption = window.alertCardStyle = null;
    }
    function info() {
      const extents = {};
      for (const [l, size] of flatExtents) extents[design.layers.indexOf(l)] = size;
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
    return {
      prepare,
      frame,
      update,
      reposition,
      repositionMany,
      stop,
      info,
      values,
      eventCopy,
      get quantity() {
        return metric && design.visualEvent ? D.quantity(values[metric]) : null;
      },
      duration: design.duration,
      playback: design.livePlayback,
      get title() {
        return D.expand(design.title, values);
      }
    };
  }
  window.AlertDesignPlayer = { create };
})();

;
// alert-show/design-live.js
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

;
// alert-show/stage.js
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
