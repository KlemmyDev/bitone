"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { slug: "vault", label: "This vault" },
  { slug: "security", label: "Security & passkeys" },
  { slug: "system", label: "Network & updates" },
];

export function SettingsTabs({ vaultId }: { vaultId: string }) {
  const path = usePathname();
  return (
    <nav aria-label="Settings" className="flex gap-1.5 border-b border-line">
      {TABS.map((t) => {
        const on = path.endsWith(`/settings/${t.slug}`);
        return (
          <Link
            key={t.slug}
            href={`/vaults/${vaultId}/settings/${t.slug}`}
            aria-current={on ? "page" : undefined}
            className={`relative px-3.5 pb-3 pt-1 text-[13px] transition-colors ${on ? "font-semibold text-fg" : "text-muted hover:text-fg"}`}
          >
            {t.label}
            <span className={`absolute inset-x-3.5 -bottom-px h-0.5 rounded bg-btc transition-transform duration-300 ${on ? "scale-x-100" : "scale-x-0"}`} />
          </Link>
        );
      })}
    </nav>
  );
}
