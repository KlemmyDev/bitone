//! Vaults and everything in them, from the database: no sample data. What isn't connected yet is simply absent, and
//! the overview, security score and alerts are worked out from what's actually there.

use std::str::FromStr;

use axum::{
    Json, Router,
    extract::{Path, State},
    routing::{get, post, put},
};
use rusqlite::{Connection, OptionalExtension, params};
use serde::Deserialize;
use serde_json::{Value, json};

use crate::{
    AppState,
    audit::{self, Entry},
    auth::User,
    clock,
    db::now,
    error::{ApiError, ApiResult},
    models::*,
};

const DAY: i64 = 86_400;
const TIMELOCK_SECS: i64 = 48 * 3600;
const SEED_CHECK_DAYS: i64 = 90;
const SYNC_STALE_SECS: i64 = 2 * DAY;
pub const PALETTES: [&str; 5] = ["orange", "teal", "blue", "violet", "grey"];

// ---- rows

pub struct VaultRow {
    pub id: i64,
    pub slug: String,
    pub name: String,
    pub palette: String,
}

struct WalletRow {
    id: i64,
    name: String,
    device: String,
    fingerprint: String,
    script: String,
    account: i64,
    balance_sats: i64,
    last_synced_at: Option<i64>,
    seed_checked_at: Option<i64>,
    created_at: i64,
    pending_sats: i64,
    last_sync_error: Option<String>,
    sync_source: Option<String>,
}

struct ExchangeRow {
    id: i64,
    provider: String,
    name: String,
    balance_sats: i64,
    can_trade: Option<bool>,
    can_withdraw: Option<bool>,
    last_synced_at: Option<i64>,
    last_sync_error: Option<String>,
    key_hint: Option<String>,
    pending_sats: i64,
}

struct PolicyRow {
    id: i64,
    kind: String,
    value: f64,
    notify: bool,
    require_device: bool,
    enabled: bool,
    updated_at: i64,
}

fn vault_by_slug(c: &Connection, slug: &str) -> ApiResult<VaultRow> {
    c.query_row("SELECT id, slug, name, palette FROM vaults WHERE slug = ?1", [slug], |r| {
        Ok(VaultRow { id: r.get(0)?, slug: r.get(1)?, name: r.get(2)?, palette: r.get(3)? })
    })
    .optional()?
    .ok_or_else(ApiError::not_found)
}

fn wallets(c: &Connection, vault: i64) -> rusqlite::Result<Vec<WalletRow>> {
    let mut st = c.prepare(
        "SELECT id, name, device, fingerprint, script, account, balance_sats, last_synced_at, seed_checked_at, created_at,
                pending_sats, last_sync_error, sync_source
         FROM wallets WHERE vault_id = ?1 ORDER BY created_at",
    )?;
    st.query_map([vault], |r| {
        Ok(WalletRow {
            id: r.get(0)?,
            name: r.get(1)?,
            device: r.get(2)?,
            fingerprint: r.get(3)?,
            script: r.get(4)?,
            account: r.get(5)?,
            balance_sats: r.get(6)?,
            last_synced_at: r.get(7)?,
            seed_checked_at: r.get(8)?,
            created_at: r.get(9)?,
            pending_sats: r.get(10)?,
            last_sync_error: r.get(11)?,
            sync_source: r.get(12)?,
        })
    })?
    .collect()
}

fn exchanges(c: &Connection, vault: i64) -> rusqlite::Result<Vec<ExchangeRow>> {
    let mut st = c.prepare(
        "SELECT id, provider, name, balance_sats, can_trade, can_withdraw, last_synced_at, last_sync_error, key_hint, pending_sats FROM exchange_accounts WHERE vault_id = ?1 ORDER BY created_at",
    )?;
    st.query_map([vault], |r| {
        Ok(ExchangeRow {
            id: r.get(0)?,
            provider: r.get(1)?,
            name: r.get(2)?,
            balance_sats: r.get(3)?,
            can_trade: r.get(4)?,
            can_withdraw: r.get(5)?,
            last_synced_at: r.get(6)?,
            last_sync_error: r.get(7)?,
            key_hint: r.get(8)?,
            pending_sats: r.get(9)?,
        })
    })?
    .collect()
}

fn policies(c: &Connection, vault: i64) -> rusqlite::Result<Vec<PolicyRow>> {
    let mut st = c.prepare("SELECT id, kind, value, notify, require_device, enabled, updated_at FROM policies WHERE vault_id = ?1 ORDER BY created_at")?;
    st.query_map([vault], |r| {
        Ok(PolicyRow { id: r.get(0)?, kind: r.get(1)?, value: r.get(2)?, notify: r.get(3)?, require_device: r.get(4)?, enabled: r.get(5)?, updated_at: r.get(6)? })
    })?
    .collect()
}

fn slugify(name: &str) -> String {
    let mut s = String::new();
    for ch in name.to_lowercase().chars() {
        if ch.is_ascii_alphanumeric() {
            s.push(ch);
        } else if !s.ends_with('-') && !s.is_empty() {
            s.push('-');
        }
    }
    let s = s.trim_end_matches('-').chars().take(40).collect::<String>();
    if s.is_empty() { "vault".into() } else { s }
}

fn device_label(device: &str) -> &'static str {
    match device {
        "trezor" => "Trezor",
        "ledger" => "Ledger",
        _ => "Hardware wallet",
    }
}

fn script_label(script: &str) -> &'static str {
    match script {
        "p2wpkh" => "Native SegWit",
        "p2tr" => "Taproot",
        "p2sh-p2wpkh" => "Nested SegWit",
        "p2pkh" => "Legacy",
        _ => "Bitcoin",
    }
}

fn exchange_label(provider: &str) -> &'static str {
    match provider {
        "coinbase" => "Coinbase",
        "kraken" => "Kraken",
        "swyftx" => "Swyftx",
        _ => "Exchange",
    }
}

fn btc(sats: i64) -> String {
    format!("{}.{:08}", sats / 100_000_000, (sats % 100_000_000).abs())
}

// ---- policies: what each kind means

struct PolicyKind {
    kind: &'static str,
    glyph: &'static str,
    name: &'static str,
    unit: &'static str,
    min: f64,
    max: f64,
}

const POLICY_KINDS: [PolicyKind; 4] = [
    PolicyKind { kind: "auto_sweep", glyph: "⇣", name: "Auto-sweep", unit: "btc", min: 0.001, max: 10.0 },
    PolicyKind { kind: "daily_limit", glyph: "◷", name: "Daily limit", unit: "btc", min: 0.001, max: 100.0 },
    PolicyKind { kind: "exposure_cap", glyph: "%", name: "Exposure cap", unit: "pct", min: 1.0, max: 100.0 },
    PolicyKind { kind: "large_move", glyph: "!", name: "Large move alert", unit: "btc", min: 0.001, max: 100.0 },
];

