"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Bell, Compass, FileText, Flag, LayoutDashboard, ListTodo, LogOut, MessageCircle, Plus, ShieldCheck } from "lucide-react";
import { api, post } from "@/lib/client/api";
import { cn } from "@/lib/client/cn";
import type { User } from "@/lib/shared/types";
import { Logo } from "./Logo";
import { MessageUnreadBadge } from "./MessageUnreadBadge";
import { Avatar } from "./ui";

const ShellContext = createContext<User | null>(null);

export function useShell(): User {
  const user = useContext(ShellContext);
  if (!user) throw new Error("Shell context is not ready");
  return user;
}

const studentNav = [
  { href: "/hall", label: "互助大厅", icon: Compass },
  { href: "/tasks/new", label: "发布互助", icon: Plus },
  { href: "/me/tasks", label: "我的任务", icon: ListTodo },
];

const operatorNav = [
  { href: "/ops", label: "运营总览", short: "总览", icon: LayoutDashboard },
  { href: "/ops/reviews", label: "审核队列", short: "审核", icon: ShieldCheck },
  { href: "/ops/reports", label: "举报处理", short: "举报", icon: Flag },
  { href: "/ops/audit", label: "操作日志", short: "日志", icon: FileText },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [unread, setUnread] = useState(0);
  const [messageUnread, setMessageUnread] = useState(0);
  const [loggingOut, setLoggingOut] = useState(false);
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  useEffect(() => {
    let active = true;
    api<{ user: User }>("/api/auth/me")
      .then((data) => { if (active) setUser(data.user); })
      .catch(() => { if (active) router.replace("/login"); });
    return () => { active = false; };
  }, [router]);

  useEffect(() => {
    let active = true;
    const refreshProfile = () => {
      api<{ user: User }>("/api/auth/me")
        .then((data) => { if (active) setUser(data.user); })
        .catch(() => undefined);
    };
    window.addEventListener("jushou:profile", refreshProfile);
    return () => {
      active = false;
      window.removeEventListener("jushou:profile", refreshProfile);
    };
  }, []);

  // 通知未读数
  const loadUnread = useCallback(() => {
    api<{ unread: number }>("/api/notifications")
      .then((data) => setUnread(Number(data.unread) || 0))
      .catch(() => undefined);
  }, []);

  // 任务沟通未读总数（会话列表接口同时返回 conversations 与 totalUnread）
  const loadMessageUnread = useCallback(() => {
    api<{ conversations: unknown[]; totalUnread: number }>("/api/conversations")
      .then((data) => setMessageUnread(Number(data.totalUnread) || 0))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!user) return;
    const refreshUnread = () => {
      loadUnread();
      loadMessageUnread();
    };
    refreshUnread();
    const timer = window.setInterval(refreshUnread, 30000);
    const onUnread = () => { refreshUnread(); };
    window.addEventListener("jushou:unread", onUnread);
    window.addEventListener("jushou:refresh", onUnread);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("jushou:unread", onUnread);
      window.removeEventListener("jushou:refresh", onUnread);
    };
  }, [user, pathname, loadUnread, loadMessageUnread]);

  const logout = async () => {
    setLoggingOut(true);
    try {
      await post("/api/auth/logout");
    } catch {
      // 即使网络异常也返回登录页，由服务端会话过期兜底
    }
    router.replace("/login");
    router.refresh();
  };

  if (!user) {
    return (
      <div className="grid min-h-screen place-items-center bg-white">
        <div className="flex flex-col items-center gap-4">
          <Logo href="/login" size="lg" />
          <div className="flex items-center gap-2 text-sm text-muted"><span className="spinner" aria-hidden /> 正在准备你的互助空间…</div>
        </div>
      </div>
    );
  }

  const navigation = user.role === "operator" ? operatorNav : studentNav;
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const onMyTasks = pathname.startsWith("/me/tasks");
  const todoActive = onMyTasks && searchParams.get("tab") === "todo";
  const mineActive = onMyTasks && !todoActive;
  const messageActive = isActive("/messages");
  const notificationsActive = isActive("/notifications");

  return (
    <ShellContext.Provider value={user}>
      <div className="min-h-screen bg-white">
        <header className="sticky top-0 z-40 border-b border-line/80 bg-white/90 backdrop-blur-xl">
          <div className="mx-auto flex h-[68px] max-w-[1220px] items-center gap-8 px-5 md:px-8">
            <Logo href={user.role === "operator" ? "/ops/reviews" : "/hall"} />
            <nav className="hidden items-center gap-1 md:flex" aria-label="主导航">
              {navigation.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "relative rounded-lg px-4 py-2.5 text-sm font-medium transition-colors",
                    isActive(item.href) ? "text-brand" : "text-muted hover:bg-paper hover:text-ink",
                  )}
                >
                  {item.label}
                  {isActive(item.href) ? <span className="absolute inset-x-4 -bottom-[15px] h-[2px] rounded-full bg-brand" /> : null}
                </Link>
              ))}
            </nav>
            <div className="ml-auto flex items-center gap-1 sm:gap-2">
              <Link
                href="/messages"
                className={cn(
                  "inline-flex h-11 items-center gap-1.5 rounded-xl px-2.5 text-[13px] font-medium transition-colors sm:px-3",
                  messageActive ? "bg-brand-soft text-brand" : "text-muted hover:bg-paper hover:text-ink",
                )}
                aria-label={`消息中心${messageUnread > 0 ? `，${messageUnread} 条未读消息` : ""}`}
              >
                <MessageCircle size={19} strokeWidth={1.8} />
                <span className="hidden md:inline">消息</span>
                <MessageUnreadBadge count={messageUnread} />
              </Link>
              <Link
                href="/notifications"
                className={cn(
                  "relative grid h-11 w-11 place-items-center rounded-xl transition-colors",
                  notificationsActive ? "bg-brand-soft text-brand" : "text-muted hover:bg-paper hover:text-ink",
                )}
                aria-label={`消息通知${unread > 0 ? `，${unread} 条未读` : ""}`}
              >
                <Bell size={19} strokeWidth={1.8} />
                <MessageUnreadBadge count={unread} className="absolute right-0 top-0 ring-2 ring-white" />
              </Link>
              <Link
                href="/settings"
                className="flex min-w-0 items-center gap-2.5 rounded-xl px-1.5 py-1.5 transition hover:bg-paper sm:px-2"
                aria-label="个人资料与设置"
                title={`${user.name} · 个人资料与设置`}
              >
                <Avatar name={user.name} src={user.avatarUrl} size="md" />
                <span className="hidden min-w-0 leading-tight xl:block">
                  <span className="block max-w-[170px] truncate text-[13px] font-semibold text-ink">{user.name}</span>
                  <span className="block max-w-[170px] truncate text-[11px] text-subtle">
                    {user.role === "operator"
                      ? "运营审核员"
                      : [user.college, user.grade].filter(Boolean).join(" · ") || "在校同学 · 完善资料"}
                  </span>
                </span>
              </Link>
              <button
                onClick={logout}
                disabled={loggingOut}
                className="grid h-11 w-11 place-items-center rounded-xl text-muted transition hover:bg-paper hover:text-ink disabled:opacity-50"
                aria-label="退出登录"
                title="退出登录"
              >
                <LogOut size={18} strokeWidth={1.8} />
              </button>
            </div>
          </div>
        </header>

        <main className={cn("mx-auto min-h-[calc(100vh-68px)] max-w-[1220px] px-5 pt-6 md:px-8 md:pb-16 md:pt-9", user.role === "operator" ? "pb-40" : "pb-28")}>{children}</main>

        {user.role === "student" ? (
          <nav className="safe-bottom fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 items-end border-t border-line bg-white/95 px-2 pt-2 backdrop-blur-xl md:hidden" aria-label="移动端导航">
            <Link href="/hall" aria-current={isActive("/hall") ? "page" : undefined} className={cn("flex flex-col items-center gap-1 pb-1 text-[11px]", isActive("/hall") ? "font-semibold text-brand" : "text-muted")}>
              <Compass size={20} strokeWidth={isActive("/hall") ? 2.2 : 1.7} /> 大厅
            </Link>
            <Link href="/me/tasks?tab=todo" aria-current={todoActive ? "page" : undefined} className={cn("flex flex-col items-center gap-1 pb-1 text-[11px]", todoActive ? "font-semibold text-brand" : "text-muted")}>
              <ListTodo size={20} strokeWidth={todoActive ? 2.2 : 1.7} /> 待办
            </Link>
            <Link href="/tasks/new" aria-current={isActive("/tasks/new") ? "page" : undefined} className="-mt-6 flex flex-col items-center gap-1 text-[11px] font-medium text-brand" aria-label="发布互助">
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-brand text-white shadow-[0_12px_24px_-10px_rgba(27,77,186,0.8)]"><Plus size={24} /></span>
              发布
            </Link>
            <Link
              href="/messages"
              aria-current={messageActive ? "page" : undefined}
              aria-label={`消息中心${messageUnread > 0 ? `，${messageUnread} 条未读消息` : ""}`}
              className={cn("flex flex-col items-center gap-1 pb-1 text-[11px]", messageActive ? "font-semibold text-brand" : "text-muted")}
            >
              <span className="relative">
                <MessageCircle size={20} strokeWidth={messageActive ? 2.2 : 1.7} />
                <MessageUnreadBadge count={messageUnread} className="absolute -right-3.5 -top-1.5 ring-2 ring-white" />
              </span>
              消息
            </Link>
            <Link href="/me/tasks?tab=published" aria-current={mineActive ? "page" : undefined} className={cn("flex flex-col items-center gap-1 pb-1 text-[11px]", mineActive ? "font-semibold text-brand" : "text-muted")}>
              <Avatar name={user.name} src={user.avatarUrl} size="xs" className={cn(mineActive && "ring-2 ring-brand/40")} />
              我的
            </Link>
          </nav>
        ) : (
          <nav className="safe-bottom fixed inset-x-0 bottom-0 z-40 grid grid-cols-3 gap-y-1 border-t border-line bg-white/95 px-2 pt-2 backdrop-blur-xl md:hidden" aria-label="运营移动端导航">
            {operatorNav.map(({ href, label, short, icon: Icon }) => (
              <Link key={href} href={href} aria-current={isActive(href) ? "page" : undefined} className={cn("flex flex-col items-center gap-1 pb-1 text-[11px]", isActive(href) ? "font-semibold text-brand" : "text-muted")}>
                <Icon size={20} strokeWidth={isActive(href) ? 2.2 : 1.7} /> {short ?? label}
              </Link>
            ))}
            <Link
              href="/notifications"
              aria-current={notificationsActive ? "page" : undefined}
              aria-label={`消息通知${unread > 0 ? `，${unread} 条未读` : ""}`}
              className={cn("flex flex-col items-center gap-1 pb-1 text-[11px]", notificationsActive ? "font-semibold text-brand" : "text-muted")}
            >
              <span className="relative">
                <Bell size={20} strokeWidth={notificationsActive ? 2.2 : 1.7} />
                <MessageUnreadBadge count={unread} className="absolute -right-3.5 -top-1.5 ring-2 ring-white" />
              </span>
              通知
            </Link>
            <Link
              href="/messages"
              aria-current={messageActive ? "page" : undefined}
              aria-label={`消息中心${messageUnread > 0 ? `，${messageUnread} 条未读消息` : ""}`}
              className={cn("flex flex-col items-center gap-1 pb-1 text-[11px]", messageActive ? "font-semibold text-brand" : "text-muted")}
            >
              <span className="relative">
                <MessageCircle size={20} strokeWidth={messageActive ? 2.2 : 1.7} />
                <MessageUnreadBadge count={messageUnread} className="absolute -right-3.5 -top-1.5 ring-2 ring-white" />
              </span>
              消息
            </Link>
          </nav>
        )}
      </div>
    </ShellContext.Provider>
  );
}
