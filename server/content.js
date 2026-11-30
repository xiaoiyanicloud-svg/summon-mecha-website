/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/content.js
   场景方案卡内容：后台可编辑（data/solutions.json 覆盖），
   未配置时回落 solutions-default.json（与官网静态版一致）
   ═══════════════════════════════════════════════════════════ */
'use strict';

const path = require('path');
const store = require('./store');

const DEFAULT_FILE = path.join(__dirname, 'solutions-default.json');

function getSolutions() {
  const custom = store.readJson('solutions.json', null);
  if (Array.isArray(custom) && custom.length) return custom;
  try { return JSON.parse(fsRead(DEFAULT_FILE)); } catch (e) { return []; }
}

/* 避免顶层 require('fs') 与 store 命名冲突的极薄封装 */
const fsMod = require('fs');
function fsRead(f) { return fsMod.readFileSync(f, 'utf8'); }

function saveSolutions(list) {
  store.writeJson('solutions.json', list);
}

/* 校验：三语字段齐全，art 为合法 class 片段，img 为站内相对路径或空 */
const ART_RE = /^[a-z-]{1,32}$/;
const IMG_RE = /^(assets\/[\w./-]+\.(jpg|jpeg|png|webp))?$/;

function validateSolutions(list) {
  if (!Array.isArray(list)) return '必须是一个数组';
  if (list.length > 40) return '最多 40 张卡片';
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (!c || typeof c !== 'object') return '第 ' + (i + 1) + ' 项格式不对';
    for (const f of ['tag', 'name', 'desc']) {
      const v = c[f];
      if (!v || typeof v !== 'object') return '第 ' + (i + 1) + ' 张卡缺少 ' + f;
      for (const lg of ['zh', 'en', 'ja']) {
        if (typeof v[lg] !== 'string' || !v[lg].trim()) {
          return '第 ' + (i + 1) + ' 张卡（' + (c.name && c.name.zh || '?') + '）的 ' + f + '.' + lg + ' 为空';
        }
        if (v[lg].length > 200) return '第 ' + (i + 1) + ' 张卡的 ' + f + '.' + lg + ' 过长（≤200 字）';
      }
    }
    if (!ART_RE.test(String(c.art || ''))) return '第 ' + (i + 1) + ' 张卡的视觉样式 art 不合法';
    if (!IMG_RE.test(String(c.img || ''))) return '第 ' + (i + 1) + ' 张卡的图片路径不合法（站内相对路径）';
    if (c.type && ['rent','sale','custom'].indexOf(c.type) < 0) return '第 ' + (i + 1) + ' 张卡 type 必须是 rent / sale / custom';
    if (c.robot !== undefined && typeof c.robot !== 'boolean') return '第 ' + (i + 1) + ' 张卡 robot 必须是 true/false';
  }
  return null;
}

module.exports = { getSolutions, saveSolutions, validateSolutions };
