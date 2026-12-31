'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { DATA_DIR } = require('./config');

const hash = data => createHash('sha256').update(data).digest('hex');
const uuid = s => typeof s === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(s);
const hex = s => typeof s === 'string' && /^[0-9a-f]{64}$/.test(s);
const valid = ok => { if (!ok) throw new Error('publication unavailable'); };
const line = (s, n = 200) => typeof s === 'string' && s.length > 0 && s.length <= n && !/[<>\x00-\x1f]/.test(s);
const locales = ['zh', 'en', 'ja'];
const base = lang => lang === 'zh' ? '' : '/' + lang;
const product = ref => '/products/' + ref + '/';
const escape = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
let cached;

function readFile(name, limit) {
  const file = path.join(DATA_DIR, name);
  const st = fs.lstatSync(file);
  valid(st.isFile() && st.size > 0 && st.size <= limit);
  return fs.readFileSync(file);
}

function parse(bytes, pin) {
  valid(hash(bytes) === pin.sha256);
  const data = JSON.parse(bytes.toString('utf8'));
  valid(data.schema === 1 && data.revision === pin.revision && Array.isArray(data.items) && data.items.length <= 15000);
  const ids = new Set();
  for (const item of data.items) {
    valid(uuid(item.ref) && !ids.has(item.ref) && uuid(item.approval_ref) && Number.isSafeInteger(item.revision) && item.revision > 0);
    ids.add(item.ref);
    if (item.status === 'withdrawn') continue;
    valid(item.status === 'public' && uuid(item.model) && item.replayed !== true && Number.isSafeInteger(item.version)
      && item.version > 0 && Number.isFinite(Date.parse(item.expires)) && Array.isArray(item.previous));
    for (const prev of item.previous) {
      valid(uuid(prev) && !ids.has(prev));
      ids.add(prev);
    }
    if (item.browse !== undefined) {
      valid(item.browse && browseTypes.includes(item.browse.category) && (item.browse.brand === '' || line(item.browse.brand)) && (item.browse.brand_en === '' || line(item.browse.brand_en)) && Array.isArray(item.browse.flows) && (item.browse.preview_only === true ? item.browse.reference_only === true && item.browse.flows.length === 0 : item.browse.flows.length > 0) && item.browse.flows.every(f => browseFlows.includes(f)) && new Set(item.browse.flows).size === item.browse.flows.length);
    }
    for (const lang of locales) {
      const v = item.translations?.[lang];
      valid(v && line(v.title) && line(v.description, 2400) && Array.isArray(v.compatibility) && Array.isArray(v.specs)
        && Array.isArray(v.media) && v.specs.every(s => line(s.label) && line(s.value)) && v.compatibility.every(s => line(s)));
      for (const m of v.media) {
        valid(hex(m.sha256) && line(m.alt) && ['image', 'video'].includes(m.type)
          && ['image/png', 'image/jpeg', 'image/webp', 'video/mp4'].includes(item.assets[m.sha256])
          && item.assets[m.sha256].startsWith(m.type + '/') && [m.width, m.height].every(n => Number.isInteger(n) && n > 0 && n <= 16384));
      }
    }
  }
  return data;
}

