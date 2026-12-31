# 召唤机甲 SUMMON MECHA — 全球官网

> 全球领先的商用机器人场景服务品牌运营商官网
> A global commercial robotics deployment platform.
> **One Call. Robots Everywhere.**

纯静态站点，零依赖、零构建。双击 `index.html` 即可预览，也可直接丢到任意静态托管 / CDN。

---

## 1. 快速开始

接手小召 Agent 时，按 [开发交接](docs/xiaozhao/START.md) 复跑测试，从 [当前任务](docs/xiaozhao/progress.md) 继续开发。

### 本地预览

```bash
# 方式一：起项目自带的 Node 服务（推荐，页面 + API + 后台全部可用）
node server/index.js
# Windows 也可以直接双击根目录的 启动本地预览.cmd

# 方式二：直接双击打开（file:// 可看版式，但没有 /api/*、没有后台）
start index.html
```

> 直接双击打开也能跑，但**视频背景在 `file://` 下可能被浏览器策略拦截**，
> 且首屏 AI 匹配、线索提交、`/admin` 后台都依赖 Node 服务，只有方式一才完整。
> 只想看静态版式时，用任意静态服务器（`npx serve .`）也行。

### 部署

先生成只含公开文件的发布目录（不要直接上传仓库根目录）：

```bash
node _tools/package-static.mjs   # → dist/：27 页 + assets + robots/sitemap/llms
```

`server/`、`_tools/`、`.github/`、`README.md`、`package.json`、`.env*` 不会进入 `dist/`。

`package-static.mjs --check` 在 CI 中只生成临时包做自检；如果本机已有 `dist/`，它会再逐文件比对，`dist/` 过期或缺少清单会直接失败，重新执行上面的生成命令即可。

- Vercel / Netlify / Cloudflare Pages：上传 `dist/`。这是纯静态站，没有 `/api/*` 与 `/admin`。
- 对象存储 + CDN（OSS / S3 / COS）：同步 `dist/`，`index.html` 设为默认首页。
- Nginx：`root /path/to/dist; try_files $uri $uri/ =404;`；要表单/后台时，另把 `/api/` 反代到 `node server/index.js`（见 §9）。
- Docker：见 §9，镜像已包含全部 27 页与 API。

---

## 2. 目录结构

```
召唤机甲-全球官网/
├── index.html                  # 单页官网（全部 7 个板块）
├── partners.html               # 合作伙伴指南
├── trade-show-robots.html      # 展会机器人租赁指南
├── mall-robots.html            # 商场机器人活动指南
├── hotel-delivery-robots.html  # 酒店配送机器人指南
├── privacy.html                # 隐私政策
├── terms.html                  # 服务条款
├── sla.html                    # 服务等级
├── trust.html                  # 信任与资质
├── llms.txt                    # LLM 可读站点摘要
├── en/                         # 路径版英文页（index + 4 个法务页 + 4 个指南）
├── ja/                         # 路径版日文页（index + 4 个法务页 + 4 个指南）
├── robots.txt                  # 搜索引擎抓取规则
├── sitemap.xml                 # 站点地图（含 hreflang）
│
├── server/                     # 零依赖 Node 后端（静态托管 + API，详见 §9）
│   ├── index.js                # HTTP 服务 / 路由 / 启动 / 健康检查
│   ├── http.js                 # 公共 JSON/HTML 响应、304、JSON body 读取
│   ├── static.js               # allowlist 静态服务、HTML 变体缓存、gzip/ETag、Range
│   ├── public.js               # 公开静态文件的 allowlist 判定
│   ├── admin.js                # 后台入口：登录 / 会话门 / 按域分发
│   ├── legacy-retirement.js    # 旧操作分类授权、只读与受限档案查询
│   ├── legacy-continuity.js    # 本地锁、快照清单和隔离恢复
│   ├── legacy-control.js       # 合成环境专用、顺序追加的移交登记
│   ├── legacy-writer.js        # 旧受理端和本区网关的写入版本核对
│   ├── legacy-source.js        # 合成来源离线折叠与归属投影，不启动存储
│   ├── legacy-operations.js    # 后台方法、路径和移交类别，见 docs/global-pc/legacy-operations.md
│   ├── admin-shared.js         # 后台公共层：响应 / body / 登录桶 / 审计
│   ├── admin-ui-assets.js      # 后台 UI 资源表与读取（CSS / 脚本）
│   ├── admin-rules.js          # 后台规则保存/导入校验（结构 + worker 正则）
│   ├── admin-leads.js          # 线索域：看板 / 列表 / 更新 / 删除 / CSV
│   ├── project-followup.js     # 独立项目阶段、跟进时间、历史与筛选
│   ├── advisor-metrics.js      # 第一方咨询事件、匿名关联、去重与保留期
│   ├── advisor-report.js       # 咨询会话漏斗和有效项目转化口径
│   ├── lead-filters.js         # 合作方向、跟进日期、线索列表与 CSV 共用筛选
│   ├── admin-analytics.js      # 看板分析 / 无 Cookie 流量 / 批量操作 / 隐私擦除
│   ├── admin-data.js           # 数据域：全量导出 / 导入恢复
│   ├── admin-backups.js        # 备份快照查询与手动触发
│   ├── admin-config.js         # 配置域：方案 / 规则 / 配置 / 改密 / 日志
│   ├── admin-ai.js             # AI 配置 / Webhook / 错误日志 / 站内图库
│   ├── advisor/                # 小召 7 层可验证咨询 Agent
│   │   ├── index.js            # POST /api/advisor/turn 总编排
│   │   ├── evidence.js         # 技能、覆盖、档期、费率证据匹配
│   │   ├── extract-local.js    # 三语确定性槽位与意图提取器
│   │   ├── extract-llm.js      # P4 证据约束远端提取器（OpenAI / Gemini）
│   │   ├── facts.js            # 公开咨询的字段、枚举与数量边界
│   │   ├── state.js            # P2 可修订状态机与依赖失效
│   │   ├── questions.js        # P2 三语 17 流程分支追问引擎
│   │   ├── knowledge.js        # P3 可核验资料库（技能/覆盖/费率/档期）
│   │   ├── planner.js          # P3 确定性核验规划器与安全护栏
│   │   ├── project.js          # P1 独立项目契约校验与幂等指纹
│   │   ├── eval.js             # 80 项评测（24 案例×3 语 + 8 项 P4 护栏）
│   │   └── admin.js            # 后台资料库 / 模拟调试 / 评测路由
│   ├── ai-config.js            # AI 与 Agent 私有配置（DATA_DIR/ai.json）
│   ├── config-history.js       # 方案 / 规则 / 资料库历史快照与回滚
│   ├── notify.js               # Webhook 指数退避重试与失败记录
│   ├── traffic.js              # 无 Cookie 服务端流量聚合（PV/UV/国家）
│   ├── admin-ui.js             # 后台 HTML 骨架
│   ├── admin-ui/               # 后台 CSS / 登录脚本 / 按 tab 拆分的控制台脚本
│   │   ├── app.css
│   │   ├── app-core.js
│   │   ├── app-retirement.js   # 登记移交后才载入的只读与归档面板
│   │   ├── app-dash.js
│   │   ├── app-leads.js
│   │   ├── app-solutions.js
│   │   ├── app-rules.js
│   │   ├── app-products.js     # 商品库 tab：主库状态 / 同步与回滚 / 官网差异编辑（只写 overrides）
│   │   ├── app-logs.js
│   │   ├── app-settings.js
│   │   ├── app.js
│   │   └── login.js
│   ├── store.js                # 线索与配置的唯一门面
│   ├── json-util.js            # JSON pretty 落盘格式与字节数的唯一实现
│   ├── settings.js             # settings.json 读写契约：256KB 上限 + 原子写
│   ├── import-tx.js            # 导入事务 journal：配置 stage / leads 成功后补配置 / 启动恢复
│   ├── store/                  # store 子模块：格式化 / 耐久写 / 归档 / 快照
│   │   ├── lead-format.js
│   │   ├── durable.js
│   │   ├── lead-lookup.js
│   │   ├── archive.js
│   │   └── snapshot.js
│   ├── auth.js                 # 口令哈希 / Cookie 会话
│   ├── config.js               # 环境变量唯一读取与校验
│   ├── contact.js              # POST /api/contact 线索收集
│   ├── content.js              # 场景方案卡读取/校验
│   ├── dochead.js              # 法务页头部/三语生成
│   ├── instance.js             # 单实例锁
│   ├── limits.js               # 单桶/双桶限频
│   ├── net.js                  # 客户端 IP / 代理信任
│   ├── products.js             # 商品库读取（stat 预检 4MB）
│   ├── product-profile.js      # 结构化商品字段校验与公开投影
│   ├── product-schema.js       # 商品库字段完整性 + 4MB/1000 条/单字段长度上限（后台导入 / 同步工具共用）
│   ├── product-source.js       # main 商品契约 → 官网 catalog 适配（三语 / 单条隔离 / 价格类型）
│   ├── products-overlay.js     # base + overrides 合并（官网差异编辑，不污染主库）
│   ├── catalog-sync.js         # 主库目录 → products.base.json 同步引擎（锁 / dry-run / 历史 / 回滚 / 状态）
│   ├── admin-products.js      # 后台商品库域：products 视图 / 同步状态 / 触发同步 / 回滚 / 覆盖保存（apply 受闸门限制）
│   ├── recommend.js            # POST /api/recommend AI 匹配（本地规则引擎 + 后台自定义规则）
│   ├── ai-provider.js          # AI provider 链：主库 AI → LLM → 本地规则（超时 / 熔断 / 响应映射）
│   ├── pc-public.js            # 审批内容清单、媒体授权及撤回
│   ├── pc-pages.js             # 三语 PC 目录与业务页的显式路由
│   ├── pc-assets.js            # PC 公共资源的版本引用
│   ├── pc-home.js              # 三语首页可回切的产品中心入口
│   ├── pc-gateway.js           # /pc-api/v1/ 受控市场路由，缺少独立登记时关闭
│   ├── media-proxy.js          # 主库图片代理 /media/main/*（host+前缀白名单 / 类型与大小限制 / 缓存 / 防 SSRF）
│   ├── observability.js        # 运维计数：AI 回退率/延迟分位、商品库库龄/隔离/孤儿、图片代理计数
│   ├── rule-limits.js          # rules.json 大小 / 条数 / test 与 result 单字段长度上限
│   ├── rule-schema.js          # 规则 result 四字段三语结构 / 单字段长度校验
│   ├── rule-worker.js          # 自定义规则的正则隔离执行器（worker_threads）
│   ├── security.js             # 公共 / JSON / 后台三套响应头
│   ├── solutions-default.json  # 场景方案内置默认值
│   └── data/                   # 运行时线索落盘（JSONL，已 gitignore）
│
├── assets/
│   ├── css/
│   │   ├── base.css            # 设计令牌 / 重置 / 排版 / 按钮 / 动效基元
│   │   ├── site.css            # 导航 / Hero / 各板块 / 页脚 / 弹窗 / 404
│   │   ├── responsive.css      # 断点：1440 / 1280 / 1024 / 900 / 720 / 520
│   │   └── noscript.css        # 无 JS 兜底：reveal 可见、FAQ 展开
│   │
│   ├── js/
│   │   ├── carousel.js         # 场景方案 11 卡自动轮播 + 手动接管
│   │   ├── flags.js            # 国旗/语言切换小图标
│   │   ├── i18n.js             # 中英日三语文案字典 + 语言切换
│   │   ├── map.js              # 点阵世界地图（数据生成，无地图图片）
│   │   ├── main.js             # 导航 / 滚动动效 / 场景切换 / AI 演示 / 表单
│   │   └── trust.js            # 信任与资质区块渲染
│   │
│   ├── img/                    # 实拍图（详见 §4 图片槽位）
│   └── video/
│       └── hero.mp4            # 首屏背景视频
│
├── _tools/                     # 门禁 / 回归 / 运维 / 截图脚本，部署时可删
│   ├── README.md               # 全部工具的分类索引（新增工具必须同步）
│   ├── *-gate.mjs              # 结构 / 安全 / 配置 / 文档门禁
│   ├── *-regress.mjs           # store / auth / restore 回归
│   ├── admin-*.mjs             # 后台真实浏览器 / 路由回归
│   ├── shot.mjs / shots.sh     # CDP 截图与批量截图
│   └── …                       # 其余见 _tools/README.md
│
├── _scaffold-backup/           # 原 uni-app 脚手架备份，本地保留，已 gitignore
└── CREDITS.md                  # 素材来源与授权
```

---

## 3. 页面结构

| # | 板块 | 锚点 | 说明 |
|---|------|------|------|
| — | 导航栏 | — | 固定顶部，滚动后毛玻璃 + 阴影；自动高亮当前板块 |
| 1 | Hero | `#hero` | 大标题 + **AI 提问条**（原独立区块已并入，见下）+ 场景切换；背景是 4 个真实部署场景自动轮播（慢速推拉 + 交叉淡入 + 换场光扫），可点击接管；可选视频覆盖层 |
| 2 | 场景解决方案 | #solutions | 默认 7 张方案卡，每 6 秒翻页，可暂停、拖动或用方向键切换。机型区 #robots 独立展示 5 类机器人。场景由后台配置，静态内容作为离线后备。 |
| 3 | 全球服务网络 | `#network` | 太平洋居中点阵世界地图（中国在左 / 美国在右）+ 中美市场高亮 + 枢纽脉冲 + 网络弧线（中国→四个市场 4 条 + 阿联酋↔沙特 1 条 + 美国国内链 3 条）+ 数据滚动 |
| 4 | 合作伙伴 | `#partners` | 设备、技术、渠道、场地、活动和运维合作入口，企业询价独立 |
| 5 | 关于我们 | `#company` | 品牌定位声明（非制造商、非商城） |
| — | 页脚 | — | 品牌 + 四栏导航 + 版权 |
| — | 联系弹窗 | — | 客户 / 合作两种模式，含校验 |

---

## 4. 图片槽位（换成自己的实拍图）

**所有图片都是「实拍图 + CSS 合成视觉」双层结构**：

```html
<div class="media">
  <div class="art art--humanoid"></div>   <!-- CSS 合成视觉：兜底 -->
  <div class="media__photo"
       style="background-image:url('assets/img/eco-humanoid.jpg')"></div>  <!-- 实拍图 -->
</div>
```

