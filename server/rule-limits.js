'use strict';

/* rules.json 的硬边界：后台保存和运行时读取共用，避免两边漂移。
   这些是防失控的保护值，不是对真实业务分布的统计结论：
   - 50 条规则是内置 4 条的 12.5 倍；
   - 单条 test 500 字符足够写关键词并集，但能挡住超大正则；
   - 单条 result 字段 2000 字符足够展示，12 个字段仍可被总文件 256KB 限制；
   - 256KB 能容纳 50 条 × 500 字符 test 加三语结果，远超当前用例。 */
module.exports = {
  MAX_RULES_BYTES: 256 * 1024,
  MAX_RULES: 50,
  MAX_TEST_CHARS: 500,
  MAX_RESULT_TEXT_CHARS: 2000,
};
