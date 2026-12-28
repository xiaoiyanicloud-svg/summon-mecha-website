# 小召 Agent · 第二轮执行进度

第二轮本地验收完成 · **58/58** · [发布候选验收](RELEASE.md)

## 最近交接

- GitHub 交接候选已合入远端官网 `e8465cc`，并在 `1ed8fee` 复验全量 `npm test` 通过。通过标签 `ai-handoff-xiaozhao-58` 接续，见 [接手入口](START.md)。
- F07–F08 已通过。代码候选 `45abf40` 在干净副本执行打包、自检和全量 `npm test` 均退出 0。全量覆盖 13 组小召专项，合成错误推荐、重复建单和越权模型调用各使原检查退出 1。
- 商品独立回归已通过。修复从商品卡进入时显示名覆盖机型编号，两个租购询盘分别落盘，后台候选和快照保持稳定编号。三语图片与资料链接、编辑、筛选、下架、重新上架和删除保护都已实测。
- 本地停用演练通过。关闭增强和统计后仍可用本地咨询及人工交接，重启后旧项目可查、可导出、可按原提交键重试。真实 Gemini、供方、实体设备、真机和生产发布仍待单独验收。
- F05 与 F06 已通过。看板显示 5/10 可询价、4/10 报价和 1/4 成交，会话与项目分列。Chrome 覆盖 24 个三语视口、17 个目录入口、3 个设备快捷、长文本、回车和切语返回。并行运行时部分 Chrome 断言早于加载，串行改为等待页面就绪后整套通过。
- F03–F04 已通过。第一方统计默认关闭。开启后按可见卡片与咨询阶段记录，建单只认服务端回执。三语隐私说明已同步。Chrome 核对刷新去重、直接联系、采集掉线和真实临时建单。
- F01 与 F02 已通过。后台同邮箱项目可分别推进，保留首次联系与报价时间、回退历史和结束原因，可按地区等条件查询并导出。归档只读，普通客户和伙伴保留原有状态。可复跑 `node _tools/admin-browser.mjs --followup-only`。
- D10 和 D13 已通过 Chrome 运营专项。机型页统一跳往正式编辑器，支持定位无效日期、批量预演、保存草稿、发布和逐项撤回。测试使用临时空目录和合成证据。
- D16 已通过。临时空目录录入两款三语商品，现场维护场景、证据、费率与档期。验收 0/1/2 个候选、三语首页、小召读取机型编号、筛选、修改、下架及关联删除保护。操作见 [商品与证据维护](OPERATIONS.md)。
- M01–M08 已通过本地和回环测试。三语授权默认关闭，模型仅提出待选择的事实候选。独立配置、运营诊断、模拟上游故障与本地建单均有可复跑证据。真实 API、客户资料、实物设备及真实供方仍待授权联调。
- 修复后台数据域超过 160 行的 CI 门禁。admin-route-gate、admin-routes 66/66、advisor-knowledge-gate 与 project-payload-gate 39/39 在修复后通过。

- S01–S09 和 I01 已通过本地验收。公开咨询仅走本地规则，资料不足时保留待核实项。未使用真实客户资料、真实模型或手机真机，未部署。
- I02 已通过。公开联系接口仅接收声明为 client 且已确认的项目。复用多轮事实校验，服务端重算待补字段。16 KiB 边界可用，超限返回 413，普通客户和伙伴不走项目校验。
- project-payload-gate 首轮 16/30，修复并加测后 35/35。smoke 24/24，store-regress 80/80，http-gate、advisor-gate、docs-gate、syntax-check、admin-browser、contact-failure-browser 最终均退出 0。
- 并行回归曾出现磁盘同步中位耗时 20.76 ms 和日文清洁咨询标题混入中文。串行复跑存储中位耗时为 1.33 ms，三语及表单浏览器回归通过。保留原断言和阈值。
- I03 复用通过。真实 HTTP 20 路并发仅建一单并通知一次，写失败后可重试，热文件已删项目拒绝重放。
- I04 和 I05 通过。可从热线索及归档重建提交编号索引。项目和无个人信息的删除标记可随全量导出恢复。非法记录与冲突键整批拒绝。
- I06–I09 通过。浏览器核对了协议兼容、刷新原键重试、同邮箱的两城项目和后台详情。三语 CSV 保留旧列顺序并安全导出项目字段。
- C01–C08 通过。Chrome 以三语 320–1280 宽度跑通展会、活动、技能、教育和纽约零售 10 台。72 条真实咨询与 8 条模型防护分开通过。下一阶段验证目录和资料如何影响选型。

