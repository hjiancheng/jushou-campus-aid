"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, Eye, EyeOff, Lock, UserRound } from "lucide-react";
import { AuthAside } from "@/components/AuthAside";
import { Alert, Button, Field, Input } from "@/components/ui";
import { ApiError, post } from "@/lib/client/api";
import type { User } from "@/lib/shared/types";

export default function LoginPage() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [entering, setEntering] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    if (!identifier.trim() || !password) { setError("请输入账号和密码"); return; }
    setLoading(true);
    try {
      const data = await post<{ user: User }>("/api/auth/login", { identifier: identifier.trim(), password });
      setLoading(false);
      setEntering(true);
      window.setTimeout(() => {
        router.replace(data.user.role === "operator" ? "/ops" : "/hall");
      }, 760);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "登录失败，请稍后再试");
      setLoading(false);
    }
  };

  const fillDemo = (kind: "student" | "operator") => {
    setIdentifier(kind === "operator" ? "ops@campus.demo" : "lin@campus.demo");
    setPassword("Jushou2026!");
    setError("");
  };

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[1.04fr_0.96fr]">
      <AuthAside />
      <main className="relative flex min-h-[calc(100vh-330px)] items-center justify-center overflow-hidden bg-[#f8f6f0] px-5 pb-12 pt-20 sm:px-10 sm:pb-16 sm:pt-24 lg:min-h-screen lg:px-16 lg:py-16">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <div className="absolute -right-20 top-16 h-[330px] w-[330px] rounded-full bg-[#e5ecfa] opacity-85 blur-3xl" />
          <div className="landing-dots absolute inset-0 opacity-35 [mask-image:radial-gradient(ellipse_at_80%_10%,black,transparent_65%)]" />
          <div className="absolute bottom-[14%] left-[8%] h-3 w-3 rounded-full bg-[#ecb43e]/80" />
        </div>

        <Link
          href="/"
          className="absolute left-5 top-5 z-10 inline-flex min-h-11 items-center gap-2 rounded-full border border-[#17254a]/10 bg-white/70 px-4 text-[12.5px] font-semibold text-muted shadow-sm backdrop-blur transition hover:border-brand/25 hover:bg-white hover:text-brand sm:left-8 sm:top-8 lg:left-10 lg:top-10"
        >
          <ArrowLeft size={15} /> 返回首页
        </Link>

        <div className="login-panel relative z-10 w-full max-w-[460px]">
          {entering ? (
            <div className="login-success-overlay absolute inset-0 z-20 flex flex-col items-center justify-center rounded-[34px] bg-white/95 text-center backdrop-blur-sm" role="status" aria-live="polite">
              <span className="login-success-ring grid h-20 w-20 place-items-center rounded-full bg-brand text-white shadow-[0_18px_40px_-16px_rgba(27,77,186,0.75)]">
                <Check size={38} strokeWidth={3} className="login-success-check" />
              </span>
              <p className="mt-5 font-serif text-2xl font-bold text-ink">登录成功</p>
              <p className="mt-1.5 text-sm text-muted">正在为你打开互助大厅…</p>
            </div>
          ) : null}

          <div className="rounded-[34px] border border-[#e7e0d3] bg-white/90 p-6 shadow-[0_38px_90px_-58px_rgba(13,29,61,0.5)] backdrop-blur-xl sm:p-9">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <span className="rounded-full border border-[#17254a]/10 px-3 py-1.5 text-[11px] font-semibold tracking-wide text-muted">登录 / LOGIN</span>
              <span className="flex items-center gap-1 text-xs text-subtle">
                还没账号？
                <Link href="/register" className="inline-flex min-h-11 items-center px-1 font-semibold text-brand hover:underline">创建账号</Link>
              </span>
            </div>

            <h2 className="mt-4 font-serif text-[34px] font-bold tracking-tight text-ink">欢迎回来</h2>
            <p className="mt-2.5 text-sm leading-relaxed text-muted">登录你的举手账号，继续那些还没说出口的小事。</p>

            <form onSubmit={submit} className="mt-7 space-y-5" noValidate>
              {error ? <Alert tone="danger">{error}</Alert> : null}
              <Field label="邮箱或学号" htmlFor="identifier">
                <div className="relative">
                  <UserRound size={17} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-subtle" />
                  <Input id="identifier" name="identifier" autoComplete="username" value={identifier} onChange={(e) => setIdentifier(e.target.value)} placeholder="输入邮箱或学号" className="pl-11" />
                </div>
              </Field>
              <Field label="密码" htmlFor="password">
                <div className="relative">
                  <Lock size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-subtle" />
                  <Input id="password" name="password" type={show ? "text" : "password"} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="输入密码" className="pl-11 pr-11" />
                  <button type="button" onClick={() => setShow((v) => !v)} className="absolute right-0.5 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-lg text-subtle hover:bg-paper hover:text-ink" aria-label={show ? "隐藏密码" : "显示密码"}>
                    {show ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </Field>
              <div className="-mt-2 flex justify-end">
                <Link href="/forgot-password" className="inline-flex min-h-9 items-center text-xs font-semibold text-brand hover:underline">
                  忘记密码？通过邮箱找回
                </Link>
              </div>
              <Button type="submit" size="lg" loading={loading} disabled={entering} className={`login-submit mt-1 w-full justify-between px-6 ${loading ? "is-loading" : ""}`}>
                <span>{loading ? "正在登录…" : "登录"}</span>
                {!loading ? <ArrowRight size={18} /> : null}
              </Button>
            </form>

            <div className="mt-6 rounded-2xl border border-[#ece6da] bg-[#f8f6f0] p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-ink">课程演示账号</p>
                <span className="text-[11px] text-subtle">密码均为 Jushou2026!</span>
              </div>
              <p className="mt-1 text-[11px] leading-5 text-subtle">点击下方按钮自动填入演示账号，再点“登录”即可进入真实的互助大厅或运营台。</p>
              <div className="mt-3 grid grid-cols-1 gap-2.5 min-[420px]:grid-cols-2">
                <button type="button" onClick={() => fillDemo("student")} className="login-demo-card min-h-11 rounded-xl border border-[#e3dccf] bg-white px-3 py-2.5 text-left text-xs transition hover:-translate-y-0.5 hover:border-brand/35 hover:shadow-sm">
                  <span className="block font-semibold text-ink">学生 · 林小满</span>
                  <span className="mt-0.5 block text-[11px] text-subtle">发求助 / 参与结伴</span>
                </button>
                <button type="button" onClick={() => fillDemo("operator")} className="login-demo-card min-h-11 rounded-xl border border-[#e3dccf] bg-white px-3 py-2.5 text-left text-xs transition hover:-translate-y-0.5 hover:border-brand/35 hover:shadow-sm">
                  <span className="block font-semibold text-ink">运营 · 苏老师</span>
                  <span className="mt-0.5 block text-[11px] text-subtle">审核任务 / 查看日志</span>
                </button>
              </div>
            </div>
          </div>

          <p className="mt-6 text-center text-[11px] leading-relaxed text-[#8a7f6d]">平台仅提供无偿校园互助信息撮合，不设交易、借贷与资金往来。</p>
        </div>
      </main>
    </div>
  );
}