fn policy_kind(kind: &str) -> Option<&'static PolicyKind> {
    POLICY_KINDS.iter().find(|k| k.kind == kind)
}

fn policy_value_label(k: &PolicyKind, v: f64) -> String {
    if k.unit == "pct" { format!("{v:.0}%") } else { format!("{v} ₿") }
}

fn policy_rule(k: &PolicyKind, v: f64) -> String {
    let val = policy_value_label(k, v);
    match k.kind {
        "auto_sweep" => format!("Alert when an exchange holds over {val}"),
        "daily_limit" => format!("Flag more than {val} leaving in 24 hours"),
        "exposure_cap" => format!("Alert when over {val} sits on exchanges"),
        "large_move" => format!("Alert on any single move over {val}"),
        _ => val,
    }
}

fn policy_risk(kind: &str) -> &'static str {
    match kind {
        "auto_sweep" => "Coins can pile up on exchanges unnoticed",
        "daily_limit" => "Large outflows go unflagged",
        "exposure_cap" => "No warning when too much sits on exchanges",
        "large_move" => "Big transfers go unflagged",
        _ => "Off",
    }
}

// ---- figures

struct Totals {
    self_sats: i64,
    exchange_sats: i64,
}

impl Totals {
    fn total(&self) -> i64 {
        self.self_sats + self.exchange_sats
    }
    fn self_pct(&self) -> f32 {
        if self.total() == 0 { 100.0 } else { self.self_sats as f32 / self.total() as f32 * 100.0 }
    }
}

fn totals(w: &[WalletRow], x: &[ExchangeRow]) -> Totals {
    Totals { self_sats: w.iter().map(|w| w.balance_sats).sum(), exchange_sats: x.iter().map(|x| x.balance_sats).sum() }
}

/// What the score and alerts need to know about the account itself.
pub struct AccountFacts {
    pub passkeys: i64,
    pub passkeys_possible: bool,
    pub update_available: Option<String>,
}

fn factors(w: &[WalletRow], x: &[ExchangeRow], p: &[PolicyRow], t: &Totals, acct: &AccountFacts, n: i64) -> Vec<ScoreFactor> {
    let mut out = Vec::new();
    let has_wallets = !w.is_empty();

    // Exchange exposure (20): share on exchanges against the cap (10% unless a policy says otherwise).
    let cap = p.iter().find(|p| p.kind == "exposure_cap" && p.enabled).map(|p| p.value).unwrap_or(10.0);
    let on_ex = 100.0 - t.self_pct() as f64;
    let (earned, body) = if !has_wallets {
        (0, "Connect a hardware wallet so BitOne can see where your bitcoin is kept.".to_string())
    } else if x.is_empty() || on_ex <= cap {
        (20, format!("{on_ex:.1}% is on exchanges, within your {cap:.0}% limit."))
    } else if on_ex <= cap * 2.0 {
        (10, format!("{on_ex:.1}% is on exchanges, over your {cap:.0}% limit. Sweeping would bring it down."))
    } else {
        (0, format!("{on_ex:.1}% is on exchanges, well over your {cap:.0}% limit."))
    };
    out.push(ScoreFactor {
        name: "Exchange exposure",
        glyph: "%",
        earned,
        max: 20,
        tip_title: "Exchange exposure".into(),
        tip_body: body,
        action: if !has_wallets { Some(FactorAction::ConnectWallet) } else if earned < 20 { Some(FactorAction::Sweep) } else { None },
        action_label: if !has_wallets { Some("Connect wallet") } else if earned < 20 { Some("Sweep now") } else { None },
    });

    // Device health (20): at least one hardware wallet, all synced recently.
    let stale = w.iter().filter(|w| w.last_synced_at.is_none_or(|s| n - s > SYNC_STALE_SECS)).count();
    let (earned, body) = if !has_wallets {
        (0, "No hardware wallet connected yet.".to_string())
    } else if stale == 0 {
        (20, format!("{} hardware wallet{} connected and synced.", w.len(), if w.len() == 1 { "" } else { "s" }))
    } else {
        (10, format!("{stale} wallet{} haven't synced in the last two days.", if stale == 1 { "" } else { "s" }))
    };
    out.push(ScoreFactor {
        name: "Device health",
        glyph: "✓",
        earned,
        max: 20,
        tip_title: "Device health".into(),
        tip_body: body,
        action: (!has_wallets).then_some(FactorAction::ConnectWallet),
        action_label: (!has_wallets).then_some("Connect wallet"),
    });

    // Seed backup (16): each wallet's backup checked in the last 90 days (your own attestation).
    let overdue: Vec<&WalletRow> = w.iter().filter(|w| w.seed_checked_at.is_none_or(|s| n - s > SEED_CHECK_DAYS * DAY)).collect();
    let (earned, title, body) = if !has_wallets {
        (0, "Seed backup".to_string(), "Once a wallet is connected, check its backup every 90 days.".to_string())
    } else if overdue.is_empty() {
        (16, "Seed backups checked".to_string(), "Every wallet's backup was checked in the last 90 days.".to_string())
    } else {
        let earned = (16 * (w.len() - overdue.len()) / w.len()) as u8;
        let names = overdue.iter().map(|w| w.name.as_str()).collect::<Vec<_>>().join(", ");
        (earned, "Seed backup check due".to_string(), format!("Check the backup for {names}. It takes a few minutes and your seed never leaves the device."))
    };
    out.push(ScoreFactor {
        name: "Seed backup",
        glyph: "◷",
        earned,
        max: 16,
        tip_title: title,
        tip_body: body,
        action: (has_wallets && !overdue.is_empty()).then_some(FactorAction::SeedCheck),
        action_label: (has_wallets && !overdue.is_empty()).then_some("I've checked it"),
    });

    // API permissions (16): every exchange key read-only (as the exchange reports it). None connected: nothing at risk.
    let risky = x.iter().filter(|x| x.can_trade == Some(true) || x.can_withdraw == Some(true)).count();
    let unknown = x.iter().filter(|x| x.can_trade.is_none() || x.can_withdraw.is_none()).count();
    let (earned, body) = if x.is_empty() {
        (16, "No exchange keys are connected, so none can trade or withdraw.".to_string())
    } else if risky > 0 {
        (0, format!("{risky} exchange key{} can trade or withdraw. Replace with a read-only key.", if risky == 1 { "" } else { "s" }))
    } else if unknown > 0 {
        (8, "Some exchange keys haven't been checked yet.".to_string())
    } else {
        (16, "Every exchange key is read-only.".to_string())
    };
    out.push(ScoreFactor { name: "API permissions", glyph: "⚿", earned, max: 16, tip_title: "API permissions".into(), tip_body: body, action: None, action_label: None });

    // Address controls (14): sweep and exposure rules on.
    let on = |k: &str| p.iter().any(|p| p.kind == k && p.enabled);
    let earned = (if on("auto_sweep") { 7 } else { 0 }) + (if on("exposure_cap") { 7 } else { 0 });
    out.push(ScoreFactor {
        name: "Address controls",
        glyph: "⌂",
        earned,
        max: 14,
        tip_title: "Address controls".into(),
        tip_body: match earned {
            14 => "Auto-sweep and exposure rules are on.".into(),
            0 => "Turn on an auto-sweep and an exposure cap so BitOne warns you when coins pile up on exchanges.".into(),
            _ => "Add the other rule (auto-sweep or exposure cap) for full points.".into(),
        },
        action: (earned < 14).then_some(FactorAction::AddPolicy),
        action_label: (earned < 14).then_some("Add a rule"),
    });

    // Account security (14): a passkey (8) and BitOne served over https (6).
    let earned = (if acct.passkeys > 0 { 8 } else { 0 }) + (if acct.passkeys_possible { 6 } else { 0 });
    out.push(ScoreFactor {
        name: "Account security",
        glyph: "◉",
        earned,
        max: 14,
        tip_title: "Account security".into(),
        tip_body: match (acct.passkeys > 0, acct.passkeys_possible) {
            (true, true) => "Signed in with passkeys over https.".into(),
            (false, true) => "Add a passkey so you don't rely on the password.".into(),
            (_, false) => "BitOne isn't at an https address, so passkeys are off. Put it behind a reverse proxy with a certificate.".into(),
        },
        action: (acct.passkeys == 0 && acct.passkeys_possible).then_some(FactorAction::AddPasskey),
        action_label: (acct.passkeys == 0 && acct.passkeys_possible).then_some("Add passkey"),
    });
    out
}

