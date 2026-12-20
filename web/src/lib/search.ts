import type {
  ManualSummary,
  SearchDocument,
  SearchHit,
  SearchIndex,
  SearchScope,
  TaxonomyEntry,
} from "../types";

/** 归一化型号/查询词：去空格、横杠、斜杠、转小写，实现 sc73m611 命中 SC73M611TI */
function compactNorm(s: string): string {
  return s.toLowerCase().replace(/[\s\-_/()（）:：]+/g, "");
}

/** 构造词条别名索引（名称 -> 归一化后的名称与别名集合） */
function buildAliasMap(entries: TaxonomyEntry[] | undefined): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const entry of entries || []) {
    const terms = [entry.name, ...(entry.aliases || [])]
      .map((s) => s.toLowerCase().trim())
      .filter(Boolean);
    map.set(entry.name, terms);
  }
  return map;
}

function matchesTaxonomy(name: string, queryTerm: string, aliasMap: Map<string, string[]>): boolean {
  const qLower = queryTerm.toLowerCase();
  const qCompact = compactNorm(queryTerm);
  if (name.toLowerCase().includes(qLower)) return true;
  const aliases = aliasMap.get(name) || [];
  return aliases.some(
    (a) => a.includes(qLower) || (qCompact.length >= 2 && compactNorm(a).includes(qCompact))
  );
}

/** 判断查询词是否像故障/错误码（如 E1, E15, F01, H6, 故障） */
function looksLikeErrorCode(q: string): boolean {
  return /^(?:[a-z]{1,2}\d{1,3}|err[-_]?\w+|故障|报错|错误)/i.test(q.trim());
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
  categoryFilter: string,
  scope: SearchScope = "all"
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
      .map((manual) => ({ manual, score: 1, matchedModels: [], matchTags: [], matchedPages: [] }));
  }

  const brandAliases = buildAliasMap(index.taxonomy?.brands);
  const categoryAliases = buildAliasMap(index.taxonomy?.categories);

  const scores = new Map<string, number>();
  const modelMatches = new Map<string, string[]>();
  const tagMatches = new Map<string, Set<string>>();
  const pageMatches = new Map<
    string,
    { page: number; isGuide: boolean; snippet: string; score: number }[]
  >();

  const addTag = (id: string, tag: string) => {
    const set = tagMatches.get(id) || new Set<string>();
    set.add(tag);
    tagMatches.set(id, set);
  };

  // 1. 元数据高权重匹配（品牌含别名、类别含别名、标题、型号模糊匹配）
  for (const m of manualMap.values()) {
    let s = 0;
    const hitModels: string[] = [];

    // 型号匹配
    if (scope === "all" || scope === "model") {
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
          s += 90;
          hitModels.push(model);
          addTag(m.id, "型号");
        } else if (isTermHit) {
          s += 45;
          hitModels.push(model);
          addTag(m.id, "型号");
        }
      }
      if (hitModels.length > 0) modelMatches.set(m.id, hitModels);
    }

    // 品牌匹配（含中英文别名，如 Siemens -> 西门子、Macro -> 万家乐）
    if (scope === "all" || scope === "brand") {
      if (matchesTaxonomy(m.brand, q, brandAliases) || terms.some((t) => matchesTaxonomy(m.brand, t, brandAliases))) {
        s += 70;
        addTag(m.id, "品牌");
      }
    }

    // 类别匹配（含同义词别名，如 洗衣机 -> 洗衣干衣机、油烟机 -> 吸油烟机）
    if (scope === "all" || scope === "category") {
      if (
        matchesTaxonomy(m.category, q, categoryAliases) ||
        terms.some((t) => matchesTaxonomy(m.category, t, categoryAliases))
      ) {
        s += 65;
        addTag(m.id, "类别");
      }
    }

    // 标题综合匹配（仅全部模式）
    if (scope === "all") {
      const hay = `${m.brand} ${m.category} ${m.title} ${m.models.join(" ")}`.toLowerCase();
      const hayCompact = compactNorm(hay);
      if (compactQ && hayCompact.includes(compactQ)) s += 40;
      for (const t of terms) {
        if (m.title.toLowerCase().includes(t)) s += 25;
      }
    }

    if (s > 0) scores.set(m.id, s);
  }

  // 2. 全文检索（guide.md + 逐页 RapidOCR 文本，支持错误码与功能关键词）
  if (scope === "all" || scope === "error") {
    const docs: SearchDocument[] = index.documents || [];
    const isErrQuery = scope === "error" || looksLikeErrorCode(q);
    for (const doc of docs) {
      if (!manualMap.has(doc.manualId)) continue;
      const lowerText = doc.text.toLowerCase();
      let docScore = 0;
      let matchedTerms = 0;

      for (const t of terms) {
        if (lowerText.includes(t)) {
          matchedTerms++;
          docScore += doc.isGuide ? 22 : 14;
        } else if (t.length >= 2 && compactNorm(lowerText).includes(compactNorm(t))) {
          matchedTerms++;
          docScore += doc.isGuide ? 15 : 9;
        }
      }

      if (matchedTerms > 0) {
        if (matchedTerms === terms.length) docScore += 15;
        // 若查询像故障码且本页包含「故障/代码/报错/排查」字样，显著加权
        if (isErrQuery && /(故障|代码|报错|错误|排查|处理)/.test(doc.text)) {
          docScore += 25;
          addTag(doc.manualId, "故障码");
        } else if (scope === "error") {
          addTag(doc.manualId, "故障码");
        } else {
          addTag(doc.manualId, "正文");
        }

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
      matchTags: Array.from(tagMatches.get(id) || []),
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
