/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/store/durable.js
   落盘原语：追加/原子替换/文件与目录 fsync。
   工厂接收 fsync 开关：同进程多个 store 实例（测试）各自按自己的配置运行。
   ═══════════════════════════════════════════════════════════ */
'use strict';

const fs = require('fs');
const path = require('path');

function createDurable(fsyncEnabled) {
  const FSYNC = !!fsyncEnabled;

  function fsyncFile(file) {
    const fd = fs.openSync(file, 'r+');
    try { fs.fdatasyncSync(fd); } finally { fs.closeSync(fd); }
  }

  /* Windows 不支持对目录 fsync（open 'r' 直接 EPERM），这类平台只能靠文件系统日志；
     失败一律吞掉，绝不因为"目录同步不了"影响主流程。 */
  function fsyncDir(dir) {
    if (process.platform === 'win32') return;
    let fd;
    try { fd = fs.openSync(dir, 'r'); fs.fsyncSync(fd); }
    catch (e) { /* 平台/权限不支持 */ }
    finally { if (fd !== undefined) { try { fs.closeSync(fd); } catch (e) { /* noop */ } } }
  }

  /* 追加一行并落盘。write 可能短写，必须循环到写完。 */
  function appendDurable(file, line) {
    const buf = Buffer.from(line, 'utf8');
    const fd = fs.openSync(file, 'a');
    try {
      let off = 0;
      while (off < buf.length) off += fs.writeSync(fd, buf, off, buf.length - off);
      if (FSYNC) fs.fdatasyncSync(fd);
    } finally { fs.closeSync(fd); }
  }

  /* tmp + fsync + rename + 目录 fsync：原子替换，且"替换"本身也是耐久的 */
  function writeFileDurable(file, data) {
    const tmp = file + '.tmp';
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(String(data), 'utf8');
    const fd = fs.openSync(tmp, 'w');
    try {
      let off = 0;
      while (off < buf.length) off += fs.writeSync(fd, buf, off, buf.length - off);
      if (FSYNC) fs.fdatasyncSync(fd);
    } finally { fs.closeSync(fd); }
    fs.renameSync(tmp, file);
    fsyncDir(path.dirname(file));
  }

  return { fsyncFile, fsyncDir, appendDurable, writeFileDurable, fsyncEnabled: FSYNC };
}

module.exports = { createDurable };
