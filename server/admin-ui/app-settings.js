/* ── 系统设置：4 个二级分段视图（品牌与站点 / 信任与法务 / 安全与通知 / 数据治理） ── */
import { api, esc, toast, permitted } from './app-core.js';

var setSub = 'brand';
var trustTab = 'credential';

var TRUST_GROUPS = [
  ['credential', '资质证书', [['name', '名称'], ['no', '编号'], ['issuer', '发证机构'], ['validTo', '有效期至']]],
  ['verify', '核验入口', [['label', '显示名'], ['url', '链接 URL']]],
  ['cases', '客户案例', [['client', '客户'], ['industry', '行业'], ['region', '地区'], ['period', '服务周期'], ['result', '交付成果']]],
  ['team', '核心团队', [['name', '姓名'], ['role', '职务'], ['bio', '履历']]],
];
var TROWS = {};

function trustCell(r, f) {
  var v = r[f];
  if (f === 'label' && v && typeof v === 'object') return v.zh || v.en || v.ja || '';
  return v || '';
}
function trustRows(g) {
  var grp = TRUST_GROUPS.filter(function (x) { return x[0] === g; })[0];
  if (!TROWS[g] || !TROWS[g].length) return '<p class="hint">暂无条目，点右上「＋ 添加」。</p>';
  return TROWS[g].map(function (r, ri) {
    return '<div class="trust-row">'
      + grp[2].map(function (fd) {
        return '<input class="trust-input' + ((fd[0] === 'bio' || fd[0] === 'result') ? ' trust-input--wide' : '') + '" placeholder="' + fd[1] + '" value="' + esc(trustCell(r, fd[0])) + '" data-tg="' + g + '" data-ti="' + ri + '" data-tf="' + fd[0] + '"/>';
      }).join('')
      + '<button class="btn btn--danger btn--sm fixed-none" data-tact="tdel" data-tg="' + g + '" data-ti="' + ri + '">删</button></div>';
  }).join('');
}
function drawTrustGroup(g) {
  var box = document.getElementById('tbody-' + g);
  if (box) box.innerHTML = trustRows(g);
}

