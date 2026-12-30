/* JS-Interpreter 6.0.2, ES5. The template gets data and returns text. No DOM or native callbacks. */
'use strict';
importScripts('/vendor/js-interpreter.min.js');
self.onmessage = ({ data }) => {
  try {
    const input = JSON.stringify(data.values).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
    const program = '(function(event) {\n' + data.js + '\n})(' + input + ');';
    const interpreter = new self.JSInterpreter(program);
    interpreter.REGEXP_MODE = 0;
    let remaining = 20000;
    while (interpreter.step()) {
      if (--remaining === 0) throw new Error('LIMIT');
    }
    const result = interpreter.value;
    self.postMessage({ result: ['string', 'number', 'boolean'].includes(typeof result) ? String(result).slice(0, 500) : '' });
  } catch (_) { self.postMessage({ error: true }); }
};
