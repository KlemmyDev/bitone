//! API response types. All bitcoin amounts are integer satoshis.

use serde::Serialize;

#[derive(Serialize, Clone, Copy)]
#[serde(rename_all = "snake_case")]
pub enum Role {
    Owner,
    CoSigner,
    Viewer,
}

#[derive(Serialize)]
pub struct VaultSummary {
    pub id: &'static str,
    pub name: &'static str,
    pub role: Role,
    pub meta: &'static str,
    /// None when the viewer can't see balances (e.g. a time-locked inheritance vault).
    pub total_sats: Option<u64>,
    pub status: &'static str,
    pub needs_attention: bool,
    /// Avatar palette name: orange | teal | blue | violet | grey.
    pub palette: &'static str,
    /// Share of the vault held in self-custody, 0–100.
    pub self_custody_pct: f32,
}

#[derive(Serialize, Clone, Copy)]
#[serde(rename_all = "snake_case")]
pub enum SourceKind {
    Hardware,
    Exchange,
}

#[derive(Serialize)]
pub struct Source {
    pub id: &'static str,
    pub name: &'static str,
    pub kind: SourceKind,
    pub detail: &'static str,
    pub balance_sats: u64,
    /// Exchanges only: balance over the auto-sweep threshold.
    pub over_limit: bool,
    /// Short status line, e.g. "Verified 2d" or "Sweep tonight".
    pub chip: &'static str,
}

#[derive(Serialize, Clone, Copy)]
#[serde(rename_all = "snake_case")]
pub enum FactorAction {
    Sweep,
    SeedCheck,
}

#[derive(Serialize)]
pub struct ScoreFactor {
    pub name: &'static str,
    pub glyph: &'static str,
    pub earned: u8,
    pub max: u8,
    pub tip_title: &'static str,
    pub tip_body: &'static str,
    pub action: Option<FactorAction>,
    pub action_label: Option<&'static str>,
}

#[derive(Serialize)]
pub struct SecurityScore {
    pub score: u8,
    pub trend_this_month: i8,
    pub factors: Vec<ScoreFactor>,
}

#[derive(Serialize)]
pub struct NextSweep {
    pub at_label: &'static str,
    pub in_label: &'static str,
    /// 0–1, how far through the wait until the next sweep.
    pub progress: f32,
    pub threshold_sats: u64,
    pub destination: &'static str,
    pub pending_sats: u64,
}

#[derive(Serialize)]
pub struct Protection {
    pub glyph: &'static str,
    pub name: &'static str,
    /// What the rule does while on.
    pub rule: &'static str,
    /// The risk shown while it's off.
    pub risk_when_off: &'static str,
    /// Latest event, e.g. "Fired 09:14".
    pub state: &'static str,
    pub enabled: bool,
}

#[derive(Serialize, Clone, Copy)]
#[serde(rename_all = "snake_case")]
#[allow(dead_code)] // Receive is used once real wallet sync lands.
pub enum ActivityKind {
    Sweep,
    Receive,
    Device,
    Alert,
    Reconcile,
}

#[derive(Serialize)]
pub struct ActivityItem {
    pub day: &'static str,
    pub kind: ActivityKind,
    pub title: &'static str,
    pub sub: &'static str,
    pub amount_sats: Option<i64>,
    pub when: &'static str,
}

#[derive(Serialize)]
pub struct Overview {
    pub vault: VaultSummary,
    pub total_sats: u64,
    pub delta_30d_sats: i64,
    /// Date the figures are as of (YYYY-MM-DD).
    pub as_of: &'static str,
    /// Daily totals for the last 30 days, oldest first; last = total_sats.
    pub spark_30d_sats: Vec<u64>,
    pub sources: Vec<Source>,
    pub security: SecurityScore,
    pub next_sweep: Option<NextSweep>,
    pub protections: Vec<Protection>,
    pub activity: Vec<ActivityItem>,
}
