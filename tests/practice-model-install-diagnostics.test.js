'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

function route() {
  const handlers = new Map();
  const logs = [];
  const module = { exports: {} };
  const router = { use() {}, get() {}, post: (p, ...handlersForPath) => handlers.set(p, handlersForPath) };
  vm.runInNewContext(read('server/routes/practice.js'), {
    module,
    require(name) {
      if (name === '../services/practice-guide-service') return {};
      if (name === '../utils/logger') return { createLogger: () => ({ warn: code => logs.push(code) }) };
      if (name === './practice-feedback') return { createPracticeFeedbackRouter() {} };
      throw Error('Unexpected require: ' + name);
    },
  });
  const requirePin = () => {};
  let result;
  module.exports.createPracticeRouter({
    express: { Router: () => router }, requirePin, service: {}, macBetaDiag: {},
    runtime: { installPracticePitchModel: () => result instanceof Error ? Promise.reject(result) : Promise.resolve(result) },
  });
  const [pin, install] = handlers.get('/pitch-model/install');
  assert.equal(pin, requirePin);
  return {
    logs,
    async run(value) {
      result = value;
      let status = 200, body;
      await install({}, { status(code) { status = code; return this; }, json(value) { body = value; return this; } });
      return { status, ...body };
    },
  };
}

function client(reply, i18n) {
  const s = read('public/js/app-practice.js');
  const start = s.indexOf('  async function installModel()');
  const end = s.indexOf('  function toast(', start);
  assert.ok(start >= 0 && end > start);
  const ui = { model: { hidden: false }, modelInstall: { disabled: false, textContent: 'install' } };
  const shown = [];
  const install = vm.runInNewContext(s.slice(start, end) + '\ninstallModel;', {
    ui, window: { I18n: i18n }, t: key => key, request: async () => { if (reply instanceof Error) throw reply; return reply; },
    toast: (message, kind) => shown.push([message, kind]),
    guideState: { status: 'missing' },
  });
  return { install, ui, shown };
}

const error = code => Object.assign(new Error('do not print local path or stderr'), { code });

test('installation responses and logs identify known stages without exposing raw failures', async () => {
  const endpoint = route();
  for (const [incoming, expected, status] of [
    ['AI_RUNTIME_REQUIRED', 'AI_RUNTIME_REQUIRED', 409],
    ['PRACTICE_MODEL_MISSING', 'PRACTICE_MODEL_MISSING', 500],
    ['private-extra-code', 'PRACTICE_MODEL_INSTALL_FAILED', 500],
  ]) {
    const reply = await endpoint.run(error(incoming));
    assert.equal(reply.code, expected);
    assert.equal(reply.status, status);
    assert.doesNotMatch(reply.error, /stderr|網路|private-extra-code/);
    assert.match(endpoint.logs.at(-1), new RegExp(expected + '$'));
    assert.doesNotMatch(endpoint.logs.at(-1), /stderr|private-extra-code/);
  }
  assert.deepEqual(await endpoint.run({ alreadyAvailable: true }), {
    status: 200, ok: true, installed: true, alreadyAvailable: true,
  });
});

test('the panel explains confirmed failures in five languages using safe support codes', async () => {
  const i18n = require('../public/js/i18n');
  for (const [code, expected] of [
    ['AI_RUNTIME_REQUIRED', 'AI_RUNTIME_REQUIRED'],
    ['PRACTICE_MODEL_MISSING', 'PRACTICE_MODEL_MISSING'],
    ['private-extra-code', 'PRACTICE_MODEL_INSTALL_FAILED'],
  ]) {
    const messages = new Set();
    for (const locale of i18n.LOCALES) {
      i18n.setLocale(locale, { persist: false, updateQuery: false });
      const p = client(error(code), i18n);
      await p.install();
      const [[message, level]] = p.shown;
      assert.equal(level, 'error');
      assert.equal(p.ui.model.hidden, false);
      assert.equal(p.ui.modelInstall.disabled, false);
      assert.ok(message.endsWith(' [' + expected + ']'));
      assert.doesNotMatch(message, /stderr|private-extra-code/);
      messages.add(message);
    }
    assert.equal(messages.size, 5);
  }
});

test('an incomplete success reply does not claim installation or hide the button', async () => {
  const incomplete = client({ ok: true });
  await incomplete.install();
  assert.equal(incomplete.ui.model.hidden, false);
  assert.equal(incomplete.shown[0][1], 'error');
  const installed = client({ ok: true, installed: true });
  await installed.install();
  assert.equal(installed.ui.model.hidden, true);
  assert.deepEqual(installed.shown, [['practice.modelInstalled', 'success']]);
});
