/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/advisor/planner.js
   P3 确定性核验规划器与安全护栏（零幻觉 / 零私密字段外泄）。
   决策顺序：
     1. 精确检索生效商品目录（尊重隐藏与 overrides，不截断 1000 条）；
     2. 自有设备 / 纯服务绝不追加设备租金或强制采购；
     3. 核验技能证据（sdkAccess=none 阻断承诺；hardwareTest=unavailable 标未验证）；
     4. 核验地区覆盖与档期（急单/模糊日期无档期证据绝不保证到场）；
     5. 整数最小单位计算参考小计（严格区分客户预算与最终人工报价）。
   ═══════════════════════════════════════════════════════════ */
'use strict';

const { matchEvidence } = require('./evidence');
function lookupCatalogModel(catalog, modelName) {
  const normalized = value => typeof value === 'string' ? value.trim().toLowerCase() : '';
  const target = normalized(modelName);
  if (!target || !Array.isArray(catalog)) return { product: null, ambiguous: false };
  let best = [];
  let bestRank = -1;
  for (let i = 0; i < catalog.length; i++) {
    const p = catalog[i];
    if (!p || typeof p !== 'object' || !normalized(p.id) || p.visible === false || p.isolated) continue;
    const names = p.name && typeof p.name === 'object' ? [p.name.zh, p.name.en, p.name.ja] : [p.name];
    if (p.catalogProfile) names.push(p.catalogProfile.model);
    const aliases = Array.isArray(p.aliases) ? p.aliases : [];
    const rank = [p.id, p.sku, p.sourceSkuId].some(v => normalized(v) === target) ? 1
      : names.concat(aliases).some(v => normalized(v) === target) ? 0 : -1;
    if (rank < 0 || rank < bestRank) continue;
    if (rank > bestRank) { best = []; bestRank = rank; }
    best.push(p);
  }
  return { product: best.length === 1 ? best[0] : null, ambiguous: best.length > 1 };
}

function matchCatalogModel(catalog, modelName) {
  return lookupCatalogModel(catalog, modelName).product;
}

function langPick(obj, lang) {
  return obj[lang] || obj.zh || obj.en;
}

function selectScene(scenes, flow, goal) {
  const available = (scenes || []).filter(scene => scene && scene.schema === 1 && scene.flow === flow);
  const exact = String(goal || '').trim().toLowerCase();
  if (exact) {
    const choices = available.filter(scene => (scene.tasks || []).concat(Object.values(scene.goal || {}))
      .some(task => String(task).trim().toLowerCase() === exact));
    if (choices.length === 1) return choices[0];
  }
  return available.length === 1 && !exact ? available[0] : null;
}

function formatMoney(amountMinor, currency) {
  const cur = currency || 'USD';
  const val = cur === 'JPY' ? amountMinor : (amountMinor / 100);
  return cur + ' ' + (Number.isInteger(val) ? val.toLocaleString('en-US') : val.toFixed(2));
}

