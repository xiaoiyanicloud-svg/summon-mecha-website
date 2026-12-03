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
