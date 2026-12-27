/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/advisor/extract-local.js
   三语（zh / en / ja）确定性槽位与意图提取器。
   原则：
     - 纯函数、零网络、零副作用；
     - 严格分离 quantity（台数）/ attendees（人数）/ durationDays（天数）/ actMinutes（演出分钟）；
     - 识别否定与修订词（改到 / 更正 / change to / correction / 変更 / 訂正）；
     - 未知金额/日期绝不伪造为 0 或具体日历日；
     - 机型匹配支持动态商品目录 + 常见别名，长名优先（G1 Pro > G1）。
   ═══════════════════════════════════════════════════════════ */
'use strict';

const CN_DIGIT = { 零: 0, 一: 1, 二: 2, 两: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const CN_UNIT = { 十: 10, 百: 100, 千: 1000, 万: 10000 };
const EN_NUM = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fortyfive: 45, fifty: 50,
  hundred: 100, thousand: 1000,
};

function parseCnNumber(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  if (/^\d[\d,]*$/.test(s)) {
    const n = Number(s.replace(/,/g, ''));
    return Number.isFinite(n) ? n : null;
  }
  let total = 0;
  let section = 0;
  let num = 0;
  let matched = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (Object.prototype.hasOwnProperty.call(CN_DIGIT, ch)) {
      num = CN_DIGIT[ch];
      matched = true;
    } else if (Object.prototype.hasOwnProperty.call(CN_UNIT, ch)) {
      const u = CN_UNIT[ch];
      matched = true;
      if (u === 10000) {
        section = (section + (num || (matched ? 0 : 1))) * u;
        total += section;
        section = 0;
        num = 0;
      } else {
        if (num === 0 && u === 10 && section === 0) num = 1;
        section += num * u;
        num = 0;
      }
    }
  }
  if (!matched) return null;
  return total + section + num;
}

function parseWordNumber(raw) {
  const s = String(raw || '').trim().toLowerCase().replace(/,/g, '');
  if (!s) return null;
  if (/^\d+(\.\d+)?$/.test(s)) {
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }
  if (/^[零一二两兩三四五六七八九十百千万]+$/.test(s)) return parseCnNumber(s);
  const parts = s.split(/[\s-]+/).filter(Boolean);
  if (!parts.length) return null;
  let total = 0;
  let cur = 0;
  let hit = false;
  for (let i = 0; i < parts.length; i++) {
    const w = parts[i];
    if (!Object.prototype.hasOwnProperty.call(EN_NUM, w)) return null;
    const v = EN_NUM[w];
    hit = true;
    if (v === 100) cur = (cur || 1) * 100;
    else if (v === 1000) { total += (cur || 1) * 1000; cur = 0; }
    else cur += v;
  }
  return hit ? total + cur : null;
}

const CITY_MAP = [
  { re: /拉斯维加斯|las\s*vegas|\bvegas\b|ラスベガス/i, city: 'Las Vegas', state: 'NV', market: 'US' },
  { re: /纽约|new\s*york|\bnyc\b|ニューヨーク/i, city: 'New York', state: 'NY', market: 'US' },
  { re: /芝加哥|chicago|シカゴ/i, city: 'Chicago', state: 'IL', market: 'US' },
  { re: /洛杉矶|los\s*angeles|\bla\b|ロサンゼルス/i, city: 'Los Angeles', state: 'CA', market: 'US' },
  { re: /旧金山|san\s*francisco|サンフランシスコ/i, city: 'San Francisco', state: 'CA', market: 'US' },
  { re: /奥斯汀|austin|オースティン/i, city: 'Austin', state: 'TX', market: 'US' },
  { re: /达拉斯|dallas|ダラス/i, city: 'Dallas', state: 'TX', market: 'US' },
  { re: /休斯顿|houston|ヒューストン/i, city: 'Houston', state: 'TX', market: 'US' },
  { re: /上海|shanghai|上海/i, city: 'Shanghai', state: '', market: 'global' },
  { re: /北京|beijing/i, city: 'Beijing', state: '', market: 'global' },
  { re: /深圳|shenzhen/i, city: 'Shenzhen', state: '', market: 'global' },
  { re: /东京|tokyo|東京/i, city: 'Tokyo', state: '', market: 'global' },
  { re: /大阪|osaka/i, city: 'Osaka', state: '', market: 'global' },
  { re: /新加坡|singapore|シンガポール/i, city: 'Singapore', state: '', market: 'global' },
  { re: /迪拜|dubai|ドバイ/i, city: 'Dubai', state: '', market: 'global' },
  { re: /利雅得|riyadh|リヤド/i, city: 'Riyadh', state: '', market: 'global' },
  { re: /柏林|berlin|ベルリン/i, city: 'Berlin', state: '', market: 'global' },
];

