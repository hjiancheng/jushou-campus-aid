import Link from "next/link";
import {
  ArrowRight, CalendarDays, CheckCircle2, ClipboardList, MapPin, MessageCircle, ShieldAlert, Users,
} from "lucide-react";
import { Avatar, buttonClass } from "@/components/ui";
import { formatDateTime, KIND_LABEL } from "@/lib/client/format";
import { cn } from "@/lib/client/cn";
import type { TaskKind, TaskStatus } from "@/lib/shared/types";

export interface HandoffCounterpart {
  id: string;
  name: string;
  label: string;
  contact?: string;
  avatarUrl?: string | null;
}

interface HandoffCardProps {
  kind: TaskKind;
  status: TaskStatus;
  title: string;
  locationFrom: string;
  locationTo: string;
  startAt: string;
  endAt: string | null;
  joinDeadline?: string | null;
  counterparts: HandoffCounterpart[];
  chatHref: string;
}

const ERRAND_CHECKS = [
  { title: "时间与地点", detail: "出发前确认能否按时到、具体在哪一侧交付；临时变动先在任务沟通里说清。" },
  { title: "物品与完成标准", detail: "核对数量、包装、交接方式和“算完成”的标准；不代收来源不明或违禁物品。" },
  { title: "费用边界", detail: "不转账、不垫付、不代付。确有必要的公共交通等成本，请事先说明并自行协商，平台不经手资金。" },
  { title: "隐私与安全", detail: "联系方式只用于本次互助，不截图外传；优先在公共场所交接，不让陌生人单独进入宿舍。" },
] as const;

const TOGETHER_CHECKS = [
  { title: "集合与联络", detail: "确认集合时间、明显地标，以及迟到或找不到人时怎么联系；不要默认对方已看到上一条消息。" },
  { title: "行程与各自负责", detail: "先说清路线、强度、返程安排和需要自备的物品；不擅自替同伴承诺消费或报名收费项目。" },
  { title: "变更与结束", detail: "出发前可以退出；临时变化请尽早说。到达开始时间后由发起人结束结伴，结束后仍可回看记录。" },
  { title: "隐私与安全", detail: "只在群内沟通或使用必要联系方式；不泄露住址、证件等敏感信息，不单独前往偏僻地点。" },
] as const;

function counterpartHint(counterparts: HandoffCounterpart[]): string {
  const named = counterparts.slice(0, 2).map((item) => item.name).join("、");
  return named || "对方";
}

