import React, { useEffect, useState } from "react";
import { BookOpen, Github, Upload } from "lucide-react";
import type { SearchIndex } from "./types";
import { HomeView } from "./components/HomeView";
import { ManualReader } from "./components/ManualReader";
import { UploadView } from "./components/UploadView";

type Route =
  | { name: "home" }
  | { name: "upload" }
  | { name: "manual"; id: string; page?: number };

const WORKER_URL = import.meta.env.VITE_WORKER_URL as string | undefined;

function parseHash(): Route {
  const raw = window.location.hash.replace(/^#/, "") || "/";
  if (raw === "/upload") return { name: "upload" };
  const match = raw.match(/^\/manual\/([^?]+)(?:\?(.*))?$/);
  if (match) {
    const id = decodeURIComponent(match[1]);
    const params = new URLSearchParams(match[2] || "");
    const p = params.get("p");
    return { name: "manual", id, page: p ? parseInt(p, 10) : undefined };
  }
  return { name: "home" };
}

export default function App() {
  const [route, setRoute] = useState<Route>(parseHash);
  const [index, setIndex] = useState<SearchIndex | null>(null);
  const [error, setError] = useState<string | null>(null);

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

  const navigate = (hash: string) => {
    window.location.hash = hash;
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Navbar */}
      <header className="bg-white/90 backdrop-blur border-b border-slate-200/80">
        <div className="max-w-5xl mx-auto px-4 h-14 flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigate("/")}
            className="flex items-center gap-2 text-slate-900 font-bold tracking-tight"
          >
            <span className="w-8 h-8 rounded-xl bg-teal-700 text-white flex items-center justify-center shadow-sm">
              <BookOpen className="w-4 h-4" />
            </span>
            <span>说明书大全</span>
            <span className="hidden sm:inline text-xs font-normal text-slate-400">InstructionBook</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigate("/upload")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-teal-50 text-teal-800 hover:bg-teal-100 text-xs sm:text-sm font-medium transition"
            >
              <Upload className="w-3.5 h-3.5" />
              贡献说明书
            </button>
            <a
              href="https://github.com/roc-zjp/InstructionBook"
              target="_blank"
              rel="noreferrer"
              aria-label="GitHub 仓库"
              className="p-2 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition"
            >
              <Github className="w-4 h-4" />
            </a>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1">
        {error ? (
          <div className="max-w-xl mx-auto px-4 py-16 text-center">
            <p className="text-rose-600 font-medium">{error}</p>
            <p className="text-xs text-slate-500 mt-2">请先运行数据索引构建脚本并同步 data/ 目录。</p>
          </div>
        ) : !index ? (
          <div className="max-w-xl mx-auto px-4 py-16 text-center text-slate-500 text-sm">
            正在加载说明书索引...
          </div>
        ) : route.name === "home" ? (
          <HomeView
            index={index}
            onOpenManual={(id, page) =>
              navigate(page && page > 0 ? `/manual/${id}?p=${page}` : `/manual/${id}`)
            }
            onOpenUpload={() => navigate("/upload")}
          />
        ) : route.name === "upload" ? (
          <UploadView index={index} workerUrl={WORKER_URL} onBack={() => navigate("/")} />
        ) : (
          <ManualReader
            manualId={route.id}
            initialPage={route.page}
            workerUrl={WORKER_URL}
            onBack={() => navigate("/")}
          />
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200/80 bg-white py-5 text-center text-xs text-slate-400">
        <p>InstructionBook · 免费开源的公共说明书平台 · 零广告零商业化 · 欢迎共同维护</p>
      </footer>
    </div>
  );
}
