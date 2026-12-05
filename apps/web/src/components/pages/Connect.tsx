import Link from "next/link";
import { btnClass } from "../ui";

const DEVICES = [
  { id: "trezor", name: "Trezor", models: "Safe 3, Safe 5, Model T, Model One", how: "Over USB, through Trezor Connect" },
  { id: "ledger", name: "Ledger", models: "Nano S Plus, Nano X, Stax, Flex", how: "Over USB (WebHID) with the Bitcoin app open" },
];

/** Direct connect is phase 2: until it lands, say so plainly rather than pretend. */
export function ConnectFlow({ vaultId }: { vaultId: string }) {
  return (
    <div className="pagein mx-auto flex max-w-[760px] flex-col gap-7 pt-4">
      <div>
        <div className="cap text-btc">Connect a hardware wallet</div>
        <h1 className="mb-2 mt-2.5 text-[34px] font-bold uppercase tracking-[0.02em]">Coming in the next beta</h1>
        <p className="leading-relaxed text-muted">
          BitOne will connect to your device in this browser, ask it to share the account&apos;s public key (you approve it on the device&apos;s screen), and watch that
          account read-only from your node or mempool.space. Your seed never leaves the device, and BitOne can never sign or move anything.
        </p>
      </div>
      <div className="grid gap-3.5 sm:grid-cols-2">
        {DEVICES.map((d) => (
          <div key={d.id} className="flex flex-col gap-2 rounded-2xl border border-line bg-panel p-5">
            <span className="text-base font-bold uppercase tracking-[0.04em]">{d.name}</span>
            <span className="text-[13px] text-muted">{d.models}</span>
            <span className="tnum text-[11px] text-subtle">{d.how}</span>
          </div>
        ))}
      </div>
      <div className="rounded-2xl border border-line bg-panel p-5 text-[13px] leading-relaxed text-muted">
        <div className="mb-1 font-semibold text-fg">Get ready now</div>
        Choose where BitOne reads the blockchain in <Link href={`/vaults/${vaultId}/settings/system`} className="text-btc hover:text-[#ffb357]">Settings › Bitcoin network</Link>{" "}
        (your own node keeps your addresses private), and add your wallets&apos; receive addresses to the{" "}
        <Link href={`/vaults/${vaultId}/addresses`} className="text-btc hover:text-[#ffb357]">address book</Link>.
      </div>
      <div>
        <Link href={`/vaults/${vaultId}`} className={btnClass("secondary")}>← Back to overview</Link>
      </div>
    </div>
  );
}
