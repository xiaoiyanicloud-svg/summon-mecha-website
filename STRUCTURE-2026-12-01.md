# 结构健康审计 · 2026-12-01

> 短版收尾摘要：`CLOSEOUT-2026-12-03.md`；本文件保留完整证据链。

- 仓库：`D:\召唤机甲-全球官网`
- 审计对象：`716b560`（K 项墓碑删除之后的工作区，审计期间未改仓库）；**本文档是 2026-12-01 的结构快照，覆盖到 HEAD `222b5ad`**（真实缺口 A/B 已修；Hero 空白段跳过、信任页官方核验入口、英日页面清理、后台三语标签保留完成）。2026-12-04 起新增的 WP0–WP8（商品契约/覆盖层/同步/AI 适配/图片代理/可观测，HEAD `7926ad3`）**未回填本文档**，现行结构以 README §2 目录树与 `PLAN-2026-12-04.md` 为准。
- 后续：P0-1～P0-3、P1-4～P1-8 已关闭；P2-9～P2-12、P2-12c、P2-13a、P2-14/14b、P2-15～P2-49 已修并有 CI/实测证据；P2-13 只完成历史回收实验，未改写历史。真实缺口 A（`54e243d` + 测试稳定性 `fba7378`/`8fab8b3`/`2844128`，文档 `0218693`）已修：表单失败不再伪装成功、后台固定默认口令移除、IP 哈希盐持久化。真实缺口 B（`b530b4a`，恢复说明 `25f9ec4`）已修：快照不再复制 `admin.json`，恢复数据不再回滚认证；并已移除 27 份历史快照中的口令哈希。当前 tracked 171 文件 / 4.81MB，服务端根目录 31 JS / 3,863 行，`_tools` 62 文件 / 9,015 行；详细提交链见第 8 节。
- 方法：审计时逐文件阅读 12 个服务端模块、34 个 `_tools` 脚本、15 个公开 HTML；当前扩展到 31 个根目录服务端 JS、61 个 `_tools` 文件；对 8788 做只读 HTTP 探测；用独立临时目录做可复现实验（不改生产数据）。
- 结论：审计时（`716b560`）能跑，核心写入路径有真门禁；但部署、恢复、配置三条边界存在结构性缺口，初评 C+（6.2/10，非行业基准）。当前 `222b5ad` 已关闭这些边界并补上规则隔离/规模/结构/降级缓存/写读上限一致/落盘字节一致/settings 上限/商品库上限/规则 result 单字段上限/运行时与后台规则编译移出主线程/worker 编译复用/后台控制台按 tab 拆分/后台路由按域拆分/后台内联事件清零/后台客户端 ES module 依赖图门禁/后台公共层再分层/后台 tab 按需动态加载/后台 UI 内容版本与缓存分层/后台 tab 加载失败隔离与重试/后台 `app-core` import map 版本化/线索详情与备注死路径接通/公共 CSP 收紧与 404 样式外置及版本化/后台登录页 class 化/后台控制台内联 style 清零与后台 CSP 全收/后台配置写操作与改密死路径接通/备份导入确认与导入后整页重载/表单失败不伪装成功/固定默认口令移除/IP 盐持久化/快照不再携带口令哈希/历史快照口令哈希清零/Hero 跳过前 9 秒空白/信任页三条官方核验入口/英日 skip-link 与关键词清理/后台三语标签保留；综合分不自动上调，当前事实与残余边界见第 4 节“当前对齐快照”和第 8 节。

---

## 1. 规模与组成

| 指标 | 审计时 `716b560` | 当前 `222b5ad` |
|---|---|---|
| tracked 文件 / 体积 | 142 个 / 41.77MB | 171 个 / 4.81MB |
| 服务端 | 12 个 JS，3,211 行 | 根目录 31 个 JS，3,863 行 |
| `_tools` | 34 个文件，4,432 行 | 62 个文件，9,015 行（含 README/JSON/HTML/SH） |
| 前端 JS/CSS | 5,446 行 | 5,513 行（`assets/` 下 10 个 JS/CSS） |
| 站点 HTML | 15 页、7,454 行 | 15 页、5,340 行 |
| 公开 HTML | 根 5 + `en/` 5 + `ja/` 5 | 同左 |
| 服务端断言 | hardening 61 + store 62 + auth 40 + smoke 24 = 187 | hardening 80 + store 68 + auth 40 + smoke 24 = 212 条核心；另有规则 25 / 后台路由 45 / 商品库 9 / schema 23 / 导入 11 / 恢复 9 |
| URL 门禁 | 379 项（静态 273） | 379 项（静态 273；实测 379/379） |

> 审计时数值保留为基线；当前列是 `222b5ad` 工作区实测，不是估算。服务端行数按根目录 JS 统计，不含 `server/admin-ui/` 与 `server/store/` 子目录；`_tools` 62 个文件包含 `README.md`、JSON、HTML 与 SH，`docs-gate` 索引 61 条（不含 README 自身）与口径一致。

**当前对齐快照（2026-12-03）**

| 对象 | 状态 |
|---|---|
| 本地 HEAD | `222b5ad`（真实缺口 A/B + 收尾：Hero 空白、信任页核验、英日清理、后台三语标签保留） |
| 远端 `main` | `222b5ad`（`git push` 实测快进；本地 `origin/main` 同 SHA） |
| CI | run `47125216555` success（verify 63s / Docker 16s）；后台标签修复 run `47126261387` success（verify 56s / Docker 16s）；日志确认语法 104、docs 61、后台浏览器 78、联系表单失败路径 6、hardening 80、store 68/68、恢复 9、smoke 24 |
| 8788 进程 | PID `32760`（运行时代码 `b530b4a`，后续只改前端/后台 UI/文档）；health `ok / leads 21 / leadsBytes 6796 / fsync on / 49MB`，公网 health 无 `auth`；最新快照 `snap-2026-12-03T14-24` 含 5 个数据文件（settings 1,173B），`admin.json` 不存在；`DATA_DIR/backup` 下 28 份快照的 `admin.json` 总数为 0；后台资源版本 `ef9cdaa27552` |
| 页面 / 推荐 | 首页 200 / 63,788B，CSP `style-src 'self'`；`main.js` 200 / 48,282B（`VID_SEGMENT.start=9`）；`trust.html` 200 / 20,154B；`site.css?v=76b8fd109e2c` 200 / 71,326B / `public, immutable`；`/admin/login` 200 / 705B，CSS `/admin/app.css?v=ef9cdaa27552` 200 / 10,226B；HTML 404 404 / 484B / `text/html`；`/api/recommend` POST 200 / 658B |
| 全量门禁 | `fulltest95.txt` exit 0；语法 104、UI 结构 49、路由域 41、客户端模块 20、内联事件/CSP 19、docs 61、公共页样式/CSP 10、后台浏览器 78、联系表单失败路径 6、后台路由 45、hardening 80、store 68/68、恢复 9、商品 schema 23、商品库 9、规则 25、导入 11、smoke 24；store `maxGap=25ms`；ReDoS `elapsed=507ms / maxGap=34ms` |

代码分布本身是克制的：没有 `node_modules`、没有构建链、没有框架。问题不在“代码多”，而在**同一个事实被多处维护，且边界没有被门禁覆盖**。

---

## 2. 模块结构：先给正面结论

服务端依赖图是有向无环的，`store` 是叶子：

```
index.js
 ├─ contact.js ── store.js
 ├─ recommend.js ── products.js ── store.js
 ├─ admin.js ── auth.js ── store.js
 │            ├─ admin-shared.js ── store/limits/config/security/http
 │            ├─ admin-ui-assets.js ── auth/security/shared
 │            ├─ admin-rules.js ── recommend/json/limits/rule-schema
 │            ├─ admin-leads.js ── store/config/shared
 │            ├─ admin-data.js ── store/settings/products/content/shared
 │            ├─ admin-config.js ── store/settings/content/recommend/auth/shared
 │            ├─ admin-ui.js
 │            ├─ net.js / limits.js
 ├─ dochead.js（fs / vm，不依赖业务）
 ├─ auth.js / limits.js / net.js
 └─ store.js
```

没有循环依赖；`store` 被 7 个模块引用，职责集中但也因此成了最大的单点。静态侧有 `gen-doc-lang --check`、`i18n-lock`、`i18n-text`、`i18n-meta`、`url-gate` 五道门禁，把 sitemap、canonical、hreflang、三语结构、文案、元信息钉在一起，这是这个项目最健康的部分。

---

## 3. 发现（按严重度）

### P0-1 Docker 镜像缺 10/15 个页面

> **状态：已修复（`5f573b1`）**。Dockerfile 增加 `COPY en ./en`、`COPY ja ./ja`；新增 `_tools/deploy-manifest.mjs`（20 项覆盖检查）；CI run 29 的 Docker job 在容器内逐个请求 15 个 sitemap URL，全部 200。

**证据**

- `Dockerfile:11-14` 只 COPY 了 `index.html trust.html privacy.html terms.html sla.html`、`assets`、`server`；没有 `en/`、`ja/`。
- `en/`、`ja/` 各有 5 个页面；`sitemap.xml` 共 15 条 URL。
- 容器内 `/en/trust.html` 会走 `serveStatic` 的 `fs.stat` ENOENT → 404；但 `/api/health` 仍返回 200，Docker `HEALTHCHECK` 依旧绿。
- 本机未安装 Docker，未做镜像构建；结论来自 Dockerfile 的显式 COPY 清单与磁盘页面对比，属于静态可判定。

**影响**：Docker 是 README 推荐部署方式之一。按镜像上线，10 条 sitemap URL 全部 404，英/日法务页与语言首页不可达；健康检查不会发现。

**修复**：`COPY en ./en`、`COPY ja ./ja`；新增一个“部署清单”门禁，把 `git ls-files` 里的公开 HTML 集合与 Dockerfile COPY 结果比对；CI 增加 `docker build` + 容器内 curl 15 个 URL。

---

### P0-2 README 的静态部署说明会泄露后端

> **状态：已修复（`110593c`）**。新增 `_tools/package-static.mjs`：allowlist 复制根 HTML、`en/`、`ja/`、`assets/`、`robots/sitemap/llms` 到 `dist/`；`server/`、`_tools/`、`.github/`、`*.md`、`.env*`、`package.json` 不进入发布包。README 只指向 `dist/`；`npm test` 与 CI 增加 `package-static --check`。实测 `15 个 HTML / 57 个文件 / 8.22MB`，静态服务器 15/15 页 200，`/server/index.js`、`/README.md`、`/package.json` 均 404。变异：漏 `en/` → exit 1“公开 HTML 少于 15 页”；塞入 `server/index.js` → exit 1“发布包混入禁止文件”。`auth.js:152` 的默认口令回落仍属 P1-6，本次未改。

**证据**

- `README.md:30`：「把整个目录（排除 `_tools/`、`.shots/`、`_scaffold-backup/`）上传到任意静态托管」。
- 没有排除 `server/`、`README.md`、`package.json`。
- `.vercelignore:8-15` 自己写着：「安全：server/ 与 *.md 必须排除，不是可选项」，并说明 `server/auth.js` 在未配置 `ADMIN_PASSWORD` 时会回落到公开默认口令。
- `.vercelignore` 只对 Vercel 生效；README 同时推荐 Netlify / Cloudflare Pages 根目录拖拽，这两者不会读 `.vercelignore`。
- `auth.js:152` 的默认口令回落在未设置环境变量时生效；`README.md:413` 还把这件事写成了文档。

**影响**：按 README 执行手动静态部署，会把后端源码、部署脚本、默认口令说明一起发布。静态托管不执行 Node，但源码泄露本身已经足够让“默认口令 + 可访问的 Node 实例”变成接管路径；对主打信任与合规的站点是结构性反例。

**修复（已实施）**：不再提供“整目录上传”。`_tools/package-static.mjs` 用 allowlist 生成 `dist/`（5 个根 HTML、`en/`、`ja/`、`assets/`、`robots.txt`、`sitemap.xml`、`llms.txt`）；README 只指向 `dist/`；CI 检查 `dist/` 中不存在 `server/`、`*.md`、`.env*`。

---

### P0-3 恢复链路与现有存储格式不兼容

> **状态：已修复（`5384669`，CI run `46711015780` 两个 job 均 success）**。本轮没有改 A–K 的既有语义，只把恢复路径从“直接覆盖”改成“可校验、可回滚、可原子替换”。

**证据**

- `/api/admin/import` 的 body 上限是 256KB（`admin.js:463`）。
- 15 万条热文件同机实测约 21.9MB（`BENCH-2026-12-01.md`），约为上限的 85 倍；全量导出无法再导入。
- 导入 `leads` 时直接用 `fs2.writeFileSync` 覆盖 `leads.jsonl`（`admin.js:320-323`），绕过 `store.writeFileDurable`、轮换、归档与缓存失效约定；代码只手工调了一次 `invalidateLeads()`。
- 导入没有处理 `_op:'merge'` / `_op:'delete'`；归档区也不在导入模型里。
- `restore-test.mjs:44-72` 把每一行都当成线索，要求 `id`、`receivedAt`、`email`，并把重复 id 记为问题。
- 用 fixture（2 条记录 + 1 个 merge + 1 个 delete）实测：`exit=1`，报「第 3 行缺 receivedAt」「第 4 行缺 receivedAt」「重复 id 2 条」。
- 快照清单只复制 `leads/settings/rules/solutions/admin`（`store.js:599`），不含 `products.json`；快照直接写最终目录，没有 `.partial` + 完成标记；`offsite-backup.mjs:41` 只按 `snap-*` 目录名选择，可能复制到写了一半的快照。

**影响**：这是灾难恢复路径，不是普通后台功能。当前实现有三个问题叠加：**导出的东西导不回来、导回来不是原子写、校验工具把正常的新格式判成坏数据**。规模越大越严重。

**修复（已实施）**：导入走 `store.replaceAllLeadLines`（临时文件 + `writeFileDurable` fsync + 同分区 rename）；`restore-journal.json` 记录 `prepared/hot` 两阶段，启动时按热文件哈希补完“旧归档移出读路径”，哈希不匹配则删临时文件、保留旧数据；`archive/` 整体移到 `backup/pre-restore-<时间>/`，读路径不再重复拼接。导入 body 上限默认 128MB（`ADMIN_IMPORT_MAX_BYTES`），先整包校验 `solutions/rules/leads/products`，再写配置、最后换 leads；`export` 升到 v3 并带 `products`。`restore-test` 复用 `foldText` 折叠 `_op:'merge'` / `_op:'delete'`，配置按实际格式校验。快照先写 `snap-<时间>.<pid>.<token>.partial/`（pid + 进程内 token 隔离同分钟并发），写入 `products.json` 和 `snapshot.json`（`complete:true`）后再 rename；`restore-test` / `offsite-backup` 只认完整快照，跳过 `.partial`。快照复制期间导入返回 409，避免生成半旧半新的备份。

**落地与实测（2026-12-01）**

- `restore-test --self-test`：2 条记录 + 1 merge + 1 delete → 折叠后 1 条，`exit 0`；旧版同一 fixture `exit 1`（“第 3/4 行缺 receivedAt、重复 id 2 条”）。
- `restore-regress` 3000 条：export 31ms、import 77ms、body 667,516B、9/9；导入后 `health.leads=3001`、旧 `archive/` 已移走、`pre-restore=1`。
- `restore-regress --leads 150000`：body 33,871,520B、export 732ms、import 1,372ms、整轮 9.31s、9/9；导入后 RSS 359MB。旧实现同一路径 `/api/admin/export` 500，日志 `RangeError: Maximum call stack size exceeded at Object.readAllLeads (store.js:167)`。
- 变异验证：把 `readAllLeads` 的逐条 `push` 改回 `push.apply`，`store-regress` 4b 失败 `0 vs 150000`，65/66；恢复后 66/66。`store-regress` 新增 15 万条导出视图与“快照复制期间导入被拒绝”断言；快照最大事件循环停顿 17ms（同步实现约 260ms）。
- 全量 `npm test` exit 0：check 5、deploy 20 项/15 HTML、package 15/57/8.22MB、url 379/379、hardening 61、store 66/66、restore self-test、restore 9/9、auth 40/40、smoke 24/24；`fulltest15.txt`。
- CI run `46711015780`：verify job 22 秒、Docker job 19 秒，日志 `checked 15 URLs`；本机 8788 已重启到 `5384669`，`/api/health`：`ok:true, leads:21, leadsBytes:6796, archives:0, tornLines:0, quarantined:0, fsync:"on", memory:49MB`。

**边界**：导入仍是**整包读进内存再 JSON.parse**，33.87MB body 对应 RSS 359MB；128MB 上限不是内存安全线，小内存机器要下调。没有在真实 `kill -9` 时序下做多轮故障注入，journal 补偿是逻辑级 + 模拟 phase 测试。没有实际接 NAS/对象存储跑一次异地恢复；`pre-restore-*` 只有人工找回路径，没有后台“从 pre-restore 恢复”的 UI/命令。单实例约束仍未文档化/加锁。

---

### P1-4 静态服务是 denylist，已经漏内部文件

> **状态：已修复（`8dcd5e3`，CI run `46712631772` 两个 job 均 success）**。准入从“列黑名单”改为“列白名单”，并且新增一致性门禁防漂移。

**证据**

- `index.js:27` 的 `BLOCKED` 只列了 `/server/`、`/_tools/`、`/_scaffold-backup/`、`/.shots/`、`/.git/`；`BLOCKED_FILES` 只列了 Dockerfile、compose、两个临时页。
- 8788 实测：`/.github/workflows/ci.yml` 200、`/package.json` 200、`/启动本地预览.cmd` 200；`/.gitattributes`、`/.env.example`、`*.md` 为 404。
- `hardening.mjs:211` 的敏感文件测试只覆盖 6 个路径，没有 `.github`、`package.json`、`.cmd`。

**影响**：内部 CI 配置、脚本清单、启动脚本对外可读；更关键的是模式——以后新增任何非点文件目录，默认就是公开的。这次是 `.github`，下次可能是 `docs/`、`scripts/`、`backup/`。

**修复（已实施）**：新增 `server/public.js` 作为唯一 allowlist：15 个公开 HTML、`robots.txt` / `sitemap.xml` / `llms.txt`，以及 `assets/` 下 `css/js/png/jpg/jpeg/webp/svg/ico/mp4/webm/woff/woff2/ttf` 扩展名；`serveStatic` 在做 `fs.stat` 之前先判 allowlist，未列入直接 404。拒绝反斜杠、`\0`、`.` 段与 `..`；导航请求仍返回带样式的 HTML 404，JSON 请求返回 JSON 404。根目录 `package.json`、`.github/`、`Dockerfile`、`启动本地预览.cmd`、`README`、`BENCH-*.md`、`assets/video/README.md` 一律不可达。新增 `_tools/static-allowlist.mjs` 双向比对 allowlist 与磁盘公开 HTML，`package.json` 与 CI 都纳入；`hardening.mjs` 从 61 项增到 79 项，覆盖 12 个拒绝路径、10 个公开路径、编码 `..` 与反斜杠穿越。

**落地与实测（2026-12-01）**

- 8788 实测：`/package.json`、`/.github/workflows/ci.yml`、`/启动本地预览.cmd`、`/Dockerfile`、`/BENCH-2026-12-01.md`、`/assets/video/README.md`、`/assets/%2e%2e/server/index.js` 全部 404；`/`、`/en/`、`/ja/`、5 个根文档页、10 个语言页、`/assets/css/site.css`、`/assets/js/main.js`、`/assets/img/logo-mark.png`、`/robots.txt`、`/sitemap.xml`、`/llms.txt`、`/favicon.ico` 全部 200（22 条）。
- 导航请求 `Accept: text/html` 打 `/package.json`：HTTP 404、`Content-Type: text/html`、CSP 仍是页面版（`style-src 'unsafe-inline'`），body 含 `<h1>404</h1>`。
- `static-allowlist`：15 个 HTML / 3 个根元文件；根目录非公开文件 0 放行；路径穿越 0 放行。
- 变异：把 `if (!isPublicStatic(...))` 关掉，`hardening` 4/79 失败（`/package.json`、`/.github/workflows/ci.yml`、`/启动本地预览.cmd`、反斜杠穿越均 200）；恢复后 79/79。新增一个未登记的 `MUTANT.html`，`static-allowlist` exit 1：`磁盘=16 allowlist=15 缺=/MUTANT.html`；删掉后恢复。
- 全量 `npm test` exit 0：check 5、deploy 20 项/15 HTML、package 15/57/8.22MB、url 379/379、static-allowlist、hardening **79**、store 66/66、restore self-test、restore 9/9、auth 40/40、smoke 24/24；`fulltest17.txt`。
- CI run `46712631772`：verify job 21 秒、Docker job 16 秒，日志 `静态 allowlist：15 个 HTML / 3 个根元文件`、`加固回归全部 79 项`、`checked 15 URLs`；本机 8788 已重启到 `8dcd5e3`，health `ok:true, leads:21, memory:47MB`。

**边界**：allowlist 对 `assets/` 是“目录 + 扩展名”白名单，不是逐文件清单；以后新增的 `.js` / 图片仍会自动公开，这是静态资源的预期语义，但新增敏感类型不能放进 `assets/`。15 个 HTML 是硬编码，靠 `static-allowlist` 与 `deploy-manifest` 双重防漂移；静态 `dist/` 的发布包是另一条 allowlist（`package-static`），两者独立，新增页面要同时过。只验证了 Node 服务与容器 15 URL，真实 CDN/Netlify/CF 的缓存与边缘规则仍未上传验证。

---

### P1-5 配置 fail-open，且 compose 不会注入 `.env` 里的大多数变量

> **状态：已修复（`e0387d2`，CI run `46820626757` 两个 job 均 success）**。服务端 env 只允许从 `server/config.js` 读取；非法值在 require 阶段抛 `CONFIG_INVALID`，进程不启动；compose 列全 24 个服务端键，并在 CI 里用非默认值启动容器验证。

**证据（修复前）**

- `index.js:487-489`、`525-527` 用 `parseInt(process.env.X || '5', 10)` 直接当限流阈值；`limits.hit` 用 `arr.length >= max` 判断（`limits.js:15-19`）。
- 实测 `CONTACT_RATE_MAX=abc` 等价于 `NaN`：50 次请求 50 次放行；同一脚本 `max=5` 时只放行 5 次。
- `FATAL_LIMIT` 非法时 `fatalCount >= NaN` 永远为 false，60 秒 5 次未捕获异常主动退出的保护失效（`index.js:577-587`）。
- `docker-compose.yml:2` 写「compose 会自动读入 `.env`」，但 `environment:` 只列了 9 个变量（`docker-compose.yml:9-17`）；`.env` 里的 `LEADS_MAX_BYTES`、`OFFSITE_DIR`、`LEADS_FSYNC`、`TRUST_PROXY*`、`ADMIN_ARCHIVE_INLINE_MAX` 等不会被注入容器。
- `.env.example` 有 6 个未注释键、多个注释键；代码实际读取 28 个环境变量。

**影响**：一个拼写错误就能静默关掉限流；一个“按文档写进 `.env`”的保留策略/代理配置在 compose 下完全不生效，且没有任何报错。

**修复与实测（2026-12-02）**

- `server/config.js` 成为唯一 `process.env` 读取点：P1-5 时为 `PORT`、`DATA_DIR`、`LEADS_MAX_BYTES`、`LEADS_FSYNC`、`OFFSITE_DIR`、`FATAL_LIMIT`、三组限流、后台登录/导入/归档阈值、`TRUST_PROXY*`、`ADMIN_PASSWORD`、`IP_SALT`、`NOTIFY_WEBHOOK_URL`、LLM 三项共 24 个；P1-6 增加 `NODE_ENV` 后为 25 个。`integer/bool/oneOf/text` 做类型与范围校验，错误聚合后抛 `CONFIG_INVALID`。
- `docker-compose.yml:9-34` 列全 25 个服务端键（P1-5 24 个 + P1-6 `NODE_ENV`），保留 `NODE_ENV=production` 与固定 `PORT=8788`；`.env` 不再出现“写了但进不了容器”。
- `_tools/config-gate.mjs`：扫描 `server/*.js`，除 `config.js` 外不得出现 `process.env.X`；`.env.example` / compose 双向对齐 25+2 键；5 个非法值（`CONTACT_RATE_MAX=abc`、`FATAL_LIMIT=oops`、`TRUST_PROXY_HOPS=99`、`LEADS_FSYNC=maybe`、`PORT=0`）必须非零退出。
- `store.pruneArchives` 顺带改为 fail-closed：`OFFSITE_DIR` 未配置或路径不是目录时，归档只增不删；只有可访问的异地目录才允许按 12 份淘汰。
- 变异验证：`store.js` 插入 `process.env.PORT` → 门禁报 `store.js:PORT`；把 `if (errors.length)` 改成永不触发 → 5 个非法值全部 `status=0` 被门禁抓住；compose 删 `LEADS_FSYNC` → 门禁报缺键。
- 全量 `npm test` exit 0（`fulltest19.txt`，P1-5 时）：config-gate 24+2 键/5 非法值、hardening 79/79、store 66/66、restore 9/9、auth 40/40、smoke 24/24；P1-6 增加 `NODE_ENV` 后为 25+2，见下文。
- CI `46820626757`：verify job 20 秒、Docker job 26 秒；Docker job 新增 compose 运行时校验，容器内 `require("./server/config")` 输出 `{"LEADS_MAX_BYTES":33554432,"CONTACT_RATE_MAX":7,"LEADS_FSYNC":true}`，非默认值确实进入容器；15 个 sitemap URL 仍全 200。
- 本机 8788 已重启到 `e0387d2`（PID 6824），health `ok:true, leads:21, leadsBytes:6796, fsync:"on", memory:50MB`。

---

### P1-6 后台是一套独立响应层，缺 CSP/HSTS，且 UI 不可测试

> **状态：已修复（`303c12c`，CI run `46823306288` 两个 job 均 success）**。后台 HTML 与 API 统一安全头；每次响应生成 CSP nonce；production 无口令/坏 `admin.json` 拒绝启动；新增真实 Chrome 回归，CI 实测跑通而非跳过。**P2-37（`582c6ec`）进一步把 `script-src-attr` 收为 `'none'`、移除内联事件与 `javascript:` URL，并以事件委托验证；下方 P1-6 的 `unsafe-inline` 描述是当时状态，不是当前策略。**

**证据（修复前）**

- 公共侧 `index.js:67-81` 的 `send()` 会合并 `SECURITY_HEADERS`（含 CSP、HSTS、nosniff）。
- 后台 `admin.js:31-35` 的 `send()` 只设 `Content-Type`；`admin.js:37-46` 的 `html()` 只设 `Cache-Control`、`X-Frame-Options`、`X-Content-Type-Options`、`Referrer-Policy`。
- 8788 实测 `/admin/login` 响应头没有 `Content-Security-Policy`、没有 `Strict-Transport-Security`；未登录的 `/api/admin/summary` 401 也没有这些头。
- `admin-ui.js` 729 行，控制台脚本以字符串形式内联在 HTML 里（`admin-ui.js:45-58`），无法直接上 `script-src 'self'`。
- 现有测试没有任何一条断言后台页面的 CSP/HSTS；也没有浏览器级测试执行这 600 行客户端脚本。

**影响**：最高价值的后台反而比公开页少一层浏览器约束；内联脚本把“加 CSP”变成需要 nonce/hash 的改造，因而一直被推迟。

**修复与实测（2026-12-02）**

- 新增 `server/security.js`：公共页 `PUBLIC_HEADERS`、JSON `JSON_HEADERS`、后台 `adminHeaders(nonce)` 三套头集中管理；`index.js` 与 `admin.js` 不再各写一份。
- `server/admin.js` 的 `send()` 带 HSTS / `default-src 'none'` / `X-Robots-Tag`；`html()` 带 HSTS、`frame-ancestors 'none'`、`Cache-Control: no-store` 和每响应 16 字节随机 nonce。
- `server/admin-ui.js` 的 `<script>` 注入 `nonce="…"`；CSP 为 `script-src 'self' 'nonce-…'; script-src-attr 'unsafe-inline'`。`script-src-attr` 是为了兼容控制台里已有的 `onclick="window.__del(...)"` 等 700 行内联 UI，**没有**降级成 `script-src 'unsafe-inline'`。
- `server/auth.js` 新增 `assertConfigured()`；`server/config.js` 读 `NODE_ENV` 并导出 `PRODUCTION`；`server/index.js` 在 `store.init()` 后调用，production 下既无 `ADMIN_PASSWORD` 又无可读 `DATA_DIR/admin.json`（含损坏文件）时 `process.exit(1)`。development 保留 `summon2026` 默认口令。
- `_tools/admin-gate.mjs` 11 项：production 无 env 无文件、坏文件均 exit=1；env、合法 admin.json、development 默认口令均启动成功。
- `_tools/admin-browser.mjs` 20 项：真实 Chrome/CDP 加载登录页，验证脚本执行、无 CSP violation/JS 异常、登录 200、SPA 挂载、6 个 tab、线索表 inline onclick 可执行；本机无 Chrome 时显式 SKIP。
- 变异：`PRODUCTION=false` → admin-gate 4 项红；删 `script-src-attr` → 浏览器 `called=0` 且两条 CSP violation，2 项红；删 HSTS → 2 项头部检查红。
- 全量 `npm test` exit 0（`fulltest21.txt`）：config-gate 25+2 键、hardening 79/79、store 66/66、restore 9/9、auth 40/40、admin-gate 11/11、admin-browser 20/20、smoke 24/24。
- CI `46823306288`：verify 28 秒、Docker 29 秒；CI 日志显示后台浏览器真实执行（`shell:true, nav:6`，inline onclick `called=1`，CSP 空），不是 SKIP；Docker 15 URL 与 compose 非默认值仍通过。
- 本机 8788 已重启到 `303c12c`（PID 25872），health `ok:true, leads:21, leadsBytes:6796, fsync:"on", memory:50MB`；`/admin/login` 实测 `CSP=True, HSTS=True, Cache-Control=no-store`。

