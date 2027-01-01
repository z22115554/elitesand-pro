(function(factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./alert-design"));
  else window.AlertRules = factory(window.AlertDesign);
})(function(D) {
  "use strict";
  const MAX_RULES = 24;
  const metrics = { ...D.Events.metrics, donation: "amountTwd", superchat: "amountTwd" };
  const decimal = (event) => ["donation", "superchat", "goal", "milestone", "twitchGoal"].includes(event);
  const check = (ok) => {
    if (!ok) throw Error("INVALID_RULE");
  };
  const identity = (value) => String(value || "").trim().normalize("NFKC").replace(/^@/, "").toLowerCase();
  function day(date) {
    const pad = (n) => String(n).padStart(2, "0");
    return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate());
  }
  function calendar(s) {
    if (s == null || s === "") return "";
    check(typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && s.slice(0, 4) >= "0001");
    const d = /* @__PURE__ */ new Date(s + "T00:00:00Z");
    check(Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === s);
    return s;
  }
  function number(v, max, integer = true) {
    if (v == null || v === "") return null;
    check(Number.isFinite(v) && v >= 0 && v <= max && (!integer || Number.isInteger(v)));
    return v;
  }
  function normalize(input, items) {
    check(Array.isArray(input) && input.length <= MAX_RULES * D.events.length);
    const ids = new Map(items.map((i) => [i.id, i.design.event]));
    const seen = /* @__PURE__ */ new Set(), counts = /* @__PURE__ */ new Map();
    return input.map((r) => {
      check(r && typeof r === "object" && D.events.includes(r.event));
      const { event, id } = r;
      check(typeof id === "string" && /^[a-z0-9_-]{1,64}$/i.test(id) && !seen.has(id));
      seen.add(id);
      counts.set(event, (counts.get(event) || 0) + 1);
      check(counts.get(event) <= MAX_RULES);
      check(Array.isArray(r.targets) && r.targets.length > 0 && r.targets.length <= 64 && new Set(r.targets).size === r.targets.length && r.targets.every((t) => ids.get(t) === event));
      for (const field of ["enabled", "yearly", "anniversary"]) {
        check(r[field] === void 0 || typeof r[field] === "boolean");
      }
      const viewer = r.viewer ?? "";
      check(typeof viewer === "string" && viewer.length <= 60 && !/[\u0000-\u001f\u007f-\u009f]/.test(viewer));
      check(!viewer.trim() || identity(viewer));
      const start = calendar(r.start), end = calendar(r.end);
      check(r.yearly || !start || !end || start <= end);
      check(!r.anniversary || event === "resub");
      const maxValue = decimal(event) ? 1e12 : event === "resub" ? 1200 : 9999999;
      const min = number(r.min, maxValue, !decimal(event));
      const max = number(r.max, maxValue, !decimal(event));
      check(min == null && max == null || metrics[event]);
      check(min == null || max == null || min <= max);
      return {
        id,
        event,
        enabled: r.enabled !== false,
        targets: r.targets.slice(),
        min,
        max,
        viewer: viewer.trim(),
        start,
        end,
        yearly: !!r.yearly,
        anniversary: !!r.anniversary,
        cooldownSec: number(r.cooldownSec, 86400) || 0,
        mergeSec: number(r.mergeSec, 60) || 0
      };
    });
  }
  function replace(current, event, rules, items) {
    check(D.events.includes(event) && Array.isArray(rules) && rules.length <= MAX_RULES && rules.every((r) => r?.event === event));
    const others = current.filter((r) => r.event !== event);
    const next = normalize([...others, ...rules], items);
    return [...others, ...next.slice(others.length)];
  }
  function prune(rules, items) {
    const ids = new Map(items.map((i) => [i.id, i.design.event]));
    return rules.flatMap((r) => {
      const targets = r.targets.filter((id) => ids.get(id) === r.event);
      return targets.length === r.targets.length ? [r] : targets.length ? [{ ...r, targets }] : [];
    });
  }
  function matches(r, sample, date = day(/* @__PURE__ */ new Date())) {
    if (!r.enabled || r.event !== sample.event) return false;
    if (r.viewer && (sample.anonymous || identity(sample.name) !== identity(r.viewer))) return false;
    const n = sample[metrics[r.event]];
    if ((r.min != null || r.max != null) && !Number.isFinite(n)) return false;
    if (r.min != null && n < r.min || r.max != null && n > r.max) return false;
    if (r.anniversary && !(sample.months > 0 && sample.months % 12 === 0)) return false;
    const key = (d) => r.yearly ? d.slice(5) : d;
    const a = key(r.start), b = key(r.end), t = key(date);
    return a && b && a > b ? t >= a || t <= b : (!a || t >= a) && (!b || t <= b);
  }
  function choose(rule, previous, random = Math.random) {
    const ids = rule.targets.length === 1 ? rule.targets : rule.targets.filter((id) => id !== previous);
    return ids[Math.min(ids.length - 1, Math.floor(random() * ids.length))];
  }
  function select(list, sample, { at, date = day(new Date(at)), previous, pending, random }) {
    for (const rule of list) {
      if (!matches(rule, sample, date)) continue;
      const open2 = rule.mergeSec && pending(rule);
      if (open2) return { rule, open: open2 };
      const last = previous(rule);
      if (last && at - last.at < rule.cooldownSec * 1e3) continue;
      return { rule, id: choose(rule, last?.id, random) };
    }
    return null;
  }
  function open({ dialog, data, design, request, work, status, update }) {
    const t = (key) => I18n.t(key.includes(".") ? key : "alertDesign.rules." + key);
    const event = design.event, metric = metrics[event];
    const labels = D.Events.labels;
    const metricKey = metric === "amountTwd" ? event === "superchat" ? "paymentTwd" : metric : metric && D.Events.variableKey(metric, event);
    const label = metricKey ? t(metricKey) : "";
    const templates = data.items.filter((item) => item.design.event === event);
    const rows = (data.rules || []).filter((r) => r.event === event).map((r) => ({ ...r, targets: r.targets.slice() }));
    const name = (id) => templates.find((item) => item.id === id)?.name || "";
    const test = { name: "Mika", date: day(/* @__PURE__ */ new Date()), value: event === "resub" ? 12 : 1 };
    const history = /* @__PURE__ */ new Map();
    let selected = 0, saving = false;
    function node(parent, tag, cls, text) {
      const el = document.createElement(tag);
      if (cls) el.className = cls;
      if (text != null) el.textContent = text;
      parent.appendChild(el);
      return el;
    }
    function button(parent, key, action, primary) {
      const b = node(parent, "button", "btn btn-sm " + (primary ? "btn-primary" : "btn-ghost"), t(key));
      b.type = "button";
      b.dataset.ruleAction = key;
      b.onclick = action;
      return b;
    }
    const modal = node(dialog, "dialog", "ad-confirm ad-rule-modal");
    const header = node(modal, "div", "adr-head");
    const title = node(header, "h3", "", t("title") + " · " + t(labels[event]));
    title.id = "ad-rules-title";
    modal.setAttribute("aria-labelledby", title.id);
    const add = button(header, "add", () => {
      const id = Array.from(crypto.getRandomValues(new Uint32Array(3)), (n) => n.toString(36)).join("-");
      const target = data.active[event] || templates[0].id;
      clearTest();
      rows.push({ id, event, targets: [target], enabled: true, cooldownSec: 0, mergeSec: 0 });
      selected = rows.length - 1;
      render();
    });
    const layout = node(modal, "div", "adr-layout");
    const side = node(layout, "div", "adr-side");
    node(side, "small", "", t("priority"));
    const list = node(side, "div", "adr-list");
    const body = node(layout, "div", "adr-fields");
    const trial = node(modal, "div", "adr-try");
    const footer = node(modal, "div", "adr-head");
    const result = node(footer, "output");
    result.setAttribute("aria-live", "polite");
    button(footer, "common.cancel", () => modal.close());
    const save = button(footer, "alertDesign.save", () => {
      const clean = validate();
      if (!clean) return;
      work(async () => {
        modal.inert = saving = true;
        try {
          const next = await request("/rules", "POST", { event, rules: clean });
          update(next);
          status(t("saved"));
          modal.close();
        } catch (e) {
          notify(t(e.message === "INVALID_RULE" ? "invalid" : "alertDesign.error"), true);
          status(result.textContent, true);
        } finally {
          modal.inert = saving = false;
        }
      });
    }, true);
    function notify(text, error = false) {
      result.textContent = text;
      result.classList.toggle("ad-error", error);
    }
    function clearTest() {
      history.clear();
      reset.hidden = true;
      notify("");
    }
    function field(parent, obj, key, label2, type, opts = {}) {
      const wrap = node(parent, "label", type === "checkbox" ? "adr-check" : "adr-field");
      if (type !== "checkbox") node(wrap, "span", "", label2);
      const input = node(wrap, "input", type === "checkbox" ? "" : "input");
      input.type = type;
      input.dataset.ruleField = key;
      if (type === "checkbox") {
        input.checked = !!obj[key];
        node(wrap, "span", "", label2);
      } else {
        input.value = obj[key] ?? "";
        input.placeholder = t("any");
        if (type === "number") {
          input.min = "0";
          input.step = opts.step || "1";
        }
        if (type === "text") input.maxLength = 60;
      }
      Object.assign(input, opts);
      input.oninput = () => {
        obj[key] = type === "checkbox" ? input.checked : type === "number" ? input.value === "" ? null : input.valueAsNumber : input.value;
        if (obj !== test) {
          clearTest();
          renderList(false);
        } else if (key === "date") clearTest();
        else notify("");
      };
      return input;
    }
    function validate() {
      const missing = rows.findIndex((r) => !r.targets.length);
      if (missing !== -1) {
        selected = missing;
        render();
        notify(t("choose"), true);
        return null;
      }
      if (![...body.querySelectorAll("input")].every((input) => input.reportValidity())) return null;
      try {
        return normalize(rows, templates);
      } catch (_) {
        selected = Math.max(0, rows.findIndex((r) => {
          try {
            normalize([r], templates);
            return false;
          } catch (_2) {
            return true;
          }
        }));
        render();
        notify(t("invalid"), true);
        return null;
      }
    }
    function renderList(scroll = true) {
      list.replaceChildren();
      rows.forEach((r, i) => {
        const text = [r.enabled ? "" : t("off"), r.targets.map(name).join(" / ") || t("choose")].filter(Boolean).join(" · ");
        const b = node(list, "button", "adr-rule", i + 1 + ". " + text);
        const conditions = [
          r.viewer,
          r.min != null || r.max != null ? [r.min ?? "0", r.max ?? "∞"].join(" – ") : "",
          r.anniversary ? t("anniversary") : "",
          [r.start, r.end].filter(Boolean).join(" – ")
        ].filter(Boolean).join(" · ");
        if (conditions) node(b, "small", "", conditions);
        b.type = "button";
        b.title = [text, conditions].filter(Boolean).join("\n");
        b.setAttribute("aria-pressed", String(selected === i));
        b.onclick = () => {
          selected = i;
          render();
        };
      });
      if (scroll) list.children[selected]?.scrollIntoView({ block: "nearest" });
    }
    function move(delta) {
      clearTest();
      const next = selected + delta;
      [rows[selected], rows[next]] = [rows[next], rows[selected]];
      selected = next;
      render();
    }
    function render() {
      notify("");
      renderList();
      body.replaceChildren();
      add.disabled = !templates.length || rows.length >= MAX_RULES;
      save.disabled = !templates.length;
      const row = rows[selected];
      if (!row) {
        node(body, "p", "adr-empty", t(templates.length ? "empty" : "needTemplate"));
        return;
      }
      const tools = node(body, "div", "adr-head");
      field(tools, row, "enabled", t("enabled"), "checkbox");
      button(tools, "up", () => move(-1)).disabled = selected === 0;
      button(tools, "down", () => move(1)).disabled = selected === rows.length - 1;
      button(tools, "common.delete", () => {
        clearTest();
        rows.splice(selected, 1);
        selected = Math.max(0, selected - 1);
        render();
      });
      node(body, "strong", "", t("target"));
      const pool = node(body, "div", "adr-targets");
      for (const item of templates) {
        const label2 = node(pool, "label", "adr-check");
        const toggle = node(label2, "input");
        toggle.type = "checkbox";
        toggle.checked = row.targets.includes(item.id);
        toggle.onchange = () => {
          row.targets = toggle.checked ? [...row.targets, item.id] : row.targets.filter((id) => id !== item.id);
          renderList(false);
          clearTest();
        };
        node(label2, "span", "", item.name);
      }
      if (templates.length > 1) node(body, "small", "", t("pool"));
      if (metric) {
        const range = node(body, "div", "adr-grid");
        const opts = decimal(event) ? { step: "any" } : {};
        field(range, row, "min", label + " · " + t("min"), "number", opts);
        field(range, row, "max", label + " · " + t("max"), "number", opts);
      }
      const viewer = node(body, "div", "adr-grid");
      field(viewer, row, "viewer", t("viewer"), "text");
      if (event === "resub") field(viewer, row, "anniversary", t("anniversary"), "checkbox");
      const dates = node(body, "div", "adr-dates");
      field(dates, row, "start", t("from"), "date");
      field(dates, row, "end", t("until"), "date");
      field(dates, row, "yearly", t("annual"), "checkbox");
      const timing = node(body, "div", "adr-grid");
      field(timing, row, "cooldownSec", t("cooldown"), "number", { max: 86400 });
      field(timing, row, "mergeSec", t("merge"), "number", { max: 60 });
      node(body, "small", "", t("hint"));
    }
    field(trial, test, "name", t("alertDesign.name"), "text");
    if (metric) field(trial, test, "value", label, "number", { step: decimal(event) ? "any" : "1", required: true });
    field(trial, test, "date", t("date"), "date", { required: true });
    const reset = button(trial, "reset", clearTest);
    reset.hidden = true;
    button(trial, "trial", () => {
      if (![...trial.querySelectorAll("input")].every((input) => input.reportValidity())) return;
      const clean = validate();
      if (!clean) return;
      const at = Date.now(), viewer = identity(test.name);
      const previous = (r) => history.get(r.id);
      const match = select(clean, { event, name: test.name, [metric]: test.value }, {
        previous,
        at,
        date: test.date,
        pending: (r) => {
          const item = previous(r);
          return item && item.viewer === viewer && at - item.at < r.mergeSec * 1e3 && item;
        }
      });
      if (!match) notify([t("miss"), name(data.active[event])].filter(Boolean).join(" · "));
      else {
        const { rule, id, open: open2 } = match;
        if (!open2) history.set(rule.id, { id, at, viewer });
        reset.hidden = false;
        selected = clean.indexOf(rule);
        render();
        notify(selected + 1 + ". " + name(open2 ? open2.id : id) + (open2 ? " · " + t("merged") : ""));
      }
    }).title = t("trialHint");
    modal.oncancel = (e) => {
      e.stopPropagation();
      if (saving) e.preventDefault();
    };
    modal.onclose = () => modal.remove();
    render();
    modal.showModal();
  }
  return { normalize, replace, prune, matches, choose, select, day, open };
});