const BUILTIN_MODELS = [
  'G1 Pro', 'G1', 'Go2 Pro', 'Go2', 'H1-2', 'H1', 'B2', 'A2', 'R1',
  'Optimus', 'Digit', 'Figure 02', 'Spot', 'Pepper', 'Keenon T10', 'Pudu BellaBot',
];

function detectModel(text, catalog) {
  const candidates = [];
  if (Array.isArray(catalog)) {
    for (let i = 0; i < catalog.length; i++) {
      const p = catalog[i];
      if (!p || typeof p !== 'object' || p.visible === false || p.isolated) continue;
      if (typeof p.sku === 'string' && p.sku.trim().length >= 2) candidates.push(p.sku.trim());
      if (typeof p.catalogProfile?.model === 'string') candidates.push(p.catalogProfile.model);
      if (Array.isArray(p.aliases)) {
        for (const alias of p.aliases) if (typeof alias === 'string' && alias.trim().length >= 2) candidates.push(alias.trim());
      }
      if (p.name && typeof p.name === 'object') {
        ['zh', 'en', 'ja'].forEach(function (lg) {
          if (typeof p.name[lg] === 'string' && p.name[lg].trim().length >= 2) candidates.push(p.name[lg].trim());
        });
      }
    }
  }
  BUILTIN_MODELS.forEach(function (m) { candidates.push(m); });
  /* 去重并按长度降序，保证 G1 Pro 优先命中于 G1 */
  const uniq = Array.from(new Set(candidates)).sort(function (a, b) { return b.length - a.length; });
  for (let i = 0; i < uniq.length; i++) {
    const m = uniq[i];
    const escaped = m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = /^[A-Za-z0-9-]+$/.test(m)
      ? new RegExp('(?<![A-Za-z0-9])' + escaped + 's?(?![A-Za-z0-9])', 'i')
      : new RegExp(escaped, 'i');
    if (re.test(text)) return m;
  }
  return '';
}

function detectCity(text) {
  for (let i = 0; i < CITY_MAP.length; i++) {
    if (CITY_MAP[i].re.test(text)) return CITY_MAP[i];
  }
  return null;
}

