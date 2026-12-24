"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertTriangle, ArrowLeft, ArrowRight, CalendarDays, Check, Clock, FileText, Flag, HandHeart, HeartHandshake,
  Lock, MapPin, MessageCircle, RotateCcw, ShieldCheck, Star, Users, X,
} from "lucide-react";
import { useShell } from "@/components/AppShell";
import { HandoffCard } from "@/components/HandoffCard";
import { Alert, Avatar, Badge, Button, buttonClass, inputClass, LoadingBlock, selectClass, Textarea } from "@/components/ui";
import { TaskLocationMap } from "@/components/TaskLocationMap";
import { api, ApiError, post } from "@/lib/client/api";
import { cn } from "@/lib/client/cn";
import { formatDateTime, KIND_LABEL, relativeTime, STATUS_LABEL, statusTone } from "@/lib/client/format";
import { isValidCoordinate } from "@/lib/shared/geo";
import type {
  Participant, PublisherReputation, Task, TaskPermissions, TaskStatus, TaskThanks, ThanksTag,
} from "@/lib/shared/types";

interface ThanksTarget {
  userId: string;
  name: string;
  role: "publisher" | "helper" | "companion";
  thanked: boolean;
}
interface ChatSummary {
  unreadCount: number;
  firstUnreadMessageId: string | null;
  lastMessage: { id: string; body: string; createdAt: string; senderId: string; senderName: string } | null;
}
interface DetailData {
  task: Task;
  participants: Participant[];
  permissions: TaskPermissions;
  publisherContact?: string;
  thanks: (TaskThanks & { fromName: string; toName: string })[];
  thanksTargets: ThanksTarget[];
  publisherReputation: PublisherReputation;
  chat: ChatSummary | null;
}
type Action = "accept" | "join" | "withdraw" | "submit" | "confirm" | "end" | "cancel";
const THANKS_TAGS: ThanksTag[] = ["准时", "靠谱", "很热心", "好沟通", "超负责"];
const REPORT_CATEGORIES = ["虚假信息", "涉及交易或违规", "骚扰或不安全", "其他"] as const;

const ACTION_COPY: Record<Action, { title: string; desc: string; confirm: string; done: string }> = {
  accept: { title: "确认接下这件求助？", desc: "接下后你会成为这件代办的帮手，可以在任务沟通里与发布者联系。完成后请提交，由发布者确认。", confirm: "举手帮忙", done: "已接下这件小事，去任务沟通里打个招呼吧。" },
  join: { title: "确认加入这次结伴？", desc: "加入后会占用一个同伴名额，可以在任务沟通里与同行伙伴联系。出发前可以退出，名额会自动释放。", confirm: "加入结伴", done: "已加入结伴，去任务沟通里认识一下同行伙伴吧。" },
  withdraw: { title: "确认退出这件互助？", desc: "退出后名额会释放，任务重新开放；退出后将不能继续查看任务内的沟通记录。", confirm: "确认退出", done: "已退出，这件互助已重新开放给其他同学。" },
  submit: { title: "提交完成，等待对方确认？", desc: "请确认你确实已经完成约定的小事。提交后发布者会收到确认提醒，互助暂未正式完成。", confirm: "提交完成", done: "已提交完成，等待发布者确认。" },
  confirm: { title: "确认对方已经完成？", desc: "确认后这件互助会标记为已完成，对方会收到通知，操作不可撤销。", confirm: "确认完成", done: "已确认完成，谢谢你认真回应这次的举手。" },
  end: { title: "结束这次结伴？", desc: "结束后所有同行伙伴会收到通知，本次结伴标记为已完成，操作不可撤销。", confirm: "结束结伴", done: "已结束结伴，本次互助完成。" },
  cancel: { title: "取消这件互助", desc: "取消后任务会从大厅下线，已加入的同学会收到通知。请告诉对方一个清楚的原因。", confirm: "确认取消", done: "已取消这件互助，并通知了相关同学。" },
};

function statusNote(task: Task, role: string | null, isPublisher: boolean): string {
  switch (task.status) {
    case "pending_review": return isPublisher ? "内容命中敏感规则，已提交人工复核；通过后会出现在互助大厅。" : "内容命中敏感规则，正在等待平台人工复核。";
    case "open": return task.kind === "errand" ? "已公开，正在等一位顺手帮忙的同学。" : task.filledCount + 1 >= task.capacity ? "已开放报名，等待合适的同伴加入。" : "已开放报名，还有同伴名额，欢迎加入。";
    case "full": return "结伴名额已满，已加入的伙伴可以在任务沟通里继续联系。";
    case "accepted": return role === "helper" ? "你已接下这件小事，完成后请提交，由发布者确认。" : "已有同学接下，你们可以在任务沟通里联系。";
    case "awaiting_confirmation": return isPublisher ? "帮手已提交完成，请核对后在下方确认。" : "已提交完成，等待发布者确认。";
    case "completed": return "这件小事已经完成，谢谢每一次认真回应。";
    case "rejected": return isPublisher ? "未通过人工审核，请查看原因并修改后重新提交。" : "这件互助未通过审核。";
    case "cancelled": return task.cancelReason?.startsWith("报名截止") || task.cancelReason?.includes("流局") ? "这团结伴未达到成行条件，已自动结束。" : task.cancelReason?.startsWith("运营复核") ? "这件任务经运营复核后已下架。" : "发布者已取消这件互助。";
  }
}

