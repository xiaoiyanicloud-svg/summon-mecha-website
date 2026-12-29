/* 旧官网基线。唯一运行入口在 global-pc-lab 的全新工作副本。 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { cleanEnv, withWebsite } from './global-pc-lab.mjs'

const flows = ['rent', 'buy', 'skills', 'develop', 'parts', 'support']
const locales = { zh: '/', en: '/en/', ja: '/ja/' }
const digest = text => createHash('sha256').update(text).digest('hex')

export function staticChecks(site) {
  const runs = []
  for (const args of [['check'], ['i18n-lock', '--check'], ['i18n-text', '--check'], ['i18n-meta', '--check'],
    ['url-gate', '--static'], ['static-allowlist'], ['docs-gate']]) {
    const [name, ...rest] = args
    const file = '_tools/' + name + '.mjs'
    const result = spawnSync(process.execPath, [file, ...rest], { cwd: site, windowsHide: true,
      env: cleanEnv(), timeout: 120000, maxBuffer: 4e6, encoding: 'utf8' })
    runs.push({ command: [file, ...rest].join(' '), status: result.status,
      warnings: result.stdout?.match(/警告 \d+/)?.[0] || null })
    if (result.status) console.log(name, String(result.stdout).split(/\r?\n/).filter(l => /✗|错误|失败|缺失/.test(l)).slice(0, 4),
      String(result.stderr).split(/\r?\n/).slice(0, 3))
  }
  return runs
}

export async function captureWebsite(lab, browserSession, evidence) {
  const { site, base, admin, profile, hits } = lab
  const report = { gates: staticChecks(site), pages: [], requests: [], ui: {}, failures: [] }
  const expect = (ok, what) => { if (!ok) report.failures.push(what) }
  expect(report.gates.every(r => r.status === 0), 'static-gates')
  await lab.start()
  const paths = [...fs.readFileSync(path.join(site, 'sitemap.xml'), 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)]
    .map(m => new URL(m[1]).pathname)
  expect(paths.length === 27 && new Set(paths).size === 27, 'static-routes')
  const request = async (route, extra = {}) => {
    assert.equal(new URL(route, base).origin, base)
    return fetch(base + route, { redirect: 'manual', signal: AbortSignal.timeout(15000), ...extra })
  }
  for (const route of paths) {
    const response = await request(route)
    const body = await response.text()
    const canonical = body.match(/<link rel="canonical" href="([^"]+)"/i)?.[1] || ''
    report.pages.push({ route, status: response.status, html: digest(body), canonical,
      lang: body.match(/<html[^>]+lang="([^"]+)"/)?.[1], title: body.match(/<title>([^<]+)<\/title>/)?.[1],
      alternate: (body.match(/hreflang=/gi) || []).length, jsonLD: (body.match(/application\/ld\+json/gi) || []).length })
    expect(response.status === 200 && canonical.endsWith(route), route)
  }
  const api = async (route, status, body, headers = {}) => {
    const response = await request('/api/' + route, {
      method: body ? 'POST' : 'GET', headers: { Origin: base, 'Content-Type': 'application/json', ...headers },
      body: body ? JSON.stringify(body) : undefined
    })
    const text = await response.text()
    const value = response.headers.get('content-type')?.includes('application/json') && text ? JSON.parse(text) : {}
    report.requests.push({ route, status: response.status, keys: Object.keys(value).sort() })
    expect(response.status === status, route + '-' + response.status)
    return value
  }
  await api('settings', 200)
  await api('content/catalog', 200)
  await api('content/solutions', 200)
  await api('admin/summary', 401)
  await api('admin/login', 403, { password: 'qa-wrong-value' })
  await api('advisor/turn', 400, { v: 2 })
  await api('advisor/turn', 403, { v: 1 }, { Origin: 'http://denied.invalid' })
  await api('advisor/events', 204, { v: 1, session: randomUUID(), event: 'start', entry: 'free', flow: 'rent', market: 'global' })
  const recommend = await api('recommend', 200, { need: '合成商场咨询', lang: 'zh' })
  expect(!!recommend.ref && !!recommend.robot, 'legacy-recommend')
  let step, snap
  try {
    report.browser = await browserSession({ allowed: [base], width: 1440, height: 960, profile },
      async (page, metrics) => {
        page.setDefaultTimeout(15000)
        snap = name => page.screenshot({ path: path.join(evidence, name + '.jpg'),
          type: 'jpeg', quality: 81, animations: 'disabled' })
        try {
          for (const [language, entry] of Object.entries(locales)) {
            step = language + '-home'
            await page.goto(base + entry, { waitUntil: 'load', timeout: 30000 })
            await page.waitForFunction(lang => window.I18N?.lang === lang, language)
            await page.evaluate(() => document.fonts.ready)
            const ui = report.ui[language] = { actions: [], widths: [] }
            const clear = page.locator('#smConsultDrafts [data-consult-action="clear"]')
            ui.restoredDrafts = await clear.count()
            if (ui.restoredDrafts) {
              await snap(language + '-restored')
              // 仅通过原按钮移除本次合成草稿，避免下一种语言首屏混入上一次操作。
              for (let i = 0; i < ui.restoredDrafts; i++) await clear.first().click()
              expect(await clear.count() === 0, step + '-reset')
            }
            await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
            const buttons = page.locator('.dir-btn--service')
            const old = await buttons.evaluateAll(nodes => nodes.map(node => node.dataset.flow))
            expect(old.join(',') === flows.join(','), step + '-flows')
            ui.title = await page.title()
            ui.nav = await page.locator('a[data-i18n="nav.robots"]').first().textContent()
            await page.waitForFunction(() => {
              const video = document.querySelector('#heroVideo')
              return !video || !video.offsetWidth || video.readyState >= 2
            })
            await page.waitForTimeout(1550)
            for (const width of [1920, 1440, 1280, 1024, 720, 375, 360]) {
              await page.setViewportSize({ width, height: width < 720 ? 812 : 960 })
              const layout = await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => {
                const rects = [...document.querySelectorAll('.dir-btn--service')].map(el => el.getBoundingClientRect())
                resolve({ width: innerWidth, document: document.documentElement.scrollWidth,
                  visible: rects.filter(r => r.width > 0 && r.height >= 34 && r.left >= -1 && r.right <= innerWidth + 1).length })
              }))))
              ui.widths.push(layout)
              expect(layout.width === width && layout.document <= width + 1 && layout.visible === 6, step + '-' + width)
              if ([1920, 1440, 1024, 375].includes(width)) {
                await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
                await snap(language + '-' + width)
              }
            }
            await page.setViewportSize({ width: 1440, height: 960 })
            for (const flow of flows) {
              step = language + '-' + flow
              const btn = page.locator('.dir-btn--service[data-flow="' + flow + '"]')
              await btn.click()
              const prompt = await page.locator('#serviceContext strong').innerText()
              expect(await btn.getAttribute('aria-pressed') === 'true' && !!prompt, step + '-selection')
              await page.locator('#summonInput').fill('Synthetic robot service evaluation, no delivery requested.')
              const response = page.waitForResponse(r => r.url() === base + '/api/advisor/turn' && r.request().method() === 'POST')
              await page.locator('#summonBtn').click()
              const res = await response
              const turn = await res.json()
              const req = res.request().postDataJSON()
              await page.waitForFunction(() => document.querySelector('#advisorReviewConfirm') && !document.querySelector('#summonBtn').disabled)
              ui.actions.push({ flow, status: res.status(), prompt, mode: turn.mode, replyFlow: turn.flow, lang: turn.lang,
                market: turn.market, keys: Object.keys(turn).sort(), scheduled: turn.verification?.scheduleVerified })
              expect(res.status() === 200 && req.flow === flow && turn.flow === flow && turn.lang === language
                && turn.mode === 'local' && !req.remoteAllowed && !turn.verification?.scheduleVerified, step + '-reply')
              if (flow === 'rent') await snap(language + '-advisor')
            }
          }
          step = 'contact'
          await page.goto(base, { waitUntil: 'load' })
          await page.locator('.nav__cta[data-open-contact]').click()
          const form = page.locator('#contactForm')
          await form.locator('[name="name"]').fill('合成咨询')
          await form.locator('[name="email"]').fill('qa-site@example.invalid')
          await form.locator('[name="message"]').fill('隔离验证，请勿联系。')
          await snap('contact')
          // 实际等待超过旧站反垃圾阈值，保留原逻辑。
          await page.waitForTimeout(2800)
          const sent = page.waitForResponse(r => r.url() === base + '/api/contact' && r.request().method() === 'POST')
          await form.locator('button[type="submit"]').click()
          const accepted = await sent
          const lead = await accepted.json()
          expect(accepted.status() === 202 && lead.ok && lead.id, 'lead')
          const replay = await api('contact', 202, accepted.request().postDataJSON())
          expect(replay.merged === true && replay.id === lead.id, 'repeat-lead')
          const project = { name: '合成咨询', email: 'qa-site@example.invalid', lang: 'zh', kind: 'client',
            elapsedMs: 9000, submissionId: 'sm-qa-global-pc-test-01', project: { v: 1, revision: 0, flow: 'retail',
              market: 'global', original: '合成零售咨询', facts: { city: '合成城市', quantity: 3 }, customerConfirmed: true } }
          const saved = await api('contact', 202, project)
          const same = await api('contact', 202, project)
          const conflict = await api('contact', 409, { ...project, message: '已变更' })
          expect(!!saved.id && saved.id !== lead.id && same.replayed && saved.id === same.id &&
            conflict.code === 'SUBMISSION_CONFLICT', 'project-retry')
          report.contact = { first: accepted.status(), merged: replay.merged, replayed: same.replayed, conflict: conflict.code }
          step = 'admin'
          await page.goto(base + '/admin')
          await page.locator('#pw').fill(admin)
          await page.locator('#go').click()
          await page.waitForURL(base + '/admin', { waitUntil: 'networkidle' })
          report.tabs = await page.locator('#tabs [data-tab]').evaluateAll(els => els.map(el => el.dataset.tab))
          await page.locator('#tabs [data-tab="leads"]').click()
          await page.getByText('qa-site@example.invalid', { exact: false }).first().waitFor()
          await snap('leads')
          const req = page.context().request
          const response = await req.get(base + '/api/admin/leads?range=today', { maxRedirects: 0 })
          const list = (await response.json()).leads
          report.leads = { rows: list.length, duplicate: list.find(l => l.id === lead.id)?.dupCount }
          expect(list.length === 2 && list.every(l => !l.spam) && list.some(l => l.id === saved.id) &&
            report.leads.duplicate === 1, 'lead-scope')
          const csv = await req.get(base + '/api/admin/leads/export?range=today', { maxRedirects: 0 })
          report.export = { status: csv.status(), type: csv.headers()['content-type']?.split(';')[0] }
          expect(csv.status() === 200 && (await csv.text()).includes('qa-site@example.invalid'), 'csv')
        } catch (error) {
          report.failure = { step, type: error.name, line: error.stack.match(/baseline\.mjs:\d+/)?.[0],
            pathname: new URL(page.url()).pathname, errors: metrics.errors }
          await snap('failure').catch(() => {})
          throw error
        }
      })
    expect(report.browser.errors.length === 0, 'browser-errors')
  } catch { report.failures.push(step || 'browser') }
  report.upstream = [...new Set(hits)].sort()
  expect(hits.every(h => ['/probe', '/catalog', '/notify'].includes(h)), 'unexpected-upstream')
  return report
}

if (path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [source, qa, parent] = process.argv.slice(2).map(x => fs.realpathSync(x))
  const { browserSession } = await import(pathToFileURL(path.join(qa, 'browser.mjs')))
  const output = fs.mkdtempSync(path.join(parent, 'website-'))
  console.log('evidence', path.basename(output))
  const result = await withWebsite(lab => captureWebsite(lab, browserSession, output), source)
  fs.writeFileSync(path.join(output, 'website.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' })
  console.log(JSON.stringify({ guards: result.gates, pages: result.pages.length, leads: result.leads,
    ui: Object.values(result.ui).map(v => v.actions.length), failures: result.failures, error: result.failure }))
  if (result.failures.length) process.exitCode = 1
}
