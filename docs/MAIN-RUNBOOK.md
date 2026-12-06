# MAIN-RUNBOOK — 官网对接 main 的运行手册

> 适用版本：`PLAN-2026-12-04.md` v0.8（WP0–WP7 已落地）。
> 前提：**本手册只操作官网（`D:\召唤机甲-全球官网`）**，不写、不改 main 仓库；main 只作为商品主库与 AI 底座的只读来源。
> 所有主库地址与 token 只在服务端 `server/config.js` 读取，绝不下发前端、绝不进日志。

---

## 1. 开关总表（只有这些键是真实生效的）

| 键 | 默认 | 作用 | 关掉/回退方式 |
|---|---|---|---|
| `PRODUCTS_OVERLAY` | `0` | `1` = 前台与 AI 读「`products.base.json` + `products.overrides.json`」合并结果；`0` = 仍读旧 `products.json` | 设回 `0` + 重启，立即回到旧库（base/overrides 文件原样保留） |
| `PRODUCTS_SYNC_ALLOW_APPLY` | `0` | `1` = 后台「立即同步 / 回滚」可以真正写盘；`0` = 后台只能预演（dry-run） | 设回 `0` + 重启；CLI 的 `--apply` 不受此闸门限制 |
| `MAIN_CATALOG_URL` | 空 | 服务端拉取主库目录的地址（`GET .../api/platform/website/catalog`） | 清空即不能选 http 源，只能用 fixture |
| `MAIN_CATALOG_TOKEN` | 空 | 上面那个地址的只读 token | 清空 + 重启；旧 token 在 main 侧作废 |
| `RECOMMEND_PROVIDER` | `auto` | `auto`/`main`/`openai`/`local`，决定 AI 召唤链路 | 设 `local` + 重启 = 一键只走内置规则 |
| `MAIN_AI_URL` / `MAIN_AI_TOKEN` | 空 | 主库 AI 推荐接口与 token（服务端专用） | 清空后 `auto` 会自动跳过 main |
| `MAIN_AI_TIMEOUT_MS` | `6000` | 主库 AI 超时；前台整体预算 8s，必须留回落时间 | 调小更稳，调大最多到 30000 |
| `MAIN_MEDIA_BASE` | 空 | 主库图片代理前缀（如 `https://main.example.com/storage/`），host + 路径前缀同时是白名单 | 清空 + 重启 = 关闭代理，图片 URL 不再改写 |
| `MAIN_MEDIA_TIMEOUT_MS` | `5000` | 代理取图超时，超时回占位图 | — |
| `MAIN_MEDIA_MAX_BYTES` | `8388608` | 单张图片上限，超限 413 | — |
| `MEDIA_PROXY_CACHE_BYTES` | `50331648` | 代理内存缓存上限，`0` = 不缓存 | — |
| `PRODUCTS_SYNC_URL` / `PRODUCTS_SYNC_TOKEN` | 空 | **只给 CLI `_tools/sync-catalog.mjs` 用**，不进容器 | — |

**关于计划里的 `PRODUCTS_SOURCE` / `PRODUCTS_SYNC_MODE`**：这是概念名，没有对应的环境变量，也**不要**加——加了就是一个不起作用的假开关。实际映射：

| 概念 | 真实做法 |
|---|---|
| `PRODUCTS_SOURCE=local` | `PRODUCTS_OVERLAY=0`（读旧 `products.json`） |
| `PRODUCTS_SOURCE=fixture` | `PRODUCTS_OVERLAY=1` + 后台用 fixture 预演/同步（不发真网络请求） |
| `PRODUCTS_SOURCE=main` | `PRODUCTS_OVERLAY=1` + `MAIN_CATALOG_URL/TOKEN` 配好，同步走 http 源 |
| `PRODUCTS_SYNC_MODE=off` | 不点同步、不跑 CLI；后台只能 dry-run |
| `PRODUCTS_SYNC_MODE=dry-run` | 后台点「预演」或 CLI 不带 `--apply` |
| `PRODUCTS_SYNC_MODE=apply` | `PRODUCTS_SYNC_ALLOW_APPLY=1` 或 CLI `--apply` |

