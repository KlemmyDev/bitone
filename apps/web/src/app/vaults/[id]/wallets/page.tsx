import { WalletsView } from "@/components/pages/Wallets";
import { VaultPage } from "@/components/VaultPage";
import { getDevices, orNotFound } from "@/lib/api";

async function Data({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <WalletsView vaultId={id} devices={await orNotFound(getDevices(id))} trezorEmail={process.env.BITONE_TREZOR_EMAIL ?? ""} />;
}

export default function Page({ params }: PageProps<"/vaults/[id]/wallets">) {
  return <VaultPage><Data params={params} /></VaultPage>;
}
