// A 9.6-second voyage. Values are stage pixels unless a layer belongs to a frame.
project.duration = 9.6;
var title = "Dela Gothic One";
var objects = project.layers;
var scope = 1, left = 2, topRight = 3, bottomRight = 4;
function add(kind, label, start, props) {
  var layer = props || {};
  layer.label = label;
  layer.delay = start;
  if (kind === "text") {
    layer.type = "text";
    layer.weight = 400;
    layer.enter = layer.enter || "bounce";
  } else {
    layer.type = "effect";
    layer.effect = kind;
  }
  objects.push(layer);
  return layer;
}
function type(label, str, size, x, y, start, style) {
  var o = add("text", label, start, style);
  o.text = str;
  o.size = size;
  o.x = x;
  o.y = y;
  return o;
}
function drift(times, dx, dy, curve) {
  var keys = [{ at: 0, curve: "hold" }];
  for (var i = 0; i < times.length; i++) {
    keys.push({ at: times[i], dx: dx[i], dy: dy[i], curve: curve || "linear" });
  }
  return keys;
}
function pulse(times, sizes, turns) {
  var keys = [{ at: 0, curve: "hold" }];
  for (var i = 0; i < times.length; i++) {
    keys.push({ at: times[i], zoom: sizes[i], turn: turns ? turns[i] : 0, curve: "smooth" });
  }
  return keys;
}
function ships(label, start, number, span, x, y, w, h) {
  return add("fleet", label, start, {
    inside: scope, end: 2.6, count: number, rows: 1, grow: span, order: "near", flipX: true,
    x: x, y: y, w: w, h: h
  });
}
function cloud(label, start, x, y, w, h, from, to) {
  return add("clouds", label, start, {
    inside: scope, end: 2.6, count: 1, intensity: 100, x: x, y: y, w: w, h: h,
    frames: drift([0.45, 2.6], [from, to], [0, 0])
  });
}

// Scope and escalating signals.
add("shape", "夜幕", 0, { shape: "rect", color: "#070711", color2: "#070711", border: 0, w: 1920, h: 1080, end: 2.6 });
type("警報", "!", 320, 960, 540, 0.07, {
  end: 0.48, outline: 30, stroke: "#ffffff", color: "#ff5461", font: title,
  enter: "slam", shake: 4, speed: 2.6,
  frames: [{ at: 0, curve: "hold" }, { at: 0.08, zoom: 143 }],
  stack: [{ kind: "outline", amount: 15 }]
});
var telescope = add("frame", "望遠鏡", 0.4, {
  group: scope, y: 560, w: 856, h: 856, end: 2.6, enter: "bounce", speed: 1.3
});
telescope.frames = drift([0.4, 0.84, 1.4, 2.04, 2.55], [10, 12, -3, -14, -6], [5, 0, -7, -8, 0], "smooth");
add("rays", "天光", 0.45, {
  inside: scope, x: 434, y: 434, w: 868, h: 868, end: 2.6, count: 14, multi: false,
  color: "#ffffff", opacity: 75, softness: 78, focusY: 43, rate: 0.41
});
cloud("西邊的雲", 0.45, 257, 215, 355, 132, -7, 20);
add("ocean", "遠洋", 0.45, {
  inside: scope, x: 434, y: 673, w: 869, h: 453, end: 2.6, count: 1, intensity: 77,
  color: "#daffff", color2: "#4dafff"
});
ships("遠方船隊", 1.64, 13, 0.9, 434, 450, 694, 65);
var signals = [0.95, 1.35, 1.7, 2, 2.25];
var captions = ["船影…?", "艦隊!?", "激アツ!!", "超激アツ!!", "大艦隊!!!"];
var colors = ["#8fe0ff", "#7dff9a", "#ff5a6a", "#ffd21a"];
var kicks = [3, 5, 7, 9, 14];
var scales = [102, 116, 110, 118, 138];
var caption = type("逼近 · 信號", captions[0], 121, 960, 125, signals[0], {
  end: 2.6, finish: "ice", stroke: "#22052c", outline: 19, rim: 3, depth: 13, angle: -2,
  spacing: 3, font: title, link: { track: 1, lettering: true, restart: true },
  enter: "slam", speed: 4, period: 1.5, frames: [{ at: 0, curve: "hold" }]
});
for (var s = 0; s < signals.length; s++) {
  caption.frames.push({ at: signals[s], zoom: scales[s], curve: "hold" });
  var cue = { at: signals[s], track: 1, caption: captions[s], pop: 28, push: 3, kick: kicks[s], flash: 22, life: 0.1 };
  if (s < colors.length) {
    cue.colorFx = "tint";
    cue.tone = colors[s];
  } else {
    cue.colorFx = "rainbow";
    cue.face = "prism";
  }
  project.cues.push(cue);
}
var initial = type("逼近 · 人數", "{viewers} 人", 129, 960, 954, 0.8, {
  end: 2.6, countUp: 1.45, finish: "ice", stroke: "#100837", outline: 20, rim: 3,
  depth: 14, angle: -2, font: title, link: { track: 1 }, enter: "none", speed: 2.9, period: 1.5
});
initial.frames = [
  { at: 0, curve: "hold" },
  { at: 0.8, zoom: 95, counter: 0, curve: "bezier", handles: [0.33, 0.04, 0.67, 0.48] },
  { at: 2.25, zoom: 122, counter: 100, curve: "bezier", handles: [0.33, 0.04, 0.67, 0.48] }
];

