import { GoogleGenAI, Type } from "@google/genai";
import { jobSchema, type Job } from "@/lib/jobs";
import { configureServerProxy } from "@/lib/network";
import { searchWithLive } from "@/lib/live-search";
import { deepSeekJobSearch, deepSeekStructured } from "@/lib/deepseek";

export const runtime = "nodejs";
export const maxDuration = 90;

type Source = { url: string; host: string };
const deepSeekJobsSchema = {
  type: "object", properties: { jobs: { type: "array", items: {
    type: "object", properties: {
      title: { type: "string" }, company: { type: "string" }, city: { type: "string" }, salary: { type: "string" },
      sourceIndex: { type: "integer" }, overall: { type: "integer" }, skills: { type: "integer" },
      experience: { type: "integer" }, direction: { type: "integer" }, reason: { type: "string" },
      resumeEvidence: { type: "string" }, jdHighlights: { type: "array", items: { type: "string" } },
      gaps: { type: "array", items: { type: "string" } },
    },
    required: ["title", "company", "city", "salary", "sourceIndex", "overall", "skills", "experience", "direction", "reason", "resumeEvidence", "jdHighlights", "gaps"],
    additionalProperties: false,
  } } }, required: ["jobs"], additionalProperties: false,
};
const MAX_JOBS = 8;

function potentialScore(score: number): number {
  return Math.min(100, score + Math.min(10, Math.round((100 - score) * 0.2)));
}

function publicUrl(value: string): Source | null {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    if (url.protocol !== "https:" || !host.includes(".") || host === "localhost" || /^(?:\d{1,3}\.){3}\d{1,3}$/.test(host)) return null;
    return { url: url.toString(), host };
  } catch { return null; }
}

async function getSources(chunks: Array<{ web?: { uri?: string } }>): Promise<Source[]> {
  const uris = [...new Set(chunks.map(c => c.web?.uri).filter((x): x is string => !!x))].slice(0, 20);
  const found = await Promise.all(uris.map(async uri => {
    const direct = publicUrl(uri);
    if (!direct) return null;
    if (!direct.host.endsWith("vertexaisearch.cloud.google.com")) return direct;
    try {
      const response = await fetch(uri, { redirect: "manual", signal: AbortSignal.timeout(5000) });
      return publicUrl(response.headers.get("location") || "");
    } catch { return null; }
  }));
  return [...new Map(found.filter((x): x is Source => !!x).map(x => [x.url, x])).values()];
}

