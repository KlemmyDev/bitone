"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { btc } from "@/lib/format";
import { SuccessCheck, Stepper } from "../Stepper";
import { ExchangeLogo } from "../ExchangeLogo";
import { btnClass } from "../ui";

interface Props {
  vaultId: string;
  sources: { id: string; name: string; balance_sats: number }[];
  destinations: { name: string; address: string }[];
  totalSats: number;
  selfSats: number;
}

const PCTS = [["25%", 0.25], ["50%", 0.5], ["Max", 1]] as const;
const FEES = ["Economy", "Standard", "Priority"];

const cardCls = (on: boolean) =>
  `flex items-center gap-3.5 rounded-[14px] border px-5 py-[18px] text-left transition-all duration-300 ${
    on ? "border-btc bg-[#17130d] shadow-[0_0_0_4px_rgba(247,147,26,0.12)]" : "border-line bg-panel hover:border-[#2a2a31]"
  }`;

function Segmented({ options, value, onChange, width }: { options: readonly string[]; value: number; onChange: (i: number) => void; width: number }) {
  return (
    <div className="relative flex rounded-[10px] bg-[#15151a] p-1">
      <span aria-hidden className="absolute left-1 top-1 h-[calc(100%-8px)] rounded-lg bg-fg transition-transform duration-300" style={{ width, transform: `translateX(${value * width}px)` }} />
      {options.map((o, i) => (
        <button
          key={o}
          type="button"
          aria-pressed={value === i}
          onClick={() => onChange(i)}
          className={`cap relative z-10 py-[9px] font-semibold transition-colors ${value === i ? "text-ink" : "text-subtle"}`}
          style={{ width }}
        >
          {o}
        </button>
      ))}
    </div>
  );
}

