"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  AlertTriangle, ArrowLeft, CalendarDays, Check, CheckCircle2, Clock, FileText, History, Info, ListChecks, MapPin, RefreshCw, Scale, ShieldCheck, Sparkles, UserRound, Users, XCircle,
} from "lucide-react";
import { useShell } from "@/components/AppShell";
import OpsNav from "@/components/OpsNav";
import { Alert, Avatar, Badge, Button, buttonClass, LoadingBlock, Textarea } from "@/components/ui";
import { api, ApiError } from "@/lib/client/api";
import { cn } from "@/lib/client/cn";
import { formatDateTime, KIND_LABEL, STATUS_LABEL, statusTone } from "@/lib/client/format";
import { buildReviewEvidenceBrief, type ReviewBriefTone } from "@/lib/shared/review-brief";
import type { Severity, Task } from "@/lib/shared/types";

interface AiResultView {
  summary?: string;
  suggestedFields?: { title?: string; description?: string };
  missingFields?: string[];
  riskFlags?: { category?: string; quote?: string; reason?: string; severity?: Severity }[];
  suggestedAction?: "normal" | "review";
  toolChecks?: { status?: "pass" | "warn" | string }[];
}
interface ReviewData {
  task: Task;
  publisher: { id: string; name: string; email: string; studentNo: string; contact: string } | null;
  moderation: { id: string; status: string; reviewer_id: string | null; reason: string | null; created_at: string; decided_at: string | null } | null;
  aiReview: { id: string; provider: string; model: string; result: AiResultView | null; acceptedFields: string[]; createdAt: string } | null;
  reports?: Array<{ status: "pending" | "resolved" | "dismissed"; scope: "public" | "in_task"; evidenceBody: string | null }>;
  publisherHistory?: { total: number; published: number; rejected: number; pending: number } | null;
}
const RISK_LABEL: Record<Severity, string> = { high: "高风险", medium: "需留意", low: "提示" };
const RISK_TONE: Record<Severity, "danger" | "warn" | "neutral"> = { high: "danger", medium: "warn", low: "neutral" };
const FIELD_LABEL: Record<string, string> = { title: "标题", description: "说明", locationFrom: "起点", locationTo: "终点", startAt: "开始时间", endAt: "结束时间", capacity: "名额" };
const BRIEF_TONE: Record<ReviewBriefTone, { box: string; dot: string; value: string }> = {
  danger: { box: "border-danger/20 bg-danger-soft/45", dot: "bg-danger", value: "text-danger" },
  warn: { box: "border-warn/25 bg-warn-soft/50", dot: "bg-warn", value: "text-warn" },
  brand: { box: "border-brand/15 bg-brand-soft/50", dot: "bg-brand", value: "text-brand" },
  neutral: { box: "border-line bg-paper/55", dot: "bg-subtle", value: "text-ink" },
};

