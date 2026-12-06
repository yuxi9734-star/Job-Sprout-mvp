"use client";
import { useEffect, useRef, useState } from "react";
import type { Job, Optimization } from "@/lib/jobs";
import JobDetailModal from "./job-detail-modal";

type Saved = { id: string; at: number; resume: string; preference: string; jobs: Job[] };
const historyKey = "bossmatch_runs_v1";
const sampleResume = "求职方向：AI 产品经理。教育经历：信息管理硕士。项目经历：独立设计并上线简历与岗位分析原型，负责用户访谈、需求梳理、页面原型和可用性测试。使用 Next.js 构建页面，接入大模型 API，对 12 份公开示例 JD 进行人工核对，整理输出不准确的案例并修改提示词。实习经历：使用 SQL 分析用户行为，输出周度数据报告。技能：用户研究、PRD、基础 SQL、Figma。";
const demoJobs: Job[] = [
  { title: "AI 产品经理（演示岗位）", company: "示例公司 A", city: "上海", salary: "未披露", sourceUrl: "https://example.com/", sourceIndex: 0, overall: 82, skills: 86, experience: 75, direction: 85, reason: "简历中的大模型 API 原型与用户访谈经历，对应 AI 产品设计和需求研究方向。简历中的原型设计与用户访谈可直接用于说明岗位相关能力。", resumeEvidence: "独立设计并上线简历与岗位分析原型", jdHighlights: ["AI 产品需求研究", "大模型能力评测", "跨团队交付"], gaps: ["跨团队交付经历未体现"] },
  { title: "数据产品经理（演示岗位）", company: "示例公司 B", city: "北京", salary: "未披露", sourceUrl: "https://example.com/", sourceIndex: 1, overall: 74, skills: 78, experience: 68, direction: 76, reason: "SQL 用户行为分析和周度报告是相关证据；这段现有经历适合突出数据分析与产品判断的关联。", resumeEvidence: "使用 SQL 分析用户行为", jdHighlights: ["SQL 数据分析", "指标体系设计", "产品迭代"], gaps: ["指标体系设计经历未体现"] },
];
export default function Home() {
  const [resume, setResume] = useState("");
  const [preference, setPreference] = useState("");
  const [fileName, setFileName] = useState("");
  const [jobs, setJobs] = useState<Job[]>([]);
  const [selected, setSelected] = useState<Job | null>(null);
  const [optimization, setOptimization] = useState<Optimization | null>(null);
  const [detailError, setDetailError] = useState("");
  const detailTriggerRef = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState<"extract" | "match" | "optimize" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [demo, setDemo] = useState(false);
  const [history, setHistory] = useState<Saved[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [seen, setSeen] = useState<string[]>([]);
  useEffect(() => { try { setHistory(JSON.parse(localStorage.getItem(historyKey) || "[]")); } catch { localStorage.removeItem(historyKey); } }, []);
  const showError = (message: string) => { setError(message); setNotice(""); };
  const keyOf = (job: Job) => `${job.company}|${job.title}`;
  const scrollTo = (id: string) => window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth" }), 50);
  function closeDetail() {
    setSelected(null); setOptimization(null); setDetailError("");
    window.requestAnimationFrame(() => detailTriggerRef.current?.focus());
  }
  async function extract(file?: File) {
    if (!file) return;
    if (!/\.(pdf|png|jpe?g|jpj)$/i.test(file.name) || file.size > 10 * 1024 * 1024) return showError("请上传不超过 10 MB 的 PDF、PNG 或 JPG/JPEG；也可粘贴文字。");
    setBusy("extract"); setError(""); setFileName("");
    try {
      const form = new FormData(); form.append("file", file);
      const response = await fetch("/api/extract", { method: "POST", body: form });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "简历解析失败，请换个 PDF 试试。");
      setResume(data.text); setFileName(file.name); setJobs([]); setDemo(false);
      setNotice(`已提取约 ${data.text.length} 字，请核对下方文字后开始匹配。`);
    } catch (reason) { showError(reason instanceof Error ? reason.message : "简历解析失败。"); }
    finally { setBusy(null); }
  }
  async function match(refresh = false) {
    if (resume.trim().length < 100) return showError("请先上传简历或粘贴至少 100 字的内容。");
    setBusy("match"); setError(""); setNotice(""); setSelected(null); setOptimization(null);
    try {
      const response = await fetch("/api/match", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ resume, preference, exclude: refresh ? seen : [] }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "岗位匹配失败，请稍后重试。");
      if (refresh && data.jobs.length === 0) { setNotice(data.notice || "暂时没有更多可信来源的岗位，当前结果已保留。"); return; }
      setJobs(data.jobs); setDemo(false); setNotice(data.notice || "");
      setSeen(refresh ? [...seen, ...data.jobs.map(keyOf)] : data.jobs.map(keyOf));
      scrollTo("results");
    } catch (reason) { showError(reason instanceof Error ? reason.message : "岗位匹配失败。"); }
    finally { setBusy(null); }
  }
  async function optimize(job: Job) {
    setSelected(job); setOptimization(null); setDetailError("");
    if (demo) { setNotice("虚构演示岗位不调用 AI 改写。真实检索结果可使用此功能。"); return; }
    setBusy("optimize");
    try {
      const response = await fetch("/api/optimize", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ resume, job }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "改写暂时不可用。");
      setOptimization(data.optimization);
    } catch (reason) { setDetailError(reason instanceof Error ? reason.message : "改写暂时不可用。"); }
    finally { setBusy(null); }
  }
  function saveRun() {
    if (demo || !jobs.length) return;
    const next = [{ id: crypto.randomUUID(), at: Date.now(), preference, resume, jobs }, ...history].slice(0, 12);
    setHistory(next); localStorage.setItem(historyKey, JSON.stringify(next));
    setNotice("已保存到本设备浏览器，含简历文字；可在历史记录中清空。");
  }
  function restoreRun(run: Saved) {
    setResume(run.resume); setPreference(run.preference); setJobs(run.jobs); setDemo(false); setSelected(null); setOptimization(null);
    setSeen(run.jobs.map(keyOf)); setShowHistory(false); setNotice("已恢复本机记录；岗位是否仍在招聘，请重新打开来源页确认。");
  }
  function loadDemo() {
    setResume(sampleResume); setPreference("上海 AI 产品岗，成长机会优先"); setJobs(demoJobs); setDemo(true);
    setSelected(null); setOptimization(null); setSeen([]); setError(""); setNotice("这是虚构岗位的界面演示，不代表真实招聘信息。"); scrollTo("results");
  }
  return <main>
    <header className="topbar"><div className="brand"><span className="brand-mark" aria-hidden="true"><svg viewBox="0 0 64 64" focusable="false"><path d="M32 49V31" fill="none" stroke="#fffdf2" strokeWidth="4" strokeLinecap="round"/><path d="M31 34C20 34 14 27 14 17c11 0 18 6 18 17Z" fill="#b8eba3"/><path d="M33 30c0-11 6-17 18-18-1 12-7 19-18 18Z" fill="#d8f5b4"/><path d="M23 50c5 2 13 2 18 0" fill="none" stroke="#fffdf2" strokeWidth="3" strokeLinecap="round"/></svg></span><span>职芽 <i>JobSprout</i></span></div><nav><button onClick={() => setShowHistory(!showHistory)}>本机历史 {history.length}</button></nav></header>
    <section className="hero"><div className="eyebrow">FROM RESUME TO REAL OPPORTUNITY</div><h1>找到值得投的岗位，<br /><em>看清为什么匹配。</em></h1><p>上传简历，写下你的偏好。从公开来源寻找岗位，给出技能、经验、方向三维度分析，再针对一个岗位写出具体修改草稿。</p><div className="hero-actions"><a className="primary" href="#workspace">开始匹配 ↗</a><button className="secondary" onClick={loadDemo}>先看虚构演示</button></div><div className="hero-foot">每个真实结果都提供来源链接 · 评分仅辅助排序 · 投递前请核实岗位状态</div></section>
    {showHistory && <section className="history panel"><div className="history-head"><div><h2>本机历史记录</h2><p>仅保存在当前浏览器。手动保存时会包含简历文字。</p></div><button className="text-button" disabled={!history.length} onClick={() => { localStorage.removeItem(historyKey); setHistory([]); setNotice("本机历史记录已清空。"); }}>清空记录</button></div>{history.length ? history.map(run => <button className="history-row" key={run.id} onClick={() => restoreRun(run)}><span>{new Date(run.at).toLocaleString("zh-CN")}</span><b>{run.preference || "未填写偏好"}</b><small>{run.jobs.length} 个岗位 · 点击恢复</small></button>) : <p className="muted">暂无保存记录。</p>}</section>}
    <section id="workspace" className="workspace"><div className="section-heading"><span className="step">01</span><div><h2>告诉我们你的经历</h2><p>先看见真实经历，再判断岗位要求。</p></div></div>
      <div className="input-grid"><div className="panel"><div className="panel-head"><label htmlFor="resume">简历内容</label><span>{resume.trim().length} / 18000 字</span></div><div className="upload" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); void extract(e.dataTransfer.files[0]); }}><input type="file" aria-label="上传 PDF 或图片简历" accept=".pdf,.png,.jpg,.jpeg,.jpj,application/pdf,image/png,image/jpeg" disabled={!!busy} onChange={e => { const file = e.currentTarget.files?.[0]; e.currentTarget.value = ""; void extract(file); }} /><strong>↑ 拖拽或点击上传 PDF / 图片</strong><small>支持 PDF、PNG、JPG/JPEG；不超过 10 MB，也可粘贴文字</small></div>{fileName && <p className="file-name">已读取 {fileName}</p>}<textarea id="resume" value={resume} maxLength={18000} onChange={e => { setResume(e.target.value); if (demo) { setJobs([]); setSelected(null); } setDemo(false); }} placeholder="在这里粘贴简历。建议先移除姓名、电话、邮箱等不需要分析的信息。" /></div>
      <div className="panel preference-panel"><div className="panel-head"><label htmlFor="preference">求职偏好 <small>选填</small></label><span>{preference.length} / 1000 字</span></div><p className="hint">岗位方向、城市、薪资和成长优先级可以一起写。越具体，搜索范围越明确。</p><textarea id="preference" value={preference} maxLength={1000} onChange={e => setPreference(e.target.value)} placeholder="例如：上海 AI 产品经理，20k+，成长机会比薪资更重要；希望避免长期加班。" /><div className="tip"><b>隐私提示</b><p>本站不自动保存。只有点击“保存本次结果”才会写入当前浏览器。</p></div></div></div>
      <div className="action-panel"><div><b>准备好开始了吗？</b><p>检索公开岗位并核对来源。最多展示 8 个，具体取决于可核对的公开岗位。</p></div><button className="primary" disabled={!!busy || resume.trim().length < 100} onClick={() => match()}>{busy === "extract" ? "正在识别简历…" : busy === "match" ? "正在检索岗位…" : "开始匹配 ↗"}</button></div>
      {busy && <div className="progress" role="status"><span className={busy === "extract" ? "active" : "done"}>① 简历读取</span><span className={busy === "match" ? "active" : ""}>② 公开岗位检索</span><span className={busy === "optimize" ? "active" : ""}>③ 针对岗位改写</span></div>}
      {error && <div className="error" role="alert">{error}</div>}{notice && <div className="notice" role="status">{notice}</div>}
    </section>
    <section id="results" className="results"><div className="section-heading"><span className="step">02</span><div><h2>岗位匹配结果</h2><p>{demo ? "以下均为虚构演示岗位" : "仅展示有搜索来源且简历证据可核对的岗位"}</p></div>{jobs.length > 0 && !demo && <button className="text-button" disabled={!!busy} onClick={() => match(true)}>换一批 ↗</button>}</div>
      {jobs.length === 0 ? <div className="empty-state"><strong>还没有匹配结果</strong><p>上传简历后开始搜索，或先体验虚构示例。</p></div> : <><div className="job-grid">{jobs.map((job, i) => <article className="job-card" key={job.sourceUrl + i}><div className="job-card-top"><span>{demo ? "虚构演示" : "公开来源 · 潜力分"}</span><strong>{job.overall}<small>/100</small></strong></div><h3>{job.title}</h3><p className="company">{job.company} · {job.city} · {job.salary}</p><p className="reason">{job.reason}</p><div className="score-grid"><span>技能 <b>{job.skills}</b></span><span>经验 <b>{job.experience}</b></span><span>方向 <b>{job.direction}</b></span></div><button className="card-link" onClick={event => { detailTriggerRef.current = event.currentTarget; setSelected(job); setOptimization(null); setDetailError(""); }}>查看依据与详情 ↗</button></article>)}</div><div className="results-foot"><span>推荐潜力分会适度计入可迁移能力，是鼓励探索的模型估计，并非录用概率。请投递前核对岗位来源页。</span>{!demo && <button className="secondary" onClick={saveRun}>保存本次结果（含简历）</button>}</div></>}
    </section>
    {selected && <JobDetailModal key={selected.sourceUrl} job={selected} optimization={optimization} busy={busy === "optimize"} demo={demo} error={detailError} onClose={closeDetail} onOptimize={optimize} />}
    <footer>职芽 JobSprout · 第一版原型 <span>公开岗位信息仅供参考，招聘状态以来源平台为准。</span></footer>
  </main>;
}
