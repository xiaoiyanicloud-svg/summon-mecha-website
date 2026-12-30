/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/index.js
   零依赖 Node ≥18 静态托管 + API 服务
   启动：node server/index.js   （或见根目录 Dockerfile）
   ═══════════════════════════════════════════════════════════ */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const continuity = require('./legacy-continuity');
continuity.preflight();
let controlled = false;
const handleContact = require('./contact');
const handleRecommend = require('./recommend');
const handleAdmin = require('./admin');
const store = require('./store');
const settings = require('./settings');
const products = require('./products');
const auth = require('./auth');
const limits = require('./limits');
const config = require('./config');
const instance = require('./instance');
const { clientIp, TRUST_PROXY, TRUST_PROXY_HOPS, TRUST_PROXY_HEADER } = require('./net');
const { PUBLIC_HEADERS: SECURITY_HEADERS } = require('./security');
const { send, readJson } = require('./http');
const { createStatic } = require('./static');
const mediaProxy = require('./media-proxy');
const advisorMetrics = require('./advisor-metrics');

const PORT = config.PORT;
const ROOT = path.resolve(__dirname, '..');
const staticServer = createStatic(ROOT);

/* 限频：单桶用 limits.hit，双桶（每 IP + 全局）用 limits.pair。
   全局桶防的是"换 IP 就等于没限频"；它对正常流量来说应当永远打不满
   （阈值设在峰值数倍），一旦打满就是攻击或配置错误，应该 429 并在日志里看见。 */
const ipOf = (req) => clientIp(req);
const gate = (res, scope, req, perIpMax, windowMs, globalMax) => {
  const why = limits.pair(scope, ipOf(req), perIpMax, windowMs, globalMax);
  if (!why) return false;
  send(res, 429, { error: why === 'global' ? 'too many requests (global)' : 'too many requests' });
  return true;
};

/* ── 路由 ──
   整个请求处理包在 try/catch 里：handler 里任何同步抛错（第三方库、边角输入）
   都只影响这一个请求，返回 500，绝不升级成进程退出。 */
const server = http.createServer(function (req, res) {
  if (controlled) {
    try { continuity.assertCurrent(); }
    catch { return send(res, 503, { error: 'website lock unavailable' }, { 'Cache-Control': 'no-store' }); }
  }
  try {
    route(req, res);
  } catch (e) {
    console.error('[fatal-request]', req.method, req.url, e);
    try {
      if (!res.headersSent) send(res, 500, { error: 'internal error' });
      else res.destroy();
    } catch (e2) { /* 连接已断 */ }
  }
});

