import type { NextRequest } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { getGeoPublicConfig } from "@/lib/server/amap";
import { errorResponse, ok } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 只下发可公开的浏览器 Key / 安全密钥与开关，不下发 Web 服务 Key 与私钥。 */
export async function GET(request: NextRequest) {
  try {
    requireUser(request);
    return ok(getGeoPublicConfig());
  } catch (error) {
    return errorResponse(error);
  }
}
