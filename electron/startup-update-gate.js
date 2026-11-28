'use strict';

const { REMIND_THREE_DAYS, recordUpdateReminder } = require('./update-reminder');

// The update decision belongs to one Electron main-process lifetime.  It is
// deliberately not a renderer feature, timer, or HTTP API: once the panel is
// reachable, this gate has already locked and cannot be opened again.
const PHASES = Object.freeze({
  BOOT: 'BOOT',
  CHECKING: 'CHECKING',
  OPTIONAL_PROMPT: 'OPTIONAL_PROMPT',
  REQUIRED_GATE: 'REQUIRED_GATE',
  PREPARING: 'PREPARING',
  EXIT_FOR_UPDATER: 'EXIT_FOR_UPDATER',
  EXIT_FOR_INSTALLER_OR_UPDATER: 'EXIT_FOR_INSTALLER_OR_UPDATER',
  RUNNING_LOCKED: 'RUNNING_LOCKED',
});

const ACTIONS = Object.freeze({
  CHECK: 'check',
  DEFER: 'defer',
  ACCEPT_INCREMENTAL: 'accept-incremental',
  OPEN_REQUIRED_INSTALLER: 'open-required-installer',
});

function cloneSession(session) {
  return Object.freeze({
    phase: session.phase,
    checkedAt: session.checkedAt,
    planId: session.planId,
    decision: session.decision,
    lockedAt: session.lockedAt,
  });
}