function route(req, res) {
  let pathname;
  try { pathname = new URL(req.url, 'http://x').pathname; }
  catch (e) { return send(res, 400, { error: 'bad url' }); }

  // 只截取新前缀，保留旧站 API、后台、资源和首页原有顺序。
  if (req.url.startsWith('/pc-api/') || pathname.startsWith('/pc-api/')) {
    return require('./pc-gateway').route(req, res);
  }

  /* API（限频对公网部署建议再套一层网关/CDN 限流） */
  if (pathname === '/api/health' && req.method === 'GET') {
    let leads = 0;
    try { leads = store.leadCount(); } catch (e) { /* noop */ }
    /* 归档只报「几份、多少字节」。走 1 秒缓存：每请求 readdir+stat 在 20 并发下
       能把 p95 顶高几十毫秒，而归档只在轮换时变。 */
    let archFiles = 0, archBytes = 0;
    try {
      const s = store.archiveSummary();
      archFiles = s.files; archBytes = s.bytes;
    } catch (e) { /* noop */ }
    return send(res, 200, {
      ok: true,
      version: '2.0.0',
      uptime: Math.round(process.uptime()),
      leads: leads,
      leadsBytes: (function () { try { return store.leadsBytes(); } catch (e) { return 0; } })(),
      /* 轮换后热文件会从 N 行掉到 1 行，只报 leads 会让人以为数据没了 */
      archives: archFiles,
      archivedBytes: archBytes,
      /* 残缺/截断行数：恒为 0 才正常，非 0 意味着丢过单（以前是静默的） */
      tornLines: (function () { try { return store.tornLineCount(); } catch (e) { return 0; } })(),
      /* 历史累计隔离的半截行数（重启不清零）：>0 说明至少崩过一次 */
      quarantined: (function () { try { return store.quarantineCount(); } catch (e) { return 0; } })(),
      /* off = 有人关了 fsync，掉电会丢最后几行；生产上看到 off 应当报警 */
      fsync: (function () { try { return store.fsyncMode(); } catch (e) { return 'unknown'; } })(),
      fatals: fatalCount,
      trustProxy: TRUST_PROXY,
      trustProxyHops: TRUST_PROXY ? TRUST_PROXY_HOPS : 0,
      trustProxyHeader: TRUST_PROXY ? TRUST_PROXY_HEADER : 'none',
      /* 认证细节只给已登录后台（/api/admin/auth）：公网 health 不暴露
         当前用的是 env、file 还是未配置，避免给攻击者做指纹。 */
      memory: Math.round(process.memoryUsage().rss / 1048576) + 'MB',
      ts: new Date().toISOString(),
    });
  }

  /* 公开只读：扩展配置（管理后台维护，前端/合作方可消费）。
     ai.llmEnabled 表示公开入口实际能否使用远程提取，与后台测试密钥无关，刻意不落盘、也不进
     /api/admin/settings —— 后台那个原样 JSON 文本框会把读到的内容再写回去，
     一旦带上它就会持久化成一份与 env 相矛盾的过期副本。 */
  if (pathname === '/api/settings' && req.method === 'GET') {
    let stored;
    try { stored = settings.read(); }
    catch (e) {
      console.error('[settings] ' + e.message);
      return send(res, 500, { error: 'settings unavailable' });
    }
    const base = (stored && typeof stored === 'object' && !Array.isArray(stored)) ? stored : {};
    const advisor = require('./advisor').publicModelCapability();
    return send(res, 200, {
      settings: Object.assign({}, base, { ai: { llmEnabled: !!advisor } }),
      capabilities: { projectVersion: 1, advisor, consultationMetrics: config.ADVISOR_METRICS_ENABLED },
    });
  }

  /* 公开只读：场景方案卡（后台「场景方案」编辑，前台轮播动态渲染） */
  if (pathname === '/api/content/solutions' && req.method === 'GET') {
    return send(res, 200, { solutions: require('./content').getSolutions() });
  }
  if (pathname === '/api/content/catalog' && req.method === 'GET') {
    try { return send(res, 200, { items: products.publicCatalog() }, { 'Cache-Control': 'no-store' }); }
    catch { return send(res, 503, { error: 'catalog unavailable' }); }
  }

  /* 管理后台（登录 + 会话内 API + 页面） */
  if (pathname === '/admin' || pathname.startsWith('/admin/')
      || pathname.startsWith('/api/admin/')) {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    /* handleAdmin 是 async：不做 catch 的话内部异常会变成 unhandledRejection */
    return handleAdmin(req, res, pathname).catch(function (e) {
      console.error('[admin]', e);
      if (!res.headersSent) send(res, 500, { error: 'internal error' });
      else res.destroy();
    });
  }

  /* 公开 API 允许跨域：file:// 本地打开的官网也能把线索提交到本服务
     （仅限这两个只写端点；预检 OPTIONS 直接放行） */
  if (pathname === '/api/contact' || pathname === '/api/recommend') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Max-Age', '86400');
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  }

  if (pathname === '/api/contact' && req.method === 'POST') {
    if (gate(res, 'c', req,
        config.CONTACT_RATE_MAX, 3600000,
        config.CONTACT_GLOBAL_MAX)) return;
    return handleContact.handleRequest(req, res);
  }

  /* D3: 前端错误上报（填补"后端挂了无感知"的反向盲区：前端 JS 故障可观测） */
  if (pathname === '/api/log' && req.method === 'POST') {
    if (gate(res, 'log', req, 20, 60000, config.LOG_GLOBAL_MAX)) return;
    return readJson(req, 8 * 1024)
      .then(function (body) {
        const msgs = Array.isArray(body.msgs) ? body.msgs.slice(0, 10) : [];
        if (msgs.length) {
          const dir = store.DATA_DIR;
          fs.mkdirSync(dir, { recursive: true });
          msgs.forEach(function (m) {
            store.appendFileCapped(path.join(dir, 'errors.jsonl'), JSON.stringify({
              at: new Date().toISOString(),
              msg: String(m.msg || '').slice(0, 300),
              src: String(m.src || '').slice(0, 200),
              page: String(m.page || '').slice(0, 120),
              lang: String(m.lang || '').slice(0, 8),
            }) + '\n', 5 * 1024 * 1024);
          });
        }
        send(res, 204, '');
      })
      .catch(function () { send(res, 400, { error: 'bad' }); });
  }

  if (pathname === '/api/recommend' && req.method === 'POST') {
    if (gate(res, 'r', req,
        config.RECOMMEND_RATE_MAX, 60000,
        config.RECOMMEND_GLOBAL_MAX)) return;
    return readJson(req, 4 * 1024)
      .then(function (body) { return handleRecommend(body); })
      .then(function (r) { send(res, 200, r); })
      .catch(function (e) {
        if (e.message === 'BAD_JSON' || e.message === 'PAYLOAD_TOO_LARGE') return send(res, 400, { error: 'bad request' });
        console.error('[recommend]', e);
        send(res, 500, { error: 'internal error' });
      });
  }

  if (require('./public').pcIndex(req, res, pathname)) return;
  if (mediaProxy.mount(req, res, pathname) || require('./advisor').mount(req, res, pathname)) return;

  if (pathname.startsWith('/api/')) {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    return send(res, 404, { error: 'not found' });
  }

  /* 路径版语言页：无斜杠形式 301 到带斜杠（统一相对资源基准）。
     /en/ /ja/ 本身由 serveStatic 命中 en/index.html、ja/index.html。 */
  if (pathname === '/en' || pathname === '/ja') {
    res.writeHead(301, Object.assign({ Location: pathname + '/' }, SECURITY_HEADERS));
    return res.end();
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return send(res, 405, { error: 'method not allowed' });
  }
  if (/^\/(?:(?:en|ja)\/)?(?:products|services|account|inquiries|checkout)\//.test(pathname) && require('./pc-pages').handle(req, res, pathname)) return;
  staticServer.serveStatic(req, res, pathname);
}