按[单卡约定](rules.md)执行，跨轮仅续上方一张卡。下表记录第二轮验收；[已完成与缺口](AUDIT.md)按原 37 张卡核对。

## S · P0 · 先让客户看到可信结果

| 卡 | 任务 | 类型 | 状态 | 可复跑证据或阻塞 |
|---|---|---|---|---|
| [S01](cards/S01.md) | 公开咨询默认零外发 | 整改 | 通过 | ai-adapter-gate 54 项、observability-gate 29 项、bump 和 npm run check 退出 0。修复前 6 项失败，修复后两入口 0 次调用。 |
| [S02](cards/S02.md) | 拦住旧推荐中的虚构承诺 | 整改 | 通过 | ai-adapter-gate 55、rules-gate 26、smoke 24、advisor-gate 退出 0。内部缓存热更新，公开端四格只给评估提示。 |
| [S03](cards/S03.md) | 暂停缺乏依据的核验结果 | 整改 | 通过 | advisor-gate（含 80/80）、syntax-check 退出 0。错误核验已从红转绿，诊断字段仅后台可见。 |
| [S04](cards/S04.md) | 首页每次提问只展示一个方案 | 整改 | 通过 | admin-browser 退出 0。首问 1 次 turn，0 次旧推荐，纽约 10 台 3 天及英日自有 G1 转人工通过。 |
| [S05](cards/S05.md) | 断网与超时也能交接 | 整改 | 通过 | admin-browser、contact-failure-browser 退出 0。超时重试已修复，离线、file、429、500、坏 JSON 和恢复通过。 |
| [S06](cards/S06.md) | 只接受当前咨询的当前响应 | 整改 | 通过 | admin-browser 退出 0。双击和两问连答只推进两轮，改口、切区后晚到结果和错误均被丢弃。 |
| [S07](cards/S07.md) | 追问预算时保留金额与计价单位 | 整改 | 通过 | advisor-gate 退出 0。USD 日均、总额、日元、待定、小数、差旅均通过，保留预算原文。 |
| [S08](cards/S08.md) | 统一多轮事实的类型和范围 | 整改 | 通过 | advisor-gate、http-gate、syntax-check 退出 0。非法事实与超长字段 400，真实 HTTP 16 KiB 成功，多 1 字节 413。 |
| [S09](cards/S09.md) | 验收公开入口的止损效果 | 验收 | 通过 | admin-browser、contact-failure-browser、check、i18n:check、copy:check、meta:check、advisor-gate 均 0。1366 中文、375 英文、390 日文、360 静态页均为 Chrome 模拟。 |

## I · P0 · 守住独立询盘

