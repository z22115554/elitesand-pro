'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Reward = require('../public/js/twitch-reward-settings');
const Request = require('../public/js/twitch-request-settings');
const Reply = require('../public/js/twitch-reply-settings');

const root = path.join(__dirname, '..');
const raw = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const ui = raw((process.env.ELITESAND_TWITCH_BASE ? 'main/' : '') + 'public/js/app-twitch.js');
const handler = raw((process.env.ELITESAND_TWITCH_BASE ? 'main/' : '') + 'server/routes/handlers/twitch.js');
const event = 'twitch:reward-settings:update';

function fixture() {
  const methods = { exports: {} }, router = { exports: {} }, hooks = {};
  const log = [], helix = [], saved = [], toast = [], sent = [], pushes = [];
  let disk = { ok: true }, remote = { ok: true, status: 200 };
  const playState = {};
  const elements = new Map();
  const el = (id) => {
    if (!elements.has(id)) elements.set(id, {});
    return elements.get(id);
  };
  const clone = (value) => JSON.parse(JSON.stringify(value));
  vm.runInNewContext(raw('server/services/twitch-service/settlement.js'), {
    module: methods, require: () => ({ TwitchRewardSettings: Reward, managedRewardBody: () => ({}) }),
  });
  const service = {
    ...methods.exports, auth: { userId: 'fixture' }, requireRedemptionAuthorization: async () => {},
    async helix(url, { method }) {
      helix.push({ url, method });
      return { ...remote, json: async () => ({ data: [{ id: 'fixture-reward' }] }) };
    },
    status: () => ({ authorized: true }),
  };
  vm.runInNewContext(handler, {
    module: router, require(dep) {
      if (dep.endsWith('twitch-reward-settings')) return Reward;
      if (dep.endsWith('twitch-reply-settings')) return Reply;
      if (dep.endsWith('twitch-request-settings')) return Request;
      return { createLogger: () => ({ warn: text => log.push(text) }) };
    },
  });
  const start = ui.indexOf('  function mergeRewardSettingsFromServer(');
  const end = ui.indexOf('  function replyDefinition(', start);
  const panel = vm.runInNewContext('let rewardSaved = TwitchRewardSettings.getDefaults();\nlet rewardDraft = clone(rewardSaved);\nlet lastRuntimeStatus;\n' +
    ui.slice(start, end) + '\n({ mergeRewardSettingsFromServer, draft: () => rewardDraft, save: () => saveRewardSettings(rewardDraft, "Saved") });', {
    TwitchRewardSettings: Reward, clone, dirty: { reward: true }, el, t: key => key,
    applyRewardFields() {}, updateMainStatus() {}, validateRewardForm() {}, setDirty() {}, setLastRuntimeStatus() {}, applyRewardRuntimeStatus() {},
    AppShared: { showToast: (...args) => toast.push(args) },
    SocketClient: { sendWithCallback(name, params, cb) { sent.push({ name, params, cb }); } },
  });
  router.exports({ emit(kind, settings) {
    assert.equal(kind, event);
    pushes.push(clone(settings));
    panel.mergeRewardSettingsFromServer(clone(settings));
  } }, { clientType: 'controller', on: (name, cb) => { hooks[name] = cb; } }, {
    playState, persistState: cb => { saved.push(clone(playState.twitchRewardSettings)); cb(disk); },
  }, { getTwitchService: () => service });
  async function apply({ editAfterSend } = {}) {
    const { name, params, cb } = sent.at(-1);
    if (editAfterSend) panel.draft().title = editAfterSend;
    let result;
    await hooks[name](params, value => { result = clone(value); cb(value); });
    return result;
  }
  return { panel, apply, playState, service, log, helix, saved, sent, toast, pushes,
    setDisk: v => { disk = v; }, setRemote: v => { remote = v; },
    message: () => el('twitch-reward-save-status').textContent, error: () => el('twitch-reward-form-error').textContent,
  };
}

test('首次遠端建立後落盤失敗：保留已套用 ID 與未送出的表單文字，再次手動存是 PATCH', async () => {
  const f = fixture();
  f.panel.draft().enabled = true;
  f.setDisk({ ok: false, error: 'private local path' });
  f.panel.save();
  const ack = await f.apply({ editAfterSend: 'still editing' });
  assert.equal(f.helix[0].method, 'POST');
  assert.equal(f.playState.twitchRewardSettings.rewardId, 'fixture-reward');
  assert.equal(f.service.rewardSettings.rewardId, 'fixture-reward');
  assert.equal(f.panel.draft().rewardId, 'fixture-reward');
  assert.equal(f.panel.draft().title, 'still editing');
  assert.equal(ack.ok, false);
  assert.equal(ack.code, 'TWITCH_REWARD_LOCAL_SAVE_FAILED');
  assert.equal(ack.remoteApplied, true);
  assert.ok(!JSON.stringify(ack).includes('private local path'));
  assert.equal(f.error(), 'twitch.reward.remoteAppliedNotSaved');
  assert.equal(f.message(), f.error());
  assert.equal(f.toast.length, 0);
  assert.match(f.log[0], /^TWITCH_REWARD_LOCAL_SAVE_FAILED/);
  assert.equal(f.sent.length, 1);
  f.setDisk({ ok: true }); f.panel.save(); await f.apply();
  assert.deepEqual(f.helix.map(x => x.method), ['POST', 'PATCH']);
  assert.match(f.helix[1].url, /&id=fixture-reward$/);
  assert.equal(f.message(), 'Saved');
});

test('無獎勵的本機操作落盤失敗和 Twitch 明確拒絕分開；沒有多發請求', async () => {
  const local = fixture();
  local.setDisk({ ok: false }); local.panel.save();
  const ack = await local.apply();
  assert.equal(ack.remoteApplied, false);
  assert.equal(local.message(), 'twitch.reward.runtimeAppliedNotSaved');
  assert.equal(local.helix.length, 0);
  assert.equal(local.saved.length, 1);
  const remote = fixture();
  remote.setRemote({ ok: false, status: 403 });
  remote.panel.draft().enabled = true; remote.panel.save();
  const denied = await remote.apply();
  assert.equal(denied.ok, false);
  assert.equal(remote.message(), 'twitch.reward.syncUnconfirmed');
  assert.match(remote.error(), /尚未開放忠誠點數/);
  assert.equal(remote.saved.length, 0);
  assert.equal(remote.pushes.length, 0);
  assert.equal(remote.helix.length, 1);
});

test('等待確認逾時不說已回滾，明確斷線才說未送出；已管理獎勵仍能停用', async () => {
  const f = fixture();
  f.panel.save(); f.sent.at(-1).cb(null, { code: 'TIMEOUT' });
  assert.equal(f.message(), 'twitch.reward.syncUnconfirmed');
  assert.equal(f.sent.length, 1);
  f.panel.save(); f.sent.at(-1).cb(null, { code: 'DISCONNECTED' });
  assert.equal(f.message(), 'twitch.reward.notSent');
  f.panel.mergeRewardSettingsFromServer({ ...Reward.getDefaults(), rewardId: 'fixture-reward', enabled: true });
  assert.equal(f.panel.draft().enabled, false);
  f.panel.save(); const ack = await f.apply();
  assert.equal(ack.ok, true);
  assert.equal(f.playState.twitchRewardSettings.enabled, false);
  assert.deepEqual(f.helix.map(x => x.method), ['PATCH']);
});
