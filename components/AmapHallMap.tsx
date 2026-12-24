"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Clock, Info, LocateFixed, MapPin, Minus, Navigation, Plus, Users } from "lucide-react";
import type { AmapMapInstance, AmapNamespace } from "@/lib/client/amap";
import { cn } from "@/lib/client/cn";
import { formatDateTime, KIND_LABEL } from "@/lib/client/format";
import { isValidCoordinate, wgs84ToGcj02, type GeoPublicConfig, type GeoPoint } from "@/lib/shared/geo";
import type { Task } from "@/lib/shared/types";
import { Badge } from "@/components/ui";
import { togetherPeople } from "@/components/TaskCard";

const ROUTE_COLORS = ["#1b4dba", "#147d64", "#9a610c", "#7c3aed", "#b83b2e", "#0e7490"];

function taskPoints(task: Task): { from: GeoPoint | null; to: GeoPoint | null } {
  return {
    from: isValidCoordinate(task.fromLat, task.fromLng) ? wgs84ToGcj02({ lat: task.fromLat as number, lng: task.fromLng as number }) : null,
    to: isValidCoordinate(task.toLat, task.toLng) ? wgs84ToGcj02({ lat: task.toLat as number, lng: task.toLng as number }) : null,
  };
}

function createMarkerButton(label: string, index: number, color: string, solid: boolean): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = String(index + 1);
  button.title = label;
  button.setAttribute("aria-label", `${label}，点击查看详情`);
  Object.assign(button.style, {
    display: "grid",
    placeItems: "center",
    width: "30px",
    height: "30px",
    padding: "0",
    borderRadius: "9999px",
    border: `2px solid ${color}`,
    background: solid ? color : "#ffffff",
    color: solid ? "#ffffff" : color,
    fontSize: "12px",
    fontWeight: "800",
    lineHeight: "1",
    boxShadow: "0 3px 10px rgba(20, 32, 51, .28)",
    cursor: "pointer",
  });
  return button;
}

