"use client";

import { useState } from "react";
import type { AddressEntry } from "@/lib/api";
import { PageHeader, btnClass } from "../ui";

const inputCls =
  "rounded-[10px] border border-line-strong bg-well px-3 py-[11px] text-sm text-fg outline-none placeholder:text-faint focus:border-btc-line";

export function AddressBookView({ rows }: { rows: AddressEntry[]; vaultId: string }) {
  const [adding, setAdding] = useState(false);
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
            onSubmit={(e) => e.preventDefault()}
            className="mb-1 flex flex-wrap items-end gap-3.5 rounded-2xl border border-[#3a2810] bg-panel p-5"
          >
            <label className="flex flex-[1_1_200px] flex-col gap-2">
              <span className="cap text-[10px] text-subtle">Label</span>
              <input placeholder="e.g. Cold backup" className={inputCls} />
            </label>
            <label className="flex flex-[3_1_320px] flex-col gap-2">
              <span className="cap text-[10px] text-subtle">Bitcoin address</span>
              <input placeholder="bc1…" spellCheck={false} className={`${inputCls} font-mono text-[13px]`} />
            </label>
            <button type="submit" className={btnClass("btc", "py-[13px]")}>Verify on device</button>
            <div className="basis-full text-xs text-subtle">New addresses wait 48 hours before withdrawals can use them.</div>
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
              {rows.map((r) => {
                const pending = r.status === "pending";
                return (
                  <tr key={r.address} className="border-t border-[#19191e]">
                    <td className="px-[22px] py-4">
                      <div className="font-semibold">{r.label}</div>
                      <div className="mt-0.5 text-xs text-subtle">{r.kind}</div>
                    </td>
                    <td className="tnum px-[22px] py-4 text-[13px] text-muted">{r.address}</td>
                    <td className="px-[22px] py-4 text-[13px]">{r.verified_on}</td>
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
                      <button type="button" className="cap rounded-lg border border-line-strong px-2.5 py-2 text-[10px] text-muted hover:text-fg">
                        Show QR
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      <p className="text-xs text-faint">Exchanges can only withdraw to trusted addresses on this list. Sample data.</p>
    </div>
  );
}
