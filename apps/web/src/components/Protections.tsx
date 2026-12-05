"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Protection } from "@/lib/api";
import { call } from "@/lib/client";

export function Protections({ items, vaultId }: { items: Protection[]; vaultId: string }) {
  const router = useRouter();
  const [on, setOn] = useState(() => Object.fromEntries(items.map((p) => [p.id, p.enabled])));
  const [error, setError] = useState<string | null>(null);
  const count = items.filter((p) => on[p.id]).length;

  const flip = async (p: Protection) => {
    const next = !on[p.id];
    setOn((o) => ({ ...o, [p.id]: next }));
    try {
      await call(`/vaults/${vaultId}/policies/${p.id}`, { method: "PUT", body: { enabled: next } });
      router.refresh();
    } catch (e) {
      setOn((o) => ({ ...o, [p.id]: !next }));
      setError((e as Error).message);
    }
  };

  return (
    <div className="flex flex-[1_1_380px] flex-col gap-3.5 rounded-[20px] border border-line bg-panel p-[22px]">
      <div className="flex items-center justify-between">
        <h2 className="text-[13px] font-bold uppercase tracking-[0.12em]">Protections</h2>
        {items.length > 0 ? (
          <span className={`cap text-[10px] ${count === items.length ? "text-ok" : "text-btc"}`}>
            {count} of {items.length} on
          </span>
        ) : (
          <Link href={`/vaults/${vaultId}/policies`} className="cap text-[10px] text-btc hover:text-[#ffb357]">Add a rule →</Link>
        )}
      </div>
      {error && <p className="text-[13px] text-danger">{error}</p>}
      {items.length === 0 && (
        <div className="flex flex-1 flex-col items-start justify-center gap-2 rounded-[14px] border border-dashed border-[#3a3a42] p-5">
          <span className="font-semibold">No rules yet</span>
          <span className="text-[13px] leading-relaxed text-subtle">
            Rules watch your vault for you: an alert when an exchange holds too much, or when a large amount moves.
          </span>
          <Link href={`/vaults/${vaultId}/policies`} className="cap mt-1 rounded-[10px] bg-btc px-3.5 py-[11px] font-semibold text-ink hover:bg-[#ffa33a]">
            Set up a rule
          </Link>
        </div>
      )}
      {items.map((p) => {
        const enabled = on[p.id];
        return (
          <div
            key={p.id}
            className="flex items-center gap-3 rounded-[14px] border px-3.5 py-3 transition-colors duration-300"
            style={{ background: enabled ? "#0C0C0F" : "#17110A", borderColor: enabled ? "#17171C" : "#3A2810" }}
          >
            <span
              aria-hidden
              className="grid h-[34px] w-[34px] flex-none place-items-center rounded-[10px] text-[15px] font-bold text-btc transition-shadow duration-300"
              style={{ background: enabled ? "#1C150C" : "#2A1E0E", boxShadow: enabled ? "0 0 0 1px #3A2810, 0 0 14px rgba(247,147,26,0.18)" : "none" }}
            >
              {p.glyph}
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold">{p.name}</div>
              <div className="mt-[3px] truncate text-xs text-subtle">{enabled ? p.rule : p.risk_when_off}</div>
            </div>
            <span className={`cap w-24 flex-none whitespace-nowrap text-right text-[9px] tracking-[0.12em] ${enabled ? "text-faint" : "text-btc"}`}>
              {enabled ? p.state : "Off"}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={enabled}
              aria-label={p.name}
              onClick={() => flip(p)}
              className={`flex h-6 w-[42px] flex-none rounded-full p-[3px] transition-colors duration-200 ${enabled ? "bg-btc" : "bg-[#2a2a31]"}`}
            >
              <span
                className={`h-[18px] w-[18px] rounded-full bg-white shadow-[0_2px_6px_rgba(0,0,0,.4)] transition-transform duration-300 ${enabled ? "translate-x-[18px]" : ""}`}
                style={{ transitionTimingFunction: "cubic-bezier(.2,.8,.2,1.3)" }}
              />
            </button>
          </div>
        );
      })}
    </div>
  );
}
