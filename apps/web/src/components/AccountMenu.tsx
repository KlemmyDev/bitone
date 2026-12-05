"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { call, type SessionInfo } from "@/lib/client";

export function AccountMenu({ vaultId }: { vaultId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [user, setUser] = useState<SessionInfo["user"]>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    call<SessionInfo>("/auth/session").then((s) => setUser(s.user)).catch(() => {});
  }, []);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onClick = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [open]);

  const signOut = async () => {
    await call("/auth/logout", { body: {} }).catch(() => {});
    router.replace("/login");
    router.refresh();
  };
  const initial = (user?.username[0] ?? "·").toUpperCase();
  const item = "flex w-full items-center gap-3 rounded-[10px] px-2.5 py-2 text-left text-[13px] hover:bg-[#18181d]";

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={user ? `Account: ${user.username}` : "Account"}
        className="h-9 w-9 rounded-[10px] bg-btc-soft font-brand text-sm text-btc"
      >
        {initial}
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-12 z-50 w-64 rounded-2xl border border-line-strong bg-[#121215] p-2 shadow-[0_24px_60px_rgba(0,0,0,.6)]">
          <div className="flex items-center gap-3 border-b border-line px-2.5 pb-3 pt-1.5">
            <span className="grid h-9 w-9 place-items-center rounded-[10px] bg-btc-soft font-brand text-sm text-btc">{initial}</span>
            <span className="min-w-0">
              <span className="block truncate text-[13px] font-semibold">{user?.username ?? "…"}</span>
              <span className="cap text-[9px] text-subtle">
                {user ? `${user.passkeys} passkey${user.passkeys === 1 ? "" : "s"}` : ""}
              </span>
            </span>
          </div>
          <div className="pt-1.5">
            <Link role="menuitem" href={`/vaults/${vaultId}/settings/security`} onClick={() => setOpen(false)} className={item}>
              <span aria-hidden className="w-4 text-center text-muted">⚿</span>Security &amp; passkeys
            </Link>
            <Link role="menuitem" href={`/vaults/${vaultId}/settings/system`} onClick={() => setOpen(false)} className={item}>
              <span aria-hidden className="w-4 text-center text-muted">↻</span>System &amp; updates
            </Link>
            <button role="menuitem" type="button" onClick={signOut} className={`${item} text-[#f5b56b]`}>
              <span aria-hidden className="w-4 text-center">⏻</span>Sign out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
