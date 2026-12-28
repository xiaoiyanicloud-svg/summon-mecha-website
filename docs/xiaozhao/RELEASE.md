# 小召本地发布候选验收

代码候选 `45abf40`。所有 HTTP 和浏览器验收使用隔离数据目录、合成资料和回环上游。生产发布由负责人另行签收，真实接入条件见 [运营验收](LIVE.md)。

干净副本中的 `npm run pack:static`、`npm run pack:static:check`、`npm test` 与 `git diff --check` 均退出 0。纳入了 13 组小召专项，未跳过 Chrome。后台路由 77/77、商品路由 33/33、项目提交 39/39、恢复 18/18、冒烟 24/24。

## GitHub 交接复验

交接代码 `1ed8fee` 已合入远端官网 `e8465cc`。保留三语首页、场景指南和合作方向筛选，并接入独立项目筛选、历史与 CSV。询盘弹窗修复已通过晚到动画回归。合并版在独立副本运行 `npm test` 退出 0，后台路由 90/90、项目提交 39/39、商品路由 33/33、冒烟 24/24，13 组小召专项与 24 个 Chrome 视口均通过。

后续 AI 可从 `ai-handoff-xiaozhao-58` 标签检出交接版本，见 [接手入口](START.md)。该标签用于交接，仓库的生产分支保持独立。

## 客户与商品流程

| 样本 | 本地覆盖 | 复跑入口 |
|---|---|---|
| T1 独立项目 | 同邮箱不同项目分别建单，2000 字边界可提交，20 路重试只写一单并通知一次，归档与恢复仍认原提交键 | `node _tools/project-payload-gate.mjs`、`node _tools/restore-regress.mjs` |
| T2 商品与证据 | 精确目录查找、隐藏与撤回、有效期与完整时窗、参考费率、关联删除保护 | `node _tools/advisor-gate.mjs`、`node _tools/advisor-knowledge-gate.mjs`、`node _tools/admin-browser.mjs --operations-only` |
| T3 模型防护 | 72 条纯本地与 72 条回环咨询，授权、脱敏、候选和冲突处理、超时和失败降级 | `node _tools/advisor-model-gate.mjs`、`node _tools/admin-browser.mjs --model-only` |
| T4 故障与数据恢复 | 断网、异常、晚到响应、浏览器静态回退、提交断连、重启、备份恢复 | `node _tools/admin-browser.mjs`、`node _tools/contact-failure-browser.mjs`、`node _tools/restore-regress.mjs` |
| T5 三语与响应式 | 中文、英文、日文各实测 320/390/430、768/1024、1366/1440/1920，共 24 个 Chrome 视口。核对长文本、键盘回车、切语返回与报价单位。手机和 iPad 真机待验 | `node _tools/admin-browser.mjs --entries-only`、`node _tools/advisor-gate.mjs` |
| T6 入口 | 英文 390 视口逐一跑通 17 个目录查询、3 个设备快捷与自由输入。普通及伙伴表单、旧版推荐、三语项目和 CSV 由完整浏览器与路由回归覆盖 | `node _tools/admin-browser.mjs --entries-only`、`node _tools/admin-browser.mjs`、`node _tools/admin-routes.mjs` |

商品专项从空目录新增两款共用 SPU 的合成机型，核对 SKU、品牌、型号、两级三语分类、规格、实际加载的本地图片、技术资料链接和租购文案。技术资料使用测试链接，检查公开地址与渲染。英语移动视口从同一商品分别提交租赁与采购，后台存成两笔独立项目，事实机型、候选 ID 和服务端快照一致。验证搜索、筛选、编辑品牌、上下架、小召目录同步、关联引用的删除保护与解除。中文及日文同步验证公开商品。未使用实际供方证据、物理设备或外部技术资料内容。

## 转化和持续检查

看板固定 10 个有效项目，结果为可询价 5/10、报价 4/10、成交 1/4。会话与项目分列，分别覆盖开始、初案、确认后停止。独立验证垃圾、直联、隐私信号、刷新去重、保存期限、采集故障及筛选后零分母。复跑 `node _tools/advisor-metrics-gate.mjs` 和 `node _tools/admin-browser.mjs --conversion-only`。

`npm test` 经 `node _tools/advisor-suite.mjs` 调用小召专项。负向验收在独立副本注入三类合成错误。错误推荐将一组回放的场景改为错值，重复建单将 20 路重试中的一次改为第二个提交键，错误模型外发为模拟上游记录增加一次未授权调用。原断言使三组子命令各自退出 1，恢复正常样本后由同一全量命令复跑。

## 停用演练

| 模式 | 观察结果 |
|---|---|
| 回环模型增强 | 默认零出站，经选择返回待确认候选。模拟上游不可用时降级，运营看板分开记录调用与降级，并成功保存独立项目。 |
| 关闭公开增强与纯本地 | 等待新页面获取配置或使用原页面再次请求，旧的选择参数不能继续触发模型。本地规则继续处理三语咨询。 |
| 简单人工交接 | 本地识别明确转人工，普通联系可独立落盘。Chrome 静态页在三语各保留人工联系和零方案请求。 |
| 停用统计及重启 | 重启后原项目可查、可导出，同一提交键重试返回原编号。统计默认关闭。 |

复跑 `node _tools/advisor-release-gate.mjs`。静态包在隔离副本运行 `npm run pack:static` 和 `npm run pack:static:check`，得到 15 页、50 个文件。实际 API 凭据、真实后端通知、供方交付、实体设备、移动真机和生产环境均留待单独验证。
