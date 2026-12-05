export function Stepper({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="flex items-center gap-3" aria-label="Progress">
      {steps.map((name, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <li key={name} className="flex flex-1 items-center gap-3 last:flex-none" aria-current={active ? "step" : undefined}>
            <span
              className={`tnum grid h-6 w-6 flex-none place-items-center rounded-full text-[11px] font-bold transition-all duration-300 ${
                done ? "bg-ok text-ink" : active ? "bg-btc text-ink" : "border border-[#2a2a31] text-[#5e5e68]"
              }`}
            >
              {done ? "✓" : i + 1}
            </span>
            <span className={`cap text-[10px] transition-colors ${active ? "text-fg" : "text-faint"}`}>{name}</span>
            {i < steps.length - 1 && (
              <span className="h-0.5 flex-1 bg-line">
                <span className="block h-0.5 bg-ok transition-[width] duration-500" style={{ width: done ? "100%" : "0%" }} />
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

export function SuccessCheck() {
  return (
    <svg width="96" height="96" viewBox="0 0 100 100" aria-hidden>
      <circle cx="50" cy="50" r="44" fill="none" stroke="#4ADE80" strokeWidth="5" pathLength={100} strokeDasharray="100" style={{ animation: "draw .7s cubic-bezier(.2,.8,.2,1) both" }} />
      <path d="M31 51l13 13 25-27" fill="none" stroke="#4ADE80" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" pathLength={100} strokeDasharray="100" style={{ animation: "draw .45s cubic-bezier(.2,.8,.2,1) .65s both" }} />
    </svg>
  );
}
