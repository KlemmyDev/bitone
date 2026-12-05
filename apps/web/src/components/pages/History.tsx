"use client";

import { useMemo, useState } from "react";
import type { History } from "@/lib/api";
import { Card, CardTitle, PageHeader } from "../ui";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const RANGES = [
  { label: "1M", days: 30 },
  { label: "3M", days: 90 },
  { label: "1Y", days: 365 },
  { label: "All", days: 730 },
];
const RAMP = ["#1A1A1F", "#4A2C0B", "#7A4510", "#B0620F", "#E0820E"];
const P = 40; // chart points
const B = 12; // flow buckets

const toBtc = (s: number) => s / 1e8;
const f4 = (b: number) => b.toFixed(4);
const signed = (b: number) => (b >= 0 ? "+" : "−") + Math.abs(b).toFixed(4);

export function HistoryView({ history: h }: { history: History }) {
  const [r, setR] = useState(2);
  const [hi, setHi] = useState<number | null>(null);
  const [hb, setHb] = useState<number | null>(null);
  const [table, setTable] = useState(false);

  const N = h.self_sats.length;
  const end = useMemo(() => new Date(h.end_date + "T00:00:00Z"), [h.end_date]);
  const date = (d: number) => {
    const t = new Date(end);
    t.setUTCDate(t.getUTCDate() - (N - 1 - d));
    return t;
  };
  const fmt = (d: number, long = false) => {
    const t = date(d);
    const base = `${t.getUTCDate()} ${MONTHS[t.getUTCMonth()]}`;
    return long ? `${base} ${String(t.getUTCFullYear()).slice(2)}` : base;
  };

  const self = (d: number) => toBtc(h.self_sats[d]);
  const ex = (d: number) => toBtc(h.exchange_sats[d]);
  const tot = (d: number) => self(d) + ex(d);
  const inflow = (d: number) => toBtc(h.dca_sats[d] + h.buy_sats[d] + h.received_sats[d]);
  const outflow = (d: number) => toBtc(h.sent_sats[d] + h.fee_sats[d]);
  const sum = (f: (d: number) => number, a: number, b: number) => {
    let x = 0;
    for (let i = a; i < b; i++) x += f(i);
    return x;
  };

  const span = RANGES[r].days;
  const start = N - span;
  const idx = Array.from({ length: P }, (_, i) => start + Math.round((i * (span - 1)) / (P - 1)));
  const top = Math.ceil(Math.max(...idx.map(tot)) * 4) / 4 || 1;
  const X = (i: number) => ((i / (P - 1)) * 1000).toFixed(1);
  const Y = (v: number) => (280 - (v / top) * 280).toFixed(1);
  const selfPts = idx.map((d, i) => `${X(i)},${Y(self(d))}`);
  const totPts = idx.map((d, i) => `${X(i)},${Y(tot(d))}`);

  const kIn = sum(inflow, start, N);
  const kOut = sum(outflow, start, N);
  const bs = span / B;
  const buckets = Array.from({ length: B }, (_, i) => {
    const f = start + Math.round(i * bs);
    const t = start + Math.round((i + 1) * bs);
    return { f, t, i: sum(inflow, f, t), o: sum(outflow, f, t) };
  });
  const bmax = Math.max(...buckets.map((b) => Math.max(b.i, b.o))) || 1;
  const sweeps = h.sweep_sats.slice(start).filter((v) => v > 0);

  const ins = [
    ["Weekly DCA", sum((d) => toBtc(h.dca_sats[d]), start, N)],
    ["One-off buys", sum((d) => toBtc(h.buy_sats[d]), start, N)],
    ["Received", sum((d) => toBtc(h.received_sats[d]), start, N)],
  ] as const;
  const outs = [
    ["Sent", sum((d) => toBtc(h.sent_sats[d]), start, N)],
    ["Network fees", sum((d) => toBtc(h.fee_sats[d]), start, N)],
  ] as const;

  // Stacking calendar: last 26 weeks of buys.
  const calStart = N - 182;
  const buySats = (d: number) => h.dca_sats[d] + h.buy_sats[d];
  const cells = Array.from({ length: 182 }, (_, k) => {
    const d = calStart + k;
    const v = toBtc(buySats(d));
    const lv = v === 0 ? 0 : v < 0.005 ? 1 : v < 0.012 ? 2 : v < 0.025 ? 3 : 4;
    return { d, v, lv };
  });
  const buyDays = cells.filter((c) => c.v > 0).length;
  let streak = 0;
  let cur = 0;
  for (let w = calStart; w < N; w += 7) {
    if (sum((d) => buySats(d), w, Math.min(N, w + 7)) > 0) streak = Math.max(streak, ++cur);
    else cur = 0;
  }
  const stackedSats = sum((d) => buySats(d), calStart, N);

  const hd = hi === null ? null : idx[hi];
  const pct = hi === null ? 0 : (hi / (P - 1)) * 100;
  const hbk = hb === null ? null : buckets[hb];

  return (
    <div className="pagein flex flex-col gap-[18px]">
      <PageHeader
        crumb="Balance over time"
        title="History"
        actions={
          <>
            <span className="cap rounded-md border border-dashed border-[#2a2a31] px-2 py-1 text-[10px] text-subtle">Sample data</span>
            <div className="relative flex rounded-[10px] border border-line bg-[#15151a] p-1">
              <span
                aria-hidden
                className="absolute left-1 top-1 h-[calc(100%-8px)] w-14 rounded-[7px] bg-fg transition-transform duration-300"
                style={{ transform: `translateX(${r * 56}px)` }}
              />
              {RANGES.map((x, i) => (
                <button
                  key={x.label}
                  type="button"
                  aria-pressed={r === i}
                  onClick={() => {
                    setR(i);
                    setHi(null);
                    setHb(null);
                  }}
                  className={`cap relative z-10 w-14 py-2 font-semibold transition-colors ${r === i ? "text-ink" : "text-subtle"}`}
                >
                  {x.label}
                </button>
              ))}
            </div>
          </>
        }
      />

      <section className="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-3.5">
        {[
          ["Balance now", `${f4(tot(N - 1))} ₿`, null],
          [`Net change · ${RANGES[r].label}`, `${signed(tot(N - 1) - tot(start))} ₿`, null],
          ["Inflows", `+${f4(kIn)} ₿`, "#3D95DE"],
          ["Outflows", `−${f4(kOut)} ₿`, "#D9705A"],
        ].map(([label, value, dot]) => (
          <div key={label} className="rounded-[14px] border border-line bg-panel px-5 py-[18px]">
            <div className="cap flex items-center gap-2 text-[10px] text-subtle">
              {dot && <span className="h-2 w-2 rounded-sm" style={{ background: dot }} />}
              {label}
            </div>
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
          <div className="tnum flex h-[280px] w-9 flex-col justify-between text-right text-[10px] text-faint">
            <span>{top.toFixed(2)}</span>
            <span>{(top / 2).toFixed(2)}</span>
            <span>0</span>
          </div>
          <div
            className="relative h-[280px] flex-1"
            onMouseMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const i = Math.max(0, Math.min(P - 1, Math.round(((e.clientX - rect.left) / rect.width) * (P - 1))));
              if (i !== hi) setHi(i);
            }}
            onMouseLeave={() => setHi(null)}
          >
            <div className="absolute inset-x-0 top-0 border-t border-[#19191e]" />
            <div className="absolute inset-x-0 top-1/2 border-t border-[#19191e]" />
            <svg
              viewBox="0 0 1000 280"
              preserveAspectRatio="none"
              role="img"
              aria-label="Stacked area chart of self-custody and exchange balances over the selected range"
              className="absolute inset-0 h-full w-full overflow-visible"
            >
              <path d={`M${totPts.join(" L")} L${[...selfPts].reverse().join(" L")} Z`} fill="#7C7CF0" fillOpacity="0.28" />
              <path d={`M0,280 L${selfPts.join(" L")} L1000,280 Z`} fill="#E0820E" fillOpacity="0.26" />
              <path d={`M${totPts.join(" L")}`} fill="none" stroke="#7C7CF0" strokeWidth="2" vectorEffect="non-scaling-stroke" />
              <path d={`M${selfPts.join(" L")}`} fill="none" stroke="#E0820E" strokeWidth="2" vectorEffect="non-scaling-stroke" />
            </svg>
            {hd !== null && (
              <>
                <div className="pointer-events-none absolute inset-y-0 border-l border-[#3a3a42]" style={{ left: `${pct}%` }} />
                {[tot(hd), self(hd)].map((v, k) => (
                  <span
                    key={k}
                    className="pointer-events-none absolute -ml-[5px] -mt-[5px] h-2.5 w-2.5 rounded-full shadow-[0_0_0_2px_#101013]"
                    style={{ left: `${pct}%`, top: 280 - (v / top) * 280, background: k ? "#E0820E" : "#7C7CF0" }}
                  />
                ))}
                <div
                  className="pointer-events-none absolute top-2 z-10 min-w-[200px] rounded-xl border border-[#2a2a31] bg-[#18181d] px-3.5 py-3 text-[13px] shadow-2xl"
                  style={pct > 60 ? { right: `calc(${100 - pct}% + 14px)` } : { left: `calc(${pct}% + 14px)` }}
                >
                  <div className="cap mb-2 text-[10px] text-subtle">{fmt(hd, true)}</div>
                  <div className="flex justify-between gap-[18px]"><span>Self-custody</span><span className="tnum">{f4(self(hd))}</span></div>
                  <div className="mt-1 flex justify-between gap-[18px]"><span>Exchanges</span><span className="tnum">{f4(ex(hd))}</span></div>
                  <div className="mt-2 flex justify-between gap-[18px] border-t border-[#2a2a31] pt-2 font-semibold"><span>Total</span><span className="tnum">{f4(tot(hd))} ₿</span></div>
                </div>
              </>
            )}
          </div>
        </div>
        <div className="tnum ml-12 mt-2.5 flex justify-between text-[10px] text-faint">
          <span>{fmt(start, true)}</span>
          <span>{fmt(start + Math.floor(span / 2), true)}</span>
          <span>{fmt(N - 1, true)}</span>
        </div>
      </Card>

      <section className="flex flex-wrap gap-[18px]">
        <Card className="min-w-0 flex-[3_1_540px]">
          <CardTitle
            action={
              <div className="flex items-center gap-4">
                <div className="cap flex gap-3.5 text-[10px] text-muted">
                  <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[#3D95DE]" />In</span>
                  <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[#D9705A]" />Out</span>
                </div>
                <div className="flex rounded-lg bg-[#15151a] p-[3px]">
                  {["Chart", "Table"].map((t, i) => (
                    <button
                      key={t}
                      type="button"
                      aria-pressed={table === !!i}
                      onClick={() => setTable(!!i)}
                      className={`cap rounded-md px-2.5 py-1.5 text-[10px] transition-all ${table === !!i ? "bg-fg text-ink" : "text-subtle"}`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
            }
          >
            Inflows &amp; outflows
          </CardTitle>
          {!table ? (
            <>
              <div className="relative flex h-60 gap-0.5" onMouseLeave={() => setHb(null)}>
                <div className="absolute inset-x-0 top-1/2 border-t border-[#2a2a31]" />
                {buckets.map((b, i) => (
                  <div
                    key={i}
                    onMouseEnter={() => setHb(i)}
                    className={`flex h-full flex-1 flex-col rounded-md transition-colors ${hb === i ? "bg-[#16161b]" : ""}`}
                  >
                    <div className="flex h-1/2 items-end justify-center">
                      <div className="mb-px w-[62%] max-w-[34px] rounded-t bg-[#3D95DE] transition-[height] duration-500" style={{ height: `${(b.i / bmax) * 96}%` }} />
                    </div>
                    <div className="flex h-1/2 items-start justify-center">
                      <div className="mt-px w-[62%] max-w-[34px] rounded-b bg-[#D9705A] transition-[height] duration-500" style={{ height: `${(b.o / bmax) * 96}%` }} />
                    </div>
                  </div>
                ))}
                {hbk && hb !== null && (
                  <div
                    className="pointer-events-none absolute top-1 z-10 min-w-[170px] rounded-xl border border-[#2a2a31] bg-[#18181d] px-3.5 py-3 text-[13px] shadow-2xl"
                    style={hb > 7 ? { right: `calc(${((B - hb) / B) * 100}% + 6px)` } : { left: `calc(${((hb + 1) / B) * 100}% + 6px)` }}
                  >
                    <div className="cap mb-2 text-[10px] text-subtle">{fmt(hbk.f)} – {fmt(hbk.t - 1)}</div>
                    <div className="flex justify-between gap-4"><span>In</span><span className="tnum">+{f4(hbk.i)}</span></div>
                    <div className="mt-1 flex justify-between gap-4"><span>Out</span><span className="tnum">−{f4(hbk.o)}</span></div>
                    <div className="mt-2 flex justify-between gap-4 border-t border-[#2a2a31] pt-2 font-semibold"><span>Net</span><span className="tnum">{signed(hbk.i - hbk.o)}</span></div>
                  </div>
                )}
              </div>
              <div className="tnum mt-2.5 flex justify-between text-[10px] text-faint">
                <span>{fmt(start, true)}</span>
                <span>{fmt(N - 1, true)}</span>
              </div>
            </>
          ) : (
            <div className="max-h-[270px] overflow-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="cap text-left text-[10px] text-subtle">
                    <th className="py-2 font-medium">Period</th>
                    <th className="text-right font-medium">In ₿</th>
                    <th className="text-right font-medium">Out ₿</th>
                    <th className="text-right font-medium">Net ₿</th>
                  </tr>
                </thead>
                <tbody>
                  {buckets.map((b, i) => (
                    <tr key={i} className="tnum border-t border-[#19191e] text-xs">
                      <td className="py-2 font-sans">{fmt(b.f)} – {fmt(b.t - 1)}</td>
                      <td className="text-right">+{f4(b.i)}</td>
                      <td className="text-right">−{f4(b.o)}</td>
                      <td className="text-right">{signed(b.i - b.o)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card className="flex flex-[2_1_360px] flex-col gap-4">
          {[
            ["Where it came from", ins, "#3D95DE"],
            ["Where it went", outs, "#D9705A"],
          ].map(([title, list, color]) => {
            const items = list as readonly (readonly [string, number])[];
            const m = Math.max(...items.map((c) => c[1])) || 1;
            return (
              <div key={title as string} className="flex flex-col gap-4">
                <h2 className="text-[13px] font-bold uppercase tracking-[0.12em]">{title as string}</h2>
                {items.map(([name, v]) => (
                  <div key={name}>
                    <div className="mb-1.5 flex justify-between"><span>{name}</span><span className="tnum text-[13px]">{f4(v)} ₿</span></div>
                    <div className="h-1.5 rounded-md bg-line">
                      <div className="h-1.5 rounded-md transition-[width] duration-500" style={{ width: `${(v / m) * 100}%`, background: color as string }} />
                    </div>
                  </div>
                ))}
              </div>
            );
          })}
          <div className="mt-auto flex items-center gap-3 rounded-xl border border-line bg-well px-3.5 py-3">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#A5A5AF" strokeWidth="2" aria-hidden className="flex-none">
              <path d="M4 8h14l-3-3M20 16H6l3 3" />
            </svg>
            <span className="text-[13px] text-muted">
              <span className="tnum text-fg">{f4(toBtc(sweeps.reduce((a, b) => a + b, 0)))} ₿</span> moved between your own accounts in {sweeps.length} sweeps. These aren&apos;t counted as inflows or outflows.
            </span>
          </div>
        </Card>
      </section>

      <Card>
        <CardTitle
          action={
            <div className="cap flex items-center gap-1.5 text-[10px] text-subtle">
              Less
              {RAMP.map((c) => <span key={c} className="h-3 w-3 rounded-[3px]" style={{ background: c }} />)}
              More
            </div>
          }
        >
          Stacking calendar · last 26 weeks
        </CardTitle>
        <div className="overflow-x-auto">
          <div className="grid min-w-min grid-flow-col grid-rows-[repeat(7,14px)] gap-1 [grid-auto-columns:14px]">
            {cells.map((c) => (
              <span
                key={c.d}
                title={`${fmt(c.d)} · ${c.v ? c.v.toFixed(5) + " ₿" : "no buy"}`}
                className="h-3.5 w-3.5 rounded-[3px]"
                style={{ background: RAMP[c.lv] }}
              />
            ))}
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-7 text-[13px] text-muted">
          <span><span className="tnum text-fg">{buyDays}</span> buy days</span>
          <span>Longest weekly streak <span className="tnum text-fg">{streak} wks</span></span>
          <span>Stacked <span className="tnum text-fg">{stackedSats.toLocaleString("en-AU")}</span> sats</span>
        </div>
      </Card>
    </div>
  );
}
