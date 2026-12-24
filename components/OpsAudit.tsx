import type { BadgeTone } from "@/components/ui";

export interface AuditLogItem {
  id: number;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  detail: Record<string, unknown>;
  created_at: string;
  actor_name: string | null;
  task_title: string | null;
}

export interface AuditLogsPage {
  items: AuditLogItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/** 与 lib/server/domain.ts 中实际写入 audit_logs 的 action 一一对应 */
export const AUDIT_ACTION_LABEL: Record<string, string> = {
  "task.submitted": "提交发布申请",
  "task.published": "直接发布到大厅",
  "task.resubmitted": "修改后重新提交",
  "task.edited": "修改任务内容",
  "task.accepted": "举手接下代办",
  "task.joined": "加入结伴同行",
  "task.withdrawn": "退出互助",
  "task.submitted_completion": "提交完成，待确认",
  "task.completed": "互助已完成",
  "task.cancelled": "发布者取消互助",
  "task.expired": "报名截止，结伴流局",
  "task.suspended": "举报复核：任务下架",
  "moderation.approved": "人工审核通过",
  "moderation.rejected": "人工审核驳回",
  "report.submitted": "提交举报",
  "report.resolved": "举报成立：下架处置",
  "report.dismissed": "举报驳回：未下架",
  "thanks.given": "赠送感谢",
  "message.read": "标记消息已读",
  // 兼容别名动作名，避免旧数据或后续改名时退化成英文
  "task.reported": "提交举报",
  "task.thanks_given": "赠送感谢",
};

const DETAIL_LABEL: Record<string, string> = {
  title: "标题",
  reason: "原因",
  note: "处置说明",
  helperName: "帮手",
  companionName: "同行伙伴",
  role: "角色",
  kind: "类型",
  riskLevel: "风险等级",
  ruleFlagCount: "规则线索数",
  rulesConsidered: "参考规则线索数",
  aiUsed: "参考 AI 线索",
  held: "进入人工复核",
  direct: "直接发布",
  category: "类别",
  reportId: "举报单",
  filledCount: "已加入人数（不含发布者）",
  minParticipants: "最少成行人数",
  toUserId: "感谢对象",
  tags: "感谢标签",
};

const ROLE_LABEL: Record<string, string> = { helper: "帮手", companion: "同行伙伴" };
const TASK_KIND_LABEL: Record<string, string> = { together: "结伴同行", errand: "举手代办" };
const SEVERITY_LABEL: Record<string, string> = { high: "高", medium: "中", low: "低" };
/** 只隐藏对运营回看没有意义的字段 */
const HIDDEN_DETAIL_KEYS = new Set(["seed"]);

export function auditActionLabel(action: string): string {
  return AUDIT_ACTION_LABEL[action] ?? action;
}

export function auditActionTone(action: string): BadgeTone {
  if (["moderation.approved", "task.completed", "thanks.given", "task.thanks_given", "report.dismissed"].includes(action)) return "good";
  if (["moderation.rejected", "task.cancelled", "task.suspended", "report.resolved"].includes(action)) return "danger";
  if (["task.withdrawn", "task.expired", "report.submitted", "task.reported"].includes(action)) return "warn";
  if (action.startsWith("task.")) return "brand";
  return "neutral";
}

function formatDetailValue(key: string, value: unknown): string {
  if (Array.isArray(value)) {
    return value.filter((item) => item !== null && item !== undefined && item !== "").map((item) => String(item)).join("、");
  }
  if (typeof value === "boolean") return value ? "是" : "否";
  if (value !== null && typeof value === "object") return JSON.stringify(value);
  const text = String(value);
  if (key === "role") return ROLE_LABEL[text] ?? text;
  if (key === "kind") return TASK_KIND_LABEL[text] ?? text;
  if (key === "riskLevel") return SEVERITY_LABEL[text] ?? text;
  if (key === "reportId" || key === "toUserId") return text.length > 10 ? `${text.slice(0, 8)}…` : text;
  return text;
}

/** 把 audit_logs.detail 的 JSON 转成“中文标签：可读值 · …” */
export function formatAuditDetail(detail: Record<string, unknown> | null | undefined): string {
  if (!detail) return "";
  return Object.entries(detail)
    .filter(([key, value]) => !HIDDEN_DETAIL_KEYS.has(key) && value !== null && value !== undefined && value !== "")
    .map(([key, value]) => {
      const text = formatDetailValue(key, value);
      if (!text) return "";
      return `${DETAIL_LABEL[key] ?? key}：${text}`;
    })
    .filter(Boolean)
    .join(" · ");
}
