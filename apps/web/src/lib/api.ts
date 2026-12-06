import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";

// Types mirror crates/api/src/models.rs. All amounts are integer satoshis.

export interface VaultSummary {
  id: string;
  name: string;
  palette: "orange" | "teal" | "blue" | "violet" | "grey";
  meta: string;
  total_sats: number;
  self_custody_pct: number;
  status: string;
  needs_attention: boolean;
}

export interface Source {
  id: string;
  provider: string;
  name: string;
  kind: "hardware" | "exchange";
  detail: string;
  balance_sats: number;
  over_limit: boolean;
  chip: string;
  chip_ok: boolean;
}

export type FactorAction = "sweep" | "seed_check" | "connect_wallet" | "add_passkey" | "add_policy";

export interface ScoreFactor {
  name: string;
  glyph: string;
  earned: number;
  max: number;
  tip_title: string;
  tip_body: string;
  action: FactorAction | null;
  action_label: string | null;
}

export interface Protection {
  id: number;
  glyph: string;
  name: string;
  rule: string;
  risk_when_off: string;
  state: string;
  enabled: boolean;
}

export type Category = "security" | "transfer" | "device" | "policy" | "system";

export interface Overview {
  vault: VaultSummary;
  total_sats: number;
  delta_30d_sats: number | null;
  as_of: string;
  spark_30d_sats: number[];
  sources: Source[];
  security: { score: number; trend_this_month: number | null; factors: ScoreFactor[] };
  next_sweep: {
    at_label: string;
    in_label: string;
    progress: number;
    threshold_sats: number;
    destination: string;
    pending_sats: number;
  } | null;
  protections: Protection[];
  activity: { day: string; category: Category; status: string; title: string; sub: string; amount_sats: number | null; when: string }[];
}

const API_URL = process.env.BITONE_API_URL ?? "http://127.0.0.1:8080";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Server-side fetch from the API, as the signed-in user (their session cookie is passed on). */
export async function apiGet<T>(path: string): Promise<T> {
  const jar = await cookies();
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { cache: "no-store", headers: { cookie: jar.toString() } });
  } catch {
    throw new ApiError(503, `Can't reach the BitOne API at ${API_URL}. Is it running?`);
  }
  if (res.status === 401) redirect("/login");
  if (!res.ok) throw new ApiError(res.status, `API ${path} returned ${res.status}`);
  return res.json() as Promise<T>;
}

export const getVaults = () => apiGet<VaultSummary[]>("/api/vaults");
export const getOverview = (id: string) =>
  apiGet<Overview>(`/api/vaults/${encodeURIComponent(id)}/overview`);

// ---- Page data

export interface AuditEntry {
  time: string;
  category: Category;
  event: string;
  actor: string;
  source: string;
  detail: string;
  status: "ok" | "info" | "alert";
  hash: string;
  prev_hash: string;
}
export interface AuditLog {
  verified: boolean;
  total_entries: number;
  broken_at: number | null;
  entries: AuditEntry[];
}

export interface Alert {
  id: string;
  severity: "critical" | "warning" | "action";
  title: string;
  body: string;
  action: { label: string; page: string } | null;
}
export interface Alerts {
  open: Alert[];
  snoozed: number;
}

export interface Device {
  id: number;
  name: string;
  device: "trezor" | "ledger" | string;
  balance_sats: number;
  pending_sats: number;
  synced: string | null;
  sync_error: string | null;
  source: string | null;
  facts: [string, string][];
  seed_ok: boolean;
}

export interface ExchangeAccount {
  id: number;
  provider: "coinbase" | "kraken" | "swyftx" | string;
  name: string;
  balance_sats: number;
  held_sats: number;
  synced: string | null;
  can_trade: boolean | null;
  can_withdraw: boolean | null;
  sync_error: string | null;
  key_hint: string | null;
}
export interface Exchanges {
  sweep_limit_sats: number | null;
  exchanges: ExchangeAccount[];
  supported: { id: string; name: string; available: boolean }[];
}

export interface AddressEntry {
  id: number;
  label: string;
  address: string;
  kind: string;
  verified_on: string | null;
  status: "trusted" | "pending";
  hours_left: number | null;
  lock_progress: number | null;
}

export interface Policy {
  id: number;
  kind: "auto_sweep" | "daily_limit" | "exposure_cap" | "large_move";
  name: string;
  value: number;
  rule: string;
  notify: boolean;
  require_device: boolean;
  enabled: boolean;
}

export interface WalletTx {
  txid: string;
  confirmed: boolean;
  time: number;
  day: string;
  net_sats: number;
  fee_sats: number | null;
  wallet: string;
}

export interface History {
  days: { day: string; self_sats: number; exchange_sats: number }[];
  transactions: WalletTx[];
}

export interface ReceiveAddress {
  address: string;
  index: number;
  path: string;
  script: "p2wpkh" | "p2tr" | "p2sh-p2wpkh" | "p2pkh";
  device: "trezor" | "ledger";
  key: string;
}

const vaultPath = (id: string, p: string) => `/api/vaults/${encodeURIComponent(id)}/${p}`;
export const getAudit = (id: string) => apiGet<AuditLog>(vaultPath(id, "audit"));
export const getAlerts = (id: string) => apiGet<Alerts>(vaultPath(id, "alerts"));
export const getDevices = (id: string) => apiGet<Device[]>(vaultPath(id, "devices"));
export const getExchanges = (id: string) => apiGet<Exchanges>(vaultPath(id, "exchanges"));
export const getAddresses = (id: string) => apiGet<AddressEntry[]>(vaultPath(id, "addresses"));
export const getHistory = (id: string) => apiGet<History>(vaultPath(id, "history"));
export const getPolicies = (id: string) => apiGet<Policy[]>(vaultPath(id, "policies"));

/** Await a fetch, turning an API 404 into the route's not-found page. */
export function orNotFound<T>(p: Promise<T>): Promise<T> {
  return p.catch((e) => {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  });
}
