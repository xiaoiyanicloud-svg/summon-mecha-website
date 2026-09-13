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
      'contact.quotePrefill': '我想了解「{n}」的租售方案与报价。',
      'hero.ctaQuote': '免费获取方案报价',
      'hero.ctaBrowse': '浏览租售方案',
      'meta.desc': '机器人租赁与场景部署服务：迎宾、展会、酒店、商场、工厂全场景，6 国 51+ 城本地交付运维，一天起租、最快两周落地，含操作员与远程运维。',
      'faq.eyebrow': '常见问题',
      'partner.trust': '500+ 商业场景交付 · 6 国本地团队 · 24/7 远程运维',
      'faq.title': '关于机器人场景服务',
      'faq.q1': '你们覆盖哪些地区？',
      'faq.a1': '服务覆盖 6 国 51+ 城：中国大陆、美国、日本、新加坡、阿联酋、沙特，由本地团队完成交付与运维。',
      'faq.q2': '你们自己制造机器人吗？',
      'faq.a2': '不是。我们是场景服务运营商，整合全球生态伙伴的机器人，按场景整包交付。',
      'faq.q3': '提供哪些类型的机器人？',
      'faq.a3': '人形、服务、AI 互动、工业机器人，以及品牌定制机器人，按场景需求配置。',
      'faq.q4': '多久能落地？',
      'faq.a4': '提交需求后顾问 1 个工作日内联系；常规场景两周内部署，按活动/按周期/长期驻场均可。',
      'faq.q5': '怎么开始合作？',
      'faq.a5': '在 AI 召唤中心描述场景即时获得方案框架，或通过联系我们表单提交需求。',
      'faq.q6': '费用如何计算？',
      'faq.a6': '按机器人数量 × 服务周期报价，含部署、操作员与远程运维，无隐藏费用。',
      'faq.q7': '可以短期租赁吗？按天收费吗？',
      'faq.a7': '可以。活动类场景一天起租，费用含机器人、操作员与现场运维，租期越长单价越低。',
      'faq.q8': '美国和日本有本地团队吗？',
      'faq.a8': '有。中国、美国、日本等 6 国均有本地交付与运维团队，跨国项目由总部统一调度。',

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
      'hero.sub': '服务覆盖 6 国 51+ 城，让企业快速拥有智能机器人服务能力。',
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
      'net.stat1': '机器人合作伙伴',
      'net.stat2': '覆盖城市',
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
      'company.lead': '不是机器人制造商，也不是机器人商城。',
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
      'footer.loc': '全球商用机器人场景服务品牌运营商',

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
      'toast.okPartner': '申请已提交，生态合作团队将在 2 个工作日内联系你。'
    },

    en: {
      'meta.title': 'SUMMON MECHA — Robot Rental & Deployment | Events, Hotels, Malls | 6 Countries',
      'contact.quoteBtn': 'Get a Quote',
      'contact.quotePrefill': 'I would like a rental / purchase plan for {n}.',
      'hero.ctaQuote': 'Get a Free Quote',
      'hero.ctaBrowse': 'Browse Rent & Sale Plans',
      'meta.desc': 'Robot rental & deployment for events, hotels, malls and factories. Humanoid, service & AI robots across 6 countries / 51+ cities — from 1-day rentals to full-time operation, operators included.',
      'faq.eyebrow': 'FAQ',
      'partner.trust': '500+ commercial deployments · local teams in 6 countries · 24/7 remote ops',
      'faq.title': 'About Robot Deployment Service',
      'faq.q1': 'Which regions do you cover?',
      'faq.a1': '6 countries across 51+ cities: mainland China, the United States, Japan, Singapore, the UAE and Saudi Arabia — delivered and operated by local teams.',
      'faq.q2': 'Do you manufacture robots?',
      'faq.a2': 'No. We are a deployment service operator integrating robots from global ecosystem partners, delivered as complete scenario packages.',
      'faq.q3': 'What types of robots do you provide?',
      'faq.a3': 'Humanoid, service, AI-interactive and industrial robots, plus brand-custom units, configured per scenario.',
      'faq.q4': 'How fast can we go live?',
      'faq.a4': 'A consultant responds within 1 business day; standard scenarios deploy within two weeks — per event, per cycle or long-term.',
      'faq.q5': 'How do we start?',
      'faq.a5': 'Describe your scenario in the AI Summon console for an instant framework, or submit via the contact form.',
      'faq.q6': 'How is it priced?',
      'faq.a6': 'Quoted by robot count × service period, including deployment, operators and remote ops — no hidden fees.',
      'faq.q7': 'Do you offer short-term rentals? Daily rates?',
      'faq.a7': 'Yes — event robots rent from a single day, including robots, operators and on-site support. Longer terms cost less per day.',
      'faq.q8': 'Local teams in the US and Japan?',
      'faq.a8': 'Yes — local delivery and operations teams in 6 countries including the US, Japan and China; cross-border projects are coordinated centrally.',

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
      'hero.sub': 'Serving 6 countries across 51+ cities — intelligent robotics capability for your business, fast.',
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
      'net.stat1': 'Robot Partners',
      'net.stat2': 'Cities Covered',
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
      'company.lead': 'Not a robot manufacturer. Not an online robot store.',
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
      'footer.loc': 'Global Commercial Robotics Deployment Platform',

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
      'toast.okPartner': 'Application submitted. Our ecosystem team will contact you within 2 business days.'
    },

    ja: {
      'meta.title': 'SUMMON MECHA — ロボットレンタル・導入実装｜イベント・ホテル・商業施設 6か国対応',
      'contact.quoteBtn': '見積もり取得',
      'contact.quotePrefill': '「{n}」のレンタル・購入プランと見積もりを知りたい。',
      'hero.ctaQuote': '無料で見積もり取得',
      'hero.ctaBrowse': 'レンタル・販売プランを見る',
      'meta.desc': 'ロボットレンタル・導入実装サービス。迎接・展示会・ホテル・商業施設・工場まで6か国51以上の都市で対応。1日から契約、最短2週間で導入、オペレーター込み。',
      'faq.eyebrow': 'よくある質問',
      'partner.trust': '500件以上の導入実績 · 6か国の現地チーム · 24/7遠隔監視',
      'faq.title': 'ロボット実装サービスについて',
      'faq.q1': '対応地域は？',
      'faq.a1': '中国本土・アメリカ・日本・シンガポール・UAE・サウジアラビアの6か国51以上の都市。現地チームが導入・運用を担当します。',
      'faq.q2': 'ロボットの製造もしていますか？',
      'faq.a2': 'いいえ。当社は実装サービスオペレーターであり、世界のパートナーロボットを統合し、シーン別にパッケージ提供します。',
      'faq.q3': 'どんなロボットを提供しますか？',
      'faq.a3': 'ヒューマノイド、サービス、AI対話、産業用、ブランドカスタムの各ロボットをシーンに合わせて構成します。',
      'faq.q4': '導入までどのくらい？',
      'faq.a4': 'お問い合わせ後1営業日以内にご連絡。標準シーンは2週間以内に導入、イベント・期間・長期契約に対応します。',
      'faq.q5': '開始方法は？',
      'faq.a5': 'AIマッチングコンソールにシーンを入力すると即時に枠組みが得られます。またはフォームからご依頼ください。',
      'faq.q6': '費用は？',
      'faq.a6': 'ロボット台数×サービス期間で見積もり。導入・オペレーター・遠隔監視込みで追加費用はありません。',
      'faq.q7': '短期レンタルは可能ですか？',
      'faq.a7': '可能です。イベント用は1日から契約でき、ロボット・オペレーター・当日サポート込み。長期ほど日単価が下がります。',
      'faq.q8': 'アメリカや日本にも現地チームは？',
      'faq.a8': 'あります。米国・日本・中国など6か国に現地チームがあり、越境プロジェクトは本社が一元管理します。',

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
      'hero.sub': 'サービス提供エリアは6か国・51以上の都市。企業にインテリジェントなロボットサービス力を迅速に。',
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
      'net.stat1': 'ロボットパートナー',
      'net.stat2': 'カバー都市',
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
      'company.lead': 'ロボットメーカーでも、ロボットモールでもない。',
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
      'footer.loc': 'グローバルコマーシャルロボット実装ブランドオペレーター',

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
      'toast.okPartner': '応募を受け付けました。提携チームが2営業日以内にご連絡します。'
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

  function detect() {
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

    var title = t('meta.title');
    if (title) document.title = title;
    /* SEO：标题/描述/html lang 随切换同步，分享与搜索引擎抓到的就是当前语言 */
    var desc = t('meta.desc');
    var metaDesc = document.querySelector('meta[name="description"]');
    if (desc && metaDesc) metaDesc.setAttribute('content', desc);
    var ogDesc = document.querySelector('meta[property="og:description"]');
    if (desc && ogDesc) ogDesc.setAttribute('content', desc);
    var seoLang = { zh: 'zh-CN', en: 'en', ja: 'ja' }[current];
    if (seoLang) document.documentElement.setAttribute('lang', seoLang);

    document.querySelectorAll('.lang__btn').forEach(function (b) {
      var on = b.getAttribute('data-lang-set') === current;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });

    try { localStorage.setItem(STORE_KEY, current); } catch (e) { /* noop */ }

    document.dispatchEvent(new CustomEvent('langchange', { detail: { lang: current } }));
  }

  function bind() {
    document.querySelectorAll('.lang__btn').forEach(function (b) {
      b.addEventListener('click', function () {
        var next = b.getAttribute('data-lang-set');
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
