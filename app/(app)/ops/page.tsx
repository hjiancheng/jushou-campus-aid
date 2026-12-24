"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle, ArrowRight, CheckCircle2, ClipboardCheck, Clock, Flag, History, Inbox, RefreshCw, ShieldCheck, Sparkles,
  type LucideIcon,
} from "lucide-react";
import { useShell } from "@/components/AppShell";
import OpsNav from "@/components/OpsNav";
import { auditActionLabel, auditActionTone, formatAuditDetail, type AuditLogsPage } from "@/components/OpsAudit";
import { Alert, Badge, Button, buttonClass, EmptyState, LoadingBlock, type BadgeTone } from "@/components/ui";
import { api, ApiError } from "@/lib/client/api";
import { cn } from "@/lib/client/cn";
import { formatDateTime, KIND_LABEL, relativeTime } from "@/lib/client/format";
import type { Severity, Task, TaskReport } from "@/lib/shared/types";

interface ReviewQueueData {
  items: Task[];
  pendingCount: number;
  highRiskCount: number;
  pendingReportCount?: number;
}

interface ReportQueueData {
  items: TaskReport[];
  pendingCount?: number;
}

interface AiUsageData {
  totalCalls: number;
  successCalls: number;
  failedCalls: number;
  linkedReviews: number;
  adoptedReviews: number;
  adoptionRate: number | null;
  fieldCounts: Record<string, number>;
  note: string;
}

interface AuditScan {
  /** 第一页日志，用于展示最新几条 */
  latest: AuditLogsPage;
  /** 实际扫描到的日志条数 */
  scanned: number;
  total: number;
  truncated: boolean;
  /** 本地时间今天产生的人工审核通过 / 驳回数量 */
  todayReviewed: number;
  /** 近 7 天（含今天）人工审核通过 / 驳回数量 */
  weekReviewed: number;
}

interface Resource<T> {
  data: T | null;
  loading: boolean;
  error: string;
  forbidden: boolean;
}

const EMPTY_RESOURCE: Resource<never> = { data: null, loading: true, error: "", forbidden: false };
const AUDIT_PAGE_LIMIT = 50;
const AUDIT_MAX_PAGES = 10;

const RISK_LABEL: Record<Severity, string> = { high: "高风险", medium: "需留意", low: "提示" };
const RISK_TONE: Record<Severity, BadgeTone> = { high: "danger", medium: "warn", low: "neutral" };
const REPORT_STATUS_META: Record<TaskReport["status"], { label: string; tone: BadgeTone }> = {
  pending: { label: "待处理", tone: "warn" },
  resolved: { label: "举报成立 · 已处置", tone: "danger" },
  dismissed: { label: "举报驳回", tone: "neutral" },
};

const STAT_TONE = {
  brand: "bg-brand-soft text-brand",
  danger: "bg-danger-soft text-danger",
  warn: "bg-warn-soft text-warn",
  good: "bg-good-soft text-good",
} as const;
type StatTone = keyof typeof STAT_TONE;

function SectionLoading({ label }: { label: string }) {
  return (
    <div className="flex items-center justify-center gap-2.5 py-12 text-xs text-muted">
      <span className="spinner" aria-hidden /> {label}
    </div>
  );
}

function StatCard({
  href, label, value, unit, hint, icon: Icon, tone,
}: { href: string; label: string; value: number | null; unit: string; hint: string; icon: LucideIcon; tone: StatTone }) {
  return (
    <Link
      href={href}
      className="group rounded-2xl border border-line bg-white p-3.5 transition hover:border-brand/30 hover:shadow-[0_12px_36px_-22px_rgba(20,32,51,0.3)] sm:p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-muted transition group-hover:text-brand">{label}</p>
        <span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-xl", STAT_TONE[tone])}><Icon size={16} /></span>
      </div>
      <p className="mt-2.5 flex items-baseline gap-1 font-serif text-[30px] font-bold leading-none tracking-tight text-ink sm:text-[34px]">
        {value === null ? "—" : value}
        {value !== null ? <span className="font-sans text-[11px] font-normal text-subtle">{unit}</span> : null}
      </p>
      <p className="mt-2 break-words text-[11px] leading-relaxed text-subtle">{hint}</p>
    </Link>
  );
}

