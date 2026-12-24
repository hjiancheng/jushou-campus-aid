"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CheckCircle2, Clock, Flag, Inbox, RefreshCw, Scale, ShieldCheck, X } from "lucide-react";
import { useShell } from "@/components/AppShell";
import OpsNav from "@/components/OpsNav";
import { Alert, Badge, Button, buttonClass, EmptyState, LoadingBlock, Textarea, type BadgeTone } from "@/components/ui";
import { api, ApiError } from "@/lib/client/api";
import { cn } from "@/lib/client/cn";
import { formatDateTime, relativeTime, STATUS_LABEL, statusTone } from "@/lib/client/format";
import type { TaskReport } from "@/lib/shared/types";

interface ReportsData {
  items: TaskReport[];
  pendingCount?: number;
}

type ReportDecision = "resolve" | "dismiss";
type ReportFilter = "all" | "pending" | "done";

const REPORT_STATUS_META: Record<TaskReport["status"], { label: string; tone: BadgeTone }> = {
  pending: { label: "待处理", tone: "warn" },
  resolved: { label: "举报成立 · 已处置", tone: "danger" },
  dismissed: { label: "举报驳回", tone: "neutral" },
};

/** resolveReport 会真正下架（取消任务并移出参与者）的任务状态；其它状态只记录裁决 */
const ACTIVE_TASK_STATUSES: TaskReport["taskStatus"][] = ["open", "full", "accepted", "awaiting_confirmation"];

const FILTER_TABS: { key: ReportFilter; label: string }[] = [
  { key: "all", label: "全部" },
  { key: "pending", label: "待处理" },
  { key: "done", label: "已处理" },
];

