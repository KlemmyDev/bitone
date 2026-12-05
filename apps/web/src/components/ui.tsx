import Link from "next/link";
import type { ReactNode } from "react";

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-2xl border border-line bg-panel p-[22px] ${className}`}>{children}</section>;
}

export function CardTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      <h2 className="text-[13px] font-bold uppercase tracking-[0.12em]">{children}</h2>
      {action}
    </div>
  );
}

export function PageHeader({ crumb, title, actions }: { crumb: string; title: string; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <div className="cap text-subtle">{crumb}</div>
        <h1 className="mt-1.5 text-[30px] font-bold uppercase tracking-[0.02em]">{title}</h1>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

type Tone = "primary" | "secondary" | "btc" | "ghost";

export function btnClass(tone: Tone = "secondary", extra = "") {
  const tones: Record<Tone, string> = {
    primary: "bg-fg font-semibold text-ink hover:bg-white",
    secondary: "border border-line-strong bg-[#16161b] text-fg hover:border-[#3a3a42]",
    btc: "bg-btc font-semibold text-ink hover:bg-[#ffa33a]",
    ghost: "text-subtle hover:text-fg",
  };
  return `cap inline-flex items-center justify-center gap-2.5 rounded-[10px] px-3.5 py-[11px] transition-colors disabled:cursor-default ${tones[tone]} ${extra}`;
}

export function Button({
  children,
  primary = false,
  tone,
  href,
}: {
  children: ReactNode;
  primary?: boolean;
  tone?: Tone;
  href?: string;
}) {
  const cls = btnClass(tone ?? (primary ? "primary" : "secondary"));
  if (href) return <Link href={href} className={cls}>{children}</Link>;
  return <button type="button" className={cls}>{children}</button>;
}

export function Toggle({ on, onChange, label }: { on: boolean; onChange: () => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onChange}
      className={`flex h-[26px] w-11 flex-none rounded-full p-[3px] transition-colors ${on ? "bg-btc" : "bg-[#2a2a31]"}`}
    >
      <span
        className={`h-5 w-5 rounded-full bg-white shadow transition-transform duration-300 ${on ? "translate-x-[18px]" : ""}`}
        style={{ transitionTimingFunction: "cubic-bezier(.2,.8,.2,1.3)" }}
      />
    </button>
  );
}

export function Spinner() {
  return <span aria-hidden className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-current border-t-transparent" />;
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-2xl border border-line bg-panel ${className}`} />;
}
