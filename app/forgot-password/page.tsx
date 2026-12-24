"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Mail, ShieldCheck } from "lucide-react";
import { AuthAside } from "@/components/AuthAside";
import { Alert, Button, Field, Input } from "@/components/ui";
import { ApiError, post } from "@/lib/client/api";

interface ForgotResult {
  sent: true;
  mailConfigured: boolean;
  demoUrl: string | null;
}

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<ForgotResult | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("请输入有效的邮箱地址");
      return;
    }
    setLoading(true);
    try {
      const data = await post<ForgotResult>("/api/auth/forgot", { email: email.trim() });
      setResult(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "暂时无法发送重置说明，请稍后再试");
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
            <Mail size={24} />
          </div>
          <h1 className="mt-5 font-serif text-[34px] font-bold tracking-tight text-ink">找回密码</h1>
          <p className="mt-3 text-sm leading-relaxed text-muted">输入注册时使用的邮箱，我们会生成一条 30 分钟内有效的一次性重置链接。</p>

          {!result ? (
            <form onSubmit={submit} className="mt-8 space-y-5" noValidate>
              {error ? <Alert tone="danger">{error}</Alert> : null}
              <Field label="注册邮箱" htmlFor="email">
                <div className="relative">
                  <Mail size={17} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-subtle" />
                  <Input id="email" name="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="例如 lin@campus.demo" className="pl-11" />
                </div>
              </Field>
              <Button type="submit" size="lg" loading={loading} className="w-full justify-between px-6">
                <span>{loading ? "正在处理…" : "获取重置链接"}</span>
                {!loading ? <ArrowRight size={18} /> : null}
              </Button>
            </form>
          ) : (
            <div className="mt-8 space-y-4">
              <Alert tone="good">
                <span className="flex gap-2"><ShieldCheck size={18} className="mt-0.5 shrink-0" /> 请求已受理。为保护账号，无论邮箱是否注册都会显示同样的提示。</span>
              </Alert>
              {result.demoUrl ? (
                <div className="rounded-2xl border border-brand/20 bg-mist p-5">
                  <p className="text-sm font-semibold text-ink">本地演示模式 · 一次性重置入口</p>
                  <p className="mt-2 text-xs leading-relaxed text-muted">
                    当前环境未配置邮件发送服务。为了让找回密码流程可以在本地完整走通，重置链接直接展示在这里；配置 RESEND_API_KEY 后，链接会改为发送到注册邮箱，不在页面显示。
                  </p>
                  <Link href={result.demoUrl.replace(/^https?:\/\/[^/]+/, "")} className="mt-4 inline-flex min-h-12 w-full items-center justify-between rounded-xl bg-brand px-5 text-sm font-semibold text-white transition hover:bg-brand-dark">
                    打开重置密码页面 <ArrowRight size={17} />
                  </Link>
                </div>
              ) : result.mailConfigured ? (
                <Alert tone="info">重置链接已发送到 <strong>{email.trim()}</strong>，请查收邮件并在 30 分钟内完成设置。</Alert>
              ) : (
                <Alert tone="warn">当前部署没有配置邮件服务，无法发送重置邮件。请联系平台运营，或由管理员配置 RESEND_API_KEY 后重试。</Alert>
              )}
              <button type="button" onClick={() => setResult(null)} className="text-sm font-semibold text-brand hover:underline">换一个邮箱重新获取</button>
            </div>
          )}

          <p className="mt-8 text-xs leading-relaxed text-subtle">课程演示账号：lin@campus.demo / ops@campus.demo，密码均为 Jushou2026!。仅在本地演示可跳过真实邮件验证。</p>
        </div>
      </main>
    </div>
  );
}
