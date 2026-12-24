"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Clock, Info, MapPin, Navigation, Users } from "lucide-react";
import { getGeoPublicConfig, loadAmap, type AmapNamespace } from "@/lib/client/amap";
import { cn } from "@/lib/client/cn";
import { formatDateTime, KIND_LABEL } from "@/lib/client/format";
import { isValidCoordinate, type GeoPublicConfig } from "@/lib/shared/geo";
import type { Task } from "@/lib/shared/types";
import { Badge } from "@/components/ui";
import { togetherPeople } from "@/components/TaskCard";
import { AmapHallMap } from "@/components/AmapHallMap";

/**
 * 校园地图示意（纯 HTML/CSS/SVG，无外部地图 SDK）。
 * 仅把任务自带经纬度线性映射到示意画布供参考，不代表校园真实边界、比例或道路；
 * 没有坐标的任务绝不推测位置，只展示接口返回的起终点名称。
 */
const SCHEMATIC_BOUNDS = { minLat: 30.502, maxLat: 30.522, minLng: 114.41, maxLng: 114.438 };
const ROUTE_COLORS = ["#1b4dba", "#147d64", "#9a610c", "#7c3aed", "#b83b2e", "#0e7490"];

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function hasCoord(lat: number | null | undefined, lng: number | null | undefined): boolean {
  return isValidCoordinate(lat, lng);
}

interface MapPoint {
  x: number;
  y: number;
  clamped: boolean;
}

function project(lat: number, lng: number): MapPoint {
  const rawX = ((lng - SCHEMATIC_BOUNDS.minLng) / (SCHEMATIC_BOUNDS.maxLng - SCHEMATIC_BOUNDS.minLng)) * 100;
  const rawY = ((SCHEMATIC_BOUNDS.maxLat - lat) / (SCHEMATIC_BOUNDS.maxLat - SCHEMATIC_BOUNDS.minLat)) * 100;
  const x = clamp(rawX, 5, 95);
  const y = clamp(rawY, 8, 92);
  return { x, y, clamped: x !== rawX || y !== rawY };
}

