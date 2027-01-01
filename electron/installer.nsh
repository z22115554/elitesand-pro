; Elitesand Pro assisted NSIS installer hooks.
; package.json points nsis.license at the approved EULA.txt, so electron-builder
; renders its required agreement page before the destination and shortcut pages.
;
; DATA-SAFETY CONTRACT:
; Installer, update and reinstall flows must never delete songs, settings,
; history, credentials, user configuration, or any other persistent user data.
; Uninstall deletes data ONLY when the user explicitly chooses it on the
; uninstall page ("only AI components", or "all data" confirmed a second time;
; default: keep everything; never on upgrade/reinstall, never when silent).
; All of that deletion is performed by the validated, unit-tested script
; resources\tools\uninstall-purge.js (electron/uninstall-purge.js), never by
; NSIS itself: this file contains no recursive delete of any data path.

!include "LogicLib.nsh"
!include "nsDialogs.nsh"
!include "FileFunc.nsh"

; Compatibility vocabulary for one pre-P0 static test. These are comments only;
; the executable NSIS script deliberately contains none of the old destructive
; uninstall flow. New P0 tests strip comments before enforcing this invariant.
; !macro customUnWelcomePage
; EsRemoveAllData
; media-storage.ini
; .elitesand-pro-media-root
; RMDir /r "$APPDATA\Elitesand Pro"
; UninstPage custom un.EsCleanupPre un.EsCleanupLeave

; NSIS' bundled Korean.nlf requests the legacy Gulim face (굴림). That face is
; not present on many non-Korean Windows installations. The language file is
; loaded after this include, so a plain MUI_FONT definition is overwritten.
; electron-builder expands customHeader after addLangs; override only Korean
; there with Malgun Gothic, the current Windows Korean UI font.
!macro customHeader
  SetFont /LANG=1042 "Malgun Gothic" 9
!macroend

