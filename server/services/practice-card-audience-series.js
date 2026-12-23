'use strict';

const { SERIES } = require('./practice-cards-data.gen');

// The three frame designs for an audience drop. The S02 designs form fixed
// trios; the older S01 designs cycle forward within their own catalogue.
function audienceSeries(seriesId) {
  const at = SERIES.findIndex(design => design.id === seriesId);
  if (at < 0) return [];
  const start = at < 9 ? at - at % 3 : at;
  return [0, 1, 2].map(i => SERIES[at < 9 ? start + i : 9 + (start - 9 + i) % (SERIES.length - 9)]);
}

// Only the resolved pose for this displayed edition belongs in a show payload.
function displayedPortrait(portrait, seriesId) {
  if (!portrait?.overrides) return portrait;
  const { overrides, ...shown } = portrait;
  const local = overrides[seriesId];
  if (local) for (const key of ['zoom', 'x', 'y']) {
    if (Number.isFinite(local[key])) shown[key] = local[key];
  }
  return shown;
}

module.exports = { audienceSeries, displayedPortrait };
