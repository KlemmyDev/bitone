"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { VaultSummary } from "@/lib/api";
import { btc } from "@/lib/format";
import { VaultForm } from "./FirstVaultForm";
import { VaultAvatar } from "./VaultAvatar";

export function VaultPicker({ vaults, currentId }: { vaults: VaultSummary[]; currentId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [q, setQ] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const current = vaults.find((v) => v.id === currentId);
  const matches = vaults.filter((v) => v.name.toLowerCase().includes(q.toLowerCase()));
  const groups = matches.length ? [{ title: "Your vaults", items: matches }] : [];

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onClick = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [open]);

  const palette = current?.palette ?? "grey";

  return (
    <div ref={ref} className="relative h-10 w-[62px] flex-none">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={current ? `${current.name} · switch vault` : "Switch vault"}
        className="absolute inset-0 flex items-center gap-1.5 rounded-xl border border-[#222228] bg-raised py-[5px] pl-[5px] pr-[7px] hover:border-[#2e2e35]"
      >
        <VaultAvatar palette={palette} />
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#8E8E99" strokeWidth="2.4" aria-hidden className="ml-auto">
          <path d="M8 10l4-4 4 4M8 14l4 4 4-4" />
        </svg>
      </button>
      {open && (
        <div role="dialog" aria-label="Switch vault" className="absolute right-0 top-0 z-50 w-[340px] overflow-hidden rounded-2xl border border-line-strong bg-[#121215] shadow-[0_24px_60px_rgba(0,0,0,.6)]">
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close vault picker"
            className="flex w-full items-center gap-2.5 border-b border-line px-3 py-[9px] text-left"
          >
            <VaultAvatar palette={palette} />
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="truncate text-[13px] font-semibold">{current?.name}</span>
              <span className="cap text-[9px] text-subtle">
                {current?.meta}{current && current.total_sats > 0 ? ` · ${Math.round(current.self_custody_pct)}% self` : ""}
              </span>
            </span>
          </button>
          <div className="px-2.5 pb-1 pt-2.5">
            <label className="flex items-center gap-2 rounded-[10px] border border-[#24242a] bg-[#0c0c0f] px-[11px] py-[9px] text-subtle">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <circle cx="11" cy="11" r="7" />
                <path d="M20 20l-3.5-3.5" />
              </svg>
              <input
                type="search"
                autoFocus
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Find a vault…"
                aria-label="Find a vault"
                className="min-w-0 flex-1 bg-transparent text-[13px] text-fg outline-none placeholder:text-subtle"
              />
              <span className="tnum rounded-[5px] bg-[#16161b] px-1.5 py-0.5 text-[10px]">esc</span>
            </label>
          </div>
          <div className="max-h-[400px] overflow-y-auto px-1.5 pb-1.5">
            {groups.map((g) => (
              <div key={g.title}>
                <div className="cap flex items-center gap-2 px-2.5 pb-1.5 pt-2.5 text-[10px] text-faint">
                  <span className="h-1.5 w-1.5 rounded-[2px] bg-btc-line" />
                  {g.title}
                </div>
                <ul>
                  {g.items.map((v) => {
                    const sel = v.id === currentId;
                    return (
                      <li key={v.id}>
                        <Link
                          href={`/vaults/${v.id}`}
                          onClick={() => setOpen(false)}
                          aria-current={sel ? "true" : undefined}
                          className={`flex items-center gap-3 rounded-xl p-2.5 transition-colors ${sel ? "bg-btc-soft shadow-[inset_0_0_0_1px_#3a2810]" : "hover:bg-[#18181d]"}`}
                        >
                          <VaultAvatar palette={v.palette} size={32} />
                          <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
                            <span className="truncate text-[13px] font-semibold">{v.name}</span>
                            <span className="cap truncate text-[9px] text-subtle">{v.meta}</span>
                          </span>
                          <span className="flex flex-col items-end gap-[3px]">
                            <span className="tnum text-xs">{btc(v.total_sats, 4)}</span>
                            <span className={`cap text-[9px] ${v.needs_attention ? "text-btc" : "text-ok"}`}>{v.status}</span>
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
            {matches.length === 0 && <div className="px-3 py-[22px] text-center text-[13px] text-subtle">No vaults match “{q}”</div>}
          </div>
          <div className="border-t border-line p-2">
            {creating ? (
              <div className="p-2">
                <VaultForm
                  onDone={(id) => {
                    setCreating(false);
                    setOpen(false);
                    router.push(`/vaults/${id}`);
                    router.refresh();
                  }}
                />
                <button type="button" onClick={() => setCreating(false)} className="cap mt-2 w-full py-2 text-[10px] text-subtle hover:text-fg">
                  Cancel
                </button>
              </div>
            ) : (
              <div className="flex gap-1.5">
                <button type="button" onClick={() => setCreating(true)} className="flex flex-1 items-center gap-2.5 rounded-[10px] border border-dashed border-[#3a3a42] px-2.5 py-[9px] text-[13px] font-semibold hover:border-btc-line">
                  <span className="grid h-[22px] w-[22px] place-items-center rounded-md bg-btc font-bold text-ink">+</span>
                  New vault
                </button>
                <Link href={`/vaults/${currentId}/settings/vault`} onClick={() => setOpen(false)} className="cap grid place-items-center rounded-[10px] border border-[#24242a] bg-[#16161b] px-3 py-[9px] text-[10px] text-muted hover:text-fg">
                  Manage
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
