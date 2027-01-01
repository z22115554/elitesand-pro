(function() {
  "use strict";
  const key = (name) => "alertDesign.draw." + name;
  const badge = `var x = width / 2, y = height / 2;
var speed = typeof params.speed === "number" ? params.speed : 60;
var tint = params.tint || "#ffba41";
var pulse = Math.exp(-5 * t) * Math.sin(15 * t);
save();
translate(x, y);
scale(1 + 0.18 * pulse);
radial("halo", 0, 0, 120, 0, 0, 415);
stop("halo", 0, "#562f8a");
stop("halo", 1, "#22113a00");
fill("halo");
circle(0, 0, 415);
save();
rotate(t * speed);
for (var i = 0; i < 32; i++) {
  rotate(360 / 32);
  fill(i % 2 ? "#fff5bb" : tint);
  circle(305, 0, 5 + rand(i) * 9);
}
restore();
image(params.icon || "ship", 0, -84, 170, 183, 6 * Math.sin(t * 4));
linear("stripe", -230, 0, 230, 0);
stop("stripe", 0, "#522e87");
stop("stripe", 1, "#251641");
beginPath();
roundRect(-235, 28, 470, 120, 36);
fill("stripe");
paint();
stroke(tint, 6);
outline();
fill("#ffffff");
text(event.name, 0, 86, 60, 410);
if (event.viewers > 0) {
  var line = Math.round(event.viewers * Math.min(1, t)) + " " + (params.unit || "");
  stroke("#22113a", 8);
  strokeText(line, 0, 195, 48, 300);
  fill(tint);
  text(line, 0, 195, 48, 300);
}
restore();`;
  const comet = `var cx = width / 2, cy = height / 2;
var a = t * (typeof params.speed === "number" ? params.speed : 2.5);
var radius = typeof params.radius === "number" ? params.radius : 460;
var tint = params.tint || "#5bd9ff";
if (params.shake) {
  camera(5 * Math.sin(t * 18), 3 * Math.cos(t * 23), 1.02);
}
layer(1, 0, 18 * Math.sin(a), 1, 3 * Math.cos(a));
save();
translate(cx, cy);
beginPath();
for (var j = 0; j <= 96; j++) {
  var angle = j / 48 * Math.PI;
  lineTo(radius * Math.cos(angle), radius * Math.sin(angle * 2) * 0.46);
}
closePath();
stroke("#19203b99", 8);
outline();
stroke(tint, 3);
outline();
for (var i = 36; i >= 0; i--) {
  var u = a - i * 0.055;
  var p = 1 - i / 37;
  alpha(p * p);
  fill(tint);
  var x = radius * Math.cos(u);
  var y = radius * Math.sin(u * 2) * 0.46;
  circle(x, y, 6 + p * 28);
  fill("#ffffff");
  circle(x, y + (rand(i) - 0.5) * 140, 2 + p * 4);
}
radial("head", x, y, 14, x, y, 96);
stop("head", 0, "#ffffff");
stop("head", 1, "#ffffff00");
fill("head");
circle(x, y, 96);
restore();
stroke("#172341", 14);
strokeText(event.name, cx, cy + radius * 0.68, 68, 840);
fill("#ffffff");
text(event.name, cx, cy + radius * 0.68, 68, 840);`;
  let example = "badge";
  const live = `var rows = event.choices.slice(0, 5);
var total = 0;
for (var i = 0; i < event.choices.length; i++) {
  total += event.choices[i].value;
}
if (!rows.length) {
  rows = [{title: event.unit || event.name, value: event.current}];
  total = event.target;
}
var tint = params.tint || "#ffba41";
var x = 448, y = 528 - 45 * rows.length;
beginPath();
roundRect(x - 48, y - 106, 1120, 154 + 90 * rows.length, 36);
fill("#17171de8");
paint();
fill("#ffffff");
text(event.title || event.type, x, y - 48, 48, 828, "left");
fill(tint);
text(event.remaining ? event.remaining + " s" : event.winner, x + 1024, y - 48, 36, 180, "right");
for (var j = 0; j < rows.length; j++) {
  var row = rows[j], bar = total > 0 ? Math.min(1, row.value / total) : 0;
  fill(row.won ? tint : "#ffffff");
  text(row.title, x, y + 36, 34, 262, "left");
  text(row.value, x + 1024, y + 36, 34, 146, "right");
  fill("#393944");
  fillRect(x + 285, y + 22, 570, 28);
  fill(tint);
  fillRect(x + 285, y + 22, 570 * bar, 28);
  if (bar > 0) {
    fill("#ffffff");
    circle(x + 285 + 570 * bar, y + 36, 6 + 2 * Math.sin(t * 4));
  }
  y += 90;
}`;
  function inspector(api) {
    const { pane, design, text, t, heading, input, options, button, stringField, changed, status, ask, layerName } = api;
    const tr = (name2) => t(key(name2));
    const code = design.code;
    heading(key("title"));
    const bar = text(pane, "div", "", "ad-row");
    const samples = text(bar, "select", "", "input");
    samples.id = "ad-draw-example";
    samples.setAttribute("aria-label", tr("sample"));
    options(samples, [["badge", tr("badge")], ["comet", tr("comet")], ["live", tr("liveSample")]], example);
    samples.onchange = () => {
      example = samples.value;
    };
    button(bar, key("apply"), async () => {
      const values = example === "badge" ? { speed: 60, tint: "#ffba41", icon: "ship", unit: tr("unit") } : example === "live" ? { tint: "#ffba41" } : { speed: 2.5, tint: "#5bd9ff", radius: 460, shake: false };
      const params = { ...code.params, ...values };
      if (Object.keys(params).length > 64) return status(tr("full"), true);
      if ((code.draw?.trim() || Object.keys(values).some((k) => Object.hasOwn(code.params || {}, k))) && !await ask(key("replace"))) return;
      Object.assign(code, { enabled: true, draw: { badge, comet, live }[example], params });
      changed(true);
      status(tr("applied"));
    });
    const source = stringField(code, "draw", 64e3, key("source"), true);
    source.value = code.draw || "";
    source.placeholder = tr("placeholder");
    source.classList.add("ad-source");
    source.style.height = "clamp(150px, 22vh, 260px)";
    source.spellcheck = false;
    source.wrap = "off";
    source.setAttribute("autocapitalize", "off");
    source.setAttribute("autocorrect", "off");
    function section(name2, open = false) {
      const details = text(pane, "details", "", "ad-members");
      details.open = open;
      text(details, "summary", tr(name2));
      return details;
    }
    const names = Object.keys(code.params || {});
    const editor = section("params", names.length > 0);
    const create = text(editor, "div", "", "ad-row");
    const name = input(create, "text", "", tr("name"));
    name.id = "ad-draw-param-name";
    name.style.flex = "1 1 0";
    name.maxLength = 40;
    name.placeholder = tr("name");
    name.spellcheck = false;
    const type = text(create, "select", "", "input");
    type.id = "ad-draw-param-type";
    type.setAttribute("aria-label", tr("kind"));
    type.style.width = "34%";
    const initial = { number: 1, string: "", boolean: true, color: "#ffba41" };
    options(type, Object.keys(initial).map((id) => [id, tr(id)]), "number");
    function add() {
      const id = name.value.trim();
      if (names.length >= 64) return status(tr("full"), true);
      if (Object.hasOwn(code.params || {}, id)) return status(tr("taken"), true);
      try {
        code.params = window.AlertMotion.params({ ...code.params, [id]: initial[type.value] });
      } catch (_) {
        name.focus();
        return status(tr("invalid"), true);
      }
      changed(true);
      pane.querySelector("#ad-draw-param-value-" + id)?.focus();
    }
    button(create, key("add"), add);
    name.onkeydown = (e) => {
      if (e.key === "Enter" && !e.isComposing) {
        e.preventDefault();
        add();
      }
    };
    text(editor, "p", tr("readParam"), "ad-note");
    for (const id of names) {
      const value = code.params[id];
      const r = text(editor, "div", "", "ad-row");
      const label = text(r, "label", id);
      label.style.maxWidth = "38%";
      label.style.overflowWrap = "anywhere";
      const set = (v) => {
        code.params = { ...code.params, [id]: v };
        changed();
      };
      let field;
      if (id === "icon" && window.AlertDesign.icons.includes(value)) {
        field = text(r, "select", "", "input");
        options(field, window.AlertDesign.icons.map((icon) => [icon, icon]), value);
        field.onchange = () => set(field.value);
      } else if (typeof value === "boolean") {
        field = input(r, "checkbox", "", id);
        field.checked = value;
        field.onchange = () => set(field.checked);
      } else if (typeof value === "number") {
        field = input(r, "number", value, id);
        field.step = "any";
        field.oninput = () => {
          if (Number.isFinite(field.valueAsNumber)) set(field.valueAsNumber);
        };
        field.onchange = () => {
          field.value = code.params[id];
        };
      } else {
        const color = /^#[0-9a-f]{6}$/i.test(value);
        field = input(r, color ? "color" : "text", value, id);
        if (!color) field.maxLength = 500;
        field.oninput = () => set(field.value);
      }
      field.id = "ad-draw-param-value-" + id;
      label.htmlFor = field.id;
      const remove = button(r, "common.delete", () => {
        const next = { ...code.params };
        delete next[id];
        code.params = next;
        changed(true);
      });
      remove.setAttribute("aria-label", t("common.delete") + " " + id);
    }
    const help = section("reference");
    const search = input(help, "search", "", tr("search"));
    search.id = "ad-draw-search";
    search.placeholder = tr("search");
    search.style.width = "100%";
    const entries = [];
    function group(name2, lines) {
      const block = text(help, "div");
      text(block, "p", tr(name2), "ad-note");
      for (const line of lines) text(block, "code", line, "ad-help");
      entries.push([block, block.textContent.toLowerCase()]);
    }
    group("data", [
      "t · time · duration · width · height",
      "params.key · rand(seed)",
      "event.name · event.message · event.type · event.months · event.count · event.viewers · event.amount · event.amountValue"
    ]);
    group("liveData", [
      "event.bits · event.points · event.title · event.key · event.source · event.unit",
      "event.current · event.target · event.progress · event.total · event.delta · event.milestone",
      "event.level · event.remaining · event.phase · event.winner · event.clockOrigin",
      "event.entries[i] → {name, anonymous, value, at, type} × 100",
      "event.choices[i] → {title, value, won} × 25",
      "event.leaders[i] → {name, anonymous, value} × 10",
      "if (event.choices.length) text(event.choices[0].title, 960, 540);"
    ]);
    group("transform", ["save() · restore() · translate(x,y)", "rotate(deg) · scale(x,y) · alpha(0…1)"]);
    group("paint", [
      "fill(color) · stroke(color,px) · lineWidth(px)",
      "fillRect(x,y,w,h) · strokeRect(x,y,w,h) · circle(x,y,r)"
    ]);
    group("path", [
      "beginPath() · moveTo(x,y) · lineTo(x,y)",
      "rect(x,y,w,h) · roundRect(x,y,w,h,r)",
      "arc(x,y,r,start,end,ccw)",
      "quadraticCurveTo(cx,cy,x,y)",
      "bezierCurveTo(ax,ay,bx,by,x,y)",
      "closePath() · paint() · outline() · clip()"
    ]);
    group("gradient", [
      "linear(id,x1,y1,x2,y2)",
      "radial(id,x1,y1,r1,x2,y2,r2)",
      "stop(id,0…1,color) · fill(id) · stroke(id,px)"
    ]);
    group("text", [
      "text(value,x,y,size,maxWidth,align,font,weight)",
      "strokeText(value,x,y,size,maxWidth,align,font,weight)",
      "left · center · right",
      window.AlertDesign.fonts.join(" · ")
    ]);
    group("image", ["image(id,x,y,w,h,deg)", window.AlertDesign.icons.join(" · ")]);
    group("motion", [
      "layer(id,dx,dy,scale,deg)",
      "camera(dx,dy,scale,deg)",
      ...design.layers.map((_, i) => i + 1 + " · " + layerName(i))
    ]);
    group("limits", []);
    const empty = text(help, "p", tr("empty"), "ad-note");
    empty.hidden = true;
    search.oninput = () => {
      const query = search.value.trim().toLowerCase();
      for (const [block, content] of entries) block.hidden = !content.includes(query);
      empty.hidden = entries.every(([block]) => block.hidden);
    };
  }
  window.AlertDrawControls = { inspector };
})();
