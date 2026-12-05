import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";

// Types mirror crates/api/src/models.rs. All amounts are integer satoshis.

export type Role = "owner" | "co_signer" | "viewer";

export interface VaultSummary {
  id: string;
  name: string;
  role: Role;
  meta: string;
  total_sats: number | null;
  status: string;
  needs_attention: boolean;
  palette: "orange" | "teal" | "blue" | "violet" | "grey";
  self_custody_pct: number;
}

export interface Source {
  id: string;
  name: string;
  kind: "hardware" | "exchange";
  detail: string;
  balance_sats: number;
  over_limit: boolean;
  chip: string;
}

export interface ScoreFactor {
  name: string;
  glyph: string;
  earned: number;
  max: number;
  tip_title: string;
  tip_body: string;
  action: "sweep" | "seed_check" | null;
  action_label: string | null;
}

export interface Protection {
  glyph: string;
  name: string;
  rule: string;
  risk_when_off: string;
  state: string;
  enabled: boolean;
}

export interface Overview {
  vault: VaultSummary;
  total_sats: number;
  delta_30d_sats: number;
  as_of: string;
  spark_30d_sats: number[];
  sources: Source[];
  security: { score: number; trend_this_month: number; factors: ScoreFactor[] };
  next_sweep: {
    at_label: string;
    in_label: string;
    progress: number;
    threshold_sats: number;
    destination: string;
    pending_sats: number;
  } | null;
  protections: Protection[];
  activity: {
    day: string;
    kind: "sweep" | "receive" | "device" | "alert" | "reconcile";
    title: string;
    sub: string;
    amount_sats: number | null;
    when: string;
  }[];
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
  category: "transfer" | "policy" | "device" | "security";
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
  entries: AuditEntry[];
}

export interface Alert {
  id: string;
  severity: "critical" | "warning" | "action";
  when: string;
  title: string;
  body: string;
  primary: string;
  secondary: string;
}
export interface Alerts {
  open: Alert[];
  resolved: { title: string; when: string }[];
  channels: { id: string; label: string; hint: string; enabled: boolean }[];
}

export interface Device {
  id: string;
  name: string;
  form: "tall" | "stick";
  connection: string;
  live: boolean;
  balance_sats: number;
  facts: [string, string][];
  checks: [string, boolean][];
}

export interface ExchangeAccount {
  id: string;
  name: string;
  short: string;
  balance_sats: number;
  synced: string;
  whitelist: string;
  sweep_to: string;
}
export interface Exchanges {
  sweep_limit_sats: number;
  exchanges: ExchangeAccount[];
  supported: string[];
}

export interface AddressEntry {
  label: string;
  kind: string;
  address: string;
  verified_on: string;
  status: "trusted" | "pending";
  hours_left?: number;
  lock_progress?: number;
}

export interface History {
  end_date: string;
  self_sats: number[];
  exchange_sats: number[];
  dca_sats: number[];
  buy_sats: number[];
  received_sats: number[];
  sent_sats: number[];
  fee_sats: number[];
  sweep_sats: number[];
}

const vaultPath = (id: string, p: string) => `/api/vaults/${encodeURIComponent(id)}/${p}`;
export const getAudit = (id: string) => apiGet<AuditLog>(vaultPath(id, "audit"));
export const getAlerts = (id: string) => apiGet<Alerts>(vaultPath(id, "alerts"));
export const getDevices = (id: string) => apiGet<Device[]>(vaultPath(id, "devices"));
export const getExchanges = (id: string) => apiGet<Exchanges>(vaultPath(id, "exchanges"));
export const getAddresses = (id: string) => apiGet<AddressEntry[]>(vaultPath(id, "addresses"));
export const getHistory = (id: string) => apiGet<History>(vaultPath(id, "history"));

/** Await a fetch, turning an API 404 into the route's not-found page. */
export function orNotFound<T>(p: Promise<T>): Promise<T> {
  return p.catch((e) => {
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  });
}
