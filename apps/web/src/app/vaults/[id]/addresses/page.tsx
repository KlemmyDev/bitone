import { AddressBookView } from "@/components/pages/AddressBook";
import { VaultPage } from "@/components/VaultPage";
import { getAddresses, orNotFound } from "@/lib/api";

async function Data({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AddressBookView vaultId={id} rows={await orNotFound(getAddresses(id))} />;
}

export default function Page({ params }: PageProps<"/vaults/[id]/addresses">) {
  return <VaultPage><Data params={params} /></VaultPage>;
}
