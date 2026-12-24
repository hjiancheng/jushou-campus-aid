import { createHash } from "node:crypto";
import {
  isValidCoordinate,
  parseAmapLocation,
  type GeoPoint,
  type GeoPublicConfig,
  type GeoReverseResult,
  type GeoSearchItem,
} from "@/lib/shared/geo";

const AMAP_BASE = "https://restapi.amap.com";
// “举手”当前服务广二师花都、海珠两个广州校区，搜索城市与兜底中心固定为广州。
// 不再读取旧模板的 AMAP_CITY / AMAP_DEFAULT_CENTER，避免旧 env 把地图拉回其他城市。
const CAMPUS_CITY = "广州";
const CAMPUS_DEFAULT_CENTER: GeoPoint = { lat: 23.1291, lng: 113.2644 };
const REQUEST_TIMEOUT_MS = 7000;

export class AmapError extends Error {
  constructor(public code: "NOT_CONFIGURED" | "UPSTREAM_ERROR", message: string) {
    super(message);
    this.name = "AmapError";
  }
}

export function isAmapWebServiceConfigured(): boolean {
  return Boolean(process.env.AMAP_WEB_KEY?.trim());
}

/** 可安全下发给浏览器的配置。Web 服务 Key 与私钥永不下发。 */
export function getGeoPublicConfig(): GeoPublicConfig {
  // 服务端读取后再经 /api/geo/config 下发，构建完成后修改环境变量也能生效。
  // 兼容早期草稿中的 NEXT_PUBLIC_* 名称；推荐使用不带前缀的 AMAP_JS_KEY / AMAP_SECURITY_CODE。
  const jsKey = process.env.AMAP_JS_KEY?.trim() || process.env.NEXT_PUBLIC_AMAP_JS_KEY?.trim() || "";
  const securityCode = process.env.AMAP_SECURITY_CODE?.trim() || process.env.NEXT_PUBLIC_AMAP_SECURITY_CODE?.trim() || "";
  return {
    mapEnabled: Boolean(jsKey),
    searchEnabled: isAmapWebServiceConfigured(),
    jsKey,
    securityCode,
    city: CAMPUS_CITY,
    defaultCenter: CAMPUS_DEFAULT_CENTER,
  };
}

function md5(value: string): string {
  return createHash("md5").update(value).digest("hex");
}

/** 高德 Web 服务签名：参数名 ASCII 升序拼接后直接附加私钥，再取 MD5。 */
export function signAmapParams(params: Record<string, string>, secret: string): string {
  const canonical = Object.keys(params)
    .filter((key) => key !== "sig" && params[key] !== "")
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join("&");
  return md5(`${canonical}${secret}`);
}

