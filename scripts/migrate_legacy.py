#!/usr/bin/env python3
"""
一次性迁移脚本：
扫描 InstructionBook 现有目录，将 22 个含重复图片的旧目录按内容签名去重合并为 9 本规范说明书，
执行 EXIF 清理、自动文档漂白、WebP 压缩、RapidOCR 全文提取，并生成 data/search-index.json。
"""

from __future__ import annotations

import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from clean_and_ocr import REPO_ROOT, build_search_index, natural_sort_key, process_manual

LEGACY_MANUALS = [
    {
        "id": "macro-gas-water-heater-zero-cold",
        "title": "万家乐零冷水家用燃气快速热水器使用说明书",
        "brand": "万家乐",
        "category": "燃气热水器",
        "models": ["零冷水系列 (V01)"],
        "source_dir": "万家乐/燃气热水器/未知型号/images",
        "toc": [
            {"title": "封面", "page": 1},
            {"title": "目录", "page": 2},
            {"title": "一·产品规格与部件名称", "page": 3},
            {"title": "二·安装说明与孔位尺寸", "page": 5},
            {"title": "燃气管与电器安装", "page": 8},
            {"title": "三·使用说明与操作显示器", "page": 9},
            {"title": "四·故障代码处理", "page": 13},
            {"title": "五·售后服务", "page": 14},
        ],
    },
    {
        "id": "micoe-smart-drying-rack",
        "title": "四季沐歌智能晾衣机使用说明书",
        "brand": "四季沐歌",
        "category": "智能晾衣机",
        "models": ["智能晾衣机系列"],
        "source_dir": "四季沐歌/智能晾衣机/未知型号/images",
        "toc": [],
    },
    {
        "id": "ikea-highchair",
        "title": "宜家儿童餐椅安装与使用说明",
        "brand": "宜家",
        "category": "儿童餐椅",
        "models": ["儿童餐椅"],
        "source_dir": "宜家/儿童餐椅/images",
        "toc": [],
    },
    {
        "id": "bear-stew-pot",
        "title": "小熊电炖盅使用说明书",
        "brand": "小熊",
        "category": "炖盅",
        "models": ["电炖盅系列"],
        "source_dir": "小熊/炖盅",
        "toc": [],
    },
    {
        "id": "midea-electric-oven",
        "title": "美的电烤箱使用说明书",
        "brand": "美的",
        "category": "电烤箱",
        "models": ["电烤箱系列"],
        "source_dir": "美的/电烤箱/未知型号/images",
        "toc": [],
    },
    {
        "id": "robam-range-hood",
        "title": "老板吸油烟机使用说明书",
        "brand": "老板",
        "category": "吸油烟机",
        "models": ["吸油烟机系列"],
        "source_dir": "老板/吸油烟机",
        "toc": [],
    },
    {
        "id": "robam-gas-stove-37b-90g",
        "title": "老板燃气灶 JT(Y/T/R)-37B / 37G / 90G / 9B00 系列说明书",
        "brand": "老板",
        "category": "燃气灶",
        "models": [
            "JT(Y/T/R)-37B0",
            "JT(Y/T/R)-37B2",
            "JT(Y/T/R)-37G1",
            "JT(Y/T/R)-90G1",
            "JT(Y/T/R)-9B00",
        ],
        "source_dir": "老板/燃气灶/JT(Y:T:R)-37B0",
        "toc": [],
    },
    {
        "id": "siemens-dishwasher-sc73m-sc74m",
        "title": "西门子全自动型洗碗机 SC73M / SC74M 系列使用说明书",
        "brand": "西门子",
        "category": "洗碗机",
        "models": [
            "SC73M611TI",
            "SC73M612TI",
            "SC73M613TI",
            "SC74M611TI",
            "SC74M620TI",
            "SC74M621TI",
        ],
        "source_dir": "西门子/洗碗机/SC73M611TI/images",
        "toc": [],
    },
    {
        "id": "siemens-washer-dryer-xqg80",
        "title": "西门子洗衣干衣机 XQG80-WD12G / WD14G 系列使用说明书",
        "brand": "西门子",
        "category": "洗衣干衣机",
        "models": [
            "XQG80-WD12G4M02W",
            "XQG80-WD12G4M82W",
            "XQG80-WD14G4J02W",
            "XQG80-WD14G4J42W",
            "XQG80-WD14G4M32W",
            "XQG80-WD14G4M82W",
        ],
        "source_dir": "西门子/洗衣干衣机/XQG80-WD12G4M02W/images",
        "toc": [],
    },
]


def main():
    t0 = time.time()
    reports = []
    for item in LEGACY_MANUALS:
        existing_meta = REPO_ROOT / "data" / "manuals" / item["id"] / "meta.json"
        if existing_meta.is_file():
            print(f"[skip] Already migrated: {item['id']}", flush=True)
            continue
        src_dir = REPO_ROOT / item["source_dir"]
        if not src_dir.is_dir():
            print(f"[skip] Missing directory: {src_dir}", flush=True)
            continue
        files = sorted(
            [p for p in src_dir.iterdir() if p.is_file() and p.suffix.lower() in (".jpg", ".jpeg", ".png", ".webp")],
            key=natural_sort_key,
        )
        print(f"\n==> Processing {item['id']} ({len(files)} pages)...", flush=True)
        t1 = time.time()
        rep = process_manual(
            manual_id=item["id"],
            title=item["title"],
            brand=item["brand"],
            category=item["category"],
            models=item["models"],
            source_files=files,
            quality="scanned",
            toc=item["toc"],
        )
        rep["elapsedSec"] = round(time.time() - t1, 1)
        reports.append(rep)
        print(
            f"    Done in {rep['elapsedSec']}s | {rep['totalKB']} KB | "
            f"avgConf={rep['avgConf']} | keyPages={rep['keyPages']} | lowConf={rep['lowConfPages']}",
            flush=True,
        )

    build_search_index()
    total_kb = sum(r["totalKB"] for r in reports)
    print(f"\n=== Migration Summary ({round(time.time() - t0, 1)}s) ===", flush=True)
    print(f"Newly migrated manuals: {len(reports)} ({total_kb / 1024:.2f} MB)", flush=True)
    print(json.dumps(reports, ensure_ascii=False, indent=2), flush=True)


if __name__ == "__main__":
    main()
