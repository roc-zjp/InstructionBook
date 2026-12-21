#!/usr/bin/env python3
"""
InstructionBook 零成本智能质检与版面分析模块（纯 CPU / OpenCV + RapidOCR 框引导）
三大能力：
1. 垃圾图与废图过滤（模糊检测、空白页检测、非文档自然照检测、广告引流词检测）
2. 自动页面类型标注（cover / toc / specs / install / panel / usage / maintenance / fault / warranty）与自动生成 TOC
3. 自动版面裁图（OCR 引导去除纯正文段落，聚类检测插图/面板/尺寸示意图并保留周边标注文字）
"""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

# 广告/引流/垃圾内容特征词
SPAM_KEYWORDS = (
    "加微信", "加V", "加v", "扫码领", "免费领", "兼职", "刷单", "日赚",
    "代办", "办证", "博彩", "棋牌", "赌博", "彩票", "贷款", "套现",
    "vx:", "wx:", "微信号", "点击链接", "转发领",
)

# 说明书正向领域词（用于判断是否为真实说明书）
MANUAL_DOMAIN_HINTS = (
    "说明书", "注意", "警告", "安装", "使用", "型号", "故障", "清洁", "保养",
    "电源", "电压", "按键", "功能", "规格", "参数", "保修", "包修", "服务热线",
    "安全", "操作", "步骤", "目录", "温度", "开关", "维护", "售后", "部件",
)

# 页面类型分类规则：(type_key, 中文标签, 关键词列表, 权重)
PAGE_TYPE_RULES: list[tuple[str, str, tuple[str, ...], int]] = [
    ("fault", "故障代码/排查", ("故障代码", "故障处理", "常见故障", "异常现象", "故障现象", "故障类型", "故障排除", "错误代码", "如何处理故障"), 5),
    ("panel", "操作面板/遥控器", ("控制面板", "操作面板", "操作显示器", "功能界面", "遥控器操作", "对码方式", "显示屏信息", "按键说明"), 4),
    ("specs", "产品规格/参数", ("产品规格", "技术参数", "产品性能参数", "技术数据", "外形尺寸", "额定热负荷", "额定电功率", "额定功率"), 4),
    ("install", "安装说明/尺寸", ("安装说明", "安装孔位", "烟管安装", "水管的安装", "燃气管的安装", "摆放注意事项", "安装注意事项", "膨胀螺丝", "挖孔尺寸", "安装步骤"), 4),
    ("maintenance", "清洁保养/防冻", ("防冻措施", "排水防冻", "维护与保养", "清洁和维护", "保养和维护", "清扫维护", "滤网拆卸", "清洁排水泵", "清洁进水口", "紧急解锁"), 4),
    ("usage", "使用说明/程序", ("使用说明", "使用方法", "功能使用方法", "洗涤程序", "洗衣程序", "烘干程序", "烹饪时间", "预约设置", "操作指南", "风门调节"), 3),
    ("warranty", "售后服务/保修", ("售后服务", "包修期", "包修条件", "维修服务规定", "客户服务", "产品包修卡", "防伪查询", "有害物质", "食品接触", "环保使用期限"), 3),
    ("toc", "目录", ("目录", "CONTENTS", "contents"), 5),
    ("cover", "封面", ("使用说明书", "安装说明书", "服务指南"), 2),
]

PAGE_TYPE_LABELS = {k: label for k, label, _, _ in PAGE_TYPE_RULES}
PAGE_TYPE_LABELS["general"] = "正文"

# 适合自动裁图的高价值页面类型
AUTO_CROP_TARGET_TYPES = {"panel", "install", "maintenance", "usage", "specs"}


def _box_to_xyxy(box: Any) -> tuple[int, int, int, int]:
    xs = [float(pt[0]) for pt in box]
    ys = [float(pt[1]) for pt in box]
    return int(min(xs)), int(min(ys)), int(max(xs)), int(max(ys))


