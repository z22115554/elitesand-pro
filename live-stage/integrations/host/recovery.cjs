'use strict';
// The first accepted pose belongs to this VTS process and model. Never replace
// it during quality changes. Only the desktop hosts can open this journal.
const fs = require('node:fs');
const path = require('node:path');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const fields = ['positionX', 'positionY', 'size', 'rotation'];
const valid = p => p && fields.every(k => Number.isFinite(p[k]));
function same(a, b) {
  return fields.every(k => {
    const delta = Math.abs(a[k] - b[k]);
    return (k === 'rotation' ? Math.min(delta % 360, 360 - delta % 360) : delta) < 0.00001;
  });
}
function parse(model) {
  if (!model?.modelLoaded || !model.modelID || !valid(model.modelPosition))
    throw Error('請保持 VTS 開啟並載入原角色，再還原視窗。');
  return { id: model.modelID, position: Object.fromEntries(fields.map(k => [k, model.modelPosition[k]])) };
}
function create({ filename, seal, unseal, instance, withApi, resetWindow, canBegin, pause = wait }) {
  const pending = () => fs.existsSync(filename);
  const read = () => JSON.parse(unseal(fs.readFileSync(filename)));
  function verify(saved) {
    if (instance() !== saved.instance || !saved.id || !valid(saved.position))
      throw Error('VTS 已重新啟動，已保留上次構圖，不會套用到其他視窗。');
  }
  // An OBS round trip temporarily restores and removes the journal. Keep
  // its owner inside the host so the next capture cannot adopt another model.
  function owner() {
    const { id, instance } = read();
    return { id, instance };
  }
  async function capture(expected) {
    function checkOwner(saved) {
      if (!expected) return;
      if (expected.instance !== saved.instance)
        throw Error('VTS 已重新啟動，已保留上次構圖，不會套用到其他視窗。');
      if (expected.id !== saved.id) throw Error('模型已切換，已停止全身取景。');
    }
    if (pending()) {
      const saved = read();
      checkOwner(saved);
      verify(saved);
      if ((await withApi(async ask => parse(await ask('CurrentModelRequest')))).id !== saved.id)
        throw Error('角色已切換，請切回原角色並還原視窗。');
      // A preset can capture an existing pose without entering withModel.
      // Reject a replacement window that appeared while the API opened.
      verify(saved);
      return;
    }
    if (!canBegin()) throw Error('已有視窗還原紀錄，請先按「還原視窗」。');
    const before = instance();
    const pose = await withApi(async ask => {
      // VTS eases a wheel gesture over multiple frames. Do not save an
      // intermediate pose as the original when accepting control.
      const a = parse(await ask('CurrentModelRequest'));
      await pause(260);
      const b = parse(await ask('CurrentModelRequest'));
      if (a.id !== b.id || !same(a.position, b.position))
        throw Error('VTS 模型或縮放已變更。請重新取景，確認後再連線。可在 VTS 鎖定模型位置，避免滾輪誤調。');
      return b;
    });
    const saved = { ...pose, instance: before };
    checkOwner(saved);
    verify(saved);
    const buf = seal(JSON.stringify(saved));
    // Flush before the first window mutation. A partial write never qualifies
    // as a pose and a second preset cannot overwrite an existing journal.
    const tmp = filename + '.tmp';
    const fd = fs.openSync(tmp, 'w', 0o600);
    try { fs.writeFileSync(fd, buf); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    fs.renameSync(tmp, filename);
  }
  async function restore() {
    if (!pending()) return;
    const saved = read();
    // The native backup independently checks the original HWND, PID and
    // process creation time. Window recovery must work even if API is offline.
    await resetWindow();
    verify(saved);
    await withApi(async ask => {
      const check = async () => {
        const model = parse(await ask('CurrentModelRequest'));
        if (model.id !== saved.id) throw Error('角色已切換，請切回原角色並還原視窗。');
        return model.position;
      };
      // Unity can settle several frames after Windows reports the new size.
      await pause(350);
      let current = await check();
      for (let i = 0; i < 3; i++) {
        if (!same(current, saved.position)) {
          verify(saved);
          await ask('MoveModelRequest', { timeInSeconds: 0, valuesAreRelativeToModel: false, ...saved.position,
            ...(current.rotation === saved.position.rotation ? { rotation: undefined } : {}) });
        }
        await pause(360);
        current = await check();
        if (same(current, saved.position)) return;
      }
      throw Error('角色構圖尚未還原，請保持 VTS 開啟並重試。');
    });
    fs.unlinkSync(filename);
  }
  // Never expose a move operation to a renderer. A journal must exist
  // before any framing adjustment and the target must still be the same.
  async function withModel(run) {
    const saved = read();
    verify(saved);
    return withApi(async ask => {
      async function check() {
        const current = parse(await ask('CurrentModelRequest'));
        if (current.id !== saved.id) throw Error('模型已切換，已停止全身取景。');
        return current.position;
      }
      const first = await check();
      // The window could restart while the new API socket authenticates,
      // including loading the same model ID. Recheck the journal owner
      // once on this connected socket before granting any framing moves.
      verify(saved);
      return run(first, async ({ positionX, positionY, size }, beforeSend) => {
        if (![positionX,positionY,size].every(Number.isFinite) || Math.abs(positionX)>3 ||
            Math.abs(positionY)>3 || Math.abs(size)>100) throw Error('取景範圍無效。');
        await check();
        beforeSend();
        await ask('MoveModelRequest', { positionX, positionY, size, timeInSeconds: 0, valuesAreRelativeToModel: false });
      });
    });
  }
  function isStale() {
    if (!pending()) return false;
    try {
      const saved = read();
      if (!saved.id || !valid(saved.position)) return true;
      try { return instance() !== saved.instance; } catch { return false; }
    } catch { return true; }
  }
  function discard() {
    if (pending()) fs.unlinkSync(filename);
  }
  return { pending, isStale, owner, capture, restore, discard, withModel };
}
function desktop(app, safeStorage) {
  const quality = require('../spout/quality.cjs');
  const { stateDir } = require('../spout/paths.cjs');
  const { connect, identity, settings } = require('./role-stability.cjs');
  return create({
    filename: path.join(stateDir, 'placement-v1.enc'),
    seal: text => safeStorage.encryptString(text),
    unseal: buf => safeStorage.decryptString(buf),
    instance: quality.identity,
    canBegin: () => !quality.hasBackup(),
    async withApi(fn) {
      const token = settings(app, safeStorage).readToken();
      if (!token) throw Error('請先授權 VTS 角色穩定，以便保留原構圖。');
      const api = connect();
      try {
        await api.ready;
        const res = await api.ask('AuthenticationRequest', { ...identity, authenticationToken: token });
        if (!res.authenticated) throw Error('請先授權 VTS 角色穩定，以便保留原構圖。');
        return await fn(api.ask);
      } finally { api.close(); }
    },
    async resetWindow() {
      // A worker can finish its native resize shortly after the GPU exits.
      // Wait for its single-instance lock instead of dropping recovery.
      for (let i = 0; i < 16; i++) {
        try {
          quality.identity();
          if (quality.hasBackup()) quality.restore(true);
          return;
        } catch (err) {
          if (i === 15) throw err;
          await wait(230);
        }
      }
    },
  });
}
module.exports = { create, desktop };
