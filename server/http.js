/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/http.js
   公共 HTTP 原语：JSON/HTML 响应、304、JSON body 读取。
   ★ 这里只放公共页/公开 API 的默认头；后台的安全头由 admin.js 自己加。
   ★ 不依赖 index.js，静态服务/路由都可以复用，避免循环依赖。
   ═══════════════════════════════════════════════════════════ */
'use strict';

const { PUBLIC_HEADERS } = require('./security');

function send(res, status, body, headers) {
  /* JSON 接口与 HTML 页面必须用两套 CSP。
     default-src 'none' 只适合纯数据响应；HTML 404 也走 PUBLIC_HEADERS，
     样式已移到 /assets/css/base.css + site.css，不再靠页内 <style>。 */
  const isHtml = /^text\/html/i.test(String((headers && headers['Content-Type']) || ''));
  const h = Object.assign(
    { 'Content-Type': 'application/json; charset=utf-8' },
    PUBLIC_HEADERS,
    isHtml ? {} : { 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'" },
    headers || {}
  );
  if (res.headersSent) return res.end();
  res.writeHead(status, h);
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

/* 304 专用：协商缓存命中时只能回 ETag / Cache-Control 这类元信息。
   绝对不能再走 send() —— send() 会把 CSP 强制改成 default-src 'none'（那是给
   JSON 接口用的），而浏览器收到 304 后会用它合并/覆盖缓存里那份文档的 CSP，
   结果整页样式、脚本、图片全被 default-src 'none' 拦掉（点语言切换必现）。 */
function notModified(res, extra) {
  const h = Object.assign({}, PUBLIC_HEADERS, extra || {});
  res.writeHead(304, h);
  res.end();
}

/* 读取 JSON body 的核心。返回 { ok, value } 或 { ok:false, error }，不抛异常。
   hooks.onLimit 只在超限时同步调用一次，给后台先写 413 再断连接的机会；
   公开 API 不传 hook，由调用方把 PAYLOAD_TOO_LARGE 映射成 400。
   Content-Length 预检和流式累计都覆盖，防止“声明很小、实际猛灌”。 */
function readJsonBody(req, limit, hooks) {
  return new Promise(function (resolve) {
    let settled = false;
    let size = 0;
    const chunks = [];
    let limitHandled = false;

    function finish(result) {
      if (settled) return;
      settled = true;
      resolve(result);
    }

    function hitLimit() {
      if (limitHandled) return;
      limitHandled = true;
      if (hooks && typeof hooks.onLimit === 'function') {
        try { hooks.onLimit(); } catch (e) { /* 响应已断，不阻塞解析 */ }
      }
      finish({ ok: false, error: 'PAYLOAD_TOO_LARGE' });
      req.destroy();
    }

    const declared = Number(req.headers && req.headers['content-length']);
    if (Number.isFinite(declared) && declared > limit) {
      hitLimit();
      return;
    }

    req.on('data', function (c) {
      if (settled) return;
      size += c.length;
      if (size > limit) { hitLimit(); return; }
      chunks.push(c);
    });
    req.on('end', function () {
      if (settled) return;
      if (!chunks.length) return finish({ ok: true, value: {} });
      try {
        finish({ ok: true, value: JSON.parse(Buffer.concat(chunks).toString('utf8')) });
      } catch (e) {
        finish({ ok: false, error: 'BAD_JSON' });
      }
    });
    req.on('error', function (e) {
      finish({ ok: false, error: 'REQUEST_ERROR', cause: e });
    });
  });
}

/* 公开 API 的兼容包装：保留原来的 reject 语义，调用方不用改 catch。 */
function readJson(req, limit) {
  return readJsonBody(req, limit).then(function (r) {
    if (r.ok) return r.value;
    const e = new Error(r.error);
    if (r.cause) e.cause = r.cause;
    throw e;
  });
}

module.exports = { send, notModified, readJsonBody, readJson };
