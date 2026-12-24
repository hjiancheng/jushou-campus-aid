import type { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { AppError } from "./http";
import { nowIso, withTransaction } from "./db";
import { avatarUrlFor } from "./auth";
import { parseRiskFlags, riskLevelOf, scanRules } from "./rules";
import { explainHallRecommendation, type RecommendationHistoryItem } from "@/lib/shared/recommendation";
import {
  cancelSchema,
  decisionSchema,
  markReadSchema,
  messageSchema,
  reportDecisionSchema,
  reportSchema,
  taskInputSchema,
  thanksSchema,
} from "@/lib/shared/schemas";
import type {
  ChatTimelineEvent,
  Conversation,
  Message,
  Notification,
  Participant,
  PublisherReputation,
  Task,
  TaskPermissions,
  TaskReport,
  TaskThanks,
  ThanksTag,
  User,
  ViewerRole,
} from "@/lib/shared/types";

export interface TaskRow {
  id: string;
  kind: "errand" | "together";
  category: string;
  title: string;
  description: string;
  location_from: string;
  location_to: string;
  from_lat: number | null;
  from_lng: number | null;
  to_lat: number | null;
  to_lng: number | null;
  start_at: string;
  end_at: string | null;
  capacity: number;
  min_participants: number;
  join_deadline: string | null;
  filled_count: number;
  status: Task["status"];
  publisher_id: string;
  publisher_name?: string;
  publisher_college?: string;
  publisher_major?: string;
  publisher_grade?: string;
  publisher_campus?: string;
  publisher_bio?: string;
  publisher_has_avatar?: number;
  publisher_avatar_updated_at?: string | null;
  reject_reason: string | null;
  cancel_reason: string | null;
  risk_flags: string;
  risk_level: Task["riskLevel"];
  created_at: string;
  updated_at: string;
  publisher_thanks_count?: number;
  publisher_completed_count?: number;
}

const THANKS_SUBQUERY = `(SELECT COUNT(*) FROM task_thanks th WHERE th.to_user_id = t.publisher_id) AS publisher_thanks_count,
  (SELECT COUNT(*) FROM tasks done WHERE done.publisher_id = t.publisher_id AND done.status = 'completed') AS publisher_completed_count`;
const PUBLISHER_AVATAR_COLUMNS = `EXISTS(SELECT 1 FROM user_avatars av WHERE av.user_id=u.id) AS publisher_has_avatar,
  (SELECT av.updated_at FROM user_avatars av WHERE av.user_id=u.id) AS publisher_avatar_updated_at,
  u.college AS publisher_college, u.major AS publisher_major, u.grade AS publisher_grade, u.campus AS publisher_campus, u.bio AS publisher_bio`;
const TASK_SELECT = `SELECT t.*, u.name AS publisher_name, ${PUBLISHER_AVATAR_COLUMNS}, ${THANKS_SUBQUERY}
  FROM tasks t JOIN users u ON u.id = t.publisher_id`;

function taskFromRow(row: TaskRow, viewerRole: ViewerRole = null): Task {
  return {
    id: row.id,
    kind: row.kind,
    category: row.category || "其他",
    title: row.title,
    description: row.description,
    locationFrom: row.location_from,
    locationTo: row.location_to,
    fromLat: row.from_lat ?? null,
    fromLng: row.from_lng ?? null,
    toLat: row.to_lat ?? null,
    toLng: row.to_lng ?? null,
    startAt: row.start_at,
    endAt: row.end_at,
    capacity: row.capacity,
    minParticipants: row.min_participants || 1,
    joinDeadline: row.join_deadline,
    filledCount: row.filled_count,
    status: row.status,
    publisherId: row.publisher_id,
    publisherName: row.publisher_name ?? "",
    publisherAvatarUrl: avatarUrlFor(row.publisher_id, row.publisher_has_avatar, row.publisher_avatar_updated_at),
    publisherCollege: row.publisher_college ?? "",
    publisherMajor: row.publisher_major ?? "",
    publisherGrade: row.publisher_grade ?? "",
    publisherCampus: row.publisher_campus ?? "",
    publisherBio: row.publisher_bio ?? "",
    rejectReason: row.reject_reason,
    cancelReason: row.cancel_reason,
    riskFlags: parseRiskFlags(row.risk_flags),
    riskLevel: row.risk_level,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    viewerRole,
    publisherThanksCount: Number(row.publisher_thanks_count ?? 0),
    publisherCompletedCount: Number(row.publisher_completed_count ?? 0),
  };
}

export function getTaskRow(db: DatabaseSync, taskId: string): TaskRow {
  const row = db.prepare(`${TASK_SELECT} WHERE t.id = ?`).get(taskId) as unknown as TaskRow | undefined;
  if (!row) throw new AppError(404, "TASK_NOT_FOUND", "这件互助不存在或已下线");
  return row;
}

function viewerRoleFor(db: DatabaseSync, row: TaskRow, userId: string): ViewerRole {
  if (row.publisher_id === userId) return "publisher";
  const p = db
    .prepare(
      `SELECT role FROM participants WHERE task_id = ? AND user_id = ? AND state IN ('active','completed')
       ORDER BY CASE state WHEN 'active' THEN 0 ELSE 1 END LIMIT 1`,
    )
    .get(row.id, userId) as { role: "helper" | "companion" } | undefined;
  return p?.role ?? null;
}

function activeParticipation(db: DatabaseSync, taskId: string, userId: string) {
  return db
    .prepare("SELECT * FROM participants WHERE task_id = ? AND user_id = ? AND state = 'active'")
    .get(taskId, userId) as { id: string; role: "helper" | "companion" } | undefined;
}

function hasActiveParticipant(db: DatabaseSync, taskId: string): boolean {
  return Boolean(db.prepare("SELECT 1 AS ok FROM participants WHERE task_id=? AND state='active' LIMIT 1").get(taskId));
}

export function permissionsFor(
  task: Pick<Task, "kind" | "status" | "publisherId" | "startAt" | "joinDeadline" | "filledCount" | "capacity">,
  userId: string,
  role: ViewerRole,
  now = new Date(),
): TaskPermissions {
  const isPublisher = task.publisherId === userId;
  const startPassed = new Date(task.startAt).getTime() <= now.getTime();
  const deadlinePassed = Boolean(task.joinDeadline && new Date(task.joinDeadline).getTime() <= now.getTime());
  const isHelper = role === "helper";
  const isCompanion = role === "companion";
  const accepting = task.status === "open" && !startPassed && task.filledCount < task.capacity;
  return {
    canAccept: !isPublisher && role === null && task.kind === "errand" && accepting,
    canJoin: !isPublisher && role === null && task.kind === "together" && accepting && !deadlinePassed,
    canWithdraw:
      (isHelper && task.kind === "errand" && task.status === "accepted") ||
      (isCompanion && task.kind === "together" && (task.status === "open" || task.status === "full") && !startPassed),
    canSubmit: isHelper && task.kind === "errand" && task.status === "accepted",
    canConfirm: isPublisher && task.kind === "errand" && task.status === "awaiting_confirmation",
    canEnd: isPublisher && task.kind === "together" && (task.status === "open" || task.status === "full") && startPassed,
    canCancel:
      isPublisher &&
      ((task.kind === "errand" && (task.status === "open" || task.status === "accepted")) ||
        (task.kind === "together" && (task.status === "open" || task.status === "full"))),
    canEdit:
      isPublisher &&
      (task.status === "rejected" ||
        ((task.status === "open" || task.status === "full") && !startPassed && task.filledCount === 0)),
    canMessage: isPublisher || isHelper || isCompanion,
    canReport: !isPublisher && !isHelper && !isCompanion && ["open", "full", "accepted", "awaiting_confirmation"].includes(task.status),
    canReportInTask:
      (isPublisher || isHelper || isCompanion) &&
      ["open", "full", "accepted", "awaiting_confirmation", "completed"].includes(task.status),
  };
}

function reputationOf(db: DatabaseSync, userId: string): PublisherReputation {
  const thanks = db.prepare("SELECT tags FROM task_thanks WHERE to_user_id=?").all(userId) as unknown as { tags: string }[];
  const completed = (db.prepare("SELECT COUNT(*) AS c FROM tasks WHERE publisher_id=? AND status='completed'").get(userId) as { c: number }).c;
  const counts = new Map<string, number>();
  for (const row of thanks) {
    for (const tag of JSON.parse(row.tags || "[]") as string[]) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  const badges = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([tag]) => tag);
  return { thanksCount: thanks.length, completedCount: completed, badges };
}

function chatSummaryFor(db: DatabaseSync, taskId: string, userId: string) {
  const last = db
    .prepare(
      `SELECT m.id,m.body,m.created_at,m.sender_id,u.name AS sender_name
       FROM messages m JOIN users u ON u.id=m.sender_id WHERE m.task_id=? ORDER BY m.rowid DESC LIMIT 1`,
    )
    .get(taskId) as { id: string; body: string; created_at: string; sender_id: string; sender_name: string } | undefined;
  const unread = unreadState(db, taskId, userId);
  return {
    unreadCount: unread.unreadCount,
    firstUnreadMessageId: unread.firstUnreadMessageId,
    lastMessage: last ? { id: last.id, body: last.body, createdAt: last.created_at, senderId: last.sender_id, senderName: last.sender_name } : null,
  };
}

export function getTaskDetail(db: DatabaseSync, taskId: string, userId: string) {
  expireDueTasks(db);
  const row = getTaskRow(db, taskId);
  const role = viewerRoleFor(db, row, userId);
  const task = taskFromRow(row, role);
  const permissions = permissionsFor(task, userId, role);
  const participantRows = db
    .prepare(
      `SELECT p.id,p.user_id,p.role,p.state,p.created_at,u.name,u.contact,u.college,u.major,u.grade,
              EXISTS(SELECT 1 FROM user_avatars av WHERE av.user_id=u.id) AS has_avatar,
              (SELECT av.updated_at FROM user_avatars av WHERE av.user_id=u.id) AS avatar_updated_at
       FROM participants p JOIN users u ON u.id = p.user_id
       WHERE p.task_id = ? AND p.state IN ('active','completed')
       ORDER BY p.created_at ASC`,
    )
    .all(taskId) as unknown as {
    id: string; user_id: string; role: "helper" | "companion"; state: Participant["state"]; created_at: string; name: string; contact: string;
    college: string; major: string; grade: string; has_avatar: number; avatar_updated_at: string | null;
  }[];
  const participants: Participant[] = participantRows.map((p) => ({
    id: p.id,
    userId: p.user_id,
    name: p.name,
    role: p.role,
    state: p.state,
    createdAt: p.created_at,
    contact: permissions.canMessage ? p.contact : undefined,
    avatarUrl: avatarUrlFor(p.user_id, p.has_avatar, p.avatar_updated_at),
    college: p.college, major: p.major, grade: p.grade,
  }));
  const publisherContact = permissions.canMessage
    ? (db.prepare("SELECT contact FROM users WHERE id = ?").get(row.publisher_id) as { contact: string } | undefined)?.contact
    : undefined;
  const thanksRows = db
    .prepare(
      `SELECT th.*, fu.name AS from_name, tu.name AS to_name FROM task_thanks th
       JOIN users fu ON fu.id=th.from_user_id JOIN users tu ON tu.id=th.to_user_id
       WHERE th.task_id=? ORDER BY th.created_at ASC`,
    )
    .all(taskId) as unknown as {
    id: string; task_id: string; from_user_id: string; to_user_id: string; tags: string; note: string; created_at: string; from_name: string; to_name: string;
  }[];
  const thanks: (TaskThanks & { fromName: string; toName: string })[] = thanksRows.map((t) => ({
    id: t.id, taskId: t.task_id, fromUserId: t.from_user_id, toUserId: t.to_user_id,
    tags: JSON.parse(t.tags || "[]") as ThanksTag[], note: t.note, createdAt: t.created_at,
    fromName: t.from_name, toName: t.to_name,
  }));
  const thanked = new Set(thanks.filter((t) => t.fromUserId === userId).map((t) => t.toUserId));
  const party = [
    { userId: row.publisher_id, name: row.publisher_name ?? "发布者", role: "publisher" as const },
    ...participantRows.filter((p) => p.state === "completed" || p.state === "active").map((p) => ({
      userId: p.user_id, name: p.name, role: p.role,
    })),
  ].filter((item, index, list) => list.findIndex((x) => x.userId === item.userId) === index);
  const thanksTargets = task.status === "completed"
    ? party.filter((p) => p.userId !== userId).map((p) => ({ ...p, thanked: thanked.has(p.userId) }))
    : [];
  return {
    task,
    participants,
    permissions,
    publisherContact,
    thanks,
    thanksTargets,
    publisherReputation: reputationOf(db, row.publisher_id),
    chat: permissions.canMessage ? chatSummaryFor(db, taskId, userId) : null,
  };
}

function escapeLike(input: string): string {
  return input.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function localDayStart(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function hallTimeRange(window: string | undefined, timeFrom: string | undefined, timeTo: string | undefined, now: Date) {
  let from: Date | null = null;
  let to: Date | null = null;
  if (window === "today") {
    from = localDayStart(now);
    to = new Date(from); to.setDate(to.getDate() + 1);
  } else if (window === "tomorrow") {
    from = localDayStart(now); from.setDate(from.getDate() + 1);
    to = new Date(from); to.setDate(to.getDate() + 1);
  } else if (window === "weekend") {
    from = localDayStart(now);
    const day = from.getDay();
    const offset = day === 0 || day === 6 ? 0 : 6 - day;
    from.setDate(from.getDate() + offset);
    to = new Date(from); to.setDate(to.getDate() + (day === 0 ? 1 : 2));
  } else if (window === "week") {
    from = new Date(now);
    to = new Date(now.getTime() + 7 * 24 * 3600_000);
  } else if (window === "custom" || timeFrom || timeTo) {
    if (timeFrom) { const parsed = new Date(timeFrom); if (!Number.isNaN(parsed.getTime())) from = parsed; }
    if (timeTo) { const parsed = new Date(timeTo); if (!Number.isNaN(parsed.getTime())) to = parsed; }
  }
  return { from, to };
}

function reputationScore(thanks: number, completed: number): number {
  return Math.min(1, thanks / (completed + 1));
}

export function listHallTasks(
  db: DatabaseSync,
  userId: string,
  options: {
    kind?: string; category?: string; q?: string; sort?: string; page?: number; limit?: number;
    window?: string; timeFrom?: string; timeTo?: string;
  },
) {
  expireDueTasks(db);
  const now = new Date();
  const kind = options.kind === "errand" || options.kind === "together" ? options.kind : null;
  const q = (options.q ?? "").trim().slice(0, 50);
  const page = Math.max(1, Number(options.page) || 1);
  const limit = Math.min(20, Math.max(1, Number(options.limit) || 6));
  const where: string[] = ["t.status IN ('open','full')", "t.start_at > ?"];
  const params: (string | number)[] = [now.toISOString()];
  if (kind) { where.push("t.kind = ?"); params.push(kind); }
  if (options.category) { where.push("t.category = ?"); params.push(options.category.slice(0, 20)); }
  if (q) {
    where.push(
      `(t.title LIKE ? ESCAPE '\\' OR t.description LIKE ? ESCAPE '\\' OR t.category LIKE ? ESCAPE '\\'
        OR t.location_from LIKE ? ESCAPE '\\' OR t.location_to LIKE ? ESCAPE '\\' OR u.name LIKE ? ESCAPE '\\')`,
    );
    const like = `%${escapeLike(q)}%`;
    params.push(like, like, like, like, like, like);
  }
  const range = hallTimeRange(options.window, options.timeFrom, options.timeTo, now);
  if (range.from) { where.push("t.start_at >= ?"); params.push(range.from.toISOString()); }
  if (range.to) { where.push("t.start_at <= ?"); params.push(range.to.toISOString()); }

  const rows = db.prepare(`${TASK_SELECT} WHERE ${where.join(" AND ")}`).all(...params) as unknown as TaskRow[];
  const sort = options.sort === "latest" ? "newest" : (options.sort || "smart");
  // 推荐解释只来自当前用户自己的资料和历史，不读取其他用户的隐私。
  const viewer = db.prepare("SELECT campus FROM users WHERE id = ?").get(userId) as { campus: string | null } | undefined;
  const historyRows = sort === "smart"
    ? db.prepare(
        `SELECT t.category, t.title, t.location_from, t.location_to
         FROM tasks t
         WHERE t.status NOT IN ('pending_review','rejected')
           AND (t.publisher_id = ? OR EXISTS (
             SELECT 1 FROM participants p WHERE p.task_id = t.id AND p.user_id = ? AND p.state IN ('active','completed')
           ))
         ORDER BY t.created_at DESC LIMIT 60`,
      ).all(userId, userId) as unknown as Array<{ category: string | null; title: string | null; location_from: string; location_to: string }>
    : [];
  const recommendationHistory: RecommendationHistoryItem[] = historyRows.map((item) => ({
    category: item.category,
    title: item.title,
    locationFrom: item.location_from,
    locationTo: item.location_to,
  }));
  const scored = rows.map((row) => {
    const thanks = Number(row.publisher_thanks_count ?? 0);
    const completed = Number(row.publisher_completed_count ?? 0);
    const rep = reputationScore(thanks, completed);
    const recommendation = sort === "smart" && row.publisher_id !== userId
      ? explainHallRecommendation({
          category: row.category,
          title: row.title,
          description: row.description,
          locationFrom: row.location_from,
          locationTo: row.location_to,
          startAt: row.start_at,
          createdAt: row.created_at,
          publisherThanksCount: thanks,
          publisherCompletedCount: completed,
        }, { campus: viewer?.campus ?? null, history: recommendationHistory }, now)
      : { score: 0, reasons: [] as string[] };
    return { row, rep, thanks, completed, smart: recommendation.score, reasons: recommendation.reasons };
  });
  if (sort === "newest") scored.sort((a, b) => b.row.created_at.localeCompare(a.row.created_at));
  else if (sort === "soon") scored.sort((a, b) => a.row.start_at.localeCompare(b.row.start_at));
  else if (sort === "rating") scored.sort((a, b) => b.rep - a.rep || b.thanks - a.thanks || a.row.start_at.localeCompare(b.row.start_at));
  else scored.sort((a, b) => b.smart - a.smart || b.rep - a.rep || b.row.created_at.localeCompare(a.row.created_at));

  const total = scored.length;
  const items = scored.slice((page - 1) * limit, page * limit).map(({ row, reasons }) => {
    const task = taskFromRow(row, viewerRoleFor(db, row, userId));
    if (sort === "smart" && reasons.length > 0) task.recommendReasons = reasons;
    return task;
  });
  const activeCount = (db.prepare("SELECT COUNT(*) AS c FROM tasks WHERE status IN ('open','full') AND start_at > ?").get(now.toISOString()) as { c: number }).c;
  return { items, total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)), activeCount };
}

export function listMyTasks(db: DatabaseSync, userId: string) {
  expireDueTasks(db);
  const now = new Date();
  const publishedRows = db.prepare(`${TASK_SELECT} WHERE t.publisher_id = ? ORDER BY t.updated_at DESC`).all(userId) as unknown as TaskRow[];
  const published = publishedRows.map((r) => taskFromRow(r, "publisher"));
  const joinedRows = db
    .prepare(
      `SELECT t.*, u.name AS publisher_name, ${PUBLISHER_AVATAR_COLUMNS}, p.role AS p_role,
       ${THANKS_SUBQUERY}
       FROM participants p JOIN tasks t ON t.id = p.task_id JOIN users u ON u.id = t.publisher_id
       WHERE p.user_id = ? AND p.state IN ('active','completed') AND t.publisher_id != ? ORDER BY p.created_at DESC`,
    )
    .all(userId, userId) as unknown as (TaskRow & { p_role: "helper" | "companion" })[];
  const participating = joinedRows.map((r) => taskFromRow(r, r.p_role));
  const todo: { taskId: string; title: string; label: string; cta: string; action: string }[] = [];
  for (const task of [...published, ...participating]) {
    const role: ViewerRole = task.publisherId === userId ? "publisher" : task.viewerRole ?? null;
    const p = permissionsFor(task, userId, role, now);
    if (p.canConfirm) todo.push({ taskId: task.id, title: task.title, label: "对方已提交，等待你确认完成", cta: "确认完成", action: "confirm" });
    else if (p.canSubmit) todo.push({ taskId: task.id, title: task.title, label: "你已接下这件小事，完成后请提交确认", cta: "提交完成", action: "submit" });
    else if (task.status === "rejected" && p.canEdit) todo.push({ taskId: task.id, title: task.title, label: "复核未通过，请按原因修改后重提", cta: "修改重提", action: "edit" });
    else if (p.canEnd) todo.push({ taskId: task.id, title: task.title, label: "结伴已到开始时间，结束后可同步大家", cta: "结束结伴", action: "end" });
  }
  return { published, participating, todo };
}

function notificationLink(type: string, taskId: string | null, link: string | null): string | null {
  if (link) return link;
  if (!taskId) return null;
  if (type === "message" || type === "completed" || type === "thanks") return type === "thanks" ? `/tasks/${taskId}#thanks` : `/messages/${taskId}`;
  if (type === "review") return `/ops/reviews/${taskId}`;
  return `/tasks/${taskId}`;
}

export function listNotifications(db: DatabaseSync, userId: string) {
  const rows = db
    .prepare("SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 60")
    .all(userId) as unknown as {
    id: string; type: string; title: string; body: string; task_id: string | null; link: string | null; read_at: string | null; created_at: string;
  }[];
  const notifications: Notification[] = rows.map((r) => ({
    id: r.id, type: r.type, title: r.title, body: r.body, taskId: r.task_id,
    link: notificationLink(r.type, r.task_id, r.link), readAt: r.read_at, createdAt: r.created_at,
  }));
  return { notifications, unread: notifications.filter((n) => !n.readAt).length };
}

export function markNotificationsRead(db: DatabaseSync, userId: string): void {
  db.prepare("UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL").run(nowIso(), userId);
}

function notify(db: DatabaseSync, userId: string, type: string, title: string, body: string, taskId: string | null, link: string | null = null) {
  db.prepare("INSERT INTO notifications(id,user_id,type,title,body,task_id,link,read_at,created_at) VALUES (?,?,?,?,?,?,?,NULL,?)").run(
    randomUUID(), userId, type, title, body, taskId, link, nowIso(),
  );
}

function audit(db: DatabaseSync, actorId: string | null, action: string, entityType: string, entityId: string, detail: unknown) {
  db.prepare("INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,detail,created_at) VALUES (?,?,?,?,?,?)").run(
    actorId, action, entityType, entityId, JSON.stringify(detail), nowIso(),
  );
}

function notifyOperators(db: DatabaseSync, title: string, body: string, taskId: string, link: string) {
  const ops = db.prepare("SELECT id FROM users WHERE role = 'operator'").all() as unknown as { id: string }[];
  for (const op of ops) notify(db, op.id, "review", title, body, taskId, link);
}

function attachAiReview(db: DatabaseSync, user: User, taskId: string, input: { aiReviewId?: string; acceptedFields?: string[] }) {
  if (!input.aiReviewId) return;
  // 采纳发生在任务创建/重提之后，此时才把此前的 AI 建议与实际任务关联起来。
  db.prepare("UPDATE ai_reviews SET task_id = ?, accepted_fields = ? WHERE id = ? AND user_id = ? AND task_id IS NULL").run(
    taskId, JSON.stringify(input.acceptedFields ?? []), input.aiReviewId, user.id,
  );
}

function requiresManualReview(flags: ReturnType<typeof scanRules>): boolean {
  return flags.some((flag) => flag.severity === "medium" || flag.severity === "high");
}

function scannedText(input: { category: string; title: string; description: string; locationFrom: string; locationTo: string }) {
  return `${input.category}\n${input.title}\n${input.description}\n${input.locationFrom}\n${input.locationTo}`;
}

export function createTask(db: DatabaseSync, user: User, rawInput: unknown) {
  const input = taskInputSchema.parse(rawInput);
  const flags = scanRules(scannedText(input));
  const level = riskLevelOf(flags);
  const held = requiresManualReview(flags);
  const id = randomUUID();
  const now = nowIso();
  withTransaction(db, () => {
    db.prepare(
      `INSERT INTO tasks(id,kind,category,title,description,location_from,location_to,from_lat,from_lng,to_lat,to_lng,
         start_at,end_at,capacity,min_participants,join_deadline,filled_count,status,publisher_id,risk_flags,risk_level,created_at,updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,?,?,?,?,?,?)`,
    ).run(
      id, input.kind, input.category, input.title, input.description, input.locationFrom, input.locationTo,
      input.fromLat, input.fromLng, input.toLat, input.toLng,
      input.startAt, input.kind === "together" ? input.endAt ?? null : null,
      input.kind === "together" ? input.capacity : 1,
      input.kind === "together" ? input.minParticipants : 1,
      input.kind === "together" ? input.joinDeadline ?? null : null,
      held ? "pending_review" : "open", user.id, JSON.stringify(flags), level, now, now,
    );
    if (held) {
      db.prepare("INSERT INTO moderation_cases(id,task_id,status,created_at) VALUES (?,?,'pending',?)").run(randomUUID(), id, now);
      notify(db, user.id, "submitted", "内容命中敏感规则，已提交人工复核", `“${input.title}”在复核通过前不会出现在大厅，请留意通知。`, id, `/tasks/${id}`);
      notifyOperators(db, "有新的敏感内容等待复核", `“${input.title}”命中${flags.filter((f) => f.severity !== "low").map((f) => f.category).join("、")}线索，请查看原文后决定。`, id, `/ops/reviews/${id}`);
      audit(db, user.id, "task.submitted", "task", id, { title: input.title, riskLevel: level, ruleFlagCount: flags.length, held: true });
    } else {
      notify(db, user.id, "published", "已发布到互助大厅", `“${input.title}”已直接公开，无需等待人工预审；如被举报或命中补充线索，运营会复核处置。`, id, `/tasks/${id}`);
      audit(db, user.id, "task.published", "task", id, { title: input.title, riskLevel: level, ruleFlagCount: flags.length, direct: true });
    }
    attachAiReview(db, user, id, input);
  });
  return getTaskDetail(db, id, user.id);
}

export function resubmitTask(db: DatabaseSync, user: User, taskId: string, rawInput: unknown) {
  const input = taskInputSchema.parse(rawInput);
  const flags = scanRules(scannedText(input));
  const held = requiresManualReview(flags);
  const level = riskLevelOf(flags);
  const now = nowIso();
  withTransaction(db, () => {
    const row = getTaskRow(db, taskId);
    if (row.publisher_id !== user.id) throw new AppError(403, "FORBIDDEN", "只有发布者可以修改这件互助");
    const rejectedAgain = row.status === "rejected";
    const editableLive = (row.status === "open" || row.status === "full") && new Date(row.start_at).getTime() > Date.now() && row.filled_count === 0 && !hasActiveParticipant(db, taskId);
    if (!rejectedAgain && !editableLive) {
      throw new AppError(409, "NOT_EDITABLE", "发布者只能在被驳回时，或任务尚未开始且无人加入时修改内容");
    }
    const nextStatus = held ? "pending_review" : "open";
    const result = db.prepare(
      `UPDATE tasks SET kind=?,category=?,title=?,description=?,location_from=?,location_to=?,from_lat=?,from_lng=?,to_lat=?,to_lng=?,
       start_at=?,end_at=?,capacity=?,min_participants=?,join_deadline=?,status=?,reject_reason=NULL,risk_flags=?,risk_level=?,updated_at=?
       WHERE id=? AND publisher_id=?`,
    ).run(
      input.kind, input.category, input.title, input.description, input.locationFrom, input.locationTo,
      input.fromLat, input.fromLng, input.toLat, input.toLng, input.startAt,
      input.kind === "together" ? input.endAt ?? null : null,
      input.kind === "together" ? input.capacity : 1,
      input.kind === "together" ? input.minParticipants : 1,
      input.kind === "together" ? input.joinDeadline ?? null : null,
      nextStatus, JSON.stringify(flags), level, now, taskId, user.id,
    );
    if (Number(result.changes) !== 1) throw new AppError(409, "RACE_LOST", "任务状态已变化，请刷新后重试");
    if (held) {
      db.prepare("INSERT INTO moderation_cases(id,task_id,status,created_at) VALUES (?,?,'pending',?)").run(randomUUID(), taskId, now);
      notify(db, user.id, "submitted", "修改已提交敏感内容复核", `“${input.title}”在复核通过前不会公开。`, taskId, `/tasks/${taskId}`);
      notifyOperators(db, rejectedAgain ? "有修改后的任务等待复核" : "有修改后的任务命中敏感规则", `“${input.title}”已重新进入敏感内容复核队列。`, taskId, `/ops/reviews/${taskId}`);
      audit(db, user.id, rejectedAgain ? "task.resubmitted" : "task.edited", "task", taskId, { title: input.title, riskLevel: level, held: true });
    } else {
      notify(db, user.id, "published", rejectedAgain ? "修改已生效，任务已公开" : "任务修改已生效", `“${input.title}”已发布到互助大厅。`, taskId, `/tasks/${taskId}`);
      audit(db, user.id, rejectedAgain ? "task.resubmitted" : "task.edited", "task", taskId, { title: input.title, riskLevel: level, held: false });
    }
    attachAiReview(db, user, taskId, input);
  });
  return getTaskDetail(db, taskId, user.id);
}

export function acceptTask(db: DatabaseSync, user: User, taskId: string) {
  withTransaction(db, () => {
    const task = getTaskRow(db, taskId);
    if (task.kind !== "errand") throw new AppError(409, "WRONG_KIND", "这不是一件代办任务");
    if (task.publisher_id === user.id) throw new AppError(403, "SELF_ACTION", "不能接下自己发布的求助");
    if (task.status !== "open" || task.filled_count >= task.capacity) throw new AppError(409, "TASK_UNAVAILABLE", "这件求助已经被接走或暂不可接");
    if (new Date(task.start_at).getTime() <= Date.now()) throw new AppError(409, "TASK_EXPIRED", "这件互助已过开始时间");
    if (activeParticipation(db, taskId, user.id)) throw new AppError(409, "ALREADY_JOINED", "你已经参与了这件互助");
    const now = nowIso();
    const result = db.prepare(
      "UPDATE tasks SET status='accepted', filled_count=filled_count+1, updated_at=? WHERE id=? AND status='open' AND filled_count<capacity",
    ).run(now, taskId);
    if (Number(result.changes) !== 1) throw new AppError(409, "RACE_LOST", "手慢了一步，这件求助已经被其他同学接走");
    db.prepare("INSERT INTO participants(id,task_id,user_id,role,state,created_at) VALUES (?,?,?,'helper','active',?)").run(
      randomUUID(), taskId, user.id, now,
    );
    notify(db, task.publisher_id, "accepted", `${user.name} 接下了你的求助`, `“${task.title}”已配对成功，现在可以进入会话沟通。`, taskId, `/messages/${taskId}`);
    audit(db, user.id, "task.accepted", "task", taskId, { helperName: user.name });
  });
  return getTaskDetail(db, taskId, user.id);
}

export function joinTask(db: DatabaseSync, user: User, taskId: string) {
  withTransaction(db, () => {
    const task = getTaskRow(db, taskId);
    if (task.kind !== "together") throw new AppError(409, "WRONG_KIND", "这不是一件结伴任务");
    if (task.publisher_id === user.id) throw new AppError(403, "SELF_ACTION", "不能加入自己发起的结伴");
    if (task.status !== "open" || task.filled_count + 1 >= task.capacity) throw new AppError(409, "TASK_UNAVAILABLE", "结伴已满员或暂不可加入");
    const nowMs = Date.now();
    if (new Date(task.start_at).getTime() <= nowMs) throw new AppError(409, "TASK_EXPIRED", "这件结伴已过开始时间");
    if (task.join_deadline && new Date(task.join_deadline).getTime() <= nowMs) throw new AppError(409, "JOIN_CLOSED", "报名已截止，这件结伴不能再加入");
    if (activeParticipation(db, taskId, user.id)) throw new AppError(409, "ALREADY_JOINED", "你已经加入了这件结伴");
    const now = nowIso();
    const result = db.prepare(
      `UPDATE tasks SET filled_count=filled_count+1,
       status=CASE WHEN filled_count+2 >= capacity THEN 'full' ELSE 'open' END, updated_at=?
       WHERE id=? AND status='open' AND filled_count+1<capacity`,
    ).run(now, taskId);
    if (Number(result.changes) !== 1) throw new AppError(409, "RACE_LOST", "手慢了一步，名额刚刚被其他同学加入");
    db.prepare("INSERT INTO participants(id,task_id,user_id,role,state,created_at) VALUES (?,?,?,'companion','active',?)").run(
      randomUUID(), taskId, user.id, now,
    );
    const reached = task.filled_count + 1 >= task.min_participants;
    notify(
      db, task.publisher_id, "joined", reached ? `${user.name} 加入后，你的结伴已成行` : `${user.name} 加入了你的结伴`,
      reached ? `“${task.title}”已达到最少人数，可以进入会话沟通；报名截止前仍可继续加入。` : `“${task.title}”已有 ${task.filled_count + 1} 人，距离成行还差 ${task.min_participants - task.filled_count - 1} 人。`,
      taskId, `/messages/${taskId}`,
    );
    audit(db, user.id, "task.joined", "task", taskId, { companionName: user.name });
  });
  return getTaskDetail(db, taskId, user.id);
}

export function withdrawTask(db: DatabaseSync, user: User, taskId: string) {
  withTransaction(db, () => {
    const task = getTaskRow(db, taskId);
    const p = activeParticipation(db, taskId, user.id);
    if (!p) throw new AppError(403, "FORBIDDEN", "只有当前参与者可以退出");
    const now = nowIso();
    if (task.kind === "errand") {
      if (p.role !== "helper" || task.status !== "accepted") throw new AppError(409, "INVALID_STATE", "对方已提交完成，不能再退出");
    } else {
      if (p.role !== "companion" || (task.status !== "open" && task.status !== "full")) throw new AppError(409, "INVALID_STATE", "当前状态不可退出");
      if (new Date(task.start_at).getTime() <= Date.now()) throw new AppError(409, "INVALID_STATE", "结伴已经开始，不能再退出");
    }
    db.prepare("UPDATE participants SET state='withdrawn', ended_at=? WHERE id=?").run(now, p.id);
    db.prepare("UPDATE tasks SET status='open', filled_count=CASE WHEN filled_count > 0 THEN filled_count-1 ELSE 0 END, updated_at=? WHERE id=?").run(now, taskId);
    notify(db, task.publisher_id, "withdrawn", `${user.name} 退出了这件互助`, `“${task.title}”已释放名额。`, taskId, `/tasks/${taskId}`);
    audit(db, user.id, "task.withdrawn", "task", taskId, { role: p.role });
  });
  return getTaskDetail(db, taskId, user.id);
}

export function submitTask(db: DatabaseSync, user: User, taskId: string) {
  withTransaction(db, () => {
    const task = getTaskRow(db, taskId);
    const p = activeParticipation(db, taskId, user.id);
    if (!p || p.role !== "helper") throw new AppError(403, "FORBIDDEN", "只有当前帮手可以提交完成");
    if (task.kind !== "errand" || task.status !== "accepted") throw new AppError(409, "INVALID_STATE", "当前状态不能提交完成");
    const now = nowIso();
    db.prepare("UPDATE tasks SET status='awaiting_confirmation', updated_at=? WHERE id=? AND status='accepted'").run(now, taskId);
    notify(db, task.publisher_id, "confirm", "有一件互助等你确认完成", `${user.name} 已提交“${task.title}”，确认后本次互助正式完成。`, taskId, `/tasks/${taskId}`);
    audit(db, user.id, "task.submitted_completion", "task", taskId, {});
  });
  return getTaskDetail(db, taskId, user.id);
}

export function confirmTask(db: DatabaseSync, user: User, taskId: string) {
  withTransaction(db, () => {
    const task = getTaskRow(db, taskId);
    if (task.publisher_id !== user.id) throw new AppError(403, "FORBIDDEN", "只有发布者可以确认完成");
    if (task.kind !== "errand" || task.status !== "awaiting_confirmation") throw new AppError(409, "INVALID_STATE", "当前状态不能确认完成");
    const now = nowIso();
    const participants = db.prepare("SELECT user_id FROM participants WHERE task_id=? AND state='active'").all(taskId) as unknown as { user_id: string }[];
    db.prepare("UPDATE tasks SET status='completed', updated_at=? WHERE id=? AND status='awaiting_confirmation'").run(now, taskId);
    db.prepare("UPDATE participants SET state='completed', ended_at=? WHERE task_id=? AND state='active'").run(now, taskId);
    for (const p of participants) notify(db, p.user_id, "completed", "发布者已确认完成", `“${task.title}”已完成，谢谢你举手的善意。你们可以互相送上一份感谢。`, taskId, `/tasks/${taskId}#thanks`);
    audit(db, user.id, "task.completed", "task", taskId, {});
  });
  return getTaskDetail(db, taskId, user.id);
}

export function endTogetherTask(db: DatabaseSync, user: User, taskId: string) {
  withTransaction(db, () => {
    const task = getTaskRow(db, taskId);
    if (task.publisher_id !== user.id) throw new AppError(403, "FORBIDDEN", "只有发起者可以结束结伴");
    if (task.kind !== "together" || (task.status !== "open" && task.status !== "full")) throw new AppError(409, "INVALID_STATE", "当前状态不能结束结伴");
    if (new Date(task.start_at).getTime() > Date.now()) throw new AppError(409, "NOT_STARTED", "还没到开始时间，暂时不能结束结伴");
    if (task.filled_count + 1 < task.min_participants) throw new AppError(409, "NOT_FORMED", "还没有达到最少人数，尚未成行");
    const now = nowIso();
    const participants = db.prepare("SELECT user_id FROM participants WHERE task_id=? AND state='active'").all(taskId) as unknown as { user_id: string }[];
    db.prepare("UPDATE tasks SET status='completed', updated_at=? WHERE id=?").run(now, taskId);
    db.prepare("UPDATE participants SET state='completed', ended_at=? WHERE task_id=? AND state='active'").run(now, taskId);
    for (const p of participants) notify(db, p.user_id, "completed", "发起者已结束结伴", `“${task.title}”已结束，可以互相送上一份感谢。`, taskId, `/tasks/${taskId}#thanks`);
    audit(db, user.id, "task.completed", "task", taskId, { kind: "together" });
  });
  return getTaskDetail(db, taskId, user.id);
}

export function cancelTask(db: DatabaseSync, user: User, taskId: string, rawInput: unknown) {
  const { reason } = cancelSchema.parse(rawInput);
  withTransaction(db, () => {
    const task = getTaskRow(db, taskId);
    if (task.publisher_id !== user.id) throw new AppError(403, "FORBIDDEN", "只有发布者可以取消这件互助");
    const cancellable =
      (task.kind === "errand" && (task.status === "open" || task.status === "accepted")) ||
      (task.kind === "together" && (task.status === "open" || task.status === "full"));
    if (!cancellable) throw new AppError(409, "INVALID_STATE", "当前进度下不能直接取消；对方提交后请确认完成或联系运营处理例外");
    const now = nowIso();
    const participants = db.prepare("SELECT user_id FROM participants WHERE task_id=? AND state='active'").all(taskId) as unknown as { user_id: string }[];
    db.prepare("UPDATE participants SET state='withdrawn', ended_at=? WHERE task_id=? AND state='active'").run(now, taskId);
    db.prepare("UPDATE tasks SET status='cancelled', cancel_reason=?, filled_count=0, updated_at=? WHERE id=?").run(reason, now, taskId);
    for (const p of participants) notify(db, p.user_id, "cancelled", "发布者取消了这件互助", `“${task.title}”已取消，原因：${reason}`, taskId, `/tasks/${taskId}`);
    audit(db, user.id, "task.cancelled", "task", taskId, { reason });
  });
  return getTaskDetail(db, taskId, user.id);
}

export function expireDueTasks(db: DatabaseSync, now = new Date()): number {
  const nowText = now.toISOString();
  const rows = db.prepare(
    `SELECT t.*, u.name AS publisher_name FROM tasks t JOIN users u ON u.id=t.publisher_id
     WHERE t.kind='together' AND t.status IN ('open','full') AND t.join_deadline IS NOT NULL
       AND t.join_deadline <= ? AND t.filled_count + 1 < t.min_participants`,
  ).all(nowText) as unknown as TaskRow[];
  if (!rows.length) return 0;
  let expired = 0;
  withTransaction(db, () => {
    for (const section of rows) {
      const active = db.prepare("SELECT user_id FROM participants WHERE task_id=? AND state='active'").all(section.id) as unknown as { user_id: string }[];
      const reason = `报名截止时只有 ${section.filled_count + 1} 人，未达到最少 ${section.min_participants} 人，已自动流局`;
      const result = db.prepare(
        "UPDATE tasks SET status='cancelled', cancel_reason=?, filled_count=0, updated_at=? WHERE id=? AND status IN ('open','full') AND filled_count + 1 < min_participants",
      ).run(reason, nowText, section.id);
      if (Number(result.changes) !== 1) continue;
      db.prepare("UPDATE participants SET state='withdrawn', ended_at=? WHERE task_id=? AND state='active'").run(nowText, section.id);
      notify(db, section.publisher_id, "expired", "报名截止，结伴未能成行", `“${section.title}”${reason}。下次可以调整人数或时间后再发起。`, section.id, `/tasks/${section.id}`);
      for (const p of active) notify(db, p.user_id, "expired", "这件结伴未能成行", `“${section.title}”${reason}。感谢你的响应。`, section.id, `/tasks/${section.id}`);
      audit(db, null, "task.expired", "task", section.id, { reason, filledCount: section.filled_count, minParticipants: section.min_participants, seed: false });
      expired++;
    }
  });
  return expired;
}

export function reportTask(db: DatabaseSync, user: User, taskId: string, rawInput: unknown) {
  const input = reportSchema.parse(rawInput);
  let reportId = "";
  withTransaction(db, () => {
    const task = getTaskRow(db, taskId);
    const participant = db
      .prepare("SELECT 1 AS ok FROM participants WHERE task_id=? AND user_id=? AND state IN ('active','completed') LIMIT 1")
      .get(taskId, user.id);
    const isPublisher = task.publisher_id === user.id;
    const isParty = isPublisher || Boolean(participant);
    let evidenceBody: string | null = null;
    if (input.scope === "public") {
      if (isPublisher) throw new AppError(403, "SELF_REPORT", "不能举报自己发布的任务");
      if (isParty) throw new AppError(409, "USE_IN_TASK_REPORT", "你已经参与这件互助，请通过任务内的举报入口反馈");
      if (!["open", "full", "accepted", "awaiting_confirmation"].includes(task.status)) {
        throw new AppError(409, "NOT_REPORTABLE", "这件任务当前已结束或不可举报");
      }
      if (input.evidenceMessageId) throw new AppError(400, "INVALID_EVIDENCE", "公开举报不能选择任务内消息作为证据");
    } else {
      if (!isParty) throw new AppError(403, "NOT_PARTY", "只有发布者或参与者可以提交任务内举报");
      if (!["open", "full", "accepted", "awaiting_confirmation", "completed"].includes(task.status)) {
        throw new AppError(409, "NOT_REPORTABLE", "这件任务当前已结束或不可举报");
      }
      if (input.evidenceMessageId) {
        const evidence = db.prepare("SELECT id,sender_id,body FROM messages WHERE id=? AND task_id=?").get(input.evidenceMessageId, taskId) as unknown as {
          id: string; sender_id: string; body: string;
        } | undefined;
        if (!evidence) throw new AppError(404, "EVIDENCE_NOT_FOUND", "所选沟通记录不存在或不属于这件任务");
        if (evidence.sender_id === user.id) throw new AppError(400, "SELF_EVIDENCE", "不能把自己发送的消息作为举报证据");
        evidenceBody = evidence.body;
      }
    }
    const exists = db.prepare("SELECT id FROM task_reports WHERE task_id=? AND reporter_id=? AND status='pending'").get(taskId, user.id);
    if (exists) throw new AppError(409, "ALREADY_REPORTED", "你已经举报过这件任务，运营正在处理");
    reportId = randomUUID();
    const now = nowIso();
    db.prepare(
      "INSERT INTO task_reports(id,task_id,reporter_id,category,reason,scope,evidence_message_id,status,created_at) VALUES (?,?,?,?,?,?,?,'pending',?)",
    ).run(reportId, taskId, user.id, input.category, input.reason, input.scope, input.evidenceMessageId ?? null, now);
    const scopeLabel = input.scope === "in_task" ? "任务内举报" : "公开举报";
    const evidenceHint = evidenceBody ? `；附带沟通证据：“${evidenceBody.slice(0, 80)}”` : "";
    notifyOperators(
      db,
      `收到新的${scopeLabel}`,
      `“${task.title}”被举报：${input.category}。${evidenceHint}请在处置台核对原文与上下文后决定。`,
      taskId,
      "/ops/reports",
    );
    audit(db, user.id, "report.submitted", "task", taskId, {
      reportId, category: input.category, reason: input.reason, scope: input.scope, evidenceMessageId: input.evidenceMessageId ?? null,
    });
  });
  return { id: reportId };
}

function mapReport(row: Record<string, unknown>): TaskReport {
  return {
    id: String(row.id), taskId: String(row.task_id), taskTitle: String(row.task_title ?? ""), taskStatus: String(row.task_status ?? "open") as Task["status"],
    reporterId: String(row.reporter_id), reporterName: String(row.reporter_name ?? ""), category: String(row.category),
    reason: String(row.reason), status: row.status as TaskReport["status"], createdAt: String(row.created_at),
    scope: row.scope === "in_task" ? "in_task" : "public",
    evidenceMessageId: row.evidence_message_id ? String(row.evidence_message_id) : null,
    evidenceBody: row.evidence_body ? String(row.evidence_body) : null,
    evidenceSenderName: row.evidence_sender_name ? String(row.evidence_sender_name) : null,
    resolvedAt: row.resolved_at ? String(row.resolved_at) : null, resolution: row.resolution ? String(row.resolution) : null,
  };
}

const REPORT_SELECT = `SELECT r.*, t.title AS task_title, t.status AS task_status, u.name AS reporter_name,
  m.body AS evidence_body, mu.name AS evidence_sender_name
  FROM task_reports r JOIN tasks t ON t.id=r.task_id JOIN users u ON u.id=r.reporter_id
  LEFT JOIN messages m ON m.id=r.evidence_message_id
  LEFT JOIN users mu ON mu.id=m.sender_id`;

export function listPendingReports(db: DatabaseSync) {
  const rows = db.prepare(
    `${REPORT_SELECT}
     ORDER BY CASE r.status WHEN 'pending' THEN 0 ELSE 1 END, r.created_at DESC LIMIT 80`,
  ).all() as unknown as Record<string, unknown>[];
  const items = rows.map(mapReport);
  return { items, pendingCount: items.filter((r) => r.status === "pending").length };
}

export function resolveReport(db: DatabaseSync, operator: User, reportId: string, rawInput: unknown) {
  const input = reportDecisionSchema.parse(rawInput);
  if (operator.role !== "operator") throw new AppError(403, "FORBIDDEN", "只有运营人员可以处置举报");
  withTransaction(db, () => {
    const report = db.prepare("SELECT * FROM task_reports WHERE id=?").get(reportId) as unknown as {
      id: string; task_id: string; reporter_id: string; category: string; reason: string; status: string; created_at: string;
    } | undefined;
    if (!report) throw new AppError(404, "REPORT_NOT_FOUND", "举报记录不存在");
    if (report.status !== "pending") throw new AppError(409, "ALREADY_DECIDED", "这条举报已经处理过了");
    const task = getTaskRow(db, report.task_id);
    const now = nowIso();
    if (input.decision === "resolve") {
      const activeStatus = ["open", "full", "accepted", "awaiting_confirmation"].includes(task.status);
      if (activeStatus) {
        const participants = db.prepare("SELECT user_id FROM participants WHERE task_id=? AND state='active'").all(task.id) as unknown as { user_id: string }[];
        const reason = `运营复核后下架：${input.note}`;
        db.prepare("UPDATE tasks SET status='cancelled', cancel_reason=?, filled_count=0, updated_at=? WHERE id=?").run(reason, now, task.id);
        db.prepare("UPDATE participants SET state='withdrawn', ended_at=? WHERE task_id=? AND state='active'").run(now, task.id);
        notify(db, task.publisher_id, "suspended", "你的任务已被平台下架", `“${task.title}”因举报复核被下架：${input.note}`, task.id, `/tasks/${task.id}`);
        for (const p of participants) notify(db, p.user_id, "suspended", "你参与的互助已被平台下架", `“${task.title}”因举报复核下架：${input.note}`, task.id, `/tasks/${task.id}`);
        audit(db, operator.id, "task.suspended", "task", task.id, { reason: input.note, reportId });
      }
      db.prepare("UPDATE task_reports SET status='resolved', resolved_by=?, resolution=?, resolved_at=? WHERE id=?").run(operator.id, input.note, now, reportId);
      if (activeStatus) {
        notify(db, report.reporter_id, "report_result", "你的举报已处理", `感谢反馈。经复核，“${task.title}”已作下架处置：${input.note}`, task.id, `/tasks/${task.id}`);
      } else {
        notify(db, report.reporter_id, "report_result", "你的举报经复核成立", `感谢反馈。经复核，你对“${task.title}”的举报成立，处置记录：${input.note}`, task.id, `/tasks/${task.id}`);
      }
      audit(db, operator.id, "report.resolved", "task", task.id, { reportId, note: input.note });
    } else {
      const note = input.note || "经复核未发现需要下架的违规情形";
      db.prepare("UPDATE task_reports SET status='dismissed', resolved_by=?, resolution=?, resolved_at=? WHERE id=?").run(operator.id, note, now, reportId);
      notify(db, report.reporter_id, "report_result", "你的举报已复核", `经复核，“${task.title}”暂未发现需要下架的违规情形。感谢你一起守护互助环境。`, task.id, `/tasks/${task.id}`);
      audit(db, operator.id, "report.dismissed", "task", task.id, { reportId, note });
    }
  });
  return { reportId, reviewed: true };
}

export function thankTask(db: DatabaseSync, user: User, taskId: string, rawInput: unknown) {
  const input = thanksSchema.parse(rawInput);
  if (input.toUserId === user.id) throw new AppError(400, "SELF_THANK", "不能给自己送感谢");
  let thanksId = "";
  withTransaction(db, () => {
    const task = getTaskRow(db, taskId);
    if (task.status !== "completed") throw new AppError(409, "NOT_COMPLETED", "互助完成后才能互送感谢");
    const party = new Set<string>([task.publisher_id]);
    for (const p of db.prepare("SELECT user_id FROM participants WHERE task_id=? AND state='completed'").all(taskId) as unknown as { user_id: string }[]) party.add(p.user_id);
    if (!party.has(user.id)) throw new AppError(403, "FORBIDDEN", "只有这次互助的参与者可以送感谢");
    if (!party.has(input.toUserId)) throw new AppError(400, "NOT_PARTY", "只能感谢一起完成这次互助的伙伴");
    const exists = db.prepare("SELECT id FROM task_thanks WHERE task_id=? AND from_user_id=? AND to_user_id=?").get(taskId, user.id, input.toUserId);
    if (exists) throw new AppError(409, "ALREADY_THANKED", "你已经感谢过这位伙伴");
    thanksId = randomUUID();
    const now = nowIso();
    db.prepare("INSERT INTO task_thanks(id,task_id,from_user_id,to_user_id,tags,note,created_at) VALUES (?,?,?,?,?,?,?)").run(
      thanksId, taskId, user.id, input.toUserId, JSON.stringify(input.tags), input.note, now,
    );
    audit(db, user.id, "thanks.given", "task", taskId, { toUserId: input.toUserId, tags: input.tags });
    notify(db, input.toUserId, "thanks", `${user.name} 向你送了一份感谢`, `“${task.title}”${input.tags.length ? ` · ${input.tags.join(" / ")}` : ""}${input.note ? `：${input.note}` : ""}`, taskId, `/tasks/${taskId}#thanks`);
  });
  return { id: thanksId };
}

function canAccessMessages(db: DatabaseSync, taskId: string, userId: string): boolean {
  const task = getTaskRow(db, taskId);
  if (task.publisher_id === userId) return true;
  return Boolean(
    db.prepare("SELECT 1 AS ok FROM participants WHERE task_id=? AND user_id=? AND state IN ('active','completed') LIMIT 1").get(taskId, userId),
  );
}

export function listMessages(db: DatabaseSync, userId: string, taskId: string): Message[] {
  if (!canAccessMessages(db, taskId, userId)) throw new AppError(403, "FORBIDDEN", "只有发布者和有效参与者可以查看任务会话");
  const rows = db
    .prepare(
      `SELECT * FROM (
         SELECT m.id,m.task_id,m.sender_id,m.body,m.created_at,u.name AS sender_name,m.rowid AS seq,
                EXISTS(SELECT 1 FROM user_avatars av WHERE av.user_id=u.id) AS sender_has_avatar,
                (SELECT av.updated_at FROM user_avatars av WHERE av.user_id=u.id) AS sender_avatar_updated_at
         FROM messages m JOIN users u ON u.id=m.sender_id WHERE m.task_id=? ORDER BY m.rowid DESC LIMIT 200
       ) ORDER BY seq ASC`,
    )
    .all(taskId) as unknown as { id: string; task_id: string; sender_id: string; body: string; created_at: string; sender_name: string; sender_has_avatar: number; sender_avatar_updated_at: string | null }[];
  return rows.map((r) => ({
    id: r.id, taskId: r.task_id, senderId: r.sender_id, senderName: r.sender_name, body: r.body, createdAt: r.created_at,
    senderAvatarUrl: avatarUrlFor(r.sender_id, r.sender_has_avatar, r.sender_avatar_updated_at),
  }));
}

function lastReadId(db: DatabaseSync, taskId: string, userId: string): string | null {
  const row = db.prepare("SELECT last_read_message_id FROM message_reads WHERE task_id=? AND user_id=?").get(taskId, userId) as { last_read_message_id: string | null } | undefined;
  return row?.last_read_message_id ?? null;
}

function unreadState(db: DatabaseSync, taskId: string, userId: string): { unreadCount: number; firstUnreadMessageId: string | null } {
  const readId = lastReadId(db, taskId, userId);
  const first = db.prepare(
    `SELECT m.id FROM messages m
     WHERE m.task_id=? AND m.sender_id != ?
       AND m.rowid > COALESCE((SELECT rowid FROM messages WHERE id=? AND task_id=?), 0)
     ORDER BY m.rowid ASC LIMIT 1`,
  ).get(taskId, userId, readId ?? "", taskId) as { id: string } | undefined;
  if (!first) return { unreadCount: 0, firstUnreadMessageId: null };
  const count = db.prepare(
    `SELECT COUNT(*) AS c FROM messages m
     WHERE m.task_id=? AND m.sender_id != ?
       AND m.rowid > COALESCE((SELECT rowid FROM messages WHERE id=? AND task_id=?), 0)`,
  ).get(taskId, userId, readId ?? "", taskId) as { c: number };
  return { unreadCount: Number(count.c), firstUnreadMessageId: first.id };
}

export function listConversations(db: DatabaseSync, userId: string): { conversations: Conversation[]; totalUnread: number } {
  expireDueTasks(db);
  const rows = db.prepare(
    `${TASK_SELECT}
     WHERE t.publisher_id = ? OR EXISTS (
       SELECT 1 FROM participants p WHERE p.task_id=t.id AND p.user_id=? AND p.state IN ('active','completed')
     ) ORDER BY t.updated_at DESC`,
  ).all(userId, userId) as unknown as TaskRow[];
  const conversations: Conversation[] = [];
  for (const row of rows) {
    const people = db.prepare(
      `SELECT p.user_id, p.state, u.name,
              EXISTS(SELECT 1 FROM user_avatars av WHERE av.user_id=u.id) AS has_avatar,
              (SELECT av.updated_at FROM user_avatars av WHERE av.user_id=u.id) AS avatar_updated_at
       FROM participants p JOIN users u ON u.id=p.user_id
       WHERE p.task_id=? AND p.state IN ('active','completed') ORDER BY p.created_at ASC`,
    ).all(row.id) as unknown as { user_id: string; state: string; name: string; has_avatar: number; avatar_updated_at: string | null }[];
    const names: string[] = [];
    const avatarUrls: Array<string | null> = [];
    if (row.publisher_id !== userId) {
      names.push(row.publisher_name ?? "发布者");
      avatarUrls.push(avatarUrlFor(row.publisher_id, row.publisher_has_avatar, row.publisher_avatar_updated_at));
    }
    for (const person of people) {
      if (person.user_id !== userId) {
        names.push(person.name);
        avatarUrls.push(avatarUrlFor(person.user_id, person.has_avatar, person.avatar_updated_at));
      }
    }
    const last = db.prepare(
      `SELECT m.id,m.body,m.created_at,m.sender_id,u.name AS sender_name
       FROM messages m JOIN users u ON u.id=m.sender_id WHERE m.task_id=? ORDER BY m.rowid DESC LIMIT 1`,
    ).get(row.id) as { id: string; body: string; created_at: string; sender_id: string; sender_name: string } | undefined;
    if (!names.length && !last) continue;
    const unread = unreadState(db, row.id, userId);
    const read = db.prepare("SELECT updated_at FROM message_reads WHERE task_id=? AND user_id=?").get(row.id, userId) as { updated_at: string } | undefined;
    conversations.push({
      taskId: row.id, taskTitle: row.title, taskKind: row.kind, taskStatus: row.status, names: names.length ? names : ["仅自己可见"],
      avatarUrls: avatarUrls.length ? avatarUrls : [null],
      lastMessage: last?.body ?? null, lastMessageAt: last?.created_at ?? null, lastSenderName: last?.sender_name ?? null,
      unreadCount: unread.unreadCount, firstUnreadMessageId: unread.firstUnreadMessageId, lastReadAt: read?.updated_at ?? null,
    });
  }
  conversations.sort((a, b) => (b.lastMessageAt ?? "").localeCompare(a.lastMessageAt ?? ""));
  return { conversations, totalUnread: conversations.reduce((sum, c) => sum + c.unreadCount, 0) };
}

function timelineEvents(db: DatabaseSync, taskId: string): ChatTimelineEvent[] {
  const rows = db.prepare(
    `SELECT a.id,a.action,a.detail,a.created_at,u.name AS actor_name FROM audit_logs a
     LEFT JOIN users u ON u.id=a.actor_id
     WHERE a.entity_type='task' AND a.entity_id=? ORDER BY a.id ASC`,
  ).all(taskId) as unknown as { id: number; action: string; detail: string; created_at: string; actor_name: string | null }[];
  const result: ChatTimelineEvent[] = [];
  for (const row of rows) {
    let detail: Record<string, unknown> = {};
    try { detail = JSON.parse(row.detail || "{}") as Record<string, unknown>; } catch { detail = {}; }
    const actor = row.actor_name ?? "系统";
    const reason = typeof detail.reason === "string" ? detail.reason : "";
    const map: Record<string, [ChatTimelineEvent["kind"], string] | null> = {
      "task.published": ["published", `${actor} 发布了这件互助`],
      "task.submitted": detail.held ? ["review", `${actor} 提交了发布申请，等待人工复核`] : null,
      "task.resubmitted": ["published", `${actor} 修改并重新提交了任务`],
      "task.edited": ["published", `${actor} 修改了任务内容`],
      "moderation.approved": ["review", "运营复核通过，任务已公开"],
      "moderation.rejected": ["review", `运营复核未通过${reason ? `：${reason}` : ""}`],
      "task.accepted": ["accepted", `${actor} 接下了这件求助`],
      "task.joined": ["joined", `${actor} 加入了结伴`],
      "task.withdrawn": ["withdrawn", `${actor} 退出了任务`],
      "task.submitted_completion": ["submitted", `${actor} 提交完成，等待发布者确认`],
      "task.completed": ["completed", "互助已完成，可以互相送一份感谢"],
      "task.cancelled": ["cancelled", `${actor} 取消了任务${reason ? `：${reason}` : ""}`],
      "task.expired": ["expired", `报名截止，未达到最少人数，自动流局${reason ? `（${reason}）` : ""}`],
      "task.suspended": ["suspended", `运营核实举报并下架了任务${reason ? `：${reason}` : ""}`],
    };
    const mapped = map[row.action];
    if (mapped) result.push({ id: `audit-${row.id}`, kind: mapped[0], label: mapped[1], createdAt: row.created_at });
  }
  return result;
}

export function getChatRoom(db: DatabaseSync, userId: string, taskId: string) {
  const detail = getTaskDetail(db, taskId, userId);
  if (!detail.permissions.canMessage) throw new AppError(403, "FORBIDDEN", "只有发布者和有效参与者可以进入这次会话");
  const members = [
    { userId: detail.task.publisherId, name: detail.task.publisherName, role: "publisher" as const, isSelf: detail.task.publisherId === userId, avatarUrl: detail.task.publisherAvatarUrl ?? null, college: detail.task.publisherCollege ?? "", major: detail.task.publisherMajor ?? "" },
    ...detail.participants.map((p) => ({ userId: p.userId, name: p.name, role: p.role, isSelf: p.userId === userId, avatarUrl: p.avatarUrl ?? null, college: p.college ?? "", major: p.major ?? "" })),
  ];
  return {
    task: {
      id: detail.task.id, title: detail.task.title, kind: detail.task.kind, status: detail.task.status,
      category: detail.task.category, startAt: detail.task.startAt, endAt: detail.task.endAt,
      locationFrom: detail.task.locationFrom, locationTo: detail.task.locationTo,
      cancelReason: detail.task.cancelReason, minParticipants: detail.task.minParticipants, capacity: detail.task.capacity, filledCount: detail.task.filledCount,
    },
    members,
    messages: listMessages(db, userId, taskId),
    events: timelineEvents(db, taskId),
    unreadCount: detail.chat?.unreadCount ?? 0,
    firstUnreadMessageId: detail.chat?.firstUnreadMessageId ?? null,
    currentUserId: userId,
  };
}

export function markMessagesRead(db: DatabaseSync, userId: string, taskId: string, rawInput: unknown) {
  const { upToMessageId } = markReadSchema.parse(rawInput);
  if (!canAccessMessages(db, taskId, userId)) throw new AppError(403, "FORBIDDEN", "只有发布者和有效参与者可以标记已读");
  const message = db.prepare("SELECT rowid AS seq FROM messages WHERE id=? AND task_id=?").get(upToMessageId, taskId) as { seq: number } | undefined;
  if (!message) throw new AppError(400, "MESSAGE_NOT_FOUND", "要标记的消息不存在");
  const currentId = lastReadId(db, taskId, userId);
  const current = currentId ? db.prepare("SELECT rowid AS seq FROM messages WHERE id=? AND task_id=?").get(currentId, taskId) as { seq: number } | undefined : undefined;
  const now = nowIso();
  if (!current || message.seq > current.seq) {
    db.prepare(
      `INSERT INTO message_reads(task_id,user_id,last_read_message_id,updated_at) VALUES (?,?,?,?)
       ON CONFLICT(task_id,user_id) DO UPDATE SET last_read_message_id=excluded.last_read_message_id,updated_at=excluded.updated_at`,
    ).run(taskId, userId, upToMessageId, now);
  }
  return { read: true, lastReadMessageId: !current || message.seq > current.seq ? upToMessageId : currentId, ...unreadState(db, taskId, userId) };
}

export function sendMessage(db: DatabaseSync, user: User, taskId: string, rawInput: unknown): Message {
  const { body } = messageSchema.parse(rawInput);
  let message: Message | null = null;
  withTransaction(db, () => {
    if (!canAccessMessages(db, taskId, user.id)) throw new AppError(403, "FORBIDDEN", "只有发布者和有效参与者可以发送消息");
    const id = randomUUID();
    const now = nowIso();
    db.prepare("INSERT INTO messages(id,task_id,sender_id,body,created_at) VALUES (?,?,?,?,?)").run(id, taskId, user.id, body, now);
    db.prepare(
      `INSERT INTO message_reads(task_id,user_id,last_read_message_id,updated_at) VALUES (?,?,?,?)
       ON CONFLICT(task_id,user_id) DO UPDATE SET last_read_message_id=excluded.last_read_message_id,updated_at=excluded.updated_at`,
    ).run(taskId, user.id, id, now);
    message = { id, taskId, senderId: user.id, senderName: user.name, senderAvatarUrl: user.avatarUrl ?? null, body, createdAt: now };
  });
  return message!;
}

export function listAuditLogs(db: DatabaseSync, page = 1, limit = 20) {
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.min(50, Math.max(1, Number(limit) || 20));
  const total = (db.prepare("SELECT COUNT(*) AS c FROM audit_logs").get() as { c: number }).c;
  const rows = db.prepare(
    `SELECT a.id,a.actor_id,a.action,a.entity_type,a.entity_id,a.detail,a.created_at,u.name AS actor_name,t.title AS task_title
     FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_id LEFT JOIN tasks t ON t.id=a.entity_id AND a.entity_type='task'
     ORDER BY a.id DESC LIMIT ? OFFSET ?`,
  ).all(safeLimit, (safePage - 1) * safeLimit) as unknown as {
    id: number; actor_id: string | null; action: string; entity_type: string; entity_id: string; detail: string; created_at: string; actor_name: string | null; task_title: string | null;
  }[];
  return {
    items: rows.map((r) => ({ ...r, detail: JSON.parse(r.detail) as Record<string, unknown> })),
    total, page: safePage, limit: safeLimit, totalPages: Math.max(1, Math.ceil(total / safeLimit)),
  };
}

export function listPendingReviews(db: DatabaseSync) {
  const rows = db.prepare(
    `${TASK_SELECT} WHERE t.status='pending_review' ORDER BY CASE t.risk_level WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, t.created_at ASC`,
  ).all() as unknown as TaskRow[];
  const pendingReports = (db.prepare("SELECT COUNT(*) AS c FROM task_reports WHERE status='pending'").get() as { c: number }).c;
  return {
    items: rows.map((r) => taskFromRow(r)),
    pendingCount: rows.length,
    highRiskCount: rows.filter((r) => r.risk_level === "high").length,
    pendingReportCount: pendingReports,
  };
}

export interface AiUsageSummary {
  totalCalls: number;
  successCalls: number;
  failedCalls: number;
  linkedReviews: number;
  adoptedReviews: number;
  /** 至少采纳一个字段并最终提交任务的 AI 回执 / 全部成功回执；仅作产品观察，不代表模型质量。 */
  adoptionRate: number | null;
  fieldCounts: Record<string, number>;
  note: string;
}

/**
 * 运营侧 AI 使用概况。只统计真实的 ai_reviews 留痕，不把“调用多/采纳率高”包装为质量成功指标。
 */
export function getAiUsageSummary(db: DatabaseSync): AiUsageSummary {
  const counts = db.prepare(
    `SELECT COUNT(*) AS total,
            SUM(CASE WHEN status='success' THEN 1 ELSE 0 END) AS success,
            SUM(CASE WHEN status='failed' THEN 1 ELSE 0 END) AS failed,
            SUM(CASE WHEN status='success' AND task_id IS NOT NULL THEN 1 ELSE 0 END) AS linked,
            SUM(CASE WHEN status='success' AND task_id IS NOT NULL AND accepted_fields <> '[]' THEN 1 ELSE 0 END) AS adopted
     FROM ai_reviews`,
  ).get() as { total: number; success: number | null; failed: number | null; linked: number | null; adopted: number | null };
  const fieldCounts: Record<string, number> = {};
  const rows = db.prepare("SELECT accepted_fields FROM ai_reviews WHERE status='success' AND task_id IS NOT NULL AND accepted_fields <> '[]'").all() as unknown as { accepted_fields: string }[];
  for (const row of rows) {
    try {
      const fields = JSON.parse(row.accepted_fields) as unknown;
      if (!Array.isArray(fields)) continue;
      for (const field of new Set(fields.filter((item): item is string => typeof item === "string"))) {
        fieldCounts[field] = (fieldCounts[field] ?? 0) + 1;
      }
    } catch {
      // 历史记录格式异常时跳过，不影响其他统计。
    }
  }
  const totalCalls = counts.total;
  const successCalls = counts.success ?? 0;
  const linkedReviews = counts.linked ?? 0;
  const adoptedReviews = counts.adopted ?? 0;
  return {
    totalCalls,
    successCalls,
    failedCalls: counts.failed ?? 0,
    linkedReviews,
    adoptedReviews,
    adoptionRate: successCalls > 0 ? Math.round((adoptedReviews / successCalls) * 100) : null,
    fieldCounts,
    note: "采纳率 = 至少采纳一个 AI 字段并最终提交任务的回执数 / 成功 AI 回执数。仅用于产品观察，不等于建议质量、准确率或审核结论。",
  };
}

export function getReviewDetail(db: DatabaseSync, taskId: string) {
  const task = getTaskDetail(db, taskId, "operator-view").task;
  const publisherRow = db.prepare("SELECT id,name,email,student_no,contact FROM users WHERE id=?").get(task.publisherId) as unknown as {
    id: string; name: string; email: string; student_no: string; contact: string;
  } | undefined;
  const moderation = db.prepare("SELECT * FROM moderation_cases WHERE task_id=? ORDER BY created_at DESC LIMIT 1").get(taskId) as unknown as {
    id: string; status: string; reviewer_id: string | null; reason: string | null; created_at: string; decided_at: string | null;
  } | undefined;
  const ai = db.prepare("SELECT * FROM ai_reviews WHERE task_id=? AND status='success' ORDER BY created_at DESC LIMIT 1").get(taskId) as unknown as {
    id: string; provider: string; model: string; output_json: string; accepted_fields: string; created_at: string;
  } | undefined;
  let aiResult: unknown = null;
  if (ai?.output_json) {
    try { aiResult = JSON.parse(ai.output_json); } catch { aiResult = null; }
  }
  const reports = db.prepare(
    `${REPORT_SELECT} WHERE r.task_id=? ORDER BY r.created_at DESC`,
  ).all(taskId) as unknown as Record<string, unknown>[];
  const publisherHistoryRow = db.prepare(
    `SELECT COUNT(*) AS total,
      SUM(CASE WHEN status IN ('open','full','accepted','awaiting_confirmation','completed') THEN 1 ELSE 0 END) AS published,
      SUM(CASE WHEN status='rejected' THEN 1 ELSE 0 END) AS rejected,
      SUM(CASE WHEN status='pending_review' THEN 1 ELSE 0 END) AS pending
     FROM tasks WHERE publisher_id=? AND id<>?`,
  ).get(task.publisherId, taskId) as unknown as { total?: number; published?: number | null; rejected?: number | null; pending?: number | null } | undefined;
  const publisherHistory = {
    total: Number(publisherHistoryRow?.total ?? 0),
    published: Number(publisherHistoryRow?.published ?? 0),
    rejected: Number(publisherHistoryRow?.rejected ?? 0),
    pending: Number(publisherHistoryRow?.pending ?? 0),
  };
  return {
    task,
    publisher: publisherRow ? {
      id: publisherRow.id, name: publisherRow.name, email: publisherRow.email, studentNo: publisherRow.student_no, contact: publisherRow.contact,
    } : null,
    moderation: moderation ?? null,
    aiReview: ai ? {
      id: ai.id, provider: ai.provider, model: ai.model, result: aiResult,
      acceptedFields: JSON.parse(ai.accepted_fields || "[]") as string[], createdAt: ai.created_at,
    } : null,
    reports: reports.map(mapReport),
    publisherHistory,
  };
}

export function decideReview(db: DatabaseSync, operator: User, taskId: string, rawInput: unknown) {
  const input = decisionSchema.parse(rawInput);
  if (operator.role !== "operator") throw new AppError(403, "FORBIDDEN", "只有运营人员可以作出审核决定");
  withTransaction(db, () => {
    const task = getTaskRow(db, taskId);
    if (task.status !== "pending_review") throw new AppError(409, "ALREADY_DECIDED", "这件任务已经被处理，请刷新列表");
    const now = nowIso();
    const reason = input.reason || (input.decision === "approve" ? "信息符合规范" : "不符合发布规范");
    if (input.decision === "approve") {
      if (new Date(task.start_at).getTime() <= Date.now()) throw new AppError(409, "STARTED_ALREADY", "任务开始时间已过，不能通过；请驳回并让发布者修改时间");
      const result = db.prepare("UPDATE tasks SET status='open', reject_reason=NULL, updated_at=? WHERE id=? AND status='pending_review'").run(now, taskId);
      if (Number(result.changes) !== 1) throw new AppError(409, "ALREADY_DECIDED", "这件任务已经被处理");
      notify(db, task.publisher_id, "approved", "人工复核通过，任务已公开", `“${task.title}”已出现在互助大厅，等待有人举手。`, taskId, `/tasks/${taskId}`);
    } else {
      const result = db.prepare("UPDATE tasks SET status='rejected', reject_reason=?, updated_at=? WHERE id=? AND status='pending_review'").run(reason, now, taskId);
      if (Number(result.changes) !== 1) throw new AppError(409, "ALREADY_DECIDED", "这件任务已经被处理");
      notify(db, task.publisher_id, "rejected", "你的任务未通过复核", `“${task.title}”未通过：${reason}。你可以修改后重新提交。`, taskId, `/tasks/${taskId}?edit=1`);
    }
    db.prepare("UPDATE moderation_cases SET status=?, reviewer_id=?, reason=?, decided_at=? WHERE task_id=? AND status='pending'").run(
      input.decision === "approve" ? "approved" : "rejected", operator.id, reason, now, taskId,
    );
    const aiUsed = Boolean(db.prepare("SELECT 1 AS x FROM ai_reviews WHERE task_id=? AND status='success' LIMIT 1").get(taskId));
    audit(db, operator.id, input.decision === "approve" ? "moderation.approved" : "moderation.rejected", "task", taskId, {
      title: task.title, reason, rulesConsidered: parseRiskFlags(task.risk_flags).length, aiUsed,
    });
  });
  return getReviewDetail(db, taskId);
}
