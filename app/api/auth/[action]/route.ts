import type { NextRequest } from "next/server";
import { forgotPasswordSchema, loginSchema, registerSchema, resetPasswordSchema } from "@/lib/shared/schemas";
import { getDb } from "@/lib/server/db";
import { errorResponse, fail, ok, readJson } from "@/lib/server/http";
import { enforceRateLimit, getClientKey } from "@/lib/server/rate-limit";
import {
  attachSessionCookie, authenticate, clearSessionCookie, createPasswordReset, createSession, destroySession,
  registerUser, requireUser, resetPasswordWithToken, toPublicUser,
} from "@/lib/server/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ action: string }> };

export async function GET(request: NextRequest, context: Ctx) {
  try {
    const { action } = await context.params;
    if (action !== "me") return fail("NOT_FOUND", "接口不存在", 404);
    const user = requireUser(request);
    return ok({ user });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest, context: Ctx) {
  try {
    const { action } = await context.params;
    const db = getDb();
    if (action === "login") {
      const input = loginSchema.parse(await readJson(request));
      const ip = getClientKey(request);
      enforceRateLimit("login-identifier", `${ip}|${input.identifier.trim().toLowerCase()}`, 20, 10 * 60_000);
      enforceRateLimit("login-ip", ip, 80, 10 * 60_000);
      const row = authenticate(db, input.identifier, input.password);
      const session = createSession(db, row.id);
      return attachSessionCookie(ok({ user: toPublicUser(row) }), session.token, session.expiresAt);
    }
    if (action === "register") {
      const input = registerSchema.parse(await readJson(request));
      enforceRateLimit("register-ip", getClientKey(request), 10, 60 * 60_000);
      const user = registerUser(db, input);
      const session = createSession(db, user.id);
      return attachSessionCookie(ok({ user }, 201), session.token, session.expiresAt);
    }
    if (action === "logout") {
      destroySession(request, db);
      return clearSessionCookie(ok({ loggedOut: true }));
    }
    if (action === "forgot") {
      const input = forgotPasswordSchema.parse(await readJson(request));
      enforceRateLimit("forgot", `${getClientKey(request)}|${input.email.toLowerCase()}`, 8, 15 * 60_000);
      const result = await createPasswordReset(db, input.email, request.nextUrl.origin);
      return ok(result);
    }
    if (action === "reset") {
      const input = resetPasswordSchema.parse(await readJson(request));
      enforceRateLimit("reset", getClientKey(request), 20, 15 * 60_000);
      resetPasswordWithToken(db, input.token, input.password);
      return ok({ reset: true });
    }
    return fail("NOT_FOUND", "接口不存在", 404);
  } catch (error) {
    return errorResponse(error);
  }
}
