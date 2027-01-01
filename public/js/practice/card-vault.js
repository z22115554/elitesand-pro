// The password and encryption key stay in this desktop browser. Only the loopback
// host receives the decrypted, path-free snapshot. Never write it to a temp file.
(() => {
  'use strict';
  const magic = new TextEncoder().encode('ESCARDS1');
  const limit = 128 * 1024 * 1024;
  async function crypt(input, phrase, seal) {
    if (!globalThis.crypto?.subtle) throw new Error('local');
    const data = new Uint8Array(input);
    if (data.byteLength > limit + (seal ? 0 : 52)) throw new Error('large');
    if (!seal && (data.length <= 52 || magic.some((n, i) => data[i] !== n))) throw new Error('invalid');
    const head = seal ? crypto.getRandomValues(new Uint8Array(36)) : data.slice(0, 36);
    if (seal) head.set(magic);
    const password = await crypto.subtle.importKey('raw', new TextEncoder().encode(phrase), 'PBKDF2', false, ['deriveKey']);
    const key = await crypto.subtle.deriveKey({
      name: 'PBKDF2', hash: 'SHA-256', salt: head.subarray(8, 24), iterations: 600000,
    }, password, { name:'AES-GCM', length:256 }, false, [seal ? 'encrypt' : 'decrypt']);
    const params = { name:'AES-GCM', iv:head.subarray(24), additionalData:head };
    if (seal) return new Blob([head, await crypto.subtle.encrypt(params, key, data)], { type:'application/octet-stream' });
    try { return await crypto.subtle.decrypt(params, key, data.subarray(36)); }
    catch { throw new Error('wrong'); }
  }
  if (typeof module !== 'undefined' && module.exports && typeof document === 'undefined') {
    module.exports = { crypt };
    return;
  }
  const copy = {
    title: ['卡冊備份與空間','Album backup & storage','カードのバックアップと容量','앨범 백업 및 저장소','卡册备份与空间','Copias y almacenamiento del álbum'],
    separate: ['換機請帶走 ZIP 和卡冊加密檔（.escards），兩者需分別還原。','Transfer both the ZIP and the encrypted album (.escards). Restore each separately.','移行には ZIP と暗号化カードファイル（.escards）の両方を持ち、それぞれ復元してください。','이전 시 ZIP과 암호화 앨범 파일(.escards)을 모두 가져와 각각 복원하세요.','换机请带走 ZIP 和卡册加密文件（.escards），两者需分别恢复。','Para cambiar de equipo, lleva el ZIP y el archivo cifrado del álbum (.escards). Restaura cada uno por separado.'],
    save: ['下載加密檔','Download encrypted file','暗号化ファイルを保存','암호화 파일 다운로드','下载加密文件','Descargar archivo cifrado'],
    erase: ['永久刪除','Delete permanently','完全に削除','영구 삭제','永久删除','Eliminar para siempre'],
    storage: ['已使用','Used','使用量','사용 중','已使用','En uso'],
    current: ['目前形象','Profiles','使用中','현재 프로필','当前形象','Perfiles actuales'],
    history: ['歷史卡專用','Older cards only','過去のカード専用','이전 카드 전용','历史卡专用','Solo cartas antiguas'],
    unused: ['未引用','Unused','未使用','미사용','未引用','Sin usar'],
    recent: ['一小時內上傳','Recent uploads (<1h)','直近1時間','최근 1시간','一小时内上传','Cargas recientes (<1 h)'],
    clean: ['清理未引用素材','Clean unused assets','未使用素材を整理','미사용 소재 정리','清理未引用素材','Borrar recursos sin usar'],
    confirmDelete: ['確定刪除未引用的素材？無法復原。','Permanently delete unused assets?','未使用素材を完全に削除しますか？','미사용 소재를 영구 삭제할까요?','确定永久删除未引用素材？','¿Eliminar para siempre los recursos sin usar?'],
    cleaned: ['已釋放','Freed','解放','확보','已释放','Espacio liberado'],
    close: ['關閉','Close','閉じる','닫기','关闭','Cerrar'],
    cancel: ['取消','Cancel','キャンセル','취소','取消','Cancelar'],
    backup: ['加密匯出','Encrypted export','暗号化して保存','암호화 내보내기','加密导出','Exportar con cifrado'],
    import: ['匯入備份','Import backup','読み込む','백업 가져오기','导入备份','Importar copia'],
    password: ['密碼（至少 10 個字元）','Password (10+ characters)','パスワード（10文字以上）','비밀번호 (10자 이상)','密码（至少 10 个字符）','Contraseña (10 caracteres como mínimo)'],
    repeat: ['再次輸入密碼','Repeat password','パスワード再入力','비밀번호 확인','再次输入密码','Repite la contraseña'],
    hint: ['密碼遺失無法復原，請妥善保存。','Keep this password safe. It cannot be recovered.','パスワードを忘れると復元できません。','비밀번호 분실 시 복구할 수 없습니다.','密码遗失无法恢复，请妥善保存。','Guarda la contraseña en un lugar seguro. Si la pierdes, no se puede recuperar.'],
    art: ['包含立繪與手簽原檔','Include portraits and autograph files','立ち絵とサインを含める','일러스트와 서명 원본 포함','包含立绘与手签原文件','Incluir retratos y firmas originales'],
    noArt: ['只備份紀錄，換機後缺少的素材無法顯示或秀卡。','Records only. Missing art cannot be displayed or shown on stream.','記録のみ。素材がないカードは表示・配信できません。','기록만 저장합니다. 소재가 없으면 카드 표시 및 방송이 불가능합니다.','只备份记录，换机后缺少的素材无法显示或秀卡。','Solo los registros. Si faltan imágenes, no podrás verlas ni mostrar las cartas en el directo.'],
    noMatch: ['請確認密碼長度與兩次輸入一致。','Enter the same password of at least 10 characters twice.','10文字以上の同じパスワードを入力してください。','동일한 비밀번호를 10자 이상 입력하세요.','请确认密码长度和两次输入一致。','Escribe dos veces la misma contraseña de al menos 10 caracteres.'],
    wrong: ['密碼錯誤或檔案損毀。','Wrong password or damaged file.','パスワードが違うか、ファイルが破損しています。','비밀번호가 다르거나 파일이 손상되었습니다.','密码错误或文件损坏。','Contraseña incorrecta o archivo dañado.'],
    local: ['請在本機桌面控台操作。','Use the local desktop panel.','このPCで操作してください。','로컬 데스크톱에서 사용하세요.','请在本机桌面控台操作。','Usa el panel de escritorio de este equipo.'],
    preview: ['預覽還原','Preview restore','復元プレビュー','복원 미리보기','预览恢复','Vista previa de la restauración'],
    apply: ['合併至本機','Merge into album','統合する','앨범에 병합','合并到本机','Combinar con el álbum'],
    preserve: ['保留本機現有卡片、形象與卡池，同一演唱只保留一次。','Existing cards, profiles and pools stay. Each performance is kept once.','現在のカード・衣装・プールを優先し、公演の重複を除きます。','현재 카드, 프로필, 풀을 유지하고 공연 중복을 제외합니다.','保留本机现有卡片、形象与卡池，同一演唱只保留一次。','Se conservan las cartas, los perfiles y las colecciones locales. Cada interpretación se guarda una sola vez.'],
    profiles: ['形象','Profiles','衣装','프로필','形象','Perfiles'],
    records: ['卡片及卡包','Cards and packs','カードとパック','카드 및 팩','卡片及卡包','Cartas y sobres'],
    skipped: ['略過重複','Duplicates skipped','重複スキップ','중복 제외','跳过重复','Duplicados omitidos'],
    missingCount: ['缺少素材','Missing assets','不足素材','누락 소재','缺少素材','Recursos que faltan'],
    failed: ['操作失敗，請檢查檔案和磁碟空間。','Check your file and disk space.','ファイルと空き容量を確認してください。','파일과 여유 공간을 확인하세요.','操作失败，请检查文件和磁盘空间。','Revisa el archivo y el espacio disponible en el disco.'],
    downloaded: ['已送出加密檔下載，請確認儲存完成。','Download started. Check that the file was saved.','ダウンロードを開始しました。保存を確認してください。','다운로드를 시작했습니다. 저장을 확인하세요.','已开始下载加密文件，请确认保存完成。','Descarga iniciada. Comprueba que se haya guardado el archivo.'],
    done: ['還原完成','Restore complete','復元完了','복원 완료','恢复完成','Restauración completada'],
    usageUnavailable: ['空間用量未更新，請重新開啟卡冊備份查看。','Storage usage could not be refreshed. Reopen album backup to check it.','使用容量を更新できませんでした。カードのバックアップを開き直して確認してください。','저장 공간 사용량을 갱신하지 못했습니다. 앨범 백업을 다시 열어 확인하세요.','空间用量未更新，请重新打开卡册备份查看。','No se pudo actualizar el uso del espacio. Vuelve a abrir la copia de seguridad del álbum para comprobarlo.'],
    invalid: ['請選擇有效的 .escards 備份。','Choose a valid .escards file.','正しい .escards を選んでください。','올바른 .escards 파일을 선택하세요.','请选择有效的 .escards 备份。','Elige un archivo .escards válido.'],
    large: ['備份超過 128 MB，請先單獨匯出紀錄。','Backup exceeds 128 MB. Export records only first.','128 MB 超。まず記録のみ保存してください。','128 MB 초과. 먼저 기록만 내보내세요.','备份超过 128 MB，请先单独导出记录。','La copia supera los 128 MB. Primero exporta solo los registros.'],
    missing: ['缺少原始檔，請先補回素材或取消包含原檔。','Restore missing files or export without artwork.','不足素材を復元するか、素材を除外してください。','누락된 파일을 복구하거나 원본을 제외하세요.','缺少原文件，请先补回素材或取消包含原文件。','Restaura los archivos que faltan o exporta sin imágenes.'],
    playing: ['請先停止播放。','Stop playback first.','再生を停止してください。','재생을 먼저 중지하세요.','请先停止播放。','Detén la reproducción antes de continuar.'],
    busy: ['處理中…','Working…','処理中…','처리 중…','处理中…','Procesando…'],
  };
  const t = k => copy[k]?.[['zh-TW','en','ja','ko','zh-CN','es'].indexOf(window.I18n?.current?.())] || copy[k]?.[0] || copy.failed[0];
  function el(tag, cls, value) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (value != null) e.textContent = value;
    return e;
  }
  function btn(k, click, style = '') {
    const b = el('button', 'btn btn-sm ' + style, t(k));
    b.type = 'button';
    b.onclick = click;
    return b;
  }
  async function call(action, body = new Uint8Array([1])) {
    const res = await PinAuth.fetchWithPin('/api/practice-cards/vault/' + action, {
      method:'POST', headers:{ 'Content-Type':'application/octet-stream' }, body,
    });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).code || 'failed');
    return action === 'pack' || action === 'metadata' ? res.arrayBuffer() : res.json();
  }
  const size = n => n >= 1048576 ? (n/1048576).toFixed(1) + ' MB' : n >= 1024 ? Math.ceil(n/1024) + ' KB' : n + ' B';
  function open() {
    if (document.getElementById('pc-vault')) return;
    const dialog = el('dialog', 'pc-vault'), controls = el('fieldset'), head = el('div','pc-vault-row');
    dialog.id = 'pc-vault';
    dialog.setAttribute('aria-label', t('title'));
    head.append(el('strong','',t('title')),btn('close',()=>dialog.close(),'btn-ghost'));
    const summary = el('div','pc-vault-summary'), actions = el('div','pc-vault-row');
    const body = el('div','pc-vault-form'), note = el('div','pc-vault-note');
    note.setAttribute('role','status');
    controls.append(head,summary,actions,body);
    dialog.append(controls,note);
    document.body.append(dialog);
    dialog.oncancel = e => { if (controls.disabled) e.preventDefault(); };
    dialog.onclose = () => { dialog.replaceChildren(); dialog.remove(); };
    dialog.showModal();
    let usage;
    function run(fn) {
      if (controls.disabled) return;
      controls.disabled = true;
      note.textContent = t('busy');
      Promise.resolve().then(fn).then(msg => { note.textContent = msg || ''; })
        .catch(e => { note.textContent = t(Object.hasOwn(copy,e.message) ? e.message : 'failed'); })
        .finally(()=> { controls.disabled = false; });
    }
    function summaryOf(v) {
      return [t('records')+' '+(v.added ?? v.records),t('profiles')+' '+v.profiles,
        v.skipped && t('skipped')+' '+v.skipped,v.missing && t('missingCount')+' '+v.missing].filter(Boolean).join(' · ');
    }
    function update(v) {
      usage = v;
      summary.replaceChildren(el('strong','',summaryOf(v)));
      const list = el('dl');
      for (const k of ['storage','current','history','recent','unused']) {
        list.append(el('dt','',t(k)),el('dd','',size(k === 'storage' ? v.total : v[k])));
      }
      summary.append(list);
      const clean = btn('clean',() => {
        note.textContent = '';
        body.replaceChildren(el('strong','',t('confirmDelete')),btn('erase',()=>run(async()=>{
          const result = await call('clean');
          update(result);
          form(false);
          return t('cleaned')+' '+size(result.cleaned);
        }),'btn-danger'),btn('cancel',()=>form(false),'btn-ghost'));
      });
      clean.disabled = !v.unused;
      actions.replaceChildren(btn('backup',()=>form(false)),btn('import',()=>form(true)),clean);
    }
    function form(importing) {
      note.textContent = '';
      const field = (key,type) => {
        const label = el('label','',t(key)), input = el('input','input');
        input.type = type;
        input.autocomplete = 'off';
        if (type==='password') { input.maxLength=256; input.autocomplete='new-password'; }
        label.append(input);
        body.append(label);
        return input;
      };
      body.replaceChildren();
      const file = importing && field('import','file');
      if (file) file.accept = '.escards';
      const pass = field('password','password');
      const again = !importing && field('repeat','password');
      if (!importing) {
        const art = field('art','checkbox');
        art.checked = !usage.missing;
        art.className = '';
        const hint = el('small','sub');
        (art.onchange = () => { hint.textContent = t(art.checked?'hint':'noArt'); })();
        body.append(hint,btn('save',()=>run(async()=>{
          if (Array.from(pass.value).length < 10 || pass.value !== again.value) throw Error('noMatch');
          const encrypted = await crypt(await call(art.checked ? 'pack':'metadata'), pass.value, true);
          pass.value = again.value = '';
          const url = URL.createObjectURL(encrypted);
          const link = el('a');
          link.href = url;
          link.download = 'Elitesand-' + new Date().toISOString().slice(0,10) + '.escards';
          link.click();
          setTimeout(()=>URL.revokeObjectURL(url),60000);
          return t('downloaded');
        }),'btn-primary'));
      } else {
        body.append(btn('preview',()=>run(async()=>{
          const archive = file.files?.[0];
          if (!archive || !pass.value) throw Error('invalid');
          if (archive.size > limit+52) throw Error('large');
          const bytes = await crypt(await archive.arrayBuffer(), pass.value, false);
          pass.value = '';
          const info = await call('preview',bytes);
          body.replaceChildren(el('strong','',summaryOf(info)),el('small','sub',t('preserve')));
          if (info.missing) body.append(el('small','sub',t('noArt')));
          const apply = btn('apply',() => {
            if (!dialog.open || !body.contains(apply)) return;
            run(async () => {
              const result = await call('restore',bytes);
              new Uint8Array(bytes).fill(0);
              body.replaceChildren(); // The host has committed this preview. Never offer it again.
              const done = t('done')+' · '+summaryOf(result);
              if (!dialog.open) return done;
              let status;
              try { status = await call('status'); }
              catch {
                summary.replaceChildren();
                actions.replaceChildren(); // Usage and the old cleanup action are no longer current.
                return done+' · '+t('usageUnavailable');
              }
              update(status);
              form(true);
              return done;
            });
          },'btn-primary');
          body.append(apply,btn('cancel',()=>form(true),'btn-ghost'));
        }),'btn-primary'));
      }
    }
    // On entry the form is still empty. A slow read must not lock the host's live controls behind this dialog.
    note.textContent = t('busy');
    call('status').then(result => {
      if (!dialog.open) return;
      update(result);
      form(false);
    }).catch(e => { if (dialog.open) note.textContent = t(Object.hasOwn(copy,e.message) ? e.message : 'failed'); });
  }
  function button() {
    const b = btn('title',open,'pc-vault-entry');
    return b;
  }
  function mount() {
    const card = document.getElementById('machine-backup-card');
    if (card && !card.querySelector('.pc-vault-entry')) {
      const row = el('div','pc-vault-row pc-vault-settings');
      row.append(button(),el('small','sub',t('separate')));
      card.append(row);
    }
  }
  window.PracticeCardVault = { open, button };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',mount);
  else mount();
  window.addEventListener('i18n:change',()=>{
    document.querySelectorAll('.pc-vault-entry').forEach(b=> { b.textContent=t('title'); });
    const label = document.querySelector('.pc-vault-settings small');
    if (label) label.textContent=t('separate');
  });
})();