---

## 2. 数据流

```
main（商品主库 / AI）
   │  GET /api/platform/website/catalog        POST /api/platform/website/recommend
   │  （服务端 token，只读）                     （服务端 token，超时 6s）
   ▼                                          ▼
catalog-sync ──► products.base.json ──┐    ai-provider ──► 四段式（robot/scene/deploy/delivery）
                                      ├─ overlay.merge ──► 前台 /api/recommend、商品上下文
products.overrides.json（后台编辑）───┘
                                      └─► images[].url 命中 MAIN_MEDIA_BASE 时改写为 /media/main/…
                                                        │
主库图片（公网可读）◄──── /media/main/<path> 同源代理 ◄──┘   前台 img-src 'self' data:
```

要点：
- **base 是主库快照，官网只读**；官网的所有差异只写 `overrides`，永不被下一次同步覆盖。
- 同步是**全量替换 + 版本化**：写盘前保留历史（默认 3 份），失败不落盘。
- 图片走代理时不带任何凭证，**主库图片必须公网可读**（带 token 的私有图不支持）。若图片在独立 CDN 域名，需要先挂到 main 同域，或另开 CSP 白名单（当前刻意没开）。

---

## 3. 上线顺序（每步都能单独回退）

| 阶段 | 动作 | 验证 | 回退 |
|---|---|---|---|
| 0 现在 | 所有开关保持默认（全关） | `npm test` exit 0；官网与改动前一致 | — |
| 1 预演 | 后台「商品库 → 预演」，fixture 源 | 看到主库版本、差异条数、隔离条数；**不写盘** | 什么都不用做（没写） |
| 2 真同步（fixture） | `PRODUCTS_SYNC_ALLOW_APPLY=1` + 重启 → 后台正式同步 | 后台出现 `products.base.json`；`前台`此时还没变（overlay 未开） | 后台「历史版本 → 回滚」，或删 base 文件 |
| 3 开覆盖层 | `PRODUCTS_OVERLAY=1` + 重启 | 前台 AI 推荐的机型/场景来自 base；后台可编辑差异 | 设回 `0` + 重启（数据不动） |
| 4 接主库网络源 | 配 `MAIN_CATALOG_URL/TOKEN` + 重启 → 同步（先 dry-run，再 apply） | 后台 `health.catalog.version/ageHours` 更新；隔离数为 0 | 清空 URL/TOKEN，回到 fixture 源；base 用历史版本回滚 |
| 5 接主库 AI | `MAIN_AI_URL/TOKEN` + `RECOMMEND_PROVIDER=auto` + 重启 | 规则页显示链路 `主库 AI → 本地规则`；线上样本回退率低 | `RECOMMEND_PROVIDER=local` + 重启 |
| 6 图片代理 | `MAIN_MEDIA_BASE` + 重启 | 商品图返回 200 同源；`health.media.requests/upstream` 有计数 | 清空 + 重启 |

阶段 3 与 4 的顺序**不能反**：先把 overlay 开起来、用 fixture 验证前台读的是 base，再去配真实主库地址；否则第一次真同步写坏了，前台会立刻跟着坏。

---

## 4. 同步操作

后台（`/admin` → 商品库）：

1. 「预演」：拉取 → 规范化 → 算差异 → **不写盘**，页面显示 `+新增 / ~更新 / −删除 / 隔离 N 条 / 孤儿 N 条`。
2. 「正式同步」：需要 `PRODUCTS_SYNC_ALLOW_APPLY=1`，否则 403。
3. 「历史版本」：列出最近 3 份 base，点「回滚」直接替换当前 base（同样受闸门限制）。

CLI（服务器上，适合定时任务）：

