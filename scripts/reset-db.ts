import { existsSync, rmSync } from "node:fs";
import path from "node:path";
import { closeDb, getDb } from "../lib/server/db";

const dir = process.env.DATA_DIR || path.join(process.cwd(), "data");
const dbPath = path.join(dir, "jushou.db");
for (const suffix of ["", "-wal", "-shm"]) {
  const target = `${dbPath}${suffix}`;
  if (existsSync(target)) rmSync(target);
}

process.env.AUTO_SEED = "1";
const db = getDb();
const tasks = (db.prepare("SELECT COUNT(*) AS c FROM tasks").get() as { c: number }).c;
const users = (db.prepare("SELECT COUNT(*) AS c FROM users").get() as { c: number }).c;
const pending = (db.prepare("SELECT COUNT(*) AS c FROM tasks WHERE status='pending_review'").get() as { c: number }).c;
console.log(`演示库已重置：${dbPath}`);
console.log(`用户 ${users} 个，任务 ${tasks} 件，待审核 ${pending} 件。`);
console.log("演示学生：2023010101 / 2023010102 / 2023010103；运营：T00001；密码见 README。");
closeDb();