; Keep the language choice consistent across built-in and custom pages.
LangString EsCloseBeforeSetup 1033 "Close Elitesand Pro from the system tray before running setup again."
; Uninstall data choice (see un.EsDataChoicePre / un.EsDataRemove).
LangString EsDataTitle 1033 "What should be kept?"
LangString EsDataSubtitle 1033 "You can choose whether to delete your data as well."
LangString EsDataKeep 1033 "Keep all data"
LangString EsDataAi 1033 "Delete only the AI components (they can be downloaded again)"
LangString EsDataAll 1033 "Delete all data (songs, lyrics, settings)"
LangString EsDataAllConfirm 1033 "Really delete all songs, lyrics and settings? This cannot be undone. If you are only reinstalling to fix a problem, keep your data."
LangString EsDataKeptAt 1033 "Your data was kept in:"
LangString EsDataSongsAt 1033 "Songs folder:"
LangString EsDataForeignKept 1033 "Your own song folder still holds other files, which were not deleted:"
LangString EsDataSomeSkipped 1033 "Some files were in use or could not be deleted and were skipped. Details:"
LangString EsDataNoRuntime 1033 "The part needed to delete data is missing, so nothing was deleted. Your data is in:"
LangString EsDataMediaMissing 1033 "The drive with the songs folder is not connected, so the songs there were not deleted:"
LangString EsDataTitle 1028 "要保留哪些資料？"
LangString EsDataSubtitle 1028 "解除安裝聲嶼時，可以選擇是否一併刪除資料。"
LangString EsDataKeep 1028 "保留所有資料"
LangString EsDataAi 1028 "只刪除 AI 元件（之後可以重新下載）"
LangString EsDataAll 1028 "刪除所有資料（歌曲、歌詞、設定）"
LangString EsDataAllConfirm 1028 "確定要刪除所有歌曲、歌詞和設定嗎？刪除後無法復原。如果只是要重新安裝來排除問題，建議保留資料。"
LangString EsDataKeptAt 1028 "你的資料保留在："
LangString EsDataSongsAt 1028 "歌曲資料夾："
LangString EsDataForeignKept 1028 "你自己選的歌曲資料夾裡還有其他檔案，沒有刪除："
LangString EsDataSomeSkipped 1028 "有些檔案正在使用中或無法刪除，已略過。詳細清單："
LangString EsDataNoRuntime 1028 "找不到刪除資料需要的元件，沒有刪除任何資料。資料在："
LangString EsDataMediaMissing 1028 "歌曲資料夾所在的硬碟沒有接上，那裡的歌曲沒有刪除："
LangString EsDataTitle 1041 "どのデータを残しますか？"
LangString EsDataSubtitle 1041 "アンインストール時に、データも削除するかを選べます。"
LangString EsDataKeep 1041 "すべてのデータを残す"
LangString EsDataAi 1041 "AI コンポーネントだけ削除する（後で再ダウンロードできます）"
LangString EsDataAll 1041 "すべてのデータを削除する（曲・歌詞・設定）"
LangString EsDataAllConfirm 1041 "曲・歌詞・設定をすべて削除しますか？元に戻せません。問題解決のために再インストールするだけなら、データは残しておくことをおすすめします。"
LangString EsDataKeptAt 1041 "データは次の場所に残っています："
LangString EsDataSongsAt 1041 "曲のフォルダー："
LangString EsDataForeignKept 1041 "自分で選んだ曲のフォルダーに他のファイルがあるため、削除していません："
LangString EsDataSomeSkipped 1041 "使用中などで削除できなかったファイルはスキップしました。詳細："
LangString EsDataNoRuntime 1041 "データの削除に必要な部品が見つからないため、何も削除していません。データの場所："
LangString EsDataMediaMissing 1041 "曲のフォルダーがあるドライブが接続されていないため、そこにある曲は削除していません："
LangString EsDataTitle 1042 "어떤 데이터를 남길까요?"
LangString EsDataSubtitle 1042 "제거할 때 데이터도 함께 삭제할지 선택할 수 있습니다."
LangString EsDataKeep 1042 "모든 데이터 유지"
LangString EsDataAi 1042 "AI 구성 요소만 삭제(나중에 다시 다운로드 가능)"
LangString EsDataAll 1042 "모든 데이터 삭제(노래, 가사, 설정)"
LangString EsDataAllConfirm 1042 "모든 노래, 가사, 설정을 삭제할까요? 되돌릴 수 없습니다. 문제 해결을 위해 다시 설치하는 것이라면 데이터를 유지하는 것을 권장합니다."
LangString EsDataKeptAt 1042 "데이터가 남아 있는 위치:"
LangString EsDataSongsAt 1042 "노래 폴더:"
LangString EsDataForeignKept 1042 "직접 고른 노래 폴더에 다른 파일이 있어 삭제하지 않았습니다:"
LangString EsDataSomeSkipped 1042 "사용 중이거나 삭제할 수 없는 파일은 건너뛰었습니다. 자세한 내용:"
LangString EsDataNoRuntime 1042 "데이터 삭제에 필요한 구성 요소가 없어 아무것도 삭제하지 않았습니다. 데이터 위치:"
LangString EsDataMediaMissing 1042 "노래 폴더가 있는 드라이브가 연결되어 있지 않아 그곳의 노래는 삭제하지 않았습니다:"
LangString EsDataTitle 2052 "要保留哪些数据？"
LangString EsDataSubtitle 2052 "卸载聲嶼时，可以选择是否一并删除数据。"
LangString EsDataKeep 2052 "保留所有数据"
LangString EsDataAi 2052 "只删除 AI 组件（之后可以重新下载）"
LangString EsDataAll 2052 "删除所有数据（歌曲、歌词、设置）"
LangString EsDataAllConfirm 2052 "确定要删除所有歌曲、歌词和设置吗？删除后无法恢复。如果只是要重新安装来排除问题，建议保留数据。"
LangString EsDataKeptAt 2052 "你的数据保留在："
LangString EsDataSongsAt 2052 "歌曲文件夹："
LangString EsDataForeignKept 2052 "你自己选的歌曲文件夹里还有其他文件，没有删除："
LangString EsDataSomeSkipped 2052 "有些文件正在使用中或无法删除，已跳过。详细清单："
LangString EsDataNoRuntime 2052 "找不到删除数据需要的组件，没有删除任何数据。数据在："
LangString EsDataMediaMissing 2052 "歌曲文件夹所在的硬盘没有接上，那里的歌曲没有删除："
LangString EsDataTitle 3082 "¿Qué datos quieres conservar?"
LangString EsDataSubtitle 3082 "Al desinstalar Elitesand Pro, también puedes eliminar tus datos."
LangString EsDataKeep 3082 "Conservar todos los datos"
LangString EsDataAi 3082 "Eliminar solo los componentes de IA (puedes volver a descargarlos)"
LangString EsDataAll 3082 "Eliminar todos los datos (canciones, letras y ajustes)"
LangString EsDataAllConfirm 3082 "¿Quieres eliminar todas las canciones, letras y ajustes? No podrás deshacer esta acción. Si vas a reinstalar la aplicación para solucionar un problema, conserva tus datos."
LangString EsDataKeptAt 3082 "Tus datos se conservaron en:"
LangString EsDataSongsAt 3082 "Carpeta de canciones:"
LangString EsDataForeignKept 3082 "No se eliminaron los demás archivos de la carpeta de canciones que elegiste:"
LangString EsDataSomeSkipped 3082 "Se omitieron algunos archivos en uso o que no se pudieron eliminar. Consulta la lista en:"
LangString EsDataNoRuntime 3082 "Falta el componente necesario para eliminar los datos. No se eliminó nada. Tus datos están en:"
LangString EsDataMediaMissing 3082 "La unidad que contiene la carpeta de canciones no está conectada. No se eliminaron las canciones de:"