export default function OpsReportsPage() {
  const user = useShell();
  const router = useRouter();
  const [data, setData] = useState<ReportsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [forbidden, setForbidden] = useState(false);
  const [filter, setFilter] = useState<ReportFilter>("all");
  const [banner, setBanner] = useState<{ tone: "good" | "warn"; text: string } | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [decision, setDecision] = useState<ReportDecision | null>(null);
  const [note, setNote] = useState("");
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => { if (user.role === "student") router.replace("/hall"); }, [user.role, router]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    setForbidden(false);
    try {
      const result = await api<ReportsData>("/api/ops/reports");
      setData(result);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "举报列表加载失败，请稍后再试");
      setForbidden(err instanceof ApiError && err.status === 403);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { if (user.role === "operator") void load(); }, [load, user.role]);

  const closePanel = () => {
    if (submitting) return;
    setActiveId(null);
    setDecision(null);
    setNote("");
    setFormError("");
  };

  const togglePanel = (id: string) => {
    if (activeId === id) { closePanel(); return; }
    setActiveId(id);
    setDecision(null);
    setNote("");
    setFormError("");
    setBanner(null);
  };

  const submit = async (report: TaskReport) => {
    if (submitting) return;
    if (!decision) {
      setFormError("请先选择一种处置方式。");
      return;
    }
    const trimmed = note.trim();
    if (decision === "resolve" && trimmed.length < 2) {
      setFormError("下架处置必须填写处理说明（至少 2 个字），说明会写入裁决结果并同步给相关用户。");
      return;
    }
    if (trimmed.length > 300) {
      setFormError("处理说明不超过 300 字。");
      return;
    }
    setSubmitting(true);
    setFormError("");
    setBanner(null);
    try {
      // 接口：POST /api/ops/reports/{id}，请求体 { decision: "resolve" | "dismiss", note }
      await api<{ reportId: string; reviewed: boolean }>(`/api/ops/reports/${report.id}`, {
        method: "POST",
        body: JSON.stringify({ decision, note: trimmed }),
      });
      const text = decision === "resolve"
        ? ACTIVE_TASK_STATUSES.includes(report.taskStatus)
          ? `举报成立，已对「${report.taskTitle}」作下架处置：任务状态变为已取消，并已通知发布者、参与者与举报人。`
          : `举报成立，已记录对「${report.taskTitle}」的处置说明；该任务当前不在进行中，无需下架，已通知举报人。`
        : `已驳回对「${report.taskTitle}」的举报，任务保持当前状态，复核结果已通知举报人。`;
      setActiveId(null);
      setDecision(null);
      setNote("");
      setBanner({ tone: "good", text });
      window.dispatchEvent(new Event("jushou:refresh"));
      await load();
    } catch (err) {
      if (err instanceof ApiError && (err.status === 409 || err.status === 404)) {
        // 已被其他运营处理 / 记录不存在：收起表单并刷新，避免继续对旧状态操作
        setActiveId(null);
        setDecision(null);
        setNote("");
        setBanner({ tone: "warn", text: `${err.message}，列表已刷新，请查看最新状态。` });
        await load();
      } else {
        setFormError(err instanceof ApiError ? err.message : "处置提交失败，请稍后再试。");
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (user.role !== "operator") return <LoadingBlock label="正在确认运营身份…" />;

  if (forbidden) {
    return (
      <div className="mx-auto max-w-xl py-6">
        <OpsNav className="mb-4" />
        <EmptyState
          icon={<ShieldCheck size={22} />}
          title="无权限访问举报处理"
          description="举报处置仅运营人员可操作。请使用运营账号登录，或返回首页。"
          action={(
            <div className="flex flex-wrap justify-center gap-2.5">
              <Link href="/" className={buttonClass("primary", "md")}>返回首页</Link>
              <Button variant="outline" onClick={() => void load()}>重新加载</Button>
            </div>
          )}
        />
      </div>
    );
  }

  const items = data?.items ?? [];
  const pendingItems = items.filter((report) => report.status === "pending");
  const doneItems = items.filter((report) => report.status !== "pending");
  const visibleItems = filter === "pending" ? pendingItems : filter === "done" ? doneItems : items;
  const countFor = (key: ReportFilter) => (key === "all" ? items.length : key === "pending" ? pendingItems.length : doneItems.length);

  let emptyTitle = "暂时没有举报记录";
  let emptyDescription = "用户在任务页提交举报后会出现在这里，待处理举报会排在前面。";
  if (filter === "pending") {
    emptyTitle = "没有待处理的举报";
    emptyDescription = doneItems.length > 0 ? "当前加载的记录均已处置，可以切换到「已处理」查看裁决结果。" : "当前没有用户举报需要人工复核。";
  } else if (filter === "done") {
    emptyTitle = "还没有已处理的举报";
    emptyDescription = "对举报作出裁决后，处置结果会保留在这里，并同时写入操作日志。";
  }

  return (
    <div className="mx-auto max-w-[1140px]">
      <OpsNav className="mb-4" />

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.18em] text-brand"><span className="h-px w-6 bg-brand" /> OPS · REPORTS</p>
          <h1 className="mt-2 font-serif text-[30px] font-bold tracking-tight text-ink sm:text-[32px] md:text-[40px]">举报处理</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">核对被举报任务的原文与举报理由，决定是否下架。举报只是线索，是否违规需要逐条人工判断。</p>
        </div>
        <Button variant="outline" onClick={() => void load()} loading={loading}><RefreshCw size={15} /> 刷新</Button>
      </div>

      <div className="mt-6 flex items-start gap-2.5 rounded-2xl border border-line bg-white px-4 py-3.5 text-xs leading-relaxed text-muted">
        <Scale size={16} className="mt-0.5 shrink-0 text-brand" />
        <div className="space-y-1">
          <p><span className="font-semibold text-ink">处置原则：</span>仅对明确违规的任务下架，不因同一任务被多次举报就自动处罚；请结合任务原文、当前状态与举报理由独立判断。</p>
          <p>当前可选的处置方式为<span className="font-medium text-ink">「下架处置」</span>与<span className="font-medium text-ink">「驳回举报」</span>，暂不提供单独警告；每次裁决都会记录处置说明并写入操作日志。</p>
        </div>
      </div>

      {banner ? (
        <Alert tone={banner.tone} className="reveal mt-4 flex items-start justify-between gap-3">
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} aria-label="关闭提示" className="shrink-0 rounded-md p-0.5 opacity-70 transition hover:bg-white/60 hover:opacity-100"><X size={14} /></button>
        </Alert>
      ) : null}

      {loading && !data ? <LoadingBlock label="正在加载举报列表…" /> : null}

      {!data && !loading && error ? (
        <div className="mt-6">
          <Alert tone="danger">{error}</Alert>
          <div className="mt-4 flex justify-center">
            <Button onClick={() => void load()}><RefreshCw size={15} /> 重新加载</Button>
          </div>
        </div>
      ) : null}

      {data ? (
        <>
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <div role="tablist" aria-label="按状态筛选举报" className="inline-flex flex-wrap rounded-xl border border-line bg-white p-1">
              {FILTER_TABS.map((tab) => {
                const active = filter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFilter(tab.key)}
                    className={cn(
                      "inline-flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-[13px] font-medium transition",
                      active ? "bg-brand text-white shadow-[0_10px_24px_-14px_rgba(27,77,186,0.9)]" : "text-muted hover:text-brand",
                    )}
                  >
                    {tab.label}
                    <span className={cn("rounded-full px-1.5 py-0.5 text-[10px] leading-none tabular-nums", active ? "bg-white/20 text-white" : "bg-paper text-subtle")}>{countFor(tab.key)}</span>
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] leading-relaxed text-subtle">待处理优先 · 当前最多加载 80 条记录</p>
          </div>

          {error ? (
            <Alert tone="danger" className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <span>{error}</span>
              <button type="button" onClick={() => void load()} disabled={loading} className="rounded-lg border border-danger/20 bg-white px-2.5 py-1 text-[11px] font-semibold text-danger transition hover:bg-danger hover:text-white disabled:opacity-50">重试</button>
            </Alert>
          ) : null}

          {visibleItems.length === 0 && !loading ? (
            <EmptyState
              className="mt-4"
              icon={<Inbox size={22} />}
              title={emptyTitle}
              description={emptyDescription}
              action={filter === "pending" && doneItems.length > 0
                ? <Button variant="outline" onClick={() => setFilter("done")}>查看已处理</Button>
                : <Button variant="outline" onClick={() => void load()}><RefreshCw size={15} /> 刷新看看</Button>}
            />
          ) : null}

          {visibleItems.length > 0 ? (
            <div className={cn("mt-4 space-y-3.5", loading && "opacity-60")}>
              {visibleItems.map((report) => {
                const statusMeta = REPORT_STATUS_META[report.status];
                const isPending = report.status === "pending";
                const panelOpen = activeId === report.id && isPending;
                const panelId = `report-panel-${report.id}`;
                return (
                  <article
                    key={report.id}
                    className={cn(
                      "relative overflow-hidden rounded-2xl border bg-white p-4 transition sm:p-5",
                      isPending ? "border-warn/30 hover:border-brand/30" : "border-line",
                    )}
                  >
                    <span className={cn("absolute inset-y-0 left-0 w-1", isPending ? "bg-warn" : report.status === "resolved" ? "bg-danger" : "bg-line")} />

                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={statusMeta.tone}>{isPending ? <Clock size={11} /> : <Flag size={11} />}{statusMeta.label}</Badge>
                      <Badge tone="brand">{report.category || "未分类"}</Badge>
                      <Badge tone={report.scope === "in_task" ? "warn" : "neutral"}>{report.scope === "in_task" ? "任务内举报" : "公开举报"}</Badge>
                      <span className="ml-auto flex items-center gap-1.5 text-[11px] text-subtle"><Clock size={12} /> {relativeTime(report.createdAt)}举报</span>
                    </div>

                    <h2 className="mt-3 font-serif text-lg font-bold leading-snug tracking-tight text-ink sm:text-[22px]">{report.taskTitle || "（任务标题缺失）"}</h2>

                    <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[11px] text-subtle">
                      <span>举报人 <span className="font-medium text-muted">{report.reporterName || "—"}</span></span>
                      <span>举报时间 <span className="font-medium tabular-nums text-muted">{formatDateTime(report.createdAt)}</span></span>
                    </div>

                    {report.scope === "in_task" ? (
                      <div className="mt-4 rounded-xl border border-warn/25 bg-warn-soft/60 px-4 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-[11px] font-semibold tracking-wide text-warn">举报人选定的沟通证据（提交时的消息快照）</p>
                          {report.evidenceSenderName ? <span className="text-[11px] text-muted">消息发送者：<span className="font-medium text-ink">{report.evidenceSenderName}</span></span> : null}
                        </div>
                        <blockquote className="mt-2 whitespace-pre-wrap break-words border-l-2 border-warn/40 pl-3 text-sm leading-relaxed text-ink/90">
                          {report.evidenceBody || "（未找到对应的消息快照）"}
                        </blockquote>
                        <p className="mt-2 text-[11px] leading-relaxed text-muted">仅展示举报人主动选定的一条消息快照，不向运营开放完整私聊。请结合任务原文、举报原因与快照独立判断。</p>
                      </div>
                    ) : null}

                    <div className="mt-4 rounded-xl bg-paper/70 px-4 py-3">
                      <p className="text-[11px] font-semibold tracking-wide text-subtle">举报原因</p>
                      <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-ink/90">{report.reason || "举报人未填写具体原因"}</p>
                    </div>

                    <dl className="mt-3 grid gap-px overflow-hidden rounded-xl border border-line bg-line text-xs sm:grid-cols-2">
                      <div className="bg-white px-4 py-3">
                        <dt className="text-[11px] text-subtle">任务当前状态</dt>
                        <dd className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <Badge tone={statusTone(report.taskStatus)}>{STATUS_LABEL[report.taskStatus] ?? report.taskStatus}</Badge>
                        </dd>
                      </div>
                      <div className="bg-white px-4 py-3">
                        <dt className="text-[11px] text-subtle">裁决结果</dt>
                        <dd className="mt-1.5 break-words leading-relaxed text-muted">
                          {isPending ? "尚未处置" : report.resolution || (report.status === "dismissed" ? "经复核未发现需要下架的违规情形" : "已作下架处置")}
                        </dd>
                      </div>
                    </dl>

                    {!isPending && report.resolvedAt ? (
                      <p className="mt-2 flex items-center gap-1.5 text-[11px] text-subtle"><CheckCircle2 size={12} /> 处置时间 {formatDateTime(report.resolvedAt)} · 该举报已处理，仅可查看</p>
                    ) : null}

                    <div className="mt-4 flex flex-wrap items-center gap-2.5">
                      <Link href={`/tasks/${report.taskId}`} className={buttonClass("outline", "md", "flex-1 sm:flex-none")}>查看任务原文 <ArrowRight size={15} /></Link>
                      {isPending ? (
                        <Button
                          variant={panelOpen ? "outline" : "primary"}
                          onClick={() => togglePanel(report.id)}
                          aria-expanded={panelOpen}
                          aria-controls={panelId}
                          className="flex-1 sm:flex-none"
                        >
                          {panelOpen ? <>收起处理面板 <X size={15} /></> : <>处理这条举报 <ArrowRight size={15} /></>}
                        </Button>
                      ) : (
                        <span className="text-[11px] text-subtle">无需操作</span>
                      )}
                    </div>

                    {panelOpen ? (
                      <div id={panelId} className="mt-4 rounded-2xl border border-brand/15 bg-mist/50 p-4 sm:p-5">
                        <form onSubmit={(event) => { event.preventDefault(); void submit(report); }}>
                          <p className="text-[11px] font-semibold tracking-[0.14em] text-brand">DECISION</p>
                          <h3 className="mt-1 font-serif text-lg font-bold tracking-tight text-ink">处置这条举报</h3>
                          <p className="mt-1 text-xs leading-relaxed text-muted">请先打开任务原文核对实际情况，再选择处置方式。提交后不可修改，也不能重复处置。</p>

                          <fieldset className="mt-4 space-y-2.5" disabled={submitting}>
                            <legend className="sr-only">选择处置方式</legend>
                            <label className={cn(
                              "flex cursor-pointer items-start gap-3 rounded-xl border bg-white p-3.5 transition",
                              decision === "resolve" ? "border-danger/50 ring-4 ring-danger/10" : "border-line hover:border-danger/30",
                            )}>
                              <input
                                type="radio"
                                name={`report-decision-${report.id}`}
                                value="resolve"
                                checked={decision === "resolve"}
                                onChange={() => { setDecision("resolve"); setFormError(""); }}
                                className="mt-1 h-4 w-4 shrink-0 accent-[#b83b2e]"
                              />
                              <span className="min-w-0">
                                <span className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink"><span>下架处置</span><Badge tone="danger">举报成立</Badge></span>
                                <span className="mt-1 block text-xs leading-relaxed text-muted">任务仍在进行中时会立即下架为「已取消」，已加入的参与者会被移出，并通知发布者、参与者与举报人；若任务已结束或已取消，则只记录裁决并通知举报人。</span>
                              </span>
                            </label>
                            <label className={cn(
                              "flex cursor-pointer items-start gap-3 rounded-xl border bg-white p-3.5 transition",
                              decision === "dismiss" ? "border-brand/50 ring-4 ring-brand/10" : "border-line hover:border-brand/30",
                            )}>
                              <input
                                type="radio"
                                name={`report-decision-${report.id}`}
                                value="dismiss"
                                checked={decision === "dismiss"}
                                onChange={() => { setDecision("dismiss"); setFormError(""); }}
                                className="mt-1 h-4 w-4 shrink-0 accent-[#1b4dba]"
                              />
                              <span className="min-w-0">
                                <span className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink"><span>驳回举报</span><Badge tone="neutral">维持当前状态</Badge></span>
                                <span className="mt-1 block text-xs leading-relaxed text-muted">经复核未发现需要下架的违规情形。任务保持当前状态，不因被举报而自动处罚，并通知举报人复核结果。</span>
                              </span>
                            </label>
                          </fieldset>

                          <label htmlFor={`report-note-${report.id}`} className="mt-4 block text-xs font-semibold text-ink">
                            {decision === "resolve" ? "处理说明（必填）" : "处理说明（可选）"}
                          </label>
                          <Textarea
                            id={`report-note-${report.id}`}
                            value={note}
                            onChange={(event) => setNote(event.target.value)}
                            maxLength={300}
                            disabled={submitting}
                            placeholder={decision === "resolve"
                              ? "写明下架依据，例如：任务描述中包含有偿代写，违反无偿互助规范。"
                              : "例如：核对原文后未发现违规，举报理由不成立。留空将记录为「经复核未发现需要下架的违规情形」。"}
                            className="mt-2 min-h-[96px] !bg-white"
                          />
                          <div className="mt-1.5 flex items-start justify-between gap-3 text-[11px] leading-relaxed text-subtle">
                            <span>{decision === "resolve" ? "至少 2 个字。说明会写入裁决记录，并作为下架原因通知发布者与参与者。" : "最多 300 字。不填写时将使用默认裁决说明。"}</span>
                            <span className="shrink-0 tabular-nums">{note.length}/300</span>
                          </div>

                          {formError ? <p className="mt-2 text-xs font-medium text-danger" role="alert">{formError}</p> : null}

                          <div className="mt-4 flex flex-wrap gap-2.5">
                            <Button type="button" variant="outline" className="flex-1 sm:flex-none" onClick={closePanel} disabled={submitting}>取消</Button>
                            <Button
                              type="submit"
                              variant={decision === "resolve" ? "danger" : "primary"}
                              className="flex-1"
                              loading={submitting}
                              disabled={submitting}
                            >
                              {decision === "resolve" ? "确认下架并处置" : decision === "dismiss" ? "确认驳回举报" : "确认处置"}
                            </Button>
                          </div>
                        </form>
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
