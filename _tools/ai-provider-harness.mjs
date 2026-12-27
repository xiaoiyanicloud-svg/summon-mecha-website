/* 只有门禁启动的子进程接收诊断请求。生产服务没有对应路由或参数。 */
import { spawn } from 'node:child_process';
import { once } from 'node:events';

export function startProviderHarness(cwd, env, stdout = 'ignore') {
  const init = `
    require('./server/index');
    const recommend = require('./server/recommend');
    process.on('message', async body => {
      try { process.send({ status: 200, body: await recommend.preview(body) }); }
      catch (e) { process.send({ status: 500, body: { error: e.message } }); }
    });
  `;
  return spawn(process.execPath, ['-e', init], { cwd, env, stdio: ['ignore', stdout, 'pipe', 'ipc'] });
}

// 门禁串行发送，父进程通过本地 IPC 观察生产 provider 的实际解析与熔断。
export async function preview(child, need, lang = 'zh') {
  const started = Date.now();
  const reply = once(child, 'message', { signal: AbortSignal.timeout(8000) });
  child.send({ need, lang });
  const [result] = await reply;
  return { ...result, ms: Date.now() - started };
}
