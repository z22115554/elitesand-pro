'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function load(relative, overrides) {
  const file = path.join(__dirname, '..', relative);
  const module = { exports: {} };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
    module, Buffer, process: { platform: 'linux', env: {} },
    require: (id) => Object.hasOwn(overrides, id) ? overrides[id] : require(id),
  }, { filename: file });
  return module.exports;
}

function fixture() {
  let scans = 0, unavailable = false;
  const logs = [], routes = new Map();
  const scanner = load('server/services/font-scanner.js', {
    os: { homedir() {
      if (unavailable) {
        scans++;
        throw new Error('home-directory API temporarily unavailable');
      }
      return '/virtual-home';
    } },
    fs: { promises: {
      // Missing optional directories are normal and must not turn an empty list into an error.
      async readdir(dir) {
        if (dir !== '/usr/share/fonts') throw Object.assign(new Error('missing'), { code: 'ENOENT' });
        scans++;
        return [];
      },
    } },
  });
  load('server/routes/api/fonts.js', {
    express: { Router: () => ({ get: (name, ...handlers) => routes.set(name, handlers.at(-1)) }) },
    '../../utils/direct-loopback': { isDirectLoopback: () => false },
    '../../utils/logger': { createLogger: () => ({ error: (...args) => logs.push(args) }) },
    '../../services/font-scanner': scanner,
  });
  return {
    scanner, logs, scans: () => scans, fail(value) { unavailable = value; },
    async request(refresh = false) {
      let status = 200, body;
      const res = { status(code) { status = code; return this; }, json(json) { body = JSON.parse(JSON.stringify(json)); } };
      await routes.get('/fonts')({ query: { refresh: refresh ? '1' : undefined } }, res);
      return { status, body };
    },
  };
}

test('a failed /fonts request can be retried successfully in the same process', async () => {
  const h = fixture();
  h.fail(true);
  const failed = await h.request();
  assert.equal(failed.status, 500);
  assert.equal(failed.body.success, false);
  assert.equal(h.logs.length, 1);
  h.fail(false);
  const retry = await h.request(true);
  assert.equal(retry.status, 200);
  assert.deepEqual(retry.body, { success: true, fonts: [], aliases: {}, assets: {}, fileCount: 0 });
  assert.equal(h.scans(), 2);
});

test('failed parallel refresh keeps the old catalogue and the next refresh is shared', async () => {
  const h = fixture();
  const cached = await h.scanner.listSystemFonts();
  h.fail(true);
  const [first, second] = await Promise.all([h.request(true), h.request(true)]);
  assert.equal(first.status, 500);
  assert.equal(second.status, 500);
  assert.equal(h.scans(), 2);
  assert.equal(await h.scanner.listSystemFonts(), cached);
  h.fail(false);
  const [fresh, same] = await Promise.all([h.scanner.listSystemFonts(true), h.scanner.listSystemFonts(true)]);
  assert.equal(h.scans(), 3);
  assert.notEqual(fresh, cached);
  assert.equal(fresh, same);
  assert.equal(await h.scanner.listSystemFonts(), fresh);
});
