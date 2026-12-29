import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { cleanEnv, withWebsite } from './global-pc-lab.mjs'

export async function gatewayTest(source, { local, browserSession }, run) {
  return withWebsite(async ({ site, data, base, mockURL, start, mountPC, profile }) => {
    // 提交前仅在临时副本装入以下待核验文件。不从外部指定站点代码。
    const candidate = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
    for (const name of ['server/index.js', 'server/pc-gateway.js', 'README.md']) {
      const file = path.join(candidate, name)
      assert.equal(fs.lstatSync(file).isFile(), true)
      fs.copyFileSync(file, path.join(site, name))
    }
    const checks = []
    for (const name of ['config-gate.mjs', 'docs-gate.mjs', 'check.mjs']) {
      execFileSync(process.execPath, ['_tools/' + name, ...(name === 'check.mjs' ? ['--quiet'] : [])], {
        env: cleanEnv(), cwd: site, windowsHide: true, timeout: 90000, stdio: 'pipe'
      })
      checks.push(name)
    }
    const request = async (url, options = {}) => fetch(base + url, { signal: AbortSignal.timeout(15000),
      redirect: 'manual', ...options })
    const old = async () => {
      const res = []
      for (const url of ['/', '/en/', '/ja/', '/api/content/catalog', '/admin']) {
        const response = await request(url)
        const content = await response.text()
        assert.ok(response.status === 200 || url === '/admin' && [301, 302, 308].includes(response.status))
        if (url.endsWith('/')) assert.ok(content.includes('id="summonInput"'))
        if (url.includes('catalog')) assert.ok(Object.keys(JSON.parse(content)).length)
        res.push([url, response.status])
      }
      return res
    }
    await start()
    const before = await old()
    assert.equal((await request('/pc-api/v1/markets')).status, 404)
    await run(base, async ({ ports, map }) => {
      const log = []
      let offline = false
      mountPC(async (req, res) => {
        const region = ['cn', 'intl'].find(r => req.headers.host === 'pc-' + r + '.example.invalid')
        assert.ok(region)
        for (const header of ['x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto', 'forwarded',
          'x-internal-key', 'x-region', 'authorization', 'x-guest-key']) assert.ok(!req.headers[header])
        if (req.headers.cookie) assert.ok(/^__Secure-pc-[a-z-]+=[^;]+$/.test(req.headers.cookie))
        log.push(region)
        if (offline && region === 'intl') { res.writeHead(503); res.end(); return }
        const body = []
        for await (const part of req) body.push(part)
        const result = await local(ports[region], req.url, req.headers, req.method, Buffer.concat(body))
        res.writeHead(result.status, result.headers)
        res.end(result.text)
      })
      const file = path.join(data, 'pc-gateway.json')
      const targets = Object.entries(map).map(([region, markets]) => ({
        host: 'pc-' + region + '.example.invalid', origin: mockURL, markets
      }))
      const write = rows => fs.writeFileSync(file, JSON.stringify({ enabled: true, origin: base, targets: rows }))
      write(targets)
      const list = await request('/pc-api/v1/markets?locale=zh')
      assert.equal(list.status, 200, 'W list')
      const markets = (await list.json()).data.items.map(x => x.code)
      assert.deepEqual(markets, ['test-cn', 'test-a', 'test-b'])
      const ctx = '/pc-api/v1/test-cn/context'
      const startCount = log.length
      for (const [url, expected, headers] of [
        ['/pc-api/v1/unregistered/context', 404, {}], [ctx, 403, { Authorization: 'Bearer synthetic' }],
        [ctx, 403, { Origin: 'https://outside.invalid' }], [ctx, 403, { 'X-Region': 'INTL' }]
      ]) assert.equal((await request(url, { headers })).status, expected)
      assert.equal((await local(Number(new URL(base).port), ctx, { Host: 'other.invalid' })).status, 403)
      assert.equal(log.length, startCount)
      assert.equal((await request(ctx, { headers: {
        Cookie: 'admin=synthetic; other=irrelevant', 'X-Forwarded-Host': 'untrusted.invalid', Forwarded: 'for=127.0.0.1'
      } })).status, 200)
      assert.deepEqual(log.slice(startCount), ['cn'])
      const session = {}
      const metrics = await browserSession({ allowed: [base], width: 1440, height: 900, profile }, async (page, _, context) => {
        await page.goto(base + '/', { waitUntil: 'domcontentloaded' })
        const second = await context.newPage()
        await second.goto(base + '/ja/', { waitUntil: 'domcontentloaded' })
        // 令牌只在本地浏览器页面内使用，证据只写入状态和计数。
        const init = async (tab, market) => tab.evaluate(async code => {
          const result = await fetch('/pc-api/v1/' + code + '/context')
          const { data } = await result.json()
          if (!data?.csrf_token) throw new Error('missing-context')
          window.qaToken = data.csrf_token
          return [result.status, data.market, data.region, data.session_state]
        }, market)
        session.a = await init(page, 'test-cn')
        session.b = await init(second, 'test-a')
        assert.deepEqual(session.a, [200, 'test-cn', 'CN', 'guest'])
        assert.deepEqual(session.b, [200, 'test-a', 'INTL', 'guest'])
        const submit = (tab, code, missing = false) => tab.evaluate(async ([market, omit]) => {
          const response = await fetch('/pc-api/v1/' + market + '/session-proof', {
            method: 'POST', body: '{}', headers: { 'Content-Type': 'application/json',
              ...(!omit && { 'X-CSRF-TOKEN': window.qaToken }) }
          })
          const result = await response.json()
          return [response.status, result.data?.value ?? result.error?.code]
        }, [code, missing])
        session.proof = [
          await submit(page, 'test-cn', true), await submit(page, 'test-cn'),
          await submit(second, 'test-cn'), await submit(second, 'test-a'), await submit(page, 'test-cn')
        ]
        assert.deepEqual(session.proof, [[403, 'CSRF_FAILED'], [200, 1], [403, 'CSRF_FAILED'], [200, 1], [200, 2]])
        session.cookies = (await context.cookies()).filter(x => x.name.startsWith('__Secure-pc-'))
          .map(({ name, path, secure, httpOnly, sameSite }) => ({ name, path, secure, httpOnly, sameSite }))
        assert.ok(session.cookies.length === 2 && session.cookies.every(c => c.secure && c.httpOnly && c.sameSite === 'Lax'))
        await second.close()
      })
      assert.deepEqual(metrics.errors, [])
      offline = true
      const last = log.length
      assert.equal((await request('/pc-api/v1/test-a/context')).status, 503)
      assert.deepEqual(log.slice(last), ['intl'])
      assert.equal((await request(ctx)).status, 200)
      assert.deepEqual((await (await request('/pc-api/v1/markets')).json()).data.items.map(x => x.code), ['test-cn'])
      assert.deepEqual(await old(), before)
      write([targets[0], { ...targets[1], markets: ['test-cn'] }])
      assert.equal((await request(ctx)).status, 503)
      write([])
      assert.equal((await request(ctx)).status, 503)
      fs.writeFileSync(file, '{"enabled":false}')
      assert.equal((await request(ctx)).status, 404)
      assert.deepEqual(await old(), before)
      return { before, checks, markets, session, browser: metrics.browser, blocked: metrics.blocked,
        errors: metrics.errors, calls: log, fallback: 0, after: before }
    })
  }, source)
}
