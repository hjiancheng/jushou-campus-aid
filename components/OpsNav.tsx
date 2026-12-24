"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ClipboardCheck, Flag, History, LayoutDashboard } from "lucide-react";
import { cn } from "@/lib/client/cn";

const TABS = [
  { href: "/ops", label: "运营总览", icon: LayoutDashboard, exact: true },
  { href: "/ops/reviews", label: "待审队列", icon: ClipboardCheck, exact: false },
  { href: "/ops/reports", label: "举报处理", icon: Flag, exact: false },
  { href: "/ops/audit", label: "操作日志", icon: History, exact: false },
] as const;

/** 运营端统一导航：总览 / 待审队列 / 举报处理 / 操作日志 */
export default function OpsNav({ className }: { className?: string }) {
  const pathname = usePathname();
  const isActive = (href: string, exact: boolean) => (exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`));

  return (
    <nav aria-label="运营功能导航" className={cn("no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1 py-1", className)}>
      {TABS.map(({ href, label, icon: Icon, exact }) => {
        const active = isActive(href, exact);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "inline-flex h-11 shrink-0 touch-manipulation items-center gap-1.5 rounded-xl px-4 text-[13px] font-medium transition",
              active
                ? "bg-brand text-white shadow-[0_10px_24px_-14px_rgba(27,77,186,0.9)]"
                : "border border-line bg-white text-muted hover:border-brand/30 hover:text-brand",
            )}
          >
            <Icon size={15} /> {label}
          </Link>
        );
      })}
    </nav>
  );
}
