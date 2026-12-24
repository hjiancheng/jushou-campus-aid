"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { AuthAside } from "@/components/AuthAside";
import { Alert, Button, Field, Input } from "@/components/ui";
import { ApiError, post } from "@/lib/client/api";
import type { User } from "@/lib/shared/types";

export default function RegisterPage() {
  const router = useRouter();
  const [form, setForm] = useState({ name: "", studentNo: "", email: "", password: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const set = (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: event.target.value });

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    const next: Record<string, string> = {};
    if (form.name.trim().length < 2) next.name = "姓名至少 2 个字";
    if (!/^\d{6,12}$/.test(form.studentNo.trim())) next.studentNo = "请输入 6–12 位数字学号";
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) next.email = "邮箱格式不正确";
    if (form.password.length < 8) next.password = "密码至少 8 位";
    setErrors(next);
    if (Object.keys(next).length) return;
    setLoading(true);
    try {
      await post<{ user: User }>("/api/auth/register", { ...form, name: form.name.trim(), studentNo: form.studentNo.trim(), email: form.email.trim().toLowerCase() });
      router.replace("/hall");
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        const fields: Record<string, string> = {};
        for (const [key, value] of Object.entries(err.fieldErrors ?? {})) if (value?.[0]) fields[key] = value[0];
        setErrors(fields);
      } else setError("注册失败，请稍后再试");
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[1.04fr_0.96fr]">
      <AuthAside />
      <main className="flex items-center justify-center bg-white px-5 py-8 sm:px-10 sm:py-12 lg:px-16">
        <div className="w-full max-w-[420px]">
          <div className="mb-5 flex items-center justify-between sm:mb-8">
            <Link href="/login" className="inline-flex min-h-11 items-center gap-1.5 px-1 text-xs font-medium text-muted hover:text-brand"><ArrowLeft size={14} /> 返回登录</Link>
            <span className="flex items-center gap-1 text-xs text-subtle">已有账号？ <Link href="/login" className="inline-flex min-h-11 items-center px-1 font-semibold text-brand hover:underline">去登录</Link></span>
          </div>
          <h2 className="font-serif text-[34px] font-bold tracking-tight text-ink">加入举手</h2>
          <p className="mt-3 text-sm leading-relaxed text-muted">用校园身份加入，让举手求助和举手帮忙都更有分寸、更可信。</p>
          <form onSubmit={submit} className="mt-7 space-y-4" noValidate>
            {error ? <Alert tone="danger">{error}</Alert> : null}
            <Field label="姓名" htmlFor="name" error={errors.name} required>
              <Input id="name" name="name" autoComplete="name" placeholder="例如：林小满" value={form.name} onChange={set("name")} />
            </Field>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="学号" htmlFor="studentNo" error={errors.studentNo} required>
                <Input id="studentNo" name="studentNo" inputMode="numeric" placeholder="10 位学号" value={form.studentNo} onChange={set("studentNo")} />
              </Field>
              <Field label="邮箱" htmlFor="email" error={errors.email} required>
                <Input id="email" name="email" type="email" autoComplete="email" placeholder="name@campus.edu" value={form.email} onChange={set("email")} />
              </Field>
            </div>
            <Field label="密码" htmlFor="password" hint="至少 8 位" error={errors.password} required>
              <Input id="password" name="password" type="password" autoComplete="new-password" placeholder="请设置登录密码" value={form.password} onChange={set("password")} />
            </Field>
            <p className="text-xs leading-relaxed text-subtle">注册即表示你愿意遵守无偿、尊重、边界清晰的校园互助约定。运营账号由系统初始化，不开放自助注册。</p>
            <Button type="submit" size="lg" loading={loading} className="mt-1 w-full">{loading ? "正在创建账号…" : "创建我的账号"}</Button>
          </form>
        </div>
      </main>
    </div>
  );
}
