/**
 * 「這版更新了什麼」的內容（隨程式發版，不連網）。
 *
 * 發版時：把 UNRELEASED 的項目搬進新版本號的 RELEASES 項目（package.json 版本必須有對應項目，測試會擋）。
 * 每一項：
 *   feature  — 對應 new-badges.js 的功能代號；面板找得到 [data-new-feature=代號] 時出現「帶我去看」
 *   title／desc — 五語：[繁中, English, 日本語, 한국어, 简中]
 * 只寫使用者看得到、用得到的重點；修 bug 寫成一句「修正」即可，不列內部細節。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.WhatsNewData = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const RELEASES = [
    {
      version: '1.3.1',
      date: '2026-11-24',
      items: [
        {
          feature: 'outro-pause-finish',
          title: ['尾奏暫停自動收尾', 'Auto-finish on outro pause', 'アウトロ停止で自動終了', '아웃트로 정지 시 자동 종료', '尾奏暂停自动收尾'],
          desc: ['最後一句唱完後按暫停，停滿設定的秒數就當作唱完：OBS 歌詞清除、歌單不再顯示正在播放。秒數在播放清單的 ⋯ 選單調整。', 'Pause after the last lyric line and the song counts as finished after the set time: OBS lyrics clear and the setlist stops showing it as playing. Adjust it in the playlist ⋯ menu.', '最後の歌詞のあとで一時停止し、設定秒数が経つと歌い終えたとみなし、OBS の歌詞とセットリストの再生中表示を消します。秒数はプレイリストの ⋯ メニューで調整します。', '마지막 가사 이후 일시정지한 채 설정한 시간이 지나면 다 부른 것으로 보고 OBS 가사와 세트리스트의 재생 중 표시를 지웁니다. 시간은 재생 목록의 ⋯ 메뉴에서 조절합니다.', '最后一句唱完后按暂停，停满设定的秒数就当作唱完：OBS 歌词清除、歌单不再显示正在播放。秒数在播放列表的 ⋯ 菜单调整。'],
        },
        {
          feature: 'setlist-now-playing',
          title: ['單曲看板歌單', 'Now-playing setlist', '単曲ボードのセットリスト', '단일 곡 보드 세트리스트', '单曲看板歌单'],
          desc: ['OBS 歌單新版型：只顯示正在唱的歌，沒在唱時顯示自訂的待機文字，有十種外觀可選。', 'A new OBS setlist layout that shows only the current song, with your own idle text and ten looks to choose from.', 'OBS セットリストの新レイアウト：歌唱中の曲だけを表示し、待機中は自分で決めた文字を表示します。外観は 10 種類から選べます。', '새 OBS 세트리스트 레이아웃: 지금 부르는 곡만 보여 주고, 대기 중에는 직접 정한 문구를 표시합니다. 외형은 10종 중에서 고를 수 있습니다.', 'OBS 歌单新版式：只显示正在唱的歌，没在唱时显示自定义的待机文字，有十种外观可选。'],
        },
        {
          title: ['匯入逐字歌詞檔', 'Import word-timed lyric files', '単語単位の歌詞ファイルを取り込み', '단어 단위 가사 파일 가져오기', '导入逐字歌词文件'],
          desc: ['上傳或貼上酷狗的 .krc、KRC 文字與逐字 LRC，會保留每個字的時間。', 'Upload or paste Kugou .krc files, KRC text, or word-timed LRC and the per-word timing is kept.', '酷狗（Kugou）の .krc、KRC テキスト、単語単位の LRC をアップロード・貼り付けすると、単語ごとのタイミングが保たれます。', '쿠거우(Kugou) .krc, KRC 텍스트, 단어 단위 LRC를 업로드하거나 붙여 넣으면 단어별 타이밍이 유지됩니다.', '上传或粘贴酷狗的 .krc、KRC 文本与逐字 LRC，会保留每个字的时间。'],
        },
        {
          title: ['韓文拼音照實際唸法', 'Korean romanization follows pronunciation', '韓国語ローマ字を実際の発音どおりに', '한국어 로마자를 실제 발음대로', '韩文拼音按实际读法'],
          desc: ['韓文歌的羅馬拼音與諧音改用實際唸法（連音、鼻音化等），不再一個字一個字照拼。', 'Korean romanization and phonetic hints now follow how words are actually pronounced (liaison, nasalization and more) instead of spelling each syllable on its own.', '韓国語の曲のローマ字と発音ヒントが、一文字ずつではなく実際の発音（連音化・鼻音化など）どおりになりました。', '한국어 노래의 로마자와 발음 힌트가 한 글자씩이 아니라 실제 발음(연음, 비음화 등)대로 표시됩니다.', '韩文歌的罗马音与谐音改用实际读法（连音、鼻音化等），不再逐字照拼。'],
        },
      ],
    },
    {
      version: '1.3.0',
      date: '2026-11-13',
      items: [
        {
          feature: 'alert-show',
          title: ['訂閱與贈訂演出', 'Sub and gift-sub shows', 'サブスク・ギフトの演出', '구독·선물 구독 연출', '订阅与赠订演出'],
          desc: ['觀眾訂閱、贈訂或揪團達標時，在 OBS 播一段全畫面演出；門檻與要播哪段都能設定。', 'When viewers subscribe, gift subs, or a group goal is reached, a full-screen show plays in OBS. Thresholds and shows are configurable.', '視聴者のサブスク・ギフト・グループ目標達成時に、OBS で全画面の演出を再生します。しきい値と演出は設定できます。', '시청자가 구독·선물 구독하거나 단체 목표를 달성하면 OBS에서 전체 화면 연출을 재생합니다. 기준과 연출은 설정할 수 있습니다.', '观众订阅、赠订或拼团达标时，在 OBS 播放一段全屏演出；门槛与播放内容都能设置。'],
        },
        {
          feature: 'precise-sync',
          title: ['精準對時', 'Precise sync', '精密タイミング合わせ', '정밀 싱크', '精准对时'],
          desc: ['中文歌可以逐句校正歌詞時間，不只整首平移。', 'Chinese songs can now be corrected line by line, not just shifted as a whole.', '中国語の曲は、曲全体のずらしだけでなく一行ずつ歌詞のタイミングを補正できます。', '중국어 노래는 곡 전체 이동뿐 아니라 한 줄씩 가사 타이밍을 보정할 수 있습니다.', '中文歌可以逐句校正歌词时间，不只整首平移。'],
        },
        {
          feature: 'quick-templates',
          title: ['快捷歌詞模板', 'Quick lyric templates', 'クイック歌詞テンプレート', '빠른 가사 템플릿', '快捷歌词模板'],
          desc: ['直播中一鍵切換歌詞模板，也能記住每首歌各用哪個模板。', 'Switch lyric templates in one click while live, and remember which template each song uses.', '配信中にワンクリックで歌詞テンプレートを切り替え、曲ごとに使うテンプレートも記憶できます。', '방송 중 클릭 한 번으로 가사 템플릿을 바꾸고, 곡마다 쓸 템플릿도 기억합니다.', '直播中一键切换歌词模板，也能记住每首歌各用哪个模板。'],
        },
        {
          feature: 'per-song-volume',
          title: ['記住每首歌的音量', 'Per-song volume', '曲ごとの音量を記憶', '곡별 볼륨 기억', '记住每首歌的音量'],
          desc: ['調過音量的歌，下次播放會自動用同樣的音量。', 'Songs you adjusted play at the same volume next time.', '音量を調整した曲は、次回も同じ音量で再生されます。', '볼륨을 조절한 곡은 다음에도 같은 볼륨으로 재생됩니다.', '调过音量的歌，下次播放会自动用同样的音量。'],
        },
        {
          feature: 'library-word-upgrade',
          title: ['逐句歌詞批次升級成逐字', 'Batch-upgrade lyrics to word timing', '行単位の歌詞を一括で単語単位に', '줄 단위 가사를 단어 단위로 일괄 업그레이드', '逐句歌词批量升级成逐字'],
          desc: ['歌曲庫可以篩出只有逐句時間的歌，一次換成逐字版本。', 'The library can filter songs with line-only timing and swap them for word-timed lyrics in one go.', '曲ライブラリで行単位のタイミングしかない曲を絞り込み、まとめて単語単位の歌詞に置き換えられます。', '곡 라이브러리에서 줄 단위 타이밍만 있는 곡을 골라 단어 단위 가사로 한 번에 바꿀 수 있습니다.', '歌曲库可以筛出只有逐句时间的歌，一次换成逐字版本。'],
        },
      ],
    },
  ];

  // 下一版要發布的內容：發版時搬進 RELEASES（帶上版本號與日期）
  const UNRELEASED = [
    {
      title: ['音檔遺失自動補回', 'Restore missing audio', '音声ファイルの自動復元', '없어진 오디오 자동 복구', '音频丢失自动补回'],
      desc: ['YouTube 匯入的歌音檔不見了，按播放會自動從原本的網址重新下載，清單上看得到進度，下載完就接著播；歌詞、偏移、設定都保留。直播中輪到這種歌會先跳到下一首，接下來的一兩首也會先在背景補好。自己匯入的檔案會顯示「重新匯入」，選檔或把檔案拖到那一列即可。換電腦或清過下載資料夾，可以在歌曲庫的「音檔遺失」篩選一次補回全部。', 'If the audio of a song imported from YouTube is gone, pressing play downloads it again from the original link, shows the progress in the playlist and starts playing when done; lyrics, offsets and settings are kept. During a live show such songs are skipped for now and the next one or two songs are restored in the background. Files you imported yourself show "Re-import": choose the file or drag it onto the row. After moving to a new computer or clearing the downloads folder, use the "Missing audio" filter in the library to restore everything at once.', 'YouTube から取り込んだ曲の音声ファイルがなくなっていても、再生すると元のリンクから自動で再ダウンロードし、進捗をリストに表示して、終わり次第そのまま再生します。歌詞・オフセット・設定はそのままです。配信中にこうした曲の番になったら次の曲に進み、この後の 1〜2 曲もバックグラウンドで先に復元します。自分で取り込んだファイルは「再インポート」と表示され、ファイルを選ぶか行にドラッグするだけです。パソコンを替えたりダウンロードフォルダを消したりしたときは、ライブラリの「音声ファイルなし」フィルターでまとめて復元できます。', 'YouTube에서 가져온 곡의 오디오 파일이 없어져도 재생을 누르면 원래 링크에서 자동으로 다시 내려받고, 재생 목록에 진행률을 표시하며, 끝나면 바로 재생합니다. 가사, 오프셋, 설정은 그대로입니다. 방송 중 이런 곡 차례가 오면 다음 곡으로 넘어가고, 다음 한두 곡은 백그라운드에서 미리 복구합니다. 직접 가져온 파일은 "다시 가져오기"로 표시되며 파일을 고르거나 그 줄로 끌어다 놓으면 됩니다. 컴퓨터를 바꾸거나 다운로드 폴더를 지웠다면 라이브러리의 "오디오 파일 없음" 필터에서 한 번에 복구할 수 있습니다.', 'YouTube 导入的歌音频不见了，按播放会自动从原来的链接重新下载，列表上看得到进度，下载完就接着播；歌词、偏移、设置都保留。直播中轮到这种歌会先跳到下一首，接下来的一两首也会先在后台补好。自己导入的文件会显示“重新导入”，选择文件或把文件拖到那一行即可。换电脑或清过下载文件夹，可以在曲库的“音频丢失”筛选一次补回全部。'],
    },
    {
      feature: 'donation-show',
      title: ['斗內演出', 'Donation shows', '投げ銭の演出', '후원 연출', '打赏演出'],
      desc: ['觀眾斗內時在 OBS 播全畫面演出，金額越多越華麗（分五級）。可連結 NekoLive 自動接收斗內，或在面板手動輸入其他平台的斗內；主題可勾一個固定或勾幾個隨機，唱歌時會先等。聲嶼只讀斗內紀錄，不經手金流。', 'Play a full-screen show in OBS when viewers donate, bigger for larger amounts (five tiers). Connect NekoLive to pick up donations automatically, or enter donations from other platforms in the panel. Check one theme to always use it or several to pick at random; shows wait while you sing. Elitesand Pro only reads donation records and never handles payments.', '視聴者が投げ銭すると OBS で全画面の演出を流し、金額が大きいほど豪華になります（5 段階）。NekoLive と連携すると自動で受け取れ、他のサービスの投げ銭はパネルから手動で入力できます。テーマは 1 つ選べば固定、複数選べばランダムで、歌っている間は待ちます。Elitesand Pro は投げ銭の記録を読むだけで、お金は扱いません。', '시청자가 후원하면 OBS에 전체 화면 연출을 띄우고, 금액이 클수록 화려해집니다(5단계). NekoLive를 연결하면 자동으로 받고, 다른 플랫폼의 후원은 패널에서 직접 입력할 수 있습니다. 테마는 하나만 고르면 고정, 여러 개를 고르면 무작위이며, 노래하는 동안에는 기다립니다. Elitesand Pro는 후원 기록만 읽고 결제는 다루지 않습니다.', '观众打赏时在 OBS 播全画面演出，金额越多越华丽（分五级）。可连接 NekoLive 自动接收打赏，或在面板手动输入其他平台的打赏；主题可勾一个固定或勾几个随机，唱歌时会先等。声屿只读取打赏记录，不经手资金。'],
    },
    {
      feature: 'jizura-horror-level',
      title: ['文字PV 濃厚恐怖', 'Dense horror for Lyric PV', '文字PV の濃厚ホラー', '텍스트 PV 진한 호러', '文字PV 浓厚恐怖'],
      desc: ['恐怖風部件多了「恐怖濃度」：選濃厚時大部分歌詞改用恐怖版面與動作，書體與配色也換成恐怖風（可關掉恐怖配色、保留自己的字色）。', 'Horror parts now have an intensity option: Dense uses horror layouts and motions for most lines and switches to horror fonts and colors (you can turn the horror colors off to keep your own).', 'ホラーパーツに「ホラーの濃さ」を追加しました。濃厚にすると、ほとんどの歌詞がホラーのレイアウトと動きになり、書体と配色もホラー風になります（ホラー配色はオフにして自分の文字色のままにもできます）。', '호러 파츠에 "호러 농도"가 생겼습니다. 진하게를 고르면 대부분의 가사가 호러 레이아웃과 동작을 쓰고 서체와 색도 호러풍으로 바뀝니다(호러 색상은 끄고 내 글자색을 유지할 수도 있습니다).', '恐怖风部件多了“恐怖浓度”：选浓厚时大部分歌词改用恐怖版面与动作，字体与配色也换成恐怖风（可关掉恐怖配色、保留自己的字色）。'],
    },
    {
      feature: 'jizura-interlude',
      title: ['文字PV 間奏畫面', 'Lyric PV interlude screen', '文字PV の間奏画面', '텍스트 PV 간주 화면', '文字PV 间奏画面'],
      desc: ['間奏時畫面中央的倒數可以關掉：可選倒數與圓環、只有圓環，或整個不顯示。', 'The countdown shown in the middle of the screen during interludes can now be turned off: choose countdown and rings, rings only, or nothing at all.', '間奏中に画面中央に出るカウントダウンをオフにできるようになりました。カウントダウンと円、円だけ、何も表示しない、から選べます。', '간주 중 화면 가운데에 나오는 카운트다운을 끌 수 있습니다. 카운트다운과 원, 원만, 아무것도 표시하지 않음 중에서 고르세요.', '间奏时画面中央的倒数可以关掉：可选倒数与圆环、只有圆环，或整个不显示。'],
    },
    {
      feature: 'setlist-layout-panel',
      title: ['歌單在預覽裡移動、拉大小', 'Move and resize the setlist in the preview', 'プレビューでセットリストを移動・拡大縮小', '미리보기에서 세트리스트 이동·크기 조절', '歌单在预览里移动、拉大小'],
      desc: ['歌單頁的預覽打開「排版模式」，拖框就能決定歌單的位置，拉四角或四邊調整大小，每個版型都會在框裡重新排，OBS 會跟著動。OBS 的歌單來源設成 1920×1080 就跟預覽一樣。部分版型的「正在唱」與清單還能分開擺。', 'Turn on Layout mode in the Setlist preview to drag the setlist where you want it and pull the corners or edges to resize it. Every layout reflows inside the box and OBS follows along. Set the OBS setlist source to 1920×1080 to match the preview exactly. In some layouts you can also place Now singing and the list separately.', 'セットリストのプレビューで「レイアウトモード」をオンにすると、枠をドラッグして位置を決め、四隅や四辺を引いてサイズを変えられます。どのレイアウトも枠の中で並べ直され、OBS も一緒に動きます。OBS のセットリストソースを 1920×1080 にするとプレビューと同じになります。一部のレイアウトでは「歌唱中」とリストを別々に配置することもできます。', '세트리스트 미리보기에서 「레이아웃 모드」를 켜면 상자를 끌어 위치를 정하고 네 모서리나 변을 당겨 크기를 바꿀 수 있습니다. 모든 레이아웃이 상자 안에서 다시 배치되고 OBS도 함께 움직입니다. OBS 세트리스트 소스를 1920×1080으로 설정하면 미리보기와 똑같아집니다. 일부 레이아웃은 「지금 부르는 곡」과 목록을 따로 배치할 수도 있습니다.', '歌单页的预览打开「排版模式」，拖框就能决定歌单的位置，拉四角或四边调整大小，每个版式都会在框里重新排，OBS 会跟着动。OBS 的歌单来源设成 1920×1080 就跟预览一样。部分版式的「正在唱」与清单还能分开摆。'],
    },
    {
      feature: 'preview-layout-drag',
      title: ['在預覽裡直接拖歌詞', 'Drag lyrics right in the preview', 'プレビューで歌詞を直接ドラッグ', '미리보기에서 가사 바로 끌기', '在预览里直接拖歌词'],
      desc: ['畫面頁或歌詞詳細設定的預覽打開「排版模式」，就能用滑鼠或觸控把歌詞拖到想要的位置，OBS 會跟著動。靠近中線會吸附，方向鍵可以微調，拖錯了按復原就好。', 'Turn on Layout mode in the Overlays page or lyric settings preview and drag the lyrics where you want them with a mouse or touch; OBS follows along. It snaps to the center lines, the arrow keys fine-tune, and Undo takes back a wrong move.', '「画面」ページまたは歌詞の詳細設定のプレビューで「レイアウトモード」をオンにすると、マウスやタッチで歌詞を好きな位置にドラッグでき、OBS も一緒に動きます。中央線に吸着し、矢印キーで微調整、間違えたら元に戻すだけです。', '「화면」 페이지나 가사 상세 설정 미리보기에서 「레이아웃 모드」를 켜면 마우스나 터치로 가사를 원하는 위치로 끌 수 있고 OBS도 함께 움직입니다. 중앙선에 붙고, 방향키로 미세 조정하며, 잘못 옮기면 실행 취소하면 됩니다.', '画面页或歌词详细设置的预览打开「排版模式」，就能用鼠标或触控把歌词拖到想要的位置，OBS 会跟着动。靠近中线会吸附，方向键可以微调，拖错了按撤销就好。'],
    },
  ];

  const LANG_INDEX = { 'zh-TW': 0, en: 1, ja: 2, ko: 3, 'zh-CN': 4 };

  function parse(version) {
    return String(version || '').replace(/^v/i, '').split(/[-+]/)[0].split('.').map((n) => parseInt(n, 10) || 0);
  }
  function compareVersions(a, b) {
    const x = parse(a); const y = parse(b);
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
      const d = (x[i] || 0) - (y[i] || 0);
      if (d) return d > 0 ? 1 : -1;
    }
    return 0;
  }

  /**
   * 該跳哪幾版的內容（新到舊）。lastSeen 為 null＝老使用者第一次遇到這功能：只給目前這版。
   * 已經看過目前版本（或更新）就回空陣列。
   */
  function releasesToShow(lastSeenVersion, appVersion) {
    if (!appVersion) return [];
    if (lastSeenVersion && compareVersions(lastSeenVersion, appVersion) >= 0) return [];
    return RELEASES
      .filter((r) => compareVersions(r.version, appVersion) <= 0
        && (lastSeenVersion ? compareVersions(r.version, lastSeenVersion) > 0 : compareVersions(r.version, appVersion) === 0))
      .sort((a, b) => compareVersions(b.version, a.version));
  }

  function text(field, locale) {
    if (!Array.isArray(field)) return String(field || '');
    const index = LANG_INDEX[locale];
    return field[index === undefined ? 1 : index] || field[0] || '';
  }

  return { RELEASES, UNRELEASED, compareVersions, releasesToShow, text, LANG_INDEX };
}));