---

### P1-7 单实例不变量没有声明，也没有强制

> **状态：已修复（`8ef25ee`）**。新增 `server/instance.js`：启动时以 `O_EXCL` 创建 `DATA_DIR/.instance.lock`，内容含 `pid/token/host/startedAt/node`；活 PID 直接 `INSTANCE_LOCKED` 拒绝启动，死 PID/损坏 JSON 最多重试 3 次回收；`release()` 只删除 token 匹配的锁。`server/index.js` 顺序改为 auth 检查 → 加锁 → `store.init()` → `listen`，并注册 `exit/SIGINT/SIGTERM` 清理。新增 `_tools/instance-gate.mjs` 14 项：release token、同 DATA_DIR 第二实例 exit 1、第一实例仍健康、退出/强杀残留按 PID 回收、新实例持有新 PID；已纳入 `npm test` 与 CI。实测：本机 8788 第二实例 exit=1，错误指向 PID 26908，第一实例健康；全量 `npm test` exit 0（`fulltest22.txt`）；CI run `46825649834` 两个 job success，verify 27s / Docker 14s，CI 日志中 `instance-gate` 真实执行。**边界**：这是本机锁，不是分布式锁；Windows 上强杀不执行 Node 退出清理，锁会残留，但按死 PID 自动回收；PID 复用可能误判；同 DATA_DIR 不同端口也会被拦住；PM2 cluster / K8s 多副本仍不支持。

**审计时证据**

进程内状态至少包括：

- 会话表 `sessions`（`auth.js:91`）
- 限流桶 `buckets`（`limits.js:13`）
- leads 缓存 `leadsCache`（`store.js:210`）
- 快照互斥 `snapshotRunning`（`store.js:536`）
- 推荐结果缓存 `resultCache`（`recommend.js:188`）

README 搜索“单进程 / 多进程 / cluster / PM2 / 多实例”无结果；代码里没有锁文件或启动时的单实例检查。

**影响**：一旦用 PM2 cluster、Kubernetes 多副本或“再起一个进程顶一下”，会出现：限流按进程各算一份（等于放大阈值）、会话随机失效、缓存互不可见、两个进程同时轮换/快照。数据是追加写，短期不一定坏，但语义已经不一致。

**当时的修复建议**：在 README 和 `.env.example` 明确“单实例、单写者”；启动时对 `DATA_DIR/.lock` 做独占创建（写 PID/host），检测到已持有则拒绝启动或显式警告；如果未来要多副本，必须把限流/会话外置，并把写路径改成单写者。

---

### P1-8 HTML 缓存/ETag 不跟词典版本

> **状态：已修（`038c33f`）**。`server/dochead.js` 新增 `signature()`（`i18n.js` 的 mtime+size）并导出；词典缓存同时比较 mtime+size，避免同 mtime 但内容变化不重载。`server/index.js` 的 HTML 变体 ETag 追加 `i18nSig`，`htmlCache` entry 也存 `i18nSig`，词典签名变化时整页变体重建。新增 `_tools/html-cache-gate.mjs` 6 项：临时改 `page.privacy.title` 后，同进程标题立即变、ETag 变、带旧 ETag 的条件请求必须 200 且拿到新标题；测试 finally 恢复 `i18n.js`。变异 `signature()` 恒返回 `0-0` → 标题不变、ETag 不变、旧 ETag 304，门禁 4 项红。全量 `npm test` exit 0（`fulltest23.txt`）；CI run `46827509998` 两个 job success，verify 31s / Docker 18s，CI 日志中 `html-cache-gate` 真实执行。**边界**：签名用 mtime+size，不是内容 hash；同 mtime 且同 size 的内容替换（极端）不触发，靠发布流程保证 mtime 变化。

**审计时证据**

- `index.js:202` 的 ETag 公式只含 HTML 的 `size`、`mtimeMs`、`geoLang`、`docLang`。
- `index.js:206-217` 的 `htmlCache` 也只看 HTML 文件的 mtime/size；标题/描述来自 `assets/js/i18n.js`（`dochead.js:61-68`）。
- 临时副本实验（8799，独立目录）：
  1. 修改 `i18n.js` 里的英文 `page.trust.title`；
  2. 同进程再请求 `/trust.html?lang=en`，仍返回旧标题；
  3. 重启后新请求返回新标题；
  4. 但带旧 ETag 的条件请求返回 **304**，客户端继续使用旧缓存。

**影响**：只改文案、不改 HTML 的发布（很常见）会让 `?lang=` 变体的 title/OG 一直停在旧值，直到某个 HTML 的 mtime 变化或用户强刷。社交爬虫缓存了旧卡片时更明显。

**审计时修复建议**：ETag 与缓存 key 加入 `i18n.js` 的 mtime（或内容哈希）；`dochead` 词典 mtime 变化时清空 `htmlCache`；url-gate 可增加“改词典后运行时标题必须变”的回归。

---

### P2-9 仓库与资产卫生

> **状态：已修（资源层面，`9909082` + `c4e8ab3`）**。`git rm -r --cached _scaffold-backup` 把 21 个文件 / 34,627,414B 移出 HEAD，本地文件保留；`.gitignore` 增加 `_scaffold-backup/`。12 个未引用 assets（4,486,002B）先按 SHA256 校验复制到 `_scaffold-backup/assets-unused/`，再从 HEAD `git rm`；发布包从 `57 个文件 / 8.22MB` 降到 `45 个文件 / 3.95MB`（CI 实测 3.94MB）。新增 `_tools/repo-hygiene.mjs`：备份再次被跟踪或 `.gitignore` 失效即红；`--strict` 时未引用 assets 也判失败，已纳入 `npm test` 与 CI。实测：`tracked backup=0`、`unused assets=0`；变异 `git add -f _scaffold-backup/App.vue` → exit 1；变异把 `eco-ai.jpg` 加回 tracked → `--strict` exit 1；全量 `npm test` exit 0（`fulltest25.txt`）；CI run `46840649226`（安全版，verify 31s / Docker 19s）与 `46841485053`（资源清理，verify 34s / Docker 15s）均 success。**边界**：历史 33MB 仍在 git 历史里，回收需 `git filter-repo` + force push；`_tools` 分类/死导出未动；本地 `_scaffold-backup/` 现为 37.30MB（含 assets-unused 副本），未跟踪。

**审计时证据**

- tracked 41.77MB，其中 `_scaffold-backup` 21 个文件 / **33.02MB（79%）**；单文件 `_scaffold-backup/media-src/Introducing Figure 03.mp4` 32.86MB。
- `.gitignore` 没有忽略 `_scaffold-backup/`；它是 tracked 的。
- `assets` 39 个文件 / 7.85MB，其中 13 个 / **4.28MB** 未被任何页面、CSS、JS 引用：`video/logo.png` 2.07MB（2048×2048）、10 张 JPG（`hero-hotel`、`sol-hospitality`、`sol-enterprise`、`eco-humanoid`、`eco-ai`、`hero-expo`、`sol-retail`、`sol-tourism`、`sol-events`、`sol-education`、`eco-industrial` 中的 10 张）以及 `assets/video/README.md`。
- `_tools` 34 个文件 / 4,432 行；12 个在仓库内没有任何引用（`archive-drill`、`bench-compare` 是本次审计新增的演练工具，其余如 `filmstrip.html`、`gen-lang.mjs`、`probe.mjs`、`products.sample.json`、`scope-sync.js`、`sol-test.mjs`、`sync-products.mjs`、`make-shot-page.mjs`、`probe-video.sh`、`retint-art.mjs`、`wire-images.mjs`）。
- 死导出：`store.js:675` 的 `pruneBackups`、`store.js:676` 的 `bootRepairInfo` 无生产引用；`updateLead`、`totalLeadCount` 只在测试里用。

**影响**：clone 体积的 79% 是一份被 HTTP 明确拦截的旧备份；静态部署会带上 4.28MB 永远不会被请求的图片；`_tools` 的“一次性脚本”和“生产门禁”混在一起，新成员无法判断哪个还能跑。

**修复**：`git rm -r --cached _scaffold-backup` 并加入 `.gitignore`（要回收历史体积需 `git filter-repo` + force push，另做决策）；删除/移出未引用图片；`_tools` 分 `gates/`、`drills/`、`legacy/`，根目录放一个 README 索引；删除死导出或标注 test-only。

---

### P2-10 测试与 CI 的结构性盲区

> **状态：已修 CI 漂移 + 后台路由盲区（`de46545`）**。新增 `_tools/syntax-check.mjs`（62 个脚本）、`_tools/ci-gate.mjs`（CI verify 只许 `npm test`，关键门禁不得从 package.json 消失）、`_tools/admin-routes.mjs`（17 项：login、settings GET/PUT/非法值、solutions GET/清空、rules GET/test/空需求/清空、import 整包含 leads、import 后 health、logs、未登录 401）。CI verify 从 20 多个复制步骤收敛为单一 `npm test`；`admin-routes`、`syntax-check`、`ci-gate` 全部纳入 `package.json`。实测：全量 `npm test` exit 0（`fulltest27.txt`）；变异把 `admin-routes` 从 package 删除 → `ci-gate` exit 1；CI run `46845105264` 两个 job success（verify 28s / Docker 16s），CI 日志确认 `Run npm test`、语法 62、后台路由 17、smoke 24。**边界**：`check()`/临时服务 start/stop 仍在多个脚本重复，未抽 `harness.mjs`；后台 18 条路由没有全部表驱动覆盖，`admin-ui` 客户端逻辑仍主要靠 admin-browser；`restore-test` 已在 npm test，原“不在 CI”已过时。

**审计时证据**

- `check()` 在 `hardening`、`store-regress`、`auth-regress`、`smoke`、`url-gate` 里各实现一遍；`start/stop` 临时服务在至少 4 个脚本里重复。三套集成回归合计 1,234 行（473+438+323），脚手架占相当比例。
- 后台 18 条路由中，hardening 覆盖了 login、summary、leads 列表/导出/更新/删除、password、logout；**settings、solutions、rules、rules/test、import、logs 没有直接断言**。
- `admin-ui.js` 的客户端逻辑没有浏览器级测试。
- `restore-test` 不在 `npm test`，也不在 CI。
- `npm test` 没有语法检查；CI 额外跑了 `node --check`（`ci.yml:26-36`），两套清单各自维护。
- CI 写「业务冒烟（23 项）」（`ci.yml:68`），实际 smoke 是 24 项。

**影响**：门禁数量看起来很多，但恢复、导入、后台配置、浏览器行为这些“低频高风险”路径都在盲区；同时两套测试清单会随新增门禁漂移。

**修复**：抽 `_tools/lib/harness.mjs`（临时目录、随机端口、启动/停止、登录、check）；后台路由表驱动测试；把 restore-test、import 往返、后台配置 CRUD 纳入 CI；CI 直接调 `npm test`（再加语法步骤），不再复制命令清单。

---

### P2-11 单体模块与重复实现

> **状态：P2-11a 已修 store 单体（`1aaf064`）**。审计时实测 `store.js` 864 行 / 32 个导出；已拆出 `server/store/lead-format.js`（纯 fold/序列化）、`durable.js`（fsync/追加/原子替换）、`archive.js`（归档清单/条数缓存）、`snapshot.js`（整库快照），`store.js` 降到 519 行（-40%），导出面仍是 32 个名字，调用方零改动。新增 `_tools/store-module-gate.mjs` 20 项：导出面、禁止回填内联、store 行数上限 540、子模块不得反向依赖 store、`lead-format` 必须无 fs/path；`syntax-check` 改为递归扫 `server/**/*.js`，当前 67 个脚本。全量 `npm test` exit 0（`fulltest29.txt`）；store 66/66、restore、后台 17、smoke 24；CI run `46847894046` 两个 job success（verify 32s / Docker 16s），CI 日志确认语法 67、模块边界、store 66/66；8788 已重启到 `1aaf064`，PID 12272，health 51MB。变异：把墓碑判断改成 `if (false)` → store 回归 64/66（“重启后墓碑仍生效”“轮换边界删除”红）；给 store 追加 30 行注释 → 模块门禁以“549 行 > 540”红。**边界**：只完成 store；`index.js` 674 行、`admin.js` 507 行、`admin-ui.js` 749 行和 `send()`/body 读取重复仍在；拆模块让总行数从 864 增到约 980（工厂与注释），收益是边界和可测性，不是代码变少；快照/归档仍与 store 同进程、同盘，不是分布式。

> **状态：P2-11b 已修 index/公共 HTTP（`a3694a0`）**。新增 `server/http.js`（公共 JSON/HTML send、304、JSON body 读取含 Content-Length 预检）与 `server/static.js`（allowlist 静态服务、HTML 变体缓存、gzip/ETag、Range/206），`index.js` 从 674 行降到 319 行（-53%）；`admin.js` 的 `readBody` 改用共享 `readJsonBody`（507 → 497 行）。新增 `_tools/http-gate.mjs` 24 项：合法/坏 JSON、流式超限、Content-Length 预检、onLimit 只触发一次、JSON/HTML CSP 分流、304 头、`bytes=-N` Range、index 不再内联 send/readJson/静态函数、index ≤340 行、admin 使用共享 body、static 不反向依赖 index。全量 `npm test` exit 0（`fulltest30.txt`）：语法 70、store 66/66、hardening 79/79、后台 17、smoke 24；CI `46849299925` 两个 job success（verify 44s / Docker 16s），CI 日志确认 HTTP 层门禁与 smoke 24；8788 已重启到 `a3694a0`，PID 9356，health 51MB，`/privacy.html?lang=en` ETag 条件请求实测 304。变异：把 `isHtml ? {} :` 改成 `false ? {} :` → HTTP 门禁红（HTML 被套 `default-src 'none'`）；给 index 追加 30 行注释 → “349 行 > 340”红。**边界**：`admin.js` 仍有自己的 `send()`/HTML 头；P2-11b 当时 `admin-ui.js` 尚未拆（已由 P2-11c 处理）；`static.js` 仍用同步 `fs.stat/readFileSync` 构建变体；这次只做“公共层收敛”，不是全站模块化。

> **状态：P2-11c 已修后台 UI 内联（`afce426`）**。`admin-ui.js` 从 749 行降到 69 行，只生成 HTML 骨架；CSS 拆到 `server/admin-ui/app.css`（36 行），登录脚本拆到 `login.js`（15 行），控制台脚本拆到 `app.js`（635 行）。`admin.js` 新增 `/admin/app.css`、`/admin/login.js`、`/admin/app.js` 三个资源响应（内存缓存、`PUBLIC_HEADERS`、`no-store`、`X-Robots-Tag`），`index.js` 把 `/admin/` 前缀全部交给后台路由。新增 `_tools/admin-ui-gate.mjs` 15 项：骨架不得再出现 BASE_CSS/ADMIN_JS/`<style>`、骨架 ≤120 行、三个资源存在且被路由、资源走安全头、index 前缀正确。全量 `npm test` exit 0（`fulltest31.txt`）：语法 73、store 66/66、hardening 79/79、后台浏览器 20/20、后台路由 17、smoke 24。CI `46851971072` 两个 job success（verify 39s / Docker 22s），CI 日志确认 `admin-ui-gate`、语法 73、hardening 79、后台浏览器、后台路由 17、smoke 24；8788 已重启到 `afce426`，PID 11688，health 51MB，`/admin/app.css` 实测 200 / `text/css` / 2105B / `no-store` / `noindex`，`/admin/app.js` 200 / 47,117B，`/admin/login` 200 / 840B。变异：把登录页脚本地址改成 `/admin/nope.js` → 真实 Chrome 3 项红（登录脚本未执行、MIME 拒绝），恢复后 20/20。**边界**：`admin.js` 仍保留自己的 `send()`/HTML 头；`app.js` 仍是单文件 635 行，没有按 tab 拆模块；后台资源未做内容 hash/版本号；`/admin/app.js` 当前未登录也可直接 200 下载（只含界面代码、无数据，但会暴露后台端点名，属于可见性成本）；浏览器门禁只覆盖 Chromium；HTML 里仍有 inline style 属性，CSP 的 `style-src 'unsafe-inline'` 仍在。

> **状态：P2-11d 已修后台资源鉴权 + 响应层收敛（`98230a1`）**。`/admin/app.js` 标记为 `auth: true`，未登录请求返回 401，登录后 200；`/admin/app.css`、`/admin/login.js` 保持公开，登录页不受影响。`admin.js` 的 `send()` / `html()` 不再自己拼 `writeHead`，改为复用 `server/http.js` 的 `send()`，后台 JSON 仍保留 `JSON_HEADERS`、HTML 仍保留 `adminHeaders(nonce)`。`admin-gate` 新增 3 项真实请求：未登录 `app.js` 401、未登录 CSS 200、登录后 `app.js` 200 / `text/javascript`；`admin-ui-gate` 增至 17 项（新增“app.js 标记需要会话”“admin.js 复用共享 http.send”）。全量 `npm test` exit 0（`fulltest32.txt`）：语法 73、store 66/66、hardening 79、后台浏览器 20、后台路由 17、smoke 24、发布包 45 文件 / 3.95MB。变异：把 `auth: true` 改成 `false` → `admin-gate` 的“未登录 app.js 被拒”红（实际 200），恢复后转绿。**CI `46868867873` 唯一失败**是 `store-regress` 的快照事件循环停顿 `maxGap=209ms`（阈值 120ms），不是资源鉴权；该同步落盘点由 P2-11e 修掉。**边界**：`admin.js` 仍 532 行，响应层只是复用公共发送，不是按路由再拆；`app.js` 仍 635 行单文件；后台资源无 hash/版本号；`uiAssetCache` 仍是进程内缓存。

> **状态：P2-11e 已修快照元数据同步落盘（`e271b9d`）**。P2-11d 的 CI 失败暴露出 `snapshot.js` 最后写 `archive-manifest.json` / `snapshot.json` 仍调用同步 `writeFileDurable`，并调用同步 `fsyncDir`；64MB 复制虽然异步，末段 `fdatasyncSync/fsyncSync` 仍能把事件循环卡 209ms。现在改为快照内异步 `writeFileDurableAsync`（tmp → FileHandle 写入 → `datasync` → rename → 异步目录 fsync）与 `fsyncDirAsync`，`exists/stat` 也换成 `fsp`；`store.js` 不再把同步 `writeFileDurable/fsyncDir` 传给快照工厂。验证：本机 store-regress 连跑 3 次 `maxGap=17/17/26ms`；全量 `npm test` exit 0（`fulltest33.txt`）`maxGap=18ms`、store 66/66；CI `46870895852` 两个 job success（verify 43s / Docker 13s），CI 日志 `maxGap=16ms`，语法 73、hardening 79、后台浏览器、后台路由 17、smoke 24。8788 已重启到 `e271b9d`，PID 28644，health 50MB；线上未登录 `/admin/app.js` 401 / 21B，`/admin/app.css` 200 / 2105B，`/admin/login` 200 / 840B。**边界**：快照正文复制仍是单文件流式 pipeline；`fsyncDirAsync` 在 Windows 直接跳过（平台限制），目录项耐久依赖文件系统日志；快照门禁是“事件循环间隔”不是“总耗时”。

> **状态：P2-12 / P2-12b 已修文档/目录树漂移（`ebaac33`）**。README 第 2 节原来只列 `server/index.js / contact.js / recommend.js / data/`，漏了 16 个 server 根文件、`server/admin-ui/` 3 个资源、`server/store/` 4 个子模块；`_tools` 只列 6 个截图脚本，实际 50 个文件没有索引。现在目录树补齐 server 根文件、`admin-ui/store/data` 子目录、4 个法务页、`en/`/`ja/`、`llms.txt`、`assets/js/carousel.js|flags.js|trust.js`，并指向 `_tools/README.md`；新增 `_tools/README.md` 把工具按“CI/门禁/回归、运维/数据、截图/视觉、手动/一次性”四类索引（含新增 docs-gate 共 51 个文件）。新增 `_tools/docs-gate.mjs`：解析 README 第 2 节代码块，检查 server 根文件、admin-ui/store 文件、根页面/前端脚本、`_tools/README.md`；再检查 `_tools/README.md` 是否覆盖 `_tools/` 每个文件（README 自身除外）。`package.json` 的 test 已插入 docs-gate，`ci-gate` 把它列为关键门禁。全量 `npm test` exit 0（`fulltest35.txt`）：语法 74（新增 docs-gate）、文档门禁、store 66/66、hardening 79、后台浏览器、后台路由 17、smoke 24、发布包 45 文件 / 3.95MB。CI `46873283865` 两个 job success（verify 30s / Docker 15s），CI 日志确认语法 74、文档门禁、hardening 79、store 66/66、后台浏览器、后台路由 17、smoke 24；8788 已重启到 `ebaac33`，PID 10968，health 51MB。变异：在 `_tools/` 放一个未索引的 `zz-docs-mut.tmp` → docs-gate exit 1，指出“_tools/README.md 缺 zz-docs-mut.tmp”；删除后恢复。**边界**：门禁只检查“文件被索引”，不检查描述是否准确；`_tools/README.md` 仍是人工维护；`_scaffold-backup/` 仍是本地 37MB、已 gitignore，未回收。

**审计时证据**

- `store.js` 609 行、26 个导出、45 个顶层函数，混合了：耐久写（append/write/fsync）、轮换与归档、缓存与 fold、线索 CRUD、通用 JSON 配置、 capped 日志、快照与保留。导出面从 `appendLead` 到 `bootRepairInfo` 跨了 7 类职责。
- `admin-ui.js` 729 行，CSS + 600 行客户端脚本全部内联。
- `index.js` 565 行，静态服务 + Range + 路由 + 启动 + 致命计数混在一个文件。
- 重复实现：`send()` 在 `index.js:67` 与 `admin.js:31` 各一套；body 读取有 `readJson`（`index.js:94`）、`readBody`（`admin.js:458`）和登录处内联 Promise 三套；`admin.js` 在 6 处内联 `require('fs')/require('path')`（25-26、164-166、320-321、442-443），并两次 `require('./store').DATA_DIR`。

**影响**：改一个响应头/错误格式要在两个地方改；store 的测试很难按职责切分；后台 UI 无法独立 lint/test。

**修复**：store 拆成 `store/durability.js`、`store/archive.js`、`store/leads.js`、`store/json.js`、`store/snapshot.js`，保留一个门面；抽 `server/http.js`；后台脚本外置；先做“共享响应层”，风险最低、收益最直接。

---

### P2-12 文档与实现漂移

**审计时证据（2026-12-01；P0-2 / P2-10 / P2-12 已处理）**

- 当时 README 的目录树只列了 `index.js`、`contact.js`、`recommend.js`，实际服务端是 12 个 JS；`_tools` 只列 6 个，实际 34 个；树里没有 `en/`、`ja/`、四个法务页。`361dd13` 后目录树覆盖 19 个 server 根文件、`admin-ui/store/data` 子目录、15 个公开页与 `_tools/README.md`，`docs-gate` 会拦新增文件不入索引。
- 当时 `README.md` 说轮播驱动逻辑「内联在 index.html 底部」；实际是 `assets/js/carousel.js`，P2-12 已改文案并补进目录树。
- 当时 README 让新增页面后跑 `check-i18n.mjs`；P2-12 已改为当前 CI 同款的 `i18n-lock` / `i18n-text` / `i18n-meta` 三条 `--check`。
- 当时 `ci.yml` 的 smoke 计数写死 23，实际 24；P2-10 后 CI verify 只跑 `npm test`，不再写死断言数。
- 当时 `README.md` 与 `.vercelignore` 的部署排除规则互相矛盾；P0-2 用发布包 allowlist 收口，静态托管没有 `/api/*` 的边界仍在 P2-13。

**影响**：新成员按 README 操作会得到错误的心智模型；文档里的“目录结构”已经不能用于导航。

**修复**：P2-12 已补 README 目录树与 `_tools/README.md` 索引，并新增 `_tools/docs-gate.mjs`；目录树不再靠人工记忆，新增 `server/` 或 `_tools/` 文件必须同步索引。

---

### P2-13 部署 recipe 没有一条同时满足“全页面 + 全 API”

**证据**

- Docker：页面缺 `en/`、`ja/`（P0-1）。
- Vercel / Netlify / Cloudflare：`.vercelignore` 排除 `server/`，静态托管没有 `/api/contact`、`/admin`；README 仍把它们列为部署方式。
- Nginx：`README.md:34` 的 `try_files $uri $uri/ /index.html` 会把缺失页面和 `/api/*` 都回成 `index.html` 200，而不是 404 或反代到 Node。
- 只有“手动 `node server/index.js` + 反向代理”能同时提供全页面和 API，但 README 没有给出一份完整的 Nginx `/api` 反代示例。

**影响**：三种推荐部署方式各自缺一块，且失败方式不一致（404 / 静态首页 / 200 HTML 假成功）。

**修复**：明确“完整站 = Node 单进程 + 反代”是唯一全功能路径；静态托管明确标注“仅营销页，表单/后台不可用”；给一份 Nginx 配置：静态 root + `location /api/ { proxy_pass ... }` + `try_files` 只对页面生效。

---

### P2-14 缓存刷新依赖人工 `?v=`

**证据**

- 静态资源响应 `Cache-Control: public, max-age=31536000, immutable`（`index.js:316-318`）。
- `_tools/bump.mjs` 用当前时间戳手动重写已存在的 `?v=`；`check.mjs:91-93` 只检查同一页面内版本号一致，不检查“资源内容变了但版本没变”。
- 改 `site.css` 但不跑 `bump`，所有门禁仍绿；老访客会继续用一年缓存。

**修复**：`?v=` 改成内容哈希（构建/检查时计算），或在 `check` 里比较资源 mtime/hash 与引用版本；零构建也可以做一个 `gen-version.mjs`。

---

## 4. 健康度评分（综合判断）

**当前对齐快照（`0218693`，只列事实，不改历史评分）**

| 维度 | 当前事实 | 仍未闭环 |
|---|---|---|
| 运行正确性 | `fulltest92` exit 0；211 条核心断言；URL 379/379；联系表单 500 路径真实 Chrome 6 项 | 单机、单进程；未做负载/长稳 |
| 数据耐久 | fsync、原子替换、导入/恢复 journal；P2-18e 真实强杀 | 掉电、文件系统损坏、分布式未覆盖 |
| 灾难恢复 | 导入/恢复 journal fail-fast；恢复回归 9 项 | 真实 NAS、超 15 万条、跨机恢复未做 |
| 部署一致性 | Dockerfile 清单门禁；CI Docker job success | 未实际部署 Netlify/CF/Vercel/云主机；静态 `dist/` 没有 `/api/contact`，表单会明确失败并给邮箱兜底，但线索不会入库 |
| 安全边界 | 后台固定默认口令已移除：production 无口令直接拒绝启动，development 生成一次性随机口令；**生产 `admin.json` 实测仍接受 `summon2026`，已轮换为 24 位随机口令**（新口令在 `server/data/admin-password-reset.txt`，旧默认现为 403）；公网 `/api/health` 不再暴露 `auth`；IP 哈希盐未配置时持久化随机盐；CSP/HSTS、后台 `script-src-attr 'none'`、客户端无内联事件属性、线索详情/备注 `data-*` 委托 | 口令强度/轮换策略、登录二因素、后台会话并发失效未做；**历史快照中的 `admin.json` 口令哈希已于 2026-12-03 全部移除（27 份，含 11 份旧默认 hash），当前 `DATA_DIR/backup` 无口令哈希；更早的外部/离线副本仍需人工跳过 admin.json**；旧线索哈希仍用旧盐，不能回溯关联 |
| 可维护性 | `store.js` 539 行、`index.js` 335 行、`json-util.js` 13 行、`settings.js` 55 行；`admin.js` 96 行入口 + shared 88 / UI 99 / rules 49 / leads 192 / data 117 / config 104；`admin-ui.js` 85 行骨架；`admin-ui/app.js` 70 行 module 入口（静态 import core，六个 tab 动态 import）；`admin-ui/app-leads.js` 96 行，详情/备注入口已接通 | 首屏只加载 core + 看板，tab 按需加载；HTML 引用、tab 动态 import 与 `app-core.js` 均带内容版本（core 走 import map，不支持 import map 的浏览器回落裸 URL + `no-store`）；tab 失败只在当前面板显示错误+重试，仍无自动重试/离线状态 |
| 测试结构 | `npm test` 单一入口；规则/后台/导入/恢复/商品库/线索详情/表单失败均有门禁；新增联系表单 500 真实 Chrome 门禁 | Firefox/Safari、真实移动端后台未测 |
| 仓库卫生 | tracked 4.81MB；备份/截图已移出 HEAD | 本地 `_scaffold-backup` 37.3MB、`.shots` 约 151.9MB 未删；git 历史未改写 |
| 综合 | 初评 C+（6.2/10）保留为审计基线 | 不把“已修 P2”自动折成新分；当前边界以上表为准 |

**审计时初评（`716b560`）**

