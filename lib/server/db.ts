import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { seedIfEmpty } from "./seed";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
  student_no TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student','operator')),
  contact TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL,
  college TEXT NOT NULL DEFAULT '', major TEXT NOT NULL DEFAULT '',
  grade TEXT NOT NULL DEFAULT '', campus TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS user_avatars (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  mime TEXT NOT NULL CHECK (mime IN ('image/png','image/jpeg','image/webp')),
  size INTEGER NOT NULL, data BLOB NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS password_resets (
  token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL, used_at TEXT, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('errand','together')),
  category TEXT NOT NULL DEFAULT '其他',
  title TEXT NOT NULL, description TEXT NOT NULL,
  location_from TEXT NOT NULL, location_to TEXT NOT NULL,
  from_lat REAL, from_lng REAL, to_lat REAL, to_lng REAL,
  start_at TEXT NOT NULL, end_at TEXT,
  capacity INTEGER NOT NULL CHECK (capacity BETWEEN 1 AND 6),
  min_participants INTEGER NOT NULL DEFAULT 1,
  join_deadline TEXT,
  filled_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending_review',
  publisher_id TEXT NOT NULL REFERENCES users(id),
  reject_reason TEXT, cancel_reason TEXT,
  risk_flags TEXT NOT NULL DEFAULT '[]', risk_level TEXT NOT NULL DEFAULT 'low',
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS participants (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id),
  role TEXT NOT NULL CHECK (role IN ('helper','companion')),
  state TEXT NOT NULL DEFAULT 'active' CHECK (state IN ('active','withdrawn','completed')),
  created_at TEXT NOT NULL, ended_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_active_participant
  ON participants(task_id, user_id) WHERE state = 'active';
CREATE INDEX IF NOT EXISTS ix_participant_user ON participants(user_id);
CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  sender_id TEXT NOT NULL REFERENCES users(id), body TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_message_task ON messages(task_id, created_at);
CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, task_id TEXT,
  link TEXT,
  read_at TEXT, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_notification_user ON notifications(user_id, created_at);
CREATE TABLE IF NOT EXISTS moderation_cases (
  id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  reviewer_id TEXT REFERENCES users(id), reason TEXT,
  created_at TEXT NOT NULL, decided_at TEXT
);
CREATE TABLE IF NOT EXISTS ai_reviews (
  id TEXT PRIMARY KEY, task_id TEXT, user_id TEXT NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL, provider TEXT NOT NULL, model TEXT NOT NULL,
  input_text TEXT NOT NULL, output_json TEXT, accepted_fields TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL CHECK (status IN ('success','failed')), error_message TEXT,
  conversation_id TEXT, turn_index INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, actor_id TEXT REFERENCES users(id),
  action TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS message_reads (
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_read_message_id TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (task_id, user_id)
);
CREATE TABLE IF NOT EXISTS task_thanks (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  from_user_id TEXT NOT NULL REFERENCES users(id),
  to_user_id TEXT NOT NULL REFERENCES users(id),
  tags TEXT NOT NULL DEFAULT '[]',
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  UNIQUE (task_id, from_user_id, to_user_id)
);
CREATE INDEX IF NOT EXISTS ix_thanks_to ON task_thanks(to_user_id, created_at);
CREATE TABLE IF NOT EXISTS task_reports (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  reporter_id TEXT NOT NULL REFERENCES users(id),
  category TEXT NOT NULL,
  reason TEXT NOT NULL,
  scope TEXT NOT NULL DEFAULT 'public',
  evidence_message_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','resolved','dismissed')),
  resolved_by TEXT REFERENCES users(id),
  resolution TEXT,
  created_at TEXT NOT NULL,
  resolved_at TEXT
);
CREATE INDEX IF NOT EXISTS ix_reports_status ON task_reports(status, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS ux_report_pending
  ON task_reports(task_id, reporter_id) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS ix_task_status ON tasks(status, start_at);
CREATE INDEX IF NOT EXISTS ix_case_task ON moderation_cases(task_id, created_at);
`;

function ensureColumn(db: DatabaseSync, table: string, column: string, definition: string) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!columns.some((item) => item.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

function migrate(db: DatabaseSync) {
  ensureColumn(db, "tasks", "category", "TEXT NOT NULL DEFAULT '其他'");
  ensureColumn(db, "tasks", "from_lat", "REAL");
  ensureColumn(db, "tasks", "from_lng", "REAL");
  ensureColumn(db, "tasks", "to_lat", "REAL");
  ensureColumn(db, "tasks", "to_lng", "REAL");
  ensureColumn(db, "tasks", "min_participants", "INTEGER NOT NULL DEFAULT 1");
  ensureColumn(db, "tasks", "join_deadline", "TEXT");
  ensureColumn(db, "notifications", "link", "TEXT");
  ensureColumn(db, "users", "college", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "users", "major", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "users", "grade", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "users", "campus", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "users", "bio", "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, "task_reports", "scope", "TEXT NOT NULL DEFAULT 'public'");
  ensureColumn(db, "task_reports", "evidence_message_id", "TEXT");
  ensureColumn(db, "ai_reviews", "conversation_id", "TEXT");
  ensureColumn(db, "ai_reviews", "turn_index", "INTEGER NOT NULL DEFAULT 1");
  db.exec("CREATE INDEX IF NOT EXISTS ix_ai_review_conversation ON ai_reviews(conversation_id, user_id, turn_index);");
  db.exec("CREATE INDEX IF NOT EXISTS ix_message_read_user ON message_reads(user_id, task_id);");
  // v2 把原来的主题标签收敛为 8 个统一分类；旧库平滑迁移，不丢失任务。
  const legacyCategories: Array<[string, string]> = [
    ["取送物品", "跑腿"],
    ["跑腿代办", "跑腿"],
    ["运动结伴", "运动"],
    ["学习互助", "学习"],
    ["约饭社交", "生活"],
    ["借还物品", "生活"],
  ];
  for (const [from, to] of legacyCategories) {
    db.prepare("UPDATE tasks SET category = ? WHERE category = ?").run(to, from);
  }
  db.prepare("UPDATE tasks SET category = '其他' WHERE category NOT IN ('学习','生活','跑腿','运动','出行','摄影','技术','其他')").run();
}

declare global {
  var __jushouDb: DatabaseSync | undefined;
}

export function getDb(): DatabaseSync {
  if (!globalThis.__jushouDb) {
    const dir = process.env.DATA_DIR || path.join(process.cwd(), "data");
    mkdirSync(dir, { recursive: true });
    const db = new DatabaseSync(path.join(dir, "jushou.db"));
    db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
    db.exec(SCHEMA);
    migrate(db);
    globalThis.__jushouDb = db;
    if (process.env.AUTO_SEED !== "0") seedIfEmpty(db);
  }
  return globalThis.__jushouDb;
}

export function closeDb(): void {
  if (globalThis.__jushouDb) {
    globalThis.__jushouDb.close();
    globalThis.__jushouDb = undefined;
  }
}

export function withTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function nowIso(): string {
  return new Date().toISOString();
}
