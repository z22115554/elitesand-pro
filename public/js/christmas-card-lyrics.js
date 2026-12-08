(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ChristmasCardLyrics = api;
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';

  const timedLines = (track) => (track?.parsedLyrics || []).filter((line) => line?.text && Number.isFinite(line.time));

  function lineIndex(lines, adjustedMs) {
    let index = -1;
    while (index + 1 < lines.length && lines[index + 1].time <= adjustedMs) index += 1;
    return index;
  }

  function plainLine(track) {
    return track.lyricsType === 'txt' ? track.lyrics?.split(/\r?\n/).find((line) => line.trim())?.trim() : '';
  }

  function currentLine(track, adjustedMs) {
    const lines = track.lyricsType === 'txt' ? [] : timedLines(track);
    return lines[lineIndex(lines, adjustedMs)]?.text?.trim() || plainLine(track) || track.title;
  }

  function backupLine(track) {
    const lines = (track.parsedLyrics || []).map((line) => line?.text?.trim()).filter(Boolean);
    const counts = new Map();
    if (track.lyricsType !== 'txt') {
      for (const line of timedLines(track)) {
        const key = line.text.trim();
        if (key) counts.set(key, (counts.get(key) || 0) + 1);
      }
    }
    let repeated = '';
    for (const [line, count] of counts) {
      if (count > 1 && [...line].length > [...repeated].length) repeated = line;
    }
    return repeated || lines[0] || plainLine(track) || track.title;
  }

  return { timedLines, lineIndex, currentLine, backupLine };
});
