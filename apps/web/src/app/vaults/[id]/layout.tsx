import { Suspense } from "react";
import Link from "next/link";
import { Nav } from "@/components/Nav";
import { VaultPicker } from "@/components/VaultPicker";
import { Logo } from "@/components/BrandMark";
import { AccountMenu } from "@/components/AccountMenu";
import { DeviceDock } from "@/components/DeviceDock";
import { getAlerts, getDevices, getVaults } from "@/lib/api";

async function Picker({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, vaults] = await Promise.all([params, getVaults().catch(() => [])]);
  return <VaultPicker vaults={vaults} currentId={id} />;
}

async function Dock({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const devices = await getDevices(id).catch(() => []);
  return <DeviceDock key={id} devices={devices} vaultId={id} />;
}

async function Account({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AccountMenu vaultId={id} />;
}

async function NavFor({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const alerts = await getAlerts(id).catch(() => null);
  return <Nav vaultId={id} alertCount={alerts?.open.length ?? 0} />;
}

export default function VaultLayout({ children, params }: LayoutProps<"/vaults/[id]">) {
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-50 border-b border-[#1a1a1f] bg-[rgba(8,8,10,0.94)]">
        <div className="mx-auto flex h-16 max-w-[1400px] items-center gap-4 px-7">
          <Link href="/" className="flex-none" aria-label="BitOne home">
            <Logo size={21} />
          </Link>
          <Suspense fallback={<div className="flex-1" />}>
            <NavFor params={params} />
          </Suspense>
          <div className="flex flex-none items-center gap-2">
            <Suspense fallback={<div className="h-10 w-[62px] rounded-xl border border-[#222228] bg-raised" />}>
              <Picker params={params} />
            </Suspense>
            <button
              type="button"
              aria-label="Search"
              className="grid h-9 w-9 place-items-center rounded-[10px] border border-line bg-panel text-muted hover:text-fg"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <circle cx="11" cy="11" r="7" />
                <path d="M20 20l-3.5-3.5" />
              </svg>
            </button>
            <Suspense fallback={<div className="h-9 w-9 rounded-[10px] bg-btc-soft" />}>
              <Account params={params} />
            </Suspense>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-[1320px] px-7 pb-28 pt-[30px]">{children}</main>
      <Suspense>
        <Dock params={params} />
      </Suspense>
    </div>
  );
}
