type SearchResult = { title: string; url: string; snippet: string; summary: string };

export class DeepSeekError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

async function request<T>(path: string, body: object, timeoutMs = 45000): Promise<T> {
  const key = process.env.DEEPSEEK_API_KEY;
  if (!key) throw new DeepSeekError(401, "DEEPSEEK_API_KEY is missing");
  const response = await fetch(`https://api.deepseek.com${path}`, {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new DeepSeekError(response.status, `DeepSeek request failed (${response.status})`);
  return await response.json() as T;
}

export async function deepSeekJson<T>(system: string, user: string, maxTokens = 4096): Promise<T> {
  const result = await request<{ choices?: Array<{ message?: { content?: string } }> }>("/chat/completions", {
    model: process.env.DEEPSEEK_MODEL || "deepseek-flash",
    messages: [{ role: "system", content: system }, { role: "user", content: user }],
    thinking: { type: "disabled" },
    response_format: { type: "json_object" },
    max_tokens: maxTokens,
    stream: false,
  }, 60000);
  const content = result.choices?.[0]?.message?.content?.trim();
  if (!content) throw new DeepSeekError(0, "DeepSeek returned empty JSON");
  try { return JSON.parse(content) as T; }
  catch { throw new DeepSeekError(0, "DeepSeek returned invalid JSON"); }
}

export async function deepSeekStructured<T>(prompt: string, name: string, schema: object): Promise<T> {
  const result = await request<{ output?: Array<{ content?: Array<{ type?: string; text?: string }> }> }>("/responses", {
    model: process.env.DEEPSEEK_MODEL || "deepseek-flash",
    input: prompt,
    reasoning: { effort: "none" },
    text: { format: { type: "json_schema", name, schema } },
    max_output_tokens: 6144,
    stream: false,
  }, 60000);
  const content = result.output?.flatMap(item => item.content || []).filter(item => item.type === "output_text").map(item => item.text || "").join("").trim();
  if (!content) throw new DeepSeekError(0, "DeepSeek returned empty structured output");
  try { return JSON.parse(content) as T; }
  catch { throw new DeepSeekError(0, "DeepSeek returned invalid structured output"); }
}

export async function deepSeekJobSearch(resume: string, preference: string): Promise<SearchResult[]> {
  const queryResult = await deepSeekJson<{ queries?: unknown }>(
    '把简历和求职偏好整理为两个互补的真实招聘页面搜索词。按岗位含义检索，不要求标题逐字相同；例如“AI 产品经理实习岗”和“AI 产品实习岗”是同一求职方向。一个搜索词聚焦目标岗位，另一个覆盖同方向的宽泛叫法；两者都保留用户指定的城市和硬性限制。只返回 JSON，例如 {"queries":["北京 AI 产品经理 实习 招聘","北京 AI 产品 实习 招聘"]}。不要包含姓名、电话、邮箱或学校。',
    `简历：${resume.slice(0, 5000)}\n求职偏好：${preference || "未填写"}`,
    300,
  );
  const generated = Array.isArray(queryResult.queries) ? queryResult.queries : [];
  let queries = [...new Set(generated
    .filter((value): value is string => typeof value === "string")
    .map(value => Array.from(value.trim()).slice(0, 128).join(""))
    .filter(Boolean))].slice(0, 2);
  if (queries.length === 0) queries.push(Array.from((preference || "AI 产品经理 实习 招聘").trim()).slice(0, 128).join(""));
  if (/(?:AI|人工智能|大模型)/i.test(preference) && /产品/.test(preference) && /实习/.test(preference)) {
    const direct = queries.find(query => /产品\s*(?:经理|助理)/.test(query)) || queries[0];
    const broad = direct.replace(/产品\s*(?:经理|助理)/g, "产品");
    if (broad !== direct) queries = [direct, broad];
  }
  if (queries.length === 1) queries.push(Array.from(`${queries[0]} 相近岗位 招聘`).slice(0, 128).join(""));
  const searches = await Promise.allSettled(queries.map(query => request<{ results?: SearchResult[] }>("/v1/tools/search", {
    query, count: 12, need_content: false,
  })));
  const successful = searches.filter((result): result is PromiseFulfilledResult<{ results?: SearchResult[] }> => result.status === "fulfilled");
  if (successful.length === 0) throw (searches[0] as PromiseRejectedResult).reason;
  return [...new Map(successful.flatMap(result => result.value.results || [])
    .filter(result => typeof result.url === "string" && result.url)
    .map(result => [result.url, result])).values()].slice(0, 20);
}
