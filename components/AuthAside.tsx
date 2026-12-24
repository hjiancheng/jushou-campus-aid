import { ArrowUpRight, CheckCircle, HandHeart, MapPin } from "lucide-react";
import { Logo } from "./Logo";

export function AuthAside() {
  return (
    <aside className="relative flex flex-col overflow-hidden bg-[#0c2b6e] px-5 py-5 text-white sm:min-h-[330px] sm:px-12 sm:py-10 lg:min-h-screen lg:px-14 xl:px-20 xl:py-12">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_78%_15%,rgba(72,124,236,0.58),transparent_34%),radial-gradient(circle_at_8%_92%,rgba(26,135,115,0.24),transparent_36%)]"
      />
      <div className="landing-dots pointer-events-none absolute inset-0 opacity-35" aria-hidden="true" />
      <div className="pointer-events-none absolute -bottom-36 -right-28 h-[430px] w-[430px] rounded-full border border-white/10" aria-hidden="true" />
      <div className="pointer-events-none absolute -bottom-16 -right-8 h-[250px] w-[250px] rounded-full border border-white/10" aria-hidden="true" />
      <div className="pointer-events-none absolute -right-6 -top-24 h-[390px] w-[390px] rounded-full border border-white/[0.07]" aria-hidden="true" />
      <div className="pointer-events-none absolute right-[22%] top-[13%] h-3 w-3 rounded-full bg-[#ffd166]" aria-hidden="true" />
      <div className="pointer-events-none absolute -bottom-16 right-4 font-serif text-[280px] font-black leading-none text-white/[0.035] select-none" aria-hidden="true">举</div>

      <div className="relative z-10">
        <Logo href="/" light size="md" />
      </div>

      <div className="relative z-10 my-auto max-w-[560px] py-8 sm:py-12 lg:py-8">
        <p className="mb-4 flex items-center gap-2.5 text-[11px] font-medium tracking-[0.24em] text-white/55 sm:mb-5">
          <span className="h-px w-7 bg-white/50" /> CAMPUS MUTUAL AID
        </p>
        <h1 className="font-serif text-[29px] font-bold leading-[1.25] tracking-tight sm:text-[44px] lg:text-[50px] xl:text-[60px]">
          举手求助，
          <br />
          也<span className="relative text-[#ffd166]">举手帮忙<span className="absolute -bottom-1 left-0 h-[3px] w-full rounded-full bg-[#ffd166]/70" /></span>。
        </h1>
        <p className="mt-3 max-w-[440px] text-[13px] leading-6 text-white/70 sm:mt-6 sm:text-[15px] sm:leading-8">
          一件小事，有人接住。让顺路的善意不再沉在消息里，让每一次举手都被认真回应。
        </p>

        <div className="relative mt-9 hidden h-[216px] max-w-[490px] lg:block" aria-hidden="true">
          <div className="absolute left-0 top-1 w-[315px] -rotate-[4deg]">
            <div className="rounded-[24px] border border-white bg-white p-4 text-ink shadow-[0_30px_65px_-35px_rgba(4,14,40,0.8)]">
              <div className="flex items-center justify-between">
                <span className="rounded-full bg-brand-soft px-2.5 py-1 text-[10px] font-bold text-brand">举手代办 · 生活</span>
                <span className="text-[10px] text-subtle">刚刚</span>
              </div>
              <p className="mt-3 text-[14px] font-bold leading-6 text-ink">帮我把落在图书馆的蓝色水杯带回一教</p>
              <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-[#f5f8fd] px-3 py-2 text-[10.5px] font-medium text-ink">
                <span className="flex items-center gap-1"><MapPin size={11} className="text-brand" /> 图书馆一层</span>
                <span className="text-subtle">→</span>
                <span className="flex items-center gap-1"><MapPin size={11} className="text-[#df9d29]" /> 一教 204</span>
              </div>
              <div className="mt-3 flex items-center gap-2 border-t border-line/70 pt-3">
                <span className="grid h-6 w-6 place-items-center rounded-full bg-brand-soft text-[10px] font-bold text-brand">林</span>
                <span className="text-[11px] text-muted">林小满 · 在校同学</span>
                <span className="ml-auto text-[10px] font-semibold text-brand">查看详情 →</span>
              </div>
            </div>
          </div>

          <div className="absolute bottom-0 right-0 z-20 w-[242px] rotate-[3deg]">
            <div className="rounded-[22px] rounded-br-[6px] border border-white/15 bg-[#1d4fbd] p-4 shadow-[0_24px_45px_-24px_rgba(4,14,40,0.9)]">
              <div className="flex items-start gap-2.5">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/15 text-[11px] font-bold text-white">陈</span>
                <div>
                  <p className="text-[13px] font-semibold leading-6 text-white">我顺路，帮你带回去。</p>
                  <p className="mt-1 text-[10px] text-white/55">陈知远 · 3 秒前</p>
                </div>
              </div>
              <div className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[9.5px] font-semibold text-[#b9f1de]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#7ee2c6]" /> 已举手配对 · 正在沟通
              </div>
            </div>
          </div>

          <div className="absolute right-[36px] top-[-10px] z-30 grid h-[62px] w-[62px] rotate-[9deg] place-items-center rounded-full bg-[#efb43d] text-center text-[#142033] shadow-[0_16px_28px_-15px_rgba(0,0,0,0.55)]">
            <div>
              <span className="block font-serif text-[17px] font-black leading-none">举手</span>
              <span className="mt-0.5 block text-[9px] font-bold tracking-widest">+ 1</span>
            </div>
          </div>
          <HandHeart size={30} strokeWidth={1.5} className="absolute left-[228px] top-[18px] rotate-[12deg] text-[#ffd166]" />
        </div>
      </div>

      <div className="relative z-10 hidden items-center gap-5 text-xs text-white/60 sm:flex">
        <span className="flex items-center gap-2"><CheckCircle size={15} className="text-[#8de3cc]" /> 登录账号发布</span>
        <span className="h-3 w-px bg-white/20" />
        <span className="flex items-center gap-2"><CheckCircle size={15} className="text-[#8de3cc]" /> 敏感内容复核</span>
        <span className="h-3 w-px bg-white/20" />
        <span className="flex items-center gap-2">全程无偿 <ArrowUpRight size={13} /></span>
      </div>
    </aside>
  );
}
