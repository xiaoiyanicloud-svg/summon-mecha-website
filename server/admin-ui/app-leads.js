/* ── 线索管理 ── */
import { api, esc, toast } from './app-core.js';
var leadFilter='all',leadQ='',leadRange='all',leadPage=1,leadPages=1,leadCache=[];
var STATUS={new:'新',contacted:'已联系',won:'已成交',closed:'已关闭'};
export function renderLeads(){
  var el=document.getElementById('tab-leads');
  el.innerHTML='<div class="toolbar">'
    +'<input id="lq" class="grow-2" placeholder="搜索姓名/邮箱/公司/需求…" value="'+esc(leadQ)+'"/>'
    +'<select id="lr" class="fixed-120">'
    +['all:全部时间','today:今天','7d:近7天'].map(function(o){var p=o.split(':');return '<option value="'+p[0]+'"'+(leadRange===p[0]?' selected':'')+'>'+p[1]+'</option>';}).join('')
    +'</select>'
    +'<select id="lf" class="fixed-140">'
    +['all:全部','pending:待跟进','client:企业客户','partner:生态合作','spam:垃圾'].map(function(o){var p=o.split(':');return '<option value="'+p[0]+'"'+(leadFilter===p[0]?' selected':'')+'>'+p[1]+'</option>';}).join('')
    +'</select><button class="btn" id="lgo">查询</button><a class="btn btn--ghost btn--bare" href="/api/admin/leads/export">导出 CSV</a></div><div id="ltable">加载中…</div>';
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
    if(!r.leads.length){el.innerHTML='<p class="empty-state">没有符合条件的线索。</p>';return;}
    leadCache=r.leads;
    el.innerHTML='<div class="table-wrap"><table class="table">'
      +'<tr>'
      +['时间','姓名','邮箱','公司','需求','类型','语言','状态','操作'].map(function(h){return '<th>'+h+'</th>';}).join('')+'</tr>'
      +r.leads.map(function(l){
        var spamBadge=l.spam?' <span class="badge badge--danger">垃圾</span>':'';
        var archBadge=l.archived?' <span class="badge badge--warn">归档</span>':'';
        var statusCell=l.archived
          ?'<span class="cell-muted">'+(STATUS[l.status]||l.status||'—')+'</span>'
          :'<select class="select-status" data-lead-status="'+esc(l.id)+'">'
            +Object.keys(STATUS).map(function(k){return '<option value="'+k+'"'+(l.status===k?' selected':'')+'>'+STATUS[k]+'</option>';}).join('')
            +'</select>';
        var actionCell=l.archived
          ?'<button class="btn btn--ghost" data-lead-expand="'+esc(l.id)+'">详情</button> <span class="badge badge--muted">只读</span>'
          :'<button class="btn btn--ghost" data-lead-expand="'+esc(l.id)+'">详情</button> <button class="btn btn--danger" data-lead-del="'+esc(l.id)+'">删除</button>';
        return '<tr id="row-'+esc(l.id)+'">'
        +'<td class="nowrap">'+esc((l.receivedAt||'').slice(0,16).replace('T',' '))+'</td>'
        +'<td class="nowrap">'+esc(l.name)+spamBadge+archBadge+'</td>'
        +'<td>'+esc(l.email)+'</td>'
        +'<td>'+esc(l.company||'—')+'</td>'
        +'<td class="cell-message">'+esc(l.message||'—')+'</td>'
        +'<td class="nowrap">'+(l.kind==='partner'?'合作':'客户')+'</td>'
        +'<td>'+esc(l.lang||'')+'</td>'
        +'<td class="nowrap">'+statusCell+'</td>'
        +'<td class="nowrap">'+actionCell+'</td>'
        +'</tr>';}).join('')
      +'</table>'
      +((r.archivedIncluded===false&&r.archived>0)
        ?'<p class="archive-note">另有 '+r.archived+' 条历史线索在归档文件中（'+(r.archivedBytes/1048576).toFixed(1)+'MB，超过列表合并阈值 4MB），本次未列出；请用「导出 CSV」或归档恢复流程查看。</p>'
        :'')
      +(leadPages>1?'<div class="pager">'
        +'<button class="btn btn--ghost" '+(leadPage<=1?'disabled':'')+' data-lead-page="'+(leadPage-1)+'">‹ 上一页</button>'
        +'<span class="pager__info">第 '+leadPage+' / '+leadPages+' 页 · 共 '+r.total+' 条</span>'
        +'<button class="btn btn--ghost" '+(leadPage>=leadPages?'disabled':'')+' data-lead-page="'+(leadPage+1)+'">下一页 ›</button>'
        +'</div>':'')
      +'</div>';
  }).catch(function(e){el.innerHTML='<p class="danger">'+esc(e.message)+'</p>';});
}
function leadExpand(id){
  var row=document.getElementById('det-'+id);
  if(row){row.remove();return;}
  var lead=leadCache.filter(function(l){return l.id===id;})[0];if(!lead)return;
  var tr=document.createElement('tr');tr.id='det-'+id;tr.className='detail-row';
  tr.innerHTML='<td colspan="9">'
    +'<div class="detail-line"><b>完整需求：</b>'+esc(lead.message||'—')+'</div>'
    +'<div class="detail-line"><b>来源：</b>'+esc(lead.source||'—')+' ｜ <b>引荐页：</b>'+esc(lead.referrer||'—')+(lead.dupCount?' ｜ <b>重复提交：</b>'+lead.dupCount+' 次':'')+'</div>'
    +'<div><b>跟进备注：</b><br><textarea id="note-'+esc(id)+'" class="note-input" rows="2">'+esc(lead.note||'')+'</textarea>'
    +'<button class="btn note-save" data-lead-note="'+esc(id)+'">保存备注</button></div></td>';
  var row1=document.getElementById('row-'+id);if(row1)row1.after(tr);
}
function leadNote(id){var note=document.getElementById('note-'+id).value;api('/api/admin/leads/update',{method:'POST',body:JSON.stringify({id:id,note:note})}).then(function(){leadCache.forEach(function(l){if(l.id===id)l.note=note;});toast('备注已保存');}).catch(function(e){toast(e.message);});}
function leadPageGo(p){leadPage=Math.max(1,p);loadLeads();}
function leadStatus(id,status){api('/api/admin/leads/update',{method:'POST',body:JSON.stringify({id:id,status:status})}).then(function(){toast('状态已更新');}).catch(function(e){toast(e.message);});}
function leadDelete(id){if(!confirm('确认删除这条线索？不可恢复。'))return;api('/api/admin/leads/delete',{method:'POST',body:JSON.stringify({id:id})}).then(function(){toast('已删除');loadLeads();}).catch(function(e){toast(e.message);});}