function detectFlow(text) {
  if (/技能|升级|接口|sdk|firmware|固件|narration|bilingual|upgrade|双语讲解|英文讲解|二言語案内|アップグレード|更新できます/i.test(text)) return 'skills';
  if (/课程|学校|实验室|实训|学生|师资|培训|class|lab|students|training|curriculum|授業|実習室|教員研修/i.test(text)) return 'education';
  if (/发布会|舞台|演出|主持人|彩排|排练|launch|stage|host|rehearsal|show\s*brief|発表会|演出|司会|リハーサル/i.test(text)) return 'enterprise';
  if (/展会|展位|展览|导览|expo|exhibition|trade\s*show|booth|展示会|ブース/i.test(text)) return 'events';
  if (/清洁|洗地|扫地|cleaning|floor|清掃/i.test(text)) return 'cleaning';
  if (/商场|门店|零售|购物|mall|retail|store|モール|小売/i.test(text)) return 'retail';
  if (/仓库|仓储|物流|搬运|warehouse|logistics|amr|倉庫/i.test(text)) return 'warehouse';
  if (/酒店|客房|礼宾|hotel|hospitality|lobby|ホテル/i.test(text)) return 'hospitality';
  if (/餐饮|餐厅|送餐|restaurant|dining|飲食|配膳/i.test(text)) return 'restaurant';
  if (/工厂|产线|机械臂|工业|factory|automation|industrial|cobot|工場|産業/i.test(text)) return 'automation';
  if (/医院|院内|医疗|配送|hospital|healthcare|clinic|病院|医療/i.test(text)) return 'healthcare';
  if (/配件|备件|spare parts|replacement part|交換部品/i.test(text)) return 'parts';
  if (/运维|维修|保养|maintenance|repair|メンテナンス/i.test(text)) return 'support';
  if (/定制开发|custom development|カスタム開発/i.test(text)) return 'develop';
  return '';
}

/* 预算同时用于首问提取和追问。只取紧邻明确货币单位的金额。 */
function extractBudget(text) {
  if (/预算待定|預算待定|budget\s+undecided|undecided\s+budget|予算は未定|予算未定|^(待定|undecided|未定)$/i.test(text)) {
    return { status: 'undecided', basis: 'undecided' };
  }
  const units = {
    USD: /美元|米ドル|\busd\b/i,
    CNY: /人民币|人民币元|\bcny\b|\brmb\b/i,
    JPY: /日元|円|\bjpy\b/i,
  };
  const currencies = Object.keys(units).filter(k => units[k].test(text));
  if (currencies.length !== 1) return null;
  const currency = currencies[0];
  const daily = /每天|每日|per\s+day|\/day|1日(?!間)|一日あたり/i.test(text);
  const total = /总预算|總預算|总额|\btotal\b|総予算|総額/i.test(text);
  if (daily && total) return null;
  const prefix = text.match(/(?:usd|cny|rmb|jpy|人民币)\s*([\d,]+(?:\.\d+)?)/i);
  const suffix = text.match(/(?<![\d.,\-−])([零一二两兩三四五六七八九十百千万\d,]+(?:\.\d+)?)\s*(?:美元|米ドル|人民币|日元|円|usd|cny|jpy)/i);
  const match = prefix || suffix;
  if (!match) return null;
  const raw = match[1].replace(/,$/, '');
  const [whole, fraction = ''] = raw.split('.');
  if (fraction.length > (currency === 'JPY' ? 0 : 2) || (whole.includes(',') && !/^\d{1,3}(,\d{3})+$/.test(whole))) return null;
  const amount = parseWordNumber(whole);
  if (!Number.isSafeInteger(amount)) return null;
  const amountMinor = currency === 'JPY' ? amount : amount * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) return null;
  const budget = { status: 'specified', currency, amountMinor, basis: daily ? 'daily' : (total ? 'total' : 'unspecified') };
  if (/另计差旅|差旅另计|travel\s+extra|excluding\s+travel|旅費別/i.test(text)) budget.exclusions = ['travel'];
  return budget;
}

