//! Exchange accounts, read-only: Coinbase, Kraken and Swyftx. The person pastes a key that can only view balances;
//! BitOne stores it encrypted (`secrets.rs`), reads the bitcoin balance on each sync, and checks with the exchange
//! that the key can't trade or withdraw, saying so if it can. BitOne never places orders or withdrawals.

use axum::{
    Json, Router,
    extract::{Path, State},
    routing::{post, put},
};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::{
    AppState,
    audit::{self, Entry},
    auth::User,
    db::{Db, now},
    error::{ApiError, ApiResult},
    providers,
    secrets::Secrets,
};

pub const PROVIDERS: [&str; 3] = ["coinbase", "kraken", "swyftx"];

pub fn label(provider: &str) -> &'static str {
    match provider {
        "coinbase" => "Coinbase",
        "kraken" => "Kraken",
        "swyftx" => "Swyftx",
        _ => "Exchange",
    }
}

/// The key as entered: field names differ per exchange, so it's stored as JSON (encrypted).
#[derive(Serialize, Deserialize, Clone, Default)]
pub struct Credentials {
    #[serde(default)]
    pub key: String,
    #[serde(default)]
    pub secret: String,
}

/// What a read from the exchange found.
pub struct Fetched {
    pub btc_sats: i64,
    /// Bitcoin on the exchange but not free to withdraw (open orders, holds, staking).
    pub held_sats: i64,
    pub can_trade: Option<bool>,
    pub can_withdraw: Option<bool>,
}

pub fn http() -> reqwest::Client {
    reqwest::Client::builder()
        .user_agent(concat!("bitone/", env!("CARGO_PKG_VERSION")))
        .timeout(std::time::Duration::from_secs(30))
        .build()
        .expect("http client")
}

/// Decimal BTC string ("0.12345678") to satoshis, without floating point.
pub fn btc_to_sats(s: &str) -> Option<i64> {
    let s = s.trim();
    if s.is_empty() {
        return Some(0);
    }
    let neg = s.starts_with('-');
    let s = s.trim_start_matches(['-', '+']);
    let (whole, frac) = s.split_once('.').unwrap_or((s, ""));
    let whole: i64 = if whole.is_empty() { 0 } else { whole.parse().ok()? };
    let mut frac8: String = frac.chars().take(8).collect();
    while frac8.len() < 8 {
        frac8.push('0');
    }
    if !frac8.chars().all(|c| c.is_ascii_digit()) {
        return None;
    }
    let v = whole.checked_mul(100_000_000)?.checked_add(frac8.parse::<i64>().ok()?)?;
    Some(if neg { -v } else { v })
}

async fn fetch(provider: &str, creds: &Credentials) -> Result<Fetched, String> {
    match provider {
        "kraken" => providers::kraken::fetch(creds).await,
        "coinbase" => providers::coinbase::fetch(creds).await,
        "swyftx" => providers::swyftx::fetch(creds).await,
        _ => Err("BitOne doesn't know that exchange".into()),
    }
}

fn hint(creds: &Credentials) -> String {
    let k = creds.key.trim();
    let tail: String = k.chars().rev().take(4).collect::<Vec<_>>().into_iter().rev().collect();
    format!("…{tail}")
}

/// Read one account and store what was found. Errors are kept on the account for the UI and returned.
pub async fn sync_account(db: &Db, secrets: &Secrets, account_id: i64) -> Result<(), String> {
    let row = db
        .with(move |c| c.query_row("SELECT provider, key_ciphertext, vault_id, name, can_trade, can_withdraw FROM exchange_accounts WHERE id = ?1", [account_id], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, i64>(2)?, r.get::<_, String>(3)?, r.get::<_, Option<bool>>(4)?, r.get::<_, Option<bool>>(5)?))
        }).optional())
        .await
        .map_err(|e| e.to_string())?;
    let Some((provider, cipher, vault_id, name, was_trade, was_withdraw)) = row else { return Err("no such account".into()) };
    let creds: Credentials = match secrets.decrypt(&cipher).and_then(|j| serde_json::from_str(&j).ok()) {
        Some(c) => c,
        None => {
            let msg = "BitOne can't read this key any more (BITONE_SECRET changed). Remove the account and connect it again.".to_string();
            let m = msg.clone();
            let _ = db.with(move |c| c.execute("UPDATE exchange_accounts SET last_sync_error = ?1 WHERE id = ?2", params![m, account_id])).await;
            return Err(msg);
        }
    };
    match fetch(&provider, &creds).await {
        Ok(f) => db
            .with(move |c| -> rusqlite::Result<()> {
                c.execute(
                    "UPDATE exchange_accounts SET balance_sats = ?1, pending_sats = ?2, can_trade = ?3, can_withdraw = ?4, last_synced_at = ?5, last_sync_error = NULL WHERE id = ?6",
                    params![f.btc_sats, f.held_sats, f.can_trade, f.can_withdraw, now(), account_id],
                )?;
                // A key that gains trade or withdraw permission is worth a line in the audit log.
                let risky = f.can_trade == Some(true) || f.can_withdraw == Some(true);
                let was_risky = was_trade == Some(true) || was_withdraw == Some(true);
                if risky && !was_risky {
                    audit::note(c, Entry { vault_id: Some(vault_id), category: "security", event: "Exchange key can trade or withdraw", actor: "BitOne", source: &name, detail: "Replace it with a read-only key.", status: "alert" });
                }
                crate::wallets::refresh_today(c, vault_id)?;
                Ok(())
            })
            .await
            .map_err(|e| e.to_string()),
        Err(e) => {
            let m = e.clone();
            let _ = db.with(move |c| c.execute("UPDATE exchange_accounts SET last_sync_error = ?1 WHERE id = ?2", params![m, account_id])).await;
            Err(e)
        }
    }
}

