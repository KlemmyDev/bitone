/**
 * BitOne Block Stack mark, from the "Refining the mark" brand board.
 * Four blocks form a 1: block 22u, gap 5u, radius 6u, flag offset 13.5u, on a 100u grid.
 */

const BLOCKS = [
  { x: 25.5, y: 25.5, fill: "#8A4A09" }, // flag · depth
  { x: 52.5, y: 12, fill: "#F7931A" }, // block 1 · signal
  { x: 52.5, y: 39, fill: "#DB7A0F" }, // block 2
  { x: 52.5, y: 66, fill: "#B5620C" }, // block 3
];

export type MarkVariant = "full" | "mono" | "signal" | "outline";

/**
 * - full: the four orange steps (default)
 * - mono: one colour, for placing on the orange "signal" background (pass color)
 * - signal: single orange; use at 16 px so the blocks don't blur together
 * - outline: watermark
 */
export function BrandMark({
  size = 30,
  variant = "full",
  color = "#08080A",
  title,
  animate = false,
  className,
}: {
  size?: number;
  variant?: MarkVariant;
  color?: string;
  title?: string;
  animate?: boolean;
  className?: string;
}) {
  // Small sizes always go single-colour, per the brand board.
  const v = size <= 16 && variant === "full" ? "signal" : variant;
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      className={`flex-none overflow-visible ${className ?? ""}`}
    >
      {BLOCKS.map((b, i) =>
        v === "outline" ? (
          <rect key={i} x={b.x + 1.25} y={b.y + 1.25} width="19.5" height="19.5" rx="5" fill="none" stroke="#F7931A" strokeWidth="2.5" />
        ) : (
          <rect
            key={i}
            x={b.x}
            y={b.y}
            width="22"
            height="22"
            rx="6"
            fill={v === "full" ? b.fill : v === "signal" ? "#F7931A" : color}
            style={
              animate
                ? { transformBox: "fill-box", animation: `markdrop .6s cubic-bezier(.2,.8,.2,1.15) ${[0.36, 0, 0.12, 0.24][i]}s both` }
                : undefined
            }
          />
        ),
      )}
    </svg>
  );
}

/** "bitone" wordmark in Sora, "one" in signal orange. */
export function Wordmark({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <span className={`font-brand leading-none tracking-[-0.045em] text-fg ${className ?? ""}`} style={{ fontSize: size }}>
      bit<span className="text-btc">one</span>
    </span>
  );
}

/**
 * Primary lockup: mark + wordmark. Proportions follow the brand board
 * (30 px mark with 24 px type for small; the mark tucks in by ~10% of its size).
 */
export function Logo({ size = 24, animate = false, className }: { size?: number; animate?: boolean; className?: string }) {
  const mark = Math.round(size * 1.25);
  return (
    <span className={`inline-flex items-center ${className ?? ""}`} aria-label="BitOne" role="img">
      <BrandMark size={mark} animate={animate} />
      <span style={{ marginLeft: size >= 48 ? -size * 0.23 : 2, animation: animate ? "markfade .6s ease-out .6s both" : undefined }}>
        <Wordmark size={size} />
      </span>
    </span>
  );
}
