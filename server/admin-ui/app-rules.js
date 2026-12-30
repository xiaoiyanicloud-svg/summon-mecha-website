/* ── AI 与 Agent：三大二级工作区（模型与路由 / Agent 工作台 / 兜底规则） ── */
import { api, esc, toast, permitted } from './app-core.js';

var PRESETS = [
  { id: 'custom', label: '自定义 / 保持当前', baseUrl: '', model: '' },
  { id: 'openai', label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  { id: 'gemini', label: 'Google Gemini (OpenAI 兼容)', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-2.5-flash' },
  { id: 'deepseek', label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  { id: 'qwen', label: '通义千问 (DashScope)', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus' },
  { id: 'glm', label: '智谱 GLM', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-flash' },
  { id: 'kimi', label: 'Moonshot Kimi', baseUrl: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-8k' },
  { id: 'openrouter', label: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o-mini' },
];

var aiSub = 'model';
var openRuleIdx = -1;

export function renderRules() {
  var el = document.getElementById('tab-rules');
  el.innerHTML = '<p class="hint">加载中…</p>';
  Promise.all([
    permitted('/api/admin/rules') ? api('/api/admin/rules') : null,
    api('/api/admin/rules/history').catch(function () { return { history: [] }; }),
    api('/api/admin/ai').catch(function () { return null; }),
  ]).then(function (triple) {
    var r = triple[0] || {};
    var hist = (triple[1] && triple[1].history) || [];
    var aiCfg = triple[2];
    var rules = (r.rules && r.rules.length) ? r.rules : JSON.parse(JSON.stringify(r.defaults || []));
    var evidenceRequested = el.dataset.openEvidence === 'true';
    if (evidenceRequested && permitted('/api/admin/advisor/knowledge')) {
      delete el.dataset.openEvidence;
      aiSub = 'agent';
    }
    var available = [['model', 'ai'], ['agent', 'advisor/knowledge'], ['rules', 'rules']]
      .filter(pair => permitted('/api/admin/' + pair[1])).map(pair => pair[0]);
    if (!available.length) { el.textContent = '此功能已归档。'; return; }
    if (!available.includes(aiSub)) aiSub = available[0];
    drawRules(el, r, rules, hist, aiCfg);
    if (evidenceRequested && permitted('/api/admin/advisor/knowledge')) {
      loadEvidenceEditor();
      document.getElementById('advEvidenceLoad').focus();
    }
  }).catch(function (e) { el.innerHTML = '<p class="danger">' + esc(e.message) + '</p>'; });
}

function ruleLangMiss(rule) {
  var miss = [], F = { robot: '机器人配置', scene: '部署场景', deploy: '部署计划', delivery: '服务包含' };
  Object.keys(F).forEach(function (k) {
    ['zh', 'en', 'ja'].forEach(function (lg) {
      if (!(rule.result && rule.result[k] && rule.result[k][lg])) miss.push(F[k] + '·' + lg);
    });
  });
  return miss;
}

function keyMeta(has, hint, source) {
  if (!has) return '未配置密钥';
  var src = source === 'admin' ? '后台已保存' : (source === 'env' ? '环境变量' : '已配置');
  return src + ' · ' + (hint || '****') + '（留空即保留）';
}

function modelPaneHtml(ai, eng) {
  var pv = eng.provider || {};
  var NAMES = { main: '主库 AI', openai: 'LLM', local: '本地规则' };
  var chainHtml = '';
  if (pv.chain && pv.chain.length) {
    var tr = eng.traffic || {};
    chainHtml = '<div class="chain-bar">'
      + '<span class="muted-small">线上路由链路：</span>'
      + pv.chain.map(function (p) { return '<span class="chip ' + (p === 'local' ? 'chip--muted' : 'chip--info') + '">' + NAMES[p] + '</span>'; }).join('<span class="chain-arrow">→</span>')
      + (tr.total ? '<span class="hint">｜ 样本 ' + tr.total + ' · 回退率 ' + Math.round((tr.fallbackRate || 0) * 100) + '% · p50 ' + (tr.p50Ms === null ? '—' : tr.p50Ms + 'ms') + '</span>' : '')
      + '</div>';
  }
  if (!ai) {
    return chainHtml + '<div class="card panel--danger"><p class="hint danger">未能读取 /api/admin/ai，请确认服务已重启。</p></div>';
  }
  var providerOpts = [
    ['auto', '自动链（主库 AI → LLM → 本地规则）'],
    ['openai', '仅 LLM（OpenAI 兼容 → 本地规则）'],
    ['main', '仅主库 AI（外部主库 → 本地规则）'],
    ['local', '仅本地规则（停用远端 AI）'],
  ].map(function (p) { return '<option value="' + p[0] + '"' + (ai.provider === p[0] ? ' selected' : '') + '>' + p[1] + '</option>'; }).join('');
  var presetOpts = PRESETS.map(function (p) { return '<option value="' + p.id + '">' + esc(p.label) + '</option>'; }).join('');

  return chainHtml
    + '<div class="card">'
    + '<div class="row row--between row--wrap row--mb-lg">'
    + '<div class="panel__title">核心模型连接</div>'
    + '<span class="toolbar__group">'
    + '<span class="chip ' + (ai.isCustom ? 'chip--info' : 'chip--muted') + '">' + (ai.isCustom ? '自定义配置' : '环境变量默认') + '</span>'
    + (ai.hasApiKey ? '<span class="chip chip--success">密钥就绪</span>' : '<span class="chip chip--warn">未配密钥</span>')
    + '</span></div>'
    + '<div class="ai-grid">'
    + '<label class="form-field">召唤路由策略<select id="aiProvider">' + providerOpts + '</select></label>'
    + '<label class="form-field">小召 Agent 提取模式<select id="aiAdvisorMode">'
    + '<option value="local"' + ((ai.advisorMode || 'local') === 'local' ? ' selected' : '') + '>纯本地确定性引擎（零外发）</option>'
    + '<option value="assisted"' + (ai.advisorMode === 'assisted' ? ' selected' : '') + '>远端证据提取增强（P4 防幻觉）</option>'
    + '</select></label>'
    + '<label class="form-field">小召兼容 API 地址<input id="advisorBaseUrl" value="' + esc(ai.advisorBaseUrl || '') + '"></label>'
    + '<label class="form-field">小召模型标识<input id="advisorModel" value="' + esc(ai.advisorModel || '') + '"></label>'
    + '<label class="form-field">小召独立密钥<input type="password" autocomplete="new-password" id="advisorKey" placeholder="' + esc(ai.advisorKeyHint || '未配置') + '"></label>'
    + '<label><input type="checkbox" id="advisorClearKey">清除小召密钥</label>'
    + '<label><input type="checkbox" id="advisorPublic"' + (ai.advisorPublic ? ' checked' : '') + '>允许客户主动选择增强</label>'
    + '<label class="form-field">服务商快速预设<select id="aiPreset">' + presetOpts + '</select></label>'
    + '<label class="form-field">LLM Base URL<input id="aiBaseUrl" class="input-code" value="' + esc(ai.llmBaseUrl || '') + '" placeholder="https://api.openai.com/v1"/></label>'
    + '<label class="form-field">模型名称（Model）<input id="aiModel" class="input-code" value="' + esc(ai.llmModel || '') + '" placeholder="gpt-4o-mini"/></label>'
    + '<label class="form-field">API Key（仅私有文件 0600 存储）<input id="aiApiKey" type="password" autocomplete="new-password" placeholder="留空表示保留原密钥"/>'
    + '<span class="ai-key-meta">' + esc(keyMeta(ai.hasApiKey, ai.apiKeyHint, ai.apiKeySource)) + '</span></label>'
    + '</div>'
    + '<details class="fold mt-10"><summary class="fold__sum">高级选项 · 系统提示词 · 超时 · 主库 AI 上游</summary><div class="fold__body">'
    + '<label class="form-field mb-10">附加系统提示词（可选，约束语气与推荐原则）'
    + '<textarea id="aiPrompt" class="ai-prompt" placeholder="例如：优先推荐已上架机型，大型展会提醒提前 3 天彩排。">' + esc(ai.systemPrompt || '') + '</textarea></label>'
    + '<div class="ai-grid">'
    + '<label class="form-field">LLM 超时（ms）<input id="aiLlmTimeout" type="number" min="500" max="60000" value="' + esc(String(ai.llmTimeoutMs || 10000)) + '"/></label>'
    + '<label class="form-field">主库 AI URL<input id="aiMainUrl" class="input-code" value="' + esc(ai.mainUrl || '') + '" placeholder="https://main.example.com/api/platform/website/recommend"/></label>'
    + '<label class="form-field">主库 AI Token<input id="aiMainToken" type="password" autocomplete="new-password" placeholder="留空表示保留原 Token"/>'
    + '<span class="ai-key-meta">' + esc(keyMeta(ai.hasMainToken, ai.mainTokenHint, ai.mainTokenSource)) + '</span></label>'
    + '<label class="form-field">主库 AI 超时（ms）<input id="aiMainTimeout" type="number" min="200" max="30000" value="' + esc(String(ai.mainTimeoutMs || 6000)) + '"/></label>'
    + '</div>'
    + '<div class="row row--wrap mt-6">'
    + '<label class="checkbox-line"><input type="checkbox" id="aiClearKey"/> 清除后台保存的 LLM API Key</label>'
    + '<label class="checkbox-line"><input type="checkbox" id="aiClearToken"/> 清除后台保存的主库 Token</label>'
    + '</div></div></details>'
    + '<div class="row row--between row--wrap mt-10">'
    + '<span id="aiErr" class="danger-small"></span>'
    + '<span class="toolbar__group">'
    + (ai.isCustom ? '<button type="button" class="btn btn--ghost" id="aiReset">恢复环境默认</button>' : '')
    + '<button type="button" class="btn" id="aiSave">保存 AI 配置</button>'
    + '</span></div>'
    + '</div>'
    + '<div class="card">'
    + '<div class="panel__title">实时连通性探测</div>'
    + '<div class="form-grid form-grid--center">'
    + '<select id="aiTestTarget" class="fixed-140">'
    + '<option value="auto">按当前链路</option><option value="openai">测 LLM</option><option value="main">测主库 AI</option><option value="local">测本地规则</option>'
    + '</select>'
    + '<input id="aiTestNeed" class="grow-260" value="上海展会需要两台人形机器人迎宾讲解" placeholder="输入测试需求"/>'
    + '<button type="button" class="btn btn--ghost" id="aiTest">测试连通性</button>'
    + '</div>'
    + '<div id="aiTestOut" class="test-output is-hidden"></div>'
    + '</div>';
}

function agentPaneHtml() {
  return '<div class="grid-2">'
    + '<div class="card"><div class="panel__title">多轮对话沙盒（不写入真实线索）</div>'
    + '<div class="ai-grid">'
    + '<label class="form-field">语言<select id="advLang"><option value="zh">中文</option><option value="en">English</option><option value="ja">日本語</option></select></label>'
    + '<label class="form-field">市场<select id="advMarket"><option value="US">美国 (US)</option><option value="global">全球</option></select></label>'
    + '<label class="form-field">流程<select id="advFlow"><option value="">自动识别</option><option value="events">展会 events</option><option value="enterprise">活动 enterprise</option><option value="skills">技能 skills</option><option value="education">教育 education</option><option value="cleaning">清洁 cleaning</option><option value="warehouse">仓储 warehouse</option></select></label>'
    + '</div>'
    + '<div class="form-grid form-grid--center">'
    + '<input id="advInput" class="grow-220" placeholder="如：拉斯维加斯展位三天，两台，总预算八千美元"/>'
    + '<button type="button" class="btn" id="advSend">发送</button>'
    + '<button type="button" class="btn btn--ghost" id="advReset">重置</button>'
    + '</div>'
    + '<p class="hint">默认离线。启用远程自检时只使用合成样本，可能产生 API 费用。</p>'
    + '<label class="checkbox-line"><input type="checkbox" id="advRemote">本轮使用已配置的模型</label>'
    + '<div id="advOut" class="test-output is-hidden"></div>'
    + '</div>'
    + '<div class="card"><div class="panel__title">回归评测套件（24 案例 × 3 语 + 8 项 P4 护栏）</div>'
    + '<p class="panel__note">验证槽位分离（台数/人数/天数/分钟）、预算口径、修订失效传播以及反幻觉/防注入红线。</p>'
    + '<button type="button" class="btn" id="advEvalBtn">一键运行 80 项评测</button>'
    + '<div id="advEvalOut" class="test-output is-hidden"></div>'
    + '</div></div>'
    + '<section class="card"><div class="panel__title">小召场景资料</div>'
    + '<button type="button" class="btn" id="advKnowledgeLoad">加载场景编辑器</button><div id="advKnowledge"></div></section>'
    + '<section class="card"><div class="panel__title">交付证据</div>'
    + '<button type="button" class="btn" id="advEvidenceLoad">加载证据编辑器</button><div id="advEvidence"></div></section>';
}

function rulesPaneHtml(r, rules, hist, eng, isCustom) {
  var h = '';
  if (eng.rulesError) {
    h += '<div class="panel__warning">规则文件无效，当前使用内置 4 条兜底：' + esc(eng.rulesError) + '</div>';
  }
  h += '<div class="toolbar toolbar--sticky">'
    + '<span class="muted-text">' + (isCustom ? '自定义规则 ' + r.rules.length + ' 条' : '内置默认 4 条') + ' · 按顺序匹配，首条命中返回</span>'
    + '<span class="toolbar__group"><span id="rerr" class="danger-small"></span>'
    + '<button type="button" class="btn btn--ghost" id="radd">＋ 添加规则</button>'
    + '<button type="button" class="btn" id="rsave">保存并生效</button></span></div>';

  if (hist.length) {
    h += '<details class="fold"><summary class="fold__sum">历史规则快照回滚（最多保留 10 份）</summary><div class="fold__body">'
      + '<span class="toolbar__group"><select id="ruleHistSel" class="fixed-200">'
      + hist.map(function (x) { return '<option value="' + esc(x.name) + '">' + esc((x.savedAt || '').slice(0, 19).replace('T', ' ')) + '（' + esc(x.count) + ' 条）</option>'; }).join('')
      + '</select><button type="button" class="btn btn--ghost btn--sm" id="ruleRollback">回滚此版本</button></span>'
      + '</div></details>';
  }

  h += '<div class="card"><div class="panel__title">规则干跑测试台</div>'
    + '<div class="form-grid form-grid--center">'
    + '<input id="rtneed" class="grow-260" placeholder="输入客户需求原文，如：我需要机器人用于迪拜酒店接待"/>'
    + '<button type="button" class="btn btn--ghost" id="rtest">测试匹配</button></div>'
    + '<div id="rtout" class="test-output is-hidden"></div></div>';

  h += '<div id="rlist">';
  var FIELDS = [['robot', '机器人配置', '迎宾服务机器人 ×2'], ['scene', '部署场景', '购物中心中庭'], ['deploy', '部署计划', '开业前 3 天进场调试'], ['delivery', '服务包含', '含操作员与远程运维']];
  var LANGS = [['zh', '中'], ['en', 'EN'], ['ja', '日']];
  rules.forEach(function (rule, i) {
    var miss = ruleLangMiss(rule);
    var rxok = true, rxmsg = '';
    try { new RegExp(rule.test, 'i'); } catch (e) { rxok = false; rxmsg = e.message; }
    var isOpen = openRuleIdx === i;
    var previewRobot = (rule.result && rule.result.robot && rule.result.robot.zh) || '未填中文配置';
    h += '<fieldset class="rule-card acc-card' + (isOpen ? ' is-open' : '') + '" data-rcard="' + i + '">'
      + '<div class="acc-head">'
      + '<div class="acc-head__main">'
      + '<div class="acc-meta">'
      + '<span class="acc-title" data-rulename="' + i + '">第 ' + (i + 1) + ' 条 · ' + esc(previewRobot) + '</span>'
      + '<div class="acc-sub"><code>' + esc((rule.test || '').slice(0, 48)) + '</code></div>'
      + '</div></div>'
      + '<span class="toolbar__group">'
      + '<span data-rumiss="' + i + '" class="miss ' + (miss.length ? 'is-warn' : 'is-ok') + '">' + (miss.length ? '待补 ' + miss.length : '三语完整 ✓') + '</span>'
      + '<button type="button" class="btn btn--ghost btn--sm" data-ract="toggle" data-i="' + i + '">' + (isOpen ? '收起' : '编辑') + '</button>'
      + '<button type="button" class="btn btn--ghost btn--sm" data-ract="mv" data-i="' + i + '" data-d="-1">↑</button>'
      + '<button type="button" class="btn btn--ghost btn--sm" data-ract="mv" data-i="' + i + '" data-d="1">↓</button>'
      + '<button type="button" class="btn btn--danger btn--sm" data-ract="del" data-i="' + i + '">删除</button>'
      + '</span></div>'
      + '<div class="acc-body">'
      + '<div class="rule-field"><div class="rule-label">触发关键词（正则表达式，不区分大小写；用 | 分隔）</div>'
      + '<input data-rule="' + i + '" data-rf="test" class="input-code" value="' + esc(rule.test || '') + '"/>'
      + '<div data-rxerr="' + i + '" class="rule-error' + (rxok ? ' is-hidden' : '') + '">' + esc(rxmsg) + '</div></div>'
      + '<div class="grid-2">';
    FIELDS.forEach(function (F) {
      h += '<div class="rule-group"><div class="rule-label">' + F[1] + '</div>';
      LANGS.forEach(function (L) {
        var v = (rule.result && rule.result[F[0]] && rule.result[F[0]][L[0]]) || '';
        h += '<div class="rule-row"><span class="rule-lang">' + L[1] + '</span>'
          + '<input data-rule="' + i + '" data-rf="result" data-rk="' + F[0] + '" data-lg="' + L[0] + '" value="' + esc(v) + '" placeholder="' + F[2] + '"/></div>';
      });
      h += '</div>';
    });
    h += '</div></div></fieldset>';
  });
  h += '</div>';
  return h;
}

function drawRules(el, r, rules, hist, aiCfg) {
  hist = hist || [];
  var eng = r.engine || {};
  var isCustom = !!(r.rules && r.rules.length);

  el.innerHTML = ''
    + '<div class="subnav" id="aiSubnav">'
    + '<button type="button" class="subnav__btn' + (aiSub === 'model' ? ' is-active' : '') + '" data-asub="model">模型与路由</button>'
    + '<button type="button" class="subnav__btn' + (aiSub === 'agent' ? ' is-active' : '') + '" data-asub="agent">小召 Agent 工作台</button>'
    + '<button type="button" class="subnav__btn' + (aiSub === 'rules' ? ' is-active' : '') + '" data-asub="rules">兜底规则引擎 (' + rules.length + ')</button>'
    + '</div>'
    + '<div class="subpane' + (aiSub === 'model' ? ' is-active' : '') + '" data-apane="model">' + modelPaneHtml(aiCfg, eng) + '</div>'
    + '<div class="subpane' + (aiSub === 'agent' ? ' is-active' : '') + '" data-apane="agent">' + agentPaneHtml() + '</div>'
    + '<div class="subpane' + (aiSub === 'rules' ? ' is-active' : '') + '" data-apane="rules">' + rulesPaneHtml(r, rules, hist, eng, isCustom) + '</div>';

  var subnav = document.getElementById('aiSubnav');
  if (subnav) {
    subnav.onclick = function (ev) {
      var b = ev.target.closest ? ev.target.closest('[data-asub]') : null;
      if (!b) return;
      aiSub = b.dataset.asub;
      subnav.querySelectorAll('[data-asub]').forEach(function (x) { x.classList.toggle('is-active', x.dataset.asub === aiSub); });
      el.querySelectorAll('[data-apane]').forEach(function (p) { p.classList.toggle('is-active', p.dataset.apane === aiSub); });
    };
  }

  bindAiEvents();

  function sync(inp) {
    var i = +inp.dataset.rule, f = inp.dataset.rf;
    if (!rules[i]) return;
    if (f === 'test') {
      rules[i].test = inp.value;
      var ok = true, msg = '';
      try { new RegExp(inp.value, 'i'); } catch (e) { ok = false; msg = e.message; }
      var errEl = el.querySelector('[data-rxerr="' + i + '"]');
      if (errEl) { errEl.textContent = msg; errEl.classList.toggle('is-hidden', ok); }
    } else if (f === 'result') {
      var k = inp.dataset.rk, lg = inp.dataset.lg;
      rules[i].result = rules[i].result || {};
      rules[i].result[k] = rules[i].result[k] || {};
      rules[i].result[k][lg] = inp.value;
      if (k === 'robot' && lg === 'zh') {
        var nm = el.querySelector('[data-rulename="' + i + '"]');
        if (nm) nm.textContent = '第 ' + (i + 1) + ' 条 · ' + (inp.value || '未填中文配置');
      }
    }
    var miss = ruleLangMiss(rules[i]);
    var badge = el.querySelector('[data-rumiss="' + i + '"]');
    if (badge) {
      badge.textContent = miss.length ? '待补 ' + miss.length : '三语完整 ✓';
      badge.classList.toggle('is-warn', !!miss.length);
      badge.classList.toggle('is-ok', !miss.length);
    }
    rMarkDirty();
  }
  el.querySelectorAll('[data-rule]').forEach(function (inp) {
    inp.addEventListener('input', function () { sync(inp); });
  });
  el.onclick = function (ev) {
    var b = ev.target.closest ? ev.target.closest('[data-ract]') : null;
    if (!b) return;
    var i = +b.dataset.i, act = b.dataset.ract;
    if (act === 'toggle') {
      openRuleIdx = openRuleIdx === i ? -1 : i;
      el.querySelectorAll('[data-rcard]').forEach(function (card) {
        var ci = +card.dataset.rcard;
        var open = ci === openRuleIdx;
        card.classList.toggle('is-open', open);
        var tb = card.querySelector('[data-ract="toggle"]');
        if (tb) tb.textContent = open ? '收起' : '编辑';
      });
    } else if (act === 'mv') {
      var j = i + (+b.dataset.d);
      if (j < 0 || j >= rules.length) return;
      var t = rules[i]; rules[i] = rules[j]; rules[j] = t;
      openRuleIdx = openRuleIdx === i ? j : (openRuleIdx === j ? i : openRuleIdx);
      drawRules(el, r, rules, hist, aiCfg); rMarkDirty();
    } else if (act === 'del') {
      if (!confirm('删除第 ' + (i + 1) + ' 条规则？保存后生效。')) return;
      rules.splice(i, 1); openRuleIdx = -1;
      drawRules(el, r, rules, hist, aiCfg); rMarkDirty();
    }
  };
  document.getElementById('radd').onclick = function () {
    rules.push({ test: '新关键词|another', result: { robot: { zh: '', en: '', ja: '' }, scene: { zh: '', en: '', ja: '' }, deploy: { zh: '', en: '', ja: '' }, delivery: { zh: '', en: '', ja: '' } } });
    openRuleIdx = rules.length - 1;
    aiSub = 'rules';
    drawRules(el, r, rules, hist, aiCfg); rMarkDirty();
  };
  document.getElementById('rsave').onclick = function () {
    var errEl = document.getElementById('rerr'); errEl.textContent = '';
    for (var i = 0; i < rules.length; i++) {
      try { new RegExp(rules[i].test, 'i'); } catch (e) { errEl.textContent = '第 ' + (i + 1) + ' 条正则无效：' + e.message; return; }
      var miss = ruleLangMiss(rules[i]);
      if (miss.length) { errEl.textContent = '第 ' + (i + 1) + ' 条待补：' + miss.join('、'); return; }
    }
    api('/api/admin/rules', { method: 'PUT', body: JSON.stringify({ rules: rules }) })
      .then(function () { toast('规则已保存并生效，测试台可用最新规则'); renderRules(); })
      .catch(function (e) { errEl.textContent = e.message; });
  };
  document.getElementById('rtest').onclick = function () {
    var need = document.getElementById('rtneed').value.trim();
    var out = document.getElementById('rtout');
    if (!need) { out.classList.remove('is-hidden'); out.innerHTML = '<p class="danger">先输入需求文本</p>'; return; }
    out.classList.remove('is-hidden');
    out.innerHTML = '<p class="hint">匹配中…</p>';
    api('/api/admin/rules/test', { method: 'POST', body: JSON.stringify({ need: need }) }).then(function (res) {
      var rr = res.result || {};
      var hitTxt = res.hit >= 0 ? ('命中第 ' + (res.hit + 1) + ' 条（共 ' + res.total + ' 条）') : '未命中 → 通用兜底';
      out.innerHTML = '<div class="row row--wrap row--mb">'
        + '<span class="chip ' + (res.hit >= 0 ? 'chip--success' : 'chip--warn') + '">' + hitTxt + '</span>'
        + '<span class="chip chip--info">' + (res.llm ? 'LLM 已接入' : '纯规则模式') + '</span>'
        + '<span class="chip chip--muted">' + (res.custom ? '自定义规则' : '内置默认规则') + '</span></div>'
        + '<table class="table table--compact test-table">'
        + [['机器人配置', 'robot'], ['部署场景', 'scene'], ['部署计划', 'deploy'], ['服务包含', 'delivery']].map(function (F) {
          var v = rr[F[1]];
          return '<tr><td class="cell-key">' + F[0] + '</td><td>' + esc(typeof v === 'string' ? v : (v && v.zh) || '—') + '</td></tr>';
        }).join('') + '</table>';
    }).catch(function (e) { out.innerHTML = '<p class="danger">' + esc(e.message) + '</p>'; });
  };
  document.getElementById('rtneed').addEventListener('keydown', function (e) { if (e.key === 'Enter') document.getElementById('rtest').click(); });
  var rrb = document.getElementById('ruleRollback');
  if (rrb) rrb.onclick = function () {
    var sel = document.getElementById('ruleHistSel'); if (!sel || !sel.value) return;
    if (!confirm('确认回滚到历史规则 ' + sel.value + '？')) return;
    api('/api/admin/rules/rollback', { method: 'POST', body: JSON.stringify({ name: sel.value }) })
      .then(function () { toast('已回滚到历史规则'); renderRules(); })
      .catch(function (e) { toast(e.message); });
  };
}

function bindAiEvents() {
  var preset = document.getElementById('aiPreset');
  if (preset) {
    preset.addEventListener('change', function () {
      var found = PRESETS.filter(function (p) { return p.id === preset.value; })[0];
      if (!found || !found.baseUrl) return;
      document.getElementById('aiBaseUrl').value = found.baseUrl;
      document.getElementById('aiModel').value = found.model;
    });
  }
  var saveBtn = document.getElementById('aiSave');
  if (saveBtn) {
    saveBtn.onclick = function () {
      var errEl = document.getElementById('aiErr'); if (errEl) errEl.textContent = '';
      var payload = {
        provider: document.getElementById('aiProvider').value,
        advisorMode: document.getElementById('aiAdvisorMode').value,
        advisorBaseUrl: document.getElementById('advisorBaseUrl').value,
        advisorModel: document.getElementById('advisorModel').value,
        advisorApiKey: document.getElementById('advisorKey').value,
        clearAdvisorKey: document.getElementById('advisorClearKey').checked,
        advisorPublic: document.getElementById('advisorPublic').checked,
        llmBaseUrl: document.getElementById('aiBaseUrl').value.trim(),
        llmModel: document.getElementById('aiModel').value.trim(),
        llmApiKey: document.getElementById('aiApiKey').value,
        clearApiKey: document.getElementById('aiClearKey').checked,
        llmTimeoutMs: Number(document.getElementById('aiLlmTimeout').value || 10000),
        systemPrompt: document.getElementById('aiPrompt').value,
        mainUrl: document.getElementById('aiMainUrl').value.trim(),
        mainToken: document.getElementById('aiMainToken').value,
        clearMainToken: document.getElementById('aiClearToken').checked,
        mainTimeoutMs: Number(document.getElementById('aiMainTimeout').value || 6000),
      };
      api('/api/admin/ai', { method: 'PUT', body: JSON.stringify(payload) })
        .then(function () { toast('AI 配置已保存并生效'); renderRules(); })
        .catch(function (e) { if (errEl) errEl.textContent = e.message; });
    };
  }
  var resetBtn = document.getElementById('aiReset');
  if (resetBtn) {
    resetBtn.onclick = function () {
      if (!confirm('确认清除后台 AI 配置，恢复为环境变量默认值？')) return;
      api('/api/admin/ai/reset', { method: 'POST', body: '{}' })
        .then(function () { toast('已恢复 AI 环境变量默认配置'); renderRules(); })
        .catch(function (e) { toast(e.message); });
    };
  }
  var testBtn = document.getElementById('aiTest');
  if (testBtn) {
    testBtn.onclick = function () {
      var out = document.getElementById('aiTestOut');
      var target = document.getElementById('aiTestTarget').value;
      var need = document.getElementById('aiTestNeed').value.trim();
      out.classList.remove('is-hidden'); out.innerHTML = '<p class="hint">探测中…</p>';
      api('/api/admin/ai/test', { method: 'POST', body: JSON.stringify({ target: target, need: need, lang: 'zh' }) })
        .then(function (res) {
          if (!res.ok) {
            out.innerHTML = '<div class="row row--wrap row--mb"><span class="chip chip--danger">失败：' + esc(res.code || 'ERROR') + '</span><span class="chip chip--muted">' + esc(res.latencyMs || 0) + 'ms</span></div><div class="hint danger">' + esc(res.error || '调用失败') + '</div>';
            return;
          }
          var rr = res.result || {};
          out.innerHTML = '<div class="row row--wrap row--mb"><span class="chip chip--success">连通成功</span><span class="chip chip--info">provider=' + esc(res.provider || '') + '</span><span class="chip chip--muted">' + esc(res.latencyMs || 0) + 'ms</span></div>'
            + '<table class="table table--compact test-table">'
            + [['机器人配置', 'robot'], ['部署场景', 'scene'], ['部署计划', 'deploy'], ['服务包含', 'delivery']].map(function (F) {
              var v = rr[F[1]];
              return '<tr><td class="cell-key">' + F[0] + '</td><td>' + esc(typeof v === 'string' ? v : (v && v.zh) || '—') + '</td></tr>';
            }).join('') + '</table>';
        }).catch(function (e) { out.innerHTML = '<p class="danger">' + esc(e.message) + '</p>'; });
    };
  }

  var knowledgeLoad = document.getElementById('advKnowledgeLoad');
  if (knowledgeLoad) knowledgeLoad.onclick = function () { loadSceneEditor(); };
  var evidenceLoad = document.getElementById('advEvidenceLoad');
  if (evidenceLoad) evidenceLoad.onclick = function () { loadEvidenceEditor(); };
  var advState = { facts: {}, skipped: [], revision: 0, turnCount: 0, original: '' };
  var advSend = document.getElementById('advSend');
  var advReset = document.getElementById('advReset');
  var advEvalBtn = document.getElementById('advEvalBtn');
  if (advReset) advReset.onclick = function () {
    advState = { facts: {}, skipped: [], revision: 0, turnCount: 0, original: '' };
    var out = document.getElementById('advOut');
    if (out) { out.innerHTML = ''; out.classList.add('is-hidden'); }
    toast('调试会话已清空');
  };
  if (advSend) advSend.onclick = function () {
    var inp = document.getElementById('advInput'), out = document.getElementById('advOut');
    var txt = inp ? inp.value.trim() : ''; if (!txt) return;
    if (!advState.original) advState.original = txt;
    advState.turnCount += 1;
    out.classList.remove('is-hidden'); out.innerHTML = '<p class="hint">推理中…</p>';
    api('/api/admin/advisor/simulate', {
      method: 'POST',
      body: JSON.stringify({
        lang: document.getElementById('advLang').value,
        market: document.getElementById('advMarket').value,
        flow: document.getElementById('advFlow').value || undefined,
        original: advState.original, utterance: txt,
        facts: advState.facts, skipped: advState.skipped,
        revision: advState.revision, turnCount: advState.turnCount,
        remoteAllowed: document.getElementById('advRemote').checked,
      }),
    }).then(function (r) {
      advState.facts = r.confirmed || {};
      advState.skipped = r.skipped || [];
      advState.revision = (r.revision || 0) + 1;
      if (inp) inp.value = '';
      var qHtml = (r.nextQuestions || []).map(function (q) { return '<li>' + esc(q.label) + '</li>'; }).join('');
      var pHtml = ((r.draft && r.draft.pending) || []).map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('');
      var inv = (r.invalidated || []).length ? '<div class="hint danger">已作废旧结论：' + esc(r.invalidated.join(', ')) + '</div>' : '';
      var diagnostic = r.modelDiagnostics || {};
      var env = { local: diagnostic.providerReady ? '本地模式，未测试远程' : '本地模式，顾问模型未配置',
        loopback: '回环模拟，真实服务待联调', provider: '已尝试调用已配置服务' }[diagnostic.environment] || '未知';
      out.innerHTML = '<div class="row row--wrap row--mb">'
        + '<span class="chip chip--info">mode=' + esc(r.mode) + '</span>'
        + '<span class="chip chip--success">stage=' + esc(r.stage) + '</span>'
        + '<span class="chip chip--muted">flow=' + esc(r.flow) + '</span>'
        + '<span class="chip chip--warn">' + esc(r.reasonCode) + '</span>'
        + '<span class="chip chip--muted">' + esc(r.latencyMs) + 'ms</span></div>'
        + inv
        + '<p class="hint">环境：' + esc(env) + ' · 调用：' + esc(diagnostic.calls ?? 0) +
        ' · 结果：' + esc(diagnostic.code || 'LOCAL') + ' · 模型耗时：' + esc(diagnostic.latencyMs ?? 0) + 'ms</p>'
        + '<p class="hint">知识版：' + esc(r.knowledgeVersion || 'empty') +
        ' · 目录版：' + esc(r.catalogVersion || '0') + ' · 待确认 ' + esc((r.missing || []).length) + ' 项</p>'
        + '<div class="hint"><b>已确认事实：</b><code>' + esc(JSON.stringify(r.confirmed || {})) + '</code></div>'
        + (qHtml ? '<div class="hint mt-6"><b>下一轮追问：</b><ul>' + qHtml + '</ul></div>' : '')
        + (pHtml ? '<div class="hint mt-6"><b>待核实清单：</b><ul>' + pHtml + '</ul></div>' : '')
        + '<details class="fold mt-10"><summary class="fold__sum">展开推理轨迹（Trace）</summary><div class="fold__body"><pre class="adv-pre">' + esc(JSON.stringify(r.trace || [], null, 2)) + '</pre></div></details>';
    }).catch(function (e) { out.innerHTML = '<p class="danger">' + esc(e.message) + '</p>'; });
  };
  if (advEvalBtn) advEvalBtn.onclick = function () {
    var out = document.getElementById('advEvalOut');
    out.classList.remove('is-hidden');
    out.innerHTML = '<p class="hint">正在运行 80 项评测…</p>';
    api('/api/admin/advisor/eval', { method: 'POST', body: '{}' }).then(function (r) {
      var bad = (r.items || []).filter(function (x) { return !x.ok; });
      out.innerHTML = '<div class="row row--wrap">'
        + '<span class="chip ' + (r.failed ? 'chip--danger' : 'chip--success') + '">通过 ' + r.passed + ' / ' + r.total + '</span>'
        + (r.failed ? '<span class="chip chip--danger">失败 ' + r.failed + ' 项</span>' : '<span class="chip chip--info">全部绿灯</span>')
        + '</div>'
        + (bad.length ? '<div class="hint danger mt-6">' + bad.map(function (x) { return esc(x.id + ': ' + x.input); }).join('<br>') + '</div>' : '');
    }).catch(function (e) { out.innerHTML = '<p class="danger">' + esc(e.message) + '</p>'; });
  };
}

async function loadSceneEditor(focusId) {
  var root = document.getElementById('advKnowledge');
  if (!root) return;
  var endpoint = '/api/admin/advisor/knowledge';
  root.textContent = '加载场景资料…';
  try {
    var state = await api(endpoint);
    var list = state.knowledge.scenes || [];
    var refs = state.references;
    var languages = [['zh', '中文'], ['en', '英文'], ['ja', '日文']];
    var localized = [['goal', '适用目标'], ['steps', '执行步骤'], ['acceptance', '验收条件'],
      ['costItems', '费用项'], ['exclusions', '排除项']];
    function options(items) {
      return items.map(function ([id, label]) {
        return '<option value="' + esc(id) + '">' + esc(label) + '</option>';
      }).join('');
    }
    function select(key, label, items) {
      return '<label class="form-field">' + label + '<select data-scene-field="' + key + '">' + options(items) + '</select></label>';
    }
    function text(key, label) {
      return '<label class="form-field">' + label + '<textarea rows="2" data-scene-field="' + key + '"></textarea></label>';
    }
    var flows = refs.flows.map(function (f) { return [f, f]; });
    root.innerHTML = '<p class="hint">在线版本 ' + esc(state.active.version) + '</p><div class="form-grid">'
      + select('pick', '场景', [['', '新建场景']].concat(list.map(function (s) { return [s.id, s.id]; })))
      + '<label class="form-field">编号<input data-scene-field="id" maxlength="80"></label>'
      + select('flow', '流程', flows)
      + select('cardId', '官网卡片', flows.concat(refs.cards.map(function (c) { return [c.id, c.name?.zh || c.id]; })))
      + '<label class="form-field">候选设备（可多选，留空仅评估）<select multiple size="4" data-scene-field="candidate">'
      + options([['', '仅评估']].concat(refs.products.map(function (p) { return [p.id, p.name?.zh || p.id]; }))) + '</select></label>'
      + text('tasks', '任务编号（每行一个）') + text('questions', '问题编号（每行一个）') + '</div>'
      + languages.map(function ([lang, label]) {
        return '<fieldset class="card"><legend>' + label + '</legend><div class="form-grid">'
          + localized.map(function ([key, label]) { return text(key + '-' + lang, label); }).join('') + '</div></fieldset>';
      }).join('')
      + '<div class="row row--wrap">'
      + [['preview', '预览校验'], ['draft', '保存草稿'], ['publish', '保存并发布'], ['revoke', '撤回选中场景']]
        .map(function ([action, label]) { return '<button type="button" class="btn btn--sm" data-scene-action="' + action + '">' + label + '</button>'; }).join('')
      + '</div><p role="status" data-scene-feedback></p>';
    var field = function (name) { return root.querySelector('[data-scene-field="' + name + '"]'); };
    var read = name => field(name).value.trim();
    var lines = name => read(name).split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    var pick = field('pick');
    var feedback = () => root.querySelector('[data-scene-feedback]');
    pick.onchange = function () {
      var scene = list.find(s => s.id === pick.value) || {};
      field('id').value = scene.id || '';
      field('flow').value = scene.flow || 'cleaning';
      field('cardId').value = scene.cardId || 'cleaning';
      Array.from(field('candidate').options).forEach(function (option) {
        option.selected = (scene.candidateIds || []).includes(option.value);
      });
      for (const k of ['tasks', 'questions']) field(k).value = (scene[k] || []).join('\n');
      for (const [key] of localized) for (const [lang] of languages) {
        var value = scene[key]?.[lang];
        field(key + '-' + lang).value = Array.isArray(value) ? value.join('\n') : value || '';
      }
    };
    pick.value = focusId || '';
    pick.onchange();
    root.querySelectorAll('[data-scene-action]').forEach(function (button) {
      button.onclick = async function () {
        var action = button.dataset.sceneAction;
        var id = read('id');
        if (!id || (pick.value ? pick.value !== id : list.some(s => s.id === id))) {
          feedback().textContent = '请输入唯一编号。已保存编号不可修改。';
          field('id').focus();
          return;
        }
        if (action === 'revoke' && !pick.value) { feedback().textContent = '请选择要撤回的场景。'; return; }
        var candidates = Array.from(field('candidate').selectedOptions).map(option => option.value).filter(Boolean);
        var scene = { id: id, schema: 1, flow: read('flow'), cardId: read('cardId'),
          status: { revoke: 'revoked', draft: 'draft' }[action] || 'published',
          assessmentOnly: !candidates.length, candidateIds: candidates, tasks: lines('tasks'), questions: lines('questions') };
        for (const [key] of localized) {
          scene[key] = {};
          for (const [lang] of languages) scene[key][lang] = key === 'goal' ? read(key + '-' + lang) : lines(key + '-' + lang);
        }
        var doc = Object.assign({}, state.knowledge, { scenes: list.filter(s => s.id !== id).concat(scene) });
        var publish = action === 'publish' || action === 'revoke';
        if (publish && !window.confirm('确认更新在线场景？')) return;
        button.disabled = true;
        try {
          if (action === 'preview') {
            await api(endpoint + '/preview', { method: 'POST', body: JSON.stringify({ knowledge: doc }) });
            feedback().textContent = '校验通过。';
          } else {
            await api(endpoint, { method: 'PUT', body: JSON.stringify({
              expectedVersion: state.knowledge.version, knowledge: doc, sceneId: id, publish: publish,
            }) });
            await loadSceneEditor(id);
            feedback().textContent = publish ? '在线场景已更新。' : '草稿已保存。';
          }
        } catch (error) { feedback().textContent = error.message; }
        finally { button.disabled = false; }
      };
    });
  } catch (error) { root.textContent = error.message; }
}

async function loadEvidenceEditor(selectedGroup) {
  const root = document.getElementById('advEvidence');
  if (!root) return;
  const endpoint = '/api/admin/advisor/knowledge';
  root.textContent = '加载证据资料…';
  try {
    const state = await api(endpoint);
    const common = ['evidence', 'validUntil'];
    const region = ['providerId', 'market', 'country', 'state', 'city', 'timeZone'];
    const groups = {
      skills: ['技能', ['model', 'testEnvironment', 'verifiedBy', 'firmwareMin', 'firmwareMax', 'interfaceAuthorized']],
      coverage: ['覆盖', region.concat(['providerName', 'serviceMode'])],
      schedules: ['档期', region.concat(['resourceId', 'startsOn', 'endsBefore', 'checkedAt', 'availableUnits', 'verified'])],
      rates: ['费率', region.concat(['label', 'scope', 'flow', 'currency', 'unit', 'amountMinor', 'taxIncluded'])],
    };
    const labels = {
      id: '资料编号', task: '任务编号', evidence: '证据来源（仅后台）', validUntil: '到期时间 ISO 8601',
      providerId: '供方编号', providerName: '供方名称', market: '市场', country: '国家代码', state: '州或省代码',
      city: '城市', timeZone: 'IANA 时区', model: '机型', testEnvironment: '测试环境', verifiedBy: '核验人',
      firmwareMin: '最低固件', firmwareMax: '最高固件', interfaceAuthorized: '已核验接口授权',
      serviceMode: '交付方式', resourceId: '资源编号', startsOn: '起始日（含）', endsBefore: '结束日（不含）',
      checkedAt: '核实时间 ISO 8601', availableUnits: '可用台数', verified: '已核实资源',
      label: '费率名称', scope: '公开费用范围', flow: '场景流程', currency: '币种', unit: '计价单位',
      amountMinor: '金额（最小货币单位）', taxIncluded: '包含税费',
    };
    const boolean = ['verified', 'interfaceAuthorized', 'taxIncluded'];
    const number = ['availableUnits', 'amountMinor'];
    const enums = { market: ['US', 'global'], serviceMode: ['onsite', 'remote'], flow: state.references.flows,
      currency: state.currencies, unit: ['unit_day'] };
    root.innerHTML = '<p class="hint">先保存草稿，再明确发布。已到期资料会自动退出有效匹配。</p>'
      + '<label class="form-field">资料类型<select data-ev-group>' + Object.entries(groups).map(([key, group]) => '<option value="' + key + '">' + group[0] + '</option>').join('') + '</select></label>'
      + '<div data-ev-editor></div>';
    const groupEl = root.querySelector('[data-ev-group]');
    const editor = root.querySelector('[data-ev-editor]');
    groupEl.value = selectedGroup || 'skills';
    groupEl.onchange = function () {
      const group = groupEl.value;
      const rows = state.knowledge[group] || [];
      const fields = ['id', 'task'].concat(groups[group][1], common);
      const input = key => '<label class="form-field">' + labels[key] + (enums[key]
        ? '<select data-ev-field="' + key + '">' + enums[key].map(v => '<option value="' + esc(v) + '">' + esc(v) + '</option>').join('') + '</select>'
        : '<input data-ev-field="' + key + '" type="' + (boolean.includes(key) ? 'checkbox'
          : number.includes(key) ? 'number' : 'text') + '">') + '</label>';
      editor.innerHTML = '<label class="form-field">记录<select data-ev-select><option value="">新记录</option>'
        + rows.map(row => '<option value="' + esc(row.id) + '">' + esc(row.id + ' · ' + row.status) + '</option>').join('')
        + '</select></label><div class="form-grid"><label class="form-field">设备<select data-ev-field="productId"><option value="">选择设备</option>'
        + state.references.products.map(p => '<option value="' + esc(p.id) + '">' + esc(p.name?.zh || p.id) + '</option>').join('')
        + '</select></label>' + fields.map(input).join('') + '</div>'
        + '<div class="row row--wrap">' + [['draft', '保存草稿'], ['publish', '发布所选记录'], ['revoke', '撤回所选记录']]
          .map(([code, label]) => '<button type="button" class="btn btn--sm" data-ev-action="' + code + '">' + label + '</button>').join('') + '</div>'
        + (['rates', 'schedules'].includes(group)
          ? '<label class="form-field">批量录入 JSON 数组（每次最多 20 条）<textarea data-ev-batch rows="4"></textarea></label>'
            + '<div class="row"><button type="button" class="btn btn--sm" data-ev-action="preview">预演批量校验</button>'
            + '<button type="button" class="btn btn--sm" data-ev-action="batch">确认并保存批量草稿</button></div>' : '')
        + '<p data-ev-feedback role="status"></p>';
      const pick = editor.querySelector('[data-ev-select]');
      const field = key => editor.querySelector('[data-ev-field="' + key + '"]');
      const info = editor.querySelector('[data-ev-feedback]');
      pick.onchange = function () {
        const row = rows.find(item => item.id === pick.value) || {};
        for (const key of ['productId'].concat(fields)) {
          const element = field(key);
          if (boolean.includes(key)) element.checked = row[key] === true;
          else element.value = row[key] ?? enums[key]?.[0] ?? '';
        }
      };
      pick.onchange();
      editor.querySelectorAll('[data-ev-action]').forEach(button => {
        button.onclick = async function () {
          const action = button.dataset.evAction;
          info.textContent = '';
          editor.querySelectorAll('[aria-invalid="true"]').forEach(el => el.removeAttribute('aria-invalid'));
          button.disabled = true;
          try {
            let incoming;
            if (action === 'batch' || action === 'preview') {
              incoming = JSON.parse(editor.querySelector('[data-ev-batch]').value);
              if (!Array.isArray(incoming) || !incoming.length || incoming.length > 20) throw Error('请输入 1 到 20 条资料对象。');
              incoming = incoming.map(row => ({ ...row, schema: 1, status: 'published' }));
            } else {
              const row = { schema: 1, status: action === 'revoke' ? 'revoked' : action === 'draft' ? 'draft' : 'published' };
              for (const key of ['productId'].concat(fields)) {
                const element = field(key);
                row[key] = boolean.includes(key) ? element.checked
                  : number.includes(key) && element.value !== '' ? Number(element.value) : element.value.trim();
              }
              if (!row.id || (pick.value && pick.value !== row.id) || (!pick.value && rows.some(item => item.id === row.id))) {
                throw Error('请输入唯一资料编号。已保存编号不可修改。');
              }
              if (action === 'revoke' && !pick.value) throw Error('请选择要撤回的记录。');
              incoming = [row];
            }
            const ids = incoming.map(row => row.id);
            const merged = () => Object.assign({}, state.knowledge, { [group]: rows.filter(row => !ids.includes(row.id)).concat(incoming) });
            if (action === 'preview' || action === 'batch') {
              await api(endpoint + '/preview', { method: 'POST', body: JSON.stringify({ knowledge: merged() }) });
              if (action === 'preview') { info.textContent = ids.length + ' 条资料通过预演。'; return; }
              if (!window.confirm('确认保存这些草稿？')) return;
              incoming = incoming.map(row => ({ ...row, status: 'draft' }));
            }
            const publish = action === 'publish' || action === 'revoke';
            if (publish && !window.confirm('确认更新在线证据？')) return;
            await api(endpoint, { method: 'PUT', body: JSON.stringify({ expectedVersion: state.knowledge.version,
              knowledge: merged(), collection: group, recordIds: ids, publish }) });
            await loadEvidenceEditor(group);
            root.querySelector('[data-ev-feedback]').textContent = publish ? '在线证据已更新。' : '草稿已保存。';
          } catch (error) {
            info.textContent = error.message;
            if (action === 'batch' || action === 'preview') {
              const batch = editor.querySelector('[data-ev-batch]');
              batch.setAttribute('aria-invalid', 'true');
              batch.focus();
            } else {
              const key = ['productId'].concat(fields).find(name =>
                new RegExp('(?:^|[.\\s])' + name + '(?=\\s|:|$)').test(error.message));
              if (key) {
                field(key).setAttribute('aria-invalid', 'true');
                field(key).focus();
              }
            }
          }
          finally { button.disabled = false; }
        };
      });
    };
    groupEl.onchange();
  } catch (error) { root.textContent = error.message; }
}

function rMarkDirty() {
  var b = document.getElementById('rsave');
  if (b) { b.textContent = '保存更改 ●'; b.classList.add('btn--dirty'); }
}
