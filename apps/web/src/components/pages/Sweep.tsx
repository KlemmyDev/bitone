"use client";

import Link from "next/link";
import { useState } from "react";
import type { AddressEntry, ExchangeAccount } from "@/lib/api";
import { btc } from "@/lib/format";
import { ExchangeLogo } from "../ExchangeLogo";
import { PageHeader, btnClass } from "../ui";

/**
 * Alerts-first sweeps: BitOne shows what's due and where it can safely go; you make the withdrawal on the exchange.
 * Real, automated sweeps are a later phase.
 */
export function SweepGuide({
  vaultId,
  exchanges,
  addresses,
  limitSats,
}: {
  vaultId: string;
  exchanges: ExchangeAccount[];
  addresses: AddressEntry[];
  limitSats: number | null;
}) {
  const [copied, setCopied] = useState<number | null>(null);
  const trusted = addresses.filter((a) => a.status === "trusted");
  const pending = addresses.filter((a) => a.status === "pending");
  const copy = async (a: AddressEntry) => {
    await navigator.clipboard.writeText(a.address).catch(() => {});
    setCopied(a.id);
    setTimeout(() => setCopied(null), 1500);
  };
  const base = `/vaults/${vaultId}`;

  return (
    <div className="pagein mx-auto flex max-w-[820px] flex-col gap-6">
      <PageHeader crumb="Vault / Sweep" title="Sweep to cold storage" />
      <p className="-mt-2 leading-relaxed text-muted">
        Move bitcoin from an exchange to a wallet only you control. For now you make the withdrawal on the exchange yourself; BitOne tells you when one is due and
        which addresses are safe to send to.
      </p>

      <section className="rounded-2xl border border-line bg-panel p-[22px]">
        <div className="cap mb-3 text-subtle">1 · From</div>
        {exchanges.length === 0 ? (
          <p className="text-[13px] text-subtle">
            No exchanges are connected yet, so BitOne can&apos;t see what&apos;s waiting. Exchange connections (Coinbase, Kraken, Swyftx) arrive in a later beta.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {exchanges.map((x) => {
              const over = limitSats !== null && x.balance_sats > limitSats;
              return (
                <li key={x.id} className="flex items-center gap-3 rounded-xl border border-line bg-well px-3.5 py-3">
                  <ExchangeLogo id={x.provider} name={x.name} size={32} />
                  <span className="flex-1 font-semibold">{x.name}</span>
                  <span className="tnum">{btc(x.balance_sats)} ₿</span>
                  {over && <span className="cap rounded-full border border-btc-line px-2 py-0.5 text-[9px] text-btc">Sweep due</span>}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-line bg-panel p-[22px]">
        <div className="cap mb-3 text-subtle">2 · To a trusted address</div>
        {trusted.length === 0 ? (
          <p className="text-[13px] leading-relaxed text-subtle">
            {pending.length > 0
              ? `${pending.length} address${pending.length === 1 ? " is" : "es are"} still in the 48-hour time-lock. They'll appear here once trusted.`
              : "No trusted addresses yet."}{" "}
            <Link href={`${base}/addresses`} className="text-btc hover:text-[#ffb357]">Add one from your hardware wallet</Link>.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {trusted.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-well px-3.5 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{a.label}</span>
                  <span className="tnum block break-all text-xs text-subtle">{a.address}</span>
                </span>
                <button type="button" onClick={() => copy(a)} className={btnClass(copied === a.id ? "secondary" : "btc")}>
                  {copied === a.id ? "Copied" : "Copy address"}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-btc-line bg-[#17130d] p-[22px] text-[13px] leading-relaxed">
        <div className="cap mb-2 text-btc">3 · Withdraw on the exchange</div>
        <ol className="list-decimal space-y-1 pl-5 text-muted">
          <li>Paste the address into the exchange&apos;s bitcoin withdrawal form.</li>
          <li>Check the first and last few characters match your hardware wallet&apos;s receive screen.</li>
          <li>Send a small test amount first if it&apos;s a new address.</li>
        </ol>
      </section>
    </div>
  );
}