| 维度 | 评级 | 依据 |
|---|---|---|
| 运行正确性 | B | 187 条服务端断言 + 379 条 URL 门禁；Range/归档/墓碑都有回归 |
| 数据耐久 | B- | fsync、原子替换、撕裂修复做得好；导入/快照是缺口 |
| 灾难恢复 | D | import 256KB、非原子覆盖、restore-test 不识别 merge/delete |
| 部署一致性 | D | Docker 缺 10 页；静态部署泄露 server；三种 recipe 都不完整 |
| 安全边界 | C | 公共侧头齐全；审计时后台缺 CSP/HSTS、默认口令 fail-open、denylist 漏文件；P1-4 已修，P1-6 仍未修 |
| 可维护性 | C+ | 模块无环是优点；store/admin-ui/index 三个单体过大，重复实现多 |
| 测试结构 | B- | 核心路径强；后台配置/导入/浏览器 UI/恢复是盲区 |
| 仓库卫生 | D | 33MB 备份占 79%；4.28MB 死资源；工具目录混杂 |
| **综合** | **C+（6.2/10）** | 能跑、核心写入可信；边界与恢复不配称为“生产就绪” |

**复评说明（P0 三项 + P1-4/P1-5/P1-6/P1-7/P1-8 关闭后）**：上表是审计时（`716b560`）的初评，不按“已写代码”自动改分。P0-1/P0-2/P0-3 的部署清单、发布包、恢复链路已有实测与 CI 证据，`数据耐久 / 灾难恢复 / 测试结构` 三行的原始缺口已不再成立；P1-4 的静态 denylist 已换成 allowlist 并有 79 项 hardening + 一致性门禁；P1-5 的配置 fail-open 已改为集中校验/启动失败，compose 25 键注入有 CI 容器内实测；P1-6 的后台安全头、production 默认口令、浏览器级 UI 验证已补齐；P1-7 已有单实例锁、14 项门禁和 CI 证据；P1-8 已有词典版本签名的 ETag/缓存修复和 6 项门禁，CI 真实执行；P2-9 已把 33MB 脚手架备份和 12 个未引用资源移出 HEAD，发布包降到 45 文件 / 3.94MB，并加 `--strict` 仓库卫生门禁；P2-10 已把 CI 收敛为单一 `npm test`，补了语法、CI 一致性和 17 项后台路由回归；P2-11a 已把 store 的纯格式、耐久写、归档、快照拆成 4 个子模块，`store.js` 从 864 行降到 519 行，导出 32 个名字不变；P2-11b 已把公共响应/body/静态服务拆成 `http.js` / `static.js`，`index.js` 从 674 行降到 319 行，`admin.js` 改用共享 body；P2-11c 已把后台 UI 从 749 行内联模板拆成 69 行骨架 + 独立 CSS/app.js/login.js，真实 Chrome 门禁通过；P2-11d 又把 `/admin/app.js` 收回会话后才可取，并让 `admin.js` 复用共享 `http.send`；P2-11e 在 CI 红后把快照 manifest/snapshot 的同步 fsync 改成异步，CI `maxGap` 从 209ms 降到 16ms；P2-12 已把 README 目录树和 `_tools/README.md` 索引补齐，并用 `docs-gate` 锁住新增文件必须入索引；P2-12c 修正 `gen-lang` 分类；P2-13 已用临时克隆量化历史回收（`.git` 44.79MB → 7.57MB，84 个 SHA 重写，tree 不变），但未执行 force push；P2-13a 已让 `package-static --check` 拦截陈旧 `dist/`；P2-14/P2-14b 已把 CSS/JS 版本改成 LF 归一的内容哈希，并修掉 CI 的 CRLF 漂移；P2-35 又把后台控制台从 639 行单文件拆成 15 行入口 + 7 个 tab 模块，P2-36 再把后台路由拆成 `admin.js` 入口 + `admin-shared` / `admin-leads` / `admin-data` / `admin-config` 四个域模块，`send()`/HTML 包装已收敛到公共层；P2-37 已把后台内联 `onclick`/`onchange` 和 `javascript:` URL 清掉，线索表改为 data-* 事件委托，`script-src-attr` 从 `'unsafe-inline'` 收为 `'none'`；P2-38 又把后台客户端从 8 个全局脚本改成 1 个 ES module 入口 + 6 个 tab 模块 + core 的显式 import 图；P2-39 再把后台公共层的 UI 资源与规则校验拆成独立模块，shared 从 172 行降到 88 行；P2-40 又把六个 tab 从入口静态 import 改成按需动态 import，首屏只加载 core + 看板；P2-41 又给 HTML 资源与 tab 动态 import 加了全量 UI 文件内容版本，版本化 URL 走 `immutable`、裸 URL 走 `no-store`；P2-42 又把 tab 模块加载失败从“只 toast”改成当前面板错误+重试；P2-43 又用 import map 把 `app-core.js` 的静态 import 映射到版本化 URL，不支持 import map 的浏览器回落裸 URL + `no-store`；P2-44 又把线索详情/备注从不可达的 `leadExpand` 死路径接通到 `data-lead-expand` 委托，并用真实 Chrome 覆盖展开、完整需求和备注保存；git 历史体积、`_tools` 里一次性脚本的最终去留也未处理。真实 Netlify/CF/Vercel 部署、真实 NAS 恢复、`kill -9` 多轮故障注入都没做，所以综合分暂不改成新数字，避免把“部分 P2”算成“全部修完”。

---

## 5. 建议修复顺序

> 状态（`b3f568a`）：1–8 已完成；9 的 store / admin-ui / 共享 HTTP / 后台路由域拆分 / 后台客户端 ES module 化 / 后台公共层再分层 / tab 按需动态加载 / UI 内容版本与缓存分层 / tab 失败隔离与重试 / `app-core` import map 版本化 / 线索详情与备注入口已完成，`admin.js` 只保留登录、会话门和分发；客户端首屏只请求 core + 看板模块，HTML、tab 动态 import 与 `app-core.js` 均带内容版本，不支持 import map 的浏览器回落裸 URL + `no-store`；10 的 HEAD 清理完成，历史回收未执行；11 的 CI、后台配置、导入、恢复已接入，测试脚手架公共库未抽；12 的目录树/索引有门禁，计数仍靠手工同步。

**第一批（P0，先让“部署出去”和“灾后恢复”成立）**

1. Dockerfile 补 `en/`、`ja/`；加部署清单门禁 + 容器内 15 URL smoke。
2. 用 allowlist 生成静态 `dist/`；README 改为只发布 `dist/`；CI 检查 `dist/` 不含 `server/`、`*.md`、`.env*`。
3. 恢复链路：import 走 store 专用入口（流式/可配置上限、临时文件 + rename、保留 `_op`）；`restore-test` 用 `foldText`；快照 `.partial` + 完成标记 + `products.json`；CI 加 merge/delete fixture 与 export→import 往返。

**第二批（P1，安全与可运维）**

4. 静态服务改 allowlist（或禁所有点路径段 + 根元文件）；hardening 补 `.github`、`package.json`、`.cmd`。
5. `server/config.js` 集中校验；compose `env_file`；非法值启动失败。
6. 后台统一响应层 + 外置脚本/nonce CSP；补后台头部与浏览器 smoke；生产默认口令 fail-closed。
7. 单实例锁 + README 明示。
8. HTML ETag/缓存 key 加入 `i18n.js` 版本（已完成 `038c33f`）。

**第三批（P2，结构与卫生）**

9. store 拆分、admin-ui 外置、共享 HTTP 工具、删死导出。
10. `_tools` 分类与索引；`_scaffold-backup` 与未引用资源已从 HEAD 移除（`9909082` + `c4e8ab3`；历史回收另决）；`_tools` 分类/死导出仍未做。
11. 测试脚手架抽公共库（待做）；后台配置/导入/恢复纳入 CI、CI 调 `npm test`（已完成 `de46545`）。
12. 目录树/计数/新增页面清单改为生成或自动校验。

---

## 6. 边界与未验证项

- **本机没有 Docker**：本机没有 `docker` 命令；P0-1 早期是 Dockerfile COPY 清单与磁盘页面的静态比对。当前 CI 已构建镜像并跑容器页面冒烟（P2-34 run `46969993912` Docker job success），但真实云主机/反向代理/卷权限未验证。
- **没有实际部署到 Netlify / Cloudflare / Vercel**：P0-2 是对 README 指令与 `.vercelignore` 的配置分析；“按文档执行会泄露”成立，当前线上是否已经泄露未见证据。
- **后台浏览器验证只覆盖 Chromium**：`admin-browser.mjs` 跑的是本机/CI 的 Chrome；Safari、Firefox、移动端后台未测。P2-37/P2-38 已移除内联事件属性、把 `script-src-attr` 收为 `'none'` 并切换 ES module，现代 Chromium 的回归通过，但 Firefox/Safari 的 module/CSP 实现和事件委托仍未有实测。
- **CSP 的脚本面和后台样式面已收口**：P2-47 后后台登录页与控制台都为 `style-src 'self'`，客户端无 `style=` / `.style.`；公共侧 `map.js` 仍用 CSSOM `style.setProperty()` 写地图变量（CSP 不拦 CSSOM）。当前 residual 风险是 `app-core.js` 自身语法错会拖垮整个 module 图，以及不支持 import map 的浏览器回落裸 URL + `no-store` 的路径未单独跨浏览器验证。
- **固定默认口令已移除，但“裸跑 development”仍不是生产配置**：`auth.js` 不再接受 `summon2026`；production 无 `ADMIN_PASSWORD` 且无 `DATA_DIR/admin.json` 直接拒绝启动；development 无口令时生成一次性随机口令并只打印一次。公网部署仍应显式设 `NODE_ENV=production` + `ADMIN_PASSWORD`（或挂载 `admin.json`），并确认启动日志没有“生成一次性口令”提示。
- **当前 8788 运行 `54e243d`**（后续 `fba7378`/`8fab8b3`/`2844128` 只改门禁脚本）：PID `34400`，health `ok / leads 21 / leadsBytes 6796 / fsync on / 49MB`；`server/data/ip-salt` 已生成 64 字节随机盐。
- **P1-5 的 compose 运行时验证用的是命令行环境变量，不是真实 `.env` 文件**：CI 用 `LEADS_MAX_BYTES=33554432 CONTACT_RATE_MAX=7 docker compose up` 验证 compose 插值与容器内 `config` 一致；`.env` 文件解析、真实 Docker 主机上的端口/卷权限、Windows Docker Desktop 未单独验证。`LEADS_MAX_BYTES` 下限设为 1 是为了让 store 的“`size-1` 强制轮换”测试仍可运行；生产默认 64MB。
- **恢复只压到 15 万条 / 33.87MB body**：`restore-regress --leads 150000` 9/9、RSS 359MB；更大规模、真实字段分布、长期容量与吞吐仍未做。
- **没有审计第三方素材版权**：`CREDITS.md` 存在，但图片/视频授权未逐项核对。

---

## 7. 关键复现命令

```powershell
# 仓库体积与最大文件
git ls-tree -r -l HEAD | Sort-Object { [long]($_ -split '\s+')[3] } -Descending | Select-Object -First 10

# 静态服务泄露（8788 运行中）
curl.exe -sS -o NUL -w "%{http_code}`n" http://127.0.0.1:8788/.github/workflows/ci.yml
curl.exe -sS -o NUL -w "%{http_code}`n" http://127.0.0.1:8788/package.json

# 非法限流配置
node -e "const l=require('./server/limits');let n=0;for(let i=0;i<50;i++)if(l.pair('t','1.2.3.4',NaN,60000,0)==='')n++;console.log(n+'/50 passed')"

# 恢复工具对 merge/delete 的行为（fixture 见报告 P0-3）
node _tools/restore-test.mjs <fixture>/leads.jsonl

