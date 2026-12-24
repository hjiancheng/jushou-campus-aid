import type { NextRequest } from "next/server";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/auth";
import { errorResponse, ok, readJson } from "@/lib/server/http";
import { getChatRoom, listMessages, markMessagesRead, sendMessage } from "@/lib/server/domain";
import { enforceRateLimit } from "@/lib/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, context: Ctx) {
  try {
    const user = requireUser(request);
    const { id } = await context.params;
    return ok(getChatRoom(getDb(), user.id, id));
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest, context: Ctx) {
  try {
    const user = requireUser(request, ["student"]);
    const { id } = await context.params;
    const body = await readJson(request);
    if (body && typeof body === "object" && (body as { action?: string }).action === "read") {
      return ok(markMessagesRead(getDb(), user.id, id, body));
    }
    if (body && typeof body === "object" && (body as { action?: string }).action === "send") {
      enforceRateLimit("chat-send", user.id, 40, 60_000);
      return ok({ message: sendMessage(getDb(), user, id, body) }, 201);
    }
    return ok({ messages: listMessages(getDb(), user.id, id), currentUserId: user.id });
  } catch (error) {
    return errorResponse(error);
  }
}
