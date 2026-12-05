//! Sample data matching the Vault Pro design. Replaced by real wallet and
//! exchange sync later.

use crate::models::*;

pub fn vaults() -> Vec<VaultSummary> {
    vec![
        VaultSummary { id: "family", name: "Klemm Family Vault", role: Role::Owner, meta: "4 sources", total_sats: Some(184_210_000), status: "Score 92", needs_attention: false, palette: "orange", self_custody_pct: 91.9 },
        VaultSummary { id: "personal", name: "Personal Stack", role: Role::Owner, meta: "2 sources", total_sats: Some(61_200_000), status: "Score 96", needs_attention: false, palette: "teal", self_custody_pct: 100.0 },
        VaultSummary { id: "kids", name: "Kids’ Savings", role: Role::Owner, meta: "2-of-3 multisig", total_sats: Some(25_400_000), status: "Score 98", needs_attention: false, palette: "blue", self_custody_pct: 100.0 },
        VaultSummary { id: "biz", name: "Business Treasury", role: Role::CoSigner, meta: "2-of-3 · 3 sources", total_sats: Some(310_500_000), status: "1 approval", needs_attention: true, palette: "violet", self_custody_pct: 97.2 },
        VaultSummary { id: "estate", name: "Inheritance Vault", role: Role::Viewer, meta: "Time-locked", total_sats: None, status: "Locked", needs_attention: false, palette: "grey", self_custody_pct: 100.0 },
    ]
}

/// Smooth 30-day climb ending exactly at `total` (deterministic sample).
fn spark(total: u64, mut seed: u64) -> Vec<u64> {
    let mut rnd = move || {
        seed = (seed * 16807) % 2_147_483_647;
        seed as f64 / 2_147_483_647.0
    };
    let bv = total as f64;
    let mut val = bv * 0.93;
    (0..30)
        .map(|i| {
            val += (bv - val) * 0.12 + (rnd() - 0.45) * bv * 0.01;
            if i == 29 { total } else { val.round() as u64 }
        })
        .collect()
}

pub fn overview(id: &str) -> Option<Overview> {
    // Only the family vault has full sample detail for now.
    if id != "family" {
        return None;
    }
    let vault = vaults().into_iter().find(|v| v.id == id)?;
    let sources = vec![
        Source { id: "trezor", name: "Trezor Safe 5", kind: SourceKind::Hardware, detail: "Hardware · cold", balance_sats: 120_500_000, over_limit: false, chip: "Verified 2d" },
        Source { id: "ledger", name: "Ledger Nano X", kind: SourceKind::Hardware, detail: "Hardware · cold", balance_sats: 48_790_000, over_limit: false, chip: "Verified 9d" },
        Source { id: "kraken", name: "Kraken", kind: SourceKind::Exchange, detail: "Exchange · read-only", balance_sats: 9_120_000, over_limit: true, chip: "Sweep tonight" },
        Source { id: "ir", name: "Independent Reserve", kind: SourceKind::Exchange, detail: "Exchange · read-only", balance_sats: 5_800_000, over_limit: true, chip: "Sweep tonight" },
    ];
    let total_sats: u64 = sources.iter().map(|s| s.balance_sats).sum();
    let spark_30d_sats = spark(total_sats, id.len() as u64 * 13);
    Some(Overview {
        vault,
        total_sats,
        delta_30d_sats: total_sats as i64 - spark_30d_sats[0] as i64,
        as_of: "2026-12-05",
        spark_30d_sats,
        sources,
        security: SecurityScore {
            score: 92,
            trend_this_month: 4,
            factors: vec![
                ScoreFactor { name: "Exchange exposure", glyph: "%", earned: 18, max: 20, tip_title: "Exchange exposure", tip_body: "You keep 8.1% on exchanges against a 10% limit. Sweeping now would bring this to 0%.", action: Some(FactorAction::Sweep), action_label: Some("Sweep now") },
                ScoreFactor { name: "Device health", glyph: "✓", earned: 20, max: 20, tip_title: "Device health", tip_body: "Both devices passed authenticity and firmware checks this week. Nothing to do.", action: None, action_label: None },
                ScoreFactor { name: "Seed backup", glyph: "◷", earned: 10, max: 16, tip_title: "Seed backup overdue", tip_body: "Your Trezor backup was last checked 94 days ago. A 3-minute check restores full points.", action: Some(FactorAction::SeedCheck), action_label: Some("Start check") },
                ScoreFactor { name: "API permissions", glyph: "⚿", earned: 16, max: 16, tip_title: "API permissions", tip_body: "Every exchange key is read-only. BitOne can never trade or withdraw.", action: None, action_label: None },
                ScoreFactor { name: "Address controls", glyph: "⌂", earned: 14, max: 14, tip_title: "Address controls", tip_body: "Whitelist and 48-hour time-lock are on for all exchanges.", action: None, action_label: None },
                ScoreFactor { name: "Account security", glyph: "◉", earned: 14, max: 14, tip_title: "Account security", tip_body: "Passkey and 2FA are on. Recovery contact is set.", action: None, action_label: None },
            ],
        },
        next_sweep: Some(NextSweep { at_label: "Tonight, 11:00 pm", in_label: "In 5h 14m", progress: 0.58, threshold_sats: 5_000_000, destination: "Trezor Safe 5", pending_sats: 14_920_000 }),
        protections: vec![
            Protection { glyph: "⇣", name: "Auto-sweep", rule: "Exchange balances over 0.05 ₿ go to Trezor", risk_when_off: "Coins can pile up on exchanges", state: "Fired 09:14", enabled: true },
            Protection { glyph: "✓", name: "Whitelist only", rule: "Withdrawals only to 3 verified addresses", risk_when_off: "Exchanges can send anywhere", state: "Blocked 1 · Thu", enabled: true },
            Protection { glyph: "◷", name: "48h time-lock", rule: "New addresses wait 2 days before use", risk_when_off: "New addresses work instantly", state: "1 pending", enabled: true },
        ],
        activity: vec![
            ActivityItem { day: "Today", kind: ActivityKind::Sweep, title: "Swept to Trezor", sub: "Kraken · auto-sweep · 6 conf", amount_sats: Some(5_000_000), when: "09:14" },
            ActivityItem { day: "Today", kind: ActivityKind::Device, title: "Address verified", sub: "Ledger · bc1p…7k2q", amount_sats: None, when: "08:40" },
            ActivityItem { day: "This week", kind: ActivityKind::Alert, title: "Withdrawal blocked", sub: "Independent Reserve · unlisted address", amount_sats: Some(5_800_000), when: "Thu" },
            ActivityItem { day: "This week", kind: ActivityKind::Reconcile, title: "Balances reconciled", sub: "All 4 sources match your node", amount_sats: None, when: "Thu" },
        ],
    })
}

