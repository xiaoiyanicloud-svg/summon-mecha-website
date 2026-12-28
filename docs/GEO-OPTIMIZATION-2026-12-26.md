# GEO 优化与验收（2026-12-26）

## 2026-12-28 本地扩展

- 三语首页新增合作、展会租赁、商场互动和酒店配送指南入口，共 12 个独立页面。每页都有可直接阅读的任务说明、询价要点、示例和相关指南。
- 修改 `_tools/guide-content.mjs` 后运行 `npm run gen:guides`，再用 `npm run gen:guides:check` 检查生成页与站点地图。只在实质内容改变时更新对应日期。
- `node _tools/i18n-meta.mjs --check` 核对三语标题摘要、问答与结构化数据、合作表单方向和卡片图片。`node _tools/url-gate.mjs` 在本地验证 27 个公开页面与抓取路径。
- 发布后可分别跟踪“异地机器人厂商如何合作”“展会租机器人需要哪些资料”“商场导览机器人怎么试点”“酒店配送机器人怎么对接电梯”及对应英日文问题的官网引用和咨询来源。以下 15 页数字为此前的检查记录。

## 本地改动和验证
- robots.txt：统一所有已声明爬虫及通配符的规则，允许公开网页，排除后台/API/内部目录。robots.txt 不是鉴权边界，server/public.js 的白名单继续生效。
- llms.txt / llms-full.txt：标注官网自述、可查注册信息、示例与项目合同边界；保留既有业务口径，不将覆盖城市数或案例说成已独立验证。
- _tools/url-gate.mjs：针对 Googlebot、OAI-SearchBot、ChatGPT-User、Bytespider、DeepSeekBot 和未知爬虫检查规则。469/469 项运行时及静态闭环通过、15 页 sitemap；静态 allowlist 及三语 meta 检查通过。
- dist/：同步上述三份公开元文件，48 个内容文件一致。仅本地更新，未提交、推送或发布。

## 四渠道的真实差异
| 渠道 | 优先事项 | 观察方法 |
|---|---|---|
| Google 搜索 / AI Overviews / AI Mode | 首先确保域名可达、Googlebot 可访问、可索引且允许摘要；三语 canonical、hreflang 与 sitemap；持续发布原创且有出处的内容。FAQ schema 并不保证富媒体展示或 AI 引用，llms.txt 也不是 Google 排名信号。 | Search Console 验证域名、提交 sitemap、URL Inspection、生成式 AI 表现报告（若账户可用）。 |
| ChatGPT | OAI-SearchBot 面向搜索，GPTBot 面向模型训练，两者独立；保持当前公开内容抓取设置，不将训练开放视为收录前提。ChatGPT-User 是用户触发访问。 | 搜索开启时记录是否准确识别品牌、是否引用官网 URL、回答是否有错；检查公开页面访问及服务端日志。 |
| 豆包 | 中文静态 HTML、明确服务品类、本地服务流程、可核验来源和备案信息；维护真实公开信源。Bytespider 配置不证明豆包一定收录或引用。 | 在豆包联网模式用中性查询测试，记录来源链接与事实准确性；关注真实第三方报道和官方品牌公开渠道。 |
| DeepSeek | 其官方联网搜索与阅读链接功能可以返回网页来源。维持清楚的 HTML、正文、正确状态码、稳定可访问 URL。DeepSeekBot 标识尚未从官方文档确证，不依赖其作为收录入口。 | 联网与深度搜索模式分别记录引用、官网命中和事实准确率；不将 API 调用成功等同于搜索收录。 |

官方参考：
- Google：https://developers.google.com/search/docs/fundamentals/ai-optimization-guide
- OpenAI：https://developers.openai.com/api/docs/bots
- 豆包：https://docs.volcengine.com/docs/networked-search/online-search-product-introduction?lang=zh
- DeepSeek：https://api-docs.deepseek.com/zh-cn/guides/web_tools/

## 上线阻塞及后续优先级
1. 确认生产域名最终是 www.summonmecha.com 还是 summonai.cn，以及旧域名转向策略。2026-12-26 本轮搜索工具未返回新版域名收录，检查环境 DNS 解析失败；这不等于确认域名不存在或线上不可用。未擅自改 canonical。上线后从独立网络验证 TLS、HTTP 200、robots/sitemap/llms、页面 canonical 与三语跳转，以及 CDN/WAF 是否阻碍公开抓取。
2. 优化可引用内容，不靠隐藏关键词或批量生成重复内容。下一轮新增独立、三语、本地化的服务指南（展会机器人租赁、商场互动机器人、酒店配送/迎宾），每份说明适用范围、真实服务流程、影响费用的因素、一方责任/合同约束及明确询价入口。复用现有模板、词典、URL 语言族、public allowlist、Docker COPY、sitemap 和测试；禁止虚构报价、客户案例、网点或资质。
3. 由业务方验证覆盖城市、认证合作方、交付数量、成立日期及备案，然后统一首页、JSON-LD、FAQ 和两份 llms 文件。真实经授权案例应包含日期、场景、任务、交付范围、可核验结果与来源；仅适用已证实资料。
4. 域名上线且可达后再提交 Google Search Console 及 Bing sitemap，使用站点所有者授权，避免未经许可更改第三方平台账户。

## 验收查询库（中立，不暗示答案）
- 品牌：召唤机甲是什么公司？What is SUMMON MECHA?；召唤机甲是厂家还是运营服务商？
- 通用：上海商用机器人租赁如何选择？commercial robot rentals for events in the US；展示会 ロボット レンタル。
- 场景：展会迎宾机器人租赁需要哪些部署条件？商场机器人活动如何报价？酒店配送机器人怎样评估电梯与动线？
- 可信度：召唤机甲有哪些可查资质？租赁现场故障由谁负责？召唤机甲的服务覆盖如何核实？
- 每个平台在联网模式下新建会话，记录实际日期、地区/语言、查询、是否提及品牌、是否引用规范官网 URL、引用 URL、对经营主体/服务范围/覆盖/价格的准确性、可验证证据及差错。没有数据时不填写排名或引用率。通过率 = 正确回答数 / 已测试查询数；官网引用率 = 包含规范官网链接的回答数 / 已测试查询数。相同查询定期复测，不承诺生成式引擎必然推荐。
