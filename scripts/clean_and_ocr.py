#!/usr/bin/env python3
"""
InstructionBook 零成本数据清洗、自动文档漂白、去重与 RapidOCR 索引流水线
- 自动修正 EXIF 旋转并彻底剥离隐私元数据（GPS/设备信息）
- 智能文档漂白（类扫描全能王去灰底/消阴影，暗色封面自动温和增强保护画质）
- 统一压缩为高清 WebP（单页约 100~150KB）
- 免费离线 RapidOCR（图片）或 PyMuPDF（PDF）提取逐页文本并输出置信度报告
- 自动构建静态全文搜索索引 data/search-index.json
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
from datetime import date
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = REPO_ROOT / "data"
MANUALS_DIR = DATA_DIR / "manuals"
TAXONOMY_PATH = DATA_DIR / "taxonomy.json"
SEARCH_INDEX_PATH = DATA_DIR / "search-index.json"

KEY_PAGE_KEYWORDS = ("故障", "代码", "报错", "错误", "面板", "按键", "显示", "排查", "指示灯")
LOW_CONF_THRESHOLD = 0.75
MAX_IMAGE_WIDTH = 1600
WEBP_QUALITY = 80

_OCR_ENGINE = None


def get_ocr_engine():
    global _OCR_ENGINE
    if _OCR_ENGINE is None:
        from rapidocr_onnxruntime import RapidOCR

        _OCR_ENGINE = RapidOCR()
    return _OCR_ENGINE


def load_taxonomy() -> dict[str, Any]:
    if TAXONOMY_PATH.exists():
        return json.loads(TAXONOMY_PATH.read_text(encoding="utf-8"))
    return {"brands": [], "categories": []}


def normalize_term(value: str, entries: list[dict[str, Any]]) -> tuple[str, bool]:
    """返回 (规范名称, 是否为全新未收录词条)。"""
    cleaned = value.strip()
    lower = cleaned.lower()
    for entry in entries:
        if entry["name"].lower() == lower:
            return entry["name"], False
        for alias in entry.get("aliases", []):
            if alias.lower() == lower:
                return entry["name"], False
    return cleaned, True


def save_taxonomy(taxonomy: dict[str, Any]) -> None:
    TAXONOMY_PATH.write_text(
        json.dumps(taxonomy, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )


def ensure_taxonomy_terms(brand: str, category: str) -> tuple[str, str, bool, bool]:
    """规范化品牌与分类；若是新词条则自动追加到 data/taxonomy.json。"""
    taxonomy = load_taxonomy()
    brands = taxonomy.setdefault("brands", [])
    categories = taxonomy.setdefault("categories", [])

    norm_brand, is_new_brand = normalize_term(brand, brands)
    norm_category, is_new_category = normalize_term(category, categories)

    changed = False
    if is_new_brand and norm_brand:
        brands.append({"name": norm_brand, "aliases": []})
        changed = True
    if is_new_category and norm_category:
        categories.append({"name": norm_category, "aliases": []})
        changed = True
    if changed:
        save_taxonomy(taxonomy)

    return norm_brand, norm_category, is_new_brand, is_new_category


def natural_sort_key(path: Path) -> list[Any]:
    return [int(t) if t.isdigit() else t.lower() for t in re.split(r"(\d+)", path.name)]


def md5_bytes(data: bytes) -> str:
    return hashlib.md5(data).hexdigest()


def load_image_no_exif(img_path: Path) -> Any:
    """用 Pillow 读取并应用 EXIF 旋转，再转为 OpenCV BGR（天然剥离所有 EXIF 隐私信息）。"""
    import cv2
    import numpy as np
    from PIL import Image, ImageOps

    with Image.open(img_path) as im:
        im = ImageOps.exif_transpose(im).convert("RGB")
        arr = np.array(im)
    return cv2.cvtColor(arr, cv2.COLOR_RGB2BGR)


def resize_if_needed(bgr: Any, max_width: int = MAX_IMAGE_WIDTH) -> Any:
    import cv2

    h, w = bgr.shape[:2]
    if w <= max_width:
        return bgr
    scale = max_width / float(w)
    new_h = int(round(h * scale))
    return cv2.resize(bgr, (max_width, new_h), interpolation=cv2.INTER_AREA)


def is_dark_photo_cover(bgr: Any) -> bool:
    """判断是否为大面积暗色摄影封面（例如西门子洗碗机封面），避免过度漂白破坏图片。"""
    import cv2
    import numpy as np

    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    dark_ratio = float(np.mean(gray < 100))
    return dark_ratio > 0.35


def bleach_document(bgr: Any) -> Any:
    """
    类「扫描全能王」文档漂白算法：
    - 对白纸黑字/灰底内页：使用大核形态学闭运算估计光照背景，除法消除阴影与发灰底色，
      再做柔和色阶拉伸与轻度锐化，保留插画与灰底提示框层次。
    - 对暗色摄影封面：仅做轻度 CLAHE 对比度优化与白平衡，不破坏照片质感。
    """
    import cv2
    import numpy as np

    if is_dark_photo_cover(bgr):
        lab = cv2.cvtColor(bgr, cv2.COLOR_BGR2LAB)
        l_ch, a_ch, b_ch = cv2.split(lab)
        clahe = cv2.createCLAHE(clipLimit=1.8, tileGridSize=(8, 8))
        l_ch = clahe.apply(l_ch)
        enhanced = cv2.cvtColor(cv2.merge([l_ch, a_ch, b_ch]), cv2.COLOR_LAB2BGR)
        return enhanced

    # 转 LAB 只处理亮度通道 L，同时大幅降低色偏（去发黄/发蓝）
    lab = cv2.cvtColor(bgr, cv2.COLOR_BGR2LAB)
    l_ch, a_ch, b_ch = cv2.split(lab)

    # 估计纸张背景光照分布（缩小计算以加速并获得平滑背景）
    h, w = l_ch.shape
    small_w = max(1, w // 4)
    small_h = max(1, h // 4)
    small_l = cv2.resize(l_ch, (small_w, small_h), interpolation=cv2.INTER_AREA)
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (21, 21))
    bg_small = cv2.morphologyEx(small_l, cv2.MORPH_CLOSE, kernel)
    bg_small = cv2.GaussianBlur(bg_small, (21, 21), 0)
    bg = cv2.resize(bg_small, (w, h), interpolation=cv2.INTER_LINEAR)

    # 除法去阴影与灰底
    l_float = l_ch.astype(np.float32)
    bg_float = np.maximum(bg.astype(np.float32), 1.0)
    norm_l = np.clip((l_float / bg_float) * 255.0, 0, 255).astype(np.uint8)

    # 柔和色阶拉伸：把接近白纸的高光拉纯白，同时加深文字黑度
    p_low, p_high = np.percentile(norm_l, (1.5, 96.5))
    if p_high > p_low + 10:
        stretched = np.clip((norm_l.astype(np.float32) - p_low) * (255.0 / (p_high - p_low)), 0, 255)
        norm_l = stretched.astype(np.uint8)

    # 轻微去色偏（把纸张底色的偏蓝/偏黄向中性灰拉近 75%，仍保留红/蓝警示色）
    a_neutral = np.clip(128.0 + (a_ch.astype(np.float32) - 128.0) * 0.35, 0, 255).astype(np.uint8)
    b_neutral = np.clip(128.0 + (b_ch.astype(np.float32) - 128.0) * 0.35, 0, 255).astype(np.uint8)
    merged = cv2.cvtColor(cv2.merge([norm_l, a_neutral, b_neutral]), cv2.COLOR_LAB2BGR)

    # 轻度非锐化掩模（Unsharp Mask）提升小字边缘清晰度
    blur = cv2.GaussianBlur(merged, (0, 0), 1.0)
    sharpened = cv2.addWeighted(merged, 1.25, blur, -0.25, 0)
    return sharpened


def save_webp(bgr: Any, dest: Path, quality: int = WEBP_QUALITY) -> tuple[int, int, int]:
    import cv2
    from PIL import Image

    rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
    im = Image.fromarray(rgb)
    dest.parent.mkdir(parents=True, exist_ok=True)
    im.save(dest, format="WEBP", quality=quality, method=6)
    size_bytes = dest.stat().st_size
    h, w = bgr.shape[:2]
    return w, h, size_bytes


def run_ocr_on_image(bgr: Any) -> tuple[str, float, list[dict[str, Any]]]:
    """调用离线 RapidOCR，返回 (识别文本, 平均置信度, 结构化文本框列表)。"""
    engine = get_ocr_engine()
    result, _ = engine(bgr)
    if not result:
        return "", 0.0, []
    lines: list[str] = []
    scores: list[float] = []
    items: list[dict[str, Any]] = []
    for item in result:
        box = item[0]
        text = str(item[1]).strip()
        score = float(item[2])
        if text:
            lines.append(text)
            scores.append(score)
            items.append({"box": box, "text": text, "score": score})
    avg_conf = round(sum(scores) / len(scores), 4) if scores else 0.0
    return "\n".join(lines), avg_conf, items


def extract_pdf_pages(
    pdf_path: Path,
    out_pages_dir: Path,
    figures_dir: Path | None = None,
    auto_crop: bool = True,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]]]:
    """用 PyMuPDF 解析 PDF：原生提取 100% 精准文本，并渲染每页高清 WebP 供移动端阅读。"""
    import cv2
    import fitz
    import numpy as np
    from smart_analyzer import analyze_page_quality_and_spam, classify_page, extract_layout_figures

    doc = fitz.open(pdf_path)
    total_pages = len(doc)
    pages_meta: list[dict[str, Any]] = []
    ocr_pages: list[dict[str, Any]] = []
    auto_figures: list[dict[str, Any]] = []

    for idx, page in enumerate(doc, start=1):
        pix = page.get_pixmap(dpi=150)
        img_bytes = pix.tobytes("png")
        arr = np.frombuffer(img_bytes, dtype=np.uint8)
        bgr = cv2.imdecode(arr, cv2.IMREAD_COLOR)
        bgr = resize_if_needed(bgr)

        filename = f"{idx:03d}.webp"
        out_path = out_pages_dir / filename
        w, h, size_bytes = save_webp(bgr, out_path)
        page_hash = md5_bytes(out_path.read_bytes())

        text = page.get_text("text").strip()
        conf = 1.0
        ocr_items: list[dict[str, Any]] = []
        target_bgr = bgr
        if len(text) < 15:
            # 扫描版 PDF 回退到 RapidOCR
            bleached = bleach_document(bgr)
            target_bgr = bleached
            w, h, size_bytes = save_webp(bleached, out_path)
            text, conf, ocr_items = run_ocr_on_image(bleached)

        qa = analyze_page_quality_and_spam(bgr, ocr_items, text, idx)
        page_type, page_type_label = classify_page(text, idx, total_pages)
        is_key = page_type in ("fault", "panel") or any(kw in text for kw in KEY_PAGE_KEYWORDS)

        if auto_crop and figures_dir is not None and not qa["isSpam"] and not qa["isBlank"]:
            figs = extract_layout_figures(target_bgr, ocr_items, idx, page_type, figures_dir)
            auto_figures.extend(figs)

        pages_meta.append(
            {
                "page": idx,
                "file": f"pages/{filename}",
                "width": w,
                "height": h,
                "sizeBytes": size_bytes,
                "hash": page_hash,
                "pageType": page_type,
                "pageTypeLabel": page_type_label,
                "sharpness": qa["sharpness"],
                "spamFlags": qa["flags"],
            }
        )
        ocr_pages.append(
            {
                "page": idx,
                "text": text,
                "confidence": conf,
                "pageType": page_type,
                "isKeyPage": is_key,
                "lowConfidence": bool(text) and conf < LOW_CONF_THRESHOLD,
                "qa": qa,
            }
        )

    doc.close()
    return pages_meta, ocr_pages, auto_figures


def process_manual(
    manual_id: str,
    title: str,
    brand: str,
    category: str,
    models: list[str],
    source_files: list[Path],
    quality: str = "scanned",
    skip_ocr: bool = False,
    toc: list[dict[str, Any]] | None = None,
    auto_crop_figures: bool = True,
) -> dict[str, Any]:
    """处理单本说明书（支持图片列表或单个 PDF），写入 data/manuals/<manual_id>/。"""
    from smart_analyzer import (
        analyze_page_quality_and_spam,
        build_auto_toc,
        classify_page,
        extract_layout_figures,
    )

    norm_brand, norm_category, is_new_brand, is_new_category = ensure_taxonomy_terms(brand, category)

    manual_dir = MANUALS_DIR / manual_id
    pages_dir = manual_dir / "pages"
    figures_dir = manual_dir / "figures"
    pages_dir.mkdir(parents=True, exist_ok=True)

    pages_meta: list[dict[str, Any]] = []
    ocr_pages: list[dict[str, Any]] = []
    auto_figures: list[dict[str, Any]] = []
    source_type = "images"

    if len(source_files) == 1 and source_files[0].suffix.lower() == ".pdf":
        source_type = "pdf"
        pages_meta, ocr_pages, auto_figures = extract_pdf_pages(
            source_files[0], pages_dir, figures_dir=figures_dir, auto_crop=auto_crop_figures
        )
    else:
        sorted_files = sorted(source_files, key=natural_sort_key)
        total_pages = len(sorted_files)
        for idx, src in enumerate(sorted_files, start=1):
            bgr = load_image_no_exif(src)
            bgr = resize_if_needed(bgr)
            bleached = bleach_document(bgr)

            filename = f"{idx:03d}.webp"
            out_path = pages_dir / filename
            w, h, size_bytes = save_webp(bleached, out_path)
            raw_hash = md5_bytes(src.read_bytes())

            text, conf, ocr_items = ("", 0.0, []) if skip_ocr else run_ocr_on_image(bleached)
            qa = analyze_page_quality_and_spam(bgr, ocr_items, text, idx)
            page_type, page_type_label = classify_page(text, idx, total_pages)
            is_key = page_type in ("fault", "panel") or any(kw in text for kw in KEY_PAGE_KEYWORDS)

            if auto_crop_figures and not skip_ocr and not qa["isSpam"] and not qa["isBlank"]:
                figs = extract_layout_figures(bleached, ocr_items, idx, page_type, figures_dir)
                auto_figures.extend(figs)

            pages_meta.append(
                {
                    "page": idx,
                    "file": f"pages/{filename}",
                    "width": w,
                    "height": h,
                    "sizeBytes": size_bytes,
                    "sourceHash": raw_hash,
                    "pageType": page_type,
                    "pageTypeLabel": page_type_label,
                    "sharpness": qa["sharpness"],
                    "spamFlags": qa["flags"],
                }
            )
            ocr_pages.append(
                {
                    "page": idx,
                    "text": text,
                    "confidence": conf,
                    "pageType": page_type,
                    "isKeyPage": is_key,
                    "lowConfidence": bool(text) and conf < LOW_CONF_THRESHOLD,
                    "qa": qa,
                }
            )

    # 写入按页锚定的 ocr.md（含页面类型标签）
    ocr_lines = [f"# {title}（OCR 检索文本）\n"]
    for p in ocr_pages:
        flags = [f"type:{p['pageType']}"]
        if p["isKeyPage"]:
            flags.append("key-page")
        if p["lowConfidence"]:
            flags.append("low-conf")
        if p["qa"]["isSpam"]:
            flags.append("spam-suspect")
        flag_str = f" | flags: {','.join(flags)}"
        ocr_lines.append(f"<!-- page: {p['page']} | conf: {p['confidence']:.2f}{flag_str} -->")
        ocr_lines.append(p["text"] or "(本页无识别文字)")
        ocr_lines.append("")
    (manual_dir / "ocr.md").write_text("\n".join(ocr_lines), encoding="utf-8")

    # 保留已存在的 guide.md 和自定义 toc；若无 toc 则使用自动分类合成的 toc
    existing_meta_path = manual_dir / "meta.json"
    existing_meta = (
        json.loads(existing_meta_path.read_text(encoding="utf-8"))
        if existing_meta_path.exists()
        else {}
    )
    has_guide = (manual_dir / "guide.md").exists()
    auto_toc = build_auto_toc(pages_meta)
    final_toc = toc if toc else (existing_meta.get("toc") or auto_toc)

    key_pages = [p["page"] for p in ocr_pages if p["isKeyPage"]]
    low_conf_pages = [p["page"] for p in ocr_pages if p["lowConfidence"]]
    spam_pages = [
        {"page": p["page"], "score": p["qa"]["spamScore"], "flags": p["qa"]["flags"]}
        for p in ocr_pages
        if p["qa"]["isSpam"] or p["qa"]["isBlank"] or p["qa"]["isBlurry"]
    ]
    valid_confs = [p["confidence"] for p in ocr_pages if p["text"]]
    avg_conf = round(sum(valid_confs) / len(valid_confs), 3) if valid_confs else 0.0

    meta = {
        "id": manual_id,
        "title": title,
        "brand": norm_brand,
        "category": norm_category,
        "models": sorted(set(m.strip() for m in models if m.strip())),
        "quality": quality,
        "hasGuide": has_guide,
        "sourceType": source_type,
        "pageCount": len(pages_meta),
        "avgOcrConfidence": avg_conf,
        "keyPages": key_pages,
        "lowConfidencePages": low_conf_pages,
        "autoFigures": auto_figures,
        "toc": final_toc,
        "pages": pages_meta,
        "updatedAt": date.today().isoformat(),
    }
    existing_meta_path.write_text(json.dumps(meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    return {
        "id": manual_id,
        "brand": norm_brand,
        "category": norm_category,
        "isNewBrand": is_new_brand,
        "isNewCategory": is_new_category,
        "pages": len(pages_meta),
        "totalKB": round(sum(p["sizeBytes"] for p in pages_meta) / 1024, 1),
        "avgConf": avg_conf,
        "keyPages": key_pages,
        "lowConfPages": low_conf_pages,
        "spamPages": spam_pages,
        "autoToc": final_toc,
        "autoFigures": auto_figures,
    }


def parse_ocr_md(ocr_path: Path) -> list[dict[str, Any]]:
    if not ocr_path.exists():
        return []
    content = ocr_path.read_text(encoding="utf-8")
    pattern = re.compile(r"<!--\s*page:\s*(\d+)[^>]*-->\s*\n(.*?)(?=\n<!--\s*page:|\Z)", re.S)
    pages = []
    for m in pattern.finditer(content):
        page_num = int(m.group(1))
        text = m.group(2).strip()
        if text == "(本页无识别文字)":
            text = ""
        pages.append({"page": page_num, "text": text})
    return pages


def build_search_index() -> dict[str, Any]:
    """扫描 data/manuals/ 生成纯静态全文检索索引 data/search-index.json。"""
    taxonomy = load_taxonomy()
    manuals_summary: list[dict[str, Any]] = []
    page_docs: list[dict[str, Any]] = []

    if MANUALS_DIR.exists():
        for manual_dir in sorted(MANUALS_DIR.iterdir()):
            meta_path = manual_dir / "meta.json"
            if not meta_path.is_file():
                continue
            meta = json.loads(meta_path.read_text(encoding="utf-8"))
            has_guide = (manual_dir / "guide.md").exists()
            if meta.get("hasGuide") != has_guide:
                meta["hasGuide"] = has_guide
                meta_path.write_text(json.dumps(meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

            guide_text = (
                (manual_dir / "guide.md").read_text(encoding="utf-8")
                if has_guide
                else ""
            )

            manuals_summary.append(
                {
                    "id": meta["id"],
                    "title": meta["title"],
                    "brand": meta["brand"],
                    "category": meta["category"],
                    "models": meta.get("models", []),
                    "quality": meta.get("quality", "scanned"),
                    "hasGuide": has_guide,
                    "pageCount": meta.get("pageCount", 0),
                    "cover": f"manuals/{meta['id']}/{meta['pages'][0]['file']}"
                    if meta.get("pages")
                    else "",
                    "keyPages": meta.get("keyPages", []),
                    "toc": meta.get("toc", []),
                    "updatedAt": meta.get("updatedAt", ""),
                }
            )

            # 索引精编 guide.md（权重更高）
            if guide_text:
                page_docs.append(
                    {
                        "id": f"{meta['id']}#guide",
                        "manualId": meta["id"],
                        "page": 0,
                        "isGuide": True,
                        "title": meta["title"],
                        "brand": meta["brand"],
                        "category": meta["category"],
                        "models": " ".join(meta.get("models", [])),
                        "text": guide_text,
                    }
                )

            # 索引每页 OCR 文本（支持搜故障码直接定位页码）
            for p in parse_ocr_md(manual_dir / "ocr.md"):
                if not p["text"]:
                    continue
                page_docs.append(
                    {
                        "id": f"{meta['id']}#p{p['page']}",
                        "manualId": meta["id"],
                        "page": p["page"],
                        "isGuide": False,
                        "title": meta["title"],
                        "brand": meta["brand"],
                        "category": meta["category"],
                        "models": " ".join(meta.get("models", [])),
                        "text": p["text"],
                    }
                )

    index_payload = {
        "generatedAt": date.today().isoformat(),
        "manualCount": len(manuals_summary),
        "taxonomy": taxonomy,
        "manuals": manuals_summary,
        "documents": page_docs,
    }
    SEARCH_INDEX_PATH.write_text(
        json.dumps(index_payload, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    print(
        f"[index] Built {SEARCH_INDEX_PATH.name}: "
        f"{len(manuals_summary)} manuals, {len(page_docs)} searchable chunks "
        f"({SEARCH_INDEX_PATH.stat().st_size / 1024:.1f} KB)"
    )
    return index_payload


def check_duplicates(input_files: list[Path]) -> list[dict[str, Any]]:
    """检查待处理图片是否与已有 data/manuals/ 中的某本说明书重复。"""
    existing_hashes: dict[str, str] = {}
    if MANUALS_DIR.exists():
        for meta_path in MANUALS_DIR.glob("*/meta.json"):
            meta = json.loads(meta_path.read_text(encoding="utf-8"))
            for p in meta.get("pages", []):
                h = p.get("sourceHash") or p.get("hash")
                if h:
                    existing_hashes[h] = meta["id"]

    hits: dict[str, int] = {}
    for f in input_files:
        if f.is_file():
            h = md5_bytes(f.read_bytes())
            if h in existing_hashes:
                mid = existing_hashes[h]
                hits[mid] = hits.get(mid, 0) + 1

    return [{"manualId": mid, "matchedPages": cnt} for mid, cnt in hits.items()]


def main():
    parser = argparse.ArgumentParser(description="InstructionBook 清洗/漂白/OCR/索引工具")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_index = sub.add_parser("index", help="仅重建 data/search-index.json")

    p_proc = sub.add_parser("process", help="清洗并 OCR 一本说明书")
    p_proc.add_argument("--id", required=True, help="唯一 manual_id")
    p_proc.add_argument("--title", required=True)
    p_proc.add_argument("--brand", required=True)
    p_proc.add_argument("--category", required=True)
    p_proc.add_argument("--models", nargs="*", default=[])
    p_proc.add_argument("--quality", default="scanned", choices=["official_pdf", "scanned", "photo"])
    p_proc.add_argument("--skip-ocr", action="store_true")
    p_proc.add_argument("inputs", nargs="+", help="图片或 PDF 路径")

    args = parser.parse_args()
    if args.cmd == "index":
        build_search_index()
    elif args.cmd == "process":
        files = [Path(p) for p in args.inputs]
        dups = check_duplicates(files)
        if dups:
            print(f"[warn] 检测到重复页面匹配已有说明书: {dups}", file=sys.stderr)
        report = process_manual(
            manual_id=args.id,
            title=args.title,
            brand=args.brand,
            category=args.category,
            models=args.models,
            source_files=files,
            quality=args.quality,
            skip_ocr=args.skip_ocr,
        )
        print(json.dumps(report, ensure_ascii=False, indent=2))
        build_search_index()


if __name__ == "__main__":
    main()
