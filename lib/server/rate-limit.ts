import { AppError } from "./http";

interface WindowState {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, WindowState>();
let callsSinceSweep = 0;

function sweep(now: number) {
  callsSinceSweep += 1;
  if (callsSinceSweep < 200) return;
  callsSinceSweep = 0;
  for (const [key, state] of buckets) {
    if (state.resetAt <= now) buckets.delete(key);
  }
}

/**
 * 单例进程内固定窗口限流。课程项目为单实例 SQLite 部署，因此不引入额外存储；
 * 多实例部署时需改为共享存储（如 Redis）。使用前先规范化 key，避免空格/大小写绕过。
 */
export function enforceRateLimit(bucket: string, key: string, limit: number, windowMs: number): void {
  const now = Date.now();
  sweep(now);
  const storageKey = `${bucket}:${key}`;
  const existing = buckets.get(storageKey);
  const state = existing && existing.resetAt > now ? existing : { count: 0, resetAt: now + windowMs };
  state.count += 1;
  buckets.set(storageKey, state);
  if (state.count > limit) {
    const retryAfterSeconds = Math.max(1, Math.ceil((state.resetAt - now) / 1000));
    const message = bucket.startsWith("login")
      ? `登录尝试过于频繁，请 ${retryAfterSeconds} 秒后再试。`
      : `操作过于频繁，请 ${retryAfterSeconds} 秒后再试。`;
    throw new AppError(429, "RATE_LIMITED", message, undefined, retryAfterSeconds);
  }
}

export function resetRateLimitsForTests(): void {
  buckets.clear();
  callsSinceSweep = 0;
}

export function getClientKey(request: Request): string {
  if (process.env.TRUST_PROXY === "true") {
    const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
    if (forwarded) return forwarded.slice(0, 96);
    const realIp = request.headers.get("x-real-ip")?.trim();
    if (realIp) return realIp.slice(0, 96);
  }
  return "direct";
}
