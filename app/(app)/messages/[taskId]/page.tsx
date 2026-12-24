"use client";

import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  AlertCircle, ArrowDown, ArrowLeft, ArrowRight, CalendarDays, ChevronDown, ClipboardList, Clock, Flag, Lock, MapPin,
  MessageCircle, RefreshCw, Send, ShieldCheck, Users, X,
} from "lucide-react";
import { useShell } from "@/components/AppShell";
import { Avatar, Badge, Button, buttonClass, EmptyState, LoadingBlock, selectClass, Textarea } from "@/components/ui";
import { api, ApiError, post } from "@/lib/client/api";
import { cn } from "@/lib/client/cn";
import { formatDateTime, KIND_LABEL, STATUS_LABEL, statusTone } from "@/lib/client/format";
import type { ChatTimelineEvent, Message, TaskKind, TaskStatus } from "@/lib/shared/types";

interface ChatTaskSummary {
  id: string;
  title: string;
  kind: TaskKind;
  status: TaskStatus;
  category: string;
  startAt: string;
  endAt: string | null;
  locationFrom: string;
  locationTo: string;
  cancelReason: string | null;
  minParticipants: number;
  capacity: number;
  filledCount: number;
}

interface ChatMember {
  userId: string;
  name: string;
  role: string;
  isSelf: boolean;
  avatarUrl?: string | null;
  college?: string;
  major?: string;
}

interface ChatRoomData {
  task: ChatTaskSummary;
  members: ChatMember[];
  messages: Message[];
  events: ChatTimelineEvent[];
  unreadCount: number;
  firstUnreadMessageId: string | null;
  currentUserId: string;
}

interface ReadReceipt {
  read: boolean;
  lastReadMessageId?: string | null;
  unreadCount?: number;
  firstUnreadMessageId?: string | null;
}

type LoadState = "loading" | "ready" | "forbidden" | "error";

const MEMBER_ROLE_LABEL: Record<string, string> = {
  publisher: "发布者",
  helper: "帮手",
  companion: "同行伙伴",
};

const TIMELINE_DOT: Record<string, string> = {
  cancelled: "bg-danger ring-danger/30",
  suspended: "bg-danger ring-danger/30",
  expired: "bg-danger ring-danger/30",
  completed: "bg-good ring-good/30",
  ended: "bg-good ring-good/30",
};

const NEAR_BOTTOM_PX = 96;
const REPORT_CATEGORIES = ["骚扰或不安全", "涉及交易或违规", "虚假信息", "其他"] as const;

/** 轮询快照可能晚于刚发送成功的消息，保留本地尚未进入快照的尾部消息，避免“发出去又消失”。 */
function mergeTailMessages(snapshot: Message[], local: Message[]): Message[] {
  if (local.length === 0) return snapshot;
  const ids = new Set(snapshot.map((m) => m.id));
  const tail: Message[] = [];
  for (let i = local.length - 1; i >= 0; i -= 1) {
    if (ids.has(local[i].id)) break;
    tail.push(local[i]);
  }
  if (tail.length === 0) return snapshot;
  return [...snapshot, ...tail.reverse()];
}

function roomFingerprint(room: ChatRoomData): string {
  const lastEvent = room.events.length > 0 ? room.events[room.events.length - 1] : null;
  const lastMessage = room.messages.length > 0 ? room.messages[room.messages.length - 1] : null;
  return JSON.stringify([
    room.task,
    room.members,
    room.events.length,
    lastEvent ? `${lastEvent.id}:${lastEvent.label}` : null,
    room.messages.length,
    lastMessage ? `${lastMessage.id}:${lastMessage.body}` : null,
    room.unreadCount,
    room.firstUnreadMessageId,
    room.currentUserId,
  ]);
}

function announceUnreadChanged() {
  window.dispatchEvent(new CustomEvent("jushou:unread"));
}

