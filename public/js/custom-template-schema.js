/**
 * 客製歌詞模板：manifest 與「模板自己的設定項」宣告的共用規則（同構模組）。
 *
 * 同一份檔案給三個地方用，規則只寫一次：
 *   - 伺服器：安裝時驗證 manifest、每次存歌詞設定時依宣告驗證模板自己的設定值
 *   - 控制面板：依宣告自動產生控制項、算預設值
 *   - tools/custom-template/pack.js：打包前先用同一套規則驗一次，錯誤訊息才會跟安裝時一致
 *
 * 這裡只放「資料長什麼樣」的規則，不碰檔案系統、不碰簽章。
 * 說明文件：tools/custom-template/CUSTOM-TEMPLATE-API.txt（給模板作者看的版本）。
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CustomTemplateSchema = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // 套件格式版本（zip 內部結構）。跟模板 API 版本是兩回事：格式管「檔案怎麼放」，
  // API 管「模板程式可以呼叫什麼」。
  const PACKAGE_FORMAT = 1;
  // 這一版程式能執行的模板 API 版本。之後若推出 v2，v1 仍要留在清單裡，
  // 除非真的決定停止支援（那時舊模板會顯示「需要作者更新模板」，而不是壞掉）。
  const SUPPORTED_API_VERSIONS = Object.freeze([1]);
  const CURRENT_API_VERSION = 1;

  // 客製模板 id：一律 x- 開頭（內建模板永遠不會用 x- 開頭），再接作者代號與模板名。
  // 只用小寫英數與連字號：會直接變成 body class（template-<id>）與網址的一段。
  const ID_RE = /^x-[a-z0-9]{2,20}-[a-z0-9]+(?:-[a-z0-9]+)*$/;
  const ID_MAX = 48;
  const VERSION_RE = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;
  const LOCALES = Object.freeze(['zh-TW', 'en', 'ja', 'ko', 'zh-CN', 'es']);

  // 「沿用現有歌詞設定」的群組。這張表就是模板 API v1 對現有設定的承諾：
  // 群組名稱與裡面的鍵名之後不會改（內部改名時由 custom-template-host.js 轉接）。
  const INHERIT_GROUPS = Object.freeze({
    font: Object.freeze(['fontFamily', 'fontFamilyLatin', 'fontSize', 'fontWeight']),
    color: Object.freeze(['color', 'activeColor']),
    position: Object.freeze(['verticalPosition', 'horizontalAlign', 'offsetX', 'offsetY']),
    layout: Object.freeze(['paddingX', 'paddingY', 'maxWidth']),
    typography: Object.freeze(['textAlign', 'lineHeight', 'letterSpacing']),
    shadow: Object.freeze(['shadow']),
    effects: Object.freeze(['strokeWidth', 'strokeColor', 'glow', 'textBg', 'textBgPad']),
    phonetic: Object.freeze(['romajiColor', 'romajiSize', 'xieyinColor', 'xieyinSize']),
    intensity: Object.freeze(['animationIntensity']),
  });
  // 模板在 manifest.defaults 可以指定的預設值（只能是它沿用的群組內、且是使用者在面板上調得到的鍵）。
  const DEFAULTABLE = Object.freeze({
    font: ['fontFamily', 'fontSize', 'fontWeight'],
    color: ['color', 'activeColor'],
    position: ['verticalPosition', 'horizontalAlign', 'offsetX', 'offsetY'],
    layout: ['paddingX', 'paddingY', 'maxWidth'],
    typography: ['textAlign', 'lineHeight', 'letterSpacing'],
    shadow: ['shadowPreset', 'shadowColor'],
    effects: ['strokeWidth', 'strokeColor', 'glowStrength', 'glowColor', 'bgOpacity', 'bgColor'],
    phonetic: ['romajiColor', 'romajiSize', 'xieyinColor', 'xieyinSize'],
    intensity: ['animationIntensity'],
  });
  const DEFAULT_RULES = Object.freeze({
    fontFamily: { type: 'string', max: 200 },
    fontSize: { type: 'number', min: 20, max: 96 },
    fontWeight: { type: 'enum', values: [400, 600, 700, 900] },
    color: { type: 'color' },
    activeColor: { type: 'color' },
    verticalPosition: { type: 'enum', values: ['flex-start', 'center', 'flex-end'] },
    horizontalAlign: { type: 'enum', values: ['flex-start', 'center', 'flex-end'] },
    offsetX: { type: 'number', min: -1080, max: 1080 },
    offsetY: { type: 'number', min: -1080, max: 1080 },
    paddingX: { type: 'number', min: 0, max: 300 },
    paddingY: { type: 'number', min: 0, max: 300 },
    maxWidth: { type: 'number', min: 20, max: 100 },
    textAlign: { type: 'enum', values: ['left', 'center', 'right'] },
    lineHeight: { type: 'number', min: 1, max: 2.4 },
    letterSpacing: { type: 'number', min: -2, max: 12 },
    shadowPreset: { type: 'enum', values: ['none', 'soft', 'hard', 'glow', 'outline'] },
    shadowColor: { type: 'color' },
    strokeWidth: { type: 'number', min: 0, max: 6 },
    strokeColor: { type: 'color' },
    glowStrength: { type: 'number', min: 0, max: 40 },
    glowColor: { type: 'color' },
    bgOpacity: { type: 'number', min: 0, max: 1 },
    bgColor: { type: 'color' },
    romajiColor: { type: 'color' },
    romajiSize: { type: 'number', min: 0.3, max: 1 },
    xieyinColor: { type: 'color' },
    xieyinSize: { type: 'number', min: 0.4, max: 1.2 },
    animationIntensity: { type: 'enum', values: ['calm', 'normal', 'chaotic'] },
  });

  const OPTION_TYPES = Object.freeze(['range', 'toggle', 'select', 'color', 'text']);
  const OPTION_KEY_RE = /^[a-z][a-zA-Z0-9]{0,31}$/;
  const MAX_OPTIONS = 16;
  const MAX_CHOICES = 12;
  const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
  const SUPPORT_KEYS = Object.freeze(['romaji', 'xieyin', 'translation', 'wordTiming']);

  function isPlainObject(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function err(code, params) { return { code, params: params || {} }; }

  // 多語文字：{ 'zh-TW': '…', en: '…', … }，至少一種語言；每種最多 max 字。也接受單一字串。
  function validateLocalized(value, field, max, required) {
    if (value === undefined || value === null) return required ? err('MANIFEST_FIELD_MISSING', { field }) : null;
    if (typeof value === 'string') {
      if (!value.trim() || value.length > max) return err('MANIFEST_FIELD_INVALID', { field });
      return null;
    }
    if (!isPlainObject(value)) return err('MANIFEST_FIELD_INVALID', { field });
    const keys = Object.keys(value);
    if (!keys.length) return err('MANIFEST_FIELD_INVALID', { field });
    for (const key of keys) {
      if (!LOCALES.includes(key)) return err('MANIFEST_LOCALE_UNKNOWN', { field, locale: key });
      if (typeof value[key] !== 'string' || !value[key].trim() || value[key].length > max) return err('MANIFEST_FIELD_INVALID', { field: `${field}.${key}` });
    }
    return null;
  }

  function pickLocalized(value, locale) {
    if (typeof value === 'string') return value;
    if (!isPlainObject(value)) return '';
    const lang = /^es(?:[-_]|$)/i.test(locale) ? 'es' : locale;
    return value[locale] || value[lang] || value['zh-TW'] || value.en || value[Object.keys(value)[0]] || '';
  }

  function validateOption(opt, index) {
    const field = `options[${index}]`;
    if (!isPlainObject(opt)) return err('OPTION_INVALID', { field });
    if (typeof opt.key !== 'string' || !OPTION_KEY_RE.test(opt.key)) return err('OPTION_KEY_INVALID', { field, key: String(opt.key) });
    if (!OPTION_TYPES.includes(opt.type)) return err('OPTION_TYPE_INVALID', { field, type: String(opt.type) });
    const labelErr = validateLocalized(opt.label, `${field}.label`, 60, true);
    if (labelErr) return labelErr;
    const hintErr = validateLocalized(opt.hint, `${field}.hint`, 200, false);
    if (hintErr) return hintErr;
    switch (opt.type) {
      case 'range': {
        for (const k of ['min', 'max', 'default']) if (!Number.isFinite(opt[k])) return err('OPTION_RANGE_INVALID', { field, key: opt.key });
        if (opt.step !== undefined && (!Number.isFinite(opt.step) || opt.step <= 0)) return err('OPTION_RANGE_INVALID', { field, key: opt.key });
        if (opt.min >= opt.max || opt.default < opt.min || opt.default > opt.max) return err('OPTION_RANGE_INVALID', { field, key: opt.key });
        if (opt.unit !== undefined && (typeof opt.unit !== 'string' || opt.unit.length > 8)) return err('OPTION_RANGE_INVALID', { field, key: opt.key });
        break;
      }
      case 'toggle':
        if (typeof opt.default !== 'boolean') return err('OPTION_DEFAULT_INVALID', { field, key: opt.key });
        break;
      case 'select': {
        if (!Array.isArray(opt.choices) || opt.choices.length < 2 || opt.choices.length > MAX_CHOICES) return err('OPTION_CHOICES_INVALID', { field, key: opt.key });
        const seen = new Set();
        for (let i = 0; i < opt.choices.length; i += 1) {
          const c = opt.choices[i];
          if (!isPlainObject(c) || typeof c.value !== 'string' || !/^[a-z0-9-]{1,24}$/.test(c.value) || seen.has(c.value)) return err('OPTION_CHOICES_INVALID', { field, key: opt.key });
          seen.add(c.value);
          const e = validateLocalized(c.label, `${field}.choices[${i}].label`, 40, true);
          if (e) return e;
        }
        if (!seen.has(opt.default)) return err('OPTION_DEFAULT_INVALID', { field, key: opt.key });
        break;
      }
      case 'color':
        if (typeof opt.default !== 'string' || !COLOR_RE.test(opt.default)) return err('OPTION_DEFAULT_INVALID', { field, key: opt.key });
        break;
      case 'text': {
        const max = opt.maxLength === undefined ? 40 : opt.maxLength;
        if (!Number.isInteger(max) || max < 1 || max > 80) return err('OPTION_TEXT_INVALID', { field, key: opt.key });
        if (typeof opt.default !== 'string' || opt.default.length > max || /[\u0000-\u001f]/.test(opt.default)) return err('OPTION_DEFAULT_INVALID', { field, key: opt.key });
        break;
      }
      default: break;
    }
    return null;
  }

  function validateDefaultValue(key, value) {
    const rule = DEFAULT_RULES[key];
    if (!rule) return false;
    if (rule.type === 'color') return typeof value === 'string' && COLOR_RE.test(value);
    if (rule.type === 'number') return Number.isFinite(value) && value >= rule.min && value <= rule.max;
    if (rule.type === 'enum') return rule.values.includes(value);
    if (rule.type === 'string') return typeof value === 'string' && value.length <= rule.max && !/[\u0000-\u001f;{}<>]/.test(value);
    return false;
  }

  /**
   * 驗證 manifest 的內容（不看檔案）。回傳 null＝通過，否則 { code, params }。
   * code 是穩定的錯誤代碼；面板與打包工具各自把它翻成看得懂的句子。
   */
  function validateManifest(m) {
    if (!isPlainObject(m)) return err('MANIFEST_NOT_OBJECT');
    if (m.format !== PACKAGE_FORMAT) return err('MANIFEST_FORMAT_UNSUPPORTED', { format: String(m.format) });
    if (typeof m.id !== 'string' || m.id.length > ID_MAX || !ID_RE.test(m.id)) return err('MANIFEST_ID_INVALID', { id: String(m.id) });
    if (typeof m.version !== 'string' || !VERSION_RE.test(m.version)) return err('MANIFEST_VERSION_INVALID', { version: String(m.version) });
    if (!Number.isInteger(m.apiVersion) || m.apiVersion < 1 || m.apiVersion > 999) return err('MANIFEST_API_INVALID', { apiVersion: String(m.apiVersion) });
    const nameErr = validateLocalized(m.name, 'name', 32, true);
    if (nameErr) return nameErr;
    const descErr = validateLocalized(m.description, 'description', 300, false);
    if (descErr) return descErr;
    if (typeof m.author !== 'string' || !m.author.trim() || m.author.length > 40) return err('MANIFEST_FIELD_INVALID', { field: 'author' });
    if (m.madeFor !== undefined && (typeof m.madeFor !== 'string' || !m.madeFor.trim() || m.madeFor.length > 40)) return err('MANIFEST_FIELD_INVALID', { field: 'madeFor' });
    if (m.main !== 'template.js') return err('MANIFEST_FIELD_INVALID', { field: 'main' });
    if (m.style !== undefined && m.style !== 'template.css') return err('MANIFEST_FIELD_INVALID', { field: 'style' });
    if (typeof m.preview !== 'string' || !/^preview\.(png|jpg|jpeg|webp)$/.test(m.preview)) return err('MANIFEST_FIELD_INVALID', { field: 'preview' });
    if (m.minAppVersion !== undefined && (typeof m.minAppVersion !== 'string' || !/^\d+\.\d+\.\d+$/.test(m.minAppVersion))) return err('MANIFEST_FIELD_INVALID', { field: 'minAppVersion' });

    if (!Array.isArray(m.inherits)) return err('MANIFEST_FIELD_MISSING', { field: 'inherits' });
    const groups = new Set();
    for (const g of m.inherits) {
      if (!Object.prototype.hasOwnProperty.call(INHERIT_GROUPS, g) || groups.has(g)) return err('MANIFEST_INHERIT_UNKNOWN', { group: String(g) });
      groups.add(g);
    }
    if (m.defaults !== undefined) {
      if (!isPlainObject(m.defaults)) return err('MANIFEST_FIELD_INVALID', { field: 'defaults' });
      for (const [key, value] of Object.entries(m.defaults)) {
        const owner = Object.keys(DEFAULTABLE).find((g) => DEFAULTABLE[g].includes(key));
        if (!owner || !groups.has(owner)) return err('MANIFEST_DEFAULT_NOT_INHERITED', { key });
        if (!validateDefaultValue(key, value)) return err('MANIFEST_DEFAULT_INVALID', { key });
      }
    }
    if (m.options !== undefined) {
      if (!Array.isArray(m.options) || m.options.length > MAX_OPTIONS) return err('MANIFEST_OPTIONS_INVALID', { max: MAX_OPTIONS });
      const keys = new Set();
      for (let i = 0; i < m.options.length; i += 1) {
        const e = validateOption(m.options[i], i);
        if (e) return e;
        if (keys.has(m.options[i].key)) return err('OPTION_KEY_DUPLICATE', { key: m.options[i].key });
        keys.add(m.options[i].key);
      }
    }
    if (m.supports !== undefined) {
      if (!isPlainObject(m.supports)) return err('MANIFEST_FIELD_INVALID', { field: 'supports' });
      for (const [k, v] of Object.entries(m.supports)) {
        if (!SUPPORT_KEYS.includes(k) || typeof v !== 'boolean') return err('MANIFEST_FIELD_INVALID', { field: `supports.${k}` });
      }
    }
    const allowed = new Set(['format', 'id', 'version', 'apiVersion', 'name', 'description', 'author', 'madeFor', 'main', 'style', 'preview', 'minAppVersion', 'inherits', 'defaults', 'options', 'supports']);
    for (const k of Object.keys(m)) if (!allowed.has(k)) return err('MANIFEST_FIELD_UNKNOWN', { field: k });
    return null;
  }

  /** 這個 API 版本這一版程式能不能跑：'ok' | 'needs-app-update' | 'needs-template-update' */
  function apiCompatibility(apiVersion) {
    if (SUPPORTED_API_VERSIONS.includes(apiVersion)) return 'ok';
    const max = Math.max(...SUPPORTED_API_VERSIONS);
    return apiVersion > max ? 'needs-app-update' : 'needs-template-update';
  }

  function defaultOptions(options) {
    const out = {};
    for (const opt of options || []) out[opt.key] = opt.default;
    return out;
  }

  /** 依宣告清理一份設定值：未宣告的鍵丟掉、型別不對或超出範圍的回到預設（數字夾在範圍內）。 */
  function sanitizeOptions(options, values) {
    const src = isPlainObject(values) ? values : {};
    const out = {};
    for (const opt of options || []) {
      const v = src[opt.key];
      switch (opt.type) {
        case 'range': {
          const n = Number(v);
          if (v === undefined || v === null || v === '' || !Number.isFinite(n)) { out[opt.key] = opt.default; break; }
          let clamped = Math.min(opt.max, Math.max(opt.min, n));
          if (opt.step) clamped = Math.round((clamped - opt.min) / opt.step) * opt.step + opt.min;
          out[opt.key] = Math.min(opt.max, Math.max(opt.min, Number(clamped.toFixed(6))));
          break;
        }
        case 'toggle': out[opt.key] = typeof v === 'boolean' ? v : opt.default; break;
        case 'select': out[opt.key] = opt.choices.some((c) => c.value === v) ? v : opt.default; break;
        case 'color': out[opt.key] = typeof v === 'string' && COLOR_RE.test(v) ? v.toLowerCase() : opt.default; break;
        case 'text': {
          const max = opt.maxLength === undefined ? 40 : opt.maxLength;
          out[opt.key] = typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max) : opt.default;
          break;
        }
        default: break;
      }
    }
    return out;
  }

  /** manifest.defaults 加上群組規定的預設，轉成 LyricTemplateDefaults 用的覆寫值。 */
  function templateOverrides(manifest) {
    const out = { ...(isPlainObject(manifest.defaults) ? manifest.defaults : {}) };
    const inheritsPosition = (manifest.inherits || []).includes('position');
    if (!out.verticalPosition) out.verticalPosition = inheritsPosition ? 'flex-end' : 'center';
    return out;
  }

  /** 沿用群組 → 實際會讀的設定鍵清單。 */
  function inheritedKeys(groups) {
    const keys = [];
    for (const g of groups || []) for (const k of INHERIT_GROUPS[g] || []) keys.push(k);
    return keys;
  }

  return {
    PACKAGE_FORMAT,
    SUPPORTED_API_VERSIONS,
    CURRENT_API_VERSION,
    ID_RE,
    VERSION_RE,
    LOCALES,
    INHERIT_GROUPS,
    DEFAULTABLE,
    OPTION_TYPES,
    SUPPORT_KEYS,
    isCustomTemplateId: (id) => typeof id === 'string' && id.length <= ID_MAX && ID_RE.test(id),
    validateManifest,
    validateOption,
    apiCompatibility,
    defaultOptions,
    sanitizeOptions,
    templateOverrides,
    inheritedKeys,
    pickLocalized,
  };
}));
