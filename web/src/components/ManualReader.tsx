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
  Copy,
  Edit3,
  FileImage,
  List,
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
  workerUrl?: string;
  onBack: () => void;
}

const GITHUB_REPO = "roc-zjp/InstructionBook";

export const ManualReader: React.FC<ManualReaderProps> = ({
  manualId,
  initialPage,
  workerUrl,
  onBack,
}) => {
  const [meta, setMeta] = useState<ManualMeta | null>(null);
  const [guideMd, setGuideMd] = useState<string>("");
  const [ocrMd, setOcrMd] = useState<string>("");
  const [mode, setMode] = useState<"guide" | "scan">("scan");
  const [page, setPage] = useState<number>(initialPage && initialPage > 0 ? initialPage : 1);
  const [zoom, setZoom] = useState<number>(100);
  const [showToc, setShowToc] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [showAiModal, setShowAiModal] = useState(false);
  const [aiQuestion, setAiQuestion] = useState("");
  const [copiedAi, setCopiedAi] = useState(false);

  // 单页众包纠错弹窗状态
  const [showEditModal, setShowEditModal] = useState(false);
  const [editTarget, setEditTarget] = useState<"ocr.md" | "guide.md">("ocr.md");
  const [editText, setEditText] = useState("");
  const [editSummary, setEditSummary] = useState("");
  const [editStatus, setEditStatus] = useState<{ type: "idle" | "loading" | "ok" | "err"; msg?: string }>({
    type: "idle",
  });

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const metaRes = await fetch(`./data/manuals/${manualId}/meta.json`);
      if (!metaRes.ok) return;
      const m: ManualMeta = await metaRes.json();
      if (cancelled) return;
      setMeta(m);

      // 若指定了具体页码（如搜索命中第 13 页），直接打开扫描件该页；否则有精编版优先看精编版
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
  }, [manualId, initialPage]);

  const ocrPageMap = useMemo(() => parseOcrPages(ocrMd), [ocrMd]);

  const { guideHtml, guideSections } = useMemo(() => {
    if (!guideMd) return { guideHtml: "", guideSections: [] as { id: string; title: string }[] };
    // 将 guide.md 中的相对路径 ./figures/xxx.webp 重写为可访问的静态数据路径
    const rewritten = guideMd.replace(
      /!\[([^\]]*)\]\((?:\.\/)?(figures\/[^)]+)\)/g,
      `![$1](./data/manuals/${manualId}/$2)`
    );
    const sections: { id: string; title: string }[] = [];
    let html = marked.parse(rewritten) as string;
    let idx = 0;
    html = html.replace(/<h2>(.*?)<\/h2>/g, (_m, inner) => {
      idx += 1;
      const id = `guide-sec-${idx}`;
      const plainTitle = String(inner).replace(/<[^>]+>/g, "").replace(/（对应扫描件.*?）/g, "").trim();
      sections.push({ id, title: plainTitle });
      return `<h2 id="${id}">${inner}</h2>`;
    });
    return { guideHtml: html, guideSections: sections };
  }, [guideMd, manualId]);

  const [copiedPrompt, setCopiedPrompt] = useState(false);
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

  const openQrModal = async () => {
    const shareUrl = window.location.href;
    const dataUrl = await QRCode.toDataURL(shareUrl, { width: 280, margin: 2 });
    setQrDataUrl(dataUrl);
    setShowQr(true);
  };

  const copyForAi = async () => {
    if (!meta) return;
    const context = guideMd
      ? guideMd
      : `【第 ${page} 页 OCR 原文】\n${ocrPageMap[page] || ""}\n\n【全本 OCR 摘录】\n${ocrMd.slice(0, 5500)}`;
    const prompt = [
      `你是一位专业的家电维修与使用顾问。请严格根据下面这份《${meta.title}》（适用型号：${meta.models.join(" / ")}）的内容回答我的问题，不要编造说明书里没有的参数。`,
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
      // 只替换当前页锚点内容
      const pageRegex = new RegExp(`(<!--\\s*page:\\s*${page}[^>]*-->\\s*\\n)([\\s\\S]*?)(?=\\n<!--\\s*page:|$)`);
      if (pageRegex.test(ocrMd)) {
        finalContent = ocrMd.replace(pageRegex, `$1${editText.trim()}\n`);
      }
    }

    if (!workerUrl) {
      await navigator.clipboard.writeText(finalContent);
      setEditStatus({
        type: "ok",
        msg: "已复制修改后的内容！当前未配置 Worker，你可以直接点击下方按钮在 GitHub 上粘贴提交 PR。",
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
      setEditStatus({ type: "ok", msg: `已自动生成纠错 PR #${data.prNumber}，感谢你的贡献！` });
    } catch (e: unknown) {
      setEditStatus({ type: "err", msg: e instanceof Error ? e.message : "提交失败" });
    }
  };

  if (!meta) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-16 text-center text-slate-500">
        正在加载说明书...
      </div>
    );
  }

  const currentPageMeta = meta.pages[page - 1];

  return (
    <div className="max-w-5xl mx-auto px-3 sm:px-4 pb-20">
      {/* Top Sticky Action Bar */}
      <div className="sticky top-0 z-20 bg-slate-50/95 backdrop-blur border-b border-slate-200/80 py-2.5 mb-4">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-200/70 transition"
          >
            <ArrowLeft className="w-4 h-4" />
            返回
          </button>

          {/* Dual-Mode Toggle */}
          <div className="inline-flex bg-slate-200/80 p-1 rounded-xl">
            {meta.hasGuide && (
              <button
                type="button"
                onClick={() => setMode("guide")}
                className={`inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs sm:text-sm font-medium transition ${
                  mode === "guide" ? "bg-white text-teal-800 shadow-sm" : "text-slate-600"
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                精编速查版
              </button>
            )}
            <button
              type="button"
              onClick={() => setMode("scan")}
              className={`inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs sm:text-sm font-medium transition ${
                mode === "scan" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"
              }`}
            >
              <FileImage className="w-3.5 h-3.5" />
              高清扫描件 ({meta.pageCount}页)
            </button>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setShowAiModal(true)}
              title="一键复制去问免费 AI"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 transition"
            >
              <Bot className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">问 AI</span>
            </button>
            <button
              type="button"
              onClick={openQrModal}
              title="生成贴纸二维码"
              className="p-2 rounded-xl bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100 transition"
            >
              <QrCode className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Header Meta Card */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 shadow-sm ring-1 ring-slate-200/80 mb-4">
        <div className="flex flex-wrap items-center gap-2 mb-1.5">
          <span className="px-2.5 py-0.5 rounded-md bg-teal-50 text-teal-800 text-xs font-semibold">
            {meta.brand}
          </span>
          <span className="px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-700 text-xs font-medium">
            {meta.category}
          </span>
          <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 text-[11px] font-medium">
            已自动文档漂白 · OCR 平均置信度 {(meta.avgOcrConfidence * 100).toFixed(0)}%
          </span>
        </div>
        <h1 className="text-lg sm:text-xl font-bold text-slate-900">{meta.title}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-slate-500">适用型号：</span>
          {meta.models.map((m) => (
            <span
              key={m}
              className="px-2 py-0.5 rounded bg-slate-50 text-slate-700 font-mono text-xs ring-1 ring-slate-200"
            >
              {m}
            </span>
          ))}
        </div>

        {/* Quick Key-Pages / TOC Bar */}
        {(meta.toc.length > 0 || meta.keyPages.length > 0) && (
          <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-1.5">
            {meta.toc.length > 0 && (
              <button
                type="button"
                onClick={() => setShowToc(!showToc)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-medium hover:bg-slate-200"
              >
                <List className="w-3.5 h-3.5" />
                章节目录 ({meta.toc.length})
              </button>
            )}
            {meta.keyPages.slice(0, 6).map((kp) => (
              <button
                key={kp}
                type="button"
                onClick={() => {
                  setMode("scan");
                  setPage(kp);
                }}
                className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-900 text-xs font-medium ring-1 ring-amber-200/70 hover:bg-amber-100 transition"
              >
                🔑 故障/面板 · 第 {kp} 页
              </button>
            ))}
          </div>
        )}

        {/* Collapsible TOC */}
        {showToc && meta.toc.length > 0 && (
          <div className="mt-3 p-3 rounded-xl bg-slate-50 ring-1 ring-slate-200/80 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {meta.toc.map((item) => (
              <button
                key={`${item.title}-${item.page}`}
                type="button"
                onClick={() => {
                  setMode("scan");
                  setPage(item.page);
                  setShowToc(false);
                }}
                className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-white hover:bg-teal-50 text-left text-xs transition ring-1 ring-slate-200/60"
              >
                <span className="font-medium text-slate-800">{item.title}</span>
                <span className="text-teal-700 font-mono">P.{item.page}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* MODE 1: 全章精编版 */}
      {mode === "guide" && meta.hasGuide && (
        <div className="bg-white rounded-2xl p-5 sm:p-8 shadow-sm ring-1 ring-slate-200/80">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 mb-4 border-b border-slate-100">
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-800 bg-amber-50 px-3 py-1 rounded-full">
              <Sparkles className="w-3.5 h-3.5" />
              全章图文精编版 · 保留完整参数、安装、功能、防冻与故障表
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => openEditModal("guide.md")}
                className="inline-flex items-center gap-1 text-xs text-slate-600 hover:text-teal-700 px-2.5 py-1 rounded-lg bg-slate-100"
              >
                <Edit3 className="w-3.5 h-3.5" />
                补充/完善精编版
              </button>
              <button
                type="button"
                onClick={() => setMode("scan")}
                className="inline-flex items-center gap-1 text-xs text-teal-700 font-medium px-2.5 py-1 rounded-lg bg-teal-50"
              >
                <FileImage className="w-3.5 h-3.5" />
                对照原图扫描件
              </button>
            </div>
          </div>

          {guideSections.length > 0 && (
            <div className="mb-5 flex flex-wrap items-center gap-1.5 pb-3 border-b border-slate-100">
              <span className="text-xs text-slate-400 mr-1">章节直达：</span>
              {guideSections.map((sec) => (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => {
                    document.getElementById(sec.id)?.scrollIntoView({ behavior: "smooth", block: "start" });
                  }}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-teal-50 hover:text-teal-800 text-xs font-medium text-slate-700 transition"
                >
                  {sec.title}
                </button>
              ))}
            </div>
          )}

          <div className="guide-prose" dangerouslySetInnerHTML={{ __html: guideHtml }} />
        </div>
      )}

      {/* MODE 2: 高清漂白扫描件阅读器 */}
      {mode === "scan" && (
        <div className="space-y-3">
          {/* Reader Toolbar */}
          <div className="bg-white rounded-2xl px-3.5 py-2.5 shadow-sm ring-1 ring-slate-200/80 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="p-1.5 rounded-lg bg-slate-100 text-slate-700 disabled:opacity-40 hover:bg-slate-200"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <select
                value={page}
                onChange={(e) => setPage(Number(e.target.value))}
                className="px-2.5 py-1 rounded-lg bg-slate-50 ring-1 ring-slate-200 text-xs font-medium text-slate-800"
              >
                {meta.pages.map((p) => (
                  <option key={p.page} value={p.page}>
                    第 {p.page} / {meta.pageCount} 页
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={page >= meta.pageCount}
                onClick={() => setPage((p) => Math.min(meta.pageCount, p + 1))}
                className="p-1.5 rounded-lg bg-slate-100 text-slate-700 disabled:opacity-40 hover:bg-slate-200"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(70, z - 20))}
                className="p-1.5 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200"
                title="缩小"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="text-xs font-mono text-slate-600 w-10 text-center">{zoom}%</span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(200, z + 20))}
                className="p-1.5 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200"
                title="放大"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => openEditModal("ocr.md")}
                className="ml-1 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-teal-50 hover:text-teal-800 text-xs font-medium text-slate-700 transition"
              >
                <Edit3 className="w-3.5 h-3.5" />
                本页纠错
              </button>
              {!meta.hasGuide && (
                <button
                  type="button"
                  onClick={() => openEditModal("guide.md")}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-xs font-medium text-amber-900 transition"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  写精编版
                </button>
              )}
            </div>
          </div>

          {/* Image Stage */}
          <div className="bg-slate-200/70 rounded-2xl p-2 sm:p-4 overflow-auto ring-1 ring-slate-200">
            {currentPageMeta && (
              <div className="mx-auto transition-all" style={{ width: `${zoom}%`, maxWidth: "1000px" }}>
                <img
                  src={`./data/manuals/${meta.id}/${currentPageMeta.file}`}
                  alt={`${meta.title} 第 ${page} 页`}
                  className="w-full rounded-xl shadow-md bg-white"
                />
              </div>
            )}
          </div>

          {/* Page Thumbnail Strip */}
          <div className="flex gap-2 overflow-x-auto pb-2 pt-1">
            {meta.pages.map((p) => (
              <button
                key={p.page}
                type="button"
                onClick={() => setPage(p.page)}
                className={`shrink-0 w-14 rounded-lg overflow-hidden ring-2 transition ${
                  p.page === page ? "ring-teal-600 shadow-sm" : "ring-transparent opacity-70 hover:opacity-100"
                }`}
              >
                <img
                  src={`./data/manuals/${meta.id}/${p.file}`}
                  alt={`第 ${p.page} 页`}
                  loading="lazy"
                  className="w-full h-18 object-cover bg-white"
                />
                <div className="text-[10px] text-center py-0.5 bg-white font-mono text-slate-600">
                  {p.page}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* QR Code Sticker Modal */}
      {showQr && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 text-center shadow-xl relative">
            <button
              type="button"
              onClick={() => setShowQr(false)}
              className="absolute right-3 top-3 p-1.5 rounded-full text-slate-400 hover:bg-slate-100"
            >
              <X className="w-4 h-4" />
            </button>
            <h3 className="font-bold text-slate-900 text-base">家电说明书贴纸二维码</h3>
            <p className="text-xs text-slate-500 mt-1">保存图片打印贴在电器背面，以后扫码直达本说明书</p>
            {qrDataUrl && <img src={qrDataUrl} alt="二维码" className="mx-auto my-4 w-52 h-52 rounded-xl ring-1 ring-slate-200" />}
            <p className="text-sm font-semibold text-slate-800">{meta.brand} · {meta.category}</p>
            <p className="text-xs text-slate-500 font-mono mt-0.5">{meta.models.slice(0, 2).join(" / ")}</p>
            <a
              href={qrDataUrl}
              download={`${meta.id}-qr.png`}
              className="mt-4 inline-flex items-center justify-center w-full py-2.5 rounded-xl bg-teal-700 text-white text-sm font-medium hover:bg-teal-800"
            >
              下载二维码图片
            </a>
          </div>
        </div>
      )}

      {/* Zero-Cost AI Assistant Modal */}
      {showAiModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-xl relative">
            <button
              type="button"
              onClick={() => setShowAiModal(false)}
              className="absolute right-3 top-3 p-1.5 rounded-full text-slate-400 hover:bg-slate-100"
            >
              <X className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-teal-800 font-bold text-base">
              <Bot className="w-5 h-5" />
              零成本 AI 说明书问答
            </div>
            <p className="text-xs text-slate-500 mt-1">
              为保持网站永久免费，点击下方按钮会自动打包「你的问题 + 本说明书原文」，直接粘贴到你常用的免费 AI 即可精准解答。
            </p>
            <textarea
              rows={3}
              value={aiQuestion}
              onChange={(e) => setAiQuestion(e.target.value)}
              placeholder="输入你的问题，例如：屏幕显示 E1 是什么意思？怎么开启童锁？"
              className="mt-3 w-full rounded-xl bg-slate-50 ring-1 ring-slate-200 p-3 text-sm focus:ring-2 focus:ring-teal-600 focus:outline-none"
            />
            <button
              type="button"
              onClick={copyForAi}
              className="mt-3 w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 transition"
            >
              {copiedAi ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copiedAi ? "已复制提问与说明书上下文！" : "一键复制问题 + 说明书原文"}
            </button>
            <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
              <a
                href="https://chat.deepseek.com/"
                target="_blank"
                rel="noreferrer"
                className="py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium"
              >
                去问 DeepSeek
              </a>
              <a
                href="https://www.doubao.com/"
                target="_blank"
                rel="noreferrer"
                className="py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium"
              >
                去问豆包
              </a>
              <a
                href="https://kimi.moonshot.cn/"
                target="_blank"
                rel="noreferrer"
                className="py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium"
              >
                去问 Kimi
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Community Single-Page Correction Modal (左图右文) */}
      {showEditModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-3">
          <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-teal-700" />
                <h3 className="font-bold text-slate-900 text-sm sm:text-base">
                  {editTarget === "guide.md" ? "编写/完善精编速查版 (guide.md)" : `第 ${page} 页左图右文 OCR 纠错`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                className="p-1.5 rounded-full text-slate-400 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
              {currentPageMeta && (
                <div className="bg-slate-100 rounded-xl p-2 overflow-auto max-h-[55vh]">
                  <img
                    src={`./data/manuals/${meta.id}/${currentPageMeta.file}`}
                    alt={`第 ${page} 页原图`}
                    className="w-full rounded-lg"
                  />
                </div>
              )}
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-medium text-slate-600">
                    {editTarget === "guide.md"
                      ? "支持标准 Markdown 表格（可一键复制 OCR+模板去免费 AI 生成后粘贴）："
                      : "修改本页识别有误的文字或故障代码（如把 E1S 改为 E15）："}
                  </label>
                  {editTarget === "guide.md" && ocrMd && (
                    <button
                      type="button"
                      onClick={copyCuratePrompt}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-teal-50 text-teal-800 hover:bg-teal-100 text-[11px] font-medium transition"
                    >
                      {copiedPrompt ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      {copiedPrompt ? "已复制 OCR + 精编模板提示词" : "一键复制 OCR + 精编模板去问免费 AI"}
                    </button>
                  )}
                </div>
                <textarea
                  value={editText}
                  onChange={(e) => setEditText(e.target.value)}
                  rows={14}
                  className="flex-1 w-full rounded-xl bg-slate-50 ring-1 ring-slate-200 p-3 font-mono text-xs sm:text-sm focus:ring-2 focus:ring-teal-600 focus:outline-none"
                />
                <input
                  type="text"
                  value={editSummary}
                  onChange={(e) => setEditSummary(e.target.value)}
                  placeholder="简要说明修改了什么"
                  className="w-full rounded-xl bg-slate-50 ring-1 ring-slate-200 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs">
                {editStatus.type === "ok" && <span className="text-emerald-700 font-medium">{editStatus.msg}</span>}
                {editStatus.type === "err" && <span className="text-rose-600 font-medium">{editStatus.msg}</span>}
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={`https://github.com/${GITHUB_REPO}/edit/main/data/manuals/${meta.id}/${editTarget}`}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-2 rounded-xl bg-white ring-1 ring-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  在 GitHub 直接编辑
                </a>
                <button
                  type="button"
                  disabled={editStatus.type === "loading"}
                  onClick={submitCommunityEdit}
                  className="px-4 py-2 rounded-xl bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 disabled:opacity-50"
                >
                  {editStatus.type === "loading" ? "提交中..." : workerUrl ? "免登录提交审核 PR" : "复制内容去提 PR"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
