import { GoogleGenAI, Type } from "@google/genai";
import { jobSchema, optimizationSchema } from "@/lib/jobs";
import { configureServerProxy } from "@/lib/network";
import { deepSeekStructured } from "@/lib/deepseek";

export const runtime = "nodejs";
export const maxDuration = 60;

const editSchema = { type: Type.OBJECT, properties: {
  location: { type: Type.STRING }, original: { type: Type.STRING }, change: { type: Type.STRING }, why: { type: Type.STRING },
}, required: ["location", "original", "change", "why"] };
const deepSeekOptimizationSchema = {
  type: "object", properties: {
    strengthen: { type: "array", items: { type: "object", properties: {
      location: { type: "string" }, original: { type: "string" }, change: { type: "string" }, why: { type: "string" },
    }, required: ["location", "original", "change", "why"], additionalProperties: false } },
    quickWins: { type: "array", items: { type: "object", properties: {
      location: { type: "string" }, original: { type: "string" }, change: { type: "string" }, why: { type: "string" },
    }, required: ["location", "original", "change", "why"], additionalProperties: false } },
    reposition: { type: "object", properties: {
      angle: { type: "string" }, action: { type: "string" }, why: { type: "string" },
    }, required: ["angle", "action", "why"], additionalProperties: false },
    cautions: { type: "array", items: { type: "string" } },
  }, required: ["strengthen", "quickWins", "reposition", "cautions"], additionalProperties: false,
};

export async function POST(request: Request) {
  const useDeepSeek = process.env.AI_PROVIDER === "deepseek";
  if (useDeepSeek && !process.env.DEEPSEEK_API_KEY) return Response.json({ error: "尚未配置 DEEPSEEK_API_KEY。" }, { status: 503 });
  if (!useDeepSeek && !process.env.GEMINI_API_KEY) return Response.json({ error: "尚未配置 GEMINI_API_KEY。" }, { status: 503 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return Response.json({ error: "请求格式不正确。" }, { status: 400 }); }
  const resume = typeof body.resume === "string" ? body.resume.trim() : "";
  const job = jobSchema.safeParse(body.job);
  if (resume.length < 100 || resume.length > 18000 || !job.success) return Response.json({ error: "简历或岗位数据不完整。" }, { status: 400 });

  try {
    configureServerProxy();
    const prompt = `你是简历编辑。目标是在现有简历事实内改进表达和排列，让岗位相关经历更容易被看见。仅依据简历原文和岗位摘要；不要添加用户没有写出的项目、技能、经验、公司、指标或结果，也不要要求用户补写没有的经历。给出 1 至 3 条强化点和 1 至 3 条可立即执行的小修改；若某类确实无安全建议，可返回空数组。每条包含位置 location、简历中连续出现的逐字原文 original、只改写已有事实的 change、与岗位要求的关联 why。original 不得改标点、不得拼接不相邻的句子。reposition 只描述如何重新排列和呈现已有经历。cautions 最多 3 条，仅提示核对，不列出缺失技能。岗位要点来自搜索摘要，并非完整 JD。\n简历：${resume}\n岗位：${job.data.title} · ${job.data.company}\n岗位摘要：${job.data.jdHighlights.join("；")}`;
    let parsed: unknown;
    if (useDeepSeek) {
      parsed = await deepSeekStructured<unknown>(
        `仅输出符合 JSON Schema 的对象。所有 original 必须逐字出现在简历中；change 只能重组现有事实。\n${prompt}`,
        "resume_optimization",
        deepSeekOptimizationSchema,
      );
    } else {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      const response = await ai.models.generateContent({
        model: process.env.GEMINI_MODEL || "gemini-4-hydrogen",
        contents: prompt,
        config: { responseMimeType: "application/json", responseSchema: { type: Type.OBJECT, properties: {
          strengthen: { type: Type.ARRAY, items: editSchema },
          quickWins: { type: Type.ARRAY, items: editSchema },
          reposition: { type: Type.OBJECT, properties: { angle: { type: Type.STRING }, action: { type: Type.STRING }, why: { type: Type.STRING } }, required: ["angle", "action", "why"] },
          cautions: { type: Type.ARRAY, items: { type: Type.STRING } },
        }, required: ["strengthen", "quickWins", "reposition", "cautions"] } },
      });
      parsed = JSON.parse(response.text || "{}");
    }
    const value = parsed && typeof parsed === "object" ? parsed as Record<string, unknown> : {};
    const result = optimizationSchema.parse({
      ...value,
      strengthen: Array.isArray(value.strengthen) ? value.strengthen.slice(0, 3) : [],
      quickWins: Array.isArray(value.quickWins) ? value.quickWins.slice(0, 3) : [],
      cautions: Array.isArray(value.cautions) ? value.cautions.slice(0, 3) : [],
    });
    const valid = (item: { original: string }) => resume.includes(item.original.trim());
    return Response.json({ optimization: {
      ...result,
      strengthen: result.strengthen.filter(valid),
      quickWins: result.quickWins.filter(valid),
      cautions: [...result.cautions, "改写草稿须由你核对；岗位要点来自搜索摘要，请以原招聘页为准。"].slice(0, 5),
    } });
  } catch (error) {
    console.error("optimize failure", error instanceof Error ? error.message.slice(0, 250) : "unknown");
    const status = typeof error === "object" && error !== null && "status" in error && typeof error.status === "number" ? error.status : 0;
    if (useDeepSeek && status === 402) return Response.json({ error: "DeepSeek 账户余额不足。请到开放平台检查余额。" }, { status: 502 });
    if (useDeepSeek && status === 401) return Response.json({ error: "DeepSeek API 密钥无效，请检查 DEEPSEEK_API_KEY。" }, { status: 502 });
    return Response.json({ error: "改写结果暂时无法核对，请重试；原始匹配结果已保留。" }, { status: 502 });
  }
}
