/**
 * _tools/findloop.mjs — 在候选区间里找循环点
 *
 * ⚠️⚠️ 本脚本的 MAE 度量**不可靠，不要再用它挑选接缝**。⚠️⚠️
 *   机器人在画面里占比小、背景又常是过曝白，整帧平均绝对差对主体姿态
 *   变化几乎不敏感 —— 它会选出"看着吻合、回绕时姿态跳变可见"的假最优。
 *   本项目就因此得出过一个 21.79→22.80 的假最优（实测回绕 21.03 dB，
 *   而该处自然帧间连续是 40.29 dB，差 19 dB）。
 *
 *   挑选接缝请用 **_tools/findseam.mjs**（回绕 PSNR vs 自然连续 PSNR）。
 *
 * 本脚本仍然有用的部分：上面的「周期打分」曲线。
 *   它对候选周期 T 求全窗口平均 MAE。曲线若**单调**（无极小值），
 *   说明该区间**根本不存在循环动作**，此时任何"最优循环点"都是假象 ——
 *   这一步能快速否掉不可循环的素材，是它唯一可信的输出。
 *
 * 用法：node _tools/findloop.mjs <in.mp4> <from> <to> [minDt] [maxDt]
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

/* FFmpeg 不在 PATH 时（winget 装完要重开 shell），去 WinGet 包目录里找一份 */
function findFfmpeg() {
  if (process.env.FFMPEG) return process.env.FFMPEG;
  const roots = [
    path.join(os.homedir(), 'AppData', 'Local', 'Microsoft', 'WinGet', 'Packages')
  ];
  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    for (const pkg of fs.readdirSync(root)) {
      if (!/ffmpeg/i.test(pkg)) continue;
      for (const sub of fs.readdirSync(path.join(root, pkg))) {
        const cand = path.join(root, pkg, sub, 'bin', 'ffmpeg.exe');
        if (fs.existsSync(cand)) return cand;
      }
    }
  }
  return 'ffmpeg';   // 交给 PATH
}
const FF = findFfmpeg();
const [input, from, to, minDt = '0.6', maxDt = '2.2'] = process.argv.slice(2);
if (!input || !from || !to) {
  console.error('usage: node findloop.mjs <in.mp4> <from> <to> [minDt] [maxDt]');
  process.exit(1);
}

const W = 320, H = 180, FPS = 24000 / 1001, FRAME = 1001 / 24000;
const F0 = Number(from), F1 = Number(to);

// 抽帧：输出侧 -ss 保证帧精确
const bytes = await new Promise((res, rej) => {
  const p = spawn(FF, [
    '-v', 'error',
    '-i', input,
    '-ss', String(F0), '-t', String(F1 - F0),
    '-vf', `scale=${W}:${H},format=gray`,
    '-f', 'rawvideo', '-'
  ]);
  const chunks = [];
  let err = '';
  p.stdout.on('data', (c) => chunks.push(c));
  p.stderr.on('data', (c) => { err += c; });
  p.on('close', (code) => {
    if (code !== 0) return rej(new Error('ffmpeg 退出 ' + code + ': ' + err.slice(0, 400)));
    res(Buffer.concat(chunks));
  });
});

const N = W * H;
const nFrames = Math.floor(bytes.length / N);
if (!nFrames) { console.error('没抽到帧'); process.exit(1); }

const frames = [];
const stats = [];
for (let i = 0; i < nFrames; i++) {
  const f = bytes.subarray(i * N, (i + 1) * N);
  frames.push(f);
  let sum = 0, sq = 0;
  for (let k = 0; k < N; k++) { sum += f[k]; sq += f[k] * f[k]; }
  const mean = sum / N;
  stats.push({ mean, sd: Math.sqrt(Math.max(0, sq / N - mean * mean)) });
}

const SD_MIN = 8;   // 低于这个方差 = 过曝空画面，不参与配对
const good = stats.map((s) => s.sd >= SD_MIN);
const usable = good.map((g, i) => g ? i : -1).filter((i) => i >= 0);

