import type { Severity, TaskKind, TaskStatus } from "@/lib/shared/types";

export function formatDateTime(iso: string, withYear = false): string {
  const d = new Date(iso);
  const opts: Intl.DateTimeFormatOptions = withYear
    ? { year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }
    : { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false };
  return new Intl.DateTimeFormat("zh-CN", opts).format(d);
}

export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric", weekday: "short" }).format(new Date(iso));
}

export function formatTime(iso: string): string {
  return new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));
}

export function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  if (diff < 60_000) return "刚刚";
  if (diff < 3600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86400_000) return `${Math.floor(diff / 3600_000)} 小时前`;
  if (diff < 7 * 86400_000) return `${Math.floor(diff / 86400_000)} 天前`;
  return formatDateTime(iso);
}

export function toLocalInput(iso?: string | null, offsetHours = 2): string {
  const date = iso ? new Date(iso) : new Date(Date.now() + offsetHours * 3600_000);
  if (!iso) date.setMinutes(0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export const KIND_LABEL: Record<TaskKind, string> = { errand: "举手代办", together: "结伴同行" };

export const STATUS_LABEL: Record<TaskStatus, string> = {
  pending_review: "待审核",
  open: "可加入",
  full: "已满员",
  accepted: "已配对",
  awaiting_confirmation: "待确认完成",
  completed: "已完成",
  rejected: "未通过",
  cancelled: "已取消",
};

export type Tone = "neutral" | "brand" | "good" | "warn" | "danger";

export function statusTone(status: TaskStatus): Tone {
  if (status === "open" || status === "completed") return "good";
  if (status === "pending_review" || status === "awaiting_confirmation") return "warn";
  if (status === "rejected" || status === "cancelled") return "danger";
  if (status === "accepted" || status === "full") return "brand";
  return "neutral";
}

export const SEVERITY_LABEL: Record<Severity, string> = { low: "低", medium: "中", high: "高" };

export function initialOf(name: string): string {
  return name.trim().slice(0, 1) || "举";
}
