/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — server/advisor/questions.js
   P2 三语分支问题与追问策略引擎（覆盖全部 17 个 flow）。
   规则：每轮最多 2 问；跳过已确认与已 skipped 字段；
         三轮或核心齐备进入 review；命中人工转接直接 handoff。
   ═══════════════════════════════════════════════════════════ */
'use strict';

const Q_BANK = {
  city: {
    type: 'text', skippable: true,
    label: { zh: '项目在哪个城市或场馆落地？', en: 'Which city or venue is this project in?', ja: 'どの都市・会場で実施しますか？' },
  },
  rawDate: {
    type: 'text', skippable: true,
    label: { zh: '预期日期或活动周期是什么时候？', en: 'What is the target date or schedule?', ja: 'ご希望の日程・期間はいつですか？' },
  },
  ownership: {
    type: 'select', skippable: true,
    label: { zh: '目前是已有设备，还是需要租赁/采购？', en: 'Do you already own the robot, or need rental/purchase?', ja: '機材は所有済みですか？それともレンタル・購入が必要ですか？' },
    options: [
      { value: 'owned', label: { zh: '已有设备', en: 'Already own', ja: '所有済み' } },
      { value: 'rent', label: { zh: '需要租赁', en: 'Need rental', ja: 'レンタル希望' } },
      { value: 'buy', label: { zh: '计划采购', en: 'Plan to purchase', ja: '購入検討' } },
    ],
  },
  model: {
    type: 'text', skippable: true,
    label: { zh: '具体是哪款品牌/型号（例如 G1、Go2）？', en: 'Which brand/model is it (e.g. G1, Go2)?', ja: '具体的な機種名（例：G1、Go2）は何ですか？' },
  },
  firmware: {
    type: 'text', skippable: true,
    label: { zh: '设备当前的固件或 SDK 版本是什么？', en: 'What firmware or SDK version is running?', ja: '現在のファームウェア／SDKバージョンは何ですか？' },
  },
  sdkAccess: {
    type: 'select', skippable: true,
    label: { zh: '是否具备官方 SDK / API 开发权限？', en: 'Do you have official SDK / API access?', ja: '公式SDK／APIの開発権限はお持ちですか？' },
    options: [
      { value: 'yes', label: { zh: '有权限', en: 'Yes, available', ja: 'あり' } },
      { value: 'none', label: { zh: '暂无权限', en: 'No access', ja: 'なし' } },
      { value: 'unknown', label: { zh: '不确定', en: 'Not sure', ja: '不明' } },
    ],
  },
  hardwareTest: {
    type: 'select', skippable: true,
    label: { zh: '是否能提供真机用于联调测试？', en: 'Is real hardware available for testing?', ja: '実機でのテスト環境はご用意できますか？' },
    options: [
      { value: 'available', label: { zh: '可以提供', en: 'Available', ja: '可能' } },
      { value: 'unavailable', label: { zh: '暂无真机', en: 'Not available', ja: '不可' } },
    ],
  },
  quantity: {
    type: 'number', skippable: true,
    label: { zh: '预计需要几台设备？', en: 'How many robot units do you need?', ja: '何台のロボットが必要ですか？' },
  },
  durationDays: {
    type: 'number', skippable: true,
    label: { zh: '活动或使用持续几天？', en: 'How many days will it run?', ja: '実施日数は何日間ですか？' },
  },
  hostCue: {
    type: 'select', skippable: true,
    label: { zh: '机器人需要配合主持人吗？', en: 'Should the robot follow the host’s cues?', ja: '司会者の合図に合わせる必要はありますか。' },
    options: [
      { value: true, label: { zh: '需要', en: 'Yes', ja: '必要' } },
      { value: false, label: { zh: '不需要', en: 'No', ja: '不要' } },
    ],
  },
  studentsCount: {
    type: 'number', skippable: true,
    label: { zh: '预计有多少名学员？', en: 'How many learners will participate?', ja: '受講者は何人ですか。' },
  },
  triggerMode: {
    type: 'select', skippable: true,
    label: { zh: '现场需要怎么配合主持人触发动作/讲解？', en: 'How should the robot sync with your host?', ja: '司会者との連携トリガー方式はどうしますか？' },
    options: [
      { value: 'operator_cue', label: { zh: '操作员按口令触发', en: 'Operator manual cue', ja: 'オペレーター手動操作' } },
      { value: 'voice_cue', label: { zh: '语音关键词触发', en: 'Voice keyword cue', ja: '音声キーワード' } },
      { value: 'timer', label: { zh: '固定时间轴脚本', en: 'Timed script', ja: 'タイムライン実行' } },
    ],
  },
  rehearsalWindow: {
    type: 'text', skippable: true,
    label: { zh: '彩排窗口大概在什么时间？', en: 'When is your rehearsal window?', ja: 'リハーサル時間はいつ頃ですか？' },
  },
  budget: {
    type: 'text', skippable: true,
    label: { zh: '是否有大致预算范围（可选，注明币种和总额/日均）？', en: 'Do you have a rough budget (optional, include currency & basis)?', ja: 'ご予算の目安はありますか（任意・通貨と総額／日額）？' },
  },
  curriculumGoal: {
    type: 'text', skippable: true,
    label: { zh: '这次项目偏科研、课程教学还是师资培训？', en: 'Is the focus research, coursework, or teacher training?', ja: '研究・授業・教員研修のどちらが主目的ですか？' },
  },
  venueArea: {
    type: 'text', skippable: true,
    label: { zh: '可清洁面积和地材类型大概是什么（如 ft² / m²）？', en: 'What is the cleanable area and floor type?', ja: '清掃面積と床材の種類を教えてください。' },
  },
  shifts: {
    type: 'text', skippable: true,
    label: { zh: '期望每天运行几个班次？', en: 'How many shifts per day do you expect?', ja: '1日あたりの稼働シフト数はどのくらいですか？' },
  },
  payloadKg: {
    type: 'text', skippable: true,
    label: { zh: '搬运载荷和起终点路线大概是什么？', en: 'What is the payload and route requirement?', ja: '搬送重量と動線を教えてください。' },
  },
  elevatorAccess: {
    type: 'select', skippable: true,
    label: { zh: '是否需要跨楼层对接电梯/门禁？', en: 'Does it require elevator or access-control integration?', ja: 'エレベーターや入退室ゲート連携は必要ですか？' },
    options: [
      { value: 'yes', label: { zh: '需要', en: 'Yes', ja: '必要' } },
      { value: 'no', label: { zh: '仅单层', en: 'Single floor only', ja: 'ワンフロアのみ' } },
      { value: 'unknown', label: { zh: '待确认', en: 'TBD', ja: '未確認' } },
    ],
  },
  taskGoal: {
    type: 'text', skippable: true,
    label: { zh: '最核心想让机器人解决什么任务？', en: 'What is the primary task for the robot?', ja: 'ロボットに任せたい主なタスクは何ですか？' },
  },
};

