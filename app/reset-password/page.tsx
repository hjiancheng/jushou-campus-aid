"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, CheckCircle2, KeyRound, Lock } from "lucide-react";
import { AuthAside } from "@/components/AuthAside";
import { Alert, Button, Field, Input } from "@/components/ui";
import { ApiError, post } from "@/lib/client/api";

export default function ResetPasswordPage() {
  const [token, setToken] = useState("");
  const [ready, setReady] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => {
    setToken(new URLSearchParams(window.location.search).get("token") || "");
    setReady(true);
  }, []);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    if (password.length < 8) { setError("新密码至少需要 8 位"); return; }
    if (password !== confirm) { setError("两次输入的新密码不一致"); return; }
    setLoading(true);
    try {
      await post("/api/auth/reset", { token, password });
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "重置失败，请稍后再试");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[1.04fr_0.96fr]">
      <AuthAside />
      <main className="flex items-center justify-center bg-white px-5 py-8 sm:px-10 sm:py-12 lg:px-16">
        <div className="w-full max-w-[440px]">
          <Link href="/login" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-muted transition hover:text-brand">
            <ArrowLeft size={17} /> 返回登录
          </Link>
          <div className="mt-8 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft text-brand">
            {done ? <CheckCircle2 size={25} /> : <KeyRound size={24} />}
          </div>
          <h1 className="mt-5 font-serif text-[34px] font-bold tracking-tight text-ink">{done ? "密码已重置" : "设置新密码"}</h1>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            {done ? "旧登录会话已经全部失效。请使用新密码重新登录。" : "新密码设置成功后，该重置链接立即失效，其他设备上的登录会话也会全部退出。"}
          </p>

          {!ready ? (
            <p className="mt-8 text-sm text-muted">正在读取重置链接…</p>
          ) : done ? (
            <Link href="/login" className="mt-8 inline-flex min-h-12 w-full items-center justify-between rounded-xl bg-brand px-5 text-sm font-semibold text-white transition hover:bg-brand-dark">
              去登录 <ArrowRight size={17} />
            </Link>
          ) : !token ? (
            <div className="mt-8 space-y-4">
              <Alert tone="warn">没有发现有效的重置凭证，请重新获取重置链接。</Alert>
              <Link href="/forgot-password" className="inline-flex min-h-11 items-center font-semibold text-brand hover:underline">重新获取重置链接</Link>
            </div>
          ) : (
            <form onSubmit={submit} className="mt-8 space-y-5" noValidate>
              {error ? <Alert tone="danger">{error}</Alert> : null}
              <Field label="新密码" htmlFor="password" hint="至少 8 位">
                <div className="relative">
                  <Lock size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-subtle" />
                  <Input id="password" name="password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="输入新密码" className="pl-11" />
                </div>
              </Field>
              <Field label="确认新密码" htmlFor="confirm">
                <div className="relative">
                  <Lock size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-subtle" />
                  <Input id="confirm" name="confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="再次输入新密码" className="pl-11" />
                </div>
              </Field>
              <Button type="submit" size="lg" loading={loading} className="w-full justify-between px-6">
                <span>{loading ? "正在保存…" : "确认重置密码"}</span>
                {!loading ? <ArrowRight size={18} /> : null}
              </Button>
            </form>
          )}

          {!done && error ? (
            <p className="mt-4 text-xs text-muted">链接已过期？<Link href="/forgot-password" className="ml-1 font-semibold text-brand hover:underline">重新获取</Link></p>
          ) : null}
        </div>
      </main>
    </div>
  );
}
