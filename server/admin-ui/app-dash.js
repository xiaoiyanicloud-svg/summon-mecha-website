/* ── 数据看板 ── */
import { api, esc } from './app-core.js';
function card(label,val,tone){return '<div class="stat-card">'
  +'<div class="stat-value'+(tone?' '+tone:'')+'">'+esc(val)+'</div>'
  +'<div class="stat-label">'+esc(label)+'</div></div>';}
export function renderDash(){
  var el=document.getElementById('tab-dash');
  el.innerHTML='<p class="hint">加载中…</p>';
  api('/api/admin/summary').then(function(s){
    var mx=Math.max.apply(null,s.daily.map(function(x){return x.n;}))||1;
    var bars=s.daily.map(function(x){
      var h=8+Math.round(x.n/mx*52);
      return '<div class="bar-col"><svg class="bar-svg" viewBox="0 0 24 60" preserveAspectRatio="none" aria-hidden="true">'
        +'<rect x="0" y="'+(60-h)+'" width="24" height="'+h+'" fill="#2F80FF" opacity="'+(x.n?0.9:0.25)+'"></rect></svg>'
        +'<div class="bar-date">'+esc(x.d)+'</div><div class="bar-count">'+esc(String(x.n))+'</div></div>';
    }).join('');
    el.innerHTML='<div class="trend"><div class="trend__title">近 7 天新增线索</div><div class="bars">'+bars+'</div></div>'
      +'<div class="stat-grid">'
      +card('今日新增',s.today,'stat-value--blue')+card('待跟进',s.pending,'stat-value--warn')+card('累计线索',s.total)
      +card('垃圾拦截',s.spam,'stat-value--danger')+card('前端错误 24h',s.errors24h||0,s.errors24h?'stat-value--danger':'stat-value--muted')+'</div>'
      +'<div class="stat-grid">'
      +card('企业客户',s.client)+card('生态合作',s.partner)
      +card('自定义规则',s.hasCustomRules?'已启用':'未启用',s.hasCustomRules?'stat-value--success':'stat-value--muted')+'</div>'
      +'<div class="panel muted-text">'
      +'服务已运行 '+Math.round(s.uptime/60)+' 分钟 · 扩展位：settings.json 可存任意站点级配置，前端经 GET /api/settings 消费（预留）。</div>';
  }).catch(function(e){el.innerHTML='<p class="danger">'+esc(e.message)+'</p>';});
}
