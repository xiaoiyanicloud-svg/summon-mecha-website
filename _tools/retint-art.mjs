import fs from 'node:fs';

// 把 .art--* 合成视觉的深色底渐变换成浅色底。
// 这些层多数被实拍图盖住，只在图片缺失时作为兜底露出来 —— 深色主题的底
// 在白色页面上会是一个突兀的黑块，必须换掉。
const file = 'assets/css/site.css';
let s = fs.readFileSync(file, 'utf8');

const MAP = {
  'linear-gradient(180deg, #12161d 0%, #090b0f 100%)': 'linear-gradient(180deg, #eef3fa 0%, #dde5f0 100%)',
  'linear-gradient(180deg, #10141a 0%, #080a0e 100%)': 'linear-gradient(180deg, #eef2f8 0%, #e0e7f0 100%)',
  'linear-gradient(180deg, #0d1117 0%, #07090d 100%)': 'linear-gradient(180deg, #edf2fb 0%, #dee7f5 100%)',
  'linear-gradient(180deg, #0f1319 0%, #070910 100%)': 'linear-gradient(180deg, #eef2f7 0%, #dfe6ee 100%)',
  'linear-gradient(180deg, #101018 0%, #07070c 100%)': 'linear-gradient(180deg, #f1f0fa 0%, #e4e2f2 100%)',
  'linear-gradient(180deg, #1a1712 0%, #0c0a08 100%)': 'linear-gradient(180deg, #faf6f0 0%, #efe8dd 100%)',
  'linear-gradient(180deg, #181310 0%, #0b0908 100%)': 'linear-gradient(180deg, #faf6f0 0%, #f0e9de 100%)',
  'linear-gradient(180deg, #06080e 0%, #05070b 100%)': 'linear-gradient(180deg, #eef2fa 0%, #dfe6f3 100%)',
  'linear-gradient(180deg, #100d1a 0%, #07060c 100%)': 'linear-gradient(180deg, #f2f0fa 0%, #e5e2f2 100%)',
  'linear-gradient(180deg, #0c1119 0%, #06090d 100%)': 'linear-gradient(180deg, #eef3fa 0%, #dfe8f2 100%)',
  'linear-gradient(180deg, #0e1319 0%, #06080b 100%)': 'linear-gradient(180deg, #eef2f8 0%, #e0e7ef 100%)'
};

let n = 0;
for (const [dark, light] of Object.entries(MAP)) {
  const before = s.split(dark).length - 1;
  if (!before) { console.log('MISS ' + dark); continue; }
  s = s.split(dark).join(light);
  n += before;
}

// 合成视觉里的白色高光层不翻。理由：它们多是「光柱 / 灯带 / 高光边」，
// 在浅底上只是变得不明显，兜底画面会变素，但不会坏；
// 强行翻成深色反而会把暖色光效（如酒店的金色灯带）改坏。
// 真正需要「看得过去」的 art--service / art--custom 另外手写浅色版。

fs.writeFileSync(file, s);
console.log('底渐变替换: ' + n + ' 处');
