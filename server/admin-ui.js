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
/* ── 侧边栏骨架 ── */
.shell{display:flex;min-height:100vh}
.side{width:212px;flex:none;background:#fff;border-right:1px solid #e3e8f0;display:flex;flex-direction:column;position:sticky;top:0;height:100vh}
.side__brand{padding:18px 18px 14px;border-bottom:1px solid #eef1f6}
.side__brand b{font-size:15px;display:block}
.side__brand span{font-size:11px;color:#94a3b8;letter-spacing:.08em}
.side nav{padding:12px 10px;flex:1;overflow:auto}
.navitem{display:block;width:100%;text-align:left;background:none;border:0;border-radius:8px;padding:10px 12px;margin-bottom:2px;font-size:14px;color:#475467;cursor:pointer}
.navitem:hover{background:#f0f3f8;color:#1c1f26}
.navitem.on{background:#eef4ff;color:#1B5FD9;font-weight:600}
.side__foot{padding:12px 14px;border-top:1px solid #eef1f6;font-size:11px;color:#94a3b8}
.side__foot .btn{width:100%;margin-bottom:8px}
.main{flex:1;padding:26px 30px;min-width:0}
.main h1{font-size:20px;margin-bottom:18px}
.card{background:#fff;border:1px solid #e3e8f0;border-radius:12px;padding:18px;margin-bottom:16px}
.card h3{font-size:14px;margin-bottom:10px}
.hint{color:#667085;font-size:12px}
@media (max-width:860px){
  .shell{flex-direction:column}
  .side{width:100%;height:auto;position:static;flex-direction:column}
  .side nav{display:flex;overflow-x:auto;padding:8px}
  .navitem{white-space:nowrap;width:auto}
  .main{padding:16px 12px}
}
`;

function page(inner, script, bare, nonce) {
  const scriptTag = '<script' + (nonce ? ' nonce="' + nonce + '"' : '') + '>';
  if (bare) {
    return '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"/>'
      + '<meta name="viewport" content="width=device-width, initial-scale=1"/>'
      + '<meta name="robots" content="noindex,nofollow"/>'
      + '<title>管理后台 · SUMMON MECHA</title><style>' + BASE_CSS + '</style></head>'
      + '<body>' + inner + scriptTag + script + '<\/script></body></html>';
  }
  return '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"/>'
    + '<meta name="viewport" content="width=device-width, initial-scale=1"/>'
    + '<meta name="robots" content="noindex,nofollow"/>'
    + '<title>管理后台 · SUMMON MECHA</title><style>' + BASE_CSS + '</style></head>'
    + '<body><div class="shell">' + inner + scriptTag + script + '<\/script></body></html>';
}

/* ── 登录页 ── */
function loginPage(nonce) {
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
  , true, nonce);
}

/* ── 控制台 ── */
function adminPage(nonce) {
  return page(
    '<aside class="side">'
    + '<div class="side__brand"><b>SUMMON MECHA</b><span>管理后台 · v2.1</span></div>'
    + '<nav id="tabs">'
    + '<button class="navitem on" data-tab="dash">📊 数据看板</button>'
    + '<button class="navitem" data-tab="leads">📋 线索管理</button>'
    + '<button class="navitem" data-tab="solutions">🤖 场景方案</button>'
    + '<button class="navitem" data-tab="rules">⚡ 推荐规则</button>'
    + '<button class="navitem" data-tab="logs">🕘 操作日志</button>'
    + '<button class="navitem" data-tab="settings">⚙️ 扩展配置</button>'
    + '</nav>'
    + '<div class="side__foot"><button class="btn--ghost btn" id="out">退出登录</button>沪ICP备2026036305号</div>'
    + '</aside>'
    + '<main class="main">'
    + '<h1 id="pagetitle">数据看板</h1>'
    + '<section id="tab-dash"></section>'
    + '<section id="tab-leads" style="display:none"></section>'
    + '<section id="tab-solutions" style="display:none"></section>'
    + '<section id="tab-rules" style="display:none"></section>'
    + '<section id="tab-logs" style="display:none"></section>'
    + '<section id="tab-settings" style="display:none"></section>'
    + '<div id="toast" style="position:fixed;bottom:24px;left:50%;transform:translateX(-50%);background:#1c1f26;color:#fff;padding:10px 20px;border-radius:8px;opacity:0;transition:opacity .3s;pointer-events:none"></div>'
    + '</main>',
    ADMIN_JS,
    false,
    nonce
  );
}

const ADMIN_JS = `
var toastT;
function toast(m){var t=document.getElementById('toast');t.textContent=m;t.style.opacity=1;clearTimeout(toastT);toastT=setTimeout(function(){t.style.opacity=0;},2200);}
function api(path,opt){return fetch(path,Object.assign({headers:{'Content-Type':'application/json'}},opt||{})).then(function(r){if(r.status===401){location.href='/admin/login';throw new Error('未登录');}return r.json().then(function(j){if(!r.ok)throw new Error(j.error||('HTTP '+r.status));return j;});});}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}

/* ── 标签页 ── */
var TITLES={dash:'数据看板',leads:'线索管理',solutions:'场景方案',rules:'推荐规则',logs:'操作日志',settings:'扩展配置'};
var tabs=document.querySelectorAll('#tabs button');
tabs.forEach(function(b){b.onclick=function(){
  tabs.forEach(function(x){x.className='navitem';});
  b.className='navitem on';
  document.getElementById('pagetitle').textContent=TITLES[b.dataset.tab]||'';
  ['dash','leads','solutions','rules','logs','settings'].forEach(function(t){document.getElementById('tab-'+t).style.display=(t===b.dataset.tab)?'':'none';});
  ({dash:renderDash,leads:renderLeads,solutions:renderSolutions,rules:renderRules,logs:renderLogs,settings:renderSettings})[b.dataset.tab]();
};});
document.getElementById('out').onclick=function(){api('/api/admin/logout',{method:'POST'}).then(function(){location.href='/admin/login';});};

/* ── 操作日志 ── */
function renderLogs(){
  var el=document.getElementById('tab-logs');
  el.innerHTML='<p class="hint">加载中…</p>';
  api('/api/admin/logs').then(function(r){
    var NAME={'password.change':'修改管理口令','solutions.save':'保存场景方案','rules.save':'保存推荐规则','rules.reset':'恢复默认规则','settings.save':'保存扩展配置','lead.update':'更新线索','lead.delete':'删除线索'};
    var rows=r.logs.map(function(l){
      var act=l.action?(NAME[l.action]||l.action):(l.ok?'登录成功':'登录失败（口令错误）');
      return '<tr>'
        +'<td style="padding:8px 10px;border-bottom:1px solid #eef1f6;white-space:nowrap">'+esc((l.at||'').replace('T',' ').slice(0,19))+'</td>'
        +'<td style="padding:8px 10px;border-bottom:1px solid #eef1f6;white-space:nowrap">'+esc(l.ip||'')+'</td>'
        +'<td style="padding:8px 10px;border-bottom:1px solid #eef1f6">'+esc(act)+'</td>'
        +'<td style="padding:8px 10px;border-bottom:1px solid #eef1f6;color:#667085">'+esc(l.detail||'')+'</td></tr>';
    }).join('');
    el.innerHTML='<div class="card" style="padding:0;overflow:auto"><table style="width:100%;border-collapse:collapse;font-size:13px">'
      +'<tr style="text-align:left;color:#667085;background:#f8fafc"><th style="padding:8px 10px">时间</th><th style="padding:8px 10px">IP</th><th style="padding:8px 10px">事件</th><th style="padding:8px 10px">详情</th></tr>'
      +(rows||'<tr><td colspan="4" style="padding:16px" class="hint">暂无日志</td></tr>')+'</table></div>';
  }).catch(function(e){el.innerHTML='<p style="color:#d64545">'+esc(e.message)+'</p>';});
}

/* ── 安全：修改管理口令 ── */
var PW_CARD='<div class="card" style="border-left:3px solid #2F80FF;margin-bottom:16px"><h3>🔐 安全 · 修改管理口令</h3>'
  +'<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end">'
  +'<label style="flex:1;min-width:150px">旧口令<input type="password" id="pwold"/></label>'
  +'<label style="flex:1;min-width:150px">新口令（至少 8 位）<input type="password" id="pwnew"/></label>'
  +'<label style="flex:1;min-width:150px">确认新口令<input type="password" id="pwnew2"/></label>'
  +'<button class="btn" id="pwsave">修改口令</button></div>'
  +'<div id="pwerr" style="color:#d64545;font-size:12px;margin-top:6px;min-height:16px"></div>'
  +'<div class="hint">修改成功后所有登录状态立即失效，需用新口令重新登录。口令以加盐哈希存于 data/admin.json，前端与配置文件均不可见明文。</div></div>';

/* ── 信任资质结构化编辑（免 JSON） ── */
var TRUST_GROUPS=[
  ['credential','资质证书',[['name','名称'],['no','编号'],['issuer','发证机构'],['validTo','有效期至']]],
  ['verify','第三方核验入口',[['label','显示名'],['url','链接 URL']]],
  ['cases','客户案例（可脱敏）',[['client','客户'],['industry','行业'],['region','地区'],['period','服务周期'],['result','交付成果']]],
  ['team','核心团队',[['name','姓名'],['role','职务'],['bio','履历']]]
];
var TROWS={};
function trustRows(g){
  var grp=TRUST_GROUPS.filter(function(x){return x[0]===g;})[0];
  if(!TROWS[g]||!TROWS[g].length)return '<p class="hint">暂无条目，点右上「＋ 添加」。</p>';
  return TROWS[g].map(function(r,ri){
    return '<div style="display:flex;gap:6px;margin-bottom:6px;flex-wrap:wrap;align-items:center">'
      +grp[2].map(function(fd){return '<input style="'+(fd[0]==='bio'||fd[0]==='result'?'flex:3':'flex:1')+';min-width:110px" placeholder="'+fd[1]+'" value="'+esc(r[fd[0]]||'')+'" data-tg="'+g+'" data-ti="'+ri+'" data-tf="'+fd[0]+'"/>';}).join('')
      +'<button class="btn btn--danger" data-tact="tdel" data-tg="'+g+'" data-ti="'+ri+'" style="flex:none">删</button></div>';
  }).join('');
}
function drawTrustGroup(g){
  var grp=TRUST_GROUPS.filter(function(x){return x[0]===g;})[0];
  var box=document.getElementById('tbody-'+g);
  if(box)box.innerHTML=trustRows(g);
}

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
      +card('垃圾拦截',s.spam,'#d64545')+card('前端错误 24h',s.errors24h||0,s.errors24h?'#d64545':'#667085')+'</div>'
      +'<div style="display:flex;gap:14px;flex-wrap:wrap;margin-bottom:14px">'
      +card('企业客户',s.client)+card('生态合作',s.partner)
      +card('自定义规则',s.hasCustomRules?'已启用':'未启用',s.hasCustomRules?'#1a9c5b':'#667085')+'</div>'
      +'<div style="background:#fff;border:1px solid #e3e8f0;border-radius:12px;padding:16px;color:#667085;font-size:13px">'
      +'服务已运行 '+Math.round(s.uptime/60)+' 分钟 · 扩展位：settings.json 可存任意站点级配置，前端经 GET /api/settings 消费（预留）。</div>';
  }).catch(function(e){el.innerHTML='<p style="color:#d64545">'+esc(e.message)+'</p>';});
}

/* ── 线索管理 ── */
var leadFilter='all',leadQ='',leadRange='all',leadPage=1,leadPages=1;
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
  document.getElementById('lf').onchange=function(){leadFilter=this.value;leadPage=1;loadLeads();};
  document.getElementById('lr').onchange=function(){leadRange=this.value;leadPage=1;loadLeads();};
  document.getElementById('lq').addEventListener('keydown',function(e){if(e.key==='Enter'){leadQ=this.value;loadLeads();}});
  loadLeads();
}
function loadLeads(){
  var el=document.getElementById('ltable');
  api('/api/admin/leads?filter='+leadFilter+'&range='+leadRange+'&page='+leadPage+'&q='+encodeURIComponent(leadQ)).then(function(r){
    leadPage=r.page||1;leadPages=r.pages||1;
    if(!r.leads.length){el.innerHTML='<p style="color:#667085;padding:20px 0">没有符合条件的线索。</p>';return;}
    window.solLeadCache=r.leads;
    el.innerHTML='<div style="overflow:auto"><table style="width:100%;border-collapse:collapse;background:#fff;border:1px solid #e3e8f0;border-radius:12px;font-size:13px">'
      +'<tr style="text-align:left;color:#667085;background:#f8fafc">'
      +['时间','姓名','邮箱','公司','需求','类型','语言','状态','操作'].map(function(h){return '<th style="padding:10px;border-bottom:1px solid #e3e8f0;white-space:nowrap">'+h+'</th>';}).join('')+'</tr>'
      +r.leads.map(function(l){
        var spamBadge=l.spam?' <span style="color:#d64545;font-size:11px">垃圾</span>':'';
        var archBadge=l.archived?' <span style="color:#8a6d3b;font-size:11px">归档</span>':'';
        var statusCell=l.archived
          ?'<span style="color:#667085">'+(STATUS[l.status]||l.status||'—')+'</span>'
          :'<select onchange="window.__st(\\''+esc(l.id)+'\\',this.value)" style="max-width:110px">'
            +Object.keys(STATUS).map(function(k){return '<option value="'+k+'"'+(l.status===k?' selected':'')+'>'+STATUS[k]+'</option>';}).join('')
            +'</select>';
        var actionCell=l.archived
          ?'<span style="color:#98a2b3;font-size:12px">只读</span>'
          :'<button class="btn btn--danger" onclick="window.__del(\\''+esc(l.id)+'\\')">删除</button>';
        return '<tr id="row-'+l.id+'">'
        +'<td style="padding:10px;border-bottom:1px solid #eef1f6;white-space:nowrap">'+esc((l.receivedAt||'').slice(0,16).replace('T',' '))+'</td>'
        +'<td style="padding:10px;border-bottom:1px solid #eef1f6;white-space:nowrap">'+esc(l.name)+spamBadge+archBadge+'</td>'
        +'<td style="padding:10px;border-bottom:1px solid #eef1f6">'+esc(l.email)+'</td>'
        +'<td style="padding:10px;border-bottom:1px solid #eef1f6">'+esc(l.company||'—')+'</td>'
        +'<td style="padding:10px;border-bottom:1px solid #eef1f6;max-width:260px">'+esc(l.message||'—')+'</td>'
        +'<td style="padding:10px;border-bottom:1px solid #eef1f6;white-space:nowrap">'+(l.kind==='partner'?'合作':'客户')+'</td>'
        +'<td style="padding:10px;border-bottom:1px solid #eef1f6">'+esc(l.lang||'')+'</td>'
        +'<td style="padding:10px;border-bottom:1px solid #eef1f6;white-space:nowrap">'+statusCell+'</td>'
        +'<td style="padding:10px;border-bottom:1px solid #eef1f6;white-space:nowrap">'+actionCell+'</td>'
        +'</tr>';}).join('')
      +'</table>'
      +((r.archivedIncluded===false&&r.archived>0)
        ?'<p style="color:#8a6d3b;font-size:12px;margin-top:10px">另有 '+r.archived+' 条历史线索在归档文件中（'+(r.archivedBytes/1048576).toFixed(1)+'MB，超过列表合并阈值 4MB），本次未列出；请用「导出 CSV」或归档恢复流程查看。</p>'
        :'')
      +(leadPages>1?'<div style="display:flex;gap:8px;justify-content:center;margin-top:12px;align-items:center">'
        +'<button class="btn btn--ghost" '+(leadPage<=1?'disabled':'')+' onclick="window.__pg('+(leadPage-1)+')">‹ 上一页</button>'
        +'<span style="color:#667085;font-size:13px">第 '+leadPage+' / '+leadPages+' 页 · 共 '+r.total+' 条</span>'
        +'<button class="btn btn--ghost" '+(leadPage>=leadPages?'disabled':'')+' onclick="window.__pg('+(leadPage+1)+')">下一页 ›</button>'
        +'</div>':'')
      +'</div>';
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
    +'<button class="btn" style="margin-top:6px" onclick="window.__note(\\''+id+'\\')">保存备注</button></div></td>';
  row1=document.getElementById('row-'+id);if(row1)row1.after(tr);
};
window.__note=function(id){api('/api/admin/leads/update',{method:'POST',body:JSON.stringify({id:id,note:document.getElementById('note-'+id).value})}).then(function(){toast('备注已保存');}).catch(function(e){toast(e.message);});};
window.__pg=function(p){leadPage=Math.max(1,p);loadLeads();};
window.__st=function(id,status){api('/api/admin/leads/update',{method:'POST',body:JSON.stringify({id:id,status:status})}).then(function(){toast('状态已更新');}).catch(function(e){toast(e.message);});};
window.__del=function(id){if(!confirm('确认删除这条线索？不可恢复。'))return;api('/api/admin/leads/delete',{method:'POST',body:JSON.stringify({id:id})}).then(function(){toast('已删除');loadLeads();}).catch(function(e){toast(e.message);});};

/* ── 场景方案 ── */
var ARTS=['custom','retail','hotel','events','tourism','edu','enterprise','humanoid','service','ai','industrial'];
var solData=[],solDirty=false;
function renderSolutions(){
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
    +(isCustom?' · <a href="javascript:void(0)" id="solreset">恢复内置 11 张</a>':' · 当前为内置默认')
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

/* ── 推荐规则 ── */
function renderRules(){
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
        +'<span style="font-size:12px;padding:3px 10px;border-radius:20px;background:#f0f3f8;color:#667085">'+(res.custom?'自定义规则':'内置默认规则')+'</span></div>'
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

/* ── 扩展配置 ── */
function renderSettings(){
  var el=document.getElementById('tab-settings');
  api('/api/admin/settings').then(function(r){
    /* cur 是本地快照：每次保存成功后就地更新。
       此前 annSave 保存后不刷新快照，先存公告再存联系方式会把公告静默回滚。 */
    var cur=(r.settings&&typeof r.settings==='object'&&!Array.isArray(r.settings))?r.settings:{};
    function push(patch,okMsg,errId,replaceAll){
      var errEl=errId?document.getElementById(errId):null;if(errEl)errEl.textContent='';
      var next=replaceAll?patch:Object.assign({},cur,patch);
      return api('/api/admin/settings',{method:'PUT',body:JSON.stringify({settings:next})})
        .then(function(){cur=next;toast(okMsg);})
        .catch(function(e){if(errEl)errEl.textContent=e.message;});
    }
    function val(id){var n=document.getElementById(id);return n?n.value.trim():'';}
    function setv(id,v){var n=document.getElementById(id);if(n)n.value=v||'';}
    function inp(id,ph,label){return '<label style="display:flex;flex-direction:column;gap:4px;font-size:12px;color:#667085">'+label+'<input id="'+id+'" placeholder="'+ph+'" style="min-width:186px"/></label>';}
    var T=(cur.trust&&typeof cur.trust==='object')?cur.trust:{};
    var TE=T.entity||{},TS=T.sla||{},TI=T.insurance||{},TT=(T.terms&&typeof T.terms==='object')?T.terms:{};
    function listJson(){
      return JSON.stringify({credential:T.credential||[],verify:T.verify||[],cases:cur.cases||[],team:cur.team||[]},null,2);
    }
    el.innerHTML=PW_CARD+'<div style="background:#fff;border:1px solid #e3e8f0;border-radius:12px;padding:16px;margin-bottom:14px">'+'<div style="font-weight:600;margin-bottom:10px">站点公告条（官网顶部，即时生效）</div>'
    +'<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:10px">'
    +'<label style="display:flex;align-items:center;gap:6px"><input type="checkbox" id="annOn" style="width:auto"/> 启用</label>'
    +'<input id="annText" placeholder="公告文案，如：新上方企业客户专享 9 折活动" style="flex:1;min-width:260px"/>'
    +'<button class="btn" id="annSave">保存公告</button><span id="annErr" style="color:#d64545"></span></div></div>'
    +'<div style="background:#fff;border:1px solid #e3e8f0;border-radius:12px;padding:16px;margin-bottom:14px">'+'<div style="font-weight:600;margin-bottom:10px">联系方式（官网页脚实时显示）</div>'+'<div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:10px">'+'<input id="cemail" placeholder="邮箱，如 hello@summonmecha.com" style="flex:1;min-width:220px"/>'+'<input id="cphone" placeholder="电话，如 +86 21 1234 5678" style="flex:1;min-width:220px"/><input id="cicp" placeholder="ICP备案号，如 京ICP备2026000000号-1" style="flex:1;min-width:220px"/><input id="cps" placeholder="公安备案号，如 京公网安备11010000000000号" style="flex:1;min-width:220px"/>'+'<button class="btn" id="csave">保存联系方式</button></div>'+'<span id="cerr" style="color:#d64545"></span></div>'
+'<div style="background:#fff;border:1px solid #e3e8f0;border-radius:12px;padding:16px;margin-bottom:14px">'
+'<div style="font-weight:600;margin-bottom:4px">信任与资质（官网 trust / sla / terms 页实时显示）</div>'
+'<div style="color:#667085;font-size:12px;margin-bottom:6px">留空的字段在官网上一律整行隐藏，不显示占位符、也不以估算值代替。</div>'
+'<div style="color:#d64545;font-size:12px;margin-bottom:12px">⚠ SLA 数字是对外可追责的承诺，请确认能兑现再填 —— 填一个做不到的响应时限，比不填更伤信用。</div>'
+'<div style="font-weight:600;font-size:13px;margin:12px 0 8px">公司主体</div>'
+'<div style="display:flex;gap:10px;flex-wrap:wrap">'
+inp('te_legalName','如 上海召唤机甲科技有限公司','公司全称')
+inp('te_creditCode','如 91310000MA1FL2XXXX','统一社会信用代码')
+inp('te_address','如 上海市浦东新区XX路XX号','注册地址')
+inp('te_founded','如 2023-06-12','成立日期')
+'</div>'
+'<div style="font-weight:600;font-size:13px;margin:16px 0 8px">服务等级承诺（SLA）</div>'
+'<div style="display:flex;gap:10px;flex-wrap:wrap">'
+inp('ts_respond','如 2 小时内响应','故障响应时限')
+inp('ts_uptime','如 99.0%','机器人可用率')
+inp('ts_swap','如 24 小时内','备用机替换时限')
+inp('ts_operator','如 每 3 台配 1 名','操作员配置')
+inp('ts_penalty','如 合同总额的 5%','违约金比例')
+'</div>'
+'<div style="font-weight:600;font-size:13px;margin:16px 0 8px">保险</div>'
+'<div style="display:flex;gap:10px;flex-wrap:wrap">'
+inp('ti_carrier','如 中国人民财产保险股份有限公司','承保公司')
+inp('ti_policyNo','保单号','保单号')
+inp('ti_coverage','如 设备损坏 / 公众责任','承保范围')
+inp('ti_limit','如 单次事故 500 万元','保额')
+'</div>'
+'<div style="font-weight:600;font-size:13px;margin:16px 0 8px">服务条款</div>'
+'<div style="display:flex;gap:10px;flex-wrap:wrap">'
+inp('tt_law','如 适用中华人民共和国法律 / 签约主体：上海召唤机甲科技有限公司','适用法律与签约主体')
+'</div>'
+'<div id="trustedit"></div>'
+'<div style="margin-top:10px"><button class="btn" id="tsave">保存信任与资质</button> <span id="terr" style="color:#d64545;font-size:13px"></span></div>'
+'</div>'
    +'<div style="background:#fff;border:1px solid #e3e8f0;border-radius:12px;padding:16px;margin-bottom:14px">'
    +'<div style="font-weight:600;margin-bottom:10px">数据备份与迁移（D4）</div>'
    +'<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">'
    +'<a class="btn btn--ghost" style="text-decoration:none" href="/api/admin/export">导出全部数据（JSON）</a>'
    +'<label class="btn btn--ghost" style="cursor:pointer;margin:0">导入备份<input type="file" id="impfile" accept=".json" style="display:none"/></label>'
    +'<span id="impmsg" style="color:#667085;font-size:13px">导出含线索/方案/规则/配置，导入为覆盖式恢复</span>'
    +'</div></div>'
    +'<p style="color:#667085;margin-bottom:10px">通用扩展位：保存任意 JSON 对象（如公告、开关）。前端可经 GET /api/settings 读取。其中 contact.email / contact.phone 即上方表单写入的联系方式。</p>'
      +'<textarea id="sjson" rows="12" style="font-family:Consolas,monospace;font-size:12px">'+esc(JSON.stringify(r.settings||{},null,2))+'</textarea>'
      +'<div style="margin-top:10px"><button class="btn" id="ssave">保存</button> <span id="serr" style="color:#d64545"></span></div>';
    var ann=cur.announcement||{};
    document.getElementById('annOn').checked=!!ann.enabled;
    document.getElementById('annText').value=ann.text||'';
    document.getElementById('annSave').onclick=function(){
      push({announcement:{enabled:document.getElementById('annOn').checked,text:document.getElementById('annText').value}},'公告已更新','annErr');
    };
    var ce=cur.contact||{};
    setv('cemail',ce.email);setv('cphone',ce.phone);
    var bd=cur.beian||{};setv('cicp',bd.icp);setv('cps',bd.ps);
    document.getElementById('csave').onclick=function(){
      var email=val('cemail'),phone=val('cphone');
      var beian={icp:val('cicp'),ps:val('cps')};
      if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)){document.getElementById('cerr').textContent='邮箱格式不对';return;}
      push({contact:{email:email,phone:phone},beian:beian},'联系方式已保存，官网页脚已更新','cerr');
    };
    /* 信任与资质：cur.trust 是嵌套对象，必须展开合并 ——
       直接传 {trust:{...}} 会把 trust 里其它键一起清掉。 */
    setv('te_legalName',TE.legalName);setv('te_creditCode',TE.creditCode);
    setv('te_address',TE.address);setv('te_founded',TE.founded);
    setv('ts_respond',TS.respond);setv('ts_uptime',TS.uptime);setv('ts_swap',TS.swap);
    setv('ts_operator',TS.operator);setv('ts_penalty',TS.penalty);
    setv('ti_carrier',TI.carrier);setv('ti_policyNo',TI.policyNo);
    setv('ti_coverage',TI.coverage);setv('ti_limit',TI.limit);
    setv('tt_law',TT.law);
    /* 信任资质结构化装载：credential/verify 在 trust 内，cases/team 在配置根级 */
    TROWS.credential=(T.credential&&T.credential.length)?T.credential.slice():[];
    TROWS.verify=(T.verify&&T.verify.length)?T.verify.slice():[];
    TROWS.cases=(cur.cases&&cur.cases.length)?cur.cases.slice():[];
    TROWS.team=(cur.team&&cur.team.length)?cur.team.slice():[];
    document.getElementById('trustedit').innerHTML=TRUST_GROUPS.map(function(g){return '<div class="card"><h3>'+g[1]
      +'<button class="btn btn--ghost" data-tact="tadd" data-tg="'+g[0]+'" style="float:right;padding:4px 10px">＋ 添加</button></h3>'
      +'<div id="tbody-'+g[0]+'">'+trustRows(g[0])+'</div></div>';}).join('');
    el.oninput=function(ev){var t=ev.target;if(t.dataset&&t.dataset.tg&&TROWS[t.dataset.tg]&&TROWS[t.dataset.tg][+t.dataset.ti])TROWS[t.dataset.tg][+t.dataset.ti][t.dataset.tf]=t.value;};
    el.onclick=function(ev){var b=ev.target.closest?ev.target.closest('[data-tact]'):null;if(!b)return;var g=b.dataset.tg;
      if(b.dataset.tact==='tadd'){if(!TROWS[g])TROWS[g]=[];TROWS[g].push({});}
      else{TROWS[g].splice(+b.dataset.ti,1);}
      drawTrustGroup(g);};
    document.getElementById('tsave').onclick=function(){
      push({
        trust:Object.assign({},T,{
          entity:{legalName:val('te_legalName'),creditCode:val('te_creditCode'),address:val('te_address'),founded:val('te_founded')},
          sla:{respond:val('ts_respond'),uptime:val('ts_uptime'),swap:val('ts_swap'),operator:val('ts_operator'),penalty:val('ts_penalty')},
          insurance:{carrier:val('ti_carrier'),policyNo:val('ti_policyNo'),coverage:val('ti_coverage'),limit:val('ti_limit')},
          terms:Object.assign({},TT,{law:val('tt_law')}),
          credential:TROWS.credential||[],
          verify:TROWS.verify||[]
        }),
        cases:TROWS.cases||[],
        team:TROWS.team||[]
      },'信任与资质已保存，官网对应页面已更新','terr');
    };
    document.getElementById('ssave').onclick=function(){
      var errEl=document.getElementById('serr');errEl.textContent='';
      var obj;try{obj=JSON.parse(document.getElementById('sjson').value||'{}');}catch(e){errEl.textContent='JSON 语法错误：'+e.message;return;}
      if(typeof obj!=='object'||obj===null||Array.isArray(obj)){errEl.textContent='请填写一个 JSON 对象';return;}
      /* 通用扩展位是整体替换语义（与其它分块保存的合并语义不同），显式传 true */
      push(obj,'配置已保存','serr',true);
    };
    /* D4: 导入备份 */
    document.getElementById('impfile').onchange=function(){
      var f=this.files[0]; if(!f) return;
      var msg=document.getElementById('impmsg');
      var rd=new FileReader();
      rd.onload=function(){
        var data; try{data=JSON.parse(rd.result);}catch(e){msg.textContent='文件不是合法 JSON：'+e.message;return;}
        if(!confirm('导入将覆盖当前的线索/方案/规则/配置，确认继续？'))return;
        api('/api/admin/import',{method:'POST',body:JSON.stringify(data)})
          .then(function(r){msg.textContent='导入完成：'+JSON.stringify(r.counts);toast('数据已恢复');})
          .catch(function(e){msg.textContent='导入失败：'+e.message;});
      };
      rd.readAsText(f);
    };
  });
}

renderDash();
`;

module.exports = { loginPage, adminPage };
