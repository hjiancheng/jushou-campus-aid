import Link from "next/link";
import { cn } from "@/lib/client/cn";

export function Logo({ href = "/hall", light = false, size = "md", withTagline = true }: { href?: string; light?: boolean; size?: "sm" | "md" | "lg"; withTagline?: boolean }) {
  const box = { sm: "h-8 w-8 text-lg rounded-[10px]", md: "h-10 w-10 text-[22px] rounded-xl", lg: "h-12 w-12 text-[26px] rounded-[14px]" }[size];
  const word = { sm: "text-[17px]", md: "text-xl", lg: "text-2xl" }[size];
  return (
    <Link href={href} className="inline-flex min-h-11 items-center gap-2.5 rounded-lg" aria-label="举手首页">
      <span className={cn("grid shrink-0 place-items-center bg-brand font-serif font-black leading-none text-white", box)}>举</span>
      <span className="flex flex-col leading-none">
        <span className={cn("font-bold tracking-tight", word, light ? "text-white" : "text-ink")}>举手</span>
        {withTagline ? <span className={cn("mt-1 text-[10px] font-medium tracking-[0.22em]", light ? "text-white/55" : "text-subtle")}>校园互助</span> : null}
      </span>
    </Link>
  );
}
