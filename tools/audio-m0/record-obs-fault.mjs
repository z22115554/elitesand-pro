// SPDX-License-Identifier: MPL-2.0
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { arch, cpus, release, totalmem } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';

const readOnlyRequests = new Set(['GetStreamStatus', 'GetRecordStatus', 'GetVersion', 'GetStats']);
const routeNames = ['desktop', 'application', 'second-output', 'hardware-loopback'];
const attestation = 'PRIVATE OFFLINE SYNTHETIC';
const timeoutMs = 3_000;

export const cases = Object.freeze({
  'steady-playback': 'Maintain both synthetic tracks. Verify intentional mute in a separate run with explicit markers.',
  'renderer-kill': 'End only the verified disposable EP panel renderer.',
  'renderer-hang': 'Simulate a bounded stall in the disposable EP panel renderer, then release it.',
  'renderer-reload': 'Reload only the disposable EP panel once.',
  'main-kill': 'End only the verified disposable EP main process. Leave OBS running.',
  'server-kill': 'End only the verified disposable EP server utility process.',
  minimized: 'Minimize the panel for a measured interval, then restore it.',
  'fully-occluded': 'Completely cover the panel for a measured interval, then uncover it.',
  'dual-output': 'Manually select the preverified second output in disposable EP.',
  'practice-mic': 'Manually open and close practice input on its confirmed synthetic source.',
  'device-event': 'Create the documented event on the dedicated test endpoint, then restore it.',
  'format-event': 'Change the format of the dedicated test endpoint only, then restore it.',
  'ai-obs-vts-spout': 'Run the preinstalled local separation model with private OBS/VTS/Spout.',
  'ep-restart': 'Close and reopen the disposable EP instance. Leave OBS running.',
  'obs-restart-before': 'Capture the pre-restart control. Restart OBS only between runs.',
  'obs-restart-after': 'Capture the post-restart segment and inspect source reattachment.',
  'source-reselect': 'Reselect only the documented accompaniment source in the test scene.',
  'duplicate-capture': 'Check the isolated scene for duplicate accompaniment capture.',
  'eight-hour-drift': 'Mark a drift checkpoint in an uninterrupted private recording. Keep a separate log for the full eight-hour run.',
  'lyrics-practice-regression': 'Record the paired flash and click, then check known pitch, seek, rate, Key and stem alignment.',
});

function digest(value) {
  return createHash('sha256').update(value, 'utf8').digest('base64');
}

export class ObsReadOnly {
  constructor(port, createSocket = (url) => new WebSocket(url)) {
    if (!Number.isInteger(port) || port < 1 || port > 65_535) {
      throw new Error('Invalid OBS WebSocket port.');
    }

    this.socket = createSocket(`ws://127.0.0.1:${port}`);
    this.socket.addEventListener('message', ({ data }) => this.receive(data));
    this.socket.addEventListener('error', () => this.disconnect('OBS WebSocket error.'));
    this.socket.addEventListener('close', () => this.disconnect('OBS WebSocket closed.'));
  }

  disconnect(reason) {
    this.failure = new Error(reason);
    this.pending?.finish(this.failure);
    this.socket.close();
  }

  receive(raw) {
    if (typeof raw !== 'string' || raw.length > 64_000) {
      this.disconnect('Invalid OBS WebSocket response.');
      return;
    }
    let packet;
    try {
      packet = JSON.parse(raw);
    } catch {
      this.disconnect('Invalid OBS WebSocket JSON.');
      return;
    }
    if (!this.pending || packet?.op !== this.pending.op) return;
    this.pending.finish(null, packet.d);
  }

  exchange(op, packet) {
    if (this.failure) return Promise.reject(this.failure);
    if (this.pending) return Promise.reject(new Error('Concurrent OBS request.'));

    return new Promise((resolveResponse, reject) => {
      const finish = (error, data) => {
        clearTimeout(timer);
        this.pending = null;
        if (error) reject(error);
        else resolveResponse(data);
      };
      const timer = setTimeout(() => this.disconnect('OBS WebSocket timed out.'), timeoutMs);
      this.pending = { op, finish };
      if (!packet) return;
      try {
        this.socket.send(JSON.stringify(packet));
      } catch {
        this.disconnect('Could not send OBS WebSocket request.');
      }
    });
  }

