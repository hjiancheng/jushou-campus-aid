import { getDb } from "@/lib/server/db";
import { ok } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const db = getDb();
  db.prepare("SELECT 1 AS ok").get();
  return ok({ status: "ok", database: "ok", aiConfigured: Boolean(process.env.AI_API_KEY?.trim()), time: new Date().toISOString() });
}
