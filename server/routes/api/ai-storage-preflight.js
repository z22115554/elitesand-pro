'use strict';

// GET /api/ai-storage/preflight?component=separation|align|section
// Shows where a component download will go and how much space is free.
// Absolute filesystem paths are disclosed to the local desktop only: the TCP
// peer must be loopback (forwarding headers are never trusted), so a phone
// remote or another LAN device gets 403.
const { isDirectLoopback } = require('../../utils/direct-loopback');

function createPreflightHandler({ aiDataDir, inspect, separationPreflight, thresholds, env = process.env, isLocal = isDirectLoopback }) {
  return function preflight(req, res) {
    res.set('Cache-Control', 'no-store');
    if (!isLocal(req)) return res.status(403).json({ code: 'LOCAL_DESKTOP_REQUIRED' });
    const component = req.query.component || 'separation';
    let disk;
    if (component === 'separation') disk = separationPreflight();
    else if (component === 'align' || component === 'section') disk = inspect(aiDataDir, { thresholdBytes: thresholds[component]() });
    else return res.status(400).json({ code: 'INVALID_COMPONENT' });
    return res.json({ directory: aiDataDir, mode: env.ELITESAND_AI_STORAGE_MODE || 'app-data', ...disk });
  };
}

module.exports = { createPreflightHandler };
