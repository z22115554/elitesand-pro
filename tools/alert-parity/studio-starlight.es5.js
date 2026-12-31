// Blank follow notification. Travel contains a clipped ticket, ornaments and typography.
project.duration = 4.6;
var stack = project.layers;

function paint(kind, label, parent, x, y, at, track, options, group) {
  var layer = {
    type: "effect", effect: "paint", label: label, group: group || 0, inside: parent,
    x: x, y: y, delay: at, brush: { kind: kind, beat: track, origin: at, params: options }
  };
  stack.push(layer);
  return layer;
}

var rhythm = [0.24, 0.61, 1.02, 1.78, 2.55, 3.30], beats = [];
for (var i = 0; i < rhythm.length; i++) {
  beats.push({ at: rhythm[i], power: i < 3 ? 1 : 0.5 });
}
paint("beat", "星光脈搏", 0, 960, 540, 0, 0, { falloff: 6, hits: beats });
paint("transition", "收合", 0, 960, 540, 0, 0, { kind: "crt", span: 0.4, tail: 0.02 });
var floatGroup = 1, mask = 2;
paint("travel", "星際名牌", 0, 960, 540, 0, 0, { span: 0.8, fromY: 470, curve: "quint" }, floatGroup);
paint("stars", "散落星光", floatGroup, 960, 800, 0, 0,
  { spanX: 1220, spanY: 430, rate: 0.7, count: 60, colors: "#ffd188,#fff4e8,#99edff" });

var corners = [465,701, 520,646, 1393,646, 1455,706, 1455,900, 1396,959, 520,959, 465,902];
var clips = [];
for (var v = 0; v < corners.length; v += 2) clips.push({ u: corners[v], v: corners[v+1] });
paint("panel", "切角票券", floatGroup, 960, 540, 0, 0,
  { vertices: clips, edge: "#231a3a", border: 15, inner: 7, color: "#f8dcad" }, mask);
var background = paint("rectangle", "午夜漸層", mask, 960, 800, 0, 0,
  { mode: "gradient", fill: "#1d154b", endColor: "#201734" });
background.w = 1100;
background.h = 380;
paint("godRays", "偏光", mask, 970, 930, 0, 0,
  { spread: 0.3, blur: 2, alpha: 0.16, count: 13, color: "#9a7efa", spin: 0.2 });
paint("stars", "星屑", mask, 960, 800, 0, 0,
  { spanX: 1090, spanY: 350, count: 36, rate: 0.95, colors: "#ffc389,#bcadff,#8ad8fe", alpha: 0.38 });

var star = "xmas10_star";
for (var side = -1; side <= 1; side += 2) {
  paint("array", side < 0 ? "左側星星" : "右側星星", floatGroup, 960 + 359 * side, 722, 0.25, 0,
    { icon: star, width: 158, tilt: side * 0.15, stagger: 0.1, popTime: 0.25, rows: [{ count: 3, size: 48 }] });
}
paint("sprite", "星星徽記", floatGroup, 960, 637, 0.24, 1,
  { icon: star, size: 148, enter: "pop", duration: 0.4, overshoot: 1.8, pulse: 0.23,
    bob: 4, bobRate: 3, rock: 0.13, rockRate: 4, outline: "singleEdge", edge: "#291435", outer: 7 });
paint("word", "追隨者", floatGroup, 960, 819, 0.4, 1,
  { text: "{name}", font: "dela", size: 111, maxWidth: 725, color: "#ffdc88",
    stroke: "#452466", depth: 8, span: 0.4, perBeat: 0.005 });
paint("label", "致謝文字", floatGroup, 960, 906, 0.66, 0,
  { text: "謝 謝 你 的 追 隨", size: 39, color: "#afecff", offsetY: 24, span: 0.35 });
paint("word", "追隨狀態", floatGroup, 960, 734, 0.2, 0,
  { text: "NEW FOLLOWER", size: 42, scale: 0.87, color: "#ffcc6e", stroke: "#231139", depth: 5, span: 0.35 });
paint("ring", "擴散光圈", floatGroup, 960, 800, 0, 1,
  { onBeat: true, radius: 230, grow: 660, flat: 0.42, tilt: 0, width: 8,
    alpha: 0.45, life: 0.55, color: "#ffdc84" });
return project;
