"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Policy } from "@/lib/api";
import { call } from "@/lib/client";
import { Spinner, Toggle, btnClass } from "../ui";

type Kind = Policy["kind"];

const TEMPLATES: { kind: Kind; name: string; desc: string; when: string; then: string; unit: "btc" | "pct"; step: number; min: number; max: number; start: number }[] = [
  { kind: "auto_sweep", name: "Auto-sweep", desc: "Bring exchange balances home", when: "any exchange holds more than", then: "alert me that a sweep is due", unit: "btc", step: 0.01, min: 0.001, max: 10, start: 0.05 },
  { kind: "exposure_cap", name: "Exposure cap", desc: "Limit the share on exchanges", when: "the share on exchanges goes over", then: "raise a critical alert", unit: "pct", step: 1, min: 1, max: 100, start: 10 },
  { kind: "daily_limit", name: "Daily limit", desc: "Flag big outflows in 24 hours", when: "more than this leaves in 24 hours", then: "flag it in alerts", unit: "btc", step: 0.05, min: 0.001, max: 100, start: 0.1 },
  { kind: "large_move", name: "Large move alert", desc: "Flag big single transfers", when: "a single transfer is larger than", then: "flag it in alerts", unit: "btc", step: 0.05, min: 0.001, max: 100, start: 0.25 },
];
const OPTIONS = [
  ["notify", "Notify me", "Push and email once notifications arrive; alerts in BitOne meanwhile"],
  ["require_device", "Require device confirmation", "Changing or turning off this rule will need your hardware wallet (with device connection)"],
] as const;

const round = (x: number, unit: string) => (unit === "pct" ? Math.round(x) : Math.round(x * 1000) / 1000);
const fmt = (x: number, unit: string) => (unit === "pct" ? `${x.toFixed(0)}%` : `${x} ₿`);

