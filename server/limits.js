/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/limits.js
   进程内限频：单桶 + 双桶（每 IP + 全局）
   ─────────────────────────────────────────────────────────────
   为什么要有"全局"这一桶：只按 IP 限频时，攻击者换 IP 就等于没有限频
   （住宅代理池、IPv6 /64 随便换、伪造 XFF）。但全局桶本身是一个可用性赌注：
   谁都能把它打满，从而把正常用户一起关在门外。
   所以策略是：全局桶阈值设在正常峰值的数倍，且**本机回环地址豁免全局桶** ——
   真被锁了，管理员从服务器本机 / SSH 隧道仍能进后台。
   ═══════════════════════════════════════════════════════════ */
'use strict';

const buckets = new Map();

function hit(key, max, windowMs) {
  const now = Date.now();
  const arr = (buckets.get(key) || []).filter(function (t) { return now - t < windowMs; });
  if (arr.length >= max) { buckets.set(key, arr); return false; }
  arr.push(now);
  buckets.set(key, arr);
  /* 防 Map 膨胀：按插入顺序淘汰最旧的一批。
     原实现是 buckets.clear() —— 攻击者只要刷够 1 万个不同 key 就能让全站限频瞬间归零。 */
  if (buckets.size > 10000) {
    const it = buckets.keys();
    for (let i = 0; i < 2000; i++) {
      const k = it.next();
      if (k.done) break;
      buckets.delete(k.value);
    }
  }
  return true;
}

/* 限频桶的 IP 归一：IPv4 原样；IPv6 截到 /64。
   一个 /64 里换地址是零成本的（家用宽带、VPS 默认就给一整段），
   按单个地址计桶等于给攻击者无限次重试；截到 /64 后同段共享一个桶。
   注意只用于限频键：审计/线索里的 ipHash 仍按原始地址算，保持可追溯。 */
function bucketIp(ip) {
  const s = String(ip || '').toLowerCase().replace(/^\[|\]$/g, '');
  const v4 = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(s);
  if (v4) return v4[1];
  if (s.indexOf(':') < 0) return s;
  const halves = s.split('::');
  const head = halves[0] ? halves[0].split(':') : [];
  const tail = halves.length > 1 && halves[1] ? halves[1].split(':') : [];
  const fill = Math.max(0, 8 - head.length - tail.length);
  const full = head.concat(new Array(fill).fill('0')).concat(tail);
  if (full.length !== 8 || full.some(function (h) { return !/^[0-9a-f]{1,4}$/.test(h); })) return s;
  const norm = full.map(function (h) { return h.replace(/^0+(?=.)/, '') || '0'; });
  return norm.slice(0, 4).join(':') + '::/64';
}

/* 双桶：先过每 IP，再过一个全局桶。
   返回 '' = 放行；'ip' = 该 IP 超限；'global' = 全局超限。
   globalMax <= 0 表示不设全局桶（例如本机回环豁免时由调用方控制）。 */
function pair(scope, ip, max, windowMs, globalMax, opts) {
  const exemptGlobal = !!(opts && opts.exemptGlobal);
  const key = bucketIp(ip);
  if (!hit(scope + ':ip:' + key, max, windowMs)) return 'ip';
  if (!exemptGlobal && globalMax > 0 && !hit(scope + ':all', globalMax, windowMs)) return 'global';
  return '';
}

/* 回环/本机地址：::1、127.0.0.1、::ffff:127.0.0.1 */
function isLoopback(ip) {
  const s = String(ip || '').toLowerCase().replace(/^\[|\]$/g, '').replace(/^::ffff:/, '');
  return s === '::1' || s === '127.0.0.1' || s.indexOf('127.') === 0;
}

function reset() { buckets.clear(); }

module.exports = { hit, pair, isLoopback, bucketIp, reset };
