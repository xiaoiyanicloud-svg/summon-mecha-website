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

/* TRUST_PROXY 没开，但请求里确实带着代理头 —— 说明前面很可能有 Nginx / Cloudflare。
   这时候所有人都会被算成同一个 IP：联系表单全站每小时只剩 5 次，后台 15 分钟只能试 8 次密码。
   只在第一次出现时告警一次，避免刷日志。 */
let warnedUntrustedProxy = false;

function clientIp(req) {
  if (TRUST_PROXY) {
    const h = req.headers;
    const proxied = first(h['cf-connecting-ip'])
      || first(h['x-real-ip'])
      || first(h['x-forwarded-for']);
    if (proxied) return proxied;
  } else if (!warnedUntrustedProxy) {
    const h = req.headers;
    if (h['x-forwarded-for'] || h['x-real-ip'] || h['cf-connecting-ip']) {
      warnedUntrustedProxy = true;
      console.warn('⚠ 收到代理头（X-Forwarded-For / X-Real-IP / CF-Connecting-IP）但未设置 TRUST_PROXY=1：\n' +
        '   现在所有请求会被当成同一个 IP，限频会对全站生效（联系表单 5 次/小时、后台 8 次/15 分钟）。\n' +
        '   跑在反向代理后面就必须设 TRUST_PROXY=1；直接暴露公网则保持不设（否则 IP 可被伪造）。');
    }
  }
  return req.socket.remoteAddress || 'unknown';
}

module.exports = { clientIp, TRUST_PROXY };
