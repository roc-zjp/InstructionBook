import React, { useState } from "react";
import { ArrowLeft, Camera, CheckCircle2, ExternalLink, FileUp, ShieldCheck, Trash2, Upload } from "lucide-react";
import type { SearchIndex } from "../types";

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

/** 在浏览器本地把手机原图压缩成 <=1600px 的 WebP，省流量且保护隐私 */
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

    const models = modelsInput
      .split(/[,，/\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (!workerUrl) {
      const issueTitle = encodeURIComponent(`[投稿] ${brand} ${category} - ${title}`);
      const issueBody = encodeURIComponent(
        `### 说明书信息\n- **品牌**：${brand}\n- **分类**：${category}\n- **适用型号**：${models.join(", ") || "待补充"}\n\n> 请将说明书照片或 PDF 直接拖拽到此文本框中提交，GitHub Actions 会自动清洗、漂白并建索引。`
      );
      window.open(`https://github.com/${GITHUB_REPO}/issues/new?title=${issueTitle}&body=${issueBody}`, "_blank");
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
        msg: `投稿成功！已自动创建待审核 PR #${data.prNumber}，GitHub Actions 正在自动去 EXIF、漂白图片与 OCR 建索引。`,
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

  return (
    <div className="max-w-2xl mx-auto px-4 py-6 pb-16">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 mb-4"
      >
        <ArrowLeft className="w-4 h-4" />
        返回说明书列表
      </button>

      <div className="bg-white rounded-2xl p-5 sm:p-6 shadow-sm ring-1 ring-slate-200/80">
        <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
          <Upload className="w-5 h-5 text-teal-700" />
          免登录贡献一本说明书
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 mt-1">
          拆箱组装完别急着扔！拍照或上传官网 PDF，系统会自动去隐私 EXIF、文档漂白并免费建全文索引，审核后造福大家。
        </p>

        {/* 3-Point Quality Tips */}
        <div className="mt-4 p-3.5 rounded-xl bg-teal-50/70 ring-1 ring-teal-200/60 text-xs text-teal-950 space-y-1">
          <p className="font-semibold flex items-center gap-1.5">
            <Camera className="w-3.5 h-3.5 text-teal-700" />
            拍摄与上传小贴士（优先推荐官网原版 PDF）：
          </p>
          <p>1. 纸张尽量铺平、垂直俯拍，确保小字和故障代码清晰可辨；</p>
          <p>2. 只需拍有效内容页（封面、目录、操作面板、常用功能、故障码表），可跳过空白保修卡；</p>
          <p>3. 浏览器会先在本地压缩为 WebP，再提交审核 PR，绝不泄露手机定位隐私。</p>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                品牌 * <span className="font-normal text-slate-400">（列表没有可直接输入新增）</span>
              </label>
              <input
                list="brand-options"
                required
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="选择或输入新品牌，如：戴森、西门子"
                className="w-full rounded-xl bg-slate-50 ring-1 ring-slate-200 px-3 py-2.5 text-sm focus:ring-2 focus:ring-teal-600 focus:outline-none"
              />
              <datalist id="brand-options">
                {index.taxonomy.brands.map((b) => (
                  <option key={b.name} value={b.name} />
                ))}
              </datalist>
              {brand.trim() && (() => {
                const q = brand.trim().toLowerCase();
                const exact = index.taxonomy.brands.find((b) => b.name.toLowerCase() === q);
                const aliasHit = !exact && index.taxonomy.brands.find((b) => b.aliases.some((a) => a.toLowerCase() === q));
                if (aliasHit) {
                  return <p className="mt-1 text-[11px] text-teal-700">✓ 将自动归一为规范品牌：{aliasHit.name}</p>;
                }
                if (!exact) {
                  return <p className="mt-1 text-[11px] text-amber-700">🆕 将作为新品牌「{brand.trim()}」提交审核并加入词表</p>;
                }
                return null;
              })()}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                产品分类 * <span className="font-normal text-slate-400">（列表没有可直接输入新增）</span>
              </label>
              <input
                list="category-options"
                required
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="选择或输入新分类，如：空气炸锅、洗碗机"
                className="w-full rounded-xl bg-slate-50 ring-1 ring-slate-200 px-3 py-2.5 text-sm focus:ring-2 focus:ring-teal-600 focus:outline-none"
              />
              <datalist id="category-options">
                {index.taxonomy.categories.map((c) => (
                  <option key={c.name} value={c.name} />
                ))}
              </datalist>
              {category.trim() && (() => {
                const q = category.trim().toLowerCase();
                const exact = index.taxonomy.categories.find((c) => c.name.toLowerCase() === q);
                const aliasHit = !exact && index.taxonomy.categories.find((c) => c.aliases.some((a) => a.toLowerCase() === q));
                if (aliasHit) {
                  return <p className="mt-1 text-[11px] text-teal-700">✓ 将自动归一为规范分类：{aliasHit.name}</p>;
                }
                if (!exact) {
                  return <p className="mt-1 text-[11px] text-amber-700">🆕 将作为新分类「{category.trim()}」提交审核并加入词表</p>;
                }
                return null;
              })()}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">说明书标题 *</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例如：西门子全自动洗碗机 SC73M 系列使用说明书"
              className="w-full rounded-xl bg-slate-50 ring-1 ring-slate-200 px-3 py-2.5 text-sm focus:ring-2 focus:ring-teal-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              适用型号（支持一书多型号，用逗号或空格分隔）
            </label>
            <input
              type="text"
              value={modelsInput}
              onChange={(e) => setModelsInput(e.target.value)}
              placeholder="例如：SC73M611TI, SC73M612TI, SC74M621TI"
              className="w-full rounded-xl bg-slate-50 ring-1 ring-slate-200 px-3 py-2.5 text-sm font-mono focus:ring-2 focus:ring-teal-600 focus:outline-none"
            />
          </div>

          {/* File Dropzone */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              上传文件（多张手机照片或单个 PDF）*
            </label>
            <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 hover:border-teal-500 rounded-2xl p-6 cursor-pointer bg-slate-50/70 transition">
              <FileUp className="w-7 h-7 text-teal-600 mb-1.5" />
              <span className="text-sm font-medium text-slate-700">
                {compressing ? "正在浏览器本地压缩为 WebP..." : "点击选择图片（可多选）或 PDF"}
              </span>
              <span className="text-xs text-slate-400 mt-0.5">支持 JPG / PNG / WebP / PDF，单次最多 60 页</span>
              <input
                type="file"
                multiple
                accept="image/*,.pdf"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>

            {files.length > 0 && (
              <div className="mt-3 space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-600">
                  <span>已选 {files.length} 个文件</span>
                  <span className="text-emerald-700 font-medium">
                    本地压缩：{totalOrigKB} KB → {totalCompKB} KB（节省{" "}
                    {totalOrigKB > 0 ? Math.max(0, Math.round((1 - totalCompKB / totalOrigKB) * 100)) : 0}%）
                  </span>
                </div>
                <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                  {files.map((f, idx) => (
                    <div key={`${f.name}-${idx}`} className="relative group rounded-lg overflow-hidden ring-1 ring-slate-200 bg-slate-100">
                      {f.previewUrl ? (
                        <img src={f.previewUrl} alt={f.name} className="w-full h-16 object-cover" />
                      ) : (
                        <div className="w-full h-16 flex items-center justify-center text-[10px] font-mono text-slate-600 p-1 text-center">
                          PDF
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                        className="absolute top-1 right-1 p-1 rounded-full bg-slate-900/70 text-white opacity-90 hover:bg-rose-600"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                      <div className="text-[10px] text-center bg-white py-0.5 font-mono text-slate-500">
                        P.{idx + 1}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {result && (
            <div
              className={`p-3.5 rounded-xl text-xs sm:text-sm flex items-start gap-2 ${
                result.ok ? "bg-emerald-50 text-emerald-900 ring-1 ring-emerald-200" : "bg-rose-50 text-rose-800 ring-1 ring-rose-200"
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

          <button
            type="submit"
            disabled={submitting || compressing}
            className="w-full py-3 rounded-xl bg-teal-700 text-white font-semibold text-sm hover:bg-teal-800 disabled:opacity-50 transition flex items-center justify-center gap-2"
          >
            <ShieldCheck className="w-4 h-4" />
            {submitting ? "正在提交审核 PR..." : workerUrl ? "提交到审核队列（免登录）" : "前往 GitHub 提交投稿"}
          </button>
        </form>
      </div>
    </div>
  );
};
