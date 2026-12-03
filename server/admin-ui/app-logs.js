/* ── 操作日志 ── */
import { api, esc } from './app-core.js';
export function renderLogs(){
  var el=document.getElementById('tab-logs');
  el.innerHTML='<p class="hint">加载中…</p>';
  api('/api/admin/logs').then(function(r){
    var NAME={'password.change':'修改管理口令','solutions.save':'保存场景方案','rules.save':'保存推荐规则','rules.reset':'恢复默认规则','settings.save':'保存扩展配置','lead.update':'更新线索','lead.delete':'删除线索'};
    var rows=r.logs.map(function(l){
      var act=l.action?(NAME[l.action]||l.action):(l.ok?'登录成功':'登录失败（口令错误）');
      return '<tr>'
        +'<td class="nowrap">'+esc((l.at||'').replace('T',' ').slice(0,19))+'</td>'
        +'<td class="nowrap">'+esc(l.ip||'')+'</td>'
        +'<td>'+esc(act)+'</td>'
        +'<td class="cell-muted">'+esc(l.detail||'')+'</td></tr>';
    }).join('');
    el.innerHTML='<div class="panel panel--flush"><table class="table table--compact table--borderless">'
      +'<tr><th>时间</th><th>IP</th><th>事件</th><th>详情</th></tr>'
      +(rows||'<tr><td colspan="4" class="empty-cell hint">暂无日志</td></tr>')+'</table></div>';
  }).catch(function(e){el.innerHTML='<p class="danger">'+esc(e.message)+'</p>';});
}