export default function OpsReviewDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const user = useShell();
  const router = useRouter();
  const [data, setData] = useState<ReviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [decision, setDecision] = useState<"approve" | "reject" | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [actionError, setActionError] = useState("");
  const decisionRef = useRef<HTMLDivElement>(null);

  useEffect(() => { if (user.role === "student") router.replace("/hall"); }, [user.role, router]);

  const load = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true); else setLoading(true);
    setError("");
    try {
      setData(await api<ReviewData>(`/api/ops/reviews/${id}`));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "加载审核单失败，请稍后再试");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [id]);
  useEffect(() => { if (user.role === "operator") void load(); }, [load, user.role]);

  const choose = (next: "approve" | "reject") => {
    setDecision(next);
    setReason("");
    setActionError("");
  };

  useEffect(() => {
    if (!decision || !window.matchMedia("(max-width: 1023px)").matches) return;
    decisionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [decision]);

  const submitDecision = async () => {
    if (!decision) return;
    if (decision === "reject" && reason.trim().length < 2) {
      setActionError("驳回必须填写原因，至少 2 个字，发布者会看到它。");
      return;
    }
    setBusy(true);
    setActionError("");
    try {
      const result = await api<ReviewData>(`/api/ops/reviews/${id}`, {
        method: "POST",
        body: JSON.stringify({ decision, reason: reason.trim() }),
      });
      const message = decision === "approve"
        ? `已通过「${result.task.title}」的审核，任务已进入大厅并通知发布者。`
        : `已驳回「${result.task.title}」，驳回原因已通知发布者，对方可修改后重新提交。`;
      // 待审核队列页在挂载时读取并移除这条一次性提示
      try { window.sessionStorage.setItem("jushou:ops-review-notice", message); } catch { /* 存储不可用时忽略提示 */ }
      setData(result);
      setDecision(null);
      setReason("");
      window.dispatchEvent(new Event("jushou:refresh"));
      router.push("/ops/reviews");
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "操作失败，请稍后再试");
    } finally {
      setBusy(false);
    }
  };

  if (user.role !== "operator") return <LoadingBlock label="正在确认运营身份…" />;
  if (loading) return <LoadingBlock label="正在打开审核单…" />;
  if (!data) {
    return (
      <div className="mx-auto max-w-xl py-16 text-center">
        <Alert tone="danger">{error || "没有找到这张审核单"}</Alert>
        <div className="mt-5 flex justify-center gap-3">
          <Link href="/ops/reviews" className={buttonClass("outline", "md")}>返回待审核队列</Link>
          <Button onClick={() => void load()}>重新加载</Button>
        </div>
      </div>
    );
  }

  const { task, publisher, moderation, aiReview } = data;
  const ruleFlags = task.riskFlags.filter((flag) => flag.source !== "ai");
  const aiResult = aiReview?.result ?? null;
  const pending = task.status === "pending_review";
  const riskLevel: Severity = task.riskLevel;
  const accepted = aiReview?.acceptedFields ?? [];
  const evidenceBrief = buildReviewEvidenceBrief({
    ruleFlags,
    aiReview: aiReview ? { acceptedFields: aiReview.acceptedFields, result: aiResult } : null,
    reports: data.reports ?? [],
    publisherHistory: data.publisherHistory ?? null,
  });

  return (
    <div className="mx-auto max-w-[1180px]">
      <OpsNav className="mb-2" />
      <div className="-mt-2 flex flex-wrap items-center justify-between gap-x-3">
        <Link href="/ops/reviews" className="inline-flex min-h-11 items-center gap-1.5 text-xs font-medium text-muted transition hover:text-brand"><ArrowLeft size={14} /> 返回待审核队列</Link>
        <div className="flex items-center gap-1">
          <Link href="/ops/audit" className="inline-flex min-h-11 touch-manipulation items-center gap-1.5 rounded-lg px-2 text-xs text-subtle transition hover:bg-white hover:text-brand"><History size={13} /> 操作日志</Link>
          <button type="button" onClick={() => void load(true)} disabled={loading || refreshing} className="inline-flex min-h-11 touch-manipulation items-center gap-1.5 rounded-lg px-2 text-xs text-subtle transition hover:bg-white hover:text-ink disabled:opacity-60"><RefreshCw size={13} className={loading || refreshing ? "animate-spin" : ""} /> 刷新这张审核单</button>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Badge tone={RISK_TONE[riskLevel]}><AlertTriangle size={11} /> {RISK_LABEL[riskLevel]}</Badge>
        <Badge tone={task.kind === "together" ? "good" : "brand"}>{KIND_LABEL[task.kind]}</Badge>
        <Badge tone={statusTone(task.status)}>{STATUS_LABEL[task.status]}</Badge>
        <span className="ml-auto text-[11px] text-subtle">提交于 {formatDateTime(task.createdAt)}</span>
      </div>
      <h1 className="mt-3 max-w-3xl font-serif text-[26px] font-bold leading-[1.35] tracking-tight text-ink sm:text-[30px] md:text-[38px]">{task.title}</h1>
      {error ? (
        <Alert tone="danger" className="reveal mt-5 flex flex-wrap items-center justify-between gap-2">
          <span>{error}</span>
          <button type="button" onClick={() => void load(true)} disabled={refreshing} className="rounded-lg border border-danger/20 bg-white px-2.5 py-1 text-[11px] font-semibold text-danger transition hover:bg-danger hover:text-white disabled:opacity-50">重试</button>
        </Alert>
      ) : null}

      <section className="mt-6 rounded-2xl border border-brand/15 bg-gradient-to-br from-brand-soft/55 via-white to-white p-5 md:p-6" aria-label="审核副驾证据摘要">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-bold text-ink"><Scale size={16} className="text-brand" /> 审核副驾 · 证据摘要</h2>
          <span className="rounded-full border border-brand/10 bg-white/80 px-2.5 py-1 text-[10px] font-medium text-brand">确定性整理 · 不调用模型 · 不给出裁决</span>
        </div>
        <p className="mt-2.5 text-[13px] leading-relaxed text-ink/80">{evidenceBrief.summary}</p>
        <dl className="mt-4 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
          {evidenceBrief.facts.map((fact) => {
            const tone = BRIEF_TONE[fact.tone];
            return (
              <div key={fact.id} className={cn("rounded-xl border px-3.5 py-3", tone.box)}>
                <dt className="flex items-center gap-1.5 text-[10px] font-medium text-subtle"><span className={cn("h-1.5 w-1.5 rounded-full", tone.dot)} />{fact.label}</dt>
                <dd className={cn("mt-1 text-[13px] font-semibold leading-snug", tone.value)}>{fact.value}</dd>
                <p className="mt-1.5 text-[10.5px] leading-relaxed text-muted">{fact.detail}</p>
              </div>
            );
          })}
        </dl>
        <details className="mt-3 rounded-xl border border-line/80 bg-white/70 px-3.5 py-2.5 text-xs">
          <summary className="cursor-pointer font-medium text-ink/80">人工核对清单（{evidenceBrief.checklist.length} 项，不自动判定）</summary>
          <ul className="mt-2 space-y-1.5 pl-4 text-[11px] leading-relaxed text-muted">
            {evidenceBrief.checklist.map((item) => <li key={item} className="list-disc">{item}</li>)}
          </ul>
        </details>
        <p className="mt-2.5 text-[10.5px] leading-relaxed text-subtle">摘要只汇总当前审核单已有的原文、规则线索、AI 草稿记录与举报快照，不预测结果、不评价发布者人品，也不替代人工逐项核对。</p>
      </section>

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-5">
          <section className="rounded-2xl border border-line bg-white p-5 md:p-6">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
              <h2 className="flex items-center gap-2 text-sm font-bold text-ink"><FileText size={16} className="text-brand" /> 发布原文</h2>
              <span className="flex items-center gap-1.5 text-[11px] text-subtle"><ShieldCheck size={12} /> 以下内容由发布者填写</span>
            </div>
            <p className="mt-4 whitespace-pre-wrap rounded-xl bg-paper/60 px-4 py-4 text-[15px] leading-8 text-ink/90">{task.description}</p>
            <dl className="mt-4 grid gap-px overflow-hidden rounded-xl border border-line bg-line text-sm sm:grid-cols-2">
              <div className="bg-white px-4 py-3"><dt className="text-[11px] text-subtle">{task.kind === "together" ? "集合地点" : "起点 / 取件处"}</dt><dd className="mt-1.5 flex items-start gap-1.5 font-medium text-ink"><MapPin size={14} className="mt-0.5 shrink-0 text-brand" />{task.locationFrom}</dd></div>
              <div className="bg-white px-4 py-3"><dt className="text-[11px] text-subtle">{task.kind === "together" ? "活动地点" : "送达 / 交接处"}</dt><dd className="mt-1.5 flex items-start gap-1.5 font-medium text-ink"><MapPin size={14} className="mt-0.5 shrink-0 text-brand" />{task.locationTo}</dd></div>
              <div className="bg-white px-4 py-3"><dt className="text-[11px] text-subtle">开始时间</dt><dd className="mt-1.5 flex items-center gap-1.5 font-medium text-ink"><CalendarDays size={14} className="shrink-0 text-brand" />{formatDateTime(task.startAt)}</dd></div>
              <div className="bg-white px-4 py-3"><dt className="text-[11px] text-subtle">{task.kind === "together" ? "招收同伴" : "需要帮手"}</dt><dd className="mt-1.5 flex items-center gap-1.5 font-medium text-ink"><Users size={14} className="shrink-0 text-brand" />{task.capacity} 人{task.endAt ? <span className="ml-2 text-xs font-normal text-subtle">至 {formatDateTime(task.endAt)}</span> : null}</dd></div>
            </dl>
          </section>

          <section className="rounded-2xl border border-line bg-white p-5 md:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-bold text-ink"><ShieldCheck size={16} className="text-brand" /> 规则线索</h2>
              <span className="rounded-full bg-paper px-2.5 py-1 text-[10px] text-subtle">确定性规则扫描 · 仅提示，不自动判定</span>
            </div>
            {ruleFlags.length === 0 ? (
              <div className="mt-4 flex items-center gap-2 rounded-xl bg-good-soft/60 px-4 py-3 text-xs text-good"><CheckCircle2 size={15} /> 未命中规则词库，请继续结合原文人工判断。</div>
            ) : (
              <div className="mt-4 space-y-2.5">
                {ruleFlags.map((flag, index) => (
                  <div key={index} className={cn("rounded-xl border px-4 py-3", flag.severity === "high" ? "border-danger/15 bg-danger-soft/45" : flag.severity === "medium" ? "border-warn/20 bg-warn-soft/55" : "border-line bg-paper/60")}>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={RISK_TONE[flag.severity]}>{RISK_LABEL[flag.severity]}</Badge>
                      <span className="text-xs font-semibold text-ink">{flag.category}</span>
                    </div>
                    {flag.quote ? <p className="mt-2 border-l-2 border-current/20 pl-3 text-sm font-medium leading-relaxed text-ink">“{flag.quote}”</p> : null}
                    <p className="mt-1.5 text-xs leading-relaxed text-muted">{flag.reason}</p>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-line bg-white p-5 md:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-bold text-ink"><Sparkles size={16} className="text-[#6a54c7]" /> AI 草稿（发布阶段）</h2>
              {aiReview ? <span className="rounded-full bg-[#f1edff] px-2.5 py-1 text-[10px] font-medium text-[#5b46b5]">{aiReview.provider} · {aiReview.model}</span> : null}
            </div>
            {!aiReview ? (
              <div className="mt-4 rounded-xl bg-paper px-4 py-4 text-xs leading-relaxed text-muted">
                <p className="flex items-center gap-2 font-semibold text-ink"><Info size={14} /> 未生成 AI 草稿 · 无 AI 记录</p>
                <p className="mt-1.5">任务提交时没有可用的 AI 草稿：可能是发布者未使用 AI 辅助、未配置 AI 服务，或调用失败。这不影响审核继续进行，请以任务原文为准。</p>
              </div>
            ) : !aiResult ? (
              <div className="mt-4 rounded-xl bg-paper px-4 py-4 text-xs leading-relaxed text-muted">
                <p className="flex items-center gap-2 font-semibold text-ink"><Info size={14} /> 未生成 AI 草稿 · 无可用内容</p>
                <p className="mt-1.5">这条 AI 记录没有可解析的草稿内容{aiReview.createdAt ? `（生成于 ${formatDateTime(aiReview.createdAt)}）` : ""}。这不影响审核继续进行，请以任务原文为准。</p>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                <div className="rounded-xl bg-[#f7f4ff] px-4 py-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold tracking-wide text-[#6a54c7]">AI 摘要 · 发布阶段生成，仅作线索，不是事实认定</p>
                    <span className={cn("rounded-full px-2.5 py-1 text-[11px] font-medium", aiResult.suggestedAction === "review" ? "bg-warn-soft text-warn" : "bg-good-soft text-good")}>{aiResult.suggestedAction === "review" ? "AI 建议人工重点复核" : "AI 未建议重点复核"}</span>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-ink/85">{aiResult.summary || "AI 未返回摘要。"}</p>
                  {aiReview.createdAt ? <p className="mt-2 text-[11px] text-subtle">草稿生成时间：{formatDateTime(aiReview.createdAt)}</p> : null}
                </div>

                <div className="rounded-xl border border-line px-4 py-3.5">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-ink"><ListChecks size={14} className="text-[#6a54c7]" /> 缺失项提醒</p>
                  {aiResult.missingFields && aiResult.missingFields.length > 0 ? (
                    <ul className="mt-2 flex flex-wrap gap-1.5">
                      {aiResult.missingFields.map((field, index) => <li key={`${field}-${index}`} className="rounded-full bg-paper px-2.5 py-1 text-[11px] leading-relaxed text-muted">{field}</li>)}
                    </ul>
                  ) : <p className="mt-1.5 text-xs leading-relaxed text-muted">AI 未提示缺失信息。</p>}
                </div>

                <div className="rounded-xl border border-line px-4 py-3.5">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-ink"><AlertTriangle size={14} className="text-[#6a54c7]" /> 风险提醒</p>
                  {aiResult.riskFlags && aiResult.riskFlags.length > 0 ? (
                    <div className="mt-2.5 space-y-2.5">
                      {aiResult.riskFlags.map((flag, index) => (
                        <div key={index} className="rounded-xl border border-[#e6defd] px-4 py-3">
                          <div className="flex flex-wrap items-center gap-2"><Badge tone={RISK_TONE[flag.severity ?? "medium"]}>{RISK_LABEL[flag.severity ?? "medium"]}</Badge><span className="text-xs font-semibold text-ink">{flag.category || "其他线索"}</span><span className="ml-auto text-[10px] text-[#6a54c7]">AI 线索</span></div>
                          {flag.quote ? <p className="mt-2 border-l-2 border-[#cfc1fa] pl-3 text-sm font-medium leading-relaxed text-ink">“{flag.quote}”</p> : null}
                          <p className="mt-1.5 text-xs leading-relaxed text-muted">{flag.reason}</p>
                        </div>
                      ))}
                    </div>
                  ) : <p className="mt-1.5 text-xs leading-relaxed text-muted">AI 未在这条发布中发现风险线索。</p>}
                </div>

                {accepted.length > 0 ? <p className="text-[11px] leading-relaxed text-subtle">发布者采纳了 AI 建议字段：{accepted.map((field) => FIELD_LABEL[field] ?? field).join("、")}。采纳不代表平台认可，仍以当前原文为准。</p> : <p className="text-[11px] leading-relaxed text-subtle">模型输出仅用于辅助人工判断，可能遗漏或误判，不构成审核结论。</p>}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-line bg-white p-5 md:p-6">
            <h2 className="flex items-center gap-2 text-sm font-bold text-ink"><UserRound size={16} className="text-brand" /> 发布者与审核记录</h2>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Avatar name={task.publisherName} size="md" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-ink">{task.publisherName}</p>
                <p className="mt-0.5 text-xs text-subtle">{publisher?.studentNo ?? "—"} · {publisher?.email ?? "—"}{publisher?.contact ? ` · ${publisher.contact}` : ""}</p>
              </div>
            </div>
            <div className="mt-4 grid gap-2 rounded-xl bg-paper/60 px-4 py-3 text-[11px] leading-relaxed text-muted sm:grid-cols-3">
              <p><span className="block text-subtle">审核单</span>{moderation?.id ?? "—"}</p>
              <p><span className="block text-subtle">提交时间</span>{formatDateTime(task.createdAt)}</p>
              <p><span className="block text-subtle">上次更新时间</span>{formatDateTime(task.updatedAt)}</p>
            </div>
            {!pending && moderation ? (
              <div className="mt-3 flex items-start gap-2 rounded-xl bg-paper px-4 py-3 text-xs leading-relaxed text-muted">
                <Clock size={14} className="mt-0.5 shrink-0" />
                <span>审核已于 {moderation.decided_at ? formatDateTime(moderation.decided_at) : "—"} 处理{moderation.reason ? `，理由：${moderation.reason}` : ""}。</span>
              </div>
            ) : null}
          </section>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24">
          <div ref={decisionRef} className="rounded-2xl border border-line bg-white p-5">
            <p className="text-[11px] font-semibold tracking-[0.14em] text-brand">MAKE A DECISION</p>
            <h2 className="mt-1.5 font-serif text-xl font-bold tracking-tight text-ink">审核决定</h2>

            {!pending ? (
              <div className="mt-4">
                <Alert tone={task.status === "open" ? "good" : task.status === "rejected" ? "danger" : "info"}>
                  <p className="font-semibold">该任务已处理，仅可查看。</p>
                  <p className="mt-1">{task.status === "open" ? "审核结果为通过，任务已进入大厅。" : task.status === "rejected" ? `审核结果为驳回：${task.rejectReason || "不符合发布规范"}` : `当前任务状态：${STATUS_LABEL[task.status]}。`}</p>
                </Alert>
                <Link href="/ops/reviews" className={buttonClass("primary", "md", "mt-4 w-full")}>返回待审核队列</Link>
                <Link href="/ops/audit" className={buttonClass("outline", "md", "mt-2.5 w-full")}><History size={15} /> 查看操作日志</Link>
                <Link href={`/tasks/${task.id}`} className={buttonClass("ghost", "sm", "mt-2 w-full")}>查看任务页</Link>
              </div>
            ) : decision === null ? (
              <>
                <p className="mt-2 text-xs leading-relaxed text-muted">先阅读发布原文和线索，再做出决定。决定会立即生效并通知发布者。</p>
                <div className="mt-5 hidden space-y-2.5 lg:block">
                  <Button className="w-full" onClick={() => choose("approve")}><Check size={17} /> 通过并发布</Button>
                  <Button variant="outline" className="w-full !border-danger/25 !text-danger hover:!bg-danger-soft" onClick={() => choose("reject")}><XCircle size={17} /> 驳回并说明原因</Button>
                </div>
                <div className="mt-4 flex items-start gap-2 rounded-xl bg-paper px-3.5 py-3 text-[11px] leading-relaxed text-muted"><ShieldCheck size={14} className="mt-0.5 shrink-0 text-brand" /> AI 只能提供线索，最终的通过或驳回必须由你确认。</div>
              </>
            ) : (
              <div className="mt-3">
                <div className={cn("rounded-xl px-3.5 py-3 text-xs leading-relaxed", decision === "approve" ? "bg-good-soft text-good" : "bg-danger-soft text-danger")}>
                  {decision === "approve" ? "你正在选择「通过并发布」。通过后任务会立即进入大厅，开始时间已过则无法通过。" : "你正在选择「驳回」。请写明具体、可修改的原因，发布者会看到并修改后重新提交。"}
                </div>
                <label htmlFor="decision-reason" className="mt-4 block text-xs font-semibold text-ink">
                  {decision === "approve" ? "通过备注（可选）" : "驳回原因（必填）"}
                </label>
                <Textarea id="decision-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder={decision === "approve" ? "例如：信息完整，符合互助范围。" : "例如：任务中出现了有偿代课内容，请修改为无偿且合规的互助。"} maxLength={300} className="mt-2 min-h-[104px]" autoFocus />
                {actionError ? <p className="mt-2 text-xs font-medium text-danger" role="alert">{actionError}</p> : null}
                <div className="mt-4 flex gap-2.5">
                  <Button variant="outline" className="flex-1" onClick={() => { setDecision(null); setActionError(""); setReason(""); }} disabled={busy}>返回</Button>
                  <Button variant={decision === "approve" ? "primary" : "danger"} className="flex-1" onClick={() => void submitDecision()} loading={busy}>{decision === "approve" ? "确认通过" : "确认驳回"}</Button>
                </div>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-line bg-white p-5">
            <h3 className="text-xs font-bold text-ink">人工审核三问</h3>
            <ul className="mt-3 space-y-3 text-xs leading-relaxed text-muted">
              <li className="flex gap-2.5"><span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-brand-soft text-[10px] font-bold text-brand">1</span><span><span className="font-medium text-ink">是否在互助范围内？</span>无偿、校内、学生力所能及，不涉及金钱交易、代写代考或其他违规内容。</span></li>
              <li className="flex gap-2.5"><span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-brand-soft text-[10px] font-bold text-brand">2</span><span><span className="font-medium text-ink">时间地点是否清楚？</span>开始时间仍在将来，地点可到达，任务描述足以让同学判断能不能帮。</span></li>
              <li className="flex gap-2.5"><span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-brand-soft text-[10px] font-bold text-brand">3</span><span><span className="font-medium text-ink">是否安全、尊重？</span>没有让参与者承担明显人身或财产风险的表述，也没有索要隐私或线下单独见面等可疑要求。</span></li>
            </ul>
          </div>
        </aside>
      </div>

      {pending && decision === null ? (
        <div className="sticky bottom-[max(64px,calc(54px+env(safe-area-inset-bottom)))] z-30 mt-5 rounded-2xl border border-line bg-white/95 p-2.5 shadow-[0_18px_40px_-18px_rgba(20,32,51,0.35)] backdrop-blur-xl md:bottom-3 lg:hidden">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <Button className="flex-1 gap-1.5 px-2 text-[13px] sm:gap-2 sm:px-4 sm:text-sm" onClick={() => choose("approve")}><Check size={16} /> 通过并发布</Button>
            <Button variant="outline" className="flex-1 gap-1.5 !border-danger/25 px-2 text-[13px] !text-danger hover:!bg-danger-soft sm:gap-2 sm:px-4 sm:text-sm" onClick={() => choose("reject")}><XCircle size={16} /> 驳回并说明原因</Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
