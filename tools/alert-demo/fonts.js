/* Static editor and preview. Keep only names in memory for this page. */
(function () {
  'use strict';
  const empty = () => ({ fonts: [], aliases: Object.create(null), assets: Object.create(null) });
  let catalog = empty();

  // alert-fonts.js uses these names as CSS families. Previews can ask their
  // same-origin editor for spelling variants without requesting permission.
  function local(name) {
    if (window.parent !== window) {
      try {
        if (parent.location.origin === location.origin && parent.AlertDemoFonts) {
          return parent.AlertDemoFonts.local(name);
        }
      } catch (_) { /* Standalone or sandboxed preview, use the saved family. */ }
    }
    return { names: [name, ...(catalog.aliases[name] || [])] };
  }

  window.AlertDemoFonts = { local };
  const picker = window.ElitesandFontPicker;
  if (!picker) return;

  const strings = {
    ask: ['讀取本機字型', 'List local fonts', '端末のフォントを読み込む', '설치된 글꼴 찾기', '读取本机字体', 'Ver fuentes locales'],
    refresh: ['重新整理', 'Refresh', '更新', '새로 고침', '刷新', 'Actualizar'],
    hint: [
      '只讀取名稱，系統字型檔會留在你的裝置。',
      'Only names are listed. System font files stay on this device.',
      '読み取るのはフォント名だけです。フォントファイルは端末の外に送信されません。',
      '글꼴 이름만 불러옵니다. 시스템 글꼴 파일은 기기 밖으로 전송되지 않습니다.',
      '仅读取名称，系统字体文件保留在你的设备上。',
      'Solo se muestran los nombres. Los archivos de las fuentes del sistema se quedan en este equipo.',
    ],
    unsupported: [
      '此瀏覽器無法列出本機字型。可使用內建字型或選取 TTF、WOFF2 檔。',
      'This browser cannot list local fonts. Use a built-in font or choose a TTF or WOFF2 file.',
      'このブラウザーでは端末のフォントを一覧表示できません。内蔵フォントか TTF・WOFF2 ファイルを選んでください。',
      '이 브라우저에서는 설치된 글꼴 목록을 불러올 수 없습니다. 내장 글꼴이나 TTF 또는 WOFF2 파일을 선택하세요.',
      '此浏览器不支持读取本机字体列表。可使用内置字体或选择 TTF、WOFF2 文件。',
      'Este navegador no permite listar las fuentes locales. Usa una fuente incluida o elige un archivo TTF o WOFF2.',
    ],
    blocked: [
      '瀏覽器封鎖了本機字型。請在新分頁以 HTTPS 開啟，或直接選取字型檔。',
      'Local fonts are blocked. Open this page in a new HTTPS tab or choose a font file.',
      '端末のフォントへのアクセスが制限されています。新しいタブで HTTPS ページを開くか、フォントファイルを選んでください。',
      '설치된 글꼴에 대한 접근이 차단되었습니다. 새 탭에서 HTTPS 주소로 열거나 글꼴 파일을 선택하세요.',
      '浏览器已阻止访问本机字体。请在新标签页中通过 HTTPS 打开此页面，或直接选择字体文件。',
      'El acceso a las fuentes locales está bloqueado. Abre esta página en una pestaña HTTPS nueva o elige un archivo de fuente.',
    ],
    denied: [
      '未取得本機字型權限。可在網站設定允許後重試，或直接選取字型檔。',
      'Font access was denied. Allow local fonts in site settings and retry, or choose a font file.',
      'フォントの読み取りが許可されていません。サイト設定で許可して再試行するか、フォントファイルを選んでください。',
      '글꼴 접근 권한이 없습니다. 사이트 설정에서 접근을 허용한 뒤 다시 시도하거나 글꼴 파일을 선택하세요.',
      '没有读取本机字体的权限。请在网站设置中授权后重试，或直接选择字体文件。',
      'Acceso a las fuentes denegado. Permite las fuentes locales en la configuración del sitio y vuelve a intentarlo o elige un archivo de fuente.',
    ],
    none: [
      '找不到可用的本機字型。請確認權限，或使用內建字型或字型檔。',
      'No local fonts were found. Check permissions, use a built-in font or choose a font file.',
      'この端末で使えるフォントが見つかりません。アクセス権を確認するか、内蔵フォントまたはフォントファイルを選んでください。',
      '사용할 수 있는 글꼴이 없습니다. 접근 권한을 확인하거나 내장 글꼴 또는 글꼴 파일을 선택하세요.',
      '找不到可用的本机字体。请确认权限，或使用内置字体或字体文件。',
      'No se encontraron fuentes locales. Revisa los permisos, usa una fuente incluida o elige un archivo de fuente.',
    ],
    failed: [
      '無法讀取字型清單。請在此分頁重試，或直接選取字型檔。',
      'Could not read the font list. Retry in this tab or choose a font file.',
      'フォント一覧を読み取れません。このタブで再試行するか、フォントファイルを選んでください。',
      '글꼴 목록을 불러올 수 없습니다. 이 탭에서 다시 시도하거나 글꼴 파일을 선택하세요.',
      '无法读取字体列表。请在此标签页重试，或直接选择字体文件。',
      'No se pudo leer la lista de fuentes. Inténtalo de nuevo en esta pestaña o elige un archivo de fuente.',
    ],
  };
  function message(key) {
    const lang = window.I18n?.current() || document.documentElement.lang;
    const i = ['zh-TW', 'en', 'ja', 'ko', 'zh-CN', 'es'].indexOf(lang);
    return strings[key][i < 0 ? 0 : i];
  }

  function clean(value) {
    return typeof value === 'string' && value.length <= 256 && !/[\x00-\x1f\x7f]/.test(value) ? value.trim() : '';
  }

  function collect(rows) {
    const next = empty();
    for (const row of rows) {
      const name = clean(row.family);
      if (!name) continue;
      if (!next.aliases[name]) {
        if (next.fonts.length >= 20000) break;
        next.fonts.push(name);
        next.aliases[name] = [];
      }
      const aliases = next.aliases[name];
      for (const value of [row.fullName, row.postscriptName]) {
        const alias = clean(value);
        if (!alias || alias === name || aliases.includes(alias)) continue;
        if (/^(regular|normal|book)$/i.test(row.style)) aliases.unshift(alias);
        else aliases.push(alias);
        if (aliases.length > 16) aliases.pop();
      }
    }
    next.fonts.sort(new Intl.Collator(undefined, { sensitivity: 'base', numeric: true }).compare);
    return next;
  }

  // The desktop picker keeps its searchable list and its keyboard behavior.
  // Opening the menu, rendering a preview and calling refresh() are passive.
  const listeners = new Set(), attach = picker.attach;
  picker.get = picker.refresh = async () => catalog;
  picker.subscribe = listener => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  picker.attach = function (select, placeholder, onRefresh, onOpen) {
    const unavailable = !window.isSecureContext ? 'blocked'
      : typeof window.queryLocalFonts !== 'function' ? 'unsupported' : '';
    let trusted = false, notice = unavailable || 'hint';
    const menu = attach(select, placeholder, async () => {
      if (!trusted || unavailable) return;
      trusted = false;
      notice = '';
      translate();
      try {
        catalog = collect(await window.queryLocalFonts());
        if (!catalog.fonts.length) notice = 'none';
      } catch (error) {
        catalog = empty();
        notice = error?.name === 'NotAllowedError' ? 'denied'
          : error?.name === 'SecurityError' ? 'blocked' : 'failed';
      }
      translate();
      for (const listener of listeners) listener(catalog);
      await onRefresh?.();
    }, onOpen);
    const popup = select.nextElementSibling.querySelector('.font-picker-popup');
    const button = popup.querySelector('.font-picker-toolbar button');
    const note = document.createElement('div');
    note.className = 'font-picker-status';
    note.id = select.id + '-local-font-notice';
    note.setAttribute('role', 'status');
    note.setAttribute('data-i18n-skip', '');
    popup.append(note);
    button.hidden = Boolean(unavailable);
    button.setAttribute('aria-describedby', note.id);
    button.setAttribute('data-i18n-skip', '');
    // The original click handler calls onRefresh synchronously before awaiting it.
    button.addEventListener('click', event => { trusted = event.isTrusted; }, true);
    function translate() {
      button.textContent = message(catalog.fonts.length ? 'refresh' : 'ask');
      button.title = message('hint');
      note.hidden = !notice;
      note.textContent = notice ? message(notice) : '';
    }
    window.addEventListener('i18n:change', translate);
    translate();
    return menu;
  };
})();
