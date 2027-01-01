"use strict";
importScripts("../vendor/js-interpreter.min.js");
const operations = [
  "save",
  "restore",
  "translate",
  "rotate",
  "scale",
  "alpha",
  "fill",
  "stroke",
  "lineWidth",
  "beginPath",
  "moveTo",
  "lineTo",
  "arc",
  "rect",
  "roundRect",
  "quadraticCurveTo",
  "bezierCurveTo",
  "closePath",
  "paint",
  "outline",
  "clip",
  "fillRect",
  "strokeRect",
  "circle",
  "linear",
  "radial",
  "stop",
  "text",
  "strokeText",
  "image",
  "layer",
  "camera"
];
let program, eventData, parameters, duration;
function record(vm, data) {
  const object = vm.createObjectProto(null);
  for (const [name, value] of Object.entries(data || {}).slice(0, 128)) {
    if (!/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/.test(name)) continue;
    if (typeof value === "string") vm.setProperty(object, name, value.slice(0, 2e3));
    else if (typeof value === "boolean" || Number.isFinite(value)) vm.setProperty(object, name, value);
  }
  return object;
}
function sample(time) {
  const vm = new self.JSInterpreter(program);
  vm.REGEXP_MODE = 0;
  const root = vm.globalObject;
  for (const name of [
    "window",
    "self",
    "eval",
    "Function",
    "Date",
    "RegExp",
    "setTimeout",
    "setInterval",
    "clearTimeout",
    "clearInterval"
  ]) {
    delete root.properties[name];
  }
  delete vm.FUNCTION_PROTO.properties.constructor;
  const expose = (key, value) => vm.setProperty(root, key, value);
  expose("event", vm.nativeToPseudo(eventData || {}));
  expose("params", record(vm, parameters));
  expose("t", time);
  expose("time", time);
  expose("duration", duration);
  expose("width", 1920);
  expose("height", 1080);
  function random(seed) {
    const wave = Math.sin((Number.isFinite(seed) ? seed : 0) * 12.9898 + 78.233) * 43758.5453;
    return wave - Math.floor(wave);
  }
  let next = 0;
  expose("rand", vm.createNativeFunction(random, false));
  vm.setProperty(vm.getProperty(root, "Math"), "random", vm.createNativeFunction(() => random(next++), false));
  const commands = [];
  let chars = 0;
  for (const op of operations) {
    const emit = (...args) => {
      if (commands.length >= 1200 || args.length > 10) throw new Error("LIMIT");
      for (const arg of args) {
        if (typeof arg === "string") {
          chars += arg.length;
          if (arg.length > 1e3 || chars > 32e3) throw new Error("LIMIT");
        } else if (arg != null && !Number.isFinite(arg) && typeof arg !== "boolean") {
          throw new Error("VALUE");
        }
      }
      commands.push([op, ...args]);
    };
    expose(op, vm.createNativeFunction(emit, false));
  }
  let remaining = 6e4;
  while (vm.step()) {
    if (--remaining <= 0) throw new Error("LIMIT");
  }
  return commands;
}
self.onmessage = ({ data }) => {
  try {
    if (!program) {
      if (typeof data.source !== "string" || data.source.length > 64e3) throw new Error("LIMIT");
      program = new self.JSInterpreter('(function(){\n"use strict";\n' + data.source + "\n})();").ast;
      parameters = data.params;
      duration = data.duration;
    }
    if (data.event) eventData = data.event;
    if (!Number.isFinite(data.t)) throw new Error("VALUE");
    self.postMessage({ commands: sample(data.t) });
  } catch (err) {
    self.postMessage({ error: err.message === "LIMIT" ? "DRAW_LIMIT" : "DRAW_SCRIPT" });
  }
};
