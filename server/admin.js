/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/admin.js
   管理后台路由：登录 + 线索管理 + 规则/扩展配置
   页面骨架见 admin-ui.js，CSS/客户端脚本见 admin-ui/
   ═══════════════════════════════════════════════════════════ */
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const auth = require('./auth');
const store = require('./store');
const jsonUtil = require('./json-util');
const settings = require('./settings');
const content = require('./content');
const recommend = require('./recommend');
const RULE_LIMITS = require('./rule-limits');
const ruleSchema = require('./rule-schema');
const products = require('./products');
const ui = require('./admin-ui');
const { clientIp } = require('./net');
const limits = require('./limits');
const config = require('./config');
const security = require('./security');
const httpBody = require('./http');
const DATA_DIR_LOG = require('./store').DATA_DIR;

const LOGIN_RATE_MAX = config.ADMIN_LOGIN_RATE_MAX;
const LOGIN_GLOBAL_MAX = config.ADMIN_LOGIN_GLOBAL_MAX;
const LOGIN_WINDOW = 15 * 60 * 1000;
/* 导入是唯一一个合理的大 body：15 万条线索导出约 22–34MB（字段多少决定），
   LEADS_MAX_BYTES 默认 64MB 的文件转成 JSON 数组还会再涨；旧 256KB 只能导回 1%。
   默认 128MB；非法值由 config.js 启动失败，不再静默回落。 */
const IMPORT_MAX_BYTES = config.ADMIN_IMPORT_MAX_BYTES;
/* 规则文件自身上限 256KB（pretty 落盘字节），但 PUT body 还包含
   {"rules":[...]} 包装与调用方可能带的排版空白；留 64KB body 余量。
   注意：validateRules() 量的是 json-util.jsonText() 的 pretty 字节，不是 compact。 */
const RULE_BODY_MAX_BYTES = RULE_LIMITS.MAX_RULES_BYTES + 64 * 1024;

/* 操作审计：登录已有记录；关键写操作统一走这里，追记到 admin-log.jsonl */
function logAct(ip, action, detail) {
  try {
    require('fs').mkdirSync(DATA_DIR_LOG, { recursive: true });
    store.appendFileCapped(require('path').join(DATA_DIR_LOG, 'admin-log.jsonl'),
      JSON.stringify({ at: new Date().toISOString(), ip: ip, action: action, detail: detail || '' }) + String.fromCharCode(10), 2 * 1024 * 1024);
  } catch (e) { /* 审计失败不阻塞主流程 */ }
}

function send(res, status, body, headers) {
  return httpBody.send(res, status, body, Object.assign({}, security.JSON_HEADERS, {
    'X-Robots-Tag': 'noindex, nofollow, noarchive',
  }, headers || {}));
}

function html(res, page, nonce) {
  return httpBody.send(res, 200, page, Object.assign({
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex, nofollow, noarchive',
  }, security.adminHeaders(nonce)));
}

/* 后台 UI 静态资源：CSS/登录脚本必须在未登录时也能取到；app.js 是控制台代码，
   只允许已登录会话取，避免未登录访客直接拿走整份后台端点/界面逻辑。 */
const UI_ASSETS = {
  '/admin/app.css': { file: 'app.css', type: 'text/css; charset=utf-8' },
  '/admin/login.js': { file: 'login.js', type: 'text/javascript; charset=utf-8' },
  '/admin/app-core.js': { file: 'app-core.js', type: 'text/javascript; charset=utf-8', auth: true },
  '/admin/app-dash.js': { file: 'app-dash.js', type: 'text/javascript; charset=utf-8', auth: true },
  '/admin/app-leads.js': { file: 'app-leads.js', type: 'text/javascript; charset=utf-8', auth: true },
  '/admin/app-solutions.js': { file: 'app-solutions.js', type: 'text/javascript; charset=utf-8', auth: true },
  '/admin/app-rules.js': { file: 'app-rules.js', type: 'text/javascript; charset=utf-8', auth: true },
  '/admin/app-logs.js': { file: 'app-logs.js', type: 'text/javascript; charset=utf-8', auth: true },
  '/admin/app-settings.js': { file: 'app-settings.js', type: 'text/javascript; charset=utf-8', auth: true },
  '/admin/app.js': { file: 'app.js', type: 'text/javascript; charset=utf-8', auth: true },
};
const uiAssetCache = new Map();

