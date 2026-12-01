/* 归档列表演练：真实体积的 archive/ 下，后台列表的延迟、内存与降级行为。
   用法：node _tools/archive-drill.mjs --mb 30 --hot 2000 [--threshold 4194304]
   产出：stdout 一行 JSON + %TEMP%/drill-<mb>MB.json
   结论见 DRILL-2026-12-01-archive.md。 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MB = 1024 * 1024;
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? Number(process.argv[i + 1]) : d; };
const archiveMB = arg('mb', 30);
const hotN = arg('hot', 2000);
const ti = process.argv.indexOf('--threshold');
const threshold = ti > 0 ? process.argv[ti + 1] : '';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sm-drill-'));
fs.mkdirSync(path.join(dir, 'archive'), { recursive: true });

function line(i, tag) {
  return JSON.stringify({
    id: 'LD-' + tag + '-' + String(i).padStart(7, '0'),
    receivedAt: new Date(Date.UTC(2026, 0, 1) + i * 1000).toISOString(),
    name: '客户' + String(i).padStart(7, '0'),
    email: 'u' + i + '@example.com',
    company: '示例公司' + (i % 97),
    message: '这是用于归档列表演练的合成线索，内容长度接近真实询盘，约两百字节上下，包含机型与预算描述。',
    status: i % 3 === 0 ? 'new' : 'contacted',
    lang: 'zh',
  }) + '\n';
}

let written = 0, i = 0, bytes = 0;
const target = archiveMB * MB;
const fd = fs.openSync(path.join(dir, 'archive', 'leads-2026-01-01T00-00-00.jsonl'), 'w');
while (bytes < target) { const s = line(i++, 'A'); fs.writeSync(fd, s); bytes += Buffer.byteLength(s); written++; }
fs.closeSync(fd);

let hotBytes = '';
for (let k = 0; k < hotN; k++) hotBytes += line(k, 'H');
fs.writeFileSync(path.join(dir, 'leads.jsonl'), hotBytes);

const port = await new Promise((res) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
const env = { ...process.env, PORT: String(port), DATA_DIR: dir, ADMIN_PASSWORD: 'x', LEADS_FSYNC: '0' };
if (threshold) env.ADMIN_ARCHIVE_INLINE_MAX = threshold;
const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], { cwd: ROOT, env, stdio: 'ignore' });
const base = 'http://127.0.0.1:' + port;

for (let t = 0; t < 120; t++) { try { if ((await fetch(base + '/api/health')).ok) break; } catch (e) {} await new Promise((r) => setTimeout(r, 150)); }

const health0 = await (await fetch(base + '/api/health')).json();
const lg = await fetch(base + '/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'x' }) });
const cookie = (lg.headers.get('set-cookie') || '').split(';')[0];

const times = [];
let last = null;
for (let n = 0; n < 6; n++) {
  const t0 = performance.now();
  last = await (await fetch(base + '/api/admin/leads', { headers: { cookie } })).json();
  times.push(Math.round(performance.now() - t0));
}

/* 列表请求进行时，公开 health 是否被拖住（同步解析会阻塞事件循环） */
const gaps = [];
let stop = false;
(async () => { while (!stop) { const t0 = performance.now(); await (await fetch(base + '/api/health')).json(); gaps.push(performance.now() - t0); await new Promise((r) => setTimeout(r, 10)); } })();
const t0 = performance.now();
await (await fetch(base + '/api/admin/leads?q=' + encodeURIComponent('客户0000100'), { headers: { cookie } })).json();
const qms = Math.round(performance.now() - t0);
stop = true;
await new Promise((r) => setTimeout(r, 100));

const health1 = await (await fetch(base + '/api/health')).json();
const out = {
  archiveMB, archiveLines: written, hotLines: hotN, threshold: threshold || '(default)',
  listMs: times, listP50: times.slice().sort((a, b) => a - b)[Math.floor(times.length / 2)],
  searchMs: qms,
  total: last && last.total, archivedIncluded: last && last.archivedIncluded,
  archived: last && last.archived, archivedBytes: last && last.archivedBytes,
  rssBefore: health0.memory, rssAfter: health1.memory,
  healthDuringListMax: Math.round(Math.max(...gaps)), healthSamples: gaps.length,
};
console.log(JSON.stringify(out));
fs.writeFileSync(path.join(os.tmpdir(), 'drill-' + archiveMB + 'MB.json'), JSON.stringify(out, null, 2));
child.kill();
