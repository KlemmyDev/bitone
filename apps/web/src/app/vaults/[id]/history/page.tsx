import { HistoryView } from "@/components/pages/History";
import { VaultPage } from "@/components/VaultPage";
import { getHistory, orNotFound } from "@/lib/api";

async function Data({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <HistoryView history={await orNotFound(getHistory(id))} />;
}

export default function Page({ params }: PageProps<"/vaults/[id]/history">) {
  return <VaultPage><Data params={params} /></VaultPage>;
}
