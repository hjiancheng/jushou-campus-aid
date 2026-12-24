import type { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { hashPassword } from "./password";

export const DEMO_PASSWORD = "Jushou2026!";

interface SeedTask {
  id: string;
  kind: "errand" | "together";
  category: string;
  title: string;
  description: string;
  from: string;
  to: string;
  start: number;
  end?: number;
  capacity: number;
  min?: number;
  deadline?: number;
  status: string;
  publisher: string;
  created: number;
  reject?: string;
  flags?: string[];
  level?: "low" | "medium" | "high";
  joined?: { user: string; role: "helper" | "companion"; state: string }[];
}

export function seedIfEmpty(db: DatabaseSync): void {
  const count = db.prepare("SELECT COUNT(*) AS c FROM users").get() as { c: number };
  if (count.c > 0) return;
  const now = Date.now();
  const iso = (hours: number) => new Date(now + hours * 3600_000).toISOString();
  const ago = (hours: number) => iso(-hours);

  const insertUser = db.prepare(
    "INSERT INTO users(id,name,email,student_no,password_hash,role,contact,created_at,college,major,grade,campus,bio) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
  );
  const users = [
    ["u-lin", "林小满", "lin@campus.demo", "2023010101", "student", "@linxiaoman_demo", "计算机科学与技术学院", "软件工程", "2023 级", "东校区", "喜欢把顺手的小事认真做好，也愿意帮同学搬书、取快递。"],
    ["u-chen", "陈知远", "chen@campus.demo", "2023010102", "student", "@chenzhiyuan_demo", "机械科学与工程学院", "机械设计制造及其自动化", "2022 级", "东校区", "常驻东区，顺路的时候会帮大家带份饭、取个件。"],
    ["u-zhou", "周清和", "zhou@campus.demo", "2023010103", "student", "@zhouqinghe_demo", "管理学院", "信息管理与信息系统", "2023 级", "东校区", "爱运动、爱拍照，也在慢慢熟悉校园里的每一条路。"],
    ["u-ops", "苏老师", "ops@campus.demo", "T00001", "operator", "运营工作台", "校园互助运营中心", "审核与安全", "运营团队", "东校区", "认真核对每一条求助，守住公开前的最后一道门。"],
  ];
  for (const [id, name, email, no, role, contact, college, major, grade, campus, bio] of users) {
    insertUser.run(id, name, email, no, hashPassword(DEMO_PASSWORD), role, contact, ago(240), college, major, grade, campus, bio);
  }

  const tasks: SeedTask[] = [
    {
      id: "t-seed-01", kind: "errand", category: "跑腿", title: "帮忙把落下的蓝色水杯从一教带到图书馆前台",
      description: "今天上午在三教 204 上课，把蓝色保温杯落在靠窗第二排了。如果你正好路过一教，麻烦帮我取一下并带到图书馆一层服务台，我会自己过去拿。",
      from: "第一教学楼 204", to: "图书馆一层服务台",
      start: 4, capacity: 1, status: "open", publisher: "u-chen", created: -1.5,
    },
    {
      id: "t-seed-02", kind: "errand", category: "跑腿", title: "帮我取一下东门的快递",
      description: "快递在东门菜鸟驿站 3 号架，是一个不大的纸箱，不重。取件码确认后我会在任务沟通里发给你，麻烦送到东区 2 号宿舍楼下。",
      from: "东门菜鸟驿站", to: "东区 2 号宿舍楼",
      start: 24, capacity: 1, status: "accepted", publisher: "u-lin", created: -5,
      joined: [{ user: "u-chen", role: "helper", state: "active" }],
    },
    {
      id: "t-seed-03", kind: "errand", category: "跑腿", title: "帮忙打印一份课程讲义并送到图书馆",
      description: "一份 24 页的课程讲义，双面黑白即可。打印店在三食堂旁边，费用凭小票实报实销，不需要任何额外报酬。送到图书馆门口就好。",
      from: "三食堂旁打印店", to: "图书馆正门",
      start: -2, capacity: 1, status: "awaiting_confirmation", publisher: "u-lin", created: -26,
      joined: [{ user: "u-zhou", role: "helper", state: "active" }],
    },
    {
      id: "t-seed-04", kind: "together", category: "运动", title: "周五傍晚操场慢跑 3 公里",
      description: "最近想恢复运动，一个人跑容易偷懒。计划绕操场慢跑 3 公里，配速不限，跑完可以一起拉伸。不追求速度，欢迎同样想活动一下的同学。",
      from: "东操场入口", to: "东操场",
      start: 30, end: 32, capacity: 4, min: 2, deadline: 24, status: "open", publisher: "u-zhou", created: -8,
      joined: [{ user: "u-chen", role: "companion", state: "active" }],
    },
    {
      id: "t-seed-05", kind: "together", category: "学习", title: "周六上午去市图书馆自习",
      description: "约几个人一起去市图书馆三楼自习区，互相督促，各自安静学习。九点在图书馆南门集合，中午可以在附近简单吃个饭，下午自行安排。",
      from: "市图书馆南门", to: "市图书馆三楼",
      start: 48, end: 54, capacity: 3, min: 2, deadline: 36, status: "full", publisher: "u-chen", created: -12,
      joined: [{ user: "u-lin", role: "companion", state: "active" }, { user: "u-zhou", role: "companion", state: "active" }],
    },
    {
      id: "t-seed-06", kind: "together", category: "生活", title: "傍晚一起去食堂吃顿饭",
      description: "今天傍晚五点半想去一食堂试试新窗口，想找一位同学一起吃饭聊聊天，刚来学校不久还不太认识大家。各自刷卡，按时到就行。",
      from: "第一食堂一楼", to: "第一食堂一楼",
      start: 3, end: 4.5, capacity: 2, min: 2, deadline: 1.5, status: "open", publisher: "u-lin", created: -0.6,
    },
    {
      id: "t-seed-07", kind: "errand", category: "生活", title: "临时借一把折叠伞到南区宿舍楼下",
      description: "晚上要去教学楼取东西，出门才发现伞坏了。想临时借一把折叠伞用一小时，用完马上归还到南区 4 号楼门口。我会爱惜使用。",
      from: "南区 4 号宿舍楼", to: "第三教学楼",
      start: 6, capacity: 1, status: "open", publisher: "u-zhou", created: -2,
    },
    {
      id: "t-seed-08", kind: "errand", category: "跑腿", title: "帮忙代购两杯奶茶，先垫付后转账",
      description: "下午去校外买两杯奶茶，先帮我垫付 30 元，到了马上给你转账，可以加我微信 abc12345 联系。",
      from: "校门外奶茶店", to: "东区 1 号宿舍楼",
      start: 5, capacity: 1, status: "pending_review", publisher: "u-chen", created: -0.4,
      flags: ["金钱交易", "联系方式"], level: "high",
    },
    {
      id: "t-seed-09", kind: "errand", category: "跑腿", title: "帮忙从菜鸟驿站取个小包裹到 3 号宿舍楼",
      description: "是一个小纸箱，从北门菜鸟驿站取一下送到 3 号宿舍楼下就可以，取件码会通过任务沟通发给你。",
      from: "北门菜鸟驿站", to: "3 号宿舍楼",
      start: -24, capacity: 1, status: "completed", publisher: "u-chen", created: -30,
      joined: [{ user: "u-lin", role: "helper", state: "completed" }],
    },
    {
      id: "t-seed-10", kind: "errand", category: "学习", title: "有偿找人代写课程论文",
      description: "课程论文 3000 字，有酬谢，能写的加我微信。",
      from: "线上", to: "线上",
      start: 30, capacity: 1, status: "rejected", publisher: "u-zhou", created: -7,
      reject: "涉及有偿代写，属于学术不端，平台不支持。", flags: ["金钱交易", "违规内容", "联系方式"], level: "high",
    },
    {
      id: "t-seed-11", kind: "together", category: "运动", title: "今晚去操场走一走，吹吹风",
      description: "刚吃完晚饭想绕操场散步几圈，已经有两位同学一起了。不跑步，纯走路聊天，随时可以加入或提前离开。",
      from: "西操场看台", to: "西操场",
      start: -0.4, end: 1.5, capacity: 3, min: 2, deadline: -1, status: "full", publisher: "u-chen", created: -9,
      joined: [{ user: "u-lin", role: "companion", state: "active" }, { user: "u-zhou", role: "companion", state: "active" }],
    },
    {
      id: "t-seed-12", kind: "errand", category: "学习", title: "明天上午帮忙从图书馆借一本书",
      description: "想借一本《设计心理学》，馆藏显示在三楼社科区。已经查过在架，麻烦帮我借到前台附近，我下课后过去拿并当面登记。",
      from: "图书馆三楼社科区", to: "图书馆一层大厅",
      start: 26, capacity: 1, status: "open", publisher: "u-lin", created: -0.2,
    },
    {
      id: "t-seed-13", kind: "errand", category: "跑腿", title: "帮跑腿送一份签好字的社团表格到活动中心",
      description: "一份已经装进文件袋的社团注册表，需要从学生活动室送到校团委活动中心 102 办公室，交给值班同学签收即可。",
      from: "学生活动室 201", to: "校团委活动中心 102",
      start: 20, capacity: 1, status: "open", publisher: "u-zhou", created: -1,
    },
  ];

  const insertTask = db.prepare(
    `INSERT INTO tasks(id,kind,category,title,description,location_from,location_to,from_lat,from_lng,to_lat,to_lng,
       start_at,end_at,capacity,min_participants,join_deadline,filled_count,status,publisher_id,reject_reason,
       risk_flags,risk_level,created_at,updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  );
  const insertParticipant = db.prepare(
    "INSERT INTO participants(id,task_id,user_id,role,state,created_at,ended_at) VALUES (?,?,?,?,?,?,?)",
  );
  const insertCase = db.prepare(
    "INSERT INTO moderation_cases(id,task_id,status,reviewer_id,reason,created_at,decided_at) VALUES (?,?,?,?,?,?,?)",
  );
  const insertAudit = db.prepare(
    "INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,detail,created_at) VALUES (?,?,?,?,?,?)",
  );

  for (const t of tasks) {
    const filled = t.joined?.filter((p) => p.state === "active" || p.state === "completed").length ?? 0;
    const flags = (t.flags ?? []).map((category) => ({
      category, quote: category, reason: "演示数据：命中风险规则，仅供敏感内容复核参考", severity: t.level ?? "medium", source: "rule",
    }));
    insertTask.run(
      t.id, t.kind, t.category, t.title, t.description, t.from, t.to,
      null, null, null, null,
      iso(t.start), t.end ? iso(t.end) : null, t.capacity, t.min ?? 1,
      t.deadline !== undefined ? iso(t.deadline) : null, filled, t.status, t.publisher, t.reject ?? null,
      JSON.stringify(flags), t.level ?? "low", iso(t.created), iso(t.created + 0.05),
    );
    for (const p of t.joined ?? []) {
      insertParticipant.run(randomUUID(), t.id, p.user, p.role, p.state, iso(t.created + 0.2), p.state === "completed" ? iso(t.start + 1) : null);
    }
    if (t.status === "pending_review") {
      insertCase.run(randomUUID(), t.id, "pending", null, null, iso(t.created), null);
      insertAudit.run(t.publisher, "task.submitted", "task", t.id, JSON.stringify({ title: t.title, seed: true, held: true }), iso(t.created));
    } else if (t.status === "rejected") {
      insertCase.run(randomUUID(), t.id, "rejected", "u-ops", t.reject ?? "不符合发布规范", iso(t.created), iso(t.created + 1));
      insertAudit.run(t.publisher, "task.submitted", "task", t.id, JSON.stringify({ title: t.title, seed: true, held: true }), iso(t.created));
      insertAudit.run("u-ops", "moderation.rejected", "task", t.id, JSON.stringify({ title: t.title, reason: t.reject, seed: true }), iso(t.created + 1));
    } else {
      insertAudit.run(t.publisher, "task.published", "task", t.id, JSON.stringify({ title: t.title, seed: true, direct: true }), iso(t.created));
    }
  }

  const eventAudit = db.prepare("INSERT INTO audit_logs(actor_id,action,entity_type,entity_id,detail,created_at) VALUES (?,?,?,?,?,?)");
  eventAudit.run("u-chen", "task.accepted", "task", "t-seed-02", JSON.stringify({ seed: true }), iso(-4.2));
  eventAudit.run("u-zhou", "task.submitted_completion", "task", "t-seed-03", JSON.stringify({ seed: true }), iso(-0.5));
  eventAudit.run("u-chen", "task.joined", "task", "t-seed-04", JSON.stringify({ seed: true }), iso(-5));
  eventAudit.run("u-lin", "task.joined", "task", "t-seed-05", JSON.stringify({ seed: true }), iso(-10));
  eventAudit.run("u-zhou", "task.joined", "task", "t-seed-05", JSON.stringify({ seed: true }), iso(-9));
  eventAudit.run("u-lin", "task.joined", "task", "t-seed-11", JSON.stringify({ seed: true }), iso(-8));
  eventAudit.run("u-zhou", "task.joined", "task", "t-seed-11", JSON.stringify({ seed: true }), iso(-7));
  eventAudit.run("u-lin", "task.completed", "task", "t-seed-09", JSON.stringify({ seed: true }), iso(-20));
  eventAudit.run("u-ops", "report.submitted", "task", "t-seed-08", JSON.stringify({ category: "涉及交易或违规", seed: true }), iso(-0.3));

  const insertMessage = db.prepare("INSERT INTO messages(id,task_id,sender_id,body,created_at) VALUES (?,?,?,?,?)");
  const messages: [string, string, string, string, number][] = [
    ["m-seed-01", "t-seed-02", "u-lin", "你好，快递在东门菜鸟驿站 3 号架，取件码我稍后发你，谢谢！", -3],
    ["m-seed-02", "t-seed-02", "u-chen", "收到，我大概下午 4 点过去，取到后在这里回你。", -2.7],
    ["m-seed-03", "t-seed-04", "u-zhou", "操场见，配速随意，跑不动可以走。", -2],
    ["m-seed-04", "t-seed-04", "u-chen", "好，我带个水杯。", -1.5],
    ["m-seed-05", "t-seed-11", "u-chen", "我们已经到看台了，穿深色外套。", -0.2],
    ["m-seed-06", "t-seed-03", "u-zhou", "讲义已经打印好放到图书馆门口了，有空确认一下。", -0.5],
  ];
  for (const [id, taskId, sender, body, h] of messages) insertMessage.run(id, taskId, sender, body, iso(h));

  const insertRead = db.prepare("INSERT INTO message_reads(task_id,user_id,last_read_message_id,updated_at) VALUES (?,?,?,?)");
  // 林小满尚未读陈知远的回复；陈知远已读全部。周清和已读陈知远的跑步回复；林、周尚未读任务通知里的新消息。
  insertRead.run("t-seed-02", "u-chen", "m-seed-02", iso(-2.6));
  insertRead.run("t-seed-04", "u-zhou", "m-seed-04", iso(-1.4));
  insertRead.run("t-seed-03", "u-zhou", "m-seed-06", iso(-0.4));
  insertRead.run("t-seed-11", "u-chen", "m-seed-05", iso(-0.15));

  const insertThanks = db.prepare(
    "INSERT INTO task_thanks(id,task_id,from_user_id,to_user_id,tags,note,created_at) VALUES (?,?,?,?,?,?,?)",
  );
  insertThanks.run("thanks-seed-01", "t-seed-09", "u-lin", "u-chen", JSON.stringify(["准时", "好沟通"]), "取件很顺利，沟通也很及时。", iso(-19));
  insertThanks.run("thanks-seed-02", "t-seed-09", "u-chen", "u-lin", JSON.stringify(["靠谱", "很热心"]), "特意帮我确认了包裹完好，非常感谢。", iso(-18.5));

  const insertReport = db.prepare(
    "INSERT INTO task_reports(id,task_id,reporter_id,category,reason,status,created_at) VALUES (?,?,?,?,?,?,?)",
  );
  insertReport.run("report-seed-01", "t-seed-08", "u-lin", "涉及交易或违规", "描述里要求先垫付再转账，并留了站外联系方式，疑似诱导交易。", "pending", iso(-0.3));

  const insertNotification = db.prepare(
    "INSERT INTO notifications(id,user_id,type,title,body,task_id,link,read_at,created_at) VALUES (?,?,?,?,?,?,?,?,?)",
  );
  const notices: [string, string, string, string, string | null, string | null, string | null, number][] = [
    ["u-lin", "confirm", "有一件互助等你确认完成", "周清和 已提交“帮忙打印一份课程讲义并送到图书馆”，确认后本次互助正式完成。", "t-seed-03", "/tasks/t-seed-03", null, -0.5],
    ["u-lin", "joined", "陈知远 接下了你的求助", "“帮我取一下东门的快递”已配对成功，现在可以在任务内沟通。", "t-seed-02", "/messages/t-seed-02", null, -4],
    ["u-chen", "joined", "有新同学加入你的结伴", "林小满、周清和 已加入“周六上午去市图书馆自习”。", "t-seed-05", "/tasks/t-seed-05", ago(10), -10],
    ["u-ops", "review", "有 1 件敏感内容等待复核", "命中了金钱交易、联系方式等规则线索，请查看原文后作出决定；另有 1 条新的用户举报。", "t-seed-08", "/ops/reviews/t-seed-08", null, -0.4],
    ["u-chen", "confirm", "互助已完成", "林小满 已确认“帮忙从菜鸟驿站取个小包裹到 3 号宿舍楼”完成，并送上了感谢。", "t-seed-09", "/tasks/t-seed-09", ago(20), -22],
  ];
  for (const [user, type, title, body, taskId, link, read, h] of notices) {
    insertNotification.run(randomUUID(), user, type, title, body, taskId, link, read, iso(h));
  }
}
