import { SweepGuide } from "@/components/pages/Sweep";
import { VaultPage } from "@/components/VaultPage";
import { getAddresses, getExchanges, orNotFound } from "@/lib/api";

async function Data({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [ex, addrs] = await Promise.all([orNotFound(getExchanges(id)), orNotFound(getAddresses(id))]);
  return <SweepGuide vaultId={id} exchanges={ex.exchanges} addresses={addrs} limitSats={ex.sweep_limit_sats} />;
}

export default function Page({ params }: PageProps<"/vaults/[id]/sweep">) {
  return <VaultPage><Data params={params} /></VaultPage>;
}
