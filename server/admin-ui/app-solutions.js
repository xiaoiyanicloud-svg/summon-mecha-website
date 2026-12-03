/* ── 场景方案 ── */
import { api, esc, toast } from './app-core.js';
var ARTS=['custom','retail','hotel','events','tourism','edu','enterprise','humanoid','service','ai','industrial'];
var solData=[],solDirty=false;
export function renderSolutions(){
  var el=document.getElementById('tab-solutions');
  el.innerHTML='<p style="color:#667085">加载中…</p>';
  api('/api/admin/solutions').then(function(r){
    solData=r.solutions;
    drawSol(el,r.isCustom);
  }).catch(function(e){el.innerHTML='<p style="color:#d64545">'+esc(e.message)+'</p>';});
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
  if(b){b.textContent='保存更改 ●';b.style.background='#d9822b';}
}
function solPreview(i){
  var box=document.querySelector('[data-prevbox="'+i+'"]');
  if(!box)return;
  var img=box.querySelector('img'),hint=box.querySelector('div');
  var inp=document.querySelector('[data-sol="'+i+'"][data-f="img"]');
  var v=inp?inp.value.trim():'';
  if(!v){img.style.display='none';hint.style.display='block';hint.textContent='无图 · 使用左侧所选内置视觉';hint.style.color='#667085';return;}
  img.style.display='block';hint.style.display='none';
  img.src=v;
}
function drawSol(el,isCustom){
  function f(i,c,field,lg,ph,w){
    return '<input data-sol="'+i+'" data-f="'+field+'" data-lg="'+lg+'" value="'+esc((c[field]&&c[field][lg])||'')+'" placeholder="'+ph+'" style="width:100%;'+(w?'flex:'+w:'')+'"/>';
  }
  var h='<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;flex-wrap:wrap;gap:8px;position:sticky;top:0;background:#f5f7fa;padding:8px 0;z-index:5">'
    +'<span style="color:#667085;font-size:13px">共 <b>'+solData.length+'</b> 张 · 保存后前台轮播立即更新 · 图片留空用内置视觉（只传 jpg 也可，前台自动兼容 webp）'
    +(isCustom?' · <button type="button" id="solreset" style="background:none;border:none;padding:0;color:#1B5FD9;cursor:pointer;font:inherit;text-decoration:underline">恢复内置 11 张</button>':' · 当前为内置默认')
    +'</span>'
    +'<span style="display:flex;gap:8px;align-items:center"><span id="solerr" style="color:#d64545;font-size:13px"></span>'
    +'<button class="btn btn--ghost" id="soladd">＋ 添加卡片</button>'
    +'<button class="btn" id="solsave">保存并生效</button></span></div>';
  solData.forEach(function(c,i){
    var miss=solLangMiss(c);
    var name=(c.name&&c.name.zh)||'（未命名）';
    h+='<fieldset style="background:#fff;border:1px solid #e3e8f0;border-radius:12px;padding:0;margin-bottom:14px;overflow:hidden">'
      +'<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:9px 14px;background:#f8fafc;border-bottom:1px solid #eef1f6;flex-wrap:wrap">'
      +'<b style="font-size:14px" data-solname="'+i+'">第 '+(i+1)+' 张 · '+esc(name)+'</b>'
      +'<span style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">'
      +'<span data-solmiss="'+i+'" style="font-size:12px;'+(miss.length?'color:#d9822b':'color:#1a9c5b')+'">'+(miss.length?'待补：'+esc(miss.join('、')):'三语完整 ✓')+'</span>'
      +'<button class="btn btn--ghost" data-act="mv" data-i="'+i+'" data-d="-1" title="上移">↑</button>'
      +'<button class="btn btn--ghost" data-act="mv" data-i="'+i+'" data-d="1" title="下移">↓</button>'
      +'<button class="btn btn--danger" data-act="del" data-i="'+i+'">删除</button></span></div>';
    h+='<div style="display:flex;gap:16px;padding:14px;flex-wrap:wrap;align-items:flex-start">';
    /* 左：三语文案（名称 / 标签+描述 分行，语义分组） */
    h+='<div style="flex:2;min-width:320px">';
    [['zh','中文（前台主语言，必填）','中文名称','如 商业零售 · Retail','中文描述，一句说清价值'],['en','English','English name','Tag in English','English description'],['ja','日本語','日本語名','ラベル','説明文']].forEach(function(L){
      var lg=L[0];
      h+='<div style="margin-bottom:12px;padding-bottom:10px;border-bottom:1px dashed #eef1f6">'
        +'<div style="font-size:12px;color:#667085;margin-bottom:5px">'+L[1]+'</div>'
        +'<div style="display:flex;gap:6px;margin-bottom:6px">'+f(i,c,'name',lg,L[2])+'</div>'
        +'<div style="display:flex;gap:6px">'+f(i,c,'tag',lg,L[3])+f(i,c,'desc',lg,L[4])+'</div></div>';
    });
    h+='</div>';
    /* 右：图片预览 + 视觉配置 */
    h+='<div style="flex:1;min-width:250px;display:flex;gap:12px">';
    h+='<div data-prevbox="'+i+'" style="width:160px;flex:none">'
      +'<img data-prev="'+i+'" alt="预览" style="width:160px;height:110px;object-fit:cover;border:1px solid #e3e8f0;border-radius:8px;background:#f8fafc"/>'
      +'<div style="width:160px;height:110px;border:1px dashed #cbd5e1;border-radius:8px;background:#f8fafc;color:#94a3b8;font-size:12px;align-items:center;justify-content:center;text-align:center;padding:8px;display:none">无图 · 使用内置视觉</div>'
      +'<div style="margin-top:6px"><div style="font-size:12px;color:#667085;margin-bottom:3px">图片路径</div>'
      +'<input data-sol="'+i+'" data-f="img" value="'+esc(c.img||'')+'" placeholder="assets/img/xx.jpg" style="width:100%"/>'
      +'<div style="font-size:11px;color:#94a3b8;margin-top:3px">填错路径时预览会变虚</div></div></div>';
    h+='<div style="flex:1;min-width:140px">'
      +'<div style="margin-bottom:10px"><div style="font-size:12px;color:#667085;margin-bottom:3px">服务模式（角标）</div>'
      +'<select data-sol="'+i+'" data-f="type" style="width:100%">'
      +['rent:可租','sale:可售','custom:可定制'].map(function(o){var p=o.split(':');return '<option value="'+p[0]+'"'+((c.type||'rent')===p[0]?' selected':'')+'>'+p[1]+'</option>';}).join('')+'</select></div>'
      +'<label style="display:flex;align-items:center;gap:6px;margin-bottom:10px;font-size:12px;color:#667085;cursor:pointer">'
      +'<input type="checkbox" data-sol="'+i+'" data-f="robot"'+(c.robot?' checked':'')+' style="width:auto;margin:0">机器人矩阵卡（窄版版式）</label>'
      +'<div><div style="font-size:12px;color:#667085;margin-bottom:3px">内置视觉（无图时显示）</div>'
      +'<select data-sol="'+i+'" data-f="art" style="width:100%">'
      +ARTS.map(function(a){return '<option value="'+a+'"'+((c.art||'custom')===a?' selected':'')+'>'+a+'</option>';}).join('')+'</select>'
      +'<div style="font-size:11px;color:#94a3b8;margin-top:3px">custom=定制/其他，humanoid=人形…</div></div></div>';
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
      img.style.opacity=.18;
    });
    img.addEventListener('load',function(){img.style.opacity=1;});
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
      if(badge){badge.textContent=miss.length?'待补：'+miss.join('、'):'三语完整 ✓';badge.style.color=miss.length?'#d9822b':'#1a9c5b';}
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
        var b=document.getElementById('solsave');b.textContent='保存并生效';b.style.background='';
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
