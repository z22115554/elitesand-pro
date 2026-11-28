'use strict';

// Texts for the native dialogs and the progress window that AI storage
// operations show at startup, before the panel exists. Order of every entry:
// zh-TW, en, ja, ko, zh-CN (same order as public/js/i18n.js). Error texts are
// kept identical to the panel's aiStorage.error.* entries (tested).
const LOCALES = ['zh-TW', 'en', 'ja', 'ko', 'zh-CN'];

const TEXT = {
  'title.move': ['搬移 AI 元件', 'Move AI components', 'AI コンポーネントの移動', 'AI 구성 요소 이동', '搬移 AI 组件'],
  'title.restore': ['切回原位置', 'Switch back to the previous location', '元の場所に戻す', '원래 위치로 되돌리기', '切回原位置'],
  'title.cleanup': ['刪除舊副本', 'Delete the old copy', '古いコピーの削除', '이전 사본 삭제', '删除旧副本'],
  'title.discard': ['刪除另一份副本', 'Delete the other copy', 'もう一つのコピーの削除', '다른 사본 삭제', '删除另一份副本'],
  'title.remove': ['移除 AI 元件', 'Remove AI components', 'AI コンポーネントの削除', 'AI 구성 요소 제거', '移除 AI 组件'],
  'title.purge': ['清除未完成的 AI 檔案', 'Clean up unfinished AI files', '未完了の AI ファイルの削除', '완료되지 않은 AI 파일 정리', '清除未完成的 AI 文件'],
  'question.move': ['要現在開始搬移 AI 元件嗎？', 'Start moving the AI components now?', 'AI コンポーネントの移動を今すぐ始めますか？', '지금 AI 구성 요소 이동을 시작할까요?', '要现在开始搬移 AI 组件吗？'],
  'question.restore': ['要現在切回原本的 AI 元件位置嗎？', 'Switch back to the previous AI component location now?', 'AI コンポーネントを今すぐ元の場所に戻しますか？', '지금 AI 구성 요소를 원래 위치로 되돌릴까요?', '要现在切回原本的 AI 组件位置吗？'],
  'question.cleanup': ['要現在刪除 AI 元件的舊副本嗎？', 'Delete the old copy of the AI components now?', 'AI コンポーネントの古いコピーを今すぐ削除しますか？', '지금 AI 구성 요소의 이전 사본을 삭제할까요?', '要现在删除 AI 组件的旧副本吗？'],
  'question.discard': ['要現在刪除另一份 AI 元件副本嗎？', 'Delete the other copy of the AI components now?', 'AI コンポーネントのもう一つのコピーを今すぐ削除しますか？', '지금 AI 구성 요소의 다른 사본을 삭제할까요?', '要现在删除另一份 AI 组件副本吗？'],
  'question.remove': ['要現在移除「{component}」的元件嗎？', 'Remove the "{component}" components now?', '「{component}」のコンポーネントを今すぐ削除しますか？', '지금 "{component}" 구성 요소를 제거할까요?', '要现在移除“{component}”的组件吗？'],
  'question.purge': ['要現在清除上次沒完成的 AI 檔案嗎？', 'Clean up the AI files left from last time now?', '前回完了しなかった AI ファイルを今すぐ削除しますか？', '지난번에 완료되지 않은 AI 파일을 지금 정리할까요?', '要现在清除上次没完成的 AI 文件吗？'],
  'verb.move': ['搬移', 'moving', '移動', '이동', '搬移'],
  'verb.restore': ['切回', 'switching back', '元に戻す操作', '되돌리기', '切回'],
  'verb.cleanup': ['刪除', 'deleting', '削除', '삭제', '删除'],
  'verb.discard': ['刪除', 'deleting', '削除', '삭제', '删除'],
  'verb.remove': ['移除', 'removing', '削除', '제거', '移除'],
  'verb.purge': ['清除', 'cleaning up', '削除', '정리', '清除'],
  'run.move': ['現在搬移', 'Move now', '今すぐ移動', '지금 이동', '现在搬移'],
  'run.restore': ['現在切回', 'Switch back now', '今すぐ戻す', '지금 되돌리기', '现在切回'],
  'run.cleanup': ['現在刪除', 'Delete now', '今すぐ削除', '지금 삭제', '现在删除'],
  'run.discard': ['現在刪除', 'Delete now', '今すぐ削除', '지금 삭제', '现在删除'],
  'run.remove': ['現在移除', 'Remove now', '今すぐ削除', '지금 제거', '现在移除'],
  'run.purge': ['現在清除', 'Clean up now', '今すぐ削除', '지금 정리', '现在清除'],
  later: ['稍後再說', 'Later', '後で', '나중에', '稍后再说'],
  detail: ['{Verb}需要幾分鐘，過程中會大量讀寫硬碟，可能讓直播或錄影卡頓。如果正在直播，請等下播後再進行。', '{Verb} takes a few minutes and reads and writes a lot of data, which can make a stream or recording stutter. If you are live, wait until you have ended the stream.', '{Verb}には数分かかり、その間ドライブの読み書きが多くなるため、配信や録画がカクつくことがあります。配信中の場合は、配信を終えてから行ってください。', '{Verb}에는 몇 분이 걸리며 그동안 드라이브 읽기/쓰기가 많아 방송이나 녹화가 끊길 수 있습니다. 방송 중이라면 방송을 마친 뒤 진행하세요.', '{Verb}需要几分钟，过程中会大量读写硬盘，可能让直播或录像卡顿。如果正在直播，请等下播后再进行。'],
  liveFirst: ['上次關閉聲嶼時可能還在直播。請先確認已經下播，再開始{verb}。', 'Elitesand Pro may have been closed during a live stream. Make sure you have ended the stream before {verb}.', '前回 Elitesand Pro を閉じたとき、配信中だった可能性があります。配信を終えたことを確認してから{verb}を始めてください。', '지난번 Elitesand Pro를 닫을 때 방송 중이었을 수 있습니다. 방송을 마쳤는지 확인한 뒤 {verb}을(를) 시작하세요.', '上次关闭聲嶼时可能还在直播。请先确认已经下播，再开始{verb}。'],
  laterNote: ['選「稍後再說」會保留這項排定，下次開啟時再問你。', 'Choosing "Later" keeps it scheduled; you will be asked again next time.', '「後で」を選ぶと予約はそのまま残り、次回起動時にもう一度確認します。', '"나중에"를 선택하면 예약이 유지되며 다음에 열 때 다시 묻습니다.', '选“稍后再说”会保留这项安排，下次打开时再问你。'],
  target: ['位置：{path}', 'Location: {path}', '場所：{path}', '위치: {path}', '位置：{path}'],
  failed: ['{Verb}沒有完成', '{Verb} did not finish', '{Verb}は完了しませんでした', '{Verb}이(가) 완료되지 않았습니다', '{Verb}没有完成'],
  failedNote: ['詳細可在「設定 → 元件與更新 → AI 元件存放位置」查看。', 'Details are in Settings → Components & updates → AI component location.', '詳細は「設定 → コンポーネントと更新 → AI コンポーネントの保存場所」で確認できます。', '자세한 내용은 설정 → 구성 요소와 업데이트 → AI 구성 요소 저장 위치에서 확인하세요.', '详情可在“设置 → 组件与更新 → AI 组件存放位置”查看。'],
  continue: ['繼續開啟', 'Continue', '起動を続ける', '계속 열기', '继续打开'],
  'progress.move': ['正在搬移 AI 元件', 'Moving AI components', 'AI コンポーネントを移動しています', 'AI 구성 요소를 이동하는 중', '正在搬移 AI 组件'],
  'progress.restore': ['正在切回原位置', 'Switching back', '元の場所に戻しています', '원래 위치로 되돌리는 중', '正在切回原位置'],
  'progress.cleanup': ['正在刪除舊副本', 'Deleting the old copy', '古いコピーを削除しています', '이전 사본을 삭제하는 중', '正在删除旧副本'],
  'progress.discard': ['正在刪除另一份副本', 'Deleting the other copy', 'もう一つのコピーを削除しています', '다른 사본을 삭제하는 중', '正在删除另一份副本'],
  'progress.remove': ['正在移除 AI 元件', 'Removing AI components', 'AI コンポーネントを削除しています', 'AI 구성 요소를 제거하는 중', '正在移除 AI 组件'],
  'progress.purge': ['正在清除未完成的 AI 檔案', 'Cleaning up unfinished AI files', '未完了の AI ファイルを削除しています', '완료되지 않은 AI 파일을 정리하는 중', '正在清除未完成的 AI 文件'],
  'step.scan': ['讀取原本的檔案', 'Reading the current files', '現在のファイルを読み込み中', '현재 파일 읽는 중', '读取原本的文件'],
  'step.copy': ['複製到新位置', 'Copying to the new location', '新しい場所へコピー中', '새 위치로 복사 중', '复制到新位置'],
  'step.verify': ['檢查新位置的檔案', 'Checking the copied files', 'コピーしたファイルを確認中', '복사한 파일 확인 중', '检查新位置的文件'],
  'step.recheck': ['再次確認原本的檔案', 'Re-checking the original files', '元のファイルを再確認中', '원본 파일 다시 확인 중', '再次确认原本的文件'],
  'step.check-old': ['檢查另一份副本', 'Checking the other copy', 'もう一つのコピーを確認中', '다른 사본 확인 중', '检查另一份副本'],
  'step.check-current': ['檢查使用中的這份', 'Checking the copy in use', '使用中のコピーを確認中', '사용 중인 사본 확인 중', '检查使用中的这份'],
  'step.delete': ['刪除檔案', 'Deleting files', 'ファイルを削除中', '파일 삭제 중', '删除文件'],
  stepOf: ['第 {n} 步，共 {total} 步', 'Step {n} of {total}', 'ステップ {n} / {total}', '{total}단계 중 {n}단계', '第 {n} 步，共 {total} 步'],
  reassure: ['完成後聲嶼會自動繼續開啟。請不要關閉電腦或強制結束程式。', 'Elitesand Pro continues starting when this is done. Please do not shut down the computer or force-quit the app.', '完了すると Elitesand Pro の起動が自動で続きます。パソコンの電源を切ったり、アプリを強制終了したりしないでください。', '완료되면 Elitesand Pro가 자동으로 계속 열립니다. 컴퓨터를 끄거나 앱을 강제 종료하지 마세요.', '完成后聲嶼会自动继续打开。请不要关闭电脑或强制结束程序。'],
  'component.separation': ['AI 伴奏製作', 'AI instrumental creation', 'AI 伴奏作成', 'AI 반주 제작', 'AI 伴奏制作'],
  'component.align': ['精準對時（中文歌）', 'Precise sync (Chinese songs)', '精密同期（中国語の曲）', '정밀 싱크(중국어 노래)', '精准对时（中文歌）'],
  'component.section': ['歌曲段落分析', 'Song section analysis', '曲のセクション分析', '곡 구간 분석', '歌曲段落分析'],
  stalled: ['已經一段時間沒有進度，硬碟可能沒有回應。', 'No progress for a while; the drive may not be responding.', 'しばらく進んでいません。ドライブが応答していない可能性があります。', '한동안 진행되지 않았습니다. 드라이브가 응답하지 않을 수 있습니다.', '已经一段时间没有进度，硬盘可能没有响应。'],
  stop: ['停止並保留原本的位置', 'Stop and keep the current location', '中止して元の場所のまま使う', '중지하고 원래 위치 유지', '停止并保留原本的位置'],
  stopping: ['正在停止…', 'Stopping…', '中止しています…', '중지하는 중…', '正在停止…'],
  itemsLine: ['相關元件：{items}', 'Affected: {items}', '対象：{items}', '해당 항목: {items}', '相关组件：{items}'],
  'artefact.ai-runtime': ['AI 伴奏製作的執行環境', 'AI instrumental runtime', 'AI 伴奏作成の実行環境', 'AI 반주 제작 실행 환경', 'AI 伴奏制作的运行环境'],
  'artefact.ai-models/primary': ['AI 伴奏製作的主要模型', 'AI instrumental main model', 'AI 伴奏作成のメインモデル', 'AI 반주 제작 기본 모델', 'AI 伴奏制作的主要模型'],
  'artefact.ai-models/webgpu': ['AI 伴奏製作的 WebGPU 模型', 'AI instrumental WebGPU model', 'AI 伴奏作成の WebGPU モデル', 'AI 반주 제작 WebGPU 모델', 'AI 伴奏制作的 WebGPU 模型'],
  'artefact.align-runtime': ['精準對時（中文歌）', 'Precise sync (Chinese songs)', '精密同期（中国語の曲）', '정밀 싱크(중국어 노래)', '精准对时（中文歌）'],
  'artefact.section-runtime': ['歌曲段落分析', 'Song section analysis', '曲のセクション分析', '곡 구간 분석', '歌曲段落分析'],
  'artefact.ai-runtime/practice-pitch': ['練唱的音高元件', 'practice pitch add-on', '練習用の音程コンポーネント', '연습용 음높이 구성 요소', '练唱的音高组件'],
  'artefact.other': ['AI 伴奏製作的其他模型檔', 'other AI instrumental model files', 'AI 伴奏作成のその他のモデルファイル', 'AI 반주 제작 기타 모델 파일', 'AI 伴奏制作的其他模型文件'],
  pickerTitle: ['選擇要放 AI 元件的位置', 'Choose where to keep the AI components', 'AI コンポーネントの保存場所を選択', 'AI 구성 요소를 둘 위치 선택', '选择要放 AI 组件的位置'],
};

