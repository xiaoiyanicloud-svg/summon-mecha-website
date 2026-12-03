/* ── 数据看板 ── */
import { api, esc } from './app-core.js';
function card(label,val,accent){return '<div style="flex:1;background:#fff;border:1px solid #e3e8f0;border-radius:12px;padding:18px">'
  +'<div style="font-size:30px;font-weight:700;color:'+(accent||'#1c1f26')+'">'+esc(val)+'</div>'
  +'<div style="color:#667085;font-size:13px">'+esc(label)+'</div></div>';}
export function renderDash(){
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
