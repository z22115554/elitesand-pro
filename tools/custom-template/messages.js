'use strict';

// 打包工具的錯誤訊息（繁中）。代碼跟安裝時伺服器回的一樣，作者看到的原因就是使用者會遇到的原因。
const MESSAGES = {
  MANIFEST_MISSING: '缺少 manifest.json。',
  MANIFEST_NOT_JSON: 'manifest.json 不是合法的 JSON（檢查逗號、引號）。',
  MANIFEST_NOT_OBJECT: 'manifest.json 的最外層必須是 { … } 物件。',
  MANIFEST_FORMAT_UNSUPPORTED: 'manifest.format 必須是 1（目前是 {format}）。',
  MANIFEST_ID_INVALID: 'manifest.id「{id}」格式不對：要像 x-作者代號-模板名，全部小寫英數與連字號，例如 x-elitesand-mascot。',
  MANIFEST_VERSION_INVALID: 'manifest.version「{version}」要是三段數字，例如 1.0.0。',
  MANIFEST_API_INVALID: 'manifest.apiVersion 要是整數（目前支援 1），收到 {apiVersion}。',
  MANIFEST_FIELD_MISSING: 'manifest 缺少欄位 {field}。',
  MANIFEST_FIELD_INVALID: 'manifest 欄位 {field} 的值不合規則（看 CUSTOM-TEMPLATE-API.txt 的欄位說明）。',
  MANIFEST_FIELD_UNKNOWN: 'manifest 有不認得的欄位 {field}（拼錯了嗎？）。',
  MANIFEST_LOCALE_UNKNOWN: '{field} 用了不支援的語言代碼 {locale}；只能用 zh-TW、en、ja、ko、zh-CN、es。',
  MANIFEST_INHERIT_UNKNOWN: 'inherits 裡的「{group}」不是可沿用的設定群組，或重複了。',
  MANIFEST_DEFAULT_NOT_INHERITED: 'defaults.{key} 不屬於 inherits 宣告的群組：要先沿用那個群組才能給預設值。',
  MANIFEST_DEFAULT_INVALID: 'defaults.{key} 的值超出範圍或型別不對。',
  MANIFEST_OPTIONS_INVALID: 'options 要是陣列，最多 {max} 項。',
  OPTION_INVALID: '{field} 要是物件。',
  OPTION_KEY_INVALID: '{field} 的 key「{key}」要是小寫字母開頭的英數（camelCase），最長 32 字。',
  OPTION_KEY_DUPLICATE: 'options 裡的 key「{key}」重複了。',
  OPTION_TYPE_INVALID: '{field} 的 type「{type}」不支援；可用 range、toggle、select、color、text。',
  OPTION_RANGE_INVALID: '{field}（{key}）的 min／max／default／step 不合理（default 要在範圍內）。',
  OPTION_DEFAULT_INVALID: '{field}（{key}）的 default 型別不對或不在選項裡。',
  OPTION_CHOICES_INVALID: '{field}（{key}）的 choices 要有 2–12 個不重複的 { value, label }。',
  OPTION_TEXT_INVALID: '{field}（{key}）的 maxLength 要是 1–80 的整數。',
  MAIN_MISSING: '找不到模板程式 {file}。',
  STYLE_MISSING: 'manifest.style 指定的 {file} 不存在。',
  PREVIEW_MISSING: '找不到預覽圖 {file}。',
  FILE_NOT_REFERENCED: '{file} 存在但 manifest 沒有用到（刪掉它，或在 manifest 裡指定）。',
  FILE_NOT_ALLOWED: '不允許放進套件的檔案：{path}。請將點陣圖、靜態 SVG、無聲 WebM、字型或文字素材放進 assets/。',
  FILE_TOO_LARGE: '{file} 超過這類檔案的上限 {limit}。',
  SVG_UNSUPPORTED: '{file} 無法作為靜態 SVG 使用。請匯出為基本圖形、路徑、文字、漸層或裁切，使用呈現屬性或行內樣式，並移除外部素材。',
  WEBM_UNSUPPORTED: '{file} 無法作為短動畫使用。請重新匯出 30 秒以內、只有一條 VP8 或 VP9 影像軌的完整 WebM，並移除音軌。',
  FILE_CONTENT_MISMATCH: '{file} 的內容跟副檔名不符（例如副檔名是 .png 但其實不是 PNG），或文字檔不是 UTF-8。',
  PACKAGE_TOO_LARGE: '整個模板超過 {maxMb} MB。',
  PACKAGE_TOO_MANY_FILES: '檔案太多（上限 {max} 個）。',
  PATH_INVALID: '檔名或路徑不安全：{path}（只能用英數、._-，不能有空白、中文、..、太深的資料夾）。',
  PATH_SYMLINK: '{path} 是符號連結，不能放進模板。',
  PATH_DUPLICATE: '{path} 跟另一個檔名只差大小寫，Windows／Mac 上會互相覆蓋。',
  CSS_IMPORT_FORBIDDEN: 'template.css 不能用 @import。',
  CSS_UNSAFE: 'template.css 含不允許的寫法（expression、javascript: 等）。',
  CSS_URL_INVALID: 'template.css 的 url({url}) 要指向套件內存在的檔案，例如 url(assets/mascot.png)。',
  CSS_PARSE_ERROR: 'template.css 的大括號對不起來，或有無法辨識的寫法。',
  CSS_KEYFRAMES_UNSCOPED: '@keyframes「{name}」要用模板 id 開頭（例如 x-elitesand-mascot-hop），避免跟其他模板撞名。',
  CSS_FONT_UNSCOPED: '@font-face 的 font-family「{name}」要用模板 id 開頭。',
  CSS_AT_RULE_FORBIDDEN: 'template.css 不能用 {rule}；只允許 @media、@supports、@keyframes、@font-face。',
  CSS_SELECTOR_UNSCOPED: 'CSS 選擇器「{selector}」要以 [data-ct-root="<模板 id>"] 開頭，樣式才不會影響其他模板或面板。',
  DEV_FOLDER_MISSING: '找不到這個資料夾。',
  ID_CONFLICT_BUILTIN: 'id 跟內建模板相同。',
};

function format(code, params) {
  let s = MESSAGES[code] || `錯誤代碼 ${code}`;
  for (const [k, v] of Object.entries(params || {})) s = s.split(`{${k}}`).join(String(v));
  return s;
}

module.exports = { MESSAGES, format };