const ERRORS = {
  STALE: ['位置在排定之後變了，這項操作沒有執行。請重新操作一次。', 'The location changed after this was scheduled, so nothing was done. Please try again.', '予約後に保存場所が変わったため、実行しませんでした。もう一度操作してください。', '예약 후 위치가 바뀌어 실행하지 않았습니다. 다시 시도해 주세요.', '位置在排定之后变了，这项操作没有执行。请重新操作一次。'],
  BACKUP_PENDING: ['還有另一份副本沒有處理。請先切回原位置或刪除其中一份，再進行這項操作。', 'There is still a second copy. Switch back or delete one of the copies first.', 'もう一つのコピーが残っています。先に元の場所に戻すか、どちらかのコピーを削除してください。', '다른 사본이 아직 남아 있습니다. 먼저 원래 위치로 되돌리거나 사본 하나를 삭제하세요.', '还有另一份副本没有处理。请先切回原位置或删除其中一份，再进行这项操作。'],
  LOCATION_INSIDE_APP: ['不能選在聲嶼的安裝資料夾或資料資料夾裡面，請選其他位置。', 'This folder is inside Elitesand Pro\'s own folders. Choose another location.', 'Elitesand Pro のインストール先やデータフォルダーの中は選べません。別の場所を選んでください。', 'Elitesand Pro 설치 폴더나 데이터 폴더 안은 선택할 수 없습니다. 다른 위치를 선택하세요.', '不能选在聲嶼的安装文件夹或数据文件夹里面，请选其他位置。'],
  SPACE_UNKNOWN: ['無法確認目標硬碟的可用空間，沒有搬移。', 'Couldn\'t check the free space on the destination drive, so nothing was moved.', '移動先の空き容量を確認できなかったため、移動しませんでした。', '대상 드라이브의 여유 공간을 확인할 수 없어 이동하지 않았습니다.', '无法确认目标硬盘的可用空间，没有搬移。'],
  DISK_FULL: ['目標硬碟空間不夠，沒有搬移。請清出空間後再試一次。', 'Not enough space on the destination drive, so nothing was moved. Free up space and try again.', '移動先の空き容量が足りないため、移動しませんでした。空きを作ってからもう一度お試しください。', '대상 드라이브 공간이 부족해 이동하지 않았습니다. 공간을 확보한 뒤 다시 시도하세요.', '目标硬盘空间不够，没有搬移。请清出空间后再试一次。'],
  COPY_MISMATCH: ['複製後的檔案和原本的不一致，已停止。原本的元件沒有動，照常可用。', 'The copied files didn\'t match the originals, so the move stopped. The original components are untouched.', 'コピーしたファイルが元と一致しなかったため中止しました。元のコンポーネントはそのまま使えます。', '복사한 파일이 원본과 일치하지 않아 중단했습니다. 원래 구성 요소는 그대로 사용할 수 있습니다.', '复制后的文件和原本的不一致，已停止。原本的组件没有动，照常可用。'],
  NOT_PRIVATE: ['這個資料夾的權限可能被其他帳號改過，為了安全沒有使用它。', 'This folder\'s permissions may have been changed by another account, so it was not used.', 'このフォルダーのアクセス権が他のアカウントに変更された可能性があるため、安全のため使用しませんでした。', '이 폴더의 권한이 다른 계정에 의해 변경되었을 수 있어 안전을 위해 사용하지 않았습니다.', '这个文件夹的权限可能被其他账户改过，为了安全没有使用它。'],
  CHECK_FAILED: ['暫時無法確認資料夾是否安全（檢查逾時或被防毒軟體擋下），這次沒有執行。', 'Couldn\'t confirm the folder is safe right now (the check timed out or was blocked by antivirus), so nothing was done.', 'フォルダーの安全確認が一時的にできませんでした（タイムアウト、またはウイルス対策ソフトによるブロック）。今回は実行していません。', '폴더의 안전 여부를 지금 확인할 수 없어(시간 초과 또는 백신 프로그램 차단) 실행하지 않았습니다.', '暂时无法确认文件夹是否安全（检查超时或被杀毒软件拦截），这次没有执行。'],
  MISSING: ['找不到資料夾。如果放在外接硬碟，請確認已經接上。', 'The folder couldn\'t be found. If it is on an external drive, make sure it is connected.', 'フォルダーが見つかりません。外付けドライブの場合は接続されているか確認してください。', '폴더를 찾을 수 없습니다. 외장 드라이브라면 연결되어 있는지 확인하세요.', '找不到文件夹。如果放在外接硬盘，请确认已经接上。'],
  LINKED: ['資料夾裡有指向其他位置的連結，為了安全沒有處理。', 'The folder contains links that point elsewhere, so it was left alone for safety.', 'フォルダー内に別の場所を指すリンクがあるため、安全のため処理しませんでした。', '폴더 안에 다른 위치를 가리키는 링크가 있어 안전을 위해 처리하지 않았습니다.', '文件夹里有指向其他位置的链接，为了安全没有处理。'],
  BACKUP_DIFFERS: ['兩份副本的內容已經不一樣（可能之後更新過元件），所以沒有刪除舊副本。可以改用「保留使用中的這份」。', 'The two copies no longer match (the components were probably updated since), so the old copy was not deleted. You can use "Keep the copy in use" instead.', '2 つのコピーの内容が一致しなくなったため（その後コンポーネントが更新された可能性があります）、古いコピーは削除しませんでした。「使用中のコピーを残す」を使えます。', '두 사본의 내용이 더 이상 같지 않아(이후 구성 요소가 업데이트되었을 수 있음) 이전 사본을 삭제하지 않았습니다. "사용 중인 사본 유지"를 사용할 수 있습니다.', '两份副本的内容已经不一样（可能之后更新过组件），所以没有删除旧副本。可以改用“保留使用中的这份”。'],
  INVALID_BACKUP: ['另一份副本的紀錄不正確，沒有執行。', 'The record of the other copy is invalid, so nothing was done.', 'もう一つのコピーの記録が正しくないため、実行しませんでした。', '다른 사본의 기록이 올바르지 않아 실행하지 않았습니다.', '另一份副本的记录不正确，没有执行。'],
  KEEP_CHANGED: ['使用中的這份在檢查之後又有變動，為了安全沒有刪除另一份。請再操作一次。', 'The copy in use changed after it was checked, so the other copy was not deleted. Please try again.', '確認後に使用中のコピーが変更されたため、もう一つのコピーは削除しませんでした。もう一度操作してください。', '확인 후 사용 중인 사본이 바뀌어 다른 사본을 삭제하지 않았습니다. 다시 시도하세요.', '使用中的这份在检查之后又有变动，为了安全没有删除另一份。请再操作一次。'],
  KEEP_INCOMPLETE: ['有些元件只在另一份裡，刪掉另一份就會完全失去它們，所以沒有刪除。可以先切回另一份，或在這裡重新下載後再刪除。', 'Some components exist only in the other copy and would be lost, so nothing was deleted. Switch back to the other copy, or download them again here first.', '一部のコンポーネントはもう一つのコピーにしかなく、削除すると失われるため削除しませんでした。もう一つのコピーに戻すか、先にここで再ダウンロードしてください。', '일부 구성 요소는 다른 사본에만 있어 삭제하면 사라지므로 삭제하지 않았습니다. 다른 사본으로 되돌리거나 먼저 여기에서 다시 다운로드하세요.', '有些组件只在另一份里，删掉另一份就会完全失去它们，所以没有删除。可以先切回另一份，或在这里重新下载后再删除。'],
  OTHER_INCOMPLETE: ['另一份 AI 元件不完整（可能上次刪除時被中斷），不能切回。可以把它刪除。', 'The other copy is incomplete (perhaps an earlier deletion was interrupted), so you can\'t switch back to it. You can delete it.', 'もう一つのコピーは不完全なため（前回の削除が中断された可能性があります）、戻せません。削除できます。', '다른 사본이 불완전해(이전 삭제가 중단되었을 수 있음) 되돌릴 수 없습니다. 삭제할 수 있습니다.', '另一份 AI 组件不完整（可能上次删除时被中断），不能切回。可以把它删除。'],
  BACKUP_MISSING: ['找不到另一份 AI 元件。', 'The other copy of the AI components can\'t be found.', 'もう一つの AI コンポーネントのコピーが見つかりません。', '다른 AI 구성 요소 사본을 찾을 수 없습니다.', '找不到另一份 AI 组件。'],
  STOPPED: ['已停止，AI 元件仍使用原本的位置。沒完成的複製檔會列在設定裡，可以清除。', 'Stopped. The AI components stay at their current location. The unfinished copy is listed in Settings, where you can clean it up.', '中止しました。AI コンポーネントは元の場所のまま使います。未完了のコピーは設定に表示され、削除できます。', '중지했습니다. AI 구성 요소는 원래 위치를 계속 사용합니다. 완료되지 않은 복사본은 설정에 표시되며 정리할 수 있습니다.', '已停止，AI 组件仍使用原本的位置。没完成的复制文件会列在设置里，可以清除。'],
  ALREADY_PENDING: ['已經有一項排定的操作。請先取消它，再做新的操作。', 'Something is already scheduled. Cancel it first.', 'すでに予約された操作があります。先に取り消してください。', '이미 예약된 작업이 있습니다. 먼저 취소하세요.', '已经有一项排定的操作。请先取消它，再做新的操作。'],
  INVALID: ['這項操作無法執行。', 'This operation can\'t be done.', 'この操作は実行できません。', '이 작업은 실행할 수 없습니다.', '这项操作无法执行。'],
  ACCESS: ['沒有權限讀寫這個位置，或檔案正被其他程式使用。', 'No permission to read or write this location, or a file is in use by another program.', 'この場所を読み書きする権限がないか、ファイルが他のプログラムで使用中です。', '이 위치를 읽거나 쓸 권한이 없거나 파일을 다른 프로그램이 사용 중입니다.', '没有权限读写这个位置，或文件正被其他程序使用。'],
  IO: ['讀寫硬碟時發生錯誤。', 'A drive read or write error occurred.', 'ドライブの読み書き中にエラーが発生しました。', '드라이브를 읽고 쓰는 중 오류가 발생했습니다.', '读写硬盘时发生错误。'],
};

