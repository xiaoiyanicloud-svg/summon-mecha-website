// 只核对独立本机实例。无业务写请求，运行前仍需获得验收确认。
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { PUBLIC_HTML } = createRequire(import.meta.url)('../server/public.js');
const [nodeOrigin, offlineOrigin, staticOrigin] = process.argv.slice(2);
for (const value of [nodeOrigin, offlineOrigin, staticOrigin]) {
  const url = new URL(value);
  assert.ok(url.origin === value && url.protocol === 'http:' && url.hostname === '127.0.0.1' && Number(url.port) > 1024);
}
assert.equal(new Set([nodeOrigin, offlineOrigin, staticOrigin]).size, 3);
assert.equal(process.env.NODE_ENV, 'test');
assert.equal(process.env.PC_MATRIX_APPROVED, 'isolated');
const flows = ['rent', 'buy', 'skills', 'develop', 'parts', 'support'];
const read = async (origin, route) => {
  const res = await fetch(origin + route, { redirect: 'error', signal: AbortSignal.timeout(10000) });
  const text = await res.text();
  return { status: res.status, text };
};
const head = html => html.match(/<title>[^<]*<\/title>|<link[^>]*(?:canonical|alternate)[^>]*>|<meta[^>]*(?:description|og:)[^>]*>|<script type="application\/ld\+json">[\s\S]*?<\/script>/g);
assert.equal(PUBLIC_HTML.length, 27);
for (const route of PUBLIC_HTML) {
  const original = await read(staticOrigin, route);
  assert.equal(original.status, 200);
  assert.ok(head(original.text)?.length);
  assert.doesNotMatch(original.text, /data-pc-active=|nav\.products/);
  for (const origin of [nodeOrigin, offlineOrigin]) {
    const page = await read(origin, route);
    assert.equal(page.status, 200);
    assert.deepEqual(head(page.text), head(original.text));
  }
}
for (const prefix of ['', '/en', '/ja']) {
  for (const origin of [nodeOrigin, offlineOrigin]) {
    const home = await read(origin, prefix + '/');
    assert.ok(home.text.includes('href="' + prefix + '/products/"'));
    for (const flow of flows) {
      const route = prefix + '/services/' + flow + '/';
      assert.ok(home.text.includes('href="' + route + '"'));
      const page = await read(origin, route);
      assert.equal(page.status, 200);
      assert.ok(page.text.includes('data-ref="' + flow + '"') && page.text.includes('#pc-contact'));
      assert.doesNotMatch(page.text, /csrf_token|customer_id|amount_minor|session_id/);
    }
  }
}
for (const origin of [nodeOrigin, offlineOrigin, staticOrigin]) {
  for (const route of ['/pc-gateway.json', '/pc-public.json', '/server/pc-public.js', '/pc-public-status.json']) {
    assert.ok([403, 404].includes((await read(origin, route)).status));
  }
}
const active = await read(nodeOrigin, '/pc-api/v1/markets');
assert.equal(active.status, 200);
assert.ok(JSON.parse(active.text).data.items.length >= 2);
assert.equal((await read(offlineOrigin, '/pc-api/v1/markets')).status, 503);
console.log('公开 HTML 与分发入口已核对，浏览器及区域资格需要另行核验。');
