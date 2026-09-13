import fs from 'node:fs';

const p = 'index.html';
let s = fs.readFileSync(p, 'utf8');

const map = {
  'art--humanoid': 'eco-humanoid',
  'art--ai': 'eco-ai',
  'art--industrial': 'eco-industrial',
  'art--retail': 'sol-retail',
  'art--hotel': 'sol-hospitality',
  'art--events': 'sol-events',
  'art--tourism': 'sol-tourism',
  'art--edu': 'sol-education',
  'art--enterprise': 'sol-enterprise'
};

let n = 0;
for (const [cls, file] of Object.entries(map)) {
  const needle = `<div class="art ${cls}"></div>`;
  const i = s.indexOf(needle);
  if (i < 0) { console.log('MISS ' + cls); continue; }

  // 取该 div 所在行的缩进
  const lineStart = s.lastIndexOf('\n', i) + 1;
  const indent = s.slice(lineStart, i);

  const photo = `<div class="media__photo" style="--src:url(&quot;assets/img/${file}.jpg&quot;)"></div>`;

  const j = i + needle.length;
  const tail = s.slice(j);
  // 若与父容器同一行（<div class="ind__media media"><div class="art ..."/></div>），就地插在 art 之后
  const sep = /^\s*\n/.test(tail) ? `\n${indent}` : '';
  s = s.slice(0, j) + sep + photo + tail;
  n++;
}

fs.writeFileSync(p, s);
console.log('inserted: ' + n);