/// Record today's balances for the sparkline and history (one row per day, the latest wins).
fn snapshot(c: &Connection, vault: i64, t: &Totals) -> rusqlite::Result<()> {
    c.execute(
        "INSERT INTO balance_snapshots (vault_id, day, self_sats, exchange_sats) VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT(vault_id, day) DO UPDATE SET self_sats = excluded.self_sats, exchange_sats = excluded.exchange_sats",
        params![vault, clock::day(now()), t.self_sats, t.exchange_sats],
    )
    .map(|_| ())
}

fn summary(c: &Connection, v: &VaultRow, acct: &AccountFacts) -> rusqlite::Result<VaultSummary> {
    let (w, x, p) = (wallets(c, v.id)?, exchanges(c, v.id)?, policies(c, v.id)?);
    let t = totals(&w, &x);
    let score: u32 = factors(&w, &x, &p, &t, acct, now()).iter().map(|f| f.earned as u32).sum();
    let sources = w.len() + x.len();
    Ok(VaultSummary {
        id: v.slug.clone(),
        name: v.name.clone(),
        palette: v.palette.clone(),
        meta: match sources {
            0 => "Empty".into(),
            1 => "1 source".into(),
            n => format!("{n} sources"),
        },
        total_sats: t.total().max(0) as u64,
        self_custody_pct: t.self_pct(),
        status: format!("Score {score}"),
        needs_attention: score < 60,
    })
}

// ---- alerts: worked out from the current state, so they clear themselves when fixed

struct AlertDef {
    key: String,
    severity: &'static str,
    title: String,
    body: String,
    action: Option<(&'static str, &'static str)>,
}

fn alerts_for(c: &Connection, v: &VaultRow, acct: &AccountFacts) -> rusqlite::Result<Vec<AlertDef>> {
    let (w, x, p) = (wallets(c, v.id)?, exchanges(c, v.id)?, policies(c, v.id)?);
    let t = totals(&w, &x);
    let n = now();
    let mut out = Vec::new();
    if w.is_empty() {
        out.push(AlertDef {
            key: "no-wallet".into(),
            severity: "action",
            title: "Connect your first hardware wallet".into(),
            body: "BitOne watches your Trezor or Ledger read-only: it reads the account's public key, and your seed never leaves the device.".into(),
            action: Some(("Connect device", "connect")),
        });
    }
    for wl in w.iter().filter(|w| w.last_sync_error.is_some()) {
        out.push(AlertDef {
            key: format!("sync-{}", wl.id),
            severity: "warning",
            title: format!("{} isn't syncing", wl.name),
            body: format!("BitOne couldn't read this wallet from the blockchain: {}. Check Settings › Network.", wl.last_sync_error.as_deref().unwrap_or("unknown error")),
            action: Some(("Network settings", "settings/system")),
        });
    }
    for wl in &w {
        if wl.seed_checked_at.is_none_or(|s| n - s > SEED_CHECK_DAYS * DAY) {
            let days = wl.seed_checked_at.map(|s| (n - s) / DAY);
            out.push(AlertDef {
                key: format!("seed-{}", wl.id),
                severity: "warning",
                title: format!("Seed backup check due for {}", wl.name),
                body: match days {
                    Some(d) => format!("You last checked this backup {d} days ago. We suggest every {SEED_CHECK_DAYS} days."),
                    None => "You haven't recorded a backup check for this wallet yet.".into(),
                },
                action: Some(("Open wallets", "wallets")),
            });
        }
    }
    for ex in &x {
        if ex.last_sync_error.is_some() {
            out.push(AlertDef {
                key: format!("xsync-{}", ex.id),
                severity: "warning",
                title: format!("{} isn't syncing", ex.name),
                body: format!("BitOne couldn't read this account: {}.", ex.last_sync_error.as_deref().unwrap_or("unknown error")),
                action: Some(("Open exchanges", "exchanges")),
            });
        }
        if ex.can_trade == Some(true) || ex.can_withdraw == Some(true) {
            let what = match (ex.can_trade == Some(true), ex.can_withdraw == Some(true)) {
                (true, true) => "trade and withdraw",
                (true, false) => "trade",
                _ => "withdraw",
            };
            out.push(AlertDef {
                key: format!("xkey-{}", ex.id),
                severity: "critical",
                title: format!("Your {} key can {what}", ex.name),
                body: "BitOne only needs to view balances. Make a new key with view-only permission, replace this one in BitOne, then delete the old key on the exchange.".into(),
                action: Some(("Replace key", "exchanges")),
            });
        }
    }
    if let Some(cap) = p.iter().find(|p| p.kind == "exposure_cap" && p.enabled) {
        let on_ex = 100.0 - t.self_pct() as f64;
        if t.total() > 0 && on_ex > cap.value {
            out.push(AlertDef {
                key: "exposure".into(),
                severity: "critical",
                title: format!("{on_ex:.1}% is on exchanges"),
                body: format!("That's over your {:.0}% exposure cap. Move some home to cold storage.", cap.value),
                action: Some(("Sweep to cold", "sweep")),
            });
        }
    }
    if let Some(sweep) = p.iter().find(|p| p.kind == "auto_sweep" && p.enabled) {
        let limit = (sweep.value * 1e8) as i64;
        for ex in x.iter().filter(|e| e.balance_sats > limit) {
            out.push(AlertDef {
                key: format!("sweep-{}", ex.id),
                severity: "critical",
                title: format!("Sweep due: {} holds {} ₿", ex.name, btc(ex.balance_sats)),
                body: format!("That's over your {} ₿ auto-sweep threshold. Withdraw it to one of your trusted addresses.", sweep.value),
                action: Some(("Sweep to cold", "sweep")),
            });
        }
    }
    if acct.passkeys == 0 && acct.passkeys_possible {
        out.push(AlertDef {
            key: "passkey".into(),
            severity: "warning",
            title: "Add a passkey".into(),
            body: "You're signing in with your password. A passkey on this device is quicker and can't be phished.".into(),
            action: Some(("Add passkey", "settings/security")),
        });
    }
    if let Some(ver) = &acct.update_available {
        out.push(AlertDef {
            key: format!("update-{ver}"),
            severity: "action",
            title: format!("BitOne {ver} is available"),
            body: "Updating backs up the database first and takes a few minutes.".into(),
            action: Some(("See update", "settings/system")),
        });
    }
    Ok(out)
}

