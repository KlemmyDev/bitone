"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ExchangeAccount, Exchanges } from "@/lib/api";
import { call } from "@/lib/client";
import { btc } from "@/lib/format";
import { ExchangeLogo } from "../ExchangeLogo";
import { Field, fieldCls } from "../auth/AuthShell";
import { PageHeader, Spinner, btnClass } from "../ui";
import { HOW_TO, type Provider } from "./exchangeHelp";

function Permissions({ x }: { x: ExchangeAccount }) {
  const readOnly = x.can_trade === false && x.can_withdraw === false;
  const risky = x.can_trade === true || x.can_withdraw === true;
  const chip = (ok: boolean | null, yes: string, no: string) => (
    <span className={`rounded-lg border px-2.5 py-1.5 text-xs ${ok === false ? "border-ok-line bg-ok-soft text-ok" : ok === true ? "border-[#5c2a20] bg-[#22120e] text-danger" : "border-line-strong bg-[#16161b] text-subtle"}`}>
      {ok === false ? `✓ ${no}` : ok === true ? `! ${yes}` : `? ${yes}`}
    </span>
  );
  return (
    <div>
      <div className="cap mb-2.5 text-[10px] text-subtle">Key permissions{x.key_hint ? ` · key ${x.key_hint}` : ""}</div>
      <div className="flex flex-wrap gap-2">
        <span className="rounded-lg border border-ok-line bg-ok-soft px-2.5 py-1.5 text-xs text-ok">✓ Reads balances</span>
        {chip(x.can_trade, "Can trade", "Can't trade")}
        {chip(x.can_withdraw, "Can withdraw", "Can't withdraw")}
      </div>
      {risky && <p className="mt-2.5 text-[13px] text-danger">This key can do more than BitOne needs. Make a view-only key, replace it here, and delete this one on the exchange.</p>}
      {!readOnly && !risky && <p className="mt-2.5 text-xs text-subtle">The exchange didn&apos;t say whether this key can trade or withdraw.</p>}
    </div>
  );
}

