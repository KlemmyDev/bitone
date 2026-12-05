import { SweepFlow } from "@/components/pages/Sweep";
import { VaultPage } from "@/components/VaultPage";
import { getAddresses, getExchanges, getOverview, orNotFound } from "@/lib/api";

async function Data({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [ex, addrs, overview] = await Promise.all([
    orNotFound(getExchanges(id)),
    orNotFound(getAddresses(id)),
    orNotFound(getOverview(id)),
  ]);
  const selfSats = overview.sources.filter((s) => s.kind === "hardware").reduce((a, s) => a + s.balance_sats, 0);
  return (
    <SweepFlow
      vaultId={id}
      sources={ex.exchanges.map((x) => ({ id: x.id, name: x.name, balance_sats: x.balance_sats }))}
      destinations={addrs
        .filter((a) => a.status === "trusted" && a.kind.includes("receive"))
        .map((a) => ({ name: a.verified_on, address: a.address }))}
      totalSats={overview.total_sats}
      selfSats={selfSats}
    />
  );
}

export default function Page({ params }: PageProps<"/vaults/[id]/sweep">) {
  return <VaultPage><Data params={params} /></VaultPage>;
}
