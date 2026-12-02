'use strict';

/* JSON 落盘格式的唯一实现：store.writeJson、import-tx stage、后台字节校验
   必须共用同一个 pretty 序列化，避免“校验 compact、落盘 pretty”的边界漂移。 */
function jsonText(obj) {
  return JSON.stringify(obj, null, 2);
}

function jsonBytes(obj) {
  return Buffer.byteLength(jsonText(obj), 'utf8');
}

module.exports = { jsonText, jsonBytes };
