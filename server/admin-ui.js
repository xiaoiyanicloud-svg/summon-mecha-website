/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/admin-ui.js
   管理后台页面（登录页 + 单文件控制台，内联样式与脚本，无外部依赖）
   ═══════════════════════════════════════════════════════════ */
'use strict';

const BASE_CSS = `
*{box-sizing:border-box;margin:0;padding:0}
body{font:14px/1.6 "Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;background:#f5f7fa;color:#1c1f26;min-height:100vh}
a{color:#1B5FD9}
.btn{display:inline-block;border:0;border-radius:8px;padding:9px 18px;font-size:14px;cursor:pointer;background:#2F80FF;color:#fff}
.btn:hover{background:#1B5FD9}
.btn--ghost{background:#fff;color:#1c1f26;border:1px solid #d8dee8}
.btn--ghost:hover{background:#f0f3f8}
.btn--danger{background:#fff;color:#d64545;border:1px solid #eecaca}
.btn--danger:hover{background:#fdf2f2}
input,textarea,select{font:inherit;border:1px solid #d8dee8;border-radius:8px;padding:8px 10px;background:#fff;width:100%}
textarea{resize:vertical}
.wrap{max-width:1080px;margin:0 auto;padding:24px 20px}
@media (max-width:720px){
  .wrap{padding:16px 12px}
  .pcard,.faq__item{padding:16px}
  #tabs{flex-wrap:wrap}
  input,select,textarea{font-size:16px}
  table{font-size:12px}
  .btn{padding:8px 14px}
}
`;

function page(inner, script) {
  return '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"/>'
    + '<meta name="viewport" content="width=device-width, initial-scale=1"/>'
    + '<meta name="robots" content="noindex,nofollow"/>'
    + '<title>管理后台 · SUMMON MECHA</title><style>' + BASE_CSS + '</style></head>'
    + '<body>' + inner + '<script>' + script + '<\/script></body></html>';
}

/* ── 登录页 ── */
function loginPage() {
  return page(
    '<div class="wrap" style="max-width:400px;margin-top:12vh;text-align:center">'
    + '<h1 style="font-size:22px;margin-bottom:6px">SUMMON MECHA</h1>'
    + '<p style="color:#667085;margin-bottom:24px">管理后台 · 请输入口令</p>'
    + '<input type="password" id="pw" placeholder="管理口令" style="text-align:center;margin-bottom:12px"/>'
    + '<button class="btn" id="go" style="width:100%">进入后台</button>'
    + '<p id="err" style="color:#d64545;margin-top:12px;min-height:20px"></p>'
    + '</div>',
    'var pw=document.getElementById("pw"),err=document.getElementById("err");'
    + 'function go(){fetch("/api/admin/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({password:pw.value})})'
    + '.then(function(r){if(r.ok){location.href="/admin";}else{return r.json().then(function(j){err.textContent=j.error||"登录失败";});}})'
    + '.catch(function(e){err.textContent="网络错误";});}'
    + 'document.getElementById("go").onclick=go;'
    + 'pw.addEventListener("keydown",function(e){if(e.key==="Enter")go();});'
    + 'pw.focus();'
  );
}

/* ── 控制台 ── */
function adminPage() {
  return page(
    '<div class="wrap">'
    + '<header style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px">'
    + '<h1 style="font-size:20px">SUMMON MECHA · 管理后台</h1>'
    + '<button class="btn--ghost btn" id="out">退出</button></header>'
    + '<nav style="display:flex;gap:8px;margin-bottom:20px" id="tabs">'
    + '<button class="btn" data-tab="dash">数据看板</button>'
    + '<button class="btn btn--ghost" data-tab="leads">线索管理</button>'
    + '<button class="btn btn--ghost" data-tab="solutions">场景方案</button>'+'<button class="btn btn--ghost" data-tab="rules">推荐规则</button>'
    + '<button class="btn btn--ghost" data-tab="settings">扩展配置</button>'
    + '</nav>'
    + '<section id="tab-dash"></section>'
    + '<section id="tab-leads" style="display:none"></section>'
    + '<section id="tab-solutions" style="display:none"></section>'+'<section id="tab-rules" style="display:none"></section>'
    + '<section id="tab-settings" style="display:none"></section>'
    + '<div id="toast" style="position:fixed;bottom:24px;left:50%;transform:translateX(-50%);background:#1c1f26;color:#fff;padding:10px 20px;border-radius:8px;opacity:0;transition:opacity .3s;pointer-events:none"></div>'
    + '</div>',
    ADMIN_JS
  );
}

