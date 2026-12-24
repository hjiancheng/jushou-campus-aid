"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowRight, Bell, CheckCheck, ChevronRight, MessageCircle, RefreshCw, ShieldCheck } from "lucide-react";
import { useShell } from "@/components/AppShell";
import { MessageUnreadBadge } from "@/components/MessageUnreadBadge";
import { Alert, Badge, Button, buttonClass, EmptyState, LoadingBlock } from "@/components/ui";
import { api, ApiError, post } from "@/lib/client/api";
import { cn } from "@/lib/client/cn";
import { formatDateTime } from "@/lib/client/format";
import type { Notification } from "@/lib/shared/types";

interface NotificationListData {
  notifications: Notification[];
  unread: number;
}

/** 与服务端通知链接约定保持一致；后端已带 link 时优先使用。 */
function resolveTarget(item: Notification, isOperator: boolean): string | null {
  if (item.link) return item.link;
  if (!item.taskId) return null;
  if (item.type === "review") return isOperator ? `/ops/reviews/${item.taskId}` : `/tasks/${item.taskId}`;
  if (item.type === "message" || item.type === "completed") return `/messages/${item.taskId}`;
  if (item.type === "thanks") return `/tasks/${item.taskId}#thanks`;
  return `/tasks/${item.taskId}`;
}

function targetHint(item: Notification, target: string): string {
  if (target.startsWith("/messages/")) return "前往会话";
  if (target.startsWith("/ops/")) return "前往审核";
  if (target.includes("#thanks")) return "查看任务与致谢";
  if (item.type === "review") return "查看审核结果";
  return "查看任务详情";
}

