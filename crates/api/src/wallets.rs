//! Hardware wallets, watch-only. The browser asks the device for an account's extended public key (the person
//! approves it on the device); BitOne turns it into an output descriptor and syncs it with BDK from the chosen
//! source (Settings › Bitcoin network). No private keys ever reach BitOne.

use std::{str::FromStr, sync::Arc, time::Duration};

use axum::{
    Json, Router,
    extract::{Path, State},
    routing::{get, post},
};
use bdk_wallet::{
    ChangeSet, KeychainKind, Wallet,
    bitcoin::{Network, bip32::Xpub},
    chain::{ChainPosition, Merge},
};
use rusqlite::{Connection, OptionalExtension, params};
use serde::Deserialize;
use serde_json::{Value, json};
use tokio::sync::Mutex;

use crate::{
    AppState,
    audit::{self, Entry},
    auth::User,
    chain::{self, BACKUP_ESPLORA, PUBLIC_ESPLORA},
    db::{Db, now},
    error::{ApiError, ApiResult},
};

const STOP_GAP: usize = 20;
/// A full rescan (from address 0) this often; in between, only used addresses plus the gap are checked.
const FULL_SCAN_EVERY: i64 = 24 * 3600;
/// Per request. A public server that takes longer than this is stalling: better to move to the backup than wait.
const TIMEOUT_PUBLIC: u64 = 40;
const TIMEOUT_OWN: u64 = 45;
/// Scan attempts per source before moving to the next one.
const ATTEMPTS: usize = 2;
/// After a source fails, skip it (when there's another to try) for this long.
const COOLDOWN: Duration = Duration::from_secs(30 * 60);

/// Sources that failed recently, and when.
static RESTING: std::sync::LazyLock<std::sync::Mutex<std::collections::HashMap<String, std::time::Instant>>> =
    std::sync::LazyLock::new(Default::default);

fn resting(label: &str) -> bool {
    RESTING.lock().unwrap().get(label).is_some_and(|t| t.elapsed() < COOLDOWN)
}

fn set_resting(label: &str, failed: bool) {
    let mut m = RESTING.lock().unwrap();
    if failed {
        m.insert(label.to_string(), std::time::Instant::now());
    } else {
        m.remove(label);
    }
}
/// Requests at once: gentle on public servers (mempool.space blocks clients that hammer it), quicker on your own node.
const PARALLEL_PUBLIC: usize = 1;
const PARALLEL_OWN: usize = 8;
pub const SYNC_EVERY: Duration = Duration::from_secs(10 * 60);
const FIRST_SYNC_DELAY: Duration = Duration::from_secs(30);

// ---- descriptors

/// The script types BitOne watches, with their BIP purpose.
pub fn purpose(script: &str) -> Option<u32> {
    match script {
        "p2wpkh" => Some(84),
        "p2tr" => Some(86),
        "p2sh-p2wpkh" => Some(49),
        "p2pkh" => Some(44),
        _ => None,
    }
}

/// Accept xpub, or zpub/ypub (SLIP-132) by swapping the version bytes for a plain mainnet xpub.
pub fn normalize_xpub(s: &str) -> ApiResult<Xpub> {
    use bdk_wallet::bitcoin::base58;
    let mut data = base58::decode_check(s.trim()).map_err(|_| ApiError::bad("That extended public key isn't valid."))?;
    if data.len() != 78 {
        return Err(ApiError::bad("That extended public key isn't valid."));
    }
    let version = [data[0], data[1], data[2], data[3]];
    match version {
        [0x04, 0x88, 0xb2, 0x1e] | [0x04, 0xb2, 0x47, 0x46] | [0x04, 0x9d, 0x7c, 0xb2] => data[..4].copy_from_slice(&[0x04, 0x88, 0xb2, 0x1e]),
        [0x04, 0x35, 0x87, 0xcf] | [0x04, 0x5f, 0x1c, 0xf6] | [0x04, 0x4a, 0x52, 0x62] => {
            return Err(ApiError::bad("That's a testnet key. BitOne works with mainnet bitcoin."));
        }
        _ => return Err(ApiError::bad("That extended public key isn't a kind BitOne knows.")),
    }
    Xpub::from_str(&base58::encode_check(&data)).map_err(|_| ApiError::bad("That extended public key isn't valid."))
}