实拍图写在 `.media__photo` 的 `background-image` 上。**文件不存在时静默失败，
下层 CSS 合成视觉自动接管**——所以换图只需覆盖同名文件，不用改任何代码。

> ⚠️ 路径**必须直接写在 `background-image` 上**，不要抽成 `var(--src)`。
> 相对 `url()` 在自定义属性里会以 CSS 文件所在目录为基准解析（`assets/css/`），
> 而不是以页面为基准，路径会错。踩过这个坑，已在 `base.css` 注释里标明。

卡片图片默认只做轻微统一（`filter:saturate(.78) contrast(1.02) brightness(1.02)`），
鼠标悬停时提亮回魂 —— 见 `base.css` 的 `.media__photo`。
浅色主题下**不要**把图片压暗，否则整站会糊成灰。

### 当前图片清单

| 文件 | 用在哪 | 主题 |
|------|--------|------|
| `assets/img/hero-mall.jpg` | Hero 默认图 + OG 分享图 | 现代购物中心中庭 |
| `assets/img/hero-hotel.jpg` | Hero 场景「五星酒店大厅」 | 酒店大堂 |
| `assets/img/hero-expo.jpg` | Hero 场景「CES 科技展会」 | 科技活动现场 |
| `assets/img/hero-event.jpg` | Hero 场景「企业活动现场」 | 舞台演出 |
| `assets/img/eco-humanoid.jpg` | 方案轮播 · 人形机器人 | 机器人头部特写 |
| `assets/img/eco-ai.jpg` | 方案轮播 · AI 互动机器人 | 机器人躯干 |
| `assets/img/eco-industrial.jpg` | 方案轮播 · 工业机器人 | 协作机械臂 |
| `assets/img/sol-retail.jpg` | 方案 · 商业零售 | 商场中庭 |
| `assets/img/sol-hospitality.jpg` | 方案 · 酒店服务 | 酒店接待 |
| `assets/img/sol-events.jpg` | 方案 · 活动展会 | 展会现场 |
| `assets/img/sol-tourism.jpg` | 方案 · 文旅娱乐 | 舞台演出 |
| `assets/img/sol-education.jpg` | 方案 · 教育科研 | 教室 / 学习场景 |
| `assets/img/sol-enterprise.jpg` | 方案 · 企业展示 | 现代建筑立面 |
| `assets/video/hero.mp4` | 首屏背景视频 | 科技 / 机器人 |

> 方案轮播中的「服务机器人」「定制机器人」两张的实拍图槽位**已预接好**
> （2026-09-13）：把素材放到 `assets/img/eco-service.jpg`、`assets/img/eco-custom.jpg`
> 即自动升级为实拍图；文件不存在时静默失败，由重做后的 CSS 机身剪影兜底
> （旧版淡网格/雷达合成视觉图面太虚，已废弃）。

### Hero 视频（当前已接入）

当前 `assets/video/hero.mp4` 是**从 Figure AI《Introducing Figure 03》里切好的 15.02s 片**
（源片 8–23s）。**接入方式：**

- `assets/js/main.js` 里的 `VID_SEGMENT = { start: 9, end: 15 }` 只取后 6 秒可见镜头：
  源片 0–9s 是过曝白，叠白蒙版后首屏几乎空白，已跳过。
  换素材时把新片覆盖到 `hero.mp4`，再按新片可见区间改 `start` / `end` 即可。
- 规格：1280×720 / 23.976fps / H.264 Main / **无音轨** / 557KB / 360 帧。
- 播放时底层场景轮播会停止、进度条隐藏（否则进度条指向一个没在跑的东西）。

#### 播完停留 3 秒再重播

需求是「播到片尾 → 停在最后一帧 3 秒 → 从头重播」，这**不是**原生循环，由 JS 实现：

- `main.js` 的 `HOLD_MS = 3000` 控制停留时长。
- ⚠️ **`<video>` 上绝不能加 `loop` 属性**——浏览器原生 loop 会立刻重播，
  停留不会发生。`index.html` 里已去掉并留了注释。
- 实现：`timeupdate` 里到 `VID_SEGMENT.end` → `pause()` + 起定时器 →
  到时 seek 回 `start` 再 `play()`。若用户已点场景按钮接管（`is-off`）
  或已滚出视口，则不再自动起播。

实测时间线（每 500ms 采样，`duration=15.015`，`start=9`）：`ct` 从 9 递增到 15.02 → `paused=true`
保持约 3 秒（`ct` 恒为 15.02）→ `ct` 回到 9.0 继续播放。

#### ✅ 前 9 秒空白已跳过（2026-12-03）

源片 **8–17s 本身就是一段过曝白的"幽灵"镜头**（白底白影，机器人只有极淡的轮廓），
再叠上 Hero 的白色蒙版 `.hero__grade`，页面上就什么都不剩了。
原实现从 0s 起播，导致 15 秒里有约 9 秒首屏像"视频没加载出来"；
现在 `VID_SEGMENT.start=9`，只播后 6 秒（源片 17–23s）机器人可见的镜头，空白段不再出现。

历史截图：`.shots/clip03-src11.png`（空白）、`.shots/clip12-src20.png`（可见）。

#### ⚠️ 整体被白色蒙版冲淡（未解决）

Figure 03 素材是**高调黑白片**（背景全白）。Hero 的 `.hero__grade` 是一层白色
蒙版（为保住标题在实拍图上的可读性），盖上去之后机器人几乎褪成浅灰幽灵。
换成这段素材前用的 1X 片子**主体是深色头部**，能透过白蒙版立住，所以看不出这个问题。
要让它显出来，只能调低 `.hero__grade` 或选主体更深的镜头——但降蒙版会影响标题可读性，
属于设计取舍，**没有擅自改**。

#### 接缝实测（含旧素材对照）

这段素材**不存在任何循环动作**（机器人一直在位移并转向，全区间搜不到周期），
所以循环接缝是"选最不难看的一处"，不是无缝。用「回绕 PSNR vs 自然帧间连续 PSNR」
衡量（工具：`_tools/findseam.mjs`）：

| 素材 | 循环长度 | 回绕接缝 | 自然连续 | gap |
|---|---|---|---|---|
| 旧 1X 片（0→2s 硬切） | 2.0s | 17.54 dB | 34.68 dB | 17.14 dB |
| 曾选点 22.63–24.55 | 1.92s | **21.03 dB**（最好） | 35.93 dB | 14.90 dB |
| **当前 8–23s** | 15.02s | **13.79 dB**（最差） | 41.52 dB | 27.73 dB |

**注意当前这版的接缝比旧素材还差 3.8 dB**——这是"要 15 秒长度"换来的代价，
换个角度看：15 秒才跳一次，频次比旧素材的 2 秒低得多。取舍已确认。

⚠️ 最早的选点结论来自 `_tools/findloop.mjs` 的 MAE 度量，
**那个度量不可信**——机器人在画面里占比小、背景又过曝，整帧平均绝对差对腿部姿态
几乎不敏感，会选出"看着吻合、回绕时姿态跳变可见"的假最优。**要判断接缝请用 findseam.mjs。**

> ### ⚠️ 版权风险（上线前必须处理）
>
> 这段素材是 **Figure AI 的官方宣传片**，与之前的 1X 片子属于同一类：
> 第三方品牌宣传物料，**不是免版权素材**。
> 未经授权用在召唤机甲的商用官网上有法律风险。
> 上线前请换成**自有素材**、**已购授权素材**，或取得对方书面许可。
> 换法：直接覆盖 `assets/video/hero.mp4`，不用改任何代码。

> ### 📦 未裁剪的源片
>
> `assets/video/Introducing Figure 03.mp4`（**32.8MB**，379s 全片）是切片的素材源，
> **不参与页面加载**，但会随目录一起被部署上去。
> 上线前把它移出 `assets/video/`（挪到仓库外的素材目录）。

### 关于素材本身

Figure 03 全片是高调黑白产品片，与品牌定位（商用机器人场景服务）仍有偏差——
画面里是**产品展示棚**，不是商场/酒店/展会的真实部署场景。若后续要换，优先找：

- 商用场景（商场 / 酒店 / 展会 / 工厂）
- 机器人本体清晰出镜，且**主体色调偏深**（否则会被白蒙版冲淡，见上）
- 1920×1080 起，避免在首屏被放大后发虚（当前素材是 1280×720）

---

## 5. 多语言

**按访客来源自动出语言版（2026-09-13）**：后端在返回 index.html 时按
CDN 国家头（`CF-IPCountry` / `X-Vercel-IP-Country` / `X-Country-Code`，无 CDN 时降级按 Accept-Language）
判定访客归属，注入 `<html data-geo>`。优先级：**用户手动切换（localStorage）> 地域归属 > 浏览器语言**。
映射：中国大陆/港台/新加坡→中文，日本→日文，其它（含美国）→英文。
注意：ETag 含语言变体（不同国家访客不会互相命中 304 缓存）；HTML 响应带 `Vary: CF-IPCountry, Accept-Language`，
套 CDN 时确认 CDN 遵循 Vary 缓存多变体。

- 右上角 `中 / EN` 切换，默认跟随浏览器语言，选择会存 `localStorage`
- 文案全部集中在 `assets/js/i18n.js` 的 `DICT` 对象里，按 `zh` / `en` / `ja` 三组
- HTML 上通过 `data-i18n="key"` 绑定；占位符用 `data-i18n-placeholder`
- 切换时派发 `langchange` 事件，`main.js` / `map.js` 监听后同步动态文案
  （地图里城市名是 JS 生成的 SVG `<text>`，不走 `data-i18n`；map.js 监听
  `langchange` 后**只改标签文本和 SVG 的 `aria-label`，不重建 SVG**——
  重建会让入场动画重放一遍）
- **新增文案**：在三处 `DICT` 各加一行，HTML 上加 `data-i18n` 即可

---

## 6. SEO 清单

合作与场景指南由 `_tools/guide-content.mjs` 提供中英日内容。修改正文或公共资源后运行 `node _tools/bump.mjs` 和 `npm run gen:guides`，同步静态页、结构化数据和 sitemap。只有正文实质变化时才调整 updated 日期。三语首页的标题、描述和 FAQ 需要同时更新词典、静态 HTML 及 JSON-LD，运行 npm run meta:check 核对。

已具备：

- 语义化结构：`<header> <nav> <main> <section> <article> <footer>`，单一 `<h1>`
- 完整 meta：title / description / keywords / robots / author
- Open Graph + Twitter Card（含 `og:image`，社交分享出大图）
- `canonical` + `hreflang`（`zh-CN` / `en` / `x-default`）
- JSON-LD 结构化数据：`Organization` + `WebSite` + `Service`（含 6 项 OfferCatalog）
- `robots.txt` + `sitemap.xml`
- 首屏关键资源 `preload`，`fetchpriority="high"`
- 图片为 CSS 背景 —— 装饰性内容，不占 `<img>` 语义，避免空 alt 扣分

上线后要做的：

1. 把 `index.html`、`robots.txt`、`sitemap.xml`、JSON-LD 里的
   `www.summonmecha.com` 全部替换成真实域名
2. 补 `assets/img/og-cover.jpg`（1200×630，社交分享专用裁切）
3. Google Search Console / Bing 站长工具提交 `sitemap.xml`

---

## 6b. 搜索引擎适配（2026-09-14）