  async identify(password) {
    const hello = await this.exchange(0);
    if (!Number.isInteger(hello?.rpcVersion) || hello.rpcVersion < 1) {
      throw new Error('OBS WebSocket RPC version is unsupported.');
    }
    const { authentication } = hello;
    if (typeof authentication?.salt !== 'string'
      || typeof authentication?.challenge !== 'string' || !password) {
      throw new Error('An authenticated OBS WebSocket v5 connection is required.');
    }
    const identified = await this.exchange(2, {
      op: 1,
      d: {
        rpcVersion: 1,
        eventSubscriptions: 0,
        authentication: digest(digest(password + authentication.salt) + authentication.challenge),
      },
    });
    if (identified?.negotiatedRpcVersion !== 1) throw new Error('OBS RPC negotiation failed.');
  }

  async request(requestType) {
    if (!readOnlyRequests.has(requestType)) throw new Error('OBS request is outside the read-only allowlist.');
    const requestId = randomUUID();
    const reply = await this.exchange(7, { op: 6, d: { requestType, requestId } });
    if (reply?.requestId !== requestId || reply?.requestType !== requestType
      || reply?.requestStatus?.result !== true || !reply?.responseData
      || typeof reply.responseData !== 'object') {
      throw new Error(`OBS ${requestType} did not return a valid success response.`);
    }
    return reply.responseData;
  }

  close() {
    this.socket.close();
  }
}

export async function verifyPrivateRecording(obs) {
  const before = performance.now();
  const stream = await obs.request('GetStreamStatus');
  if (stream.outputActive !== false || stream.outputReconnecting !== false) {
    throw new Error('OBS streaming or reconnecting state is active or unknown. Stop testing.');
  }
  const record = await obs.request('GetRecordStatus');
  if (record.outputActive !== true || record.outputPaused !== false
    || !Number.isFinite(record.outputDuration) || record.outputDuration < 0) {
    throw new Error('An active, unpaused local OBS recording could not be verified. Stop testing.');
  }
  return {
    obs_recording_elapsed_ms: record.outputDuration,
    obs_status_roundtrip_ms: Math.round(performance.now() - before),
  };
}

const metadataFields = {
  ep_version: (value) => typeof value === 'string' && /^[\w.+-]{1,40}$/.test(value),
  ep_commit: (value) => typeof value === 'string' && /^[0-9a-f]{40}$/.test(value) && value !== '0'.repeat(40),
  build_type: (value) => ['dev-checkout', 'package'].includes(value),
  mic_endpoint_alias: isAlias,
  program_endpoint_alias: isAlias,
  monitor_endpoint_alias: isAlias,
  shared_mode: (value) => typeof value === 'boolean',
  gpu_model: isLabel,
  gpu_driver: isLabel,
  mic_backend_sample_rate_hz: isMeasurement,
  program_backend_sample_rate_hz: isMeasurement,
  monitor_backend_sample_rate_hz: isMeasurement,
  mic_backend_period_frames: isMeasurement,
  program_backend_period_frames: isMeasurement,
  monitor_backend_period_frames: isMeasurement,
  backend_measurement_method: isLabel,
  ai_backend: (value) => ['off', 'CUDA', 'WebGPU', 'CPU'].includes(value),
  vts_version: isLabel,
  spout_enabled: (value) => typeof value === 'boolean',
  condition_alias: isAlias,
};

function isAlias(value) {
  return typeof value === 'string' && /^[a-z0-9_-]{1,24}$/i.test(value);
}

function isLabel(value) {
  return typeof value === 'string' && /^[\p{L}\p{N} ()._+-]{1,80}$/u.test(value);
}

function isMeasurement(value) {
  return Number.isInteger(value) && value > 0 && value <= 768_000;
}