/* B5: 数据备份 —— 启动时 + 每 24h，把 leads + 配置 + 口令哈希整体打成快照。
   快照本身是异步的（fs.promises 复制 + fsync 走线程池），主循环不再为它停顿；
   放在 listen 之后、且再等 3 秒，是为了避开首个请求的冷解析。 */
async function backupData() {
  try {
    const r = await store.snapshotData();
    if (r.skipped) return;
    console.log('[backup] 快照 ' + r.files + ' 个文件 → ' + path.relative(store.DATA_DIR, r.dir));
    if (r.files === 0) console.warn('[backup] 一个文件都没复制成功，请检查 DATA_DIR 权限');
  } catch (e) { console.error('[backup]', e.message); }
}
setInterval(function () { backupData(); }, 24 * 3600 * 1000).unref();

/* ── 最后一道防线 ──
   这是个无状态静态服务：单个请求的异常没有理由拖死整站，所以先记日志、继续服务。
   但"永远硬撑"是错的 —— 异常可能发生在写盘中途，进程状态未必还一致。
   因此计数：1 分钟内累计 5 次就直接退出，交给 Docker / systemd / 计划任务干净重启。
   计数同时暴露在 /api/health 的 fatals 字段上，监控能看到"它在硬撑"。 */
let fatalCount = 0;
let fatalFirstAt = 0;
const FATAL_LIMIT = config.FATAL_LIMIT;
const FATAL_WINDOW = 60 * 1000;

function onFatal(kind, e) {
  const now = Date.now();
  if (!fatalFirstAt || now - fatalFirstAt > FATAL_WINDOW) { fatalFirstAt = now; fatalCount = 0; }
  fatalCount++;
  console.error('[' + kind + ']', e && e.stack ? e.stack : e);
  if (fatalCount >= FATAL_LIMIT) {
    console.error('[fatal] ' + FATAL_WINDOW / 1000 + ' 秒内第 ' + fatalCount + ' 次未捕获异常，主动退出等待重启');
    process.exit(1);
  }
}
process.on('uncaughtException', function (e) { onFatal('uncaught', e); });
process.on('unhandledRejection', function (e) { onFatal('unhandledRejection', e); });