// 只读挂载的发布批次与紧急撤回清单分离。每次读取都检查撤回水位，禁止复用失联前的旧快照。
function snapshot(settings) {
  const pin = settings.publication;
  if (!pin) return null;
  valid(Number.isSafeInteger(pin.revision) && pin.revision > 0 && hex(pin.sha256));
  const now = Date.now();
  const gate = JSON.parse(readFile('pc-public-status.json', 1024 * 1024).toString('utf8'));
  const expires = Date.parse(gate.expires);
  valid(gate.revision === pin.revision && gate.sha256 === pin.sha256 && expires > now && expires <= now + 300000
    && Array.isArray(gate.withdrawn) && gate.withdrawn.every(uuid) && Array.isArray(gate.blocked_media) && gate.blocked_media.every(hex));
  if (!cached || cached.hash !== pin.sha256 || cached.data.revision !== pin.revision) {
    cached = { hash: pin.sha256, data: parse(readFile('pc-public.json', 64 * 1024 * 1024), pin) };
  }
  const withdrawn = new Set(gate.withdrawn);
  const prohibited = new Set(gate.blocked_media);
  const items = new Map(), aliases = new Map(), assets = new Map();
  for (const item of cached.data.items) {
    if (item.status === 'withdrawn' || withdrawn.has(item.ref) || withdrawn.has(item.model) || Date.parse(item.expires) <= now) {
      withdrawn.add(item.ref);
      continue;
    }
    items.set(item.ref, item);
    for (const id of item.previous) if (!withdrawn.has(id)) aliases.set(id, item.ref);
    for (const lang of locales) for (const m of item.translations[lang].media) {
      if (prohibited.has(m.sha256)) continue;
      const mime = item.assets[m.sha256];
      valid(!assets.has(m.sha256) || assets.get(m.sha256) === mime);
      assets.set(m.sha256, mime);
    }
  }
  return { items, aliases, assets, withdrawn, origin: settings.origin, revision: pin.revision };
}

function urls(state, enabled) {
  // 仅供参考的资料可在目录中浏览，详情页声明 noindex，不向站点地图提交这些链接。
  const indexable = Array.from(state.items.values()).filter(item => item.browse?.reference_only !== true);
  return ['/products/', ...Array.from({ length: Math.max(0, Math.ceil(state.items.size / 48) - 1) }, (_, i) => '/products/?page=' + (i + 2)),
    ...enabled.map(f => '/services/' + f + '/'), ...indexable.map(item => product(item.ref))];
}

function sitemap(state, settings) {
  const list = urls(state, settings.enabled).flatMap(route =>
    locales.map(lang => '<url><loc>' + escape(state.origin + base(lang) + route) + '</loc></url>'));
  return '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
    + list.join('') + '</urlset>';
}

const browseFlows = ['rent','buy','skills','develop','parts','support'];
const browseTypes = ['humanoid','quadruped','cleaning','delivery','industrial','arm','special','reception','accessory','skill','other'];
const flowTitle = {rent:['机器人租赁','Robot rental','ロボットレンタル'],buy:['机器人购买','Robot purchase','ロボット購入'],skills:['技能升级','Skill upgrades','機能追加'],develop:['定制开发','Custom development','個別開発'],parts:['配件与套件','Parts & kits','部品・キット'],support:['部署与运维','Setup & support','導入・保守']};
const typeTitle = {humanoid:['人形机器人','Humanoids','人型'],quadruped:['四足机器人','Quadrupeds','四足'],cleaning:['商用清洁','Cleaning','清掃'],delivery:['配送机器人','Delivery','配送'],industrial:['工业机器人','Industrial robots','産業用'],arm:['机械臂','Robot arms','ロボットアーム'],special:['特种机器人','Special-purpose robots','特殊ロボット'],reception:['接待互动','Reception','受付'],accessory:['配件与套件','Accessories','部品'],skill:['技能软件','Skills','スキル'],other:['其他产品','Other products','その他']};
function browseInfo(item) {
  const s=item.translations.zh, name=s.title, brand=item.browse?.brand || s.specs.find(x=>x.label==='品牌')?.value || '';
  let category=item.browse?.category;
  if (!category || !browseTypes.includes(category)) category=/四足|机器狗/.test(name)?'quadruped':/人形/.test(name)?'humanoid':/技能/.test(name)?'skill':/夹爪|配件|电池|充电桩|相机/.test(name)?'accessory':/机械臂|机器臂/.test(name)?'arm':'other';
  const flows=item.browse?.flows || (/日租|租赁/.test(name)?['rent']:category==='skill'?['skills']:category==='accessory'?['parts']:['buy']);
  return { category, brand, brandEn:item.browse?.brand_en||brand, flows, previewOnly:item.browse?.preview_only===true, referenceOnly:item.browse?.reference_only===true };
}
/* Manufacturer reference photos for generic entries and two known incorrect source thumbnails.
 * Reference examples are not a confirmed vendor/SKU match or offer. A blocked source image
 * never triggers its replacement; new legitimate source images take precedence.
 */