export default function ChatRoomPage() {
  const params = useParams<{ taskId: string }>();
  const taskId = params.taskId;
  const user = useShell();
  const router = useRouter();
  const isStudent = user.role === "student";

  const [room, setRoom] = useState<ChatRoomData | null>(null);
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [error, setError] = useState("");
  const [dividerId, setDividerId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const [hasNewBelow, setHasNewBelow] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportMessage, setReportMessage] = useState<Message | null>(null);
  const [reportCategory, setReportCategory] = useState<(typeof REPORT_CATEGORIES)[number]>("骚扰或不安全");
  const [reportReason, setReportReason] = useState("");
  const [reportBusy, setReportBusy] = useState(false);
  const [reportError, setReportError] = useState("");
  const [reportedMessageIds, setReportedMessageIds] = useState<string[]>([]);
  const [reportNotice, setReportNotice] = useState("");

  const roomRef = useRef<ChatRoomData | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const dividerRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const nearBottomRef = useRef(true);
  const pendingScrollRef = useRef<"smooth" | null>(null);
  const initialScrollDoneRef = useRef(false);
  const pollingRef = useRef(false);

  /** 标记已读并同步壳上的未读数字；失败不打断聊天，下次轮询/进入时会再试。 */
  const markRead = useCallback(async (upToMessageId: string) => {
    try {
      const result = await post<ReadReceipt>(`/api/conversations/${taskId}`, { action: "read", upToMessageId });
      const prev = roomRef.current;
      if (prev) {
        const next: ChatRoomData = {
          ...prev,
          unreadCount: typeof result?.unreadCount === "number" ? result.unreadCount : 0,
          firstUnreadMessageId: result?.firstUnreadMessageId ?? null,
        };
        roomRef.current = next;
        setRoom(next);
      }
      announceUnreadChanged();
    } catch {
      // 忽略：已读标记失败不影响继续阅读与发送
    }
  }, [taskId]);

  const loadRoom = useCallback(async () => {
    roomRef.current = null;
    initialScrollDoneRef.current = false;
    pendingScrollRef.current = null;
    nearBottomRef.current = true;
    setRoom(null);
    setDividerId(null);
    setDraft("");
    setSendError("");
    setHasNewBelow(false);
    setError("");
    setLoadState("loading");
    try {
      const data = await api<ChatRoomData>(`/api/conversations/${taskId}`);
      const next: ChatRoomData = {
        ...data,
        messages: data.messages ?? [],
        members: data.members ?? [],
        events: data.events ?? [],
      };
      roomRef.current = next;
      const firstUnread = next.firstUnreadMessageId && next.messages.some((m) => m.id === next.firstUnreadMessageId)
        ? next.firstUnreadMessageId
        : null;
      setDividerId(firstUnread);
      setRoom(next);
      setLoadState("ready");
      const lastId = next.messages.length > 0 ? next.messages[next.messages.length - 1].id : null;
      if (isStudent && lastId) void markRead(lastId);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setError("登录状态已过期，正在前往登录页…");
        setLoadState("error");
        router.replace("/login");
        return;
      }
      if (err instanceof ApiError && err.status === 403) {
        setLoadState("forbidden");
        return;
      }
      setError(err instanceof ApiError ? err.message : "加载失败，请稍后再试");
      setLoadState("error");
    }
  }, [isStudent, markRead, router, taskId]);

  useEffect(() => { void loadRoom(); }, [loadRoom]);

  const openReport = (message: Message) => {
    setReportMessage(message);
    setReportCategory("骚扰或不安全");
    setReportReason("");
    setReportError("");
    setReportOpen(true);
  };

  const submitReport = async () => {
    if (!reportMessage) return;
    if (reportReason.trim().length < 2) {
      setReportError("请至少用 2 个字说明举报原因");
      return;
    }
    setReportBusy(true);
    setReportError("");
    try {
      await post(`/api/tasks/${taskId}/report`, {
        category: reportCategory,
        reason: reportReason.trim(),
        scope: "in_task",
        evidenceMessageId: reportMessage.id,
      });
      setReportedMessageIds((prev) => [...prev, reportMessage.id]);
      setReportOpen(false);
      setReportNotice("举报已提交。运营人员会结合任务上下文与所选消息核对，处理结果会通过通知告知你。");
    } catch (err) {
      setReportError(err instanceof ApiError ? err.message : "提交失败，请稍后再试");
    } finally {
      setReportBusy(false);
    }
  };

  /** 4 秒轮询：只有内容变化才更新界面；新消息按滚动位置决定是否自动跟随。 */
  const poll = useCallback(async () => {
    if (pollingRef.current) return;
    if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
    pollingRef.current = true;
    try {
      const data = await api<ChatRoomData>(`/api/conversations/${taskId}`);
      const prev = roomRef.current;
      const snapshot = data.messages ?? [];
      const mergedMessages = mergeTailMessages(snapshot, prev?.messages ?? []);
      const next: ChatRoomData = {
        ...data,
        messages: mergedMessages,
        members: data.members ?? [],
        events: data.events ?? [],
      };
      const prevLastId = prev && prev.messages.length > 0 ? prev.messages[prev.messages.length - 1].id : null;
      const nextLastId = mergedMessages.length > 0 ? mergedMessages[mergedMessages.length - 1].id : null;
      const lastFromSnapshot = Boolean(nextLastId && snapshot.some((m) => m.id === nextLastId));
      const hasNew = Boolean(prev && lastFromSnapshot && nextLastId !== prevLastId);
      roomRef.current = next;

      if (hasNew && prev && nextLastId) {
        const last = mergedMessages[mergedMessages.length - 1];
        if (last.senderId === data.currentUserId || nearBottomRef.current) {
          pendingScrollRef.current = "smooth";
          setHasNewBelow(false);
        } else {
          setHasNewBelow(true);
        }
      }

      const changed = !prev || roomFingerprint(prev) !== roomFingerprint(next);
      if (changed) setRoom(next);

      if (isStudent && nextLastId && data.unreadCount > 0 && document.visibilityState === "visible") {
        void markRead(nextLastId);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) router.replace("/login");
        else if (err.status === 403) setLoadState("forbidden");
      }
    } finally {
      pollingRef.current = false;
    }
  }, [isStudent, markRead, router, taskId]);

  // 页面隐藏时暂停轮询：定时器回调与 poll 内部都会检查 visibilityState；重新可见时立即补拉一次
  useEffect(() => {
    if (loadState !== "ready") return;
    const timer = window.setInterval(() => { void poll(); }, 4000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") void poll();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [loadState, poll]);

  // 首次进入：优先滚到第一条未读（未读分隔线），没有未读则滚到底；之后仅在有新消息/自己发送时跟随
  useEffect(() => {
    if (loadState !== "ready" || !room) return undefined;
    if (!initialScrollDoneRef.current) {
      initialScrollDoneRef.current = true;
      const frame = window.requestAnimationFrame(() => {
        const container = scrollRef.current;
        if (!container) return;
        const divider = dividerRef.current;
        if (divider) {
          container.scrollTop = Math.max(0, divider.offsetTop - Math.min(140, Math.floor(container.clientHeight * 0.3)));
        } else {
          container.scrollTop = container.scrollHeight;
        }
        nearBottomRef.current = container.scrollHeight - container.scrollTop - container.clientHeight < NEAR_BOTTOM_PX;
      });
      return () => window.cancelAnimationFrame(frame);
    }
    if (pendingScrollRef.current === "smooth") {
      pendingScrollRef.current = null;
      const frame = window.requestAnimationFrame(() => {
        const container = scrollRef.current;
        if (!container) return;
        container.scrollTo({ top: container.scrollHeight, behavior: "smooth" });
        nearBottomRef.current = true;
        setHasNewBelow(false);
      });
      return () => window.cancelAnimationFrame(frame);
    }
    return undefined;
  }, [room, loadState, dividerId]);

  const handleScroll = () => {
    const container = scrollRef.current;
    if (!container) return;
    const distance = container.scrollHeight - container.scrollTop - container.clientHeight;
    nearBottomRef.current = distance < NEAR_BOTTOM_PX;
    if (distance < NEAR_BOTTOM_PX) setHasNewBelow(false);
  };

  const jumpToLatest = () => {
    const container = scrollRef.current;
    if (!container) return;
    container.scrollTo({ top: container.scrollHeight, behavior: "smooth" });
    nearBottomRef.current = true;
    setHasNewBelow(false);
  };

  const send = async () => {
    const body = draft.trim();
    if (!body || sending || !isStudent || loadState !== "ready") return;
    setSending(true);
    setSendError("");
    try {
      const result = await post<{ message: Message }>(`/api/conversations/${taskId}`, { action: "send", body });
      const message = result?.message;
      const prev = roomRef.current;
      if (prev && message) {
        const exists = prev.messages.some((m) => m.id === message.id);
        if (!exists) {
          const next: ChatRoomData = { ...prev, messages: [...prev.messages, message], unreadCount: 0 };
          roomRef.current = next;
          pendingScrollRef.current = "smooth";
          setRoom(next);
        } else {
          jumpToLatest();
        }
        // 发送后也显式标记已读，并让壳立即刷新未读数字
        void markRead(message.id);
      }
      setDraft("");
      setHasNewBelow(false);
      textareaRef.current?.focus();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace("/login");
        return;
      }
      setSendError(err instanceof ApiError ? err.message : "发送失败，请稍后再试");
    } finally {
      setSending(false);
    }
  };

  const isOperator = user.role === "operator";

  return (
    <div className="mx-auto max-w-[1180px]">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
        <Link href="/messages" className="inline-flex h-9 items-center gap-1.5 rounded-lg pr-2 text-sm font-medium text-muted transition hover:text-brand">
          <ArrowLeft size={16} /> 返回消息中心
        </Link>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
          <span className="inline-flex items-center gap-1.5 text-subtle"><Lock size={13} /> 仅任务参与双方可见</span>
          <Link href={`/tasks/${taskId}`} className="inline-flex items-center gap-1 font-medium text-brand transition hover:text-brand-dark">
            查看任务详情 <ArrowRight size={14} />
          </Link>
        </div>
      </div>

      {loadState === "loading" ? <LoadingBlock label="正在打开会话…" /> : null}

      {loadState === "forbidden" ? (
        <div className="mx-auto max-w-[620px] rounded-2xl border border-line bg-white p-5 md:p-7">
          <EmptyState
            className="border-0 bg-transparent py-8 md:py-9"
            icon={<Lock size={22} />}
            title="这段沟通暂时不对你开放"
            description="仅该任务发布者与参与者可以查看沟通"
            action={(
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <Link href="/messages" className={buttonClass("primary", "md")}><ArrowLeft size={16} /> 返回消息中心</Link>
                <Link href={`/tasks/${taskId}`} className={buttonClass("outline", "md")}>查看任务详情 <ArrowRight size={16} /></Link>
              </div>
            )}
          />
          <div className="space-y-1 text-center text-xs leading-relaxed text-subtle">
            <p>如果你刚刚退出了这件互助，或任务已结束并关闭了沟通，将无法继续查看会话记录。</p>
            <p>
              也可以
              <Link href={isOperator ? "/ops/reviews" : "/hall"} className="mx-1 font-medium text-brand hover:underline">
                {isOperator ? "返回审核工作台" : "返回互助大厅"}
              </Link>
              继续看看。
            </p>
          </div>
        </div>
      ) : null}

      {loadState === "error" ? (
        <div className="mx-auto max-w-[620px] rounded-2xl border border-line bg-white p-5 md:p-7">
          <EmptyState
            className="border-0 bg-transparent py-8 md:py-9"
            icon={<AlertCircle size={22} />}
            title="会话加载失败"
            description={error || "请稍后再试"}
            action={(
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <Button onClick={() => void loadRoom()}><RefreshCw size={15} /> 重新加载</Button>
                <Link href="/messages" className={buttonClass("outline", "md")}>返回消息中心</Link>
              </div>
            )}
          />
        </div>
      ) : null}

      {loadState === "ready" && room ? (
        <div>
          <div className="mb-5">
            <p className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.18em] text-brand"><span className="h-px w-6 bg-brand" /> CONVERSATION</p>
            <h1 className="mt-2 font-serif text-[28px] font-bold tracking-tight text-ink md:text-[36px]">任务沟通</h1>
            <p className="mt-2 text-sm leading-relaxed text-muted">在这里和对方确认时间、地点与细节。沟通记录只对这件互助的发布者和参与者可见。</p>
          </div>

          {reportNotice ? (
            <div role="status" className="mb-4 flex items-start gap-2 rounded-xl bg-good-soft px-4 py-3 text-xs leading-relaxed text-good">
              <ShieldCheck size={15} className="mt-0.5 shrink-0" />
              <span>{reportNotice}</span>
            </div>
          ) : null}

          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
            <section className="overflow-hidden rounded-2xl border border-line bg-white shadow-[0_18px_50px_-36px_rgba(20,32,51,0.35)]">
              <div className="border-b border-line bg-white px-4 py-4 md:px-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={room.task.kind === "together" ? "good" : "brand"}>{KIND_LABEL[room.task.kind]}</Badge>
                      <Badge tone={statusTone(room.task.status)}>{STATUS_LABEL[room.task.status]}</Badge>
                      <span className="text-[11px] text-subtle">{room.task.category}</span>
                    </div>
                    <h2 className="mt-2 font-serif text-xl font-bold leading-snug tracking-tight text-ink md:text-[22px]">{room.task.title}</h2>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <div className="flex -space-x-2">
                      {room.members.slice(0, 3).map((member) => (
                        <span key={member.userId} className="rounded-full ring-2 ring-white"><Avatar name={member.name} src={member.avatarUrl} size="sm" /></span>
                      ))}
                    </div>
                    {room.members.length > 3 ? <span className="text-[11px] text-subtle">+{room.members.length - 3}</span> : null}
                  </div>
                </div>
                <p className="mt-3 flex items-start gap-1.5 text-xs leading-relaxed text-muted">
                  <Users size={13} className="mt-0.5 shrink-0 text-brand" />
                  <span>{room.members.map((member) => (member.isSelf ? `${member.name}（我）` : member.name)).join("、")}</span>
                </p>
              </div>

              <div className="relative">
                <div
                  ref={scrollRef}
                  onScroll={handleScroll}
                  role="log"
                  aria-label="聊天记录"
                  className="relative h-[52vh] min-h-[320px] overflow-y-auto overscroll-contain bg-[#fbfcfe] px-4 py-5 md:h-[540px] md:px-6"
                >
                  {room.messages.length === 0 ? (
                    <div className="flex h-full flex-col items-center justify-center text-center">
                      <span className="grid h-12 w-12 place-items-center rounded-2xl bg-white text-brand shadow-sm"><MessageCircle size={22} /></span>
                      <p className="mt-3 text-sm font-semibold text-ink">还没有消息</p>
                      <p className="mt-1 max-w-xs text-xs leading-relaxed text-muted">和对方打个招呼，约好见面的时间与地点吧。</p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {room.messages.map((message) => {
                        const mine = message.senderId === room.currentUserId;
                        return (
                          <Fragment key={message.id}>
                            {dividerId === message.id ? (
                              <div ref={dividerRef} role="separator" aria-label="未读消息" className="flex items-center gap-3 py-1">
                                <span className="h-px flex-1 bg-brand/20" />
                                <span className="rounded-full bg-brand-soft px-3 py-1 text-[10px] font-semibold tracking-wide text-brand">未读消息</span>
                                <span className="h-px flex-1 bg-brand/20" />
                              </div>
                            ) : null}
                            <div className={cn("flex items-end gap-2.5", mine ? "justify-end" : "justify-start")}>
                              {!mine ? <Avatar name={message.senderName} src={message.senderAvatarUrl} size="sm" /> : null}
                              <div className={cn("flex max-w-[84%] flex-col md:max-w-[74%]", mine ? "items-end" : "items-start")}>
                                <div className={cn("mb-1 flex flex-wrap items-center gap-x-2 gap-y-1 px-1 text-[11px]", mine ? "flex-row-reverse" : "")}>
                                  <span className="font-medium text-muted">{mine ? "我" : message.senderName}</span>
                                  <time dateTime={message.createdAt} title={formatDateTime(message.createdAt, true)} className="text-subtle">{formatDateTime(message.createdAt)}</time>
                                  {isStudent ? (
                                    <button
                                      type="button"
                                      disabled={reportedMessageIds.includes(message.id)}
                                      onClick={() => openReport(message)}
                                      className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[10px] text-subtle transition hover:bg-danger-soft hover:text-danger disabled:cursor-default disabled:opacity-60"
                                      aria-label={`举报消息：${message.senderName} ${message.body.slice(0, 24)}`}
                                    >
                                      <Flag size={10} /> {reportedMessageIds.includes(message.id) ? "已举报" : "举报"}
                                    </button>
                                  ) : null}
                                </div>
                                <div
                                  className={cn(
                                    "whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 text-sm leading-relaxed",
                                    mine
                                      ? "rounded-br-md bg-brand text-white shadow-[0_10px_24px_-16px_rgba(27,77,186,0.9)]"
                                      : "rounded-bl-md border border-line bg-white text-ink shadow-[0_8px_20px_-18px_rgba(20,32,51,0.35)]",
                                  )}
                                >
                                  {message.body}
                                </div>
                              </div>
                            </div>
                          </Fragment>
                        );
                      })}
                    </div>
                  )}
                </div>

                {hasNewBelow ? (
                  <button
                    type="button"
                    onClick={jumpToLatest}
                    className="absolute bottom-3 left-1/2 z-10 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-brand px-3.5 py-2 text-xs font-semibold text-white shadow-[0_12px_30px_-12px_rgba(27,77,186,0.8)] transition hover:bg-brand-dark"
                  >
                    <ArrowDown size={14} /> 有新消息
                  </button>
                ) : null}
              </div>

              {isStudent ? (
                <form
                  onSubmit={(e) => { e.preventDefault(); void send(); }}
                  className="border-t border-line bg-white p-3.5 md:px-6 md:py-4"
                >
                  {sendError ? <p className="mb-2 text-xs font-medium text-danger" role="alert">{sendError}</p> : null}
                  <div className="flex items-end gap-2.5">
                    <Textarea
                      ref={textareaRef}
                      value={draft}
                      onChange={(e) => { setDraft(e.target.value); if (sendError) setSendError(""); }}
                      placeholder="写下要说的话，例如：我大概四点下课过去…"
                      maxLength={500}
                      rows={2}
                      aria-label="输入消息"
                      disabled={sending}
                      className="min-h-[52px] flex-1 resize-none py-3"
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                          e.preventDefault();
                          if (draft.trim() && !sending) e.currentTarget.form?.requestSubmit();
                        }
                      }}
                    />
                    <Button type="submit" loading={sending} disabled={!draft.trim()} className="h-[52px] shrink-0 !px-4" aria-label="发送消息">
                      {!sending ? <Send size={17} /> : null}<span className="hidden sm:inline">发送</span>
                    </Button>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-subtle">
                    <span>Enter 发送，Shift + Enter 换行 · 请保护彼此隐私</span>
                    <span className={cn(draft.length >= 480 ? "font-medium text-warn" : undefined)}>{draft.length}/500</span>
                  </div>
                </form>
              ) : (
                <div className="flex items-center gap-2 border-t border-line bg-paper/60 px-5 py-4 text-xs leading-relaxed text-muted">
                  <Lock size={14} className="shrink-0 text-subtle" /> 当前为运营只读身份，可以查看沟通记录，但不能发送消息。
                </div>
              )}
            </section>

            <aside className="space-y-4 lg:sticky lg:top-24">
              <div className="rounded-2xl border border-line bg-white p-5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold tracking-wide text-ink">任务摘要</h3>
                  <Badge tone={statusTone(room.task.status)}>{STATUS_LABEL[room.task.status]}</Badge>
                </div>
                <p className="mt-3 text-sm font-semibold leading-snug text-ink">{room.task.title}</p>
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <Badge tone={room.task.kind === "together" ? "good" : "brand"}>{KIND_LABEL[room.task.kind]}</Badge>
                  <Badge>{room.task.category}</Badge>
                </div>
                <dl className="mt-4 space-y-2.5 text-xs">
                  <div className="flex items-start gap-2">
                    <MapPin size={14} className="mt-0.5 shrink-0 text-brand" />
                    <div className="min-w-0 flex-1">
                      <dt className="sr-only">地点</dt>
                      <dd className="leading-relaxed text-muted">
                        <span className="text-ink">{room.task.locationFrom}</span>
                        <ArrowRight size={11} className="mx-1 inline text-subtle" aria-hidden />
                        <span className="font-medium text-ink">{room.task.locationTo}</span>
                      </dd>
                    </div>
                  </div>
                  <div className="flex items-start gap-2">
                    <CalendarDays size={14} className="mt-0.5 shrink-0 text-brand" />
                    <div>
                      <dt className="sr-only">时间</dt>
                      <dd className="leading-relaxed text-muted">开始 {formatDateTime(room.task.startAt)}</dd>
                      {room.task.endAt ? <dd className="mt-0.5 leading-relaxed text-muted">结束 {formatDateTime(room.task.endAt)}</dd> : null}
                    </div>
                  </div>
                  <div className="flex items-start gap-2">
                    <Users size={14} className="mt-0.5 shrink-0 text-brand" />
                    <div>
                      <dt className="sr-only">人数</dt>
                      <dd className="leading-relaxed text-muted">
                        已加入 {room.task.filledCount}/{room.task.capacity} 人
                        {room.task.kind === "together" ? `，至少 ${room.task.minParticipants} 人成行` : ""}
                      </dd>
                    </div>
                  </div>
                </dl>
                {room.task.cancelReason ? (
                  <div className="mt-4 rounded-xl bg-danger-soft px-3.5 py-3 text-xs leading-relaxed text-danger">
                    <span className="font-semibold">取消原因：</span>{room.task.cancelReason}
                  </div>
                ) : null}
                <Link href={`/tasks/${taskId}`} className={buttonClass("outline", "sm", "mt-4 w-full")}>
                  查看任务详情 <ArrowRight size={14} />
                </Link>
              </div>

              <div className="rounded-2xl border border-line bg-white p-5">
                <h3 className="text-xs font-bold tracking-wide text-ink">会话成员 <span className="ml-1 font-medium text-subtle">{room.members.length} 人</span></h3>
                <ul className="mt-3.5 space-y-2.5">
                  {room.members.map((member) => (
                    <li key={member.userId} className="flex items-center gap-2.5 text-xs">
                      <Avatar name={member.name} src={member.avatarUrl} size="sm" />
                      <span className="min-w-0 flex-1 truncate font-medium text-ink">
                        {member.name}
                        {member.isSelf ? <span className="ml-1.5 rounded-full bg-brand-soft px-1.5 py-0.5 text-[10px] font-semibold text-brand">我</span> : null}
                      </span>
                      <span className="shrink-0 text-subtle">{MEMBER_ROLE_LABEL[member.role] ?? member.role}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <details className="group rounded-2xl border border-line bg-white p-5" open>
                <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-bold text-ink [&::-webkit-details-marker]:hidden">
                  <span className="inline-flex items-center gap-2">
                    <Clock size={14} className="text-brand" /> 进度时间线 <span className="font-medium text-subtle">{room.events.length}</span>
                  </span>
                  <ChevronDown size={15} className="text-subtle transition-transform group-open:rotate-180" />
                </summary>
                {room.events.length > 0 ? (
                  <ol className="mt-4 max-h-[260px] space-y-0 overflow-y-auto pr-1">
                    {room.events.map((event, index) => (
                      <li key={event.id} className="relative flex gap-3 pb-3.5 last:pb-0">
                        {index < room.events.length - 1 ? <span className="absolute left-[5px] top-3.5 h-full w-px bg-line" aria-hidden /> : null}
                        <span
                          aria-hidden
                          className={cn(
                            "relative z-10 mt-1 h-[11px] w-[11px] shrink-0 rounded-full ring-1",
                            TIMELINE_DOT[event.kind] ?? "bg-brand ring-brand/30",
                          )}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs leading-relaxed text-ink">{event.label}</p>
                          <time dateTime={event.createdAt} className="mt-0.5 block text-[10px] text-subtle">{formatDateTime(event.createdAt, true)}</time>
                        </div>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="mt-3 text-xs leading-relaxed text-subtle">暂时还没有进度记录。</p>
                )}
              </details>

              <div className="rounded-2xl border border-brand/15 bg-white p-5">
                <h3 className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-ink"><ClipboardList size={14} className="text-brand" /> 交接前，先说清这四件事</h3>
                <ul className="mt-3 space-y-2.5 text-[11px] leading-relaxed text-muted">
                  <li><span className="font-semibold text-ink">① 时间与地点：</span>具体到哪个门口或楼栋；迟到、找不到人或临时变化，尽早在这里说明。</li>
                  <li><span className="font-semibold text-ink">② 物品与标准：</span>{room.task.kind === "together" ? "说清路线、强度、返程安排和各自需要准备的物品，不替同伴作消费承诺。" : "核对数量、包装、交接方式和完成标准；不代收来源不明或违禁物品。"}</li>
                  <li><span className="font-semibold text-ink">③ 费用边界：</span>不转账、不垫付、不代付；平台不经手资金，也不为任何约定提供担保。</li>
                  <li><span className="font-semibold text-ink">④ 联系方式与隐私：</span>只用于本次互助，不截图外传；优先在公共场所交接，不让陌生人单独进入宿舍。</li>
                </ul>
              </div>

              <div className="flex items-start gap-2.5 rounded-2xl bg-paper px-4 py-3.5 text-[11px] leading-relaxed text-muted">
                <ShieldCheck size={15} className="mt-0.5 shrink-0 text-brand" />
                <p>
                  <span className="font-semibold text-ink">仅任务参与双方可见，也只用于这件互助。</span>
                  无论聊天里谁提出转账、垫付、代付、代写代考或索要验证码，都请停下来，不要照做；可点对方消息旁的“举报”，平台只把<b>被举报的那一条消息快照</b>交给运营核对，不会向对方公开举报人身份，也不会自动处罚被举报人。
                </p>
              </div>
            </aside>
          </div>
        </div>
      ) : null}

      {reportOpen && reportMessage ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/35 px-0 backdrop-blur-[2px] sm:items-center sm:px-5" role="dialog" aria-modal="true" aria-labelledby="chat-report-dialog-title" onMouseDown={(event) => { if (event.target === event.currentTarget && !reportBusy) setReportOpen(false); }}>
          <div className="reveal w-full max-w-[480px] rounded-t-[24px] border border-line bg-white p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-[0_24px_80px_-20px_rgba(20,32,51,0.4)] sm:rounded-[24px] sm:pb-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[11px] font-semibold tracking-[0.14em] text-danger">任务内举报</p>
                <h2 id="chat-report-dialog-title" className="mt-1.5 font-serif text-2xl font-bold tracking-tight text-ink">举报这条沟通消息</h2>
              </div>
              <button type="button" onClick={() => { if (!reportBusy) setReportOpen(false); }} disabled={reportBusy} className="-mr-2 -mt-2 grid h-11 w-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-paper hover:text-ink" aria-label="关闭举报弹窗"><X size={18} /></button>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-muted">举报会连同这条消息的快照交给运营人员核对，不会自动处罚，也不会向对方公开你的身份。请勿提交与事实不符的内容。</p>
            <div className="mt-4 rounded-xl border border-line bg-paper/70 px-4 py-3">
              <p className="text-[11px] font-semibold tracking-wide text-subtle">将作为证据的消息</p>
              <p className="mt-1.5 text-xs text-muted"><span className="font-medium text-ink">{reportMessage.senderName === user.name ? "我" : reportMessage.senderName}</span> · {formatDateTime(reportMessage.createdAt)}</p>
              <p className="mt-1.5 max-h-28 overflow-y-auto whitespace-pre-wrap break-words text-sm leading-relaxed text-ink">{reportMessage.body}</p>
            </div>
            <div className="mt-4 space-y-3">
              <div>
                <label htmlFor="chat-report-category" className="text-sm font-semibold text-ink">问题类型</label>
                <select id="chat-report-category" value={reportCategory} onChange={(event) => setReportCategory(event.target.value as (typeof REPORT_CATEGORIES)[number])} className={cn(selectClass, "mt-2")}>
                  {REPORT_CATEGORIES.map((category) => <option key={category} value={category}>{category}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="chat-report-reason" className="text-sm font-semibold text-ink">举报原因 <span className="text-brand">*</span></label>
                <Textarea id="chat-report-reason" value={reportReason} onChange={(event) => setReportReason(event.target.value)} placeholder="请具体说明这条消息或相关经过，例如诱导站外交易、索要额外费用、言语骚扰等。" maxLength={200} className="mt-2 min-h-[92px]" />
              </div>
            </div>
            {reportError ? <p className="mt-3 text-xs font-medium text-danger" role="alert">{reportError}</p> : null}
            <div className="mt-6 flex gap-3">
              <Button variant="outline" className="flex-1" onClick={() => setReportOpen(false)} disabled={reportBusy}>先不举报</Button>
              <Button variant="danger" className="flex-1" onClick={() => void submitReport()} loading={reportBusy}>{!reportBusy ? "提交举报" : "正在提交…"}</Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
