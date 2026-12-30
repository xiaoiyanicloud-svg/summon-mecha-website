# 官网对接 main 契约 v0

状态：草案，供官网侧适配与 fixture 使用。  
原则：**本文档不要求现在修改 main**；main 团队按此契约实现后，官网只需切换数据源。

---

## 1. 商品目录

### 请求

```http
GET {MAIN_BASE_URL}/api/platform/website/catalog?site=summon-mecha-website
Authorization: Bearer <WEBSITE_CATALOG_TOKEN>
Accept: application/json
```

要求：

- 服务端到服务端调用，不允许浏览器直连。
- Token 只读，只允许 `site=summon-mecha-website`。
- 全量返回或分页返回；不能沿用 `/api/tob-catalog` 的每类 48 条上限。
- 不返回成本、库存扣减、内部备注、供应商联系方式等非公开字段。

### 响应

```json
{
  "version": "2026-12-04T10:00:00+08:00",
  "updatedAt": "2026-12-04T10:00:00+08:00",
  "products": [
    {
      "sourceSkuId": "sku-reception",
      "sku": "SM-REC-01",
      "name": { "zh": "迎宾服务机器人", "en": "Reception service robot", "ja": "受付サービスロボット" },
      "scenarios": ["商场", "开业", "mall"],
      "qty": "×2",
      "scene": { "zh": "购物中心中庭主动线", "en": "Shopping mall central atrium", "ja": "モール中央アトリウム" },
      "deploy": { "zh": "开业前 3 天进场调试", "en": "On-site 3 days before opening", "ja": "開業3日前に搬入・調整" },
      "delivery": { "zh": "含操作员 2 名", "en": "2 operators included", "ja": "オペレーター2名込み" },
      "dailyRate": 1800,
      "currency": "CNY",
      "priceType": "reference_daily_rate",
      "visible": true,
      "sort": 10,
      "images": [
        {
          "url": "https://main.example.com/storage/reception.jpg",
          "alt": { "zh": "迎宾机器人", "en": "Reception robot", "ja": "受付ロボット" },
          "width": 1600,
          "height": 900
        }
      ]
    }
  ],
  "deletedIds": ["sku-old"]
}
```

字段要求：

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `version` | string | 是 | 本次目录版本，建议用 ISO 时间或内容 hash；用于缓存和回滚 |
| `updatedAt` | string | 是 | 主库最后更新时间 |
| `products[].sourceSkuId` | string | 是 | 稳定业务键，等于 main 的 SKU；官网覆盖层按它关联 |
| `products[].sku` | string | 是 | 对外 SKU 展示 |
| `products[].name.zh/en/ja` | string | 是 | **三语必填（硬约束）**：缺任一语言，官网把该条整条隔离——不进 `products.base.json`，也不进 AI 上下文；官网不做语言级降级展示，不允许中文硬填 |
| `products[].scenarios` | string[] | 是 | 场景匹配词，中英日混合 |
| `products[].qty` | string | 是 | 建议配置数量，如 `×2` |
| `products[].scene/deploy/delivery.zh/en/ja` | string | 是 | **三语必填（硬约束）**，缺失同上；AI 四段式事实字段，不允许用模型生成后当事实 |
| `products[].dailyRate` | number/null | 是 | 日租参考价；没有就 `null`，不要传 `"¥1,800/天"` |
| `products[].currency` | string | 否 | ISO 4217，如 `CNY` |
| `products[].priceType` | string | 否 | `reference_daily_rate` / `sale_price` / `quote_only` |
| `products[].visible` | boolean | 否 | 是否在官网可见，默认 true |
| `products[].sort` | number | 否 | 官网排序，越小越前 |
| `products[].images[]` | object[] | 否 | `url/alt/width/height`；URL 必须是可公开访问的 https |
| `deletedIds` | string[] | 否 | 本次删除的 `sourceSkuId`；官网用于隐藏孤儿覆盖 |

> **隔离语义（官网 v0 实现）**：单条不合法只隔离该条，整包仍然同步，`diff` 会把它算作移除。同步结果返回 `quarantined`（条数）、`quarantineRate`（占本次源的比例，%）与 `quarantineSkus`（最多 20 个 `sourceSkuId`）；有隔离时后台「商品库」顶部亮黄，并写一行 `[catalog] 隔离 …` 日志。全部条目都被隔离时同步直接拒绝（`EMPTY_SOURCE`），不会用空库覆盖线上。因此 **main 侧缺三语 = 该机型在官网直接消失**，不是“只缺一种语言”。

### 与现有接口的差异

- `/api/tob-catalog` 返回 `{ data: { rent, buy, accessory, skill } }`，每个分类 `limit=48`，不是官网契约。
- `ProductResource` 的 `name` 是当前语言单字符串，`min_price` 是格式化价格字符串；不能直接作为官网三语/数值价格源。
- 官网需要的是“官网上架商品”的子集，不是 main 全量商品；main 应在接口侧做 `site`/channel 过滤。

---

## 2. AI 推荐

### 请求

```http
POST {MAIN_AI_BASE_URL}/api/platform/website/recommend
Authorization: Bearer <WEBSITE_AI_TOKEN>
Content-Type: application/json

{
  "site": "summon-mecha-website",
  "lang": "zh",
  "need": "商场开业，需要两台迎宾机器人",
  "catalogVersion": "2026-12-04T10:00:00+08:00"
}
```

### 响应