pub async fn sync_all(db: &Db, secrets: &Secrets) {
    let ids: Vec<i64> = db
        .with(|c| -> rusqlite::Result<Vec<i64>> {
            let mut st = c.prepare("SELECT id FROM exchange_accounts ORDER BY COALESCE(last_synced_at, 0)")?;
            st.query_map([], |r| r.get(0))?.collect()
        })
        .await
        .unwrap_or_default();
    for id in ids {
        if let Err(e) = sync_account(db, secrets, id).await {
            tracing::warn!("exchange account {id} didn't sync: {e}");
        }
    }
}

// ---- routes

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/{id}/exchanges/accounts", post(connect))
        .route("/{id}/exchanges/accounts/{xid}", put(rotate).delete(remove))
        .route("/{id}/exchanges/accounts/{xid}/sync", post(sync_now))
}

fn vault_id(c: &Connection, slug: &str) -> ApiResult<i64> {
    c.query_row("SELECT id FROM vaults WHERE slug = ?1", [slug], |r| r.get(0)).optional()?.ok_or_else(ApiError::not_found)
}

#[derive(Deserialize)]
struct ConnectBody {
    provider: String,
    name: Option<String>,
    key: String,
    #[serde(default)]
    secret: String,
}

fn clean(b: &ConnectBody) -> ApiResult<Credentials> {
    let creds = Credentials { key: b.key.trim().to_string(), secret: b.secret.trim().to_string() };
    if creds.key.is_empty() {
        return Err(ApiError::bad("Paste the API key."));
    }
    if b.provider != "swyftx" && creds.secret.is_empty() {
        return Err(ApiError::bad("Paste the private key (secret) too."));
    }
    Ok(creds)
}

/// Check the key with the exchange before saving: a key that doesn't work isn't stored.
async fn check(provider: &str, creds: &Credentials) -> ApiResult<Fetched> {
    fetch(provider, creds).await.map_err(|e| ApiError(axum::http::StatusCode::BAD_REQUEST, format!("{} didn't accept the key: {e}", label(provider))))
}

async fn connect(State(s): State<AppState>, user: User, Path(id): Path<String>, Json(b): Json<ConnectBody>) -> ApiResult<Json<Value>> {
    if !PROVIDERS.contains(&b.provider.as_str()) {
        return Err(ApiError::bad("BitOne connects Coinbase, Kraken and Swyftx."));
    }
    let creds = clean(&b)?;
    let f = check(&b.provider, &creds).await?;
    let cipher = s.secrets.encrypt(&serde_json::to_string(&creds).map_err(ApiError::internal)?);
    let name: String = b.name.as_deref().unwrap_or("").trim().chars().take(60).collect();
    let name = if name.is_empty() { label(&b.provider).to_string() } else { name };
    let (provider, actor, key_hint) = (b.provider.clone(), user.username.clone(), hint(&creds));
    let xid = s
        .db
        .with(move |c| -> ApiResult<i64> {
            let vid = vault_id(c, &id)?;
            c.execute(
                "INSERT INTO exchange_accounts (vault_id, provider, name, key_ciphertext, key_hint, balance_sats, pending_sats, can_trade, can_withdraw, last_synced_at, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10)",
                params![vid, provider, name, cipher, key_hint, f.btc_sats, f.held_sats, f.can_trade, f.can_withdraw, now()],
            )?;
            let xid = c.last_insert_rowid();
            let perms = match (f.can_trade, f.can_withdraw) {
                (Some(false), Some(false)) => "read-only key".to_string(),
                (t, w) => format!("key can trade: {}, withdraw: {}", yesno(t), yesno(w)),
            };
            audit::note(c, Entry { vault_id: Some(vid), category: "security", event: "Exchange connected", actor: &actor, source: &name, detail: &format!("{} ({perms}), key {key_hint}", label(&provider)), status: if perms == "read-only key" { "ok" } else { "alert" } });
            crate::wallets::refresh_today(c, vid)?;
            Ok(xid)
        })
        .await?;
    Ok(Json(json!({ "ok": true, "id": xid, "can_trade": f.can_trade, "can_withdraw": f.can_withdraw })))
}

