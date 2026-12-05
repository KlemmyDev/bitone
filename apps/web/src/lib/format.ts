const SATS_PER_BTC = BigInt(100_000_000);

/** Exact sats → BTC string, no float rounding. */
export function btc(sats: number, decimals = 8): string {
  const neg = sats < 0;
  const abs = BigInt(Math.abs(Math.trunc(sats)));
  const whole = abs / SATS_PER_BTC;
  const frac = (abs % SATS_PER_BTC).toString().padStart(8, "0").slice(0, decimals);
  return `${neg ? "−" : ""}${whole}${decimals > 0 ? "." + frac : ""}`;
}

export function signedBtc(sats: number, decimals = 4): string {
  return sats > 0 ? `+${btc(sats, decimals)}` : btc(sats, decimals);
}

export function pct(part: number, total: number, digits = 1): string {
  return total === 0 ? "0" : ((part / total) * 100).toFixed(digits);
}
