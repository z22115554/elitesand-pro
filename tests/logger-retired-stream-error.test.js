'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { Writable } = require('node:stream');

const source = fs.readFileSync(path.join(__dirname, '../server/utils/logger.js'), 'utf8');

function fixture({ rotating = false } = {}) {
  const lines = [], warnings = [], streams = [], renames = [];
  let instant = new Date(2026, 11, 23, 12).getTime();
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [instant])); }
    static now() { return instant; }
  }
  let firstOpen = true;
  const deps = {
    fs: {
      mkdirSync() {}, readdirSync: () => [], existsSync: () => false,
      statSync: () => ({ size: rotating && firstOpen ? 50 * 1024 * 1024 - 32 : 0 }),
      openSync() { firstOpen = false; return 41; },
      renameSync: (from, to) => renames.push([from, to]),
      createWriteStream(file) {
        const slot = { file, records: [], firstCallback: null };
        slot.stream = new Writable({
          write(chunk, encoding, done) {
            slot.records.push(chunk.toString());
            if (streams.length === 1 && !slot.firstCallback) slot.firstCallback = done;
            else done();
          },
        });
        streams.push(slot);
        return slot.stream;
      },
    },
    path,
    './redaction': { redactDiagnosticText: String, redactValue: value => value },
    './app-paths': { logsDir: '/fixture' },
    './exit-hooks': { onExit() {} },
  };
  const module = { exports: {} };
  vm.runInNewContext(source, {
    Date: Clock, Buffer, module,
    console: { log: (...values) => lines.push(values.join(' ')), warn: () => {}, error: (...values) => warnings.push(values.join(' ')) },
    require: (name) => {
      assert.ok(Object.hasOwn(deps, name), name);
      return deps[name];
    },
  });
  const logger = module.exports.createLogger('Fixture');
  const tick = () => new Promise(resolve => setImmediate(resolve));
  const has = (slot, phrase) => slot.records.some(line => line.includes(phrase));
  return {
    logger, lines, warnings, streams, renames, has, tick,
    shutdown: module.exports.shutdown,
    nextDay() { instant = new Date(2026, 11, 24, 12).getTime(); },
    async fail(index) {
      const slot = streams[index];
      const done = new Promise(resolve => slot.stream.once('close', resolve));
      slot.firstCallback(Object.assign(new Error('/fixture/non-user example path'), { code: 'EIO' }));
      await done;
      await tick();
    },
  };
}

for (const rotating of [false, true]) {
  test('a late failure in a retired log stream does not lose new file logging: ' + (rotating ? 'size rotation' : 'midnight'), async () => {
    const f = fixture({ rotating });
    f.logger.info('old generation has a pending write');
    assert.equal(f.streams.length, 1);
    if (!rotating) f.nextDay();
    f.logger.info('new generation has opened');
    assert.equal(f.streams.length, 2);
    assert.equal(f.renames.length, rotating ? 1 : 0);
    assert.equal(f.streams[0].file === f.streams[1].file, rotating);
    assert.equal(f.has(f.streams[1], 'new generation has opened'), true);
    await f.fail(0);
    f.logger.info('next livestream diagnostic still reaches the current file');
    assert.equal(f.streams.length, 2, 'do not kill or reopen the healthy stream');
    assert.equal(f.streams[1].stream.destroyed, false);
    assert.equal(f.has(f.streams[1], 'next livestream diagnostic still reaches the current file'), true);
    assert.equal(f.warnings.length, 1);
    assert.match(f.warnings[0], /previous log stream failed to flush/);
    assert.doesNotMatch(f.warnings[0], /non-user example path/);
    await f.shutdown();
    assert.equal(f.streams[1].stream.closed, true);
  });
}

test('a real failure from the still-current stream keeps the existing console-only behavior and graceful shutdown', async () => {
  const f = fixture();
  f.logger.info('first file write pending');
  assert.equal(f.streams.length, 1);
  await f.fail(0);
  f.logger.info('console only after active file error');
  assert.equal(f.streams.length, 1);
  assert.equal(f.has(f.streams[0], 'console only after active file error'), false);
  assert.equal(f.lines.some(line => line.includes('console only after active file error')), true);
  assert.equal(f.warnings.length, 1);
  assert.match(f.warnings[0], /console logging only/);
  await f.shutdown();
});

test('a retired error before the next stream opens does not poison the future generation', async () => {
  const f = fixture({ rotating: true });
  f.logger.info('force a rotation while the old writer is still draining');
  assert.equal(f.streams.length, 1);
  assert.equal(f.renames.length, 1);
  await f.fail(0);
  f.logger.info('the next log opens the fresh file');
  assert.equal(f.streams.length, 2);
  assert.equal(f.has(f.streams[1], 'the next log opens the fresh file'), true);
  assert.equal(f.warnings.length, 1);
  assert.match(f.warnings[0], /previous log stream failed to flush/);
  await f.shutdown();
});