export default function OpsOverviewPage() {
  const user = useShell();
  const router = useRouter();
  const [reviews, setReviews] = useState<Resource<ReviewQueueData>>(EMPTY_RESOURCE);
  const [reports, setReports] = useState<Resource<ReportQueueData>>(EMPTY_RESOURCE);
  const [audit, setAudit] = useState<Resource<AuditScan>>(EMPTY_RESOURCE);
  const [ai, setAi] = useState<Resource<AiUsageData>>(EMPTY_RESOURCE);

  useEffect(() => { if (user.role === "student") router.replace("/hall"); }, [user.role, router]);

  const loadReviews = useCallback(async () => {
    setReviews((prev) => ({ ...prev, loading: true, error: "", forbidden: false }));
    try {
      const data = await api<ReviewQueueData>("/api/ops/reviews");
      setReviews({ data, loading: false, error: "", forbidden: false });
    } catch (err) {
      setReviews((prev) => ({
        ...prev,
        loading: false,
        error: err instanceof ApiError ? err.message : "待审核队列加载失败，请稍后再试",
        forbidden: err instanceof ApiError && err.status === 403,
      }));
    }
  }, []);

  const loadReports = useCallback(async () => {
    setReports((prev) => ({ ...prev, loading: true, error: "", forbidden: false }));
    try {
      const data = await api<ReportQueueData>("/api/ops/reports");
      setReports({ data, loading: false, error: "", forbidden: false });
    } catch (err) {
      setReports((prev) => ({
        ...prev,
        loading: false,
        error: err instanceof ApiError ? err.message : "举报队列加载失败，请稍后再试",
        forbidden: err instanceof ApiError && err.status === 403,
      }));
    }
  }, []);

  const loadAudit = useCallback(async () => {
    setAudit((prev) => ({ ...prev, loading: true, error: "", forbidden: false }));
    try {
      // 后端 /api/ops/audit 只支持 page / limit（limit 上限 50），没有日期或动作筛选；
      // 因此今日已审核量由最近若干页日志在前端统计，并在界面上如实说明统计范围。
      const first = await api<AuditLogsPage>(`/api/ops/audit?page=1&limit=${AUDIT_PAGE_LIMIT}`);
      const pagesToFetch = Math.min(first.totalPages, AUDIT_MAX_PAGES);
      const rest = pagesToFetch > 1
        ? await Promise.all(
          Array.from({ length: pagesToFetch - 1 }, (_, index) =>
            api<AuditLogsPage>(`/api/ops/audit?page=${index + 2}&limit=${AUDIT_PAGE_LIMIT}`)),
        )
        : [];
      const all = [...first.items, ...rest.flatMap((page) => page.items)];
      const now = new Date();
      const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      const weekStart = todayStart - 6 * 24 * 60 * 60 * 1000;
      let todayReviewed = 0;
      let weekReviewed = 0;
      for (const item of all) {
        if (item.action !== "moderation.approved" && item.action !== "moderation.rejected") continue;
        const at = new Date(item.created_at).getTime();
        if (Number.isNaN(at)) continue;
        if (at >= todayStart) todayReviewed += 1;
        if (at >= weekStart) weekReviewed += 1;
      }
      setAudit({
        data: { latest: first, scanned: all.length, total: first.total, truncated: first.total > all.length, todayReviewed, weekReviewed },
        loading: false,
        error: "",
        forbidden: false,
      });
    } catch (err) {
      setAudit((prev) => ({
        ...prev,
        loading: false,
        error: err instanceof ApiError ? err.message : "操作日志加载失败，请稍后再试",
        forbidden: err instanceof ApiError && err.status === 403,
      }));
    }
  }, []);

  const loadAi = useCallback(async () => {
    setAi((prev) => ({ ...prev, loading: true, error: "", forbidden: false }));
    try {
      const data = await api<AiUsageData>("/api/ops/ai");
      setAi({ data, loading: false, error: "", forbidden: false });
    } catch (err) {
      setAi((prev) => ({
        ...prev,
        loading: false,
        error: err instanceof ApiError ? err.message : "AI 使用观察加载失败，请稍后再试",
        forbidden: err instanceof ApiError && err.status === 403,
      }));
    }
  }, []);

  useEffect(() => {
    if (user.role !== "operator") return;
    void loadReviews();
    void loadReports();
    void loadAudit();
    void loadAi();
  }, [user.role, loadReviews, loadReports, loadAudit, loadAi]);

  if (user.role !== "operator") return <LoadingBlock label="正在确认运营身份…" />;

  const refreshing = reviews.loading || reports.loading || audit.loading || ai.loading;
  const refreshAll = () => { void Promise.allSettled([loadReviews(), loadReports(), loadAudit(), loadAi()]); };

  if (reviews.forbidden || reports.forbidden || audit.forbidden || ai.forbidden) {
    return (
      <div className="mx-auto max-w-xl py-6">
        <OpsNav className="mb-4" />
        <EmptyState
          icon={<ShieldCheck size={22} />}
          title="无权限访问运营总览"
          description="运营数据仅运营人员可查看。请使用运营账号登录，或返回首页。"
          action={(
            <div className="flex flex-wrap justify-center gap-2.5">
              <Link href="/" className={buttonClass("primary", "md")}>返回首页</Link>
              <Button variant="outline" onClick={refreshAll} loading={refreshing}>重新加载</Button>
            </div>
          )}
        />
      </div>
    );
  }

  const pendingReportCount = reports.data
    ? reports.data.pendingCount ?? reports.data.items.filter((report) => report.status === "pending").length
    : null;
  const reviewItems = reviews.data?.items ?? [];
  const reportItems = reports.data?.items ?? [];
  const latestLogs = audit.data?.latest.items ?? [];

  const reviewsUnavailable = reviews.error !== "" && !reviews.data;
  const reportsUnavailable = reports.error !== "" && !reports.data;

  return (
    <div className="mx-auto max-w-[1140px]">
      <OpsNav className="mb-4" />

      <section className="relative overflow-hidden rounded-[24px] bg-brand-dark px-5 py-6 text-white sm:rounded-[28px] sm:px-7 sm:py-7 md:px-9 md:py-8">
        <div className="pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full bg-white/[0.045]" />
        <div className="pointer-events-none absolute -bottom-32 right-24 h-72 w-72 rounded-full border border-white/[0.07]" />
        <div className="relative flex flex-wrap items-end justify-between gap-4 sm:gap-6">
          <div>
            <p className="flex items-center gap-2 text-[10px] font-semibold tracking-[0.16em] text-white/55 sm:text-[11px] sm:tracking-[0.18em]"><span className="h-px w-6 bg-white/40" /> OPS · OVERVIEW</p>
            <h1 className="mt-2 font-serif text-[28px] font-bold tracking-tight sm:mt-3 sm:text-[34px] md:text-[40px]">运营总览</h1>
            <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-white/70 sm:text-sm">把待审核任务、用户举报和最新操作放在一页。规则与 AI 只提供线索，是否处理仍由你核对原文后判断。</p>
          </div>
          <Button variant="outline" onClick={refreshAll} loading={refreshing} className="!border-white/20 !bg-white/10 !text-white hover:!bg-white/15"><RefreshCw size={15} /> 刷新总览</Button>
        </div>
      </section>

      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        <StatCard
          href="/ops/reviews"
          label="待审核任务"
          value={reviews.data ? reviews.data.pendingCount : null}
          unit="件"
          hint={reviewsUnavailable ? "加载失败，暂无数据" : reviews.loading && !reviews.data ? "正在加载…" : "只含待审核任务，高风险优先"}
          icon={ClipboardCheck}
          tone="brand"
        />
        <StatCard
          href="/ops/reviews"
          label="高风险待审"
          value={reviews.data ? reviews.data.highRiskCount : null}
          unit="件"
          hint={reviewsUnavailable ? "加载失败，暂无数据" : reviews.loading && !reviews.data ? "正在加载…" : "建议优先打开核对原文"}
          icon={AlertTriangle}
          tone="danger"
        />
        <StatCard
          href="/ops/reports"
          label="待处理举报"
          value={pendingReportCount}
          unit="件"
          hint={reportsUnavailable ? "加载失败，暂无数据" : reports.loading && !reports.data ? "正在加载…" : "等待人工复核的举报"}
          icon={Flag}
          tone="warn"
        />
        <StatCard
          href="/ops/audit"
          label="今日已审核"
          value={audit.data ? audit.data.todayReviewed : null}
          unit="件"
          hint={audit.data ? `近 7 天 ${audit.data.weekReviewed} 件${audit.data.truncated ? ` · 仅统计最近 ${audit.data.scanned} 条日志` : ""}` : audit.loading ? "正在统计最近日志…" : "暂无数据"}
          icon={CheckCircle2}
          tone="good"
        />
      </div>
      {audit.data ? (
        <p className="mt-2.5 text-[11px] leading-relaxed text-subtle">
          「今日已审核」统计最近加载的 {audit.data.scanned} 条操作日志中、本地时间今天产生的人工审核通过 / 驳回记录（不含举报裁决）{audit.data.truncated ? `；当前共 ${audit.data.total} 条日志，仅扫描最近 ${audit.data.scanned} 条` : ""}。
        </p>
      ) : null}

      <section aria-label="AI 使用观察" className="mt-5 rounded-2xl border border-line bg-white p-4 md:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 font-serif text-lg font-bold tracking-tight text-ink"><Sparkles size={17} className="text-brand" /> AI 使用观察</h2>
            <p className="mt-1.5 text-xs leading-relaxed text-muted">只记录真实调用和用户的主动采纳，供了解功能是否被使用；不把数字当作模型质量或审核通过率。</p>
          </div>
          {ai.error ? (
            <button type="button" onClick={() => void loadAi()} disabled={ai.loading} className="rounded-lg border border-line px-2.5 py-1 text-[11px] font-semibold text-brand transition hover:bg-brand-soft disabled:opacity-50">
              {ai.loading ? "正在重试…" : "重试"}
            </button>
          ) : null}
        </div>
        {ai.loading && !ai.data ? (
          <div className="mt-3 flex items-center gap-2 text-xs text-muted"><span className="spinner" aria-hidden /> 正在汇总 AI 使用情况…</div>
        ) : null}
        {ai.error && !ai.data ? (
          <p className="mt-3 rounded-xl bg-brand-soft/60 px-3 py-2 text-xs text-muted">AI 使用数据暂时不可用：{ai.error}。这不影响审核、举报处置等其他功能。</p>
        ) : null}
        {ai.data ? (
          <>
            <dl className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-xl border border-line/70 bg-mist/40 px-3 py-2.5">
                <dt className="text-[11px] text-subtle">真实 AI 调用</dt>
                <dd className="mt-1 font-serif text-2xl font-bold leading-none text-ink">{ai.data.totalCalls}<span className="ml-1 font-sans text-[11px] font-normal text-subtle">次</span></dd>
                <p className="mt-1.5 text-[10px] leading-relaxed text-subtle">成功 {ai.data.successCalls} · 失败 {ai.data.failedCalls}</p>
              </div>
              <div className="rounded-xl border border-line/70 bg-mist/40 px-3 py-2.5">
                <dt className="text-[11px] text-subtle">已关联到任务</dt>
                <dd className="mt-1 font-serif text-2xl font-bold leading-none text-ink">{ai.data.linkedReviews}<span className="ml-1 font-sans text-[11px] font-normal text-subtle">次</span></dd>
                <p className="mt-1.5 text-[10px] leading-relaxed text-subtle">提交时带上 AI 回执的任务</p>
              </div>
              <div className="rounded-xl border border-line/70 bg-mist/40 px-3 py-2.5">
                <dt className="text-[11px] text-subtle">至少采纳一个字段</dt>
                <dd className="mt-1 font-serif text-2xl font-bold leading-none text-ink">{ai.data.adoptedReviews}<span className="ml-1 font-sans text-[11px] font-normal text-subtle">次</span></dd>
                <p className="mt-1.5 text-[10px] leading-relaxed text-subtle">不包含只查看或未提交的回执</p>
              </div>
              <div className="rounded-xl border border-brand/15 bg-brand-soft/50 px-3 py-2.5">
                <dt className="text-[11px] text-brand">建议采纳率（观察）</dt>
                <dd className="mt-1 font-serif text-2xl font-bold leading-none text-brand">{ai.data.adoptionRate === null ? "—" : `${ai.data.adoptionRate}%`}</dd>
                <p className="mt-1.5 text-[10px] leading-relaxed text-muted">分母为成功回执，不是建议正确率</p>
              </div>
            </dl>
            <p className="mt-2.5 text-[11px] leading-relaxed text-subtle">{ai.data.note}{ai.data.linkedReviews !== ai.data.successCalls ? ` 当前 ${ai.data.successCalls - ai.data.linkedReviews} 条成功回执未关联任务（可能只是试用了建议，或历史记录尚未关联）。` : ""}</p>
            {ai.error ? <p className="mt-1.5 text-[11px] text-warn">刷新失败，以下为上一次加载的数据：{ai.error}</p> : null}
          </>
        ) : null}
      </section>

      <div className="mt-5 grid items-start gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-line bg-white p-5 md:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 font-serif text-xl font-bold tracking-tight text-ink"><AlertTriangle size={17} className="text-danger" /> 最紧急待审项</h2>
              <p className="mt-1.5 text-xs leading-relaxed text-muted">按风险等级与提交时间排序，高风险优先。</p>
            </div>
            <Link href="/ops/reviews" className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-brand transition hover:bg-brand-soft">全部待审 <ArrowRight size={14} /></Link>
          </div>
          <div className="mt-4">
            {reviews.error ? (
              <Alert tone="danger" className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <span>{reviews.error}</span>
                <button type="button" onClick={() => void loadReviews()} disabled={reviews.loading} className="rounded-lg border border-danger/20 bg-white px-2.5 py-1 text-[11px] font-semibold text-danger transition hover:bg-danger hover:text-white disabled:opacity-50">重试</button>
              </Alert>
            ) : null}
            {reviews.loading && !reviews.data ? <SectionLoading label="正在加载待审队列…" /> : null}
            {!reviews.loading && !reviews.data && !reviews.error ? (
              <EmptyState icon={<Inbox size={22} />} title="暂无待审核数据" description="暂时无法获取待审核队列，请稍后重试。" action={<Button variant="outline" onClick={() => void loadReviews()}><RefreshCw size={15} /> 重新加载</Button>} />
            ) : null}
            {reviews.data && reviewItems.length === 0 ? (
              <EmptyState icon={<Inbox size={22} />} title="当前没有待审核任务" description="新的任务进入人工审核后会出现在这里；已处理记录请到操作日志查看。" />
            ) : null}
            {reviews.data && reviewItems.length > 0 ? (
              <div className={cn("space-y-2", reviews.loading && "opacity-60")}>
                {reviewItems.slice(0, 4).map((task) => (
                  <Link key={task.id} href={`/ops/reviews/${task.id}`} className="group flex items-start gap-3 rounded-xl border border-line/80 px-3.5 py-3 transition hover:border-brand/30 hover:bg-mist/40">
                    <Badge tone={RISK_TONE[task.riskLevel]} className="mt-0.5 shrink-0">{task.riskLevel === "high" ? <AlertTriangle size={11} /> : null}{RISK_LABEL[task.riskLevel]}</Badge>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-ink transition group-hover:text-brand">{task.title}</p>
                      <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-subtle">
                        <span>{task.publisherName}</span>
                        <span>{KIND_LABEL[task.kind]}</span>
                        <span>{relativeTime(task.createdAt)}提交</span>
                        <span>{task.riskFlags.length > 0 ? `${task.riskFlags.length} 条风险线索` : "未给出风险线索"}</span>
                      </p>
                    </div>
                    <ArrowRight size={15} className="mt-1 shrink-0 text-subtle transition group-hover:translate-x-0.5 group-hover:text-brand" />
                  </Link>
                ))}
                {reviewItems.length > 4 ? (
                  <p className="pt-1 text-center text-[11px] text-subtle">
                    另有 {reviewItems.length - 4} 件待审核任务，<Link href="/ops/reviews" className="font-medium text-brand hover:underline">前往待审队列查看全部</Link>
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
        </section>

        <section className="rounded-2xl border border-line bg-white p-5 md:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 font-serif text-xl font-bold tracking-tight text-ink"><Flag size={17} className="text-warn" /> 最近举报</h2>
              <p className="mt-1.5 text-xs leading-relaxed text-muted">待处理优先展示；裁决结果以举报处理页为准。</p>
            </div>
            <Link href="/ops/reports" className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-brand transition hover:bg-brand-soft">全部举报 <ArrowRight size={14} /></Link>
          </div>
          <div className="mt-4">
            {reports.error ? (
              <Alert tone="danger" className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <span>{reports.error}</span>
                <button type="button" onClick={() => void loadReports()} disabled={reports.loading} className="rounded-lg border border-danger/20 bg-white px-2.5 py-1 text-[11px] font-semibold text-danger transition hover:bg-danger hover:text-white disabled:opacity-50">重试</button>
              </Alert>
            ) : null}
            {reports.loading && !reports.data ? <SectionLoading label="正在加载举报列表…" /> : null}
            {!reports.loading && !reports.data && !reports.error ? (
              <EmptyState icon={<Inbox size={22} />} title="暂无举报数据" description="暂时无法获取举报列表，请稍后重试。" action={<Button variant="outline" onClick={() => void loadReports()}><RefreshCw size={15} /> 重新加载</Button>} />
            ) : null}
            {reports.data && reportItems.length === 0 ? (
              <EmptyState icon={<Flag size={22} />} title="暂时没有举报记录" description="用户在任务页提交举报后，会按待处理优先出现在这里。" />
            ) : null}
            {reports.data && reportItems.length > 0 ? (
              <div className={cn("space-y-2", reports.loading && "opacity-60")}>
                {reportItems.slice(0, 4).map((report) => {
                  const meta = REPORT_STATUS_META[report.status];
                  return (
                    <Link key={report.id} href="/ops/reports" className="group flex items-start gap-3 rounded-xl border border-line/80 px-3.5 py-3 transition hover:border-brand/30 hover:bg-mist/40">
                      <Badge tone={meta.tone} className="mt-0.5 shrink-0">{meta.label}</Badge>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-ink transition group-hover:text-brand">{report.taskTitle || "（任务标题缺失）"}</p>
                        <p className="mt-1 line-clamp-1 text-xs leading-relaxed text-muted">{report.reason}</p>
                        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-subtle">
                          <span>举报人 {report.reporterName || "—"}</span>
                          <span>{report.category || "未分类"}</span>
                          <span>{report.scope === "in_task" ? "任务内举报" : "公开举报"}</span>
                          <span>{relativeTime(report.createdAt)}举报</span>
                        </p>
                      </div>
                      <ArrowRight size={15} className="mt-1 shrink-0 text-subtle transition group-hover:translate-x-0.5 group-hover:text-brand" />
                    </Link>
                  );
                })}
                {reportItems.length > 4 ? (
                  <p className="pt-1 text-center text-[11px] text-subtle">
                    另有 {reportItems.length - 4} 条举报记录，<Link href="/ops/reports" className="font-medium text-brand hover:underline">前往举报处理页查看全部</Link>
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
        </section>
      </div>

      <section className="mt-4 rounded-2xl border border-line bg-white p-5 md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 font-serif text-xl font-bold tracking-tight text-ink"><History size={17} className="text-brand" /> 最新操作日志</h2>
            <p className="mt-1.5 text-xs leading-relaxed text-muted">展示操作日志中的最近 6 条记录；完整记录与分页请到操作日志查看。</p>
          </div>
          <Link href="/ops/audit" className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-brand transition hover:bg-brand-soft">全部日志 <ArrowRight size={14} /></Link>
        </div>
        <div className="mt-4">
          {audit.error ? (
            <Alert tone="danger" className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <span>{audit.error}</span>
              <button type="button" onClick={() => void loadAudit()} disabled={audit.loading} className="rounded-lg border border-danger/20 bg-white px-2.5 py-1 text-[11px] font-semibold text-danger transition hover:bg-danger hover:text-white disabled:opacity-50">重试</button>
            </Alert>
          ) : null}
          {audit.loading && !audit.data ? <SectionLoading label="正在加载操作日志…" /> : null}
          {!audit.loading && !audit.data && !audit.error ? (
            <EmptyState icon={<History size={22} />} title="暂无操作日志数据" description="暂时无法获取操作日志，请稍后重试。" action={<Button variant="outline" onClick={() => void loadAudit()}><RefreshCw size={15} /> 重新加载</Button>} />
          ) : null}
          {audit.data && latestLogs.length === 0 ? (
            <EmptyState icon={<History size={22} />} title="还没有操作记录" description="提交、举手、审核、举报处置等动作发生后，记录会出现在这里。" />
          ) : null}
          {audit.data && latestLogs.length > 0 ? (
            <div className={cn("divide-y divide-line", audit.loading && "opacity-60")}>
              {latestLogs.slice(0, 6).map((item) => (
                <div key={item.id} className="grid gap-1.5 py-3.5 first:pt-0 last:pb-0 sm:grid-cols-[132px_auto_minmax(0,1fr)] sm:items-start sm:gap-3">
                  <span className="text-[11px] tabular-nums leading-6 text-subtle">{formatDateTime(item.created_at)}</span>
                  <div><Badge tone={auditActionTone(item.action)}>{auditActionLabel(item.action)}</Badge></div>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold leading-6 text-ink">
                      {item.task_title ?? `非任务对象 · ${item.entity_type}`}
                      {item.actor_name ? <span className="ml-2 font-normal text-subtle">操作人 {item.actor_name}</span> : null}
                    </p>
                    <p className="break-words text-[11px] leading-relaxed text-muted">{formatAuditDetail(item.detail) || "—"}</p>
                  </div>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </section>
    </div>
  );
}