console.log(`抽出 ${nFrames} 帧 (${F0}s→${F1}s, ${FPS.toFixed(3)}fps, ${W}×${H} 灰度)`);
console.log(`有内容的帧 ${usable.length}/${nFrames} (方差 ≥ ${SD_MIN})；` +
  (usable.length ? `区间 ${(F0 + usable[0] * FRAME).toFixed(2)}s~${(F0 + usable[usable.length - 1] * FRAME).toFixed(2)}s` : '无'));

function mae(a, b) {
  let s = 0;
  for (let k = 0; k < N; k++) s += Math.abs(a[k] - b[k]);
  return s / N;
}

/* 周期打分：对候选周期 T，求「全窗口 t 上 MAE(frame t, frame t+T)」的均值。
   只在某一段吻合的 T 会因为相位错配而被拉高，真正的循环周期会整条曲线都低。 */
const minT = Number(minDt), maxT = Number(maxDt);
const curve = [];
for (let T = Math.round(minT / FRAME); T <= Math.round(maxT / FRAME); T++) {
  let sum = 0, n = 0;
  for (let i = 0; i + T < nFrames; i++) {
    if (!good[i] || !good[i + T]) continue;
    sum += mae(frames[i], frames[i + T]);
    n++;
  }
  if (n >= 8) curve.push({ T, dt: T * FRAME, score: sum / n, n });
}
curve.sort((a, b) => a.score - b.score);

console.log('\n周期打分（全窗口平均 MAE，越小越像真循环）:');
for (const c of curve.slice(0, 10)) {
  const bar = '█'.repeat(Math.max(1, Math.round(c.score)));
  console.log(`  T=${c.dt.toFixed(3)}s (${c.T}帧)  平均MAE=${c.score.toFixed(2)}  ${bar}`);
}

const bestT = curve[0];
if (bestT) {
  // 在该周期下，再挑「最吻合的起始帧」，让接缝落在最像的位置
  let bestStart = null;
  for (let i = 0; i + bestT.T < nFrames; i++) {
    if (!good[i] || !good[i + bestT.T]) continue;
    const d = mae(frames[i], frames[i + bestT.T]);
    if (!bestStart || d < bestStart.d) bestStart = { i, d };
  }
  const t0 = F0 + bestStart.i * FRAME;
  const t1 = F0 + (bestStart.i + bestT.T) * FRAME;
  console.log(`\n推荐循环窗口: ${t0.toFixed(2)}s → ${t1.toFixed(2)}s ` +
    `(周期 ${bestT.dt.toFixed(3)}s, 接缝处 MAE=${bestStart.d.toFixed(2)})`);
  console.log(`长度 ${(t1 - t0).toFixed(2)}s / ${bestT.T} 帧`);
}

/* 硬切方案：全区间两两比对，找「首尾天然长得最像」的一对。
   曲线若有极小值，上面那套就用得上；曲线单调时（无真实周期），只能退到硬切，
   这时必须知道这个硬切到底有多明显 —— MAE 越低，切过去越看不出来。 */
console.log('\n硬切候选（全区间两两比对，MAE 越小越看不出跳变）:');
const cuts = [];
for (let x = 0; x < usable.length; x++) {
  for (let y = x + 1; y < usable.length; y++) {
    const i = usable[x], j = usable[y];
    const dt = (j - i) * FRAME;
    if (dt < minT || dt > maxT) continue;
    cuts.push({ i, j, dt, d: mae(frames[i], frames[j]) });
  }
}
cuts.sort((a, b) => a.d - b.d);
for (const c of cuts.slice(0, 10)) {
  const t0 = F0 + c.i * FRAME, t1 = F0 + c.j * FRAME;
  console.log(`  ${t0.toFixed(2)}s → ${t1.toFixed(2)}s  dt=${c.dt.toFixed(2)}s  MAE=${c.d.toFixed(2)}`);
}
const med = cuts.length ? cuts[Math.floor(cuts.length / 2)].d : 0;
console.log(`  （该区间 MAE 中位数 ${med.toFixed(2)} —— 最优值离中位数越远，说明这对确实特别像）`);