// ---- routes

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/", get(list).post(create))
        .route("/{id}", put(update).delete(remove))
        .route("/{id}/overview", get(overview))
        .route("/{id}/history", get(history))
        .route("/{id}/audit", get(audit_page))
        .route("/{id}/alerts", get(alerts))
        .route("/{id}/alerts/{key}/dismiss", post(dismiss_alert))
        .route("/{id}/devices", get(devices))
        .route("/{id}/wallets/{wid}/seed-check", post(seed_check))
        .route("/{id}/wallets/{wid}", put(rename_wallet).delete(remove_wallet))
        .route("/{id}/exchanges", get(exchanges_page))
        .route("/{id}/addresses", get(addresses).post(add_address))
        .route("/{id}/addresses/{aid}", axum::routing::delete(remove_address))
        .route("/{id}/policies", get(policies_page).post(save_policy))
        .route("/{id}/policies/{pid}", put(toggle_policy).delete(remove_policy))
}

pub async fn account_facts(s: &AppState, user: &User) -> ApiResult<AccountFacts> {
    let uid = user.id;
    let passkeys: i64 = s.db.with(move |c| c.query_row("SELECT COUNT(*) FROM passkeys WHERE user_id = ?1", [uid], |r| r.get(0))).await?;
    Ok(AccountFacts { passkeys, passkeys_possible: s.auth.passkeys_enabled(), update_available: s.updates.available().await })
}

async fn list(State(s): State<AppState>, user: User) -> ApiResult<Json<Vec<VaultSummary>>> {
    let acct = account_facts(&s, &user).await?;
    let out = s
        .db
        .with(move |c| -> rusqlite::Result<Vec<VaultSummary>> {
            let mut st = c.prepare("SELECT id, slug, name, palette FROM vaults ORDER BY created_at")?;
            let rows: Vec<VaultRow> = st
                .query_map([], |r| Ok(VaultRow { id: r.get(0)?, slug: r.get(1)?, name: r.get(2)?, palette: r.get(3)? }))?
                .collect::<Result<_, _>>()?;
            rows.iter().map(|v| summary(c, v, &acct)).collect()
        })
        .await?;
    Ok(Json(out))
}

#[derive(Deserialize)]
struct VaultBody {
    name: String,
    palette: Option<String>,
}

fn clean_name(n: &str) -> ApiResult<String> {
    let n: String = n.trim().chars().take(60).collect();
    if n.is_empty() { Err(ApiError::bad("Give the vault a name.")) } else { Ok(n) }
}

async fn create(State(s): State<AppState>, user: User, Json(b): Json<VaultBody>) -> ApiResult<Json<Value>> {
    let name = clean_name(&b.name)?;
    let actor = user.username.clone();
    let slug = s
        .db
        .with(move |c| -> ApiResult<String> {
            let base = slugify(&name);
            let mut slug = base.clone();
            let mut i = 2;
            while c.query_row("SELECT EXISTS(SELECT 1 FROM vaults WHERE slug = ?1)", [&slug], |r| r.get::<_, bool>(0))? {
                slug = format!("{base}-{i}");
                i += 1;
            }
            let count: i64 = c.query_row("SELECT COUNT(*) FROM vaults", [], |r| r.get(0))?;
            let palette = b.palette.filter(|p| PALETTES.contains(&p.as_str())).unwrap_or_else(|| PALETTES[count as usize % PALETTES.len()].to_string());
            c.execute("INSERT INTO vaults (slug, name, palette, created_at) VALUES (?1, ?2, ?3, ?4)", params![slug, name, palette, now()])?;
            let id = c.last_insert_rowid();
            audit::note(c, Entry { vault_id: Some(id), category: "system", event: "Vault created", actor: &actor, source: &name, detail: "", status: "ok" });
            Ok(slug)
        })
        .await?;
    Ok(Json(json!({ "ok": true, "id": slug })))
}

async fn update(State(s): State<AppState>, user: User, Path(id): Path<String>, Json(b): Json<VaultBody>) -> ApiResult<Json<Value>> {
    let name = clean_name(&b.name)?;
    let actor = user.username.clone();
    s.db
        .with(move |c| -> ApiResult<()> {
            let v = vault_by_slug(c, &id)?;
            let palette = b.palette.filter(|p| PALETTES.contains(&p.as_str())).unwrap_or(v.palette);
            c.execute("UPDATE vaults SET name = ?1, palette = ?2 WHERE id = ?3", params![name, palette, v.id])?;
            if name != v.name {
                audit::note(c, Entry { vault_id: Some(v.id), category: "system", event: "Vault renamed", actor: &actor, source: &name, detail: &format!("Was {}", v.name), status: "ok" });
            }
            Ok(())
        })
        .await?;
    Ok(Json(json!({ "ok": true })))
}

