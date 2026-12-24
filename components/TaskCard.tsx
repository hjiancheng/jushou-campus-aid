import Link from "next/link";
import { ArrowRight, Clock, Hourglass, Sparkles, Star, Users } from "lucide-react";
import type { Task } from "@/lib/shared/types";
import { cn } from "@/lib/client/cn";
import { formatDateTime, KIND_LABEL, STATUS_LABEL, statusTone } from "@/lib/client/format";
import { Avatar, Badge } from "./ui";

/** 结伴同行：filledCount 只统计已加入的同伴，发起人另计 1 人；capacity 含发起人。 */
export function togetherPeople(task: Pick<Task, "filledCount" | "capacity">) {
  const total = Math.min(Math.max(task.capacity, 1), Math.max(1, task.filledCount + 1));
  return { total, capacity: Math.max(task.capacity, 1) };
}

export function TaskCard({ task, index = 0, recommendation }: { task: Task; index?: number; recommendation?: string[] }) {
  const isTogether = task.kind === "together";
  const now = Date.now();
  const deadlineMs = task.joinDeadline ? new Date(task.joinDeadline).getTime() : NaN;
  const deadlinePassed = isTogether && Number.isFinite(deadlineMs) && deadlineMs <= now;
  const thanksCount = typeof task.publisherThanksCount === "number" ? task.publisherThanksCount : null;

  // 当前状态只来自后端返回的 status：普通内容发布后即为 open，不应显示成“待审核”。
  let statusLabel: string = STATUS_LABEL[task.status] ?? task.status;
  if (task.status === "open") statusLabel = isTogether ? "招募中" : "可加入";
  else if (task.status === "full") statusLabel = "已满员";

  const seatsLabel = isTogether
    ? `已有 ${togetherPeople(task).total}/${togetherPeople(task).capacity} 人（含发起人）`
    : `${task.filledCount}/${task.capacity} 位帮手`;

  return (
    <Link
      href={`/tasks/${task.id}`}
      className="reveal group relative flex h-full flex-col rounded-2xl border border-line bg-white p-5 transition-all duration-300 hover:-translate-y-0.5 hover:border-brand/30 hover:shadow-soft md:p-6"
      style={{ animationDelay: `${Math.min(index, 5) * 45}ms` }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={isTogether ? "good" : "brand"}>{KIND_LABEL[task.kind]}</Badge>
        <Badge tone={statusTone(task.status)}>{statusLabel}</Badge>
        {task.category ? <Badge>{task.category}</Badge> : null}
        {task.viewerRole === "publisher" ? <Badge>我发布的</Badge> : null}
        <span className="ml-auto text-xs text-subtle">{formatDateTime(task.createdAt)}</span>
      </div>

      <h3 className="mt-4 text-[17px] font-bold leading-snug tracking-tight text-ink transition-colors group-hover:text-brand md:text-lg">{task.title}</h3>
      <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-muted">{task.description}</p>

      {recommendation && recommendation.length > 0 ? (
        <div className="mt-3 flex flex-wrap items-center gap-1.5" aria-label="为什么推荐这条互助">
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand">
            <Sparkles size={12} /> 为什么推荐
          </span>
          {recommendation.map((reason) => (
            <span key={reason} className="rounded-full bg-brand-soft/70 px-2 py-0.5 text-[11px] leading-4 text-brand">
              {reason}
            </span>
          ))}
        </div>
      ) : null}

      <div className="mt-4 space-y-2 rounded-xl bg-paper px-3.5 py-3 text-[13px]">
        <div className="flex items-start gap-2">
          <span className="mt-px inline-flex h-[20px] shrink-0 items-center rounded-md bg-good-soft px-1.5 text-[11px] font-semibold text-good">起</span>
          <span className="min-w-0 break-words font-medium leading-5 text-ink">{task.locationFrom}</span>
        </div>
        <div className="flex items-start gap-2">
          <span className="mt-px inline-flex h-[20px] shrink-0 items-center rounded-md bg-brand-soft px-1.5 text-[11px] font-semibold text-brand">终</span>
          <span className="min-w-0 break-words leading-5 text-muted">{task.locationTo}</span>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <Clock size={14} className="shrink-0 text-subtle" />
          开始 {formatDateTime(task.startAt)}
        </span>
        {isTogether && task.joinDeadline ? (
          <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap", deadlinePassed && task.status === "open" && "font-semibold text-warn")}>
            <Hourglass size={14} className={cn("shrink-0", deadlinePassed && task.status === "open" ? "text-warn" : "text-subtle")} />
            报名截止 {formatDateTime(task.joinDeadline)}
            {deadlinePassed && task.status === "open" ? "（已截止）" : ""}
          </span>
        ) : null}
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <Users size={14} className="shrink-0 text-subtle" />
          {seatsLabel}
        </span>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line/70 pt-3 text-xs">
        <span className="inline-flex min-w-0 items-center gap-1.5 text-muted">
          <Avatar name={task.publisherName} src={task.publisherAvatarUrl} size="xs" />
          <span className="truncate">{task.publisherName}</span>
        </span>
        {thanksCount !== null ? (
          <span
            className="inline-flex items-center gap-1 text-muted"
            title={typeof task.publisherCompletedCount === "number" ? `发布者已完成 ${task.publisherCompletedCount} 件互助` : undefined}
          >
            <Star size={13} className={cn("shrink-0", thanksCount > 0 ? "fill-[#f0b23a] text-[#f0b23a]" : "text-subtle")} />
            {thanksCount > 0 ? `口碑 · ${thanksCount} 次感谢` : "口碑 · 暂无感谢"}
          </span>
        ) : null}
        <span className="ml-auto inline-flex shrink-0 items-center gap-1 font-medium text-brand">
          查看详情 <ArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" />
        </span>
      </div>
    </Link>
  );
}
