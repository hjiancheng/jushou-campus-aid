"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  CircleDollarSign,
  Compass,
  HandHeart,
  HeartHandshake,
  Lightbulb,
  LockKeyhole,
  MapPin,
  MessageCircle,
  ShieldCheck,
  Sparkles,
  UsersRound,
} from "lucide-react";
import { Logo } from "./Logo";

const navLinks = [
  { href: "#why", label: "为什么做" },
  { href: "#how", label: "怎么用" },
  { href: "#showcase", label: "产品界面" },
  { href: "#trust", label: "安全与边界" },
];

const heroFacts = [
  { value: "08", label: "种生活分类", note: "从学习、跑腿到摄影，总有一类顺路" },
  { value: "4", label: "步完成一次互助", note: "说出来 · 被看见 · 聊清楚 · 好好收尾" },
  { value: "¥0", label: "平台资金往来", note: "不抽成、不垫付，也不设悬赏" },
  { value: "1:1", label: "独立任务会话", note: "只让该看见的人，看见彼此的沟通" },
];

const painPoints = [
  {
    icon: MessageCircle,
    number: "01",
    title: "一句求助，很快沉进消息里",
    copy: "“求帮带一杯咖啡”“有人去东门吗？”——十分钟后，已经被新消息顶到看不见。",
  },
  {
    icon: UsersRound,
    number: "02",
    title: "从“我来”到“完成”，过程接不上",
    copy: "谁来帮忙、做到哪一步、要不要确认，全靠记忆和聊天记录，少一步就悬在半空。",
  },
  {
    icon: HeartHandshake,
    number: "03",
    title: "好意有了，回应却常常缺席",
    copy: "帮完忙就结束，认真回应的人没有机会被记住；下一次开口，又得重新鼓起勇气。",
  },
];

const steps = [
  {
    icon: Lightbulb,
    number: "01",
    title: "说出来",
    copy: "用几句话描述你想请人帮的小事。AI 填表助手可以帮你整理成清楚的摘要、补充项和风险提示；但每一次采纳，都由你亲自点选。",
    tag: "AI 辅助 · 由你决定",
    tone: "bg-brand-soft text-brand",
  },
  {
    icon: Compass,
    number: "02",
    title: "被看见",
    copy: "普通内容通过规则预检后，直接出现在互助大厅。八大生活分类、关键词、地图和时间范围，让顺路的人更容易看到你。",
    tag: "规则预检 · 敏感才转人工",
    tone: "bg-[#fff3da] text-[#99610d]",
  },
  {
    icon: MessageCircle,
    number: "03",
    title: "聊清楚",
    copy: "有人举手后，任务进入独立沟通。每条未读都有数字、有预览，点一下就能回到那段对话，不会和别的消息混在一起。",
    tag: "独立会话 · 未读直达",
    tone: "bg-good-soft text-good",
  },
  {
    icon: CheckCircle2,
    number: "04",
    title: "好好收尾",
    copy: "帮手提交完成、发布者确认；结伴由发起人结束。完成后还能留下一句感谢，“靠谱”“很热心”会成为下次被信任的理由。",
    tag: "彼此确认 · 感谢留痕",
    tone: "bg-[#e8edf6] text-[#263b5d]",
  },
];

const showcase = [
  {
    id: "hall",
    label: "互助大厅",
    kicker: "FIND A HAND · 01",
    title: "需要搭把手的事，\n就在身边发生。",
    description:
      "八大生活分类、关键词搜索、时间范围与地图视图——顺路的人不必翻完群聊，也能一眼遇到正在等待回应的小事。",
    features: ["8 类生活场景，分类筛选不费力", "地图模式与起终点定位，顺路更直观", "智能推荐 / 最新发布 / 最近开始，随时切换"],
    note: "大厅只展示已经公开、尚未开始且仍可加入的求助。",
    image: "/landing/showcase-hall.webp",
    path: "/hall",
    alt: "举手互助大厅界面：蓝白主色、今日问候、分类筛选与正在发生的互助卡片",
  },
  {
    id: "publish",
    label: "发布与 AI",
    kicker: "SAY IT YOUR WAY · 02",
    title: "不知道怎么写？\n先说出来就行。",
    description:
      "AI 填表助手会把口语整理成摘要、补充项和风险提示。每一条建议都要你点选才会写进表单，也完全可以关掉它，自己慢慢写。",
    features: ["对话式整理，不用一次写完整篇说明", "逐字段采纳，不覆盖你已经写好的内容", "未配置或调用失败时明确说明，不阻塞手动发布"],
    note: "AI 只提供草稿建议，不写库、不改状态；提交后仍由规则预检与人工复核把关。",
    image: "/landing/showcase-publish.webp",
    path: "/tasks/new",
    alt: "举手发布互助页面：左右两栏布局，左侧为表单，右侧为 AI 填表助手与例子",
  },
  {
    id: "messages",
    label: "消息中心",
    kicker: "STAY IN TOUCH · 03",
    title: "未读不是红点，\n是等你回应的人。",
    description:
      "每个任务都有独立会话。未读消息标在会话上，也同步到顶部入口；点一下，就回到那段对话里，不用在群聊里找上下文。",
    features: ["未读总数 + 会话未读，一眼知道该回谁", "点击会话直接进入，自动定位未读分隔线", "只对当前任务发布者与参与者开放，沟通不串线"],
    note: "配对后的联系方式、任务进度和对话都收在同一处，沟通有上下文。",
    image: "/landing/showcase-messages.webp",
    path: "/messages",
    alt: "举手消息中心界面：会话卡片上带未读标记、最后一条消息预览和进入会话按钮",
  },
  {
    id: "ops",
    label: "举报与治理",
    kicker: "SAFE BY DESIGN · 04",
    title: "让善意被保护，\n而不是被消耗。",
    description:
      "规则提醒风险，运营核对原文，处理结果可追溯。审核、举报与下架都在同一套权限和留痕里，出现问题时有据可查。",
    features: ["运营总览：待审核、举报与高风险线索集中看", "审核通过、驳回原因与举报处置都留痕", "被处置的内容下架，相关同学看不到继续操作入口"],
    note: "关键操作进入审计日志；处理决定由真实的人确认，AI 不参与裁决。",
    image: "/landing/showcase-ops.webp",
    path: "/ops",
    alt: "举手运营总览界面：待审核任务、高风险待审、待处理举报与今日已审核统计卡片",
  },
];

