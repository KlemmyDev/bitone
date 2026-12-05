import { AuditView } from "@/components/pages/Audit";
import { VaultPage } from "@/components/VaultPage";
import { getAudit, orNotFound } from "@/lib/api";

async function Data({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AuditView log={await orNotFound(getAudit(id))} />;
}

export default function Page({ params }: PageProps<"/vaults/[id]/audit">) {
  return <VaultPage><Data params={params} /></VaultPage>;
}