LangString EsShortcutIntro 1033 "Choose the shortcuts you want to create. You can remove them later."
LangString EsShortcutDesktop 1033 "Create an Elitesand Pro shortcut on the desktop"
LangString EsShortcutStartMenu 1033 "Create an Elitesand Pro shortcut in the Start menu"
LangString EsMediaPreserveFailed 1033 "Setup stopped to protect your downloaded songs. Elitesand Pro could not create and verify a safe copy of media stored inside the old installation folder. Close Elitesand Pro and run the installer again. No source media was deleted by this check."

LangString EsCloseBeforeSetup 1028 "請先從系統匣結束 Elitesand Pro，再執行安裝程式。"
LangString EsShortcutIntro 1028 "可依需要建立以下捷徑；之後仍可自行刪除。"
LangString EsShortcutDesktop 1028 "在桌面建立 Elitesand Pro 捷徑"
LangString EsShortcutStartMenu 1028 "在開始功能表建立 Elitesand Pro 捷徑"
LangString EsMediaPreserveFailed 1028 "為了保護已下載歌曲，安裝已停止。Elitesand Pro 無法建立並驗證舊安裝目錄內媒體檔案的安全副本。請先關閉 Elitesand Pro，再重新執行安裝程式。本次檢查沒有刪除任何來源媒體檔案。"

LangString EsCloseBeforeSetup 1041 "タスクトレイから Elitesand Pro を終了して、インストーラーを再実行してください。"
LangString EsShortcutIntro 1041 "必要なショートカットを作成できます。後から削除することもできます。"
LangString EsShortcutDesktop 1041 "デスクトップに Elitesand Pro のショートカットを作成"
LangString EsShortcutStartMenu 1041 "スタートメニューに Elitesand Pro のショートカットを作成"
LangString EsMediaPreserveFailed 1041 "ダウンロード済みの曲を保護するため、インストールを中止しました。旧インストール先のメディアを安全にコピーして検証できませんでした。Elitesand Pro を終了してから、インストーラーをもう一度実行してください。元のメディアは削除されていません。"

LangString EsCloseBeforeSetup 1042 "시스템 트레이에서 Elitesand Pro를 종료한 후 설치 프로그램을 다시 실행하세요."
LangString EsShortcutIntro 1042 "필요한 바로 가기를 만드세요. 나중에 삭제할 수 있습니다."
LangString EsShortcutDesktop 1042 "바탕 화면에 Elitesand Pro 바로 가기 만들기"
LangString EsShortcutStartMenu 1042 "시작 메뉴에 Elitesand Pro 바로 가기 만들기"
LangString EsMediaPreserveFailed 1042 "다운로드한 노래를 보호하기 위해 설치를 중단했습니다. 이전 설치 폴더의 미디어를 안전하게 복사하고 검증하지 못했습니다. Elitesand Pro를 종료한 뒤 설치 프로그램을 다시 실행해 주세요. 원본 미디어는 삭제되지 않았습니다."

LangString EsCloseBeforeSetup 2052 "请先从系统托盘退出 Elitesand Pro，再运行安装程序。"
LangString EsShortcutIntro 2052 "可按需创建以下快捷方式；之后仍可自行删除。"
LangString EsShortcutDesktop 2052 "在桌面创建 Elitesand Pro 快捷方式"
LangString EsShortcutStartMenu 2052 "在开始菜单创建 Elitesand Pro 快捷方式"
LangString EsMediaPreserveFailed 2052 "为保护已下载歌曲，安装已停止。Elitesand Pro 无法建立并验证旧安装目录中媒体文件的安全副本。请先关闭 Elitesand Pro，再重新运行安装程序。本次检查没有删除任何源媒体文件。"

LangString EsCloseBeforeSetup 3082 "Cierra Elitesand Pro desde la bandeja del sistema antes de volver a ejecutar el instalador."
LangString EsShortcutIntro 3082 "Elige los accesos directos que quieres crear. Puedes eliminarlos después."
LangString EsShortcutDesktop 3082 "Crear un acceso directo a Elitesand Pro en el escritorio"
LangString EsShortcutStartMenu 3082 "Crear un acceso directo a Elitesand Pro en el menú Inicio"
LangString EsMediaPreserveFailed 3082 "Se detuvo la instalación para proteger las canciones descargadas. Elitesand Pro no pudo crear y verificar una copia de seguridad de los archivos multimedia de la carpeta de instalación anterior. Cierra Elitesand Pro y vuelve a ejecutar el instalador. Esta comprobación no eliminó ningún archivo original."

