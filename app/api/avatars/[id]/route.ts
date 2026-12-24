import type { NextRequest } from "next/server";
import { getDb } from "@/lib/server/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: NextRequest, context: Ctx) {
  const { id } = await context.params;
  const row = getDb().prepare("SELECT mime,data,updated_at FROM user_avatars WHERE user_id=?").get(id) as
    | { mime: string; data: Uint8Array; updated_at: string }
    | undefined;
  if (!row) return new Response("头像不存在", { status: 404, headers: { "Cache-Control": "no-store" } });
  return new Response(new Uint8Array(row.data), {
    status: 200,
    headers: {
      "Content-Type": row.mime,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Length": String(row.data.byteLength),
    },
  });
}
