'use strict';

/* 规则 result 的唯一结构校验。后台保存、备份导入、运行时读取共用，
   防止手工改 rules.json 时出现“只匹配成功、响应却缺字段”的半坏结果。 */
const { MAX_RESULT_TEXT_CHARS } = require('./rule-limits');

const FIELDS = ['robot', 'scene', 'deploy', 'delivery'];
const LANGS = ['zh', 'en', 'ja'];

function resultError(result) {
  if (!result || typeof result !== 'object' || Array.isArray(result)) {
    return 'result 必须是 {zh,en,ja} 三语对象';
  }
  for (const k of FIELDS) {
    const v = result[k];
    if (!v || typeof v !== 'object' || Array.isArray(v)) {
      return 'result.' + k + ' 必须是 {zh,en,ja} 三语文本';
    }
    for (const lg of LANGS) {
      if (typeof v[lg] !== 'string' || !v[lg].trim()) {
        return 'result.' + k + '.' + lg + ' 不能为空';
      }
      if (v[lg].length > MAX_RESULT_TEXT_CHARS) {
        return 'result.' + k + '.' + lg + ' 超过 ' + MAX_RESULT_TEXT_CHARS + ' 字符';
      }
    }
  }
  return null;
}

module.exports = { resultError, FIELDS, LANGS };
