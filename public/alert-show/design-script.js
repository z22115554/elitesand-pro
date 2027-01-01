/* JS-Interpreter 6.0.2, ES5. The template gets data and returns text. No DOM or native callbacks. */
'use strict';
importScripts('/vendor/js-interpreter.min.js');
self.onmessage = ({ data }) => {
  try {
    if (typeof data.js !== 'string' || data.js.length > 4000) throw new Error('LIMIT');
    const program = '(function(event) {\n' + data.js + '\n})(event);';
    const interpreter = new self.JSInterpreter(program);
    interpreter.REGEXP_MODE = 0;
    const root = interpreter.globalObject;
    for (const name of ['window', 'self', 'eval', 'Function', 'Date', 'RegExp',
      'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval']) {
      delete root.properties[name];
    }
    delete interpreter.FUNCTION_PROTO.properties.constructor;
    // Keep the host's bounded event projection as data, outside the parser
    // and step budget, including on subsequent updates of a persistent layer.
    interpreter.setProperty(root, 'event', interpreter.nativeToPseudo(data.values || {}));
    let remaining = 20000;
    while (interpreter.step()) {
      if (--remaining === 0) throw new Error('LIMIT');
    }
    const result = interpreter.value;
    self.postMessage({ result: ['string', 'number', 'boolean'].includes(typeof result) ? String(result).slice(0, 500) : '' });
  } catch (_) { self.postMessage({ error: true }); }
};
