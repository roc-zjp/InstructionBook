import React, { useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, ArrowUpRight, BookOpen, Search, Upload, X } from "lucide-react";
import type { SearchIndex, SearchScope } from "../types";
import { searchManuals } from "../lib/search";

interface HomeViewProps {
  index: SearchIndex;
  initialQuery?: string;
  searchTrigger?: number;
  onOpenManual: (manualId: string, page?: number, model?: string) => void;
  onOpenUpload: () => void;
}

const SCOPE_OPTIONS: { key: SearchScope; label: string; placeholder: string }[] = [
  { key: "all", label: "全部", placeholder: "输入类别、品牌、型号或错误码，如：洗碗机、Siemens、JSQ30-16R9、E1" },
  { key: "category", label: "类别", placeholder: "搜产品类别（支持别名），如：热水器、洗碗机、油烟机、洗衣机" },
  { key: "brand", label: "品牌", placeholder: "搜品牌名或英文别名，如：西门子、Siemens、万家乐、老板" },
  { key: "model", label: "型号", placeholder: "搜机身铭牌型号，如：JSQ30-16R9、SC73M611TI、37B" },
  { key: "error", label: "错误码", placeholder: "搜屏幕报错代码或现象，如：E1、E15、F01、漏水、点火" },
];

const QUICK_JUMPS: { text: string; tag: string; scope: SearchScope }[] = [
  { text: "洗碗机", tag: "类别", scope: "category" },
  { text: "西门子", tag: "品牌", scope: "brand" },
  { text: "JSQ30-16R9", tag: "型号", scope: "model" },
  { text: "E1", tag: "错误码", scope: "error" },
  { text: "E15", tag: "错误码", scope: "error" },
];

