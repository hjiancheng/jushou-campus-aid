/**
 * 大厅“智能推荐”的确定性解释器。
 *
 * 只使用当前用户自己的资料与历史、以及当前任务本身可见的信息；
 * 不调用 AI、不读取他人隐私、不输出无法核验的匹配分数。
 */

export interface RecommendationTask {
  category?: string | null;
  title: string;
  description?: string | null;
  locationFrom: string;
  locationTo: string;
  startAt: string;
  createdAt: string;
  publisherThanksCount?: number;
  publisherCompletedCount?: number;
}

export interface RecommendationHistoryItem {
  category?: string | null;
  title?: string | null;
  locationFrom: string;
  locationTo: string;
}

export interface RecommendationContext {
  /** 用户资料里填写的校区，例如“花都校区”。 */
  campus?: string | null;
  /** 该用户自己发布或有效参与过、且未被驳回的历史任务（调用方可限制条数）。 */
  history: RecommendationHistoryItem[];
}

export interface RecommendationResult {
  score: number;
  reasons: string[];
}

interface Factor {
  weight: number;
  label: string;
}

const PLACE_ALIASES_RAW: ReadonlyArray<readonly [string, string]> = [
  ["第一教学楼", "一教"],
  ["第二教学楼", "二教"],
  ["第三教学楼", "三教"],
  ["一教", "一教"],
  ["二教", "二教"],
  ["三教", "三教"],
  ["教学楼", "教学楼"],
  ["实验楼", "实验楼"],
  ["艺术楼", "艺术楼"],
  ["体育馆", "体育馆"],
  ["篮球场", "篮球场"],
  ["操场", "操场"],
  ["第一食堂", "食堂"],
  ["第二食堂", "食堂"],
  ["食堂", "食堂"],
  ["饭堂", "食堂"],
  ["学生宿舍楼", "宿舍"],
  ["宿舍楼", "宿舍"],
  ["宿舍", "宿舍"],
  ["菜鸟驿站", "快递站"],
  ["快递站", "快递站"],
  ["活动中心", "活动中心"],
  ["学生活动室", "活动中心"],
  ["自习室", "自习室"],
  ["图书馆", "图书馆"],
  ["教师公寓", "教师公寓"],
  ["打印店", "打印店"],
  ["东门", "东门"],
  ["南门", "南门"],
  ["西门", "西门"],
  ["北门", "北门"],
  ["校门", "校门"],
];
const PLACE_ALIASES = [...PLACE_ALIASES_RAW].sort((a, b) => b[0].length - a[0].length);

const CANONICAL_PLACE = new Map<string, string>([
  ["一教", "一教"],
  ["二教", "二教"],
  ["三教", "三教"],
  ["教学楼", "教学楼"],
  ["实验楼", "实验楼"],
  ["艺术楼", "艺术楼"],
  ["体育馆", "体育馆"],
  ["篮球场", "篮球场"],
  ["操场", "操场"],
  ["食堂", "食堂"],
  ["宿舍", "宿舍"],
  ["快递站", "快递站"],
  ["活动中心", "活动中心"],
  ["自习室", "自习室"],
  ["图书馆", "图书馆"],
  ["教师公寓", "教师公寓"],
  ["打印店", "打印店"],
  ["东门", "东门"],
  ["南门", "南门"],
  ["西门", "西门"],
  ["北门", "北门"],
  ["校门", "校门"],
]);

/**
 * 从地点文本里抽出粗粒度“常去地点”。先长别名后短别名，
 * 匹配后挖掉避免“第一教学楼”又重复命中“教学楼”。
 */
export function extractPlaceTags(...values: Array<string | null | undefined>): string[] {
  let text = values.filter(Boolean).join(" ").replace(/\s+/g, "").toLowerCase();
  const tags: string[] = [];
  for (const [alias, canonical] of PLACE_ALIASES) {
    if (!text.includes(alias)) continue;
    text = text.split(alias).join(" ");
    const tag = CANONICAL_PLACE.get(canonical);
    if (tag && !tags.includes(tag)) tags.push(tag);
  }
  return tags;
}

