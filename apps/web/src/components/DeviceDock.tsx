"use client";

import Link from "next/link";
import { useState } from "react";
import type { Device } from "@/lib/api";
import { btc } from "@/lib/format";

function TinyDevice() {
  return (
    <span className="flex flex-none" aria-hidden>
      <span className="flex h-[22px] w-3.5 rounded border border-[#3a3a42] bg-[#1b1b20] p-0.5">
        <span className="flex flex-1 items-center justify-center rounded-[2px] bg-[#050507] text-[7px] font-bold text-btc">₿</span>
      </span>
    </span>
  );
}

/** Bottom-right dock: the vault's hardware wallets (watch-only) and a shortcut to connect one. */
export function DeviceDock({ devices, vaultId }: { devices: Device[]; vaultId: string }) {
  const [open, setOpen] = useState(false);
  const has = devices.length > 0;
  const first = devices[0];
  const size = open ? "w-[320px] rounded-[20px]" : has ? "w-[220px] h-11 rounded-[22px]" : "w-[150px] h-9 rounded-[18px]";

  return (
    <>
      {open && <div className="fixed inset-0 z-[60]" onClick={() => setOpen(false)} aria-hidden />}
      <div
        className={`fixed bottom-6 right-6 z-[61] overflow-hidden border border-[#2a2a31] backdrop-blur-md transition-all duration-[380ms] ${size} ${
          open ? "bg-[#121215] shadow-[0_24px_60px_rgba(0,0,0,.65)]" : "bg-[rgba(18,18,21,0.94)] shadow-[0_10px_30px_rgba(0,0,0,.5)]"
        }`}
        style={{ transitionTimingFunction: "cubic-bezier(.2,.8,.2,1)" }}
      >
        {!open ? (
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-expanded="false"
            aria-label={has ? `Hardware wallets: ${devices.length}` : "No hardware wallet connected"}
            className="flex h-full w-full items-center gap-2.5 whitespace-nowrap pl-3 pr-3.5"
          >
            <TinyDevice />
            {has ? (
              <>
                <span className="truncate font-brand text-[13px] tracking-[-0.01em]">{devices.length === 1 ? first.name : `${devices.length} wallets`}</span>
                <span className={`cap flex items-center gap-[5px] text-[9px] ${first.synced ? "text-ok" : "text-subtle"}`}>
                  <span className={`h-1.5 w-1.5 rounded-[2px] ${first.synced ? "bg-ok" : "border border-faint"}`} />
                  Watching
                </span>
              </>
            ) : (
              <span className="cap text-[9px] text-subtle">No device</span>
            )}
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#8E8E99" strokeWidth="2.4" aria-hidden className="ml-auto flex-none">
              <path d="M6 15l6-6 6 6" />
            </svg>
          </button>
        ) : (
          <div className="flex flex-col gap-3 p-3.5" style={{ animation: "ifade .28s cubic-bezier(.2,.8,.2,1) .08s both" }}>
            <div className="flex items-center justify-between">
              <span className="cap text-[10px] text-subtle">Hardware wallets</span>
              <button type="button" onClick={() => setOpen(false)} aria-label="Collapse" className="grid h-[26px] w-[26px] place-items-center rounded-[7px] bg-[#1a1a20] text-muted">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden>
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </button>
            </div>
            {has ? (
              <ul className="flex flex-col gap-2">
                {devices.map((d) => (
                  <li key={d.id} className="flex items-center gap-3 rounded-xl border border-line bg-well px-3 py-2.5">
                    <TinyDevice />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-semibold">{d.name}</span>
                      <span className="text-[11px] text-subtle">{d.synced ? `Synced ${d.synced}` : "Not synced yet"}</span>
                    </span>
                    <span className="tnum text-xs">{btc(d.balance_sats, 4)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[13px] leading-relaxed text-subtle">Connect a Trezor or Ledger to watch it here. BitOne only reads its public key.</p>
            )}
            <div className="flex gap-2">
              <Link href={`/vaults/${vaultId}/connect`} onClick={() => setOpen(false)} className="cap flex h-[38px] flex-1 items-center justify-center rounded-[10px] bg-btc text-[10px] font-semibold text-ink">
                Connect device
              </Link>
              {has && (
                <Link href={`/vaults/${vaultId}/wallets`} onClick={() => setOpen(false)} className="cap grid h-[38px] place-items-center rounded-[10px] border border-[#2a2a31] px-3.5 text-[10px] text-muted">
                  Manage
                </Link>
              )}
            </div>
          </div>
        )}
      </div>
    </>
  );
}
