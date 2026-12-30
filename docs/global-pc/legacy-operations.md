# 官网经营管理移交清单

按本地开发版本的路由定义静态盘点。共 54 个管理 API 方法与路径组合。以下岗位是职能类别，实际用户、责任人姓名、签收人、保存期限和删除授权均待 F03/F05/F06/F14 核定。当前没有已批准退出的入口。未经签收仍由原端负责，未确认来源保留在受限档案，不推测区域。

## 岗位、范围和交接条件

| 类别 | 当前使用者 | 数据范围 | 必须提供的归属证据 | 目标负责岗位 | 替代或保留入口 | 处理 |
| --- | --- | --- | --- | --- | --- | --- |
| auth | 官网管理员 | 登录、身份、口令和退出 | 本站会话及口令存储 | 官网运维 | 原管理入口 | 保留 |
| brand | 品牌编辑 | 方案、历史版本、图片 | 官网发布内容和媒体许可 | 品牌负责人 | 原方案与素材维护 | 保留 |
| site | 站点编辑 | 展示配置及对外白名单 | 站点版本与公开字段 | 官网运维 | 原设置及静态发布 | 保留 |
| traffic | 站点运营 | 访问统计 | 本网站访问分组 | 网站运营 | 保留网站访问看板 | 保留 |
| logs | 安全审计员 | 官网操作日志 | 本站登录与操作来源 | 官网安全 | 本站审计，跨区操作另查 HQ04 | 保留 |
| errors | 网站运维 | 前端错误与清理 | 本站错误文件 | 官网运维 | 本站排障，须单独批准清理 | 保留 |
| backups | 网站运维 | 本机快照清单及发起 | 备份来源和保留策略 | 官网运维 | 原快照，受限隔离恢复 | 保留 |
| leads | 线索跟进人 | 活跃和归档、编辑、删除、批量 | 逐条来源分区及业务归属清单 | 区域运营 | U04 IN05/06，删除和批量未完全对等 | 逐项 |
| leadExport | 授权导出人 | 按筛选导出线索 CSV | 逐条市场及独立导出许可 | 区域数据负责人 | 原受限导出，IN05 无整库导出权 | 逐项 |
| privacy | 隐私处理人 | 按请求查找和去标识 | 数据主体工单及区域核验 | 区域隐私负责人 | 受限档案工单，权限单独确认 | 逐项 |
| reporting | 经营分析员 | 线索、总览、转化和统计 | 来源归属、受理时间、去重口径 | 总部数据负责人 | U07 HQ01/02，只替代获批聚合 | 逐项 |
| conversion | 小召运营 | 咨询转化统计 | 已接受询盘的业务引用 | 区域运营 | U04 受理加 U07 汇总，转化归因待核 | 逐项 |
| products | 商品编辑 | 商品库、本地版本、同步和回滚 | 技术主档审批与本地上架记录 | 区域商品负责人 | U03 RL01–05、SU03–10，品牌展示留官网 | 逐项 |
| model | 小召运维 | 模型设置、重置和诊断 | 区域模型审批及数据处理约定 | 区域小召负责人 | U04 区域模型配置，旧站诊断另管 | 逐项 |
| knowledge | 知识编辑与审核 | 知识版本、发布、预览、评测 | 资料许可和区域业务审批 | 区域小召负责人 | U04 AI04–06，回归评测需另交接 | 逐项 |
| rules | 小召规则维护人 | 规则版本、回滚和试算 | 规则使用目的及市场许可 | 区域小召负责人 | U04 业务规则与供给判定，旧场景展示留站 | 逐项 |
| notify | 线索值班人 | 通知状态、诊断和失败记录 | 原受理回执及目的通道 | 区域运营 | 本区受理发件箱和事件回执，已发生失败保留 | 逐项 |
| snapshotExport | 备份保管人 | 混合业务数据和内容导出 | 分区清单与逐类导出许可 | 迁移负责人 | 受限来源快照，HQ03 仅提供统计 | 逐项 |
| snapshotImport | 恢复保管人 | 多类配置及线索覆盖导入 | 独立恢复目标和单一写入方审批 | 迁移负责人 | 离线预演与独立恢复，禁止用整包回灌切换 | 逐项 |

每行“逐项”均需书面确定使用人、市场、F03 到期日和 F14 原始记录与归档策略，关联替代功能实测、受限只读档案、权限拒绝、分区差异为零、备份恢复和单写回退证据。期限未知时禁止自动删除。涉及真实外部通知、付费模型或历史数据的操作继续受单独授权约束。目标能力未对等时不批准退出。总部统计权限不附带客户导出或合同操作权。

## 每个入口的操作边界

权限以方法与路径共同识别。read 只读，write 持久变更，run 含外部调用、评测或落盘，export 批量读取，session 为会话管理。旧管理员账号没有区域后台权限。受限导出和诊断运行不能作为普通只读处理。