function SchematicHallMap({ tasks, notice }: { tasks: Task[]; notice?: string }) {
  const [activeId, setActiveId] = useState<string | null>(null);

  const rows = tasks.map((task, index) => {
    const color = ROUTE_COLORS[index % ROUTE_COLORS.length];
    const fromOk = hasCoord(task.fromLat, task.fromLng);
    const toOk = hasCoord(task.toLat, task.toLng);
    const from = fromOk ? project(task.fromLat as number, task.fromLng as number) : null;
    const to = toOk ? project(task.toLat as number, task.toLng as number) : null;
    // 起终点重合或极近时轻微错开定位点，避免图钉完全重叠；仅在示意画布内做视觉避让。
    if (from && to && Math.hypot(from.x - to.x, from.y - to.y) < 3) {
      from.y = clamp(from.y - 3.5, 8, 92);
      to.y = clamp(to.y + 3.5, 8, 92);
    }
    let path: string | null = null;
    if (from && to) {
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const length = Math.hypot(dx, dy) || 1;
      if (length > 4) {
        const bend = Math.min(6, Math.max(2, length * 0.12));
        const cx = clamp((from.x + to.x) / 2 - (dy / length) * bend, 2, 98);
        const cy = clamp((from.y + to.y) / 2 + (dx / length) * bend, 2, 98);
        path = `M ${from.x.toFixed(2)} ${from.y.toFixed(2)} Q ${cx.toFixed(2)} ${cy.toFixed(2)} ${to.x.toFixed(2)} ${to.y.toFixed(2)}`;
      } else {
        path = `M ${from.x.toFixed(2)} ${from.y.toFixed(2)} L ${to.x.toFixed(2)} ${to.y.toFixed(2)}`;
      }
    }
    return { task, index, color, fromOk, toOk, from, to, path };
  });

  const markers = rows.flatMap((row) => {
    const list: { key: string; task: Task; index: number; color: string; end: "from" | "to"; label: string; point: MapPoint }[] = [];
    if (row.from) list.push({ key: `${row.task.id}-from`, task: row.task, index: row.index, color: row.color, end: "from", label: row.task.locationFrom, point: row.from });
    if (row.to) list.push({ key: `${row.task.id}-to`, task: row.task, index: row.index, color: row.color, end: "to", label: row.task.locationTo, point: row.to });
    return list;
  });
  const anyClamped = markers.some((marker) => marker.point.clamped);

  return (
    <div className="space-y-4" data-testid="hall-map">
      <div className="overflow-hidden rounded-2xl border border-line bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-ink">
            <Navigation size={14} className="text-brand" />
            校园地图示意
            <span className="rounded-full bg-paper px-2 py-0.5 text-[10px] font-medium text-subtle">当前页 {tasks.length} 件任务</span>
          </p>
          <p className="text-[11px] font-semibold text-warn">示意图，非实时导航</p>
        </div>

        <div className="relative m-3 aspect-[4/3] overflow-hidden rounded-xl border border-[#d9e4ee] sm:m-4 sm:aspect-[16/10]">
          {/* 示意底图：纯装饰性色块与道路，不代表真实地图数据 */}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden="true">
            <defs>
              <linearGradient id="hallMapBg" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#f3f8f3" />
                <stop offset="1" stopColor="#e4efe8" />
              </linearGradient>
            </defs>
            <rect width="100" height="100" fill="url(#hallMapBg)" />
            <path d="M-6 60 C 12 52, 24 66, 40 80 S 56 98, 38 108 L -6 108 Z" fill="#d7eadc" />
            <path d="M60 -8 C 74 6, 90 10, 108 4 L 108 32 C 92 36, 74 30, 60 14 Z" fill="#d7eadc" />
            <ellipse cx="84" cy="79" rx="22" ry="14" fill="#dbecdf" />
            <g fill="#e1e8f4" stroke="#d1dcec" strokeWidth="0.3">
              <rect x="10" y="15" width="18" height="12" rx="2.2" />
              <rect x="32" y="9" width="12" height="15" rx="2.2" />
              <rect x="46" y="50" width="18" height="11" rx="2.2" />
              <rect x="15" y="47" width="14" height="10" rx="2.2" />
              <rect x="70" y="40" width="16" height="12" rx="2.2" />
              <rect x="8" y="80" width="18" height="12" rx="2.2" />
              <rect x="57" y="80" width="14" height="10" rx="2.2" />
            </g>
            <g fill="none" stroke="#ffffff" strokeLinecap="round">
              <path d="M-4 36 C 18 34, 34 38, 52 34 S 82 24, 104 28" strokeWidth="7" vectorEffect="non-scaling-stroke" />
              <path d="M40 -4 C 42 18, 36 40, 42 62 S 50 86, 44 104" strokeWidth="5" vectorEffect="non-scaling-stroke" />
              <path d="M64 52 C 76 56, 88 58, 106 62" strokeWidth="3.5" vectorEffect="non-scaling-stroke" />
            </g>
            <g fill="none" stroke="#dfe7ee" strokeWidth="0.42">
              <path d="M-4 36 C 18 34, 34 38, 52 34 S 82 24, 104 28" strokeDasharray="0.9 1.7" />
              <path d="M40 -4 C 42 18, 36 40, 42 62 S 50 86, 44 104" strokeDasharray="0.9 1.7" />
            </g>
            <g fill="#b9d7c3">
              <circle cx="77" cy="72" r="1.7" />
              <circle cx="82" cy="76" r="1.2" />
              <circle cx="88" cy="70" r="1.5" />
              <circle cx="20" cy="73" r="1.3" />
              <circle cx="26" cy="69" r="1" />
              <circle cx="63" cy="20" r="1.3" />
              <circle cx="70" cy="16" r="1" />
            </g>
          </svg>

          {/* 路线：把同一任务的起点与终点用虚线连起来，仅示意相对方位 */}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
            {rows.map((row) =>
              row.path ? (
                <path
                  key={row.task.id}
                  d={row.path}
                  fill="none"
                  stroke={row.color}
                  strokeWidth={activeId === row.task.id ? 2.2 : 1.4}
                  strokeLinecap="round"
                  strokeDasharray="4 5"
                  vectorEffect="non-scaling-stroke"
                  opacity={activeId && activeId !== row.task.id ? 0.25 : 0.7}
                />
              ) : null,
            )}
          </svg>

          {/* 定位点：数字对应下方地点卡片，点击进入任务详情 */}
          {markers.map((marker) => {
            const solid = marker.end === "from";
            const active = activeId === marker.task.id;
            return (
              <Link
                key={marker.key}
                href={`/tasks/${marker.task.id}`}
                aria-label={`第 ${marker.index + 1} 项《${marker.task.title}》${solid ? "起点" : "终点"}：${marker.label}（示意图，点击查看详情）`}
                title={`${marker.task.title} · ${solid ? "起点" : "终点"}：${marker.label}`}
                onMouseEnter={() => setActiveId(marker.task.id)}
                onMouseLeave={() => setActiveId((current) => (current === marker.task.id ? null : current))}
                onFocus={() => setActiveId(marker.task.id)}
                onBlur={() => setActiveId((current) => (current === marker.task.id ? null : current))}
                className={cn(
                  "absolute z-10 grid h-7 w-7 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 text-[11px] font-bold shadow-[0_2px_8px_rgba(20,32,51,0.28)] outline-none transition-transform hover:scale-110 focus-visible:ring-2 focus-visible:ring-brand/40",
                  active && "z-20 scale-110",
                )}
                style={{
                  left: `${marker.point.x}%`,
                  top: `${marker.point.y}%`,
                  backgroundColor: solid ? marker.color : "#ffffff",
                  borderColor: marker.color,
                  color: solid ? "#ffffff" : marker.color,
                }}
              >
                {marker.index + 1}
              </Link>
            );
          })}

          {markers.length === 0 ? (
            <div className="absolute inset-0 grid place-items-center p-5 text-center">
              <div className="max-w-[280px] rounded-2xl border border-line bg-white/92 px-4 py-3 shadow-sm backdrop-blur-sm">
                <MapPin size={18} className="mx-auto text-subtle" />
                <p className="mt-1.5 text-xs font-semibold text-ink">当前页任务暂无可映射的坐标</p>
                <p className="mt-1 text-[11px] leading-relaxed text-muted">没有坐标时不推测位置，请查看下方按任务列出的起终点名称（示意）。</p>
              </div>
            </div>
          ) : null}

          <div className="pointer-events-none absolute bottom-2 left-2 rounded-md bg-white/85 px-2 py-1 text-[10px] font-medium text-muted shadow-sm backdrop-blur-sm">
            示意底图 · 非真实比例、边界与道路
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 pb-3 text-[11px] text-muted">
          <span className="inline-flex items-center gap-1.5"><span className="h-3.5 w-3.5 rounded-full bg-brand" />实心点：起点</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-3.5 w-3.5 rounded-full border-2 border-brand bg-white" />空心点：终点</span>
          <span>数字对应下方任务序号；仅展示当前页筛选结果。</span>
        </div>
      </div>

      <div className="space-y-3" aria-label="当前页任务地点列表">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-ink">当前页任务地点对照</p>
          <span className="text-[11px] text-subtle">点击卡片查看任务详情</span>
        </div>

        {tasks.length > 0 ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
            {rows.map(({ task, index, color, fromOk, toOk }) => (
              <Link
                key={task.id}
                href={`/tasks/${task.id}`}
                onMouseEnter={() => setActiveId(task.id)}
                onMouseLeave={() => setActiveId((current) => (current === task.id ? null : current))}
                onFocus={() => setActiveId(task.id)}
                onBlur={() => setActiveId((current) => (current === task.id ? null : current))}
                className={cn(
                  "group block rounded-2xl border bg-white p-4 transition-all outline-none focus-visible:ring-2 focus-visible:ring-brand/40",
                  activeId === task.id ? "border-brand/40 shadow-soft" : "border-line hover:border-brand/30 hover:shadow-soft",
                )}
              >
                <div className="flex items-center gap-2">
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-bold text-white" style={{ backgroundColor: color }}>{index + 1}</span>
                  <Badge tone={task.kind === "together" ? "good" : "brand"} className="px-2 py-0.5 text-[11px]">{KIND_LABEL[task.kind]}</Badge>
                  <span className="truncate text-[11px] font-medium text-subtle">{task.category}</span>
                  <ArrowRight size={14} className="ml-auto shrink-0 text-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-brand" />
                </div>
                <p className="mt-2.5 line-clamp-1 text-sm font-semibold text-ink group-hover:text-brand">{task.title}</p>

                <div className="mt-3 space-y-2 text-xs">
                  <div className="flex items-start gap-2">
                    <span className="mt-px inline-flex shrink-0 items-center gap-1 font-semibold" style={{ color }}>
                      <MapPin size={13} />起点
                    </span>
                    <span className="min-w-0 break-words font-medium leading-5 text-ink">{task.locationFrom}</span>
                    {!fromOk ? <span className="ml-auto shrink-0 rounded-full bg-paper px-1.5 py-0.5 text-[10px] text-subtle">仅名称 · 无坐标</span> : null}
                  </div>
                  <div className="flex items-start gap-2">
                    <span className="mt-px inline-flex shrink-0 items-center gap-1 font-semibold text-muted">
                      <Navigation size={12} />终点
                    </span>
                    <span className="min-w-0 break-words leading-5 text-muted">{task.locationTo}</span>
                    {!toOk ? <span className="ml-auto shrink-0 rounded-full bg-paper px-1.5 py-0.5 text-[10px] text-subtle">仅名称 · 无坐标</span> : null}
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line/70 pt-2.5 text-[11px] text-muted">
                  <span className="inline-flex items-center gap-1"><Clock size={12} />{formatDateTime(task.startAt)} 开始</span>
                  <span className="inline-flex items-center gap-1">
                    <Users size={12} />
                    {task.kind === "together"
                      ? `已有 ${togetherPeople(task).total}/${togetherPeople(task).capacity} 人（含发起人）`
                      : `${task.filledCount}/${task.capacity} 位帮手`}
                  </span>
                </div>
                {!fromOk && !toOk ? (
                  <p className="mt-2 text-[11px] leading-relaxed text-warn">未提供坐标，未在示意图上定位，仅展示起终点名称（示意）。</p>
                ) : !fromOk || !toOk ? (
                  <p className="mt-2 text-[11px] leading-relaxed text-warn">缺少{!fromOk ? "起点" : "终点"}坐标，该端点仅展示名称（示意）。</p>
                ) : null}
              </Link>
            ))}
          </div>
        ) : null}

        {anyClamped ? (
          <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-subtle">
            <Info size={13} className="mt-0.5 shrink-0" />
            部分点位超出当前示意范围，已固定显示在画布边缘；请以地点名称为准。
          </p>
        ) : null}
        <p className="flex items-start gap-1.5 rounded-xl bg-paper px-3 py-2.5 text-[11px] leading-relaxed text-muted">
          <Info size={13} className="mt-0.5 shrink-0 text-brand" />
          {notice ?? "坐标为示意映射，未接入地图服务，不能用于导航或判断实际距离；没有坐标的任务不推测位置。"}
        </p>
      </div>
    </div>
  );
}