```bash
node _tools/sync-catalog.mjs                     # 默认 fixture + dry-run
node _tools/sync-catalog.mjs --apply             # 真正写盘（保留历史）
node _tools/sync-catalog.mjs --status            # 上次结果 / 版本 / 隔离 / 差异
node _tools/sync-catalog.mjs --history           # 可回滚的历史版本
node _tools/sync-catalog.mjs --rollback <name>   # 回滚到某份历史
```

同步的硬规则：
- 进程内互斥 + 文件锁 `products.sync.lock`；死锁 10 分钟自动回收，并发请求返回 `SYNC_BUSY`(409)。
- 单条坏数据只隔离该条（`ITEM_INVALID`），不拖垮整包；**整包为空不写盘**。
- 写入前 `schema.validateProducts` 再校验一次；写盘失败保留原 base。
- `products-sync-status.json` 不含 token。

---

## 5. 回滚

| 场景 | 做法 | 生效 |
|---|---|---|
| 刚同步错了一版 | 后台「历史版本 → 回滚」，或 `sync-catalog --rollback <name>` | 写 base，**需要 overlay 已开**才看得到 |
| 前台因主库数据异常 | `PRODUCTS_OVERLAY=0` + 重启 | 立即回旧 `products.json`，数据文件不动 |
| 只是某几条被改坏 | 后台商品库逐条「恢复主库值」，或整份 `PUT /overrides` 覆盖 | 只写 overrides |
| 主库 AI 返回垃圾 | `RECOMMEND_PROVIDER=local` + 重启 | 只用内置规则 |
| 图片代理拖慢首屏 | 清空 `MAIN_MEDIA_BASE` + 重启 | 图片 URL 不再改写（会按 CSP 失败，不阻塞 HTML） |
| 全都要退 | 上面四条一起 + 重启 | 等价于"没接 main"的状态 |

**回滚不需要改数据、不需要改代码，只改 env + 重启**——这是这套设计唯一的硬承诺。

---

## 6. 排障表

| 现象 / 错误码 | 含义 | 处置 |
|---|---|---|
| 后台同步 403 `未开启 PRODUCTS_SYNC_ALLOW_APPLY` | apply 闸门关着 | 按需开闸门并重启；只想看差异就用预演 |
| 409 `SYNC_BUSY` | 已有同步在跑，或锁没释放 | 等 10 分钟自动回收；确认没有残留 `products.sync.lock` |
| `ITEM_INVALID`（隔离 N 条） | 主库某条缺三语/缺字段/重复 SKU | 看后台「隔离」明细，让 main 侧修数据；不影响其他商品 |
| `OVERRIDE_INVALID` | 官网差异里某条不合法 | 该条自动回退 base；后台重新编辑保存 |
| 前台商品没变 | overlay 没开，或改了 overrides 但读的是旧进程 | 检查 `PRODUCTS_OVERLAY`；确认服务已重启 |
| 推荐一直回退 | main AI 超时/401/404/429，或机型不在目录 | 规则页看 `lastError`：`MAIN_AUTH` 查 token；`MAIN_NOT_DEPLOYED` 查路径；`CATALOG_MISMATCH` 说明 base 版本落后，先同步；`MACHINE_NOT_IN_CATALOG` 说明 main 推荐的机型官网没有 |
| `MAIN_LANG_UNSUPPORTED` | main 现有格式只有中文，英文/日文页不采用 | 正常行为；要三语就让 main 走契约四段式 |
| 图片 415 | 上游不是位图（常见是 SVG 或 HTML 错误页） | 主库换位图；SVG 刻意不放行（同源 XSS 面） |
| 图片 413 | 单张超过 `MAIN_MEDIA_MAX_BYTES` | 主库压图，或按需调大上限 |
| 图片 302 到 logo | 上游 404 / 超时 / 跳转 | `health.media.lastError` 看原因；主库恢复后自动恢复（失败不缓存） |
| 图片 403 `forbidden` | 路径不在 `MAIN_MEDIA_BASE` 前缀内，或 host 解析到私网 | 检查前缀配置；生产环境不允许代理私网地址（防 SSRF） |
| 后台 `health.catalog.ageHours` 很大 | 主库很久没同步 | 跑一次同步；>72h 后台会标黄 |

