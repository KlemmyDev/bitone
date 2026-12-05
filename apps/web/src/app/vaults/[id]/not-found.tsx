import Link from "next/link";

export default function VaultNotFound() {
  return (
    <div className="mx-auto mt-16 max-w-lg rounded-2xl border border-line bg-panel p-7">
      <div className="cap text-subtle">Not found</div>
      <p className="mt-3 text-muted">There&apos;s no vault at this address. It may have been renamed or deleted.</p>
      <Link href="/" className="cap mt-5 inline-block text-btc hover:text-[#ffb357]">
        Go to your vaults →
      </Link>
    </div>
  );
}
