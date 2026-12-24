import type { NextRequest } from "next/server";
import { requireUser } from "@/lib/server/auth";
import {
  AmapError,
  GeoRateLimitError,
  consumeGeoQuota,
  isAmapWebServiceConfigured,
  reverseAmapLocation,
} from "@/lib/server/amap";
import { AppError, errorResponse, ok } from "@/lib/server/http";
import { isValidCoordinate, type GeoReverseResponse } from "@/lib/shared/geo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 入参 lng / lat 必须是高德 GCJ02 坐标（由地图点击或 WGS84→GCJ02 转换得到）。 */
export async function GET(request: NextRequest) {
  try {
    const user = requireUser(request);
    if (!isAmapWebServiceConfigured()) {
      return ok({
        configured: false,
        result: null,
        message: "尚未配置高德 Web 服务 Key，无法自动补全地点名称；仍可在地图上选点或直接填写文字地点。",
      } satisfies GeoReverseResponse);
    }
    const sp = request.nextUrl.searchParams;
    const lng = Number(sp.get("lng"));
    const lat = Number(sp.get("lat"));
    if (!isValidCoordinate(lat, lng)) throw new AppError(422, "VALIDATION_ERROR", "地图点位坐标无效");
    consumeGeoQuota(user.id, "reverse");
    const result = await reverseAmapLocation({ lat, lng });
    return ok({ configured: true, result } satisfies GeoReverseResponse);
  } catch (error) {
    if (error instanceof GeoRateLimitError) {
      return errorResponse(new AppError(429, "GEO_RATE_LIMITED", error.message));
    }
    if (error instanceof AmapError) {
      return errorResponse(new AppError(502, error.code === "NOT_CONFIGURED" ? "GEO_NOT_CONFIGURED" : "GEO_UPSTREAM_ERROR", error.message));
    }
    return errorResponse(error);
  }
}
