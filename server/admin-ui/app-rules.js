/* ── 推荐规则 ── */
import { api, esc, toast } from './app-core.js';
export function renderRules(){
  var el=document.getElementById('tab-rules');
  el.innerHTML='<p class="hint">加载中…</p>';
  api('/api/admin/rules').then(function(r){
    /* r.rules 为 null 时用内置默认作编辑起点（不保存就是不改） */
    var rules=(r.rules&&r.rules.length)?r.rules:JSON.parse(JSON.stringify(r.defaults||[]));
    drawRules(el,r,rules);
  }).catch(function(e){el.innerHTML='<p class="danger">'+esc(e.message)+'</p>';});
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
  var h='<div class="toolbar toolbar--sticky">'
    +'<span class="toolbar__group">'
    +'<span class="hint">引擎：'+(eng.llm?'LLM 优先（未命中/失败回落规则）':'纯规则模式')
    +' · 当前 '+(isCustom?'自定义 '+r.rules.length+' 条':'内置默认 4 条')+' · 按顺序匹配，第一条命中即返回</span></span>'
    +'<span class="toolbar__group"><span id="rerr" class="danger-small"></span>'
    +'<button class="btn btn--ghost" id="radd">＋ 添加规则</button>'
    +'<button class="btn" id="rsave">保存并生效</button></span></div>';
  /* AI 召唤链路：谁在回答、熔断是否开着、最近一次远端错误。测试台本身只跑规则。 */
  var pv=eng.provider||{};
  if(pv.chain&&pv.chain.length){
    var NAMES={main:'主库 AI',openai:'LLM',local:'本地规则'};
    h+='<div class="card panel--info"><div class="panel__title">AI 召唤链路（线上请求按顺序尝试，失败即回落到下一环）</div>'
      +'<div class="row row--wrap row--mb">'+pv.chain.map(function(p){return '<span class="chip '+(p==='local'?'chip--muted':'chip--info')+'">'+NAMES[p]+'</span>';}).join('<span class="hint">→</span>')+'</div>';
    (pv.warnings||[]).forEach(function(w){h+='<div class="panel__warning">⚠ '+esc(w)+'</div>';});
    ['main','openai'].forEach(function(k){
      var s=pv[k];if(!s||(!s.ok&&!s.fail&&!s.lastError))return;
      h+='<div class="hint">'+NAMES[k]+'：成功 '+s.ok+' 次 / 失败 '+s.fail+' 次'
        +(s.lastError?' · 最近错误 '+esc(s.lastError)+'（'+esc(s.lastErrorAt||'')+'）':'')
        +(s.openMs>0?' · <span class="danger">熔断中，'+Math.ceil(s.openMs/1000)+' 秒后再试</span>':'')
        +'</div>';
    });
    var tr=eng.traffic||{};
    if(tr.total)h+='<div class="hint">线上样本 '+tr.total+' 次 · 回退率 '+Math.round((tr.fallbackRate||0)*100)+'%'
      +' · 延迟 p50 '+(tr.p50Ms===null?'—':tr.p50Ms+'ms')+' / p95 '+(tr.p95Ms===null?'—':tr.p95Ms+'ms')+'（重启清零）</div>';
    h+='<div class="hint">下方测试台只跑规则，不调用远端 AI；远端返回永远只有四段式，失败不会把错误抛给前台。</div></div>';
  }
  if(eng.rulesError)h+='<div class="card panel--danger">'
    +'<b>规则文件无效，当前使用内置 4 条兜底</b>'
    +'<div class="hint danger mt-6">'+esc(eng.rulesError)+'</div></div>';
  /* 测试台 */
  h+='<div class="card panel--success"><h3>🧪 规则测试台</h3>'
    +'<div class="form-grid form-grid--center">'
    +'<input id="rtneed" class="grow-260" placeholder="输入一条客户需求原文，如：我需要机器人用于迪拜酒店接待"/>'
    +'<button class="btn btn--ghost" id="rtest">测试匹配</button></div>'
    +'<div id="rtout" class="test-output is-hidden"></div>'
    +'<div class="hint mt-6">与线上 AI 召唤同引擎干跑；注意：当前编辑但未保存的规则不参与测试，先保存再测。</div></div>';
  /* 规则卡列表 */
  h+='<div id="rlist">';
  rules.forEach(function(rule,i){
    var miss=ruleLangMiss(rule);
    var rxok=true,rxmsg='';
    try{new RegExp(rule.test,'i');}catch(e){rxok=false;rxmsg=e.message;}
    h+='<fieldset class="rule-card">'
      +'<div class="rule-card__head">'
      +'<b class="rule-card__title" data-rulename="'+i+'">第 '+(i+1)+' 条 · '+esc((rule.test||'').slice(0,30))+'</b>'
      +'<span class="toolbar__group">'
      +'<span data-rumiss="'+i+'" class="miss '+(miss.length?'is-warn':'is-ok')+'">'+(miss.length?'待补：'+esc(miss.join('、')):'三语完整 ✓')+'</span>'
      +'<button class="btn btn--ghost" data-ract="mv" data-i="'+i+'" data-d="-1" title="上移">↑</button>'
      +'<button class="btn btn--ghost" data-ract="mv" data-i="'+i+'" data-d="1" title="下移">↓</button>'
      +'<button class="btn btn--danger" data-ract="del" data-i="'+i+'">删除</button></span></div>';
    /* 触发正则 */
    h+='<div class="rule-field"><div class="rule-label">触发关键词（正则表达式，不区分大小写；用 | 分隔多个词）</div>'
      +'<input data-rule="'+i+'" data-rf="test" class="input-code" value="'+esc(rule.test||'')+'"/>'
      +'<div data-rxerr="'+i+'" class="rule-error'+(rxok?' is-hidden':'')+'">'+esc(rxmsg)+'</div></div>';
    /* 四字段 × 三语 */
    var FIELDS=[['robot','机器人配置','迎宾服务机器人 ×2'],['scene','部署场景','购物中心中庭'],['deploy','部署计划','开业前 3 天进场调试'],['delivery','服务包含','含操作员与远程运维']];
    var LANGS=[['zh','中文'],['en','English'],['ja','日本語']];
    h+='<div class="rule-card__body">';
    FIELDS.forEach(function(F){
      h+='<div class="rule-group">'
        +'<div class="rule-label">'+F[1]+'</div>';
      LANGS.forEach(function(L){
        var v=(rule.result&&rule.result[F[0]]&&rule.result[F[0]][L[0]])||'';
        h+='<div class="rule-row">'
          +'<span class="rule-lang">'+L[1].slice(0,2)+'</span>'
          +'<input data-rule="'+i+'" data-rf="result" data-rk="'+F[0]+'" data-lg="'+L[0]+'" value="'+esc(v)+'" placeholder="'+F[2]+'"/></div>';
      });
      h+='</div>';
    });
    h+='</div></fieldset>';
  });
  if(!isCustom)h+='<p class="hint mb-14">你正在编辑内置默认 4 条的副本（商场/酒店/展会/工业）。点「保存并生效」后即成为自定义规则覆盖内置；想回到内置，用恢复内置或清空保存。</p>';
  h+='</div>';
  el.innerHTML=h;

  /* 数据同步 + 实时校验 */
  function sync(inp){
    var i=+inp.dataset.rule,f=inp.dataset.rf;
    if(!rules[i])return;
    if(f==='test'){rules[i].test=inp.value;
      var ok=true,msg='';try{new RegExp(inp.value,'i');}catch(e){ok=false;msg=e.message;}
      var errEl=el.querySelector('[data-rxerr="'+i+'"]');if(errEl){errEl.textContent=msg;errEl.classList.toggle('is-hidden',ok);}
      var nm=el.querySelector('[data-rulename="'+i+'"]');if(nm)nm.textContent='第 '+(i+1)+' 条 · '+inp.value.slice(0,30);
    }else if(f==='result'){
      var k=inp.dataset.rk,lg=inp.dataset.lg;
      rules[i].result=rules[i].result||{};
      rules[i].result[k]=rules[i].result[k]||{};
      rules[i].result[k][lg]=inp.value;
    }
    var miss=ruleLangMiss(rules[i]);
    var badge=el.querySelector('[data-rumiss="'+i+'"]');
    if(badge){
      badge.textContent=miss.length?'待补：'+miss.join('、'):'三语完整 ✓';
      badge.classList.toggle('is-warn',!!miss.length);
      badge.classList.toggle('is-ok',!miss.length);
    }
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
    if(!need){out.classList.remove('is-hidden');out.innerHTML='<p class="danger">先输入需求文本</p>';return;}
    out.classList.remove('is-hidden');
    out.innerHTML='<p class="hint">匹配中…</p>';
    api('/api/admin/rules/test',{method:'POST',body:JSON.stringify({need:need})}).then(function(res){
      var rr=res.result||{};
      var hitTxt=res.hit>=0?('命中第 '+(res.hit+1)+' 条（共 '+res.total+' 条）'):'未命中任何规则 → 走通用兜底方案';
      out.innerHTML='<div class="row row--wrap row--mb">'
        +'<span class="chip '+(res.hit>=0?'chip--success':'chip--warn')+'">'+hitTxt+'</span>'
        +'<span class="chip chip--info">'+(res.llm?'LLM 已接入（线上优先 LLM）':'纯规则模式')+'</span>'
        +'<span class="chip chip--muted">'+(res.custom?'自定义规则':'内置默认规则')+'</span>'
        +(res.timeout?'<span class="chip chip--danger">正则超时，已回落内置规则</span>':'')+'</div>'
        +'<table class="table table--compact test-table">'
        +[['机器人配置','robot'],['部署场景','scene'],['部署计划','deploy'],['服务包含','delivery']].map(function(F){
          var v=rr[F[1]];
          return '<tr><td class="cell-key">'+F[0]+'</td><td>'+esc(typeof v==='string'?v:(v&&v.zh)||'—')+'</td></tr>';
        }).join('')+'</table>';
    }).catch(function(e){out.innerHTML='<p class="danger">'+esc(e.message)+'</p>';});
  };
  document.getElementById('rtneed').addEventListener('keydown',function(e){if(e.key==='Enter')document.getElementById('rtest').click();});
}
var rDirty=false;
function rMarkDirty(){
  rDirty=true;
  var b=document.getElementById('rsave');
  if(b){b.textContent='保存更改 ●';b.classList.add('btn--dirty');}
}
