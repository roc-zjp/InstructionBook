/**
 * InstructionBook 免费版 Cloudflare Worker
 * 职责：
 * 1. POST /api/submit-manual — 接收免登录网页上传的（已在浏览器预压的）WebP/PDF，创建 GitHub PR，交由 GitHub Actions 自动清洗/OCR/审核
 * 2. POST /api/suggest-edit  — 接收阅读器「左图右文」单页 OCR 纠错或 guide.md 精编贡献，生成微型 PR
 *
 * 永久零成本：Cloudflare Worker 免费版每日 10 万次请求 + Turnstile 免费防刷。
 */

const MAX_FILES = 60;
const MAX_TOTAL_BYTES = 15 * 1024 * 1024; // 15MB (浏览器已预压 WebP，足够 60+ 页)

function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin || "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  };
}

function jsonResponse(data, status = 200, origin = "*") {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...corsHeaders(origin),
    },
  });
}

async function verifyTurnstile(token, ip, env) {
  if (!env.TURNSTILE_SECRET_KEY) return true;
  if (!token) return false;
  const form = new URLSearchParams();
  form.set("secret", env.TURNSTILE_SECRET_KEY);
  form.set("response", token);
  if (ip) form.set("remoteip", ip);
  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body: form,
  });
  const outcome = await res.json();
  return Boolean(outcome.success);
}

async function ghApi(path, env, options = {}) {
  const url = `https://api.github.com/repos/${env.GITHUB_OWNER}/${env.GITHUB_REPO}${path}`;
  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "InstructionBook-Worker/1.0",
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`GitHub API ${res.status}: ${errText}`);
  }
  return res.json();
}

function slugify(str) {
  return (
    str
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "manual"
  );
}

