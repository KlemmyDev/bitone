import { Suspense } from "react";
import { SettingsTabs } from "@/components/settings/SettingsTabs";

async function Tabs({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <SettingsTabs vaultId={id} />;
}

export default function SettingsLayout({ children, params }: LayoutProps<"/vaults/[id]/settings">) {
  return (
    <div className="pagein flex flex-col gap-[18px]">
      <div>
        <div className="cap text-subtle">Account / Settings</div>
        <h1 className="mt-1.5 text-[30px] font-bold uppercase tracking-[0.02em]">Settings</h1>
      </div>
      <Suspense fallback={<div className="h-11" />}>
        <Tabs params={params} />
      </Suspense>
      {children}
    </div>
  );
}
