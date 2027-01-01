'use strict';
// Keep control labels separate from user-provided filenames and material names.
(()=>{
  const phrases={
    "我的舞台":["My stages","マイステージ","내 무대","我的舞台","Mis escenarios"],
    "本機 GLB":["Local GLB","ローカル GLB","로컬 GLB","本地 GLB","GLB local"],
    "關閉舞台庫":["Close library","ライブラリを閉じる","보관함 닫기","关闭舞台库","Cerrar biblioteca"],
    "匯入舞台":["Import stage","ステージを読み込む","무대 가져오기","导入舞台","Importar escenario"],
    "為空燈殼補上固定燈":["Add fixed lights to empty fixtures","空の灯具に固定灯を追加","빈 조명 기구에 고정등 추가","为空灯壳补上固定灯","Añadir luces fijas a las luminarias vacías"],
    "拖入 GLB 或選擇檔案":["Drop a GLB here or choose a file","GLB をドロップまたは選択","GLB를 끌어 놓거나 파일 선택","拖入 GLB 或选择文件","Arrastra un GLB aquí o elige un archivo"],
    "請使用內嵌貼圖的 glTF 2.0 單檔":["Use one glTF 2.0 file with textures embedded","テクスチャを埋め込んだ glTF 2.0 の単一ファイルを使用してください","텍스처가 포함된 glTF 2.0 단일 파일을 사용하세요","请使用内嵌贴图的 glTF 2.0 单文件","Usa un único archivo glTF 2.0 con texturas incrustadas"],
    "舞台預覽":["Stage preview","ステージプレビュー","무대 미리 보기","舞台预览","Vista previa del escenario"],
    "預覽":["Preview","プレビュー","미리 보기","预览","Vista previa"],
    "環視":["Orbit","回転","회전","环视","Orbitar"],
    "腳下位置":["Feet","足元","위치","脚下位置","Posición de los pies"],
    "正面方向":["Front","正面","정면","正面方向","Orientación frontal"],
    "指定螢幕":["Screen","画面","화면","指定屏幕","Asignar pantalla"],
    "空景焦點":["Cutaway","背景","배경","空景焦点","Punto de interés sin avatar"],
    "試演":["Rehearse","リハーサル","리허설","试演","Ensayar"],
    "名稱":["Name","名前","이름","名称","Nombre"],
    "比例":["Scale","倍率","크기","比例","Escala"],
    "跟隨導播":["Follow director","演出に連動","연출에 맞춤","跟随导播","Seguir la realización"],
    "保留原燈":["Original lights","元の照明","원래 조명","保留原灯","Conservar luces originales"],
    "螢幕":["Screen","スクリーン","스크린","屏幕","Pantalla"],
    "模型標記":["Model markers","モデルのマーカー","모델 표시","模型标记","Marcadores del modelo"],
    "保留原材質":["Original material","元の材質","원래 재질","保留原材质","Conservar material original"],
    "手動指定":["Manual","手動指定","직접 지정","手动指定","Asignar manualmente"],
    "加上場館與觀眾":["Add venue and crowd","会場と観客を追加","공연장과 관객 추가","添加场馆与观众","Añadir recinto y público"],
    "加入隨曲選舞台":["Allow automatic selection","曲に合わせて自動選択","곡별 자동 선택에 포함","加入随曲选舞台","Incluir en la selección por canción"],
    "重設取景":["Reset view","構図をリセット","구도 초기화","重置取景","Restablecer encuadre"],
    "燈具與試燈":["Fixtures and light check","照明機材と点灯テスト","조명 기기 및 테스트","灯具与试灯","Luces y pruebas"],
    "移除副本":["Remove copy","コピーを削除","사본 삭제","移除副本","Eliminar copia"],
    "更新檔案":["Replace file","ファイルを差し替え","파일 교체","替换文件","Actualizar archivo"],
    "儲存舞台":["Save stage","ステージを保存","무대 저장","保存舞台","Guardar escenario"],
    "切換舞台":["Switch stage","ステージ切替","무대 전환","切换舞台","Cambiar de escenario"],
    "拖曳環視，滾輪縮放。金色標尺為歌手位置。":["Drag to orbit and scroll to zoom. The gold marker shows the singer’s position.","ドラッグで回転、ホイールでズーム。金色の目印が歌手の位置です。","드래그로 둘러보고 휠로 확대하거나 축소하세요. 금색 표시는 가수의 위치입니다.","拖动环视，滚轮缩放。金色标尺为歌手位置。","Arrastra para orbitar y usa la rueda para acercar o alejar. La marca dorada indica la posición del cantante."],
    "點選歌手站立的地面":["Click the floor where the singer stands.","歌手の立ち位置を床の上でクリックします。","가수가 설 바닥을 클릭하세요.","点击歌手站立的地面","Selecciona el suelo donde se situará el cantante"],
    "點選歌手前方的台口":["Click the front edge of the stage in front of the singer.","歌手の正面にあるステージの前縁をクリックします。","가수 앞의 무대 가장자리를 클릭하세요.","点击歌手前方的台口","Selecciona el borde del escenario frente al cantante"],
    "點選有 UV 的螢幕平面":["Click a screen surface with UV mapping.","UV 設定済みのスクリーン面をクリックします。","UV가 지정된 스크린 표면을 클릭하세요.","点击有 UV 的屏幕平面","Selecciona una superficie de pantalla con coordenadas UV"],
    "點選聊天斷訊時要拍攝的布景":["Click the scenery to show if the feed drops during chat.","雑談中に映像が途切れたときに映す背景をクリックします。","토크 중 영상이 끊길 때 비출 배경을 클릭하세요.","点击聊天断讯时要拍摄的布景","Elige el decorado que se verá si se pierde la señal durante la charla"],
    "有未儲存的調整，再按一次放棄。":["Unsaved changes. Click again to discard.","未保存の変更があります。もう一度押すと破棄します。","저장하지 않은 변경 사항이 있습니다. 다시 누르면 취소됩니다.","有未保存的调整，再按一次放弃。","Hay ajustes sin guardar. Pulsa de nuevo para descartarlos."],
    "可轉向":["Moving","可動灯","무빙 라이트","可转向","Orientable"],
    "固定燈":["Fixed","固定灯","고정 조명","固定灯","Luz fija"],
    "待指定":["Unassigned","未割り当て","미지정","待指定","Sin asignar"],
    "正在檢查模型與貼圖…":["Checking model and textures…","モデルとテクスチャを確認中…","모델과 텍스처 확인 중…","正在检查模型与贴图…","Comprobando el modelo y las texturas…"],
    "請選擇 128 MB 以內的 GLB":["Choose a GLB up to 128 MB.","128 MB 以下の GLB を選択してください。","128 MB 이하의 GLB를 선택하세요.","请选择不超过 128 MB 的 GLB","Selecciona un GLB de hasta 128 MB"],
    "請選擇模型上的有效表面":["Select a valid surface on the model.","モデル上の有効な面を選択してください。","모델의 유효한 표면을 선택하세요.","请选择模型上的有效表面","Selecciona una superficie válida del modelo"],
    "使用中的舞台可試演，切換到其他舞台後才能修改。":["You can rehearse this stage. Switch to another stage before editing it.","使用中のステージでリハーサルできます。編集するには別のステージに切り替えてください。","사용 중인 무대는 리허설만 가능합니다. 수정하려면 다른 무대로 전환하세요.","使用中的舞台可试演，切换到其他舞台后才能修改。","Puedes ensayar en el escenario activo. Para editarlo, cambia primero a otro escenario."],
    "保留模型，使用聲嶼導播。內建動畫與攝影機不播放。":["Elitesand Pro directs this model. Embedded animations and cameras are disabled.","モデルの演出には Elitesand Pro を使用します。内蔵のアニメーションとカメラは無効です。","Elitesand Pro가 모델 연출을 맡습니다. 내장 애니메이션과 카메라는 사용하지 않습니다.","保留模型，使用声屿导播。内置动画与摄像机不播放。","Se usará el modelo con la realización de Elitesand Pro. Se omitirán las animaciones y cámaras integradas."],
    "模型較複雜，請先試演並檢查顯示效能。":["Complex model. Rehearse to check rendering performance first.","複雑なモデルです。リハーサルで描画性能を確認してください。","복잡한 모델입니다. 먼저 리허설로 렌더링 성능을 확인하세요.","模型较复杂，请先试演并检查显示性能。","El modelo es complejo. Ensaya y comprueba el rendimiento gráfico antes de usarlo."],
    "舞台載入失敗":["Could not load the stage.","ステージを読み込めませんでした。","무대를 불러오지 못했습니다.","舞台加载失败","Error al cargar el escenario"],
    "停止試演":["Stop","停止","중지","停止试演","Detener ensayo"],
    "半身、全身、側向推近、空景。播出畫面維持不變。":["Waist shot, full shot, side push and cutaway. Your live output stays unchanged.","上半身、全身、横からの寄り、無人カットを確認します。配信映像は変わりません。","상반신, 전신, 측면 접근, 빈 무대를 확인합니다. 송출 화면은 바뀌지 않습니다.","半身、全身、侧向推进、空景。播出画面保持不变。","Plano medio, cuerpo entero, acercamiento lateral y escenario vacío. La emisión se mantiene sin cambios."],
    "請輸入舞台名稱":["Enter a stage name.","ステージ名を入力してください。","무대 이름을 입력하세요.","请输入舞台名称","Escribe el nombre del escenario"],
    "已存在本機，按「切換舞台」才會上場。":["Saved locally. Select “Switch stage” to put it on air.","この端末に保存しました。「ステージ切替」で配信に反映します。","기기에 저장했습니다. ‘무대 전환’을 눌러야 송출됩니다.","已保存在本机，点击“切换舞台”才会上场。","Guardado en este equipo. Pulsa «Cambiar de escenario» para llevarlo al directo."],
    "空間不足，原有舞台已保留。":["Not enough space. Your existing stage is intact.","空き容量が不足しています。元のステージは保持されています。","저장 공간이 부족합니다. 기존 무대는 보존했습니다.","空间不足，原有舞台已保留。","Espacio insuficiente. Se ha conservado el escenario anterior."],
    "確認移除":["Confirm removal","削除を確定","삭제 확인","确认移除","Confirmar eliminación"],
    "只移除聲嶼內的副本，原檔會保留。":["Only the Elitesand Pro copy will be removed. The original file will stay intact.","Elitesand Pro 内のコピーのみ削除し、元のファイルは残します。","Elitesand Pro의 사본만 삭제합니다. 원본은 그대로 유지됩니다.","仅移除声屿内的副本，原文件会保留。","Solo se elimina la copia de Elitesand Pro. Se conserva el archivo original."],
    "已移除舞台副本":["Stage copy removed.","ステージのコピーを削除しました。","무대 사본을 삭제했습니다.","已移除舞台副本","Copia del escenario eliminada"],
    "歌手前方有遮擋，請調整站位或朝向":["The singer’s view is obstructed. Adjust their position or facing direction.","歌手の前に障害物があります。立ち位置か向きを調整してください。","가수 앞이 가려졌습니다. 위치나 방향을 조정하세요.","歌手前方有遮挡，请调整站位或朝向","Hay un obstáculo delante del cantante. Ajusta su posición u orientación."],
    "舞台缺少可顯示的模型":["No visible model in this stage.","表示できるモデルがありません。","무대에 표시할 모델이 없습니다.","舞台缺少可显示的模型","El escenario no contiene ningún modelo visible"],
    "布景特寫":["Set detail","セットの寄り","배경 클로즈업","布景特写","Detalle del decorado"],
    "本機舞台庫無法使用":["Local stage library unavailable.","この端末のステージライブラリを使用できません。","기기의 무대 보관함을 사용할 수 없습니다.","本地舞台库不可用","Biblioteca de escenarios no disponible"],
    "無法保存舞台":["Could not save the stage.","ステージを保存できませんでした。","무대를 저장하지 못했습니다.","无法保存舞台","No se pudo guardar el escenario"],
    "無法開啟本機舞台庫，請檢查可用空間。":["Could not open the local stage library. Check free space.","この端末のステージライブラリを開けません。空き容量を確認してください。","기기의 무대 보관함을 열지 못했습니다. 남은 공간을 확인하세요.","无法打开本地舞台库，请检查可用空间。","No se pudo abrir la biblioteca local. Comprueba el espacio disponible."],
    "請先切換到其他舞台，再修改正在使用的版本。":["Switch to a different stage before editing the active version.","使用中のステージを編集するには、別のステージに切り替えてください。","사용 중인 무대를 수정하려면 먼저 다른 무대로 전환하세요.","请先切换到其他舞台，再修改正在使用的版本。","Cambia de escenario antes de modificar la versión en uso."],
    "請先切換到其他舞台，再移除此副本。":["Switch to a different stage before removing this copy.","コピーを削除する前に別のステージに切り替えてください。","사본을 삭제하려면 먼저 다른 무대로 전환하세요.","请先切换到其他舞台，再移除此副本。","Cambia de escenario antes de eliminar esta copia."],
    "本機舞台檔案遺失，請重新指定 GLB。":["Local stage file missing. Select the GLB again.","この端末にステージが見つかりません。GLB を選び直してください。","기기에 무대 파일이 없습니다. GLB를 다시 지정하세요.","本地舞台文件丢失，请重新指定 GLB。","Falta el archivo local. Vuelve a seleccionar el GLB."],
    "舞台已變更，請重新選擇。":["The stage changed. Select it again.","ステージが変更されました。選び直してください。","무대가 변경되었습니다. 다시 선택하세요.","舞台已更改，请重新选择。","El escenario ha cambiado. Vuelve a seleccionarlo."],
    "舞台未完成載入":["The stage is still loading.","ステージの読み込み中です。","무대를 불러오는 중입니다.","舞台尚未加载完成","El escenario no ha terminado de cargarse"],
    "找不到自訂舞台，請從「我的舞台」重新匯入。":["Custom stage missing. Import it again from My stages.","カスタムステージが見つかりません。「マイステージ」から再読み込みしてください。","사용자 무대가 없습니다. 내 무대에서 다시 가져오세요.","找不到自定义舞台，请从“我的舞台”重新导入。","No se encontró el escenario personalizado. Vuelve a importarlo desde «Mis escenarios»."],
    "總量":["Master","全体","전체","总量","General"],
    "請使用 glTF 2.0 的單檔 GLB 格式。":["Use a single glTF 2.0 binary file (.glb).","glTF 2.0 の単一 GLB ファイルを使用してください。","glTF 2.0 단일 GLB 파일을 사용하세요.","请使用 glTF 2.0 的单文件 GLB 格式。","Usa un único archivo GLB en formato glTF 2.0."],
    "舞台引用外部檔案。請將模型與貼圖一併嵌入 GLB。":["The stage uses external files. Embed the model and textures in the GLB.","外部ファイルが参照されています。モデルとテクスチャを GLB に埋め込んでください。","무대가 외부 파일을 참조합니다. 모델과 텍스처를 모두 GLB에 포함하세요.","舞台引用外部文件。请将模型与贴图一并嵌入 GLB。","El escenario usa archivos externos. Incrusta el modelo y las texturas en el GLB."],
    "舞台包含不支援的功能。請改用靜態網格、內嵌 PNG 或 JPEG，關閉壓縮後重新匯出。":["Unsupported feature. Export static meshes with embedded PNG or JPEG textures and compression off.","未対応の機能があります。静的メッシュと埋め込みの PNG または JPEG を使い、圧縮をオフにして再出力してください。","지원하지 않는 기능이 있습니다. 정적 메시와 내장 PNG 또는 JPEG를 사용하고 압축을 끈 뒤 다시 내보내세요.","舞台包含不支持的功能。请改用静态网格、内嵌 PNG 或 JPEG，关闭压缩后重新导出。","El escenario contiene funciones incompatibles. Usa mallas estáticas e imágenes PNG o JPEG incrustadas y vuelve a exportar sin compresión."],
    "舞台資料不完整或無法解析，請重新匯出 GLB。":["Stage data is incomplete or unreadable. Export the GLB again.","ステージデータが不完全か、読み取れません。GLB を再出力してください。","무대 데이터가 불완전하거나 읽을 수 없습니다. GLB를 다시 내보내세요.","舞台数据不完整或无法解析，请重新导出 GLB。","No se pudieron leer los datos del escenario o están incompletos. Vuelve a exportar el GLB."],
    "預設場景沒有可顯示的舞台網格。":["No visible stage mesh in the default scene.","既定のシーンに表示可能なステージメッシュがありません。","기본 장면에 표시할 무대 메시가 없습니다.","默认场景没有可显示的舞台网格。","La escena predeterminada no contiene mallas visibles del escenario."],
    "舞台超過匯入上限，請簡化模型或縮小貼圖。":["Stage exceeds import limits. Simplify the model or reduce texture size.","読み込み上限を超えました。モデルを簡略化するかテクスチャを縮小してください。","가져오기 한도를 초과했습니다. 모델을 단순화하거나 텍스처 크기를 줄이세요.","舞台超过导入上限，请简化模型或缩小贴图。","El escenario supera el límite de importación. Simplifica el modelo o reduce las texturas."],
    "無法解碼貼圖，請重新匯出內嵌的 PNG 或 JPEG。":["Texture decoding failed. Export again with embedded PNG or JPEG images.","テクスチャを読み取れません。PNG または JPEG を埋め込んで再出力してください。","텍스처를 읽지 못했습니다. PNG 또는 JPEG를 포함해 다시 내보내세요.","无法解码贴图，请重新导出内嵌的 PNG 或 JPEG。","No se pudo decodificar la textura. Vuelve a exportar el archivo con imágenes PNG o JPEG incrustadas."],
    "無法啟動本機舞台檢查。請重新開啟導播台。":["Could not start the local stage check. Reopen the switcher.","この端末でステージの検証を開始できません。スイッチャーを開き直してください。","기기에서 무대 검사를 시작할 수 없습니다. 전환 콘솔을 다시 여세요.","无法启动本地舞台检查。请重新打开导播台。","No se pudo iniciar la validación local. Vuelve a abrir la mesa de realización."],
    "舞台檢查逾時，請簡化模型後再試。":["Stage check timed out. Simplify the model and try again.","ステージの検証がタイムアウトしました。モデルを簡略化して再試行してください。","무대 검사 시간이 초과되었습니다. 모델을 단순화한 뒤 다시 시도하세요.","舞台检查超时，请简化模型后重试。","La validación tardó demasiado. Simplifica el modelo y vuelve a intentarlo."],
    "已取消匯入舞台。":["Stage import cancelled.","ステージの読み込みをキャンセルしました。","무대 가져오기를 취소했습니다.","已取消导入舞台。","Importación del escenario cancelada."]
  };
  const banks={
    "前方":["Front","前方","전면","前方","Frontal"],
    "後方":["Rear","後方","후면","后方","Trasera"],
    "側台":["Sides","サイド","측면","侧台","Lateral"],
    "觀眾":["Audience","客席","객석","观众","Público"],
    "追光":["Follow spot","ピンスポット","추적 조명","追光","Seguimiento"],
    "地燈":["Floor","フロア","바닥 조명","地灯","Suelo"],
    "染色":["Wash","ウォッシュ","워시","染色","Baño de color"],
    "燈條":["Strip","バー","바 조명","灯条","Barra"],
    "光線":["Beam","ビーム","빔","光束","Haz"],
    "投影":["Gobo","ゴボ","고보","投影","Proyección"],
    "固定":["Fixed","固定","고정","固定","Fija"]
  };
  const details={
    "場景描述 8 MiB":["8 MiB of scene data","シーン記述 8 MiB","장면 데이터 8 MiB","场景描述 8 MiB","8 MiB de descripción de escena"],
    "物件層數":["object depth","オブジェクト階層","오브젝트 깊이","物体层数","niveles de objetos"],
    "單一清單長度":["list length","リスト長","목록 길이","单个列表长度","longitud de una lista"],
    "場景欄位 75 萬":["750,000 scene fields","項目 75 万件","장면 필드 75만 개","场景字段 75 万","750 000 campos de escena"],
    "物件名稱長度":["object name length","オブジェクト名の長さ","오브젝트 이름 길이","物体名称长度","longitud del nombre de objeto"],
    "擴充功能":["extension","拡張機能","확장 기능","扩展","extensión"],
    "骨架":["skinning","スキニング","스키닝","骨骼蒙皮","esqueleto"],
    "資料範圍":["data range","データ範囲","데이터 범위","数据范围","rango de datos"],
    "展開資料 256 MiB":["256 MiB unpacked","展開時 256 MiB","압축 해제 후 256 MiB","展开数据 256 MiB","256 MiB descomprimidos"],
    "單一資料表 600 萬筆":["6 million entries per accessor","アクセサごとに 600 万件","접근자당 600만 항목","每个访问器 600 万项","6 millones de entradas por descriptor de acceso"],
    "頂點資料 256 MiB":["256 MiB of vertex data","頂点データ 256 MiB","정점 데이터 256 MiB","顶点数据 256 MiB","256 MiB de datos de vértices"],
    "繪圖批次 4096":["4,096 draw calls","描画コール 4,096 回","드로 콜 4,096회","绘图批次 4096","4096 llamadas de dibujo"],
    "形態鍵":["morph targets","シェイプキー","셰이프 키","形态键","claves de forma"],
    "線段或點雲":["lines or point clouds","線分または点群","선분 또는 포인트 클라우드","线段或点云","líneas o nubes de puntos"],
    "貼圖格式":["texture format","テクスチャ形式","텍스처 형식","贴图格式","formato de textura"],
    "場景階層 96":["96 scene levels","シーン階層 96 段","장면 계층 96단계","场景层级 96","96 niveles de jerarquía"],
    "燈具 256 盞":["256 lights","照明 256 灯","조명 256개","灯具 256 盏","256 luces"],
    "頂點 300 萬":["3 million vertices","頂点 300 万点","정점 300만 개","顶点 300 万","3 millones de vértices"],
    "三角面 200 萬":["2 million triangles","三角形 200 万枚","삼각형 200만 개","三角面 200 万","2 millones de triángulos"],
    "單張貼圖長邊 4096 px":["4,096 px per texture side","テクスチャ長辺 4,096 px","텍스처 한 변 4,096 px","单张贴图长边 4096 px","4096 px por lado de textura"],
    "貼圖總像素 32 MP":["32 MP across all textures","全テクスチャ合計 32 MP","텍스처 합계 32 MP","贴图总像素 32 MP","32 MP en total para las texturas"]
  };
  for(const [key,row] of Object.entries(banks)){
    const [en,ja,ko,cn,es]=row;
    phrases[key]=row;
    phrases[key+'總量']=[en+' master',ja+' 全体',ko+' 전체',cn+'总量',es+' general'];
    phrases[key+' {0}']=row.map(text=>text+' {0}')
  }
  // The validation worker appends a technical code or a specific resource limit.
  // Translate known limits and preserve the IDs of unknown glTF extensions.
  for(const key of [
    '舞台包含不支援的功能。請改用靜態網格、內嵌 PNG 或 JPEG，關閉壓縮後重新匯出。',
    '舞台超過匯入上限，請簡化模型或縮小貼圖。',
    '舞台資料不完整或無法解析，請重新匯出 GLB。'
  ]){
    const parent=phrases[key];
    for(const [detail,row] of Object.entries(details)){
      phrases[key+'（'+detail+'）']=parent.map((msg,i)=>msg+(i===1||i===3?'（'+row[i]+'）':' ('+row[i]+')'))
    }
    phrases[key+'（{0}）']=parent.map((msg,i)=>msg+(i===1||i===3?'（{0}）':' ({0})'))
  }
  window.StageLocale.add(phrases)
})();
