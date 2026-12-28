'use strict';

const express = require('express');
const requirePin = require('../middleware/require-pin');
const { getClientAddress, isLoopbackAddress } = require('../utils/pin-setup-policy');
const { MAX_BYTES } = require('../services/practice-card-vault');

function heldForPlayback(req, res) {
  if (req.params.action === 'status' || !req.app?.locals?.isPlaybackActive?.()) return false;
  res.status(409).json({ code: 'playing' });
  return true;
}

function localOnly(req, res, next) {
  res.set('Cache-Control', 'private, no-store');
  if (!isLoopbackAddress(getClientAddress(req))) return res.status(403).json({ code: 'local' });
  if (!req.is('application/octet-stream')) return res.status(415).json({ code: 'invalid' });
  if (heldForPlayback(req, res)) return;
  next();
}

function mountVault(app, store) {
  app.post('/api/practice-cards/vault/:action', requirePin, localOnly,
    express.raw({ type: 'application/octet-stream', limit: MAX_BYTES, inflate: false }), (req, res) => {
      try {
        // Music may start while express.raw reads a large, otherwise valid album.
        // Recheck before any synchronous vault work or committed restore notification.
        if (heldForPlayback(req, res)) return;
        const { action } = req.params;
        const vault = store().vault;
        if (action === 'status' || action === 'clean') return res.json(vault.inspect(action === 'clean'));
        if (action === 'pack' || action === 'metadata') {
          return res.type('application/octet-stream').send(vault.pack(action === 'pack'));
        }
        if (action === 'preview' || action === 'restore') {
          const result = vault.unpack(req.body, action === 'restore');
          if (action === 'restore') req.app.locals.cardVaultChanged?.();
          return res.json(result);
        }
        return res.sendStatus(404);
      } catch (error) {
        return res.status(400).json({ code: error.vaultError || (error.status || error instanceof SyntaxError ? 'invalid' : 'failed') });
      }
    });
}
module.exports = { mountVault };