/// (external, internal) descriptors for an account, with key origin so they stay usable for signing later.
pub fn descriptors(script: &str, fingerprint: &str, account: u32, xpub: &Xpub) -> ApiResult<(String, String)> {
    let p = purpose(script).ok_or_else(|| ApiError::bad("BitOne doesn't know that script type."))?;
    let origin = format!("[{fingerprint}/{p}'/0'/{account}']{xpub}");
    let wrap = |chain: u32| match script {
        "p2wpkh" => format!("wpkh({origin}/{chain}/*)"),
        "p2tr" => format!("tr({origin}/{chain}/*)"),
        "p2sh-p2wpkh" => format!("sh(wpkh({origin}/{chain}/*))"),
        _ => format!("pkh({origin}/{chain}/*)"),
    };
    Ok((wrap(0), wrap(1)))
}

fn change_of(external: &str) -> String {
    external.replace("/0/*)", "/1/*)")
}

// ---- sync

/// Turn a client error into something a person can act on.
fn friendly(e: impl std::fmt::Display) -> String {
    let s = e.to_string();
    if s.contains("ConnectionReset") || s.contains("Connection reset") {
        "the server closed the connection (public servers do this to busy clients; it usually clears within the hour)".into()
    } else if s.contains("TimedOut") || s.contains("timed out") || s.contains("Timeout") {
        "the server took too long to answer".into()
    } else if s.contains("429") {
        "the server's rate limit was reached; BitOne will try again later".into()
    } else if s.contains("dns") || s.contains("Connect") {
        "couldn't connect".into()
    } else {
        s
    }
}

enum Source {
    Esplora(String),
    Electrum(String),
}

impl Source {
    fn of(url: &str) -> Source {
        if url.starts_with("tcp://") || url.starts_with("ssl://") { Source::Electrum(url.into()) } else { Source::Esplora(url.trim_end_matches('/').into()) }
    }
    fn label(&self) -> String {
        match self {
            Source::Esplora(u) if u == PUBLIC_ESPLORA => "mempool.space".into(),
            Source::Esplora(u) if u == BACKUP_ESPLORA => "blockstream.info".into(),
            Source::Esplora(u) | Source::Electrum(u) => u.clone(),
        }
    }
}

/// The sources to try, in order, for the current setting.
fn sources(cfg: &chain::ChainSettings) -> Vec<Source> {
    match cfg.mode.as_str() {
        "own" if !cfg.url.is_empty() => vec![Source::of(&cfg.url)],
        "fallback" if !cfg.url.is_empty() => vec![Source::of(&cfg.url), Source::of(PUBLIC_ESPLORA), Source::of(BACKUP_ESPLORA)],
        _ => vec![Source::of(PUBLIC_ESPLORA), Source::of(BACKUP_ESPLORA)],
    }
}

struct Synced {
    confirmed: u64,
    pending: u64,
    txs: Vec<(String, Option<u32>, i64, i64, Option<i64>)>,
    next_address: String,
    next_index: u32,
}

fn is_public(url: &str) -> bool {
    url == PUBLIC_ESPLORA || url.contains("mempool.space") || url.contains("blockstream.info")
}

/// What a scan starts from and what it saves for next time.
struct ScanInput<'a> {
    external: &'a str,
    state: Option<ChangeSet>,
    full: bool,
}

fn load_wallet(external: &str, state: Option<ChangeSet>) -> Result<Wallet, String> {
    if let Some(cs) = state {
        let loaded = Wallet::load()
            .descriptor(KeychainKind::External, Some(external.to_string()))
            .descriptor(KeychainKind::Internal, Some(change_of(external)))
            .check_network(Network::Bitcoin)
            .load_wallet_no_persist(cs);
        // A saved state that doesn't fit (or can't be read) just means starting afresh.
        if let Ok(Some(w)) = loaded {
            return Ok(w);
        }
    }
    Wallet::create(external.to_string(), change_of(external))
        .network(Network::Bitcoin)
        .create_wallet_no_persist()
        .map_err(|e| format!("couldn't read the wallet's descriptor: {e}"))
}

