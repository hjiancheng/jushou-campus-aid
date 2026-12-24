import { NextResponse } from "next/server";
import { ZodError } from "zod";

export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public fieldErrors?: Record<string, string[] | undefined>,
    public retryAfterSeconds?: number,
  ) {
    super(message);
  }
}

export function ok<T>(data: T, status = 200): NextResponse {
  return NextResponse.json({ ok: true, data }, { status });
}

export function fail(code: string, message: string, status = 400, fieldErrors?: Record<string, string[] | undefined>) {
  return NextResponse.json({ ok: false, code, message, fieldErrors }, { status });
}

export function errorResponse(error: unknown): NextResponse {
  if (error instanceof AppError) {
    const response = fail(error.code, error.message, error.status, error.fieldErrors);
    if (error.retryAfterSeconds) response.headers.set("Retry-After", String(error.retryAfterSeconds));
    return response;
  }
  if (error instanceof ZodError) {
    const flattened = error.flatten();
    return fail("VALIDATION_ERROR", "请检查填写内容", 422, flattened.fieldErrors as Record<string, string[]>);
  }
  console.error("[api] unexpected error", error instanceof Error ? error.message : "unknown");
  return fail("INTERNAL_ERROR", "服务暂时不可用，请稍后再试", 500);
}

export function zodFieldErrors(error: ZodError): Record<string, string[] | undefined> {
  return error.flatten().fieldErrors as Record<string, string[] | undefined>;
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new AppError(400, "INVALID_JSON", "请求内容格式不正确");
  }
}
