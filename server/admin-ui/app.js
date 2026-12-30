/* 后台控制台入口：ES module 入口，按 tab 动态 import，首屏只加载看板模块。 */
import { api, toast, esc } from './app-core.js';

var ASSET_VERSION=(function(){try{return new URL(import.meta.url).searchParams.get('v')||'';}catch(e){return '';}})();
function assetUrl(file,retry){var q=[];if(ASSET_VERSION)q.push('v='+encodeURIComponent(ASSET_VERSION));if(retry)q.push('r='+encodeURIComponent(retry));return './'+file+(q.length?'?'+q.join('&'):'');}

/* ── 标签页与工作区副标题 ── */
var TITLES={dash:'数据看板',leads:'线索管理',solutions:'场景与机型',rules:'AI 与 Agent',products:'机型与能力库',logs:'操作日志',settings:'系统设置'};
var SUBTITLES={
  dash:'核心业务指标、全球访问流量与服务健康度',
  leads:'独立项目询盘与客户线索跟进工作台',
  solutions:'管理首页场景方案与机器人矩阵卡片',
  rules:'模型路由、小召多轮调试台与兜底规则引擎',
  products:'自建机器人机型、可核验能力证据库与主库同步',
  logs:'后台配置变更与安全操作审计记录',
  settings:'品牌公告、法务资质、安全认证与数据治理'
};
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
  var sub=document.getElementById('pagesub');
  if(sub)sub.textContent=SUBTITLES[tab]||'';
  ['dash','leads','solutions','rules','products','logs','settings'].forEach(function(t){var p=document.getElementById('tab-'+t);if(p)p.classList.toggle('tab-pane--active',t===tab);});
  renderTab(tab);
};});
document.getElementById('out').onclick=function(){api('/api/admin/logout',{method:'POST'}).then(function(){location.href='/admin/login';});};

const controls = document.getElementById('legacy-controls');
if (controls) {
  import(assetUrl('app-retirement.js')).then(mod => mod.start(controls))
    .catch(() => { controls.textContent = '移交信息加载失败，受限操作仍由服务器保护。'; });
}
renderTab('dash');
