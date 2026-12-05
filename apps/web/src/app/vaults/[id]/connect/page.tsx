import { Suspense } from "react";
import { ConnectFlow } from "@/components/pages/Connect";

async function Body({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Trezor Connect asks apps for a contact email (shown to Trezor, not to you). Optional: set BITONE_TREZOR_EMAIL.
  return <ConnectFlow vaultId={id} trezorEmail={process.env.BITONE_TREZOR_EMAIL ?? ""} />;
}

export default function Page({ params }: PageProps<"/vaults/[id]/connect">) {
  return <Suspense><Body params={params} /></Suspense>;
}
