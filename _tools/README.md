# `_tools` 索引

这里不是“杂物间”，而是这个仓库的可重复验证层。`npm test` 会跑第一组里的门禁/回归；
其余是运维、截图、一次性迁移或兼容脚本，按需手动执行。

新增或删除 `_tools` 下的文件时，必须同步本表——`docs-gate.mjs` 会检查每个文件至少出现一次。

## 1. CI / 门禁 / 回归（`npm test` 自动）

| 文件 | 用途 |
|---|---|
| `syntax-check.mjs` | 递归 `node --check` 所有服务端/工具/浏览器脚本 |
| `store-module-gate.mjs` | store 子模块边界、导出面、`store.js` 行数上限 |
| `http-gate.mjs` | 公共 JSON/HTML 发送、body 超限、CSP 分流、Range |
| `admin-ui-gate.mjs` | 后台 HTML 骨架、按 tab 拆分的控制台脚本、资源鉴权标记、内容版本与缓存头、app-core importmap |
| `admin-route-gate.mjs` | 后台入口按线索/数据/配置域拆分、公共层/UI 资源/规则校验分层、行数上限 |
| `admin-module-gate.mjs` | 后台客户端 ES module 入口、七个 tab 动态 import、动态 import 继承 `?v=` 版本、tab 模块 import/export、失败面板/重试参数、规则保存 toast 导入、修改口令按钮绑定/后端/回登录页、备份导入成功后重载与取消清空文件输入、无 window 全局函数 |
| `admin-inline-gate.mjs` | 后台无内联事件属性/javascript: URL，CSP 关闭 script-src-attr，线索事件委托完整 |
| `docs-gate.mjs` | README 目录树与 `_tools` 索引不漂移 |
| `ci-gate.mjs` | CI 只跑 `npm test`，关键门禁不得从 package 消失 |
| `asset-version.mjs` | HTML/CSS 本地资源解析与 SHA256 内容哈希（LF 归一，`bump` / `check` 共用） |
| `check.mjs` | HTML/资源/页面基础检查 |
| `deploy-manifest.mjs` | Dockerfile COPY 清单覆盖所有公开页面 |
| `package-static.mjs` | 生成/校验 `dist` 发布包 allowlist |
| `repo-hygiene.mjs` | 脚手架备份、未引用资源、仓库卫生 |
| `gen-guides.mjs` / `guide-content.mjs` | 合作与场景指南三语源文、静态页和 sitemap 生成与比对 |
| `gen-doc-lang.mjs` | 法务页三语生成与 `--check` |
| `i18n-lock.mjs` | 三语结构锁 |
| `i18n-text.mjs` | 三语文案一致性 |
| `i18n-meta.mjs` | 三语页面元信息、分享摘要、首页问答和默认方案卡与结构化数据的一致性 |
| `url-gate.mjs` | URL / sitemap / 页面闭环 |
| `offsite-backup.mjs` | 异地备份与 `--self-test` |
| `config-gate.mjs` | 环境变量、`.env.example`、compose 三处对齐 |
| `legacy-restore.mjs` | test 合成移交目录专用。在停服排空后传入 snapshot.json 绝对路径和独立批准的原字节 SHA-256，只还原到独立临时隔离副本，禁止用于启动或回灌 |
| `legacy-handover.mjs` | 合成专用。停服排空后以绝对文件路径和独立批准的 SHA-256 登记一项写入移交，限定 test 临时目录与受控实例，见 docs/global-pc/legacy-writer.md |
| `legacy-projection.mjs` | 在独立目录以 `node _tools/legacy-projection.mjs <合成快照目录>` 读取带 synthetic 标记的 snapshot.json，按档案顺序折叠。输出清单与源端受限原因分开，禁止连接线上实例或拷入真实数据 |
| `pc-release-matrix.mjs` | 获准后在独立测试副本以 NODE_ENV=test 和 PC_MATRIX_APPROVED=isolated 提供 Node、断后端、静态包三个本地 Origin。仅限 127.0.0.1 非特权端口，前两实例开启六入口。检查 27 页、静态回退和动态入口，不覆盖浏览器验收 |
| `static-allowlist.mjs` | 公开静态文件 allowlist |
| `public-style-gate.mjs` | 公共 CSP `style-src 'self'`、27 页无内联样式、404 走公共 CSS、后台 unsafe-inline 残余显式化 |
| `hardening.mjs` | 安全头、路径、限频、畸形输入回归（80 项） |
| `html-cache-gate.mjs` | HTML ETag / 变体缓存签名 |
| `store-regress.mjs` | 线索写入、归档、快照、恢复、轮换回归（68 项） |
| `restore-test.mjs` | 快照/恢复自测 |
| `restore-regress.mjs` | 3000 条热线索的恢复回归 |
| `auth-regress.mjs` | 口令哈希、Cookie、登录桶回归 |
| `admin-gate.mjs` | 后台口令生产边界 + UI 资源鉴权 + 版本化资源缓存行为 |
| `admin-browser.mjs` | 真实 Chrome：ES module、入口/样式/app-core 内容版本、首屏懒加载、tab 失败隔离/重试、CSP nonce、script-src-attr=none、登录、SPA、线索事件委托、规则/设置/方案保存落盘、商品库预演/正式同步/官网差异保存/恢复主库值/审计、修改口令后回登录页、备份文件导入确认/取消/重载、公共首页 CSP/地图延迟 |
| `contact-failure-browser.mjs` | 真实 Chrome：`/api/contact` 返回 500 时弹窗不关闭、输入不丢、显示“提交失败”和邮箱兜底，不再伪装成功 |
| `admin-routes.mjs` | 后台 45 项路由回归（含导入规则/商品字段校验、商品 4MB/1000 条上限、rules result 单字段 2000 字符、非法正则 worker 拒绝、pretty 落盘字节与 body 余量、settings 256KB 上限、导出拒绝超限商品库） |
| `admin-products-gate.mjs` | 后台商品库域路由 33 项（鉴权 / dry-run 不落盘 / apply / 隔离与 diff / 隔离占比进 status.health / 空源 422 / fixture 名白名单 / overrides 白名单与孤儿 / 导出随包 / 回滚 / 导入往返 / 审计 / apply 闸门 403） |
| `import-tx-regress.mjs` | 导入事务 journal/恢复 11 项 |
| `product-schema-regress.mjs` | 商品 schema 单一真相 23 项（三语/四字段/id/qty/scenarios/dailyRate；1000 条 / 4MB / 单字段长度上限） |
| `products-contract-gate.mjs` | main 商品契约 → 官网 catalog 适配门禁 12 项（三语/缺字段隔离/重复 SKU/字符串价格拒绝/坏 payload） |
| `products-overlay-gate.mjs` | base + overrides 合并门禁 16 项（官网覆盖/隐藏/孤儿/siteOnly/坏覆盖回退 base/diff） |
| `products-overlay-runtime-gate.mjs` | `PRODUCTS_OVERLAY` 运行时门禁 6 项（开关关行为不变 / 开关开 effective 生效 / base 缺失回落 / base 损坏推荐 500 / 改 overrides 免重启 / overrides 损坏按空覆盖） |
| `ai-provider-harness.mjs` | 门禁子进程专用 IPC，隔离远程诊断与公开请求 |
| `advisor-browser.mjs` | 由 admin-browser 执行小召三语、单次请求、并发、故障和 file:// 回归 |
| `advisor-operations-browser.mjs` | 由 admin-browser --evidence-only 或 --operations-only 调用，使用空目录验收运营表单 |
| `advisor-consent-browser.mjs` | 由 admin-browser --model-only 调用，使用本地返回值验收三语选择与模型建议 |
| `project-followup-browser.mjs` | 由 admin-browser --followup-only 调用，实测项目首联、报价、阶段回退、组合筛选和 CSV |
| `advisor-gate.mjs` | 小召三语评估、首页 9 条示例回放与业务断言（单独运行，合成资料与临时目录） |
| `advisor-replay.mjs` | 72 条三语真实咨询回放与 8 项模型防护，使用固定空目录与临时数据 |
| `advisor-knowledge-gate.mjs` | 合成目录与资料测选型、技能覆盖、整段档期及参考费用 |
| `advisor-model-gate.mjs` | 回环模拟顾问模型，验证语义防护、独立配置、协议、降级、选择和配额 |
| `advisor-metrics-gate.mjs` | 隔离 HTTP 验证咨询事件白名单、隐私信号、去重、限频、保留期与故障隔离 |
| `advisor-metrics-browser.mjs` | 由 admin-browser --metrics-only 调用，实测可见卡片、初案、确认、建单和采集掉线 |
| `advisor-conversion-fixture.mjs` | 临时服务的 10 个有效项目、三个中断阶段与独立会话统计样本 |
| `advisor-entry-browser.mjs` | 由 admin-browser --entries-only 调用，覆盖三语视口、目录和设备接入、长文本、键盘与返回 |
| `advisor-suite.mjs` | `npm test` 内的小召专项检查，统一运行项目写入、资料、模型、转化和 Chrome 任务卡 |
| `advisor-release-gate.mjs` | 回环模拟公开增强、关闭增强、本地咨询及人工交接，验证重启后原项目可查、可导出 |
| `project-payload-gate.mjs` | I02 项目提交校验，真实联系路由和隔离 JSONL，覆盖 400、413、202 与旧表单兼容 |
| `ai-adapter-gate.mjs` | AI provider 适配与公开入口零外发门禁（假上游不联网：契约四段式 / main 现有格式映射 / 缺字段·版本不符·机型不在目录拒绝 / 超时 / 5xx 重试 1 次 / 坏 JSON / 401·404·429 / 熔断 / `local` 开关 / `auto` 顺序 / 不透传 answer·machines） |
| `media-proxy-gate.mjs` | 主库图片代理门禁 31 项（假主库不联网：URL 改写白名单 / 200 与安全头 / 缓存与 304 / HEAD / 前缀外 403 / 穿越 400 / SVG 415 / 超大 413 / 404·超时·302 降级占位 / 关闭态 404 / CSP 不新增外部域名 / 私网判定） |
| `observability-gate.mjs` | 可观测性门禁（回退率·p50/p95 聚合 / provider 归一 / 商品库库龄·隔离·孤儿（临时 DATA_DIR 真实读盘）/ 隔离适配器远端全挂时回退率 100% 与公开请求零外发 / 日志不含 need 原文与 token / 图片代理计数 / 仓库无 sk-·pat_ token 形态） |
| `products-gate.mjs` | 手工商品库启动门禁 9 项（缺失/null/空库放行，损坏/字段不完整/超 4MB 时推荐 500 但静态页可用，同 mtime/size 替换刷新缓存） |
| `rules-gate.mjs` | rules.json 缓存/规模/结构/显式失败 25 项（同 mtime/size 替换、损坏/非数组/坏条目/result 缺字段/单字段超 2000 字符、50 条/500 字符/256KB 上限、非法正则由 worker 报错、主线程编译探针、后台规则 worker 编译、同签名编译复用、ReDoS 超时隔离、公开路径缓存、超时降级只缓存 30 秒、修复后恢复） |
| `instance-gate.mjs` | 单实例锁与残留锁回收 |
| `smoke.mjs` | 线上/容器冒烟（24 项） |

