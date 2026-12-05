import { VaultSettings } from "@/components/settings/Vault";
import { VaultPage } from "@/components/VaultPage";
import { getVaults, orNotFound } from "@/lib/api";
import { notFound } from "next/navigation";

export const metadata = { title: "Vault · BitOne" };

async function Data({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const vaults = await orNotFound(getVaults());
  const v = vaults.find((x) => x.id === id);
  if (!v) notFound();
  return <VaultSettings vault={v} others={vaults.filter((x) => x.id !== id).map((x) => x.id)} />;
}

export default function Page({ params }: PageProps<"/vaults/[id]/settings/vault">) {
  return <VaultPage><Data params={params} /></VaultPage>;
}
