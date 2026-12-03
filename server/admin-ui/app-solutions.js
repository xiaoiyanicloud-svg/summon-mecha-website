/* ── 场景方案 ── */
import { api, esc, toast } from './app-core.js';
var ARTS=['custom','retail','hotel','events','tourism','edu','enterprise','humanoid','service','ai','industrial'];
var solData=[],solDirty=false;
export function renderSolutions(){
  var el=document.getElementById('tab-solutions');
  el.innerHTML='<p class="hint">加载中…</p>';
  api('/api/admin/solutions').then(function(r){
    solData=r.solutions;
    drawSol(el,r.isCustom);
  }).catch(function(e){el.innerHTML='<p class="danger">'+esc(e.message)+'</p>';});
}
/* 三语完整度：返回缺失项文案数组 */
function solLangMiss(c){
  var miss=[];
  [['zh','中文名','中文描述'],['en','英文名','英文描述'],['ja','日文名','日文描述']].forEach(function(L){
    if(!(c.name&&c.name[L[0]]))miss.push(L[1]);
    if(!(c.desc&&c.desc[L[0]]))miss.push(L[2]);
  });
  return miss;
}
function solMarkDirty(){
  solDirty=true;
  var b=document.getElementById('solsave');
  if(b){b.textContent='保存更改 ●';b.classList.add('btn--dirty');}
}
function solPreview(i){
  var box=document.querySelector('[data-prevbox="'+i+'"]');
  if(!box)return;
  var img=box.querySelector('img'),hint=box.querySelector('.sol-preview__empty');
  var inp=document.querySelector('[data-sol="'+i+'"][data-f="img"]');
  var v=inp?inp.value.trim():'';
  if(!v){img.classList.add('is-hidden');hint.classList.add('is-visible');hint.textContent='无图 · 使用左侧所选内置视觉';return;}
  img.classList.remove('is-hidden');hint.classList.remove('is-visible');
  img.src=v;
}
function drawSol(el,isCustom){
  function f(i,c,field,lg,ph){
    return '<input data-sol="'+i+'" data-f="'+field+'" data-lg="'+lg+'" class="w-full" value="'+esc((c[field]&&c[field][lg])||'')+'" placeholder="'+ph+'"/>';
  }
  var h='<div class="toolbar toolbar--sticky">'
    +'<span class="muted-text">共 <b>'+solData.length+'</b> 张 · 保存后前台轮播立即更新 · 图片留空用内置视觉（只传 jpg 也可，前台自动兼容 webp）'
    +(isCustom?' · <button type="button" id="solreset" class="btn-link">恢复内置 11 张</button>':' · 当前为内置默认')
    +'</span>'
    +'<span class="toolbar__group"><span id="solerr" class="danger-small"></span>'
    +'<button class="btn btn--ghost" id="soladd">＋ 添加卡片</button>'
    +'<button class="btn" id="solsave">保存并生效</button></span></div>';
  solData.forEach(function(c,i){
    var miss=solLangMiss(c);
    var name=(c.name&&c.name.zh)||'（未命名）';
    h+='<fieldset class="rule-card">'
      +'<div class="rule-card__head">'
      +'<b class="rule-card__title" data-solname="'+i+'">第 '+(i+1)+' 张 · '+esc(name)+'</b>'
      +'<span class="toolbar__group">'
      +'<span data-solmiss="'+i+'" class="miss '+(miss.length?'is-warn':'is-ok')+'">'+(miss.length?'待补：'+esc(miss.join('、')):'三语完整 ✓')+'</span>'
      +'<button class="btn btn--ghost" data-act="mv" data-i="'+i+'" data-d="-1" title="上移">↑</button>'
      +'<button class="btn btn--ghost" data-act="mv" data-i="'+i+'" data-d="1" title="下移">↓</button>'
      +'<button class="btn btn--danger" data-act="del" data-i="'+i+'">删除</button></span></div>';
    h+='<div class="sol-card__body">';
    /* 左：三语文案（名称 / 标签+描述 分行，语义分组） */
    h+='<div class="sol-main">';
    [['zh','中文（前台主语言，必填）','中文名称','如 商业零售 · Retail','中文描述，一句说清价值'],['en','English','English name','Tag in English','English description'],['ja','日本語','日本語名','ラベル','説明文']].forEach(function(L){
      var lg=L[0];
      h+='<div class="sol-section">'
        +'<div class="sol-label">'+L[1]+'</div>'
        +'<div class="rule-row">'+f(i,c,'name',lg,L[2])+'</div>'
        +'<div class="rule-row">'+f(i,c,'tag',lg,L[3])+f(i,c,'desc',lg,L[4])+'</div></div>';
    });
    h+='</div>';
    /* 右：图片预览 + 视觉配置 */
    h+='<div class="sol-side">';
    h+='<div class="sol-preview" data-prevbox="'+i+'">'
      +'<img data-prev="'+i+'" class="sol-preview__img" alt="预览"/>'
      +'<div class="sol-preview__empty">无图 · 使用内置视觉</div>'
      +'<div class="sol-preview__note"><div class="sol-label">图片路径</div>'
      +'<input data-sol="'+i+'" data-f="img" class="w-full" value="'+esc(c.img||'')+'" placeholder="assets/img/xx.jpg"/>'
      +'<div class="sol-note">填错路径时预览会变虚</div></div></div>';
    h+='<div class="sol-visual">'
      +'<div class="mb-10"><div class="sol-label">服务模式（角标）</div>'
      +'<select data-sol="'+i+'" data-f="type" class="w-full">'
      +['rent:可租','sale:可售','custom:可定制'].map(function(o){var p=o.split(':');return '<option value="'+p[0]+'"'+((c.type||'rent')===p[0]?' selected':'')+'>'+p[1]+'</option>';}).join('')+'</select></div>'
      +'<label class="sol-check">'
      +'<input type="checkbox" data-sol="'+i+'" data-f="robot"'+(c.robot?' checked':'')+'>机器人矩阵卡（窄版版式）</label>'
      +'<div><div class="sol-label">内置视觉（无图时显示）</div>'
      +'<select data-sol="'+i+'" data-f="art" class="w-full">'
      +ARTS.map(function(a){return '<option value="'+a+'"'+((c.art||'custom')===a?' selected':'')+'>'+a+'</option>';}).join('')+'</select>'
      +'<div class="sol-note">custom=定制/其他，humanoid=人形…</div></div></div>';
    h+='</div></div></fieldset>';
  });
  el.innerHTML=h;
  /* 图片预览初始态 + 错误反馈 */
  solData.forEach(function(c,i){
    var img=el.querySelector('[data-prev="'+i+'"]');
    if(!img)return;
    solPreview(i);
    img.addEventListener('error',function(){
      if(!img.getAttribute('src'))return;
      img.classList.add('is-dim');
    });
    img.addEventListener('load',function(){img.classList.remove('is-dim');});
  });
  /* 输入联动：同步数据 + 预览 + 完整度徽标 + 标题 */
  el.querySelectorAll('[data-sol]').forEach(function(inp){
    inp.addEventListener('input',function(){
      var i=+inp.dataset.sol,f=inp.dataset.f,lg=inp.dataset.lg;
      if(!solData[i])return;
      if(inp.type==='checkbox'){solData[i][f]=inp.checked;solMarkDirty();return;}
      if(lg){solData[i][f]=solData[i][f]||{};solData[i][f][lg]=inp.value;}
      else solData[i][f]=inp.value.trim();
      if(f==='img')solPreview(i);
      if(lg==='zh'&&f==='name'){
        var nm=el.querySelector('[data-solname="'+i+'"]');
        if(nm)nm.textContent='第 '+(i+1)+' 张 · '+(inp.value||'（未命名）');
      }
      var miss=solLangMiss(solData[i]);
      var badge=el.querySelector('[data-solmiss="'+i+'"]');
      if(badge){
        badge.textContent=miss.length?'待补：'+miss.join('、'):'三语完整 ✓';
        badge.classList.toggle('is-warn',!!miss.length);
        badge.classList.toggle('is-ok',!miss.length);
      }
      solMarkDirty();
    });
  });
  /* 操作按钮：事件委托（不用内联 onclick，免转义坑） */
  el.onclick=function(ev){
    var b=ev.target.closest?ev.target.closest('[data-act]'):null;
    if(!b)return;
    var i=+b.dataset.i,act=b.dataset.act;
    if(act==='mv'){
      var j=i+(+b.dataset.d);
      if(j<0||j>=solData.length)return;
      var t=solData[i];solData[i]=solData[j];solData[j]=t;
      drawSol(el,isCustom);solMarkDirty();
    }else if(act==='del'){
      if(!confirm('删除卡片「'+((solData[i].name&&solData[i].name.zh)||'未命名')+'」？保存后生效。'))return;
      solData.splice(i,1);drawSol(el,isCustom);solMarkDirty();
    }
  };
  document.getElementById('soladd').onclick=function(){
    solData.push({type:'rent',robot:false,art:'custom',img:'',tag:{zh:'',en:'',ja:''},name:{zh:'',en:'',ja:''},desc:{zh:'',en:'',ja:''}});
    drawSol(el,isCustom);solMarkDirty();
    window.scrollTo(0,document.body.scrollHeight);
  };
  document.getElementById('solsave').onclick=function(){
    var errEl=document.getElementById('solerr');errEl.textContent='';
    var missAll=[];
    solData.forEach(function(c,i){var m=solLangMiss(c);if(m.length)missAll.push('第 '+(i+1)+' 张缺 '+m.join('、'));});
    if(missAll.length){errEl.textContent='三种语言都要填：'+missAll.join('；');return;}
    api('/api/admin/solutions',{method:'PUT',body:JSON.stringify({solutions:solData})})
      .then(function(){toast('场景方案已保存，前台已生效');solDirty=false;
        var b=document.getElementById('solsave');b.textContent='保存并生效';b.classList.remove('btn--dirty');
        renderSolutions();})
      .catch(function(e){errEl.textContent=e.message;});
  };
  var rs=document.getElementById('solreset');
  if(rs)rs.onclick=function(){
    if(!confirm('恢复为内置 11 张默认卡片？当前自定义将被覆盖。'))return;
    api('/api/admin/solutions',{method:'PUT',body:JSON.stringify({solutions:[]})})
      .then(function(){toast('已恢复内置默认');solDirty=false;renderSolutions();}).catch(function(e){toast(e.message);});
  };
}
