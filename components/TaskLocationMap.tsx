"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, LoaderCircle, MapPin, Minus, Plus, RotateCcw } from "lucide-react";
import {
  getGeoPublicConfig,
  loadAmap,
  type AmapMapInstance,
  type AmapNamespace,
} from "@/lib/client/amap";
import {
  isValidCoordinate,
  wgs84ToGcj02,
  type GeoPoint,
  type GeoPublicConfig,
} from "@/lib/shared/geo";
import type { TaskKind } from "@/lib/shared/types";

interface TaskLocationMapProps {
  kind: TaskKind;
  fromLabel: string;
  toLabel: string;
  fromLat: number | null;
  fromLng: number | null;
  toLat: number | null;
  toLng: number | null;
}

type MapBoot =
  | { status: "loading" }
  | { status: "amap"; amap: AmapNamespace; config: GeoPublicConfig }
  | { status: "unavailable"; message: string };

function createEndpointElement(letter: "A" | "B", label: string, color: string, textColor: string) {
  const root = document.createElement("div");
  Object.assign(root.style, {
    position: "relative",
    width: "38px",
    height: "38px",
    pointerEvents: "none",
  });
  root.title = `${letter} · ${label}`;

  const badge = document.createElement("div");
  badge.textContent = letter;
  Object.assign(badge.style, {
    display: "grid",
    placeItems: "center",
    width: "38px",
    height: "38px",
    borderRadius: "9999px",
    border: "2.5px solid #ffffff",
    background: color,
    color: textColor,
    fontSize: "14px",
    fontWeight: "800",
    lineHeight: "1",
    boxShadow: "0 5px 16px rgba(20, 32, 51, .28)",
  });

  const caption = document.createElement("div");
  caption.textContent = label;
  Object.assign(caption.style, {
    position: "absolute",
    left: "50%",
    top: "43px",
    transform: "translateX(-50%)",
    maxWidth: "210px",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    padding: "4px 9px",
    borderRadius: "8px",
    border: "1px solid rgba(20, 32, 51, .08)",
    background: "rgba(255, 255, 255, .96)",
    color: "#142033",
    fontSize: "11px",
    fontWeight: "600",
    lineHeight: "1.5",
    boxShadow: "0 3px 12px rgba(20, 32, 51, .14)",
  });

  root.append(badge, caption);
  return root;
}

