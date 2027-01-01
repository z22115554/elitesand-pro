'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

function locale(code){
  const ctx=vm.createContext({
    URLSearchParams,location:{search:'?lang='+code},window:{},
    document:{documentElement:{},addEventListener(){}},MutationObserver:class{}
  });
  for(const module of ['stage-locale','lang-desk','lang-stage','venue/lang']){
    const src=fs.readFileSync(path.join(__dirname,'../live-stage',module+'.js'),'utf8');
    vm.runInContext(src,ctx)
  }
  return ctx.window.StageLocale
}

test('Stage imports localize fixture numbers and validation details in all desk languages',()=>{
  const size='舞台超過匯入上限，請簡化模型或縮小貼圖。（燈具 256 盞）';
  const extension='舞台包含不支援的功能。請改用靜態網格、內嵌 PNG 或 JPEG，關閉壓縮後重新匯出。（KHR_test_id）';
  for(const [code,button,numbered,master,limit] of [
    ['zh-TW','我的舞台','後方 07','追光總量','燈具 256 盞'],
    ['en','My stages','Rear 07','Follow spot master','256 lights'],
    ['ja','マイステージ','後方 07','ピンスポット 全体','照明 256 灯'],
    ['ko','내 무대','후면 07','추적 조명 전체','조명 256개'],
    ['zh-CN','我的舞台','后方 07','追光总量','灯具 256 盏'],
    ['es','Mis escenarios','Trasera 07','Seguimiento general','256 luces']
  ]){
    const {t}=locale(code);
    assert.equal(t('我的舞台'),button);
    assert.equal(t('後方 07'),numbered);
    assert.equal(t('追光總量'),master);
    assert.ok(t(size).includes(limit));
    assert.ok(t(extension).includes('KHR_test_id'));
    assert.equal(t('春夜星辰.glb'),'春夜星辰.glb');
    for(const label of ['試演','儲存舞台','本機舞台庫無法使用','歌手前方有遮擋，請調整站位或朝向',size,extension]){
      if(code==='zh-TW')assert.equal(t(label),label);
      else assert.notEqual(t(label),label,code+' '+label)
    }
  }
});
