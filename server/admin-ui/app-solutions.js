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
function cardSelect(i,field,label,value,options){
  var entries=Object.entries(options).map(function(pair){
    return '<option value="'+pair[0]+'"'+(pair[0]===value?' selected':'')+'>'+pair[1]+'</option>';
  });
  return '<label>'+label+'<select class="w-full" data-sol="'+i+'" data-f="'+field+'">'+entries.join('')+'</select></label>';
}

function showOrder(){
  var visible=solData.filter(function(c){return !c.market || c.market==='all' || c.market==='US';});
  visible.sort(function(a,b){return (a.usRank||99)-(b.usRank||99);});
  var groups=[false,true].map(function(robot){
    return visible.filter(function(c){return !!c.robot===robot;}).map(function(c){return c.name.zh;}).join(' → ')||'—';
  });
  document.getElementById('solOrder').textContent='美国场景 · '+groups[0]+' ｜ 美国设备 · '+groups[1];
}

function drawSol(el,isCustom){
  function f(i,c,field,lg,ph){
    return '<input data-sol="'+i+'" data-f="'+field+'" data-lg="'+lg+'" class="w-full" value="'+esc((c[field]&&c[field][lg])||'')+'" placeholder="'+ph+'"/>';
  }
  var h='<div class="toolbar toolbar--sticky">'
    +'<span class="muted-text">共 <b>'+solData.length+'</b> 张 · 保存后前台轮播立即更新 · 图片留空用内置视觉（只传 jpg 也可，前台自动兼容 webp）'
    +(isCustom?' · <button type="button" id="solreset" class="btn-link">恢复内置</button>':' · 当前为内置默认')
    +'</span>'
    +'<span class="toolbar__group"><span id="solerr" class="danger-small"></span>'
    +'<button class="btn btn--ghost" id="soladd">＋ 添加卡片</button>'
    +'<button class="btn" id="solsave">保存并生效</button></span></div>';
  h+='<p id="solOrder" class="hint"></p>';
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
      +'<label>卡片 ID<input class="w-full" data-sol="'+i+'" data-f="id" value="'+esc(c.id||'')+'"'+(c.id?' readonly':'')+'></label>'
      +cardSelect(i,'market','展示地区',c.market||'all',{all:'全部',US:'仅美国',global:'仅全球默认',hidden:'下架'})
      +'<label>美国排序（1–99）<input type="number" min="1" max="99" class="w-full" data-sol="'+i+'" data-f="usRank" value="'+esc(String(c.usRank||''))+'"></label>'
      +cardSelect(i,'flow','小召首问',c.flow||'',{'':'自动',rent:'租赁',buy:'选购',skills:'技能升级',develop:'开发',parts:'配件',support:'运维',events:'展会',enterprise:'活动',education:'教育',cleaning:'清洁',retail:'零售',warehouse:'仓储',hospitality:'酒店',restaurant:'餐饮',automation:'工业',healthcare:'医疗配送',other:'其他'})
      +cardSelect(i,'action','按钮',c.action||'',{'':'自动',ask:'咨询方案',check:'评估兼容性',plan:'策划活动',lab:'规划实验室',device:'咨询机型'})
      +'<label><input type="checkbox" data-sol="'+i+'" data-f="assessment"'+(c.assessment?' checked':'')+'>仅咨询评估（隐藏租售角标）</label>'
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
  showOrder();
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
      if(inp.type==='checkbox'){solData[i][f]=inp.checked;showOrder();solMarkDirty();return;}
      if(lg){solData[i][f]=solData[i][f]||{};solData[i][f][lg]=inp.value;}
      else if(!inp.value && ['usRank','flow','action','id'].includes(f))delete solData[i][f];
      else solData[i][f]=f==='usRank'?Number(inp.value):inp.value.trim();
      showOrder();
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
    solData.push({market:'hidden',assessment:true,type:'rent',robot:false,art:'custom',img:'',tag:{zh:'',en:'',ja:''},name:{zh:'',en:'',ja:''},desc:{zh:'',en:'',ja:''}});
    drawSol(el,isCustom);solMarkDirty();
    window.scrollTo(0,document.body.scrollHeight);
  };
  document.getElementById('solsave').onclick=function(){
    var errEl=document.getElementById('solerr');errEl.textContent='';
    var missAll=[];
    solData.forEach(function(c,i){var m=solLangMiss(c);if(m.length)missAll.push('第 '+(i+1)+' 张缺 '+m.join('、'));});
    if(missAll.length){errEl.textContent='三种语言都要填：'+missAll.join('；');return;}
    solData.forEach(function(c){
      if(!c.id)c.id='card-'+crypto.getRandomValues(new Uint32Array(2)).join('-');
    });
    api('/api/admin/solutions',{method:'PUT',body:JSON.stringify({solutions:solData})})
      .then(function(){toast('场景方案已保存，前台已生效');solDirty=false;
        var b=document.getElementById('solsave');b.textContent='保存并生效';b.classList.remove('btn--dirty');
        renderSolutions();})
      .catch(function(e){errEl.textContent=e.message;});
  };
  var rs=document.getElementById('solreset');
  if(rs)rs.onclick=function(){
    if(!confirm('恢复为内置默认卡片？当前自定义将被覆盖。'))return;
    api('/api/admin/solutions',{method:'PUT',body:JSON.stringify({solutions:[]})})
      .then(function(){toast('已恢复内置默认');solDirty=false;renderSolutions();}).catch(function(e){toast(e.message);});
  };
}
