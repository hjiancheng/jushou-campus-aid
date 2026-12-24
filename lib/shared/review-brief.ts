import type { RiskFlag, Severity, TaskReport } from "./types";

export interface PublisherHistory {
  total: number;
  published: number;
  rejected: number;
  pending: number;
}

export interface ReviewBriefAiReview {
  acceptedFields: string[];
  result: {
    suggestedAction?: "normal" | "review" | string;
    missingFields?: string[];
    riskFlags?: Array<{ severity?: Severity }>;
    toolChecks?: Array<{ status?: "pass" | "warn" | string }>;
  } | null;
}

export interface ReviewBriefInput {
  ruleFlags: RiskFlag[];
  aiReview: ReviewBriefAiReview | null;
  reports: Array<Pick<TaskReport, "status" | "scope" | "evidenceBody">>;
  publisherHistory: PublisherHistory | null;
}

export type ReviewBriefTone = "neutral" | "brand" | "warn" | "danger";

export interface ReviewBriefFact {
  id: "rules" | "ai" | "reports" | "history";
  label: string;
  value: string;
  detail: string;
  tone: ReviewBriefTone;
}

export interface ReviewEvidenceBrief {
  summary: string;
  facts: ReviewBriefFact[];
  checklist: string[];
}

const FIELD_LABEL: Record<string, string> = {
  title: "标题",
  description: "说明",
  locationFrom: "起点",
  locationTo: "终点",
  category: "类别",
  startAt: "时间",
  endAt: "结束时间",
  joinDeadline: "报名截止",
  capacity: "名额",
};

/**
 * 审核副驾的确定性证据摘要：只做计数、整理和提示核对，不调用模型、不评分、不给出裁决。
 * 没有证据时明确说没有，不用推测填补。
 */
export function buildReviewEvidenceBrief(input: ReviewBriefInput): ReviewEvidenceBrief {
  const ruleCount = input.ruleFlags.length;
  const highCount = input.ruleFlags.filter((flag) => flag.severity === "high").length;
  const mediumCount = input.ruleFlags.filter((flag) => flag.severity === "medium").length;

  const pendingReports = input.reports.filter((report) => report.status === "pending");
  const inTaskReports = input.reports.filter((report) => report.scope === "in_task");
  const evidenceSnapshots = inTaskReports.filter((report) => Boolean(report.evidenceBody)).length;

  const aiResult = input.aiReview?.result ?? null;
  let aiValue = "未使用 AI 草稿";
  let aiDetail = "没有可用的发布阶段 AI 记录，不影响审核，以原文为准。";
  let aiTone: ReviewBriefTone = "neutral";
  if (input.aiReview) {
    if (!aiResult) {
      aiValue = "调用记录无可用结果";
      aiDetail = "存在 AI 记录但没有可解析的建议，以原文为准。";
      aiTone = "warn";
    } else {
      const accepted = input.aiReview.acceptedFields.map((field) => FIELD_LABEL[field] ?? field);
      const missing = aiResult.missingFields?.length ?? 0;
      const riskCount = aiResult.riskFlags?.length ?? 0;
      const toolWarn = aiResult.toolChecks?.filter((check) => check.status === "warn").length ?? 0;
      aiValue = aiResult.suggestedAction === "review" ? "有草稿，建议人工重点复核" : "有草稿，AI 未要求重点复核";
      aiTone = aiResult.suggestedAction === "review" ? "warn" : "brand";
      aiDetail = `发布者采纳：${accepted.length > 0 ? accepted.join("、") : "0 项"}；草稿提示缺失 ${missing} 项、风险 ${riskCount} 项、工具校验提醒 ${toolWarn} 项。`;
    }
  }

  const history = input.publisherHistory;
  const historyTotal = history?.total ?? 0;
  const historyPublished = history?.published ?? 0;
  const historyRejected = history?.rejected ?? 0;
  const historyPending = history?.pending ?? 0;
  const historyOther = Math.max(0, historyTotal - historyPublished - historyRejected - historyPending);

  const facts: ReviewBriefFact[] = [
    {
      id: "rules",
      label: "规则扫描",
      value: ruleCount === 0 ? "未命中规则词库" : `命中 ${ruleCount} 项（高风险 ${highCount}）`,
      detail: ruleCount === 0 ? "未命中只是没有可解释的关键词线索，不等于内容合规。" : `其中高风险 ${highCount} 项、需留意 ${mediumCount} 项、其余 ${Math.max(0, ruleCount - highCount - mediumCount)} 项；逐条对照原文引用判断。`,
      tone: highCount > 0 ? "danger" : ruleCount > 0 ? "warn" : "neutral",
    },
    { id: "ai", label: "发布阶段 AI 草稿", value: aiValue, detail: aiDetail, tone: aiTone },
    {
      id: "reports",
      label: "举报与证据",
      value: `待处理 ${pendingReports.length} 条 / 共 ${input.reports.length} 条`,
      detail: `公开举报 ${input.reports.filter((report) => report.scope === "public").length} 条；任务内举报 ${inTaskReports.length} 条，其中附带消息快照 ${evidenceSnapshots} 条。快照只代表被举报的单条消息，不代表完整私聊。`,
      tone: pendingReports.length > 0 ? "warn" : "neutral",
    },
    {
      id: "history",
      label: "发布者此前提交记录",
      value: historyTotal === 0 ? "首次提交（无此前记录）" : `此前 ${historyTotal} 条`,
      detail: historyTotal === 0 ? "没有历史记录不构成信用证明，也不因此放宽本次核对。" : `曾公开或完成 ${historyPublished} 条、被驳回 ${historyRejected} 条、待审核 ${historyPending} 条${historyOther > 0 ? `、其他（取消等）${historyOther} 条` : ""}。仅作背景计数，不作信誉结论。`,
      tone: "neutral",
    },
  ];

  const aiSummary = !input.aiReview ? "无 AI 草稿记录" : aiResult?.suggestedAction === "review" ? "AI 建议人工重点复核" : "AI 有记录但未要求重点复核";
  const summary = `现有材料：规则线索 ${ruleCount} 项（高风险 ${highCount} 项）、举报待处理 ${pendingReports.length} 条、${aiSummary}。以下只汇总已有材料，不自动给出通过或驳回结论。`;

  return {
    summary,
    facts,
    checklist: [
      "对照原文核对：是否无偿、是否在学生力所能及范围内、时间与地点是否具体可执行。",
      "线索只作提示：规则命中、AI 建议与工具校验都不等于事实认定，请引用原文后再决定。",
      "有举报时先看举报原因与证据；任务内举报只附单条消息快照，不据此推断完整对话。",
      "发布者历史只作背景，不因历史记录自动通过、自动驳回或降低核对标准。",
    ],
  };
}
