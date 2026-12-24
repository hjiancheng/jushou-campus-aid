import type { NextRequest } from "next/server";
import { avatarUrlFor, requireUser } from "@/lib/server/auth";
import { getDb, nowIso } from "@/lib/server/db";
import { AppError, errorResponse, ok } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 2 * 1024 * 1024;

function sniffImage(bytes: Uint8Array): "image/png" | "image/jpeg" | "image/webp" | null {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
    && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
    && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return "image/webp";
  return null;
}

export async function PUT(request: NextRequest) {
  try {
    const user = requireUser(request);
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      throw new AppError(400, "INVALID_FORM", "请选择一张图片作为头像");
    }
    const value = form.get("avatar");
    if (!value || typeof value === "string") throw new AppError(400, "AVATAR_REQUIRED", "请选择一张图片作为头像");
    if (value.size === 0) throw new AppError(400, "AVATAR_EMPTY", "图片内容为空，请重新选择");
    if (value.size > MAX_BYTES) throw new AppError(413, "AVATAR_TOO_LARGE", "头像图片请控制在 2MB 以内");
    const bytes = new Uint8Array(await value.arrayBuffer());
    const mime = sniffImage(bytes);
    if (!mime) throw new AppError(400, "AVATAR_TYPE", "仅支持 PNG、JPG 或 WebP 图片");
    const now = nowIso();
    getDb().prepare(
      `INSERT INTO user_avatars(user_id,mime,size,data,updated_at) VALUES (?,?,?,?,?)
       ON CONFLICT(user_id) DO UPDATE SET mime=excluded.mime,size=excluded.size,data=excluded.data,updated_at=excluded.updated_at`,
    ).run(user.id, mime, bytes.byteLength, bytes, now);
    return ok({ avatarUrl: avatarUrlFor(user.id, 1, now) });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const user = requireUser(request);
    getDb().prepare("DELETE FROM user_avatars WHERE user_id=?").run(user.id);
    return ok({ avatarUrl: null });
  } catch (error) {
    return errorResponse(error);
  }
}
