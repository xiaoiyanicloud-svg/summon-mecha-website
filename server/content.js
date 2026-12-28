/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/content.js
   场景方案卡内容：后台可编辑（data/solutions.json 覆盖），
   未配置时回落 solutions-default.json（与官网静态版一致）
   ═══════════════════════════════════════════════════════════ */
'use strict';

const path = require('path');
const crypto = require('crypto');
const store = require('./store');

const DEFAULT_FILE = path.join(__dirname, 'solutions-default.json');

function getSolutions() {
  const custom = store.readJson('solutions.json', null);
  // Some installations saved an unchanged copy of the original 11 cards.
  // Only that exact snapshot follows the new defaults. Keep edits and order intact.
  if (Array.isArray(custom) && custom.length) {
    const legacyDefault = '7eefe511dcaa3a42c5d2f1a8d19a1cc913f35204eb53481089374aa5e2841faa';
    if (custom.length !== 11 || crypto.createHash('sha256').update(JSON.stringify(custom)).digest('hex') !== legacyDefault) {
      return custom;
    }
  }
  try { return JSON.parse(fsRead(DEFAULT_FILE)); } catch (e) { return []; }
}

/* 避免顶层 require('fs') 与 store 命名冲突的极薄封装 */
const fsMod = require('fs');
function fsRead(f) { return fsMod.readFileSync(f, 'utf8'); }

// 用可见配置生成版本号，避免多个管理页面同时编辑时静默覆盖。
function version(list) {
  return crypto.createHash('sha256').update(JSON.stringify(list)).digest('hex');
}
function staleVersion(body) {
  return body.version !== undefined && body.version !== version(getSolutions());
}

function saveSolutions(list) {
  store.writeJson('solutions.json', list);
}

/* 校验：三语字段齐全，art 为合法 class 片段，img 为站内相对路径或空 */
const ART_RE = /^[a-z-]{1,32}$/;
const IMG_RE = /^assets\/(?:[\w-][\w.-]*\/)*[\w-][\w.-]*\.(?:jpe?g|png|webp)$/;

const flows = ['rent', 'buy', 'skills', 'develop', 'parts', 'support', 'events', 'enterprise',
  'education', 'cleaning', 'retail', 'warehouse', 'hospitality', 'restaurant', 'automation', 'healthcare', 'other'];
const actions = ['ask', 'check', 'plan', 'lab', 'device'];

function validateSolutions(list, { checkImages = false } = {}) {
  const ids = new Set();
  if (!Array.isArray(list)) return '必须是一个数组';
  if (list.length > 40) return '最多 40 张卡片';
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (!c || typeof c !== 'object') return '第 ' + (i + 1) + ' 项格式不对';
    const label = '第 ' + (i + 1) + ' 张卡';
    if (c.id !== undefined) {
      if (typeof c.id !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,63}$/i.test(c.id)) return label + ' ID 不合法';
      if (ids.has(c.id)) return label + ' ID 重复';
      ids.add(c.id);
    }
    if (c.market !== undefined && !['all', 'US', 'global', 'hidden'].includes(c.market)) return label + ' 地区不合法';
    if (c.usRank !== undefined && (!Number.isInteger(c.usRank) || c.usRank < 1 || c.usRank > 99)) return label + ' 美国排序需为 1–99';
    if (c.flow !== undefined && !flows.includes(c.flow)) return label + ' 咨询流程不存在';
    if (c.action !== undefined && !actions.includes(c.action)) return label + ' 按钮不合法';
    if (c.assessment !== undefined && typeof c.assessment !== 'boolean') return label + ' 评估模式不合法';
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
    if (c.img !== undefined && c.img !== '' && (typeof c.img !== 'string' || c.img.length > 512 || !IMG_RE.test(c.img))) {
      return label + '的图片路径不合法（站内相对路径）';
    }
    // 发布与回滚时检查当前站点资源。离线备份校验不依赖目标机器的图库。
    if (checkImages && c.img) {
      const image = path.join(__dirname, '..', c.img);
      if (!fsMod.statSync(image, { throwIfNoEntry: false })?.isFile()) return label + '的图片不存在，请选择站内图片或留空';
    }
    if (c.alt !== undefined) {
      if (!c.alt || typeof c.alt !== 'object' || Array.isArray(c.alt)) return label + '的图片说明格式不正确';
      for (const [lg, text] of Object.entries(c.alt)) {
        if (!['zh','en','ja'].includes(lg) || typeof text !== 'string' || text.length > 160) {
          return label + '的图片说明应为中英日文，每种最多 160 字';
        }
      }
    }
    if (c.type && ['rent','sale','custom'].indexOf(c.type) < 0) return '第 ' + (i + 1) + ' 张卡 type 必须是 rent / sale / custom';
    if (c.robot !== undefined && typeof c.robot !== 'boolean') return '第 ' + (i + 1) + ' 张卡 robot 必须是 true/false';
    if (c.models !== undefined) {
      if (!Array.isArray(c.models)) return label + ' 关联机型 models 必须是数组';
      if (c.models.length > 12) return label + ' 关联机型最多 12 个';
      for (let m = 0; m < c.models.length; m++) {
        if (typeof c.models[m] !== 'string' || !c.models[m].trim()) return label + ' 关联机型含空值';
        if (c.models[m].length > 80) return label + ' 关联机型名称过长（≤80 字）';
      }
    }
    if (c.specs !== undefined) {
      if (typeof c.specs === 'string') {
        if (c.specs.length > 120) return label + ' specs 过长（≤120 字）';
      } else if (c.specs && typeof c.specs === 'object' && !Array.isArray(c.specs)) {
        for (const lg of ['zh', 'en', 'ja']) {
          if (c.specs[lg] !== undefined && (typeof c.specs[lg] !== 'string' || c.specs[lg].length > 120)) {
            return label + ' specs.' + lg + ' 不合法或过长（≤120 字）';
          }
        }
      } else {
        return label + ' specs 格式不合法';
      }
    }
  }
  return null;
}

module.exports = { getSolutions, saveSolutions, validateSolutions, version, staleVersion };
