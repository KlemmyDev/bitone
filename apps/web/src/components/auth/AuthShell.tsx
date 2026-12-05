import type { ReactNode } from "react";
import { Logo } from "../BrandMark";

/** Centred card on the dotted ink background, for sign-in and first-run setup. */
export function AuthShell({ title, subtitle, children }: { title: string; subtitle: ReactNode; children: ReactNode }) {
  return (
    <main className="relative grid min-h-screen place-items-center overflow-hidden px-4 py-12">
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(#16161b_1px,transparent_1px)] bg-[length:14px_14px] [mask-image:radial-gradient(ellipse_at_center,black,transparent_70%)]" />
      <div className="relative w-full max-w-[420px]">
        <div className="mb-8 flex justify-center">
          <Logo size={34} animate />
        </div>
        <section className="up rounded-[20px] border border-line bg-panel p-7 shadow-[0_24px_60px_rgba(0,0,0,.45)]" style={{ animationDelay: ".2s" }}>
          <h1 className="text-[22px] font-bold uppercase tracking-[0.02em]">{title}</h1>
          <p className="mt-2 text-[13px] leading-relaxed text-muted">{subtitle}</p>
          <div className="mt-6">{children}</div>
        </section>
        <p className="cap mt-6 text-center text-[9px] text-faint">Your keys stay on your devices. BitOne only reads public keys.</p>
      </div>
    </main>
  );
}

export const fieldCls =
  "w-full rounded-[10px] border border-line-strong bg-well px-3 py-[11px] text-sm text-fg outline-none placeholder:text-faint focus:border-btc-line";

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-2">
      <span className="cap text-[10px] text-subtle">{label}</span>
      {children}
      {hint && <span className="text-xs text-faint">{hint}</span>}
    </label>
  );
}

export function FormError({ msg }: { msg: string | null }) {
  if (!msg) return null;
  return (
    <p role="alert" className="rounded-[10px] border border-btc-line bg-[#17110a] px-3 py-2.5 text-[13px] text-[#f5b56b]">
      {msg}
    </p>
  );
}