export function PolicyBuilder({ vaultId, policies }: { vaultId: string; policies: Policy[] }) {
  const router = useRouter();
  const existing = (k: Kind) => policies.find((p) => p.kind === k);
  const [t, setT] = useState(0);
  const T = TEMPLATES[t];
  const [vals, setVals] = useState<Record<Kind, number>>(() => Object.fromEntries(TEMPLATES.map((x) => [x.kind, existing(x.kind)?.value ?? x.start])) as Record<Kind, number>);
  const [opts, setOpts] = useState<Record<Kind, { notify: boolean; require_device: boolean }>>(
    () => Object.fromEntries(TEMPLATES.map((x) => [x.kind, { notify: existing(x.kind)?.notify ?? true, require_device: existing(x.kind)?.require_device ?? true }])) as Record<Kind, { notify: boolean; require_device: boolean }>,
  );
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const v = vals[T.kind];
  const saved = existing(T.kind);
  const unchanged = saved && saved.enabled && saved.value === v && saved.notify === opts[T.kind].notify && saved.require_device === opts[T.kind].require_device;

  const bump = (d: number) => {
    setVals((vs) => ({ ...vs, [T.kind]: Math.min(T.max, Math.max(T.min, round(v + d, T.unit))) }));
    setMsg(null);
  };
  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await call(`/vaults/${vaultId}/policies`, { body: { kind: T.kind, value: v, ...opts[T.kind] } });
      setMsg({ ok: true, text: `${T.name} is ${saved ? "updated" : "on"}.` });
      router.refresh();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  const toggle = async (p: Policy) => {
    await call(`/vaults/${vaultId}/policies/${p.id}`, { method: "PUT", body: { enabled: !p.enabled } }).catch((e) => setMsg({ ok: false, text: e.message }));
    router.refresh();
  };
  const remove = async (p: Policy) => {
    if (!window.confirm(`Remove the ${p.name} rule?`)) return;
    await call(`/vaults/${vaultId}/policies/${p.id}`, { method: "DELETE" }).catch((e) => setMsg({ ok: false, text: e.message }));
    router.refresh();
  };

  return (
    <div className="pagein flex flex-wrap items-start gap-6">
      <aside className="flex max-w-[300px] flex-[1_1_260px] flex-col gap-2.5">
        <div className="cap px-1 pb-1 text-subtle">Rules</div>
        {TEMPLATES.map((x, i) => {
          const p = existing(x.kind);
          return (
            <button
              key={x.kind}
              type="button"
              aria-pressed={t === i}
              onClick={() => {
                setT(i);
                setMsg(null);
              }}
              className={`relative flex gap-3 overflow-hidden rounded-[14px] border py-4 pl-5 pr-4 text-left transition-all ${t === i ? "border-[#2a2a31] bg-[#15151a]" : "border-transparent hover:bg-panel"}`}
            >
              <span className={`absolute inset-y-3.5 left-0 w-[3px] rounded-[3px] bg-btc transition-transform duration-300 ${t === i ? "scale-y-100" : "scale-y-0"}`} />
              <span className="flex flex-1 flex-col gap-1">
                <span className="text-[13px] font-bold uppercase tracking-[0.04em]">{x.name}</span>
                <span className="text-xs text-subtle">{p ? p.rule : x.desc}</span>
              </span>
              {p && <span className={`cap self-start text-[9px] ${p.enabled ? "text-ok" : "text-subtle"}`}>{p.enabled ? "On" : "Off"}</span>}
            </button>
          );
        })}
      </aside>

      <section className="flex min-w-0 flex-[999_1_560px] flex-col gap-5">
        <div key={t} className="up">
          <div className="cap text-btc">{saved ? "Edit rule" : "New rule"}</div>
          <h1 className="mt-2.5 text-[32px] font-bold uppercase tracking-[0.02em]">{T.name}</h1>
        </div>
        <div className="flex flex-col gap-[18px] rounded-[18px] border border-line bg-panel p-[26px]">
          <div className="flex flex-wrap items-center gap-3.5">
            <span className="cap rounded-lg bg-[#1a1a20] px-3 py-2 font-semibold text-[#a5a5f5]">When</span>
            <span className="text-[17px]">{T.when}</span>
            <div className="flex items-center rounded-xl border border-[#2a2a31] bg-[#15151a]">
              <button type="button" onClick={() => bump(-T.step)} aria-label="Decrease" className="h-11 w-11 text-lg hover:text-btc">−</button>
              <span className="tnum min-w-[110px] text-center text-lg text-btc" aria-live="polite">{fmt(v, T.unit)}</span>
              <button type="button" onClick={() => bump(T.step)} aria-label="Increase" className="h-11 w-11 text-lg hover:text-btc">+</button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3.5">
            <span className="cap rounded-lg bg-[#17130d] px-3 py-2 font-semibold text-btc">Then</span>
            <span className="text-[17px]">{T.then}</span>
          </div>
          <div className="flex flex-col gap-3.5 border-t border-[#19191e] pt-4">
            {OPTIONS.map(([key, label, hint]) => (
              <div key={key} className="flex items-center justify-between gap-3">
                <span>
                  <span className="block font-semibold">{label}</span>
                  <span className="text-xs text-subtle">{hint}</span>
                </span>
                <Toggle label={label} on={opts[T.kind][key]} onChange={() => setOpts((o) => ({ ...o, [T.kind]: { ...o[T.kind], [key]: !o[T.kind][key] } }))} />
              </div>
            ))}
          </div>
        </div>
        <p className="text-[13px] leading-relaxed text-subtle">
          Rules are checked against your real balances as wallets and exchanges sync. BitOne alerts you; it never moves bitcoin on its own.
        </p>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className={`max-w-[520px] ${msg ? (msg.ok ? "text-ok" : "text-danger") : "text-muted"}`}>
            {msg ? msg.text : `When ${T.when} ${fmt(v, T.unit)}, BitOne will ${T.then}.`}
          </span>
          <div className="flex gap-2">
            {saved && (
              <>
                <button type="button" onClick={() => toggle(saved)} className={btnClass("secondary")}>
                  Turn {saved.enabled ? "off" : "on"}
                </button>
                <button type="button" onClick={() => remove(saved)} className={btnClass("ghost")}>
                  Remove
                </button>
              </>
            )}
            <button type="button" onClick={save} disabled={busy || !!unchanged} className={btnClass(unchanged ? "secondary" : "btc", "px-[22px] py-3.5")}>
              {busy && <Spinner />}
              {unchanged ? "✓ Saved" : saved ? "Save changes" : "Turn on rule"}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
