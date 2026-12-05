//! API response types. All bitcoin amounts are integer satoshis.

use serde::Serialize;

#[derive(Serialize, Clone)]
pub struct VaultSummary {
    pub id: String,
    pub name: String,
    /// Avatar palette name: orange | teal | blue | violet | grey.
    pub palette: String,
    pub meta: String,
    pub total_sats: u64,
    /// Share held in self-custody, 0–100 (100 when the vault is empty).
    pub self_custody_pct: f32,
    pub status: String,
    pub needs_attention: bool,
}

#[derive(Serialize, Clone, Copy, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum SourceKind {
    Hardware,
    Exchange,
}

#[derive(Serialize)]
pub struct Source {
    pub id: String,
    /// trezor | ledger | coinbase | kraken | swyftx — picks the icon or logo.
    pub provider: String,
    pub name: String,
    pub kind: SourceKind,
    pub detail: String,
    pub balance_sats: u64,
    pub over_limit: bool,
    pub chip: String,
    pub chip_ok: bool,
}

#[derive(Serialize, Clone, Copy)]
#[serde(rename_all = "snake_case")]
pub enum FactorAction {
    Sweep,
    SeedCheck,
    ConnectWallet,
    AddPasskey,
    AddPolicy,
}

#[derive(Serialize)]
pub struct ScoreFactor {
    pub name: &'static str,
    pub glyph: &'static str,
    pub earned: u8,
    pub max: u8,
    pub tip_title: String,
    pub tip_body: String,
    pub action: Option<FactorAction>,
    pub action_label: Option<&'static str>,
}

#[derive(Serialize)]
pub struct SecurityScore {
    pub score: u8,
    /// Change since the score was first recorded 30+ days ago; None until there's a month of history.
    pub trend_this_month: Option<i8>,
    pub factors: Vec<ScoreFactor>,
}

#[derive(Serialize)]
pub struct NextSweep {
    pub at_label: String,
    pub in_label: String,
    pub progress: f32,
    pub threshold_sats: u64,
    pub destination: String,
    pub pending_sats: u64,
}

#[derive(Serialize)]
pub struct Protection {
    pub id: i64,
    pub glyph: &'static str,
    pub name: String,
    pub rule: String,
    pub risk_when_off: String,
    pub state: String,
    pub enabled: bool,
}

#[derive(Serialize)]
pub struct ActivityItem {
    pub day: String,
    /// security | transfer | device | policy | system
    pub category: String,
    pub status: String,
    pub title: String,
    pub sub: String,
    pub amount_sats: Option<i64>,
    pub when: String,
}

#[derive(Serialize)]
pub struct Overview {
    pub vault: VaultSummary,
    pub total_sats: u64,
    pub delta_30d_sats: Option<i64>,
    pub as_of: String,
    /// Daily totals, oldest first, up to 30 days; empty until wallets have synced.
    pub spark_30d_sats: Vec<u64>,
    pub sources: Vec<Source>,
    pub security: SecurityScore,
    pub next_sweep: Option<NextSweep>,
    pub protections: Vec<Protection>,
    pub activity: Vec<ActivityItem>,
}