type MapBoot =
  | { status: "loading" }
  | { status: "amap"; amap: AmapNamespace; config: GeoPublicConfig }
  | { status: "schematic"; notice: string };

/**
 * 有高德 JS Key 时加载真实底图；未配置、脚本加载失败或域名未放行时自动回退到示意底图，
 * 不管哪种情况都不阻断任务浏览与后续发布。
 */
export function HallMap({ tasks }: { tasks: Task[] }) {
  const [boot, setBoot] = useState<MapBoot>({ status: "loading" });

  useEffect(() => {
    let active = true;
    getGeoPublicConfig()
      .then(async (config) => {
        if (!config.mapEnabled) {
          if (active) setBoot({ status: "schematic", notice: "尚未配置高德地图 JS Key，当前显示示意底图；仍可正常浏览与发布。配置方法见 README 或《高德地图接入指南》。" });
          return;
        }
        try {
          const amap = await loadAmap(config.jsKey, config.securityCode);
          if (active) setBoot({ status: "amap", amap, config });
        } catch (error) {
          const message = error instanceof Error ? error.message : "高德地图加载失败";
          if (active) setBoot({ status: "schematic", notice: `${message} 已自动切换示意底图，不影响任务浏览。` });
        }
      })
      .catch(() => {
        if (active) setBoot({ status: "schematic", notice: "高德地图配置读取失败，已切换示意底图；不影响任务浏览。" });
      });
    return () => { active = false; };
  }, []);

  if (boot.status === "loading") {
    return (
      <div data-testid="hall-map" className="grid h-[420px] place-items-center rounded-2xl border border-line bg-white text-xs text-muted">
        正在加载地图…
      </div>
    );
  }
  if (boot.status === "amap") return <AmapHallMap tasks={tasks} amap={boot.amap} config={boot.config} />;
  return <SchematicHallMap tasks={tasks} notice={boot.notice} />;
}
