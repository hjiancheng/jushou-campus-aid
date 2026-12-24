"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowRight, Clock, History, Inbox, RefreshCw, ShieldAlert, ShieldCheck, Sparkles, X } from "lucide-react";
import { useShell } from "@/components/AppShell";
import OpsNav from "@/components/OpsNav";
import { Alert, Badge, Button, buttonClass, EmptyState, LoadingBlock } from "@/components/ui";
import { api, ApiError } from "@/lib/client/api";
import { cn } from "@/lib/client/cn";
import { formatDateTime, KIND_LABEL, relativeTime } from "@/lib/client/format";
import type { Severity, Task } from "@/lib/shared/types";

interface QueueData { items: Task[]; pendingCount: number; highRiskCount: number; pendingReportCount?: number }
const RISK_LABEL: Record<Severity, string> = { high: "高风险", medium: "需留意", low: "提示" };
const RISK_TONE: Record<Severity, "danger" | "warn" | "neutral"> = { high: "danger", medium: "warn", low: "neutral" };
/** 审核详情页处理完成后写入的一次性提示，SAME_TAB 重定向后在此读取并移除。 */
const REVIEW_NOTICE_KEY = "jushou:ops-review-notice";

export default function OpsReviewsPage() {
  const user = useShell();
  const router = useRouter();
  const [data, setData] = useState<QueueData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [forbidden, setForbidden] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => { if (user.role === "student") router.replace("/hall"); }, [user.role, router]);

  useEffect(() => {
    try {
      const text = window.sessionStorage.getItem(REVIEW_NOTICE_KEY);
      if (text) {
        window.sessionStorage.removeItem(REVIEW_NOTICE_KEY);
        setNotice(text);
      }
    } catch { /* 存储不可用时忽略一次性提示 */ }
  }, []);

  const load = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true); else setLoading(true);
    setError("");
    try {
      setData(await api<QueueData>("/api/ops/reviews"));
      setForbidden(false);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setForbidden(true);
      } else {
        setError(err instanceof ApiError ? err.message : "队列加载失败，请稍后再试");
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);
  useEffect(() => { if (user.role === "operator") void load(); }, [load, user.role]);

  if (user.role === "student") {
    return <LoadingBlock label="正在返回大厅…" />;
  }
  if (forbidden) {
    return (
      <div className="mx-auto max-w-[1140px]">
        <OpsNav className="mb-4" />
        <EmptyState
          icon={<ShieldAlert size={22} />}
          title="无权访问待审核队列"
          description="运营工作台仅对运营人员开放。如确认有权限，请重新登录后再试。"
          className="bg-white"
          action={(
            <div className="flex flex-wrap justify-center gap-2.5">
              <Link href="/" className={buttonClass("primary", "md")}>返回首页</Link>
              <Button variant="outline" onClick={() => { setForbidden(false); void load(); }}><RefreshCw size={15} /> 重新加载</Button>
            </div>
          )}
        />
      </div>
    );
  }
  if (user.role !== "operator") {
    return <LoadingBlock label="正在确认运营身份…" />;
  }

  const mediumCount = data?.items.filter((t) => t.riskLevel === "medium").length ?? 0;
  const aiAssisted = data?.items.filter((t) => t.riskFlags.some((f) => f.source === "ai")).length ?? 0;
  const busy = loading || refreshing;

  return (
    <div className="mx-auto max-w-[1140px]">
      <OpsNav className="mb-4" />

      <section className="relative overflow-hidden rounded-[24px] bg-brand-dark px-4 py-5 text-white sm:rounded-[28px] sm:px-6 sm:py-7 md:px-9 md:py-8">
        <div className="pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full bg-white/[0.045]" />
        <div className="pointer-events-none absolute -bottom-32 right-24 h-72 w-72 rounded-full border border-white/[0.07]" />
        <div className="relative flex flex-wrap items-end justify-between gap-4 sm:gap-6">
          <div>
            <p className="flex items-center gap-2 text-[10px] font-semibold tracking-[0.16em] text-white/55 sm:text-[11px] sm:tracking-[0.18em]"><span className="h-px w-6 bg-white/40" /> OPS · MODERATION DESK</p>
            <h1 className="mt-2 font-serif text-[27px] font-bold tracking-tight sm:mt-3 sm:text-[32px] md:text-[40px]">待审核队列</h1>
            <p className="mt-1.5 max-w-xl text-[13px] leading-relaxed text-white/65 sm:mt-2 sm:text-sm">只展示等待审核的任务。已处理记录请到操作日志查看；先看高风险，再做决定，规则与 AI 只提供线索。</p>
          </div>
          <Button variant="outline" onClick={() => void load(true)} loading={busy} className="!border-white/20 !bg-white/10 !text-white hover:!bg-white/15"><RefreshCw size={15} /> 刷新队列</Button>
        </div>

        <div className="relative mt-5 grid grid-cols-3 gap-2 sm:mt-7 sm:gap-3">
          <div className="rounded-xl bg-white/[0.08] px-2.5 py-2.5 backdrop-blur-sm sm:rounded-2xl sm:px-4 sm:py-3.5">
            <p className="text-[10px] leading-snug text-white/55 sm:text-[11px]">待审核</p>
            <p className="mt-1 flex items-baseline gap-1 font-serif text-2xl font-bold sm:text-3xl">{data?.pendingCount ?? "—"}<span className="font-sans text-[10px] font-normal text-white/50 sm:text-xs">件</span></p>
          </div>
          <div className="rounded-xl bg-white/[0.08] px-2.5 py-2.5 backdrop-blur-sm sm:rounded-2xl sm:px-4 sm:py-3.5">
            <p className="flex items-start gap-1.5 text-[10px] leading-snug text-white/55 sm:text-[11px]"><span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#ffb29d]" /> 高风险待审</p>
            <p className="mt-1 font-serif text-2xl font-bold sm:text-3xl">{data?.highRiskCount ?? "—"}<span className="font-sans text-[10px] font-normal text-white/50 sm:hidden"> 件</span><span className="ml-1.5 hidden font-sans text-xs font-normal text-white/50 sm:inline">件优先处理</span></p>
          </div>
          <div className="rounded-xl bg-white/[0.08] px-2.5 py-2.5 backdrop-blur-sm sm:rounded-2xl sm:px-4 sm:py-3.5">
            <p className="flex items-start gap-1.5 text-[10px] leading-snug text-white/55 sm:text-[11px]"><Sparkles size={11} className="mt-0.5 shrink-0" /> <span>需留意 / 有 AI 线索</span></p>
            <p className="mt-1 flex flex-wrap items-baseline font-serif text-2xl font-bold sm:text-3xl">{data ? mediumCount : "—"}<span className="mx-0.5 font-sans text-xs font-normal text-white/35 sm:mx-1.5">/</span>{data ? aiAssisted : "—"}<span className="ml-1.5 hidden font-sans text-xs font-normal text-white/50 sm:inline">件</span></p>
          </div>
        </div>
      </section>

      <div className="mt-6 flex items-start gap-2.5 rounded-2xl border border-line bg-white px-4 py-3 text-xs leading-relaxed text-muted">
        <ShieldCheck size={16} className="mt-0.5 shrink-0 text-brand" />
        <p><span className="font-semibold text-ink">人工审核是发布前的最后一道门，但这里只展示待审核任务。</span> 高风险任务优先处理；通过前请核对时间是否已过、地点是否具体，以及任务是否涉及金钱交易或违规内容。通过或驳回后任务会离开本队列，审核决定可在 <Link href="/ops/audit" className="inline-flex items-center gap-0.5 font-semibold text-brand underline-offset-2 hover:underline">操作日志<ArrowRight size={12} /></Link> 中回查。</p>
      </div>

      <div className="mt-6">
        {notice ? (
          <Alert tone="good" className="reveal mb-4 flex flex-wrap items-start justify-between gap-2">
            <span className="flex items-start gap-2"><ShieldCheck size={16} className="mt-0.5 shrink-0" /> {notice}</span>
            <button type="button" onClick={() => setNotice("")} aria-label="关闭提示" className="rounded-md p-0.5 transition hover:bg-white/60"><X size={14} /></button>
          </Alert>
        ) : null}
        {error && !data ? (
          <Alert tone="danger" className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <span>{error}</span>
            <button type="button" onClick={() => void load()} className="rounded-lg border border-danger/20 bg-white px-2.5 py-1 text-[11px] font-semibold text-danger transition hover:bg-danger hover:text-white">重试</button>
          </Alert>
        ) : null}
        {error && data ? (
          <Alert tone="danger" className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <span>刷新失败：{error}。下方仍是上一次加载的待审核队列。</span>
            <button type="button" onClick={() => void load(true)} disabled={busy} className="rounded-lg border border-danger/20 bg-white px-2.5 py-1 text-[11px] font-semibold text-danger transition hover:bg-danger hover:text-white disabled:opacity-50">重试</button>
          </Alert>
        ) : null}
        {loading && !data ? <LoadingBlock label="正在整理待审核队列…" /> : null}
        {data && data.items.length === 0 ? (
          <EmptyState
            icon={<Inbox size={22} />}
            title="待审核队列已清空"
            description="目前没有等待审核的互助。已处理记录请到操作日志查看；新的提交会按风险优先级出现在这里。"
            action={(
              <div className="flex flex-wrap justify-center gap-2.5">
                <Button variant="outline" loading={busy} onClick={() => void load(true)}><RefreshCw size={15} /> 刷新看看</Button>
                <Link href="/ops/audit" className={buttonClass("primary", "md")}><History size={15} /> 查看操作日志</Link>
              </div>
            )}
          />
        ) : null}
        {data && data.items.length > 0 ? (
          <div className={cn("space-y-3.5", busy && "opacity-60")}>
            {data.items.map((task, index) => (
              <article key={task.id} className="group relative overflow-hidden rounded-2xl border border-line bg-white p-4 transition hover:border-brand/30 hover:shadow-[0_12px_36px_-22px_rgba(20,32,51,0.3)] sm:p-5 md:p-6">
                <span className={cn("absolute inset-y-0 left-0 w-1", task.riskLevel === "high" ? "bg-danger" : task.riskLevel === "medium" ? "bg-warn" : "bg-line")} />
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-semibold tabular-nums text-subtle">#{String(index + 1).padStart(2, "0")}</span>
                  <Badge tone={RISK_TONE[task.riskLevel]}>{task.riskLevel === "high" ? <AlertTriangle size={11} /> : null}{RISK_LABEL[task.riskLevel]}</Badge>
                  <Badge tone={task.kind === "together" ? "good" : "brand"}>{KIND_LABEL[task.kind]}</Badge>
                  <Badge tone="neutral">待审核</Badge>
                  <span className="ml-auto flex items-center gap-1.5 text-[11px] text-subtle"><Clock size={12} /> {relativeTime(task.createdAt)}提交</span>
                </div>
                <div className="mt-3 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                  <div className="min-w-0 flex-1">
                    <Link href={`/ops/reviews/${task.id}`} className="inline-flex min-h-11 items-center font-serif text-lg font-bold leading-snug tracking-tight text-ink transition group-hover:text-brand sm:text-xl md:text-[22px]">{task.title}</Link>
                    <p className="mt-2 line-clamp-2 max-w-3xl text-[13px] leading-relaxed text-muted">{task.description}</p>
                    <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-[11px] text-subtle">
                      <span>发布者 <span className="font-medium text-muted">{task.publisherName}</span></span>
                      <span>开始 <span className="font-medium text-muted">{formatDateTime(task.startAt)}</span></span>
                      <span>{task.locationFrom} → {task.locationTo}</span>
                    </div>
                    {task.riskFlags.length > 0 ? (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {task.riskFlags.slice(0, 3).map((flag, i) => (
                          <span key={`${flag.category}-${i}`} className={cn("inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px]", flag.source === "ai" ? "bg-[#f1edff] text-[#5b46b5]" : flag.severity === "high" ? "bg-danger-soft text-danger" : flag.severity === "medium" ? "bg-warn-soft text-warn" : "bg-paper text-muted")}>
                            {flag.source === "ai" ? <Sparkles size={11} /> : <AlertTriangle size={11} />}
                            {flag.source === "ai" ? "AI · " : "规则 · "}{flag.category || "线索"}
                          </span>
                        ))}
                        {task.riskFlags.length > 3 ? <span className="px-1 py-1 text-[11px] text-subtle">+{task.riskFlags.length - 3} 条</span> : null}
                      </div>
                    ) : <p className="mt-3 text-[11px] text-subtle">系统规则未给出风险线索 · 仍请人工核对原文</p>}
                  </div>
                  <Link href={`/ops/reviews/${task.id}`} className={buttonClass("primary", "md", "w-full md:w-auto md:shrink-0")}>查看详情 <ArrowRight size={15} /></Link>
                </div>
              </article>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
