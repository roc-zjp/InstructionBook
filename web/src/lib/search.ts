import type { ManualSummary, SearchDocument, SearchHit, SearchIndex } from "../types";

/** 归一化型号/查询词：去空格、横杠、斜杠、转小写，实现 sc73m611 命中 SC73M611TI */
function compactNorm(s: string): string {
  return s.toLowerCase().replace(/[\s\-_/()（）:：]+/g, "");
}

function buildSnippet(text: string, terms: string[]): string {
  const flat = text
    .replace(/[#*`>|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const lower = flat.toLowerCase();
  let bestPos = -1;
  for (const t of terms) {
    const idx = lower.indexOf(t);
    if (idx !== -1 && (bestPos === -1 || idx < bestPos)) {
      bestPos = idx;
    }
  }
  if (bestPos === -1) return flat.slice(0, 90) + (flat.length > 90 ? "…" : "");
  const start = Math.max(0, bestPos - 24);
  const end = Math.min(flat.length, bestPos + 76);
  return (start > 0 ? "…" : "") + flat.slice(start, end) + (end < flat.length ? "…" : "");
}

export function searchManuals(
  index: SearchIndex,
  rawQuery: string,
  brandFilter: string,
  categoryFilter: string
): SearchHit[] {
  const q = rawQuery.trim();
  const terms = q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  const compactQ = compactNorm(q);

  const manualMap = new Map<string, ManualSummary>();
  for (const m of index.manuals) {
    if (brandFilter && m.brand !== brandFilter) continue;
    if (categoryFilter && m.category !== categoryFilter) continue;
    manualMap.set(m.id, m);
  }

  if (!q) {
    return Array.from(manualMap.values())
      .sort((a, b) => Number(b.hasGuide) - Number(a.hasGuide) || a.brand.localeCompare(b.brand, "zh-CN"))
      .map((manual) => ({ manual, score: 1, matchedModels: [], matchedPages: [] }));
  }

  const scores = new Map<string, number>();
  const modelMatches = new Map<string, string[]>();
  const pageMatches = new Map<string, { page: number; isGuide: boolean; snippet: string; score: number }[]>();

  // 1. 元数据高权重匹配（品牌、分类、标题、型号模糊匹配）
  for (const m of manualMap.values()) {
    let s = 0;
    const hay = `${m.brand} ${m.category} ${m.title} ${m.models.join(" ")}`.toLowerCase();
    const hayCompact = compactNorm(hay);
    const hitModels: string[] = [];

    if (compactQ && hayCompact.includes(compactQ)) s += 50;
    for (const model of m.models) {
      const normModel = compactNorm(model);
      const isDirect = Boolean(compactQ) && normModel.includes(compactQ);
      const isTermHit =
        !isDirect &&
        terms.some((t) => {
          const nt = compactNorm(t);
          return nt.length >= 2 && normModel.includes(nt);
        });
      if (isDirect) {
        s += 80;
        hitModels.push(model);
      } else if (isTermHit) {
        s += 40;
        hitModels.push(model);
      }
    }
    if (hitModels.length > 0) modelMatches.set(m.id, hitModels);

    for (const t of terms) {
      if (m.brand.toLowerCase().includes(t)) s += 30;
      if (m.category.toLowerCase().includes(t)) s += 25;
      if (m.title.toLowerCase().includes(t)) s += 25;
      if (hayCompact.includes(compactNorm(t))) s += 18;
    }
    if (s > 0) scores.set(m.id, s);
  }

  // 2. 全文检索（guide.md + 逐页 RapidOCR 文本）
  const docs: SearchDocument[] = index.documents || [];
  for (const doc of docs) {
    if (!manualMap.has(doc.manualId)) continue;
    const lowerText = doc.text.toLowerCase();
    let docScore = 0;
    let matchedTerms = 0;

    for (const t of terms) {
      if (lowerText.includes(t)) {
        matchedTerms++;
        docScore += doc.isGuide ? 20 : 12;
      } else if (t.length >= 2 && compactNorm(lowerText).includes(compactNorm(t))) {
        matchedTerms++;
        docScore += doc.isGuide ? 14 : 8;
      }
    }

    if (matchedTerms > 0) {
      if (matchedTerms === terms.length) docScore += 15;
      scores.set(doc.manualId, (scores.get(doc.manualId) || 0) + docScore);

      const list = pageMatches.get(doc.manualId) || [];
      list.push({
        page: doc.page,
        isGuide: doc.isGuide,
        snippet: buildSnippet(doc.text, terms),
        score: docScore,
      });
      pageMatches.set(doc.manualId, list);
    }
  }

  const hits: SearchHit[] = [];
  for (const [id, score] of scores.entries()) {
    const manual = manualMap.get(id);
    if (!manual) continue;
    const pages = (pageMatches.get(id) || [])
      .sort((a, b) => Number(b.isGuide) - Number(a.isGuide) || b.score - a.score || a.page - b.page)
      .slice(0, 3)
      .map(({ page, isGuide, snippet }) => ({ page, isGuide, snippet }));
    hits.push({
      manual,
      score,
      matchedModels: modelMatches.get(id) || [],
      matchedPages: pages,
    });
  }

  return hits.sort((a, b) => b.score - a.score);
}

export function parseOcrPages(markdown: string): Record<number, string> {
  const map: Record<number, string> = {};
  const regex = /<!--\s*page:\s*(\d+)[^>]*-->\s*\n([\s\S]*?)(?=\n<!--\s*page:|$)/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(markdown)) !== null) {
    const pageNum = parseInt(m[1], 10);
    const body = m[2].trim();
    map[pageNum] = body === "(本页无识别文字)" ? "" : body;
  }
  return map;
}
