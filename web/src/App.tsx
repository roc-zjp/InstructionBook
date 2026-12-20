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
      {/* 极简 60px 顶部单行导航（阅读器拥有独立的紧凑顶栏，避免双层堆叠） */}
      {!isReader && (
        <header className="sticky top-0 z-30 h-[60px] bg-canvas/90 backdrop-blur border-b border-line">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 h-full flex items-center justify-between gap-4">
            {/* 品牌标识 */}
            <button
              type="button"
              onClick={() => navigate("/")}
              className="flex items-center gap-2.5 shrink-0 group"
            >
              <span className="w-3 h-3 bg-vermilion inline-block shrink-0 transition-transform group-hover:scale-110" />
              <span className="font-display font-bold tracking-tight text-[17px] text-ink">
                InstructionBook
              </span>
              <span className="hidden sm:inline text-xs text-ink-muted font-normal border-l border-line pl-2.5">
                器物档案
              </span>
            </button>

            {/* 桌面端轻导航锚点（移除与 ⌘K 检索重复的故障码一级入口） */}
            <nav className="hidden lg:flex items-center gap-7 text-sm shrink-0">
              <button
                type="button"
                onClick={() => navigate("/")}
                className={`flex items-center gap-1.5 whitespace-nowrap transition ${
                  route.name === "home" ? "text-ink font-semibold" : "text-ink-muted hover:text-ink"
                }`}
              >
                {route.name === "home" && <span className="w-1.5 h-1.5 rounded-full bg-vermilion" />}
                档案架
              </button>
              <button
                type="button"
                onClick={() => navigate("/upload")}
                className={`flex items-center gap-1.5 whitespace-nowrap transition ${
                  route.name === "upload" ? "text-ink font-semibold" : "text-ink-muted hover:text-ink"
                }`}
              >
                {route.name === "upload" && <span className="w-1.5 h-1.5 rounded-full bg-vermilion" />}
                开源贡献
              </button>
            </nav>

            {/* 右侧快捷动作 */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={focusHomeSearch}
                className="hidden sm:inline-flex items-center gap-2 px-3 py-1.5 border border-line bg-surface hover:border-line-strong text-xs text-ink-muted whitespace-nowrap transition"
                title="快捷搜索 (⌘K)"
              >
                <Search className="w-3.5 h-3.5" />
                <span>检索</span>
                <kbd className="font-mono text-[10px] px-1 py-0.5 bg-surface-low border border-line text-ink-muted">
                  ⌘K
                </kbd>
              </button>
              <button
                type="button"
                onClick={() => navigate("/upload")}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-ink text-white hover:bg-terminal text-xs font-medium whitespace-nowrap transition"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>贡献档案</span>
              </button>
              <a
                href="https://github.com/roc-zjp/InstructionBook"
                target="_blank"
                rel="noreferrer"
                aria-label="GitHub 仓库"
                className="p-2 text-ink-muted hover:text-ink border border-transparent hover:border-line transition"
              >
                <Github className="w-4 h-4" />
              </a>
            </div>
          </div>
        </header>
      )}

      {/* 主内容 */}
      <main className={`flex-1 ${!isReader ? "pb-20 md:pb-0" : ""}`}>
        {error ? (
          <div className="max-w-xl mx-auto px-4 py-20 text-center">
            <div className="inline-block bg-surface border border-line p-8">
              <p className="font-mono text-xs text-vermilion mb-2">INDEX_LOAD_ERROR</p>
              <p className="text-ink font-semibold">{error}</p>
              <p className="text-xs text-ink-muted mt-2">
                请先运行数据索引构建脚本并同步 `web/public/data/` 目录。
              </p>
            </div>
          </div>
        ) : !index ? (
          <div className="max-w-xl mx-auto px-4 py-24 text-center">
            <div className="inline-flex items-center gap-2.5 text-ink-muted text-sm font-mono">
              <span className="w-2 h-2 bg-vermilion animate-pulse" />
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

      {/* 桌面端简洁页脚 */}
      {!isReader && (
        <footer className="hidden md:block border-t border-line bg-surface-low py-6">
          <div className="max-w-[1440px] mx-auto px-6 lg:px-10 flex items-center justify-between text-xs text-ink-muted">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 bg-vermilion inline-block" />
              <span className="font-mono text-ink">InstructionBook</span>
              <span>· 免费开源 · 永久零广告零商业化 · 欢迎共同维护</span>
            </div>
            <span className="font-mono tabular-nums">STATIC PWA · $0/MO</span>
          </div>
        </footer>
      )}

      {/* 移动端底部悬浮 Tab 栏（符合 iOS 安全区，不伪造原生扫码功能） */}
      {!isReader && (
        <nav
          aria-label="移动端主导航"
          className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-surface/95 backdrop-blur border-t border-line pb-safe"
        >
          <div className="grid grid-cols-3 h-14 max-w-md mx-auto">
            <button
              type="button"
              onClick={() => navigate("/")}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] transition ${
                route.name === "home" ? "text-ink font-semibold" : "text-ink-muted"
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
              <span className="w-11 h-11 bg-vermilion text-white flex items-center justify-center border border-vermilion-ink shadow-sm">
                <Search className="w-4 h-4" />
              </span>
              <span className="text-[10px] font-medium text-ink mt-0.5">搜型号</span>
            </button>
            <button
              type="button"
              onClick={() => navigate("/upload")}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] transition ${
                route.name === "upload" ? "text-ink font-semibold" : "text-ink-muted"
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
