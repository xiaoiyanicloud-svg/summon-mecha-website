/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/security.js
   公共页 / 后台 / JSON 三套响应头，集中在一个文件里，避免两套 send 漂移。
   ═══════════════════════════════════════════════════════════ */
'use strict';

const PUBLIC_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self'; " +
    "img-src 'self' data:; media-src 'self'; connect-src 'self'; " +
    "font-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests",
};

const JSON_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
};

/* 后台是 SPA：<script> 用每次响应生成的 nonce 放行；
   客户端已不再生成 onclick/onchange 等事件属性，事件统一走 addEventListener/委托，
   因此 script-src-attr 显式关闭，不把属性处理器当成允许面。
   登录页的 HTML/CSS 已全部 class 化，未登录入口用 style-src 'self'；
   已登录控制台的 tab 模块仍有动态 style 属性，style-src 暂时保留 'unsafe-inline'。 */
function adminHeaders(nonce, opts) {
  const strictStyle = !!(opts && opts.login);
  return Object.assign({}, PUBLIC_HEADERS, {
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy':
      "default-src 'self'; script-src 'self' 'nonce-" + nonce + "'; " +
      "script-src-attr 'none'; " +
      (strictStyle ? "style-src 'self'; " : "style-src 'self' 'unsafe-inline'; ") +
      "img-src 'self' data:; media-src 'none'; connect-src 'self'; " +
      "font-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  });
}

module.exports = { PUBLIC_HEADERS, JSON_HEADERS, adminHeaders };
