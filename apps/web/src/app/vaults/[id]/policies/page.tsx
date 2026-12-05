import { PolicyBuilder } from "@/components/pages/Policies";
import { VaultPage } from "@/components/VaultPage";
import { getPolicies, orNotFound } from "@/lib/api";

async function Data({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PolicyBuilder vaultId={id} policies={await orNotFound(getPolicies(id))} />;
}

export default function Page({ params }: PageProps<"/vaults/[id]/policies">) {
  return <VaultPage><Data params={params} /></VaultPage>;
}
