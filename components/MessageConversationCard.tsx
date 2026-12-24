"use client";

import Link from "next/link";
import { ArrowRight, MessageCircle } from "lucide-react";
import { Avatar, Badge } from "@/components/ui";
import { cn } from "@/lib/client/cn";
import { formatDateTime, KIND_LABEL, relativeTime, STATUS_LABEL, statusTone } from "@/lib/client/format";
import type { Conversation } from "@/lib/shared/types";
import { MessageUnreadBadge } from "./MessageUnreadBadge";

/** 消息中心里的一张会话卡片：整卡可点击，跳转到对应任务的聊天室。 */
export function MessageConversationCard({ conversation, index = 0 }: { conversation: Conversation; index?: number }) {
  const unread = conversation.unreadCount > 0;
  const names = conversation.names.length > 0 ? conversation.names : ["仅自己可见"];
  const preview = conversation.lastMessage
    ? `${conversation.lastSenderName ? `${conversation.lastSenderName}：` : ""}${conversation.lastMessage}`
    : "";

  return (
    <Link
      href={`/messages/${conversation.taskId}`}
      className={cn(
        "reveal group relative flex items-start gap-3.5 rounded-2xl border p-4 transition-all duration-300 hover:-translate-y-0.5 hover:border-brand/35 hover:shadow-soft md:gap-4 md:p-5",
        unread ? "border-brand/25 bg-brand-soft/20" : "border-line bg-white",
      )}
      style={{ animationDelay: `${Math.min(index, 5) * 45}ms` }}
    >
      <span
        aria-hidden
        className={cn(
          "absolute inset-y-5 left-0 w-[3px] rounded-r-full bg-brand transition-opacity",
          unread ? "opacity-100" : "opacity-0",
        )}
      />

      <span className="relative shrink-0">
        <Avatar name={names[0]} src={conversation.avatarUrls?.[0]} size="lg" />
        {names.length > 1 ? (
          <span className="absolute -bottom-1 -right-1.5 grid h-6 min-w-6 place-items-center rounded-full border-2 border-white bg-paper px-1 text-[10px] font-bold leading-none text-muted">
            +{names.length - 1}
          </span>
        ) : null}
      </span>

      <span className="min-w-0 flex-1">
        <span className="flex items-start justify-between gap-3">
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className={cn("truncate text-[15px] tracking-tight", unread ? "font-bold text-ink" : "font-semibold text-ink/90")}>
                {names.join("、")}
              </span>
              {unread ? (
                <span className="rounded-full bg-brand px-2 py-0.5 text-[10px] font-semibold leading-none text-white">未读</span>
              ) : null}
            </span>
            <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <Badge tone={conversation.taskKind === "together" ? "good" : "brand"}>{KIND_LABEL[conversation.taskKind]}</Badge>
              <Badge tone={statusTone(conversation.taskStatus)}>{STATUS_LABEL[conversation.taskStatus]}</Badge>
            </span>
          </span>

          <span className="flex shrink-0 flex-col items-end gap-2">
            <span
              className="whitespace-nowrap text-[11px] text-subtle"
              title={conversation.lastMessageAt ? formatDateTime(conversation.lastMessageAt, true) : undefined}
            >
              {conversation.lastMessageAt ? relativeTime(conversation.lastMessageAt) : "新会话"}
            </span>
            <MessageUnreadBadge count={conversation.unreadCount} tone="brand" className="h-5 min-w-5 px-1.5 text-[11px]" />
          </span>
        </span>

        <span className="mt-2.5 flex items-center gap-1.5 text-[13px] font-medium text-ink/85">
          <MessageCircle size={13} className="shrink-0 text-brand" />
          <span className="truncate">{conversation.taskTitle}</span>
        </span>

        <span className="mt-1.5 flex items-end justify-between gap-3">
          {preview ? (
            <span className="line-clamp-2 min-w-0 flex-1 text-[13px] leading-relaxed text-muted">{preview}</span>
          ) : (
            <span className="min-w-0 flex-1 text-[13px] leading-relaxed text-subtle">还没有消息，去打个招呼吧</span>
          )}
          <span className="hidden shrink-0 items-center gap-1 pb-0.5 text-xs font-medium text-brand sm:inline-flex">
            进入会话 <ArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" />
          </span>
        </span>
      </span>
    </Link>
  );
}