export function SweepFlow({ vaultId, sources, destinations, totalSats, selfSats }: Props) {
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState<"fwd" | "back">("fwd");
  const [src, setSrc] = useState(0);
  const [pct, setPct] = useState(2);
  const [dst, setDst] = useState(0);
  const [fee, setFee] = useState(1);
  const [tick, setTick] = useState(0);
  const iv = useRef<number | undefined>(undefined);
  useEffect(() => () => clearInterval(iv.current), []);

  const source = sources[src];
  const dest = destinations[dst];
  const amount = Math.floor((source?.balance_sats ?? 0) * PCTS[pct][1]);
  const overview = `/vaults/${vaultId}`;
  const beforePct = (selfSats / totalSats) * 100;
  const afterPct = ((selfSats + amount) / totalSats) * 100;

  const go = (next: number) => {
    clearInterval(iv.current);
    setDir(next >= step ? "fwd" : "back");
    setStep(next);
    setTick(0);
    // Simulated progress until exchange withdrawals and chain tracking are wired up.
    if (next === 2) {
      iv.current = window.setInterval(() => {
        setTick((t) => {
          if (t + 1 >= 12) clearInterval(iv.current);
          return t + 1;
        });
      }, 550);
    }
  };

  if (!source || !dest) {
    return (
      <div className="mx-auto mt-16 max-w-lg rounded-2xl border border-line bg-panel p-7 text-muted">
        You need an exchange and a trusted receive address to sweep.
      </div>
    );
  }

  const phase = tick < 2 ? 0 : tick < 4 ? 1 : tick < 6 ? 2 : 3;
  const confs = Math.max(0, Math.min(6, tick - 6));
  const done = confs >= 6;
  const phases = [
    ["Withdrawal requested", "API · whitelisted"],
    ["Exchange releasing funds", source.name],
    ["Broadcast to network", "txid [TXID]"],
    ["Confirmations", `${confs} / 6`],
  ];
  const enter = dir === "fwd" ? "in-fwd" : "in-back";
  const h1 = "mt-2.5 text-[34px] font-bold uppercase tracking-[0.02em]";

  return (
    <div className="mx-auto flex max-w-[820px] flex-col gap-10 pt-4">
      <Stepper steps={["Amount", "Review", "Sweep", "Done"]} current={step} />

      {step === 0 && (
        <div key="s0" className={`${enter} flex flex-col gap-[26px]`}>
          <div>
            <div className="cap text-btc">Step 01</div>
            <h1 className={h1}>Move bitcoin home</h1>
          </div>
          <div>
            <div className="cap mb-2.5 text-subtle">From</div>
            <div className="grid gap-3 sm:grid-cols-2">
              {sources.map((s, i) => (
                <button key={s.id} type="button" aria-pressed={src === i} onClick={() => setSrc(i)} className={cardCls(src === i)}>
                  <ExchangeLogo id={s.id} name={s.name} size={36} />
                  <span className="flex flex-col gap-1">
                    <span className="font-bold uppercase tracking-[0.04em]">{s.name}</span>
                    <span className="tnum text-xs text-subtle">{btc(s.balance_sats)} ₿ available</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-end justify-between gap-5 rounded-2xl border border-line bg-panel p-6">
            <div>
              <div className="cap text-subtle">Amount</div>
              <div className="tnum mt-2.5 text-[46px] font-medium tracking-[-0.04em]">{btc(amount)} <span className="text-btc">₿</span></div>
            </div>
            <Segmented options={PCTS.map((p) => p[0])} value={pct} onChange={setPct} width={64} />
          </div>
          <div>
            <div className="cap mb-2.5 text-subtle">To · whitelisted only</div>
            <div className="grid gap-3 sm:grid-cols-2">
              {destinations.map((d, i) => (
                <button key={d.address} type="button" aria-pressed={dst === i} onClick={() => setDst(i)} className={cardCls(dst === i)}>
                  <span className="flex flex-col gap-1">
                    <span className="font-bold uppercase tracking-[0.04em]">{d.name}</span>
                    <span className="tnum text-xs text-subtle">{d.address}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-between">
            <Link href={overview} className="cap text-subtle hover:text-fg">Cancel</Link>
            <button type="button" onClick={() => go(1)} className={btnClass("btc", "px-[22px] py-3.5")}>Review →</button>
          </div>
        </div>
      )}

      {step === 1 && (
        <div key="s1" className={`${enter} flex flex-col gap-6`}>
          <div>
            <div className="cap text-btc">Step 02</div>
            <h1 className={h1}>Review sweep</h1>
          </div>
          <div className="overflow-hidden rounded-2xl border border-line bg-panel">
            {[
              ["From", <span key="f" className="font-semibold">{source.name}</span>],
              ["To", <span key="t" className="font-semibold">{dest.name} <span className="tnum font-normal text-subtle">{dest.address}</span></span>],
              ["Amount", <span key="a" className="tnum">{btc(amount)} ₿</span>],
            ].map(([k, v]) => (
              <div key={k as string} className="flex justify-between border-b border-[#19191e] px-[22px] py-[18px]">
                <span className="cap text-subtle">{k}</span>
                {v}
              </div>
            ))}
            <div className="flex flex-wrap items-center justify-between gap-3 px-[22px] py-[18px]">
              <span className="cap text-subtle">Network fee</span>
              <Segmented options={FEES} value={fee} onChange={setFee} width={104} />
            </div>
          </div>
          <div className="flex items-center gap-3 rounded-xl border border-btc-line bg-[#17130d] px-4 py-3.5">
            <span className="h-2 w-2 flex-none rounded-full bg-btc" style={{ animation: "glow 2s infinite" }} />
            <span>The destination address will be shown on your {dest.name} to confirm before the exchange releases funds.</span>
          </div>
          <div className="flex items-center justify-between">
            <button type="button" onClick={() => go(0)} className={btnClass("ghost", "px-0")}>← Back</button>
            <button type="button" onClick={() => go(2)} className={btnClass("btc", "px-[22px] py-3.5")}>Start sweep →</button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div key="s2" className={`${enter} flex flex-col gap-8`}>
          <div>
            <div className="cap text-btc">Step 03</div>
            <h1 className={h1}>Sweep in flight</h1>
          </div>
          <div className="flex items-center gap-[18px] rounded-[20px] border border-line bg-well px-8 py-10">
            <div className="flex w-[120px] flex-none flex-col items-center gap-2.5">
              <ExchangeLogo id={source.id} name={source.name} size={64} />
              <span className="cap text-center text-[10px]">{source.name}</span>
            </div>
            <div className="relative h-6 flex-1">
              <div className="absolute inset-x-0 top-[11px] border-t-2 border-dashed border-[#2a2a31]" />
              {!done &&
                [0, 0.6, 1.2].map((d) => (
                  <span key={d} aria-hidden className="absolute top-1/2 -mt-[5px] h-2.5 w-2.5 rounded-[3px] bg-btc" style={{ animation: `travel 2.1s cubic-bezier(.45,0,.55,1) ${d}s infinite` }} />
                ))}
            </div>
            <div className="flex w-[120px] flex-none flex-col items-center gap-2.5">
              <span className="grid h-16 w-16 place-items-center rounded-[18px] border border-btc bg-[#17130d] text-2xl font-bold text-btc" style={{ animation: "glow 2s infinite" }}>₿</span>
              <span className="cap text-center text-[10px]">{dest.name}</span>
            </div>
          </div>
          <ol className="flex flex-col" aria-live="polite">
            {phases.map(([label, meta], i) => {
              const ok = i < phase || (i === 3 && done);
              const active = i === phase && !ok;
              return (
                <li key={label} className="flex items-center gap-3.5 border-b border-[#19191e] py-3">
                  <span
                    aria-hidden
                    className={`grid h-[22px] w-[22px] flex-none place-items-center rounded-full text-xs font-bold text-ink transition-all ${
                      ok ? "bg-ok" : active ? "animate-spin border-2 border-btc border-t-transparent" : "border border-[#2a2a31]"
                    }`}
                  >
                    {ok ? "✓" : ""}
                  </span>
                  <span className={`transition-colors ${i <= phase ? "text-fg" : "text-[#5e5e68]"} ${active ? "font-semibold" : ""}`}>{label}</span>
                  <span className="tnum ml-auto text-xs text-subtle">{i <= phase ? meta : ""}</span>
                </li>
              );
            })}
          </ol>
          <div className="flex justify-end">
            <button type="button" disabled={!done} onClick={() => go(3)} className={done ? btnClass("btc", "px-[22px] py-3.5") : btnClass("secondary", "px-[22px] py-3.5 text-[#5e5e68]")}>
              View result →
            </button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div key="s3" className={`${enter} flex flex-col items-center gap-[26px] text-center`}>
          <SuccessCheck />
          <div className="up" style={{ animationDelay: ".4s" }}>
            <div className="cap text-ok">6 confirmations</div>
            <h1 className={h1}>{btc(amount)} ₿ is home</h1>
          </div>
          <div className="up flex w-full max-w-[560px] flex-col gap-4 rounded-2xl border border-line bg-panel p-6 text-left" style={{ animationDelay: ".6s" }}>
            <div className="cap text-subtle">Self-custody share</div>
            {[
              ["Before", beforePct, "#5E5E68", ".7s"],
              ["After", afterPct, "#F7931A", "1s"],
            ].map(([label, v, color, delay]) => (
              <div key={label as string}>
                <div className="mb-2 flex justify-between">
                  <span className={`cap text-[10px] ${label === "After" ? "text-fg" : "text-subtle"}`}>{label as string}</span>
                  <span className={`tnum ${label === "After" ? "text-btc" : ""}`}>{(v as number).toFixed(1)}%</span>
                </div>
                <div className="h-2 rounded-lg bg-line">
                  <div className="h-2 origin-left rounded-lg" style={{ width: `${v}%`, background: color as string, animation: `grow .9s cubic-bezier(.2,.8,.2,1) ${delay} both` }} />
                </div>
              </div>
            ))}
          </div>
          <div className="up flex flex-wrap justify-center gap-2.5" style={{ animationDelay: ".9s" }}>
            <button type="button" onClick={() => go(0)} className={btnClass("secondary", "px-5 py-3.5")}>New sweep</button>
            <Link href={overview} className={btnClass("btc", "px-5 py-3.5")}>Back to overview →</Link>
          </div>
        </div>
      )}
    </div>
  );
}
