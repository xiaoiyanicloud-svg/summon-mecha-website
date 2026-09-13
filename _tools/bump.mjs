#!/usr/bin/env node
/* bump.mjs — 一键升级 index.html 里所有 CSS/JS 版本参数（防缓存）
   用法：node _tools/bump.mjs  → 版本号设为当前时间戳（YYYYMMDDHHMM） */
import fs from 'node:fs';

const v = new Date().toISOString().replace(/[^0-9]/g, '').slice(0, 12);
let h = fs.readFileSync('index.html', 'utf8');
let n = 0;
h = h.replace(/([.](?:css|js))[?]v=[a-zA-Z0-9]+/g, function (m, ext) {
  n++;
  return ext + '?v=' + v;
});
fs.writeFileSync('index.html', h);
console.log('bumped ' + n + ' refs -> ?v=' + v);