async fn scan_once(input: &ScanInput<'_>, source: &Source) -> Result<(Synced, ChangeSet, bool), String> {
    let mut wallet = load_wallet(input.external, input.state.clone())?;
    let full = input.full || input.state.is_none();
    if !full {
        // Check every address up to the gap beyond the last one used, so new activity there is found too.
        for k in [KeychainKind::External, KeychainKind::Internal] {
            let upto = wallet.spk_index().last_used_index(k).map(|i| i + STOP_GAP as u32).unwrap_or(STOP_GAP as u32);
            let _ = wallet.reveal_addresses_to(k, upto).count();
        }
    }
    let public = matches!(source, Source::Esplora(u) if is_public(u));
    let update: bdk_wallet::Update = match source {
        Source::Esplora(url) => {
            use bdk_esplora::{EsploraAsyncExt, esplora_client};
            let client = esplora_client::Builder::new(url)
                .header("User-Agent", concat!("bitone/", env!("CARGO_PKG_VERSION")))
                .timeout(if public { TIMEOUT_PUBLIC } else { TIMEOUT_OWN })
                .max_retries(3)
                .build_async()
                .map_err(|e| e.to_string())?;
            let parallel = if public { PARALLEL_PUBLIC } else { PARALLEL_OWN };
            if full {
                client.full_scan(wallet.start_full_scan().build(), STOP_GAP, parallel).await.map_err(friendly)?.into()
            } else {
                client.sync(wallet.start_sync_with_revealed_spks().build(), parallel).await.map_err(friendly)?.into()
            }
        }
        Source::Electrum(url) => {
            let url = url.clone();
            let full_req = full.then(|| wallet.start_full_scan().build());
            let sync_req = (!full).then(|| wallet.start_sync_with_revealed_spks().build());
            tokio::task::spawn_blocking(move || -> Result<bdk_wallet::Update, String> {
                use bdk_electrum::{BdkElectrumClient, electrum_client};
                let cfg = electrum_client::ConfigBuilder::new().timeout(Some(Duration::from_secs(TIMEOUT_OWN))).validate_domain(false).build();
                let client = BdkElectrumClient::new(electrum_client::Client::from_config(&url, cfg).map_err(friendly)?);
                Ok(match (full_req, sync_req) {
                    (Some(r), _) => client.full_scan(r, STOP_GAP, 10, true).map_err(friendly)?.into(),
                    (_, Some(r)) => client.sync(r, 10, true).map_err(friendly)?.into(),
                    _ => unreachable!(),
                })
            })
            .await
            .map_err(|e| e.to_string())??
        }
    };
    wallet.apply_update(update).map_err(|e| format!("the chain data didn't fit together: {e}"))?;

    let bal = wallet.balance();
    let mut txs = Vec::new();
    for t in wallet.transactions() {
        let tx = &t.tx_node.tx;
        let (sent, received) = wallet.sent_and_received(tx);
        let net = received.to_sat() as i64 - sent.to_sat() as i64;
        let fee = wallet.calculate_fee(tx).ok().map(|f| f.to_sat() as i64);
        let (height, time) = match &t.chain_position {
            ChainPosition::Confirmed { anchor, .. } => (Some(anchor.block_id.height), anchor.confirmation_time as i64),
            ChainPosition::Unconfirmed { first_seen, last_seen } => (None, first_seen.or(*last_seen).map(|s| s as i64).unwrap_or_else(now)),
        };
        txs.push((t.tx_node.txid.to_string(), height, time, net, fee));
    }
    let next = wallet.next_unused_address(KeychainKind::External);
    let synced = Synced {
        confirmed: bal.confirmed.to_sat(),
        pending: (bal.trusted_pending + bal.untrusted_pending).to_sat(),
        txs,
        next_address: next.address.to_string(),
        next_index: next.index,
    };
    // The whole state to save: what was loaded plus what this scan added.
    let mut state = input.state.clone().unwrap_or_default();
    if let Some(staged) = wallet.take_staged() {
        state.merge(staged);
    }
    Ok((synced, state, full))
}

/// Scan from one source, retrying when it was only slow.
async fn scan(input: &ScanInput<'_>, source: &Source) -> Result<(Synced, ChangeSet, bool), String> {
    let mut last = String::new();
    for attempt in 0..ATTEMPTS {
        match scan_once(input, source).await {
            Ok(r) => return Ok(r),
            Err(e) => {
                let retryable = e.contains("took too long") || e.contains("closed the connection") || e.contains("couldn't connect");
                last = e;
                if !retryable || attempt + 1 == ATTEMPTS {
                    break;
                }
                tracing::info!("sync from {} failed ({last}); retrying", source.label());
                tokio::time::sleep(Duration::from_secs(10 * (attempt as u64 + 1))).await;
            }
        }
    }
    Err(last)
}

