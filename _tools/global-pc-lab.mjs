/* 在全新目录中复制 W 已跟踪的代码，另建数据、输出、浏览器目录和本地模拟上游。 */
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { execFileSync, fork } from 'node:child_process'
import { once } from 'node:events'
import fs from 'node:fs'
import http from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import guard from './global-pc-guard.cjs'

const tools = path.dirname(fileURLToPath(import.meta.url))
const host = '127.0.0.1'

export function cleanEnv() {
  const env = {}
  for (const key of ['PATH', 'SystemRoot', 'WINDIR', 'COMSPEC', 'PATHEXT', 'TEMP', 'TMP', 'TMPDIR', 'SystemDrive', 'LANG']) {
    if (process.env[key]) env[key] = process.env[key]
  }
  return env
}

function inside(root, file) {
  const relative = path.relative(root, file)
  return !!relative && relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative)
}

function copyTracked(source, site) {
  const list = execFileSync('git', ['ls-files', '-z'], { cwd: source, encoding: 'utf8', windowsHide: true, env: cleanEnv() })
  const referenceImages = execFileSync('git', ['ls-files', '--others', '--exclude-standard', '-z',
    '--', 'assets/img/pc-catalog/'], { cwd: source, encoding: 'utf8', windowsHide: true, env: cleanEnv() })
    .split('\0').filter(Boolean)
  assert.ok(referenceImages.every(name => /^assets\/img\/pc-catalog\/[a-z0-9-]+\.(?:avif|jpe?g|png|webp)$/.test(name)),
    'QA_UNSAFE_REFERENCE_IMAGE')
  const files = [...new Set([...list.split('\0').filter(Boolean), ...referenceImages])].sort()
  assert.ok(files.includes('server/index.js') && files.includes('index.html') && files.includes('package.json'))
  for (const name of files) {
    if (/^(?:server\/data|dist|node_modules|\.git)(\/|$)|(^|\/)\.env(?!\.example$)|\.(?:pem|key|p12|sqlite|sql|jsonl)$/i.test(name)) {
      throw new Error('QA_UNSAFE_TRACKED_FILE')
    }
    const file = path.join(source, name)
    const target = path.join(site, name)
    assert.ok(inside(site, target) && inside(source, fs.realpathSync(file)) && fs.lstatSync(file).isFile())
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.copyFileSync(file, target, fs.constants.COPYFILE_EXCL)
  }
  // 开发分支提交前，可在临时副本验证本批次已审阅的验收工具。
  for (const name of fs.readdirSync(tools)) {
    if (/^global-pc-[a-z0-9-]+\.(mjs|cjs)$/.test(name) || name === 'README.md') {
      fs.copyFileSync(path.join(tools, name), path.join(site, '_tools', name))
    }
  }
  return files.length
}

async function listen(server) {
  server.listen(0, host)
  await once(server, 'listening')
  return server.address().port
}

async function stop(server) {
  if (!server.listening) return
  server.closeAllConnections()
  await new Promise((ok, fail) => server.close(err => err ? fail(err) : ok()))
}

function wait(child, event, limit = 15000) {
  return new Promise((ok, fail) => {
    const timer = setTimeout(() => finish(new Error('QA_TIMEOUT_' + event)), limit)
    const onExit = code => finish(event === 'exit' && code === 0 ? null : new Error('QA_EARLY_EXIT_' + code))
    const onMessage = msg => {
      if (msg.type === 'refusal') finish(new Error(msg.code))
      else if (msg.type === event) finish(null, msg)
    }
    function finish(err, value) {
      clearTimeout(timer)
      child.off('exit', onExit)
      child.off('message', onMessage)
      child.off('error', finish)
      if (err) fail(err)
      else ok(value)
    }
    child.on('exit', onExit)
    child.on('message', onMessage)
    child.on('error', finish)
  })
}