| 卡 | 任务 | 类型 | 状态 | 可复跑证据或阻塞 |
|---|---|---|---|---|
| [I01](cards/I01.md) | 恢复存储模块的工程检查 | 整改 | 通过 | node _tools/store-module-gate.mjs、node _tools/store-regress.mjs（80/80）、npm test 最终均退出 0。未提高 540 行上限，保留 37 项导出。 |
| [I02](cards/I02.md) | 项目提交只接受可信客户字段 | 整改 | 通过 | node _tools/project-payload-gate.mjs 35/35、smoke 24/24、store-regress 80/80，最终均退出 0。已验证 202、400 且零写入、定长和分块超限 413、旧表单兼容。 |
| [I03](cards/I03.md) | 固定重试指纹与冲突规则 | 整改 | 复用通过 | project-payload-gate 38/38，smoke 24/24，store-regress 80/80。真实 HTTP 并发测试提高了临时实例限频，通知为回环模拟。 |
| [I04](cards/I04.md) | 归档和重启后仍能认出原项目 | 整改 | 通过 | store-regress 87/87，store-module-gate、project-payload-gate 退出 0。归档重试、重启、异文冲突、归档墓碑及 12 次热查询零读盘通过。 |
| [I05](cards/I05.md) | 恢复项目备份后仍能安全重试 | 整改 | 通过 | import-tx-regress 11/11、restore-regress 13/13。真实 HTTP 在第二个临时目录恢复，重试返回备份编号，墓碑拒绝复活，非法或冲突包 400 且旧数据不变。 |
| [I06](cards/I06.md) | 让页面识别支持项目提交的后端 | 整改 | 通过 | admin-browser 退出 0。Chrome 模拟旧设置与旧回执，并实测新版项目写入、主动切换普通联系和旧表单兼容。三语及资源检查通过。 |
| [I07](cards/I07.md) | 锁定待提交快照和重试编号 | 整改 | 通过 | admin-browser、contact-failure-browser 退出 0。已落盘后断线、刷新原键重试、双击和五类错误提示通过。资源与三语检查退出 0。 |
| [I08](cards/I08.md) | 复核后台项目详情和导出 | 整改 | 通过 | admin-routes 53/53、admin-browser 退出 0。三语项目查询、特殊字符 CSV、归档只读、详情的编号、来源、原话、确认项和待补项通过。 |
| [I09](cards/I09.md) | 验收同一客户的两个独立项目 | 验收 | 通过 | admin-browser、store-regress 87/87、smoke 24/24 退出 0。两城项目各一单，刷新重试复用原编号，通知、归档与恢复另由项目专项验证。 |

## C · P1 · 让顾问接到完整需求

| 卡 | 任务 | 类型 | 状态 | 可复跑证据或阻塞 |
|---|---|---|---|---|
| [C01](cards/C01.md) | 按用户改口撤销旧事实 | 整改 | 通过 | advisor-gate、syntax-check 退出 0。保留基础 80 项，三语回放验证台数、时长、排除项、车型、城市及相关失效。 |
| [C02](cards/C02.md) | 核对 17 个场景的下一问 | 整改 | 通过 | advisor-gate、syntax-check 退出 0。三语驱动 17 个 flow，核对字段、两问上限和三轮预览。 |
| [C03](cards/C03.md) | 收紧多轮 HTTP 输入与副作用 | 整改 | 通过 | advisor-gate、http-gate、smoke 24/24。三语保留 revision，版本错误 400，跨来源 403，整包 413，错误方法 405，超频 429，咨询无销售写入。 |
| [C04](cards/C04.md) | 把初案改成可逐项确认的摘要 | 整改 | 通过 | admin-browser 退出 0。拒绝未勾选项目，键盘确认台数从 10 改为 6，后台保留原话，页面显示真实项目编号。加测 320 英语视口。 |
| [C05](cards/C05.md) | 刷新和切换语言时恢复咨询 | 整改 | 通过 | admin-browser 退出 0。中文、英文、日文与刷新重新请求服务端，保留城市、数量和预算，显式清除可用。草稿只存当前标签页。 |
| [C06](cards/C06.md) | 同一客户可以另建第二场活动 | 整改 | 通过 | admin-browser 退出 0。拉斯维加斯与纽约草稿相互隔离。另用两个同邮箱真实页面项目核对各自编号与后台数量。 |
| [C07](cards/C07.md) | 固化 72 条本地业务回放 | 验收 | 通过 | advisor-replay 单独通过 72/72 本地咨询与 8/8 模型防护。修订使用真实上一轮结果，另保留 advisor-gate 原 80 项。 |
| [C08](cards/C08.md) | 验收三语本地接单闭环 | 验收 | 通过 | admin-browser、contact-failure-browser 退出 0。Chrome 模拟屏幕展会 1280 中文、活动 320 英文、技能 390 日文、教育 375 英文、零售 360 中文，真实临时服后台可查。实体设备和真实供方履约尚未验证。 |

## D · P1 · 让运营资料真正改变方案

