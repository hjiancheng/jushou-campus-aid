import type { NextRequest } from "next/server";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/auth";
import { AppError, errorResponse, fail, ok, readJson } from "@/lib/server/http";
import {
  acceptTask, cancelTask, confirmTask, endTogetherTask, getChatRoom, joinTask,
  reportTask, sendMessage, submitTask, thankTask, withdrawTask,
} from "@/lib/server/domain";
import { enforceRateLimit } from "@/lib/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string; action: string }> };

export async function GET(request: NextRequest, context: Ctx) {
  try {
    const user = requireUser(request);
    const { id, action } = await context.params;
    if (action !== "messages") return fail("NOT_FOUND", "接口不存在", 404);
    const room = getChatRoom(getDb(), user.id, id);
    return ok({ ...room, messages: room.messages, currentUserId: user.id });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest, context: Ctx) {
  try {
    const user = requireUser(request, ["student"]);
    const { id, action } = await context.params;
    const db = getDb();
    switch (action) {
      case "accept": return ok(acceptTask(db, user, id));
      case "join": return ok(joinTask(db, user, id));
      case "withdraw": return ok(withdrawTask(db, user, id));
      case "submit": return ok(submitTask(db, user, id));
      case "confirm": return ok(confirmTask(db, user, id));
      case "end": return ok(endTogetherTask(db, user, id));
      case "cancel": return ok(cancelTask(db, user, id, await readJson(request)));
      case "messages": {
        enforceRateLimit("chat-send", user.id, 40, 60_000);
        return ok({ message: sendMessage(db, user, id, await readJson(request)) }, 201);
      }
      case "report": {
        enforceRateLimit("report", user.id, 10, 60 * 60_000);
        return ok(reportTask(db, user, id, await readJson(request)), 201);
      }
      case "thanks": return ok(thankTask(db, user, id, await readJson(request)), 201);
      default: return fail("NOT_FOUND", "接口不存在", 404);
    }
  } catch (error) {
    if (error instanceof SyntaxError) return errorResponse(new AppError(400, "INVALID_JSON", "请求内容格式不正确"));
    return errorResponse(error);
  }
}
