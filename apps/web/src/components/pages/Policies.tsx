"use client";

import { useEffect, useRef, useState } from "react";
import type { Overview } from "@/lib/api";
import { Spinner, Toggle } from "../ui";

const TEMPLATES = [
  { name: "Auto-sweep", desc: "Move exchange balances home", when: "any exchange balance exceeds", then: "sweep the excess to Trezor Safe 5", unit: "₿", step: 0.01, min: 0.01, max: 0.2, dp: 2, act: "Sweep", series: [0.03, 0.07, 0.04, 0.12, 0.06, 0.02, 0.09], top: 0.2, start: 0.05 },
  { name: "Daily limit", desc: "Cap withdrawals per 24h", when: "withdrawals in 24 hours exceed", then: "block and require a device signature", unit: "₿", step: 0.05, min: 0.05, max: 0.5, dp: 2, act: "Block", series: [0.02, 0.15, 0.05, 0.3, 0.08, 0.01, 0.12], top: 0.5, start: 0.1 },
  { name: "Exposure cap", desc: "Limit % held on exchanges", when: "exchange share of holdings exceeds", then: "alert me and queue a sweep", unit: "%", step: 1, min: 2, max: 25, dp: 0, act: "Alert", series: [6, 8, 7, 14, 9, 5, 11], top: 25, start: 10 },
  { name: "Large move alert", desc: "Flag big single transfers", when: "a single transfer is larger than", then: "pause it for 1 hour and notify me", unit: "₿", step: 0.05, min: 0.05, max: 1, dp: 2, act: "Pause", series: [0.1, 0.02, 0.4, 0.05, 0.3, 0.6, 0.08], top: 1, start: 0.25 },
];
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const OPTIONS = [
  ["Notify me", "Push + email when this rule fires"],
  ["Require device confirmation", "Hardware signature to change or disable"],
];

