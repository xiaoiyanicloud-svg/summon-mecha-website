import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const groups = [
  ['advisor-gate.mjs'],
  ['project-payload-gate.mjs'],
  ['advisor-replay.mjs'],
  ['advisor-knowledge-gate.mjs'],
  ['advisor-model-gate.mjs'],
  ['advisor-metrics-gate.mjs'],
  ['advisor-release-gate.mjs'],
  ['admin-browser.mjs', '--operations-only'],
  ['admin-browser.mjs', '--model-only'],
  ['admin-browser.mjs', '--followup-only'],
  ['admin-browser.mjs', '--metrics-only'],
  ['admin-browser.mjs', '--conversion-only'],
  ['admin-browser.mjs', '--entries-only'],
];

if (process.env.PC_ADVISOR_AUDIT === 'isolated') groups.find(group => group[0] === 'advisor-replay.mjs').push('--compare-pc');

for (const [tool, ...args] of groups) {
  if (tool === 'admin-browser.mjs' && process.env.CI === 'true') args.push('--require-browser');
  console.log('\n小召专项 ' + [tool, ...args].join(' '));
  const result = spawnSync(process.execPath, [path.join(root, '_tools', tool), ...args], { cwd: root, stdio: 'inherit' });
  if (result.error || result.status !== 0) {
    console.error('✗ 小召专项失败 ' + tool + ' ' + (result.error?.message || result.signal || result.status));
    process.exit(result.status || 1);
  }
}
