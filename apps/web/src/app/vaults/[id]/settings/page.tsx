import { Suspense } from "react";
import { redirect } from "next/navigation";

async function Go({ params }: { params: Promise<{ id: string }> }) {
  redirect(`/vaults/${(await params).id}/settings/security`);
  return null;
}

export default function SettingsIndex({ params }: PageProps<"/vaults/[id]/settings">) {
  return (
    <Suspense>
      <Go params={params} />
    </Suspense>
  );
}
