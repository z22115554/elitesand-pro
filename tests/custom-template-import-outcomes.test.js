'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const p = process.env.ELITESAND_TEMPLATE_BASE || path.join(__dirname, '../public/js/custom-template-panel.js');
const source = fs.readFileSync(p, 'utf8');
const template = { id: 'fixture-template', name: 'Fixture', version: '1.2.0', inherits: [] };
const response = (body, ok = true) => ({ ok, async json() {
  if (body instanceof Error) throw body;
  return body;
} });
const inspectOK = () => response({ ok: true, token: 'first-token-fixture', template });
const installOK = () => response({ ok: true, id: template.id, version: template.version, templates: [template] });

function fixture({ inspect = inspectOK, install = installOK, accept = true } = {}) {
  const requests = [], logs = [], confirmations = [], lists = [];
  const start = source.indexOf('  async function refreshList()');
  const end = source.indexOf('  let modal = null;', start);
  assert.ok(start >= 0 && end > start);
  const load = vm.runInNewContext(source.slice(start, end) + '\nimportFile;', {
    FormData: class { append() {} },
    toast: text => logs.push(['info', text]), toastError: text => logs.push(['error', text]), toastWarn: text => logs.push(['warning', text]),
    errorText: code => code, tr: key => key, nameOf: t => t.name,
    faulted: new Set(), applyList: value => lists.push(value), devState: null,
    async confirmInstall(value) { confirmations.push(value.id); return accept; },
    async fetch(url) {
      requests.push([url, 'GET']);
      return response({ ok: true, templates: [template] });
    },
    async fetchPin(url, opts) {
      requests.push([url, opts.method]);
      if (url.endsWith('/inspect')) return inspect();
      assert.deepEqual(JSON.parse(opts.body), { token: 'first-token-fixture' });
      return install();
    },
  });
  return { run: () => load({ name: 'fixture.estemplate' }), requests, logs, confirmations, lists };
}

test('verification failures explain the pre-install stage and never open a confirmation', async () => {
  for (const [inspect, code] of [
    [() => { throw new Error('raw transport'); }, 'INSPECT_UNAVAILABLE'],
    [() => response(new Error('missing JSON')), 'INSPECT_UNAVAILABLE'],
    [() => response({ ok: false, code: 'PACKAGE_CORRUPT', params: { file: 'not surfaced' } }, false), 'PACKAGE_CORRUPT'],
    [() => response({ ok: false, code: 'SIGNATURE_KEY_UNTRUSTED' }, false), 'SIGNATURE_KEY_UNTRUSTED'],
    [() => response({ ok: false, code: 'REPLACEMENT_NEEDS_APP_UPDATE' }, false), 'REPLACEMENT_NEEDS_APP_UPDATE'],
  ]) {
    const f = fixture({ inspect });
    await f.run();
    assert.deepEqual(f.logs.at(-1), ['error', code]);
    assert.deepEqual(f.requests, [['/api/custom-templates/inspect', 'POST']]);
    assert.deepEqual(f.confirmations, []);
  }
});

test('a dropped or mismatched confirmation only refreshes the list and never retries installation', async () => {
  for (const install of [
    () => { throw new Error('raw transport'); },
    () => response(new Error('missing JSON')),
    () => response({ ok: true, id: 'wrong', version: template.version, templates: [template] }),
    () => response({ ok: true, id: template.id, version: template.version }),
  ]) {
    const f = fixture({ install });
    await f.run();
    assert.deepEqual(f.requests, [['/api/custom-templates/inspect', 'POST'], ['/api/custom-templates/install', 'POST'], ['/api/custom-templates', 'GET']]);
    assert.deepEqual(f.logs, [['info', 'checking'], ['warning', 'INSTALL_UNCONFIRMED']]);
    assert.deepEqual(f.lists, [[template]]);
  }
});

test('explicit write or PIN rejection keeps its reason, confirmation still gates the install', async () => {
  for (const code of ['INSTALL_WRITE_FAILED', 'INSTALL_TARGET_CHANGED', 'PIN_REQUIRED', 'INSTALL_TOKEN_EXPIRED', 'REPLACEMENT_NEEDS_APP_UPDATE', 'REPLACEMENT_NEEDS_TEMPLATE_UPDATE']) {
    const f = fixture({ install: () => response({ ok: false, code }, false) });
    await f.run();
    assert.deepEqual(f.logs.at(-1), ['error', code]);
    assert.equal(f.requests.length, 2);
  }
  const cancel = fixture({ accept: false });
  await cancel.run();
  assert.equal(cancel.requests.length, 1);
  const done = fixture();
  await done.run();
  assert.deepEqual(done.logs.at(-1), ['info', 'installed']);
  assert.deepEqual(done.lists, [[template]]);
});

test('new import errors have messages in all supported languages and guide the user to a safe next action', () => {
  for (const key of ['PACKAGE_EMPTY', 'PACKAGE_CORRUPT', 'INSPECT_UNAVAILABLE', 'INSTALL_WRITE_FAILED', 'INSTALL_TARGET_CHANGED', 'INSTALL_UNCONFIRMED', 'REPLACEMENT_NEEDS_APP_UPDATE', 'REPLACEMENT_NEEDS_TEMPLATE_UPDATE']) {
    const prefix = 'e_' + key + ': ';
    const line = source.split('\n').find(value => value.trim().startsWith(prefix));
    assert.ok(line);
    const choices = vm.runInNewContext(line.trim().slice(prefix.length, -1));
    assert.equal(choices.length, require('../public/js/custom-template-schema').LOCALES.length);
  }
});
