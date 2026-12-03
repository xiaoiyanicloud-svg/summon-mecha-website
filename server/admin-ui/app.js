/* 后台控制台入口：ES module 入口，按 tab 动态 import，首屏只加载看板模块。 */
import { api, toast } from './app-core.js';

/* 与 HTML 上的 app.js?v= 保持一致；动态 import 必须带同一个版本，否则入口更新后
   tab 模块仍可能命中旧缓存。直接访问无版本 URL 时退化为不带 query。 */
var ASSET_VERSION=(function(){try{return new URL(import.meta.url).searchParams.get('v')||'';}catch(e){return '';}})();
function assetUrl(file){return './'+file+(ASSET_VERSION?'?v='+encodeURIComponent(ASSET_VERSION):'');}

/* ── 标签页 ── */
var TITLES={dash:'数据看板',leads:'线索管理',solutions:'场景方案',rules:'推荐规则',logs:'操作日志',settings:'扩展配置'};
var RENDERERS={dash:'renderDash',leads:'renderLeads',solutions:'renderSolutions',rules:'renderRules',logs:'renderLogs',settings:'renderSettings'};
var LOADERS={
  dash:function(){return import(assetUrl('app-dash.js'));},
  leads:function(){return import(assetUrl('app-leads.js'));},
  solutions:function(){return import(assetUrl('app-solutions.js'));},
  rules:function(){return import(assetUrl('app-rules.js'));},
  logs:function(){return import(assetUrl('app-logs.js'));},
  settings:function(){return import(assetUrl('app-settings.js'));}
};
var loaded={};
var active='dash';
var tabs=document.querySelectorAll('#tabs button');

function loadTab(tab) {
  if (!loaded[tab]) loaded[tab]=LOADERS[tab]();
  return loaded[tab];
}

function renderTab(tab) {
  return loadTab(tab).then(function(mod){
    if (active !== tab) return;
    var fn=mod[RENDERERS[tab]];
    if (typeof fn === 'function') fn();
  }).catch(function(e){
    delete loaded[tab];
    if (active === tab) toast('模块加载失败：' + (e && e.message || e));
  });
}

tabs.forEach(function(b){b.onclick=function(){
  var tab=b.dataset.tab;
  if (!TITLES[tab]) return;
  active=tab;
  tabs.forEach(function(x){x.className='navitem';});
  b.className='navitem on';
  document.getElementById('pagetitle').textContent=TITLES[tab]||'';
  ['dash','leads','solutions','rules','logs','settings'].forEach(function(t){document.getElementById('tab-'+t).style.display=(t===tab)?'':'none';});
  renderTab(tab);
};});
document.getElementById('out').onclick=function(){api('/api/admin/logout',{method:'POST'}).then(function(){location.href='/admin/login';});};

renderTab('dash');
