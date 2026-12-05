import { PolicyBuilder } from "@/components/pages/Policies";
import { VaultPage } from "@/components/VaultPage";
import { getOverview, orNotFound } from "@/lib/api";

async function Data({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const o = await orNotFound(getOverview(id));
  return <PolicyBuilder active={o.protections} />;
}

export default function Page({ params }: PageProps<"/vaults/[id]/policies">) {
  return <VaultPage><Data params={params} /></VaultPage>;
}
