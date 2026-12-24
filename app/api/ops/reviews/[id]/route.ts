import type { NextRequest } from "next/server";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/auth";
import { errorResponse, ok, readJson } from "@/lib/server/http";
import { decideReview, getReviewDetail } from "@/lib/server/domain";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, context: Ctx) {
  try {
    requireUser(request, ["operator"]);
    const { id } = await context.params;
    return ok(getReviewDetail(getDb(), id));
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest, context: Ctx) {
  try {
    const operator = requireUser(request, ["operator"]);
    const { id } = await context.params;
    return ok(decideReview(getDb(), operator, id, await readJson(request)));
  } catch (error) {
    return errorResponse(error);
  }
}