export async function withWebsite(work, source = path.dirname(tools)) {
  source = fs.realpathSync(source)
  const temp = fs.realpathSync(tmpdir())
  const root = fs.realpathSync(fs.mkdtempSync(path.join(temp, 'summon-web-')))
  const batch = randomBytes(24).toString('hex')
  const data = path.join(root, 'data')
  const site = path.join(root, 'site')
  const profile = path.join(root, 'profile')
  const output = path.join(root, 'output')
  const marker = path.join(root, '.batch')
  const hits = []
  let child, failed, pc
  const mock = http.createServer((req, res) => {
    const route = new URL(req.url, 'http://127.0.0.1').pathname
    hits.push(route)
    if (pc && route.startsWith('/pc-api/v1/')) {
      return Promise.resolve(pc(req, res)).catch(() => {
        if (!res.headersSent) res.writeHead(503)
        res.end()
      })
    }
    res.setHeader('Content-Type', 'application/json')
    res.writeHead(['/probe', '/notify', '/catalog'].includes(route) ? 200 : 503)
    res.end(JSON.stringify({ synthetic: true, items: [] }))
  })
  const reservation = http.createServer()
  try {
    assert.ok(!inside(source, root) && !inside(root, source) && source !== root)
    for (const dir of [site, data, profile, output]) fs.mkdirSync(dir, { mode: 0o700 })
    const files = copyTracked(source, site)
    const mockPort = await listen(mock)
    const port = await listen(reservation)
    fs.writeFileSync(marker, JSON.stringify({ batch, port, mockPort }), { flag: 'wx', mode: 0o600 })
    const mockURL = 'http://' + host + ':' + mockPort
    const env = {
      ...cleanEnv(), PC_QA_ROOT: root, PC_QA_BATCH: batch, NODE_ENV: 'test', DATA_DIR: data, PORT: String(port),
      ADMIN_PASSWORD: guard.synthetic(batch, 'admin'), IP_SALT: guard.synthetic(batch, 'salt'),
      MAIN_AI_URL: mockURL + '/ai', MAIN_CATALOG_URL: mockURL + '/catalog', LLM_BASE_URL: mockURL + '/model',
      MAIN_MEDIA_BASE: mockURL + '/media/', NOTIFY_WEBHOOK_URL: mockURL + '/notify',
      RECOMMEND_PROVIDER: 'local', PRODUCTS_SYNC_ALLOW_APPLY: '0', PRODUCTS_OVERLAY: '0'
    }
    const verify = (overrides = {}, cwd = site) => guard.validate({ ...env, ...overrides }, cwd)
    const start = async () => {
      verify()
      await stop(reservation)
      assert.ok(!child)
      child = fork(path.join(site, '_tools/global-pc-guard.cjs'), [], {
        cwd: site, env, windowsHide: true, execArgv: [], silent: true
      })
      // 旧站输出可能含临时路径，子进程只传结构化状态。
      child.stdout.resume()
      child.stderr.resume()
      const bound = await wait(child, 'bound')
      assert.equal(bound.loopback, true)
      const verified = wait(child, 'isolation')
      child.send('probe')
      const check = await verified
      assert.deepEqual(check.refused, ['QA_EGRESS', 'QA_EGRESS', 'QA_SOCKET'])
      assert.equal(check.mock, true)
      return check
    }
    const restart = async () => {
      assert.ok(child?.connected && child.exitCode === null && !child.signalCode)
      const ended = wait(child, 'exit', 6000)
      child.send('stop', () => {})
      await ended
      assert.equal(fs.existsSync(path.join(data, '.instance.lock')), false)
      child = undefined
      // 仍使用本批次目录和端口。start 再次完整校验锁、身份与出站范围。
      return start()
    }
    return await work({ root, site, data, profile, output, files, base: 'http://' + host + ':' + port,
      start, restart, verify, hits, admin: env.ADMIN_PASSWORD, mockURL,
      mountPC(fn) { assert.ok(!pc && typeof fn === 'function'); pc = fn } })
  } catch (error) {
    failed = true
    throw error
  } finally {
    try {
      if (child && child.exitCode === null && !child.signalCode) {
        const exit = wait(child, 'exit', 6000)
        if (child.connected) child.send('stop', () => {})
        try { await exit } catch (error) {
          if (child.exitCode === null && !child.signalCode) {
            const ended = once(child, 'exit')
            child.kill()
            await ended
          }
          if (!failed) throw error
        }
        if (!failed) assert.equal(fs.existsSync(path.join(data, '.instance.lock')), false)
      }
    } finally {
      await stop(mock)
      await stop(reservation)
      assert.ok(fs.realpathSync(root) === root && path.dirname(root) === temp && path.basename(root).startsWith('summon-web-'))
      if (fs.existsSync(marker)) assert.equal(JSON.parse(fs.readFileSync(marker, 'utf8')).batch, batch)
      fs.rmSync(root, { recursive: true, maxRetries: 4 })
    }
  }
}

async function preflight(source) {
  const report = { refused: [] }
  let scratch
  await withWebsite(async ({ root, site, data, profile, output, start, verify, base, hits, files }) => {
    scratch = root
    report.files = files
    const reject = (name, code, changes, cwd) => {
      assert.throws(() => verify(changes, cwd), { code })
      report.refused.push(name)
    }
    reject('parent', 'QA_DATA', { DATA_DIR: root })
    reject('real-data', 'QA_DATA', { DATA_DIR: path.join(source, 'server/data') })
    reject('copy-default', 'QA_DATA', { DATA_DIR: path.join(site, 'server/data') })
    reject('cwd', 'QA_SITE', {}, source)
    reject('admin', 'QA_ADMIN', { ADMIN_PASSWORD: 'synthetic-negative-case' })
    reject('key', 'QA_ENV_KEY_LLM_API_KEY', { LLM_API_KEY: 'synthetic-negative-case' })
    reject('backup', 'QA_POLICY', { OFFSITE_DIR: output })
    reject('model', 'QA_POLICY', { RECOMMEND_PROVIDER: 'auto' })
    reject('port', 'QA_PORT', { PORT: '8788' })
    for (const key of ['MAIN_AI_URL', 'MAIN_CATALOG_URL', 'LLM_BASE_URL', 'MAIN_MEDIA_BASE', 'NOTIFY_WEBHOOK_URL']) {
      reject(key, 'QA_UPSTREAM', { [key]: 'https://outside.invalid' })
    }
    const check = await start()
    report.refused.push(...check.refused)
    const lock = path.join(data, '.instance.lock')
    const prior = fs.readFileSync(lock, 'utf8')
    reject('second-writer', 'QA_LOCKED', {})
    assert.equal(fs.readFileSync(lock, 'utf8'), prior)
    const health = await fetch(base + '/api/health', { redirect: 'error', signal: AbortSignal.timeout(3000) })
    assert.equal(health.status, 200)
    assert.deepEqual(hits, ['/probe'])
    assert.ok(!fs.existsSync(path.join(site, 'dist')) && !fs.existsSync(path.join(site, 'server/data')))
    assert.equal(new Set([site, data, profile, output].map(d => fs.realpathSync(d))).size, 4)
    report.health = health.status
    report.mock = hits
  }, source)
  assert.equal(fs.existsSync(scratch), false)
  console.log(JSON.stringify({ ...report, stopped: true, scratchRemoved: true }))
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await preflight(path.resolve(process.argv[2] || path.dirname(tools)))
}