export function PolicyBuilder({ active }: { active: Overview["protections"] }) {
  const [t, setT] = useState(0);
  const [vals, setVals] = useState(TEMPLATES.map((x) => x.start));
  const [opts, setOpts] = useState([true, true]);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [toast, setToast] = useState(false);
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const T = TEMPLATES[t];
  const v = vals[t];
  const fmt = (x: number) => (T.unit === "%" ? `${x.toFixed(0)}%` : `${x.toFixed(T.dp)} ₿`);
  const bump = (d: number) => {
    setVals((vs) => vs.map((x, i) => (i === t ? Math.min(T.max, Math.max(T.min, +(x + d).toFixed(4))) : x)));
    setSaved(false);
  };
  const hits = T.series.filter((x) => x > v).length;
  const save = () => {
    if (saving) return;
    setSaving(true);
    // Simulated save until the policy engine and device-signed changes exist.
    timers.current.push(
      window.setTimeout(() => {
        setSaving(false);
        setSaved(true);
        setToast(true);
        timers.current.push(window.setTimeout(() => setToast(false), 3200));
      }, 900),
    );
  };

  return (
    <div className="pagein flex flex-wrap items-start gap-6">
      <aside className="flex max-w-[300px] flex-[1_1_260px] flex-col gap-2.5">
        <div className="cap px-1 pb-1 text-subtle">Templates</div>
        {TEMPLATES.map((x, i) => (
          <button
            key={x.name}
            type="button"
            aria-pressed={t === i}
            onClick={() => {
              setT(i);
              setSaved(false);
            }}
            className={`relative flex gap-3 overflow-hidden rounded-[14px] border py-4 pl-5 pr-4 text-left transition-all ${
              t === i ? "border-[#2a2a31] bg-[#15151a]" : "border-transparent hover:bg-panel"
            }`}
          >
            <span className={`absolute inset-y-3.5 left-0 w-[3px] origin-center rounded-[3px] bg-btc transition-transform duration-300 ${t === i ? "scale-y-100" : "scale-y-0"}`} />
            <span className="flex flex-col gap-1">
              <span className="text-[13px] font-bold uppercase tracking-[0.04em]">{x.name}</span>
              <span className="text-xs text-subtle">{x.desc}</span>
            </span>
          </button>
        ))}
        <div className="cap px-1 pb-1 pt-5 text-subtle">Active rules</div>
        <ul className="flex flex-col gap-2">
          {active.map((p) => (
            <li key={p.name} className="flex items-start justify-between gap-3 rounded-[14px] border border-line bg-panel px-4 py-3">
              <span>
                <span className="block text-[13px] font-semibold">{p.name}</span>
                <span className="text-xs text-subtle">{p.rule}</span>
              </span>
              <span className={`cap mt-0.5 text-[10px] ${p.enabled ? "text-ok" : "text-subtle"}`}>{p.enabled ? "On" : "Off"}</span>
            </li>
          ))}
        </ul>
      </aside>

      <section className="flex min-w-0 flex-[999_1_560px] flex-col gap-5">
        <div key={t} className="up">
          <div className="cap text-btc">Rule builder</div>
          <h1 className="mt-2.5 text-[32px] font-bold uppercase tracking-[0.02em]">{T.name}</h1>
        </div>
        <div className="flex flex-col gap-[18px] rounded-[18px] border border-line bg-panel p-[26px]">
          <div className="flex flex-wrap items-center gap-3.5">
            <span className="cap rounded-lg bg-[#1a1a20] px-3 py-2 font-semibold text-[#a5a5f5]">When</span>
            <span className="text-[17px]">{T.when}</span>
            <div className="flex items-center rounded-xl border border-[#2a2a31] bg-[#15151a]">
              <button type="button" onClick={() => bump(-T.step)} aria-label="Decrease" className="h-11 w-11 text-lg hover:text-btc">−</button>
              <span className="tnum min-w-[110px] text-center text-lg text-btc" aria-live="polite">{fmt(v)}</span>
              <button type="button" onClick={() => bump(T.step)} aria-label="Increase" className="h-11 w-11 text-lg hover:text-btc">+</button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3.5">
            <span className="cap rounded-lg bg-[#17130d] px-3 py-2 font-semibold text-btc">Then</span>
            <span className="text-[17px]">{T.then}</span>
          </div>
          <div className="flex flex-col gap-3.5 border-t border-[#19191e] pt-4">
            {OPTIONS.map(([label, hint], i) => (
              <div key={label} className="flex items-center justify-between gap-3">
                <span>
                  <span className="block font-semibold">{label}</span>
                  <span className="text-xs text-subtle">{hint}</span>
                </span>
                <Toggle
                  label={label}
                  on={opts[i]}
                  onChange={() => {
                    setOpts((o) => o.map((x, j) => (j === i ? !x : x)));
                    setSaved(false);
                  }}
                />
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-[18px] border border-line bg-panel p-[26px]">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="cap text-subtle">7-day simulation</div>
            <div className="cap text-[10px] text-btc">{hits === 0 ? "Would not have fired" : `Would have fired ${hits}× this week`}</div>
          </div>
          <div className="relative flex h-[200px] items-end gap-3.5 border-b border-[#2a2a31]">
            <div className="absolute inset-x-0 z-10 border-t border-dashed border-btc transition-[bottom] duration-500" style={{ bottom: `${(v / T.top) * 100}%` }}>
              <span className="tnum absolute -top-5 right-0 text-[10px] text-btc">{fmt(v)}</span>
            </div>
            {T.series.map((x, i) => (
              <div key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                <span className={`cap text-[9px] text-btc transition-all duration-300 ${x > v ? "opacity-100" : "translate-y-1.5 opacity-0"}`}>{T.act}</span>
                <div
                  className="w-full max-w-14 rounded-t-lg rounded-b-sm transition-all duration-500"
                  style={{ height: `${(x / T.top) * 100}%`, background: x > v ? "#F7931A" : "#26262C" }}
                />
              </div>
            ))}
          </div>
          <div className="mt-2.5 flex gap-3.5">
            {DAYS.map((d) => <span key={d} className="cap flex-1 text-center text-[10px] text-faint">{d}</span>)}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="max-w-[520px] text-muted">When {T.when} {fmt(v)}, BitOne will {T.then}.</span>
          <button
            type="button"
            onClick={save}
            className="cap flex items-center gap-2.5 rounded-[10px] px-[22px] py-3.5 font-semibold text-ink transition-colors"
            style={{ background: saved ? "#4ADE80" : "#F7931A" }}
          >
            {saving && <Spinner />}
            {saving ? "Saving" : saved ? "✓ Saved" : "Activate rule"}
          </button>
        </div>
      </section>

      <div
        role="status"
        className={`fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-xl border border-ok-line bg-ok-soft px-5 py-3.5 text-ok shadow-2xl transition-all duration-300 ${
          toast ? "opacity-100" : "pointer-events-none translate-y-4 opacity-0"
        }`}
      >
        <span className="font-semibold">✓ Rule active</span>
        <span className="text-muted">{T.name} is now protecting your vault.</span>
      </div>
    </div>
  );
}
