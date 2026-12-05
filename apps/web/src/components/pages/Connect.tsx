"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { SuccessCheck, Stepper } from "../Stepper";
import { btnClass } from "../ui";

const DEVICES = [
  { id: "trezor", name: "Trezor Safe 5", conn: "USB-C · touchscreen" },
  { id: "ledger", name: "Ledger Nano X", conn: "USB-C · Bluetooth" },
  { id: "coldcard", name: "Coldcard Q", conn: "Air-gapped · PSBT" },
  { id: "bitbox", name: "BitBox02", conn: "USB-C · BTC-only" },
];
const CHECKS = ["Device authenticity check passed", "Firmware signature verified", "Native SegWit account imported", "Balance synced from your node"];

const cardCls = (on: boolean) =>
  `flex items-center gap-4 rounded-2xl border p-5 text-left transition-all duration-300 ${
    on ? "border-btc bg-[#17130d] shadow-[0_0_0_4px_rgba(247,147,26,0.12)]" : "border-line bg-panel hover:border-[#2a2a31]"
  }`;

function DeviceGlyph() {
  return (
    <svg width="34" height="44" viewBox="0 0 34 44" aria-hidden className="flex-none">
      <rect x="1" y="1" width="32" height="42" rx="7" fill="#1B1B20" stroke="#33333B" />
      <rect x="6" y="6" width="22" height="22" rx="4" fill="#050507" stroke="#26262C" />
      <text x="17" y="21" textAnchor="middle" fontSize="11" fontWeight="700" fill="#F7931A">₿</text>
      <rect x="12" y="34" width="10" height="3" rx="1.5" fill="#33333B" />
    </svg>
  );
}

