import type { ReactNode } from "react";

/**
 * 大厅分类图标：内联 SVG，不引入额外依赖。
 * name 取值对应 lib/shared/categories.ts 的 CATEGORY_ICON_KEYS，另有 "all" 表示全部。
 */
const ICONS: Record<string, ReactNode> = {
  all: (
    <>
      <rect x="3" y="3" width="7.5" height="7.5" rx="1.6" />
      <rect x="13.5" y="3" width="7.5" height="7.5" rx="1.6" />
      <rect x="3" y="13.5" width="7.5" height="7.5" rx="1.6" />
      <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.6" />
    </>
  ),
  book: (
    <>
      <path d="M2.5 5.5A2.5 2.5 0 0 1 5 3h5a3 3 0 0 1 3 3v14.5a2.5 2.5 0 0 0-2.5-2H2.5z" />
      <path d="M21.5 5.5A2.5 2.5 0 0 0 19 3h-5a3 3 0 0 0-3 3v14.5a2.5 2.5 0 0 1 2.5-2h8z" />
    </>
  ),
  coffee: (
    <>
      <path d="M17 9h1a4 4 0 0 1 0 8h-1" />
      <path d="M3 9h14v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4z" />
      <path d="M6 2.5v2.5M10 2.5v2.5M14 2.5v2.5" />
    </>
  ),
  package: (
    <>
      <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
      <path d="m3.3 7 8.7 5 8.7-5M12 22V12M7.5 4.3l9 5.1" />
    </>
  ),
  dumbbell: (
    <>
      <path d="M6.5 6.5v11M17.5 6.5v11M3 9v6M21 9v6M6.5 12h11" />
    </>
  ),
  bus: (
    <>
      <path d="M4 6h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z" />
      <path d="M8 6v6M16 6v6M2 12h20" />
      <circle cx="7" cy="18" r="2" />
      <circle cx="17" cy="18" r="2" />
      <path d="M9 18h6" />
    </>
  ),
  camera: (
    <>
      <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z" />
      <circle cx="12" cy="13" r="3.2" />
    </>
  ),
  cpu: (
    <>
      <rect x="4.5" y="4.5" width="15" height="15" rx="2.2" />
      <rect x="9" y="9" width="6" height="6" rx="1" />
      <path d="M9 2v2.5M15 2v2.5M9 19.5V22M15 19.5V22M2 9h2.5M2 15h2.5M19.5 9H22M19.5 15H22" />
    </>
  ),
  sparkles: (
    <>
      <path d="M10 3.5l1.8 5.2a2 2 0 0 0 1.3 1.3l5.2 1.8-5.2 1.8a2 2 0 0 0-1.3 1.3L10 20.1l-1.8-5.2a2 2 0 0 0-1.3-1.3L1.7 11.8l5.2-1.8a2 2 0 0 0 1.3-1.3z" />
      <path d="M19 3v4M21 5h-4M4.5 17.5v3M6 19H3" />
    </>
  ),
};

export function HallCategoryIcon({ name, className = "h-5 w-5" }: { name: string; className?: string }) {
  const icon = ICONS[name] ?? ICONS.sparkles;
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      {icon}
    </svg>
  );
}
