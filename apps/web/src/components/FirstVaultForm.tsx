"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { call } from "@/lib/client";
import { PALETTES, type PaletteName } from "@/lib/palette";
import { Field, FormError, fieldCls } from "./auth/AuthShell";
import { Spinner, btnClass } from "./ui";
import { VaultAvatar } from "./VaultAvatar";

export function VaultForm({ onDone, submitLabel = "Create vault", autoFocus = true }: { onDone: (id: string) => void; submitLabel?: string; autoFocus?: boolean }) {
  const [name, setName] = useState("");
  const [palette, setPalette] = useState<PaletteName>("orange");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await call<{ id: string }>("/vaults", { body: { name, palette } });
      onDone(r.id);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Field label="Name">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Family savings" maxLength={60} required autoFocus={autoFocus} className={fieldCls} />
      </Field>
      <div className="flex flex-col gap-2">
        <span className="cap text-[10px] text-subtle">Colour</span>
        <div className="flex gap-2" role="radiogroup" aria-label="Vault colour">
          {(Object.keys(PALETTES) as PaletteName[]).map((p) => (
            <button
              key={p}
              type="button"
              role="radio"
              aria-checked={palette === p}
              aria-label={p}
              onClick={() => setPalette(p)}
              className={`rounded-[10px] p-1 transition-shadow ${palette === p ? "shadow-[0_0_0_2px_#F7931A]" : ""}`}
            >
              <VaultAvatar palette={p} size={32} />
            </button>
          ))}
        </div>
      </div>
      <FormError msg={error} />
      <button type="submit" disabled={busy} className={btnClass("btc", "w-full py-3.5")}>
        {busy && <Spinner />}
        {submitLabel}
      </button>
    </form>
  );
}

export function FirstVaultForm() {
  const router = useRouter();
  return (
    <VaultForm
      onDone={(id) => {
        router.replace(`/vaults/${id}`);
        router.refresh();
      }}
    />
  );
}
