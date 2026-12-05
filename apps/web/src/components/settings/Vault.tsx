"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { VaultSummary } from "@/lib/api";
import { call } from "@/lib/client";
import { PALETTES, type PaletteName } from "@/lib/palette";
import { Field, FormError, fieldCls } from "../auth/AuthShell";
import { Card, CardTitle, Spinner, btnClass } from "../ui";
import { VaultAvatar } from "../VaultAvatar";

export function VaultSettings({ vault, others }: { vault: VaultSummary; others: string[] }) {
  const router = useRouter();
  const [name, setName] = useState(vault.name);
  const [palette, setPalette] = useState<PaletteName>(vault.palette);
  const [busy, setBusy] = useState<"save" | "delete" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const empty = vault.meta === "Empty";

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy("save");
    setError(null);
    try {
      await call(`/vaults/${vault.id}`, { method: "PUT", body: { name, palette } });
      setSaved(true);
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const remove = async () => {
    if (!window.confirm(`Delete "${vault.name}"? Its rules, address book and history in BitOne are deleted too. This can't be undone.`)) return;
    setBusy("delete");
    try {
      await call(`/vaults/${vault.id}`, { method: "DELETE" });
      router.replace(others.length ? `/vaults/${others[0]}` : "/welcome");
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-col gap-[18px]">
      <Card>
        <CardTitle>Name and colour</CardTitle>
        <form onSubmit={save} className="flex max-w-lg flex-col gap-4">
          <Field label="Name">
            <input value={name} onChange={(e) => { setName(e.target.value); setSaved(false); }} maxLength={60} required className={fieldCls} />
          </Field>
          <div className="flex flex-col gap-2">
            <span className="cap text-[10px] text-subtle">Colour</span>
            <div className="flex gap-2" role="radiogroup" aria-label="Vault colour">
              {(Object.keys(PALETTES) as PaletteName[]).map((p) => (
                <button key={p} type="button" role="radio" aria-checked={palette === p} aria-label={p} onClick={() => { setPalette(p); setSaved(false); }} className={`rounded-[10px] p-1 ${palette === p ? "shadow-[0_0_0_2px_#F7931A]" : ""}`}>
                  <VaultAvatar palette={p} size={32} />
                </button>
              ))}
            </div>
          </div>
          <FormError msg={error} />
          <div className="flex items-center gap-3">
            <button type="submit" disabled={!!busy} className={btnClass("primary")}>
              {busy === "save" && <Spinner />}
              Save
            </button>
            {saved && <span className="text-[13px] text-ok">✓ Saved</span>}
          </div>
        </form>
      </Card>
      <Card>
        <CardTitle>Delete vault</CardTitle>
        <p className="mb-4 text-[13px] leading-relaxed text-muted">
          {empty
            ? "Deletes this vault with its rules, address book and balance history in BitOne. Your wallets and exchange accounts themselves are never touched."
            : "Remove this vault's wallets and exchange accounts first. BitOne won't delete a vault that's still watching something."}
        </p>
        <button type="button" onClick={remove} disabled={!empty || !!busy} className={btnClass("secondary", empty ? "hover:border-danger hover:text-danger" : "opacity-50")}>
          {busy === "delete" && <Spinner />}
          Delete vault
        </button>
      </Card>
    </div>
  );
}