function serveUiAsset(req, res, pathname) {
  const spec = UI_ASSETS[pathname];
  if (!spec) return false;
  /* 需要会话的资源不在这里直接 401：返回 false 后走下面的统一鉴权，
     这样同源校验、错误响应格式和 API 完全一致。 */
  if (spec.auth && (!sameOrigin(req) || !auth.verifyToken(auth.tokenOf(req)))) return false;
  let body = uiAssetCache.get(spec.file);
  if (!body) {
    try { body = fs.readFileSync(path.join(__dirname, 'admin-ui', spec.file)); }
    catch (e) {
      console.error('[admin-ui]', spec.file, e.code || e.message);
      send(res, 500, { error: 'ui asset missing' });
      return true;
    }
    uiAssetCache.set(spec.file, body);
  }
  res.writeHead(200, Object.assign({}, security.PUBLIC_HEADERS, {
    'Content-Type': spec.type,
    'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex, nofollow, noarchive',
  }));
  res.end(body);
  return true;
}

/* 登录双桶：每 IP 8 次 / 15 分钟 + 全局 200 次 / 15 分钟。
   全局桶是给"换 IP 猜口令"设的（住宅代理池、IPv6 /64 随便换）。
   它是可用性赌注：谁都能打满它把管理员关在门外 —— 所以**回环地址豁免全局桶**，
   被锁时从服务器本机 / SSH 隧道仍能登录。 */
function loginGate(ip) {
  return limits.pair('login', ip, LOGIN_RATE_MAX, LOGIN_WINDOW, LOGIN_GLOBAL_MAX, {
    exemptGlobal: limits.isLoopback(ip),
  });
}

/* 汇总数据 */
function summary() {
  const leads = store.readLeads();
  /* 归档条数要读归档全文（按文件签名缓存，只算一次）。后台是低频页面，
     这里慢一点可以接受；但如果只报热文件，64MB 轮换后看板会显示"线索归零"。 */
  let archived = 0;
  try { archived = store.archivedLeadCount(); } catch (e) { archived = 0; }
  /* 用"本地今天 0 点"做时间窗，和列表的 range=today 完全一致。
     原实现是 toISOString().slice(0,10) —— 拿 UTC 日期串去比，在 UTC+8 每天
     00:00–08:00 这 8 小时里，看板的"今日新增"和列表里筛出的条数对不上。 */
  const t0 = new Date(); t0.setHours(0, 0, 0, 0);
  const dayStart = t0.getTime();
  const dayEnd = dayStart + 86400000;
  return {
    total: leads.length + archived,
    hot: leads.length,
    archived: archived,
    today: leads.filter(function (l) {
      const t = new Date(l.receivedAt || 0).getTime();
      return t >= dayStart && t < dayEnd;
    }).length,
    pending: leads.filter(function (l) { return l.status === 'new' && !l.spam; }).length,
    spam: leads.filter(function (l) { return l.spam; }).length,
    client: leads.filter(function (l) { return l.kind === 'client'; }).length,
    partner: leads.filter(function (l) { return l.kind === 'partner'; }).length,
    hasCustomRules: !!store.readJson('rules.json', null),
    errors24h: (function () {
      try {
        const f = require('path').join(store.DATA_DIR, 'errors.jsonl');
        const t0 = Date.now() - 86400000;
        return require('fs').readFileSync(f, 'utf8').split('\n').filter(function (l) {
          if (!l.trim()) return false;
          try { return new Date(JSON.parse(l).at).getTime() >= t0; } catch (e) { return false; }
        }).length;
      } catch (e) { return 0; }
    })(),
    daily: (function () {
      const out = [];
      for (let i = 6; i >= 0; i--) {
        const d0 = new Date(); d0.setHours(0, 0, 0, 0);
        const start = d0.getTime() - i * 86400000;
        const dt = new Date(start);
        const label = ('0' + (dt.getMonth() + 1)).slice(-2) + '-' + ('0' + dt.getDate()).slice(-2);
        out.push({ d: label, n: leads.filter(function (l) {
          const t = new Date(l.receivedAt || 0).getTime();
          return t >= start && t < start + 86400000;
        }).length });
      }
      return out;
    })(),
  };
}

