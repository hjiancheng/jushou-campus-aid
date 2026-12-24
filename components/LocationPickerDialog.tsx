"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  Check, ChevronRight, CircleAlert, Info, LoaderCircle, LocateFixed, MapPin, Navigation, Search, X,
} from "lucide-react";
import { api, ApiError, apiUrl } from "@/lib/client/api";
import { getGeoPublicConfig, loadAmap, type AmapMapInstance, type AmapMarkerInstance, type AmapNamespace } from "@/lib/client/amap";
import { cn } from "@/lib/client/cn";
import {
  CAMPUS_PRESET_GROUPS, type CampusId, type CampusPreset,
} from "@/lib/shared/campus-presets";
import {
  gcj02ToWgs84, isValidCoordinate, roundGeo, wgs84ToGcj02,
  type GeoPoint, type GeoPublicConfig, type GeoReverseResponse, type GeoSearchItem, type GeoSearchResponse,
} from "@/lib/shared/geo";
import type { TaskKind } from "@/lib/shared/types";

export interface PickedLocation {
  /** 已转换为 WGS84，可直接写入任务表单；名称与地址来自高德或用户修改。 */
  name: string;
  address: string;
  lat: number;
  lng: number;
}

type PickedPoint = {
  name: string;
  address: string;
  /** 高德 GCJ02。 */
  lat: number;
  lng: number;
  source: "search" | "map" | "initial" | "preset";
};

interface LocationPickerDialogProps {
  target: "from" | "to";
  kind: TaskKind;
  initialText: string;
  initialPoint: GeoPoint | null;
  onClose: () => void;
  onConfirm: (location: PickedLocation) => void;
}

const SOURCE_LABELS: Record<PickedPoint["source"], string> = {
  search: "来自搜索结果",
  map: "来自地图点击",
  initial: "来自表单现有位置",
  preset: "来自校园预设地点",
};

/** 把 WGS84 的表单初值转换为高德地图用的 GCJ02 位置。 */
function toPickedInitial(text: string, point: GeoPoint | null): PickedPoint | null {
  if (!point || !isValidCoordinate(point.lat, point.lng)) return null;
  const gcj = roundGeo(wgs84ToGcj02(point), 6);
  return { name: text.trim(), address: "", lat: gcj.lat, lng: gcj.lng, source: "initial" };
}

