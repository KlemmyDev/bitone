"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { call } from "@/lib/client";
import { SCRIPTS, accountPath, exportLedger, exportTrezor, ledgerSupported, type DeviceKind, type Exported, type Script } from "@/lib/devices";
import { btc } from "@/lib/format";
import { SuccessCheck, Stepper } from "../Stepper";
import { Field, fieldCls } from "../auth/AuthShell";
import { Spinner, btnClass } from "../ui";

const DEVICES: { id: DeviceKind; name: string; models: string; how: string }[] = [
  { id: "trezor", name: "Trezor", models: "Safe 3, Safe 5, Model T, Model One", how: "USB, through a Trezor Connect popup" },
  { id: "ledger", name: "Ledger", models: "Nano S Plus, Nano X, Stax, Flex", how: "USB, with the Bitcoin app open" },
];

const cardCls = (on: boolean) =>
  `flex items-center gap-4 rounded-2xl border p-5 text-left transition-all duration-300 ${
    on ? "border-btc bg-[#17130d] shadow-[0_0_0_4px_rgba(247,147,26,0.12)]" : "border-line bg-panel hover:border-[#2a2a31]"
  }`;

function DeviceGlyph({ wide = false }: { wide?: boolean }) {
  return wide ? (
    <svg width="52" height="24" viewBox="0 0 52 24" aria-hidden className="flex-none">
      <rect x="1" y="1" width="50" height="22" rx="5" fill="#1B1B20" stroke="#33333B" />
      <rect x="5" y="5" width="30" height="14" rx="3" fill="#050507" stroke="#26262C" />
      <text x="20" y="15.5" textAnchor="middle" fontSize="9" fontWeight="700" fill="#F7931A">₿</text>
      <circle cx="43" cy="12" r="5" fill="#26262C" stroke="#3A3A42" />
    </svg>
  ) : (
    <svg width="34" height="44" viewBox="0 0 34 44" aria-hidden className="flex-none">
      <rect x="1" y="1" width="32" height="42" rx="7" fill="#1B1B20" stroke="#33333B" />
      <rect x="6" y="6" width="22" height="22" rx="4" fill="#050507" stroke="#26262C" />
      <text x="17" y="21" textAnchor="middle" fontSize="11" fontWeight="700" fill="#F7931A">₿</text>
      <rect x="12" y="34" width="10" height="3" rx="1.5" fill="#33333B" />
    </svg>
  );
}

interface DeviceRow { id: number; name: string; balance_sats: number; pending_sats: number; synced: string | null; sync_error: string | null; source: string | null }

