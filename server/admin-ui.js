/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/admin-ui.js
   管理后台页面骨架（登录页 + 控制台）。
   CSS/客户端脚本在 server/admin-ui/ 下，由 admin.js 以 /admin/*.css|js 提供；
   三层信息架构：L1 分组深色侧栏 → L2 二级分段视图 → L3 摘要手风琴与折叠高级项。
   ═══════════════════════════════════════════════════════════ */
'use strict';

const { assetUrl } = require('./admin-ui-assets');

function page(inner, scriptSrcs, bare, nonce, module, headExtra) {
  const nonceAttr = nonce ? ' nonce="' + nonce + '"' : '';
  const typeAttr = module ? ' type="module"' : '';
  const styles = '<link rel="stylesheet" href="' + assetUrl('/admin/app.css') + '">';
  const list = Array.isArray(scriptSrcs) ? scriptSrcs : [scriptSrcs];
  const script = list.map(function (src) {
    return '<script' + nonceAttr + typeAttr + ' src="' + src + '"></script>';
  }).join('');
  const head = '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"/>'
    + '<meta name="viewport" content="width=device-width, initial-scale=1"/>'
    + '<meta name="robots" content="noindex,nofollow"/>'
    + '<title>管理后台 · SUMMON MECHA</title>' + styles + (headExtra || '') + '</head>';
  if (bare) return head + '<body class="login-body">' + inner + script + '</body></html>';
  return head + '<body><div class="shell">' + inner + script + '</div></body></html>';
}

function coreImportMap(nonce) {
  const nonceAttr = nonce ? ' nonce="' + nonce + '"' : '';
  return '<script type="importmap"' + nonceAttr + '>'
    + JSON.stringify({ imports: { '/admin/app-core.js': assetUrl('/admin/app-core.js') } })
    + '</script>';
}

/* ── 登录页 ── */
function loginPage(nonce) {
  return page(
    '<div class="login-wrap">'
    + '<div class="login-brand">SM</div>'
    + '<h1 class="login-title">SUMMON MECHA</h1>'
    + '<p class="login-hint">Control Plane · 请输入管理口令</p>'
    + '<input type="password" id="pw" class="login-input" placeholder="管理口令"/>'
    + '<button class="btn login-btn" id="go">进入控制面</button>'
    + '<p id="err" class="login-err"></p>'
    + '</div>',
    assetUrl('/admin/login.js'),
    true,
    nonce
  );
}

/* ── 控制台 ── */
function adminPage(nonce, controls = '') {
  return page(
    '<aside class="side">'
    + '<div class="side__brand"><b>SUMMON MECHA</b><span>CONTROL PLANE</span></div>'
    + '<nav id="tabs">'
    + '<div class="nav-group"><div class="nav-group__label">概览与增长</div>'
    + '<button class="navitem on" data-tab="dash"><span class="nav-dot"></span>数据看板</button>'
    + '<button class="navitem" data-tab="leads"><span class="nav-dot"></span>线索管理</button>'
    + '</div>'
    + '<div class="nav-group"><div class="nav-group__label">产品与智能</div>'
    + '<button class="navitem" data-tab="solutions"><span class="nav-dot"></span>场景与机型</button>'
    + '<button class="navitem" data-tab="rules"><span class="nav-dot"></span>AI 与 Agent</button>'
    + '<button class="navitem" data-tab="products"><span class="nav-dot"></span>机型与能力库</button>'
    + '</div>'
    + '<div class="nav-group"><div class="nav-group__label">系统与治理</div>'
    + '<button class="navitem" data-tab="logs"><span class="nav-dot"></span>操作日志</button>'
    + '<button class="navitem" data-tab="settings"><span class="nav-dot"></span>系统设置</button>'
    + '</div>'
    + '</nav>'
    + '<div class="side__foot">'
    + '<button class="btn side-logout" id="out">退出登录</button>'
    + '<div class="side__icp">沪ICP备2026036305号</div>'
    + '</div>'
    + '</aside>'
    + '<main class="main">'
    + '<div class="workspace">'
    + '<header class="page-head"><div>'
    + '<h1 id="pagetitle">数据看板</h1>'
    + '<p id="pagesub" class="page-sub">核心业务指标、全球访问流量与服务健康度</p>'
    + '</div></header>'
    + (controls ? '<section id="legacy-controls" class="panel" data-policy="' + controls + '" aria-label="经营功能移交"></section>' : '')
    + '<section id="tab-dash" class="tab-pane tab-pane--active"></section>'
    + '<section id="tab-leads" class="tab-pane"></section>'
    + '<section id="tab-solutions" class="tab-pane"></section>'
    + '<section id="tab-rules" class="tab-pane"></section>'
    + '<section id="tab-products" class="tab-pane"></section>'
    + '<section id="tab-logs" class="tab-pane"></section>'
    + '<section id="tab-settings" class="tab-pane"></section>'
    + '</div>'
    + '<div id="toast" class="toast"></div>'
    + '</main>',
    [assetUrl('/admin/app.js')],
    false,
    nonce,
    true,
    coreImportMap(nonce)
  );
}

module.exports = { loginPage, adminPage };
