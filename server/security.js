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
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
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

/* 后台是单文件 SPA：<script> 用每次响应生成的 nonce 放行；
   历史代码里还有大量 onclick="..."，CSP3 用 script-src-attr 单独放行属性处理器，
   不把它降级成全局 script-src 'unsafe-inline'。 */
function adminHeaders(nonce) {
  return Object.assign({}, PUBLIC_HEADERS, {
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy':
      "default-src 'self'; script-src 'self' 'nonce-" + nonce + "'; " +
      "script-src-attr 'unsafe-inline'; style-src 'self' 'unsafe-inline'; " +
      "img-src 'self' data:; media-src 'none'; connect-src 'self'; " +
      "font-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  });
}

module.exports = { PUBLIC_HEADERS, JSON_HEADERS, adminHeaders };
