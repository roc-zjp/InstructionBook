import React, { useEffect, useState } from "react";
import { Github, Home, Search, Upload } from "lucide-react";
import type { SearchIndex } from "./types";
import { HomeView } from "./components/HomeView";
import { ManualReader } from "./components/ManualReader";
import { UploadView } from "./components/UploadView";

type Route =
  | { name: "home"; focusSearch?: boolean; initialQuery?: string }
  | { name: "upload" }
  | { name: "manual"; id: string; page?: number; model?: string };

const WORKER_URL = import.meta.env.VITE_WORKER_URL as string | undefined;

function parseHash(): Route {
  const raw = window.location.hash.replace(/^#/, "") || "/";
  if (raw === "/upload") return { name: "upload" };
  const match = raw.match(/^\/manual\/([^?]+)(?:\?(.*))?$/);
  if (match) {
    const id = decodeURIComponent(match[1]);
    const params = new URLSearchParams(match[2] || "");
    const p = params.get("p");
    const m = params.get("m") || undefined;
    return { name: "manual", id, page: p ? parseInt(p, 10) : undefined, model: m };
  }
  const qMatch = raw.match(/^\/\?(.*)$/);
  if (qMatch) {
    const params = new URLSearchParams(qMatch[1]);
    return { name: "home", initialQuery: params.get("q") || undefined };
  }
  return { name: "home" };
}

export default function App() {
  const [route, setRoute] = useState<Route>(parseHash);
  const [index, setIndex] = useState<SearchIndex | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [searchTrigger, setSearchTrigger] = useState(0);

  useEffect(() => {
    const onHash = () => setRoute(parseHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    fetch("./data/search-index.json")
      .then((res) => {
        if (!res.ok) throw new Error("无法加载说明书索引文件 data/search-index.json");
        return res.json();
      })
      .then((data: SearchIndex) => setIndex(data))
      .catch((err: Error) => setError(err.message));
  }, []);

  // 全局 Cmd+K / Ctrl+K 快捷唤起搜索
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (route.name !== "home") {
          window.location.hash = "/";
        }
        setSearchTrigger((n) => n + 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [route.name]);

  const navigate = (hash: string) => {
    window.location.hash = hash;
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const focusHomeSearch = () => {
    if (route.name !== "home") {
      navigate("/");
    }
    setTimeout(() => setSearchTrigger((n) => n + 1), 60);
  };

  const isReader = route.name === "manual";

  return (
    <div className="min-h-screen flex flex-col bg-canvas text-ink">
      {/* 瑞士纸本无框报头导航（阅读器拥有独立报头，避免双层堆叠） */}
      {!isReader && (
        <header className="sticky top-0 z-30 bg-canvas/95 backdrop-blur">
          <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-10">
            <div className="border-b border-line-strong py-4 sm:py-5 flex items-baseline justify-between gap-4">
              {/* 左侧报头标识 */}
              <button
                type="button"
                onClick={() => navigate("/")}
                className="flex items-baseline gap-3 sm:gap-5 shrink-0 text-left group"
              >
                <span className="font-serif text-[20px] sm:text-[22px] font-bold tracking-tight text-ink group-hover:text-vermilion transition-colors">
                  InstructionBook
                </span>
                <span className="hidden sm:inline text-[13px] text-ink-muted font-normal">
                  家庭器物说明书档案馆
                </span>
              </button>

              {/* 桌面端极简导航（2 个真实一级入口） */}
              <nav aria-label="主导航" className="hidden lg:flex items-center gap-9 text-[14px] shrink-0">
                <button
                  type="button"
                  onClick={() => navigate("/")}
                  className={`whitespace-nowrap pb-0.5 transition-colors ${
                    route.name === "home"
                      ? "text-ink font-medium border-b border-vermilion"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  目录索引
                </button>
                <button
                  type="button"
                  onClick={() => navigate("/upload")}
                  className={`whitespace-nowrap pb-0.5 transition-colors ${
                    route.name === "upload"
                      ? "text-ink font-medium border-b border-vermilion"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  贡献档案
                </button>
              </nav>

              {/* 右侧统计与上传 */}
              <div className="flex items-baseline gap-4 sm:gap-6 text-[13px] shrink-0">
                {index && (
                  <span className="hidden md:inline font-mono text-[12px] text-ink-subtle tabular-nums">
                    共收录 {String(index.manualCount).padStart(2, "0")} 册
                  </span>
                )}
                <button
                  type="button"
                  onClick={focusHomeSearch}
                  title="快捷搜索 (⌘K)"
                  className="hidden sm:inline-flex items-center gap-1.5 text-ink-muted hover:text-ink transition-colors whitespace-nowrap"
                >
                  <Search className="w-3.5 h-3.5" />
                  <kbd className="font-mono text-[11px] text-ink-subtle">⌘K</kbd>
                </button>
                <button
                  type="button"
                  onClick={() => navigate("/upload")}
                  className="text-vermilion font-medium hover:underline underline-offset-4 whitespace-nowrap transition-colors"
                >
                  ＋ 上传手册
                </button>
                <a
                  href="https://github.com/roc-zjp/InstructionBook"
                  target="_blank"
                  rel="noreferrer"
                  aria-label="GitHub 仓库"
                  className="text-ink-muted hover:text-ink transition-colors self-center"
                >
                  <Github className="w-4 h-4" />
                </a>
              </div>
            </div>
          </div>
        </header>
      )}

      {/* 主内容 */}
      <main className={`flex-1 ${!isReader ? "pb-24 md:pb-0" : ""}`}>
        {error ? (
          <div className="max-w-xl mx-auto px-4 py-20 text-center">
            <div className="border-t border-b border-line-strong py-8">
              <p className="font-mono text-xs text-vermilion mb-2">INDEX_LOAD_ERROR</p>
              <p className="font-serif text-lg text-ink font-bold">{error}</p>
              <p className="text-xs text-ink-muted mt-2">
                请先运行数据索引构建脚本并同步 `web/public/data/` 目录。
              </p>
            </div>
          </div>
        ) : !index ? (
          <div className="max-w-xl mx-auto px-4 py-24 text-center">
            <div className="inline-flex items-center gap-2.5 text-ink-muted text-xs font-mono">
              <span className="w-1.5 h-1.5 rounded-full bg-vermilion animate-pulse" />
              LOADING ARCHIVE INDEX...
            </div>
          </div>
        ) : route.name === "home" ? (
          <HomeView
            index={index}
            initialQuery={route.initialQuery}
            searchTrigger={searchTrigger}
            onOpenManual={(id, page, model) => {
              const params = new URLSearchParams();
              if (page && page > 0) params.set("p", String(page));
              if (model) params.set("m", model);
              const qs = params.toString();
              navigate(qs ? `/manual/${id}?${qs}` : `/manual/${id}`);
            }}
            onOpenUpload={() => navigate("/upload")}
          />
        ) : route.name === "upload" ? (
          <UploadView index={index} workerUrl={WORKER_URL} onBack={() => navigate("/")} />
        ) : (
          <ManualReader
            manualId={route.id}
            initialPage={route.page}
            initialModel={route.model}
            workerUrl={WORKER_URL}
            onBack={() => navigate("/")}
          />
        )}
      </main>

      {/* 桌面端纸本版记页脚 */}
      {!isReader && (
        <footer className="hidden md:block">
          <div className="max-w-[1360px] mx-auto px-6 lg:px-10 py-8">
            <div className="border-t border-line pt-6 flex items-baseline justify-between text-[12px] text-ink-muted">
              <span>
                纯静态开源归档 · 零广告零商业化 · 漂白去噪 WebP 与纯文本保存 · 不保留拍照 EXIF
              </span>
              <span className="font-mono text-ink-subtle">MIT LICENSE · $0/MO</span>
            </div>
          </div>
        </footer>
      )}

      {/* 移动端底部 3 Tab 纸本导航（安全区适配） */}
      {!isReader && (
        <nav
          aria-label="移动端主导航"
          className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-canvas/95 backdrop-blur border-t border-line-strong pb-safe"
        >
          <div className="grid grid-cols-3 h-14 max-w-md mx-auto">
            <button
              type="button"
              onClick={() => navigate("/")}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] transition-colors ${
                route.name === "home" ? "text-vermilion font-medium" : "text-ink-muted"
              }`}
            >
              <Home className="w-4 h-4" />
              <span>档案架</span>
            </button>
            <button
              type="button"
              onClick={focusHomeSearch}
              className="flex flex-col items-center justify-center -mt-3"
              aria-label="搜型号"
            >
              <span className="w-11 h-11 rounded-full bg-ink text-canvas flex items-center justify-center border-2 border-canvas shadow-sm">
                <Search className="w-4 h-4" />
              </span>
              <span className="text-[10px] font-medium text-ink mt-0.5">搜型号</span>
            </button>
            <button
              type="button"
              onClick={() => navigate("/upload")}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] transition-colors ${
                route.name === "upload" ? "text-vermilion font-medium" : "text-ink-muted"
              }`}
            >
              <Upload className="w-4 h-4" />
              <span>贡献</span>
            </button>
          </div>
        </nav>
      )}
    </div>
  );
}
