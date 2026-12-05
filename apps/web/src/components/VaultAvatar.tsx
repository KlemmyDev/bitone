import { PALETTES, type PaletteName } from "@/lib/palette";

/** 2×2 block avatar for a vault. */
export function VaultAvatar({ palette, size = 28 }: { palette: PaletteName; size?: number }) {
  const p = PALETTES[palette] ?? PALETTES.grey;
  const cell = Math.round(size * 0.29);
  return (
    <span
      aria-hidden
      className="grid flex-none content-center justify-center gap-0.5 rounded-lg transition-colors duration-300"
      style={{ width: size, height: size, background: p[0], gridTemplateColumns: `repeat(2,${cell}px)`, gridTemplateRows: `repeat(2,${cell}px)` }}
    >
      {p.slice(1).map((c, i) => (
        <span key={i} className="rounded-[2px]" style={{ background: c }} />
      ))}
    </span>
  );
}