/// Today's snapshot from current balances (after a wallet or exchange sync).
pub fn refresh_today(c: &Connection, vault_id: i64) -> rusqlite::Result<()> {
    let self_sats: i64 = c.query_row("SELECT COALESCE(SUM(balance_sats), 0) FROM wallets WHERE vault_id = ?1", [vault_id], |r| r.get(0))?;
    let ex: i64 = c.query_row("SELECT COALESCE(SUM(balance_sats), 0) FROM exchange_accounts WHERE vault_id = ?1", [vault_id], |r| r.get(0))?;
    c.execute(
        "INSERT INTO balance_snapshots (vault_id, day, self_sats, exchange_sats) VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT(vault_id, day) DO UPDATE SET self_sats = excluded.self_sats, exchange_sats = excluded.exchange_sats",
        params![vault_id, crate::clock::day(now()), self_sats, ex],
    )
    .map(|_| ())
}

/// Rebuild a vault's daily balances from its wallets' transactions, so History reaches back to the first one.
fn rebuild_snapshots(c: &Connection, vault_id: i64) -> rusqlite::Result<()> {
    let mut st = c.prepare(
        "SELECT t.time, t.net_sats FROM wallet_txs t JOIN wallets w ON w.id = t.wallet_id WHERE w.vault_id = ?1 ORDER BY t.time",
    )?;
    let rows: Vec<(i64, i64)> = st.query_map([vault_id], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<Result<_, _>>()?;
    let exchange: i64 = c.query_row("SELECT COALESCE(SUM(balance_sats), 0) FROM exchange_accounts WHERE vault_id = ?1", [vault_id], |r| r.get(0))?;
    let mut by_day: Vec<(String, i64)> = Vec::new();
    let mut running = 0i64;
    for (t, net) in rows {
        running += net;
        let d = crate::clock::day(t);
        match by_day.last_mut() {
            Some((day, bal)) if *day == d => *bal = running,
            _ => by_day.push((d, running)),
        }
    }
    let Some((first, _)) = by_day.first().cloned() else { return Ok(()) };
    // Fill every day from the first transaction to today with that day's closing balance.
    let today = crate::clock::day(now());
    c.execute("DELETE FROM balance_snapshots WHERE vault_id = ?1 AND day < ?2", params![vault_id, first])?;
    let mut ins = c.prepare(
        "INSERT INTO balance_snapshots (vault_id, day, self_sats, exchange_sats) VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT(vault_id, day) DO UPDATE SET self_sats = excluded.self_sats",
    )?;
    let mut day_ts = crate::clock::parse_day(&first).unwrap_or_else(now);
    let (mut i, mut bal) = (0usize, 0i64);
    loop {
        let d = crate::clock::day(day_ts);
        while i < by_day.len() && by_day[i].0 <= d {
            bal = by_day[i].1;
            i += 1;
        }
        let ex = if d == today { exchange } else { 0 };
        ins.execute(params![vault_id, d, bal, ex])?;
        if d >= today {
            break;
        }
        day_ts += 86_400;
    }
    Ok(())
}

type WalletSyncRow = (String, i64, String, Option<i64>, Option<String>, Option<i64>, chain::ChainSettings);

/// Sync one wallet and store the results. Errors are kept on the wallet for the UI and returned.
pub async fn sync_wallet(db: &Db, wallet_id: i64) -> Result<(), String> {
    let row = db
        .with(move |c| -> rusqlite::Result<Option<WalletSyncRow>> {
            let w = c
                .query_row("SELECT descriptor, vault_id, name, last_synced_at, bdk_state, full_scan_at FROM wallets WHERE id = ?1", [wallet_id], |r| {
                    Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?, r.get::<_, String>(2)?, r.get::<_, Option<i64>>(3)?, r.get::<_, Option<String>>(4)?, r.get::<_, Option<i64>>(5)?))
                })
                .optional()?;
            Ok(match w {
                Some((d, v, n, last, state, full_at)) => Some((d, v, n, last, state, full_at, chain::load(c)?)),
                None => None,
            })
        })
        .await
        .map_err(|e| e.to_string())?;
    let Some((descriptor, vault_id, name, last_synced, state_json, full_scan_at, cfg)) = row else { return Err("no such wallet".into()) };
    let state: Option<ChangeSet> = state_json.and_then(|j| serde_json::from_str(&j).ok());
    let input = ScanInput { external: &descriptor, full: full_scan_at.is_none_or(|t| now() - t > FULL_SCAN_EVERY), state };

    let mut errors = Vec::new();
    let mut result = None;
    let all = sources(&cfg);
    // Try sources that haven't failed lately first; a resting one is still tried if nothing else worked.
    let (fresh, tired): (Vec<_>, Vec<_>) = all.into_iter().partition(|s| !resting(&s.label()));
    for src in fresh.into_iter().chain(tired) {
        match scan(&input, &src).await {
            Ok(r) => {
                set_resting(&src.label(), false);
                result = Some((r, src.label()));
                break;
            }
            Err(e) => {
                set_resting(&src.label(), true);
                errors.push(format!("{}: {e}", src.label()));
            }
        }
    }
    let Some(((s, new_state, was_full), label)) = result else {
        let msg = errors.join("; ");
        let m = msg.clone();
        let _ = db.with(move |c| c.execute("UPDATE wallets SET last_sync_error = ?1 WHERE id = ?2", params![m, wallet_id])).await;
        return Err(msg);
    };

    let state_json_out = serde_json::to_string(&new_state).ok();
    db.with(move |c| -> rusqlite::Result<()> {
        let first_sync = last_synced.is_none();
        let known: Vec<String> = {
            let mut st = c.prepare("SELECT txid FROM wallet_txs WHERE wallet_id = ?1")?;
            st.query_map([wallet_id], |r| r.get(0))?.collect::<Result<_, _>>()?
        };
        let tx = c.unchecked_transaction()?;
        tx.execute("DELETE FROM wallet_txs WHERE wallet_id = ?1", [wallet_id])?;
        for (txid, height, time, net, fee) in &s.txs {
            tx.execute(
                "INSERT INTO wallet_txs (wallet_id, txid, height, time, net_sats, fee_sats) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                params![wallet_id, txid, height, time, net, fee],
            )?;
            // New activity after the first sync goes in the audit log as a transfer.
            if !first_sync && !known.contains(txid) {
                let (event, status) = if *net >= 0 { ("Bitcoin received", "ok") } else { ("Bitcoin sent", "info") };
                let amount = format!("{}{}.{:08} ₿", if *net < 0 { "−" } else { "+" }, net.abs() / 100_000_000, net.abs() % 100_000_000);
                let state = if height.is_some() { "confirmed" } else { "unconfirmed" };
                audit::note(&tx, Entry { vault_id: Some(vault_id), category: "transfer", event, actor: &name, source: &format!("{}…{}", &txid[..8], &txid[txid.len() - 4..]), detail: &format!("{amount}, {state}"), status });
            }
        }
        tx.execute(
            "UPDATE wallets SET balance_sats = ?1, pending_sats = ?2, last_synced_at = ?3, last_sync_error = NULL, sync_source = ?4, next_address = ?5, next_index = ?6, bdk_state = ?7 WHERE id = ?8",
            params![s.confirmed as i64, s.pending as i64, now(), label, s.next_address, s.next_index, state_json_out, wallet_id],
        )?;
        if was_full {
            tx.execute("UPDATE wallets SET full_scan_at = ?1 WHERE id = ?2", params![now(), wallet_id])?;
        }
        rebuild_snapshots(&tx, vault_id)?;
        refresh_today(&tx, vault_id)?;
        tx.commit()
    })
    .await
    .map_err(|e| e.to_string())
}

