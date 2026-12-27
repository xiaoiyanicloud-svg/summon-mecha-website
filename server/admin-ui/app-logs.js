/* ── 操作日志：分类筛选 + 即时搜索 + 语义徽标 ── */
import { api, esc } from './app-core.js';

var logCat = 'all', logQ = '', logRows = [];

var NAME = {
  login_blocked: '登录被限流', 'password.change': '修改管理口令',
  'solutions.save': '保存场景方案', 'solutions.reset': '恢复默认方案', 'solutions.rollback': '回滚场景方案',
  'rules.save': '保存推荐规则', 'rules.reset': '恢复默认规则', 'rules.rollback': '回滚推荐规则', 'rules.test': '规则测试台',
  'ai.save': '保存 AI 配置', 'ai.reset': '重置 AI 配置', 'ai.test': 'AI 连通性探测',
  'advisor.knowledge.save': '保存能力库', 'advisor.knowledge.rollback': '回滚能力库',
  'advisor.simulate': 'Agent 调试模拟', 'advisor.eval': 'Agent 回归评测',
  'settings.save': '保存系统设置',
  'lead.update': '更新线索', 'lead.delete': '删除线索', 'leads.batch': '批量操作线索', 'leads.export': '导出线索 CSV',
  'data.export': '导出全量备份', 'data.import': '导入恢复数据', 'backup.run': '手动备份快照',
  'privacy.erase': 'GDPR 脱敏擦除', 'errors.clear': '清空前端报错',
  'notify.test': '测试通知 Webhook', 'notify.clear': '清空通知失败日志',
  'products.sync.dryRun': '预演同步主库', 'products.sync.apply': '正式同步主库',
  'products.rollback': '回滚主库', 'products.overrides.save': '保存商品覆盖',
  'products.local.save': '保存自建机型库',
};

function catOf(action) {
  if (!action || action === 'login' || action === 'login_blocked' || action === 'password.change') return 'auth';
  if (/^(ai|advisor|rules)\./.test(action)) return 'ai';
  if (/^(solutions|products)\./.test(action)) return 'catalog';
  return 'data';
}

function badgeOf(l) {
  var c = catOf(l.action || 'login');
  if (l.action === 'login_blocked' || l.ok === false) return '<span class="chip chip--danger">安全</span>';
  if (c === 'auth') return '<span class="chip chip--warn">认证</span>';
  if (c === 'ai') return '<span class="chip chip--info">AI/Agent</span>';
  if (c === 'catalog') return '<span class="chip chip--success">内容/机型</span>';
  return '<span class="chip chip--muted">治理</span>';
}

function paintLogs(box) {
  var q = logQ.toLowerCase();
  var filtered = logRows.filter(function (l) {
    if (logCat !== 'all' && catOf(l.action || 'login') !== logCat) return false;
    if (!q) return true;
    var actName = (l.action === 'login' || !l.action) ? (l.ok ? '登录成功' : '登录失败') : (NAME[l.action] || l.action);
    return [actName, l.action, l.ip, l.detail].some(function (v) { return String(v || '').toLowerCase().indexOf(q) >= 0; });
  });
  var html = filtered.map(function (l) {
    var act = (l.action === 'login' || !l.action) ? (l.ok ? '登录成功' : '登录失败（口令错误）') : (NAME[l.action] || l.action);
    return '<tr>'
      + '<td class="nowrap cell-muted">' + esc((l.at || '').replace('T', ' ').slice(0, 19)) + '</td>'
      + '<td class="nowrap">' + badgeOf(l) + '</td>'
      + '<td class="nowrap"><code>' + esc(l.ip || '') + '</code></td>'
      + '<td class="nowrap">' + esc(act) + '</td>'
      + '<td class="cell-muted">' + esc(l.detail || '') + '</td></tr>';
  }).join('');
  box.innerHTML = '<div class="table-wrap"><table class="table table--compact">'
    + '<thead><tr><th>时间</th><th>分类</th><th>IP</th><th>事件</th><th>详情</th></tr></thead><tbody>'
    + (html || '<tr><td colspan="5" class="empty-cell hint">没有匹配的审计日志</td></tr>')
    + '</tbody></table></div>';
}

export function renderLogs() {
  var el = document.getElementById('tab-logs');
  el.innerHTML = '<p class="hint">加载中…</p>';
  api('/api/admin/logs').then(function (r) {
    logRows = (r && r.logs) || [];
    el.innerHTML = '<div class="toolbar">'
      + '<div class="filter-bar mb-0" id="logFilters">'
      + [['all', '全部 (' + logRows.length + ')'], ['auth', '认证安全'], ['ai', 'AI 与 Agent'], ['catalog', '内容与机型'], ['data', '线索与数据']].map(function (p) {
        return '<button type="button" class="filter-pill' + (logCat === p[0] ? ' is-active' : '') + '" data-lcat="' + p[0] + '">' + p[1] + '</button>';
      }).join('')
      + '</div>'
      + '<input id="logSearch" class="fixed-200" placeholder="搜索 IP / 事件 / 详情…" value="' + esc(logQ) + '"/>'
      + '</div>'
      + '<div id="logBox"></div>';
    var box = document.getElementById('logBox');
    paintLogs(box);
    document.getElementById('logFilters').onclick = function (ev) {
      var b = ev.target.closest ? ev.target.closest('[data-lcat]') : null;
      if (!b) return;
      logCat = b.dataset.lcat;
      document.querySelectorAll('#logFilters [data-lcat]').forEach(function (x) { x.classList.toggle('is-active', x.dataset.lcat === logCat); });
      paintLogs(box);
    };
    document.getElementById('logSearch').addEventListener('input', function () {
      logQ = this.value.trim();
      paintLogs(box);
    });
  }).catch(function (e) { el.innerHTML = '<p class="danger">' + esc(e.message) + '</p>'; });
}
