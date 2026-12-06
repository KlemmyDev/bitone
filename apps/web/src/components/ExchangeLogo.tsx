/**
 * Stylized marks for exchanges, after each brand's real logo and colours.
 * Internal tool only: simplified shapes, not the official artwork.
 */

type Mark = { bg: string; title: string; art: React.ReactNode };

const MARKS: Record<string, Mark> = {
  // Kraken: purple field, white kraken head with tentacles.
  kraken: {
    bg: "#7132F5",
    title: "Kraken",
    art: (
      <path
        fill="#fff"
        d="M32 14c-9.4 0-17 7.6-17 17v15.5a3 3 0 0 0 6 0V37a2.5 2.5 0 0 1 5 0v9.5a3 3 0 0 0 6 0V37a2.5 2.5 0 0 1 5 0v9.5a3 3 0 0 0 6 0V37a2.5 2.5 0 0 1 5 0v9.5a3 3 0 0 0 6 0V31c0-9.4-7.6-17-17-17Z"
        transform="translate(-6 0) scale(1.19 1)"
      />
    ),
  },
  // Independent Reserve: deep navy, bright blue "IR" monogram.
  ir: {
    bg: "#0B1F3F",
    title: "Independent Reserve",
    art: (
      <g fill="none" stroke="#2FA8FF" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20 18v28" />
        <path d="M31 46V18h9a8 8 0 0 1 0 16h-9l12 12" />
      </g>
    ),
  },
  // Coinbase: blue field, white "C" ring with square counter.
  coinbase: {
    bg: "#0052FF",
    title: "Coinbase",
    art: (
      <>
        <circle cx="32" cy="32" r="18" fill="#fff" />
        <rect x="26" y="26" width="12" height="12" rx="2" fill="#0052FF" />
      </>
    ),
  },
  // Swyftx: royal blue (#1333d4, their site's theme colour), a white swift in flight: a convex wing sweeping out
  // to a rounded head on the right, a long pointed wing slashing back to the lower left, a forked notch between.
  swyftx: {
    bg: "#1333D4",
    title: "Swyftx",
    art: <path fill="#fff" d="M13 15C27 8.5 43.5 12 48 23.5c2.6 6.8-.6 13.4-8.2 18.6L19.6 55.4c-1.3.9-2.8-.6-1.9-1.9L29.2 35c.6-.9.5-2.1-.3-2.9C24.6 28 19 22.4 13 15z" />,
  },
  // CoinSpot: blue field, white coin with a spot.
  coinspot: {
    bg: "#1E6FD9",
    title: "CoinSpot",
    art: (
      <>
        <circle cx="32" cy="32" r="16" fill="none" stroke="#fff" strokeWidth="5" />
        <circle cx="32" cy="32" r="5" fill="#fff" />
      </>
    ),
  },
  // Bitstamp: green field, white stamped circle mark.
  bitstamp: {
    bg: "#14A800",
    title: "Bitstamp",
    art: (
      <>
        <circle cx="32" cy="32" r="17" fill="none" stroke="#fff" strokeWidth="4" />
        <path d="M24 32h16M32 24v16" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
      </>
    ),
  },
};

export function ExchangeLogo({ id, size = 44, name }: { id: string; size?: number; name?: string }) {
  const m = MARKS[id];
  const radius = Math.round(size * 0.27);
  if (!m) {
    return (
      <span
        aria-hidden
        className="grid flex-none place-items-center bg-[#16161b] font-brand text-subtle"
        style={{ width: size, height: size, borderRadius: radius, fontSize: size * 0.4 }}
      >
        {(name ?? "?")[0]}
      </span>
    );
  }
  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      role="img"
      aria-label={`${m.title} logo`}
      className="flex-none"
      style={{ borderRadius: radius }}
    >
      <rect width="64" height="64" fill={m.bg} />
      {m.art}
    </svg>
  );
}

/** Map a display name like "Coinbase" to a logo id. */
export const exchangeId = (name: string) => name.toLowerCase().replace(/[^a-z]/g, "");