function normalizedCampus(value?: string | null): { original: string; core: string; label: string } | null {
  const compact = (value ?? "").replace(/\s+/g, "");
  if (!compact) return null;
  const core = compact.endsWith("校区") ? compact.slice(0, -2) : compact;
  // “东校区”这类单字方向不足以作为推荐依据；至少两个汉字才参与“同校区”判断。
  if (core.length < 2) return null;
  return { original: compact, core, label: core.endsWith("校区") ? core : `${core}校区` };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * 可解释分数：因素越具体、越能说明“为什么推给你”，权重越高。
 * 所有理由都来自界面可见信息；最多返回三条，分数不会展示给用户。
 */
export function explainHallRecommendation(
  task: RecommendationTask,
  context: RecommendationContext,
  now: Date = new Date(),
): RecommendationResult {
  const factors: Factor[] = [];

  // 1. 同校区：用户资料里的校区名出现在任务标题、说明或起终点里。
  const campus = normalizedCampus(context.campus);
  const taskText = `${task.title} ${task.description ?? ""} ${task.locationFrom} ${task.locationTo}`.replace(/\s+/g, "");
  if (campus && (taskText.includes(campus.original) || taskText.includes(campus.core))) {
    factors.push({ weight: 0.32, label: `与你填写的校区一致（${campus.label}）` });
  }

  // 2. 常去地点：从本人历史任务的起终点提取地点词，与本任务起终点交叉。
  const taskPlaces = extractPlaceTags(task.locationFrom, task.locationTo);
  const placeCounts = new Map<string, number>();
  for (const item of context.history) {
    for (const tag of extractPlaceTags(item.locationFrom, item.locationTo)) {
      placeCounts.set(tag, (placeCounts.get(tag) ?? 0) + 1);
    }
  }
  const sharedPlaces = taskPlaces
    .filter((place) => placeCounts.has(place))
    .sort((a, b) => (placeCounts.get(b) ?? 0) - (placeCounts.get(a) ?? 0));
  if (sharedPlaces.length > 0) {
    const names = sharedPlaces.slice(0, 2).map((name) => `「${name}」`).join("");
    factors.push({
      weight: 0.26 + Math.min(0.06, Math.max(0, sharedPlaces.length - 1) * 0.03),
      label: `与你此前的互助地点重叠：${names}`,
    });
  }

  // 3. 关注类别：只基于本人发布/参与过的任务类别。
  const categoryCounts = new Map<string, number>();
  for (const item of context.history) {
    const category = (item.category ?? "").trim();
    if (category) categoryCounts.set(category, (categoryCounts.get(category) ?? 0) + 1);
  }
  if (task.category && categoryCounts.has(task.category)) {
    factors.push({
      weight: 0.18,
      label: `你关注过「${task.category}」类互助（历史 ${categoryCounts.get(task.category)} 条）`,
    });
  }

  // 4. 时间：越临近开始、越新发布，越靠前；理由只写精确到“小时/天内”。
  const createdMs = new Date(task.createdAt).getTime();
  const startMs = new Date(task.startAt).getTime();
  if (Number.isFinite(createdMs) && Number.isFinite(startMs)) {
    const ageHours = Math.max(0, (now.getTime() - createdMs) / 3_600_000);
    const untilStart = Math.max(0, (startMs - now.getTime()) / 3_600_000);
    if (untilStart <= 24) factors.push({ weight: 0.16, label: "24 小时内开始" });
    else if (untilStart <= 72) factors.push({ weight: 0.09, label: "3 天内开始" });
    else if (untilStart <= 168) factors.push({ weight: 0.04, label: "7 天内开始" });

    if (ageHours <= 24) factors.push({ weight: 0.08, label: "24 小时内新发布" });
    else if (ageHours <= 72) factors.push({ weight: 0.04, label: "近 3 天发布" });
  }

  // 5. 口碑：只展示准确的感谢/完成数字，不推断“靠谱度”。
  const thanks = Math.max(0, Number(task.publisherThanksCount ?? 0) || 0);
  const completed = Math.max(0, Number(task.publisherCompletedCount ?? 0) || 0);
  if (thanks > 0) {
    factors.push({
      weight: clamp(thanks / (completed + 1), 0, 1) * 0.12,
      label: `发布者已收到 ${thanks} 次感谢`,
    });
  } else if (completed > 0) {
    factors.push({ weight: 0.03, label: `发布者已完成 ${completed} 件互助` });
  }

  const score = factors.reduce((sum, factor) => sum + factor.weight, 0);
  const reasons = [...factors]
    .sort((a, b) => b.weight - a.weight)
    .map((factor) => factor.label)
    .filter((label, index, all) => all.indexOf(label) === index)
    .slice(0, 3);

  // 新用户、新任务没有任何可解释线索时，不编造匹配关系，只如实说明常规排序。
  return {
    score: Math.round(score * 10_000) / 10_000,
    reasons: reasons.length > 0 ? reasons : ["按发布时间与开始时间综合排序"],
  };
}