function KeyForm({ provider, vaultId, accountId, onDone, onCancel }: { provider: Provider; vaultId: string; accountId?: number; onDone: () => void; onCancel: () => void }) {
  const h = HOW_TO[provider];
  const [name, setName] = useState("");
  const [key, setKey] = useState("");
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body = { provider, name, key, secret };
      if (accountId) await call(`/vaults/${vaultId}/exchanges/accounts/${accountId}`, { method: "PUT", body });
      else await call(`/vaults/${vaultId}/exchanges/accounts`, { body });
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4 rounded-2xl border border-btc-line bg-[#120f0a] p-5">
      <div className="flex items-center gap-3">
        <ExchangeLogo id={provider} name={h.name} size={36} />
        <div className="font-brand text-lg">{accountId ? `Replace ${h.name} key` : `Connect ${h.name}`}</div>
      </div>
      <ol className="list-decimal space-y-1.5 pl-5 text-[13px] leading-relaxed text-muted">
        {h.steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
      {!accountId && (
        <Field label="Name in BitOne (optional)">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder={h.name} maxLength={60} className={fieldCls} />
        </Field>
      )}
      <Field label={h.keyLabel}>
        <input value={key} onChange={(e) => setKey(e.target.value)} required autoComplete="off" spellCheck={false} className={`${fieldCls} font-mono text-[13px]`} />
      </Field>
      {h.secretLabel && (
        <Field label={h.secretLabel} hint="Stored encrypted. BitOne never shows it again.">
          {h.secretMultiline ? (
            <textarea value={secret} onChange={(e) => setSecret(e.target.value)} required rows={5} autoComplete="off" spellCheck={false} className={`${fieldCls} font-mono text-[12px]`} />
          ) : (
            <input type="password" value={secret} onChange={(e) => setSecret(e.target.value)} required autoComplete="off" spellCheck={false} className={`${fieldCls} font-mono text-[13px]`} />
          )}
        </Field>
      )}
      {error && <p role="alert" className="rounded-[10px] border border-btc-line bg-[#17110a] px-3 py-2.5 text-[13px] text-[#f5b56b]">{error}</p>}
      <div className="flex items-center gap-2">
        <button type="submit" disabled={busy} className={btnClass("btc")}>
          {busy && <Spinner />}
          {busy ? `Checking with ${h.name}…` : accountId ? "Replace key" : "Connect"}
        </button>
        <button type="button" onClick={onCancel} disabled={busy} className={btnClass("ghost")}>Cancel</button>
      </div>
    </form>
  );
}

export function ExchangesView({ data, vaultId }: { data: Exchanges; vaultId: string }) {
  const router = useRouter();
  const limit = data.sweep_limit_sats;
  const [adding, setAdding] = useState<Provider | null>(null);
  const [replacing, setReplacing] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const done = () => {
    setAdding(null);
    setReplacing(null);
    router.refresh();
  };
  const act = async (k: string, fn: () => Promise<unknown>) => {
    setBusy(k);
    setError(null);
    try {
      await fn();
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="pagein flex flex-col gap-[18px]">
      <PageHeader crumb="Vault / Exchanges" title="Exchanges" />
      {error && <p role="alert" className="rounded-[10px] border border-btc-line bg-[#17110a] px-3 py-2.5 text-[13px] text-[#f5b56b]">{error}</p>}
      {data.exchanges.length > 0 && (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,380px),1fr))] gap-[18px]">
          {data.exchanges.map((x) => {
            const over = limit !== null && x.balance_sats > limit;
            return (
              <article key={x.id} className="flex flex-col gap-[18px] rounded-[18px] border border-line bg-panel p-[22px]">
                <div className="flex items-center gap-3.5">
                  <ExchangeLogo id={x.provider} name={x.name} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-brand text-[19px] tracking-[-0.02em]">{x.name}</div>
                    <div className={`tnum mt-1 text-[11px] ${x.sync_error ? "text-btc" : "text-subtle"}`}>{x.sync_error ? "Sync failing" : x.synced ? `Synced ${x.synced}` : "Not synced yet"}</div>
                  </div>
                  <div className="text-right">
                    <div className="tnum text-xl tracking-[-0.03em]">{btc(x.balance_sats, 4)} <span className="text-[#7C7CF0]">₿</span></div>
                    {x.held_sats > 0 && <div className="tnum text-[11px] text-subtle">{btc(x.held_sats, 4)} on hold</div>}
                    {limit !== null && <div className={`cap mt-1 text-[10px] ${over ? "text-btc" : "text-ok"}`}>{over ? "Over sweep threshold" : "Under threshold"}</div>}
                  </div>
                </div>
                {x.sync_error && <p className="rounded-xl border border-btc-line bg-[#17110a] px-3.5 py-3 text-[13px] text-[#f5b56b]">{x.sync_error}</p>}
                {limit !== null && (
                  <div>
                    <div className="cap mb-2 flex justify-between text-[10px] text-subtle">
                      <span>Sweep threshold</span>
                      <span>{btc(limit, 4)} ₿</span>
                    </div>
                    <div className="relative h-1.5 rounded-md bg-line">
                      <div className="h-1.5 rounded-md" style={{ width: `${Math.min(100, (x.balance_sats / (limit * 2)) * 100)}%`, background: over ? "#F7931A" : "#7C7CF0" }} />
                      <span className="absolute -bottom-1 -top-1 left-1/2 border-l-2 border-fg" />
                    </div>
                  </div>
                )}
                <Permissions x={x} />
                {replacing === x.id && <KeyForm provider={x.provider as Provider} vaultId={vaultId} accountId={x.id} onDone={done} onCancel={() => setReplacing(null)} />}
                <div className="mt-auto flex flex-wrap gap-2 border-t border-line pt-3.5">
                  <button type="button" onClick={() => act(`s${x.id}`, () => call(`/vaults/${vaultId}/exchanges/accounts/${x.id}/sync`, { body: {} }))} disabled={!!busy} className={btnClass()}>
                    {busy === `s${x.id}` && <Spinner />}
                    Sync now
                  </button>
                  <button type="button" onClick={() => setReplacing(x.id)} disabled={!!busy} className={btnClass()}>Replace key</button>
                  <button
                    type="button"
                    onClick={() => window.confirm(`Disconnect ${x.name}? BitOne deletes its copy of the key. Revoke the key on ${x.name} too.`) && act(`r${x.id}`, () => call(`/vaults/${vaultId}/exchanges/accounts/${x.id}`, { method: "DELETE" }))}
                    disabled={!!busy}
                    className={btnClass("ghost", "ml-auto px-1.5")}
                  >
                    Disconnect
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
      {adding ? (
        <KeyForm provider={adding} vaultId={vaultId} onDone={done} onCancel={() => setAdding(null)} />
      ) : (
        <section className="rounded-[18px] border border-line bg-panel p-[22px]">
          <div className="text-[15px] font-bold uppercase tracking-[0.04em]">{data.exchanges.length ? "Connect another exchange" : "Connect an exchange"}</div>
          <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-subtle">
            BitOne reads your bitcoin balance with a view-only API key, so it can warn you when too much sits on an exchange. It checks the key can&apos;t trade or
            withdraw, keeps it encrypted, and never moves anything.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {data.supported.map((m) => (
              <button key={m.id} type="button" onClick={() => setAdding(m.id as Provider)} className="flex items-center gap-3 rounded-xl border border-line bg-well p-3.5 text-left hover:border-btc-line">
                <ExchangeLogo id={m.id} name={m.name} size={36} />
                <span className="flex-1 font-semibold">{m.name}</span>
                <span className="cap text-[10px] text-btc">Connect →</span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