function stepsFor(task: Task): { labels: string[]; active: number } {
  if (task.status === "rejected") return { labels: ["提交内容", "人工复核", "未通过"], active: 2 };
  if (task.status === "pending_review") return { labels: ["提交内容", "人工复核", "公开招募", "完成"], active: 1 };
  if (task.status === "cancelled") return { labels: ["已发布", "已取消"], active: 1 };
  if (task.kind === "errand") {
    const labels = ["已发布", "招募帮手", "帮手完成", "发布者确认"];
    const map: Partial<Record<TaskStatus, number>> = { open: 1, accepted: 2, awaiting_confirmation: 3, completed: 4 };
    return { labels, active: map[task.status] ?? 0 };
  }
  const labels = ["已发布", "开放报名", "已成团", "结束结伴"];
  const map: Partial<Record<TaskStatus, number>> = { open: 1, full: 2, completed: 4 };
  return { labels, active: map[task.status] ?? 0 };
}

export default function TaskDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const user = useShell();
  const [data, setData] = useState<DetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [pendingAction, setPendingAction] = useState<Action | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");

  const [reportOpen, setReportOpen] = useState(false);
  const [reportScope, setReportScope] = useState<"public" | "in_task">("public");
  const [reportCategory, setReportCategory] = useState<(typeof REPORT_CATEGORIES)[number]>("其他");
  const [reportReason, setReportReason] = useState("");
  const [reportBusy, setReportBusy] = useState(false);
  const [reportError, setReportError] = useState("");
  const [reported, setReported] = useState(false);

  const [thanksTarget, setThanksTarget] = useState<ThanksTarget | null>(null);
  const [thanksTags, setThanksTags] = useState<ThanksTag[]>([]);
  const [thanksNote, setThanksNote] = useState("");
  const [thanksBusy, setThanksBusy] = useState(false);
  const [thanksError, setThanksError] = useState("");

  const loadDetail = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setLoadError("");
    try {
      const result = await api<DetailData>(`/api/tasks/${id}`);
      setData(result);
    } catch (err) {
      if (!silent) setLoadError(err instanceof ApiError ? err.message : "加载失败，请稍后再试");
    } finally {
      if (!silent) setLoading(false);
    }
  }, [id]);

  useEffect(() => { void loadDetail(); }, [loadDetail]);

  const askAction = (action: Action) => {
    setPendingAction(action);
    setActionError("");
    setReason("");
    setNotice("");
  };

  const runAction = async () => {
    if (!pendingAction) return;
    if (pendingAction === "cancel" && reason.trim().length < 2) {
      setActionError("请填写取消原因（至少 2 个字）");
      return;
    }
    setBusy(true);
    setActionError("");
    try {
      const updated = await api<DetailData>(`/api/tasks/${id}/${pendingAction}`, {
        method: "POST", body: JSON.stringify(pendingAction === "cancel" ? { reason: reason.trim() } : {}),
      });
      setData(updated);
      setNotice(ACTION_COPY[pendingAction].done);
      setPendingAction(null);
      setReason("");
      window.dispatchEvent(new CustomEvent("jushou:unread"));
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "操作失败，请稍后再试");
    } finally {
      setBusy(false);
    }
  };

  const submitReport = async () => {
    if (reportReason.trim().length < 2) { setReportError("请至少用 2 个字说明举报原因"); return; }
    setReportBusy(true); setReportError("");
    try {
      await post(`/api/tasks/${id}/report`, { category: reportCategory, reason: reportReason.trim(), scope: reportScope });
      setReported(true);
      setReportOpen(false);
      setReportReason("");
      setNotice("举报已提交。运营人员会核对原文与证据后处理，处理结果会通过通知告知你。");
    } catch (err) {
      setReportError(err instanceof ApiError ? err.message : "提交失败，请稍后再试");
    } finally { setReportBusy(false); }
  };

  const openThanks = (target: ThanksTarget) => {
    setThanksTarget(target);
    setThanksTags([]);
    setThanksNote("");
    setThanksError("");
    setNotice("");
  };

  const submitThanks = async () => {
    if (!thanksTarget) return;
    setThanksBusy(true); setThanksError("");
    try {
      await post(`/api/tasks/${id}/thanks`, { toUserId: thanksTarget.userId, tags: thanksTags, note: thanksNote.trim() });
      setThanksTarget(null);
      setNotice(`已向 ${thanksTarget.name} 送出感谢。`);
      await loadDetail(true);
    } catch (err) {
      setThanksError(err instanceof ApiError ? err.message : "感谢发送失败，请稍后再试");
    } finally { setThanksBusy(false); }
  };

  if (loading) return <LoadingBlock label="正在打开这件小事…" />;
  if (loadError || !data) {
    return (
      <div className="mx-auto max-w-xl py-16 text-center">
        <Alert tone="danger">{loadError || "没有找到这件互助"}</Alert>
        <button onClick={() => void loadDetail()} className={buttonClass("outline", "md", "mt-5")}>重新加载</button>
      </div>
    );
  }

  const { task, participants, permissions, publisherContact } = data;
  const isPublisher = permissions.canEdit || task.viewerRole === "publisher";
  const steps = stepsFor(task);
  const publisherContactValue = publisherContact ?? (isPublisher ? user.contact : undefined);
  const contacts = [
    { name: task.publisherName, contact: publisherContactValue, label: "发布者" },
    ...participants.map((p) => ({ name: p.name, contact: p.contact, label: p.role === "helper" ? "帮手" : "同行伙伴" })),
  ].filter((c) => c.contact);
  const handoffCounterparts = [
    ...(user.id === task.publisherId ? [] : [{
      id: task.publisherId, name: task.publisherName, label: task.kind === "together" ? "发起人" : "发布者",
      contact: publisherContactValue, avatarUrl: task.publisherAvatarUrl,
    }]),
    ...participants.filter((p) => p.userId !== user.id).map((p) => ({
      id: p.userId, name: p.name, label: p.role === "helper" ? "帮手" : "同行伙伴", contact: p.contact, avatarUrl: p.avatarUrl,
    })),
  ];
  const modalCopy = pendingAction ? ACTION_COPY[pendingAction] : null;
  const thanks = data.thanks ?? [];
  const thanksTargets = data.thanksTargets ?? [];
  const reputation = data.publisherReputation;
  const chat = data.chat;
  const hasFromCoord = isValidCoordinate(task.fromLat, task.fromLng);
  const hasToCoord = isValidCoordinate(task.toLat, task.toLng);
  const hasLocation = hasFromCoord || hasToCoord;
  const memberCount = task.kind === "together" ? task.filledCount + 1 : task.filledCount;
  const publisherInfo = [task.publisherCollege, task.publisherMajor, task.publisherGrade].filter(Boolean).join(" · ");

  const primaryButton = (() => {
    if (permissions.canAccept) return <Button size="lg" className="w-full" onClick={() => askAction("accept")}><HandHeart size={18} /> 举手，我来帮这个忙</Button>;
    if (permissions.canJoin) return <Button size="lg" className="w-full" onClick={() => askAction("join")}><Users size={18} /> 加入这次结伴</Button>;
    if (permissions.canSubmit) return <Button size="lg" className="w-full" onClick={() => askAction("submit")}><Check size={18} /> 我已完成，提交确认</Button>;
    if (permissions.canConfirm) return <Button size="lg" className="w-full" onClick={() => askAction("confirm")}><ShieldCheck size={18} /> 确认完成</Button>;
    if (permissions.canEnd) return <Button size="lg" className="w-full" onClick={() => askAction("end")}><Check size={18} /> 结束结伴</Button>;
    if (permissions.canEdit) return <Link href={`/tasks/new?edit=${task.id}`} className={buttonClass("primary", "lg", "w-full")}><RotateCcw size={17} /> 修改后重新提交</Link>;
    return null;
  })();

  return (
    <div className="mx-auto max-w-[1120px]">
      <Link href={user.role === "operator" ? "/ops/reviews" : "/hall"} className="-mt-2 mb-3 inline-flex min-h-11 items-center gap-1.5 text-xs font-medium text-muted transition hover:text-brand">
        <ArrowLeft size={14} /> {user.role === "operator" ? "返回审核队列" : "返回互助大厅"}
      </Link>

      <div className="mb-6 flex flex-wrap items-center gap-2">
        <Badge tone={task.kind === "together" ? "good" : "brand"}>{KIND_LABEL[task.kind]}</Badge>
        <Badge tone={statusTone(task.status)}>{STATUS_LABEL[task.status]}</Badge>
        {task.kind === "together" && ["full", "open"].includes(task.status) ? <span className="text-xs text-subtle">已有 {memberCount}/{task.capacity} 人（含发起人）</span> : null}
        {task.kind === "errand" && task.filledCount > 0 ? <span className="text-xs text-subtle">帮手 {task.filledCount}/{task.capacity}</span> : null}
        <span className="ml-auto text-xs text-subtle">发布于 {formatDateTime(task.createdAt)}</span>
      </div>

      {notice ? <Alert tone="good" className="reveal mb-5">{notice}</Alert> : null}

      <div className="grid items-start gap-7 lg:grid-cols-[minmax(0,1fr)_336px]">
        <div className="min-w-0 space-y-6">
          <header>
            <h1 className="font-serif text-[30px] font-bold leading-[1.35] tracking-tight text-ink sm:text-[36px] md:text-[40px]">{task.title}</h1>
            <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2">
              <Avatar name={task.publisherName} src={task.publisherAvatarUrl} size="md" />
              <div className="min-w-0 leading-tight">
                <p className="text-sm font-semibold text-ink">{task.publisherName} <span className="ml-1 text-xs font-normal text-subtle">发布者</span></p>
                {publisherInfo ? <p className="mt-1 text-[11px] text-muted">{publisherInfo}</p> : null}
                <p className="mt-1 text-[11px] text-subtle">
                  {reputation ? `已完成 ${reputation.completedCount} 次互助 · 收到 ${reputation.thanksCount} 份感谢` : "在校同学 · 已登录账号发布"}
                </p>
              </div>
              {reputation?.badges?.length ? (
                <div className="flex flex-wrap items-center gap-1.5 sm:ml-2">
                  {reputation.badges.slice(0, 3).map((badge) => <Badge key={badge} tone="good"><Star size={11} /> {badge}</Badge>)}
                </div>
              ) : null}
            </div>
          </header>

          {task.status === "rejected" && task.rejectReason ? (
            <Alert tone="danger"><span className="font-semibold">审核未通过原因：</span>{task.rejectReason}{isPublisher ? <span className="mt-1 block text-xs">你可以根据原因修改内容后重新提交。</span> : null}</Alert>
          ) : null}
          {task.status === "cancelled" && task.cancelReason ? (
            <Alert tone="danger"><span className="font-semibold">取消 / 下架原因：</span>{task.cancelReason}</Alert>
          ) : null}

          <section className="rounded-2xl border border-line bg-white p-5 md:p-7">
            <h2 className="flex items-center gap-2 text-sm font-bold text-ink"><FileText size={16} className="text-brand" /> 具体说明</h2>
            <p className="prose-clean mt-4 whitespace-pre-wrap text-[15px] leading-8 text-ink/85">{task.description}</p>

            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl bg-paper p-4">
                <p className="text-[11px] font-medium tracking-wide text-subtle">{task.kind === "together" ? "集合地点" : "起点 / 取件处"}</p>
                <p className="mt-2 flex items-start gap-2 text-sm font-semibold leading-relaxed text-ink"><MapPin size={16} className="mt-0.5 shrink-0 text-brand" />{task.locationFrom}</p>
              </div>
              <div className="rounded-2xl bg-paper p-4">
                <p className="text-[11px] font-medium tracking-wide text-subtle">{task.kind === "together" ? "目的地 / 活动地" : "送到 / 交接处"}</p>
                <p className="mt-2 flex items-start gap-2 text-sm font-semibold leading-relaxed text-ink"><MapPin size={16} className="mt-0.5 shrink-0 text-brand" />{task.locationTo}</p>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap gap-x-6 gap-y-3 border-t border-line pt-5 text-sm text-muted">
              <span className="flex items-center gap-2"><CalendarDays size={16} className="text-brand" />{task.kind === "together" ? "开始" : "希望开始"}：<span className="font-medium text-ink">{formatDateTime(task.startAt)}</span></span>
              {task.endAt ? <span className="flex items-center gap-2"><Clock size={16} className="text-brand" />预计结束：<span className="font-medium text-ink">{formatDateTime(task.endAt)}</span></span> : null}
              {task.kind === "together" && task.joinDeadline ? <span className="flex items-center gap-2"><Clock size={16} className="text-brand" />报名截止：<span className="font-medium text-ink">{formatDateTime(task.joinDeadline)}</span></span> : null}
              <span className="flex items-center gap-2"><Users size={16} className="text-brand" />{task.kind === "together" ? `已有 ${memberCount}/${task.capacity} 人（含发起人，最少 ${task.minParticipants} 人成行）` : `帮手 ${task.filledCount}/${task.capacity}`}</span>
            </div>
          </section>

          {hasLocation ? (
            <section data-testid="task-location-section" className="rounded-2xl border border-line bg-white p-5 md:p-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-sm font-bold text-ink"><MapPin size={16} className="text-brand" /> 地点位置</h2>
                <span className="text-[11px] text-subtle">高德地图 · 真实选点</span>
              </div>
              <TaskLocationMap
                kind={task.kind}
                fromLabel={task.locationFrom}
                toLabel={task.locationTo}
                fromLat={task.fromLat}
                fromLng={task.fromLng}
                toLat={task.toLat}
                toLng={task.toLng}
              />
              <p className="mt-3 text-xs leading-relaxed text-subtle">
                A：{task.locationFrom}　·　B：{task.locationTo}。
                {hasFromCoord && hasToCoord
                  ? " 地图来自发布者真实选点，两点连线仅表示位置关系，不用于导航或判断实际距离。"
                  : ` 当前只有${hasFromCoord ? "起点 / 集合地点" : "终点 / 目的地"}采集了真实坐标，地图只标出已选点的一端。`}
                具体交接请以双方在任务沟通中的约定为准。
              </p>
            </section>
          ) : null}

          <section className="rounded-2xl border border-line bg-white p-5 md:p-7">
            <h2 className="flex items-center gap-2 text-sm font-bold text-ink"><Users size={16} className="text-brand" /> 这次互助的伙伴</h2>
            <div className="mt-4 space-y-2.5">
              <div className="flex items-center gap-3 rounded-xl bg-paper px-4 py-3">
                <Avatar name={task.publisherName} src={task.publisherAvatarUrl} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-ink">{task.publisherName}</p>
                  <p className="mt-0.5 text-xs text-subtle">发布者{task.kind === "together" ? " · 发起人" : ""}{publisherInfo ? ` · ${publisherInfo}` : ""}</p>
                </div>
                {contacts.find((c) => c.name === task.publisherName) ? <span className="max-w-[140px] truncate rounded-lg bg-white px-2.5 py-1 text-[11px] text-muted md:max-w-[180px]">{contacts.find((c) => c.name === task.publisherName)?.contact}</span> : null}
              </div>
              {participants.map((p) => (
                <div key={p.id} className="flex items-center gap-3 rounded-xl bg-paper px-4 py-3">
                  <Avatar name={p.name} src={p.avatarUrl} size="md" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-ink">{p.name}</p>
                    <p className="mt-0.5 text-xs text-subtle">{p.role === "helper" ? "帮手" : "同行伙伴"}{p.state === "completed" ? " · 已完成" : ""}{[p.college, p.major, p.grade].filter(Boolean).length ? ` · ${[p.college, p.major, p.grade].filter(Boolean).join(" · ")}` : ""}</p>
                  </div>
                  {p.contact ? <span className="max-w-[140px] truncate rounded-lg bg-white px-2.5 py-1 text-[11px] text-muted md:max-w-[180px]">{p.contact}</span> : null}
                </div>
              ))}
              {participants.length === 0 ? <p className="rounded-xl border border-dashed border-line px-4 py-5 text-center text-xs text-subtle">还在等第一位愿意举手的伙伴。</p> : null}
            </div>
            {!permissions.canMessage ? <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-subtle"><Lock size={13} className="mt-0.5 shrink-0" /> 参与配对后，发布者和当前参与者才看得到彼此联系方式。</p> : null}
          </section>

          {permissions.canMessage ? (
            <HandoffCard
              kind={task.kind}
              status={task.status}
              title={task.title}
              locationFrom={task.locationFrom}
              locationTo={task.locationTo}
              startAt={task.startAt}
              endAt={task.endAt}
              joinDeadline={task.joinDeadline}
              counterparts={handoffCounterparts}
              chatHref={`/messages/${task.id}`}
            />
          ) : null}

          {task.status === "completed" ? (
            <section id="thanks" className="scroll-mt-24 rounded-2xl border border-line bg-white p-5 md:p-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-sm font-bold text-ink"><HeartHandshake size={16} className="text-brand" /> 彼此的感谢</h2>
                <span className="text-[11px] text-subtle">完成后互送感谢 · 可附最多 3 个标签</span>
              </div>
              {thanks.length > 0 ? (
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {thanks.map((t) => (
                    <article key={t.id} className="rounded-xl border border-line bg-paper/50 p-4">
                      <div className="flex items-center gap-2 text-xs text-muted"><Avatar name={t.fromName} size="sm" /><span className="font-semibold text-ink">{t.fromName}</span><ArrowRight size={12} /><span>{t.toName}</span><span className="ml-auto text-[10px] text-subtle">{relativeTime(t.createdAt)}</span></div>
                      {t.tags.length > 0 ? <div className="mt-2.5 flex flex-wrap gap-1.5">{t.tags.map((tag) => <Badge key={tag} tone="good">{tag}</Badge>)}</div> : null}
                      {t.note ? <p className="mt-2 text-xs leading-relaxed text-muted">“{t.note}”</p> : null}
                    </article>
                  ))}
                </div>
              ) : <p className="mt-3 rounded-xl border border-dashed border-line px-4 py-4 text-center text-xs text-subtle">还没有人送出感谢，向认真回应你的伙伴说声谢谢吧。</p>}
              {thanksTargets.length > 0 ? (
                <div className="mt-4 border-t border-line pt-4">
                  <p className="text-xs font-semibold text-ink">感谢这次一起完成互助的伙伴</p>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {thanksTargets.map((target) => (
                      <button key={target.userId} type="button" disabled={target.thanked} onClick={() => openThanks(target)} className={cn("inline-flex min-h-10 items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium transition", target.thanked ? "cursor-default border-line bg-paper text-subtle" : "border-brand/20 bg-brand-soft text-brand hover:bg-[#dfe8ff]")}>
                        <HeartHandshake size={14} /> {target.thanked ? `已感谢 ${target.name}` : `感谢 ${target.name}`} <span className="text-[10px] opacity-70">{target.role === "publisher" ? "发布者" : target.role === "helper" ? "帮手" : "同行伙伴"}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </section>
          ) : null}

          {permissions.canMessage ? (
            <section className="rounded-2xl border border-line bg-white p-5 md:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-bold text-ink">
                    <MessageCircle size={16} className="text-brand" /> 任务内沟通
                    {chat?.unreadCount ? <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-danger px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">{chat.unreadCount > 99 ? "99+" : chat.unreadCount}</span> : null}
                    <span className="rounded-full bg-paper px-2 py-0.5 text-[10px] font-medium text-subtle">仅发布者与参与伙伴可见</span>
                  </h2>
                  {chat?.lastMessage ? (
                    <p className="mt-3 max-w-[520px] truncate text-sm text-muted"><span className="font-medium text-ink">{chat.lastMessage.senderName}：</span>{chat.lastMessage.body}<span className="ml-2 text-[11px] text-subtle">{relativeTime(chat.lastMessage.createdAt)}</span></p>
                  ) : <p className="mt-3 text-sm text-muted">还没有消息。进入完整会话，和对方把时间、地点等细节说清楚。</p>}
                </div>
                <Link href={`/messages/${task.id}`} className={buttonClass("primary", "md", "shrink-0")}>
                  进入任务沟通 <ArrowRight size={16} />
                </Link>
              </div>
              <p className="mt-3 text-[11px] leading-relaxed text-subtle">完整会话会保存未读位置：打开后自动回到第一条未读消息，并在顶部消息入口同步未读数。</p>
            </section>
          ) : task.status !== "pending_review" && task.status !== "rejected" && task.status !== "cancelled" ? (
            <div className="flex items-start gap-3 rounded-2xl border border-dashed border-line bg-paper/40 px-5 py-4 text-xs leading-relaxed text-muted">
              <Lock size={16} className="mt-0.5 shrink-0 text-subtle" />
              任务沟通与联系方式只对发布者和已配对的伙伴开放。想参与的话，举手接下或加入这件互助。
            </div>
          ) : null}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-24">
          <div className="rounded-2xl border border-line bg-white p-5">
            <div className="flex items-start gap-3">
              <span className={cn("mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl", task.status === "completed" ? "bg-good-soft text-good" : task.status === "rejected" || task.status === "cancelled" ? "bg-danger-soft text-danger" : "bg-brand-soft text-brand")}>
                {task.status === "awaiting_confirmation" ? <AlertTriangle size={17} /> : task.status === "completed" ? <Check size={17} /> : <ShieldCheck size={17} />}
              </span>
              <div>
                <p className="text-sm font-bold text-ink">{STATUS_LABEL[task.status]}</p>
                <p className="mt-1 text-xs leading-relaxed text-muted">{statusNote(task, task.viewerRole ?? null, isPublisher)}</p>
              </div>
            </div>

            <div className="mt-5 space-y-2.5">
              <div className="hidden lg:block">{primaryButton}</div>
              {permissions.canCancel ? <Button variant="outline" className="w-full" onClick={() => askAction("cancel")}>取消这件互助</Button> : null}
              {permissions.canWithdraw ? <button onClick={() => askAction("withdraw")} className="flex min-h-11 w-full touch-manipulation items-center justify-center rounded-xl px-4 py-2.5 text-xs font-medium text-muted transition hover:bg-danger-soft hover:text-danger">{task.kind === "errand" ? "接不了？退出这件代办" : "去不了？退出这次结伴"}</button> : null}
            </div>

            {task.viewerRole === "publisher" && task.status === "pending_review" ? (
              <div className="mt-4 rounded-xl bg-warn-soft px-3.5 py-3 text-xs leading-relaxed text-warn">内容命中敏感规则，已进入人工复核队列。通过后会出现在大厅；若被驳回，你可以按原因修改后重新提交。</div>
            ) : null}
            {task.status === "pending_review" && user.role === "operator" ? (
              <Link href={`/ops/reviews/${task.id}`} className={buttonClass("primary", "md", "mt-4 w-full")}>进入审核工作台 <ArrowRight size={16} /></Link>
            ) : null}
            {task.status === "awaiting_confirmation" && isPublisher ? (
              <p className="mt-3 text-center text-[11px] leading-relaxed text-subtle">请先与对方确认这件小事是否已按约定完成。确认后不可撤销。</p>
            ) : null}
            {permissions.canReport || permissions.canReportInTask ? (
              <div className="mt-4 border-t border-line pt-3">
                <button type="button" disabled={reported} onClick={() => { setReportScope(permissions.canReport ? "public" : "in_task"); setReportOpen(true); setReportError(""); }} className="flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-muted transition hover:bg-danger-soft hover:text-danger disabled:cursor-default disabled:bg-paper disabled:text-subtle">
                  <Flag size={13} /> {reported ? "举报已提交，等待运营处理" : permissions.canReport ? "举报这条内容" : "举报任务内问题"}
                </button>
              </div>
            ) : null}
          </div>

          <div className="rounded-2xl border border-line bg-white p-5">
            <h3 className="text-xs font-bold tracking-wide text-ink">这件互助的进度</h3>
            <ol className="mt-4 space-y-3.5">
              {steps.labels.map((label, index) => {
                const done = index < steps.active;
                const current = index === steps.active;
                return (
                  <li key={label} className="flex items-center gap-3 text-xs">
                    <span className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-full border text-[10px] font-bold", done ? "border-good bg-good-soft text-good" : current ? "border-brand bg-brand text-white" : "border-line text-subtle")}>
                      {done ? <Check size={12} /> : index + 1}
                    </span>
                    <span className={cn(current ? "font-semibold text-ink" : done ? "text-muted" : "text-subtle")}>{label}</span>
                    {current ? <span className="ml-auto rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-medium text-brand">当前</span> : null}
                  </li>
                );
              })}
            </ol>
          </div>

          <div className="rounded-2xl bg-paper p-4 text-[11px] leading-relaxed text-muted">
            <p className="font-semibold text-ink">安全提醒</p>
            <p className="mt-1">举手只做无偿互助。遇到转账、代付、代写或让你不舒服的要求，请停止沟通并联系平台运营，也可以通过任务页右上方的举报入口反馈。</p>
          </div>
        </aside>
      </div>

      {primaryButton ? (
        <div className="sticky bottom-[max(64px,calc(54px+env(safe-area-inset-bottom)))] z-30 mt-5 rounded-2xl border border-line bg-white/95 p-2.5 shadow-[0_18px_40px_-18px_rgba(20,32,51,0.35)] backdrop-blur-xl md:bottom-3 lg:hidden">
          {primaryButton}
        </div>
      ) : null}

      {pendingAction && modalCopy ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/35 px-0 backdrop-blur-[2px] sm:items-center sm:px-5" role="dialog" aria-modal="true" aria-labelledby="action-dialog-title" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) setPendingAction(null); }}>
          <div className="reveal w-full max-w-[460px] rounded-t-[24px] border border-line bg-white p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-[0_24px_80px_-20px_rgba(20,32,51,0.4)] sm:rounded-[24px] sm:pb-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[11px] font-semibold tracking-[0.14em] text-brand">请再确认一次</p>
                <h2 id="action-dialog-title" className="mt-1.5 font-serif text-2xl font-bold tracking-tight text-ink">{modalCopy.title}</h2>
              </div>
              <button onClick={() => { if (!busy) setPendingAction(null); }} disabled={busy} className="-mr-2 -mt-2 grid h-11 w-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-paper hover:text-ink" aria-label="关闭"><X size={18} /></button>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-muted">{modalCopy.desc}</p>
            <div className="mt-3 rounded-xl bg-paper px-4 py-3 text-xs font-medium leading-relaxed text-ink">{task.title}</div>
            {pendingAction === "cancel" ? (
              <div className="mt-4">
                <label htmlFor="cancel-reason" className="text-sm font-semibold text-ink">取消原因 <span className="text-brand">*</span></label>
                <Textarea id="cancel-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="例如：临时有课，时间冲突了，抱歉。" maxLength={300} className="mt-2 min-h-[92px]" autoFocus />
                <p className="mt-1.5 text-[11px] text-subtle">原因会随通知发给已经加入的同学。</p>
              </div>
            ) : null}
            {actionError ? <p className="mt-3 text-xs font-medium text-danger" role="alert">{actionError}</p> : null}
            <div className="mt-6 flex gap-3">
              <Button variant="outline" className="flex-1" onClick={() => setPendingAction(null)} disabled={busy}>先不操作</Button>
              <Button variant={pendingAction === "withdraw" || pendingAction === "cancel" ? "danger" : "primary"} className="flex-1" onClick={() => void runAction()} loading={busy}>{!busy ? modalCopy.confirm : "正在处理…"}</Button>
            </div>
          </div>
        </div>
      ) : null}

      {reportOpen ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/35 px-0 backdrop-blur-[2px] sm:items-center sm:px-5" role="dialog" aria-modal="true" aria-labelledby="report-dialog-title" onMouseDown={(e) => { if (e.target === e.currentTarget && !reportBusy) setReportOpen(false); }}>
          <div className="reveal w-full max-w-[460px] rounded-t-[24px] border border-line bg-white p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-[0_24px_80px_-20px_rgba(20,32,51,0.4)] sm:rounded-[24px] sm:pb-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[11px] font-semibold tracking-[0.14em] text-danger">平台治理</p>
                <h2 id="report-dialog-title" className="mt-1.5 font-serif text-2xl font-bold tracking-tight text-ink">{reportScope === "in_task" ? "举报任务内问题" : "举报这条内容"}</h2>
              </div>
              <button onClick={() => { if (!reportBusy) setReportOpen(false); }} disabled={reportBusy} className="-mr-2 -mt-2 grid h-11 w-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-paper hover:text-ink" aria-label="关闭"><X size={18} /></button>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-muted">{reportScope === "in_task" ? "作为这次互助的参与者，你可以反馈沟通中的不当言行、交易诱导或其他违规情况。运营会结合任务上下文核对，不会向对方公开你的身份。" : "举报会交给运营人员核对原文后处理，不会自动下架，也不会向对方公开你的身份。请勿提交与事实不符的内容。"}</p>
            <div className="mt-4 space-y-3">
              <div>
                <label htmlFor="report-category" className="text-sm font-semibold text-ink">问题类型</label>
                <select id="report-category" value={reportCategory} onChange={(e) => setReportCategory(e.target.value as (typeof REPORT_CATEGORIES)[number])} className={cn(selectClass, "mt-2")}>{REPORT_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}</select>
              </div>
              <div>
                <label htmlFor="report-reason" className="text-sm font-semibold text-ink">举报原因 <span className="text-brand">*</span></label>
                <Textarea id="report-reason" value={reportReason} onChange={(e) => setReportReason(e.target.value)} placeholder="请具体说明你看到的问题，例如要求垫付转账、代写代考或言语骚扰。" maxLength={200} className="mt-2 min-h-[96px]" />
              </div>
            </div>
            {reportError ? <p className="mt-3 text-xs font-medium text-danger" role="alert">{reportError}</p> : null}
            <div className="mt-6 flex gap-3">
              <Button variant="outline" className="flex-1" onClick={() => setReportOpen(false)} disabled={reportBusy}>先不举报</Button>
              <Button variant="danger" className="flex-1" onClick={() => void submitReport()} loading={reportBusy}>{!reportBusy ? "提交举报" : "正在提交…"}</Button>
            </div>
          </div>
        </div>
      ) : null}

      {thanksTarget ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/35 px-0 backdrop-blur-[2px] sm:items-center sm:px-5" role="dialog" aria-modal="true" aria-labelledby="thanks-dialog-title" onMouseDown={(e) => { if (e.target === e.currentTarget && !thanksBusy) setThanksTarget(null); }}>
          <div className="reveal w-full max-w-[460px] rounded-t-[24px] border border-line bg-white p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] shadow-[0_24px_80px_-20px_rgba(20,32,51,0.4)] sm:rounded-[24px] sm:pb-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[11px] font-semibold tracking-[0.14em] text-brand">认真回应值得被记住</p>
                <h2 id="thanks-dialog-title" className="mt-1.5 font-serif text-2xl font-bold tracking-tight text-ink">向 {thanksTarget.name} 送份感谢</h2>
              </div>
              <button onClick={() => { if (!thanksBusy) setThanksTarget(null); }} disabled={thanksBusy} className="-mr-2 -mt-2 grid h-11 w-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-paper hover:text-ink" aria-label="关闭"><X size={18} /></button>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-muted">感谢会展示在这件互助里，也会同步给对方。每件互助对同一位伙伴只能感谢一次。</p>
            <p className="mt-4 text-xs font-semibold text-ink">选几个贴切的标签 <span className="font-normal text-subtle">（可选，最多 3 个）</span></p>
            <div className="mt-2 flex flex-wrap gap-2">
              {THANKS_TAGS.map((tag) => {
                const selected = thanksTags.includes(tag);
                return <button key={tag} type="button" aria-pressed={selected} onClick={() => setThanksTags((cur) => selected ? cur.filter((x) => x !== tag) : cur.length >= 3 ? cur : [...cur, tag])} className={cn("min-h-10 rounded-xl border px-3.5 py-2 text-xs font-medium transition", selected ? "border-brand bg-brand text-white" : "border-line bg-white text-muted hover:border-brand/40 hover:text-brand")}>{tag}</button>;
              })}
            </div>
            <label htmlFor="thanks-note" className="mt-4 block text-xs font-semibold text-ink">想说的话 <span className="font-normal text-subtle">（可选）</span></label>
            <Textarea id="thanks-note" value={thanksNote} onChange={(e) => setThanksNote(e.target.value)} placeholder="例如：谢谢你冒雨帮我送文件，特别准时靠谱！" maxLength={120} className="mt-2 min-h-[88px]" />
            <p className="mt-1 text-right text-[11px] text-subtle">{thanksNote.length}/120</p>
            {thanksError ? <p className="mt-1 text-xs font-medium text-danger" role="alert">{thanksError}</p> : null}
            <div className="mt-5 flex gap-3">
              <Button variant="outline" className="flex-1" onClick={() => setThanksTarget(null)} disabled={thanksBusy}>先不送</Button>
              <Button className="flex-1" onClick={() => void submitThanks()} loading={thanksBusy}>{!thanksBusy ? <><HeartHandshake size={16} /> 送出感谢</> : "正在送出…"}</Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