export const HomeView: React.FC<HomeViewProps> = ({
  index,
  initialQuery,
  searchTrigger,
  onOpenManual,
  onOpenUpload,
}) => {
  const [query, setQuery] = useState(initialQuery || "");
  const [scope, setScope] = useState<SearchScope>("all");
  const [searchFocused, setSearchFocused] = useState(false);
  const [selectedBrand, setSelectedBrand] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("");
  const [onlyGuide, setOnlyGuide] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchBoxRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchFocused(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, []);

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

  const featuredManual = useMemo(
    () => index.manuals.find((m) => m.hasGuide) || index.manuals[0],
    [index.manuals]
  );

  const hits = useMemo(() => {
    const raw = searchManuals(index, query, selectedBrand, selectedCategory, scope);
    return onlyGuide ? raw.filter((h) => h.manual.hasGuide) : raw;
  }, [index, query, selectedBrand, selectedCategory, scope, onlyGuide]);

  const activeScopeMeta = SCOPE_OPTIONS.find((s) => s.key === scope) || SCOPE_OPTIONS[0];
  const showInstantPanel = searchFocused && query.trim().length > 0;

  const activeFiltersCount =
    Number(Boolean(selectedBrand)) + Number(Boolean(selectedCategory)) + Number(onlyGuide);

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-10">
      {/* 瑞士纸本开篇跨页（桌面 7:5，移动端紧凑单栏） */}
      <section className="pt-8 sm:pt-12 pb-10 sm:pb-12 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-end border-b border-line">
        {/* 左 7 栏：衬线大标题 + 无框粗下划线搜索行 */}
        <div className="lg:col-span-7 flex flex-col gap-6 sm:gap-8">
          <div className="space-y-4">
            <h1 className="font-serif text-[30px] sm:text-[42px] lg:text-[46px] leading-[1.22] font-bold tracking-tight text-ink">
              把散落的家电说明书，
              <br />
              整理成一座安静的纸本档案。
            </h1>
            <p className="text-[14px] sm:text-[15px] leading-[1.75] text-ink-muted max-w-[54ch]">
              没有广告，不需要登录。将泛黄手册去噪漂白，保留原始页码与精编故障索引，让厨房或阳台突发报错时，翻开就能用。
            </p>
          </div>

          {/* 高辨识度瑞士纸本主搜索栏（象牙白实体框 + 维度切换 + 实时联想面板） */}
          <form
            ref={searchBoxRef}
            className="pt-1 flex flex-col gap-3 relative"
            onSubmit={(e) => {
              e.preventDefault();
              setSearchFocused(false);
              document.getElementById("catalog")?.scrollIntoView({
                behavior: "smooth",
                block: "start",
              });
            }}
          >
            {/* 检索维度微标签栏 */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1 text-[12px]" role="tablist" aria-label="检索维度">
                {SCOPE_OPTIONS.map((opt) => {
                  const active = scope === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setScope(opt.key);
                        searchInputRef.current?.focus();
                      }}
                      className={`px-2.5 py-1 transition-colors ${
                        active
                          ? "bg-ink text-canvas font-medium"
                          : "text-ink-muted hover:text-ink hover:bg-surface-low"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              <span className="hidden sm:inline font-mono text-[11px] text-ink-subtle">
                支持中英文别名与模糊匹配
              </span>
            </div>

            {/* 强视觉焦点实体搜索框 */}
            <div className="relative">
              <div className="flex items-stretch bg-surface border-2 border-ink shadow-[4px_4px_0_0_#161513] focus-within:border-vermilion focus-within:shadow-[4px_4px_0_0_#C83E1B] transition-all">
                <div className="pl-3.5 sm:pl-4 flex items-center text-ink-muted pointer-events-none">
                  <Search className="w-5 h-5" />
                </div>
                <input
                  ref={searchInputRef}
                  id="editorial-search"
                  type="text"
                  value={query}
                  onFocus={() => setSearchFocused(true)}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setSearchFocused(true);
                  }}
                  placeholder={activeScopeMeta.placeholder}
                  autoComplete="off"
                  className="w-full h-14 bg-transparent border-0 px-3 text-[15px] sm:text-[16px] text-ink placeholder:text-ink-subtle focus:outline-none"
                />
                {query ? (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery("");
                      searchInputRef.current?.focus();
                    }}
                    aria-label="清空搜索"
                    className="px-2.5 text-ink-subtle hover:text-ink transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                ) : (
                  <div className="hidden sm:flex items-center pr-3 pointer-events-none">
                    <kbd className="font-mono text-[11px] px-1.5 py-0.5 bg-surface-low border border-line text-ink-muted">
                      ⌘K
                    </kbd>
                  </div>
                )}
                <button
                  type="submit"
                  className="px-5 sm:px-6 bg-ink hover:bg-vermilion text-canvas text-[14px] font-medium shrink-0 transition-colors"
                >
                  检索 →
                </button>
              </div>

              {/* 实时联想结果下拉面板 */}
              {showInstantPanel && (
                <div className="absolute left-0 right-0 top-[calc(100%+8px)] z-40 bg-surface border-2 border-ink shadow-[4px_4px_0_0_#161513] max-h-[360px] overflow-y-auto">
                  <div className="px-3.5 py-2 bg-surface-low border-b border-line flex items-center justify-between text-[11px] font-mono text-ink-muted">
                    <span>
                      即时匹配 · {hits.length} 册（{activeScopeMeta.label}）
                    </span>
                    <button
                      type="button"
                      onClick={() => setSearchFocused(false)}
                      className="hover:text-ink"
                    >
                      收起
                    </button>
                  </div>
                  {hits.length === 0 ? (
                    <div className="px-4 py-6 text-center text-xs text-ink-muted">
                      未找到「{query}」，试试切换为「全部」维度或缩短型号关键词
                    </div>
                  ) : (
                    <div className="divide-y divide-line">
                      {hits.slice(0, 5).map(({ manual, matchedModels, matchTags, matchedPages }) => {
                        const topPage = matchedPages[0];
                        const targetModel = matchedModels[0];
                        return (
                          <button
                            key={manual.id}
                            type="button"
                            onClick={() => {
                              setSearchFocused(false);
                              onOpenManual(
                                manual.id,
                                topPage ? (topPage.isGuide ? 0 : topPage.page) : undefined,
                                targetModel
                              );
                            }}
                            className="w-full text-left px-4 py-3 hover:bg-surface-low transition-colors flex items-start justify-between gap-3 group/item"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5 mb-1">
                                {matchTags.slice(0, 3).map((t) => (
                                  <span
                                    key={t}
                                    className={`font-mono text-[10px] px-1.5 py-0.5 ${
                                      t === "型号" || t === "故障码"
                                        ? "bg-vermilion-tint text-vermilion font-medium"
                                        : "bg-surface-low border border-line text-ink-muted"
                                    }`}
                                  >
                                    {t}
                                  </span>
                                ))}
                                <span className="text-[12px] text-ink-muted">
                                  {manual.brand} · {manual.category}
                                </span>
                                {targetModel && (
                                  <span className="font-mono text-[11px] text-vermilion font-medium tabular-nums">
                                    {targetModel}
                                  </span>
                                )}
                              </div>
                              <p className="font-serif text-[14px] font-bold text-ink group-hover/item:text-vermilion truncate">
                                {manual.title}
                              </p>
                              {topPage && (
                                <p className="text-[11.5px] text-ink-muted line-clamp-1 mt-0.5">
                                  <span className="font-mono text-blueprint mr-1.5">
                                    {topPage.isGuide ? "精编" : `P.${String(topPage.page).padStart(2, "0")}`}
                                  </span>
                                  {topPage.snippet}
                                </p>
                              )}
                            </div>
                            <ArrowUpRight className="w-4 h-4 text-ink-subtle group-hover/item:text-vermilion shrink-0 mt-1" />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 覆盖 4 维度的快捷示例 */}
            <div className="flex flex-wrap items-center gap-2 text-[12px] text-ink-muted pt-1">
              <span>试试搜：</span>
              {QUICK_JUMPS.map((item) => (
                <button
                  key={`${item.scope}-${item.text}`}
                  type="button"
                  onClick={() => {
                    setScope("all");
                    setQuery(item.text);
                    setSearchFocused(true);
                    searchInputRef.current?.focus();
                  }}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 border transition-colors ${
                    query === item.text
                      ? "border-vermilion bg-vermilion-tint text-vermilion font-medium"
                      : "border-line bg-surface/70 text-ink hover:border-ink"
                  }`}
                >
                  <span className="text-[10px] text-ink-subtle">{item.tag}</span>
                  <span className="font-mono tabular-nums">{item.text}</span>
                </button>
              ))}
            </div>
          </form>
        </div>

        {/* 右 5 栏：无框图版标本（桌面展示首本精编手册真实漂白封面） */}
        {featuredManual && (
          <figure
            onClick={() => onOpenManual(featuredManual.id)}
            className="hidden lg:flex lg:col-span-5 flex-col gap-3 pl-8 border-l border-line cursor-pointer group"
          >
            <div className="w-full aspect-[4/3] flex items-center justify-center py-2 overflow-hidden">
              {featuredManual.cover ? (
                <img
                  src={`./data/${featuredManual.cover}`}
                  alt={featuredManual.title}
                  className="max-h-full max-w-full object-contain plate-img group-hover:scale-[1.02] transition-transform"
                />
              ) : (
                <BookOpen className="w-10 h-10 text-ink-subtle" />
              )}
            </div>
            <figcaption className="border-t border-line pt-3 flex items-baseline justify-between gap-4 text-[12px]">
              <span className="text-ink font-medium truncate group-hover:text-vermilion transition-colors">
                图版 01 · {featuredManual.brand} {featuredManual.category}
              </span>
              <span className="font-mono text-ink-muted shrink-0 tabular-nums">
                {featuredManual.models[0] || featuredManual.id} · {featuredManual.pageCount} 页
              </span>
            </figcaption>
          </figure>
        )}
      </section>

      {/* 主目录区：桌面左 3 栏纯文字索引 + 右 9 栏无框册目网格 */}
      <section id="catalog" className="py-10 sm:py-12 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 scroll-mt-20">
        {/* 左 3 栏：纯文字分类目录 + 品牌索引 + 仅看精编 */}
        <aside className="lg:col-span-3 flex flex-col gap-8">
          {/* 器物分类目录 */}
          <div className="flex flex-col gap-4">
            <div className="flex items-baseline justify-between">
              <h2 className="font-serif text-[20px] font-bold text-ink">器物分类目录</h2>
              {selectedCategory && (
                <button
                  type="button"
                  onClick={() => setSelectedCategory("")}
                  className="text-[12px] text-vermilion hover:underline underline-offset-4"
                >
                  全部
                </button>
              )}
            </div>
            <ul className="grid grid-cols-2 lg:grid-cols-1 gap-x-6 divide-y divide-line border-t border-b border-line text-[13.5px]">
              <li className="col-span-2 lg:col-span-1">
                <button
                  type="button"
                  onClick={() => setSelectedCategory("")}
                  className={`w-full py-2.5 flex items-baseline justify-between text-left transition-colors ${
                    !selectedCategory
                      ? "font-medium text-ink"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  <span>00 · 全部器物</span>
                  <span
                    className={`font-mono text-[12px] tabular-nums ${
                      !selectedCategory ? "text-vermilion" : "text-ink-subtle"
                    }`}
                  >
                    {String(index.manualCount).padStart(2, "0")}
                  </span>
                </button>
              </li>
              {categoryStats.map((cat, idx) => {
                const active = selectedCategory === cat.name;
                return (
                  <li key={cat.name}>
                    <button
                      type="button"
                      onClick={() => setSelectedCategory(active ? "" : cat.name)}
                      className={`w-full py-2.5 flex items-baseline justify-between text-left transition-colors ${
                        active ? "font-medium text-ink" : "text-ink-muted hover:text-ink"
                      }`}
                    >
                      <span className="truncate">
                        {String(idx + 1).padStart(2, "0")} · {cat.name}
                      </span>
                      <span
                        className={`font-mono text-[12px] tabular-nums shrink-0 ${
                          active ? "text-vermilion" : "text-ink-subtle"
                        }`}
                      >
                        {String(cat.count).padStart(2, "0")}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* 品牌索引 */}
          <div className="flex flex-col gap-3">
            <div className="flex items-baseline justify-between">
              <h2 className="font-serif text-[16px] font-bold text-ink">品牌索引</h2>
              {selectedBrand && (
                <button
                  type="button"
                  onClick={() => setSelectedBrand("")}
                  className="text-[12px] text-vermilion hover:underline underline-offset-4"
                >
                  清空
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-2 border-t border-b border-line py-3 text-[13px]">
              <button
                type="button"
                onClick={() => setSelectedBrand("")}
                className={`transition-colors ${
                  !selectedBrand
                    ? "text-ink font-medium underline decoration-vermilion underline-offset-4"
                    : "text-ink-muted hover:text-ink"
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
                    className={`transition-colors ${
                      active
                        ? "text-vermilion font-medium underline decoration-vermilion underline-offset-4"
                        : "text-ink-muted hover:text-ink"
                    }`}
                  >
                    {b}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 仅看精编版开关 */}
          <label className="inline-flex items-center gap-2.5 text-[13px] text-ink cursor-pointer select-none">
            <input
              type="checkbox"
              checked={onlyGuide}
              onChange={(e) => setOnlyGuide(e.target.checked)}
              className="accent-vermilion w-3.5 h-3.5"
            />
            <span>仅看已精编手册</span>
          </label>
        </aside>

        {/* 右 9 栏：无框归档册目网格 */}
        <div className="lg:col-span-9 flex flex-col gap-8">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-3">
            <div className="flex items-baseline gap-3">
              <h2 className="font-serif text-[22px] font-bold text-ink">归档册目</h2>
              <span className="font-mono text-[12px] text-ink-muted tabular-nums">
                {String(hits.length).padStart(2, "0")} / {String(index.manualCount).padStart(2, "0")}
              </span>
            </div>
            <span className="text-[12.5px] text-ink-muted">
              {query
                ? `检索「${query}」命中结果`
                : "按精编完整度排序 · 点选型号可直达锁定"}
            </span>
          </div>

          {hits.length === 0 ? (
            <div className="border-t border-b border-line py-14 text-center">
              <AlertCircle className="w-7 h-7 text-ink-subtle mx-auto mb-3" />
              <p className="font-serif text-lg font-bold text-ink">没有找到匹配的说明书档案</p>
              <p className="text-[13.5px] text-ink-muted mt-1.5">
                可以尝试缩短型号关键词，或把你手头的说明书拍照上传归档。
              </p>
              <div className="mt-6 flex items-center justify-center gap-5 text-[13px]">
                {(query || activeFiltersCount > 0) && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery("");
                      setSelectedBrand("");
                      setSelectedCategory("");
                      setOnlyGuide(false);
                    }}
                    className="text-ink-muted hover:text-ink underline underline-offset-4"
                  >
                    重置筛选
                  </button>
                )}
                <button
                  type="button"
                  onClick={onOpenUpload}
                  className="inline-flex items-center gap-1.5 text-vermilion font-medium hover:underline underline-offset-4"
                >
                  <Upload className="w-3.5 h-3.5" />
                  上传新档案 →
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-x-9 gap-y-12">
              {hits.map(({ manual, matchedModels, matchedPages }) => {
                // 搜索命中型号自动置顶并高亮
                const hitSet = new Set(matchedModels);
                const orderedModels =
                  matchedModels.length > 0
                    ? [...matchedModels, ...manual.models.filter((m) => !hitSet.has(m))]
                    : manual.models;
                const defaultModel = matchedModels[0];

                return (
                  <article
                    key={manual.id}
                    className="flex flex-col justify-between gap-4 group"
                  >
                    <div
                      onClick={() => onOpenManual(manual.id, undefined, defaultModel)}
                      className="flex flex-col gap-4 cursor-pointer"
                    >
                      {/* 无框漂白封面图版 */}
                      <div className="aspect-[4/3] border-b border-line pb-4 flex items-center justify-center overflow-hidden">
                        {manual.cover ? (
                          <img
                            src={`./data/${manual.cover}`}
                            alt={manual.title}
                            loading="lazy"
                            className="max-h-full max-w-full object-contain plate-img group-hover:scale-[1.02] transition-transform"
                          />
                        ) : (
                          <BookOpen className="w-8 h-8 text-ink-subtle" />
                        )}
                      </div>

                      {/* 元信息与衬线标题 */}
                      <div className="flex flex-col gap-2">
                        <div className="flex items-baseline justify-between gap-2 text-[11.5px] font-mono text-ink-muted tabular-nums">
                          <span className="truncate">
                            {manual.brand} · {manual.category}
                          </span>
                          {manual.hasGuide ? (
                            <span className="text-vermilion font-medium shrink-0">已精编</span>
                          ) : (
                            <span className="text-blueprint shrink-0">{manual.pageCount}P OCR</span>
                          )}
                        </div>

                        <h3 className="font-serif text-[17px] leading-snug font-bold text-ink group-hover:text-vermilion transition-colors line-clamp-2">
                          {manual.title}
                        </h3>

                        {/* 一书多型号：可点选具体机型直达锁定 */}
                        {orderedModels.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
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
                                  className={`px-1.5 py-0.5 border font-mono text-[10.5px] tabular-nums transition-colors ${
                                    isHit
                                      ? "border-vermilion bg-vermilion-tint text-vermilion font-medium"
                                      : "border-line text-ink-muted hover:border-ink hover:text-ink"
                                  }`}
                                >
                                  {m}
                                </button>
                              );
                            })}
                            {orderedModels.length > 4 && (
                              <span className="px-1.5 py-0.5 border border-line text-ink-subtle font-mono text-[10.5px] tabular-nums">
                                +{orderedModels.length - 4}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* 搜索命中页码直达片段（极简细线） */}
                    {matchedPages.length > 0 && (
                      <div className="border-t border-line pt-2.5 space-y-1.5">
                        {matchedPages.slice(0, 2).map((hit) => (
                          <button
                            key={`${manual.id}-${hit.isGuide ? "g" : hit.page}`}
                            type="button"
                            onClick={() =>
                              onOpenManual(manual.id, hit.isGuide ? 0 : hit.page, defaultModel)
                            }
                            className="w-full text-left flex items-baseline gap-2 group/hit"
                          >
                            <span
                              className={`font-mono text-[10.5px] shrink-0 tabular-nums ${
                                hit.isGuide ? "text-vermilion font-medium" : "text-blueprint"
                              }`}
                            >
                              {hit.isGuide ? "精编" : `P.${String(hit.page).padStart(2, "0")}`}
                            </span>
                            <span className="text-[12px] text-ink-muted group-hover/hit:text-ink line-clamp-1">
                              {hit.snippet}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