const FLOW_ORDER = {
  events: ['city', 'rawDate', 'ownership', 'quantity', 'budget'],
  enterprise: ['city', 'rawDate', 'hostCue', 'triggerMode', 'rehearsalWindow', 'ownership'],
  skills: ['model', 'firmware', 'sdkAccess', 'hardwareTest', 'taskGoal'],
  education: ['curriculumGoal', 'ownership', 'studentsCount', 'model', 'rawDate', 'budget'],
  cleaning: ['city', 'venueArea', 'ownership', 'shifts', 'budget'],
  retail: ['city', 'rawDate', 'ownership', 'taskGoal'],
  warehouse: ['city', 'payloadKg', 'ownership', 'budget'],
  hospitality: ['city', 'elevatorAccess', 'ownership', 'quantity'],
  restaurant: ['city', 'elevatorAccess', 'quantity', 'budget'],
  automation: ['city', 'taskGoal', 'payloadKg', 'budget'],
  healthcare: ['city', 'elevatorAccess', 'payloadKg', 'rawDate'],
  rent: ['city', 'rawDate', 'ownership', 'quantity', 'budget'],
  buy: ['city', 'taskGoal', 'quantity', 'budget'],
  develop: ['model', 'sdkAccess', 'hardwareTest', 'taskGoal'],
  parts: ['model', 'taskGoal', 'quantity'],
  support: ['city', 'model', 'rawDate'],
  other: ['taskGoal', 'city', 'rawDate', 'ownership'],
};

function selectQuestions({ flow, lang, confirmed, skipped, turnCount, handoffRequested }) {
  const useLang = ['zh', 'en', 'ja'].indexOf(lang) >= 0 ? lang : 'zh';
  const c = confirmed || {};
  const sk = new Set(Array.isArray(skipped) ? skipped : []);

  if (handoffRequested) {
    return { stage: 'handoff', missing: [], nextQuestions: [] };
  }

  let order = (FLOW_ORDER[flow] || FLOW_ORDER.other).slice();

  /* 动态分支 */
  if (c.ownership === 'owned') {
    order = ['model', 'firmware', 'sdkAccess', 'hardwareTest'].concat(
      order.filter(function (k) { return ['ownership', 'quantity', 'budget'].indexOf(k) < 0 && ['model', 'firmware', 'sdkAccess', 'hardwareTest'].indexOf(k) < 0; })
    );
  }
  if (c.serviceOnly === 'training' || c.serviceOnly === 'rehearsal') {
    order = order.filter(function (k) { return k !== 'quantity' && k !== 'ownership'; });
  }
  if (c.hostCue === true) {
    order = ['triggerMode', 'rehearsalWindow'].concat(
      order.filter(function (k) { return k !== 'hostCue' && k !== 'triggerMode' && k !== 'rehearsalWindow'; })
    );
  } else {
    order = order.filter(function (k) { return k !== 'triggerMode'; });
  }
  if (flow === 'skills') {
    order = ['model', 'firmware', 'sdkAccess', 'hardwareTest'].concat(order.filter(function (k) { return ['model', 'firmware', 'sdkAccess', 'hardwareTest'].indexOf(k) < 0; }));
  }

  const missing = order.filter(function (k) {
    const incomplete = k === 'budget' && c.budget && c.budget.basis === 'unspecified';
    return (c[k] === undefined || incomplete) && !sk.has(k) && !!Q_BANK[k];
  });

  const nextQuestions = missing.slice(0, 2).map(function (id) {
    const def = Q_BANK[id];
    const q = { id, type: def.type, label: def.label[useLang] || def.label.zh, skippable: !!def.skippable };
    if (def.options) {
      q.options = def.options.map(function (o) {
        return { value: o.value, label: o.label[useLang] || o.label.zh };
      });
    }
    return q;
  });

  const stage = (turnCount >= 3 || !nextQuestions.length) ? 'review' : 'clarify';
  return { stage, missing, nextQuestions };
}

module.exports = { Q_BANK, FLOW_ORDER, selectQuestions };
