"use client";

import Link from "next/link";
import { useState } from "react";
import type { Device } from "@/lib/api";
import { btc } from "@/lib/format";

function DockDevice({ d }: { d: Device }) {
  const tall = d.form === "tall";
  return (
    <div className="relative flex h-[170px] items-center justify-center overflow-hidden rounded-xl bg-[#0a0a0d] bg-[radial-gradient(#1c1c22_1px,transparent_1px)] bg-[length:12px_12px]">
      <div aria-hidden className="absolute bottom-2 left-1/2 -ml-[55px] h-3.5 w-[110px] rounded-full bg-black blur-md" />
      <div style={{ animation: "bob 4s ease-in-out infinite" }}>
        {tall ? (
          <div className="flex h-[117px] w-[75px] flex-col gap-1.5 rounded-xl border border-[#33333b] bg-[#1b1b20] p-2 shadow-[8px_14px_24px_rgba(0,0,0,.55)]" style={{ transform: "rotateY(-16deg) rotateX(6deg)" }}>
            <div className="flex flex-1 flex-col items-center justify-center gap-1 rounded-md border border-line-strong bg-[#050507]">
              <span className="text-lg font-bold text-btc">₿</span>
              <span className="tnum text-[8px] text-[#d4d4da]">{btc(d.balance_sats, 4)}</span>
              <span className="tnum text-[5px] tracking-[0.1em] text-subtle">HOLD TO CONFIRM</span>
            </div>
            <div className="h-1 w-6 self-center rounded-sm bg-[#33333b]" />
          </div>
        ) : (
          <div className="flex h-[47px] w-[160px] items-center gap-2 rounded-[10px] border border-[#33333b] bg-[#1b1b20] px-2.5 py-2 shadow-[8px_14px_24px_rgba(0,0,0,.55)]" style={{ transform: "rotateZ(-8deg)" }}>
            <div className="flex h-[30px] flex-1 items-center justify-center gap-1.5 rounded-[5px] border border-line-strong bg-[#050507]">
              <span className="text-[13px] font-bold text-btc">₿</span>
              <span className="tnum text-[9px] text-[#d4d4da]">{btc(d.balance_sats, 4)}</span>
            </div>
            <div className="h-6 w-6 rounded-full border border-[#3a3a42] bg-line-strong" />
          </div>
        )}
      </div>
    </div>
  );
}

function TinyDevice() {
  return (
    <span className="flex flex-none [perspective:200px]" aria-hidden>
      <span className="flex h-[22px] w-3.5 rounded border border-[#3a3a42] bg-[#1b1b20] p-0.5">
        <span className="flex flex-1 items-center justify-center rounded-[2px] bg-[#050507] text-[7px] font-bold text-btc">₿</span>
      </span>
    </span>
  );
}

