/* ── 推荐规则 ── */
import { api, esc } from './app-core.js';
export function renderRules(){
  var el=document.getElementById('tab-rules');
  el.innerHTML='<p class="hint">加载中…</p>';
  api('/api/admin/rules').then(function(r){
    /* r.rules 为 null 时用内置默认作编辑起点（不保存就是不改） */
    var rules=(r.rules&&r.rules.length)?r.rules:JSON.parse(JSON.stringify(r.defaults||[]));
    drawRules(el,r,rules);
  }).catch(function(e){el.innerHTML='<p style="color:#d64545">'+esc(e.message)+'</p>';});
}
function ruleLangMiss(rule){
  var miss=[],F={robot:'机器人配置',scene:'部署场景',deploy:'部署计划',delivery:'服务包含'};
  Object.keys(F).forEach(function(k){
    ['zh','en','ja'].forEach(function(lg){
      if(!(rule.result&&rule.result[k]&&rule.result[k][lg]))miss.push(F[k]+'·'+lg);
    });
  });
  return miss;
}
function drawRules(el,r,rules){
  var eng=r.engine||{};
  var isCustom=!!(r.rules&&r.rules.length);
  var h='<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;flex-wrap:wrap;gap:8px;position:sticky;top:0;background:#f5f7fa;padding:8px 0;z-index:5">'
    +'<span style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">'
    +'<span class="hint">引擎：'+(eng.llm?'LLM 优先（未命中/失败回落规则）':'纯规则模式')
    +' · 当前 '+(isCustom?'自定义 '+r.rules.length+' 条':'内置默认 4 条')+' · 按顺序匹配，第一条命中即返回</span></span>'
    +'<span style="display:flex;gap:8px;align-items:center"><span id="rerr" style="color:#d64545;font-size:13px"></span>'
    +'<button class="btn btn--ghost" id="radd">＋ 添加规则</button>'
    +'<button class="btn" id="rsave">保存并生效</button></span></div>';
  if(eng.rulesError)h+='<div class="card" style="border-left:3px solid #d64545;margin-bottom:16px">'
    +'<b>规则文件无效，当前使用内置 4 条兜底</b>'
    +'<div class="hint" style="margin-top:4px;color:#d64545">'+esc(eng.rulesError)+'</div></div>';
  /* 测试台 */
  h+='<div class="card" style="border-left:3px solid #1a9c5b;margin-bottom:16px"><h3>🧪 规则测试台</h3>'
    +'<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">'
    +'<input id="rtneed" placeholder="输入一条客户需求原文，如：我需要机器人用于迪拜酒店接待" style="flex:1;min-width:260px"/>'
    +'<button class="btn btn--ghost" id="rtest">测试匹配</button></div>'
    +'<div id="rtout" style="margin-top:10px;display:none"></div>'
    +'<div class="hint" style="margin-top:6px">与线上 AI 召唤同引擎干跑；注意：当前编辑但未保存的规则不参与测试，先保存再测。</div></div>';
  /* 规则卡列表 */
  h+='<div id="rlist">';
  rules.forEach(function(rule,i){
    var miss=ruleLangMiss(rule);
    var rxok=true,rxmsg='';
    try{new RegExp(rule.test,'i');}catch(e){rxok=false;rxmsg=e.message;}
    h+='<fieldset style="background:#fff;border:1px solid #e3e8f0;border-radius:12px;padding:0;margin-bottom:14px;overflow:hidden">'
      +'<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:9px 14px;background:#f8fafc;border-bottom:1px solid #eef1f6;flex-wrap:wrap">'
      +'<b style="font-size:14px" data-rulename="'+i+'">第 '+(i+1)+' 条 · '+esc((rule.test||'').slice(0,30))+'</b>'
      +'<span style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">'
      +'<span data-rumiss="'+i+'" style="font-size:12px;'+(miss.length?'color:#d9822b':'color:#1a9c5b')+'">'+(miss.length?'待补：'+esc(miss.join('、')):'三语完整 ✓')+'</span>'
      +'<button class="btn btn--ghost" data-ract="mv" data-i="'+i+'" data-d="-1" title="上移">↑</button>'
      +'<button class="btn btn--ghost" data-ract="mv" data-i="'+i+'" data-d="1" title="下移">↓</button>'
      +'<button class="btn btn--danger" data-ract="del" data-i="'+i+'">删除</button></span></div>';
    /* 触发正则 */
    h+='<div style="padding:12px 14px 4px"><div style="font-size:12px;color:#667085;margin-bottom:4px">触发关键词（正则表达式，不区分大小写；用 | 分隔多个词）</div>'
      +'<input data-rule="'+i+'" data-rf="test" value="'+esc(rule.test||'')+'" style="font-family:Consolas,monospace"/>'
      +'<div data-rxerr="'+i+'" style="font-size:11px;color:#d64545;margin-top:3px;'+(rxok?'display:none':'')+'">'+esc(rxmsg)+'</div></div>';
    /* 四字段 × 三语 */
    var FIELDS=[['robot','机器人配置','迎宾服务机器人 ×2'],['scene','部署场景','购物中心中庭'],['deploy','部署计划','开业前 3 天进场调试'],['delivery','服务包含','含操作员与远程运维']];
    var LANGS=[['zh','中文'],['en','English'],['ja','日本語']];
    h+='<div style="padding:10px 14px 14px">';
    FIELDS.forEach(function(F){
      h+='<div style="margin-bottom:10px;padding-bottom:8px;border-bottom:1px dashed #eef1f6">'
        +'<div style="font-size:12px;color:#667085;margin-bottom:4px">'+F[1]+'</div>';
      LANGS.forEach(function(L){
        var v=(rule.result&&rule.result[F[0]]&&rule.result[F[0]][L[0]])||'';
        h+='<div style="display:flex;gap:6px;margin-bottom:5px;align-items:center">'
          +'<span style="flex:none;width:26px;font-size:12px;color:#94a3b8">'+L[1].slice(0,2)+'</span>'
          +'<input data-rule="'+i+'" data-rf="result" data-rk="'+F[0]+'" data-lg="'+L[0]+'" value="'+esc(v)+'" placeholder="'+F[2]+'"/></div>';
      });
      h+='</div>';
    });
    h+='</div></fieldset>';
  });
  if(!isCustom)h+='<p class="hint" style="margin-bottom:14px">你正在编辑内置默认 4 条的副本（商场/酒店/展会/工业）。点「保存并生效」后即成为自定义规则覆盖内置；想回到内置，用恢复内置或清空保存。</p>';
  h+='</div>';
  el.innerHTML=h;

  /* 数据同步 + 实时校验 */
  function sync(inp){
    var i=+inp.dataset.rule,f=inp.dataset.rf;
    if(!rules[i])return;
    if(f==='test'){rules[i].test=inp.value;
      var ok=true,msg='';try{new RegExp(inp.value,'i');}catch(e){ok=false;msg=e.message;}
      var errEl=el.querySelector('[data-rxerr="'+i+'"]');if(errEl){errEl.textContent=msg;errEl.style.display=ok?'none':'';}
      var nm=el.querySelector('[data-rulename="'+i+'"]');if(nm)nm.textContent='第 '+(i+1)+' 条 · '+inp.value.slice(0,30);
    }else if(f==='result'){
      var k=inp.dataset.rk,lg=inp.dataset.lg;
      rules[i].result=rules[i].result||{};
      rules[i].result[k]=rules[i].result[k]||{};
      rules[i].result[k][lg]=inp.value;
    }
    var miss=ruleLangMiss(rules[i]);
    var badge=el.querySelector('[data-rumiss="'+i+'"]');
    if(badge){badge.textContent=miss.length?'待补：'+miss.join('、'):'三语完整 ✓';badge.style.color=miss.length?'#d9822b':'#1a9c5b';}
    rMarkDirty();
  }
  el.querySelectorAll('[data-rule]').forEach(function(inp){
    inp.addEventListener('input',function(){sync(inp);});
  });
  /* 操作委托（赋值式，防叠加） */
  el.onclick=function(ev){
    var b=ev.target.closest?ev.target.closest('[data-ract]'):null;
    if(!b)return;
    var i=+b.dataset.i,act=b.dataset.ract;
    if(act==='mv'){
      var j=i+(+b.dataset.d);
      if(j<0||j>=rules.length)return;
      var t=rules[i];rules[i]=rules[j];rules[j]=t;
      drawRules(el,r,rules);rMarkDirty();
    }else if(act==='del'){
      if(!confirm('删除第 '+(i+1)+' 条规则？保存后生效。'))return;
      rules.splice(i,1);drawRules(el,r,rules);rMarkDirty();
    }
  };
  document.getElementById('radd').onclick=function(){
    rules.push({test:'新关键词|another',result:{robot:{zh:'',en:'',ja:''},scene:{zh:'',en:'',ja:''},deploy:{zh:'',en:'',ja:''},delivery:{zh:'',en:'',ja:''}}});
    drawRules(el,r,rules);rMarkDirty();
    window.scrollTo(0,document.body.scrollHeight);
  };
  document.getElementById('rsave').onclick=function(){
    var errEl=document.getElementById('rerr');errEl.textContent='';
    for(var i=0;i<rules.length;i++){
      try{new RegExp(rules[i].test,'i');}catch(e){errEl.textContent='第 '+(i+1)+' 条正则无效：'+e.message;return;}
      var miss=ruleLangMiss(rules[i]);
      if(miss.length){errEl.textContent='第 '+(i+1)+' 条待补：'+miss.join('、');return;}
    }
    api('/api/admin/rules',{method:'PUT',body:JSON.stringify({rules:rules})})
      .then(function(){toast('规则已保存并生效，测试台可用最新规则');renderRules();})
      .catch(function(e){errEl.textContent=e.message;});
  };
  /* 测试台 */
  document.getElementById('rtest').onclick=function(){
    var need=document.getElementById('rtneed').value.trim();
    var out=document.getElementById('rtout');
    if(!need){out.style.display='block';out.innerHTML='<p style="color:#d64545">先输入需求文本</p>';return;}
    out.style.display='block';
    out.innerHTML='<p class="hint">匹配中…</p>';
    api('/api/admin/rules/test',{method:'POST',body:JSON.stringify({need:need})}).then(function(res){
      var rr=res.result||{};
      var hitTxt=res.hit>=0?('命中第 '+(res.hit+1)+' 条（共 '+res.total+' 条）'):'未命中任何规则 → 走通用兜底方案';
      out.innerHTML='<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px">'
        +'<span style="font-size:12px;padding:3px 10px;border-radius:20px;background:'+(res.hit>=0?'#e8f7ee;color:#1a9c5b':'#fdf2e3;color:#d9822b')+'">'+hitTxt+'</span>'
        +'<span style="font-size:12px;padding:3px 10px;border-radius:20px;background:#eef4ff;color:#1B5FD9">'+(res.llm?'LLM 已接入（线上优先 LLM）':'纯规则模式')+'</span>'
        +'<span style="font-size:12px;padding:3px 10px;border-radius:20px;background:#f0f3f8;color:#667085">'+(res.custom?'自定义规则':'内置默认规则')+'</span>'
        +(res.timeout?'<span style="font-size:12px;padding:3px 10px;border-radius:20px;background:#fdecec;color:#d64545">正则超时，已回落内置规则</span>':'')+'</div>'
        +'<table style="width:100%;border-collapse:collapse;font-size:13px">'
        +[['机器人配置','robot'],['部署场景','scene'],['部署计划','deploy'],['服务包含','delivery']].map(function(F){
          var v=rr[F[1]];
          return '<tr><td style="padding:5px 8px;color:#667085;white-space:nowrap;width:90px">'+F[0]+'</td><td style="padding:5px 8px">'+esc(typeof v==='string'?v:(v&&v.zh)||'—')+'</td></tr>';
        }).join('')+'</table>';
    }).catch(function(e){out.innerHTML='<p style="color:#d64545">'+esc(e.message)+'</p>';});
  };
  document.getElementById('rtneed').addEventListener('keydown',function(e){if(e.key==='Enter')document.getElementById('rtest').click();});
}
var rDirty=false;
function rMarkDirty(){
  rDirty=true;
  var b=document.getElementById('rsave');
  if(b){b.textContent='保存更改 ●';b.style.background='#d9822b';}
}