function toBase64Utf8(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

async function createBranchFromMain(branchName, env) {
  const baseBranch = env.GITHUB_BASE_BRANCH || "main";
  const ref = await ghApi(`/git/ref/heads/${baseBranch}`, env);
  await ghApi("/git/refs", env, {
    method: "POST",
    body: JSON.stringify({
      ref: `refs/heads/${branchName}`,
      sha: ref.object.sha,
    }),
  });
}

async function putFile(path, contentBase64, message, branch, env, sha = undefined) {
  const payload = { message, content: contentBase64, branch };
  if (sha) payload.sha = sha;
  return ghApi(`/contents/${path}`, env, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

async function handleSubmitManual(request, env, origin) {
  const body = await request.json();
  const ip = request.headers.get("CF-Connecting-IP") || "";

  if (!(await verifyTurnstile(body.turnstileToken, ip, env))) {
    return jsonResponse({ error: "人机校验未通过，请重试" }, 403, origin);
  }

  const { brand, category, title, models = [], quality = "photo", files = [] } = body;
  if (!brand || !category || !title || !Array.isArray(files) || files.length === 0) {
    return jsonResponse({ error: "请填写品牌、分类、标题并至少上传 1 个文件" }, 400, origin);
  }
  if (files.length > MAX_FILES) {
    return jsonResponse({ error: `单次最多上传 ${MAX_FILES} 页` }, 400, origin);
  }

  let totalBytes = 0;
  for (const f of files) {
    if (!f.name || !f.base64) {
      return jsonResponse({ error: "文件格式不合法" }, 400, origin);
    }
    totalBytes += Math.floor((f.base64.length * 3) / 4);
  }
  if (totalBytes > MAX_TOTAL_BYTES) {
    return jsonResponse({ error: "上传总体积超出 15MB 限制" }, 413, origin);
  }

  const ts = Date.now().toString(36);
  const manualId = `${slugify(brand)}-${slugify(models[0] || category)}-${ts}`;
  const branch = `submit/${manualId}`;

  await createBranchFromMain(branch, env);

  const subMeta = {
    id: manualId,
    title: String(title).trim(),
    brand: String(brand).trim(),
    category: String(category).trim(),
    models: models.map((m) => String(m).trim()).filter(Boolean),
    quality,
  };

  await putFile(
    `submissions/${manualId}/submission.json`,
    toBase64Utf8(JSON.stringify(subMeta, null, 2)),
    `feat(submit): add metadata for ${manualId}`,
    branch,
    env
  );

  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    const ext = (f.name.split(".").pop() || "webp").toLowerCase();
    const safeExt = ["webp", "jpg", "jpeg", "png", "pdf"].includes(ext) ? ext : "webp";
    const filename = `${String(i + 1).padStart(3, "0")}.${safeExt}`;
    await putFile(
      `submissions/${manualId}/${filename}`,
      f.base64,
      `feat(submit): add page ${i + 1} for ${manualId}`,
      branch,
      env
    );
  }

  const pr = await ghApi("/pulls", env, {
    method: "POST",
    body: JSON.stringify({
      title: `[投稿] ${subMeta.brand} ${subMeta.category} - ${subMeta.title}`,
      head: branch,
      base: env.GITHUB_BASE_BRANCH || "main",
      body: [
        `### 社区免登录投稿`,
        `- **品牌**：${subMeta.brand}`,
        `- **分类**：${subMeta.category}`,
        `- **适用型号**：${subMeta.models.join(", ") || "未填写"}`,
        `- **页数**：${files.length}`,
        ``,
        `> GitHub Actions 将自动执行去 EXIF、文档漂白、去重检测与 RapidOCR，请等待下方质检报告后再 Merge。`,
      ].join("\n"),
    }),
  });

  return jsonResponse({ ok: true, manualId, prUrl: pr.html_url, prNumber: pr.number }, 200, origin);
}

async function handleSuggestEdit(request, env, origin) {
  const body = await request.json();
  const ip = request.headers.get("CF-Connecting-IP") || "";

  if (!(await verifyTurnstile(body.turnstileToken, ip, env))) {
    return jsonResponse({ error: "人机校验未通过，请重试" }, 403, origin);
  }

  const { manualId, fileType, content, summary = "社区纠错与补充" } = body;
  if (!manualId || !["ocr.md", "guide.md"].includes(fileType) || !content) {
    return jsonResponse({ error: "参数不完整" }, 400, origin);
  }

  const ts = Date.now().toString(36);
  const branch = `fix/${slugify(manualId)}-${ts}`;
  await createBranchFromMain(branch, env);

  const filePath = `data/manuals/${manualId}/${fileType}`;
  let existingSha;
  try {
    const existing = await ghApi(`/contents/${filePath}?ref=${env.GITHUB_BASE_BRANCH || "main"}`, env);
    existingSha = existing.sha;
  } catch {
    existingSha = undefined;
  }

  await putFile(filePath, toBase64Utf8(content), `docs(${manualId}): ${summary}`, branch, env, existingSha);

  const pr = await ghApi("/pulls", env, {
    method: "POST",
    body: JSON.stringify({
      title: `[纠错/精编] ${manualId} (${fileType})`,
      head: branch,
      base: env.GITHUB_BASE_BRANCH || "main",
      body: `### 社区顺手纠错 / 精编补充\n- **说明书**：\`${manualId}\`\n- **文件**：\`${fileType}\`\n- **说明**：${summary}\n`,
    }),
  });

  return jsonResponse({ ok: true, prUrl: pr.html_url, prNumber: pr.number }, 200, origin);
}

export default {
  async fetch(request, env) {
    const origin = env.ALLOWED_ORIGIN || "*";
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }
    if (request.method !== "POST") {
      return jsonResponse({ error: "Method Not Allowed" }, 405, origin);
    }
    if (!env.GITHUB_TOKEN) {
      return jsonResponse({ error: "Worker 未配置 GITHUB_TOKEN" }, 500, origin);
    }

    const url = new URL(request.url);
    try {
      if (url.pathname === "/api/submit-manual") {
        return await handleSubmitManual(request, env, origin);
      }
      if (url.pathname === "/api/suggest-edit") {
        return await handleSuggestEdit(request, env, origin);
      }
      return jsonResponse({ error: "Not Found" }, 404, origin);
    } catch (err) {
      return jsonResponse({ error: err.message || "Internal Error" }, 500, origin);
    }
  },
};
