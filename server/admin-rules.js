/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/admin-rules.js
   后台规则保存/导入校验：结构/长度在主线程，正则语法交给 rule-worker。
   与公开推荐路径共用同一隔离器，避免主线程编译不可信正则。
   ═══════════════════════════════════════════════════════════ */
'use strict';

const jsonUtil = require('./json-util');
const recommend = require('./recommend');
const RULE_LIMITS = require('./rule-limits');
const ruleSchema = require('./rule-schema');

function validateRulesShape(rules) {
  if (!Array.isArray(rules)) return '必须是一个数组';
  if (rules.length > RULE_LIMITS.MAX_RULES) return '规则条数超过 ' + RULE_LIMITS.MAX_RULES;
  let serialized;
  try { serialized = jsonUtil.jsonText(rules); } catch (e) { return '规则无法序列化'; }
  if (Buffer.byteLength(serialized, 'utf8') > RULE_LIMITS.MAX_RULES_BYTES) {
    return '规则文件超过 ' + Math.round(RULE_LIMITS.MAX_RULES_BYTES / 1024) + 'KB';
  }
  for (let i = 0; i < rules.length; i++) {
    const r = rules[i];
    if (!r || typeof r.test !== 'string') return '第 ' + (i + 1) + ' 条缺少 test（正则字符串）';
    if (!r.test.trim()) return '第 ' + (i + 1) + ' 条 test 不能为空（空正则匹配所有需求）';
    if (r.test.length > RULE_LIMITS.MAX_TEST_CHARS) return '第 ' + (i + 1) + ' 条 test 超过 ' + RULE_LIMITS.MAX_TEST_CHARS + ' 字符';
    if (!r.result) return '第 ' + (i + 1) + ' 条缺少 result';
    const resultErr = ruleSchema.resultError(r.result);
    if (resultErr) return '第 ' + (i + 1) + ' 条 ' + resultErr;
  }
  return null;
}

async function validateRules(rules) {
  const shapeErr = validateRulesShape(rules);
  if (shapeErr) return shapeErr;
  if (!rules.length) return null;
  const compiled = await recommend.compileRules(rules);
  if (!compiled.ok) {
    if (compiled.timeout) return '规则编译超过 500ms';
    return '第 ' + ((compiled.index || 0) + 1) + ' 条 test 不是合法正则：' + compiled.error;
  }
  return null;
}

module.exports = {
  validateRulesShape: validateRulesShape,
  validateRules: validateRules,
};
