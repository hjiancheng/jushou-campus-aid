"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, History, Home, RefreshCw, ShieldAlert, ShieldCheck } from "lucide-react";
import { useShell } from "@/components/AppShell";
import OpsNav from "@/components/OpsNav";
import { auditActionLabel, auditActionTone, formatAuditDetail, type AuditLogsPage } from "@/components/OpsAudit";
import { Alert, Badge, Button, buttonClass, EmptyState, LoadingBlock } from "@/components/ui";
import { api, ApiError } from "@/lib/client/api";
import { cn } from "@/lib/client/cn";
import { formatDateTime } from "@/lib/client/format";

const PAGE_SIZE = 20;

export default function OpsAuditPage() {
  const user = useShell();
  const router = useRouter();
  const [data, setData] = useState<AuditLogsPage | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [forbidden, setForbidden] = useState(false);

  useEffect(() => { if (user.role === "student") router.replace("/hall"); }, [user.role, router]);

  const load = useCallback(async (nextPage: number, silent = false) => {
    if (silent) setRefreshing(true); else setLoading(true);
    setError("");
    try {
      setData(await api<AuditLogsPage>(`/api/ops/audit?page=${nextPage}&limit=${PAGE_SIZE}`));
      setForbidden(false);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setForbidden(true);
      } else {
        setError(err instanceof ApiError ? err.message : "日志加载失败，请稍后再试");
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);
  useEffect(() => { if (user.role === "operator") void load(page); }, [load, page, user.role]);

  if (user.role === "student") {
    return <LoadingBlock label="正在返回大厅…" />;
  }
  if (forbidden) {
    return (
      <div className="mx-auto max-w-[1140px]">
        <OpsNav className="mb-4" />
        <EmptyState
          icon={<ShieldAlert size={22} />}
          title="无权访问操作日志"
          description="操作日志仅对运营人员开放，运营接口会再次校验角色。如确认有权限，请重新登录后再试。"
          className="bg-white"
          action={(
            <div className="flex flex-wrap justify-center gap-2.5">
              <Link href="/" className={buttonClass("primary", "md")}><Home size={15} /> 返回首页</Link>
              <Button variant="outline" onClick={() => { setForbidden(false); void load(page); }}><RefreshCw size={15} /> 重新加载</Button>
            </div>
          )}
        />
      </div>
    );
  }
  if (user.role !== "operator") {
    return <LoadingBlock label="正在确认运营身份…" />;
  }

  const busy = loading || refreshing;

  return (
    <div className="mx-auto max-w-[1140px]">
      <OpsNav className="mb-4" />

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.18em] text-brand"><span className="h-px w-6 bg-brand" /> OPERATION LOG</p>
          <h1 className="mt-2 font-serif text-[32px] font-bold tracking-tight text-ink md:text-[40px]">操作日志</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">每一次提交、举手、审核决定和举报处置都会被记录。日志只增不改，用于回看关键动作与责任边界；已处理的审核也会在这里留下记录。</p>
        </div>
        <Button variant="outline" onClick={() => void load(page, true)} loading={busy}><RefreshCw size={15} /> 刷新</Button>
      </div>

      <div className="mt-6 flex items-start gap-2.5 rounded-2xl border border-line bg-white px-4 py-3 text-xs leading-relaxed text-muted">
        <ShieldCheck size={16} className="mt-0.5 shrink-0 text-brand" />
        <p>
          共 <span className="font-semibold text-ink">{data?.total ?? "—"}</span> 条记录。普通学生无法访问此页面，运营接口会再次校验角色。
          <span className="block text-subtle">人工审核的“通过 / 驳回”、举报的“下架 / 驳回”决定，以及任务发布、举报提交等动作都会按时间倒序记录在这里，可用于回查已处理记录。</span>
        </p>
      </div>

      <div className="mt-6">
        {error ? (
          <Alert tone="danger" className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <span>{data ? `刷新失败：${error}。下方仍是上一次加载的日志。` : error}</span>
            <button type="button" onClick={() => void load(page, Boolean(data))} disabled={busy} className="rounded-lg border border-danger/20 bg-white px-2.5 py-1 text-[11px] font-semibold text-danger transition hover:bg-danger hover:text-white disabled:opacity-50">重试</button>
          </Alert>
        ) : null}
        {loading && !data ? <LoadingBlock label="正在翻开日志…" /> : null}
        {data && data.items.length === 0 ? (
          <EmptyState
            icon={<History size={22} />}
            title="还没有操作记录"
            description="当有人提交、举手、完成、举报任务，或运营人员做出审核决定、处置举报时，记录会出现在这里。"
            action={<Button variant="outline" loading={busy} onClick={() => void load(page, true)}><RefreshCw size={15} /> 刷新看看</Button>}
          />
        ) : null}
        {data && data.items.length > 0 ? (
          <div className={cn("overflow-hidden rounded-2xl border border-line bg-white transition", busy && "opacity-60")}>
            <div className="hidden grid-cols-[150px_100px_170px_minmax(0,1fr)] gap-4 border-b border-line bg-paper/50 px-5 py-3 text-[11px] font-semibold text-subtle lg:grid">
              <span>时间</span><span>操作人</span><span>动作</span><span>对象与详情</span>
            </div>
            {data.items.map((item) => (
              <div key={item.id} className="grid gap-2.5 border-b border-line px-5 py-4 last:border-0 lg:grid-cols-[150px_100px_170px_minmax(0,1fr)] lg:items-start lg:gap-4">
                <div className="text-xs tabular-nums leading-6 text-muted"><span className="mr-1.5 text-subtle lg:hidden">时间</span>{formatDateTime(item.created_at)}</div>
                <div className="text-xs leading-6 text-ink"><span className="mr-1.5 text-subtle lg:hidden">操作人</span>{item.actor_name ?? "系统"}</div>
                <div>
                  <Badge tone={auditActionTone(item.action)}>{auditActionLabel(item.action)}</Badge>
                  <p className="mt-1 font-mono text-[10px] leading-4 text-subtle"><span className="mr-1.5 lg:hidden">动作代码</span>{item.action}</p>
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold leading-6 text-ink">{item.task_title ?? <span className="font-normal text-subtle">非任务对象 · {item.entity_type}</span>}</p>
                  <p className="mt-0.5 break-words text-xs leading-relaxed text-muted">{formatAuditDetail(item.detail) || "—"}</p>
                  <p className="mt-1 break-all font-mono text-[10px] text-subtle">#{item.id} · {item.entity_id}</p>
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </div>

      {data && data.totalPages > 1 ? (
        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-subtle">第 {data.page} / {data.totalPages} 页 · 每页 {data.limit} 条 · 共 {data.total} 条</p>
          <div className="grid grid-cols-2 items-center gap-2 sm:flex">
            <Button variant="outline" size="sm" disabled={page <= 1 || busy} onClick={() => setPage((p) => Math.max(1, p - 1))}><ChevronLeft size={15} /> 上一页</Button>
            <Button variant="outline" size="sm" disabled={page >= data.totalPages || busy} onClick={() => setPage((p) => Math.min(data.totalPages, p + 1))}>下一页 <ChevronRight size={15} /></Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
