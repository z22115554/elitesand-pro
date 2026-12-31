'use strict';
// Exercise values that must not become constants in an authored export.
// Uses the same offline frozen stage and candidacy checks as compare.js.
const path=require('node:path');
const assert=require('node:assert/strict');
const {root,commit,source,candidateSource,write,hash}=require('./compare-source');
const {open}=require('./compare-candidate');
const {launch}=require('./compare-stage');
const folder=path.resolve(process.argv[2]||path.join(root,'../alerts-39-all'));
async function run(){
  const base=source(path.join(folder,'baseline')),current=candidateSource();
  const original=await launch(base.frozen),candidate=await launch(current.dir);
  try{
    const D=require(path.join(current.dir,'js/alert-design.js'));
    const catalog=require(path.join(current.dir,'alert-show/catalog.json'));
    const l10n=require(path.join(base.frozen,'js/i18n.js')).catalogs;
    const checks=[
      ['sub-sub-4','ja',{name:'あさひとゆきのながいなまえ'}],
      ['resub-sub-7','en',{name:'New_Viewer 42',months:19,message:'Thank you!'}],
      ['follow-sub-2','ko',{name:'하늘',titleOverride:l10n.ko['alertShow.followTitle']}],
      ['gift-g10-4','zh-CN',{name:'测试小队',n:13}],
      ['gift-g100-0','en',{name:'Stream Lab',n:137}],
      ['raid-r3-0','zh-TW',{name:'星空小隊',n:217}],
      ['raid-r4-0','ja',{name:'青い空',n:627}],
      ['donation-d4-10','zh-TW',{name:'來自南方的雪',amountText:'HK$ 1,238',message:'第一次來聽歌，謝謝你的分享。'}],
    ];
    const result={commit,renderer:hash(JSON.stringify(current.files)),cases:[],different:0};
    for(const [id,lang,custom] of checks){
      const c=structuredClone(base.cases.find(x=>x.id===id));
      Object.assign(c.values,{lang},custom);
      const test={id,values:c.values,times:[.24,.68,.85].map(v=>Math.round(c.duration*v*1000)/1000)};
      for(const mode of ['original','GUI','Code']){
        const file=path.join(folder,mode,id+'.esalert');
        const {design,media,archiveSHA256}=mode==='original'?{}:open(file,D,catalog);
        const stage=design?candidate:original;
        const play=await stage.player(design?{...c,tier:design.tier,variant:design.variant}:c,design,media,!!design);
        try{
          const frames=[];
          for(const t of test.times){
            const {frame}=await play.sample(t);frames.push(frame.rgbaSHA256);
          }
          test[mode]={archiveSHA256,frames};
          if(design)result.different+=frames.filter((v,i)=>v!==test.original.frames[i]).length;
        }finally{await play.close();}
      }
      console.log(id,result.different);
      result.cases.push(test);
      write(path.join(folder,'baseline','alternate-inputs.json'),result);
    }
    assert.equal(result.different,0);
  }finally{await original.close();await candidate.close();base.cleanup();current.cleanup();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