```json
{
  "robot": "迎宾服务机器人 ×2",
  "scene": "购物中心中庭主动线",
  "deploy": "开业前 3 天进场调试，活动日全天值守",
  "delivery": "含操作员 2 名 + 7×24 远程运维",
  "ref": "REF SM-1234",
  "source": "main",
  "engine": "coze",
  "catalogVersion": "2026-12-04T10:00:00+08:00"
}
```

要求：

- 四段式字段必须是字符串或 `{zh,en,ja}`；官网两种都接受。
- 超时时间由官网控制（当前 8 秒）；main 侧应在超时前回退 rule-v1，不要返回半截 JSON。
- main 推荐的商品必须来自官网 effective catalog；如果官网有 overrides，main 需要按 `site` 读取官网目录，或由官网把上下文传过去。
- 不允许把 main 内部 `answer/machines/skills/accessories` 原样透传给官网；官网 adapter 负责映射。

---

## 3. 错误与限流

| 状态 | 含义 | 官网行为 |
|---|---|---|
| 401/403 | token 无效/无 site 权限 | 不重试；告警；保留旧 base |
| 404 | 接口未部署 | 不重试；关闭该源；回落旧数据 |
| 409 | 同步冲突/已有任务 | 退避；不并发写 |
| 429 | 限流 | 按 `Retry-After` 退避；保留旧 base |
| 5xx | main 故障 | 重试 1 次；仍失败保留旧 base；告警 |
| 超时 | 网络/网关 | 保留旧 base；不写半包 |

认证：

- 商品 token 只读；
- AI token 独立，单独配额；
- 两个 token 都不进前端、`settings.json`、README、导出包；
- 支持按 site 限流和审计。

---

## 4. 版本与回滚

- 每次同步必须记录 `version`、`fetchedAt`、`sourceUrl`（不含 token）、`diff`。
- 官网保留至少 3 份历史 base；回滚只切 base，不动 overrides。
- 主库删除 SKU 时返回 `deletedIds`；官网把对应 override 标为 orphan，默认隐藏，后台可见。
- 主库字段变更与官网 override 冲突时，base 事实字段优先；官网只保留展示层覆盖，冲突进后台提示。

---

## 5. 不在本契约内

- main 的商品编辑后台改造；
- main 的订单/支付/合同字段；
- 官网线索写入 main 客户池（后续单独立项）；
- 官网商品列表/详情页（先按 AI-only 设计）。

> 本契约先作为官网侧 fixture 和 adapter 的目标；main 未实现前，官网不会调用真实接口。

## 6. 双区 PC 接口边界（P03-C.2）

本文上方的 v0 仍是旧官网整批商品与推荐的对接草案。双区 PC 的技术资料传输由核心系统的区域服务负责，协议为 catalog.v1，分别使用 RL03 和 RL04。原站启动、首页、三语导航与咨询均不依赖这两个内部接口。

| 场景 | 输入与使用方式 | 异常处理 |
| --- | --- | --- |
| 旧官网整批同步 | 由 server/catalog-sync.js 单独处理 products，使用 server/product-schema.js 验证，并保留本地覆盖与历史 | 拉取失败、非目录对象或空源不得替换 products.base.json。手工管理空列表的语义不适用于同步 |
| 核心系统技术版本 | 服务身份领取已审核的技术事件，按主档 UUID、序号、版本、用途和摘要签收。仅在目标区落地 | 普通流有缺口时不能跳号。紧急撤回优先。禁止把事件列表或空页转换成官网整库商品 |
| 本地 PC 商品 | 通过批准的 PC 查询入口使用本区商品、渠道、翻译、上架和供给结果。旧 sourceSkuId 只作核对 | 失效许可、撤回、无本区授权或资料不可确认时停止相关新售和交付。禁止回退到其他经营区的目录或价格 |

不得将旧 MAIN_CATALOG_URL 指向内部技术流，不把技术下载、审批或服务身份放入浏览器。回退旧站时只核对旧站合法内容及覆盖。旧目录的备份不能恢复已撤回的资料、下载或设备许可。双区接收和重新核对按核心仓库 docs/global-pc/regional-catalog.md 执行。

## 7. 供给判定与共用样本（P04-C.2）

- [合成输入](./global-pc/availability-v1.json) 与核心仓 docs/global-pc/fixtures/availability-v1.json 按相同版本保管。它只描述隔离演练条件，未指定首批市场、真实渠道或商品。不同市场用各自商品和独占库存，同一共享机型。编号由演练端映射到实际生成的外部引用，不写入公开请求的上下文以外。禁止在站点断网或无货时加载样本。
- 使用 GET /pc-api/v1/markets 和目标市场的 context、service-areas 建立会话。向 /pc-api/v1/{market}/availability 提交样本 input 的 JSON，携带当前市场的 CSRF。只允许 data.allowed_actions。decision 为 CHECKOUT 仅允许重新预览，不能直接支付。访客权益、正式订单与支付各自复核。
- 详情、小召、场景、正式报价、预览和提交读取相同有效时点的本区事实，记录 observed_at、evidence_rev、price、decision 与 reason_codes。切换语言只变化文案。切换地区、SKU、数量、日期或市场后放弃原快照与在途响应。过期、撤回、渠道异常时重新请求，禁止显示上一经营结论。资格响应不进入公共缓存。
- 逐个应用 changes 的前置变更，每项从干净基线重新开始。观察同一业务的各调用方和无关市场。撤回后的恢复必须经过新版本及本地重新审批。工程样本和内网结果不能代替真实公开买家目录、独立同点恢复与多端联调。