# 当前门禁
npm test
```

---

## 8. 增量记录（P2-12c～P2-49 + 真实缺口 A，截至 `0218693`）

> 阅读说明：本节按时间顺序保留每项当时的问题、证据和边界，后续项可能已经覆盖前面的边界；当前事实以第 1 节“当前对齐快照”和第 4 节“当前对齐快照”为准。明显的跨项覆盖已在条目末尾标注。

- 本节起始 HEAD `46b1c64`（P2-14b：内容哈希按 LF 归一并修复 CI 的 CRLF 漂移；P2-14：`bump` 按目标文件 SHA256/12 重写 CSS/JS 版本，`check` 逐引用校验，裸引用自动补；P2-13a：`package-static --check` 在本地存在 `dist/` 时逐文件比对；P2-12c：修正 `gen-lang` 分类）。
- P2-14 首版 `7239ceb` 的 CI `46876964206` **失败**：Linux 检出 LF、Windows 工作区 `main.js`/`map.js` 是 CRLF，同一文件算出不同哈希（`eef5c38d8df6`/`5f3e19f0fd5b` vs 期望 `8c00b4b4858b`/`b12124a7d259`）。P2-14b 把 `hashFile` 改为按 LF 归一后再 SHA256；CI `46877480021` 两 job success（verify 31s / Docker 25s），日志无版本号错误。
- P2-14 实测：改前 `check --quiet` 15 个页面全红，`bump` 重写 15 个 HTML / 83 个引用；改 `site.css` 后只有 `site.css` 版本从 `c6d08b45ffdd` 变为 `3ac8001e116f`，`base.css` 不变；删掉一个 `?v=` 后 `check` 报 `(无)`，`bump` 自动补回；恢复后全绿。`fulltest38.txt` exit 0（语法 75、docs 52、发布包 45 文件/3.95MB、hardening 79、store maxGap=19ms、后台浏览器/17 路由、smoke 24）；8788 重启到 `46b1c64`，PID 31016，线上 `main.js?v=8c00b4b4858b`，health 51MB。
- 边界：本次只覆盖 HTML 里的本地 CSS/JS 引用；`<img>`、CSS `url()` 图片仍靠文件名，若同名替换仍会命中一年 immutable 缓存，未纳入 P2-14。
- P2-13a 变异：本机旧 `dist/` 为 57 文件/8.22MB，新门禁直接报“dist/ 文件集过期：多 assets/img/eco-ai.jpg...”exit 1；重新生成后 45 文件/3.95MB，`--check` 通过；再往 `dist/index.html` 追加一行，门禁报“dist/ 内容过期”exit 1，重新生成后恢复。全量 `fulltest36.txt` exit 0（语法 74、docs、发布包 45 文件/3.95MB、hardening 79、store maxGap=16ms、后台浏览器/17 路由、smoke 24）。
- 四个未引用工具的去留证据：`probe.mjs` 4,160B / 127 行，与 `shot.mjs` 126 行相比是 2 insertions / 1 deletion，额外设置 `prefers-reduced-motion` 并打印 `EVAL_RESULT`，不是纯副本，而是截图调试变体；`scope-sync.js` 5,985B，在临时副本重放时 17 个目标全部 MISS、`git diff` 为空，说明替换已全部应用，脚本可归档/删除；`gen-lang.mjs` 7,217B，仍是语言首页手动生成器；`sol-test.mjs` 6,182B，仍是后台场景方案编辑器手动 E2E。四个全删只省 23,544B 工作区体积，不减少 `.git`；本轮未删任何文件。
- Git 历史回收的**临时克隆实测**（未改生产仓库、未 force push）：`.git` 44.79MB → 7.57MB；`size-pack` 39.98MiB → 7.52MiB；84 个提交全部重写，HEAD tree 前后均为 `548500bbfbd6c43aa7278ad40538a966bdd69451`（内容零差异）；`git filter-branch` 在临时克隆耗时约 46 秒。最大 blob 仍是 `_scaffold-backup/media-src/Introducing Figure 03.mp4` 31.34MiB（压缩 31.27MiB）；另一个 2.02MB 的 `assets/video/logo.png` 是当前 tracked 文件，不在本次清理范围。
- 边界：本机未安装 `git filter-repo`；`filter-branch` 可用但会改写 84 个 SHA，远端 main 必须 force push，所有历史 CI run/提交引用随之失效；GitHub 对不可达旧对象可能延迟回收，远端体积不会立刻下降；本地 `_scaffold-backup` 37.3MB 仍未删。故本轮只做决策证据，不改写历史、不删本地备份。




- **P2-15（`c254f1a`，图片与 CSS `url()` 内容哈希）**：`asset-version.mjs` 的引用面从 HTML 的 CSS/JS 扩到 HTML 的图片/视频/字体与 CSS `url()`；`bump` 先重写 CSS 再重写 HTML（图片 URL 变化会改变 CSS 内容，随后 HTML 的 CSS 哈希才正确）；`check` 新增 4 个 CSS 文件的 `url()` 校验。实测 `bump` 输出 177 refs / 19 files（`site.css` 4 + 15 HTML）；`check` 6 项（15 HTML + 4 CSS）。变异：给 `logo-mark.png` 追加字节，15 个页面报 `logo-mark.png=b94c38a81d4a（应为 8a69265d343d）`；改 `hero-mall.webp`，HTML 报 `562301348423（应为 0e63adba8d7b）`，`site.css` 同时报红，`bump` 后 `site.css` 变 `url("../img/hero-mall.webp?v=0e63adba8d7b")` 且自身哈希变 `30186456aeea`；恢复图片后全绿。`base.css` 注释里的 `url('assets/img/xxx.jpg')` 未被误改（`maskCssComments` 等长遮罩）。`fulltest39.txt` exit 0：语法 75、docs 52、页面 15、CSS 4、发布包 45 文件/3.95MB、hardening 79、store `maxGap=18ms`、后台浏览器、路由 17、smoke 24。CI `46878583747` 两 job success（verify 40s / Docker 18s），Linux 日志确认页面 15 / CSS 4 / 包 45 文件/3.95MB；说明图片二进制与文本 LF 归一跨平台一致。8788 已重启到该版本，首页返回 `logo-mark.png?v=b94c38a81d4a`、`hero-mall.webp?v=562301348423`，`site.css` 的 4 个背景图均带版本。边界：`og:image` 绝对 URL、JSON-LD `image`/`contentUrl`、`srcset`、HTML 内联 `style` 的 `url()` 未纳入；其中 `srcset` 与内联 `url()` 在当前 15 页中不存在，OG/JSON-LD 仍靠手工文件名。
- **P2-16（`4442ed9`，导入整包校验缺口）**：`/api/admin/rules` 的 PUT 走 `validateRules()`（正则合法性 + `result` 四字段三语），但 `/api/admin/import` 只检查 `Array.isArray(body.rules)`，导致备份导入可绕过规则校验；且校验发生前已先写 `settings`。新增回归先红：导入 `{settings:{leaked:true}, rules:[{test:'(', result:{}}], leads:[...]}` 返回 HTTP 200，`counts` 为 `settings:1, rules:1, leads:1`，随后 `settings.leaked=true`、`rules=[{"test":"(","result":{}}]`（3 项失败）。修复：`settings` 必须是对象（数组/null 拒绝），`rules` 非 null 时走 `validateRules()`；全部预检通过后才开始写。修复后 `admin-routes` 21/21：同一请求 HTTP 400，错误为 `rules: 第 1 条 test 不是合法正则`，`settings` 仍为 `{featureFlag:true}`，`rules` 仍为 null；`fulltest41.txt` exit 0（语法 75、docs 52、页面 15、CSS 4、发布包 45 文件/3.95MB、hardening 79、store `maxGap=20ms`、后台浏览器、路由 21、smoke 24）。CI `46879893663` 两 job success（verify 38s / Docker 17s），日志确认路由 21 项；8788 重启到 `4442ed9`，PID 24308，health `ok / leads 21 / 45MB`。边界：这修的是“非法输入绕过校验”，不是多文件写入的崩溃原子性——`settings/rules/solutions/products` 仍是顺序 `writeJson`，若写完前几个后进程崩溃/磁盘满，仍可能留下部分导入；真正的多文件事务需要 journal 或单文件状态，未做。`settings:null` 现在被拒绝（此前会写入 null，后台 GET 返回 null）。

- **P2-17（`1db16a9`，商品库坏条目）**：`products.buildContext([null, {...}], 'x')` 在修改前直接抛 `TypeError: Cannot read properties of null (reading 'scenarios')`；同时 `/api/admin/import` 只校验 `body.products` 外层是 `{products:[...]}`，`products:[null]` 被接受并写入 `products.json`，下一次 `/api/recommend` 会因 `contextFor()` 抛错返回 500。新增回归先红：商品库坏条目断言抛错、导入返回 HTTP 200 `{counts:{products:1}}`、`products.json` 已落盘（3 项失败）。
- 修复：`server/products.js` 增加 `validateProducts()`（外层对象 + 数组元素必须是对象），`buildContext()` 过滤 null/标量/数组条目；`admin.js` 导入改用 `products.validateProducts()`；`restore-test` 的 `verifyProducts()` 复用同一校验，并在 `--self-test` 里加入 `products:[null]` 必须被拒。修复后 `admin-routes` 24/24：坏条目被过滤为 `- 正常商品 ...`，导入 `products:[null]` 返回 400 `products: 第 1 个商品不是对象`，`products.json` 未落盘；`restore-test --self-test` 也通过。
- `fulltest42.txt` exit 0：语法 75、docs 52、页面 15、CSS 4、发布包 45 文件/3.95MB、hardening 79、store `maxGap=24ms`、恢复自测、后台浏览器、路由 24、smoke 24。CI `46880937330` 两 job success（verify 29s / Docker 20s），日志确认“坏商品条目被拒”和路由 24；8788 重启到 `1db16a9`，PID 27940，health `ok / leads 21 / 46MB`。
- 边界：`validateProducts()` 只保证元素是对象，不校验 `name/scene/deploy/delivery` 字段完整性；字段缺失或类型不对时 `seg()` 会退化成空串，不再 500，但也不会报错。`sync-products.mjs` 的商品源校验未审计；`restore-test` 与 import 现在共用同一结构校验，但两者对 `products:null` 的语义仍不同（import 允许清空，restore-test 拒绝 null 快照）。

- **P2-18（`173b350`，导入配置与 leads 的可恢复事务）**：P2-16/P2-17 只堵住非法输入，没解决“整包校验通过后，写到一半进程崩溃”的问题。`/api/admin/import` 原先依次写 `settings.json`、`rules.json`、`solutions.json`、`products.json`，再替换 `leads.jsonl`；任何一步崩溃都会留下部分新配置。新增 `server/import-tx.js`：配置先 stage 到 `DATA_DIR/.import-<pid>-<时间>/`，写 `import-journal.json`（`prepared` → `leads` → `configs` → `done`），leads 通过 `store.replaceAllLeadLines` 原子替换；**leads 成功后才把 staged 配置逐个落盘**。启动时 `store.init()` 在补完 restore-journal 后调用 `recoverImport()`：`phase:'configs'` 补完剩余配置，`phase:'leads'` 先用 leads 文件 SHA256 判断是否已提交，已提交则补配置，未提交则放弃暂存、保留旧配置。`admin.js` 改用 `store.commitImport({configs, leadLines})`；并发导入返回 HTTP 409，失败返回 500，journal 留给下次启动恢复。
- 新增 `_tools/import-tx-regress.mjs`，5 项：正常提交、leads 失败配置不动、configs 阶段崩溃补完、leads 已提交补配置、leads 未提交放弃暂存；`package.json` 的 `npm test` 已接入；`_tools/README.md` 索引 53 个文件，语法检查 77 个脚本。
- 本机 `fulltest43.txt` exit 0：语法 77、docs 53、页面 15、CSS 4、发布包 45 文件/3.95MB、hardening 79、store `maxGap=20ms`、恢复自测、后台浏览器、后台路由 24、**导入事务 5 项全过**、smoke 24。另做真实启动恢复：临时 `DATA_DIR` 中构造 `phase:'configs'` journal 与 stage 新 `settings.json`，启动 `server/index.js`（端口 8991，PID 31032）后 health `true`，`settings.json` 从 `{"old":true}` 变为 `{"next":true}`，journal 已删除。
- 提交 `173b350`（tree `619d4b1aeb4f40fe2429a5aed5d8bc046172a8b3`，parent `1db16a9`，7 files / +390 −20）已推送远端 `main`；CI `46887307997` 两 job success（verify 42s / Docker 18s），日志确认“导入事务回归 5 项”与路由 24。8788 已重启到 `173b350`，PID `30084`，health `ok / leads 21 / fsync on`。
- **P2-18b（`ed825a4`，收尾验证发现的新断点）**：`replaceAllLeadLines` 可能在 `rename(tmp, leads.jsonl)` 成功之后才抛错（`fsyncDir`、restore journal 的 hot 标记或归档目录移动失败）。原 `commit` 捕获任何 leads 异常都 `abort(j)` 并回滚配置，这会留下“新 leads + 旧配置”的半导入——恰好是事务要避免的状态。修复：catch 里计算热文件 SHA256，只有哈希不等于 `j.leadsHash`（确实没换掉）才 abort；已换掉则继续补配置，并在返回 `leads` 里带 `warning`。新增第 6 项回归：假 `replaceAllLeadLines` 写盘后抛错，断言 `settings` 仍被提交为新值、leads 含 `LD-6`、journal/暂存目录清空。
- `fulltest44.txt` exit 0：语法 77、docs 53、发布包 45 文件/3.95MB、hardening 79、store `maxGap=20ms`、后台浏览器、后台路由 24、**导入事务 6 项全过**、smoke 24。CI `46888450477` 两 job success（verify 34s / Docker 15s），日志确认导入事务 6 项；8788 已重启到 `ed825a4`，PID `3596`，health `ok / leads 21 / fsync on / 44MB`。
- 边界：不是数据库级多文件原子提交；配置 apply 中途失败时，服务可能短暂看到新旧混合配置，journal 保留，重启后补完。实际做了阶段模拟 + 一次真实启动恢复，尚未做多轮真实 `kill -9` 时序注入。`store.init()` 对 `recoverImport()` 异常只记录日志，服务仍会启动；如果 stage 文件丢失，可能停在部分配置状态。`stage()` 若在 `writeJournal` 前失败，可能留下无 journal 的 `.import-*` 目录，未做自动清理。P2-18b 的修复只覆盖“leads 已落盘但函数报错”的判定，不改变 `replaceAllLeadLines` 自身归档失败时的数据保留策略。
- **P2-18c（`805a014`，恢复失败 fail-fast + 孤儿 stage 清理）**：P2-18/P2-18b 仍有两个 fail-open 边界：`store.init()` 对 `recoverImport()` 异常只 `console.error` 后继续监听；`stage()` 在写入一半失败或进程在 `writeJournal` 前崩溃，会留下无 journal 的 `.import-*`；损坏 journal 被改名 `.bad` 后当“没有 journal”继续启动。修复：`readJournal()` 解析失败改名 `.bad` 并抛 `IMPORT_JOURNAL_BAD`；`recover()`/`commit()` 在恢复后 `assertNoJournal()`，残留 journal 抛 `IMPORT_JOURNAL_STUCK`；`stage()` 失败自删本次目录；`cleanupOrphans()` 只在无 journal 且无 `.bad` 时清理 `.import-*`；`store.init()` 对 `recoverImport()` 异常记录后**重新抛出**，`index.js` 原有启动 catch 释放实例锁并 `exit 1`，不再带混合配置接流量。
- 回归扩到 9 项（新增：stage 写完第二个配置失败自清理、无 journal 的孤儿暂存启动清理、损坏 journal 拒绝恢复）。`fulltest45.txt` exit 0：语法 77、docs 53、页面 15、CSS 4、发布包 45 文件/3.95MB、hardening 79、store `maxGap=16ms`、后台浏览器、后台路由 24、**导入事务 9 项全过**、smoke 24；`server/store.js` 536 行，仍低于 540 行门禁。
- 真实启动验证：临时 `DATA_DIR` 放损坏 `import-journal.json`，端口 8992 启动后 `exit=1`，stderr 为 `导入 journal 恢复失败，拒绝带混合配置启动`，8992 无监听；另放合法 `phase:'configs'` journal + stage 新 `settings.json`，端口 8993 启动后 health `true`、`settings.json` 从 `{"old":true}` 变 `{"next":true}`、journal 与 stage 均消失。提交 `805a014`（tree `a6881cc206f5121bba2276d1d731352f015e4ab8`，parent `ed825a4`，5 files / +105 −16），CI `46894596195` 两 job success（verify 34s / Docker 17s），日志确认导入事务 9 项；8788 已重启到该版本，PID `31544`，health `ok / leads 21 / fsync on / 44MB`。
- 边界：fail-fast 只覆盖导入 journal；`finishPendingRestore()` 失败仍是记录日志后继续启动。出现 `import-journal.json.bad` 时 `cleanupOrphans()` 有意保留所有 `.import-*` 供人工判断，不会自动清理。仍是阶段模拟 + 单次启动验证，没有多轮真实 `kill -9` 时序注入。P2-18b 的修复只覆盖“leads 已落盘但函数报错”的判定，不改变 `replaceAllLeadLines` 自身归档失败时的数据保留策略。
- **P2-18d（`c093ca6`，restore journal 也拒绝 fail-open）**：P2-18c 只处理导入 journal；`finishPendingRestore()` 仍会在归档移动/清理失败时记录日志并返回 false，`store.init()` 继续启动。此时 `leads.jsonl` 可能已是新内容，但旧归档未移走或 restore journal 未清除，服务会把未知状态当正常数据。修复：`store.init()` 在调用 `finishPendingRestore()` 后检查 `restore-journal.json` 与 `.bad`，存在则抛 `RESTORE_JOURNAL_STUCK` / `RESTORE_JOURNAL_BAD`，由 `index.js` 启动 catch 释放实例锁并 `exit 1`。为守住 `store.js` 540 行门禁，检查压成 3 行，当前 539 行。
- 新增 store 回归第 15 项：损坏 restore journal 时 `store.init()` 必须抛 `RESTORE_JOURNAL_BAD` 且留下 `.bad`；`store-regress` 66→67 项。`fulltest46.txt` exit 0：语法 77、docs 53、页面 15、CSS 4、发布包 45 文件/3.95MB、hardening 79、store `67/67`、`maxGap=16ms`、后台路由 24、导入事务 9、smoke 24。
- 真实启动验证：临时 `DATA_DIR` 放损坏 `restore-journal.json`，端口 8994 启动 `exit=1`，stderr 为 `restore journal 无法确认（BAD）`，8994 无监听；另把 `archiveBackup` 指到不可创建目录，端口 8996 启动 `exit=1`，stderr 为 `restore journal 无法确认（STUCK）`，journal 保留；合法 `phase:'prepared'` + 热文件哈希匹配 + 旧 archive，端口 8995 启动 health `true`，旧 archive 移到 `backup/pre-restore-boot`，restore journal 消失。提交 `c093ca6`（tree `6fe8db12f3f4202795510cfe8b19a9202cda4c9a`，parent `805a014`，4 files / +20 −4），CI `46896919606` 两 job success（verify 32s / Docker 16s），日志确认 `67/67` 与导入事务 9；8788 已重启到该版本，PID `27780`，health `ok / leads 21 / fsync on / 44MB`。
- 边界：fail-fast 只发生在启动阶段；运行中的 `replaceAllLeadLines` 捕获 restore 失败后仍只保留 journal，不立即拒绝服务。`.bad` 需要人工确认后移除，否则每次启动都会拒绝。仍没有多轮真实 `kill -9` 时序注入。
- **P2-18e（`0431bc2`，真实进程强杀注入 + prepared/done 回归）**：不再用 journal 阶段模拟，改为启动真实 `server/index.js`（临时 `DATA_DIR`、独立端口、`ADMIN_PASSWORD`），在 HTTP 导入过程中轮询 `import-journal.json` 的 phase，观察到目标 phase 后用 `Stop-Process -Force` / `SIGKILL` 强杀，再用同一 `DATA_DIR` 重启，检查 `settings.json`、`leads.jsonl`、`products.json`、journal 与 `.import-*`。生产代码没有加入任何崩溃钩子；注入脚本只在本机 `%TEMP%\p218e-kill.mjs`，不进仓库、不进 CI。
- 实测结果（同一台 Windows 本机，Node 22）：
  - **stage 阶段**：40MB products，在 `.import-*` 刚出现、journal 尚未写入时强杀。杀后快照：`journal=false`、stage 目录存在、settings/leads/products 全为旧值；重启后仍为 old settings + old leads + 47B products，journal 为空、stage 清空。证明无 journal 的孤儿暂存启动清理生效。
  - **leads 阶段（未提交）**：80,000 条 leads + 8MB products；看到 `phase:'leads'` 立即强杀。杀后快照：journal 仍为 `leads`，settings/leads 均为旧值；重启后 old settings + old leads + 47B products，journal/stage 清空。证明 leads 未换掉时配置整体回滚。
  - **configs 阶段（leads 已提交、配置未写完）**：80,000 条 leads + 40MB products；看到 `phase:'configs'` 强杀。杀后快照：journal 仍为 `configs`，settings 已是 `{next:true}`，leads 已是 80,000 条 new，但 `products.json` 仍是 47B 旧文件；重启后 settings new、leads 80,000、`products.json` 41,943,156B，journal/stage 清空。这是真正的“leads 新 + 配置旧”中间态被启动恢复补完，而不是导入已自然完成。
  - **configs 阶段（20 条 leads + 40MB products）**：同样在 `phase:'configs'` 强杀，最终 settings new、leads new、products 41,943,156B；用于确认小 leads 路径也一致。
  - **leads 阶段（已提交）**：80,000 条 leads + 8MB products，phase `leads` 后 300ms 强杀时 journal 已不存在、import 已自然完成，重启为 new settings + 80,000 条 new leads + 8,388,724B products；该次不作为恢复证据，只说明时间窗口已过。
  - **prepared / done**：窗口只有一个 journal 写操作，外部轮询无法稳定命中；用确定性回归第 10/11 项覆盖：prepared 恢复放弃暂存、保留旧配置；done 恢复只清理 journal/stage、不回写配置。
- 回归扩到 11 项（新增 prepared 放弃、done 只清理）。`fulltest47.txt` exit 0：语法 77、docs 53、页面 15、CSS 4、发布包 45 文件/3.95MB、hardening 79、store `67/67`、`maxGap=16ms`、后台路由 24、导入事务 11、smoke 24。
- 提交 `0431bc2`（tree `c0d76ae5e20daef88a2ce6254f6f7403bc3f521c`，parent `c093ca6`，3 files / +41 −4；仅测试与文档，无服务端生产代码变化），CI `46934213987` 两 job success（verify 39s / Docker 13s），日志确认 `67/67` 与导入事务 11；8788 重启到当前 HEAD，PID `26840`，health `ok / leads 21 / fsync on / 44MB`。
- 边界：这是单机单进程的强杀实验，不是分布式/掉电/文件系统损坏测试；prepared/done 的外部强杀窗口太窄，仍靠单元回归；注入脚本依赖毫秒级轮询和负载大小，属于一次性证据，未纳入 `npm test`，避免 CI 时序 flaky。生产代码仍未加入可控崩溃点，因此不能声称“四个 phase 全部被真实 kill 覆盖”。

- **P2-19（`_tools/sync-products.mjs`，商品源同步的路径/校验/原子写）**：原工具有四个结构问题：`OUT = path.resolve('server/data/products.json')` 依赖调用者 cwd 且完全忽略 `DATA_DIR`，生产自定义数据目录时会写到错误位置；源列表含 null/标量时 `mapItem` 直接 `TypeError`；`list.map(...).filter(p => p.name.zh)` 会静默丢弃坏条目；`copyFileSync` 备份后 `writeFileSync` 直接覆盖，进程中断可能留下截断的 `products.json`。
- 修复：`DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT,'server','data'))`，`OUT` 固定为 `DATA_DIR/products.json`，不再依赖 cwd；`normalizeSource()` 支持数组与 `products`/`data`/`list` 包装；`mapItem()` 对 null/标量/数组给出明确错误，支持 schema 形状的 `name/scene/deploy/delivery`，保留 en/ja、scenarios/keywords、qty/quantity、dailyRate/price、sourceSkuId，只有标题时只填 `name.zh` 并交由校验拒绝；`validateCatalog()` 要求非空 products、唯一 id、name 三语、scenarios 非空、qty 非空、scene/deploy/delivery 三语、dailyRate 数字/null，不再静默过滤；`writeCatalog()` 先整包校验，再备份 `.bak`，最后用 `server/store/durable.js` 的 `writeFileDurable`（tmp + fsync + rename）替换，校验失败不碰旧文件。`--self-test` 覆盖映射、整包校验、原子写、失败不落盘，并已接入 `npm test`；`_tools/README.md` 与 `README.md` 的测试清单同步更新。
- 实测：`node _tools/sync-products.mjs --self-test` exit 0，输出 `✅ sync-products 自检通过：映射 / 整包校验 / 原子写 / 失败不落盘`。另起本机 HTTP fixture（`%TEMP%\p219-sync-test.mjs`，不联网、不进仓库）：合法 schema 源（1 个商品）在临时 `DATA_DIR` 写出 1 条、旧文件备份到 `.bak`、`.tmp` 不残留、仓库 `server/data/products.json` 全程不存在（证明 `DATA_DIR` 生效）；只有标题的源 exit 1，报 `第 1 个商品 name.en 为空，未写入`，旧文件仍是 1 条合法商品；`products:[null]` exit 1，报 `第 1 个源商品不是对象，未写入`，旧文件同样未被覆盖。
- `fulltest48.txt` exit 0：语法 77、docs 53、页面 15、CSS 4、发布包 45 文件/3.95MB、hardening 79、store `67/67`、`maxGap=16ms`、后台路由 24、导入事务 11、`sync-products` 自检、smoke 24。
- 提交 `820c1c2`（tree `6fc9cff64598c86129ea8bec80bd161ce20ae584`，parent `0431bc2`，4 files / +213 −41）已推送远端 `main`；CI `46934643856` 两 job success（verify 29s / Docker 14s），日志确认 `✅ sync-products 自检通过：映射 / 整包校验 / 原子写 / 失败不落盘`、`67/67`、导入事务 11、路由 24。8788 已重启到该版本，PID `31220`，health `ok / leads 21 / leadsBytes 6796 / fsync on / 44MB`。
- 边界：`mapItem` 的真实小程序字段映射仍未确认，源缺三语/四字段会被严格拒绝；这与 `server/products.js` 的 `validateProducts()`（只保证元素是对象）不一致，后台 `/api/admin/import` 仍可写入字段不完整商品。同步工具没有跨进程写锁，运行时应确保没有并发写 `products.json`；`.bak` 是 `copyFileSync`，未单独 fsync。真实网络同步未执行（当前无接口 URL/令牌），本次验证的是映射、校验与落盘边界，不是线上商品源兼容性。

- **P2-20（`828bc76`，后台导入与同步工具共用商品 schema）**：P2-19 只把同步工具改严，`server/products.js` 的 `validateProducts()` 仍只检查“元素是对象”，所以同一个不完整商品会“同步工具拒绝、后台导入放行”。实测旧夹具立刻暴露：`_tools/restore-regress.mjs` 预置的是 `{id:'p1', name:{zh:'测试'}}`，P2-19 后的首次 `fulltest49` 在恢复回归 9 项中失败 4 项，直接报 `products.json：第 1 个商品 name.en 为空`；导出原样导入也因同一原因 400。
- 修复：新增 `server/product-schema.js` 作为唯一字段校验，要求商品 id 非空且唯一、`name/scene/deploy/delivery` 三语非空、`scenarios` 非空且元素非空、`qty` 非空、`dailyRate` 为数字或 null；`server/products.js` 的 `validateProducts()` 改为委托该模块，`_tools/sync-products.mjs` 也改为调用同一模块（同步工具额外拒绝空源，后台仍允许 `null` / 空数组清空商品库）。`_tools/product-schema-regress.mjs` 新增 16 项；`admin-routes` 新增“字段不完整导入必须 400 且不落盘”2 项，24→26；恢复回归夹具改为完整 schema；README 目录树、`_tools/README` 索引、`package.json` 门禁同步。
- 实测：`fulltest50.txt` exit 0：语法 79、docs 54、页面 15、CSS 4、发布包 45 文件/3.95MB、hardening 79、store `67/67`、`maxGap=16ms`、恢复回归 9/9、商品 schema 16/16、后台路由 26、导入事务 11、`sync-products` 自检、smoke 24。`admin-routes` 对不完整商品返回 HTTP 400 `products: 第 1 个商品 name.en 为空`，且 `products.json` 未落盘；`restore-regress` 的完整商品导出/导入返回 `products:1`，恢复后再次导出条数一致。
- 提交 `828bc76`（tree `236e4d5ab4fdc5033457ee9daed6a4b7b245d91f`，parent `820c1c2`，9 files / +143 −47）已推送远端 `main`；CI `46935038410` 两 job success（verify 51s / Docker 12s），日志确认语法 79、docs 54、恢复回归 9、商品 schema 16、路由 26。8788 已重启到该版本，PID `24124`，health `ok / leads 21 / leadsBytes 6796 / fsync on / 45MB`。
- 边界：手工放置的 `server/data/products.json` 仍绕过校验（`products.load()` 只判断 `products` 非空数组，`buildContext()` 只过滤坏条目），后台导入/同步工具才是强校验入口（P2-21 已把手工库改为 load 时 fail-closed）。严格 schema 会让旧备份/旧快照中字段不完整的商品在恢复检查或重新导入时被拒；本机没有真实旧商品库，无法量化会影响多少历史快照。`dailyRate` 仍允许负数；真实小程序字段映射仍未确认，网络同步未执行。后台仍允许 `products:null` / `{products:[]}` 清空，和同步工具的“空源拒绝”是刻意不同的语义。

- **P2-21（`cf3692a`，手工商品库从 fail-open 改为特性级 fail-closed）**：P2-20 只覆盖后台导入和同步工具，手工放置/旧脚本写入的 `products.json` 仍会在 `load()` 里被 `try/catch` 吞掉：JSON 损坏或字段不完整都当成“无商品库”，`/api/recommend` 静默跳过商品上下文。修复：`products.readCatalog()` 严格读取并调用 `product-schema.validateProducts()`；`assertValid()` 在启动时只记录明确警告，不拖垮整站；`load()` 对损坏/不合法文件抛 `PRODUCTS_BAD_JSON` / `PRODUCTS_INVALID` / `PRODUCTS_IO`，推荐路由返回 500。`null`、`{products:[]}`、文件缺失仍是合法的“无商品库”。
- 新增 `_tools/products-gate.mjs` 7 项：JSON 损坏时静态页 200 / 推荐 500；字段不完整时静态页 200 / 推荐 500；`null`、空数组、缺失文件均允许启动；启动后把文件改坏，推荐 500 而不是静默丢库；完整样例启动且 `/api/recommend` 200。`package.json`、README、`_tools/README` 已接入。
- `fulltest52.txt` exit 0：语法 80、docs 55、页面 15、CSS 4、发布包 45 文件/3.95MB、hardening 79、store `67/67`、`maxGap=16ms`、恢复回归 9、商品 schema 16、商品库启动门禁 7、后台路由 26、导入事务 11、`sync-products` 自检、smoke 24。
- 提交 `cf3692a`（tree `d204f5536556ad1513faeb0e93296b9bc0ef8d53`，parent `828bc76`，6 files / +230 −12）已推送远端 `main`；CI `46935446150` 两 job success（verify 35s / Docker 15s），日志确认语法 80、docs 55、恢复 9、schema 16、商品库门禁 7、路由 26。8788 已重启到该版本，PID `29228`，health `ok / leads 21 / leadsBytes 6796 / fsync on / 45MB`。
- 边界：这是**特性级** fail-closed，不是整站 fail-fast：坏商品库时静态页和线索提交继续可用，但推荐接口 500；健康检查仍返回 `ok:true`，不会单列商品库状态，运维必须看启动日志或推荐错误。启动后手工替换文件也会在 mtime 变化后触发 500；如果文件被改坏但 mtime 未变（极端文件系统/时间戳回拨），缓存可能保持旧值。该策略的代价是“可选商品库坏了，推荐功能不可用”，收益是“不会把坏库静默当成无库，也不会因一个营销数据文件让整站拒绝启动”。

- **P2-22（`dfec10a`，商品库缓存从 mtime-only 改为 ctime/size 指纹）**：P2-21 让坏库在加载时抛错，但 `products.load()` 仍只比较 `mtimeMs`。手工替换商品库时若把 mtime 改回原值（`copy`/`utimes`/解压覆盖都可能），即使文件大小相同、内容已变，缓存也不会失效，推荐继续用旧 SKU。修复：缓存签名改为 `mtimeMs:ctimeMs:size`，`load()` 每次只做一次 `stat`，签名变化才重读。新增第 8 项门禁：把样例商品名 `迎` 替换为 `欢`（同字节长度），写回后把 mtime 固定为 `1700000000`；第一次 `load()` 与第二次 `load()` 必须返回不同名称且 `mtimeSame=true`、`sizeSame=true`。该提交没有改变 `version()`，推荐缓存 key 仍是 `data.version || mtimeMs`；这一缺口由 P2-22b 修。
- `fulltest53.txt` exit 0：语法 80、docs 55、页面 15、CSS 4、发布包 45 文件/3.95MB、hardening 79、store `67/67`、`maxGap=20ms`、恢复回归 9、商品 schema 16、商品库启动门禁 8、后台路由 26、导入事务 11、`sync-products` 自检、smoke 24。
- 提交 `dfec10a`（tree `a84d86844b748b7ac049abda6af26d0ec80f4037`，parent `cf3692a`，4 files / +57 −9）已推送远端 `main`；CI `46952113265` 两 job success（verify 31s / Docker 21s），日志确认语法 80、docs 55、商品库门禁 8。8788 已重启到该版本，PID `13912`，health `ok / leads 21 / leadsBytes 6796 / fsync on / 45MB`。
- 边界：这不是内容哈希。`mtime + ctime + size` 仍可能被极端工具同时伪造（或文件系统 ctime 粒度太粗）绕过；要绝对确认内容需每次读文件算 SHA256，代价是每个推荐请求多一次全量读 + 哈希，商品库大时不可接受。当前实现是每次 `stat` 一次，成本低，只保证常规替换/覆盖能失效。真实商品库仍为空，未测大文件下的缓存行为。

- **P2-22b（`6240895`，推荐缓存 key 纳入商品签名）**：P2-22 只让 `products.load()` 在签名变化时重读，但 `recommend.js` 的 10 分钟缓存 key 仍调用 `products.version()`；原 `version()` 返回 `data.version || mtimeMs`，同 mtime、同 size 的替换会让商品库已重载、推荐结果仍命中旧缓存。修复：`version()` 返回 `String((data.version || mtime) + '|' + cache.sig)`；门禁第 8 项同时断言 `v1 !== v2`。这是内部缓存 key 变化，不改变商品数据或外部 API 契约。
- `fulltest54.txt` exit 0：语法 80、docs 55、页面 15、CSS 4、发布包 45 文件/3.95MB、hardening 79、store `67/67`、`maxGap=23ms`、恢复回归 9、商品 schema 16、商品库启动门禁 8、后台路由 26、导入事务 11、`sync-products` 自检、smoke 24。
- 提交 `6240895`（tree `393bbcfa60ff01c8ffafc449a060c19014df4db4`，parent `dfec10a`，2 files / +9 −4）已推送远端 `main`；CI `46952821476` 两 job success（verify 45s / Docker 17s），日志确认商品库门禁 8 项全过（含 `v1 !== v2` 断言）。8788 已重启到该版本，PID `27736`，health `ok / leads 21 / leadsBytes 6796 / fsync on / 46MB`。
- 边界：修复的是“重载后推荐缓存仍命中旧 key”，不是内容指纹；同 `mtime + ctime + size` 的极端伪造仍会绕过，与 P2-22 同一边界。推荐缓存只在内存中，重启即空；没有跨进程共享缓存，也没有持久化缓存失效协议。

- **P2-23（`d80a9ef`，rules.json 缓存签名、显式失败与空正则拦截）**：`server/recommend.js` 的 `activeRules()` 原先只比较 `mtimeMs` 且用 `store.readJson()` 读取；`readJson()` 会吞掉 JSON 解析错误并返回 `null`，所以损坏的 `rules.json` 与“没有自定义规则”无法区分，运行时会静默回落到内置 4 条。后台 `validateRules()` 还允许空字符串正则，`new RegExp('', 'i')` 会匹配所有需求，一条误存的空规则就能劫持全部推荐结果（只要 result 四字段填满即可通过保存）。
- 修复：规则缓存签名改为 `mtimeMs:ctimeMs:size`，同 mtime / 同 size 的手工替换仍会重载；读取改为 `fs.readFileSync` + `JSON.parse`，解析错误、非数组、缺 `test/result`、空/空白 `test` 都抛错并记录 `rulesCache.error`；运行时仍回落内置规则，保证首屏有结果。`recommend.status()` 新增 `rulesError`，后台 `/api/admin/rules` 的 `engine` 带出该字段，规则页在 `rulesError` 非空时显示红色“规则文件无效，当前使用内置 4 条兜底”，不再只靠服务端日志。后台 `validateRules()` 增加空/空白 `test` 拒绝，导入路径复用同一校验。
- 新增 `_tools/rules-gate.mjs` 8 项：自定义规则生效、有效规则无错误标记、同 mtime/同 size 替换后按新规则匹配、JSON 损坏显式报错、非数组显式报错、缺 result 显式报错、空 test 显式报错、修复后恢复自定义匹配。旧代码首跑 2 项红：同 mtime 替换返回内置兜底 `定制机器人（按需配置）`，损坏规则 `rulesError` 为空；修复后 8/8。`admin-routes` 26→28：空 test、空白 test 的 PUT 均 400 `test 不能为空（空正则匹配所有需求）`，且不落盘。
- `fulltest55.txt` exit 0：语法 81、docs 56、页面 15、CSS 4、发布包 45 文件/3.95MB、hardening 79、store `67/67`、`maxGap=16ms`、恢复回归 9、商品 schema 16、商品库启动门禁 8、规则缓存门禁 8、后台路由 28、导入事务 11、`sync-products` 自检、smoke 24。
- 提交 `d80a9ef`（tree `e2d2c02e91eeeebd0f4fcfe7fac3b396117e6aed`，parent `6240895`，8 files / +166 −24）已推送远端 `main`；CI `46954413749` 两 job success（verify 44s / Docker 14s），日志确认语法 81、docs 56、规则缓存门禁 8、后台路由 28。8788 已重启到该版本，PID `25992`，health `ok / leads 21 / leadsBytes 6796 / fsync on / 45MB`；首页 200 / 63,828B，`/api/recommend` 200 返回“迎宾服务机器人 ×2”。
- 边界：这仍不是内容哈希；同 `mtime + ctime + size` 的极端伪造仍可绕过。自定义规则的正则仍在请求线程同步执行，ReDoS（如嵌套量词）没有超时/隔离，本轮未处理（P2-24 已改为 worker + 500ms 超时）；`rulesError` 只进后台 API/规则页，`/api/health` 仍是 `ok:true`，运维不打开规则页就看不到。规则文件损坏时的策略是“回落内置 4 条”，不是让推荐 500；这是刻意保留首屏可用性的取舍。

- **P2-24（`088f37d`，自定义规则正则移入 worker + 500ms 超时）**：P2-23 只让坏规则可见，没有解决“语法合法但执行会灾难性回溯”的正则。`server/recommend.js` 原先在 HTTP 请求线程同步执行后台保存的 `RegExp.test()`；一条 `^(a+)+$` 对 30 个 `a` + `!` 就能把事件循环锁死，静态页、线索提交、健康检查一起停摆。规则来自后台/备份导入，属于“可配置但不可信复杂度”的输入。
- 修复：新增 `server/rule-worker.js`，在 `worker_threads` 里编译并匹配自定义规则；`server/recommend.js` 增加常驻 worker 管理：`RULE_TIMEOUT_MS=500`、pending 请求表、worker 代际判断、超时 `terminate()` 后回落内置 4 条规则。`testNeed()` 改为 async，后台 `/api/admin/rules/test` 改为 `await`；规则测试台在 `res.timeout` 时显示“正则超时，已回落内置规则”。推荐结果缓存 key 增加 `rulesVersion()`，否则 P2-23 的规则重载会被 10 分钟推荐缓存挡住；规则内容变化（同 mtime/size）也会让旧缓存 key 失效。
- 新增/扩展 `_tools/rules-gate.mjs` 至 12 项：首次自定义规则冷启动 42ms；同 mtime/size 替换后按新规则匹配；规则内容变化使公开推荐缓存失效（A→B）；损坏/非数组/缺 result/空 test 显式报错；`^(a+)+$` 在 30 个 `a` + `!` 上 516ms 超时，超时期间主线程 `maxGap=32ms`；公开 `/api/recommend` 路径首请求 504ms、同 key 二次 0ms；worker 终止后恢复自定义匹配。同步对照：同一正则对 28 个 `a` + `!` 在独立 Node 进程中 2s 内未返回，被 `Stop-Process` 强杀。CI 日志同项为 `elapsed=501ms / maxGap=21ms`、公开路径 `first=502ms / second=1ms`。
- `fulltest58.txt` exit 0：语法 82、docs 56、页面 15、CSS 4、发布包 45 文件/3.95MB、hardening 79、store `67/67`、`maxGap=17ms`、恢复回归 9、商品 schema 16、商品库启动门禁 8、规则缓存门禁 12、后台路由 28、导入事务 11、`sync-products` 自检、smoke 24。
- 提交 `088f37d`（tree `1fd07ec223ed0a4ec158902944c4e1ddb1d1cc3e`，parent `d80a9ef`，7 files / +210 −25）已推送远端 `main`；CI `46956454821` 两 job success（verify 38s / Docker 15s），日志确认语法 82、docs 56、规则门禁 12、后台路由 28。8788 已重启到该版本，PID `27156`，health `ok / leads 21 / leadsBytes 6796 / fsync on / 47MB`；首页 200 / 63,828B，`/api/recommend` 200 返回“迎宾服务机器人 ×2”。
- 边界：worker 隔离的是**执行**，不是编译/内存：`activeRules()` 仍在主线程 `new RegExp()`，规则文件过大/过多没有上限（P2-25 已补 256KB / 50 条 / 500 字符）；`RULE_TIMEOUT_MS=500` 是硬编码，未按机器/负载调优。超时后回落内置规则，结果可能从“自定义分类”变成“内置默认分类”，且该结果会按规则签名缓存；若超时是冷启动偶发，缓存会把降级结果留住（P2-27 已把降级结果缩短到 30 秒）。worker 冷启动实测 42ms；worker 常驻内存未单独计量。`rulesError`/`timeout` 仍只在后台规则页可见，`/api/health` 不单列。`testNeed()` 由同步改为异步，仅后台内部调用点已同步改完；没有跨进程/多机规则执行，也没有对正则做语义级安全证明，500ms 是时间边界而不是正确性证明。

- **P2-25（`b1f4320`，规则文件规模上限：256KB / 50 条 / 500 字符）**：P2-24 把正则执行移入 worker，但 `activeRules()` 仍在主线程先 `readFileSync`、`JSON.parse`、逐条 `new RegExp()`；规则文件没有大小/条数/单条长度上限。一个超大文件或超长正则会先在主线程解析/编译，worker 只能隔离执行，隔离不了这段成本。
- 修复：新增 `server/rule-limits.js`，统一定义 `MAX_RULES_BYTES=256KB`、`MAX_RULES=50`、`MAX_TEST_CHARS=500`；`server/recommend.js` 在读取前用 `stat.size` 拒绝超限文件，解析后先查条数、再逐条查 `test.length`，都通过才 `new RegExp()`；`server/admin.js` 的 `validateRules()` 增加条数、单条长度和序列化字节数检查，PUT 与导入共用。
- 测试：`_tools/rules-gate.mjs` 12→16，新增 501 字符 test、51 条规则、>256KB 文件均回落内置并带 `rulesError`，修复后恢复自定义；`_tools/admin-routes.mjs` 28→31，PUT 51 条 / 501 字符均 400，导入 5 条 × 12 字段 × 6000 个汉字（约 1.0MB UTF-8）400 `规则文件超过 256KB`，且 settings/rules 不落盘。PUT 的超大 body 在应用层之前已被 413 `limit=262144` 拒绝，说明后台 PUT 本身有 256KB body 上限（P2-28 已把规则 PUT 单独放宽到 320KB，其他路由仍 256KB）；导入 body 上限更大，所以序列化检查主要覆盖导入路径。
- 旧代码对照（worktree `088f37d` + 新门禁）：规则门禁 3 项红（超长 test、51 条均 `rulesError=null`；>256KB 文件报 JSON 解析错误而不是体积错误）；后台路由 5 项红（51 条 / 501 字符 PUT 均 200；约 1MB 导入 200 且 `settings/rules` 被写入），证明新门禁不是“测了但测不出旧行为”。
- `fulltest60.txt` exit 0：语法 83、docs 56、页面 15、CSS 4、发布包 45 文件/3.95MB、hardening 79、store `67/67`、`maxGap=21ms`、恢复回归 9、商品 schema 16、商品库启动门禁 8、规则缓存门禁 16、后台路由 31、导入事务 11、`sync-products` 自检、smoke 24。
- 提交 `b1f4320`（tree `29a59bedadaa56822ea8291e6e5347ed1d0af093`，parent `088f37d`，7 files / +88 −5）已推送远端 `main`；CI `46957947723` 两 job success（verify 35s / Docker 22s），日志确认语法 83、docs 56、规则门禁 16、后台路由 31，规则门禁 `elapsed=500ms / maxGap=21ms`，>256KB 运行时错误与导入 400 均出现。8788 已重启到该版本，PID `28204`，health `ok / leads 21 / leadsBytes 6796 / fsync on / 44–45MB`；首页 200 / 63,828B，`/api/recommend` 200 返回“酒店服务机器人 ×3”。
- 边界：上限是防失控的保护值，不是从真实业务分布统计出来的；50 条/500 字符/256KB 对当前 4 条内置规则足够宽，但若业务真的需要更多规则，只能改常量并重新走门禁。`activeRules()` 仍在主线程编译，500 字符上限把单次编译成本压到很小，但没有把编译移出主线程；超长 `result` 字段仍只受 256KB 总文件/后台 body 限制，没有单独长度限制。超限时仍是“回落内置 4 条 + 后台显示 rulesError”，不是让推荐 500；`/api/health` 仍不单列规则错误。

- **P2-26（`0c2da94`，规则 result 四字段运行时校验）**：P2-25 只限制了规则文件的体积/条数/单条 test 长度，`activeRules()` 对 `result` 仍只检查“truthy”。手工写一份 `{test:'alpha', result:{robot:{...}}}` 能通过运行时加载，worker 也会命中，`solutionFrom()` 返回的对象却没有 `scene/deploy/delivery`；公开 `/api/recommend` 的“四字段三语”契约被破坏，而 `rulesError` 仍为 `null`。后台保存/导入本来已有内联校验，但运行时没有共用同一套结构检查。
- 修复：新增 `server/rule-schema.js`，`resultError()` 校验 `robot/scene/deploy/delivery` 四个字段均为 `{zh,en,ja}` 非空字符串；`server/admin.js` 的 `validateRules()` 改用它，`server/recommend.js` 在 `test.length` 检查之后、`new RegExp()` 之前调用；不合法时抛 `rules.json 无效：第 N 条 result.scene ...`，记录 `rulesError` 并回落内置 4 条。
- 测试：`_tools/rules-gate.mjs` 16→17，新增手工规则 `result` 只有 `robot`，必须回落且 `rulesError` 含 `result.scene`；`_tools/admin-routes.mjs` 31→32，PUT 同类规则必须 400 `result.scene 必须是 {zh,en,ja} 三语文本`。旧代码 worktree `b1f4320` + 新规则门禁：1 项红，`robot=机器人A rulesError=null`，证明旧运行时确实把它当有效规则；旧后台本来就会拒绝该 PUT，所以后台新增测试是锁定既有行为，不是旧代码红项。
- `fulltest61.txt` exit 0：语法 84、docs 56、页面 15、CSS 4、发布包 45 文件/3.95MB、hardening 79、store `67/67`、`maxGap=25ms`、恢复回归 9、商品 schema 16、商品库启动门禁 8、规则缓存门禁 17、后台路由 32、导入事务 11、`sync-products` 自检、smoke 24。
- 提交 `0c2da94`（tree `8d5a7e1e2574924e12c392668e4fbaefed69cfea`，parent `b1f4320`，7 files / +47 −12）已推送远端 `main`；CI `46959070869` 两 job success（verify 50s / Docker 17s），日志确认语法 84、docs 56、规则门禁 17、后台路由 32，ReDoS 项 `elapsed=500ms / maxGap=22ms`。8788 已重启到该版本，PID `25524`，health `ok / leads 21 / leadsBytes 6796 / fsync on / 44–45MB`；首页 200 / 63,828B，`/api/recommend` 200 返回四字段完整（酒店服务机器人 ×3）。
- 边界：本轮只校验结构，不校验文案质量、语义、字段最大长度或未知多余字段；总文件仍受 256KB 限制，单条 result 可接近 256KB。`activeRules()` 仍在主线程编译正则；result 结构合法不代表规则一定匹配正确。后台旧内联校验已被共享 schema 替换，行为保持；`/api/health` 仍不单列规则错误。

- **P2-27（`cca4a51`，超时/worker 异常的降级结果只缓存 30 秒）**：P2-24 的降级结果会走 `cachePut()` 的统一 10 分钟 TTL。自定义规则一旦因冷启动或瞬时 worker 异常超时，`/api/recommend` 会把“内置 4 条兜底”缓存 10 分钟；即使 worker 早已恢复，同 need 的请求也继续命中降级结果。这是 P2-24 已标注但未处理的边界。
- 修复：`isolatedRulesSolution()` 返回 `{ out, degraded }`，worker 超时/异常时 `degraded=true`；`handleRecommend()` 用 `DEGRADED_CACHE_TTL=30s` 写入，正常规则结果和 LLM 结果仍用 10 分钟；`cachePut(key,val,ttl)` 接受显式 TTL。规则文件签名变化仍换 key，不受 30 秒 TTL 影响。
- 测试：`_tools/rules-gate.mjs` 17→18。ReDoS 首次 506ms 超时；同 key 二次 1ms 命中缓存；把 `Date.now` 前移 31 秒后第三次重新探测 507ms，证明降级缓存已过期。旧代码 worktree `0c2da94` + 新门禁：该 31 秒项 1ms，1 项红。
- `fulltest62.txt` exit 0：语法 84、docs 56、页面 15、CSS 4、发布包 45 文件/3.95MB、hardening 79、store `67/67`、`maxGap=23ms`、恢复回归 9、商品 schema 16、商品库启动门禁 8、规则缓存门禁 18、后台路由 32、导入事务 11、`sync-products` 自检、smoke 24。
- 提交 `cca4a51`（tree `d1dc552c141818de584b4a20e440bc382a6488fc`，parent `0c2da94`，4 files / +32 −10）已推送远端 `main`；CI `46959952698` 两 job success（verify 42s / Docker 21s），日志确认语法 84、规则门禁 18、后台路由 32，`after31s=502ms`、同 key 二次 0ms。8788 已重启到该版本，PID `31384`，health `ok / leads 21 / leadsBytes 6796 / fsync on / 44–45MB`；首页 200 / 63,828B，`/api/recommend` 200 返回“酒店服务机器人 ×3”。
- 边界：30 秒是硬编码折中，不是自适应退避；如果规则永久灾难性回溯，每 30 秒仍会有一次 500ms 超时探测，而不是指数退避。降级标记只覆盖 worker 超时/异常，不覆盖“规则文件无效后回落内置”的场景；`rulesError` 本身仍按文件签名换 key。没有缓存命中率/降级计数指标，`/api/health` 仍不单列；30 秒 TTL 只影响同 need+lang+商品/规则签名的推荐缓存。

- **P2-28（`fa52d57`，规则 PUT 的 HTTP body 上限与 256KB 文件上限对齐）**：P2-25 允许 `rules.json` 最大 256KB，但后台 `PUT /api/admin/rules` 仍用 `readBody()` 默认的 256KB body 上限，且 body 还要包一层 `{"rules":[...]}`。当时构造了一个 compact 262,140B 的数组（把 compact 当成文件字节），请求体 262,150B，会先被 413 拦掉；但 P2-29 复核发现它 pretty 落盘是 272,291B，运行时仍会按 256KB 拒绝，所以它并不是“运行时合法”的文件。P2-28 的 320KB body 余量仍然保留，用于覆盖包装与排版空白；测试对象在 P2-29 已纠正。
- 修复：`server/admin.js` 新增 `RULE_BODY_MAX_BYTES = RULE_LIMITS.MAX_RULES_BYTES + 64 * 1024`（320KB），仅规则 PUT 调用 `readBody(req,res,RULE_BODY_MAX_BYTES)`；其他后台路由仍用默认 256KB，导入仍用 `ADMIN_IMPORT_MAX_BYTES`。文件本身的 256KB 校验仍由 `validateRules()` 执行，没有放宽规则文件上限。
- 测试：`_tools/admin-routes.mjs` 32→33，构造 50 条规则，compact `rulesBytes=262140`、`bodyBytes=262150`；新代码 PUT 200 / count 50，旧代码 worktree `cca4a51` + 新门禁返回 413，1 项红。该测试只证明了 body 上限差异，没有证明文件在运行时合法；P2-29 已把“文件字节”改为 pretty 落盘字节并重写测试。
- `fulltest63.txt` exit 0：语法 84、docs 56、页面 15、CSS 4、发布包 45 文件/3.95MB、hardening 79、store `67/67`、`maxGap=23ms`、恢复回归 9、商品 schema 16、商品库启动门禁 8、规则缓存门禁 18、后台路由 33、导入事务 11、`sync-products` 自检、smoke 24。
- 提交 `fa52d57`（tree `213000e0536efdd7964206016757fac44983a782`，parent `cca4a51`，4 files / +28 −4）已推送远端 `main`；CI `46961312734` 第 1 次 attempt 在 `admin-browser` 报“Chrome DevTools 未就绪”失败，`rerun-failed-jobs` 后第 2 次 attempt 两 job success（verify 44s / Docker 17s），日志确认语法 84、规则门禁 18、后台路由 33、`rulesBytes=262140 bodyBytes=262150`、HTTP 200、smoke 24。8788 已重启到该版本，PID `24532`，health `ok / leads 21 / leadsBytes 6796 / fsync on / 45MB`；首页 200 / 63,828B，`/api/recommend` 200 返回四字段完整。
- 边界：320KB 是“256KB 文件 + 64KB JSON 包装余量”的工程值，不是从 50 条规则最大 `result` 反推的严格上界，也没有做成配置项；其他后台 PUT 仍是 256KB。P2-25 的 50 条/500 字符/256KB 仍允许单条 `result` 接近总文件上限，文案长度/语义仍不校验；`activeRules()` 仍在主线程编译正则。CI 第 1 次失败说明浏览器门禁在 runner 上存在启动竞态，重跑可过，但没有消除该竞态本身。

- **P2-29（`5f7d64d`，规则校验改量 pretty 落盘字节）**：P2-25/P2-28 的 `validateRules()` 用 `JSON.stringify(rules)` 的 compact 字节判断 256KB，而 `store.writeJson()` 实际落盘是 `JSON.stringify(obj, null, 2)`。两者对同一组 50 条规则可差约 10KB：compact 262,140B 的数组 pretty 是 272,291B。后台 PUT 返回 200 并写出 272,291B 文件，运行时 `activeRules()` 的 `stat.size > 256KB` 会拒绝它并回落内置 4 条；P2-28 的“接近上限合法文件”测试正是这个假阳性，它没有检查落盘文件大小。导入 stage 也一直是 pretty，但共用同一个 compact 校验。
- 修复：新增 `server/json-util.js`，把 `jsonText()`（两空格 pretty）和 `jsonBytes()` 变成唯一实现；`store.writeJson()`、`import-tx` 的 stage、`admin.validateRules()` 全部走它。P2-28 的 `RULE_BODY_MAX_BYTES=320KB` 保留，但注释明确这是 body 包装/排版余量；规则文件的 256KB 上限现在按运行时实际读取的 pretty 字节计算。
- 测试：`_tools/admin-routes.mjs` 33→34。合法用例构造 pretty 260,000B 的 50 条规则，HTTP body 用空白补到 262,145B：PUT 200、`fileBytes=260000`；超限用例 compact 262,140B / pretty 272,291B：PUT 400 `规则文件超过 256KB`，且上一份 260,000B 文件未被覆盖。旧代码 worktree `fa52d57` + 新门禁：超限用例 HTTP 200 且写出 `fileBytes=272291`，1 项红。
- `fulltest64.txt` exit 0：语法 85、docs 56、页面 15、CSS 4、发布包 45 文件/3.95MB、hardening 79、store `67/67`、`maxGap=21ms`、恢复回归 9、商品 schema 16、商品库启动门禁 8、规则缓存门禁 18、后台路由 34、导入事务 11、`sync-products` 自检、smoke 24；`store.js` 539 行、导出 36 个名字。
- 提交 `5f7d64d`（tree `d5064688cb7f4e8eda45442566d331d880afb307`，parent `fa52d57`，7 files / +80 −29）已推送远端 `main`；CI `46963339434` 第 1 次 attempt 两 job success（verify 45s / Docker 17s），日志确认语法 85、规则门禁 18、后台路由 34、`prettyBytes=260000 bodyBytes=262145 fileBytes=260000`、`compactBytes=262140 prettyBytes=272291` 被 400 拒绝。8788 已重启到该版本，PID `28736`，health `ok / leads 21 / leadsBytes 6796 / fsync on / 45–46MB`；首页 200 / 63,828B，`/api/recommend` 200 返回四字段完整。
- 边界：本次只把规则路径的“校验字节=落盘字节”对齐；`settings.json` / `products.json` 仍没有独立大小/条数/字段长度上限，后台 PUT 256KB、导入 128MB、运行时整文件读取并存，是下一处未修的同类边界（`settings.json` 已由 P2-30 补上）。`jsonBytes()` 已导出但没有调用方，后续可删或用于其他配置文件。`store.js` 通过把序列化器移入 `json-util` 保持 539 行，避免 `store-module-gate` 的 540 行上限被突破。

- **P2-30（`947a34f`，settings.json 的 256KB 读写上限）**：`settings.json` 是“通用扩展位”，但没有独立大小上限：后台 PUT 默认 body 256KB，导入路径允许 128MB，`GET /api/settings` 和后台 GET/导出都直接 `store.readJson()` 整份读取。一个经导入写入的大 settings 文件会让每次公开 GET 都在主线程同步读/解析并返回整份 JSON；文件损坏/类型不对时 `readJson` 还会静默回落 `{}`，后台看不到配置已坏。
- 修复：新增 `server/settings.js`，定义 `MAX_SETTINGS_BYTES=256KB`（按 pretty 落盘字节）、`BODY_MAX_BYTES=320KB`、`read()`/`validate()`/`save()`；`read()` 先 `stat.size`，再解析/校验，超限/损坏/类型错误分别抛 `SETTINGS_TOO_LARGE` / `SETTINGS_BAD_JSON` / `SETTINGS_INVALID`。后台 PUT 改用 320KB body + `settings.save()`；导入在写盘前调 `settings.validate()`；后台 GET 和导出改走 `settings.read()`，失败返回 500；公开 `GET /api/settings` 失败返回 500，不再静默返回 `{}`。
- 测试：`_tools/admin-routes.mjs` 34→38。合法用例：pretty 261,092B、body 补空白到 262,145B，PUT 200、`fileBytes=261092`；超限用例 compact 254,191B / pretty 263,392B，PUT 400、文件保持 261,092B；导入同一超限对象 400 且不落盘；手工写入 263,392B 文件后公开 GET 返回 500。旧代码 worktree `5f7d64d` + 新门禁 4 项红：合法 body 413、超限 PUT 200 写 263,392B、导入 200 写 263,392B、公开 GET 200 返回整份超大 settings。
- `fulltest65.txt` exit 0：语法 86、docs 56、页面 15、CSS 4、发布包 45 文件/3.95MB、hardening 79、store `67/67`、`maxGap=18ms`、恢复回归 9、商品 schema 16、商品库启动门禁 8、规则缓存门禁 18、后台路由 38、导入事务 11、`sync-products` 自检、smoke 24。
- 提交 `947a34f`（tree `fec0728e1b548550a05884bb23c04c2c0b6b04c8`，parent `5f7d64d`，6 files / +128 −13）已推送远端 `main`；CI `46964618523` 第 1 次 attempt 两 job success（verify 36s / Docker 26s），日志确认语法 86、后台路由 38、`settings prettyBytes=261092 bodyBytes=262145 fileBytes=261092`、超限 PUT/导入 400、公开 GET 500。8788 已重启到该版本，PID `24280`，health `ok / leads 21 / leadsBytes 6796 / fsync on / 45–46MB`；首页 200 / 63,828B，`/api/settings` 200 返回 `trust` + `ai`，`/api/recommend` 200 返回四字段完整。
- 边界：256KB 是防失控的工程值，不是业务统计；`GET /api/settings` 从“坏文件回落 `{}`”改成 500，属于有意的行为变更，依赖它永远 200 的外部消费方需要处理；后台导出在 settings 无效时会整体 500，而不是导出一份坏配置。`products.json` 仍没有大小/条数/文本长度上限，是下一处同类边界。`settings.js` 只覆盖 settings，不改变 rules 的 320KB body 逻辑。

- **P2-31（`c544577`，products.json 的 4MB / 1000 条 / 单字段长度上限）**：`products.json` 是导入、同步工具和手工放置共用的商品库，但此前只有字段完整性校验，没有大小/条数/文本长度上限。`server/products.js` 的 `readCatalog()` 直接 `readFileSync` + `JSON.parse` 整份读取；后台导入允许 128MB body；`_tools/sync-products.mjs` 写 pretty 文件也没有字节上限；后台导出还直接 `store.readJson('products.json', null)`，超大文件会整份进入导出包。一个误同步或手工放置的超大商品库会让每次商品库重载/推荐/导出都在主线程整份读入，且 `buildContext()` 会遍历全库。
- 修复：`server/product-schema.js` 成为唯一上限来源，定义 `MAX_PRODUCTS_BYTES=4MB`（按 pretty 落盘字节）、`MAX_PRODUCTS=1000`、`MAX_ID_CHARS=128`、`MAX_NAME_CHARS=200`、`MAX_SCENARIOS=50`、`MAX_TEXT_CHARS=2000`、`MAX_QTY_CHARS=100`；`validateProducts()` 先查条数、再查 pretty 字节，然后逐项查 id/name/scenarios/qty/scene/deploy/delivery 长度。后台导入、`sync-products` 的 `validateCatalog()` 共用这份校验。`server/products.js` 的 `readCatalog()` 在读文件前先 `stat.size`，超过 4MB 抛 `PRODUCTS_TOO_LARGE`，不把文件读进内存；后台导出改走 `products.readCatalog()`，超限/损坏返回 500。
- 测试：`_tools/product-schema-regress.mjs` 16→23（1001 条、id 129、name 201、scenarios 51、单条 scenario 2001、qty 101、约 4.4MB pretty 库均拒绝）；`_tools/products-gate.mjs` 8→9（4MB+1 原始文件：静态页 200、推荐 500、日志含 `products.json 超过 4MB`）；`_tools/admin-routes.mjs` 38→43（导入 1001 条 400 且不落盘、导入 140 个重商品约 4.4MB 400 且不落盘、导出 4MB+1 文件 500）；`sync-products --self-test` 增加超条数/超长字段断言。
- 旧代码对照（worktree `947a34f` + 新门禁）：商品 schema 7 项红；商品库启动门禁 1 项红（4MB 文件仍按 JSON 损坏路径返回 500，日志没有体积错误）；后台路由 5 项红（1001 条与约 4.4MB 导入均 200 并落盘、导出 4MB 文件 200）。证明门禁测得出旧行为，不是只测新代码。
- `fulltest66.txt` exit 0：语法 86、docs 56、页面 15、CSS 4、发布包 45 文件/3.95MB、hardening 79、store `67/67`、`maxGap=21ms`、恢复回归 9、商品 schema 23、商品库启动门禁 9、规则缓存门禁 18、后台路由 43、导入事务 11、`sync-products` 自检、smoke 24。
- 提交 `c544577`（tree `5dbeafb47b37008d1f435dd7bbd070bbc6c4f91a`，parent `947a34f`，9 files / +130 −14）已推送远端 `main`；CI `46966032933` 两 job success（verify 45s / Docker 14s），日志确认商品 schema 23、商品库启动门禁 9、后台路由 43、导入/导出 `4MB`/`1000` 拒绝均出现。8788 已重启到该版本，PID `16548`，health `ok / leads 21 / leadsBytes 6796 / fsync on / 44MB`；首页 200 / 63,828B，`/api/settings` 200（`settings.trust` + `settings.ai`），`/api/recommend` 200 返回四字段完整（酒店服务机器人 ×3）。
- 边界：4MB/1000/200/2000 是防失控的工程上限，不是从真实小程序商品分布统计出来的；真实商品源字段映射和真实网络同步仍未跑。`readCatalog()` 仍是同步整文件读取 + `JSON.parse`，4MB 上限只限制峰值，不是流式解析；`buildContext()` 仍遍历全库，商品数接近 1000 时单次推荐的知识注入成本未单独压测。4MB 文件上限与导入 128MB body 上限不是同一个量级：导入请求可以带 128MB，但其中 `products` 超过 4MB 会在写盘前 400，这是有意的。后台导出在商品库损坏/超限时整体 500，依赖导出永远 200 的调用方需要处理。

- **P2-32（`1aaebbb`，规则 result 单字段 2000 字符上限）**：P2-26 只校验 `result` 四字段三语非空，P2-25/P2-29 只限制整个 `rules.json` 256KB；单条 `robot/scene/deploy/delivery` 的某个语言字段仍可接近 256KB。后台保存、备份导入、手工放置和运行时读取都共用 `rule-schema.resultError()`，但该函数没有长度检查，所以一个 200KB 的 `robot.zh` 能通过全部校验，直接进入公开推荐响应和后台测试台。
- 修复：`server/rule-limits.js` 新增 `MAX_RESULT_TEXT_CHARS=2000`；`server/rule-schema.js` 在非空检查之后逐字段检查 12 个 `result.<field>.<lang>` 的长度，超过返回 `result.robot.zh 超过 2000 字符`。后台 `validateRules()`、导入、运行时 `activeRules()`、`testNeed()` 继续共用同一函数；总 256KB、50 条、单条 test 500 字符的上限不变。
- 测试：`_tools/rules-gate.mjs` 18→19，新增 2001 字符 `result.robot.zh` 必须回落内置并带 `rulesError`；`_tools/admin-routes.mjs` 43→44，新增同类 PUT 400。P2-29 的“pretty 260000B 合法 / compact 262140B 但 pretty 272291B 超限”夹具同步改为把填充分散到 600 个 result 文本槽（每槽约 501/522 字符），否则旧夹具会先把 `robot.zh` 拉成 60KB，被 P2-32 的长度上限提前拦下，无法再证明 256KB 字节口径。
- 旧代码对照（worktree `c544577` + 新门禁）：规则门禁 1 项红（`robot=机…` 2001 字符，`rulesError=null`）；后台路由 1 项红（HTTP 200 `{"ok":true,"count":1}`）。证明旧运行时确实接受超长 result。
- `fulltest67.txt` exit 0：语法 86、docs 56、页面 15、CSS 4、发布包 45 文件/3.95MB、hardening 79、store `67/67`、`maxGap=20ms`、恢复回归 9、商品 schema 23、商品库启动门禁 9、规则缓存门禁 19、后台路由 44、导入事务 11、`sync-products` 自检、smoke 24。
- 提交 `1aaebbb`（tree `dc423afe226c0e7662cc1306b5cdfafe796b76a5`，parent `c544577`，6 files / +57 −18）已推送远端 `main`；CI `46967218299` 两 job success（verify 43s / Docker 19s），日志确认规则门禁 19、后台路由 44、result 2000 字符拒绝出现。8788 已重启到该版本，PID `26628`，health `ok / leads 21 / leadsBytes 6796 / fsync on / 44MB`；首页 200 / 63,828B，`/api/settings` 200，`/api/recommend` 200 返回四字段完整（酒店服务机器人 ×3）。
- 边界：2000 字符是展示/防失控的工程值，不是从真实规则文案统计出来的；它只限制单字段长度，不校验文案质量、语义、URL 合法性或三语一致性。总文件 256KB 仍是最终约束，12 个 2000 字符字段的理论总量远大于 256KB，实际仍由文件上限兜底。错误只报第一个超限字段；`activeRules()` 此时仍在主线程 `new RegExp()`，这是 P2-33 的起点。后台/运行时对超长 result 的策略仍是“回落内置 4 条 + 后台显示 rulesError”，不是让推荐 500。

- **P2-33（`9c5dc79`，运行时正则编译移入 worker，主线程不再编译）**：P2-24 把正则**执行**移入 `worker_threads`，P2-25 又把单条 `test` 压到 500 字符，但 `server/recommend.js` 的 `activeRules()` 在每次规则文件重载时仍于主线程执行 `new RegExp(r.test, 'i')`。规则文件来自后台保存、备份导入或手工放置；一个语法合法但编译成本高的正则（超长分支、巨量字符类）仍会在主线程解析/编译，worker 只能隔离执行后的回溯，隔离不了这段编译。后台规则 PUT/导入的 `validateRules()` 也仍在主线程编译，但本轮先处理公开推荐路径。
- 修复：`activeRules()` 的缓存项从 `{test: RegExp, result}` 改为 `{test: 源串, result}`，主线程只做结构/长度校验，不再 `new RegExp()`；`runRulesInWorker(need, rules, sig)` 把原始 `test` 字符串发给 worker，pending 记录当前规则签名。`server/rule-worker.js` 把 `rules.map(new RegExp)` 单独包进 `try/catch`，失败回 `{ok:false, compile:true, error}`；主线程消息处理器在 `!msg.ok && msg.compile` 时调用 `markRuleCompileError(p.sig, msg.error)`，只有缓存签名仍匹配才把 `rulesCache` 改成 `{rules:null, error:'rules.json 无效：...'}`，避免旧 worker 的错误覆盖新规则。`testNeed()` 的 `custom` 改为 `!!rules && !rulesCache.error`，编译失败后不再显示“自定义规则已生效”。
- 测试：`_tools/rules-gate.mjs` 19→21。新增“非法正则由 worker 编译报错并显式回落”：手工写 `test:'('`，第一次 `testNeed()` 返回内置结果，`rulesError` 含 `Invalid regular expression`；新增“自定义正则不在主线程编译”：临时替换 `global.RegExp`，对探针 pattern `probe` 抛错，再写一条 `test:'probe'` 的规则并调用 `testNeed()`；新代码由 worker 编译并命中 `机器人P`、`custom=true`、`rulesError=null`。旧代码 worktree `1aaebbb` + 新门禁 1 项红：`custom=false robot=定制机器人（按需配置） rulesError="rules.json 无效：main thread compile"`，证明探针能测出主线程编译。`admin-routes` 44 项复跑通过，规则 PUT/test 未受缓存结构变化影响。
- `fulltest68.txt` exit 0：语法 86、docs 56、页面 15、CSS 4、发布包 45 文件/3.95MB、hardening 79、store `67/67`、`maxGap=24ms`、恢复回归 9、商品 schema 23、商品库启动门禁 9、规则缓存门禁 21、后台路由 44、导入事务 11、`sync-products` 自检、smoke 24；ReDoS 项 `elapsed=504ms / maxGap=32ms`，仍由 worker 超时隔离。
- 提交 `9c5dc79`（tree `95d65f1ec9892894feb413c999f79a0d7ee0f827`，parent `1aaebbb`，5 files / +53 −11）已推送远端 `main`；CI `46968525304` 两 job success（verify 45s / Docker 18s），日志确认 `✅ 规则缓存门禁通过（21 项）`、`✓ 自定义正则不在主线程编译 custom=true robot=机器人P rulesError=null`、后台路由 44。8788 已重启到该版本，PID `31536`，health `ok / leads 21 / leadsBytes 6796 / fsync on / 44MB`；首页 200 / 63,828B，`/api/settings` 200（`settings.trust` + `settings.ai`），`/api/recommend` 200 返回四字段完整（酒店服务机器人 ×3）。
- 边界：后台 `server/admin.js` 的 `validateRules()` 仍用主线程 `new RegExp(r.test,'i')` 做保存/导入语法校验，本轮只移走运行时 `activeRules()` 的编译；后台保存非法正则仍会先被主线程编译拦下，但这条路径是低频管理操作，且 500 字符/256KB 上限仍在。手工放入非法正则时，`activeRules()` 在第一次 worker 编译失败前仍会返回原始规则；`status()` 在首次执行前可能显示 `custom=true`、`rulesError=null`，首次 `testNeed()`/推荐请求后才会标记错误。`markRuleCompileError` 只对当前签名生效；规则文件在 worker 返回前被替换时不会误覆盖新缓存。worker 每次请求仍重新编译全部规则，没有按签名缓存编译结果；`admin.js` 571 行、`admin-ui/app.js` 639 行仍是单文件。本轮没有做正则语义级安全证明，500ms 仍是时间边界而不是正确性证明。

- **P2-34（`84f1e8f`，后台规则编译移出主线程 + worker 按签名复用编译）**：P2-33 只移走了公开推荐路径 `activeRules()` 的编译；后台 `server/admin.js` 的 `validateRules()` 仍在主线程 `new RegExp(r.test,'i')` 做保存/导入语法校验。规则来自后台请求或备份导入，长度虽被 500 字符限制，但语法合法、编译成本高的正则仍会在管理线程解析；同时推荐 worker 每次请求都对全部规则重新 `new RegExp()`，没有复用同一份文件的编译结果。
- 修复：`server/admin.js` 拆成同步 `validateRulesShape()`（类型/条数/pretty 字节/test 长度/result 结构）和异步 `validateRules()`；后者把正则语法检查交给 `recommend.compileRules()`，导入与规则 PUT 都改为 `await validateRules()`，主线程不再 `new RegExp`。`server/recommend.js` 新增 `compileRulesInWorker()`：一次性 worker、`op:'validate'`、500ms 超时、`{ok,index,error}` 返回；`runRulesInWorker()` 把 `sig` 一并发送。`server/rule-worker.js` 增加 `op:'validate'` 的只编译校验（返回第一个失败下标），并缓存同一 `sig` 的编译结果，匹配响应带 `cached` 标志。
- 测试：`_tools/rules-gate.mjs` 21→25。新增“后台规则校验源码不在主线程编译正则”（`admin.js` 不含 `new RegExp`）、“后台规则编译 worker 接受合法正则”、“后台规则编译 worker 拒绝非法正则（index=0）”、“worker 同签名复用编译结果（first.cached=false / second.cached=true）”。`_tools/admin-routes.mjs` 44→45，新增非法正则 PUT 必须 400 且不落盘。
- 旧代码对照（worktree `9c5dc79` + 新门禁）：规则门禁 4 项红——`admin.js new RegExp=true`、`recommend.compileRules` 不存在导致合法/非法编译两项空、worker 无 `cached` 字段；证明门禁能区分旧实现。后台路由新增的非法正则项旧代码也返回 400，是行为锁定，不是旧代码红项。
- `fulltest69.txt` exit 0：语法 86、docs 56、页面 15、CSS 4、发布包 45 文件/3.95MB、hardening 79、store `67/67`、`maxGap=21ms`、恢复回归 9、商品 schema 23、商品库启动门禁 9、规则缓存门禁 25、后台路由 45、导入事务 11、`sync-products` 自检、smoke 24；ReDoS 项 `elapsed=507ms / maxGap=34ms`，仍由 worker 超时隔离。
- 提交 `84f1e8f`（tree `ed68cd1bf2faa57498e72f0b2abe2a1309cdbe71`，parent `9c5dc79`，7 files / +168 −18）已推送远端 `main`；CI `46969993912` 两 job success（verify 39s / Docker 27s），日志确认 `规则缓存门禁通过（25 项）`、`后台规则编译 worker 接受合法正则`、`worker 同签名复用编译结果 first.cached=false second.cached=true`、`后台路由回归通过（45 项）`。8788 已重启到该版本，PID `28220`，health `ok / leads 21 / leadsBytes 6796 / fsync on / 44MB`；首页 200 / 63,828B，`/api/settings` 200（`settings.trust` + `settings.ai`），`/api/recommend` 200 返回四字段完整（酒店服务机器人 ×3）。
- 边界：后台保存/导入每次校验仍启动一次性 worker，低频管理操作可接受，但没有复用进程池；`validateRulesShape()` 的 JSON 序列化/pretty 字节计算/字段长度检查仍在主线程，移动的只是正则编译。worker 编译缓存只保留最后一个 sig，没有 LRU 或多版本；缓存键仍依赖 `mtime+ctime+size`，与 P2-23 的文件签名同一局限。`admin.js` 583 行、`admin-ui/app.js` 639 行仍是单文件；`rules-gate` 的“后台规则校验源码”是结构断言，真正的运行时路径由 admin-routes 非法正则 400 锁定。500ms 仍是超时边界，不是编译复杂度证明；本轮未对真实后台保存 50 条超长正则做压测。

- **P2-35（`3cb0e25`，后台控制台按 tab 拆分 + 多脚本装载门禁）**：P2-11c 已把后台 UI 从内联模板拆成 `admin-ui/app.js`，但 639 行仍把看板、线索、方案、规则、日志、配置六个 tab 和共享工具放在一个文件；`admin-ui.js` 的 `page()` 只接受一个脚本 URL，`UI_ASSETS` 只登记 `app.js/login.js/app.css`，`admin-ui-gate` 也只检查三个资源。结果是任一 tab 的改动都要改整包，单文件语法错误会让整个控制台白屏，门禁也无法区分“脚本还在”与“tab 边界还在”。
- 修复：拆成 `app-core.js`（`toast/api/esc`）、`app-dash.js`、`app-leads.js`、`app-solutions.js`、`app-rules.js`、`app-logs.js`、`app-settings.js` 和 15 行入口 `app.js`；入口只保留 `TITLES`、tab 切换、退出登录和首屏 `renderDash()`。`server/admin-ui.js` 的 `page()` 改为接受脚本数组，按 core→dash→leads→solutions→rules→logs→settings→entry 顺序为每个脚本加同一 nonce；`server/admin.js` 的 `UI_ASSETS` 为 7 个新脚本全部登记 `auth: true`，未登录一律 401。
- 测试：`_tools/admin-ui-gate.mjs` 17→40 项，新增“控制台按 tab 装载全部客户端脚本”“入口不超过 120 行”、10 个资源存在且由 admin.js 提供、8 个控制台脚本逐个标记 `auth:true`；`_tools/admin-browser.mjs` 新增第 5 段，依次点击 dash/solutions/rules/logs/settings/leads，断言每个 section 可见、文本长度 >20、标题正确，最后断言全过程零 JS 异常；`_tools/admin-gate.mjs` 的登录后 `app.js` 断言从 `length>1000` 改为包含 `renderDash()` 且 `length>300`，因为入口已从 47KB 降到 992B。
- 旧代码对照（worktree `84f1e8f` + 新 `admin-ui-gate`）：23 项红——7 个 `app-*.js` 缺失、页面未引用 8 个脚本、入口 639 行超 120、`admin.js` 缺 7 个资源条目、7 个资源未标记 `auth:true`。证明门禁测的是“tab 拆分后的结构”，不是只测新代码存在。
- `fulltest70.txt` exit 0：语法 93、docs 56、后台 UI 结构 40、真实 Chrome 六 tab 切换无异常、后台路由 45、后台口令边界、hardening 79、store `67/67`、`maxGap=24ms`、恢复回归 9、商品 schema 23、商品库启动门禁 9、规则缓存门禁 25、导入事务 11、smoke 24；ReDoS `elapsed=505ms / maxGap=32ms`。
- 提交 `3cb0e25`（tree `1305511bf1e21daae6f8da24df162b87e30aecb4`，parent `84f1e8f`，15 files / +687 −636）已推送远端 `main`；CI `46971882384` 两 job success（verify 51s / Docker 19s），日志确认 `后台 UI 结构门禁通过：HTML 骨架 81 行，CSS/客户端脚本 10 个文件独立提供`、六个 tab 的 `可切换并渲染` 全绿、`全部 tab 切换后无 JS 异常`、后台路由 45、smoke 24。8788 已重启到该版本，PID `26064`，health `ok / leads 21 / leadsBytes 6796 / fsync on / 46MB`；首页 200 / 63,828B，`/admin/login` 200 / 840B，`/admin/app.css` 200 / 2,105B，8 个控制台脚本未登录均 401，`/api/recommend` 200 返回四字段完整（酒店服务机器人 ×3）。
- 边界：拆分只建立文件边界，仍用全局函数而非 ES module，脚本按顺序阻塞加载；页面一次加载 8 个脚本，没有按 tab 懒加载，`uiAssetCache` 按文件缓存但无内容 hash/版本号；`app-settings.js` 178 行、`app-rules.js` 161 行仍是较大的单 tab 文件；P2-35 当时 `admin.js` 仍有 590 行，路由域未拆（P2-36 已处理）。真实 Chrome 回归只覆盖 Chromium，Firefox/Safari 未测；CSP 的 `script-src-attr 'unsafe-inline'` 仍在，因为表格内的 inline `onclick` 没有改完。拆分不减少总行数（633 对 639），收益是可测边界和单 tab 变更隔离，不是代码变少。

- **P2-36（`719c0db`，后台入口按线索/数据/配置域拆分）**：P2-35 只拆了后台控制台，`server/admin.js` 仍是 590 行：登录、看板汇总、CSV、线索列表/更新/删除、全量导出、导入恢复、方案、规则、settings、改密、日志、登出都在同一 `module.exports` 里。共享 helper（`send`/`html`/`serveUiAsset`/`loginGate`/`validateRules`/`readBody`/`sameOrigin`）也全部内联；任一域的改动都要改入口文件，结构门禁只能看 UI 资源，测不出路由域边界。
- 修复：`server/admin.js` 降到 90 行，只保留 UI 资源、登录、会话门和三个域的按序分发；新增 `admin-shared.js`（172 行，公共响应/UI 资源/登录桶/规则校验/body/同源）、`admin-leads.js`（192 行，summary/CSV/列表/更新/删除）、`admin-data.js`（116 行，export/import）、`admin-config.js`（103 行，solutions/rules/settings/password/logs/logout）。域 handler 返回 `true` 表示已处理（`send()` 也返回 `true`），`readBody` 写响应后返回 `true`，避免分发链里继续发 404 造成双响应。
- 测试：新增 `_tools/admin-route-gate.mjs` 29 项：入口 ≤240 行、shared/leads/data/config 存在且各有行数上限、入口引入并分发三个域、入口不再内联 13 条已拆路径、各域只包含本域路径、shared 收敛公共函数且不含 `/api/admin` 路由。`admin-ui-gate` 的 UI 资源/`auth:true`/`http.send` 断言从 `admin.js` 改读 `admin-shared.js`；`http-gate` 的共享 body 断言也改读公共层，这是拆分后的等价断言，不是放宽。
- 旧代码对照（worktree `3cb0e25` + 新 `admin-route-gate`）：23 项红——入口 591 行超 240、4 个域模块缺失、入口未引入/未分发、13 条路径仍内联、各域路径缺失、公共层为空。证明门禁测得出旧单文件，不是只测新代码存在。
- `fulltest71.txt` exit 0：语法 98、UI 结构 40、路由域 29、docs 57、后台浏览器六 tab、后台路由 45、后台口令边界、hardening 79、store `67/67`、`maxGap=17ms`、恢复回归 9、商品 schema 23、商品库启动门禁 9、规则缓存门禁 25、导入事务 11、smoke 24；ReDoS `elapsed=501ms / maxGap=32ms`。
- 提交 `719c0db`（tree `115a7c45f928866a85552724386a86f093bdfc38`，parent `3cb0e25`，12 files / +693 −524）已推送远端 `main`；CI `47033260924` 两 job success（verify 41s / Docker 15s），日志确认 `后台路由域结构门禁通过：入口 90 行；共享 172 行；线索 192 行；数据 116 行；配置 103 行`、语法 98、HTTP 层门禁、后台浏览器、后台路由 45、smoke 24。8788 已重启到该版本，PID `25128`，health `ok / leads 21 / leadsBytes 6796 / fsync on / 44MB`；首页 200 / 63,828B，`/admin/login` 200 / 840B，`/api/admin/summary` 与 `/admin/app.js` 未登录均 401，`/api/recommend` 200 返回四字段完整（酒店服务机器人 ×3）。
- 边界：这是文件/调用边界，不是服务边界；四个模块仍直接 `require` store/settings/content/products，没有依赖注入或独立进程，导入/导出仍与 HTTP 进程同内存。`admin-shared.js` 172 行仍包含 UI 资源表、登录桶和规则校验三类职责，后续可再拆；`admin.js` 还保留登录和会话门，不能算“零路由”。总服务端根目录行数从 4,040 增到 4,118（+78），拆分带来边界和门禁，不减少代码量；`send()` 返回 `true` 是新分发协议，未来新增域必须遵守，否则会走到 404。真实云主机/NAS/掉电恢复、Firefox/Safari 仍未验证。

- **P2-37（`582c6ec`，后台内联事件清零 + CSP script-src-attr 收口）**：P2-36 后台路由拆分后，客户端仍在 `app-leads.js` 生成 `onclick`/`onchange` 属性，`app-solutions.js` 还留 `href="javascript:void(0)"`；`security.js` 因此长期保留 `script-src-attr 'unsafe-inline'`。这意味着 nonce 只保护 `<script>` 块，属性处理器仍是可执行面；任何把未转义值拼进 `onclick` 的路径都不会被 CSP 兜底，也无法证明后台是 nonce-only 的脚本策略。
- 修复：线索表把状态、删除、分页、备注全部改成 `data-lead-status` / `data-lead-del` / `data-lead-page` / `data-lead-note`，在 `#tab-leads` 容器上安装一次 `click` 和 `change` 委托，再用 `closest()` 分发到现有动作；`app-solutions.js` 的“恢复内置 11 张”从 `javascript:void(0)` 链接改为 `<button type="button">`；`server/security.js` 的后台 CSP 改为 `script-src-attr 'none'`，`script-src` 仍只允许 `'self'` + 每响应 nonce。`style-src 'unsafe-inline'` 保留，因为页面仍有图片/布局 style 属性；这次只收脚本面。
- 测试：新增 `_tools/admin-inline-gate.mjs` 14 项：CSP 的 `script-src`/`script-src-attr` 不含 `unsafe-inline`、`script-src-attr 'none'`、`admin-ui.js` 和 9 个客户端脚本无事件属性、无 `javascript:` URL、线索表四类 data-*、click/change 委托、恢复按钮不是锚点。`admin-browser.mjs` 的第 4 段从“inline onclick 可执行”改为“页面无内联事件属性、状态选择器走 `/api/admin/leads/update`、无 CSP violation”；响应头断言新增 `script-src-attr 'none'` 和 `script-src` 不含 `unsafe-inline`。
- 旧代码对照（worktree `719c0db` + 新 `admin-inline-gate`）：12 项红——CSP 仍是 `unsafe-inline`（3 项）、`app-leads.js` 有事件属性、`app-solutions.js` 有 `javascript:`、四类 data-* 缺失、click/change 委托缺失、恢复按钮仍是锚点。证明门禁测的是“清掉内联执行面”，不是只测新文件存在。
- `fulltest72.txt` exit 0：语法 99、UI 结构 40、路由域 29、内联事件/CSP 14、docs 58、后台浏览器、后台路由 45、hardening 79、store `67/67`、`maxGap=19ms`、恢复回归 9、商品 schema 23、商品库启动门禁 9、规则缓存门禁 25、导入事务 11、smoke 24；ReDoS `elapsed=503ms / maxGap=32ms`。
- 提交 `582c6ec`（tree `74e9bc0e6798159f5e1d283a7a301ccc40e00a1b`，parent `719c0db`，9 files / +104 −21）已推送远端 `main`；CI `47034377378` 两 job success（verify 40s / Docker 16s），日志确认 `后台内联事件/CSP 门禁通过：9 个客户端脚本无事件属性，script-src-attr=none`、语法 99、后台浏览器、后台路由 45、smoke 24。8788 已重启到该版本，PID `30796`，health `ok / leads 21 / leadsBytes 6796 / fsync on / 44MB`；首页 200 / 63,828B，`/admin/login` 200 且 CSP 含 `script-src-attr 'none'`，`/api/admin/summary` 与 `/admin/app.js` 未登录均 401，`/api/recommend` 200 返回四字段完整（酒店服务机器人 ×3）。
- 边界：移除的只是内联事件属性，不是客户端全局函数；`window.__st`/`__del`/`__pg`/`__note` 仍挂在全局，8 个脚本仍按固定顺序阻塞加载，没有模块化、懒加载或资源 hash。事件委托目前只覆盖线索表，其他 tab 仍用直接 `.onclick` 赋值；`admin-browser` 只跑 Chromium，Firefox/Safari 未测。`style-src 'unsafe-inline'` 仍保留，CSP 不是全指令 nonce-only；`javascript:` 门禁只覆盖 `server/admin-ui` 与 `admin-ui.js`，不覆盖未来新增路径。真实云主机/NAS/掉电恢复仍未验证。

