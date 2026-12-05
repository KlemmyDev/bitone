"use client";

import { useState } from "react";
import type { History } from "@/lib/api";
import { Card, CardTitle, PageHeader } from "../ui";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const RANGES = [
  { label: "1M", days: 30 },
  { label: "3M", days: 90 },
  { label: "1Y", days: 365 },
  { label: "All", days: Infinity },
];
const f4 = (sats: number) => (sats / 1e8).toFixed(4);
const signed = (sats: number) => (sats >= 0 ? "+" : "−") + f4(Math.abs(sats));
const fmtDay = (d: string, long = false) => {
  const [y, m, day] = d.split("-").map(Number);
  return `${day} ${MONTHS[m - 1]}${long ? ` ${String(y).slice(2)}` : ""}`;
};

export function HistoryView({ history }: { history: History }) {
  const [r, setR] = useState(RANGES.length - 1);
  const [hi, setHi] = useState<number | null>(null);
  const all = history.days;

  if (all.length < 2) {
    return (
      <div className="pagein flex flex-col gap-[18px]">
        <PageHeader crumb="Balance over time" title="History" />
        <Card>
          <div className="flex flex-col items-start gap-2 py-6">
            <span className="text-base font-bold uppercase tracking-[0.04em]">History builds up day by day</span>
            <p className="max-w-xl text-[13px] leading-relaxed text-subtle">
              {all.length === 0
                ? "Once a wallet is connected, BitOne records your balances each day and draws them here."
                : "BitOne has today's balances. The chart appears from tomorrow, once there's a second day to compare."}{" "}
              Inflows, outflows and your stacking calendar come from your wallets&apos; transactions, which arrive with wallet sync.
            </p>
          </div>
        </Card>
      </div>
    );
  }

  const days = all.slice(-Math.min(all.length, RANGES[r].days));
  const tot = (i: number) => days[i].self_sats + days[i].exchange_sats;
  const top = Math.max(1, ...days.map((_, i) => tot(i))) * 1.1;
  const X = (i: number) => ((i / (days.length - 1)) * 1000).toFixed(1);
  const Y = (v: number) => (280 - (v / top) * 280).toFixed(1);
  const selfPts = days.map((d, i) => `${X(i)},${Y(d.self_sats)}`);
  const totPts = days.map((_, i) => `${X(i)},${Y(tot(i))}`);
  const net = tot(days.length - 1) - tot(0);
  const pct = hi === null ? 0 : (hi / (days.length - 1)) * 100;

  return (
    <div className="pagein flex flex-col gap-[18px]">
      <PageHeader
        crumb="Balance over time"
        title="History"
        actions={
          <div className="flex rounded-[10px] border border-line bg-[#15151a] p-1">
            {RANGES.map((x, i) => (
              <button
                key={x.label}
                type="button"
                aria-pressed={r === i}
                onClick={() => {
                  setR(i);
                  setHi(null);
                }}
                className={`cap w-14 rounded-[7px] py-2 font-semibold transition-colors ${r === i ? "bg-fg text-ink" : "text-subtle"}`}
              >
                {x.label}
              </button>
            ))}
          </div>
        }
      />
      <section className="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-3.5">
        {[
          ["Balance now", `${f4(tot(days.length - 1))} ₿`],
          [`Change · ${days.length} days`, `${signed(net)} ₿`],
          ["In self-custody", `${f4(days[days.length - 1].self_sats)} ₿`],
          ["On exchanges", `${f4(days[days.length - 1].exchange_sats)} ₿`],
        ].map(([label, value]) => (
          <div key={label} className="rounded-[14px] border border-line bg-panel px-5 py-[18px]">
            <div className="cap text-[10px] text-subtle">{label}</div>
            <div className="tnum mt-2.5 text-[26px] tracking-[-0.03em]">{value}</div>
          </div>
        ))}
      </section>
      <Card>
        <CardTitle
          action={
            <div className="cap flex gap-[18px] text-[10px] text-muted">
              <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm bg-[#E0820E]" />Self-custody</span>
              <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm bg-[#7C7CF0]" />On exchanges</span>
            </div>
          }
        >
          Holdings by custody
        </CardTitle>
        <div className="flex gap-3">
          <div className="tnum flex h-[280px] w-12 flex-col justify-between text-right text-[10px] text-faint">
            <span>{f4(top)}</span>
            <span>{f4(top / 2)}</span>
            <span>0</span>
          </div>
          <div
            className="relative h-[280px] flex-1"
            onMouseMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              setHi(Math.max(0, Math.min(days.length - 1, Math.round(((e.clientX - rect.left) / rect.width) * (days.length - 1)))));
            }}
            onMouseLeave={() => setHi(null)}
          >
            <div className="absolute inset-x-0 top-1/2 border-t border-[#19191e]" />
            <svg viewBox="0 0 1000 280" preserveAspectRatio="none" role="img" aria-label="Self-custody and exchange balances by day" className="absolute inset-0 h-full w-full overflow-visible">
              <path d={`M${totPts.join(" L")} L${[...selfPts].reverse().join(" L")} Z`} fill="#7C7CF0" fillOpacity="0.28" />
              <path d={`M0,280 L${selfPts.join(" L")} L1000,280 Z`} fill="#E0820E" fillOpacity="0.26" />
              <path d={`M${totPts.join(" L")}`} fill="none" stroke="#7C7CF0" strokeWidth="2" vectorEffect="non-scaling-stroke" />
              <path d={`M${selfPts.join(" L")}`} fill="none" stroke="#E0820E" strokeWidth="2" vectorEffect="non-scaling-stroke" />
            </svg>
            {hi !== null && (
              <>
                <div className="pointer-events-none absolute inset-y-0 border-l border-[#3a3a42]" style={{ left: `${pct}%` }} />
                <div
                  className="pointer-events-none absolute top-2 z-10 min-w-[200px] rounded-xl border border-[#2a2a31] bg-[#18181d] px-3.5 py-3 text-[13px] shadow-2xl"
                  style={pct > 60 ? { right: `calc(${100 - pct}% + 14px)` } : { left: `calc(${pct}% + 14px)` }}
                >
                  <div className="cap mb-2 text-[10px] text-subtle">{fmtDay(days[hi].day, true)}</div>
                  <div className="flex justify-between gap-[18px]"><span>Self-custody</span><span className="tnum">{f4(days[hi].self_sats)}</span></div>
                  <div className="mt-1 flex justify-between gap-[18px]"><span>Exchanges</span><span className="tnum">{f4(days[hi].exchange_sats)}</span></div>
                  <div className="mt-2 flex justify-between gap-[18px] border-t border-[#2a2a31] pt-2 font-semibold"><span>Total</span><span className="tnum">{f4(tot(hi))} ₿</span></div>
                </div>
              </>
            )}
          </div>
        </div>
        <div className="tnum ml-[60px] mt-2.5 flex justify-between text-[10px] text-faint">
          <span>{fmtDay(days[0].day, true)}</span>
          <span>{fmtDay(days[days.length - 1].day, true)}</span>
        </div>
      </Card>
      <p className="text-xs text-faint">Inflows, outflows and the stacking calendar arrive with wallet transactions in the next beta.</p>
    </div>
  );
}
