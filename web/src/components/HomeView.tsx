import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  FileText,
  Search,
  Sparkles,
  Terminal,
  Upload,
  X,
} from "lucide-react";
import type { SearchIndex } from "../types";
import { searchManuals } from "../lib/search";

interface HomeViewProps {
  index: SearchIndex;
  initialQuery?: string;
  searchTrigger?: number;
  onOpenManual: (manualId: string, page?: number, model?: string) => void;
  onOpenUpload: () => void;
}

const QUICK_JUMPS = ["E1", "E15", "SC73M611TI"];
const TERMINAL_CODES = ["E0", "E1", "E2", "E3", "E4", "E15"];

export const HomeView: React.FC<HomeViewProps> = ({
  index,
  initialQuery,
  searchTrigger,
  onOpenManual,
  onOpenUpload,
}) => {
  const [query, setQuery] = useState(initialQuery || "");
  const [selectedBrand, setSelectedBrand] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("");
  const [onlyGuide, setOnlyGuide] = useState(false);
  const [terminalCode, setTerminalCode] = useState("E1");
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (initialQuery !== undefined) setQuery(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    if (searchTrigger && searchTrigger > 0) {
      searchInputRef.current?.focus();
      searchInputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [searchTrigger]);

  const availableBrands = useMemo(
    () =>
      Array.from(new Set(index.manuals.map((m) => m.brand))).sort((a, b) =>
        a.localeCompare(b, "zh-CN")
      ),
    [index.manuals]
  );

  const categoryStats = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of index.manuals) {
      map.set(m.category, (map.get(m.category) || 0) + 1);
    }
    return Array.from(map.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "zh-CN"));
  }, [index.manuals]);

  const guideManuals = useMemo(() => index.manuals.filter((m) => m.hasGuide), [index.manuals]);

  const hits = useMemo(() => {
    const raw = searchManuals(index, query, selectedBrand, selectedCategory);
    return onlyGuide ? raw.filter((h) => h.manual.hasGuide) : raw;
  }, [index, query, selectedBrand, selectedCategory, onlyGuide]);

  // 实时故障码终端：严格基于真实 search-index.json OCR & guide.md 检索
  const terminalHits = useMemo(
    () => searchManuals(index, terminalCode.trim(), "", "").slice(0, 2),
    [index, terminalCode]
  );

  const activeFiltersCount =
    Number(Boolean(selectedBrand)) + Number(Boolean(selectedCategory)) + Number(onlyGuide);

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
      {/* 非对称杂志感 Hero（桌面 7:5，移动端紧凑单栏） */}
      <section className="pt-6 sm:pt-10 pb-8 lg:pb-12 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch border-b border-line">
        {/* 左栏：巨幅编辑感标题 + 一体式命令搜索 */}
        <div className="lg:col-span-7 flex flex-col justify-between gap-6">
          <div>
            <div className="inline-flex items-center gap-2 font-mono text-[11px] tracking-[0.08em] uppercase text-ink-muted mb-4 tabular-nums">
              <span className="w-1.5 h-1.5 rounded-full bg-vermilion" />
              <span>ARCHIVED · {String(index.manualCount).padStart(2, "0")} FOLIOS</span>
              <span className="text-line-strong">/</span>
              <span>ZERO ADS</span>
              <span className="hidden sm:inline text-line-strong">/</span>
              <span className="hidden sm:inline">OPEN SOURCE</span>
            </div>

            <h1 className="font-display font-bold tracking-[-0.03em] text-ink text-[30px] leading-[1.15] sm:text-[44px] lg:text-[50px] lg:leading-[1.12]">
              器物说明书
              <br />
              <span className="text-ink-muted font-medium">永不遗失的家庭档案</span>
            </h1>

            <p className="mt-3.5 text-sm sm:text-[15px] text-ink-muted max-w-xl leading-relaxed">
              按品牌、型号、故障代码或功能关键词全文检索，直达精编速查版或漂白扫描原页。
            </p>
          </div>

          <div className="space-y-3">
            {/* 一体式命令搜索栏 */}
            <div className="relative flex items-center bg-surface border border-line-strong focus-within:border-ink transition">
              <Search className="w-4 h-4 text-ink-muted ml-4 shrink-0 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜型号、品牌、故障码或关键词，如：SC73M611、E15、除垢..."
                className="w-full h-14 px-3 bg-transparent text-ink placeholder:text-ink-subtle text-sm sm:text-[15px] focus:outline-none"
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="清空搜索"
                  className="p-2 mr-1.5 text-ink-muted hover:text-ink transition"
                >
                  <X className="w-4 h-4" />
                </button>
              ) : (
                <span className="hidden sm:inline-flex font-mono text-[10px] text-ink-muted bg-surface-low border border-line px-1.5 py-0.5 mr-3">
                  ⌘K
                </span>
              )}
              <button
                type="button"
                onClick={() => {
                  const el = document.getElementById("archive-grid");
                  el?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
                className="h-14 px-5 bg-ink text-white hover:bg-vermilion text-xs sm:text-sm font-medium shrink-0 transition"
              >
                检索
              </button>
            </div>

            {/* 精简等宽直达标签 */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-mono text-[10px] uppercase tracking-wider text-ink-subtle mr-1">
                QUICK
              </span>
              {QUICK_JUMPS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => {
                    setQuery(tag);
                    document.getElementById("archive-grid")?.scrollIntoView({
                      behavior: "smooth",
                      block: "start",
                    });
                  }}
                  className={`font-mono text-[11px] px-2 py-1 border transition tabular-nums ${
                    query === tag
                      ? "bg-vermilion text-white border-vermilion"
                      : "bg-surface text-ink border-line hover:border-ink"
                  }`}
                >
                  {tag}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 右栏：深炭黑「实时故障码速查终端」（桌面显示，移动端折叠为紧凑双磁贴） */}
        <div className="hidden lg:flex lg:col-span-5 bg-terminal text-white border border-terminal-border p-5 flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-terminal-border">
              <div className="flex items-center gap-2 font-mono text-[10px] tracking-[0.08em] uppercase text-terminal-muted">
                <Terminal className="w-3.5 h-3.5 text-vermilion-bright" />
                <span>FULL-TEXT TERMINAL · OCR &amp; GUIDE.MD</span>
              </div>
              <span className="w-2 h-2 rounded-full bg-vermilion-bright" />
            </div>

            <div className="mt-4 flex items-center gap-2">
              <input
                type="text"
                value={terminalCode}
                onChange={(e) => setTerminalCode(e.target.value)}
                placeholder="输入故障码如 E1"
                className="flex-1 h-11 px-3 bg-terminal-surface border border-terminal-border font-mono text-lg font-bold text-white placeholder:text-terminal-muted focus:border-vermilion-bright focus:outline-none tabular-nums"
              />
              <button
                type="button"
                onClick={() => {
                  setQuery(terminalCode);
                  document.getElementById("archive-grid")?.scrollIntoView({
                    behavior: "smooth",
                    block: "start",
                  });
                }}
                className="h-11 px-4 bg-vermilion hover:bg-vermilion-ink text-white text-xs font-medium transition shrink-0"
              >
                全库筛选
              </button>
            </div>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {TERMINAL_CODES.map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setTerminalCode(code)}
                  className={`font-mono text-[11px] px-2.5 py-1 border tabular-nums transition ${
                    terminalCode.toUpperCase() === code
                      ? "bg-vermilion text-white border-vermilion"
                      : "bg-terminal-surface text-terminal-muted border-terminal-border hover:text-white hover:border-terminal-muted"
                  }`}
                >
                  {code}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-5 space-y-2.5">
            {terminalHits.length === 0 ? (
              <div className="p-3 bg-terminal-surface border border-terminal-border text-xs text-terminal-muted font-mono">
                当前索引中未命中「{terminalCode || "空"}」，请尝试 E1 / E3 / E4。
              </div>
            ) : (
              terminalHits.map(({ manual, matchedPages }) => {
                const topPage = matchedPages[0];
                return (
                  <button
                    key={manual.id}
                    type="button"
                    onClick={() =>
                      onOpenManual(manual.id, topPage ? (topPage.isGuide ? 0 : topPage.page) : 1)
                    }
                    className="w-full text-left p-3 bg-terminal-surface border border-terminal-border hover:border-vermilion-bright transition group"
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-xs font-medium text-white truncate">
                        {manual.brand} · {manual.category}
                      </span>
                      <span className="font-mono text-[10px] text-vermilion-bright shrink-0 flex items-center gap-0.5 tabular-nums">
                        {topPage
                          ? topPage.isGuide
                            ? "GUIDE.MD"
                            : `P.${String(topPage.page).padStart(2, "0")}`
                          : "OPEN"}
                        <ArrowUpRight className="w-3 h-3" />
                      </span>
                    </div>
                    <p className="text-[11px] text-terminal-muted line-clamp-2 leading-relaxed">
                      {topPage?.snippet || manual.title}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* 移动端双并排快捷磁贴（掌上器物库高频入口） */}
        <div className="grid grid-cols-2 gap-3 lg:hidden">
          <button
            type="button"
            onClick={() => {
              setQuery("E1");
              document.getElementById("archive-grid")?.scrollIntoView({
                behavior: "smooth",
                block: "start",
              });
            }}
            className="bg-terminal text-white p-4 text-left border border-terminal-border flex flex-col justify-between min-h-[104px]"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] text-vermilion-bright uppercase">ERR</span>
              <ArrowUpRight className="w-3.5 h-3.5 text-terminal-muted" />
            </div>
            <div>
              <p className="text-sm font-semibold">查故障代码</p>
              <p className="font-mono text-[10px] text-terminal-muted mt-0.5">E0 / E1 / E15...</p>
            </div>
          </button>

          <button
            type="button"
            onClick={onOpenUpload}
            className="bg-surface text-ink p-4 text-left border border-line flex flex-col justify-between min-h-[104px]"
          >
            <div className="flex items-center justify-between">
              <Upload className="w-4 h-4 text-vermilion" />
              <ArrowUpRight className="w-3.5 h-3.5 text-ink-subtle" />
            </div>
            <div>
              <p className="text-sm font-semibold">贡献新档案</p>
              <p className="text-[11px] text-ink-muted mt-0.5">本地压 WebP 免登录</p>
            </div>
          </button>
        </div>
      </section>

      {/* 移动端：精编手册横滑画廊 */}
      {guideManuals.length > 0 && (
        <section className="py-6 border-b border-line md:hidden">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-xs font-mono uppercase tracking-wider text-ink-muted flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 bg-vermilion rounded-full" />
              精选精编手册
            </h2>
            <span className="font-mono text-[10px] text-ink-subtle">
              {guideManuals.length} FOLIO
            </span>
          </div>
          <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1">
            {guideManuals.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onOpenManual(m.id)}
                className="shrink-0 w-[260px] bg-surface border border-line p-3 text-left flex gap-3"
              >
                <div className="w-14 h-[74px] bg-surface-low border border-line shrink-0 overflow-hidden">
                  {m.cover ? (
                    <img
                      src={`./data/${m.cover}`}
                      alt={m.title}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-ink-subtle">
                      <BookOpen className="w-5 h-5" />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex flex-col justify-between">
                  <div>
                    <span className="inline-flex items-center gap-1 font-mono text-[10px] text-vermilion-ink bg-vermilion-tint px-1.5 py-0.5">
                      <Sparkles className="w-2.5 h-2.5" />
                      精编核验
                    </span>
                    <p className="text-xs font-semibold text-ink line-clamp-2 mt-1 leading-snug">
                      {m.title}
                    </p>
                  </div>
                  <span className="font-mono text-[10px] text-ink-muted tabular-nums">
                    {m.brand} · {m.pageCount}P
                  </span>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* 器物品类编号索引条 */}
      <section className="py-6 border-b border-line">
        <div className="flex items-center justify-between mb-3">
          <span className="font-mono text-[10px] tracking-[0.08em] uppercase text-ink-muted">
            CATEGORY INDEX · 按品类筛选
          </span>
          {selectedCategory && (
            <button
              type="button"
              onClick={() => setSelectedCategory("")}
              className="text-xs text-vermilion hover:underline"
            >
              清除品类
            </button>
          )}
        </div>
        <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
          <button
            type="button"
            onClick={() => setSelectedCategory("")}
            className={`shrink-0 px-3 py-2 border text-xs transition flex items-center gap-2 ${
              !selectedCategory
                ? "bg-ink text-white border-ink"
                : "bg-surface text-ink border-line hover:border-ink"
            }`}
          >
            <span className="font-mono text-[10px] opacity-70">00</span>
            <span>全部品类</span>
            <span className="font-mono text-[10px] opacity-70 tabular-nums">
              {index.manualCount}
            </span>
          </button>
          {categoryStats.map((cat, idx) => {
            const active = selectedCategory === cat.name;
            return (
              <button
                key={cat.name}
                type="button"
                onClick={() => setSelectedCategory(active ? "" : cat.name)}
                className={`shrink-0 px-3 py-2 border text-xs transition flex items-center gap-2 ${
                  active
                    ? "bg-ink text-white border-ink"
                    : "bg-surface text-ink border-line hover:border-ink"
                }`}
              >
                <span className="font-mono text-[10px] opacity-60 tabular-nums">
                  {String(idx + 1).padStart(2, "0")}
                </span>
                <span>{cat.name}</span>
                <span className="font-mono text-[10px] opacity-60 tabular-nums">{cat.count}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 品牌过滤与档案架 */}
      <section id="archive-grid" className="py-8 scroll-mt-16">
        {/* 筛选控制栏 */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar max-w-full pb-1">
            <span className="font-mono text-[10px] uppercase tracking-wider text-ink-muted shrink-0 mr-1">
              BRAND
            </span>
            <button
              type="button"
              onClick={() => setSelectedBrand("")}
              className={`shrink-0 px-2.5 py-1 text-xs border transition ${
                !selectedBrand
                  ? "bg-ink text-white border-ink"
                  : "bg-surface text-ink-muted border-line hover:text-ink hover:border-line-strong"
              }`}
            >
              全部
            </button>
            {availableBrands.map((b) => {
              const active = selectedBrand === b;
              return (
                <button
                  key={b}
                  type="button"
                  onClick={() => setSelectedBrand(active ? "" : b)}
                  className={`shrink-0 px-2.5 py-1 text-xs border transition ${
                    active
                      ? "bg-ink text-white border-ink"
                      : "bg-surface text-ink-muted border-line hover:text-ink hover:border-line-strong"
                  }`}
                >
                  {b}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3 text-xs shrink-0">
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none text-ink">
              <input
                type="checkbox"
                checked={onlyGuide}
                onChange={(e) => setOnlyGuide(e.target.checked)}
                className="accent-vermilion w-3.5 h-3.5"
              />
              <span>仅看精编版</span>
            </label>
            <span className="font-mono text-ink-muted tabular-nums">
              {hits.length} / {index.manualCount}
            </span>
          </div>
        </div>

        {/* 空态 */}
        {hits.length === 0 ? (
          <div className="bg-surface border border-line p-12 text-center">
            <AlertCircle className="w-8 h-8 text-ink-subtle mx-auto mb-3" />
            <p className="text-ink font-semibold">没有找到匹配的说明书档案</p>
            <p className="text-sm text-ink-muted mt-1">
              试试缩短型号关键词、清空筛选条件，或顺手拍照贡献这本说明书。
            </p>
            <div className="mt-5 flex items-center justify-center gap-3">
              {(query || activeFiltersCount > 0) && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setSelectedBrand("");
                    setSelectedCategory("");
                    setOnlyGuide(false);
                  }}
                  className="px-4 py-2 border border-line bg-surface hover:border-ink text-xs font-medium transition"
                >
                  重置筛选
                </button>
              )}
              <button
                type="button"
                onClick={onOpenUpload}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-vermilion hover:bg-vermilion-ink text-white text-xs font-medium transition"
              >
                <Upload className="w-3.5 h-3.5" />
                去贡献档案
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {hits.map(({ manual, matchedModels, matchedPages }, idx) => {
              // 搜索命中型号置顶展示，避免被 "+N" 隐藏
              const hitSet = new Set(matchedModels);
              const orderedModels =
                matchedModels.length > 0
                  ? [...matchedModels, ...manual.models.filter((m) => !hitSet.has(m))]
                  : manual.models;
              const defaultModel = matchedModels[0];

              return (
                <article
                  key={manual.id}
                  className="bg-surface border border-line hover:border-ink transition flex flex-col justify-between group"
                >
                  {/* 卡片顶部精密编号栏 */}
                  <div className="px-4 py-2 border-b border-line bg-surface-low flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-mono text-[10px] tracking-wider text-ink-muted tabular-nums">
                      <span className="text-ink font-semibold">
                        NO.{String(idx + 1).padStart(2, "0")}
                      </span>
                      <span className="text-line-strong">/</span>
                      <span>{manual.brand}</span>
                      <span className="text-line-strong">/</span>
                      <span>{manual.category}</span>
                    </div>
                    {manual.hasGuide ? (
                      <span className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold text-vermilion-ink">
                        <span className="w-1.5 h-1.5 rounded-full bg-vermilion" />
                        精编
                      </span>
                    ) : (
                      <span className="font-mono text-[10px] text-blueprint">OCR</span>
                    )}
                  </div>

                  {/* 主体：封面 + 元信息 */}
                  <div
                    className="p-4 flex gap-3.5 cursor-pointer flex-1"
                    onClick={() => onOpenManual(manual.id, undefined, defaultModel)}
                  >
                    <div className="relative w-[78px] h-[106px] bg-surface-low border border-line shrink-0 overflow-hidden">
                      {manual.cover ? (
                        <img
                          src={`./data/${manual.cover}`}
                          alt={manual.title}
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-ink-subtle">
                          <BookOpen className="w-6 h-6" />
                        </div>
                      )}
                      <span className="absolute bottom-0 right-0 bg-ink/90 text-white font-mono text-[9px] px-1.5 py-0.5 tabular-nums">
                        {manual.pageCount}P
                      </span>
                    </div>

                    <div className="min-w-0 flex-1 flex flex-col justify-between">
                      <div>
                        <h2 className="text-[15px] font-semibold text-ink leading-snug line-clamp-2 group-hover:text-vermilion-ink transition">
                          {manual.title}
                        </h2>

                        <div className="mt-2 flex flex-wrap gap-1">
                          {orderedModels.slice(0, 4).map((m) => {
                            const isHit = hitSet.has(m);
                            return (
                              <button
                                key={m}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenManual(manual.id, undefined, m);
                                }}
                                title={`以机型 ${m} 打开说明书`}
                                className={`px-1.5 py-0.5 border font-mono text-[10px] tabular-nums transition ${
                                  isHit
                                    ? "bg-vermilion-tint border-vermilion/50 text-vermilion-ink font-semibold"
                                    : "bg-surface-low border-line text-ink hover:border-ink"
                                }`}
                              >
                                {m}
                              </button>
                            );
                          })}
                          {orderedModels.length > 4 && (
                            <span className="px-1.5 py-0.5 bg-surface-low border border-line text-ink-muted font-mono text-[10px] tabular-nums">
                              +{orderedModels.length - 4}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="mt-3 flex items-center justify-between text-[11px] text-ink-muted">
                        <span className="inline-flex items-center gap-1">
                          <FileText className="w-3 h-3" />
                          {manual.keyPages.length > 0
                            ? `含 ${manual.keyPages.length} 页故障/面板`
                            : `${manual.pageCount} 页漂白扫描件`}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-ink-subtle group-hover:text-vermilion group-hover:translate-x-0.5 transition" />
                      </div>
                    </div>
                  </div>

                  {/* 搜索命中页码直达片段 */}
                  {matchedPages.length > 0 && (
                    <div className="border-t border-line bg-surface-low/60 divide-y divide-line/80">
                      {matchedPages.map((hit) => (
                        <button
                          key={`${manual.id}-${hit.isGuide ? "g" : hit.page}`}
                          type="button"
                          onClick={() =>
                            onOpenManual(manual.id, hit.isGuide ? 0 : hit.page, defaultModel)
                          }
                          className="w-full text-left px-4 py-2 hover:bg-vermilion-tint/50 transition flex items-start gap-2"
                        >
                          <span
                            className={`font-mono text-[10px] font-semibold px-1.5 py-0.5 shrink-0 tabular-nums mt-0.5 ${
                              hit.isGuide
                                ? "bg-vermilion-tint text-vermilion-ink border border-vermilion/25"
                                : "bg-blueprint-tint text-blueprint border border-blueprint/20"
                            }`}
                          >
                            {hit.isGuide ? "精编" : `P.${String(hit.page).padStart(2, "0")}`}
                          </span>
                          <span className="text-xs text-ink-muted line-clamp-1">{hit.snippet}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* 底部开源价值三栏（克制数字 + 明确承诺） */}
      <section className="py-10 border-t border-line grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="border-l-2 border-vermilion pl-4">
          <p className="font-mono text-2xl font-bold text-ink tabular-nums">$0 / mo</p>
          <p className="text-sm font-semibold text-ink mt-1">永久免费开源</p>
          <p className="text-xs text-ink-muted mt-1 leading-relaxed">
            纯静态 PWA 托管，零广告零商业化；一键打包上下文跳转免费 AI 问答。
          </p>
        </div>
        <div className="border-l-2 border-blueprint pl-4">
          <p className="font-mono text-2xl font-bold text-ink tabular-nums">
            {index.manualCount} 册
          </p>
          <p className="text-sm font-semibold text-ink mt-1">精编 + 漂白双模式</p>
          <p className="text-xs text-ink-muted mt-1 leading-relaxed">
            手机竖屏可读全章精编表，同时保留高清去灰底扫描件随时核对原图。
          </p>
        </div>
        <div className="border-l-2 border-ink pl-4">
          <p className="font-mono text-2xl font-bold text-ink tabular-nums">WebP</p>
          <p className="text-sm font-semibold text-ink mt-1">隐私脱敏与贴纸直达</p>
          <p className="text-xs text-ink-muted mt-1 leading-relaxed">
            上传前本地压缩剥离 EXIF 定位隐私，每本支持生成二维码贴纸贴在电器背面。
          </p>
        </div>
      </section>
    </div>
  );
};
