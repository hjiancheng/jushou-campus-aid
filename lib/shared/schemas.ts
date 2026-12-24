import { z } from "zod";

/** AI 助手可能给出、并且用户逐项确认采纳的表单字段。用于采纳留痕与运营统计。 */
export const AI_ACCEPTED_FIELDS = [
  "kind", "category", "title", "description", "locationFrom", "locationTo",
  "startAt", "endAt", "capacity", "minParticipants", "joinDeadline",
] as const;
export type AiAcceptedField = (typeof AI_ACCEPTED_FIELDS)[number];

export const registerSchema = z.object({
  name: z.string().trim().min(2, "姓名至少 2 个字").max(20, "姓名过长"),
  studentNo: z.string().trim().regex(/^\d{6,12}$/, "学号应为 6–12 位数字"),
  email: z.string().trim().toLowerCase().email("邮箱格式不正确").max(100),
  password: z.string().min(8, "密码至少 8 位").max(72, "密码过长"),
});

export const loginSchema = z.object({
  identifier: z.string().trim().min(1, "请输入邮箱或学号"),
  password: z.string().min(1, "请输入密码"),
});

export const profileSchema = z.object({
  name: z.string().trim().min(2, "昵称至少 2 个字").max(20, "昵称不超过 20 个字"),
  college: z.string().trim().max(40, "学院名称不超过 40 个字").default(""),
  major: z.string().trim().max(40, "专业名称不超过 40 个字").default(""),
  grade: z.string().trim().max(20, "年级不超过 20 个字").default(""),
  campus: z.string().trim().max(40, "校区不超过 40 个字").default(""),
  bio: z.string().trim().max(120, "个人简介不超过 120 个字").default(""),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email("邮箱格式不正确").max(100),
});

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(20, "重置链接无效"),
  password: z.string().min(8, "密码至少 8 位").max(72, "密码过长"),
});

const optionalLatitude = z.preprocess(
  (value) => (value === "" || value === undefined ? null : value),
  z.coerce.number().min(-90, "纬度超出范围").max(90, "纬度超出范围").nullable(),
);
const optionalLongitude = z.preprocess(
  (value) => (value === "" || value === undefined ? null : value),
  z.coerce.number().min(-180, "经度超出范围").max(180, "经度超出范围").nullable(),
);

export const taskInputSchema = z
  .object({
    kind: z.enum(["errand", "together"]),
    category: z.string().trim().min(2, "请填写或选择互助类别").max(20, "类别不超过 20 字").default("其他"),
    title: z.string().trim().min(4, "标题至少 4 个字").max(50, "标题不超过 50 字"),
    description: z.string().trim().min(10, "请至少用 10 个字说明情况").max(800, "说明不超过 800 字"),
    locationFrom: z.string().trim().min(2, "请填写出发/集合地点").max(60),
    locationTo: z.string().trim().min(2, "请填写目的地").max(60),
    fromLat: optionalLatitude,
    fromLng: optionalLongitude,
    toLat: optionalLatitude,
    toLng: optionalLongitude,
    startAt: z.string().datetime({ message: "开始时间格式不正确" }),
    endAt: z.string().datetime({ message: "结束时间格式不正确" }).nullable().optional(),
    capacity: z.coerce.number().int().min(1).max(6).default(1),
    minParticipants: z.coerce.number().int().min(1).max(6).default(1),
    joinDeadline: z.string().datetime({ message: "报名截止时间格式不正确" }).nullable().optional(),
    aiReviewId: z.string().uuid().optional(),
    acceptedFields: z.array(z.enum(AI_ACCEPTED_FIELDS)).max(AI_ACCEPTED_FIELDS.length).optional(),
  })
  .superRefine((value, ctx) => {
    const start = new Date(value.startAt).getTime();
    if (start <= Date.now()) {
      ctx.addIssue({ code: "custom", path: ["startAt"], message: "开始时间需要晚于当前时间" });
    }
    if (start > Date.now() + 60 * 24 * 3600 * 1000) {
      ctx.addIssue({ code: "custom", path: ["startAt"], message: "开始时间不能超过 60 天后" });
    }
    if (value.kind === "together") {
      if (value.capacity > 6) {
        ctx.addIssue({ code: "custom", path: ["capacity"], message: "同行者人数不能超过 6 人" });
      }
      if (value.minParticipants > value.capacity) {
        ctx.addIssue({ code: "custom", path: ["minParticipants"], message: "最少成行人数不能大于最多人数" });
      }
      const deadline = value.joinDeadline ? new Date(value.joinDeadline).getTime() : NaN;
      if (!value.joinDeadline) {
        ctx.addIssue({ code: "custom", path: ["joinDeadline"], message: "结伴同行请填写报名截止时间" });
      } else if (deadline <= Date.now()) {
        ctx.addIssue({ code: "custom", path: ["joinDeadline"], message: "报名截止时间需要晚于当前时间" });
      } else if (deadline > start) {
        ctx.addIssue({ code: "custom", path: ["joinDeadline"], message: "报名截止时间不能晚于开始时间" });
      }
      if (!value.endAt) {
        ctx.addIssue({ code: "custom", path: ["endAt"], message: "结伴同行请填写结束时间" });
      } else if (new Date(value.endAt).getTime() <= start) {
        ctx.addIssue({ code: "custom", path: ["endAt"], message: "结束时间需晚于开始时间" });
      }
    }
  });

