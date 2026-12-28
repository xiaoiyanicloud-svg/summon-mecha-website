# 素材来源与授权 / Asset Credits

## 实拍图片与视频

全部来自 [Pexels](https://www.pexels.com/)，适用
[Pexels License](https://www.pexels.com/license/)：
**可免费用于商业与非商业用途，无需署名**（本文件仅作来源留档）。

| 站点文件 | Pexels 作品 | 主题 |
|----------|-------------|------|
| `assets/img/hero-mall.jpg` | photo/32102402 | 现代购物中心中庭 |
| `assets/img/hero-hotel.jpg` | photo/35215414 | 酒店大堂休息区 |
| `assets/img/hero-expo.jpg` | photo/34597973 | 科技活动现场 · 观众 |
| `assets/img/hero-event.jpg` | photo/35576736 | 舞台演出（黑白） |
| `assets/img/eco-humanoid.webp` | 抽帧自 `assets/video/hero.mp4` | 双足人形机器人（横版） |
| `assets/img/eco-ai.webp` | photo/8438974 | 人机互动演示 |
| `assets/img/eco-service.webp` | photo/36606029 | 商用室内配送服务机器人 |
| `assets/img/eco-custom.webp` | photo/8439008 | 工程师定制调试机械臂 |
| `assets/img/eco-industrial.webp` | photo/34207359 | 工业产线六轴机械臂 |
| `assets/img/hero-mall.webp` | photo/32102402 | 现代购物中心中庭（兼用于商业零售方案卡） |
| `assets/img/sol-hospitality.webp` | photo/35215414 | 酒店大堂休息区 |
| `assets/img/sol-events.webp` | photo/2774556 | 行业峰会观众与蓝色舞台氛围 |
| `assets/img/sol-tourism.webp` | photo/12353408 | 沉浸式数字投影艺术展馆 |
| `assets/img/sol-education.webp` | photo/9242834 | 实验室学生团队协作组装机器人 |
| `assets/img/sol-enterprise.webp` | photo/2833037 | 双大屏企业发布会与舞台现场 |
| `assets/video/hero.mp4` | video/8465952 | 科技 / 机器人（HD 1920×1080 25fps） |

> Pexels 允许不署名使用，但**上线前请人工确认每张图的内容与品牌调性一致**，
> 尤其是人物出镜的图片，商用场景下建议确认无肖像权风险。

## AI 生成的场景示意图

首页商场导览、酒店配送、展台互动三张卡片使用 OpenAI 图像生成工具制作的概念图。文件为 `assets/img/scene-retail.webp`、`scene-hospitality.webp` 和 `scene-events.webp`，仅用于说明应用场景，具体设备和配置以项目确认为准。

## 字体

未引入任何 Web Font。全部使用系统字体栈：

- 拉丁文：`Inter` → `SF Pro Display` → `Segoe UI` → `Helvetica Neue` → `Arial`
- 中文：`PingFang SC` → `HarmonyOS Sans SC` → `Source Han Sans SC` → `Noto Sans SC` → `Microsoft YaHei`
- 等宽（标签 / 数据）：`SF Mono` → `JetBrains Mono` → `Consolas`

因此**站点零外部请求、零许可成本、无 FOIT/FOUT**。

## 图形

以下均为本项目原创、无第三方素材：

- 人形机器人 SVG 插画（`index.html` 内联）
- 召唤机甲品牌标识（`assets/img/logo.svg` + 内联 favicon）
- 点阵世界地图（`assets/js/map.js` 用椭圆并集实时生成，无地图图片）
- 全部卡片背景的 CSS 合成视觉（`assets/css/site.css` 中 `.art--*` 系列）
