/* ═══════════════════════════════════════════════════════════
   SUMMON MECHA — i18n.js
   中英双语文案字典 + 语言切换
   默认中文。切换后写入 <html data-lang>，触发 'langchange' 事件。
   ═══════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var DICT = {
    zh: {
      'meta.title': '召唤机甲 SUMMON MECHA — 机器人租赁 · 场景部署 · 全球 6 国 51+ 城服务',
      'contact.quoteBtn': '获取报价',
      'modal.sending': '提交中…',
      'contact.quotePrefill': '我想了解「{n}」的租售方案与报价。',
      'hero.ctaQuote': '顾问免费定制报价',
      'hero.ctaBrowse': '浏览租售方案',
      'meta.desc': '机器人租赁与场景部署服务：迎宾、展会、酒店、商场、工厂全场景，6 国服务网络本地交付运维、覆盖 51+ 城，一天起租、最快两周落地，含操作员与远程运维。',
      'faq.eyebrow': '常见问题',
      'partner.trust': '一天起租 · 6 国服务网络 · 24/7 远程运维',
      'faq.title': '关于机器人场景服务',
      'faq.q1': '你们覆盖哪些地区？',
      'faq.a1': '中国为总部与直属团队驻地；美、日、新、阿联酋、沙特由本地化服务网络（认证合作伙伴）完成本地交付与运维，总部统一调度。服务范围覆盖 51+ 城：中国大陆、美国、日本、新加坡、阿联酋、沙特。',
      'faq.q2': '你们自己制造机器人吗？',
      'faq.a2': '不是。我们是场景服务运营商，整合全球生态伙伴的机器人，按场景整包交付。',
      'faq.q3': '提供哪些类型的机器人？',
      'faq.a3': '人形、服务、AI 互动、工业、商用机器人，也提供机器人定制与二次开发——外观涂装、语音话术、交互功能均可按品牌需求开发。',
      'faq.q4': '多久能落地？',
      'faq.a4': '提交需求后顾问 1 个工作日内联系；常规场景两周内部署，按活动/按周期/长期驻场均可。',
      'faq.q5': '怎么开始合作？',
      'faq.a5': '在 AI 召唤中心描述场景即时获得方案框架，或通过联系我们表单提交需求。',
      'faq.q6': '费用如何计算？',
      'faq.a6': '按机器人数量 × 服务周期报价，含部署、操作员与远程运维，无隐藏费用。',
      'faq.q7': '可以短期租赁吗？按天收费吗？',
      'faq.a7': '可以。机器人租用一天起租（活动类场景），费用含机器人、操作员与现场运维，租期越长单价越低。',
      'faq.q8': '美国和日本有本地团队吗？',
      'faq.a8': '有本地交付与运维能力。中国为总部驻地；美国、日本等国的交付运维由当地服务网络伙伴执行，总部统一调度与质控。',
      'faq.q9': '商场机器人活动怎么做？',
      'faq.a9': '整包交付：从机型匹配、活动内容编排、现场操作员到撤场复盘，商场机器人活动支持单次档期与节假日驻场两种模式。',
      'faq.q10': '你们成立时间不长，怎么保证服务可靠？',
      'faq.a10': '商用机器人场景服务是 2023 年后随具身智能爆发才规模化的新行业，专业运营商多为近两年设立的新主体——年轻是这个行业的常态，不是召唤机甲的短板。我们是行业原生团队，自行业元年起只专注机器人场景落地；可靠性以可核验的方式保障：ICP 备案可查、报价分项透明、6 国服务网络交付、四步流程全程留痕，合作可以从单次活动的小单开始验证。',
      'faq.q11': '我们提交的需求信息会被怎么处理？',
      'faq.a11': '表单只收集姓名、邮箱、公司与需求四项；IP 仅以加盐哈希形式留存、不可还原；未启用大语言模型时，方案匹配全部在我们的自有服务器完成，不发生任何第三方传输。详见隐私与数据保护页。',
      'faq.q12': '机器人现场出故障谁负责？',
      'faq.a12': '服务期内的运维含远程支持与现场操作员，故障第一时间现场处置；非人为损坏的设备由我们负责维修或更换，不向你计费；责任划分与备用机替换时限按履约保障页的框架在合同中逐项约定。',
      'faq.q13': '召唤机甲和机器人厂商、租赁商城有什么不同？',
      'faq.a13': '我们不制造机器人，也不做设备转卖商城。作为场景服务运营商，召唤机甲根据场景需求定制解决方案：从 100+ 可选机型跨品牌匹配，到部署方式与交互内容的定制，再到含操作员与运维的整包交付，费用按机器人、部署、操作员、运维分项列出——方案跟着场景走，而不是有什么卖什么。',
      'faq.q14': '可以按我们的场景需求定制机器人方案吗？',
      'faq.a14': '可以，这正是我们与单纯租赁的核心区别。方案定制分三层：机型组合——从 100+ 可选机型跨品牌匹配；部署方案——现场动线、交互点位与安全区域设计；内容定制——语音话术、外观涂装与品牌形象。商场活动、酒店接待、展会导览等常用场景有成熟模板，全新场景可先在 AI 召唤中心描述需求获得方案框架，再由顾问细化落地。',
      'faq.q15': '什么是「场景服务」？和单纯租一台机器人有什么区别？',
      'faq.a15': '租一台机器人，你拿到的是设备；场景服务交付的是结果——机器人、操作员、运维、动线与内容编排整包到场，按你的业务目标配置。计费可以按天或按周期，但你拿到的是完整的解决方案，这就是「方案跟着场景走」的含义。',

      'a11y.skip': '跳到主要内容',
      'brand.cn': '召唤机甲',

      /* NAV */
      'nav.home': '首页',
      'nav.solutions': '解决方案',
      'nav.regions': '服务地区',
      'nav.partners': '合作伙伴',
      'nav.company': '关于我们',
      'nav.contact': '联系我们',

      /* HERO */
      'hero.eyebrow': '全球机器人场景服务平台',
      'hero.h1a': '一声召唤',
      'hero.h1b': '机甲登场',
      'hero.sub': '总部调度全球服务网络，覆盖 6 国 51+ 城，让企业快速拥有智能机器人服务能力。',
      'hero.cta1': '探索机器人',
      'hero.cta2': '获取解决方案',
      'hero.scenes': '真实部署场景',
      'hero.hint': '向下滚动',

      'scene.mall': '国际购物中心',
      'scene.hotel': '五星酒店大厅',
      'scene.expo': 'CES 科技展会',
      'scene.event': '企业活动现场',

      /* ROBOT CARDS（并入方案轮播） */
      'eco.1.name': '人形机器人', 'eco.1.en': 'Humanoid Robots',
      'eco.1.desc': '双足仿生结构，胜任接待、导览与品牌互动，让品牌拥有具身智能形象。',
      'eco.2.name': '服务机器人', 'eco.2.en': 'Service Robots',
      'eco.2.desc': '配送、清洁、巡检与安防，全天候稳定运行，直接替代重复性人力。',
      'eco.3.name': 'AI 互动机器人', 'eco.3.en': 'AI Interactive Robots',
      'eco.3.desc': '多语种对话与情感化交互，把一次性客流变成品牌记忆点。',
      'eco.4.name': '工业机器人', 'eco.4.en': 'Industrial Robots',
      'eco.4.desc': '高精度协作机械臂与柔性产线，稳定提升产能与良率。',
      'eco.5.name': '定制机器人', 'eco.5.en': 'Custom Robots',
      'eco.5.desc': '从外观涂装到能力配置，为品牌量身定制专属机器人形象。',

      /* SOLUTIONS */
      'sol.eyebrow': '行业解决方案',
      'sol.title': '机器人场景解决方案',
      'sol.desc': '一个场景，一套可落地的机器人服务方案。由本地服务网络完成交付与运维。',
      'sol.tag.robot': '机器人矩阵 · Robots',
      'sol.prev': '上一张',
      'sol.next': '下一张',
      'sol.1.tag': '商业零售 · Retail',
      'sol.1.name': '商场机器人互动体验',
      'sol.1.desc': '提升客户参与度和品牌体验。',
      'sol.2.tag': '酒店服务 · Hospitality',
      'sol.2.name': '酒店智能接待服务',
      'sol.2.desc': '从入住引导到客房配送的全程智能服务。',
      'sol.3.tag': '活动展会 · Events',
      'sol.3.name': '展会机器人导览',
      'sol.3.desc': '让展台成为全场焦点，吸引人流与媒体关注。',
      'sol.4.tag': '文旅娱乐 · Tourism',
      'sol.4.name': '文旅互动演艺',
      'sol.4.desc': '机器人与游客互动，打造沉浸式文旅体验。',
      'sol.5.tag': '教育科研 · Education',
      'sol.5.name': '教育与科研平台',
      'sol.5.desc': '为院校与实验室提供可编程机器人平台。',
      'sol.6.tag': '企业展示 · Enterprise',
      'sol.6.name': '企业品牌科技展示',
      'sol.6.desc': '用机器人传递品牌的技术形象与未来感。',

      /* AI SUMMON */
      'summon.eyebrow': 'AI 召唤中心',
      'summon.title': '一句话，召唤你的机器人方案',
      'summon.desc': 'AI 结合全球机器人生态与本地服务网络，实时生成可执行的部署方案。',
      'summon.label': '描述你的机器人需求',
      'summon.placeholder': '我需要一台机器人用于纽约商场开业活动。',
      'summon.btn': '生成机器人方案',
      'summon.try': '试试',
      'summon.ex1': '纽约商场开业活动',
      'summon.ex2': '迪拜酒店接待升级',
      'summon.ex3': '柏林展会导览机器人',
      'summon.s1': '我需要一台机器人用于纽约商场开业活动。',
      'summon.s2': '我需要为迪拜的五星酒店升级智能接待服务。',
      'summon.s3': '我需要三台导览机器人在柏林国际展会现场。',
      'summon.ready': '方案待生成',
      'summon.matching': 'AI 匹配中',
      'summon.done': '方案已生成',
      'summon.r1': '推荐机器人',
      'summon.r2': '应用场景',
      'summon.r3': '部署方式',
      'summon.r4': '交付模式',
      'summon.c1': '需求解析',
      'summon.c2': '全球机型匹配',
      'summon.c3': '本地服务网络调度',
      'summon.c4': '方案生成',
      'summon.note': '演示预览：正式方案由 AI 结合全球机器人可用性与本地服务网络实时生成，并由方案顾问确认。',

      /* NETWORK */
      'net.eyebrow': '全球网络',
      'net.title': '全球机器人服务网络',
      'net.desc': '无论机器人在哪里，交付与运维都发生在客户身边。',
      'net.stat1': '可选机型',
      'net.stat2': '服务城市',
      'net.stat3': '服务国家',
      'net.stat4': '本地化响应',
      'net.stat4v': '24/7',
      'region.cn': '中国 · 上海总部',
      'region.us': '美国 · 旧金山 / 洛杉矶 / 奥斯汀 / 达拉斯-沃斯堡 / 休斯顿 / 纽约',
      'region.jp': '日本 · 东京',
      'region.sg': '新加坡',
      'region.me': '中东 · 迪拜 / 利雅得',
      'map.aria': '召唤机甲全球服务网络地图：总部上海，美国旧金山、洛杉矶、奥斯汀、达拉斯-沃斯堡、休斯顿、纽约，日本东京，新加坡与中东迪拜、利雅得',
      'map.cities': '上海总部 · 旧金山 · 洛杉矶 · 奥斯汀 · 达拉斯-沃斯堡 · 休斯顿 · 纽约 · 东京 · 新加坡 · 迪拜 · 利雅得',

      /* PARTNERS */
      'partner.eyebrow': '合作伙伴',
      'partner.title': '与召唤机甲一起，把机器人带到现场',
      'partner.a.label': '企业客户',
      'partner.a.title': '需要机器人服务？',
      'partner.a.desc': '联系我们获取方案。',
      'partner.a.btn': '联系方案顾问',
      'partner.a.p1': '场景诊断与机型匹配',
      'partner.a.p2': '本地化部署与现场运维',
      'partner.a.p3': '按活动 / 按周期灵活服务',
      'partner.b.label': '机器人服务商',
      'partner.b.title': '加入全球机器人生态网络。',
      'partner.b.desc': '成为本地交付伙伴，承接全球客户需求。',
      'partner.b.btn': '申请成为合作伙伴',
      'partner.b.p1': '全球客户需求对接',
      'partner.b.p2': '机型资源与技术支持',
      'partner.b.p3': '联合品牌与市场曝光',

      /* COMPANY */
      'company.eyebrow': '关于我们',
      'company.lead': '全球商用机器人场景服务运营商',
      'company.body': '召唤机甲通过 AI 智能匹配、全球机器人生态合作伙伴和本地化服务网络，帮助企业快速实现机器人商业落地。',
      'company.tag1': 'AI 智能匹配',
      'company.tag2': '全球机器人生态',
      'company.tag3': '本地化服务网络',

      /* FOOTER */
      'footer.tag1': '全球机器人场景服务平台',
      'footer.tag2': 'Global Robot Deployment Platform',
      'footer.c1': '解决方案', 'footer.c1a': '场景解决方案', 'footer.c1b': '服务地区', 'footer.c1c': 'AI 方案匹配',
      'footer.c3': '公司', 'footer.c3a': '关于我们', 'footer.c3b': '全球网络', 'footer.c3c': '成为合作伙伴',
      'footer.c4': '联系方式', 'footer.c4biz': '业务咨询', 'footer.c4coop': '合作咨询', 'footer.c4c': '联系我们',
      'footer.rights': '© 2026 召唤机甲 SUMMON MECHA. 保留所有权利。',

      /* MODAL */
      'modal.label': '企业客户',
      'modal.labelPartner': '机器人服务商',
      'modal.title': '联系我们',
      'modal.titlePartner': '加入全球机器人生态网络',
      'modal.sub': '留下需求，方案顾问将在 1 个工作日内与你联系。',
      'modal.subPartner': '留下你的服务能力信息，生态合作团队将在 2 个工作日内与你联系。',
      'modal.name': '姓名', 'modal.namePh': '你的姓名',
      'modal.company': '公司', 'modal.companyPh': '公司名称',
      'modal.email': '邮箱', 'modal.emailPh': 'name@company.com',
      'modal.msg': '需求描述', 'modal.msgPh': '例如：我需要一台机器人用于纽约商场开业活动。',
      'modal.msgPartner': '服务能力', 'modal.msgPartnerPh': '例如：我们在德国 5 城提供机器人现场运维与活动执行。',
      'modal.cancel': '取消',
      'modal.submit': '提交需求',
      'modal.submitPartner': '提交申请',
      'modal.errName': '请填写姓名',
      'modal.errEmail': '请填写有效的邮箱地址',
      'toast.ok': '已收到你的需求，方案顾问将在 1 个工作日内联系你。',
      'toast.okPartner': '申请已提交，生态合作团队将在 2 个工作日内联系你。',
      'toast.fail': '提交失败，请重试；若持续失败，请直接发邮件至 {email}。',
      'toast.failPartner': '申请提交失败，请重试；若持续失败，请直接发邮件至 {email}。',
      'modal.fail': '提交失败，内容仍保留在表单里。请重试，或发邮件至 {email}。',
      'modal.failPartner': '申请提交失败，内容仍保留在表单里。请重试，或发邮件至 {email}。',

      /* ── 文档页（信任 / 隐私 / 条款 / SLA）───────────────────────────
         页面维度：文档页在 <html data-page="…"> 上声明自己，apply() 据此选用
         page.<name>.title / page.<name>.desc 覆盖 document.title 与描述。
         没有 data-page 的页面（首页）行为完全不变。 */
      'page.trust.title': '信任与合规｜公司主体 · 资质 · 交付流程｜召唤机甲 SUMMON MECHA',
      'page.trust.desc': '召唤机甲的公司主体信息、资质证书、交付流程、客户案例与第三方核验入口。登记类信息未配置时不展示，不以估算值代替。',
      'page.privacy.title': '隐私与数据保护｜召唤机甲 SUMMON MECHA',
      'page.privacy.desc': '我们收集什么、如何使用、存储在何处、AI 处理与第三方传输的完整说明，以及你查询、更正、删除个人信息的权利与联系方式。',
      'page.terms.title': '服务条款｜召唤机甲 SUMMON MECHA',
      'page.terms.desc': '召唤机甲场景服务的询价、报价、费用构成、交付、付款、变更取消规则，以及知识产权与免责说明。',
      'page.sla.title': '服务等级与履约保障｜响应时限 · 责任划分 · 保险｜召唤机甲 SUMMON MECHA',
      'page.sla.desc': '机器人场景服务的支持渠道与工单流程、服务等级指标、设备损坏与人身伤害的责任划分，以及保险覆盖说明。',

      /* 文档页外壳 */
      'doc.home': '返回首页',
      'doc.langAria': '切换语言',
      'doc.updated': '最后更新：',
      'doc.cta': '获取方案与报价',
      'doc.legal': '法律与合规',
      'doc.pending': '相关主体与资质信息以官方登记为准；具体承诺以双方签署的合同为准。',
      'a11y.docNav': '文档页导航',

      /* 信任中心 */
      'trust.eyebrow': '信任与合规',
      'trust.title': '我们是谁，怎么把机器人送到现场',
      'trust.lead': '我们不是机器人制造商，也不是机器人商城，而是把机器人带到现场的场景服务运营商。这一页介绍我们的服务方式、交付流程，以及你可以自行核验的公司信息。',
      'trust.who.title': '我们做什么',
      'trust.who.p1': '场景诊断与机型匹配：从现场动线、人流峰值与交互目标出发选型，而不是有什么推什么。',
      'trust.who.p2': '本地化部署与现场运维：机器人、操作员与备件随项目进场，出问题有人到现场处理。',
      'trust.who.p3': '按活动／按周期灵活服务：一天起租到长期驻场，租用、购买、定制三种模式。',
      'trust.flow.title': '交付流程',
      'trust.flow.lead': '从需求到现场四步走完，每一步都有可确认的交付物。',
      'trust.flow.s1.t': '场景诊断',
      'trust.flow.s1.d': '提交需求后 1 个工作日内，方案顾问联系你确认现场条件、人流规模与交互目标。',
      'trust.flow.s2.t': '机型匹配与报价',
      'trust.flow.s2.d': '给出机型建议与分项费用清单（机器人、部署、操作员、运维逐项列明），确认后签订合同。',
      'trust.flow.s3.t': '部署调试',
      'trust.flow.s3.d': '常规场景两周内进场，完成现场调试、动线标定与安全确认。',
      'trust.flow.s4.t': '运维与复盘',
      'trust.flow.s4.d': '运营期内远程运维加现场支持，项目结束后提供运行数据复盘。',
      'trust.trans.title': '我们的承诺',
      'trust.trans.i1': '承诺写进合同：可用率、响应时限与赔付标准以合同条款为准，不做口头承诺。',
      'trust.trans.i2': '只收必要信息：表单只收集姓名、邮箱、公司与需求四项；IP 地址仅以不可还原的加密形式留存。',
      'trust.trans.i3': '默认不外传：AI 方案匹配由我们自有服务器上的本地规则引擎完成，未启用大模型时不产生任何第三方数据传输。',
      'trust.trans.i4': '你可以自己核：公司主体、资质与第三方评价入口都在本页列出，不需要相信我们的转述。',
      'trust.trans.i5': '报价分项：费用按机器人、部署、操作员、运维分项列出，不做打包模糊报价。',
      'trust.trans.i6': '备案可查：页面底部的 ICP 备案号可在工信部备案管理系统（beian.miit.gov.cn）独立核验。',
      'trust.entity.title': '公司主体与资质',
      'trust.entity.lead': '以下信息以官方登记与发证机构记录为准。',
      'trust.cred.title': '资质证书',
      'trust.verify.title': '第三方核验入口',
      'trust.verify.lead': '以下为外部平台的独立查询入口，内容由第三方平台维护，不由我们提供。',
      'trust.cases.title': '客户案例',
      'trust.cases.lead': '为保护客户商业信息，部分案例以行业与规模脱敏呈现；可公开署名的案例标注客户名称。',
      'trust.team.title': '核心团队',
      'trust.team.lead': '负责方案、交付与运营的团队成员。',
      'trust.f.legalName': '公司全称',
      'trust.f.creditCode': '统一社会信用代码',
      'trust.f.address': '注册地址',
      'trust.f.founded': '成立日期',
      'trust.f.legalRep': '法定代表人',
      'trust.f.credName': '证书名称',
      'trust.f.credNo': '证书编号',
      'trust.f.credIssuer': '发证机构',
      'trust.f.credValid': '有效期至',
      'trust.f.caseClient': '客户',
      'trust.f.caseIndustry': '行业',
      'trust.f.caseRegion': '地区',
      'trust.f.casePeriod': '服务周期',
      'trust.f.caseResult': '交付成果',
      'trust.f.teamName': '姓名',
      'trust.f.teamRole': '职务',
      'trust.f.teamBio': '履历',
      'trust.f.bizPhone': '业务咨询电话',
      'trust.f.bizEmail': '业务咨询邮箱',
      'trust.f.coopEmail': '合作咨询邮箱',

      /* 隐私与数据保护 */
      'privacy.eyebrow': '隐私与数据保护',
      'privacy.title': '我们怎么对待你的信息',
      'privacy.lead': '这一页说明我们收集什么、为什么收集、存在哪里、给谁看过，以及你可以要求我们做什么。',
      'privacy.s1.title': '一、我们收集什么',
      'privacy.s1.p1': '只有当你提交需求、申请合作或使用 AI 方案匹配时，我们才收集信息。',
      'privacy.s1.i1': '联系表单：姓名、邮箱、公司名称、需求描述——全部由你主动填写。',
      'privacy.s1.i2': '技术记录：IP 地址的加盐哈希（无法还原为原始 IP）、浏览器标识、来源页面、页面语言。',
      'privacy.s1.i3': 'AI 方案匹配：你输入的需求描述文本。',
      'privacy.s1.p2': '我们不收集身份证件、支付信息、生物特征或精确位置，也不使用第三方广告或数据分析脚本。',
      'privacy.s1.p3': '本站面向企业与机构用户，不面向未成年人收集任何个人信息。若你未满十四周岁，请勿向我们提交信息；监护人发现相关情况的，可联系我们删除。',
      'privacy.s2.title': '二、我们如何使用',
      'privacy.s2.i1': '联系你并回应需求——这是我们收集信息的主要且唯一目的。',
      'privacy.s2.i2': '判断需求归属与优先级，安排对应的方案顾问。',
      'privacy.s2.i3': '统计线索来源以评估渠道效果；统计基于来源页面与语言，不针对个人做画像。',
      'privacy.s2.p1': '我们不会将你的信息用于自动决策，也不会出售、出租或以任何形式提供给第三方用于其自身营销。',
      'privacy.s2.p2': '若你不希望再收到我们基于你所提交需求的后续沟通，回复任一封我们发出的邮件即可，我们会停止联系并按第六条处理你的信息。',
      'privacy.s3.title': '三、关于 Cookie',
      'privacy.s3.p1': '本站的公开页面不设置任何 Cookie，也不使用追踪像素或第三方分析脚本。',
      'privacy.s3.p2': '我们仅在你的浏览器本地存储一项设置：语言偏好（键名 summon-mecha-lang）。它不含任何个人信息，不会被发送到服务器，你可以随时在浏览器中清除。',
      'privacy.s3.p3': '仅管理后台使用一个会话 Cookie（HttpOnly、SameSite=Strict），只对管理员生效，与访客无关。',
      'privacy.s4.title': '四、存储与安全',
      'privacy.s4.i1': '线索数据存放在我们自有的服务器上，不进入第三方 CRM 或云端表格。',
      'privacy.s4.i2': '传输全程使用 HTTPS；存储侧每日自动备份，备份与本库同域保存。',
      'privacy.s4.i3': '后台访问需要口令，登录尝试有频率限制，每次成功与失败的登录都记录审计日志。',
      'privacy.s4.p1': '我们采取合理的技术措施保护数据，但没有任何系统能保证绝对安全。若发生可能影响你权益的数据事件，我们会依法通知你。',
      'privacy.s5.title': '五、AI 处理与第三方传输',
      'privacy.s5.p1': 'AI 方案匹配由我们自有服务器上的本地规则引擎完成；默认情况下，你的需求描述不会离开我们的服务器。',
      'privacy.s5.static': '如果我们启用了大语言模型服务，你输入的需求描述会发送给该模型服务商用于生成方案建议；此时表单中的姓名、邮箱、公司不会一并发送。你可以通过本页下方的联系方式向我们确认当前状态。',
      'privacy.s5.local': '当前部署未启用大语言模型，你的需求描述仅由本地规则引擎处理，不会发送给任何第三方。',
      'privacy.s5.i1': '我们可能启用内部提醒，把新增线索（姓名、邮箱、公司与需求）推送到我们指定的接收端，用于及时跟进你的需求；该接收端可能是第三方协作工具。此功能默认关闭。',
      'privacy.s5.p2': '除上述情形外，我们不会将你的信息传输给第三方，法律法规另有强制要求的除外。',
      'privacy.s6.title': '六、留存与删除',
      'privacy.s6.p1': '线索数据在最后一次互动后保留 24 个月，超期经人工审核后删除；与签约客户相关的记录，按合同与财税法规要求的期限保留。',
      'privacy.s6.p2': '你可以随时要求我们查询、更正或删除你的信息。发送邮件至下方联系邮箱，我们将在 15 个工作日内答复并处理。',
      'privacy.s7.title': '七、跨境传输',
      'privacy.s7.p1': '我们的服务覆盖多个国家，线索数据统一存放在主要运营实体的服务器上，因此可能产生跨境传输。若你所在司法辖区对跨境传输有额外要求，请在提交信息前联系我们。',
      'privacy.s8.title': '政策更新与联系方式',
      'privacy.s8.p0': '本政策更新后会在本页发布并更新页首的「最后更新」日期；若变更实质影响你的权益，我们会在变更生效前至少 14 天在本页顶部以显著方式公示。',
      'privacy.s8.p1': '对本政策有任何疑问，或需要行使上述权利（查阅、更正、删除、撤回同意、拒绝后续沟通），请联系：',
      'privacy.f.dpo': '数据保护联系人',

      /* 服务条款 */
      'terms.eyebrow': '服务条款',
      'terms.title': '服务条款',
      'terms.lead': '本页说明使用本网站与采购我们服务时的规则。具体项目的权利义务以双方签署的书面合同为准。',
      'terms.s1.title': '一、服务范围',
      'terms.s1.p1': '召唤机甲提供机器人场景服务，包括场景诊断、机型匹配、设备租赁或销售、现场部署、操作员配置与运维支持。我们不是机器人制造商，设备来自生态合作品牌。',
      'terms.s2.title': '二、询价与报价',
      'terms.s2.p1': '本网站提供的是询价入口，不构成要约。你在网站提交的需求与 AI 生成的方案建议均为参考信息，最终价格以书面报价单为准。',
      'terms.s3.title': '三、费用构成',
      'terms.s3.p1': '我们的报价按下列项目分项列出，不打包模糊计价：',
      'terms.s3.i1': '机器人使用费：按机型与实际数量计算。',
      'terms.s3.i2': '部署与调试费：现场勘测、安装、动线标定与安全确认。',
      'terms.s3.i3': '操作员费：按项目需求配置，按人天或服务周期计算。',
      'terms.s3.i4': '运维支持费：远程运维与现场支持的响应服务。',
      'terms.s3.i5': '运输与耗材：设备往返运输、运输保险与易损件更换。',
      'terms.s3.i6': '可选项目：定制外观涂装、专属内容编排、延长驻场等。',
      'terms.s3.p2': '报价单之外不产生额外收费。若现场条件与需求描述不符导致工作量变化，我们会在执行前书面告知并取得你的确认。',
      'terms.s4.title': '四、订单与交付',
      'terms.s4.p1': '确认报价并签署合同后订单生效。常规场景在合同生效后两周内完成部署，具体进场日期以合同约定为准。',
      'terms.s4.p2': '交付以现场调试完成、双方书面确认为准。你在验收时发现不符合约定标准的项目，由我们负责整改。',
      'terms.s5.title': '五、付款',
      'terms.s5.p1': '付款节点、币种、发票类型与开票信息以合同约定为准。长期项目支持按周期分期付款。',
      'terms.s6.title': '六、变更与取消',
      'terms.s6.p1': '项目执行前你可以提出变更或取消，是否产生费用取决于距进场日的时间与已实际发生的成本。',
      'terms.s6.p2': '已发生实际成本的部分（如设备调拨、定制加工、人员排期）按实际发生额结算。变更与取消的具体规则以合同为准，可对外承诺的量化标准列于下方。',
      'terms.s7.title': '七、知识产权',
      'terms.s7.p1': '本网站的文案、图形、界面与代码归我们所有。机器人设备的品牌、外观与相关知识产权归其权利人所有。你为项目提供的品牌素材仍归你所有，我们仅在项目范围内使用。',
      'terms.s8.title': '八、免责',
      'terms.s8.p1': '因不可抗力、政府行为、网络或电力中断等我们无法控制的原因导致的服务中断，我们不承担责任，但会尽力协助恢复并如实告知进展。',
      'terms.s9.title': '九、适用法律与争议解决',
      'terms.s9.p1': '本条款的适用法律、签约主体与争议解决方式，以双方签署的书面合同约定为准。',
      'terms.f.penalty': '违约金比例',
      'terms.f.law': '适用法律与签约主体',

      /* 服务等级与履约保障 */
      'sla.eyebrow': '履约保障',
      'sla.title': '服务等级与责任划分',
      'sla.lead': '这一页说明出问题时你找谁、多久有响应、责任怎么划分、有没有保险兜底。可对外承诺的量化指标在此列明。',
      'sla.s1.title': '一、支持渠道与工单流程',
      'sla.s1.i1': '服务期内提供专属对接人与支持热线，非服务时段走值班渠道。',
      'sla.s1.i2': '故障申报后生成工单，记录现象、时间与处理过程。',
      'sla.s1.i3': '远程可解决的问题远程处理；需要现场介入的，按约定时限派人到场。',
      'sla.s1.i4': '处理完成后由你确认关闭；未解决则工单保持开启并升级。',
      'sla.s2.title': '二、服务等级指标',
      'sla.s2.lead': '下列指标为对外承诺值。未列出的项目，以双方签署的合同约定为准。',
      'sla.s3.title': '三、责任划分',
      'sla.s3.lead': '按事件类型划分责任归属。',
      'sla.s3.h1': '情形',
      'sla.s3.h2': '责任方',
      'sla.s3.h3': '保险覆盖',
      'sla.s3.r1': '设备损坏（非人为）',
      'sla.s3.r1a': '由我们负责维修或更换，不向你计费。',
      'sla.s3.r1b': '由我方投保覆盖',
      'sla.s3.r2': '设备损坏（操作不当或第三方造成）',
      'sla.s3.r2a': '按合同约定的责任认定处理；属你方责任的，按定损金额赔偿。',
      'sla.s3.r2b': '按合同约定',
      'sla.s3.r3': '人身伤害',
      'sla.s3.r3a': '按事故调查结论确定责任方；我们负责我方人员在现场的作业安全。',
      'sla.s3.r3b': '公众责任险（如已投保）',
      'sla.s3.r4': '数据泄露',
      'sla.s3.r4a': '发生在我方系统侧的由我们承担；你方提供的设备或账号侧问题由你方承担。',
      'sla.s3.r4b': '按合同约定',
      'sla.s3.r5': '第三方知识产权纠纷',
      'sla.s3.r5a': '因设备本身引起的由我们协调品牌方处理；因你方提供的内容素材引起的由你方承担。',
      'sla.s3.r5b': '按合同约定',
      'sla.s4.title': '四、保险',
      'sla.s4.lead': '承保范围与保额以保单为准。',
      'sla.s4.p1': '你可以在签约前索取保单号码与承保范围说明的复印件，也可以要求将你列为附加被保险人。',
      'sla.s5.title': '五、未列明事项',
      'sla.s5.p1': '本页未列明的服务等级、赔付标准与责任限额，以双方签署的合同为准。我们不在此做出合同之外的承诺。',
      'sla.f.respond': '故障响应时限',
      'sla.f.uptime': '机器人可用率',
      'sla.f.swap': '备用机替换时限',
      'sla.f.operator': '操作员配置',
      'sla.f.penalty': '违约金比例',
      'sla.f.insCarrier': '承保公司',
      'sla.f.insPolicy': '保单号',
      'sla.f.insCoverage': '承保范围',
      'sla.f.insLimit': '保额',

      /* 首页信任区块 */
      'htt.eyebrow': '合作方式',
      'htt.title': '怎么交付、怎么收费，先讲清楚',
      'htt.lead': '从需求确认到现场运维的四步流程，费用按机器人、部署、操作员、运维分项列出，不做打包模糊报价。',
      'htt.link': '查看完整说明',
      'htt.aiNote': '提交内容会发送到我们的服务器用于生成方案建议；如果我们启用了大语言模型，该描述也会发送给模型服务商。',
      /* 收窄版：仅当服务端确认 llmEnabled === false 时由 trust.js 换用 */
      'htt.aiNoteLocal': '提交内容会发送到我们的服务器用于生成方案建议；我们未启用大语言模型，不会将其发送给任何第三方。'
    },

    en: {
      'meta.title': 'SUMMON MECHA — Robot Rental & Deployment | Events, Hotels, Malls | 6 Countries',
      'contact.quoteBtn': 'Get a Quote',
      'modal.sending': 'Sending…',
      'contact.quotePrefill': 'I would like a rental / purchase plan for {n}.',
      'hero.ctaQuote': 'Free Custom Quote',
      'hero.ctaBrowse': 'Browse Rent & Sale Plans',
      'meta.desc': 'Robot rental & deployment for events, hotels, malls and factories. A partner service network delivering across 6 countries / 51+ cities — humanoid, service & AI robots from 1-day rentals to full-time operation, operators included.',
      'faq.eyebrow': 'FAQ',
      'partner.trust': 'From 1-day rentals · local teams in 6 countries · 24/7 remote ops',
      'faq.title': 'About Robot Deployment Service',
      'faq.q1': 'Which regions do you cover?',
      'faq.a1': 'China hosts our HQ and direct team; local delivery and operations in the US, Japan, Singapore, the UAE and Saudi Arabia are carried out by certified partners in our service network, coordinated by HQ. Service scope covers 51+ cities: mainland China, the United States, Japan, Singapore, the UAE and Saudi Arabia.',
      'faq.q2': 'Do you manufacture robots?',
      'faq.a2': 'No. We are a deployment service operator integrating robots from global ecosystem partners, delivered as complete scenario packages.',
      'faq.q3': 'What types of robots do you provide?',
      'faq.a3': 'Humanoid, service, AI-interactive, industrial and commercial robots — plus robot customization and secondary development: appearance, voice and interactive features built to your brand.',
      'faq.q4': 'How fast can we go live?',
      'faq.a4': 'A consultant responds within 1 business day; standard scenarios deploy within two weeks — per event, per cycle or long-term.',
      'faq.q5': 'How do we start?',
      'faq.a5': 'Describe your scenario in the AI Summon console for an instant framework, or submit via the contact form.',
      'faq.q6': 'How is it priced?',
      'faq.a6': 'Quoted by robot count × service period, including deployment, operators and remote ops — no hidden fees.',
      'faq.q7': 'Do you offer short-term rentals? Daily rates?',
      'faq.a7': 'Yes — robot rental starts from a single day for events, including robots, operators and on-site support. Longer terms cost less per day.',
      'faq.q8': 'Local teams in the US and Japan?',
      'faq.a8': 'Yes — China is our HQ base; delivery and operations in the US, Japan and elsewhere are executed by local service-network partners, coordinated and quality-controlled by HQ.',
      'faq.q9': 'How do mall robot campaigns work?',
      'faq.a9': 'Delivered as a complete package — robot matching, campaign content, on-site operators and teardown. Mall robot campaigns support both single events and holiday residencies.',
      'faq.q10': 'Your company is young — why should we trust the service?',
      'faq.a10': 'Commercial robot deployment only became a scaled industry after 2023, with the embodied-AI boom; most dedicated operators are companies registered within the last two years — being young is the norm in this industry, not a weakness of ours. We are an industry-native team focused solely on robot deployment since the industry began. Reliability is guaranteed in verifiable ways: a checkable ICP filing, itemised quotes, a partner service network across 6 countries, and a four-step process with full records — start with a small single-event engagement to validate us.',
      'faq.q11': 'How is the requirement information we submit handled?',
      'faq.a11': 'The form collects only four fields: name, email, company and requirement. Your IP is stored only as a salted hash that cannot be reversed. With no large language model enabled, plan matching runs entirely on our own servers — no third-party transfer. See the Privacy & Data Protection page.',
      'faq.q12': 'Who is responsible if a robot fails on site?',
      'faq.a12': 'In-service operations include remote support and an on-site operator, so failures are handled on the spot. Equipment damaged by non-human causes is repaired or replaced by us at no cost to you. Liability splits and spare-unit replacement windows are itemised in the contract based on the SLA page framework.',
      'faq.q13': 'How is Summon Mecha different from robot makers or rental marketplaces?',
      'faq.a13': 'We neither manufacture robots nor resell devices. As a deployment service operator, Summon Mecha customises solutions to your scenario: cross-brand matching across 100+ robot models, tailored deployment and interactive content, and full packages with operators and maintenance. Costs are itemised by robot, deployment, operator and operations — the solution follows your scenario, not whatever is in stock.',
      'faq.q14': 'Can you customise a robot solution for our specific scenario?',
      'faq.a14': 'Yes — that is the core difference from plain rental. Customisation works on three levels: robot mix (cross-brand matching from 100+ models), deployment design (on-site flow, interaction points and safety zones), and content (voice scripts, exterior wraps and brand image). Common scenarios such as mall campaigns, hotel receptions and exhibition guiding have proven templates; for a brand-new scenario, describe it in the AI Summon console to get a solution framework, then a consultant refines it with you.',
      'faq.q15': 'What is scenario service? How is it different from just renting a robot?',
      'faq.a15': 'Renting a robot gets you a device; scenario service delivers an outcome — robots, operators, maintenance, on-site flow and content orchestration arrive as one package, configured to your business goal. Billing may be daily or per period, but what you receive is a complete solution. That is what the solution follows the scenario means.',

      'a11y.skip': 'Skip to content',
      'brand.cn': '召唤机甲',

      /* NAV */
      'nav.home': 'Home',
      'nav.solutions': 'Solutions',
      'nav.regions': 'Service Regions',
      'nav.partners': 'Partners',
      'nav.company': 'Company',
      'nav.contact': 'Contact Us',

      /* HERO */
      'hero.eyebrow': 'Global Robot Deployment Platform',
      'hero.h1a': 'One Call.',
      'hero.h1b': 'Robots Everywhere.',
      'hero.sub': 'One HQ dispatching a global service network across 6 countries and 51+ cities — intelligent robotics capability for your business, fast.',
      'hero.cta1': 'Explore Robots',
      'hero.cta2': 'Request A Solution',
      'hero.scenes': 'Real deployments',
      'hero.hint': 'Scroll',

      'scene.mall': 'Shopping Malls',
      'scene.hotel': 'Luxury Hotels',
      'scene.expo': 'International Exhibitions',
      'scene.event': 'Corporate Events',

      /* ROBOT CARDS（并入方案轮播） */
      'eco.1.name': 'Humanoid Robots', 'eco.1.en': 'Humanoid Robots',
      'eco.1.desc': 'Bipedal platforms for reception, guiding and brand engagement — an embodied face for your brand.',
      'eco.2.name': 'Service Robots', 'eco.2.en': 'Service Robots',
      'eco.2.desc': 'Delivery, cleaning, inspection and security running around the clock, replacing repetitive labour.',
      'eco.3.name': 'AI Interactive Robots', 'eco.3.en': 'AI Interactive Robots',
      'eco.3.desc': 'Multilingual conversation and emotive interaction that turn foot traffic into brand memory.',
      'eco.4.name': 'Industrial Robots', 'eco.4.en': 'Industrial Robots',
      'eco.4.desc': 'High-precision collaborative arms and flexible production lines with measurable throughput gains.',
      'eco.5.name': 'Custom Robots', 'eco.5.en': 'Custom Robots',
      'eco.5.desc': 'From livery and form factor to capability — a robot built specifically for your brand.',

      /* SOLUTIONS */
      'sol.eyebrow': 'Industry Solutions',
      'sol.title': 'Robotics Solutions For Every Industry',
      'sol.desc': 'One scenario, one deployable robotics solution — delivered and operated by our local service network.',
      'sol.tag.robot': 'Robot Matrix · Robots',
      'sol.prev': 'Previous',
      'sol.next': 'Next',
      'sol.1.tag': 'Retail',
      'sol.1.name': 'Retail Robot Experience',
      'sol.1.desc': 'Enhance customer engagement with intelligent robots.',
      'sol.2.tag': 'Hospitality',
      'sol.2.name': 'Hotel Concierge Robotics',
      'sol.2.desc': 'Intelligent service from check-in guidance to in-room delivery.',
      'sol.3.tag': 'Events',
      'sol.3.name': 'Exhibition Robot Guide',
      'sol.3.desc': 'Turn your booth into the centre of attention for visitors and press.',
      'sol.4.tag': 'Tourism',
      'sol.4.name': 'Tourism Interactive Performance',
      'sol.4.desc': 'Immersive cultural experiences powered by visitor-facing robots.',
      'sol.5.tag': 'Education',
      'sol.5.name': 'Education & Research Platform',
      'sol.5.desc': 'Programmable robotics platforms for campuses and laboratories.',
      'sol.6.tag': 'Enterprise',
      'sol.6.name': 'Enterprise Brand Showcase',
      'sol.6.desc': 'Communicate your brand’s technology vision through robotics.',

      /* AI SUMMON */
      'summon.eyebrow': 'AI Summon Center',
      'summon.title': 'One sentence. Your robot solution.',
      'summon.desc': 'AI combines the global robot ecosystem with local service networks to generate a deployable plan in real time.',
      'summon.label': 'Tell us your robot needs',
      'summon.placeholder': 'I need robots for a shopping mall opening event in New York.',
      'summon.btn': 'Generate Solution',
      'summon.try': 'Try',
      'summon.ex1': 'Mall opening in New York',
      'summon.ex2': 'Hotel reception upgrade in Dubai',
      'summon.ex3': 'Exhibition guide robots in Berlin',
      'summon.s1': 'I need robots for a shopping mall opening event in New York.',
      'summon.s2': 'I need to upgrade smart reception service for a luxury hotel in Dubai.',
      'summon.s3': 'I need three guide robots on site at an international exhibition in Berlin.',
      'summon.ready': 'Awaiting request',
      'summon.matching': 'Matching',
      'summon.done': 'Solution ready',
      'summon.r1': 'Recommended Robot',
      'summon.r2': 'Scenario',
      'summon.r3': 'Deployment',
      'summon.r4': 'Delivery',
      'summon.c1': 'Requirement parsing',
      'summon.c2': 'Global model matching',
      'summon.c3': 'Local network dispatch',
      'summon.c4': 'Solution generated',
      'summon.note': 'Demo preview. Production solutions are generated in real time from global robot availability and local partner networks, then confirmed by a solutions consultant.',

      /* NETWORK */
      'net.eyebrow': 'Global Network',
      'net.title': 'Global Robot Deployment Network',
      'net.desc': 'Wherever the robots come from, deployment and operations happen next to the customer.',
      'net.stat1': 'Robot Models',
      'net.stat2': 'Cities Served',
      'net.stat3': 'Countries Served',
      'net.stat4': 'Local Response',
      'net.stat4v': '24/7',
      'region.cn': 'China · Shanghai HQ',
      'region.us': 'United States · SF / LA / Austin / Dallas-Fort Worth / Houston / New York',
      'region.jp': 'Japan · Tokyo',
      'region.sg': 'Singapore',
      'region.me': 'Middle East · Dubai / Riyadh',
      'map.aria': 'Summon Mecha global deployment network map: headquarters in Shanghai; San Francisco, Los Angeles, Austin, Dallas-Fort Worth, Houston and New York in the United States; Tokyo, Singapore, Dubai and Riyadh',
      'map.cities': 'Shanghai HQ · San Francisco · Los Angeles · Austin · Dallas-Fort Worth · Houston · New York · Tokyo · Singapore · Dubai · Riyadh',

      /* PARTNERS */
      'partner.eyebrow': 'Partners',
      'partner.title': 'Bring robots on site with Summon Mecha',
      'partner.a.label': 'For Businesses',
      'partner.a.title': 'Need robots for your business?',
      'partner.a.desc': 'Request a solution.',
      'partner.a.btn': 'Request A Solution',
      'partner.a.p1': 'Scenario diagnosis and model matching',
      'partner.a.p2': 'Local deployment and on-site operations',
      'partner.a.p3': 'Flexible engagement by event or by term',
      'partner.b.label': 'For Robot Service Providers',
      'partner.b.title': 'Join our global robot partner network.',
      'partner.b.desc': 'Become a local delivery partner and take on global client demand.',
      'partner.b.btn': 'Become A Partner',
      'partner.b.p1': 'Access to global client demand',
      'partner.b.p2': 'Robot resources and technical support',
      'partner.b.p3': 'Co-branding and market exposure',

      /* COMPANY */
      'company.eyebrow': 'Company',
      'company.lead': 'A global operator of commercial robot deployment',
      'company.body': 'Summon Mecha connects businesses with intelligent robots through AI matching, global robot partners, and local deployment networks — turning robotics into commercial reality, fast.',
      'company.tag1': 'AI Matching',
      'company.tag2': 'Global Robot Partners',
      'company.tag3': 'Local Deployment Networks',

      /* FOOTER */
      'footer.tag1': 'Global Robot Deployment Platform',
      'footer.tag2': 'Global Robot Deployment Platform',
      'footer.c1': 'Solutions', 'footer.c1a': 'Scenario Solutions', 'footer.c1b': 'Service Regions', 'footer.c1c': 'AI Solution Matching',
      'footer.c3': 'Company', 'footer.c3a': 'About Us', 'footer.c3b': 'Global Network', 'footer.c3c': 'Become A Partner',
      'footer.c4': 'Contact', 'footer.c4biz': 'Business', 'footer.c4coop': 'Partnership', 'footer.c4c': 'Contact Us',
      'footer.rights': '© 2026 SUMMON MECHA. All rights reserved.',

      /* MODAL */
      'modal.label': 'For Businesses',
      'modal.labelPartner': 'For Robot Service Providers',
      'modal.title': 'Contact Us',
      'modal.titlePartner': 'Join The Global Robot Network',
      'modal.sub': 'Tell us what you need. A solutions consultant will respond within one business day.',
      'modal.subPartner': 'Tell us what you deliver. Our ecosystem team will respond within two business days.',
      'modal.name': 'Name', 'modal.namePh': 'Your name',
      'modal.company': 'Company', 'modal.companyPh': 'Company name',
      'modal.email': 'Email', 'modal.emailPh': 'name@company.com',
      'modal.msg': 'Requirements', 'modal.msgPh': 'e.g. I need robots for a shopping mall opening event in New York.',
      'modal.msgPartner': 'Capabilities', 'modal.msgPartnerPh': 'e.g. We provide on-site robot operations in 5 German cities.',
      'modal.cancel': 'Cancel',
      'modal.submit': 'Submit',
      'modal.submitPartner': 'Submit Application',
      'modal.errName': 'Please enter your name',
      'modal.errEmail': 'Please enter a valid email address',
      'toast.ok': 'Received. A solutions consultant will contact you within 1 business day.',
      'toast.okPartner': 'Application submitted. Our ecosystem team will contact you within 2 business days.',
      'toast.fail': 'Submission failed. Please try again, or email {email} directly.',
      'toast.failPartner': 'Application failed. Please try again, or email {email} directly.',
      'modal.fail': 'Submission failed. Your text is still in the form. Please retry, or email {email}.',
      'modal.failPartner': 'Application failed. Your text is still in the form. Please retry, or email {email}.',

      /* ── Documentation pages (trust / privacy / terms / SLA) ─────────
         Page dimension: doc pages declare themselves via <html data-page="…">,
         and apply() uses it to pick page.<name>.title / .desc for document.title.
         Pages without data-page (the homepage) behave exactly as before. */
      'page.trust.title': 'Trust & Compliance | Legal Entity, Credentials, Delivery Process | SUMMON MECHA',
      'page.trust.desc': 'Corporate identity, credentials, delivery process, client cases and verification links. Unconfigured registry data is not shown, never estimated.',
      'page.privacy.title': 'Privacy & Data Protection | SUMMON MECHA',
      'page.privacy.desc': 'What we collect, how we use it, where it is stored, how AI processing and third-party transfers work, and how to access, correct or delete your information.',
      'page.terms.title': 'Terms of Service | SUMMON MECHA',
      'page.terms.desc': 'Quotation, pricing, cost breakdown, delivery, payment, change and cancellation rules for SUMMON MECHA robotics deployment services, plus IP and liability notes.',
      'page.sla.title': 'Service Levels & Assurance | Response, Liability, Insurance | SUMMON MECHA',
      'page.sla.desc': 'Support channels and ticket workflow, service level targets, and how liability is allocated for equipment damage, personal injury and data breach, including insurance cover.',

      /* Doc page shell */
      'doc.home': 'Back to home',
      'doc.langAria': 'Switch language',
      'doc.updated': 'Last updated: ',
      'doc.cta': 'Get a plan and quote',
      'doc.legal': 'Legal & compliance',
      'doc.pending': 'Corporate and certification details are governed by official registries; specific commitments are governed by the signed contract.',
      'a11y.docNav': 'Documentation navigation',

      /* Trust centre */
      'trust.eyebrow': 'Trust & Compliance',
      'trust.title': 'Who we are, and how robots get to your site',
      'trust.lead': 'We are not a robot manufacturer and not a robot marketplace — we are the scenario deployment operator that brings robots on site. This page covers how we work, how we deliver, and the company information you can verify yourself.',
      'trust.who.title': 'What we do',
      'trust.who.p1': 'Scenario diagnosis and model matching: we select from site layout, peak footfall and interaction goals — not from whatever is in stock.',
      'trust.who.p2': 'Local deployment and on-site operations: robots, operators and spare parts arrive with the project, and someone comes on site when something breaks.',
      'trust.who.p3': 'Flexible by event or by period: from one-day rentals to long-term residency, across rental, purchase and custom builds.',
      'trust.flow.title': 'Delivery process',
      'trust.flow.lead': 'Four steps from requirement to site, each with a deliverable you can sign off.',
      'trust.flow.s1.t': 'Scenario diagnosis',
      'trust.flow.s1.d': 'Within 1 business day of your submission, a consultant confirms site conditions, footfall scale and interaction goals.',
      'trust.flow.s2.t': 'Model matching and quote',
      'trust.flow.s2.d': 'We propose robot models and an itemised cost sheet (robots, deployment, operators, operations listed separately). Contract follows on confirmation.',
      'trust.flow.s3.t': 'Deployment and commissioning',
      'trust.flow.s3.d': 'Standard scenarios are on site within two weeks: commissioning, route calibration and safety sign-off.',
      'trust.flow.s4.t': 'Operations and review',
      'trust.flow.s4.d': 'Remote operations plus on-site support during the term, with a performance review after the project closes.',
      'trust.trans.title': 'Our commitments',
      'trust.trans.i1': 'Commitments go in the contract: availability, response times and compensation standards are set out in writing, never agreed verbally.',
      'trust.trans.i2': 'We collect only what is necessary: name, email, company and requirement — four fields. IP addresses are kept only in an irreversible encrypted form.',
      'trust.trans.i3': 'No third-party transfer by default. AI matching runs on a local rule engine on our own servers; with no large language model enabled, no data leaves for a third party.',
      'trust.trans.i4': 'You can verify it yourself. Our legal entity, credentials and third-party review links are listed on this page — you do not have to take our word for it.',
      'trust.trans.i5': 'Itemised quotes. Costs are broken out by robot, deployment, operator and operations. We do not quote in an opaque lump sum.',
      'trust.trans.i6': 'Checkable filing: the ICP number at the bottom of the page can be independently verified in the MIIT filing system (beian.miit.gov.cn).',
      'trust.entity.title': 'Legal entity and credentials',
      'trust.entity.lead': 'The following is governed by official registry and issuing-authority records.',
      'trust.cred.title': 'Certifications',
      'trust.verify.title': 'Independent verification',
      'trust.verify.lead': 'These are independent lookup entries on external platforms. Their content is maintained by those platforms, not by us.',
      'trust.cases.title': 'Client cases',
      'trust.cases.lead': 'To protect client confidentiality, some cases appear anonymised by industry and scale. Cases we may name publicly are credited to the client.',
      'trust.team.title': 'Core team',
      'trust.team.lead': 'The people accountable for solution design, delivery and operations.',
      'trust.f.legalName': 'Registered name',
      'trust.f.creditCode': 'Unified social credit code',
      'trust.f.address': 'Registered address',
      'trust.f.founded': 'Founded',
      'trust.f.legalRep': 'Legal Representative',
      'trust.f.credName': 'Certification',
      'trust.f.credNo': 'Certificate no.',
      'trust.f.credIssuer': 'Issued by',
      'trust.f.credValid': 'Valid until',
      'trust.f.caseClient': 'Client',
      'trust.f.caseIndustry': 'Industry',
      'trust.f.caseRegion': 'Region',
      'trust.f.casePeriod': 'Service period',
      'trust.f.caseResult': 'Outcome',
      'trust.f.teamName': 'Name',
      'trust.f.teamRole': 'Role',
      'trust.f.teamBio': 'Background',
      'trust.f.bizPhone': 'Business phone',
      'trust.f.bizEmail': 'Business email',
      'trust.f.coopEmail': 'Partnership email',

      /* Privacy & data protection */
      'privacy.eyebrow': 'Privacy & Data Protection',
      'privacy.title': 'How we handle your information',
      'privacy.lead': 'This page explains what we collect, why, where it is stored, who may see it, and what you can ask us to do.',
      'privacy.s1.title': '1. What we collect',
      'privacy.s1.p1': 'We collect information only when you submit a requirement, apply to partner with us, or use AI plan matching.',
      'privacy.s1.i1': 'Contact form: name, email, company and requirement description — all entered by you.',
      'privacy.s1.i2': 'Technical record: a salted hash of your IP address (it cannot be reversed to the original IP), browser identifier, referring page and page language.',
      'privacy.s1.i3': 'AI plan matching: the requirement text you type.',
      'privacy.s1.p2': 'We do not collect identity documents, payment details, biometric data or precise location, and we use no third-party advertising or analytics scripts.',
      'privacy.s1.p3': 'This site is intended for businesses and organizations. We do not knowingly collect personal information from minors. If you are under 14, please do not submit information; guardians may contact us to have it deleted.',
      'privacy.s2.title': '2. How we use it',
      'privacy.s2.i1': 'To contact you and respond to your requirement — the primary and only purpose of collection.',
      'privacy.s2.i2': 'To route and prioritise the requirement to the right consultant.',
      'privacy.s2.i3': 'To measure which channels produce enquiries, based on referring page and language. This is aggregate, not personal profiling.',
      'privacy.s2.p1': 'We do not use your information for automated decision-making, and we do not sell, rent or otherwise provide it to third parties for their own marketing.',
      'privacy.s2.p2': 'If you prefer not to receive follow-up communication based on your submission, reply to any of our emails and we will stop contacting you and handle your data under Section 6.',
      'privacy.s3.title': '3. About cookies',
      'privacy.s3.p1': 'The public pages of this site set no cookies and use no tracking pixels or third-party analytics scripts.',
      'privacy.s3.p2': 'We store exactly one setting in your browser local storage: your language preference (key summon-mecha-lang). It contains no personal information, is never sent to our servers, and you can clear it at any time in your browser.',
      'privacy.s3.p3': 'Only the administration console uses a session cookie (HttpOnly, SameSite=Strict). It applies to administrators only and is unrelated to visitors.',
      'privacy.s4.title': '4. Storage and security',
      'privacy.s4.i1': 'Enquiry data is stored on servers we control. It does not enter a third-party CRM or cloud spreadsheet.',
      'privacy.s4.i2': 'All transport uses HTTPS. Storage is backed up automatically every day, with backups kept in the same domain as the primary store.',
      'privacy.s4.i3': 'The console requires a passphrase, login attempts are rate-limited, and every successful and failed login is written to an audit log.',
      'privacy.s4.p1': 'We apply reasonable technical measures to protect data, but no system is absolutely secure. If a data incident occurs that could affect your rights, we will notify you as required by law.',
      'privacy.s5.title': '5. AI processing and third-party transfer',
      'privacy.s5.p1': 'AI plan matching runs on a local rule engine on our own servers. By default your requirement text does not leave our servers.',
      'privacy.s5.static': 'If we enable a large language model service, the requirement text you enter is sent to that model provider to generate suggestions; the name, email and company from the form are not sent with it. You can confirm the current state with us using the contact details below.',
      'privacy.s5.local': 'This deployment has no large language model enabled. Your requirement text is processed only by the local rule engine and is not sent to any third party.',
      'privacy.s5.i1': 'We may enable an internal notification that pushes new enquiries (name, email, company and requirement) to a receiving endpoint we designate, so we can follow up promptly. That endpoint may be a third-party collaboration tool. This is off by default.',
      'privacy.s5.p2': 'Beyond the cases above, we do not transfer your information to third parties unless compelled by law.',
      'privacy.s6.title': '6. Retention and deletion',
      'privacy.s6.p1': 'Enquiry data is retained for 24 months after the last interaction and deleted after manual review once that period expires. Records relating to signed clients are retained for the periods required by contract and tax regulation.',
      'privacy.s6.p2': 'You may ask us to access, correct or delete your information at any time. Email the address below and we will respond and act within 15 business days.',
      'privacy.s7.title': '7. Cross-border transfer',
      'privacy.s7.p1': 'We serve multiple countries and store enquiry data centrally on the servers of our principal operating entity, which may involve cross-border transfer. If your jurisdiction imposes additional requirements, please contact us before submitting information.',
      'privacy.s8.title': 'Updates & Contact',
      'privacy.s8.p1': 'For any question about this policy, or to exercise the rights above, contact:',
      'privacy.s8.p0': 'When this policy is updated, we publish it on this page and refresh the "Last updated" date at the top. If a change materially affects your rights, we will highlight it at the top of this page at least 14 days before it takes effect.',
      'privacy.f.dpo': 'Data protection contact',

      /* Terms of service */
      'terms.eyebrow': 'Terms of Service',
      'terms.title': 'Terms of service',
      'terms.lead': 'This page sets out the rules for using this website and purchasing our services. Rights and obligations for a specific project are governed by the signed written contract.',
      'terms.s1.title': '1. Scope of service',
      'terms.s1.p1': 'SUMMON MECHA provides robotics scenario services: scenario diagnosis, model matching, equipment rental or sale, on-site deployment, operator staffing and operational support. We are not a robot manufacturer; equipment comes from ecosystem partner brands.',
      'terms.s2.title': '2. Enquiries and quotes',
      'terms.s2.p1': 'This website is an enquiry channel and does not constitute an offer. Requirements you submit and plan suggestions generated by AI are reference information only; the final price is the written quotation.',
      'terms.s3.title': '3. Cost structure',
      'terms.s3.p1': 'Our quotes are itemised as follows rather than bundled into an opaque figure:',
      'terms.s3.i1': 'Robot usage: priced by model and actual quantity.',
      'terms.s3.i2': 'Deployment and commissioning: site survey, installation, route calibration and safety sign-off.',
      'terms.s3.i3': 'Operators: staffed to project need, charged per person-day or per service period.',
      'terms.s3.i4': 'Operational support: remote operations and on-site response.',
      'terms.s3.i5': 'Transport and consumables: equipment movement both ways, transit insurance and replacement of wear parts.',
      'terms.s3.i6': 'Optional items: custom livery, bespoke content programming, extended residency.',
      'terms.s3.p2': 'No charges arise outside the quotation. If site conditions differ from the stated requirement and change the scope of work, we will notify you in writing and obtain your confirmation before proceeding.',
      'terms.s4.title': '4. Orders and delivery',
      'terms.s4.p1': 'An order takes effect once the quote is confirmed and the contract is signed. Standard scenarios are deployed within two weeks of contract effectiveness; the exact on-site date is as agreed in the contract.',
      'terms.s4.p2': 'Delivery is complete when on-site commissioning is finished and confirmed in writing by both parties. Any item you identify at acceptance as not meeting the agreed standard is corrected by us.',
      'terms.s5.title': '5. Payment',
      'terms.s5.p1': 'Payment milestones, currency, invoice type and billing details are as agreed in the contract. Long-term projects support payment in instalments by period.',
      'terms.s6.title': '6. Changes and cancellation',
      'terms.s6.p1': 'You may request a change or cancellation before the project starts. Whether a charge applies depends on how close the date is to mobilisation and on costs already incurred.',
      'terms.s6.p2': 'Costs already incurred — equipment transfer, custom fabrication, crew scheduling — are settled at actual amount. Detailed change and cancellation rules are governed by the contract; quantifiable commitments we can make publicly are listed below.',
      'terms.s7.title': '7. Intellectual property',
      'terms.s7.p1': 'The text, graphics, interface and code of this website belong to us. Robot brands, appearance and related intellectual property belong to their respective owners. Brand assets you provide for a project remain yours; we use them only within the scope of that project.',
      'terms.s8.title': '8. Limitation of liability',
      'terms.s8.p1': 'We are not liable for service interruption caused by force majeure, government action, or network or power failures beyond our control, but we will make reasonable efforts to restore service and report progress honestly.',
      'terms.s9.title': '9. Governing law and disputes',
      'terms.s9.p1': 'The governing law, contracting entity and dispute resolution method for these terms are as agreed in the signed written contract.',
      'terms.f.penalty': 'Liquidated damages',
      'terms.f.law': 'Governing law and contracting entity',

      /* Service levels */
      'sla.eyebrow': 'Performance Guarantees',
      'sla.title': 'Service levels and liability',
      'sla.lead': 'This page covers who you contact when something breaks, how fast you get a response, how liability is allocated, and whether insurance backs it. Quantifiable commitments we can make publicly are listed here.',
      'sla.s1.title': '1. Support channels and ticket workflow',
      'sla.s1.i1': 'During the service term you get a dedicated contact and a support line, with an on-call channel outside service hours.',
      'sla.s1.i2': 'A fault report opens a ticket recording the symptom, the time and the handling steps.',
      'sla.s1.i3': 'Anything resolvable remotely is handled remotely; where on-site attendance is required, we dispatch within the agreed time.',
      'sla.s1.i4': 'You confirm closure once resolved. Unresolved tickets stay open and are escalated.',
      'sla.s2.title': '2. Service level targets',
      'sla.s2.lead': 'The targets below are public commitments. For anything not listed, the signed contract governs.',
      'sla.s3.title': '3. Allocation of liability',
      'sla.s3.lead': 'Liability is allocated by type of event.',
      'sla.s3.h1': 'Event',
      'sla.s3.h2': 'Liable party',
      'sla.s3.h3': 'Insurance',
      'sla.s3.r1': 'Equipment damage (not human-caused)',
      'sla.s3.r1a': 'We repair or replace at our cost, with no charge to you.',
      'sla.s3.r1b': 'Covered by our policy',
      'sla.s3.r2': 'Equipment damage (misoperation or third party)',
      'sla.s3.r2a': 'Handled per the contractual liability determination; where liability is yours, compensation follows the assessed loss.',
      'sla.s3.r2b': 'As per contract',
      'sla.s3.r3': 'Personal injury',
      'sla.s3.r3a': 'Liability follows the incident investigation. We are responsible for the on-site safety of our own personnel.',
      'sla.s3.r3b': 'Public liability (where insured)',
      'sla.s3.r4': 'Data breach',
      'sla.s3.r4a': 'Breaches on our systems are ours; issues on equipment or accounts you provide are yours.',
      'sla.s3.r4b': 'As per contract',
      'sla.s3.r5': 'Third-party IP dispute',
      'sla.s3.r5a': 'Claims arising from the equipment itself are coordinated by us with the brand owner; claims arising from content you supply are yours.',
      'sla.s3.r5b': 'As per contract',
      'sla.s4.title': '4. Insurance',
      'sla.s4.lead': 'Cover and limits are governed by the policy.',
      'sla.s4.p1': 'Before signing you may request a copy of the policy number and schedule of cover, and may ask to be named as an additional insured.',
      'sla.s5.title': '5. Matters not listed',
      'sla.s5.p1': 'Service levels, compensation standards and liability limits not listed on this page are governed by the signed contract. We make no commitment here beyond it.',
      'sla.f.respond': 'Fault response time',
      'sla.f.uptime': 'Robot availability',
      'sla.f.swap': 'Replacement unit time',
      'sla.f.operator': 'Operator staffing',
      'sla.f.penalty': 'Liquidated damages',
      'sla.f.insCarrier': 'Insurer',
      'sla.f.insPolicy': 'Policy number',
      'sla.f.insCoverage': 'Scope of cover',
      'sla.f.insLimit': 'Limit of indemnity',

      /* Homepage trust band */
      'htt.eyebrow': 'How We Work',
      'htt.title': 'How we deliver, and how we charge — up front',
      'htt.lead': 'Four steps from requirement to on-site operations, with costs itemised by robot, deployment, operators and operations — never an opaque lump sum.',
      'htt.link': 'See the full details',
      'htt.aiNote': 'What you submit is sent to our servers to generate suggestions. If we have enabled a large language model, that text is also sent to the model provider.',
      'htt.aiNoteLocal': 'What you submit is sent to our servers to generate suggestions. We have no large language model enabled, so it is not sent to any third party.'
    },

    ja: {
      'meta.title': 'SUMMON MECHA — ロボットレンタル・導入実装｜イベント・ホテル・商業施設 6か国対応',
      'contact.quoteBtn': '見積もり取得',
      'modal.sending': '送信中…',
      'contact.quotePrefill': '「{n}」のレンタル・購入プランと見積もりを知りたい。',
      'hero.ctaQuote': '無料カスタム見積',
      'hero.ctaBrowse': 'レンタル・販売プランを見る',
      'meta.desc': 'ロボットレンタル・導入実装サービス。受付・展示会・ホテル・商業施設・工場まで、6か国のサービスネットワークが51以上の都市に対応。1日から契約、最短2週間で導入、オペレーター込み。',
      'faq.eyebrow': 'よくある質問',
      'partner.trust': '1日からのレンタル · 6か国の現地チーム · 24/7遠隔監視',
      'faq.title': 'ロボット実装サービスについて',
      'faq.q1': '対応地域は？',
      'faq.a1': '中国は本社と直営チームの所在地。米国・日本・シンガポール・UAE・サウジアラビアでの現地導入・運用は、認証パートナーによるサービスネットワークが担当し、本社が一元調整します。サービス提供エリアは51以上の都市に及びます。',
      'faq.q2': 'ロボットの製造もしていますか？',
      'faq.a2': 'いいえ。当社は実装サービスオペレーターであり、世界のパートナーロボットを統合し、シーン別にパッケージ提供します。',
      'faq.q3': 'どんなロボットを提供しますか？',
      'faq.a3': 'ヒューマノイド、サービス、AI対話、産業用、業務用ロボットに加え、ロボットカスタマイズと二次開発（外装・音声・インタラクション）にも対応します。',
      'faq.q4': '導入までどのくらい？',
      'faq.a4': 'お問い合わせ後1営業日以内にご連絡。標準シーンは2週間以内に導入、イベント・期間・長期契約に対応します。',
      'faq.q5': '開始方法は？',
      'faq.a5': 'AIマッチングコンソールにシーンを入力すると即時に枠組みが得られます。またはフォームからご依頼ください。',
      'faq.q6': '費用は？',
      'faq.a6': 'ロボット台数×サービス期間で見積もり。導入・オペレーター・遠隔監視込みで追加費用はありません。',
      'faq.q7': '短期レンタルは可能ですか？',
      'faq.a7': '可能です。ロボットレンタルはイベント用途なら1日から契約でき、ロボット・オペレーター・当日サポート込み。長期ほど日単価が下がります。',
      'faq.q8': 'アメリカや日本にも現地チームは？',
      'faq.a8': 'あります。中国は本社所在地であり、米国・日本などでの導入・運用は現地サービスネットワークのパートナーが実行し、本社が調整と品質管理を担当します。',
      'faq.q9': '商業施設でのロボットイベントはどう実施しますか？',
      'faq.a9': 'ロボット選定・イベント演出・現場オペレーター・撤収まで一括提供。単発イベントも祝日期間の常駐も対応できます。',
      'faq.q10': '設立が浅い会社ですが、サービスの信頼性はどう担保しますか？',
      'faq.a10': '商用ロボットの現場導入サービスは、2023年以降のエンボディッドAI勃興によって規模化した新しい業界です。専門事業者の多くは直近2年以内に設立された新会社であり、若さはこの業界の常態であって弱点ではありません。当社は業界創成期からロボット導入一筋のネイティブチームです。信頼性は検証可能な形で担保します。ICP届出は公表確認可能、費用は項目別の透明な見積もり、6か国のサービスネットワーク、4ステップの記録残存する工程。まず単発イベントの小規模案件からご検証いただけます。',
      'faq.q11': '申し込みた情報はどのように扱われますか？',
      'faq.a11': 'フォームが収集するのは氏名・メール・会社・ご要件の4項目のみ。IPは復元不可のソルト付きハッシュでのみ保存し、大規模言語モデル無効時はマッチング処理をすべて自社サーバー内で完結し、第三者への送信は発生しません。詳細はプライバシーページをご覧ください。',
      'faq.q12': '現場でロボットが故障したら誰の責任ですか？',
      'faq.a12': '運用期間にはリモートサポートと現場オペレーターが含まれ、故障には即時に対応します。人為ではない破損は当社が修理・交換し、貴社への請求は発生しません。責任分担と予備機の交換期限は、SLAページの枠組みに基づき契約で項目ごとに定めます。',
      'faq.q13': '召唤机甲はロボットメーカーやレンタルモールと何が違いますか？',
      'faq.a13': '当社はロボットを製造せず、販売も行いません。シーン導入サービス事業者として、召唤机甲はシーンのご要望に合わせてソリューションをカスタマイズします。100以上の機種からブランドを問わずマッチングし、導入方法やインタラクション内容も調整。オペレーターと保守を含むパッケージで提供し、費用はロボット・導入・オペレーター・運用に項目分けして明示します。在庫から選ぶのではなく、シーンに合わせて方案を構築します。',
      'faq.q14': '当社のシーンに合わせてロボット提案をカスタマイズできますか？',
      'faq.a14': 'できます。それが単なるレンタルとの核心的な違いです。カスタマイズは3層で行います：機種構成（100以上の機種からブランドを問わずマッチング）、導入設計（動線・インタラクション位置・安全エリア）、コンテンツ（音声台本・外装ラッピング・ブランドイメージ）。商業施設イベント、ホテル接客、展示会ガイドなどの定番シーンには実績テンプレートがあり、新しいシーンでもAIマッチングでまず骨子を作り、担当者が詰めます。',
      'faq.q15': '「シーンサービス」とは？ロボットを1台借りるのと何が違いますか？',
      'faq.a15': 'レンタルで得られるのは設備です。シーンサービスで届くのは結果——ロボット・オペレーター・保守・動線と演出を一括で現場に持ち込み、貴社の業務目標に合わせて構成します。課金は日単位・期間単位でも、受け取るのは完全なソリューションです。それが「シーンに合わせて提案を作る」ということです。',

      'a11y.skip': '本文へスキップ',
      'brand.cn': '召唤机甲',

      /* NAV */
      'nav.home': 'ホーム',
      'nav.solutions': 'ソリューション',
      'nav.regions': 'サービス地域',
      'nav.partners': 'パートナー',
      'nav.company': '会社情報',
      'nav.contact': 'お問い合わせ',

      /* HERO */
      'hero.eyebrow': 'グローバルロボット実装プラットフォーム',
      'hero.h1a': '一言で、',
      'hero.h1b': 'ロボットが即参戦',
      'hero.sub': '本社がグローバルサービスネットワークを調整、6か国・51以上の都市をカバー。企業にインテリジェントなロボットサービス力を迅速に。',
      'hero.cta1': 'ロボットを見る',
      'hero.cta2': 'ソリューションを依頼',
      'hero.scenes': '実導入シーン',
      'hero.hint': 'スクロール',

      'scene.mall': 'ショッピングモール',
      'scene.hotel': '高級ホテルのロビー',
      'scene.expo': '国際テクノロジー展示会',
      'scene.event': '企業イベント会場',

      /* ROBOT CARDS（ソリューションカルーセルに統合） */
      'eco.1.name': 'ヒューマノイドロボット', 'eco.1.en': 'Humanoid Robots',
      'eco.1.desc': '二足歩行構造で受付・案内・ブランドインタラクションを担当。ブランドに具身体現型の顔を与えます。',
      'eco.2.name': 'サービスロボット', 'eco.2.en': 'Service Robots',
      'eco.2.desc': '配膳・清掃・巡回・警備を24時間安定稼働。反復的な人手を直接代替します。',
      'eco.3.name': 'AIインタラクティブロボット', 'eco.3.en': 'AI Interactive Robots',
      'eco.3.desc': '多言語対話と感情表現豊かなインタラクションで、来場者をブランドの記憶に変えます。',
      'eco.4.name': '産業用ロボット', 'eco.4.en': 'Industrial Robots',
      'eco.4.desc': '高精度協働ロボットアームとフレキシブル生産ラインで、生産性と歩留まりを向上。',
      'eco.5.name': 'カスタムロボット', 'eco.5.en': 'Custom Robots',
      'eco.5.desc': '外装カラーリングから能力構成まで、ブランド専用のロボットをオーダーメイドで。',

      /* SOLUTIONS */
      'sol.eyebrow': '業界別ソリューション',
      'sol.title': 'ロボットシーン別ソリューション',
      'sol.desc': 'ひとつのシーンに、ひとつの実装可能なロボットサービス提案。現地サービスネットワークが導入・運用まで担います。',
      'sol.tag.robot': 'ロボットマトリクス · Robots',
      'sol.prev': '前へ',
      'sol.next': '次へ',
      'sol.1.tag': '商業小売 · Retail',
      'sol.1.name': 'モールでのロボット体験',
      'sol.1.desc': '来店客の参加度とブランド体験を高めます。',
      'sol.2.tag': 'ホテル · Hospitality',
      'sol.2.name': 'ホテルのスマート接客',
      'sol.2.desc': 'チェックイン案内から客室配送まで一貫したスマートサービス。',
      'sol.3.tag': '展示会 · Events',
      'sol.3.name': '展示会ロボットガイド',
      'sol.3.desc': 'ブースを会場の注目の的にし、来場者とメディアを集客。',
      'sol.4.tag': '観光・エンタメ · Tourism',
      'sol.4.name': '観光インタラクティブ公演',
      'sol.4.desc': 'ロボットが来場者と交流し、没入型の観光体験を創出。',
      'sol.5.tag': '教育・研究 · Education',
      'sol.5.name': '教育・研究プラットフォーム',
      'sol.5.desc': '大学・研究機関向けのプログラマブルロボット基盤。',
      'sol.6.tag': '企業展示 · Enterprise',
      'sol.6.name': '企業ブランドのテック展示',
      'sol.6.desc': 'ロボットでブランドの技術力と未来感を表現します。',

      /* AI SUMMON */
      'summon.eyebrow': 'AI サモンセンター',
      'summon.title': '一言で、あなたのロボット提案を',
      'summon.desc': 'AIがグローバルなロボットリソースと現地サービスネットワークを組み合わせ、実行可能な導入提案をリアルタイムに生成します。',
      'summon.label': 'ロボットのニーズを記入',
      'summon.placeholder': 'ニューヨークのモール開業イベント用にロボットが必要です。',
      'summon.btn': '提案を生成',
      'summon.try': '例：',
      'summon.ex1': 'NYモールの開業イベント',
      'summon.ex2': 'ドバイのホテル接客アップグレード',
      'summon.ex3': 'ベルリン展示会の案内ロボット',
      'summon.s1': 'ニューヨークのモール開業イベント用にロボットが必要です。',
      'summon.s2': 'ドバイの高級ホテルのスマート接客をアップグレードしたい。',
      'summon.s3': 'ベルリンの国際展示会で案内ロボットが3台必要です。',
      'summon.ready': '提案待ち',
      'summon.matching': 'AIマッチング中',
      'summon.done': '提案の生成完了',
      'summon.r1': '推奨ロボット',
      'summon.r2': '適用シーン',
      'summon.r3': '導入方式',
      'summon.r4': '提供形態',
      'summon.c1': 'ニーズ解析',
      'summon.c2': 'グローバル機種マッチング',
      'summon.c3': '現地サービス網の手配',
      'summon.c4': '提案の生成',
      'summon.note': 'デモプレビュー：本番の提案はAIがグローバルなロボット稼働状況と現地サービス網をもとにリアルタイム生成し、ソリューションコンサルタントが確認します。',

      /* NETWORK */
      'net.eyebrow': 'グローバルネットワーク',
      'net.title': '世界のロボットサービスネットワーク',
      'net.desc': 'ロボットの出身地にかかわらず、導入と運用はお客様のすぐそばで行われます。',
      'net.stat1': '選択可能な機種',
      'net.stat2': 'サービス提供都市',
      'net.stat3': 'サービス国',
      'net.stat4': '現地対応',
      'net.stat4v': '24/7',
      'region.cn': '中国 · 上海本社',
      'region.us': 'アメリカ · サンフランシスコ / ロサンゼルス / オースティン / ダラス・フォートワース / ヒューストン / ニューヨーク',
      'region.jp': '日本 · 東京',
      'region.sg': 'シンガポール',
      'region.me': '中東 · ドバイ / リヤド',
      'map.aria': 'サモンメカのグローバルサービスネットワークマップ：本社は上海、アメリカはサンフランシスコ・ロサンゼルス・オースティン・ダラス・フォートワース・ヒューストン・ニューヨーク、日本は東京、シンガポール、中東はドバイとリヤド',
      'map.cities': '上海本社 · サンフランシスコ · ロサンゼルス · オースティン · ダラス・フォートワース · ヒューストン · ニューヨーク · 東京 · シンガポール · ドバイ · リヤド',

      /* PARTNERS */
      'partner.eyebrow': 'パートナー',
      'partner.title': 'サモンメカとともに、ロボットを現場へ',
      'partner.a.label': '企業のお客様',
      'partner.a.title': 'ロボット導入をお考えですか？',
      'partner.a.desc': 'お問い合わせから提案取得へ。',
      'partner.a.btn': 'コンサルタントに相談',
      'partner.a.p1': 'シーン診断と機種マッチング',
      'partner.a.p2': '現地導入とオンサイト運用',
      'partner.a.p3': '単発イベント / 期間契約の柔軟対応',
      'partner.b.label': 'ロボットサービス事業者',
      'partner.b.title': 'グローバルロボットパートナーネットワークへ参加。',
      'partner.b.desc': '現地デリバリーパートナーとして、世界中のニーズに対応。',
      'partner.b.btn': 'パートナーに応募',
      'partner.b.p1': 'グローバル顧客ニーズとのマッチング',
      'partner.b.p2': '機種リソースと技術サポート',
      'partner.b.p3': '共同ブランディングと市場露出',

      /* COMPANY */
      'company.eyebrow': '会社情報',
      'company.lead': '商用ロボット導入サービスのグローバル・オペレーター',
      'company.body': 'サモンメカはAIマッチング、グローバルなロボットパートナーと現地サービスネットワークにより、企業のロボット商用実装を迅速に実現します。',
      'company.tag1': 'AIマッチング',
      'company.tag2': 'グローバルロボットネットワーク',
      'company.tag3': '現地サービス網',

      /* FOOTER */
      'footer.tag1': 'グローバルロボット実装プラットフォーム',
      'footer.tag2': 'Global Robot Deployment Platform',
      'footer.c1': 'ソリューション', 'footer.c1a': 'シーン別ソリューション', 'footer.c1b': 'サービス地域', 'footer.c1c': 'AI提案マッチング',
      'footer.c3': '会社情報', 'footer.c3a': '会社概要', 'footer.c3b': 'グローバルネットワーク', 'footer.c3c': 'パートナー募集',
      'footer.c4': 'お問い合わせ', 'footer.c4biz': '業務のご相談', 'footer.c4coop': '提携のご相談', 'footer.c4c': 'お問い合わせ',
      'footer.rights': '© 2026 召唤机甲 SUMMON MECHA. All rights reserved.',

      /* MODAL */
      'modal.label': '企業のお客様',
      'modal.labelPartner': 'ロボットサービス事業者',
      'modal.title': 'お問い合わせ',
      'modal.titlePartner': 'グローバルロボットネットワークへ参加',
      'modal.sub': 'ご要望をお知らせください。担当コンサルタントが1営業日以内にご連絡します。',
      'modal.subPartner': '提供サービスをご記入ください。提携チームが2営業日以内にご連絡します。',
      'modal.name': 'お名前', 'modal.namePh': 'お名前',
      'modal.company': '会社名', 'modal.companyPh': '会社名',
      'modal.email': 'メールアドレス', 'modal.emailPh': 'name@company.com',
      'modal.msg': 'ご要望', 'modal.msgPh': '例：ニューヨークのモール開業イベント用にロボットが必要です。',
      'modal.msgPartner': '提供サービス', 'modal.msgPartnerPh': '例：ドイツの5都市でロボットの現地運用とイベント実行を提供しています。',
      'modal.cancel': 'キャンセル',
      'modal.submit': '送信',
      'modal.submitPartner': '応募を送信',
      'modal.errName': 'お名前を入力してください',
      'modal.errEmail': '有効なメールアドレスを入力してください',
      'toast.ok': '受け付けました。担当コンサルタントが1営業日以内にご連絡します。',
      'toast.okPartner': '応募を受け付けました。提携チームが2営業日以内にご連絡します。',
      'toast.fail': '送信に失敗しました。再試行するか、{email} まで直接ご連絡ください。',
      'toast.failPartner': '応募の送信に失敗しました。再試行するか、{email} まで直接ご連絡ください。',
      'modal.fail': '送信に失敗しました。入力内容はフォームに残っています。再試行するか、{email} までご連絡ください。',
      'modal.failPartner': '応募の送信に失敗しました。入力内容はフォームに残っています。再試行するか、{email} までご連絡ください。',

      /* ── ドキュメントページ（信頼 / プライバシー / 規約 / SLA）──────────
         ページ次元：ドキュメントページは <html data-page="…"> で自身を宣言し、
         apply() がこれに基づいて page.<name>.title / .desc を document.title に
         採用します。data-page のないページ（トップ）の挙動は一切変わりません。 */
      'page.trust.title': '信頼とコンプライアンス｜法人情報・資格・導入プロセス｜SUMMON MECHA',
      'page.trust.desc': 'SUMMON MECHA の法人情報、保有資格、導入プロセス、導入事例、第三者による確認先を掲載しています。未登録の登記情報は表示せず、推計値で代用することもありません。',
      'page.privacy.title': 'プライバシーとデータ保護｜SUMMON MECHA',
      'page.privacy.desc': '取得する情報、利用目的、保存場所、AI 処理と第三者提供の内容、ならびに開示・訂正・削除のご請求方法とお問い合わせ先を記載しています。',
      'page.terms.title': '利用規約｜SUMMON MECHA',
      'page.terms.desc': 'SUMMON MECHA のロボット導入サービスにおける見積もり、費用構成、納品、お支払い、変更・キャンセルの規定、ならびに知的財産と免責事項を記載しています。',
      'page.sla.title': 'サービス品質と履行保証｜対応時間・責任分界・保険｜SUMMON MECHA',
      'page.sla.desc': 'サポート窓口とチケット対応の流れ、サービス品質目標、機器破損・人身事故・データ漏えいの責任分界、および保険による補償範囲を記載しています。',

      /* ドキュメントページの外枠 */
      'doc.home': 'トップへ戻る',
      'doc.langAria': '言語を切り替える',
      'doc.updated': '最終更新：',
      'doc.cta': 'プランとお見積もりを依頼',
      'doc.legal': '法務・コンプライアンス',
      'doc.pending': '法人情報および資格は公式の登記情報に基づきます。個別の約束事は双方が締結する契約に基づきます。',
      'a11y.docNav': 'ドキュメントページのナビゲーション',

      /* 信頼センター */
      'trust.eyebrow': '信頼とコンプライアンス',
      'trust.title': '私たちは誰か、そしてロボットをどう現場へ届けるか',
      'trust.lead': '当社はロボットメーカーではなく、ロボットモールでもありません。ロボットを現場へ届けるシーン実装オペレーターです。本ページでは、当社の進め方、導入プロセス、そしてお客様自身で確認いただける法人情報をご紹介します。',
      'trust.who.title': '当社の業務',
      'trust.who.p1': 'シーン診断と機種選定：現場の動線・ピーク人流・対話目的から機種を選定します。在庫のある機種を押し付けることはしません。',
      'trust.who.p2': '現地導入とオンサイト運用：ロボット・オペレーター・予備部品を案件とともに現地へ搬入し、不具合時は現地対応いたします。',
      'trust.who.p3': 'イベント単位・期間単位の柔軟なご提供：1日レンタルから長期常駐まで、レンタル・購入・カスタムの3方式に対応します。',
      'trust.flow.title': '導入プロセス',
      'trust.flow.lead': 'ご要望から現場まで4ステップ。各段階に確認いただける成果物があります。',
      'trust.flow.s1.t': 'シーン診断',
      'trust.flow.s1.d': 'お問い合わせから1営業日以内に担当コンサルタントがご連絡し、現場条件・人流規模・対話目的を確認します。',
      'trust.flow.s2.t': '機種選定とお見積もり',
      'trust.flow.s2.d': '機種のご提案と項目別の費用明細（ロボット・導入・オペレーター・運用を個別に記載）をご提示し、ご確認後に契約を締結します。',
      'trust.flow.s3.t': '現地設置と調整',
      'trust.flow.s3.d': '標準的なシーンでは2週間以内に搬入し、現地調整・動線キャリブレーション・安全確認を完了します。',
      'trust.flow.s4.t': '運用と振り返り',
      'trust.flow.s4.d': '運用期間中はリモート運用と現地サポートを提供し、終了後に稼働データの振り返りをご提出します。',
      'trust.trans.title': '当社の約束',
      'trust.trans.i1': '約束は契約に明記します。稼働率・対応時間・補償基準は契約条項に基づき、口頭での約束は行いません。',
      'trust.trans.i2': '必要最小限のみ取得します。フォームで取得するのは氏名・メール・会社名・ご要望の4項目のみ。IP アドレスは復元不可能な暗号化形式でのみ保存します。',
      'trust.trans.i3': '既定では外部送信しません。AI プラン提案は自社サーバー上のローカルルールエンジンで実行され、大規模言語モデルを有効にしていない場合、第三者へのデータ送信は発生しません。',
      'trust.trans.i4': 'お客様自身で確認できます。法人情報・資格・第三者評価へのリンクを本ページに掲載しています。当社の説明を信じる必要はありません。',
      'trust.trans.i5': '項目別のお見積もり。費用はロボット・導入・オペレーター・運用に分けて記載し、一括の不明瞭な見積もりは行いません。',
      'trust.trans.i6': '届出確認可能：ページ下部のICP届出番号は、工業情報化部届出管理システム（beian.miit.gov.cn）で独立して確認できます。',
      'trust.entity.title': '法人情報と保有資格',
      'trust.entity.lead': '以下は公式の登記情報および発行機関の記録に基づきます。',
      'trust.cred.title': '保有資格',
      'trust.verify.title': '第三者による確認先',
      'trust.verify.lead': '以下は外部プラットフォームの独立した照会先です。内容は各プラットフォームが管理するもので、当社が提供するものではありません。',
      'trust.cases.title': '導入事例',
      'trust.cases.lead': 'お客様の機密情報保護のため、一部の事例は業種と規模のみの匿名形式で掲載しています。公表可能な事例にはお客様名を記載します。',
      'trust.team.title': '主要メンバー',
      'trust.team.lead': 'プラン設計・導入・運用を担当するメンバーです。',
      'trust.f.legalName': '法人名',
      'trust.f.creditCode': '統一社会信用コード',
      'trust.f.address': '登記住所',
      'trust.f.founded': '設立年月日',
      'trust.f.legalRep': '法定代表者',
      'trust.f.credName': '資格名',
      'trust.f.credNo': '証明書番号',
      'trust.f.credIssuer': '発行機関',
      'trust.f.credValid': '有効期限',
      'trust.f.caseClient': 'お客様',
      'trust.f.caseIndustry': '業種',
      'trust.f.caseRegion': '地域',
      'trust.f.casePeriod': 'サービス期間',
      'trust.f.caseResult': '導入成果',
      'trust.f.teamName': '氏名',
      'trust.f.teamRole': '役職',
      'trust.f.teamBio': '経歴',
      'trust.f.bizPhone': '業務お問い合わせ電話',
      'trust.f.bizEmail': '業務お問い合わせメール',
      'trust.f.coopEmail': '提携お問い合わせメール',

      /* プライバシーとデータ保護 */
      'privacy.eyebrow': 'プライバシーとデータ保護',
      'privacy.title': 'お客様の情報の取り扱いについて',
      'privacy.lead': '本ページでは、当社が取得する情報、その目的、保存場所、閲覧されうる範囲、およびお客様が当社に求められる対応を説明します。',
      'privacy.s1.title': '1. 取得する情報',
      'privacy.s1.p1': '情報の取得は、お客様がご要望を送信された場合、提携をご申請された場合、または AI プラン提案をご利用された場合に限られます。',
      'privacy.s1.i1': 'お問い合わせフォーム：氏名、メールアドレス、会社名、ご要望内容（すべてお客様の入力によるもの）。',
      'privacy.s1.i2': '技術記録：IP アドレスのソルト付きハッシュ（元の IP に復元することはできません）、ブラウザ識別子、参照元ページ、ページ言語。',
      'privacy.s1.i3': 'AI プラン提案：お客様が入力されたご要望テキスト。',
      'privacy.s1.p2': '身分証明書、決済情報、生体情報、正確な位置情報は取得しません。第三者の広告タグや解析スクリプトも使用しません。',
      'privacy.s1.p3': '本サイトは企業・団体のお客様向けであり、未成年者から個人情報を収集しません。14歳未満の方は情報を送信しないでください。保護者の方はお問い合わせいただければ削除します。',
      'privacy.s2.title': '2. 利用目的',
      'privacy.s2.i1': 'お客様にご連絡し、ご要望に対応するため。これが情報取得の主たる、かつ唯一の目的です。',
      'privacy.s2.i2': 'ご要望の内容と優先度を判断し、適切な担当コンサルタントを割り当てるため。',
      'privacy.s2.i3': '流入経路の効果を測定するため。参照元ページと言語に基づく統計であり、個人を特定するプロファイリングは行いません。',
      'privacy.s2.p1': '自動化された意思決定に情報を利用することはありません。また、第三者への販売・貸与、および第三者のマーケティング目的での提供は一切行いません。',
      'privacy.s2.p2': 'ご依頼内容に基づくその後の連絡を望まない場合は、当社からのメールに返信するだけで結構です。連絡を停止し、第6条に従って情報を処理します。',
      'privacy.s3.title': '3. Cookie について',
      'privacy.s3.p1': '本サイトの公開ページは Cookie を一切設定せず、トラッキングピクセルや第三者解析スクリプトも使用していません。',
      'privacy.s3.p2': 'ブラウザのローカルストレージに保存する設定は言語設定（キー名 summon-mecha-lang）の1件のみです。個人情報を含まず、サーバーへ送信されることもなく、ブラウザからいつでも削除できます。',
      'privacy.s3.p3': 'セッション Cookie（HttpOnly、SameSite=Strict）を使用するのは管理画面のみです。管理者にのみ適用され、一般の訪問者とは関係ありません。',
      'privacy.s4.title': '4. 保存と安全管理',
      'privacy.s4.i1': 'お問い合わせデータは当社が管理するサーバーに保存され、第三者の CRM やクラウド表計算には保存しません。',
      'privacy.s4.i2': '通信はすべて HTTPS を使用します。保存側は毎日自動バックアップし、バックアップは本番データと同一ドメイン内に保管します。',
      'privacy.s4.i3': '管理画面へのアクセスにはパスワードを要し、ログイン試行には回数制限を設け、成功・失敗のいずれも監査ログに記録します。',
      'privacy.s4.p1': '当社は合理的な技術的措置を講じますが、絶対的な安全性を保証できるシステムは存在しません。お客様の権利に影響しうるデータ事故が発生した場合は、法令に従い通知します。',
      'privacy.s5.title': '5. AI 処理と第三者提供',
      'privacy.s5.p1': 'AI プラン提案は当社サーバー上のローカルルールエンジンで実行されます。既定では、お客様のご要望テキストが当社サーバー外へ出ることはありません。',
      'privacy.s5.static': '当社が大規模言語モデルサービスを有効にしている場合、入力されたご要望テキストは提案生成のため当該モデル提供事業者へ送信されます。この際、フォームの氏名・メールアドレス・会社名は併せて送信されません。現在の状態は下部の連絡先よりお問い合わせください。',
      'privacy.s5.local': '本環境では大規模言語モデルを有効にしていません。お客様のご要望テキストはローカルルールエンジンのみで処理され、第三者へ送信されることはありません。',
      'privacy.s5.i1': '当社は社内通知を有効にする場合があり、新規のお問い合わせ（氏名・メール・会社名・ご要望）を当社が指定する受信先へ送信して速やかに対応します。受信先は第三者のコラボレーションツールである場合があります。この機能は既定で無効です。',
      'privacy.s5.p2': '上記の場合を除き、法令により強制される場合を除いて、お客様の情報を第三者へ提供することはありません。',
      'privacy.s6.title': '6. 保存期間と削除',
      'privacy.s6.p1': 'お問い合わせデータは最終接触から24か月間保存し、期間経過後は人による確認を経て削除します。ご契約いただいたお客様に関する記録は、契約および税務関係法令が定める期間保存します。',
      'privacy.s6.p2': 'お客様はいつでも情報の開示・訂正・削除を求めることができます。下部のメールアドレスまでご連絡いただければ、15営業日以内に対応いたします。',
      'privacy.s7.title': '7. 越境移転',
      'privacy.s7.p1': '当社は複数国でサービスを提供しており、お問い合わせデータは主要な事業主体のサーバーに集約して保存するため、越境移転が生じる場合があります。お客様の法域で追加の要件がある場合は、情報のご送信前にお問い合わせください。',
      'privacy.s8.title': 'ポリシーの改定とお問い合わせ',
      'privacy.s8.p1': '本ポリシーに関するご質問、または上記の権利行使については、下記までご連絡ください。',
      'privacy.s8.p0': '本ポリシーを更新する際は本ページで公開し、ページ上部の「最終更新」日付を更新します。お客様の権利に実質的な影響がある変更は、発効14日前までにページ上部で周知します。',
      'privacy.f.dpo': 'データ保護担当',

      /* 利用規約 */
      'terms.eyebrow': '利用規約',
      'terms.title': '利用規約',
      'terms.lead': '本ページは、本サイトのご利用および当社サービスのご購入に関する規定を定めるものです。個別案件の権利義務は、双方が締結する書面契約に基づきます。',
      'terms.s1.title': '1. サービス範囲',
      'terms.s1.p1': 'SUMMON MECHA は、シーン診断、機種選定、機器のレンタルまたは販売、現地導入、オペレーター配置、運用支援を含むロボットシーンサービスを提供します。当社はロボットメーカーではなく、機器はエコシステム提携ブランドから調達します。',
      'terms.s2.title': '2. お問い合わせとお見積もり',
      'terms.s2.p1': '本サイトはお問い合わせ窓口であり、申し込みの誘引を構成するものではありません。ご送信いただいたご要望および AI が生成した提案は参考情報であり、最終価格は書面によるお見積書によります。',
      'terms.s3.title': '3. 費用構成',
      'terms.s3.p1': '当社のお見積もりは、以下の項目に分けて記載します。一括の不明瞭な計上は行いません。',
      'terms.s3.i1': 'ロボット使用料：機種と実際の台数により算出します。',
      'terms.s3.i2': '導入・調整費：現地調査、設置、動線キャリブレーション、安全確認。',
      'terms.s3.i3': 'オペレーター費：案件の必要に応じて配置し、人日またはサービス期間単位で算出します。',
      'terms.s3.i4': '運用支援費：リモート運用および現地対応。',
      'terms.s3.i5': '輸送・消耗品：機器の往復輸送、輸送保険、消耗部品の交換。',
      'terms.s3.i6': 'オプション：カスタム塗装、専用コンテンツ制作、常駐期間の延長など。',
      'terms.s3.p2': 'お見積書以外に追加費用は発生しません。現場条件がご要望と異なり作業量が変わる場合は、実施前に書面でご通知し、お客様のご確認を得たうえで進めます。',
      'terms.s4.title': '4. ご注文と納品',
      'terms.s4.p1': 'お見積もりのご確認と契約締結をもってご注文が成立します。標準的なシーンでは契約発効後2週間以内に導入を完了します。実際の搬入日は契約の定めによります。',
      'terms.s4.p2': '納品は、現地調整の完了を双方が書面で確認した時点とします。検収時に約束した基準を満たさない項目があった場合、当社が是正いたします。',
      'terms.s5.title': '5. お支払い',
      'terms.s5.p1': '支払時期、通貨、請求書の種類、請求情報は契約の定めによります。長期案件は期間ごとの分割払いに対応します。',
      'terms.s6.title': '6. 変更とキャンセル',
      'terms.s6.p1': '実施前に変更またはキャンセルをご希望の場合はお申し出ください。費用が発生するかは、搬入日までの残余期間と既に発生した費用によります。',
      'terms.s6.p2': '既に発生した実費（機器の移送、特注加工、人員の手配など）は実費精算となります。変更・キャンセルの詳細は契約によりますが、対外公表できる定量的な基準を以下に記載します。',
      'terms.s7.title': '7. 知的財産',
      'terms.s7.p1': '本サイトの文章、図版、インターフェースおよびコードは当社に帰属します。ロボットのブランド、外観および関連する知的財産は各権利者に帰属します。案件のためにご提供いただいたブランド素材はお客様に帰属し、当社は案件の範囲内でのみ使用します。',
      'terms.s8.title': '8. 免責',
      'terms.s8.p1': '不可抗力、行政行為、通信・電力の途絶など当社が制御できない事由によるサービス中断について、当社は責任を負いませんが、復旧に努め、進捗を誠実にご報告します。',
      'terms.s9.title': '9. 準拠法と紛争解決',
      'terms.s9.p1': '本規約の準拠法、契約主体および紛争解決の方法は、双方が締結する書面契約の定めによります。',
      'terms.f.penalty': '違約金の割合',
      'terms.f.law': '準拠法および契約主体',

      /* サービス品質と履行保証 */
      'sla.eyebrow': '履行保証',
      'sla.title': 'サービス品質と責任分界',
      'sla.lead': '本ページでは、不具合時にどなたへご連絡いただくか、どの程度で対応するか、責任をどう分界するか、保険による補償があるかを説明します。対外公表できる定量的な目標を以下に記載します。',
      'sla.s1.title': '1. サポート窓口とチケット対応',
      'sla.s1.i1': 'サービス期間中は専任の窓口担当とサポート窓口を提供し、時間外は待機窓口で対応します。',
      'sla.s1.i2': '不具合のご申告によりチケットを起票し、現象・時刻・対応経過を記録します。',
      'sla.s1.i3': 'リモートで解決可能なものはリモートで対応し、現地対応が必要な場合は約定の時間内に人員を派遣します。',
      'sla.s1.i4': '解決後はお客様のご確認をもってクローズします。未解決の場合はチケットを開いたままエスカレーションします。',
      'sla.s2.title': '2. サービス品質目標',
      'sla.s2.lead': '以下は対外的に公表する約束値です。記載のない項目は、双方が締結する契約によります。',
      'sla.s3.title': '3. 責任分界',
      'sla.s3.lead': '事象の種類ごとに責任の帰属を定めます。',
      'sla.s3.h1': '事象',
      'sla.s3.h2': '責任主体',
      'sla.s3.h3': '保険',
      'sla.s3.r1': '機器の破損（人為によるものを除く）',
      'sla.s3.r1a': '当社が修理または交換し、お客様へのご請求は行いません。',
      'sla.s3.r1b': '当社の保険で補償',
      'sla.s3.r2': '機器の破損（操作不備・第三者によるもの）',
      'sla.s3.r2a': '契約に定める責任認定に従って処理し、お客様の責任に帰する場合は査定額に基づき賠償します。',
      'sla.s3.r2b': '契約による',
      'sla.s3.r3': '人身事故',
      'sla.s3.r3a': '事故調査の結論に従って責任を判断します。当社人員の現場作業安全は当社が負担します。',
      'sla.s3.r3b': '施設賠償責任保険（付保の場合）',
      'sla.s3.r4': 'データ漏えい',
      'sla.s3.r4a': '当社システム側で発生したものは当社が負担し、お客様がご提供の機器・アカウント側の問題はお客様の負担となります。',
      'sla.s3.r4b': '契約による',
      'sla.s3.r5': '第三者の知的財産権紛争',
      'sla.s3.r5a': '機器自体に起因するものは当社がブランド所有者と協議して対応し、お客様がご提供の素材に起因するものはお客様の負担となります。',
      'sla.s3.r5b': '契約による',
      'sla.s4.title': '4. 保険',
      'sla.s4.lead': '補償範囲および保険金額は保険証券によります。',
      'sla.s4.p1': 'ご契約前に、保険証券番号と補償範囲の写しをご請求いただけます。また、お客様を追加被保険者とするご要望にも対応します。',
      'sla.s5.title': '5. 記載のない事項',
      'sla.s5.p1': '本ページに記載のないサービス品質、補償基準、責任限度額は、双方が締結する契約によります。当社は契約を超える約束を本ページで行うものではありません。',
      'sla.f.respond': '障害対応時間',
      'sla.f.uptime': 'ロボット稼働率',
      'sla.f.swap': '代替機への切替時間',
      'sla.f.operator': 'オペレーター配置',
      'sla.f.penalty': '違約金の割合',
      'sla.f.insCarrier': '保険会社',
      'sla.f.insPolicy': '保険証券番号',
      'sla.f.insCoverage': '補償範囲',
      'sla.f.insLimit': '保険金額',

      /* トップページの信頼ブロック */
      'htt.eyebrow': 'お取引の流れ',
      'htt.title': '納品の流れと費用の考え方を、先にご説明します',
      'htt.lead': 'ご要望の確認から現場運用までの4ステップと、ロボット・導入・オペレーター・運用に分けた費用明細。一括の不明瞭な見積もりは行いません。',
      'htt.link': '詳しく見る',
      'htt.aiNote': 'ご入力内容は提案生成のため当社サーバーへ送信されます。当社が大規模言語モデルを有効にしている場合、当該テキストはモデル提供事業者にも送信されます。',
      'htt.aiNoteLocal': 'ご入力内容は提案生成のため当社サーバーへ送信されます。当社は大規模言語モデルを有効にしていないため、第三者へ送信されることはありません。'
    }
  };

  /* AI 召唤中心的推荐结果集（随示例切换） */
  var SUMMON_SETS = {
    default: {
      robot:    { zh: '人形机器人', en: 'Humanoid Robot', ja: 'ヒューマノイドロボット' },
      scene:    { zh: '品牌活动',  en: 'Brand Event', ja: 'ブランドイベント' },
      deploy:   { zh: '本地服务网络', en: 'Local Partner Network', ja: '現地サービスネットワーク' },
      delivery: { zh: '现场服务团队', en: 'On-site Service Team', ja: 'オンサイトサービスチーム' }
    },
    mall: {
      robot:    { zh: '人形机器人 × 2', en: 'Humanoid Robot × 2', ja: 'ヒューマノイドロボット × 2' },
      scene:    { zh: '商场开业 · 品牌活动', en: 'Mall Opening · Brand Event', ja: 'モール開業 · ブランドイベント' },
      deploy:   { zh: '北美本地服务网络', en: 'North America Partner Network', ja: '北米現地サービスネットワーク' },
      delivery: { zh: '现场服务团队 + 内容编排', en: 'On-site Team + Content Programming', ja: '現地チーム + 演出プログラミング' }
    },
    hotel: {
      robot:    { zh: '服务机器人 + AI 互动机器人', en: 'Service Robot + AI Interactive Robot', ja: 'サービスロボット + AIインタラクティブロボット' },
      scene:    { zh: '酒店接待 · 客房配送', en: 'Hotel Reception · In-room Delivery', ja: 'ホテル接客 · 客室配送' },
      deploy:   { zh: '中东本地服务网络', en: 'Middle East Partner Network', ja: '中東現地サービスネットワーク' },
      delivery: { zh: '本地化部署 + 长期运维', en: 'Local Deployment + Ongoing Operations', ja: '現地導入 + 継続運用' }
    },
    expo: {
      robot:    { zh: 'AI 互动机器人 × 3', en: 'AI Interactive Robot × 3', ja: 'AIインタラクティブロボット × 3' },
      scene:    { zh: '展会导览 · 观众互动', en: 'Exhibition Guide · Visitor Engagement', ja: '展示会案内 · 来場者インタラクション' },
      deploy:   { zh: '欧洲本地服务网络', en: 'Europe Partner Network', ja: '欧州現地サービスネットワーク' },
      delivery: { zh: '展期驻场服务', en: 'On-site Service For Event Duration', ja: '会期中の常駐サービス' }
    }
  };

  var STORE_KEY = 'summon-mecha-lang';
  var current = 'zh';

  function t(key, lang) {
    var L = DICT[lang || current] || DICT.zh;
    return Object.prototype.hasOwnProperty.call(L, key) ? L[key] : (DICT.zh[key] || key);
  }

  /* key 是否在任一语言词典中真实存在。
     判存在性必须用它而不是判真假：t() 对未知 key 会原样返回 key 字符串，
     `if (t('page.x.title'))` 恒为真，会把 document.title 设成 'page.x.title' 这种字面量。 */
  function hasKey(key) {
    return Object.prototype.hasOwnProperty.call(DICT.zh, key) ||
           Object.prototype.hasOwnProperty.call(DICT.en, key) ||
           Object.prototype.hasOwnProperty.call(DICT.ja, key);
  }

  function detect() {
    /* 路径版静态语言页（/en/ /ja/）锁定语言：自动检测一律不覆盖，
       保证 Google 渲染 /en/ 时看到的 DOM 与服务端返回一致。
       用户点语言按钮走 apply() 原地切换（显式操作），不受此锁限制。 */
    var fixed = null;
    try { fixed = document.documentElement.getAttribute('data-lang-fixed'); } catch (e) { /* noop */ }
    if (fixed === 'zh' || fixed === 'en' || fixed === 'ja') return fixed;
    /* URL ?lang= 优先（hreflang / 分享链接直达指定语言） */
    var q = null;
    try { q = new URLSearchParams(location.search).get('lang'); } catch (e) { /* noop */ }
    if (q === 'zh' || q === 'en' || q === 'ja') return q;
    var saved = null;
    try { saved = localStorage.getItem(STORE_KEY); } catch (e) { /* 隐私模式 */ }
    if (saved === 'zh' || saved === 'en' || saved === 'ja') return saved;
    /* 访客地域归属（服务端按来源国家在 <html data-geo> 上注入）：国内→中文，
       日本→日文，其余→英文。用户手动切换过语言则以手动为准（saved 次优先）。 */
    var geo = null;
    try { geo = document.documentElement.getAttribute('data-geo'); } catch (e) { /* noop */ }
    if (geo === 'zh' || geo === 'en' || geo === 'ja') return geo;
    var nav = (navigator.language || 'zh').toLowerCase();
    if (nav.indexOf('zh') === 0) return 'zh';
    if (nav.indexOf('ja') === 0) return 'ja';
    return 'en';
  }

  var HTML_LANG = { zh: 'zh-CN', en: 'en', ja: 'ja' };

  function apply(lang) {
    current = DICT[lang] ? lang : 'zh';
    var root = document.documentElement;

    root.setAttribute('data-lang', current);
    root.setAttribute('lang', HTML_LANG[current]);

    document.querySelectorAll('[data-i18n]').forEach(function (el) {
      var k = el.getAttribute('data-i18n');
      var v = t(k);
      if (typeof v === 'string') el.textContent = v;
    });

    document.querySelectorAll('[data-i18n-placeholder]').forEach(function (el) {
      var v = t(el.getAttribute('data-i18n-placeholder'));
      if (typeof v === 'string') el.setAttribute('placeholder', v);
    });

    document.querySelectorAll('[data-i18n-aria]').forEach(function (el) {
      var v = t(el.getAttribute('data-i18n-aria'));
      if (typeof v === 'string') el.setAttribute('aria-label', v);
    });

    /* 页面维度：文档页在 <html data-page="trust"> 上声明自己，标题/描述改取
       page.<name>.title / .desc。没有 data-page 的页面（首页）走原路径，逐字节不变。
       否则所有页面都会被首页的 meta.title 覆盖成同一个标题 —— Google 会渲染 JS，
       看到的将是四份重复标题，整个信任页动作对 SEO 归零。 */
    var page = '';
    try { page = root.getAttribute('data-page') || ''; } catch (e) { /* noop */ }
    var titleKey = (page && hasKey('page.' + page + '.title')) ? 'page.' + page + '.title' : 'meta.title';
    var descKey = (page && hasKey('page.' + page + '.desc')) ? 'page.' + page + '.desc' : 'meta.desc';

    var title = t(titleKey);
    if (title) document.title = title;
    /* SEO：标题/描述/html lang 随切换同步，分享与搜索引擎抓到的就是当前语言 */
    var desc = t(descKey);
    var metaDesc = document.querySelector('meta[name="description"]');
    if (desc && metaDesc) metaDesc.setAttribute('content', desc);
    var ogDesc = document.querySelector('meta[property="og:description"]');
    if (desc && ogDesc) ogDesc.setAttribute('content', desc);
    var seoLang = { zh: 'zh-CN', en: 'en', ja: 'ja' }[current];
    if (seoLang) document.documentElement.setAttribute('lang', seoLang);

    document.querySelectorAll('.lang__btn').forEach(function (b) {
      var on = b.getAttribute('data-lang-set') === current;
      b.classList.toggle('is-active', on);
      if (b.tagName === 'A') {
        if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
      } else {
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      }
    });

    try { localStorage.setItem(STORE_KEY, current); } catch (e) { /* noop */ }

    document.dispatchEvent(new CustomEvent('langchange', { detail: { lang: current } }));
  }

  function bind() {
    var isStatic = location.protocol !== 'http:' && location.protocol !== 'https:';
    document.querySelectorAll('.lang__btn').forEach(function (b) {
      if (b.tagName === 'A' && !isStatic) {
        /* 路径版子站（/en/ /ja/）：点击直接导航，语言版本是可爬取的独立 URL。
           但必须先写入偏好再跳转：detect() 里 localStorage 的优先级高于 data-geo，
           不先写入的话，在 /ja/ 点「中」会导航到 / 却仍按上次存的 ja 渲染日文，
           看起来就是「点中文切不回去」。 */
        b.addEventListener('click', function () {
          try { localStorage.setItem(STORE_KEY, b.getAttribute('data-lang-set')); } catch (e) { /* noop */ }
        });
        return;
      }
      b.addEventListener('click', function (e) {
        var next = b.getAttribute('data-lang-set');
        if (b.tagName === 'A') e.preventDefault();   /* file:// 无子站 → 原地切换 */
        if (next !== current) apply(next);
      });
    });
  }

  window.I18N = {
    t: t,
    apply: apply,
    get lang() { return current; },
    sets: SUMMON_SETS,
    pick: function (obj) { return obj ? (obj[current] || obj.en || obj.zh) : ''; }
  };

  // 提前写入语言，避免闪烁
  document.documentElement.setAttribute('data-lang', detect());

  document.addEventListener('DOMContentLoaded', function () {
    bind();
    apply(detect());
  });
})();