- **P2-38（`e894b44`，后台客户端 ES module 化 + 显式依赖图门禁）**：P2-37 清了内联事件，但客户端仍是 `admin-ui.js` 依次输出 8 个 `<script src>`，`app-core.js`/各 tab 靠全局函数和固定加载顺序协作；`renderDash`、`api`、`toast` 等直接落在 `window`，任一脚本顺序错、漏载或改名，控制台可能只白屏，结构门禁也只能检查文件存在和路径，测不出依赖图。
- 修复：`app-core.js` 改为 `export function toast/api/esc`；`app-dash.js`/`app-leads.js`/`app-solutions.js`/`app-rules.js`/`app-logs.js`/`app-settings.js` 改为 `import` core 并 `export function renderX`；`app.js` 成为唯一 module 入口，显式 import core 和六个 tab，负责 tab 点击映射与首屏 `renderDash()`；`admin-ui.js` 的 `page()` 增加 module 参数，控制台只输出 `<script type="module" nonce src="/admin/app.js">`，登录页仍用 classic `login.js`。`app-leads.js` 的 `window.__st/__del/__pg/__note` 改为模块内 `leadStatus/leadDelete/leadPageGo/leadNote`，`solLeadCache` 改为 `leadCache`；`leadExpand` 仍是未接入口的孤立函数，本轮不假装它已产品化。
- 测试：新增 `_tools/admin-module-gate.mjs` 10 项：控制台脚本 `type="module"`、只引用 `/admin/app.js`、app.js 含 import、import core、import 六个 tab、六个 tab import core 且 export renderX、app.js 引用六个 renderX、客户端无 `window.__`/`window.solLeadCache`。`admin-ui-gate` 改为“只装载 app.js 入口 + app.js 是 ES module 入口”（40→41 项），继续检查 10 个资源存在、`auth:true` 与共享 `http.send`。
- 旧代码对照（worktree `582c6ec` + 新 `admin-module-gate`）：9 项红——无 module、控制台仍直接引用 7 个 tab 脚本、app.js 无 import、core/tab 无 import/export、`app-leads.js` 仍挂 `window.__`、`window.solLeadCache`。证明门禁测的是模块图，不是只测入口文件存在。
- `fulltest73.txt` exit 0：语法 100、UI 结构 41、路由域 29、客户端模块 10、内联事件/CSP 14、docs 59、后台浏览器、后台路由 45、hardening 79、store `67/67`、`maxGap=25ms`、恢复回归 9、商品 schema 23、商品库启动门禁 9、规则缓存门禁 25、导入事务 11、smoke 24；ReDoS `elapsed=514ms / maxGap=33ms`。真实 Chrome 额外断言 `moduleType=module`、`window.renderDash`/`window.api` 均为 `undefined`，六个 tab 切换无 JS 异常。
- 提交 `e894b44`（tree `b8833a951c6d29fade67b6136741f962c5e48e1d`，parent `582c6ec`，15 files / +110 −40）已推送远端 `main`；CI `47038346666` 两 job success（verify 45s / Docker 14s），日志确认 `后台客户端模块门禁通过：1 个 module 入口 + 6 个 tab 模块，依赖显式 import`、UI 结构 41、内联事件/CSP 14、后台浏览器、后台路由 45、smoke 24。8788 已重启到该版本，PID `29864`，health `ok / leads 21 / leadsBytes 6796 / fsync on / 44MB`；首页 200 / 63,828B，`/admin/login` 200，`/admin` 未登录 200 登录页，`/api/admin/summary` 与 `/admin/app.js` 未登录均 401，`/api/recommend` 200 返回四字段完整（酒店服务机器人 ×3）。
- 边界：ES module 只建立静态依赖图，不是懒加载；8 个模块仍在首屏全部请求，`admin-shared` 对 UI 资源仍是 `Cache-Control: no-store`，没有内容 hash/版本化。`app.js` 是单入口，任一 tab 模块语法错会让整个控制台挂载失败；没有 per-tab 错误隔离。`admin-browser` 仍只跑 Chromium；Firefox/Safari 的 module/CSP 行为未测。`leadExpand` 是未接入口的遗留函数；`style-src 'unsafe-inline'` 仍保留。真实云主机/NAS/掉电恢复未验证。

