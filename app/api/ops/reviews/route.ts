import type { NextRequest } from "next/server";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/auth";
import { errorResponse, ok } from "@/lib/server/http";
import { listPendingReviews } from "@/lib/server/domain";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    requireUser(request, ["operator"]);
    return ok(listPendingReviews(getDb()));
  } catch (error) {
    return errorResponse(error);
  }
}
