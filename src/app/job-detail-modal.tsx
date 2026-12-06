"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { Job, Optimization } from "@/lib/jobs";

type Props = {
  job: Job;
  optimization: Optimization | null;
  busy: boolean;
  demo: boolean;
  error: string;
  onClose: () => void;
  onOptimize: (job: Job) => void;
};

export default function JobDetailModal({ job, optimization, busy, demo, error, onClose, onOptimize }: Props) {
  const [showOptimization, setShowOptimization] = useState(false);
  const dialogRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    return () => { document.body.style.overflow = previousOverflow; };
  }, []);

  useEffect(() => { if (optimization) setShowOptimization(true); }, [optimization]);
  useEffect(() => { if (showOptimization) backRef.current?.focus(); else closeRef.current?.focus(); }, [showOptimization]);

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape") { event.stopPropagation(); onClose(); return; }
    if (event.key !== "Tab") return;
    const focusable = dialogRef.current?.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])');
    if (!focusable?.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }

  return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="detail-modal" role="dialog" aria-modal="true" aria-labelledby="job-detail-title" ref={dialogRef} onKeyDown={handleKeyDown}>
      <div className="detail-head">
        <div><span className="eyebrow">{showOptimization ? "RESUME DRAFT" : "JOB DETAIL"}</span><h2 id="job-detail-title">{job.title}</h2><p>{job.company} · {job.city} · {job.salary}</p></div>
        <button className="modal-close" ref={closeRef} onClick={onClose} aria-label="关闭岗位详情">×</button>
      </div>
      {showOptimization && optimization ? <div className="modal-optimization">
        <button className="modal-back" ref={backRef} onClick={() => setShowOptimization(false)}>← 返回岗位详情</button>
        <h3>针对岗位的改写草稿</h3>
        <p className="muted">推荐潜力分：{job.overall}/100。使用前请核对完整 JD 与每条经历。</p>
        <div className="edit-grid">{([["强化点", optimization.strengthen], ["快速改进", optimization.quickWins]] as const).map(([title, items]) => <div className="panel" key={title}><h3>{title}</h3>{items.length ? items.map((item, i) => <div className="edit-item" key={i}><small>在哪里改 · {item.location}</small><p><b>原文</b> {item.original}</p><p><b>改成</b> {item.change}</p><p><b>原因</b> {item.why}</p></div>) : <p className="muted">暂无能从现有事实安全提出的改写。</p>}</div>)}</div>
        <div className="panel reposition"><h3>重新定位</h3><p><b>叙事角度：</b>{optimization.reposition.angle}</p><p><b>具体动作：</b>{optimization.reposition.action}</p><p><b>理由：</b>{optimization.reposition.why}</p></div>
        <div className="cautions"><b>使用前核对</b><ul>{optimization.cautions.map((item, i) => <li key={i}>{item}</li>)}</ul></div>
      </div> : <>
        <div className="detail-grid"><div className="panel"><h3>岗位关键要求</h3><p className="muted">根据公开搜索摘要提炼，请在来源页核对完整 JD。</p><ol>{job.jdHighlights.map((item, i) => <li key={i}>{item}</li>)}</ol></div><div className="panel"><h3>为什么推荐</h3><p>{job.reason}</p><div className="quote"><small>简历原文证据</small><p>“{job.resumeEvidence}”</p></div></div></div>
        {error && <div className="error" role="alert">{error}</div>}
        <div className="detail-actions"><button className="primary" disabled={busy} onClick={() => optimization ? setShowOptimization(true) : onOptimize(job)}>{busy ? "正在生成改写…" : optimization ? "查看改写草稿 ↗" : "针对此岗位优化简历 ↗"}</button>{!demo && <a className="secondary" href={job.sourceUrl} target="_blank" rel="noopener noreferrer">打开岗位来源 ↗</a>}</div>
      </>}
    </section>
  </div>;
}
