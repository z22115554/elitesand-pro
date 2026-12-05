'use strict';

/**
 * Minimal DevTools-protocol client over the `ws` package (already installed
 * as a dependency of socket.io). Only browser-level commands are used; no page
 * is attached to and no script runs inside Google's sign-in page.
 *
 * Errors carry only a stable code and the method name. Protocol payloads are
 * never put into error messages, because a cookie query reply holds secrets.
 */

const WebSocket = require('ws');

function protocolError(reason, method) {
  return Object.assign(new Error(`DevTools protocol ${reason}${method ? ` (${method})` : ''}`), { code: 'protocol-error', reason });
}

function connectCdp(wsUrl, { connectTimeoutMs = 5000, commandTimeoutMs = 10000, WebSocketImpl = WebSocket } = {}) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let nextId = 1;
    const pending = new Map();
    const closeListeners = new Set();
    let closed = false;
    let socket;
    try {
      socket = new WebSocketImpl(wsUrl, {
        handshakeTimeout: connectTimeoutMs,
        perMessageDeflate: false,
        followRedirects: false,
        maxPayload: 64 * 1024 * 1024,
      });
    } catch (_) {
      reject(protocolError('connect-failed'));
      return;
    }

    const failAll = (reason) => {
      for (const entry of pending.values()) { clearTimeout(entry.timer); entry.reject(protocolError(reason, entry.method)); }
      pending.clear();
    };

    socket.on('open', () => {
      settled = true;
      resolve(client);
    });
    socket.on('error', () => {
      if (!settled) { settled = true; reject(protocolError('connect-failed')); }
    });
    socket.on('close', () => {
      closed = true;
      failAll('closed');
      if (!settled) { settled = true; reject(protocolError('connect-failed')); }
      for (const listener of closeListeners) { try { listener(); } catch (_) { /* isolate */ } }
    });
    socket.on('message', (data) => {
      let message;
      try { message = JSON.parse(String(data)); } catch (_) { return; }
      if (!message || typeof message !== 'object' || typeof message.id !== 'number') return; // events are ignored
      const entry = pending.get(message.id);
      if (!entry) return;
      pending.delete(message.id);
      clearTimeout(entry.timer);
      if (message.error) entry.reject(protocolError('command-failed', entry.method));
      else entry.resolve(message.result && typeof message.result === 'object' ? message.result : {});
    });

    const client = {
      send(method, params = {}, { timeoutMs = commandTimeoutMs } = {}) {
        if (closed || socket.readyState !== WebSocket.OPEN) return Promise.reject(protocolError('closed', method));
        const id = nextId++;
        return new Promise((res, rej) => {
          const timer = setTimeout(() => { pending.delete(id); rej(protocolError('timeout', method)); }, timeoutMs);
          pending.set(id, { resolve: res, reject: rej, timer, method });
          try {
            socket.send(JSON.stringify({ id, method, params }));
          } catch (_) {
            clearTimeout(timer); pending.delete(id); rej(protocolError('send-failed', method));
          }
        });
      },
      onClose(listener) {
        if (closed) { setImmediate(listener); return () => {}; }
        closeListeners.add(listener);
        return () => closeListeners.delete(listener);
      },
      get closed() { return closed; },
      close() {
        failAll('closed');
        try { socket.terminate(); } catch (_) { /* already closed */ }
      },
    };
  });
}

module.exports = { connectCdp };