| 卡 | 任务 | 类型 | 状态 | 可复跑证据或阻塞 |
|---|---|---|---|---|
| [D01](cards/D01.md) | 核对生效目录的精确检索 | 完善 | 通过 | advisor-gate 验证 1000 项精确查找、重名和隐藏。products-contract-gate 12/12，products-overlay-runtime-gate 6/6。 |
| [D02](cards/D02.md) | 让场景模板能关联设备和任务 | 完善 | 通过 | admin-routes 验证发布三语场景和对应设备，拒绝重复 ID、未知引用、非法流程和缺语言。 |
| [D03](cards/D03.md) | 分离资料草稿和发布版本 | 完善 | 通过 | admin-routes 验证 A 在线、B 存草稿、旧窗口 409、B 发布、回滚 A。 |
| [D04](cards/D04.md) | 补齐资料包的备份与恢复 | 完善 | 通过 | restore-regress 18/18，import-tx-regress 11/11。独立目录恢复资料、旧包兼容、坏引用拒绝、快照含资料。 |
| [D05](cards/D05.md) | 运营可编辑并预览单个场景 | 完善 | 通过 | admin-browser 验证通过后台表单选设备、三语校验、保存重载、发布与撤回。 |
| [D06](cards/D06.md) | 没有指定型号时也能按任务选型 | 完善 | 通过 | advisor-knowledge-gate 验证未知型号按任务选型、候选上限、撤回、隐藏、自有和稳定排序。 |
| [D07](cards/D07.md) | 让不同场景给出不同执行方案 | 完善 | 通过 | advisor-knowledge-gate 验证清洁和展会步骤、验收、排除项和撤回后回落。 |
| [D08](cards/D08.md) | 按具体任务核验技能证据 | 完善 | 通过 | advisor-knowledge-gate 验证任务、设备、固件、SDK、真机条件和证据期限。公开响应不含内部证据。 |
| [D09](cards/D09.md) | 按供方、任务与地区判断覆盖 | 完善 | 通过 | advisor-knowledge-gate 和 admin-routes 验证州、城市、设备、现场服务与时区，跨区或远程不确认现场覆盖。 |
| [D10](cards/D10.md) | 运营可以维护技能与覆盖证据 | 完善 | 通过 | Chrome --evidence-only、admin-routes 66/66。验证商品页入口、错误焦点、技能与覆盖的发布撤回和公开输出隔离。 |
| [D11](cards/D11.md) | 按设备与完整时间窗核验档期 | 完善 | 通过 | advisor-knowledge-gate 验证完整时窗、数量、资源、时区错配、容量不足、过期、模糊日期。 |
| [D12](cards/D12.md) | 只计算同一服务范围的参考小计 | 完善 | 通过 | advisor-knowledge-gate 验证 USD/JPY、按台天、溢出、已过期及自有设备不计设备费。 |
| [D13](cards/D13.md) | 让运营能维护和预演费率档期 | 完善 | 通过 | Chrome --operations-only、admin-routes 66/66。三条批量错币种预演零写入，修正后保存草稿，验证参考小计、档期、发布和撤回。 |
| [D14](cards/D14.md) | 提交时复查方案并保存服务端快照 | 完善 | 通过 | project-payload-gate 39/39，拒绝旧版本和伪造候选。重放仍复用原编号。smoke 24/24，store-regress 87/87。 |
| [D15](cards/D15.md) | 客户能选方案并看懂变更 | 完善 | 通过 | admin-browser 390 宽验证两选一、资料变更拦截、复核保留表单、设备选项和后台快照一致。 |
| [D16](cards/D16.md) | 验收运营录入到客户选型的全过程 | 验收 | 通过 | Chrome --operations-only 从空目录走完整表单、三语首页、0/1/2 候选和撤回，admin-products-gate 33/33、product-schema-regress 32/32、advisor-replay 72+8。真实供方、设备与接单资料待运营验证。 |

## M · P1 · 让模型补充理解能力

