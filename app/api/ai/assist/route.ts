import type { NextRequest } from "next/server";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/auth";
import { errorResponse, ok, readJson } from "@/lib/server/http";
import { assistWithAi } from "@/lib/server/ai";
import { enforceRateLimit } from "@/lib/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const user = requireUser(request, ["student"]);
    enforceRateLimit("ai-assist", user.id, 30, 10 * 60_000);
    const data = await assistWithAi(getDb(), user, await readJson(request));
    return ok(data);
  } catch (error) {
    return errorResponse(error);
  }
}
