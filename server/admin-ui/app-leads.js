/* ── 线索管理 ── */
import { api, esc, toast } from './app-core.js';
var leadFilter='all',leadQ='',leadRange='all',leadPage=1,leadPages=1,leadCache=[];
var STATUS={new:'新','contacted':'已联系',won:'已成交',closed:'已关闭'};
export function renderLeads(){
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
  /* 表格内不再生成 onclick/onchange 属性；事件统一委托到容器，
     CSP 的 script-src-attr 才能收成 'none'。 */
  el.onclick=function(ev){
    var t=ev.target;
    var del=t.closest?t.closest('[data-lead-del]'):null;
    if(del){leadDelete(del.getAttribute('data-lead-del'));return;}
    var pg=t.closest?t.closest('[data-lead-page]'):null;
    if(pg){leadPageGo(+pg.getAttribute('data-lead-page'));return;}
    var exp=t.closest?t.closest('[data-lead-expand]'):null;
    if(exp){leadExpand(exp.getAttribute('data-lead-expand'));return;}
    var note=t.closest?t.closest('[data-lead-note]'):null;
    if(note){leadNote(note.getAttribute('data-lead-note'));}
  };
  el.onchange=function(ev){
    var s=ev.target.closest?ev.target.closest('[data-lead-status]'):null;
    if(s)leadStatus(s.getAttribute('data-lead-status'),s.value);
  };
  loadLeads();
}
function loadLeads(){
  var el=document.getElementById('ltable');
  api('/api/admin/leads?filter='+leadFilter+'&range='+leadRange+'&page='+leadPage+'&q='+encodeURIComponent(leadQ)).then(function(r){
    leadPage=r.page||1;leadPages=r.pages||1;
    if(!r.leads.length){el.innerHTML='<p style="color:#667085;padding:20px 0">没有符合条件的线索。</p>';return;}
    leadCache=r.leads;
    el.innerHTML='<div style="overflow:auto"><table style="width:100%;border-collapse:collapse;background:#fff;border:1px solid #e3e8f0;border-radius:12px;font-size:13px">'
      +'<tr style="text-align:left;color:#667085;background:#f8fafc">'
      +['时间','姓名','邮箱','公司','需求','类型','语言','状态','操作'].map(function(h){return '<th style="padding:10px;border-bottom:1px solid #e3e8f0;white-space:nowrap">'+h+'</th>';}).join('')+'</tr>'
      +r.leads.map(function(l){
        var spamBadge=l.spam?' <span style="color:#d64545;font-size:11px">垃圾</span>':'';
        var archBadge=l.archived?' <span style="color:#8a6d3b;font-size:11px">归档</span>':'';
        var statusCell=l.archived
          ?'<span style="color:#667085">'+(STATUS[l.status]||l.status||'—')+'</span>'
          :'<select data-lead-status="'+esc(l.id)+'" style="max-width:110px">'
            +Object.keys(STATUS).map(function(k){return '<option value="'+k+'"'+(l.status===k?' selected':'')+'>'+STATUS[k]+'</option>';}).join('')
            +'</select>';
        var actionCell=l.archived
          ?'<button class="btn btn--ghost" data-lead-expand="'+esc(l.id)+'">详情</button> <span style="color:#98a2b3;font-size:12px">只读</span>'
          :'<button class="btn btn--ghost" data-lead-expand="'+esc(l.id)+'">详情</button> <button class="btn btn--danger" data-lead-del="'+esc(l.id)+'">删除</button>';
        return '<tr id="row-'+esc(l.id)+'">'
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
        +'<button class="btn btn--ghost" '+(leadPage<=1?'disabled':'')+' data-lead-page="'+(leadPage-1)+'">‹ 上一页</button>'
        +'<span style="color:#667085;font-size:13px">第 '+leadPage+' / '+leadPages+' 页 · 共 '+r.total+' 条</span>'
        +'<button class="btn btn--ghost" '+(leadPage>=leadPages?'disabled':'')+' data-lead-page="'+(leadPage+1)+'">下一页 ›</button>'
        +'</div>':'')
      +'</div>';
  }).catch(function(e){el.innerHTML='<p style="color:#d64545">'+esc(e.message)+'</p>';});
}
function leadExpand(id){
  var row=document.getElementById('det-'+id);
  if(row){row.remove();return;}
  var lead=leadCache.filter(function(l){return l.id===id;})[0];if(!lead)return;
  var tr=document.createElement('tr');tr.id='det-'+id;
  tr.innerHTML='<td colspan="9" style="padding:14px;background:#f8fafc;border-bottom:1px solid #eef1f6">'
    +'<div style="margin-bottom:8px"><b>完整需求：</b>'+esc(lead.message||'—')+'</div>'
    +'<div style="margin-bottom:8px"><b>来源：</b>'+esc(lead.source||'—')+' ｜ <b>引荐页：</b>'+esc(lead.referrer||'—')+(lead.dupCount?' ｜ <b>重复提交：</b>'+lead.dupCount+' 次':'')+'</div>'
    +'<div><b>跟进备注：</b><br><textarea id="note-'+esc(id)+'" rows="2" style="width:100%;margin-top:6px">'+esc(lead.note||'')+'</textarea>'
    +'<button class="btn" style="margin-top:6px" data-lead-note="'+esc(id)+'">保存备注</button></div></td>';
  var row1=document.getElementById('row-'+id);if(row1)row1.after(tr);
}
function leadNote(id){var note=document.getElementById('note-'+id).value;api('/api/admin/leads/update',{method:'POST',body:JSON.stringify({id:id,note:note})}).then(function(){leadCache.forEach(function(l){if(l.id===id)l.note=note;});toast('备注已保存');}).catch(function(e){toast(e.message);});}
function leadPageGo(p){leadPage=Math.max(1,p);loadLeads();}
function leadStatus(id,status){api('/api/admin/leads/update',{method:'POST',body:JSON.stringify({id:id,status:status})}).then(function(){toast('状态已更新');}).catch(function(e){toast(e.message);});}
function leadDelete(id){if(!confirm('确认删除这条线索？不可恢复。'))return;api('/api/admin/leads/delete',{method:'POST',body:JSON.stringify({id:id})}).then(function(){toast('已删除');loadLeads();}).catch(function(e){toast(e.message);});}
