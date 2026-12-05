"use client";

import Link from "next/link";
import { useState } from "react";
import type { Alert, Alerts } from "@/lib/api";
import { PageHeader, Toggle, btnClass } from "../ui";

const SEV: Record<Alert["severity"], { label: string; fg: string; bg: string; glyph: string }> = {
  critical: { label: "Critical", fg: "#F7931A", bg: "#1C150C", glyph: "!" },
  warning: { label: "Warning", fg: "#E8C35A", bg: "#1F1A0C", glyph: "◷" },
  action: { label: "Action needed", fg: "#B3A6F7", bg: "#15122A", glyph: "✎" },
};

export function AlertsView({ data, vaultId }: { data: Alerts; vaultId: string }) {
  const [gone, setGone] = useState<Record<string, boolean>>({});
  const [locked, setLocked] = useState(false);
  const [channels, setChannels] = useState(data.channels.map((c) => c.enabled));
  const live = data.open.filter((a) => !gone[a.id]);
  const dismiss = (id: string) => setGone((g) => ({ ...g, [id]: true }));

  return (
    <div className="pagein flex flex-col gap-[18px]">
      <PageHeader
        crumb="Vault / Alerts"
        title="Alerts"
        actions={<span className="cap text-subtle">{live.length} need attention</span>}
      />
      <div className="flex flex-wrap items-start gap-5">
        <section className="flex min-w-0 flex-[999_1_520px] flex-col">
          {data.open.map((a) => {
            const s = SEV[a.severity];
            const isGone = !!gone[a.id];
            const isLockedBtn = a.id === "blocked" && locked;
            return (
              <div
                key={a.id}
                className={`grid transition-all duration-300 ${isGone ? "grid-rows-[0fr] translate-x-6 opacity-0" : "grid-rows-[1fr]"}`}
              >
                <div className="min-h-0 overflow-hidden">
                  <article
                    className="mb-3.5 rounded-2xl border bg-panel p-[22px]"
                    style={{ borderColor: a.severity === "critical" ? "#5C3A12" : "#1D1D22" }}
                  >
                    <div className="flex items-start gap-4">
                      <span
                        aria-hidden
                        className="grid h-10 w-10 flex-none place-items-center rounded-[11px] text-lg font-bold"
                        style={{ background: s.bg, color: s.fg }}
                      >
                        {s.glyph}
                      </span>
                      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="cap rounded-full border px-2 py-0.5 text-[10px]" style={{ color: s.fg, borderColor: s.fg + "55" }}>
                            {s.label}
                          </span>
                          <span className="tnum text-[11px] text-subtle">{a.when}</span>
                        </div>
                        <h2 className="text-lg font-bold">{a.title}</h2>
                        <p className="leading-relaxed text-muted">{a.body}</p>
                        {isLockedBtn && (
                          <div className="mt-1.5 flex items-center gap-2 text-[13px] text-ok">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden>
                              <rect x="5" y="10" width="14" height="11" rx="2" />
                              <path d="M8 10V7a4 4 0 0 1 8 0v3" />
                            </svg>
                            Withdrawals locked at Independent Reserve. Unlocking needs a device signature.
                          </div>
                        )}
                        <div className="mt-2.5 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => a.id === "blocked" && setLocked(true)}
                            className="cap rounded-[10px] px-3.5 py-[11px] font-semibold transition-all"
                            style={
                              isLockedBtn
                                ? { background: "#0F1A13", color: "#4ADE80", border: "1px solid #1F4D33" }
                                : { background: s.fg, color: "#08080A" }
                            }
                          >
                            {isLockedBtn ? "Locked ✓" : a.primary}
                          </button>
                          {a.id === "blocked" ? (
                            <Link href={`/vaults/${vaultId}/audit`} className={btnClass()}>
                              {a.secondary}
                            </Link>
                          ) : (
                            <button type="button" onClick={() => a.id === "seed" && dismiss(a.id)} className={btnClass()}>
                              {a.secondary}
                            </button>
                          )}
                          <button type="button" onClick={() => dismiss(a.id)} className={btnClass("ghost", "px-2")}>
                            Dismiss
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                </div>
              </div>
            );
          })}
          {live.length === 0 && (
            <div className="mb-3.5 flex items-center gap-3.5 rounded-2xl border border-ok-line bg-ok-soft p-7 text-ok">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden>
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
              <span className="font-semibold">All clear. Nothing needs you right now.</span>
            </div>
          )}
          <div className="cap px-1 pb-2.5 pt-3.5 text-[10px] text-faint">Resolved</div>
          <ul className="overflow-hidden rounded-2xl border border-line bg-panel">
            {data.resolved.map((r) => (
              <li key={r.title} className="flex items-center gap-3.5 border-t border-[#19191e] px-[18px] py-3.5 first:border-t-0">
                <span aria-hidden className="grid h-[22px] w-[22px] flex-none place-items-center rounded-md bg-ok-soft text-xs font-bold text-ok">✓</span>
                <span className="flex-1 text-muted">{r.title}</span>
                <span className="tnum text-[11px] text-faint">{r.when}</span>
              </li>
            ))}
          </ul>
        </section>
        <aside className="flex flex-[1_1_280px] flex-col gap-4 rounded-2xl border border-line bg-panel p-[22px]">
          <h2 className="text-[13px] font-bold uppercase tracking-[0.12em]">Notify me by</h2>
          {data.channels.map((c, i) => (
            <div key={c.id} className="flex items-center justify-between gap-3">
              <span>
                <span className="block font-semibold">{c.label}</span>
                <span className="text-xs text-subtle">{c.hint}</span>
              </span>
              <Toggle
                label={c.label}
                on={channels[i]}
                onChange={() => setChannels((ch) => ch.map((v, j) => (j === i ? !v : v)))}
              />
            </div>
          ))}
          <p className="border-t border-[#19191e] pt-3.5 text-[13px] leading-normal text-subtle">
            Critical alerts, like a blocked withdrawal, always come through, even in quiet hours.
          </p>
        </aside>
      </div>
    </div>
  );
}
