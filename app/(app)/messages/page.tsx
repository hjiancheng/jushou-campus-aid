"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Bell, CheckCheck, Inbox, MessageCircle, RefreshCw } from "lucide-react";
import { useShell } from "@/components/AppShell";
import { MessageConversationCard } from "@/components/MessageConversationCard";
import { Alert, Badge, Button, buttonClass, EmptyState, LoadingBlock } from "@/components/ui";
import { api, ApiError } from "@/lib/client/api";
import { cn } from "@/lib/client/cn";
import type { Conversation, TaskStatus } from "@/lib/shared/types";

type Filter = "all" | "active" | "ended";

interface ConversationsPayload {
  conversations: Conversation[];
  totalUnread: number;
}

const ACTIVE_STATUSES: TaskStatus[] = ["pending_review", "open", "full", "accepted", "awaiting_confirmation"];

const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "全部" },
  { key: "active", label: "进行中" },
  { key: "ended", label: "已结束" },
];

function isActiveStatus(status: TaskStatus): boolean {
  return ACTIVE_STATUSES.includes(status);
}

export default function MessagesPage() {
  const user = useShell();
  const router = useRouter();
  const [data, setData] = useState<ConversationsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setError("");
    }
    try {
      const result = await api<ConversationsPayload>("/api/conversations");
      const conversations = [...(result.conversations ?? [])].sort((a, b) =>
        (b.lastMessageAt ?? "").localeCompare(a.lastMessageAt ?? ""),
      );
      setData({ conversations, totalUnread: Number(result.totalUnread) || 0 });
      setError("");
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace("/login");
        return;
      }
      if (!silent) setError(err instanceof ApiError ? err.message : "加载失败，请稍后再试");
    } finally {
      if (!silent) setLoading(false);
    }
  }, [router]);

  useEffect(() => { void load(); }, [load]);

  // 从聊天室返回、切回标签页时静默刷新未读与会话摘要
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") void load(true);
    };
    window.addEventListener("jushou:unread", refresh);
    window.addEventListener("jushou:refresh", refresh);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("jushou:unread", refresh);
      window.removeEventListener("jushou:refresh", refresh);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load]);

  const manualRefresh = async () => {
    setRefreshing(true);
    await load(true);
    setRefreshing(false);
  };

  const conversations = data?.conversations ?? [];
  const totalUnread = data?.totalUnread ?? 0;
  const counts = useMemo(() => ({
    all: conversations.length,
    active: conversations.filter((c) => isActiveStatus(c.taskStatus)).length,
    ended: conversations.filter((c) => !isActiveStatus(c.taskStatus)).length,
  }), [conversations]);
  const visible = filter === "all"
    ? conversations
    : conversations.filter((c) => (filter === "active" ? isActiveStatus(c.taskStatus) : !isActiveStatus(c.taskStatus)));

  const homeHref = user.role === "operator" ? "/ops/reviews" : "/hall";
  const homeLabel = user.role === "operator" ? "返回工作台" : "返回大厅";
  const isOperator = user.role === "operator";

  return (
    <div className="mx-auto max-w-[920px]">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.18em] text-brand"><span className="h-px w-6 bg-brand" /> MESSAGES</p>
          <h1 className="mt-2 font-serif text-[32px] font-bold tracking-tight text-ink md:text-[40px]">消息中心</h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">和发布者、伙伴聊清时间、地点与细节。只有这件互助的发布者和参与者可以看到彼此的沟通。</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href={homeHref} className={buttonClass("outline", "sm")}><ArrowLeft size={15} /> {homeLabel}</Link>
          <Link href="/notifications" className={buttonClass("soft", "sm")}><Bell size={15} /> 消息通知</Link>
        </div>
      </div>

      {data ? (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-paper/60 px-4 py-3.5 md:px-5">
          <div className="flex min-w-0 items-center gap-3 text-sm leading-relaxed text-muted">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white text-brand ring-1 ring-line"><Inbox size={17} /></span>
            <span>
              共 <strong className="font-semibold text-ink">{conversations.length}</strong> 个会话
              {totalUnread > 0 ? <>，还有 <strong className="font-semibold text-brand">{totalUnread}</strong> 条未读消息等着你</> : "，消息都已经读完啦"}
            </span>
          </div>
          {totalUnread > 0 ? (
            <Badge tone="brand"><span className="h-1.5 w-1.5 rounded-full bg-brand" aria-hidden /> 未读 {totalUnread > 99 ? "99+" : totalUnread}</Badge>
          ) : (
            <Badge tone="good"><CheckCheck size={12} /> 全部已读</Badge>
          )}
        </div>
      ) : null}

      {data && conversations.length > 0 ? (
        <div className="mt-5 flex items-center justify-between gap-3 border-b border-line">
          <div className="no-scrollbar flex gap-1 overflow-x-auto" role="tablist" aria-label="会话筛选">
            {FILTERS.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={filter === key}
                onClick={() => setFilter(key)}
                className={cn("relative shrink-0 px-4 py-3 text-sm font-medium transition", filter === key ? "text-brand" : "text-muted hover:text-ink")}
              >
                {label} {counts[key]}
                {filter === key ? <span className="absolute inset-x-3 bottom-0 h-[2px] rounded-full bg-brand" /> : null}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => void manualRefresh()}
            disabled={refreshing}
            className="mb-2 inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2 text-xs text-subtle transition hover:bg-paper hover:text-brand disabled:opacity-60"
            aria-label="刷新会话列表"
          >
            <RefreshCw size={13} className={refreshing ? "animate-spin" : undefined} /> 刷新
          </button>
        </div>
      ) : null}

      <div className="mt-6">
        {error ? (
          <Alert tone="danger" className="mb-4">
            {error}
            {!data ? <button type="button" onClick={() => void load()} className="ml-3 font-semibold underline underline-offset-2">重试</button> : null}
          </Alert>
        ) : null}

        {loading && !data ? <LoadingBlock label="正在整理会话…" /> : null}
        {!loading && !data && error ? (
          <div className="flex justify-center pt-1">
            <Button variant="outline" onClick={() => void load()}>重新加载</Button>
          </div>
        ) : null}

        {data && conversations.length === 0 ? (
          <EmptyState
            icon={<MessageCircle size={22} />}
            title="还没有会话"
            description={isOperator ? "运营账号主要接收系统通知。当你参与到某件互助的沟通中，会话会出现在这里。" : "发布一件互助，或者在大厅举手加入别人的求助。有人回应后，你们的沟通会话会出现在这里。"}
            action={<Link href={homeHref} className={buttonClass("primary", "md")}>{isOperator ? "去审核工作台" : "去互助大厅"} <ArrowRight size={16} /></Link>}
          />
        ) : null}

        {data && conversations.length > 0 && visible.length === 0 ? (
          <EmptyState
            icon={<Inbox size={22} />}
            title={filter === "active" ? "没有进行中的会话" : "还没有已结束的会话"}
            description={filter === "active" ? "待审核、招募中、配对中和待确认的互助会话会显示在这里。" : "已完成、已取消或未通过审核的互助会话会归档在这里。"}
            action={<Button variant="outline" onClick={() => setFilter("all")}>查看全部会话</Button>}
          />
        ) : null}

        {data && visible.length > 0 ? (
          <div className="space-y-3">
            {visible.map((conversation, index) => (
              <MessageConversationCard key={conversation.taskId} conversation={conversation} index={index} />
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
