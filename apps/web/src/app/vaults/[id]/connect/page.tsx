import { Suspense } from "react";
import { ConnectFlow } from "@/components/pages/Connect";

async function Body({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ConnectFlow vaultId={id} />;
}

export default function Page({ params }: PageProps<"/vaults/[id]/connect">) {
  return <Suspense><Body params={params} /></Suspense>;
}
