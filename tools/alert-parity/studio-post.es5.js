// A folded envelope carrying a separate, moving letter.
project.duration = 6.4;
var ink = "#182451", envelope = 1, paper = 2;
function put(kind, label, parent, x, y) {
  var o = { type: "effect", effect: kind, label: label, x: x, y: y, inside: parent };
  project.layers.push(o);
  return o;
}
function panel(parent, label, x, y, width, height, top, bottom, shape, frame) {
  var o = put(frame ? "frame" : "shape", label, parent, x, y);
  if (frame) o.group = frame;
  o.shape = shape || "rect";
  o.w = width;
  o.h = height;
  o.color = top;
  o.color2 = bottom || top;
  o.edge = ink;
  o.border = bottom ? 16 : 0;
  return o;
}
function print(parent, label, text, x, y, size, color) {
  var o = {
    type: "text", inside: parent, label: label, text: text, x: x, y: y, size: size,
    color: color || ink, accent: ink, weight: 700, shadow: 0, outline: 0, enter: "bounce"
  };
  project.layers.push(o);
  return o;
}
function fold(label, x, y, w, h, color, bottom, points) {
  var o = panel(envelope, label, x, y, w, h, color, bottom, "poly");
  o.points = points;
  return o;
}
function transform(at, dx, dy, turn, zoom, curve) {
  return { at: at, dx: dx, dy: dy, turn: turn, zoom: zoom, curve: curve || "smooth" };
}
function openFold(at, dy, zoom, visible, curve) {
  return { at: at, dy: dy, zoom: zoom, alpha: visible ? 100 : 0, curve: curve };
}
var dust = put("particles", "星光漫遊", 0, 960, 540);
dust.count = 64;
dust.color = "#ffe992";
dust.color2 = "#ff9f5c";
dust.particles = { kind: "star", life: 2.8, originY: 85, spreadX: 65, spreadY: 36,
  velocity: 345, gravity: 25, spin: 138, size: 41, sizeEnd: 5, cone: 66 };
dust.delay = 0.05;
dust.end = 6.1;
dust.opacity = 94;
dust.exit = "fade";

var packageGroup = put("group", "星際郵差", 0, 960, 540);
packageGroup.group = envelope;
packageGroup.frames = [
  transform(0, -1060, 816, -45, 35, "back"), transform(0.86, 0, 0, 3, 102),
  transform(1.37, 0, 26, -4, 96), transform(2.1, 0, 0, -2, 100),
  transform(3.4, 0, -26, 2, 100), transform(4.7, 0, 16, -1, 100),
  transform(5.5, 0, -9, -4, 100, "in"), transform(6.35, 1220, -949, 44, 42, "in")
];
packageGroup.stack = [
  { kind: "trail", color: "#2ce2dc", opacity: 59, delay: 0.01, end: 0.78, copies: 6, spacing: 0.045 },
  { kind: "shadow", color: "#151b3a", amount: 9, dx: 3, dy: 19, opacity: 43 },
  { kind: "glow", color: "#5fdffc", amount: 14, opacity: 52, delay: 5.34, end: 6.3 }
];
panel(envelope, "信封底色", 960, 668, 960, 508, "#3361ca", ink);
var back = fold("打開信封", 960, 312, 958, 426, "#364fa7", "#4c59b8",
  [[0,79], [50,0], [100,79], [50,100]]);