export function LocationPickerDialog({ target, kind, initialText, initialPoint, onClose, onConfirm }: LocationPickerDialogProps) {
  const from = target === "from";
  const targetLabel = kind === "together"
    ? (from ? "集合地点（起点）" : "活动地点（终点）")
    : (from ? "起点 / 取件处" : "终点 / 送达处");

  const [config, setConfig] = useState<GeoPublicConfig | null>(null);
  const [configError, setConfigError] = useState("");
  const [mapStatus, setMapStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [mapError, setMapError] = useState("");
  const [query, setQuery] = useState(initialText.trim());
  const [results, setResults] = useState<GeoSearchItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchConfigured, setSearchConfigured] = useState(true);
  const [searchMessage, setSearchMessage] = useState("");
  const [searched, setSearched] = useState(false);
  const [selected, setSelected] = useState<PickedPoint | null>(() => toPickedInitial(initialText, initialPoint));
  const [reverseLoading, setReverseLoading] = useState(false);
  const [reverseMessage, setReverseMessage] = useState("");
  const [confirmError, setConfirmError] = useState("");
  const [geoStatus, setGeoStatus] = useState<"idle" | "locating" | "located" | "error">("idle");
  const [geoMessage, setGeoMessage] = useState("");
  const [activeCampus, setActiveCampus] = useState<CampusId>("huadu");

  const onCloseRef = useRef(onClose);
  const initialPointRef = useRef(initialPoint);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<AmapMapInstance | null>(null);
  const amapRef = useRef<AmapNamespace | null>(null);
  const markerRef = useRef<AmapMarkerInstance | null>(null);
  const reverseSeqRef = useRef(0);
  const searchSeqRef = useRef(0);
  const geoSeqRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      reverseSeqRef.current += 1;
      searchSeqRef.current += 1;
      geoSeqRef.current += 1;
    };
  }, []);

  /** 把地图视野移到浏览器授权后的当前位置附近；不会自动把当前位置当选中地点。 */
  const locateNearby = useCallback(() => {
    if (!mapRef.current) return;
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGeoStatus("error");
      setGeoMessage("当前浏览器不支持定位，请直接搜索地点或点击地图选点。");
      return;
    }
    const seq = ++geoSeqRef.current;
    setGeoStatus("locating");
    setGeoMessage("正在获取你的当前位置，仅用于把地图视野移到附近…");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (!mountedRef.current || seq !== geoSeqRef.current) return;
        const point = wgs84ToGcj02({ lat: position.coords.latitude, lng: position.coords.longitude });
        if (!isValidCoordinate(point.lat, point.lng)) {
          setGeoStatus("error");
          setGeoMessage("当前位置坐标无效，请搜索地点或点击地图选点。");
          return;
        }
        mapRef.current?.setZoomAndCenter(17, [point.lng, point.lat]);
        setGeoStatus("located");
        setGeoMessage("已定位到你的当前位置附近；地图只移动视野，点击具体建筑物才算选中地点。");
      },
      (error) => {
        if (!mountedRef.current || seq !== geoSeqRef.current) return;
        setGeoStatus("error");
        setGeoMessage(error.code === 1
          ? "未获得定位权限，已保留默认视野；你可以搜索地点、点击地图，或授权后点右上角重新定位。"
          : "暂时无法获取当前位置，已保留当前视野；你可以搜索地点、点击地图，或稍后重试定位。");
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 120000 },
    );
  }, []);

  // 打开即锁定页面滚动；Esc 关闭；聚焦搜索框。
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCloseRef.current();
    };
    document.addEventListener("keydown", onKey);
    const timer = window.setTimeout(() => searchInputRef.current?.focus(), 60);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", onKey);
      window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    let active = true;
    getGeoPublicConfig().then((next) => {
      if (active) setConfig(next);
    }).catch((error) => {
      if (active) setConfigError(error instanceof ApiError ? error.message : "读取地图配置失败，你仍可填写文字地点后关闭本窗口。");
    });
    return () => { active = false; };
  }, []);

  // 初始化真实高德地图。只有拿到 JS Key 才加载脚本；失败会自动降级为可搜索/不可搜的提示，不阻塞填写。
  useEffect(() => {
    if (!config?.mapEnabled) return;
    let cancelled = false;
    let createdMap: AmapMapInstance | null = null;
    setMapStatus("loading");
    setMapError("");
    loadAmap(config.jsKey, config.securityCode)
      .then((amap) => {
        if (cancelled || !mapContainerRef.current) return;
        const startPoint = initialPointRef.current;
        const initialGcj = startPoint && isValidCoordinate(startPoint.lat, startPoint.lng)
          ? wgs84ToGcj02(startPoint)
          : null;
        const center: [number, number] = initialGcj ? [initialGcj.lng, initialGcj.lat] : [config.defaultCenter.lng, config.defaultCenter.lat];
        const map = new amap.Map(mapContainerRef.current, {
          viewMode: "2D",
          zoom: 16,
          center,
          // 使用高德标准底图，道路、建筑与地名更清楚；不再用低对比的极简样式。
          mapStyle: "amap://styles/normal",
          resizeEnable: true,
          dragEnable: true,
          zoomEnable: true,
          doubleClickZoom: true,
          scrollWheel: true,
        });
        createdMap = map;
        mapRef.current = map;
        amapRef.current = amap;
        if (!cancelled) setMapStatus("ready");
        map.on?.("click", (event) => {
          if (cancelled || !event.lnglat) return;
          const lng = Number(event.lnglat.getLng().toFixed(6));
          const lat = Number(event.lnglat.getLat().toFixed(6));
          if (!isValidCoordinate(lat, lng)) return;
          reverseSeqRef.current += 1;
          geoSeqRef.current += 1;
          const seq = reverseSeqRef.current;
          setConfirmError("");
          setGeoStatus("idle");
          setGeoMessage("");
          setSelected({ name: "", address: "", lat, lng, source: "map" });
          setReverseMessage("");
          setReverseLoading(true);
          const path = apiUrl("/api/geo/reverse", { lng, lat });
          api<GeoReverseResponse>(path).then((data) => {
            if (cancelled || seq !== reverseSeqRef.current) return;
            if (!data.configured) {
              setReverseMessage(data.message || "尚未配置地址解析服务，请手动补充地点名称。");
              return;
            }
            if (data.result) {
              const resolvedName = data.result.name || data.result.address || data.result.district;
              setSelected((prev) => prev && prev.source === "map" && prev.lat === lat && prev.lng === lng
                ? { ...prev, name: resolvedName, address: data.result?.address || "" }
                : prev);
              setReverseMessage("已根据地图点位解析地址，你可以继续修改名称后确认。");
            } else {
              setReverseMessage("这个点位暂未解析出地址，请手动填写地点名称后确认。");
            }
          }).catch((error) => {
            if (cancelled || seq !== reverseSeqRef.current) return;
            setReverseMessage(error instanceof ApiError ? `${error.message}；仍可手动填写地点名称。` : "地址解析失败，请手动填写地点名称。");
          }).finally(() => {
            if (!cancelled && seq === reverseSeqRef.current) setReverseLoading(false);
          });
        });
        const timer = window.setTimeout(() => {
          if (!cancelled) createdMap?.resize?.();
        }, 150);
        if (!initialGcj) {
          window.setTimeout(() => {
            if (!cancelled) locateNearby();
          }, 220);
        }
        return timer;
      })
      .catch((error) => {
        if (cancelled) return;
        setMapStatus("error");
        setMapError(error instanceof Error ? error.message : "高德地图加载失败");
      });
    return () => {
      cancelled = true;
      if (createdMap) createdMap.destroy();
      mapRef.current = null;
      amapRef.current = null;
      markerRef.current = null;
    };
  }, [config, locateNearby]);

  // 选中的点发生变化时，同步地图标记并把视野移到位置附近。
  useEffect(() => {
    const map = mapRef.current;
    const amap = amapRef.current;
    if (!map || !amap || !selected || mapStatus !== "ready") return;
    const markerEl = document.createElement("div");
    markerEl.textContent = "选中的位置";
    markerEl.style.cssText = "display:inline-flex;align-items:center;gap:6px;padding:7px 11px;border-radius:999px;background:#1b4dba;color:#fff;font-size:12px;font-weight:700;white-space:nowrap;box-shadow:0 6px 18px rgba(27,77,186,.34);";
    const dot = document.createElement("span");
    dot.style.cssText = "width:7px;height:7px;border-radius:999px;background:#f4c768;display:inline-block;";
    markerEl.prepend(dot);
    const marker = new amap.Marker({
      position: [selected.lng, selected.lat],
      content: markerEl,
      anchor: "bottom-center",
      zIndex: 130,
    });
    markerRef.current = marker;
    map.add([marker]);
    map.setZoomAndCenter(Math.max(map.getZoom(), 16), [selected.lng, selected.lat]);
    return () => {
      if (mapRef.current) mapRef.current.remove([marker]);
      if (markerRef.current === marker) markerRef.current = null;
    };
  }, [selected, mapStatus]);

  const runSearch = useCallback(async (raw: string) => {
    const keyword = raw.trim();
    if (!keyword) {
      setSearchMessage("先输入地点关键词，例如“超市”或“打印店”；常用地点可直接点选上方预设。");
      return;
    }
    const seq = ++searchSeqRef.current;
    setSearching(true);
    setSearched(true);
    setSearchMessage("");
    try {
      const path = apiUrl("/api/geo/search", { q: keyword, city: config?.city });
      const data = await api<GeoSearchResponse>(path);
      if (!mountedRef.current || seq !== searchSeqRef.current) return;
      setSearchConfigured(data.configured);
      setResults(data.items);
      if (!data.configured) setSearchMessage(data.message || "尚未配置高德 Web 服务 Key，无法在线搜索地点。");
      else if (data.items.length === 0) setSearchMessage("没有找到匹配的地点，可以换个关键词、点选上方校园常用地点，或直接在地图上点击选点。");
    } catch (error) {
      if (!mountedRef.current || seq !== searchSeqRef.current) return;
      setResults([]);
      setSearchMessage(error instanceof ApiError ? error.message : "地点搜索暂时失败，请稍后再试。");
    } finally {
      if (mountedRef.current && seq === searchSeqRef.current) setSearching(false);
    }
  }, [config?.city]);

  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    void runSearch(query);
  };

  const chooseSearchItem = (item: GeoSearchItem) => {
    reverseSeqRef.current += 1;
    geoSeqRef.current += 1;
    setReverseLoading(false);
    setReverseMessage("已选择搜索结果，可直接确认，也可以继续修改地点名称。");
    setConfirmError("");
    setGeoStatus("idle");
    setGeoMessage("");
    setSelected({ lng: item.lng, lat: item.lat, name: item.name, address: item.address, source: "search" });
  };

  const choosePreset = (place: CampusPreset) => {
    // 点选预设后，尚未返回的搜索与逆地理请求不再覆盖当前选择。
    searchSeqRef.current += 1;
    reverseSeqRef.current += 1;
    geoSeqRef.current += 1;
    setSearching(false);
    setSearched(false);
    setResults([]);
    setSearchMessage("");
    setSearchConfigured(true);
    setReverseLoading(false);
    setReverseMessage("已填入校园常用地点，可直接确认，也可以继续修改地点名称。");
    setConfirmError("");
    setGeoStatus("idle");
    setGeoMessage("");
    setQuery(place.label);
    setSelected({ name: place.name, address: place.address, lat: place.lat, lng: place.lng, source: "preset" });
  };

  const confirm = () => {
    if (!selected) {
      setConfirmError("请先选择一个校园常用地点、搜索地点，或在地图中点击一个点位。");
      return;
    }
    const name = selected.name.trim();
    if (name.length < 2) {
      setConfirmError("地点名称至少需要 2 个字，请补充后再确认。");
      return;
    }
    if (name.length > 60) {
      setConfirmError("地点名称不能超过 60 个字。");
      return;
    }
    // 高德返回/地图点击的坐标是 GCJ02，写入任务前转换为 WGS84。
    const stored = roundGeo(gcj02ToWgs84({ lat: selected.lat, lng: selected.lng }), 6);
    onConfirm({ name, address: selected.address.trim(), lat: stored.lat, lng: stored.lng });
  };

  const mapEnabled = Boolean(config?.mapEnabled);
  const showMap = mapEnabled && !mapError;
  const activeCampusGroup = CAMPUS_PRESET_GROUPS.find((group) => group.id === activeCampus) ?? CAMPUS_PRESET_GROUPS[0];

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-ink/55 p-3 backdrop-blur-sm sm:p-5"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="地图选点"
        className="flex max-h-[94vh] w-full max-w-[1040px] flex-col overflow-hidden rounded-3xl border border-white/30 bg-white shadow-2xl"
      >
        <header className="flex shrink-0 items-start justify-between gap-4 border-b border-line px-5 py-4 md:px-6">
          <div>
            <p className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.16em] text-brand"><span className="h-px w-5 bg-brand" /> AMAP LOCATION PICKER</p>
            <h2 className="mt-1.5 font-serif text-[22px] font-bold tracking-tight text-ink md:text-[26px]">高德地图选点</h2>
            <p className="mt-1 text-xs leading-relaxed text-muted">为<strong className="font-semibold text-ink">{targetLabel}</strong>搜索地点，或直接在地图上点击一个点位。确认后才会回填，不会自动提交发布。</p>
          </div>
          <button type="button" onClick={onClose} aria-label="关闭地图选点" className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-line bg-white text-muted transition hover:border-brand/30 hover:text-ink"><X size={18} /></button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto p-4 md:p-5">
          {configError ? <div className="mb-4 flex items-start gap-2 rounded-xl border border-warn/25 bg-warn-soft px-3.5 py-2.5 text-xs leading-relaxed text-warn"><CircleAlert size={15} className="mt-0.5 shrink-0" />{configError}</div> : null}

          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_330px]">
            <section className="order-2 space-y-2 lg:order-1" aria-label="地图区域">
              <div className="relative h-[300px] overflow-hidden rounded-2xl border border-[#d9e4ee] bg-[#eef2f6] sm:h-[390px]">
                {showMap ? <div ref={mapContainerRef} className="h-full w-full" aria-label="高德地图，点击选择一个位置" /> : null}
                {showMap && mapStatus !== "ready" ? (
                  <div className="absolute inset-0 grid place-items-center bg-[#eef2f6] p-6 text-center">
                    <div>
                      {mapStatus === "loading" ? <LoaderCircle size={24} className="mx-auto animate-spin text-brand" /> : <MapPin size={24} className="mx-auto text-subtle" />}
                      <p className="mt-2 text-xs font-semibold text-ink">{mapStatus === "loading" ? "正在加载高德地图…" : "正在准备地图…"}</p>
                    </div>
                  </div>
                ) : null}
                {!mapEnabled && !configError ? (
                  <div className="absolute inset-0 grid place-items-center p-5 text-center">
                    <div className="max-w-[400px]">
                      <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-white text-subtle shadow-sm"><MapPin size={22} /></span>
                      {config === null ? (
                        <>
                          <LoaderCircle size={18} className="mx-auto mt-3 animate-spin text-brand" />
                          <p className="mt-2 text-xs font-semibold text-ink">正在读取地图配置…</p>
                        </>
                      ) : (
                        <>
                          <p className="mt-3 text-sm font-semibold text-ink">高德地图底图尚未启用</p>
                          <p className="mt-1.5 text-xs leading-relaxed text-muted">当前环境未配置高德 JS Key。你仍可在右侧尝试搜索地点；如果搜索也未配置，请关闭后直接填写文字地点，发布不受影响。</p>
                        </>
                      )}
                    </div>
                  </div>
                ) : null}
                {mapError ? (
                  <div className="absolute inset-0 grid place-items-center bg-[#eef2f6] p-5 text-center">
                    <div className="max-w-[400px]">
                      <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-warn-soft text-warn"><CircleAlert size={22} /></span>
                      <p className="mt-3 text-sm font-semibold text-ink">地图底图暂时不可用</p>
                      <p className="mt-1.5 text-xs leading-relaxed text-muted">{mapError}。你仍可尝试右侧搜索，或关闭后直接填写文字地点。</p>
                    </div>
                  </div>
                ) : null}
                {showMap && mapStatus === "ready" ? (
                  <>
                    <div className="pointer-events-none absolute left-2 top-2 max-w-[62%] rounded-md bg-white/92 px-2.5 py-1.5 text-[11px] font-medium text-muted shadow-sm backdrop-blur-sm sm:max-w-none">
                      {selected ? "已选点 · 可继续点击地图更换位置" : "点击地图任意位置选点"}
                    </div>
                    <button
                      type="button"
                      onClick={locateNearby}
                      disabled={geoStatus === "locating"}
                      className="absolute right-2 top-2 z-20 inline-flex items-center gap-1.5 rounded-md border border-brand/15 bg-white/95 px-2.5 py-1.5 text-[11px] font-semibold text-brand shadow-sm backdrop-blur-sm transition hover:bg-mist disabled:cursor-wait disabled:opacity-75"
                    >
                      {geoStatus === "locating" ? <LoaderCircle size={13} className="animate-spin" /> : <LocateFixed size={13} />}
                      {geoStatus === "locating" ? "定位中…" : geoStatus === "located" ? "回到我的位置" : "定位到我的附近"}
                    </button>
                  </>
                ) : null}
              </div>
              {geoMessage ? (
                <p
                  role="status"
                  className={cn(
                    "rounded-lg px-2.5 py-2 text-[11px] leading-relaxed",
                    geoStatus === "error" ? "bg-warn-soft text-warn" : "bg-mist text-brand",
                  )}
                >
                  {geoMessage}
                </p>
              ) : null}
              <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-muted">
                <Info size={13} className="mt-0.5 shrink-0 text-brand" />
                {showMap
                  ? "地图由高德提供，点位为 GCJ02；确认回填时会换算为 WGS84 保存。地图选点只用于地点展示，不用于导航或测距。"
                  : "选点结果只用于任务地点的展示与定位；未配置地图或搜索 Key 时，仍可直接填写文字地点。"}
              </p>
            </section>

            <section className="order-1 flex min-h-0 flex-col space-y-3 lg:order-2" aria-label="地点搜索">
              <section className="rounded-2xl border border-brand/15 bg-mist/55 p-3" aria-labelledby="campus-preset-title">
                <div className="flex items-center justify-between gap-2">
                  <h3 id="campus-preset-title" className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                    <MapPin size={13} className="text-brand" /> 校园常用地点
                  </h3>
                  <span className="text-[10px] text-subtle">高德实点 · 点击定位</span>
                </div>
                <div role="tablist" aria-label="选择校区" className="mt-2.5 grid grid-cols-2 gap-1 rounded-xl border border-line bg-white p-1">
                  {CAMPUS_PRESET_GROUPS.map((group) => (
                    <button
                      key={group.id}
                      type="button"
                      role="tab"
                      id={`campus-tab-${group.id}`}
                      aria-selected={activeCampus === group.id}
                      aria-controls={`campus-panel-${group.id}`}
                      onClick={() => { setActiveCampus(group.id); setConfirmError(""); }}
                      className={cn(
                        "rounded-lg px-2 py-1.5 text-xs font-semibold transition",
                        activeCampus === group.id ? "bg-brand text-white shadow-sm" : "text-muted hover:bg-mist hover:text-brand",
                      )}
                    >
                      {group.label}
                    </button>
                  ))}
                </div>
                <div
                  id={`campus-panel-${activeCampusGroup.id}`}
                  role="tabpanel"
                  aria-labelledby={`campus-tab-${activeCampusGroup.id}`}
                  className="mt-2.5"
                >
                  <div className="grid grid-cols-2 gap-1.5">
                    {activeCampusGroup.places.map((place) => {
                      const active = selected?.source === "preset" && selected.lat === place.lat && selected.lng === place.lng;
                      return (
                        <button
                          key={place.id}
                          type="button"
                          onClick={() => choosePreset(place)}
                          aria-label={`选择预设地点：${place.name}`}
                          aria-pressed={active}
                          title={`${place.name} · ${place.address}`}
                          className={cn(
                            "flex min-w-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-left text-xs font-medium transition",
                            active
                              ? "border-brand bg-brand text-white shadow-sm"
                              : "border-line/80 bg-white text-ink hover:border-brand/35 hover:bg-mist hover:text-brand",
                          )}
                        >
                          <MapPin size={12} className={cn("shrink-0", active ? "text-amber-200" : "text-brand")} />
                          <span className="truncate">{place.label}</span>
                          {active ? <Check size={12} className="ml-auto shrink-0" /> : null}
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-2 flex items-start gap-1.5 text-[10px] leading-relaxed text-muted">
                    <Info size={11} className="mt-0.5 shrink-0 text-brand" />
                    <span>{activeCampusGroup.address} · 坐标为高德实点，点击后地图会定位到该地点。</span>
                  </p>
                </div>
              </section>

              <form onSubmit={submitSearch} role="search" className="space-y-2">
                <label htmlFor="geo-picker-query" className="text-xs font-semibold text-ink">搜索更多地点</label>
                <div className="flex gap-2">
                  <div className="relative min-w-0 flex-1">
                    <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-subtle" />
                    <input
                      ref={searchInputRef}
                      id="geo-picker-query"
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                      maxLength={60}
                      placeholder="例如：超市、打印店"
                      className="h-11 w-full rounded-xl border border-line bg-white pl-9 pr-3 text-sm text-ink outline-none transition placeholder:text-subtle focus:border-brand focus:ring-4 focus:ring-brand/10"
                    />
                  </div>
                  <button type="submit" disabled={searching} className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-brand px-4 text-sm font-semibold text-white transition hover:bg-brand-dark disabled:cursor-wait disabled:opacity-60">
                    {searching ? <LoaderCircle size={15} className="animate-spin" /> : <Search size={15} />}搜索
                  </button>
                </div>
              </form>

              <div className="min-h-[128px] rounded-xl border border-line bg-paper/60 p-2.5">
                {searching ? (
                  <div className="flex h-[112px] items-center justify-center gap-2 text-xs text-muted"><LoaderCircle size={16} className="animate-spin text-brand" /> 正在搜索附近的地点…</div>
                ) : results.length > 0 ? (
                  <ul className="custom-scrollbar max-h-[228px] space-y-1 overflow-y-auto" aria-label="地点搜索结果">
                    {results.map((item) => {
                      const active = selected?.source === "search" && selected.lat === item.lat && selected.lng === item.lng;
                      return (
                        <li key={item.id}>
                          <button
                            type="button"
                            onClick={() => chooseSearchItem(item)}
                            aria-label={`选择地点：${item.name}`}
                            aria-pressed={active}
                            className={cn("flex w-full items-start gap-2 rounded-lg border px-2.5 py-2 text-left transition", active ? "border-brand bg-mist" : "border-transparent hover:border-line hover:bg-white")}
                          >
                            <span className={cn("mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg", active ? "bg-brand text-white" : "bg-white text-brand")}><MapPin size={14} /></span>
                            <span className="min-w-0 flex-1">
                              <span className="block break-words text-xs font-semibold leading-5 text-ink">{item.name}</span>
                              <span className="mt-0.5 block break-words text-[11px] leading-4 text-muted">{item.address || item.district || "地址以地图标注为准"}</span>
                            </span>
                            {active ? <Check size={14} className="mt-1 shrink-0 text-brand" /> : <ChevronRight size={14} className="mt-1 shrink-0 text-subtle" />}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <div className="grid min-h-[108px] place-items-center px-3 text-center">
                    {searchMessage ? (
                      <p className={cn("text-xs leading-relaxed", searchConfigured === false ? "text-warn" : "text-muted")} role="status">{searchMessage}</p>
                    ) : (
                      <p className="text-xs leading-relaxed text-muted">{searched ? "没有可选择的搜索结果。" : "上方已预置两校区常用地点；也可以输入更多地点名称搜索，或直接在地图上选点。"}</p>
                    )}
                  </div>
                )}
              </div>
              {results.length > 0 && searchMessage ? <p className="text-[11px] leading-relaxed text-warn" role="status">{searchMessage}</p> : null}
            </section>
          </div>
        </div>

        <footer className="shrink-0 border-t border-line bg-paper/55 px-4 py-3.5 md:px-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="geo-picker-name" className="text-xs font-semibold text-ink">已选地点</label>
                <span className="text-[11px] text-subtle">{selected ? SOURCE_LABELS[selected.source] : "尚未选择"}</span>
              </div>
              {selected ? (
                <>
                  <div className="mt-1.5 flex items-center gap-2">
                    <MapPin size={15} className="shrink-0 text-brand" />
                    <input
                      id="geo-picker-name"
                      value={selected.name}
                      onChange={(event) => { setSelected((prev) => prev ? { ...prev, name: event.target.value } : prev); setConfirmError(""); }}
                      maxLength={60}
                      placeholder={reverseLoading ? "正在解析地址，也可以直接手动填写…" : "请填写地点名称（至少 2 个字）"}
                      className="h-10 min-w-0 flex-1 rounded-xl border border-line bg-white px-3 text-sm font-medium text-ink outline-none transition placeholder:text-subtle focus:border-brand focus:ring-4 focus:ring-brand/10"
                    />
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
                    {selected.address ? `${selected.address} · ` : ""}GCJ02 {selected.lng.toFixed(6)}, {selected.lat.toFixed(6)}
                  </p>
                  {reverseMessage ? <p className={cn("mt-1 text-[11px] leading-relaxed", reverseMessage.includes("失败") || reverseMessage.includes("未解析") ? "text-warn" : "text-good")} role="status">{reverseMessage}</p> : null}
                </>
              ) : (
                <p className="mt-2 text-xs leading-relaxed text-muted">
                  {reverseLoading ? "正在解析地址…" : "点选上方校园常用地点、选择搜索结果或点击地图后，这里会显示地点名称。"}
                </p>
              )}
              {confirmError ? <p className="mt-1.5 text-xs text-danger" role="alert">{confirmError}</p> : null}
            </div>
            <div className="flex shrink-0 items-center justify-end gap-2">
              <button type="button" onClick={onClose} className="inline-flex h-11 items-center justify-center rounded-xl border border-line bg-white px-4 text-sm font-semibold text-muted transition hover:border-brand/30 hover:text-ink">取消</button>
              <button type="button" onClick={confirm} className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-brand px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-dark">
                <Check size={16} /> 确认选用这个地点
              </button>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
