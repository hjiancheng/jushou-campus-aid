"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  AlertTriangle, Check, Info, LoaderCircle, MessageCircle, RotateCcw, Send, ShieldCheck, Sparkles,
} from "lucide-react";
import { Badge, Button } from "@/components/ui";
import { ApiError, post } from "@/lib/client/api";
import { cn } from "@/lib/client/cn";
import { formatDateTime, KIND_LABEL, SEVERITY_LABEL, toLocalInput } from "@/lib/client/format";
import { TASK_CATEGORIES, type TaskCategory } from "@/lib/shared/categories";
import type { RiskFlag, Severity, TaskKind } from "@/lib/shared/types";

/** AI 草稿里可能返回、且发布表单能接纳的字段（不含坐标：发布表单不收集坐标，编辑时由页面保留原坐标）。 */
export type SuggestableField =
  | "kind"
  | "category"
  | "title"
  | "description"
  | "locationFrom"
  | "locationTo"
  | "startAt"
  | "endAt"
  | "capacity"
  | "minParticipants"
  | "joinDeadline";

export interface PublishAiValues {
  kind: TaskKind;
  category: TaskCategory;
  title: string;
  description: string;
  locationFrom: string;
  locationTo: string;
  startAt: string;
  endAt: string;
  capacity: number;
  minParticipants: number;
  joinDeadline: string;
}

export type PublishAiPatch = Partial<Pick<PublishAiValues, SuggestableField>>;

const MAX_MESSAGE = 500;
const MIN_MESSAGE = 4;

const FIELD_ORDER: SuggestableField[] = [
  "kind", "category", "title", "description", "locationFrom", "locationTo", "startAt", "endAt", "capacity", "minParticipants", "joinDeadline",
];

const FIELD_LABEL: Record<SuggestableField, string> = {
  kind: "互助类型",
  category: "互助类别",
  title: "标题",
  description: "任务描述",
  locationFrom: "起点 / 集合地点",
  locationTo: "终点 / 目的地",
  startAt: "开始时间",
  endAt: "结束时间",
  capacity: "总人数（含发起人）",
  minParticipants: "最少成行人数（含发起人）",
  joinDeadline: "报名截止时间",
};

const QUICK_PROMPTS = [
  "帮我把这段话整理成求助：周六下午想请人帮忙，把一箱书从宿舍搬到图书馆",
  "我只是想发结伴学习：周三晚上七点，图书馆三楼一起备考",
  "周五傍晚找人一起慢跑 3 公里，学校操场东门集合",
];

interface Suggestion {
  field: SuggestableField;
  value: string | number;
  display: string;
  /** 接口返回了该字段，但内容无法安全写入表单时给出的人工处理说明。 */
  invalid?: string;
}

interface AiView {
  reply: string;
  suggestions: Suggestion[];
  missingFields: string[];
  flags: RiskFlag[];
  riskHints: string[];
  reviewId: string;
  provider: string;
  model: string;
  configured: boolean | null;
  source: string;
  sourceLabel: string;
  sourceTone: "brand" | "warn" | "neutral";
  suggestedAction: string;
  conversationId: string;
  turn: number;
  clarifyingQuestion: string;
  policyRefs: Array<{ id: string; title: string; detail: string; matchedBy: string[] }>;
  toolChecks: Array<{ id: string; label: string; status: "pass" | "warn"; detail: string }>;
}

interface ChatTurn {
  id: string;
  userText: string;
  status: "pending" | "success" | "error";
  view?: AiView;
  error?: string;
  errorTitle?: string;
  errorCode?: string;
  /** 用户对某条回复里各字段复选框的显式勾选；未出现的字段使用默认策略。 */
  selection?: Partial<Record<SuggestableField, boolean>>;
  /** 已经写入表单的字段；同一份草稿里采纳过的不再重复采纳。 */
  adopted?: SuggestableField[];
}

type Dict = Record<string, unknown>;

function asDict(value: unknown): Dict | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Dict) : null;
}

function asText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function asTextList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    const text = asText(item);
    if (text && !out.includes(text)) out.push(text);
  }
  return out;
}

function asFlags(value: unknown): RiskFlag[] {
  if (!Array.isArray(value)) return [];
  const flags: RiskFlag[] = [];
  for (const item of value) {
    const rec = asDict(item);
    if (!rec) continue;
    const category = asText(rec.category);
    const reason = asText(rec.reason);
    if (!category && !reason) continue;
    const severityRaw = asText(rec.severity);
    const severity: Severity = severityRaw === "high" || severityRaw === "medium" || severityRaw === "low" ? severityRaw : "low";
    flags.push({
      category: category || "风险提示",
      quote: asText(rec.quote),
      reason,
      severity,
      source: rec.source === "ai" ? "ai" : "rule",
    });
  }
  return flags;
}

function asPolicyRefs(value: unknown): AiView["policyRefs"] {
  if (!Array.isArray(value)) return [];
  const out: AiView["policyRefs"] = [];
  for (const item of value) {
    const rec = asDict(item);
    const id = asText(rec?.id);
    const title = asText(rec?.title);
    const detail = asText(rec?.detail);
    if (id && title && detail) out.push({ id, title, detail, matchedBy: asTextList(rec?.matchedBy).slice(0, 6) });
  }
  return out;
}