function planSolution({ flow, lang, market, confirmed, catalog, knowledge, invalidated, splitProjectHint, guaranteeAsk, now }) {
  const useLang = ['zh', 'en', 'ja'].indexOf(lang) >= 0 ? lang : 'zh';
  const c = confirmed || {};
  const kb = knowledge || { skills: [], coverage: [], rates: [], schedules: [], scenes: [] };
  const trace = [];
  const pending = [];
  const options = [];
  const costItems = [];
  const verification = {
    catalogMatched: false,
    skillVerified: false,
    coverageVerified: false,
    scheduleVerified: false,
    rateVerified: false,
  };

  /* 1. 机型匹配（目录外绝不偷偷替换） */
  const match = lookupCatalogModel(catalog, c.model);
  const allowsMode = product => !product?.catalogProfile || !['rent', 'buy'].includes(c.ownership) ||
    !!product.catalogProfile.offers[c.ownership];
  const matchedProduct = allowsMode(match.product) ? match.product : null;
  const scene = selectScene(kb.scenes, flow, c.taskGoal);
  const evidence = matchEvidence({ knowledge: kb, product: matchedProduct, confirmed: c, market, flow, guaranteeAsk, now });
  if (c.model && matchedProduct) {
    verification.catalogMatched = true;
    const pName = typeof matchedProduct.name === 'string'
      ? matchedProduct.name
      : (matchedProduct.name && (matchedProduct.name[useLang] || matchedProduct.name.zh || matchedProduct.name.en)) || c.model;
    options.push({
      id: matchedProduct.id || matchedProduct.sku || c.model,
      label: pName,
      kind: c.ownership === 'owned' ? 'customer_hardware' : (c.ownership || 'candidate'),
      verified: true,
    });
    trace.push({ step: 'planner.catalog', status: 'matched', id: matchedProduct.id });
  } else if (match.ambiguous) {
    pending.push(langPick({ zh: '有多个匹配机型，请确认具体型号或设备编号。', en: 'Multiple models match. Please confirm the model or device ID.', ja: '複数の機種が該当します。機種名または機材IDをご確認ください。' }, useLang));
  } else if (match.product) {
    pending.push(langPick({ zh: '该机型当前未列出所选租购方式，请由顾问确认。', en: 'This model is not listed for the selected rental or purchase mode. An advisor can confirm.', ja: 'この機種は選択したレンタル・購入方法に未掲載です。担当者にご確認ください。' }, useLang));
  } else if (c.model) {
    pending.push(langPick({
      zh: '型号 ' + c.model + ' 不在当前已发布目录中，需顾问核实适配性与资源',
      en: 'Model ' + c.model + ' is not in the published catalog; advisor verification required',
      ja: '機種 ' + c.model + ' は公開カタログに未登録のため、担当者の確認が必要です',
    }, useLang));
    trace.push({ step: 'planner.catalog', status: 'not_in_catalog', model: c.model });
  } else if (scene && !scene.assessmentOnly && ['rent', 'buy'].includes(c.ownership) && !c.serviceOnly) {
    const allowed = new Set(scene.candidateIds);
    const eligible = new Map((catalog || []).filter(p => p && allowed.has(p.id) &&
      p.visible !== false && !p.isolated && allowsMode(p)).map(p => [p.id, p]));
    for (const id of new Set(scene.candidateIds)) {
      const product = eligible.get(id);
      if (!product) continue;
      options.push({ id, label: typeof product.name === 'string' ? product.name : langPick(product.name || {}, useLang) || id,
        kind: 'candidate', reason: langPick(scene.goal, useLang) });
      if (options.length === 2) break;
    }
  }

  /* 2. 技能证据与开发阻断 */
  let reasonCode = 'NEEDS_CHECK';
  if (c.sdkAccess === 'none') {
    reasonCode = 'BLOCKED_SDK';
    pending.push(langPick({
      zh: '当前无官方 SDK / API 开发权限，无法承诺技能定制开发',
      en: 'No official SDK/API access confirmed; custom development cannot be committed',
      ja: '公式SDK／API権限がないため、個別開発の確約はできません',
    }, useLang));
    trace.push({ step: 'planner.skill', status: 'blocked_sdk' });
  } else if (c.hardwareTest === 'unavailable') {
    pending.push(langPick({
      zh: '暂无真机可用于联调测试，功能验证状态为“未验证”',
      en: 'No real hardware available for testing; capability remains unverified',
      ja: '実機テスト環境がないため、機能検証は「未検証」となります',
    }, useLang));
    trace.push({ step: 'planner.skill', status: 'unverified_no_hardware' });
  } else if (c.model) {
    const skillHit = evidence.skill;
    if (skillHit) {
      verification.skillVerified = true;
      reasonCode = 'VERIFIED_EVIDENCE';
      trace.push({ step: 'planner.skill', status: 'verified', id: skillHit.id, evidence: skillHit.evidence || '' });
    } else {
      pending.push(langPick({
        zh: '缺少 ' + c.model + (c.firmware ? (' (' + c.firmware + ')') : '') + ' 的已发布技能测试证据，待工程师核验',
        en: 'Missing published skill test evidence for ' + c.model + (c.firmware ? (' (' + c.firmware + ')') : ''),
        ja: c.model + (c.firmware ? (' (' + c.firmware + ')') : '') + ' の公開済み検証エビデンスが未登録です',
      }, useLang));
      trace.push({ step: 'planner.skill', status: 'missing_evidence' });
    }
  }

  /* 3. 地区覆盖与档期 */
  if (c.city) {
    const covHit = evidence.coverage;
    if (covHit) {
      verification.coverageVerified = true;
      trace.push({ step: 'planner.coverage', status: 'verified', city: c.city, id: covHit.id });
    } else {
      pending.push(langPick({
        zh: c.city + ' 地区服务覆盖待顾问确认',
        en: 'Service coverage in ' + c.city + ' requires advisor confirmation',
        ja: c.city + ' エリアの対応可否は担当者の確認が必要です',
      }, useLang));
    }

    const schedHit = evidence.schedule;
    if (schedHit && !guaranteeAsk) {
      verification.scheduleVerified = true;
      trace.push({ step: 'planner.schedule', status: 'verified', units: schedHit.availableUnits, id: schedHit.id });
    } else {
      pending.push(langPick({
        zh: guaranteeAsk
          ? ('无法自动保证 ' + (c.rawDate || '') + ' ' + c.city + ' 到场档期，需人工立即核实')
          : ((c.rawDate ? (c.rawDate + ' ') : '') + c.city + ' 可用档期与运力待确认'),
        en: guaranteeAsk
          ? ('Cannot guarantee ' + (c.rawDate || '') + ' ' + c.city + ' availability; urgent human check required')
          : ('Schedule availability for ' + c.city + (c.rawDate ? (' (' + c.rawDate + ')') : '') + ' is TBD'),
        ja: guaranteeAsk
          ? ((c.rawDate || '') + ' ' + c.city + ' の確約はできません。担当者が至急確認します')
          : (c.city + (c.rawDate ? ('（' + c.rawDate + '）') : '') + ' のスケジュールは未確認です'),
      }, useLang));
    }
  } else {
    pending.push(langPick({
      zh: '落地城市/场馆待确认',
      en: 'Target city / venue TBD',
      ja: '実施都市・会場は未確認です',
    }, useLang));
  }

  /* 4. 预算与费用项（严格区分自有/纯服务，不强加租金） */
  const isOwnedOrServiceOnly = c.ownership === 'owned' || !!c.serviceOnly;
  if (isOwnedOrServiceOnly) {
    costItems.push(langPick({ zh: '技能/脚本与内容配置（按范围评估，不计设备租金）', en: 'Skill/script setup (scoped separately, no robot rental)', ja: 'スキル・台本設定（機材レンタル料なし）' }, useLang));
    costItems.push(langPick({ zh: '联调测试与现场支持', en: 'Integration testing & on-site support', ja: '結合テスト・現地サポート' }, useLang));
  } else {
    costItems.push(langPick({ zh: '设备使用/租赁费（待人工核价）', en: 'Robot rental / hardware fee (manual quote)', ja: '機材レンタル／購入費（個別見積り）' }, useLang));
    costItems.push(langPick({ zh: '运输部署、操作员与差旅', en: 'Logistics, operator & travel', ja: '輸送・導入・オペレーター・旅費' }, useLang));
  }

  let referenceEstimate = null;
  if (c.budget && c.budget.status === 'specified' && c.budget.currency) {
    const budgetText = formatMoney(c.budget.amountMinor, c.budget.currency)
      + (c.budget.basis === 'daily' ? '/day' : (c.budget.basis === 'total' ? ' total' : ''));
    pending.push(langPick({
      zh: '客户预算口径：' + budgetText + '（不等于最终报价）',
      en: 'Customer budget basis: ' + budgetText + ' (not a final quote)',
      ja: 'ご予算基準：' + budgetText + '（確定見積りではありません）',
    }, useLang));
  } else if (c.budget && c.budget.status === 'undecided') {
    pending.push(langPick({ zh: '预算待定，顾问可先提供分档参考', en: 'Budget undecided; advisor can share tiered options', ja: '予算未定のため、段階的な目安をご提示します' }, useLang));
  }

  /* 仅当存在已发布、未过期、显式币种且匹配地区的费率时，以整数计算参考小计 */
  if (!isOwnedOrServiceOnly && c.city) {
    const rateHit = evidence.rate;
    if (rateHit) {
      const qty = c.quantity;
      const days = c.durationDays;
      const subtotalMinor = rateHit.amountMinor * qty * days;
      verification.rateVerified = true;
      referenceEstimate = {
        currency: rateHit.currency,
        amountMinor: subtotalMinor,
        display: formatMoney(subtotalMinor, rateHit.currency),
        basis: qty + '×' + days + 'd',
        taxIncluded: rateHit.taxIncluded,
        scope: rateHit.scope,
        isFinalQuote: false,
      };
      trace.push({ step: 'planner.rate', status: 'estimated', rateId: rateHit.id, subtotalMinor });
    }
  }

  /* 5. 多项目拆分提示 & 排除项提示 */
  if (splitProjectHint) {
    pending.push(langPick({
      zh: '检测到可能涉及多场/跨城活动，建议拆分为独立项目分别提交询盘',
      en: 'Multiple events/cities detected; we recommend submitting separate projects',
      ja: '複数のイベント／都市が検出されました。案件を分けて送信することをお勧めします',
    }, useLang));
  }
  if (Array.isArray(c.exclusions) && c.exclusions.length) {
    trace.push({ step: 'planner.exclusions', items: c.exclusions });
  }
  if (Array.isArray(invalidated) && invalidated.length) {
    pending.push(langPick({
      zh: '需求已更新，受影响的选型、费用或档期需要重新核对。',
      en: 'Your request changed. Any affected options, costs and dates require a new check.',
      ja: 'ご要望が変わりました。影響する候補、費用、日程を再確認します。',
    }, useLang));
  }

  /* 6. 执行步骤与验收标准 */
  const defaultSteps = isOwnedOrServiceOnly
    ? [
        langPick({ zh: '确认设备型号、固件版本与官方接口权限', en: 'Confirm model, firmware version and official API/SDK access', ja: '機種・ファームウェア・公式API／SDK権限を確認' }, useLang),
        langPick({ zh: '审定讲解脚本/动作边界与排除项', en: 'Finalize narration script, action scope and exclusions', ja: '案内台本・動作範囲・除外項目を確定' }, useLang),
        langPick({ zh: '安排真机联调测试与异常人工接管预案', en: 'Run on-device validation and manual fallback rehearsal', ja: '実機検証および手動引き継ぎ手順を確認' }, useLang),
      ]
    : [
        langPick({ zh: '核实落地城市覆盖、场地动线与供电/网络条件', en: 'Verify city coverage, venue routes, power and Wi-Fi', ja: 'エリア対応・会場動線・電源／通信条件を確認' }, useLang),
        langPick({ zh: '锁定目标型号、台数、档期与服务边界', en: 'Confirm target model, unit count, schedule and SLA', ja: '対象機種・台数・日程・対応範囲を確定' }, useLang),
        langPick({ zh: '进场部署彩排、现场护航与验收交付', en: 'On-site deployment, rehearsal, live support and sign-off', ja: '搬入・リハーサル・現場運用・検収完了' }, useLang),
      ];

  const steps = scene ? langPick(scene.steps, useLang) : defaultSteps;
  if (scene) costItems.push(...langPick(scene.costItems, useLang));
  const headline = isOwnedOrServiceOnly
    ? langPick({ zh: '评估方案初稿（自有设备/专项服务，待核实）', en: 'Initial Assessment Brief (Owned / Service Only)', ja: '評価プラン初案（持込機材／専門サービス）' }, useLang)
    : langPick({ zh: '部署方案初稿（初步建议，待顾问核价与档期）', en: 'Initial Deployment Brief (Pending Human Quote & Schedule)', ja: '導入プラン初案（価格・日程は担当者確認後確定）' }, useLang);

  return {
    reasonCode,
    verification,
    draft: {
      headline,
      steps,
      options,
      costItems,
      referenceEstimate,
      exclusions: [...(Array.isArray(c.exclusions) ? c.exclusions : []), ...(scene ? langPick(scene.exclusions, useLang) : [])],
      pending,
      acceptance: (scene ? langPick(scene.acceptance, useLang).join(useLang === 'en' ? '; ' : '；') : '') || langPick({
        zh: '按确认脚本/流程在目标场地完成一次完整联排并经双方签字验收',
        en: 'Complete one full rehearsal against the approved scope on target hardware/venue',
        ja: '承認済み台本・手順に基づき実機／会場で通しリハーサルを完了し検収',
      }, useLang),
    },
    trace,
  };
}

module.exports = { matchCatalogModel, lookupCatalogModel, planSolution, formatMoney };