---

## 7. Token 轮换

原则：**先加新的、再换官网、最后作废旧的**，任何时刻官网都有一个可用 token。

1. 在 main 侧签发新 token（保留旧 token 有效）。
2. 改官网 `.env` 的 `MAIN_CATALOG_TOKEN`（或 `MAIN_AI_TOKEN`），重启服务。
3. 验证：后台跑一次「预演」成功；或规则页 `health.ai.lastError` 清空、回退率不再上升。
4. 确认无 `MAIN_AUTH`(401/403) 后，在 main 侧作废旧 token。
5. 轮换期间不要同时改 URL 和 token——出问题分不清是哪一个。

注意：token 轮换后熔断器可能还处于打开状态（401/403 会开 30 分钟），重启进程即清零。

---

## 8. 监控（当前没有告警系统，给最小可用方案）

后台 `/api/admin/products/status` 的 `health` 就是全部指标，外部 cron 拉一次即可：

```bash
# 需要先登录拿 cookie
curl -s -b "sm_admin=<cookie>" https://<官网域名>/api/admin/products/status | jq '.health'
```

建议阈值（先用保守值，跑一周再调）：

| 指标 | 关注线 | 说明 |
|---|---|---|
| `health.ai.fallbackRate` | > 0.3 连续 10 分钟 | 远端 AI 基本不可用，先看 `lastError` |
| `health.catalog.ageHours` | > 168（7 天） | 主库太久没同步，商品可能过期 |
| `health.catalog.quarantined` | > 0 | 主库有坏数据被隔离，需要 main 侧修 |
| `health.catalog.quarantineRate` | > 20% | 大面积隔离；先查是否 main 只返回单语（缺 en/ja 会让整条机型消失），同步日志有 `[catalog] 隔离 …` 行 |
| `health.catalog.orphans` | > 0 且持续增长 | 官网差异指向已删除的 SKU，去后台清理 |
| `health.media.upstreamErrors` | 持续增长 | 主库图片挂了或路径变了 |

计数是**进程内**的，重启清零；不要拿它做长期趋势，只能做“现在是否异常”的判断。

---

## 9. 紧急关停（三档，都只需改 env + 重启）

```bash
# 1) 只停远端 AI（其余不动）
RECOMMEND_PROVIDER=local

# 2) 只停图片代理（前台图片退回 CSP 拦截，HTML 与 AI 不受影响）
MAIN_MEDIA_BASE=

# 3) 前台退回旧商品库（最彻底，数据文件保留）
PRODUCTS_OVERLAY=0
```

不要用“删 base 文件”来关停：那会让 overlay 模式回落到旧 `products.json`，看起来像生效了，实际状态更难解释。

---

## 10. 上线验收清单

- [ ] `npm test` exit 0（含 contract / overlay / ai-adapter / admin-products / media-proxy / observability 六个门禁）
- [ ] 阶段 1 预演：差异、隔离、孤儿三项数字与 main 侧预期一致
- [ ] 阶段 2 同步后 `products.base.json` 存在，`--status` 的版本与 main 返回一致
- [ ] 阶段 3 开 overlay 后，前台 AI 推荐的机型出自 base（改一条 overrides 能立刻看到差异）
- [ ] 阶段 4 真源同步：`health.catalog.quarantined = 0`
- [ ] 阶段 5 AI：连续 20 次推荐，`fallbackRate` 稳定（非 100%）
- [ ] 阶段 6 图片：`health.media.requests > 0` 且 `upstreamErrors` 不涨
- [ ] 回滚演练：`PRODUCTS_OVERLAY=0` + 重启，前台回到旧库
- [ ] 日志抽查：`[recommend]` 行只有 provider/耗时/错误码，没有用户原文与 token