export const aiAssistSchema = z
  .object({
    kind: z.enum(["errand", "together"]),
    title: z.string().trim().max(100).default(""),
    description: z.string().trim().max(800).default(""),
  })
  .refine((v) => v.title.length + v.description.length >= 4, {
    message: "请先写下你想请人帮什么忙",
    path: ["description"],
  });

export const messageSchema = z.object({
  body: z.string().trim().min(1, "消息不能为空").max(500, "单条消息不超过 500 字"),
});

export const markReadSchema = z.object({
  upToMessageId: z.string().trim().min(1).max(80),
});

export const reportSchema = z.object({
  category: z.enum(["虚假信息", "涉及交易或违规", "骚扰或不安全", "其他"]).default("其他"),
  reason: z.string().trim().min(2, "请用至少 2 个字说明举报原因").max(200, "举报原因不超过 200 字"),
  scope: z.enum(["public", "in_task"]).default("public"),
  evidenceMessageId: z.string().trim().min(1).max(80).nullable().optional(),
});

export const thanksSchema = z.object({
  toUserId: z.string().trim().min(1).max(64),
  tags: z.array(z.enum(["准时", "靠谱", "很热心", "好沟通", "超负责"])).max(3).default([]),
  note: z.string().trim().max(120, "感谢备注不超过 120 字").default(""),
});

export const aiDraftSchema = z.object({
  message: z.string().trim().min(4, "请至少用 4 个字说说你需要什么帮助").max(500, "一次描述不超过 500 字"),
  conversationId: z.string().uuid("对话标识无效").optional(),
});

export const decisionSchema = z
  .object({
    decision: z.enum(["approve", "reject"]),
    reason: z.string().trim().max(300, "理由不超过 300 字").optional().default(""),
  })
  .superRefine((v, ctx) => {
    if (v.decision === "reject" && v.reason.length < 2) {
      ctx.addIssue({ code: "custom", path: ["reason"], message: "驳回必须填写原因" });
    }
  });

export const cancelSchema = z.object({
  reason: z.string().trim().min(2, "请填写取消原因").max(300, "原因不超过 300 字"),
});

export const reportDecisionSchema = z
  .object({
    decision: z.enum(["resolve", "dismiss"]),
    note: z.string().trim().max(300, "处置说明不超过 300 字").default(""),
  })
  .superRefine((value, ctx) => {
    if (value.decision === "resolve" && value.note.length < 2) {
      ctx.addIssue({ code: "custom", path: ["note"], message: "下架处置请填写说明" });
    }
  });

export const aiResultSchema = z.object({
  summary: z.string().trim().max(200).default(""),
  suggestedFields: z
    .object({
      title: z.string().trim().max(50).optional(),
      description: z.string().trim().max(800).optional(),
    })
    .default({}),
  missingFields: z.array(z.string().trim().max(40)).max(8).default([]),
  riskFlags: z
    .array(
      z.object({
        category: z.string().trim().max(20).default("other"),
        quote: z.string().trim().max(120).default(""),
        reason: z.string().trim().max(200).default(""),
        severity: z.enum(["low", "medium", "high"]).default("medium"),
      }),
    )
    .max(8)
    .default([]),
  suggestedAction: z.enum(["normal", "review"]).default("normal"),
});

export const aiDraftResultSchema = z.object({
  kind: z.enum(["errand", "together"]).default("errand"),
  category: z.string().trim().max(20).default("其他"),
  title: z.string().trim().max(50).default(""),
  description: z.string().trim().max(800).default(""),
  locationFrom: z.string().trim().max(60).default(""),
  locationTo: z.string().trim().max(60).default(""),
  startAt: z.string().nullable().default(null),
  endAt: z.string().nullable().default(null),
  capacity: z.coerce.number().int().min(1).max(6).default(1),
  minParticipants: z.coerce.number().int().min(1).max(6).default(1),
  joinDeadline: z.string().nullable().default(null),
  missingFields: z.array(z.string().trim().max(40)).max(10).default([]),
  reply: z.string().trim().max(300).default(""),
  clarifyingQuestion: z.string().trim().max(160).nullable().default(null),
});

export const aiPolicyRefSchema = z.object({
  id: z.string().trim().min(1).max(40),
  title: z.string().trim().min(1).max(60),
  detail: z.string().trim().min(1).max(240),
  matchedBy: z.array(z.string().trim().min(1).max(30)).max(6).default([]),
});

export const aiToolCheckSchema = z.object({
  id: z.string().trim().min(1).max(40),
  label: z.string().trim().min(1).max(40),
  status: z.enum(["pass", "warn"]),
  detail: z.string().trim().min(1).max(180),
});

export type TaskInput = z.infer<typeof taskInputSchema>;
export type AiResult = z.infer<typeof aiResultSchema>;
export type AiDraftResult = z.infer<typeof aiDraftResultSchema>;
export type AiPolicyRef = z.infer<typeof aiPolicyRefSchema>;
export type AiToolCheck = z.infer<typeof aiToolCheckSchema>;