const catalogArt = Object.freeze({
  'b7c6d48e-7aea-5d9f-9a23-7fd123e96dba': ['walker-s2-official.jpg','UBTECH','scene'],
  '2aceee84-3218-5921-8acb-43cb56a38e88': ['gripper-robotiq.webp','Robotiq','product'],
  '8229072e-146d-525f-895b-1339291c0329': ['charger-mir.webp','MiR','product'],
  '2f4e34a6-6de0-5b36-93ed-bc925e4cedfb': ['battery-dnk.webp','DNK Power','product'],
  '5ef4cb42-15b2-529c-a75b-6011e9c2ab7b': ['dance-agibot.webp','AGIBOT','scene'],
  '48e5fa47-5d23-58ca-a7f3-225c6386a4a0': ['guide-ubtech.webp','UBTECH','scene'],
  '4c63d5d7-8bf8-5996-b050-821fecbccba9': ['welcome-ubtech.webp','UBTECH','scene'],
  'b39ecbc9-da97-51fe-9f0d-caf02123c809': ['camera-mecheye.webp','Mech-Mind','product','fae56edae4352f183908d4959b072e446e057e5e756465468b556dd3f4cbca72'],
  'd18b1992-51d1-516b-a00e-f98a52fe8baf': ['hand-ur.webp','UR / PSYONIC','product','de6a59fb68f2d5de3cb6b9f9f0725748a21c06406f0785f1076aefd1d6a23d02']
});
function isIncorrectArt(item,m) { return !!catalogArt[item.ref]?.[3] && m.sha256===catalogArt[item.ref][3]; }
function referenceArt(item, lang, t, state) {
  const v=item.translations[lang], data=catalogArt[item.ref];
  if(!data || (v.media.length && !(v.media.every(m=>isIncorrectArt(item,m)&&state.assets.has(m.sha256))))) return '';
  const [file,source,kind]=data;
  const credit=source+' · '+(kind==='scene'?t('官网场景参考','Official scene reference','公式事例参考'):t('产品参考图','Product reference','製品参考画像'));
  return '<img class="pc-reference-art pc-reference-'+kind+'" loading="lazy" src="/assets/img/pc-catalog/'+file+'" alt="'+escape(v.title+' · '+credit)+'"><span class="pc-reference-credit">'+escape(credit)+'</span>';
}
function serviceArt(flow, lang, t, enabled) {
  if(!enabled.includes(flow) || !['develop','support'].includes(flow))return '';
  const title=t(...flowTitle[flow]); const url=base(lang)+'/services/'+flow+'/';
  const visual=flow==='develop'?'eco-custom.webp':'eco-service.webp';
  return '<article class="pc-card pc-global-card pc-service-art"><div class="pc-picture"><img loading="lazy" src="/assets/img/'+visual+'" alt="'+escape(title)+'"><span class="pc-reference-credit">'+t('服务场景示意','Service illustration','サービスイメージ')+'</span></div><div class="pc-card-text"><h3><a class="pc-title" href="'+url+'">'+escape(title)+'</a></h3><div class="pc-global-card-foot"><small>'+t('按需求与地区核实','Subject to scope and region','地域・要件を確認')+'</small><a class="pc-global-cta" href="'+url+'">'+t('了解服务','Explore service','サービスを見る')+' →</a></div></div></article>';
}
function publicBrowse(state, lang, t, pageNo, params, enabled) {
  const route=base(lang)+'/products/';
  const entries=state?Array.from(state.items.values()).map(item=>({item,info:browseInfo(item)})):[];
  const cfg=(k,allowed,other)=>allowed.includes(params.get(k))?params.get(k):other;
  const flow=cfg('flow',['all',...browseFlows],'all'),category=cfg('category',browseTypes,'all'),sort=cfg('sort',['relevance','name'],'relevance');
  const q=(params.get('q')||'').trim().slice(0,100), brands=Array.from(new Set(params.getAll('brand').filter(b=>b.length<=200))).slice(0,30);
  const href=(changes={})=>{const out=new URLSearchParams();const filters={flow,category,sort,q,brand:brands,...changes};if(filters.flow!=='all')out.set('flow',filters.flow);if(filters.category!=='all')out.set('category',filters.category);if(filters.sort!=='relevance')out.set('sort',filters.sort);if(filters.q)out.set('q',filters.q);for(const b of filters.brand||[])out.append('brand',b);if(filters.page>1)out.set('page',String(filters.page));return route+(out.size?'?'+out:'');};
  const title=(f)=>t(...flowTitle[f]);
  const tabFlows=browseFlows.filter(f=>enabled.includes(f));
  const icons={rent:'<rect x="5" y="6" width="14" height="13" rx="3"/><path d="M9 3v3m6-3v3M9 12h.01m6 0h.01M9 16h6"/>',buy:'<path d="M3 4h2l2 11h12l2-8H6m3 12h.01m8 0h.01"/>',skills:'<path d="M12 3v12m-5-7 5-5 5 5M4 17v4h16v-4"/>',develop:'<path d="m8 5-6 7 6 7m8-14 6 7-6 7M14 3l-4 18"/>',parts:'<path d="m12 3 9 5-9 5-9-5 9-5zm-9 10 9 5 9-5M3 18l9 4 9-4"/>',support:'<path d="m12 3 8 4v6c0 4-4 7-8 9-4-2-8-5-8-9V7l8-4zm-4 9 3 3 5-6"/>'};
  const icon=f=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[f]+'</svg>';
  const filteredByFlow=entries.filter(x=>flow==='all'||x.info.flows.includes(flow));
  const categories=Array.from(new Set(filteredByFlow.map(x=>x.info.category)));
  const brandMap=new Map(filteredByFlow.filter(x=>x.info.brand).map(x=>[x.info.brand,x.info.brandEn]));
  let matches=filteredByFlow.filter(x=>(category==='all'||x.info.category===category)&&(!brands.length||brands.includes(x.info.brand))&&(!q||[x.item.translations[lang].title,x.item.translations.zh.title,x.info.brand,x.info.brandEn,x.item.translations[lang].description].join(' ').toLocaleLowerCase().includes(q.toLocaleLowerCase())));
  if (sort==='name') matches.sort((a,b)=>a.item.translations[lang].title.localeCompare(b.item.translations[lang].title,lang));
  const max=Math.max(1,Math.ceil(matches.length/48));if(!Number.isInteger(pageNo)||pageNo<1||pageNo>max)return {status:404};
  const tabHtml='<nav class="pc-browse-tabs" aria-label="'+t('产品服务','Product services','製品サービス')+'">'+tabFlows.map(f=>'<a href="'+escape(href({flow:f,category:'all',brand:[],q:'',sort:'relevance'}))+'"'+(flow===f?' aria-current="page"':'')+'>'+icon(f)+escape(title(f))+'</a>').join('')+'</nav>';
  const hiddenInput=(n,v)=>'<input type="hidden" name="'+n+'" value="'+escape(v)+'">';
  const search='<form class="pc-public-search" action="'+route+'" method="get">'+hiddenInput('flow',flow)+hiddenInput('category',category)+brands.map(b=>hiddenInput('brand',b)).join('')+'<input type="search" name="q" value="'+escape(q)+'" placeholder="'+t('搜索机器人、品牌或技能','Search robots, brands or skills','ロボット・ブランド・スキルを検索')+'" aria-label="'+t('搜索产品','Search products','製品検索')+'"><button class="pc-btn pc-primary" type="submit">'+t('搜索','Search','検索')+'</button></form>';
  const selectedCategory=category==='all'?t('全部分类','All categories','全カテゴリー'):t(...typeTitle[category]);
  const catLinks=[['all',t('全部分类','All categories','全カテゴリー')],...categories.map(c=>[c,t(...typeTitle[c])])].map(([c,name])=>'<a class="pc-choice'+(category===c?' pc-selected':'')+'" href="'+escape(href({category:c}))+'"'+(category===c?' aria-current="true"':'')+'>'+escape(name)+'<span aria-hidden="true">›</span></a>').join('');
  const brandLinks=Array.from(brandMap).map(([b,en])=>'<a class="pc-global-brand'+(brands.includes(b)?' pc-selected':'')+'" href="'+escape(href({brand:brands.includes(b)?brands.filter(x=>x!==b):[...brands,b]}))+'" aria-pressed="'+String(brands.includes(b))+'"><span class="pc-brand-check" aria-hidden="true">'+(brands.includes(b)?'✓':'')+'</span>'+escape(lang==='zh'?b:en)+'</a>').join('');
  const filters='<aside class="pc-public-filters" aria-label="'+t('筛选产品','Filter products','製品絞り込み')+'"><h2>'+t('全部分类','Categories','カテゴリー')+'</h2><a class="pc-choice" href="'+escape(href({flow:'all',category:'all',brand:[],q:'',sort:'relevance'}))+'">'+t('全部产品','All products','全製品')+'</a>'+catLinks+'<hr><h2>'+t('品牌','Brands','ブランド')+'</h2>'+(brandLinks||'<p class="pc-sub">'+t('暂无品牌筛选','No brands','ブランドなし')+'</p>')+(brands.length?'<a href="'+escape(href({brand:[]}))+'">'+t('清除品牌','Clear brands','ブランド解除')+'</a>':'')+'</aside>';
  const cards=matches.slice((pageNo-1)*48,pageNo*48).map(({item,info})=>{const v=item.translations[lang];const m=v.media.find(m=>m.type==='image'&&state.assets.has(m.sha256)&&!isIncorrectArt(item,m)),dest=base(lang)+product(item.ref);const picture=m?'<img loading="lazy" src="/media/pc/'+m.sha256+'" width="'+m.width+'" height="'+m.height+'" alt="'+escape(m.alt)+'">':(referenceArt(item,lang,t,state)||'<span class="pc-no-image">'+t('暂无图片','No image available','画像準備中')+'</span>');const tag=t(...typeTitle[info.category]);const brand=lang==='zh'?info.brand:info.brandEn;return '<article class="pc-card pc-global-card"><div class="pc-picture">'+picture+'</div><div class="pc-card-text"><h3><a class="pc-title" href="'+dest+'">'+escape(v.title)+'</a></h3><div class="pc-tags"><span>'+escape(tag)+'</span>'+(brand?'<span>'+escape(brand)+'</span>':'')+'</div><div class="pc-global-card-foot"><small>'+(info.previewOnly?t('前沿展示 · 暂不可交易','Showcase only · not for sale','技術展示・取引不可'):info.referenceOnly?t('厂商已商用 · 本地供应待核实','Commercial model · supply unconfirmed','商用機種・供給要確認'):t('所在地供应待核实','Local availability unconfirmed','地域別供給は要確認'))+'</small><span class="pc-global-cta">'+t('查看详情','View details','詳細を見る')+' →</span></div></div></article>';}).join('');
  const empty='<div class="pc-notice"><p>'+t('当前没有已展示的匹配资料；服务资格需要按地区核实。','No matching public reference. Service availability requires local confirmation.','該当する公開資料がありません。地域別に確認が必要です。')+'</p>'+(flow==='all'?'':'<a class="pc-btn pc-primary" href="'+base(lang)+'/services/'+flow+'/">'+t('进入服务页面','Open service page','サービスページへ')+'</a>')+'<a class="pc-btn" href="'+escape(href({flow:'all',category:'all',brand:[],q:''}))+'">'+t('浏览全部','Show all','全製品')+'</a></div>';
  const pagination='<nav class="pc-pager">'+[pageNo-1,pageNo,pageNo+1].filter(n=>n>=1&&n<=max).map(n=>n===pageNo?'<span aria-current="page">'+n+'</span>':'<a href="'+escape(href({page:n}))+'">'+n+'</a>').join('')+'</nav>';
  const header='<div class="pc-global-topline"><p>'+t('探索全球机器人、技能与服务','Explore robots, skills and services','世界のロボット・スキル・サービス')+'</p>'+search+'</div>';
  const toolbar='<div class="pc-global-toolbar"><strong>'+escape(flow==='all'?t('全部产品','All products','全製品'):title(flow))+'</strong><span>'+matches.length+' '+t('项资料','references','件')+'</span><button type="button" class="pc-btn" data-pc-location>'+t('选择服务地','Choose an area','地域を選択')+'</button><a href="'+escape(href({sort:sort==='name'?'relevance':'name'}))+'">'+(sort==='name'?t('名称排序','Name order','名称順'):t('综合排序','Recommended','おすすめ'))+' ▾</a></div>';
  return {index:!!state,description:t('探索全球机器人、技能与服务；实际供应需另行核实。','Explore public robot, skill and service references; local availability requires confirmation.','公開製品・スキル・サービス。供給は地域別に確認。'),type:'CollectionPage',html:header+tabHtml+'<div class="pc-global-layout">'+filters+'<section class="pc-global-results">'+toolbar+(cards?'<div class="pc-cards pc-global-cards">'+cards+'</div>':(serviceArt(flow,lang,t,enabled)?'<div class="pc-cards pc-global-cards">'+serviceArt(flow,lang,t,enabled)+'</div>':empty))+(max>1?pagination:'')+'</section></div>'};
}

