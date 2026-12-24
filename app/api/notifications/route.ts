import type { NextRequest } from "next/server";
import { getDb } from "@/lib/server/db";
import { requireUser } from "@/lib/server/auth";
import { errorResponse, ok } from "@/lib/server/http";
import { listNotifications, markNotificationsRead } from "@/lib/server/domain";
import { markReadSchema } from "@/lib/shared/schemas";
import { fail, readJson } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const user = requireUser(request);
    return ok(listNotifications(getDb(), user.id));
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = requireUser(request);
    const db = getDb();
    const body = await readJson(request).catch(() => ({}));
    if (body && typeof body === "object" && "notificationId" in body) {
      const { notificationId } = body as { notificationId: unknown };
      if (typeof notificationId !== "string") return fail("INVALID_INPUT", "通知编号不正确", 400);
      db.prepare("UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ? AND read_at IS NULL").run(new Date().toISOString(), notificationId, user.id);
      return ok({ read: true });
    }
    markNotificationsRead(db, user.id);
    return ok({ read: true });
  } catch (error) {
    return errorResponse(error);
  }
}
