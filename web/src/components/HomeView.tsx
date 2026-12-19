import React, { useMemo, useState } from "react";
import { BookOpen, FileText, Search, Sparkles, Upload, X, AlertCircle } from "lucide-react";
import type { SearchIndex } from "../types";
import { searchManuals } from "../lib/search";

interface HomeViewProps {
  index: SearchIndex;
  onOpenManual: (manualId: string, page?: number) => void;
  onOpenUpload: () => void;
}

const QUICK_TAGS = ["故障代码", "E1", "西门子", "洗碗机", "万家乐", "童锁", "清洁"];

export const HomeView: React.FC<HomeViewProps> = ({ index, onOpenManual, onOpenUpload }) => {
  const [query, setQuery] = useState("");
  const [selectedBrand, setSelectedBrand] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("");

  const availableBrands = useMemo(
    () => Array.from(new Set(index.manuals.map((m) => m.brand))).sort((a, b) => a.localeCompare(b, "zh-CN")),
    [index.manuals]
  );

  const availableCategories = useMemo(
    () => Array.from(new Set(index.manuals.map((m) => m.category))).sort((a, b) => a.localeCompare(b, "zh-CN")),
    [index.manuals]
  );

  const hits = useMemo(
    () => searchManuals(index, query, selectedBrand, selectedCategory),
    [index, query, selectedBrand, selectedCategory]
  );

  return (
    <div className="max-w-5xl mx-auto px-4 pb-16">
      {/* Hero & Search */}
      <section className="pt-8 pb-6 text-center">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-teal-50 text-teal-800 text-xs font-medium ring-1 ring-teal-200/70 mb-3">
          <Sparkles className="w-3.5 h-3.5" />
          免费开源 · 永久零广告 · 共收录 {index.manualCount} 本说明书
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
          家电说明书丢了？一搜即达
        </h1>
        <p className="mt-2 text-sm sm:text-base text-slate-600 max-w-2xl mx-auto">
          支持按品牌、型号、故障代码（如 <code className="bg-slate-200/70 px-1.5 py-0.5 rounded text-xs">E1</code> /{" "}
          <code className="bg-slate-200/70 px-1.5 py-0.5 rounded text-xs">E15</code>）或功能关键词全文检索，直达原页。
        </p>

        {/* Search Input */}
        <div className="mt-5 max-w-2xl mx-auto relative">
          <Search className="w-5 h-5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜型号、品牌、故障代码或关键词，例如：SC73M611、E15、除垢..."
            className="w-full pl-11 pr-10 py-3.5 rounded-2xl bg-white text-slate-900 placeholder:text-slate-400 shadow-sm ring-1 ring-slate-200 focus:ring-2 focus:ring-teal-600 focus:outline-none text-sm sm:text-base"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="清空搜索"
              className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Quick Search Chips */}
        <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
          <span className="text-xs text-slate-400 mr-1">试试搜：</span>
          {QUICK_TAGS.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => setQuery(tag)}
              className="px-2.5 py-1 rounded-full text-xs bg-white text-slate-600 ring-1 ring-slate-200 hover:ring-teal-400 hover:text-teal-700 transition"
            >
              {tag}
            </button>
          ))}
        </div>
      </section>

      {/* Filters */}
      <section className="bg-white rounded-2xl p-3.5 sm:p-4 shadow-sm ring-1 ring-slate-200/80 mb-6 space-y-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <span className="text-xs font-semibold text-slate-500 shrink-0">品牌</span>
          <button
            type="button"
            onClick={() => setSelectedBrand("")}
            className={`px-3 py-1 rounded-full text-xs font-medium shrink-0 transition ${
              !selectedBrand ? "bg-teal-700 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            全部
          </button>
          {availableBrands.map((b) => (
            <button
              key={b}
              type="button"
              onClick={() => setSelectedBrand(selectedBrand === b ? "" : b)}
              className={`px-3 py-1 rounded-full text-xs font-medium shrink-0 transition ${
                selectedBrand === b ? "bg-teal-700 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {b}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <span className="text-xs font-semibold text-slate-500 shrink-0">分类</span>
          <button
            type="button"
            onClick={() => setSelectedCategory("")}
            className={`px-3 py-1 rounded-full text-xs font-medium shrink-0 transition ${
              !selectedCategory ? "bg-slate-800 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            全部
          </button>
          {availableCategories.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setSelectedCategory(selectedCategory === c ? "" : c)}
              className={`px-3 py-1 rounded-full text-xs font-medium shrink-0 transition ${
                selectedCategory === c ? "bg-slate-800 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      </section>

      {/* Results Header */}
      <div className="flex items-center justify-between mb-3 px-1">
        <p className="text-sm text-slate-600">
          共找到 <strong className="text-slate-900">{hits.length}</strong> 本说明书
          {query && <span className="ml-1 text-teal-700">（按相关性与页码命中排序）</span>}
        </p>
        <button
          type="button"
          onClick={onOpenUpload}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 hover:text-teal-900"
        >
          <Upload className="w-3.5 h-3.5" />
          没有找到？顺手上传一本
        </button>
      </div>

      {/* Empty State */}
      {hits.length === 0 ? (
        <div className="bg-white rounded-2xl p-10 text-center ring-1 ring-slate-200">
          <AlertCircle className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="text-slate-700 font-medium">没有找到匹配的说明书</p>
          <p className="text-sm text-slate-500 mt-1">
            可以尝试缩短型号关键词，或者把你手头的说明书拍照贡献给大家。
          </p>
          <button
            type="button"
            onClick={onOpenUpload}
            className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 transition"
          >
            <Upload className="w-4 h-4" />
            去贡献说明书
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {hits.map(({ manual, matchedPages }) => (
            <article
              key={manual.id}
              className="bg-white rounded-2xl p-4 shadow-sm ring-1 ring-slate-200/80 hover:ring-teal-500/70 hover:shadow-md transition flex flex-col justify-between"
            >
              <div className="flex gap-3.5 cursor-pointer" onClick={() => onOpenManual(manual.id)}>
                {/* Cover Thumbnail */}
                <div className="w-20 h-28 rounded-xl overflow-hidden bg-slate-100 ring-1 ring-slate-200/70 shrink-0">
                  {manual.cover ? (
                    <img
                      src={`./data/${manual.cover}`}
                      alt={manual.title}
                      loading="lazy"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-slate-300">
                      <BookOpen className="w-7 h-7" />
                    </div>
                  )}
                </div>

                {/* Info */}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 mb-1">
                    <span className="px-2 py-0.5 rounded-md bg-teal-50 text-teal-800 text-[11px] font-semibold">
                      {manual.brand}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[11px] font-medium">
                      {manual.category}
                    </span>
                    {manual.hasGuide && (
                      <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 text-[11px] font-semibold ring-1 ring-amber-200/70">
                        <Sparkles className="w-3 h-3" />
                        精编速查版
                      </span>
                    )}
                  </div>

                  <h2 className="font-semibold text-slate-900 text-base leading-snug line-clamp-2">
                    {manual.title}
                  </h2>

                  <div className="mt-2 flex flex-wrap gap-1">
                    {manual.models.slice(0, 4).map((m) => (
                      <span
                        key={m}
                        className="px-1.5 py-0.5 rounded bg-slate-50 text-slate-600 font-mono text-[11px] ring-1 ring-slate-200/70"
                      >
                        {m}
                      </span>
                    ))}
                    {manual.models.length > 4 && (
                      <span className="px-1.5 py-0.5 rounded bg-slate-50 text-slate-500 text-[11px]">
                        +{manual.models.length - 4} 型号
                      </span>
                    )}
                  </div>

                  <div className="mt-2 flex items-center gap-3 text-xs text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <FileText className="w-3.5 h-3.5" />
                      {manual.pageCount} 页漂白扫描件
                    </span>
                    {manual.keyPages.length > 0 && (
                      <span className="text-teal-700/90">含 {manual.keyPages.length} 页故障/面板速查</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Direct Page Matches */}
              {matchedPages.length > 0 && (
                <div className="mt-3 pt-3 border-t border-slate-100 space-y-1.5">
                  {matchedPages.map((hit) => (
                    <button
                      key={`${manual.id}-${hit.page}`}
                      type="button"
                      onClick={() => onOpenManual(manual.id, hit.isGuide ? 0 : hit.page)}
                      className="w-full text-left px-2.5 py-1.5 rounded-lg bg-slate-50 hover:bg-teal-50 transition group"
                    >
                      <span className="inline-block text-[11px] font-semibold text-teal-700 mr-1.5">
                        {hit.isGuide ? "✨ 精编速查版" : `第 ${hit.page} 页`}
                      </span>
                      <span className="text-xs text-slate-600 group-hover:text-slate-900 line-clamp-1">
                        {hit.snippet}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
