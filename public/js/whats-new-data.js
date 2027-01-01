/**
 * 「這版更新了什麼」的內容（隨程式發版，不連網）。
 *
 * 發版時：把 UNRELEASED 的項目搬進新版本號的 RELEASES 項目（package.json 版本必須有對應項目，測試會擋）。
 * 每一項：
 *   feature  — 對應 new-badges.js 的功能代號；面板找得到 [data-new-feature=代號] 時出現「帶我去看」
 *   title／desc — 六語：[繁中, English, 日本語, 한국어, 简中, Español]
 * 只寫使用者看得到、用得到的重點；修 bug 寫成一句「修正」即可，不列內部細節。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.WhatsNewData = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const RELEASES = [
    {
      version: '1.4.2',
      date: '2027-01-02',
      items: [
        {
          title: ["觀眾演出獨立分頁與 YouTube 通知", "A new Audience alerts tab and YouTube notifications", "「視聴者演出」タブと YouTube 通知", "시청자 연출 탭과 YouTube 알림", "独立的观众演出标签页与 YouTube 通知", "Nueva pestaña Alertas y avisos de YouTube"],
          desc: [
            "在上方「觀眾演出」查看演出佇列與紀錄。YouTube 會員、贈送會員、超級留言與超級貼圖可透過 OneComme、Streamer.bot 或 StreamElements 接收。已使用 OneComme 可一鍵安裝外掛。",
            "Open Audience alerts in the top bar to see the queue and history. Receive YouTube memberships, gifted memberships, Super Chats and Super Stickers via OneComme, Streamer.bot or StreamElements. Already use OneComme? Install the plugin in one click.",
            "上部の「視聴者演出」で待機中の演出や履歴を確認できます。YouTube のメンバーシップ、ギフト、Super Chat、Super Stickers をわんコメ（OneComme）、Streamer.bot、StreamElements 経由で受け取れます。わんコメ用プラグインはワンクリックで追加できます。",
            "상단의 ‘시청자 연출’에서 대기열과 기록을 확인하세요. OneComme, Streamer.bot, StreamElements로 YouTube 멤버십, 멤버십 선물, Super Chat, Super Sticker 알림을 받을 수 있어요. OneComme을 사용 중이라면 클릭 한 번으로 플러그인을 설치할 수 있어요.",
            "在顶部的“观众演出”中查看队列与记录。YouTube 会员、赠送会员、超级留言和超级贴图通知可通过 OneComme、Streamer.bot 或 StreamElements 接收。已使用 OneComme 的用户可一键安装插件。",
            "Consulta la cola y el historial en la pestaña Alertas. Recibe avisos de membresías, membresías de regalo, Super Chat y Super Stickers de YouTube con OneComme, Streamer.bot o StreamElements. Si ya tienes OneComme, instala el complemento con un clic.",
          ],
        },
        {
          feature: 'alert-designer',
          title: ["自己設計直播通知", "Design your own stream alerts", "配信アラートを自由に作成", "나만의 방송 알림 만들기", "自己设计直播提醒", "Diseña tus propias alertas"],
          desc: [
            "從空白畫布開始，或把喜歡的揪團動畫改成追隨通知。可逐層調整文字、動作和音效，儲存草稿不會改動直播畫面。",
            "Start with a blank canvas or turn a favorite raid animation into a follow alert. Edit text, motion and sound layer by layer. Saving a draft leaves your live stream unchanged.",
            "白紙から作ることも、お気に入りのレイド演出をフォロー通知に使うこともできます。文字や動き、効果音をレイヤーごとに調整できます。下書きを保存しても配信画面には反映されません。",
            "빈 캔버스에서 시작하거나 좋아하는 레이드 연출을 팔로우 알림으로 바꿔 보세요. 레이어별로 글자와 움직임, 효과음을 조절할 수 있어요. 초안을 저장해도 방송 화면은 바뀌지 않아요.",
            "从空白画布开始，或把喜欢的 Raid 动画改成关注提醒。可以逐层调整文字、动作和音效，保存草稿不会改变直播画面。",
            "Empieza con un lienzo en blanco o convierte la animación de una raid en una alerta de nuevo seguidor. Ajusta el texto, el movimiento y el sonido de cada capa. Guardar un borrador no afecta al directo.",
          ],
        },
        {
          feature: 'follow-show',
          title: ["新追隨、活動與目標", "New followers, events and goals", "新規フォロー、イベント、目標", "새 팔로워, 이벤트, 목표", "新关注、活动与目标", "Nuevos seguidores, eventos y metas"],
          desc: [
            "可為 Twitch 新追隨、小奇點和發燒列車設定不同演出，也能累計進度，在達標時播放動畫。部分事件需要重新授權。",
            "Set up separate alerts for Twitch follows, Bits and Hype Trains. Track progress and play an animation when you reach a goal. Some events require you to authorize Twitch again.",
            "Twitch の新規フォロー、ビッツ、ハイプトレインにそれぞれ演出を設定できます。進捗を表示し、目標達成時にアニメーションを流せます。一部のイベントには再認証が必要です。",
            "Twitch 팔로우, 비트, 하이프 트레인에 각각 다른 연출을 설정하세요. 진행 상황을 표시하고 목표를 달성하면 애니메이션을 재생할 수 있어요. 일부 이벤트는 Twitch 권한을 다시 허용해야 해요.",
            "可以为 Twitch 新关注、Bits 和热度列车分别设置动画，还能累计进度，在达成目标时播放动画。部分事件需要重新授权。",
            "Personaliza las alertas de Twitch para nuevos seguidores, Bits y el Tren del Hype. Muestra el progreso y reproduce una animación al alcanzar la meta. Algunos eventos requieren volver a autorizar el acceso a Twitch.",
          ],
        },
        {
          feature: 'live-stage',
          title: ["Live Stage 逐鏡微調", "Fine-tune each shot in Live Stage", "Live Stage のカットを個別に調整", "Live Stage에서 장면별로 구도 조정", "在 Live Stage 中逐个调整镜头", "Ajusta cada plano en Live Stage"],
          desc: [
            "自動導播會跟著樂句切鏡。在專業模式選「全曲轉 Cue」，就能保留整首歌的安排，單獨修改某一鏡。",
            "Automatic camera cuts follow the phrasing of the song. In Pro mode, convert the whole song to cues to edit one shot without changing the rest.",
            "曲のフレーズに合わせてカメラが自動で切り替わります。プロモードで曲全体をキューに変換すると、ほかのカットを残したまま、気になるところだけを編集できます。",
            "노래의 프레이즈에 맞춰 카메라가 자동으로 전환돼요. 프로 모드에서 곡 전체를 큐로 변환하면 다른 장면은 그대로 두고 원하는 장면만 편집할 수 있어요.",
            "自动导播会按乐句切换镜头。在专业模式下将整首歌转为 Cue，就能保留整体编排，只修改其中一个镜头。",
            "La cámara cambia de plano al ritmo de las frases musicales. En el modo Pro, convierte toda la canción en cues para retocar un plano sin alterar los demás.",
          ],
        },
        {
          title: ["把自己的舞台帶進 Live Stage", "Bring your own stage into Live Stage", "Live Stage に自作のステージを追加", "Live Stage에 내 무대 추가하기", "把自己的舞台导入 Live Stage", "Usa tu propio escenario en Live Stage"],
          desc: [
            "在「我的舞台」匯入本機 GLB 場景，調整比例、角色站位和燈光，換場前可先預覽。VTube Studio 影像中斷時可切到舞台空鏡，訊號穩定後可自動回場或手動確認。",
            "Import a local GLB scene in My stages, adjust the scale, avatar position and lighting, then preview it before switching. If the VTube Studio feed drops, cut to an empty stage. Return automatically or manually once the signal is stable.",
            "「マイステージ」で手元の GLB シーンを読み込み、縮尺、立ち位置、照明を調整して切り替え前にプレビューできます。VTube Studio の映像が途切れたらステージだけを映し、映像が安定したら自動または手動で元に戻せます。",
            "‘내 무대’에서 로컬 GLB 장면을 불러와 크기와 아바타 위치, 조명을 조정하고 전환 전에 미리 보세요. VTube Studio 영상이 끊기면 빈 무대를 비추고, 신호가 안정되면 자동이나 수동으로 복귀할 수 있어요.",
            "在“我的舞台”中导入本地 GLB 场景，调整比例、角色站位和灯光，切换前可先预览。VTube Studio 画面中断时可切换到舞台空镜，信号稳定后可自动返回或手动确认。",
            "Importa una escena GLB local en «Mis escenarios», ajusta la escala, la posición del avatar y la iluminación, y previsualiza el cambio. Si se pierde la señal de VTube Studio, puedes mostrar el escenario vacío. Cuando se estabilice la señal, vuelve de forma automática o manual.",
          ],
        },
        {
          feature: 'stage-spout-source',
          title: ["多角度拍攝 3D 角色", "Multiple camera angles for 3D avatars", "3D アバターを複数のアングルで撮影", "여러 각도에서 3D 아바타 촬영", "多角度拍摄 3D 角色", "Varios ángulos para tu avatar 3D"],
          desc: [
            "在 Windows 上可用 Warudo 的多路 Spout2 畫面，依鏡位切換正面、左前、右前和背面。單路也能調整走位，但會保留來源視角。連續環繞需要來源同步提供對應角度的畫面。",
            "On Windows, use multiple Spout2 feeds from Warudo to switch between front, front-left, front-right and rear views. You can move an avatar with a single feed, but its viewing angle stays fixed. A continuous orbit requires matching angles from the source in sync with the camera.",
            "Windows では Warudo の複数の Spout2 映像を、正面・左前・右前・背面のカメラに割り当てられます。映像が1つでも立ち位置は動かせますが、映る角度は変わりません。滑らかに回り込むには、カメラに合わせて送信側も角度を変える必要があります。",
            "Windows에서는 Warudo의 Spout2 영상을 여러 개 연결해 정면, 왼쪽 앞, 오른쪽 앞, 뒷모습을 전환할 수 있어요. 영상이 하나여도 위치는 옮길 수 있지만 보이는 각도는 그대로예요. 카메라가 부드럽게 한 바퀴 돌려면 송출 쪽에서도 각도에 맞춰 영상을 보내야 해요.",
            "在 Windows 上可使用 Warudo 的多路 Spout2 画面，按机位切换正面、左前、右前和背面。单路也能调整走位，但会保留来源视角。连续环绕需要来源同步提供相应角度的画面。",
            "En Windows, conecta varias señales Spout2 de Warudo para alternar entre vistas de frente, en diagonal desde la izquierda o la derecha y de espaldas. Con una sola señal puedes mover el avatar, pero el ángulo se mantiene. Para una órbita continua, la fuente debe seguir el ángulo de la cámara en tiempo real.",
          ],
        },
        {
          feature: 'vocal-harmony',
          title: ["讓和聲在副歌進來", "Bring in harmonies for the chorus", "サビだけにハモリを追加", "후렴에만 화음 넣기", "让和声在副歌加入", "Añade armonías en el estribillo"],
          desc: [
            "人聲混音可加入上三度或下三度和聲，也能設定成只在辨識出的副歌播放。修音會保留更多顫音和滑音。",
            "Add a harmony a third above or below your voice, or limit it to detected choruses. Pitch correction preserves more of your vibrato and slides.",
            "ボーカルミキサーで3度上または3度下のハモリを加え、サビと判定された部分だけにかけられます。ピッチ補正でもビブラートや音程の滑らかな変化が残りやすくなりました。",
            "보컬 믹서에서 3도 위나 아래로 화음을 넣고, 후렴으로 감지된 구간에서만 나오도록 설정할 수 있어요. 음정 보정 시 비브라토와 슬라이드가 더 자연스럽게 유지돼요.",
            "人声混音可以加入上三度或下三度和声，也可以只在识别出的副歌部分加入。修音会保留更多颤音和滑音。",
            "Añade una armonía una tercera por encima o por debajo de tu voz y elige si quieres oírla solo en los estribillos detectados. La afinación conserva mejor el vibrato y los deslizamientos entre notas.",
          ],
        },
        {
          title: ["新增西班牙文與六語卡冊", "Spanish UI and a multilingual card album", "スペイン語に対応、カードアルバムは6言語に", "스페인어 지원 및 6개 언어로 보는 카드 앨범", "新增西班牙语，卡册支持六种语言", "Interfaz en español y álbum en seis idiomas"],
          desc: [
            "介面現在支援六種語言。你可以自訂聊天室秀卡指令，觀眾能在手機卡冊直接複製指令和秀卡碼。",
            "The interface now supports six languages. Customize the chat command for showing cards on stream. Viewers can copy the command and code from their mobile album.",
            "画面表示が6言語に対応しました。配信でカードを表示するチャットコマンドを変更できます。視聴者はスマホのアルバムからコマンドとコードをまとめてコピーできます。",
            "이제 6개 언어로 이용할 수 있어요. 방송에 카드를 띄우는 채팅 명령어를 직접 정해 보세요. 시청자는 모바일 앨범에서 명령어와 코드를 함께 복사할 수 있어요.",
            "界面现已支持六种语言。你可以自定义直播秀卡的聊天指令，观众能直接从手机卡册复制指令和秀卡码。",
            "La interfaz ya está disponible en seis idiomas. Personaliza el comando del chat para mostrar cartas en directo. Los espectadores pueden copiar el comando y el código desde el álbum en el móvil.",
          ],
        },
        {
          feature: 'feedback-attachments',
          title: ["問題回報可附圖", "Attach images to a report", "不具合報告に画像を添付", "문제 신고에 이미지 첨부", "问题反馈支持附图", "Adjunta imágenes al informar de un problema"],
          desc: [
            "最多可附三張圖片。請先遮蔽個資，再預覽並勾選同意送出。圖片另存於私有空間，30 天後到期。",
            "Attach up to three images. Hide personal information yourself, preview the images and confirm before sending. Images are stored separately in private storage and expire after 30 days.",
            "画像を最大3枚添付できます。個人情報はご自身で隠し、プレビューを確認してから送信に同意してください。画像は非公開の領域に別途保存され、30日後に期限が切れます。",
            "이미지를 최대 3장까지 첨부할 수 있어요. 개인정보를 직접 가린 뒤 미리보기를 확인하고 전송에 동의해 주세요. 이미지는 별도의 비공개 공간에 저장되며 보관 기간은 30일이에요.",
            "最多可附三张图片。请先自行遮挡个人信息，预览后勾选同意发送。图片单独存放在私有空间，30 天后到期。",
            "Puedes adjuntar hasta tres imágenes. Oculta los datos personales, revisa la vista previa y confirma el envío. Las imágenes se guardan por separado en un espacio privado y caducan a los 30 días.",
          ],
        },
        {
          title: ["大歌單、重唱與點數退款", "Long playlists, practice restarts and refunds", "長い曲リスト、歌い直し、ポイントの返還", "긴 재생목록, 다시 부르기, 포인트 환불", "长歌单、重唱与点数退款", "Listas largas, nuevos intentos y reembolsos"],
          desc: [
            "搜尋大歌單和清除篩選更順暢。練唱時重新唱一次，會清掉上次尚未計分的狀態，保留已完成的成績。Twitch 點數退款前會核對原帳號和兌換紀錄。也修正了儲存演出後偶爾選不到剛存作品的問題。",
            "Searching and clearing filters is faster on long playlists. Restarting practice clears pending scores and keeps completed results. Twitch Channel Points refunds now check the original account and redemption. We also fixed an issue that could keep a newly saved alert from being selected.",
            "長い曲リストの検索と絞り込みの解除が軽くなりました。練習で歌い直すと、採点待ちの状態だけをリセットし、確定した成績は残します。Twitch のポイント返還前に元のアカウントと引き換え履歴を照合します。保存直後の演出を選べないことがある問題も修正しました。",
            "긴 재생목록에서 검색하고 필터를 해제할 때 더 빨라졌어요. 다시 부르면 채점 대기 상태만 초기화하고 완료된 점수는 유지해요. Twitch 채널 포인트를 환불하기 전에 원래 계정과 교환 내역을 확인해요. 방금 저장한 연출이 선택되지 않던 문제도 고쳤어요.",
            "搜索长歌单和清除筛选更流畅。重新练唱时会清除上次尚未评分的状态，保留已完成的成绩。退还 Twitch 频道点数前会核对原账号和兑换记录。还修复了偶尔无法选中刚保存的演出的问题。",
            "Buscar y quitar filtros es más rápido en listas largas. Al volver a practicar se descarta la puntuación pendiente y se conservan los resultados finales. Antes de devolver puntos de canal de Twitch se comprueban la cuenta y el canje originales. También corregimos un fallo que a veces impedía seleccionar una alerta recién guardada.",
          ],
        },
        {
          title: ["使用條款 2.7.0 與匿名統計", "Terms 2.7.0 and anonymous statistics", "利用規約 2.7.0 と匿名利用統計", "이용약관 2.7.0 및 익명 사용 통계", "使用条款 2.7.0 与匿名统计", "Condiciones 2.7.0 y estadísticas anónimas"],
          desc: [
            "依 EULA 2.7.0，匿名統計新增四項，分別記錄當天是否儲存過演出作品、收到非測試的 YouTube 直播通知、演唱時使用和聲，或播歌時使用自訂舞台。這四項只記有無，不含內容或素材。可在「設定」關閉「允許匿名活躍統計」。",
            "Under EULA 2.7.0, four new daily statistics record whether you saved an alert design, received a non-test YouTube live alert, used harmonies while singing or played a song on a custom stage. Each is a yes/no flag without content or assets. You can turn off “Allow anonymous usage statistics” in Settings.",
            "EULA 2.7.0 に伴い、演出の保存、テスト以外の YouTube ライブ通知の受信、歌唱時のハモリの使用、曲の再生中のカスタムステージの使用を匿名利用統計に追加します。各項目はその日の有無だけを記録し、内容や素材は含みません。「設定」で「匿名利用統計を許可」をオフにできます。",
            "EULA 2.7.0에 따라 그날 연출을 저장했는지, 테스트가 아닌 YouTube 라이브 알림을 받았는지, 노래할 때 화음을 사용했는지, 곡 재생 중에 사용자 지정 무대를 사용했는지를 익명 통계에 추가합니다. 각 항목은 여부만 기록하며 콘텐츠나 자료는 포함하지 않습니다. 설정에서 ‘익명 사용 통계 허용’을 끌 수 있습니다.",
            "根据 EULA 2.7.0，匿名统计新增四项，分别记录当天是否保存过演出作品、收到非测试的 YouTube 直播通知、演唱时使用和声，或播放歌曲时使用自定义舞台。这四项只记录是否发生，不含内容或素材。可在“设置”中关闭“允许匿名活跃统计”。",
            "Según el EULA 2.7.0, las estadísticas anónimas registran si ese día guardaste un diseño de alerta, recibiste una alerta real de YouTube en directo, usaste armonías al cantar o reprodujiste una canción en un escenario personalizado. Estos cuatro datos son de sí o no y no incluyen contenido ni recursos. Puedes desactivar «Permitir estadísticas anónimas de uso» en Ajustes.",
          ],
        },
      ],
    },
    {
      version: '1.4.1',
      date: '2026-12-29',
      items: [
        {
          feature: 'live-stage',
          title: ["Live Stage 一鍵切換場景", "Switch scenes in Live Stage with one click", "Live Stage でワンクリックのシーン切り替え", "Live Stage에서 클릭 한 번으로 장면 전환", "Live Stage 一键切换场景", "Cambia de escena en Live Stage con un clic"],
          desc: [
            "連上 OBS，就能在自己的場景和舞台間一鍵切換。這版改善了顯示卡忙碌時的畫面延遲，也修正了雙顯示卡電腦有時收不到 VTube Studio 角色畫面的問題。",
            "Connect OBS to switch between your own scene and the stage in one click. We reduced lag when the GPU is busy and fixed an issue that could hide your VTube Studio avatar on dual-GPU computers.",
            "OBS に接続すると、自分のシーンとステージをワンクリックで切り替えられます。GPU の負荷が高いときの映像の遅れを軽減し、GPU が 2 つある環境で VTube Studio のアバターが映らないことがある問題を修正しました。",
            "OBS에 연결하면 클릭 한 번으로 내 장면과 무대를 오갈 수 있습니다. GPU 부하가 높을 때 화면 지연을 줄이고, GPU가 두 개인 PC에서 VTube Studio 캐릭터가 가끔 보이지 않던 문제를 수정했습니다.",
            "连接 OBS 后，就能在自己的场景和舞台间一键切换。本版改善了显卡繁忙时的画面延迟，也修复了双显卡电脑有时无法显示 VTube Studio 角色的问题。", "Conecta OBS para alternar entre tu propia escena y el escenario con un clic. Redujimos el retraso cuando la GPU está muy ocupada y corregimos un problema que podía ocultar tu avatar de VTube Studio en equipos con dos GPU.",
          ],
        },
        {
          feature: 'vocal-tune',
          title: ["即時修音", "Live pitch correction", "リアルタイム音程補正", "실시간 음정 보정", "实时修音", "Corrección de afinación en directo"],
          desc: [
            "人聲混音多了「修音」，可選關閉、輕修或重修。它會跟著歌曲的旋律修正送給觀眾的歌聲，你的耳機裡仍是原音，伴奏也會自動對齊。第一次用請先在混音面板按「建立旋律」；沒有旋律的歌不會修。僅支援 Windows 桌面版。",
            "The vocal mixer now has pitch correction: Off, Light or Heavy. It follows the song’s melody and corrects the vocal your viewers hear, while your headphones keep the original sound. The backing is aligned automatically. Choose Build melody in the mixer first; songs without a melody are left as they are. Windows desktop app only.",
            "ボーカルミキサーに「音程補正」が加わりました。オフ・弱め・強めから選べます。曲のメロディーに合わせて配信に送る歌声だけを補正し、ヘッドホンの音は元のままです。伴奏のタイミングも自動でそろいます。最初にミキサーで「メロディーを作成」を押してください。メロディーがない曲は補正しません。Windows デスクトップ版のみ。",
            "보컬 믹서에 음정 보정이 추가되었습니다. 끄기, 약하게, 강하게 중에서 고를 수 있습니다. 곡의 멜로디에 맞춰 시청자에게 보내는 노래만 보정하고, 헤드폰에서는 원음이 그대로 들립니다. 반주 타이밍도 자동으로 맞춰집니다. 먼저 믹서에서 ‘멜로디 만들기’를 누르세요. 멜로디가 없는 곡은 보정하지 않습니다. Windows 데스크톱 앱 전용입니다.",
            "人声混音新增「修音」，可选关闭、轻修或重修。它会跟着歌曲的旋律修正送给观众的歌声，你的耳机里仍是原声，伴奏也会自动对齐。第一次用请先在混音面板按「建立旋律」；没有旋律的歌不会修。仅支持 Windows 桌面版。", "El mezclador vocal ahora permite desactivar la corrección de afinación o elegir entre dos niveles, suave e intenso. Sigue la melodía de la canción y afina la voz que escucha tu público. Tú sigues oyendo tu voz original en los auriculares. El acompañamiento se sincroniza automáticamente. Primero elige «Generar melodía» en el mezclador. Las canciones sin melodía se reproducen sin cambios. Solo está disponible en la aplicación de escritorio para Windows.",
          ],
        },
        {
          feature: 'vocal-desk',
          title: ["請更新混音的 OBS 外掛", "Update the mixer’s OBS plugin", "ミキサーの OBS プラグインを更新してください", "믹서의 OBS 플러그인을 업데이트하세요", "请更新混音的 OBS 插件", "Actualiza el complemento de OBS del mezclador"],
          desc: [
            "有用人聲混音的話，這版要另外更新 OBS 外掛：先完全關閉 OBS，再到人聲混音的「開播檢查」更新。沒有更新仍可使用，但切換修音時伴奏可能短暫斷音。",
            "If you use the vocal mixer, this version needs a separate OBS plugin update. Close OBS completely, then update it from Stream check in the vocal mixer. The old plugin still works, but the backing may drop out briefly when you switch pitch correction.",
            "ボーカルミックスをお使いの場合は、OBS プラグインも更新してください。OBS を完全に終了してから、ボーカルミックスの「配信前チェック」で更新します。旧版のままでも使えますが、音程補正を切り替えるときに伴奏が一瞬途切れることがあります。",
            "보컬 믹싱을 사용한다면 OBS 플러그인도 따로 업데이트해야 합니다. OBS를 완전히 종료한 뒤 보컬 믹싱의 ‘방송 전 점검’에서 업데이트하세요. 이전 플러그인도 쓸 수 있지만, 음정 보정을 전환할 때 반주가 잠깐 끊길 수 있습니다.",
            "有用人声混音的话，这版要另外更新 OBS 插件：先完全关闭 OBS，再到人声混音的「开播检查」更新。没有更新仍可使用，但切换修音时伴奏可能短暂断音。", "Si usas el mezclador vocal, esta versión requiere que actualices el complemento de OBS por separado. Cierra OBS por completo y actualiza el complemento desde «Comprobación de transmisión» en el mezclador vocal. El complemento anterior sigue funcionando, pero el acompañamiento podría cortarse un instante al cambiar la corrección de afinación.",
          ],
        },
        {
          feature: 'vocal-desk',
          title: ["混音快速設定與多場景輸出", "Quick mixer setup across OBS scenes", "ミキサーのクイック設定と複数シーンへの出力", "믹서 빠른 설정과 여러 OBS 장면에 출력하기", "混音快速设置与多场景输出", "Configura el mezclador en varias escenas de OBS"],
          desc: [
            "第一次使用有四步引導。平常用「快速」就能選音色、調修音和音量、試聽再送出。現在可一次加入多個 OBS 場景，切到未加入的場景時會提醒你。歌曲開始播放後才會自動切換演唱音色。",
            "A four-step guide walks you through setup. Use Quick to choose a tone, adjust pitch correction and volume, and monitor the result. Add the mix to several OBS scenes at once and get a warning if you switch to one without it. Automatic switching now waits for playback to start before applying the singing tone.",
            "初回は 4 ステップで設定できます。「クイック」で音色、音程補正、音量を調整して試聴し、複数の OBS シーンにまとめて追加できます。未設定のシーンに切り替えるとお知らせします。歌唱用の音色への自動切替は曲の再生開始に合わせます。",
            "처음에는 네 단계로 설정해요. ‘빠른 설정’에서 음색, 음정 보정, 음량을 조절하고 미리 들어 보세요. 여러 OBS 장면에 한 번에 추가할 수 있고, 믹스를 넣지 않은 장면으로 전환하면 알려 줘요. 노래 음색은 곡 재생이 시작될 때 자동으로 바뀌어요.",
            "首次使用有四步引导。平时用“快速”就能选音色、调修音和音量、试听再输出。现在可以一次添加到多个 OBS 场景，切换到未添加的场景时会提醒你。歌曲开始播放后才会自动切换演唱音色。", "Una guía de cuatro pasos te ayuda a configurar el mezclador. En «Rápido» puedes elegir un sonido, ajustar la afinación y el volumen y escuchar el resultado. Añade la mezcla a varias escenas de OBS a la vez y recibe un aviso si cambias a una que no la incluye. El cambio automático ahora espera a que empiece la reproducción para aplicar los ajustes de canto.",
          ],
        },
        {
          title: ["更快找到原曲，縮短伴奏等待時間", "Find the studio track and get the backing track sooner", "原曲を探しやすく、伴奏の待ち時間も短く", "원곡 검색과 반주 준비가 더 빨라졌어요", "更快找到原曲，缩短伴奏等待时间", "Encuentra la versión de estudio y prepara la pista instrumental más rápido"],
          desc: [
            "搜尋會先顯示 YouTube Music 歌曲，再補上其他影片，方便挑到與歌詞對得上的錄音室版本。製作伴奏沿用原本的分離模型，會依可用顯示記憶體調整工作量，減少直播時的負擔。",
            "YouTube Music songs appear before other videos, making it easier to pick the studio recording that matches your lyrics. Backing tracks use the same separation model, with the workload adjusted to available GPU memory to reduce the load while streaming.",
            "YouTube Music の楽曲をほかの動画より先に表示するので、歌詞のタイミングに合うスタジオ音源を選びやすくなりました。伴奏作成には従来の分離モデルを使い、GPU メモリの空きに応じて処理量を調整して配信中の負荷を抑えます。",
            "다른 영상보다 YouTube Music 곡을 먼저 보여 줘서 가사 타이밍에 맞는 스튜디오 음원을 고르기 쉬워졌어요. 반주를 만들 때는 기존 분리 모델을 그대로 쓰고, 남은 GPU 메모리에 맞춰 작업량을 조절해 방송 중 부담을 줄여요.",
            "搜索会先显示 YouTube Music 歌曲，再补上其他视频，方便挑选与歌词同步的录音室版本。制作伴奏沿用原来的分离模型，会根据可用显存调整工作量，减轻直播时的负担。", "Las canciones de YouTube Music aparecen antes que los demás videos para que encuentres la grabación de estudio que coincide con la letra. El modelo de separación sigue siendo el mismo y ahora ajusta la carga a la memoria disponible de la GPU para consumir menos recursos durante el directo.",
          ],
        },
        {
          title: ["歌單與練唱更順手", "Smoother playlists and practice", "曲リストと練習の改善", "재생목록과 연습 기능 개선", "歌单与练唱更顺手", "Listas de reproducción y práctica más fluidas"],
          desc: [
            "長清單搜尋和經典歌單拖曳更流暢。同一首歌排了兩次，練唱會分開計分。取消安裝 AI 元件時，若剛好已安裝完成，會等你按「繼續」才恢復原操作。",
            "Searching long lists and dragging songs in Classic view are smoother. Practice scores repeated entries separately. If AI installation finishes just as you cancel, the original action stays paused until you choose Continue.",
            "長いリストの検索とクラシック表示での並べ替えがスムーズになりました。同じ曲が 2 回入っていても練習では別々に採点します。キャンセルと同時に AI のインストールが完了した場合は、「続行」を押すまで元の操作を再開しません。",
            "긴 목록 검색과 클래식 목록의 드래그가 더 부드러워졌어요. 같은 곡을 두 번 넣어도 연습 점수는 따로 매겨요. AI 설치를 취소하는 순간 설치가 끝나더라도 ‘계속’을 눌러야 원래 작업을 다시 시작해요.",
            "长列表搜索和经典歌单拖动更流畅。同一首歌排了两次，练唱会分开计分。取消安装 AI 组件时，如果刚好已经安装完成，会等你点击“继续”才恢复原操作。", "Las búsquedas en listas largas y el arrastre de canciones en la vista clásica funcionan con más fluidez. En «Práctica», cada repetición de una canción se puntúa por separado. Si la instalación de los componentes de IA termina justo cuando la cancelas, la acción original queda en pausa hasta que elijas «Continuar».",
          ],
        },
        {
          title: ["修正與改善", "Fixes and improvements", "修正と改善", "수정 및 개선", "修正与改善", "Correcciones y mejoras"],
          desc: [
            "緊急隱藏現在會一起藏住歌單、練唱和觀眾演出。雙路音訊延後觀眾聽到的音樂時，歌詞和舞台會跟著延後。換機備份在還原前會先確認原資料完整。也改善了混音裝置的錯誤說明、耳機重連、歌曲庫捲動與輸入法選字。",
            "Emergency hide now also covers the setlist, practice and audience shows. When dual audio delays the music for viewers, lyrics and stage follow. Restoring a backup first checks that your current data is safely copied. Mixer device messages, headphone reconnection, song library scrolling and typing with an input method are improved too.",
            "緊急非表示で、セットリスト、練習、視聴者演出もまとめて隠れるようになりました。デュアルオーディオで視聴者側の音楽を遅らせると、歌詞とステージも合わせて遅れます。バックアップの復元前に、今のデータを完全に控えられたか確認します。ミキサーのデバイスエラーの説明、ヘッドホンの再接続、曲ライブラリのスクロール、日本語入力の確定も改善しました。",
            "긴급 숨기기가 세트리스트, 연습, 시청자 연출까지 함께 숨깁니다. 듀얼 오디오로 시청자가 듣는 음악을 늦추면 가사와 무대도 함께 늦춰집니다. 백업을 복원하기 전에 현재 데이터가 온전히 복사되었는지 확인합니다. 믹서 장치 오류 안내, 헤드폰 재연결, 곡 라이브러리 스크롤, 입력기 사용도 개선했습니다.",
            "紧急隐藏现在会一起藏住歌单、练唱和观众演出。双路音频延后观众听到的音乐时，歌词和舞台会跟着延后。换机备份在还原前会先确认原资料完整。也改善了混音设备的错误说明、耳机重连、歌曲库滚动与输入法选字。", "La opción de ocultar todo en caso de emergencia ahora incluye el repertorio, la práctica y los efectos del público. Si la salida de audio dual retrasa la música que escucha el público, la letra y el escenario se ajustan a ese retraso. Antes de restaurar una copia de seguridad se verifica que tus datos actuales ya estén respaldados. También mejoramos los mensajes sobre dispositivos del mezclador, la reconexión de auriculares, el desplazamiento por la biblioteca y la escritura con métodos de entrada.",
          ],
        },
      ],
    },
    {
      version: '1.4.0',
      date: '2026-12-25',
      items: [
        {
          feature: 'live-stage',
          title: ["聲嶼 Live Stage", "Live Stage", "Live Stage", "Live Stage", "声屿 Live Stage", "Live Stage"],
          desc: [
            "把 VTube Studio 角色帶上 15 座 3D 舞台。從主控台播放歌曲，鏡頭、燈光和歌詞會跟著音樂變化，畫面直接送進 OBS。第一次使用請從「Live Stage 新手教學」開始。",
            "Take your VTube Studio avatar to 15 3D stages. Start a song and the cameras, lights and lyrics follow the music, with the picture sent straight to OBS. New here? Start with the Live Stage guide.",
            "VTube Studio のアバターで 15 の 3D ステージへ。曲を再生すると、音楽に合わせてカメラ、照明、歌詞が動き、映像はそのまま OBS に届きます。はじめての方は Live Stage のガイドからどうぞ。",
            "VTube Studio 캐릭터로 15개 3D 무대에 서세요. 곡을 재생하면 카메라와 조명, 가사가 음악에 맞춰 움직이고 화면은 바로 OBS로 전달됩니다. 처음이라면 Live Stage 가이드부터 시작하세요.",
            "把 VTube Studio 角色带上 15 座 3D 舞台。从主控台播放歌曲，镜头、灯光和歌词会跟着音乐变化，画面直接送进 OBS。第一次使用请从「Live Stage 新手教学」开始。", "Lleva tu avatar de VTube Studio a 15 escenarios en 3D. Al reproducir una canción, las cámaras, las luces y la letra siguen la música y la imagen llega directamente a OBS. Si es tu primera vez, consulta la guía de Live Stage.",
          ],
        },
        {
          feature: 'vocal-desk',
          title: ["人聲混音", "Vocal mixer", "ボーカルミックス", "보컬 믹싱", "人声混音", "Mezclador vocal"],
          desc: [
            "麥克風直接在聲嶼裡加效果再送進 OBS。內建 12 種音色，講話和唱歌可以各用一種，打開自動切換後會跟著歌曲換；錄 5 秒就能反覆比較音色，不影響直播。需要安裝 OBS 外掛，僅支援 Windows。",
            "Add effects to your mic inside Elitesand Pro and send it to OBS. Choose from 12 built-in tones, use one for talking and another for singing (turn on auto switch to change with the song), and compare tones on a 5-second take without touching your live sound. Requires the OBS plugin; Windows only.",
            "マイクの音にアプリ内でエフェクトをかけて OBS へ送れます。内蔵の音色は 12 種類。トークと歌に別の音色を割り当て、自動切替をオンにすると曲に合わせて切り替わります。5 秒録音すれば、配信の音を変えずに聴き比べられます。OBS プラグインが必要です（Windows のみ）。",
            "마이크 소리에 앱에서 바로 효과를 입혀 OBS로 보냅니다. 기본 음색은 12가지이며, 토크와 노래에 서로 다른 음색을 지정하고 자동 전환을 켜면 곡에 맞춰 바뀝니다. 5초만 녹음하면 방송 소리를 바꾸지 않고 음색을 비교할 수 있습니다. OBS 플러그인이 필요하며 Windows 전용입니다.",
            "麦克风直接在声屿里加效果再送进 OBS。内置 12 种音色，讲话和唱歌可以各用一种，打开自动切换后会跟着歌曲换；录 5 秒就能反复比较音色，不影响直播。需要安装 OBS 插件，仅支持 Windows。", "Aplica efectos al micrófono en Elitesand Pro y envía el sonido a OBS. Elige entre 12 ajustes de voz, usa uno para hablar y otro para cantar y activa el cambio automático para alternarlos cuando empiece o termine una canción. Puedes comparar los ajustes con una grabación de 5 segundos sin alterar el audio en directo. Requiere el complemento de OBS y solo está disponible en Windows.",
          ],
        },
        {
          feature: 'practice-cards',
          title: ["演唱收藏卡", "Performance cards", "歌唱コレクション", "노래 컬렉션 카드", "演唱收藏卡", "Tarjetas de actuación"],
          desc: [
            "用麥克風唱完整首並取得分數，就能拆一包收藏卡，卡面可以換成自己的立繪。也能把卡片發給觀眾收進卡冊，觀眾再用聊天室或頻道點數在你的直播上秀卡。",
            "Finish a scored song with your mic to open a card pack, with your own artwork on the cards if you like. Share cards with viewers for their albums, and let them show a card on your stream through chat or Channel Points.",
            "マイクで 1 曲歌い切って採点されると、カードパックを開封できます。カードの絵柄は自分のイラストに変えられます。視聴者に配ってアルバムに集めてもらい、チャットやチャンネルポイントで配信に表示してもらうこともできます。",
            "마이크로 한 곡을 끝까지 부르고 점수를 받으면 카드 팩을 열 수 있습니다. 카드 그림은 내 일러스트로 바꿀 수 있습니다. 시청자에게 카드를 나눠 주고, 시청자는 채팅이나 채널 포인트로 방송에 카드를 띄울 수 있습니다.",
            "用麦克风唱完整首并取得分数，就能拆一包收藏卡，卡面可以换成自己的立绘。也能把卡片发给观众收进卡册，观众再用聊天室或频道点数在你的直播上秀卡。", "Termina una canción puntuada con tu micrófono para abrir un sobre de tarjetas. Puedes personalizarlas con tus propias ilustraciones, compartirlas con el público para que las coleccione en álbumes y dejar que las muestre en el directo mediante el chat o los puntos del canal.",
          ],
        },
        {
          feature: 'template-dewdrop',
          title: ["兩款新歌詞模板", "Two new lyric templates", "歌詞テンプレート 2 種を追加", "새 가사 템플릿 2종", "两款新歌词模板", "Dos nuevas plantillas de letras"],
          desc: [
            "「露珠匯流」讓每個詞像水珠落下，匯成一句；「撞拍積木」讓每個詞踩著拍子撞上來，咬合成一整塊。",
            "In Dewdrop Confluence, each word falls like a drop and pools into the line. In Beat Blocks, each word slams in on the beat and locks into one block.",
            "「露の合流」は言葉がしずくになって落ち、集まって一行になります。「ビートブロック」は言葉が拍に乗ってぶつかり、ひとつの塊に組み上がります。",
            "‘이슬의 합류’는 낱말이 물방울처럼 떨어져 한 줄로 모입니다. ‘비트 블록’은 낱말이 박자에 맞춰 부딪혀 하나의 덩어리로 맞물립니다.",
            "「露珠汇流」让每个词像水珠落下，汇成一句；「撞拍积木」让每个词踩着拍子撞上来，咬合成一整块。", "En «Confluencia de gotas», cada palabra cae como una gota y se une a las demás para formar la línea. En «Bloques rítmicos», las palabras entran con fuerza en cada pulso y encajan en un solo bloque.",
          ],
        },
        {
          feature: 'mini-player-volume',
          title: ["迷你播放器音量","Mini player volume","ミニプレーヤーの音量","미니 플레이어 음량","迷你播放器音量","Volumen del minirreproductor"],
          desc: [
            "底部迷你播放器可以直接調音量，不用切回直播頁。",
            "Adjust the volume right from the mini player at the bottom, without going back to the Live page.",
            "画面下のミニプレーヤーから直接音量を調整できます。ライブページに戻る必要はありません。",
            "아래쪽 미니 플레이어에서 바로 음량을 조절할 수 있어 라이브 페이지로 돌아가지 않아도 됩니다.",
            "底部迷你播放器可以直接调音量，不用切回直播页。", "Ajusta el volumen en el minirreproductor de la parte inferior sin volver a «En directo».",
          ],
        },
        {
          title: ["修正與穩定性","Fixes and stability","不具合の修正と安定性","오류 수정과 안정성","修正与稳定性","Correcciones y estabilidad"],
          desc: [
            "修正點歌排隊、歌詞對時、OBS 歌單、備份還原與手機遙控等問題，並改善長時間直播的穩定性。「開始新場次」現在直播中也能按，不會再卡住。",
            "Fixes for request queues, lyric timing, OBS setlists, backup and restore, and the phone remote, plus better stability on long streams. “Start new session” no longer gets stuck and now works while you are live.",
            "リクエストの待ち順、歌詞のタイミング、OBS セットリスト、バックアップと復元、スマホリモコンなどの不具合を修正し、長時間配信の安定性を改善しました。「新しいセッションを開始」は配信中でも押せるようになり、押せないままになることもなくなりました。",
            "신청곡 대기열, 가사 싱크, OBS 세트리스트, 백업과 복원, 휴대폰 리모컨 등의 문제를 고치고 긴 방송에서의 안정성을 개선했습니다. ‘새 세션 시작’은 이제 방송 중에도 누를 수 있고, 눌리지 않는 상태로 남지 않습니다.",
            "修正点歌排队、歌词对时、OBS 歌单、备份还原与手机遥控等问题，并改善长时间直播的稳定性。「开始新场次」现在直播中也能按，不会再卡住。", "Corregimos problemas en las colas de peticiones, la sincronización de letras, los repertorios de OBS, las copias de seguridad y su restauración y el control remoto del teléfono. También mejoramos la estabilidad en transmisiones largas. «Iniciar nueva sesión» ya no se bloquea y puedes usarlo en directo.",
          ],
        },
        {
          title: ['匿名使用統計加入新功能', 'Anonymous usage statistics cover the new features', '匿名利用統計に新機能を追加', '익명 사용 통계에 새 기능 추가', '匿名使用统计加入新功能', 'Estadísticas de uso anónimas de las nuevas funciones'],
          desc: ['每日匿名統計新增 Live Stage、人聲混音與演唱收藏卡：有沒有用到、開啟是否成功、用了哪座舞台。不含裝置名稱、混音設定、聲音或卡片內容，也可以在「設定」關閉。', 'The daily anonymous statistics now cover Live Stage, the vocal mixer and collectible cards: whether they were used, whether they started successfully, and which stage was used. Device names, mixer settings, audio and card contents are never included, and you can turn this off in Settings.', '毎日の匿名統計に Live Stage、ボーカルミックス、歌唱コレクションカードを追加しました。使ったかどうか、正常に開始できたか、どの舞台を使ったかだけを記録します。デバイス名、ミックス設定、音声、カードの内容は含まれず、「設定」でオフにできます。', '매일 익명 통계에 Live Stage, 보컬 믹싱, 공연 수집 카드를 추가했습니다. 사용 여부, 정상 시작 여부, 사용한 무대만 기록합니다. 장치 이름, 믹싱 설정, 소리, 카드 내용은 포함되지 않으며 「설정」에서 끌 수 있습니다.', '每日匿名统计新增 Live Stage、人声混音与演唱收藏卡：有没有用到、开启是否成功、用了哪座舞台。不含设备名称、混音设置、声音或卡片内容，也可以在「设置」关闭。', 'Las estadísticas anónimas diarias ahora indican si se usaron Live Stage, el mezclador vocal y las tarjetas coleccionables, si se iniciaron correctamente y qué escenario se utilizó. Nunca incluyen nombres de dispositivos, ajustes del mezclador, audio ni contenido de las tarjetas. Puedes desactivarlas en «Ajustes».'],
        },
      ],
    },
    {
      version: '1.3.4',
      date: '2026-12-12',
      items: [
        {
          title: ['2026 聖誕特別活動與聖誕卡', '2026 Christmas Event & Christmas Cards', '2026 クリスマスイベント＆クリスマスカード', '2026 크리스마스 이벤트 & 크리스마스 카드', '2026 圣诞特别活动与圣诞卡', 'Evento y tarjetas de Navidad de 2026'],
          desc: [
            '「畫面 → 聖誕活動」限時開放至 2026 年底（首次進入會自動帶你走一次互動教學）。連結 NekoLive 後觀眾斗內會自動累計並把五種吊飾掛上畫面、點亮聖誕樹，也可直接手動輸入；達標慶祝與謝幕名單都能一鍵播放。全新「聖誕卡」功能可把唱歌當下的歌詞（或自訂文字，不播歌也能送）加上你的手寫簽名做成卡片飛進 OBS，右側提供即時預覽，收台時能補做今晚點歌觀眾的卡片、播卡牆謝幕並匯出 PNG。',
            'The limited-time Christmas Event is open under Overlays › Christmas Event through the end of 2026 (an interactive guide walks you through on first visit). Link NekoLive to sync donations automatically and hang five ornament styles as the tree lights up, or add entries manually; replay goal celebrations and credits anytime. With Christmas Cards, turn the current lyric (or your own custom text, even while paused) plus your handwritten signature into a card on OBS with live preview, then generate missing requester cards, roll the card wall, and export PNGs at sign-off.',
            '「画面 → クリスマスイベント」が 2026 年末まで期間限定で開放されます（初回は対話ガイドが自動で案内します）。NekoLive と連携すると投げ銭が自動集計されて 5 種類の飾りが並び、ツリーが点灯します（手動入力にも対応）。新機能「クリスマスカード」では、歌っている今の歌詞や自由文（曲の再生外でも送信可）に手書きサインを添えて OBS に表示でき、右側でリアルタイムにプレビュー。配信終わりにはリクエスト分のカード補完、カード一覧演出、PNG 書き出しまでまとめて行えます。',
            '‘화면 → 크리스마스 이벤트’가 2026년 말까지 기간 한정으로 열립니다(처음 들어가면 안내 튜토리얼이 자동으로 시작됩니다). NekoLive를 연결하면 후원이 자동 집계되어 장식 5종이 걸리고 트리에 불이 켜지며, 직접 입력할 수도 있습니다. 새 기능 ‘크리스마스 카드’로 지금 부르는 가사나 직접 적은 문구(곡을 재생하지 않아도 전송 가능)에 손글씨 서명을 더해 OBS에 띄우고 오른쪽에서 바로 미리 볼 수 있습니다. 방송 마무리에는 신청곡 카드 일괄 생성, 카드 월, PNG 내보내기까지 지원합니다.',
            '「画面 → 圣诞活动」限时开放至 2026 年底（首次进入会自动带你走一次互动教学）。连接 NekoLive 后观众打赏会自动累计并把五种挂饰挂上画面、点亮圣诞树，也可直接手动输入；达标庆祝与谢幕名单都能一键播放。全新「圣诞卡」功能可把唱歌当下的歌词（或自定义文字，不播歌也能送）加上你的手写签名做成卡片飞进 OBS，右侧提供实时预览，收台时能补做今晚点歌观众的卡片、播卡墙谢幕并导出 PNG。', 'El evento navideño estará disponible hasta finales de 2026 en «Superposiciones › Evento de Navidad». Una guía interactiva te acompaña en la primera visita. Vincula NekoLive para sincronizar las donaciones automáticamente o añádelas a mano. Cuelga adornos de cinco estilos mientras se ilumina el árbol y repite las celebraciones de metas y los créditos cuando quieras. Con las tarjetas de Navidad puedes combinar la línea actual de la canción o un texto propio con tu firma manuscrita, incluso en pausa, y ver el resultado en OBS en tiempo real. Antes de despedirte, genera las tarjetas pendientes de quienes hicieron peticiones, muestra el mural en movimiento y exporta las tarjetas en PNG.',
          ],
        },
        {
          feature: 'donation-show',
          title: ['斗內演出與觀眾演出獨立分頁', 'Donation shows & dedicated Viewer Shows tab', '投げ銭の演出と独立した視聴者演出タブ', '후원 연출과 독립된 시청자 연출 탭', '打赏演出与观众演出独立分页', 'Efectos para donaciones y pestaña «Efectos del público»'],
          desc: [
            '觀眾演出從公開點歌頁移至「畫面 → 觀眾演出」並改成雙欄一屏排版。新增「斗內時演出」：觀眾斗內時在 OBS 播全畫面演出，依金額分四級，可連結 NekoLive 自動接收或手動輸入；提供三個聖誕主題並同步加入訂閱／贈訂／揪團隨機演出，聲嶼只讀斗內紀錄、不經手金流。',
            'Viewer Shows now have their own two-column tab under Overlays › Viewer Shows. New Donation shows play full-screen OBS effects across four amount tiers, synced from NekoLive or entered manually, including three Christmas themes also available for subs, gift subs, and raids. Elitesand Pro only reads donation records and never handles payments.',
            '視聴者演出が「画面 → 視聴者演出」の独立した 2 列タブになりました。新たに投げ銭演出に対応し、金額に応じた 4 段階の全画面演出を OBS で再生できます（NekoLive 自動連携・手動入力の両対応）。3 種類のクリスマス演出はサブスク・ギフト・レイドにも追加されました。Elitesand Pro は記録を読むだけで決済は扱いません。',
            '시청자 연출이 ‘화면 → 시청자 연출’의 독립된 2열 탭으로 옮겨졌습니다. 새 후원 연출은 금액에 따라 4단계 전체 화면 연출을 OBS에 띄우며 NekoLive 자동 연동과 직접 입력을 모두 지원합니다. 크리스마스 테마 3종은 구독·선물 구독·레이드에도 추가되었습니다. Elitesand Pro는 기록만 읽고 결제는 다루지 않습니다.',
            '观众演出从公开点歌页移至「画面 → 观众演出」并改成双栏一屏排版。新增「打赏时演出」：观众打赏时在 OBS 播全屏演出，按金额分四级，可连接 NekoLive 自动接收或手动输入；提供三个圣诞主题并同步加入订阅／赠订／揪团随机演出，声屿只读取打赏记录、不经手资金。', '«Superposiciones › Efectos del público» ahora tiene su propia pestaña de dos columnas. Los nuevos efectos para donaciones se reproducen a pantalla completa en OBS según cuatro niveles de importe. Puedes sincronizar las donaciones desde NekoLive o introducirlas a mano. Los tres temas navideños también están disponibles para suscripciones, suscripciones de regalo y raids. Elitesand Pro solo lee los registros de donaciones y nunca procesa pagos.',
          ],
        },
        {
          feature: 'setlist-single-mode',
          title: ['全部 16 款一般歌單支援單曲模式與切歌動畫', 'Single-song mode & transitions for all 16 general setlists', '通常セットリスト 16 種すべてで単曲モードと切替演出に対応', '일반 세트리스트 16종 모두 단일 곡 모드와 전환 애니메이션 지원', '全部 16 款常规歌单支持单曲模式与切歌动画', 'Modo de una sola canción y transiciones en los 16 diseños generales del repertorio'],
          desc: [
            '16 款一般 OBS 歌單版型全面新增「顯示模式（完整清單／單曲）」，切換單曲時可搭配 5 組切歌轉場動畫，沒播歌時可選擇顯示待機文字或退回同模板完整清單。',
            'All 16 general OBS setlist layouts now offer a Display mode switch (Full list / Single song) with five track-switch transition styles, and can show idle text or fall back to the full list when nothing is playing.',
            '16 種類の通常 OBS セットリストすべてに「表示モード（全体一覧／単曲）」と 5 種類の曲切替アニメーションを追加。未再生時は待機テキスト表示か同テンプレートの全体一覧に戻せます。',
            '16종의 일반 OBS 세트리스트 모두에 ‘표시 모드(전체 목록 / 단일 곡)’와 5가지 곡 전환 애니메이션이 추가되었습니다. 재생 중이 아닐 때는 대기 문구를 띄우거나 같은 템플릿의 전체 목록으로 돌아갈 수 있습니다.',
            '16 款常规 OBS 歌单版型全面新增「显示模式（完整列表／单曲）」，切换单曲时可搭配 5 组切歌转场动画，没播歌时可选择显示待机文字或退回同模板完整列表。', 'En los 16 diseños generales del repertorio para OBS puedes alternar entre «Lista completa» y «Una canción» y elegir una de cinco transiciones al cambiar de canción. Cuando no haya nada en reproducción, puedes mostrar un texto de espera o volver a la lista completa.',
          ],
        },
        {
          feature: 'setlist-previews',
          title: ['歌單版型預覽縮圖與展開狀態記憶', 'Setlist preview thumbnails & remembered gallery layout', 'セットリストのサムネイル表示と開閉状態の記憶', '세트리스트 미리보기 썸네일과 펼침 상태 기억', '歌单版型预览缩略图与展开状态记忆', 'Miniaturas del repertorio y preferencias de la galería'],
          desc: [
            '歌單版型選擇器新增 17 款靜態預覽縮圖與顯示開關；歌詞與歌單的版型清單改為直接展開不收起，並記住各設定區塊的收合狀態。',
            'The setlist picker now includes 17 static preview thumbnails with a toggle; lyric and setlist template galleries stay expanded and remember each section’s collapse state.',
            'セットリスト選択に 17 種の静的プレビューサムネイルと切替スイッチを追加。歌詞・セットリストのテンプレート一覧は常時展開し、各設定ブロックの開閉状態を記憶します。',
            '세트리스트 선택기에 17종의 정적 미리보기 썸네일과 토글이 추가되었고, 가사·세트리스트 템플릿 목록은 펼쳐진 상태를 유지하며 각 설정 구역의 접힘 상태를 기억합니다.',
            '歌单版型选择器新增 17 款静态预览缩略图与显示开关；歌词与歌单的版型列表改为直接展开不收起，并记住各设置区块的收起状态。', 'El selector de repertorios incluye 17 miniaturas estáticas que puedes mostrar u ocultar. Las galerías de plantillas de letras y de repertorio se mantienen desplegadas y recuerdan qué secciones dejaste abiertas o cerradas.',
          ],
        },
        {
          feature: 'machine-backup',
          title: ['換機本機備份與啟動前安全還原', 'Local machine backup & pre-startup safe restore', '機種変更バックアップと起動前の安全復元', '기기 이전 로컬 백업 및 시작 전 안전 복원', '换机本地备份与启动前安全还原', 'Copia de seguridad local y restauración segura antes de iniciar'],
          desc: [
            '「設定 → 元件與更新」新增「換機備份與還原」，可一鍵匯出設定、歌曲庫與歌單成 `.zip`（嚴格排除登入憑證與密碼）；換機後匯入會在下次啟動前自動安全還原，出錯自動回滾不傷既有資料。',
            'Settings › Components & updates now includes Machine backup & restore to export settings, library, and playlists as a `.zip` (strictly excluding credentials and passwords) and safely restore on next launch with automatic rollback.',
            '「設定 → コンポーネントと更新」にバックアップと復元を追加。認証情報やパスワードを除いた設定・曲ライブラリ・セットリストを `.zip` で書き出し、次回起動前に安全に復元できます（失敗時は自動ロールバック）。',
            '‘설정 → 구성 요소 및 업데이트’에 백업과 복원이 추가되었습니다. 로그인 정보와 비밀번호를 제외한 설정·곡 보관함·세트리스트를 `.zip`으로 내보내고 다음 실행 전 안전하게 복원할 수 있습니다(실패 시 자동 롤백).',
            '「设置 → 组件与更新」新增「换机备份与还原」，可一键导出设置、歌曲库与歌单成 `.zip`（严格排除登录凭据与密码）；换机后导入会在下次启动前自动安全还原，出错自动回滚不伤既有数据。', 'En «Ajustes › Componentes y actualizaciones» encontrarás «Copia de seguridad y restauración del equipo». Exporta tus ajustes, biblioteca y listas de reproducción a un archivo .zip que excluye las credenciales y contraseñas. Puedes restaurarlo al iniciar la aplicación. Si algo falla, se recupera automáticamente el estado anterior.',
          ],
        },
        {
          title: ['播放模式點歌補強與多項穩定性修正', 'Player mode request controls & stability fixes', 'プレイヤーモードのリクエスト改善と安定性修正', '플레이어 모드 신청곡 보강 및 안정성 수정', '播放模式点歌补强与多项稳定性修正', 'Peticiones en el reproductor y mejoras de estabilidad'],
          desc: [
            '播放模式補齊未連 Twitch 快捷跳轉、點歌規則入口與待決定列「不再播放（拒絕＋加入黑名單）」；媒體庫搬遷在播放模式播放中同樣防呆阻擋。同步修正逐字歌詞詞間空白、跟唱視圖同步、OBS 暫停跳轉、待機音樂壓低與恢復、練唱音高運算加速等超過百項穩定性與安全更新。',
            'Player mode adds a quick Twitch connect link, request rules shortcut, and a one-click "Reject & blacklist" action on pending requests, while library relocation now blocks during Player mode playback too. Also includes over a hundred stability, performance, and security fixes across word-timed lyrics, prompter sync, OBS paused seeking, BGM ducking, and practice pitch tracking.',
            'プレイヤーモードに Twitch 連携ショートカット、ルール入口、承認待ちの「拒否＋ブラックリスト」を追加し、再生中のライブラリ移動も防止。単語単位歌詞の空白保持、歌唱ビュー同期、OBS 一時停止シーク、BGM ダッキング、練習ピッチ解析の軽量化など多数の修正を行いました。',
            '플레이어 모드에 Twitch 연결 바로가기, 규칙 진입, 대기 신청곡 ‘거절+차단 목록 추가’를 보강했고 재생 중 라이브러리 이동도 차단합니다. 단어 단위 가사 공백, 따라 부르기 동기화, OBS 일시정지 탐색, BGM 덕킹, 연습 음정 분석 가속 등 다수의 안정성·보안 수정이 포함되었습니다.',
            '播放模式补齐未连 Twitch 快捷跳转、点歌规则入口与待决定列「不再播放（拒绝＋加入黑名单）」；媒体库搬迁在播放模式播放中同样防呆阻挡。同步修正逐字歌词词间空白、跟唱视图同步、OBS 暂停跳转、待机音乐压低与恢复、练唱音高运算加速等超过百项稳定性与安全更新。', 'El modo «Reproductor» incluye un enlace rápido para conectar Twitch, un acceso directo a las reglas de peticiones y la opción «Rechazar y añadir a la lista negra» para las peticiones pendientes. Tampoco se puede mover la biblioteca durante la reproducción en este modo. Se incluyen más de cien mejoras de estabilidad, rendimiento y seguridad en la sincronización palabra por palabra, el teleprónter, los saltos de posición en pausa en OBS, la reducción automática del volumen de la música de fondo y el seguimiento de afinación en «Práctica».',
          ],
        },
      ],
    },
    {
      version: '1.3.3',
      date: '2026-12-09',
      items: [
        {
          feature: 'player-mode',
          title: ['播放模式', 'Player mode', 'プレイヤーモード', '플레이어 모드', '播放模式', 'Modo «Reproductor»'],
          desc: [
            '左上角多了「直播｜播放」切換。播放模式是一個帶歌詞效果的播放器：打遊戲、聊天、畫圖時直接搜 YouTube／YouTube Music 或貼歌單連結來播，OBS 的歌詞照常出現，不用改 OBS 設定。可以調偏移、換一份歌詞、換動畫，每首歌都會記住；喜歡的歌按「加進歌曲庫」就留下來。點歌黑名單裡的歌在播放模式一律不播。直播的清單、已唱歌單都不會被動到，切回直播就跟原本一樣。播放佇列可以搜尋歌名、歌手；佇列底部會列出推薦歌曲，開著「自動播放」時佇列播完會接著播推薦的歌（可以關掉）。畫面改成播放器的樣子：播放鍵、進度和音量在最下方一條播放列；右欄上面是正在播放，下面是整欄大字歌詞，右欄可以拖拉調寬。換歌詞、偏移、樣式收進「歌詞輸出設定」，收起時會顯示目前的偏移和樣式。點封面可以全螢幕看正在播放，按 Esc 回來。佇列裡的歌可以一首一首移除。',
            'A new Live | Player switch at the top left. Player mode is a music player with lyric effects: while gaming, chatting or drawing, search YouTube / YouTube Music or paste a playlist link and play — the lyrics still show in OBS with no OBS changes. Adjust the offset, try other lyrics or change the animation; each song remembers its settings. Press "Add to Songs" to keep a song you like. Songs on the request blacklist never play in Player mode. Your live playlist and sung list are never touched; switch back to Live and everything is as you left it. You can search the play queue by title or artist, and recommended songs appear at the bottom of the queue; with Autoplay on (you can turn it off), they keep playing after the queue ends. The screen now looks like a music player: play, progress and volume sit in one bar along the bottom; the right column shows what is playing on top and large lyrics below, and you can drag it wider. Changing lyrics, offset and style is tucked into "Lyrics output settings", which shows the current offset and style when collapsed. Click the cover to view Now Playing full screen, and press Esc to return. Songs in the queue can be removed one by one.',
            '左上に「配信｜プレイヤー」の切り替えが増えました。プレイヤーモードは歌詞演出付きの音楽プレイヤーです。ゲームや雑談、お絵描きの配信中に YouTube／YouTube Music を検索したりプレイリストのリンクを貼ったりして再生でき、OBS の歌詞も OBS の設定を変えずにそのまま出ます。オフセット、別の歌詞、アニメーションを変えられ、曲ごとに記憶します。気に入った曲は「曲ライブラリに追加」で残せます。リクエストのブラックリストにある曲はプレイヤーモードでは再生しません。配信のプレイリストや歌った曲リストには一切触れないので、配信に戻せば元のままです。再生キューは曲名・アーティストで検索でき、キューの下にはおすすめの曲が並びます。「自動再生」がオンなら、キューが終わったあともおすすめの曲を続けて再生します（オフにもできます）。画面が音楽プレイヤーらしくなりました。再生ボタン、進行、音量は最下部の再生バーにまとまり、右の列は上が再生中の曲、下が大きな文字の歌詞で、ドラッグして幅を広げられます。歌詞の変更、オフセット、スタイルは「歌詞出力の設定」にまとめ、閉じているときは現在のオフセットとスタイルを表示します。ジャケットをクリックすると再生中の曲を全画面で表示し、Esc で戻ります。キューの曲は 1 曲ずつ削除できます。',
            '왼쪽 위에 "방송 | 플레이어" 전환이 생겼습니다. 플레이어 모드는 가사 연출이 있는 음악 플레이어입니다. 게임, 잡담, 그림 방송 중에 YouTube/YouTube Music을 검색하거나 재생목록 링크를 붙여넣어 재생하면 OBS 가사도 OBS 설정을 바꾸지 않고 그대로 나옵니다. 오프셋, 다른 가사, 애니메이션을 바꿀 수 있고 곡마다 기억합니다. 마음에 드는 곡은 "곡 보관함에 추가"로 남길 수 있습니다. 신청곡 차단 목록에 있는 곡은 플레이어 모드에서 절대 재생되지 않습니다. 방송 재생목록과 부른 곡 목록은 건드리지 않으므로 방송으로 돌아가면 그대로입니다. 재생 대기열은 곡명이나 가수로 검색할 수 있고, 대기열 아래에는 추천 곡이 표시됩니다. "자동 재생"을 켜 두면 대기열이 끝난 뒤에도 추천 곡을 이어서 재생합니다(끌 수 있습니다). 화면이 음악 플레이어처럼 바뀌었습니다. 재생 버튼, 진행 바, 볼륨은 맨 아래 재생 바에 모였고, 오른쪽 열은 위에 지금 재생 중인 곡, 아래에 큰 글씨 가사가 나오며 끌어서 너비를 넓힐 수 있습니다. 가사 변경, 오프셋, 스타일은 "가사 출력 설정"에 모았고, 접혀 있을 때는 현재 오프셋과 스타일을 보여 줍니다. 커버를 누르면 지금 재생 중인 곡을 전체 화면으로 보고, Esc로 돌아옵니다. 대기열의 곡은 하나씩 제거할 수 있습니다.',
            '左上角多了“直播｜播放”切换。播放模式是一个带歌词效果的播放器：打游戏、聊天、画图时直接搜索 YouTube／YouTube Music 或粘贴歌单链接来播，OBS 的歌词照常出现，不用改 OBS 设置。可以调偏移、换一份歌词、换动画，每首歌都会记住；喜欢的歌按“加入歌曲库”就留下来。点歌黑名单里的歌在播放模式一律不播。直播的列表、已唱歌单都不会被动到，切回直播就跟原本一样。播放队列可以搜索歌名、歌手；队列底部会列出推荐歌曲，开着“自动播放”时队列播完会接着播推荐的歌（可以关掉）。画面改成播放器的样子：播放键、进度和音量在最下方一条播放栏；右栏上面是正在播放，下面是整栏大字歌词，右栏可以拖动调宽。换歌词、偏移、样式收进“歌词输出设置”，收起时会显示当前的偏移和样式。点封面可以全屏查看正在播放，按 Esc 返回。队列里的歌可以逐首移除。', 'En la esquina superior izquierda puedes alternar entre «En directo» y «Reproductor». Mientras juegas, conversas o dibujas, busca música en YouTube o YouTube Music, o pega el enlace a una lista de reproducción. Las letras con efectos seguirán apareciendo en OBS sin cambiar su configuración. Ajusta el desfase, prueba otra letra o cambia la animación. Cada canción recuerda tus ajustes. Usa «Añadir a Canciones» para guardar las que te gusten. El reproductor nunca reproduce las canciones de la lista negra de peticiones y conserva intactas la lista del directo y las canciones que ya cantaste. Al volver a «En directo», todo estará como lo dejaste. Puedes buscar por título o artista en la cola. Al final verás recomendaciones que seguirán sonando cuando se vacíe la cola si activas la reproducción automática. Los controles de reproducción, progreso y volumen se agrupan en la barra inferior. La columna derecha muestra la canción actual y, debajo, la letra en grande. Arrastra el borde para ampliar la columna. En «Ajustes de salida de letras» puedes cambiar la letra, el desfase y el estilo. Al cerrar esa sección, el desfase y el estilo siguen a la vista. Haz clic en la portada para abrir «En reproducción» a pantalla completa y pulsa Esc para volver. También puedes quitar canciones de la cola una por una.',
          ],
        },
        {
          title: ['登入 YouTube Music，播自己的歌單', 'Sign in to YouTube Music for your own playlists', 'YouTube Music にログインして自分のプレイリストを再生', 'YouTube Music에 로그인해 내 재생목록 재생', '登录 YouTube Music，播自己的歌单', 'Inicia sesión en YouTube Music para usar tus listas'],
          desc: [
            '播放模式左邊可以登入 YouTube Music：會另外開一個瀏覽器視窗登入 Google，登入好後視窗會自己關掉（沒關的話手動關掉就好）；聲嶼看不到密碼，登入只留在這台電腦、隨時可以登出。登入後「我的歌單」會列出你的歌單和喜歡的音樂。不想登入也沒關係，貼上歌單連結照常能用。播放器現在也會顯示歌曲的真封面，背景顏色跟著封面變。',
            'You can now sign in to YouTube Music on the left side of Player mode: a separate browser window opens for signing in to Google (it closes by itself once you are signed in), Elitesand Pro never sees your password, and the sign-in stays on this computer until you sign out. After signing in, "My playlists" shows your playlists and liked music. Not signing in is fine too: pasted playlist links still work. The player now also shows real song covers, and the background colours follow them.',
            'プレイヤーモードの左側から YouTube Music にログインできます。Google へのログイン用に別のブラウザウィンドウが開き（ログインが済むと自動で閉じます）、Elitesand Pro がパスワードを見ることはなく、ログインはこのパソコンにだけ残り、いつでもログアウトできます。ログイン後は「マイプレイリスト」に自分のプレイリストと高く評価した曲が並びます。ログインしなくても、プレイリストのリンクを貼ればそのまま使えます。プレイヤーには曲の本物のジャケットが表示され、背景の色もそれに合わせて変わります。',
            '플레이어 모드 왼쪽에서 YouTube Music에 로그인할 수 있습니다. Google 로그인을 위해 별도의 브라우저 창이 열리고(로그인하면 창이 저절로 닫힘), Elitesand Pro는 비밀번호를 볼 수 없으며, 로그인은 이 컴퓨터에만 남고 언제든 로그아웃할 수 있습니다. 로그인하면 "내 재생목록"에 내 재생목록과 좋아요 표시한 음악이 표시됩니다. 로그인하지 않아도 재생목록 링크를 붙여넣으면 그대로 쓸 수 있습니다. 플레이어에 곡의 실제 커버가 표시되고 배경 색도 커버를 따라갑니다.',
            '播放模式左边可以登录 YouTube Music：会另外打开一个浏览器窗口登录 Google，登录好后窗口会自己关掉（没关的话手动关掉就好）；声屿看不到密码，登录只留在这台电脑上，随时可以退出。登录后“我的歌单”会列出你的歌单和喜欢的音乐。不想登录也没关系，粘贴歌单链接照常能用。播放器现在也会显示歌曲的真封面，背景颜色跟着封面变。', 'En la parte izquierda de «Reproductor» puedes iniciar sesión en YouTube Music. Se abrirá una ventana independiente del navegador para acceder a Google y se cerrará al terminar. Elitesand Pro nunca ve tu contraseña. La sesión permanece en este equipo hasta que la cierres. En «Mis listas de reproducción» verás tus listas y la música que marcaste con «Me gusta». También puedes seguir pegando enlaces a listas sin iniciar sesión. El reproductor ahora muestra las portadas reales y adapta los colores del fondo a cada una.',
          ],
        },
        {
          title: ['播放模式也能收觀眾點歌', 'Viewer requests in Player mode', 'プレイヤーモードでもリクエストを受け付け', '플레이어 모드에서도 신청곡 받기', '播放模式也能收观众点歌', 'Peticiones del público en el reproductor'],
          desc: [
            'Twitch 聊天室與忠誠點數點歌在播放模式也能用，規則、上限、回覆和退款都跟直播一樣。可以選「我來決定」（點歌先排著，按「下一首播」或「排到最後」）、「直接插歌」（照點歌順序插在這首後面）或關閉。黑名單裡的歌一律自動拒絕。直播那邊原本在等的點歌不會被動到。',
            'Twitch chat and channel-point requests now work in Player mode too, with the same rules, limits, replies and refunds as Live. Choose "I decide" (requests wait until you press "Play next" or "Add to end"), "Play right away" (inserted after this song in the order they came in) or Off. Songs on your blacklist are always turned down automatically. Requests already waiting in Live are left alone.',
            'Twitch のチャットとチャンネルポイントのリクエストがプレイヤーモードでも使えるようになりました。ルール、上限、返信、返却は配信と同じです。「自分で決める」（「次に流す」か「最後に入れる」を押すまで待機）、「すぐ割り込む」（届いた順に今の曲の後へ）、オフから選べます。ブラックリストの曲は必ず自動で見送ります。配信側で待っているリクエストには触れません。',
            'Twitch 채팅과 채널 포인트 신청곡을 플레이어 모드에서도 받을 수 있습니다. 규칙, 한도, 답장, 환불은 방송과 같습니다. "직접 결정"(“다음에 재생” 또는 “맨 뒤에 추가”를 누를 때까지 대기), "바로 끼워 넣기"(들어온 순서대로 지금 곡 뒤에), 끄기 중에서 고르세요. 차단 목록의 곡은 항상 자동으로 거절합니다. 방송 쪽에서 기다리는 신청곡은 건드리지 않습니다.',
            'Twitch 聊天室与忠诚点数点歌在播放模式也能用，规则、上限、回复和退款都跟直播一样。可以选“我来决定”（点歌先排着，按“下一首播”或“排到最后”）、“直接插歌”（按点歌顺序插在这首后面）或关闭。黑名单里的歌一律自动拒绝。直播那边原本在等的点歌不会被动到。', 'Las peticiones por chat y puntos del canal de Twitch también funcionan en «Reproductor» con las mismas reglas, límites, respuestas y reembolsos que en «En directo». Con «Yo decido», las peticiones esperan hasta que pulses «Reproducir siguiente» o «Añadir al final». Con «Reproducir de inmediato», se insertan después de la canción actual por orden de llegada. También puedes desactivar las peticiones. Las canciones de la lista negra se rechazan automáticamente. Las peticiones pendientes en «En directo» se conservan.',
          ],
        },
        {
          title: ['顯示歌曲的調', 'See the key of each song', '曲のキーを表示', '곡의 키 표시', '显示歌曲的调', 'Consulta la tonalidad de cada canción'],
          desc: [
            '直播面板與手機遙控的「變調」旁邊會顯示這首歌的調，變調後也會同時列出原調；判斷不太確定時（大小調難分、可能有轉調）會照實標出來。歌單模板可以打開「顯示調性」，接在正在播放那首的歌手後面（預設關閉）。Twitch 聊天室多了 !調性 指令，觀眾可以問目前這首是什麼調，回覆文字可以自己改。',
            'The Live panel and the phone remote now show the key of the current song next to "Key shift", and the original key too after you shift it. When the result is uncertain (major or minor is unclear, or the key may change during the song) it says so. Setlist templates have a new "Show key" option that adds the key after the artist of the song now playing (off by default). Twitch chat gets a new key command (!調性 by default) so viewers can ask what key the current song is in; the reply text can be edited.',
            '配信パネルとスマホリモコンの「キー変更」の横に今の曲のキーを表示し、キーを変えたときは原曲キーも並べて表示します。判定がはっきりしないとき（長調か短調か分からない、途中で転調している可能性がある）はそのまま表示します。セットリストのテンプレートで「キーを表示」をオンにすると、再生中の曲のアーティスト名の後ろにキーが出ます（標準はオフ）。Twitch チャットに今の曲のキーを聞けるコマンド（標準は !調性）が増え、返信の文面は自由に変えられます。',
            '방송 패널과 휴대폰 리모컨의 "키 변경" 옆에 지금 곡의 키가 표시되고, 키를 바꾸면 원키도 함께 보여 줍니다. 판별이 확실하지 않을 때(장조인지 단조인지 불확실하거나 곡 중간에 조가 바뀔 수 있을 때)는 그대로 표시합니다. 세트리스트 템플릿에서 "키 표시"를 켜면 지금 재생 중인 곡의 아티스트 이름 뒤에 키가 나옵니다(기본은 꺼짐). Twitch 채팅에 지금 곡의 키를 물어볼 수 있는 명령어(기본값 !調性)가 생겼고, 답장 문구는 직접 바꿀 수 있습니다.',
            '直播面板与手机遥控的“变调”旁边会显示这首歌的调，变调后也会同时列出原调；判断不太确定时（大小调难分、可能有转调）会如实标出来。歌单模板可以打开“显示调性”，接在正在播放那首的歌手后面（默认关闭）。Twitch 聊天室多了 !調性 指令，观众可以问当前这首是什么调，回复文字可以自己改。', 'El panel «En directo» y el control remoto del teléfono muestran la tonalidad actual junto a «Cambio de tono» y, si la modificas, también la original. Si no está claro si es mayor o menor, o si puede cambiar durante la canción, se indica en pantalla. La opción «Mostrar tonalidad» de las plantillas de repertorio permite añadirla después del artista de la canción actual. Está desactivada de forma predeterminada. El público también puede consultar la tonalidad en el chat de Twitch con un nuevo comando (!調性 de forma predeterminada). Puedes editar la respuesta.',
          ],
        },
        {
          feature: 'song-key-presets',
          title: ['一鍵男調、女調、適合我的調', 'One-tap male key, female key and My key', 'ワンタップで男性キー・女性キー・自分に合うキー', '한 번에 남성 키·여성 키·내게 맞는 키', '一键男调、女调、适合我的调', 'Tono masculino, tono femenino y mi tono con un toque'],
          desc: [
            '「變調」旁邊多了三個按鈕。「男調」「女調」會把歌移到一般男生、女生比較好唱的音高；「適合我的調」會依你練唱時的音域，挑你唱起來最舒服的調。「適合我的調」需要這首歌先分離過人聲，並且累積練唱 5 首才能使用，還不夠時按鈕旁會寫還差多少。',
            'Three new buttons sit next to "Key shift". "Male key" and "Female key" move the song to a pitch that is comfortable for most male or female voices; "My key" picks the key that suits you best based on the range you sing in practice. "My key" needs the song\'s vocals to be separated first, and unlocks after you have practiced 5 songs; until then the button tells you how much is left.',
            '「キー変更」の横に 3 つのボタンが増えました。「男性キー」「女性キー」は一般的な男性・女性が歌いやすい高さに曲を移し、「自分に合うキー」は練習で歌った音域から、いちばん歌いやすいキーを選びます。「自分に合うキー」は、その曲のボーカルを先に分離しておく必要があり、5 曲練習すると使えるようになります。足りないうちはボタンの横にあとどれくらいかを表示します。',
            '"키 변경" 옆에 버튼 세 개가 생겼습니다. "남성 키", "여성 키"는 일반적인 남성·여성 목소리가 부르기 편한 높이로 곡을 옮기고, "내게 맞는 키"는 연습할 때 부른 음역을 바탕으로 가장 편하게 부를 수 있는 키를 골라 줍니다. "내게 맞는 키"는 먼저 그 곡의 보컬을 분리해야 하고, 5곡을 연습하면 쓸 수 있습니다. 아직 부족하면 버튼 옆에 얼마나 남았는지 표시됩니다.',
            '“变调”旁边多了三个按钮。“男调”“女调”会把歌移到一般男生、女生比较好唱的音高；“适合我的调”会根据你练唱时的音域，挑你唱起来最舒服的调。“适合我的调”需要这首歌先分离过人声，并且累计练唱 5 首才能使用，还不够时按钮旁会写还差多少。', 'Junto a «Cambio de tono» encontrarás tres botones. «Tono masculino» y «Tono femenino» ajustan la canción a un tono cómodo para la mayoría de las voces masculinas o femeninas. «Mi tono» elige la tonalidad más adecuada para ti según el registro vocal que hayas usado en «Práctica». Requiere separar primero la voz de la canción y se desbloquea cuando hayas practicado 5 canciones. Hasta entonces, el botón te indica cuántas te faltan.',
          ],
        },
        {
          title: ['聊天室點歌可以直接打歌名', 'Request songs in chat by name', 'チャットで曲名だけでリクエスト', '채팅에서 곡 제목으로 신청', '聊天室点歌可以直接打歌名', 'Pide canciones por título en el chat'],
          desc: [
            'Twitch 聊天室點歌不用再貼連結，打「!點歌 稻香」或「!點歌 周杰倫 稻香」就會自動找歌，優先找 YouTube Music 的正式音源，不會抓到直播、Shorts 或合輯。開關、權限、冷卻、上限、黑名單和主播確認都跟原本的 !點歌 一樣，直播模式和播放模式都能用。找不到、正在搜尋別首、搜尋失敗時各有一句回覆，可以改字或關掉。忠誠點數兌換和 !挑戰 還是只收連結。',
            'Viewers no longer need to paste a link to request a song in Twitch chat: typing the request command with a title, or an artist and a title, finds the song automatically. Official tracks on YouTube Music come first, and live streams, Shorts and compilations are skipped. The on/off switch, permissions, cooldown, limits, blacklist and streamer approval all work the same as the existing request command, in both Live and Player mode. There are separate replies for "not found", "already searching for another song" and "search failed", which you can edit or turn off. Channel-point redemptions and the challenge command still take links only.',
            'Twitch チャットのリクエストでリンクを貼る必要がなくなりました。リクエストのコマンドに曲名、または歌手名と曲名を付けると自動で曲を探します。YouTube Music の公式音源を優先し、ライブ配信、ショート、まとめ動画は選びません。オン・オフ、権限、クールダウン、上限、ブラックリスト、配信者の確認はこれまでのリクエストコマンドと同じで、配信モードでもプレイヤーモードでも使えます。見つからないとき、別の曲を検索中のとき、検索に失敗したときにはそれぞれ返信があり、文面の変更やオフもできます。チャンネルポイントの交換とチャレンジのコマンドは、引き続きリンクのみです。',
            '이제 Twitch 채팅에서 신청곡을 받을 때 링크를 붙일 필요가 없습니다. 신청 명령어 뒤에 곡 제목이나 가수와 곡 제목을 쓰면 자동으로 곡을 찾습니다. YouTube Music의 공식 음원을 먼저 찾고, 라이브 방송, Shorts, 모음 영상은 고르지 않습니다. 켜기/끄기, 권한, 쿨다운, 한도, 차단 목록, 스트리머 확인은 기존 신청 명령어와 같고, 방송 모드와 플레이어 모드 모두에서 쓸 수 있습니다. 찾지 못했을 때, 다른 곡을 찾는 중일 때, 검색에 실패했을 때 각각 답장이 있으며 문구를 바꾸거나 끌 수 있습니다. 채널 포인트 교환과 도전 명령어는 계속 링크만 받습니다.',
            'Twitch 聊天室点歌不用再贴链接，打“!點歌 稻香”或“!點歌 周杰倫 稻香”就会自动找歌，优先找 YouTube Music 的正式音源，不会抓到直播、Shorts 或合辑。开关、权限、冷却、上限、黑名单和主播确认都跟原本的 !點歌 一样，直播模式和播放模式都能用。找不到、正在搜索别的歌、搜索失败时各有一句回复，可以改字或关掉。忠诚点数兑换和 !挑戰 还是只收链接。', 'Para pedir una canción en el chat de Twitch basta con escribir el comando de petición y el título, con o sin el nombre del artista. La búsqueda prioriza las grabaciones oficiales de YouTube Music y omite los directos, los Shorts y las recopilaciones. Tanto en «En directo» como en «Reproductor» se conservan la activación, los permisos, el tiempo de espera, los límites, la lista negra y la aprobación de las peticiones. Puedes editar o desactivar por separado las respuestas cuando no haya resultados, ya se esté buscando otra canción o falle la búsqueda. Los canjes de puntos del canal y el comando de desafíos siguen admitiendo solo enlaces.',
          ],
        },
        {
          title: ['AI 元件在背景安裝', 'Install AI components in the background', 'AI コンポーネントをバックグラウンドでインストール', 'AI 구성 요소를 백그라운드에서 설치', 'AI 组件在后台安装', 'Instalación de componentes de IA en segundo plano'],
          desc: [
            '安裝 AI 元件時可以按「在背景繼續」把視窗收起來，安裝照跑，程式可以繼續用；頂部會一直顯示進度，點一下就能把視窗叫回來，裝好或失敗都會跳提示。安裝中關閉程式會先問你要繼續安裝還是仍要關閉。正在直播時安裝可能會讓電腦變卡，聲嶼會先提醒你。',
            'While AI components are installing, press "Continue in background" to close the window: the installation keeps going and you can keep using the app. Progress stays visible at the top, a click brings the window back, and you get a notice when it finishes or fails. Closing the app during installation first asks whether to keep installing or close anyway. Installing during a live stream may slow your computer down, so Elitesand Pro warns you first.',
            'AI コンポーネントのインストール中に「バックグラウンドで続ける」を押すとウィンドウを閉じられ、インストールは続いたままアプリを使えます。進捗は上部に表示され続け、クリックするとウィンドウに戻れます。完了や失敗はお知らせで表示します。インストール中にアプリを閉じようとすると、インストールを続けるか、それでも閉じるかを先に確認します。配信中のインストールはパソコンが重くなることがあるため、Elitesand Pro が先にお知らせします。',
            'AI 구성 요소를 설치하는 동안 "백그라운드에서 계속"을 누르면 창을 닫아도 설치가 계속되고 앱을 그대로 쓸 수 있습니다. 진행률은 위쪽에 계속 표시되고, 누르면 창이 다시 열리며, 완료되거나 실패하면 알림이 뜹니다. 설치 중에 앱을 닫으려 하면 설치를 계속할지, 그래도 닫을지 먼저 묻습니다. 방송 중에 설치하면 컴퓨터가 느려질 수 있어 Elitesand Pro가 먼저 알려 줍니다.',
            '安装 AI 组件时可以按“在后台继续”把窗口收起来，安装照常进行，程序可以继续用；顶部会一直显示进度，点一下就能把窗口叫回来，装好或失败都会弹出提示。安装中关闭程序会先问你要继续安装还是仍要关闭。正在直播时安装可能会让电脑变卡，声屿会先提醒你。', 'Durante la instalación de los componentes de IA, pulsa «Continuar en segundo plano» para cerrar la ventana y seguir usando la aplicación. Verás el progreso en la parte superior y podrás volver a abrir la ventana con un clic. Recibirás un aviso cuando la instalación termine o falle. Si cierras la aplicación durante la instalación, podrás elegir entre seguir instalando o cerrar de todos modos. Elitesand Pro te avisa antes de instalar durante un directo porque el equipo podría funcionar más lento.',
          ],
        },
        {
          feature: 'custom-templates',
          title: ['客製模板支援更大字型、SVG 與 WebM', 'Custom templates: bigger fonts, SVG and WebM', 'カスタムテンプレート：大きなフォント、SVG、WebM に対応', '커스텀 템플릿: 더 큰 글꼴, SVG와 WebM 지원', '自定义模板支持更大字体、SVG 与 WebM', 'Plantillas personalizadas con fuentes más grandes, SVG y WebM'],
          desc: [
            '客製歌詞模板的每個字型上限從 12 MB 放寬到 32 MB，中文字型整套放得進去。素材多了靜態 SVG（剪報、印章、插畫，每張 1 MB 內）和無聲 WebM 短動畫（翻頁、撕紙，30 秒、8 MB 內，可以有透明度）。用到新素材或大字型的模板，要 1.3.3 以後的版本才能匯入。',
            'Each font in a custom lyric template can now be up to 32 MB instead of 12 MB, enough for a full Chinese font. Templates can also include static SVG images (clippings, stamps, illustrations, up to 1 MB each) and short silent WebM animations (page turns, paper tears, up to 30 seconds and 8 MB, transparency allowed). Templates that use the new assets or larger fonts need version 1.3.3 or later to import.',
            'カスタム歌詞テンプレートのフォント 1 つあたりの上限が 12 MB から 32 MB になり、中国語フォントもまるごと入れられます。素材として静的な SVG（切り抜き、ハンコ、イラスト、1 枚 1 MB まで）と音声なしの短い WebM アニメーション（ページめくり、紙を破る演出など、30 秒・8 MB まで、透過可）も使えます。新しい素材や大きなフォントを使ったテンプレートの取り込みには 1.3.3 以降が必要です。',
            '커스텀 가사 템플릿의 글꼴 하나당 한도가 12MB에서 32MB로 늘어나 중국어 글꼴도 통째로 넣을 수 있습니다. 소재로 정적 SVG(오려 낸 종이, 도장, 일러스트, 한 장 1MB 이하)와 소리 없는 짧은 WebM 애니메이션(책장 넘기기, 종이 찢기 등, 30초·8MB 이하, 투명도 가능)도 쓸 수 있습니다. 새 소재나 큰 글꼴을 쓴 템플릿은 1.3.3 이상에서 가져올 수 있습니다.',
            '自定义歌词模板的每个字体上限从 12 MB 放宽到 32 MB，中文字体整套放得进去。素材多了静态 SVG（剪报、印章、插画，每张 1 MB 以内）和无声 WebM 短动画（翻页、撕纸，30 秒、8 MB 以内，可以有透明度）。用到新素材或大字体的模板，要 1.3.3 以后的版本才能导入。', 'Cada fuente de una plantilla personalizada de letras puede ocupar hasta 32 MB en lugar de 12 MB, suficiente para una fuente china completa. También puedes incluir imágenes SVG estáticas de hasta 1 MB cada una, como recortes, sellos e ilustraciones, y animaciones WebM sin sonido de hasta 30 segundos y 8 MB, con transparencias, para efectos como pasar o rasgar una página. Para importar plantillas con estos recursos o con fuentes de mayor tamaño necesitas la versión 1.3.3 o posterior.',
          ],
        },
        {
          feature: 'audio-viz',
          title: ['音波背景', 'Audio visualizer', 'オーディオビジュアライザー', '오디오 비주얼라이저', '音波背景', 'Visualizador de audio'],
          desc: ['在「歌詞後景」來源畫跟著歌曲起伏的音波，放在角色後面：圓環、底部波浪、鏡射長條三種樣式，所有歌詞模板都能用。顏色可以跟著歌詞或自己選，大小、濃淡與圓環位置都能調。',
            'Draws a visualizer that moves with the song on the "Lyrics back" source, behind your avatar. Three styles: ring, bottom waves and mirrored bars. It works with every lyric template; colors can match the lyrics or be picked yourself, and size, strength and ring position are adjustable.',
            '「歌詞の背景」ソースに、曲に合わせて動くビジュアライザーを描き、キャラクターの後ろに置けます。リング、下の波、ミラーバーの 3 スタイルがあり、すべての歌詞テンプレートで使えます。色は歌詞に合わせるか自分で選べ、サイズ、濃さ、リングの位置も調整できます。',
            '"가사 뒷배경" 소스에 곡에 맞춰 움직이는 비주얼라이저를 그려 캐릭터 뒤에 둘 수 있습니다. 링, 아래 물결, 미러 막대 세 가지 스타일이 있고 모든 가사 템플릿에서 쓸 수 있습니다. 색은 가사에 맞추거나 직접 고를 수 있으며 크기, 농도, 링 위치도 조절됩니다.',
            '在“歌词后景”来源画跟着歌曲起伏的音波，放在角色后面：圆环、底部波浪、镜射长条三种样式，所有歌词模板都能用。颜色可以跟着歌词或自己选，大小、浓淡与圆环位置都能调。', 'La fuente «Fondo de letras» muestra un visualizador que se mueve con la canción detrás de tu avatar. Elige entre aro, ondas inferiores y barras reflejadas. Funciona con todas las plantillas de letras. Puedes usar los colores de la letra o elegir los tuyos y ajustar el tamaño, la intensidad y la posición del aro.'],
        },
        {
          title: ['前奏倒數圓點與底部進度條改成預設關閉', 'Intro countdown dot and bottom progress bar are now off by default', 'イントロのカウントダウンの点と下部の進行バーは標準でオフになりました', '인트로 카운트다운 점과 하단 진행 바가 기본으로 꺼집니다', '前奏倒数圆点与底部进度条改成默认关闭', 'El punto de cuenta atrás y la barra inferior de progreso se ocultan de forma predeterminada'],
          desc: ['OBS 歌詞畫面上，第一句前的脈動圓點（前奏倒數提示）和最下緣的進度條，原本是開發時對時間用的，現在預設不顯示；更新後也會自動關掉一次。想繼續用的話，到「畫面」的歌詞畫面設定裡「其他顯示選項」重新打開，之後就會照你的設定。',
            'The pulsing dot before the first line (intro countdown) and the thin progress bar at the bottom of the OBS lyrics output were originally timing aids used during development. They are now hidden by default, and this update turns them off once. To keep using them, switch them back on under Overlays, in the lyrics settings\' "Other display options"; your choice is kept from then on.',
            'OBS の歌詞画面で、最初の歌詞の前に出る脈動する点（イントロカウントダウン）と最下部の進行バーは、もともと開発中のタイミング確認用でした。標準では表示されなくなり、今回の更新で一度オフになります。引き続き使う場合は、「画面」の歌詞設定にある「その他の表示オプション」でオンに戻してください。以降はその設定が保たれます。',
            'OBS 가사 화면에서 첫 가사 전에 나오는 맥동하는 점(인트로 카운트다운)과 맨 아래 진행 바는 원래 개발 중 타이밍 확인용이었습니다. 이제 기본으로 표시되지 않으며, 이번 업데이트에서 한 번 꺼집니다. 계속 쓰려면 「화면」의 가사 설정에 있는 「기타 표시 옵션」에서 다시 켜 주세요. 이후에는 그 설정이 유지됩니다.',
            'OBS 歌词画面上，第一句前的脉动圆点（前奏倒数提示）和最下缘的进度条，原本是开发时对时间用的，现在默认不显示；更新后也会自动关掉一次。想继续用的话，到「画面」的歌词画面设置里「其他显示选项」重新打开，之后就会按你的设置。', 'El punto que late antes de la primera línea y la barra fina de progreso al pie de las letras en OBS se usaron durante el desarrollo para comprobar los tiempos. Ahora se ocultan de forma predeterminada. Esta actualización los desactiva una sola vez. Si quieres seguir usándolos, vuelve a activarlos en «Superposiciones», dentro de «Otras opciones de visualización» de los ajustes de letras. A partir de ahí se respetará tu elección.'],
        },
        {
          title: ['頂欄整理', 'Top bar tidied up', '上部バーを整理', '상단 바 정리', '顶栏整理', 'Barra superior más ordenada'],
          desc: ['「跟唱視圖」改成一眼看得出來的按鈕，滑鼠停上去會說明它是做什麼的。視窗不夠寬時，分頁上的 NEW 會縮成小紅點，右邊的語言、主題與說明不再被擠出畫面。',
            'The Sing-Along View entry is now a clearly visible button, with a short description when you hover over it. When the window is narrow, the NEW marks on the tabs shrink to small red dots so the language, theme and Help buttons on the right no longer get pushed off screen.',
            '「歌唱ビュー」がひと目でわかるボタンになり、マウスを重ねると説明が表示されます。ウィンドウの幅が足りないときは、タブの NEW が小さな赤い点になり、右側の言語・テーマ・ヘルプが画面外に押し出されなくなりました。',
            '「따라 부르기」가 한눈에 보이는 버튼으로 바뀌었고, 마우스를 올리면 설명이 나옵니다. 창이 좁을 때는 탭의 NEW가 작은 빨간 점으로 줄어들어, 오른쪽의 언어·테마·도움말이 화면 밖으로 밀려나지 않습니다.',
            '「跟唱视图」改成一眼看得出来的按钮，鼠标停上去会说明它是做什么的。窗口不够宽时，标签页上的 NEW 会缩成小红点，右边的语言、主题与说明不再被挤出画面。', 'El botón «Teleprónter» se distingue mejor y muestra una breve descripción al pasar el cursor. En ventanas estrechas, las etiquetas NEW de las pestañas se reducen a puntos rojos para que los botones de idioma, tema y ayuda sigan visibles a la derecha.'],
        },
        {
          title: ['更多歌有逐字歌詞', 'Word-by-word lyrics for more songs', '単語単位の歌詞が出る曲が増えました', '단어 단위 가사가 나오는 곡이 늘었습니다', '更多歌有逐字歌词', 'Letras sincronizadas palabra por palabra para más canciones'],
          desc: ['找歌詞時多問一個來源 lrc.red：原本只找到逐句歌詞或完全找不到的歌，現在常常能拿到逐字歌詞；本來就是逐字的歌不受影響。歌曲庫的「升級成逐字歌詞」也會用到它。歌詞來自 lrc.red 時，「選擇來源」的候選清單和直播頁準備區會寫「歌詞來源：lrc.red」，點一下就在瀏覽器開啟它的網站。手動換歌詞（「選擇來源」或按「搜尋」）時，各來源的候選誰先回來就先列出來，不用等全部來源都問完；已經列出的候選不會移動，下面一行會寫還在等哪些來源。',
            'Lyrics search now also asks lrc.red: songs that only had line-by-line lyrics, or none at all, often get word-by-word lyrics now. Songs that already had word-by-word lyrics stay as they are. "Upgrade to word-timed lyrics" in Songs uses it too. When lyrics come from lrc.red, the candidate list under "Choose source" and the prep area on the Live page say "Lyrics from lrc.red"; click the name to open the site in your browser. When you change lyrics yourself ("Choose source" or "Search"), each source\'s result shows up as soon as that source answers instead of waiting for all of them; results already listed stay in place, and a line below says which sources are still being asked.',
            '歌詞を探すとき lrc.red にも問い合わせるようになりました。これまで行単位の歌詞しか見つからなかった曲や、見つからなかった曲でも、単語単位の歌詞が取れることが多くなります。もともと単語単位の曲は変わりません。曲ライブラリの「単語単位の歌詞に更新」でも使われます。歌詞が lrc.red から来たときは、「ソースを選択」の候補一覧と配信ページの準備エリアに「歌詞の提供元：lrc.red」と表示され、クリックするとブラウザでサイトが開きます。歌詞を手動で選び直すとき（「ソースを選択」や「検索」）は、すべてのソースを待たずに、返事が来たソースから順に候補が並びます。表示済みの候補は動かず、下の行にまだ問い合わせ中のソースが表示されます。',
            '가사를 찾을 때 lrc.red에도 물어봅니다. 줄 단위 가사만 있거나 아예 없던 곡도 이제 단어 단위 가사를 받는 경우가 많습니다. 원래 단어 단위였던 곡은 그대로입니다. 곡 보관함의 "단어 단위 가사로 업그레이드"도 이 출처를 씁니다. 가사가 lrc.red에서 왔을 때는 "소스 선택" 후보 목록과 방송 페이지 준비 영역에 "가사 출처: lrc.red"가 표시되고, 누르면 브라우저에서 사이트가 열립니다. 가사를 직접 바꿀 때("소스 선택"이나 "검색")는 모든 소스를 기다리지 않고 답이 온 소스부터 후보가 나옵니다. 이미 나온 후보는 움직이지 않고, 아래 줄에 아직 확인 중인 소스가 표시됩니다.',
            '找歌词时多问一个来源 lrc.red：原本只找到逐句歌词或完全找不到的歌，现在常常能拿到逐字歌词；本来就是逐字的歌不受影响。歌曲库的“升级成逐字歌词”也会用到它。歌词来自 lrc.red 时，“选择来源”的候选列表和直播页准备区会写“歌词来源：lrc.red”，点一下就在浏览器打开它的网站。手动换歌词（“选择来源”或按“搜索”）时，各来源的候选谁先回来就先列出来，不用等全部来源都问完；已经列出的候选不会移动，下面一行会写还在等哪些来源。', 'La búsqueda de letras ahora también consulta lrc.red. Muchas canciones que solo tenían sincronización por línea o carecían de letra ahora disponen de sincronización palabra por palabra. Las que ya la tenían se conservan. «Actualizar a letras sincronizadas palabra por palabra» en «Canciones» también usa esta fuente. Cuando la letra procede de lrc.red, verás «Letras de lrc.red» en «Elegir fuente» y en la sección de preparación de «En directo». Haz clic en el nombre para abrir el sitio. Al cambiar la letra desde «Elegir fuente» o «Buscar», cada fuente muestra sus resultados en cuanto responde. Los resultados anteriores mantienen su posición y una línea inferior indica qué fuentes siguen pendientes.'],
        },
        {
          feature: 'lyrics-word-timing',
          title: ['歌詞時間軸編輯：改字、加刪行、逐字時間', 'Lyrics timeline editor: fix text, add or remove lines, word timing', '歌詞タイムライン編集：文字の修正、行の追加と削除、文字ごとのタイミング', '가사 타임라인 편집: 글자 수정, 줄 추가와 삭제, 글자별 타이밍', '歌词时间轴编辑：改字、加删行、逐字时间', 'Editor de línea de tiempo de letras con edición de texto, líneas y sincronización por palabra'],
          desc: [
            '原本的「逐行時間軸編輯」改名為「歌詞時間軸編輯」。點一下歌詞就能改錯字，逐字歌詞改字後每個字的時間會跟著保留，不會變回逐句。按一行右邊的「展開」可以調每個字的時間：按「邊聽邊敲」後跟著歌，唱到每個字就按一下空白鍵，最快；也能微調單一個字或平均分配。一格裡有好幾個字時，可以按「拆開」分別對時，相鄰的兩格也能按「跟下一個合併」。每一行右邊的「⋯」可以在上方或下方加一行、刪除這一行（套用前都能復原）。改完按「套用」才會生效。',
            'The line-by-line timeline editor is now the Lyrics timeline editor. Click a lyric to fix a typo; on word-by-word lyrics every word keeps its timing after the edit instead of turning into line timing. Press "Expand" on the right of a line to time each word: press "Tap along" and hit Space as each word is sung — that is the quickest way. You can also nudge a single word or spread the words evenly. A box that holds several characters can be split, and neighbouring boxes can be merged. The "⋯" button on each line adds a line above or below or deletes the line (you can restore it until you apply). Changes take effect when you press "Apply".',
            '「行ごとのタイムライン編集」は「歌詞タイムライン編集」になりました。歌詞をクリックすると誤字を直せ、文字ごとの歌詞は直したあとも各文字のタイミングがそのまま残り、行単位に戻りません。行の右にある「開く」で文字ごとのタイミングを調整できます。「聴きながらタップ」を押して曲に合わせ、各文字を歌った瞬間にスペースキーを押すのがいちばん早い方法です。1 文字だけの微調整や均等な割り当てもできます。1 つの枠に複数の文字が入っているときは「分ける」で分けられ、隣り合う枠は「次と結合」でまとめられます。各行の右にある「⋯」から、上下に行を追加したり行を削除したりできます（適用するまでは元に戻せます）。「適用」を押すと反映されます。',
            '"라인별 타임라인 편집"이 "가사 타임라인 편집"으로 바뀌었습니다. 가사를 클릭하면 오타를 고칠 수 있고, 글자별 가사는 고친 뒤에도 글자마다 타이밍이 그대로 남아 줄 단위로 돌아가지 않습니다. 줄 오른쪽의 "펼치기"를 누르면 글자마다 타이밍을 맞출 수 있습니다. "들으면서 탭"을 누르고 노래에 맞춰 글자를 부를 때마다 스페이스를 누르는 것이 가장 빠릅니다. 글자 하나만 미세 조정하거나 균등하게 나눌 수도 있습니다. 한 칸에 여러 글자가 들어 있으면 "나누기"로 나누고, 이웃한 칸은 "다음과 합치기"로 합칠 수 있습니다. 줄 오른쪽의 "⋯"에서 위나 아래에 줄을 추가하거나 줄을 삭제할 수 있습니다(적용 전까지는 되돌릴 수 있음). "적용"을 눌러야 반영됩니다.',
            '原来的“逐行时间轴编辑”改名为“歌词时间轴编辑”。点一下歌词就能改错字，逐字歌词改字后每个字的时间会跟着保留，不会变回逐句。按一行右边的“展开”可以调每个字的时间：按“边听边敲”后跟着歌，唱到每个字就按一下空格键，最快；也能微调单个字或平均分配。一格里有好几个字时，可以按“拆开”分别对时，相邻的两格也能按“跟下一个合并”。每一行右边的“⋯”可以在上方或下方加一行、删除这一行（应用前都能恢复）。改完按“应用”才会生效。', 'El editor por líneas ahora se llama «Editor de línea de tiempo de letras». Haz clic en la letra para corregir un error sin perder la sincronización de cada palabra. Pulsa «Expandir» a la derecha de una línea para ajustar los tiempos palabra por palabra. La forma más rápida es elegir «Marcar al ritmo» y pulsar la barra espaciadora al cantar cada palabra. También puedes ajustar una sola palabra o distribuirlas de manera uniforme. Divide las casillas que contengan varios caracteres o une las contiguas. El botón «⋯» permite insertar una línea encima o debajo, eliminarla y recuperarla antes de guardar. Los cambios se aplican al pulsar «Aplicar».',
          ],
        },
        {
          title: ['直書句流的英文與換欄', 'Vertical Verse Flow: English words and line breaks', '縦書きフロー：英単語と折り返し', '세로쓰기 문장 흐름: 영어 단어와 줄 나눔', '竖排句流的英文与换栏', 'Palabras en inglés y saltos de línea en «Versos verticales»'],
          desc: ['直書句流裡的英文改成整個單字橫躺著排，跟中文對齊在同一條中線上，不再一個字母佔一格；「24」這種兩位數字會並排在同一格。句子只長一點時會稍微縮小、排成一欄，真的太長才平均分成兩三欄，也不會從英文單字中間切開。畫面擠的時候新的一句不會蓋到舊的，舊的那句會提早淡出。',
            'In Vertical Verse Flow, English words now lie sideways as whole words on the same center line as the Chinese text, instead of one letter per cell, and two-digit numbers such as "24" sit side by side in one cell. A line that is only a little too long shrinks slightly to stay in one column; only really long lines are split evenly into two or three columns, never in the middle of an English word. When the screen gets crowded, a new line no longer covers an older one; the older line fades out a little earlier instead.',
            '縦書きフローの英語は、1 文字ずつ 1 マスではなく単語まるごと横倒しで並び、漢字と同じ中心線にそろいます。「24」のような 2 桁の数字は 1 マスに横並びになります。少しだけ長い行は少し縮めて 1 列に収め、本当に長い行だけを 2〜3 列に均等に分けます。英単語の途中で切れることはありません。画面が混み合っても新しい行が古い行に重ならず、古い行が少し早めにフェードアウトします。',
            '세로쓰기 문장 흐름에서 영어가 한 글자에 한 칸이 아니라 단어째 옆으로 눕혀 배치되고, 한자와 같은 중심선에 맞춰집니다. "24" 같은 두 자리 숫자는 한 칸에 나란히 들어갑니다. 조금만 긴 줄은 살짝 줄여 한 열에 넣고, 정말 긴 줄만 두세 열로 고르게 나누며, 영어 단어 중간에서 끊지 않습니다. 화면이 붐빌 때 새 줄이 이전 줄을 덮지 않고, 이전 줄이 조금 일찍 사라집니다.',
            '竖排句流里的英文改成整个单词横躺着排，跟中文对齐在同一条中线上，不再一个字母占一格；“24”这种两位数字会并排在同一格。句子只长一点时会稍微缩小、排成一栏，真的太长才平均分成两三栏，也不会从英文单词中间切开。画面拥挤时新的一句不会盖到旧的，旧的那句会提早淡出。', 'Las palabras en inglés aparecen completas, giradas y alineadas con el eje central del texto chino. Los números de dos cifras, como «24», ocupan una sola casilla con las cifras una al lado de la otra. Si una línea apenas supera el espacio disponible, se reduce ligeramente para que quepa en una columna. Solo las líneas muy largas se reparten entre dos o tres columnas, sin cortar palabras en inglés. Cuando falta espacio, la línea anterior se desvanece un poco antes para que la nueva no la tape.'],
        },
        {
          title: ['Twitch 與 NekoLive 連線改成加密保存', 'Twitch and NekoLive connections are stored encrypted', 'Twitch と NekoLive の接続情報を暗号化して保存', 'Twitch와 NekoLive 연결 정보를 암호화해 저장', 'Twitch 与 NekoLive 连接改为加密保存', 'Cifrado de las conexiones de Twitch y NekoLive'],
          desc: ['Windows 版把 Twitch 與 NekoLive 的連線資料改用 Windows 內建的加密保存，只有這台電腦上的同一個 Windows 帳號打得開。更新後會自動轉換，不用重新連接。如果之前保存的連線打不開（例如資料夾是從別台電腦複製來的），面板會直接說明，重新連接就好。',
            'On Windows, your Twitch and NekoLive connection data is now stored with Windows\' built-in encryption, so only the same Windows account on this computer can open it. It is converted automatically after updating; you do not need to reconnect. If a previously saved connection can no longer be opened (for example, the folder was copied from another computer), the panel tells you so and you just connect again.',
            'Windows 版では、Twitch と NekoLive の接続情報を Windows 標準の暗号化で保存するようになりました。このパソコンの同じ Windows アカウントからしか開けません。更新後に自動で切り替わるので、接続し直す必要はありません。以前保存した接続が開けない場合（別のパソコンからフォルダーをコピーしたときなど）はパネルにそう表示されるので、もう一度接続してください。',
            'Windows 버전에서 Twitch와 NekoLive 연결 정보를 Windows 기본 암호화로 저장합니다. 이 컴퓨터의 같은 Windows 계정에서만 열 수 있습니다. 업데이트 후 자동으로 바뀌므로 다시 연결할 필요가 없습니다. 이전에 저장한 연결을 열 수 없으면(예: 다른 컴퓨터에서 폴더를 복사해 온 경우) 패널에 그렇게 표시되니 다시 연결하면 됩니다.',
            'Windows 版把 Twitch 与 NekoLive 的连接数据改用 Windows 内置的加密保存，只有这台电脑上的同一个 Windows 账户能打开。更新后会自动转换，不用重新连接。如果之前保存的连接打不开（例如文件夹是从别的电脑复制过来的），面板会直接说明，重新连接即可。', 'En Windows, los datos de conexión de Twitch y NekoLive se guardan con el cifrado integrado del sistema. Solo se pueden abrir con la misma cuenta de Windows en este equipo. La conversión se realiza al actualizar, sin necesidad de conectarte de nuevo. Si no se puede abrir una conexión guardada, por ejemplo, porque copiaste la carpeta desde otro equipo, el panel te avisará para que vuelvas a conectarte.'],
        },
        {
          title: ['OBS 畫面修正', 'Overlay fixes', 'OBS 画面の修正', 'OBS 화면 수정', 'OBS 画面修正', 'Correcciones en las superposiciones'],
          desc: ['部分英文歌的逐字歌詞（酷狗來源）在 OBS 上每個單字黏在一起，現在會照原文留空格；已經存進歌曲庫的歌，更新後第一次開啟會自動補回。燈牌模板的英文單字之間也不再黏住。緊急隱藏時，前奏倒數和背景不會再自己冒出來；從有歌詞的歌切到沒有歌詞的歌，不會再顯示上一首的歌詞；折光階梯換歌或改歌詞後不再出現舊字；虛實鏡書唱中的顏色會維持到那個字唱完；開著段落搭配時增刪歌單，不會閃回主模板或重播入場。',
            'Word-timed lyrics for some English songs (from Kugou) showed every word stuck together in OBS; spaces are now kept as in the original, and songs already in your library are fixed automatically the first time you open the app after updating. English words in the Lightboard template no longer run together either. Emergency hide no longer lets the intro countdown or the background reappear; switching from a song with lyrics to one without no longer shows the previous song\'s lyrics; Prism Steps no longer shows old text after changing songs or editing lyrics; in Mirror the sung colour now lasts until the word is finished; with Section pairing on, adding or removing songs no longer flashes back to the main template or replays the entrance.',
            '一部の英語曲の単語単位の歌詞（酷狗から取得）が OBS で単語どうしくっついて表示されていた問題を修正し、元どおり空白が入るようになりました。ライブラリに保存済みの曲も、更新後の初回起動時に自動で直ります。電光掲示板テンプレートでも英単語がくっつかなくなりました。緊急非表示中にイントロカウントダウンや背景が再び出てこなくなりました。歌詞のある曲から歌詞のない曲に切り替えたとき、前の曲の歌詞が出なくなりました。屈折の階段で曲の切り替えや歌詞の編集のあとに古い文字が出なくなりました。ミラーの歌唱中の色は、その文字を歌い終えるまで保たれます。セクション割り当てを使っているときにセットリストを増減しても、メインのテンプレートに戻ったり登場アニメーションが再生されたりしなくなりました。',
            '일부 영어 곡의 단어 단위 가사(쿠거우 출처)가 OBS에서 단어끼리 붙어 보이던 문제를 고쳐 원문대로 띄어쓰기가 들어갑니다. 라이브러리에 이미 저장된 곡도 업데이트 후 처음 실행할 때 자동으로 고쳐집니다. 전광판 템플릿에서도 영어 단어가 붙지 않습니다. 긴급 숨기기 중에 인트로 카운트다운이나 배경이 다시 나타나지 않습니다. 가사가 있는 곡에서 가사가 없는 곡으로 바꿀 때 이전 곡의 가사가 나오지 않습니다. 굴절 계단에서 곡을 바꾸거나 가사를 고친 뒤 옛 글자가 나오지 않습니다. 미러의 부르는 중 색이 그 글자를 다 부를 때까지 유지됩니다. 섹션 매칭을 켠 채 세트리스트를 늘리거나 줄여도 기본 템플릿으로 돌아가거나 등장 효과가 다시 재생되지 않습니다.',
            '部分英文歌的逐字歌词（酷狗来源）在 OBS 上每个单词粘在一起，现在会照原文保留空格；已经存进曲库的歌，更新后第一次打开会自动补回。灯牌模板的英文单词之间也不再粘住。紧急隐藏时，前奏倒数和背景不会再自己冒出来；从有歌词的歌切到没有歌词的歌，不会再显示上一首的歌词；折光阶梯换歌或改歌词后不再出现旧字；虚实镜书唱中的颜色会保持到那个字唱完；开着段落搭配时增删歌单，不会闪回主模板或重播入场。', 'OBS ya respeta los espacios originales en las letras de algunas canciones en inglés con sincronización por palabra de Kugou. Las canciones de tu biblioteca se corrigen al abrir la aplicación por primera vez tras la actualización. La plantilla «Panel luminoso» también conserva los espacios entre palabras en inglés. Al ocultar todo por emergencia ya no reaparecen la cuenta atrás inicial ni el fondo. Al pasar a una canción sin letra, la anterior desaparece. «Pasos de prisma» ya no muestra texto antiguo al cambiar de canción o editar la letra. En «Espejo», el color de la parte cantada se mantiene hasta terminar cada palabra. Si activas el emparejamiento por secciones, añadir o quitar canciones ya no hace que reaparezca la plantilla principal ni que se repita la animación de entrada.'],
        },
        {
          title: ['修正與改善', 'Fixes and improvements', '修正と改善', '수정 및 개선', '修正与改进', 'Correcciones y mejoras'],
          desc: ['待播歌單移掉一首歌時，不會再連帶影響其他歌；.krc 歌詞檔可以直接拖進歌詞區；取消 YouTube 播放清單匯入不再算成失敗，連結無效時網址會留在輸入框；打開字型選單會直接捲到目前用的字型；媒體庫搬遷比較久時不會誤報失敗；自動對時不會再動到手動對時過的歌。設定頁不再把啟動比較慢的 yt-dlp 寫成「找不到」，匯入時整台電腦連不上 YouTube 會直接說明；下載工具、轉檔、AI 元件安裝失敗時的訊息也更清楚。各歌詞模板的詳細設定拿掉了調了也不會有變化的選項，風息成字直書的字級可以調得更大。頂部分頁不會再因為目前看不到的設定一直掛著 NEW，「說明」視窗也多了「清除所有 NEW」，一次全部清掉。',
            'Removing one song from the queue no longer affects the other songs; .krc lyric files can be dropped straight onto the lyrics area; cancelling a YouTube playlist import is no longer counted as a failure, and an invalid link stays in the input box; the font list opens scrolled to the font you are using; a slow media library move is no longer reported as failed; Auto sync no longer touches songs you synced by hand. The Settings page no longer reports a slow-starting yt-dlp as "not found", imports say clearly when this computer cannot reach YouTube at all, and failures of the download tools, file conversion and AI component installs are explained more clearly. Options that had no visible effect were removed from the detailed settings of several lyric templates, and the vertical text size in Windborne Particles can now go larger. Tabs no longer keep a NEW mark for settings you cannot currently see, and the Help window has a new "Clear all NEW marks" button that clears them all at once.',
            '待機中の曲リストから 1 曲を外しても、ほかの曲に影響しなくなりました。.krc 歌詞ファイルを歌詞欄に直接ドロップできます。YouTube プレイリストの取り込みをキャンセルしても失敗扱いにならず、無効なリンクのときは URL が入力欄に残ります。フォント一覧を開くと、使用中のフォントの位置までスクロールします。メディアライブラリの移動に時間がかかっても失敗と表示されなくなりました。自動同期は手動で合わせた曲を変更しません。設定ページで起動の遅い yt-dlp を「見つからない」と表示しなくなり、取り込み時にこのパソコンから YouTube にまったくつながらない場合ははっきり伝えます。ダウンロードツール、変換、AI コンポーネントのインストールに失敗したときの説明もわかりやすくなりました。いくつかの歌詞テンプレートの詳細設定から、変えても見た目が変わらない項目を外しました。風が文字を結ぶの縦書きでは文字サイズをもっと大きくできます。今は表示されていない設定のせいで上部のタブに NEW が残り続けることがなくなり、「ヘルプ」ウィンドウに「NEW 表示をすべて消す」ボタンを追加しました。',
            '대기 목록에서 곡 하나를 빼도 다른 곡에 영향을 주지 않습니다. .krc 가사 파일을 가사 영역에 바로 끌어다 놓을 수 있습니다. YouTube 재생목록 가져오기를 취소해도 실패로 치지 않고, 링크가 잘못되면 주소가 입력란에 남습니다. 글꼴 목록을 열면 지금 쓰는 글꼴 위치로 바로 스크롤됩니다. 미디어 보관함 이동이 오래 걸려도 실패로 표시하지 않습니다. 자동 싱크는 직접 맞춘 곡을 건드리지 않습니다. 설정 페이지에서 늦게 시작되는 yt-dlp를 "찾을 수 없음"으로 표시하지 않고, 가져오기 중 이 컴퓨터가 YouTube에 아예 연결되지 않으면 분명히 알려 줍니다. 다운로드 도구, 변환, AI 구성 요소 설치가 실패했을 때의 안내도 더 알기 쉬워졌습니다. 여러 가사 템플릿의 상세 설정에서 바꿔도 화면이 달라지지 않는 항목을 뺐고, 바람 입자 글자의 세로쓰기 글자 크기를 더 크게 할 수 있습니다. 지금 보이지 않는 설정 때문에 상단 탭에 NEW가 계속 남아 있지 않으며, "도움말" 창에 "NEW 표시 모두 지우기" 버튼이 생겨 한 번에 지울 수 있습니다.',
            '待播歌单移掉一首歌时，不会再连带影响其他歌；.krc 歌词文件可以直接拖进歌词区；取消 YouTube 歌单导入不再算作失败，链接无效时网址会留在输入框；打开字体列表会直接滚动到当前使用的字体；媒体库迁移比较久时不会误报失败；自动对时不会再动到手动对时过的歌。设置页不再把启动较慢的 yt-dlp 写成“找不到”，导入时整台电脑连不上 YouTube 会直接说明；下载工具、转码、AI 组件安装失败时的提示也更清楚。各歌词模板的详细设置去掉了调了也不会有变化的选项，风息成字竖排的字号可以调得更大。顶部标签页不会再因为当前看不到的设置一直挂着 NEW，“说明”窗口也多了“清除所有 NEW”，一次全部清掉。', 'Quitar una canción de la cola ya no afecta a las demás. Puedes arrastrar archivos .krc directamente al área de la letra. Cancelar la importación de una lista de YouTube ya no se considera un error y los enlaces inválidos permanecen en el campo para corregirlos. La lista de fuentes se abre en la que estás usando. Los traslados lentos de la biblioteca ya no se muestran como fallidos. La sincronización automática respeta las canciones que ajustaste a mano. «Ajustes» ya no indica que falta yt-dlp si tarda en arrancar. Las importaciones avisan si el equipo no puede acceder a YouTube y explican mejor los errores de descarga, conversión e instalación de IA. Quitamos opciones sin efecto visible en varias plantillas y ampliamos el tamaño máximo del texto vertical en «Partículas al viento». Las pestañas ya no muestran NEW por ajustes que no puedes ver. En «Ayuda» puedes usar «Borrar todas las marcas NEW» para quitarlas de una vez.'],
        },
      ],
    },
    {
      version: '1.3.2',
      date: '2026-12-02',
      items: [
        {
          feature: 'ai-storage',
          title: ['AI 元件存放位置', 'AI component location', 'AI コンポーネントの保存場所', 'AI 구성 요소 저장 위치', 'AI 组件存放位置', 'Ubicación de los componentes de IA'],
          desc: ['Windows 版把聲嶼裝在 C 槽以外的硬碟時，新下載的 AI 元件（好幾 GB）會放在同一顆硬碟，不再塞滿 C 槽；已經裝好的不會被搬動。下載前會先列出位置與可用空間。設定 › 元件與更新可以查看位置、搬到其他硬碟或移除元件，搬移會在重新啟動時進行並顯示進度。', 'On Windows, when Elitesand Pro is installed on a drive other than C, newly downloaded AI components (several GB) go to that same drive instead of filling up C; components you already have are not moved. Downloads show the location and free space first. In Settings › Components & updates you can see the location, move it to another drive or remove components; moving happens during a restart with a progress window.', 'Windows 版で Elitesand Pro を C 以外のドライブにインストールした場合、新しくダウンロードする AI コンポーネント（数 GB）は同じドライブに保存され、C ドライブを圧迫しません。インストール済みのものは移動しません。ダウンロード前に保存場所と空き容量を表示します。「設定 › コンポーネントと更新」で保存場所の確認、別のドライブへの移動、コンポーネントの削除ができます。移動は再起動時に進捗を表示しながら行います。', 'Windows에서 Elitesand Pro를 C 이외의 드라이브에 설치하면 새로 내려받는 AI 구성 요소(몇 GB)가 같은 드라이브에 저장되어 C 드라이브를 채우지 않습니다. 이미 설치된 것은 옮기지 않습니다. 다운로드 전에 위치와 여유 공간을 먼저 보여 줍니다. 설정 › 구성 요소와 업데이트에서 위치를 확인하고, 다른 드라이브로 옮기거나 구성 요소를 제거할 수 있으며, 이동은 다시 시작할 때 진행률을 보여 주며 진행됩니다.', 'Windows 版把聲嶼装在 C 盘以外的硬盘时，新下载的 AI 组件（好几 GB）会放在同一块硬盘，不再塞满 C 盘；已经装好的不会被搬动。下载前会先列出位置与可用空间。设置 › 组件与更新可以查看位置、搬到其他硬盘或移除组件，搬移会在重新启动时进行并显示进度。', 'En Windows, si instalaste Elitesand Pro en una unidad distinta de C, las nuevas descargas de componentes de IA, que pueden ocupar varios GB, se guardan en esa misma unidad. Los componentes existentes se quedan donde están. Antes de descargar verás la ubicación y el espacio disponible. Desde «Ajustes › Componentes y actualizaciones» puedes consultar esa ubicación, mover los componentes a otra unidad o eliminarlos. El traslado se realiza al reiniciar y una ventana muestra el progreso.'],
        },
        {
          title: ['音檔遺失自動補回', 'Restore missing audio', '音声ファイルの自動復元', '없어진 오디오 자동 복구', '音频丢失自动补回', 'Recupera el audio que falta'],
          desc: ['YouTube 匯入的歌音檔不見了，按播放會自動從原本的網址重新下載，清單上看得到進度，下載完就接著播；歌詞、偏移、設定都保留。直播中輪到這種歌會先跳到下一首，接下來的一兩首也會先在背景補好。自己匯入的檔案會顯示「重新匯入」，選檔或把檔案拖到那一列即可。換電腦或清過下載資料夾，可以在歌曲庫的「音檔遺失」篩選一次補回全部。', 'If the audio of a song imported from YouTube is gone, pressing play downloads it again from the original link, shows the progress in the playlist and starts playing when done; lyrics, offsets and settings are kept. During a live show such songs are skipped for now and the next one or two songs are restored in the background. Files you imported yourself show "Re-import": choose the file or drag it onto the row. After moving to a new computer or clearing the downloads folder, use the "Missing audio" filter in the library to restore everything at once.', 'YouTube から取り込んだ曲の音声ファイルがなくなっていても、再生すると元のリンクから自動で再ダウンロードし、進捗をリストに表示して、終わり次第そのまま再生します。歌詞・オフセット・設定はそのままです。配信中にこうした曲の番になったら次の曲に進み、この後の 1〜2 曲もバックグラウンドで先に復元します。自分で取り込んだファイルは「再インポート」と表示され、ファイルを選ぶか行にドラッグするだけです。パソコンを替えたりダウンロードフォルダを消したりしたときは、ライブラリの「音声ファイルなし」フィルターでまとめて復元できます。', 'YouTube에서 가져온 곡의 오디오 파일이 없어져도 재생을 누르면 원래 링크에서 자동으로 다시 내려받고, 재생 목록에 진행률을 표시하며, 끝나면 바로 재생합니다. 가사, 오프셋, 설정은 그대로입니다. 방송 중 이런 곡 차례가 오면 다음 곡으로 넘어가고, 다음 한두 곡은 백그라운드에서 미리 복구합니다. 직접 가져온 파일은 "다시 가져오기"로 표시되며 파일을 고르거나 그 줄로 끌어다 놓으면 됩니다. 컴퓨터를 바꾸거나 다운로드 폴더를 지웠다면 라이브러리의 "오디오 파일 없음" 필터에서 한 번에 복구할 수 있습니다.', 'YouTube 导入的歌音频不见了，按播放会自动从原来的链接重新下载，列表上看得到进度，下载完就接着播；歌词、偏移、设置都保留。直播中轮到这种歌会先跳到下一首，接下来的一两首也会先在后台补好。自己导入的文件会显示“重新导入”，选择文件或把文件拖到那一行即可。换电脑或清过下载文件夹，可以在曲库的“音频丢失”筛选一次补回全部。', 'Si falta el audio de una canción importada de YouTube, al pulsar reproducir se vuelve a descargar del enlace original. La lista muestra el progreso y la canción empieza a sonar al terminar. Se conservan la letra, el desfase y los ajustes. Durante un directo se omiten temporalmente esas canciones y se recuperan en segundo plano las siguientes una o dos. En los archivos que importaste tú, elige «Volver a importar» y selecciona el archivo o arrástralo a la fila. Tras cambiar de equipo o vaciar la carpeta de descargas, usa el filtro «Sin audio» en la biblioteca para recuperarlo todo de una vez.'],
        },
        {
          feature: 'jizura-horror-level',
          title: ['文字PV 濃厚恐怖', 'Dense horror for Lyric PV', '文字PV の濃厚ホラー', '텍스트 PV 진한 호러', '文字PV 浓厚恐怖', 'Terror intenso en el PV de letras'],
          desc: ['恐怖風部件多了「恐怖濃度」：選濃厚時大部分歌詞改用恐怖版面與動作，書體與配色也換成恐怖風（可關掉恐怖配色、保留自己的字色）。', 'Horror parts now have an intensity option: Dense uses horror layouts and motions for most lines and switches to horror fonts and colors (you can turn the horror colors off to keep your own).', 'ホラーパーツに「ホラーの濃さ」を追加しました。濃厚にすると、ほとんどの歌詞がホラーのレイアウトと動きになり、書体と配色もホラー風になります（ホラー配色はオフにして自分の文字色のままにもできます）。', '호러 파츠에 "호러 농도"가 생겼습니다. 진하게를 고르면 대부분의 가사가 호러 레이아웃과 동작을 쓰고 서체와 색도 호러풍으로 바뀝니다(호러 색상은 끄고 내 글자색을 유지할 수도 있습니다).', '恐怖风部件多了“恐怖浓度”：选浓厚时大部分歌词改用恐怖版面与动作，字体与配色也换成恐怖风（可关掉恐怖配色、保留自己的字色）。', 'Los elementos de terror tienen un nuevo ajuste de intensidad. El nivel «Denso» aplica diseños y movimientos de terror a la mayoría de las líneas y cambia las fuentes y los colores. Puedes desactivar los colores de terror si prefieres conservar los tuyos.'],
        },
        {
          feature: 'jizura-back-layer',
          title: ['文字PV 後景層', 'Lyric PV back layer', '文字PV の背景レイヤー', '텍스트 PV 뒷배경 레이어', '文字PV 后景层', 'Capa de fondo del PV de letras'],
          desc: ['文字PV 可以多開一個「歌詞後景」來源放在角色下面，畫背景圖形與歌詞後面的裝飾，歌詞照舊在角色上面。在「系統」頁把「歌詞後景」方塊拖進 OBS 就能建立，來源名稱會提醒你放在角色下面；沒開的話畫面跟以前一樣。', 'Lyric PV can now use a second "Lyrics back" source placed below your avatar for background graphics and the decorations behind the lyrics, while the lyrics stay above your avatar. Drag the "Lyrics back" tile on the System page into OBS to create it — the source name reminds you to put it below your avatar. With the option off, nothing changes.', '文字PV で「歌詞の背景」ソースをもう 1 つ追加し、キャラクターの下に置いて背景グラフィックと歌詞の後ろの装飾を描けるようになりました。歌詞はこれまでどおりキャラクターの上です。「システム」ページの「歌詞の背景」タイルを OBS にドラッグすると作成でき、ソース名にキャラクターの下に置くよう書かれています。オフなら今までと同じ表示です。', '텍스트 PV에서 "가사 뒷배경" 소스를 하나 더 만들어 캐릭터 아래에 두고 배경 그래픽과 가사 뒤 장식을 그릴 수 있습니다. 가사는 지금처럼 캐릭터 위에 있습니다. "시스템" 페이지의 "가사 뒷배경" 타일을 OBS로 드래그하면 만들어지고, 소스 이름이 캐릭터 아래에 두라고 알려 줍니다. 끄면 이전과 같습니다.', '文字PV 可以多开一个“歌词后景”来源放在角色下面，画背景图形与歌词后面的装饰，歌词照旧在角色上面。在“系统”页把“歌词后景”方块拖进 OBS 就能创建，来源名称会提醒你放在角色下面；没开的话画面跟以前一样。', 'El PV de letras puede usar una segunda fuente, «Fondo de letras», debajo de tu avatar. Allí se muestran los gráficos de fondo y los adornos que van detrás de la letra. La letra sigue por encima del avatar. Arrastra «Fondo de letras» desde «Sistema» hasta OBS para crear la fuente. Su nombre te recordará que debes colocarla debajo del avatar. Si dejas la opción desactivada, todo seguirá igual.'],
        },
        {
          feature: 'jizura-interlude',
          title: ['文字PV 間奏畫面', 'Lyric PV interlude screen', '文字PV の間奏画面', '텍스트 PV 간주 화면', '文字PV 间奏画面', 'Pantalla de interludio del PV de letras'],
          desc: ['間奏時畫面中央的倒數可以關掉：可選倒數與圓環、只有圓環、數拍格（一排小方格逐格填滿，畫在下緣或兩側，不壓到主播），或整個不顯示。', 'The countdown shown in the middle of the screen during interludes can now be turned off: choose countdown and rings, rings only, a beat grid (small squares that fill one by one along the bottom or on both sides, never over you), or nothing at all.', '間奏中に画面中央に出るカウントダウンをオフにできるようになりました。カウントダウンと円、円だけ、拍のマス（小さなマスが一つずつ埋まる表示。下端か左右に出て、自分には重なりません）、何も表示しない、から選べます。', '간주 중 화면 가운데에 나오는 카운트다운을 끌 수 있습니다. 카운트다운과 원, 원만, 박자 칸(작은 칸이 하나씩 채워지며 아래쪽이나 양옆에 표시되어 나를 가리지 않음), 아무것도 표시하지 않음 중에서 고르세요.', '间奏时画面中央的倒数可以关掉：可选倒数与圆环、只有圆环、数拍格（一排小方格逐格填满，画在下缘或两侧，不压到主播），或整个不显示。', 'Ahora puedes desactivar la cuenta atrás que aparece en el centro durante los interludios. Elige entre cuenta atrás con aros, solo aros, cuadrícula rítmica o nada. La cuadrícula se llena cuadro a cuadro en la parte inferior o a ambos lados, sin taparte.'],
        },
        {
          feature: 'jizura-original',
          title: ['文字PV 聲嶼原創部件', 'Elitesand original parts for Lyric PV', '文字PV の聲嶼オリジナルパーツ', '텍스트 PV 성서 오리지널 파츠', '文字PV 声屿原创部件', 'Elementos originales de Elitesand para el PV de letras'],
          desc: ['新開關「聲嶼原創部件」（預設關）：跟著實際唱到的字填色、落字、拉出長音線、標出起音時間；貼邊的直播側欄構圖（窄欄瀑布、L 字轉角）；春聯、鐵窗花、視力表；下一句預告與重複次數印。', 'New switch "Elitesand original parts" (off by default): colour fills, landing glyphs, sustain lines and an onset ruler that follow the actual sung timing; edge-hugging sidebar layouts for streams (edge waterfall, corner L); spring couplets, window-grille corners and an eye chart; a next-line preview and a repeat stamp.', '新しいスイッチ「聲嶼オリジナルパーツ」（初期設定はオフ）：実際に歌った文字に合わせた色塗り・文字の着地・のばし線・発音タイミングの目盛り、画面の端に沿う配信向けの構図（端の滝、L 字の角）、春聯・窓格子・視力表、次の歌詞の予告と繰り返し回数のスタンプ。', '새 스위치 "성서 오리지널 파츠"(기본값 꺼짐): 실제로 부른 글자에 맞춘 색 채우기·글자 착지·늘임선·발성 시점 눈금, 화면 가장자리에 붙는 방송용 구도(가장자리 폭포, L자 모서리), 춘련·창살 장식·시력표, 다음 소절 미리보기와 반복 횟수 도장.', '新开关“声屿原创部件”（默认关）：跟着实际唱到的字填色、落字、拉出长音线、标出起音时间；贴边的直播侧栏构图（窄栏瀑布、L 字转角）；春联、铁窗花、视力表；下一句预告与重复次数印。', 'Activa «Elementos originales de Elitesand» para añadir rellenos de color, caracteres que aterrizan, líneas de notas sostenidas y una regla de entradas que siguen el ritmo real del canto. También encontrarás diseños laterales para directos, como la cascada al borde y la L en la esquina, además de versos de Año Nuevo lunar, esquinas con celosías, una tabla de agudeza visual, la vista previa de la línea siguiente y un sello de repetición. La opción está desactivada de forma predeterminada.'],
        },
        {
          feature: 'jizura-flair',
          title: ['文字PV 華麗度', 'Flair for Lyric PV', '文字PV の華やかさ', '텍스트 PV 화려함', '文字PV 华丽度', 'Intensidad visual del PV de letras'],
          desc: ['文字PV 多了「華麗度」：內斂（跟以前一樣）／華麗／全開。華麗以上每句換不同的大版面、加轉場與色偏殘影、優先用聲嶼原創與キネティック部件，並跟著歌曲的節拍與音量動；全開再加強烈鏡頭與拆筆畫。沒選過時置中預設華麗、兩側／下半預設內斂；兩側模式一律不蓋中間。',
            'Lyric PV has a new Flair setting: Restrained (as before), Ornate and All out. Ornate and above use a different, bigger layout every line, add transitions and colour ghosts, favour Elitesand originals and kinetic parts, and move with the song\'s beat and loudness; All out adds strong camera moves and shattering glyphs. Until you choose, Centre defaults to Ornate and Sides / Bottom to Restrained; Sides never covers the centre.',
            '文字PV に「華やかさ」を追加：控えめ（従来どおり）／華やか／全開。華やか以上は行ごとに違う大きなレイアウト、トランジションと色ズレ残像、聲嶼オリジナルとキネティック系を優先し、曲のビートと音量に合わせて動きます。全開では強いカメラと文字の分解も。未選択時は中央＝華やか、両側／下半分＝控えめ。両側モードは中央を覆いません。',
            '텍스트 PV에 "화려함"이 생겼습니다: 절제(기존과 같음)/화려하게/풀가동. 화려하게 이상은 줄마다 다른 큰 레이아웃, 전환과 색 번짐 잔상, 성서 오리지널·키네틱 파츠 우선, 곡의 박자와 음량에 맞춘 움직임을 씁니다. 풀가동은 강한 카메라와 글자 분해까지. 선택 전에는 가운데＝화려하게, 양쪽/아래쪽＝절제이며, 양쪽 모드는 가운데를 가리지 않습니다.',
            '文字PV 多了“华丽度”：内敛（跟以前一样）／华丽／全开。华丽以上每句换不同的大版面、加转场与色偏残影、优先用声屿原创与キネティック部件，并跟着歌曲的节拍与音量动；全开再加强烈镜头与拆笔画。没选过时置中默认华丽、两侧／下半默认内敛；两侧模式一律不盖中间。', 'Elige entre «Sobria», «Elaborada» y «Al máximo». La primera mantiene el estilo anterior. A partir de «Elaborada», cada línea usa un diseño distinto y más grande, con transiciones y estelas de color. Predominan los elementos originales de Elitesand y las animaciones que siguen el pulso y el volumen de la canción. «Al máximo» añade movimientos de cámara más marcados y caracteres que se hacen añicos. Mientras no elijas un nivel, la posición central usa «Elaborada» y las posiciones laterales e inferior usan «Sobria». La posición lateral nunca tapa el centro.'],
        },
        {
          feature: 'jizura-flashy',
          title: ['文字PV 閃爍類效果', 'Flashing effects for Lyric PV', '文字PV の点滅系エフェクト', '텍스트 PV 깜박임 효과', '文字PV 闪烁类效果', 'Destellos en el PV de letras'],
          desc: ['新開關「閃爍類效果」（預設關）：放回因為快速明滅而被排除的閃光、反轉、頻閃特效，會閃的轉場與燈光明滅的版面。打開時畫面會快速明滅，可能讓光敏感的觀眾不適，建議開台時先提醒觀眾。',
            'New "Flashing effects" switch (off by default): brings back flash, invert and strobe effects, flashing transitions and flickering-light layouts that were left out because they flash. When on, the screen flashes quickly and may affect viewers with photosensitivity — consider warning your viewers.',
            '新しいスイッチ「点滅系エフェクト」（既定はオフ）：速い明滅のために外していたフラッシュ・反転・ストロボ系エフェクト、点滅するトランジション、明かりが明滅するレイアウトを戻します。オンにすると画面が速く明滅し、光過敏の視聴者に影響する可能性があるため、配信前に注意を伝えることをおすすめします。',
            '새 스위치 "깜박임 효과"(기본 꺼짐): 빠른 깜박임 때문에 제외했던 플래시·반전·스트로브 효과, 깜박이는 전환, 조명이 깜박이는 레이아웃을 되돌립니다. 켜면 화면이 빠르게 깜박여 빛에 민감한 시청자에게 불편을 줄 수 있으니 미리 알려 주세요.',
            '新开关“闪烁类效果”（默认关）：放回因为快速明灭而被排除的闪光、反转、频闪特效，会闪的转场与灯光明灭的版面。打开时画面会快速明灭，可能让光敏感的观众不适，建议开播时先提醒观众。', 'El nuevo interruptor «Destellos», desactivado de forma predeterminada, recupera los flashes, la inversión de colores, los efectos estroboscópicos, las transiciones con destellos y los diseños con luces parpadeantes. Si lo activas, la pantalla puede parpadear rápidamente y afectar a las personas con fotosensibilidad. Conviene avisar al público.'],
        },
        {
          feature: 'template-previews',
          title: ['歌詞模板動態預覽', 'Animated lyric template previews', '歌詞テンプレートの動くプレビュー', '가사 템플릿 움직이는 미리보기', '歌词模板动态预览', 'Vistas previas animadas de las plantillas de letras'],
          desc: ['「畫面 › 歌詞畫面」的每個模板都有一小段真實畫面的循環預覽，滑鼠移上去就會播，一眼看出差別，點一下立刻套用。', 'Every template under Overlays › Lyrics display now has a short looping preview of the real overlay. Hover to play it, click to apply.', '「画面 › 歌詞画面」の各テンプレートに、実際の画面を録った短いループプレビューが付きました。マウスを乗せると再生、クリックですぐ適用されます。', '「화면 › 가사 화면」의 모든 템플릿에 실제 화면을 녹화한 짧은 반복 미리보기가 생겼습니다. 마우스를 올리면 재생되고, 클릭하면 바로 적용됩니다.', '「画面 › 歌词画面」的每个模板都有一小段真实画面的循环预览，鼠标移上去就会播放，一眼看出差别，点一下立即套用。', 'Todas las plantillas de «Superposiciones › Letra en pantalla» incluyen una vista previa breve y en bucle de la superposición real. Pasa el cursor para reproducirla y haz clic para aplicarla.'],
        },
        {
          feature: 'setlist-layout-panel',
          title: ['歌單在預覽裡移動、拉大小', 'Move and resize the setlist in the preview', 'プレビューでセットリストを移動・拡大縮小', '미리보기에서 세트리스트 이동·크기 조절', '歌单在预览里移动、拉大小', 'Mueve y redimensiona el repertorio en la vista previa'],
          desc: ['歌單頁的預覽打開「排版模式」，拖框就能決定歌單的位置，拉四角或四邊調整大小，每個版型都會在框裡重新排，OBS 會跟著動。OBS 的歌單來源設成 1920×1080 就跟預覽一樣。部分版型的「正在唱」與清單還能分開擺。', 'Turn on Layout mode in the Setlist preview to drag the setlist where you want it and pull the corners or edges to resize it. Every layout reflows inside the box and OBS follows along. Set the OBS setlist source to 1920×1080 to match the preview exactly. In some layouts you can also place Now singing and the list separately.', 'セットリストのプレビューで「レイアウトモード」をオンにすると、枠をドラッグして位置を決め、四隅や四辺を引いてサイズを変えられます。どのレイアウトも枠の中で並べ直され、OBS も一緒に動きます。OBS のセットリストソースを 1920×1080 にするとプレビューと同じになります。一部のレイアウトでは「歌唱中」とリストを別々に配置することもできます。', '세트리스트 미리보기에서 「레이아웃 모드」를 켜면 상자를 끌어 위치를 정하고 네 모서리나 변을 당겨 크기를 바꿀 수 있습니다. 모든 레이아웃이 상자 안에서 다시 배치되고 OBS도 함께 움직입니다. OBS 세트리스트 소스를 1920×1080으로 설정하면 미리보기와 똑같아집니다. 일부 레이아웃은 「지금 부르는 곡」과 목록을 따로 배치할 수도 있습니다.', '歌单页的预览打开「排版模式」，拖框就能决定歌单的位置，拉四角或四边调整大小，每个版式都会在框里重新排，OBS 会跟着动。OBS 的歌单来源设成 1920×1080 就跟预览一样。部分版式的「正在唱」与清单还能分开摆。', 'En la vista previa del repertorio, activa «Modo de diseño» y arrastra el repertorio hasta donde quieras. Ajusta el tamaño desde las esquinas o los bordes. Cada diseño se adapta al espacio y OBS refleja los cambios. Para que coincida exactamente con la vista previa, configura la fuente del repertorio en OBS a 1920×1080. En algunos diseños puedes colocar la canción actual y la lista por separado.'],
        },
        {
          feature: 'preview-layout-drag',
          title: ['在預覽裡直接拖歌詞', 'Drag lyrics right in the preview', 'プレビューで歌詞を直接ドラッグ', '미리보기에서 가사 바로 끌기', '在预览里直接拖歌词', 'Arrastra la letra en la vista previa'],
          desc: ['畫面頁或歌詞詳細設定的預覽打開「排版模式」，就能用滑鼠或觸控把歌詞拖到想要的位置，OBS 會跟著動。靠近中線會吸附，方向鍵可以微調，拖錯了按復原就好。', 'Turn on Layout mode in the Overlays page or lyric settings preview and drag the lyrics where you want them with a mouse or touch; OBS follows along. It snaps to the center lines, the arrow keys fine-tune, and Undo takes back a wrong move.', '「画面」ページまたは歌詞の詳細設定のプレビューで「レイアウトモード」をオンにすると、マウスやタッチで歌詞を好きな位置にドラッグでき、OBS も一緒に動きます。中央線に吸着し、矢印キーで微調整、間違えたら元に戻すだけです。', '「화면」 페이지나 가사 상세 설정 미리보기에서 「레이아웃 모드」를 켜면 마우스나 터치로 가사를 원하는 위치로 끌 수 있고 OBS도 함께 움직입니다. 중앙선에 붙고, 방향키로 미세 조정하며, 잘못 옮기면 실행 취소하면 됩니다.', '画面页或歌词详细设置的预览打开「排版模式」，就能用鼠标或触控把歌词拖到想要的位置，OBS 会跟着动。靠近中线会吸附，方向键可以微调，拖错了按撤销就好。', 'Activa «Modo de diseño» en «Superposiciones» o en la vista previa de los ajustes de letras y arrastra la letra con el ratón o el dedo. OBS refleja los cambios al instante. La letra se alinea con las guías centrales. Usa las flechas del teclado para ajustar la posición y «Deshacer» para corregir un movimiento.'],
        },
        {
          feature: 'custom-templates',
          title: ['匯入客製歌詞模板', 'Import custom lyric templates', 'カスタム歌詞テンプレートの読み込み', '커스텀 가사 템플릿 가져오기', '导入自定义歌词模板', 'Importa plantillas personalizadas de letras'],
          desc: ['收到專屬的 .estemplate 模板檔時，拖進面板或按「匯入客製模板…」就會多一張模板卡片，字型、顏色、位置等設定照常可調。只接受作者簽章過的檔案。', 'Drag a .estemplate file onto the panel or use “Import custom template…” to add it to the template picker; font, color and position settings work as usual. Only author-signed files are accepted.', '.estemplate ファイルをパネルにドラッグするか「カスタムテンプレートを読み込む…」を押すと、テンプレート一覧に追加されます。フォント・色・位置などの設定もそのまま使えます。作者の署名付きファイルのみ受け付けます。', '.estemplate 파일을 패널에 끌어다 놓거나 “커스텀 템플릿 가져오기…”를 누르면 템플릿 목록에 추가됩니다. 글꼴·색·위치 설정도 그대로 쓸 수 있습니다. 제작자가 서명한 파일만 받습니다.', '收到专属的 .estemplate 模板文件时，拖进面板或按“导入自定义模板…”就会多一张模板卡片，字体、颜色、位置等设置照常可调。只接受作者签名过的文件。', 'Arrastra un archivo .estemplate al panel o elige «Importar plantilla personalizada…» para añadirlo al selector de plantillas. Los ajustes de fuente, color y posición siguen funcionando como siempre. Solo se aceptan archivos firmados por su autor.'],
        },
        {
          title: ['匿名使用統計多記幾項', 'Anonymous usage statistics cover a bit more', '匿名利用統計の項目を追加', '익명 사용 통계 항목 추가', '匿名使用统计多记几项', 'Nuevos datos en las estadísticas anónimas de uso'],
          desc: ['每日匿名統計新增：更新與啟動是否順利、用到哪些功能與歌詞模板，以及電腦的大概等級與介面語言。一樣是匿名的，也可以在「設定」關閉。', 'The daily anonymous statistics now also note whether updates and startup went smoothly, which features and lyric templates were used, and the rough class of your computer and interface language. It is still anonymous and can be turned off in Settings.', '毎日の匿名統計に、更新と起動が順調だったか、使った機能と歌詞テンプレート、パソコンのおおよその性能と表示言語を追加しました。これまでどおり匿名で、「設定」でオフにできます。', '매일 익명 통계에 업데이트와 시작이 순조로웠는지, 사용한 기능과 가사 템플릿, 컴퓨터의 대략적인 사양과 화면 언어를 추가했습니다. 여전히 익명이며 「설정」에서 끌 수 있습니다.', '每日匿名统计新增：更新与启动是否顺利、用到哪些功能与歌词模板，以及电脑的大概等级与界面语言。一样是匿名的，也可以在「设置」关闭。', 'Las estadísticas anónimas diarias también indican si el inicio y las actualizaciones se completaron sin problemas, qué funciones y plantillas de letras se usaron, el tipo general de equipo y el idioma de la interfaz. Puedes desactivarlas en «Ajustes».'],
        },
        {
          feature: 'jizura-back-interlude',
          title: ["後景置中PV 的間奏畫面可以另外選","Centered PV: its own interlude screen","中央PV の間奏画面を別に選べます","가운데 PV 간주 화면 따로 선택","后景居中PV 的间奏画面可以另外选","Pantalla de interludio independiente para el PV centrado"],
          desc: ["預設跟前景一樣；也可以讓前景不顯示、後景照樣倒數，或反過來。","By default it follows the front; you can also hide the front interlude while the back keeps its countdown, or the other way round.","既定は前面と同じです。前面は非表示にして背景だけカウントダウン、またはその逆にもできます。","기본은 앞쪽과 같습니다. 앞쪽은 숨기고 뒷배경만 카운트다운하거나 그 반대도 됩니다.","默认跟前景一样；也可以让前景不显示、后景照样倒数，或反过来。","De forma predeterminada sigue a la capa frontal. También puedes ocultar el interludio de la capa frontal y mantener la cuenta atrás en la de fondo, o hacerlo al revés."],
        },
        {
          feature: 'jizura-placement-bottom',
          title: ["文字PV 新版位「下半」","Lyric PV: new \"Bottom\" placement","歌詞PV に新しい配置「下半分」","가사 PV 새 위치 \"아래쪽\"","文字PV 新版位“下半”","Nueva posición inferior del PV de letras"],
          desc: ["整份文字PV 放在頭臉框以下的畫面下半，蓋到身體沒關係、頭臉留給主播；頭臉框在排版模式拉。偏左／偏右拿掉了（實際上閃不開角色），原本選偏左／偏右的會改成兩側。","The whole lyric PV sits in the lower part of the screen below the face box: covering the body is fine, the face stays clear. Drag the face box in layout mode. Left and Right were removed (they did not really avoid the avatar); if you used them you now get Sides.","歌詞PV 全体を顔枠より下の画面下半分に置きます。体に重なるのはかまわず、顔は空けます。顔枠はレイアウトモードで調整します。左寄せ／右寄せは削除しました（実際にはキャラクターを避けきれないため）。使っていた場合は両側になります。","가사 PV 전체를 얼굴 상자 아래 화면 아래쪽에 둡니다. 몸은 가려도 되고 얼굴은 비워 둡니다. 얼굴 상자는 배치 모드에서 조정합니다. 왼쪽/오른쪽은 없앴습니다(실제로 캐릭터를 피하지 못해서). 쓰고 있었다면 양쪽으로 바뀝니다.","整份文字PV 放在头脸框以下的画面下半，盖到身体没关系、头脸留给主播；头脸框在排版模式拉。偏左／偏右拿掉了（实际上避不开角色），原本选偏左／偏右的会改成两侧。","Todo el PV aparece en la parte inferior de la pantalla, por debajo del recuadro del rostro. Puede cubrir el cuerpo, pero deja la cara despejada. Arrastra el recuadro en «Modo de diseño». Se eliminaron las opciones izquierda y derecha porque podían tapar al avatar. Si usabas alguna de ellas, ahora se aplica «Laterales»."],
        },
        {
          feature: 'jizura-layer-size',
          title: ["排版模式可以調文字PV 前景／後景大小","Layout mode: Lyric PV front and back size","レイアウトモードで歌詞PV の前面／背景のサイズを調整","배치 모드에서 가사 PV 앞쪽/뒷배경 크기 조정","排版模式可以调文字PV 前景／后景大小","Tamaño de las capas del PV de letras en el modo de diseño"],
          desc: ["排版模式的工具列多了「前景大小」「後景大小」（50%～150%，整層縮放、背景圖形照樣鋪滿；後景大小用在「置中PV」）。","The layout mode toolbar now has Front size and Back size (50%–150%, scaling the whole layer while background graphics stay full screen; Back size applies to Centered PV).","レイアウトモードのツールバーに「前面のサイズ」「背景のサイズ」を追加しました（50%～150%、レイヤー全体を拡大縮小し、背景グラフィックは全面のまま。背景のサイズは「中央PV」で使います）。","배치 모드 도구 모음에 \"앞쪽 크기\", \"뒷배경 크기\"가 생겼습니다(50%~150%, 층 전체를 확대·축소하고 배경 그래픽은 전체 화면 유지. 뒷배경 크기는 \"가운데 PV\"에 적용).","排版模式的工具列多了“前景大小”“后景大小”（50%～150%，整层缩放、背景图形照样铺满；后景大小用在“居中PV”）。","La barra del modo de diseño incluye «Tamaño frontal» y «Tamaño de fondo». Puedes ajustar cada capa completa del 50 % al 150 % sin que los gráficos de fondo dejen de ocupar toda la pantalla. El tamaño de fondo se aplica al PV centrado."],
        },
        {
          feature: 'jizura-back-seed',
          title: ["後景置中PV 可選跟前景同一組或另一組演出","Centered PV: same variation as the front, or a different one","中央PV を前面と同じパターンにするか別にするか選べます","가운데 PV를 앞쪽과 같은 조합으로 할지 다르게 할지 선택","后景居中PV 可选跟前景同一组或另一组演出","PV centrado con la misma variante que la capa frontal o con una distinta"],
          desc: ["選「跟前景相同」兩層看起來是同一套（字型、配色）；選「另一組」後景自己變化。","\"Same as front\" makes both layers look like one set (fonts and colours); \"Different\" lets the back layer vary on its own.","「前面と同じ」は 2 層がひとそろいに見え（書体・配色）、「別のパターン」は背景が独自に変化します。","\"앞쪽과 같게\"는 두 층이 한 세트로 보이고(글꼴·배색), \"다른 조합\"은 뒷배경이 따로 바뀝니다.","选“跟前景相同”两层看起来是同一套（字体、配色）；选“另一组”后景自己变化。","Con «Igual que la capa frontal», ambas capas comparten las fuentes y los colores para formar un conjunto. Con «Diferente», la capa de fondo varía de forma independiente."],
        },
        {
          feature: 'jizura-back-mode',
          title: ["文字PV 後景可以畫置中的文字PV","Lyric PV back layer can show a centered lyric PV","歌詞PV の背景に中央の歌詞PV を表示","가사 PV 뒷배경에 가운데 가사 PV 표시","文字PV 后景可以画居中的文字PV","PV centrado en la capa de fondo"],
          desc: ["後景層多一個選項「置中PV」：角色後面用原構圖置中畫一份完整的文字PV（歌詞、裝飾、背景），角色前面的歌詞照常顯示。原本的「背後大字」仍是預設。","The back layer has a new option, \"Centered PV\": a full lyric PV in the original centered layout (lyrics, decorations and background) plays behind your avatar, while the lyrics in front still show as usual. \"Big word\" stays the default.","背景レイヤーに「中央PV」を追加しました。キャラクターの後ろで、元の中央構図の歌詞PV（歌詞・装飾・背景）をまるごと描き、前面の歌詞もいつもどおり表示します。これまでの「大きな文字」が引き続き既定です。","뒷배경 레이어에 \"가운데 PV\" 옵션이 생겼습니다. 캐릭터 뒤에 원래의 가운데 구도로 가사 PV 전체(가사, 장식, 배경)를 그리고, 앞쪽 가사도 평소처럼 나옵니다. 기존 \"큰 글자\"가 계속 기본값입니다.","后景层多一个选项“居中PV”：角色后面用原构图居中画一份完整的文字PV（歌词、装饰、背景），角色前面的歌词照常显示。原本的“背后大字”仍是默认。","La nueva opción «PV centrado» reproduce detrás de tu avatar un PV completo con el diseño central original, la letra, los adornos y el fondo. La letra del primer plano se sigue mostrando como siempre. «Palabra grande» sigue siendo la opción predeterminada."],
        },
        {
          feature: 'spout-back',
          title: ["Spout 可以同時輸出歌詞後景","Spout can also send the lyrics back layer","Spout で歌詞の背景レイヤーも送れます","Spout로 가사 뒷배경도 함께 보내기","Spout 可以同时输出歌词后景","Spout también puede enviar la capa de fondo de la letra"],
          desc: ["桌面版 Spout 透明輸出勾「同時輸出歌詞後景」，會多一個後景 Sender：在 Shoost 等接收軟體把後景放在角色下面、歌詞放在角色上面，跟 OBS 的兩個來源一樣分層。","In the desktop Spout output, turn on \"Also send the lyrics back layer\" to get a second back-layer sender. In Shoost or another receiver, put the back layer below your avatar and the lyrics above it, just like the two OBS sources.","デスクトップ版の Spout 透過出力で「歌詞の背景レイヤーも送る」をオンにすると、背景用の Sender が 1 つ増えます。Shoost などの受信ソフトで背景をキャラクターの下、歌詞を上に置けば、OBS の 2 つのソースと同じように重ねられます。","데스크톱 Spout 투명 출력에서 \"가사 뒷배경도 함께 보내기\"를 켜면 뒷배경 Sender가 하나 더 생깁니다. Shoost 등 수신 프로그램에서 뒷배경은 캐릭터 아래, 가사는 위에 두면 OBS의 두 소스처럼 층을 나눌 수 있습니다.","桌面版 Spout 透明输出勾“同时输出歌词后景”，会多一个后景 Sender：在 Shoost 等接收软件把后景放在角色下面、歌词放在角色上面，跟 OBS 的两个来源一样分层。","En la salida Spout de la aplicación de escritorio, activa «Enviar también la capa de fondo de la letra» para crear un segundo emisor. En Shoost u otro receptor, coloca la capa de fondo debajo del avatar y la letra por encima, igual que con las dos fuentes de OBS."],
        },
        {
          feature: 'setlist-idle-slot',
          title: ['每個歌單版型都能顯示待機文字', 'Idle text for every setlist layout', 'すべてのセットリスト型で待機テキスト', '모든 세트리스트 레이아웃에 대기 문구', '每个歌单版型都能显示待机文字', 'Texto de espera en todos los diseños de repertorio'],
          desc: ['沒播歌時，歌單「正在播放」那格可以改成顯示自訂的待機文字，所有版型都能用（預設關）。',
            'When nothing is playing, the "now playing" slot of any setlist layout can show your own idle text (off by default).',
            '曲を再生していないとき、どのセットリスト型でも「再生中」の枠に自分で決めた待機テキストを出せます（既定はオフ）。',
            '곡을 재생하지 않을 때 모든 세트리스트 레이아웃의 "재생 중" 칸에 직접 정한 대기 문구를 띄울 수 있습니다(기본 꺼짐).',
            '没播歌时，歌单“正在播放”那格可以改成显示自定义的待机文字，所有版型都能用（默认关闭）。', 'Cuando no hay nada en reproducción, puedes mostrar un texto propio en el espacio reservado a la canción actual de cualquier diseño de repertorio. La opción está desactivada de forma predeterminada.'],
        },
        {
          title: ['畫面頁預覽看得到 OBS 畫面', 'See your OBS scene under the preview', '画面ページのプレビューで OBS の画面を確認', '화면 페이지 미리보기에서 OBS 화면 보기', '画面页预览看得到 OBS 画面', 'Tu escena de OBS detrás de la vista previa'],
          desc: ['連上 OBS 時，歌詞與歌單預覽底下會鋪上目前直播場景的即時畫面；沒連 OBS 的桌面版也能擷取 OBS 預覽視窗當底圖（影像不存檔、不外送）。預覽與設定之間可以拖拉調寬，設定分成分頁並可搜尋。',
            'When connected to OBS, the lyric and setlist previews show your current scene underneath; without OBS, the desktop app can capture the OBS preview window instead (never saved or sent anywhere). The preview and settings can be resized by dragging, and settings are split into tabs with search.',
            'OBS に接続していると、歌詞とセットリストのプレビューの下に現在のシーンが表示されます。OBS 未接続でもデスクトップ版は OBS のプレビューウィンドウを取り込めます（映像は保存も送信もしません）。プレビューと設定の境目はドラッグで調整でき、設定はタブ分けと検索に対応しました。',
            'OBS에 연결되면 가사·세트리스트 미리보기 아래에 현재 장면이 실시간으로 깔립니다. OBS에 연결하지 않아도 데스크톱 앱은 OBS 미리보기 창을 캡처해 쓸 수 있습니다(영상은 저장·전송하지 않음). 미리보기와 설정 사이는 끌어서 폭을 바꿀 수 있고, 설정은 탭으로 나뉘며 검색할 수 있습니다.',
            '连上 OBS 时，歌词与歌单预览下方会铺上当前直播场景的实时画面；没连 OBS 的桌面版也能捕获 OBS 预览窗口当底图（画面不保存、不外传）。预览与设置之间可以拖拽调宽，设置分成标签页并可搜索。', 'Al conectar OBS verás la escena actual detrás de las vistas previas de la letra y el repertorio. Sin conexión a OBS, la aplicación de escritorio puede capturar su ventana de vista previa. La captura nunca se guarda ni se envía. Arrastra los bordes para ajustar el tamaño de la vista previa y los ajustes, que ahora se organizan en pestañas con buscador.'],
        },
        {
          title: ['修正與改善', 'Fixes and improvements', '修正と改善', '수정 및 개선', '修正与改进', 'Correcciones y mejoras'],
          desc: ['雙路音訊不再讓 Windows 把電腦其他聲音調小；練唱調 Key 後，音符方塊與 OBS 練唱畫面會跟著移；韓文、日文字型在字型清單裡顯示原本的名稱，也能用別名搜尋；練唱的延遲補償上限放寬到 800 ms，沒調過時會提醒，用系統預設麥克風時調好的值也會記住。',
            'Dual audio output no longer makes Windows turn down other sounds; after changing the key in Practice, the note blocks and the OBS practice overlay move with it; Korean and Japanese fonts show their native names in the font list and can be found by alias; Practice latency compensation now goes up to 800 ms, reminds you when it has never been set, and remembers your value even with the system default microphone.',
            'デュアル音声出力で Windows がほかの音を小さくしなくなりました。練習でキーを変えると、ノートのブロックと OBS の練習オーバーレイも一緒に動きます。韓国語・日本語フォントはフォント一覧で本来の名前で表示され、別名でも検索できます。練習の遅延補正は上限が 800 ms になり、未調整のときは案内が出て、既定のマイクでも調整した値を記憶します。',
            '듀얼 오디오 출력 시 Windows가 다른 소리를 줄이지 않습니다. 연습에서 키를 바꾸면 음표 블록과 OBS 연습 오버레이도 함께 움직입니다. 한국어·일본어 글꼴이 글꼴 목록에 원래 이름으로 표시되고 별칭으로도 검색할 수 있습니다. 연습의 지연 보정은 상한이 800ms로 늘었고, 조정한 적이 없으면 알려 주며, 시스템 기본 마이크에서도 조정한 값을 기억합니다.',
            '双路音频不再让 Windows 把电脑其他声音调小；练唱调 Key 后，音符方块与 OBS 练唱画面会跟着移动；韩文、日文字体在字体列表中显示原本的名称，也能用别名搜索；练唱的延迟补偿上限放宽到 800 ms，没调过时会提醒，用系统默认麦克风时调好的值也会记住。', 'La salida de audio dual ya no hace que Windows baje el volumen de otros sonidos. Al cambiar el tono en «Práctica», los bloques de notas y la superposición de práctica en OBS se ajustan al nuevo tono. Las fuentes coreanas y japonesas muestran su nombre original y se pueden buscar por alias. La compensación de latencia de «Práctica» admite hasta 800 ms, te avisa si aún no la configuraste y recuerda el valor incluso con el micrófono predeterminado del sistema.'],
        },
      ],
    },
    {
      version: '1.3.1',
      date: '2026-11-24',
      items: [
        {
          feature: 'outro-pause-finish',
          title: ['尾奏暫停自動收尾', 'Auto-finish on outro pause', 'アウトロ停止で自動終了', '아웃트로 정지 시 자동 종료', '尾奏暂停自动收尾', 'Fin automático al pausar durante el cierre de la canción'],
          desc: ['最後一句唱完後按暫停，停滿設定的秒數就當作唱完：OBS 歌詞清除、歌單不再顯示正在播放。秒數在播放清單的 ⋯ 選單調整。', 'Pause after the last lyric line and the song counts as finished after the set time: OBS lyrics clear and the setlist stops showing it as playing. Adjust it in the playlist ⋯ menu.', '最後の歌詞のあとで一時停止し、設定秒数が経つと歌い終えたとみなし、OBS の歌詞とセットリストの再生中表示を消します。秒数はプレイリストの ⋯ メニューで調整します。', '마지막 가사 이후 일시정지한 채 설정한 시간이 지나면 다 부른 것으로 보고 OBS 가사와 세트리스트의 재생 중 표시를 지웁니다. 시간은 재생 목록의 ⋯ 메뉴에서 조절합니다.', '最后一句唱完后按暂停，停满设定的秒数就当作唱完：OBS 歌词清除、歌单不再显示正在播放。秒数在播放列表的 ⋯ 菜单调整。', 'Si pausas después de la última línea, la canción se marcará como terminada cuando transcurra el tiempo configurado. La letra desaparecerá de OBS y el repertorio dejará de indicar que está en reproducción. Ajusta el tiempo en el menú ⋯ de la lista de reproducción.'],
        },
        {
          feature: 'setlist-now-playing',
          title: ['單曲看板歌單', 'Now-playing setlist', '単曲ボードのセットリスト', '단일 곡 보드 세트리스트', '单曲看板歌单', 'Repertorio con la canción actual'],
          desc: ['OBS 歌單新版型：只顯示正在唱的歌，沒在唱時顯示自訂的待機文字，有十種外觀可選。', 'A new OBS setlist layout that shows only the current song, with your own idle text and ten looks to choose from.', 'OBS セットリストの新レイアウト：歌唱中の曲だけを表示し、待機中は自分で決めた文字を表示します。外観は 10 種類から選べます。', '새 OBS 세트리스트 레이아웃: 지금 부르는 곡만 보여 주고, 대기 중에는 직접 정한 문구를 표시합니다. 외형은 10종 중에서 고를 수 있습니다.', 'OBS 歌单新版式：只显示正在唱的歌，没在唱时显示自定义的待机文字，有十种外观可选。', 'Un nuevo diseño de repertorio para OBS muestra solo la canción actual. Elige entre diez estilos y personaliza el texto de espera.'],
        },
        {
          title: ['匯入逐字歌詞檔', 'Import word-timed lyric files', '単語単位の歌詞ファイルを取り込み', '단어 단위 가사 파일 가져오기', '导入逐字歌词文件', 'Importa letras sincronizadas palabra por palabra'],
          desc: ['上傳或貼上酷狗的 .krc、KRC 文字與逐字 LRC，會保留每個字的時間。', 'Upload or paste Kugou .krc files, KRC text, or word-timed LRC and the per-word timing is kept.', '酷狗（Kugou）の .krc、KRC テキスト、単語単位の LRC をアップロード・貼り付けすると、単語ごとのタイミングが保たれます。', '쿠거우(Kugou) .krc, KRC 텍스트, 단어 단위 LRC를 업로드하거나 붙여 넣으면 단어별 타이밍이 유지됩니다.', '上传或粘贴酷狗的 .krc、KRC 文本与逐字 LRC，会保留每个字的时间。', 'Sube o pega archivos .krc de Kugou, texto KRC o letras LRC sincronizadas palabra por palabra. Se conservará el tiempo de cada palabra.'],
        },
        {
          title: ['韓文拼音照實際唸法', 'Korean romanization follows pronunciation', '韓国語ローマ字を実際の発音どおりに', '한국어 로마자를 실제 발음대로', '韩文拼音按实际读法', 'Romanización del coreano según la pronunciación'],
          desc: ['韓文歌的羅馬拼音與諧音改用實際唸法（連音、鼻音化等），不再一個字一個字照拼。', 'Korean romanization and phonetic hints now follow how words are actually pronounced (liaison, nasalization and more) instead of spelling each syllable on its own.', '韓国語の曲のローマ字と発音ヒントが、一文字ずつではなく実際の発音（連音化・鼻音化など）どおりになりました。', '한국어 노래의 로마자와 발음 힌트가 한 글자씩이 아니라 실제 발음(연음, 비음화 등)대로 표시됩니다.', '韩文歌的罗马音与谐音改用实际读法（连音、鼻音化等），不再逐字照拼。', 'La romanización y las guías fonéticas del coreano reflejan cómo se pronuncian las palabras en contexto, incluidos los enlaces entre sílabas y la nasalización.'],
        },
      ],
    },
    {
      version: '1.3.0',
      date: '2026-11-13',
      items: [
        {
          feature: 'alert-show',
          title: ['訂閱與贈訂演出', 'Sub and gift-sub shows', 'サブスク・ギフトの演出', '구독·선물 구독 연출', '订阅与赠订演出', 'Efectos de suscripciones y suscripciones de regalo'],
          desc: ['觀眾訂閱、贈訂或揪團達標時，在 OBS 播一段全畫面演出；門檻與要播哪段都能設定。', 'When viewers subscribe, gift subs, or a group goal is reached, a full-screen show plays in OBS. Thresholds and shows are configurable.', '視聴者のサブスク・ギフト・グループ目標達成時に、OBS で全画面の演出を再生します。しきい値と演出は設定できます。', '시청자가 구독·선물 구독하거나 단체 목표를 달성하면 OBS에서 전체 화면 연출을 재생합니다. 기준과 연출은 설정할 수 있습니다.', '观众订阅、赠订或拼团达标时，在 OBS 播放一段全屏演出；门槛与播放内容都能设置。', 'Cuando alguien se suscribe, regala suscripciones o se alcanza una meta colectiva, OBS reproduce un efecto a pantalla completa. Puedes configurar los umbrales y los efectos.'],
        },
        {
          feature: 'precise-sync',
          title: ['精準對時', 'Precise sync', '精密タイミング合わせ', '정밀 싱크', '精准对时', 'Sincronización precisa'],
          desc: ['中文歌可以逐句校正歌詞時間，不只整首平移。', 'Chinese songs can now be corrected line by line, not just shifted as a whole.', '中国語の曲は、曲全体のずらしだけでなく一行ずつ歌詞のタイミングを補正できます。', '중국어 노래는 곡 전체 이동뿐 아니라 한 줄씩 가사 타이밍을 보정할 수 있습니다.', '中文歌可以逐句校正歌词时间，不只整首平移。', 'Ahora puedes ajustar la sincronización de las canciones en chino línea por línea, además de desplazar toda la letra a la vez.'],
        },
        {
          feature: 'quick-templates',
          title: ['快捷歌詞模板', 'Quick lyric templates', 'クイック歌詞テンプレート', '빠른 가사 템플릿', '快捷歌词模板', 'Acceso rápido a las plantillas de letras'],
          desc: ['直播中一鍵切換歌詞模板，也能記住每首歌各用哪個模板。', 'Switch lyric templates in one click while live, and remember which template each song uses.', '配信中にワンクリックで歌詞テンプレートを切り替え、曲ごとに使うテンプレートも記憶できます。', '방송 중 클릭 한 번으로 가사 템플릿을 바꾸고, 곡마다 쓸 템플릿도 기억합니다.', '直播中一键切换歌词模板，也能记住每首歌各用哪个模板。', 'Cambia de plantilla con un clic durante el directo. Cada canción recuerda su plantilla.'],
        },
        {
          feature: 'per-song-volume',
          title: ['記住每首歌的音量', 'Per-song volume', '曲ごとの音量を記憶', '곡별 볼륨 기억', '记住每首歌的音量', 'Volumen por canción'],
          desc: ['調過音量的歌，下次播放會自動用同樣的音量。', 'Songs you adjusted play at the same volume next time.', '音量を調整した曲は、次回も同じ音量で再生されます。', '볼륨을 조절한 곡은 다음에도 같은 볼륨으로 재생됩니다.', '调过音量的歌，下次播放会自动用同样的音量。', 'La próxima vez que reproduzcas una canción, sonará con el volumen que hayas ajustado.'],
        },
        {
          feature: 'library-word-upgrade',
          title: ['逐句歌詞批次升級成逐字', 'Batch-upgrade lyrics to word timing', '行単位の歌詞を一括で単語単位に', '줄 단위 가사를 단어 단위로 일괄 업그레이드', '逐句歌词批量升级成逐字', 'Actualización en lote a letras sincronizadas palabra por palabra'],
          desc: ['歌曲庫可以篩出只有逐句時間的歌，一次換成逐字版本。', 'The library can filter songs with line-only timing and swap them for word-timed lyrics in one go.', '曲ライブラリで行単位のタイミングしかない曲を絞り込み、まとめて単語単位の歌詞に置き換えられます。', '곡 라이브러리에서 줄 단위 타이밍만 있는 곡을 골라 단어 단위 가사로 한 번에 바꿀 수 있습니다.', '歌曲库可以筛出只有逐句时间的歌，一次换成逐字版本。', 'En la biblioteca puedes filtrar las canciones que solo tienen sincronización por línea y sustituir todas sus letras por versiones sincronizadas palabra por palabra en una sola operación.'],
        },
      ],
    },
  ];

  // 下一版要發布的內容：發版時搬進 RELEASES（帶上版本號與日期）
  // 暫緩上線的功能（2026-12-01：斗內演出還沒做好，入口用 data-held-feature 藏起來）。
  // 做好時：把項目搬回 UNRELEASED、拿掉 index.html 的 data-held-feature，並更新 new-badges.js 的上線日期。
  // eslint-disable-next-line no-unused-vars
  const HELD = [
  ];

  const UNRELEASED = [];

  const LANG_INDEX = { 'zh-TW': 0, en: 1, ja: 2, ko: 3, 'zh-CN': 4, es: 5 };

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