function isPlan(value) {
  return !!value
    && typeof value === 'object'
    && typeof value.planId === 'string'
    && /^[a-zA-Z0-9._-]{8,128}$/.test(value.planId)
    && typeof value.targetVersion === 'string'
    && /^[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?$/.test(value.targetVersion)
    && (value.urgency === 'optional' || value.urgency === 'required')
    && (value.delivery === 'incremental' || value.delivery === 'installer');
}

function isDeferred(deferStore, targetVersion, nowMs) {
  if (!deferStore || typeof deferStore.getDeferUntil !== 'function') return false;
  const until = deferStore.getDeferUntil(targetVersion);
  return Number.isFinite(until) && until > nowMs;
}

function createStartupUpdateGate({
  request,
  promptOptional = async () => 'defer',
  promptRequired = async () => 'exit',
  onRequiredFailure = async () => {},
  onRequiredSafetyHold = async () => {},
  onFullInstallerRequired = async () => {},
  allowApply = async () => true,
  deferStore = null,
  now = () => Date.now(),
} = {}) {
  if (typeof request !== 'function') throw new TypeError('createStartupUpdateGate requires a private request function');
  if (typeof promptOptional !== 'function' || typeof promptRequired !== 'function') {
    throw new TypeError('startup update prompts must be functions');
  }

  const session = {
    phase: PHASES.BOOT,
    checkedAt: null,
    planId: null,
    decision: null,
    lockedAt: null,
  };
  let acceptedPlan = null;

  function snapshot() {
    return cloneSession(session);
  }

  function lock(decision) {
    if (session.phase === PHASES.RUNNING_LOCKED) return snapshot();
    if (session.phase === PHASES.EXIT_FOR_UPDATER || session.phase === PHASES.EXIT_FOR_INSTALLER_OR_UPDATER) {
      return snapshot();
    }
    session.phase = PHASES.RUNNING_LOCKED;
    session.decision = decision;
    session.lockedAt = new Date(now()).toISOString();
    return snapshot();
  }

  async function requestAction(action, phase, planId = null) {
    return request({ action, phase, planId });
  }

  async function defer(plan, choice) {
    try {
      const response = await requestAction(ACTIONS.DEFER, PHASES.OPTIONAL_PROMPT, plan.planId);
      if (!response?.ok) return lock('defer-rejected');
    } catch (_) {
      return lock('defer-failed');
    }
    recordUpdateReminder({ choice, targetVersion: plan.targetVersion, deferStore, nowMs: now() });
    return lock(choice === REMIND_THREE_DAYS ? 'remind-three-days' : 'deferred');
  }

  async function decideOptional(plan) {
    session.phase = PHASES.OPTIONAL_PROMPT;
    let choice = 'defer';
    try { choice = await promptOptional(plan); } catch (_) { choice = 'defer'; }
    if (choice !== 'accept') return defer(plan, choice);

    session.phase = PHASES.PREPARING;
    try {
      const response = await requestAction(ACTIONS.ACCEPT_INCREMENTAL, PHASES.OPTIONAL_PROMPT, plan.planId);
      if (response?.code === 'FULL_INSTALLER_REQUIRED') {
        await onFullInstallerRequired();
        return lock('full-installer-required');
      }
      if (!response?.ok) return lock('accept-rejected');
      acceptedPlan = plan;
      session.phase = PHASES.EXIT_FOR_UPDATER;
      session.decision = 'accepted-optional';
      return snapshot();
    } catch (_) {
      return lock('accept-failed');
    }
  }

  async function holdRequiredUpdate(plan) {
    try { await onRequiredSafetyHold(plan); } catch (_) { /* The verified policy still requires exit. */ }
    session.phase = PHASES.EXIT_FOR_INSTALLER_OR_UPDATER;
    session.decision = 'required-live-safety-held';
    return snapshot();
  }

  async function decideRequired(plan) {
    session.phase = PHASES.REQUIRED_GATE;
    let choice = 'exit';
    try { choice = await promptRequired(plan); } catch (_) { choice = 'exit'; }
    if (choice !== 'open') {
      session.phase = PHASES.EXIT_FOR_INSTALLER_OR_UPDATER;
      session.decision = 'required-exit';
      return snapshot();
    }
    const action = plan.delivery === 'installer' ? ACTIONS.OPEN_REQUIRED_INSTALLER : ACTIONS.ACCEPT_INCREMENTAL;
    try {
      const response = await requestAction(action, PHASES.REQUIRED_GATE, plan.planId);
      if (response?.code === 'LIVE_SAFETY_LOCKED') return holdRequiredUpdate(plan);
      if (response?.code === 'FULL_INSTALLER_REQUIRED') {
        await onFullInstallerRequired({ required: true });
        session.phase = PHASES.EXIT_FOR_INSTALLER_OR_UPDATER;
        session.decision = 'full-installer-required';
        return snapshot();
      }
      if (!response?.ok) throw new Error(response?.error || 'required update preparation failed');
      acceptedPlan = plan;
      session.phase = PHASES.EXIT_FOR_INSTALLER_OR_UPDATER;
      session.decision = plan.delivery === 'installer' ? 'required-installer-opened' : 'accepted-required';
      return snapshot();
    } catch (error) {
      // A verified mandatory plan cannot become optional because its download
      // failed. Offer recovery, then exit without exposing the running panel.
      try { await onRequiredFailure(plan, error); } catch (_) { /* still exit */ }
      session.phase = PHASES.EXIT_FOR_INSTALLER_OR_UPDATER;
      session.decision = 'required-action-failed';
      return snapshot();
    }
  }

  async function run({ eligible = true } = {}) {
    if (session.phase !== PHASES.BOOT) return snapshot();
    if (!eligible) return lock('ineligible');

    session.phase = PHASES.CHECKING;
    let response;
    try {
      response = await requestAction(ACTIONS.CHECK, PHASES.BOOT);
    } catch (_) {
      return lock('check-failed');
    }
    session.checkedAt = new Date(now()).toISOString();
    if (!response?.ok || response.kind === 'none') return lock(response?.ok ? 'no-update' : 'check-rejected');
    if (response.kind !== 'plan' || !isPlan(response.plan)) return lock('invalid-plan');

    const plan = response.plan;
    session.planId = plan.planId;
    if (plan.urgency === 'optional') {
      if (plan.delivery !== 'incremental') return lock('optional-delivery-rejected');
      if (isDeferred(deferStore, plan.targetVersion, now())) return lock('deferred-target');
    }
    if (!await allowApply(plan)) {
      if (plan.urgency === 'optional') return lock('live-safety-held');
      return holdRequiredUpdate(plan);
    }
    return plan.urgency === 'optional' ? decideOptional(plan) : decideRequired(plan);
  }

  function getAcceptedPlan() {
    if (!acceptedPlan || ![PHASES.EXIT_FOR_UPDATER, PHASES.EXIT_FOR_INSTALLER_OR_UPDATER].includes(session.phase)) return null;
    return Object.freeze({ ...acceptedPlan, artifact: acceptedPlan.artifact ? { ...acceptedPlan.artifact } : null, installer: acceptedPlan.installer ? { ...acceptedPlan.installer } : null });
  }

  return Object.freeze({ run, lock, getSession: snapshot, getAcceptedPlan });
}

module.exports = { ACTIONS, PHASES, createStartupUpdateGate, isPlan };