## 2. 运维 / 数据 / 备份

| 文件 | 用途 |
|---|---|
| `archive-drill.mjs` | 30MB 归档演练，验证轮换/恢复边界 |
| `bump.mjs` | 按目标文件 SHA256 重写 HTML/CSS 资源版本，自动补缺失 |
| `reset-admin.mjs` | 重置后台口令哈希（人工应急） |
| `sync-products.mjs` | **legacy**：从商品源同步 `products.json`（旧单库路径，不认 base/overrides）；含 `--self-test`（映射/整包校验/4MB·1000 条/字段长度上限/原子写）。覆盖层模式请用 `sync-catalog.mjs`，两者不要同时使用 |
| `sync-catalog.mjs` | 主库目录 → `products.base.json`（覆盖层模式）：默认 fixture + dry-run，`--apply` 才写；`--source=http` 读 `MAIN_CATALOG_URL/TOKEN`；`--status/--history/--rollback=<file>`；含 `--self-test`（dry-run 不落盘 / apply / 历史保留 3 份 / 回滚 / 失败不落盘 / 进程内+文件锁 / 死进程锁回收）。永不触碰 overrides |
| `fixtures/main-catalog.*.json` | 主库契约 fixture（valid / partial / empty）与 `main-ai.valid.json`；`docs/MAIN-CONTRACT.md` 是契约正文 |
| `products.sample.json` | 商品库样例数据 |
| `i18n-baseline.json` | i18n 结构漂移基线 |
| `pending-copy.zh.json` | 待翻译/待确认文案提案 |