function view(state, lang, route, page, t, local, pageNo, params = new URLSearchParams(), enabled = browseFlows) {
  const intro = t('请选择实际服务地区，价格与交付条件需另行核实。',
    'Select your actual service area. Prices and delivery require confirmation.',
    '実際のサービス地域を選択してください。価格と提供条件は別途確認が必要です。');
  if (!['detail', 'catalog', 'service'].includes(page.key)) return {};
  if (page.key === 'detail') {
    if (state?.aliases.has(page.ref)) return { redirect: base(lang) + product(state.aliases.get(page.ref)) };
    const item = state?.items.get(page.ref);
    if (!item) {
      if (state?.withdrawn.has(page.ref)) return { status: 410 };
      return local ? {} : { status: 404 };
    }
    const v = item.translations[lang];
    // 详情只用这一条获准发布的资料。列表中的推断分类和默认业务不能作为商品事实。
    const browse = item.browse;
    const brand = lang === 'zh' ? browse?.brand : browse?.brand_en || browse?.brand;
    const properties = [
      [t('品牌', 'Brand', 'ブランド'), brand],
      [t('产品分类', 'Category', '製品カテゴリ'), browse && t(...typeTitle[browse.category])],
      [t('相关业务', 'Services', '関連サービス'), browse?.flows.map(f => t(...flowTitle[f])).join(' · ')]
    ].filter(([label, value]) => value && !v.specs.some(field => field.label === label && field.value === value));
    const row = ([label, value]) => '<dt>' + escape(label) + '</dt><dd>' + escape(value) + '</dd>';
    const about = v.description.trim() === v.title.trim() ? '' : '<p class="pc-description">' + escape(v.description) + '</p>';
    const specs = v.specs.map(s => row([s.label, s.value])).join('');
    const media = v.media.filter(m => state.assets.has(m.sha256)&&!isIncorrectArt(item,m)).map(m => {
      const src = '/media/pc/' + m.sha256;
      return m.type === 'image' ? '<img loading="lazy" src="' + src + '" width="' + m.width + '" height="' + m.height
        + '" alt="' + escape(m.alt) + '">' : '<video controls preload="metadata" src="' + src + '" aria-label="' + escape(m.alt) + '"></video>';
    }).join('');
    const referenceOnly=item.browse?.reference_only===true, previewOnly=item.browse?.preview_only===true;
    const source=item.browse?.source_url;
    const sourceLink=referenceOnly && typeof source==='string' && /^https:\/\/[a-z0-9.-]+\//i.test(source) ? '<p><a href="'+escape(source)+'" target="_blank" rel="noopener noreferrer">'+t('查看厂商资料','Manufacturer information','メーカー資料')+' ↗</a></p>' : '';
    const referenceNote=previewOnly?t('仅作前沿技术展示，暂不提供租赁、购买或报价。','Technology showcase only; rental, purchase and quotation unavailable.','技術展示のみ。レンタル・購入・見積は不可。'):referenceOnly?t('真实厂商机型，仅作全球选型参考；本平台当地供给、价格及交付需另外核实。','Manufacturer model for reference only; local supply, prices and delivery require separate verification.','メーカー機種の参考資料。現地供給・価格・納期は個別確認。'):intro;
    const pictures = media || referenceArt(item, lang, t, state);
    const body = '<article class="pc-detail pc-product-view' + (pictures ? '' : ' pc-text-only') + '">'
      + (pictures ? '<div class="pc-gallery pc-public-gallery">' + pictures + '</div>' : '')
      + '<div class="pc-product-info"><h2>' + t('产品详情', 'Product details', '製品詳細') + '</h2>' + about
      + (properties.length ? '<dl class="pc-spec pc-properties">' + properties.map(row).join('') + '</dl>' : '')
      + '<h3>' + t('技术参数', 'Specifications', '技術仕様') + '</h3>'
      + (specs ? '<dl class="pc-spec">' + specs + '</dl>' : '<p class="pc-sub">'
        + t('技术参数暂未发布，可联系团队索取。', 'Specifications have not been published. Contact us for details.', '仕様は未公開です。詳細はお問い合わせください。') + '</p>')
      + (v.compatibility.length ? '<h3>' + t('兼容信息', 'Compatibility', '互換性') + '</h3>'
        + v.compatibility.map(s => '<p>' + escape(s) + '</p>').join('') : '')
      + '<small>' + t('资料版本', 'Technical version', '資料バージョン') + ' ' + item.version + '</small>'
      + '<p class="pc-availability-note">' + escape(referenceNote) + '</p>'
      + '<div class="pc-tools">' + sourceLink + '<a class="pc-link" href="' + base(lang) + '/#pc-contact">'
      + t('咨询产品资料', 'Ask about this product', '製品について問い合わせる') + '</a></div></div></article>';
    return { title: v.title, description: v.description, html: body, index: !referenceOnly, type: referenceOnly?'WebPage':'Product',
      specs: v.specs, version: item.version, referenceOnly };
  }
  if (page.key === 'catalog') return publicBrowse(state, lang, t, pageNo, params, enabled);
  const maxPage = state ? Math.max(1, Math.ceil(state.items.size / 48)) : 1;
  if (page.key === 'catalog' && (!Number.isInteger(pageNo) || pageNo < 1 || pageNo > maxPage)) return { status: 404 };
  const pager = page.key === 'catalog' ? [pageNo - 1, pageNo + 1].filter(n => n >= 1 && n <= maxPage)
    .map(n => '<a href="' + base(lang) + '/products/' + (n > 1 ? '?page=' + n : '') + '">' + n + '</a>').join(' · ') : '';
  const list = page.key === 'catalog' && state ? Array.from(state.items.values()).slice((pageNo - 1) * 48, pageNo * 48).map(item =>
    '<li><a href="' + base(lang) + product(item.ref) + '">' + escape(item.translations[lang].title) + '</a></li>').join('') : '';
  const note = page.summary || intro;
  return { index: !!state, description: note, type: page.key === 'catalog' ? 'CollectionPage' : 'WebPage',
    html: '<div class="pc-public-copy"><p>' + escape(note) + '</p>' + (list ? '<ul class="pc-cards">' + list + '</ul>' + pager : '') + '</div>' };
}

module.exports = { snapshot, sitemap, view, escape, locales, base };