export function ConnectFlow({ vaultId }: { vaultId: string }) {
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState<"fwd" | "back">("fwd");
  const [device, setDevice] = useState("trezor");
  const [detected, setDetected] = useState(false);
  const [verified, setVerified] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const dev = DEVICES.find((d) => d.id === device)!;
  const overview = `/vaults/${vaultId}`;

  useEffect(() => () => clearTimeout(timer.current), []);

  const go = (next: number) => {
    clearTimeout(timer.current);
    setDir(next > step ? "fwd" : "back");
    setStep(next);
    setDetected(next > 1);
    setVerified(next > 2);
    // Simulated device handshake until real Trezor/Ledger transport lands.
    if (next === 1) timer.current = window.setTimeout(() => setDetected(true), 2200);
    if (next === 2) timer.current = window.setTimeout(() => setVerified(true), 3400);
  };
  const enter = dir === "fwd" ? "in-fwd" : "in-back";
  const h1 = "mb-2 mt-2.5 text-[34px] font-bold uppercase tracking-[0.02em]";

  return (
    <div className="mx-auto flex max-w-[760px] flex-col gap-10 pt-4">
      <Stepper steps={["Select", "Connect", "Verify", "Done"]} current={step} />

      {step === 0 && (
        <div key="s0" className={`${enter} flex flex-col gap-7`}>
          <div>
            <div className="cap text-btc">Step 01</div>
            <h1 className={h1}>Choose your device</h1>
            <p className="text-muted">BitOne only ever reads public keys. Your seed never leaves the device.</p>
          </div>
          <div className="grid gap-3.5 sm:grid-cols-2">
            {DEVICES.map((d) => (
              <button key={d.id} type="button" aria-pressed={device === d.id} onClick={() => setDevice(d.id)} className={cardCls(device === d.id)}>
                <DeviceGlyph />
                <span className="flex flex-col gap-1">
                  <span className="text-base font-bold uppercase tracking-[0.04em]">{d.name}</span>
                  <span className="tnum text-[11px] text-subtle">{d.conn}</span>
                </span>
                <span
                  aria-hidden
                  className={`ml-auto grid h-[22px] w-[22px] place-items-center rounded-full bg-btc text-xs text-ink transition-all ${device === d.id ? "scale-100 opacity-100" : "scale-50 opacity-0"}`}
                >
                  ✓
                </span>
              </button>
            ))}
          </div>
          <div className="flex items-center justify-between">
            <Link href={overview} className="cap text-subtle hover:text-fg">Cancel</Link>
            <button type="button" onClick={() => go(1)} className={btnClass("btc", "px-[22px] py-3.5")}>Continue →</button>
          </div>
        </div>
      )}

      {step === 1 && (
        <div key="s1" className={`${enter} flex flex-col items-center gap-7 text-center`}>
          <div>
            <div className="cap text-btc">Step 02</div>
            <h1 className={h1}>Connect &amp; unlock</h1>
            <p className="text-muted">Plug in your {dev.name} and enter your PIN on the device.</p>
          </div>
          <div className="relative grid h-80 w-80 place-items-center">
            {[0, 0.8, 1.6].map((delay) => (
              <span
                key={delay}
                aria-hidden
                className="absolute h-[140px] w-[140px] rounded-full border"
                style={{ borderColor: detected ? "#4ADE80" : "#F7931A", animation: `ring 2.4s ease-out ${delay}s infinite` }}
              />
            ))}
            <div style={{ animation: "bob 4s ease-in-out infinite" }}>
              <svg width="68" height="88" viewBox="0 0 34 44" aria-hidden>
                <rect x="1" y="1" width="32" height="42" rx="7" fill="#1B1B20" stroke="#33333B" />
                <rect x="6" y="6" width="22" height="22" rx="4" fill="#050507" stroke={detected ? "#4ADE80" : "#26262C"} />
                <text x="17" y="21" textAnchor="middle" fontSize="11" fontWeight="700" fill={detected ? "#4ADE80" : "#F7931A"}>{detected ? "✓" : "₿"}</text>
              </svg>
            </div>
          </div>
          <div aria-live="polite">
            {detected ? (
              <div className="up flex items-center gap-2.5 rounded-xl border border-ok-line bg-ok-soft px-[18px] py-3 text-ok">
                <span className="h-2 w-2 rounded-full bg-ok" />
                <span className="cap">{dev.name} detected · unlocked</span>
              </div>
            ) : (
              <div className="cap text-subtle">Searching for device…</div>
            )}
          </div>
          <div className="flex w-full items-center justify-between">
            <button type="button" onClick={() => go(0)} className={btnClass("ghost", "px-0")}>← Back</button>
            <button type="button" disabled={!detected} onClick={() => go(2)} className={detected ? btnClass("btc", "px-[22px] py-3.5") : btnClass("secondary", "px-[22px] py-3.5 text-[#5e5e68]")}>
              Continue →
            </button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div key="s2" className={`${enter} flex flex-wrap items-center gap-10`}>
          <div className="relative grid h-[340px] flex-[1_1_260px] place-items-center rounded-[20px] border border-line bg-well">
            <div className="flex h-[188px] w-[120px] flex-col gap-2.5 rounded-2xl border border-[#33333b] bg-[#1b1b20] p-3 shadow-[10px_20px_40px_rgba(0,0,0,.6)]" style={{ animation: "bob 4s ease-in-out infinite" }}>
              <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-[9px] border border-line-strong bg-[#050507] p-2 text-center">
                <span className="tnum text-[8px] tracking-[0.1em] text-subtle">EXPORT PUBLIC KEY</span>
                <span className="text-[10px] font-semibold">BitOne</span>
                <span className="grid h-[26px] w-[26px] place-items-center rounded-full bg-btc text-[13px] font-bold text-ink">✓</span>
              </div>
              <div className="h-1 w-[30px] self-center rounded-sm bg-[#33333b]" />
            </div>
          </div>
          <div className="flex flex-[1_1_320px] flex-col gap-[22px]">
            <div>
              <div className="cap text-btc">Step 03</div>
              <h1 className={h1}>Confirm on device</h1>
              <p className="text-muted">Approve the public key export on your {dev.name}.</p>
            </div>
            <div>
              <div className="h-1 overflow-hidden rounded bg-line">
                <div className="h-1 bg-btc" style={{ animation: "fill 3.2s cubic-bezier(.4,0,.2,1) both" }} />
              </div>
              <div className="cap mt-2.5 text-[10px] text-subtle">Reading account keys</div>
            </div>
            <ul className="flex flex-col gap-3">
              {CHECKS.map((c, i) => (
                <li key={c} className="up flex items-center gap-2.5" style={{ animationDelay: `${0.4 + i * 0.9}s` }}>
                  <span className="text-ok">✓</span>
                  {c}
                </li>
              ))}
            </ul>
            <div className="flex items-center justify-between">
              <button type="button" onClick={() => go(1)} className={btnClass("ghost", "px-0")}>← Back</button>
              <button type="button" disabled={!verified} onClick={() => go(3)} className={verified ? btnClass("btc", "px-[22px] py-3.5") : btnClass("secondary", "px-[22px] py-3.5 text-[#5e5e68]")}>
                Finish →
              </button>
            </div>
          </div>
        </div>
      )}

      {step === 3 && (
        <div key="s3" className={`${enter} flex flex-col items-center gap-[26px] text-center`}>
          <SuccessCheck />
          <div className="up" style={{ animationDelay: ".5s" }}>
            <div className="cap text-ok">Connected</div>
            <h1 className={h1}>{dev.name} is in your vault</h1>
            <p className="text-muted">Watch-only. Signing still happens on the device.</p>
          </div>
          <dl className="up flex w-full max-w-[480px] flex-col gap-3 rounded-2xl border border-line bg-panel p-5 text-left" style={{ animationDelay: ".7s" }}>
            {[["Account", "Vault · Native SegWit"], ["Fingerprint", "[FINGERPRINT]"], ["Balance", "1.20500000 ₿"]].map(([k, v]) => (
              <div key={k} className="flex justify-between">
                <dt className="cap text-subtle">{k}</dt>
                <dd className={k === "Account" ? "" : "tnum"}>{v}</dd>
              </div>
            ))}
          </dl>
          <div className="up flex flex-wrap justify-center gap-2.5" style={{ animationDelay: ".9s" }}>
            <Link href={`${overview}/policies`} className={btnClass("secondary", "px-5 py-3.5")}>Set up auto-sweep</Link>
            <Link href={overview} className={btnClass("btc", "px-5 py-3.5")}>Go to overview →</Link>
          </div>
        </div>
      )}
    </div>
  );
}