server.on('error', function (e) {
  if (e.code === 'EADDRINUSE') {
    console.error('端口 ' + PORT + ' 已被占用：可能已经有一个实例在跑。');
    console.error('先访问 http://localhost:' + PORT + '/ 确认，或换端口：PORT=8789 node server/index.js');
  } else {
    console.error('[server]', e);
  }
  process.exit(1);
});

/* 单实例锁必须在 store.init() 之前拿到：启动修复会移动/截断线索文件，
   两个进程同时做就会互相踩。锁只约束同一台机器的同一个 DATA_DIR。 */
let lockHandle = null;
try {
  lockHandle = instance.acquire(store.DATA_DIR);
} catch (e) {
  console.error('✗ ' + e.message);
  process.exit(1);
}
process.once('exit', function () { instance.release(lockHandle); });

/* 生产模式没有可用后台口令（env 或 admin.json）时拒绝启动。
   开发模式没有口令时生成一次性随机口令并打印一次，不再使用固定默认口令。 */
let authSetup = { source: 'unknown' };
try {
  controlled = continuity.attach(lockHandle);
  authSetup = auth.assertConfigured(controlled);
} catch (e) {
  console.error('✗ ' + e.message);
  process.exit(1);
}

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log('[instance] 收到 ' + signal + '，停止监听并释放单实例锁');
  try { require('./traffic').flush(); } catch (e) { /* noop */ }
  server.close(function () {
    instance.release(lockHandle);
    process.exit(0);
  });
  setTimeout(function () {
    instance.release(lockHandle);
    process.exit(0);
  }, 3000).unref();
}
process.on('SIGINT', function () { shutdown('SIGINT'); });
process.on('SIGTERM', function () { shutdown('SIGTERM'); });

/* 启动修复必须在收流量之前：把上次 kill -9 / 掉电留下的半截行隔离掉，
   否则新线索会直接追加在它后面，两条粘成一条坏行。 */
try {
  store.init();
} catch (e) {
  instance.release(lockHandle);
  console.error('✗ 数据目录初始化失败：' + e.message);
  process.exit(1);
}

/* 商品库是推荐链路的输入；存在但字段不合法时明确记录，推荐接口在
   load() 时抛错并返回 500，静态页和线索提交仍可用，不因可选商品库拖垮整站。 */
try {
  products.assertValid();
} catch (e) {
  console.error('⚠ 商品库无效，推荐接口将返回 500：' + e.message);
}

server.listen(PORT, function () {
  advisorMetrics.startMaintenance();
  console.log('SUMMON MECHA server → http://localhost:' + PORT);
  console.log('管理后台         → http://localhost:' + PORT + '/admin');
  if (authSetup && authSetup.source === 'generated' && authSetup.password) {
    console.warn('⚠ 未设置 ADMIN_PASSWORD，已生成一次性初始后台口令：' + authSetup.password);
    console.warn('  请登录后立即在后台修改口令；该口令只打印这一次。');
  }
  if (!TRUST_PROXY) {
    console.warn('⚠ 未设置 TRUST_PROXY：直接暴露公网时这是对的（不认伪造的 X-Forwarded-For）；' +
      '但若跑在 Nginx / Vercel / Cloudflare 后面，请设 TRUST_PROXY=1，否则所有访客会被当成同一个 IP，限频会把全站锁死。');
  }
  console.log('线索文件         → ' + (store.leadsBytes() / 1048576).toFixed(2) + 'MB（上限 ' +
    (config.LEADS_MAX_BYTES / 1048576).toFixed(0) +
    'MB，超出自动归档到 server/data/archive/）');

  /* 端口已经可用之后再打快照，并再等 3 秒避开首个请求的冷解析。
     快照本身异步（线程池），不会再出现"复制 2 秒整站停摆"。 */
  setTimeout(backupData, 3000);
});
