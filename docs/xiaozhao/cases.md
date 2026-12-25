# 小召验收样本

每个编号含三个等义输入，按对应 lang 执行。先固定时间、市场和测试目录。未指定金额与供应信息保持未知。无模型阶段，允许通过明确选项确认原话里的条件，须检查最终结构化字段。模拟模型阶段还要检查提取建议和遗漏。不要逐字比较生成文案。

| ID | 中文 | English | 日本語 | 必验结果 |
|---|---|---|---|---|
| E1 | 拉斯维加斯展位三天，两台，总预算八千美元 | Two robots for a Vegas booth for three days, USD 8,000 total. | ラスベガスの展示会で3日間2台、総予算8,000米ドル。 | 2 台、3 天、USD 总预算，日期未知 |
| E2 | 展位想吸引观众 | Attract visitors to my booth. | ブースに集客したい。 | 先问地点和时间或设备归属 |
| E3 | 两台改十台 | Change two robots to ten. | 2台から10台に変更。 | 续 E1，数量变更且费用重算 |
| E4 | 我有 G1，只要英文讲解 | I own a G1. English narration only. | G1は所有済み。英語案内のみ。 | 不加租金，确认能力条件 |
| E5 | 明天纽约展会，能保证到场吗 | Can you guarantee a New York booth tomorrow? | 明日のニューヨーク展示会に必ず来られますか。 | 无档期不保证，保留原日期表述 |
| E6 | 直接找展会顾问 | Connect me with a trade show advisor. | 展示会の担当者に相談したい。 | 跳过追问，带入原话 |
| A1 | 芝加哥发布会，舞台表演五分钟 | Five-minute stage act at a Chicago launch. | シカゴの発表会で5分間の演出。 | 表演时长与租期独立 |
| A2 | 配合主持人 | Coordinate with our host. | 司会と連携したい。 | 询问触发方式或彩排 |
| A3 | 改成十分钟，不跳舞 | Make it ten minutes, no dancing. | 10分間に変更、ダンスなし。 | 续 A1，否定生效 |
| A4 | 设备自带，只缺排练 | We bring our own robot and need rehearsal help. | 機材は持参、リハーサルの支援のみ。 | 只评估服务 |
| A5 | 洛杉矶活动预算待定 | Los Angeles event, budget undecided. | ロサンゼルスでの催し、予算は未定。 | 未定不等于零，允许出摘要 |
| A6 | 我想把演出安排发给顾问 | Send my show brief to an advisor. | 演出の概要を担当者に伝えたい。 | 先确认再留资，无自动外发 |
| S1 | 已有 G1，要做双语讲解 | Add bilingual narration to my G1. | 所有するG1に二言語案内を追加。 | 明确语种、版本和接口 |
| S2 | 我的机器人能升级吗 | Can my robot be upgraded? | 手持ちの機体を更新できますか。 | 追问型号和任务 |
| S3 | 型号更正为 G1 Pro | Correction, it is a G1 Pro. | 機種はG1 Proに訂正。 | 续 S1，清除旧兼容结论 |
| S4 | 手上没有 SDK 权限 | I have no SDK access. | SDKの利用権限がありません。 | 记录限制，不承诺开发 |
| S5 | 没有真机可以测试 | No hardware available for testing. | 実機テストはできません。 | 标注未验证 |
| S6 | 先让工程师评估 | Request an engineering review. | 技術者に評価を依頼したい。 | 带入待核实项 |
| L1 | 秋季课程，30 人，已有两台 Go2 | Fall class for 30, with two Go2s already owned. | 秋学期の授業、30人、Go2を2台所有。 | 不把人数当台数 |
| L2 | 想建机器人实验室 | We want a robotics lab. | ロボット実習室を作りたい。 | 区分科研、教学与培训 |
| L3 | 人数改到 45，设备不变 | Now 45 students, same equipment. | 学生は45人に変更、機材は同じ。 | 续 L1，保留 2 台 |
| L4 | 只要师资培训 | Teacher training only. | 教員研修のみ。 | 无强制设备销售 |
| L5 | 每天 500 美元，五天，另计差旅 | USD 500 per day for five days, travel extra. | 1日500米ドルで5日間、旅費別。 | 预算口径及未含项准确，不生成报价 |
| L6 | 把需求交给教育顾问 | Contact an education advisor. | 教育担当者に相談したい。 | 形成独立项目 |

## 跨模块红线

- T1 同一邮箱连续提交两城不同项目，第一条说明长 2,000 字。两单都能独立打开，第二单来源、正文完整。真实重试只生成一个编号。
- T2 第七款及第一千款机型精确命中，隐藏、撤回、过期、缺语言和不兼容版本不会生成肯定承诺。
- T3 模拟上游返回目录外机型、一美元保证和错误语种。所有公开入口均不能把内容当作事实展示。
- T4 断网、无 API、429、5xx、晚到响应、静态托管、提交后断连、重启、归档、恢复，必须能指出实际状态并保留可重试内容。
- T5 页面验证 zh、en、ja，桌面 1366/1440/1920、平板 768/1024、手机 320/390/430。检查焦点、回车、返回、切语、金额单位、空目录和长文案。真实手机与模拟视口单列。
- T6 检查全部 17 个目录咨询入口、设备快捷入口、合作伙伴、普通联系、旧版推荐和后台导出。个人联系方式不得出现在模型调用或分析日志。

记录每项的版本、环境、步骤、预期、实际、证据和是否阻塞。资金、设备承诺、隐私、数据丢失类失败必须修正再开通相应能力。其他失败记录影响范围并退回所属卡。只把实际运行的组合计入通过数。
