export interface Section {
  slug: string;
  label: string;
  desc: string;
  group: "Activity" | "Custody" | "Policies";
  glyph: string;
  badge?: string;
}

export const SECTIONS: Section[] = [
  { slug: "history", label: "History", desc: "Balance over time, in and out", group: "Activity", glyph: "↗" },
  { slug: "audit", label: "Audit log", desc: "Every action, hash-chained", group: "Activity", glyph: "≡" },
  { slug: "alerts", label: "Alerts", desc: "Things that need you", group: "Activity", glyph: "!", badge: "1" },
  { slug: "wallets", label: "Hardware wallets", desc: "Trezor, Ledger and more", group: "Custody", glyph: "▣" },
  { slug: "exchanges", label: "Exchanges", desc: "Read-only keys and sweeps", group: "Custody", glyph: "⇄" },
  { slug: "addresses", label: "Address book", desc: "Trusted withdrawal addresses", group: "Custody", glyph: "⌂" },
  { slug: "policies", label: "Policies", desc: "Rules that protect the vault", group: "Policies", glyph: "⚿" },
];

export const findSection = (slug: string) => SECTIONS.find((s) => s.slug === slug);

/** Flow pages that light up a parent section in the nav. */
export const PARENT: Record<string, string> = { connect: "wallets", sweep: "exchanges" };