| 方法 | 路径 | 边界 | 岗位与证据类别 | 原实现 |
| --- | --- | --- | --- | --- |
| POST | `/api/admin/login` | session | auth | `server/admin.js` |
| GET | `/api/admin/auth` | read | auth | `server/admin.js` |
| GET | `/api/admin/ai` | read | model | `server/admin-ai.js` |
| PUT | `/api/admin/ai` | write | model | `server/admin-ai.js` |
| POST | `/api/admin/ai/reset` | write | model | `server/admin-ai.js` |
| POST | `/api/admin/ai/test` | run | model | `server/admin-ai.js` |
| GET | `/api/admin/assets/images` | read | brand | `server/admin-ai.js` |
| GET | `/api/admin/notify/status` | read | notify | `server/admin-ai.js` |
| POST | `/api/admin/notify/test` | run | notify | `server/admin-ai.js` |
| POST | `/api/admin/notify/failures/clear` | write | notify | `server/admin-ai.js` |
| GET | `/api/admin/errors` | read | errors | `server/admin-ai.js` |
| POST | `/api/admin/errors/clear` | write | errors | `server/admin-ai.js` |
| GET | `/api/admin/traffic` | read | traffic | `server/admin-analytics.js` |
| GET | `/api/admin/advisor/conversion` | read | conversion | `server/admin-analytics.js` |
| GET | `/api/admin/analytics` | read | reporting | `server/admin-analytics.js` |
| POST | `/api/admin/leads/batch` | write | leads | `server/admin-analytics.js` |
| GET | `/api/admin/privacy/lookup` | read | privacy | `server/admin-analytics.js` |
| POST | `/api/admin/privacy/erase` | write | privacy | `server/admin-analytics.js` |
| GET | `/api/admin/backups` | read | backups | `server/admin-backups.js` |
| POST | `/api/admin/backups/run` | run | backups | `server/admin-backups.js` |
| GET | `/api/admin/solutions` | read | brand | `server/admin-config.js` |
| GET | `/api/admin/solutions/history` | read | brand | `server/admin-config.js` |
| POST | `/api/admin/solutions/rollback` | write | brand | `server/admin-config.js` |
| PUT | `/api/admin/solutions` | write | brand | `server/admin-config.js` |
| GET | `/api/admin/rules` | read | rules | `server/admin-config.js` |
| GET | `/api/admin/rules/history` | read | rules | `server/admin-config.js` |
| POST | `/api/admin/rules/rollback` | write | rules | `server/admin-config.js` |
| POST | `/api/admin/rules/test` | run | rules | `server/admin-config.js` |
| PUT | `/api/admin/rules` | write | rules | `server/admin-config.js` |
| GET | `/api/admin/settings` | read | site | `server/admin-config.js` |
| PUT | `/api/admin/settings` | write | site | `server/admin-config.js` |
| POST | `/api/admin/password` | session | auth | `server/admin-config.js` |
| GET | `/api/admin/logs` | read | logs | `server/admin-config.js` |
| POST | `/api/admin/logout` | session | auth | `server/admin-config.js` |
| GET | `/api/admin/export` | export | snapshotExport | `server/admin-data.js` |
| POST | `/api/admin/import` | write | snapshotImport | `server/admin-data.js` |
| GET | `/api/admin/summary` | read | reporting | `server/admin-leads.js` |
| GET | `/api/admin/leads/export` | export | leadExport | `server/admin-leads.js` |
| GET | `/api/admin/leads` | read | leads | `server/admin-leads.js` |
| POST | `/api/admin/leads/update` | write | leads | `server/admin-leads.js` |
| POST | `/api/admin/leads/delete` | write | leads | `server/admin-leads.js` |
| GET | `/api/admin/products` | read | products | `server/admin-products.js` |
| GET | `/api/admin/products/status` | read | products | `server/admin-products.js` |
| POST | `/api/admin/products/sync` | run | products | `server/admin-products.js` |
| POST | `/api/admin/products/rollback` | write | products | `server/admin-products.js` |
| PUT | `/api/admin/products/overrides` | write | products | `server/admin-products.js` |
| PUT | `/api/admin/products/local` | write | products | `server/admin-products.js` |
| GET | `/api/admin/advisor/knowledge` | read | knowledge | `server/advisor/admin.js` |
| POST | `/api/admin/advisor/knowledge/preview` | run | knowledge | `server/advisor/admin.js` |
| GET | `/api/admin/advisor/knowledge/history` | read | knowledge | `server/advisor/admin.js` |
| POST | `/api/admin/advisor/knowledge/rollback` | write | knowledge | `server/advisor/admin.js` |
| PUT | `/api/admin/advisor/knowledge` | write | knowledge | `server/advisor/admin.js` |
| POST | `/api/admin/advisor/simulate` | run | knowledge | `server/advisor/admin.js` |
| POST | `/api/admin/advisor/eval` | run | knowledge | `server/advisor/admin.js` |

## 页面、公开入口和离线路径

- /admin/login、/admin、/admin/、admin-ui-assets.js 的 CSS 和脚本保留既有会话门。登录和静态资源不属于经营移交。admin-rules.js 为规则校验，保存、回滚、试算经 admin-config.js。图片及解决方案的展示维护独立保留。
- 三语静态页、原锚点、元数据、结构化内容、GEO 资源、/api/settings、/api/content/solutions 和 /api/content/catalog 继续由官网维护。品牌素材变更仍需许可，不能发布经营库存或价格。
- POST /api/contact 归来源分区写入方，处理项目提交号、原载荷摘要、删除与旧回执。/api/recommend 及小召咨询不自动产生正式订单。/api/log 只收本站诊断。新 /pc-api/v1 独立授权，原整段路径不会重写。
- store.js 的热文件、store/archive.js 的归档、store/lead-format.js 的追加合并与删除、store/lead-lookup.js 的项目提交号及紧凑删除标记共同决定有效来源。快照必须包含切分顺序和水位，保留首次时间、跟进顺序和同一回执。正文、账户或备份不进入本清单。
- 全量导入覆盖线索、配置、规则、场景、商品和知识。全量导出、备份和恢复必须逐类核对；一类转交不等于混合档案可以跨区搬迁。旧库仍含未判区资料时维持受限归档。旧后台没有 U05 资金复核或 U06 设备软件执行入口，不能把平台咨询等同这些动作。

清单源在 server/legacy-operations.js。当前卡不改变路由、权限、生产设置或写入方。
