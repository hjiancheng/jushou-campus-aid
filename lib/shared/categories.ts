export const TASK_CATEGORIES = ["学习", "生活", "跑腿", "运动", "出行", "摄影", "技术", "其他"] as const;
export type TaskCategory = (typeof TASK_CATEGORIES)[number];

export const CATEGORY_ICON_KEYS: Record<TaskCategory, string> = {
  学习: "book",
  生活: "coffee",
  跑腿: "package",
  运动: "dumbbell",
  出行: "bus",
  摄影: "camera",
  技术: "cpu",
  其他: "sparkles",
};
