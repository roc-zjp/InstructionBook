# InstructionBook · 项目核心上下文

> **定位**：免费开源、永久零成本（`$0/月`）、零广告零商业化的家庭电器与工具使用说明书查询平台。
> **核心痛点**：解决「拆箱组装完说明书就丢、日后故障查不到」的问题。

---

## 一、已确认架构与技术栈（严格约束：永久零成本）

| 层级 | 技术选型 | 职责与限制 |
| :--- | :--- | :--- |
| 前端站点 | `web/`（Vite + React 18 + TypeScript + Tailwind CSS） | 纯静态 PWA，哈希路由（`#/`、`#/manual/:id?p=N`、`#/upload`），托管于 GitHub Pages / Cloudflare Pages |
| 数据存储 | `data/`（静态 JSON + Markdown + WebP） | 无后端数据库；一切查询基于前端加载 `search-index.json` 与单本 `meta.json` / `guide.md` / `ocr.md` |
| 免登录投稿后端 | `worker/`（Cloudflare Worker） | 仅 2 个接口：`POST /api/submit-manual`（创建新说明书 PR，≤60 页、≤15MB）、`POST /api/suggest-edit`（单页 `ocr.md` 纠错 / `guide.md` 精编 PR）；支持无 Worker 时降级跳转 GitHub Issue / Edit |
| 自动质检流水线 | `scripts/` + `.github/workflows/pr-clean-ocr.yml` | 自动去 EXIF 隐私、文档漂白、去重检测、离线 RapidOCR、自动注册新品牌/分类词表、重建 `search-index.json` |
| 精编规范 | `docs/GUIDE_TEMPLATE.md` | 以万家乐零冷水热水器（S9 / R9）为样板的全章图文精编版标准，含 `figures/*.webp` 局部插图与原页码锚点 |

---

## 二、真实数据契约（UI 不得编造超出此范围的字段）

1. **`data/taxonomy.json`**：品牌（`name` + `aliases[]`）与产品分类（`name` + `aliases[]`），投稿时支持模糊归一与新增待审词条。
2. **`data/search-index.json`**：
   - `taxonomy`、`manualCount`、`generatedAt`
   - `manuals[]`：`id`、`title`、`brand`、`category`、`models[]`、`quality`（`official_pdf` | `scanned` | `photo`）、`hasGuide`、`pageCount`、`cover`、`keyPages[]`、`toc[]`、`updatedAt`
   - `documents[]`：按页切片（或 `isGuide: true` 的精编版），用于前端毫秒级全文检索与命中页码直达。
3. **`data/manuals/<id>/`**：
   - `meta.json`：含 `avgOcrConfidence`、`lowConfidencePages[]`、`pages[]`（宽高、大小、hash）
   - `ocr.md`：按 `<!-- page: N -->` 锚定的 RapidOCR 全文
   - `guide.md`（可选）：全章图文精编版（可引用 `./figures/*.webp`）
   - `pages/001.webp`...：漂白压缩后的高清扫描件

---

## 三、已确认的核心功能范围

### 本期必做（核心闭环）
1. **首页检索与浏览**：品牌/分类筛选、型号模糊匹配、故障码/功能关键词全文检索、命中页码直达原页。
2. **双模式说明书阅读器**：
   - `guide.md` 全章图文精编版（手机竖屏友好、表格化参数与故障表、章节锚点、局部插图、标注对应扫描件页码）
   - `pages/*.webp` 高清漂白扫描件（翻页、缩放、目录、关键故障/面板页快捷跳转、缩略图条）
3. **3 个核心轻工具（弹窗或抽屉）**：
   - **零成本问 AI**：一键打包问题 + 当前说明书原文上下文，跳 DeepSeek / 豆包 / Kimi
   - **二维码贴纸**：前端 `qrcode` 生成当前 URL 二维码，下载 PNG / 浏览器打印贴在电器背面
   - **左图右文众包纠错 / 写精编版**：校准当页 `ocr.md` 或完善 `guide.md`（有 Worker 免登录提 PR，无 Worker 降级复制 + GitHub 编辑）
4. **免登录贡献说明书**：浏览器本地压缩为 WebP（≤1600px，去 EXIF）、支持 PDF、品牌/分类别名归一与新增提示、提交 PR。

### 明确不在本期（避免 AI 过度发散）
- ❌ 独立后端数据库、账号登录体系、评论点赞社区
- ❌ 付费 LLM API 直连对话（必须保持「一键打包跳转免费网页 AI」的零成本原则）
- ❌ 宣称「App 内原生扫码引擎」（纯静态 PWA 依赖手机系统相机扫码打开说明书 URL）
- ❌ 虚构的结构化「全局百级故障码数据库」（故障码检索只能基于 `search-index.json` 的真实 OCR/精编文本）
