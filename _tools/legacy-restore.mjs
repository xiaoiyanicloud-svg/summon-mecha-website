import fs from 'node:fs';
import path from 'node:path';
import config from '../server/config.js';
import control from '../server/legacy-control.js';
import instance from '../server/instance.js';
import continuity from '../server/legacy-continuity.js';

let lock;
try {
  const [, , source, approval] = process.argv;
  control.isolation();
  if (process.argv.length !== 4 || !path.isAbsolute(source) || !continuity.preflight()
      || fs.existsSync(path.join(config.DATA_DIR, '.instance.lock'))) throw new Error();
  lock = instance.acquire(config.DATA_DIR);
  continuity.attach(lock);
  console.log(JSON.stringify(await continuity.stage(source, approval)));
} catch {
  console.error('ISOLATED_RECOVERY_REFUSED');
  process.exitCode = 1;
} finally {
  if (lock) instance.release(lock);
}
