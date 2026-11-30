'use strict';

const fs = require('fs');
const path = require('path');
const { validateOptions } = require('./spout-output-controller');

const SETTINGS_FILE = 'spout-output.json';
// 文字PV 後景的第二路輸出：開不開、Sender 名稱。寬高與 FPS 跟前景同一組（兩路要能在接收端直接疊）。
// 刻意存成另一個檔、另一個物件：前景的 options 只有那四個欄位（啟動時拿它比對「設定有沒有變」）。
const BACK_SETTINGS_FILE = 'spout-back-output.json';
const BACK_DEFAULT_SENDER = 'Elitesand Pro Lyrics Back';
const BACK_NAME_MAX = 64;

function defaults() {
  return { senderName: 'Elitesand Pro Lyrics', width: 1920, height: 1080, fps: 30 };
}

function settingsPath(userDataPath) {
  return path.join(path.resolve(userDataPath), SETTINGS_FILE);
}

function normalize(value = {}) {
  return validateOptions({ ...defaults(), ...(value && typeof value === 'object' ? value : {}) });
}

function load(userDataPath, fsImpl = fs) {
  try {
    return normalize(JSON.parse(fsImpl.readFileSync(settingsPath(userDataPath), 'utf8')));
  } catch (_) {
    return normalize();
  }
}

function save(userDataPath, value, fsImpl = fs) {
  const normalized = normalize(value);
  const file = settingsPath(userDataPath);
  fsImpl.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  fsImpl.writeFileSync(temp, `${JSON.stringify(normalized, null, 2)}\n`, 'utf8');
  fsImpl.renameSync(temp, file);
  return normalized;
}

function backDefaults() {
  return { enabled: false, senderName: BACK_DEFAULT_SENDER };
}

function backInputError(message) {
  const error = new TypeError(message);
  error.code = 'INVALID_SPOUT_BACK_SENDER_NAME';
  return error;
}

// frontSenderName 有給時，後景名稱不可跟前景同名（不分大小寫），否則接收端只會看到其中一個。
function normalizeBack(value = {}, frontSenderName = '') {
  const src = value && typeof value === 'object' ? value : {};
  const enabled = src.enabled === true;
  const raw = typeof src.senderName === 'string' ? src.senderName.trim() : '';
  const senderName = raw || BACK_DEFAULT_SENDER;
  if (senderName.length > BACK_NAME_MAX || !/^[ -~]+$/.test(senderName)) {
    throw backInputError(`back senderName must be 1-${BACK_NAME_MAX} printable ASCII characters.`);
  }
  if (frontSenderName && senderName.toLowerCase() === String(frontSenderName).trim().toLowerCase()) {
    throw backInputError('back senderName must differ from the lyrics senderName.');
  }
  return Object.freeze({ enabled, senderName });
}

function backSettingsPath(userDataPath) {
  return path.join(path.resolve(userDataPath), BACK_SETTINGS_FILE);
}

function loadBack(userDataPath, fsImpl = fs) {
  try {
    return normalizeBack(JSON.parse(fsImpl.readFileSync(backSettingsPath(userDataPath), 'utf8')));
  } catch (_) {
    return normalizeBack();
  }
}

function saveBack(userDataPath, value, frontSenderName = '', fsImpl = fs) {
  const normalized = normalizeBack(value, frontSenderName);
  const file = backSettingsPath(userDataPath);
  fsImpl.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  fsImpl.writeFileSync(temp, `${JSON.stringify(normalized, null, 2)}
`, 'utf8');
  fsImpl.renameSync(temp, file);
  return normalized;
}

module.exports = {
  SETTINGS_FILE, defaults, settingsPath, normalize, load, save,
  BACK_SETTINGS_FILE, BACK_DEFAULT_SENDER, backDefaults, normalizeBack, backSettingsPath, loadBack, saveBack,
};