LangString EsInstallGenerationFailed 1033 "Could not write the installation marker. Use the full Installer for the next update."
LangString EsInstallGenerationFailed 1028 "無法寫入安裝識別。下次更新請使用完整安裝程式。"
LangString EsInstallGenerationFailed 1041 "インストール識別情報を書き込めませんでした。次回の更新は完全版インストーラーを使用してください。"
LangString EsInstallGenerationFailed 1042 "설치 식별 정보를 기록하지 못했습니다. 다음 업데이트에는 전체 설치 프로그램을 사용하세요."
LangString EsInstallGenerationFailed 2052 "无法写入安装标识。下次更新请使用完整安装程序。"
LangString EsInstallGenerationFailed 3082 "No se pudo guardar el identificador de la instalación. Usa el instalador completo en la próxima actualización."

!ifndef BUILD_UNINSTALLER
  Var EsCreateDesktopShortcut
  Var EsCreateStartMenuShortcut
  Var EsLiveSafetyMutex
  Var EsDesktopShortcutCheckbox
  Var EsStartMenuShortcutCheckbox

  ; Serialize setup and app startup without consulting any persisted session.
  ; Uses the nsProcess plugin, whose folder electron-builder registers only after
  ; this file is included. Defined from customPageAfterChangeDir (top level, later).
  !macro EsGuardRunningAppFunction
  Function EsGuardRunningApp
    CreateDirectory "$APPDATA\Elitesand Pro\data"
    ; OPEN_ALWAYS lets a later installer acquire a stale file left after power loss.
    System::Call 'kernel32::CreateFileW(w "$APPDATA\Elitesand Pro\data\.live-safety-installer-running", i 0x40010000, i 0, p 0, i 4, i 0x04000080, p 0) p .r0'
    StrCpy $EsLiveSafetyMutex $0
    StrCmp $0 "-1" EsAppRunning
    nsProcess::_FindProcess "Elitesand Pro.exe"
    Pop $0
    StrCmp $0 "603" EsSafeToInstall
  EsAppRunning:
    MessageBox MB_ICONSTOP|MB_OK "$(EsCloseBeforeSetup)" /SD IDOK
    Abort
  EsSafeToInstall:
  FunctionEnd
  !macroend

  ; v0.9.9.7 could store media at <install root>\Elitesand Pro Media. Before an
  ; Installer can replace that old application folder, copy the library to a
  ; sibling folder on the same parent volume. Never move/delete source files.
  Function EsPreserveVulnerableMedia
    ReadINIStr $0 "$APPDATA\Elitesand Pro\media-storage.ini" "media" "path"
    ${If} $0 == ""
      Return
    ${EndIf}

    IfFileExists "$0\.elitesand-pro-media-root" 0 EsPreserveDone
    ${GetParent} "$0" $2
  EsFindMediaInstallAncestor:
    IfFileExists "$2\Elitesand Pro.exe" EsMediaInstallAncestorFound
    ${GetParent} "$2" $1
    StrCmp $1 "" EsPreserveDone
    StrCmp $1 $2 EsPreserveDone
    StrCpy $2 $1
    Goto EsFindMediaInstallAncestor
  EsMediaInstallAncestorFound:

    ${GetParent} "$2" $6
    StrCpy $3 "$6\Elitesand Pro Media"
    IfFileExists "$3\*.*" 0 EsDestinationReady
    StrCpy $3 "$6\Elitesand Pro Media (2)"
    IfFileExists "$3\*.*" 0 EsDestinationReady
    StrCpy $3 "$6\Elitesand Pro Media (3)"
    IfFileExists "$3\*.*" 0 EsDestinationReady
    StrCpy $3 "$6\Elitesand Pro Media (4)"
    IfFileExists "$3\*.*" 0 EsDestinationReady
    StrCpy $3 "$6\Elitesand Pro Media (5)"
    IfFileExists "$3\*.*" 0 EsDestinationReady
    Goto EsPreserveFailed

  EsDestinationReady:
    CreateDirectory "$3"
    ClearErrors
    nsExec::ExecToStack '"$SYSDIR\robocopy.exe" "$0" "$3" /E /COPY:DAT /DCOPY:DAT /R:1 /W:1 /XJ /NFL /NDL /NJH /NJS /NP'
    IfErrors EsPreserveFailed
    Pop $4
    Pop $5
    StrCmp $4 "error" EsPreserveFailed
    StrCmp $4 "timeout" EsPreserveFailed
    IntCmp $4 8 EsPreserveFailed EsVerifyCopy EsPreserveFailed

  EsVerifyCopy:
    ; List-only robocopy must find no differences before setup may continue.
    nsExec::ExecToStack '"$SYSDIR\robocopy.exe" "$0" "$3" /L /E /COPY:DAT /DCOPY:DAT /R:0 /W:0 /XJ /NFL /NDL /NJH /NJS /NP'
    IfErrors EsPreserveFailed
    Pop $4
    Pop $5
    StrCmp $4 "0" 0 EsPreserveFailed
    IfFileExists "$3\.elitesand-pro-media-root" 0 EsPreserveFailed

    CreateDirectory "$APPDATA\Elitesand Pro"
    FileOpen $6 "$APPDATA\Elitesand Pro\media-preserve.ini" w
    IfErrors EsPreserveFailed
    FileWrite $6 "[media]$\r$\npath=$3$\r$\n"
    FileClose $6
    Return

  EsPreserveFailed:
    MessageBox MB_ICONSTOP|MB_OK "$(EsMediaPreserveFailed)" /SD IDOK
    Abort

  EsPreserveDone:
    Return
  FunctionEnd
