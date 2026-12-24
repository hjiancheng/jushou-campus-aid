import type { NextRequest } from "next/server";
import { profileSchema } from "@/lib/shared/schemas";
import { getSessionUser, requireUser } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { AppError, errorResponse, ok, readJson } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(request: NextRequest) {
  try {
    const user = requireUser(request);
    const input = profileSchema.parse(await readJson(request));
    const db = getDb();
    db.prepare("UPDATE users SET name=?, college=?, major=?, grade=?, campus=?, bio=? WHERE id=?").run(
      input.name, input.college, input.major, input.grade, input.campus, input.bio, user.id,
    );
    const updated = getSessionUser(request);
    if (!updated) throw new AppError(401, "UNAUTHENTICATED", "登录状态已失效，请重新登录");
    return ok({ user: updated });
  } catch (error) {
    return errorResponse(error);
  }
}
