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

/* 双桶：先过每 IP，再过一个全局桶。
   返回 '' = 放行；'ip' = 该 IP 超限；'global' = 全局超限。
   globalMax <= 0 表示不设全局桶（例如本机回环豁免时由调用方控制）。 */
function pair(scope, ip, max, windowMs, globalMax, opts) {
  const exemptGlobal = !!(opts && opts.exemptGlobal);
  if (!hit(scope + ':ip:' + ip, max, windowMs)) return 'ip';
  if (!exemptGlobal && globalMax > 0 && !hit(scope + ':all', globalMax, windowMs)) return 'global';
  return '';
}

/* 回环/本机地址：::1、127.0.0.1、::ffff:127.0.0.1 */
function isLoopback(ip) {
  const s = String(ip || '').toLowerCase().replace(/^\[|\]$/g, '').replace(/^::ffff:/, '');
  return s === '::1' || s === '127.0.0.1' || s.indexOf('127.') === 0;
}

function reset() { buckets.clear(); }

module.exports = { hit, pair, isLoopback, reset };
