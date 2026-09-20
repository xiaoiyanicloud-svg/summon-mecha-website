const fs=require('fs');
const rep=(s,o,n,label)=>{ if(!s.includes(o)){console.error('MISS['+label+']:',o.slice(0,44));process.exitCode=1;return s;} return s.split(o).join(n); };

/* ── index.html：meta desc / hero.sub / faq.a1（可见+JSON-LD 同串，全替换） ── */
let h=fs.readFileSync('index.html','utf8');
h=rep(h,
 '支持机器人租用、机器人定制与二次开发，6 国 51+ 城本地交付运维，一天起租、最快两周落地，含操作员与远程运维。',
 '支持机器人租用、机器人定制与二次开发，6 国本地团队交付运维、服务范围覆盖 51+ 城，一天起租、最快两周落地，含操作员与远程运维。',
 'html meta');
h=rep(h,
 '<span data-i18n="hero.sub">服务覆盖 6 国 51+ 城，让企业快速拥有智能机器人服务能力。</span>',
 '<span data-i18n="hero.sub">本地团队驻 6 国，服务覆盖 51+ 城，让企业快速拥有智能机器人服务能力。</span>',
 'html hero');
h=rep(h,
 '服务覆盖 6 国 51+ 城：中国大陆、美国、日本、新加坡、阿联酋、沙特，由本地团队完成交付与运维。',
 '6 国设有本地交付与运维团队，服务范围覆盖 51+ 城：中国大陆、美国、日本、新加坡、阿联酋、沙特。',
 'html faqA1');
fs.writeFileSync('index.html',h);

/* ── i18n.js 三语 ── */
let s=fs.readFileSync('assets/js/i18n.js','utf8');
s=rep(s,
 "'meta.desc': '机器人租赁与场景部署服务：迎宾、展会、酒店、商场、工厂全场景，6 国 51+ 城本地交付运维，一天起租、最快两周落地，含操作员与远程运维。',",
 "'meta.desc': '机器人租赁与场景部署服务：迎宾、展会、酒店、商场、工厂全场景，6 国本地团队交付运维、服务范围覆盖 51+ 城，一天起租、最快两周落地，含操作员与远程运维。',",
 'zh meta');
s=rep(s,
 "'faq.a1': '服务覆盖 6 国 51+ 城：中国大陆、美国、日本、新加坡、阿联酋、沙特，由本地团队完成交付与运维。',",
 "'faq.a1': '6 国设有本地交付与运维团队，服务范围覆盖 51+ 城：中国大陆、美国、日本、新加坡、阿联酋、沙特。',",
 'zh a1');
s=rep(s,
 "'hero.sub': '服务覆盖 6 国 51+ 城，让企业快速拥有智能机器人服务能力。',",
 "'hero.sub': '本地团队驻 6 国，服务覆盖 51+ 城，让企业快速拥有智能机器人服务能力。',",
 'zh hero');
s=rep(s, "'net.stat2': '覆盖城市',", "'net.stat2': '服务城市',", 'zh stat2');

s=rep(s,
 "'meta.desc': 'Robot rental & deployment for events, hotels, malls and factories. Humanoid, service & AI robots across 6 countries / 51+ cities — from 1-day rentals to full-time operation, operators included.',",
 "'meta.desc': 'Robot rental & deployment for events, hotels, malls and factories. Local teams in 6 countries serving 51+ cities — humanoid, service & AI robots from 1-day rentals to full-time operation, operators included.',",
 'en meta');
s=rep(s,
 "'faq.a1': '6 countries across 51+ cities: mainland China, the United States, Japan, Singapore, the UAE and Saudi Arabia — delivered and operated by local teams.',",
 "'faq.a1': 'Local delivery and operations teams in 6 countries — mainland China, the United States, Japan, Singapore, the UAE and Saudi Arabia — with a service scope covering 51+ cities.',",
 'en a1');
s=rep(s,
 "'hero.sub': 'Serving 6 countries across 51+ cities — intelligent robotics capability for your business, fast.',",
 "'hero.sub': 'Local teams in 6 countries, serving 51+ cities — intelligent robotics capability for your business, fast.',",
 'en hero');
s=rep(s, "'net.stat2': 'Cities Covered',", "'net.stat2': 'Cities Served',", 'en stat2');

s=rep(s,
 "'meta.desc': 'ロボットレンタル・導入実装サービス。迎接・展示会・ホテル・商業施設・工場まで6か国51以上の都市で対応。1日から契約、最短2週間で導入、オペレーター込み。',",
 "'meta.desc': 'ロボットレンタル・導入実装サービス。迎接・展示会・ホテル・商業施設・工場まで、6か国の現地チームが51以上の都市に対応。1日から契約、最短2週間で導入、オペレーター込み。',",
 'ja meta');
s=rep(s,
 "'faq.a1': '中国本土・アメリカ・日本・シンガポール・UAE・サウジアラビアの6か国51以上の都市。現地チームが導入・運用を担当します。',",
 "'faq.a1': '中国本土・アメリカ・日本・シンガポール・UAE・サウジアラビアの6か国に現地チームを設置し、サービス提供エリアは51以上の都市に及びます。',",
 'ja a1');
s=rep(s,
 "'hero.sub': 'サービス提供エリアは6か国・51以上の都市。企業にインテリジェントなロボットサービス力を迅速に。',",
 "'hero.sub': '現地チームは6か国に駐在、サービス提供エリアは51以上の都市。企業にインテリジェントなロボットサービス力を迅速に。',",
 'ja hero');
s=rep(s, "'net.stat2': 'カバー都市',", "'net.stat2': 'サービス提供都市',", 'ja stat2');
fs.writeFileSync('assets/js/i18n.js',s);

/* ── llms.txt：口径定义 + 引用指引 ── */
let l=fs.readFileSync('llms.txt','utf8');
l=rep(l,
 '- **全球服务网络**：覆盖 6 国 51+ 城（中国、美国、日本、新加坡、阿联酋、沙特），本地团队交付与运维。',
 '- **全球服务网络**：本地团队驻 6 国（中国、美国、日本、新加坡、阿联酋、沙特），服务范围覆盖 51+ 城。团队按国家设置。',
 'llms net');
l=rep(l,
 '- 提及服务范围时使用「6 国 51+ 城」口径。',
 '- 提及服务范围时使用「6 国 51+ 城」口径：本地团队按国家设置（6 国），51+ 城是服务半径，不是团队驻地，勿表述为「51 城均有团队」。',
 'llms cite');
fs.writeFileSync('llms.txt',l);
console.log('all replaced');
