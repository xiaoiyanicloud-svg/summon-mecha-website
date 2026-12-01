# 后台列表并入归档的实测边界（2026-12-01）

**问题**：F 项给后台列表设了 `ADMIN_ARCHIVE_INLINE_MAX=32MB`，理由是“12×64MB 全解析会 OOM”。
32MB 这个数字当时没有测量——它只是“比 768MB 小很多”。这次把它测掉。

**结论**：32MB 站不住。30MB 归档下，一次列表请求 p50 448ms、RSS 从 42MB 冲到 294MB，
并且把**公开的 `/api/health` 堵了 496ms**（同步 `readAllLeads()` 解析 9.8 万条 JSON）。
默认值改为 **4MB**：默认阈值下 3.5MB 归档（可合并的最大一档）p50 69ms、RSS +50MB、health 最大 38ms；
4MB 本身即降级，列表 16ms、health 5ms。

## 方法

- 合成数据：每行约 200 字节，字段与真实线索同构；`DATA_DIR/archive/` 放 1 份指定体积归档，热文件 2000 条。
- 真服务：`server/index.js` 独立实例（随机端口、`LEADS_FSYNC=0`、`ADMIN_PASSWORD=x`），登录后连打 6 次 `/api/admin/leads`。
- 阻塞观测：列表请求期间每 10ms 打一次 `/api/health`，记录最大响应时间；同步解析会把事件循环占住，health 只能排队。
- 机器：i5-10400 / 15.8GB / NVMe / Windows / Node v22.23.2，单机 loopback，**不是压测**。

## 结果

前三行把阈值临时调到 64MB，为的是测“假如合并”的成本；默认 4MB 下，归档一旦超过 4MB 就直接走降级。
最后两行是默认阈值下的真实行为。

| 归档体积 | 阈值 | 归档条数 | 列表 p50 | 首次（冷） | 搜索 1 条 | RSS 前→后 | 列表期间 health 最大 |
|---|---|---|---|---|---|---|---|
| 30MB | 64MB | 98,371 | **448ms** | 814ms | 524ms | 42→**294MB** | **496ms** |
| 8MB | 64MB | 26,258 | 113ms | 240ms | 134ms | 42→218MB | 116ms |
| 4MB | 64MB | 13,147 | 68ms | 120ms | 69ms | 42→90MB | 53ms |
| 3.5MB | 默认 4MB | 11,508 | 69ms | 118ms | 60ms | 42→92MB | 38ms |
| 4.0MB | 默认 4MB | 13,147 | **16ms**（降级） | 68ms | 7ms | 42→60MB | 5ms |

原始数据：`%TEMP%\drill-4MB.json` / `drill-8MB.json` / `drill-30MB.json` / `drill-3.5MB.json`
（字段：`listMs`、`rssBefore/After`、`healthDuringListMax`、`archivedIncluded`）。

## 为什么不是 8MB

8MB 已经让 health 堵 116ms。本站公开页面的 health 被后台一个列表请求拖到 100ms+，
属于“后台操作影响前台”，与 A 项以来“公开路径不许被后台拖累”的口径冲突。
4MB 档的 38–53ms 仍在同一量级内，且 RSS 峰值 +50MB 对 1GB 容器可控。

## 代价（必须说清）

- 64MB 轮换后，列表只并入最近 4MB（约 6%）归档，其余只能走「导出 CSV」；
  响应里 `archivedIncluded:false`、`archived/archivedBytes` 会明确写缺了多少，UI 也有一行提示。
- 这是**主动降级**，不是“归档丢了”：导出、JSON 备份、`/api/health.archives` 仍然覆盖全量。
- 内存充裕的专用机器可调高 `ADMIN_ARCHIVE_INLINE_MAX`；调高前请按本文方法重测，不要凭感觉。

## 边界

- 单机 Windows/NTFS、消费级 NVMe、无线程池并发；RSS 是请求后即时值，含未回收垃圾，不等于稳态。
- 合成行比真实线索更规整；真实数据含更多长字段时，解析成本会更高，不会更低。
- 只测了单请求；并发 5 个列表请求会叠加内存峰值，本文没有覆盖。

## 复现

```bash
node _tools/archive-drill.mjs --mb 30 --hot 2000
node _tools/archive-drill.mjs --mb 4  --hot 2000
# 指定阈值验证降级分支
node _tools/archive-drill.mjs --mb 8 --hot 2000 --threshold 4194304
```
