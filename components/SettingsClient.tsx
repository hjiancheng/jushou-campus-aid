"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Camera, CheckCircle2, IdCard, LockKeyhole, Mail, RotateCcw, Save, Trash2, Upload } from "lucide-react";
import { useShell } from "@/components/AppShell";
import { Alert, Avatar, Button, inputClass, Textarea } from "@/components/ui";
import { api, ApiError } from "@/lib/client/api";
import { cn } from "@/lib/client/cn";
import type { User } from "@/lib/shared/types";

type ProfileForm = {
  name: string;
  college: string;
  major: string;
  grade: string;
  campus: string;
  bio: string;
};

const EMPTY_FORM: ProfileForm = { name: "", college: "", major: "", grade: "", campus: "", bio: "" };

function formFromUser(user: User): ProfileForm {
  return {
    name: user.name ?? "",
    college: user.college ?? "",
    major: user.major ?? "",
    grade: user.grade ?? "",
    campus: user.campus ?? "",
    bio: user.bio ?? "",
  };
}

function announceProfileChange() {
  window.dispatchEvent(new Event("jushou:profile"));
}

const GRADE_OPTIONS = ["2021 级", "2022 级", "2023 级", "2024 级", "2025 级", "2026 级", "其他"];

export function SettingsClient() {
  const user = useShell();
  const [form, setForm] = useState<ProfileForm>(() => formFromUser(user));
  const [saved, setSaved] = useState<ProfileForm>(() => formFromUser(user));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[] | undefined>>({});
  const [notice, setNotice] = useState("");

  const [avatarUrl, setAvatarUrl] = useState<string | null>(user.avatarUrl ?? null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setForm(formFromUser(user));
    setSaved(formFromUser(user));
    setAvatarUrl(user.avatarUrl ?? null);
  }, [user]);

  useEffect(() => () => {
    if (avatarPreview?.startsWith("blob:")) URL.revokeObjectURL(avatarPreview);
  }, [avatarPreview]);

  const dirty = (Object.keys(form) as (keyof ProfileForm)[]).some((key) => form[key].trim() !== (saved[key] ?? "").trim());
  const shownAvatar = avatarPreview ?? avatarUrl;
  const roleLabel = user.role === "operator" ? "运营审核员" : "在校同学";
  const subline = [form.college, form.major, form.grade].filter(Boolean).join(" · ") || "还未填写学院、专业与年级";

  const setField = (key: keyof ProfileForm, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
    setNotice("");
    if (error) setError("");
    if (fieldErrors[key]?.length) setFieldErrors((current) => ({ ...current, [key]: undefined }));
  };

  const saveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving || !dirty) return;
    setSaving(true);
    setError("");
    setFieldErrors({});
    setNotice("");
    try {
      const result = await api<{ user: User }>("/api/me/profile", {
        method: "PATCH",
        body: JSON.stringify(Object.fromEntries((Object.keys(form) as (keyof ProfileForm)[]).map((key) => [key, form[key].trim()]))),
      });
      const next = formFromUser(result.user);
      setForm(next);
      setSaved(next);
      setAvatarUrl(result.user.avatarUrl ?? avatarUrl);
      setNotice("资料已保存，新的头像和资料会同步显示在任务、伙伴名单与消息里。");
      announceProfileChange();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setFieldErrors(err.fieldErrors ?? {});
      } else {
        setError("保存失败，请检查网络后重试。");
      }
    } finally {
      setSaving(false);
    }
  };

  const resetForm = () => {
    setForm(saved);
    setError("");
    setFieldErrors({});
    setNotice("");
  };

  const chooseAvatar = async (file: File | undefined) => {
    setAvatarError("");
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setAvatarError("请选择 JPG、PNG 或 WebP 格式的图片。");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setAvatarError("头像图片不能超过 2MB，请先压缩后再上传。");
      return;
    }
    const localPreview = URL.createObjectURL(file);
    setAvatarPreview(localPreview);
    setAvatarBusy(true);
    setNotice("");
    try {
      const body = new FormData();
      body.append("avatar", file);
      const result = await api<{ avatarUrl: string | null }>("/api/me/avatar", { method: "PUT", body });
      setAvatarUrl(result.avatarUrl ?? null);
      setAvatarPreview(null);
      setNotice("头像已更新，新的头像会在全站同步显示。");
      announceProfileChange();
    } catch (err) {
      URL.revokeObjectURL(localPreview);
      setAvatarPreview(null);
      setAvatarError(err instanceof ApiError ? err.message : "头像上传失败，请稍后重试。");
    } finally {
      setAvatarBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const removeAvatar = async () => {
    if (avatarBusy) return;
    setAvatarBusy(true);
    setAvatarError("");
    setNotice("");
    try {
      await api<{ ok: true }>("/api/me/avatar", { method: "DELETE" });
      setAvatarUrl(null);
      setAvatarPreview(null);
      setNotice("已移除自定义头像，恢复为姓名首字头像。");
      announceProfileChange();
    } catch (err) {
      setAvatarError(err instanceof ApiError ? err.message : "移除头像失败，请稍后重试。");
    } finally {
      setAvatarBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1040px] pb-8">
      <Link href="/hall" className="inline-flex items-center gap-1.5 text-xs font-medium text-muted transition hover:text-brand">
        <ArrowLeft size={14} /> 返回互助大厅
      </Link>
      <div className="mt-5">
        <p className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.18em] text-brand"><span className="h-px w-6 bg-brand" /> PROFILE &amp; SETTINGS</p>
        <h1 className="mt-2 font-serif text-[32px] font-bold tracking-tight text-ink md:text-[40px]">个人资料与设置</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">让同学认识你，也让每一次举手更放心。这里填写的头像与资料会显示在任务详情、伙伴名单和任务沟通里。</p>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)] lg:items-start">
        <aside className="rounded-3xl border border-line bg-[linear-gradient(155deg,#f7f9ff_0%,#eef3ff_54%,#fbfcff_100%)] p-6">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[11px] font-semibold tracking-[0.14em] text-brand">同学眼中的你</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-white/85 px-2.5 py-1 text-[10px] font-medium text-muted shadow-sm"><IdCard size={12} /> 公开资料预览</span>
          </div>

          <div className="mt-7 flex flex-col items-center text-center">
            <div className="relative">
              <div className="rounded-full bg-white p-1.5 shadow-[0_18px_38px_-20px_rgba(27,77,186,0.45)]">
                <Avatar name={form.name || user.name} src={shownAvatar} size="xl" />
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={avatarBusy}
                className="absolute bottom-0 right-0 grid h-9 w-9 place-items-center rounded-full border-2 border-white bg-brand text-white shadow-md transition hover:bg-brand-dark disabled:opacity-60"
                aria-label="上传头像"
                title="上传头像"
              >
                <Camera size={16} />
              </button>
            </div>
            <h2 className="mt-4 text-xl font-bold tracking-tight text-ink">{form.name.trim() || "你的昵称"}</h2>
            <p className="mt-1 text-[11px] font-medium text-brand">{roleLabel}</p>
            <p className="mt-2 min-h-[20px] text-xs leading-relaxed text-muted">{subline}</p>
            {form.campus ? <p className="mt-1 text-[11px] text-subtle">{form.campus}</p> : null}
            {form.bio ? <p className="mt-3 line-clamp-3 text-xs leading-relaxed text-muted">“{form.bio}”</p> : null}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            aria-label="选择头像图片"
            onChange={(event) => void chooseAvatar(event.target.files?.[0])}
          />
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
            <Button type="button" variant="outline" size="sm" loading={avatarBusy} onClick={() => fileInputRef.current?.click()}>
              {!avatarBusy ? <Upload size={14} /> : null} {avatarUrl ? "更换头像" : "上传头像"}
            </Button>
            {avatarUrl ? (
              <Button type="button" variant="ghost" size="sm" disabled={avatarBusy} onClick={() => void removeAvatar()} className="text-muted hover:text-danger">
                <Trash2 size={14} /> 移除
              </Button>
            ) : null}
          </div>
          <p className="mt-3 text-center text-[11px] leading-relaxed text-subtle">支持 JPG、PNG、WebP，单张不超过 2MB。<br />建议选择清晰的正方形图片，上传后全站同步。</p>
          {avatarError ? <Alert tone="danger" className="mt-4 text-xs">{avatarError}</Alert> : null}

          <div className="mt-6 space-y-2.5 border-t border-[#d9e3f7] pt-5 text-xs">
            <p className="flex items-center gap-2 text-muted"><Mail size={14} className="text-brand" /> 登录邮箱 <span className="ml-auto max-w-[170px] truncate text-ink">{user.email}</span></p>
            <p className="flex items-center gap-2 text-muted"><IdCard size={14} className="text-brand" /> {user.role === "operator" ? "运营工号" : "学号"} <span className="ml-auto text-ink">{user.studentNo}</span></p>
            <p className="flex items-start gap-2 text-[11px] leading-relaxed text-subtle"><LockKeyhole size={13} className="mt-0.5 shrink-0 text-brand" /> 邮箱与学号仅自己可见，不会展示在公开任务或任务沟通里。</p>
          </div>
        </aside>

        <section className="rounded-3xl border border-line bg-white p-5 shadow-[0_20px_55px_-42px_rgba(20,32,51,0.35)] md:p-8">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold tracking-tight text-ink">编辑个人资料</h2>
              <p className="mt-1 text-xs leading-relaxed text-muted">除昵称外均为选填，之后可以随时回来修改。</p>
            </div>
            <span className="rounded-full bg-good-soft px-3 py-1 text-[11px] font-medium text-good">资料公开展示</span>
          </div>

          <form className="mt-6 space-y-5" onSubmit={(e) => void saveProfile(e)} noValidate>
            {notice ? <Alert tone="good" className="text-xs"><span className="inline-flex items-start gap-2"><CheckCircle2 size={15} className="mt-0.5 shrink-0" /> {notice}</span></Alert> : null}
            {error ? <Alert tone="danger" className="text-xs">{error}</Alert> : null}

            <div>
              <label htmlFor="profile-name" className="mb-2 block text-sm font-semibold text-ink">昵称 <span className="text-danger">*</span></label>
              <input
                id="profile-name"
                name="name"
                className={cn(inputClass, "h-12", fieldErrors.name?.length && "border-danger")}
                value={form.name}
                onChange={(e) => setField("name", e.target.value)}
                placeholder="同学在任务与沟通里看到的名字"
                maxLength={20}
                autoComplete="nickname"
                required
              />
              <div className="mt-1.5 flex items-center justify-between gap-3 text-[11px] text-subtle">
                <span>{fieldErrors.name?.[0] ?? "2–20 个字符，建议使用真实姓名或常用昵称。"}</span>
                <span>{form.name.trim().length}/20</span>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="profile-college" className="mb-2 block text-sm font-semibold text-ink">学院</label>
                <input id="profile-college" name="college" className={cn(inputClass, "h-12")} value={form.college} onChange={(e) => setField("college", e.target.value)} placeholder="例如：计算机科学与技术学院" maxLength={40} />
                {fieldErrors.college?.[0] ? <p className="mt-1.5 text-[11px] text-danger">{fieldErrors.college[0]}</p> : null}
              </div>
              <div>
                <label htmlFor="profile-major" className="mb-2 block text-sm font-semibold text-ink">专业</label>
                <input id="profile-major" name="major" className={cn(inputClass, "h-12")} value={form.major} onChange={(e) => setField("major", e.target.value)} placeholder="例如：软件工程" maxLength={40} />
                {fieldErrors.major?.[0] ? <p className="mt-1.5 text-[11px] text-danger">{fieldErrors.major[0]}</p> : null}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="profile-grade" className="mb-2 block text-sm font-semibold text-ink">年级</label>
                <select id="profile-grade" name="grade" className={cn(inputClass, "h-12")} value={GRADE_OPTIONS.includes(form.grade) ? form.grade : ""} onChange={(e) => setField("grade", e.target.value)}>
                  <option value="">请选择年级（选填）</option>
                  {GRADE_OPTIONS.map((grade) => <option key={grade} value={grade}>{grade}</option>)}
                </select>
                {fieldErrors.grade?.[0] ? <p className="mt-1.5 text-[11px] text-danger">{fieldErrors.grade[0]}</p> : null}
              </div>
              <div>
                <label htmlFor="profile-campus" className="mb-2 block text-sm font-semibold text-ink">校区</label>
                <input id="profile-campus" name="campus" className={cn(inputClass, "h-12")} value={form.campus} onChange={(e) => setField("campus", e.target.value)} placeholder="例如：东校区" maxLength={40} />
                {fieldErrors.campus?.[0] ? <p className="mt-1.5 text-[11px] text-danger">{fieldErrors.campus[0]}</p> : null}
              </div>
            </div>

            <div>
              <label htmlFor="profile-bio" className="mb-2 block text-sm font-semibold text-ink">个人简介</label>
              <Textarea id="profile-bio" name="bio" value={form.bio} onChange={(e) => setField("bio", e.target.value)} placeholder="用一两句话介绍自己，例如：常在东校区，课余喜欢跑步和摄影，顺手的小事都可以找我。" maxLength={120} rows={4} className="resize-y" />
              <div className="mt-1.5 flex items-center justify-between gap-3 text-[11px] text-subtle">
                <span>{fieldErrors.bio?.[0] ?? "最多 120 字，请勿填写手机号、微信号等不适合公开的联系方式。"}</span>
                <span>{form.bio.length}/120</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
              <p className="text-[11px] leading-relaxed text-subtle">保存后立即生效，已有的历史任务与消息也会显示你的最新资料。</p>
              <div className="flex items-center gap-2">
                {dirty ? (
                  <Button type="button" variant="ghost" size="sm" disabled={saving} onClick={resetForm}>
                    <RotateCcw size={14} /> 还原
                  </Button>
                ) : null}
                <Button type="submit" loading={saving} disabled={!dirty || saving} className="min-w-[110px]">
                  {!saving ? <Save size={15} /> : null} 保存资料
                </Button>
              </div>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
