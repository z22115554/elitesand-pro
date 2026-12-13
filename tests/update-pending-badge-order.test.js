'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const script = readFileSync(path.join(__dirname, '../public/js/app-restart-update-check.js'), 'utf8');
const flush = () => new Promise(resolve => setImmediate(resolve));
const response = value => ({ ok: true, json: async () => value });

function panel(check) {
  const ids = ['app-update-check-btn', 'app-update-restart-btn', 'app-update-download-btn',
    'app-version-current', 'app-update-status', 'system-nav-badge'];
  const nodes = Object.fromEntries(ids.map(id => [id, { hidden: true, addEventListener(name, fn) { this[name] = fn; } }]));
  const fetches = [];
  const released = [];
  let replyToStartupRead;
  const pending = new Promise(resolve => { replyToStartupRead = resolve; });
  vm.runInNewContext(script, {
    document: { getElementById: id => nodes[id] ?? null },
    window: {
      I18n: { t: (key, vars) => vars?.version ? `${key} ${vars.version}` : key },
      ElitesandShell: {
        pendingUpdate: () => pending,
        cloudflareUpdateCheck: check,
        openGithubReleasePage: url => released.push(url),
      },
    },
    fetch: async url => {
      fetches.push(url);
      if (url === '/api/health') return response({ version: '1.3.3' });
      if (url === '/api/update-check?force=1') {
        return response({ enabled: true, hasUpdate: true, currentVersion: '1.3.3',
          latestVersion: '1.3.4', releaseUrl: 'https://example.invalid/releases' });
      }
      throw new Error('unexpected URL');
    },
  });
  return {
    replyToStartupRead, fetches, released,
    check: nodes['app-update-check-btn'],
    badge: nodes['system-nav-badge'], status: nodes['app-update-status'],
    restart: nodes['app-update-restart-btn'], download: nodes['app-update-download-btn'],
  };
}

test('a delayed startup plan does not bring back the update badge after the signed check says up to date', async () => {
  const p = panel(async () => ({ status: 'up-to-date' }));
  p.check.click();
  await flush();
  assert.equal(p.status.textContent, 'appUpdate.latest');
  assert.equal(p.badge.hidden, true);
  p.replyToStartupRead({ targetVersion: '1.3.4' });
  await flush();
  assert.equal(p.badge.hidden, true);
  assert.equal(p.status.textContent, 'appUpdate.latest');
  assert.deepEqual(p.fetches, ['/api/health']);
});

test('normal startup still advertises a deferred plan, and an up-to-date result clears it', async () => {
  const p = panel(async () => ({ status: 'up-to-date' }));
  p.replyToStartupRead({ targetVersion: '1.3.4' });
  await flush();
  assert.equal(p.badge.hidden, false);
  assert.equal(p.status.textContent, 'appUpdate.pendingFound v1.3.4');
  assert.equal(p.check.textContent, 'appUpdate.updateNow');
  p.check.click();
  await flush();
  assert.equal(p.badge.hidden, true);
  assert.equal(p.status.textContent, 'appUpdate.latest');
});

test('a failed signed check does not retire a pending plan', async () => {
  const p = panel(async () => ({ status: 'failed' }));
  p.check.click();
  await flush();
  p.replyToStartupRead({ targetVersion: '1.3.4' });
  await flush();
  assert.equal(p.badge.hidden, false);
  assert.equal(p.status.textContent, 'appUpdate.checkFailed');
  assert.equal(p.restart.hidden, true);
});

test('signed defer remains visible and GitHub fallback stays download-page only', async () => {
  const p = panel(async () => ({ status: 'declined', targetVersion: '1.3.5' }));
  p.check.click();
  await flush();
  p.replyToStartupRead({ targetVersion: '1.3.4' });
  await flush();
  assert.equal(p.badge.hidden, false);
  assert.equal(p.status.textContent, 'appUpdate.cfDeclined v1.3.5');
  assert.equal(p.restart.hidden, true);

  const f = panel(async () => ({ status: 'unavailable' }));
  f.check.click();
  await flush();
  assert.equal(f.status.textContent, 'appUpdate.available v1.3.4');
  assert.equal(f.restart.hidden, true);
  assert.equal(f.download.hidden, false);
  f.download.click();
  assert.deepEqual(f.released, ['https://example.invalid/releases']);
});