- **P2-39（`4f6a02a`，后台公共层再分层：UI 资源 / 规则校验移出 shared）**：P2-36 把后台路由按域拆开后，`admin-shared.js` 仍有 172 行，同时承担公共响应、body、登录桶、同源校验、操作审计、UI 资源表/读取和规则结构/正则校验七类职责。UI 资源变更和规则校验变更都要改同一个“公共层”，`admin-route-gate` 也只能笼统断言 shared 里有这些函数，测不出 UI 服务与规则校验是否又被塞回响应层。
- 修复：新增 `server/admin-ui-assets.js`（59 行）：`UI_ASSETS`、`uiAssetCache`、`serveUiAsset`，负责 CSS/登录脚本/控制台脚本的资源登记、缓存、`auth:true` 资源鉴权和 `PUBLIC_HEADERS`；新增 `server/admin-rules.js`（49 行）：`validateRulesShape` 与 `validateRules`，负责规则结构/长度检查并把正则编译交给 `recommend.compileRules()` 的 worker。`admin-shared.js` 从 172 行降到 88 行，只保留 `send/html/readBody/sameOrigin/loginGate/logAct`；`admin.js` 从 `admin-ui-assets` 引入 `serveUiAsset`，`admin-config.js`/`admin-data.js` 从 `admin-rules` 引入 `validateRules`。这是文件/调用边界重构，行为路径不变。
- 测试：`admin-route-gate` 从 29 项扩到 41 项：新增 `admin-ui-assets.js`/`admin-rules.js` 存在与非空、shared ≤150 行、assets ≤90 行、rules ≤90 行、入口引入 assets、入口不再内联 `UI_ASSETS`、shared 不含 `UI_ASSETS/serveUiAsset/validateRules`、assets 只做资源表/读取、rules 只做校验、配置域/数据域从 `admin-rules` 引入。`admin-ui-gate` 的 UI 资源、`PUBLIC_HEADERS`、`auth:true` 断言改读 `admin-ui-assets.js`；`http-gate` 仍读 shared 的 body 读取，保持不变。
- 旧代码对照（worktree `1da01dd` + 新 `admin-route-gate`）：**10 项红**——shared 172 行超 150、`admin-ui-assets.js`/`admin-rules.js` 不存在、入口未引入 assets、shared 仍含 UI 资源与规则校验、assets/rules 为空、配置域/数据域未从 `admin-rules` 引入。证明门禁测的是分层边界，不是只测新文件存在；证据 `%TEMP%\p239-old-route.txt`。
- `fulltest74.txt` exit 0：语法 102、UI 结构 41、路由域 41、客户端模块 10、内联事件/CSP 14、docs 59、后台浏览器、后台路由 45、hardening 79、store `67/67`、`maxGap=19ms`、恢复回归 9、商品 schema 23、商品库启动门禁 9、规则缓存门禁 25、导入事务 11、smoke 24；ReDoS `elapsed=508ms / maxGap=33ms`。真实 Chrome 仍断言 `moduleType=module`、`window.renderDash`/`window.api` 为 `undefined`、六个 tab 切换无 JS 异常。
- 提交链：`1da01dd`（P2-38 README 模块说明，1 file / +1 −1）→ `4f6a02a`（P2-39，tree `ea8271c70d3023f4db7725ad486821a164c78248`，parent `1da01dd`，10 files / +151 −105）已推送远端 `main`；CI `47039587287` 两 job success（verify 40s / Docker 17s），日志确认 `后台路由域结构门禁通过：入口 91 行；共享 88 行；UI 59 行；规则 49 行；线索 192 行；数据 117 行；配置 104 行`、UI 结构 41、客户端模块 10、内联事件/CSP 14、后台路由 45、smoke 24。8788 已重启到 P2-39，PID `30812`，health `ok / leads 21 / leadsBytes 6796 / fsync on / 46MB`；首页 200 / 63,828B，`/admin/app.css` 200 / 2,105B，`/admin/app-core.js` 与 `/admin/app.js` 未登录均 401，`/admin/login` CSP 含 `script-src-attr 'none'`，`/api/recommend` POST 200 返回四字段完整（酒店服务机器人 ×3）。
- 边界：这仍是同进程内的文件/调用边界，不是独立服务；`admin-shared` 仍保留响应/body/登录/审计，`admin.js` 仍保留登录与会话门，不能算“零路由”。UI 资源仍 `no-store`、无内容 hash，客户端仍首屏加载 8 个模块，没有懒加载；`style-src 'unsafe-inline'`、Chromium-only 浏览器回归、真实云主机/NAS/掉电恢复仍未解决。分层减少的是职责耦合和回归定位成本，不减少总行数（服务端根目录 4,113→4,138，+25 行）。