export function readMetadata(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Expected a metadata object.');
  for (const key of Object.keys(input)) {
    if (!Object.hasOwn(metadataFields, key)) throw new Error('Unexpected metadata field.');
  }
  const metadata = {};
  for (const [key, validate] of Object.entries(metadataFields)) {
    const value = input[key] ?? null;
    if (value !== null && !validate(value)) throw new Error(`Invalid metadata field: ${key}.`);
    metadata[key] = value;
  }
  for (const required of ['ep_version', 'ep_commit', 'build_type', 'mic_endpoint_alias', 'program_endpoint_alias']) {
    if (!metadata[required]) throw new Error(`Required metadata is missing: ${required}.`);
  }
  if (metadata.shared_mode !== true) throw new Error('Confirm shared audio mode before running this tool.');
  const backendValues = Object.keys(metadata).filter((key) => /_backend_(period|sample_rate)/.test(key));
  if (backendValues.some((key) => metadata[key] !== null) && !metadata.backend_measurement_method) {
    throw new Error('Backend observations require a measurement method. Leave unknown values null.');
  }
  return metadata;
}

async function sampleStats(obs) {
  const stats = await obs.request('GetStats');
  const fields = ['cpuUsage', 'memoryUsage', 'activeFps', 'averageFrameRenderTime', 'renderSkippedFrames',
    'renderTotalFrames', 'outputSkippedFrames', 'outputTotalFrames'];
  return Object.fromEntries(fields.map((field) => [field, Number.isFinite(stats[field]) ? stats[field] : null]));
}

export async function guardedPrompt(obs, ask, {
  message, expected, windowMs, onArmed = () => {}, onAnswered = () => {},
}) {
  const controller = new AbortController();
  const before = await verifyPrivateRecording(obs);
  let lastDuration = before.obs_recording_elapsed_ms;
  function checkTimeline(status) {
    if (status.obs_recording_elapsed_ms < lastDuration) throw new Error('OBS recording timeline reset. Stop testing.');
    lastDuration = status.obs_recording_elapsed_ms;
    return status;
  }
  const expires = setTimeout(() => controller.abort(new Error('Action window expired. Stop testing.')), windowMs);
  let watchFailure;
  const watch = (async () => {
    while (!controller.signal.aborted) {
      try {
        await delay(500, undefined, { signal: controller.signal });
      } catch {
        return;
      }
      try {
        checkTimeline(await verifyPrivateRecording(obs));
      } catch (error) {
        watchFailure = error;
        controller.abort(error);
        return;
      }
    }
  })();
  try {
    onArmed(before);
    const answer = await ask(message, { signal: controller.signal });
    controller.signal.throwIfAborted();
    if (answer.trim() !== expected) throw new Error('Operator did not confirm the expected step.');
    onAnswered();
  } catch (error) {
    throw controller.signal.reason ?? error;
  } finally {
    clearTimeout(expires);
    if (!controller.signal.aborted) controller.abort();
    await watch;
  }
  if (watchFailure) throw watchFailure;
  return checkTimeline(await verifyPrivateRecording(obs));
}

function options(args) {
  const { values } = parseArgs({ args, options: {
    help: { type: 'boolean' }, case: { type: 'string' }, route: { type: 'string' },
    metadata: { type: 'string' }, output: { type: 'string' }, 'obs-port': { type: 'string', default: '4455' },
    'window-seconds': { type: 'string', default: '45' },
  } });
  if (values.help) return values;
  if (!Object.hasOwn(cases, values.case) || !routeNames.includes(values.route)
    || !values.output || !values.metadata) throw new Error('Use --help for the required arguments.');
  const seconds = Number(values['window-seconds']);
  if (!Number.isInteger(seconds) || seconds < 5 || seconds > 120) {
    throw new Error('Action window must be 5 to 120 seconds.');
  }
  values.windowMs = 1_000 * seconds;
  return values;
}