| 卡 | 任务 | 类型 | 状态 | 可复跑证据或阻塞 |
|---|---|---|---|---|
| [M01](cards/M01.md) | 模型只能提出有依据的候选 | 完善 | 通过 | advisor-model-gate 与 advisor-gate。核对原文证据、否定、金额与台数、禁止字段及改口，候选不自动写入。 |
| [M02](cards/M02.md) | 为小召隔离模型配置与停用开关 | 完善 | 通过 | advisor-model-gate、config-gate、admin-routes 68/68。隔离旧配置、校验 URL、脱敏配置与导出。 |
| [M03](cards/M03.md) | 验证 Gemini 兼容请求与失败降级 | 完善 | 通过 | advisor-model-gate、ai-adapter-gate 55 项。回环验证 Gemini 兼容路径、Bearer、模型切换、单次调用与故障降级。真实 Gemini 未联调。 |
| [M04](cards/M04.md) | 提供发送前的三语本地选择 | 完善 | 通过 | Chrome --model-only、admin-browser、contact-failure-browser、三语与文案检查。核对三语授权、撤销、默认未选择及说明。 |
| [M05](cards/M05.md) | 仅在明确允许且有必要时调用模型 | 完善 | 通过 | advisor-model-gate。授权版本不符、固定选项、转人工和独立配额限制均零外发，回环确认模型请求剔除明文联系方式。 |
| [M06](cards/M06.md) | 让用户逐项接受或拒绝模型建议 | 完善 | 通过 | Chrome --model-only、advisor-model-gate。三语接受、拒绝、主动确认冲突、撤销及刷新均通过。 |
| [M07](cards/M07.md) | 运营自检要分清模拟与真实调用 | 完善 | 通过 | Chrome --model-only、admin-routes 68/68、admin-browser。后台默认本地，展示配置、资料版本与诊断。公开访问无权限，报告不含客户原话。 |
| [M08](cards/M08.md) | 对比本地与模拟模型的 72 条结果 | 验收 | 通过 | advisor-model-gate 本地 72/72 且零调用，回环 72/72、60 次调用、23 次预期降级。断开模拟上游后临时项目写入成功。独立评测 80/80，observability-gate 29/29。 |

## F · P2 · 验证跟进与转化

| 卡 | 任务 | 类型 | 状态 | 可复跑证据或阻塞 |
|---|---|---|---|---|
| [F01](cards/F01.md) | 保留每个项目的跟进历史 | 补齐 | 通过 | admin-routes 77/77、admin-browser、Chrome --followup-only 退出 0。首次联系、首次报价、重复保存、关闭原因、回退、归档与 CSV 已按独立项目实测。 |
| [F02](cards/F02.md) | 让顾问能找到下一批要跟进的项目 | 补齐 | 通过 | admin-routes 77/77、admin-browser、Chrome --followup-only 退出 0。组合条件、同邮箱项目、CSV、无结果和重置均通过。 |
| [F03](cards/F03.md) | 只记录必要的咨询事件 | 补齐 | 通过 | advisor-metrics-gate、observability-gate 29/29、config-gate、docs-gate 退出 0。临时 HTTP 确认权限、隐私信号、禁止伪造、重启去重、过期清理及采集故障独立。 |
| [F04](cards/F04.md) | 记录客户在哪一步停止 | 补齐 | 通过 | Chrome --metrics-only、admin-browser、advisor-metrics-gate 与 npm run check 退出 0。实际可见卡片滚动及刷新去重、初案和确认、同会话两项目、直联、垃圾、失败隔离和无原话已核对。 |
| [F05](cards/F05.md) | 让看板能解释询价和成交率 | 补齐 | 通过 | advisor-metrics-gate、admin-routes 77/77、admin-browser 与 --conversion-only 退出 0。真实临时项目校验分母、50% / 40% / 25%、筛选、隐私、空样本和小样本；回环停用演练核对模型降级。 |
| [F06](cards/F06.md) | 验收所有入口与移动端体验 | 验收 | 通过 | Chrome --entries-only、admin-browser、contact-failure-browser、check 和三语校验退出 0。三语 320/390/430、768/1024、1366/1440/1920 布局均通过。390 英语逐一咨询 17 类目录、3 个设备快捷和长文本，实按回车并切语、返回。后台导出、日元和美元、伙伴及直联复用项目专项。手机真机待验。 |
| [F07](cards/F07.md) | 把关键回归纳入持续检查 | 验收 | 通过 | ci-gate、docs-gate、npm test 退出 0，13 组小召专项进入单一检查链。独立负向样本触发三项失败并各退出 1，正常样本复跑通过。 |
| [F08](cards/F08.md) | 发布候选验收与停用演练 | 验收 | 通过 | 候选 `45abf40` 的 pack:static、pack:static:check、npm test、git diff --check 均退出 0。独立 Chrome 商品回归完成。回环停用、本地人工交接、重启查询与恢复回归 18/18 见 [发布候选验收](RELEASE.md)。 |