export function DeviceDock({ devices, vaultId }: { devices: Device[]; vaultId: string }) {
  const [open, setOpen] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(devices.find((d) => d.live)?.id ?? devices[0]?.id ?? null);
  const active = devices.find((d) => d.id === activeId) ?? null;
  const connected = !!active;
  const size = open ? (connected ? "w-[340px] h-[318px] rounded-[20px]" : "w-[320px] h-[136px] rounded-[20px]") : connected ? "w-[208px] h-11 rounded-[22px]" : "w-[124px] h-9 rounded-[18px]";
  const script = active?.facts.find(([k]) => k === "Script")?.[1];
  const account = active?.facts.find(([k]) => k === "Account")?.[1];

  return (
    <>
      {open && <div className="fixed inset-0 z-[60]" onClick={() => setOpen(false)} aria-hidden />}
      <div
        className={`fixed bottom-6 right-6 z-[61] overflow-hidden border border-[#2a2a31] backdrop-blur-md transition-all duration-[380ms] ${size} ${
          open ? "bg-[#121215] shadow-[0_24px_60px_rgba(0,0,0,.65)]" : "bg-[rgba(18,18,21,0.94)] shadow-[0_10px_30px_rgba(0,0,0,.5)]"
        }`}
        style={{ transitionTimingFunction: "cubic-bezier(.2,.8,.2,1)" }}
      >
        {!open && connected && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-expanded="false"
            aria-label={`Active device ${active.name}`}
            className="flex h-full w-full items-center gap-2.5 whitespace-nowrap pl-3 pr-3.5"
            style={{ animation: "ifade .28s cubic-bezier(.2,.8,.2,1) .08s both" }}
          >
            <TinyDevice />
            <span className="font-brand text-[13px] tracking-[-0.01em]">{active.name}</span>
            <span className="cap flex items-center gap-[5px] text-[9px] text-ok">
              <span className="h-1.5 w-1.5 rounded-[2px] bg-ok" style={{ animation: "pulse 2s ease-in-out infinite" }} />
              Live
            </span>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#8E8E99" strokeWidth="2.4" aria-hidden className="ml-auto">
              <path d="M6 15l6-6 6 6" />
            </svg>
          </button>
        )}
        {open && connected && (
          <div className="flex flex-col gap-3 p-3.5" style={{ animation: "ifade .28s cubic-bezier(.2,.8,.2,1) .08s both" }}>
            <div className="flex items-center justify-between">
              <span className="cap text-[10px] text-subtle">Active device</span>
              <button type="button" onClick={() => setOpen(false)} aria-label="Collapse" className="grid h-[26px] w-[26px] place-items-center rounded-[7px] bg-[#1a1a20] text-muted">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden>
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </button>
            </div>
            <div className="flex items-center gap-3.5">
              <div className="w-[150px] flex-none">
                <DockDevice d={active} />
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <span className="cap flex items-center gap-1.5 text-[9px] text-ok">
                  <span className="h-1.5 w-1.5 rounded-[2px] bg-ok" />
                  Live
                </span>
                <span className="font-brand text-[17px] tracking-[-0.02em]">{active.name}</span>
                <span className="tnum text-[10px] leading-relaxed text-subtle">
                  {script} · {account}
                  <br />
                  {active.connection}
                </span>
                {devices.length > 1 && (
                  <div className="mt-1 flex gap-0.5 rounded-[9px] bg-[#16161b] p-[3px]">
                    {devices.map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        aria-pressed={d.id === activeId}
                        onClick={() => setActiveId(d.id)}
                        className={`tnum flex-1 rounded-[7px] p-[7px] text-[10px] tracking-[0.14em] ${d.id === activeId ? "bg-fg font-semibold text-ink" : "text-subtle"}`}
                      >
                        {d.name.split(" ")[0].toUpperCase()}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="flex gap-2">
              <Link href={`/vaults/${vaultId}/wallets`} onClick={() => setOpen(false)} className="cap flex h-[38px] flex-1 items-center justify-center rounded-[10px] bg-btc text-[10px] font-semibold text-ink">
                Verify address
              </Link>
              <button
                type="button"
                onClick={() => {
                  setActiveId(null);
                  setOpen(false);
                }}
                className="cap h-[38px] rounded-[10px] border border-[#2a2a31] px-3.5 text-[10px] text-muted"
              >
                Disconnect
              </button>
            </div>
          </div>
        )}
        {!open && !connected && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label="No device connected"
            className="cap flex h-full w-full items-center justify-center gap-[7px] whitespace-nowrap text-[9px] text-subtle"
          >
            <span className="h-1.5 w-1.5 rounded-[2px] border border-faint" />
            No device
          </button>
        )}
        {open && !connected && (
          <div className="flex flex-col gap-3 p-3.5" style={{ animation: "ifade .28s cubic-bezier(.2,.8,.2,1) .08s both" }}>
            <div className="flex items-center gap-3">
              <span className="grid h-[38px] w-[38px] flex-none place-items-center rounded-[10px] border border-dashed border-[#3a3a42]">
                <TinyDevice />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold">No device connected</div>
                <div className="mt-[3px] text-xs text-subtle">Plug in or pair to sign and verify.</div>
              </div>
            </div>
            <div className="flex gap-2">
              <Link href={`/vaults/${vaultId}/connect`} onClick={() => setOpen(false)} className="cap flex h-[38px] flex-1 items-center justify-center rounded-[10px] bg-btc text-[10px] font-semibold text-ink">
                Connect device
              </Link>
              {devices[0] && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveId(devices[0].id);
                    setOpen(false);
                  }}
                  className="cap h-[38px] rounded-[10px] border border-[#2a2a31] px-3 text-[10px] text-muted"
                >
                  Use {devices[0].name.split(" ")[0]}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </>
  );
}
