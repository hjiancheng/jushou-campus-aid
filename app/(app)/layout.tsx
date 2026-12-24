import { Suspense } from "react";
import { AppShell } from "@/components/AppShell";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  // AppShell 需要读取查询参数来判定“待办 / 我的”的选中态，静态预渲染时用 Suspense 边界承接。
  return (
    <Suspense fallback={<div className="min-h-screen bg-paper" />}>
      <AppShell>{children}</AppShell>
    </Suspense>
  );
}