/// Every few minutes, sync each wallet in turn (one at a time, to go easy on the source), then the exchanges.
pub fn spawn_syncer(db: Db, lock: Arc<Mutex<()>>, secrets: crate::secrets::Secrets) {
    tokio::spawn(async move {
        tokio::time::sleep(FIRST_SYNC_DELAY).await;
        loop {
            let ids: Vec<i64> = db
                .with(|c| -> rusqlite::Result<Vec<i64>> {
                    let mut st = c.prepare("SELECT id FROM wallets ORDER BY COALESCE(last_synced_at, 0)")?;
                    st.query_map([], |r| r.get(0))?.collect()
                })
                .await
                .unwrap_or_default();
            for id in ids {
                let _g = lock.lock().await;
                if let Err(e) = sync_wallet(&db, id).await {
                    tracing::warn!("wallet {id} didn't sync: {e}");
                }
            }
            crate::exchanges::sync_all(&db, &secrets).await;
            tokio::time::sleep(SYNC_EVERY).await;
        }
    });
}

// ---- routes

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/{id}/wallets", post(add_wallet))
        .route("/{id}/wallets/{wid}/sync", post(sync_now))
        .route("/{id}/wallets/{wid}/receive", get(receive))
        .route("/{id}/transactions", get(transactions))
}

