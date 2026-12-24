import type { NextRequest, NextResponse } from "next/server";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { getDb } from "./db";
import { verifyPassword, hashPassword } from "./password";
import { AppError } from "./http";
import type { Role, User } from "@/lib/shared/types";

export const SESSION_COOKIE = "js_session";
const SESSION_DAYS = 14;

interface UserRow {
  id: string;
  name: string;
  email: string;
  student_no: string;
  role: Role;
  contact: string;
  password_hash: string;
  college: string;
  major: string;
  grade: string;
  campus: string;
  bio: string;
  has_avatar?: number;
  avatar_updated_at?: string | null;
}

export function avatarUrlFor(userId: string, hasAvatar: number | boolean | null | undefined, updatedAt?: string | null): string | null {
  if (!hasAvatar) return null;
  return `/api/avatars/${encodeURIComponent(userId)}?v=${encodeURIComponent(updatedAt ?? "")}`;
}

export function toPublicUser(
  row: Pick<UserRow, "id" | "name" | "email" | "student_no" | "role" | "contact" | "college" | "major" | "grade" | "campus" | "bio" | "has_avatar" | "avatar_updated_at">,
): User {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    studentNo: row.student_no,
    role: row.role,
    contact: row.contact,
    college: row.college ?? "",
    major: row.major ?? "",
    grade: row.grade ?? "",
    campus: row.campus ?? "",
    bio: row.bio ?? "",
    avatarUrl: avatarUrlFor(row.id, row.has_avatar, row.avatar_updated_at),
  };
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function createSession(db: DatabaseSync, userId: string): { token: string; expiresAt: Date } {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400_000);
  db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(new Date().toISOString());
  db.prepare("INSERT INTO sessions(token_hash,user_id,expires_at,created_at) VALUES (?,?,?,?)").run(
    hashToken(token),
    userId,
    expiresAt.toISOString(),
    new Date().toISOString(),
  );
  return { token, expiresAt };
}

export function attachSessionCookie(response: NextResponse, token: string, expiresAt: Date): NextResponse {
  response.cookies.set({
    name: SESSION_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
    secure: process.env.COOKIE_SECURE === "true",
  });
  return response;
}

export function clearSessionCookie(response: NextResponse): NextResponse {
  response.cookies.set({
    name: SESSION_COOKIE,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
    secure: process.env.COOKIE_SECURE === "true",
  });
  return response;
}

export function getSessionUser(request: NextRequest): User | null {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const db = getDb();
  const row = db
    .prepare(
      `SELECT u.id,u.name,u.email,u.student_no,u.role,u.contact,u.password_hash,
              u.college,u.major,u.grade,u.campus,u.bio,
              EXISTS(SELECT 1 FROM user_avatars a WHERE a.user_id=u.id) AS has_avatar,
              (SELECT a.updated_at FROM user_avatars a WHERE a.user_id=u.id) AS avatar_updated_at
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?`,
    )
    .get(hashToken(token), new Date().toISOString()) as unknown as UserRow | undefined;
  return row ? toPublicUser(row) : null;
}

export function requireUser(request: NextRequest, roles?: Role[]): User {
  const user = getSessionUser(request);
  if (!user) throw new AppError(401, "UNAUTHENTICATED", "请先登录");
  if (roles && !roles.includes(user.role)) throw new AppError(403, "FORBIDDEN", "没有权限执行此操作");
  return user;
}

export function registerUser(
  db: DatabaseSync,
  input: { name: string; studentNo: string; email: string; password: string },
): User {
  const existing = db.prepare("SELECT id FROM users WHERE email = ? OR student_no = ?").get(input.email, input.studentNo);
  if (existing) throw new AppError(409, "ACCOUNT_EXISTS", "该邮箱或学号已注册");
  const id = randomUUID();
  db.prepare(
    "INSERT INTO users(id,name,email,student_no,password_hash,role,contact,created_at) VALUES (?,?,?,?,?,'student',?,?)",
  ).run(id, input.name, input.email, input.studentNo, hashPassword(input.password), `@${input.studentNo}`, new Date().toISOString());
  return {
    id, name: input.name, email: input.email, studentNo: input.studentNo, role: "student", contact: `@${input.studentNo}`,
    college: "", major: "", grade: "", campus: "", bio: "", avatarUrl: null,
  };
}

