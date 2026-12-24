export type Role = "student" | "operator";
export type TaskKind = "errand" | "together";
export type TaskStatus =
  | "pending_review"
  | "open"
  | "full"
  | "accepted"
  | "awaiting_confirmation"
  | "completed"
  | "rejected"
  | "cancelled";
export type Severity = "low" | "medium" | "high";
export type RiskSource = "rule" | "ai";
export type ThanksTag = "准时" | "靠谱" | "很热心" | "好沟通" | "超负责";

export interface User {
  id: string;
  name: string;
  email: string;
  studentNo: string;
  role: Role;
  contact?: string;
  college?: string;
  major?: string;
  grade?: string;
  campus?: string;
  bio?: string;
  avatarUrl?: string | null;
}

export interface RiskFlag {
  category: string;
  quote: string;
  reason: string;
  severity: Severity;
  source: RiskSource;
}

export interface Participant {
  id: string;
  userId: string;
  name: string;
  role: "helper" | "companion";
  state: "active" | "withdrawn" | "completed";
  contact?: string;
  createdAt: string;
  avatarUrl?: string | null;
  college?: string;
  major?: string;
  grade?: string;
}

export type ViewerRole = "publisher" | "helper" | "companion" | null;

export interface Task {
  id: string;
  kind: TaskKind;
  category: string;
  title: string;
  description: string;
  locationFrom: string;
  locationTo: string;
  fromLat: number | null;
  fromLng: number | null;
  toLat: number | null;
  toLng: number | null;
  startAt: string;
  endAt: string | null;
  capacity: number;
  minParticipants: number;
  joinDeadline: string | null;
  filledCount: number;
  status: TaskStatus;
  publisherId: string;
  publisherName: string;
  publisherAvatarUrl?: string | null;
  publisherCollege?: string;
  publisherMajor?: string;
  publisherGrade?: string;
  publisherCampus?: string;
  publisherBio?: string;
  rejectReason: string | null;
  cancelReason: string | null;
  riskFlags: RiskFlag[];
  riskLevel: Severity;
  createdAt: string;
  updatedAt: string;
  viewerRole?: ViewerRole;
  publisherThanksCount?: number;
  publisherCompletedCount?: number;
  /** 仅大厅智能排序返回：为什么这条任务排在前面（确定性规则、最多 3 条）。 */
  recommendReasons?: string[];
}

export interface TaskPermissions {
  canAccept: boolean;
  canJoin: boolean;
  canWithdraw: boolean;
  canSubmit: boolean;
  canConfirm: boolean;
  canEnd: boolean;
  canCancel: boolean;
  canEdit: boolean;
  canMessage: boolean;
  canReport: boolean;
  /** 发布者、结对伙伴或同行者可以在任务内/沟通中发起举报，包括已完成的互助。 */
  canReportInTask: boolean;
}

export interface Message {
  id: string;
  taskId: string;
  senderId: string;
  senderName: string;
  senderAvatarUrl?: string | null;
  body: string;
  createdAt: string;
}

export interface Notification {
  id: string;
  type: string;
  title: string;
  body: string;
  taskId: string | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface TaskThanks {
  id: string;
  taskId: string;
  fromUserId: string;
  toUserId: string;
  tags: ThanksTag[];
  note: string;
  createdAt: string;
}

export interface Conversation {
  taskId: string;
  taskTitle: string;
  taskKind: TaskKind;
  taskStatus: TaskStatus;
  names: string[];
  avatarUrls?: Array<string | null>;
  lastMessage: string | null;
  lastMessageAt: string | null;
  lastSenderName: string | null;
  unreadCount: number;
  firstUnreadMessageId: string | null;
  lastReadAt: string | null;
}

export interface ChatTimelineEvent {
  id: string;
  kind: "accepted" | "joined" | "withdrawn" | "submitted" | "completed" | "cancelled" | "ended" | "expired" | "suspended" | "published" | "review";
  label: string;
  createdAt: string;
}

export interface TaskReport {
  id: string;
  taskId: string;
  taskTitle: string;
  taskStatus: TaskStatus;
  reporterId: string;
  reporterName: string;
  category: string;
  reason: string;
  scope: "public" | "in_task";
  evidenceMessageId: string | null;
  evidenceBody: string | null;
  evidenceSenderName: string | null;
  status: "pending" | "resolved" | "dismissed";
  createdAt: string;
  resolvedAt: string | null;
  resolution: string | null;
}

export interface PublisherReputation {
  thanksCount: number;
  completedCount: number;
  badges: string[];
}

export interface AiDraft {
  kind: TaskKind;
  category: string;
  title: string;
  description: string;
  locationFrom: string;
  locationTo: string;
  fromLat?: number | null;
  fromLng?: number | null;
  toLat?: number | null;
  toLng?: number | null;
  startAt: string | null;
  endAt: string | null;
  capacity: number;
  minParticipants: number;
  joinDeadline: string | null;
  missingFields: string[];
  reply: string;
  source: "llm" | "local";
  riskHints: string[];
}
