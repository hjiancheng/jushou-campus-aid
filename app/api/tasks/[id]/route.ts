import type { NextRequest } from "next/server";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/auth";
import { errorResponse, ok, readJson } from "@/lib/server/http";
import { getTaskDetail, resubmitTask } from "@/lib/server/domain";
import { enforceRateLimit } from "@/lib/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, context: Ctx) {
  try {
    const user = requireUser(request);
    const { id } = await context.params;
    return ok(getTaskDetail(getDb(), id, user.id));
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PUT(request: NextRequest, context: Ctx) {
  try {
    const user = requireUser(request, ["student"]);
    enforceRateLimit("resubmit", user.id, 30, 10 * 60_000);
    const { id } = await context.params;
    return ok(resubmitTask(getDb(), user, id, await readJson(request)));
  } catch (error) {
    return errorResponse(error);
  }
}
