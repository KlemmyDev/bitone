import Link from "next/link";
import type { Overview, Source } from "@/lib/api";
import { btc } from "@/lib/format";
import { BrandMark } from "./BrandMark";
import { ExchangeLogo } from "./ExchangeLogo";
import { Protections } from "./Protections";
import { SecurityScore } from "./SecurityScore";
import { Button } from "./ui";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const RING: Record<string, string> = { trezor: "#F7931A", ledger: "#9D8CF2", kraken: "#7132F5", ir: "#2FA8FF" };
const ringColor = (id: string) => RING[id] ?? "#8E8E99";

const ACT = {
  sweep: { glyph: "⇣", fg: "#F7931A", bg: "#1C150C" },
  receive: { glyph: "+", fg: "#4ADE80", bg: "#0F1A13" },
  device: { glyph: "✓", fg: "#4ADE80", bg: "#0F1A13" },
  alert: { glyph: "!", fg: "#D9705A", bg: "#22120E" },
  reconcile: { glyph: "↻", fg: "#A5A5AF", bg: "#16161B" },
} as const;

const linkCap = "cap text-[10px] text-btc hover:text-[#ffb357]";

function MiniDevice({ id }: { id: string }) {
  const ledger = id === "ledger";
  return (
    <span className="flex h-11 w-11 items-center justify-center [perspective:300px]" aria-hidden>
      <span
        className={`relative box-border flex border border-[#3a3a42] bg-[linear-gradient(#24242a,#18181d)] shadow-[5px_7px_12px_rgba(0,0,0,.5)] ${
          ledger ? "h-4 w-[42px] gap-[3px] rounded px-[3px] py-0.5" : "h-10 w-[26px] rounded-[7px] px-[3px] pb-2 pt-[3px]"
        }`}
        style={{ transform: ledger ? "rotateY(-22deg) rotateZ(-10deg)" : "rotateY(-22deg) rotateX(6deg)" }}
      >
        <span className={`flex items-center justify-center rounded-[2px] bg-[#050507] text-[7px] font-bold text-btc ${ledger ? "basis-[60%]" : "flex-1"}`}>₿</span>
        {ledger ? (
          <span className="ml-auto h-[9px] w-[9px] self-center rounded-full border border-[#4a4a54] bg-[#2e2e36]" />
        ) : (
          <span className="absolute bottom-[3px] left-1/2 -ml-1 h-0.5 w-2 rounded-[1px] bg-[#4a4a54]" />
        )}
      </span>
    </span>
  );
}

function SourceCard({ s, total, vaultId }: { s: Source; total: number; vaultId: string }) {
  const pct = (s.balance_sats / total) * 100;
  const color = ringColor(s.id);
  const hw = s.kind === "hardware";
  return (
    <Link
      href={`/vaults/${vaultId}/${hw ? "wallets" : "exchanges"}`}
      className="lift flex flex-col gap-4 rounded-[20px] border border-line bg-panel p-[18px] text-left"
    >
      <div className="flex w-full items-center justify-between">
        {hw ? <MiniDevice id={s.id} /> : <ExchangeLogo id={s.id} name={s.name} />}
        <span className="relative h-[46px] w-[46px] flex-none">
          <svg viewBox="0 0 46 46" width="46" height="46" aria-hidden className="-rotate-90">
            <circle cx="23" cy="23" r="18" fill="none" stroke="#1D1D22" strokeWidth="5" />
            <circle
              cx="23"
              cy="23"
              r="18"
              fill="none"
              stroke={color}
              strokeWidth="5"
              strokeLinecap="round"
              pathLength={100}
              strokeDasharray={`${Math.max(2, pct)} 100`}
              style={{ animation: "arcdraw .9s cubic-bezier(.2,.8,.2,1) .3s both" }}
            />
          </svg>
          <span className="tnum absolute inset-0 flex items-center justify-center text-[10px]">{pct < 10 ? pct.toFixed(1) : Math.round(pct)}%</span>
        </span>
      </div>
      <div className="flex flex-col gap-1">
        <span className="font-brand text-[15px] tracking-[-0.01em]">{s.name}</span>
        <span className="cap text-[9px] text-subtle">{s.detail}</span>
      </div>
      <div className="tnum text-[22px] tracking-[-0.03em]">
        {btc(s.balance_sats, 4)}
        <span className="ml-1.5" style={{ color }}>₿</span>
      </div>
      <div className="flex w-full items-center justify-between border-t border-[#19191e] pt-3">
        <span className={`cap flex items-center gap-1.5 text-[9px] ${hw ? "text-ok" : "text-btc"}`}>
          <span className={`h-1.5 w-1.5 rounded-[2px] ${hw ? "bg-ok" : "bg-btc"}`} />
          {s.chip}
        </span>
        <span className="arrow text-faint transition-all duration-200">→</span>
      </div>
    </Link>
  );
}

