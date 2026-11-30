'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const settings = require('../electron/spout-settings');

function register({ test, eq }) {
  test('Spout CP05 saves output settings only under the supplied Electron userData directory', () => {
    const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-spout-settings-'));
    try {
      const saved = settings.save(userData, { senderName: 'Elitesand Test', width: 1280, height: 720, fps: 60 });
      eq(saved.width, 1280);
      eq(saved.height, 720);
      eq(settings.settingsPath(userData), path.join(userData, settings.SETTINGS_FILE));
      const loaded = settings.load(userData);
      eq(loaded.senderName, 'Elitesand Test');
      eq(loaded.fps, 60);
      assert.throws(() => settings.save(userData, { width: 1 }), (error) => error.code === 'INVALID_SPOUT_DIMENSIONS');
    } finally {
      fs.rmSync(userData, { recursive: true, force: true });
    }
  });

  test('Spout back output: off by default, own file, ASCII name that must differ from the lyrics sender', () => {
    const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'elitesand-spout-back-'));
    try {
      const fresh = settings.loadBack(userData);
      eq(fresh.enabled, false);
      eq(fresh.senderName, settings.BACK_DEFAULT_SENDER);
      const saved = settings.saveBack(userData, { enabled: true, senderName: '  Back Test  ' }, 'Elitesand Test');
      eq(saved.senderName, 'Back Test');
      eq(settings.backSettingsPath(userData), path.join(userData, settings.BACK_SETTINGS_FILE));
      assert.notEqual(settings.BACK_SETTINGS_FILE, settings.SETTINGS_FILE);
      eq(settings.loadBack(userData).enabled, true);
      // 前景的 options 仍只有原本四個欄位（啟動時用它比對設定有沒有變）
      eq(Object.keys(settings.load(userData)).sort().join(','), 'fps,height,senderName,width');
      assert.throws(() => settings.normalizeBack({ senderName: 'elitesand test' }, 'Elitesand Test'), (error) => error.code === 'INVALID_SPOUT_BACK_SENDER_NAME');
      assert.throws(() => settings.normalizeBack({ senderName: '後景' }), (error) => error.code === 'INVALID_SPOUT_BACK_SENDER_NAME');
      assert.throws(() => settings.normalizeBack({ senderName: 'x'.repeat(65) }), (error) => error.code === 'INVALID_SPOUT_BACK_SENDER_NAME');
      eq(settings.normalizeBack({ senderName: '' }).senderName, settings.BACK_DEFAULT_SENDER);
    } finally {
      fs.rmSync(userData, { recursive: true, force: true });
    }
  });
}

module.exports = { register };
