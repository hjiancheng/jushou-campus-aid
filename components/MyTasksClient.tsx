"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CheckCircle, ClipboardList, Inbox, ListTodo, Plus, RotateCcw, Send } from "lucide-react";
import { useShell } from "@/components/AppShell";
import { TaskCard } from "@/components/TaskCard";
import { Alert, Badge, Button, buttonClass, EmptyState, LoadingBlock } from "@/components/ui";
import { api, ApiError } from "@/lib/client/api";
import { cn } from "@/lib/client/cn";
import type { Task } from "@/lib/shared/types";

interface TodoItem { taskId: string; title: string; label: string; cta: string; action: string }
interface MyData { published: Task[]; participating: Task[]; todo: TodoItem[] }
type Tab = "published" | "participating" | "todo";

const TABS: { key: Tab; label: string; icon: typeof ListTodo }[] = [
  { key: "published", label: "我发布的", icon: ClipboardList },
  { key: "todo", label: "待我处理", icon: ListTodo },
  { key: "participating", label: "我参与的", icon: Send },
];

export function MyTasksClient({ initialTab }: { initialTab: string }) {
  const user = useShell();
  const router = useRouter();
  const startTab: Tab = initialTab === "todo" || initialTab === "participating" ? initialTab : "published";
  const [tab, setTab] = useState<Tab>(startTab);
  const [data, setData] = useState<MyData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => { if (user.role === "operator") router.replace("/ops/reviews"); }, [user.role, router]);
  useEffect(() => {
    const incoming: Tab = initialTab === "todo" || initialTab === "participating" ? initialTab : "published";
    setTab(incoming);
  }, [initialTab]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setData(await api<MyData>("/api/me/tasks"));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "加载失败，请稍后再试");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { if (user.role === "student") void load(); }, [load, user.role]);

  const switchTab = (next: Tab) => {
    setTab(next);
    router.replace(`/me/tasks?tab=${next}`, { scroll: false });
  };
  const counts: Record<Tab, number> = {
    published: data?.published.length ?? 0,
    todo: data?.todo.length ?? 0,
    participating: data?.participating.length ?? 0,
  };
  const list = tab === "published" ? data?.published ?? [] : data?.participating ?? [];

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.18em] text-brand"><span className="h-px w-6 bg-brand" /> MY HANDS</p>
          <h1 className="mt-2 font-serif text-[32px] font-bold tracking-tight text-ink md:text-[40px]">我的任务</h1>
          <p className="mt-2 text-sm text-muted">每一件你发布或参与的小事，都在这里留下进度。</p>
        </div>
        <Link href="/tasks/new" className={buttonClass("primary", "md")}><Plus size={17} /> 发布互助</Link>
      </div>

      <div className="mt-6 grid grid-cols-3 gap-1 rounded-2xl border border-line bg-paper/60 p-1 sm:mt-8 sm:flex sm:flex-wrap sm:gap-2 sm:rounded-none sm:border-x-0 sm:border-t-0 sm:bg-transparent sm:p-0 sm:pb-px" role="tablist" aria-label="任务分类">
        {TABS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            onClick={() => switchTab(key)}
            className={cn(
              "relative flex min-h-11 touch-manipulation items-center justify-center gap-1 rounded-xl px-1 text-[13px] font-medium transition-colors sm:gap-2 sm:rounded-none sm:px-4 sm:py-3 sm:text-sm",
              tab === key ? "bg-white text-brand shadow-[0_2px_8px_rgba(20,32,51,0.07)] sm:bg-transparent sm:shadow-none" : "text-muted hover:text-ink",
            )}
          >
            <Icon size={16} className="hidden shrink-0 sm:block" /> {label}
            <span className={cn("rounded-full px-1.5 py-0.5 text-[11px] font-semibold sm:px-2", tab === key ? "bg-brand-soft text-brand" : "bg-white/70 text-subtle sm:bg-paper")}>{counts[key]}</span>
            {tab === key ? <span className="absolute inset-x-3 bottom-0 hidden h-[2px] rounded-full bg-brand sm:block" /> : null}
          </button>
        ))}
      </div>

      <div className="mt-6">
        {error ? <EmptyState icon={<Inbox size={22} />} title="暂时没能加载任务" description={error} action={<Button onClick={() => void load()}>重新加载</Button>} /> : null}
        {!error && loading && !data ? <LoadingBlock /> : null}
        {!error && data && tab !== "todo" ? (
          list.length === 0 ? (
            <EmptyState
              icon={tab === "published" ? <ClipboardList size={22} /> : <Send size={22} />}
              title={tab === "published" ? "你还没有发布过互助" : "你还没有参与过互助"}
              description={tab === "published" ? "生活里的小麻烦，说清楚就有人愿意顺手搭一把。" : "去互助大厅看看，也许正好有一件你能顺手接住的小事。"}
              action={<Link href={tab === "published" ? "/tasks/new" : "/hall"} className={buttonClass("primary", "md")}>{tab === "published" ? "发布第一件互助" : "去互助大厅"} <ArrowRight size={16} /></Link>}
            />
          ) : (
            <div className={cn("grid gap-4 md:grid-cols-2", loading && "opacity-60")}>
              {list.map((task, i) => <TaskCard key={task.id} task={task} index={i} />)}
            </div>
          )
        ) : null}
        {!error && data && tab === "todo" ? (
          data.todo.length === 0 ? (
            <EmptyState icon={<CheckCircle size={22} />} title="手头的事都处理好了" description="现在没有等你确认、提交或修改的互助。去大厅看看，或者给自己留一点空闲。" action={<Link href="/hall" className={buttonClass("outline", "md")}>去大厅看看</Link>} />
          ) : (
            <div className="space-y-3">
              {data.todo.map((item) => (
                <div key={`${item.taskId}-${item.action}`} className="flex flex-col gap-4 rounded-2xl border border-line bg-white p-5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className={cn("mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-xl", item.action === "edit" ? "bg-warn-soft text-warn" : "bg-brand-soft text-brand")}>
                      {item.action === "edit" ? <RotateCcw size={18} /> : <ListTodo size={18} />}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={item.action === "edit" ? "warn" : "brand"}>{item.cta}</Badge>
                        <span className="text-[11px] text-subtle">等你处理</span>
                      </div>
                      <p className="mt-2 text-[15px] font-bold leading-snug text-ink">{item.title}</p>
                      <p className="mt-1 text-xs leading-relaxed text-muted">{item.label}</p>
                    </div>
                  </div>
                  <Link href={item.action === "edit" ? `/tasks/new?edit=${item.taskId}` : `/tasks/${item.taskId}`} className={buttonClass(item.action === "confirm" || item.action === "submit" ? "primary" : "outline", "md", "w-full sm:w-auto sm:shrink-0")}>
                    {item.cta} <ArrowRight size={15} />
                  </Link>
                </div>
              ))}
            </div>
          )
        ) : null}
      </div>

      {data && tab === "todo" ? <Alert tone="info" className="mt-5 text-xs">待办只包含需要你亲手处理的操作：提交完成、确认完成、修改被驳回的任务，或结束已开始的结伴。</Alert> : null}
    </div>
  );
}
