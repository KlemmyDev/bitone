"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { PARENT, SECTIONS } from "@/lib/sections";

const MENUS = ["Activity", "Custody"] as const;
type Key = "overview" | "activity" | "custody" | "policies";

function tabClass(on: boolean, open = false) {
  return `relative flex h-9 flex-none items-center gap-[7px] whitespace-nowrap rounded-[10px] px-3 text-[13px] transition-colors duration-200 ${
    on ? "bg-btc-soft font-semibold text-fg" : open ? "bg-[#141418] font-medium text-fg" : "font-medium text-muted hover:text-fg"
  }`;
}

const ICONS: Record<Key, ReactNode> = {
  overview: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </>
  ),
  activity: <path d="M3 12h4l3-8 4 16 3-8h4" />,
  custody: (
    <>
      <rect x="5" y="10" width="14" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </>
  ),
  policies: <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />,
};

function TabIcon({ k, on }: { k: Key; on: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={on ? "#F7931A" : "currentColor"} strokeWidth="2.2" aria-hidden className="flex-none transition-[stroke] duration-200">
      {ICONS[k]}
    </svg>
  );
}

function Indicator({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden
      className={`absolute -bottom-3.5 left-1/2 -ml-[9px] h-[3px] w-[18px] rounded-t-[3px] bg-btc transition-transform duration-300 ${on ? "scale-x-100" : "scale-x-0"}`}
    />
  );
}

export function Nav({ vaultId, alertCount = 0 }: { vaultId: string; alertCount?: number }) {
  const path = usePathname();
  const base = `/vaults/${vaultId}`;
  const raw = path === base ? "overview" : path.slice(base.length + 1).split("/")[0];
  const page = PARENT[raw] ?? raw;
  // Settings and other account pages light up no tab.
  const top: Key | null =
    page === "overview" ? "overview" : page === "policies" ? "policies" : ((SECTIONS.find((s) => s.slug === page)?.group.toLowerCase() as Key | undefined) ?? null);

  const [open, setOpen] = useState<string | null>(null);
  const closeTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => clearTimeout(closeTimer.current), []);
  const enter = (m: string) => {
    clearTimeout(closeTimer.current);
    setOpen(m);
  };
  const leave = () => {
    closeTimer.current = window.setTimeout(() => setOpen(null), 120);
  };

  return (
    <nav aria-label="Main" className="flex min-w-0 flex-1 justify-center gap-1">
      <Link href={base} aria-current={top === "overview" ? "page" : undefined} className={tabClass(top === "overview")}>
        <TabIcon k="overview" on={top === "overview"} />
        Overview
        <Indicator on={top === "overview"} />
      </Link>
      {MENUS.map((m) => {
        const key = m.toLowerCase() as Key;
        const isOpen = open === m;
        return (
          <div key={m} className="relative flex-none" onMouseEnter={() => enter(m)} onMouseLeave={leave}>
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={isOpen}
              onClick={() => setOpen(isOpen ? null : m)}
              onKeyDown={(e) => e.key === "Escape" && setOpen(null)}
              className={tabClass(top === key, isOpen)}
            >
              <TabIcon k={key} on={top === key} />
              {m}
              {m === "Activity" && alertCount > 0 && <span aria-label={`${alertCount} alert${alertCount === 1 ? "" : "s"}`} className="h-1.5 w-1.5 flex-none rounded-[2px] bg-btc" />}
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden className={`flex-none opacity-70 transition-transform duration-300 ${isOpen ? "rotate-180" : ""}`}>
                <path d="M6 9l6 6 6-6" />
              </svg>
              <Indicator on={top === key} />
            </button>
            <div
              role="menu"
              aria-label={m}
              className={`absolute left-1/2 top-[calc(100%+14px)] z-30 -ml-[150px] w-[300px] origin-top rounded-2xl border border-line-strong bg-[#121215] p-2 shadow-[0_24px_60px_rgba(0,0,0,.6)] transition-all duration-200 ${
                isOpen ? "visible scale-100 opacity-100" : "invisible -translate-y-1.5 scale-[.98] opacity-0"
              }`}
            >
              <span aria-hidden className="absolute inset-x-0 -top-3.5 h-3.5" />
              <div className="cap px-2.5 pb-2 pt-1.5 text-[9px] text-faint">{m}</div>
              {SECTIONS.filter((s) => s.group === m).map((s, i) => {
                const on = page === s.slug;
                return (
                  <Link
                    key={s.slug}
                    role="menuitem"
                    href={`${base}/${s.slug}`}
                    onClick={() => setOpen(null)}
                    className={`flex w-full items-center gap-3 rounded-[11px] px-2.5 py-[9px] transition-all duration-200 ${
                      on ? "bg-btc-soft shadow-[inset_0_0_0_1px_#3a2810]" : "hover:bg-[#18181d]"
                    } ${isOpen ? "translate-y-0 opacity-100" : "-translate-y-1 opacity-0"}`}
                    style={{ transitionDelay: isOpen ? `${0.03 + i * 0.035}s` : "0s" }}
                  >
                    <span
                      aria-hidden
                      className={`grid h-8 w-8 flex-none place-items-center rounded-[9px] text-sm font-bold ${
                        on ? "bg-btc text-ink" : "border border-[#24242a] bg-[#1a1a20] text-muted"
                      }`}
                    >
                      {s.glyph}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-[3px] text-left">
                      <span className="text-[13px] font-semibold text-fg">{s.label}</span>
                      <span className="text-xs text-subtle">{s.desc}</span>
                    </span>
                    {s.slug === "alerts" && alertCount > 0 && (
                      <span className="tnum grid h-[18px] min-w-[18px] place-items-center rounded-md bg-btc px-[5px] text-[10px] font-semibold text-ink">
                        {alertCount}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          </div>
        );
      })}
      <Link href={`${base}/policies`} aria-current={top === "policies" ? "page" : undefined} className={tabClass(top === "policies")}>
        <TabIcon k="policies" on={top === "policies"} />
        Policies
        <Indicator on={top === "policies"} />
      </Link>
    </nav>
  );
}