function extractLocal(rawText, opt) {
  const text = String(rawText || '').trim();
  const options = opt || {};
  const facts = {};
  const revisedFields = [];
  const ambiguousFields = [];
  const lockedFields = [];
  const evidence = {};

  if (!text) return { facts, revisedFields, lockedFields, evidence, intents: {}, flowHint: '' };

  const intents = {
    handoffRequested: /直接找.*顾问|联系.*顾问|找.*顾问|先让工程师评估|把.*发给顾问|把需求交给.*顾问|connect me with.*advisor|request.*engineering review|send my.*brief|contact.*advisor|担当者に相談|技術者に評価|担当者に伝えたい/i.test(text),
    splitProjectHint: /两场活动|兩場活動|第二场在|two events|second event|another city|2件のイベント|2つ目のイベント/i.test(text),
    guaranteeAsk: /能保证|保证到场|can you guarantee|guarantee.*tomorrow|必ず来られ/i.test(text),
    isCorrection: /更正|改正|改为|改成|改到|换成|订正|change\s+.*to|correction|now\s+\d+|make it|訂正|に変更/i.test(text),
    equipmentUnchanged: /设备不变|機材は同じ|same equipment|keep.*same.*robot/i.test(text),
  };

  if (intents.equipmentUnchanged) lockedFields.push('quantity', 'model', 'ownership');

  /* 1. 城市 / 州 / 市场 */
  const locationCandidates = CITY_MAP.filter(entry => entry.re.test(text));
  const alternative = /(?:或者|或是|还是|未定|待确认|\bor\b|\bTBD\b|not sure|または|もしくは|どちら|未定)/i.test(text);
  const revisionTail = text.match(/(?:改到|改去|改为|改成|换成|(?:switch|change|move)\s+(?:.*?\s+)?to\s+|ではなく)\s*(.+)/i);
  const cityHit = locationCandidates.length > 1 && alternative ? null
    : (locationCandidates.length > 1 && revisionTail ? detectCity(revisionTail[1]) : detectCity(text));
  if (!cityHit && locationCandidates.length > 1) ambiguousFields.push('city');
  if (cityHit) {
    facts.city = cityHit.city;
    if (cityHit.state) facts.state = cityHit.state;
    facts.market = cityHit.market;
    evidence.city = cityHit.city;
  }

  /* 2. 机型（长名优先） */
  const modelChange = text.match(/(?:改为|改成|换成|更正为|change\s+.*?\s+to\s+)(.+)/i)
    || text.match(/から\s*(.+?)\s*に(?:変更|訂正)/i);
  const model = detectModel(modelChange ? modelChange[1] : text, options.catalog);
  if (model) {
    facts.model = model;
    evidence.model = model;
    if (/更正为|改为|订正|correction|に訂正/i.test(text)) revisedFields.push('model');
  }

  /* 3. 设备归属与否定防护 */
  const ownedRe = /已有|我有|拥有|自带|手头有|自有|own(?:ed)?|already\s+(?:have|own)|have\s+(?:a|an|two|\d+)\s+[A-Za-z0-9]|to\s+my\s+(?:robot|[A-Za-z]+\d)|bring\s+our\s+own|所有済み|所有する|所有(?=[。、\s,.]|$)|持参|手持ち/i;
  const noRentRe = /不用租|不租|不需要租|无需租|无需租赁|no\s+rental|don'?t\s+need\s+to\s+rent|レンタル不要/i;
  const rentRe = /(?<!不|无|无需|不用|不需要)租赁|(?<!不|无|无需|不用|不需要)租用|(?<!不|无|无需|不用|不需要)租一台|(?<!no\s|don't\s)\brent(?:al)?\b/i;
  const buyRe = /购买|采购|买一台|buy|purchase|購入/i;

  if (ownedRe.test(text) || noRentRe.test(text)) {
    facts.ownership = 'owned';
    evidence.ownership = (text.match(ownedRe) || text.match(noRentRe))[0];
    if (intents.isCorrection) revisedFields.push('ownership');
  } else if (rentRe.test(text) && !noRentRe.test(text)) {
    facts.ownership = 'rent';
    evidence.ownership = text.match(rentRe)[0];
  } else if (buyRe.test(text)) {
    facts.ownership = 'buy';
    evidence.ownership = text.match(buyRe)[0];
  }

  /* 4. 纯服务意图（不强制搭售设备） */
  if (/只要师资培训|仅师资培训|teacher training only|教員研修のみ/i.test(text)) {
    facts.serviceOnly = 'training';
    evidence.serviceOnly = 'training';
  } else if (/只缺排练|只需排练|rehearsal help|リハーサルの支援のみ/i.test(text)) {
    facts.serviceOnly = 'rehearsal';
    evidence.serviceOnly = 'rehearsal';
  } else if (/只要.{0,6}讲解|只要英文|narration only|英語案内のみ|english narration only/i.test(text)) {
    facts.serviceOnly = 'narration';
    evidence.serviceOnly = 'narration';
  }

  /* 5. 内容语言 */
  if (/双语|二言語|bilingual/i.test(text)) facts.contentLangs = ['bilingual'];
  else if (/英文讲解|英语讲解|english\s+narration|英語案内/i.test(text)) facts.contentLangs = ['en'];
  else if (/日文|日本語|japanese/i.test(text)) facts.contentLangs = ['ja'];

  /* 6. 数量（台数）— 严格避免把人数当台数 */
  const qtyRevCn = text.match(/([一二两兩三四五六七八九十百千万\d]+)\s*台\s*(?:改|换|调)(?:到|成|为)?\s*([一二两兩三四五六七八九十百千万\d]+)\s*台?/);
  const qtyRevEn = text.match(/change\s+(?:[a-z]+|\d+)\s+robots?\s+to\s+([a-z]+|\d+)/i);
  const qtyRevJa = text.match(/(\d+|[一二三四五六七八九十]+)\s*台から\s*(\d+|[一二三四五六七八九十]+)\s*台に変更/);
  if (qtyRevCn) {
    const q = parseWordNumber(qtyRevCn[2]);
    if (q !== null && q > 0) { facts.quantity = q; revisedFields.push('quantity'); evidence.quantity = qtyRevCn[0]; }
  } else if (qtyRevEn) {
    const q = parseWordNumber(qtyRevEn[1]);
    if (q !== null && q > 0) { facts.quantity = q; revisedFields.push('quantity'); evidence.quantity = qtyRevEn[0]; }
  } else if (qtyRevJa) {
    const q = parseWordNumber(qtyRevJa[2]);
    if (q !== null && q > 0) { facts.quantity = q; revisedFields.push('quantity'); evidence.quantity = qtyRevJa[0]; }
  } else if (!intents.equipmentUnchanged) {
    const qtyCn = text.match(/(?<![\d.\-−负])([一二两兩三四五六七八九十百千万\d]+)\s*台/);
    const qtyEn = text.match(/(?<![.\-−])\b(one|two|three|four|five|six|seven|eight|nine|ten|\d+)\s+(?:robots?|units?|go2s|g1s|h1s)\b/i);
    const rawQ = qtyCn ? qtyCn[1] : (qtyEn ? qtyEn[1] : '');
    if (rawQ) {
      const q = parseWordNumber(rawQ);
      if (q !== null && q > 0 && q <= 1000) {
        facts.quantity = q;
        evidence.quantity = qtyCn ? qtyCn[0] : qtyEn[0];
      }
    }
  }

  /* 7. 人数（独立于台数） */
  const attRevCn = text.match(/人数\s*(?:改到|改为|改成|变为)?\s*(\d+)/);
  const attRevEn = text.match(/\bnow\s+(\d+)\s+(?:students?|people|attendees)\b/i);
  const attRevJa = text.match(/学生は\s*(\d+)\s*人に変更/);
  const attCn = text.match(/(\d+)\s*(?:人|名|位学生)/);
  const attEn = text.match(/\b(?:for|class\s+for)\s+(\d+)\b/i);
  const attJa = text.match(/(\d+)\s*人/);
  const attRaw = (attRevCn && attRevCn[1]) || (attRevEn && attRevEn[1]) || (attRevJa && attRevJa[1])
    || (attCn && attCn[1]) || (attEn && attEn[1]) || (attJa && attJa[1]) || '';
  if (attRaw) {
    const n = Number(attRaw);
    if (Number.isInteger(n) && n > 0 && n <= 100000) {
      facts.attendees = n;
      if (attRevCn || attRevEn || attRevJa) revisedFields.push('attendees');
    }
  }

  /* 8. 表演时长（分钟）与租期天数（天）严格分离 */
  const minRev = text.match(/(?:改成|改为|change\s+.*to|make\s+it)\s*([一二两兩三四五六七八九十\d]+|five|ten|fifteen|twenty|thirty)\s*(?:分钟|分鐘|minutes?|分)/i);
  const minHit = text.match(/([一二两兩三四五六七八九十\d]+|five|ten|fifteen|twenty|thirty)[-\s]*(?:分钟|分鐘|minutes?|分間)/i);
  if (minRev) {
    const m = parseWordNumber(minRev[1]);
    if (m !== null && m > 0) { facts.actMinutes = m; revisedFields.push('actMinutes'); evidence.actMinutes = minRev[0]; }
  } else if (minHit) {
    const m = parseWordNumber(minHit[1]);
    if (m !== null && m > 0) { facts.actMinutes = m; evidence.actMinutes = minHit[0]; }
  }

  const dayCn = text.match(/([一二两兩三四五六七八九十\d]+)\s*天/);
  const dayEn = text.match(/\b(one|two|three|four|five|six|seven|ten|\d+)\s*days?\b/i);
  const dayJa = text.match(/(\d+|[一二三四五六七八九十]+)\s*日間/);
  const dayRaw = (dayCn && dayCn[1]) || (dayEn && dayEn[1]) || (dayJa && dayJa[1]) || '';
  if (dayRaw) {
    const d = parseWordNumber(dayRaw);
    if (d !== null && d > 0 && d <= 365) {
      facts.durationDays = d;
      evidence.durationDays = (dayCn || dayEn || dayJa)[0];
    }
  }

  /* 9. 预算口径（整数最小单位 + 币种 + 口径 + 排除项；未定绝不为 0） */
  const budget = extractBudget(text);
  if (budget) {
    facts.budget = budget;
    evidence.budget = budget.status;
  }

  /* 10. 否定约束（如：不跳舞 / no dancing / ダンスなし） */
  const exclusions = [];
  if (/不跳舞|不要跳舞|no\s+dancing|without\s+dancing|ダンスなし/i.test(text)) exclusions.push('dancing');
  if (/不含差旅|另计差旅|travel\s+extra|旅費別/i.test(text)) exclusions.push('travel');
  if (exclusions.length) facts.exclusions = exclusions;

  /* 11. 开发者 / 现场条件 */
  if (/没有\s*sdk\s*权限|无\s*sdk\s*权限|no\s+sdk\s+access|sdkの利用権限がありません/i.test(text)) {
    facts.sdkAccess = 'none';
    evidence.sdkAccess = 'none';
  }
  if (/没有真机|无真机|no\s+hardware\s+available|実機テストはできません/i.test(text)) {
    facts.hardwareTest = 'unavailable';
    evidence.hardwareTest = 'unavailable';
  }
  if (/配合主持人|coordinate\s+with\s+(?:our\s+)?host|司会と連携/i.test(text)) {
    facts.hostCue = true;
    evidence.hostCue = 'host';
  }

  /* 12. 模糊日期（原样保留，严禁转换成具体日期或承诺档期） */
  const rawDateHit = text.match(/明天|后天|下周|下月|秋季课程|春季课程|tomorrow|next\s+week|fall\s+class|spring\s+class|明日|来週|秋学期|春学期|\d{4}-\d{2}-\d{2}/i);
  if (rawDateHit) {
    facts.rawDate = rawDateHit[0];
    evidence.rawDate = rawDateHit[0];
  }

  return {
    facts,
    revisedFields: Array.from(new Set(revisedFields)),
    ambiguousFields,
    lockedFields: Array.from(new Set(lockedFields)),
    evidence,
    intents,
    flowHint: detectFlow(text) || (['rent', 'buy'].includes(facts.ownership) ? facts.ownership : ''),
  };
}

module.exports = { extractBudget, extractLocal, parseWordNumber, detectCity, detectModel, detectFlow };
