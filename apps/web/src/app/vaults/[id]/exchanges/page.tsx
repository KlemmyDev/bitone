import { ExchangesView } from "@/components/pages/Exchanges";
import { VaultPage } from "@/components/VaultPage";
import { getExchanges, orNotFound } from "@/lib/api";

async function Data({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ExchangesView vaultId={id} data={await orNotFound(getExchanges(id))} />;
}

export default function Page({ params }: PageProps<"/vaults/[id]/exchanges">) {
  return <VaultPage><Data params={params} /></VaultPage>;
}
