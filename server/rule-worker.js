'use strict';

/* 自定义推荐规则的正则执行器。
   只在 worker_threads 里编译/匹配，主线程用超时终止它；
   这样一条灾难性回溯的正则（ReDoS）只会卡住这个 worker，不会卡住 HTTP 事件循环。 */
const { parentPort } = require('worker_threads');

parentPort.on('message', function (msg) {
  const id = msg && msg.id;
  try {
    const rules = Array.isArray(msg.rules) ? msg.rules : [];
    let compiled;
    try {
      compiled = rules.map(function (r) { return new RegExp(String(r.test), 'i'); });
    } catch (e) {
      parentPort.postMessage({ id: id, ok: false, compile: true, error: e.message });
      return;
    }
    const need = String(msg.need || '');
    let hit = -1;
    for (let i = 0; i < compiled.length; i++) {
      if (compiled[i].test(need)) { hit = i; break; }
    }
    parentPort.postMessage({ id: id, ok: true, hit: hit, total: compiled.length });
  } catch (e) {
    parentPort.postMessage({ id: id, ok: false, error: e.message });
  }
});