export function renderSettings() {
  var el = document.getElementById('tab-settings');
  api('/api/admin/settings').then(function (r) {
    var cur = (r.settings && typeof r.settings === 'object' && !Array.isArray(r.settings)) ? r.settings : {};
    function push(patch, okMsg, errId, replaceAll) {
      var errEl = errId ? document.getElementById(errId) : null; if (errEl) errEl.textContent = '';
      var next = replaceAll ? patch : Object.assign({}, cur, patch);
      return api('/api/admin/settings', { method: 'PUT', body: JSON.stringify({ settings: next }) })
        .then(function () {
          cur = next;
          var sj = document.getElementById('sjson');
          if (sj) sj.value = JSON.stringify(next, null, 2);
          toast(okMsg);
          if (replaceAll) renderSettings();
        })
        .catch(function (e) { if (errEl) errEl.textContent = e.message; });
    }
    function val(id) { var n = document.getElementById(id); return n ? n.value.trim() : ''; }
    function setv(id, v) { var n = document.getElementById(id); if (n) n.value = v || ''; }
    function inp(id, ph, label) { return '<label class="form-field">' + label + '<input id="' + id + '" class="min-186" placeholder="' + ph + '"/></label>'; }
    var T = (cur.trust && typeof cur.trust === 'object') ? cur.trust : {};
    var TE = T.entity || {}, TS = T.sla || {}, TI = T.insurance || {}, TT = (T.terms && typeof T.terms === 'object') ? T.terms : {};

    var brandPane = ''
      + '<div class="card"><div class="panel__title">站点公告条（官网顶部，即时生效）</div>'
      + '<div class="form-grid form-grid--center">'
      + '<label class="checkbox-line"><input type="checkbox" id="annOn"/> 启用公告</label>'
      + '<input id="annText" class="grow-260" placeholder="公告文案，如：新企业客户专享试点支持"/>'
      + '<button class="btn" id="annSave">保存公告</button><span id="annErr" class="danger-small"></span></div></div>'
      + '<div class="card"><div class="panel__title">联系方式与备案（官网页脚实时显示）</div>'
      + '<div class="ai-grid">'
      + '<label class="form-field">业务咨询邮箱<input id="cemail" placeholder="hello@summonai.cn"/></label>'
      + '<label class="form-field">合作咨询邮箱<input id="ccoopemail" placeholder="1@summonai.cn"/></label>'
      + '<label class="form-field">联系电话<input id="cphone" placeholder="+86 21 1234 5678"/></label>'
      + '<label class="form-field">ICP 备案号<input id="cicp" placeholder="沪ICP备2026036305号"/></label>'
      + '<label class="form-field">公安备案号<input id="cps" placeholder="可选"/></label>'
      + '</div>'
      + '<div class="row row--between row--wrap mt-10"><span id="cerr" class="danger-small"></span>'
      + '<button class="btn" id="csave">保存联系方式</button></div></div>';

    var trustPane = ''
      + '<div class="card"><div class="panel__title">信任与资质（trust / sla / terms 页面数据源）</div>'
      + '<div class="panel__note">留空的字段在官网上一律整行隐藏，不显示占位符。SLA 数字为对外承诺，请核实后再填。</div>'
      + '<div class="panel__subtitle">公司主体</div><div class="ai-grid">'
      + inp('te_legalName', '上海召唤机甲科技有限公司', '公司全称')
      + inp('te_creditCode', '91310000MA1FL2XXXX', '统一社会信用代码')
      + inp('te_address', '上海市浦东新区XX路XX号', '注册地址')
      + inp('te_founded', '2023-06-12', '成立日期')
      + inp('te_legalRep', '法定代表人', '法定代表人')
      + '</div>'
      + '<div class="panel__subtitle">服务等级（SLA）</div><div class="ai-grid">'
      + inp('ts_respond', '2 小时内响应', '故障响应时限')
      + inp('ts_uptime', '99.0%', '机器人可用率')
      + inp('ts_swap', '24 小时内', '备用机替换时限')
      + inp('ts_operator', '每 3 台配 1 名', '操作员配置')
      + inp('ts_penalty', '合同总额的 5%', '违约金比例')
      + '</div>'
      + '<div class="panel__subtitle">保险与条款</div><div class="ai-grid">'
      + inp('ti_carrier', '承保公司', '承保公司')
      + inp('ti_policyNo', '保单号', '保单号')
      + inp('ti_coverage', '设备损坏 / 公众责任', '承保范围')
      + inp('ti_limit', '单次事故 500 万元', '保额')
      + inp('tt_law', '适用中华人民共和国法律', '适用法律与签约主体')
      + '</div>'
      + '<div class="panel__subtitle">清单管理</div>'
      + '<div class="filter-bar" id="trustTabs">'
      + TRUST_GROUPS.map(function (g) {
        return '<button type="button" class="filter-pill' + (trustTab === g[0] ? ' is-active' : '') + '" data-ttab="' + g[0] + '">' + g[1] + '</button>';
      }).join('')
      + '</div>'
      + '<div id="trustedit"></div>'
      + '<div class="row row--between row--wrap mt-12"><span id="terr" class="danger-small"></span>'
      + '<button class="btn" id="tsave">保存信任与资质</button></div></div>';

    var securityPane = ''
      + '<div class="card panel--info"><div class="panel__title">管理口令修改</div>'
      + '<div class="ai-grid">'
      + '<label class="form-field">旧口令<input type="password" id="pwold"/></label>'
      + '<label class="form-field">新口令（至少 8 位）<input type="password" id="pwnew"/></label>'
      + '<label class="form-field">确认新口令<input type="password" id="pwnew2"/></label>'
      + '</div>'
      + '<div class="row row--between row--wrap mt-10">'
      + '<span id="pwerr" class="danger-small"></span>'
      + '<button class="btn" id="pwsave">修改口令</button></div>'
      + '<div id="authMeta" class="hint mt-10">正在读取口令来源…</div>'
      + '<div class="hint mt-6">修改成功后所有会话立即失效，需重新登录。口令以 scrypt 哈希存于 data/admin.json。</div></div>'
      + '<div class="card"><div class="toolbar"><span class="panel__title">线索通知 Webhook（失败退避重试 3 次）</span>'
      + '<span class="toolbar__group"><button class="btn btn--ghost btn--sm" id="notifyTest">发送测试通知</button>'
      + '<button class="btn btn--danger btn--sm" id="notifyClear">清空失败记录</button></span></div>'
      + '<div id="notifyMeta" class="hint mb-10">读取状态中…</div>'
      + '<div id="notifyBox"></div></div>';

    var dataPane = ''
      + '<div class="card"><div class="panel__title">数据备份与迁移（D4）</div>'
      + '<div class="toolbar">'
      + '<span class="toolbar__group">'
      + '<a class="btn btn--ghost btn--bare" href="/api/admin/export">导出全部数据（JSON）</a>'
      + '<label class="btn btn--ghost btn--file">导入备份<input type="file" id="impfile" class="file-input" accept=".json"/></label>'
      + '<button type="button" class="btn btn--ghost" id="snapRun">立即备份快照</button>'
      + '</span></div>'
      + '<div id="impmsg" class="hint">导出含线索 / 方案 / 规则 / 配置 / 能力库，导入为覆盖式恢复。</div>'
      + '<div id="snapBox" class="hint mt-6">读取备份状态中…</div></div>'
      + '<div class="card"><div class="panel__title">隐私合规（GDPR / 个人信息权利）</div>'
      + '<div class="form-grid form-grid--center">'
      + '<input id="gdprEmail" class="grow-220" placeholder="输入客户邮箱检索热文件与归档"/>'
      + '<button type="button" class="btn btn--ghost" id="gdprLookup">检索记录</button>'
      + '<button type="button" class="btn btn--danger" id="gdprErase">擦除热文件 PII</button>'
      + '</div><div id="gdprOut" class="hint mt-6">仅擦除热文件中的姓名/邮箱/公司/需求/备注/IP 哈希；审计日志不留明文邮箱。</div></div>'
      + '<details class="fold"><summary class="fold__sum">高级 · 通用扩展 JSON（GET /api/settings）</summary><div class="fold__body">'
      + '<p class="hint mb-10">整体替换语义：仅在需要批量编辑或调试底层配置时使用。</p>'
      + '<textarea id="sjson" rows="12" class="input-code">' + esc(JSON.stringify(r.settings || {}, null, 2)) + '</textarea>'
      + '<div class="row row--between row--wrap mt-10"><span id="serr" class="danger-small"></span>'
      + '<button class="btn" id="ssave">保存 JSON</button></div></div></details>';

    el.innerHTML = ''
      + '<div class="subnav" id="setSubnav">'
      + '<button type="button" class="subnav__btn' + (setSub === 'brand' ? ' is-active' : '') + '" data-ssub="brand">品牌与站点</button>'
      + '<button type="button" class="subnav__btn' + (setSub === 'trust' ? ' is-active' : '') + '" data-ssub="trust">信任与法务</button>'
      + '<button type="button" class="subnav__btn' + (setSub === 'security' ? ' is-active' : '') + '" data-ssub="security">安全与通知</button>'
      + '<button type="button" class="subnav__btn' + (setSub === 'data' ? ' is-active' : '') + '" data-ssub="data">数据治理与高级</button>'
      + '</div>'
      + '<div class="subpane' + (setSub === 'brand' ? ' is-active' : '') + '" data-spane="brand">' + brandPane + '</div>'
      + '<div class="subpane' + (setSub === 'trust' ? ' is-active' : '') + '" data-spane="trust">' + trustPane + '</div>'
      + '<div class="subpane' + (setSub === 'security' ? ' is-active' : '') + '" data-spane="security">' + securityPane + '</div>'
      + '<div class="subpane' + (setSub === 'data' ? ' is-active' : '') + '" data-spane="data">' + dataPane + '</div>';

    var subnav = document.getElementById('setSubnav');
    if (subnav) {
      subnav.onclick = function (ev) {
        var b = ev.target.closest ? ev.target.closest('[data-ssub]') : null;
        if (!b) return;
        setSub = b.dataset.ssub;
        subnav.querySelectorAll('[data-ssub]').forEach(function (x) { x.classList.toggle('is-active', x.dataset.ssub === setSub); });
        el.querySelectorAll('[data-spane]').forEach(function (p) { p.classList.toggle('is-active', p.dataset.spane === setSub); });
      };
    }

    var ann = cur.announcement || {};
    document.getElementById('annOn').checked = !!ann.enabled;
    document.getElementById('annText').value = ann.text || '';
    document.getElementById('annSave').onclick = function () {
      push({ announcement: { enabled: document.getElementById('annOn').checked, text: document.getElementById('annText').value } }, '公告已更新', 'annErr');
    };

    var ce = cur.contact || {};
    setv('cemail', ce.email); setv('ccoopemail', ce.coopEmail); setv('cphone', ce.phone);
    var bd = cur.beian || {}; setv('cicp', bd.icp); setv('cps', bd.ps);
    document.getElementById('csave').onclick = function () {
      var email = val('cemail'), coopEmail = val('ccoopemail'), phone = val('cphone');
      var beian = { icp: val('cicp'), ps: val('cps') };
      var emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
      if (email && !emailRe.test(email)) { document.getElementById('cerr').textContent = '业务咨询邮箱格式不对'; return; }
      if (coopEmail && !emailRe.test(coopEmail)) { document.getElementById('cerr').textContent = '合作咨询邮箱格式不对'; return; }
      push({ contact: Object.assign({}, ce, { email: email, coopEmail: coopEmail, phone: phone }), beian: beian }, '联系方式已保存，官网页脚已更新', 'cerr');
    };

    api('/api/admin/auth').then(function (a) {
      var am = document.getElementById('authMeta'); if (!am || !a) return;
      var srcMap = { env: '环境变量 ADMIN_PASSWORD', file: 'data/admin.json（' + esc(a.algo || 'scrypt') + '）', none: '未配置' };
      am.textContent = '当前口令来源：' + (srcMap[a.source] || a.source) + (a.updatedAt ? ' · 更新于 ' + String(a.updatedAt).slice(0, 19).replace('T', ' ') : '');
    }).catch(function () { var am = document.getElementById('authMeta'); if (am) am.textContent = '当前口令来源：读取失败'; });

    function loadNotify() {
      if (!permitted('/api/admin/notify/status')) return;
      api('/api/admin/notify/status').then(function (n) {
        var nm = document.getElementById('notifyMeta'), nb = document.getElementById('notifyBox');
        if (nm) nm.textContent = (n.configured ? '已配置 NOTIFY_WEBHOOK_URL' : '未配置 NOTIFY_WEBHOOK_URL') + ' · 失败记录 ' + n.failures + ' 条';
        if (nb) {
          if (!n.items || !n.items.length) nb.innerHTML = '';
          else nb.innerHTML = '<div class="table-wrap"><table class="table table--compact"><thead><tr><th>时间</th><th>线索</th><th>重试</th><th>原因</th></tr></thead><tbody>'
            + n.items.map(function (it) { return '<tr><td class="nowrap">' + esc((it.at || '').slice(0, 19).replace('T', ' ')) + '</td><td>' + esc(it.id || '') + '</td><td>' + esc(it.attempts || 0) + '</td><td>' + esc(it.error || '') + '</td></tr>'; }).join('')
            + '</tbody></table></div>';
        }
      }).catch(function () { var nm = document.getElementById('notifyMeta'); if (nm) nm.textContent = '通知状态读取失败'; });
    }
    loadNotify();
    document.getElementById('notifyTest').onclick = function () {
      var b = this; b.disabled = true;
      api('/api/admin/notify/test', { method: 'POST' }).then(function () { toast('测试通知已送达'); loadNotify(); })
        .catch(function (e) { toast('测试失败：' + e.message); loadNotify(); })
        .finally(function () { b.disabled = false; });
    };
    document.getElementById('notifyClear').onclick = function () {
      if (!confirm('确认清空通知失败记录？')) return;
      api('/api/admin/notify/failures/clear', { method: 'POST' }).then(function () { toast('已清空'); loadNotify(); }).catch(function (e) { toast(e.message); });
    };

    function loadBackups() {
      api('/api/admin/backups').then(function (b) {
        var box = document.getElementById('snapBox'); if (!box) return;
        var list = b.backups || [];
        var head = '共 ' + list.length + ' 份快照' + (b.running ? '（快照进行中…）' : '') + ' · 异地目录：' + (b.offsiteConfigured ? '已配置' : '未配置');
        if (!list.length) { box.textContent = head + '；暂无快照。'; return; }
        var latest = list[0];
        box.textContent = head + ' · 最新：' + latest.name + '（' + latest.files + ' 文件 / ' + (latest.bytes / 1024).toFixed(1) + 'KB）';
      }).catch(function () { var box = document.getElementById('snapBox'); if (box) box.textContent = '备份状态读取失败'; });
    }
    loadBackups();
    document.getElementById('snapRun').onclick = function () {
      var b = this; b.disabled = true;
      api('/api/admin/backups/run', { method: 'POST' }).then(function (r) { toast(r.skipped ? (r.message || '本分钟内已有快照') : ('快照完成：' + r.files + ' 个文件')); loadBackups(); })
        .catch(function (e) { toast(e.message); }).finally(function () { b.disabled = false; });
    };

    document.getElementById('gdprLookup').onclick = function () {
      var email = val('gdprEmail'), out = document.getElementById('gdprOut');
      if (!email) { out.textContent = '请先输入邮箱'; return; }
      api('/api/admin/privacy/lookup?email=' + encodeURIComponent(email)).then(function (r) {
        out.textContent = '匹配 ' + r.count + ' 条（热文件 ' + r.hot + ' / 归档 ' + r.archived + '）';
      }).catch(function (e) { out.textContent = e.message; });
    };
    document.getElementById('gdprErase').onclick = function () {
      var email = val('gdprEmail'), out = document.getElementById('gdprOut');
      if (!email) { out.textContent = '请先输入邮箱'; return; }
      if (!confirm('确认擦除该邮箱在热文件中的所有个人信息？不可恢复。')) return;
      api('/api/admin/privacy/erase', { method: 'POST', body: JSON.stringify({ email: email }) }).then(function (r) {
        toast('已擦除 ' + r.erased + ' 条');
        out.textContent = '已擦除热文件 ' + r.erased + ' 条' + (r.archivedSkipped ? '；另有 ' + r.archivedSkipped + ' 条在归档只读文件中。' : '');
      }).catch(function (e) { out.textContent = e.message; });
    };

    setv('te_legalName', TE.legalName); setv('te_creditCode', TE.creditCode);
    setv('te_address', TE.address); setv('te_founded', TE.founded); setv('te_legalRep', TE.legalRep);
    setv('ts_respond', TS.respond); setv('ts_uptime', TS.uptime); setv('ts_swap', TS.swap);
    setv('ts_operator', TS.operator); setv('ts_penalty', TS.penalty);
    setv('ti_carrier', TI.carrier); setv('ti_policyNo', TI.policyNo);
    setv('ti_coverage', TI.coverage); setv('ti_limit', TI.limit);
    setv('tt_law', TT.law);

    TROWS.credential = (T.credential && T.credential.length) ? T.credential.slice() : [];
    TROWS.verify = (T.verify && T.verify.length) ? T.verify.slice() : [];
    TROWS.cases = (cur.cases && cur.cases.length) ? cur.cases.slice() : [];
    TROWS.team = (cur.team && cur.team.length) ? cur.team.slice() : [];
    document.getElementById('trustedit').innerHTML = TRUST_GROUPS.map(function (g) {
      return '<div class="subpane' + (trustTab === g[0] ? ' is-active' : '') + '" data-tpane="' + g[0] + '">'
        + '<div class="toolbar"><span class="muted-small">' + g[1] + '</span>'
        + '<button type="button" class="btn btn--ghost btn--sm" data-tact="tadd" data-tg="' + g[0] + '">＋ 添加</button></div>'
        + '<div id="tbody-' + g[0] + '">' + trustRows(g[0]) + '</div></div>';
    }).join('');
    document.getElementById('trustTabs').onclick = function (ev) {
      var b = ev.target.closest ? ev.target.closest('[data-ttab]') : null;
      if (!b) return;
      trustTab = b.dataset.ttab;
      document.querySelectorAll('#trustTabs [data-ttab]').forEach(function (x) { x.classList.toggle('is-active', x.dataset.ttab === trustTab); });
      document.querySelectorAll('[data-tpane]').forEach(function (p) { p.classList.toggle('is-active', p.dataset.tpane === trustTab); });
    };
    el.oninput = function (ev) {
      var t = ev.target;
      if (t.dataset && t.dataset.tg && TROWS[t.dataset.tg] && TROWS[t.dataset.tg][+t.dataset.ti]) {
        var row = TROWS[t.dataset.tg][+t.dataset.ti], f = t.dataset.tf;
        if (f === 'label' && row.label && typeof row.label === 'object') row.label.zh = t.value;
        else row[f] = t.value;
      }
    };
    el.onclick = function (ev) {
      var b = ev.target.closest ? ev.target.closest('[data-tact]') : null; if (!b) return;
      var g = b.dataset.tg;
      if (b.dataset.tact === 'tadd') { if (!TROWS[g]) TROWS[g] = []; TROWS[g].push(g === 'verify' ? { label: { zh: '', en: '', ja: '' }, url: '' } : {}); }
      else TROWS[g].splice(+b.dataset.ti, 1);
      drawTrustGroup(g);
    };

    document.getElementById('tsave').onclick = function () {
      push({
        trust: Object.assign({}, T, {
          entity: Object.assign({}, TE, { legalName: val('te_legalName'), creditCode: val('te_creditCode'), address: val('te_address'), founded: val('te_founded'), legalRep: val('te_legalRep') }),
          sla: { respond: val('ts_respond'), uptime: val('ts_uptime'), swap: val('ts_swap'), operator: val('ts_operator'), penalty: val('ts_penalty') },
          insurance: { carrier: val('ti_carrier'), policyNo: val('ti_policyNo'), coverage: val('ti_coverage'), limit: val('ti_limit') },
          terms: Object.assign({}, TT, { law: val('tt_law') }),
          credential: TROWS.credential || [],
          verify: TROWS.verify || [],
        }),
        cases: TROWS.cases || [],
        team: TROWS.team || [],
      }, '信任与资质已保存，官网对应页面已更新', 'terr');
    };

    document.getElementById('ssave').onclick = function () {
      var errEl = document.getElementById('serr'); errEl.textContent = '';
      var obj; try { obj = JSON.parse(document.getElementById('sjson').value || '{}'); } catch (e) { errEl.textContent = 'JSON 语法错误：' + e.message; return; }
      if (typeof obj !== 'object' || obj === null || Array.isArray(obj)) { errEl.textContent = '请填写一个 JSON 对象'; return; }
      push(obj, '配置已保存', 'serr', true);
    };

    document.getElementById('impfile').onchange = function () {
      var input = this, f = input.files[0]; if (!f) return;
      var msg = document.getElementById('impmsg'), rd = new FileReader();
      rd.onerror = function () { msg.textContent = '读取文件失败，请重新选择'; input.value = ''; };
      rd.onload = function () {
        var data; try { data = JSON.parse(rd.result); } catch (e) { msg.textContent = '文件不是合法 JSON：' + e.message; input.value = ''; return; }
        if (!confirm('导入将覆盖当前的线索/方案/规则/配置，确认继续？')) { input.value = ''; return; }
        api('/api/admin/import', { method: 'POST', body: JSON.stringify(data) })
          .then(function (r) {
            msg.textContent = '导入完成：' + JSON.stringify(r.counts) + '，正在刷新…';
            toast('数据已恢复，正在刷新');
            setTimeout(function () { location.reload(); }, 900);
          })
          .catch(function (e) { msg.textContent = '导入失败：' + e.message; input.value = ''; });
      };
      rd.readAsText(f);
    };

    document.getElementById('pwsave').onclick = function () {
      var err = document.getElementById('pwerr'); err.textContent = '';
      var oldEl = document.getElementById('pwold'), npEl = document.getElementById('pwnew'), np2El = document.getElementById('pwnew2');
      var old = oldEl.value, np = npEl.value, np2 = np2El.value;
      if (!old) { err.textContent = '先输入旧口令'; return; }
      if (np.length < 8) { err.textContent = '新口令至少 8 位'; return; }
      if (np !== np2) { err.textContent = '两次新口令不一致'; return; }
      if (np === old) { err.textContent = '新口令不能与旧口令相同'; return; }
      api('/api/admin/password', { method: 'POST', body: JSON.stringify({ oldPassword: old, newPassword: np }) })
        .then(function () { toast('口令已修改，正在退出登录'); setTimeout(function () { location.href = '/admin/login'; }, 600); })
        .catch(function (e) { err.textContent = e.message; });
    };
  });
}
