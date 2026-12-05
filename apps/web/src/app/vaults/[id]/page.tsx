import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Skeleton } from "@/components/ui";
import { OverviewView } from "@/components/Overview";
import { ApiError, getOverview } from "@/lib/api";

async function OverviewData({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = await getOverview(id).catch((e) => {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  });
  return <OverviewView data={data} />;
}

function OverviewSkeleton() {
  return (
    <div className="flex flex-col gap-[18px]">
      <div className="h-16" />
      <div className="grid gap-[18px] lg:grid-cols-[2fr_1fr]">
        <Skeleton className="h-64" />
        <Skeleton className="h-64" />
      </div>
      <Skeleton className="h-72" />
    </div>
  );
}

export default function VaultOverviewPage({ params }: PageProps<"/vaults/[id]">) {
  return (
    <Suspense fallback={<OverviewSkeleton />}>
      <OverviewData params={params} />
    </Suspense>
  );
}
