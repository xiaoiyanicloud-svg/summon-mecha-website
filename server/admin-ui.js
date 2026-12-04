/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/admin-ui.js
   管理后台页面骨架（登录页 + 控制台）。
   CSS/客户端脚本在 server/admin-ui/ 下，由 admin.js 以 /admin/*.css|js 提供；
   这里只生成带 nonce 的 HTML，不再内联 700 行脚本。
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
  if (bare) return head + '<body>' + inner + script + '</body></html>';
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
    + '<h1 class="login-title">SUMMON MECHA</h1>'
    + '<p class="login-hint">管理后台 · 请输入口令</p>'
    + '<input type="password" id="pw" class="login-input" placeholder="管理口令"/>'
    + '<button class="btn login-btn" id="go">进入后台</button>'
    + '<p id="err" class="login-err"></p>'
    + '</div>',
    assetUrl('/admin/login.js'),
    true,
    nonce
  );
}

/* ── 控制台 ── */
function adminPage(nonce) {
  return page(
    '<aside class="side">'
    + '<div class="side__brand"><b>SUMMON MECHA</b><span>管理后台 · v2.1</span></div>'
    + '<nav id="tabs">'
    + '<button class="navitem on" data-tab="dash">📊 数据看板</button>'
    + '<button class="navitem" data-tab="leads">📋 线索管理</button>'
    + '<button class="navitem" data-tab="solutions">🤖 场景方案</button>'
    + '<button class="navitem" data-tab="rules">⚡ 推荐规则</button>'
    + '<button class="navitem" data-tab="products">📦 商品库</button>'
    + '<button class="navitem" data-tab="logs">🕘 操作日志</button>'
    + '<button class="navitem" data-tab="settings">⚙️ 扩展配置</button>'
    + '</nav>'
    + '<div class="side__foot"><button class="btn--ghost btn" id="out">退出登录</button>沪ICP备2026036305号</div>'
    + '</aside>'
    + '<main class="main">'
    + '<h1 id="pagetitle">数据看板</h1>'
    + '<section id="tab-dash" class="tab-pane tab-pane--active"></section>'
    + '<section id="tab-leads" class="tab-pane"></section>'
    + '<section id="tab-solutions" class="tab-pane"></section>'
    + '<section id="tab-rules" class="tab-pane"></section>'
    + '<section id="tab-products" class="tab-pane"></section>'
    + '<section id="tab-logs" class="tab-pane"></section>'
    + '<section id="tab-settings" class="tab-pane"></section>'
    + '<div id="toast" class="toast"></div>'
    + '</main>',
    [
      assetUrl('/admin/app.js'),
    ],
    false,
    nonce,
    true,
    coreImportMap(nonce)
  );
}

module.exports = { loginPage, adminPage };
