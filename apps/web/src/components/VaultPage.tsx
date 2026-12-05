import { Suspense, type ReactNode } from "react";
import { Skeleton } from "./ui";

/** Wraps a vault page's async body in Suspense (required by cacheComponents). */
export function VaultPage({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="flex flex-col gap-[18px]">
          <div className="h-16" />
          <Skeleton className="h-40" />
          <Skeleton className="h-72" />
        </div>
      }
    >
      {children}
    </Suspense>
  );
}
