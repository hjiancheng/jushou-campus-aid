import type { NextRequest } from "next/server";
import { requireUser } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { getAiUsageSummary } from "@/lib/server/domain";
import { errorResponse, ok } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    requireUser(request, ["operator"]);
    return ok(getAiUsageSummary(getDb()));
  } catch (error) {
    return errorResponse(error);
  }
}
