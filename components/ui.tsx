"use client";

import * as React from "react";
import { cn } from "@/lib/client/cn";

type Variant = "primary" | "outline" | "ghost" | "danger" | "soft";
type Size = "sm" | "md" | "lg";

const variantClass: Record<Variant, string> = {
  primary: "bg-brand text-white hover:bg-brand-dark shadow-[0_10px_24px_-14px_rgba(27,77,186,0.9)]",
  outline: "border border-line bg-white text-ink hover:border-brand/40 hover:bg-mist",
  ghost: "text-muted hover:bg-paper hover:text-ink",
  danger: "border border-danger/20 bg-danger-soft text-danger hover:bg-danger hover:text-white",
  soft: "bg-brand-soft text-brand hover:bg-[#dfe8ff]",
};

const sizeClass: Record<Size, string> = {
  sm: "h-11 px-4 text-[13px] rounded-xl gap-1.5 sm:h-9 sm:px-3.5 sm:rounded-lg",
  md: "h-11 px-5 text-sm rounded-xl gap-2",
  lg: "h-12 px-6 text-[15px] rounded-xl gap-2",
};

export function buttonClass(variant: Variant = "primary", size: Size = "md", className?: string) {
  return cn(
    "inline-flex shrink-0 touch-manipulation items-center justify-center font-medium transition-all duration-200 disabled:cursor-not-allowed disabled:opacity-50 select-none active:scale-[0.985]",
    variantClass[variant],
    sizeClass[size],
    className,
  );
}

export function Button({
  variant = "primary", size = "md", className, loading, children, disabled, ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; loading?: boolean }) {
  return (
    <button className={buttonClass(variant, size, className)} disabled={disabled || loading} {...props}>
      {loading ? <span className={cn("spinner", variant === "primary" || variant === "danger" ? "!border-white/40 !border-t-white" : "!border-brand/25 !border-t-brand")} aria-hidden /> : null}
      {children}
    </button>
  );
}

export const inputClass =
  "w-full rounded-xl border border-line bg-white px-4 text-base text-ink placeholder:text-subtle outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/10 disabled:bg-paper disabled:text-muted sm:text-[15px]";
export const textareaClass = `${inputClass} min-h-[128px] resize-y py-3 leading-relaxed`;
export const selectClass = `${inputClass} h-12 appearance-none pr-9`;

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, ...props }, ref) {
    return <input ref={ref} className={cn(inputClass, "h-12", className)} {...props} />;
  },
);

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className, ...props }, ref) {
    return <textarea ref={ref} className={cn(textareaClass, className)} {...props} />;
  },
);

export function Field({
  label, htmlFor, hint, error, required, children, className,
}: { label: string; htmlFor?: string; hint?: string; error?: string; required?: boolean; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={htmlFor} className="text-sm font-semibold text-ink">
          {label} {required ? <span className="text-brand">*</span> : null}
        </label>
        {hint ? <span className="text-xs text-subtle">{hint}</span> : null}
      </div>
      {children}
      {error ? <p className="text-xs font-medium text-danger" role="alert">{error}</p> : null}
    </div>
  );
}

const toneClass = {
  neutral: "border-line bg-paper text-muted",
  brand: "border-transparent bg-brand-soft text-brand",
  good: "border-transparent bg-good-soft text-good",
  warn: "border-transparent bg-warn-soft text-warn",
  danger: "border-transparent bg-danger-soft text-danger",
} as const;

export type BadgeTone = keyof typeof toneClass;

export function Badge({ tone = "neutral", className, children }: { tone?: BadgeTone; className?: string; children: React.ReactNode }) {
  return <span className={cn("inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium leading-none whitespace-nowrap", toneClass[tone], className)}>{children}</span>;
}

export function Alert({ tone = "danger", children, className }: { tone?: "danger" | "warn" | "good" | "info"; children: React.ReactNode; className?: string }) {
  const cls = {
    danger: "border-danger/15 bg-danger-soft text-danger",
    warn: "border-warn/15 bg-warn-soft text-warn",
    good: "border-good/15 bg-good-soft text-good",
    info: "border-brand/15 bg-mist text-ink",
  }[tone];
  return <div role={tone === "danger" ? "alert" : "status"} className={cn("rounded-xl border px-4 py-3 text-sm leading-relaxed", cls, className)}>{children}</div>;
}

export function EmptyState({
  icon, title, description, action, className,
}: { icon?: React.ReactNode; title: string; description?: string; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center rounded-2xl border border-dashed border-line bg-paper/40 px-6 py-14 text-center", className)}>
      {icon ? <div className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-paper text-muted">{icon}</div> : null}
      <p className="font-semibold text-ink">{title}</p>
      {description ? <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-muted">{description}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function LoadingBlock({ label = "正在加载…" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 py-20 text-sm text-muted">
      <span className="spinner" aria-hidden /> {label}
    </div>
  );
}

export function Avatar({ name, src, size = "md", className }: { name: string; src?: string | null; size?: "xs" | "sm" | "md" | "lg" | "xl"; className?: string }) {
  const cls = { xs: "h-5 w-5 text-[10px]", sm: "h-7 w-7 text-[11px]", md: "h-9 w-9 text-xs", lg: "h-12 w-12 text-base", xl: "h-24 w-24 text-2xl" }[size];
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => setFailed(false), [src]);
  return (
    <span className={cn("inline-grid shrink-0 place-items-center overflow-hidden rounded-full bg-brand-soft font-semibold text-brand", cls, className)} aria-hidden>
      {src && !failed ? (
        <img src={src} alt="" className="h-full w-full object-cover" onError={() => setFailed(true)} />
      ) : (name.trim().slice(0, 1) || "举")}
    </span>
  );
}
