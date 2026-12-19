# InstructionBook · 使用说明书大全

> 免费开源、永久零成本（\$0/月）的家庭电器与工具使用说明书查询平台。
> 解决「拆箱组装完说明书就丢、日后故障查不到」的普遍痛点，欢迎大家共同维护！

## 核心特性（永久 \$0/月 开源架构）

- **纯静态 PWA 网站**（`web/`）：手机/电脑自适应，支持添加到桌面离线查看，托管在 GitHub Pages / Cloudflare Pages 零服务器费用。
- **全文检索直达原页**：按品牌、分类、型号（模糊匹配）、故障代码（如 `E1`、`E15`）或功能关键词毫秒搜索，直接跳转到命中页。
- **渐进式双模式阅读**：
  - **精编速查版**（`guide.md`）：手机端自适应排版，重点整理操作面板、常用功能与故障代码表。
  - **高清漂白扫描件**（`pages/*.webp`）：自动去 EXIF 隐私、类「扫描全能王」去灰底漂白 + WebP 压缩（原 1.6 GB 仓库去重瘦身至 ~30 MB）。
- **零成本 AI 问答 & 贴纸二维码**：支持一键打包当前说明书上下文去问免费 AI（DeepSeek / 豆包 / Kimi），并支持为每本说明书生成二维码贴纸贴在电器背面。
- **免登录投稿 + 自动质检流水线**：
  - 浏览器本地预压缩 WebP → 免费 Cloudflare Worker（`worker/`）自动提交 GitHub PR → 公开仓库免费 GitHub Actions（`.github/workflows/pr-clean-ocr.yml`）自动去重、漂白、跑开源离线 **RapidOCR** 建索引并输出质检报告 → 维护者一键 Merge 上线。

---

## 仓库目录结构

```text
InstructionBook/
├── data/                         # 规范化说明书数据
│   ├── taxonomy.json             # 品牌、分类与同义词词表
│   ├── search-index.json         # 自动构建的静态全文检索索引
│   └── manuals/<manual_id>/      # 以「说明书实体」为中心，支持一书多型号
│       ├── meta.json             # 品牌、分类、models[]、toc[]、OCR 置信度
│       ├── guide.md              # （可选）手机自适应精编速查版
│       ├── ocr.md                # （自动生成）按页锚定的 RapidOCR 文本
│       └── pages/                # 漂白压缩后的高清 WebP（001.webp...）
├── scripts/                      # Python 清洗、漂白、去重、RapidOCR 与索引构建脚本
├── web/                          # Vite + React + Tailwind 纯静态 PWA 前端
├── worker/                       # 免费 Cloudflare Worker（免登录投稿与纠错转发 PR）
└── .github/workflows/            # PR 自动质检流水线 & GitHub Pages 自动部署
```

---

## 快速开始（本地开发）

### 1. 数据清洗、漂白与建索引（Python）

```bash
pip install -r scripts/requirements.txt

# 仅重建静态搜索索引 data/search-index.json
python3 scripts/clean_and_ocr.py index

# 清洗并 OCR 一本新说明书（支持多张图片或单个 PDF）
python3 scripts/clean_and_ocr.py process \
  --id midea-ac-kfr35 \
  --title "美的空调 KFR-35GW 使用说明书" \
  --brand "美的" \
  --category "空调" \
  --models KFR-35GW KFR-26GW \
  ./raw_photos/*.jpg
```

### 2. 启动静态 PWA 前端

```bash
cd web
npm install
rm -rf public/data && cp -r ../data public/data
npm run dev
```

### 3. 免费部署上线（\$0）

1. **网站托管**：在 GitHub 仓库 `Settings -> Pages` 中将 Source 设为 **GitHub Actions**，推送 `main` 分支即自动部署（也可直接连接 Cloudflare Pages，免费不限带宽）。
2. **免登录投稿 Worker（可选）**：进入 `worker/` 目录，配置 `GITHUB_TOKEN`（及可选的 `TURNSTILE_SECRET_KEY`）后运行 `npx wrangler deploy`，将得到的 Worker 地址配置为前端环境变量 `VITE_WORKER_URL` 即可启用免登录网页投稿与单页纠错。
