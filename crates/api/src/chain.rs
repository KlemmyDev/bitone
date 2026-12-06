//! Where BitOne reads the blockchain (Settings › Bitcoin network). Wallet sync arrives in the next phase; this is the
//! setting and a connection test.
//!
//! - own: only your node. An Electrum server (Fulcrum, electrs: tcp://host:50001 or ssl://host:50002) or an Esplora
//!   API (a self-hosted mempool: http://host:3006/api).
//! - public: mempool.space, with blockstream.info as a backup when it stalls. Works with no node, but those servers
//!   see every address they're asked about.
//! - fallback: your node, and the public servers only when your node can't be reached.

use std::time::Duration;

use axum::{
    Json, Router,
    extract::State,
    routing::{get, post},
};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::{
    AppState,
    audit::{self, Entry},
    auth::User,
    db::{get_setting, set_setting},
    error::{ApiError, ApiResult},
};

pub const PUBLIC_ESPLORA: &str = "https://mempool.space/api";
/// The public backup when mempool.space stalls (it delays clients it thinks are busy). Same Esplora API.
pub const BACKUP_ESPLORA: &str = "https://blockstream.info/api";
const MODES: [&str; 3] = ["own", "public", "fallback"];

#[derive(Serialize, Deserialize, Clone)]
pub struct ChainSettings {
    pub mode: String,
    /// Your node: tcp:// or ssl:// for Electrum, http(s):// for Esplora.
    pub url: String,
}

pub fn load(c: &rusqlite::Connection) -> rusqlite::Result<ChainSettings> {
    Ok(ChainSettings {
        mode: get_setting(c, "chain.mode")?.filter(|m| MODES.contains(&m.as_str())).unwrap_or_else(|| "public".into()),
        url: get_setting(c, "chain.url")?.unwrap_or_default(),
    })
}

#[derive(Serialize)]
pub struct TestResult {
    pub ok: bool,
    pub kind: &'static str,
    pub height: Option<u64>,
    pub detail: String,
}

fn kind_of(url: &str) -> Option<&'static str> {
    if url.starts_with("tcp://") || url.starts_with("ssl://") {
        Some("electrum")
    } else if url.starts_with("http://") || url.starts_with("https://") {
        Some("esplora")
    } else {
        None
    }
}

/// Ask the server for the current block height.
pub async fn test(url: &str) -> TestResult {
    match kind_of(url) {
        Some("esplora") => {
            let base = url.trim_end_matches('/');
            let client = reqwest::Client::builder().timeout(Duration::from_secs(10)).user_agent("bitone").build();
            let res = match client {
                Ok(c) => c.get(format!("{base}/blocks/tip/height")).send().await,
                Err(e) => return TestResult { ok: false, kind: "esplora", height: None, detail: e.to_string() },
            };
            match res {
                Ok(r) if r.status().is_success() => match r.text().await.ok().and_then(|t| t.trim().parse().ok()) {
                    Some(h) => TestResult { ok: true, kind: "esplora", height: Some(h), detail: format!("Connected. Block height {h}.") },
                    None => TestResult { ok: false, kind: "esplora", height: None, detail: "It answered, but not like an Esplora API. For a self-hosted mempool the address usually ends in /api.".into() },
                },
                Ok(r) => TestResult { ok: false, kind: "esplora", height: None, detail: format!("It answered {}. Check the address (it usually ends in /api).", r.status()) },
                Err(e) if e.is_timeout() => TestResult { ok: false, kind: "esplora", height: None, detail: "No answer within 10 seconds.".into() },
                Err(_) => TestResult { ok: false, kind: "esplora", height: None, detail: "Couldn't connect. Check the address and that BitOne can reach it.".into() },
            }
        }
        Some(_) => {
            let url = url.to_string();
            tokio::task::spawn_blocking(move || {
                use electrum_client::{Client, ConfigBuilder, ElectrumApi};
                let cfg = ConfigBuilder::new().timeout(Some(Duration::from_secs(10))).validate_domain(false).build();
                match Client::from_config(&url, cfg).and_then(|c| c.block_headers_subscribe()) {
                    Ok(h) => TestResult { ok: true, kind: "electrum", height: Some(h.height as u64), detail: format!("Connected. Block height {}.", h.height) },
                    Err(e) => TestResult { ok: false, kind: "electrum", height: None, detail: format!("Couldn't talk to the Electrum server: {e}") },
                }
            })
            .await
            .unwrap_or(TestResult { ok: false, kind: "electrum", height: None, detail: "The test stopped unexpectedly.".into() })
        }
        None => TestResult {
            ok: false,
            kind: "unknown",
            height: None,
            detail: "Use tcp://host:50001 or ssl://host:50002 for an Electrum server, or http://host/api for an Esplora (mempool) API.".into(),
        },
    }
}

pub fn routes() -> Router<AppState> {
    Router::new().route("/", get(get_chain).put(put_chain)).route("/test", post(test_chain))
}

async fn get_chain(State(s): State<AppState>, _u: User) -> ApiResult<Json<Value>> {
    let cfg = s.db.with(|c| load(c)).await?;
    Ok(Json(json!({ "mode": cfg.mode, "url": cfg.url, "public_url": PUBLIC_ESPLORA, "backup_url": BACKUP_ESPLORA })))
}

async fn put_chain(State(s): State<AppState>, user: User, Json(b): Json<ChainSettings>) -> ApiResult<Json<Value>> {
    if !MODES.contains(&b.mode.as_str()) {
        return Err(ApiError::bad("Choose your own node, mempool.space, or your node with mempool.space as a fallback."));
    }
    let url = b.url.trim().trim_end_matches('/').to_string();
    if b.mode != "public" && url.is_empty() {
        return Err(ApiError::bad("Enter your node's address."));
    }
    if !url.is_empty() && kind_of(&url).is_none() {
        return Err(ApiError::bad("Use tcp:// or ssl:// for an Electrum server, or http(s):// for an Esplora API."));
    }
    let actor = user.username.clone();
    let mode = b.mode.clone();
    s.db
        .with(move |c| -> rusqlite::Result<()> {
            set_setting(c, "chain.mode", &mode)?;
            set_setting(c, "chain.url", &url)?;
            let detail = match mode.as_str() {
                "public" => "mempool.space, blockstream.info as backup".to_string(),
                "own" => format!("Own node only: {url}"),
                _ => format!("Own node ({url}), public servers as fallback"),
            };
            audit::note(c, Entry { vault_id: None, category: "system", event: "Bitcoin network source changed", actor: &actor, source: "Settings", detail: &detail, status: "ok" });
            Ok(())
        })
        .await?;
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct TestBody {
    url: Option<String>,
}

async fn test_chain(State(s): State<AppState>, _u: User, Json(b): Json<TestBody>) -> ApiResult<Json<TestResult>> {
    let url = match b.url.filter(|u| !u.trim().is_empty()) {
        Some(u) => u.trim().to_string(),
        None => {
            let cfg = s.db.with(|c| load(c)).await?;
            if cfg.mode == "public" || cfg.url.is_empty() { PUBLIC_ESPLORA.to_string() } else { cfg.url }
        }
    };
    Ok(Json(test(&url).await))
}