// ---- Page data (Family vault only). Shapes are mirrored in apps/web/src/lib/api.ts.

use serde_json::{Value, json};

pub fn page(id: &str, page: &str) -> Option<Value> {
    if id != "family" {
        return None;
    }
    Some(match page {
        "audit" => audit(),
        "alerts" => alerts(),
        "devices" => devices(),
        "exchanges" => exchanges(),
        "addresses" => addresses(),
        _ => return None,
    })
}

fn audit() -> Value {
    let rows = [
        ("Today 09:14", "transfer", "Auto-sweep executed", "Policy · Auto-sweep", "Kraken → Trezor Safe 5", "0.05000000 ₿ moved · 6 confirmations · txid [TXID]", "ok", "9f3a…c21e", "41b7…e09a"),
        ("Today 09:13", "policy", "Sweep threshold reached", "BitOne", "Kraken", "Exchange balance 0.1412 ₿ went over the 0.05 ₿ limit", "info", "41b7…e09a", "c802…7f13"),
        ("Today 08:40", "device", "Address verified on device", "You", "Ledger Nano X", "bc1p…7k2q confirmed on the device screen. 48h time-lock started.", "ok", "c802…7f13", "5de1…a44c"),
        ("Yesterday 21:02", "security", "Sign-in from new browser", "You", "Firefox · Brisbane", "Passkey + 2FA. Session expires in 12h.", "info", "5de1…a44c", "e37f…1b90"),
        ("Thu 22:03", "security", "Withdrawal blocked", "Policy · Whitelist", "Independent Reserve", "Destination bc1q…9xd0 is not on your whitelist. No funds moved.", "alert", "e37f…1b90", "0a6c…d2e5"),
        ("Thu 06:00", "transfer", "Balances reconciled", "BitOne", "4 sources", "All balances matched your node.", "ok", "0a6c…d2e5", "8b19…60fa"),
        ("Wed 19:30", "policy", "Rule edited: Auto-sweep", "You", "Policies", "Threshold 0.10 → 0.05 ₿. Change signed on Trezor Safe 5.", "ok", "8b19…60fa", "27cd…9e31"),
        ("Wed 19:28", "device", "Firmware check", "BitOne", "Trezor Safe 5", "Firmware signature valid.", "ok", "27cd…9e31", "f4a0…3c7d"),
        ("Mon 07:12", "transfer", "Weekly DCA received", "Exchange", "Independent Reserve", "+0.00512 ₿ credited.", "ok", "f4a0…3c7d", "6e52…b81c"),
        ("Sun 14:45", "security", "API key rotated", "You", "Kraken", "New read-only key added. Old key revoked.", "ok", "6e52…b81c", "a9d3…04e7"),
    ];
    json!({
        "verified": true,
        "total_entries": 1284,
        "entries": rows.iter().map(|r| json!({
            "time": r.0, "category": r.1, "event": r.2, "actor": r.3, "source": r.4,
            "detail": r.5, "status": r.6, "hash": r.7, "prev_hash": r.8,
        })).collect::<Vec<_>>(),
    })
}