export default function NotificationsPage() {
  const user = useShell();
  const router = useRouter();
  const isOperator = user.role === "operator";

  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unread, setUnread] = useState(0);
  const [messageUnread, setMessageUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [markingAll, setMarkingAll] = useState(false);
  const [openingId, setOpeningId] = useState<string | null>(null);

  const openingRef = useRef<string | null>(null);
  const mountedRef = useRef(true);

  const handleUnauthorized = useCallback((err: unknown): boolean => {
    if (err instanceof ApiError && err.status === 401) {
      router.replace("/login");
      return true;
    }
    return false;
  }, [router]);

  const loadNotifications = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const data = await api<NotificationListData>("/api/notifications");
      if (!mountedRef.current) return;
      setNotifications(Array.isArray(data.notifications) ? data.notifications : []);
      setUnread(Number(data.unread) || 0);
      setError("");
    } catch (err) {
      if (handleUnauthorized(err)) return;
      if (!mountedRef.current) return;
      if (!silent) setError(err instanceof ApiError ? err.message : "通知加载失败，请稍后再试");
    } finally {
      if (mountedRef.current && !silent) setLoading(false);
    }
  }, [handleUnauthorized]);

  const loadMessageUnread = useCallback(async () => {
    try {
      const data = await api<{ totalUnread: number }>("/api/conversations");
      if (mountedRef.current) setMessageUnread(Number(data.totalUnread) || 0);
    } catch (err) {
      handleUnauthorized(err);
    }
  }, [handleUnauthorized]);

  useEffect(() => {
    mountedRef.current = true;
    void loadNotifications();
    void loadMessageUnread();
    // 壳在收到任一已读操作后广播 jushou:unread；这里同步刷新两个数字，确保跨页面一致
    const refresh = () => {
      void loadNotifications(true);
      void loadMessageUnread();
    };
    window.addEventListener("jushou:unread", refresh);
    window.addEventListener("jushou:refresh", refresh);
    return () => {
      mountedRef.current = false;
      window.removeEventListener("jushou:unread", refresh);
      window.removeEventListener("jushou:refresh", refresh);
    };
  }, [loadNotifications, loadMessageUnread]);

  const openItem = async (item: Notification) => {
    if (openingRef.current) return;
    const isUnread = !item.readAt;
    const target = resolveTarget(item, isOperator);
    if (!isUnread && !target) return;

    setActionError("");
    if (!isUnread) {
      router.push(target as string);
      return;
    }

    openingRef.current = item.id;
    setOpeningId(item.id);
    try {
      // 未读通知先标记已读，成功后再跳转，避免回来仍是未读
      await post<{ read: boolean }>("/api/notifications", { notificationId: item.id });
      if (!mountedRef.current) return;
      const now = new Date().toISOString();
      setNotifications((prev) => prev.map((n) => (n.id === item.id ? { ...n, readAt: n.readAt ?? now } : n)));
      setUnread((prev) => Math.max(0, prev - 1));
      window.dispatchEvent(new CustomEvent("jushou:unread"));
      if (target) router.push(target);
    } catch (err) {
      if (handleUnauthorized(err)) return;
      if (mountedRef.current) {
        setActionError(err instanceof ApiError ? err.message : "标记已读失败，请稍后再试");
      }
    } finally {
      openingRef.current = null;
      if (mountedRef.current) setOpeningId(null);
    }
  };

  const markAllRead = async () => {
    if (markingAll || unread === 0) return;
    setActionError("");
    setMarkingAll(true);
    try {
      await post<{ read: boolean }>("/api/notifications", {});
      if (!mountedRef.current) return;
      const now = new Date().toISOString();
      setNotifications((prev) => prev.map((n) => (n.readAt ? n : { ...n, readAt: now })));
      setUnread(0);
      window.dispatchEvent(new CustomEvent("jushou:unread"));
    } catch (err) {
      if (handleUnauthorized(err)) return;
      if (mountedRef.current) {
        setActionError(err instanceof ApiError ? err.message : "全部标为已读失败，请稍后再试");
      }
    } finally {
      if (mountedRef.current) setMarkingAll(false);
    }
  };

  const hasNotifications = notifications.length > 0;
  const showEmpty = !loading && !error && !hasNotifications;

  return (
    <div className="mx-auto max-w-[900px]">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.18em] text-brand"><span className="h-px w-6 bg-brand" /> INBOX</p>
          <h1 className="mt-2 font-serif text-[30px] font-bold tracking-tight text-ink md:text-[38px]">消息通知</h1>
          <p className="mt-2 max-w-[520px] text-sm leading-relaxed text-muted">审核结果、任务动态和新的沟通消息，都会汇总在这里。点击通知即可直达相关页面。</p>
        </div>
        <Link
          href="/messages"
          className="group flex min-w-[228px] max-w-full items-center gap-3 rounded-2xl border border-line bg-white px-4 py-3 shadow-[0_18px_40px_-34px_rgba(27,77,186,0.6)] transition hover:border-brand/45 hover:bg-mist"
          aria-label={`消息中心${messageUnread > 0 ? `，${messageUnread} 条未读` : ""}`}
        >
          <span className="relative grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">
            <MessageCircle size={20} strokeWidth={1.9} />
            <MessageUnreadBadge count={messageUnread} tone="brand" className="absolute -right-2 -top-2 ring-2 ring-white" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-ink">消息中心</span>
            <span className="mt-0.5 block whitespace-nowrap text-xs text-muted">
              {messageUnread > 0 ? `还有 ${messageUnread} 条任务沟通未读` : "暂无未读 · 查看全部会话"}
            </span>
          </span>
          <ArrowRight size={16} className="shrink-0 text-subtle transition group-hover:translate-x-0.5 group-hover:text-brand" />
        </Link>
      </header>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-paper/70 px-4 py-3 md:px-5">
        <div className="flex min-w-0 items-center gap-2.5 text-[13px] leading-relaxed text-muted">
          <span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-lg", unread > 0 ? "bg-brand text-white" : "bg-white text-subtle ring-1 ring-line")}>
            <Bell size={16} />
          </span>
          <span>
            共 <span className="font-semibold text-ink">{hasNotifications ? notifications.length : 0}</span> 条通知
            {unread > 0 ? (<>，其中 <span className="font-semibold text-brand">{unread}</span> 条未读</>) : "，已全部读完"}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <Button variant="ghost" size="sm" onClick={() => { void loadNotifications(); void loadMessageUnread(); }} disabled={loading} aria-label="刷新通知">
            <RefreshCw size={14} className={loading ? "animate-spin" : undefined} /> 刷新
          </Button>
          <Button variant="outline" size="sm" onClick={() => void markAllRead()} loading={markingAll} disabled={unread === 0 || loading}>
            {!markingAll ? <CheckCheck size={15} /> : null} 全部标为已读
          </Button>
        </div>
      </div>

      {actionError ? (
        <div className="mb-4">
          <Alert tone="danger">{actionError}</Alert>
        </div>
      ) : null}

      {loading && !hasNotifications && !error ? <LoadingBlock label="正在读取通知…" /> : null}

      {error && !hasNotifications ? (
        <div className="rounded-2xl border border-line bg-white p-5 md:p-6">
          <EmptyState
            className="border-0 bg-transparent"
            icon={<AlertCircle size={22} />}
            title="通知加载失败"
            description={error}
            action={(
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <Button onClick={() => void loadNotifications()}><RefreshCw size={15} /> 重新加载</Button>
                <Link href={isOperator ? "/ops/reviews" : "/hall"} className={buttonClass("outline", "md")}>{isOperator ? "返回审核工作台" : "返回互助大厅"}</Link>
              </div>
            )}
          />
        </div>
      ) : null}

      {showEmpty ? (
        <div className="rounded-2xl border border-line bg-white p-5 md:p-6">
          <EmptyState
            icon={<Bell size={22} />}
            title="暂时没有通知"
            description="有新的审核结果、任务进展或沟通消息时，会第一时间出现在这里。你也可以主动去消息中心看看正在进行的会话。"
            action={(
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <Link href="/messages" className={buttonClass("primary", "md")}><MessageCircle size={16} /> 前往消息中心</Link>
                <Link href={isOperator ? "/ops/reviews" : "/hall"} className={buttonClass("outline", "md")}>{isOperator ? "返回审核工作台" : "返回互助大厅"}</Link>
              </div>
            )}
          />
        </div>
      ) : null}

      {hasNotifications && !error ? (
        <>
          <ul className="space-y-3" aria-label="通知列表">
            {notifications.map((item) => {
              const isUnread = !item.readAt;
              const target = resolveTarget(item, isOperator);
              const opening = openingId === item.id;
              const interactive = isUnread || Boolean(target);
              const Icon = item.type === "message" ? MessageCircle : item.type === "review" ? ShieldCheck : Bell;
              return (
                <li key={item.id} className="reveal">
                  <button
                    type="button"
                    onClick={() => { void openItem(item); }}
                    disabled={!interactive || opening}
                    aria-label={`${isUnread ? "未读通知" : "已读通知"}：${item.title}${target ? "，点击查看" : isUnread ? "，点击标为已读" : ""}`}
                    className={cn(
                      "group relative flex w-full items-start gap-3.5 overflow-hidden rounded-2xl border px-4 py-4 text-left transition md:gap-4 md:px-5",
                      interactive ? "cursor-pointer" : "cursor-default",
                      isUnread
                        ? "border-brand/30 bg-white shadow-[0_18px_44px_-36px_rgba(27,77,186,0.65)] hover:-translate-y-px hover:border-brand/55 hover:bg-mist/50"
                        : "border-line bg-paper/45 hover:bg-paper",
                    )}
                  >
                    {isUnread ? <span aria-hidden className="absolute inset-y-4 left-0 w-[3px] rounded-r-full bg-brand" /> : null}

                    <span
                      className={cn(
                        "relative mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-xl transition-colors md:h-11 md:w-11",
                        isUnread ? "bg-brand-soft text-brand" : "bg-white text-subtle ring-1 ring-line",
                      )}
                    >
                      <Icon size={19} strokeWidth={1.8} />
                      {isUnread ? <span aria-hidden className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-danger ring-2 ring-white" /> : null}
                    </span>

                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className={cn("text-sm leading-snug md:text-[15px]", isUnread ? "font-semibold text-ink" : "font-medium text-muted")}>{item.title}</span>
                        <Badge tone={isUnread ? "brand" : "neutral"}>{isUnread ? "未读" : "已读"}</Badge>
                      </span>
                      {item.body ? (
                        <span className={cn("mt-1.5 block whitespace-pre-line break-words text-[13px] leading-relaxed", isUnread ? "text-muted" : "text-subtle")}>
                          {item.body}
                        </span>
                      ) : null}
                      <span className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-subtle">
                        <time dateTime={item.createdAt}>{formatDateTime(item.createdAt, true)}</time>
                        {target ? (
                          <span className={cn("inline-flex items-center gap-0.5 font-medium", isUnread ? "text-brand" : "text-muted")}>
                            {targetHint(item, target)}
                          </span>
                        ) : isUnread ? (
                          <span>点击标为已读</span>
                        ) : null}
                      </span>
                    </span>

                    <span
                      className={cn(
                        "mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full transition",
                        isUnread
                          ? "bg-brand text-white group-hover:translate-x-0.5 group-hover:bg-brand-dark"
                          : target
                            ? "bg-white text-subtle ring-1 ring-line group-hover:translate-x-0.5 group-hover:text-brand group-hover:ring-brand/40"
                            : "bg-white text-subtle ring-1 ring-line",
                      )}
                    >
                      {opening ? <span className="spinner" aria-hidden /> : target ? <ChevronRight size={16} /> : <CheckCheck size={15} />}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="mt-5 flex items-start gap-1.5 text-xs leading-relaxed text-subtle">
            <CheckCheck size={14} className="mt-0.5 shrink-0" />
            点击未读通知会先标为已读并同步顶部数字，再自动前往对应页面；也可在右上角进入消息中心继续查看任务会话。
          </p>
        </>
      ) : null}
    </div>
  );
}
