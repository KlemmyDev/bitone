"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { ScoreFactor } from "@/lib/api";
import { Spinner } from "./ui";

const CX = 92;
const R = 76;
const GAP = 7;
const SPAN = 270 - GAP * 5;

const pt = (deg: number) => {
  const t = (deg * Math.PI) / 180;
  return `${(CX + R * Math.cos(t)).toFixed(2)} ${(CX + R * Math.sin(t)).toFixed(2)}`;
};
const arc = (d0: number, d1: number) =>
  `M${pt(d0)} A${R} ${R} 0 ${d1 - d0 > 180 ? 1 : 0} 1 ${pt(d1 - 0.001 > d0 ? d1 : d0 + 0.01)}`;

const ROW_LABEL = "flex w-full items-center gap-2.5 rounded-[10px] px-2 py-[7px] text-left transition-colors";

export function SecurityScore({
  factors: initial,
  trend,
  sweepHref,
}: {
  factors: ScoreFactor[];
  trend: number;
  sweepHref: string;
}) {
  const [factors, setFactors] = useState(initial);
  const firstGap = initial.findIndex((f) => f.action === "seed_check" && f.earned < f.max);
  const [sel, setSel] = useState(firstGap >= 0 ? firstGap : 0);
  const [busy, setBusy] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const score = factors.reduce((a, f) => a + f.earned, 0);
  const word = score >= 90 ? "Strong" : score >= 75 ? "Good" : "Needs work";
  const strong = score >= 90;
  const f = factors[sel];
  const full = f.earned === f.max;
  const seedDone = f.action === "seed_check" && full;

  const widths = factors.map((x) => (SPAN * x.max) / 100);
  const segs = factors.map((x, i) => {
    const start = 135 + widths.slice(0, i).reduce((a, w) => a + w + GAP, 0);
    const g = widths[i];
    return { track: arc(start, start + g), earned: arc(start, start + (g * x.earned) / x.max), i, full: x.earned === x.max };
  });

  const startSeedCheck = () => {
    if (busy) return;
    setBusy(true);
    // Simulated until the on-device backup check flow exists.
    timer.current = window.setTimeout(() => {
      setBusy(false);
      setFactors((fs) => fs.map((x) => (x.action === "seed_check" ? { ...x, earned: x.max } : x)));
    }, 1400);
  };

  return (
    <div className="flex flex-[1.5_1_460px] flex-col gap-[18px] rounded-[20px] border border-line bg-panel p-6">
      <div className="flex items-center justify-between gap-2.5">
        <span className="cap text-[10px] text-subtle">Security score</span>
        <span className="cap rounded-md bg-ok-soft px-2 py-1 text-[9px] text-ok">▲ {trend} this month</span>
      </div>
      <div className="flex flex-wrap items-center gap-[22px]">
        <div className="relative h-[184px] w-[184px] flex-none">
          <svg viewBox="0 0 184 184" width="184" height="184" role="img" aria-label={`Security score ${score} out of 100`} className="absolute inset-0 overflow-visible">
            <circle cx="92" cy="92" r="62" fill="#0B0B0E" stroke="#18181D" strokeWidth="1" />
            {segs.map((s) => (
              <path key={`t${s.i}`} d={s.track} fill="none" stroke="#1C1C21" strokeWidth="12" />
            ))}
            {segs.map((s) => {
              const on = s.i === sel;
              return (
                <path
                  key={`e${s.i}`}
                  d={s.earned}
                  fill="none"
                  pathLength={100}
                  strokeDasharray="100"
                  stroke={s.full ? "#4ADE80" : "#F7931A"}
                  strokeWidth={on ? 16 : 12}
                  opacity={on ? 1 : 0.55}
                  style={{
                    transition: "d .6s cubic-bezier(.2,.8,.2,1), stroke .4s, stroke-width .3s cubic-bezier(.2,.8,.2,1), opacity .25s",
                    animation: `arcdraw .8s cubic-bezier(.2,.8,.2,1) ${0.1 + s.i * 0.08}s both`,
                    filter: on ? `drop-shadow(0 0 6px ${s.full ? "rgba(74,222,128,.45)" : "rgba(247,147,26,.45)"})` : "none",
                  }}
                />
              );
            })}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2">
            <div className="flex items-baseline gap-0.5">
              <span key={score} className="up font-brand text-[50px] leading-none tracking-[-0.05em]" style={{ animationDuration: ".45s" }}>
                {score}
              </span>
              <span className="tnum text-[11px] text-faint">/100</span>
            </div>
            <span
              className="cap rounded-full border px-2.5 py-1 text-[9px] font-semibold tracking-[0.16em]"
              style={{
                color: strong ? "#4ADE80" : "#F7931A",
                background: strong ? "rgba(74,222,128,0.1)" : "rgba(247,147,26,0.1)",
                borderColor: strong ? "rgba(74,222,128,0.25)" : "rgba(247,147,26,0.3)",
              }}
            >
              {word}
            </span>
          </div>
        </div>
        <div className="flex min-w-0 flex-[1_1_200px] flex-col gap-1">
          {factors.map((x, i) => {
            const on = i === sel;
            const xFull = x.earned === x.max;
            const color = xFull ? "#4ADE80" : "#F7931A";
            return (
              <button
                key={x.name}
                type="button"
                aria-pressed={on}
                onClick={() => setSel(i)}
                className={`${ROW_LABEL} ${on ? "bg-[#17171c] shadow-[inset_0_0_0_1px_#2a2a31]" : "hover:bg-[#131317]"}`}
              >
                <span
                  aria-hidden
                  className="grid h-[26px] w-[26px] flex-none place-items-center rounded-lg text-xs font-bold"
                  style={{ background: xFull ? "#0F1A13" : "#1C150C", color }}
                >
                  {x.glyph}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-[5px]">
                  <span className="flex justify-between gap-2">
                    <span className="truncate text-[13px] font-semibold">{x.name}</span>
                    <span className="tnum text-[11px] text-subtle">
                      {x.earned}/{x.max}
                    </span>
                  </span>
                  <span className="flex gap-0.5" aria-hidden>
                    {Array.from({ length: x.max / 2 }, (_, k) => (
                      <span
                        key={k}
                        className="h-1 flex-1 rounded-[2px]"
                        style={{ background: k < x.earned / 2 ? color : "#1D1D22", transition: `background .35s ease ${k * 0.04}s` }}
                      />
                    ))}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <div
        className="flex h-[86px] items-center gap-3.5 rounded-[14px] border px-4 py-3.5 transition-colors duration-300"
        style={{ background: full ? "#0D1510" : "#17110A", borderColor: full ? "#1F4D33" : "#3A2810" }}
      >
        <span
          aria-hidden
          className="tnum grid h-[38px] w-[38px] flex-none place-items-center rounded-[10px] text-[13px] font-semibold text-ink transition-colors"
          style={{ background: full ? "#4ADE80" : "#F7931A" }}
        >
          {full ? "✓" : `+${f.max - f.earned}`}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">{seedDone ? "Seed backup verified" : f.tip_title}</div>
          <div className="mt-1 line-clamp-2 text-[13px] leading-normal text-muted">
            {seedDone ? "Checked just now. Next check due in 90 days." : f.tip_body}
          </div>
        </div>
        <div className="flex w-[136px] flex-none justify-end">
          {f.action && !full ? (
            f.action === "sweep" ? (
              <Link href={sweepHref} className="cap flex h-[38px] w-full items-center justify-center rounded-[10px] bg-btc px-3 font-semibold text-ink hover:bg-[#ffa33a]">
                {f.action_label}
              </Link>
            ) : (
              <button type="button" onClick={startSeedCheck} className="cap flex h-[38px] w-full items-center justify-center gap-2 rounded-[10px] bg-btc px-3 font-semibold text-ink hover:bg-[#ffa33a]">
                {busy && <Spinner />}
                {busy ? "Checking" : f.action_label}
              </button>
            )
          ) : (
            <span
              className="cap flex h-[38px] w-full items-center justify-center rounded-[10px] border text-[10px]"
              style={{ color: full ? "#4ADE80" : "#F7931A", borderColor: full ? "#1F4D33" : "#5C3A12" }}
            >
              {full ? "All good" : "Review soon"}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