async fn remove(State(s): State<AppState>, user: User, Path(id): Path<String>) -> ApiResult<Json<Value>> {
    let actor = user.username.clone();
    s.db
        .with(move |c| -> ApiResult<()> {
            let v = vault_by_slug(c, &id)?;
            let (w, x) = (wallets(c, v.id)?, exchanges(c, v.id)?);
            if !w.is_empty() || !x.is_empty() {
                return Err(ApiError::conflict("Remove this vault's wallets and exchanges first."));
            }
            c.execute("DELETE FROM vaults WHERE id = ?1", [v.id])?;
            audit::note(c, Entry { vault_id: None, category: "system", event: "Vault deleted", actor: &actor, source: &v.name, detail: "", status: "info" });
            Ok(())
        })
        .await?;
    Ok(Json(json!({ "ok": true })))
}

async fn overview(State(s): State<AppState>, user: User, Path(id): Path<String>) -> ApiResult<Json<Overview>> {
    let acct = account_facts(&s, &user).await?;
    let o = s
        .db
        .with(move |c| -> ApiResult<Overview> {
            let v = vault_by_slug(c, &id)?;
            let n = now();
            let (w, x, p) = (wallets(c, v.id)?, exchanges(c, v.id)?, policies(c, v.id)?);
            let t = totals(&w, &x);
            if !w.is_empty() || !x.is_empty() {
                snapshot(c, v.id, &t)?;
            }
            let spark: Vec<u64> = {
                let mut st = c.prepare("SELECT self_sats + exchange_sats FROM balance_snapshots WHERE vault_id = ?1 ORDER BY day DESC LIMIT 30")?;
                let mut v: Vec<u64> = st.query_map([v.id], |r| r.get::<_, i64>(0))?.filter_map(Result::ok).map(|s| s.max(0) as u64).collect();
                v.reverse();
                v
            };
            let delta = (spark.len() >= 2).then(|| *spark.last().unwrap() as i64 - spark[0] as i64);
            let sweep = p.iter().find(|p| p.kind == "auto_sweep" && p.enabled);
            let limit = sweep.map(|p| (p.value * 1e8) as i64);

            let mut sources: Vec<Source> = w
                .iter()
                .map(|wl| Source {
                    id: format!("w{}", wl.id),
                    provider: wl.device.clone(),
                    name: wl.name.clone(),
                    kind: SourceKind::Hardware,
                    detail: format!("{} · {}", device_label(&wl.device), script_label(&wl.script)),
                    balance_sats: wl.balance_sats.max(0) as u64,
                    over_limit: false,
                    chip: if wl.last_sync_error.is_some() {
                        "Sync failing".into()
                    } else if wl.pending_sats != 0 {
                        format!("+{} pending", btc(wl.pending_sats))
                    } else {
                        wl.last_synced_at.map(|t| format!("Synced {}", clock::ago(t, n))).unwrap_or_else(|| "Syncing…".into())
                    },
                    chip_ok: wl.last_sync_error.is_none() && wl.last_synced_at.is_some_and(|t| n - t <= SYNC_STALE_SECS),
                })
                .collect();
            sources.extend(x.iter().map(|ex| {
                let over = limit.is_some_and(|l| ex.balance_sats > l);
                Source {
                    id: format!("x{}", ex.id),
                    provider: ex.provider.clone(),
                    name: ex.name.clone(),
                    kind: SourceKind::Exchange,
                    detail: format!("Exchange · {}", if ex.can_trade == Some(false) && ex.can_withdraw == Some(false) { "read-only" } else { "key not checked" }),
                    balance_sats: ex.balance_sats.max(0) as u64,
                    over_limit: over,
                    chip: if ex.last_sync_error.is_some() {
                        "Sync failing".into()
                    } else if over {
                        "Sweep due".into()
                    } else if ex.can_trade == Some(true) || ex.can_withdraw == Some(true) {
                        "Key not read-only".into()
                    } else {
                        ex.last_synced_at.map(|t| format!("Synced {}", clock::ago(t, n))).unwrap_or_else(|| "Not synced yet".into())
                    },
                    chip_ok: !over && ex.last_sync_error.is_none() && ex.can_trade != Some(true) && ex.can_withdraw != Some(true),
                }
            }));

            let fs = factors(&w, &x, &p, &t, &acct, n);
            let score = fs.iter().map(|f| f.earned as u32).sum::<u32>() as u8;

            let next_sweep = match (sweep, limit) {
                (Some(_), Some(l)) => {
                    let pending: i64 = x.iter().filter(|e| e.balance_sats > l).map(|e| e.balance_sats).sum();
                    (pending > 0).then(|| NextSweep {
                        at_label: "Due now".into(),
                        in_label: "Over your threshold".into(),
                        progress: 1.0,
                        threshold_sats: l.max(0) as u64,
                        destination: w.first().map(|w| w.name.clone()).unwrap_or_else(|| "cold storage".into()),
                        pending_sats: pending as u64,
                    })
                }
                _ => None,
            };

            let protections = p
                .iter()
                .filter_map(|pol| {
                    let k = policy_kind(&pol.kind)?;
                    Some(Protection {
                        id: pol.id,
                        glyph: k.glyph,
                        name: k.name.into(),
                        rule: policy_rule(k, pol.value),
                        risk_when_off: policy_risk(&pol.kind).into(),
                        state: format!("Set {}", clock::day_label(pol.updated_at, n)),
                        enabled: pol.enabled,
                    })
                })
                .collect();

            let activity = {
                let mut st = c.prepare("SELECT at, category, event, source, status FROM audit_log WHERE vault_id = ?1 OR vault_id IS NULL ORDER BY id DESC LIMIT 5")?;
                st.query_map([v.id], |r| {
                    let at: i64 = r.get(0)?;
                    Ok(ActivityItem { day: clock::day_label(at, n), category: r.get(1)?, title: r.get(2)?, sub: r.get(3)?, status: r.get(4)?, amount_sats: None, when: clock::hm(at) })
                })?
                .collect::<Result<Vec<_>, _>>()?
            };

            let summary = summary(c, &v, &acct)?;
            Ok(Overview {
                vault: summary,
                total_sats: t.total().max(0) as u64,
                delta_30d_sats: delta,
                as_of: clock::day(n),
                spark_30d_sats: spark,
                sources,
                security: SecurityScore { score, trend_this_month: None, factors: fs },
                next_sweep,
                protections,
                activity,
            })
        })
        .await?;
    Ok(Json(o))
}

