'use strict';

/* 自定义推荐规则的正则执行器。
   只在 worker_threads 里编译/匹配，主线程用超时终止它；
   这样一条灾难性回溯的正则（ReDoS）只会卡住这个 worker，不会卡住 HTTP 事件循环。
   同一文件签名（sig）的规则只编译一次，后续消息复用 RegExp 对象。 */
const { parentPort } = require('worker_threads');

let cachedSig = '';
let cachedRules = null;

function compileAll(rules) {
  return rules.map(function (r) { return new RegExp(String(r.test), 'i'); });
}

function validateAll(rules) {
  for (let i = 0; i < rules.length; i++) {
    try {
      new RegExp(String(rules[i].test), 'i');
    } catch (e) {
      return { ok: false, index: i, error: e.message };
    }
  }
  return { ok: true };
}

parentPort.on('message', function (msg) {
  const id = msg && msg.id;
  try {
    const rules = Array.isArray(msg.rules) ? msg.rules : [];

    /* 后台保存/导入的语法校验：只编译，不执行。 */
    if (msg && msg.op === 'validate') {
      const v = validateAll(rules);
      if (!v.ok) {
        parentPort.postMessage({ id: id, ok: false, compile: true, index: v.index, error: v.error });
        return;
      }
      parentPort.postMessage({ id: id, ok: true, valid: true, total: rules.length });
      return;
    }

    let compiled;
    let cached = false;
    if (msg && msg.sig && cachedSig === msg.sig && cachedRules) {
      compiled = cachedRules;
      cached = true;
    } else {
      compiled = compileAll(rules);
      if (msg && msg.sig) {
        cachedSig = msg.sig;
        cachedRules = compiled;
      }
    }
    const need = String(msg.need || '');
    let hit = -1;
    for (let i = 0; i < compiled.length; i++) {
      if (compiled[i].test(need)) { hit = i; break; }
    }
    parentPort.postMessage({ id: id, ok: true, hit: hit, total: compiled.length, cached: cached });
  } catch (e) {
    parentPort.postMessage({ id: id, ok: false, compile: true, error: e.message });
  }
});