- **P2-40（`f67b5da`，后台 tab 按需动态 import + 浏览器网络级懒加载门禁）**：P2-39 后客户端已是 ES module 依赖图，但 `app.js` 仍静态 import core 和六个 tab，浏览器首屏一次请求 8 个控制台模块；`admin-module-gate` 只断言“app.js 里有六个 tab 的 import”，无法区分静态全量加载和按需加载，`admin-browser` 也只检查 tab 能渲染，不检查请求时机。
- 修复：`admin-ui/app.js` 改成 47 行单入口，只静态 `import { api, toast } from './app-core.js'`；六个 tab 通过 `LOADERS` 的 `import('./app-*.js')` 动态加载，`loaded[tab]` 缓存 Promise，`active` 防止快速切换时旧模块回写；首屏只调用 `renderTab('dash')`。加载失败时删除缓存并 `toast`，避免一次失败永久钉死；入口仍不向 `window` 暴露 render/api。
- 测试：`admin-module-gate` 从 10 项扩到 11 项：新增“app.js 不静态 import 六个 tab”“app.js 动态 import 六个 tab”，保留 tab 模块 import/export、renderX 引用和全局泄漏检查；旧 `4f6a02a` + 新门禁 **2 项红**（仍静态 import、无动态 import），证据 `%TEMP%\p240-old-module.txt`。
- `admin-browser` 增加 `Network.enable` 和请求记录，从“能点开”升级为“何时请求”：首屏断言 `core=1 / dash=1 / leads=0 / solutions=0 / rules=0 / logs=0 / settings=0`；点击线索前断言 `leads=0`，点击后才 `leads=1`；全部 tab 切换后断言六个 tab 模块各只请求一次。旧 `4f6a02a` + 新浏览器断言 **2 项红**（首屏已加载 leads/solutions/rules/logs/settings、点击前 leads=1），证据 `%TEMP%\p240-old-browser2.txt`。
- `fulltest76.txt` exit 0：语法 102、UI 结构 41、路由域 41、客户端模块 11、内联事件/CSP 14、docs 59、后台浏览器 38 项、后台路由 45、hardening 79、store `67/67`、`maxGap=16ms`、恢复回归 9、商品 schema 23、商品库启动门禁 9、规则缓存门禁 25、导入事务 11、smoke 24；ReDoS `elapsed=512ms / maxGap=32ms`。真实 Chrome 断言首屏懒加载、点击前未加载 leads、六个模块各一次，六个 tab 切换无 JS 异常。
- 提交 `f67b5da`（tree `e992ffea63d1a18c54cb391b423567f7dba530f5`，parent `4f6a02a`，6 files / +74 −21）已推送远端 `main`；CI `47040899318` 两 job success（verify 48s / Docker 13s），日志确认 `后台客户端模块门禁通过：1 个 module 入口 + 6 个 tab 模块按需动态 import`、首屏 `core=1 dash=1` 其余 0、点击线索前 `before=0`、六个模块各 1 次、后台路由 45、smoke 24。8788 已重启到 P2-40，PID `3852`，health `ok / leads 21 / leadsBytes 6796 / fsync on / 45MB`；首页 200 / 63,828B，`/admin/app.css` 200 / 2,105B，`/admin/app-core.js` 与 `/admin/app.js` 未登录均 401，`/api/recommend` POST 200 返回四字段完整。
- 边界：懒加载减少首屏模块请求，不是性能基准；真实网络延迟、HTTP/2 多路复用、缓存命中没有压测。模块仍 `no-store`、无内容 hash/版本化，部署后仍会重新取；tab 模块加载失败只 toast，不提供重试入口；`admin-browser` 的网络断言只覆盖 Chromium。`style-src 'unsafe-inline'`、真实云主机/NAS/掉电恢复仍未解决。
- **P2-41（`b3f46bb`，后台 UI 内容版本与缓存分层）**：P2-40 已让首屏只请求 core + 看板，但 `admin-ui-assets.js` 对所有 UI 资源一律 `Cache-Control: no-store`，HTML 里的 `/admin/app.css`、`/admin/login.js`、`/admin/app.js` 没有版本；动态 import 的 `app-*.js` 也没有版本。结果是每次刷新都重取 CSS/入口/tab，资源不能安全缓存；改文件后也没有可验证的“新 URL”边界，只能靠 `no-store` 掩盖陈旧缓存。
- 修复：`server/admin-ui-assets.js` 从 59 行增至 99 行，新增 `crypto.createHash('sha256')` 对全部 10 个 UI 文件按路径+内容计算 12 位版本，`getAssetVersion()` 进程内缓存，`assetUrl(pathname)` 输出 `/admin/app.css?v=...`；`serveUiAsset` 只在请求的 `?v=` 等于当前版本时返回 `immutable` 缓存（公开资源 `public`，控制台脚本 `private, max-age=31536000, immutable`），裸 URL 仍 `no-store`。`admin-ui.js` 的 CSS/登录脚本/入口全部改走 `assetUrl`；`app.js` 从 `import.meta.url` 读取入口 `?v=`，六个 `import(assetUrl('app-*.js'))` 继承同一版本，避免入口与 tab 模块版本错位。`admin-ui.js` 76→78 行，`app.js` 47→52 行；`admin-ui` 9 个 JS 共 701→706 行；服务端根目录 JS 4,138→4,180 行。`admin-route-gate` 的 `admin-ui-assets` 上限从 90 调到 100，是本项新增版本职责后的边界调整，不是去掉上限。
- 测试：`admin-ui-gate` 41→45 项，新增“`admin-ui.js` 使用 `assetUrl`”“不输出未版本化 href/src”“assets 提供内容版本与 `assetUrl`”“版本化缓存与裸 URL 不缓存”；`admin-module-gate` 11→12 项，动态 import 断言改为 `import(assetUrl('app-*.js'))`，新增“继承入口版本”（`import.meta.url` + `searchParams.get('v')`）；`admin-gate` 20 项真实 HTTP，新增登录页资源带版本、版本化 CSS `immutable`、裸 CSS `no-store`、控制台入口带版本、版本化入口 `private immutable`、裸入口 `no-store`；`admin-browser` 38→39 项，新增“入口与样式 URL 带内容版本”。旧 `f67b5da` + 新门禁：`admin-ui-gate` **4 项红**（无 assetUrl、裸 href/src、assets 无版本/缓存分层），`admin-module-gate` **2 项红**（直接 import、无版本继承），`admin-gate` **5 项红**（无版本、无 immutable、入口内容旧断言）；证据 `%TEMP%\p241-old-ui.txt`、`p241-old-module.txt`、`p241-old-admin.txt`。
- `fulltest78.txt` exit 0：语法 102、UI 结构 45、路由域 41、客户端模块 12、内联事件/CSP 14、docs 59、后台浏览器 39、后台路由 45、hardening 79、store `67/67`、`maxGap=24ms`、恢复 9、商品 schema 23、商品库 9、规则 25、导入事务 11、smoke 24；ReDoS `elapsed=514ms / maxGap=32ms`。真实 Chrome 断言入口/样式带版本、首屏懒加载、点击前未加载 leads、六个模块各一次，六个 tab 切换无 JS 异常。
- 提交 `b3f46bb`（tree `e02040f0d95ab45694511f8c2fd8e6be441047aa`，parent `f67b5da`，10 files / +117 −30）已推送远端 `main`；CI `47042031112` 两 job success（verify 39s / Docker 16s），日志确认 UI 结构 78 行骨架、路由域 41、模块门禁 12、版本化 CSS `public immutable`、版本化入口 `private immutable`、后台浏览器、smoke 24。8788 已重启到 P2-41，PID `31732`，health `ok / leads 21 / leadsBytes 6796 / fsync on / 46MB`；首页 200 / 63,828B；`/admin/login` 200 / 870B，CSS 为 `/admin/app.css?v=106ef79fdaa3`，版本化 CSS 200 / 2,105B / `public, max-age=31536000, immutable`，裸 CSS `no-store`；`/admin/app.js` 未登录 401；登录后版本化入口 200 / 2,386B / `private, max-age=31536000, immutable`，裸入口 `no-store`；`/api/recommend` POST 200 四字段完整。
- 边界：`app-core.js` 仍由 `app.js` 静态 import，URL 不带 `?v=`，靠裸 URL `no-store` 防旧缓存；没有把 core 改成动态 import，也没有做服务端 HTML transform。版本号在进程内按启动时文件内容计算，部署多实例时若文件不同会各自生成不同版本，没有构建期统一版本或 CDN purge。`immutable` 一年只对带当前 `?v=` 的 URL 生效，旧版本 URL 仍可被缓存访问；没有 SRI，Chromium 之外未测。真实网络延迟/缓存命中未压测，`style-src 'unsafe-inline'`、真实云主机/NAS/掉电恢复仍未解决。
- **P2-42（`64caff4`，后台 tab 加载失败隔离与手动重试）**：P2-41 已让每个 tab 动态 import 并带版本，但 `renderTab()` 的 `catch` 只 `delete loaded[tab]` + toast；当前 tab 面板保持空白，没有持久错误信息，也没有显式重试入口。浏览器对失败的 module specifier 可能缓存失败结果，用户再次点 tab 仍可能立即失败；`admin-browser` 只验证成功路径，网络失败没有门禁。
- 修复：`server/admin-ui/app.js` 从 52 行增至 70 行：`assetUrl(file,retry)` 在 `?v=` 后追加 `r=`，六个 `LOADERS` 接收 retry；`loadTab(tab,force)` 用 `attempts[tab]` 记录尝试次数，首次失败后的下一次点击自动带 `r=2`，重试按钮 `force` 删除缓存并再次加载。`showTabError()` 只在当前 tab 的 pane 里用 `esc()` 渲染 `.tab-error`（标题、错误消息、`data-retry-tab` 按钮），按钮用 `addEventListener` 绑定 `renderTab(tab,true)`，不新增内联事件；错误不会覆盖其他 tab，控制台骨架和导航仍可用。`app.css` 增加 `.tab-error` 样式；`admin-ui` 9 个 JS 共 706→724 行，`app.css` 36→39 行。
- 测试：`admin-module-gate` 12→15 项，新增“失败进入当前 tab 错误面板”“错误面板有非内联重试按钮”“重试请求带 retry 参数”；`admin-browser` 39→46 项，新增第 5 段用 CDP `Network.setBlockedURLs` 阻断 `app-solutions.js`，断言错误面板只出现在当前 tab、控制台骨架/nav 仍完整、失败提示含重试入口；解阻后点击重试，断言 `tab-error` 消失、内容恢复、请求 URL 带 `r=2`；全部 tab 后面再断言其余五个模块各一次、方案模块含失败+重试。`admin-gate` 的 `app.js` 断言从字面量改为 `/assetUrl\('app-dash\.js'/`，这是入口签名增加 retry 参数后的等价断言，不是放宽。旧 `b3f46bb` + 新门禁：`admin-module-gate` **3 项红**（无错误面板、无重试按钮、无 retry 参数），`admin-browser` **5 项红**（无错误面板、无重试入口、点击重试失败、重试后仍空、无 retry 请求）；证据 `%TEMP%\p242-old-module.txt`、`%TEMP%\p242-old-browser.txt`。
- `fulltest79.txt` exit 0：语法 102、UI 结构 45、路由域 41、客户端模块 15、内联事件/CSP 14、docs 59、后台浏览器 46、后台路由 45、hardening 79、store `67/67`、`maxGap=25ms`、恢复 9、商品 schema 23、商品库 9、规则 25、导入事务 11、smoke 24；ReDoS `elapsed=514ms / maxGap=32ms`。真实 Chrome 断言阻断方案模块时错误面板出现、骨架/nav 不受影响、解阻后重试恢复、请求带 `r=2`，六个 tab 切换无 JS 异常。
- 提交 `64caff4`（tree `aca3f92caab6374b8bea860fd92c38152f1ada2e`，parent `b3f46bb`，7 files / +88 −28）已推送远端 `main`；CI `47043397402` 两 job success（verify 60s / Docker 19s），日志确认模块门禁 15、失败面板/重试、浏览器 46、smoke 24。8788 已重启到 P2-42，PID `10912`，health `ok / leads 21 / leadsBytes 6796 / fsync on / 46MB`；首页 200 / 63,828B；版本化 CSS 200 / 2,336B / `public immutable`，版本化入口 200 / 3,225B / `private immutable`，入口源码含 `showTabError` / `data-retry-tab` / `attempts`；裸 URL 仍 `no-store`。
- 边界：隔离的是模块加载/渲染异常，tab 内 API 失败仍由各 tab 自己的 `.catch` 显示；只有手动重试，没有指数退避、自动重试或离线状态。`r=` 只绕开浏览器对失败 specifier 的缓存，不保证服务端故障恢复；没有 service worker/离线缓存。浏览器仍只覆盖 Chromium，Firefox/Safari 与真实移动端未测；没有网络延迟/弱网压测。`app-core.js` 仍是静态裸 URL import（P2-43 已覆盖），`style-src 'unsafe-inline'`、真实云主机/NAS/掉电恢复仍未解决。
- **P2-43（`835db04`，`app-core` 通过 import map 版本化）**：P2-41/P2-42 后，HTML 的 CSS/登录脚本/入口和六个 tab 的动态 import 都带 `?v=`，但 `app.js` 仍静态 `import { api, toast, esc } from './app-core.js'`；`app-core.js` 的请求没有版本，只能靠裸 URL `no-store` 防旧缓存。这是后台资源版本化剩下的最后一个裸 URL，且静态 import 无法像动态 import 一样在调用点拼 `?v=`。
- 修复：`server/admin-ui.js` 从 78 行增至 85 行，`page()` 增加 `headExtra` 参数，新增 `coreImportMap(nonce)`，`adminPage()` 传入；在控制台 HTML 的 `<head>` 输出带 CSP nonce 的 `type="importmap"`，把精确 URL `/admin/app-core.js` 映射到 `assetUrl('/admin/app-core.js')`。`app.js` 保持静态 import，模块图不变；支持 import map 的浏览器请求版本化 core，不支持 import map 的浏览器仍回落到裸 URL + `no-store`，不会阻断控制台。没有改成动态 core import，也没有做服务端源码 transform。
- 测试：`admin-ui-gate` 45→46 项，新增“控制台用 importmap 版本化 app-core”，入口断言允许 importmap 中的 core，但禁止 `<script src="/admin/app-core.js">`；`admin-gate` 20→21 项，新增真实 HTTP“控制台 HTML 带 app-core importmap”；`admin-browser` 46→47 项，新增“app-core 静态 import 走版本化 URL”；`admin-module-gate` 15 项仍通过。旧 `64caff4` + 新门禁：`admin-ui-gate` **2 项红**（无 assetUrl core、无 importmap），`admin-gate` **1 项红**（HTML 无 importmap），`admin-browser` **1 项红**（`app-core.js` 请求无 `?v=`）；证据 `%TEMP%\p243-old-ui.txt`、`p243-old-admin.txt`、`p243-old-browser.txt`。
- `fulltest80.txt` exit 0：语法 102、UI 结构 46、路由域 41、客户端模块 15、内联事件/CSP 14、docs 59、后台浏览器 47、后台路由 45、hardening 79、store `67/67`、`maxGap=19ms`、恢复 9、商品 schema 23、商品库 9、规则 25、导入事务 11、smoke 24；ReDoS `elapsed=508ms / maxGap=32ms`。真实 Chrome 断言 `app-core.js?v=f4569547ce40` 请求、失败隔离/重试仍通过。
- 提交：本地 `6c44342`（tree `68cfe75a3fa3d825c570cfea453c26841e3c866f`，parent `64caff4`，7 files / +35 −11）。本机到 `github.com:443` 的 git smart HTTP 连续 `Connection was reset` / connect timeout，同期 `gh api` 可用；改用 GitHub Git Data API 按同一 parent/tree/message 创建等价提交 `835db0422f3811b60697192807acc5c0e9dfb44c`，快进 `refs/heads/main`，随后本地 `reset --soft origin/main` 对齐。两提交 tree 均为 `68cfe75a...`，parent 均为 `64caff4`，内容零差异。
- 提交 `835db04` 的 CI `47053479081` 两 job success（verify 53s / Docker 20s），日志确认 UI 结构 86 行骨架 / 46 项、路由域 41、模块门禁 15、`app-core.js?v=a273dc143504`、后台浏览器 47、smoke 24。8788 已重启到 P2-43，PID `12592`，health `ok / leads 21 / leadsBytes 6796 / fsync on / 46MB`；首页 200 / 63,828B；`/admin/login` 200 / 870B；登录后 HTML importmap 映射 core 到 `?v=f4569547ce40`，版本化 core 200 / 666B / `private, max-age=31536000, immutable`；版本化 CSS 200 / 2,336B / `public immutable`，版本化入口 200 / 3,225B / `private immutable`，裸 URL 仍 `no-store`。
- 边界：import map 只在支持它的浏览器生效；不支持时回落裸 `app-core.js` + `no-store`，这条 fallback 未单独跨浏览器验证。版本号仍按进程启动时文件内容计算，本地 CRLF 工作区与 CI LF 检出会得到不同 `?v=`（本机 `f4569547ce40` / CI `a273dc143504`），多实例/多环境没有构建期统一版本或 CDN purge；没有 SRI；Chromium 之外未测。`style-src 'unsafe-inline'`、真实云主机/NAS/掉电恢复仍未解决。
- **P2-44（`b3f568a`，线索详情/备注死路径接通）**：`app-leads.js` 里 `leadExpand`、`leadCache`、`leadNote` 和 `data-lead-note` 都存在，但表格没有 `data-lead-expand` 入口，`leadExpand` 从不可达；`data-lead-note` 只出现在 `leadExpand` 生成的 DOM 里，`leadNote` 也只被这个死分支引用。结果是后端 `/api/admin/leads/update` 支持 `note`、hardening 也测了 note，后台 UI 却无法展开完整需求或写备注；`admin-inline-gate` 的 note 断言只检查字符串存在，没检查入口可达，`admin-browser` 也只覆盖状态/删除。
- 修复：`server/admin-ui/app-leads.js` 95→96 行，在非归档行加“详情”按钮，归档行加“详情 + 只读”；`el.onclick` 增加 `data-lead-expand` 分支，调用已有 `leadExpand`；详情行保留完整需求、来源、引荐页、重复提交次数、备注 textarea 和 `data-lead-note` 保存按钮。`leadNote` 保存成功后同步更新 `leadCache`，避免重新展开还是旧备注；`l.id` 在 `row-*`、`note-*`、`data-lead-note` 上统一 `esc()`，不再把服务端/导入 ID 原样拼进 HTML 属性。
- 测试：`admin-inline-gate` 14→15 项，新增“线索表按 data-lead-expand 委托详情”，同时断言 `leadExpand(exp.getAttribute(...))`，不是只查字符串；`admin-browser` 47→51 项，seed 线索的 message 改为含 `FULL-DETAIL-SENTINEL`，新增“详情按钮存在”“点击展开完整需求”“详情含备注输入”“备注保存 POST `/api/admin/leads/update` 且 body 含 `BROWSER-NOTE-SENTINEL`”。旧 `835db04` + 新门禁：`admin-inline-gate` **1 项红**（无 data-lead-expand），`admin-browser` **4 项红**（无详情按钮、无展开、无备注输入、无备注 POST）；证据 `%TEMP%\p244-old-inline.txt`、`p244-old-browser.txt`。
- `fulltest81.txt` exit 0：语法 102、UI 结构 46、路由域 41、客户端模块 15、内联事件/CSP 15、docs 59、后台浏览器 51、后台路由 45、hardening 79、store 67/67、`maxGap=22ms`、恢复 9、商品 schema 23、商品库 9、规则 25、导入事务 11、smoke 24；ReDoS `elapsed=516ms / maxGap=32ms`。真实 Chrome 断言详情展开、完整需求、备注输入和备注 POST。
- 提交：本地 `fd21427`（tree `7e94f5249b6dc5b638d3f15b8b2dc4676ef0a886`，parent `835db04`，3 files / +46 −8）。`git push` 仍被 `github.com:443` reset/timeout 挡住；改用 GitHub Git Data API 按同一 parent/tree/message 创建等价提交 `b3f568a8e26b123b7140d1f019ddf54c07dbae89`，快进 `refs/heads/main`；`git fetch` 同样失败，因此用 API 返回的 author/committer/tree/parent 重建本地提交对象并 `reset --soft` 对齐。两提交 tree 均为 `7e94f524...`，内容零差异。
- CI `47057283401` 两 job success（verify 45s / Docker 16s），日志确认 `data-lead-expand` / `data-lead-note`、详情 4 项、内联 15、后台浏览器 51、smoke 24。8788 已重启到 P2-44，PID `3896`，health `ok / leads 21 / leadsBytes 6796 / fsync on / 46MB`；首页 200 / 63,828B；`/admin/login` 200 / 870B；登录后版本化 `/admin/app-leads.js?v=548e70e22e13` 200 / 8,340B / `private, immutable`，源码含 `data-lead-expand` / `data-lead-note` / `leadExpand(exp.getAttribute`；版本化 core 200 / 666B / `private, immutable`，版本化 CSS 200 / 2,336B / `public, immutable`，版本化入口 200 / 3,225B / `private, immutable`。
- 边界：详情只展开当前页 `leadCache` 里的线索，归档线索的详情只覆盖列表返回的字段；备注仍受后端 1000 字符截断，保存后不重新拉取整页，其他管理员并发修改时没有冲突提示；没有跨浏览器/移动端测试，`style-src 'unsafe-inline'`、真实云主机/NAS/掉电恢复仍未解决。

- **P2-45（`a4feb12`，公共 CSP 收紧：`style-src 'self'` + 内联样式外置）**：公共页 `PUBLIC_HEADERS` 一直保留 `style-src 'self' 'unsafe-inline'`。实际盘点发现公共 HTML 仍有 15 处 `<noscript><style>`（每个页面一份，用于无 JS 时让 `.reveal` 可见、FAQ 展开），`server/static.js` 的 `HTML_404` 还有一整段内联 `<style>`，`assets/js/carousel.js` 运行时 `createElement('style')` 注入轮播规则，`assets/js/map.js` 生成带 `style="--ad:…"` 的 SVG。只要这些路径存在，就不能把公共 CSP 直接收紧；`hardening` 甚至明确断言 404 允许内联样式，等于把例外固化成预期。
- 修复：新增 `assets/css/noscript.css`，15 个公开 HTML 的 `<noscript><style>` 全部改成 `<noscript><link rel="stylesheet" href="/assets/css/noscript.css?v=…">`；404 样式移入 `assets/css/site.css` 的 `body.error-404` / `.error-card`，`HTML_404` 改为链接 `base.css` + `site.css` 并使用 `class="error-404"`；`carousel.js` 的两条自动轮播规则移入 `site.css`，删除运行时 `<style>` 注入；`map.js` 把 `style="--bd/--ad"` 改成 `data-bd/data-ad`，插入 DOM 后用 CSSOM `style.setProperty()` 写回变量，动画延迟保持 `0ms / 700ms / 150ms`。`PUBLIC_HEADERS` 的 `style-src` 收为 `'self'`；`adminHeaders` 仍显式保留 `'unsafe-inline'`，并在注释里标成 P2-46 的已知残余，避免把“公共页已收紧”误报成“后台也已收紧”。
- 门禁：新增 `_tools/public-style-gate.mjs` 10 项：PUBLIC_HEADERS `style-src 'self'`、后台仍显式保留 `unsafe-inline`（残余可见）、15 页无 `style=`/`<style>`、15 页 noscript 走外部文件、公共 assets JS 不生成 style 属性、404 无 `<style>`、404 使用版本化 `BASE_CSS_URL`/`SITE_CSS_URL`、404 URL 由 SHA-256 生成、site.css 有 404 规则、noscript.css 存在且覆盖 reveal/FAQ。`hardening` 79→80 项，404 断言从“允许内联”改成“CSP 不含 unsafe-inline + 链接版本化公共样式”；`admin-browser` 51→58 项，新增第 7 段真实 Chrome 检查公共首页 CSP `style-src 'self'`、仍允许 self 脚本、地图 SVG 已挂载、band/hub/arc 延迟变量已写入、无 CSP violation/日志/JS 异常；`admin-inline-gate` 改为直接调用 `adminHeaders('gate-nonce')` 检查实际响应头，不再用注释文本做正则（此前注释里的 `script-src-attr` + `unsafe-inline` 会造成假红）。`package.json`/`ci-gate` 纳入新门禁；`docs-gate` 60 个工具文件。
- 旧代码对照：`b3f568a` + 新 `public-style-gate` **8 项红**（CSP 仍 unsafe-inline、15 页内联 noscript style、15 页未走外部文件、carousel/map 生成 style、404 有 `<style>`、404 未链公共 CSS、site.css 无 404 规则、noscript.css 不存在）；`b3f568a` + 新 `hardening` **2 项红**（404 CSP 含 unsafe-inline、404 未链公共样式）；`b3f568a` + 新 `admin-browser` **1 项红**（公共首页 CSP 仍含 unsafe-inline）。证据 `%TEMP%\p245-old-style.txt`、`p245-old-hardening.txt`、`p245-old-browser.txt`。
- `fulltest85.txt` exit 0：语法 103、UI 结构 46、路由域 41、客户端模块 15、内联事件/CSP 15、docs 60、公共页样式/CSP 10 项、后台浏览器 58、后台路由 45、hardening 80、store 67/67、`maxGap=16ms`、恢复 9、商品 schema 23、商品库 9、规则 25、导入 11、smoke 24；ReDoS `elapsed=507ms / maxGap=32ms`。真实 Chrome 公共首页 `csp=[]`，地图 `bands=14 / hubs=12 / arcs=8`，延迟变量 `bd=0ms / ad=700ms / arcAd=150ms`。
- 提交 `a4feb12`（tree `56594517eb9bbf96410da5039568bd4458fcb102`，parent `b3f568a`，32 files / +189 −67）已用 `git push` 快进远端 `main`；CI `47059819148` 两 job success（verify 42s / Docker 16s），日志确认语法 103、docs 60、公共页门禁、hardening 80、后台浏览器 58、smoke 24。
- **P2-45b（`58d9835`，404 样式版本化）**：P2-45 把 404 样式移到公共 CSS 后，`HTML_404` 仍链接裸 `/assets/css/site.css`；但静态服务对所有 assets 返回 `public, max-age=31536000, immutable`，错误页第一次打开后 CSS 再更新会被浏览器按一年缓存钉死。修复：`server/static.js` 增加 `cssAssetUrl()`，启动时对 `base.css` / `site.css` 做 LF 归一 SHA-256 12 位哈希，`HTML_404` 输出 `?v=` 版本；门禁改为检查 `BASE_CSS_URL`/`SITE_CSS_URL` + 哈希函数，`hardening` 运行时断言 404 的 site.css 带 12 位版本。
- P2-45b 旧代码对照：`a4feb12` + 新 `public-style-gate` **2 项红**（404 未使用版本化 URL、无 `cssAssetUrl`），`hardening` **1 项红**（404 链接无版本）；证据 `%TEMP%\p245b-old-style.txt`、`p245b-old-hardening.txt`。`fulltest86.txt` exit 0，关键数字同 P2-45，store `maxGap=17ms`、ReDoS `elapsed=515ms / maxGap=32ms`。
- 提交 `58d9835`（tree `411cca9a34f6d96268b2ea8fe83bc9ac137cc973`，parent `a4feb12`，3 files / +19 −4），已 `git push`。CI `47060529019` 两 job success（verify 57s / Docker 17s），日志确认语法 103、docs 60、公共页门禁、hardening 80、后台浏览器 58、smoke 24。8788 已重启到 P2-45b，PID `31540`，health `ok / leads 21 / leadsBytes 6796 / fsync on / 49MB`；首页 200 / 63,787B，CSP `style-src 'self'`；HTML 404 404 / 484B / `text/html`，`base.css?v=080b2f0596f6`、`site.css?v=ff4473dc7752`，版本化 CSS 200 / 71,102B / `public, immutable`；`noscript.css` 200 / 188B。
- 边界：公共侧已无内联 `<style>`/`style=`，但公共 JS 仍用 CSSOM `.style.setProperty()`（CSP 不拦 CSSOM，地图、动画变量依赖它）；`noscript` 外部样式只做了静态门禁，没有用真实“禁用 JS”的 Chrome 做视觉回归。后台仍有约 198 处内联 style 和约 16 处运行时 `.style` 操作，`adminHeaders` 仍为 `style-src 'self' 'unsafe-inline'`，这是 P2-46 的独立迁移，不应算已解决。404 样式现在依赖 71KB 的 `site.css`，错误页首屏比原内联样式重；JSON 404 仍是 `default-src 'none'`，与 HTML 404 分流。Chromium 之外的 CSP/CSSOM 行为、真实 CDN 缓存清理、真实云主机/NAS/掉电恢复仍未验证。

- **P2-46（`3f11d5e`，后台登录页 CSP 收紧：登录页 class 化 + `style-src 'self'`）**：P2-45b 后公共页已无内联样式，但 `adminHeaders(nonce)` 对所有后台页面统一输出 `style-src 'self' 'unsafe-inline'`；`server/admin-ui.js` 的登录页仍有 6 个 `style=`，控制台骨架还有 5 个 tab 的 `display:none` 和 1 个 toast 样式，`app.css` 没有 login/tab/toast 类。登录页是未认证入口，攻击面比已登录控制台小，应该先收；控制台 6 个 tab 模块仍有约 186 处 `style=`，不能因为登录页改完就把后台 CSP 全收。
- 修复：`server/security.js` 的 `adminHeaders(nonce, opts)` 增加 `opts`；`opts.login` 为真时只输出 `style-src 'self';`，否则仍输出 `style-src 'self' 'unsafe-inline';`，注释明确“登录 strict、控制台仍有动态 style”。`server/admin-shared.js` 的 `html(res, page, nonce, opts)` 把 `opts` 传给 `adminHeaders`；`server/admin.js` 的 `/admin/login` 改为 `html(res, ui.loginPage(nonce), nonce, { login: true })`。`server/admin-ui.js`（85 行）登录页改成 `.login-wrap` / `.login-title` / `.login-hint` / `.login-input` / `.login-btn` / `.login-err`，控制台 tab 改成 `.tab-pane` / `.tab-pane--active`，toast 改成 `.toast`，文件内已无 `style=`；`server/admin-ui/app.css` 39→49 行补这些类。`app.js` 仍用 CSSOM 设置 `tab.style.display`，控制台 CSP 仍允许内联 style，行为不变。
- 门禁：`_tools/admin-ui-gate.mjs` 46→48 项，新增“`admin-ui.js` 不再输出内联 style 属性”和“登录/骨架样式有 class 承载”（检查 `.login-wrap{` / `.login-input{` / `.tab-pane{` / `.toast{`）；`_tools/admin-gate.mjs` 21→23 项，登录页 fetch 改为保留 Response，新增“登录页 CSP 的 style-src 不含 unsafe-inline”“登录页 HTML 无内联 style 属性”；`_tools/admin-browser.mjs` 58→60 项，真实 Chrome 增加同样两项；`_tools/public-style-gate.mjs` 10→11 项，改为解析 `adminHeaders(nonce, opts)`，新增“后台登录 CSP 的 style-src 收为 self”，同时保留“后台控制台 CSP 仍显式保留 unsafe-inline（P2-46 残余）”，避免把登录页收紧误报成后台全收。
- 旧代码对照：`58d9835`（P2-45b）+ 新门禁，`admin-ui-gate` **2 项红**（P2-46 当时门禁；P2-46b 新增 tab 检查后同一基线为 3 项红：仍有 `style=`、无 login/tab/toast class、仍用 `style.display`），`admin-gate` **2 项红**（登录 CSP 仍含 unsafe-inline、HTML 826 字符含 style），`admin-browser` **2 项红**（同上，真实 Chrome），`public-style-gate` **1 项红**（无 strict 分支）；证据 `%TEMP%\p246-old-ui.txt`、`p246-old-admin.txt`、`p246-old-browser.txt`、`p246-old-public.txt`。基线本身的公共页 CSP 已是 `style-src 'self'`，所以旧代码只在这四项上红，没有把 P2-45 的旧账混进来。
- `fulltest83.txt` exit 0：语法 103、UI 结构 48、路由域 41、客户端模块 15、内联事件/CSP 15、docs 60、公共页样式/CSP 11、后台浏览器 60、后台路由 45、hardening 80、store 67/67、`maxGap=18ms`、恢复 9、商品 schema 23、商品库 9、规则 25、导入 11、smoke 24；ReDoS `elapsed=509ms / maxGap=34ms`。真实 Chrome 登录页 `style-src 'self'`、无 CSP violation/JS 异常，控制台六个 tab 仍可切换。
- 提交 `3f11d5e`（tree `7335dc80c270c59cc72e9bbf4bc5a6521ab3c42d`，parent `58d9835`，9 files / +51 −23），`git push origin main` 成功（`58d9835..3f11d5e`）。CI `47062294826` 两 job success（verify 65s / Docker 13s），日志确认登录页 `style-src 'self'`、后台浏览器 60、公共页门禁、smoke 24。初次重启 8788 后，下一轮浏览器回归发现 P2-46 的 tab 可见性回归（见 P2-46b），不能把这次提交当成最终交付。
- **P2-46b（`ec332f2`，tab 可见性回归修复 + 登录框居中）**：P2-46 把控制台 tab 改成 `.tab-pane{display:none}` / `.tab-pane--active{display:block}`，但 `app.js` 仍用 `style.display=''` 切换；非 dash 面板的 class 仍是 `.tab-pane`，CSS 继续 `display:none`，真实浏览器里 leads / solutions / rules / logs / settings 五个 tab 实际不可见。原 `admin-browser` 只检查 `element.style.display!=='none'`，被内联空值骗过；同时 `.login-wrap` 只写 `margin-top:12vh`，丢了原 `.wrap` 的 `margin:0 auto`，登录框会左对齐。
- 修复：`app.js` 改为 `classList.toggle('tab-pane--active', t===tab)`，不再用内联 `display`；`app.css` 的 `.login-wrap` 改为 `margin:12vh auto 0`。`admin-ui-gate` 48→49 项，新增“tab 切换用 class 而不是内联 display”（同时禁止 `style.display`）；`admin-browser` 的 tab 断言改为 `getComputedStyle(...).display!=='none'`，测真实可见性，不再测内联值。
- 旧代码对照：`3f11d5e` + 新门禁，`admin-ui-gate` **1 项红**（仍用 `style.display`），`admin-browser` **5 项红**（solutions / rules / logs / settings / leads `visible=false`）；证据 `%TEMP%\p246b-old-ui.txt`、`p246b-old-browser.txt`。这条回归是门禁先测出来的，不是上线后靠肉眼猜的。
- `fulltest84.txt` exit 0：语法 103、UI 结构 49、路由域 41、客户端模块 15、内联事件/CSP 15、docs 60、公共页样式/CSP 11、后台浏览器 60、后台路由 45、hardening 80、store 67/67、`maxGap=22ms`、恢复 9、商品 schema 23、商品库 9、规则 25、导入 11、smoke 24；ReDoS `elapsed=507ms / maxGap=35ms`。真实 Chrome 六个 tab 均按 computed display 可见。
- 提交 `ec332f2`（parent `3f11d5e`，4 files / +5 −3）已 `git push`；CI `47063396378` 两 job success（verify 54s / Docker 23s），日志确认 `tab 切换用 class 而不是内联 display`、`tab leads 可切换并渲染`、后台浏览器 60、smoke 24。
- 8788 已重启到 P2-46b，PID `30176`，health `ok / leads 21 / leadsBytes 6796 / fsync on / 49MB`；首页 200 / 63,787B，CSP `style-src 'self'`；`/admin/login` 200 / 705B，CSP `style-src 'self'`，HTML 无 `style=`，6 个 login class 均存在，CSS `/admin/app.css?v=b9783d88dd4b` 200 / 2,972B / `public, immutable`，含 `.login-wrap{max-width:400px;margin:12vh auto 0` 与 `.tab-pane--active{display:block}`，登录脚本 `/admin/login.js?v=b9783d88dd4b` 200 / 629B / `public, immutable`。代码分支实测：控制台 `style-src 'self' 'unsafe-inline'`，登录 `style-src 'self'`。
- 边界：这只收未登录登录页，已登录控制台仍保留 `style-src 'unsafe-inline'`，约 198 处内联 style（6 个 tab 模块）没有迁移；`app.js` 的 CSSOM 写 style 不受 CSP 影响，不能把这次改动当成“后台 CSP 已完成”。登录页无 `noscript` 提示，禁用 JS 时无法提交，这是原有行为；真实 Firefox/Safari、移动端后台、真实云主机/Nginx/Netlify/Cloudflare/Vercel、真实 NAS 恢复、掉电/文件系统损坏/分布式故障仍未验证。