- **robots.txt** 已逐一声明：Google / Baiduspider / YisouSpider（神马）/ Sogou / 360Spider / bingbot / Bytespider 全部 Allow，外加 OAI-SearchBot（ChatGPT 搜索）、GPTBot、ClaudeBot、PerplexityBot 等 AI 爬虫；`/admin`、`/api`、内部目录屏蔽。
- **百度特殊性**：Baiduspider 不渲染 JS —— 方案卡虽由后台动态渲染，但 index.html 内置静态卡 + JSON-LD ItemList 兜底，爬虫可读。已加 `applicable-device`（移动适配声明）与 `no-transform`（禁转码）。
- **百度收录三件套（需人工，代码做不了）**：① 网站托管在国内 + 完成 ICP 备案（否则收录和排名都会受压制）；② 到[百度搜索资源平台](https://ziyuan.baidu.com)验证站点并提交 sitemap / 用 API 推送；③ 用 site:summonmecha.com 观察收录。
- **谷歌（美国）**：Search Console 提交 sitemap；结构化数据（Organization / WebSite / Service / ItemList / FAQPage / WebPage+dateModified）已齐，可用 Rich Results Test 验证。
- **FAQPage 双形态**：`#faq` 板块可见问答 + 同内容 FAQPage JSON-LD，是 Google 精选摘要与 ChatGPT 搜索引用的首选内容形态。改问答口径时两处要同步改（index.html 板块 + JSON-LD + i18n faq.*）。

## 7. 性能与降级策略

| 场景 | 行为 |
|------|------|
| 有视频（桌面端） | 循环播放指定镜头段，SVG 悬浮机器人退场，底层轮播停止 |
| 没有视频 / 移动端 ≤1024px | 4 张实拍场景自动轮播（7 秒一场，Ken Burns 推拉），SVG 机器人出镜 |
| 点了场景按钮 | 视频退场 + SVG 机器人回归，切到该场景照片，自动播放交出控制权 |
| `prefers-reduced-motion` | 不播视频、不轮播、不推拉，停在首个场景；所有内容直接可见 |
| `prefers-reduced-data` / 浏览器省流 | 不加载视频 |
| 视频加载失败 / 自动播放被拒 | 视频元素从 DOM 移除，轮播无感接管 |
| 滚出首屏 / 切到别的标签页 | 视频与轮播自动暂停，省电省流量 |
| JS 完全禁用 | `<noscript>` 兜底，所有内容可见、双语默认中文 |

### Hero 可读性策略（改这块前先读）

背景要「看得见的实拍场景」，文字又要「读得清」，这两件事天然打架。
本项目主题是**科技白**，所以做法是**用白色遮罩分区，而不是把画面压暗**：

- `.hero__grade` 的横向渐变只把**左侧约 40%（文字区）压成接近实底的白**，
  右侧大幅放开让实拍场景露出来。改这个渐变时别整体加深白色，否则场景就看不见了。
- `.chip` / `.btn--line` 用**浅色玻璃底**（`rgba(255,255,255,.7x)` + `backdrop-filter:blur`），
  压在画面的任何亮部上都成立，不依赖背景够不够白。
- `.hero__sub` / `.eyebrow` / `.hero__hint` 加**白色光晕** `text-shadow`，
  深色文字压在照片上也能立住。
- ⚠️ **标题 `.hero__title` 不能用 `text-shadow`，也不要加 `filter:drop-shadow`**：
  它用了 `background-clip:text` + `color:transparent`，`text-shadow` 会从透明字里透出来糊成一块；
  `filter` 会强制分层，把渐变色栅格化得发灰发虚。标题的锐利度靠左侧白色遮罩保证。

### 主题与配色

主题是 **科技白（Technology White）**：白底 + 细描边 + 大留白 + 品牌蓝点缀，
参照 Apple / Stripe / NVIDIA 的白底版块，不是电商白。

改配色**只动 `assets/css/base.css` 的 `:root` 令牌**，不要在组件里写死 hex：

- `--ink-000 … --ink-900` 是**明度阶梯，000 最浅、900 最深**。
  分区底色、卡片面、次要文字全走这套阶梯。
- 语义令牌：`--bg` / `--bg-soft`（交替分区）/ `--surface`（卡片面）/
  `--fg`–`--fg-4`（文字层级）/ `--hair` `--hair-2`（描边）/ `--panel`。
- 品牌蓝有两档：`--blue`（#2F80FF，用于色块、描边、图标）
  和 `--blue-ink`（#1B5FD9，**用于白底上的文字**，对比度才达标）。
- 阴影走 `--sh-sm` / `--sh-card` / `--sh-lift`，浅色主题靠柔和投影分层，不靠描边。
- `.art--*` 是图片缺失时的 CSS 合成兜底视觉，底色也要跟着主题走（见 `_tools/retint-art.mjs`）。

---

## 8. 已知事项

- **联系表单**在 HTTP(S) 下提交至同源 `POST /api/contact`，收到有效的 202 回执才显示成功。请求失败时保留表单并显示重试和邮箱，直接打开静态文件时可通过邮箱联系。
- **首屏小召**每轮请求一次同源 `POST /api/advisor/turn`。四格摘要、追问和待核实项使用同一份响应。请求超时或失败时保留输入，提供重试和人工入口。直接打开静态文件时显示人工联系方式。当前进度和专项回归见 [小召开发交接](docs/xiaozhao/START.md)。
- **首屏 AI 提问条的布局约束**（改之前务必先量，别按纸面推）：
  - `.hero` 是 `min-height:100svh`，左栏内容必须装进 `100vh − padding(130+52) − .hero__foot(54)`。
    1920×1080 下默认态正好 1080（刚好装满）；出结果后首屏会高约 53px 可滚。
  - 因此**出结果时提问条会收成一条**（`.console--hero.is-done` 隐藏标签行与示例/步骤行，
    268px → 130px），腾出的高度正好让结果面板落进折叠线以上。结果面板本身**不可再长高**
    （`.result--hero` 是紧凑 4 格，字号已收紧）。
  - 提问条上挂着 `.anim`，而 `heroIn` 是 `animation-fill-mode:forwards` —— 动画结束后
    `opacity/transform` 以**动画优先级**参与层叠，普通声明压不过。所以不要在这条上做
    opacity 隐藏或压暗（`.console.is-busy{opacity}` 对它是无效的，已有注释标明）。
  - `.scenes` 与标题/副标的间距用 `vh` 感知的 `clamp()`：高屏把左栏铺开、矮屏自动收紧。
- **⚠️ Hero 视频是第三方品牌片，上线前必须解决版权**：当前素材来自
  Figure AI《Introducing Figure 03》，不是免版权素材。详见 §4 的警示框。
- **地图（`assets/js/map.js`）是数据生成的抽象点阵图，不是地理精确投影**，用于表达「全球网络」意象。
  2026-09 改版后：等距圆柱投影、**太平洋居中**（经度 180° 在正中），所以中国在左、美国在右，
  **欧洲和非洲被 0° 经线切在左右两条边缘**——这是该投影的固有结果。重点市场为中国与美国
  （`CHINA` / `US` 两个手写多边形做国境高亮），次要为东京、新加坡、迪拜、利雅得。底图大陆是 119 个椭圆的并集近似。
  - 改底图几何后**必须截图校准**：椭圆全手调，补一个洞很可能顺手吃掉一段海岸线
  - 图上只保留具名枢纽（`CHINA` 国名 + 上海总部 + 美国旧金山/洛杉矶/奥斯汀/达拉斯-沃斯堡/休斯顿/纽约
    + 东京 / 新加坡 / 迪拜 / 利雅得），弧线分三组：中国→四个市场 4 条（全部从上海发出，
    其中跨太平洋那条用**负弧度系数朝南拱**，刻意绕开东京那条）、阿联酋↔沙特 1 条、
    美国国内 旧金山—洛杉矶—奥斯汀—纽约 一条链。
    2026-09 曾出现过一组无标注的覆盖城市点群，因图面太乱、且名单是自拟未经核实，
    **已整组删除**（要恢复：`map.js` 里 `COVERAGE` 处留了说明）
  - 德州两城（达拉斯-沃斯堡 `dfw` / 休斯顿 `hou`）**不能用 tier 2**：美国陆地点阵本身
    就是蓝色、半径 1.5，tier 2 的小点（r=2 + 淡色）会淹没在同色点阵里看不见。
    但也不能给光环——三城投影后只相距 6.4–9.2 单位，而光环半径 7（直径 14），
    三个光环必然糊成一坨。所以用 `tier:1` + **`halo:false`**（保留大点径、去掉脉冲光环）。
    奥斯汀的标签也因此从右侧改到左侧，腾出德州右侧给两个新城
  - 页面上的「51+ 覆盖城市」是**公司口径的数字，不由这张图支撑**；图上能点名的只有 11 个城市，
    要对外点名叫城市需业务方确认
  - 但「6 服务国家」**是图上能对上的**：中国、美国、日本、新加坡、阿联酋（迪拜）、沙特（利雅得）
    = 6 个有具名枢纽的国家。改这两个数字时注意区分：城市数无图上依据，国家数有
  - 阿联酋只标迪拜：国土太小，迪拜与阿布扎比在图上是 3px，画两个只会糊成一团
  - 窄屏（≤720px）地图等比缩到 37%，城市标签只剩 3.5px，所以那里隐藏 `.wm-label` 与
    脉冲光环，改用 `.mapbox__cities` 文字行列城市
- **主题是后改的**：原始规范写的是「主色 #080808 黑色」，后经确认改为**科技白**全站浅色。
  黑底版本没有保留分支，如需回退只能按 §7「主题与配色」把 `:root` 令牌改回去，
  同时要重跑 `_tools/retint-art.mjs` 并复原各卡片/弹窗/地图的颜色——不是一行的事。
- **`sol-tourism.jpg` 和 `hero-event.jpg` 是相近的舞台演出照**，文旅娱乐那张是黑白调，
  在浅色页面里偏灰，建议后续换成更贴合主题的素材（换图方法见 §4）。

---

## 9. 后端服务（server/）

零依赖 Node ≥18（只用内置模块 + 全局 `fetch`），一个进程同时干两件事：
**静态托管整站 + 提供 3 个 API**。

```bash
node server/index.js                      # 默认端口 8788；development 无口令时生成一次性随机口令并只打印一次
node --env-file=.env server/index.js      # 带配置启动（复制 .env.example 改名 .env）
docker compose up -d                      # 先在 .env 配 ADMIN_PASSWORD；production 无口令会拒绝启动
# 或：docker build -t summonmecha . && docker run -p 8788:8788 -e ADMIN_PASSWORD='强口令' summonmecha
```

> 镜像用显式 COPY 白名单；新增页面或 `en/`、`ja/` 这类语言目录后跑
> `npm run deploy:manifest`。CI 会拦截 COPY 遗漏，并在容器里逐个请求 27 个 sitemap URL。

Windows 下也可以**双击项目根目录的 `启动本地预览.cmd`**，效果等同 `node server/index.js`：
会自动切到项目目录、挑一个可用的 Node、开 8788 端口，关掉黑窗口即停止服务。

> 看到 `ERR_CONNECTION_REFUSED` 就是这个进程没在跑（常见于重启电脑、或终端被关掉），
> 不是浏览器或代码问题——重新双击启动即可。

### 单实例约束（必须遵守）

这个服务**只支持单进程、单写者**：会话、限流桶、线索缓存、快照互斥都在进程内存里；两个进程同时跑会让限流各算一份、会话随机失效、归档/快照互相踩。启动时会在 `DATA_DIR/.instance.lock` 写 PID/host/token，第二个进程看到活 PID 会直接 exit 1，不会碰数据。

锁是**本机锁**，不是分布式锁；多副本/PM2 cluster/Kubernetes 横向扩容都不支持。进程被强杀后锁文件可能残留，下次启动会检测 PID 已死并自动回收；如果 PID 被系统复用，人工删掉 `.instance.lock` 即可。确实要多副本，必须先把限流、会话、缓存外置，并把线索写路径改成单写者。

### 存储模块边界

`server/store.js` 仍是唯一门面，负责线索读写、恢复、CRUD 和导出；纯逻辑与低层原语在 `server/store/`：

| 文件 | 职责 |
|------|------|
| `store/lead-format.js` | JSONL 折叠（merge / delete）、导入记录序列化；纯函数，不碰 fs |
| `store/durable.js` | fsync、追加写、tmp+rename 原子替换 |
| `store/lead-lookup.js` | 按邮箱查热线索，从热文件及归档重建项目提交键与删除记录 |
| `store/archive.js` | 归档清单、条数缓存、归档总数 |
| `store/snapshot.js` | 整库快照、`.partial` 完成标记、保留 28 份 |

`_tools/store-module-gate.mjs` 会阻止这些实现被复制回 `store.js`，并把 `store.js` 行数上限锁在 540；`syntax-check.mjs` 会递归检查 `server/**/*.js`。同进程多实例（测试）通过工厂接收各自的 `DATA_DIR` / `LEADS_FSYNC`，不共享缓存。

`index.js` 只保留路由与启动；请求层和静态托管已拆到：

| 文件 | 职责 |
|------|------|
| `server/http.js` | 公共 JSON/HTML 响应、304、JSON body 读取（含 Content-Length 预检） |
| `server/static.js` | allowlist 静态服务、HTML 变体缓存、gzip/ETag、Range/206 |

`_tools/http-gate.mjs` 锁住 `index.js` ≤ 340 行，并断言 `send()` 的 JSON/HTML CSP 分流、body 超限和 `bytes=-N` Range 语义不被改回旧实现。

### API

| 端点 | 方法 | 说明 |
|------|------|------|
| `/api/health` | GET | 存活探针 `{ok,uptime,ts}` |
| `/api/contact` | POST | 线索收集：校验 → 蜜罐/速度反垃圾 → `server/data/leads.jsonl` 落盘 → 可选 Webhook 通知。蜜罐命中返回假成功（202），非法请求 400，超频 429 |
| `/api/advisor/turn` | POST | 公开多轮咨询默认使用本地规则，返回客户事实、下一问、评估草案和待核实项。独立模型配置启用并经访客选择后，可补充待确认的事实候选。咨询轮次本身不会写入线索。 |
| `/api/advisor/events` | POST | 站内咨询事件，默认关闭。仅接收阶段和固定维度，不接收原话或联系方式。 |
| `/api/content/catalog` | GET | 已上架的结构化商品，每次最多 24 款，仅公开三语名称、分类、规格、租售说明和附件。供应方只在后台维护。 |
| `/api/recommend` | POST | 旧页面兼容入口。接收 `need` 与 `lang`，用本地规则返回四段三语评估提示及 `ref`、`source`、`mode`、`reasonCode`。 |
| `/media/main/*` | GET/HEAD | 主库图片同源代理（`MAIN_MEDIA_BASE` 留空即关闭）。只转发白名单 host + 路径前缀下的位图，不跟 302、不转发凭证，SVG 415、超大 413、404/超时 302 到 `/assets/img/logo-mark.png`。详见 `docs/MAIN-RUNBOOK.md` |

### 管理后台（/admin）

浏览器访问 `http://localhost:8788/admin`，输入口令进入（`ADMIN_PASSWORD`；development 未配置时会生成一次性随机口令并在启动日志打印一次，**不再有固定默认口令**；**production 下没有 `ADMIN_PASSWORD` 且没有 `DATA_DIR/admin.json` 会直接拒绝启动**）。会话为 HttpOnly Cookie，12 小时有效；登录 15 分钟内限试 8 次。

| 标签页 | 功能 |
|--------|------|
| 数据看板 | 今日新增、待跟进、逾期、垃圾拦截、合作方向转化、小召独立项目转化与匿名咨询会话漏斗 |
| 线索管理 | 按时间、合作方向、跟进状态、负责人或关键词筛选，支持批量指派与安排跟进。CSV 沿用筛选条件，附合作方向及独立项目的阶段与跟进历史。历史未分类的合作线索归入通用合作 |
| 场景与机型 | 默认 7 张场景卡和 5 张机型卡。支持三语名称、说明和图片替代文本。发布、回滚或导入前检查站内图片。后台保存时校验配置版本，遇到 409 请先保留编辑内容再刷新 |
| 推荐规则 | 在线编辑首屏「AI 召唤」的关键词匹配规则（JSON，test 正则 + zh/en/ja 三语结果），保存即对前台生效；清空则回落内置规则。顶部显示线上链路、熔断状态、回退率与 p50/p95 延迟 |
| 商品库 | 主库快照（base，只读）+ 官网差异（overrides）：预演与正式同步、历史版本回滚、逐条覆盖编辑（留空=用主库值）、恢复主库值、孤儿差异清理；显示库龄、隔离与孤儿数 |
| 扩展配置 | 通用 JSON 配置位（`settings.json`），前台可经 `GET /api/settings` 只读消费，用于后续功能扩展 |

数据文件都在 `server/data/`（已 gitignore）：`leads.jsonl` 线索、`rules.json` 规则覆盖、`settings.json` 扩展配置、`products.json` 商品库、`admin.json` 口令哈希。`products.json` 缺失 / `null` / `{products:[]}` 视为无商品库；存在但 JSON 损坏、字段不完整或超过上限时，启动日志明确警告，`/api/recommend` 返回 500，静态页与线索提交仍可用，不再静默降级。商品库按后台实际落盘的 pretty JSON 计算硬上限：文件 4MB、1000 条、`id` 128 字符、三语 `name` 各 200 字符、`scenarios` 50 项且单条 2000 字符、`qty` 100 字符、`scene/deploy/delivery` 三语各 2000 字符；后台导入、`sync-products` 和运行时读取共用同一份 `product-schema`，后台导出遇到超限/损坏商品库返回 500，不会把整份超大文件塞回导出包。`rules.json` 有硬上限：文件 256KB（按后台实际落盘的 pretty JSON 字节计算，不是 compact 字节）、50 条规则、单条 `test` 500 字符、`result` 四字段三语文本且每个字段 2000 字符；后台保存和导入在写盘前拒绝，运行时超限或结构不合法回落内置 4 条并在后台显示 `rulesError`。`settings.json` 同样按 pretty 落盘字节限制 256KB，后台 PUT/导入/公开 GET 共用 `server/settings.js` 的读写契约；超限或损坏时公开 `GET /api/settings` 返回 500，不再把整份超大文件读进内存后照常返回。自定义规则超时/worker 异常的降级结果只缓存 30 秒，避免一次冷启动超时被 10 分钟结果缓存钉死。运行时 `activeRules()` 只缓存 `test` 源串，正则编译与匹配都在 `rule-worker.js` 中执行；主线程不在规则重载时编译，worker 编译失败会回写 `rulesError` 并回落内置规则。后台保存/导入的规则语法校验也改由一次性 worker 编译，主线程不 `new RegExp`；推荐 worker 对同一文件签名复用已编译的 RegExp。规则 PUT 的 HTTP body 上限为 320KB（256KB 文件 + 64KB JSON 包装/排版余量），避免合法文件先被 413 拦掉。新增后台能力时按域改 `server/admin-leads.js` / `admin-data.js` / `admin-config.js`，公共响应/body/登录/审计改 `admin-shared.js`，规则校验改 `admin-rules.js`，入口 `admin.js` 只做登录、会话门和按域分发；页面骨架改 `server/admin-ui.js`，样式改 `server/admin-ui/app.css`，UI 资源表改 `server/admin-ui-assets.js`，控制台行为按 tab 改 `server/admin-ui/app-*.js`；入口 `app.js` 是唯一 ES module 入口，只静态 import `app-core.js`；`app-core.js` 通过后台 HTML 的 importmap 映射到版本化 URL，七个 tab 模块用 `import()` 按需加载，首屏只请求看板模块，动态 import 继承入口的 `?v=` 版本；每个 tab 的模块加载/渲染失败只在当前面板显示错误和重试按钮，不阻断其他 tab。`admin-ui.js` 只输出一个 `type="module"` 的 `/admin/app.js` 脚本。CSS、登录脚本、控制台脚本由 `/admin/*.css|js` 提供，HTML 引用与 app-core importmap 都带基于全部后台 UI 文件内容计算的 `?v=`：版本化 URL 可 `immutable` 缓存（公开资源 `public`，控制台脚本 `private`），裸 URL 仍 `no-store` + `noindex`；`app-core.js` 到 `app.js` 的十个控制台脚本都只允许已登录会话读取。

**方案卡的两个字段容易漏**（`solutions.json` / `solutions-default.json`）：

| 字段 | 取值 | 作用 |
|------|------|------|
| `type` | `rent` / `sale` / `custom` | 角标文案与配色：租/RENT/レンタル、售/SALE/販売、定制/CUSTOM/カスタム |
| `robot` | `true` / `false` | 机器人矩阵卡（窄版版式：媒体 16:10、标题 16px、标签蓝底） |

两者都有默认值（`rent` / `false`），所以**字段缺失不会报错，只会静默降级**——2026-11-30 修的就是这个：
数据里没有 `type`，线上 11 张卡全显示"租"，包括本该是"售"的人形机器人和"定制"的定制机器人。
后台「场景方案」里改服务模式下拉、勾选「机器人矩阵卡」即可，保存立即对前台生效。
### 环境变量（见 `.env.example`）

`NODE_ENV`（production 下无后台口令会拒绝启动）/ `PORT` / `DATA_DIR` / `NOTIFY_WEBHOOK_URL`（新线索通知，可选）/
`IP_SALT`（公网部署建议显式设置随机串；未设置时自动生成并持久化到 `DATA_DIR/ip-salt`；落盘只存 IP 哈希前 16 位）/
`CONTACT_RATE_MAX`(5/时/IP) / `RECOMMEND_RATE_MAX`(30/分/IP) /
`LLM_API_KEY` `LLM_BASE_URL` `LLM_MODEL`（可选真实 AI）/
`ADVISOR_METRICS_ENABLED`（第一方咨询事件统计，默认 `0`，口径见 [运营操作](docs/xiaozhao/OPERATIONS.md)）。

所有服务端变量只在 `server/config.js` 读取并做类型/范围校验。无效值会让进程启动失败。`config-gate.mjs` 核对配置、`.env.example` 和 `docker-compose.yml`，CI 用非默认值运行一次 compose 容器校验。`NODE_ENV=production` 时，若既没有 `ADMIN_PASSWORD`、也没有 `DATA_DIR/admin.json`，进程会拒绝启动。development 没有配置口令时会生成一次性随机口令并只打印一次。

接线 main 的那批键（`PRODUCTS_*` / `MAIN_*` / `RECOMMEND_PROVIDER`）**默认全部关闭**，含义、灰度顺序、回滚与排障见 §9c 与 `docs/MAIN-RUNBOOK.md`。

### 安全与合规基线

- 全站安全响应头（CSP / X-Frame-Options / nosniff / Referrer-Policy / HSTS / upgrade-insecure-requests）；**API 响应同样携带安全头**（2026-09-21）。后台 `/admin/login`、`/admin` 与 `/api/admin/*` 也已覆盖：HSTS、`frame-ancestors 'none'`、每次响应独立 nonce；`admin-browser.mjs` 用真实 Chrome 验证无 CSP violation、无 JS 异常。
- **Range/206 断点续传**（2026-09-21）：视频/大文件支持字节区间请求，拖动进度条与移动端按需拉流正常，单次默认最多 1MB。
  CSP 的 `style-src 'unsafe-inline'` 是必需的——图片槽位把 `background-image` 写在 style 属性上；后台的 `script-src-attr` 已收为 `'none'`，客户端不再生成 `onclick`/`onchange` 属性，表格操作走事件委托。
- 静态服务是 **allowlist**：27 个公开 HTML、`robots.txt` / `sitemap.xml` / `llms.txt`，以及 `assets/` 下白名单扩展名（css/js/图片/视频/字体）；`package.json`、`.github/`、`Dockerfile`、启动脚本、README 等根文件一律 404，路径穿越与反斜杠被拒。
- 只收集姓名 / 邮箱 / 公司 / 需求四项；IP 只落哈希。对外接第三方（Webhook / LLM）
  都会把你填的内容发出去——上线前请过一遍隐私政策口径。
- 限频是进程内存实现（重启清零），上公网建议前面再套一层 CDN/网关限流。

## 9b. 信任基础设施与事实仓库

面向尽调视角补的一组页面：**把已有的真材料变成可核验的形态**，而不是创造信用。
四条不可违反的原则：

1. **不虚构数据**（TEAM.md 红线）。事实槽位未配置 = 整行/整块隐藏，不用占位符、不用估算值。
2. **实质法律句子必须是静态 HTML**（百度不渲染 JS）。`[data-fact]` 只能承载公司登记类值
   （主体名称、信用代码、地址、保单号、SLA 数字、验证链接）；正文里禁止出现
   「注册地址：____」，只能写「以营业执照登记信息为准」。
3. **AI 数据处理披露只允许收紧，不允许放宽**。HTML 出厂携带「过度披露」版本；
   只有服务端明确回报 `ai.llmEnabled === false` 时，前端才换用收窄措辞。
   后端不可达 / 无 JS 时，访客读到的是强声明。
4. **后端挂掉不得出现错误态**。`/api/settings` 404 或非 JSON 一律视为「未配置」，
   页面静态部分完整可读。

### 页面

| 文件 | 内容 | 上线即有实质内容 | 依赖配置的槽位 |
|---|---|---|---|
| `trust.html` | 服务模式、交付流程、透明度承诺 | ✅ 静态段落 | 公司主体、资质、第三方核验、案例、团队、联系方式 |
| `privacy.html` | 收集范围、用途、Cookie、存储、AI 处理、留存、跨境 | ✅ 全部 | 数据保护联系人 |
| `terms.html` | 范围、询价报价、费用构成、交付、付款、变更取消、IP、免责 | ✅ 全部 | 违约金比例、准据法 |
| `sla.html` | 支持渠道、SLA 指标、责任划分表、保险 | ✅ 责任划分表 | 响应时限/可用率/备用机/操作员/违约金、保险四项 |

### 事实仓库（`server/data/settings.json`，后台「扩展配置 → 信任与资质」填写）

```jsonc
{
  "trust": {
    "entity":     { "legalName": "", "creditCode": "", "address": "", "founded": "" },
    "credential": [ { "name": "", "no": "", "issuer": "", "validTo": "" } ],
    "verify":     [ { "label": "", "url": "" } ],
    "insurance":  { "carrier": "", "policyNo": "", "coverage": "", "limit": "" },
    "sla":        { "respond": "", "uptime": "", "swap": "", "operator": "", "penalty": "" },
    "terms":      { "law": "" }
  },
  "cases": [ { "client": "", "industry": "", "region": "", "period": "", "result": "" } ],
  "team":  [ { "name": "", "role": "", "bio": "" } ]
}
```

- 每个值都可以是字符串，也可以是 `{zh,en,ja}` 三语对象（`assets/js/trust.js` 的 `pick()` 两种都认）。
- 数组里整条字段全空的条目会被跳过，不产生空卡片；`data-f-wrap` 行在值为空时连标签一起隐藏。
- **`GET /api/settings` 是公开无鉴权的** —— 不要往里放密钥、内网地址或私有链接。
- 2026-12-03 生产已配置 `trust.entity` 与三条官方核验入口（国家企业信用信息公示系统、信用中国、工信部备案系统）；`credential` / `cases` / `team` 仍为空，页面按“空值隐藏”处理，等真实证书、案例和团队材料再填，不造数据。
- CSP 限制：`img-src 'self' data:`、无 `frame-src`、`connect-src 'self'`。
  第三方核验标记图必须下载进 `assets/img/` 自托管；不能引外链图、不能嵌 iframe。
  纯 `<a href="https://…">` 出站链接不受影响。

⚠ **填之前先确认能否兑现**：写进 `sla.html` 的数字是可追责的承诺。
写一个做不到的响应时限，是把「缺证据」升级成「违约」，比不填更糟。

### 新增页面的流程（此前 README 缺失，补于此）

1. 复制任一新页为模板，改 `<html data-page="xxx">`（**必须**，见下）、`<title>`、
   `description`、`canonical`、`og:url`、hreflang 簇 —— **绝不照抄首页那套**，
   它们全指向 `/`，照抄会让新页自我声明为首页副本，被 Google 直接丢弃。
2. 在 `assets/js/i18n.js` 三个语言块各加一份 `page.xxx.title` / `page.xxx.desc` 与正文键。
3. 引用 `i18n.js` + （需要事实槽位时）`trust.js`，两个都必须带 `?v=`；
   忘了写也会被 `node _tools/bump.mjs` 自动补成当前内容哈希，但新页仍应带版本出厂。
4. `node _tools/i18n-lock.mjs --check`、`node _tools/i18n-text.mjs --check`、`node _tools/i18n-meta.mjs --check` 校验三语结构/文案/头部一致与引用可解析。
5. 补 `sitemap.xml`；Docker 部署还要在 `Dockerfile` 的 COPY 行里加上文件名，并跑
   `node _tools/deploy-manifest.mjs` 与 `node _tools/package-static.mjs --check`（CI 也会拦）。
6. `node _tools/bump.mjs` 后提交。

**关于 `data-page`**：`i18n.js` 的 `apply()` 用 `page.<name>.title/desc` 决定
`document.title`。没有 `data-page` 的页面（首页）行为不变；**忘了写，新页标题会被
首页标题覆盖**，四个页面变成四份重复标题。

**关于 `main.js`**：四个文档页**刻意不加载 `main.js`** —— 它顶层无保护地访问
`#burger` / `#summonForm` / `#modal` / `#contactForm` 等首页专属元素，任一缺失即整文件
停摆。文档页自带静态顶栏（`.doc-bar`）与精简页脚，页脚填充由 `trust.js` 独立实现。
同理，**不要把文档页链接加进首页 `#navMenu`**：`main.js` 用
`document.querySelector(href)` 找锚点，遇到 `.html` 链接会抛 `SyntaxError`，
整份首页脚本会死掉（现已加哈希链接守卫，但导航仍保持纯锚点）。

### 已知口径矛盾（需业务方拍板，代码不擅自改）

- `llms.txt` 指示 AI 引用「6 国 51+ 城」，而本文档 §4 明确记录该城市数**无图上依据**、
  点名城市需业务确认。
- 首页与 JSON-LD 宣称「500+ 商业场景交付」，同属自报数字。

### 法律文案免责

`privacy.html` / `terms.html` / `sla.html` 的文本是按代码实际行为与行业通行结构撰写的
**草案**，上线前应经法务过目。所有需要承诺数字的位置一律走「以双方签署的合同为准」兜底。

## 9c. 对接 main 前置模式（当前默认全关）

官网可以只用 main 的商品库与 AI 底座，自己的代码只保留薄薄一层「覆盖 + 兜底」。**这一整套默认是关的**：所有开关不开时，官网行为与没接 main 之前完全一致，`products.json`、规则引擎、线索存储都不受影响。

设计取舍：main 是商品与 AI 的唯一真相，官网只做三件事——**同步一份主库快照、记录官网自己的差异、在每个远端环节失败时回落到本地**。所以官网从不向 main 写数据，也从不让一次远端故障变成前台的空白页。

### 三个数据面

| 面 | 官网侧 | main 侧 | 失败时 |
|---|---|---|---|
| 商品目录 | `products.base.json`（快照，只读）+ `products.overrides.json`（官网差异） | `GET /api/platform/website/catalog` | 同步失败不落盘、保留旧快照；单条坏数据只隔离该条 |
| AI 召唤 | `server/advisor/` 提供公开咨询，后台模拟可使用 `server/ai-provider.js` | `POST /api/platform/website/recommend` 供已配置的后台适配器使用 | 公开咨询使用本地规则，接口故障时保留输入并提供人工入口 |
| 商品图片 | `/media/main/*` 同源代理 | 主库图片（公网可读） | 404/超时 → 302 本地占位图，不阻塞首屏 |

契约细节在 `docs/MAIN-CONTRACT.md`；**操作手册（开关总表 / 灰度顺序 / 同步命令 / 回滚 / 排障 / token 轮换）在 `docs/MAIN-RUNBOOK.md`**。

### 开关（都在 `.env`，全部默认关）

| 键 | 默认 | 一句话 |
|---|---|---|
| `PRODUCTS_OVERLAY` | `0` | 开 = 前台/AI 读「主库快照 + 官网差异」 |
| `PRODUCTS_SYNC_ALLOW_APPLY` | `0` | 开 = 后台能真正写 base / 回滚；关 = 只能预演 |
| `MAIN_CATALOG_URL` / `MAIN_CATALOG_TOKEN` | 空 | 主库目录接口（服务端只读 token） |
| `RECOMMEND_PROVIDER` | `auto` | `auto`/`main`/`openai`/`local`，`local` = 一键停远端 AI |
| `MAIN_AI_URL` / `MAIN_AI_TOKEN` / `MAIN_AI_TIMEOUT_MS` | 空 / 空 / `6000` | 主库 AI 与超时（前台总预算 8s） |
| `MAIN_MEDIA_BASE` 等 4 个 | 空 | 主库图片代理（host + 路径前缀即白名单） |

计划文档里提过的 `PRODUCTS_SOURCE` / `PRODUCTS_SYNC_MODE` 是**概念名，没有对应环境变量**，故意不做成键——加了也不会生效，只会变成假开关。映射表见 runbook §1。

### 灰度顺序（不能跳步）

1. **全关**：与现状一致（默认状态）。
2. **fixture 预演**：后台「商品库 → 预演」，只看差异，不写盘。
3. **fixture 真同步**：开 `PRODUCTS_SYNC_ALLOW_APPLY`，写入 base；此时前台还没变。
4. **开覆盖层**：`PRODUCTS_OVERLAY=1`，前台开始读 base；后台可逐条改差异。
5. **换真源**：配 `MAIN_CATALOG_URL/TOKEN`，先 dry-run 再 apply。
6. **接 AI**：配 `MAIN_AI_URL/TOKEN`，`RECOMMEND_PROVIDER=auto`。
7. **开图片代理**：配 `MAIN_MEDIA_BASE`。

3 和 4 的顺序不能反：先用 fixture 确认「前台读的是 base」，再去连真实主库；否则第一次真同步写坏，前台会立刻跟着坏。

### 回滚只有一个动作

改 env + 重启，不碰数据：

- `PRODUCTS_OVERLAY=0` → 前台立刻回旧 `products.json`（base/overrides 原样保留）
- `RECOMMEND_PROVIDER=local` → 只用内置规则
- `MAIN_MEDIA_BASE=` → 关闭图片代理

单条改坏用后台「恢复主库值」；整版同步错用「历史版本 → 回滚」。

### 已知边界（别当成 bug）

- 主库图片**必须公网可读**：代理不持有、不转发任何凭证。私有图或独立 CDN 域名需要额外的白名单方案（当前刻意没开 CSP 外域）。
- 主库 AI 现有格式只有中文：英文/日文页面会拒绝采用（`MAIN_LANG_UNSUPPORTED`），回落到本地规则；要三语就让 main 走契约四段式。
- 所有计数（回退率、延迟、代理命中）都在**进程内**，重启清零，不是持久化指标；没有接入告警系统，只能靠后台或 cron 拉 `/api/admin/products/status`。
- 首屏 AI 预算 8s 是硬约束：主库 AI 超时（默认 6s）+ 回落必须在这之内完成。

## 9d. 区域 PC 受控入口

仅增加 /pc-api/v1/ 前缀。默认不启用。原首页、静态资源、/api/*、/admin 和 /media/main/* 沿用原有路径。此处不签发数据库或模型凭据，不存储区域客户资料，不从浏览器参数推断区域。

服务只读取固定 DATA_DIR/pc-gateway.json 中的公开路由登记。文件需要由运维只读挂载，应用账号不得编辑，不能经管理导入或网站表单生成。登记文件不入仓库。顶层 enabled 必须为布尔真，origin 为官网精确 HTTPS Origin，targets 为一至两个已批准目标。每个目标的 origin 是后端的 HTTPS Origin，host 为对应的精确 DNS 主机名，markets 为该目标获准的市场码数组。每个目标一个独立主机。目标不得与官网同源，市场不得重复。测试环境才允许专用 127.0.0.1 端口。不要配置根域 Cookie、用户传入上游、通用代理或自动重投。

只有 GET /pc-api/v1/markets 会并行合并各目标的已发布公开选项，单侧失联时不显示该侧选项。带市场的请求只发往该市场的唯一目标。文件缺失或关闭时返回 404，登记矛盾时新入口返回 503。回退时撤销对应市场的新入口并保留其他路由。存量订单回调、售后和关闭销售是不同的控制范围，不能靠删除路由撤销合法存量受理。

接入前确认网关只允许约定主机、HTTPS、受控节点网络和独立配额。独立服务端执行来源、Cookie、权限与渠道复核。正式国家、域名、市场开关和投放未确认时维持关闭。联调与复跑见 [P01-A.2](docs/global-pc/P01-A.2.md)。

## 10. 辅助脚本（部署时可删）

```bash
node _tools/shot.mjs <url> <out.png> [宽] [高] [缩放] [等待ms] [evalJs]
#   例：node _tools/shot.mjs "file:///.../index.html" shot.png 390 844 2 4000
#   用 CDP 精确设定 CSS 视口 —— 不要用 chrome --window-size 截移动端，
#   headless 的窗口有最小宽度（约 494px），请求 390 只会得到裁切后的假象。
#   ⚠ 截 #network 地图时：evalJs 里加的 .is-live 会触发入场动画，而 evalJs 之后
#     只等 900ms 就截图 —— 弧线动画 3.2s、末条延迟 2.55s，拍到的几乎是空图。
#     要在 evalJs 里再插一段 CSS 把动画定格到终态：
#       #mapHost.is-live .wm-arc{animation:none;stroke-dashoffset:0}
#       #mapHost.is-live .wm-band{animation:none;opacity:1}
#       #mapHost.is-live .wm-hubs{opacity:1;transition:none}

node _tools/make-shot-page.mjs     # 生成截图用临时页 _shot.html（?e=板块&lang=en&click=选择器）
sh   _tools/shots.sh [mobile]      # 批量截图到 .shots/
node _tools/wire-images.mjs        # 批量把图片槽位写进 HTML
node _tools/retint-art.mjs         # 换主题后刷新合成视觉底色
sh   _tools/probe-video.sh <视频ID> # 探测 Pexels 视频 CDN 的真实文件名
```

### 10.1 代码自检（改完必跑）

```bash
node _tools/check.mjs            # 全站检查，有错误时退出码 1（可直接接 CI / pre-commit）
node _tools/check.mjs --strict   # 三语首页结构不一致也视为错误
node _tools/check.mjs --quiet    # 只输出警告与错误
```

检查内容：文本文件严格 UTF-8、内链与静态资源是否存在、head 必备项（charset / viewport / title / lang / DOCTYPE）、
`<img>` 的 alt、重复 id、每个 CSS/JS/图片/视频引用版本号等于内容哈希、三语首页结构指纹、非标准 CSS 属性（如 `html{zoom}`）。

### 10.2 服务端加固回归（改 server/ 必跑）

```bash
node _tools/syntax-check.mjs     # 语法检查：assets/js/*.js、server/*.js、_tools/*.mjs
node _tools/ci-gate.mjs          # CI 只跑 npm test，关键门禁不得从 package.json 消失
node _tools/hardening.mjs        # 自己拉起临时实例（随机端口 + 临时数据目录），79 项断言
node _tools/html-cache-gate.mjs  # 临时改 i18n.js 标题：同进程标题、ETag 必须变，旧 ETag 不得命中 304
node _tools/store-regress.mjs    # 存储层：合并补丁 / 撕裂行隔离 / 归档可见性 / 15 万条导出视图 / 快照导入互斥 / 保留守卫 / 写放大 / fsync / 快照不挡事件循环 / 轮换边界补丁 / 复制并发 / 删除墓碑 / 恢复 journal，68 条断言
node _tools/auth-regress.mjs     # 认证与限流：sha256 与旧档 scrypt 升级 / XFF 语义 / IPv6 /64 聚合 / 双桶 / 恢复通道 / CF 头，40 条断言
node _tools/admin-gate.mjs       # 后台口令边界：production 无口令/坏文件拒绝启动；env/admin.json 登录；development 随机初始口令且旧默认口令 403
node _tools/admin-browser.mjs    # 真实 Chrome：后台 CSP nonce、HSTS、登录、SPA 挂载与零 JS 异常；无 Chrome 自动跳过
node _tools/admin-routes.mjs    # 后台低频路由：settings / solutions / rules / import / logs 真登录、真写、真读，45 项
node _tools/product-schema-regress.mjs # 商品 schema：三语 / 四字段 / 唯一 id / qty / scenarios / dailyRate / 4MB·1000 条·字段长度上限，23 项
node _tools/products-gate.mjs   # 手工商品库：缺失/null/空库可启动；损坏/字段不完整/超 4MB 时推荐 500 但静态页可用；同 mtime/size 替换也刷新，9 项
node _tools/rules-gate.mjs      # rules.json：同 mtime/size 替换；损坏/非数组/坏条目/空 test/result 缺字段/单字段超 2000 字符显式报错；50 条/500 字符/256KB 上限；非法正则/主线程编译探针/后台 worker 校验/同签名编译复用；ReDoS 500ms 隔离；超时降级只缓存 30 秒，25 项
node _tools/import-tx-regress.mjs # 导入事务：正常提交 / leads 失败 / configs 补完 / leads 已提交 / leads 未提交 / leads 写后报错 / stage 清理 / 孤儿暂存清理 / 损坏 journal 拒绝 / prepared 放弃 / done 只清理，11 项
node _tools/sync-products.mjs --self-test # 商品同步：小程序字段映射 / 整包 schema 校验 / 原子写 / 校验失败不落盘
node _tools/instance-gate.mjs    # 单实例锁：同 DATA_DIR 第二实例拒绝启动，退出/强杀残留锁可回收
node _tools/smoke.mjs            # 同上，默认也是临时实例；传 baseUrl 才打指定服务
node _tools/smoke.mjs http://127.0.0.1:8788   # 打线上/本机常驻实例（会写一条 source=smoke 的测试线索）
node _tools/deploy-manifest.mjs # Dockerfile COPY 必须覆盖全部公开页（含 en/ ja/）
node _tools/config-gate.mjs      # 服务端 env 只能从 config.js 读；.env.example / compose 25+2 键对齐；5 个非法值必须启动失败
node _tools/static-allowlist.mjs # 静态服务 allowlist 与磁盘公开页双向一致；根目录非公开文件不得放行
node _tools/package-static.mjs --check # 静态发布包只许公开文件，不得混入 server/ 与 *.md
node _tools/repo-hygiene.mjs --strict # 仓库卫生门禁：备份目录不进 HEAD，且不得有未引用 assets
node _tools/restore-test.mjs --self-test # 恢复校验：2 条记录 + merge + delete 必须折叠通过，坏商品条目必须拒绝
node _tools/restore-regress.mjs  # 恢复链路：导出→导入、大 body、归档迁移、快照完成标记，9 项
```

> 两个脚本默认都**不碰** `server/data/`。以前 smoke 直接打 8788，跑 19 次就往生产线索库塞了 19 条"冒烟测试"。

`hardening.mjs` 专门守**"一个请求打崩整站"**这类事故，覆盖的是真实踩过的坑：

| 输入 | 曾经的后果 | 现在 |
|------|-----------|------|
| `GET /%00` | `fs.stat` 同步抛 TypeError，进程直接退出 | 400，进程存活 |
| `Cookie: sm_admin=%` | `decodeURIComponent` 抛 URIError，进程退出 | 302 到登录页 |
| 不存在的 HTML 页面 | 404 页被 `default-src 'none'` 拦掉样式，变成裸文本 | 正常带样式的 404 |
| 压缩失败 | 带着 `Content-Encoding: gzip` 头发明文，浏览器白屏 | 退回明文且不带头 |
| 文件在 stat 后被删 | 读流 `error` 无人监听，进程退出 | `res.destroy()`，只断这一个连接 |
| 根目录新增 `package.json` / CI 配置 | 旧 denylist 忘了加就自动公开 | allowlist 未列即 404，且不进入 `fs.stat` |

**服务端约定**

- 任何进入 `fs.*` 的字符串，先挡 `\0`；`fs.stat` 这类会**同步抛**的 API 一律包 try/catch。
- 请求主链路上的 `decodeURIComponent` / `JSON.parse` 一律包 try/catch，不允许裸调。
- 响应头先算好再 `writeHead`：一旦写了头就不能再改主体策略（gzip 就是栽在这）。
- 新增 async 路由处理函数必须 `.catch()`，否则异常会变成 unhandledRejection。
- 直接暴露公网时不要设 `TRUST_PROXY`；在 Vercel / Cloudflare / Nginx 后面才设 `TRUST_PROXY=1`，否则限频用的 IP 可被伪造。
  忘了设也不会静默出错：服务启动时会警告，收到第一个带 `X-Forwarded-For` 的请求时还会再提醒一次。
- **不要在高频接口里整份读写 `leads.jsonl`**。`store.readLeads()` 是 O(n) 解析，条数一多就是自伤；
  只要计数用 `store.leadCount()`，要单条去重用 `store.findRecentByEmail()`，都走签名缓存。
  后台导入现在走 `store.replaceAllLeadLines()`（临时文件 + fsync + rename + 旧归档移出），
  不再直接 `writeFileSync`；改完仍会作废内存索引。
- 公开端点上**禁止整库重写**。同邮箱24h去重以前走 `updateLead()`（整读+整写），15 万条时一次
  重复提交要 0.3–4 秒，而 `/api/contact` 谁都能打。现在改追加 `store.appendMerge(id, patch)`，
  读时由 `foldText()` 折叠 `_op:'merge'` 记录；后台改状态（已认证、低频）也一样走追加补丁，
  整库重写只剩导入/修复这类确实要改行数的操作；删除也改成追加墓碑（`_op:'delete'`），读时整条隐藏。
- 归档不是垃圾桶。`store.readLeads()` 只覆盖热文件，任何"导出/统计/迁移"必须用
  `store.readAllLeads()`（归档 + 热文件）；只导热文件会让用户在 64MB 轮换后突然"少了一半客户"。
  后台列表也一样：归档 ≤ `ADMIN_ARCHIVE_INLINE_MAX`（默认 4MB）时必须并入并标「归档」，
  超过就降级为只列热文件、在 `archivedIncluded:false` 里说清缺了多少——**不许静默少列**。
  4MB 是实测出来的（30MB 归档：列表 p50 448ms、RSS +252MB、公开 health 被堵 496ms），
  见 `DRILL-2026-12-01-archive.md`；调高前按同法重测。
  列表、CSV、JSON 导出三条路径各有一条硬化断言，任何一个退回 `readLeads()` 都会红。
- 任何数据文件都必须挂在 `DATA_DIR` 下。`auth.js` 曾经把 `admin.json` 写死在 `server/data/`，
  Docker 挂卷部署时后台改的密码会写进镜像层，重新部署即失效——这类"配置不跟着走"的坑要按 bug 对待。

### 10.3 容量与自愈

| 场景 | 行为 |
|------|------|
| `leads.jsonl` 超过 `LEADS_MAX_BYTES`（默认 64MB ≈ 15 万条） | 整体归档到 `DATA_DIR/archive/leads-<时间>.jsonl`，新文件从空开始；控制台明确打印一行 |
| 归档保留 | **未配置 `OFFSITE_DIR` 时只增不删**（归档是本机唯一一份历史，删了就没了）；配置后才按 12 份淘汰最旧的 |
| 归档可读 | `/api/health` 报 `archives` / `archivedBytes`；后台汇总与两种导出（CSV / JSON）**都包含归档**；`leadsMeta` 标出 hot / archived |
| 后台列表与归档 | 归档 ≤ `ADMIN_ARCHIVE_INLINE_MAX`（默认 4MB）时**并入列表**：可搜索、可翻页、每条带「归档」标记且**只读**（改状态/删除返回 409）；超过阈值则退回只列热文件，响应 `archivedIncluded:false` 并给出未列条数与字节数 —— 同步解析 30MB 归档要 448ms 且 RSS +252MB（`DRILL-2026-12-01-archive.md`），宁可降级也不假装完整 |
| 同邮箱重复提交 | 追加一行 `{"_op":"merge",...}` 合并补丁，读时折叠；**不再整库重写**（15 万条时整库重写约 0.3–4s，公开端点可被任意触发） |
| 后台改状态 | 同样只追加合并补丁（实测 **206B/次**，行数 +1），不再整读整写；15 万条时从约 300ms/21MB 降到亚毫秒级。轮换边界上补丁先落盘再随文件归档，保证「改完状态真的变」，不会出现补丁孤立在新热文件里 |
| 后台删除 | 追加一行墓碑 `{"_op":"delete"}`（实测 **75B/次**），读时整条隐藏；不再 filter + 整库重写。墓碑与目标同文件轮换；删除后再来的补丁不会复活已删记录 |
| 残缺/撕裂行 | 计入 `tornLines` 并在 `/api/health` 暴露；启动时把尾部半截行按原始字节隔离到 `DATA_DIR/quarantine/`（base64，逐字节可还原），累计条数报 `quarantined` |
| 写耐久 | 线索追加、合并补丁、口令/规则写入、整库重写、快照副本全部 `fdatasync` 后返回；`/api/health.fsync` 暴露状态，`LEADS_FSYNC=0` 可关（仅限一次性环境） |
| 静态资源 Range | `bytes=A-B` 精确区间；**`bytes=-N` 是最后 N 字节**（修复前被当成 `0-N`，返回文件开头）；`bytes=A-` 到末尾但单次封顶 1MB；多段 Range 明确退回 200 而不是假装 206；越界 / 首尾倒置 / `bytes=-0` 返回 416 |
| 未捕获异常 | 记日志 + 计数并继续服务；60 秒内累计 5 次（`FATAL_LIMIT`）主动 `exit 1`，交给 Docker / systemd 重启 |
| `/api/health` | 暴露 `leads` / `leadsBytes` / `archives` / `archivedBytes` / `tornLines` / `quarantined` / `fsync` / `fatals` / `trustProxy` / `trustProxyHops` / `trustProxyHeader` / `auth` / `memory` / `uptime` |
| 后台"今日新增"与列表"今天" | 统一用本地零点时间窗，UTC+8 的 00:00–08:00 不再出现两个数字打架 |
| 口令存储 | scrypt(N=32768,r=8,p=1)，参数随 hash 存盘，**异步**执行（不占事件循环，8 并发登录时 health 仍 ~17ms）；存量 sha256 / 旧档 N=16384 登录成功即就地升级；文件写坏时用 env 口令登录并自愈 |
| 后台登录限流 | 每 IP 8 次/15 分钟 + 全站 200 次/15 分钟；**回环地址豁免全局桶**，被锁可从本机 / SSH 隧道进 |
| 联系表单限流 | 每 IP 5 次/小时 + 全站 600 次/小时；AI 匹配 30 次/分 + 全站 900 次/分 |

### 10.4 性能基线（2 万条线索 / 8.5MB 的 leads.jsonl，本机 loopback）

| 请求 | 优化前 p50 | 优化后 p50 | 20 并发 |
|------|-----------|-----------|---------|
| `GET /api/health` | 95 ms | 15.6 ms（本机 fetch 底座） | **1774 ms → 21 ms** |
| `GET /`（60KB，含 gzip） | 15.7 ms | 15.1 ms | 32 ms → 26 ms |

`/api/health` 那次 85 倍的改善来自两件事：线索计数走签名缓存（不再整份解析），
HTML 走内存变体缓存（不再每个请求 readFile + gzip 一遍）。
本机 `fetch` 到 loopback 有约 15ms 的固定底座（Windows 计时粒度），单次绝对值看不出差别时以并发总耗时为准。

### 10.5 备份与恢复演练

- 服务启动时 + 每 6 小时（且确实有新线索时）把 `leads.jsonl`、`settings.json`、`rules.json`、
  `solutions.json`、`products.json` 整体快照到 `DATA_DIR/backup/snap-<时间>/`，保留 28 份（约 7 天）。
  **快照不包含 `admin.json`：口令哈希不随数据备份，恢复数据不应回滚认证。2026-12-03 已把历史快照中的 `admin.json` 全部移除（27 份，含 11 份仍匹配旧默认口令的旧 hash），当前 `DATA_DIR/backup` 内没有任何口令哈希；从更早的外部/离线副本恢复时仍不要复制 `admin.json`。** 恢复后若 `DATA_DIR` 没有 `admin.json`，用 `ADMIN_PASSWORD` 启动，或执行 `npm run admin:reset -- --password '...'` 重新设置；不要从旧快照复制口令文件。
  有归档时额外写 `archive-manifest.json` 记下当时存在的归档文件与大小（归档正文不逐份复制，
  否则 12 × 64MB × 28 份会把盘吃光）。
- **快照先写 `snap-<时间>.partial/`，最后写 `snapshot.json`（complete:true）再整体 rename。**
  复制中断只会留下 `.partial`，`offsite-backup` 与 `restore-test` 都只认完成目录；
  旧快照没有 `snapshot.json` 时按历史格式接受。
- **快照是异步的**（`fs.promises` 复制 + `fdatasync`，都走线程池）。v1 用 `copyFileSync`：
  23MB / 5 份实测 600ms，这段时间整个进程不能处理请求；64MB / 1 份在本机约 250–300ms，
  机械盘或 NAS 会到秒级。现在主循环只在开始/结束各碰一次，复制期间正常接流量
  （实测 64MB、37 万条：快照窗口内 `/api/health` p99 22ms、最大 27ms）。
  两条约束写进代码：同一时刻只允许一份快照（重叠调用返回 `skipped:'busy'`）；
  复制窗口里落进来的半行由 `trimPartialTail` 截到最后一个换行，**只截副本、不动源文件**
  （源文件的半行仍由启动期 `repairTornTail` 隔离，两件事不能混）。
- 恢复演练：`node _tools/restore-test.mjs`。它按 `foldText` 语义读快照：`_op:'merge'` 与
  `_op:'delete'` 是合法记录，折叠后再校验 id 不重复、字段齐全、时间可解析；
  旧版把补丁/墓碑当成“缺 receivedAt”，正常备份会被判坏（`--self-test` 固定跑 2 条记录 + merge + delete）。
  发现坏行直接退出码 1 —— **"有备份"不等于"能恢复"，这一步必须真跑。**
- 导入/导出：`/api/admin/export` 导出 v3（含归档折叠记录、`products.json`）；`/api/admin/import`
  默认接受 128MB body（`ADMIN_IMPORT_MAX_BYTES`），先整包校验；配置先写到 `DATA_DIR/.import-*`
  并记 `import-journal.json`，`leads` 由 `store.replaceAllLeadLines` 临时文件 + fsync + rename
  原子替换；只有 `leads` 成功后才把配置逐个落盘，`leads` 失败则配置完全不动。旧 `archive/`
  整体移到 `backup/pre-restore-<时间>/`，不再和导入记录重复。导入支持数组内的 `_op:'merge'` / `_op:'delete'`。
  `leads` 崩溃由 `restore-journal.json` 补完；配置崩溃由 `import-journal.json` 在下次启动补完（roll-forward）。
  快照异步复制期间导入会返回 409（避免得到半旧半新的备份）；快照结束后重试。
  导入仍是**整包读进内存再解析**：15 万条 / 33.87MB body 实测服务 RSS 359MB、import 1.45s，
  128MB 上限不是“内存安全线”，内存小的机器请按 `ADMIN_IMPORT_MAX_BYTES` 下调并先导出小批量。
- 同盘快照只防误删和逻辑损坏，**不防磁盘/整机故障**。异地备份用 `_tools/offsite-backup.mjs`：

  ```bash
  # 目标可以是挂载的 NAS、移动硬盘、云盘同步目录、rclone mount 出来的路径
  OFFSITE_DIR=/mnt/nas/summonmecha node _tools/offsite-backup.mjs --all

  # 只校验已有副本（重算 sha256，不信"复制成功"）
  OFFSITE_DIR=/mnt/nas/summonmecha node _tools/offsite-backup.mjs --verify-only

  # 不接任何外部存储，验证工具本身（CI 每次都会跑）
  node _tools/offsite-backup.mjs --self-test
  ```

  同步后会写 `manifest.json`（每个文件的 sha256 + 字节数），`--verify-only` 会重算哈希并对
  `leads.jsonl` 逐行解析 —— **篡改、截断、空文件都能检出**，自测里专门验证了这一点。
  `data/archive/*.jsonl` 也会镜像到 `OFFSITE_DIR/archive/` 并纳入同一份 manifest
  （归档是轮换后的历史线索，只同步快照等于没备份历史）；自测同时验证归档的镜像与篡改检出。

  定时执行：
  - Linux / macOS：`0 3 * * * cd /path/to/site && OFFSITE_DIR=/mnt/nas/summonmecha /usr/bin/node _tools/offsite-backup.mjs >> /var/log/sm-backup.log 2>&1`
  - Windows：任务计划程序，程序填 `node`，参数 `_tools\offsite-backup.mjs`，起始于项目目录，
    并在系统环境变量里配好 `OFFSITE_DIR`。

  如果要直接推对象存储（不走挂载），用 rclone 更省事：

  ```bash
  rclone sync server/data/backup remote:summonmecha-backup --include "snap-*/**"
  ```

### 10.6 CI 门禁

`.github/workflows/ci.yml`：push / PR 到 `main` 时，verify job 只跑 **`npm test`**（语法检查、仓库卫生、后台路由、单实例、HTML 缓存、冒烟全部在 package.json 里串行执行；`ci-gate.mjs` 防止两套清单漂移），
任一失败即红。本地等价命令：

```bash
npm test          # 串行全量（含 URL 闭环、配置门禁、静态 allowlist、后台口令边界与真实浏览器、存储层与认证回归）
npm run test:store  # 只跑存储层回归（68 条断言，约 13 秒）
npm run test:auth   # 只跑认证与限流回归（40 条断言，约 20 秒）
npm run url:gate    # 只跑 URL 闭环（379 项，含临时服务，约 1 秒）
```

没有 CI 的护栏等于没有护栏——脚本写得再好，依赖"人记得跑"就一定会漏。

### 10.6.1 三语结构锁

`en/` `ja/` 是 `index.html` 的静态翻译副本，靠人手同步必然漂移：删掉的旧节点留在副本里当尸体，
新加的卡片没人翻过去。`_tools/i18n-lock.mjs` 把三份 HTML 解析成元素签名序列，
用 LCS 对齐算出**真实差异**（不是按路径比——那样一个祖先 class 不同就会把整棵子树都判成差异）。

```bash
node _tools/i18n-lock.mjs            # 人看的报告：缺了什么、多出什么
node _tools/i18n-lock.mjs --all      # 不截断
node _tools/i18n-lock.mjs --check    # CI：漂移比基线大就 exit 1
node _tools/i18n-lock.mjs --update   # 人工确认后把当前状态接受为新基线
```

存量漂移不可能一天清完，所以基线（`_tools/i18n-baseline.json`）的作用是**只增不减**：
不会再让漂移变大，缩小时提示你收紧基线。**当前基线为 0** —— 三份 HTML 元素数 530/530/530，
逐节点序列完全一致，此后任何单边改动都会直接红。

它同时审计**运行时状态类**（`is-active` / `is-open` / `is-on` / `is-auto` / `is-current` …）。
这些是 JS 算出来的，烤进静态 HTML 会出现"首屏状态错"甚至"卡片点不动"。白名单只有三处：
当前语言按钮的 `is-active`、首条 FAQ 的 `is-open`、首屏 hero 场景层的 `is-on`。

### 10.6.2 文案单一真相

**这是本项目最容易误解的一点：静态 HTML 里的文案不一定会显示在屏幕上。**
`assets/js/i18n.js` 在 `DOMContentLoaded` 时用 `textContent` 覆写所有 `[data-i18n]` 元素，
值来自词典 `t(key)`；`t()` 的顺序是 **本语言 → zh → key 本身**。于是：

- 页面上真正显示的是**词典里的值**，HTML 里的那串字只是"没有 JS 时的兜底"；
- 只改 HTML 不改词典 = **改了但没有生效**（而且没有任何报错）；
- 某个 key 在词典里缺失时不会报错，会静默回退到中文，英文页突然冒出中文。

历史包袱就在这里：`en/` `ja/` 的静态文案是某次运行后的 DOM 快照，中文页又有一版比词典更新的合规文案，
两边都不是"真相"，三份文件 + 一份词典共四个来源互相打架。

`_tools/i18n-text.mjs` 把词典当唯一真相来对账：

```bash
node _tools/i18n-text.mjs              # 报告：词典层 + 逐页比对 + 死键
node _tools/i18n-text.mjs --check      # CI：不一致就 exit 1
node _tools/i18n-text.mjs --fix        # 把静态页的文本与属性回写成词典值（线上零视觉变化）
node _tools/i18n-text.mjs --proposal <path>  # 页面比词典新时，导出提案而不是直接覆盖
```

它检查四件事：词典三语是否齐整（条数、空值、**重复 key**）、每页 `[data-i18n]` 文本是否等于词典值、
`data-i18n-placeholder` / `data-i18n-aria` 的属性值是否等于词典值、以及**死键**（定义了但全站没人引用）。

几条被它抓出来、且靠肉眼几乎不可能发现的真问题：

1. 中文词典里 `privacy.s2.p2` **定义了两次**，第二次是英文句子，对象字面量后者胜出 ——
   中文隐私政策里会蹦出一句英文；而 `en` 词典根本没有这个 key，英文页因为回退到 zh 的英文值才"看起来正常"。
2. 首页表单的 `data-i18n-placeholder` 写的是**文案本身**（`你的姓名`），不是 key。
   `t('你的姓名')` 原样返回，于是**切换语言时表单占位符永远不翻译**。
   已改为 `modal.namePh` / `modal.companyPh` / `modal.emailPh` / `modal.msgPh`，并用无头浏览器实测三语验证。
3. 属性比对曾误用 `norm(tag)`（会剥掉整个标签）与 `\bplaceholder=`（在 `data-i18n-placeholder` 里也成立），
   导致"永远判不一致"和"把 key 写成文案"。两处都是工具自身的 bug，不是页面的 bug —— 写检查器时最先要验的是检查器。

**新增/修改文案的正确姿势**：先改 `i18n.js` 三个语言块（同一 key 三语齐全）→ `node _tools/i18n-text.mjs --fix`
把静态页同步成词典值 → `--check` 必须绿。**不要**只改 HTML。

`_tools/pending-copy.zh.json` 是**冻结快照**：它保存的是 `--fix` 覆盖之前、页面上那版较新的合规文案
（"把能被核验的部分，先摆出来"、"IP 仅以加盐哈希形式留存"、"部署方配置了 Webhook/LLM" 等 24 条）。
`--fix` 之后页面已回写为词典值，这批文字**无法再由工具生成**。要上线它属于内容/法务决策：
从该文件取原文 → 翻译三语 → 同时改词典与静态页。不做决定就保持现状，线上视觉零变化。

死键（当前 29 条，如 `hero.scenes`、`scene.*`、`eco.*.en`）是历史遗留，报告里列出但不阻断 CI。

### 10.6.3 头部元信息（title / og / twitter / alt）

`check.mjs` 管内链与编码，`i18n-text.mjs` 管页面正文，但 `<title>`、`meta description`、
`og:*`、`twitter:*`、`img[alt]` 长期无人管。它们的共同点是**复制粘贴成本最低、出错最隐蔽**：
搜索引擎和社交卡片读的是它们，用户打开页面看到的却是另一套。`_tools/i18n-meta.mjs` 用 10 条规则把它们钉住：

```bash
node _tools/i18n-meta.mjs           # 报告
node _tools/i18n-meta.mjs --check   # CI
```

首次跑出来 18 处问题，全部是"某一页的元信息没跟着语言走"：

- **en / ja 首页的 `og:locale` 都是 `zh_CN`** —— 英文页被分享到 LinkedIn 时按中文区域处理；
- **四个中文文档页（信任/隐私/条款/SLA）的 `twitter:description` 是英文句子**，卡片与页面两种语言；
- **en 首页的 `og:image:alt` 是中文**（"全球机器人场景服务平台"），ja 页同样；
- **en / ja 的 `og:title` / `twitter:title` 仍是中文品牌 + 英文 slogan**；
- **ja 的 `meta description` 里混进中文词「迎接」**（应为「受付」），词典与静态页各一处；
- en 首页 description 230 字符，超出搜索摘要常用长度；
- 文档页普遍缺 `og:image:alt` / `twitter:image:alt`。

规则本身也给出可复用的判定口径：`og:url` 必须等于 `rel=canonical`；`og:title` 必须含品牌；
中文页的 `twitter:description` 必须真的是中文（CJK 占比 > 30%）；`img[alt]` 不能是文件名，
空 `alt` 只允许装饰图（logo / aria-hidden / class 含 logo、deco、bg）；en/ja 页面的上述字段
不得出现中文专用词（品牌名「召唤机甲」除外，那是有意保留的品牌写法）。

还有一条三方对齐的锚点（规则 8b）：**文档页静态 `<title>` / description 必须与词典
`page.<name>.title` / `page.<name>.desc` 的 zh 值逐字一致**。因为浏览器端 `apply()` 会用词典覆写，
服务端的 `?lang=` 变体也从同一批 key 取值——静态页、运行时、服务端三者只要有一个不同，
就是"加载前后两句话"。

### 10.6.4 文档页头部的服务端本地化

`trust/privacy/terms/sla` 只有一份中文 HTML，正文靠 `?lang=` 在浏览器里用 JS 切三语。
正文能切，但 `<title>` 与 `og:*` 一直是写死的中文，而**社交平台、Slack、微信的链接预览不执行 JS**——
把"英文版隐私政策"发给客户，LinkedIn 上抓到的仍是一张中文卡片。

`server/dochead.js` 在出流前按语言改写头部：`<title>`、`meta description`、`og:title/description/image:alt`、
`twitter:title/description/image:alt`、`og:locale`、`canonical` 与 `og:url`（都指向静态语言页）、`<html lang>`。

设计上有四个刻意的取舍：

1. **只在显式 `?lang=` 时改写**，默认 URL 一个字节都不动。默认地址是 canonical 的中文页；
   若按地域自动改写，不带 `Accept-Language` 的爬虫会看到"中文页 + 英文标题"。
2. **`?lang=` 不再自称 canonical**。以前这里把 `og:url` 写成 `…?lang=en`，而静态 `/en/trust.html`
   说自己是正本——同一份英文内容两个 canonical，sitemap 与 hreflang 又都只认静态地址。
   现在 `?lang=` 变体的 `canonical` 与 `og:url` 一律指向 `/en|ja/<page>.html`：
   参数地址可以继续 200、可以分享，但**声明谁是被索引的正本**只有一处。
3. **文案不新造第三份**：直接从 `assets/js/i18n.js` 的 DICT 取 `page.<name>.title/.desc`，
   与浏览器端 `apply()` 用同一批 key，改一处两边同时生效。解析失败（语法错误、文件缺失）就原样输出，
   绝不把页面变成 500，日志 60 秒最多一行，避免刷爆磁盘。
4. **缓存键含语言**：`htmlCache` 的变体键从 `geoLang` 变为 `geoLang + docLang`，ETag 同步，
   不会出现"英文请求拿到中文缓存"。

实测（`smoke.mjs` 6 条用例）：`/privacy.html` 仍是中文；`?lang=en` 返回英文标题 + `og:locale=en_US` +
`canonical/og:url=…/en/privacy.html`；`?lang=ja` 同理指向 `/ja/`。头部换了，正文 HTML 还是同一份
（长度 > 5000，只换 head）。`url-gate.mjs` 进一步逐字段比对 `?lang=xx` 变体与静态语言页的
title/description/og/twitter/canonical，任何一项不一致都会红。

`hardening.mjs` 另外守住缓存层：同一 `Accept-Language` 下，中文与 `?lang=en` 的 **ETag 必须不同**；
拿中文 ETag 去请求英文变体**不得命中 304**（否则浏览器会继续显示中文标题），同语言 ETag 才正常 304。
`html-cache-gate.mjs` 再补一刀：**ETag 和 HTML 变体缓存 key 都带 i18n.js 的 mtime+size**；只改词典、不改 HTML 时，旧 ETag 也不能继续换到 304。

### 10.6.5 法务页的静态多语言化（生成的，不手写）

10.6.4 解决了"卡片是中文"，但没解决**正文**：社交爬虫和搜索引擎看到 `?lang=en` 的页面，
正文仍然是中文，只有 JS 会在浏览器里换成英文。参数化 URL 也不是一个能被独立收录、独立分享的地址。

所以 `trust/privacy/terms/sla` 四个中文页仍是唯一源，`_tools/gen-doc-lang.mjs` 从它们生成
`en/{trust,privacy,terms,sla}.html` 与 `ja/{…}.html` 共 8 个静态页：

- `html/lang/data-lang/data-lang-fixed/data-page`、顶部加"生成文件，请勿手改"标记；
- `<title>`、description、`og:*`、`twitter:*` 全部换成目标语言，`og:locale` 同步；
- canonical 与 `og:url` 指向 `/{lang}/<page>.html`，四条 hreflang 重映射（zh→根页、en→`/en/`、ja→`/ja/`、x-default→根页）；
- 两块 JSON-LD 用 `JSON.parse` 改字段再序列化，不做字符串替换（否则容易改出坏 JSON）；
- 正文 `[data-i18n]` 的文本与 `placeholder`/`aria` 属性按目标语言词典替换；
- 语言按钮改成**指向静态变体的 `<a href>`**（`i18n.js` 对 http(s) 下的 `.lang__btn` 链接只写偏好、不拦跳转）。
  中文源页也一并改了，于是三语之间每次切换都是一次真实导航，地址栏、分享链接、爬虫看到的正文三者一致；
  `file://` 直接打开时没有子站，脚本仍会拦下用原地切换。

`--check` 重新生成后与磁盘逐字节比对，手改生成页会直接红；`npm run gen:docs` 重新生成。
CI 与 `npm test` 都包含这一步，**改词典 → 重新 bump → 重新生成**是固定顺序（生成页里也有 `?v=` 引用）。

`sitemap.xml` 已把旧的 `?lang=en/ja` 地址换成静态地址，并补上 8 条独立 URL（各带完整 alternate 组）。
`?lang=` 的服务端头部本地化（10.6.4）保留：老链接、外链、历史邮件里的参数地址仍然能拿到正确标题，
但它的 canonical 指向静态页，不再与 sitemap 争夺正本。

`i18n-text` 与 `i18n-meta` 的页面清单已加入这 8 个生成页：前者验证生成页的静态文本与对应语言词典逐字一致，
后者验证 head 是目标语言、`og:url==canonical`、`og:locale` 与语言匹配、CJK 泄漏检查等 10 条规则。

### 10.6.6 URL 闭环门禁（`_tools/url-gate.mjs`）

前面几把锁各自只看一个载体：`i18n-meta` 看页面 head 自洽，`gen-doc-lang --check` 看生成页没被手改，
`check.mjs` 看内链不等于 404。**没有一把锁把 sitemap、磁盘页面、canonical/hreflang 声明、
服务端真实响应这四份"同一事实"对起来**——所以历史上 sitemap 里放一条不存在的地址，全站测试仍全绿。

`url-gate.mjs` 补的就是这一环，379 项断言（`--static` 时 273 项），分六组：

| 组 | 断言 |
|---|---|
| A | sitemap 可解析、loc 无重复、必须是 `https://www.summonmecha.com`、无查询串/锚点、lastmod 合法且不晚于明天 |
| B | **双向集合相等**：每条 loc 有对应文件；每个公开 HTML 都有 loc；`index/trust/sla/privacy/terms` × `zh/en/ja` 语言族必须齐全 |
| C | 每个静态页 `canonical==自身 URL`、`og:url==canonical`、`<html lang>` 与语言一致、`og:locale` 一致、hreflang 组恰为 zh-CN/en/ja/x-default 且互指、每个 hreflang 目标都进 sitemap |
| D | sitemap 内每条 URL 的 hreflang 组与页面一致；robots.txt 的 `Sitemap:` 指向同一份 |
| E | 临时起服务：每个 sitemap URL 返回 200、运行时 canonical 自指、**响应正文与磁盘逐字节一致（仅允许注入 `data-geo`）** |
| F | `?lang=en/ja` 变体的 title/description/og/twitter/canonical 与静态语言页**逐字段相等**，canonical 指向静态页；`/en/x.html?lang=ja` 必须被忽略；`/?lang=en`、`?lang=xx` 不得改动头部 |

变异测试（6 组，全部按预期变红）：

| 变异 | 结果 |
|---|---|
| sitemap 删掉一条 `/ja/sla.html` | ✓ 红（公开页缺 loc） |
| sitemap 加一条不存在的 `/pricing.html` | ✓ 红（loc 无文件） |
| `en/trust.html` 的 canonical 指回中文页 | ✓ 红（canonical ≠ 自身） |
| `trust.html` 删掉一条 ja hreflang | ✓ 红（组不完整） |
| `dochead` 回退成 `?lang=` 自称 canonical | ✓ 红（canonical 未指向静态页） |
| 删掉 `ja/sla.html` | ✓ 红（语言族缺页） |

用法：`npm run url:gate`（含临时服务）或 `npm run url:gate:static`（只跑 A~D，不需要端口）。
实测耗时 0.2 秒（静态） / 1.0 秒（含服务），已接入 `npm test` 与 CI。



### 10.7 口令存储

`server/data/admin.json` 使用 **scrypt**（N=32768, r=8, p=1, maxmem=64MB）+ 16 字节随机盐，
`N/r/p` 与 hash 一起存盘——参数不进文件，换档后旧哈希会被判错（正确口令也登不进）。
历史记录两种都能登：`sha256(密码+盐)` 与「只有 salt/hash、按旧 N=16384」的 scrypt，
校验通过时自动按当前档重算并写回，不需要人工迁移；登录后 `/api/admin/auth` 暴露当前 N。
实测：N=16384 单次 59ms / 8 并发 164ms / RSS +64MB；N=32768 为 118ms / 290ms / 128MB；
N=65536 为 226ms / 538ms / 256MB。取 32768，再高对后台登录口不划算。
`ADMIN_PASSWORD` 环境变量仍是明文（由部署方负责保密），适合首次启动；长期使用请在后台改密。

**约定（新增代码请遵守）**

- 只写标准属性。需要兼容旧内核时用「标准属性在前、前缀属性在后」的写法，不要只写 `-webkit-`。
- 尺寸一律用 `clamp()` / `%` / `fr` 等自适应手段，禁止用 `zoom`、`transform:scale()` 做全站等比缩放——各内核表现不一致。
- 断点统一为 1440 / 1024 / 720 / 520 / 400，新增断点前先看 `responsive.css` 顶部已有分布。
- `en/` `ja/` 是首页的静态副本：改 `index.html` 结构必须同步改这两份，改完跑 `node _tools/i18n-lock.mjs` 看还差什么。
- 不要把手写的运行时状态类（`is-active`、`is-current`、`is-auto`、`in`）写进静态 HTML —— 它们由 JS 计算，烤死会让首屏状态错误、甚至禁掉交互。
- 静态资源引用带 `?v=`，每个 CSS/JS/图片/视频的版本号必须等于目标文件内容哈希；改完资源跑 `node _tools/bump.mjs`（递归 `en/` `ja/`，先 CSS `url()` 再 HTML，会自动补缺失版本）。
- 文件编码 UTF-8（无 BOM）、换行 LF、缩进 2 空格，见 `.editorconfig`。

### 10.8 写耐久与崩溃一致性（改 append / rename 前必读）

| 事实 | 结论 |
|------|------|
| `appendFileSync` / `writeFileSync` 返回 ≠ 落盘 | 只是交到内核页缓存。进程被 kill 不丢，**整机掉电 / 内核崩溃会丢最后若干行** |
| 现在所有线索写入走 `appendDurable` | 写 → `fdatasync` → 关。本机 NVMe 实测每条约 **+1ms**（0.94ms → 1.96ms），日 50 条可忽略；HTTP 层 p95 差异 <1ms，属噪声 |
| 整库重写 / 口令 / 规则走 `writeFileDurable` | tmp 写完先 fsync，再 `rename`，再对目录 fsync（Windows 不支持目录 fsync，自动跳过） |
| 崩溃残行会被"吃掉两条" | 半截行 + 下一条追加粘成一条坏行。启动时 `store.init()` 检查文件尾 64KB，把残字节按 base64 原样隔离到 `quarantine/` 再截断，`quarantined` 累计计数 |
| `LEADS_FSYNC=0` | 一键关闭（一次性环境/压测用）。生产上 `/api/health.fsync` 看到 `off` 应当报警 |
| **fsync 不是万能的** | 消费级 SSD、RAID 卡可能先回 ACK 再落盘（无 PLP）。真正的持久性上限由盘的规格决定，代码只能保证"把 flush 请求发出去并等它回来" |

> 崩溃一致性没法在虚拟机里"证明"：`kill -9` 只验证进程级（本来就不会丢），断电才有意义。
> 这里能做的是把窗口从"未知"压到"一次 fsync"，并让每一次隔离都留痕可查。

### 10.9 认证、XFF 与双桶限流（威胁模型）

| 问题 | 曾经 | 现在 |
|------|------|------|
| XFF 取哪一段 | 取**最左**段 = 攻击者自己填的字符串；换一个假 IP 就绕过限频 | 取**最右** `TRUST_PROXY_HOPS` 段（代理追加的真实对端）；段数不足视为伪造链，退回 socket 地址 |
| 换 IP 猜后台口令 | 只按 IP 限频（8 次/15 分钟），住宅代理池等于无限次 | 每 IP 桶 + 全局桶（200 次/15 分钟）；全局打满时拒绝，回环地址豁免 |
| 换 IP 刷联系表单 | 每 IP 5 次/小时，换 IP 即重置 | 每 IP 桶 + 全局 600 次/小时；AI 匹配与前端日志同理 |
| IPv6 换地址 | 按单个地址计桶，一个 /64 里随便换就等于无限次 | 限频键把 IPv6 截到 **/64**（同段共享一个桶）；IPv4-mapped 按 IPv4 计；不同 /64 仍是独立桶 |
| scrypt 的代价 | `scryptSync` 单次 74ms **占住事件循环**，8 并发登录 ≈ 600ms 全站停摆 | 改 `crypto.scrypt`（libuv 线程池）；N=32768 下实测 8 并发登录总耗时 290ms，期间 health 最大 17ms |
| 调 scrypt 参数 | `admin.json` 只存 salt/hash，换档后旧哈希按新参数验，**正确口令也会 403** | `N/r/p` 随 hash 存盘；旧档按旧 N 验、成功即重算升级；登录后 `/api/admin/auth` 暴露当前档 |
| 存量弱哈希 | 旧 sha256 只在"改密"时才变 scrypt，可能永远不升级 | 登录成功即就地升级（写盘走 tmp+fsync+rename）；`/api/admin/auth` 暴露 `sha256`/`env`/`file` |
| 被锁在门外 | 只能删 admin.json 重启，回到默认口令 | `npm run admin:reset -- --password '...'`（先备份旧文件）；不再有默认口令可回退 |

**已知的可用性赌注（写进底稿，不藏）**

- 全局桶是"防换 IP"的必要代价：任何人打满 200 次失败尝试，就能让外部管理员 15 分钟进不了后台。
  缓解是回环豁免（本机/SSH 隧道可进）+ 阈值远高于正常使用（人工登录一天不会超过 10 次）。
- 联系表单全局桶 600/h 同理：打满即 429，正常访客在攻击期间也提交不了。这是"限流"与"可用"的
  固有冲突，不是实现缺陷；要同时要，只能上前置 WAF/验证码（本项目零依赖约束下不做）。
- `TRUST_PROXY=1` 只有在**确实**有代理、且代理会覆盖/追加对应头时才是安全的。直接暴露公网还开它，
  等于把 IP 判定权交给攻击者。三种部署对应的配法：

  | 部署 | 配置 | 取到的值 |
  |------|------|----------|
  | Nginx / Caddy 直连 | `TRUST_PROXY=1`（默认 xff，HOPS=1） | XFF 最右段 = `$remote_addr` 追加的真实对端 |
  | Cloudflare → 源站 | `TRUST_PROXY=1` + `TRUST_PROXY_HEADER=cf` | `CF-Connecting-IP`（CF 覆盖写入，客户端改不了） |
  | CDN → Nginx（CDN 覆盖 XFF，Nginx 追加） | `TRUST_PROXY=1` + `TRUST_PROXY_HOPS=2` | XFF 从右数第 2 段 = 真实客户端 |
  | Nginx 用 `proxy_set_header X-Forwarded-For $remote_addr` **覆盖** | 需要改 Nginx 为 `$proxy_add_x_forwarded_for` | 否则最右段是 Nginx 自己的地址，全员同一个 IP |

  不自动猜头：任何"看到哪个头就用哪个"的写法，都等于允许攻击者用另一个头覆盖判定。

## 11. 发布与回滚手册（A7）

### 发布前
1. `npm test` —— 语法 + 全站自检 + 加固回归 + 业务冒烟，一次跑完（CI 里是同样的三步）。
2. `node _tools/bump.mjs` —— 改过 CSS/JS/图片/视频时按内容哈希重写全站版本号（防浏览器缓存，自动补缺失）。
3. `node server/index.js` 起本地服务过一遍：首屏、方案轮播、FAQ、弹窗提交、后台。
4. `node _tools/restore-test.mjs` —— 发布前确认备份可恢复（每月至少一次，大改前后各一次）。

### 发布（任选）
- `git push` 后由 Vercel / Cloudflare Pages 自动部署；
- 或 Docker：`docker build -t summonmecha .` 然后 `docker run -p 8788:8788 -v ./server/data:/app/server/data summonmecha`。

### 一键回滚
```
git log --oneline           # 找到要回到的提交
git revert HEAD             # 撤销最近一次提交（安全，保留历史）
git reset --hard <提交号>    # 整站回到某快照（危险：未提交改动会丢）
```
线索数据在 `server/data/`（已 gitignore，git 回滚不影响数据），另有每日自动备份在 `server/data/backup/`。

### 提交规范
每完成一个功能批次提交一次，message 用「任务号: 一句话」，例如 `F2-F3: 卡片角标与报价按钮`。

### PC 页面开关

网关登记内另设 pages 对象。只有网关有效、请求 Host 匹配且 pages.catalog 严格为 true 时，Node 首页才将顶部入口切到本语言的产品中心。公开页面开关计入 HTML 变体及 ETag。默认值为关闭，异常或静态包继续沿用原入口。不要在已开启动态页的实例上运行语言生成器。

pages.services 对 rent、buy、skills、develop、parts、support 逐项使用布尔值，未开通项保留原咨询。仅合格入口产生 pc:entry 站内事件，详情只有 flow，不把地区映射成旧版统计字段。服务地经 G01、G04 和 G02 复核，当前标签只保留区域、市场和服务地公开标识。语言与服务地互相独立。重新打开页面会再次核实。

PC 产品目录仅匹配三语 /products/ 和小写公开 UUID 的详情路径。布局取对应首页的导航和页脚，业务区用独立的 pc-pages.css 与 pc-ui.js。只有本区复核的上下文能发起目录和供应查询。业务结果不进入公共 HTML 或缓存。/#pc-contact 打开原咨询表单，不带入客户选择。图片及视频仅显示 /media/pc/ 下摘要标识的获批媒体。

#### 默认展示、商品详情与购买入口

首次从根首页进入时默认显示国际版。在同一标签页从首页进入产品中心会保留该展示。点击中文或直接打开中文产品页时默认国内版，英文和日文默认国际版。手动选择的国家与已核实的服务地优先。默认展示只决定浏览提示和市场排序，不能代替国家、城市、服务方式的选择或账号授权。

从产品中心的地区按钮可选已发布的实际服务地。没有可用市场时仅保存浏览偏好，不展示本地价格。公开详情展示已获准的描述、品牌、分类、业务、参数及兼容信息。缺少参数时提示联系团队。仅供参考和技术展示的条目不开放结算。

普通购买需已开启 `pages.services.buy`、`pages.account`、`pages.checkout`，当前上下文允许 `buy`，核对商品、规格、服务方式后还需取得有效的 `CHECKOUT` 与 `preview`。点击“核对订单明细”进入试算，登录和正式提交仍由结算页与区域后端复核。

定向浏览器检查使用两个仓库现有的测试工具。配置本机 `PC_QA_CHROME` 和 `PC_QA_PLAYWRIGHT`，指定核心仓库根目录和仓库外的空输出目录。在官网仓库执行下列命令。

```sh
node _tools/pc-product-detail.mjs <核心仓库根目录> <空输出目录>
```

脚本使用临时官网数据、合成商品和仅限回环的模拟接口。检查三语、1440 与 375 像素宽度、首访和语言切换、无市场浏览、服务地选择、超量拒绝、游客试算与登录提示。输出 `detail.json` 和截图，不创建订单或付款。

#### 技术资料的只读发布

审核后将 M 的首次 web_publish 候选收集到只读 DATA_DIR/pc-public.json，顶层为 schema（1）、revision（正整数）、items（最多 15000 个公开条目或撤回记录）。拒绝重复路径、重放回执和多跳旧址。pages.publication 固定 revision 和原文件的 SHA-256 小写十六进制 sha256。pc-public-status.json 须带相同的 revision、sha256、最多五分钟有效的 UTC expires、紧急撤回的公开或机型 UUID 数组 withdrawn、媒体摘要数组 blocked_media。先撤回再换版，旧状态过期不得重用。

pc-media/摘要 只接受本地只读文件，单件最多 32 MiB。拒绝外部 URL、符号链接、不匹配的授权、格式或摘要。/products-sitemap.xml 与原 sitemap.xml 分离，技术页每页最多 48 项。筛选条件、区域专用入口和私人页面不进入索引。回退先撤销 pages.publication 及相关业务开关。

pages.account 独立控制账户页。登录方式以当前区域返回的 account.methods 为准。关闭目录时仍可保留登录、已受理单据、售后和历史服务入口。/account/ 及其子页面禁止公共缓存或收录，密码和验证凭据仅随本次同源请求发送。

### 区域咨询和附件

`pages.inquiries` 独立开放三语 /inquiries/new/、本人 /account/inquiries/ 和凭本浏览器原受理会话核对的 /account/inquiries/{ref}/。首页需同时启用 catalog。已选服务地时按 G02 受理项和同意版本直达本区 IN01，保留原键核对。区域不可用时不转投。原独立项目、未选区咨询沿既有协议，旧接口拒收区域字段。上线前需按市场核准唯一写入方及保留期限。

网关仅在 IN08 上传路径放行限定长度的 multipart，保留 Origin、CSRF 与本市场会话。私有附件由核心区域独立扫描，下载再次核对受理主体、用途和状态。静态目录不承载经营文件。

### 区域小召

开启 pages.advisor 后，动态 PC 页加载 pc-advisor.js 和 pc-advisor.css，首页另需 pages.catalog。仅将区域协议发至 /pc-api/v1/{market}/advisor。区域端异常不回投旧 /api/advisor/turn 或 /api/recommend。切区中断请求、关闭对话并清除重试上下文。对话只在同一浏览主体和服务地下恢复。本市场区域核心未开时不给经营回答。区域统计单独按许可开关和浏览器隐私信号决定，不使用统计回执表示客户已提交。

移交后仍由官网本地管理认证、运行锁和展示资源。受控合成备份、独立恢复边界及发布清单见 [官网独立运行](docs/global-pc/legacy-continuity.md)。
