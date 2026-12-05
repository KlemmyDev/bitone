"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Device } from "@/lib/api";
import { btc } from "@/lib/format";
import { PageHeader, Spinner, btnClass } from "../ui";

const MONO: Record<string, { bg: string; fg: string; letter: string }> = {
  trezor: { bg: "#F7931A", fg: "#1F1203", letter: "T" },
  ledger: { bg: "#9D8CF2", fg: "#140F2E", letter: "L" },
};

function DeviceArt({ d }: { d: Device }) {
  const tall = d.form === "tall";
  return (
    <div className="flex-none [perspective:600px]">
      <div
        className={`flex border border-[#33333b] bg-[#1b1b20] shadow-[10px_14px_24px_rgba(0,0,0,.55)] ${
          tall ? "h-[100px] w-16 flex-col rounded-xl p-[7px]" : "h-9 w-[116px] items-center gap-2 rounded-lg px-2 py-[5px]"
        }`}
        style={{ transform: tall ? "rotateY(-18deg) rotateX(6deg)" : "rotateY(-18deg) rotateZ(-6deg)" }}
      >
        <div className={`flex flex-1 items-center justify-center gap-1 rounded border border-line-strong bg-[#050507] ${tall ? "flex-col" : "h-6"}`}>
          <span className="text-sm font-bold text-btc">₿</span>
          <span className="tnum text-[8px] text-[#d4d4da]">{btc(d.balance_sats, 4)}</span>
        </div>
        {!tall && <span className="h-5 w-5 flex-none rounded-full border border-[#3a3a42] bg-line-strong" />}
      </div>
    </div>
  );
}

export function WalletsView({ devices, vaultId }: { devices: Device[]; vaultId: string }) {
  const [verify, setVerify] = useState<Record<string, 0 | 1 | 2>>({});
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const startVerify = (id: string) => {
    if (verify[id] === 1) return;
    setVerify((v) => ({ ...v, [id]: 1 }));
    timers.current.push(window.setTimeout(() => setVerify((v) => ({ ...v, [id]: 2 })), 1800));
  };
  const connectHref = `/vaults/${vaultId}/connect`;

  return (
    <div className="pagein flex flex-col gap-[18px]">
      <PageHeader
        crumb="Vault / Hardware wallets"
        title="Hardware wallets"
        actions={<Link href={connectHref} className={btnClass("primary")}>+ Connect device</Link>}
      />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,380px),1fr))] gap-[18px]">
        {devices.map((d) => {
          const m = MONO[d.id] ?? { bg: "#2a2a31", fg: "#ececef", letter: d.name[0] };
          const vs = verify[d.id] ?? 0;
          return (
            <article key={d.id} className="flex flex-col overflow-hidden rounded-[18px] border border-line bg-panel">
              <div className="flex items-center gap-5 border-b border-line bg-well bg-[radial-gradient(#1c1c22_1px,transparent_1px)] bg-[length:12px_12px] p-[22px]">
                <DeviceArt d={d} />
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <div className="cap flex items-center gap-2 text-[10px]" style={{ color: d.live ? "#4ADE80" : "#A5A5AF" }}>
                    <span className="h-[7px] w-[7px] rounded-sm" style={{ background: d.live ? "#4ADE80" : "#A5A5AF" }} />
                    {d.connection}
                  </div>
                  <div className="flex items-center gap-2.5">
                    <span
                      aria-hidden
                      className="grid h-7 w-7 flex-none place-items-center rounded-lg font-brand text-sm shadow-[inset_0_-2px_0_rgba(0,0,0,0.18)]"
                      style={{ background: m.bg, color: m.fg }}
                    >
                      {m.letter}
                    </span>
                    <span className="font-brand text-xl tracking-[-0.02em]">{d.name}</span>
                  </div>
                  <div className="tnum text-[22px] tracking-[-0.03em]">{btc(d.balance_sats)} <span className="text-btc">₿</span></div>
                </div>
              </div>
              <dl className="grid grid-cols-3 gap-x-[18px] gap-y-3.5 px-[22px] py-5">
                {d.facts.map(([k, v]) => (
                  <div key={k}>
                    <dt className="cap text-[9px] text-faint">{k}</dt>
                    <dd className="mt-1 text-[13px]">{v}</dd>
                  </div>
                ))}
              </dl>
              <ul className="flex flex-col gap-2 px-[22px] pb-[18px]">
                {d.checks.map(([label, ok]) => (
                  <li key={label} className="flex items-center gap-2.5 text-[13px] text-muted">
                    <span
                      aria-hidden
                      className={`grid h-[18px] w-[18px] flex-none place-items-center rounded-[5px] text-[11px] font-bold ${ok ? "bg-ok-soft text-ok" : "bg-btc-soft text-btc"}`}
                    >
                      {ok ? "✓" : "!"}
                    </span>
                    {label}
                  </li>
                ))}
              </ul>
              <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-line px-[22px] py-3.5">
                <button
                  type="button"
                  onClick={() => startVerify(d.id)}
                  className={vs === 2 ? "cap inline-flex items-center gap-2.5 rounded-[10px] border border-ok-line bg-ok-soft px-3.5 py-[11px] text-ok" : btnClass("btc")}
                >
                  {vs === 1 && <Spinner />}
                  {vs === 1 ? "Check device" : vs === 2 ? "✓ Address matches" : "Verify address"}
                </button>
                <button type="button" className={btnClass()}>Sign message</button>
                <button type="button" className={btnClass("ghost", "ml-auto px-1.5")}>Remove</button>
              </div>
            </article>
          );
        })}
        <Link
          href={connectHref}
          className="flex min-h-[300px] flex-col items-center justify-center gap-3.5 rounded-[18px] border border-dashed border-[#3a3a42] p-6 text-center hover:border-btc-line"
        >
          <span className="grid h-[52px] w-[52px] place-items-center rounded-[14px] bg-btc-soft text-[26px] font-semibold text-btc">+</span>
          <span className="text-base font-bold uppercase tracking-[0.04em]">Connect another device</span>
          <span className="max-w-[280px] text-[13px] leading-normal text-subtle">Trezor, Ledger, Coldcard, BitBox. BitOne only ever reads public keys.</span>
        </Link>
      </div>
    </div>
  );
}
