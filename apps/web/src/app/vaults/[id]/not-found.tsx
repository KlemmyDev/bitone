import Link from "next/link";

export default function VaultNotFound() {
  return (
    <div className="mx-auto mt-16 max-w-lg rounded-2xl border border-line bg-panel p-7">
      <div className="cap text-subtle">Not available yet</div>
      <p className="mt-3 text-muted">This vault has no sample data yet. Only the Klemm Family Vault is filled in so far.</p>
      <Link href="/vaults/family" className="cap mt-5 inline-block text-btc hover:text-[#ffb357]">
        Go to Klemm Family Vault →
      </Link>
    </div>
  );
}
