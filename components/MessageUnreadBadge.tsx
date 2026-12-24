"use client";

import { cn } from "@/lib/client/cn";

/** 未读数字的展示文案：0 不展示，超过 99 折叠为 99+。 */
export function formatUnreadCount(count: number): string {
  if (!Number.isFinite(count) || count <= 0) return "";
  return count > 99 ? "99+" : String(count);
}

/** 消息未读数字 badge。count <= 0 时返回 null（不渲染红点）。 */
export function MessageUnreadBadge({
  count,
  tone = "danger",
  className,
}: {
  count: number;
  tone?: "danger" | "brand";
  className?: string;
}) {
  const label = formatUnreadCount(count);
  if (!label) return null;
  return (
    <span
      aria-label={`${count} 条未读`}
      className={cn(
        "inline-grid h-[18px] min-w-[18px] shrink-0 place-items-center rounded-full px-1 text-[10px] font-bold leading-none tabular-nums text-white",
        tone === "brand" ? "bg-brand" : "bg-danger",
        className,
      )}
    >
      {label}
    </span>
  );
}
