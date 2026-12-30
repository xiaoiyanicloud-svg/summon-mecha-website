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
  return ['/products/', ...Array.from({ length: Math.max(0, Math.ceil(state.items.size / 48) - 1) }, (_, i) => '/products/?page=' + (i + 2)),
    ...enabled.map(f => '/services/' + f + '/'), ...Array.from(state.items.keys(), product)];
}

function sitemap(state, settings) {
  const list = urls(state, settings.enabled).flatMap(route =>
    locales.map(lang => '<url><loc>' + escape(state.origin + base(lang) + route) + '</loc></url>'));
  return '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
    + list.join('') + '</urlset>';
}

function view(state, lang, route, page, t, local, pageNo) {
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
    const specs = v.specs.map(s => '<dt>' + escape(s.label) + '</dt><dd>' + escape(s.value) + '</dd>').join('');
    const media = v.media.filter(m => state.assets.has(m.sha256)).map(m => {
      const src = '/media/pc/' + m.sha256;
      return m.type === 'image' ? '<img loading="lazy" src="' + src + '" width="' + m.width + '" height="' + m.height
        + '" alt="' + escape(m.alt) + '">' : '<video controls preload="metadata" src="' + src + '" aria-label="' + escape(m.alt) + '"></video>';
    }).join('');
    const body = '<article class="pc-more"><p>' + escape(v.description) + '</p><dl class="pc-spec">' + specs + '</dl>'
      + v.compatibility.map(s => '<p>' + escape(s) + '</p>').join('')
      + '<p>' + t('资料版本', 'Technical version', '資料バージョン') + ' ' + item.version + '</p>'
      + '<div class="pc-cards">' + media + '</div><p>' + intro + '</p></article>';
    return { title: v.title, description: v.description, html: body, index: true, type: 'Product',
      specs: v.specs, version: item.version };
  }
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