back.frames = [
  openFold(0, 0, 1, false, "hold"), openFold(0.87, 110, 24, true, "out"),
  openFold(1.25, 0, 100, true, "out"), openFold(5.12, 0, 100, true, "in"),
  openFold(5.35, 110, 15, false, "in")
];
var letter = panel(envelope, "信箋", 960, 477, 868, 630, "#fffae7", "#ffedbb", "rect", paper);
letter.frames = [
  { at: 0, dy: 193, zoom: 72, curve: "hold" },
  { at: 1.02, dy: 193, zoom: 72, curve: "bezier", handles: [0.13,0.87,0.26,1.28] },
  { at: 1.67, curve: "smooth" }, { at: 5.1, curve: "smooth" },
  { at: 5.43, dy: 193, zoom: 72, curve: "smooth" }
];
for (var side = -1; side <= 1; side += 2) {
  panel(paper, "信箋 · " + (side < 0 ? "左" : "右") + "條碼", 434 + side * 312, 87, 142, 11, "#ff584a");
}
var mark = print(paper, "郵戳", "S T A R   /   M A I L", 434, 89, 33, "#3650ae");
mark.spacing = 5;
mark.weight = 900;
var friend = print(paper, "新朋友", "{name}", 434, 205, 135);
friend.weight = 900;
friend.lock = false;
friend.autoFit = true;
friend.w = 808;
friend.h = 178;
friend.delay = 1.37;
friend.angle = -2;
friend.speed = 1.48;
var sentence = print(paper, "來信內容", "歡迎登上星際列車", 434, 329, 52, "#dc3c41");
sentence.spacing = 4;
sentence.delay = 1.52;
sentence.enter = "rise";
sentence.speed = 1.8;
sentence.link = { track: 1, lettering: true };
panel(paper, "信紙 · 藍線", 434, 395, 677, 8, ink).opacity = 33;

fold("左摺", 838, 668, 703, 508, "#87fff1", "#13bbc9", [[0,0],[100,91],[0,100]]);
fold("右摺", 1082, 668, 703, 508, "#54e7fa", "#5c7bff", [[100,0],[0,91],[100,100]]);
fold("正面", 960, 767, 960, 318, "#87efff", "#34d1d7", [[0,100],[50,0],[100,100]]);
var front = fold("封緘", 960, 599, 960, 385, "#ffcd56", "#ff753d", [[0,0],[100,0],[50,100]]);
front.frames = [
  openFold(0, 0, 100, true, "hold"), openFold(0.9, 0, 100, true, "in"),
  openFold(1.08, -118, 50, false, "hold"), openFold(5.32, -118, 50, false, "out"),
  openFold(5.53, 0, 100, true, "out")
];
var wax = panel(envelope, "蠟印", 960, 727, 214, 214, "#ff934b", "#ff3e4e", "ellipse");
wax.link = { track: 1, paint: false };
var stamp = print(envelope, "願望星", "★", 960, 730, 137, "#fff596");
stamp.outline = 10;
stamp.stroke = ink;
stamp.link = { track: 1, paint: false };
stamp.frames = [];
var rotations = [0, 2.55, 5.03];
for (var r = 0; r < rotations.length; r++) {
  stamp.frames.push({ at: rotations[r], turn: 360 * r, curve: "smooth" });
}
print(envelope, "編號", "P O S T   0 1", 673, 869, 24, "#0d5084");
print(envelope, "航線", "T O   S K Y", 1247, 869, 24, "#0d5084");
var hearts = put("particles", "飛出的愛心", 0, 960, 540);
hearts.behind = true;
hearts.count = 37;
hearts.delay = 0.6;
hearts.color = "#ff5472";
hearts.color2 = "#fff487";
hearts.particles = { kind: "heart", mode: "burst", life: 1.35, originY: 29, spreadX: 59,
  spreadY: 2, cone: 178, velocity: 736, gravity: 862, spin: 48, size: 75, sizeEnd: 13 };
hearts.link = { track: 1, restart: true, paint: false, bounce: false };
project.cues = [
  { at: 1.54, caption: "收到你的追隨了！", colorFx: "tint", tone: "#de3356", pop: 32, push: 3, life: 0.33 },
  { at: 3.31, caption: "一起去看星星吧", colorFx: "tint", tone: "#2956b8", pop: 38, push: 3, life: 0.37 }
];
project.camera.frames = [];
var times = [0, 1.66, 5.15, 6.4], zooms = [91, 98, 100, 103];
for (var i = 0; i < times.length; i++) project.camera.frames.push({ at: times[i], zoom: zooms[i], curve: "smooth" });
project.whole = { exit: "fade", speed: 1.6 };
return project;
