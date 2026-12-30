import fs from 'node:fs';
import path from 'node:path';
import config from '../server/config.js';
import control from '../server/legacy-control.js';
import instance from '../server/instance.js';

let lock;
try {
  const [, , command, approved] = process.argv;
  control.isolation();
  if (process.argv.length !== 4 || !path.isAbsolute(command)
      || fs.existsSync(path.join(config.DATA_DIR, '.instance.lock'))) throw new Error();
  lock = instance.acquire(config.DATA_DIR);
  console.log(JSON.stringify(control.register(command, approved, lock)));
} catch {
  console.error('LEGACY_HANDOVER_REFUSED');
  process.exitCode = 1;
} finally {
  if (lock) instance.release(lock);
}
