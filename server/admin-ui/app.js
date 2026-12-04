/* 后台控制台入口：ES module 入口，按 tab 动态 import，首屏只加载看板模块。 */
import { api, toast, esc } from './app-core.js';

/* 与 HTML 上的 app.js?v= 保持一致；动态 import 必须带同一个版本，否则入口更新后
   tab 模块仍可能命中旧缓存。retry 参数用于绕开浏览器对失败模块的缓存。 */
var ASSET_VERSION=(function(){try{return new URL(import.meta.url).searchParams.get('v')||'';}catch(e){return '';}})();
function assetUrl(file,retry){var q=[];if(ASSET_VERSION)q.push('v='+encodeURIComponent(ASSET_VERSION));if(retry)q.push('r='+encodeURIComponent(retry));return './'+file+(q.length?'?'+q.join('&'):'');}

/* ── 标签页 ── */
var TITLES={dash:'数据看板',leads:'线索管理',solutions:'场景方案',rules:'推荐规则',products:'商品库',logs:'操作日志',settings:'扩展配置'};
var RENDERERS={dash:'renderDash',leads:'renderLeads',solutions:'renderSolutions',rules:'renderRules',products:'renderProducts',logs:'renderLogs',settings:'renderSettings'};
var LOADERS={
  dash:function(retry){return import(assetUrl('app-dash.js',retry));},
  leads:function(retry){return import(assetUrl('app-leads.js',retry));},
  solutions:function(retry){return import(assetUrl('app-solutions.js',retry));},
  rules:function(retry){return import(assetUrl('app-rules.js',retry));},
  products:function(retry){return import(assetUrl('app-products.js',retry));},
  logs:function(retry){return import(assetUrl('app-logs.js',retry));},
  settings:function(retry){return import(assetUrl('app-settings.js',retry));}
};
var loaded={};
var attempts={};
var active='dash';
var tabs=document.querySelectorAll('#tabs button');

function loadTab(tab, force) {
  if (force) delete loaded[tab];
  if (!loaded[tab]) {
    var n=(attempts[tab]||0)+1;
    attempts[tab]=n;
    loaded[tab]=LOADERS[tab](n>1?n:0);
  }
  return loaded[tab];
}

function showTabError(tab, e) {
  var pane=document.getElementById('tab-'+tab);
  if (!pane) return;
  var msg=String(e && e.message || e || '未知错误');
  pane.innerHTML='<div class="tab-error" role="alert"><h3>「'+esc(TITLES[tab])+'」加载失败</h3><p>'+esc(msg)+'</p><button class="btn" data-retry-tab="'+esc(tab)+'">重试</button></div>';
  var btn=pane.querySelector('[data-retry-tab]');
  if (btn) btn.addEventListener('click',function(){renderTab(tab,true);});
}

function renderTab(tab, force) {
  return loadTab(tab, force).then(function(mod){
    if (active !== tab) return;
    var fn=mod[RENDERERS[tab]];
    if (typeof fn === 'function') fn();
  }).catch(function(e){
    delete loaded[tab];
    if (active === tab) {
      showTabError(tab, e);
      toast('模块加载失败：' + (e && e.message || e));
    }
  });
}

tabs.forEach(function(b){b.onclick=function(){
  var tab=b.dataset.tab;
  if (!TITLES[tab]) return;
  active=tab;
  tabs.forEach(function(x){x.className='navitem';});
  b.className='navitem on';
  document.getElementById('pagetitle').textContent=TITLES[tab]||'';
  ['dash','leads','solutions','rules','products','logs','settings'].forEach(function(t){var p=document.getElementById('tab-'+t);if(p)p.classList.toggle('tab-pane--active',t===tab);});
  renderTab(tab);
};});
document.getElementById('out').onclick=function(){api('/api/admin/logout',{method:'POST'}).then(function(){location.href='/admin/login';});};

renderTab('dash');
