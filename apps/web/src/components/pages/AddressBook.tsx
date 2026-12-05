"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { AddressEntry } from "@/lib/api";
import { call } from "@/lib/client";
import { PageHeader, Spinner, btnClass } from "../ui";

const inputCls =
  "rounded-[10px] border border-line-strong bg-well px-3 py-[11px] text-sm text-fg outline-none placeholder:text-faint focus:border-btc-line";

export function AddressBookView({ rows, vaultId }: { rows: AddressEntry[]; vaultId: string }) {
  const router = useRouter();
  const [adding, setAdding] = useState(rows.length === 0);
  const [label, setLabel] = useState("");
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<number | null>(null);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await call(`/vaults/${vaultId}/addresses`, { body: { label, address } });
      setLabel("");
      setAddress("");
      setAdding(false);
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const remove = async (r: AddressEntry) => {
    if (!window.confirm(`Remove "${r.label}" from the address book?`)) return;
    await call(`/vaults/${vaultId}/addresses/${r.id}`, { method: "DELETE" }).catch((e) => setError(e.message));
    router.refresh();
  };
  const copy = async (r: AddressEntry) => {
    await navigator.clipboard.writeText(r.address).catch(() => {});
    setCopied(r.id);
    setTimeout(() => setCopied(null), 1500);
  };
  return (
    <div className="pagein flex flex-col gap-[18px]">
      <PageHeader
        crumb="Vault / Address book"
        title="Address book"
        actions={
          <button type="button" onClick={() => setAdding((a) => !a)} aria-expanded={adding} className={btnClass("primary")}>
            {adding ? "Cancel" : "+ Add address"}
          </button>
        }
      />
      <div className={`grid transition-all duration-300 ${adding ? "grid-rows-[1fr] opacity-100" : "-mt-[18px] grid-rows-[0fr] opacity-0"}`}>
        <div className="min-h-0 overflow-hidden">
          <form
            onSubmit={add}
            className="mb-1 flex flex-wrap items-end gap-3.5 rounded-2xl border border-[#3a2810] bg-panel p-5"
          >
            <label className="flex flex-[1_1_200px] flex-col gap-2">
              <span className="cap text-[10px] text-subtle">Label</span>
              <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Trezor vault" maxLength={60} required className={inputCls} />
            </label>
            <label className="flex flex-[3_1_320px] flex-col gap-2">
              <span className="cap text-[10px] text-subtle">Bitcoin address</span>
              <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="bc1…" spellCheck={false} required className={`${inputCls} font-mono text-[13px]`} />
            </label>
            <button type="submit" disabled={busy} className={btnClass("btc", "py-[13px]")}>
              {busy && <Spinner />}
              Add address
            </button>
            {error && <div role="alert" className="basis-full text-[13px] text-[#f5b56b]">{error}</div>}
            <div className="basis-full text-xs text-subtle">
              Copy it from your hardware wallet&apos;s receive screen. New addresses wait 48 hours before BitOne treats them as trusted, so a swapped address has time to be noticed.
            </div>
          </form>
        </div>
      </div>
      <section className="overflow-hidden rounded-2xl border border-line bg-panel">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse">
            <thead>
              <tr className="cap text-left text-[10px] text-subtle">
                <th className="px-[22px] py-[13px] font-medium">Label</th>
                <th className="px-[22px] py-[13px] font-medium">Address</th>
                <th className="px-[22px] py-[13px] font-medium">Verified on</th>
                <th className="px-[22px] py-[13px] font-medium">Status</th>
                <th className="px-[22px] py-[13px]"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-[22px] py-8 text-center text-subtle">
                    No addresses yet. Add the receive addresses of your own wallets: they&apos;re where sweeps should go.
                  </td>
                </tr>
              )}
              {rows.map((r) => {
                const pending = r.status === "pending";
                return (
                  <tr key={r.id} className="border-t border-[#19191e]">
                    <td className="px-[22px] py-4">
                      <div className="font-semibold">{r.label}</div>
                      <div className="mt-0.5 text-xs text-subtle">{r.kind}</div>
                    </td>
                    <td className="tnum max-w-[260px] break-all px-[22px] py-4 text-[13px] text-muted">{r.address}</td>
                    <td className="px-[22px] py-4 text-[13px] text-subtle">{r.verified_on ?? "Not yet"}</td>
                    <td className="min-w-[180px] px-[22px] py-4">
                      <span
                        className={`cap rounded-full border px-2.5 py-1 text-[10px] ${pending ? "border-btc-line text-btc" : "border-ok-line text-ok"}`}
                      >
                        {pending ? `Time-locked · ${r.hours_left}h left` : "✓ Trusted"}
                      </span>
                      {pending && (
                        <div className="mt-2 h-1 overflow-hidden rounded bg-line">
                          <div className="h-1 bg-btc" style={{ width: `${r.lock_progress ?? 0}%` }} />
                        </div>
                      )}
                    </td>
                    <td className="px-[22px] py-4 text-right">
                      <div className="flex justify-end gap-1">
                        <button type="button" onClick={() => copy(r)} className="cap rounded-lg border border-line-strong px-2.5 py-2 text-[10px] text-muted hover:text-fg">
                          {copied === r.id ? "Copied" : "Copy"}
                        </button>
                        <button type="button" onClick={() => remove(r)} className="cap rounded-lg px-2.5 py-2 text-[10px] text-subtle hover:text-danger">
                          Remove
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      <p className="text-xs text-faint">Verifying an address on your hardware wallet&apos;s screen arrives with device connection in the next beta.</p>
    </div>
  );
}