export function AmapHallMap({ tasks, amap, config }: { tasks: Task[]; amap: AmapNamespace; config: GeoPublicConfig }) {
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<AmapMapInstance | null>(null);
  const overlayRef = useRef<unknown[]>([]);
  const [mapReady, setMapReady] = useState(false);

  const locatedCount = tasks.filter((task) => {
    const { from, to } = taskPoints(task);
    return Boolean(from || to);
  }).length;

  const fitToTasks = useCallback((map: AmapMapInstance, overlays: unknown[]) => {
    if (overlays.length === 0) {
      map.setZoomAndCenter(14, [config.defaultCenter.lng, config.defaultCenter.lat]);
      return;
    }
    map.setFitView(overlays, false, [64, 64, 64, 64], 17);
  }, [config.defaultCenter.lat, config.defaultCenter.lng]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const map = new amap.Map(container, {
      viewMode: "2D",
      zoom: 14,
      center: [config.defaultCenter.lng, config.defaultCenter.lat],
      // 高德标准底图：道路、建筑与地名对比度更清晰，避免“示意/模糊”的观感。
      mapStyle: "amap://styles/normal",
      resizeEnable: true,
      dragEnable: true,
      zoomEnable: true,
      doubleClickZoom: true,
      scrollWheel: true,
    });
    mapRef.current = map;
    setMapReady(true);
    const timer = window.setTimeout(() => map.resize?.(), 120);
    return () => {
      window.clearTimeout(timer);
      map.destroy();
      mapRef.current = null;
      overlayRef.current = [];
      setMapReady(false);
    };
  }, [amap, config.defaultCenter.lat, config.defaultCenter.lng]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const overlays: unknown[] = [];
    const points: GeoPoint[] = [];

    tasks.forEach((task, index) => {
      const color = ROUTE_COLORS[index % ROUTE_COLORS.length];
      const { from, to } = taskPoints(task);
      if (from && to) {
        overlays.push(new amap.Polyline({
          path: [[from.lng, from.lat], [to.lng, to.lat]],
          strokeColor: color,
          strokeWeight: 2.5,
          strokeOpacity: 0.72,
          strokeStyle: "dashed",
          strokeDasharray: [8, 9],
          lineJoin: "round",
          isOutline: false,
        }));
      }
      for (const [end, point] of [["起点", from], ["终点", to]] as const) {
        if (!point) continue;
        points.push(point);
        const text = `第 ${index + 1} 项《${task.title}》${end}：${end === "起点" ? task.locationFrom : task.locationTo}`;
        const button = createMarkerButton(text, index, color, end === "起点");
        button.addEventListener("click", (event) => {
          event.stopPropagation();
          router.push(`/tasks/${task.id}`);
        });
        overlays.push(new amap.Marker({
          position: [point.lng, point.lat],
          content: button,
          anchor: "center",
          title: text,
          zIndex: end === "起点" ? 112 : 111,
        }));
      }
    });

    if (overlays.length) map.add(overlays);
    overlayRef.current = overlays;
    fitToTasks(map, overlays);
    return () => {
      if (overlayRef.current.length) map.remove(overlayRef.current);
      overlayRef.current = [];
    };
  }, [amap, fitToTasks, mapReady, router, tasks]);

  const zoomBy = (delta: number) => {
    const map = mapRef.current;
    if (!map) return;
    const center = map.getCenter();
    const next = Math.min(19, Math.max(3, map.getZoom() + delta));
    map.setZoomAndCenter(next, [center.getLng(), center.getLat()]);
  };

  const resetView = () => {
    const map = mapRef.current;
    if (map) fitToTasks(map, overlayRef.current);
  };

  return (
    <div className="space-y-4" data-testid="hall-map">
      <div className="overflow-hidden rounded-2xl border border-line bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-ink">
            <Navigation size={14} className="text-brand" />
            高德地图
            <span className="rounded-full bg-paper px-2 py-0.5 text-[10px] font-medium text-subtle">{locatedCount} 件已定位 / 当前页 {tasks.length} 件</span>
          </p>
          <p className="text-[11px] font-semibold text-good">真实底图 · GCJ02 坐标显示</p>
        </div>

        <div className="relative m-3 h-[380px] overflow-hidden rounded-xl border border-[#d9e4ee] bg-[#eef2f6] sm:m-4 sm:h-[480px]">
          <div ref={containerRef} className="h-full w-full" aria-label="高德地图：当前页任务已经定位的起点与终点" />
          <div className="pointer-events-none absolute left-2 top-2 z-10 rounded-md bg-white/90 px-2 py-1 text-[10px] font-medium text-muted shadow-sm backdrop-blur-sm">
            高德地图 · 仅显示真实选点 · 点击数字查看任务
          </div>
          <div className="absolute right-2 top-2 z-10 flex flex-col overflow-hidden rounded-lg border border-line bg-white/95 shadow-sm backdrop-blur-sm">
            <button type="button" onClick={() => zoomBy(1)} aria-label="放大地图" className="grid h-9 w-9 place-items-center text-muted transition hover:bg-paper hover:text-brand"><Plus size={16} /></button>
            <button type="button" onClick={() => zoomBy(-1)} aria-label="缩小地图" className="grid h-9 w-9 place-items-center border-t border-line text-muted transition hover:bg-paper hover:text-brand"><Minus size={16} /></button>
            <button type="button" onClick={resetView} aria-label="回到任务分布范围" className="grid h-9 w-9 place-items-center border-t border-line text-muted transition hover:bg-paper hover:text-brand"><LocateFixed size={15} /></button>
          </div>
          {locatedCount === 0 ? (
            <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center p-5 text-center">
              <div className="max-w-[300px] rounded-2xl border border-line bg-white/94 px-4 py-3 shadow-sm backdrop-blur-sm">
                <MapPin size={18} className="mx-auto text-subtle" />
                <p className="mt-1.5 text-xs font-semibold text-ink">当前页任务暂无可显示的点位</p>
                <p className="mt-1 text-[11px] leading-relaxed text-muted">地图仍可自由拖动；没有坐标的任务不推测位置，请看下方地点名称。</p>
              </div>
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 pb-3 text-[11px] text-muted">
          <span className="inline-flex items-center gap-1.5"><span className="h-3.5 w-3.5 rounded-full bg-brand" />实心点：起点</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-3.5 w-3.5 rounded-full border-2 border-brand bg-white" />空心点：终点</span>
          <span>数字对应下方任务序号；仅展示当前页筛选结果，未提供坐标的端点不参与定位。</span>
        </div>
      </div>

      <div className="space-y-3" aria-label="当前页任务地点列表">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-ink">当前页任务地点对照</p>
          <span className="text-[11px] text-subtle">点击卡片查看任务详情</span>
        </div>
        {tasks.length > 0 ? (
          <div className="grid gap-3">
            {tasks.map((task, index) => {
              const { from, to } = taskPoints(task);
              const fromOk = Boolean(from);
              const toOk = Boolean(to);
              const color = ROUTE_COLORS[index % ROUTE_COLORS.length];
              return (
                <Link key={task.id} href={`/tasks/${task.id}`} className="group block rounded-2xl border border-line bg-white p-4 transition-all outline-none hover:border-brand/30 hover:shadow-soft focus-visible:ring-2 focus-visible:ring-brand/40">
                  <div className="flex items-center gap-2">
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-bold text-white" style={{ backgroundColor: color }}>{index + 1}</span>
                    <Badge tone={task.kind === "together" ? "good" : "brand"} className="px-2 py-0.5 text-[11px]">{KIND_LABEL[task.kind]}</Badge>
                    <span className="truncate text-[11px] font-medium text-subtle">{task.category}</span>
                    <ArrowRight size={14} className="ml-auto shrink-0 text-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-brand" />
                  </div>
                  <p className="mt-2.5 line-clamp-1 text-sm font-semibold text-ink group-hover:text-brand">{task.title}</p>
                  <div className="mt-3 space-y-2 text-xs">
                    <div className="flex items-start gap-2">
                      <span className="mt-px inline-flex shrink-0 items-center gap-1 font-semibold" style={{ color }}><MapPin size={13} />起点</span>
                      <span className="min-w-0 break-words font-medium leading-5 text-ink">{task.locationFrom}</span>
                      {!fromOk ? <span className="ml-auto shrink-0 rounded-full bg-paper px-1.5 py-0.5 text-[10px] text-subtle">仅名称 · 无坐标</span> : null}
                    </div>
                    <div className="flex items-start gap-2">
                      <span className="mt-px inline-flex shrink-0 items-center gap-1 font-semibold text-muted"><Navigation size={12} />终点</span>
                      <span className="min-w-0 break-words leading-5 text-muted">{task.locationTo}</span>
                      {!toOk ? <span className="ml-auto shrink-0 rounded-full bg-paper px-1.5 py-0.5 text-[10px] text-subtle">仅名称 · 无坐标</span> : null}
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line/70 pt-2.5 text-[11px] text-muted">
                    <span className="inline-flex items-center gap-1"><Clock size={11} />{formatDateTime(task.startAt)} 开始</span>
                    <span className="inline-flex items-center gap-1">
                      <Users size={11} />
                      {task.kind === "together"
                        ? `已有 ${togetherPeople(task).total}/${togetherPeople(task).capacity} 人（含发起人）`
                        : `${task.filledCount}/${task.capacity} 位帮手`}
                    </span>
                  </div>
                  {!fromOk || !toOk ? (
                    <p className="mt-2 text-[11px] leading-relaxed text-warn">
                      {!fromOk && !toOk ? "未提供坐标，未在地图上定位，仅展示起终点名称。" : `缺少${!fromOk ? "起点" : "终点"}坐标，该端点仅展示名称。`}
                    </p>
                  ) : null}
                </Link>
              );
            })}
          </div>
        ) : null}
        <p className="flex items-start gap-1.5 rounded-xl bg-paper px-3 py-2.5 text-[11px] leading-relaxed text-muted">
          <Info size={13} className="mt-0.5 shrink-0 text-brand" />
          地图仅展示已定位的任务起终点，不用于导航或判断实际距离；数据库保存 WGS84，展示时转换为高德 GCJ02 坐标。未提供坐标的任务不推测位置。
        </p>
      </div>
    </div>
  );
}