const principles = [
  {
    icon: CircleDollarSign,
    index: "01",
    title: "只撮合，不碰钱",
    copy: "没有支付、担保、押金、悬赏和抽成。我们只负责把一件小事，与一个愿意顺手的人连在一起。",
  },
  {
    icon: ShieldCheck,
    index: "02",
    title: "先预检，再复核",
    copy: "普通内容通过规则预检后公开；命中敏感规则，才会进入人工复核队列，由运营看过原文再决定。",
  },
  {
    icon: Sparkles,
    index: "03",
    title: "AI 辅助，不替人决定",
    copy: "AI 填表助手只做整理，不写库、不发帖；公开、完成与举报处置，都由真人核对并确认。",
  },
  {
    icon: HandHeart,
    index: "04",
    title: "有回应，也有回看",
    copy: "感谢口碑为认真回应留下记录；审核、举报、下架等关键操作写入日志，事后可查。",
  },
];

function HeroCollage() {
  return (
    <div
      className="relative mx-auto h-[470px] w-full max-w-[520px] sm:h-[520px]"
      role="img"
      aria-label="举手互助卡片示意：一条取水杯的求助被顺路同学举手回应，并确认完成"
    >
      <div aria-hidden="true" className="absolute inset-0">
        <div className="absolute left-[10%] top-[11%] h-[360px] w-[360px] rounded-full bg-[#e7edfa]" />
        <div className="absolute right-[5%] top-[1%] h-[118px] w-[118px] rounded-full bg-[#f0b744] shadow-[0_24px_40px_-25px_rgba(154,97,12,0.5)]" />
        <div className="absolute right-0 top-[24px] h-[360px] w-[360px] rounded-full border border-dashed border-brand/20" />
        <div className="absolute inset-x-10 bottom-[-18px] h-[150px] rounded-[100%] bg-[#142033]/10 blur-2xl" />
        <HandHeart size={245} strokeWidth={0.9} className="absolute -left-4 bottom-4 rotate-[-14deg] text-brand/[0.08]" />
        <span className="absolute left-[17%] top-[15%] h-2.5 w-2.5 rounded-full bg-[#f0b744]" />
        <span className="absolute right-[13%] top-[43%] h-2 w-2 rounded-full bg-brand/30" />
        <span className="absolute left-[4%] top-[53%] h-3 w-3 rounded-full bg-[#e6a532]/80" />
      </div>

      <div
        aria-hidden="true"
        className="landing-float absolute left-0 top-0 z-20 hidden w-[204px] -rotate-[5deg] rounded-2xl border border-white bg-[#fffaf0] px-4 py-3 shadow-[0_20px_40px_-28px_rgba(13,29,61,0.55)] sm:block"
      >
        <div className="flex items-center gap-2 text-[11px] font-semibold text-[#8a5a0c]">
          <span className="grid h-5 w-5 place-items-center rounded-full bg-[#f2c45d] text-white"><Check size={12} strokeWidth={3} /></span>
          已完成这次互助
        </div>
        <p className="mt-2 text-[12px] text-[#6e5734]">“靠谱”“很热心”，已被看见。</p>
      </div>

      <div
        aria-hidden="true"
        className="landing-float-slow absolute left-0 top-[68px] z-10 w-[86%] max-w-[372px] -rotate-[3deg] rounded-[30px] border border-white/90 bg-white p-5 shadow-[0_36px_75px_-40px_rgba(13,29,61,0.55)] sm:left-2 sm:p-6"
      >
        <div className="flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-3 py-1.5 text-[11px] font-bold text-brand">
            <Compass size={13} /> 举手代办 · 生活
          </span>
          <span className="text-[11px] text-subtle">刚刚</span>
        </div>
        <h3 className="mt-4 font-serif text-[22px] font-bold leading-[1.45] tracking-tight text-ink sm:text-[24px]">
          帮我把落在图书馆的
          <br />
          蓝色水杯带回一教
        </h3>
        <p className="mt-2 text-[12.5px] leading-6 text-muted">
          上午在三教 204 上课，把保温杯忘在窗边第二排了。如果顺路，麻烦帮我取一下。
        </p>
        <div className="mt-4 flex items-center gap-2 rounded-2xl bg-[#f5f8fd] px-3.5 py-3 text-[11.5px] font-medium text-ink">
          <span className="flex min-w-0 items-center gap-1.5">
            <MapPin size={13} className="shrink-0 text-brand" />
            图书馆一层
          </span>
          <span className="text-subtle">→</span>
          <span className="flex min-w-0 items-center gap-1.5">
            <MapPin size={13} className="shrink-0 text-[#df9d29]" />
            一教 204
          </span>
        </div>
        <div className="mt-4 flex items-center justify-between border-t border-line/70 pt-4">
          <div className="flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-brand-soft text-xs font-bold text-brand">林</span>
            <span>
              <span className="block text-xs font-semibold text-ink">林小满</span>
              <span className="block text-[10px] text-subtle">在校同学 · 已实名认证</span>
            </span>
          </div>
          <span className="text-[11px] font-semibold text-brand">查看详情 →</span>
        </div>
      </div>

      <div
        aria-hidden="true"
        className="absolute right-0 top-[40px] z-30 grid h-[88px] w-[88px] rotate-[9deg] place-items-center rounded-full bg-[#efb43d] text-center shadow-[0_22px_34px_-18px_rgba(154,97,12,0.65)] sm:right-1 sm:h-[98px] sm:w-[98px]"
      >
        <div>
          <span className="block font-serif text-[23px] font-black leading-none text-[#142033]">举手</span>
          <span className="mt-1 block text-[11px] font-bold tracking-[0.18em] text-[#5f420e]">+ 1</span>
        </div>
      </div>

      <div
        aria-hidden="true"
        className="landing-float-slow absolute bottom-[26px] right-0 z-20 w-[228px] rounded-[24px] rounded-br-[8px] border border-white/90 bg-white/95 p-4 shadow-[0_26px_55px_-30px_rgba(13,29,61,0.58)] backdrop-blur sm:right-2 sm:w-[250px]"
      >
        <div className="flex items-start gap-2.5">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand text-xs font-bold text-white">陈</span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-ink">陈知远</span>
              <span className="text-[10px] text-subtle">3 秒前</span>
            </div>
            <p className="mt-1 text-[13px] leading-6 text-ink">我顺路，帮你带回去。</p>
            <span className="mt-1.5 inline-flex items-center gap-1 text-[10px] font-semibold text-good">
              <span className="h-1.5 w-1.5 rounded-full bg-good" /> 已举手配对 · 正在沟通
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function LandingPage() {
  const [scrolled, setScrolled] = useState(false);
  const [activeId, setActiveId] = useState(showcase[0].id);
  const active = showcase.find((item) => item.id === activeId) ?? showcase[0];

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 18);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const elements = Array.from(document.querySelectorAll<HTMLElement>("[data-reveal]"));
    root.classList.add("landing-reveal-ready");
    if (!("IntersectionObserver" in window)) {
      elements.forEach((el) => el.classList.add("is-visible"));
      return () => root.classList.remove("landing-reveal-ready");
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -48px 0px" },
    );
    elements.forEach((el) => observer.observe(el));
    return () => {
      observer.disconnect();
      root.classList.remove("landing-reveal-ready");
    };
  }, []);

  return (
    <div id="top" className="landing-page relative min-h-screen overflow-x-clip bg-[#f7f5ef] text-ink">
      <header
        className={`fixed inset-x-0 top-0 z-50 transition-all duration-300 ${
          scrolled
            ? "border-b border-[#17254a]/[0.08] bg-[#f7f5ef]/90 shadow-[0_18px_50px_-42px_rgba(13,29,61,0.55)] backdrop-blur-xl"
            : "bg-transparent"
        }`}
      >
        <div className="mx-auto flex h-[74px] max-w-[1260px] items-center px-5 sm:px-8">
          <Logo href="/" />
          <nav className="ml-10 hidden items-center gap-7 lg:flex" aria-label="首页导航">
            {navLinks.map((item) => (
              <a key={item.href} href={item.href} className="text-[13.5px] font-medium text-muted transition-colors hover:text-brand">
                {item.label}
              </a>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            <Link href="/register" className="hidden min-h-11 items-center px-2 text-[13px] font-semibold text-muted transition hover:text-brand sm:inline-flex">
              创建账号
            </Link>
            <Link
              href="/login"
              className="group inline-flex h-11 items-center gap-2 rounded-full bg-ink px-5 text-[13.5px] font-semibold text-white shadow-[0_16px_30px_-20px_rgba(13,29,61,0.9)] transition-all duration-300 hover:-translate-y-0.5 hover:bg-brand"
            >
              登录
              <ArrowUpRight size={16} className="transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="relative isolate overflow-hidden pt-[74px]">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
            <div className="absolute -left-24 top-24 h-[460px] w-[460px] rounded-full bg-[#e8eefb] opacity-80 blur-3xl" />
            <div className="absolute right-[-12%] top-[80px] h-[620px] w-[620px] rounded-full bg-[#e9eef9]" />
            <div className="landing-dots absolute inset-y-0 right-0 w-[58%] opacity-60 [mask-image:linear-gradient(to_left,black,transparent)]" />
            <div className="absolute left-[46%] top-[22%] hidden h-3 w-3 rounded-full bg-[#eab141] lg:block" />
            <div className="absolute bottom-[15%] left-[5%] hidden h-2 w-2 rounded-full bg-brand/30 lg:block" />
          </div>

          <div className="relative mx-auto grid max-w-[1260px] items-center gap-12 px-5 pb-12 pt-12 sm:px-8 sm:pt-16 lg:grid-cols-[1.08fr_0.92fr] lg:gap-4 lg:pb-16 lg:pt-20">
            <div className="relative z-10">
              <div className="landing-enter inline-flex flex-wrap items-center gap-2 rounded-full border border-[#17254a]/10 bg-white/70 px-4 py-2 text-[11.5px] font-semibold tracking-wide text-ink/75 backdrop-blur">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-good opacity-40" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-good" />
                </span>
                校园无偿互助
                <span className="h-1 w-1 rounded-full bg-ink/20" />
                让顺路的善意被看见
              </div>

              <h1 className="landing-enter landing-enter-1 mt-6 font-serif text-[44px] font-bold leading-[1.14] tracking-[-0.04em] text-ink min-[390px]:text-[48px] sm:text-[64px] lg:text-[76px] xl:text-[84px]">
                举手求助，
                <br />
                <span className="relative inline-block text-brand">
                  也举手帮忙。
                  <svg className="absolute -bottom-0.5 left-1 h-3 w-[95%] text-[#ecb43e] sm:-bottom-2 sm:h-4" viewBox="0 0 420 18" fill="none" preserveAspectRatio="none" aria-hidden="true">
                    <path d="M5 12C86 4 218 3 414 9" stroke="currentColor" strokeWidth="6" strokeLinecap="round" />
                  </svg>
                </span>
              </h1>

              <p className="landing-enter landing-enter-2 mt-7 max-w-[590px] text-[15.5px] leading-[1.95] text-[#4c5668] sm:text-[17px]">
                把需要搭把手的小事放进大厅：帮取一份快递、顺路带杯热饮、借一把伞，或约人一起去自习。
                <span className="font-medium text-ink">顺路的同学举手回应，在站内聊清楚、确认完成</span>，再给彼此一个真诚的感谢。
              </p>

              <div className="landing-enter landing-enter-3 mt-8 flex flex-wrap items-center gap-3 sm:gap-4">
                <Link
                  href="/login"
                  className="group inline-flex h-14 items-center gap-3 rounded-full bg-brand pl-7 pr-2.5 text-[15px] font-semibold text-white shadow-[0_24px_45px_-24px_rgba(27,77,186,0.9)] transition-all duration-300 hover:-translate-y-0.5 hover:bg-brand-dark"
                >
                  登录，开始举手
                  <span className="grid h-9 w-9 place-items-center rounded-full bg-white/15 transition-transform duration-300 group-hover:translate-x-1">
                    <ArrowRight size={18} />
                  </span>
                </Link>
                <a
                  href="#why"
                  className="inline-flex h-14 items-center gap-2 rounded-full border border-[#17254a]/15 bg-white/65 px-6 text-[14.5px] font-semibold text-ink transition-all duration-300 hover:border-brand/30 hover:bg-white"
                >
                  先看看这是怎样的地方
                  <ArrowDown size={16} className="text-brand" />
                </a>
              </div>

              <div className="landing-enter landing-enter-4 mt-8 flex flex-wrap gap-x-6 gap-y-3 text-[12.5px] text-[#657082]">
                <span className="inline-flex items-center gap-1.5"><HeartHandshake size={15} className="text-good" /> 全程无偿</span>
                <span className="inline-flex items-center gap-1.5"><ShieldCheck size={15} className="text-brand" /> 敏感内容人工复核</span>
                <span className="inline-flex items-center gap-1.5"><Sparkles size={15} className="text-[#b47918]" /> AI 只辅助表达</span>
              </div>
            </div>

            <div className="landing-enter landing-enter-2 relative z-10">
              <HeroCollage />
            </div>
          </div>

          <div className="relative mx-auto max-w-[1260px] px-5 pb-14 sm:px-8 lg:pb-20">
            <div className="landing-enter landing-enter-3 grid gap-px overflow-hidden rounded-[28px] border border-[#17254a]/[0.08] bg-[#17254a]/[0.08] shadow-[0_30px_70px_-58px_rgba(13,29,61,0.45)] sm:grid-cols-2 lg:grid-cols-4">
              {heroFacts.map((fact) => (
                <div key={fact.label} className="bg-[#fbfaf7]/95 px-6 py-6 backdrop-blur-sm sm:px-7 sm:py-7">
                  <div className="flex items-baseline gap-2.5">
                    <span className="font-serif text-[36px] font-bold leading-none tracking-tight text-brand">{fact.value}</span>
                    <span className="text-sm font-semibold text-ink">{fact.label}</span>
                  </div>
                  <p className="mt-3 text-[12px] leading-6 text-muted">{fact.note}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Why */}
        <section id="why" className="relative scroll-mt-20 border-y border-[#17254a]/[0.06] bg-[#fffdf9] py-20 sm:py-28 lg:py-32">
          <div className="mx-auto grid max-w-[1260px] gap-12 px-5 sm:px-8 lg:grid-cols-[0.92fr_1.08fr] lg:gap-20">
            <div data-reveal>
              <p className="inline-flex items-center gap-3 text-[11px] font-bold tracking-[0.24em] text-brand">
                <span className="h-px w-7 bg-brand/60" />01 — WHY JUSHOU
              </p>
              <h2 className="mt-5 font-serif text-[38px] font-bold leading-[1.25] tracking-tight text-ink sm:text-[48px] lg:text-[56px]">
                善意从不缺，
                <br />
                缺的是一个
                <span className="relative inline-block text-brand">
                  被看见的地方。
                  <span className="absolute -bottom-1 left-0 h-[5px] w-full -rotate-1 rounded-full bg-[#f2c45d]/60" aria-hidden="true" />
                </span>
              </h2>
              <p className="mt-7 max-w-[460px] text-[15px] leading-8 text-muted">
                群聊很热闹，但一句“谁有空帮个忙”总是沉得太快；帮了忙的人值得被认真回应，需要帮忙的人也不该反复开口。所以我们做了举手——
                一个只做无偿互助、把过程接住的校园空间。
              </p>
              <div className="mt-9 flex items-start gap-4 border-l-[3px] border-[#ecb43e] pl-4 sm:mt-11">
                <p className="max-w-[480px] font-serif text-[19px] font-bold leading-8 text-ink sm:text-[21px]">
                  把求助、回应、沟通和确认，
                  <br />
                  接到同一条线上。
                </p>
              </div>
            </div>

            <div className="flex flex-col justify-center" data-reveal data-delay="1">
              {painPoints.map((point, index) => {
                const Icon = point.icon;
                return (
                  <div
                    key={point.number}
                    className="group grid grid-cols-[auto_1fr] items-start gap-5 border-b border-[#17254a]/10 py-7 first:pt-0 last:border-b-0 last:pb-0 sm:grid-cols-[auto_1fr_auto] sm:gap-7"
                  >
                    <span className="flex flex-col items-center gap-3">
                      <span className="font-serif text-[27px] font-bold leading-none text-[#b6c0d2] transition-colors group-hover:text-brand">{point.number}</span>
                      <span className="h-8 w-px bg-[#17254a]/10" aria-hidden="true" />
                    </span>
                    <div>
                      <h3 className="flex items-center gap-2.5 text-[18px] font-bold text-ink sm:text-[20px]">
                        <Icon size={18} strokeWidth={1.8} className="shrink-0 text-brand/70 sm:hidden" />
                        {point.title}
                      </h3>
                      <p className="mt-3 text-[14px] leading-7 text-muted">{point.copy}</p>
                    </div>
                    <span className="hidden h-10 w-10 place-items-center rounded-full bg-[#f5f2ea] text-[#9b8b6d] transition-all duration-300 group-hover:bg-brand group-hover:text-white sm:grid" aria-hidden="true">
                      <Icon size={18} strokeWidth={1.7} />
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* How */}
        <section id="how" className="relative scroll-mt-20 overflow-hidden bg-[#f0f4fb] py-20 sm:py-28 lg:py-32">
          <div aria-hidden="true" className="landing-dots pointer-events-none absolute inset-0 opacity-35 [mask-image:linear-gradient(to_bottom,transparent,black,transparent)]" />
          <div aria-hidden="true" className="pointer-events-none absolute -right-24 top-20 h-[420px] w-[420px] rounded-full border border-brand/10" />
          <div aria-hidden="true" className="pointer-events-none absolute -right-4 bottom-24 h-2.5 w-2.5 rounded-full bg-[#ecb43e]" />
          <div className="relative mx-auto grid max-w-[1260px] gap-11 px-5 sm:px-8 lg:grid-cols-[0.7fr_1.3fr] lg:gap-16">
            <div className="lg:sticky lg:top-28 lg:self-start" data-reveal>
              <p className="inline-flex items-center gap-3 text-[11px] font-bold tracking-[0.24em] text-brand">
                <span className="h-px w-7 bg-brand/60" />02 — HOW IT WORKS
              </p>
              <h2 className="mt-5 font-serif text-[38px] font-bold leading-[1.25] tracking-tight text-ink sm:text-[48px] lg:text-[54px]">
                从一句话，
                <br />
                到一次
                <br />
                被认真接住。
              </h2>
              <p className="mt-6 max-w-[390px] text-[15px] leading-8 text-muted">
                不用发朋友圈，不用在五个群里复制粘贴。把一件小事说清楚，剩下的交给举手。
              </p>
              <Link href="/login" className="group mt-7 inline-flex items-center gap-2 text-sm font-bold text-brand">
                现在就登录试试
                <span className="grid h-8 w-8 place-items-center rounded-full bg-white shadow-sm transition-transform duration-300 group-hover:translate-x-1">
                  <ArrowRight size={15} />
                </span>
              </Link>
              <div className="mt-10 hidden items-center gap-3 lg:flex" aria-hidden="true">
                <span className="grid h-12 w-12 place-items-center rounded-full border border-brand/15 bg-white text-brand shadow-sm"><HandHeart size={22} strokeWidth={1.7} /></span>
                <span className="grid h-12 w-12 place-items-center rounded-full border border-brand/15 bg-white text-[#c78918] shadow-sm"><Sparkles size={21} strokeWidth={1.7} /></span>
                <span className="grid h-12 w-12 place-items-center rounded-full border border-brand/15 bg-white text-good shadow-sm"><MessageCircle size={21} strokeWidth={1.7} /></span>
                <span className="grid h-12 w-12 place-items-center rounded-full border border-brand/15 bg-white text-[#263b5d] shadow-sm"><CheckCircle2 size={21} strokeWidth={1.7} /></span>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 sm:gap-5">
              {steps.map((step, index) => {
                const Icon = step.icon;
                return (
                  <article
                    key={step.number}
                    data-reveal
                    data-delay={String(index + 1)}
                    className="group relative flex flex-col overflow-hidden rounded-[28px] border border-white bg-white/90 p-6 shadow-[0_28px_65px_-52px_rgba(13,29,61,0.45)] transition-all duration-500 hover:-translate-y-1.5 hover:border-[#dce5f5] hover:shadow-[0_32px_65px_-42px_rgba(27,77,186,0.35)] sm:p-7"
                  >
                    <div className="flex items-center justify-between">
                      <span className={`grid h-12 w-12 place-items-center rounded-2xl ${step.tone}`}>
                        <Icon size={22} strokeWidth={1.8} />
                      </span>
                      <span className="font-serif text-[42px] font-bold leading-none tracking-tight text-[#dfe6f1] transition-colors duration-500 group-hover:text-[#c7d5ee]">{step.number}</span>
                    </div>
                    <h3 className="mt-6 text-[21px] font-bold tracking-tight text-ink">{step.title}</h3>
                    <p className="mt-3 flex-1 text-[14px] leading-7 text-muted">{step.copy}</p>
                    <div className="mt-6 inline-flex w-fit items-center gap-1.5 rounded-full bg-[#f7f8fb] px-3 py-1.5 text-[11px] font-semibold text-[#627089]">
                      <Check size={12} strokeWidth={3} className="text-brand" /> {step.tag}
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* Product showcase */}
        <section id="showcase" className="relative scroll-mt-20 border-t border-[#17254a]/[0.06] bg-[#fffdf9] py-20 sm:py-28 lg:py-32">
          <div className="mx-auto max-w-[1260px] px-5 sm:px-8">
            <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between" data-reveal>
              <div className="max-w-[760px]">
                <p className="inline-flex items-center gap-3 text-[11px] font-bold tracking-[0.24em] text-brand">
                  <span className="h-px w-7 bg-brand/60" />03 — INSIDE JUSHOU
                </p>
                <h2 className="mt-5 font-serif text-[38px] font-bold leading-[1.25] tracking-tight text-ink sm:text-[48px] lg:text-[56px]">
                  把每一处细节，
                  <br />
                  都做成你可以放心的样子。
                </h2>
              </div>
              <p className="max-w-[330px] text-[14px] leading-7 text-muted lg:pb-1">
                不是概念图，是你登录后会真正用到的界面。点一下，看看举手在不同时刻的样子。
              </p>
            </div>

            <div className="mt-10 flex gap-2 overflow-x-auto pb-1 no-scrollbar sm:mt-12" role="group" aria-label="产品界面预览切换">
              {showcase.map((item, index) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={activeId === item.id}
                  onClick={() => setActiveId(item.id)}
                  className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-4 py-2.5 text-[13px] font-semibold transition-all duration-300 sm:px-5 ${
                    activeId === item.id
                      ? "border-ink bg-ink text-white shadow-[0_16px_30px_-22px_rgba(13,29,61,0.9)]"
                      : "border-[#17254a]/12 bg-white text-muted hover:-translate-y-0.5 hover:border-brand/30 hover:text-ink"
                  }`}
                >
                  <span className={`font-serif text-[15px] font-bold ${activeId === item.id ? "text-[#f0c05b]" : "text-[#b4bdca]"}`}>0{index + 1}</span>
                  {item.label}
                </button>
              ))}
            </div>

            <div className="mt-7 grid gap-9 lg:grid-cols-[minmax(0,1fr)_330px] lg:items-start lg:gap-12" data-reveal data-delay="1">
              <div className="rounded-[28px] border border-[#17254a]/10 bg-white p-2 shadow-[0_45px_95px_-62px_rgba(13,29,61,0.6)] sm:p-2.5">
                <div className="flex items-center justify-between px-3 py-2.5 sm:px-4">
                  <div className="flex items-center gap-1.5" aria-hidden="true">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#f1b64c]" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#bed0f0]" />
                    <span className="h-2.5 w-2.5 rounded-full bg-[#c7d6c6]" />
                  </div>
                  <div className="mx-auto flex items-center gap-1.5 rounded-full bg-[#f6f7f9] px-3 py-1 text-[10.5px] font-medium text-subtle">
                    <LockKeyhole size={10} />
                    举手 · {active.label}
                  </div>
                  <span className="w-8" aria-hidden="true" />
                </div>
                <div className="aspect-[16/10] overflow-hidden rounded-[20px] border border-line/70 bg-paper">
                  <img
                    key={active.id}
                    src={active.image}
                    alt={active.alt}
                    width={1440}
                    height={1000}
                    loading="lazy"
                    decoding="async"
                    className="landing-tab-in h-full w-full object-cover object-top"
                  />
                </div>
              </div>

              <div key={`panel-${active.id}`} className="landing-panel-in lg:pt-5" aria-live="polite">
                <span className="text-[10.5px] font-bold tracking-[0.2em] text-brand">{active.kicker}</span>
                <h3 className="mt-3 whitespace-pre-line font-serif text-[30px] font-bold leading-[1.35] tracking-tight text-ink sm:text-[34px]">{active.title}</h3>
                <p className="mt-4 text-[14.5px] leading-8 text-muted">{active.description}</p>
                <ul className="mt-6 space-y-3.5">
                  {active.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-2.5 text-[13.5px] leading-6 text-ink">
                      <span className="mt-1 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-brand text-white">
                        <Check size={10} strokeWidth={3.2} />
                      </span>
                      {feature}
                    </li>
                  ))}
                </ul>
                <div className="mt-7 rounded-2xl border border-[#17254a]/10 bg-[#fbfaf7] px-4 py-4">
                  <span className="text-[10px] font-bold tracking-[0.18em] text-subtle">设计注脚</span>
                  <p className="mt-1.5 text-[12.5px] leading-6 text-[#536075]">{active.note}</p>
                </div>
              </div>
            </div>

            <p className="mt-6 text-center text-[11px] text-subtle lg:text-right">以上为系统真实运行界面，在 1440 × 1000 浏览器视口中截取。</p>
          </div>
        </section>

        {/* Trust */}
        <section id="trust" className="relative scroll-mt-20 overflow-hidden bg-[#0b1b38] py-20 text-white sm:py-28 lg:py-32">
          <div aria-hidden="true" className="landing-dots-dark pointer-events-none absolute inset-0 opacity-50" />
          <div aria-hidden="true" className="pointer-events-none absolute -right-36 -top-40 h-[540px] w-[540px] rounded-full border border-white/[0.07]" />
          <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-14 h-[330px] w-[330px] rounded-full border border-white/[0.07]" />
          <div aria-hidden="true" className="pointer-events-none absolute right-[16%] top-[18%] h-3.5 w-3.5 rounded-full bg-[#f0bd55]" />
          <div aria-hidden="true" className="pointer-events-none absolute -bottom-52 right-[-22px] font-serif text-[490px] font-black leading-none text-white/[0.025] select-none">举</div>

          <div className="relative mx-auto max-w-[1260px] px-5 sm:px-8">
            <div className="max-w-[840px]" data-reveal>
              <p className="inline-flex items-center gap-3 text-[11px] font-bold tracking-[0.24em] text-[#f0c05b]">
                <span className="h-px w-7 bg-[#f0c05b]/70" />04 — OUR BOUNDARIES
              </p>
              <h2 className="mt-5 font-serif text-[40px] font-bold leading-[1.25] tracking-tight text-white sm:text-[50px] lg:text-[58px]">
                有边界的善意，
                <br />
                才能走得更远。
              </h2>
              <p className="mt-6 max-w-[640px] text-[15px] leading-8 text-white/65">
                举手只撮合无偿的校园互助。我们把“不做什么”写得和“做什么”一样清楚，因为真正的信任，来自可以预期的边界。
              </p>
            </div>

            <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:mt-16 lg:grid-cols-4" data-reveal data-delay="1">
              {principles.map((item) => {
                const Icon = item.icon;
                return (
                  <article key={item.index} className="group relative flex flex-col overflow-hidden rounded-[26px] border border-white/10 bg-white/[0.055] p-6 transition-all duration-500 hover:-translate-y-1.5 hover:border-white/20 hover:bg-white/[0.085]">
                    <div className="flex items-center justify-between">
                      <span className="grid h-12 w-12 place-items-center rounded-2xl bg-[#f0c05b]/12 text-[#f2c66d]">
                        <Icon size={23} strokeWidth={1.7} />
                      </span>
                      <span className="font-serif text-[28px] font-bold text-white/15">{item.index}</span>
                    </div>
                    <h3 className="mt-6 text-[19px] font-bold text-white">{item.title}</h3>
                    <p className="mt-3 text-[13.5px] leading-7 text-white/62">{item.copy}</p>
                    <span className="mt-6 h-px w-full bg-gradient-to-r from-[#f0c05b]/45 to-transparent transition-all duration-500 group-hover:from-[#f0c05b]" aria-hidden="true" />
                  </article>
                );
              })}
            </div>

            <div className="mt-8 flex flex-col gap-3 rounded-[24px] border border-[#f0c05b]/25 bg-[#f0c05b]/[0.075] px-6 py-5 text-[13.5px] text-[#f7e5bb] sm:flex-row sm:items-center sm:justify-between" data-reveal>
              <span className="inline-flex items-center gap-2.5 font-semibold">
                <ShieldCheck size={18} className="text-[#f0c05b]" /> 不设支付 · 不设悬赏 · 不碰资金
              </span>
              <span className="text-xs leading-6 text-white/55">遇到让你不舒服的要求，可以拒绝沟通、举报内容或联系平台运营。</span>
            </div>
          </div>
        </section>

        {/* Final CTA */}
        <section className="relative overflow-hidden bg-[#f7f5ef] py-20 sm:py-28 lg:py-32">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0">
            <div className="absolute -left-24 bottom-[-180px] h-[430px] w-[430px] rounded-full bg-[#e8eefb] opacity-85 blur-3xl" />
            <div className="absolute right-[8%] top-[4%] h-[390px] w-[390px] rounded-full border border-dashed border-brand/15" />
            <div className="landing-dots absolute inset-y-0 left-0 w-[45%] opacity-45 [mask-image:linear-gradient(to_right,black,transparent)]" />
          </div>
          <div className="relative mx-auto grid max-w-[1260px] items-center gap-12 px-5 sm:px-8 lg:grid-cols-[1.06fr_0.94fr] lg:gap-8">
            <div data-reveal>
              <p className="inline-flex items-center gap-3 text-[11px] font-bold tracking-[0.24em] text-brand">
                <span className="h-px w-7 bg-brand/60" />05 — YOUR TURN
              </p>
              <h2 className="mt-5 font-serif text-[40px] font-bold leading-[1.24] tracking-tight text-ink sm:text-[52px] lg:text-[60px]">
                有些小事，
                <br />
                只差一个
                <span className="relative inline-block text-brand">
                  顺手的人。
                  <span className="absolute -bottom-1 left-0 h-[5px] w-full -rotate-1 rounded-full bg-[#f2c45d]/65" aria-hidden="true" />
                </span>
              </h2>
              <p className="mt-7 max-w-[520px] text-[15.5px] leading-8 text-muted">
                也许是一次顺路，也许是一句“我来”。登录后，发布一件需要搭把手的小事，或者看看谁刚好路过你的日常。
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3 sm:gap-4">
                <Link
                  href="/login"
                  className="group inline-flex h-14 items-center gap-3 rounded-full bg-brand pl-7 pr-2.5 text-[15px] font-semibold text-white shadow-[0_24px_45px_-24px_rgba(27,77,186,0.9)] transition-all duration-300 hover:-translate-y-0.5 hover:bg-brand-dark"
                >
                  登录，开始举手
                  <span className="grid h-9 w-9 place-items-center rounded-full bg-white/15 transition-transform duration-300 group-hover:translate-x-1">
                    <ArrowRight size={18} />
                  </span>
                </Link>
                <Link
                  href="/register"
                  className="inline-flex h-14 items-center rounded-full border border-[#17254a]/15 bg-white/65 px-6 text-[14.5px] font-semibold text-ink transition-all duration-300 hover:border-brand/30 hover:bg-white"
                >
                  创建新账号
                </Link>
              </div>
              <p className="mt-5 text-xs text-subtle">一封来自校园的邀请：只帮忙，不谈钱。</p>
            </div>

            <div className="relative mx-auto w-full max-w-[455px]" data-reveal data-delay="1">
              <div aria-hidden="true" className="absolute right-0 top-6 h-[90%] w-[86%] rotate-[5deg] rounded-[30px] bg-[#eeb543]" />
              <div className="relative z-10 -rotate-[2deg] rounded-[30px] border border-white bg-white p-7 shadow-[0_38px_80px_-45px_rgba(13,29,61,0.48)] sm:p-8">
                <span aria-hidden="true" className="absolute -top-3 left-1/2 h-6 w-24 -translate-x-1/2 -rotate-2 rounded-[2px] bg-[#f1d998]/80 shadow-sm backdrop-blur-sm" />
                <div className="flex items-center justify-between">
                  <span className="rounded-full border border-[#17254a]/10 px-3 py-1.5 text-[11px] font-semibold tracking-wide text-muted">今天的互助便签</span>
                  <HandHeart size={25} strokeWidth={1.6} className="text-brand/55" />
                </div>
                <p className="mt-7 font-serif text-[27px] font-bold leading-[1.55] tracking-tight text-ink sm:text-[30px]">
                  今天，有什么小事
                  <br />
                  可以互相搭把手？
                </p>
                <div className="mt-6 flex flex-wrap gap-2 text-xs text-muted">
                  {["帮取快递", "顺路带饭", "借把雨伞", "一起去自习"].map((tag) => (
                    <span key={tag} className="rounded-full bg-[#f4f7fe] px-3 py-1.5">{tag}</span>
                  ))}
                </div>
                <div className="mt-8 flex items-center justify-between border-t border-line/70 pt-5">
                  <span className="flex items-center gap-2.5 text-xs font-semibold text-ink">
                    <span className="grid h-8 w-8 place-items-center rounded-full bg-brand font-serif text-base font-bold text-white">举</span>
                    举手 · 校园无偿互助
                  </span>
                  <span className="text-[11px] text-subtle">等你，也等我。</span>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#17254a]/10 bg-[#f7f5ef]">
        <div className="mx-auto flex max-w-[1260px] flex-col gap-7 px-5 py-10 sm:px-8 md:flex-row md:items-start md:justify-between">
          <div>
            <Logo href="/" size="sm" />
            <p className="mt-3 max-w-[350px] text-xs leading-6 text-subtle">校园里的小事，值得被认真接住。举手是一个只做无偿互助的校园空间。</p>
          </div>
          <div className="flex flex-wrap items-center gap-x-7 gap-y-3 text-[13px] font-medium text-muted">
            <a href="#why" className="transition hover:text-brand">为什么做</a>
            <a href="#how" className="transition hover:text-brand">怎么用</a>
            <a href="#showcase" className="transition hover:text-brand">产品界面</a>
            <a href="#trust" className="transition hover:text-brand">安全与边界</a>
            <Link href="/login" className="font-semibold text-brand transition hover:underline">登录</Link>
          </div>
        </div>
        <div className="mx-auto flex max-w-[1260px] flex-col gap-2 border-t border-[#17254a]/[0.07] px-5 py-5 text-[11px] text-subtle sm:px-8 md:flex-row md:items-center md:justify-between">
          <span>© 2026 举手 · 校园无偿互助</span>
          <span>平台只提供无偿互助信息撮合，不设交易、借贷与资金往来。</span>
        </div>
      </footer>
    </div>
  );
}
