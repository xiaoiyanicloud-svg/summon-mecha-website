/* 后台控制台入口：ES module 图，依赖由 import 显式声明。 */
import { api } from './app-core.js';
import { renderDash } from './app-dash.js';
import { renderLeads } from './app-leads.js';
import { renderSolutions } from './app-solutions.js';
import { renderRules } from './app-rules.js';
import { renderLogs } from './app-logs.js';
import { renderSettings } from './app-settings.js';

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

renderDash();
