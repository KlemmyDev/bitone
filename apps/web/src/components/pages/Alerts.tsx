"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Alert, Alerts } from "@/lib/api";
import { call } from "@/lib/client";
import { PageHeader, btnClass } from "../ui";

const SEV: Record<Alert["severity"], { label: string; fg: string; bg: string; glyph: string }> = {
  critical: { label: "Critical", fg: "#F7931A", bg: "#1C150C", glyph: "!" },
  warning: { label: "Warning", fg: "#E8C35A", bg: "#1F1A0C", glyph: "◷" },
  action: { label: "Action needed", fg: "#B3A6F7", bg: "#15122A", glyph: "✎" },
};

export function AlertsView({ data, vaultId }: { data: Alerts; vaultId: string }) {
  const router = useRouter();
  const [gone, setGone] = useState<Record<string, boolean>>({});
  const live = data.open.filter((a) => !gone[a.id]);
  const snooze = async (id: string) => {
    setGone((g) => ({ ...g, [id]: true }));
    await call(`/vaults/${vaultId}/alerts/${encodeURIComponent(id)}/dismiss`, { body: {} }).catch(() => setGone((g) => ({ ...g, [id]: false })));
    router.refresh();
  };

  return (
    <div className="pagein flex max-w-4xl flex-col gap-[18px]">
      <PageHeader crumb="Vault / Alerts" title="Alerts" actions={<span className="cap text-subtle">{live.length} need attention</span>} />
      <section className="flex flex-col">
        {data.open.map((a) => {
          const s = SEV[a.severity];
          const isGone = !!gone[a.id];
          return (
            <div key={a.id} className={`grid transition-all duration-300 ${isGone ? "grid-rows-[0fr] translate-x-6 opacity-0" : "grid-rows-[1fr]"}`}>
              <div className="min-h-0 overflow-hidden">
                <article className="mb-3.5 rounded-2xl border bg-panel p-[22px]" style={{ borderColor: a.severity === "critical" ? "#5C3A12" : "#1D1D22" }}>
                  <div className="flex items-start gap-4">
                    <span aria-hidden className="grid h-10 w-10 flex-none place-items-center rounded-[11px] text-lg font-bold" style={{ background: s.bg, color: s.fg }}>
                      {s.glyph}
                    </span>
                    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                      <span className="cap self-start rounded-full border px-2 py-0.5 text-[10px]" style={{ color: s.fg, borderColor: s.fg + "55" }}>
                        {s.label}
                      </span>
                      <h2 className="text-lg font-bold">{a.title}</h2>
                      <p className="leading-relaxed text-muted">{a.body}</p>
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        {a.action && (
                          <Link href={`/vaults/${vaultId}/${a.action.page}`} className="cap rounded-[10px] px-3.5 py-[11px] font-semibold text-ink" style={{ background: s.fg }}>
                            {a.action.label}
                          </Link>
                        )}
                        <button type="button" onClick={() => snooze(a.id)} className={btnClass("ghost", "px-2")}>
                          Snooze a week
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
        <p className="text-xs leading-relaxed text-faint">
          Alerts come from your vault as it is now, so fixing the problem clears them.
          {data.snoozed > 0 && ` ${data.snoozed} snoozed alert${data.snoozed === 1 ? " comes" : "s come"} back after a week if the problem is still there.`}{" "}
          Push and email notifications come in a later beta.
        </p>
      </section>
    </div>
  );
}
