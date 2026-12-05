import type { Exchanges } from "@/lib/api";
import { btc } from "@/lib/format";
import { ExchangeLogo, exchangeId } from "../ExchangeLogo";
import { Button, PageHeader } from "../ui";

export function ExchangesView({ data, vaultId }: { data: Exchanges; vaultId: string }) {
  const limit = data.sweep_limit_sats;
  const scaleTop = limit * 2; // limit marker sits at 50%
  return (
    <div className="pagein flex flex-col gap-[18px]">
      <PageHeader
        crumb="Vault / Exchanges"
        title="Exchanges"
        actions={
          <>
            <Button href={`/vaults/${vaultId}/sweep`}>Sweep to cold</Button>
            <Button primary>+ Add exchange</Button>
          </>
        }
      />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,380px),1fr))] gap-[18px]">
        {data.exchanges.map((x) => {
          const over = x.balance_sats > limit;
          return (
            <article key={x.id} className="flex flex-col gap-[18px] rounded-[18px] border border-line bg-panel p-[22px]">
              <div className="flex items-center gap-3.5">
                <ExchangeLogo id={x.id} name={x.name} />
                <div className="min-w-0 flex-1">
                  <div className="font-brand text-[19px] tracking-[-0.02em]">{x.name}</div>
                  <div className="tnum mt-1 text-[11px] text-subtle">Synced {x.synced}</div>
                </div>
                <div className="text-right">
                  <div className="tnum text-xl tracking-[-0.03em]">{btc(x.balance_sats, 4)} <span className="text-[#7C7CF0]">₿</span></div>
                  <div className={`cap mt-1 text-[10px] ${over ? "text-btc" : "text-ok"}`}>{over ? "Over limit · sweep queued" : "Under limit"}</div>
                </div>
              </div>
              <div>
                <div className="cap mb-2 flex justify-between text-[10px] text-subtle">
                  <span>Sweep limit</span>
                  <span>{btc(limit, 2)} ₿</span>
                </div>
                <div className="relative h-1.5 rounded-md bg-line">
                  <div className="h-1.5 rounded-md" style={{ width: `${Math.min(100, (x.balance_sats / scaleTop) * 100)}%`, background: over ? "#F7931A" : "#7C7CF0" }} />
                  <span className="absolute -bottom-1 -top-1 left-1/2 border-l-2 border-fg" />
                </div>
              </div>
              <div>
                <div className="cap mb-2.5 text-[10px] text-subtle">API key permissions</div>
                <div className="flex flex-wrap gap-2 text-xs">
                  <span className="rounded-lg border border-ok-line bg-ok-soft px-2.5 py-1.5 text-ok">✓ Read balances</span>
                  <span className="rounded-lg border border-line-strong bg-[#16161b] px-2.5 py-1.5 text-subtle">✕ Trade</span>
                  <span className="rounded-lg border border-line-strong bg-[#16161b] px-2.5 py-1.5 text-subtle">✕ Withdraw to new addresses</span>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {[["Whitelist", x.whitelist], ["Auto-sweep to", x.sweep_to]].map(([k, v]) => (
                  <div key={k} className="rounded-xl border border-line bg-well px-3.5 py-3">
                    <div className="cap text-[9px] text-faint">{k}</div>
                    <div className="mt-1 text-[13px]">{v}</div>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-2 border-t border-line pt-3.5">
                <Button tone="btc" href={`/vaults/${vaultId}/sweep`}>Sweep now</Button>
                <Button>Rotate key</Button>
                <span className="ml-auto"><Button tone="ghost">Disconnect</Button></span>
              </div>
            </article>
          );
        })}
      </div>
      <section className="flex flex-wrap items-center gap-[18px] rounded-[18px] border border-line bg-panel p-[22px]">
        <div className="flex-[1_1_300px]">
          <div className="text-[15px] font-bold uppercase tracking-[0.04em]">Connect another exchange</div>
          <div className="mt-1.5 text-[13px] leading-normal text-subtle">BitOne asks for read-only keys. It never gets permission to trade or withdraw.</div>
        </div>
        <div className="flex flex-wrap gap-2">
          {data.supported.map((m) => (
            <button key={m} type="button" className="flex items-center gap-2 rounded-[10px] border border-line-strong bg-[#16161b] py-1.5 pl-1.5 pr-3.5 text-[13px] hover:border-[#3a3a42]">
              <ExchangeLogo id={exchangeId(m)} name={m} size={24} />
              {m}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