def analyze_page_quality_and_spam(
    bgr: Any,
    ocr_items: list[dict[str, Any]],
    ocr_text: str,
    page_num: int,
) -> dict[str, Any]:
    """
    评估单页图像质量与垃圾风险。
    返回：{
      "sharpness": float,
      "highSatRatio": float,
      "charCount": int,
      "spamScore": float (0~1),
      "isSpam": bool,
      "isBlank": bool,
      "isBlurry": bool,
      "flags": list[str]
    }
    """
    import cv2
    import numpy as np

    h, w = bgr.shape[:2]
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)

    # 1. 清晰度（拉普拉斯方差，缩放到统一宽度 1000px 避免分辨率差异）
    scale = 1000.0 / max(w, 1)
    small_gray = cv2.resize(gray, (1000, max(1, int(h * scale))), interpolation=cv2.INTER_AREA)
    sharpness = float(cv2.Laplacian(small_gray, cv2.CV_64F).var())

    # 2. 色彩饱和度占比（真实纸质说明书大多为低饱和度黑白/灰白，自然风景/自拍/彩色广告海报高饱和度像素占比很高）
    sat = hsv[:, :, 1]
    val = hsv[:, :, 2]
    high_sat_ratio = float(np.mean((sat > 90) & (val > 40)))

    # 3. 边缘内容密度（判断纯空白页）
    edges = cv2.Canny(small_gray, 60, 160)
    edge_ratio = float(np.mean(edges > 0))

    clean_text = re.sub(r"\s+", "", ocr_text)
    char_count = len(clean_text)

    flags: list[str] = []
    spam_score = 0.0

    # 空白页判定（同时检查灰度标准差，避免把重度失焦的糊图误判为空白页）
    gray_std = float(np.std(small_gray))
    is_blank = char_count < 6 and edge_ratio < 0.008 and gray_std < 12.0
    if is_blank:
        flags.append("blank-page")
        spam_score += 0.4

    # 严重模糊判定（仅在非空白页时触发）
    is_blurry = sharpness < 45.0 and not is_blank
    if is_blurry:
        flags.append("blurry")
        spam_score += 0.3

    # 垃圾广告关键词命中
    matched_spam = [kw for kw in SPAM_KEYWORDS if kw.lower() in ocr_text.lower()]
    if matched_spam:
        flags.append(f"spam-keywords:{','.join(matched_spam[:3])}")
        spam_score += 0.75

    # 非文档自然照片/表情包/海报判定（封面页豁免彩色）
    domain_hits = sum(1 for kw in MANUAL_DOMAIN_HINTS if kw in ocr_text)
    if page_num > 1 and high_sat_ratio > 0.38 and domain_hits == 0 and char_count < 80:
        flags.append("non-document-photo")
        spam_score += 0.65
    elif high_sat_ratio > 0.55 and domain_hits == 0 and char_count < 30:
        flags.append("non-document-photo")
        spam_score += 0.65

    # 极低 OCR 置信度且无说明书特征词
    confs = [float(it["score"]) for it in ocr_items if it.get("text")]
    avg_conf = sum(confs) / len(confs) if confs else 0.0
    if char_count > 10 and avg_conf < 0.55 and domain_hits == 0:
        flags.append("unreadable-text")
        spam_score += 0.35

    spam_score = round(min(1.0, spam_score), 3)
    is_spam = spam_score >= 0.6

    return {
        "sharpness": round(sharpness, 1),
        "highSatRatio": round(high_sat_ratio, 3),
        "edgeRatio": round(edge_ratio, 4),
        "charCount": char_count,
        "spamScore": spam_score,
        "isSpam": is_spam,
        "isBlank": is_blank,
        "isBlurry": is_blurry,
        "flags": flags,
    }


def classify_page(ocr_text: str, page_num: int, total_pages: int) -> tuple[str, str]:
    """根据 OCR 文本与页码位置自动标注页面类型，返回 (page_type, 中文标签)。"""
    text = ocr_text.strip()
    if page_num == 1 and len(re.sub(r"\s+", "", text)) < 220:
        return "cover", PAGE_TYPE_LABELS["cover"]

    scores: dict[str, int] = {}
    for ptype, _label, keywords, weight in PAGE_TYPE_RULES:
        if ptype == "cover" and page_num > 2:
            continue
        hits = sum(1 for kw in keywords if kw in text)
        if hits > 0:
            scores[ptype] = hits * weight

    # 故障码正则加权（例如 E0/E1/E15/E:18/F3 等在一页内出现 >=3 个）
    code_hits = len(re.findall(r"\b[EF]:?[0-9]{1,2}\b", text))
    if code_hits >= 3:
        scores["fault"] = scores.get("fault", 0) + code_hits * 2

    if not scores:
        if page_num == total_pages and len(re.sub(r"\s+", "", text)) < 180:
            return "warranty", PAGE_TYPE_LABELS["warranty"]
        return "general", PAGE_TYPE_LABELS["general"]

    best_type = max(scores.items(), key=lambda kv: kv[1])[0]
    return best_type, PAGE_TYPE_LABELS[best_type]


