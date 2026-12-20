import React, { useEffect, useMemo, useState } from "react";
import { marked } from "marked";
import QRCode from "qrcode";
import {
  ArrowLeft,
  BookOpen,
  Bot,
  Check,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Copy,
  Download,
  Edit3,
  FileImage,
  List,
  Printer,
  QrCode,
  Sparkles,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { ManualMeta } from "../types";
import { parseOcrPages } from "../lib/search";

interface ManualReaderProps {
  manualId: string;
  initialPage?: number;
  initialModel?: string;
  workerUrl?: string;
  onBack: () => void;
}

type ReaderMode = "guide" | "split" | "scan";
type StickerTheme = "dark" | "light";

const GITHUB_REPO = "roc-zjp/InstructionBook";

export const ManualReader: React.FC<ManualReaderProps> = ({
  manualId,
  initialPage,
  initialModel,
  workerUrl,
  onBack,
}) => {
  const [meta, setMeta] = useState<ManualMeta | null>(null);
  const [guideMd, setGuideMd] = useState<string>("");
  const [ocrMd, setOcrMd] = useState<string>("");
  const [mode, setMode] = useState<ReaderMode>("scan");
  const [page, setPage] = useState<number>(initialPage && initialPage > 0 ? initialPage : 1);
  const [zoom, setZoom] = useState<number>(100);
  const [showMobileToc, setShowMobileToc] = useState(false);
  const [selectedModel, setSelectedModel] = useState<string>(initialModel || "");
  const [showAllModels, setShowAllModels] = useState(false);
  const [showOrigToc, setShowOrigToc] = useState(false);
  const [activeGuideId, setActiveGuideId] = useState<string>("");
  const [guideProgress, setGuideProgress] = useState<number>(0);
  const [autoSyncPage, setAutoSyncPage] = useState<boolean>(true);

  // 跳转到指定扫描页（纯扫描件连续滚动模式下平滑滚至对应页；双栏对照下切换右侧单页）
  const jumpToScanPage = (target: number, disableAutoSync = false) => {
    if (!meta) return;
    const clamped = Math.min(meta.pageCount, Math.max(1, target));
    if (disableAutoSync) setAutoSyncPage(false);
    setPage(clamped);
    if (mode === "scan") {
      requestAnimationFrame(() => {
        document
          .getElementById(`scan-page-${clamped}`)
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
  };

  // 贴纸二维码弹窗
  const [showQr, setShowQr] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [stickerTheme, setStickerTheme] = useState<StickerTheme>("dark");

  // 零成本问 AI 弹窗
  const [showAiModal, setShowAiModal] = useState(false);
  const [aiQuestion, setAiQuestion] = useState("");
  const [copiedAi, setCopiedAi] = useState(false);

  // 左图右文纠错 / 写精编版弹窗
  const [showEditModal, setShowEditModal] = useState(false);
  const [editTarget, setEditTarget] = useState<"ocr.md" | "guide.md">("ocr.md");
  const [editText, setEditText] = useState("");
  const [editSummary, setEditSummary] = useState("");
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [editStatus, setEditStatus] = useState<{
    type: "idle" | "loading" | "ok" | "err";
    msg?: string;
  }>({ type: "idle" });

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const metaRes = await fetch(`./data/manuals/${manualId}/meta.json`);
      if (!metaRes.ok) return;
      const m: ManualMeta = await metaRes.json();
      if (cancelled) return;
      setMeta(m);

      // 自动对齐选中的具体机型（支持 URL 传入或单型号自动锁定）
      if (initialModel && m.models.includes(initialModel)) {
        setSelectedModel(initialModel);
      } else if (m.models.length === 1) {
        setSelectedModel(m.models[0]);
      } else {
        setSelectedModel("");
      }

      // 若 URL 指定了具体页码，直接定位原图扫描件该页；否则有精编版优先打开精编版
      if (initialPage && initialPage > 0) {
        setMode("scan");
        setPage(Math.min(initialPage, m.pageCount));
      } else if (m.hasGuide) {
        setMode("guide");
      } else {
        setMode("scan");
        setPage(1);
      }

      if (m.hasGuide) {
        fetch(`./data/manuals/${manualId}/guide.md`)
          .then((r) => (r.ok ? r.text() : ""))
          .then((txt) => !cancelled && setGuideMd(txt));
      } else {
        setGuideMd("");
      }

      fetch(`./data/manuals/${manualId}/ocr.md`)
        .then((r) => (r.ok ? r.text() : ""))
        .then((txt) => !cancelled && setOcrMd(txt));
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [manualId, initialPage, initialModel]);

  // 切换并同步「我家机型」到当前 URL hash（便于直接分享和生成专属贴纸二维码）
  const selectModel = (model: string) => {
    const next = selectedModel === model && (meta?.models.length || 0) > 1 ? "" : model;
    setSelectedModel(next);
    const rawHash = window.location.hash.replace(/^#/, "") || `/manual/${manualId}`;
    const [pathPart, queryPart] = rawHash.split("?");
    const params = new URLSearchParams(queryPart || "");
    if (next) {
      params.set("m", next);
    } else {
      params.delete("m");
    }
    const qs = params.toString();
    const nextHash = `#${pathPart}${qs ? `?${qs}` : ""}`;
    window.history.replaceState(null, "", nextHash);
  };

  const ocrPageMap = useMemo(() => parseOcrPages(ocrMd), [ocrMd]);

  const { guideHtml, guideSections } = useMemo(() => {
    if (!guideMd) return { guideHtml: "", guideSections: [] as { id: string; title: string }[] };
    const rewritten = guideMd.replace(
      /!\[([^\]]*)\]\((?:\.\/)?(figures\/[^)]+)\)/g,
      `![$1](./data/manuals/${manualId}/$2)`
    );
    const sections: { id: string; title: string }[] = [];
    let html = marked.parse(rewritten) as string;
    let idx = 0;
    // 包裹表格容器，避免宽表溢出纸面卡片边界
    html = html
      .replace(/<table>/g, '<div class="table-wrap"><table>')
      .replace(/<\/table>/g, "</table></div>");
    // 为带有「（对应扫描件第 X 页）」的 h2/h3 注入页码锚点，支持双栏对照滚动自动同步原图
    html = html.replace(/<(h[23])>([\s\S]*?)<\/\1>/g, (_m, tag: string, inner: string) => {
      const pageMatch = String(inner).match(/对应扫描件第\s*(\d+)\s*页/);
      const pageAttr = pageMatch ? ` data-scan-page="${pageMatch[1]}"` : "";
      if (tag === "h2") {
        idx += 1;
        const id = `guide-sec-${idx}`;
        const plainTitle = String(inner)
          .replace(/<[^>]+>/g, "")
          .replace(/（对应扫描件.*?）/g, "")
          .replace(/^(?:[一二三四五六七八九十]+[\s、.·]+|\d+[\s、.·]+)/, "")
          .trim();
        sections.push({ id, title: plainTitle });
        return `<h2 id="${id}"${pageAttr}>${inner}</h2>`;
      }
      return `<h3${pageAttr}>${inner}</h3>`;
    });
    return { guideHtml: html, guideSections: sections };
  }, [guideMd, manualId]);

  // 精编正文滚动联动（ScrollSpy）：左侧目录高亮当前章节；双栏对照下同步右侧原图页码
  useEffect(() => {
    if (mode === "scan" || guideSections.length === 0) return;

    const updateActive = () => {
      const scrollTop = window.scrollY;
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      setGuideProgress(docHeight > 0 ? Math.min(100, Math.max(0, (scrollTop / docHeight) * 100)) : 0);

      const triggerY = 120; // 吸顶栏下方判定线
      let current = guideSections[0].id;
      for (const sec of guideSections) {
        const el = document.getElementById(sec.id);
        if (!el) continue;
        if (el.getBoundingClientRect().top <= triggerY) {
          current = sec.id;
        } else {
          break;
        }
      }
      // 滚到页面最底部时自动激活最后一章
      if (docHeight > 0 && scrollTop >= docHeight - 24) {
        current = guideSections[guideSections.length - 1].id;
      }
      setActiveGuideId(current);

      // 双栏对照模式：自动把右侧原图同步到当前滚动到的章节页码
      if (mode === "split" && autoSyncPage && meta) {
        const pageNodes = document.querySelectorAll<HTMLElement>("[data-scan-page]");
        let targetPage: number | null = null;
        pageNodes.forEach((node) => {
          if (node.getBoundingClientRect().top <= triggerY + 80) {
            const p = parseInt(node.dataset.scanPage || "", 10);
            if (!Number.isNaN(p) && p >= 1 && p <= meta.pageCount) {
              targetPage = p;
            }
          }
        });
        if (targetPage !== null) {
          setPage(targetPage);
        }
      }
    };

    updateActive();
    window.addEventListener("scroll", updateActive, { passive: true });
    window.addEventListener("resize", updateActive, { passive: true });
    return () => {
      window.removeEventListener("scroll", updateActive);
      window.removeEventListener("resize", updateActive);
    };
  }, [mode, guideSections, autoSyncPage, meta]);

  // 纯扫描件连续滚动模式：ScrollSpy 同步当前页码与阅读进度
  useEffect(() => {
    if (mode !== "scan" || !meta) return;

    const updateScanProgress = () => {
      const scrollTop = window.scrollY;
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      setGuideProgress(docHeight > 0 ? Math.min(100, Math.max(0, (scrollTop / docHeight) * 100)) : 0);

      const triggerY = 160;
      let currentPage = 1;
      for (const p of meta.pages) {
        const el = document.getElementById(`scan-page-${p.page}`);
        if (!el) continue;
        if (el.getBoundingClientRect().top <= triggerY) {
          currentPage = p.page;
        } else {
          break;
        }
      }
      if (docHeight > 0 && scrollTop >= docHeight - 24) {
        currentPage = meta.pageCount;
      }
      setPage(currentPage);
    };

    updateScanProgress();
    window.addEventListener("scroll", updateScanProgress, { passive: true });
    window.addEventListener("resize", updateScanProgress, { passive: true });
    return () => {
      window.removeEventListener("scroll", updateScanProgress);
      window.removeEventListener("resize", updateScanProgress);
    };
  }, [mode, meta]);

  // 当从搜索命中具体页码直接进入纯扫描件模式时，自动滚至对应页
  useEffect(() => {
    if (mode === "scan" && meta && initialPage && initialPage > 1) {
      const timer = setTimeout(() => {
        document
          .getElementById(`scan-page-${Math.min(initialPage, meta.pageCount)}`)
          ?.scrollIntoView({ behavior: "auto", block: "start" });
      }, 120);
      return () => clearTimeout(timer);
    }
  }, [mode, meta, initialPage]);

  // 当激活章节变化时，确保左侧侧边栏对应按钮保持在可见区域
  useEffect(() => {
    if (!activeGuideId) return;
    const btn = document.querySelector(`[data-toc-id="${activeGuideId}"]`);
    btn?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [activeGuideId]);

  const generateQr = async (theme: StickerTheme) => {
    const shareUrl = window.location.href;
    const dataUrl = await QRCode.toDataURL(shareUrl, {
      width: 320,
      margin: 1,
      color: {
        dark: theme === "dark" ? "#FFFFFF" : "#141413",
        light: theme === "dark" ? "#181817" : "#FFFFFF",
      },
    });
    setQrDataUrl(dataUrl);
  };

  const openQrModal = async () => {
    await generateQr(stickerTheme);
    setShowQr(true);
  };

  const switchStickerTheme = async (theme: StickerTheme) => {
    setStickerTheme(theme);
    await generateQr(theme);
  };

  const copyCuratePrompt = async () => {
    const prompt = [
      `请将下面这份由 OCR 提取的家电说明书全文，严格整理为 InstructionBook 标准「全章精编版 Markdown（guide.md）」：`,
      `1. 必须完整保留原书所有实用章节（产品规格、安装要求与尺寸、操作面板与所有功能模式、保养/清洁/防冻步骤、完整故障代码表、售后包修政策），严禁过度删减；`,
      `2. 仅去除重复套话和空白页，修正明显的 OCR 错别字（尤其是故障代码如 EO->E0、数字与单位）；`,
      `3. 规格参数、功能模式、故障代码使用规范 Markdown 表格，步骤用编号列表，并在章节标题后注明「（对应扫描件第 X 页）」；`,
      `4. 严禁编造说明书中不存在的参数或代码。`,
      ``,
      `--- 以下是《${meta?.title || manualId}》OCR 全文 ---`,
      ocrMd,
    ].join("\n");
    await navigator.clipboard.writeText(prompt);
    setCopiedPrompt(true);
    setTimeout(() => setCopiedPrompt(false), 2500);
  };

  const copyForAi = async () => {
    if (!meta) return;
    const context = guideMd
      ? guideMd
      : `【第 ${page} 页 OCR 原文】\n${ocrPageMap[page] || ""}\n\n【全本 OCR 摘录】\n${ocrMd.slice(0, 5500)}`;
    const modelLine = selectedModel
      ? `我的设备具体型号：${selectedModel}（本说明书适用系列：${meta.models.join(" / ")}）`
      : `适用型号：${meta.models.join(" / ")}`;
    const prompt = [
      `你是一位专业的家电维修与使用顾问。请严格根据下面这份《${meta.title}》（${modelLine}）的内容回答我的问题，优先对应我的具体型号参数，不要编造说明书里没有的内容。`,
      ``,
      `我的问题：${aiQuestion.trim() || "请帮我总结这台设备的日常操作步骤和常见故障排查方法"}`,
      ``,
      `--- 说明书内容 ---`,
      context,
    ].join("\n");
    await navigator.clipboard.writeText(prompt);
    setCopiedAi(true);
    setTimeout(() => setCopiedAi(false), 2500);
  };

  const openEditModal = (target: "ocr.md" | "guide.md") => {
    setEditTarget(target);
    setEditStatus({ type: "idle" });
    if (target === "guide.md") {
      setEditText(
        guideMd ||
          `# ${meta?.title || ""} 精编速查版\n\n## 1. 面板按键说明\n- **开关机**：...\n\n## 2. 常见故障代码表\n| 故障代码 | 故障原因 | 排查方法 |\n| :--- | :--- | :--- |\n| \`E1\` | ... | ... |\n`
      );
      setEditSummary(`补充/完善 ${meta?.title} 精编速查版`);
    } else {
      setEditText(ocrPageMap[page] || "");
      setEditSummary(`校准第 ${page} 页 OCR 文本`);
    }
    setShowEditModal(true);
  };

  const submitCommunityEdit = async () => {
    if (!meta) return;
    let finalContent = editText;
    if (editTarget === "ocr.md") {
      const pageRegex = new RegExp(
        `(<!--\\s*page:\\s*${page}[^>]*-->\\s*\\n)([\\s\\S]*?)(?=\\n<!--\\s*page:|$)`
      );
      if (pageRegex.test(ocrMd)) {
        finalContent = ocrMd.replace(pageRegex, `$1${editText.trim()}\n`);
      }
    }

    if (!workerUrl) {
      await navigator.clipboard.writeText(finalContent);
      setEditStatus({
        type: "ok",
        msg: "已复制修改后的内容！当前未配置 Worker，可点击右侧按钮在 GitHub 上直接粘贴提交 PR。",
      });
      return;
    }

    setEditStatus({ type: "loading" });
    try {
      const res = await fetch(`${workerUrl.replace(/\/$/, "")}/api/suggest-edit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          manualId: meta.id,
          fileType: editTarget,
          content: finalContent,
          summary: editSummary,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "提交失败");
      setEditStatus({ type: "ok", msg: `已自动生成纠错 PR #${data.prNumber}，感谢贡献！` });
    } catch (e: unknown) {
      setEditStatus({ type: "err", msg: e instanceof Error ? e.message : "提交失败" });
    }
  };

  if (!meta) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-24 text-center">
        <div className="inline-flex items-center gap-2 font-mono text-xs text-ink-muted">
          <span className="w-2 h-2 bg-vermilion animate-pulse" />
          LOADING FOLIO...
        </div>
      </div>
    );
  }

  const currentPageMeta = meta.pages[page - 1];
  const confidencePct = (meta.avgOcrConfidence * 100).toFixed(1);

  return (
    <div className="min-h-screen flex flex-col bg-canvas">
      {/* 极窄吸顶导轨 (52px) */}
      <header className="sticky top-0 z-30 h-[52px] bg-surface/95 backdrop-blur border-b border-line">
        <div className="max-w-[1440px] mx-auto px-3 sm:px-6 h-full flex items-center justify-between gap-2">
          {/* 左：返回 + 面包屑 */}
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-ink hover:bg-surface-high transition shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">返回</span>
            </button>
            <span className="text-line-strong hidden sm:inline">/</span>
            <div className="min-w-0 hidden sm:flex items-center gap-1.5 text-xs">
              <span className="font-mono text-ink-muted shrink-0">{meta.brand}</span>
              <span className="text-line-strong">/</span>
              <span className="font-medium text-ink truncate max-w-[260px] lg:max-w-[360px]">
                {meta.title}
              </span>
            </div>
            <span className="sm:hidden text-xs font-semibold text-ink truncate max-w-[140px]">
              {meta.brand} · {meta.category}
            </span>
          </div>

          {/* 中：分段切换器 */}
          <div className="inline-flex bg-surface-high p-0.5 border border-line shrink-0">
            {meta.hasGuide && (
              <button
                type="button"
                onClick={() => setMode("guide")}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium transition ${
                  mode === "guide"
                    ? "bg-surface text-ink border border-line shadow-sm"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                <Sparkles className="w-3 h-3 text-vermilion" />
                <span>精编</span>
              </button>
            )}
            {meta.hasGuide && (
              <button
                type="button"
                onClick={() => setMode("split")}
                className={`hidden xl:inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium transition ${
                  mode === "split"
                    ? "bg-surface text-ink border border-line shadow-sm"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                <Columns2 className="w-3 h-3" />
                <span>双栏对照</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setMode("scan")}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium transition ${
                mode === "scan"
                  ? "bg-surface text-ink border border-line shadow-sm"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <FileImage className="w-3 h-3" />
              <span className="font-mono tabular-nums">{meta.pageCount}P</span>
            </button>
          </div>

          {/* 右：紧凑动作组 */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowMobileToc(true)}
              aria-label="目录"
              className="lg:hidden p-1.5 border border-line bg-surface text-ink hover:border-ink transition"
            >
              <List className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={openQrModal}
              title="贴纸二维码"
              className="p-1.5 border border-line bg-surface text-ink hover:border-ink transition"
            >
              <QrCode className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => openEditModal(mode === "scan" ? "ocr.md" : "guide.md")}
              title="纠错或完善精编版"
              aria-label="纠错"
              className="hidden sm:inline-flex p-1.5 text-ink-muted hover:text-ink border border-transparent hover:border-line transition"
            >
              <Edit3 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setShowAiModal(true)}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 bg-vermilion hover:bg-vermilion-ink text-white text-xs font-medium transition"
            >
              <Bot className="w-3.5 h-3.5" />
              <span>问 AI</span>
            </button>
          </div>
        </div>
        {/* 极细 2px 阅读进度线（精编/双栏/扫描件模式下随滚动实时推进） */}
        {(guideSections.length > 0 || mode === "scan") && (
          <div className="h-[2px] w-full bg-transparent overflow-hidden">
            <div
              className="h-full bg-vermilion transition-[width] duration-150"
              style={{ width: `${guideProgress}%` }}
            />
          </div>
        )}
      </header>

      {/* 移动端：深炭黑铭牌头 + 快速锚点 */}
      <div className="lg:hidden bg-terminal text-white px-4 py-4 border-b border-terminal-border">
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <span className="font-mono text-[10px] text-terminal-muted uppercase tracking-wider">
            {meta.brand} · {meta.category}
          </span>
          <span className="font-mono text-[10px] px-1.5 py-0.5 bg-terminal-surface border border-terminal-border text-emerald-300 tabular-nums">
            OCR {confidencePct}%
          </span>
        </div>
        <h1 className="text-[15px] font-semibold leading-snug">{meta.title}</h1>
        {meta.models.length > 0 && (
          <div className="mt-2.5 flex gap-1.5 overflow-x-auto no-scrollbar">
            {meta.models.map((m) => {
              const active = selectedModel === m;
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => selectModel(m)}
                  className={`shrink-0 font-mono text-[10px] px-2 py-0.5 border tabular-nums transition ${
                    active
                      ? "bg-vermilion border-vermilion text-white font-semibold"
                      : "bg-terminal-surface border-terminal-border text-white/85 hover:border-white/50"
                  }`}
                >
                  {active ? `✓ ${m}` : m}
                </button>
              );
            })}
          </div>
        )}
        {(meta.keyPages.length > 0 || (mode === "guide" && guideSections.length > 0)) && (
          <div className="mt-3 flex gap-1.5 overflow-x-auto no-scrollbar">
            {mode === "guide" &&
              guideSections.map((sec) => (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() =>
                    document
                      .getElementById(sec.id)
                      ?.scrollIntoView({ behavior: "smooth", block: "start" })
                  }
                  className="shrink-0 text-[11px] px-2.5 py-1 bg-terminal-surface border border-terminal-border text-white/90 hover:border-vermilion-bright"
                >
                  {sec.title}
                </button>
              ))}
            {meta.keyPages.slice(0, 5).map((kp) => (
              <button
                key={kp}
                type="button"
                onClick={() => {
                  setMode("scan");
                  setPage(kp);
                }}
                className="shrink-0 font-mono text-[10px] px-2.5 py-1 bg-vermilion text-white tabular-nums"
              >
                P.{String(kp).padStart(2, "0")} 关键页
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 主体：桌面三栏 Studio 布局 */}
      <div className="flex-1 max-w-[1440px] w-full mx-auto flex items-start pb-24 lg:pb-12">
        {/* 左侧目录导轨 (桌面固定 260px，精简不堆叠 + 随右侧滚动联动) */}
        <aside className="hidden lg:flex lg:flex-col w-[260px] shrink-0 sticky top-[52px] h-[calc(100vh-52px)] overflow-y-auto border-r border-line bg-surface-low p-5 gap-5">
          {/* 顶部精简档案头 */}
          <div className="space-y-2.5 pb-4 border-b border-line">
            <div className="flex items-center justify-between font-mono text-[10px] text-ink-muted tabular-nums">
              <span className="px-1.5 py-0.5 bg-blueprint-tint text-blueprint border border-blueprint/20">
                OCR {confidencePct}%
              </span>
              <span>{meta.pageCount}P</span>
            </div>
            <h1 className="text-[14px] font-bold text-ink leading-snug">{meta.title}</h1>
            {meta.models.length > 0 && (
              <div className="pt-1">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="font-mono text-[10px] text-ink-muted tabular-nums">
                    {selectedModel ? "已锁定我家机型" : `适用型号 (${meta.models.length})`}
                  </span>
                  {selectedModel ? (
                    <span className="font-mono text-[10px] text-vermilion font-semibold truncate max-w-[120px] tabular-nums">
                      {selectedModel}
                    </span>
                  ) : (
                    <span className="text-[10px] text-ink-subtle">点选核对</span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1">
                  {(showAllModels ? meta.models : meta.models.slice(0, 10)).map((m) => {
                    const active = selectedModel === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => selectModel(m)}
                        title={active ? "点击取消锁定" : `锁定为我家机型：${m}`}
                        className={`font-mono text-[10px] px-1.5 py-0.5 border tabular-nums transition ${
                          active
                            ? "bg-ink text-white border-ink font-semibold"
                            : "bg-surface border-line text-ink hover:border-ink"
                        }`}
                      >
                        {m}
                      </button>
                    );
                  })}
                  {meta.models.length > 10 && (
                    <button
                      type="button"
                      onClick={() => setShowAllModels((v) => !v)}
                      className="font-mono text-[10px] px-1.5 py-0.5 border border-line bg-surface-low text-ink-muted hover:text-ink"
                    >
                      {showAllModels ? "收起" : `+${meta.models.length - 10}`}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* 精编模式：单一主目录（去重编号 + ScrollSpy 联动） */}
          {guideSections.length > 0 && mode !== "scan" && (
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                  目录 · 精编章节
                </p>
                <span className="font-mono text-[10px] text-vermilion tabular-nums">
                  {String(
                    Math.max(
                      1,
                      guideSections.findIndex((s) => s.id === activeGuideId) + 1
                    )
                  ).padStart(2, "0")}{" "}
                  / {String(guideSections.length).padStart(2, "0")}
                </span>
              </div>
              <nav className="space-y-0.5 border-l border-line">
                {guideSections.map((sec, idx) => {
                  const isActive = activeGuideId === sec.id;
                  return (
                    <button
                      key={sec.id}
                      data-toc-id={sec.id}
                      type="button"
                      onClick={() => {
                        setActiveGuideId(sec.id);
                        document
                          .getElementById(sec.id)
                          ?.scrollIntoView({ behavior: "smooth", block: "start" });
                      }}
                      className={`-ml-[1px] w-full text-left pl-3 pr-2 py-2 text-[13px] border-l-2 transition flex items-center gap-2 ${
                        isActive
                          ? "bg-surface text-ink font-semibold border-vermilion"
                          : "border-transparent text-ink-muted hover:text-ink hover:bg-surface/60"
                      }`}
                    >
                      <span
                        className={`font-mono text-[10px] tabular-nums shrink-0 ${
                          isActive ? "text-vermilion font-bold" : "opacity-55"
                        }`}
                      >
                        {String(idx + 1).padStart(2, "0")}
                      </span>
                      <span className="truncate">{sec.title}</span>
                    </button>
                  );
                })}
              </nav>
            </div>
          )}

          {/* 关键故障/面板页：仅在查看扫描原图或双栏对照时显示，避免在精编阅读中突然硬跳打断心流 */}
          {meta.keyPages.length > 0 && mode !== "guide" && (
            <div>
              <p className="font-mono text-[10px] uppercase tracking-wider text-ink-muted mb-2">
                原图关键页 · 故障与面板
              </p>
              <div className="grid grid-cols-5 gap-1">
                {meta.keyPages.map((kp) => (
                  <button
                    key={kp}
                    type="button"
                    onClick={() => jumpToScanPage(kp, true)}
                    className={`font-mono text-[10px] py-1.5 border text-center tabular-nums transition ${
                      page === kp
                        ? "bg-vermilion text-white border-vermilion"
                        : "bg-vermilion-tint/70 text-vermilion-ink border-vermilion/20 hover:border-vermilion"
                    }`}
                    title={`跳转第 ${kp} 页原图`}
                  >
                    {kp}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 原书页码目录：精编模式下默认折叠避免双目录混乱，扫描模式下默认展开 */}
          {meta.toc.length > 0 && (
            <div className="pt-1">
              {mode !== "scan" && guideSections.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setShowOrigToc((v) => !v)}
                  className="w-full flex items-center justify-between py-2 border-t border-line font-mono text-[10px] uppercase tracking-wider text-ink-muted hover:text-ink transition"
                >
                  <span>原书页码目录 ({meta.toc.length})</span>
                  <ChevronRight
                    className={`w-3.5 h-3.5 transition-transform ${showOrigToc ? "rotate-90" : ""}`}
                  />
                </button>
              ) : (
                <p className="font-mono text-[10px] uppercase tracking-wider text-ink-muted mb-2">
                  目录 · 原书页码
                </p>
              )}

              {(mode === "scan" || guideSections.length === 0 || showOrigToc) && (
                <nav className="mt-1 space-y-0.5 border-l border-line">
                  {meta.toc.map((item) => {
                    const active = mode !== "guide" && page === item.page;
                    return (
                      <button
                        key={`${item.title}-${item.page}`}
                        type="button"
                        onClick={() => {
                          if (mode === "guide") {
                            setMode("scan");
                            setTimeout(() => {
                              document
                                .getElementById(`scan-page-${item.page}`)
                                ?.scrollIntoView({ behavior: "smooth", block: "start" });
                            }, 80);
                            setPage(item.page);
                          } else {
                            jumpToScanPage(item.page, true);
                          }
                        }}
                        className={`-ml-[1px] w-full text-left pl-3 pr-2 py-1.5 text-xs border-l-2 transition flex items-center justify-between gap-2 ${
                          active
                            ? "bg-surface text-ink font-semibold border-vermilion"
                            : "border-transparent text-ink-muted hover:text-ink hover:bg-surface/60"
                        }`}
                      >
                        <span className="truncate">{item.title}</span>
                        <span className="font-mono text-[10px] shrink-0 tabular-nums opacity-65">
                          P.{String(item.page).padStart(2, "0")}
                        </span>
                      </button>
                    );
                  })}
                </nav>
              )}
            </div>
          )}

          {/* 贴纸二维码快捷卡（固定推到底部） */}
          <div className="mt-auto pt-4 border-t border-line">
            <button
              type="button"
              onClick={openQrModal}
              className="w-full p-3 bg-terminal text-white text-left hover:bg-ink transition group"
            >
              <div className="flex items-center justify-between mb-1">
                <span className="font-mono text-[10px] text-vermilion-bright">ARCHIVE TAG</span>
                <QrCode className="w-4 h-4 text-terminal-muted group-hover:text-white" />
              </div>
              <p className="text-xs font-medium">打印电器背面贴纸</p>
              <p className="text-[11px] text-terminal-muted mt-0.5">手机相机一扫直达本页</p>
            </button>
          </div>
        </aside>

        {/* 中央主阅读舞台 + 可选右侧原图对照 */}
        <div
          className={`flex-1 min-w-0 p-3 sm:p-6 ${
            mode === "split" ? "grid grid-cols-1 xl:grid-cols-2 gap-5" : ""
          }`}
        >
          {/* 精编手册纸面 */}
          {(mode === "guide" || mode === "split") && meta.hasGuide && (
            <article
              className={`bg-surface border border-line p-5 sm:p-8 lg:p-10 ${
                mode === "guide" ? "max-w-3xl mx-auto" : ""
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4 mb-5 border-b border-line">
                <div className="inline-flex items-center gap-1.5 font-mono text-[11px] text-ink-muted">
                  <Sparkles className="w-3 h-3 text-vermilion" />
                  <span>精编图文版 · 保留完整章节与原页标注</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (mode === "split") {
                      setMode("guide");
                    } else if (window.innerWidth >= 1280) {
                      setAutoSyncPage(true);
                      setMode("split");
                    } else {
                      setMode("scan");
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-surface-low text-ink border border-line text-xs font-medium hover:border-ink transition"
                >
                  <FileImage className="w-3.5 h-3.5" />
                  {mode === "split" ? "收起原图" : "对照原图"}
                </button>
              </div>

              <div className="guide-prose" dangerouslySetInnerHTML={{ __html: guideHtml }} />

              {/* 低干扰次级贡献入口（放在用户真正读完的末尾） */}
              <div className="mt-10 pt-5 border-t border-line flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                <span>发现参数、故障码或文字有误？</span>
                <div className="flex items-center gap-4">
                  <button
                    type="button"
                    onClick={() => openEditModal("guide.md")}
                    className="inline-flex items-center gap-1 hover:text-ink underline underline-offset-4 transition"
                  >
                    <Edit3 className="w-3 h-3" />
                    完善精编版
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal("ocr.md")}
                    className="hover:text-ink underline underline-offset-4 transition"
                  >
                    校准原页 OCR
                  </button>
                </div>
              </div>
            </article>
          )}

          {/* 高清漂白扫描件阅读器 */}
          {(mode === "scan" || mode === "split") && (
            <section
              className={`space-y-3 min-w-0 ${
                mode === "split" ? "xl:sticky xl:top-[76px] self-start" : "max-w-4xl mx-auto"
              }`}
            >
              {/* 控制条 */}
              <div className="sticky top-[52px] z-20 bg-surface/95 backdrop-blur border border-line px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => jumpToScanPage(page - 1, true)}
                    aria-label="上一页"
                    className="p-1.5 border border-line bg-surface-low text-ink disabled:opacity-35 hover:border-ink transition"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <select
                    value={page}
                    onChange={(e) => jumpToScanPage(Number(e.target.value), true)}
                    className="px-2.5 py-1 border border-line bg-surface font-mono text-xs text-ink tabular-nums focus:outline-none focus:border-ink"
                  >
                    {meta.pages.map((p) => (
                      <option key={p.page} value={p.page}>
                        P.{String(p.page).padStart(2, "0")} / {meta.pageCount}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={page >= meta.pageCount}
                    onClick={() => jumpToScanPage(page + 1, true)}
                    aria-label="下一页"
                    className="p-1.5 border border-line bg-surface-low text-ink disabled:opacity-35 hover:border-ink transition"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>

                  {mode === "split" ? (
                    <button
                      type="button"
                      onClick={() => setAutoSyncPage((v) => !v)}
                      className={`ml-1.5 font-mono text-[10px] px-2 py-1 border transition ${
                        autoSyncPage
                          ? "bg-ok-tint text-ok border-ok/25"
                          : "bg-surface-low text-ink-muted border-line hover:text-ink"
                      }`}
                      title="随左侧精编滚动自动翻到对应原页"
                    >
                      {autoSyncPage ? "● 跟随正文" : "手动翻页"}
                    </button>
                  ) : (
                    <span className="hidden sm:inline-block ml-2 font-mono text-[10px] text-ink-subtle">
                      连续滚动
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(70, z - 20))}
                    aria-label="缩小"
                    className="p-1.5 border border-line bg-surface-low text-ink hover:border-ink transition"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <span className="font-mono text-[11px] text-ink-muted w-11 text-center tabular-nums">
                    {zoom}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(200, z + 20))}
                    aria-label="放大"
                    className="p-1.5 border border-line bg-surface-low text-ink hover:border-ink transition"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal("ocr.md")}
                    title="校准本页 OCR"
                    className="ml-1 inline-flex items-center gap-1 px-2.5 py-1.5 border border-line bg-surface hover:border-vermilion hover:text-vermilion-ink text-xs font-medium transition"
                  >
                    <Edit3 className="w-3 h-3" />
                    <span className="hidden sm:inline">校准本页</span>
                  </button>
                  {!meta.hasGuide && (
                    <button
                      type="button"
                      onClick={() => openEditModal("guide.md")}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-vermilion-tint border border-vermilion/25 text-vermilion-ink text-xs font-medium hover:bg-vermilion hover:text-white transition"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span className="hidden sm:inline">写精编版</span>
                    </button>
                  )}
                </div>
              </div>

              {/* 扫描件展示画布：纯扫描件=纵向连续滚动瀑布流；双栏对照=随正文同步单页 */}
              {mode === "scan" ? (
                <div className="bg-surface-high border border-line p-2.5 sm:p-5 overflow-x-auto space-y-5">
                  {meta.pages.map((p) => (
                    <div
                      key={p.page}
                      id={`scan-page-${p.page}`}
                      className="mx-auto scroll-mt-[116px] transition-all group"
                      style={{ width: `${zoom}%`, maxWidth: "1000px" }}
                    >
                      <div className="flex items-center justify-between px-2.5 py-1.5 bg-surface border border-b-0 border-line text-[10px] font-mono text-ink-muted tabular-nums">
                        <span className={p.page === page ? "text-vermilion font-semibold" : ""}>
                          P.{String(p.page).padStart(2, "0")} / {meta.pageCount}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setPage(p.page);
                            openEditModal("ocr.md");
                          }}
                          className="opacity-70 sm:opacity-0 sm:group-hover:opacity-100 hover:text-ink transition inline-flex items-center gap-1"
                        >
                          <Edit3 className="w-2.5 h-2.5" />
                          校准
                        </button>
                      </div>
                      <img
                        src={`./data/manuals/${meta.id}/${p.file}`}
                        alt={`${meta.title} 第 ${p.page} 页`}
                        loading={p.page <= 2 ? "eager" : "lazy"}
                        className="w-full border border-line bg-white shadow-sm block"
                      />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="bg-surface-high border border-line p-2 sm:p-4 overflow-auto">
                  {currentPageMeta && (
                    <div
                      className="mx-auto transition-all"
                      style={{ width: `${zoom}%`, maxWidth: "1000px" }}
                    >
                      <img
                        src={`./data/manuals/${meta.id}/${currentPageMeta.file}`}
                        alt={`${meta.title} 第 ${page} 页`}
                        className="w-full border border-line bg-white shadow-sm"
                      />
                    </div>
                  )}
                </div>
              )}
            </section>
          )}
        </div>
      </div>

      {/* 移动端底部拇指热区悬浮操作岛 */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-surface/95 backdrop-blur border-t border-line px-3 pt-2.5 pb-safe">
        <div className="flex items-center gap-2 max-w-md mx-auto">
          <button
            type="button"
            onClick={() => {
              if (!meta.hasGuide) {
                openEditModal("ocr.md");
              } else {
                setMode(mode === "guide" ? "scan" : "guide");
              }
            }}
            className="flex-1 h-11 border border-line-strong bg-surface text-ink text-xs font-medium inline-flex items-center justify-center gap-1.5"
          >
            {meta.hasGuide ? (
              mode === "guide" ? (
                <>
                  <FileImage className="w-4 h-4" />
                  <span>对照原图</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4 text-vermilion" />
                  <span>精编速查</span>
                </>
              )
            ) : (
              <>
                <Edit3 className="w-4 h-4" />
                <span>本页纠错</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => setShowAiModal(true)}
            className="flex-[1.35] h-11 bg-vermilion text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
          >
            <Bot className="w-4 h-4" />
            <span>一键问 AI</span>
          </button>
          <button
            type="button"
            onClick={() => openEditModal(mode === "scan" ? "ocr.md" : "guide.md")}
            aria-label="纠错"
            className="w-11 h-11 border border-line bg-surface-low text-ink inline-flex items-center justify-center shrink-0"
          >
            <Edit3 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 移动端目录抽屉 */}
      {showMobileToc && (
        <div className="fixed inset-0 z-50 bg-ink/50 backdrop-blur-[2px] flex justify-end lg:hidden">
          <div className="w-[82%] max-w-xs h-full bg-surface border-l border-line flex flex-col">
            <div className="px-4 h-[52px] border-b border-line flex items-center justify-between">
              <span className="font-mono text-xs uppercase tracking-wider text-ink">
                目录与关键页
              </span>
              <button
                type="button"
                onClick={() => setShowMobileToc(false)}
                className="p-1.5 text-ink-muted hover:text-ink"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-5">
              {meta.keyPages.length > 0 && (
                <div>
                  <p className="font-mono text-[10px] text-ink-muted mb-2">故障与面板页</p>
                  <div className="flex flex-wrap gap-1.5">
                    {meta.keyPages.map((kp) => (
                      <button
                        key={kp}
                        type="button"
                        onClick={() => {
                          setMode("scan");
                          setPage(kp);
                          setShowMobileToc(false);
                        }}
                        className="font-mono text-[11px] px-2.5 py-1 bg-vermilion-tint text-vermilion-ink border border-vermilion/25 tabular-nums"
                      >
                        P.{String(kp).padStart(2, "0")}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {meta.toc.length > 0 && (
                <div className="space-y-1">
                  <p className="font-mono text-[10px] text-ink-muted mb-2">原书目录</p>
                  {meta.toc.map((item) => (
                    <button
                      key={`${item.title}-${item.page}`}
                      type="button"
                      onClick={() => {
                        setMode("scan");
                        setPage(item.page);
                        setShowMobileToc(false);
                      }}
                      className="w-full text-left px-3 py-2 border border-line bg-surface-low text-xs flex items-center justify-between gap-2"
                    >
                      <span className="truncate">{item.title}</span>
                      <span className="font-mono text-[10px] text-vermilion-ink tabular-nums">
                        P.{String(item.page).padStart(2, "0")}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 弹窗 1：贴纸二维码（纯前端 qrcode 生成 PNG / 浏览器直接打印） */}
      {showQr && (
        <div className="fixed inset-0 z-50 bg-ink/55 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-surface border border-line max-w-md w-full p-6 relative">
            <button
              type="button"
              onClick={() => setShowQr(false)}
              className="absolute right-4 top-4 p-1.5 text-ink-muted hover:text-ink"
            >
              <X className="w-4 h-4" />
            </button>
            <p className="font-mono text-[10px] uppercase tracking-wider text-vermilion">
              ARCHIVE TAG · QR STICKER
            </p>
            <h3 className="font-display font-bold text-lg text-ink mt-1">电器背面贴纸二维码</h3>
            <p className="text-xs text-ink-muted mt-1">
              纯浏览器生成，打印贴在设备侧面或背面，手机系统相机一扫直达本说明书。
            </p>

            {/* 风格切换 */}
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => switchStickerTheme("dark")}
                className={`py-2 px-3 text-xs border transition ${
                  stickerTheme === "dark"
                    ? "bg-terminal text-white border-terminal"
                    : "bg-surface text-ink border-line hover:border-ink"
                }`}
              >
                炭黑铭牌
              </button>
              <button
                type="button"
                onClick={() => switchStickerTheme("light")}
                className={`py-2 px-3 text-xs border transition ${
                  stickerTheme === "light"
                    ? "bg-ink text-white border-ink"
                    : "bg-surface text-ink border-line hover:border-ink"
                }`}
              >
                Braun 经典白
              </button>
            </div>

            {/* 裁切预览画布 */}
            <div className="mt-4 p-5 bg-drafting-grid border border-line flex items-center justify-center">
              <div
                id="qr-sticker-print-area"
                className={`w-full max-w-[300px] p-4 border-2 border-dashed flex items-center gap-3.5 ${
                  stickerTheme === "dark"
                    ? "bg-terminal text-white border-terminal-border"
                    : "bg-surface text-ink border-line-strong"
                }`}
              >
                {qrDataUrl && (
                  <img
                    src={qrDataUrl}
                    alt="说明书二维码"
                    className="w-24 h-24 shrink-0 border border-current/15"
                  />
                )}
                <div className="min-w-0">
                  <p
                    className={`font-mono text-[9px] tracking-wider uppercase ${
                      stickerTheme === "dark" ? "text-vermilion-bright" : "text-vermilion"
                    }`}
                  >
                    InstructionBook
                  </p>
                  <p className="text-sm font-bold leading-snug mt-0.5 truncate">
                    {meta.brand} · {meta.category}
                  </p>
                  <p
                    className={`font-mono text-[10px] mt-1 truncate tabular-nums ${
                      stickerTheme === "dark" ? "text-terminal-muted" : "text-ink-muted"
                    }`}
                  >
                    {selectedModel || meta.models.slice(0, 2).join(" / ") || meta.id}
                  </p>
                  <p
                    className={`text-[10px] mt-2 ${
                      stickerTheme === "dark" ? "text-white/75" : "text-ink-muted"
                    }`}
                  >
                    扫码查故障与说明
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2">
              <a
                href={qrDataUrl}
                download={`${selectedModel || meta.id}-qr.png`}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 bg-vermilion hover:bg-vermilion-ink text-white text-xs font-medium transition"
              >
                <Download className="w-3.5 h-3.5" />
                下载二维码 PNG
              </a>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 border border-line bg-surface hover:border-ink text-ink text-xs font-medium transition"
              >
                <Printer className="w-3.5 h-3.5" />
                直接打印
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 弹窗 2：零成本 AI 说明书问答 */}
      {showAiModal && (
        <div className="fixed inset-0 z-50 bg-ink/55 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-surface border border-line max-w-md w-full overflow-hidden">
            <div className="bg-terminal text-white px-5 py-4 flex items-center justify-between border-b border-terminal-border">
              <div>
                <p className="font-mono text-[10px] text-vermilion-bright uppercase tracking-wider">
                  ZERO-COST AI PACKAGER
                </p>
                <h3 className="font-display font-bold text-base flex items-center gap-2 mt-0.5">
                  <Bot className="w-4 h-4" />
                  一键打包去问免费 AI
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAiModal(false)}
                className="p-1.5 text-terminal-muted hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5">
              {selectedModel && (
                <div className="mb-3 px-3 py-1.5 bg-surface-low border border-line flex items-center justify-between text-xs">
                  <span className="text-ink-muted">已锁定设备型号</span>
                  <span className="font-mono font-semibold text-ink tabular-nums">
                    {selectedModel}
                  </span>
                </div>
              )}
              <p className="text-xs text-ink-muted leading-relaxed">
                为保持站点永久零成本，点击下方按钮会打包「你的问题 + 本说明书原文」，粘贴到你常用的免费 AI 即可精准解答。
              </p>
              <textarea
                rows={3}
                value={aiQuestion}
                onChange={(e) => setAiQuestion(e.target.value)}
                placeholder="输入问题，如：屏幕显示 E1 是什么意思？怎么开启童锁？"
                className="mt-3 w-full bg-surface-low border border-line p-3 text-sm focus:border-ink focus:outline-none"
              />
              <button
                type="button"
                onClick={copyForAi}
                className="mt-3 w-full inline-flex items-center justify-center gap-1.5 py-2.5 bg-vermilion hover:bg-vermilion-ink text-white text-xs font-semibold transition"
              >
                {copiedAi ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copiedAi ? "已复制提问与说明书上下文" : "一键复制问题 + 说明书原文"}
              </button>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
                {[
                  { name: "DeepSeek", url: "https://chat.deepseek.com/" },
                  { name: "豆包", url: "https://www.doubao.com/" },
                  { name: "Kimi", url: "https://kimi.moonshot.cn/" },
                ].map((ai) => (
                  <a
                    key={ai.name}
                    href={ai.url}
                    target="_blank"
                    rel="noreferrer"
                    className="py-2 border border-line bg-surface-low hover:border-ink text-ink font-medium transition"
                  >
                    {ai.name}
                  </a>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 弹窗 3：左图右文 OCR 纠错 / 完善精编版 */}
      {showEditModal && (
        <div className="fixed inset-0 z-50 bg-ink/60 backdrop-blur-[2px] flex items-center justify-center p-3">
          <div className="bg-surface border border-line max-w-5xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3 border-b border-line bg-surface-low flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-vermilion" />
                <h3 className="font-semibold text-ink text-sm sm:text-base">
                  {editTarget === "guide.md"
                    ? "编写 / 完善精编版 (guide.md)"
                    : `第 ${page} 页左图右文 OCR 纠错`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                className="p-1.5 text-ink-muted hover:text-ink"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
              {currentPageMeta && (
                <div className="bg-surface-high border border-line p-2 overflow-auto max-h-[58vh]">
                  <img
                    src={`./data/manuals/${meta.id}/${currentPageMeta.file}`}
                    alt={`第 ${page} 页原图`}
                    className="w-full bg-white"
                  />
                </div>
              )}
              <div className="flex flex-col gap-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-medium text-ink-muted">
                    {editTarget === "guide.md"
                      ? "支持标准 Markdown 表格（可一键复制 OCR + 精编模板）："
                      : "修正本页识别有误的文字或故障代码（如 E1S → E15）："}
                  </label>
                  {editTarget === "guide.md" && ocrMd && (
                    <button
                      type="button"
                      onClick={copyCuratePrompt}
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-vermilion-tint text-vermilion-ink border border-vermilion/25 text-[11px] font-medium hover:bg-vermilion hover:text-white transition"
                    >
                      {copiedPrompt ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      {copiedPrompt ? "已复制提示词" : "复制 OCR + 精编模板"}
                    </button>
                  )}
                </div>
                <textarea
                  value={editText}
                  onChange={(e) => setEditText(e.target.value)}
                  rows={14}
                  className="flex-1 w-full bg-surface-low border border-line p-3 font-mono text-xs sm:text-[13px] focus:border-ink focus:outline-none"
                />
                <input
                  type="text"
                  value={editSummary}
                  onChange={(e) => setEditSummary(e.target.value)}
                  placeholder="简要说明修改了什么"
                  className="w-full bg-surface-low border border-line px-3 py-2 text-xs focus:border-ink focus:outline-none"
                />
              </div>
            </div>

            <div className="px-5 py-3 border-t border-line bg-surface-low flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs">
                {editStatus.type === "ok" && (
                  <span className="text-ok font-medium">{editStatus.msg}</span>
                )}
                {editStatus.type === "err" && (
                  <span className="text-vermilion-ink font-medium">{editStatus.msg}</span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={`https://github.com/${GITHUB_REPO}/edit/main/data/manuals/${meta.id}/${editTarget}`}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-2 border border-line bg-surface hover:border-ink text-xs font-medium text-ink transition"
                >
                  在 GitHub 直接编辑
                </a>
                <button
                  type="button"
                  disabled={editStatus.type === "loading"}
                  onClick={submitCommunityEdit}
                  className="px-4 py-2 bg-vermilion hover:bg-vermilion-ink text-white text-xs font-medium disabled:opacity-50 transition"
                >
                  {editStatus.type === "loading"
                    ? "提交中..."
                    : workerUrl
                    ? "免登录提交审核 PR"
                    : "复制内容去提 PR"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