async fn history(State(s): State<AppState>, _u: User, Path(id): Path<String>) -> ApiResult<Json<Value>> {
    let out = s
        .db
        .with(move |c| -> ApiResult<Value> {
            let v = vault_by_slug(c, &id)?;
            let mut st = c.prepare("SELECT day, self_sats, exchange_sats FROM balance_snapshots WHERE vault_id = ?1 ORDER BY day")?;
            let days: Vec<Value> = st
                .query_map([v.id], |r| Ok(json!({ "day": r.get::<_, String>(0)?, "self_sats": r.get::<_, i64>(1)?, "exchange_sats": r.get::<_, i64>(2)? })))?
                .collect::<Result<_, _>>()?;
            let mut st = c.prepare(
                "SELECT t.txid, t.height, t.time, t.net_sats, t.fee_sats, w.name FROM wallet_txs t JOIN wallets w ON w.id = t.wallet_id
                 WHERE w.vault_id = ?1 ORDER BY t.time",
            )?;
            let txs: Vec<Value> = st
                .query_map([v.id], |r| {
                    let time: i64 = r.get(2)?;
                    Ok(json!({ "txid": r.get::<_, String>(0)?, "confirmed": r.get::<_, Option<i64>>(1)?.is_some(), "time": time, "day": clock::day(time),
                               "net_sats": r.get::<_, i64>(3)?, "fee_sats": r.get::<_, Option<i64>>(4)?, "wallet": r.get::<_, String>(5)? }))
                })?
                .collect::<Result<_, _>>()?;
            Ok(json!({ "days": days, "transactions": txs }))
        })
        .await?;
    Ok(Json(out))
}

async fn audit_page(State(s): State<AppState>, _u: User, Path(id): Path<String>) -> ApiResult<Json<Value>> {
    let out = s
        .db
        .with(move |c| -> ApiResult<Value> {
            let v = vault_by_slug(c, &id)?;
            let n = now();
            let verified = audit::verify(c)?;
            let mut st = c.prepare(
                "SELECT at, category, event, actor, source, detail, status, hash, prev_hash FROM audit_log
                 WHERE vault_id = ?1 OR vault_id IS NULL ORDER BY id DESC LIMIT 500",
            )?;
            let entries: Vec<Value> = st
                .query_map([v.id], |r| {
                    let short = |h: String| format!("{}…{}", &h[..4], &h[h.len() - 4..]);
                    Ok(json!({
                        "time": clock::stamp(r.get(0)?, n), "category": r.get::<_, String>(1)?, "event": r.get::<_, String>(2)?,
                        "actor": r.get::<_, String>(3)?, "source": r.get::<_, String>(4)?, "detail": r.get::<_, String>(5)?,
                        "status": r.get::<_, String>(6)?, "hash": short(r.get(7)?), "prev_hash": short(r.get(8)?),
                    }))
                })?
                .collect::<Result<_, _>>()?;
            Ok(json!({ "verified": verified.ok, "total_entries": verified.entries, "broken_at": verified.broken_at, "entries": entries }))
        })
        .await?;
    Ok(Json(out))
}

async fn alerts(State(s): State<AppState>, user: User, Path(id): Path<String>) -> ApiResult<Json<Value>> {
    let acct = account_facts(&s, &user).await?;
    let out = s
        .db
        .with(move |c| -> ApiResult<Value> {
            let v = vault_by_slug(c, &id)?;
            let n = now();
            let dismissed: Vec<String> = {
                let mut st = c.prepare("SELECT key FROM alert_dismissals WHERE vault_id = ?1 AND until > ?2")?;
                st.query_map(params![v.id, n], |r| r.get(0))?.collect::<Result<_, _>>()?
            };
            let defs = alerts_for(c, &v, &acct)?;
            let (open, snoozed): (Vec<_>, Vec<_>) = defs.into_iter().partition(|a| !dismissed.contains(&a.key));
            let map = |a: AlertDef| {
                json!({ "id": a.key, "severity": a.severity, "title": a.title, "body": a.body,
                        "action": a.action.map(|(label, page)| json!({ "label": label, "page": page })) })
            };
            Ok(json!({ "open": open.into_iter().map(map).collect::<Vec<_>>(), "snoozed": snoozed.len() }))
        })
        .await?;
    Ok(Json(out))
}

async fn dismiss_alert(State(s): State<AppState>, _u: User, Path((id, key)): Path<(String, String)>) -> ApiResult<Json<Value>> {
    s.db
        .with(move |c| -> ApiResult<()> {
            let v = vault_by_slug(c, &id)?;
            // Snoozed for a week; if the problem is still there then, it comes back.
            c.execute(
                "INSERT INTO alert_dismissals (vault_id, key, until) VALUES (?1, ?2, ?3)
                 ON CONFLICT(vault_id, key) DO UPDATE SET until = excluded.until",
                params![v.id, key.chars().take(80).collect::<String>(), now() + 7 * DAY],
            )?;
            Ok(())
        })
        .await?;
    Ok(Json(json!({ "ok": true })))
}

async fn devices(State(s): State<AppState>, _u: User, Path(id): Path<String>) -> ApiResult<Json<Value>> {
    let out = s
        .db
        .with(move |c| -> ApiResult<Value> {
            let v = vault_by_slug(c, &id)?;
            let n = now();
            let list: Vec<Value> = wallets(c, v.id)?
                .into_iter()
                .map(|w| {
                    let seed_ok = w.seed_checked_at.is_some_and(|s| n - s <= SEED_CHECK_DAYS * DAY);
                    json!({
                        "id": w.id, "name": w.name, "device": w.device, "balance_sats": w.balance_sats, "pending_sats": w.pending_sats,
                        "synced": w.last_synced_at.map(|t| clock::ago(t, n)), "sync_error": w.last_sync_error, "source": w.sync_source,
                        "facts": [
                            ["Script", script_label(&w.script)], ["Account", format!("#{}", w.account)], ["Fingerprint", w.fingerprint],
                            ["Added", clock::day_label(w.created_at, n)],
                            ["Last synced", w.last_synced_at.map(|t| clock::ago(t, n)).unwrap_or_else(|| "Not yet".into())],
                            ["Backup checked", w.seed_checked_at.map(|t| clock::ago(t, n)).unwrap_or_else(|| "Never".into())],
                        ],
                        "seed_ok": seed_ok,
                    })
                })
                .collect();
            Ok(json!(list))
        })
        .await?;
    Ok(Json(out))
}

