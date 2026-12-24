import { api } from "@/lib/client/api";
import type { GeoPublicConfig } from "@/lib/shared/geo";

/** 当前项目用到的高德 JS API 2.0 最小类型面，避免引入整包 SDK。 */
export interface AmapMapInstance {
  add(overlays: unknown[]): void;
  remove(overlays: unknown[]): void;
  destroy(): void;
  getZoom(): number;
  getCenter(): { getLng(): number; getLat(): number };
  setZoomAndCenter(zoom: number, center: [number, number]): void;
  setFitView(overlays?: unknown[], immediately?: boolean, avoid?: [number, number, number, number], maxZoom?: number): void;
  resize?(): void;
  on?(event: string, handler: (event: AmapEvent) => void): void;
}

export interface AmapEvent {
  lnglat?: { getLng(): number; getLat(): number };
}

export interface AmapMarkerInstance {
  on(event: string, handler: () => void): void;
}

export interface AmapPolylineInstance {
  on?(event: string, handler: () => void): void;
}

export interface AmapNamespace {
  Map: new (container: HTMLElement | string, options: Record<string, unknown>) => AmapMapInstance;
  Marker: new (options: Record<string, unknown>) => AmapMarkerInstance;
  Polyline: new (options: Record<string, unknown>) => AmapPolylineInstance;
  Pixel: new (x: number, y: number) => unknown;
}

interface AmapWindow extends Window {
  AMap?: AmapNamespace;
  _AMapSecurityConfig?: { securityJsCode?: string };
  __jushouAmapPromise?: Promise<AmapNamespace>;
}

let geoConfigPromise: Promise<GeoPublicConfig> | null = null;

/** 当前登录会话内缓存公开配置；401/网络失败时不缓存，便于重新登录后重试。 */
export function getGeoPublicConfig(): Promise<GeoPublicConfig> {
  if (!geoConfigPromise) {
    geoConfigPromise = api<GeoPublicConfig>("/api/geo/config").catch((error) => {
      geoConfigPromise = null;
      throw error;
    });
  }
  return geoConfigPromise;
}

/** 动态加载高德 JS API 2.0；同一个页面只插入一次脚本。 */
export function loadAmap(jsKey: string, securityCode: string): Promise<AmapNamespace> {
  if (typeof window === "undefined") return Promise.reject(new Error("高德地图只能在浏览器中加载"));
  const w = window as AmapWindow;
  if (w.AMap?.Map) return Promise.resolve(w.AMap);
  if (!jsKey) return Promise.reject(new Error("尚未配置高德地图 JS Key"));
  if (w.__jushouAmapPromise) return w.__jushouAmapPromise;

  w.__jushouAmapPromise = new Promise<AmapNamespace>((resolve, reject) => {
    if (securityCode) w._AMapSecurityConfig = { securityJsCode: securityCode };
    const script = document.createElement("script");
    script.async = true;
    script.dataset.jushouAmap = "true";
    script.src = `https://webapi.amap.com/maps?v=2.0&key=${encodeURIComponent(jsKey)}`;
    let settled = false;
    const fail = (message: string) => {
      if (settled) return;
      settled = true;
      script.remove();
      reject(new Error(message));
    };
    script.onload = () => {
      if (w.AMap?.Map) {
        settled = true;
        resolve(w.AMap);
      } else {
        fail("高德地图脚本已加载，但没有初始化成功；请检查 JS Key 类型与安全密钥配置。");
      }
    };
    script.onerror = () => fail("高德地图加载失败，请检查网络、JS Key 与域名白名单。");
    document.head.appendChild(script);
  }).catch((error) => {
    delete w.__jushouAmapPromise;
    throw error;
  });
  return w.__jushouAmapPromise;
}
