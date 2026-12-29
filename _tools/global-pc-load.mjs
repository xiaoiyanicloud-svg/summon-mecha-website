/* P00 仅在旧官网的临时副本做固定负载和重启演练。 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { withWebsite } from './global-pc-lab.mjs'

const [source, qa, parent] = process.argv.slice(2).map(x => fs.realpathSync(x))
const { workload, runWindow, environment, summarize } = await import(pathToFileURL(path.join(qa, 'load.mjs')))
const dir = fs.mkdtempSync(path.join(parent, 'web-load-'))
const save = (key, value) => fs.writeFileSync(path.join(dir, key + '.json'),
  JSON.stringify(value, null, key.startsWith('window') ? 0 : 2) + '\n', { flag: 'wx' })
console.log('evidence', path.basename(dir))
await withWebsite(async ({ base, start, restart, admin, hits }) => {
  await start()
  const call = workload(base)
  const profile = { host: environment(), pacing: { rounds: 3, cycles: 34, concurrency: 2, intervalMs: 175 },
    dataset: { inquiries: 1, users: 1, languages: 3 }, failures: [] }
  const request = async (route, body, cookie) => {
    const response = await fetch(base + route, {
      method: body ? 'POST' : 'GET', signal: AbortSignal.timeout(10000), redirect: 'manual',
      headers: { 'Content-Type': 'application/json', Origin: base, ...(cookie && { Cookie: cookie }) },
      body: body ? JSON.stringify(body) : undefined
    })
    return { status: response.status, json: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] }
  }
  const create = { name: '临时容量样本', email: 'qa-load@example.invalid', elapsedMs: 8700, lang: 'zh', message: '重启核验' }
  const lead = await request('/api/contact', create)
  assert.ok(lead.status === 202 && lead.json.id)
  const login = async () => {
    const auth = await request('/api/admin/login', { password: admin })
    assert.ok(auth.status === 200 && auth.cookie)
    return auth.cookie
  }
  let cookie = await login()
  const calls = [
    ...['/', '/en/', '/ja/'].map((route, i) => () => call('home-' + ['zh', 'en', 'ja'][i], route, s => s.includes('id="summonInput"'))),
    () => call('solutions', '/api/content/solutions', s => JSON.parse(s).solutions?.length > 0),
    () => call('catalog', '/api/content/catalog', s => Object.keys(JSON.parse(s)).length > 0),
    () => call('leads', '/api/admin/leads', s => {
      const leads = JSON.parse(s).leads
      return leads?.length === 1 && leads[0].id === lead.json.id
    }, { headers: { Cookie: cookie } })
  ]
  const check = (test, reason) => { if (!test) profile.failures.push(reason) }
  const advisor = () => call('localAdvisor', '/api/advisor/turn', s => {
    const turn = JSON.parse(s)
    return turn.lang === 'zh' && turn.mode === 'local' && !turn.verification?.scheduleVerified
  }, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base },
    body: JSON.stringify({ v: 1, lang: 'zh', flow: 'rent', market: 'global', original: '合成咨询，请确认服务区域。' }) })
  profile.first = []
  for (const req of [...calls, advisor]) profile.first.push(await req())
  check(profile.first.every(s => s.valid), 'initial')
  let totalMs = 0, advisorMs = 0
  const samples = [], turns = []
  for (let round = 1; round <= profile.pacing.rounds; round++) {
    const { cycles, intervalMs } = profile.pacing
    const window = await runWindow(calls, cycles, intervalMs)
    totalMs += window.durationMs
    samples.push(...window.samples)
    check(window.samples.every(s => s.valid), 'window-' + round)
    // 小召沿用原限流，另开固定的短窗口，不混入普通网页或后台的分位数。
    window.advisor = await runWindow([advisor, advisor], 4, 200)
    advisorMs += window.advisor.durationMs
    turns.push(...window.advisor.samples)
    check(window.advisor.samples.every(s => s.valid), 'advisor-' + round)
    save('window-' + round, window)
  }
  profile.summary = { ...summarize(samples, totalMs), ...summarize(turns, advisorMs) }
  const startTime = performance.now()
  await restart()
  const prior = await request('/api/admin/leads', null, cookie)
  profile.oldSessionAfterRestart = prior.status
  check(prior.status === 401, 'old-session')
  cookie = await login()
  profile.replay = []
  for (const req of [...calls, advisor]) profile.replay.push(await req())
  profile.resumeMs = Math.round(performance.now() - startTime)
  check(profile.replay.every(s => s.valid), 'replay')
  const repeat = await request('/api/contact', create)
  const after = await request('/api/admin/leads', null, cookie)
  profile.merged = repeat.status === 202 && repeat.json.merged === true && repeat.json.id === lead.json.id
  profile.rowsAfterRetry = after.json.leads?.length
  check(profile.rowsAfterRetry === 1 && profile.merged, 'retry')
  profile.upstream = [...new Set(hits)].sort()
  check(hits.every(h => ['/probe', '/notify', '/catalog'].includes(h)), 'unexpected-upstream')
  save('profile', profile)
  console.log('web baseline', profile.summary, 'resume', profile.resumeMs, 'failures', profile.failures)
  if (profile.failures.length) process.exitCode = 1
}, source)