/* 规则保存校验：结构/长度在主线程，正则语法交给 rule-worker。
   这样后台保存/导入不会在主线程编译不可信正则，和公开推荐路径共用同一隔离器。 */
function validateRulesShape(rules) {
  if (!Array.isArray(rules)) return '必须是一个数组';
  if (rules.length > RULE_LIMITS.MAX_RULES) return '规则条数超过 ' + RULE_LIMITS.MAX_RULES;
  let serialized;
  try { serialized = jsonUtil.jsonText(rules); } catch (e) { return '规则无法序列化'; }
  if (Buffer.byteLength(serialized, 'utf8') > RULE_LIMITS.MAX_RULES_BYTES) {
    return '规则文件超过 ' + Math.round(RULE_LIMITS.MAX_RULES_BYTES / 1024) + 'KB';
  }
  for (let i = 0; i < rules.length; i++) {
    const r = rules[i];
    if (!r || typeof r.test !== 'string') return '第 ' + (i + 1) + ' 条缺少 test（正则字符串）';
    if (!r.test.trim()) return '第 ' + (i + 1) + ' 条 test 不能为空（空正则匹配所有需求）';
    if (r.test.length > RULE_LIMITS.MAX_TEST_CHARS) return '第 ' + (i + 1) + ' 条 test 超过 ' + RULE_LIMITS.MAX_TEST_CHARS + ' 字符';
    if (!r.result) return '第 ' + (i + 1) + ' 条缺少 result';
    const resultErr = ruleSchema.resultError(r.result);
    if (resultErr) return '第 ' + (i + 1) + ' 条 ' + resultErr;
  }
  return null;
}

async function validateRules(rules) {
  const shapeErr = validateRulesShape(rules);
  if (shapeErr) return shapeErr;
  if (!rules.length) return null;
  const compiled = await recommend.compileRules(rules);
  if (!compiled.ok) {
    if (compiled.timeout) return '规则编译超过 500ms';
    return '第 ' + ((compiled.index || 0) + 1) + ' 条 test 不是合法正则：' + compiled.error;
  }
  return null;
}

/* D2: 写操作 Origin 校验 —— 即便 Cookie 泄露，跨站请求也因 Origin 不符被拒。
   同源（或无 Origin 的同源 GET/老客户端）放行；显式跨域一律 403。 */
function sameOrigin(req) {
  const o = req.headers.origin;
  if (!o) return true;                       // 同源 GET/表单等通常不带 Origin
  try {
    const host = req.headers.host;
    return new URL(o).host === host;
  } catch (e) { return false; }
}

