#!/usr/bin/env python3
"""
GitHub Actions PR 质检与清洗入口：
扫描 submissions/<id>/ 下由 Cloudflare Worker 或社区提交的待审核说明书，
执行去重检测、自动漂白、WebP 压缩、RapidOCR 文本提取，更新 data/manuals/ 与索引，
并输出 Markdown 质检报告供维护者一键审核 Merge。
"""

from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from clean_and_ocr import (
    REPO_ROOT,
    build_search_index,
    check_duplicates,
    natural_sort_key,
    process_manual,
)

SUBMISSIONS_DIR = REPO_ROOT / "submissions"
REPORT_PATH = REPO_ROOT / "pr-quality-report.md"


def main():
    if not SUBMISSIONS_DIR.exists():
        print("[ci] No submissions/ directory found. Rebuilding index only.")
        build_search_index()
        return

    submission_dirs = [d for d in sorted(SUBMISSIONS_DIR.iterdir()) if d.is_dir()]
    if not submission_dirs:
        print("[ci] No pending submissions.")
        build_search_index()
        return

    report_lines = [
        "## 📋 InstructionBook 自动质检与 OCR 报告",
        "",
        "以下为本 PR 提交说明书的自动清洗、漂白、去重与离线 RapidOCR 结果：",
        "",
    ]

    for sub_dir in submission_dirs:
        meta_file = sub_dir / "submission.json"
        if not meta_file.exists():
            report_lines.append(f"- ⚠️ 跳过 `{sub_dir.name}`：缺少 `submission.json`")
            continue

        sub = json.loads(meta_file.read_text(encoding="utf-8"))
        media_files = sorted(
            [
                p
                for p in sub_dir.iterdir()
                if p.is_file() and p.suffix.lower() in (".jpg", ".jpeg", ".png", ".webp", ".pdf")
            ],
            key=natural_sort_key,
        )
        if not media_files:
            report_lines.append(f"- ⚠️ 跳过 `{sub_dir.name}`：未找到有效图片或 PDF")
            continue

        dups = check_duplicates(media_files)
        rep = process_manual(
            manual_id=sub["id"],
            title=sub["title"],
            brand=sub["brand"],
            category=sub["category"],
            models=sub.get("models", []),
            source_files=media_files,
            quality=sub.get("quality", "scanned"),
            toc=sub.get("toc", []),
        )

        report_lines.append(f"### 📘 `{rep['id']}` — {sub['title']}")
        report_lines.append(f"- **品牌 / 分类**：{rep['brand']} / {rep['category']}")
        new_terms = []
        if rep.get("isNewBrand"):
            new_terms.append(f"新品牌 `{rep['brand']}`")
        if rep.get("isNewCategory"):
            new_terms.append(f"新分类 `{rep['category']}`")
        if new_terms:
            report_lines.append(
                f"- 🆕 **新增词条提醒**：检测到 {'、'.join(new_terms)}（已自动写入 `data/taxonomy.json`，Merge 前请确认不是已有词条的别名或错别字）"
            )
        report_lines.append(f"- **适用型号**：{', '.join(sub.get('models', [])) or '未填写'}")
        report_lines.append(f"- **清洗后规模**：{rep['pages']} 页，合计 **{rep['totalKB']} KB**（已去 EXIF + 文档漂白 + WebP 压缩）")
        report_lines.append(f"- **RapidOCR 平均置信度**：`{rep['avgConf']:.1%}`")

        if dups:
            dup_str = ", ".join(f"`{d['manualId']}`（匹配 {d['matchedPages']} 页）" for d in dups)
            report_lines.append(f"- ⚠️ **疑似重复说明书**：{dup_str} — 建议核对后直接将新型号合并到已有条目 `meta.json`！")

        if rep["keyPages"]:
            pages_str = ", ".join(f"第 {p} 页" for p in rep["keyPages"])
            report_lines.append(f"- 🔑 **关键页（含故障码/面板说明）**：{pages_str}（建议优先抽查）")

        if rep["lowConfPages"]:
            low_str = ", ".join(f"第 {p} 页" for p in rep["lowConfPages"])
            report_lines.append(f"- ⚠️ **低置信度预警页（< 75%）**：{low_str}（可能存在模糊或反光，请核对）")
        else:
            report_lines.append("- ✅ 所有页面 OCR 置信度正常。")

        # 1. 垃圾图 / 模糊 / 空白页检测报告
        spam_pages = rep.get("spamPages", [])
        high_risk = [sp for sp in spam_pages if sp["score"] >= 0.6]
        if high_risk:
            detail = "; ".join(f"第 {sp['page']} 页 (`{', '.join(sp['flags'])}`)" for sp in high_risk)
            report_lines.append(f"- 🚫 **垃圾/非说明书高风险拦截**：{detail} — **建议核对后拒绝或剔除问题页！**")
        elif spam_pages:
            detail = "; ".join(f"第 {sp['page']} 页 (`{', '.join(sp['flags'])}`)" for sp in spam_pages)
            report_lines.append(f"- ⚠️ **画质/空白页提醒**：{detail}")
        else:
            report_lines.append("- 🛡️ **垃圾与画质质检**：全部页面清晰合规，未发现垃圾广告或无关照片。")

        # 2. 自动页面标注与合成目录
        auto_toc = rep.get("autoToc", [])
        if auto_toc:
            toc_str = " / ".join(f"{t['title']}(P.{t['page']})" for t in auto_toc)
            report_lines.append(f"- 🏷️ **自动页面标注与目录**：{toc_str}")

        # 3. 自动版面裁图结果
        auto_figs = rep.get("autoFigures", [])
        if auto_figs:
            figs_str = ", ".join(f"`{f['file']}` (P.{f['page']})" for f in auto_figs)
            report_lines.append(f"- ✂️ **自动版面裁图**：已自动提取 {len(auto_figs)} 张关键示意图：{figs_str}")

        report_lines.append("")
        shutil.rmtree(sub_dir)

    build_search_index()
    REPORT_PATH.write_text("\n".join(report_lines) + "\n", encoding="utf-8")
    print(f"[ci] Quality report written to {REPORT_PATH}")


if __name__ == "__main__":
    main()