## 3. 截图 / 视觉

| 文件 | 用途 |
|---|---|
| `shot.mjs` | CDP 截图（真机视口仿真 + 截图前执行交互） |
| `make-shot-page.mjs` | 生成截图用临时页 `_shot.html` |
| `shots.sh` | 批量截图到 `.shots/` |
| `filmstrip.html` | 截图结果并排审阅页 |
| `findseam.mjs` | 循环视频接缝/亮度度量 |
| `findloop.mjs` | 视频循环选点与 MAE 对比 |
| `retint-art.mjs` | 换主题时刷新 `.art--*` 合成视觉底色 |
| `wire-images.mjs` | 把图片槽位批量写进 HTML |
| `probe.mjs` | 旧版 CDP 探针，与 `shot.mjs` 仅差 3 行；候选删除，日常截图用 `shot.mjs` |
| `probe-video.sh` | 探测 Pexels 视频 CDN 的真实文件名 |

## 4. 手动 / 一次性 / 兼容

| 文件 | 用途 |
|---|---|
| `bench-compare.mjs` | 与旧实现做基准对比，保留作审计证据 |
| `check-i18n.mjs` | 旧版 i18n 检查；当前以 `i18n-*.mjs` 为准 |
| `gen-lang.mjs` | 手动生成 `/en/index.html`、`/ja/index.html`（需本地 8788）；法务页用 `gen-doc-lang.mjs` |
| `scope-sync.js` | 一次性文案范围同步脚本，已执行；保留作变更记录，候选归档/删除 |
| `sol-test.mjs` | 后台场景方案编辑器手动 E2E 截图验证，保留 |