async function requestAmap<T>(path: string, input: Record<string, string | undefined>, secretOverride?: string): Promise<T> {
  const key = process.env.AMAP_WEB_KEY?.trim();
  if (!key) throw new AmapError("NOT_CONFIGURED", "尚未配置高德 Web 服务 Key");
  const secret = secretOverride ?? process.env.AMAP_WEB_SECRET?.trim() ?? "";
  const params: Record<string, string> = {};
  for (const [name, value] of Object.entries(input)) {
    if (value !== undefined && value !== "") params[name] = value;
  }
  params.key = key;
  params.output = "JSON";
  if (secret) params.sig = signAmapParams(params, secret);

  let response: Response;
  try {
    response = await fetch(`${AMAP_BASE}${path}?${new URLSearchParams(params).toString()}`, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    const timeout = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    throw new AmapError("UPSTREAM_ERROR", timeout ? "高德地图服务响应超时，请稍后重试" : "暂时无法连接高德地图服务");
  }
  if (!response.ok) throw new AmapError("UPSTREAM_ERROR", `高德地图服务暂时不可用（HTTP ${response.status}）`);

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new AmapError("UPSTREAM_ERROR", "高德地图服务返回了无法识别的内容");
  }
  if (!isRecord(body) || String(body.status) !== "1") {
    const info = isRecord(body) && typeof body.info === "string" ? body.info : "";
    throw new AmapError("UPSTREAM_ERROR", `高德地图查询未成功${info ? `：${info}` : ""}`);
  }
  return body as T;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function asText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function firstText(...values: unknown[]): string {
  for (const value of values) {
    const text = asText(value);
    if (text) return text;
  }
  return "";
}

function districtOf(parts: unknown[]): string {
  return Array.from(new Set(parts.map(asText).filter(Boolean))).join(" · ");
}

interface AmapPoi {
  id?: string;
  name?: unknown;
  address?: unknown;
  location?: unknown;
  pname?: unknown;
  cityname?: unknown;
  adname?: unknown;
}

interface AmapGeocode {
  formatted_address?: unknown;
  location?: unknown;
  province?: unknown;
  city?: unknown;
  district?: unknown;
}

function mapPoiToItem(poi: AmapPoi, index: number): GeoSearchItem | null {
  const point = parseAmapLocation(asText(poi.location));
  const name = asText(poi.name);
  if (!point || !name) return null;
  return {
    id: firstText(poi.id, `poi-${index}-${point.lng},${point.lat}`),
    name,
    address: asText(poi.address),
    district: districtOf([poi.pname, poi.cityname, poi.adname]),
    lng: point.lng,
    lat: point.lat,
    source: "poi",
  };
}

function dedupe(items: GeoSearchItem[]): GeoSearchItem[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = `${item.source}:${item.name}:${item.lat.toFixed(5)}:${item.lng.toFixed(5)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * 地点搜索：先查 POI（适合校园、楼宇、商铺等），无结果时回退到结构化地址地理编码。
 * 返回值均为 GCJ02；调用方在写入任务前转换为 WGS84。
 */
export async function searchAmapPlaces(
  query: string,
  options: { city?: string; limit?: number } = {},
): Promise<GeoSearchItem[]> {
  const keyword = query.trim().slice(0, 60);
  if (!keyword) return [];
  const city = (options.city?.trim() || CAMPUS_CITY).slice(0, 24);
  const limit = Math.min(10, Math.max(1, Math.trunc(options.limit ?? 8)));

  const poiBody = await requestAmap<{ pois?: AmapPoi[] }>("/v3/place/text", {
    keywords: keyword,
    city,
    citylimit: "false",
    offset: String(limit),
    page: "1",
    extensions: "base",
  });
  const pois = Array.isArray(poiBody.pois)
    ? dedupe(poiBody.pois.map(mapPoiToItem).filter((item): item is GeoSearchItem => item !== null)).slice(0, limit)
    : [];
  if (pois.length > 0) return pois;

  const geoBody = await requestAmap<{ geocodes?: AmapGeocode[] }>("/v3/geocode/geo", { address: keyword, city });
  if (!Array.isArray(geoBody.geocodes)) return [];
  const geocodes = geoBody.geocodes.flatMap((geo, index): GeoSearchItem[] => {
    const point = parseAmapLocation(asText(geo.location));
    const address = firstText(geo.formatted_address, districtOf([geo.province, geo.city, geo.district]), keyword);
    if (!point) return [];
    return [{
      id: `geocode-${index}-${point.lng},${point.lat}`,
      name: address.slice(0, 60),
      address: districtOf([geo.province, geo.city, geo.district]),
      district: districtOf([geo.province, geo.city, geo.district]),
      lng: point.lng,
      lat: point.lat,
      source: "geocode",
    }];
  });
  return dedupe(geocodes).slice(0, limit);
}

/** 逆地理编码：传入 GCJ02 坐标，返回适合直接回填的地点文字。 */
export async function reverseAmapLocation(point: GeoPoint): Promise<GeoReverseResult | null> {
  if (!isValidCoordinate(point.lat, point.lng)) throw new AmapError("UPSTREAM_ERROR", "地图点位坐标无效");
  const body = await requestAmap<{
    regeocode?: { formatted_address?: unknown; addressComponent?: { province?: unknown; city?: unknown; district?: unknown } };
  }>("/v3/geocode/regeo", {
    location: `${point.lng.toFixed(6)},${point.lat.toFixed(6)}`,
    radius: "200",
    extensions: "base",
  });
  const regeocode = body.regeocode;
  if (!isRecord(regeocode)) return null;
  const address = asText(regeocode.formatted_address);
  const component = isRecord(regeocode.addressComponent) ? regeocode.addressComponent : {};
  const district = districtOf([component.province, component.city, component.district]);
  // 高德对部分新路名/校园小地点只返回区县；这时仍返回区县，前端可让用户继续手动补全。
  const name = (address || district).slice(0, 60);
  if (!name) return null;
  return { name, address, district };
}

interface GeoQuota { start: number; count: number }
interface GeoQuotaStore { geoQuota?: Map<string, GeoQuota> }

/** 轻量进程内限流，降低公开部署后被单个账号刷走高德配额的几率。 */
export function consumeGeoQuota(userId: string, scope: string, limit = 30, windowMs = 60_000): void {
  const store = globalThis as typeof globalThis & GeoQuotaStore;
  if (!store.geoQuota) store.geoQuota = new Map();
  const now = Date.now();
  const key = `${userId}:${scope}`;
  const bucket = store.geoQuota.get(key);
  if (!bucket || now - bucket.start >= windowMs) {
    store.geoQuota.set(key, { start: now, count: 1 });
    return;
  }
  if (bucket.count >= limit) {
    const waitSec = Math.max(1, Math.ceil((bucket.start + windowMs - now) / 1000));
    throw new GeoRateLimitError(waitSec);
  }
  bucket.count += 1;
}

export class GeoRateLimitError extends Error {
  constructor(public retryAfterSeconds: number) {
    super(`地点查询有点频繁，请在 ${retryAfterSeconds} 秒后再试`);
    this.name = "GeoRateLimitError";
  }
}
