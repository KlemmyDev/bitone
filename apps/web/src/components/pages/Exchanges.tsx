import type { Exchanges } from "@/lib/api";
import { btc } from "@/lib/format";
import { ExchangeLogo } from "../ExchangeLogo";
import { PageHeader } from "../ui";

export function ExchangesView({ data }: { data: Exchanges; vaultId: string }) {
  const limit = data.sweep_limit_sats;
  return (
    <div className="pagein flex flex-col gap-[18px]">
      <PageHeader crumb="Vault / Exchanges" title="Exchanges" />
      {data.exchanges.length > 0 && (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,380px),1fr))] gap-[18px]">
          {data.exchanges.map((x) => {
            const over = limit !== null && x.balance_sats > limit;
            const readOnly = x.can_trade === false && x.can_withdraw === false;
            return (
              <article key={x.id} className="flex flex-col gap-[18px] rounded-[18px] border border-line bg-panel p-[22px]">
                <div className="flex items-center gap-3.5">
                  <ExchangeLogo id={x.provider} name={x.name} />
                  <div className="min-w-0 flex-1">
                    <div className="font-brand text-[19px] tracking-[-0.02em]">{x.name}</div>
                    <div className="tnum mt-1 text-[11px] text-subtle">{x.synced ? `Synced ${x.synced}` : "Not synced yet"}</div>
                  </div>
                  <div className="text-right">
                    <div className="tnum text-xl tracking-[-0.03em]">{btc(x.balance_sats, 4)} <span className="text-[#7C7CF0]">₿</span></div>
                    {limit !== null && <div className={`cap mt-1 text-[10px] ${over ? "text-btc" : "text-ok"}`}>{over ? "Over sweep threshold" : "Under threshold"}</div>}
                  </div>
                </div>
                <div className={`rounded-xl border px-3.5 py-3 text-[13px] ${readOnly ? "border-ok-line bg-ok-soft text-ok" : "border-btc-line bg-[#17110a] text-[#f5b56b]"}`}>
                  {readOnly ? "✓ Read-only key: it can't trade or withdraw." : "This key's permissions haven't been confirmed as read-only."}
                </div>
              </article>
            );
          })}
        </div>
      )}
      <section className="rounded-[18px] border border-line bg-panel p-[22px]">
        <div className="text-[15px] font-bold uppercase tracking-[0.04em]">{data.exchanges.length ? "Connect another exchange" : "Connect an exchange"}</div>
        <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-subtle">
          BitOne will read your exchange balances with a read-only API key, so it can warn you when too much sits there. It will never ask for a key that can trade or
          withdraw. Exchange connections arrive in the next beta, after hardware wallets.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {data.supported.map((m) => (
            <div key={m.id} className="flex items-center gap-3 rounded-xl border border-line bg-well p-3.5">
              <ExchangeLogo id={m.id} name={m.name} size={36} />
              <span className="flex-1 font-semibold">{m.name}</span>
              <span className="cap rounded-full border border-line-strong px-2 py-0.5 text-[9px] text-subtle">{m.available ? "Available" : "Coming soon"}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
