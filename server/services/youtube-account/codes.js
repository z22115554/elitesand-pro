'use strict';

// Stable result codes. The UI maps these to strings; never show raw errors.
const CODES = Object.freeze({
  SIGNED_IN: 'signed-in',
  SIGNED_OUT: 'signed-out',
  CANCELLED: 'cancelled',
  TIMED_OUT: 'timed-out',
  BROWSER_MISSING: 'browser-missing',
  BROWSER_FAILED_TO_START: 'browser-failed-to-start',
  PROTOCOL_ERROR: 'protocol-error',
  IN_PROGRESS: 'in-progress',
  STORAGE_FAILED: 'storage-failed',
  // Stored session exists but cannot be used (encrypted with no decryptor,
  // decrypt failure, or file permissions wider than the current user).
  STORAGE_LOCKED: 'storage-locked',
  STORAGE_INSECURE: 'storage-insecure',
  SESSION_EXPIRED: 'session-expired',
  SIGN_OUT_INCOMPLETE: 'sign-out-incomplete',
  NETWORK_ERROR: 'network-error',
  RATE_LIMITED: 'rate-limited',
  SERVICE_UNAVAILABLE: 'service-unavailable',
  UNEXPECTED_RESPONSE: 'unexpected-response',
  COOLING_DOWN: 'cooling-down',
  INTERNAL_ERROR: 'internal-error',
});

module.exports = { CODES };