fn alerts() -> Value {
    json!({
        "open": [
            { "id": "blocked", "severity": "critical", "when": "Thu 22:03", "title": "Withdrawal blocked at Independent Reserve",
              "body": "Someone asked the exchange to send 0.0580 ₿ to bc1q…9xd0, which is not on your whitelist. BitOne stopped it and no funds moved. If this wasn’t you, lock withdrawals now.",
              "primary": "Lock withdrawals", "secondary": "View in audit log" },
            { "id": "seed", "severity": "warning", "when": "94 days", "title": "Seed backup check overdue",
              "body": "You last checked your Trezor backup 94 days ago. We suggest every 90 days. It takes about 3 minutes and never shows your seed to BitOne.",
              "primary": "Start check", "secondary": "Snooze 7 days" },
            { "id": "cosign", "severity": "action", "when": "Today 07:50", "title": "Business Treasury needs your signature",
              "body": "A 0.2500 ₿ payment to a saved supplier address is waiting for 1 more approval in a 2-of-3 vault.",
              "primary": "Review & sign", "secondary": "Open vault" }
        ],
        "resolved": [
            { "title": "New sign-in from Firefox confirmed as you", "when": "Yesterday" },
            { "title": "Kraken API key rotated", "when": "Sun" },
            { "title": "Exchange exposure back under 10%", "when": "28 Nov" }
        ],
        "channels": [
            { "id": "push", "label": "Push notifications", "hint": "Phone and desktop", "enabled": true },
            { "id": "email", "label": "Email", "hint": "Critical + weekly summary", "enabled": true },
            { "id": "sms", "label": "SMS", "hint": "Critical alerts only", "enabled": false }
        ]
    })
}

fn devices() -> Value {
    json!([
        { "id": "trezor", "name": "Trezor Safe 5", "form": "tall", "connection": "Connected · USB", "live": true, "balance_sats": 120_500_000u64,
          "facts": [["Script", "Native SegWit"], ["Account", "Vault #0"], ["Fingerprint", "[FINGERPRINT]"], ["Firmware", "Up to date"], ["Addresses used", "38"], ["Last verified", "2 days ago"]],
          "checks": [["Device authenticity confirmed", true], ["Firmware signature valid", true], ["Seed backup check overdue (94 days)", false]] },
        { "id": "ledger", "name": "Ledger Nano X", "form": "stick", "connection": "Paired · Bluetooth", "live": false, "balance_sats": 48_790_000u64,
          "facts": [["Script", "Taproot"], ["Account", "Savings #0"], ["Fingerprint", "[FINGERPRINT]"], ["Firmware", "Up to date"], ["Addresses used", "12"], ["Last verified", "9 days ago"]],
          "checks": [["Device authenticity confirmed", true], ["Firmware signature valid", true], ["Seed backup checked 41 days ago", true]] }
    ])
}

fn exchanges() -> Value {
    json!({
        "sweep_limit_sats": 5_000_000u64,
        "exchanges": [
            { "id": "kraken", "name": "Kraken", "short": "K", "balance_sats": 9_120_000u64, "synced": "1 min ago", "whitelist": "Locked · 3 addresses", "sweep_to": "Trezor Safe 5" },
            { "id": "ir", "name": "Independent Reserve", "short": "IR", "balance_sats": 5_800_000u64, "synced": "3 min ago", "whitelist": "Locked · 3 addresses", "sweep_to": "Trezor Safe 5" }
        ],
        "supported": ["Swyftx", "CoinSpot", "Coinbase", "Bitstamp", "Other…"]
    })
}

fn addresses() -> Value {
    json!([
        { "label": "Trezor vault", "kind": "Native SegWit · receive", "address": "bc1q…m4x8", "verified_on": "Trezor Safe 5", "status": "trusted" },
        { "label": "Ledger savings", "kind": "Taproot · receive", "address": "bc1p…7k2q", "verified_on": "Ledger Nano X", "status": "pending", "hours_left": 31, "lock_progress": 35 },
        { "label": "Trezor change", "kind": "Native SegWit", "address": "bc1q…2hv6", "verified_on": "Trezor Safe 5", "status": "trusted" },
        { "label": "Kids’ multisig", "kind": "2-of-3 · P2WSH", "address": "bc1q…cw9e", "verified_on": "Trezor + Ledger", "status": "trusted" }
    ])
}