async function main(args) {
  const opts = options(args);
  if (opts.help) {
    console.log('node tools/audio-m0/record-obs-fault.mjs --case CASE --route ROUTE --metadata FILE --output NEW_DIR');
    console.log(`Cases: ${Object.keys(cases).join(', ')}`);
    console.log(`Routes: ${routeNames.join(', ')}`);
    console.log('Optional: --obs-port 4455 --window-seconds 45');
    return;
  }
  if (process.platform !== 'win32' || !process.stdin.isTTY) {
    throw new Error('The real runner requires Windows and an interactive terminal.');
  }
  if (typeof WebSocket !== 'function') throw new Error('Use Node.js 22 or later.');
  const password = process.env.ELITESAND_M0_OBS_PASSWORD;
  delete process.env.ELITESAND_M0_OBS_PASSWORD;
  if (!password) throw new Error('Set ELITESAND_M0_OBS_PASSWORD with the private OBS profile password.');
  const metadata = readMetadata(JSON.parse(readFileSync(opts.metadata, 'utf8').replace(/^\uFEFF/, '')));
  const target = resolve(opts.output);
  mkdirSync(target);
  const started = performance.now();
  const report = {
    schema_version: 1,
    case: opts.case,
    route: opts.route,
    status: 'BLOCKED',
    device_and_build: metadata,
    machine: { os_release: release(), architecture: arch(), cpu: cpus()[0]?.model ?? null,
      logical_cpus: cpus().length, ram_bytes: totalmem(), node: process.version },
    recording: { expected_basename: 'recording.mkv', attached: false, clock: 'OBS status, not sample aligned' },
    events: [],
  };

  function persist() {
    const temporary = join(target, 'run.json.tmp');
    writeFileSync(temporary, `${JSON.stringify(report, null, 2)}\n`);
    renameSync(temporary, join(target, 'run.json'));
  }
  function event(kind, other = {}) {
    report.events.push({ kind, case: opts.case, utc: new Date().toISOString(),
      elapsed_ms: Math.round(performance.now() - started), ...other });
    persist();
  }

  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  const ask = terminal.question.bind(terminal);
  let obs;
  try {
    event('setup');
    console.log('Use a separate offline OBS profile with no broadcast, synthetic tracks only, and a disposable EP profile.');
    if ((await ask(`Confirm with ${attestation}: `)).trim() !== attestation) {
      throw new Error('Private offline test conditions were not confirmed.');
    }
    report.operator_attested_private_offline_synthetic = true;
    obs = new ObsReadOnly(Number(opts['obs-port']));
    await obs.identify(password);
    const version = await obs.request('GetVersion');
    if (version.platform !== 'windows') throw new Error('OBS must confirm a local Windows instance.');
    report.obs = { studio_version: isLabel(version.obsVersion) ? version.obsVersion : null,
      websocket_version: isLabel(version.obsWebSocketVersion) ? version.obsWebSocketVersion : null };
    event('preflight-verified', await verifyPrivateRecording(obs));
    report.stats_before = await sampleStats(obs);

    console.log(`Case ${opts.case}. ${cases[opts.case]}`);
    const baseline = await guardedPrompt(obs, ask, {
      message: 'When both synthetic tracks have run steadily for at least 10 seconds, type arm: ',
      expected: 'arm', windowMs: opts.windowMs,
    });
    event('baseline-confirmed', baseline);
    const actionEnd = await guardedPrompt(obs, ask, {
      message: 'Perform the isolated case action now and type done immediately after it: ',
      expected: 'done', windowMs: opts.windowMs,
      onArmed: (snapshot) => event('action-window-opened', snapshot),
      onAnswered: () => event('operator-action-completed'),
    });
    event('post-action-recording-verified', actionEnd);
    const recovery = await guardedPrompt(obs, ask, {
      message: 'Observe recovery. If the procedure calls for resume, do it manually. Type observed after documenting the result, even when recovery did not occur: ',
      expected: 'observed', windowMs: opts.windowMs,
      onArmed: (snapshot) => event('observation-window-opened', snapshot),
    });
    event('observation-ended', recovery);
    report.stats_after = await sampleStats(obs);
    report.status = 'CAPTURED_UNVERIFIED';
    event('awaiting-recording-analysis', await verifyPrivateRecording(obs));
    console.log(`Stop OBS recording manually. Preserve the recording as recording.mkv alongside ${join(target, 'run.json')}.`);
  } catch (error) {
    report.status = 'BLOCKED';
    event('blocked', { reason: error instanceof Error ? error.message : 'Unknown error.' });
    throw error;
  } finally {
    obs?.close();
    terminal.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