// Three panels, each with its own clip and local coordinate system.
function panel(group, name, start, x, y, w, h, enter, speed) {
  var card = add("frame", name, start, { group: group, x: x, y: y, w: w, h: h, shape: "panel",
    border: 24, edge: "#161022", end: 4.5, enter: enter, speed: speed });
  return card;
}
function streaks(card, name, count, alpha, rainbow) {
  add("lines", name, card.delay, { end: card.end, inside: card.group, count: count, multi: !!rainbow,
    x: card.w / 2, y: card.h / 2, w: card.w, h: card.h, opacity: alpha });
}
add("rays", "轉場 · 放射", 2.5, { end: 4.5, rate: 0.7, softness: 90, count: 15, opacity: 69 });
add("lines", "轉場 · 速度線", 2.5, { end: 4.5, count: 60, opacity: 65 });
var bow = panel(left, "左格 · 旗艦", 2.5, 360, 540, 805, 1120, "leftIn", 2.1);
bow.slantRight = -22;
streaks(bow, "破風", 42, 64);
add("fleet", "甲板吉祥物", bow.delay, {
  inside: left, end: bow.end, count: 1, rows: 1, crew: 2, grow: 0, x: 312, y: 554, w: 1003, h: 1055
});
add("ocean", "船頭浪", bow.delay, { inside: left, end: bow.end, x: 378, y: 1042, w: 860, h: 237 });
var portrait = panel(topRight, "右上 · 驚喜", 2.85, 1309, 272, 1292, 606, "topIn", 2.4);
portrait.shape = "poly";
portrait.points = [[7,0],[100,0],[100,100],[0,100]];
portrait.color = "#ffdb13";
portrait.color2 = "#fe7808";
streaks(portrait, "聚焦", 43, 72);
add("art", "角色特寫", portrait.delay, { inside: topRight, x: 659, y: 1097, w: 1440, h: 2160, end: portrait.end });
type("驚呼", "えっ!?", 121, 1024, 145, 3.07, {
  inside: topRight, end: portrait.end, stroke: "#130c38", outline: 20, depth: 14,
  angle: 6, font: title, enter: "slam", speed: 2.9
});
var people = panel(bottomRight, "右下 · 點名", 3.2, 1253, 829, 1382, 537, "rightIn", 2.6);
people.slant = -6.2;
people.color = "#210858";
people.color2 = "#0d0534";
streaks(people, "彩色線條", 56, 53, true);
type("團長", "{name}", 163, 730, 213, people.delay, {
  inside: bottomRight, end: people.end, accent: "#ffffff", autoFit: true, lock: false,
  w: 1144, h: 250, speed: 2.6, font: title
});
type("到齊", "艦隊，全員到齊！", 98, 730, 397, 3.3, {
  inside: bottomRight, end: people.end, color: "#ffe644", angle: -1, enter: "rise", speed: 3
});
add("burst", "衝擊環", 3.2, { x: 1300, y: 795, w: 1420, h: 915, end: 3.63, grow: 0.41 });
add("wave", "巨浪橫掃", 3.7, { end: 4.5, grow: 0.77, count: 5, crew: 1, color: "#5bcbff", color2: "#268aeb" });
type("浪聲", "ザッパーン!!", 227, 960, 540, 3.89, {
  end: 4.5, font: title, angle: -5, stroke: "#0c318b", depth: 27, outline: 30, enter: "slam", speed: 2.8, shake: 6
});