function TaskAmapCanvas({
  amap,
  config,
  kind,
  fromLabel,
  toLabel,
  fromLat,
  fromLng,
  toLat,
  toLng,
}: TaskLocationMapProps & { amap: AmapNamespace; config: GeoPublicConfig }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<AmapMapInstance | null>(null);
  const overlayRef = useRef<unknown[]>([]);
  const [fatal, setFatal] = useState("");

  const from = useMemo<GeoPoint | null>(() => (
    isValidCoordinate(fromLat, fromLng)
      ? wgs84ToGcj02({ lat: fromLat as number, lng: fromLng as number })
      : null
  ), [fromLat, fromLng]);
  const to = useMemo<GeoPoint | null>(() => (
    isValidCoordinate(toLat, toLng)
      ? wgs84ToGcj02({ lat: toLat as number, lng: toLng as number })
      : null
  ), [toLat, toLng]);
  const first = from ?? to ?? config.defaultCenter;
  const last = to ?? from ?? config.defaultCenter;
  const centerLng = (first.lng + last.lng) / 2;
  const centerLat = (first.lat + last.lat) / 2;

  const fitView = useCallback((map: AmapMapInstance, overlays: unknown[]) => {
    if (!overlays.length) {
      map.setZoomAndCenter(16, [centerLng, centerLat]);
      return;
    }
    map.setFitView(overlays, false, [84, 84, 104, 84], 17);
  }, [centerLat, centerLng]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let map: AmapMapInstance;
    let timer = 0;
    try {
      map = new amap.Map(container, {
        viewMode: "2D",
        zoom: 16,
        center: [centerLng, centerLat],
        mapStyle: "amap://styles/normal",
        resizeEnable: true,
        dragEnable: true,
        zoomEnable: true,
        doubleClickZoom: true,
        scrollWheel: false,
      });
    } catch {
      setFatal("高德地图暂时无法绘制，请刷新页面重试。");
      return;
    }

    mapRef.current = map;
    setFatal("");
    const overlays: unknown[] = [];
    if (from && to) {
      overlays.push(new amap.Polyline({
        path: [[from.lng, from.lat], [to.lng, to.lat]],
        strokeColor: "#1f4fcc",
        strokeWeight: 3,
        strokeOpacity: 0.72,
        strokeStyle: "dashed",
        strokeDasharray: [8, 8],
        lineJoin: "round",
        isOutline: false,
      }));
    }
    if (from) {
      overlays.push(new amap.Marker({
        position: [from.lng, from.lat],
        content: createEndpointElement("A", fromLabel, "#1f4fcc", "#ffffff"),
        anchor: "center",
        title: `A · ${fromLabel}`,
        zIndex: 112,
      }));
    }
    if (to) {
      overlays.push(new amap.Marker({
        position: [to.lng, to.lat],
        content: createEndpointElement("B", toLabel, "#f0b642", "#142033"),
        anchor: "center",
        title: `B · ${toLabel}`,
        zIndex: 111,
      }));
    }
    if (overlays.length) map.add(overlays);
    overlayRef.current = overlays;
    fitView(map, overlays);
    timer = window.setTimeout(() => map.resize?.(), 140);

    return () => {
      window.clearTimeout(timer);
      overlayRef.current = [];
      mapRef.current = null;
      map.destroy();
    };
  }, [amap, centerLat, centerLng, fitView, fromLabel, toLabel, from, to]);

  const zoomBy = (delta: number) => {
    const map = mapRef.current;
    if (!map) return;
    const center = map.getCenter();
    const next = Math.min(19, Math.max(3, map.getZoom() + delta));
    map.setZoomAndCenter(next, [center.getLng(), center.getLat()]);
  };

  const resetView = () => {
    const map = mapRef.current;
    if (map) fitView(map, overlayRef.current);
  };

  if (fatal) {
    return (
      <div role="status" className="mt-4 grid h-[220px] place-items-center rounded-2xl border border-line bg-paper p-5 text-center">
        <div>
          <AlertTriangle size={20} className="mx-auto text-warn" />
          <p className="mt-2 text-sm font-semibold text-ink">高德地图暂时无法显示</p>
          <p className="mt-1 text-xs text-muted">{fatal} 上方的文字地点仍然有效。</p>
        </div>
      </div>
    );
  }

  return (
    <div data-testid="task-location-map" className="mt-4">
      <div className="relative h-[290px] overflow-hidden rounded-2xl border border-[#d9e4ee] bg-[#eef2f6] sm:h-[350px]">
        <div
          ref={containerRef}
          className="h-full w-full"
          aria-label={`高德地图：${fromLabel} 与 ${toLabel} 的真实位置`}
        />
        <div className="pointer-events-none absolute left-3 top-3 z-10 rounded-md bg-white/92 px-2.5 py-1.5 text-[11px] font-medium text-muted shadow-sm backdrop-blur-sm">
          高德地图 · 标准底图 · 真实选点
        </div>
        <div className="absolute right-3 top-3 z-10 flex flex-col overflow-hidden rounded-lg border border-line bg-white/95 shadow-sm backdrop-blur-sm">
          <button type="button" onClick={() => zoomBy(1)} aria-label="放大地图" className="grid h-9 w-9 place-items-center text-muted transition hover:bg-paper hover:text-brand"><Plus size={16} /></button>
          <button type="button" onClick={() => zoomBy(-1)} aria-label="缩小地图" className="grid h-9 w-9 place-items-center border-t border-line text-muted transition hover:bg-paper hover:text-brand"><Minus size={16} /></button>
          <button type="button" onClick={resetView} aria-label="回到起终点位置" className="grid h-9 w-9 place-items-center border-t border-line text-muted transition hover:bg-paper hover:text-brand"><RotateCcw size={14} /></button>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="grid h-4 w-4 place-items-center rounded-full bg-brand text-[9px] font-bold text-white">A</span>
          {kind === "together" ? "集合地点" : "起点 / 取件处"}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="grid h-4 w-4 place-items-center rounded-full bg-accent text-[9px] font-bold text-ink">B</span>
          {kind === "together" ? "目的地 / 活动地" : "送到 / 交接处"}
        </span>
        <span>可拖动地图，用右上角按钮缩放或回到起终点。</span>
      </div>
    </div>
  );
}

/**
 * 任务详情中的真实位置地图：仅在发布者通过检索、地图选点或当前位置采集过坐标时显示。
 * 底图不可用或加载失败时给出明确提示，不再用虚构的示意底图冒充真实位置。
 */
export function TaskLocationMap(props: TaskLocationMapProps) {
  const [boot, setBoot] = useState<MapBoot>({ status: "loading" });

  useEffect(() => {
    let active = true;
    getGeoPublicConfig()
      .then(async (config) => {
        if (!config.mapEnabled) {
          if (active) setBoot({ status: "unavailable", message: "高德地图底图尚未启用。" });
          return;
        }
        try {
          const amap = await loadAmap(config.jsKey, config.securityCode);
          if (active) setBoot({ status: "amap", amap, config });
        } catch {
          if (active) setBoot({ status: "unavailable", message: "高德地图底图加载失败，请检查网络后刷新页面重试。" });
        }
      })
      .catch(() => {
        if (active) setBoot({ status: "unavailable", message: "地图配置读取失败，请刷新页面重试。" });
      });
    return () => { active = false; };
  }, []);

  if (boot.status === "loading") {
    return (
      <div data-testid="task-location-map" className="mt-4 grid h-[220px] place-items-center rounded-2xl border border-line bg-paper text-xs text-muted">
        <span className="inline-flex items-center gap-2"><LoaderCircle size={15} className="animate-spin text-brand" />正在加载高德地图…</span>
      </div>
    );
  }

  if (boot.status === "unavailable") {
    return (
      <div data-testid="task-location-map" role="status" className="mt-4 grid min-h-[180px] place-items-center rounded-2xl border border-line bg-paper p-5 text-center">
        <div className="max-w-md">
          <MapPin size={20} className="mx-auto text-subtle" />
          <p className="mt-2 text-sm font-semibold text-ink">高德地图暂时无法显示</p>
          <p className="mt-1 text-xs leading-relaxed text-muted">{boot.message} 上方的地点名称仍然有效，具体交接请以双方在任务沟通中的约定为准。</p>
        </div>
      </div>
    );
  }

  return <TaskAmapCanvas {...props} amap={boot.amap} config={boot.config} />;
}