function resolveLocale(locale) {
  const value = String(locale || '');
  if (/^zh-(CN|Hans|SG)/i.test(value)) return 'zh-CN';
  if (/^zh/i.test(value)) return 'zh-TW';
  if (/^ja/i.test(value)) return 'ja';
  if (/^ko/i.test(value)) return 'ko';
  return 'en';
}

function createCatalog(locale) {
  const index = LOCALES.indexOf(resolveLocale(locale));
  const capital = (s) => (index === 1 && s ? s[0].toUpperCase() + s.slice(1) : s);
  const t = (key, vars = {}) => {
    let text = (TEXT[key] || [key])[index] ?? TEXT[key][0];
    for (const [name, value] of Object.entries(vars)) text = text.split(`{${name}}`).join(String(value));
    return text;
  };
  const error = (code) => (ERRORS[code] || ERRORS.IO)[index];
  // Wording for the confirmation before a queued operation runs. The live
  // record only strengthens the warning; it never blocks.
  function question(operation, { live = false } = {}) {
    const action = operation.action;
    const verb = t(`verb.${action}`);
    const vars = { verb, Verb: capital(verb), component: operation.group ? t(`component.${operation.group}`) : '' };
    const target = operation.parent || operation.backup || '';
    const lines = [];
    if (live) lines.push(t('liveFirst', vars));
    lines.push(t('detail', vars));
    if (target) lines.push(t('target', { path: target }));
    lines.push(t('laterNote'));
    return {
      title: t(`title.${action}`), message: t(`question.${action}`, vars), detail: lines.join('\n\n'),
      buttons: [t('later'), t(`run.${action}`)], defaultId: 0, cancelId: 0,
    };
  }
  const artefactLabel = (key) => (TEXT[`artefact.${key}`] ? t(`artefact.${key}`) : t('artefact.other'));
  function failure(result) {
    const verb = t(`verb.${result.action}`);
    return {
      title: t(`title.${result.action}`), message: t('failed', { Verb: capital(verb) }),
      detail: [error(result.code), Array.isArray(result.items) && result.items.length ? t('itemsLine', { items: result.items.map(artefactLabel).join(['、', ', ', '、', ', ', '、'][index]) }) : '', result.detail ? t('target', { path: result.detail }) : '', t('failedNote')].filter(Boolean).join('\n\n'),
      buttons: [t('continue')],
    };
  }
  return { locale: LOCALES[index], t, error, question, failure, artefactLabel };
}

module.exports = { createCatalog, resolveLocale, TEXT, ERRORS, LOCALES };