// Finale.
var reveal = 4.5;
add("rays", "終幕 · 彩虹放射", reveal, {
  rate: 1.34, count: 18, focusX: 26, focusY: 37, softness: 52, intensity: 100,
  stack: [{ kind: "brightness", amount: 119 }, { kind: "saturate", amount: 109 }]
});
add("lines", "終幕 · 白色光束", reveal, { count: 75, intensity: 100, opacity: 76, w: 2940, h: 1110, x: 510 });
add("fireworks", "遠方煙火", 4.86, { count: 9, intensity: 100 });
add("art", "金錨", reveal, {
  icon: "anchor", lock: false, w: 1180, h: 1057, x: 498, y: 482, enter: "bounce", speed: 1.8
});
add("ocean", "終幕 · 浪花", reveal, { y: 960, h: 276 });
add("fleet", "終幕 · 護衛艦", reveal, {
  x: 1334, y: 824, h: 221, w: 1059, rows: 1, count: 2, crew: 0, grow: 0, flipX: true
});
add("coins", "灑金幣", 4.59, { count: 41 });
add("art", "領航員", 4.62, {
  x: 448, y: 960, w: 1084, h: 1626, glow: 13, glowCycle: true, period: 1.7, enter: "leftIn", speed: 1.7,
  frames: pulse([4.62,5.49,6.53,7.57,8.61,9.6], [98,105,99,104,98,105], [0,-3,0,2,-2,1]),
  stack: [{ kind: "trail", delay: 4.62, end: 5.09, copies: 3, spacing: 0.05, opacity: 34, color: "#ff2f94" }]
});
add("confetti", "慶祝彩帶", 4.55, { count: 150 });
type("終幕 · 主標題", "大揪團來襲!!", 128, 1338, 234, 5.12, {
  spacing: 4, finish: "prism", colorFx: "rainbow", period: 2.1, outline: 20, depth: 17, rim: 3,
  stroke: "#130835", angle: -3, enter: "slam", speed: 2.3,
  stack: [{ kind: "outline", amount: 5, color: "#ffcf26" }, { kind: "glow", amount: 14, cycle: true, opacity: 63 }]
});
var plate = add("shape", "姓名底板", 5.4, {
  x: 1312, y: 371, w: 898, h: 112, angle: -2, border: 4,
  color: "#200937", color2: "#0a0319", enter: "rightIn", speed: 2.6
});
type("帶隊主播", "{name} 帶著", 64, plate.x, plate.y, plate.delay, {
  accent: "#ffffff", nameSize: 107, lock: false, autoFit: true, w: 805, h: 111,
  angle: plate.angle, enter: plate.enter, speed: plate.speed
});
var total = type("終幕 · 金色人數", "{viewers}", 295, 1324, 612, 5.24, {
  finish: "gold", depth: 40, rim: 9, stroke: "#431000", outline: 30, countUp: 0.37,
  countCurve: "out", angle: -2, lock: false, w: 805, h: 455, autoFit: true,
  font: title, enter: "none", speed: 2.1
});
total.frames = pulse([5.24,5.53,5.62,5.87,6.65,7.49,8.39,9.2], [113,113,159,126,128,121,128,121]);
total.frames[1].curve = "hold";
total.frames[2].curve = "hold";
total.frames[3].curve = "out";
type("終幕 · 夥伴", "位夥伴來了！", 82, 1320, 860, 5.62, {
  color: "#ffeb54", stroke: "#080e3a", outline: 17, depth: 7, angle: -2, speed: 1.8
});
add("badge", "RAID 印章", 5.95, { text: "RAID", angle: 7, x: 298, y: 837, enter: "slam", speed: 1.85 });
for (var j = 0; j < 2; j++) {
  add("ticker", j ? "下跑馬燈" : "上跑馬燈", 5.32, {
    y: j ? 988 : 93, h: 72, text: "★ RAID ★ 大艦隊來襲 ", size: 44, rate: 1.12,
    reverse: j === 1, enter: j ? "rise" : "topIn", speed: 3.5
  });
}
add("led", "四周燈泡", reveal, { count: 95, intensity: 100, stack: [{ kind: "glow", amount: 15, cycle: true, opacity: 95 }] });
add("particles", "終幕 · 星塵", reveal, {
  count: 44, color: "#fff79a", color2: "#fffacc", opacity: 78,
  particles: { kind: "spark", mode: "continuous", life: 1.28, blend: "add", originX: 50, originY: 50,
    spreadX: 12, spreadY: 18, cone: 360, velocity: 815, gravity: 0, size: 26, sizeEnd: 8, spin: 0 }
});

// Additional foreground details inside the telescope and over the number.
ships("中排 · 船影", 1.22, 8, 0.6, 447, 464, 703, 104);
ships("前排 · 船影", 0.8, 5, 0.44, 433, 488, 700, 159);
add("ocean", "近海", telescope.delay, {
  inside: scope, x: telescope.w / 2, y: 743, end: telescope.end, count: 1,
  w: 868, h: 319, intensity: 100, color: "#61bdff", color2: "#3a93da"
});
add("burst", "金色人數 · 波紋", 5.62, { x: total.x, y: 621, w: 1560, h: 1224, end: 6.02, grow: 0.4, opacity: 72 });
cloud("東邊的雲", telescope.delay, 637, 298, 284, 90, 9, -12);

var camera = [[0,101,0],[0.95,101,1],[2.45,104,2],[2.6,101,1],[4.49,103,2],[4.5,101,0],[9.6,101,0]];
for (var c = 0; c < camera.length; c++) {
  var point = camera[c];
  project.camera.frames.push({ at: point[0], zoom: point[1], shake: point[2], curve: "smooth" });
}
var impacts = [[0.12,9,2,18,0.19],[2.5,13,3,65,0.16],[2.85,11,1,35,0.14],
  [3.2,15,2,42,0.17],[3.9,17,1,11,0.22],[4.5,19,4,100,0.28],
  [5.12,12,3,27,0.19],[5.62,10,2,23,0.18],[5.95,9,1,13,0.16]];
for (var b = 0; b < impacts.length; b++) {
  var beat = impacts[b];
  project.cues.push({ at: beat[0], track: 2, pop: 0, kick: beat[1], push: beat[2], flash: beat[3], life: beat[4] });
}
project.whole = { exit: "smear", speed: 0.96 };
project.sound = { enabled: true, source: "r4:0", volume: 34 };
return project;
