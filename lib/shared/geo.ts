/**
 * 坐标工具：平台数据库统一保存 WGS84（GPS）；高德地图显示/检索使用 GCJ02。
 * 两者均为经纬度数值，不改变任务文字地点；未做地图导航或路线规划。
 */
export interface GeoPoint {
  lat: number;
  lng: number;
}

/** 高德 POI / 地理编码结果。lng/lat 为 GCJ02，供高德地图直接使用。 */
export interface GeoSearchItem {
  id: string;
  name: string;
  address: string;
  district: string;
  lng: number;
  lat: number;
  source: "poi" | "geocode";
}

export interface GeoSearchResponse {
  configured: boolean;
  items: GeoSearchItem[];
  message?: string;
}

export interface GeoReverseResult {
  name: string;
  address: string;
  district: string;
}

export interface GeoReverseResponse {
  configured: boolean;
  result: GeoReverseResult | null;
  message?: string;
}

export interface GeoPublicConfig {
  mapEnabled: boolean;
  searchEnabled: boolean;
  jsKey: string;
  securityCode: string;
  city: string;
  defaultCenter: GeoPoint;
}

export function isValidCoordinate(lat: number | null | undefined, lng: number | null | undefined): boolean {
  return typeof lat === "number" && typeof lng === "number"
    && Number.isFinite(lat) && Number.isFinite(lng)
    && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

/** 解析高德接口返回的 "lng,lat" 字符串。 */
export function parseAmapLocation(value: string | null | undefined): GeoPoint | null {
  if (!value) return null;
  const [lngText, latText] = value.split(",");
  const lng = Number(lngText);
  const lat = Number(latText);
  if (!isValidCoordinate(lat, lng)) return null;
  return { lat, lng };
}

const PI = Math.PI;
const A = 6378245.0;
const EE = 0.00669342162296594323;

function outOfChina(lat: number, lng: number): boolean {
  return lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271;
}

function transformLat(x: number, y: number): number {
  let ret = -100 + 2 * x + 3 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
  ret += ((20 * Math.sin(6 * x * PI) + 20 * Math.sin(2 * x * PI)) * 2) / 3;
  ret += ((20 * Math.sin(y * PI) + 40 * Math.sin((y / 3) * PI)) * 2) / 3;
  ret += ((160 * Math.sin((y / 12) * PI) + 320 * Math.sin((y * PI) / 30)) * 2) / 3;
  return ret;
}

function transformLng(x: number, y: number): number {
  let ret = 300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
  ret += ((20 * Math.sin(6 * x * PI) + 20 * Math.sin(2 * x * PI)) * 2) / 3;
  ret += ((20 * Math.sin(x * PI) + 40 * Math.sin((x / 3) * PI)) * 2) / 3;
  ret += ((150 * Math.sin((x / 12) * PI) + 300 * Math.sin((x / 30) * PI)) * 2) / 3;
  return ret;
}

function offset(lat: number, lng: number): GeoPoint {
  let dLat = transformLat(lng - 105, lat - 35);
  let dLng = transformLng(lng - 105, lat - 35);
  const radLat = (lat / 180) * PI;
  let magic = Math.sin(radLat);
  magic = 1 - EE * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  dLat = (dLat * 180) / (((A * (1 - EE)) / (magic * sqrtMagic)) * PI);
  dLng = (dLng * 180) / ((A / sqrtMagic) * Math.cos(radLat) * PI);
  return { lat: dLat, lng: dLng };
}

/** WGS84（GPS）→ GCJ02（高德/国测局坐标）。境外坐标不做偏移。 */
export function wgs84ToGcj02(point: GeoPoint): GeoPoint {
  if (outOfChina(point.lat, point.lng)) return { lat: point.lat, lng: point.lng };
  const d = offset(point.lat, point.lng);
  return { lat: point.lat + d.lat, lng: point.lng + d.lng };
}

/** GCJ02 → WGS84 的迭代近似逆变换，使回存数据库的坐标与 GPS 坐标系一致。 */
export function gcj02ToWgs84(point: GeoPoint): GeoPoint {
  if (outOfChina(point.lat, point.lng)) return { lat: point.lat, lng: point.lng };
  let wgs: GeoPoint = { lat: point.lat, lng: point.lng };
  for (let i = 0; i < 8; i += 1) {
    const converted = wgs84ToGcj02(wgs);
    const dLat = converted.lat - point.lat;
    const dLng = converted.lng - point.lng;
    wgs = { lat: wgs.lat - dLat, lng: wgs.lng - dLng };
    if (Math.abs(dLat) < 1e-10 && Math.abs(dLng) < 1e-10) break;
  }
  return wgs;
}

export function roundGeo(point: GeoPoint, digits = 6): GeoPoint {
  const factor = 10 ** digits;
  return { lat: Math.round(point.lat * factor) / factor, lng: Math.round(point.lng * factor) / factor };
}

export function formatGeo(point: GeoPoint): string {
  return `${point.lat.toFixed(6)}, ${point.lng.toFixed(6)}`;
}