- **P2-47（`2a82a9c`，控制台内联 style 清零 + 后台 CSP 全收）**：P2-46b 只收紧了未登录登录页，控制台仍是 `style-src 'self' 'unsafe-inline'`。逐文件盘点：`app-dash.js` 15、`app-leads.js` 33、`app-logs.js` 13、`app-rules.js` 37、`app-settings.js` 52、`app-solutions.js` 36，合计 186 处 `style=`；另有 `app-core.js` / `app-rules.js` / `app-solutions.js` 的 CSSOM `.style.*` 写入。只要这些路径存在，后台 CSP 就不能全收；把登录页的 strict 分支当成“后台已收紧”会漏掉已登录攻击面。
- 修复：`server/security.js` 的 `adminHeaders(nonce)` 删除 `opts`/`strictStyle` 分支，所有后台页面统一 `style-src 'self';`，注释改为“登录页和控制台都已无内联 style 属性、无 CSSOM style 写入”；`server/admin-shared.js` 的 `html(res,page,nonce)` 去掉 opts；`server/admin.js` 的登录页调用改回 `html(res, ui.loginPage(nonce), nonce)`。`app-core.js` 的 toast 从 `t.style.opacity` 改为 `classList.add/remove('is-visible')`；`app-dash.js` 的统计卡改 `.stat-card` / `.stat-value--*`，趋势柱改内联 SVG `<rect>` 的 `y`/`height`/`opacity` 属性；`app-leads.js` 的搜索/筛选/表头/状态/详情/分页/备注全部类化；`app-logs.js` 用 `.panel--flush` / `.table--compact`；`app-rules.js` 的规则卡/三语字段/错误/结果 chip 全部类化，`errEl.style.display` 改 `classList.toggle('is-hidden')`；`app-settings.js` 的口令/公告/联系方式/信任资质/SLA/保险/备份/导入/扩展位全部类化；`app-solutions.js` 的卡片/三语字段/预览/视觉配置/复选框全部类化，`img.style.*` / `hint.style.*` / `badge.style.color` 全部改 class。`app.css` 从 49 行扩到 194 行，新增 `.stat-*`、`.table*`、`.toolbar*`、`.chip*`、`.rule-*`、`.form-*`、`.sol-*`、`.toast.is-visible`、`.is-hidden` 等组件类。
- 同时修掉两个真实缺陷：`app-rules.js` 原先 `import { api, esc }` 但保存成功分支调用 `toast(...)`，运行时会抛 `ReferenceError`；已改为 `import { api, esc, toast }`，并加源码门禁。`app-solutions.js` 的 `.sol-side` 只靠横向排列，747px 视口下右侧视觉配置被挤出/裁切；改为 `flex-wrap:wrap` 后设置移到预览下方，不再横向溢出。
- 门禁：`admin-inline-gate` 15→19 项，新增“后台 CSP 的 style-src 不含 unsafe-inline”“admin-ui.js 骨架无内联 style 属性”“客户端脚本均无内联 style 属性”“客户端脚本均无 CSSOM style 写入”；`admin-module-gate` 15→16 项，新增“app-rules.js 导入 toast”；`admin-ui-gate` 49 项不变，仍检查骨架/资源/tab class；`admin-gate` 23→24 项，新增控制台 CSP `style-src` 不含 `unsafe-inline`；`public-style-gate` 11→10 项，合并登录/控制台两条分支为“后台 CSP 的 style-src 收为 self”；`admin-browser` 60→61 项，新增“控制台渲染后无内联 style 属性”，用 `document.querySelectorAll('.main [style], #toast[style]').length===0` 实测 DOM，tab 可见性仍用 computed display。
- 旧代码对照（基线 `ec332f2`）：`admin-inline-gate` **3 项红**（CSP 仍 unsafe-inline、6 个 tab 模块仍有内联 style、core/rules/solutions 仍有 `.style.` 写入）；`public-style-gate` **1 项红**；`admin-gate` **1 项红**；`admin-browser` **1 项红**，控制台渲染后 `count=852`；`admin-module-gate` **1 项红**（未导入 toast）。证据 `%TEMP%\p247-old-inline.txt`、`p247-old-public.txt`、`p247-old-admin.txt`、`p247-old-browser.txt`、`p247-old-module.txt`。这些红项分别对应真实代码路径，不是只测新文件存在。
- `fulltest87.txt` exit 0：语法 103、UI 结构 49、路由域 41、客户端模块 16、内联事件/CSP 19、docs 60、公共页样式/CSP 10、后台浏览器 61、后台路由 45、hardening 80、store `67/67`、`maxGap=22ms`、恢复 9、商品 schema 23、商品库 9、规则 25、导入 11、smoke 24；ReDoS `elapsed=502ms / maxGap=33ms`。真实 Chrome 61 项通过，`控制台渲染后无内联 style 属性 [count=0]`，控制台无 CSP violation、无 JS 异常，六个 tab 全部 computed display 可见。静态门禁：`admin-inline` 19/19、`admin-module` 16/16、`admin-ui` 49/49、`public-style` 10/10、`admin-gate` 24/24。
- 视觉检查：生成并查看 dash / leads / logs / rules / settings / solutions 六个全页截图；修复 `.sol-side` 后重新截取方案页顶部，右侧设置不再横向裁切。页面级横向溢出实测：dash / solutions / rules / settings / leads `scrollWidth=747`，logs `762`，均不大于 `innerWidth=762`；线索表本身仍有横向滚动容器，这是表格宽度的既有设计，不是页面级溢出。
- 提交 `2a82a9c`（tree `23a2302cf1ad32ba49203f053b941d62e3b5693e`，parent `ec332f2`，16 files / +396 −214）已 `git push`（`ec332f2..2a82a9c`）。CI `47084039897` 两 job success（verify 49s / Docker 16s），job 名称为“语法 / 自检 / 加固 / 冒烟”和“镜像构建 / 容器页面冒烟”。8788 已重启到 P2-47，PID `21812`，health `ok / leads 21 / leadsBytes 6796 / fsync on / 49MB`；首页 200 / 63,787B，CSP `style-src 'self'`；`/admin/login` 200 / 705B，CSP `style-src 'self'`，无 `style=`，`/admin/app.css?v=52969a2c9667` 200 / 10,226B，`/admin/login.js?v=52969a2c9667` 200 / 629B；HTML 404 404 / 484B / `text/html`，CSP `style-src 'self'`，无 `style=`，带两套版本化公共 CSS；`/api/recommend` POST 200 四字段完整。已登录控制台没有用生产口令重新登录 8788 复测，控制台严格 CSP 由同一代码路径的临时 production server + 真实 Chrome 61 项验证。
- 边界：后台客户端已无 `style=` / `.style.`，但公共侧 `assets/js/map.js` 仍用 CSSOM `style.setProperty()` 写地图变量；CSP 不拦 CSSOM，这和后台内联 style 是两件事。`admin-browser` 仍是 Chromium-only，Firefox/Safari、真实移动端、弱网、真实 CDN/云主机/Nginx/Netlify/Cloudflare/Vercel、NAS 恢复、掉电/文件系统损坏/分布式故障仍未验证；本地 CRLF 与 CI LF 会产生不同资源 `?v=`，多实例没有构建期统一版本或 CDN purge；审计文档仍未跟踪，未提交公开仓库。

- **P2-48（`deea758`，后台配置写操作真实闭环 + 改密死路径接通）**：P2-47 之后，后台浏览器门禁仍只覆盖线索状态/详情/备注；规则保存、设置保存、方案保存没有真实浏览器验证，设置页的“修改口令”卡片虽然渲染了 `#pwsave`，但整个文件没有绑定 `onclick`，按钮点了不产生请求。后端 `/api/admin/password` 已存在并会校验旧口令、写 scrypt、清 cookie；缺的是前端这条运营入口。配置写操作是后台的“造血链路”，不能只靠静态源码和路由测试。
- 修复：`server/admin-ui/app-settings.js` 增加 `pwsave` 处理器：读取旧口令/新口令/确认值（密码不做 trim，避免静默改写），校验旧口令非空、新口令至少 8 位、两次一致、不能与旧口令相同；POST `/api/admin/password`，成功后 toast 并 600ms 跳回 `/admin/login`，失败把后端错误写进 `#pwerr`。这样改密成功后不会继续停留在已失效的会话里。
- 门禁：`_tools/admin-browser.mjs` 61→72 项，新增第 6b 段真实 Chrome：规则测试字段改为 `BROWSER-RULE-SENTINEL|hotel` 后点保存，检查 toast 和 GET `/api/admin/rules` 已落盘；设置公告改为 `BROWSER-SETTINGS-SENTINEL` 后点保存，检查 GET `/api/admin/settings`；方案第一张中文名改为 `BROWSER-SOL-SENTINEL` 后点保存，检查 GET `/api/admin/solutions`；最后改密，检查回到 `/admin/login`、新口令 200、无 CSP violation/JS 异常。`_tools/admin-module-gate.mjs` 16→18 项，新增“app-settings.js 绑定修改口令按钮”“修改口令调用后端并回登录页”；`_tools/README.md` 两个工具索引同步描述。
- 旧代码对照（基线 `2a82a9c`）：`admin-module-gate` **2 项红**（无 `pwsave` 绑定、无改密后端/跳转）；`admin-browser` **3 项红**（`handler=object`、改密后仍停在 `/admin`、新口令登录 403）；规则/设置/方案保存三项在旧代码上本来就绿，说明这组门禁测的是新接线，不是把所有写路径都伪装成新功能。证据 `%TEMP%\p248-old-module.txt`、`p248-old-browser.txt`。
- `fulltest89.txt` exit 0：语法 103、UI 结构 49、路由域 41、客户端模块 18、内联事件/CSP 19、docs 60、公共页样式/CSP 10、后台浏览器 72、后台路由 45、hardening 80、store `67/67`、`maxGap=26ms`、恢复 9、商品 schema 23、商品库 9、规则 25、导入 11、smoke 24；ReDoS `elapsed=502ms / maxGap=32ms`。真实 Chrome 72 项通过，配置写操作无 CSP violation/JS 异常；静态门禁 `admin-module` 18/18。
- 提交 `deea758`（tree `d46a3ca4ed7caff00b011f682fe51c5114527001`，parent `2a82a9c`，4 files / +139 −3）已 `git push`（`2a82a9c..deea758`）。CI `47094490953` 两 job success（verify 58s / Docker 17s）。8788 已重启到 P2-48，PID `5168`，health `ok / leads 21 / leadsBytes 6796 / fsync on / 48MB`；`/admin/login` 200 / 705B，CSP `style-src 'self'`，CSS `/admin/app.css?v=eb202eafcbcb` 200 / 10,226B / `public, immutable`；首页 200 / 63,787B；HTML 404 404 / 484B / `text/html`，CSP `style-src 'self'`，无 `style=`；`/api/recommend` POST 200 六字段（核心四字段 + ref/source）。已登录控制台仍未用生产口令登录 8788 复测；改密链路由临时 production server + 真实 Chrome 验证，避免改生产凭据。
- 边界：这覆盖了规则、公告设置、方案第一张卡和改密，不等同于所有配置字段都端到端覆盖——信任资质表单、通用 JSON 扩展位、备份文件选择导入 UI 仍主要靠静态/路由测试；备份导入的文件选择没有真实浏览器自动化。密码修改后只清当前响应 cookie，其他已登录会话的失效依赖下次请求重新校验 auth 版本/口令哈希，未做多会话并发实测。`admin-browser` 仍是 Chromium-only，Firefox/Safari、真实移动端、弱网、真实部署/NAS/掉电恢复仍未验证。

- **P2-49（`9269598`，备份导入 UI 的确认/取消/重载闭环）**：P2-48 已把规则、公告、方案、改密接通，但备份导入仍只做“读文件 → 确认 → POST → 写一行提示”。成功后 `settings/rules/solutions/leads` 已经换成新数据，当前 tab 的 `cur`、`solData`、规则快照仍是旧值；用户下一次点保存会把旧快照写回，等于静默回滚恢复结果。取消导入也不清空 `<input type=file>`，同一文件再次选择不会触发 `change`，无法重试；`FileReader.onerror` 没有反馈。
- 修复：`server/admin-ui/app-settings.js` 的导入 handler 捕获 `input`；增加 `FileReader.onerror`；JSON 解析失败、确认取消、导入失败都清空 `input.value`；导入成功显示 counts + “正在刷新…”，900ms 后 `location.reload()`。整页重载是刻意选择：导入会同时换掉四个域的数据，逐个 tab 清缓存容易漏；低频人工恢复操作，用一次完整重载换取“所有 tab 必然从新数据重建”。
- 门禁：`_tools/admin-browser.mjs` 72→78 项，新增第 6c 段：真实 Chrome 从 `/api/admin/export` 取备份、Node 写入临时 JSON、CDP `DOM.setFileInputFiles` 注入 `#impfile`；第一次把 `confirm` 覆盖为 false，断言确认文案出现、文件输入清空、设置仍是旧值；第二次覆盖为 true，断言完成提示、页面 `navigation.type=reload`、重载后设置页显示 `BROWSER-IMPORT-SENTINEL`。`_tools/admin-module-gate.mjs` 18→20 项，新增“导入成功后整页重载”“导入取消或失败清空文件输入”；`_tools/README.md` 同步索引描述。
- 旧代码对照（基线 `2a82a9c`）：`admin-module-gate` **4 项红**，其中 2 项是 P2-48 改密旧账、2 项是 P2-49 导入重载/清空；`admin-browser` **7 项红**，其中 3 项是 P2-48 改密旧账、4 项是 P2-49 导入（取消后文件值仍在、同文件二次选择不触发、无 reload、重载后仍显示旧设置）。证据 `%TEMP%\p249-old-module.txt`、`p249-old-browser.txt`。这说明新门禁确实测到了导入路径的真实回归，而不是只测“按钮存在”。
- `fulltest91.txt` exit 0：语法 103、UI 结构 49、路由域 41、客户端模块 20、内联事件/CSP 19、docs 60、公共页样式/CSP 10、后台浏览器 78、后台路由 45、hardening 80、store `67/67`、`maxGap=24ms`、恢复 9、商品 schema 23、商品库 9、规则 25、导入 11、smoke 24；ReDoS `elapsed=504ms / maxGap=33ms`。真实 Chrome 78 项通过，导入测试的实际 counts 为 `settings:1 / rules:4 / solutions:11 / products:0 / leads:1 / leadLines:1`，确认取消不写数据，确认后 reload 且 UI 显示导入值。
- 提交 `9269598`（tree `3496e2dabddc9dbcd2c459ac4b6060f26220eca3`，parent `deea758`，4 files / +89 −8）已 `git push`（`deea758..9269598`）。CI `47096043317` 两 job success（verify 58s / Docker 15s），日志确认 `导入成功后整页重载`、`导入前必须确认且取消不写数据`、`重载后设置页显示导入值`，以及后台浏览器完整执行。8788 已重启到 P2-49，PID `34796`，health `ok / leads 21 / leadsBytes 6796 / fsync on / 50MB`；`/admin/login` 200 / 705B，CSS `/admin/app.css?v=4748f2034be9` 200 / 10,226B / `public, immutable`；首页 200 / 63,787B；HTML 404 404 / 484B，CSP `style-src 'self'`，无 `style=`；`/api/recommend` POST 200，六字段返回。
- 边界：浏览器导入测试使用的是本系统导出的合法备份，并只改公告字段做哨兵；没有覆盖超大备份（接近 `IMPORT_MAX_BYTES`）、磁盘满/写入中断、损坏 JSON、`FileReader` 读取失败的真实浏览器路径，也没有验证导入后 900ms 内用户关页/断网的行为。重载会丢未保存的编辑，这是覆盖式恢复的预期代价，但 UI 没有二次提示“未保存修改会丢失”；确认文案只说明覆盖数据。Chromium-only、Firefox/Safari、移动端、真实部署/NAS/掉电恢复仍未验证。

- **真实缺口 A（`54e243d`，2026-12-03；后续 `fba7378`/`8fab8b3`/`2844128` 只改门禁脚本）**：P2-49 之后如果继续按编号找问题，会自然去找“下一个 P2-50/监控/覆盖率”，但真正会丢线索、能被接管、会让客户不敢信的三件事仍在主流程上：
  1. **表单失败仍提示成功**。`assets/js/main.js` 的 `submitContact(payload).then(done(true)).catch(done(true))` 在 `/api/contact` 404/500、断网、静态托管没有 API 时都会走成功 toast；`done(ok)` 只在成功时清草稿，但 toast 文案始终是“已收到”。README 又明确写 Vercel/Netlify/Cloudflare 静态部署没有 `/api/*`，这条链路会把“线索没进库”伪装成“提交成功”。
  2. **后台固定默认口令**。`server/auth.js` 在非 production 下 `fallback='summon2026'`，`assertConfigured()` 只在 `config.PRODUCTION` 时拒绝启动；空 `DATA_DIR`、不设 `NODE_ENV`、不设 `ADMIN_PASSWORD` 的临时实例实测 `/api/health` 返回 `auth.source=default`，`POST /api/admin/login` 用 `summon2026` 返回 200。`/api/health` 还把 `auth.source` 公开给公网，等于告诉攻击者当前是默认口令。
  3. **IP 盐是固定值**。`server/contact.js` 的 `IP_SALT = config.IP_SALT || 'summon-mecha-default-salt'` 让隐私页“IP 哈希不可还原”的承诺在默认部署下不成立；拿到线索文件的人可以对常见 IP 段做彩虹表。
- 修复：
  - 表单：`done(ok)` 只在 `ok` 时清草稿、关弹窗、显示成功；失败时 `done(false)` 保持弹窗打开、保留输入、显示 `#formErr` 表单级错误和失败 toast，并在错误文案里给出当前语言的业务/合作邮箱（`mailto:` 链接）。中文用 `3402880260@qq.com`，英/日用页面上的 `hello@summonmecha.com`；三语新增 `toast.fail` / `toast.failPartner` / `modal.fail` / `modal.failPartner`。3 个首页加 `<p id="formErr" role="alert" hidden>`，`site.css` 加 `.form__err`。
  - 后台：删除 `summon2026` 回退；`assertConfigured()` 在 production 无 env/无 `admin.json` 时拒绝启动，development 无口令时用 `crypto.randomBytes(18)` 生成一次性随机口令、`crypto.scryptSync` 落盘为 `admin.json`，只在启动日志打印一次；`checkPassword()` 没有已配置口令时直接 false；`/api/health` 删除 `auth` 字段，认证现状移到登录后的 `/api/admin/auth`（`source=env/file`、`algo`、`N`）。
  - IP 盐：未配置 `IP_SALT` 时在 `DATA_DIR/ip-salt` 生成 32 字节随机盐并持久化（本次生产文件 64 hex 字符），写失败才退回进程内临时盐并打错误日志。
- 门禁：新增 `_tools/contact-failure-browser.mjs`（真实 Chrome，静态服务器把 `/api/contact` 固定返回 500；打开弹窗、填表、提交；断言弹窗不关闭、`#formErr` 可见、错误文案含失败语义与邮箱、toast 不含成功文案、输入仍保留）。`admin-gate.mjs` 改为：production 无口令/损坏文件启动失败；env 与 file 登录后 `/api/admin/auth` 分别显示 `source=env/file`；公网 health 无 `auth`；development 生成一次性口令、`summon2026` 返回 403、生成口令可登录且落盘 scrypt。`auth-regress.mjs` 的 `health.auth` 断言改走 `/api/admin/auth`。`package.json`/`_tools/README.md` 纳入新门禁。
- 旧行为对照：`node _tools/contact-failure-browser.mjs` 在当前代码 6/6 通过；用 `SITE_ROOT=%TEMP%\sm-p248-base` 指向旧 `2a82a9c` 工作区时 **6 项全红**——弹窗被关闭、`#formErr` 不存在、没有失败文案/邮箱、toast 仍是“已收到你的需求”、输入已清空（证据 `%TEMP%\p250-old-contact.txt`）。`admin-gate` 旧 `auth.js` 的 `summon2026` 可登录、`/api/health` 暴露 `auth.source=default` 两项会被新门禁直接判红。
- `fulltest92.txt` exit 0：语法 104、UI 结构 49、路由域 41、客户端模块 20、内联事件/CSP 19、docs 61、公共页样式/CSP 10、后台浏览器 78、联系表单失败路径 6、后台路由 45、hardening 80、store `67/67`、`maxGap=29ms`、恢复 9、商品 schema 23、商品库 9、规则 25、导入 11、smoke 24；ReDoS `elapsed=510ms / maxGap=32ms`。浏览器测试曾在 CI 因 Chrome 语言为英文、断言硬编码“提交失败”而红 2 项，`fba7378` 改为中/英/日失败语义匹配；导入完成提示在 CI 因 600ms 固定等待与 900ms reload 竞态而红 1 项，`8fab8b3` 改为轮询提示后再断言 reload；`2844128` 让联系表单门禁支持 `SITE_ROOT` 并容忍旧页没有 `#formErr`，用于旧代码对照。
- 提交：`54e243d`（tree `…`，parent `9269598`，30 files / +419 −83）已 push；`fba7378`（1 file / +4 −2）、`8fab8b3`（1 file / +12 −5）、`2844128`（1 file / +4 −3）、`f266d5a`（README 口令轮换/备份哈希风险，1 file / +6 −5）、`0218693`（README 记录 11/28 旧快照默认哈希，1 file / +1 −1）随后 push。CI `47118206704` 两 job success（verify 63s / Docker 35s）；文档提交后 CI `47119541310` 两 job success（verify 64s / Docker 16s），日志确认语法 104、docs 61、后台浏览器、联系表单失败路径、hardening 80、smoke 24。8788 已重启到 `54e243d`，PID `34400`，health `ok / leads 21 / leadsBytes 6796 / fsync on / 49MB`，公网 health 无 `auth`；`server/data/ip-salt` 已生成；首页 200 / 63,852B，`site.css?v=76b8fd109e2c` 200 / 71,326B / `public, immutable`；`/admin/login` 200 / 705B，`app.css?v=4748f2034be9` 200 / 10,226B；HTML 404 404 / 484B / `text/html`；`/api/recommend` POST 200 / 658B。
- **生产口令轮换（2026-12-03 13:44 UTC）**：仅改代码不够——生产 `server/data/admin.json` 是历史文件，实测 `POST /api/admin/login {"password":"summon2026"}` 仍返回 200。已用 `auth.setPassword('summon2026', 新随机口令)` 把该文件重写为新的 scrypt hash，新口令 24 位、只在 `server/data/admin-password-reset.txt` 保存（`server/data` 已 gitignore，不在镜像/静态包内），重启 8788 清除内存会话。轮换后实测：旧 `summon2026` 返回 403，新口令 200，登录后 `/api/admin/auth` 返回 `source=file / algo=scrypt / n=32768`。**残余**：`server/data/backup` 里 28 份旧快照中 11 份的 `admin.json` 仍匹配 `summon2026`；手工把旧快照拷回 `server/data` 会带回默认口令。备份恢复流程必须禁止直接覆盖 `admin.json`，或对旧快照做一次性口令重写；本次最初未删除/改写，2026-12-03 收尾时已把 27 份快照的 `admin.json` 全部移除（见真实缺口 B）。
- 边界：失败表单现在会明确失败，但静态 `dist/` 仍然没有 `/api/contact`，访客只能走邮件兜底，线索不会自动入库；要真正获客，生产必须跑 Node/Docker，或给静态站接一个真实表单后端。默认口令已移除，但没有口令强度策略、登录二因素、会话并发失效；旧线索哈希仍用旧盐，不能和新盐做同表关联。IP 盐持久化在 `DATA_DIR`，容器重建若丢卷会换盐，旧哈希不可关联但也不会泄露 IP。联系表单门禁只覆盖 Chromium 和 500 响应，未覆盖超时、CSP 拦截、邮件客户端不可用；移动端/真实静态托管未测。

---

### 真实缺口 B：备份把“认证凭据”当成了“业务数据”（`b530b4a`，2026-12-03）

- **问题不是某份旧文件，而是备份模型**。`server/store/snapshot.js` 原先把 `admin.json` 和 `leads.jsonl`、`settings.json`、`rules.json`、`solutions.json`、`products.json` 一起拷进 `DATA_DIR/backup/snap-<时间>/`。口令轮换只改了当前 `DATA_DIR/admin.json`，但 28 份历史快照里仍有 11 份保存着能通过 `summon2026` 的旧 scrypt hash。只要有人按“把快照目录拷回 DATA_DIR”做恢复，就会把默认口令重新带回生产。
- **修复**：快照文件清单剔除 `admin.json`，只备份业务数据；`snapshot.js` 注释、`README` 第 10.5 节、`_tools/README.md` 同步为“快照不含 admin.json，恢复数据不应回滚认证；更早的外部/离线副本可能仍含历史 admin.json，恢复时不要覆盖当前 `DATA_DIR/admin.json`；恢复后若无 admin.json，用 `ADMIN_PASSWORD` 启动或 `npm run admin:reset` 重设”。`store-regress.mjs` 在快照前写入 dummy `admin.json`，新增断言“快照不复制 admin.json（口令哈希不进数据备份）”；存储层断言从 67 增至 68。
- **验证**：`fulltest93.txt` exit 0，`store 68/68`；8788 重启到 `b530b4a`，PID `33052`，health `ok / leads 21 / leadsBytes 6796 / fsync on / 49MB`；启动快照 `snap-2026-12-03T13-54` 文件为 `leads.jsonl / rules.json / settings.json / snapshot.json / solutions.json`，`adminExists=False`。CI `47120644709` 首跑因 `Chrome DevTools 未就绪` 失败（基础设施抖动，不是断言失败），重跑后两 job success（verify 64s / Docker 18s）；恢复说明提交后 CI `47121768932` 两 job success（verify 67s / Docker 20s）。生产登录实测：旧 `summon2026` 返回 403，`admin-password-reset.txt` 第 2 行 24 位新口令返回 200。
- **收尾（2026-12-03）**：已把 27 份历史快照中的 `admin.json` 全部删除，`server/data/backup-credential-purge.json` 记录每份的 snapshot / bytes / sha256；复查 `remainingAdminInBackup=0`，当前 `DATA_DIR/admin.json` 未动。至此本机备份内不再有口令哈希，含 11 份旧默认 hash。更早的外部/离线副本不在本机，恢复时仍须跳过 `admin.json`。

---

### 收尾：把还能结构化的残余关掉（`222b5ad`，2026-12-03）

- **历史快照口令哈希清零**：`server/data/backup` 的 27 份 `admin.json` 全部移除；28 份快照（含新快照 `snap-2026-12-03T14-24`）复查 `backupAdminTotal=0`。当前 `DATA_DIR/admin.json` 未动；旧 `summon2026` 仍 403，`admin-password-reset.txt` 第 2 行 24 位新口令仍 200。`backup-credential-purge.json` 只记录 snapshot / bytes / sha256，不保存明文或口令哈希。
- **Hero 不再首屏空白**：`main.js` 的 `VID_SEGMENT` 从 `{0,15}` 改为 `{9,15}`，跳过源片前 9 秒过曝白；保留 Hero 视频、白蒙版和 3 秒停留，没有删视频、没有改素材。白色蒙版导致的高调片偏淡仍是设计取舍，不是“空白”故障。
- **信任页有可核验入口**：生产 `settings.json` 增加 `trust.verify` 三条官方入口——国家企业信用信息公示系统、信用中国、工信部 ICP/IP/域名备案系统；`trust.entity` 原有主体信息保留。`credential` / `cases` / `team` 仍为空，页面按空值隐藏并显示中性“待补充”，没有编造证书、案例或团队。
- **英日页面清理**：三个首页删掉重复的硬编码中文 `.skip-link`（它指向 `#solutions`，不是主内容），保留本地化 `.skip` 指向 `#main`；`en/index.html`、`ja/index.html` 的 `meta keywords` 改为英/日关键词。`i18n-lock` 漂移 0，`i18n-text` 不一致 0，`i18n-meta` 问题 0。
- **后台不再冲掉三语核验标签**：`trust.verify` 的 `label` 是 `{zh,en,ja}` 对象，而旧后台编辑器按字符串取值，会把对象显示成 `[object Object]` 并在保存时覆盖英文/日文。`app-settings.js` 现在首屏取 `.zh`，输入只更新 `.zh`，保留 `.en` / `.ja`；新增 verify 行也初始化为三语对象。
- **验证**：`fulltest95.txt` exit 0；语法 104、docs 61、后台浏览器 78、联系表单失败路径 6、hardening 80、store 68/68、恢复 9、smoke 24；CI `47125216555` verify 63s / Docker 16s，后台标签修复 run `47126261387` verify 56s / Docker 16s，均两 job success；8788 PID `32760`，health `ok / leads 21 / leadsBytes 6796 / fsync on / 49MB`；首页 200 / 63,788B，`trust.html` 200 / 20,154B，`main.js` 200 / 48,282B；后台资源版本 `ef9cdaa27552`。

**仍未闭环、且不应靠猜补齐的**：

1. **生产拓扑**仍未正式拍板：当前 8788 跑 Node；静态 `dist/` 没有 `/api/contact`，表单只会诚实失败并给邮箱兜底，线索不会自动入库。要稳定获客，必须确定 Node/Docker 托管，或给静态站接真实表单后端。
2. **Hero 授权**：唯一来源记录是 README 的 Figure AI《Introducing Figure 03》；没有 Figure 的书面授权/商用许可材料。用户已决定保留视频，但上线前仍需法务确认，不能把“保留”当成“已授权”。
3. **信任页事实**：`credential`（资质证书）、`cases`（客户案例）、`team`（团队）需要真实证书编号、客户授权案例、成员履历；没有材料就只能保持隐藏，不能用占位符。
4. **线索通知/异地备份/24 个月留存**：`NOTIFY_WEBHOOK_URL` 默认空；`OFFSITE_DIR` 需手工配置，无定时任务；隐私政策写“24 个月保留”但无自动清理。三者都是运营流程，不是前端能单独完成的。
5. **法律文本与对外数字**：条款/SLA/隐私仍是待法务审核草案；“6 国 51+ 城”“100+ 机型”“24/7”没有台账/证据，不能当既成事实对外承诺。
6. **账号安全**：已移除固定默认口令，但没有口令强度策略、登录二因素、后台会话并发失效；这些是下一阶段安全增强，不影响当前单管理员上线，但不能宣称“企业级账号安全已完成”。





