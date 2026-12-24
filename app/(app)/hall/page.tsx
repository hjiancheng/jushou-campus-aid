"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight, ArrowUpDown, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Compass, List as ListIcon,
  ListTodo, Map as MapIcon, RotateCcw, Search, ShieldCheck, Sparkles, Users, X,
} from "lucide-react";
import { useShell } from "@/components/AppShell";
import { HallCategoryIcon } from "@/components/HallCategoryIcon";
import { HallMap } from "@/components/HallMap";
import { TaskCard } from "@/components/TaskCard";
import { Badge, Button, buttonClass, EmptyState, Input } from "@/components/ui";
import { api, ApiError, apiUrl } from "@/lib/client/api";
import { cn } from "@/lib/client/cn";
import { formatDateTime, KIND_LABEL, toLocalInput } from "@/lib/client/format";
import { CATEGORY_ICON_KEYS, TASK_CATEGORIES, type TaskCategory } from "@/lib/shared/categories";
import type { Task, TaskKind } from "@/lib/shared/types";

interface HallData {
  items: Task[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  activeCount: number;
}
interface MyData {
  todo: { taskId: string; title: string; label: string; cta: string; action: string }[];
}

const PAGE_SIZE = 6;
const DAY_MS = 24 * 60 * 60 * 1000;

const SORT_OPTIONS = [
  { value: "smart", label: "智能推荐" },
  { value: "newest", label: "最新发布" },
  { value: "soon", label: "即将开始" },
  { value: "rating", label: "口碑好评" },
] as const;
type HallSort = (typeof SORT_OPTIONS)[number]["value"];

const KIND_OPTIONS: { value: "" | TaskKind; label: string }[] = [
  { value: "", label: "全部类型" },
  { value: "errand", label: "举手代办" },
  { value: "together", label: "结伴同行" },
];

const TIME_OPTIONS = [
  { value: "", label: "不限时间" },
  { value: "today", label: "今天" },
  { value: "3d", label: "3天内" },
  { value: "7d", label: "7天内" },
  { value: "custom", label: "自定义" },
] as const;
type TimeWindow = (typeof TIME_OPTIONS)[number]["value"];
type HallView = "list" | "map";

interface HallQuery {
  kind: "" | TaskKind;
  category: "" | TaskCategory;
  q: string;
  sort: HallSort;
  window: TimeWindow;
  timeFrom: string;
  timeTo: string;
  page: number;
  view: HallView;
}

function normalizeIso(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

/** 把 URL 查询串解析成受控的筛选状态：非法或过期的值一律回退到安全默认值。 */
function parseHallParams(raw: string): HallQuery {
  const sp = new URLSearchParams(raw);
  const kindRaw = sp.get("kind");
  const kind: "" | TaskKind = kindRaw === "errand" || kindRaw === "together" ? kindRaw : "";
  const categoryRaw = sp.get("category") ?? "";
  const category: "" | TaskCategory = (TASK_CATEGORIES as readonly string[]).includes(categoryRaw) ? (categoryRaw as TaskCategory) : "";
  const q = (sp.get("q") ?? "").trim().slice(0, 50);
  const sortRaw = sp.get("sort");
  const sort: HallSort = sortRaw === "newest" || sortRaw === "latest" ? "newest" : sortRaw === "soon" || sortRaw === "rating" || sortRaw === "smart" ? sortRaw : "smart";
  const windowRaw = sp.get("window");
  const timeFrom = normalizeIso(sp.get("timeFrom"));
  const timeTo = normalizeIso(sp.get("timeTo"));
  const window: TimeWindow =
    windowRaw === "today" || windowRaw === "3d" || windowRaw === "7d"
      ? windowRaw
      : windowRaw === "custom" || timeFrom || timeTo
        ? "custom"
        : "";
  const pageNum = Number(sp.get("page"));
  const page = Number.isFinite(pageNum) && pageNum >= 1 ? Math.floor(pageNum) : 1;
  const view: HallView = sp.get("view") === "map" ? "map" : "list";
  return {
    kind,
    category,
    q,
    sort,
    window,
    timeFrom: window === "custom" ? timeFrom : "",
    timeTo: window === "custom" ? timeTo : "",
    page,
    view,
  };
}

/**
 * URL 参数 → 后端 /api/tasks 查询参数。
 * 后端 listHallTasks 只接受 window=today|tomorrow|weekend|week|custom + timeFrom/timeTo：
 * - 今天 → window=today
 * - 7天内 → window=week（后端语义：从此刻起 7 天内开始的任务）
 * - 3天内 → window=custom + timeFrom=now + timeTo=now+3天（ISO）
 * - 自定义 → window=custom + 起止 ISO（留空的一端不限）
 */
function buildHallRequest(params: HallQuery) {
  const request: Record<string, string | number> = {
    kind: params.kind,
    category: params.category,
    q: params.q,
    sort: params.sort,
    page: params.page,
    limit: PAGE_SIZE,
  };
  if (params.window === "today") {
    request.window = "today";
  } else if (params.window === "7d") {
    request.window = "week";
  } else if (params.window === "3d") {
    const now = new Date();
    request.window = "custom";
    request.timeFrom = now.toISOString();
    request.timeTo = new Date(now.getTime() + 3 * DAY_MS).toISOString();
  } else if (params.window === "custom") {
    request.window = "custom";
    if (params.timeFrom) request.timeFrom = params.timeFrom;
    if (params.timeTo) request.timeTo = params.timeTo;
  }
  return request;
}

function windowChipLabel(params: HallQuery): string {
  switch (params.window) {
    case "today":
      return "今天";
    case "3d":
      return "3天内";
    case "7d":
      return "7天内";
    case "custom": {
      const from = params.timeFrom ? formatDateTime(params.timeFrom) : "";
      const to = params.timeTo ? formatDateTime(params.timeTo) : "";
      if (from && to) return `自定义 ${from} 至 ${to}`;
      if (from) return `自定义 ${from} 之后`;
      if (to) return `自定义 ${to} 之前`;
      return "自定义时间（未限定）";
    }
    default:
      return "";
  }
}

function greeting() {
  const hour = new Date().getHours();
  if (hour < 6) return "夜深了";
  if (hour < 11) return "上午好";
  if (hour < 14) return "中午好";
  if (hour < 18) return "下午好";
  return "晚上好";
}

export default function HallPage() {
  const user = useShell();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const rawQuery = searchParams.toString();
  const params = useMemo(() => parseHallParams(rawQuery), [rawQuery]);

  const [search, setSearch] = useState(params.q);
  const lastPushedQ = useRef(params.q);
  const [data, setData] = useState<HallData | null>(null);
  const [todo, setTodo] = useState<MyData["todo"]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const reqId = useRef(0);
  const listRef = useRef<HTMLElement>(null);

  /** 所有筛选/排序/分页/视图都写回 URL（保留未知参数由浏览器前进后退还原）。 */
  const updateParams = useCallback(
    (patch: Record<string, string | number | null | undefined>) => {
      const next = new URLSearchParams(rawQuery);
      for (const [key, value] of Object.entries(patch)) {
        if (value === undefined || value === null || value === "") next.delete(key);
        else next.set(key, String(value));
      }
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, rawQuery, router],
  );

  useEffect(() => {
    if (user.role === "operator") router.replace("/ops/reviews");
  }, [user.role, router]);

  // 浏览器前进后退或外部改 URL 时，把输入框同步回 URL 中的 q。
  useEffect(() => {
    if (params.q === lastPushedQ.current) return;
    lastPushedQ.current = params.q;
    setSearch(params.q);
  }, [params.q]);

  // 输入停顿 300ms 后才写入 URL（并触发请求），避免每个按键都请求一次。
  useEffect(() => {
    const next = search.trim().slice(0, 50);
    if (next === lastPushedQ.current) return;
    const timer = window.setTimeout(() => {
      lastPushedQ.current = next;
      updateParams({ q: next || null, page: null });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search, updateParams]);

  const load = useCallback(async () => {
    if (user.role !== "student") return;
    const id = ++reqId.current;
    setLoading(true);
    setError("");
    try {
      const result = await api<HallData>(apiUrl("/api/tasks", buildHallRequest(params)));
      if (id === reqId.current) setData(result);
    } catch (err) {
      if (id === reqId.current) setError(err instanceof ApiError ? err.message : "加载失败，请稍后再试");
    } finally {
      if (id === reqId.current) setLoading(false);
    }
  }, [params, user.role]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (user.role !== "student") return;
    api<MyData>("/api/me/tasks").then((d) => setTodo(d.todo.slice(0, 3))).catch(() => undefined);
  }, [user.role]);

  // 筛选变化或数据变少后，若 URL 的页码超出总页数，自动收敛到有效页。
  useEffect(() => {
    if (!data || loading || error) return;
    if (params.page > data.totalPages) {
      updateParams({ page: data.totalPages > 1 ? data.totalPages : null });
    }
  }, [data, loading, error, params.page, updateParams]);

  const clearAll = () => {
    lastPushedQ.current = "";
    setSearch("");
    updateParams({ kind: null, category: null, q: null, sort: null, window: null, timeFrom: null, timeTo: null, page: null });
  };

  const clearSearch = () => {
    lastPushedQ.current = "";
    setSearch("");
    updateParams({ q: null, page: null });
  };

  const setCategory = (value: string) => updateParams({ category: value || null, page: null });
  const setKind = (value: string) => updateParams({ kind: value || null, page: null });
  const setSort = (value: string) => updateParams({ sort: value === "smart" ? null : value, page: null });

  const setWindow = (value: TimeWindow) => {
    if (value === params.window) return;
    if (value === "custom") updateParams({ window: "custom", page: null });
    else updateParams({ window: value || null, timeFrom: null, timeTo: null, page: null });
  };

  const setCustomTime = (key: "timeFrom" | "timeTo", localValue: string) => {
    let iso = "";
    if (localValue) {
      const date = new Date(localValue);
      if (!Number.isNaN(date.getTime())) iso = date.toISOString();
    }
    updateParams({ window: "custom", [key]: iso || null, page: null });
  };

  const goPage = (next: number) => {
    updateParams({ page: next > 1 ? next : null });
    listRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const hasFilters = Boolean(params.kind || params.category || params.q || params.sort !== "smart" || params.window || params.timeFrom || params.timeTo);
  const customInvalid = Boolean(params.timeFrom && params.timeTo && new Date(params.timeFrom).getTime() > new Date(params.timeTo).getTime());
  const view = params.view;

  const chips: { key: string; label: string; onClear: () => void }[] = [];
  if (params.kind) chips.push({ key: "kind", label: `类型：${KIND_LABEL[params.kind]}`, onClear: () => updateParams({ kind: null, page: null }) });
  if (params.category) chips.push({ key: "category", label: `类别：${params.category}`, onClear: () => updateParams({ category: null, page: null }) });
  if (params.q) chips.push({ key: "q", label: `关键词：“${params.q}”`, onClear: clearSearch });
  if (params.window) chips.push({ key: "window", label: `时间：${windowChipLabel(params)}`, onClear: () => updateParams({ window: null, timeFrom: null, timeTo: null, page: null }) });
  if (params.sort !== "smart") chips.push({ key: "sort", label: `排序：${SORT_OPTIONS.find((option) => option.value === params.sort)?.label ?? params.sort}`, onClear: () => updateParams({ sort: null, page: null }) });

  const resultMeta = (() => {
    if (!data) return "";
    const parts = [hasFilters ? "筛选结果" : "大厅当前", `第 ${data.page} / ${data.totalPages} 页`];
    if (data.activeCount !== undefined) parts.push(`大厅进行中 ${data.activeCount} 件`);
    if (view === "map") parts.push("地图仅展示本页任务");
    return parts.join(" · ");
  })();

  return (
    <div className="space-y-6 md:space-y-8">
      <section className="reveal relative overflow-hidden rounded-[24px] border border-line bg-white px-5 py-6 sm:rounded-[28px] sm:px-6 sm:py-8 md:px-10 md:py-11">
        <div className="hero-dots pointer-events-none absolute -right-14 -top-20 h-[420px] w-[500px]" aria-hidden />
        <div className="relative z-10 max-w-[640px]">
          <div className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-soft text-xs font-bold text-brand">{user.name.slice(0, 1)}</span>
            <p className="text-sm text-muted">{greeting()}，<span className="font-semibold text-ink">{user.name}</span>。今天也来看看，谁需要搭一把手？</p>
          </div>
          <p className="mt-5 flex items-center gap-2 text-[11px] font-semibold tracking-[0.2em] text-brand sm:mt-7"><Sparkles size={13} /> 一件小事，有人接住</p>
          <h1 className="mt-2 font-serif text-[28px] font-bold leading-[1.25] tracking-tight text-ink sm:mt-3 sm:text-[44px] sm:leading-[1.22] md:text-[52px]">
            今天，有什么小事
            <br />
            可以<span className="text-brand">互相搭把手</span>？
          </h1>
          <p className="mt-4 max-w-[500px] text-sm leading-7 text-muted sm:mt-5 md:text-[15px]">
            顺路带一杯热水、约一场慢跑、借一把伞。这里只做无偿的校园代办和结伴同行——普通内容发布后直接公开，命中敏感规则时才会转人工复核。
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-3 sm:mt-7">
            <Link href="/tasks/new" className={buttonClass("primary", "lg")}>举手求助 <ArrowRight size={17} /></Link>
            <Link href="/me/tasks?tab=todo" className={buttonClass("outline", "lg")}><ListTodo size={17} /> 查看我的待办</Link>
          </div>
        </div>

        <div className="pointer-events-none absolute right-5 top-1/2 hidden h-[280px] w-[340px] -translate-y-1/2 xl:block" aria-hidden>
          <div className="absolute right-8 top-0 h-[238px] w-[280px] rotate-[5deg] rounded-[30px] border border-line bg-paper" />
          <div className="absolute right-14 top-6 grid h-[238px] w-[280px] place-items-center rounded-[30px] border border-line bg-white shadow-soft">
            <svg viewBox="0 0 280 238" className="h-full w-full" fill="none" xmlns="http://www.w3.org/2000/svg">
              <circle cx="140" cy="123" r="92" fill="#EAF0FF" />
              <circle cx="140" cy="123" r="112" stroke="#DCE6FF" strokeDasharray="3 8" />
              <path d="M103 149V117c0-5 3-8 7-8s7 3 7 8v-29c0-5 3-8 7-8s7 3 7 8v24-41c0-5 3-8 7-8s7 3 7 8v41-31c0-5 3-8 7-8s7 3 7 8v42-17c0-5 3-8 7-8s7 3 7 8v39c0 27-17 46-42 46h-10c-14 0-23-6-31-18l-18-27c-3-5-2-10 2-13 4-3 9-1 12 4l8 12" fill="#fff" stroke="#1B4DBA" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M94 72l-9-7M201 66l9-7M78 111h-11" stroke="#1B4DBA" strokeWidth="3" strokeLinecap="round" />
              <circle cx="216" cy="186" r="6" fill="#1B4DBA" />
              <circle cx="56" cy="80" r="4" fill="#FFD166" />
            </svg>
          </div>
          <div className="absolute right-0 top-[170px] flex rotate-[-5deg] items-center gap-2 rounded-2xl border border-line bg-white px-4 py-3 text-xs font-semibold text-ink shadow-soft">
            <span className="grid h-7 w-7 place-items-center rounded-full bg-good-soft text-good"><Users size={15} /></span>
            顺路搭把手，刚刚好
          </div>
          <div className="absolute right-[235px] top-[28px] rounded-xl bg-brand px-3.5 py-2 text-xs font-medium text-white shadow-soft">举手 +1</div>
        </div>
      </section>

      <section aria-label="筛选与搜索" className="space-y-3">
        {/* 8 个互助类别：图标 + 文字胶囊，移动端横向滚动 */}
        <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar sm:flex-wrap sm:overflow-visible sm:pb-0" role="group" aria-label="互助类别">
          <button
            type="button"
            onClick={() => { if (params.category) setCategory(""); }}
            aria-pressed={!params.category}
            className={cn(
              "inline-flex min-h-[46px] shrink-0 touch-manipulation items-center gap-2 rounded-2xl border px-3.5 text-[13px] font-semibold transition",
              !params.category ? "border-brand bg-brand text-white shadow-[0_6px_16px_rgba(27,77,186,0.18)]" : "border-line bg-white text-ink hover:border-brand/30 hover:bg-mist",
            )}
          >
            <span className={cn("grid h-7 w-7 place-items-center rounded-xl", !params.category ? "bg-white/15 text-white" : "bg-paper text-brand")}>
              <HallCategoryIcon name="all" className="h-[18px] w-[18px]" />
            </span>
            全部
          </button>
          {TASK_CATEGORIES.map((category) => {
            const active = params.category === category;
            return (
              <button
                key={category}
                type="button"
                onClick={() => setCategory(active ? "" : category)}
                aria-pressed={active}
                className={cn(
                  "inline-flex min-h-[46px] shrink-0 touch-manipulation items-center gap-2 rounded-2xl border px-3.5 text-[13px] font-semibold transition",
                  active ? "border-brand bg-brand text-white shadow-[0_6px_16px_rgba(27,77,186,0.18)]" : "border-line bg-white text-ink hover:border-brand/30 hover:bg-mist",
                )}
              >
                <span className={cn("grid h-7 w-7 place-items-center rounded-xl", active ? "bg-white/15 text-white" : "bg-paper text-brand")}>
                  <HallCategoryIcon name={CATEGORY_ICON_KEYS[category]} className="h-[17px] w-[17px]" />
                </span>
                {category}
              </button>
            );
          })}
        </div>

        <div className="space-y-3 rounded-2xl border border-line bg-white p-3 sm:p-4">
          <div className="relative">
            <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-subtle" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜标题、描述、地点、关键词，如「图书馆」「快递」「慢跑」"
              className="h-[52px] rounded-2xl pl-11 pr-11 text-base sm:text-[15px]"
              aria-label="搜索互助（支持关键词、地名、任务标题与描述）"
              maxLength={50}
            />
            {search ? (
              <button type="button" onClick={clearSearch} className="absolute right-1 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-lg text-subtle hover:bg-paper hover:text-ink" aria-label="清空搜索"><X size={16} /></button>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="grid grid-cols-3 items-center gap-1 rounded-xl border border-line bg-paper/60 p-1" role="group" aria-label="互助类型">
              {KIND_OPTIONS.map((option) => (
                <button
                  key={option.value || "all"}
                  type="button"
                  onClick={() => { if (params.kind !== option.value) setKind(option.value); }}
                  aria-pressed={params.kind === option.value}
                  className={cn(
                    "min-h-10 whitespace-nowrap rounded-lg px-2.5 text-center text-[13px] font-medium transition sm:px-3.5",
                    params.kind === option.value ? "bg-white text-ink shadow-[0_2px_8px_rgba(20,32,51,0.07)]" : "text-muted hover:text-ink",
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>

            <div className="ml-auto flex flex-wrap items-center gap-2">
              <div className="relative">
                <ArrowUpDown size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-subtle" />
                <select
                  value={params.sort}
                  onChange={(e) => setSort(e.target.value)}
                  aria-label="排序方式"
                  className="h-11 appearance-none rounded-xl border border-line bg-white pl-8 pr-8 text-[13px] font-medium text-ink outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/10"
                >
                  {SORT_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
                <ChevronDown size={14} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-subtle" />
              </div>
              <div className="grid grid-cols-2 items-center gap-1 rounded-xl border border-line bg-paper/60 p-1" role="group" aria-label="大厅视图">
                <button
                  type="button"
                  onClick={() => { if (view !== "list") updateParams({ view: null }); }}
                  aria-pressed={view === "list"}
                  className={cn("inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition", view === "list" ? "bg-white text-ink shadow-[0_2px_8px_rgba(20,32,51,0.07)]" : "text-muted hover:text-ink")}
                >
                  <ListIcon size={14} /> 列表
                </button>
                <button
                  type="button"
                  onClick={() => { if (view !== "map") updateParams({ view: "map" }); }}
                  aria-pressed={view === "map"}
                  className={cn("inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition", view === "map" ? "bg-white text-ink shadow-[0_2px_8px_rgba(20,32,51,0.07)]" : "text-muted hover:text-ink")}
                >
                  <MapIcon size={14} /> 地图
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-line/70 pt-3">
            <span className="mr-0.5 inline-flex items-center gap-1.5 text-xs font-semibold text-muted"><CalendarDays size={14} className="text-brand" /> 开始时间</span>
            {TIME_OPTIONS.map((option) => {
              const active = params.window === option.value;
              return (
                <button
                  key={option.value || "any"}
                  type="button"
                  onClick={() => setWindow(option.value)}
                  aria-pressed={active}
                  className={cn(
                    "min-h-9 rounded-full border px-3 text-xs font-medium transition",
                    active ? "border-brand bg-brand-soft text-brand" : "border-line bg-white text-muted hover:border-brand/30 hover:text-ink",
                  )}
                >
                  {option.label}
                </button>
              );
            })}
          </div>

          {params.window === "custom" ? (
            <div className="rounded-xl bg-paper/70 p-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-muted">自定义开始（最早）</span>
                  <Input
                    type="datetime-local"
                    value={params.timeFrom ? toLocalInput(params.timeFrom) : ""}
                    onChange={(e) => setCustomTime("timeFrom", e.target.value)}
                    aria-label="自定义开始时间（最早）"
                    className="h-11 bg-white pl-3 pr-3 text-sm [color-scheme:light]"
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-medium text-muted">自定义结束（最晚）</span>
                  <Input
                    type="datetime-local"
                    value={params.timeTo ? toLocalInput(params.timeTo) : ""}
                    onChange={(e) => setCustomTime("timeTo", e.target.value)}
                    aria-label="自定义结束时间（最晚）"
                    className="h-11 bg-white pl-3 pr-3 text-sm [color-scheme:light]"
                  />
                </label>
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <p className={cn("text-[11px] leading-relaxed", customInvalid ? "font-medium text-warn" : "text-subtle")}>
                  {customInvalid ? "开始时间晚于结束时间，结果可能为空，请调整。" : "按任务开始时间筛选；留空表示该端不限。"}
                </p>
                {params.timeFrom || params.timeTo ? (
                  <button
                    type="button"
                    onClick={() => updateParams({ timeFrom: null, timeTo: null, page: null })}
                    className="inline-flex min-h-9 items-center gap-1 text-[11px] font-medium text-brand hover:underline"
                  >
                    <RotateCcw size={12} /> 清除自定义起止
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}

          {hasFilters ? (
            <div className="flex flex-wrap items-center gap-2 border-t border-line/70 pt-3">
              <span className="text-[11px] font-semibold text-subtle">当前筛选</span>
              {chips.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  onClick={chip.onClear}
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-brand-soft px-2.5 py-1 text-[11px] font-medium text-brand transition hover:bg-[#dfe8ff]"
                  aria-label={`移除筛选：${chip.label}`}
                >
                  {chip.label} <X size={12} />
                </button>
              ))}
              <button type="button" onClick={clearAll} className="ml-auto inline-flex min-h-8 items-center gap-1 rounded-full px-2 text-[11px] font-semibold text-muted hover:text-brand">
                <RotateCcw size={12} /> 重置全部
              </button>
            </div>
          ) : null}
        </div>
      </section>

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_292px]">
        <section ref={listRef} className="min-w-0 scroll-mt-24" aria-label="正在发生的互助">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0">
              <h2 className="flex flex-wrap items-center gap-2.5 text-lg font-bold tracking-tight text-ink">
                正在发生的互助
                {data ? <span className="rounded-full bg-paper px-2.5 py-1 text-xs font-semibold text-muted" aria-live="polite">共 {data.total} 件</span> : null}
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-subtle">
                {loading && !data
                  ? "正在寻找需要举手的小事…"
                  : data
                    ? resultMeta
                    : "每一个“顺手”，都可能帮上一个大忙。"}
              </p>
              {params.sort === "smart" && data ? <p className="mt-1 text-[11px] leading-relaxed text-subtle">推荐只按可解释的规则：同校区、你此前的互助地点与关注类别、开始时间与发布者感谢；每张卡片写明推荐理由，不使用 AI。</p> : null}
            </div>
            {hasFilters ? <button type="button" onClick={clearAll} className="inline-flex min-h-9 items-center text-xs font-medium text-brand hover:underline">重置筛选</button> : null}
          </div>

          {error ? (
            <EmptyState icon={<Compass size={22} />} title="暂时没能加载互助" description={error} action={<Button type="button" onClick={() => { void load(); }}>重新加载</Button>} />
          ) : !data && loading ? (
            view === "map" ? (
              <div className="h-[420px] animate-pulse rounded-2xl border border-line bg-paper/60" />
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {[0, 1, 2, 3].map((i) => <div key={i} className="h-[252px] animate-pulse rounded-2xl border border-line bg-paper/60" />)}
              </div>
            )
          ) : data && data.items.length === 0 ? (
            <EmptyState
              icon={view === "map" ? <MapIcon size={22} /> : <Search size={22} />}
              title={hasFilters ? "没有找到符合条件的互助" : "大厅还很安静"}
              description={
                hasFilters
                  ? "当前页没有可展示的任务。可以换一个关键词、放宽时间范围，或清除部分筛选试试；也可以成为第一个举手求助的人。"
                  : "有需要帮忙的小事，不妨先举手说出来。"
              }
              action={hasFilters ? <Button type="button" variant="outline" onClick={clearAll}>清除筛选</Button> : <Link href="/tasks/new" className={buttonClass()}>发布第一件互助</Link>}
            />
          ) : view === "map" ? (
            <div className={cn("transition-opacity", loading && "opacity-60")} aria-busy={loading}>
              <HallMap tasks={data?.items ?? []} />
            </div>
          ) : (
            <div className={cn("grid gap-4 md:grid-cols-2", loading && "opacity-60 transition-opacity")} aria-busy={loading}>
              {data?.items.map((task, i) => <TaskCard key={task.id} task={task} index={i} recommendation={params.sort === "smart" ? task.recommendReasons : undefined} />)}
            </div>
          )}

          {data && data.items.length > 0 && data.totalPages > 1 ? (
            <nav className="mt-7 flex items-center justify-center gap-2" aria-label="分页">
              <button
                type="button"
                onClick={() => goPage(data.page - 1)}
                disabled={loading || data.page <= 1}
                className="grid h-11 w-11 place-items-center rounded-xl border border-line bg-white text-muted transition hover:border-brand/30 hover:text-brand disabled:opacity-35"
                aria-label="上一页"
              >
                <ChevronLeft size={18} />
              </button>
              <span className="px-3 text-xs font-medium text-muted">第 {data.page} / {data.totalPages} 页</span>
              <button
                type="button"
                onClick={() => goPage(data.page + 1)}
                disabled={loading || data.page >= data.totalPages}
                className="grid h-11 w-11 place-items-center rounded-xl border border-line bg-white text-muted transition hover:border-brand/30 hover:text-brand disabled:opacity-35"
                aria-label="下一页"
              >
                <ChevronRight size={18} />
              </button>
            </nav>
          ) : null}
        </section>

        <aside className="space-y-5 lg:sticky lg:top-24">
          <div className="rounded-2xl border border-line bg-white p-5">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-bold text-ink"><ListTodo size={16} className="text-brand" /> 待我处理</h3>
              <Link href="/me/tasks?tab=todo" className="inline-flex min-h-11 items-center gap-1 px-1 text-xs text-subtle hover:text-brand">全部 <ArrowRight size={12} /></Link>
            </div>
            {todo.length === 0 ? (
              <div className="mt-4 rounded-xl bg-paper px-4 py-5 text-sm text-muted">
                现在没有等你处理的事。<br /><span className="text-xs text-subtle">有人回应时，我们会在这里提醒你。</span>
              </div>
            ) : (
              <div className="mt-3 space-y-2.5">
                {todo.map((item) => (
                  <Link key={`${item.taskId}-${item.action}`} href={`/tasks/${item.taskId}`} className="block rounded-xl border border-line px-3.5 py-3 transition hover:border-brand/30 hover:bg-mist">
                    <div className="flex items-center gap-2">
                      <Badge tone={item.action === "submit" ? "brand" : "warn"}>{item.cta}</Badge>
                      <span className="text-[11px] text-subtle">待处理</span>
                    </div>
                    <p className="mt-2 line-clamp-1 text-[13px] font-semibold text-ink">{item.title}</p>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted">{item.label}</p>
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-line bg-paper/50 p-5">
            <h3 className="text-sm font-bold text-ink">举手，是怎么发生的？</h3>
            <ol className="mt-4 space-y-4">
              {[
                ["01", "说清楚这件小事", "写下时间、地点和具体需要。"],
                ["02", "发布规则检查", "普通内容直接公开；命中敏感规则时才转人工复核。"],
                ["03", "在任务内沟通", "配对成功后，才看得到彼此联系方式。"],
                ["04", "完成后彼此确认", "让每一次善意都有一个落点。"],
              ].map(([num, title, desc]) => (
                <li key={num} className="flex gap-3">
                  <span className="font-serif text-sm font-bold text-brand/70">{num}</span>
                  <div>
                    <p className="text-[13px] font-semibold text-ink">{title}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted">{desc}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <div className="flex items-start gap-3 rounded-2xl bg-brand p-5 text-white">
            <ShieldCheck size={20} className="mt-0.5 shrink-0 text-[#ffd166]" />
            <div>
              <p className="text-sm font-semibold">只做无偿互助</p>
              <p className="mt-1 text-xs leading-relaxed text-white/70">不转账、不代购、不借贷。遇到让你为难的请求，可以拒绝，也可以告诉运营。</p>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