async fn seed_check(State(s): State<AppState>, user: User, Path((id, wid)): Path<(String, i64)>) -> ApiResult<Json<Value>> {
    let actor = user.username.clone();
    s.db
        .with(move |c| -> ApiResult<()> {
            let v = vault_by_slug(c, &id)?;
            let name: String = c
                .query_row("SELECT name FROM wallets WHERE id = ?1 AND vault_id = ?2", params![wid, v.id], |r| r.get(0))
                .optional()?
                .ok_or_else(ApiError::not_found)?;
            c.execute("UPDATE wallets SET seed_checked_at = ?1 WHERE id = ?2", params![now(), wid])?;
            audit::note(c, Entry { vault_id: Some(v.id), category: "device", event: "Seed backup checked", actor: &actor, source: &name, detail: "Recorded by you", status: "ok" });
            Ok(())
        })
        .await?;
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct RenameBody {
    name: String,
}

async fn rename_wallet(State(s): State<AppState>, _u: User, Path((id, wid)): Path<(String, i64)>, Json(b): Json<RenameBody>) -> ApiResult<Json<Value>> {
    let name = clean_name(&b.name)?;
    s.db
        .with(move |c| -> ApiResult<()> {
            let v = vault_by_slug(c, &id)?;
            if c.execute("UPDATE wallets SET name = ?1 WHERE id = ?2 AND vault_id = ?3", params![name, wid, v.id])? == 0 {
                return Err(ApiError::not_found());
            }
            Ok(())
        })
        .await?;
    Ok(Json(json!({ "ok": true })))
}

async fn remove_wallet(State(s): State<AppState>, user: User, Path((id, wid)): Path<(String, i64)>) -> ApiResult<Json<Value>> {
    let actor = user.username.clone();
    s.db
        .with(move |c| -> ApiResult<()> {
            let v = vault_by_slug(c, &id)?;
            let name: String = c
                .query_row("SELECT name FROM wallets WHERE id = ?1 AND vault_id = ?2", params![wid, v.id], |r| r.get(0))
                .optional()?
                .ok_or_else(ApiError::not_found)?;
            c.execute("DELETE FROM wallets WHERE id = ?1", [wid])?;
            audit::note(c, Entry { vault_id: Some(v.id), category: "device", event: "Wallet removed", actor: &actor, source: &name, detail: "Watch-only copy removed. The device and its funds are untouched.", status: "info" });
            Ok(())
        })
        .await?;
    Ok(Json(json!({ "ok": true })))
}

async fn exchanges_page(State(s): State<AppState>, _u: User, Path(id): Path<String>) -> ApiResult<Json<Value>> {
    let out = s
        .db
        .with(move |c| -> ApiResult<Value> {
            let v = vault_by_slug(c, &id)?;
            let n = now();
            let sweep = policies(c, v.id)?.into_iter().find(|p| p.kind == "auto_sweep" && p.enabled);
            let list: Vec<Value> = exchanges(c, v.id)?
                .into_iter()
                .map(|x| {
                    json!({
                        "id": x.id, "provider": x.provider, "name": x.name, "balance_sats": x.balance_sats, "held_sats": x.pending_sats,
                        "synced": x.last_synced_at.map(|t| clock::ago(t, n)), "can_trade": x.can_trade, "can_withdraw": x.can_withdraw,
                        "sync_error": x.last_sync_error, "key_hint": x.key_hint,
                    })
                })
                .collect();
            let supported: Vec<Value> = ["coinbase", "kraken", "swyftx"].iter().map(|p| json!({ "id": p, "name": exchange_label(p), "available": true })).collect();
            Ok(json!({ "sweep_limit_sats": sweep.map(|p| (p.value * 1e8) as i64), "exchanges": list, "supported": supported }))
        })
        .await?;
    Ok(Json(out))
}

async fn addresses(State(s): State<AppState>, _u: User, Path(id): Path<String>) -> ApiResult<Json<Value>> {
    let out = s
        .db
        .with(move |c| -> ApiResult<Value> {
            let v = vault_by_slug(c, &id)?;
            let n = now();
            let mut st = c.prepare("SELECT id, label, address, kind, verified_on, trusted_at, created_at FROM addresses WHERE vault_id = ?1 ORDER BY created_at")?;
            let list: Vec<Value> = st
                .query_map([v.id], |r| {
                    let (trusted_at, created): (i64, i64) = (r.get(5)?, r.get(6)?);
                    let pending = trusted_at > n;
                    Ok(json!({
                        "id": r.get::<_, i64>(0)?, "label": r.get::<_, String>(1)?, "address": r.get::<_, String>(2)?,
                        "kind": r.get::<_, String>(3)?, "verified_on": r.get::<_, Option<String>>(4)?,
                        "status": if pending { "pending" } else { "trusted" },
                        "hours_left": pending.then(|| ((trusted_at - n) as f64 / 3600.0).ceil() as i64),
                        "lock_progress": pending.then(|| (((n - created) as f64 / TIMELOCK_SECS as f64) * 100.0).clamp(0.0, 100.0) as i64),
                    }))
                })?
                .collect::<Result<_, _>>()?;
            Ok(json!(list))
        })
        .await?;
    Ok(Json(out))
}

#[derive(Deserialize)]
struct AddressBody {
    label: String,
    address: String,
}

/// A mainnet address and what kind it is.
fn check_address(a: &str) -> ApiResult<(String, &'static str)> {
    let parsed = bitcoin::Address::from_str(a.trim()).map_err(|_| ApiError::bad("That isn't a bitcoin address."))?;
    let addr = parsed
        .require_network(bitcoin::Network::Bitcoin)
        .map_err(|_| ApiError::bad("That's a testnet address. BitOne works with mainnet bitcoin."))?;
    let kind = match addr.address_type() {
        Some(bitcoin::AddressType::P2wpkh) => "Native SegWit",
        Some(bitcoin::AddressType::P2tr) => "Taproot",
        Some(bitcoin::AddressType::P2wsh) => "SegWit script (multisig)",
        Some(bitcoin::AddressType::P2sh) => "Nested SegWit / script",
        Some(bitcoin::AddressType::P2pkh) => "Legacy",
        _ => "Bitcoin",
    };
    Ok((addr.to_string(), kind))
}

async fn add_address(State(s): State<AppState>, user: User, Path(id): Path<String>, Json(b): Json<AddressBody>) -> ApiResult<Json<Value>> {
    let label: String = b.label.trim().chars().take(60).collect();
    if label.is_empty() {
        return Err(ApiError::bad("Give the address a label."));
    }
    let (address, kind) = check_address(&b.address)?;
    let actor = user.username.clone();
    s.db
        .with(move |c| -> ApiResult<()> {
            let v = vault_by_slug(c, &id)?;
            let n = now();
            let inserted = c.execute(
                "INSERT OR IGNORE INTO addresses (vault_id, label, address, kind, verified_on, trusted_at, created_at) VALUES (?1, ?2, ?3, ?4, NULL, ?5, ?6)",
                params![v.id, label, address, kind, n + TIMELOCK_SECS, n],
            )?;
            if inserted == 0 {
                return Err(ApiError::conflict("That address is already in the address book."));
            }
            let short = format!("{}…{}", &address[..6], &address[address.len() - 4..]);
            audit::note(c, Entry { vault_id: Some(v.id), category: "policy", event: "Address added", actor: &actor, source: &label, detail: &format!("{short} ({kind}). Trusted after a 48-hour time-lock."), status: "info" });
            Ok(())
        })
        .await?;
    Ok(Json(json!({ "ok": true })))
}

async fn remove_address(State(s): State<AppState>, user: User, Path((id, aid)): Path<(String, i64)>) -> ApiResult<Json<Value>> {
    let actor = user.username.clone();
    s.db
        .with(move |c| -> ApiResult<()> {
            let v = vault_by_slug(c, &id)?;
            let label: String = c
                .query_row("SELECT label FROM addresses WHERE id = ?1 AND vault_id = ?2", params![aid, v.id], |r| r.get(0))
                .optional()?
                .ok_or_else(ApiError::not_found)?;
            c.execute("DELETE FROM addresses WHERE id = ?1", [aid])?;
            audit::note(c, Entry { vault_id: Some(v.id), category: "policy", event: "Address removed", actor: &actor, source: &label, detail: "", status: "info" });
            Ok(())
        })
        .await?;
    Ok(Json(json!({ "ok": true })))
}

async fn policies_page(State(s): State<AppState>, _u: User, Path(id): Path<String>) -> ApiResult<Json<Value>> {
    let out = s
        .db
        .with(move |c| -> ApiResult<Value> {
            let v = vault_by_slug(c, &id)?;
            let list: Vec<Value> = policies(c, v.id)?
                .into_iter()
                .filter_map(|p| {
                    let k = policy_kind(&p.kind)?;
                    Some(json!({ "id": p.id, "kind": p.kind, "name": k.name, "value": p.value, "rule": policy_rule(k, p.value),
                                 "notify": p.notify, "require_device": p.require_device, "enabled": p.enabled }))
                })
                .collect();
            Ok(json!(list))
        })
        .await?;
    Ok(Json(out))
}

#[derive(Deserialize)]
struct PolicyBody {
    kind: String,
    value: f64,
    notify: bool,
    require_device: bool,
}

async fn save_policy(State(s): State<AppState>, user: User, Path(id): Path<String>, Json(b): Json<PolicyBody>) -> ApiResult<Json<Value>> {
    let k = policy_kind(&b.kind).ok_or_else(|| ApiError::bad("There's no such rule."))?;
    if !(k.min..=k.max).contains(&b.value) || !b.value.is_finite() {
        return Err(ApiError::bad(format!("Choose a value between {} and {}.", policy_value_label(k, k.min), policy_value_label(k, k.max))));
    }
    let actor = user.username.clone();
    s.db
        .with(move |c| -> ApiResult<()> {
            let v = vault_by_slug(c, &id)?;
            let n = now();
            c.execute(
                "INSERT INTO policies (vault_id, kind, value, notify, require_device, enabled, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, 1, ?6, ?6)
                 ON CONFLICT(vault_id, kind) DO UPDATE SET value = excluded.value, notify = excluded.notify,
                   require_device = excluded.require_device, enabled = 1, updated_at = excluded.updated_at",
                params![v.id, k.kind, b.value, b.notify, b.require_device, n],
            )?;
            audit::note(c, Entry { vault_id: Some(v.id), category: "policy", event: &format!("Rule saved: {}", k.name), actor: &actor, source: "Policies", detail: &policy_rule(k, b.value), status: "ok" });
            Ok(())
        })
        .await?;
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct ToggleBody {
    enabled: bool,
}

async fn toggle_policy(State(s): State<AppState>, user: User, Path((id, pid)): Path<(String, i64)>, Json(b): Json<ToggleBody>) -> ApiResult<Json<Value>> {
    let actor = user.username.clone();
    s.db
        .with(move |c| -> ApiResult<()> {
            let v = vault_by_slug(c, &id)?;
            let kind: String = c
                .query_row("SELECT kind FROM policies WHERE id = ?1 AND vault_id = ?2", params![pid, v.id], |r| r.get(0))
                .optional()?
                .ok_or_else(ApiError::not_found)?;
            c.execute("UPDATE policies SET enabled = ?1, updated_at = ?2 WHERE id = ?3", params![b.enabled, now(), pid])?;
            let name = policy_kind(&kind).map(|k| k.name).unwrap_or("Rule");
            audit::note(c, Entry { vault_id: Some(v.id), category: "policy", event: &format!("Rule turned {}: {name}", if b.enabled { "on" } else { "off" }), actor: &actor, source: "Policies", detail: "", status: if b.enabled { "ok" } else { "info" } });
            Ok(())
        })
        .await?;
    Ok(Json(json!({ "ok": true })))
}

async fn remove_policy(State(s): State<AppState>, user: User, Path((id, pid)): Path<(String, i64)>) -> ApiResult<Json<Value>> {
    let actor = user.username.clone();
    s.db
        .with(move |c| -> ApiResult<()> {
            let v = vault_by_slug(c, &id)?;
            let kind: String = c
                .query_row("SELECT kind FROM policies WHERE id = ?1 AND vault_id = ?2", params![pid, v.id], |r| r.get(0))
                .optional()?
                .ok_or_else(ApiError::not_found)?;
            c.execute("DELETE FROM policies WHERE id = ?1", [pid])?;
            let name = policy_kind(&kind).map(|k| k.name).unwrap_or("Rule");
            audit::note(c, Entry { vault_id: Some(v.id), category: "policy", event: &format!("Rule removed: {name}"), actor: &actor, source: "Policies", detail: "", status: "info" });
            Ok(())
        })
        .await?;
    Ok(Json(json!({ "ok": true })))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn slugs() {
        assert_eq!(slugify("Klemm Family Vault"), "klemm-family-vault");
        assert_eq!(slugify("  Kids’ Savings!! "), "kids-savings");
        assert_eq!(slugify("€€€"), "vault");
    }

    #[test]
    fn addresses_validate() {
        assert_eq!(check_address("bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq").unwrap().1, "Native SegWit");
        assert!(check_address("tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx").is_err());
        assert!(check_address("not an address").is_err());
    }

    #[test]
    fn empty_vault_scores_only_what_is_true() {
        let acct = AccountFacts { passkeys: 0, passkeys_possible: false, update_available: None };
        let f = factors(&[], &[], &[], &Totals { self_sats: 0, exchange_sats: 0 }, &acct, 0);
        let score: u32 = f.iter().map(|f| f.earned as u32).sum();
        // Nothing connected: only "no exchange keys can trade" holds.
        assert_eq!(score, 16);
        assert_eq!(f.iter().map(|f| f.max as u32).sum::<u32>(), 100);
    }
}