fn vault_id(c: &Connection, slug: &str) -> ApiResult<i64> {
    c.query_row("SELECT id FROM vaults WHERE slug = ?1", [slug], |r| r.get(0)).optional()?.ok_or_else(ApiError::not_found)
}

#[derive(Deserialize)]
struct AddWallet {
    device: String,
    name: String,
    fingerprint: String,
    xpub: String,
    script: String,
    account: u32,
}

async fn add_wallet(State(s): State<AppState>, user: User, Path(id): Path<String>, Json(b): Json<AddWallet>) -> ApiResult<Json<Value>> {
    if !matches!(b.device.as_str(), "trezor" | "ledger") {
        return Err(ApiError::bad("BitOne connects Trezor and Ledger devices."));
    }
    let fp = b.fingerprint.trim().to_lowercase();
    if fp.len() != 8 || !fp.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err(ApiError::bad("The device didn't send a valid fingerprint."));
    }
    if b.account > 100 {
        return Err(ApiError::bad("Choose an account number from 0 to 100."));
    }
    let xpub = normalize_xpub(&b.xpub)?;
    if xpub.depth != 3 {
        return Err(ApiError::bad("That key isn't an account-level key (m/purpose'/0'/account')."));
    }
    let (external, _) = descriptors(&b.script, &fp, b.account, &xpub)?;
    // Make sure BDK accepts it before saving.
    Wallet::create(external.clone(), change_of(&external)).network(Network::Bitcoin).create_wallet_no_persist().map_err(|e| ApiError::bad(format!("That wallet couldn't be set up: {e}")))?;

    let name: String = b.name.trim().chars().take(60).collect();
    let name = if name.is_empty() { if b.device == "trezor" { "Trezor".to_string() } else { "Ledger".to_string() } } else { name };
    let actor = user.username.clone();
    let (device, script, account) = (b.device.clone(), b.script.clone(), b.account);
    let wid = s
        .db
        .with(move |c| -> ApiResult<i64> {
            let vid = vault_id(c, &id)?;
            let added = c.execute(
                "INSERT OR IGNORE INTO wallets (vault_id, name, device, fingerprint, descriptor, script, account, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                params![vid, name, device, fp, external, script, account, now()],
            )?;
            if added == 0 {
                return Err(ApiError::conflict("That account is already in this vault."));
            }
            let wid = c.last_insert_rowid();
            audit::note(c, Entry { vault_id: Some(vid), category: "device", event: "Hardware wallet connected", actor: &actor, source: &name, detail: &format!("Watch-only, account #{account} ({script}), fingerprint {fp}"), status: "ok" });
            Ok(wid)
        })
        .await?;
    // First sync in the background: the person sees it arrive on the overview.
    let (db, lock) = (s.db.clone(), s.sync_lock.clone());
    tokio::spawn(async move {
        let _g = lock.lock().await;
        if let Err(e) = sync_wallet(&db, wid).await {
            tracing::warn!("first sync of wallet {wid} failed: {e}");
        }
    });
    Ok(Json(json!({ "ok": true, "id": wid })))
}

async fn sync_now(State(s): State<AppState>, _u: User, Path((id, wid)): Path<(String, i64)>) -> ApiResult<Json<Value>> {
    s.db
        .with(move |c| -> ApiResult<()> {
            let vid = vault_id(c, &id)?;
            c.query_row("SELECT 1 FROM wallets WHERE id = ?1 AND vault_id = ?2", params![wid, vid], |_| Ok(())).optional()?.ok_or_else(ApiError::not_found)
        })
        .await?;
    let Ok(_g) = s.sync_lock.try_lock() else {
        return Err(ApiError::conflict("A sync is already running. It'll show here when it finishes."));
    };
    sync_wallet(&s.db, wid).await.map_err(|e| ApiError(axum::http::StatusCode::BAD_GATEWAY, format!("Couldn't sync: {e}")))?;
    Ok(Json(json!({ "ok": true })))
}

