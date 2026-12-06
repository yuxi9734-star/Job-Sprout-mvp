import { extractText, getDocumentProxy } from "unpdf";
import { copyFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createWorker } from "tesseract.js";

export const runtime = "nodejs";
export const maxDuration = 120;

function fileKind(name: string, bytes: Uint8Array): "pdf" | "image" | null {
  const lower = name.toLowerCase();
  if (lower.endsWith(".pdf") && bytes.length >= 5 && String.fromCharCode(...bytes.slice(0, 5)) === "%PDF-") return "pdf";
  if (lower.endsWith(".png") && bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((part, index) => bytes[index] === part)) return "image";
  if (/\.(jpg|jpeg|jpj)$/.test(lower) && bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return "image";
  return null;
}

async function recognizeImage(bytes: Uint8Array): Promise<string> {
  const langPath = await mkdtemp(join(tmpdir(), "bossmatch-ocr-"));
  try {
    await Promise.all(["chi_sim", "eng"].map(language => copyFile(
      resolve(process.cwd(), "node_modules", "@tesseract.js-data", language, "4.0.0", `${language}.traineddata.gz`),
      join(langPath, `${language}.traineddata.gz`),
    )));
    const worker = await createWorker("chi_sim+eng", undefined, {
      langPath,
      cacheMethod: "none",
      workerPath: resolve(process.cwd(), "node_modules", "tesseract.js", "src", "worker-script", "node", "index.js"),
    });
    try { return (await worker.recognize(Buffer.from(bytes))).data.text.trim(); }
    finally { await worker.terminate(); }
  } finally { await rm(langPath, { recursive: true, force: true }); }
}

export async function POST(request: Request) {
  try {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) {
      return Response.json({ error: "请选择 PDF、PNG 或 JPG 图片简历。" }, { status: 400 });
    }
    if (file.size > 10 * 1024 * 1024) {
      return Response.json({ error: "文件请控制在 10 MB 以内；也可以直接粘贴简历文字。" }, { status: 400 });
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const kind = fileKind(file.name, bytes);
    if (!kind) return Response.json({ error: "文件格式不正确；请上传 PDF、PNG 或 JPG/JPEG 图片。" }, { status: 400 });
    let text: string;
    if (kind === "pdf") {
      const pdf = await getDocumentProxy(bytes);
      if (pdf.numPages > 12) return Response.json({ error: "第一版最多处理 12 页 PDF；也可以直接粘贴简历文字。" }, { status: 400 });
      const result = await extractText(pdf, { mergePages: true });
      text = String(result.text).trim();
    } else {
      text = await recognizeImage(bytes);
    }
    if (text.length < 100) {
      return Response.json({ error: kind === "pdf" ? "没有提取到足够文字。扫描版 PDF 请先复制文字到输入框。" : "图片文字识别不足 100 字。请上传更清晰的图片，或直接粘贴简历文字。" }, { status: 422 });
    }
    return Response.json({ text: text.slice(0, 18000) });
  } catch (error) {
    console.error("resume extract failure", error instanceof Error ? error.message.slice(0, 180) : "unknown");
    return Response.json({ error: "简历解析失败。请确认图片清晰、格式正确，或直接粘贴简历文字。" }, { status: 422 });
  }
}
