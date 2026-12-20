# InstructionBook · UI 架构与设计规范（UI Spec）

> **设计基准**：Stitch V2（`DESIGN_V2`）项目 `projects/14100902445800757128`（瑞士纸本目录版）
> **视觉定位**：`Swiss Editorial Archive`（无框纸本排版 × `1px` 细线分割 × `Noto Serif SC` 衬线标题 × `IBM Plex Mono` 精密等宽编号）

---

## 一、视觉令牌（不可随意偏移）

| 令牌 | 色值 | 用途 |
| :--- | :--- | :--- |
| `canvas` | `#F6F3EC` | 暖纸本全局底色 |
| `surface-low` | `#EFECE3` | 纸本浅灰底纹 |
| `surface` | `#FFFFFF` | 弹窗与表单纯白纸面 |
| `line` / `line-strong` | `#D8D2C5` / `#161513` | `1px` 暖灰细线与报头墨黑分割线（无框排版，极度克制阴影） |
| `ink` / `ink-muted` | `#161513` / `#5E5A52` | 主墨色与次级文字（高对比度，暗光可读） |
| `vermilion` | `#C83E1B` / `#F5E4DE` | 朱红点睛：仅用于激活下划线、命中型号、已精编标识、关键 CTA |
| `blueprint` | `#1C3B5E` / `#EAF0F5` | 钴蓝工程色：OCR 置信度、原页标注 |

**字体三角色**：`Noto Serif SC`（衬线展示标题与册目标题）+ `Noto Sans SC`（中文正文）+ `IBM Plex Mono`（`01`、`JSQ30-16R9`、`E15`、`P.13`）。

---

## 二、页面与路由清单（严格对齐真实能力）

| 页面 | 路由 | 对应 V2 画布节点 | 范围与调整要求 |
| :--- | :--- | :--- | :--- |
| **首页（桌面/移动）** | `#/` | `DesktopHome.html` / `MobileHome.html` | ✅ 保留主视觉；故障码终端卡片仅基于 `search-index.json` 实时检索；移动端底部不伪造「App 内原生扫码」，改为「扫贴纸说明 / 搜索 / 贡献」或纯导航 |
| **双模式阅读器（桌面/移动）** | `#/manual/:id?p=N` | `DesktopReader.html` / `MobileReader.html` | ✅ 保留三栏 studio 与手机急救速查；必须完整容纳 `guide.md` 全章图文（含 `figures/*.webp` 插图与「对应扫描件第 X 页」标注）、目录与关键页直达、以及 **问 AI / 贴纸二维码 / 左图右文纠错** 入口 |
| **免登录贡献（桌面/移动）** | `#/upload` | `DesktopContribute.html` / `MobileContribute.html` | ✅ 保留 3 步导轨与本地 WebP 压缩统计；明确标注「≤60 页、≤15MB、支持多图或单个 PDF」及无 Worker 时降级 GitHub Issue |
| **故障码检索视图（可选演进）** | `#/?q=...` 或 `#/errors` | `DesktopErrorCodes.html` | ⚠️ 收敛约束：不得写死虚假数字「142 CODES INDEXED」；文案改为「基于已收录说明书 OCR / 精编全文检索」，命中后直达对应说明书页码 |
| **贴纸二维码工坊（可选演进）** | `#/manual/:id` 弹窗或独立页 | `DesktopStickerStudio.html` | ⚠️ 收敛约束：移除虚构后端 PDF 生成服务，依赖浏览器端 `qrcode` 生成矢量 SVG / PNG 下载与 `window.print()` 打印 |

---

## 三、移动端适配底线（390px 基准）

1. **禁止宽表格强制横滑**：`guide.md` 的参数表/故障表在窄屏下应支持卡片化展示或柔和横向滚动提示。
2. **单手拇指热区**：阅读器核心动作（`对照原图` / `一键问 AI` / `纠错`）固定在底部安全区（`env(safe-area-inset-bottom)`）。
3. **高对比度现场可读**：用户可能在厨房、阳台、暗光储物间查看，故障代码徽章与排查步骤必须维持高对比度字号（正文不低于 `14px`）。
4. **首屏克制**：避免在阅读器顶部堆叠超过 2 行工具栏，把垂直空间留给正文和扫描原图。

---

## 四、设计变更守则

1. 新增页面或独立入口前，必须先更新本文件并在 `contexts/context.md` 确认有真实数据/接口支撑。
2. 已有画布视觉风格确定后，只做**对齐范围与数据的精准修调**，不做盲目推翻重绘。
3. 每次更新完前端代码或规范后，同步检查桌面端（`1440px`）与移动端（`390px`）两端表现。