def build_auto_toc(pages_meta: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """根据自动标注的 pageType 合成简洁的章节目录 toc[]。"""
    seen_types: set[str] = set()
    toc: list[dict[str, Any]] = []
    priority_order = ("cover", "toc", "specs", "install", "panel", "usage", "maintenance", "fault", "warranty")

    for p in pages_meta:
        ptype = p.get("pageType", "general")
        if ptype in priority_order and ptype not in seen_types:
            seen_types.add(ptype)
            toc.append({"title": PAGE_TYPE_LABELS.get(ptype, ptype), "page": p["page"]})

    return toc


def extract_layout_figures(
    bgr: Any,
    ocr_items: list[dict[str, Any]],
    page_num: int,
    page_type: str,
    out_dir: Path,
    max_figures: int = 2,
) -> list[dict[str, Any]]:
    """
    OCR 引导的开源 CPU 版面自动裁图算法：
    1. 将页面二值化提取所有黑色线条/图形/文字前景；
    2. 擦除「长文本段落」的 OCR 文本框（保留短标签，因为插图周围的指引文字通常很短）；
    3. 通过形态学膨胀聚类相邻图形线条，找到连贯的插图候选区域；
    4. 过滤纯文本块、页眉页脚细条与过小噪点，向外适度扩展以完整包含插图周围的短标注文字；
    5. 输出干净裁剪后的 WebP 示意图到 out_dir。
    """
    import cv2
    import numpy as np
    from PIL import Image

    if page_type not in AUTO_CROP_TARGET_TYPES:
        return []

    h, w = bgr.shape[:2]
    page_area = float(h * w)
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)

    # 提取深色墨迹前景（适配漂白后的白底黑字扫描件）
    fg = cv2.adaptiveThreshold(
        gray, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY_INV, 31, 15
    )

    # 去掉四周边框阴影噪点（外圈 1.5%）
    mx, my = int(w * 0.015), int(h * 0.015)
    fg[:my, :] = 0
    fg[h - my :, :] = 0
    fg[:, :mx] = 0
    fg[:, w - mx :] = 0

    # 构建文本掩模：区分「长段落文字」（擦除）和「短标注文字」（保留供插图吸收）
    long_text_boxes: list[tuple[int, int, int, int]] = []
    short_label_boxes: list[tuple[int, int, int, int]] = []
    all_text_mask = np.zeros((h, w), dtype=np.uint8)

    for item in ocr_items:
        x1, y1, x2, y2 = _box_to_xyxy(item["box"])
        x1, y1 = max(0, x1), max(0, y1)
        x2, y2 = min(w, x2), min(h, y2)
        bw, bh = x2 - x1, y2 - y1
        if bw <= 0 or bh <= 0:
            continue
        cv2.rectangle(all_text_mask, (x1, y1), (x2, y2), 255, -1)

        text_len = len(re.sub(r"\s+", "", item.get("text", "")))
        # 长行文字或正文句子视为纯文字段落，从图形掩模中擦除
        if text_len >= 12 or bw > w * 0.34:
            long_text_boxes.append((x1, y1, x2, y2))
            pad = 4
            cv2.rectangle(fg, (max(0, x1 - pad), max(0, y1 - pad)), (min(w, x2 + pad), min(h, y2 + pad)), 0, -1)
        else:
            short_label_boxes.append((x1, y1, x2, y2))

    # 去除细小孤立噪点，再做形态学闭运算把同一张插图的离散线条聚成整体
    open_k = cv2.getStructuringElement(cv2.MORPH_RECT, (3, 3))
    clean_fg = cv2.morphologyEx(fg, cv2.MORPH_OPEN, open_k)

    # 聚类核大小按图像宽度自适应（约占宽度 3.2%）
    k_size = max(15, int(w * 0.032))
    close_k = cv2.getStructuringElement(cv2.MORPH_RECT, (k_size, k_size))
    clustered = cv2.morphologyEx(clean_fg, cv2.MORPH_CLOSE, close_k)

    num_labels, _labels, stats, _centroids = cv2.connectedComponentsWithStats(clustered, connectivity=8)

    candidates: list[tuple[float, tuple[int, int, int, int]]] = []
    for i in range(1, num_labels):
        x = int(stats[i, cv2.CC_STAT_LEFT])
        y = int(stats[i, cv2.CC_STAT_TOP])
        bw = int(stats[i, cv2.CC_STAT_WIDTH])
        bh = int(stats[i, cv2.CC_STAT_HEIGHT])
        box_area = float(bw * bh)
        area_ratio = box_area / page_area

        # 过滤太小（图标/噪点）或几乎覆盖整页（大表格/整页边框）的区域
        if area_ratio < 0.04 or area_ratio > 0.68:
            continue
        if bw < w * 0.18 or bh < h * 0.09:
            continue
        aspect = bw / max(bh, 1)
        if aspect > 5.5 or aspect < 0.22:
            continue

        # 计算该候选框内「非文字墨迹占比」与「文字覆盖比」，排除纯文字表格
        sub_text = all_text_mask[y : y + bh, x : x + bw]
        sub_fg = clean_fg[y : y + bh, x : x + bw]
        text_coverage = float(np.mean(sub_text > 0))
        ink_density = float(np.mean(sub_fg > 0))

        # 纯文字块往往 text_coverage 很高且擦除长文本后几乎没图形线条
        if text_coverage > 0.42 or ink_density < 0.015:
            continue

        # 适度吸收紧邻该插图的短标注文字（例如面板按键指向文字）
        x1, y1, x2, y2 = x, y, x + bw, y + bh
        expand_x, expand_y = int(w * 0.06), int(h * 0.035)
        for lx1, ly1, lx2, ly2 in short_label_boxes:
            if (
                lx2 >= x1 - expand_x
                and lx1 <= x2 + expand_x
                and ly2 >= y1 - expand_y
                and ly1 <= y2 + expand_y
            ):
                x1 = min(x1, lx1)
                y1 = min(y1, ly1)
                x2 = max(x2, lx2)
                y2 = max(y2, ly2)

        # 留白边距
        pad_x, pad_y = int(w * 0.015), int(h * 0.012)
        x1 = max(0, x1 - pad_x)
        y1 = max(0, y1 - pad_y)
        x2 = min(w, x2 + pad_x)
        y2 = min(h, y2 + pad_y)

        score = area_ratio * (1.0 - text_coverage)
        candidates.append((score, (x1, y1, x2, y2)))

    # 按得分排序并做简单 NMS 去重叠
    candidates.sort(key=lambda item: item[0], reverse=True)
    selected: list[tuple[int, int, int, int]] = []
    for _score, box in candidates:
        x1, y1, x2, y2 = box
        overlaps = False
        for sx1, sy1, sx2, sy2 in selected:
            ix1, iy1 = max(x1, sx1), max(y1, sy1)
            ix2, iy2 = min(x2, sx2), min(y2, sy2)
            if ix2 > ix1 and iy2 > iy1:
                inter = float((ix2 - ix1) * (iy2 - iy1))
                min_area = float(min((x2 - x1) * (y2 - y1), (sx2 - sx1) * (sy2 - sy1)))
                if inter / max(min_area, 1.0) > 0.35:
                    overlaps = True
                    break
        if not overlaps:
            selected.append(box)
        if len(selected) >= max_figures:
            break

    # 保存裁剪后的 WebP
    saved: list[dict[str, Any]] = []
    if selected:
        out_dir.mkdir(parents=True, exist_ok=True)
        for idx, (x1, y1, x2, y2) in enumerate(selected, start=1):
            crop_bgr = bgr[y1:y2, x1:x2]
            rgb = cv2.cvtColor(crop_bgr, cv2.COLOR_BGR2RGB)
            im = Image.fromarray(rgb)
            if im.width > 1200:
                nh = int(im.height * 1200 / im.width)
                im = im.resize((1200, nh), Image.LANCZOS)
            filename = f"auto-p{page_num:03d}-{idx}.webp"
            dst = out_dir / filename
            im.save(dst, format="WEBP", quality=82, method=6)
            saved.append(
                {
                    "file": f"figures/{filename}",
                    "page": page_num,
                    "pageType": page_type,
                    "width": im.width,
                    "height": im.height,
                    "sizeBytes": dst.stat().st_size,
                }
            )
    return saved