async fn receive(State(s): State<AppState>, _u: User, Path((id, wid)): Path<(String, i64)>) -> ApiResult<Json<Value>> {
    let out = s
        .db
        .with(move |c| -> ApiResult<Value> {
            let vid = vault_id(c, &id)?;
            let (addr, idx, script, account, device, descriptor): (Option<String>, Option<i64>, String, i64, String, String) = c
                .query_row("SELECT next_address, next_index, script, account, device, descriptor FROM wallets WHERE id = ?1 AND vault_id = ?2", params![wid, vid], |r| {
                    Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?))
                })
                .optional()?
                .ok_or_else(ApiError::not_found)?;
            let Some(addr) = addr else { return Err(ApiError::conflict("This wallet hasn't synced yet, so BitOne doesn't know its next address.")) };
            let idx = idx.unwrap_or(0);
            let p = purpose(&script).unwrap_or(84);
            // The key with its origin, "[fp/84'/0'/0']xpub", which Ledger needs to show the address.
            let key = descriptor.find('[').and_then(|a| descriptor[a..].find("/0/*").map(|b| descriptor[a..a + b].to_string())).unwrap_or_default();
            Ok(json!({ "address": addr, "index": idx, "path": format!("m/{p}'/0'/{account}'/0/{idx}"), "script": script, "device": device, "key": key }))
        })
        .await?;
    Ok(Json(out))
}

async fn transactions(State(s): State<AppState>, _u: User, Path(id): Path<String>) -> ApiResult<Json<Value>> {
    let out = s
        .db
        .with(move |c| -> ApiResult<Value> {
            let vid = vault_id(c, &id)?;
            let n = now();
            let mut st = c.prepare(
                "SELECT t.txid, t.height, t.time, t.net_sats, t.fee_sats, w.name FROM wallet_txs t JOIN wallets w ON w.id = t.wallet_id
                 WHERE w.vault_id = ?1 ORDER BY t.time DESC LIMIT 500",
            )?;
            let list: Vec<Value> = st
                .query_map([vid], |r| {
                    let time: i64 = r.get(2)?;
                    Ok(json!({ "txid": r.get::<_, String>(0)?, "confirmed": r.get::<_, Option<i64>>(1)?.is_some(), "time": time,
                               "when": crate::clock::stamp(time, n), "day": crate::clock::day(time), "net_sats": r.get::<_, i64>(3)?,
                               "fee_sats": r.get::<_, Option<i64>>(4)?, "wallet": r.get::<_, String>(5)? }))
                })?
                .collect::<Result<_, _>>()?;
            Ok(json!(list))
        })
        .await?;
    Ok(Json(out))
}

#[cfg(test)]
mod tests {
    use super::*;

    // BIP-84 test vector account 0 (zpub) and its xpub equivalent.
    const ZPUB: &str = "zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs";

    #[test]
    fn zpub_becomes_xpub_descriptor() {
        let x = normalize_xpub(ZPUB).unwrap();
        assert_eq!(x.depth, 3);
        let (ext, int) = descriptors("p2wpkh", "73c5da0a", 0, &x).unwrap();
        assert!(ext.starts_with("wpkh([73c5da0a/84'/0'/0']xpub"));
        assert!(ext.ends_with("/0/*)") && int.ends_with("/1/*)"));
        let mut w = Wallet::create(ext, int).network(Network::Bitcoin).create_wallet_no_persist().unwrap();
        // BIP-84's first receive address for this account.
        assert_eq!(w.reveal_next_address(KeychainKind::External).address.to_string(), "bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu");
    }

    #[test]
    fn rejects_testnet_and_junk() {
        assert!(normalize_xpub("tpubDC5FSnBiZDMmhiuCmWAYsLwgLYrrT9rAqvTySfuCCrgsWz8wxMXUS9Tb9iVMvcRbvFcAHGkMD5Kx8koh4GquNGNTfohfk7pgjhaPCdXpoba").is_err());
        assert!(normalize_xpub("nonsense").is_err());
    }
}
