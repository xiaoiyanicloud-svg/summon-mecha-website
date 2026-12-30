import fs from 'node:fs';
import path from 'node:path';
import source from '../server/legacy-source.js';

try {
  const root = path.resolve(process.argv[2] || '');
  if (process.argv.length !== 3 || fs.realpathSync(root) !== root || !fs.statSync(root).isDirectory()
      || fs.existsSync(path.join(root, 'leads.jsonl')) || fs.existsSync(path.join(root, 'admin.json'))) throw new Error();
  const input = path.join(root, 'snapshot.json');
  if (fs.realpathSync(input) !== input || !fs.statSync(input).isFile() || fs.statSync(input).size > 33554432) throw new Error();
  const { manifest, retained } = source.project(JSON.parse(fs.readFileSync(input, 'utf8')));
  const body = JSON.stringify(manifest);
  if (Buffer.byteLength(body) > 16777216 || manifest.records.length > 5000) throw new Error();
  const out = fs.mkdtempSync(path.join(root, 'projection-'));
  fs.writeFileSync(path.join(out, 'source-only.json'), JSON.stringify(retained), { flag: 'wx', mode: 0o600 });
  fs.writeFileSync(path.join(out, 'regional.json'), body, { flag: 'wx', mode: 0o600 });
  console.log(JSON.stringify({ directory: path.basename(out), batch: manifest.batch_ref, digest: source.digest(body),
    effective: manifest.source_count, quarantine: manifest.quarantined_count, tombstones: manifest.tombstones, malformed: manifest.malformed }));
} catch {
  console.error('SYNTHETIC_PROJECTION_REFUSED');
  process.exitCode = 1;
}
