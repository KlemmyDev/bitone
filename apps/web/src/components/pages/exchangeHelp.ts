/** How to make a view-only key on each exchange (from their API docs, December 2026). */
export type Provider = "coinbase" | "kraken" | "swyftx";

export const HOW_TO: Record<Provider, { name: string; steps: string[]; keyLabel: string; secretLabel?: string; secretMultiline?: boolean }> = {
  coinbase: {
    name: "Coinbase",
    steps: [
      "Sign in to the Coinbase Developer Platform (portal.cdp.coinbase.com) with your Coinbase account and open API keys.",
      "Create a secret API key. Under advanced settings, set the signature algorithm to ECDSA: Coinbase's trading API doesn't accept Ed25519 keys.",
      "Give it View permission only. Leave Trade and Transfer off.",
      "Copy the key name (organizations/…/apiKeys/…) and the whole private key, from -----BEGIN EC PRIVATE KEY----- to the END line.",
    ],
    keyLabel: "API key name",
    secretLabel: "Private key",
    secretMultiline: true,
  },
  kraken: {
    name: "Kraken",
    steps: [
      "On kraken.com, open Settings › API (or Connections & API) and choose Create API key.",
      "Tick only Funds permissions › Query. Leave Deposit, Withdraw and every Orders and trades permission unticked.",
      "Create it, then copy the API key and the private key (Kraken shows the private key once). Use this key only for BitOne.",
    ],
    keyLabel: "API key",
    secretLabel: "Private key",
  },
  swyftx: {
    name: "Swyftx",
    steps: [
      "In Swyftx, open Profile › API Keys and create a new key.",
      "Choose custom permissions and give it Account › Balance (read) only. Don't give it orders, withdrawals or address permissions.",
      "Copy the API key (Swyftx shows it once).",
    ],
    keyLabel: "API key",
  },
};
