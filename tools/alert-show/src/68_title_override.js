// ======================= Custom title per theme =======================
// The streamer can give a theme its own title (settings.donations.themeTitles on the server). The server sends it with each
// show of that theme as titleOverride (a donation, or a sub / gift / raid show borrowing the theme), and the stage calls
// setTitleOverride() before setTier for every show (an empty string for shows without one) and again with '' when the show
// ends, so it never carries over to the next show. While set, it replaces CFG.title whatever the tier, kind or language.
// Each theme already shrinks its title to fit its band / plate (heroTitle's maxW, the d1-d3 tags' maxW), so a long custom
// title is scaled down, not drawn past the ribbon. Glyphs missing from the bundled font subsets fall back through the canvas
// font stack (canvasFontStack in 39_v2_zi18n.js ends with a generic family).
// setThemeTitles(map) keeps the whole map so the warm-up draws each theme with the title it will really show.
const TITLE_MAX = 16;   // the server cuts at the same length (server/services/donation-tiers.js cleanThemeTitle)
function cleanTitle(s) {
  const text = String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim();
  return Array.from(text).slice(0, TITLE_MAX).join('').trim();
}
P.titleOverride = '';
let THEME_TITLES = {};
window.setTitleOverride = function (s) {
  P.titleOverride = cleanTitle(s);
  if (CFG && CFG.id) setTier(CFG.id, CFG.v);
};
window.setThemeTitles = function (map) {
  const out = {};
  if (map && typeof map === 'object') for (const k of Object.keys(map)) { const v = /^\d{1,2}$/.test(k) ? cleanTitle(map[k]) : ''; if (v) out[k] = v; }
  THEME_TITLES = out;
};
const themeTitleFor = (theme) => THEME_TITLES[String(theme)] || '';
const _setTierTitle = window.setTier;
window.setTier = function (id, v) {
  const d = _setTierTitle(id, v);
  if (P.titleOverride) {
    CFG.title = P.titleOverride;
    for (const f of FONT_FAMS) { try { document.fonts.load(f, CFG.title); } catch (e) {} }
  }
  return d;
};
