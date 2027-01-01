/* Standalone host for the same editor and stage used in the desktop application. */
(function () {
  'use strict';
  const packs = window.AlertDemoCatalogs;
  const query = new URLSearchParams(location.search);
  const requested = query.get('lang');
  const lang = /^es(?:[-_]|$)/i.test(requested) ? 'es' : Object.hasOwn(packs, requested) ? requested : 'zh-TW';
  const strings = packs[lang];
  const copy = {
    'zh-TW': ['網頁試用', '開啟編輯器', '作品和素材只存於此瀏覽器。清除網站資料前，請先匯出 .esalert 備份。', '獨立試播', '已套用至此瀏覽器的試用版。', '無法開啟本機資料庫，請允許網站儲存資料後重新整理。', '原始碼與授權'],
    'zh-CN': ['网页试用', '打开编辑器', '作品和素材仅保存在当前浏览器中。清除网站数据前，请先导出 .esalert 文件备份。', '新窗口预览', '更改已应用到当前浏览器的试用版。', '无法打开本地数据库。请允许此网站存储数据，然后刷新页面。', '源代码与许可证'],
    es: ['Demo web', 'Abrir editor', 'Los proyectos y recursos se guardan solo en este navegador. Exporta una copia .esalert antes de borrar los datos del sitio.', 'Vista previa en otra ventana', 'Cambios aplicados a la demo de este navegador.', 'No se pudo abrir la base de datos local. Permite el almacenamiento del sitio y vuelve a cargar la página.', 'Código fuente y licencias'],
    en: ['Web demo', 'Open editor', 'Projects and media stay in this browser. Export a .esalert backup before clearing site data.', 'Pop-out preview', 'Applied to this browser’s demo.', 'Could not open local storage. Allow site data and reload.', 'Source and licenses'],
    ja: ['ウェブ体験版', 'エディターを開く', '作品と素材はこのブラウザにのみ保存されます。サイトデータを消去する前に、作品を .esalert 形式で書き出してください。', '別ウィンドウでプレビュー', 'このブラウザの体験版に適用しました。', 'ローカルデータベースを開けません。サイトデータの保存を許可し、ページを再読み込みしてください。', 'ソースコードとライセンス'],
    ko: ['웹 체험판', '편집기 열기', '작품과 미디어는 이 브라우저에만 저장됩니다. 사이트 데이터를 지우기 전에 .esalert 파일로 내보내세요.', '새 창에서 미리보기', '이 브라우저의 체험판에만 적용했습니다.', '로컬 데이터베이스를 열 수 없습니다. 사이트 데이터 저장을 허용한 다음 페이지를 새로 고치세요.', '소스 코드 및 라이선스'],
  }[lang];
  const enableAudio = {
    'zh-TW': '瀏覽器已暫停音效，請按「播放預覽」啟用聲音。',
    'zh-CN': '浏览器已拦截音频播放。请点击“播放预览”启用声音。',
    es: 'El navegador ha bloqueado el audio. Pulsa reproducir para activar el sonido.',
    en: 'The browser blocked audio. Press play to enable sound.',
    ja: 'ブラウザが音声をブロックしました。再生ボタンを押して音を有効にしてください。',
    ko: '재생 버튼을 눌러 소리를 켜세요.',
  };
  const t = (key, vars = {}) => (strings[key] || packs['zh-TW'][key] || key)
    .replace(/\{(\w+)\}/g, (match, id) => Object.hasOwn(vars, id) ? String(vars[id]) : match);
  window.I18n = { current: () => lang, t, catalogs: packs };
  strings['alertDesign.title'] += ' · ' + copy[0];
  strings['alertDesign.applyHint'] = copy[2];
  strings['alertDesign.activeEdit'] = copy[4];
  strings['alertShow.obsTest'] = copy[3];
  strings['alertDesign.needsSave'] = t('alertDesign.demoNeedsSave');
  const byId = id => document.getElementById(id);
  document.documentElement.lang = lang;
  byId('demo-name').textContent = t('alertDesign.title');
  document.title = 'Elitesand Pro · ' + t('alertDesign.title');
  byId('demo-language').value = lang;
  byId('demo-language').setAttribute('aria-label', t('language.label'));
  byId('demo-language').onchange = event => {
    query.set('lang', event.target.value);
    location.search = query.toString();
  };
  byId('demo-license').textContent = copy[6];
  const open = byId('alert-design-open');
  open.textContent = copy[1];
  byId('demo-note').textContent = copy[2];

  // A pop-out shares the editor's object URLs without appending the user's
  // name, sample values or design to the URL. If pop-ups are blocked the
  // same isolated player runs in a modal and is discarded when it closes.
  window.AlertDemoMedia = id => window.AlertDemoStore.url(id);
  let last;
  function preview(design, sample, title) {
    last?.();
    const win = window.open('', '_blank', 'popup,width=1000,height=620');
    const doc = win ? win.document : document;
    const host = win ? doc.body : doc.createElement('dialog');
    if (win) {
      win.AlertDemoMedia = window.AlertDemoMedia;
      win.AlertDemoFonts = window.AlertDemoFonts;
      doc.title = title;
      doc.documentElement.lang = lang;
      for (const css of ['css/base.css', 'demo.css']) {
        const link = doc.createElement('link');
        link.rel = 'stylesheet';
        link.href = new URL(css, document.baseURI).href;
        doc.head.append(link);
      }
    } else {
      document.body.append(host);
      host.onclose = () => host.remove();
      host.showModal();
    }
    last = () => { if (win) win.close(); else host.close(); };
    host.className = 'demo-preview';
    const bar = doc.createElement('div'), frame = doc.createElement('iframe');
    bar.className = 'demo-preview-bar';
    const caption = doc.createElement('strong');
    caption.textContent = title;
    const replay = doc.createElement('button'), close = doc.createElement('button');
    replay.className = 'btn btn-sm btn-primary';
    close.className = 'btn btn-sm btn-ghost';
    close.textContent = t('common.close');
    replay.textContent = t('alertDesign.play');
    replay.disabled = true;
    close.onclick = last;
    bar.append(caption, replay, close);
    const message = structuredClone({
      type: 'play', target: 'alert-show-stage', lang, tier: design.tier, variant: design.variant,
      eventType: design.event, design, ...sample, volume: 0.7,
      titleOverride: design.event === 'follow' ? t('alertShow.followTitle') : '',
    });
    const play = () => {
      caption.textContent = title;
      const command = { ...message, id: crypto.randomUUID() };
      if (win) win.AlertDemoPlay(frame, command, location.origin);
      else frame.contentWindow.postMessage(command, location.origin);
    };
    replay.onclick = play;
    const owner = win || window;
    function handle(event) {
      if (event.origin !== location.origin || event.source !== frame.contentWindow ||
          event.data?.source !== 'alert-show-stage') return;
      if (event.data.type === 'ready') { replay.disabled = false; play(); }
      if (event.data.type === 'design-warning' || event.data.type === 'error') {
        caption.textContent = event.data.error === 'AUTOPLAY' ? enableAudio[lang] : t('alertDesign.loadError');
      }
    }
    owner.addEventListener('message', handle);
    if (!win) host.addEventListener('close', () => owner.removeEventListener('message', handle), { once: true });
    frame.title = copy[3];
    frame.allow = 'autoplay';
    frame.src = new URL('alert-show/stage.html?mute=1', document.baseURI).href;
    if (win) {
      const bridge = doc.createElement('script');
      bridge.src = new URL('js/preview.js', document.baseURI).href;
      bridge.onload = () => host.append(bar, frame);
      bridge.onerror = () => { host.append(bar); caption.textContent = t('alertDesign.loadError'); };
      doc.head.append(bridge);
    } else host.append(bar, frame);
  }
  window.addEventListener('pagehide', () => last?.());
  window.AlertDemo = { preview, event() {
    const event = query.get('event');
    return window.AlertDesign.events.includes(event) ? event : 'sub';
  }, initial(items) {
    const preset = items.find(item => item.id === query.get('template'));
    return preset && { ...preset, id: '', preset: 'studio:' + preset.id };
  } };
  window.addEventListener('DOMContentLoaded', async () => {
    try {
      await window.AlertDemoStore.ready();
      open.addEventListener('click', () => {
        const surface = byId('ad-surface');
        if (surface) surface.dataset.loading = t('alertDesign.working');
      });
      window.addEventListener('message', ({ origin, source, data }) => {
        const surface = byId('ad-surface');
        if (!surface || !surface.dataset.loading || origin !== location.origin ||
            source !== byId('ad-frame')?.contentWindow || data?.source !== 'alert-show-stage') return;
        if (data.type === 'ready') delete surface.dataset.loading;
        if (data.type === 'error') surface.dataset.loading = t('alertDesign.loadError');
      });
      open.disabled = false;
      open.click();
    } catch {
      byId('demo-note').textContent = copy[5];
    }
  });
})();
