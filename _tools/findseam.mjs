/**
 * _tools/findseam.mjs — 用「与自然帧间连续性的差距」找循环点
 *
 * 为什么不用 MAE（踩过的坑）：
 *   机器人在画面里占比很小、背景又是过曝白，整帧平均绝对差对腿部姿态
 *   变化极不敏感 —— 它会选出一个"看不出差别"的对子，实际回绕时姿态跳变可见。
 *
 * 正确度量：
 *   回绕时是 f_j → f_i。自然的替代是 f_j → f_{j+1}。
 *   所以算 gap = PSNR(f_j, f_{j+1}) − PSNR(f_j, f_i)。
 *   gap ≤ 0 表示回绕不比正常播放更突兀；gap 越大，跳得越明显。
 *
 * 用法：node _tools/findseam.mjs <in.mp4> <from> <to> [minDt] [maxDt]
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

function findFfmpeg() {
  if (process.env.FFMPEG) return process.env.FFMPEG;
  const root = path.join(os.homedir(), 'AppData', 'Local', 'Microsoft', 'WinGet', 'Packages');
  if (fs.existsSync(root)) {
    for (const pkg of fs.readdirSync(root)) {
      if (!/ffmpeg/i.test(pkg)) continue;
      for (const sub of fs.readdirSync(path.join(root, pkg))) {
        const cand = path.join(root, pkg, sub, 'bin', 'ffmpeg.exe');
        if (fs.existsSync(cand)) return cand;
      }
    }
  }
  return 'ffmpeg';
}
const FF = findFfmpeg();

const [input, from, to, minDt = '0.8', maxDt = '3.5'] = process.argv.slice(2);
if (!input || !from || !to) {
  console.error('usage: node findseam.mjs <in.mp4> <from> <to> [minDt] [maxDt]');
  process.exit(1);
}

const W = 320, H = 180, FRAME = 1001 / 24000;
const F0 = Number(from), F1 = Number(to);

const bytes = await new Promise((res, rej) => {
  const p = spawn(FF, ['-v', 'error', '-i', input, '-ss', String(F0), '-t', String(F1 - F0),
    '-vf', `scale=${W}:${H},format=gray`, '-f', 'rawvideo', '-']);
  const c = []; let err = '';
  p.stdout.on('data', (d) => c.push(d));
  p.stderr.on('data', (d) => { err += d; });
  p.on('close', (code) => code === 0 ? res(Buffer.concat(c)) : rej(new Error('ffmpeg ' + code + ': ' + err.slice(0, 300))));
});

const N = W * H;
const nFrames = Math.floor(bytes.length / N);
const frames = [];
const sd = [];
for (let i = 0; i < nFrames; i++) {
  const f = bytes.subarray(i * N, (i + 1) * N);
  frames.push(f);
  let s = 0, q = 0;
  for (let k = 0; k < N; k++) { s += f[k]; q += f[k] * f[k]; }
  const m = s / N;
  sd.push(Math.sqrt(Math.max(0, q / N - m * m)));
}
const good = sd.map((v) => v >= 8);
console.log(`抽出 ${nFrames} 帧 (${F0}s→${F1}s)`);

function psnr(a, b) {
  let se = 0;
  for (let k = 0; k < N; k++) { const d = a[k] - b[k]; se += d * d; }
  const mse = se / N;
  return mse === 0 ? 99 : 10 * Math.log10((255 * 255) / mse);
}

const rows = [];
for (let i = 0; i + 1 < nFrames; i++) {
  for (let j = i + 1; j < nFrames; j++) {
    const dt = (j - i) * FRAME;
    if (dt < Number(minDt) || dt > Number(maxDt)) continue;
    if (!good[i] || !good[j] || !good[j + 1] || j + 1 >= nFrames) continue;
    const nat = psnr(frames[j], frames[j + 1]);   // 自然连续
    const wrap = psnr(frames[j], frames[i]);      // 回绕
    rows.push({ i, j, dt, nat, wrap, gap: nat - wrap });
  }
}
rows.sort((a, b) => a.gap - b.gap);

const med = rows.length ? rows[Math.floor(rows.length / 2)].gap : 0;
console.log(`候选 ${rows.length} 对，gap 中位数 ${med.toFixed(2)} dB\n`);
console.log('最不像"跳变"的回绕点（gap 越小越好，≤0 表示比正常播放还平滑）:');
for (const r of rows.slice(0, 6)) {
  const t0 = F0 + r.i * FRAME, t1 = F0 + r.j * FRAME;
  console.log(`  ${t0.toFixed(2)}s → ${t1.toFixed(2)}s  dt=${r.dt.toFixed(2)}s  ` +
    `回绕PSNR=${r.wrap.toFixed(2)}  自然连续PSNR=${r.nat.toFixed(2)}  gap=${r.gap.toFixed(2)} dB`);
}

/* gap 有个陷阱：运动快的地方 nat 本身就低，gap 会自动变小 —— 它奖励快动作区。
   所以还要看「回绕 PSNR 绝对值」：两帧到底像不像，这才是观众看到的东西。 */
const byWrap = [...rows].sort((a, b) => b.wrap - a.wrap);
console.log('\n按回绕 PSNR 绝对值排序（越高 = 接缝两帧越像，最直接）:');
for (const r of byWrap.slice(0, 12)) {
  const t0 = F0 + r.i * FRAME, t1 = F0 + r.j * FRAME;
  console.log(`  ${t0.toFixed(2)}s → ${t1.toFixed(2)}s  dt=${r.dt.toFixed(2)}s  ` +
    `回绕PSNR=${r.wrap.toFixed(2)}  (自然连续 ${r.nat.toFixed(2)}, gap ${r.gap.toFixed(2)})`);
}