function asToolChecks(value: unknown): AiView["toolChecks"] {
  if (!Array.isArray(value)) return [];
  const out: AiView["toolChecks"] = [];
  for (const item of value) {
    const rec = asDict(item);
    const id = asText(rec?.id);
    const label = asText(rec?.label);
    const detail = asText(rec?.detail);
    if (id && label && detail) out.push({ id, label, status: rec?.status === "pass" ? "pass" : "warn", detail });
  }
  return out;
}

function asPositiveInt(value: unknown): number {
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 0;
}

function dedupeFlags(flags: RiskFlag[]): RiskFlag[] {
  const seen = new Set<string>();
  const out: RiskFlag[] = [];
  for (const flag of flags) {
    const key = `${flag.category}|${flag.quote}|${flag.reason}|${flag.severity}|${flag.source}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(flag);
  }
  return out;
}

function formatLocalInput(local: string): string {
  const date = new Date(local);
  if (Number.isNaN(date.getTime())) return local;
  return formatDateTime(date.toISOString(), true);
}

/**
 * 草稿时间 → datetime-local 输入框可用的本地时间字符串。
 * 无时区的 "YYYY-MM-DDTHH:mm" 按 AI 提示词的约定视为北京时间（+08:00），再转成浏览器本地时间；
 * 带时区或 Z 的 ISO 字符串直接按其时区解析。无法解析时返回 null，由界面提示人工设置。
 */
function normalizeDraftDateTime(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;
  const wall = text.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(?::\d{2})?$/);
  if (wall) {
    const date = new Date(`${wall[1]}T${wall[2]}:00+08:00`);
    return Number.isNaN(date.getTime()) ? null : toLocalInput(date.toISOString());
  }
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : toLocalInput(date.toISOString());
}

/** 只消费接口真实返回的内容（兼容 result 包装与旧版扁平字段），不伪造任何“本地 AI 建议”。 */
function normalizeAiResponse(raw: unknown): AiView | null {
  const root = asDict(raw);
  if (!root) return null;
  const result = asDict(root.result) ?? {};
  const resultSuggested = asDict(result.suggestedFields) ?? {};
  const rootSuggested = asDict(root.suggestedFields) ?? {};

  const pickValue = (key: string): unknown => {
    for (const source of [result, root, resultSuggested, rootSuggested]) {
      const value = source[key];
      if (value !== undefined && value !== null && value !== "") return value;
    }
    return undefined;
  };

  const reply = asText(result.reply) || asText(result.summary) || asText(root.reply) || asText(root.summary);

  const suggestions: Suggestion[] = [];

  const rawKind = pickValue("kind");
  let draftKind: TaskKind | null = null;
  if (rawKind !== undefined) {
    if (rawKind === "errand" || rawKind === "together") {
      draftKind = rawKind;
      suggestions.push({ field: "kind", value: draftKind, display: KIND_LABEL[draftKind] });
    } else if (typeof rawKind === "string") {
      suggestions.push({ field: "kind", value: "", display: rawKind, invalid: "无法识别的互助类型，请手动选择" });
    }
  }
  // 草稿明确是“举手代办”时，结伴专属字段不展示、不采纳。
  const includeGroupFields = draftKind !== "errand";

  const addText = (field: "title" | "description" | "category" | "locationFrom" | "locationTo", maxLength: number) => {
    const rawValue = pickValue(field);
    if (rawValue === undefined) return;
    if (typeof rawValue !== "string") {
      suggestions.push({ field, value: "", display: String(rawValue), invalid: "该字段返回格式无法识别，请手动填写" });
      return;
    }
    const text = rawValue.trim();
    if (!text) return;
    if (field === "category") {
      if ((TASK_CATEGORIES as readonly string[]).includes(text)) {
        suggestions.push({ field, value: text as TaskCategory, display: text });
      } else {
        suggestions.push({ field, value: "", display: text, invalid: `不在平台支持的类别中（${TASK_CATEGORIES.join("、")}），请手动选择` });
      }
      return;
    }
    if (text.length > maxLength) {
      suggestions.push({ field, value: "", display: text, invalid: `超过 ${maxLength} 字上限，请手动精简` });
      return;
    }
    suggestions.push({ field, value: text, display: text });
  };
  addText("title", 50);
  addText("description", 800);
  addText("category", 20);
  addText("locationFrom", 60);
  addText("locationTo", 60);

  const addTime = (field: "startAt" | "endAt" | "joinDeadline") => {
    const rawValue = pickValue(field);
    if (rawValue === undefined) return;
    if (typeof rawValue !== "string") {
      suggestions.push({ field, value: "", display: String(rawValue), invalid: "时间格式无法识别，请手动设置" });
      return;
    }
    const text = rawValue.trim();
    if (!text) return;
    const normalized = normalizeDraftDateTime(text);
    if (!normalized) {
      suggestions.push({ field, value: "", display: text, invalid: "时间格式无法识别，请手动设置" });
      return;
    }
    const parsed = new Date(normalized);
    suggestions.push({ field, value: normalized, display: Number.isNaN(parsed.getTime()) ? text : formatDateTime(parsed.toISOString(), true) });
  };
  addTime("startAt");
  if (includeGroupFields) {
    addTime("endAt");
    addTime("joinDeadline");
  }

  const addNumber = (field: "capacity" | "minParticipants") => {
    if (!includeGroupFields) return;
    const rawValue = pickValue(field);
    if (rawValue === undefined) return;
    const num = typeof rawValue === "number" ? rawValue : typeof rawValue === "string" && rawValue.trim() !== "" ? Number(rawValue) : NaN;
    if (Number.isInteger(num) && num >= 1 && num <= 6) {
      suggestions.push({ field, value: num, display: `${num} 人（含发起人）` });
    } else {
      suggestions.push({ field, value: "", display: String(rawValue), invalid: "人数需为 1–6 的整数，请手动调整" });
    }
  };
  addNumber("capacity");
  addNumber("minParticipants");

  suggestions.sort((a, b) => FIELD_ORDER.indexOf(a.field) - FIELD_ORDER.indexOf(b.field));

  const collectText = (...lists: unknown[]): string[] => {
    const out: string[] = [];
    for (const list of lists) {
      for (const item of asTextList(list)) if (!out.includes(item)) out.push(item);
    }
    return out;
  };
  const missingFields = collectText(result.missingFields, root.missingFields);
  const riskHints = collectText(result.riskHints, root.riskHints);
  const flags = dedupeFlags([...asFlags(result.riskFlags), ...asFlags(root.riskFlags), ...asFlags(root.ruleFlags)]);

  const reviewId = asText(root.reviewId) || asText(result.reviewId);
  const provider = asText(result.provider) || asText(root.provider);
  const model = asText(result.model) || asText(root.model);
  const configuredRaw = pickValue("configured");
  const configured = typeof configuredRaw === "boolean" ? configuredRaw : null;
  const source = asText(result.source) || asText(root.source);
  const suggestedAction = asText(result.suggestedAction) || asText(root.suggestedAction);
  const conversationId = asText(result.conversationId) || asText(root.conversationId);
  const turn = asPositiveInt(result.turn) || asPositiveInt(root.turn);
  const clarifyingQuestion = asText(result.clarifyingQuestion) || asText(root.clarifyingQuestion);
  const policyRefs = asPolicyRefs(result.policyRefs ?? root.policyRefs);
  const toolChecks = asToolChecks(result.toolChecks ?? root.toolChecks);

  const hasMeta = Boolean(reviewId || provider || model || configured !== null || source);
  if (!reply && suggestions.length === 0 && missingFields.length === 0 && flags.length === 0 && riskHints.length === 0 && !hasMeta) return null;

  let sourceLabel = "AI 辅助整理";
  let sourceTone: "brand" | "warn" | "neutral" = "neutral";
  if (source === "local") {
    sourceLabel = "本地规则整理（非模型生成）";
    sourceTone = "warn";
  } else if (source === "llm") {
    sourceLabel = "模型辅助整理";
    sourceTone = "brand";
  } else if (source) {
    sourceLabel = `来源：${source}`;
    sourceTone = "neutral";
  } else if (configured === false) {
    sourceLabel = "模型未配置 · 非模型生成";
    sourceTone = "warn";
  } else if (provider || model) {
    sourceLabel = "模型辅助整理";
    sourceTone = "brand";
  }

  return {
    reply, suggestions, missingFields, flags, riskHints, reviewId, provider, model, configured,
    source, sourceLabel, sourceTone, suggestedAction, conversationId, turn, clarifyingQuestion, policyRefs, toolChecks,
  };
}

interface AiFailure {
  title: string;
  message: string;
  code: string;
}

function describeFailure(err: unknown): AiFailure {
  if (err instanceof ApiError) {
    const code = err.code || "ERROR";
    if (err.status === 503 || code === "AI_NOT_CONFIGURED") {
      return { title: "AI 助手暂未配置模型", message: err.message || "AI 小助手尚未配置模型密钥，请稍后重试或直接手动填写。", code };
    }
    if (err.status === 502 || code === "AI_FAILED") {
      return { title: "AI 助手这次没有帮上忙", message: err.message || "模型暂时没有给出可用结果，请稍后重试。", code };
    }
    if (err.status === 404 || code === "AI_CONVERSATION_NOT_FOUND") {
      return { title: "上一段对话已失效", message: "无法继续上一段整理对话，请重新发送一条描述开始新的对话；左侧已填写内容不会丢失。", code };
    }
    if (err.status === 400) {
      const detail = Object.values(err.fieldErrors ?? {}).flat().find((item): item is string => Boolean(item));
      return { title: "这段描述需要调整", message: detail || err.message || "请检查描述内容后重试。", code };
    }
    if (err.status === 401 || err.status === 403) {
      return { title: "登录状态可能已失效", message: err.message || "请重新登录后再试，或先手动填写。", code };
    }
    if (err.status === 0 || code === "NETWORK_ERROR") {
      return { title: "无法连接 AI 助手", message: err.message || "网络似乎开了小差，请检查网络后重试；你仍可以继续手动填写。", code };
    }
    return { title: "AI 助手暂时不可用", message: err.message || "请稍后重试，或继续手动填写。", code };
  }
  return { title: "无法连接 AI 助手", message: "AI 助手暂时无法连接，请稍后重试；你仍可以继续手动填写。", code: "UNKNOWN" };
}

function currentRaw(values: PublishAiValues, field: SuggestableField): string {
  switch (field) {
    case "kind": return values.kind;
    case "category": return values.category;
    case "title": return values.title;
    case "description": return values.description;
    case "locationFrom": return values.locationFrom;
    case "locationTo": return values.locationTo;
    case "startAt": return values.startAt;
    case "endAt": return values.endAt;
    case "joinDeadline": return values.joinDeadline;
    case "capacity": return String(values.capacity);
    case "minParticipants": return String(values.minParticipants);
    default: return "";
  }
}

function currentDisplay(values: PublishAiValues, field: SuggestableField): string {
  switch (field) {
    case "kind": return KIND_LABEL[values.kind];
    case "startAt": return values.startAt ? formatLocalInput(values.startAt) : "";
    case "endAt": return values.endAt ? formatLocalInput(values.endAt) : "";
    case "joinDeadline": return values.joinDeadline ? formatLocalInput(values.joinDeadline) : "";
    case "capacity": return `${values.capacity} 人（含发起人）`;
    case "minParticipants": return `${values.minParticipants} 人（含发起人）`;
    default: return currentRaw(values, field).trim();
  }
}

interface EvaluatedSuggestion {
  adopted: boolean;
  same: boolean;
  hasExisting: boolean;
  checked: boolean;
  disabled: boolean;
  currentDisplay: string;
}

/**
 * 复选框默认策略：
 * - 非法值 / 已采纳 / 与当前表单一致 → 禁用；
 * - 表单该字段为空 → 默认勾选；
 * - 表单该字段已有不同内容 → 默认不勾选（必须由用户手动勾选才会覆盖）。
 */
function evaluateSuggestion(suggestion: Suggestion, turn: ChatTurn, values: PublishAiValues): EvaluatedSuggestion {
  const adopted = turn.adopted?.includes(suggestion.field) ?? false;
  const rawCurrent = currentRaw(values, suggestion.field).trim();
  const same = !suggestion.invalid && rawCurrent !== "" && rawCurrent === String(suggestion.value);
  const hasExisting = rawCurrent !== "" && !same;
  const defaultChecked = !suggestion.invalid && !same && !hasExisting;
  const explicitlySet = turn.selection !== undefined && suggestion.field in turn.selection;
  const checked = adopted ? true : same || Boolean(suggestion.invalid) ? false : explicitlySet ? Boolean(turn.selection?.[suggestion.field]) : defaultChecked;
  const disabled = adopted || same || Boolean(suggestion.invalid);
  return { adopted, same, hasExisting, checked, disabled, currentDisplay: currentDisplay(values, suggestion.field) };
}

function AssistantReply({
  turn, values, onToggle, onAdopt,
}: {
  turn: ChatTurn;
  values: PublishAiValues;
  onToggle: (turnId: string, field: SuggestableField, checked: boolean) => void;
  onAdopt: (turn: ChatTurn) => void;
}) {
  const view = turn.view;
  if (!view) return null;
  const rows = view.suggestions.map((suggestion) => ({ suggestion, ...evaluateSuggestion(suggestion, turn, values) }));
  const selectedCount = rows.filter((row) => !row.disabled && row.checked).length;
  const allHandled = rows.length > 0 && rows.every((row) => row.adopted || row.same || Boolean(row.suggestion.invalid));

  return (
    <>
      <div className="rounded-2xl rounded-tl-md border border-line bg-white px-3.5 py-3 text-xs leading-relaxed text-ink">
        <p className="whitespace-pre-wrap break-words">{view.reply || "接口没有返回文字回复，请查看下方按字段展示的建议。"}</p>
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <Badge tone={view.sourceTone} className="px-2 py-0.5 text-[10px]">{view.sourceLabel}</Badge>
          {view.turn > 0 ? <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-medium text-brand">第 {view.turn} 轮</span> : null}
          {view.provider ? <span className="rounded-full bg-paper px-2 py-0.5 text-[10px] text-muted">提供方 {view.provider}</span> : null}
          {view.model ? <span className="rounded-full bg-paper px-2 py-0.5 text-[10px] text-muted">模型 {view.model}</span> : null}
          {view.configured !== null ? (
            <span className={cn("rounded-full px-2 py-0.5 text-[10px]", view.configured ? "bg-good-soft text-good" : "bg-warn-soft text-warn")}>
              {view.configured ? "模型已配置" : "模型未配置"}
            </span>
          ) : null}
        </div>
        {view.reviewId ? <p className="mt-1.5 break-all text-[10px] leading-relaxed text-subtle">回执 reviewId：{view.reviewId}</p> : null}
        <p className="mt-1.5 text-[10px] leading-relaxed text-subtle">以上为接口返回的整理结果，仅供填表参考；不构成审核结论，也不代表平台已认可内容。</p>
      </div>

      {view.clarifyingQuestion ? (
        <div className="rounded-2xl border border-brand/20 bg-brand-soft/60 px-3.5 py-3 text-xs leading-relaxed text-ink" role="note">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold text-brand"><MessageCircle size={13} /> 想再确认一件事</p>
          <p className="mt-1.5 font-medium">{view.clarifyingQuestion}</p>
          <p className="mt-1 text-[11px] text-muted">在下方接着回答就可以，我会带着上文继续整理；已经生成的字段也可以先勾选采纳。</p>
        </div>
      ) : null}

      {view.suggestedAction === "review" ? (
        <p className="flex items-start gap-2 rounded-xl border border-warn/20 bg-warn-soft/70 px-3 py-2.5 text-[11px] leading-relaxed text-warn">
          <ShieldCheck size={14} className="mt-0.5 shrink-0" />
          接口建议重点核实这条描述。这只是辅助提示：是否直接公开、是否需要人工复核，以你提交后服务端规则的结果为准，运营会看原文独立判断。
        </p>
      ) : null}

      {rows.length > 0 ? (
        <div className="rounded-2xl border border-line bg-white p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-ink">字段建议 <span className="font-normal text-subtle">（{rows.length} 项）</span></p>
            <span className="text-[10px] text-subtle">表单已有内容的字段默认不勾选</span>
          </div>
          <div className="mt-2.5 space-y-2">
            {rows.map((row) => {
              const checkboxId = `${turn.id}-${row.suggestion.field}`;
              const { suggestion } = row;
              return (
                <label
                  key={suggestion.field}
                  htmlFor={checkboxId}
                  className={cn(
                    "flex items-start gap-2.5 rounded-xl border px-2.5 py-2.5 transition",
                    row.suggestion.invalid
                      ? "cursor-not-allowed border-line bg-paper/60"
                      : row.adopted || row.same
                        ? "cursor-default border-good/20 bg-good-soft/30"
                        : "cursor-pointer border-line bg-white hover:border-brand/30",
                  )}
                >
                  <input
                    id={checkboxId}
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 shrink-0 accent-[#1b4dba]"
                    checked={row.checked}
                    disabled={row.disabled}
                    onChange={(event) => onToggle(turn.id, suggestion.field, event.target.checked)}
                    aria-label={`采纳${FIELD_LABEL[suggestion.field]}建议`}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-semibold text-muted">{FIELD_LABEL[suggestion.field]}</span>
                      {row.adopted ? <span className="rounded-full bg-good-soft px-1.5 py-0.5 text-[10px] font-medium text-good">已采纳</span> : null}
                      {!row.adopted && row.same ? <span className="rounded-full bg-good-soft px-1.5 py-0.5 text-[10px] font-medium text-good">与当前内容一致</span> : null}
                      {!row.adopted && !row.same && row.hasExisting && !suggestion.invalid ? <span className="rounded-full bg-warn-soft px-1.5 py-0.5 text-[10px] font-medium text-warn">表单已有内容，勾选会覆盖</span> : null}
                      {suggestion.invalid ? <span className="rounded-full bg-danger-soft px-1.5 py-0.5 text-[10px] font-medium text-danger">需手动处理</span> : null}
                    </span>
                    <span className={cn("mt-1 block whitespace-pre-wrap break-words text-xs leading-relaxed", suggestion.invalid ? "text-muted line-through decoration-danger/40" : "text-ink")}>
                      {suggestion.display}
                    </span>
                    {suggestion.invalid ? <span className="mt-1 block text-[11px] leading-relaxed text-danger">{suggestion.invalid}</span> : null}
                    {!row.same && row.hasExisting && row.currentDisplay ? (
                      <span className="mt-1 block break-words text-[11px] leading-relaxed text-subtle">
                        当前表单：
                        <span className={cn("block whitespace-pre-wrap", suggestion.field === "description" || suggestion.field === "title" ? "line-clamp-3" : "")}>{row.currentDisplay}</span>
                      </span>
                    ) : null}
                  </span>
                </label>
              );
            })}
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[10px] leading-relaxed text-subtle">采纳后会自动按当前表单校验这些字段；未勾选的不会写入。</p>
            <Button type="button" variant="soft" size="sm" onClick={() => onAdopt(turn)} disabled={selectedCount === 0} className="shrink-0">
              <Check size={14} /> {selectedCount > 0 ? `采纳所选（${selectedCount} 项）` : "采纳所选"}
            </Button>
          </div>
          {allHandled ? <p className="mt-2 text-[11px] leading-relaxed text-good">这份草稿里可处理的建议都已处理，请继续核对表单其余内容。</p> : null}
        </div>
      ) : (
        <p className="rounded-2xl border border-dashed border-line bg-white px-3.5 py-2.5 text-[11px] leading-relaxed text-subtle">
          这次接口没有返回可采纳的字段建议，请直接在表单中填写；你也可以换个说法再试一次。
        </p>
      )}

      {view.missingFields.length > 0 ? (
        <div className="rounded-2xl border border-warn/20 bg-warn-soft/50 px-3.5 py-3">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-ink"><Info size={14} className="text-warn" /> 还需要补充或确认</p>
          <ul className="mt-1.5 flex flex-wrap gap-1.5">
            {view.missingFields.map((item) => (
              <li key={item}><Badge tone="warn" className="px-2 py-0.5 text-[10px]">{item}</Badge></li>
            ))}
          </ul>
          <p className="mt-1.5 text-[11px] leading-relaxed text-muted">以上是接口返回的缺失项提示，不会自动改动表单；请本人核对并补齐。</p>
        </div>
      ) : (
        <p className="px-1 text-[11px] leading-relaxed text-subtle">接口未返回缺失项提示，不代表信息一定完整；提交前请对照表单逐项核对。</p>
      )}

      {view.riskHints.length > 0 ? (
        <div className="rounded-2xl border border-line bg-white px-3.5 py-3">
          <p className="text-xs font-semibold text-ink">提醒事项</p>
          <ul className="mt-1.5 space-y-1 text-[11px] leading-relaxed text-muted">
            {view.riskHints.map((hint, index) => (
              <li key={`${index}-${hint}`} className="flex gap-1.5">
                <span className="mt-[5px] h-1 w-1 shrink-0 rounded-full bg-warn" />
                <span>{hint}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {view.policyRefs.length > 0 || view.toolChecks.length > 0 ? (
        <details open className="rounded-2xl border border-line bg-white px-3.5 py-3">
          <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 text-xs font-semibold text-ink [&::-webkit-details-marker]:hidden">
            <span className="flex items-center gap-1.5"><ShieldCheck size={14} className="text-brand" /> 规则依据与工具校验</span>
            <span className="text-[10px] font-normal text-subtle">{view.policyRefs.length} 条规则 · {view.toolChecks.length} 项校验</span>
          </summary>
          <div className="mt-2.5 space-y-2.5">
            {view.policyRefs.length > 0 ? (
              <div>
                <p className="text-[10px] font-medium text-subtle">本次为用户描述检索到的平台规则（已随请求提供给模型）</p>
                <ul className="mt-1.5 space-y-1.5">
                  {view.policyRefs.map((ref) => (
                    <li key={ref.id} className="rounded-xl bg-paper/70 px-2.5 py-2 text-[11px] leading-relaxed">
                      <span className="font-semibold text-ink">{ref.title}</span>
                      {ref.matchedBy.length > 0 ? <span className="ml-1.5 text-[10px] text-brand">命中：{ref.matchedBy.join("、")}</span> : null}
                      <span className="mt-0.5 block text-muted">{ref.detail}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {view.toolChecks.length > 0 ? (
              <div>
                <p className="text-[10px] font-medium text-subtle">本地工具校验（确定性检查，不调用模型，不构成审核结论）</p>
                <ul className="mt-1.5 space-y-1.5">
                  {view.toolChecks.map((check) => (
                    <li key={check.id} className="flex items-start gap-2 text-[11px] leading-relaxed">
                      {check.status === "pass"
                        ? <span className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-good-soft text-good"><Check size={10} /></span>
                        : <AlertTriangle size={14} className="mt-0.5 shrink-0 text-warn" />}
                      <span className="min-w-0 flex-1">
                        <span className="font-medium text-ink">{check.label}</span>
                        <span className="ml-1.5 text-muted">{check.detail}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </details>
      ) : null}

      {view.flags.length > 0 ? (
        <div className="space-y-2 rounded-2xl border border-warn/20 bg-white px-3.5 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-ink">风险提示</p>
            <span className="text-[10px] text-subtle">来自接口返回 · 仅提示，不判定通过或拒绝</span>
          </div>
          {view.flags.map((flag, index) => (
            <div
              key={`${index}-${flag.category}-${flag.quote}`}
              className={cn(
                "rounded-xl border px-3 py-2.5",
                flag.severity === "high" ? "border-danger/15 bg-danger-soft/60" : flag.severity === "medium" ? "border-warn/15 bg-warn-soft/70" : "border-line bg-paper/60",
              )}
            >
              <div className="flex flex-wrap items-center gap-2">
                <AlertTriangle size={13} className={flag.severity === "high" ? "text-danger" : flag.severity === "medium" ? "text-warn" : "text-muted"} />
                <span className="text-xs font-semibold text-ink">{flag.category}</span>
                <Badge tone={flag.severity === "high" ? "danger" : flag.severity === "medium" ? "warn" : "neutral"} className="px-2 py-0.5 text-[10px]">
                  风险{SEVERITY_LABEL[flag.severity] ?? flag.severity}
                </Badge>
                <span className="ml-auto text-[10px] text-subtle">{flag.source === "rule" ? "关键词规则" : "AI 提示"}</span>
              </div>
              {flag.quote ? <p className="mt-1.5 break-words text-[11px] leading-relaxed text-muted">原文：「{flag.quote}」</p> : null}
              {flag.reason ? <p className="mt-1 text-[11px] leading-relaxed text-muted">{flag.reason}</p> : null}
            </div>
          ))}
        </div>
      ) : (
        <p className="px-1 text-[11px] leading-relaxed text-subtle">本次接口未返回风险提示，不代表内容一定合规；是否直接公开或转人工复核，由提交后服务端规则决定。</p>
      )}
    </>
  );
}

export function PublishAiAssistant({
  values,
  onAdopt,
}: {
  values: PublishAiValues;
  onAdopt: (reviewId: string, patch: PublishAiPatch, fields: SuggestableField[]) => void;
}) {
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [draft, setDraft] = useState("");
  const [inputError, setInputError] = useState("");
  const [sending, setSending] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const aliveRef = useRef(true);
  const sendingRef = useRef(false);
  const idRef = useRef(0);
  const conversationIdRef = useRef<string | null>(null);
  const inputId = useId();

  useEffect(() => {
    aliveRef.current = true;
    return () => { aliveRef.current = false; };
  }, []);

  // 只在“新增一条消息 / 状态变化”时滚到底部；勾选字段不会把列表滚来滚去。
  const scrollKey = turns.map((turn) => `${turn.id}:${turn.status}`).join("|");
  useEffect(() => {
    const el = logRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [scrollKey]);

  const request = useCallback(async (turnId: string, text: string) => {
    try {
      const raw = await post<unknown>("/api/ai/draft", {
        message: text,
        ...(conversationIdRef.current ? { conversationId: conversationIdRef.current } : {}),
      });
      if (!aliveRef.current) return;
      const view = normalizeAiResponse(raw);
      if (!view) {
        setTurns((prev) => prev.map((turn) => turn.id === turnId
          ? { ...turn, status: "error", errorTitle: "AI 返回了无法识别的内容", error: "接口返回的内容无法整理成字段建议，请重试，或直接在表单中手动填写。", errorCode: "BAD_RESPONSE" }
          : turn));
        return;
      }
      if (view.conversationId) conversationIdRef.current = view.conversationId;
      setTurns((prev) => prev.map((turn) => turn.id === turnId ? { ...turn, status: "success", view, error: undefined, errorTitle: undefined, errorCode: undefined, selection: {}, adopted: [] } : turn));
    } catch (err) {
      if (!aliveRef.current) return;
      const failure = describeFailure(err);
      if (failure.code === "AI_CONVERSATION_NOT_FOUND") conversationIdRef.current = null;
      setTurns((prev) => prev.map((turn) => turn.id === turnId ? { ...turn, status: "error", errorTitle: failure.title, error: failure.message, errorCode: failure.code } : turn));
    }
  }, []);

  const send = useCallback(async (overrideText?: string) => {
    const text = (overrideText ?? draft).trim();
    if (sendingRef.current) return;
    if (text.length < MIN_MESSAGE) {
      setInputError(`请至少用 ${MIN_MESSAGE} 个字说说你的想法，例如时间、地点和想做的事。`);
      inputRef.current?.focus();
      return;
    }
    if (text.length > MAX_MESSAGE) {
      setInputError(`描述请控制在 ${MAX_MESSAGE} 字以内，可以删减后分几次发送。`);
      return;
    }
    sendingRef.current = true;
    setSending(true);
    setInputError("");
    const id = `turn-${++idRef.current}`;
    setTurns((prev) => [...prev, { id, userText: text, status: "pending" }]);
    if (overrideText === undefined) setDraft("");
    await request(id, text);
    sendingRef.current = false;
    if (aliveRef.current) setSending(false);
  }, [draft, request]);

  const retry = useCallback(async (turnId: string) => {
    if (sendingRef.current) return;
    const target = turns.find((turn) => turn.id === turnId);
    if (!target) return;
    sendingRef.current = true;
    setSending(true);
    setInputError("");
    setTurns((prev) => prev.map((turn) => turn.id === turnId ? { ...turn, status: "pending", error: undefined, errorTitle: undefined, errorCode: undefined } : turn));
    await request(turnId, target.userText);
    sendingRef.current = false;
    if (aliveRef.current) setSending(false);
  }, [turns, request]);

  const toggleSuggestion = useCallback((turnId: string, field: SuggestableField, checked: boolean) => {
    setTurns((prev) => prev.map((turn) => turn.id === turnId ? { ...turn, selection: { ...(turn.selection ?? {}), [field]: checked } } : turn));
  }, []);

  const adoptSelected = useCallback((turn: ChatTurn) => {
    if (!turn.view) return;
    const chosen: Suggestion[] = [];
    for (const suggestion of turn.view.suggestions) {
      if (suggestion.invalid) continue;
      const state = evaluateSuggestion(suggestion, turn, values);
      if (!state.adopted && !state.same && state.checked) chosen.push(suggestion);
    }
    if (chosen.length === 0) return;
    const patch: Record<string, string | number> = {};
    for (const suggestion of chosen) patch[suggestion.field] = suggestion.value;
    onAdopt(turn.view.reviewId, patch as PublishAiPatch, chosen.map((suggestion) => suggestion.field));
    const fields = chosen.map((suggestion) => suggestion.field);
    setTurns((prev) => prev.map((item) => item.id === turn.id ? { ...item, adopted: Array.from(new Set([...(item.adopted ?? []), ...fields])) } : item));
  }, [onAdopt, values]);

  const useQuickPrompt = (text: string) => {
    setDraft(text);
    setInputError("");
    window.requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(text.length, text.length);
    });
  };

  const resetConversation = () => {
    if (sendingRef.current) return;
    conversationIdRef.current = null;
    setTurns([]);
    setDraft("");
    setInputError("");
    window.requestAnimationFrame(() => inputRef.current?.focus());
  };
  const pendingQuestion = turns.length > 0 ? turns[turns.length - 1].view?.clarifyingQuestion ?? "" : "";

  return (
    <section aria-label="AI 填表助手" className="flex flex-col overflow-hidden rounded-2xl border border-brand/15 bg-mist">
      <div className="flex items-start gap-3 border-b border-brand/10 bg-[#edf2ff] px-4 py-4 sm:px-5">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand text-white"><Sparkles size={17} /></span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-ink">
            AI 发布副驾
            <Badge tone="brand" className="px-2 py-0.5 text-[10px]">只给建议</Badge>
          </p>
          <p className="mt-0.5 text-[11px] leading-relaxed text-muted">规则检索 · 多轮澄清 · 工具校验 · 不发布、不审核、不替你做决定</p>
        </div>
        {turns.length > 0 ? (
          <button
            type="button"
            onClick={resetConversation}
            disabled={sending}
            title="清空本段 AI 对话，从新描述开始整理"
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-brand/15 bg-white/70 px-2 py-1.5 text-[10px] font-medium text-brand transition hover:border-brand/40 disabled:opacity-50"
          >
            <RotateCcw size={11} /> 重新开始
          </button>
        ) : null}
      </div>

      <div
        ref={logRef}
        className="space-y-4 overflow-y-auto px-4 py-4 sm:px-5"
        style={{ maxHeight: "min(62vh, 620px)" }}
        aria-live="polite"
        aria-label="AI 对话记录"
      >
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-brand text-white"><MessageCircle size={14} /></span>
          <div className="min-w-0 flex-1">
            <div className="rounded-2xl rounded-tl-md border border-line bg-white px-3.5 py-3 text-xs leading-relaxed text-ink">
              <p>你好，我是发布副驾。把你打算做的事用一两句话告诉我，我会先检索相关平台规则，再把结果整理成字段建议交给你逐项确认。</p>
              <p className="mt-1.5 text-muted">如果信息不够，我只会追问最关键的一项；你可以接着补充，我会结合同一段对话继续整理。</p>
              <p className="mt-1.5 text-muted">建议只作参考：默认不会覆盖你已经填好的内容，勾选后点“采纳所选”才会写入表单并触发校验；你也可以完全手动填写。</p>
            </div>
            {turns.length === 0 ? (
              <div className="mt-2.5">
                <p className="text-[11px] font-medium text-subtle">试试这样对我说（点击填入输入框，可继续修改）：</p>
                <div className="mt-1.5 flex flex-col gap-1.5">
                  {QUICK_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => useQuickPrompt(prompt)}
                      disabled={sending}
                      className="rounded-xl border border-brand/15 bg-white px-3 py-2 text-left text-[11px] leading-relaxed text-brand transition hover:border-brand/40 hover:bg-brand-soft/60 disabled:opacity-50"
                    >
                      “{prompt}”
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </div>

        {turns.map((turn) => (
          <div key={turn.id} className="space-y-3">
            <div className="flex justify-end">
              <div className="max-w-[88%] rounded-2xl rounded-tr-md bg-brand px-3.5 py-2.5 text-xs leading-relaxed text-white">
                <p className="whitespace-pre-wrap break-words">{turn.userText}</p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-brand text-white"><Sparkles size={14} /></span>
              <div className="min-w-0 flex-1 space-y-2.5">
                {turn.status === "pending" ? (
                  <div className="inline-flex items-center gap-2 rounded-2xl rounded-tl-md border border-line bg-white px-3.5 py-2.5 text-xs text-muted" role="status">
                    <LoaderCircle size={14} className="animate-spin text-brand" /> 正在整理你的描述，请稍等…
                  </div>
                ) : null}

                {turn.status === "error" ? (
                  <div className="rounded-2xl rounded-tl-md border border-warn/25 bg-warn-soft/70 px-3.5 py-3 text-xs leading-relaxed">
                    <div className="flex items-start gap-2">
                      <AlertTriangle size={15} className="mt-0.5 shrink-0 text-warn" />
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-ink">{turn.errorTitle || "AI 助手暂时没有帮上忙"}</p>
                        <p className="mt-1 break-words text-muted">{turn.error}</p>
                        <p className="mt-1.5 text-[11px] leading-relaxed text-subtle">
                          已降级为手动模式：左侧表单随时可以继续填写并提交，不依赖 AI。{turn.errorCode ? `（${turn.errorCode}）` : ""}
                        </p>
                        <button
                          type="button"
                          onClick={() => void retry(turn.id)}
                          disabled={sending}
                          className="mt-2.5 inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line bg-white px-3 text-[11px] font-semibold text-brand transition hover:border-brand/40 disabled:opacity-50"
                        >
                          {sending ? <LoaderCircle size={13} className="animate-spin" /> : <RotateCcw size={13} />} 重试这条描述
                        </button>
                      </div>
                    </div>
                  </div>
                ) : null}

                {turn.status === "success" && turn.view ? (
                  <AssistantReply turn={turn} values={values} onToggle={toggleSuggestion} onAdopt={adoptSelected} />
                ) : null}
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="border-t border-brand/10 bg-white/80 px-4 py-3 sm:px-5">
        <label htmlFor={inputId} className="sr-only">对 AI 助手描述你想发布的互助</label>
        <textarea
          id={inputId}
          ref={inputRef}
          value={draft}
          onChange={(event) => { setDraft(event.target.value); if (inputError) setInputError(""); }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void send();
            }
          }}
          rows={2}
          maxLength={MAX_MESSAGE}
          placeholder={pendingQuestion ? "接着回答上面的问题，或继续补充时间、地点……" : "用一两句话说说：想做什么、大概什么时候、在哪里……"}
          className="min-h-[76px] w-full resize-y rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm leading-relaxed text-ink outline-none transition placeholder:text-subtle focus:border-brand focus:ring-4 focus:ring-brand/10"
          aria-describedby={`${inputId}-hint`}
        />
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-subtle" id={`${inputId}-hint`}>
          <span>Enter 发送 · Shift + Enter 换行</span>
          <span>{draft.length}/{MAX_MESSAGE}</span>
        </div>
        {inputError ? <p className="mt-1.5 text-[11px] font-medium text-danger" role="alert">{inputError}</p> : null}
        <div className="mt-2 flex items-end justify-between gap-3">
          <p className="flex items-start gap-1.5 text-[10px] leading-relaxed text-subtle">
            <ShieldCheck size={12} className="mt-0.5 shrink-0 text-brand" />
            <span>
              AI 只整理草稿建议，不参与审核；是否直接公开或转人工复核，由提交后服务端规则决定。
              <span className="mt-0.5 block">你输入的文字与本次整理所需的历史会发送给模型服务，仅用于生成建议；请勿填写手机号、微信号、密码等敏感信息。</span>
            </span>
          </p>
          <Button type="button" variant="primary" size="sm" onClick={() => void send()} loading={sending} disabled={sending} className="shrink-0">
            {!sending ? <Send size={14} /> : null} {sending ? "整理中…" : "发送"}
          </Button>
        </div>
      </div>
    </section>
  );
}