export function HandoffCard({
  kind, status, title, locationFrom, locationTo, startAt, endAt, joinDeadline, counterparts, chatHref,
}: HandoffCardProps) {
  const completed = status === "completed";
  const checks = kind === "errand" ? ERRAND_CHECKS : TOGETHER_CHECKS;
  const names = counterpartHint(counterparts);

  return (
    <section
      aria-label="沟通交接卡"
      data-testid="handoff-card"
      className="overflow-hidden rounded-2xl border border-brand/15 bg-white shadow-[0_18px_50px_-38px_rgba(24,54,125,0.45)]"
    >
      <div className="border-b border-brand/10 bg-gradient-to-br from-brand-soft/85 via-white to-[#fffaf1] p-5 md:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-brand/15 bg-white/80 px-2.5 py-1 text-[10px] font-semibold text-brand">
            <ClipboardList size={12} /> {completed ? "配对后可见 · 交接备忘" : "配对后可见 · 沟通交接卡"}
          </span>
          <span className="text-[10px] text-subtle">仅用于本次互助 · 不会自动改变任务状态</span>
        </div>
        <h2 className="mt-3 font-serif text-[22px] font-bold leading-snug tracking-tight text-ink md:text-[26px]">
          {completed ? "这次交接，已经好好收尾。" : "见面前，把这几件事对齐。"}
        </h2>
        <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-muted">
          {completed
            ? "回看这次互助的约定和边界；如果还有需要补充说明的事，仍可在任务沟通里联系对方。"
            : `你和${names}已经配对，可以在任务沟通里确认细节，再把下面几件事说清楚；平台不替代你们作约定，也不担保结果。`}
        </p>

        <div className="mt-4">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold text-ink"><Users size={13} className="text-brand" /> 你的对接人</p>
          <div className="mt-2 flex flex-wrap gap-2.5">
            {counterparts.length === 0 ? <p className="text-xs text-subtle">暂无其他参与者信息，请以任务沟通里的成员为准。</p> : counterparts.map((person) => (
              <div key={person.id} className="flex min-w-[200px] flex-1 items-center gap-2.5 rounded-xl border border-line bg-white/85 px-3 py-2.5 sm:max-w-[310px]">
                <Avatar name={person.name} src={person.avatarUrl} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-ink">{person.name}<span className="ml-1.5 font-normal text-subtle">{person.label}</span></p>
                  <p className="mt-0.5 truncate text-[11px] text-muted">{person.contact ? `联系方式：${person.contact}` : "未填写联系方式，可在任务沟通里约定"}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="grid gap-5 p-5 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] md:p-6">
        <div>
          <p className="text-[11px] font-semibold tracking-wide text-subtle">本次约定速览</p>
          <p className="mt-2 text-sm font-semibold leading-snug text-ink">{title}</p>
          <span className="mt-2 inline-flex rounded-full bg-paper px-2.5 py-0.5 text-[10px] font-medium text-muted">{KIND_LABEL[kind]}</span>
          <dl className="mt-3.5 space-y-2.5">
            <div className="flex items-start gap-2.5 rounded-xl bg-paper/65 px-3 py-2.5">
              <CalendarDays size={15} className="mt-0.5 shrink-0 text-brand" />
              <div className="min-w-0">
                <dt className="text-[10px] font-medium text-subtle">{kind === "together" ? "集合 / 开始时间" : "希望开始时间"}</dt>
                <dd className="mt-0.5 text-xs font-medium leading-relaxed text-ink">{formatDateTime(startAt)}</dd>
                {endAt ? <dd className="text-[11px] text-muted">结束：{formatDateTime(endAt)}</dd> : null}
                {kind === "together" && joinDeadline ? <dd className="text-[11px] text-muted">报名截止：{formatDateTime(joinDeadline)}</dd> : null}
              </div>
            </div>
            <div className="flex items-start gap-2.5 rounded-xl bg-paper/65 px-3 py-2.5">
              <MapPin size={15} className="mt-0.5 shrink-0 text-brand" />
              <div className="min-w-0">
                <dt className="text-[10px] font-medium text-subtle">{kind === "together" ? "集合地点 → 活动地点" : "取件 / 起点 → 送达 / 终点"}</dt>
                <dd className="mt-0.5 text-xs font-medium leading-relaxed text-ink">{locationFrom}<ArrowRight size={11} className="mx-1 inline text-subtle" aria-hidden />{locationTo}</dd>
                <dd className="mt-0.5 text-[11px] leading-relaxed text-subtle">具体到哪个门口/楼栋，请在任务沟通里再确认。</dd>
              </div>
            </div>
          </dl>
        </div>

        <div>
          <p className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-subtle"><CheckCircle2 size={13} className="text-brand" /> {completed ? "回看这四件事" : "见面前核对这四件事"}</p>
          <ol className="mt-2.5 space-y-2.5">
            {checks.map((item, index) => (
              <li key={item.title} className="flex items-start gap-2.5">
                <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-brand-soft text-[10px] font-bold text-brand">{index + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold leading-snug text-ink">{item.title}</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-muted">{item.detail}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>

      <div className="mx-5 mb-5 flex flex-col gap-3 rounded-xl border border-warn/25 bg-warn-soft/65 px-4 py-3.5 text-xs leading-relaxed text-ink/85 md:mx-6 md:mb-6 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 items-start gap-2.5">
          <ShieldAlert size={16} className="mt-0.5 shrink-0 text-warn" />
          <p>
            <span className="font-semibold text-ink">边界提醒：</span>
            只做无偿校园互助，平台不提供担保、垫付或代收资金。遇到借钱、垫付、代付、代写代考、索要验证码，或让你不舒服的要求，请停止沟通并通过任务页举报。
          </p>
        </div>
        <Link href={chatHref} className={buttonClass("outline", "sm", "shrink-0 bg-white/80")}>
          <MessageCircle size={14} /> 去任务沟通
        </Link>
      </div>
    </section>
  );
}
