import type { NextRequest } from "next/server";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/auth";
import { errorResponse, ok, readJson } from "@/lib/server/http";
import { createTask, listHallTasks } from "@/lib/server/domain";
import { enforceRateLimit } from "@/lib/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const user = requireUser(request);
    const sp = request.nextUrl.searchParams;
    const data = listHallTasks(getDb(), user.id, {
      kind: sp.get("kind") ?? undefined,
      category: sp.get("category") ?? undefined,
      q: sp.get("q") ?? undefined,
      sort: sp.get("sort") ?? undefined,
      window: sp.get("window") ?? undefined,
      timeFrom: sp.get("timeFrom") ?? undefined,
      timeTo: sp.get("timeTo") ?? undefined,
      page: Number(sp.get("page") || 1),
      limit: Number(sp.get("limit") || 6),
    });
    return ok(data);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = requireUser(request, ["student"]);
    enforceRateLimit("publish", user.id, 20, 10 * 60_000);
    const data = createTask(getDb(), user, await readJson(request));
    return ok(data, 201);
  } catch (error) {
    return errorResponse(error);
  }
}