module.exports = async function handleAdmin(req, res, pathname) {
  if (serveUiAsset(req, res, pathname)) return;
  const ip = clientIp(req);

  /* ── 登录（无需会话）── */
  if (pathname === '/api/admin/login' && req.method === 'POST') {
    const gate = loginGate(ip);
    if (gate) {
      logAct(ip, 'login_blocked', gate);
      return send(res, 429, { error: gate === 'global'
        ? '全站登录尝试过多，请稍后再试（本机 / SSH 隧道不受此限）'
        : '尝试过多，请 15 分钟后再试' });
    }
    let body = {};
    try {
      body = await new Promise(function (resolve, reject) {
        let size = 0; const chunks = [];
        req.on('data', function (c) { size += c.length; if (size > 4096) { reject(new Error()); req.destroy(); return; } chunks.push(c); });
        req.on('end', function () { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch (e) { resolve({}); } });
        req.on('error', reject);
      });
    } catch (e) { return send(res, 400, { error: 'bad request' }); }
    const okPw = await auth.checkPassword(String(body.password || ''));
    try {
      require('fs').mkdirSync(DATA_DIR_LOG, { recursive: true });
      store.appendFileCapped(require('path').join(DATA_DIR_LOG, 'admin-log.jsonl'),
        JSON.stringify({ at: new Date().toISOString(), ip: ip, action: 'login', ok: okPw }) + String.fromCharCode(10), 2 * 1024 * 1024);
    } catch (e) { /* noop */ }
    if (!okPw) {
      return send(res, 403, { error: '口令不对' });
    }
    const token = auth.mintToken();
    /* T2: HTTPS 部署时追加 Secure；本地 http 调试不加（浏览器会拒存）。 */
    const secureFlag = (req.socket.encrypted || req.headers['x-forwarded-proto'] === 'https') ? '; Secure' : '';
    return send(res, 200, { ok: true }, {
      'Set-Cookie': 'sm_admin=' + token + '; HttpOnly; Path=/; SameSite=Strict; Max-Age=' + (12 * 3600) + secureFlag,
    });
  }

  if (pathname === '/admin/login') {
    const nonce = crypto.randomBytes(16).toString('hex');
    return html(res, ui.loginPage(nonce), nonce);
  }

  /* ── 以下全部要会话 ── */
  if (!sameOrigin(req)) return send(res, 403, { error: 'cross-origin blocked' });
  const token = auth.tokenOf(req);
  const authed = auth.verifyToken(token);
  if (!authed) {
    if (pathname === '/admin' || pathname === '/admin/') {
      res.writeHead(302, { Location: '/admin/login' });
      return res.end();
    }
    return send(res, 401, { error: '未登录' });
  }

  if (pathname === '/admin' || pathname === '/admin/') {
    const nonce = crypto.randomBytes(16).toString('hex');
    return html(res, ui.adminPage(nonce), nonce);
  }

  if (pathname === '/api/admin/summary' && req.method === 'GET') {
    return send(res, 200, Object.assign(summary(), { uptime: Math.round(process.uptime()) }));
  }

  if (pathname === '/api/admin/leads/export' && req.method === 'GET') {
    /* CSV 导出（Excel 直接打开；前缀 BOM 防中文乱码）。
       导出的是「归档 + 当前文件」的全量：只导热文件的话，64MB 轮换之后
       导出的 CSV 会突然只剩几条，用的人不会知道少了什么。 */
    const leads = store.readAllLeads().reverse();
    const head = ['id', 'receivedAt', 'name', 'email', 'company', 'message', 'kind', 'lang', 'status', 'spam'];
    const rows = leads.map(function (l) {
      return head.map(function (k) {
        let v = l[k] == null ? '' : String(l[k]);
        if (/[",\n]/.test(v)) v = '"' + v.replace(/"/g, '""') + '"';
        return v;
      }).join(',');
    });
    const csv = '\uFEFF' + head.join(',') + '\n' + rows.join('\n');
    return send(res, 200, csv, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="leads-' + new Date().toISOString().slice(0, 10) + '.csv"',
    });
  }

  if (pathname === '/api/admin/leads' && req.method === 'GET') {
    /* 归档要能被看见：只列热文件会让 64MB 之后的线索"像消失了一样"，
       搜索、筛「待跟进」、翻页都只覆盖最近一段。
       但 12×64MB 归档全解析进内存会 OOM，所以设一条明确的降级线：
       归档 ≤4MB 合并列出（每条带 archived 标记）；超过就只列热文件，
       并在响应里显式说明 omit 原因 —— 宁可降级，也不假装完整。
       4MB 不是拍脑袋：实测 4/8/30MB 归档的列表 p50 为 68/113/448ms，
       RSS 峰值 +48/+176/+252MB，30MB 时公开 health 被同步解析堵住 496ms
       （见 DRILL-2026-12-01-archive.md）。内存大的机器可调高。
       阈值可用 ADMIN_ARCHIVE_INLINE_MAX 调整（测试用小值验证降级分支）。 */
    const ARCHIVE_INLINE_MAX = config.ADMIN_ARCHIVE_INLINE_MAX;
    const archInfo = (function () { try { return store.archiveSummary(); } catch (e) { return { files: 0, bytes: 0 }; } })();
    const includeArchived = archInfo.bytes <= ARCHIVE_INLINE_MAX;
    let leads;
    if (includeArchived) {
      const hotIds = new Set(store.readLeads().map(function (l) { return l.id; }));
      leads = store.readAllLeads().map(function (l) {
        /* 归档记录包一层，不污染缓存里的原对象 */
        return hotIds.has(l.id) ? l : Object.assign({}, l, { archived: true });
      });
    } else {
      leads = store.readLeads();
    }
    leads.reverse();                               // 最新在前
    const url = new URL(req.url, 'http://x');
    const q = (url.searchParams.get('q') || '').toLowerCase();
    const filter = url.searchParams.get('filter') || 'all';
    const range = url.searchParams.get('range') || 'all';
    if (range === 'today') {
      /* 用"本地今天 0 点"的 UTC 时间戳过滤，而不是拿本地日期串比 UTC 日期串
         ——凌晨 0-8 点（本地跨天但 UTC 未跨）会把当天线索漏掉。 */
      const d0 = new Date(); d0.setHours(0, 0, 0, 0);
      leads = leads.filter(function (l) { return new Date(l.receivedAt || 0).getTime() >= d0.getTime(); });
    }
    if (range === '7d') { const t0 = Date.now() - 7*86400000; leads = leads.filter(function(l){ return new Date(l.receivedAt||0).getTime() >= t0; }); }
    if (filter === 'pending') leads = leads.filter(function (l) { return l.status === 'new' && !l.spam; });
    if (filter === 'spam') leads = leads.filter(function (l) { return l.spam; });
    if (filter === 'client' || filter === 'partner') leads = leads.filter(function (l) { return l.kind === filter; });
    if (q) leads = leads.filter(function (l) {
      return [l.name, l.email, l.company, l.message].some(function (v) { return (v || '').toLowerCase().indexOf(q) >= 0; });
    });
    /* T5: 分页 —— 每页 50 条，带总数；避免数据增长后 500 条截断"看不到老线索" */
    const total = leads.length;
    const perPage = 50;
    const page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10) || 1);
    const pages = Math.max(1, Math.ceil(total / perPage));
    const pageItems = leads.slice((page - 1) * perPage, page * perPage);
    return send(res, 200, {
      leads: pageItems, total: total, page: page, pages: pages,
      archived: (function () { try { return store.archivedLeadCount(); } catch (e) { return 0; } })(),
      archivedIncluded: includeArchived,
      archivedBytes: archInfo.bytes,
      archivedFiles: archInfo.files,
    });
  }

  /* D4: 全量导出（数据迁移 / 备份） */
  if (pathname === '/api/admin/export' && req.method === 'GET') {
    const all = store.readAllLeads();
    let settingsValue;
    try { settingsValue = settings.read(); }
    catch (e) { return send(res, 500, { error: e.message }); }
    let productsValue;
    try { productsValue = products.readCatalog(); }
    catch (e) { return send(res, 500, { error: e.message }); }
    const payload = {
      exportedAt: new Date().toISOString(),
      version: 3,   // v3：leads 含归档区间的历史记录；products 随包；导入可按 _op 折叠
      settings: settingsValue,
      rules: store.readJson('rules.json', null),
      solutions: require('./content').getSolutions(),
      products: productsValue,
      leads: all,
      leadsMeta: {
        total: all.length,
        hot: store.leadCount(),
        archived: all.length - store.leadCount(),
        archives: store.listArchives().map(function (a) { return a.name; }),
        format: 'folded',
      },
    };
    return send(res, 200, payload, {
      'Content-Disposition': 'attachment; filename="summonmecha-backup-' + new Date().toISOString().slice(0, 10) + '.json"',
    });
  }

  /* D4: 导入恢复（覆盖式；先整包校验，再走 import-tx）。
     配置先 stage 到 DATA_DIR/.import-*，leads 由 replaceAllLeadLines 原子替换；
     leads 失败时配置完全不动；leads 成功后配置逐个落盘，进程崩溃由
     import-journal 在下次启动补完。 */
  if (pathname === '/api/admin/import' && req.method === 'POST') {
    const body = await readBody(req, res, IMPORT_MAX_BYTES); if (body === null) return;
    const content = require('./content');
    if (body.settings !== undefined) {
      const err = settings.validate(body.settings);
      if (err) return send(res, 400, { error: 'settings: ' + err });
    }
    if (body.solutions !== undefined) {
      const err = content.validateSolutions(body.solutions);
      if (err) return send(res, 400, { error: 'solutions: ' + err });
    }
    if (body.rules !== undefined && body.rules !== null) {
      const err = await validateRules(body.rules);
      if (err) return send(res, 400, { error: 'rules: ' + err });
    }
    let leadLines = null;
    if (body.leads !== undefined) {
      try { leadLines = store.leadLinesFromItems(body.leads); }
      catch (e) { return send(res, 400, { error: 'leads: ' + e.message }); }
    }
    if (body.products !== undefined) {
      const err = products.validateProducts(body.products);
      if (err) return send(res, 400, { error: 'products: ' + err });
    }
    /* 快照异步复制期间导入会让孩子"半旧半新"。导入是低频人工操作，
       先让调用方等快照结束，别生成一份不可信的备份。 */
    if (typeof store.isSnapshotRunning === 'function' && store.isSnapshotRunning()) {
      return send(res, 409, { error: '快照进行中，请 30 秒后重试' });
    }

    const configs = [];
    const counts = {};
    if (body.settings !== undefined) {
      configs.push({ name: 'settings.json', value: body.settings });
      counts.settings = 1;
    }
    if (body.rules !== undefined) {
      configs.push({ name: 'rules.json', value: body.rules && body.rules.length ? body.rules : null });
      counts.rules = (body.rules || []).length;
    }
    if (body.solutions !== undefined) {
      configs.push({ name: 'solutions.json', value: body.solutions });
      counts.solutions = body.solutions.length;
    }
    if (body.products !== undefined) {
      configs.push({ name: 'products.json', value: body.products });
      counts.products = body.products && Array.isArray(body.products.products) ? body.products.products.length : 0;
    }

    try {
      const r = store.commitImport({ configs: configs, leadLines: leadLines });
      if (r.leads) {
        counts.leads = r.leads.records;
        counts.leadLines = r.leads.lines;
        counts.archivesMoved = r.leads.archivesMoved;
      }
    } catch (e) {
      if (e.code === 'IMPORT_BUSY') return send(res, 409, { error: '已有导入进行中，请稍后重试' });
      console.error('[admin] import failed:', e.message);
      return send(res, 500, { error: 'import failed' });
    }
    logAct(ip, 'data.import', JSON.stringify(counts));
    return send(res, 200, { ok: true, counts: counts });
  }

  if (pathname === '/api/admin/leads/update' && req.method === 'POST') {
    const body = await readBody(req, res); if (body === null) return;
    if (!body.id) return send(res, 400, { error: 'id required' });
    const patch = {};
    if (['new', 'contacted', 'won', 'closed'].indexOf(body.status) >= 0) patch.status = body.status;
    if (typeof body.note === 'string') patch.note = body.note.slice(0, 1000);
    let hit = store.readLeads().find(function (l) { return l.id === body.id; });
    if (!hit) {
      /* 归档记录只读：它们是被整体 rename 走的历史文件，就地改会让归档与快照的语义
         变模糊（改的是历史，不是当前台账）。要改就先导出、迁移回热文件。 */
      const inArchive = (function () {
        try { return store.readAllLeads().some(function (l) { return l.id === body.id; }); } catch (e) { return false; }
      })();
      return inArchive
        ? send(res, 409, { error: '该线索已归档，只读；如需修改请先从导出/归档恢复', archived: true })
        : send(res, 404, { error: 'not found' });
    }
    const patch2 = Object.assign({}, patch);
    if (patch.status && patch.status !== hit.status) {
      patch2.history = (hit.history || []).concat([{ at: new Date().toISOString(), from: hit.status || 'new', to: patch.status }]);
    }
    /* 后台改状态曾走 updateLead()：整读 + 整写 15 万条约 300ms、写放大 21MB。
       改成追加一行合并补丁（折叠在 foldText 里），写放大降到 ~300 字节；
       轮换边界由 appendMerge 自己保证「补丁与目标同文件」。 */
    const merged = Object.assign({}, hit, patch2);
    if (!store.appendMerge(body.id, patch2)) return send(res, 500, { error: 'write failed' });
    logAct(ip, 'lead.update', body.id);
    /* 如果这次追加刚好触发轮换，记录已经进 archive：告诉前端，别让 UI 以为它还在热文件里 */
    const stillHot = store.readLeads().some(function (l) { return l.id === body.id; });
    return send(res, 200, { ok: true, lead: merged, archived: !stillHot });
  }

  if (pathname === '/api/admin/leads/delete' && req.method === 'POST') {
    const body = await readBody(req, res); if (body === null) return;
    if (store.deleteLead(body.id)) return send(res, 200, { ok: true });
    const inArchive = (function () {
      try { return store.readAllLeads().some(function (l) { return l.id === body.id; }); } catch (e) { return false; }
    })();
    return inArchive
      ? send(res, 409, { error: '该线索已归档，不能在后台删除；归档文件请走保留策略/异地备份流程', archived: true })
      : send(res, 404, { error: 'not found' });
  }

  /* 场景方案卡（编辑/添加/排序/删除，保存即对前台生效） */
  if (pathname === '/api/admin/solutions' && req.method === 'GET') {
    return send(res, 200, { solutions: content.getSolutions(), isCustom: !!store.readJson('solutions.json', null) });
  }
  if (pathname === '/api/admin/solutions' && req.method === 'PUT') {
    const body = await readBody(req, res); if (body === null) return;
    const err = content.validateSolutions(body.solutions);
    if (err) return send(res, 400, { error: err });
    if (!body.solutions.length) { store.writeJson('solutions.json', null); return send(res, 200, { ok: true, cleared: true }); }
    content.saveSolutions(body.solutions);
    return send(res, 200, { ok: true, count: body.solutions.length });
  }

  /* 推荐规则（改后台即改前端 AI 匹配行为） */
  if (pathname === '/api/admin/rules' && req.method === 'GET') {
    return send(res, 200, {
      rules: store.readJson('rules.json', null),
      defaults: recommend.DEFAULT_RULES.map(function (r) {
        return { test: r.test instanceof RegExp ? r.test.source : String(r.test), result: r.result };
      }),
      engine: recommend.status(),
    });
  }
  /* 测试台：需求文案干跑匹配（与线上同引擎，不落缓存不影响线上） */
  if (pathname === '/api/admin/rules/test' && req.method === 'POST') {
    const body = await readBody(req, res); if (body === null) return;
    const need = String(body.need || '').slice(0, 300);
    if (!need.trim()) return send(res, 400, { error: 'need required' });
    logAct(ip, 'rules.test', need.slice(0, 60));
    return send(res, 200, await recommend.testNeed(need));
  }
  if (pathname === '/api/admin/rules' && req.method === 'PUT') {
    const body = await readBody(req, res, RULE_BODY_MAX_BYTES); if (body === null) return;
    const err = await validateRules(body.rules);
    if (err) return send(res, 400, { error: err });
    if (!body.rules.length) { store.writeJson('rules.json', null); logAct(ip, 'rules.reset'); return send(res, 200, { ok: true, cleared: true }); }
    store.writeJson('rules.json', body.rules);
    logAct(ip, 'rules.save', body.rules.length + ' 条');
    return send(res, 200, { ok: true, count: body.rules.length });
  }

  /* 扩展配置：通用 JSON，前端可经 GET /api/settings 消费（预留扩展位） */
  if (pathname === '/api/admin/settings' && req.method === 'GET') {
    try { return send(res, 200, { settings: settings.read() }); }
    catch (e) { return send(res, 500, { error: e.message }); }
  }
  if (pathname === '/api/admin/settings' && req.method === 'PUT') {
    const body = await readBody(req, res, settings.BODY_MAX_BYTES); if (body === null) return;
    const err = settings.validate(body.settings);
    if (err) return send(res, 400, { error: err });
    try { settings.save(body.settings); }
    catch (e) { return send(res, 500, { error: e.message }); }
    logAct(ip, 'settings.save', Object.keys(body.settings).join(','));
    return send(res, 200, { ok: true });
  }

  /* 修改管理口令：校验旧口令 → 持久化 → 全会话失效（所有登录态强制重登） */
  if (pathname === '/api/admin/password' && req.method === 'POST') {
    const body = await readBody(req, res); if (body === null) return;
    const np = String(body.newPassword || '');
    if (np.length < 8) return send(res, 400, { error: '新口令至少 8 位' });
    if (!(await auth.setPassword(body.oldPassword, np))) return send(res, 403, { error: '旧口令不对' });
    logAct(ip, 'password.change');
    return send(res, 200, { ok: true }, { 'Set-Cookie': 'sm_admin=; HttpOnly; Path=/; SameSite=Strict; Max-Age=0' });
  }

  /* 操作审计日志（倒序，最近 200 条） */
  if (pathname === '/api/admin/logs' && req.method === 'GET') {
    let rows = [];
    try {
      const f = require('path').join(DATA_DIR_LOG, 'admin-log.jsonl');
      rows = require('fs').readFileSync(f, 'utf8').trim().split('\n').slice(-200).reverse()
        .map(function (l) { try { return JSON.parse(l); } catch (e) { return null; } })
        .filter(Boolean);
    } catch (e) { /* 还没有任何日志 */ }
    return send(res, 200, { logs: rows });
  }

  if (pathname === '/api/admin/logout' && req.method === 'POST') {
    auth.revoke(token);
    return send(res, 200, { ok: true }, { 'Set-Cookie': 'sm_admin=; HttpOnly; Path=/; SameSite=Strict; Max-Age=0' });
  }

  return send(res, 404, { error: 'not found' });
};

function readBody(req, res, maxBytes) {
  const limit = maxBytes || 256 * 1024;
  return httpBody.readJsonBody(req, limit, {
    onLimit: function () { send(res, 413, { error: 'too large', limit: limit }); },
  }).then(function (r) {
    if (r.ok) return r.value;
    if (r.error === 'BAD_JSON') send(res, 400, { error: 'bad json' });
    return null;
  });
}
