import { AlertsView } from "@/components/pages/Alerts";
import { VaultPage } from "@/components/VaultPage";
import { getAlerts, orNotFound } from "@/lib/api";

async function Data({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AlertsView vaultId={id} data={await orNotFound(getAlerts(id))} />;
}

export default function Page({ params }: PageProps<"/vaults/[id]/alerts">) {
  return <VaultPage><Data params={params} /></VaultPage>;
}
