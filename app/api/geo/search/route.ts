import type { NextRequest } from "next/server";
import { requireUser } from "@/lib/server/auth";
import {
  AmapError,
  GeoRateLimitError,
  consumeGeoQuota,
  isAmapWebServiceConfigured,
  searchAmapPlaces,
} from "@/lib/server/amap";
import { AppError, errorResponse, ok } from "@/lib/server/http";
import type { GeoSearchResponse } from "@/lib/shared/geo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const user = requireUser(request);
    if (!isAmapWebServiceConfigured()) {
      const data: GeoSearchResponse = {
        configured: false,
        items: [],
        message: "尚未配置高德 Web 服务 Key，仍可直接填写地点或在地图上选点。",
      };
      return ok(data);
    }
    const sp = request.nextUrl.searchParams;
    const q = (sp.get("q") ?? "").trim();
    const city = (sp.get("city") ?? "").trim().slice(0, 24);
    if (!q) return ok({ configured: true, items: [] } satisfies GeoSearchResponse);
    if (q.length > 60) throw new AppError(422, "VALIDATION_ERROR", "地点关键词不超过 60 个字");
    consumeGeoQuota(user.id, "search");
    const items = await searchAmapPlaces(q, { city: city || undefined, limit: 8 });
    return ok({ configured: true, items } satisfies GeoSearchResponse);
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