const ADMIN_JS = `
var toastT;
function toast(m){var t=document.getElementById('toast');t.textContent=m;t.style.opacity=1;clearTimeout(toastT);toastT=setTimeout(function(){t.style.opacity=0;},2200);}
function api(path,opt){return fetch(path,Object.assign({headers:{'Content-Type':'application/json'}},opt||{})).then(function(r){if(r.status===401){location.href='/admin/login';throw new Error('未登录');}return r.json().then(function(j){if(!r.ok)throw new Error(j.error||('HTTP '+r.status));return j;});});}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}

/* ── 标签页 ── */
var tabs=document.querySelectorAll('#tabs button');
tabs.forEach(function(b){b.onclick=function(){
  tabs.forEach(function(x){x.className='btn btn--ghost';});
  b.className='btn';
  ['dash','leads','solutions','rules','settings'].forEach(function(t){document.getElementById('tab-'+t).style.display=(t===b.dataset.tab)?'':'none';});
  ({dash:renderDash,leads:renderLeads,solutions:renderSolutions,rules:renderRules,settings:renderSettings})[b.dataset.tab]();
};});
document.getElementById('out').onclick=function(){api('/api/admin/logout',{method:'POST'}).then(function(){location.href='/admin/login';});};

/* ── 数据看板 ── */
function card(label,val,accent){return '<div style="flex:1;background:#fff;border:1px solid #e3e8f0;border-radius:12px;padding:18px">'
  +'<div style="font-size:30px;font-weight:700;color:'+(accent||'#1c1f26')+'">'+esc(val)+'</div>'
  +'<div style="color:#667085;font-size:13px">'+esc(label)+'</div></div>';}
function renderDash(){
  var el=document.getElementById('tab-dash');
  el.innerHTML='<p style="color:#667085">加载中…</p>';
  api('/api/admin/summary').then(function(s){
    var trend=s.daily.map(function(x){var max=1;return x;});var mx=Math.max.apply(null,s.daily.map(function(x){return x.n;}))||1;
    var bars=s.daily.map(function(x){return '<div style="flex:1;text-align:center"><div style="height:'+(8+Math.round(x.n/mx*52))+'px;background:#2F80FF;opacity:'+(x.n?0.9:0.25)+';border-radius:4px 4px 0 0"></div><div style="font-size:11px;color:#667085">'+x.d+'</div><div style="font-size:12px">'+x.n+'</div></div>';}).join('');
    el.innerHTML='<div style="background:#fff;border:1px solid #e3e8f0;border-radius:12px;padding:16px;margin-bottom:14px"><div style="color:#667085;font-size:13px;margin-bottom:10px">近 7 天新增线索</div><div style="display:flex;gap:10px;align-items:flex-end">'+bars+'</div></div>'
      +'<div style="display:flex;gap:14px;flex-wrap:wrap;margin-bottom:14px">'
      +card('今日新增',s.today,'#2F80FF')+card('待跟进',s.pending,'#d9822b')+card('累计线索',s.total)
      +card('垃圾拦截',s.spam,'#d64545')+'</div>'
      +'<div style="display:flex;gap:14px;flex-wrap:wrap;margin-bottom:14px">'
      +card('企业客户',s.client)+card('生态合作',s.partner)
      +card('自定义规则',s.hasCustomRules?'已启用':'未启用',s.hasCustomRules?'#1a9c5b':'#667085')+'</div>'
      +'<div style="background:#fff;border:1px solid #e3e8f0;border-radius:12px;padding:16px;color:#667085;font-size:13px">'
      +'服务已运行 '+Math.round(s.uptime/60)+' 分钟 · 扩展位：settings.json 可存任意站点级配置，前端经 GET /api/settings 消费（预留）。</div>';
  }).catch(function(e){el.innerHTML='<p style="color:#d64545">'+esc(e.message)+'</p>';});
}

/* ── 线索管理 ── */
var leadFilter='all',leadQ='',leadRange='all';
var STATUS={new:'新','contacted':'已联系',won:'已成交',closed:'已关闭'};
function renderLeads(){
  var el=document.getElementById('tab-leads');
  el.innerHTML='<div style="display:flex;gap:10px;margin-bottom:12px;flex-wrap:wrap">'
    +'<input id="lq" placeholder="搜索姓名/邮箱/公司/需求…" style="flex:2;min-width:200px" value="'+esc(leadQ)+'"/>'
    +'<select id="lr" style="flex:0 0 120px">'
    +['all:全部时间','today:今天','7d:近7天'].map(function(o){var p=o.split(':');return '<option value="'+p[0]+'"'+(leadRange===p[0]?' selected':'')+'>'+p[1]+'</option>';}).join('')
    +'</select>'
    +'<select id="lf" style="flex:0 0 140px">'
    +['all:全部','pending:待跟进','client:企业客户','partner:生态合作','spam:垃圾'].map(function(o){var p=o.split(':');return '<option value="'+p[0]+'"'+(leadFilter===p[0]?' selected':'')+'>'+p[1]+'</option>';}).join('')
    +'</select><button class="btn" id="lgo">查询</button><a class="btn btn--ghost" style="text-decoration:none" href="/api/admin/leads/export">导出 CSV</a></div><div id="ltable">加载中…</div>';
  document.getElementById('lgo').onclick=loadLeads;
  document.getElementById('lf').onchange=function(){leadFilter=this.value;loadLeads();};
  document.getElementById('lr').onchange=function(){leadRange=this.value;loadLeads();};
  document.getElementById('lq').addEventListener('keydown',function(e){if(e.key==='Enter'){leadQ=this.value;loadLeads();}});
  loadLeads();
}
function loadLeads(){
  var el=document.getElementById('ltable');
  api('/api/admin/leads?filter='+leadFilter+'&range='+leadRange+'&q='+encodeURIComponent(leadQ)).then(function(r){
    if(!r.leads.length){el.innerHTML='<p style="color:#667085;padding:20px 0">没有符合条件的线索。</p>';return;}
    window.solLeadCache=r.leads;
    el.innerHTML='<div style="overflow:auto"><table style="width:100%;border-collapse:collapse;background:#fff;border:1px solid #e3e8f0;border-radius:12px;font-size:13px">'
      +'<tr style="text-align:left;color:#667085;background:#f8fafc">'
      +['时间','姓名','邮箱','公司','需求','类型','语言','状态','操作'].map(function(h){return '<th style="padding:10px;border-bottom:1px solid #e3e8f0;white-space:nowrap">'+h+'</th>';}).join('')+'</tr>'
      +r.leads.map(function(l){
        var spamBadge=l.spam?' <span style="color:#d64545;font-size:11px">垃圾</span>':'';
        return '<tr id="row-'+l.id+'">'
        +'<td style="padding:10px;border-bottom:1px solid #eef1f6;white-space:nowrap">'+esc((l.receivedAt||'').slice(0,16).replace('T',' '))+'</td>'
        +'<td style="padding:10px;border-bottom:1px solid #eef1f6;white-space:nowrap">'+esc(l.name)+spamBadge+'</td>'
        +'<td style="padding:10px;border-bottom:1px solid #eef1f6">'+esc(l.email)+'</td>'
        +'<td style="padding:10px;border-bottom:1px solid #eef1f6">'+esc(l.company||'—')+'</td>'
        +'<td style="padding:10px;border-bottom:1px solid #eef1f6;max-width:260px">'+esc(l.message||'—')+'</td>'
        +'<td style="padding:10px;border-bottom:1px solid #eef1f6;white-space:nowrap">'+(l.kind==='partner'?'合作':'客户')+'</td>'
        +'<td style="padding:10px;border-bottom:1px solid #eef1f6">'+esc(l.lang||'')+'</td>'
        +'<td style="padding:10px;border-bottom:1px solid #eef1f6;white-space:nowrap"><select onchange="window.__st(\\''+esc(l.id)+'\\',this.value)">'
        +Object.keys(STATUS).map(function(k){return '<option value="'+k+'"'+(l.status===k?' selected':'')+'>'+STATUS[k]+'</option>';}).join('')
        +'</select></td>'
        +'<td style="padding:10px;border-bottom:1px solid #eef1f6;white-space:nowrap"><button class="btn btn--danger" onclick="window.__del(\\''+esc(l.id)+'\\')">删除</button></td>'
        +'</tr>';}).join('')
      +'</table></div>';
  }).catch(function(e){el.innerHTML='<p style="color:#d64545">'+esc(e.message)+'</p>';});
}
window.__exp=function(id){
  var row=document.getElementById('det-'+id);
  if(row){row.remove();return;}
  var lead=solLeadCache.filter(function(l){return l.id===id;})[0];if(!lead)return;
  var tr=document.createElement('tr');tr.id='det-'+id;
  tr.innerHTML='<td colspan="9" style="padding:14px;background:#f8fafc;border-bottom:1px solid #eef1f6">'
    +'<div style="margin-bottom:8px"><b>完整需求：</b>'+esc(lead.message||'—')+'</div>'
    +'<div style="margin-bottom:8px"><b>来源：</b>'+esc(lead.source||'—')+' ｜ <b>引荐页：</b>'+esc(lead.referrer||'—')+(lead.dupCount?' ｜ <b>重复提交：</b>'+lead.dupCount+' 次':'')+'</div>'
    +'<div><b>跟进备注：</b><br><textarea id="note-'+id+'" rows="2" style="width:100%;margin-top:6px">'+esc(lead.note||'')+'</textarea>'
    +'<button class="btn" style="margin-top:6px" onclick="window.__note(''+id+'')">保存备注</button></div></td>';
  row1=document.getElementById('row-'+id);if(row1)row1.after(tr);
};
window.__note=function(id){api('/api/admin/leads/update',{method:'POST',body:JSON.stringify({id:id,note:document.getElementById('note-'+id).value})}).then(function(){toast('备注已保存');}).catch(function(e){toast(e.message);});};
window.__st=function(id,status){api('/api/admin/leads/update',{method:'POST',body:JSON.stringify({id:id,status:status})}).then(function(){toast('状态已更新');}).catch(function(e){toast(e.message);});};
window.__del=function(id){if(!confirm('确认删除这条线索？不可恢复。'))return;api('/api/admin/leads/delete',{method:'POST',body:JSON.stringify({id:id})}).then(function(){toast('已删除');loadLeads();}).catch(function(e){toast(e.message);});};

/* ── 场景方案 ── */
var ARTS=['custom','retail','hotel','events','tourism','edu','enterprise','humanoid','service','ai','industrial'];
var solData=[];
function renderSolutions(){
  var el=document.getElementById('tab-solutions');
  el.innerHTML='<p style="color:#667085">加载中…</p>';
  api('/api/admin/solutions').then(function(r){
    solData=r.solutions;
    drawSol(el,r.isCustom);
  }).catch(function(e){el.innerHTML='<p style="color:#d64545">'+esc(e.message)+'</p>';});
}
function drawSol(el,isCustom){
  var h='<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:8px">'
    +'<span style="color:#667085;font-size:13px">保存后前台轮播立即更新。图片填站内路径（如 assets/img/xx.jpg，留空用内置视觉）；三种语言都要填。'
    +(isCustom?'（<a href="javascript:void(0)" id="solreset">已自定义，点击恢复内置 11 张</a>）':'（当前为内置默认）')
    +'</span>'
    +'<span><button class="btn btn--ghost" id="soladd">＋ 添加卡片</button> <button class="btn" id="solsave">保存并生效</button> <span id="solerr" style="color:#d64545"></span></span></div>';
  solData.forEach(function(c,i){
    function f(field,lang,ph){return '<input data-sol="'+i+'" data-f="'+field+'" data-lg="'+lang+'" value="'+esc((c[field]&&c[field][lang])||'')+'" placeholder="'+ph+'" style="width:100%"/>';}
    h+='<fieldset style="background:#fff;border:1px solid #e3e8f0;border-radius:12px;padding:14px;margin-bottom:12px">'
      +'<legend style="padding:0 8px;color:#667085;font-size:13px">卡片 '+(i+1)+' · '+esc((c.name&&c.name.zh)||'')+'</legend>'
      +'<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px">'
      +'<span style="flex:2;min-width:180px">名称 中/英/日'+f('name','zh','中文名称')+f('name','en','English name')+f('name','ja','日本語名')+'</span>'
      +'<span style="flex:3;min-width:240px">描述 中/英/日'+f('desc','zh','中文描述')+f('desc','en','English description')+f('desc','ja','日本語説明')+'</span>'
      +'</div>'
      +'<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">'
      +'<span style="flex:3;min-width:240px">标签 中/英/日'+f('tag','zh','如 商业零售 · Retail')+f('tag','en','Retail')+f('tag','ja','小売')+'</span>'
      +'<span style="flex:1;min-width:150px">图片路径<input data-sol="'+i+'" data-f="img" value="'+esc(c.img||'')+'" placeholder="assets/img/xx.jpg"/></span>'
      +'<span style="flex:1;min-width:130px">服务模式<select data-sol="'+i+'" data-f="type">'
  +['rent:可租','sale:可售','custom:可定制'].map(function(o){var p=o.split(':');return '<option value="'+p[0]+'"'+((c.type||'rent')===p[0]?' selected':'')+'>'+p[1]+'</option>';}).join('')+'</select></span>'
  +'<span style="flex:1;min-width:130px">内置视觉<select data-sol="'+i+'" data-f="art">'
      +ARTS.map(function(a){return '<option value="'+a+'"'+(c.art===a?' selected':'')+'>'+a+'</option>';}).join('')+'</select></span>'
      +'<span style="display:flex;gap:6px;margin-top:14px">'
      +'<button class="btn btn--ghost" onclick="window.__solmv('+i+',-1)" title="上移">↑</button>'
      +'<button class="btn btn--ghost" onclick="window.__solmv('+i+',1)" title="下移">↓</button>'
      +'<button class="btn btn--danger" onclick="window.__soldel('+i+')">删除</button></span>'
      +'</div></fieldset>';
  });
  el.innerHTML=h;
  document.getElementById('soladd').onclick=function(){
    solData.push({art:'custom',img:'',tag:{zh:'',en:'',ja:''},name:{zh:'',en:'',ja:''},desc:{zh:'',en:'',ja:''}});
    drawSol(el,isCustom);
    el.scrollTop=el.scrollHeight;window.scrollTo(0,document.body.scrollHeight);
  };
  document.getElementById('solsave').onclick=function(){
    var errEl=document.getElementById('solerr');errEl.textContent='';
    el.querySelectorAll('[data-sol]').forEach(function(inp){
      var i=+inp.dataset.sol,f=inp.dataset.f,lg=inp.dataset.lg;
      if(!solData[i])return;
      if(lg){solData[i][f]=solData[i][f]||{};solData[i][f][lg]=inp.value;}
      else solData[i][f]=inp.value.trim();
    });
    api('/api/admin/solutions',{method:'PUT',body:JSON.stringify({solutions:solData})})
      .then(function(){toast('场景方案已保存，前台已生效');drawSol(el,true);})
      .catch(function(e){errEl.textContent=e.message;});
  };
  var rs=document.getElementById('solreset');
  if(rs)rs.onclick=function(){
    if(!confirm('恢复为内置 11 张默认卡片？当前自定义将被覆盖。'))return;
    api('/api/admin/solutions',{method:'PUT',body:JSON.stringify({solutions:[]})})
      .then(function(){toast('已恢复内置默认');renderSolutions();}).catch(function(e){toast(e.message);});
  };
}
window.__solmv=function(i,d){
  var j=i+d;if(j<0||j>=solData.length)return;
  var t=solData[i];solData[i]=solData[j];solData[j]=t;
  renderSolutions();
};
window.__soldel=function(i){
  if(!confirm('删除卡片「'+((solData[i].name&&solData[i].name.zh)||'')+'」？保存后生效。'))return;
  solData.splice(i,1);renderSolutions();
};

/* ── 推荐规则 ── */
var RULE_SAMPLE='[\\n  {\\n    "test": "商场|购物|开业|mall|retail|モール",\\n    "result": {\\n      "robot":  {"zh":"迎宾服务机器人 ×2","en":"Reception robots ×2","ja":"受付ロボット ×2"},\\n      "scene":  {"zh":"商场中庭主动线","en":"Mall atrium","ja":"モールアトリウム"},\\n      "deploy": {"zh":"开业前3天进场调试","en":"On-site 3 days ahead","ja":"開業3日前に搬入"},\\n      "delivery":{"zh":"含2名操作员","en":"2 operators included","ja":"オペレーター2名"}\\n    }\\n  }\\n]';
function renderRules(){
  var el=document.getElementById('tab-rules');
  api('/api/admin/rules').then(function(r){
    el.innerHTML='<p style="color:#667085;margin-bottom:10px">这里保存后立即生效于官网首屏「AI 召唤」的关键词匹配（留空数组则回落到内置规则）。LLM 接入后优先走大模型，此处为兜底规则。test 为正则字符串（不区分大小写），result 四字段必须给 zh/en/ja 三语。</p>'
      +'<textarea id="rjson" rows="18" style="font-family:Consolas,monospace;font-size:12px" placeholder="'+esc(RULE_SAMPLE)+'">'+esc(r.rules?JSON.stringify(r.rules,null,2):'')+'</textarea>'
      +'<div style="margin-top:10px;display:flex;gap:10px"><button class="btn" id="rsave">保存并生效</button><button class="btn btn--ghost" id="rfill">填入示例</button><span id="rerr" style="color:#d64545;line-height:36px"></span></div>';
    document.getElementById('rfill').onclick=function(){document.getElementById('rjson').value=RULE_SAMPLE;};
    document.getElementById('rsave').onclick=function(){
      var errEl=document.getElementById('rerr');errEl.textContent='';
      var rules;try{rules=JSON.parse(document.getElementById('rjson').value||'[]');}catch(e){errEl.textContent='JSON 语法错误：'+e.message;return;}
      api('/api/admin/rules',{method:'PUT',body:JSON.stringify({rules:rules})})
        .then(function(){toast('规则已保存并生效');})
        .catch(function(e){errEl.textContent=e.message;});
    };
  });
}

/* ── 扩展配置 ── */
function renderSettings(){
  var el=document.getElementById('tab-settings');
  api('/api/admin/settings').then(function(r){
    el.innerHTML='<div style="background:#fff;border:1px solid #e3e8f0;border-radius:12px;padding:16px;margin-bottom:14px">'+'<div style="font-weight:600;margin-bottom:10px">站点公告条（官网顶部，即时生效）</div>'
    +'<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:10px">'
    +'<label style="display:flex;align-items:center;gap:6px"><input type="checkbox" id="annOn" style="width:auto"/> 启用</label>'
    +'<input id="annText" placeholder="公告文案，如：新上方企业客户专享 9 折活动" style="flex:1;min-width:260px"/>'
    +'<button class="btn" id="annSave">保存公告</button><span id="annErr" style="color:#d64545"></span></div></div>'
    +'<div style="background:#fff;border:1px solid #e3e8f0;border-radius:12px;padding:16px;margin-bottom:14px">'+'<div style="font-weight:600;margin-bottom:10px">联系方式（官网页脚实时显示）</div>'+'<div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:10px">'+'<input id="cemail" placeholder="邮箱，如 hello@summonmecha.com" style="flex:1;min-width:220px"/>'+'<input id="cphone" placeholder="电话，如 +86 21 1234 5678" style="flex:1;min-width:220px"/><input id="cicp" placeholder="ICP备案号，如 京ICP备2026000000号-1" style="flex:1;min-width:220px"/><input id="cps" placeholder="公安备案号，如 京公网安备11010000000000号" style="flex:1;min-width:220px"/>'+'<button class="btn" id="csave">保存联系方式</button></div>'+'<span id="cerr" style="color:#d64545"></span></div>'+'<p style="color:#667085;margin-bottom:10px">通用扩展位：保存任意 JSON 对象（如公告、开关）。前端可经 GET /api/settings 读取。其中 contact.email / contact.phone 即上方表单写入的联系方式。</p>'
      +'<textarea id="sjson" rows="12" style="font-family:Consolas,monospace;font-size:12px">'+esc(JSON.stringify(r.settings||{},null,2))+'</textarea>'
      +'<div style="margin-top:10px"><button class="btn" id="ssave">保存</button> <span id="serr" style="color:#d64545"></span></div>';
    var ann=(r.settings&&r.settings.announcement)||{};
    document.getElementById('annOn').checked=!!ann.enabled;
    document.getElementById('annText').value=ann.text||'';
    document.getElementById('annSave').onclick=function(){
      var errE=document.getElementById('annErr');errE.textContent='';
      api('/api/admin/settings',{method:'PUT',body:JSON.stringify({settings:Object.assign({},r.settings,{announcement:{enabled:document.getElementById('annOn').checked,text:document.getElementById('annText').value}})})})
        .then(function(){toast('公告已更新');}).catch(function(e){errE.textContent=e.message;});
    };
    var ce=document.getElementById('cemail');
    if(ce){
      document.getElementById('cemail').value=(r.settings&&r.settings.contact&&r.settings.contact.email)||'';
      document.getElementById('cphone').value=(r.settings&&r.settings.contact&&r.settings.contact.phone)||'';
      document.getElementById('cicp').value=(r.settings&&r.settings.beian&&r.settings.beian.icp)||'';
      document.getElementById('cps').value=(r.settings&&r.settings.beian&&r.settings.beian.ps)||'';
      document.getElementById('csave').onclick=function(){
        var errEl=document.getElementById('cerr');errEl.textContent='';
        var email=document.getElementById('cemail').value.trim();
        var phone=document.getElementById('cphone').value.trim();
        var beian={icp:document.getElementById('cicp').value.trim(),ps:document.getElementById('cps').value.trim()};
        if(email&&!/^[^s@]+@[^s@]+.[^s@]{2,}$/.test(email)){errEl.textContent='邮箱格式不对';return;}
        api('/api/admin/settings',{method:'PUT',body:JSON.stringify({settings:Object.assign({},r.settings,{contact:{email:email,phone:phone},beian:beian})})})
          .then(function(){r.settings=Object.assign({},r.settings,{contact:{email:email,phone:phone},beian:beian});toast('联系方式已保存，官网页脚已更新');})
          .catch(function(e){errEl.textContent=e.message;});
      };
    }
    document.getElementById('ssave').onclick=function(){
      var errEl=document.getElementById('serr');errEl.textContent='';
      var obj;try{obj=JSON.parse(document.getElementById('sjson').value||'{}');}catch(e){errEl.textContent='JSON 语法错误：'+e.message;return;}
      api('/api/admin/settings',{method:'PUT',body:JSON.stringify({settings:obj})})
        .then(function(){toast('配置已保存');}).catch(function(e){errEl.textContent=e.message;});
    };
  });
}

renderDash();
`;

module.exports = { loginPage, adminPage };
