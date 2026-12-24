import type { NextRequest } from "next/server";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/auth";
import { errorResponse, ok } from "@/lib/server/http";
import { listAuditLogs } from "@/lib/server/domain";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    requireUser(request, ["operator"]);
    const sp = request.nextUrl.searchParams;
    return ok(listAuditLogs(getDb(), Number(sp.get("page") || 1), Number(sp.get("limit") || 20)));
  } catch (error) {
    return errorResponse(error);
  }
}
