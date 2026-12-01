/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/net.js
   客户端身份判定：IP 取哪一段、是否可信 X-Forwarded-For
   ═══════════════════════════════════════════════════════════ */
'use strict';

/* X-Forwarded-For 是客户端可以随便伪造的请求头。
   只有确实跑在反向代理 / CDN 后面（Vercel、Cloudflare、Nginx）时才认它，
   否则限流与审计里的 IP 完全可控——攻击者每次换一个假 IP 就能绕过限频。
   部署在代理后面时设 TRUST_PROXY=1。

   ★ 取哪一段：取**最右**的 hops 段，不是最左。
   客户端发来的 XFF 形如 "1.1.1.1, 2.2.2.2"，Nginx 用 $proxy_add_x_forwarded_for
   把自己的对端（真实客户端 IP）**追加在末尾**：结果是 "1.1.1.1, 真实IP"。
   旧实现取第一段 = 取攻击者自己填的字符串，换一个字符串就换一个"IP"，
   限频、审计、封禁全部失效（审计里实测 10 次伪造 XFF 全部 403、不触发 429）。
   多级代理（CDN → Nginx）用 TRUST_PROXY_HOPS 声明跳数。 */
const TRUST_PROXY = /^(1|true|yes|on)$/i.test(String(process.env.TRUST_PROXY || ''));
const TRUST_PROXY_HOPS = (function () {
  const n = parseInt(process.env.TRUST_PROXY_HOPS || '1', 10);
  return Number.isFinite(n) && n >= 1 && n <= 10 ? n : 1;
})();
/* 用哪个头取客户端 IP。默认 xff（Nginx/Caddy 直连场景）。
   Cloudflare 场景必须显式设 cf：CF 会给 XFF 追加自己的边缘地址，
   只配 HOPS=1 会把"所有访客"识别成同一台 CF 边缘节点（限频立刻全站生效）。
   不自动猜头：任何"看到哪个用哪个"的写法，都等于允许攻击者用另一个头覆盖判定。 */
const TRUST_PROXY_HEADER = (function () {
  const v = String(process.env.TRUST_PROXY_HEADER || 'xff').toLowerCase();
  return ['xff', 'cf', 'real'].indexOf(v) >= 0 ? v : 'xff';
})();

function first(value) {
  if (typeof value !== 'string' || !value) return '';
  return value.split(',')[0].trim();
}

/* 去掉端口与 IPv6 方括号，保留可读地址；不像地址的一律返回空（宁可用 socket 地址） */
function normalize(ip) {
  let s = String(ip || '').trim();
  if (!s) return '';
  s = s.replace(/^\[|\]$/g, '');
  /* 1.2.3.4:5678 → 1.2.3.4（IPv6 的冒号不动：里面会有多段） */
  if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(s)) s = s.replace(/:\d+$/, '');
  if (!/^[0-9a-fA-F:.]{3,45}$/.test(s)) return '';
  return s;
}

/* 从 XFF 里取"我们的代理追加的那一段"：从右往左数 hops 段 */
function pickForwarded(value, hops) {
  const parts = String(value || '').split(',').map(function (s) { return normalize(s); }).filter(Boolean);
  if (!parts.length) return '';
  /* 段数比声明的跳数还少，说明这条链不可信（可能是伪造的短链）→ 不认 */
  if (parts.length < hops) return '';
  return parts[parts.length - hops];
}

/* TRUST_PROXY 没开，但请求里确实带着代理头 —— 说明前面很可能有 Nginx / Cloudflare。
   这时候所有人都会被算成同一个 IP：联系表单全站每小时只剩 5 次，后台 15 分钟只能试 8 次密码。
   只在第一次出现时告警一次，避免刷日志。 */
let warnedUntrustedProxy = false;

function clientIp(req) {
  const h = req.headers;
  if (TRUST_PROXY) {
    if (TRUST_PROXY_HEADER === 'cf') {
      const cf = normalize(first(h['cf-connecting-ip']));
      if (cf) return cf;
    } else if (TRUST_PROXY_HEADER === 'real') {
      const real = normalize(first(h['x-real-ip']));
      if (real) return real;
    } else {
      const xff = pickForwarded(h['x-forwarded-for'], TRUST_PROXY_HOPS);
      if (xff) return xff;
    }
  } else if (!warnedUntrustedProxy) {
    if (h['x-forwarded-for'] || h['x-real-ip'] || h['cf-connecting-ip']) {
      warnedUntrustedProxy = true;
      console.warn('⚠ 收到代理头（X-Forwarded-For / X-Real-IP / CF-Connecting-IP）但未设置 TRUST_PROXY=1：\n' +
        '   现在所有请求会被当成同一个 IP，限频会对全站生效（联系表单 5 次/小时、后台 8 次/15 分钟）。\n' +
        '   跑在反向代理后面就必须设 TRUST_PROXY=1；直接暴露公网则保持不设（否则 IP 可被伪造）。');
    }
  }
  return normalize(req.socket.remoteAddress) || 'unknown';
}

module.exports = { clientIp, TRUST_PROXY, TRUST_PROXY_HOPS, TRUST_PROXY_HEADER };