export function ConnectFlow({ vaultId, trezorEmail }: { vaultId: string; trezorEmail: string }) {
  const [step, setStep] = useState(0);
  const [device, setDevice] = useState<DeviceKind>("trezor");
  const [script, setScript] = useState<Script>("p2wpkh");
  const [account, setAccount] = useState(0);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exported, setExported] = useState<Exported | null>(null);
  const [walletId, setWalletId] = useState<number | null>(null);
  const [row, setRow] = useState<DeviceRow | null>(null);
  const poll = useRef<number | undefined>(undefined);
  const base = `/vaults/${vaultId}`;
  const label = DEVICES.find((d) => d.id === device)!.name;
  const ledgerOk = typeof window === "undefined" || ledgerSupported();

  useEffect(() => () => clearInterval(poll.current), []);

  // Step 3: follow the first sync until it lands.
  useEffect(() => {
    if (walletId === null) return;
    const check = async () => {
      const list = await call<DeviceRow[]>(`/vaults/${vaultId}/devices`).catch(() => []);
      const r = list.find((d) => d.id === walletId) ?? null;
      setRow(r);
      if (r && (r.synced || r.sync_error)) clearInterval(poll.current);
    };
    check();
    poll.current = window.setInterval(check, 2500);
    return () => clearInterval(poll.current);
  }, [walletId, vaultId]);

  const connect = async () => {
    setBusy(true);
    setError(null);
    try {
      const x = device === "trezor" ? await exportTrezor(script, account, trezorEmail) : await exportLedger(script, account);
      setExported(x);
      const r = await call<{ id: number }>(`/vaults/${vaultId}/wallets`, {
        body: { device, name: name.trim() || label, fingerprint: x.fingerprint, xpub: x.xpub, script, account },
      });
      setWalletId(r.id);
      setStep(2);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const h1 = "mb-2 mt-2.5 text-[34px] font-bold uppercase tracking-[0.02em]";
  const synced = !!row?.synced;

  return (
    <div className="mx-auto flex max-w-[760px] flex-col gap-10 pt-4">
      <Stepper steps={["Device", "Approve", "Sync"]} current={step} />

      {step === 0 && (
        <div key="s0" className="in-fwd flex flex-col gap-7">
          <div>
            <div className="cap text-btc">Step 01</div>
            <h1 className={h1}>Choose your device</h1>
            <p className="text-muted">BitOne only ever reads the account&apos;s public key. Your seed never leaves the device, and BitOne can&apos;t sign or move anything.</p>
          </div>
          <div className="grid gap-3.5 sm:grid-cols-2">
            {DEVICES.map((d) => (
              <button key={d.id} type="button" aria-pressed={device === d.id} onClick={() => setDevice(d.id)} className={cardCls(device === d.id)}>
                <DeviceGlyph wide={d.id === "ledger"} />
                <span className="flex flex-col gap-1">
                  <span className="text-base font-bold uppercase tracking-[0.04em]">{d.name}</span>
                  <span className="text-xs text-muted">{d.models}</span>
                  <span className="tnum text-[11px] text-subtle">{d.how}</span>
                </span>
              </button>
            ))}
          </div>
          {device === "ledger" && !ledgerOk && (
            <p className="rounded-[10px] border border-btc-line bg-[#17110a] px-3 py-2.5 text-[13px] text-[#f5b56b]">This browser can&apos;t talk to a Ledger. Open BitOne in Chrome, Edge or Brave.</p>
          )}
          <details className="rounded-2xl border border-line bg-panel p-5">
            <summary className="cursor-pointer text-[13px] font-semibold">Address type, account and name</summary>
            <div className="mt-4 flex flex-col gap-4">
              <div className="grid gap-2 sm:grid-cols-2">
                {SCRIPTS.map((s) => (
                  <button key={s.id} type="button" aria-pressed={script === s.id} onClick={() => setScript(s.id)} className={`rounded-xl border p-3 text-left ${script === s.id ? "border-btc bg-[#17130d]" : "border-line bg-well"}`}>
                    <span className="block text-sm font-semibold">{s.label}</span>
                    <span className="text-xs text-subtle">{s.hint}</span>
                  </button>
                ))}
              </div>
              <div className="grid gap-4 sm:grid-cols-[120px_1fr]">
                <Field label="Account">
                  <input type="number" min={0} max={100} value={account} onChange={(e) => setAccount(Math.max(0, Math.min(100, Number(e.target.value) || 0)))} className={fieldCls} />
                </Field>
                <Field label="Name in BitOne">
                  <input value={name} onChange={(e) => setName(e.target.value)} placeholder={`e.g. ${label} vault`} maxLength={60} className={fieldCls} />
                </Field>
              </div>
              <span className="tnum text-[11px] text-faint">Path {accountPath(script, account)}. Most people use account 0.</span>
            </div>
          </details>
          <div className="flex items-center justify-between">
            <Link href={base} className="cap text-subtle hover:text-fg">Cancel</Link>
            <button type="button" onClick={() => setStep(1)} disabled={device === "ledger" && !ledgerOk} className={btnClass("btc", "px-[22px] py-3.5")}>Continue →</button>
          </div>
        </div>
      )}

      {step === 1 && (
        <div key="s1" className="in-fwd flex flex-col items-center gap-7 text-center">
          <div>
            <div className="cap text-btc">Step 02</div>
            <h1 className={h1}>Connect &amp; approve</h1>
            <p className="text-muted">
              {device === "trezor"
                ? "Plug in your Trezor and unlock it. A Trezor Connect window opens: allow BitOne to read the public key, and confirm on the device if it asks."
                : "Plug in your Ledger, unlock it and open the Bitcoin app. Choose it when the browser asks, then approve sharing the public key on the device."}
            </p>
          </div>
          <div className="relative grid h-64 w-64 place-items-center">
            {busy &&
              [0, 0.8, 1.6].map((delay) => (
                <span key={delay} aria-hidden className="absolute h-[120px] w-[120px] rounded-full border border-btc" style={{ animation: `ring 2.4s ease-out ${delay}s infinite` }} />
              ))}
            <div style={{ animation: "bob 4s ease-in-out infinite" }} className="scale-[2]">
              <DeviceGlyph wide={device === "ledger"} />
            </div>
          </div>
          {error && <p role="alert" className="w-full rounded-[10px] border border-btc-line bg-[#17110a] px-3 py-2.5 text-left text-[13px] text-[#f5b56b]">{error}</p>}
          <div className="flex w-full items-center justify-between">
            <button type="button" onClick={() => { setStep(0); setError(null); }} disabled={busy} className={btnClass("ghost", "px-0")}>← Back</button>
            <button type="button" onClick={connect} disabled={busy} className={btnClass("btc", "px-[22px] py-3.5")}>
              {busy && <Spinner />}
              {busy ? `Waiting for your ${label}…` : error ? "Try again" : `Connect ${label}`}
            </button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div key="s2" className="in-fwd flex flex-col items-center gap-[26px] text-center">
          {synced ? <SuccessCheck /> : <span className="grid h-24 w-24 place-items-center"><Spinner /></span>}
          <div>
            <div className={`cap ${synced ? "text-ok" : row?.sync_error ? "text-btc" : "text-subtle"}`}>{synced ? "Connected and synced" : row?.sync_error ? "Connected, sync failed" : "Connected, syncing…"}</div>
            <h1 className={h1}>{row?.name ?? (name.trim() || label)} is in your vault</h1>
            <p className="text-muted">Watch-only. Signing still happens on the device.</p>
          </div>
          <dl className="flex w-full max-w-[480px] flex-col gap-3 rounded-2xl border border-line bg-panel p-5 text-left">
            {[
              ["Address type", SCRIPTS.find((s) => s.id === script)!.label],
              ["Path", accountPath(script, account)],
              ["Fingerprint", exported?.fingerprint ?? "…"],
              ["Balance", synced ? `${btc(row!.balance_sats)} ₿${row!.pending_sats ? ` (+${btc(row!.pending_sats)} pending)` : ""}` : row?.sync_error ? "—" : "Reading the blockchain…"],
              ["From", row?.source ?? "…"],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4">
                <dt className="cap text-subtle">{k}</dt>
                <dd className={`text-right ${k === "Address type" ? "" : "tnum"}`}>{v}</dd>
              </div>
            ))}
          </dl>
          {row?.sync_error && (
            <p className="max-w-[480px] rounded-[10px] border border-btc-line bg-[#17110a] px-3 py-2.5 text-left text-[13px] text-[#f5b56b]">
              {row.sync_error}. The wallet is saved; BitOne retries every 10 minutes, or check <Link href={`${base}/settings/system`} className="underline">Settings › Network</Link>.
            </p>
          )}
          <div className="flex flex-wrap justify-center gap-2.5">
            <Link href={`${base}/wallets`} className={btnClass("secondary", "px-5 py-3.5")}>See wallets</Link>
            <Link href={base} className={btnClass("btc", "px-5 py-3.5")}>Go to overview →</Link>
          </div>
        </div>
      )}
    </div>
  );
}