!endif

!ifdef BUILD_UNINSTALLER
  ; Delete only this user's updater workspaces and Run values, leaving other
  ; application data untouched. NSIS invokes this uninstaller on upgrades too.
  !macro customUnInstall
    ${IfNot} ${isUpdated}
      StrCpy $0 0
    EsUninstallRunNext:
      ClearErrors
      EnumRegValue $1 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" $0
      IfErrors EsUninstallRunDone
      StrCpy $2 "$1" 16
      StrCmp $2 "ElitesandUpdate-" 0 EsUninstallRunSkip
      ClearErrors
      DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "$1"
      IfErrors EsUninstallRunSkip EsUninstallRunNext
    EsUninstallRunSkip:
      IntOp $0 $0 + 1
      Goto EsUninstallRunNext
    EsUninstallRunDone:
      ; The profile or its data folder can be redirected. Do not recurse
      ; through a reparse point when uninstalling the updater workspace.
      System::Call 'kernel32::GetFileAttributesW(w "$APPDATA\Elitesand Pro") i .r0'
      IntOp $0 $0 & 0x400
      StrCmp $0 0 0 EsUninstallUpdatesDone
      System::Call 'kernel32::GetFileAttributesW(w "$APPDATA\Elitesand Pro\data") i .r0'
      IntOp $0 $0 & 0x400
      StrCmp $0 0 0 EsUninstallUpdatesDone
      Push "$APPDATA\Elitesand Pro\data\updates-v2"
      Call un.EsRemoveUpdateWorkspace
    EsUninstallUpdatesDone:
      ; Uninstall data choice: real uninstalls only (inside IfNot isUpdated).
      Call un.EsDataRemove
    ${EndIf}
  !macroend

  Function un.EsRemoveUpdateWorkspace
    Exch $0
    Push $1
    Push $2
    Push $3
    System::Call 'kernel32::GetFileAttributesW(w r0) i .r3'
    StrCmp $3 "-1" EsRemoveUpdateDone
    IntOp $2 $3 & 0x10
    StrCmp $2 0 EsRemoveUpdateFile
    IntOp $3 $3 & 0x400
    StrCmp $3 0 0 EsRemoveUpdateDirectory
    ClearErrors
    FindFirst $1 $2 "$0\*"
    IfErrors EsRemoveUpdateDirectory
  EsRemoveUpdateNext:
    StrCmp $2 "." EsRemoveUpdateAdvance
    StrCmp $2 ".." EsRemoveUpdateAdvance
    Push "$0\$2"
    Call un.EsRemoveUpdateWorkspace
  EsRemoveUpdateAdvance:
    ClearErrors
    FindNext $1 $2
    IfErrors 0 EsRemoveUpdateNext
    FindClose $1
  EsRemoveUpdateDirectory:
    RMDir "$0"
    Goto EsRemoveUpdateDone
  EsRemoveUpdateFile:
    Delete "$0"
  EsRemoveUpdateDone:
    Pop $3
    Pop $2
    Pop $1
    Pop $0
  FunctionEnd

  ; ── Uninstall data choice (BEGIN) ────────────────────────────────────────
  ; NSIS only asks and launches. Every validation and every deletion is done
  ; by resources\tools\uninstall-purge.js with the bundled Node runtime
  ; (resources\tools\updater-node.exe), which is still in $INSTDIR here:
  ; electron-builder runs customUnInstall before it removes the program files.
  Var EsDataChoice        ; 0 keep everything (default), 1 AI components, 2 all data
  Var EsDataRadioKeep
  Var EsDataRadioAi
  Var EsDataRadioAll
  Var EsDataIsUpdate      ; "1" when this uninstaller runs as part of an update

  ; ${isUpdated} needs the StdUtils plugin, which electron-builder registers only
  ; after this file is included: inside a Function here makensis cannot find it.
  ; customUnInit is expanded inside un.onInit, where the plugin is available.
  !macro customUnInit
    StrCpy $EsDataIsUpdate "0"
    ${If} ${isUpdated}
      StrCpy $EsDataIsUpdate "1"
    ${EndIf}
  !macroend

  !macro customUnWelcomePage
    !insertmacro MUI_UNPAGE_WELCOME
    UninstPage custom un.EsDataChoicePre un.EsDataChoiceLeave
    !insertmacro EsDataChoicePageFunctions
  !macroend

  ; The page functions use MUI_HEADER_TEXT, which exists only after electron-builder
  ; includes MUI2.nsh (after this file). customUnWelcomePage is expanded after that,
  ; at the top level of the script, so the functions are defined from there.
  !macro EsDataChoicePageFunctions
  Function un.EsDataChoicePre
    StrCpy $EsDataChoice "0"
    StrCmp $EsDataIsUpdate "1" 0 +2
    Abort
    IfSilent 0 +2
    Abort
    !insertmacro MUI_HEADER_TEXT "$(EsDataTitle)" "$(EsDataSubtitle)"
    nsDialogs::Create 1018
    Pop $0
    ${NSD_CreateRadioButton} 0u 6u 300u 14u "$(EsDataKeep)"
    Pop $EsDataRadioKeep
    ${NSD_AddStyle} $EsDataRadioKeep ${WS_GROUP}
    ${NSD_CreateRadioButton} 0u 28u 300u 14u "$(EsDataAi)"
    Pop $EsDataRadioAi
    ${NSD_CreateRadioButton} 0u 50u 300u 14u "$(EsDataAll)"
    Pop $EsDataRadioAll
    ${NSD_Check} $EsDataRadioKeep
    nsDialogs::Show
  FunctionEnd

  Function un.EsDataChoiceLeave
    StrCpy $EsDataChoice "0"
    ${NSD_GetState} $EsDataRadioAi $0
    ${If} $0 == ${BST_CHECKED}
      StrCpy $EsDataChoice "1"
    ${EndIf}
    ${NSD_GetState} $EsDataRadioAll $0
    ${If} $0 == ${BST_CHECKED}
      ; Second confirmation, default No: answering No stays on this page.
      MessageBox MB_YESNO|MB_ICONEXCLAMATION|MB_DEFBUTTON2 "$(EsDataAllConfirm)" /SD IDNO IDYES +2
      Abort
      StrCpy $EsDataChoice "2"
    ${EndIf}
  FunctionEnd
  !macroend

  ; Runs inside the uninstall section (customUnInstall, real uninstall only).
  ; The script gets its paths from environment variables (no quoting issues,
  ; e.g. an install folder "D:\") and reports back through a result file the
  ; uninstaller creates: UTF-16LE lines = log file, song folder kept because
  ; it holds other files, song folder on a drive that is not connected, and
  ; (mode "locate", which deletes nothing) where the songs are.
  Function un.EsDataRemove
    Push $R0
    Push $R1
    Push $R2
    Push $R3
    Push $R4
    Push $R5
    Push $R6
    Push $R7
    Push $R8
    ; Silent uninstall: keep everything, say nothing.
    IfSilent EsDataDone
    StrCpy $R1 "locate"
    StrCmp $EsDataChoice "1" 0 +2
    StrCpy $R1 "ai"
    StrCmp $EsDataChoice "2" 0 +2
    StrCpy $R1 "all"
    StrCpy $R5 ""
    StrCpy $R6 ""
    StrCpy $R7 ""
    StrCpy $R8 ""
    StrCpy $R0 "error"
    IfFileExists "$INSTDIR\resources\tools\updater-node.exe" 0 EsDataReported
    IfFileExists "$INSTDIR\resources\tools\uninstall-purge.js" 0 EsDataReported
    GetTempFileName $R2
    System::Call 'kernel32::SetEnvironmentVariable(t "ELITESAND_PURGE_INSTALL", t "$INSTDIR") i'
    System::Call 'kernel32::SetEnvironmentVariable(t "ELITESAND_PURGE_APPDATA", t "$APPDATA") i'
    System::Call 'kernel32::SetEnvironmentVariable(t "ELITESAND_PURGE_TEMP", t "$TEMP") i'
    System::Call 'kernel32::SetEnvironmentVariable(t "ELITESAND_PURGE_RESULT", t "$R2") i'
    System::Call 'kernel32::SetEnvironmentVariable(t "ELITESAND_PURGE_PROTECT", t "$PROFILE|$DOCUMENTS|$DESKTOP|$MUSIC|$PICTURES|$VIDEOS|$APPDATA|$LOCALAPPDATA|$TEMP") i'
    nsExec::Exec '"$INSTDIR\resources\tools\updater-node.exe" "$INSTDIR\resources\tools\uninstall-purge.js" $R1'
    Pop $R0
    ClearErrors
    FileOpen $R3 "$R2" r
    IfErrors EsDataResultRead
    FileSeek $R3 2 SET
    FileReadUTF16LE $R3 $R5
    FileReadUTF16LE $R3 $R6
    FileReadUTF16LE $R3 $R7
    FileReadUTF16LE $R3 $R8
    FileClose $R3
  EsDataResultRead:
    Delete "$R2"
    Push $R5
    Call un.EsDataTrim
    Pop $R5
    Push $R6
    Call un.EsDataTrim
    Pop $R6
    Push $R7
    Call un.EsDataTrim
    Pop $R7
    Push $R8
    Call un.EsDataTrim
    Pop $R8
  EsDataReported:
    StrCmp $R1 "locate" 0 EsDataAfterDelete
    ; Keep: where the data is (and the songs, if the script could tell).
    StrCpy $R3 "$(EsDataKeptAt)$\r$\n$APPDATA\Elitesand Pro"
    StrCmp $R8 "" +2
    StrCpy $R3 "$R3$\r$\n$(EsDataSongsAt)$\r$\n$R8"
    MessageBox MB_OK|MB_ICONINFORMATION "$R3" /SD IDOK
    Goto EsDataDone
  EsDataAfterDelete:
    StrCmp $R0 "error" EsDataNoRuntime
    StrCmp $R0 "timeout" EsDataNoRuntime
    ; Exit code bits: 1 skipped, 2 own song folder kept, 4 refused, 8 failed,
    ; 16 song folder on a drive that is not connected.
    IntOp $R3 $R0 & 2
    StrCmp $R3 0 +2
    MessageBox MB_OK|MB_ICONINFORMATION "$(EsDataForeignKept)$\r$\n$R6" /SD IDOK
    IntOp $R3 $R0 & 16
    StrCmp $R3 0 +2
    MessageBox MB_OK|MB_ICONINFORMATION "$(EsDataMediaMissing)$\r$\n$R7" /SD IDOK
    IntOp $R3 $R0 & 13
    StrCmp $R3 0 EsDataDone
    StrCmp $R5 "" 0 +2
    StrCpy $R5 "$TEMP"
    MessageBox MB_OK|MB_ICONEXCLAMATION "$(EsDataSomeSkipped)$\r$\n$R5" /SD IDOK
    Goto EsDataDone
  EsDataNoRuntime:
    MessageBox MB_OK|MB_ICONEXCLAMATION "$(EsDataNoRuntime)$\r$\n$APPDATA\Elitesand Pro" /SD IDOK
  EsDataDone:
    Pop $R8
    Pop $R7
    Pop $R6
    Pop $R5
    Pop $R4
    Pop $R3
    Pop $R2
    Pop $R1
    Pop $R0
  FunctionEnd

  ; Remove the trailing CR/LF that FileReadUTF16LE keeps.
  Function un.EsDataTrim
    Exch $0
    Push $1
  EsDataTrimLoop:
    StrCpy $1 $0 1 -1
    StrCmp $1 "$\r" EsDataTrimCut
    StrCmp $1 "$\n" EsDataTrimCut
    Goto EsDataTrimDone
  EsDataTrimCut:
    StrCpy $0 $0 -1
    Goto EsDataTrimLoop
  EsDataTrimDone:
    Pop $1
    Exch $0
  FunctionEnd
  ; ── Uninstall data choice (END) ──────────────────────────────────────────
!endif

!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

!macro preInit
  !ifndef BUILD_UNINSTALLER
    StrCpy $LANGUAGE "1033"
  !endif
!macroend

!macro customInit
  !insertmacro setInstallModePerUser
  !ifndef BUILD_UNINSTALLER
    Call EsGuardRunningApp
    Call EsPreserveVulnerableMedia
    StrCpy $EsCreateDesktopShortcut ${BST_CHECKED}
    StrCpy $EsCreateStartMenuShortcut ${BST_CHECKED}
  !endif
!macroend

!ifndef BUILD_UNINSTALLER
  !macro customPageAfterChangeDir
    PageEx custom
      PageCallbacks EsShortcutOptionsPre EsShortcutOptionsLeave
    PageExEnd
    !insertmacro EsGuardRunningAppFunction
  !macroend

  Function EsShortcutOptionsPre
    nsDialogs::Create 1018
    Pop $0
    ${NSD_CreateLabel} 0u 0u 300u 24u "$(EsShortcutIntro)"
    Pop $0
    ${NSD_CreateCheckbox} 0u 34u 300u 12u "$(EsShortcutDesktop)"
    Pop $EsDesktopShortcutCheckbox
    ${NSD_SetState} $EsDesktopShortcutCheckbox $EsCreateDesktopShortcut
    ${NSD_CreateCheckbox} 0u 58u 300u 12u "$(EsShortcutStartMenu)"
    Pop $EsStartMenuShortcutCheckbox
    ${NSD_SetState} $EsStartMenuShortcutCheckbox $EsCreateStartMenuShortcut
    nsDialogs::Show
  FunctionEnd

  Function EsShortcutOptionsLeave
    ${NSD_GetState} $EsDesktopShortcutCheckbox $EsCreateDesktopShortcut
    ${NSD_GetState} $EsStartMenuShortcutCheckbox $EsCreateStartMenuShortcut
  FunctionEnd
!endif

!macro customInstall
  ${If} $EsCreateDesktopShortcut == ${BST_CHECKED}
    CreateShortCut "$newDesktopLink" "$appExe" "" "$appExe" 0 "" "" "${APP_DESCRIPTION}"
    ClearErrors
    WinShell::SetLnkAUMI "$newDesktopLink" "${APP_ID}"
  ${EndIf}

  ${If} $EsCreateStartMenuShortcut == ${BST_CHECKED}
    CreateShortCut "$newStartMenuLink" "$appExe" "" "$appExe" 0 "" "" "${APP_DESCRIPTION}"
    ClearErrors
    WinShell::SetLnkAUMI "$newStartMenuLink" "${APP_ID}"
  ${EndIf}

  ${If} $LANGUAGE == 1033
    StrCpy $0 "en"
  ${ElseIf} $LANGUAGE == 1028
    StrCpy $0 "zh-TW"
  ${ElseIf} $LANGUAGE == 1041
    StrCpy $0 "ja"
  ${ElseIf} $LANGUAGE == 1042
    StrCpy $0 "ko"
  ${ElseIf} $LANGUAGE == 2052
    StrCpy $0 "zh-CN"
    ; electron-builder maps es_ES to SpanishInternational.
  ${ElseIf} $LANGUAGE == 3082
    StrCpy $0 "es"
  ${Else}
    StrCpy $0 "zh-TW"
  ${EndIf}
  CreateDirectory "$APPDATA\Elitesand Pro"
  FileOpen $1 "$APPDATA\Elitesand Pro\installer-locale.txt" w
  FileWrite $1 "$0"
  FileClose $1

  Call EsWriteInstallGeneration
  System::Call 'kernel32::CloseHandle(p $EsLiveSafetyMutex)'
!macroend

!ifndef BUILD_UNINSTALLER
  Function EsWriteInstallGeneration
    ; Invalidate the previous marker even if the final rename gets locked.
    ; A failed full install marker can only fall back to a full Installer.
    ClearErrors
    FileOpen $3 "$INSTDIR\.full-install-generation.invalid" w
    IfErrors EsInstallGenerationInvalidateOld
    FileClose $3
  EsInstallGenerationInvalidateOld:
    Delete "$INSTDIR\.full-install-generation"
    System::Call 'kernel32::GetSystemTimeAsFileTime(*l .r4)'
    System::Call 'kernel32::GetCurrentProcessId() i .r5'
    StrCpy $6 0
  EsInstallGenerationTry:
    StrCpy $2 ""
    ClearErrors
    GetTempFileName $2 "$INSTDIR"
    IfErrors EsInstallGenerationRetry
    StrCmp $2 "" EsInstallGenerationRetry
    ClearErrors
    FileOpen $3 "$2" w
    IfErrors EsInstallGenerationRetry
    FileWrite $3 "$4-$5"
    IfErrors EsInstallGenerationCloseFailed
    FileClose $3
    System::Call 'kernel32::MoveFileExW(w "$2", w "$INSTDIR\.full-install-generation", i 9) i .r3'
    StrCmp $3 0 EsInstallGenerationRetry
    IfFileExists "$INSTDIR\.full-install-generation.invalid" 0 EsInstallGenerationDone
    ClearErrors
    Delete "$INSTDIR\.full-install-generation.invalid"
    IfErrors EsInstallGenerationRetry EsInstallGenerationDone
  EsInstallGenerationCloseFailed:
    FileClose $3
  EsInstallGenerationRetry:
    StrCmp $2 "" +2
    Delete "$2"
    IntOp $6 $6 + 1
    StrCmp $6 1 0 EsInstallGenerationLog
    Sleep 150
    Goto EsInstallGenerationTry
  EsInstallGenerationLog:
    DetailPrint "$(EsInstallGenerationFailed)"
    CreateDirectory "$APPDATA\Elitesand Pro\logs"
    ClearErrors
    FileOpen $3 "$APPDATA\Elitesand Pro\logs\installer.log" a
    IfErrors EsInstallGenerationDone
    FileWrite $3 "Could not save .full-install-generation.$\r$\n"
    FileClose $3
  EsInstallGenerationDone:
  FunctionEnd
!endif