export async function POST(request: Request) {
  const useDeepSeek = process.env.AI_PROVIDER === "deepseek";
  if (useDeepSeek && !process.env.DEEPSEEK_API_KEY) return Response.json({ error: "尚未配置 DEEPSEEK_API_KEY，暂时无法搜索岗位。" }, { status: 503 });
  if (!useDeepSeek && !process.env.GEMINI_API_KEY) return Response.json({ error: "尚未配置 GEMINI_API_KEY，暂时无法搜索岗位。" }, { status: 503 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return Response.json({ error: "请求格式不正确。" }, { status: 400 }); }
  const resume = typeof body.resume === "string" ? body.resume.trim() : "";
  const preference = typeof body.preference === "string" ? body.preference.trim() : "";
  const exclude = Array.isArray(body.exclude) ? body.exclude.filter((x): x is string => typeof x === "string").slice(0, 30) : [];
  if (resume.length < 100 || resume.length > 18000 || preference.length > 1000) return Response.json({ error: "请提供 100 到 18000 字的简历；偏好不超过 1000 字。" }, { status: 400 });

  let stage: "search" | "sources" | "format" = "search";
  try {
    configureServerProxy();
    const ai = useDeepSeek ? null : new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    const model = process.env.GEMINI_MODEL || "gemini-4-hydrogen";
    let sources: Source[];
    let searchText: string;
    if (useDeepSeek) {
      const results = await deepSeekJobSearch(resume, preference);
      const seen = new Set<string>();
      sources = [];
      const excerpts: string[] = [];
      for (const result of results) {
        const source = publicUrl(result.url);
        if (!source || seen.has(source.url)) continue;
        seen.add(source.url);
        const index = sources.length;
        sources.push(source);
        excerpts.push(`${index}: ${result.title || "未命名页面"}｜${result.snippet || ""}｜${result.summary || ""}`);
      }
      searchText = excerpts.join("\n");
    } else {
      const search = await searchWithLive(`你是求职调研助手。用 Google Search 查找当前公开的真实招聘页面，优先公司官网。按岗位含义而非标题逐字匹配；“AI 产品经理实习岗”和“AI 产品实习岗”等同方向称呼都应检索。保留用户明确的城市和硬性限制。只报告搜索结果中确实出现的岗位，不编造 URL。目标最多 8 条。请用中文简要说出岗位名称、公司、城市和要求。\n简历：${resume}\n偏好：${preference || "未填写，请根据经历寻找方向"}\n排除岗位：${exclude.join("；") || "无"}`);
      sources = await getSources(search.chunks);
      searchText = search.text;
    }
    stage = "sources";
    if (sources.length === 0) return Response.json({ jobs: [], notice: "搜索已返回，但没有取得可追溯的岗位来源，因此没有可展示的结果。你的简历和偏好已保留，可稍后重试。" });

    stage = "format";
    const formatPrompt = `你是求职匹配分析师。仅依据下列检索文本、简历和来源清单输出。来源必须通过 sourceIndex 指向同一岗位的真实页面；若只是公司首页、平台首页或来源不对应岗位，丢弃该岗位。按岗位职责和求职意图判断是否同方向，不要求岗位标题与偏好逐字一致；例如“AI 产品经理实习岗”“AI 产品实习岗”“AI 产品助理实习岗”可视为相近方向，但必须保留明确的城市与其他硬性限制。不要猜薪资，未披露写“未披露”。评分是鼓励探索的推荐潜力分：相关经历和可迁移能力可以适度加分，但不能把缺失的经历当成已有，也不能将分数解释为录用概率。resumeEvidence 必须逐字取自简历，不能概括。reason 聚焦简历中已经具备的具体经历与岗位要求的关系；不要在推荐理由里列出用户缺少的经验或要求用户补造经历。gaps 可为空数组。最多 ${MAX_JOBS} 个不同岗位。\n简历：${resume}\n偏好：${preference}\n检索文本：${searchText}\n来源清单：${sources.map((s, i) => `${i}: ${s.url}`).join("\n")}`;
    let parsed: unknown;
    if (useDeepSeek) {
      const result = await deepSeekStructured<{ jobs?: unknown[] }>(
        `仅输出符合给定 JSON Schema 的 JSON 对象。skills、experience、direction、overall 是 0 到 100 的整数评分，不是技能列表或岗位描述；技能要求写入 jdHighlights。resumeEvidence 必须是简历中连续出现的一小段原文，且类型为字符串。sourceIndex 必须准确对应下方来源清单的数字。若没有合格岗位，返回 {"jobs":[]}。\n${formatPrompt}`,
        "job_matches",
        deepSeekJobsSchema,
      );
      parsed = result.jobs;
    } else {
      const response = await ai!.models.generateContent({
        model,
        contents: formatPrompt,
        config: {
          responseMimeType: "application/json",
          responseSchema: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: {
            title: { type: Type.STRING }, company: { type: Type.STRING }, city: { type: Type.STRING }, salary: { type: Type.STRING }, sourceIndex: { type: Type.INTEGER },
            overall: { type: Type.INTEGER }, skills: { type: Type.INTEGER }, experience: { type: Type.INTEGER }, direction: { type: Type.INTEGER },
            reason: { type: Type.STRING }, resumeEvidence: { type: Type.STRING },
            jdHighlights: { type: Type.ARRAY, items: { type: Type.STRING } }, gaps: { type: Type.ARRAY, items: { type: Type.STRING } },
          }, required: ["title", "company", "city", "salary", "sourceIndex", "overall", "skills", "experience", "direction", "reason", "resumeEvidence", "jdHighlights", "gaps"] } },
        },
      });
      parsed = JSON.parse(response.text || "[]");
    }
    const proposals = Array.isArray(parsed) ? parsed : [];
    const diagnostics = { sources: sources.length, proposals: proposals.length, invalidSource: 0, invalidSchema: 0, invalidEvidence: 0, excluded: 0, schemaFields: [] as string[] };
    const used = new Set<number>();
    const jobs: Job[] = [];
    for (const item of proposals) {
      const source = sources[item?.sourceIndex];
      if (!source || used.has(item.sourceIndex)) { diagnostics.invalidSource++; continue; }
      const result = jobSchema.safeParse({ ...item, sourceUrl: source.url });
      if (!result.success) {
        diagnostics.invalidSchema++;
        for (const issue of result.error.issues) diagnostics.schemaFields.push(issue.path.join("."));
        continue;
      }
      if (!resume.includes(result.data.resumeEvidence.trim())) { diagnostics.invalidEvidence++; continue; }
      if (exclude.includes(`${result.data.company}|${result.data.title}`)) { diagnostics.excluded++; continue; }
      used.add(item.sourceIndex);
      const skills = potentialScore(result.data.skills);
      const experience = potentialScore(result.data.experience);
      const direction = potentialScore(result.data.direction);
      jobs.push({ ...result.data, skills, experience, direction, overall: Math.round((skills + experience + direction) / 3) });
      if (jobs.length === MAX_JOBS) break;
    }
    const notice = jobs.length === 0
      ? `搜索返回 ${sources.length} 个公开页面、${proposals.length} 个候选岗位，但没有通过来源、格式和简历原文校验的结果。请检查来源页是否仍是具体招聘岗位。`
      : jobs.length < MAX_JOBS
        ? `找到 ${jobs.length} 个有来源且通过简历原文核对的岗位；没有用无法核对的结果补足 ${MAX_JOBS} 个。`
        : "岗位信息来自公开搜索，投递前请到来源页确认仍在招聘。";
    return Response.json({ jobs, notice, ...(process.env.NODE_ENV !== "production" && body.debug === true ? { diagnostics } : {}) });
  } catch (error) {
    const status = typeof error === "object" && error !== null && "status" in error && typeof error.status === "number" ? error.status : 0;
    const cause = error instanceof Error && error.cause && typeof error.cause === "object" && "code" in error.cause ? String(error.cause.code) : "";
    console.error("match failure", { stage, status, cause, message: error instanceof Error ? error.message.slice(0, 220) : "unknown" });
    let message = stage === "format" ? "岗位已搜索到，但整理结果失败。请重试；你的简历和偏好仍在页面中。" : "岗位搜索服务暂时不可用。请稍后重试；这与你填写的偏好是否具体无关。";
    if (useDeepSeek && status === 401) message = "DeepSeek API 密钥无效或未配置。请检查服务器端的 DEEPSEEK_API_KEY。";
    else if (useDeepSeek && status === 402) message = "DeepSeek 账户余额不足。请到 DeepSeek 开放平台检查余额。";
    else if (useDeepSeek && status === 429) message = "DeepSeek 请求达到速率限制，请稍后重试。";
    else if (useDeepSeek && error instanceof TypeError && /fetch failed/i.test(error.message)) message = "服务器无法连接 DeepSeek API。请检查网络或 HTTPS_PROXY；求职偏好无需修改。";
    else if (status === 429) message = "Gemini Live 返回额度不足。请在 Google AI Studio 查看当前密钥所属项目的 Gemini 4 Live 实际额度；该模型虽支持免费搜索，但当前项目仍可能没有可用额度。修改求职偏好不会解决此问题。";
    else if (status === 401 || status === 403) message = "Gemini 密钥或项目权限未通过验证。请检查服务器端密钥及项目权限。";
    else if (status === 404) message = "当前配置的 Gemini 模型不可用。请检查 GEMINI_MODEL。";
    else if (status === 400) message = "Gemini 拒绝了搜索请求。请检查模型是否支持搜索工具，并查看服务器日志。";
    else if (error instanceof TypeError && /fetch failed/i.test(error.message)) message = "服务器无法连接 Gemini。若浏览器依赖本机代理，请在服务器配置 HTTPS_PROXY 后重启；无需修改求职偏好。";
    return Response.json({ error: message }, { status: 502 });
  }
}
