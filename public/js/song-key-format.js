(function (factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else if (typeof window !== 'undefined') window.SongKeyFormat = factory();
})(function () {
  const names = {
    major: ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'],
    minor: ['Cm', 'C#m', 'Dm', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm', 'G#m', 'Am', 'Bbm', 'Bm'],
  };

  function keyName(tonicPc, mode, shiftSemitones = 0) {
    if (!Number.isInteger(tonicPc) || tonicPc < 0 || tonicPc > 11
      || (mode !== 'major' && mode !== 'minor') || !Number.isFinite(shiftSemitones)) return '';
    const pc = ((tonicPc + Math.round(shiftSemitones) % 12) % 12 + 12) % 12;
    return names[mode][pc];
  }

  function describe(result, shift = 0) {
    if (!result || result.confidence === 'none') return { label: '', ambiguous: false };
    const { tonicPc, mode } = result;
    const label = keyName(tonicPc, mode, shift);
    if (!label || result.confidence !== 'low' || !result.relativeAmbiguous) return { label, ambiguous: false };
    // 即使關係調沒進前三名，仍可由主音推導。
    const relativePc = (tonicPc + (mode === 'major' ? 9 : 3)) % 12;
    const alt = keyName(relativePc, mode === 'major' ? 'minor' : 'major', shift);
    return { label: `${label}／${alt}`, ambiguous: true, alt };
  }

  return { keyName, describe };
});
