"use client";

export default function VaultError({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div className="mx-auto mt-16 max-w-lg rounded-2xl border border-btc-line bg-panel p-7">
      <div className="cap text-btc">Something went wrong</div>
      <p className="mt-3 text-muted">{error.message}</p>
      <p className="mt-2 text-sm text-subtle">
        Start the API with <code className="tnum text-fg">cargo run -p bitone-api</code> from the repo root.
      </p>
      <button type="button" onClick={reset} className="cap mt-5 rounded-[10px] bg-fg px-3.5 py-[11px] font-semibold text-ink">
        Try again
      </button>
    </div>
  );
}
