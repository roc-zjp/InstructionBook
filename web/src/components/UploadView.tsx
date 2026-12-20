import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  FileUp,
  Plus,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import type { SearchIndex, TaxonomyEntry } from "../types";

/** 可搜索且支持显式「+ 新增」的品牌/分类组合框（替代容易误解的原生 datalist） */
interface TaxonomyComboboxProps {
  label: string;
  noun: string;
  placeholder: string;
  value: string;
  options: TaxonomyEntry[];
  onChange: (value: string) => void;
}

const TaxonomyCombobox: React.FC<TaxonomyComboboxProps> = ({
  label,
  noun,
  placeholder,
  value,
  options,
  onChange,
}) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, []);

  const trimmed = value.trim();
  const q = trimmed.toLowerCase();

  const exact = useMemo(
    () => (q ? options.find((o) => o.name.toLowerCase() === q) : undefined),
    [options, q]
  );

  const aliasHit = useMemo(
    () =>
      q && !exact
        ? options.find((o) => o.aliases.some((a) => a.toLowerCase() === q))
        : undefined,
    [options, q, exact]
  );

  const filtered = useMemo(() => {
    if (!q) return options;
    return options.filter(
      (o) =>
        o.name.toLowerCase().includes(q) ||
        o.aliases.some((a) => a.toLowerCase().includes(q))
    );
  }, [options, q]);

  const canCreate = Boolean(trimmed) && !exact && !aliasHit;

  return (
    <div ref={rootRef} className="relative">
      <label className="block text-xs font-medium text-ink mb-1.5">
        {label} * <span className="text-ink-subtle font-normal">（输入可搜索或新增）</span>
      </label>
      <div className="relative flex items-center">
        <input
          type="text"
          required
          value={value}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          placeholder={placeholder}
          autoComplete="off"
          className="w-full h-11 bg-surface-low border border-line pl-3 pr-14 text-sm focus:border-ink focus:bg-surface focus:outline-none transition"
        />
        <div className="absolute right-2 flex items-center gap-0.5">
          {value && (
            <button
              type="button"
              onClick={() => {
                onChange("");
                setOpen(true);
              }}
              aria-label={`清空${noun}`}
              className="p-1 text-ink-subtle hover:text-ink transition"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-label={`展开${noun}列表`}
            className="p-1 text-ink-subtle hover:text-ink transition"
          >
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
          </button>
        </div>
      </div>

      {/* 下拉候选与显式「+ 新增」操作 */}
      {open && (
        <div className="absolute left-0 right-0 top-[calc(100%+4px)] z-30 bg-surface border border-line-strong shadow-lg max-h-60 overflow-y-auto">
          {canCreate && (
            <button
              type="button"
              onClick={() => {
                onChange(trimmed);
                setOpen(false);
              }}
              className="w-full px-3 py-2.5 text-left text-xs bg-vermilion-tint/60 hover:bg-vermilion-tint text-vermilion-ink border-b border-line flex items-center gap-2 transition"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span className="font-medium">新增{noun}「{trimmed}」</span>
              <span className="ml-auto font-mono text-[10px] opacity-75 shrink-0">随 PR 审核</span>
            </button>
          )}

          {filtered.length > 0 ? (
            filtered.slice(0, 20).map((item) => (
              <button
                key={item.name}
                type="button"
                onClick={() => {
                  onChange(item.name);
                  setOpen(false);
                }}
                className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 hover:bg-surface-low transition ${
                  item.name === value ? "bg-surface-low font-semibold text-ink" : "text-ink"
                }`}
              >
                <span>{item.name}</span>
                {item.aliases.length > 0 && (
                  <span className="font-mono text-[10px] text-ink-subtle truncate max-w-[140px]">
                    {item.aliases.slice(0, 2).join(" / ")}
                  </span>
                )}
              </button>
            ))
          ) : !canCreate ? (
            <div className="px-3 py-3 text-xs text-ink-muted">输入名称即可新增{noun}</div>
          ) : null}
        </div>
      )}

      {/* 状态提示 */}
      {aliasHit && (
        <p className="mt-1.5 text-[11px] text-blueprint font-mono">
          ✓ 将自动归一：{trimmed} → {aliasHit.name}
        </p>
      )}
      {canCreate && !open && (
        <p className="mt-1.5 text-[11px] text-vermilion-ink">
          + 将作为新{noun}「{trimmed}」随 PR 审核加入词表
        </p>
      )}
    </div>
  );
};

interface UploadViewProps {
  index: SearchIndex;
  workerUrl?: string;
  onBack: () => void;
}

interface CompressedFile {
  name: string;
  originalKB: number;
  compressedKB: number;
  base64: string;
  previewUrl: string;
}

const GITHUB_REPO = "roc-zjp/InstructionBook";
const MAX_FILES = 60;
const MAX_TOTAL_MB = 15;

/** 在浏览器本地把手机原图压缩成 <=1600px 的 WebP，省流量且剥离 EXIF 隐私 */
async function compressToWebp(file: File): Promise<CompressedFile> {
  const originalKB = Math.round(file.size / 1024);

  if (file.type === "application/pdf") {
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    return {
      name: file.name,
      originalKB,
      compressedKB: originalKB,
      base64,
      previewUrl: "",
    };
  }

  const bitmap = await createImageBitmap(file);
  const maxWidth = 1600;
  const scale = bitmap.width > maxWidth ? maxWidth / bitmap.width : 1;
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const dataUrl = canvas.toDataURL("image/webp", 0.8);
  const base64 = dataUrl.split(",")[1] || "";
  const compressedKB = Math.round((base64.length * 3) / 4 / 1024);

  return {
    name: file.name.replace(/\.[^.]+$/, ".webp"),
    originalKB,
    compressedKB,
    base64,
    previewUrl: dataUrl,
  };
}

export const UploadView: React.FC<UploadViewProps> = ({ index, workerUrl, onBack }) => {
  const [brand, setBrand] = useState("");
  const [category, setCategory] = useState("");
  const [title, setTitle] = useState("");
  const [modelsInput, setModelsInput] = useState("");
  const [quality, setQuality] = useState<"official_pdf" | "scanned" | "photo">("photo");
  const [files, setFiles] = useState<CompressedFile[]>([]);
  const [compressing, setCompressing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; msg: string; prUrl?: string } | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files || []);
    if (!selected.length) return;
    setResult(null);

    if (files.length + selected.length > MAX_FILES) {
      setResult({ ok: false, msg: `单次最多上传 ${MAX_FILES} 页，当前已选 ${files.length} 页。` });
      e.target.value = "";
      return;
    }

    setCompressing(true);
    try {
      const processed: CompressedFile[] = [];
      for (const f of selected) {
        processed.push(await compressToWebp(f));
      }
      setFiles((prev) => [...prev, ...processed]);
      if (selected.some((f) => f.type === "application/pdf")) {
        setQuality("official_pdf");
      }
    } finally {
      setCompressing(false);
      e.target.value = "";
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!brand.trim() || !category.trim() || !title.trim() || files.length === 0) {
      setResult({ ok: false, msg: "请填写品牌、分类、标题并至少选择 1 张图片或 PDF。" });
      return;
    }

    const totalCompMB = files.reduce((acc, f) => acc + f.compressedKB, 0) / 1024;
    if (totalCompMB > MAX_TOTAL_MB) {
      setResult({
        ok: false,
        msg: `压缩后总体积约 ${totalCompMB.toFixed(1)} MB，超出单次 ${MAX_TOTAL_MB}MB 限制，请减少页数或分批上传。`,
      });
      return;
    }

    const models = modelsInput
      .split(/[,，/\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (!workerUrl) {
      const issueTitle = encodeURIComponent(`[投稿] ${brand} ${category} - ${title}`);
      const issueBody = encodeURIComponent(
        `### 说明书信息\n- **品牌**：${brand}\n- **分类**：${category}\n- **适用型号**：${models.join(", ") || "待补充"}\n\n> 请将说明书照片或 PDF 直接拖拽到此文本框中提交，GitHub Actions 会自动清洗、漂白并建索引。`
      );
      window.open(
        `https://github.com/${GITHUB_REPO}/issues/new?title=${issueTitle}&body=${issueBody}`,
        "_blank"
      );
      setResult({
        ok: true,
        msg: "当前站点未配置 Cloudflare Worker 地址，已为你打开预填好的 GitHub 投稿页面。",
      });
      return;
    }

    setSubmitting(true);
    setResult(null);
    try {
      const res = await fetch(`${workerUrl.replace(/\/$/, "")}/api/submit-manual`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          brand: brand.trim(),
          category: category.trim(),
          title: title.trim(),
          models,
          quality,
          files: files.map((f) => ({ name: f.name, base64: f.base64 })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "投稿失败");
      setResult({
        ok: true,
        msg: `投稿成功！已自动创建待审核 PR #${data.prNumber}，GitHub Actions 正在执行去 EXIF、漂白与 OCR 建索引。`,
        prUrl: data.prUrl,
      });
      setFiles([]);
    } catch (err: unknown) {
      setResult({ ok: false, msg: err instanceof Error ? err.message : "提交失败，请稍后重试" });
    } finally {
      setSubmitting(false);
    }
  };

  const totalOrigKB = files.reduce((acc, f) => acc + f.originalKB, 0);
  const totalCompKB = files.reduce((acc, f) => acc + f.compressedKB, 0);
  const savedPct =
    totalOrigKB > 0 ? Math.max(0, Math.round((1 - totalCompKB / totalOrigKB) * 100)) : 0;

  const step1Done = Boolean(brand.trim() && category.trim() && title.trim());
  const step2Done = files.length > 0;

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-10 py-6 sm:py-10">
      {/* 瑞士纸本报头与 3 步编号导轨 */}
      <div className="pb-6 border-b border-line flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs text-ink-muted hover:text-ink mb-3 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            返回目录索引
          </button>
          <p className="font-mono text-[11px] tracking-[0.06em] uppercase text-vermilion mb-1.5">
            NO LOGIN REQUIRED · WEBP + EXIF STRIPPED
          </p>
          <h1 className="font-serif font-bold text-2xl sm:text-[32px] tracking-tight text-ink">
            贡献一本新档案
          </h1>
          <p className="text-[14px] text-ink-muted mt-2 max-w-xl leading-relaxed">
            拆箱组装完别急着扔。上传照片或官网 PDF，浏览器本地先压缩去 EXIF 隐私，审核通过后永久开源共享。
          </p>
        </div>

        {/* 水平 3 步编号导轨 */}
        <ol className="flex items-center gap-2 sm:gap-3 text-xs shrink-0 overflow-x-auto no-scrollbar">
          {[
            { num: "01", label: "基础信息", done: step1Done, active: !step1Done },
            { num: "02", label: "影像压缩", done: step2Done, active: step1Done && !step2Done },
            { num: "03", label: "提交审核", done: Boolean(result?.ok), active: step1Done && step2Done },
          ].map((st, idx) => (
            <React.Fragment key={st.num}>
              <li
                className={`flex items-center gap-1.5 px-2.5 py-1.5 border shrink-0 ${
                  st.active
                    ? "bg-surface border-ink text-ink font-semibold"
                    : st.done
                    ? "bg-ok-tint border-ok/30 text-ok font-medium"
                    : "bg-surface-low border-line text-ink-muted"
                }`}
              >
                <span className="font-mono text-[10px] tabular-nums">{st.num}</span>
                <span>{st.label}</span>
              </li>
              {idx < 2 && <span className="text-line-strong font-mono text-xs">—</span>}
            </React.Fragment>
          ))}
        </ol>
      </div>

      {/* 左右双栏工作台（桌面 8:4） */}
      <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* 左侧主表单纸面 */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-8 bg-surface border border-line divide-y divide-line"
        >
          {/* 区块 01：基础档案信息 */}
          <div className="p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-mono text-[11px] uppercase tracking-wider text-ink font-semibold">
                01 · 基础档案信息
              </h2>
              <span className="font-mono text-[10px] text-ink-subtle">* 必填项</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <TaxonomyCombobox
                label="品牌"
                noun="品牌"
                placeholder="输入或选择，如：西门子、戴森"
                value={brand}
                options={index.taxonomy.brands}
                onChange={setBrand}
              />

              <TaxonomyCombobox
                label="产品分类"
                noun="分类"
                placeholder="输入或选择，如：洗碗机、空气炸锅"
                value={category}
                options={index.taxonomy.categories}
                onChange={setCategory}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-ink mb-1.5">说明书标题 *</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="例如：西门子全自动洗碗机 SC73M 系列使用说明书"
                className="w-full h-11 bg-surface-low border border-line px-3 text-sm focus:border-ink focus:bg-surface focus:outline-none transition"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-ink mb-1.5">
                适用型号铭牌{" "}
                <span className="text-ink-subtle font-normal">（支持一书多型号，逗号或空格分隔）</span>
              </label>
              <input
                type="text"
                value={modelsInput}
                onChange={(e) => setModelsInput(e.target.value)}
                placeholder="SC73M611TI, SC73M612TI, SC74M621TI"
                className="w-full h-11 bg-surface-low border border-line px-3 text-sm font-mono focus:border-ink focus:bg-surface focus:outline-none transition tabular-nums"
              />
            </div>
          </div>

          {/* 区块 02：影像上传与本地 WebP 压缩 */}
          <div className="p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-mono text-[11px] uppercase tracking-wider text-ink font-semibold">
                02 · 影像上传与本地压缩
              </h2>
              <span className="font-mono text-[10px] text-ink-muted tabular-nums">
                ≤{MAX_FILES} PAGES / ≤{MAX_TOTAL_MB}MB
              </span>
            </div>

            {/* 移动端双磁贴：直接拍照 vs 相册/PDF */}
            <div className="grid grid-cols-2 gap-3 sm:hidden">
              <label className="bg-terminal text-white p-4 flex flex-col justify-between min-h-[104px] border border-terminal-border cursor-pointer">
                <Camera className="w-5 h-5 text-vermilion-bright" />
                <div>
                  <p className="text-sm font-semibold">直接拍照</p>
                  <p className="text-[10px] text-terminal-muted mt-0.5">本地压 WebP 去 EXIF</p>
                </div>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  multiple
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
              <label className="bg-surface-low text-ink p-4 flex flex-col justify-between min-h-[104px] border border-dashed border-line-strong cursor-pointer">
                <FileUp className="w-5 h-5 text-ink" />
                <div>
                  <p className="text-sm font-semibold">相册 / PDF</p>
                  <p className="text-[10px] text-ink-muted mt-0.5">优先推荐官网 PDF</p>
                </div>
                <input
                  type="file"
                  multiple
                  accept="image/*,.pdf"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
            </div>

            {/* 桌面端工业风拖拽上传区 */}
            <label className="hidden sm:flex flex-col items-center justify-center border border-dashed border-line-strong hover:border-vermilion bg-surface-low hover:bg-vermilion-tint/25 py-10 px-6 cursor-pointer transition">
              <FileUp className="w-7 h-7 text-ink mb-2" />
              <span className="text-sm font-semibold text-ink">
                {compressing ? "正在浏览器本地压缩为 WebP..." : "点击选择多张照片或官网 PDF"}
              </span>
              <span className="text-xs text-ink-muted mt-1">
                支持 JPG/PNG/WebP/PDF · 单次 ≤{MAX_FILES} 页 / ≤{MAX_TOTAL_MB}MB · 推荐官网原版 PDF
              </span>
              <input
                type="file"
                multiple
                accept="image/*,.pdf"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>

            {/* 压缩前后对比条 & 缩略图预览 */}
            {files.length > 0 && (
              <div className="space-y-3">
                <div className="px-3.5 py-2.5 bg-ok-tint border border-ok/25 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-ok">
                    已选 {files.length} 页 · 浏览器本地 WebP 压缩完成（EXIF 定位已剥离）
                  </span>
                  <span className="font-mono text-ok font-semibold tabular-nums">
                    {totalOrigKB} KB → {totalCompKB} KB（-{savedPct}%）
                  </span>
                </div>

                <div className="grid grid-cols-4 sm:grid-cols-6 gap-2.5">
                  {files.map((f, idx) => (
                    <div
                      key={`${f.name}-${idx}`}
                      className="relative group border border-line bg-surface-low overflow-hidden"
                    >
                      {f.previewUrl ? (
                        <img src={f.previewUrl} alt={f.name} className="w-full h-20 object-cover" />
                      ) : (
                        <div className="w-full h-20 flex items-center justify-center font-mono text-xs text-blueprint bg-blueprint-tint">
                          PDF
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                        aria-label="删除此页"
                        className="absolute top-1 right-1 p-1 bg-ink/80 text-white hover:bg-vermilion transition"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                      <div className="text-[10px] text-center bg-surface border-t border-line py-0.5 font-mono text-ink-muted tabular-nums">
                        P.{String(idx + 1).padStart(2, "0")}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {result && (
              <div
                className={`p-3.5 border text-xs sm:text-sm flex items-start gap-2.5 ${
                  result.ok
                    ? "bg-ok-tint text-ok border-ok/30"
                    : "bg-vermilion-tint text-vermilion-onTint border-vermilion/30"
                }`}
              >
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p>{result.msg}</p>
                  {result.prUrl && (
                    <a
                      href={result.prUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 mt-1 font-semibold underline"
                    >
                      查看审核 PR 进度 <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* 底部提交栏 */}
          <div className="p-5 sm:p-6 bg-surface-low flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-ink-muted">
              {workerUrl
                ? "无需注册登录 · 提交后将通过 Cloudflare Worker 自动创建审核 PR"
                : "当前未配置 Worker 地址 · 将跳转预填好的 GitHub Issue 投稿页"}
            </p>
            <button
              type="submit"
              disabled={submitting || compressing}
              className="w-full sm:w-auto px-6 py-3 bg-vermilion hover:bg-vermilion-ink text-white text-xs sm:text-sm font-semibold disabled:opacity-50 transition inline-flex items-center justify-center gap-2 shrink-0"
            >
              <ShieldCheck className="w-4 h-4" />
              {submitting
                ? "正在提交审核 PR..."
                : workerUrl
                ? "提交审核队列（免登录）"
                : "前往 GitHub 提交投稿"}
            </button>
          </div>
        </form>

        {/* 右侧辅助边栏：深炭黑流水线 + 拍摄贴士 */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="bg-terminal text-white border border-terminal-border p-5">
            <p className="font-mono text-[10px] tracking-[0.08em] uppercase text-vermilion-bright mb-1">
              AUTOMATED PIPELINE
            </p>
            <h3 className="font-display font-bold text-base mb-4">投稿后自动处理流程</h3>
            <ol className="space-y-3 text-xs">
              {[
                { step: "01", title: "浏览器本地压缩 WebP", desc: "长边限制 1600px，省流量" },
                { step: "02", title: "彻底剥离 EXIF 隐私", desc: "不保留拍摄位置与设备信息" },
                { step: "03", title: "GitHub Actions 文档漂白", desc: "去灰底增强文字对比度" },
                { step: "04", title: "RapidOCR 离线建索引", desc: "生成可检索文本与质量报告" },
                { step: "05", title: "维护者一键 Merge 上线", desc: "永久开源托管，全网共享" },
              ].map((item) => (
                <li
                  key={item.step}
                  className="flex items-start gap-3 pb-3 border-b border-terminal-border last:border-b-0 last:pb-0"
                >
                  <span className="font-mono text-[11px] text-vermilion-bright font-semibold tabular-nums mt-0.5">
                    {item.step}
                  </span>
                  <div>
                    <p className="font-medium text-white">{item.title}</p>
                    <p className="text-terminal-muted mt-0.5">{item.desc}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <div className="bg-surface border border-line p-5">
            <p className="font-mono text-[10px] tracking-[0.08em] uppercase text-ink-muted mb-2 flex items-center gap-1.5">
              <Camera className="w-3.5 h-3.5 text-vermilion" />
              SHOOTING TIPS
            </p>
            <h3 className="text-sm font-semibold text-ink mb-2.5">拍摄与上传 3 条建议</h3>
            <ul className="space-y-2 text-xs text-ink-muted leading-relaxed list-disc pl-4 marker:text-vermilion">
              <li>纸张铺平、垂直俯拍，确保小字与故障代码清晰可辨；</li>
              <li>只需拍有效内容页（封面、目录、操作面板、故障码表），可跳过空白页；</li>
              <li>有官网原版 PDF 时优先上传 PDF，识别准确率最高。</li>
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
};
