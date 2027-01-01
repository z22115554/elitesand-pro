/**
 * 控制面板：客製歌詞模板（匯入、確認框、選擇器卡片、模板自己的設定、移除、開發者模式）。
 *
 * 跟既有面板的接點刻意壓到最少：
 *   - 卡片用程式插進 #template-buttons 的最後面（不動既有卡片的結構）
 *   - lyric-extras.js 只多兩個掛鉤：getTemplateUI() 找不到時問 templateUI()；
 *     syncTemplateButtons() 最後呼叫 afterSync()，這裡依 manifest 的「沿用設定」顯示／隱藏欄位
 *   - 設定讀寫走 lyric-extras.js 交出的 window.LyricSettingsBridge
 * 介面文字六語都放在這支檔案自己的字典裡（不改共用的 i18n.js，避免跟其他分支衝突）。
 *
 * 這支在 lyric-extras.js 之前載入、同步插入已安裝模板的卡片，模板選擇器初始化時就看得到它們。
 */
(function () {
  'use strict';

  const Schema = window.CustomTemplateSchema;
  const Defaults = window.LyricTemplateDefaults;
  if (!Schema || !Defaults || !Defaults.registerCustomTemplate) return;

  // ─── 六語字典 ───
  const L = ['zh-TW', 'en', 'ja', 'ko', 'zh-CN', 'es'];
  const DICT = {
    badge: ['自訂', 'Custom', 'カスタム', '커스텀', '自定义', 'Personalizada'],
    madeFor: ['為 {name} 製作', 'Made for {name}', '{name} さん専用', '{name} 전용', '为 {name} 制作', 'Para {name}'],
    byAuthor: ['作者：{name}', 'By {name}', '作者：{name}', '제작: {name}', '作者：{name}', 'De {name}'],
    importBtn: ['匯入客製模板…', 'Import custom template…', 'カスタムテンプレートを読み込む…', '커스텀 템플릿 가져오기…', '导入自定义模板…', 'Importar plantilla personalizada…'],
    dropHint: ['也可以直接把 .estemplate 檔拖進面板。', 'You can also drag a .estemplate file onto the panel.', '.estemplate ファイルをパネルにドラッグしても読み込めます。', '.estemplate 파일을 패널에 끌어다 놓아도 됩니다.', '也可以直接把 .estemplate 文件拖进面板。', 'También puedes arrastrar un archivo .estemplate al panel.'],
    dropOverlay: ['放開以匯入客製模板', 'Drop to import the custom template', 'ドロップしてカスタムテンプレートを読み込む', '놓으면 커스텀 템플릿을 가져옵니다', '松开以导入自定义模板', 'Suelta el archivo para importar la plantilla'],
    manage: ['管理客製模板', 'Manage custom templates', 'カスタムテンプレートの管理', '커스텀 템플릿 관리', '管理自定义模板', 'Administrar plantillas personalizadas'],
    none: ['還沒有安裝客製模板。', 'No custom templates installed yet.', 'カスタムテンプレートはまだありません。', '설치된 커스텀 템플릿이 없습니다.', '还没有安装自定义模板。', 'Aún no hay plantillas personalizadas instaladas.'],
    remove: ['移除', 'Remove', '削除', '제거', '移除', 'Eliminar'],
    version: ['版本 {v}', 'Version {v}', 'バージョン {v}', '버전 {v}', '版本 {v}', 'Versión {v}'],
    checking: ['正在檢查檔案…', 'Checking the file…', 'ファイルを確認しています…', '파일을 확인하는 중…', '正在检查文件…', 'Comprobando el archivo…'],
    confirmTitleNew: ['安裝客製模板', 'Install custom template', 'カスタムテンプレートをインストール', '커스텀 템플릿 설치', '安装自定义模板', 'Instalar plantilla personalizada'],
    confirmTitleUpdate: ['更新客製模板', 'Update custom template', 'カスタムテンプレートを更新', '커스텀 템플릿 업데이트', '更新自定义模板', 'Actualizar plantilla personalizada'],
    install: ['安裝', 'Install', 'インストール', '설치', '安装', 'Instalar'],
    update: ['更新', 'Update', '更新', '업데이트', '更新', 'Actualizar'],
    cancel: ['取消', 'Cancel', 'キャンセル', '취소', '取消', 'Cancelar'],
    signedOk: ['簽章已驗證：檔案來自信任的作者，內容沒有被改過。', 'Signature verified: from a trusted author and unmodified.', '署名を確認しました：信頼できる作者のもので、改変されていません。', '서명 확인됨: 신뢰할 수 있는 제작자의 파일이며 변경되지 않았습니다.', '签名已验证：文件来自信任的作者，内容没有被改动。', 'Firma verificada. El archivo procede de un autor de confianza y no se ha modificado.'],
    testKey: ['這個檔案是用「測試金鑰」簽的，只能在開發環境安裝。', 'This file is signed with the test key and only installs in development.', 'このファイルはテスト用の鍵で署名されています（開発環境専用）。', '이 파일은 테스트 키로 서명되어 개발 환경에서만 설치됩니다.', '这个文件是用“测试密钥”签的，只能在开发环境安装。', 'El archivo está firmado con la clave de prueba y solo se puede instalar en el entorno de desarrollo.'],
    updateFrom: ['將從 {from} 更新為 {to}；你對這個模板的設定會保留。', 'Updates {from} → {to}. Your settings for this template are kept.', '{from} から {to} に更新します。このテンプレートの設定はそのまま残ります。', '{from}에서 {to}(으)로 업데이트합니다. 이 템플릿 설정은 유지됩니다.', '将从 {from} 更新为 {to}；你对这个模板的设置会保留。', 'Actualización de {from} a {to}. Se conservarán tus ajustes de la plantilla.'],
    downgrade: ['注意：要安裝的版本 {to} 比目前的 {from} 舊。', 'Note: {to} is older than the installed {from}.', '注意：{to} は現在の {from} より古いバージョンです。', '주의: {to}은(는) 설치된 {from}보다 오래된 버전입니다.', '注意：要安装的版本 {to} 比当前的 {from} 旧。', 'Aviso: la versión {to} es anterior a la que tienes instalada ({from}).'],
    same: ['這個版本已經安裝過了，重新安裝不會改變任何東西。', 'This exact version is already installed.', 'このバージョンはすでにインストールされています。', '이 버전은 이미 설치되어 있습니다.', '这个版本已经安装过了。', 'Ya tienes instalada esta versión.'],
    uses: ['沿用設定：{list}', 'Uses your settings for: {list}', '使う設定：{list}', '사용하는 설정: {list}', '沿用设置：{list}', 'Usa tus ajustes de {list}'],
    ownOptions: ['模板自己的設定', 'Template options', 'テンプレート独自の設定', '템플릿 전용 설정', '模板自己的设置', 'Opciones de la plantilla'],
    installed: ['已安裝「{name}」', 'Installed “{name}”', '「{name}」をインストールしました', '“{name}” 설치 완료', '已安装“{name}”', 'Se instaló «{name}»'],
    updated: ['已更新「{name}」為 {v}', 'Updated “{name}” to {v}', '「{name}」を {v} に更新しました', '“{name}”을(를) {v}(으)로 업데이트했습니다', '已将“{name}”更新为 {v}', 'Se actualizó «{name}» a la versión {v}'],
    removed: ['已移除「{name}」', 'Removed “{name}”', '「{name}」を削除しました', '“{name}” 제거됨', '已移除“{name}”', 'Se eliminó «{name}»'],
    removeTitle: ['移除客製模板？', 'Remove custom template?', 'カスタムテンプレートを削除しますか？', '커스텀 템플릿을 제거할까요?', '移除自定义模板？', '¿Eliminar la plantilla personalizada?'],
    removeSummary: ['「{name}」與它的設定會從這台電腦移除。', '“{name}” and its settings will be removed from this computer.', '「{name}」とその設定をこのパソコンから削除します。', '“{name}”과(와) 해당 설정이 이 컴퓨터에서 제거됩니다.', '“{name}”与它的设置会从这台电脑移除。', 'Se eliminarán «{name}» y sus ajustes de este equipo.'],
    removeImpact: ['如果正在使用，歌詞畫面會改回經典疊層。之後可以再匯入同一個檔案。', 'If it is in use, the lyrics switch back to Classic. You can import the file again later.', '使用中の場合、歌詞はクラシックに戻ります。同じファイルを後で読み込み直せます。', '사용 중이면 가사가 클래식으로 돌아갑니다. 나중에 같은 파일을 다시 가져올 수 있습니다.', '如果正在使用，歌词画面会改回经典叠层。之后可以再导入同一个文件。', 'Si la estás usando, la letra volverá a la plantilla clásica. Puedes volver a importar el archivo más adelante.'],
    fault: ['客製模板「{name}」在歌詞畫面出錯，已自動改用經典疊層顯示。', 'Custom template “{name}” failed on the lyrics output and fell back to Classic.', 'カスタムテンプレート「{name}」でエラーが起きたため、クラシックに切り替えました。', '커스텀 템플릿 “{name}”에서 오류가 나 클래식으로 전환했습니다.', '自定义模板“{name}”在歌词画面出错，已自动改用经典叠层显示。', 'Falló la plantilla personalizada «{name}» en la salida de letras. Se ha vuelto a la plantilla clásica.'],
    faultBadge: ['出錯，已暫時改用經典疊層', 'Error — showing Classic for now', 'エラー：一時的にクラシック表示', '오류: 임시로 클래식 표시', '出错，已暂时改用经典叠层', 'Error. Se muestra la plantilla clásica.'],
    status_needsApp: ['需要更新程式才能使用', 'Update the app to use this', '使うにはアプリの更新が必要です', '사용하려면 앱을 업데이트하세요', '需要更新程序才能使用', 'Actualiza la aplicación para usar esta plantilla'],
    status_needsTpl: ['需要作者更新模板', 'Needs an updated template from its author', '作者によるテンプレート更新が必要です', '제작자의 템플릿 업데이트가 필요합니다', '需要作者更新模板', 'El autor debe actualizar la plantilla'],
    status_damaged: ['檔案已損毀或被改過，請重新匯入', 'Files are damaged or modified — import it again', 'ファイルが壊れているか改変されています。読み込み直してください', '파일이 손상되었거나 변경되었습니다. 다시 가져오세요', '文件已损坏或被改动，请重新导入', 'Los archivos están dañados o modificados. Vuelve a importar la plantilla.'],
    status_untrusted: ['簽章金鑰已不受信任，無法使用', 'Its signing key is no longer trusted', '署名鍵が信頼されなくなりました', '서명 키를 더 이상 신뢰하지 않습니다', '签名密钥已不受信任，无法使用', 'La clave de firma ya no es de confianza'],
    devTitle: ['開發者模式', 'Developer mode', '開発者モード', '개발자 모드', '开发者模式', 'Modo de desarrollador'],
    devWarn: ['只給模板作者使用：會直接載入「沒有簽章」的本機資料夾，裡面的程式擁有跟面板相同的權限。不是你自己寫的資料夾不要打開。', 'For template authors only: loads an unsigned local folder whose code runs with the same access as this panel. Never use it with a folder you did not write.', 'テンプレート作者専用：署名のないローカルフォルダーを読み込み、その中のコードはこのパネルと同じ権限で動きます。自分で作ったフォルダー以外には使わないでください。', '템플릿 제작자 전용: 서명되지 않은 로컬 폴더를 불러오며, 그 코드는 이 패널과 같은 권한으로 실행됩니다. 직접 만든 폴더가 아니면 사용하지 마세요.', '只给模板作者使用：会直接加载“没有签名”的本机文件夹，里面的程序拥有跟面板相同的权限。不是你自己写的文件夹不要打开。', 'Solo para autores de plantillas. Carga una carpeta local sin firma y ejecuta su código con los mismos permisos que este panel. Usa únicamente carpetas con código que hayas escrito tú.'],
    devEnable: ['啟用開發者模式', 'Enable developer mode', '開発者モードを有効にする', '개발자 모드 사용', '启用开发者模式', 'Activar el modo de desarrollador'],
    devFolder: ['模板資料夾（完整路徑）', 'Template folder (full path)', 'テンプレートフォルダー（フルパス）', '템플릿 폴더(전체 경로)', '模板文件夹（完整路径）', 'Carpeta de la plantilla (ruta completa)'],
    devApply: ['套用', 'Apply', '適用', '적용', '应用', 'Aplicar'],
    devReload: ['重新載入', 'Reload', '再読み込み', '다시 불러오기', '重新加载', 'Volver a cargar'],
    devConfirmTitle: ['打開開發者模式？', 'Turn on developer mode?', '開発者モードをオンにしますか？', '개발자 모드를 켤까요?', '打开开发者模式？', '¿Activar el modo de desarrollador?'],
    devBadge: ['開發中', 'Dev', '開発中', '개발 중', '开发中', 'Desarrollo'],
    devLoaded: ['已載入開發中的模板「{name}」', 'Loaded dev template “{name}”', '開発中のテンプレート「{name}」を読み込みました', '개발 중인 템플릿 “{name}”을(를) 불러왔습니다', '已加载开发中的模板“{name}”', 'Se cargó la plantilla de desarrollo «{name}»'],
    devError: ['開發中的模板有問題：{msg}', 'Dev template problem: {msg}', '開発中のテンプレートに問題があります：{msg}', '개발 중인 템플릿에 문제가 있습니다: {msg}', '开发中的模板有问题：{msg}', 'Error en la plantilla de desarrollo: {msg}'],
    scopeNone: ['此模板不沿用其他歌詞設定。', 'This template does not use the other lyric settings.', 'このテンプレートは他の歌詞設定を使いません。', '이 템플릿은 다른 가사 설정을 사용하지 않습니다.', '此模板不沿用其他歌词设置。', 'Esta plantilla no usa los demás ajustes de letras.'],
    scopePrefix: ['可調：{list}。', 'Adjustable: {list}.', '調整できる項目：{list}。', '조절 가능: {list}.', '可调：{list}。', 'Puedes ajustar {list}.'],
    supportsPhonetic: ['支援拼音／諧音（依「歌詞顯示模式」）', 'Shows romaji/xieyin (follows the lyric display mode)', 'ローマ字／諧音に対応（歌詞表示モードに従う）', '로마자/해음 지원(가사 표시 모드를 따름)', '支持拼音／谐音（依“歌词显示模式”）', 'Muestra romaji o transcripción fonética según el modo de visualización de la letra'],
    descFallback: ['使用者匯入的客製歌詞模板。', 'A custom lyric template you imported.', '読み込んだカスタム歌詞テンプレートです。', '가져온 커스텀 가사 템플릿입니다.', '用户导入的自定义歌词模板。', 'Plantilla personalizada de letras que has importado.'],
    g_font: ['字型與字級', 'font and size', 'フォントとサイズ', '글꼴과 크기', '字体与字号', 'fuente y tamaño'],
    g_color: ['文字顏色', 'text colors', '文字色', '글자 색', '文字颜色', 'colores del texto'],
    g_position: ['九宮格位置與微調', 'position grid and nudge', '位置グリッドと微調整', '위치 격자와 미세 조정', '九宫格位置与微调', 'posición en la cuadrícula y ajuste fino'],
    g_layout: ['邊距與最大寬度', 'margins and max width', '余白と最大幅', '여백과 최대 너비', '边距与最大宽度', 'márgenes y ancho máximo'],
    g_typography: ['對齊、行高與字距', 'alignment, line height and spacing', '揃え・行間・字間', '정렬·줄 간격·자간', '对齐、行高与字距', 'alineación, interlineado y espaciado'],
    g_shadow: ['文字陰影', 'text shadow', '文字の影', '글자 그림자', '文字阴影', 'sombra del texto'],
    g_effects: ['描邊、發光與背景框', 'outline, glow and text box', '縁取り・グロー・背景ボックス', '외곽선·발광·배경 상자', '描边、发光与背景框', 'contorno, resplandor y cuadro de texto'],
    g_phonetic: ['拼音／諧音外觀', 'romaji/xieyin look', 'ローマ字／諧音の見た目', '로마자/해음 모양', '拼音／谐音外观', 'aspecto del romaji y de la transcripción fonética'],
    g_intensity: ['動畫強度', 'animation intensity', 'アニメーションの強さ', '애니메이션 강도', '动画强度', 'intensidad de la animación'],
    e_generic: ['無法匯入：{code}', 'Could not import: {code}', '読み込めませんでした：{code}', '가져올 수 없습니다: {code}', '无法导入：{code}', 'No se pudo importar la plantilla: {code}'],
    e_SVG_UNSUPPORTED: ['{file} 請匯出為靜態 SVG，使用基本圖形和行內樣式，並移除外部素材。', 'Export {file} as a static SVG with basic shapes, inline presentation styles and self-contained artwork.', '{file} は基本図形とインラインスタイルを使い、外部素材を含まない静的 SVG で書き出してください。', '{file}을 기본 도형과 인라인 스타일을 사용하는 정적 SVG로 내보내고 외부 리소스를 제거하세요.', '{file} 请导出为静态 SVG，使用基本图形和行内样式，并移除外部素材。', 'Exporta {file} como SVG estático con formas básicas, estilos en línea y todos los recursos integrados.'],
    e_WEBM_UNSUPPORTED: ['{file} 請匯出為 30 秒以內的 WebM，使用單一 VP8／VP9 影像軌並移除音軌。', 'Export {file} as a WebM up to 30 seconds long with one VP8 or VP9 video track and no audio track.', '{file} は30秒以内、VP8／VP9 映像トラック1本、音声トラックなしの WebM で書き出してください。', '{file}을 음성 트랙 없이 VP8 또는 VP9 영상 트랙 하나만 포함한 30초 이하의 WebM으로 내보내세요.', '{file} 请导出为 30 秒以内的 WebM，使用单一 VP8／VP9 视频轨并移除音轨。', 'Exporta {file} como WebM de hasta 30 segundos, con una sola pista de video VP8 o VP9 y sin audio.'],
    e_FILE_TOO_LARGE: ['{file} 超過這類檔案的上限 {limit}。', '{file} exceeds the {limit} size limit for this type of file.', '{file} はこの形式の上限 {limit} を超えています。', '{file}이 이 형식의 크기 제한({limit})을 초과합니다.', '{file} 超过此类文件的上限 {limit}。', 'El archivo {file} supera el límite de {limit} para este tipo de archivo.'],
    e_PACKAGE_UNSIGNED: ['這個檔案沒有簽章，不能安裝。客製模板必須由作者簽章後發送。', 'This file is not signed and cannot be installed.', 'このファイルには署名がないためインストールできません。', '서명되지 않은 파일이라 설치할 수 없습니다.', '这个文件没有签名，不能安装。', 'El archivo no está firmado y no se puede instalar.'],
    e_SIGNATURE_INVALID: ['簽章不正確：檔案可能被改過，或不是作者發出的版本。', 'The signature is invalid: the file may have been modified.', '署名が正しくありません。ファイルが改変された可能性があります。', '서명이 올바르지 않습니다. 파일이 변경되었을 수 있습니다.', '签名不正确：文件可能被改动过。', 'La firma no es válida. Es posible que se haya modificado el archivo.'],
    e_SIGNATURE_KEY_UNTRUSTED: ['簽章的金鑰不在這版程式的信任清單裡。', 'It is signed with a key this app does not trust.', 'このアプリが信頼していない鍵で署名されています。', '이 앱이 신뢰하지 않는 키로 서명되었습니다.', '签名的密钥不在这版程序的信任清单里。', 'La aplicación no reconoce como fiable la clave con la que se firmó el archivo.'],
    e_PACKAGE_TAMPERED: ['檔案內容跟簽章對不上，已拒絕（可能在傳送途中被改過）。', 'The contents do not match the signature, so it was rejected.', '内容が署名と一致しないため拒否しました。', '내용이 서명과 일치하지 않아 거부되었습니다.', '文件内容跟签名对不上，已拒绝。', 'Se rechazó el archivo porque el contenido no coincide con la firma.'],
    e_PACKAGE_NOT_ZIP: ['這不是客製模板檔（.estemplate）。', 'This is not a custom template file (.estemplate).', 'カスタムテンプレートファイル（.estemplate）ではありません。', '커스텀 템플릿 파일(.estemplate)이 아닙니다.', '这不是自定义模板文件（.estemplate）。', 'El archivo no es una plantilla personalizada (.estemplate).'],
    e_PACKAGE_WRONG_EXTENSION: ['請選擇 .estemplate 檔。', 'Please choose a .estemplate file.', '.estemplate ファイルを選んでください。', '.estemplate 파일을 선택하세요.', '请选择 .estemplate 文件。', 'Selecciona un archivo .estemplate.'],
    e_PACKAGE_TOO_LARGE: ['檔案太大（上限 {maxMb} MB）。', 'The file is too large (max {maxMb} MB).', 'ファイルが大きすぎます（上限 {maxMb} MB）。', '파일이 너무 큽니다(최대 {maxMb}MB).', '文件太大（上限 {maxMb} MB）。', 'El archivo es demasiado grande. El límite es de {maxMb} MB.'],
    e_PATH_INVALID: ['檔案裡有不安全的路徑（{path}），已拒絕。', 'The file contains an unsafe path ({path}).', '安全でないパス（{path}）が含まれています。', '안전하지 않은 경로({path})가 있습니다.', '文件里有不安全的路径（{path}），已拒绝。', 'El archivo contiene una ruta no segura ({path}).'],
    e_ID_CONFLICT_BUILTIN: ['模板 id 跟內建模板相同，不能安裝。', 'Its id collides with a built-in template.', 'ID が内蔵テンプレートと重複しています。', 'ID가 기본 템플릿과 겹칩니다.', '模板 id 跟内置模板相同，不能安装。', 'El identificador coincide con el de una plantilla integrada.'],
    e_PACKAGE_EMPTY: ['沒有讀到模板檔案，請重新選取原始檔。', 'No template file was read. Select the original file again.', 'テンプレートを読み取れませんでした。元のファイルを選び直してください。', '템플릿 파일을 읽지 못했습니다. 원본 파일을 다시 선택하세요.', '没有读到模板文件，请重新选择原始文件。', 'No se pudo leer la plantilla. Vuelve a seleccionar el archivo original.'],
    e_PACKAGE_CORRUPT: ['無法讀取模板壓縮內容。請向作者重新取得原始檔。', 'The template archive could not be read. Get a fresh copy from its author.', 'テンプレートの圧縮内容を読み取れません。作者から元のファイルを取得し直してください。', '템플릿 압축 파일을 읽을 수 없습니다. 제작자에게 원본을 다시 받으세요.', '无法读取模板压缩内容。请向作者重新获取原始文件。', 'No se pudo leer el paquete de la plantilla. Pide otra copia al autor.'],
    e_INSPECT_UNAVAILABLE: ['無法完成模板檢查，尚未送出安裝。請確認聲嶼已連線，再重新匯入。', 'The template could not be checked. No install request was sent. Reconnect to Elitesand Pro and try importing again.', 'テンプレートを確認できませんでした。インストール要求は送信されていません。接続してから再度読み込んでください。', '템플릿을 확인하지 못해 설치 요청을 보내지 않았습니다. 연결 후 다시 가져오세요.', '无法完成模板检查，尚未发送安装。请确认声屿已连接，再重新导入。', 'No se pudo comprobar la plantilla. No se envió la solicitud de instalación. Vuelve a conectarte a Elitesand Pro e intenta importarla de nuevo.'],
    e_REPLACEMENT_NEEDS_APP_UPDATE: ['已保留可用的舊版模板。請先更新聲嶼，再匯入這個新版模板。', 'Your working template was kept. Update Elitesand Pro, then import the new template again.', '使用できる既存のテンプレートは保持しました。アプリを更新してから、新しいテンプレートをもう一度読み込んでください。', '사용 가능한 기존 템플릿을 유지했습니다. 앱을 업데이트한 뒤 새 템플릿을 다시 가져오세요.', '已保留可用的旧版模板。请先更新声屿，再导入这个新版模板。', 'Se conservó tu plantilla actual. Actualiza Elitesand Pro y vuelve a importar la nueva plantilla.'],
    e_REPLACEMENT_NEEDS_TEMPLATE_UPDATE: ['已保留可用的舊版模板。請向作者取得支援目前聲嶼版本的模板。', 'Your working template was kept. Ask the author for a template that supports this app version.', '使用できる既存のテンプレートは保持しました。このアプリのバージョンに対応するテンプレートを作者に依頼してください。', '사용 가능한 기존 템플릿을 유지했습니다. 현재 앱 버전을 지원하는 템플릿을 제작자에게 요청하세요.', '已保留可用的旧版模板。请向作者获取支持当前声屿版本的模板。', 'Se conservó tu plantilla actual. Pide al autor una plantilla compatible con esta versión de la aplicación.'],
    e_INDEX_READ_UNAVAILABLE: ["已安裝的模板清單暫時無法讀取。本次不會安裝或移除模板。請排除檔案占用或讀取權限問題，重新啟動聲嶼後再試。", "The installed template list could not be read. No templates will be installed or removed. Resolve any file locks or read permission issues, restart Elitesand Pro, and try again.", "インストール済みテンプレート一覧を読み込めません。テンプレートのインストールや削除は行いません。ファイルの使用状況や読み取り権限を確認し、Elitesand Pro を再起動してからお試しください。", "설치된 템플릿 목록을 읽을 수 없습니다. 템플릿을 설치하거나 제거하지 않습니다. 파일 사용 여부 또는 읽기 권한 문제를 해결한 후 Elitesand Pro를 다시 시작하여 시도하세요.", "已安装的模板列表暂时无法读取。本次不会安装或移除模板。请解决文件占用或读取权限问题，重新启动声屿后重试。", 'No se pudo leer la lista de plantillas instaladas. No se instalará ni se eliminará ninguna plantilla. Comprueba que los archivos no estén bloqueados y que tengas permisos de lectura. Reinicia Elitesand Pro e inténtalo de nuevo.'],
    e_INSTALL_WRITE_FAILED: ['模板已通過檢查，但無法寫入安裝資料。請確認本機儲存空間和寫入權限後再匯入。', 'The template passed inspection, but the installation could not be written. Check local storage space and write permissions before importing again.', 'テンプレートの検査は通りましたが、インストールデータを書き込めません。空き容量と書き込み権限を確認してください。', '템플릿 검사는 통과했지만 설치 데이터를 쓰지 못했습니다. 저장 공간과 쓰기 권한을 확인하세요.', '模板已通过检查，但无法写入安装数据。请确认本机存储空间和写入权限后再导入。', 'La plantilla pasó la comprobación, pero no se pudo guardar la instalación. Comprueba el espacio disponible y los permisos de escritura antes de volver a importarla.'],
    e_INSTALL_UNCONFIRMED: ['無法確認模板是否已安裝。請先查看模板清單，再決定是否重新匯入。', 'The template installation could not be confirmed. Check the template list before importing again.', 'インストールを確認できませんでした。再度読み込む前にテンプレート一覧を確認してください。', '템플릿 설치를 확인할 수 없습니다. 다시 가져오기 전에 템플릿 목록을 확인하세요.', '无法确认模板是否已安装。请先查看模板列表，再决定是否重新导入。', 'No se pudo confirmar la instalación. Consulta la lista de plantillas antes de volver a importar el archivo.'],
    e_PIN_RATE_LIMITED: ['PIN 嘗試次數過多，請稍後再試。', 'Too many PIN attempts. Try again later.', 'PIN の試行回数が多すぎます。しばらくしてからお試しください。', 'PIN 시도 횟수가 너무 많습니다. 나중에 다시 시도하세요.', 'PIN 尝试次数过多，请稍后再试。', 'Demasiados intentos de introducir el PIN. Inténtalo más tarde.'],
    e_CONTROLLER_PAIRING_REQUIRED: ['請先完成控制面板配對，再匯入模板。', 'Pair the control panel before importing a template.', 'テンプレートを読み込むには、先に操作パネルをペアリングしてください。', '템플릿을 가져오기 전에 제어 패널을 페어링하세요.', '请先完成控制面板配对，再导入模板。', 'Vincula el panel de control antes de importar una plantilla.'],
    e_INSTALL_TARGET_CHANGED: ['確認期間模板的安裝狀態已變更。本次未安裝，請重新匯入並確認版本。', 'This import was canceled because the template’s installation status changed. Import again and check the version.', '確認中にテンプレートのインストール状態が変わったため、今回はインストールしませんでした。もう一度読み込んでバージョンを確認してください。', '확인 중에 템플릿 설치 상태가 변경되어 설치하지 않았습니다. 다시 가져와서 버전을 확인하세요.', '确认期间模板的安装状态已更改。本次未安装，请重新导入并确认版本。', 'Cambió el estado de instalación de la plantilla durante la confirmación. Se canceló la importación. Vuelve a importarla y comprueba la versión.'],
    e_INSTALL_TOKEN_EXPIRED: ['確認逾時，請重新匯入一次。', 'The confirmation expired. Please import again.', '確認の有効期限が切れました。もう一度読み込んでください。', '확인 시간이 지났습니다. 다시 가져오세요.', '确认超时，请重新导入一次。', 'Se agotó el tiempo de confirmación. Vuelve a importar la plantilla.'],
    e_PIN_REQUIRED: ['需要正確的 PIN 才能執行此操作', 'The correct PIN is required for this action.', 'この操作には正しい PIN が必要です。', '이 작업에는 올바른 PIN이 필요합니다.', '需要正确的 PIN 才能执行此操作', 'Introduce el PIN correcto para realizar esta acción.'],
    e_DEV_LOCAL_ONLY: ['開發者模式只能在這台電腦上的面板設定。', 'Developer mode can only be set from the panel on this computer.', '開発者モードはこのパソコンのパネルからのみ設定できます。', '개발자 모드는 이 컴퓨터의 패널에서만 설정할 수 있습니다.', '开发者模式只能在这台电脑上的面板设置。', 'El modo de desarrollador solo se puede configurar desde el panel de este equipo.'],
  };
  function locIndex() {
    const cur = (window.I18n && window.I18n.current && window.I18n.current()) || 'zh-TW';
    const i = L.indexOf(/^es(?:[-_]|$)/i.test(cur) ? 'es' : cur);
    return i < 0 ? 0 : i;
  }
  function tr(key, vars) {
    const row = DICT[key];
    let s = row ? (row[locIndex()] || row[0]) : key;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
    return s;
  }
  function errorText(code, params) {
    return DICT[`e_${code}`] ? tr(`e_${code}`, params || {}) : tr('e_generic', { code });
  }
  function nameOf(t) { return Schema.pickLocalized(t.name, L[locIndex()]) || t.id; }
  function toastError(msg) { toast(msg, 'error'); }
  function toastWarn(msg) { toast(msg, 'warning'); }
  function toast(msg, type) {
    const el = document.getElementById('app-toast');
    if (window.AppShared && typeof window.AppShared.showToast === 'function') { window.AppShared.showToast(msg, type || 'info'); return; }
    if (!el) { console.log('[CustomTemplate]', msg); return; }
    el.textContent = msg;
    el.classList.add('visible');
    setTimeout(() => el.classList.remove('visible'), 3200);
  }
  function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of children) if (c) el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    return el;
  }
  function fetchPin(url, options) {
    if (window.PinAuth && typeof window.PinAuth.fetchWithPin === 'function') return window.PinAuth.fetchWithPin(url, options);
    return fetch(url, options);
  }

  // ─── 狀態 ───
  let list = Array.isArray(window.ElitesandCustomTemplateList) ? window.ElitesandCustomTemplateList : [];
  let devState = null;
  let indexReadUnavailable = false;
  const faulted = new Set();
  let ready = false;

  function byId(id) { return list.find((t) => t.id === id && !t.shadowedByDev) || list.find((t) => t.id === id) || null; }

  function syncRegistrations() {
    const wanted = new Set(list.filter((t) => t.loadable && !t.shadowedByDev).map((t) => t.id));
    for (const id of Defaults.TEMPLATE_IDS.slice()) {
      if (Defaults.isCustomTemplate(id) && !wanted.has(id)) Defaults.unregisterCustomTemplate(id);
    }
    for (const t of list) {
      if (!wanted.has(t.id) || t.shadowedByDev) continue;
      Defaults.registerCustomTemplate(t.id, Schema.templateOverrides(t), { positionable: t.inherits.includes('position') });
    }
  }

  // ─── 卡片 ───
  function statusLabel(t) {
    if (t.status === 'needs-app-update') return tr('status_needsApp');
    if (t.status === 'needs-template-update') return tr('status_needsTpl');
    if (t.status === 'damaged') return tr('status_damaged');
    if (t.status === 'untrusted') return tr('status_untrusted');
    return '';
  }
  function cardSubtitle(t) {
    return t.madeFor ? tr('madeFor', { name: t.madeFor }) : tr('byAuthor', { name: t.author });
  }
  function buildCard(t) {
    const label = statusLabel(t);
    const card = h('button', {
      class: 'lyric-template-card ct-card',
      'data-template': t.id,
      'data-ct-card': '1',
      type: 'button',
      role: 'radio',
      'aria-checked': 'false',
      title: `${nameOf(t)} — ${cardSubtitle(t)}`,
      'data-i18n-skip': '1',
    },
    h('span', { class: 'style-thumb-preview ct-thumb', 'aria-hidden': 'true' }, h('img', { src: t.previewUrl, alt: '', loading: 'lazy' })),
    h('strong', { text: nameOf(t) }),
    h('span', { class: 'ct-sub', text: label || cardSubtitle(t) }));
    const badge = h('em', { class: 'ct-badge', text: t.dev ? tr('devBadge') : tr('badge') });
    card.insertBefore(badge, card.firstChild);
    if (!t.loadable) {
      card.disabled = true;
      card.classList.add('ct-card--blocked');
      card.setAttribute('aria-disabled', 'true');
    }
    if (faulted.has(t.id)) {
      card.classList.add('ct-card--fault');
      card.appendChild(h('span', { class: 'ct-fault', text: tr('faultBadge') }));
    }
    return card;
  }
  function renderCards() {
    const hint = document.getElementById('ct-drop-hint');
    const button = document.getElementById('ct-import-btn');
    const message = indexReadUnavailable ? errorText('INDEX_READ_UNAVAILABLE') : tr('dropHint');
    if (hint) hint.textContent = message;
    // The compact panel hides the hint and shows the same message on hover.
    if (button) button.title = message;
    const picker = document.getElementById('template-buttons');
    if (!picker) return;
    const visible = list.filter((t) => !t.shadowedByDev);
    const existing = new Map(Array.from(picker.querySelectorAll('[data-ct-card]')).map((el) => [el.dataset.template, el]));
    for (const [id, el] of existing) if (!visible.some((t) => t.id === id)) el.remove();
    for (const t of visible) {
      const fresh = buildCard(t);
      if (ready) fresh.dataset.ctDynamic = '1';
      const old = existing.get(t.id);
      if (old) {
        if (old.dataset.ctDynamic !== '1' && ready) {
          // 初始化時就存在的卡片由 lyric-extras.js 綁了 click；換成新元素時改由這裡處理
        }
        old.replaceWith(fresh);
      } else picker.appendChild(fresh);
    }
    if (window.LyricSettingsBridge) window.LyricSettingsBridge.refresh();
    renderManageList();
  }

  // 安裝後才出現的卡片（或重畫過的卡片）lyric-extras.js 沒綁到，這裡用委派處理點擊。
  function onPickerClick(event) {
    const card = event.target.closest && event.target.closest('[data-ct-card][data-ct-dynamic="1"]');
    if (!card || card.disabled) return;
    if (window.LyricSettingsBridge) window.LyricSettingsBridge.select(card.dataset.template);
  }

  // ─── 給 lyric-extras.js 的掛鉤 ───
  function scopeText(t) {
    const groups = t.inherits.filter((g) => DICT[`g_${g}`]).map((g) => tr(`g_${g}`));
    const parts = [];
    if (groups.length) parts.push(tr('scopePrefix', { list: groups.join(L[locIndex()] === 'es' ? ', ' : '、') }));
    else parts.push(tr('scopeNone'));
    if (t.supports && (t.supports.romaji || t.supports.xieyin)) parts.push(tr('supportsPhonetic'));
    return parts.join(' ');
  }
  function templateUI(id) {
    const t = byId(id);
    if (!t) return null;
    return {
      label: nameOf(t),
      description: Schema.pickLocalized(t.description, L[locIndex()]) || tr('descFallback'),
      scope: scopeText(t),
      positionMode: t.inherits.includes('position') ? 'grid' : 'fixed',
      supportsIntensity: t.inherits.includes('intensity'),
      supportsClassicControls: false,
    };
  }

  // 每個沿用群組在面板上對應的欄位
  const GROUP_FIELDS = {
    font: ['font-family-fields', 'particle-fontsize-field', 'particle-fontweight-field'],
    color: ['ls-active-color-field'],
    layout: ['padding-x-field', 'padding-y-field', 'max-width-field'],
    typography: ['classic-only-typography', 'letter-spacing-field'],
    shadow: ['shared-lyric-shadow-field'],
    effects: ['classic-only-advanced-effects'],
    phonetic: ['romaji-xieyin-card'],
    intensity: ['intensity-field'],
  };
  // 經典疊層專屬、客製模板一律用不到的欄位（在「進階效果」區塊裡跟描邊等混在一起）
  const CLASSIC_ONLY_INPUTS = ['ls-active-scale', 'ls-history-lines', 'ls-history-fontsize', 'ls-history-opacity'];
  // lyric-extras.js 每次都會重新決定大部分欄位的顯示；只有它從來不碰的欄位（最大寬度、文字顏色列、
  // 進階效果裡的經典專屬欄位）要由這裡記下來，切回內建模板時還原。
  const hiddenByUs = new Set();
  const UNCONTROLLED_IDS = new Set(['max-width-field']);
  function setHidden(el, hidden, uncontrolled) {
    if (!el) return;
    if (hidden && !el.hidden && (uncontrolled || UNCONTROLLED_IDS.has(el.id))) hiddenByUs.add(el);
    el.hidden = hidden;
  }
  function afterSync(settings) {
    const t = settings && Defaults.isCustomTemplate(settings.template) ? byId(settings.template) : null;
    // 回到內建模板：把我們額外藏起來的欄位還原（其他欄位由 lyric-extras.js 自己決定）
    for (const el of hiddenByUs) el.hidden = false;
    hiddenByUs.clear();
    const optionsBox = document.getElementById('custom-template-options');
    if (!t) { if (optionsBox) optionsBox.hidden = true; return; }
    const groups = new Set(t.inherits);
    for (const [group, ids] of Object.entries(GROUP_FIELDS)) {
      for (const id of ids) setHidden(document.getElementById(id), !groups.has(group));
    }
    setHidden(document.getElementById('ls-color')?.closest('.field'), !groups.has('color'), true);
    const effectsCard = document.getElementById('classic-only-advanced-effect-card');
    setHidden(effectsCard, !(groups.has('shadow') || groups.has('effects')));
    if (groups.has('effects')) {
      for (const inputId of CLASSIC_ONLY_INPUTS) {
        setHidden(document.getElementById(inputId)?.closest('.field'), true, true);
      }
    }
    const phoneticMode = document.getElementById('classic-only-display-mode');
    setHidden(phoneticMode, !(t.supports && (t.supports.romaji || t.supports.xieyin)));
    // 位置：沿用就用經典疊層的九宮格＋微調；不沿用整欄收起
    const positionable = groups.has('position');
    setHidden(document.getElementById('lyric-pos-field'), !positionable);
    setHidden(document.getElementById('lyric-pos-grid-wrap'), !positionable);
    setHidden(document.getElementById('ls-pos-grid'), !positionable);
    setHidden(document.getElementById('lyric-pos-buttons'), true);
    for (const id of ['style-preset-field', 'style-tune-field']) setHidden(document.getElementById(id), true);
    renderOptions(t, settings);
  }

  // ─── 模板自己的設定：依宣告自動產生控制項 ───
  // 精簡版面（output-slim.js）會把模板選擇器搬到「選一個樣子」區塊、其他欄位收進各分組；
  // 匯入工具列、模板自己的設定、管理清單要跟著放在選擇器正下方，才看得到。
  // 2026-11-28：匯入／管理不是常用功能，精簡版面改放在「選一個樣子」這一區最後面；
  // 模板自己的設定仍緊貼在選擇器（與「全部 N 種」按鈕）下面。
  function placeUnderPicker() {
    const picker = document.getElementById('template-buttons');
    if (!picker || !picker.parentElement) return;
    const section = picker.closest('.oslim-section');
    if (section) {
      let anchor = picker;
      const next = picker.nextElementSibling;
      if (next && next.classList.contains('oslim-more-row')) anchor = next;
      const options = document.getElementById('custom-template-options');
      if (options && anchor.nextElementSibling !== options) anchor.insertAdjacentElement('afterend', options);
      for (const id of ['ct-toolbar', 'ct-manage']) {
        const node = document.getElementById(id);
        if (node) section.appendChild(node);
      }
      return;
    }
    let anchor = picker;
    for (const id of ['ct-toolbar', 'custom-template-options', 'ct-manage']) {
      const el = document.getElementById(id);
      if (!el) continue;
      if (anchor.nextElementSibling !== el) anchor.insertAdjacentElement('afterend', el);
      anchor = el;
    }
  }
  function renderOptions(t, settings) {
    let box = document.getElementById('custom-template-options');
    if (!box) {
      const anchor = document.getElementById('lyric-template-scope');
      if (!anchor) return;
      box = h('div', { class: 'field ct-options', id: 'custom-template-options', 'data-i18n-skip': '1' });
      anchor.insertAdjacentElement('afterend', box);
      placeUnderPicker();
    }
    const options = t.options || [];
    box.hidden = options.length === 0;
    const values = Schema.sanitizeOptions(options, settings.customOptions);
    const signature = JSON.stringify([t.id, t.rev, locIndex(), values]);
    if (box.dataset.sig === signature) return;
    box.dataset.sig = signature;
    box.textContent = '';
    if (!options.length) return;
    box.appendChild(h('label', { class: 'ct-options-title', text: tr('ownOptions') }));
    const loc = L[locIndex()];
    const commit = (key, value) => {
      const next = { ...Schema.sanitizeOptions(options, (window.LyricSettingsBridge && window.LyricSettingsBridge.current().customOptions) || {}), [key]: value };
      window.LyricSettingsBridge && window.LyricSettingsBridge.setCustomOptions(Schema.sanitizeOptions(options, next));
    };
    for (const opt of options) {
      const id = `ct-opt-${t.id}-${opt.key}`;
      const label = Schema.pickLocalized(opt.label, loc);
      const hint = opt.hint ? Schema.pickLocalized(opt.hint, loc) : '';
      const row = h('div', { class: `ct-option ct-option--${opt.type}` });
      const v = values[opt.key];
      if (opt.type === 'toggle') {
        const input = h('input', { id, type: 'checkbox', 'data-ct-option': opt.key });
        input.checked = !!v;
        input.addEventListener('change', () => commit(opt.key, input.checked));
        row.appendChild(h('div', { class: 'switch-row' },
          h('div', {}, h('div', { class: 'label', text: label }), hint ? h('div', { class: 'sub', text: hint }) : null),
          h('label', { class: 'switch' }, input, h('span', { class: 'track' }))));
      } else if (opt.type === 'range') {
        const valEl = h('span', { class: 'val', text: `${v}${opt.unit || ''}` });
        const input = h('input', { id, type: 'range', min: String(opt.min), max: String(opt.max), step: String(opt.step || 1), value: String(v), 'data-ct-option': opt.key });
        input.addEventListener('input', () => { valEl.textContent = `${input.value}${opt.unit || ''}`; commit(opt.key, Number(input.value)); });
        row.appendChild(h('label', { for: id }, h('span', { text: label }), ' ', valEl));
        row.appendChild(input);
        if (hint) row.appendChild(h('p', { class: 'field-hint', text: hint }));
      } else if (opt.type === 'select') {
        const select = h('select', { id, class: 'input', 'data-ct-option': opt.key });
        for (const c of opt.choices) {
          const o = h('option', { value: c.value, text: Schema.pickLocalized(c.label, loc) });
          if (c.value === v) o.selected = true;
          select.appendChild(o);
        }
        select.addEventListener('change', () => commit(opt.key, select.value));
        row.appendChild(h('label', { for: id, text: label }));
        row.appendChild(select);
        if (hint) row.appendChild(h('p', { class: 'field-hint', text: hint }));
      } else if (opt.type === 'color') {
        const input = h('input', { id, type: 'color', value: v, 'data-ct-option': opt.key });
        input.addEventListener('input', () => commit(opt.key, input.value));
        row.appendChild(h('label', { for: id, text: label }));
        row.appendChild(input);
        if (hint) row.appendChild(h('p', { class: 'field-hint', text: hint }));
      } else if (opt.type === 'text') {
        const input = h('input', { id, type: 'text', class: 'input', maxlength: String(opt.maxLength || 40), value: v, 'data-ct-option': opt.key });
        let timer = null;
        input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => commit(opt.key, input.value), 250); });
        row.appendChild(h('label', { for: id, text: label }));
        row.appendChild(input);
        if (hint) row.appendChild(h('p', { class: 'field-hint', text: hint }));
      }
      box.appendChild(row);
    }
  }

  // ─── 匯入工具列、管理清單、開發者模式 ───
  let fileInput = null;
  function buildToolbar() {
    const picker = document.getElementById('template-buttons');
    if (!picker || document.getElementById('ct-toolbar')) return;
    fileInput = h('input', { type: 'file', accept: '.estemplate', hidden: true, id: 'ct-file-input' });
    fileInput.addEventListener('change', () => {
      const file = fileInput.files && fileInput.files[0];
      fileInput.value = '';
      if (file) importFile(file);
    });
    const importBtn = h('button', { class: 'btn btn-sm', type: 'button', id: 'ct-import-btn', 'data-new-feature': 'custom-templates', 'data-new-placement': 'after', text: tr('importBtn'), onclick: () => fileInput.click() });
    const toolbar = h('div', { class: 'ct-toolbar', id: 'ct-toolbar', 'data-i18n-skip': '1' },
      importBtn,
      h('span', { class: 'field-hint ct-drop-hint', id: 'ct-drop-hint', text: tr('dropHint') }),
      fileInput);
    const manage = h('details', { class: 'collapse ct-manage', id: 'ct-manage', 'data-i18n-skip': '1' },
      h('summary', { id: 'ct-manage-summary', text: tr('manage') }),
      h('div', { class: 'collapse-body' }, h('div', { id: 'ct-manage-list', class: 'ct-manage-list' }), h('div', { id: 'ct-dev', class: 'ct-dev' })));
    picker.insertAdjacentElement('afterend', toolbar);
    toolbar.insertAdjacentElement('afterend', manage);
  }

  function renderManageList() {
    const box = document.getElementById('ct-manage-list');
    if (!box) return;
    box.textContent = '';
    const installed = list.filter((t) => !t.dev);
    if (indexReadUnavailable) box.appendChild(h('p', { class: 'field-hint ct-error', text: errorText('INDEX_READ_UNAVAILABLE') }));
    else if (!installed.length) box.appendChild(h('p', { class: 'field-hint', text: tr('none') }));
    for (const t of installed) {
      const status = statusLabel(t);
      box.appendChild(h('div', { class: 'ct-manage-row', 'data-ct-row': t.id },
        h('img', { src: t.previewUrl, alt: '', class: 'ct-manage-thumb' }),
        h('div', { class: 'ct-manage-info' },
          h('strong', { text: nameOf(t) }),
          h('span', { class: 'sub', text: `${tr('version', { v: t.version })} · ${cardSubtitle(t)}${status ? ` · ${status}` : ''}` })),
        h('button', { class: 'btn btn-sm btn-ghost', type: 'button', 'data-ct-remove': t.id, text: tr('remove'), onclick: () => removeTemplate(t) })));
    }
    renderDev();
  }

  function renderDev() {
    const box = document.getElementById('ct-dev');
    if (!box) return;
    box.textContent = '';
    if (!devState) return; // 不是本機面板：不顯示開發者模式
    const toggle = h('input', { type: 'checkbox', id: 'ct-dev-enabled' });
    toggle.checked = !!devState.enabled;
    const folder = h('input', { type: 'text', class: 'input', id: 'ct-dev-folder', value: devState.folder || '', placeholder: 'C:\\Users\\you\\my-template' });
    toggle.addEventListener('change', async () => {
      if (toggle.checked) {
        const ok = window.PanelConfirm ? await window.PanelConfirm.request({ title: tr('devConfirmTitle'), summary: tr('devWarn'), impact: tr('devFolder'), confirmLabel: tr('devEnable'), tone: 'danger' }) : false; // 彈窗資源缺失時寧可不做，也不跳瀏覽器原生對話框
        if (!ok) { toggle.checked = false; return; }
      }
      saveDev(toggle.checked, folder.value);
    });
    box.appendChild(h('p', { class: 'ct-dev-title', text: tr('devTitle') }));
    box.appendChild(h('p', { class: 'field-hint ct-dev-warn', text: tr('devWarn') }));
    box.appendChild(h('div', { class: 'switch-row' }, h('div', { class: 'label', text: tr('devEnable') }), h('label', { class: 'switch' }, toggle, h('span', { class: 'track' }))));
    box.appendChild(h('label', { for: 'ct-dev-folder', text: tr('devFolder') }));
    box.appendChild(h('div', { class: 'inline-row' }, folder,
      h('button', { class: 'btn btn-sm', type: 'button', id: 'ct-dev-apply', text: tr('devApply'), onclick: () => saveDev(toggle.checked, folder.value) }),
      h('button', { class: 'btn btn-sm', type: 'button', id: 'ct-dev-reload', text: tr('devReload'), disabled: !devState.enabled, onclick: reloadDev })));
    if (devState.error) box.appendChild(h('p', { class: 'field-hint ct-error', text: tr('devError', { msg: errorText(devState.error.code, devState.error.params) }) }));
  }

  async function saveDev(enabled, folder) {
    try {
      const res = await fetchPin('/api/custom-templates/dev', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled, folder }) });
      const data = await res.json();
      if (!res.ok || !data.ok) { toastError(errorText(data.code, data.params)); return; }
      devState = data.dev;
      applyList(data.templates);
      if (devState.template) toast(tr('devLoaded', { name: devState.template.id }));
      else if (devState.error) toastError(tr('devError', { msg: errorText(devState.error.code, devState.error.params) }));
    } catch (e) { toastError(errorText('UPLOAD_FAILED')); }
  }
  async function reloadDev() {
    try {
      const res = await fetchPin('/api/custom-templates/dev/reload', { method: 'POST' });
      const data = await res.json();
      if (!res.ok || !data.ok) { toastError(errorText(data.code, data.params)); return; }
      devState = data.dev;
      applyList(data.templates);
      if (devState.error) toastError(tr('devError', { msg: errorText(devState.error.code, devState.error.params) }));
    } catch (e) { toastError(errorText('UPLOAD_FAILED')); }
  }

  function applyList(next) {
    if (!Array.isArray(next)) return;
    list = next;
    syncRegistrations();
    renderCards();
  }

  async function refreshList() {
    try {
      const res = await fetch('/api/custom-templates', { cache: 'no-store' });
      const data = await res.json();
      if (data && data.ok) {
        indexReadUnavailable = data.indexReadUnavailable === true;
        devState = data.dev;
        applyList(data.templates);
      }
    } catch (_) { /* 伺服器暫時連不上：維持目前清單 */ }
  }

  // ─── 匯入：上傳檢查 → 確認框 → 安裝 ───
  let busy = false;
  const installRejections = new Set(['INSTALL_TOKEN_EXPIRED', 'INSTALL_TARGET_CHANGED', 'INDEX_READ_UNAVAILABLE', 'INSTALL_WRITE_FAILED', 'REPLACEMENT_NEEDS_APP_UPDATE', 'REPLACEMENT_NEEDS_TEMPLATE_UPDATE', 'PIN_REQUIRED', 'PIN_RATE_LIMITED', 'CONTROLLER_PAIRING_REQUIRED']);
  async function reportUnconfirmedInstall() {
    toastWarn(errorText('INSTALL_UNCONFIRMED'));
    await refreshList(); // Read-only: an equal version may already have been installed. Do not assume or retry.
  }

  async function importFile(file) {
    if (busy) return;
    busy = true;
    toast(tr('checking'));
    let installRequested = false;
    try {
      const fd = new FormData();
      fd.append('package', file, file.name);
      const res = await fetchPin('/api/custom-templates/inspect', { method: 'POST', body: fd });
      const data = await res.json().catch(() => null);
      if (!res.ok || data?.ok !== true || typeof data.token !== 'string' || !data.token || typeof data.template?.id !== 'string' || !Array.isArray(data.template.inherits)) {
        const code = data?.code && data.code !== 'UPLOAD_FAILED' ? data.code : 'INSPECT_UNAVAILABLE';
        toastError(errorText(code, data?.params)); return;
      }
      const accepted = await confirmInstall(data.template);
      if (!accepted) return;
      installRequested = true;
      const res2 = await fetchPin('/api/custom-templates/install', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: data.token }) });
      const done = await res2.json().catch(() => null);
      if (!res2.ok || done?.ok !== true || done.id !== data.template.id || done.version !== data.template.version || !Array.isArray(done.templates)) {
        if (installRejections.has(done?.code)) toastError(errorText(done.code));
        else await reportUnconfirmedInstall();
        return;
      }
      faulted.delete(done.id);
      applyList(done.templates);
      const name = nameOf(data.template);
      toast(done.updated ? tr('updated', { name, v: done.version }) : tr('installed', { name }));
    } catch (_) {
      if (installRequested) await reportUnconfirmedInstall();
      else toastError(errorText('INSPECT_UNAVAILABLE'));
    } finally {
      busy = false;
    }
  }

  let modal = null;
  function confirmInstall(t) {
    return new Promise((resolve) => {
      if (modal) modal.remove();
      const isUpdate = !!t.installed;
      const lines = [];
      lines.push(h('p', { class: 'ct-ok', text: tr('signedOk') }));
      if (t.testKey) lines.push(h('p', { class: 'ct-warn', text: tr('testKey') }));
      if (t.isSame) lines.push(h('p', { class: 'field-hint', text: tr('same') }));
      else if (t.isDowngrade) lines.push(h('p', { class: 'ct-warn', text: tr('downgrade', { from: t.installed.version, to: t.version }) }));
      else if (isUpdate) lines.push(h('p', { class: 'field-hint', text: tr('updateFrom', { from: t.installed.version, to: t.version }) }));
      if (t.compatibility === 'needs-app-update') lines.push(h('p', { class: 'ct-warn', text: tr('status_needsApp') }));
      if (t.compatibility === 'needs-template-update') lines.push(h('p', { class: 'ct-warn', text: tr('status_needsTpl') }));
      const groups = t.inherits.filter((g) => DICT[`g_${g}`]).map((g) => tr(`g_${g}`));
      if (groups.length) lines.push(h('p', { class: 'field-hint', text: tr('uses', { list: groups.join(L[locIndex()] === 'es' ? ', ' : '、') }) }));
      const close = (value) => { modal.remove(); modal = null; resolve(value); };
      const okBtn = h('button', { class: 'btn btn-primary', type: 'button', id: 'ct-confirm-install', text: isUpdate ? tr('update') : tr('install'), onclick: () => close(true) });
      modal = h('div', { class: 'modal ct-confirm-modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'ct-confirm-title', id: 'ct-confirm-modal', 'data-i18n-skip': '1' },
        h('div', { class: 'modal-card modal-card--medium' },
          h('div', { class: 'modal-head' }, h('h3', { id: 'ct-confirm-title', text: isUpdate ? tr('confirmTitleUpdate') : tr('confirmTitleNew') })),
          h('div', { class: 'modal-body' },
            h('img', { class: 'ct-confirm-preview', src: t.previewDataUrl, alt: '' }),
            h('h4', { class: 'ct-confirm-name', id: 'ct-confirm-name', text: nameOf(t) }),
            h('p', { class: 'sub', id: 'ct-confirm-meta', text: [tr('byAuthor', { name: t.author }), t.madeFor ? tr('madeFor', { name: t.madeFor }) : '', tr('version', { v: t.version })].filter(Boolean).join(' · ') }),
            ...lines,
            h('div', { class: 'ct-confirm-actions' },
              h('button', { class: 'btn btn-ghost', type: 'button', id: 'ct-confirm-cancel', text: tr('cancel'), onclick: () => close(false) }),
              okBtn))));
      modal.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(false); });
      document.body.appendChild(modal);
      requestAnimationFrame(() => okBtn.focus());
    });
  }

  async function removeTemplate(t) {
    const name = nameOf(t);
    const ok = window.PanelConfirm
      ? await window.PanelConfirm.request({ title: tr('removeTitle'), summary: tr('removeSummary', { name }), impact: tr('removeImpact'), confirmLabel: tr('remove') })
      : false;
    if (!ok) return;
    try {
      const res = await fetchPin(`/api/custom-templates/${encodeURIComponent(t.id)}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) { toastError(errorText(data.code || 'UPLOAD_FAILED', data.params)); return; }
      faulted.delete(t.id);
      applyList(data.templates);
      toast(tr('removed', { name }));
    } catch (e) { toastError(errorText('UPLOAD_FAILED')); }
  }

  // ─── 拖放（瀏覽器與 Electron 桌面版都是 DOM 的 drag/drop，檔案走同一條上傳路徑）───
  let overlay = null;
  function isOverExistingDropZone(target) {
    return !!(target && target.closest && target.closest('#lyrics-drop-zone, #drop-zone, .lib-drop, [data-drop-zone], .lslim-col, .drop-zone'));
  }
  function hasFiles(e) {
    const types = e.dataTransfer && e.dataTransfer.types;
    return !!types && Array.from(types).includes('Files');
  }
  function showOverlay(on) {
    if (on && !overlay) {
      overlay = h('div', { class: 'ct-drop-overlay', 'data-i18n-skip': '1', text: tr('dropOverlay') });
      document.body.appendChild(overlay);
    } else if (!on && overlay) { overlay.remove(); overlay = null; }
  }
  window.addEventListener('dragover', (e) => {
    if (!hasFiles(e) || isOverExistingDropZone(e.target)) return;
    e.preventDefault(); // 讓面板其他地方也能放；沒有這行瀏覽器會把檔案當網址打開、離開面板
    showOverlay(true);
  });
  window.addEventListener('dragleave', (e) => { if (!e.relatedTarget) showOverlay(false); });
  window.addEventListener('drop', (e) => {
    showOverlay(false);
    const files = e.dataTransfer && e.dataTransfer.files ? Array.from(e.dataTransfer.files) : [];
    const pkgFile = files.find((f) => /\.estemplate$/i.test(f.name));
    if (!pkgFile) {
      if (hasFiles(e) && !isOverExistingDropZone(e.target)) e.preventDefault();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    importFile(pkgFile);
  }, true);

  // ─── 事件 ───
  function onFault(detail) {
    if (!detail || !detail.id) return;
    const t = byId(detail.id);
    if (!faulted.has(detail.id)) toastWarn(tr('fault', { name: t ? nameOf(t) : detail.id }));
    faulted.add(detail.id);
    renderCards();
  }
  if (typeof SocketClient !== 'undefined' && SocketClient.on) {
    SocketClient.on('custom-templates:changed', (payload) => {
      if (payload && Array.isArray(payload.templates)) {
        // 新版本或重新載入：清掉舊的出錯標記
        for (const t of payload.templates) {
          const prev = list.find((x) => x.id === t.id);
          if (prev && prev.rev !== t.rev) faulted.delete(t.id);
        }
        applyList(payload.templates);
      }
    });
    SocketClient.on('custom-template:fault', onFault);
  }
  window.addEventListener('i18n:change', () => {
    const btn = document.getElementById('ct-import-btn');
    if (btn) btn.textContent = tr('importBtn');
    const summary = document.getElementById('ct-manage-summary');
    if (summary) summary.textContent = tr('manage');
    const box = document.getElementById('custom-template-options');
    if (box) box.dataset.sig = '';
    renderCards();
  });
  window.addEventListener('lyric-templates:ready', () => { ready = true; });
  // output-slim.js 在之後才搬動版面：等頁面載入完再把我們的區塊移到選擇器下方
  window.addEventListener('load', () => setTimeout(placeUnderPicker, 0));

  window.CustomTemplatePanel = Object.freeze({
    templateUI,
    afterSync,
    importFile,
    refresh: refreshList,
    list: () => list.slice(),
  });

  // 同步插入（lyric-extras.js 之前），模板選擇器初始化時就看得到已安裝模板的卡片
  syncRegistrations();
  buildToolbar();
  const picker = document.getElementById('template-buttons');
  if (picker) picker.addEventListener('click', onPickerClick);
  renderCards();
  refreshList();
})();
