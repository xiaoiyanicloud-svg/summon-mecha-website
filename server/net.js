/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/net.js
   客户端身份判定：IP 取哪一段、是否可信 X-Forwarded-For
   ═══════════════════════════════════════════════════════════ */
'use strict';

/* X-Forwarded-For 是客户端可以随便伪造的请求头。
   只有确实跑在反向代理 / CDN 后面（Vercel、Cloudflare、Nginx）时才认它，
   否则限流与审计里的 IP 完全可控——攻击者每次换一个假 IP 就能绕过限频。
   部署在代理后面时设 TRUST_PROXY=1。
   兼容 Vercel 的 x-real-ip 与 Cloudflare 的 cf-connecting-ip。 */
const TRUST_PROXY = /^(1|true|yes|on)$/i.test(String(process.env.TRUST_PROXY || ''));

function first(value) {
  if (typeof value !== 'string' || !value) return '';
  return value.split(',')[0].trim();
}

function clientIp(req) {
  if (TRUST_PROXY) {
    const h = req.headers;
    const proxied = first(h['cf-connecting-ip'])
      || first(h['x-real-ip'])
      || first(h['x-forwarded-for']);
    if (proxied) return proxied;
  }
  return req.socket.remoteAddress || 'unknown';
}

module.exports = { clientIp, TRUST_PROXY };
