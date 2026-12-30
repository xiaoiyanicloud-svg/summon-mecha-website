/* C07：同一份业务样本经过真实 runTurn。复用原有断言，不使用外部服务。 */
import { compareTurns, readComparison } from './pc-advisor-contract.mjs';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-advisor-replay-'));
Object.assign(process.env, { DATA_DIR: dir, MAIN_AI_URL: '', MAIN_AI_TOKEN: '', LLM_API_KEY: '',
  NOTIFY_WEBHOOK_URL: '', RECOMMEND_PROVIDER: 'local' });
const { CASES, runGuardrailChecks } = require('../server/advisor/eval');
const { runTurn } = require('../server/advisor');
const previous = new Map([['E3', 'E1'], ['A3', 'A1'], ['S3', 'S1'], ['L3', 'L1']]);
const free = new Set(['E2', 'A1', 'S2', 'L2']);
const replayed = [];
const fixedData = { catalog: [], knowledge: { version: 'empty-fixture' }, forceLocal: true };
try {
  const comparison = process.argv.includes('--compare-pc') ? await readComparison(CASES.length) : null;
  for (const lang of ['zh', 'en', 'ja']) {
    const results = new Map();
    for (const scenario of CASES) {
      const earlier = previous.get(scenario.id);
      const entry = earlier ? 'follow-up' : (free.has(scenario.id) ? 'free' : 'directory');
      try {
        let prev = earlier && results.get(earlier);
        if (earlier && !prev) throw Error('缺上轮回放');
        if (scenario.id === 'S3') {
          prev = await runTurn({ lang, market: 'US', flow: scenario.flow, revision: prev.revision + 1,
            facts: prev.confirmed, answer: { field: 'firmware', value: 'v1.2' } }, fixedData);
        }
        const revision = prev ? prev.revision + 1 : 0;
        const response = await runTurn({ lang, market: 'US', flow: entry === 'free' ? undefined : scenario.flow,
          revision, facts: prev?.confirmed || {}, skipped: prev?.skipped || [], utterance: scenario[lang] }, fixedData);
        const adapted = { st: response, q: response, plan: response };
        const ok = scenario.check(adapted) && response.flow === scenario.flow &&
          response.revision === revision && response.mode === 'local' && response.nextQuestions.length <= 2;
        if (comparison) compareTurns(comparison, scenario, lang, response);
        replayed.push(ok);
        results.set(scenario.id, response);
        console.log([scenario.id, lang, entry, ok ? 'PASS' : 'FAIL',
          ok ? response.stage + ' / ' + response.missing.join(',') : '业务断言或场景、修订号不符'].join('  '));
      } catch (error) {
        console.log([scenario.id, lang, entry, 'FAIL', error.message].join('  '));
        replayed.push(false);
      }
    }
  }
  const guards = runGuardrailChecks();
  const guardCount = guards.filter(g => g.ok).length;
  const success = replayed.filter(Boolean).length;
  console.log('真实咨询回放 ' + success + '/' + replayed.length + ' · 模型防护 ' + guardCount + '/' + guards.length);
  if (replayed.length !== 72 || success !== 72 || guards.length !== 8 || guardCount !== 8) process.exitCode = 1;
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
