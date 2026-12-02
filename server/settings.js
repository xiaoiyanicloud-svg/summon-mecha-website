'use strict';

/* settings.json 的唯一读写契约。
   它是“通用扩展位”，但不是无边界：后台 PUT、导入恢复、公开 GET 必须
   共用同一个 256KB（pretty 落盘字节）上限，避免导入写成超大文件后
   每次 GET 都整份读进内存。 */
const fs = require('fs');
const path = require('path');
const store = require('./store');
const jsonUtil = require('./json-util');

const MAX_SETTINGS_BYTES = 256 * 1024;
const BODY_MAX_BYTES = MAX_SETTINGS_BYTES + 64 * 1024;
const FILE = path.join(store.DATA_DIR, 'settings.json');

function fail(message, code) {
  const e = new Error(message);
  e.code = code;
  return e;
}

function validate(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return 'settings 必须是对象';
  if (jsonUtil.jsonBytes(value) > MAX_SETTINGS_BYTES) return 'settings 超过 256KB';
  return null;
}

function read() {
  let st;
  try { st = fs.statSync(FILE); }
  catch (e) {
    if (e.code === 'ENOENT') return {};
    throw fail('settings.json 读取失败：' + e.message, 'SETTINGS_IO');
  }
  if (st.size > MAX_SETTINGS_BYTES) {
    throw fail('settings.json 超过 ' + Math.round(MAX_SETTINGS_BYTES / 1024) + 'KB', 'SETTINGS_TOO_LARGE');
  }
  let text;
  try { text = fs.readFileSync(FILE, 'utf8'); }
  catch (e) { throw fail('settings.json 读取失败：' + e.message, 'SETTINGS_IO'); }
  let data;
  try { data = JSON.parse(text); }
  catch (e) { throw fail('settings.json JSON 损坏：' + e.message, 'SETTINGS_BAD_JSON'); }
  const bad = validate(data);
  if (bad) throw fail('settings.json 无效：' + bad, 'SETTINGS_INVALID');
  return data;
}

function save(value) {
  const bad = validate(value);
  if (bad) throw fail('settings.json 无效：' + bad, 'SETTINGS_INVALID');
  store.writeJson('settings.json', value);
}

module.exports = { MAX_SETTINGS_BYTES, BODY_MAX_BYTES, FILE, validate, read, save };