## 双区 PC 隔离验收

| 文件 | 用途 |
|---|---|
| `global-pc-lab.mjs` | 在官网根目录执行 `node _tools/global-pc-lab.mjs`。仅复制 Git 跟踪的源码，另建独占数据目录、输出、浏览器目录和本地模拟上游，检查错误目录与重复锁，结束后回收本批临时目录 |
| `global-pc-baseline.mjs` | 在官网根目录执行 `node _tools/global-pc-baseline.mjs 官网根 核心后端/qa/global-pc 独立证据目录`，使用同一批浏览器依赖与临时服务，记录静态列表、三语旧入口、咨询重试、小召及官网后台。环境变量见核心 MOBILE.md |
| `global-pc-entry.mjs` | 从核心 QA 的 gateway.mjs 调用。在独立官网副本验证新前缀、双区转发、会话、跨区拒绝、故障与关闭，旧端只允许本地模拟上游 |
| `pc-product-detail.mjs` | 在官网根目录执行 `node _tools/pc-product-detail.mjs 核心仓库根目录 仓库外空目录`，使用合成商品和本地模拟接口，检查三语商品详情、默认展示地区、服务地选择、超量拒绝和游客结算预览。输出截图和 `detail.json`，不提交订单或付款 |
| `global-pc-load.mjs` | `node _tools/global-pc-load.mjs 官网根 核心后端/qa/global-pc 独立证据目录`，仅在全新副本采集旧页面和本地小召分布，重启同批测试服务并复查咨询和会话 |
| `global-pc-guard.cjs` | 专用子进程在加载旧服务前校验目录、账号、端口、上游与变量白名单。限定回环监听和模拟上游，保留旧实例锁，正常退出后验证释放 |

### 双区小召对照

原有专项和 72 条三语旧版回放保持不变。确认验收后可设置 `PC_ADVISOR_AUDIT=isolated`，用标准输入向 `advisor-suite.mjs` 追加隔离记录，或单独执行 `node _tools/advisor-replay.mjs --compare-pc`。新工具 `pc-advisor-contract.mjs` 不访问网站或经营库。输入是上限 8 MiB 的 JSON，source 为 isolated-synthetic-v1。turns 为 test-cn 和 test-a 各 72 条空目录录制结果，含 market、lang、id、原样本 utterance、AI01 response 和同键 repeat。handoffs 按市场保存提交前后计数、收件与断网重试回执、限流、拒绝模型、撤回和越区结果，字段见工具。禁止真实会话及联系方式。对照器列出差异字段，须另核实服务地、事实与待补项。仅成功生成草稿不计受理，IN01 受理不计成交。
