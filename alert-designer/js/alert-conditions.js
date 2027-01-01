(function() {
  "use strict";
  const E = window.AlertEvents;
  const label = (id) => "alertDesign.gate." + id;
  function select(api, host, key, list, value, change, translate = (k) => api.t(label(k))) {
    const field = api.text(host, "select", "", "input");
    field.setAttribute("aria-label", api.t(label(key)));
    api.options(field, list.map((id) => [id, translate(id)]), value);
    field.onchange = () => change(field.value);
    return field;
  }
  function controls(api) {
    const { pane, design, l, t, text, input, button, changed, scrub } = api;
    const panel = text(pane, "details", "", "ad-depth-panel ad-conditions");
    text(panel, "summary", t(label("title")));
    const body = text(panel, "div");
    const main = ["name", ...E.fields[design.event], ...Object.keys(design.eventMap || {}), "event", "source"];
    const fields = [.../* @__PURE__ */ new Set([...main, ...E.gateFields])];
    const initial = (field) => E.numeric.includes(field) ? { field, op: "gte", value: 1 } : { field, op: "filled", value: "" };
    function render() {
      body.replaceChildren();
      const { gate } = l;
      const commit = () => {
        changed();
        render();
      };
      if (gate) {
        if (gate.rules.length > 1) select(api, body, "mode", ["all", "any"], gate.mode, (next) => {
          gate.mode = next;
          changed();
        });
        gate.rules.forEach((rule, index) => {
          const pair = text(body, "div", "", "ad-condition");
          select(api, pair, "field", fields, rule.field, (field) => {
            gate.rules[index] = initial(field);
            commit();
          }, (id) => t(E.variableKey(id, design)));
          select(api, pair, "operator", E.operators(rule.field), rule.op, (op) => {
            rule.op = op;
            if (op === "range") rule.max = rule.max ?? 100;
            commit();
          });
          const del = button(pair, label("remove"), () => {
            gate.rules.splice(index, 1);
            if (!gate.rules.length) delete l.gate;
            commit();
          });
          del.title = t(label("remove"));
          if (["empty", "filled"].includes(rule.op)) return;
          const values = text(body, "div", "", "ad-condition-values");
          for (const key of rule.op === "range" ? ["value", "max"] : ["value"]) {
            const number = E.numeric.includes(rule.field);
            const edit = (next) => {
              rule[key] = next;
              changed();
            };
            if (rule.field === "phase") {
              const phases = ["begin", "progress", "level", "ending", "complete", "lock", "end", "milestone", "credits"];
              select(api, values, "value", ["", ...phases], rule.value, edit, (id) => id ? t("alertDesign.phase." + id) : "—");
            } else if (rule.field === "event") {
              select(api, values, "value", ["", ...E.events], rule.value, edit, (id) => id ? t(E.labels[id]) : "—");
            } else {
              const box = input(values, number ? "number" : "text", rule[key], t(label(key)));
              if (number) {
                box.step = "0.01";
                box.min = -1e12;
                box.max = 1e12;
                scrub(box);
              } else box.maxLength = 120;
              box.oninput = () => {
                if (!number || Number.isFinite(box.valueAsNumber)) edit(number ? box.valueAsNumber : box.value);
              };
            }
          }
        });
      }
      if ((gate?.rules.length || 0) < 12) button(body, label("add"), () => {
        l.gate ||= { mode: "all", rules: [] };
        l.gate.rules.push(initial(E.metrics[design.event] || "name"));
        commit();
      });
    }
    panel.open = !!l.gate;
    render();
  }
  function test(api, sample, redrawSample) {
    const { pane, t, design, text, button, changed, input, scrub } = api;
    const type = design.event;
    if (E.activities.includes(type) || type === "goal" || type === "milestone" || type === "credits") {
      const events = E.activities.includes(type);
      const strip = text(pane, "div", "", "ad-actions ad-live-phases");
      const phases = events ? window.AlertRouting.phases : type === "goal" ? ["progress", "complete"] : [type];
      for (const phase of phases) {
        const event = events && window.AlertActivities.sample(type, phase);
        if (events && !event) continue;
        button(strip, "alertDesign.phase." + phase, () => {
          if (event) {
            const row = window.AlertActivities.create({ now: () => event.at }).ingest(event).row;
            if (row) Object.assign(sample, E.live(row), { phase });
          } else {
            const current = phase === "milestone" ? sample.milestone : Math.round(sample.target * (phase === "complete" ? 1 : 0.65));
            Object.assign(sample, { current, progress: Math.round(current / Math.max(1, sample.target) * 100), phase });
          }
          api.redraw();
          redrawSample();
        });
      }
    }
    if (api.editing) return;
    const panel = text(pane, "details", "", "ad-depth-panel ad-live-loop");
    text(panel, "summary", t(label("live")));
    const body = text(panel, "div");
    function render() {
      body.replaceChildren();
      const config = design.livePlayback;
      const picker = select(api, body, "live", ["default", "loop", "pingpong", "hold"], config?.mode || "default", (mode) => {
        if (mode === "default") delete design.livePlayback;
        else design.livePlayback = { from: config?.from || 0, to: config?.to || design.duration, mode };
        changed();
        render();
      });
      picker.id = "ad-live-mode";
      if (!config) return;
      const range = text(body, "div", "", "ad-condition-values");
      for (const key of config.mode === "hold" ? ["to"] : ["from", "to"]) {
        const host = text(range, "label", t(label(key)));
        const box = input(host, "number", config[key], t(label(key)));
        box.id = "ad-live-" + key;
        box.min = key === "from" ? 0 : 0.01;
        box.max = design.duration;
        box.step = 0.01;
        box.oninput = () => {
          if (!Number.isFinite(box.valueAsNumber)) return;
          config[key] = Math.min(
            key === "from" ? config.to - 0.01 : design.duration,
            Math.max(key === "to" ? config.from + 0.01 : 0, box.valueAsNumber)
          );
          changed();
        };
        box.onchange = () => {
          box.value = config[key];
        };
        scrub(box);
      }
    }
    panel.open = !!design.livePlayback;
    render();
  }
  window.AlertConditions = { controls, test };
})();