export function OverviewView({ data }: { data: Overview }) {
  const { vault, total_sats, sources, security, next_sweep, protections, activity, spark_30d_sats: spark } = data;
  const base = `/vaults/${vault.id}`;
  const exchanges = sources.filter((s) => s.kind === "exchange");

  // 30-day sparkline
  const ymax = Math.max(...spark) * 1.08;
  const Y = (v: number) => 110 - (v / ymax) * 110;
  const X = (i: number) => (i / (spark.length - 1)) * 300;
  const line = spark.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`);
  const deltaPct = ((spark[spark.length - 1] - spark[0]) / spark[0]) * 100;
  const asOf = new Date(data.as_of + "T00:00:00Z");
  const start = new Date(asOf);
  start.setUTCDate(start.getUTCDate() - (spark.length - 1));
  const startLabel = `${start.getUTCDate()} ${MONTHS[start.getUTCMonth()]}`;

  const days = [...new Set(activity.map((a) => a.day))];

  return (
    <div className="pagein flex flex-col gap-[18px]">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="cap text-subtle">{vault.name} / Overview</div>
          <h1 className="mt-1.5 text-[30px] font-bold uppercase tracking-[0.02em]">Overview</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button>Receive</Button>
          <Button href={`${base}/sweep`}>Sweep to cold</Button>
          <Button primary href={`${base}/connect`}>+ Connect</Button>
        </div>
      </div>

      <section className="up flex flex-wrap gap-[18px]" style={{ animationDelay: ".04s" }}>
        <div className="relative flex flex-[1.6_1_440px] flex-wrap gap-7 overflow-hidden rounded-[20px] border border-line bg-panel p-[26px]">
          <div className="flex min-w-0 flex-[1_1_260px] flex-col gap-3.5">
            <div className="flex items-center justify-between">
              <span className="cap text-[10px] text-subtle">Total holdings</span>
              <Link href={`${base}/history`} className={linkCap}>History →</Link>
            </div>
            <div className="tnum text-[46px] font-medium leading-none tracking-[-0.045em]">
              {btc(total_sats)}
              <span className="ml-2 text-btc">₿</span>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="tnum text-[13px] text-subtle">≈ A$ [VALUE]</span>
              <span className={`cap rounded-md px-2 py-[3px] text-[10px] ${deltaPct >= 0 ? "bg-ok-soft text-ok" : "bg-[#22120e] text-danger"}`}>
                {deltaPct >= 0 ? "+" : ""}
                {deltaPct.toFixed(1)}% · 30d
              </span>
            </div>
            <div className="mt-auto flex flex-col gap-2">
              <div className="relative h-[110px]">
                <svg viewBox="0 0 300 110" preserveAspectRatio="none" role="img" aria-label="Total holdings over 30 days" className="absolute inset-0 h-full w-full overflow-visible">
                  <path d={`M0,110 L${line.join(" L")} L300,110 Z`} fill="#F7931A" fillOpacity="0.12" />
                  <path d={`M${line.join(" L")}`} fill="none" stroke="#F7931A" strokeWidth="2" vectorEffect="non-scaling-stroke" />
                </svg>
                <span
                  aria-hidden
                  className="absolute -right-[5px] h-2.5 w-2.5 rounded-[3px] bg-btc shadow-[0_0_0_2px_#101013]"
                  style={{ top: Y(spark[spark.length - 1]) - 5 }}
                />
              </div>
              <div className="cap flex justify-between text-[9px] tracking-[0.12em] text-faint">
                <span>{startLabel}</span>
                <span>Today</span>
              </div>
            </div>
          </div>
        </div>
        <SecurityScore factors={security.factors} trend={security.trend_this_month} sweepHref={`${base}/sweep`} />
      </section>

      <section className="up flex flex-col gap-3" style={{ animationDelay: ".1s" }}>
        <div className="flex items-baseline justify-between">
          <h2 className="text-[13px] font-bold uppercase tracking-[0.12em]">Where it lives</h2>
          <span className="cap text-[10px] text-faint">
            {sources.length} sources · {btc(total_sats, 4)} ₿
          </span>
        </div>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(230px,1fr))] gap-3.5">
          {sources.map((s) => (
            <SourceCard key={s.id} s={s} total={total_sats} vaultId={vault.id} />
          ))}
        </div>
      </section>

      {next_sweep && (
        <section className="up flex flex-wrap items-center gap-7 overflow-hidden rounded-[20px] border border-line bg-panel px-[26px] py-6" style={{ animationDelay: ".16s" }}>
          <div className="flex flex-[1_1_220px] flex-col gap-2.5">
            <span className="cap flex items-center gap-2 text-[10px] text-subtle">
              <span className="h-1.5 w-1.5 rounded-[2px] bg-btc" style={{ animation: "pulse 2s infinite" }} />
              Next auto-sweep
            </span>
            <span className="font-brand text-2xl tracking-[-0.02em]">{next_sweep.at_label}</span>
            <div className="flex gap-[3px]" role="img" aria-label={`${next_sweep.in_label} to go`}>
              {Array.from({ length: 12 }, (_, i) => {
                const lit = i < Math.round(next_sweep.progress * 12);
                return (
                  <span
                    key={i}
                    className="h-2 max-w-[18px] flex-1 rounded-[3px]"
                    style={{
                      background: lit ? "#F7931A" : "#1D1D22",
                      opacity: lit ? 0.35 + i * 0.09 : 1,
                      animation: `cell .35s cubic-bezier(.2,.8,.2,1.3) ${0.2 + i * 0.03}s both`,
                    }}
                  />
                );
              })}
            </div>
            <span className="cap text-[9px] text-faint">
              {next_sweep.in_label} · threshold {btc(next_sweep.threshold_sats, 2)} ₿
            </span>
          </div>
          <div className="relative h-[120px] flex-[2_1_380px]">
            <svg viewBox="0 0 400 120" preserveAspectRatio="none" aria-hidden className="absolute inset-0 h-full w-full">
              {["M70 30 C 220 30, 220 60, 340 60", "M70 90 C 220 90, 220 60, 340 60"].slice(0, Math.max(1, exchanges.length)).map((d) => (
                <g key={d}>
                  <path d={d} fill="none" stroke="#2A2A31" strokeWidth="2" vectorEffect="non-scaling-stroke" />
                  <path d={d} fill="none" stroke="#F7931A" strokeWidth="2.5" strokeDasharray="6 14" vectorEffect="non-scaling-stroke" style={{ animation: "flow 1.2s linear infinite" }} />
                </g>
              ))}
            </svg>
            {exchanges.slice(0, 2).map((x, i) => (
              <span
                key={x.id}
                className={`absolute left-0 flex items-center gap-2 rounded-[10px] border border-line-strong bg-well py-1.5 pl-1.5 pr-2.5 ${i === 0 ? "top-3" : "bottom-3"}`}
              >
                <ExchangeLogo id={x.id} name={x.name} size={24} />
                <span className="tnum text-[11px]">{btc(x.balance_sats, 4)}</span>
              </span>
            ))}
            <span
              className="absolute right-0 top-1/2 -mt-[30px] flex h-[60px] w-[60px] flex-col items-center justify-center gap-1 rounded-2xl border border-btc bg-btc-soft"
              style={{ animation: "glow 2.4s infinite" }}
            >
              <BrandMark size={24} />
              <span className="cap text-[7px] text-btc">{next_sweep.destination.split(" ")[0]}</span>
            </span>
          </div>
          <div className="flex min-w-[150px] flex-none flex-col items-stretch gap-2.5">
            <div className="text-right">
              <div className="tnum text-[22px] tracking-[-0.03em]">
                {btc(next_sweep.pending_sats, 4)} <span className="text-btc">₿</span>
              </div>
              <div className="cap mt-1 text-[9px] text-subtle">Going home</div>
            </div>
            <Link href={`${base}/sweep`} className="cap flex h-10 items-center justify-center rounded-[10px] bg-btc font-semibold text-ink hover:bg-[#ffa33a]">
              Sweep now
            </Link>
          </div>
        </section>
      )}

      <section className="up flex flex-wrap gap-[18px]" style={{ animationDelay: ".22s" }}>
        <Protections items={protections} />
        <div className="flex flex-[1_1_380px] flex-col gap-3 rounded-[20px] border border-line bg-panel p-[22px]">
          <div className="flex items-center justify-between">
            <h2 className="text-[13px] font-bold uppercase tracking-[0.12em]">Activity</h2>
            <Link href={`${base}/audit`} className={linkCap}>Audit log →</Link>
          </div>
          {days.map((day) => (
            <div key={day} className="flex flex-col gap-3">
              <div className="cap pt-1 text-[9px] text-faint">{day}</div>
              {activity
                .filter((a) => a.day === day)
                .map((a) => {
                  const st = ACT[a.kind];
                  const blocked = a.kind === "alert";
                  return (
                    <div key={a.title} className="flex items-center gap-3 rounded-xl border border-[#17171c] bg-[#0c0c0f] px-2.5 py-2">
                      <span
                        aria-hidden
                        className="grid h-[30px] w-[30px] flex-none place-items-center rounded-[9px] border text-[13px] font-bold"
                        style={{ background: st.bg, color: st.fg, borderColor: st.fg + "33" }}
                      >
                        {st.glyph}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-[13px] font-semibold">{a.title}</div>
                        <div className="mt-0.5 truncate text-xs text-subtle">{a.sub}</div>
                      </div>
                      <div className="flex-none text-right">
                        <div
                          className={`tnum text-xs ${blocked ? "text-danger line-through" : a.amount_sats !== null ? "text-fg" : "text-faint"}`}
                        >
                          {a.amount_sats === null ? "—" : `${a.kind === "sweep" || a.kind === "receive" ? "+" : ""}${btc(a.amount_sats, 4)} ₿`}
                        </div>
                        <div className="cap mt-[3px] text-[9px] text-faint">{a.when}</div>
                      </div>
                    </div>
                  );
                })}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