export function authenticate(db: DatabaseSync, identifier: string, password: string): UserRow {
  const row = db
    .prepare(
      `SELECT u.*,
              EXISTS(SELECT 1 FROM user_avatars a WHERE a.user_id=u.id) AS has_avatar,
              (SELECT a.updated_at FROM user_avatars a WHERE a.user_id=u.id) AS avatar_updated_at
       FROM users u WHERE lower(u.email) = lower(?) OR u.student_no = ?`,
    )
    .get(identifier, identifier) as unknown as UserRow | undefined;
  if (!row || !verifyPassword(password, row.password_hash)) {
    throw new AppError(401, "BAD_CREDENTIALS", "账号或密码不正确");
  }
  return row;
}

const RESET_MINUTES = 30;

export async function createPasswordReset(
  db: DatabaseSync,
  email: string,
  origin: string,
): Promise<{ sent: true; mailConfigured: boolean; demoUrl: string | null }> {
  const apiKey = process.env.RESEND_API_KEY || "";
  const user = db.prepare("SELECT id, name, email FROM users WHERE lower(email) = lower(?)").get(email) as
    | { id: string; name: string; email: string }
    | undefined;
  // 不论邮箱是否存在都返回同样的结果，避免账号枚举。
  if (!user) return { sent: true, mailConfigured: Boolean(apiKey), demoUrl: null };

  const token = randomBytes(32).toString("hex");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + RESET_MINUTES * 60_000);
  db.prepare("DELETE FROM password_resets WHERE user_id = ? AND (used_at IS NOT NULL OR expires_at <= ?)").run(
    user.id,
    now.toISOString(),
  );
  db.prepare("INSERT INTO password_resets(token_hash,user_id,expires_at,created_at) VALUES (?,?,?,?)").run(
    hashToken(token),
    user.id,
    expiresAt.toISOString(),
    now.toISOString(),
  );

  const resetUrl = `${origin.replace(/\/$/, "")}/reset-password?token=${token}`;
  if (apiKey) {
    const from = process.env.RESET_EMAIL_FROM || "举手校园互助 <onboarding@resend.dev>";
    let response: Response;
    try {
      response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from,
          to: [user.email],
          subject: "举手 · 重置你的登录密码",
          text: `${user.name}，你好：\n\n请在 ${RESET_MINUTES} 分钟内打开下面的链接设置新密码：\n${resetUrl}\n\n如果这不是你本人的操作，请忽略这封邮件。`,
        }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new AppError(502, "MAIL_UNAVAILABLE", "重置邮件暂时发送失败，请稍后再试");
    }
    if (!response.ok) throw new AppError(502, "MAIL_UNAVAILABLE", "重置邮件暂时发送失败，请稍后再试");
    return { sent: true, mailConfigured: true, demoUrl: null };
  }

  const allowDemo = process.env.DEMO_RESET === "true" || process.env.NODE_ENV !== "production";
  return { sent: true, mailConfigured: false, demoUrl: allowDemo ? resetUrl : null };
}

export function resetPasswordWithToken(db: DatabaseSync, token: string, newPassword: string): void {
  const now = new Date().toISOString();
  const row = db
    .prepare("SELECT user_id, expires_at FROM password_resets WHERE token_hash = ? AND used_at IS NULL")
    .get(hashToken(token)) as { user_id: string; expires_at: string } | undefined;
  if (!row || row.expires_at <= now) {
    throw new AppError(400, "RESET_INVALID", "重置链接无效或已过期，请重新获取");
  }
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(hashPassword(newPassword), row.user_id);
    db.prepare("UPDATE password_resets SET used_at = ? WHERE user_id = ? AND used_at IS NULL").run(now, row.user_id);
    db.prepare("DELETE FROM sessions WHERE user_id = ?").run(row.user_id);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function destroySession(request: NextRequest, db: DatabaseSync): void {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (token) db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(hashToken(token));
}
