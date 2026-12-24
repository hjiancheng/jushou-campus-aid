"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft, ArrowRight, Check, ChevronDown, Clock, Compass, Info, LocateFixed, MapPin, Minus, Plus, ShieldCheck, Users,
} from "lucide-react";
import { useShell } from "@/components/AppShell";
import { LocationPickerDialog, type PickedLocation } from "@/components/LocationPickerDialog";
import { PublishAiAssistant, type PublishAiPatch, type SuggestableField } from "@/components/PublishAiAssistant";
import { Alert, Button, buttonClass, Field, Input, LoadingBlock, Textarea } from "@/components/ui";
import { api, ApiError, post } from "@/lib/client/api";
import { cn } from "@/lib/client/cn";
import { STATUS_LABEL, toLocalInput } from "@/lib/client/format";
import { TASK_CATEGORIES, type TaskCategory } from "@/lib/shared/categories";
import type { Task, TaskKind, TaskStatus } from "@/lib/shared/types";

interface FormState {
  category: TaskCategory;
  title: string;
  description: string;
  locationFrom: string;
  locationTo: string;
  fromLat: number | null;
  fromLng: number | null;
  toLat: number | null;
  toLng: number | null;
  startAt: string;
  endAt: string;
  capacity: number;
  minParticipants: number;
  joinDeadline: string;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_START_AHEAD_DAYS = 60;

function isCategory(value: string): value is TaskCategory {
  return (TASK_CATEGORIES as readonly string[]).includes(value);
}

function defaultForm(): FormState {
  return {
    category: "其他",
    title: "",
    description: "",
    locationFrom: "",
    locationTo: "",
    fromLat: null,
    fromLng: null,
    toLat: null,
    toLng: null,
    startAt: toLocalInput(null, 3),
    endAt: toLocalInput(null, 5),
    capacity: 2,
    minParticipants: 2,
    joinDeadline: "",
  };
}

/**
 * 与后端 taskInputSchema 对齐的本地校验（提交前给即时反馈；最终仍以后端校验为准）。
 * 注意：capacity 与 minParticipants 都包含发起人本人。
 */
function validateForm(form: FormState, kind: TaskKind, now = Date.now()): Record<string, string> {
  const errors: Record<string, string> = {};
  const title = form.title.trim();
  if (title.length < 4) errors.title = "标题至少 4 个字";
  else if (title.length > 50) errors.title = "标题不超过 50 字";
  const description = form.description.trim();
  if (description.length < 10) errors.description = "请至少用 10 个字说明情况";
  else if (description.length > 800) errors.description = "说明不超过 800 字";
  if (!isCategory(form.category)) errors.category = "请选择平台支持的互助类别";
  const from = form.locationFrom.trim();
  if (from.length < 2) errors.locationFrom = "请填写出发或集合地点";
  else if (from.length > 60) errors.locationFrom = "地点不超过 60 字";
  const to = form.locationTo.trim();
  if (to.length < 2) errors.locationTo = "请填写目的地";
  else if (to.length > 60) errors.locationTo = "地点不超过 60 字";

  const startMs = form.startAt ? new Date(form.startAt).getTime() : NaN;
  if (!form.startAt || Number.isNaN(startMs)) errors.startAt = "请选择开始时间";
  else if (startMs <= now) errors.startAt = "开始时间需要晚于当前时间";
  else if (startMs > now + MAX_START_AHEAD_DAYS * DAY_MS) errors.startAt = "开始时间不能超过 60 天后";

  if (kind === "together") {
    if (!Number.isInteger(form.capacity) || form.capacity < 2 || form.capacity > 6) {
      errors.capacity = "结伴同行的总人数（含发起人）需为 2–6 人";
    }
    if (!Number.isInteger(form.minParticipants) || form.minParticipants < 1) {
      errors.minParticipants = "最少成行人数至少为 1 人（含发起人）";
    } else if (Number.isInteger(form.capacity) && form.minParticipants > form.capacity) {
      errors.minParticipants = "最少成行人数不能大于总人数";
    }
    const endMs = form.endAt ? new Date(form.endAt).getTime() : NaN;
    if (!form.endAt || Number.isNaN(endMs)) errors.endAt = "结伴同行请填写结束时间";
    else if (!Number.isNaN(startMs) && endMs <= startMs) errors.endAt = "结束时间需要晚于开始时间";

    const deadlineMs = form.joinDeadline ? new Date(form.joinDeadline).getTime() : NaN;
    if (!form.joinDeadline || Number.isNaN(deadlineMs)) errors.joinDeadline = "结伴同行请填写报名截止时间";
    else if (deadlineMs <= now) errors.joinDeadline = "报名截止时间需要晚于当前时间";
    else if (!Number.isNaN(startMs) && deadlineMs > startMs) errors.joinDeadline = "报名截止时间不能晚于开始时间";
  }
  return errors;
}

export function PublishClient({ editId }: { editId: string | null }) {
  const user = useShell();
  const router = useRouter();
  const [kind, setKind] = useState<TaskKind>("errand");
  const [form, setForm] = useState<FormState>(() => defaultForm());
  const [originalTask, setOriginalTask] = useState<Task | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [loadingTask, setLoadingTask] = useState(Boolean(editId));
  const [loadError, setLoadError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [aiUse, setAiUse] = useState<{ reviewId: string; acceptedFields: SuggestableField[] } | null>(null);
  const [done, setDone] = useState<{ id: string; status: TaskStatus } | null>(null);
  const [geo, setGeo] = useState<{ target: "from" | "to" | null; message: string; error: boolean }>({ target: null, message: "", error: false });
  const [pickerTarget, setPickerTarget] = useState<"from" | "to" | null>(null);

  useEffect(() => {
    if (user.role === "operator") router.replace("/ops/reviews");
  }, [user.role, router]);

  useEffect(() => {
    if (!editId || user.role !== "student") return;
    let active = true;
    api<{ task: Task; permissions: { canEdit: boolean } }>(`/api/tasks/${editId}`)
      .then(({ task, permissions }) => {
        if (!active) return;
        if (!permissions.canEdit) {
          setLoadError("这件任务当前不能修改：只有被驳回，或尚未开始且无人加入的任务，可以由发布者修改。");
          return;
        }
        setOriginalTask(task);
        setKind(task.kind);
        setForm({
          category: isCategory(task.category) ? task.category : "其他",
          title: task.title,
          description: task.description,
          locationFrom: task.locationFrom,
          locationTo: task.locationTo,
          fromLat: task.fromLat,
          fromLng: task.fromLng,
          toLat: task.toLat,
          toLng: task.toLng,
          startAt: toLocalInput(task.startAt),
          endAt: toLocalInput(task.endAt ?? task.startAt),
          capacity: task.capacity,
          minParticipants: task.kind === "together" ? task.minParticipants : 2,
          joinDeadline: toLocalInput(task.joinDeadline),
        });
        setRejectReason(task.rejectReason || "");
      })
      .catch((err) => { if (active) setLoadError(err instanceof ApiError ? err.message : "加载任务失败"); })
      .finally(() => { if (active) setLoadingTask(false); });
    return () => { active = false; };
  }, [editId, user.role]);

  // 发布成功后按后端返回的真实状态分流：open 直接公开；pending_review 才是命中敏感规则转人工复核。3 秒后自动跳转。
  useEffect(() => {
    if (!done) return;
    window.scrollTo({ top: 0, behavior: "smooth" });
    const target = done.status === "pending_review" ? "/me/tasks?tab=published" : `/tasks/${done.id}`;
    const timer = window.setTimeout(() => { router.push(target); }, 3000);
    return () => window.clearTimeout(timer);
  }, [done, router]);

  const setField = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      // 地点名称改了，旧坐标就不能继续代表新地点。
      if (key === "locationFrom") { next.fromLat = null; next.fromLng = null; }
      if (key === "locationTo") { next.toLat = null; next.toLng = null; }
      return next;
    });
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: "" }));
  };

  const locateField = (target: "from" | "to") => {
    if (!("geolocation" in navigator)) {
      setGeo({ target: null, message: "当前浏览器不支持设备定位；地点名称仍可照常填写。", error: true });
      return;
    }
    setGeo({ target, message: "", error: false });
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = Number(position.coords.latitude.toFixed(6));
        const lng = Number(position.coords.longitude.toFixed(6));
        setForm((prev) => target === "from" ? { ...prev, fromLat: lat, fromLng: lng } : { ...prev, toLat: lat, toLng: lng });
        setGeo({ target: null, message: `已记录${target === "from" ? "起点" : "终点"}定位（${lat}, ${lng}）。它只用于大厅地图示意，不会持续跟踪。`, error: false });
      },
      (err) => {
        const reason = err.code === err.PERMISSION_DENIED ? "浏览器未允许定位" : err.code === err.TIMEOUT ? "定位超时" : "暂时无法获取当前位置";
        setGeo({ target: null, message: `${reason}；地点名称仍可照常填写，不影响发布。`, error: true });
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  };

  const applyPickedLocation = (target: "from" | "to", location: PickedLocation) => {
    setForm((prev) => target === "from"
      ? { ...prev, locationFrom: location.name, fromLat: location.lat, fromLng: location.lng }
      : { ...prev, locationTo: location.name, toLat: location.lat, toLng: location.lng });
    setErrors((prev) => {
      const next = { ...prev };
      delete next[target === "from" ? "locationFrom" : "locationTo"];
      return next;
    });
    setGeo({
      target: null,
      message: `已从高德地图选用「${location.name}」，确认发布后会用它展示大厅地图点位。`,
      error: false,
    });
    setPickerTarget(null);
  };

  const chooseKind = (next: TaskKind) => {
    if (next === kind) return;
    if (next === "errand") {
      setKind("errand");
      setErrors((prev) => {
        const copy = { ...prev };
        delete copy.endAt;
        delete copy.capacity;
        delete copy.minParticipants;
        delete copy.joinDeadline;
        return copy;
      });
      return;
    }
    setKind("together");
    setForm((prev) => {
      const nextForm = { ...prev };
      // 切到结伴时，若报名截止为空，预填一个可编辑的默认值（开始前 30 分钟，且必须晚于现在）。
      if (!nextForm.joinDeadline && nextForm.startAt) {
        const startMs = new Date(nextForm.startAt).getTime();
        if (Number.isFinite(startMs)) {
          const candidate = startMs - 30 * 60 * 1000;
          if (candidate > Date.now()) nextForm.joinDeadline = toLocalInput(new Date(candidate).toISOString());
        }
      }
      return nextForm;
    });
    setErrors((prev) => {
      if (!prev.capacity) return prev;
      const copy = { ...prev };
      delete copy.capacity;
      return copy;
    });
  };

  const changeCapacity = (delta: number) => {
    setForm((prev) => {
      const capacity = Math.min(6, Math.max(2, prev.capacity + delta));
      return { ...prev, capacity, minParticipants: Math.min(prev.minParticipants, capacity) };
    });
    setErrors((prev) => {
      const copy = { ...prev };
      delete copy.capacity;
      delete copy.minParticipants;
      return copy;
    });
  };

  const changeMinParticipants = (delta: number) => {
    setForm((prev) => ({ ...prev, minParticipants: Math.min(prev.capacity, Math.max(1, prev.minParticipants + delta)) }));
    setErrors((prev) => {
      if (!prev.minParticipants) return prev;
      const copy = { ...prev };
      delete copy.minParticipants;
      return copy;
    });
  };

  /**
   * 采纳 AI 建议：只写入用户勾选且接口真实返回的字段，随后按合并后的表单重新校验这些字段。
   * 同时记住 reviewId 与用户真正采纳的全部字段，供运营统计参考（不把采纳率当作质量指标）。
   */
  const applyAiSuggestion = useCallback((reviewId: string, patch: PublishAiPatch, fields: SuggestableField[]) => {
    const { kind: patchKind, ...formPatch } = patch;
    const nextKind: TaskKind = patchKind ?? kind;
    const nextForm: FormState = { ...form, ...formPatch };
    // 采纳了新地点文字后，旧坐标必须清空，避免“新地点 + 旧坐标”的错配。
    if (formPatch.locationFrom !== undefined) { nextForm.fromLat = null; nextForm.fromLng = null; }
    if (formPatch.locationTo !== undefined) { nextForm.toLat = null; nextForm.toLng = null; }
    const validation = validateForm(nextForm, nextKind);
    setKind(nextKind);
    setForm(nextForm);
    setErrors((prev) => {
      const next = { ...prev };
      if (nextKind === "errand") {
        delete next.endAt;
        delete next.capacity;
        delete next.minParticipants;
        delete next.joinDeadline;
      }
      for (const field of fields) {
        if (field === "kind") continue;
        const message = validation[field];
        if (message) next[field] = message;
        else delete next[field];
      }
      return next;
    });
    setError("");
    if (UUID_PATTERN.test(reviewId)) {
      setAiUse((prev) => prev && prev.reviewId === reviewId
        ? { reviewId, acceptedFields: Array.from(new Set([...prev.acceptedFields, ...fields])) }
        : { reviewId, acceptedFields: [...fields] });
    }
  }, [form, kind]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    const localErrors = validateForm(form, kind);
    setError("");
    setErrors(localErrors);
    if (Object.keys(localErrors).length) {
      setError("还有几处内容需要补充或调整，请查看下方标注。");
      const firstKey = Object.keys(localErrors)[0];
      window.requestAnimationFrame(() => {
        const el = document.getElementById(firstKey);
        if (el instanceof HTMLElement) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
          el.focus({ preventScroll: true });
        }
      });
      return;
    }
    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        kind,
        category: form.category,
        title: form.title.trim(),
        description: form.description.trim(),
        locationFrom: form.locationFrom.trim(),
        locationTo: form.locationTo.trim(),
        fromLat: form.fromLat,
        fromLng: form.fromLng,
        toLat: form.toLat,
        toLng: form.toLng,
        startAt: new Date(form.startAt).toISOString(),
        endAt: kind === "together" ? new Date(form.endAt).toISOString() : null,
        capacity: kind === "together" ? form.capacity : 1,
        minParticipants: kind === "together" ? form.minParticipants : 1,
        joinDeadline: kind === "together" ? new Date(form.joinDeadline).toISOString() : null,
      };
      if (aiUse) {
        payload.aiReviewId = aiUse.reviewId;
        payload.acceptedFields = aiUse.acceptedFields;
      }
      const detail = editId
        ? await api<{ task: Task }>(`/api/tasks/${editId}`, { method: "PUT", body: JSON.stringify(payload) })
        : await post<{ task: Task }>("/api/tasks", payload);
      setDone({ id: detail.task.id, status: detail.task.status });
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message || "提交失败，请稍后再试");
        const fields: Record<string, string> = {};
        for (const [key, value] of Object.entries(err.fieldErrors ?? {})) if (value?.[0]) fields[key] = value[0];
        setErrors(fields);
      } else setError("提交失败，请稍后再试");
      setSubmitting(false);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  if (loadingTask) return <LoadingBlock label="正在打开你的草稿…" />;
  if (loadError) {
    return (
      <div className="mx-auto max-w-xl py-16 text-center">
        <Alert tone="danger">{loadError}</Alert>
        <Link href="/hall" className={buttonClass("outline", "md", "mt-5")}>返回大厅</Link>
      </div>
    );
  }

  if (done) {
    const pendingReview = done.status === "pending_review";
    const directPublished = done.status === "open";
    const heading = pendingReview
      ? "已提交敏感内容人工复核，审核通过后展示"
      : directPublished
        ? "已直接发布到大厅"
        : `任务已提交，当前状态：${STATUS_LABEL[done.status] ?? done.status}`;
    return (
      <div className="mx-auto max-w-[640px] py-8 md:py-14">
        <div className="reveal rounded-[24px] border border-line bg-white p-6 text-center sm:p-10">
          <span className={cn("mx-auto grid h-14 w-14 place-items-center rounded-2xl", pendingReview ? "bg-warn-soft text-warn" : "bg-good-soft text-good")}>
            {pendingReview ? <Clock size={26} /> : <Check size={26} />}
          </span>
          <p className="mt-5 text-[11px] font-semibold tracking-[0.18em] text-brand">{editId ? "UPDATED" : "PUBLISHED"}</p>
          <h1 className="mt-2 font-serif text-[24px] font-bold leading-snug tracking-tight text-ink sm:text-[30px]">{heading}</h1>
          <p className="mx-auto mt-3 max-w-[470px] text-sm leading-7 text-muted">
            {pendingReview
              ? "你填写的内容命中了服务端的敏感规则，目前不会在大厅展示。运营人员会核对原文后决定是否通过；你可以在“我发布的”中查看进度。"
              : directPublished
                ? "服务端规则检查后已直接公开你的互助，现在可以在大厅看到它，也可以把详情页分享给同学。"
                : "后端返回的任务状态与普通“直接公开”或“敏感内容人工复核”不同，请到任务详情或“我发布的”查看最新进度。"}
          </p>
          <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
            <Link href={`/tasks/${done.id}`} className={buttonClass("primary", "lg")}>查看任务详情 <ArrowRight size={16} /></Link>
            <Link href="/me/tasks?tab=published" className={buttonClass("outline", "lg")}>去“我发布的”</Link>
          </div>
          <p className="mt-5 text-xs text-subtle">即将自动跳转到{pendingReview ? "“我发布的”" : "任务详情"}…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1080px]">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4 md:mb-7">
        <div>
          <Link href={editId ? `/tasks/${editId}` : "/hall"} className="mb-2 inline-flex min-h-11 items-center gap-1.5 text-xs font-medium text-muted transition hover:text-brand"><ArrowLeft size={14} /> {editId ? "返回任务详情" : "返回互助大厅"}</Link>
          <p className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.18em] text-brand"><span className="h-px w-6 bg-brand" /> {editId ? "EDIT & PUBLISH" : "ASK FOR A HAND"}</p>
          <h1 className="mt-2 font-serif text-[28px] font-bold tracking-tight text-ink sm:text-[32px] md:text-[40px]">
            {editId ? (originalTask?.status === "rejected" ? "按意见修改，再举手。" : "修改这件小事。") : "说清楚这件小事。"}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            {editId
              ? "修改后会重新按服务端规则判断：普通内容直接公开，命中敏感规则才会进入人工复核。"
              : "不用写得完美，把时间、地点和需要说明白就好。发布后普通内容直接公开，命中敏感规则才会转人工复核。"}
          </p>
        </div>
        <div className="hidden items-center gap-2 rounded-full border border-line px-3.5 py-2 text-[11px] text-muted sm:flex"><ShieldCheck size={14} className="text-brand" /> 普通内容直接公开 · 命中敏感规则才人工复核</div>
      </div>

      {editId && rejectReason ? <Alert tone="danger" className="mb-5"><span className="font-semibold">上次驳回原因：</span>{rejectReason}</Alert> : null}
      {error ? <Alert tone="danger" className="mb-5">{error}</Alert> : null}

      <form onSubmit={submit} noValidate className="grid items-start gap-7 lg:grid-cols-[minmax(0,1fr)_350px]">
        <div className="space-y-6">
          <section className="rounded-2xl border border-line bg-white p-5 md:p-7">
            <p className="mb-4 text-sm font-bold text-ink">你想发布哪一种互助？</p>
            <div className="grid gap-3 sm:grid-cols-2" role="group" aria-label="互助类型">
              {([
                { value: "errand" as const, title: "举手代办", desc: "请顺路的同学帮个小忙", icon: Compass },
                { value: "together" as const, title: "结伴同行", desc: "找同伴一起做一件小事", icon: Users },
              ]).map((option) => {
                const Icon = option.icon;
                const selected = kind === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => chooseKind(option.value)}
                    className={cn("relative flex items-start gap-3 rounded-2xl border p-4 text-left transition-all", selected ? "border-brand bg-mist ring-4 ring-brand/10" : "border-line bg-white hover:border-brand/30")}
                    aria-pressed={selected}
                  >
                    <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-xl", selected ? "bg-brand text-white" : "bg-paper text-muted")}><Icon size={19} /></span>
                    <span>
                      <span className="block text-sm font-bold text-ink">{option.title}</span>
                      <span className="mt-1 block text-xs leading-relaxed text-muted">{option.desc}</span>
                    </span>
                    {selected ? <span className="absolute right-3 top-3 grid h-5 w-5 place-items-center rounded-full bg-brand text-white"><Check size={12} /></span> : null}
                  </button>
                );
              })}
            </div>
          </section>

          <section className="space-y-5 rounded-2xl border border-line bg-white p-5 md:p-7">
            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_180px]">
              <Field label="给这件小事起个标题" htmlFor="title" hint={`${form.title.length}/50`} error={errors.title} required>
                <Input id="title" name="title" value={form.title} onChange={(e) => setField("title", e.target.value)} placeholder={kind === "errand" ? "例如：帮忙把落下的水杯从一教带到图书馆" : "例如：周五傍晚操场慢跑 3 公里"} maxLength={50} />
              </Field>
              <Field label="互助类别" htmlFor="category" error={errors.category} required>
                <div className="relative">
                  <select
                    id="category"
                    name="category"
                    value={form.category}
                    onChange={(e) => { if (isCategory(e.target.value)) setField("category", e.target.value); }}
                    aria-invalid={Boolean(errors.category)}
                    className={cn(
                      "h-12 w-full appearance-none rounded-xl border border-line bg-white pl-4 pr-9 text-base text-ink outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/10 sm:text-[15px]",
                      errors.category && "border-danger",
                    )}
                  >
                    {TASK_CATEGORIES.map((category) => <option key={category} value={category}>{category}</option>)}
                  </select>
                  <ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-subtle" />
                </div>
              </Field>
            </div>
            <Field label="说说具体情况" htmlFor="description" hint={`${form.description.length}/800`} error={errors.description} required>
              <Textarea id="description" name="description" value={form.description} onChange={(e) => setField("description", e.target.value)} placeholder="什么时候、在哪里、需要对方做什么，以及有什么要提前说明的？不用写联系方式，配对后可以在任务内沟通。" maxLength={800} className="min-h-[168px]" />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={kind === "errand" ? "从哪里取 / 在哪里见" : "集合地点（起点）"} htmlFor="locationFrom" error={errors.locationFrom} required>
                <div className="relative">
                  <MapPin size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-brand" />
                  <Input id="locationFrom" name="locationFrom" value={form.locationFrom} onChange={(e) => setField("locationFrom", e.target.value)} placeholder="例如：第一教学楼 204" maxLength={60} className="pl-10" />
                </div>
              </Field>
              <Field label={kind === "errand" ? "送到哪里 / 去哪里" : "活动地点（终点）"} htmlFor="locationTo" error={errors.locationTo} required>
                <div className="relative">
                  <MapPin size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-brand" />
                  <Input id="locationTo" name="locationTo" value={form.locationTo} onChange={(e) => setField("locationTo", e.target.value)} placeholder="例如：图书馆一层服务台" maxLength={60} className="pl-10" />
                </div>
              </Field>
            </div>
            <div className="rounded-2xl border border-brand/10 bg-mist/45 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="flex items-center gap-1.5 text-sm font-semibold text-ink"><LocateFixed size={15} className="text-brand" /> 办事地点定位 <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-medium text-subtle">可选</span></p>
                  <p className="mt-1 max-w-[620px] text-[11px] leading-relaxed text-muted">只记录办事的起点、终点坐标，不实时跟踪任何人。可以搜索高德地点或直接在地图上选点，也可以采集设备当前位置；地图未配置、定位失败或被拒绝时，仍可只填文字地点并正常发布。</p>
                </div>
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {([
                  { target: "from" as const, label: kind === "errand" ? "起点 / 取件处" : "集合地点", lat: form.fromLat, lng: form.fromLng },
                  { target: "to" as const, label: kind === "errand" ? "终点 / 送达处" : "活动地点", lat: form.toLat, lng: form.toLng },
                ]).map((item) => {
                  const located = item.lat !== null && item.lng !== null;
                  return (
                    <div key={item.target} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-white px-3.5 py-3">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-ink">{item.label}</p>
                        <p className={cn("mt-1 text-[11px]", located ? "text-good" : "text-subtle")} data-testid={`geo-status-${item.target}`}>
                          {located ? `已定位 · ${item.lat?.toFixed(4)}, ${item.lng?.toFixed(4)}` : "未采集坐标（仅展示文字地点）"}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setPickerTarget(item.target)}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-brand bg-mist px-3 text-xs font-semibold text-brand transition hover:bg-brand hover:text-white"
                          aria-label={`使用地图为${item.label}选点`}
                        >
                          <MapPin size={14} /> 地图选点
                        </button>
                        <button
                          type="button"
                          onClick={() => locateField(item.target)}
                          disabled={geo.target !== null}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-brand/20 bg-white px-3 text-xs font-semibold text-brand transition hover:bg-mist disabled:cursor-wait disabled:opacity-50"
                          aria-label={`使用当前位置作为${item.label}`}
                        >
                          <LocateFixed size={14} /> {geo.target === item.target ? "定位中…" : located ? "重新定位" : "使用当前位置"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
              {geo.message ? (
                <p className={cn("mt-2.5 text-xs leading-relaxed", geo.error ? "text-danger" : "text-good")} role="status">
                  {geo.message}
                </p>
              ) : null}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={kind === "errand" ? "希望什么时候开始" : "开始时间"} htmlFor="startAt" error={errors.startAt} required>
                <div className="relative">
                  <Clock size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-subtle" />
                  <Input id="startAt" name="startAt" type="datetime-local" value={form.startAt} onChange={(e) => setField("startAt", e.target.value)} className="pl-10 pr-3 [color-scheme:light]" />
                </div>
              </Field>
              {kind === "together" ? (
                <Field label="预计结束时间" htmlFor="endAt" error={errors.endAt} required>
                  <div className="relative">
                    <Clock size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-subtle" />
                    <Input id="endAt" name="endAt" type="datetime-local" value={form.endAt} onChange={(e) => setField("endAt", e.target.value)} className="pl-10 pr-3 [color-scheme:light]" />
                  </div>
                </Field>
              ) : null}
            </div>

            {kind === "together" ? (
              <>
                <div className="space-y-4 rounded-2xl border border-brand/10 bg-mist/60 p-4 sm:p-5">
                  <div>
                    <p className="text-sm font-semibold text-ink">同行人数</p>
                    <p className="mt-1 text-xs leading-relaxed text-muted">总人数与最少成行人数都<strong className="font-semibold text-ink">包含你自己（发起人）</strong>。达到总人数后自动满员停止加入；报名截止时若未达到最少成行人数，结伴会自动取消。</p>
                  </div>
                  <div className="grid gap-5 sm:grid-cols-2">
                    <div>
                      <p id="capacity-label" className="text-sm font-medium text-ink">总人数（含发起人）</p>
                      <p className="mt-1 text-[11px] leading-relaxed text-subtle">2–6 人，包含你本人在内。</p>
                      <div className="mt-2.5 flex flex-wrap items-center gap-3">
                        <div className="inline-flex items-center gap-1 rounded-xl border border-line bg-white p-1" role="group" aria-labelledby="capacity-label">
                          <button type="button" onClick={() => changeCapacity(-1)} disabled={form.capacity <= 2} className="grid h-11 w-11 place-items-center rounded-lg text-muted transition hover:bg-paper hover:text-ink disabled:opacity-30" aria-label="减少总人数"><Minus size={16} /></button>
                          <span className="w-10 text-center text-lg font-bold text-ink" aria-live="polite">{form.capacity}</span>
                          <button type="button" onClick={() => changeCapacity(1)} disabled={form.capacity >= 6} className="grid h-11 w-11 place-items-center rounded-lg text-muted transition hover:bg-paper hover:text-ink disabled:opacity-30" aria-label="增加总人数"><Plus size={16} /></button>
                        </div>
                        <p className="text-xs text-muted">还可加入 <span className="font-semibold text-ink">{form.capacity - 1}</span> 位同伴</p>
                      </div>
                      {errors.capacity ? <p className="mt-1.5 text-xs text-danger" role="alert">{errors.capacity}</p> : null}
                    </div>
                    <div>
                      <p id="min-label" className="text-sm font-medium text-ink">最少成行人数（含发起人）</p>
                      <p className="mt-1 text-[11px] leading-relaxed text-subtle">1 至总人数之间，包含你本人。</p>
                      <div className="mt-2.5 flex flex-wrap items-center gap-3">
                        <div className="inline-flex items-center gap-1 rounded-xl border border-line bg-white p-1" role="group" aria-labelledby="min-label">
                          <button type="button" onClick={() => changeMinParticipants(-1)} disabled={form.minParticipants <= 1} className="grid h-11 w-11 place-items-center rounded-lg text-muted transition hover:bg-paper hover:text-ink disabled:opacity-30" aria-label="减少最少成行人数"><Minus size={16} /></button>
                          <span className="w-10 text-center text-lg font-bold text-ink" aria-live="polite">{form.minParticipants}</span>
                          <button type="button" onClick={() => changeMinParticipants(1)} disabled={form.minParticipants >= form.capacity} className="grid h-11 w-11 place-items-center rounded-lg text-muted transition hover:bg-paper hover:text-ink disabled:opacity-30" aria-label="增加最少成行人数"><Plus size={16} /></button>
                        </div>
                        <p className="text-xs text-muted">达到 <span className="font-semibold text-ink">{form.minParticipants}</span> 人即可成行</p>
                      </div>
                      {errors.minParticipants ? <p className="mt-1.5 text-xs text-danger" role="alert">{errors.minParticipants}</p> : null}
                    </div>
                  </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="报名截止时间" htmlFor="joinDeadline" hint="需晚于现在，且不晚于开始时间" error={errors.joinDeadline} required>
                    <div className="relative">
                      <Clock size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-subtle" />
                      <Input id="joinDeadline" name="joinDeadline" type="datetime-local" value={form.joinDeadline} onChange={(e) => setField("joinDeadline", e.target.value)} className="pl-10 pr-3 [color-scheme:light]" />
                    </div>
                  </Field>
                </div>
              </>
            ) : (
              <div className="flex items-start gap-2.5 rounded-xl bg-paper px-4 py-3 text-xs leading-relaxed text-muted">
                <Info size={15} className="mt-0.5 shrink-0 text-brand" /> 一件代办只匹配一位帮手。对方接下后，你们可以在任务内沟通；对方提交完成后由你确认，互助才算完成。
              </div>
            )}
          </section>

          <div className="rounded-2xl border border-line bg-white p-5 text-xs leading-relaxed text-muted">
            <p className="flex items-start gap-2"><ShieldCheck size={15} className="mt-0.5 shrink-0 text-brand" /><span><span className="font-semibold text-ink">发布约定：</span>只发布无偿、真实、力所能及的小事。不要在公开内容里填写手机号、微信号或转账信息；不发布代写、代考、代买、借贷等不属于互助范围的内容。</span></p>
            <p className="mt-2 flex items-start gap-2"><Info size={15} className="mt-0.5 shrink-0 text-brand" /><span><span className="font-semibold text-ink">关于 AI 与审核：</span>AI 助手只根据你的描述整理草稿建议，不发布、不审核；是否直接公开或转人工复核，以提交后服务端的规则结果为准。</span></p>
          </div>

          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Link href={editId ? `/tasks/${editId}` : "/hall"} className={buttonClass("ghost", "md", "w-full sm:w-auto")}>先不发布</Link>
            <Button type="submit" size="lg" loading={submitting} className="w-full sm:w-auto sm:min-w-[200px]">
              {!submitting ? <ShieldCheck size={17} /> : null} {submitting ? "正在发布…" : editId ? "保存并重新发布" : "发布互助"} {!submitting ? <ArrowRight size={17} /> : null}
            </Button>
          </div>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24">
          <PublishAiAssistant values={{ kind, ...form }} onAdopt={applyAiSuggestion} />
          <div className="rounded-2xl border border-line bg-white px-4 py-3.5 text-xs leading-relaxed text-muted">
            <p className="flex items-center gap-1.5 font-semibold text-ink"><ShieldCheck size={14} className="text-brand" /> 提交之后会发生什么？</p>
            <ul className="mt-2 space-y-1.5">
              <li>· 普通内容通过规则检查后会<strong className="font-semibold text-ink">直接公开到大厅</strong>。</li>
              <li>· 只有命中敏感规则时才会进入<strong className="font-semibold text-ink">人工复核</strong>，审核通过后展示。</li>
              <li>· 发布后可在“我发布的”里查看状态；被驳回的任务可以按原因修改后再发布。</li>
            </ul>
          </div>
        </aside>
      </form>

      {pickerTarget ? (
        <LocationPickerDialog
          target={pickerTarget}
          kind={kind}
          initialText={pickerTarget === "from" ? form.locationFrom : form.locationTo}
          initialPoint={pickerTarget === "from"
            ? (form.fromLat !== null && form.fromLng !== null ? { lat: form.fromLat, lng: form.fromLng } : null)
            : (form.toLat !== null && form.toLng !== null ? { lat: form.toLat, lng: form.toLng } : null)}
          onClose={() => setPickerTarget(null)}
          onConfirm={(location) => applyPickedLocation(pickerTarget, location)}
        />
      ) : null}
    </div>
  );
}
