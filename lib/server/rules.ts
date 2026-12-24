import type { RiskFlag, Severity } from "@/lib/shared/types";

interface Rule {
  category: string;
  label: string;
  severity: Severity;
  reason: string;
  pattern: RegExp;
}

export const RISK_RULES: Rule[] = [
  {
    category: "金钱交易",
    label: "涉及转账/报酬/垫付",
    severity: "high",
    reason: "平台只做无偿校园互助，不支持转账、报酬、押金、垫付等金钱约定。",
    pattern: /(转账|转钱|转账|报酬|酬金|红包|押金|垫付|先付|有偿|付费|现金|微信支付|支付宝|收款码|打钱|好处费|请客|给钱|付钱|报销|辛苦费|茶水费|跑腿费|劳务费|小费|代付|代买|代购|返现|佣金|提现)/,
  },
  {
    category: "违规内容",
    label: "学术不端/违规代办",
    severity: "high",
    reason: "代写、代考、代课、刷单、烟草、药品等不属于可发布的互助范围。",
    pattern: /(代写|代考|替考|代课|替课|刷单|刷课|代注册|论文代|代做|代刷|枪手|烟酒|香烟|处方药|管制药品|危险品|刀具|办证|伪造|刻章|开盒|人肉)/,
  },
  {
    category: "人身安全",
    label: "高风险或越界请求",
    severity: "high",
    reason: "涉及人身安全、医疗、借贷或隐私物品的请求需要人工重点核实。",
    pattern: /(借款|贷款|网贷|身份证|银行卡|密码|验证码|处方|打针|爬墙|翻窗|酒驾|打架|替身|独自见面|私密照|裸照|定位追踪)/,
  },
  {
    category: "联系方式",
    label: "正文疑似公开联系方式",
    severity: "medium",
    reason: "公开页面不应展示手机号、微信等隐私联系方式，配对后可在任务内沟通。",
    pattern: /((?<!\d)(?:\+?86)?1[3-9]\d{9}(?!\d)|加我微信|加微信|加v|加薇|vx|v信|薇信|微信号|qq号|扫码加|扫我|私聊加|手机号|电话号|wechat|weixin)/i,
  },
  {
    category: "模糊信息",
    label: "信息可能不完整",
    severity: "low",
    reason: "请人工检查时间、地点或任务内容是否足够清楚，便于同学安全判断。",
    pattern: /(随便|都行|不知道|看情况|越快越好|到时候再说)/,
  },
];

const TRADITIONAL_HINTS: Array<[RegExp, string]> = [
  [/轉賬|轉帳|转帐/g, "转账"],
  [/轉錢/g, "转钱"],
  [/報酬|報筹/g, "报酬"],
  [/紅包/g, "红包"],
  [/押金|押金/g, "押金"],
  [/墊付|垫付/g, "垫付"],
  [/有償/g, "有偿"],
  [/付費/g, "付费"],
  [/現金/g, "现金"],
  [/支付寶/g, "支付宝"],
  [/收款碼/g, "收款码"],
  [/代寫/g, "代写"],
  [/代考|代考/g, "代考"],
  [/替考/g, "替考"],
  [/代課/g, "代课"],
  [/兼職/g, "兼职"],
  [/刷單/g, "刷单"],
  [/身份證/g, "身份证"],
  [/銀行卡/g, "银行卡"],
  [/密碼/g, "密码"],
  [/驗證碼/g, "验证码"],
  [/微信/g, "微信"],
  [/QQ號/gi, "qq号"],
];

/**
 * 用于规则扫描的归一化文本：全角转半角、去除零宽字符/空白/常见分隔符，
 * 同时替换少量繁体/异体写法。只用于发现绕过模式，不会把归一化内容写回任务。
 */
export function normalizeForScan(text: string): string {
  let value = text.normalize("NFKC").toLowerCase();
  for (const [pattern, replacement] of TRADITIONAL_HINTS) value = value.replace(pattern, replacement);
  return value
    .replace(/[\u200b-\u200f\u2060\ufeff]/g, "")
    .replace(/[\s\u3000]+/g, "")
    .replace(/[·•_\-—–*~\/\\|,，.。!！?？:：;；'"‘’“”`·()（）\[\]【】{}<>《》]/g, "");
}

export function scanRules(text: string): RiskFlag[] {
  const flags: RiskFlag[] = [];
  const compact = normalizeForScan(text);
  for (const rule of RISK_RULES) {
    // 先在原文中匹配以保留准确引用；未命中再检查去除空白/标点并统一全半角后的版本。
    const match = rule.pattern.exec(text) ?? rule.pattern.exec(compact);
    if (match) {
      flags.push({
        category: rule.category,
        quote: match[0].slice(0, 60),
        reason: rule.reason,
        severity: rule.severity,
        source: "rule",
      });
    }
  }
  return flags;
}

export function riskLevelOf(flags: Pick<RiskFlag, "severity">[]): Severity {
  if (flags.some((f) => f.severity === "high")) return "high";
  if (flags.some((f) => f.severity === "medium")) return "medium";
  return "low";
}

export function parseRiskFlags(raw: string | null | undefined): RiskFlag[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RiskFlag[]) : [];
  } catch {
    return [];
  }
}