fn yesno(v: Option<bool>) -> &'static str {
    match v {
        Some(true) => "yes",
        Some(false) => "no",
        None => "unknown",
    }
}

async fn rotate(State(s): State<AppState>, user: User, Path((id, xid)): Path<(String, i64)>, Json(b): Json<ConnectBody>) -> ApiResult<Json<Value>> {
    let provider: String = {
        let id = id.clone();
        s.db.with(move |c| -> ApiResult<String> {
            let vid = vault_id(c, &id)?;
            c.query_row("SELECT provider FROM exchange_accounts WHERE id = ?1 AND vault_id = ?2", params![xid, vid], |r| r.get(0)).optional()?.ok_or_else(ApiError::not_found)
        })
        .await?
    };
    let body = ConnectBody { provider: provider.clone(), ..b };
    let creds = clean(&body)?;
    let f = check(&provider, &creds).await?;
    let cipher = s.secrets.encrypt(&serde_json::to_string(&creds).map_err(ApiError::internal)?);
    let (actor, key_hint) = (user.username.clone(), hint(&creds));
    s.db
        .with(move |c| -> ApiResult<()> {
            let vid = vault_id(c, &id)?;
            let name: String = c.query_row("SELECT name FROM exchange_accounts WHERE id = ?1", [xid], |r| r.get(0))?;
            c.execute(
                "UPDATE exchange_accounts SET key_ciphertext = ?1, key_hint = ?2, balance_sats = ?3, pending_sats = ?4, can_trade = ?5, can_withdraw = ?6, last_synced_at = ?7, last_sync_error = NULL WHERE id = ?8",
                params![cipher, key_hint, f.btc_sats, f.held_sats, f.can_trade, f.can_withdraw, now(), xid],
            )?;
            audit::note(c, Entry { vault_id: Some(vid), category: "security", event: "Exchange key replaced", actor: &actor, source: &name, detail: &format!("New key {key_hint}"), status: "ok" });
            crate::wallets::refresh_today(c, vid)?;
            Ok(())
        })
        .await?;
    Ok(Json(json!({ "ok": true })))
}

async fn remove(State(s): State<AppState>, user: User, Path((id, xid)): Path<(String, i64)>) -> ApiResult<Json<Value>> {
    let actor = user.username.clone();
    s.db
        .with(move |c| -> ApiResult<()> {
            let vid = vault_id(c, &id)?;
            let name: String = c
                .query_row("SELECT name FROM exchange_accounts WHERE id = ?1 AND vault_id = ?2", params![xid, vid], |r| r.get(0))
                .optional()?
                .ok_or_else(ApiError::not_found)?;
            c.execute("DELETE FROM exchange_accounts WHERE id = ?1", [xid])?;
            audit::note(c, Entry { vault_id: Some(vid), category: "security", event: "Exchange disconnected", actor: &actor, source: &name, detail: "Key deleted from BitOne. Revoke it on the exchange too.", status: "info" });
            crate::wallets::refresh_today(c, vid)?;
            Ok(())
        })
        .await?;
    Ok(Json(json!({ "ok": true })))
}

async fn sync_now(State(s): State<AppState>, _u: User, Path((id, xid)): Path<(String, i64)>) -> ApiResult<Json<Value>> {
    s.db
        .with(move |c| -> ApiResult<()> {
            let vid = vault_id(c, &id)?;
            c.query_row("SELECT 1 FROM exchange_accounts WHERE id = ?1 AND vault_id = ?2", params![xid, vid], |_| Ok(())).optional()?.ok_or_else(ApiError::not_found)
        })
        .await?;
    sync_account(&s.db, &s.secrets, xid).await.map_err(|e| ApiError(axum::http::StatusCode::BAD_GATEWAY, format!("Couldn't sync: {e}")))?;
    Ok(Json(json!({ "ok": true })))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decimal_btc_to_sats() {
        assert_eq!(btc_to_sats("0.12345678"), Some(12_345_678));
        assert_eq!(btc_to_sats("1"), Some(100_000_000));
        assert_eq!(btc_to_sats("1.5"), Some(150_000_000));
        assert_eq!(btc_to_sats("0.0000000123"), Some(1)); // beyond 8 places is dropped
        assert_eq!(btc_to_sats("-0.5"), Some(-50_000_000));
        assert_eq!(btc_to_sats(""), Some(0));
        assert_eq!(btc_to_sats("abc"), None);
    }
}
